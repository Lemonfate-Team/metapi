import { describe, expect, it } from 'vitest';
import { matchExpected } from '../../../shared/fingerprint.js';

const models = [
  { id: 'vendor/alpha-v1', displayName: 'Alpha' },
  { id: 'first/beta', displayName: 'Beta' },
  { id: 'other/beta', displayName: 'Beta' },
];

describe('Dubias reference matching', () => {
  it.each([
    [' FIRST/Beta ', 'first/beta'], [' Alpha ', 'vendor/alpha-v1'], ['gateway/alpha-v1', 'vendor/alpha-v1'],
    ['gateway/Alpha', 'vendor/alpha-v1'], ['Beta', null], ['gateway/beta', null], ['alpha-v2', null], ['', null],
  ])('matches %s only when unique', (name, id) => {
    expect(matchExpected(name, models)).toBe(id);
  });

  it('requires the exact administrator override, including when the bank changes', () => {
    expect(matchExpected('Alpha', models, 'first/beta')).toBe('first/beta');
    expect(matchExpected('Alpha', models, 'removed')).toBeNull();
  });
});
