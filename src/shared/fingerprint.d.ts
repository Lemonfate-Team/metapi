export type FingerprintModel = { id: string; displayName: string };
export function matchExpected(model: string, models: FingerprintModel[], override?: string | null): string | null;
export type FingerprintCatalogue = { version: string; models: FingerprintModel[] };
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
export type FingerprintSettings = { expectedOverride: string | null; scheduled: boolean };
export type FingerprintSelection = Pick<FingerprintOption, 'channelId' | 'requestedModel' | 'actualModel'>;
export type FingerprintTarget = FingerprintOption & FingerprintSettings & {
  id: number;
  latestRun: FingerprintRun | null;
};
export type FingerprintSample = {
  status: 'complete' | 'truncated' | 'invalid' | 'failed';
  expected: number;
  count: number;
  latencyMs: number;
  reason?: string;
};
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
  alert: 'sent' | 'suppressed' | 'failed' | 'unconfigured' | 'recovered' | 'throttled' | null;
  createdAt: string;
  finishedAt: string | null;
};
