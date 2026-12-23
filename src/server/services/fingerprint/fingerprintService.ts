import { createHash } from 'node:crypto';
import { and, eq, lt, ne } from 'drizzle-orm';
import { generateChallenges, type Output } from 'lmfpd-sdk';
import {
  FINGERPRINT_DEFAULTS,
  FINGERPRINT_LIMITS,
  matchExpected,
  type FingerprintEffectiveSettings,
  type FingerprintRun,
  type FingerprintSample,
} from '../../../shared/fingerprint.js';
import { db, schema } from '../../db/index.js';
import { insertAndGetById } from '../../db/insertHelpers.js';
import { alertState, evaluateRound } from './decision.js';
import { getReference } from './reference.js';
import { collectSample, pinUpstream } from './sample.js';
import { getFingerprintSettings, resolveEffectiveSettings } from './settings.js';
import { FingerprintError, latestRun, loadTarget, resolveTargetSelection, type Target, type Run } from './targets.js';

const runs = schema.fingerprintRuns;
const now = () => new Date().toISOString();
let busy = false;

async function shouldInterrupt(run: Run, target: Target): Promise<boolean> {
  const current = await loadTarget(target.id);
  if (current.revision !== target.revision || !current.enabled) return true;
  if (run.trigger === 'scheduled') {
    if (!current.scheduled) return true;
    const globalSettings = await getFingerprintSettings();
    if (!globalSettings.enabled) return true;
  }
  return false;
}

async function executeRound(run: Run, target: Target, effective: FingerprintEffectiveSettings, previous?: Run) {
  const samples: FingerprintSample[] = [];
  const save = async (values: Partial<Run>) => {
    await db.update(runs).set({ ...values, samplesJson: JSON.stringify(samples) })
      .where(and(eq(runs.id, run.id), eq(runs.status, 'running'))).run();
  };
  const sampleCount = effective.sampleCount.value;
  const timeoutMs = effective.timeoutMs.value;
  const apiProtocol = effective.apiProtocol.value;
  const reasoningEffort = effective.reasoningEffort.value;
  const serviceTier = effective.serviceTier.value;
  const stream = effective.stream.value;
  const parallel = effective.parallel.value;
  const relaxedMode = effective.relaxedMode.value;
  const sampleOptions = { timeoutMs, reasoningEffort, serviceTier, stream, relaxedMode };
  let failure = 'Dubias 参考库加载失败，请检查网络或本地缓存';
  try {
    // Load locally before touching the upstream, including discovery requests.
    const reference = await getReference();
    const expected = matchExpected(target.requestedModel, reference.models, target.expectedOverride);
    await save({ expectedModel: expected, referenceVersion: reference.version });
    failure = '通道绑定已变化或不可用，请检查检测目标';
    const selected = await resolveTargetSelection(target);
    const pin = await pinUpstream(selected, apiProtocol);
    const contextKey = createHash('sha256').update(JSON.stringify([
      target.revision, target.channelId, target.siteId, target.unitId, selected.account.id,
      selected.token?.id, selected.tokenValue, selected.site.customHeaders, pin.baseUrl, pin.endpoint,
      pin.protocol, reasoningEffort, serviceTier, stream, relaxedMode,
      target.actualModel, expected,
    ])).digest('hex');
    await save({ accountId: selected.account.id, tokenId: selected.token?.id ?? null, contextKey });
    const outputs: Output[] = [];
    const challenges = generateChallenges(sampleCount);
    failure = '指纹样本采集失败';
    if (parallel) {
      if (await shouldInterrupt(run, target)) {
        await save({ status: 'interrupted', reason: '检测配置已变更', finishedAt: now() });
        return;
      }
      const results = await Promise.all(
        challenges.map(challenge => collectSample(pin, challenge, sampleOptions)),
      );
      for (const result of results) samples.push(result.summary);
      if (await shouldInterrupt(run, target)) {
        await save({ status: 'interrupted', reason: '检测配置已变更', finishedAt: now() });
        return;
      }
      const firstIncomplete = results.find(result => result.summary.status !== 'complete');
      if (firstIncomplete) {
        const hasFailed = results.some(result => result.summary.status === 'failed');
        await save({
          status: hasFailed ? 'failed' : 'partial',
          reason: firstIncomplete.summary.reason || '样本不完整',
          finishedAt: now(),
        });
        return;
      }
      for (let i = 0; i < challenges.length; i++) {
        outputs.push({ text: results[i].text, expected_count: challenges[i].expected_count });
      }
      await save({});
    } else {
      for (const challenge of challenges) {
        if (await shouldInterrupt(run, target)) {
          await save({ status: 'interrupted', reason: '检测配置已变更', finishedAt: now() });
          return;
        }
        const { summary, text } = await collectSample(pin, challenge, sampleOptions);
        samples.push(summary);
        if (summary.status !== 'complete') {
          // An incomplete round can no longer qualify for calibrated scoring; avoid spending more tokens.
          await save({
            status: summary.status === 'failed' ? 'failed' : 'partial',
            reason: summary.reason || '样本不完整',
            finishedAt: now(),
          });
          return;
        }
        outputs.push({ text, expected_count: challenge.expected_count });
        await save({});
      }
    }
    failure = 'Dubias 无法对本轮样本评分';
    const analysis = reference.detector.analyze(outputs, {
      strict: !relaxedMode && sampleCount === FINGERPRINT_LIMITS.sampleCount.max,
    });
    const verdict = evaluateRound(analysis, samples, expected);
    const state = alertState(
      { ...verdict, contextKey },
      previous,
      {
        confidenceThreshold: effective.confidenceThreshold.value,
        alertStreak: effective.alertStreak.value,
      },
    );
    if (await shouldInterrupt(run, target)) {
      await save({ status: 'interrupted', reason: '检测配置已变更', finishedAt: now() });
      return;
    }
    // Alerts are persisted and displayed in the page only; never call external notification channels.
    await save({
      status: verdict.status,
      reason: verdict.reason,
      confidence: verdict.confidence,
      candidatesJson: JSON.stringify(verdict.candidates),
      streak: state.streak,
      alert: state.alert,
      finishedAt: now(),
    });
  } catch (error) {
    await save({ status: 'failed', reason: error instanceof FingerprintError ? error.message : failure, finishedAt: now() });
  }
}

