-- Parlo PostgreSQL + pgvector Schema
-- Enables semantic similarity search over Tier 2 vocabulary & error patterns

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Tier 3 Memory: Compact Learner Profile Summary
CREATE TABLE IF NOT EXISTS learner_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  native_language TEXT NOT NULL DEFAULT 'English',
  target_language TEXT NOT NULL DEFAULT 'Spanish',
  focus_track TEXT NOT NULL DEFAULT 'Everyday Conversation & Travel',
  tutor_name TEXT NOT NULL DEFAULT '',
  tutor_personality TEXT NOT NULL DEFAULT 'warm_encouraging',
  speaking_pace DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  correction_preference TEXT NOT NULL DEFAULT 'balanced' CHECK (correction_preference IN ('gentle', 'balanced', 'detailed')),
  onboarding_complete BOOLEAN NOT NULL DEFAULT FALSE,
  cefr_level TEXT NOT NULL DEFAULT 'A1' CHECK (cefr_level IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  interests JSONB NOT NULL DEFAULT '[]'::jsonb,
  goals JSONB NOT NULL DEFAULT '[]'::jsonb,
  weak_spots JSONB NOT NULL DEFAULT '[]'::jsonb,
  skill_scores JSONB NOT NULL DEFAULT '{"listening": 32, "speaking": 28, "reading": 40, "writing": 30}'::jsonb,
  streak_days INTEGER NOT NULL DEFAULT 1,
  last_active_date DATE NOT NULL DEFAULT CURRENT_DATE,
  total_xp INTEGER NOT NULL DEFAULT 0,
  summary_text TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE learner_profiles ADD COLUMN IF NOT EXISTS focus_track TEXT NOT NULL DEFAULT 'Everyday Conversation & Travel';
ALTER TABLE learner_profiles ADD COLUMN IF NOT EXISTS tutor_name TEXT NOT NULL DEFAULT '';
ALTER TABLE learner_profiles ADD COLUMN IF NOT EXISTS tutor_personality TEXT NOT NULL DEFAULT 'warm_encouraging';
ALTER TABLE learner_profiles ADD COLUMN IF NOT EXISTS speaking_pace DOUBLE PRECISION NOT NULL DEFAULT 1.0;
ALTER TABLE learner_profiles ADD COLUMN IF NOT EXISTS correction_preference TEXT NOT NULL DEFAULT 'balanced';
ALTER TABLE learner_profiles ADD COLUMN IF NOT EXISTS onboarding_complete BOOLEAN NOT NULL DEFAULT FALSE;

-- CEFR Curriculum Modules (A1-C2)
CREATE TABLE IF NOT EXISTS cefr_lessons (
  id TEXT PRIMARY KEY,
  unit_number INTEGER NOT NULL,
  target_language TEXT NOT NULL DEFAULT 'Spanish',
  cefr_level TEXT NOT NULL CHECK (cefr_level IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  title TEXT NOT NULL,
  theme TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 10,
  description TEXT NOT NULL,
  grammar_notes JSONB NOT NULL DEFAULT '[]'::jsonb,
  cultural_notes JSONB NOT NULL DEFAULT '[]'::jsonb,
  dialogue JSONB NOT NULL DEFAULT '[]'::jsonb,
  exercises JSONB NOT NULL DEFAULT '[]'::jsonb,
  vocab_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_lesson_progress (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson_id TEXT NOT NULL REFERENCES cefr_lessons(id) ON DELETE CASCADE,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  score INTEGER NOT NULL DEFAULT 0,
  completed_at TIMESTAMPTZ,
  PRIMARY KEY (user_id, lesson_id)
);

-- Tier 2 Memory: Structured Vocabulary & Error Bank synced with Unified SRS
CREATE TABLE IF NOT EXISTS vocabulary_bank (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id TEXT,
  word_or_phrase TEXT NOT NULL,
  korean_word TEXT NOT NULL DEFAULT '',
  romanization TEXT,
  pronunciation_guide TEXT NOT NULL DEFAULT '',
  phonetic_notes TEXT NOT NULL DEFAULT '',
  target_language TEXT NOT NULL DEFAULT 'Spanish',
  native_translation TEXT NOT NULL,
  english_meaning TEXT NOT NULL DEFAULT '',
  ipa TEXT NOT NULL DEFAULT '',
  part_of_speech TEXT NOT NULL DEFAULT 'phrase',
  word_type TEXT NOT NULL DEFAULT '',
  context_sentence TEXT NOT NULL,
  example_korean TEXT NOT NULL DEFAULT '',
  example_target TEXT NOT NULL DEFAULT '',
  example_english TEXT NOT NULL DEFAULT '',
  audio_url TEXT NOT NULL DEFAULT '',
  pronunciation_audio_url TEXT NOT NULL DEFAULT '',
  source_type TEXT NOT NULL CHECK (
    source_type IN ('voice_lookup', 'vision_lookup', 'conversation_new', 'pronunciation_mistake', 'curriculum')
  ),
  source TEXT NOT NULL DEFAULT 'conversation_auto' CHECK (
    source IN ('transcript_click', 'conversation_auto')
  ),
  status TEXT NOT NULL DEFAULT 'learning' CHECK (
    status IN ('known', 'learning', 'difficult')
  ),
  mastery_score DOUBLE PRECISION NOT NULL DEFAULT 0.15,
  ease_factor DOUBLE PRECISION NOT NULL DEFAULT 2.5,
  interval_days DOUBLE PRECISION NOT NULL DEFAULT 0,
  reps INTEGER NOT NULL DEFAULT 0,
  lapses INTEGER NOT NULL DEFAULT 0,
  next_review_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_reviewed_at TIMESTAMPTZ,
  embedding vector(768),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, word_or_phrase)
);

-- Idempotent migration for existing Supabase / PostgreSQL deployments
ALTER TABLE vocabulary_bank ADD COLUMN IF NOT EXISTS session_id TEXT;
ALTER TABLE vocabulary_bank ADD COLUMN IF NOT EXISTS korean_word TEXT NOT NULL DEFAULT '';
ALTER TABLE vocabulary_bank ADD COLUMN IF NOT EXISTS romanization TEXT NOT NULL DEFAULT '';
ALTER TABLE vocabulary_bank ALTER COLUMN romanization DROP NOT NULL;
ALTER TABLE vocabulary_bank ALTER COLUMN romanization DROP DEFAULT;
ALTER TABLE vocabulary_bank ADD COLUMN IF NOT EXISTS pronunciation_guide TEXT NOT NULL DEFAULT '';
ALTER TABLE vocabulary_bank ADD COLUMN IF NOT EXISTS phonetic_notes TEXT NOT NULL DEFAULT '';
ALTER TABLE vocabulary_bank ADD COLUMN IF NOT EXISTS pronunciation_audio_url TEXT NOT NULL DEFAULT '';
ALTER TABLE vocabulary_bank ADD COLUMN IF NOT EXISTS english_meaning TEXT NOT NULL DEFAULT '';
ALTER TABLE vocabulary_bank ADD COLUMN IF NOT EXISTS word_type TEXT NOT NULL DEFAULT '';
ALTER TABLE vocabulary_bank ADD COLUMN IF NOT EXISTS example_korean TEXT NOT NULL DEFAULT '';
ALTER TABLE vocabulary_bank ADD COLUMN IF NOT EXISTS example_target TEXT NOT NULL DEFAULT '';
ALTER TABLE vocabulary_bank ADD COLUMN IF NOT EXISTS example_english TEXT NOT NULL DEFAULT '';
ALTER TABLE vocabulary_bank ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'learning' CHECK (status IN ('known', 'learning', 'difficult'));
ALTER TABLE vocabulary_bank ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'conversation_auto' CHECK (source IN ('transcript_click', 'conversation_auto'));

CREATE INDEX IF NOT EXISTS idx_vocab_due
  ON vocabulary_bank (user_id, next_review_at);

CREATE INDEX IF NOT EXISTS idx_vocab_source
  ON vocabulary_bank (user_id, source_type);

CREATE INDEX IF NOT EXISTS idx_vocab_status
  ON vocabulary_bank (user_id, status);

CREATE INDEX IF NOT EXISTS idx_vocab_session
  ON vocabulary_bank (user_id, session_id);

CREATE INDEX IF NOT EXISTS idx_vocab_embedding
  ON vocabulary_bank USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 20);

-- Recurring mistake tracker (drives 3+ occurrence explicit grammar rule)
CREATE TABLE IF NOT EXISTS error_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_language TEXT NOT NULL DEFAULT 'Spanish',
  error_pattern TEXT NOT NULL,
  user_utterance TEXT NOT NULL,
  recast_correction TEXT NOT NULL,
  grammar_note TEXT NOT NULL,
  occurrences INTEGER NOT NULL DEFAULT 1,
  explained_to_user BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, error_pattern)
);

