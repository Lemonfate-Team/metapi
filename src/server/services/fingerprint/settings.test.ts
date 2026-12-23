import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FINGERPRINT_DEFAULTS } from '../../../shared/fingerprint.js';

let database: typeof import('../../db/index.js');
let settingsSvc: typeof import('./settings.js');
let dir: string;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'metapi-fp-settings-'));
  vi.stubEnv('DATA_DIR', dir);
  vi.stubEnv('DB_TYPE', 'sqlite');
  vi.stubEnv('DB_URL', '');
  await import('../../db/migrate.js');
  database = await import('../../db/index.js');
  settingsSvc = await import('./settings.js');
}, 30_000);

afterAll(async () => {
  await database?.closeDbConnections();
  vi.unstubAllEnvs();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

beforeEach(async () => {
  await database.db.delete(database.schema.settings).run();
});

describe('fingerprint settings service', () => {
  it('returns compatible defaults when no settings exist', async () => {
    const result = await settingsSvc.getFingerprintSettings();
    expect(result).toEqual({ ...FINGERPRINT_DEFAULTS, updatedAt: null });
    expect(result.scheduleEnabled).toBe(false);
    expect(result.enabled).toBe(true);
  });

  it('migrates legacy fingerprint_schedule to canonical fingerprint_settings once', async () => {
    await database.db.insert(database.schema.settings).values({
      key: settingsSvc.LEGACY_FINGERPRINT_SCHEDULE_KEY,
      value: JSON.stringify({ enabled: true, cron: '30 4 * * *' }),
    }).run();

    const migrated = await settingsSvc.getFingerprintSettings();
    expect(migrated).toMatchObject({
      enabled: true,
      scheduleEnabled: true,
      cron: '30 4 * * *',
      sampleCount: 3,
      timeoutMs: 120000,
      confidenceThreshold: 0.9,
      alertStreak: 2,
      retentionDays: 90,
    });
    expect(migrated.updatedAt).toBeTruthy();

    const persisted = await database.db.select().from(database.schema.settings)
      .where(eq(database.schema.settings.key, settingsSvc.FINGERPRINT_SETTINGS_KEY)).get();
    expect(persisted).toBeDefined();
    expect(JSON.parse(persisted!.value!)).toMatchObject({ scheduleEnabled: true, cron: '30 4 * * *' });
  });

  it('fails closed on malformed legacy schedule or malformed stored settings', async () => {
    await database.db.insert(database.schema.settings).values({
      key: settingsSvc.LEGACY_FINGERPRINT_SCHEDULE_KEY,
      value: '{bad-json',
    }).run();
    expect((await settingsSvc.getFingerprintSettings()).scheduleEnabled).toBe(false);

    await database.db.delete(database.schema.settings).run();
    await database.db.insert(database.schema.settings).values({
      key: settingsSvc.FINGERPRINT_SETTINGS_KEY,
      value: JSON.stringify({ enabled: true, scheduleEnabled: true, cron: '0 */0 * * *', sampleCount: 99 }),
    }).run();
    const safe = await settingsSvc.getFingerprintSettings();
    expect(safe.scheduleEnabled).toBe(false);
    expect(safe.cron).toBe(FINGERPRINT_DEFAULTS.cron);
    expect(safe.sampleCount).toBe(FINGERPRINT_DEFAULTS.sampleCount);
  });

  it('validates ranges and 5-field cron on update without writing legacy key', async () => {
    for (const patch of [
      { cron: 'not-a-cron' },
      { cron: '0 0 3 * * *' },
      { cron: '0 */0 * * *' },
      { sampleCount: 0 },
      { sampleCount: 4 },
      { sampleCount: 2.5 },
      { timeoutMs: 4999 },
      { timeoutMs: 600001 },
      { confidenceThreshold: 0.49 },
      { confidenceThreshold: 1.01 },
      { alertStreak: 0 },
      { alertStreak: 11 },
      { retentionDays: 0 },
      { retentionDays: 366 },
    ]) {
      await expect(settingsSvc.updateFingerprintSettings({
        ...FINGERPRINT_DEFAULTS,
        ...patch,
      })).rejects.toThrow();
    }

    const saved = await settingsSvc.updateFingerprintSettings({
      enabled: true,
      scheduleEnabled: true,
      cron: '15 2 * * 1-5',
      sampleCount: 2,
      timeoutMs: 45000,
      confidenceThreshold: 0.85,
      alertStreak: 3,
      retentionDays: 30,
    });
    expect(saved).toMatchObject({
      enabled: true,
      scheduleEnabled: true,
      cron: '15 2 * * 1-5',
      sampleCount: 2,
      timeoutMs: 45000,
      confidenceThreshold: 0.85,
      alertStreak: 3,
      retentionDays: 30,
    });

    const legacy = await database.db.select().from(database.schema.settings)
      .where(eq(database.schema.settings.key, settingsSvc.LEGACY_FINGERPRINT_SCHEDULE_KEY)).get();
    expect(legacy).toBeUndefined();
  });

  it('resolves effective settings with inheritance, overrides, clearing, and eligibility flags', () => {
    const global = {
      enabled: true,
      scheduleEnabled: true,
      cron: '0 3 * * *',
      sampleCount: 3,
      timeoutMs: 120000,
      confidenceThreshold: 0.9,
      alertStreak: 2,
      retentionDays: 90,
      apiProtocol: 'auto' as const,
      reasoningEffort: 'high',
      serviceTier: 'fast' as const,
      stream: false,
      parallel: false,
      relaxedMode: false,
      updatedAt: null,
    };

    const overridden = settingsSvc.resolveEffectiveSettings(global, {
      id: 1,
      enabled: true,
      scheduled: true,
      sampleCountOverride: 2,
      timeoutMsOverride: 30000,
      confidenceThresholdOverride: 0.8,
      alertStreakOverride: 4,
      apiProtocolOverride: 'gemini',
      reasoningEffortOverride: '',
      serviceTierOverride: 'flex',
      streamOverride: true,
      parallelOverride: true,
      relaxedModeOverride: true,
    });
    expect(overridden).toMatchObject({
      canRunManual: true,
      canRunScheduled: true,
      calibratedConfidenceEligible: false,
      sampleCount: { value: 2, source: 'target', globalValue: 3, targetValue: 2 },
      timeoutMs: { value: 30000, source: 'target', globalValue: 120000, targetValue: 30000 },
      confidenceThreshold: { value: 0.8, source: 'target', globalValue: 0.9, targetValue: 0.8 },
      alertStreak: { value: 4, source: 'target', globalValue: 2, targetValue: 4 },
      apiProtocol: { value: 'gemini', source: 'target', globalValue: 'auto', targetValue: 'gemini' },
      reasoningEffort: { value: '', source: 'target', globalValue: 'high', targetValue: '' },
      serviceTier: { value: 'flex', source: 'target', globalValue: 'fast', targetValue: 'flex' },
      stream: { value: true, source: 'target', globalValue: false, targetValue: true },
      parallel: { value: true, source: 'target', globalValue: false, targetValue: true },
      relaxedMode: { value: true, source: 'target', globalValue: false, targetValue: true },
    });

    const inherited = settingsSvc.resolveEffectiveSettings(global, {
      id: 2,
      enabled: true,
      scheduled: false,
      sampleCountOverride: null,
      timeoutMsOverride: null,
      confidenceThresholdOverride: null,
      alertStreakOverride: null,
      apiProtocolOverride: null,
      reasoningEffortOverride: null,
      serviceTierOverride: null,
      streamOverride: null,
      parallelOverride: null,
      relaxedModeOverride: null,
    });
    expect(inherited).toMatchObject({
      canRunManual: true,
      canRunScheduled: false,
      calibratedConfidenceEligible: true,
      sampleCount: { value: 3, source: 'global', globalValue: 3, targetValue: null },
      timeoutMs: { value: 120000, source: 'global', globalValue: 120000, targetValue: null },
      confidenceThreshold: { value: 0.9, source: 'global', globalValue: 0.9, targetValue: null },
      alertStreak: { value: 2, source: 'global', globalValue: 2, targetValue: null },
      apiProtocol: { value: 'auto', source: 'global', globalValue: 'auto', targetValue: null },
      reasoningEffort: { value: 'high', source: 'global', globalValue: 'high', targetValue: null },
      serviceTier: { value: 'fast', source: 'global', globalValue: 'fast', targetValue: null },
      stream: { value: false, source: 'global', globalValue: false, targetValue: null },
      parallel: { value: false, source: 'global', globalValue: false, targetValue: null },
      relaxedMode: { value: false, source: 'global', globalValue: false, targetValue: null },
    });

    const disabledTarget = settingsSvc.resolveEffectiveSettings(global, {
      id: 3,
      enabled: false,
      scheduled: true,
      sampleCountOverride: null,
      timeoutMsOverride: null,
      confidenceThresholdOverride: null,
      alertStreakOverride: null,
      apiProtocolOverride: null,
      reasoningEffortOverride: null,
      serviceTierOverride: null,
      streamOverride: null,
      parallelOverride: null,
      relaxedModeOverride: null,
    });
    expect(disabledTarget.canRunManual).toBe(false);
    expect(disabledTarget.canRunScheduled).toBe(false);

    const globalOff = settingsSvc.resolveEffectiveSettings({ ...global, enabled: false }, {
      id: 4,
      enabled: true,
      scheduled: true,
      sampleCountOverride: null,
      timeoutMsOverride: null,
      confidenceThresholdOverride: null,
      alertStreakOverride: null,
      apiProtocolOverride: null,
      reasoningEffortOverride: null,
      serviceTierOverride: null,
      streamOverride: null,
      parallelOverride: null,
      relaxedModeOverride: null,
    });
    expect(globalOff.canRunManual).toBe(true);
    expect(globalOff.canRunScheduled).toBe(false);
  });

  it('validates Gemini protocol combinations and reasoning effort format', async () => {
    await expect(settingsSvc.updateFingerprintSettings({
      ...FINGERPRINT_DEFAULTS,
      apiProtocol: 'gemini',
      serviceTier: 'ultrafast',
    })).rejects.toThrow(/ultrafast/);
    await expect(settingsSvc.updateFingerprintSettings({
      ...FINGERPRINT_DEFAULTS,
      apiProtocol: 'gemini',
      reasoningEffort: 'extreme',
    })).rejects.toThrow(/Gemini/);
    await expect(settingsSvc.updateFingerprintSettings({
      ...FINGERPRINT_DEFAULTS,
      reasoningEffort: 'has space',
    })).rejects.toThrow(/空白/);
    await expect(settingsSvc.updateFingerprintSettings({
      ...FINGERPRINT_DEFAULTS,
      reasoningEffort: 'x'.repeat(33),
    })).rejects.toThrow(/32/);

    const validGemini = await settingsSvc.updateFingerprintSettings({
      ...FINGERPRINT_DEFAULTS,
      apiProtocol: 'gemini',
      reasoningEffort: '2048',
      serviceTier: 'fast',
      stream: true,
      parallel: true,
      relaxedMode: true,
    });
    expect(validGemini).toMatchObject({
      apiProtocol: 'gemini',
      reasoningEffort: '2048',
      serviceTier: 'fast',
      stream: true,
      parallel: true,
      relaxedMode: true,
    });
  });
});
