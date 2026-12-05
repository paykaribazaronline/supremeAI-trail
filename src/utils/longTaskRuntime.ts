import type { AgentExecutionStep, ChatMessage, ChatSession } from '../types';
import { safeStorage } from './safeStorage';

export const STREAM_IDLE_TIMEOUT_MS = 90_000;
export const SSE_KEEPALIVE_INTERVAL_MS = 15_000;
export const AGENT_EXECUTE_TIMEOUT_MS = 300_000;
export const DEEP_RESEARCH_TIMEOUT_MS = 300_000;
export const STREAM_CHECKPOINT_THROTTLE_MS = 1_500;
export const MAX_AUTO_REPAIR_PASSES = 2;

const CHECKPOINT_STORAGE_KEY = 'supremeai_stream_checkpoint_v1';

export interface StreamCheckpoint {
  conversationId: string;
  partialContent: string;
  modelId: string;
  roleName?: string;
  agentSteps?: AgentExecutionStep[];
  targetMessageId?: string;
  updatedAt: number;
}

export function clampPositiveTimeoutMs(
  raw: string | number | undefined | null,
  fallbackMs: number,
  minMs = 1_000,
  maxMs = 600_000
): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num <= 0) return fallbackMs;
  return Math.max(minMs, Math.min(maxMs, Math.floor(num)));
}

export function formatElapsedDuration(ms: number): string {
  const safeMs = Math.max(0, Number.isFinite(ms) ? ms : 0);
  if (safeMs < 1_000) return `${Math.round(safeMs)}ms`;
  const totalSeconds = safeMs / 1_000;
  if (totalSeconds < 60) return `${totalSeconds.toFixed(1)}s`;
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.round(totalSeconds % 60);
  return `${mins}m ${secs}s`;
}

export function isLongRunningApiPath(urlOrPath: string): boolean {
  const p = String(urlOrPath || '').toLowerCase();
  return (
    p.includes('/stream') ||
    p.includes('/chat') ||
    p.includes('/agent/execute') ||
    p.includes('/research/deep') ||
    p.includes('/workspace/project-run') ||
    p.includes('/workspace/terminal')
  );
}

export function normalizeFinishReason(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return undefined;
  if (cleaned === 'max_tokens' || cleaned === 'length' || cleaned === 'max_output_tokens') {
    return 'length';
  }
  if (cleaned === 'stop' || cleaned === 'end_turn' || cleaned === 'completed') {
    return 'stop';
  }
  return cleaned;
}

export function compactMessagesForContextWindow(
  messages: ChatMessage[],
  maxChars = 120_000
): {
  messages: ChatMessage[];
  compactedCount: number;
  estimatedCharsBefore: number;
  estimatedCharsAfter: number;
} {
  const estimate = (list: ChatMessage[]) =>
    list.reduce((sum, m) => sum + (m.content ? m.content.length : 0) + 64, 0);

  const estimatedCharsBefore = estimate(messages);
  if (estimatedCharsBefore <= maxChars || messages.length <= 6) {
    return {
      messages,
      compactedCount: 0,
      estimatedCharsBefore,
      estimatedCharsAfter: estimatedCharsBefore,
    };
  }

  const keepTail = 6;
  const head = messages.slice(0, messages.length - keepTail);
  const tail = messages.slice(messages.length - keepTail);
  const keptHead: ChatMessage[] = [];
  let budget = Math.max(8_000, maxChars - estimate(tail));
  let compactedCount = 0;

  for (let i = head.length - 1; i >= 0; i -= 1) {
    const msg = head[i];
    const len = (msg.content?.length ?? 0) + 64;
    if (budget - len >= 0) {
      keptHead.unshift(msg);
      budget -= len;
    } else {
      compactedCount += 1;
    }
  }

  const result = [...keptHead, ...tail];
  return {
    messages: result,
    compactedCount,
    estimatedCharsBefore,
    estimatedCharsAfter: estimate(result),
  };
}

export function saveStreamCheckpoint(checkpoint: StreamCheckpoint): void {
  try {
    safeStorage.setItem(CHECKPOINT_STORAGE_KEY, JSON.stringify(checkpoint));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadStreamCheckpoint(): StreamCheckpoint | null {
  try {
    const raw = safeStorage.getItem(CHECKPOINT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StreamCheckpoint>;
    if (
      typeof parsed?.conversationId === 'string' &&
      typeof parsed?.partialContent === 'string' &&
      parsed.partialContent.trim().length > 0
    ) {
      return {
        conversationId: parsed.conversationId,
        partialContent: parsed.partialContent,
        modelId: typeof parsed.modelId === 'string' ? parsed.modelId : 'auto',
        roleName: typeof parsed.roleName === 'string' ? parsed.roleName : undefined,
        agentSteps: Array.isArray(parsed.agentSteps) ? parsed.agentSteps : undefined,
        targetMessageId: typeof parsed.targetMessageId === 'string' ? parsed.targetMessageId : undefined,
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      };
    }
  } catch {
    // Ignore corrupt checkpoint
  }
  return null;
}

export function clearStreamCheckpoint(): void {
  try {
    safeStorage.removeItem(CHECKPOINT_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function mergeContinuationContent(existing: string, continuation: string): string {
  const base = existing || '';
  const next = continuation || '';
  if (!base) return next;
  if (!next) return base;

  const maxOverlap = Math.min(200, base.length, next.length);
  for (let len = maxOverlap; len >= 12; len -= 1) {
    if (base.endsWith(next.slice(0, len))) {
      return base + next.slice(len);
    }
  }
  return base + next;
}

export function buildContinuationPrompt(partialContent: string): string {
  const tail = String(partialContent || '').slice(-400);
  return `Continue seamlessly from exactly where your previous response stopped without repeating already written text. Last excerpt:\n"""\n${tail}\n"""`;
}

export function recoverInterruptedCheckpoint(
  sessions: ChatSession[],
  checkpoint: StreamCheckpoint | null
): { sessions: ChatSession[]; recovered: boolean } {
  if (!checkpoint || !checkpoint.partialContent.trim()) {
    return { sessions, recovered: false };
  }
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
        };
        return { ...session, messages, updatedAt: Date.now() };
      }
    }
    messages.push({
      id: `recovered_${checkpoint.updatedAt}`,
      role: 'assistant',
      content: checkpoint.partialContent,
      timestamp: checkpoint.updatedAt,
      model: checkpoint.modelId,
    });
    return { ...session, messages, updatedAt: Date.now() };
  });
  return { sessions: nextSessions, recovered };
}
