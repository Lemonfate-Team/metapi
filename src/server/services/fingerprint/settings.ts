import cron from 'node-cron';
import { eq } from 'drizzle-orm';
import {
  FINGERPRINT_API_PROTOCOLS,
  FINGERPRINT_DEFAULTS,
  FINGERPRINT_LIMITS,
  FINGERPRINT_SERVICE_TIERS,
  type FingerprintApiProtocol,
  type FingerprintEffectiveSetting,
  type FingerprintEffectiveSettings,
  type FingerprintGlobalSettings,
  type FingerprintGlobalSettingsInput,
  type FingerprintServiceTier,
  type FingerprintTargetOverrides,
} from '../../../shared/fingerprint.js';
import { db, schema } from '../../db/index.js';
import { upsertSetting } from '../../db/upsertSetting.js';
import { FingerprintError, type Target } from './targets.js';

export const FINGERPRINT_SETTINGS_KEY = 'fingerprint_settings';
export const LEGACY_FINGERPRINT_SCHEDULE_KEY = 'fingerprint_schedule';

const API_PROTOCOL_SET = new Set<string>(FINGERPRINT_API_PROTOCOLS);
const SERVICE_TIER_SET = new Set<string>(FINGERPRINT_SERVICE_TIERS);
const GEMINI_THINKING_LEVELS = new Set(['minimal', 'low', 'medium', 'high', 'xhigh']);

function inRange(value: unknown, min: number, max: number, integer = false): value is number {
  return typeof value === 'number'
    && Number.isFinite(value)
    && (!integer || Number.isSafeInteger(value))
    && value >= min
    && value <= max;
}

export function isValidApiProtocol(value: unknown): value is FingerprintApiProtocol {
  return typeof value === 'string' && API_PROTOCOL_SET.has(value);
}

export function isValidServiceTier(value: unknown): value is FingerprintServiceTier {
  return typeof value === 'string' && SERVICE_TIER_SET.has(value);
}

export function normalizeReasoningEffort(value: unknown): string {
  if (typeof value !== 'string') throw new FingerprintError('推理强度必须是文本');
  const trimmed = value.trim();
  if (trimmed.length > FINGERPRINT_LIMITS.reasoningEffortMaxLength) {
    throw new FingerprintError(`推理强度最多 ${FINGERPRINT_LIMITS.reasoningEffortMaxLength} 个字符`);
  }
  if (/[\s\x00-\x1f\x7f]/.test(trimmed)) {
    throw new FingerprintError('推理强度不能包含空白或控制字符');
  }
  return trimmed;
}

export function validateProtocolStrategyCombination(
  apiProtocol: FingerprintApiProtocol,
  reasoningEffort: string,
  serviceTier: FingerprintServiceTier,
) {
  if (apiProtocol !== 'gemini') return;
  if (serviceTier === 'ultrafast') {
    throw new FingerprintError('Gemini API 不支持 ultrafast 服务等级，请选择 default、flex 或 fast');
  }
  const effort = reasoningEffort.trim().toLowerCase();
  if (!effort || effort === 'default') return;
  const budget = effort === 'none' ? 0 : /^(-1|\d+)$/.test(effort) ? Number(effort) : undefined;
  if (budget === undefined) {
    if (!GEMINI_THINKING_LEVELS.has(effort)) {
      throw new FingerprintError('Gemini 推理强度需为 none、minimal、low、medium、high、xhigh 或数字预算');
    }
    return;
  }
  if (budget > 2147483647) {
    throw new FingerprintError('Gemini 推理预算不能超过 2147483647');
  }
}

export function isValidFingerprintCron(expr: unknown): expr is string {
  if (typeof expr !== 'string') return false;
  const trimmed = expr.trim();
  return trimmed.length > 0
    && trimmed.length <= FINGERPRINT_LIMITS.cronMaxLength
    && trimmed.split(/\s+/).length === 5
    && !/\/0+(?:\D|$)/.test(trimmed)
    && cron.validate(trimmed);
}

