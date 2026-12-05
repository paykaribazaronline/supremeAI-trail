/**
 * Formats a unix timestamp with millisecond precision for chat telemetry.
 */
export function formatChatTimestampWithMs(timestamp?: number | null): string {
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp) || timestamp <= 0) {
    return '';
  }
  const d = new Date(timestamp);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  const ms = String(d.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
}

export interface ResponseDeltaInfo {
  diffMs: number;
  label: string;
}

export function formatResponseDeltaMs(
  assistantTimestamp?: number | null,
  previousUserTimestamp?: number | null
): ResponseDeltaInfo | null {
  if (
    typeof assistantTimestamp !== 'number' ||
    typeof previousUserTimestamp !== 'number' ||
    !Number.isFinite(assistantTimestamp) ||
    !Number.isFinite(previousUserTimestamp)
  ) {
    return null;
  }
  const diffMs = Math.round(assistantTimestamp - previousUserTimestamp);
  if (diffMs < 0 || diffMs > 3_600_000) return null;
  const label = diffMs < 1000 ? `${diffMs}ms` : `${(diffMs / 1000).toFixed(2)}s`;
  return { diffMs, label };
}
