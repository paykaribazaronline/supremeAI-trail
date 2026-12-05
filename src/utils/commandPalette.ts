import { safeStorage } from './safeStorage';

export const OPEN_COMMAND_PALETTE_EVENT = 'supremeai:open-command-palette';
const RECENT_PALETTE_STORAGE_KEY = 'supremeai_command_palette_recent_v1';
const MAX_RECENT_ITEMS = 8;

export type PaletteGroup = 'attention' | 'recent' | 'actions' | 'pages' | 'admin' | 'chats';

export interface PaletteItem {
  id: string;
  title: string;
  subtitle?: string;
  keywords?: string[];
  group: PaletteGroup;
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
  const key = (e.key || '').toLowerCase();
  return (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && key === 'k';
}

export function loadRecentPaletteIds(): string[] {
  try {
    const raw = safeStorage.getItem(RECENT_PALETTE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string').slice(0, MAX_RECENT_ITEMS)
      : [];
  } catch {
    return [];
  }
}

export function rememberPaletteItem(id: string): void {
  const existing = loadRecentPaletteIds().filter((x) => x !== id);
  const next = [id, ...existing].slice(0, MAX_RECENT_ITEMS);
  safeStorage.setItem(RECENT_PALETTE_STORAGE_KEY, JSON.stringify(next));
}

function scoreItem(item: PaletteItem, query: string): number {
  if (!query) return 1;
  const title = item.title.toLowerCase();
  const subtitle = (item.subtitle || '').toLowerCase();
  const keywords = (item.keywords || []).join(' ').toLowerCase();
  if (title === query) return 100;
  if (title.startsWith(query)) return 80;
  if (title.includes(query)) return 60;
  if (subtitle.includes(query)) return 40;
  if (keywords.includes(query)) return 30;
  const tokens = query.split(/\s+/).filter(Boolean);
  const hay = `${title} ${subtitle} ${keywords}`;
  if (tokens.length > 1 && tokens.every((tok) => hay.includes(tok))) return 25;
  return 0;
}

const GROUP_ORDER: PaletteGroup[] = ['attention', 'recent', 'actions', 'pages', 'admin', 'chats'];

export function rankPaletteItems(
  items: PaletteItem[],
  rawQuery: string,
  recentIds: string[] = []
): RankedPaletteGroup[] {
  const query = String(rawQuery || '').trim().toLowerCase();
  const buckets = new Map<PaletteGroup, Array<{ item: PaletteItem; score: number }>>();

  if (!query && recentIds.length > 0) {
    const byId = new Map(items.map((item) => [item.id, item]));
    const recentItems: Array<{ item: PaletteItem; score: number }> = [];
    for (const id of recentIds) {
      const found = byId.get(id);
      if (found && found.group !== 'attention') {
        recentItems.push({ item: found, score: 100 });
      }
    }
    if (recentItems.length > 0) {
      buckets.set('recent', recentItems);
    }
  }

  for (const item of items) {
    const score = scoreItem(item, query);
    if (score <= 0) continue;
    const list = buckets.get(item.group) || [];
    list.push({ item, score });
    buckets.set(item.group, list);
  }

  const result: RankedPaletteGroup[] = [];
  for (const group of GROUP_ORDER) {
    const entries = buckets.get(group);
    if (!entries || entries.length === 0) continue;
    entries.sort((a, b) => b.score - a.score);
    result.push({ group, items: entries.map((e) => e.item) });
  }
  return result;
}

export function flattenGroups(groups: RankedPaletteGroup[]): PaletteItem[] {
  const out: PaletteItem[] = [];
  for (const g of groups) {
    out.push(...g.items);
  }
  return out;
}
