/**
 * বাংলা মন্তব্য: নতুন প্রোব রেজাল্টগুলোকে বিদ্যমান প্রোভাইডার/ভল্ট সারির সাথে ID/key অনুযায়ী মার্জ করে।
 */
export function mergeProbeRows<T extends { id?: string; key?: string; name?: string }>(
  existing: T[] | null | undefined,
  incoming: T[] | null | undefined
): T[] {
  const base = Array.isArray(existing) ? existing : [];
  const next = Array.isArray(incoming) ? incoming : [];
  if (base.length === 0) return [...next];
  if (next.length === 0) return [...base];

  const keyOf = (row: T, idx: number): string =>
    String(row.id ?? row.key ?? row.name ?? `row_${idx}`);

  const map = new Map<string, T>();
  base.forEach((row, idx) => map.set(keyOf(row, idx), row));
  next.forEach((row, idx) => {
    const k = keyOf(row, idx);
    const prev = map.get(k);
    map.set(k, prev ? { ...prev, ...row } : row);
  });

  return Array.from(map.values());
}
