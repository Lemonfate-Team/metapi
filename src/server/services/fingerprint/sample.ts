import { parseNumbers, type Challenge } from 'lmfpd-sdk';
import {
  FINGERPRINT_DEFAULTS,
  FINGERPRINT_LIMITS,
  type FingerprintApiProtocol,
  type FingerprintSample,
  type FingerprintServiceTier,
} from '../../../shared/fingerprint.js';
import { stripTrailingSlashes } from '../../../shared/urlNormalization.js';
import { readRuntimeResponseText } from '../../proxy-core/executors/types.js';
import { buildUpstreamUrl, type UpstreamEndpoint } from '../../proxy-core/orchestration/upstreamRequest.js';
import { collectResponsesFinalPayloadFromSseText, looksLikeResponsesSseText } from '../../proxy-core/runtime/responsesSseFinal.js';
import { unwrapGeminiCliPayload } from '../../transformers/gemini/generate-content/cliBridge.js';
import { normalizeUpstreamFinalResponse } from '../../transformers/shared/chatFormatsCore.js';
import { openAiResponsesTransformer } from '../../transformers/openai/responses/index.js';
import { getOauthInfoFromAccount } from '../oauth/oauthAccount.js';
import { buildOauthProviderHeaders } from '../oauth/service.js';
import { proxyChannelCoordinator } from '../proxyChannelCoordinator.js';
import { dispatchRuntimeRequest } from '../../proxy-core/executors/runtimeExecutor.js';
import { asRecordOrEmpty as asRecord } from '../../shared/values.js';
import { requireSiteApiBaseUrl } from '../siteApiEndpointService.js';
import { resolveChannelProxyUrl, withSiteRecordProxyRequestInit } from '../siteProxy.js';
import type { SelectedChannel } from '../tokenRouter.js';
import { resolveUpstreamEndpointCandidates } from '../upstreamEndpointDerivation.js';
import { buildUpstreamEndpointRequest } from '../upstreamRequestBuilder.js';
import { validateProtocolStrategyCombination } from './settings.js';
import { FingerprintError } from './targets.js';

export type FingerprintResolvedProtocol = Exclude<FingerprintApiProtocol, 'auto'>;

export type FingerprintSampleOptions = {
  timeoutMs?: number;
  reasoningEffort?: string;
  serviceTier?: FingerprintServiceTier;
  stream?: boolean;
  relaxedMode?: boolean;
};

const SPEED_BETA = 'fast-mode-2026-02-01';
const TERMINAL_FINISH_REASONS = new Set(['stop', 'end_turn', 'completed']);
const REFUSAL_FINISH_REASONS = new Set(['refusal', 'content_filter']);
const GEMINI_BLOCK_REASONS = new Set([
  'SAFETY',
  'RECITATION',
  'BLOCKLIST',
  'PROHIBITED_CONTENT',
  'SPII',
  'MODEL_ARMOR',
  'IMAGE_SAFETY',
  'IMAGE_PROHIBITED_CONTENT',
  'IMAGE_RECITATION',
]);

function endpointToProtocol(endpoint: UpstreamEndpoint): FingerprintResolvedProtocol {
  if (endpoint === 'responses') return 'responses';
  if (endpoint === 'messages') return 'messages';
  return 'chat_completions';
}

function protocolToEndpoint(protocol: FingerprintResolvedProtocol): UpstreamEndpoint {
  if (protocol === 'responses') return 'responses';
  if (protocol === 'messages') return 'messages';
  return 'chat';
}

export async function pinUpstream(selected: SelectedChannel, apiProtocol: FingerprintApiProtocol = 'auto') {
  const { site, account, actualModel } = selected;
  const oauth = getOauthInfoFromAccount(account);
  let endpoint: UpstreamEndpoint;
  let protocol: FingerprintResolvedProtocol;
  if (apiProtocol === 'gemini') {
    endpoint = 'chat';
    protocol = 'gemini';
  } else if (apiProtocol !== 'auto') {
    protocol = apiProtocol;
    endpoint = protocolToEndpoint(apiProtocol);
  } else {
    const [resolved] = await resolveUpstreamEndpointCandidates(
      { site, account }, actualModel, 'openai', actualModel, undefined,
      { oauthProvider: oauth?.provider, skipCatalogLookup: true },
    );
    if (!resolved) throw new Error('No available endpoint');
    endpoint = resolved;
    protocol = endpointToProtocol(resolved);
  }
  return {
    selected,
    endpoint,
    protocol,
    oauth,
    baseUrl: await requireSiteApiBaseUrl(site),
    providerHeaders: buildOauthProviderHeaders({ account, downstreamHeaders: {} }),
    channelProxyUrl: resolveChannelProxyUrl(site, account.extraConfig),
  };
}