export function normalizeTargetNote(note: string | null | undefined): string | null {
  if (note === null || note === undefined) return null;
  if (typeof note !== 'string') throw new FingerprintError('备注必须是文本');
  const trimmed = note.trim();
  if (trimmed.length > FINGERPRINT_LIMITS.noteMaxLength) {
    throw new FingerprintError(`备注最多 ${FINGERPRINT_LIMITS.noteMaxLength} 个字符`);
  }
  return trimmed.length > 0 ? trimmed : null;
}

export function validateTargetOverrides(input: Partial<FingerprintTargetOverrides & { note?: string | null }>) {
  if (input.sampleCountOverride !== undefined && input.sampleCountOverride !== null) {
    if (!inRange(input.sampleCountOverride, FINGERPRINT_LIMITS.sampleCount.min, FINGERPRINT_LIMITS.sampleCount.max, true)) {
      throw new FingerprintError(
        `样本数覆盖必须是 ${FINGERPRINT_LIMITS.sampleCount.min}–${FINGERPRINT_LIMITS.sampleCount.max} 的整数`,
      );
    }
  }
  if (input.timeoutMsOverride !== undefined && input.timeoutMsOverride !== null) {
    if (!inRange(input.timeoutMsOverride, FINGERPRINT_LIMITS.timeoutMs.min, FINGERPRINT_LIMITS.timeoutMs.max, true)) {
      throw new FingerprintError(
        `单样本超时覆盖必须是 ${FINGERPRINT_LIMITS.timeoutMs.min}–${FINGERPRINT_LIMITS.timeoutMs.max} 毫秒的整数`,
      );
    }
  }
  if (input.confidenceThresholdOverride !== undefined && input.confidenceThresholdOverride !== null) {
    if (!inRange(
      input.confidenceThresholdOverride,
      FINGERPRINT_LIMITS.confidenceThreshold.min,
      FINGERPRINT_LIMITS.confidenceThreshold.max,
    )) {
      throw new FingerprintError(
        `置信度阈值覆盖必须在 ${FINGERPRINT_LIMITS.confidenceThreshold.min}–${FINGERPRINT_LIMITS.confidenceThreshold.max} 之间`,
      );
    }
  }
  if (input.alertStreakOverride !== undefined && input.alertStreakOverride !== null) {
    if (!inRange(input.alertStreakOverride, FINGERPRINT_LIMITS.alertStreak.min, FINGERPRINT_LIMITS.alertStreak.max, true)) {
      throw new FingerprintError(
        `连续疑似轮数覆盖必须是 ${FINGERPRINT_LIMITS.alertStreak.min}–${FINGERPRINT_LIMITS.alertStreak.max} 的整数`,
      );
    }
  }
  if (input.apiProtocolOverride !== undefined && input.apiProtocolOverride !== null) {
    if (!isValidApiProtocol(input.apiProtocolOverride)) {
      throw new FingerprintError('接口协议覆盖无效');
    }
  }
  if (input.reasoningEffortOverride !== undefined && input.reasoningEffortOverride !== null) {
    normalizeReasoningEffort(input.reasoningEffortOverride);
  }
  if (input.serviceTierOverride !== undefined && input.serviceTierOverride !== null) {
    if (!isValidServiceTier(input.serviceTierOverride)) {
      throw new FingerprintError('服务等级覆盖无效');
    }
  }
  if (input.streamOverride !== undefined && input.streamOverride !== null && typeof input.streamOverride !== 'boolean') {
    throw new FingerprintError('流式输出覆盖无效');
  }
  if (input.parallelOverride !== undefined && input.parallelOverride !== null && typeof input.parallelOverride !== 'boolean') {
    throw new FingerprintError('并行请求覆盖无效');
  }
  if (input.relaxedModeOverride !== undefined && input.relaxedModeOverride !== null && typeof input.relaxedModeOverride !== 'boolean') {
    throw new FingerprintError('宽松模式覆盖无效');
  }
  if (input.note !== undefined) {
    normalizeTargetNote(input.note);
  }
}