// Reserve before the first await. Once the durable running row exists, the API
// can return 202 while scheduled sweeps continue to await the same completion.
export async function startFingerprintRun(targetId: number, trigger: FingerprintRun['trigger'] = 'manual') {
  if (busy) throw new FingerprintError('已有指纹检测正在执行，请稍后再试', 409);
  busy = true;
  try {
    const [globalSettings, target] = await Promise.all([getFingerprintSettings(), loadTarget(targetId)]);
    const effective = resolveEffectiveSettings(globalSettings, target);
    if (!effective.targetEnabled) throw new FingerprintError('检测目标已禁用', 409);
    if (trigger === 'scheduled') {
      if (!globalSettings.enabled) throw new FingerprintError('全局模型指纹检测已关闭', 409);
      if (!target.scheduled) throw new FingerprintError('目标已取消巡检', 409);
    }
    const previous = await latestRun(target.id);
    const run = await insertAndGetById<Run>({
      table: runs, idColumn: runs.id, insertErrorMessage: '无法创建指纹检测记录',
      values: {
        targetId: target.id, channelId: target.channelId, siteId: target.siteId,
        accountId: target.unitId ? null : target.accountId, unitId: target.unitId, tokenId: target.tokenId,
        actualModel: target.actualModel, expectedModel: target.expectedOverride,
        trigger, status: 'running', createdAt: now(),
      },
    });
    const finished = executeRound(run, target, effective, previous)
      .catch(() => { console.warn('[fingerprint] 检测结果保存失败，记录编号', run.id); })
      .finally(() => { busy = false; });
    return { runId: run.id, finished };
  } catch (error) {
    busy = false;
    throw error;
  }
}

export async function recoverInterruptedFingerprintRuns() {
  await db.update(runs).set({ status: 'interrupted', reason: '服务重启时检测未完成', finishedAt: now() })
    .where(eq(runs.status, 'running')).run();
}

export async function cleanupFingerprintRuns() {
  const settings = await getFingerprintSettings();
  const retentionDays = Number.isSafeInteger(settings.retentionDays)
    && settings.retentionDays >= FINGERPRINT_LIMITS.retentionDays.min
    && settings.retentionDays <= FINGERPRINT_LIMITS.retentionDays.max
    ? settings.retentionDays
    : FINGERPRINT_DEFAULTS.retentionDays;
  const cutoff = new Date(Date.now() - retentionDays * 86_400_000).toISOString();
  await db.delete(runs).where(and(lt(runs.createdAt, cutoff), ne(runs.status, 'running'))).run();
}
