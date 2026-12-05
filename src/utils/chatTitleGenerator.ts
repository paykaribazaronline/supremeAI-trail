import type { ChatAttachment } from '../types';
import { resolveApiUrl } from '../config/env';
import { getWorkspaceAuthHeaders } from './workspaceAuth';

const DEFAULT_TITLES = new Set([
  '',
  'new chat',
  'supremeai chat',
  'untitled chat',
  'নতুন চ্যাট',
  'নতুন কথোপকথন',
]);

export function isDefaultSessionTitle(title?: string | null): boolean {
  const norm = String(title || '').trim().toLowerCase();
  return DEFAULT_TITLES.has(norm) || /^chat\s+#?\d+$/i.test(norm);
}

export function generateHeuristicChatTitle(
  promptText?: string | null,
  attachment?: ChatAttachment | null
): string {
  const cleaned = String(promptText || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[#*_`>[\]()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned) {
    const words = cleaned.split(' ').slice(0, 7).join(' ');
    return words.length > 48 ? `${words.slice(0, 45).trim()}…` : words;
  }
  if (attachment?.name) {
    return attachment.name.slice(0, 44);
  }
  return 'New Chat';
}

export async function requestAutoChatTitle(params: {
  message: string;
  assistantReply?: string;
  language?: string;
  attachmentName?: string;
  attachmentMimeType?: string;
}): Promise<string | null> {
  const message = String(params.message || '').trim() || String(params.attachmentName || '').trim();
  if (!message) return null;
  try {
    const res = await fetch(resolveApiUrl('/api/chat/title'), {
      method: 'POST',
      headers: getWorkspaceAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        message: message.slice(0, 600),
        assistantReply: params.assistantReply?.slice(0, 600),
        language: params.language,
        attachmentName: params.attachmentName,
        attachmentMimeType: params.attachmentMimeType,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as { title?: string } | null;
    const title = typeof data?.title === 'string' ? data.title.trim() : '';
    return title && !isDefaultSessionTitle(title) ? title.slice(0, 64) : null;
  } catch {
    return null;
  }
}
