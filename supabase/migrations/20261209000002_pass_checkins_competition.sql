-- Applying by hand; table currently has only test rows.
ALTER TABLE public.pass_checkins
  ADD COLUMN IF NOT EXISTS competition_id TEXT NULL REFERENCES public.competitions(id) ON DELETE CASCADE;

DROP INDEX IF EXISTS public.uq_pass_checkins_person_checkpoint_day;

CREATE UNIQUE INDEX IF NOT EXISTS uq_pass_checkins_person_checkpoint_day
  ON public.pass_checkins (
    registration_id,
    COALESCE(registration_member_id, '00000000-0000-0000-0000-000000000000'::uuid),
    checkpoint,
    COALESCE(day_label, ''),
    COALESCE(competition_id::text, '')
  );

CREATE INDEX IF NOT EXISTS idx_pass_checkins_competition_checkpoint
  ON public.pass_checkins (competition_id, checkpoint, checked_in_at DESC);

ALTER TABLE public.pass_checkins ENABLE ROW LEVEL SECURITY;
