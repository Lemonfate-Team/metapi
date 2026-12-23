export const FINGERPRINT_API_PROTOCOLS = Object.freeze([
  'auto',
  'chat_completions',
  'responses',
  'messages',
  'gemini',
]);

export const FINGERPRINT_SERVICE_TIERS = Object.freeze([
  'default',
  'flex',
  'fast',
  'ultrafast',
]);

export const FINGERPRINT_REASONING_EFFORT_PRESETS = Object.freeze([
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
]);

export const FINGERPRINT_DEFAULTS = Object.freeze({
  enabled: true,
  scheduleEnabled: false,
  cron: '0 3 * * *',
  sampleCount: 3,
  timeoutMs: 120000,
  confidenceThreshold: 0.9,
  alertStreak: 2,
  retentionDays: 90,
  apiProtocol: 'auto',
  reasoningEffort: '',
  serviceTier: 'default',
  stream: false,
  parallel: false,
  relaxedMode: false,
});

export const FINGERPRINT_LIMITS = Object.freeze({
  sampleCount: Object.freeze({ min: 1, max: 3 }),
  timeoutMs: Object.freeze({ min: 5000, max: 600000 }),
  confidenceThreshold: Object.freeze({ min: 0.5, max: 1 }),
  alertStreak: Object.freeze({ min: 1, max: 10 }),
  retentionDays: Object.freeze({ min: 1, max: 365 }),
  noteMaxLength: 500,
  cronMaxLength: 100,
  reasoningEffortMaxLength: 32,
});

export function matchExpected(model, models, override = null) {
  if (override !== null) return models.find(row => row.id === override)?.id ?? null;
  const normalize = (name) => name.trim().toLowerCase();
  const leaf = (name) => normalize(name.split('/').pop() || '');
  const full = normalize(model);
  if (!full || !leaf(full)) return null;
  for (const matches of [
    (row) => normalize(row.id) === full,
    (row) => normalize(row.displayName) === full,
    (row) => leaf(row.id) === leaf(full) || leaf(row.displayName) === leaf(full),
  ]) {
    const rows = models.filter(matches);
    if (rows.length) return rows.length === 1 ? rows[0].id : null;
  }
  return null;
}
