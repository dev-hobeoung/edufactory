// docs/API.md 계약 그대로

// ── 0. 인증 ──
export type Role = 'ADMIN' | 'EDITOR';
export type User = { id: string; email: string; name: string; role: Role };
export type LoginResult = { token: string; user: User };
export type UserInput = { email: string; name: string; password: string; role: Role };

// ── 1. 라벨 ──
export type Label = {
  id: string;
  group: string;
  name: string;
  color: string | null;
  description: string | null;
  materialCount: number;
  chunkCount: number;
};
export type LabelRef = { id: string; group: string; name: string; color: string | null };
export type LabelInput = { group: string; name: string; color?: string | null; description?: string | null };

// ── 2. 자료 ──
export type MaterialKind = 'EXAM' | 'WORKSHEET' | 'TEXTBOOK' | 'NOTE' | 'REFERENCE' | 'OTHER';
export type MaterialStatus = 'QUEUED' | 'EXTRACTING' | 'STRUCTURING' | 'EMBEDDING' | 'READY' | 'FAILED';
export type SourceType = 'PDF' | 'DOCX' | 'TEXT' | 'MARKDOWN' | 'PASTE';
export type ChunkType = 'QUESTION' | 'PASSAGE' | 'CONCEPT' | 'EXPLANATION' | 'EXAMPLE' | 'SECTION' | 'OTHER';
export type QuestionType =
  | 'MULTIPLE_CHOICE'
  | 'MULTI_SELECT'
  | 'TRUE_FALSE'
  | 'SHORT_ANSWER'
  | 'FILL_BLANK'
  | 'ESSAY'
  | 'MATCHING'
  | 'ORDERING'
  | 'FLASHCARD';

export type MaterialOrigin = 'PAST' | 'MOCK' | 'INHOUSE' | 'EXTERNAL';
export type DifficultyBasis = 'MEASURED' | 'PROXY' | 'MANUAL';
export type DifficultyLevel = 'HARD' | 'MEDIUM' | 'EASY';
export type Difficulty = {
  level: DifficultyLevel | null;
  rate: number | null;
  n: number | null;
  basis: DifficultyBasis | null;
};

export type MaterialSummary = {
  id: string;
  title: string;
  kind: MaterialKind;
  description: string | null;
  sourceType: SourceType;
  fileName: string | null;
  fileSize: number | null;
  isExam: boolean;
  status: MaterialStatus;
  statusMessage: string | null;
  error: string | null;
  labels: LabelRef[];
  chunkCount: number;
  embeddedCount: number;
  scoreSetCount: number;
  structuredBy: 'AI' | 'RULE' | null;
  origin: MaterialOrigin | null;
  examYear: number | null;
  difficulty: Difficulty | null;
  excludedFromRetrieval: boolean;
  retrievalUseCount: number;
  retrievalCiteCount: number;
  createdAt: string;
  updatedAt: string;
};
export type Choice = { label: string; text: string };
export type ChunkLabel = LabelRef & { source: 'MANUAL' | 'AI' };
export type Chunk = {
  id: string;
  materialId: string;
  seq: number;
  chunkType: ChunkType;
  title: string | null;
  position: string | null;
  itemNo: string | null;
  questionType: QuestionType | null;
  content: string;
  choices: Choice[];
  answer: string | null;
  explanation: string | null;
  score: number | null;
  tags: string[];
  pageFrom: number | null;
  pageTo: number | null;
  labels: ChunkLabel[];
  embedded: boolean;
  stat: ItemStat | null;
  difficulty: { rate: number | null; basis: DifficultyBasis | null } | null;
};
export type MaterialDetail = MaterialSummary & { chunks: Chunk[] };
export type SearchHit = {
  chunk: Chunk;
  materialId: string;
  materialTitle: string;
  materialLabels: LabelRef[];
  similarity: number;
};
export type ChunkInput = {
  chunkType: ChunkType;
  title: string | null;
  position: string | null;
  itemNo: string | null;
  questionType: QuestionType | null;
  content: string;
  choices: Choice[];
  answer: string | null;
  explanation: string | null;
  score: number | null;
  tags: string[];
  labelIds: string[];
};
export type DifficultyMode = 'AUTO' | 'MANUAL';
export type MaterialPatch = {
  title?: string;
  kind?: MaterialKind;
  description?: string | null;
  labelIds?: string[];
  isExam?: boolean;
  origin?: MaterialOrigin | null;
  examYear?: number | null;
  difficultyMode?: DifficultyMode;
  difficultyManual?: DifficultyLevel | null;
  excludedFromRetrieval?: boolean;
};
export type MaterialQuery = {
  q?: string;
  labelIds?: string[];
  kind?: MaterialKind | '';
  exam?: boolean;
  status?: MaterialStatus | '';
  origin?: MaterialOrigin | '';
  yearFrom?: number | null;
  yearTo?: number | null;
  level?: DifficultyLevel | '';
  excluded?: boolean;
};
export type UploadInput = {
  file: File | null;
  text: string | null;
  title: string;
  kind: MaterialKind;
  description: string | null;
  labelIds: string[];
  isExam: boolean;
  autoLabel: boolean;
  origin: MaterialOrigin | null;
  examYear: number | null;
  difficultyMode: DifficultyMode;
  difficultyManual: DifficultyLevel | null;
};
export type SearchInput = {
  query: string;
  labelIds?: string[];
  materialIds?: string[];
  chunkTypes?: ChunkType[];
  examOnly?: boolean;
  limit?: number;
};

