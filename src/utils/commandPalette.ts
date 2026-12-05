import { safeStorage } from './safeStorage';

export const OPEN_COMMAND_PALETTE_EVENT = 'supremeai:open-command-palette';
const RECENT_PALETTE_KEY = 'supremeai_recent_palette_ids_v1';

export type PaletteGroup = 'attention' | 'recent' | 'actions' | 'pages' | 'admin' | 'chats';

export interface PaletteItem {
  id: string;
  title: string;
  subtitle?: string;
  group: PaletteGroup;
  keywords?: string[];
  badge?: {
    text: string;
    tone: 'critical' | 'warning' | 'info';
  };
  run: () => void;
}

export interface RankedPaletteGroup {
  group: PaletteGroup;
  items: PaletteItem[];
}

export function openCommandPalette(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_COMMAND_PALETTE_EVENT));
  }
}

export function isPaletteShortcut(e: KeyboardEvent): boolean {
  return (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k';
}

export function loadRecentPaletteIds(): string[] {
  try {
    const raw = safeStorage.getItem(RECENT_PALETTE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string').slice(0, 8)
      : [];
  } catch {
    return [];
  }
}

export function rememberPaletteItem(id: string): void {
  const clean = String(id || '').trim();
  if (!clean) return;
  const current = loadRecentPaletteIds().filter((item) => item !== clean);
  current.unshift(clean);
  safeStorage.setItem(RECENT_PALETTE_KEY, JSON.stringify(current.slice(0, 8)));
}

const GROUP_ORDER: PaletteGroup[] = ['attention', 'recent', 'actions', 'pages', 'admin', 'chats'];

export function rankPaletteItems(
  items: ReadonlyArray<PaletteItem>,
  query: string,
  recentIds: ReadonlyArray<string> = []
): RankedPaletteGroup[] {
  const q = String(query || '').trim().toLowerCase();
  const recentSet = new Set(recentIds);
  const buckets = new Map<PaletteGroup, Array<{ item: PaletteItem; score: number }>>();

  for (const item of items) {
    const haystack = [item.title, item.subtitle || '', ...(item.keywords || [])]
      .join(' ')
      .toLowerCase();

    if (q) {
      if (!haystack.includes(q)) continue;
      const score = item.title.toLowerCase().startsWith(q)
        ? 100
        : item.title.toLowerCase().includes(q)
          ? 70
          : 40;
      const list = buckets.get(item.group) ?? [];
      list.push({ item, score });
      buckets.set(item.group, list);
    } else {
      const targetGroup: PaletteGroup =
        item.group !== 'attention' && recentSet.has(item.id) ? 'recent' : item.group;
      const list = buckets.get(targetGroup) ?? [];
      const recentRank = recentIds.indexOf(item.id);
      list.push({ item, score: recentRank >= 0 ? 100 - recentRank : 10 });
      buckets.set(targetGroup, list);
    }
  }

  return GROUP_ORDER.map((group) => ({
    group,
    items: (buckets.get(group) ?? []).sort((a, b) => b.score - a.score).map((x) => x.item),
  })).filter((g) => g.items.length > 0);
}

export function flattenGroups(groups: ReadonlyArray<RankedPaletteGroup>): PaletteItem[] {
  return groups.flatMap((g) => g.items);
}
