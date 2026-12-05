export interface PayloadMetricSpec {
  label: string;
  path: string;
  unit?: string;
}

export interface PayloadMetricValue {
  label: string;
  value: string | number;
  unit?: string;
}

export interface PayloadSummaryOptions {
  collectionKeys?: ReadonlyArray<string>;
  metrics?: ReadonlyArray<PayloadMetricSpec>;
}

export interface PayloadSummary {
  kind: 'empty' | 'array' | 'object' | 'primitive' | 'unknown';
  records: number | null;
  topKeys: string[];
  keyCount: number;
  metrics: PayloadMetricValue[];
  bytes: number;
  keys?: string[];
}

function measureBytes(payload: unknown): number {
  try {
    return JSON.stringify(payload).length;
  } catch {
    return 0;
  }
}

function readPath(obj: Record<string, unknown>, path: string): unknown {
  const parts = String(path || '').split('.').filter(Boolean);
  let cur: unknown = obj;
  for (const part of parts) {
    if (cur && typeof cur === 'object' && part in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return cur;
}

/**
 * বাংলা মন্তব্য: ফেডারেশন স্ন্যাপশট পে-লোডের আকার ও রেকর্ড সংখ্যা নিরাপদে হিসাব করে।
 */
export function summarizePayload(
  payload: unknown,
  options?: PayloadSummaryOptions
): PayloadSummary {
  if (payload === null || payload === undefined) {
    return { kind: 'empty', records: 0, topKeys: [], keyCount: 0, metrics: [], bytes: 0 };
  }

  const bytes = measureBytes(payload);

  if (Array.isArray(payload)) {
    return {
      kind: 'array',
      records: payload.length,
      topKeys: [],
      keyCount: 0,
      metrics: [],
      bytes,
    };
  }

  if (typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const allKeys = Object.keys(obj);
    const topKeys = allKeys.slice(0, 12);
    const candidateKeys = [
      ...(options?.collectionKeys ?? []),
      'items',
      'records',
      'data',
      'services',
      'models',
      'alerts',
      'incidents',
      'users',
      'sessions',
      'runs',
      'pulls',
    ];
    let records: number | null = null;
    for (const key of candidateKeys) {
      if (Array.isArray(obj[key])) {
        records = (obj[key] as unknown[]).length;
        break;
      }
    }
    if (records === null && allKeys.length > 0) {
      records = 1;
    }

    const metrics: PayloadMetricValue[] = [];
    for (const spec of options?.metrics ?? []) {
      const val = readPath(obj, spec.path);
      if (typeof val === 'number' || typeof val === 'string') {
        metrics.push({
          label: spec.label,
          value: val,
          ...(spec.unit ? { unit: spec.unit } : {}),
        });
      }
    }

    return {
      kind: 'object',
      records,
      topKeys,
      keyCount: allKeys.length,
      metrics,
      bytes,
      keys: topKeys,
    };
  }

  return {
    kind: 'primitive',
    records: 1,
    topKeys: [],
    keyCount: 0,
    metrics: [],
    bytes,
  };
}
