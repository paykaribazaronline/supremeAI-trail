import type { ChatSession } from '../types';

export const FOCUS_CHAT_SEARCH_EVENT = 'supremeai:focus-chat-search';

export interface ChatSearchMatch {
  session: ChatSession;
  snippet?: string;
  score: number;
}

/**
 * বাংলা মন্তব্য: সাইডবারের পুরনো চ্যাট সেশন ও মেসেজ কনটেন্টের ভেতর দ্রুত সার্চ করে।
 */
export function searchChatSessions(
  sessions: ReadonlyArray<ChatSession>,
  query: string
): ChatSearchMatch[] {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];

  const matches: ChatSearchMatch[] = [];
  for (const session of sessions) {
    const title = String(session.title || '');
    const titleIdx = title.toLowerCase().indexOf(q);
    if (titleIdx >= 0) {
      matches.push({
        session,
        score: titleIdx === 0 ? 100 : 80,
      });
      continue;
    }

    for (let i = session.messages.length - 1; i >= 0; i -= 1) {
      const content = String(session.messages[i]?.content || '');
      const idx = content.toLowerCase().indexOf(q);
      if (idx >= 0) {
        const start = Math.max(0, idx - 24);
        const end = Math.min(content.length, idx + q.length + 48);
        const prefix = start > 0 ? '…' : '';
        const suffix = end < content.length ? '…' : '';
        const snippet = `${prefix}${content.slice(start, end).replace(/\s+/g, ' ').trim()}${suffix}`;
        matches.push({ session, snippet, score: 50 });
        break;
      }
    }
  }

  return matches.sort(
    (a, b) =>
      b.score - a.score ||
      (b.session.updatedAt || b.session.createdAt) - (a.session.updatedAt || a.session.createdAt)
  );
}