export function validateGlobalSettingsInput(input: FingerprintGlobalSettingsInput): Omit<FingerprintGlobalSettings, 'updatedAt'> {
  if (typeof input.enabled !== 'boolean') throw new FingerprintError('全局启用开关无效');
  if (typeof input.scheduleEnabled !== 'boolean') throw new FingerprintError('定时巡检开关无效');
  if (!isValidFingerprintCron(input.cron)) throw new FingerprintError('请输入有效的五段 Cron 表达式');
  if (!inRange(input.sampleCount, FINGERPRINT_LIMITS.sampleCount.min, FINGERPRINT_LIMITS.sampleCount.max, true)) {
    throw new FingerprintError(
      `每轮样本数必须是 ${FINGERPRINT_LIMITS.sampleCount.min}–${FINGERPRINT_LIMITS.sampleCount.max} 的整数`,
    );
  }
  if (!inRange(input.timeoutMs, FINGERPRINT_LIMITS.timeoutMs.min, FINGERPRINT_LIMITS.timeoutMs.max, true)) {
    throw new FingerprintError(
      `单样本超时必须是 ${FINGERPRINT_LIMITS.timeoutMs.min}–${FINGERPRINT_LIMITS.timeoutMs.max} 毫秒的整数`,
    );
  }
  if (!inRange(input.confidenceThreshold, FINGERPRINT_LIMITS.confidenceThreshold.min, FINGERPRINT_LIMITS.confidenceThreshold.max)) {
    throw new FingerprintError(
      `置信度阈值必须在 ${FINGERPRINT_LIMITS.confidenceThreshold.min}–${FINGERPRINT_LIMITS.confidenceThreshold.max} 之间`,
    );
  }
  if (!inRange(input.alertStreak, FINGERPRINT_LIMITS.alertStreak.min, FINGERPRINT_LIMITS.alertStreak.max, true)) {
    throw new FingerprintError(
      `连续疑似轮数必须是 ${FINGERPRINT_LIMITS.alertStreak.min}–${FINGERPRINT_LIMITS.alertStreak.max} 的整数`,
    );
  }
  if (!inRange(input.retentionDays, FINGERPRINT_LIMITS.retentionDays.min, FINGERPRINT_LIMITS.retentionDays.max, true)) {
    throw new FingerprintError(
      `历史保留天数必须是 ${FINGERPRINT_LIMITS.retentionDays.min}–${FINGERPRINT_LIMITS.retentionDays.max} 的整数`,
    );
  }
  const apiProtocol = input.apiProtocol ?? FINGERPRINT_DEFAULTS.apiProtocol;
  if (!isValidApiProtocol(apiProtocol)) throw new FingerprintError('接口协议无效');
  const reasoningEffort = input.reasoningEffort === undefined
    ? FINGERPRINT_DEFAULTS.reasoningEffort
    : normalizeReasoningEffort(input.reasoningEffort);
  const serviceTier = input.serviceTier ?? FINGERPRINT_DEFAULTS.serviceTier;
  if (!isValidServiceTier(serviceTier)) throw new FingerprintError('服务等级无效');
  const stream = input.stream ?? FINGERPRINT_DEFAULTS.stream;
  if (typeof stream !== 'boolean') throw new FingerprintError('流式输出开关无效');
  const parallel = input.parallel ?? FINGERPRINT_DEFAULTS.parallel;
  if (typeof parallel !== 'boolean') throw new FingerprintError('并行请求开关无效');
  const relaxedMode = input.relaxedMode ?? FINGERPRINT_DEFAULTS.relaxedMode;
  if (typeof relaxedMode !== 'boolean') throw new FingerprintError('宽松模式开关无效');
  validateProtocolStrategyCombination(apiProtocol, reasoningEffort, serviceTier);
  return {
    enabled: input.enabled,
    scheduleEnabled: input.scheduleEnabled,
    cron: input.cron.trim(),
    sampleCount: input.sampleCount,
    timeoutMs: input.timeoutMs,
    confidenceThreshold: input.confidenceThreshold,
    alertStreak: input.alertStreak,
    retentionDays: input.retentionDays,
    apiProtocol,
    reasoningEffort,
    serviceTier,
    stream,
    parallel,
    relaxedMode,
  };
}

