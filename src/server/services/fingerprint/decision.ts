import type { Analysis } from 'lmfpd-sdk';

import type { FingerprintSample, FingerprintRun } from '../../../shared/fingerprint.js';

export function evaluateRound(analysis: Analysis, samples: FingerprintSample[], expected: string | null):
  Pick<FingerprintRun, 'status' | 'candidates' | 'confidence' | 'reason'> {
  const ranked = analysis.decision === 'scored' || analysis.decision === 'partial';
  const complete = analysis.decision === 'scored' && analysis.used_outputs === 3
    && samples.length === 3 && samples.every(s => s.status === 'complete' && s.count >= s.expected)
    && analysis.diagnostics.length === 3 && analysis.diagnostics.every(d => d.accepted);
  const calibrated = complete && analysis.probability_status === 'reference_calibrated'
    && analysis.probability_scope === 'reference-closed-set'
    && analysis.probability != null && analysis.probability >= 0 && analysis.probability <= 1;
  const candidates = ranked ? analysis.results.slice(0, 5).map(item => ({
    model: item.model, probability: calibrated ? item.probability : null,
  })) : [];
  const first = candidates[0]?.model;
  const confidence = first && calibrated ? analysis.probability : null;
  const status = !first ? 'inconclusive' : !complete ? 'partial' : !expected ? 'unconfirmed'
    : first === expected ? 'match' : 'suspected';
  const reason = !first ? '无法评分' : !complete ? '有效样本不足或回答被截断'
    : !expected ? '请确认预期模型' : !calibrated ? '无校准置信度' : null;
  return { status, candidates, confidence, reason };
}

export function alertState(
  current: { status: string; confidence: number | null; contextKey: string },
  previous?: { contextKey: string | null; streak: number; alert: string | null },
) {
  const qualifies = current.status === 'suspected' && current.confidence !== null
    && current.confidence >= 0.9 && current.confidence <= 1;
  const prior = previous?.contextKey === current.contextKey ? previous : undefined;
  const streak = qualifies ? (prior?.streak ?? 0) + 1 : 0;
  const suppressed = streak > 1 && (prior?.alert === 'sent' || prior?.alert === 'suppressed');
  return { streak, shouldAlert: streak >= 2 && !suppressed, suppressed };
}
