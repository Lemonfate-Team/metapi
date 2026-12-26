import { and, asc, desc, eq, inArray, lt, max } from 'drizzle-orm';
import { db, schema } from '../../db/index.js';
import { insertAndGetById } from '../../db/insertHelpers.js';
import { resolvePinnedModel, tokenRouter } from '../tokenRouter.js';
import { getFingerprintCatalogue } from './reference.js';
import {
  getFingerprintSettings,
  normalizeReasoningEffort,
  normalizeTargetNote,
  resolveEffectiveSettings,
  validateProtocolStrategyCombination,
  validateTargetOverrides,
} from './settings.js';
import type {
  FingerprintEffectiveSettings,
  FingerprintOption,
  FingerprintRun,
  FingerprintTarget,
  FingerprintTargetCreateInput,
  FingerprintTargetUpdateInput,
} from '../../../shared/fingerprint.js';

export type Target = typeof schema.fingerprintTargets.$inferSelect;
export type Run = typeof schema.fingerprintRuns.$inferSelect;
const {
  fingerprintTargets: targets,
  fingerprintRuns: runs,
  tokenRoutes: routes,
  routeChannels: channels,
  accounts,
  sites,
  accountTokens: tokens,
  oauthRouteUnits: units,
} = schema;

export class FingerprintError extends Error {
  constructor(message: string, readonly statusCode = 400) { super(message); }
}

export async function listFingerprintOptions(channelId?: number): Promise<FingerprintOption[]> {
  const rows = await db.select({
    channelId: channels.id, source: channels.sourceModel, accountId: channels.accountId,
    siteName: sites.name, siteId: sites.id, unitId: channels.oauthRouteUnitId,
    unitEnabled: units.enabled, accountStatus: accounts.status, tokenId: channels.tokenId,
    tokenEnabled: tokens.enabled, tokenAccountId: tokens.accountId,
    modelPattern: routes.modelPattern, displayName: routes.displayName, routeMode: routes.routeMode,
    modelMapping: routes.modelMapping, enabled: routes.enabled,
  }).from(channels)
    .innerJoin(routes, eq(routes.id, channels.routeId))
    .innerJoin(accounts, eq(accounts.id, channels.accountId))
    .innerJoin(sites, eq(sites.id, accounts.siteId))
    .leftJoin(tokens, eq(tokens.id, channels.tokenId))
    .leftJoin(units, eq(units.id, channels.oauthRouteUnitId))
    .where(and(eq(channels.enabled, true), eq(routes.enabled, true), eq(sites.status, 'active'),
      channelId ? eq(channels.id, channelId) : undefined))
    .orderBy(asc(routes.modelPattern), asc(sites.name), asc(channels.id)).all();
  const options: FingerprintOption[] = [];
  for (const row of rows) {
    if (row.unitId ? !row.unitEnabled : row.accountStatus === 'disabled') continue;
    if (row.tokenId && (!row.tokenEnabled || row.tokenAccountId !== row.accountId)) continue;
    // A pattern may have concrete per-channel source models. Never send a glob upstream.
    for (const name of [row.displayName, row.modelPattern, row.source]) {
      const requestedModel = name?.trim();
      if (!requestedModel) continue;
      const actualModel = resolvePinnedModel(row, row.source, requestedModel);
      if (!actualModel) continue;
      options.push({
        channelId: row.channelId, siteId: row.siteId, siteName: row.siteName,
        accountId: row.accountId, unitId: row.unitId, requestedModel, actualModel,
      });
      break;
    }
  }
  return options;
}

export async function loadTarget(id: number): Promise<Target> {
  const target = await db.select().from(targets).where(eq(targets.id, id)).get();
  if (!target) throw new FingerprintError('检测目标不存在', 404);
  return target;
}

export async function getTargetEffectiveSettings(id: number): Promise<FingerprintEffectiveSettings> {
  const [target, globalSettings] = await Promise.all([loadTarget(id), getFingerprintSettings()]);
  return resolveEffectiveSettings(globalSettings, target);
}

