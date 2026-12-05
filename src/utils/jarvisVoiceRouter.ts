import type { KnowledgeDoc } from '../types';
import { shouldRouteToAutonomousAgent } from '../shared/agentTypes';
import { detectDirectDashboardActionWithPayload, type DashboardActionType } from '../services/intentOrchestrator';
import { detectBengaliOrBanglish } from './speechUtils';

export type SpokenCommandLanguage = 'en' | 'bn' | 'banglish';

export interface JarvisToggleTransition {
  nextJarvisEnabled: boolean;
  nextLiveVoiceOpen: boolean;
  action: 'enable' | 'disable';
}

export function computeJarvisToggleState(
  currentlyEnabled: boolean,
  isLiveVoiceOpen: boolean
): JarvisToggleTransition {
  const active = currentlyEnabled || isLiveVoiceOpen;
  if (active) {
    return { nextJarvisEnabled: false, nextLiveVoiceOpen: false, action: 'disable' };
  }
  return { nextJarvisEnabled: true, nextLiveVoiceOpen: true, action: 'enable' };
}

export type SpokenJarvisClassification =
  | {
      kind: 'dashboard_action';
      cleanedTranscript: string;
      language: SpokenCommandLanguage;
      dashboardMatch: { action: DashboardActionType; payload?: string };
    }
  | {
      kind: 'autonomous_task';
      cleanedTranscript: string;
      language: SpokenCommandLanguage;
    }
  | {
      kind: 'conversation';
      cleanedTranscript: string;
      language: SpokenCommandLanguage;
    };

export function classifySpokenJarvisCommand(params: {
  transcript: string;
  isAdmin?: boolean;
  workspaceFileCount?: number;
  knowledgeDocs?: KnowledgeDoc[];
}): SpokenJarvisClassification {
  const cleanedTranscript = String(params.transcript || '')
    .replace(/^(?:hey\s+|ok\s+|hi\s+)?(?:jarvis|supreme\s*ai)[,:\s]*/i, '')
    .trim() || String(params.transcript || '').trim();

  const language: SpokenCommandLanguage = /[\u0980-\u09FF]/.test(cleanedTranscript)
    ? 'bn'
    : detectBengaliOrBanglish(cleanedTranscript)
      ? 'banglish'
      : 'en';

  if (/\b(stop\s+jarvis|disable\s+jarvis|turn\s+off\s+jarvis|জারভিস\s+বন্ধ)\b/i.test(cleanedTranscript)) {
    return {
      kind: 'dashboard_action',
      cleanedTranscript,
      language,
      dashboardMatch: { action: 'disable_jarvis' },
    };
  }

  const dashboardMatch = detectDirectDashboardActionWithPayload(cleanedTranscript, Boolean(params.isAdmin));
  if (dashboardMatch.action !== 'none') {
    return {
      kind: 'dashboard_action',
      cleanedTranscript,
      language,
      dashboardMatch,
    };
  }

  if (
    shouldRouteToAutonomousAgent({
      promptText: cleanedTranscript,
      hasAttachments: false,
      deepResearch: false,
      workspaceFileCount: params.workspaceFileCount ?? 0,
    })
  ) {
    return {
      kind: 'autonomous_task',
      cleanedTranscript,
      language,
    };
  }

  return {
    kind: 'conversation',
    cleanedTranscript,
    language,
  };
}
