import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { FINGERPRINT_LIMITS } from '../../../shared/fingerprint.js';
import { startFingerprintRun } from '../../services/fingerprint/fingerprintService.js';
import { getFingerprintCatalogue, refreshFingerprintCatalogue } from '../../services/fingerprint/reference.js';
import {
  getFingerprintSchedule,
  getFingerprintSettingsSnapshot,
  saveFingerprintGlobalSettings,
  updateFingerprintSchedule,
} from '../../services/fingerprint/scheduler.js';
import { isValidFingerprintCron } from '../../services/fingerprint/settings.js';
import {
  addFingerprintTarget,
  deleteFingerprintTarget,
  FingerprintError,
  getTargetEffectiveSettings,
  listFingerprintOptions,
  listFingerprintRuns,
  listFingerprintTargets,
  updateFingerprintTarget,
} from '../../services/fingerprint/targets.js';

const model = z.string().trim().min(1).max(512);
const cronExpr = z.string().trim().min(1).max(FINGERPRINT_LIMITS.cronMaxLength)
  .refine(isValidFingerprintCron, '请输入有效的五段 Cron 表达式');
const sampleCountSchema = z.number().int()
  .min(FINGERPRINT_LIMITS.sampleCount.min, `每轮样本数必须是 ${FINGERPRINT_LIMITS.sampleCount.min}–${FINGERPRINT_LIMITS.sampleCount.max} 的整数`)
  .max(FINGERPRINT_LIMITS.sampleCount.max, `每轮样本数必须是 ${FINGERPRINT_LIMITS.sampleCount.min}–${FINGERPRINT_LIMITS.sampleCount.max} 的整数`);
const timeoutMsSchema = z.number().int()
  .min(FINGERPRINT_LIMITS.timeoutMs.min, `单样本超时必须是 ${FINGERPRINT_LIMITS.timeoutMs.min}–${FINGERPRINT_LIMITS.timeoutMs.max} 毫秒的整数`)
  .max(FINGERPRINT_LIMITS.timeoutMs.max, `单样本超时必须是 ${FINGERPRINT_LIMITS.timeoutMs.min}–${FINGERPRINT_LIMITS.timeoutMs.max} 毫秒的整数`);
const confidenceThresholdSchema = z.number().finite()
  .min(FINGERPRINT_LIMITS.confidenceThreshold.min, `置信度阈值必须在 ${FINGERPRINT_LIMITS.confidenceThreshold.min}–${FINGERPRINT_LIMITS.confidenceThreshold.max} 之间`)
  .max(FINGERPRINT_LIMITS.confidenceThreshold.max, `置信度阈值必须在 ${FINGERPRINT_LIMITS.confidenceThreshold.min}–${FINGERPRINT_LIMITS.confidenceThreshold.max} 之间`);
const alertStreakSchema = z.number().int()
  .min(FINGERPRINT_LIMITS.alertStreak.min, `连续疑似轮数必须是 ${FINGERPRINT_LIMITS.alertStreak.min}–${FINGERPRINT_LIMITS.alertStreak.max} 的整数`)
  .max(FINGERPRINT_LIMITS.alertStreak.max, `连续疑似轮数必须是 ${FINGERPRINT_LIMITS.alertStreak.min}–${FINGERPRINT_LIMITS.alertStreak.max} 的整数`);
const retentionDaysSchema = z.number().int()
  .min(FINGERPRINT_LIMITS.retentionDays.min, `历史保留天数必须是 ${FINGERPRINT_LIMITS.retentionDays.min}–${FINGERPRINT_LIMITS.retentionDays.max} 的整数`)
  .max(FINGERPRINT_LIMITS.retentionDays.max, `历史保留天数必须是 ${FINGERPRINT_LIMITS.retentionDays.min}–${FINGERPRINT_LIMITS.retentionDays.max} 的整数`);
const noteSchema = z.string().trim().max(FINGERPRINT_LIMITS.noteMaxLength, `备注最多 ${FINGERPRINT_LIMITS.noteMaxLength} 个字符`);
const apiProtocolSchema = z.enum(['auto', 'chat_completions', 'responses', 'messages', 'gemini']);
const serviceTierSchema = z.enum(['default', 'flex', 'fast', 'ultrafast']);
const reasoningEffortSchema = z.string().trim()
  .max(FINGERPRINT_LIMITS.reasoningEffortMaxLength, `推理强度最多 ${FINGERPRINT_LIMITS.reasoningEffortMaxLength} 个字符`)
  .refine(value => !/[\s\x00-\x1f\x7f]/.test(value), '推理强度不能包含空白或控制字符');

const globalSettingsSchema = z.object({
  enabled: z.boolean(),
  scheduleEnabled: z.boolean(),
  cron: cronExpr,
  sampleCount: sampleCountSchema,
  timeoutMs: timeoutMsSchema,
  confidenceThreshold: confidenceThresholdSchema,
  alertStreak: alertStreakSchema,
  retentionDays: retentionDaysSchema,
  apiProtocol: apiProtocolSchema.optional(),
  reasoningEffort: reasoningEffortSchema.optional(),
  serviceTier: serviceTierSchema.optional(),
  stream: z.boolean().optional(),
  parallel: z.boolean().optional(),
  relaxedMode: z.boolean().optional(),
}).strict();

