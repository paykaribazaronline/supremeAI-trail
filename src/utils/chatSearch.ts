import type { ChatSession } from '../types';

export const FOCUS_CHAT_SEARCH_EVENT = 'supremeai:focus-chat-search';

export interface ChatSearchMatch {
  session: ChatSession;
  matchedIn: 'title' | 'message';
  snippet?: string;
}

export function searchChatSessions(sessions: ChatSession[], rawQuery: string): ChatSearchMatch[] {
  const query = String(rawQuery || '').trim().toLowerCase();
  if (!query) return [];

  const tokens = query.split(/\s+/).filter(Boolean);
  const results: ChatSearchMatch[] = [];

  for (const session of sessions) {
    const titleLower = (session.title || '').toLowerCase();
    if (tokens.every((tok) => titleLower.includes(tok))) {
      results.push({ session, matchedIn: 'title' });
      continue;
    }
    const matchedMsg = session.messages.find((msg) => {
      const contentLower = (msg.content || '').toLowerCase();
      return tokens.every((tok) => contentLower.includes(tok));
    });
    if (matchedMsg) {
      const raw = String(matchedMsg.content || '').replace(/\s+/g, ' ').trim();
      const idx = raw.toLowerCase().indexOf(tokens[0]);
      const start = idx > 24 ? idx - 24 : 0;
      const snippet = `${start > 0 ? '…' : ''}${raw.slice(start, start + 100)}${raw.length > start + 100 ? '…' : ''}`;
      results.push({ session, matchedIn: 'message', snippet });
    }
  }
  return results;
}