function normalizeStoredSettings(raw: unknown): FingerprintGlobalSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...FINGERPRINT_DEFAULTS, scheduleEnabled: false, updatedAt: null };
  }
  const stored = raw as Record<string, unknown>;
  const cron = isValidFingerprintCron(stored.cron) ? stored.cron.trim() : null;
  let reasoningEffort: string = FINGERPRINT_DEFAULTS.reasoningEffort;
  if (typeof stored.reasoningEffort === 'string') {
    const trimmed = stored.reasoningEffort.trim();
    if (trimmed.length <= FINGERPRINT_LIMITS.reasoningEffortMaxLength && !/[\s\x00-\x1f\x7f]/.test(trimmed)) {
      reasoningEffort = trimmed;
    }
  }
  const apiProtocol = isValidApiProtocol(stored.apiProtocol)
    ? stored.apiProtocol
    : FINGERPRINT_DEFAULTS.apiProtocol;
  const serviceTier = isValidServiceTier(stored.serviceTier)
    ? stored.serviceTier
    : FINGERPRINT_DEFAULTS.serviceTier;
  return {
    enabled: typeof stored.enabled === 'boolean' ? stored.enabled : FINGERPRINT_DEFAULTS.enabled,
    scheduleEnabled: cron !== null && stored.scheduleEnabled === true,
    cron: cron ?? FINGERPRINT_DEFAULTS.cron,
    sampleCount: inRange(stored.sampleCount, FINGERPRINT_LIMITS.sampleCount.min, FINGERPRINT_LIMITS.sampleCount.max, true)
      ? stored.sampleCount
      : FINGERPRINT_DEFAULTS.sampleCount,
    timeoutMs: inRange(stored.timeoutMs, FINGERPRINT_LIMITS.timeoutMs.min, FINGERPRINT_LIMITS.timeoutMs.max, true)
      ? stored.timeoutMs
      : FINGERPRINT_DEFAULTS.timeoutMs,
    confidenceThreshold: inRange(
      stored.confidenceThreshold,
      FINGERPRINT_LIMITS.confidenceThreshold.min,
      FINGERPRINT_LIMITS.confidenceThreshold.max,
    )
      ? stored.confidenceThreshold
      : FINGERPRINT_DEFAULTS.confidenceThreshold,
    alertStreak: inRange(stored.alertStreak, FINGERPRINT_LIMITS.alertStreak.min, FINGERPRINT_LIMITS.alertStreak.max, true)
      ? stored.alertStreak
      : FINGERPRINT_DEFAULTS.alertStreak,
    retentionDays: inRange(stored.retentionDays, FINGERPRINT_LIMITS.retentionDays.min, FINGERPRINT_LIMITS.retentionDays.max, true)
      ? stored.retentionDays
      : FINGERPRINT_DEFAULTS.retentionDays,
    apiProtocol,
    reasoningEffort,
    serviceTier,
    stream: typeof stored.stream === 'boolean' ? stored.stream : FINGERPRINT_DEFAULTS.stream,
    parallel: typeof stored.parallel === 'boolean' ? stored.parallel : FINGERPRINT_DEFAULTS.parallel,
    relaxedMode: typeof stored.relaxedMode === 'boolean' ? stored.relaxedMode : FINGERPRINT_DEFAULTS.relaxedMode,
    updatedAt: typeof stored.updatedAt === 'string' && stored.updatedAt.trim() ? stored.updatedAt : null,
  };
}