CREATE TABLE IF NOT EXISTS session_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson_id TEXT,
  mode TEXT NOT NULL,
  turn_count INTEGER NOT NULL DEFAULT 0,
  extracted_vocab_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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
  is_starter BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE user_curriculums ADD COLUMN IF NOT EXISTS is_starter BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX IF NOT EXISTS idx_user_curriculums_active
  ON user_curriculums (user_id, target_language, status, updated_at DESC);
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = current_schema()
      AND indexname = 'idx_user_curriculums_one_active'
      AND indexdef NOT LIKE '%is_starter%'
  ) THEN
    DROP INDEX idx_user_curriculums_one_active;
  END IF;
END
$$;
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_curriculums_one_active
  ON user_curriculums (user_id, target_language)
  WHERE status = 'active' AND is_bonus = FALSE AND is_starter = FALSE;
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_curriculums_one_starter
  ON user_curriculums (user_id, target_language)
  WHERE is_starter = TRUE;

CREATE TABLE IF NOT EXISTS curriculum_lessons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  curriculum_id UUID NOT NULL REFERENCES user_curriculums(id) ON DELETE CASCADE,
  sequence_number INTEGER NOT NULL,
  cefr_level TEXT,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  learning_objectives JSONB NOT NULL DEFAULT '[]'::jsonb,
  vocabulary JSONB NOT NULL DEFAULT '[]'::jsonb,
  grammar_targets JSONB NOT NULL DEFAULT '[]'::jsonb,
  conversation_milestones JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_bonus BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'ongoing', 'completed', 'skipped')),
  completion_score INTEGER NOT NULL DEFAULT 0 CHECK (completion_score BETWEEN 0 AND 100),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (curriculum_id, sequence_number)
);
ALTER TABLE curriculum_lessons ADD COLUMN IF NOT EXISTS cefr_level TEXT;
ALTER TABLE curriculum_lessons ADD COLUMN IF NOT EXISTS is_bonus BOOLEAN NOT NULL DEFAULT FALSE;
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