export async function resolveTargetSelection(target: Target) {
  const row = await db.select({ routeId: channels.routeId }).from(channels)
    .where(eq(channels.id, target.channelId)).get();
  const selected = row && await tokenRouter.previewPinnedChannel(row.routeId, target.channelId, target.requestedModel);
  if (!selected) throw new FingerprintError('检测通道、账号或模型不可用', 409);
  if (selected.channel.id !== target.channelId || selected.site.id !== target.siteId
    || selected.actualModel !== target.actualModel || selected.channel.oauthRouteUnitId !== target.unitId
    || (!target.unitId && (selected.account.id !== target.accountId || (selected.token?.id ?? null) !== target.tokenId))) {
    throw new FingerprintError('通道绑定已变化，请重新添加检测目标', 409);
  }
  return selected;
}

async function validateOverride(value: string | null) {
  if (value === null) return;
  const catalogue = await getFingerprintCatalogue().catch(() => null);
  if (!catalogue) throw new FingerprintError('暂时无法加载 Dubias 参考库', 503);
  if (!catalogue.models.some(row => row.id === value)) throw new FingerprintError('预期模型不在参考库中');
}

export async function addFingerprintTarget(input: FingerprintTargetCreateInput) {
  const expectedOverride = input.expectedOverride ?? null;
  await validateOverride(expectedOverride);
  validateTargetOverrides(input);
  const reasoningEffortOverride = input.reasoningEffortOverride === undefined || input.reasoningEffortOverride === null
    ? null
    : normalizeReasoningEffort(input.reasoningEffortOverride);
  const note = normalizeTargetNote(input.note);
  const globalSettings = await getFingerprintSettings();
  validateProtocolStrategyCombination(
    input.apiProtocolOverride ?? globalSettings.apiProtocol,
    reasoningEffortOverride ?? globalSettings.reasoningEffort,
    input.serviceTierOverride ?? globalSettings.serviceTier,
  );
  const [option] = await listFingerprintOptions(input.channelId);
  if (!option || option.requestedModel !== input.requestedModel || option.actualModel !== input.actualModel) {
    throw new FingerprintError('请选择有效的通道与模型', 409);
  }
  const channel = await db.select({ tokenId: channels.tokenId }).from(channels)
    .where(eq(channels.id, input.channelId)).get();
  const { channelId, accountId, siteId, unitId, requestedModel, actualModel } = option;
  const values = {
    channelId,
    accountId,
    siteId,
    unitId,
    requestedModel,
    actualModel,
    tokenId: channel?.tokenId ?? null,
    scheduled: input.scheduled ?? false,
    enabled: input.enabled ?? true,
    expectedOverride,
    sampleCountOverride: input.sampleCountOverride ?? null,
    timeoutMsOverride: input.timeoutMsOverride ?? null,
    confidenceThresholdOverride: input.confidenceThresholdOverride ?? null,
    alertStreakOverride: input.alertStreakOverride ?? null,
    apiProtocolOverride: input.apiProtocolOverride ?? null,
    reasoningEffortOverride,
    serviceTierOverride: input.serviceTierOverride ?? null,
    streamOverride: input.streamOverride ?? null,
    parallelOverride: input.parallelOverride ?? null,
    relaxedModeOverride: input.relaxedModeOverride ?? null,
    note,
  };
  await resolveTargetSelection({ ...values, id: 0, revision: 1 });
  try {
    const target = await insertAndGetById<Target>({
      table: targets, idColumn: targets.id, values,
      insertErrorMessage: '无法创建检测目标',
    });
    return { id: target.id };
  } catch (err) {
    const existing = await db.select({ id: targets.id }).from(targets)
      .where(and(eq(targets.channelId, channelId), eq(targets.actualModel, actualModel))).get();
    if (existing) throw new FingerprintError('该通道与模型已添加', 409);
    throw err;
  }
}

