import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock('../db/index.js', () => ({
  db: {
    select: () => ({ from: () => ({ where: () => ({ get: mocks.get }) }) }),
  },
  schema: { settings: { key: 'key' } },
}));
vi.mock('../db/upsertSetting.js', () => ({ upsertSetting: vi.fn() }));

import { loadUpdateCenterConfig, normalizeUpdateCenterConfig } from './updateCenterConfigService.js';

describe('brand update center config', () => {
  it('forces every stored configuration to the read-only default', () => {
    expect(normalizeUpdateCenterConfig({ enabled: true, channel: 'development', autoCheck: true }))
      .toEqual({ enabled: false, channel: 'stable', autoCheck: false });
  });

  it.each([
    ['v2 enabled', JSON.stringify({ enabled: true, channel: 'stable', autoCheck: true })],
    ['legacy enabled', JSON.stringify({ enabled: true, channel: 'development', githubReleasesEnabled: true })],
    ['invalid', 'true'],
  ])('ignores %s persisted configuration', async (_label, stored) => {
    mocks.get.mockReset().mockResolvedValue({ value: stored });
    expect(await loadUpdateCenterConfig()).toEqual({ enabled: false, channel: 'stable', autoCheck: false });
  });
});
