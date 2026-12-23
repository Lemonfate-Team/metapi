import { eq } from 'drizzle-orm';

import { db, schema } from '../db/index.js';
import { upsertSetting } from '../db/upsertSetting.js';

/**
 * The update center deliberately has a very small persisted configuration.
 * Release discovery is always performed against the Lemonfate brand GitHub repository;
 * callers cannot configure an arbitrary URL or deployment backend.
 */
export type UpdateCenterChannel = 'stable' | 'development';

export type UpdateCenterConfig = {
  enabled: boolean;
  channel: UpdateCenterChannel;
  autoCheck: boolean;
};

/** Current configuration key. The legacy deployment key is read-only compatibility data. */
export const UPDATE_CENTER_CONFIG_SETTING_KEY = 'update_center_config_v2';
export const UPDATE_CENTER_CONFIG_V2_SETTING_KEY = UPDATE_CENTER_CONFIG_SETTING_KEY;
export const LEGACY_UPDATE_CENTER_CONFIG_SETTING_KEY = 'update_center_k3s_config_v1';

export function getDefaultUpdateCenterConfig(): UpdateCenterConfig {
  return {
    enabled: false,
    channel: 'stable',
    autoCheck: false,
  };
}

/** Brand builds always resolve to a disabled, read-only update center. */
export function normalizeUpdateCenterConfig(_input: unknown): UpdateCenterConfig {
  return {
    enabled: false,
    channel: 'stable',
    autoCheck: false,
  };
}

function migrateLegacyConfig(_input: unknown): UpdateCenterConfig {
  return getDefaultUpdateCenterConfig();
}

async function readSetting(key: string): Promise<unknown | null> {
  const row = await db.select().from(schema.settings).where(eq(schema.settings.key, key)).get();
  if (!row?.value) return null;
  try {
    const value: unknown = JSON.parse(row.value);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

export async function loadUpdateCenterConfig(): Promise<UpdateCenterConfig> {
  const current = await readSetting(UPDATE_CENTER_CONFIG_SETTING_KEY);
  if (current !== null) return normalizeUpdateCenterConfig(current);

  const legacy = await readSetting(LEGACY_UPDATE_CENTER_CONFIG_SETTING_KEY);
  if (legacy !== null) return migrateLegacyConfig(legacy);

  return getDefaultUpdateCenterConfig();
}

export async function saveUpdateCenterConfig(input: unknown): Promise<UpdateCenterConfig> {
  const next = normalizeUpdateCenterConfig(input);
  await upsertSetting(UPDATE_CENTER_CONFIG_SETTING_KEY, next);
  return next;
}
