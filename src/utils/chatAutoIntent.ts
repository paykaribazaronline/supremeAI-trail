import type {
  ChatAttachment,
  KnowledgeDoc,
  ModelDetail,
  PlanTier,
  PlatformConfig,
  UserRole,
  WorkbenchThinkingLevel,
} from '../types';

export interface SmartIntentResult {
  enableDeepResearch: boolean;
  enableSearchGrounding: boolean;
  enableProjectBuilder: boolean;
  enableLiveArtifactSync: boolean;
  enableJsonOutput: boolean;
  enableKnowledgeGrounding: boolean;
  enableRag: boolean;
  enableAgentLoop: boolean;
  enableMoaVerify: boolean;
  recommendedThinkingLevel: WorkbenchThinkingLevel;
  recommendedModelId?: string;
  matchedDocIds: string[];
  matchedDocs: KnowledgeDoc[];
  signals: string[];
}

export interface ParseSmartIntentInput {
  promptText: string;
  attachment?: ChatAttachment;
  attachments?: ChatAttachment[];
  knowledgeDocs?: KnowledgeDoc[];
  enableKnowledgeGroundingPref?: boolean;
}

const DEEP_RESEARCH_RE =
  /\b(deep\s+research|comprehensive\s+report|in-depth\s+analysis|literature\s+review|market\s+research|multi-source\s+report)\b/i;
const SEARCH_RE =
  /\b(latest|today|current|news|price|weather|stock|score|202[5-9]|search\s+the\s+web|live\s+web|recent|who\s+won|release\s+notes)\b/i;
const PROJECT_BUILD_RE =
  /\b(build\s+an?\s+(?:app|website|dashboard|game|tool|calculator|portfolio|landing\s+page|ui|project)|create\s+an?\s+(?:react|html|web|python|node)\s+(?:app|site|project|game|dashboard)|full-stack|interactive\s+demo)\b/i;
const CODE_ARTIFACT_RE =
  /\b(code|component|script|function|html|css|svg|mermaid|diagram|chart|algorithm|sql|dockerfile)\b/i;
const JSON_OUTPUT_RE = /\b(return\s+(?:only\s+)?json|strict\s+json|json\s+schema|json\s+format)\b/i;
const COMPLEX_REASONING_RE =
  /\b(prove|derive|architecture|distributed|optimize|benchmark|security\s+audit|root\s+cause|debug\s+complex|step\s+by\s+step)\b/i;

export function parseSmartIntent(input: ParseSmartIntentInput): SmartIntentResult {
  const prompt = String(input.promptText || '').trim();
  const docs = input.knowledgeDocs || [];
  const signals: string[] = [];

  const enableDeepResearch = DEEP_RESEARCH_RE.test(prompt);
  if (enableDeepResearch) signals.push('deep_research');

  const enableJsonOutput = JSON_OUTPUT_RE.test(prompt);
  if (enableJsonOutput) signals.push('json_output');

  const enableProjectBuilder = PROJECT_BUILD_RE.test(prompt);
  if (enableProjectBuilder) signals.push('project_builder');

  const enableLiveArtifactSync = enableProjectBuilder || CODE_ARTIFACT_RE.test(prompt);
  if (enableLiveArtifactSync && !enableProjectBuilder) signals.push('artifact_sync');

  const enableSearchGrounding = !enableJsonOutput && !enableDeepResearch && SEARCH_RE.test(prompt);
  if (enableSearchGrounding) signals.push('search_grounding');

  const enableAgentLoop = enableProjectBuilder;
  const enableMoaVerify = COMPLEX_REASONING_RE.test(prompt) && prompt.length > 160;

  let recommendedThinkingLevel: WorkbenchThinkingLevel = 'MEDIUM';
  if (enableDeepResearch || COMPLEX_REASONING_RE.test(prompt)) {
    recommendedThinkingLevel = 'HIGH';
  } else if (prompt.length < 60 && !enableProjectBuilder && !input.attachment) {
    recommendedThinkingLevel = 'LOW';
  }

  const matchedDocIds: string[] = [];
  const matchedDocs: KnowledgeDoc[] = [];
  if (input.enableKnowledgeGroundingPref !== false && docs.length > 0 && prompt.length > 4) {
    const lower = prompt.toLowerCase();
    for (const doc of docs) {
      const titleTokens = doc.title
        .toLowerCase()
        .split(/[^a-z0-9\u0980-\u09FF]+/)
        .filter((tok) => tok.length >= 3);
      if (titleTokens.some((tok) => lower.includes(tok))) {
        matchedDocIds.push(doc.id);
        matchedDocs.push(doc);
      }
    }
  }

  return {
    enableDeepResearch,
    enableSearchGrounding,
    enableProjectBuilder,
    enableLiveArtifactSync,
    enableJsonOutput,
    enableKnowledgeGrounding: matchedDocIds.length > 0,
    enableRag: matchedDocIds.length > 0,
    enableAgentLoop,
    enableMoaVerify,
    recommendedThinkingLevel,
    matchedDocIds,
    matchedDocs,
    signals,
  };
}

