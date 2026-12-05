import type { AgentExecutionStep, ChatMessage, ChatSession } from '../types';
import { safeStorage } from './safeStorage';

export const SSE_KEEPALIVE_INTERVAL_MS = 15_000;
export const STREAM_IDLE_TIMEOUT_MS = 90_000;
export const AGENT_EXECUTE_TIMEOUT_MS = 180_000;
export const DEEP_RESEARCH_TIMEOUT_MS = 180_000;
export const STREAM_CHECKPOINT_THROTTLE_MS = 1_500;
export const MAX_AUTO_REPAIR_PASSES = 2;

const STREAM_CHECKPOINT_STORAGE_KEY = 'supremeai_stream_checkpoint_v1';

export interface StreamCheckpoint {
  conversationId: string;
  partialContent: string;
  modelId: string;
  roleName: string;
  agentSteps?: AgentExecutionStep[];
  targetMessageId?: string;
  updatedAt: number;
}

export function clampPositiveTimeoutMs(
  raw: unknown,
  fallbackMs: number,
  minMs = 1_000,
  maxMs = 600_000
): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num <= 0) return fallbackMs;
  return Math.min(maxMs, Math.max(minMs, Math.floor(num)));
}

export function isLongRunningApiPath(urlPath: string): boolean {
  const p = String(urlPath || '').toLowerCase();
  return (
    p.includes('/stream/') ||
    p.includes('/chat') ||
    p.includes('/research') ||
    p.includes('/agent/execute') ||
    p.includes('/tts') ||
    p.includes('/transcribe') ||
    p.includes('/project-run')
  );
}

export function normalizeFinishReason(
  raw: unknown
): 'stop' | 'length' | 'other' | null {
  if (typeof raw !== 'string') return null;
  const v = raw.trim().toLowerCase();
  if (!v) return null;
  if (v === 'length' || v === 'max_tokens' || v === 'max_output_tokens') return 'length';
  if (v === 'stop' || v === 'end_turn' || v === 'complete') return 'stop';
  return 'other';
}

export function formatElapsedDuration(ms: number): string {
  const safeMs = Math.max(0, Number.isFinite(ms) ? ms : 0);
  const totalSeconds = Math.floor(safeMs / 1000);
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

export function compactMessagesForContextWindow(
  messages: ChatMessage[],
  maxTotalChars = 120_000
): {
  messages: ChatMessage[];
  compactedCount: number;
  estimatedCharsBefore: number;
  estimatedCharsAfter: number;
} {
  const estimateChars = (list: ChatMessage[]) =>
    list.reduce((sum, m) => sum + (m.content?.length || 0), 0);

  const estimatedCharsBefore = estimateChars(messages);
  if (estimatedCharsBefore <= maxTotalChars || messages.length <= 6) {
    return {
      messages,
      compactedCount: 0,
      estimatedCharsBefore,
      estimatedCharsAfter: estimatedCharsBefore,
    };
  }

  const keepTail = Math.min(8, messages.length);
  const head = messages.slice(0, messages.length - keepTail);
  const tail = messages.slice(messages.length - keepTail);

  const summaryLines = head.map((m) => {
    const snippet = String(m.content || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 220);
    return `- ${m.role}: ${snippet}${m.content.length > 220 ? '…' : ''}`;
  });

  const summaryMessage: ChatMessage = {
    id: `compacted_${Date.now()}`,
    role: 'system',
    content: `[Earlier conversation summary (${head.length} messages compacted)]\n${summaryLines.join('\n')}`,
    timestamp: head[head.length - 1]?.timestamp || Date.now(),
  };

  const compacted = [summaryMessage, ...tail];
  return {
    messages: compacted,
    compactedCount: head.length,
    estimatedCharsBefore,
    estimatedCharsAfter: estimateChars(compacted),
  };
}

export function buildContinuationPrompt(existingContent: string): string {
  const tail = String(existingContent || '').slice(-400);
  return (
    `[SEAMLESS CONTINUATION REQUEST]\n` +
    `Your previous reply stopped early. Continue seamlessly from the exact end below without repeating earlier sections:\n\n` +
    `"""\n${tail}\n"""`
  );
}

export function mergeContinuationContent(existing: string, continuation: string): string {
  const base = String(existing || '');
  const next = String(continuation || '');
  if (!base) return next;
  if (!next) return base;

  const maxOverlap = Math.min(200, base.length, next.length);
  for (let overlap = maxOverlap; overlap >= 8; overlap -= 1) {
    if (base.endsWith(next.slice(0, overlap))) {
      return base + next.slice(overlap);
    }
  }
  return base + next;
}

export function saveStreamCheckpoint(checkpoint: StreamCheckpoint): void {
  try {
    safeStorage.setItem(STREAM_CHECKPOINT_STORAGE_KEY, JSON.stringify(checkpoint));
  } catch {
    // Ignore storage errors
  }
}

export function loadStreamCheckpoint(): StreamCheckpoint | null {
  try {
    const raw = safeStorage.getItem(STREAM_CHECKPOINT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StreamCheckpoint>;
    if (
      parsed &&
      typeof parsed.conversationId === 'string' &&
      typeof parsed.partialContent === 'string' &&
      parsed.partialContent.length > 0
    ) {
      return {
        conversationId: parsed.conversationId,
        partialContent: parsed.partialContent,
        modelId: typeof parsed.modelId === 'string' ? parsed.modelId : 'auto',
        roleName: typeof parsed.roleName === 'string' ? parsed.roleName : 'Assistant',
        agentSteps: Array.isArray(parsed.agentSteps) ? parsed.agentSteps : undefined,
        targetMessageId:
          typeof parsed.targetMessageId === 'string' ? parsed.targetMessageId : undefined,
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      };
    }
  } catch {
    // Ignore malformed checkpoint
  }
  return null;
}

export function clearStreamCheckpoint(): void {
  safeStorage.removeItem(STREAM_CHECKPOINT_STORAGE_KEY);
}

export function recoverInterruptedCheckpoint(
  sessions: ChatSession[],
  checkpoint: StreamCheckpoint
): { sessions: ChatSession[]; recovered: boolean } {
  let recovered = false;
  const nextSessions = sessions.map((session) => {
    if (session.id !== checkpoint.conversationId) return session;
    recovered = true;
    const messages = [...session.messages];
    if (checkpoint.targetMessageId) {
      const idx = messages.findIndex((m) => m.id === checkpoint.targetMessageId);
      if (idx >= 0) {
        messages[idx] = {
          ...messages[idx],
          content: mergeContinuationContent(messages[idx].content, checkpoint.partialContent),
          completionStatus: 'interrupted',
          interruptedReason: 'Recovered interrupted stream after reload.',
        };
        return { ...session, messages, updatedAt: checkpoint.updatedAt };
      }
    }
    messages.push({
      id: `recovered_${checkpoint.updatedAt}`,
      role: 'assistant',
      content: checkpoint.partialContent,
      timestamp: checkpoint.updatedAt,
      model: checkpoint.modelId,
      roleName: checkpoint.roleName,
      agentSteps: checkpoint.agentSteps,
      completionStatus: 'interrupted',
      interruptedReason: 'Recovered interrupted stream after reload.',
    });
    return { ...session, messages, updatedAt: checkpoint.updatedAt };
  });
  return { sessions: nextSessions, recovered };
}
