import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { matchExpected } from '../../../shared/fingerprint.js';

const mocks = vi.hoisted(() => ({
  loadDetector: vi.fn(),
  dataDir: '',
}));

vi.mock('lmfpd-sdk', () => ({ loadDetector: mocks.loadDetector }));
vi.mock('../../config.js', () => ({
  get config() {
    return { dataDir: mocks.dataDir };
  },
}));

const models = [
  { id: 'vendor/alpha-v1', displayName: 'Alpha' },
  { id: 'first/beta', displayName: 'Beta' },
  { id: 'other/beta', displayName: 'Beta' },
];

function writeBundle(dir: string, builtAt: string, modelIds: string[]) {
  const folder = join(dir, 'dubias');
  mkdirSync(folder, { recursive: true });
  const headerJson = Buffer.from(JSON.stringify({
    schema: 'lmfpd-data-v1',
    built_at: builtAt,
    models: modelIds.map(id => ({ id, display_name: id })),
  }), 'utf8');
  const len = Buffer.alloc(4);
  len.writeUInt32LE(headerJson.length, 0);
  writeFileSync(join(folder, 'data.bin'), Buffer.concat([len, headerJson, Buffer.alloc(16)]));
}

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

describe('Dubias reference bank status and refresh', () => {
  let refModule: typeof import('./reference.js');
  let dir: string;

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'metapi-fp-ref-'));
    mocks.dataDir = dir;
    vi.resetAllMocks();
    refModule = await import('./reference.js');
    refModule.__resetReferenceStateForTests();
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('reports unloaded before cache exists, loads new version, and reports cached background refresh honestly', async () => {
    expect(await refModule.getFingerprintCatalogueStatus()).toMatchObject({
      status: 'unloaded',
      version: null,
      modelCount: 0,
      cached: false,
    });

    mocks.loadDetector.mockImplementationOnce(async () => {
      writeBundle(dir, '2026-12-01T00:00:00Z', ['alpha', 'beta']);
      return { builtAt: '2026-12-01T00:00:00Z', analyze: vi.fn() };
    });
    const first = await refModule.refreshFingerprintCatalogue();
    expect(first.outcome).toBe('loaded');
    expect(first.status).toMatchObject({
      status: 'ready',
      version: '2026-12-01T00:00:00Z',
      modelCount: 2,
      cached: true,
    });

    mocks.loadDetector.mockResolvedValueOnce({ builtAt: '2026-12-01T00:00:00Z', analyze: vi.fn() });
    const cachedRefresh = await refModule.refreshFingerprintCatalogue();
    expect(cachedRefresh.outcome).toBe('refresh_requested_cached');
    expect(cachedRefresh.message).toContain('后台检查更新');
    expect(mocks.loadDetector).toHaveBeenLastCalledWith(expect.objectContaining({ ttl: 0 }));

    // Simulate SDK background update finishing on disk.
    writeBundle(dir, '2026-12-20T00:00:00Z', ['alpha', 'beta', 'gamma']);
    const afterBg = await refModule.getFingerprintCatalogueStatus();
    expect(afterBg).toMatchObject({
      version: '2026-12-20T00:00:00Z',
      modelCount: 3,
      cached: true,
    });
  });

  it('preserves existing cache and lastGood on refresh failure', async () => {
    writeBundle(dir, '2026-12-01T00:00:00Z', ['alpha']);
    mocks.loadDetector.mockResolvedValueOnce({ builtAt: '2026-12-01T00:00:00Z', analyze: vi.fn() });
    await refModule.getReference();

    mocks.loadDetector.mockRejectedValueOnce(new Error('network-secret-token'));
    const failed = await refModule.refreshFingerprintCatalogue();
    expect(failed.outcome).toBe('failed');
    expect(failed.message).not.toContain('network-secret-token');
    expect(failed.message).toContain('本地缓存');
    expect(failed.catalogue?.version).toBe('2026-12-01T00:00:00Z');
    expect(failed.status).toMatchObject({
      status: 'error',
      version: '2026-12-01T00:00:00Z',
      cached: true,
    });
  });

  it('deduplicates concurrent refresh requests via single-flight', async () => {
    writeBundle(dir, '2026-12-01T00:00:00Z', ['alpha']);
    let resolveLoad!: (value: { builtAt: string; analyze: () => void }) => void;
    mocks.loadDetector.mockImplementationOnce(() => new Promise(resolve => { resolveLoad = resolve; }));

    const p1 = refModule.refreshFingerprintCatalogue();
    const p2 = refModule.refreshFingerprintCatalogue();
    await vi.waitFor(() => expect(mocks.loadDetector).toHaveBeenCalledTimes(1));
    resolveLoad({ builtAt: '2026-12-01T00:00:00Z', analyze: vi.fn() });
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toEqual(r2);
  });
});
