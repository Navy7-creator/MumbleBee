CREATE TABLE IF NOT EXISTS public.learner_tutor_preferences (
  user_id TEXT PRIMARY KEY,
  target_language TEXT,
  focus_track TEXT,
  tutor_name TEXT,
  tutor_personality TEXT,
  speaking_pace DOUBLE PRECISION,
  correction_preference TEXT NOT NULL DEFAULT 'balanced',
  onboarding_complete BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.learner_tutor_preferences
  ADD COLUMN IF NOT EXISTS correction_preference TEXT NOT NULL DEFAULT 'balanced';

ALTER TABLE public.learner_tutor_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.learner_tutor_preferences FROM anon, authenticated;
GRANT ALL ON public.learner_tutor_preferences TO service_role;