// ── 3. 시험·성적 ──
export type ItemStat = {
  chunkId: string;
  itemNo: string | null;
  maxScore: number;
  n: number;
  avgRate: number;
  fullRate: number;
  zeroRate: number;
  discrimination: number | null;
  choiceDist: { response: string; count: number; correct: boolean }[];
  smallSample: boolean;
};
export type ExamStat = {
  n: number;
  maxTotal: number;
  mean: number;
  std: number | null;
  meanRate: number;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
  histogram: { from: number; to: number; count: number }[];
};
export type ScoreSet = {
  id: string;
  materialId: string;
  name: string;
  takenOn: string | null;
  note: string | null;
  studentCount: number;
  createdAt: string;
};
export type ScoreSetInput = { name: string; takenOn?: string | null; note?: string | null };
export type ExamItem = {
  chunkId: string;
  itemNo: string | null;
  questionType: QuestionType | null;
  maxScore: number;
  answer: string | null;
  preview: string;
  stat: ItemStat | null;
};
export type ExamSummary = {
  material: MaterialSummary;
  itemCount: number;
  maxTotal: number;
  scoreSetCount: number;
  n: number;
  meanRate: number | null;
};
export type ExamDetail = { material: MaterialSummary; items: ExamItem[]; scoreSets: ScoreSet[]; stat: ExamStat | null };
export type ScoreMode = 'SCORE' | 'RESPONSE';
export type ScoreEntries = {
  items: ExamItem[];
  rows: { studentKey: string; values: Record<string, { score: number | null; response: string | null }> }[];
};
export type ScoreEntriesInput = {
  mode: ScoreMode;
  rows: { studentKey: string; values: Record<string, string | null> }[];
};
export type ImportResult = { imported: number; unknownColumns: string[]; warnings: string[] };

