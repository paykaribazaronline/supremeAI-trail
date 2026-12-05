import type { MemoryKind, SavedMemory } from '../services/userMemoryService';

export interface IncomingSharePayload {
  title?: string;
  text?: string;
  url?: string;
  source?: string;
}

export interface ExtractedMemoryCandidate {
  content: string;
  kind: MemoryKind;
  sourceRef?: string | null;
  title?: string;
  source?: string;
  tags?: string[];
}

function normalizeForDedup(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

export function detectSharedPayloadSource(
  payload: string | IncomingSharePayload,
  hintUrl?: string
): string {
  const text = typeof payload === 'string' ? payload : `${payload.title || ''} ${payload.text || ''}`;
  const url = typeof payload === 'string' ? hintUrl || '' : payload.url || hintUrl || '';
  const explicit = typeof payload === 'string' ? '' : String(payload.source || '').trim();
  if (explicit) return explicit;

  const sample = `${url} ${text}`.toLowerCase();
  if (/chatgpt\.com|chat\.openai\.com/.test(sample)) return 'chatgpt';
  if (/claude\.ai/.test(sample)) return 'claude';
  if (/gemini\.google\.com/.test(sample)) return 'gemini';
  if (/perplexity\.ai/.test(sample)) return 'perplexity';
  if (/github\.com/.test(sample)) return 'github';
  if (/mail\.google\.com|gmail/.test(sample)) return 'gmail';
  if (/whatsapp/.test(sample)) return 'whatsapp';
  if (/telegram|t\.me/.test(sample)) return 'telegram';
  return 'mobile-share';
}

export function buildMemoryItemsFromSharedText(
  payload: string | IncomingSharePayload,
  opts?: { source?: string; title?: string; url?: string }
): string[] {
  const rawText = typeof payload === 'string' ? payload : String(payload.text || '');
  const title = typeof payload === 'string' ? opts?.title : payload.title || opts?.title;
  const clean = rawText.trim();
  if (!clean && !title) return [];

  const paragraphs = clean
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p.length >= 12);

  if (paragraphs.length === 0) {
    const fallback = [title, clean].filter(Boolean).join(': ').trim();
    return fallback ? [fallback.slice(0, 500)] : [];
  }

  return paragraphs.slice(0, 8).map((p, idx) => {
    const prefix = idx === 0 && title && !p.startsWith(title) ? `${title}: ` : '';
    return `${prefix}${p}`.slice(0, 500);
  });
}

export function extractMemoriesFromInboxMessage(message: {
  messageId?: string;
  subject?: string;
  sender?: string;
  body?: string;
  snippet?: string;
  channel?: string;
  existingMemories?: ReadonlyArray<SavedMemory>;
}): ExtractedMemoryCandidate[] {
  const body = String(message.body || message.snippet || '').trim();
  if (!body) return [];

  const existingSet = new Set(
    (message.existingMemories || []).map((m) => normalizeForDedup(m.content))
  );
  const source = message.channel || 'inbox';
  const sourceRef = message.messageId ? `${source}:${message.messageId}` : source;
  const title = (message.subject || message.sender || 'Inbox Message').trim().slice(0, 80);

  const rawLines = body
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 15);
  const candidates: ExtractedMemoryCandidate[] = [];

  for (const line of rawLines.slice(0, 4)) {
    const lower = line.toLowerCase();
    const kind: MemoryKind = /\b(todo|action|deadline|please|need to|follow up|remind|deliver)\b/i.test(lower)
      ? 'task'
      : /\b(decided|agreed|approved|confirmed|will use|chosen)\b/i.test(lower)
        ? 'decision'
        : /\b(prefer|favorite|always|never)\b/i.test(lower)
          ? 'preference'
          : 'fact';
    const content = `${message.subject ? `[${message.subject}] ` : ''}${line}`.slice(0, 480);
    if (!existingSet.has(normalizeForDedup(content))) {
      candidates.push({
        content,
        kind,
        sourceRef,
        title,
        source,
        tags: [source, 'inbox'],
      });
    }
  }

  if (candidates.length === 0) {
    const fallback = `${message.sender ? `From ${message.sender}: ` : ''}${body}`.slice(0, 480);
    if (!existingSet.has(normalizeForDedup(fallback))) {
      candidates.push({
        content: fallback,
        kind: 'fact',
        sourceRef,
        title,
        source,
        tags: [source, 'inbox'],
      });
    }
  }

  return candidates;
}

export function extractMemoriesFromBrowserPage(page: {
  url: string;
  title?: string;
  textPreview?: string;
  existingMemories?: ReadonlyArray<SavedMemory>;
}): ExtractedMemoryCandidate[] {
  const preview = String(page.textPreview || '').trim();
  if (!preview && !page.title) return [];

  const existingSet = new Set(
    (page.existingMemories || []).map((m) => normalizeForDedup(m.content))
  );
  const source = detectSharedPayloadSource(preview, page.url);
  const title = (page.title || page.url || 'Browser Page').trim().slice(0, 80);
  const content = `${title} (${page.url}) — ${preview}`.trim().slice(0, 480);

  if (existingSet.has(normalizeForDedup(content))) {
    return [];
  }

  return [
    {
      content,
      kind: 'doc_chunk',
      sourceRef: page.url,
      title,
      source,
      tags: [source, 'browser'],
    },
  ];
}
