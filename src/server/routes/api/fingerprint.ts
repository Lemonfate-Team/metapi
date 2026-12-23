import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { startFingerprintRun } from '../../services/fingerprint/fingerprintService.js';
import { getFingerprintCatalogue } from '../../services/fingerprint/reference.js';
import { getFingerprintSchedule, updateFingerprintSchedule } from '../../services/fingerprint/scheduler.js';
import {
  addFingerprintTarget, deleteFingerprintTarget, FingerprintError, listFingerprintOptions,
  listFingerprintRuns, listFingerprintTargets, updateFingerprintTarget,
} from '../../services/fingerprint/targets.js';

const model = z.string().trim().min(1).max(512);
const target = z.object({
  channelId: z.number().int().positive(), requestedModel: model, actualModel: model,
  scheduled: z.boolean().default(false), expectedOverride: model.nullable().default(null),
}).strict();
const settings = z.object({ scheduled: z.boolean().optional(), expectedOverride: model.nullable().optional() }).strict();
const schedule = z.object({ enabled: z.boolean(), cron: z.string().trim().min(1).max(100) }).strict();

function parseId(value: string) {
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) throw new FingerprintError('编号无效');
  return Number(value);
}

type Params = { Params: { id: string } };

export async function fingerprintRoutes(app: FastifyInstance) {
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof FingerprintError) return reply.code(error.statusCode).send({ error: error.message });
    if (error instanceof z.ZodError) return reply.code(400).send({ error: '指纹检测参数无效' });
    if (error instanceof Error && 'statusCode' in error && error.statusCode === 400) {
      return reply.code(400).send({ error: '请求格式无效' });
    }
    return reply.code(500).send({ error: '无法处理指纹检测请求' });
  });

  app.get('/api/fingerprint/options', async () => listFingerprintOptions());
  app.get('/api/fingerprint/catalogue', async () => {
    try { return await getFingerprintCatalogue(); }
    catch { throw new FingerprintError('暂时无法加载 Dubias 参考库，请检查网络或本地缓存', 503); }
  });
  app.get('/api/fingerprint/targets', async () => listFingerprintTargets());
  app.post('/api/fingerprint/targets', async (request, reply) => {
    const created = await addFingerprintTarget(target.parse(request.body));
    return reply.code(201).send(created);
  });
  app.put<Params>('/api/fingerprint/targets/:id', async (request) => {
    const changes = settings.parse(request.body);
    if (!Object.keys(changes).length) throw new FingerprintError('缺少目标设置');
    return updateFingerprintTarget(parseId(request.params.id), changes);
  });
  app.delete<Params>('/api/fingerprint/targets/:id', async request => deleteFingerprintTarget(parseId(request.params.id)));
  app.post<Params>('/api/fingerprint/targets/:id/run', async (request, reply) => {
    const { runId } = await startFingerprintRun(parseId(request.params.id));
    return reply.code(202).send({ runId });
  });
  app.get<{ Querystring: { targetId?: string; before?: string } }>('/api/fingerprint/runs', async ({ query }) => {
    return listFingerprintRuns(query.targetId === undefined ? undefined : parseId(query.targetId),
      query.before === undefined ? undefined : parseId(query.before));
  });
  app.get('/api/fingerprint/schedule', async () => getFingerprintSchedule());
  app.put('/api/fingerprint/schedule', async request => updateFingerprintSchedule(schedule.parse(request.body)));
}