export async function getFingerprintSettings(): Promise<FingerprintGlobalSettings> {
  const row = await db.select().from(schema.settings).where(eq(schema.settings.key, FINGERPRINT_SETTINGS_KEY)).get();
  if (row?.value) {
    try {
      return normalizeStoredSettings(JSON.parse(row.value));
    } catch {
      /* A malformed persisted settings record must not enable paid calls. */
      return { ...FINGERPRINT_DEFAULTS, scheduleEnabled: false, updatedAt: null };
    }
  }

  const legacyRow = await db.select().from(schema.settings)
    .where(eq(schema.settings.key, LEGACY_FINGERPRINT_SCHEDULE_KEY)).get();
  if (legacyRow?.value) {
    try {
      const legacy = JSON.parse(legacyRow.value) as { enabled?: unknown; cron?: unknown } | null;
      if (legacy && isValidFingerprintCron(legacy.cron)) {
        const migrated: FingerprintGlobalSettings = {
          ...FINGERPRINT_DEFAULTS,
          scheduleEnabled: legacy.enabled === true,
          cron: legacy.cron.trim(),
          updatedAt: new Date().toISOString(),
        };
        await upsertSetting(FINGERPRINT_SETTINGS_KEY, migrated);
        return migrated;
      }
    } catch {
      /* A malformed legacy schedule must not enable paid calls. */
    }
    return { ...FINGERPRINT_DEFAULTS, scheduleEnabled: false, updatedAt: null };
  }

  return { ...FINGERPRINT_DEFAULTS, updatedAt: null };
}

export async function updateFingerprintSettings(input: FingerprintGlobalSettingsInput): Promise<FingerprintGlobalSettings> {
  const normalized = validateGlobalSettingsInput(input);
  const saved: FingerprintGlobalSettings = {
    ...normalized,
    updatedAt: new Date().toISOString(),
  };
  await upsertSetting(FINGERPRINT_SETTINGS_KEY, saved);
  return saved;
}

function resolveNumericField(
  globalRaw: number,
  targetRaw: number | null | undefined,
  fallback: number,
  min: number,
  max: number,
  integer: boolean,
): FingerprintEffectiveSetting<number> {
  const globalValue = inRange(globalRaw, min, max, integer) ? globalRaw : fallback;
  const targetValue = targetRaw !== null && targetRaw !== undefined && inRange(targetRaw, min, max, integer)
    ? targetRaw
    : null;
  return {
    value: targetValue ?? globalValue,
    source: targetValue !== null ? 'target' : 'global',
    globalValue,
    targetValue,
  };
}

function resolveBooleanField(
  globalRaw: boolean,
  targetRaw: boolean | null | undefined,
  fallback: boolean,
): FingerprintEffectiveSetting<boolean> {
  const globalValue = typeof globalRaw === 'boolean' ? globalRaw : fallback;
  const targetValue = typeof targetRaw === 'boolean' ? targetRaw : null;
  return {
    value: targetValue ?? globalValue,
    source: targetValue !== null ? 'target' : 'global',
    globalValue,
    targetValue,
  };
}

function resolveApiProtocolField(
  globalRaw: FingerprintApiProtocol,
  targetRaw: string | null | undefined,
): FingerprintEffectiveSetting<FingerprintApiProtocol> {
  const globalValue = isValidApiProtocol(globalRaw) ? globalRaw : FINGERPRINT_DEFAULTS.apiProtocol;
  const targetValue = isValidApiProtocol(targetRaw) ? targetRaw : null;
  return {
    value: targetValue ?? globalValue,
    source: targetValue !== null ? 'target' : 'global',
    globalValue,
    targetValue,
  };
}

function resolveServiceTierField(
  globalRaw: FingerprintServiceTier,
  targetRaw: string | null | undefined,
): FingerprintEffectiveSetting<FingerprintServiceTier> {
  const globalValue = isValidServiceTier(globalRaw) ? globalRaw : FINGERPRINT_DEFAULTS.serviceTier;
  const targetValue = isValidServiceTier(targetRaw) ? targetRaw : null;
  return {
    value: targetValue ?? globalValue,
    source: targetValue !== null ? 'target' : 'global',
    globalValue,
    targetValue,
  };
}