type Pinned = Awaited<ReturnType<typeof pinUpstream>>;

function asRecords(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.map(asRecord) : [];
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function setHeaderCaseInsensitive(headers: Record<string, string>, name: string, value: string) {
  const lower = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) delete headers[key];
  }
  headers[name] = value;
}

function appendHeaderToken(headers: Record<string, string>, name: string, token: string) {
  const lower = name.toLowerCase();
  let existing = '';
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) {
      existing = headers[key];
      delete headers[key];
    }
  }
  const tokens = existing.split(',').map(item => item.trim()).filter(Boolean);
  if (!tokens.includes(token)) tokens.push(token);
  headers[name] = tokens.join(',');
}

function deleteHeaderCaseInsensitive(headers: Record<string, string>, name: string) {
  const lower = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) delete headers[key];
  }
}

export function normalizeGeminiBaseUrl(baseUrl: string): string {
  try {
    const parsed = new URL(baseUrl);
    let pathname = stripTrailingSlashes(parsed.pathname);
    pathname = pathname
      .replace(/\/(?:api\/)?v\d+(?:beta)?\/openai$/i, '')
      .replace(/\/openai$/i, '')
      .replace(/\/(?:api\/)?v\d+(?:beta)?\/models$/i, '')
      .replace(/\/models$/i, '')
      .replace(/\/(?:api\/)?v\d+(?:beta)?$/i, '');
    parsed.pathname = pathname || '/';
    return stripTrailingSlashes(parsed.href);
  } catch {
    return stripTrailingSlashes(baseUrl)
      .replace(/\/(?:api\/)?v\d+(?:beta)?\/openai$/i, '')
      .replace(/\/openai$/i, '')
      .replace(/\/(?:api\/)?v\d+(?:beta)?\/models$/i, '')
      .replace(/\/models$/i, '')
      .replace(/\/(?:api\/)?v\d+(?:beta)?$/i, '');
  }
}

function readGeminiContent(response: Record<string, unknown>) {
  const candidates = asRecords(response.candidates);
  const candidate = candidates.find(item => item.index === 0) ?? candidates.find(item => item.index === undefined);
  const parts = asRecords(asRecord(candidate?.content).parts);
  const blocked = asString(asRecord(response.promptFeedback).blockReason);
  let finish = asString(candidate?.finishReason);
  if ((blocked && blocked !== 'BLOCK_REASON_UNSPECIFIED') || GEMINI_BLOCK_REASONS.has(finish)) {
    finish = 'content_filter';
  } else if (finish === 'STOP') {
    finish = 'stop';
  } else if (finish === 'MAX_TOKENS') {
    finish = 'length';
  } else if (finish === 'FINISH_REASON_UNSPECIFIED') {
    finish = '';
  }
  return {
    text: parts.filter(part => part.thought !== true).map(part => asString(part.text)).join(''),
    finish,
  };
}

function readResponsesOutputText(data: Record<string, unknown>): string {
  return asRecords(data.output)
    .filter(item => item.type === 'message')
    .flatMap(item => asRecords(item.content))
    .filter(part => part.type === 'output_text')
    .map(part => asString(part.text))
    .join('');
}