export async function updateFingerprintTarget(id: number, input: FingerprintTargetUpdateInput) {
  const [target, globalSettings] = await Promise.all([loadTarget(id), getFingerprintSettings()]);
  validateTargetOverrides(input);

  const updates: Partial<Target> = {};
  if (input.scheduled !== undefined) updates.scheduled = input.scheduled;
  if (input.enabled !== undefined) updates.enabled = input.enabled;
  if (input.expectedOverride !== undefined) updates.expectedOverride = input.expectedOverride;
  if (input.sampleCountOverride !== undefined) updates.sampleCountOverride = input.sampleCountOverride;
  if (input.timeoutMsOverride !== undefined) updates.timeoutMsOverride = input.timeoutMsOverride;
  if (input.confidenceThresholdOverride !== undefined) {
    updates.confidenceThresholdOverride = input.confidenceThresholdOverride;
  }
  if (input.alertStreakOverride !== undefined) updates.alertStreakOverride = input.alertStreakOverride;
  if (input.apiProtocolOverride !== undefined) updates.apiProtocolOverride = input.apiProtocolOverride;
  if (input.reasoningEffortOverride !== undefined) {
    updates.reasoningEffortOverride = input.reasoningEffortOverride === null
      ? null
      : normalizeReasoningEffort(input.reasoningEffortOverride);
  }
  if (input.serviceTierOverride !== undefined) updates.serviceTierOverride = input.serviceTierOverride;
  if (input.streamOverride !== undefined) updates.streamOverride = input.streamOverride;
  if (input.parallelOverride !== undefined) updates.parallelOverride = input.parallelOverride;
  if (input.relaxedModeOverride !== undefined) updates.relaxedModeOverride = input.relaxedModeOverride;
  if (input.note !== undefined) updates.note = normalizeTargetNote(input.note);

  const nextApiProtocol = input.apiProtocolOverride !== undefined
    ? input.apiProtocolOverride
    : target.apiProtocolOverride;
  const nextReasoningEffort = input.reasoningEffortOverride !== undefined
    ? (updates.reasoningEffortOverride ?? null)
    : target.reasoningEffortOverride;
  const nextServiceTier = input.serviceTierOverride !== undefined
    ? input.serviceTierOverride
    : target.serviceTierOverride;
  validateProtocolStrategyCombination(
    (nextApiProtocol ?? globalSettings.apiProtocol) as typeof globalSettings.apiProtocol,
    nextReasoningEffort ?? globalSettings.reasoningEffort,
    (nextServiceTier ?? globalSettings.serviceTier) as typeof globalSettings.serviceTier,
  );

  const expectedChanged = input.expectedOverride !== undefined && input.expectedOverride !== target.expectedOverride;
  if (expectedChanged) await validateOverride(input.expectedOverride!);

  const policyChanged = expectedChanged
    || (input.sampleCountOverride !== undefined && input.sampleCountOverride !== target.sampleCountOverride)
    || (input.timeoutMsOverride !== undefined && input.timeoutMsOverride !== target.timeoutMsOverride)
    || (input.confidenceThresholdOverride !== undefined && input.confidenceThresholdOverride !== target.confidenceThresholdOverride)
    || (input.alertStreakOverride !== undefined && input.alertStreakOverride !== target.alertStreakOverride)
    || (input.apiProtocolOverride !== undefined && input.apiProtocolOverride !== target.apiProtocolOverride)
    || (input.reasoningEffortOverride !== undefined && (updates.reasoningEffortOverride ?? null) !== target.reasoningEffortOverride)
    || (input.serviceTierOverride !== undefined && input.serviceTierOverride !== target.serviceTierOverride)
    || (input.streamOverride !== undefined && input.streamOverride !== target.streamOverride)
    || (input.parallelOverride !== undefined && input.parallelOverride !== target.parallelOverride)
    || (input.relaxedModeOverride !== undefined && input.relaxedModeOverride !== target.relaxedModeOverride);

  const result = await db.update(targets)
    .set({ ...updates, revision: target.revision + (policyChanged ? 1 : 0) })
    .where(and(eq(targets.id, id), eq(targets.revision, target.revision))).run();
  if (result.changes === 0) throw new FingerprintError('检测目标已变化，请刷新', 409);
  return { id };
}