// ── 4. 컨텍스트 규칙 ──
export type RuleField = 'labels' | 'outputKind' | 'questionTypes' | 'materials' | 'audience' | 'request' | 'agent' | 'category';
export type RuleOp = 'any' | 'all' | 'none';
export type RuleClause = { field: RuleField; op: RuleOp; values: string[] };
export type RuleCondition = { match: 'ALL' | 'ANY'; clauses: RuleClause[] };
export type RuleRetrieval = { query: string | null; labelIds: string[]; chunkTypes: ChunkType[]; topK: number };
export type RuleInjection = {
  instruction: string | null;
  materialIds: string[];
  retrieval: RuleRetrieval | null;
  maxChars: number;
};
export type ContextRule = {
  id: string;
  name: string;
  description: string | null;
  enabled: boolean;
  priority: number;
  condition: RuleCondition;
  injection: RuleInjection;
  /** 조건이 어떤 카테고리의 라벨 집합과 같으면 그 카테고리 id (컨텍스트로 옮기기 제안) */
  matchingCategoryId: string | null;
  createdAt: string;
  updatedAt: string;
};
export type ContextRuleInput = Omit<ContextRule, 'id' | 'createdAt' | 'updatedAt' | 'matchingCategoryId'>;
export type AppliedRule = { id: string; name: string; materialCount: number; chunkCount: number; chars: number };
export type RulePreview = { applied: AppliedRule[]; block: string | null };

// ── 5. 작업실 ──
export type OutputKind = 'EXAM' | 'QUIZ' | 'WORKSHEET' | 'LESSON_NOTE' | 'SUMMARY' | 'FLASHCARDS' | 'EXPLANATION' | 'OTHER';
export type Conditions = {
  outputKind: OutputKind | null;
  labelIds: string[];
  materialIds: string[];
  questionTypes: QuestionType[];
  itemCount: number | null;
  totalScore: number | null;
  targetCorrectRate: number | null;
  audience: string | null;
  creativity: number | null;
  extra: string | null;
};
export const EMPTY_CONDITIONS: Conditions = {
  outputKind: null,
  labelIds: [],
  materialIds: [],
  questionTypes: [],
  itemCount: null,
  totalScore: null,
  targetCorrectRate: null,
  audience: null,
  creativity: null,
  extra: null,
};

/** 서버가 일부 필드를 빼고 보내도 화면이 깨지지 않게 채운다 */
export function normalizeConditions(c: Partial<Conditions> | null | undefined): Conditions {
  return {
    ...EMPTY_CONDITIONS,
    ...(c ?? {}),
    labelIds: c?.labelIds ?? [],
    materialIds: c?.materialIds ?? [],
    questionTypes: c?.questionTypes ?? [],
  };
}

export type ToolStep = {
  id: string;
  name: string;
  label: string;
  status: 'started' | 'done' | 'error';
  summary: string | null;
};
export type Turn = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  thinking: string | null;
  tools: ToolStep[];
  context: AppliedRule[];
  /** 이 턴에 적용된 근거 지식 (옛 행에는 없을 수 있다 → []) */
  knowledge: RetrievedItem[];
  documentVersions: number[];
  conditions: Conditions | null;
  stopped: boolean;
  createdAt: string;
};
export type ConversationSummary = {
  id: string;
  title: string;
  archived: boolean;
  conditions: Conditions;
  documentId: string | null;
  currentVersion: number | null;
  costUsd: number;
  agentId: string | null;
  agentSeq: number | null;
  agentName: string | null;
  agentType: AgentType | null;
  sessionNo: number | null;
  contextSnapshot: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
};
export type DonePayload = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUsd: number;
  conversationCostUsd: number;
  monthCostUsd: number;
  stopReason: string;
  contextSnapshot?: Record<string, unknown> | null;
  knowledgeTokens?: number | null;
};

