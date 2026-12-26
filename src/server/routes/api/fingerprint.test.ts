import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import Fastify from 'fastify';
import { Response } from 'undici';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  FingerprintCatalogueRefreshResult,
  FingerprintCatalogueStatus,
  FingerprintEffectiveSettings,
  FingerprintRun,
  FingerprintSettingsResponse,
  FingerprintTarget,
} from '../../../shared/fingerprint.js';
import type { RuntimeDispatchInput } from '../../proxy-core/executors/types.js';

const mocks = vi.hoisted(() => ({
  analyze: vi.fn(),
  dispatch: vi.fn<(arg: RuntimeDispatchInput) => Promise<Response>>(),
  load: vi.fn(),
  catalogueStatus: vi.fn<() => Promise<FingerprintCatalogueStatus>>(),
  refreshCatalogue: vi.fn<() => Promise<FingerprintCatalogueRefreshResult>>(),
  notify: vi.fn(),
  cronSchedule: vi.fn(),
}));

vi.mock('../../proxy-core/executors/runtimeExecutor.js', () => ({ dispatchRuntimeRequest: mocks.dispatch }));
vi.mock('../../services/notifyService.js', () => ({ sendNotification: mocks.notify }));
vi.mock('../../services/fingerprint/reference.js', () => ({
  getReference: mocks.load,
  getFingerprintCatalogue: mocks.load,
  getFingerprintCatalogueStatus: mocks.catalogueStatus,
  refreshFingerprintCatalogue: mocks.refreshCatalogue,
}));

const models = [{ id: 'alpha', displayName: 'Alpha' }, { id: 'beta', displayName: 'Beta' }];
const answer = Array.from({ length: 335 }, (_, i) => (i % 350) + 1).join(', ');
const response = (finish = 'stop') => new Response(JSON.stringify({
  model: 'secret-upstream-value',
  choices: [{ message: { role: 'assistant', content: answer }, finish_reason: finish }],
}));
const score = (probability = 0.9, model = 'beta', used = 3) => ({
  decision: used === 3 ? 'scored' : 'partial',
  used_outputs: used,
  probability: used === 3 ? probability : null,
  probability_scope: used === 3 ? 'reference-closed-set' : null,
  probability_status: used === 3 ? 'reference_calibrated' : 'unavailable',
  diagnostics: Array.from({ length: used }, () => ({ accepted: true })),
  results: [{ model, probability: used === 3 ? probability : null }],
});

const defaultCatalogueStatus: FingerprintCatalogueStatus = {
  status: 'ready',
  version: 'test-bank',
  modelCount: 2,
  cached: true,
  lastLoadedAt: '2026-12-20T00:00:00.000Z',
  lastRefreshRequestedAt: null,
  lastError: null,
};

const app = Fastify({ logger: false });
const headers = { authorization: 'Bearer admin-test-key' };
let database: typeof import('../../db/index.js');
let scheduler: typeof import('../../services/fingerprint/scheduler.js');
let service: typeof import('../../services/fingerprint/fingerprintService.js');
let cronMod: typeof import('node-cron');
let dir: string;
let channelId: number;
let accountId: number;
let siteId: number;
let routeId: number;
const root = '/api/fingerprint';
const get = (path: string) => app.inject({ method: 'GET', url: root + path, headers });
const put = (path: string, payload: object) => app.inject({ method: 'PUT', url: root + path, headers, payload });
const post = (path: string, payload?: object) => app.inject({ method: 'POST', url: root + path, headers, payload });

async function add(payload: object = {}) {
  const result = await post('/targets', {
    channelId,
    requestedModel: 'alpha',
    actualModel: 'mapped',
    ...payload,
  });
  expect(result.statusCode, result.body).toBe(201);
  return result.json().id as number;
}

async function run(id: number) {
  const { finished } = await service.startFingerprintRun(id);
  await finished;
  const result = await get('/runs?targetId=' + id);
  expect(result.statusCode).toBe(200);
  return result.json<FingerprintRun[]>()[0];
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'metapi-fingerprint-'));
  vi.stubEnv('DATA_DIR', dir);
  vi.stubEnv('DB_TYPE', 'sqlite');
  vi.stubEnv('DB_URL', '');
  vi.stubEnv('AUTH_TOKEN', 'admin-test-key');
  await import('../../db/migrate.js');
  database = await import('../../db/index.js');
  scheduler = await import('../../services/fingerprint/scheduler.js');
  service = await import('../../services/fingerprint/fingerprintService.js');
  cronMod = (await import('node-cron')).default;
  const { authMiddleware } = await import('../../middleware/auth.js');
  const { isPublicApiRoute } = await import('../../desktop.js');
  const { createAdminAuthHook } = await import('../../middleware/apiPath.js');
  const { fingerprintRoutes } = await import('./fingerprint.js');
  app.addHook('onRequest', createAdminAuthHook(authMiddleware, isPublicApiRoute));
  await app.register(fingerprintRoutes);
  await app.ready();
}, 30_000);

