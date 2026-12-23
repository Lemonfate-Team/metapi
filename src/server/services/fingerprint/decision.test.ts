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
    expect(evaluateRound(scored, samples.slice(1), 'expected')).toMatchObject({ status: 'partial', confidence: null });
    expect(evaluateRound(scored, [...samples.slice(1), { ...samples[0], status: 'truncated' }], 'expected'))
      .toMatchObject({ status: 'partial', confidence: null });
    expect(evaluateRound({ ...scored, used_outputs: 2 }, samples, 'expected').confidence).toBeNull();
    expect(evaluateRound({ ...scored, probability_status: 'unavailable' }, samples, 'expected').confidence).toBeNull();
    expect(evaluateRound({ ...scored, decision: 'not_model' }, samples, 'expected').status).toBe('inconclusive');
  });

  it('alerts on round two including exactly 90%, and does not repeat a delivered alert', () => {
    expect(alertState(current)).toMatchObject({ streak: 1, shouldAlert: false });
    expect(alertState(current, previous)).toMatchObject({ streak: 2, shouldAlert: true });
    for (const alert of ['sent', 'suppressed']) {
      expect(alertState(current, { ...previous, streak: 3, alert })).toMatchObject({ shouldAlert: false, suppressed: true });
    }
    expect(alertState(current, { ...previous, streak: 2, alert: 'failed' }).shouldAlert).toBe(true);
  });

  it.each(['failed', 'partial', 'inconclusive', 'match', 'interrupted', 'unconfirmed'])('resets after %s', status => {
    expect(alertState({ ...current, status }, previous)).toMatchObject({ streak: 0, shouldAlert: false });
  });

  it('does not round up confidence or merge different bindings', () => {
    for (const confidence of [0.89999, null, NaN, 1.1]) {
      expect(alertState({ ...current, confidence }, previous)).toMatchObject({ streak: 0, shouldAlert: false });
    }
    expect(alertState({ ...current, contextKey: 'two' }, previous)).toMatchObject({ streak: 1, shouldAlert: false });
  });
});
