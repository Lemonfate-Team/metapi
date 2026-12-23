import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import Fastify from 'fastify';
import { Response } from 'undici';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FingerprintRun } from '../../../shared/fingerprint.js';
import type { RuntimeDispatchInput } from '../../proxy-core/executors/types.js';

const mocks = vi.hoisted(() => ({
  analyze: vi.fn(), dispatch: vi.fn<(arg: RuntimeDispatchInput) => Promise<Response>>(),
  load: vi.fn(), notify: vi.fn(),
}));
vi.mock('../../services/runtimeDispatch.js', () => ({ dispatchRuntimeRequest: mocks.dispatch }));
vi.mock('../../services/notifyService.js', () => ({ sendNotification: mocks.notify }));
vi.mock('../../services/fingerprint/reference.js', () => ({
  getReference: mocks.load, getFingerprintCatalogue: mocks.load,
}));
const models = [{ id: 'alpha', displayName: 'Alpha' }, { id: 'beta', displayName: 'Beta' }];
const answer = Array.from({ length: 335 }, (_, i) => (i % 350) + 1).join(', ');
const response = (finish = 'stop') => new Response(JSON.stringify({
  model: 'secret-upstream-value', choices: [{ message: { role: 'assistant', content: answer }, finish_reason: finish }],
}));
const score = (probability = 0.9, model = 'beta') => ({
  decision: 'scored', used_outputs: 3, probability, probability_scope: 'reference-closed-set',
  probability_status: 'reference_calibrated', diagnostics: [1, 2, 3].map(() => ({ accepted: true })),
  results: [{ model, probability }],
});

const app = Fastify({ logger: false });
const headers = { authorization: 'Bearer admin-test-key' };
let database: typeof import('../../db/index.js');
let scheduler: typeof import('../../services/fingerprint/scheduler.js');
let service: typeof import('../../services/fingerprint/fingerprintService.js');
let dir: string;
let channelId: number;
let accountId: number;
let siteId: number;
let routeId: number;
const root = '/api/fingerprint';
const get = (path: string) => app.inject({ method: 'GET', url: root + path, headers });
const put = (path: string, payload: object) => app.inject({ method: 'PUT', url: root + path, headers, payload });
async function add(payload: object = {}) {
  const result = await app.inject({ method: 'POST', url: root + '/targets', headers, payload: {
    channelId, requestedModel: 'alpha', actualModel: 'mapped', ...payload,
  } });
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
  mocks.analyze.mockReturnValue(score());
  mocks.dispatch.mockImplementation(async () => response());
  const { db, schema } = database;
  await db.delete(schema.fingerprintRuns).run();
  await db.delete(schema.tokenRoutes).run();
  await db.delete(schema.sites).run();
  await db.delete(schema.settings).run();
  siteId = (await db.insert(schema.sites).values({ name: 'test', url: 'https://example.invalid', platform: 'openai',
    apiKey: 'secret-site-key', maxConcurrency: 1 }).returning().get()).id;
  accountId = (await db.insert(schema.accounts).values({ siteId, accessToken: 'secret-access', apiToken: 'secret-api' })
    .returning().get()).id;
  routeId = (await db.insert(schema.tokenRoutes).values({ modelPattern: 'alpha', modelMapping: JSON.stringify({ alpha: 'mapped' }) })
    .returning().get()).id;
  channelId = (await db.insert(schema.routeChannels).values({ routeId, accountId }).returning().get()).id;
});