export function buildSampleUpstreamRequest(
  pin: Pinned,
  challenge: Challenge,
  options: {
    reasoningEffort: string;
    serviceTier: FingerprintServiceTier;
    stream: boolean;
  },
) {
  const { selected, endpoint, protocol, oauth, baseUrl, providerHeaders } = pin;
  const { actualModel, site, tokenValue } = selected;
  const effort = options.reasoningEffort.trim();
  const effortLower = effort.toLowerCase();
  const { serviceTier, stream } = options;

  validateProtocolStrategyCombination(protocol, effort, serviceTier);

  if (protocol === 'gemini') {
    const modelId = actualModel.replace(/^models\//, '');
    if (!/^[a-z0-9][a-z0-9_.-]*$/i.test(modelId)) {
      throw new FingerprintError('Gemini 模型 ID 格式无效');
    }
    const headers: Record<string, string> = { ...providerHeaders };
    deleteHeaderCaseInsensitive(headers, 'authorization');
    deleteHeaderCaseInsensitive(headers, 'x-api-key');
    setHeaderCaseInsensitive(headers, 'Content-Type', 'application/json');
    setHeaderCaseInsensitive(headers, 'Accept', stream ? 'text/event-stream' : 'application/json');
    setHeaderCaseInsensitive(headers, 'x-goog-api-key', tokenValue);

    const body: Record<string, unknown> = {
      contents: [{ role: 'user', parts: [{ text: challenge.prompt }] }],
    };
    if (effortLower && effortLower !== 'default') {
      const budget = effortLower === 'none' ? 0 : /^(-1|\d+)$/.test(effortLower) ? Number(effortLower) : undefined;
      body.generationConfig = {
        thinkingConfig: budget === undefined
          ? { thinkingLevel: effortLower.toUpperCase() }
          : { thinkingBudget: budget },
      };
    }
    if (serviceTier === 'flex' || serviceTier === 'fast') {
      body.service_tier = serviceTier === 'fast' ? 'priority' : 'flex';
    }
    const path = `/v1beta/models/${modelId}:${stream ? 'streamGenerateContent?alt=sse' : 'generateContent'}`;
    return {
      endpoint,
      path,
      targetUrl: buildUpstreamUrl(normalizeGeminiBaseUrl(baseUrl), path),
      headers,
      body,
      runtime: undefined,
    };
  }

  const request = buildUpstreamEndpointRequest({
    endpoint,
    modelName: actualModel,
    stream,
    tokenValue,
    oauthProvider: oauth?.provider,
    oauthProjectId: oauth?.projectId,
    sitePlatform: site.platform,
    siteUrl: site.url,
    openaiBody: {
      model: actualModel,
      messages: [{ role: 'user', content: challenge.prompt }],
      max_tokens: 8192,
      stream,
    },
    downstreamFormat: 'openai',
    downstreamHeaders: {},
    providerHeaders,
  });

  const headers: Record<string, string> = { ...request.headers };
  setHeaderCaseInsensitive(headers, 'Accept', stream ? 'text/event-stream' : 'application/json');
  const body: Record<string, unknown> = { ...request.body, stream };

  if (protocol === 'chat_completions') {
    if (stream) body.stream_options = { include_usage: true };
    else delete body.stream_options;
    if (/^openpangu-/i.test(actualModel) && effortLower === 'none') {
      body.chat_template_kwargs = { thinking: false };
    } else if (effortLower && effortLower !== 'default') {
      body.reasoning_effort = effort;
    }
    if (serviceTier !== 'default') body.service_tier = serviceTier;
  } else if (protocol === 'responses') {
    if (effortLower && effortLower !== 'default') {
      body.reasoning = { effort };
    }
    if (serviceTier !== 'default') body.service_tier = serviceTier;
  } else {
    if (effortLower === 'none') {
      body.thinking = { type: 'disabled' };
      delete body.output_config;
    } else if (effortLower && effortLower !== 'default') {
      body.thinking = { type: 'adaptive' };
      body.output_config = { effort };
    }
    if (serviceTier !== 'default') {
      body.speed = serviceTier;
      appendHeaderToken(headers, 'anthropic-beta', SPEED_BETA);
    }
  }

  return {
    endpoint,
    path: request.path,
    targetUrl: buildUpstreamUrl(baseUrl, request.path),
    headers,
    body,
    runtime: request.runtime,
  };
}

// Normalization can synthesize a stop reason for an incomplete reply. Require an
// explicit terminal marker from the original provider before using a sample.
function readAnswer(raw: string, model: string, protocol: FingerprintResolvedProtocol):
  { text: string } | { error: string; status: FingerprintSample['status'] } {
  const sse = looksLikeResponsesSseText(raw);
  if (sse && !openAiResponsesTransformer.pullSseEvents(raw).events.some(event => {
    try { return (JSON.parse(event.data).type || event.event) === 'response.completed'; }
    catch { return false; }
  })) {
    return { error: '回答未正常结束', status: 'truncated' };
  }
  const payload = unwrapGeminiCliPayload(sse
    ? collectResponsesFinalPayloadFromSseText(raw, model).payload
    : JSON.parse(raw));
  if (!payload || typeof payload !== 'object') {
    return { error: '回答未正常结束', status: 'truncated' };
  }
  const body = asRecord(payload);
  if (body.error || body.incomplete_details) {
    return { error: '回答未正常结束', status: 'truncated' };
  }
  if (protocol === 'gemini' && Array.isArray(body.candidates)) {
    const gemini = readGeminiContent(body);
    if (REFUSAL_FINISH_REASONS.has(gemini.finish.toLowerCase())) {
      return { error: '模型拒绝了请求', status: 'failed' };
    }
    if (!TERMINAL_FINISH_REASONS.has(gemini.finish.toLowerCase())) {
      return { error: '回答未正常结束', status: 'truncated' };
    }
    return { text: gemini.text };
  }
  if (protocol === 'messages' && Array.isArray(body.content)) {
    const stopReason = asString(body.stop_reason).toLowerCase();
    if (REFUSAL_FINISH_REASONS.has(stopReason)) {
      return { error: '模型拒绝了请求', status: 'failed' };
    }
    if (!TERMINAL_FINISH_REASONS.has(stopReason)) {
      return { error: '回答未正常结束', status: 'truncated' };
    }
    const parts = asRecords(body.content);
    if (parts.some(part => part.type === 'tool_use')) {
      return { error: '回答未正常结束', status: 'truncated' };
    }
    return { text: parts.filter(part => part.type === 'text').map(part => asString(part.text)).join('') };
  }
  const firstChoice = asRecords(body.choices)[0];
  if (asRecord(firstChoice?.message).refusal) {
    return { error: '模型拒绝了请求', status: 'failed' };
  }
  const reason = firstChoice?.finish_reason
    ?? asRecords(body.candidates)[0]?.finishReason
    ?? body.stop_reason
    ?? body.status;
  const normalizedReason = String(reason ?? '').toLowerCase();
  if (REFUSAL_FINISH_REASONS.has(normalizedReason)) {
    return { error: '模型拒绝了请求', status: 'failed' };
  }
  if (!TERMINAL_FINISH_REASONS.has(normalizedReason)) {
    return { error: '回答未正常结束', status: 'truncated' };
  }
  const answer = normalizeUpstreamFinalResponse(payload, model);
  if (answer.toolCalls.length) {
    return { error: '回答未正常结束', status: 'truncated' };
  }
  return { text: answer.content };
}

type SseOutcome =
  | { ok: true; text: string; count: number; earlyStopped: boolean }
  | { ok: false; status: FingerprintSample['status']; reason: string; count: number };

async function readSseSample(
  body: ReadableStream<Uint8Array>,
  protocol: FingerprintResolvedProtocol,
  expected: number,
  relaxedMode: boolean,
  controller: AbortController,
): Promise<SseOutcome> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let rawText = '';
  let finish = '';
  let terminal = false;
  let earlyStopped = false;
  let trimmedText = '';
  let errorOutcome: SseOutcome | null = null;

  const acceptText = (next: string, final = false) => {
    rawText = next;
    if (!relaxedMode) return;
    const numbers = parseNumbers(final ? rawText : rawText.replace(/\d+$/, ''));
    if (numbers.length >= expected) {
      trimmedText = numbers.slice(0, expected).join(', ');
      earlyStopped = true;
    }
  };

  const appendText = (part: string) => {
    if (!part || earlyStopped) return;
    acceptText(rawText + part, false);
  };

  const handleFrame = (frame: string) => {
    const lines = frame.split(/\r\n|\r|\n/);
    let eventName = '';
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).replace(/^ /, ''));
    }
    const payload = dataLines.join('\n');
    if (!payload) return;
    if (payload.trim() === '[DONE]') {
      terminal = true;
      return;
    }
    const data = asRecord(JSON.parse(payload));
    const eventType = asString(data.type) || eventName;
    if (data.error || eventType === 'error') {
      errorOutcome = { ok: false, status: 'failed', reason: '上游返回错误事件', count: parseNumbers(rawText).length };
      return;
    }
    if (protocol === 'chat_completions') {
      const choices = asRecords(data.choices);
      const choice = choices.find(item => item.index === 0) ?? choices[0];
      const delta = asRecord(choice?.delta);
      if (delta.refusal) {
        errorOutcome = { ok: false, status: 'failed', reason: '模型拒绝了请求', count: parseNumbers(rawText).length };
        return;
      }
      if (typeof choice?.finish_reason === 'string' && choice.finish_reason) {
        finish = choice.finish_reason;
      }
      if (typeof delta.content === 'string') {
        appendText(delta.content);
      }
    } else if (protocol === 'messages') {
      if (eventType === 'content_block_start' && asRecord(data.content_block).type === 'text') {
        appendText(asString(asRecord(data.content_block).text));
      } else if (eventType === 'content_block_delta' && asRecord(data.delta).type === 'text_delta') {
        appendText(asString(asRecord(data.delta).text));
      } else if (eventType === 'message_delta') {
        finish = asString(asRecord(data.delta).stop_reason) || finish;
      } else if (eventType === 'message_stop') {
        terminal = true;
      }
    } else if (protocol === 'gemini') {
      const content = readGeminiContent(data);
      if (content.finish) {
        finish = content.finish;
        terminal = true;
      }
      if (content.text && finish !== 'content_filter') {
        appendText(content.text);
      }
    } else {
      if (eventType === 'response.output_text.delta') {
        appendText(asString(data.delta));
      } else if (eventType === 'response.output_text.done' && !rawText) {
        acceptText(asString(data.text), true);
      } else if (eventType === 'response.output_item.done' && !rawText) {
        acceptText(readResponsesOutputText({ output: [data.item] }), true);
      } else if (eventType === 'response.refusal.delta') {
        errorOutcome = { ok: false, status: 'failed', reason: '模型拒绝了请求', count: parseNumbers(rawText).length };
        return;
      } else if (eventType === 'response.completed') {
        const resp = asRecord(data.response);
        terminal = true;
        finish = asString(resp.status) || 'completed';
        const full = readResponsesOutputText(resp);
        if (full && !earlyStopped) acceptText(full, true);
      } else if (eventType === 'response.failed' || eventType === 'response.incomplete') {
        errorOutcome = { ok: false, status: 'truncated', reason: '回答未正常结束', count: parseNumbers(rawText).length };
        return;
      }
    }
    if (REFUSAL_FINISH_REASONS.has(finish.toLowerCase())) {
      errorOutcome = { ok: false, status: 'failed', reason: '模型拒绝了请求', count: parseNumbers(rawText).length };
    }
  };

  try {
    while (!terminal && !earlyStopped && !errorOutcome) {
      const { done, value } = await reader.read();
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      let boundary: RegExpExecArray | null;
      while (!terminal && !earlyStopped && !errorOutcome && (boundary = /\r\n\r\n|\n\n|\r\r/.exec(buffer))) {
        handleFrame(buffer.slice(0, boundary.index));
        buffer = buffer.slice(boundary.index + boundary[0].length);
      }
      if (done) {
        if (!terminal && !earlyStopped && !errorOutcome && buffer.trim()) {
          handleFrame(buffer);
        }
        break;
      }
    }
  } finally {
    if (earlyStopped || errorOutcome) {
      controller.abort();
      await reader.cancel().catch(() => {});
    }
    reader.releaseLock();
  }

  if (errorOutcome) return errorOutcome;
  if (earlyStopped) {
    return { ok: true, text: trimmedText, count: expected, earlyStopped: true };
  }
  if (!terminal || !TERMINAL_FINISH_REASONS.has(finish.toLowerCase())) {
    return { ok: false, status: 'truncated', reason: '回答未正常结束', count: parseNumbers(rawText).length };
  }
  const numbers = parseNumbers(rawText);
  if (numbers.length < expected) {
    return { ok: false, status: 'invalid', reason: '有效数字不足', count: numbers.length };
  }
  if (relaxedMode && numbers.length > expected) {
    return { ok: true, text: numbers.slice(0, expected).join(', '), count: expected, earlyStopped: false };
  }
  return { ok: true, text: rawText, count: numbers.length, earlyStopped: false };
}