afterAll(async () => {
  scheduler?.stopFingerprintScheduler();
  await app.close();
  await database?.closeDbConnections();
  vi.unstubAllEnvs();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

beforeEach(async () => {
  scheduler.stopFingerprintScheduler();
  vi.resetAllMocks();
  mocks.notify.mockResolvedValue({ succeeded: 1, attempted: 1 });
  mocks.load.mockResolvedValue({ version: 'test-bank', models, detector: { analyze: mocks.analyze } });
  mocks.catalogueStatus.mockResolvedValue(defaultCatalogueStatus);
  mocks.refreshCatalogue.mockResolvedValue({
    outcome: 'refresh_requested_cached',
    message: '已请求刷新 Dubias 参考库；SDK 已先返回现有缓存并在后台检查更新，请稍后重新查看版本状态',
    previousVersion: 'test-bank',
    status: defaultCatalogueStatus,
    catalogue: { version: 'test-bank', models },
  });
  mocks.analyze.mockReturnValue(score());
  mocks.dispatch.mockImplementation(async () => response());
  const { db, schema } = database;
  await db.delete(schema.fingerprintRuns).run();
  await db.delete(schema.tokenRoutes).run();
  await db.delete(schema.sites).run();
  await db.delete(schema.settings).run();
  siteId = (await db.insert(schema.sites).values({
    name: 'test',
    url: 'https://example.invalid',
    platform: 'openai',
    apiKey: 'secret-site-key',
    maxConcurrency: 1,
  }).returning().get()).id;
  accountId = (await db.insert(schema.accounts).values({
    siteId,
    accessToken: 'secret-access',
    apiToken: 'secret-api',
  }).returning().get()).id;
  routeId = (await db.insert(schema.tokenRoutes).values({
    modelPattern: 'alpha',
    modelMapping: JSON.stringify({ alpha: 'mapped' }),
  }).returning().get()).id;
  channelId = (await db.insert(schema.routeChannels).values({ routeId, accountId }).returning().get()).id;
});

describe('administrator fingerprint verification & settings center', () => {
  it('requires admin authentication on existing and new endpoints and never returns credentials', async () => {
    for (const [method, path] of [
      ['GET', '/options'],
      ['GET', '/settings'],
      ['PUT', '/settings'],
      ['POST', '/catalogue/refresh'],
      ['GET', '/targets/1/effective-settings'],
    ] as const) {
      expect((await app.inject({ method, url: root + path })).statusCode, path).toBe(401);
    }

    const options = await get('/options');
    expect(options.json()).toMatchObject([{ channelId, requestedModel: 'alpha', actualModel: 'mapped' }]);
    expect(options.body).not.toContain('secret-');

    const id = await add();
    const payload = { channelId, requestedModel: 'alpha', actualModel: 'mapped' };
    for (const [extra, status] of [
      [{}, 409],
      [{ actualModel: 'other' }, 409],
      [{ apiKey: 'other' }, 400],
      [{ expectedOverride: 'absent' }, 400],
      [{ scheduled: 'false' }, 400],
      [{ sampleCountOverride: 4 }, 400],
      [{ timeoutMsOverride: 1000 }, 400],
      [{ confidenceThresholdOverride: 0.4 }, 400],
      [{ alertStreakOverride: 0 }, 400],
      [{ note: 'x'.repeat(501) }, 400],
    ] as const) {
      const result = await post('/targets', { ...payload, ...extra });
      expect(result.statusCode, JSON.stringify(extra)).toBe(status);
    }
    expect((await put('/targets/' + id, { channelId: 123 })).statusCode).toBe(400);
    expect((await get('/targets')).json<FingerprintTarget[]>()).toMatchObject([{
      id,
      scheduled: false,
      enabled: true,
      note: null,
      latestRun: null,
    }]);
    expect(mocks.dispatch).not.toHaveBeenCalled();
    expect(mocks.notify).not.toHaveBeenCalled();
  });

  it('persists global settings with strict range/cron validation and adapts legacy schedule without dual-write', async () => {
    const { db, schema } = database;
    const defaults = (await get('/settings')).json<FingerprintSettingsResponse>();
    expect(defaults.settings).toEqual({
      enabled: true,
      scheduleEnabled: false,
      cron: '0 3 * * *',
      sampleCount: 3,
      timeoutMs: 120000,
      confidenceThreshold: 0.9,
      alertStreak: 2,
      retentionDays: 90,
      apiProtocol: 'auto',
      reasoningEffort: '',
      serviceTier: 'default',
      stream: false,
      parallel: false,
      relaxedMode: false,
      updatedAt: null,
    });
    expect(defaults.timeZone).toBeTruthy();
    expect(defaults.catalogue).toMatchObject({ status: 'ready', version: 'test-bank' });

    for (const invalid of [
      { cron: 'invalid' },
      { cron: '0 */0 * * *' },
      { sampleCount: 0 },
      { sampleCount: 4 },
      { timeoutMs: 4999 },
      { timeoutMs: 600001 },
      { confidenceThreshold: 0.49 },
      { confidenceThreshold: 1.01 },
      { alertStreak: 0 },
      { alertStreak: 11 },
      { retentionDays: 0 },
      { retentionDays: 366 },
    ]) {
      const res = await put('/settings', {
        enabled: true,
        scheduleEnabled: false,
        cron: '0 3 * * *',
        sampleCount: 3,
        timeoutMs: 120000,
        confidenceThreshold: 0.9,
        alertStreak: 2,
        retentionDays: 90,
        ...invalid,
      });
      expect(res.statusCode, JSON.stringify(invalid)).toBe(400);
      expect(res.json().error).toBeTruthy();
    }

    // Legacy schedule migration on first read
    await db.insert(schema.settings).values({
      key: 'fingerprint_schedule',
      value: JSON.stringify({ enabled: true, cron: '15 4 * * *' }),
    }).run();
    expect((await get('/settings')).json<FingerprintSettingsResponse>().settings).toMatchObject({
      enabled: true,
      scheduleEnabled: true,
      cron: '15 4 * * *',
    });

    // Legacy PUT /schedule updates fingerprint_settings only (no dual-write to fingerprint_schedule)
    await db.delete(schema.settings).run();
    expect((await put('/schedule', { enabled: true, cron: '45 5 * * *' })).statusCode).toBe(200);
    const legacyRow = await db.select().from(schema.settings)
      .where(eq(schema.settings.key, 'fingerprint_schedule')).get();
    expect(legacyRow).toBeUndefined();
    const canonicalRow = await db.select().from(schema.settings)
      .where(eq(schema.settings.key, 'fingerprint_settings')).get();
    expect(JSON.parse(canonicalRow!.value!)).toMatchObject({ scheduleEnabled: true, cron: '45 5 * * *' });
  });

  it('supports target overrides, explicit null clearing, notes, and effective-settings endpoint', async () => {
    await put('/settings', {
      enabled: true,
      scheduleEnabled: false,
      cron: '0 3 * * *',
      sampleCount: 3,
      timeoutMs: 120000,
      confidenceThreshold: 0.9,
      alertStreak: 2,
      retentionDays: 90,
    });
    const id = await add({
      note: 'primary route',
      sampleCountOverride: 2,
      timeoutMsOverride: 30000,
      confidenceThresholdOverride: 0.85,
      alertStreakOverride: 4,
    });

    const eff = (await get('/targets/' + id + '/effective-settings')).json<FingerprintEffectiveSettings>();
    expect(eff).toMatchObject({
      targetId: id,
      calibratedConfidenceEligible: false,
      sampleCount: { value: 2, source: 'target', globalValue: 3, targetValue: 2 },
      timeoutMs: { value: 30000, source: 'target', globalValue: 120000, targetValue: 30000 },
      confidenceThreshold: { value: 0.85, source: 'target', globalValue: 0.9, targetValue: 0.85 },
      alertStreak: { value: 4, source: 'target', globalValue: 2, targetValue: 4 },
    });

    const list = (await get('/targets')).json<FingerprintTarget[]>();
    expect(list[0]).toMatchObject({ id, note: 'primary route', effectiveSettings: eff });

    expect((await put('/targets/' + id, {
      sampleCountOverride: null,
      timeoutMsOverride: null,
      confidenceThresholdOverride: null,
      alertStreakOverride: null,
      note: '',
    })).statusCode).toBe(200);

    const cleared = (await get('/targets/' + id + '/effective-settings')).json<FingerprintEffectiveSettings>();
    expect(cleared).toMatchObject({
      calibratedConfidenceEligible: true,
      sampleCount: { value: 3, source: 'global', targetValue: null },
      timeoutMs: { value: 120000, source: 'global', targetValue: null },
      confidenceThreshold: { value: 0.9, source: 'global', targetValue: null },
      alertStreak: { value: 2, source: 'global', targetValue: null },
    });
    expect((await get('/targets')).json<FingerprintTarget[]>()[0].note).toBeNull();
  });

  it('persists suspected/suppressed/recovered states without calling external notifications and preserves legacy history', async () => {
    const { db, schema } = database;
    const id = await add();
    const first = await run(id);
    expect(first).toMatchObject({ status: 'suspected', expectedModel: 'alpha', accountId, streak: 1, alert: null });
    expect(mocks.dispatch).toHaveBeenCalledTimes(3);
    expect(mocks.analyze).toHaveBeenCalledWith(expect.any(Array), { strict: true });
    for (const [input] of mocks.dispatch.mock.calls) {
      expect(input.request.body.model).toBe('mapped');
      expect(JSON.stringify(input.request.headers)).toContain('secret-api');
    }
    expect(await run(id)).toMatchObject({ streak: 2, alert: 'suspected' });
    expect(await run(id)).toMatchObject({ streak: 3, alert: 'suppressed' });
    expect(await run(id)).toMatchObject({ streak: 4, alert: 'suppressed' });
    mocks.analyze.mockReturnValue(score(0.95, 'alpha'));
    expect(await run(id)).toMatchObject({ status: 'match', streak: 0, alert: 'recovered' });
    expect(mocks.notify).not.toHaveBeenCalled();

    // Rotate credentials and expected model resets streak
    mocks.analyze.mockReturnValue(score(0.9, 'beta'));
    await db.update(schema.accounts).set({ apiToken: 'secret-rotated' }).where(eq(schema.accounts.id, accountId)).run();
    expect(await run(id)).toMatchObject({ streak: 1, alert: null });
    for (const expectedOverride of ['beta', null]) {
      expect((await put('/targets/' + id, { expectedOverride })).statusCode).toBe(200);
    }
    expect(await run(id)).toMatchObject({ streak: 1, alert: null });
    expect(mocks.notify).not.toHaveBeenCalled();

    // Legacy alert values remain readable
    for (const legacyAlert of ['sent', 'unconfigured', 'throttled', 'failed']) {
      await db.insert(schema.fingerprintRuns).values({
        targetId: id,
        channelId,
        siteId,
        accountId,
        actualModel: 'mapped',
        expectedModel: 'alpha',
        trigger: 'manual',
        status: 'suspected',
        streak: 2,
        alert: legacyAlert,
        createdAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
      }).run();
    }
    const runsBody = await get('/runs');
    expect(runsBody.statusCode).toBe(200);
    expect(runsBody.json<FingerprintRun[]>().map(r => r.alert))
      .toEqual(expect.arrayContaining(['sent', 'unconfigured', 'throttled', 'failed']));
    for (const path of ['/targets', '/runs']) {
      expect((await get(path)).body).not.toMatch(/secret-|contextKey|samplesJson|tokenId|1, 2, 3, 4/);
    }
    expect(await db.select().from(schema.routeChannels).get()).toMatchObject({ enabled: true, lastSelectedAt: null, failCount: 0 });
  });

  it('applies effective sampleCount, per-sample timeoutMs, confidenceThreshold, and alertStreak', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout');
    const id = await add({
      sampleCountOverride: 2,
      timeoutMsOverride: 25000,
    });
    mocks.analyze.mockReturnValue(score(0.95, 'beta', 2));

    const partial = await run(id);
    expect(mocks.dispatch).toHaveBeenCalledTimes(2);
    expect(mocks.analyze).toHaveBeenCalledWith(expect.any(Array), { strict: false });
    expect(timeoutSpy).toHaveBeenCalledWith(25000);
    expect(partial).toMatchObject({ status: 'partial', confidence: null, streak: 0, alert: null });
    timeoutSpy.mockRestore();

    expect((await put('/targets/' + id, {
      sampleCountOverride: 3,
      confidenceThresholdOverride: 0.75,
      alertStreakOverride: 1,
    })).statusCode).toBe(200);
    mocks.analyze.mockReturnValue(score(0.8, 'beta', 3));
    expect(await run(id)).toMatchObject({ status: 'suspected', confidence: 0.8, streak: 1, alert: 'suspected' });
    expect(mocks.notify).not.toHaveBeenCalled();
  });

  it('leaves history on binding failure, credential errors and deletion without switching channels', async () => {
    const { db, schema } = database;
    const id = await add();
    await db.insert(schema.routeChannels).values({ routeId, accountId }).run();
    mocks.load.mockRejectedValueOnce(new Error('secret-reference-error'));
    expect(await run(id)).toMatchObject({ status: 'failed', streak: 0 });
    expect(mocks.dispatch).not.toHaveBeenCalled();
    mocks.dispatch.mockRejectedValueOnce(new Error('secret-api'));
    expect(await run(id)).toMatchObject({ status: 'failed', samples: [{ status: 'failed' }] });
    expect(mocks.dispatch).toHaveBeenCalledTimes(1);
    mocks.dispatch.mockResolvedValueOnce(response('length'));
    expect(await run(id)).toMatchObject({ status: 'partial', confidence: null, streak: 0 });
    expect(mocks.analyze).not.toHaveBeenCalled();
    await db.update(schema.routeChannels).set({ enabled: false }).where(eq(schema.routeChannels.id, channelId)).run();
    expect(await run(id)).toMatchObject({ status: 'failed', streak: 0 });
    expect(mocks.dispatch).toHaveBeenCalledTimes(2);
    expect(mocks.notify).not.toHaveBeenCalled();
    expect((await app.inject({ method: 'DELETE', url: root + '/targets/' + id, headers })).statusCode).toBe(200);
    expect((await get('/targets')).json()).toEqual([]);
    const history = await get('/runs');
    expect(history.json()).toHaveLength(4);
    expect(history.body).not.toContain('secret-');
  });

  it('blocks disabled targets, stops sweeps when globally disabled while allowing manual runs, and honors retentionDays', async () => {
    const { db, schema } = database;
    const enabledScheduledId = await add({ scheduled: true, enabled: true });
    const other = await db.insert(schema.routeChannels).values({ routeId, accountId }).returning().get();
    const disabledScheduledId = await add({ channelId: other.id, scheduled: true, enabled: false });
    const third = await db.insert(schema.routeChannels).values({ routeId, accountId }).returning().get();
    const manualOnlyId = await add({ channelId: third.id, scheduled: false, enabled: true });

    // Disabled target rejected on manual run
    expect((await post('/targets/' + disabledScheduledId + '/run')).statusCode).toBe(409);

    // Scheduled disabled -> sweep does nothing
    await scheduler.runScheduledFingerprintSweep();
    expect(mocks.dispatch).not.toHaveBeenCalled();

    // Enable schedule -> sweep runs ONLY enabledScheduledId
    expect((await put('/schedule', { enabled: true, cron: '0 3 * * *' })).statusCode).toBe(200);
    await scheduler.runScheduledFingerprintSweep();
    expect(mocks.dispatch).toHaveBeenCalledTimes(3);
    expect((await get('/runs')).json<FingerprintRun[]>()).toMatchObject([
      { targetId: enabledScheduledId, trigger: 'scheduled' },
    ]);

    // Global disabled stops scheduled sweep but STILL allows manual run of enabled target
    mocks.dispatch.mockClear();
    expect((await put('/settings', {
      enabled: false,
      scheduleEnabled: true,
      cron: '0 3 * * *',
      sampleCount: 3,
      timeoutMs: 120000,
      confidenceThreshold: 0.9,
      alertStreak: 2,
      retentionDays: 7,
    })).statusCode).toBe(200);
    await scheduler.runScheduledFingerprintSweep();
    expect(mocks.dispatch).not.toHaveBeenCalled();
    expect(await run(manualOnlyId)).toMatchObject({ targetId: manualOnlyId, trigger: 'manual', status: 'suspected' });
    expect(mocks.dispatch).toHaveBeenCalledTimes(3);

    // Recover interrupted run on startup & apply retentionDays = 7
    await db.update(schema.fingerprintRuns).set({ status: 'running' })
      .where(eq(schema.fingerprintRuns.targetId, manualOnlyId)).run();
    await scheduler.startFingerprintScheduler();
    expect((await get('/runs?targetId=' + manualOnlyId)).json<FingerprintRun[]>()[0].status).toBe('interrupted');

    const tenDaysAgo = new Date(Date.now() - 10 * 86_400_000).toISOString();
    await db.update(schema.fingerprintRuns).set({ createdAt: tenDaysAgo }).run();
    await service.cleanupFingerprintRuns();
    expect((await get('/runs')).json()).toEqual([]);
  });

  it('does not register duplicate cron tasks when startFingerprintScheduler is called repeatedly', async () => {
    const destroy = vi.fn();
    const scheduleSpy = vi.spyOn(cronMod, 'schedule').mockImplementation(() => ({ destroy } as unknown as ReturnType<typeof cronMod.schedule>));
    await put('/settings', {
      enabled: true,
      scheduleEnabled: true,
      cron: '0 3 * * *',
      sampleCount: 3,
      timeoutMs: 120000,
      confidenceThreshold: 0.9,
      alertStreak: 2,
      retentionDays: 90,
    });
    destroy.mockClear();
    scheduleSpy.mockClear();
    await scheduler.startFingerprintScheduler();
    const afterFirst = destroy.mock.calls.length;
    await scheduler.startFingerprintScheduler();
    // Second start destroys both previous sweep and retention tasks before creating new ones
    expect(destroy.mock.calls.length).toBeGreaterThanOrEqual(afterFirst + 2);
    scheduleSpy.mockRestore();
  });

  it('returns catalogue refresh results honestly and 503 when refresh fails', async () => {
    const cached = await post('/catalogue/refresh');
    expect(cached.statusCode).toBe(200);
    expect(cached.json<FingerprintCatalogueRefreshResult>().outcome).toBe('refresh_requested_cached');

    mocks.refreshCatalogue.mockResolvedValueOnce({
      outcome: 'loaded',
      message: 'Dubias 参考库已更新到新版本',
      previousVersion: 'test-bank',
      status: { ...defaultCatalogueStatus, version: 'new-bank' },
      catalogue: { version: 'new-bank', models },
    });
    const updated = await post('/catalogue/refresh');
    expect(updated.statusCode).toBe(200);
    expect(updated.json<FingerprintCatalogueRefreshResult>()).toMatchObject({
      outcome: 'loaded',
      catalogue: { version: 'new-bank' },
    });

    mocks.refreshCatalogue.mockResolvedValueOnce({
      outcome: 'failed',
      message: '刷新 Dubias 参考库失败，请检查网络或本地缓存；当前仍可继续使用已有本地缓存',
      previousVersion: 'new-bank',
      status: { ...defaultCatalogueStatus, status: 'error', version: 'new-bank', cached: true },
      catalogue: { version: 'new-bank', models },
    });
    const failed = await post('/catalogue/refresh');
    expect(failed.statusCode).toBe(503);
    expect(failed.json()).toMatchObject({
      outcome: 'failed',
      error: expect.stringContaining('本地缓存'),
      status: { version: 'new-bank', cached: true },
    });
  });

  it('returns 202 before completion, rejects duplicates and allows changing the schedule mid-round', async () => {
    const id = await add();
    let resume!: (response: Response) => void;
    const held = new Promise<Response>(resolve => { resume = resolve; });
    mocks.dispatch.mockReturnValueOnce(held);
    try {
      expect((await post('/targets/' + id + '/run')).statusCode).toBe(202);
      expect((await post('/targets/' + id + '/run')).statusCode).toBe(409);
      await put('/schedule', { enabled: false, cron: '0 7 * * *' });
      expect((await get('/runs')).json()).toMatchObject([{ status: 'running' }]);
    } finally {
      resume(response());
    }
    await vi.waitFor(async () => expect((await get('/runs')).json()).toMatchObject([{ status: 'suspected' }]));
    expect(mocks.dispatch).toHaveBeenCalledTimes(3);
  });

  it('keeps the chosen OAuth member even if normal routing advances during the round', async () => {
    const { db, schema } = database;
    await db.update(schema.sites).set({ platform: 'codex' }).run();
    await db.update(schema.accounts).set({ apiToken: null, oauthProvider: 'codex', oauthAccountKey: 'one' }).run();
    const member = await db.insert(schema.accounts).values({
      siteId,
      accessToken: 'secret-member',
      oauthProvider: 'codex',
      oauthAccountKey: 'two',
    }).returning().get();
    const unit = await db.insert(schema.oauthRouteUnits).values({ siteId, provider: 'codex', name: 'pool' }).returning().get();
    await db.insert(schema.oauthRouteUnitMembers).values([
      { accountId, unitId: unit.id, sortOrder: 1 },
      { accountId: member.id, unitId: unit.id, sortOrder: 0 },
    ]).run();
    await db.update(schema.routeChannels).set({ oauthRouteUnitId: unit.id }).run();
    const id = await add();
    mocks.dispatch.mockImplementationOnce(async () => {
      await db.update(schema.oauthRouteUnitMembers).set({ lastSelectedAt: new Date().toISOString() })
        .where(eq(schema.oauthRouteUnitMembers.accountId, member.id)).run();
      return response();
    });
    expect(await run(id)).toMatchObject({ unitId: unit.id, accountId: member.id, streak: 1 });
    expect(mocks.dispatch).toHaveBeenCalledTimes(3);
    for (const [request] of mocks.dispatch.mock.calls) {
      expect(JSON.stringify(request.request.headers)).toContain('secret-member');
    }
    expect(await run(id)).toMatchObject({ accountId, streak: 1 });
    expect(mocks.notify).not.toHaveBeenCalled();
  });

  it('supports protocol selection, reasoning effort, service tier, Gemini native routing, and explicit override clearing', async () => {
    const { db, schema } = database;
    expect((await put('/settings', {
      enabled: true,
      scheduleEnabled: false,
      cron: '0 3 * * *',
      sampleCount: 3,
      timeoutMs: 120000,
      confidenceThreshold: 0.9,
      alertStreak: 2,
      retentionDays: 90,
      apiProtocol: 'gemini',
      reasoningEffort: 'low',
      serviceTier: 'ultrafast',
      stream: false,
      parallel: false,
      relaxedMode: false,
    })).statusCode).toBe(400);

    await db.update(schema.sites).set({ url: 'https://gemini.invalid/v1' }).where(eq(schema.sites.id, siteId)).run();
    const id = await add({
      apiProtocolOverride: 'gemini',
      reasoningEffortOverride: 'high',
      serviceTierOverride: 'fast',
      streamOverride: false,
    });
    expect(await run(id)).toMatchObject({ status: 'suspected' });
    // Reject setting ultrafast on a target already pinned to gemini
    expect((await put('/targets/' + id, { serviceTierOverride: 'ultrafast' })).statusCode).toBe(400);

    mocks.dispatch.mockClear();
    mocks.dispatch.mockImplementation(async () => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: answer }] }, finishReason: 'STOP' }],
    })));
    await run(id);
    expect(mocks.dispatch).toHaveBeenCalledTimes(3);
    for (const [input] of mocks.dispatch.mock.calls) {
      expect(input.targetUrl).toBe('https://gemini.invalid/v1beta/models/mapped:generateContent');
      expect(input.request.headers['x-goog-api-key']).toBe('secret-api');
      expect(input.request.body).toMatchObject({
        contents: [{ role: 'user', parts: [{ text: expect.any(String) }] }],
        generationConfig: { thinkingConfig: { thinkingLevel: 'HIGH' } },
        service_tier: 'priority',
      });
    }

    // Anthropic Messages: speed + anthropic-beta + adaptive thinking
    mocks.dispatch.mockClear();
    mocks.dispatch.mockImplementation(async () => new Response(JSON.stringify({
      content: [{ type: 'text', text: answer }],
      stop_reason: 'end_turn',
    })));
    expect((await put('/targets/' + id, {
      apiProtocolOverride: 'messages',
      reasoningEffortOverride: 'medium',
      serviceTierOverride: 'fast',
    })).statusCode).toBe(200);
    expect(await run(id)).toMatchObject({ status: 'suspected', streak: 1 });
    for (const [input] of mocks.dispatch.mock.calls) {
      expect(input.request.path).toBe('/v1/messages');
      expect(input.request.body).toMatchObject({
        thinking: { type: 'adaptive' },
        output_config: { effort: 'medium' },
        speed: 'fast',
      });
      expect(String(input.request.headers['anthropic-beta'] || '')).toContain('fast-mode-2026-02-01');
    }

    // Responses API: reasoning + service_tier, and explicit '' clears reasoningEffortOverride to omit even when global is set
    expect((await put('/settings', {
      enabled: true,
      scheduleEnabled: false,
      cron: '0 3 * * *',
      sampleCount: 3,
      timeoutMs: 120000,
      confidenceThreshold: 0.9,
      alertStreak: 2,
      retentionDays: 90,
      apiProtocol: 'auto',
      reasoningEffort: 'xhigh',
      serviceTier: 'default',
      stream: false,
      parallel: false,
      relaxedMode: false,
    })).statusCode).toBe(200);
    expect((await put('/targets/' + id, {
      apiProtocolOverride: 'responses',
      reasoningEffortOverride: '',
      serviceTierOverride: 'flex',
    })).statusCode).toBe(200);
    const effAfterEmpty = (await get('/targets/' + id + '/effective-settings')).json<FingerprintEffectiveSettings>();
    expect(effAfterEmpty.reasoningEffort).toEqual({
      value: '',
      source: 'target',
      globalValue: 'xhigh',
      targetValue: '',
    });
    mocks.dispatch.mockClear();
    mocks.dispatch.mockImplementation(async () => new Response(JSON.stringify({
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'output_text', text: answer }] }],
    })));
    await run(id);
    for (const [input] of mocks.dispatch.mock.calls) {
      expect(input.request.path).toBe('/v1/responses');
      expect(input.request.body.service_tier).toBe('flex');
      expect(input.request.body.reasoning).toBeUndefined();
    }

    // Resetting to null restores inheritance from global ('xhigh')
    expect((await put('/targets/' + id, {
      apiProtocolOverride: 'chat_completions',
      reasoningEffortOverride: null,
      serviceTierOverride: null,
    })).statusCode).toBe(200);
    mocks.dispatch.mockClear();
    mocks.dispatch.mockImplementation(async () => response());
    await run(id);
    for (const [input] of mocks.dispatch.mock.calls) {
      expect(input.request.path).toBe('/v1/chat/completions');
      expect(input.request.body.reasoning_effort).toBe('xhigh');
    }
  });

  it('supports SSE streaming, relaxedMode early stop and non-stream trimming, and parallel requests', async () => {
    const encoder = new TextEncoder();
    const id = await add({
      apiProtocolOverride: 'chat_completions',
      streamOverride: true,
      parallelOverride: true,
      relaxedModeOverride: true,
    });
    let activeCount = 0;
    let maxActive = 0;
    let released = false;
    const pendingReleases: Array<() => void> = [];
    const { db, schema } = database;
    await db.update(schema.sites).set({ maxConcurrency: 3 }).where(eq(schema.sites.id, siteId)).run();

    mocks.dispatch.mockImplementation(async () => {
      activeCount++;
      maxActive = Math.max(maxActive, activeCount);
      if (!released) {
        await new Promise<void>((resolve) => {
          pendingReleases.push(resolve);
          if (pendingReleases.length >= 2) {
            released = true;
            for (const release of pendingReleases.splice(0)) release();
          }
        });
      }
      activeCount--;
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          const extra = Array.from({ length: 30 }, (_, i) => (i % 350) + 1).join(', ');
          // Stream enough numbers without [DONE] or finish_reason: relaxedMode must stop early and succeed!
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({
            choices: [{ index: 0, delta: { content: `${answer}, ${extra}, ` } }],
          })}\n\n`));
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({
            choices: [{ index: 0, delta: { content: '99, 100' } }],
          })}\n\n`));
        },
      });
      return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
    });

    const parallelResult = await run(id);
    expect(parallelResult).toMatchObject({ status: 'suspected', confidence: 0.9, streak: 1 });
    expect(parallelResult.samples).toHaveLength(3);
    expect(parallelResult.samples.every(s => s.status === 'complete' && s.count === s.expected)).toBe(true);
    expect(maxActive).toBeGreaterThanOrEqual(2);
    expect(mocks.analyze).toHaveBeenCalledWith(expect.any(Array), { strict: false });

    // Non-streaming relaxedMode trims excess numbers on complete replies
    expect((await put('/targets/' + id, { streamOverride: false, parallelOverride: false, relaxedModeOverride: true })).statusCode).toBe(200);
    const excessAnswer = `${answer}, ${Array.from({ length: 40 }, (_, i) => (i % 300) + 1).join(', ')}`;
    mocks.dispatch.mockClear();
    mocks.dispatch.mockImplementation(async () => new Response(JSON.stringify({
      choices: [{ message: { role: 'assistant', content: excessAnswer }, finish_reason: 'stop' }],
    })));
    const trimmedResult = await run(id);
    expect(trimmedResult.samples.every(s => s.status === 'complete' && s.count === s.expected)).toBe(true);
    expect(trimmedResult.status).toBe('suspected');
    expect(trimmedResult.confidence).toBe(0.9);
  });
});
