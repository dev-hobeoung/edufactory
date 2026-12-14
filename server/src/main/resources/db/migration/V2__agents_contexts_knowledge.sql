-- 에이전트 · 컨텍스트 계층 · 카테고리 · 지식 속성 (EduFactory 개편)
-- 컨텍스트 4층: COMMON(L0) → ROLE(L1 제작/채점) → CATEGORY(L2) → AGENT(L3 + 메모). 세션 = ef_conversation(+agent_id, session_no).

-- 카테고리: 라벨 집합 + L2 컨텍스트 + 기본 조건 + 지식 검색 기본 범위
CREATE TABLE ef_category (
  id                 uuid PRIMARY KEY,
  name               text NOT NULL UNIQUE,
  description        text,
  label_ids          uuid[] NOT NULL DEFAULT '{}',
  default_conditions jsonb NOT NULL DEFAULT '{}',
  knowledge_scope    jsonb NOT NULL DEFAULT '{}',
  sort_order         int NOT NULL DEFAULT 0,
  status             text NOT NULL DEFAULT 'ACTIVE',
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

-- 에이전트: 제작자(MAKER) / 채점자(GRADER). seq 는 생성 순 번호(①②③), 이관 에이전트는 0
CREATE TABLE ef_agent (
  id              uuid PRIMARY KEY,
  seq             int NOT NULL,
  name            text NOT NULL,
  agent_type      text NOT NULL,
  category_id     uuid REFERENCES ef_category (id) ON DELETE SET NULL,
  knowledge_scope jsonb NOT NULL DEFAULT '{}',
  model           text,
  effort          text,
  status          text NOT NULL DEFAULT 'ACTIVE',
  created_by      uuid REFERENCES ef_user (id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ef_agent_seq_idx ON ef_agent (seq) WHERE seq > 0;

-- 컨텍스트: 층마다 하나 (부분 유니크). 본문은 버전 테이블에
CREATE TABLE ef_context (
  id             uuid PRIMARY KEY,
  layer          text NOT NULL,
  role           text,
  category_id    uuid REFERENCES ef_category (id) ON DELETE CASCADE,
  agent_id       uuid REFERENCES ef_agent (id) ON DELETE CASCADE,
  name           text NOT NULL,
  active_version int NOT NULL DEFAULT 0,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ef_context_common_idx   ON ef_context ((1)) WHERE layer = 'COMMON';
CREATE UNIQUE INDEX ef_context_role_idx     ON ef_context (role) WHERE layer = 'ROLE';
CREATE UNIQUE INDEX ef_context_category_idx ON ef_context (category_id) WHERE layer = 'CATEGORY';
CREATE UNIQUE INDEX ef_context_agent_idx    ON ef_context (agent_id) WHERE layer = 'AGENT';

CREATE TABLE ef_context_version (
  id           uuid PRIMARY KEY,
  context_id   uuid NOT NULL REFERENCES ef_context (id) ON DELETE CASCADE,
  version      int NOT NULL,
  content      text NOT NULL,
  change_note  text,
  token_count  int NOT NULL DEFAULT 0,
  status       text NOT NULL DEFAULT 'DRAFT',
  source       jsonb,
  created_by   uuid REFERENCES ef_user (id) ON DELETE SET NULL,
  activated_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (context_id, version)
);
CREATE UNIQUE INDEX ef_context_draft_idx ON ef_context_version (context_id) WHERE status = 'DRAFT';

-- 에이전트 메모: 세션 요약(자동) · 직접 추가 · 다른 에이전트에서 가져옴. L3 뒤에 <agent_memo> 로 붙는다
CREATE TABLE ef_agent_memo (
  id            uuid PRIMARY KEY,
  agent_id      uuid NOT NULL REFERENCES ef_agent (id) ON DELETE CASCADE,
  session_id    uuid REFERENCES ef_conversation (id) ON DELETE SET NULL,
  kind          text NOT NULL,
  content       text NOT NULL,
  token_count   int NOT NULL DEFAULT 0,
  pinned        boolean NOT NULL DEFAULT false,
  status        text NOT NULL DEFAULT 'ACTIVE',
  imported_from uuid,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ef_agent_memo_session_idx ON ef_agent_memo (agent_id, session_id) WHERE kind = 'SESSION_SUMMARY';

-- 세션 = 기존 대화
ALTER TABLE ef_conversation ADD COLUMN agent_id uuid REFERENCES ef_agent (id) ON DELETE SET NULL;
ALTER TABLE ef_conversation ADD COLUMN session_no int;
ALTER TABLE ef_conversation ADD COLUMN context_snapshot jsonb;
CREATE UNIQUE INDEX ef_conversation_session_idx ON ef_conversation (agent_id, session_no) WHERE agent_id IS NOT NULL;
CREATE INDEX ef_conversation_agent_idx ON ef_conversation (agent_id, updated_at DESC);

-- 지식 속성: 출처(기출 PAST · 모의 MOCK · 자체 INHOUSE · 외부 EXTERNAL) · 연도 · 난이도(실측 MEASURED · 추정 PROXY · 수동 MANUAL)
ALTER TABLE ef_material ADD COLUMN origin text;
ALTER TABLE ef_material ADD COLUMN exam_year int;
ALTER TABLE ef_material ADD COLUMN difficulty_rate double precision;
ALTER TABLE ef_material ADD COLUMN difficulty_n int;
ALTER TABLE ef_material ADD COLUMN difficulty_basis text;
ALTER TABLE ef_material ADD COLUMN difficulty_manual text;
ALTER TABLE ef_material ADD COLUMN excluded_from_retrieval boolean NOT NULL DEFAULT false;
ALTER TABLE ef_material ADD COLUMN retrieval_use_count int NOT NULL DEFAULT 0;
ALTER TABLE ef_material ADD COLUMN retrieval_cite_count int NOT NULL DEFAULT 0;
CREATE INDEX ef_material_origin_idx ON ef_material (origin, exam_year);

ALTER TABLE ef_chunk ADD COLUMN difficulty_rate double precision;
ALTER TABLE ef_chunk ADD COLUMN difficulty_basis text;
ALTER TABLE ef_chunk ADD COLUMN difficulty_updated_at timestamptz;

-- 요청마다 붙인 근거 지식 (인용 여부는 턴이 끝난 뒤 evidence.ref 와 대조)
CREATE TABLE ef_retrieval_log (
  message_id  uuid NOT NULL REFERENCES ef_message (id) ON DELETE CASCADE,
  ref         text NOT NULL,
  material_id uuid,
  origin      text,
  score       double precision,
  rank        int,
  cited       boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, ref)
);
CREATE INDEX ef_retrieval_log_material_idx ON ef_retrieval_log (material_id, created_at);

-- 채점자 에이전트의 채점 결과
CREATE TABLE ef_grading_result (
  id               uuid PRIMARY KEY,
  session_id       uuid NOT NULL REFERENCES ef_conversation (id) ON DELETE CASCADE,
  message_id       uuid,
  document_id      uuid REFERENCES ef_document (id) ON DELETE SET NULL,
  document_version int,
  submission_label text,
  total_score      numeric,
  max_score        numeric,
  result           jsonb NOT NULL,
  suggestions      jsonb NOT NULL DEFAULT '[]',
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ef_grading_result_session_idx ON ef_grading_result (session_id, created_at);
