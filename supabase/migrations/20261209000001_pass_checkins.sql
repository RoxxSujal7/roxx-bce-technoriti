-- Official Gate Entry Check-Ins (Service-Role / Admin Edge Function Only)
CREATE TABLE IF NOT EXISTS public.pass_checkins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id UUID NOT NULL REFERENCES public.registrations(id) ON DELETE CASCADE,
  registration_member_id UUID NULL REFERENCES public.registration_members(id) ON DELETE CASCADE,
  pass_code TEXT NOT NULL CHECK (pass_code ~ '^TR27-[0-9A-F]{10}$'),
  checkpoint TEXT NOT NULL DEFAULT 'gate' CHECK (char_length(trim(checkpoint)) >= 1 AND char_length(trim(checkpoint)) <= 40),
  day_label TEXT NULL CHECK (day_label IS NULL OR (char_length(trim(day_label)) >= 1 AND char_length(trim(day_label)) <= 40)),
  checked_in_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  checked_in_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Prevent duplicate check-ins for the same person, checkpoint, and day_label
CREATE UNIQUE INDEX IF NOT EXISTS uq_pass_checkins_person_checkpoint_day
  ON public.pass_checkins (
    registration_id,
    COALESCE(registration_member_id, '00000000-0000-0000-0000-000000000000'::uuid),
    checkpoint,
    COALESCE(day_label, '')
  );

CREATE INDEX IF NOT EXISTS idx_pass_checkins_pass_code
  ON public.pass_checkins (pass_code, checked_in_at DESC);

ALTER TABLE public.pass_checkins ENABLE ROW LEVEL SECURITY;

-- Strict deny-by-default for anon/authenticated; only service_role (Edge Functions) may read/write
REVOKE ALL ON TABLE public.pass_checkins FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.pass_checkins TO service_role;
