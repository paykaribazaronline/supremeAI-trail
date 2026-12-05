import type {
  ChatAttachment,
  KnowledgeDoc,
  ModelDetail,
  PlanTier,
  PlatformConfig,
  WorkbenchThinkingLevel,
} from '../types';

export interface SmartIntentResult {
  enableProjectBuilder: boolean;
  enableLiveArtifactSync: boolean;
  enableSearchGrounding: boolean;
  enableDeepResearch: boolean;
  enableJsonOutput: boolean;
  enableRag: boolean;
  recommendedModelId: string;
  recommendedThinkingLevel: WorkbenchThinkingLevel;
  matchedKnowledgeDocIds: string[];
  reason: string;
}

export function parseSmartIntent(params: {
  promptText: string;
  attachment?: ChatAttachment | null;
  knowledgeDocs?: ReadonlyArray<KnowledgeDoc>;
  enableKnowledgeGroundingPref?: boolean;
}): SmartIntentResult {
  const text = String(params.promptText || '').trim();
  const lower = text.toLowerCase();

  const enableDeepResearch =
    /\b(deep research|comprehensive report|in-depth report|market research|literature review|গভীর গবেষণা)\b/i.test(
      lower
    );
  const enableJsonOutput =
    /\b(return json|json only|strict json|valid json|json schema|json format)\b/i.test(lower);
  const enableProjectBuilder =
    /\b(build|create|generate|make|scaffold|design|develop)\b[\s\S]{0,40}\b(app|website|web app|dashboard|landing page|game|tool|portfolio|calculator|todo|react|html|component|ui)\b/i.test(
      lower
    ) || /(অ্যাপ|ওয়েবসাইট|ওয়েবসাইট|ড্যাশবোর্ড|গেম)\s*(বানা|তৈরি|লিখ)/i.test(text);
  const enableLiveArtifactSync =
    enableProjectBuilder ||
    /\b(code|script|html|css|svg|chart|diagram|component|function|python|typescript|javascript)\b/i.test(
      lower
    );
  const enableSearchGrounding =
    !enableJsonOutput &&
    !enableDeepResearch &&
    /\b(latest|today|current|news|price|weather|score|2025|2026|live|who is|recent|search|web|আজকে|বর্তমান|সর্বশেষ|খবর)\b/i.test(
      lower
    );

  const docs = params.knowledgeDocs ?? [];
  const matchedKnowledgeDocIds =
    params.enableKnowledgeGroundingPref && docs.length > 0
      ? docs
          .filter((d) => {
            const title = String(d.title || '').toLowerCase();
            return title.length >= 3 && lower.includes(title);
          })
          .map((d) => d.id)
      : [];
  const enableRag =
    Boolean(params.enableKnowledgeGroundingPref && docs.length > 0) &&
    (matchedKnowledgeDocIds.length > 0 ||
      /\b(doc|docs|document|knowledge|pdf|uploaded|file|note|notes|ডকুমেন্ট|ফাইল)\b/i.test(lower));

  const isComplex =
    enableProjectBuilder ||
    enableDeepResearch ||
    text.length > 350 ||
    /\b(architect|refactor|optimize|proof|algorithm|debug|security|audit|analyze|compare)\b/i.test(
      lower
    );

  const recommendedModelId = enableDeepResearch
    ? 'supreme-deep'
    : enableSearchGrounding
      ? 'supremeai-web'
      : enableProjectBuilder || isComplex
        ? 'supreme-deep'
        : 'supreme-spark';

  const recommendedThinkingLevel: WorkbenchThinkingLevel =
    enableDeepResearch || enableProjectBuilder
      ? 'HIGH'
      : isComplex
        ? 'MEDIUM'
        : 'LOW';

  return {
    enableProjectBuilder,
    enableLiveArtifactSync,
    enableSearchGrounding,
    enableDeepResearch,
    enableJsonOutput,
    enableRag,
    recommendedModelId,
    recommendedThinkingLevel,
    matchedKnowledgeDocIds,
    reason: enableDeepResearch
      ? 'deep_research'
      : enableProjectBuilder
        ? 'project_builder'
        : enableSearchGrounding
          ? 'search_grounding'
          : 'general_chat',
  };
}

export function resolveAutoModel(params: {
  promptText: string;
  attachment?: ChatAttachment | null;
  models: ReadonlyArray<ModelDetail>;
  platformConfig?: PlatformConfig | null;
  userTier?: PlanTier | string;
  currentRole?: string;
  fallbackModel: ModelDetail;
}): ModelDetail {
  const intent = parseSmartIntent({
    promptText: params.promptText,
    attachment: params.attachment,
  });
  const byId = (id: string) => params.models.find((m) => m.id === id);

  if (params.attachment?.mimeType?.startsWith('image/')) {
    const visionModel =
      params.models.find((m) => m.capabilities?.includes('vision')) ??
      byId('supreme-deep') ??
      params.fallbackModel;
    if (visionModel) return visionModel;
  }

  const candidate = byId(intent.recommendedModelId);
  if (candidate) return candidate;
  return params.fallbackModel;
}

export function resolveThinkingParams(level: WorkbenchThinkingLevel | string | undefined): {
  highThinkingEnabled: boolean;
  reasoningEffort: 'low' | 'medium' | 'high';
  thinkingBudget: number;
} {
  const upper = String(level || 'MEDIUM').toUpperCase();
  if (upper === 'HIGH' || upper === 'MAX') {
    return { highThinkingEnabled: true, reasoningEffort: 'high', thinkingBudget: 8192 };
  }
  if (upper === 'LOW' || upper === 'NONE' || upper === 'OFF') {
    return { highThinkingEnabled: false, reasoningEffort: 'low', thinkingBudget: 1024 };
  }
  return { highThinkingEnabled: false, reasoningEffort: 'medium', thinkingBudget: 4096 };
}