export async function deleteFingerprintTarget(id: number) {
  await loadTarget(id);
  await db.delete(targets).where(eq(targets.id, id)).run();
  return { id };
}

export async function latestRun(targetId: number): Promise<Run | undefined> {
  return db.select().from(runs).where(eq(runs.targetId, targetId)).orderBy(desc(runs.id)).limit(1).get();
}

function readArray<T>(json: unknown): T[] {
  const rows = typeof json === 'string' ? JSON.parse(json) : json;
  return Array.isArray(rows) ? rows : [];
}

function publicRun(row: Run): FingerprintRun {
  const {
    id, targetId, channelId, siteId, accountId, unitId, actualModel, expectedModel, referenceVersion,
    confidence, reason, streak, createdAt, finishedAt,
  } = row;
  return {
    id, targetId, channelId, siteId, accountId, unitId, actualModel, expectedModel, referenceVersion,
    confidence, reason, streak, createdAt, finishedAt,
    trigger: row.trigger as FingerprintRun['trigger'],
    alert: row.alert as FingerprintRun['alert'],
    status: row.status as FingerprintRun['status'],
    samples: readArray(row.samplesJson),
    candidates: readArray(row.candidatesJson),
  };
}

export async function listFingerprintRuns(targetId?: number, before?: number): Promise<FingerprintRun[]> {
  const rows: Run[] = await db.select().from(runs).where(and(
    targetId ? eq(runs.targetId, targetId) : undefined, before ? lt(runs.id, before) : undefined,
  )).orderBy(desc(runs.id)).limit(30).all();
  return rows.map(publicRun);
}

type FingerprintTargetListRow = Omit<Target, 'tokenId' | 'revision'> & { siteName: string };

export async function listFingerprintTargets(): Promise<FingerprintTarget[]> {
  const [globalSettings, rows]: [Awaited<ReturnType<typeof getFingerprintSettings>>, FingerprintTargetListRow[]] = await Promise.all([
    getFingerprintSettings(),
    db.select({
      id: targets.id,
      requestedModel: targets.requestedModel,
      actualModel: targets.actualModel,
      channelId: targets.channelId,
      accountId: targets.accountId,
      unitId: targets.unitId,
      siteId: targets.siteId,
      siteName: sites.name,
      scheduled: targets.scheduled,
      enabled: targets.enabled,
      expectedOverride: targets.expectedOverride,
      sampleCountOverride: targets.sampleCountOverride,
      timeoutMsOverride: targets.timeoutMsOverride,
      confidenceThresholdOverride: targets.confidenceThresholdOverride,
      alertStreakOverride: targets.alertStreakOverride,
      apiProtocolOverride: targets.apiProtocolOverride,
      reasoningEffortOverride: targets.reasoningEffortOverride,
      serviceTierOverride: targets.serviceTierOverride,
      streamOverride: targets.streamOverride,
      parallelOverride: targets.parallelOverride,
      relaxedModeOverride: targets.relaxedModeOverride,
      note: targets.note,
    }).from(targets).innerJoin(sites, eq(sites.id, targets.siteId)).orderBy(asc(targets.id)).all(),
  ]);
  if (!rows.length) return [];
  const ids: Array<{ id: number | string | null }> = await db.select({ id: max(runs.id) }).from(runs)
    .innerJoin(targets, eq(targets.id, runs.targetId)).groupBy(runs.targetId).all();
  const recent: Run[] = ids.length
    ? await db.select().from(runs).where(inArray(runs.id, ids.map(row => Number(row.id)))).all() : [];
  const latest = new Map(recent.map(row => [row.targetId, publicRun(row)]));
  return rows.map(row => ({
    ...row,
    apiProtocolOverride: row.apiProtocolOverride as FingerprintTarget['apiProtocolOverride'],
    serviceTierOverride: row.serviceTierOverride as FingerprintTarget['serviceTierOverride'],
    effectiveSettings: resolveEffectiveSettings(globalSettings, row),
    latestRun: latest.get(row.id) ?? null,
  }));
}
