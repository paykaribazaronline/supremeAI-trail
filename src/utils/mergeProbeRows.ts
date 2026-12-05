/**
 * Merges paginated provider/vault probe rows by id, preferring fresher non-empty probe fields.
 */
export function mergeProbeRows<T extends { id: string }>(
  previous: T[] | undefined,
  incoming: T[] | undefined
): T[] {
  if (!previous?.length) return incoming ? [...incoming] : [];
  if (!incoming?.length) return [...previous];

  const byId = new Map<string, T>();
  for (const row of previous) {
    byId.set(row.id, row);
  }
  for (const row of incoming) {
    const existing = byId.get(row.id);
    if (!existing) {
      byId.set(row.id, row);
      continue;
    }
    const existingRec = existing as Record<string, unknown>;
    const incomingRec = row as Record<string, unknown>;
    const incomingChecked =
      Boolean(incomingRec.lastTestedAt) ||
      Boolean(incomingRec.lastProbedAt) ||
      (typeof incomingRec.avgLatencyMs === 'number' && incomingRec.avgLatencyMs > 0);
    const existingChecked =
      Boolean(existingRec.lastTestedAt) ||
      Boolean(existingRec.lastProbedAt) ||
      (typeof existingRec.avgLatencyMs === 'number' && existingRec.avgLatencyMs > 0);

    if (incomingChecked || !existingChecked) {
      byId.set(row.id, { ...existing, ...row });
    }
  }

  return Array.from(byId.values());
}
