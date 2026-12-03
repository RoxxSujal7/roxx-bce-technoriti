-- Team member roster table and atomic join-by-pass-code RPC
CREATE TABLE IF NOT EXISTS public.registration_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id UUID NOT NULL REFERENCES public.registrations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '',
  roll_number TEXT NOT NULL DEFAULT '',
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_registration_member UNIQUE (registration_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_registration_members_user
  ON public.registration_members (user_id, joined_at DESC);

CREATE INDEX IF NOT EXISTS idx_registration_members_reg
  ON public.registration_members (registration_id);

ALTER TABLE public.registration_members ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.registration_members FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.registration_members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.registration_members TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'registration_members'
      AND policyname = 'Users can view members of their registrations'
  ) THEN
    CREATE POLICY "Users can view members of their registrations"
      ON public.registration_members
      FOR SELECT
      TO authenticated
      USING (
        private.is_active_user()
        AND (
          (SELECT auth.uid()) = user_id
          OR EXISTS (
            SELECT 1
            FROM public.registrations r
            WHERE r.id = registration_id
              AND r.user_id = (SELECT auth.uid())
          )
        )
      );
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.join_registration_by_code_tx(
  p_user_id UUID,
  p_pass_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_reg public.registrations%ROWTYPE;
  v_clean_code TEXT := upper(trim(COALESCE(p_pass_code, '')));
  v_member_count INTEGER := 0;
  v_already_member BOOLEAN := false;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND OR v_profile.is_active = false THEN
    RAISE EXCEPTION 'Account is inactive or missing profile' USING ERRCODE = '42501';
  END IF;

  IF v_clean_code !~ '^TR26-[A-Z0-9]{4,24}$' THEN
    RAISE EXCEPTION 'Invalid team code format (expected TR26-...)' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_reg
  FROM public.registrations
  WHERE upper(pass_code) = v_clean_code
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No registration found with code %', v_clean_code USING ERRCODE = 'P0002';
  END IF;

  IF v_reg.user_id = p_user_id THEN
    SELECT COUNT(*) INTO v_member_count
    FROM public.registration_members
    WHERE registration_id = v_reg.id;

    RETURN jsonb_build_object(
      'registration_id', v_reg.id,
      'pass_code', v_reg.pass_code,
      'primary_arena_id', v_reg.primary_arena_id,
      'team_size', v_reg.team_size,
      'occupied_slots', 1 + v_member_count,
      'role', 'leader',
      'already_joined', true
    );
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.registration_members
    WHERE registration_id = v_reg.id AND user_id = p_user_id
  ) INTO v_already_member;

  IF v_already_member THEN
    SELECT COUNT(*) INTO v_member_count
    FROM public.registration_members
    WHERE registration_id = v_reg.id;

    RETURN jsonb_build_object(
      'registration_id', v_reg.id,
      'pass_code', v_reg.pass_code,
      'primary_arena_id', v_reg.primary_arena_id,
      'team_size', v_reg.team_size,
      'occupied_slots', 1 + v_member_count,
      'role', 'member',
      'already_joined', true
    );
  END IF;

  SELECT COUNT(*) INTO v_member_count
  FROM public.registration_members
  WHERE registration_id = v_reg.id;

  IF (1 + v_member_count) >= v_reg.team_size THEN
    RAISE EXCEPTION 'Team % is already full (% of % slots filled)',
      v_reg.pass_code, (1 + v_member_count), v_reg.team_size
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.registration_members (
    registration_id,
    user_id,
    full_name,
    roll_number
  ) VALUES (
    v_reg.id,
    p_user_id,
    COALESCE(NULLIF(trim(v_profile.full_name), ''), v_profile.email),
    COALESCE(trim(v_profile.roll_number), '')
  );

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_user_id,
    v_profile.role,
    'TEAM_MEMBER_JOINED',
    'registrations',
    v_reg.id::text,
    jsonb_build_object(
      'pass_code', v_reg.pass_code,
      'occupied_slots', 1 + v_member_count + 1,
      'team_size', v_reg.team_size
    )
  );

  RETURN jsonb_build_object(
    'registration_id', v_reg.id,
    'pass_code', v_reg.pass_code,
    'primary_arena_id', v_reg.primary_arena_id,
    'team_size', v_reg.team_size,
    'occupied_slots', 1 + v_member_count + 1,
    'role', 'member',
    'already_joined', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.join_registration_by_code_tx(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.join_registration_by_code_tx(UUID, TEXT) TO service_role;