// ── 6. 산출물 ──
export type Criterion = { text: string; score: number };
export type Item = {
  number: string;
  type: QuestionType;
  stem: string;
  choices: Choice[];
  answer: string;
  explanation: string | null;
  score: number | null;
  criteria: Criterion[];
  difficulty: number | null;
  tags: string[];
  sourceRefs: string[];
};
export type Section = { title: string | null; body: string | null; items: Item[] };
export type EvidenceKind = 'chunk' | 'item_stat' | 'exam_stat' | 'rule' | 'material' | 'web';
export type Evidence = { kind: EvidenceKind; ref: string; summary: string };
export type DocPayload = {
  title: string;
  kind: OutputKind;
  audience: string | null;
  summary: string | null;
  instructions: string | null;
  sections: Section[];
  evidence: Evidence[];
  changeNote: string | null;
};
export type SimilarHit = {
  itemNumber: string;
  chunkId: string;
  materialId: string;
  materialTitle: string;
  position: string | null;
  similarity: number;
};
export type Confidence = 'HIGH' | 'MEDIUM' | 'LOW' | 'NONE';
export type ItemPrediction = {
  itemNumber: string;
  expectedRate: number | null;
  confidence: Confidence;
  neighbors: {
    chunkId: string;
    materialTitle: string;
    position: string | null;
    similarity: number;
    n: number;
    avgRate: number;
  }[];
};
export type DocumentVersion = {
  documentId: string;
  version: number;
  payload: DocPayload;
  warnings: string[];
  similar: SimilarHit[];
  prediction: ItemPrediction[];
  createdAt: string;
};
export type DocumentStatus = 'DRAFT' | 'FINAL' | 'ARCHIVED';
export type DocumentSummary = {
  id: string;
  conversationId: string | null;
  title: string;
  kind: OutputKind;
  status: DocumentStatus;
  currentVersion: number;
  itemCount: number;
  totalScore: number | null;
  maxSimilarity: number | null;
  agentSeq: number | null;
  agentName: string | null;
  sessionNo: number | null;
  updatedAt: string;
};
export type DocumentDetail = DocumentSummary & { versions: DocumentVersion[] };

// ── 7. 설정·시스템 ──
export type KnowledgeSettings = {
  enabled: boolean;
  topK: number;
  minSimilarity: number;
  perSource: number;
  blockTokenCap: number;
  originWeights: Record<string, number>;
  memoAutoSummary: boolean;
  contextCaps: { l0l1: number; l2: number; l3memo: number };
  difficultyBands: { hardBelow: number; easyAbove: number };
};
export type Settings = {
  model: 'claude-opus-5-5' | 'claude-sonnet-5-5';
  effort: 'low' | 'medium' | 'high' | 'xhigh';
  similarityWarn: number;
  maxToolCalls: number;
  monthlyBudgetUsd: number;
  knowledge: KnowledgeSettings;
  /** 출처별 인용률 (읽기 전용 힌트) */
  originCiteRates: Record<string, number | null>;
};
export const DEFAULT_KNOWLEDGE_SETTINGS: KnowledgeSettings = {
  enabled: true,
  topK: 8,
  minSimilarity: 0.3,
  perSource: 3,
  blockTokenCap: 4000,
  originWeights: { PAST: 1, MOCK: 1, INHOUSE: 1, EXTERNAL: 1 },
  memoAutoSummary: true,
  contextCaps: { l0l1: 6000, l2: 3000, l3memo: 3000 },
  difficultyBands: { hardBelow: 0.4, easyAbove: 0.7 },
};
/** 서버가 지식 설정을 빼고 보내도 폼이 깨지지 않게 채운다 */
export function normalizeSettings(s: Settings): Settings {
  const k = s.knowledge ?? DEFAULT_KNOWLEDGE_SETTINGS;
  return {
    ...s,
    knowledge: {
      ...DEFAULT_KNOWLEDGE_SETTINGS,
      ...k,
      originWeights: { ...DEFAULT_KNOWLEDGE_SETTINGS.originWeights, ...(k.originWeights ?? {}) },
      contextCaps: { ...DEFAULT_KNOWLEDGE_SETTINGS.contextCaps, ...(k.contextCaps ?? {}) },
      difficultyBands: { ...DEFAULT_KNOWLEDGE_SETTINGS.difficultyBands, ...(k.difficultyBands ?? {}) },
    },
    originCiteRates: s.originCiteRates ?? {},
  };
}
export type Usage = {
  monthCostUsd: number;
  monthBudgetUsd: number;
  byPurpose: { purpose: 'chat' | 'structure' | 'embedding'; costUsd: number }[];
  daily: { day: string; costUsd: number }[];
};
export type SystemStatus = {
  db: { ok: boolean; error: string | null };
  claude: { configured: boolean; model: string };
  embedding: { provider: 'voyage' | 'local'; model: string; dimension: number };
  counts: {
    materials: number;
    chunks: number;
    embedded: number;
    labels: number;
    rules: number;
    documents: number;
    scoreSets: number;
    agents: number;
    contexts: number;
    categories: number;
  };
};

