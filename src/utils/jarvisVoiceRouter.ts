import type { AppLanguage, KnowledgeDoc } from '../types';
import {
  detectDirectDashboardActionWithPayload,
  detectPromptLanguage,
  type DashboardActionMatch,
} from '../services/intentOrchestrator';

export type JarvisVoiceClassification =
  | {
      kind: 'dashboard_action';
      cleanedTranscript: string;
      language: 'en' | 'bn' | 'banglish';
      dashboardMatch: DashboardActionMatch;
    }
  | {
      kind: 'chat' | 'autonomous_task';
      cleanedTranscript: string;
      language: 'en' | 'bn' | 'banglish';
      dashboardMatch?: DashboardActionMatch;
    };

export function computeJarvisToggleState(
  currentlyEnabled: boolean,
  currentlyLiveVoiceOpen: boolean
): {
  nextJarvisEnabled: boolean;
  nextLiveVoiceOpen: boolean;
  action: 'enable' | 'disable';
} {
  if (currentlyEnabled || currentlyLiveVoiceOpen) {
    return {
      nextJarvisEnabled: false,
      nextLiveVoiceOpen: false,
      action: 'disable',
    };
  }
  return {
    nextJarvisEnabled: true,
    nextLiveVoiceOpen: true,
    action: 'enable',
  };
}

export function classifySpokenJarvisCommand(params: {
  transcript: string;
  isAdmin?: boolean;
  workspaceFileCount?: number;
  knowledgeDocs?: ReadonlyArray<KnowledgeDoc>;
  language?: AppLanguage;
}): JarvisVoiceClassification {
  const cleanedTranscript = String(params.transcript || '').trim();
  const lower = cleanedTranscript.toLowerCase();
  const language = detectPromptLanguage(cleanedTranscript);

  const direct = detectDirectDashboardActionWithPayload(cleanedTranscript, Boolean(params.isAdmin));
  if (direct.action !== 'none') {
    return {
      kind: 'dashboard_action',
      cleanedTranscript,
      language,
      dashboardMatch: direct,
    };
  }

  if (
    /\b(build|create|generate|make|write a complete|deep research|analyze and fix)\b/i.test(lower)
  ) {
    return {
      kind: 'autonomous_task',
      cleanedTranscript,
      language,
    };
  }

  return {
    kind: 'chat',
    cleanedTranscript,
    language,
  };
}
