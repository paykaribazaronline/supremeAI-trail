export interface InlineChartPoint {
  label: string;
  value: number;
  color?: string;
}

export interface InlineChartSpec {
  id: string;
  title: string;
  type: 'bar' | 'pie' | 'line';
  unit?: string;
  points: InlineChartPoint[];
}

export interface ExtractedMermaidBlock {
  id: string;
  code: string;
}

const DEFAULT_COLORS = ['#06b6d4', '#3b82f6', '#8b5cf6', '#10b981', '#f59e0b', '#ec4899'];

export function extractInlineChartsFromMarkdown(markdown: string): InlineChartSpec[] {
  const text = String(markdown || '');
  if (!text) return [];

  const charts: InlineChartSpec[] = [];
  const blockRe = /```(?:chart|json-chart|chartjs)\s*\n([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = blockRe.exec(text)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim()) as {
        title?: string;
        type?: string;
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
        .map((pt, i) => ({
          label: String(('label' in pt ? pt.label : (pt as { name?: unknown }).name) ?? `Item ${i + 1}`),
          value: Number(pt.value),
          color: typeof pt.color === 'string' ? pt.color : DEFAULT_COLORS[i % DEFAULT_COLORS.length],
        }))
        .filter((pt) => Number.isFinite(pt.value));

      if (points.length > 0) {
        const rawType = String(parsed.type || 'bar').toLowerCase();
        const type: InlineChartSpec['type'] =
          rawType === 'pie' || rawType === 'donut'
            ? 'pie'
            : rawType === 'line'
              ? 'line'
              : 'bar';
        charts.push({
          id: `chart_${idx++}`,
          title: String(parsed.title || 'Chart'),
          type,
          unit: typeof parsed.unit === 'string' ? parsed.unit : undefined,
          points,
        });
      }
    } catch {
      // Ignore malformed chart blocks
    }
  }
  return charts;
}

export function extractMermaidBlocksFromMarkdown(markdown: string): string[] {
  const text = String(markdown || '');
  if (!text) return [];
  const blocks: string[] = [];
  const re = /```mermaid\s*\n([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    const code = match[1].trim();
    if (code) {
      blocks.push(code);
    }
  }
  return blocks;
}
