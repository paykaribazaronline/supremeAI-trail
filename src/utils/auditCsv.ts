import type { SystemAuditRecord } from '../types';

/**
 * বাংলা মন্তব্য: CSV সেল এস্কেপ ও স্প্রেডশিট ফর্মুলা-ইনজেকশন প্রশমন (OWASP CSV Injection)।
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '""';
  let str = String(value);
  if (/^[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function buildAuditCsvContent(records: ReadonlyArray<SystemAuditRecord>): string {
  const headers = [
    'ID',
    'Timestamp',
    'Actor',
    'Action',
    'Target Resource',
    'Event Details',
    'IP Origin',
  ];
  const rows = [
    headers.map(escapeCsvCell).join(','),
    ...records.map((r) =>
      [r.id, r.timestamp, r.actor, r.action, r.resource, r.details, r.ipAddress]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];
  return `\uFEFF${rows.join('\r\n')}`;
}

export function buildAuditCsvFilename(date: Date = new Date(), filtered = false): string {
  const iso = date.toISOString().slice(0, 10);
  return filtered
    ? `supremeai_audit_logs_filtered_${iso}.csv`
    : `supremeai_audit_logs_${iso}.csv`;
}
