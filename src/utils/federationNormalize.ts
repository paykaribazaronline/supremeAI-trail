export interface PayloadMetric {
  label: string;
  value: string | number;
  unit?: string;
}

export interface PayloadSummary {
  kind: 'array' | 'object' | 'primitive' | 'empty' | 'unknown';
  records: number | null;
  topKeys: string[];
  keyCount: number;
  metrics: PayloadMetric[];
  bytes: number;
}

export interface SummarizePayloadOptions {
  collectionKeys?: readonly string[];
  metrics?: ReadonlyArray<{
    label: string;
    path?: string;
    key?: string;
    unit?: string;
    extract?: (data: unknown) => string | number | null | undefined;
  }>;
}

function readPath(obj: unknown, dottedPath: string): unknown {
  if (!obj || typeof obj !== 'object') return undefined;
  let cur: unknown = obj;
  for (const seg of dottedPath.split('.')) {
    if (!cur || typeof cur !== 'object' || !(seg in (cur as Record<string, unknown>))) {
      return undefined;
    }
    cur = (cur as Record<string, unknown>)[seg];
  }
  return cur;
}

export function summarizePayload(
  data: unknown,
  options: SummarizePayloadOptions = {}
): PayloadSummary {
  if (data === null || data === undefined) {
    return { kind: 'empty', records: null, topKeys: [], keyCount: 0, metrics: [], bytes: 0 };
  }

  let bytes: number;
  try {
    bytes = JSON.stringify(data).length;
  } catch {
    bytes = 0;
  }

  if (Array.isArray(data)) {
    return {
      kind: 'array',
      records: data.length,
      topKeys: [],
      keyCount: data.length,
      metrics: [],
      bytes,
    };
  }

  if (typeof data === 'object') {
    const record = data as Record<string, unknown>;
    const keys = Object.keys(record);
    let records: number | null = null;
    const candidateKeys = [
      ...(options.collectionKeys || []),
      'items',
      'records',
      'rows',
      'data',
      'results',
      'list',
    ];
    for (const k of candidateKeys) {
      const v = record[k];
      if (Array.isArray(v)) {
        records = v.length;
        break;
      }
    }

    const metrics: PayloadMetric[] = [];
    if (Array.isArray(options.metrics)) {
      for (const spec of options.metrics) {
        const val = spec.extract
          ? spec.extract(data)
          : readPath(data, spec.path || spec.key || '');
        if (typeof val === 'string' || typeof val === 'number') {
          metrics.push({ label: spec.label, value: val, ...(spec.unit ? { unit: spec.unit } : {}) });
        }
      }
    }

    return {
      kind: 'object',
      records,
      topKeys: keys.slice(0, 12),
      keyCount: keys.length,
      metrics,
      bytes,
    };
  }

  return {
    kind: 'primitive',
    records: null,
    topKeys: [],
    keyCount: 0,
    metrics: [],
    bytes,
  };
}