// ── 8. 에이전트 · 컨텍스트 · 카테고리 ──
export type AgentType = 'MAKER' | 'GRADER';
export type ContextLayer = 'COMMON' | 'ROLE' | 'CATEGORY' | 'AGENT';
export type AgentStatus = 'ACTIVE' | 'ARCHIVED';

export type KnowledgeScope = {
  labelIds?: string[] | null;
  kinds?: string[] | null;
  origins?: string[] | null;
  yearFrom?: number | null;
  yearTo?: number | null;
  scoredFirst?: boolean | null;
  chunkTypes?: string[] | null;
  topK?: number | null;
  minSimilarity?: number | null;
  perSource?: number | null;
};
export const EMPTY_SCOPE: KnowledgeScope = {};

export type ContextLayerRef = { contextId: string; name: string; version: number; tokenCount: number; hasDraft: boolean };
export type AgentCategoryRef = { id: string; name: string; labels: LabelRef[] };
export type AgentLastSession = {
  id: string;
  sessionNo: number;
  title: string;
  documentVersion: number | null;
  updatedAt: string;
};
export type AgentSummary = {
  id: string;
  seq: number;
  name: string;
  type: AgentType;
  category: AgentCategoryRef | null;
  contextLayers: number;
  sessionCount: number;
  memoCount: number;
  lastSession: AgentLastSession | null;
  runningSessionIds: string[];
  model: string | null;
  effort: string | null;
  costUsd: number;
  status: AgentStatus;
  createdAt: string;
  updatedAt: string;
};
export type MemoKind = 'SESSION_SUMMARY' | 'MANUAL' | 'IMPORTED';
export type Memo = {
  id: string;
  agentId: string;
  sessionId: string | null;
  sessionNo: number | null;
  kind: MemoKind;
  content: string;
  tokenCount: number;
  pinned: boolean;
  status: 'ACTIVE' | 'RETIRED';
  createdAt: string;
  updatedAt: string;
};
export type AgentDetail = AgentSummary & {
  knowledgeScope: { effective: KnowledgeScope; own: KnowledgeScope; inherited: KnowledgeScope };
  context: {
    L0: ContextLayerRef | null;
    L1: ContextLayerRef | null;
    L2: ContextLayerRef | null;
    L3: ContextLayerRef | null;
  };
  memos: Memo[];
  rules: { id: string; name: string; priority: number }[];
};
export type AgentCreateInput = {
  name: string;
  type: AgentType;
  categoryId?: string | null;
  individualContext: string;
  knowledgeScope?: KnowledgeScope | null;
  model?: string | null;
  effort?: string | null;
  importMemoFromAgentId?: string | null;
  createFirstSession?: boolean;
};
export type AgentPatch = {
  name?: string;
  knowledgeScope?: KnowledgeScope | null;
  model?: string | null;
  effort?: string | null;
  status?: AgentStatus;
};
export type AgentQuery = { status?: AgentStatus | ''; q?: string; categoryId?: string; type?: AgentType | '' };
export type MemoInput = { content: string; pinned?: boolean };
export type MemoPatch = { content?: string; pinned?: boolean; status?: 'ACTIVE' | 'RETIRED' };

export type Category = {
  id: string;
  name: string;
  description: string | null;
  labelIds: string[];
  labels: LabelRef[];
  defaultConditions: Conditions | null;
  knowledgeScope: KnowledgeScope;
  contextId: string;
  activeVersion: number;
  tokenCount: number;
  agentCount: number;
  status: AgentStatus;
  createdAt: string;
  updatedAt: string;
};
export type CategoryInput = {
  name: string;
  labelIds: string[];
  description?: string | null;
  defaultConditions?: Conditions | null;
  knowledgeScope?: KnowledgeScope | null;
};

