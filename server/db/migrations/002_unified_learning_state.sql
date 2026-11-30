CREATE TABLE IF NOT EXISTS user_curriculums (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_language TEXT NOT NULL,
  interest TEXT NOT NULL,
  title TEXT NOT NULL,
  cefr_level TEXT NOT NULL CHECK (cefr_level IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'archived')),
  topic_locked BOOLEAN NOT NULL DEFAULT TRUE,
  is_bonus BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_user_curriculums_active
  ON user_curriculums (user_id, target_language, status, updated_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_curriculums_one_active
  ON user_curriculums (user_id, target_language)
  WHERE status = 'active' AND is_bonus = FALSE;

CREATE TABLE IF NOT EXISTS curriculum_lessons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  curriculum_id UUID NOT NULL REFERENCES user_curriculums(id) ON DELETE CASCADE,
  sequence_number INTEGER NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  learning_objectives JSONB NOT NULL DEFAULT '[]'::jsonb,
  vocabulary JSONB NOT NULL DEFAULT '[]'::jsonb,
  grammar_targets JSONB NOT NULL DEFAULT '[]'::jsonb,
  conversation_milestones JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'ongoing', 'completed', 'skipped')),
  completion_score INTEGER NOT NULL DEFAULT 0 CHECK (completion_score BETWEEN 0 AND 100),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (curriculum_id, sequence_number)
);
CREATE INDEX IF NOT EXISTS idx_curriculum_lessons_order
  ON curriculum_lessons (curriculum_id, sequence_number);

CREATE TABLE IF NOT EXISTS grammar_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_language TEXT NOT NULL,
  grammar_pattern TEXT NOT NULL,
  mastery_score DOUBLE PRECISION NOT NULL DEFAULT 0.5 CHECK (mastery_score BETWEEN 0 AND 1),
  occurrences INTEGER NOT NULL DEFAULT 0,
  correct_attempts INTEGER NOT NULL DEFAULT 0,
  total_attempts INTEGER NOT NULL DEFAULT 0,
  last_user_utterance TEXT NOT NULL DEFAULT '',
  recast_correction TEXT NOT NULL DEFAULT '',
  grammar_note TEXT NOT NULL DEFAULT '',
  last_practiced_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, target_language, grammar_pattern)
);
CREATE INDEX IF NOT EXISTS idx_grammar_progress_user
  ON grammar_progress (user_id, target_language, mastery_score);

CREATE TABLE IF NOT EXISTS study_workbooks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  curriculum_id UUID REFERENCES user_curriculums(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  workbook_content JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_study_workbooks_user
  ON study_workbooks (user_id, created_at DESC);