export async function collectSample(
  pin: Pinned,
  challenge: Challenge,
  optionsOrTimeoutMs: number | FingerprintSampleOptions = FINGERPRINT_DEFAULTS.timeoutMs,
): Promise<{ summary: FingerprintSample; text: string }> {
  const opts: FingerprintSampleOptions = typeof optionsOrTimeoutMs === 'number'
    ? { timeoutMs: optionsOrTimeoutMs }
    : (optionsOrTimeoutMs ?? {});
  const { selected, channelProxyUrl } = pin;
  const { site } = selected;
  const started = Date.now();
  const expected = challenge.expected_count;
  const effectiveTimeoutMs = typeof opts.timeoutMs === 'number'
    && Number.isSafeInteger(opts.timeoutMs)
    && opts.timeoutMs >= FINGERPRINT_LIMITS.timeoutMs.min
    && opts.timeoutMs <= FINGERPRINT_LIMITS.timeoutMs.max
    ? opts.timeoutMs
    : FINGERPRINT_DEFAULTS.timeoutMs;
  const reasoningEffort = typeof opts.reasoningEffort === 'string' ? opts.reasoningEffort.trim() : '';
  const serviceTier = opts.serviceTier ?? FINGERPRINT_DEFAULTS.serviceTier;
  const stream = opts.stream === true;
  const relaxedMode = opts.relaxedMode === true;

  const failure = (reason: string, status: FingerprintSample['status'] = 'failed', count = 0) => ({
    text: '',
    summary: { status, expected, count, latencyMs: Date.now() - started, reason },
  });

  const lease = await proxyChannelCoordinator.acquireSiteLease({ siteId: site.id, maxConcurrency: site.maxConcurrency });
  if (lease.status === 'timeout') return failure('站点并发等待超时');

  const timeoutSignal = AbortSignal.timeout(effectiveTimeoutMs);
  const localController = new AbortController();
  const signal = AbortSignal.any([timeoutSignal, localController.signal]);

  try {
    const built = buildSampleUpstreamRequest(pin, challenge, { reasoningEffort, serviceTier, stream });
    const response = await dispatchRuntimeRequest({
      siteUrl: site.url,
      targetUrl: built.targetUrl,
      signal,
      request: {
        endpoint: built.endpoint,
        path: built.path,
        headers: built.headers,
        body: built.body,
        ...(built.runtime ? { runtime: built.runtime } : {}),
      },
      buildInit: (_url, next) => withSiteRecordProxyRequestInit(site, {
        method: 'POST',
        headers: next.headers,
        body: JSON.stringify(next.body),
        redirect: 'error',
      }, channelProxyUrl),
    });

    if (!response.ok) {
      await readRuntimeResponseText(response).catch(() => '');
      return failure('上游 HTTP ' + response.status);
    }

    const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
    if (contentType.includes('text/event-stream')) {
      if (!response.body) return failure('上游返回空流', 'failed');
      const outcome = await readSseSample(
        response.body as ReadableStream<Uint8Array>,
        pin.protocol,
        expected,
        relaxedMode,
        localController,
      );
      if (!outcome.ok) return failure(outcome.reason, outcome.status, outcome.count);
      return {
        text: outcome.text,
        summary: { status: 'complete', expected, count: outcome.count, latencyMs: Date.now() - started },
      };
    }

    const raw = await readRuntimeResponseText(response);
    const parsed = readAnswer(raw, selected.actualModel, pin.protocol);
    if ('error' in parsed) return failure(parsed.error, parsed.status);
    const numbers = parseNumbers(parsed.text);
    if (numbers.length < expected) return failure('有效数字不足', 'invalid', numbers.length);
    if (relaxedMode && numbers.length > expected) {
      return {
        text: numbers.slice(0, expected).join(', '),
        summary: { status: 'complete', expected, count: expected, latencyMs: Date.now() - started },
      };
    }
    return {
      text: parsed.text,
      summary: { status: 'complete', expected, count: numbers.length, latencyMs: Date.now() - started },
    };
  } catch (error) {
    if (error instanceof FingerprintError) {
      return failure(error.message);
    }
    // Never persist raw provider errors: they may contain request headers or URLs.
    return failure(timeoutSignal.aborted ? '上游请求超时' : '上游请求失败或响应格式无效');
  } finally {
    lease.lease.release();
  }
}
