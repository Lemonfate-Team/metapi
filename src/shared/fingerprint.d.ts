export type FingerprintModel = { id: string; displayName: string };
export function matchExpected(model: string, models: FingerprintModel[], override?: string | null): string | null;

export type FingerprintApiProtocol = 'auto' | 'chat_completions' | 'responses' | 'messages' | 'gemini';
export type FingerprintServiceTier = 'default' | 'flex' | 'fast' | 'ultrafast';

export const FINGERPRINT_API_PROTOCOLS: readonly FingerprintApiProtocol[];
export const FINGERPRINT_SERVICE_TIERS: readonly FingerprintServiceTier[];
export const FINGERPRINT_REASONING_EFFORT_PRESETS: readonly string[];

export const FINGERPRINT_DEFAULTS: Readonly<{
  enabled: true;
  scheduleEnabled: false;
  cron: '0 3 * * *';
  sampleCount: 3;
  timeoutMs: 120000;
  confidenceThreshold: 0.9;
  alertStreak: 2;
  retentionDays: 90;
  apiProtocol: 'auto';
  reasoningEffort: '';
  serviceTier: 'default';
  stream: false;
  parallel: false;
  relaxedMode: false;
}>;

export const FINGERPRINT_LIMITS: Readonly<{
  sampleCount: Readonly<{ min: 1; max: 3 }>;
  timeoutMs: Readonly<{ min: 5000; max: 600000 }>;
  confidenceThreshold: Readonly<{ min: 0.5; max: 1 }>;
  alertStreak: Readonly<{ min: 1; max: 10 }>;
  retentionDays: Readonly<{ min: 1; max: 365 }>;
  noteMaxLength: 500;
  cronMaxLength: 100;
  reasoningEffortMaxLength: 32;
}>;

export type FingerprintCatalogue = { version: string; models: FingerprintModel[] };
export type FingerprintCatalogueState = 'unloaded' | 'ready' | 'refreshing' | 'error';
export type FingerprintCatalogueStatus = {
  status: FingerprintCatalogueState;
  version: string | null;
  modelCount: number;
  cached: boolean;
  lastLoadedAt: string | null;
  lastRefreshRequestedAt: string | null;
  lastError: string | null;
};
export type FingerprintCatalogueRefreshResult = {
  outcome: 'loaded' | 'refresh_requested_cached' | 'failed';
  message: string;
  previousVersion: string | null;
  status: FingerprintCatalogueStatus;
  catalogue: FingerprintCatalogue | null;
};

export type FingerprintGlobalSettings = {
  enabled: boolean;
  scheduleEnabled: boolean;
  cron: string;
  sampleCount: number;
  timeoutMs: number;
  confidenceThreshold: number;
  alertStreak: number;
  retentionDays: number;
  apiProtocol: FingerprintApiProtocol;
  reasoningEffort: string;
  serviceTier: FingerprintServiceTier;
  stream: boolean;
  parallel: boolean;
  relaxedMode: boolean;
  updatedAt: string | null;
};
export type FingerprintGlobalSettingsInput = Omit<
  FingerprintGlobalSettings,
  'updatedAt' | 'apiProtocol' | 'reasoningEffort' | 'serviceTier' | 'stream' | 'parallel' | 'relaxedMode'
> & Partial<Pick<
  FingerprintGlobalSettings,
  'apiProtocol' | 'reasoningEffort' | 'serviceTier' | 'stream' | 'parallel' | 'relaxedMode'
>>;
export type FingerprintSettingsResponse = {
  settings: FingerprintGlobalSettings;
  timeZone: string;
  catalogue: FingerprintCatalogueStatus;
};

export type FingerprintSchedule = { enabled: boolean; cron: string; timeZone: string };
export type FingerprintOption = {
  channelId: number;
  siteId: number;
  siteName: string;
  accountId: number;
  unitId: number | null;
  requestedModel: string;
  actualModel: string;
};

export type FingerprintSettingSource = 'global' | 'target';
export type FingerprintEffectiveSetting<T> = {
  value: T;
  source: FingerprintSettingSource;
  globalValue: T;
  targetValue: T | null;
};
export type FingerprintEffectiveSettings = {
  targetId: number;
  globalEnabled: boolean;
  scheduleEnabled: boolean;
  targetEnabled: boolean;
  scheduled: boolean;
  canRunManual: boolean;
  canRunScheduled: boolean;
  sampleCount: FingerprintEffectiveSetting<number>;
  timeoutMs: FingerprintEffectiveSetting<number>;
  confidenceThreshold: FingerprintEffectiveSetting<number>;
  alertStreak: FingerprintEffectiveSetting<number>;
  apiProtocol: FingerprintEffectiveSetting<FingerprintApiProtocol>;
  reasoningEffort: FingerprintEffectiveSetting<string>;
  serviceTier: FingerprintEffectiveSetting<FingerprintServiceTier>;
  stream: FingerprintEffectiveSetting<boolean>;
  parallel: FingerprintEffectiveSetting<boolean>;
  relaxedMode: FingerprintEffectiveSetting<boolean>;
  calibratedConfidenceEligible: boolean;
};

export type FingerprintTargetOverrides = {
  sampleCountOverride: number | null;
  timeoutMsOverride: number | null;
  confidenceThresholdOverride: number | null;
  alertStreakOverride: number | null;
  apiProtocolOverride: FingerprintApiProtocol | null;
  reasoningEffortOverride: string | null;
  serviceTierOverride: FingerprintServiceTier | null;
  streamOverride: boolean | null;
  parallelOverride: boolean | null;
  relaxedModeOverride: boolean | null;
};
export type FingerprintTargetSettings = FingerprintTargetOverrides & {
  expectedOverride: string | null;
  scheduled: boolean;
  enabled: boolean;
  note: string | null;
};
export type FingerprintSettings = {
  expectedOverride: string | null;
  scheduled: boolean;
} & Partial<FingerprintTargetSettings>;
export type FingerprintSelection = Pick<FingerprintOption, 'channelId' | 'requestedModel' | 'actualModel'>;
export type FingerprintTargetCreateInput = FingerprintSelection & Partial<FingerprintTargetSettings>;
export type FingerprintTargetUpdateInput = Partial<FingerprintTargetSettings>;

export type FingerprintTarget = FingerprintOption & FingerprintTargetSettings & {
  id: number;
  effectiveSettings: FingerprintEffectiveSettings;
  latestRun: FingerprintRun | null;
};
export type FingerprintSample = {
  status: 'complete' | 'truncated' | 'invalid' | 'failed';
  expected: number;
  count: number;
  latencyMs: number;
  reason?: string;
};
export type FingerprintAlertState =
  | 'suspected'
  | 'suppressed'
  | 'recovered'
  | 'failed'
  | 'sent'
  | 'unconfigured'
  | 'throttled';
export type FingerprintRun = {
  id: number;
  targetId: number;
  channelId: number;
  siteId: number;
  accountId: number | null;
  unitId: number | null;
  actualModel: string;
  expectedModel: string | null;
  trigger: 'manual' | 'scheduled';
  status: 'running' | 'interrupted' | 'failed' | 'partial' | 'inconclusive' | 'unconfirmed' | 'match' | 'suspected';
  referenceVersion: string | null;
  samples: FingerprintSample[];
  candidates: { model: string; probability: number | null }[];
  confidence: number | null;
  reason: string | null;
  streak: number;
  alert: FingerprintAlertState | null;
  createdAt: string;
  finishedAt: string | null;
};
