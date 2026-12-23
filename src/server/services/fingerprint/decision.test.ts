import type { Analysis } from 'lmfpd-sdk';
import { describe, expect, it } from 'vitest';
import { alertState, evaluateRound } from './decision.js';

const samples = Array.from({ length: 3 }, () => ({ status: 'complete' as const, expected: 300, count: 300, latencyMs: 1 }));
const scored = {
  decision: 'scored', probability: 0.9, probability_status: 'reference_calibrated', probability_scope: 'reference-closed-set',
  results: [{ model: 'other', probability: 0.9 }], used_outputs: 3,
  diagnostics: samples.map(() => ({ accepted: true })),
} as Analysis;
const current = { status: 'suspected', confidence: 0.9, contextKey: 'one' };
const previous = { contextKey: 'one', streak: 1, alert: null };

describe('Dubias decisions', () => {
  it('only rates three complete and accepted samples', () => {
    expect(evaluateRound(scored, samples, 'other')).toMatchObject({ status: 'match', confidence: 0.9 });
    expect(evaluateRound(scored, samples, null).status).toBe('unconfirmed');
    expect(evaluateRound(scored, samples, 'expected')).toMatchObject({ status: 'suspected', confidence: 0.9 });
    expect(evaluateRound(scored, samples.slice(1), 'expected')).toMatchObject({
      status: 'partial',
      confidence: null,
      candidates: [{ model: 'other', probability: null }],
      reason: '样本数不足 3 个，仅提供参考排名，无法计算校准置信度',
    });
    expect(evaluateRound({ ...scored, decision: 'partial', probability: null, probability_status: 'unavailable', used_outputs: 1 }, samples.slice(0, 1), 'expected'))
      .toMatchObject({
        status: 'partial',
        confidence: null,
        candidates: [{ model: 'other', probability: null }],
      });
    expect(evaluateRound(scored, [...samples.slice(1), { ...samples[0], status: 'truncated' }], 'expected'))
      .toMatchObject({ status: 'partial', confidence: null, reason: '有效样本不足或回答被截断' });
    expect(evaluateRound({ ...scored, used_outputs: 2 }, samples, 'expected').confidence).toBeNull();
    expect(evaluateRound({ ...scored, probability_status: 'unavailable' }, samples, 'expected').confidence).toBeNull();
    expect(evaluateRound({ ...scored, decision: 'not_model' }, samples, 'expected').status).toBe('inconclusive');
  });

  it('persists suspected/suppressed/recovered alert states without external sends and supports legacy states', () => {
    expect(alertState(current)).toMatchObject({ streak: 1, shouldAlert: false, suppressed: false, alert: null });
    expect(alertState(current, previous)).toMatchObject({ streak: 2, shouldAlert: true, suppressed: false, alert: 'suspected' });
    for (const alert of ['suspected', 'sent', 'suppressed']) {
      expect(alertState(current, { ...previous, streak: 2, alert }))
        .toMatchObject({ streak: 3, shouldAlert: false, suppressed: true, alert: 'suppressed' });
      expect(alertState({ ...current, status: 'match' }, { ...previous, streak: 2, alert }))
        .toMatchObject({ streak: 0, shouldAlert: false, suppressed: false, alert: 'recovered' });
    }
    expect(alertState(current, { ...previous, streak: 2, alert: 'failed' }))
      .toMatchObject({ streak: 3, shouldAlert: true, suppressed: false, alert: 'suspected' });
  });

  it('applies custom confidenceThreshold and alertStreak policies', () => {
    expect(alertState({ ...current, confidence: 0.78 }, undefined, { confidenceThreshold: 0.8, alertStreak: 1 }))
      .toMatchObject({ streak: 0, shouldAlert: false, alert: null });
    expect(alertState({ ...current, confidence: 0.8 }, undefined, { confidenceThreshold: 0.8, alertStreak: 1 }))
      .toMatchObject({ streak: 1, shouldAlert: true, suppressed: false, alert: 'suspected' });
    expect(alertState({ ...current, confidence: 0.95 }, previous, { confidenceThreshold: 0.9, alertStreak: 3 }))
      .toMatchObject({ streak: 2, shouldAlert: false, alert: null });
    expect(alertState({ ...current, confidence: 0.95 }, { ...previous, streak: 2 }, { confidenceThreshold: 0.9, alertStreak: 3 }))
      .toMatchObject({ streak: 3, shouldAlert: true, alert: 'suspected' });
  });

  it.each(['failed', 'partial', 'inconclusive', 'match', 'interrupted', 'unconfirmed'])('resets after %s', status => {
    expect(alertState({ ...current, status }, previous)).toMatchObject({ streak: 0, shouldAlert: false, alert: null });
  });

  it('does not round up confidence or merge different bindings', () => {
    for (const confidence of [0.89999, null, NaN, 1.1]) {
      expect(alertState({ ...current, confidence }, previous)).toMatchObject({ streak: 0, shouldAlert: false, alert: null });
    }
    expect(alertState({ ...current, contextKey: 'two' }, previous)).toMatchObject({ streak: 1, shouldAlert: false, alert: null });
  });
});
