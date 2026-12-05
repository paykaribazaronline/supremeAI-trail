import type { MemoryKind, SavedMemory } from '../services/userMemoryService';

export interface ExtractedMemoryCandidate {
  content: string;
  kind: MemoryKind;
  sourceRef: string;
}

export interface SharedTextPayloadLike {
  title?: string;
  text: string;
  url?: string;
  action?: string;
}

export function detectSharedPayloadSource(payload: SharedTextPayloadLike): string {
  const hay = `${payload.url || ''} ${payload.title || ''} ${payload.text || ''}`.toLowerCase();
  if (hay.includes('whatsapp') || hay.includes('wa.me')) return 'whatsapp';
  if (hay.includes('telegram') || hay.includes('t.me')) return 'telegram';
  if (hay.includes('gmail') || hay.includes('mail.google')) return 'gmail';
  if (hay.includes('facebook') || hay.includes('messenger')) return 'messenger';
  if (hay.includes('http://') || hay.includes('https://')) return 'browser';
  return 'mobile-share';
}

function dedupeCandidates(
  items: ExtractedMemoryCandidate[],
  existing: SavedMemory[] = []
): ExtractedMemoryCandidate[] {
  const existingSet = new Set(existing.map((m) => m.content.trim().toLowerCase()));
  const seen = new Set<string>();
  const out: ExtractedMemoryCandidate[] = [];
  for (const item of items) {
    const key = item.content.trim().toLowerCase();
    if (!key || key.length < 8 || existingSet.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= 6) break;
  }
  return out;
}

export function buildMemoryItemsFromSharedText(
  payload: SharedTextPayloadLike,
  existingMemories: SavedMemory[] = []
): string[] {
  const lines = String(payload.text || '')
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 12);

  const sourceRef = payload.url || payload.title || 'external-share';
  const candidates: ExtractedMemoryCandidate[] = [];

  if (payload.title && payload.text) {
    candidates.push({
      content: `${payload.title.trim()}: ${payload.text.trim().slice(0, 220)}`,
      kind: 'fact',
      sourceRef,
    });
  }

  for (const line of lines.slice(0, 4)) {
    const kind: MemoryKind = /\b(todo|deadline|due|remind|call|meet|submit)\b/i.test(line)
      ? 'task'
      : 'fact';
    candidates.push({
      content: line.slice(0, 240),
      kind,
      sourceRef,
    });
  }

  return dedupeCandidates(candidates, existingMemories).map((c) => c.content);
}

export function extractMemoriesFromInboxMessage(params: {
  channel: string;
  sender: string;
  subject?: string;
  body: string;
  messageId: string;
  existingMemories?: SavedMemory[];
}): ExtractedMemoryCandidate[] {
  const { channel, sender, subject, body, messageId, existingMemories = [] } = params;
  const sourceRef = `${channel}:${messageId}`;
  const candidates: ExtractedMemoryCandidate[] = [];

  const summaryHeader = subject ? `${subject} (from ${sender})` : `Message from ${sender}`;
  const cleanBody = String(body || '').replace(/\s+/g, ' ').trim();
  if (cleanBody) {
    candidates.push({
      content: `${summaryHeader}: ${cleanBody.slice(0, 220)}`,
      kind: /\b(action|deadline|invoice|meeting|schedule|confirm|reply)\b/i.test(cleanBody)
        ? 'task'
        : 'fact',
      sourceRef,
    });
  }

  return dedupeCandidates(candidates, existingMemories);
}

export function extractMemoriesFromBrowserPage(params: {
  url: string;
  title?: string;
  textPreview?: string;
  existingMemories?: SavedMemory[];
}): ExtractedMemoryCandidate[] {
  const { url, title, textPreview, existingMemories = [] } = params;
  const cleanText = String(textPreview || '').replace(/\s+/g, ' ').trim();
  const candidates: ExtractedMemoryCandidate[] = [];
  if (title || cleanText) {
    candidates.push({
      content: `${title || url} — ${cleanText.slice(0, 220)}`.trim(),
      kind: 'fact',
      sourceRef: url,
    });
  }
  return dedupeCandidates(candidates, existingMemories);
}