export function resolveThinkingParams(level: WorkbenchThinkingLevel): {
  thinkingLevel: WorkbenchThinkingLevel;
  reasoningEffort: 'low' | 'medium' | 'high';
  thinkingBudget: number;
  defaultThinkingBudget: number;
  highThinkingEnabled: boolean;
} {
  switch (level) {
    case 'LOW':
      return {
        thinkingLevel: 'LOW',
        reasoningEffort: 'low',
        thinkingBudget: 1024,
        defaultThinkingBudget: 1024,
        highThinkingEnabled: false,
      };
    case 'HIGH':
      return {
        thinkingLevel: 'HIGH',
        reasoningEffort: 'high',
        thinkingBudget: 8192,
        defaultThinkingBudget: 8192,
        highThinkingEnabled: true,
      };
    case 'XHIGH':
      return {
        thinkingLevel: 'XHIGH',
        reasoningEffort: 'high',
        thinkingBudget: 16384,
        defaultThinkingBudget: 16384,
        highThinkingEnabled: true,
      };
    case 'MEDIUM':
    default:
      return {
        thinkingLevel: 'MEDIUM',
        reasoningEffort: 'medium',
        thinkingBudget: 4096,
        defaultThinkingBudget: 4096,
        highThinkingEnabled: false,
      };
  }
}

const TIER_ORDER: Record<PlanTier, number> = { Free: 0, Pro: 1, Enterprise: 2 };

export function resolveAutoModel(params: {
  promptText: string;
  attachment?: ChatAttachment;
  models: ModelDetail[];
  platformConfig?: Partial<PlatformConfig>;
  userTier?: PlanTier | string;
  currentRole?: UserRole;
  fallbackModel: ModelDetail;
}): ModelDetail {
  const { promptText, attachment, models, platformConfig, userTier = 'Free', currentRole, fallbackModel } = params;
  if (!models || models.length === 0) return fallbackModel;

  const isAdmin = currentRole === 'admin';
  const tierRank = TIER_ORDER[(userTier as PlanTier) || 'Free'] ?? 0;
  const policies = platformConfig?.modelPolicies || {};

  const allowed = models.filter((m) => {
    const policy = policies[m.id];
    if (policy && policy.enabled === false) return false;
    if (isAdmin) return true;
    const reqTier = (policy?.minTier || (m.tier === 'advanced' ? 'Pro' : 'Free')) as PlanTier;
    return (TIER_ORDER[reqTier] ?? 0) <= tierRank;
  });

  const pool = allowed.length > 0 ? allowed : models;

  if (attachment?.mimeType?.startsWith('image/')) {
    const visionModel = pool.find((m) => /gemini|vision|gpt-4o|claude|supreme/i.test(m.id));
    if (visionModel) return visionModel;
  }

  const isComplex = COMPLEX_REASONING_RE.test(promptText) || PROJECT_BUILD_RE.test(promptText);
  if (isComplex) {
    const proModel = pool.find((m) => m.tier === 'advanced' || /pro|deep|sonnet|o1|o3|r1|reasoning/i.test(m.id));
    if (proModel) return proModel;
  }

  const defaultId = platformConfig?.defaultModelId;
  if (defaultId) {
    const configured = pool.find((m) => m.id === defaultId);
    if (configured) return configured;
  }

  const fastDefault = pool.find((m) => /flash|auto|core/i.test(m.id));
  return fastDefault || pool[0] || fallbackModel;
}
