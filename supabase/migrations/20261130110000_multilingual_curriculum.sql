ALTER TABLE public.user_curriculums
  ADD COLUMN IF NOT EXISTS is_starter BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.curriculum_lessons
  ADD COLUMN IF NOT EXISTS is_bonus BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.curriculum_lessons
  ADD COLUMN IF NOT EXISTS cefr_level TEXT;

DROP INDEX IF EXISTS public.idx_user_curriculums_one_active;
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_curriculums_one_active
  ON public.user_curriculums (user_id, target_language)
  WHERE status = 'active' AND is_bonus = FALSE AND is_starter = FALSE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_curriculums_one_starter
  ON public.user_curriculums (user_id, target_language)
  WHERE is_starter = TRUE;

DO $$
BEGIN
  IF to_regclass('public.vocabulary_bank') IS NOT NULL THEN
    ALTER TABLE public.vocabulary_bank
      ADD COLUMN IF NOT EXISTS example_target TEXT NOT NULL DEFAULT '';
  END IF;
END
$$;
