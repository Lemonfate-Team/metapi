import { createHash } from 'node:crypto';
import { and, eq, lt, ne } from 'drizzle-orm';
import { generateChallenges, type Output } from 'lmfpd-sdk';
import { matchExpected, type FingerprintRun, type FingerprintSample } from '../../../shared/fingerprint.js';
import { db, schema } from '../../db/index.js';
import { insertAndGetById } from '../../db/insertHelpers.js';
import { sendNotification } from '../notifyService.js';
import { alertState, evaluateRound } from './decision.js';
import { getReference } from './reference.js';
import { collectSample, pinUpstream } from './sample.js';
import { FingerprintError, latestRun, loadTarget, resolveTargetSelection, type Target, type Run } from './targets.js';

const runs = schema.fingerprintRuns;
const now = () => new Date().toISOString();
let busy = false;

type Verdict = ReturnType<typeof evaluateRound>;

async function notifyMismatch(target: Target, selectedAccount: number, expected: string, verdict: Verdict): Promise<FingerprintRun['alert']> {
  try {
    const result = await sendNotification('Dubias 模型指纹疑似不符', [
      '通道 #' + target.channelId + ' · 站点 #' + target.siteId + ' · 账号 #' + selectedAccount,
      '请求模型：' + target.requestedModel + '，上游模型：' + target.actualModel,
      '预期：' + expected + '，首选候选：' + verdict.candidates[0].model,
      '参考库内置信度：' + ((verdict.confidence ?? 0) * 100).toFixed(1) + '%',
      '连续两轮完整检测均疑似不符，请管理员复核。通道未变更。',
    ].join('\n'), 'warning');
    if (result.throttled) return 'throttled';
    if (!result.attempted) return 'unconfigured';
    return result.succeeded > 0 ? 'sent' : 'failed';
  } catch {
    return 'failed';
  }
}

async function executeRound(run: Run, target: Target, previous?: Run) {
  const samples: FingerprintSample[] = [];
  const save = async (values: Partial<Run>) => {
    await db.update(runs).set({ ...values, samplesJson: JSON.stringify(samples) })
      .where(and(eq(runs.id, run.id), eq(runs.status, 'running'))).run();
  };
  let failure = 'Dubias 参考库加载失败，请检查网络或本地缓存';
  try {
    // Load locally before touching the upstream, including discovery requests.
    const reference = await getReference();
    const expected = matchExpected(target.requestedModel, reference.models, target.expectedOverride);
    await save({ expectedModel: expected, referenceVersion: reference.version });
    failure = '通道绑定已变化或不可用，请检查检测目标';
    const selected = await resolveTargetSelection(target);
    const pin = await pinUpstream(selected);
    const contextKey = createHash('sha256').update(JSON.stringify([
      target.revision, target.channelId, target.siteId, target.unitId, selected.account.id,
      selected.token?.id, selected.tokenValue, selected.site.customHeaders, pin.baseUrl, pin.endpoint,
      target.actualModel, expected,
    ])).digest('hex');
    await save({ accountId: selected.account.id, tokenId: selected.token?.id ?? null, contextKey });
    const outputs: Output[] = [];
    failure = '指纹样本采集失败';
    for (const challenge of generateChallenges(3)) {
      const current = await loadTarget(target.id);
      if (current.revision !== target.revision || (run.trigger === 'scheduled' && !current.scheduled)) {
        await save({ status: 'interrupted', reason: '检测配置已变更', finishedAt: now() });
        return;
      }
      const { summary, text } = await collectSample(pin, challenge);
      samples.push(summary);
      if (summary.status !== 'complete') {
        // A strict round can no longer qualify; avoid spending more tokens.
        await save({ status: summary.status === 'failed' ? 'failed' : 'partial',
          reason: summary.reason || '样本不完整', finishedAt: now() });
        return;
      }
      outputs.push({ text, expected_count: challenge.expected_count });
      await save({});
    }
    failure = 'Dubias 无法对本轮样本评分';
    const analysis = reference.detector.analyze(outputs, { strict: true });
    const verdict = evaluateRound(analysis, samples, expected);
    const state = alertState({ ...verdict, contextKey }, previous);
    let alert: FingerprintRun['alert'] = state.suppressed ? 'suppressed' : null;
    if (verdict.status === 'match' && previous?.contextKey === contextKey
      && (previous.alert === 'sent' || previous.alert === 'suppressed')) alert = 'recovered';
    const current = await loadTarget(target.id);
    if (current.revision !== target.revision || (run.trigger === 'scheduled' && !current.scheduled)) {
      await save({ status: 'interrupted', reason: '检测配置已变更', finishedAt: now() });
      return;
    }
    if (state.shouldAlert && expected) alert = await notifyMismatch(target, selected.account.id, expected, verdict);
    await save({ status: verdict.status, reason: verdict.reason, confidence: verdict.confidence,
      candidatesJson: JSON.stringify(verdict.candidates), streak: state.streak, alert, finishedAt: now() });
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
    const target = await loadTarget(targetId);
    if (trigger === 'scheduled' && !target.scheduled) throw new FingerprintError('目标已取消巡检', 409);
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
    const finished = executeRound(run, target, previous)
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
  const cutoff = new Date(Date.now() - 90 * 86_400_000).toISOString();
  await db.delete(runs).where(and(lt(runs.createdAt, cutoff), ne(runs.status, 'running'))).run();
}
