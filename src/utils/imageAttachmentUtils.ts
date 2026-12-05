import type { ChatAttachment, ChatMessage, ChatSession } from '../types';

export const MAX_CHAT_ATTACHMENTS = 5;

export function isImageAttachment(att?: Pick<ChatAttachment, 'mimeType' | 'name'> | null): boolean {
  if (!att) return false;
  const mime = String(att.mimeType || '').toLowerCase();
  if (mime.startsWith('image/')) return true;
  return /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i.test(String(att.name || ''));
}

export function isAudioAttachment(att?: Pick<ChatAttachment, 'mimeType' | 'name'> | null): boolean {
  if (!att) return false;
  const mime = String(att.mimeType || '').toLowerCase();
  if (mime.startsWith('audio/')) return true;
  return /\.(mp3|wav|ogg|webm|m4a|aac|flac)$/i.test(String(att.name || ''));
}

export function getMessageAttachments(
  msg?: Pick<ChatMessage, 'attachment' | 'attachments'> | null
): ChatAttachment[] {
  if (!msg) return [];
  const list: ChatAttachment[] = [];
  if (Array.isArray(msg.attachments)) {
    for (const att of msg.attachments) {
      if (att && typeof att.data === 'string') list.push(att);
    }
  }
  if (msg.attachment && typeof msg.attachment.data === 'string') {
    const exists = list.some(
      (x) => x.name === msg.attachment?.name && x.data === msg.attachment?.data
    );
    if (!exists) list.unshift(msg.attachment);
  }
  return list;
}

export function normalizeAttachmentPayload(
  first?: ChatAttachment[] | ChatAttachment | null,
  second?: ChatAttachment | ChatAttachment[] | null
): { attachment?: ChatAttachment; attachments?: ChatAttachment[] } {
  let attachment: ChatAttachment | undefined;
  let attachments: ChatAttachment[] | undefined;

  if (Array.isArray(first)) {
    attachments = first;
  } else if (first) {
    attachment = first;
  }

  if (Array.isArray(second)) {
    attachments = attachments ? [...attachments, ...second] : second;
  } else if (second) {
    if (!attachment) {
      attachment = second;
    } else {
      attachments = attachments ? [...attachments, second] : [second];
    }
  }

  const combined = getMessageAttachments({ attachment, attachments }).slice(0, MAX_CHAT_ATTACHMENTS);
  if (combined.length === 0) return {};
  return {
    attachment: combined[0],
    attachments: combined,
  };
}

export async function processSelectedFiles(
  files: FileList | File[],
  existingCount = 0
): Promise<{ attachments: ChatAttachment[]; errors: string[]; error?: string }> {
  const list = Array.from(files || []);
  const remaining = Math.max(0, MAX_CHAT_ATTACHMENTS - existingCount);
  const errors: string[] = [];
  if (remaining === 0) {
    const msg = `Maximum ${MAX_CHAT_ATTACHMENTS} attachments allowed per message.`;
    return {
      attachments: [],
      errors: [msg],
      error: msg,
    };
  }

  if (list.length > remaining) {
    errors.push(`Maximum ${MAX_CHAT_ATTACHMENTS} attachments allowed per message.`);
  }

  const picked = list.slice(0, remaining);
  const attachments: ChatAttachment[] = [];
  for (const file of picked) {
    if (file.size > 15 * 1024 * 1024) {
      errors.push(`${file.name} exceeds the 15 MB attachment limit.`);
      continue;
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
      reader.readAsDataURL(file);
    });
    attachments.push({
      name: file.name,
      mimeType: file.type || 'application/octet-stream',
      data: dataUrl,
      size: file.size,
    });
  }
  return {
    attachments,
    errors,
    ...(errors[0] ? { error: errors[0] } : {}),
  };
}

export function stripBulkyAudioAttachmentsForStorage(sessions: ChatSession[]): ChatSession[] {
  const MAX_AUDIO_DATA_LEN = 250_000;
  return sessions.map((session) => ({
    ...session,
    messages: session.messages.map((msg) => {
      const cleanOne = (att?: ChatAttachment): ChatAttachment | undefined => {
        if (!att) return undefined;
        if (isAudioAttachment(att) && att.data.length > MAX_AUDIO_DATA_LEN) {
          return { ...att, data: '' };
        }
        return att;
      };
      return {
        ...msg,
        ...(msg.attachment ? { attachment: cleanOne(msg.attachment) } : {}),
        ...(Array.isArray(msg.attachments)
          ? {
              attachments: msg.attachments
                .map((a) => cleanOne(a))
                .filter((a): a is ChatAttachment => Boolean(a)),
            }
          : {}),
      };
    }),
  }));
}

export function pruneSessionsForStorage(sessions: ChatSession[], maxSessions = 40): ChatSession[] {
  const stripped = stripBulkyAudioAttachmentsForStorage(sessions);
  return stripped.slice(0, maxSessions).map((s) => ({
    ...s,
    messages: s.messages.slice(-80),
  }));
}