function resolveReasoningEffortField(
  globalRaw: string,
  targetRaw: string | null | undefined,
): FingerprintEffectiveSetting<string> {
  const globalValue = typeof globalRaw === 'string'
    && globalRaw.trim().length <= FINGERPRINT_LIMITS.reasoningEffortMaxLength
    && !/[\s\x00-\x1f\x7f]/.test(globalRaw.trim())
    ? globalRaw.trim()
    : FINGERPRINT_DEFAULTS.reasoningEffort;
  const hasTarget = typeof targetRaw === 'string'
    && targetRaw.trim().length <= FINGERPRINT_LIMITS.reasoningEffortMaxLength
    && !/[\s\x00-\x1f\x7f]/.test(targetRaw.trim());
  const targetValue = hasTarget ? targetRaw.trim() : null;
  return {
    value: targetValue !== null ? targetValue : globalValue,
    source: targetValue !== null ? 'target' : 'global',
    globalValue,
    targetValue,
  };
}

export function resolveEffectiveSettings(
  globalSettings: FingerprintGlobalSettings,
  target: Pick<
    Target,
    | 'id'
    | 'enabled'
    | 'scheduled'
    | 'sampleCountOverride'
    | 'timeoutMsOverride'
    | 'confidenceThresholdOverride'
    | 'alertStreakOverride'
    | 'apiProtocolOverride'
    | 'reasoningEffortOverride'
    | 'serviceTierOverride'
    | 'streamOverride'
    | 'parallelOverride'
    | 'relaxedModeOverride'
  >,
): FingerprintEffectiveSettings {
  const sampleCount = resolveNumericField(
    globalSettings.sampleCount,
    target.sampleCountOverride,
    FINGERPRINT_DEFAULTS.sampleCount,
    FINGERPRINT_LIMITS.sampleCount.min,
    FINGERPRINT_LIMITS.sampleCount.max,
    true,
  );
  const timeoutMs = resolveNumericField(
    globalSettings.timeoutMs,
    target.timeoutMsOverride,
    FINGERPRINT_DEFAULTS.timeoutMs,
    FINGERPRINT_LIMITS.timeoutMs.min,
    FINGERPRINT_LIMITS.timeoutMs.max,
    true,
  );
  const confidenceThreshold = resolveNumericField(
    globalSettings.confidenceThreshold,
    target.confidenceThresholdOverride,
    FINGERPRINT_DEFAULTS.confidenceThreshold,
    FINGERPRINT_LIMITS.confidenceThreshold.min,
    FINGERPRINT_LIMITS.confidenceThreshold.max,
    false,
  );
  const alertStreak = resolveNumericField(
    globalSettings.alertStreak,
    target.alertStreakOverride,
    FINGERPRINT_DEFAULTS.alertStreak,
    FINGERPRINT_LIMITS.alertStreak.min,
    FINGERPRINT_LIMITS.alertStreak.max,
    true,
  );
  const apiProtocol = resolveApiProtocolField(globalSettings.apiProtocol, target.apiProtocolOverride);
  const reasoningEffort = resolveReasoningEffortField(globalSettings.reasoningEffort, target.reasoningEffortOverride);
  const serviceTier = resolveServiceTierField(globalSettings.serviceTier, target.serviceTierOverride);
  const stream = resolveBooleanField(globalSettings.stream, target.streamOverride, FINGERPRINT_DEFAULTS.stream);
  const parallel = resolveBooleanField(globalSettings.parallel, target.parallelOverride, FINGERPRINT_DEFAULTS.parallel);
  const relaxedMode = resolveBooleanField(
    globalSettings.relaxedMode,
    target.relaxedModeOverride,
    FINGERPRINT_DEFAULTS.relaxedMode,
  );

  const targetEnabled = target.enabled !== false;
  const scheduled = target.scheduled === true;
  const globalEnabled = globalSettings.enabled === true;
  const scheduleEnabled = globalSettings.scheduleEnabled === true;

  return {
    targetId: target.id,
    globalEnabled,
    scheduleEnabled,
    targetEnabled,
    scheduled,
    canRunManual: targetEnabled,
    canRunScheduled: globalEnabled && scheduleEnabled && targetEnabled && scheduled,
    sampleCount,
    timeoutMs,
    confidenceThreshold,
    alertStreak,
    apiProtocol,
    reasoningEffort,
    serviceTier,
    stream,
    parallel,
    relaxedMode,
    calibratedConfidenceEligible: sampleCount.value === FINGERPRINT_LIMITS.sampleCount.max,
  };
}