const createTargetSchema = z.object({
  channelId: z.number().int().positive(),
  requestedModel: model,
  actualModel: model,
  scheduled: z.boolean().default(false),
  enabled: z.boolean().default(true),
  expectedOverride: model.nullable().default(null),
  sampleCountOverride: sampleCountSchema.nullable().optional(),
  timeoutMsOverride: timeoutMsSchema.nullable().optional(),
  confidenceThresholdOverride: confidenceThresholdSchema.nullable().optional(),
  alertStreakOverride: alertStreakSchema.nullable().optional(),
  apiProtocolOverride: apiProtocolSchema.nullable().optional(),
  reasoningEffortOverride: reasoningEffortSchema.nullable().optional(),
  serviceTierOverride: serviceTierSchema.nullable().optional(),
  streamOverride: z.boolean().nullable().optional(),
  parallelOverride: z.boolean().nullable().optional(),
  relaxedModeOverride: z.boolean().nullable().optional(),
  note: noteSchema.nullable().optional(),
}).strict();

const updateTargetSchema = z.object({
  scheduled: z.boolean().optional(),
  enabled: z.boolean().optional(),
  expectedOverride: model.nullable().optional(),
  sampleCountOverride: sampleCountSchema.nullable().optional(),
  timeoutMsOverride: timeoutMsSchema.nullable().optional(),
  confidenceThresholdOverride: confidenceThresholdSchema.nullable().optional(),
  alertStreakOverride: alertStreakSchema.nullable().optional(),
  apiProtocolOverride: apiProtocolSchema.nullable().optional(),
  reasoningEffortOverride: reasoningEffortSchema.nullable().optional(),
  serviceTierOverride: serviceTierSchema.nullable().optional(),
  streamOverride: z.boolean().nullable().optional(),
  parallelOverride: z.boolean().nullable().optional(),
  relaxedModeOverride: z.boolean().nullable().optional(),
  note: noteSchema.nullable().optional(),
}).strict();

const scheduleSchema = z.object({
  enabled: z.boolean(),
  cron: cronExpr,
}).strict();

function parseId(value: string) {
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) throw new FingerprintError('编号无效');
  return Number(value);
}

type Params = { Params: { id: string } };

export async function fingerprintRoutes(app: FastifyInstance) {
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof FingerprintError) return reply.code(error.statusCode).send({ error: error.message });
    if (error instanceof z.ZodError) {
      const message = error.issues[0]?.message;
      return reply.code(400).send({ error: message && /[\u3400-\u9fff]/.test(message) ? message : '指纹检测参数无效' });
    }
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
  app.post('/api/fingerprint/catalogue/refresh', async (_request, reply) => {
    const result = await refreshFingerprintCatalogue();
    if (result.outcome === 'failed') {
      return reply.code(503).send({ error: result.message, ...result });
    }
    return result;
  });
  app.get('/api/fingerprint/settings', async () => getFingerprintSettingsSnapshot());
  app.put('/api/fingerprint/settings', async (request) => {
    return saveFingerprintGlobalSettings(globalSettingsSchema.parse(request.body));
  });
  app.get('/api/fingerprint/targets', async () => listFingerprintTargets());
  app.post('/api/fingerprint/targets', async (request, reply) => {
    const created = await addFingerprintTarget(createTargetSchema.parse(request.body));
    return reply.code(201).send(created);
  });
  app.put<Params>('/api/fingerprint/targets/:id', async (request) => {
    const changes = updateTargetSchema.parse(request.body);
    if (!Object.keys(changes).length) throw new FingerprintError('缺少目标设置');
    return updateFingerprintTarget(parseId(request.params.id), changes);
  });
  app.delete<Params>('/api/fingerprint/targets/:id', async request => deleteFingerprintTarget(parseId(request.params.id)));
  app.get<Params>('/api/fingerprint/targets/:id/effective-settings', async (request) => {
    return getTargetEffectiveSettings(parseId(request.params.id));
  });
  app.post<Params>('/api/fingerprint/targets/:id/run', async (request, reply) => {
    const { runId } = await startFingerprintRun(parseId(request.params.id));
    return reply.code(202).send({ runId });
  });
  app.get<{ Querystring: { targetId?: string; before?: string } }>('/api/fingerprint/runs', async ({ query }) => {
    return listFingerprintRuns(
      query.targetId === undefined ? undefined : parseId(query.targetId),
      query.before === undefined ? undefined : parseId(query.before),
    );
  });
  app.get('/api/fingerprint/schedule', async () => getFingerprintSchedule());
  app.put('/api/fingerprint/schedule', async request => updateFingerprintSchedule(scheduleSchema.parse(request.body)));
}
