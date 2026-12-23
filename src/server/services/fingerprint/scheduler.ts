import cron, { type ScheduledTask } from 'node-cron';
import { asc, eq } from 'drizzle-orm';
import type { FingerprintSchedule } from '../../../shared/fingerprint.js';
import { db, schema } from '../../db/index.js';
import { upsertSetting } from '../../db/upsertSetting.js';
import { getResolvedTimeZone } from '../localTimeService.js';
import { cleanupFingerprintRuns, recoverInterruptedFingerprintRuns, startFingerprintRun } from './fingerprintService.js';
import { FingerprintError } from './targets.js';

const KEY = 'fingerprint_schedule';
const DEFAULT_CRON = '0 3 * * *';
let task: ScheduledTask | undefined;
let retention: ScheduledTask | undefined;
let sweeping = false;
let generation = 0;

function validCron(expr: unknown): expr is string {
  return typeof expr === 'string' && expr.length <= 100 && expr.split(/\s+/).length === 5
    && !/\/0+(?:\D|$)/.test(expr) && cron.validate(expr);
}

export async function getFingerprintSchedule(): Promise<FingerprintSchedule> {
  const row = await db.select().from(schema.settings).where(eq(schema.settings.key, KEY)).get();
  const timeZone = getResolvedTimeZone();
  try {
    const stored = JSON.parse(row?.value || 'null');
    if (validCron(stored?.cron)) return { enabled: stored.enabled === true, cron: stored.cron, timeZone };
  } catch { /* A malformed persisted schedule must not enable paid calls. */ }
  return { enabled: false, cron: DEFAULT_CRON, timeZone };
}

export async function runScheduledFingerprintSweep() {
  if (sweeping) return;
  sweeping = true;
  const version = generation;
  try {
    if (!(await getFingerprintSchedule()).enabled) return;
    const targets = schema.fingerprintTargets;
    const selected = await db.select({ id: targets.id }).from(targets)
      .where(eq(targets.scheduled, true)).orderBy(asc(targets.id)).all();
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

function applySchedule(schedule: FingerprintSchedule) {
  generation++;
  task?.destroy();
  task = schedule.enabled ? cron.schedule(schedule.cron, async () => {
    await runScheduledFingerprintSweep().catch(() => console.warn('[fingerprint] 巡检任务执行失败'));
  }) : undefined;
}

export async function updateFingerprintSchedule(input: Omit<FingerprintSchedule, 'timeZone'>) {
  if (!validCron(input.cron)) throw new FingerprintError('请输入有效的五段 Cron 表达式');
  await upsertSetting(KEY, input);
  const schedule = await getFingerprintSchedule();
  applySchedule(schedule);
  return schedule;
}

export async function startFingerprintScheduler() {
  await recoverInterruptedFingerprintRuns();
  await cleanupFingerprintRuns();
  applySchedule(await getFingerprintSchedule());
  retention = cron.schedule('15 4 * * *', async () => {
    await cleanupFingerprintRuns().catch(() => console.warn('[fingerprint] 历史清理失败'));
  });
}

export function stopFingerprintScheduler() {
  generation++;
  task?.destroy();
  retention?.destroy();
  task = retention = undefined;
}