export type ContextNode = {
  contextId: string;
  layer: ContextLayer;
  role: AgentType | null;
  name: string;
  activeVersion: number;
  tokenCount: number;
  hasDraft: boolean;
  categoryId: string | null;
  agentId: string | null;
  agentSeq: number | null;
  agentCount: number | null;
  memoCount: number | null;
};
export type ContextTree = { common: ContextNode | null; roles: ContextNode[]; categories: ContextNode[]; agents: ContextNode[] };
export type ContextVersionStatus = 'DRAFT' | 'ACTIVE' | 'SUPERSEDED';
export type ContextVersion = {
  id: string;
  contextId: string;
  version: number;
  status: ContextVersionStatus;
  tokenCount: number;
  changeNote: string | null;
  content: string | null;
  createdBy: string | null;
  createdAt: string;
  activatedAt: string | null;
};
export type ContextSuggestion = { type: 'rule' | 'insight'; id: string; text: string };
export type ContextDetail = ContextNode & {
  versions: ContextVersion[];
  usedBy: { agentId: string; seq: number; name: string; runningSessions: number }[];
  caps: { limit: number; warnAt: number };
  suggestions: ContextSuggestion[];
};
export type ActivateResult = { activeVersion: number; affectedAgents: number; runningSessions: number };
export type DiffLine = { type: 'same' | 'add' | 'del'; text: string };
export type AssembledBlock = { layer: ContextLayer; name: string; version: number; tokens: number; cacheBreak: boolean };
export type AssembledPreview = { blocks: AssembledBlock[]; totalTokens: number };
export type RawContext = { blocks: { layer: ContextLayer; text: string }[] };

// ── 9. 지식 · 인사이트 ──
export type RetrievedItem = {
  ref: string;
  origin: MaterialOrigin | null;
  materialId: string | null;
  materialTitle: string;
  position: string | null;
  chunkType: string;
  difficulty: Difficulty | null;
  score: number;
  pinned: boolean;
  excerpt: string;
};
export type KnowledgeStats = {
  materials: { total: number; byKind: Record<string, number>; byOrigin: Record<string, number> };
  chunks: number;
  embedded: number;
  scoredItems: number;
  scoreSets: number;
  respondents: number;
  difficultyCoverage: { measured: number; proxy: number; manual: number; none: number };
  originCoverage: { withOrigin: number; total: number };
  weekApplied: number;
  weekCiteRate: number | null;
};
export type KnowledgeHit = {
  ref: string;
  origin: MaterialOrigin | null;
  materialId: string;
  materialTitle: string;
  position: string | null;
  chunkType: string;
  excerpt: string;
  similarity: number;
  score: number;
  difficulty: Difficulty | null;
  labels: string[];
  useCount: number;
  citeCount: number;
};
export type KnowledgeSearchResult = {
  hits: KnowledgeHit[];
  excluded: { belowMin: number; perSourceCap: number };
  tookMs: number;
  candidates: number;
};
export type KnowledgeSearchInput = {
  query: string;
  agentId?: string | null;
  scope?: KnowledgeScope | null;
  topK?: number | null;
  minSimilarity?: number | null;
};
export type InsightLabelRate = {
  label: LabelRef;
  itemCount: number;
  n: number;
  avgRate: number;
  p25: number | null;
  p75: number | null;
};
export type InsightItem = {
  materialId: string;
  materialTitle: string;
  chunkId: string;
  itemNo: string | null;
  questionType: string | null;
  maxScore: number;
  avgRate: number;
  fullRate: number;
  discrimination: number | null;
  n: number;
  preview: string;
  smallSample: boolean;
};
export type InsightLabelQuery = { labelIds?: string[]; categoryId?: string; yearFrom?: number | null; yearTo?: number | null };
export type InsightItemQuery = {
  labelIds?: string[];
  rateMin?: number | null;
  rateMax?: number | null;
  minDiscrimination?: number | null;
  minN?: number | null;
  sort?: string;
  limit?: number;
};
