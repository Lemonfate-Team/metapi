import { parseNumbers, type Challenge } from 'lmfpd-sdk';
import { FINGERPRINT_DEFAULTS, FINGERPRINT_LIMITS, type FingerprintSample } from '../../../shared/fingerprint.js';
import { readRuntimeResponseText } from '../../proxy-core/executors/types.js';
import { buildUpstreamUrl } from '../../proxy-core/orchestration/upstreamRequest.js';
import { collectResponsesFinalPayloadFromSseText, looksLikeResponsesSseText } from '../../proxy-core/runtime/responsesSseFinal.js';
import { unwrapGeminiCliPayload } from '../../transformers/gemini/generate-content/cliBridge.js';
import { normalizeUpstreamFinalResponse } from '../../transformers/shared/chatFormatsCore.js';
import { openAiResponsesTransformer } from '../../transformers/openai/responses/index.js';
import { getOauthInfoFromAccount } from '../oauth/oauthAccount.js';
import { buildOauthProviderHeaders } from '../oauth/service.js';
import { proxyChannelCoordinator } from '../proxyChannelCoordinator.js';
import { dispatchRuntimeRequest } from '../runtimeDispatch.js';
import { requireSiteApiBaseUrl } from '../siteApiEndpointService.js';
import { resolveChannelProxyUrl, withSiteRecordProxyRequestInit } from '../siteProxy.js';
import type { SelectedChannel } from '../tokenRouter.js';
import { buildUpstreamEndpointRequest, resolveUpstreamEndpointCandidates } from '../upstreamEndpointRuntime.js';

export async function pinUpstream(selected: SelectedChannel) {
  const { site, account, actualModel } = selected;
  const oauth = getOauthInfoFromAccount(account);
  const [endpoint] = await resolveUpstreamEndpointCandidates(
    { site, account }, actualModel, 'openai', actualModel, undefined,
    { oauthProvider: oauth?.provider, skipCatalogLookup: true },
  );
  if (!endpoint) throw new Error('No available endpoint');
  return { selected, endpoint, oauth, baseUrl: await requireSiteApiBaseUrl(site),
    providerHeaders: buildOauthProviderHeaders({ account, downstreamHeaders: {} }),
    channelProxyUrl: resolveChannelProxyUrl(site, account.extraConfig) };
}

type Pinned = Awaited<ReturnType<typeof pinUpstream>>;

// Normalization can synthesize a stop reason for an incomplete reply. Require an
// explicit terminal marker from the original provider before using a sample.
function readAnswer(raw: string, model: string) {
  const sse = looksLikeResponsesSseText(raw);
  if (sse && !openAiResponsesTransformer.pullSseEvents(raw).events.some(event => {
    try { return (JSON.parse(event.data).type || event.event) === 'response.completed'; }
    catch { return false; }
  })) return null;
  const payload = unwrapGeminiCliPayload(sse
    ? collectResponsesFinalPayloadFromSseText(raw, model).payload : JSON.parse(raw));
  if (!payload || typeof payload !== 'object') return null;
  const body = payload as { choices?: { finish_reason?: string }[]; candidates?: { finishReason?: string }[];
    status?: string; stop_reason?: string; error?: unknown; incomplete_details?: unknown };
  const reason = body.choices?.[0]?.finish_reason ?? body.candidates?.[0]?.finishReason ?? body.stop_reason ?? body.status;
  if (body.error || body.incomplete_details || !['stop', 'end_turn', 'completed'].includes(String(reason).toLowerCase())) return null;
  const answer = normalizeUpstreamFinalResponse(payload, model);
  return answer.toolCalls.length ? null : answer.content;
}

export async function collectSample(
  pin: Pinned,
  challenge: Challenge,
  timeoutMs: number = FINGERPRINT_DEFAULTS.timeoutMs,
): Promise<{ summary: FingerprintSample; text: string }> {
  const { selected, endpoint, oauth, baseUrl, providerHeaders, channelProxyUrl } = pin;
  const { actualModel, site, tokenValue } = selected;
  const started = Date.now();
  const expected = challenge.expected_count;
  const effectiveTimeoutMs = typeof timeoutMs === 'number'
    && Number.isSafeInteger(timeoutMs)
    && timeoutMs >= FINGERPRINT_LIMITS.timeoutMs.min
    && timeoutMs <= FINGERPRINT_LIMITS.timeoutMs.max
    ? timeoutMs
    : FINGERPRINT_DEFAULTS.timeoutMs;
  const failure = (reason: string, status: FingerprintSample['status'] = 'failed', count = 0) => ({
    text: '', summary: { status, expected, count, latencyMs: Date.now() - started, reason },
  });
  const lease = await proxyChannelCoordinator.acquireSiteLease({ siteId: site.id, maxConcurrency: site.maxConcurrency });
  if (lease.status === 'timeout') return failure('站点并发等待超时');
  const signal = AbortSignal.timeout(effectiveTimeoutMs);
  try {
    const request = buildUpstreamEndpointRequest({
      endpoint, modelName: actualModel, stream: false, tokenValue, oauthProvider: oauth?.provider,
      oauthProjectId: oauth?.projectId, sitePlatform: site.platform, siteUrl: site.url,
      openaiBody: { model: actualModel, messages: [{ role: 'user', content: challenge.prompt }], max_tokens: 8192, stream: false },
      downstreamFormat: 'openai', downstreamHeaders: {}, providerHeaders,
    });
    const response = await dispatchRuntimeRequest({
      siteUrl: site.url, targetUrl: buildUpstreamUrl(baseUrl, request.path), signal,
      request: { endpoint, ...request },
      buildInit: (_url, next) => withSiteRecordProxyRequestInit(site, {
        method: 'POST', headers: next.headers, body: JSON.stringify(next.body), redirect: 'error',
      }, channelProxyUrl),
    });
    const raw = await readRuntimeResponseText(response);
    if (!response.ok) return failure('上游 HTTP ' + response.status);
    const text = readAnswer(raw, actualModel);
    if (text === null) return failure('回答未正常结束', 'truncated');
    const count = parseNumbers(text).length;
    if (count < expected) return failure('有效数字不足', 'invalid', count);
    return { text, summary: { status: 'complete', expected, count, latencyMs: Date.now() - started } };
  } catch {
    // Never persist raw provider errors: they may contain request headers or URLs.
    return failure(signal.aborted ? '上游请求超时' : '上游请求失败或响应格式无效');
  } finally {
    lease.lease.release();
  }
}
