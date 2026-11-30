-- Migration 001: Korean Vocabulary Bank Extensions for Interactive Transcript & Flashcards
-- Run in Supabase SQL editor or via `npm run db:migrate`

ALTER TABLE vocabulary_bank
  ADD COLUMN IF NOT EXISTS session_id TEXT,
  ADD COLUMN IF NOT EXISTS korean_word TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS romanization TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS pronunciation_audio_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS english_meaning TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS word_type TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS example_korean TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS example_english TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'learning'
    CHECK (status IN ('known', 'learning', 'difficult')),
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'conversation_auto'
    CHECK (source IN ('transcript_click', 'conversation_auto'));

CREATE INDEX IF NOT EXISTS idx_vocab_status
  ON vocabulary_bank (user_id, status);

CREATE INDEX IF NOT EXISTS idx_vocab_session
  ON vocabulary_bank (user_id, session_id);
