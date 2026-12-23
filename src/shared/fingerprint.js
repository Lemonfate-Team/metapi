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