describe('administrator fingerprint verification', () => {
  it('requires admin authentication, validates bindings server-side and never returns credentials', async () => {
    expect((await app.inject({ method: 'GET', url: root + '/options' })).statusCode).toBe(401);
    const options = await get('/options');
    expect(options.json()).toMatchObject([{ channelId, requestedModel: 'alpha', actualModel: 'mapped' }]);
    expect(options.body).not.toContain('secret-');
    const id = await add();
    const payload = { channelId, requestedModel: 'alpha', actualModel: 'mapped' };
    for (const [extra, status] of [[{}, 409], [{ actualModel: 'other' }, 409], [{ apiKey: 'other' }, 400],
      [{ expectedOverride: 'absent' }, 400], [{ scheduled: 'false' }, 400]] as const) {
      const result = await app.inject({ method: 'POST', url: root + '/targets', headers, payload: { ...payload, ...extra } });
      expect(result.statusCode).toBe(status);
    }
    expect((await put('/targets/' + id, { channelId: 123 })).statusCode).toBe(400);
    expect((await get('/targets')).json()).toMatchObject([{ id, scheduled: false, latestRun: null }]);
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it('pins three requests, deduplicates delivered alerts and resets on credential or expected model changes', async () => {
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
    expect(mocks.notify).not.toHaveBeenCalled();
    expect(await run(id)).toMatchObject({ streak: 2, alert: 'sent' });
    expect(await run(id)).toMatchObject({ streak: 3, alert: 'suppressed' });
    expect(await run(id)).toMatchObject({ streak: 4, alert: 'suppressed' });
    expect(mocks.notify).toHaveBeenCalledTimes(1);
    await db.update(schema.accounts).set({ apiToken: 'secret-rotated' }).where(eq(schema.accounts.id, accountId)).run();
    expect(await run(id)).toMatchObject({ streak: 1 });
    for (const expectedOverride of ['beta', null]) {
      expect((await put('/targets/' + id, { expectedOverride })).statusCode).toBe(200);
    }
    expect(await run(id)).toMatchObject({ streak: 1 });
    expect(mocks.notify).toHaveBeenCalledTimes(1);
    for (const path of ['/targets', '/runs']) {
      expect((await get(path)).body).not.toMatch(/secret-|contextKey|samplesJson|tokenId|1, 2, 3, 4/);
    }
    expect(JSON.stringify(mocks.notify.mock.calls)).not.toContain('secret-');
    expect(await db.select().from(schema.routeChannels).get()).toMatchObject({ enabled: true, lastSelectedAt: null, failCount: 0 });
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

  it('only schedules opted-in targets when globally enabled and recovers interrupted runs on startup', async () => {
    const { db, schema } = database;
    const id = await add({ scheduled: true });
    const other = await db.insert(schema.routeChannels).values({ routeId, accountId }).returning().get();
    await add({ channelId: other.id });
    expect((await get('/schedule')).json()).toMatchObject({ enabled: false, cron: '0 3 * * *' });
    await scheduler.runScheduledFingerprintSweep();
    expect(mocks.dispatch).not.toHaveBeenCalled();
    expect((await put('/schedule', { enabled: true, cron: 'invalid' })).statusCode).toBe(400);
    expect((await put('/schedule', { enabled: true, cron: '0 3 * * *' })).statusCode).toBe(200);
    await scheduler.runScheduledFingerprintSweep();
    expect(mocks.dispatch).toHaveBeenCalledTimes(3);
    expect((await get('/runs')).json()).toMatchObject([{ targetId: id, trigger: 'scheduled' }]);
    await db.update(schema.fingerprintRuns).set({ status: 'running' }).run();
    await put('/schedule', { enabled: false, cron: '0 5 * * *' });
    expect((await get('/runs')).json()[0].status).toBe('running');
    await scheduler.startFingerprintScheduler();
    expect((await get('/runs')).json()[0].status).toBe('interrupted');
    await db.update(schema.fingerprintRuns).set({ createdAt: '2000-01-01T00:00:00.000Z' }).run();
    await service.cleanupFingerprintRuns();
    expect((await get('/runs')).json()).toEqual([]);
  });

  it('returns 202 before completion, rejects duplicates and allows changing the schedule mid-round', async () => {
    const id = await add();
    const url = root + '/targets/' + id + '/run';
    let resume!: (response: Response) => void;
    const held = new Promise<Response>(resolve => { resume = resolve; });
    mocks.dispatch.mockReturnValueOnce(held);
    try {
      expect((await app.inject({ method: 'POST', url, headers })).statusCode).toBe(202);
      expect((await app.inject({ method: 'POST', url, headers })).statusCode).toBe(409);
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
    const member = await db.insert(schema.accounts).values({ siteId, accessToken: 'secret-member',
      oauthProvider: 'codex', oauthAccountKey: 'two' }).returning().get();
    const unit = await db.insert(schema.oauthRouteUnits).values({ siteId, provider: 'codex', name: 'pool' }).returning().get();
    await db.insert(schema.oauthRouteUnitMembers).values([
      { accountId, unitId: unit.id, sortOrder: 1 }, { accountId: member.id, unitId: unit.id, sortOrder: 0 },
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
    for (const [request] of mocks.dispatch.mock.calls) expect(JSON.stringify(request.request.headers)).toContain('secret-member');
    expect(await run(id)).toMatchObject({ accountId, streak: 1 });
    expect(mocks.notify).not.toHaveBeenCalled();
  });
});
