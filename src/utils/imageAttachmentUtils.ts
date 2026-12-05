import type { ChatAttachment, ChatMessage, ChatSession } from '../types';

export const MAX_CHAT_ATTACHMENTS = 5;
const MAX_SINGLE_FILE_BYTES = 12 * 1024 * 1024;

export function isImageAttachment(att?: ChatAttachment | null): boolean {
  if (!att) return false;
  const mime = String(att.mimeType || '').toLowerCase();
  if (mime.startsWith('image/')) return true;
  return /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i.test(att.name || '');
}

export function isAudioAttachment(att?: ChatAttachment | null): boolean {
  if (!att) return false;
  const mime = String(att.mimeType || '').toLowerCase();
  if (mime.startsWith('audio/')) return true;
  return /\.(mp3|wav|ogg|webm|m4a|aac|flac)$/i.test(att.name || '');
}

export function getMessageAttachments(
  msg?: Pick<ChatMessage, 'attachment' | 'attachments'> | null
): ChatAttachment[] {
  if (!msg) return [];
  if (Array.isArray(msg.attachments) && msg.attachments.length > 0) {
    return msg.attachments;
  }
  return msg.attachment ? [msg.attachment] : [];
}

export function normalizeAttachmentPayload(
  attachments?: ChatAttachment[],
  attachment?: ChatAttachment
): { attachment?: ChatAttachment; attachments?: ChatAttachment[] } {
  const merged: ChatAttachment[] = [];
  if (attachment) merged.push(attachment);
  if (Array.isArray(attachments)) {
    for (const item of attachments) {
      if (item && !merged.includes(item)) merged.push(item);
    }
  }
  const list = merged.slice(0, MAX_CHAT_ATTACHMENTS);
  return {
    ...(list[0] ? { attachment: list[0] } : {}),
    ...(list.length > 0 ? { attachments: list } : {}),
  };
}

export function stripBulkyAudioAttachmentsForStorage(sessions: ChatSession[]): ChatSession[] {
  return sessions.map((session) => ({
    ...session,
    messages: session.messages.map((msg) => {
      const strip = (att?: ChatAttachment): ChatAttachment | undefined => {
        if (!att) return undefined;
        if (isAudioAttachment(att) && att.data && att.data.length > 64_000) {
          return { ...att, data: '' };
        }
        return att;
      };
      return {
        ...msg,
        ...(msg.attachment ? { attachment: strip(msg.attachment) } : {}),
        ...(msg.attachments
          ? { attachments: msg.attachments.map((a) => strip(a) || a) }
          : {}),
      };
    }),
  }));
}

export function pruneSessionsForStorage(
  sessions: ChatSession[],
  maxBytes = 2_500_000
): ChatSession[] {
  let cleaned = stripBulkyAudioAttachmentsForStorage(sessions).slice(0, 60);
  try {
    if (JSON.stringify(cleaned).length <= maxBytes) return cleaned;
  } catch {
    return cleaned.slice(0, 20);
  }

  // Strip large inline image payloads from older messages first
  cleaned = cleaned.map((s, sIdx) => ({
    ...s,
    messages: s.messages.map((m, mIdx) => {
      if (sIdx === 0 && mIdx >= s.messages.length - 4) return m;
      const trimAtt = (a: ChatAttachment): ChatAttachment =>
        a.data && a.data.length > 32_000 ? { ...a, data: '' } : a;
      return {
        ...m,
        ...(m.attachment ? { attachment: trimAtt(m.attachment) } : {}),
        ...(m.attachments ? { attachments: m.attachments.map(trimAtt) } : {}),
      };
    }),
  }));

  while (cleaned.length > 5 && JSON.stringify(cleaned).length > maxBytes) {
    cleaned = cleaned.slice(0, cleaned.length - 5);
  }
  return cleaned;
}

export async function processSelectedFiles(
  files: FileList | File[],
  existingCount = 0
): Promise<{ attachments: ChatAttachment[]; errors: string[] }> {
  const list = Array.from(files || []);
  const remaining = Math.max(0, MAX_CHAT_ATTACHMENTS - existingCount);
  const attachments: ChatAttachment[] = [];
  const errors: string[] = [];

  for (const file of list.slice(0, remaining)) {
    if (file.size > MAX_SINGLE_FILE_BYTES) {
      errors.push(`${file.name} exceeds the 12 MB attachment limit.`);
      continue;
    }
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
        reader.readAsDataURL(file);
      });
      attachments.push({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        data: dataUrl,
      });
    } catch (err) {
      errors.push(err instanceof Error ? err.message : `Failed to process ${file.name}`);
    }
  }

  if (list.length > remaining) {
    errors.push(`Up to ${MAX_CHAT_ATTACHMENTS} attachments can be added per message.`);
  }

  return { attachments, errors };
}
