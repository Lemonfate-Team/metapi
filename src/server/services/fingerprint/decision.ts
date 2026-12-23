import type { Analysis } from 'lmfpd-sdk';
import { FINGERPRINT_DEFAULTS, FINGERPRINT_LIMITS, type FingerprintRun, type FingerprintSample } from '../../../shared/fingerprint.js';

const ACTIVE_ALERTS = new Set<string>(['suspected', 'sent', 'suppressed']);

export type AlertPolicy = {
  confidenceThreshold?: number;
  alertStreak?: number;
};

export function evaluateRound(analysis: Analysis, samples: FingerprintSample[], expected: string | null):
  Pick<FingerprintRun, 'status' | 'candidates' | 'confidence' | 'reason'> {
  const ranked = analysis.decision === 'scored' || analysis.decision === 'partial';
  const allSamplesComplete = samples.length > 0 && samples.every(s => s.status === 'complete' && s.count >= s.expected);
  const complete = analysis.decision === 'scored'
    && analysis.used_outputs === FINGERPRINT_LIMITS.sampleCount.max
    && samples.length === FINGERPRINT_LIMITS.sampleCount.max
    && allSamplesComplete
    && analysis.diagnostics.length === FINGERPRINT_LIMITS.sampleCount.max
    && analysis.diagnostics.every(d => d.accepted);
  const calibrated = complete
    && analysis.probability_status === 'reference_calibrated'
    && analysis.probability_scope === 'reference-closed-set'
    && analysis.probability != null
    && Number.isFinite(analysis.probability)
    && analysis.probability >= 0
    && analysis.probability <= 1;
  const candidates = ranked ? analysis.results.slice(0, 5).map(item => ({
    model: item.model,
    probability: calibrated ? item.probability : null,
  })) : [];
  const first = candidates[0]?.model;
  const confidence = first && calibrated ? analysis.probability : null;
  const status = !first ? 'inconclusive' : !complete ? 'partial' : !expected ? 'unconfirmed'
    : first === expected ? 'match' : 'suspected';
  const insufficientSamples = !complete && samples.length < FINGERPRINT_LIMITS.sampleCount.max && allSamplesComplete;
  const reason = !first ? '无法评分'
    : insufficientSamples ? '样本数不足 3 个，仅提供参考排名，无法计算校准置信度'
      : !complete ? '有效样本不足或回答被截断'
        : !expected ? '请确认预期模型'
          : !calibrated ? '无校准置信度'
            : null;
  return { status, candidates, confidence, reason };
}

export function alertState(
  current: { status: string; confidence: number | null; contextKey: string },
  previous?: { contextKey: string | null; streak: number; alert: string | null },
  policy?: AlertPolicy,
): { streak: number; shouldAlert: boolean; suppressed: boolean; alert: FingerprintRun['alert'] } {
  const threshold = typeof policy?.confidenceThreshold === 'number'
    && Number.isFinite(policy.confidenceThreshold)
    && policy.confidenceThreshold >= FINGERPRINT_LIMITS.confidenceThreshold.min
    && policy.confidenceThreshold <= FINGERPRINT_LIMITS.confidenceThreshold.max
    ? policy.confidenceThreshold
    : FINGERPRINT_DEFAULTS.confidenceThreshold;
  const requiredStreak = typeof policy?.alertStreak === 'number'
    && Number.isSafeInteger(policy.alertStreak)
    && policy.alertStreak >= FINGERPRINT_LIMITS.alertStreak.min
    && policy.alertStreak <= FINGERPRINT_LIMITS.alertStreak.max
    ? policy.alertStreak
    : FINGERPRINT_DEFAULTS.alertStreak;

  const qualifies = current.status === 'suspected'
    && current.confidence !== null
    && Number.isFinite(current.confidence)
    && current.confidence >= threshold
    && current.confidence <= 1;
  const prior = previous?.contextKey === current.contextKey ? previous : undefined;
  const priorActive = Boolean(prior?.alert && ACTIVE_ALERTS.has(prior.alert));
  const streak = qualifies ? (prior?.streak ?? 0) + 1 : 0;
  const suppressed = qualifies && streak >= requiredStreak && priorActive;
  const shouldAlert = qualifies && streak >= requiredStreak && !suppressed;
  const recovered = current.status === 'match' && priorActive;
  const alert: FingerprintRun['alert'] = recovered
    ? 'recovered'
    : shouldAlert
      ? 'suspected'
      : suppressed
        ? 'suppressed'
        : null;
  return { streak, shouldAlert, suppressed, alert };
}
