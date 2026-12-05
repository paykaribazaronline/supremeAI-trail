/**
 * বাংলা মন্তব্য: চ্যাট মেসেজের মিলিসেকেন্ডসহ টাইমস্ট্যাম্প ও রেসপন্স ডেল্টা ফরম্যাট করে।
 */
export function formatChatTimestampWithMs(timestamp: number): string {
  const safeTs = Number.isFinite(timestamp) && timestamp > 0 ? timestamp : Date.now();
  const d = new Date(safeTs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  const ms = String(d.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
}

export function formatResponseDeltaMs(
  assistantTimestamp: number,
  previousUserTimestamp?: number | null
): string | null {
  if (
    !Number.isFinite(assistantTimestamp) ||
    typeof previousUserTimestamp !== 'number' ||
    !Number.isFinite(previousUserTimestamp)
  ) {
    return null;
  }
  const delta = assistantTimestamp - previousUserTimestamp;
  if (delta < 0 || delta > 3_600_000) return null;
  if (delta < 1_000) return `${Math.round(delta)}ms`;
  const secs = delta / 1_000;
  if (secs < 60) return `${secs.toFixed(1)}s`;
  const mins = Math.floor(secs / 60);
  const rem = Math.round(secs % 60);
  return `${mins}m ${rem}s`;
}
