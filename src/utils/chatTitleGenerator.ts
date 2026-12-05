import type { ChatAttachment } from '../types';
import { resolveApiUrl } from '../config/env';
import { nativeOrBrowserFetch } from '../bridge/platform';
import { getWorkspaceAuthHeaders } from './workspaceAuth';

const DEFAULT_TITLE_PATTERNS = [
  /^new\s+(chat|conversation|session)$/i,
  /^untitled(\s+chat)?$/i,
  /^নতুন\s+(চ্যাট|আলাপ|কথোপকথন)$/,
  /^chat\s*#?\d*$/i,
];

export function isDefaultSessionTitle(title?: string | null): boolean {
  const clean = String(title || '').trim();
  if (!clean) return true;
  return DEFAULT_TITLE_PATTERNS.some((re) => re.test(clean));
}

export function sanitizeChatTitle(raw: string, maxLen = 56): string {
  const cleaned = String(raw || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[`*_#>"'\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'New Chat';
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 1).trimEnd()}…` : cleaned;
}

export function generateHeuristicChatTitle(
  promptText: string,
  attachment?: ChatAttachment | null
): string {
  const clean = sanitizeChatTitle(promptText, 48);
  if (clean && clean !== 'New Chat') return clean;
  if (attachment?.name) {
    return sanitizeChatTitle(attachment.name, 48);
  }
  return 'New Chat';
}

export async function requestAutoChatTitle(params: {
  message: string;
  attachmentName?: string;
  attachmentMimeType?: string;
}): Promise<string | null> {
  const message = String(params.message || '').trim();
  if (!message && !params.attachmentName) return null;
  try {
    const res = await nativeOrBrowserFetch(resolveApiUrl('/api/chat/title'), {
      method: 'POST',
      headers: getWorkspaceAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        message: message.slice(0, 600),
        attachmentName: params.attachmentName,
        attachmentMimeType: params.attachmentMimeType,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { title?: unknown };
    if (typeof data?.title === 'string' && data.title.trim()) {
      return sanitizeChatTitle(data.title);
    }
  } catch {
    // Non-fatal: keep heuristic title
  }
  return null;
}
