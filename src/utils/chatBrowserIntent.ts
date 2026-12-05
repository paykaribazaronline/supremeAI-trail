import type { BrowserNavigationMetadata } from '../types';
import { isBanglaAppLanguage } from './appLanguage';

export interface BrowserNavigationIntent {
  url: string;
  hostname: string;
  rawMatch: string;
}

export interface BrowserSnapshotLike {
  status?: string;
  url?: string;
  title?: string;
  statusCode?: number | null;
  textPreview?: string;
  error?: string | null;
  isAuthWalled?: boolean;
}

const EXPLICIT_URL_RE = /\bhttps?:\/\/[^\s<>"')]+/i;
const NAV_VERB_DOMAIN_RE =
  /\b(?:open|visit|browse|go\s+to|load|check|navigate\s+to|fetch|read)\s+(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s<>"')]*)?)/i;

export function detectBrowserNavigationIntent(promptText: string): BrowserNavigationIntent | null {
  const text = String(promptText || '').trim();
  if (!text) return null;

  let raw = '';
  const explicit = text.match(EXPLICIT_URL_RE);
  if (explicit) {
    raw = explicit[0].replace(/[.,;:!?]+$/, '');
  } else {
    const verbMatch = text.match(NAV_VERB_DOMAIN_RE);
    if (verbMatch?.[1]) {
      raw = verbMatch[1].replace(/[.,;:!?]+$/, '');
    }
  }
  if (!raw) return null;

  const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return {
      url: parsed.toString(),
      hostname: parsed.hostname,
      rawMatch: raw,
    };
  } catch {
    return null;
  }
}

export function buildBrowserSystemContext(
  intent: BrowserNavigationIntent,
  snapshot?: BrowserSnapshotLike | null
): string {
  const lines = [
    `[WORKSPACE BROWSER CONTEXT]`,
    `Target URL: ${snapshot?.url || intent.url}`,
    `Hostname: ${intent.hostname}`,
  ];
  if (snapshot?.title) lines.push(`Page Title: ${snapshot.title}`);
  if (typeof snapshot?.statusCode === 'number') lines.push(`HTTP Status: ${snapshot.statusCode}`);
  if (snapshot?.error) lines.push(`Proxy Error: ${snapshot.error}`);
  if (snapshot?.textPreview) {
    lines.push(`Extracted Page Text Preview:\n${snapshot.textPreview.slice(0, 4000)}`);
  }
  lines.push(
    'Use the workspace browser snapshot above to help the user. Do not falsely claim you lack browser access when the workspace browser already opened the page.'
  );
  return lines.join('\n');
}

const REFUSAL_RE =
  /\b(i\s+(?:cannot|can't|am\s+unable\s+to)\s+(?:open|browse|access|visit|load)\s+(?:websites?|urls?|links?|pages?|the\s+internet)|i\s+don't\s+have\s+(?:internet|browser)\s+access)\b/i;

export function rewriteBrowserRefusalIfNeeded(
  content: string,
  intent: BrowserNavigationIntent,
  snapshot?: BrowserSnapshotLike | null,
  lang: 'en' | 'bn' = 'en'
): string {
  if (!REFUSAL_RE.test(content)) return content;
  const title = snapshot?.title ? ` (${snapshot.title})` : '';
  const prefix =
    isBanglaAppLanguage(lang)
      ? `ওয়ার্কস্পেস ব্রাউজারে **${intent.hostname}**${title} খোলা হয়েছে।`
      : `Opened **${intent.hostname}**${title} in the Workspace Browser.`;
  return `${prefix}\n\n${content}`;
}

export function toBrowserNavigationMetadata(
  intent: BrowserNavigationIntent,
  snapshot?: BrowserSnapshotLike | null
): BrowserNavigationMetadata {
  const status = snapshot?.status;
  const proxyStatus: BrowserNavigationMetadata['proxyStatus'] =
    status === 'loaded' || status === 'blocked' || status === 'error' || status === 'loading'
      ? status
      : snapshot?.error
        ? 'error'
        : 'loaded';

  return {
    url: snapshot?.url || intent.url,
    hostname: intent.hostname,
    title: snapshot?.title,
    statusCode: snapshot?.statusCode ?? null,
    isAuthWalled: snapshot?.isAuthWalled,
    proxyStatus,
    textPreview: snapshot?.textPreview,
  };
}
