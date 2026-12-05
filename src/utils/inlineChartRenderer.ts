export interface InlineChartPoint {
  label: string;
  value: number;
  color?: string;
}

export interface InlineChartSpec {
  type: 'bar' | 'line' | 'pie';
  title: string;
  unit?: string;
  points: InlineChartPoint[];
}

const CHART_BLOCK_RE = /```(?:chart|chart-json|supreme-chart)\s*\n([\s\S]*?)```/gi;
const MERMAID_BLOCK_RE = /```mermaid\s*\n([\s\S]*?)```/gi;

export function extractInlineChartsFromMarkdown(markdown: string): InlineChartSpec[] {
  const input = String(markdown || '');
  if (!input) return [];

  const charts: InlineChartSpec[] = [];
  let match: RegExpExecArray | null;
  CHART_BLOCK_RE.lastIndex = 0;

  while ((match = CHART_BLOCK_RE.exec(input)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim()) as {
        type?: string;
        title?: string;
        unit?: string;
        points?: Array<{ label?: unknown; value?: unknown; color?: unknown }>;
        data?: Array<{ label?: unknown; name?: unknown; value?: unknown; color?: unknown }>;
      };
      const rawPoints = Array.isArray(parsed.points)
        ? parsed.points
        : Array.isArray(parsed.data)
          ? parsed.data
          : [];
      const points: InlineChartPoint[] = rawPoints
        .map((pt) => ({
          label: String(pt.label ?? (pt as { name?: unknown }).name ?? '').trim(),
          value: Number(pt.value),
          ...(typeof pt.color === 'string' ? { color: pt.color } : {}),
        }))
        .filter((pt) => pt.label && Number.isFinite(pt.value));

      if (points.length === 0) continue;
      const rawType = String(parsed.type || 'bar').toLowerCase();
      const type: InlineChartSpec['type'] =
        rawType === 'line' || rawType === 'pie' ? rawType : 'bar';
      charts.push({
        type,
        title: String(parsed.title || 'Data Chart').trim(),
        unit: typeof parsed.unit === 'string' ? parsed.unit : undefined,
        points,
      });
    } catch {
      // Ignore invalid chart JSON blocks
    }
  }
  return charts;
}

export function extractMermaidBlocksFromMarkdown(markdown: string): string[] {
  const input = String(markdown || '');
  if (!input) return [];

  const blocks: string[] = [];
  let match: RegExpExecArray | null;
  MERMAID_BLOCK_RE.lastIndex = 0;
  while ((match = MERMAID_BLOCK_RE.exec(input)) !== null) {
    const src = match[1].trim();
    if (src) blocks.push(src);
  }
  return blocks;
}
