import cron, { type ScheduledTask } from 'node-cron';
import { and, asc, eq } from 'drizzle-orm';
import type {
  FingerprintGlobalSettings,
  FingerprintGlobalSettingsInput,
  FingerprintSchedule,
  FingerprintSettingsResponse,
} from '../../../shared/fingerprint.js';
import { db, schema } from '../../db/index.js';
import { getResolvedTimeZone } from '../localTimeService.js';
import { cleanupFingerprintRuns, recoverInterruptedFingerprintRuns, startFingerprintRun } from './fingerprintService.js';
import { getFingerprintCatalogueStatus } from './reference.js';
import { getFingerprintSettings, isValidFingerprintCron, updateFingerprintSettings } from './settings.js';
import { FingerprintError } from './targets.js';

let task: ScheduledTask | undefined;
let retention: ScheduledTask | undefined;
let starting: Promise<void> | undefined;
let sweeping = false;
let generation = 0;

function applyScheduleFromSettings(settings: FingerprintGlobalSettings) {
  generation++;
  task?.destroy();
  task = undefined;
  if (settings.enabled && settings.scheduleEnabled && isValidFingerprintCron(settings.cron)) {
    task = cron.schedule(settings.cron, async () => {
      await runScheduledFingerprintSweep().catch(() => console.warn('[fingerprint] 巡检任务执行失败'));
    });
  }
}

export async function getFingerprintSettingsSnapshot(): Promise<FingerprintSettingsResponse> {
  const [settings, catalogue] = await Promise.all([
    getFingerprintSettings(),
    getFingerprintCatalogueStatus(),
  ]);
  return { settings, timeZone: getResolvedTimeZone(), catalogue };
}

export async function saveFingerprintGlobalSettings(
  input: FingerprintGlobalSettingsInput,
): Promise<FingerprintSettingsResponse> {
  const settings = await updateFingerprintSettings(input);
  applyScheduleFromSettings(settings);
  const catalogue = await getFingerprintCatalogueStatus();
  return { settings, timeZone: getResolvedTimeZone(), catalogue };
}

export async function getFingerprintSchedule(): Promise<FingerprintSchedule> {
  const settings = await getFingerprintSettings();
  return {
    enabled: settings.enabled && settings.scheduleEnabled,
    cron: settings.cron,
    timeZone: getResolvedTimeZone(),
  };
}

export async function runScheduledFingerprintSweep() {
  if (sweeping) return;
  sweeping = true;
  const version = generation;
  try {
    const settings = await getFingerprintSettings();
    if (!settings.enabled || !settings.scheduleEnabled) return;
    const targets = schema.fingerprintTargets;
    const selected = await db.select({ id: targets.id }).from(targets)
      .where(and(eq(targets.scheduled, true), eq(targets.enabled, true)))
      .orderBy(asc(targets.id)).all();
    for (const { id } of selected) {
      if (version !== generation) break;
      try {
        const { finished } = await startFingerprintRun(id, 'scheduled');
        await finished;
      } catch (error) {
        if (!(error instanceof FingerprintError)) console.warn('[fingerprint] 无法启动巡检，目标编号', id);
      }
    }
  } finally {
    sweeping = false;
  }
}

export async function updateFingerprintSchedule(input: Omit<FingerprintSchedule, 'timeZone'>): Promise<FingerprintSchedule> {
  if (!isValidFingerprintCron(input.cron)) throw new FingerprintError('请输入有效的五段 Cron 表达式');
  const current = await getFingerprintSettings();
  const snapshot = await saveFingerprintGlobalSettings({
    enabled: current.enabled,
    scheduleEnabled: input.enabled,
    cron: input.cron.trim(),
    sampleCount: current.sampleCount,
    timeoutMs: current.timeoutMs,
    confidenceThreshold: current.confidenceThreshold,
    alertStreak: current.alertStreak,
    retentionDays: current.retentionDays,
    apiProtocol: current.apiProtocol,
    reasoningEffort: current.reasoningEffort,
    serviceTier: current.serviceTier,
    stream: current.stream,
    parallel: current.parallel,
    relaxedMode: current.relaxedMode,
  });
  return {
    enabled: snapshot.settings.enabled && snapshot.settings.scheduleEnabled,
    cron: snapshot.settings.cron,
    timeZone: snapshot.timeZone,
  };
}

export function startFingerprintScheduler(): Promise<void> {
  starting ??= (async () => {
    await recoverInterruptedFingerprintRuns();
    await cleanupFingerprintRuns();
    applyScheduleFromSettings(await getFingerprintSettings());
    retention?.destroy();
    retention = cron.schedule('15 4 * * *', async () => {
      await cleanupFingerprintRuns().catch(() => console.warn('[fingerprint] 历史清理失败'));
    });
  })().finally(() => {
    starting = undefined;
  });
  return starting;
}

export function stopFingerprintScheduler() {
  generation++;
  task?.destroy();
  retention?.destroy();
  task = retention = undefined;
}
