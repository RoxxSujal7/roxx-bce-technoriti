-- Dynamic DB-driven team pricing settings (first team vs subsequent teams) + member payment tracking

CREATE TABLE IF NOT EXISTS public.pricing_settings (
  id TEXT PRIMARY KEY CHECK (id = 'default'),
  first_team_fee_inr INTEGER NOT NULL DEFAULT 250 CHECK (first_team_fee_inr >= 0 AND first_team_fee_inr <= 50000),
  repeat_team_fee_inr INTEGER NOT NULL DEFAULT 100 CHECK (repeat_team_fee_inr >= 0 AND repeat_team_fee_inr <= 50000),
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.pricing_settings (id, first_team_fee_inr, repeat_team_fee_inr)
VALUES ('default', 250, 100)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.pricing_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.pricing_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.pricing_settings TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.pricing_settings TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'pricing_settings'
      AND policyname = 'Public can view pricing settings'
  ) THEN
    CREATE POLICY "Public can view pricing settings"
      ON public.pricing_settings
      FOR SELECT
      TO anon, authenticated
      USING (true);
  END IF;
END
$$;

ALTER TABLE public.registrations
  ADD COLUMN IF NOT EXISTS team_entry_fee_snapshot_inr INTEGER NOT NULL DEFAULT 0
    CHECK (team_entry_fee_snapshot_inr >= 0);

ALTER TABLE public.registration_members
  ADD COLUMN IF NOT EXISTS fee_inr INTEGER NOT NULL DEFAULT 0 CHECK (fee_inr >= 0),
  ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'PENDING_PAYMENT'
    CHECK (payment_status IN ('PENDING_PAYMENT', 'PENDING_VERIFICATION', 'VERIFIED', 'REJECTED')),
  ADD COLUMN IF NOT EXISTS utr_number TEXT CHECK (utr_number IS NULL OR utr_number ~ '^\d{12}$'),
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS uq_registration_members_utr
  ON public.registration_members (utr_number)
  WHERE utr_number IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_registration_members_payment_status
  ON public.registration_members (payment_status, submitted_at DESC);

CREATE OR REPLACE FUNCTION public.admin_update_pricing_settings_tx(
  p_actor_id UUID,
  p_first_team_fee_inr INTEGER,
  p_repeat_team_fee_inr INTEGER
)
RETURNS public.pricing_settings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor public.profiles%ROWTYPE;
  v_before public.pricing_settings%ROWTYPE;
  v_after public.pricing_settings%ROWTYPE;
BEGIN
  IF p_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_actor FROM public.profiles WHERE id = p_actor_id;
  IF NOT FOUND OR v_actor.is_active = false OR v_actor.role <> 'super_admin' THEN
    RAISE EXCEPTION 'Forbidden: active super_admin required' USING ERRCODE = '42501';
  END IF;

  IF p_first_team_fee_inr IS NULL OR p_first_team_fee_inr < 0 OR p_first_team_fee_inr > 50000 THEN
    RAISE EXCEPTION 'first_team_fee_inr must be between 0 and 50000' USING ERRCODE = '22023';
  END IF;

  IF p_repeat_team_fee_inr IS NULL OR p_repeat_team_fee_inr < 0 OR p_repeat_team_fee_inr > 50000 THEN
    RAISE EXCEPTION 'repeat_team_fee_inr must be between 0 and 50000' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.pricing_settings (id, first_team_fee_inr, repeat_team_fee_inr)
  VALUES ('default', 250, 100)
  ON CONFLICT (id) DO NOTHING;

  SELECT * INTO v_before FROM public.pricing_settings WHERE id = 'default' FOR UPDATE;

  UPDATE public.pricing_settings
  SET first_team_fee_inr = p_first_team_fee_inr,
      repeat_team_fee_inr = p_repeat_team_fee_inr,
      updated_by = p_actor_id,
      updated_at = NOW()
  WHERE id = 'default'
  RETURNING * INTO v_after;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_actor_id,
    v_actor.role,
    'TARIFF_UPDATED',
    'pricing_settings',
    'default',
    jsonb_build_object(
      'before', jsonb_build_object(
        'first_team_fee_inr', v_before.first_team_fee_inr,
        'repeat_team_fee_inr', v_before.repeat_team_fee_inr
      ),
      'after', jsonb_build_object(
        'first_team_fee_inr', v_after.first_team_fee_inr,
        'repeat_team_fee_inr', v_after.repeat_team_fee_inr
      )
    )
  );

  RETURN v_after;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_pricing_settings_tx(UUID, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_pricing_settings_tx(UUID, INTEGER, INTEGER) TO service_role;

CREATE OR REPLACE FUNCTION public.create_registration_tx(
  p_user_id UUID,
  p_full_name TEXT,
  p_roll_number TEXT,
  p_phone TEXT,
  p_college TEXT,
  p_branch TEXT,
  p_primary_arena_id TEXT,
  p_team_size INTEGER,
  p_additional_arena_ids TEXT[],
  p_accommodation_id TEXT,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS public.registrations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_primary public.competitions%ROWTYPE;
  v_accom public.accommodation_plans%ROWTYPE;
  v_pricing public.pricing_settings%ROWTYPE;
  v_existing public.registrations%ROWTYPE;
  v_created public.registrations%ROWTYPE;
  v_prior_team_count INTEGER := 0;
  v_team_entry_fee INTEGER := 0;
  v_primary_fee INTEGER := 0;
  v_additional_fee INTEGER := 0;
  v_accom_fee INTEGER := 0;
  v_total INTEGER := 0;
  v_clean_additional TEXT[] := ARRAY[]::TEXT[];
  v_add_found_count INTEGER := 0;
  v_clean_idemp TEXT := NULLIF(trim(COALESCE(p_idempotency_key, '')), '');
  v_pass_code TEXT;
  v_attempts INTEGER := 0;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND OR v_profile.is_active = false THEN
    RAISE EXCEPTION 'Account is inactive or missing profile' USING ERRCODE = '42501';
  END IF;

  IF v_clean_idemp IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.registrations
    WHERE user_id = p_user_id AND idempotency_key = v_clean_idemp
    LIMIT 1;
    IF FOUND THEN
      RETURN v_existing;
    END IF;
  END IF;

  SELECT * INTO v_primary
  FROM public.competitions
  WHERE id = p_primary_arena_id AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or inactive primary competition: %', p_primary_arena_id USING ERRCODE = '22023';
  END IF;

  IF p_team_size < v_primary.min_team_size OR p_team_size > v_primary.max_team_size THEN
    RAISE EXCEPTION 'Team size % is outside allowed range (% to %) for %',
      p_team_size, v_primary.min_team_size, v_primary.max_team_size, v_primary.title
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_accom
  FROM public.accommodation_plans
  WHERE id = p_accommodation_id AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid accommodation plan: %', p_accommodation_id USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_pricing FROM public.pricing_settings WHERE id = 'default';

  SELECT (
    (SELECT COUNT(*)::INTEGER FROM public.registrations WHERE user_id = p_user_id)
    + (SELECT COUNT(*)::INTEGER FROM public.registration_members WHERE user_id = p_user_id)
  ) INTO v_prior_team_count;

  v_team_entry_fee := CASE
    WHEN v_prior_team_count = 0 THEN COALESCE(v_pricing.first_team_fee_inr, 250)
    ELSE COALESCE(v_pricing.repeat_team_fee_inr, 100)
  END;

  v_primary_fee := CASE
    WHEN v_primary.fee_type = 'per_team' THEN v_primary.fee_inr
    ELSE v_primary.fee_inr * p_team_size
  END;

  IF p_additional_arena_ids IS NOT NULL THEN
    SELECT COALESCE(ARRAY_AGG(DISTINCT trim(x)), ARRAY[]::TEXT[])
    INTO v_clean_additional
    FROM UNNEST(p_additional_arena_ids) AS x
    WHERE x IS NOT NULL AND length(trim(x)) > 0 AND trim(x) <> p_primary_arena_id;
  END IF;

  IF cardinality(v_clean_additional) > 10 THEN
    RAISE EXCEPTION 'Too many additional competitions requested (max 10)' USING ERRCODE = '22023';
  END IF;

  IF cardinality(v_clean_additional) > 0 THEN
    SELECT COUNT(*)::INTEGER, COALESCE(SUM(c.fee_inr), 0)::INTEGER
    INTO v_add_found_count, v_additional_fee
    FROM public.competitions c
    WHERE c.id = ANY(v_clean_additional)
      AND c.is_active = true;

    IF v_add_found_count <> cardinality(v_clean_additional) THEN
      RAISE EXCEPTION 'One or more selected additional competitions are invalid or inactive' USING ERRCODE = '22023';
    END IF;
  END IF;

  v_accom_fee := v_accom.price_per_person_inr * p_team_size;
  v_total := v_team_entry_fee + v_primary_fee + v_additional_fee + v_accom_fee;

  LOOP
    v_attempts := v_attempts + 1;
    v_pass_code := 'TR26-' || upper(encode(extensions.gen_random_bytes(5), 'hex'));
    BEGIN
      INSERT INTO public.registrations (
        user_id, pass_code, full_name, roll_number, phone, college, branch,
        primary_arena_id, team_size, accommodation_id,
        team_entry_fee_snapshot_inr,
        primary_fee_snapshot_inr, additional_fee_snapshot_inr,
        accommodation_fee_snapshot_inr, computed_total_inr,
        status, idempotency_key
      ) VALUES (
        p_user_id, v_pass_code, trim(p_full_name), trim(p_roll_number), trim(p_phone),
        trim(p_college), trim(p_branch),
        v_primary.id, p_team_size, v_accom.id,
        v_team_entry_fee,
        v_primary_fee, v_additional_fee, v_accom_fee, v_total,
        CASE WHEN v_total = 0 THEN 'VERIFIED' ELSE 'PENDING_PAYMENT' END,
        v_clean_idemp
      )
      RETURNING * INTO v_created;
      EXIT;
    EXCEPTION
      WHEN unique_violation THEN
        IF v_clean_idemp IS NOT NULL THEN
          SELECT * INTO v_existing
          FROM public.registrations
          WHERE user_id = p_user_id AND idempotency_key = v_clean_idemp
          LIMIT 1;
          IF FOUND THEN
            RETURN v_existing;
          END IF;
        END IF;
        IF v_attempts >= 5 THEN
          RAISE;
        END IF;
    END;
  END LOOP;

  INSERT INTO public.registration_arenas (registration_id, competition_id, is_primary, fee_snapshot_inr)
  SELECT v_created.id, v_primary.id, true, v_primary_fee
  UNION ALL
  SELECT v_created.id, c.id, false, c.fee_inr
  FROM public.competitions c
  WHERE c.id = ANY(v_clean_additional)
    AND c.is_active = true;

  UPDATE public.profiles
  SET full_name = trim(p_full_name),
      roll_number = trim(p_roll_number),
      phone = trim(p_phone),
      college = trim(p_college),
      branch = trim(p_branch)
  WHERE id = p_user_id;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_user_id,
    v_profile.role,
    'REGISTRATION_CREATED',
    'registrations',
    v_created.id::text,
    jsonb_build_object(
      'pass_code', v_created.pass_code,
      'primary_arena_id', v_primary.id,
      'team_size', p_team_size,
      'accommodation_id', v_accom.id,
      'team_entry_fee_snapshot_inr', v_team_entry_fee,
      'prior_team_count', v_prior_team_count,
      'computed_total_inr', v_total
    )
  );

  RETURN v_created;
END;
$$;

REVOKE ALL ON FUNCTION public.create_registration_tx(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT[], TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_registration_tx(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT[], TEXT, TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.update_registration_tx(
  p_user_id UUID,
  p_registration_id UUID,
  p_full_name TEXT,
  p_roll_number TEXT,
  p_phone TEXT,
  p_college TEXT,
  p_branch TEXT,
  p_primary_arena_id TEXT,
  p_team_size INTEGER,
  p_additional_arena_ids TEXT[],
  p_accommodation_id TEXT
)
RETURNS public.registrations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_existing public.registrations%ROWTYPE;
  v_updated public.registrations%ROWTYPE;
  v_primary public.competitions%ROWTYPE;
  v_accom public.accommodation_plans%ROWTYPE;
  v_team_entry_fee INTEGER := 0;
  v_primary_fee INTEGER := 0;
  v_additional_fee INTEGER := 0;
  v_accom_fee INTEGER := 0;
  v_total INTEGER := 0;
  v_clean_additional TEXT[] := ARRAY[]::TEXT[];
  v_add_found_count INTEGER := 0;
  v_has_active_payment BOOLEAN := false;
BEGIN
  IF p_user_id IS NULL OR p_registration_id IS NULL THEN
    RAISE EXCEPTION 'Authentication and registration ID are required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND OR v_profile.is_active = false THEN
    RAISE EXCEPTION 'Account is inactive or missing profile' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_existing
  FROM public.registrations
  WHERE id = p_registration_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registration not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_existing.user_id <> p_user_id THEN
    RAISE EXCEPTION 'You do not have permission to edit this registration' USING ERRCODE = '42501';
  END IF;

  IF v_existing.status NOT IN ('PENDING_PAYMENT', 'REJECTED') THEN
    RAISE EXCEPTION 'Only unpaid or rejected registrations can be edited' USING ERRCODE = '22023';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.payments
    WHERE registration_id = p_registration_id
      AND status IN ('PENDING_VERIFICATION', 'VERIFIED')
  ) INTO v_has_active_payment;

  IF v_has_active_payment THEN
    RAISE EXCEPTION 'Registration has an active payment pending verification or verified' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_primary
  FROM public.competitions
  WHERE id = p_primary_arena_id AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or inactive primary competition: %', p_primary_arena_id USING ERRCODE = '22023';
  END IF;

  IF p_team_size < v_primary.min_team_size OR p_team_size > v_primary.max_team_size THEN
    RAISE EXCEPTION 'Team size % is outside allowed range (% to %) for %',
      p_team_size, v_primary.min_team_size, v_primary.max_team_size, v_primary.title
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_accom
  FROM public.accommodation_plans
  WHERE id = p_accommodation_id AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid accommodation plan: %', p_accommodation_id USING ERRCODE = '22023';
  END IF;

  v_team_entry_fee := COALESCE(v_existing.team_entry_fee_snapshot_inr, 0);

  v_primary_fee := CASE
    WHEN v_primary.fee_type = 'per_team' THEN v_primary.fee_inr
    ELSE v_primary.fee_inr * p_team_size
  END;

  IF p_additional_arena_ids IS NOT NULL THEN
    SELECT COALESCE(ARRAY_AGG(DISTINCT trim(x)), ARRAY[]::TEXT[])
    INTO v_clean_additional
    FROM UNNEST(p_additional_arena_ids) AS x
    WHERE x IS NOT NULL AND length(trim(x)) > 0 AND trim(x) <> p_primary_arena_id;
  END IF;

  IF cardinality(v_clean_additional) > 10 THEN
    RAISE EXCEPTION 'Too many additional competitions requested (max 10)' USING ERRCODE = '22023';
  END IF;

  IF cardinality(v_clean_additional) > 0 THEN
    SELECT COUNT(*)::INTEGER, COALESCE(SUM(c.fee_inr), 0)::INTEGER
    INTO v_add_found_count, v_additional_fee
    FROM public.competitions c
    WHERE c.id = ANY(v_clean_additional)
      AND c.is_active = true;

    IF v_add_found_count <> cardinality(v_clean_additional) THEN
      RAISE EXCEPTION 'One or more selected additional competitions are invalid or inactive' USING ERRCODE = '22023';
    END IF;
  END IF;

  v_accom_fee := v_accom.price_per_person_inr * p_team_size;
  v_total := v_team_entry_fee + v_primary_fee + v_additional_fee + v_accom_fee;

  UPDATE public.registrations
  SET full_name = trim(p_full_name),
      roll_number = trim(p_roll_number),
      phone = trim(p_phone),
      college = trim(p_college),
      branch = trim(p_branch),
      primary_arena_id = v_primary.id,
      team_size = p_team_size,
      accommodation_id = v_accom.id,
      primary_fee_snapshot_inr = v_primary_fee,
      additional_fee_snapshot_inr = v_additional_fee,
      accommodation_fee_snapshot_inr = v_accom_fee,
      computed_total_inr = v_total,
      updated_at = NOW()
  WHERE id = p_registration_id
  RETURNING * INTO v_updated;

  INSERT INTO public.registration_arenas (registration_id, competition_id, is_primary, fee_snapshot_inr)
  SELECT p_registration_id, v_primary.id, true, v_primary_fee
  UNION ALL
  SELECT p_registration_id, c.id, false, c.fee_inr
  FROM public.competitions c
  WHERE cardinality(v_clean_additional) > 0
    AND c.id = ANY(v_clean_additional)
    AND c.is_active = true
  ON CONFLICT (registration_id, competition_id) DO UPDATE
    SET is_primary = EXCLUDED.is_primary,
        fee_snapshot_inr = EXCLUDED.fee_snapshot_inr;

  UPDATE public.profiles
  SET full_name = trim(p_full_name),
      roll_number = trim(p_roll_number),
      phone = trim(p_phone),
      college = trim(p_college),
      branch = trim(p_branch)
  WHERE id = p_user_id;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_user_id,
    v_profile.role,
    'REGISTRATION_UPDATED',
    'registrations',
    p_registration_id::text,
    jsonb_build_object(
      'pass_code', v_updated.pass_code,
      'before', jsonb_build_object(
        'primary_arena_id', v_existing.primary_arena_id,
        'team_size', v_existing.team_size,
        'accommodation_id', v_existing.accommodation_id,
        'team_entry_fee_snapshot_inr', v_existing.team_entry_fee_snapshot_inr,
        'computed_total_inr', v_existing.computed_total_inr
      ),
      'after', jsonb_build_object(
        'primary_arena_id', v_primary.id,
        'team_size', p_team_size,
        'accommodation_id', v_accom.id,
        'team_entry_fee_snapshot_inr', v_team_entry_fee,
        'computed_total_inr', v_total
      )
    )
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.update_registration_tx(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT[], TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_registration_tx(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT[], TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.join_registration_by_code_tx(
  p_user_id UUID,
  p_pass_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_reg public.registrations%ROWTYPE;
  v_pricing public.pricing_settings%ROWTYPE;
  v_existing_member public.registration_members%ROWTYPE;
  v_created_member public.registration_members%ROWTYPE;
  v_clean_code TEXT := upper(trim(COALESCE(p_pass_code, '')));
  v_member_count INTEGER := 0;
  v_prior_team_count INTEGER := 0;
  v_join_fee INTEGER := 0;
  v_member_status TEXT := 'PENDING_PAYMENT';
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id FOR UPDATE;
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
    SELECT COUNT(*)::INTEGER INTO v_member_count
    FROM public.registration_members
    WHERE registration_id = v_reg.id;

    RETURN jsonb_build_object(
      'registration_id', v_reg.id,
      'pass_code', v_reg.pass_code,
      'primary_arena_id', v_reg.primary_arena_id,
      'team_size', v_reg.team_size,
      'occupied_slots', 1 + v_member_count,
      'role', 'leader',
      'already_joined', true,
      'fee_inr', v_reg.team_entry_fee_snapshot_inr,
      'payment_status', v_reg.status
    );
  END IF;

  SELECT * INTO v_existing_member
  FROM public.registration_members
  WHERE registration_id = v_reg.id AND user_id = p_user_id;

  IF FOUND THEN
    SELECT COUNT(*)::INTEGER INTO v_member_count
    FROM public.registration_members
    WHERE registration_id = v_reg.id;

    RETURN jsonb_build_object(
      'member_id', v_existing_member.id,
      'registration_id', v_reg.id,
      'pass_code', v_reg.pass_code,
      'primary_arena_id', v_reg.primary_arena_id,
      'team_size', v_reg.team_size,
      'occupied_slots', 1 + v_member_count,
      'role', 'member',
      'already_joined', true,
      'fee_inr', v_existing_member.fee_inr,
      'payment_status', v_existing_member.payment_status,
      'utr_number', v_existing_member.utr_number
    );
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_member_count
  FROM public.registration_members
  WHERE registration_id = v_reg.id;

  IF (1 + v_member_count) >= v_reg.team_size THEN
    RAISE EXCEPTION 'Team % is already full (% of % slots filled)',
      v_reg.pass_code, (1 + v_member_count), v_reg.team_size
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_pricing FROM public.pricing_settings WHERE id = 'default';

  SELECT (
    (SELECT COUNT(*)::INTEGER FROM public.registrations WHERE user_id = p_user_id)
    + (SELECT COUNT(*)::INTEGER FROM public.registration_members WHERE user_id = p_user_id)
  ) INTO v_prior_team_count;

  v_join_fee := CASE
    WHEN v_prior_team_count = 0 THEN COALESCE(v_pricing.first_team_fee_inr, 250)
    ELSE COALESCE(v_pricing.repeat_team_fee_inr, 100)
  END;

  v_member_status := CASE
    WHEN v_join_fee = 0 THEN 'VERIFIED'
    ELSE 'PENDING_PAYMENT'
  END;

  INSERT INTO public.registration_members (
    registration_id,
    user_id,
    full_name,
    roll_number,
    fee_inr,
    payment_status
  ) VALUES (
    v_reg.id,
    p_user_id,
    COALESCE(NULLIF(trim(v_profile.full_name), ''), v_profile.email),
    COALESCE(trim(v_profile.roll_number), ''),
    v_join_fee,
    v_member_status
  )
  RETURNING * INTO v_created_member;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_user_id,
    v_profile.role,
    'TEAM_MEMBER_JOINED',
    'registrations',
    v_reg.id::text,
    jsonb_build_object(
      'member_id', v_created_member.id,
      'pass_code', v_reg.pass_code,
      'occupied_slots', 1 + v_member_count + 1,
      'team_size', v_reg.team_size,
      'fee_inr', v_join_fee,
      'payment_status', v_member_status,
      'is_first_team', (v_prior_team_count = 0)
    )
  );

  RETURN jsonb_build_object(
    'member_id', v_created_member.id,
    'registration_id', v_reg.id,
    'pass_code', v_reg.pass_code,
    'primary_arena_id', v_reg.primary_arena_id,
    'team_size', v_reg.team_size,
    'occupied_slots', 1 + v_member_count + 1,
    'role', 'member',
    'already_joined', false,
    'fee_inr', v_join_fee,
    'payment_status', v_member_status,
    'is_first_team', (v_prior_team_count = 0)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.join_registration_by_code_tx(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.join_registration_by_code_tx(UUID, TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.submit_utr_tx(
  p_user_id UUID,
  p_registration_id UUID,
  p_utr_number TEXT
)
RETURNS public.payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_reg public.registrations%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_clean_utr TEXT := trim(COALESCE(p_utr_number, ''));
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND OR v_profile.is_active = false THEN
    RAISE EXCEPTION 'Account is inactive or missing profile' USING ERRCODE = '42501';
  END IF;

  IF v_clean_utr !~ '^\d{12}$' THEN
    RAISE EXCEPTION 'Invalid UTR format: must be exactly 12 numeric digits' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (SELECT 1 FROM public.registration_members WHERE utr_number = v_clean_utr) THEN
    RAISE EXCEPTION 'UTR % has already been submitted', v_clean_utr USING ERRCODE = '23505';
  END IF;

  SELECT * INTO v_reg
  FROM public.registrations
  WHERE id = p_registration_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registration not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_reg.user_id IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'Forbidden: you do not own this registration' USING ERRCODE = '42501';
  END IF;

  IF v_reg.status NOT IN ('PENDING_PAYMENT', 'REJECTED') THEN
    RAISE EXCEPTION 'Registration is already in status % and cannot accept another UTR submission', v_reg.status
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.payments (
    registration_id, user_id, utr_number, amount_inr, status
  ) VALUES (
    v_reg.id, p_user_id, v_clean_utr, v_reg.computed_total_inr, 'PENDING_VERIFICATION'
  )
  RETURNING * INTO v_payment;

  UPDATE public.registrations
  SET status = 'PENDING_VERIFICATION'
  WHERE id = v_reg.id;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_user_id,
    v_profile.role,
    'PAYMENT_UTR_SUBMITTED',
    'payments',
    v_payment.id::text,
    jsonb_build_object(
      'registration_id', v_reg.id,
      'amount_inr', v_reg.computed_total_inr,
      'utr_last4', right(v_clean_utr, 4)
    )
  );

  RETURN v_payment;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_utr_tx(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_utr_tx(UUID, UUID, TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.submit_member_utr_tx(
  p_user_id UUID,
  p_member_id UUID,
  p_utr_number TEXT
)
RETURNS public.registration_members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_member public.registration_members%ROWTYPE;
  v_reg public.registrations%ROWTYPE;
  v_clean_utr TEXT := trim(COALESCE(p_utr_number, ''));
BEGIN
  IF p_user_id IS NULL OR p_member_id IS NULL THEN
    RAISE EXCEPTION 'Authentication and member ID are required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND OR v_profile.is_active = false THEN
    RAISE EXCEPTION 'Account is inactive or missing profile' USING ERRCODE = '42501';
  END IF;

  IF v_clean_utr !~ '^\d{12}$' THEN
    RAISE EXCEPTION 'Invalid UTR format: must be exactly 12 numeric digits' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (SELECT 1 FROM public.payments WHERE utr_number = v_clean_utr) THEN
    RAISE EXCEPTION 'UTR % has already been submitted', v_clean_utr USING ERRCODE = '23505';
  END IF;

  SELECT * INTO v_member
  FROM public.registration_members
  WHERE id = p_member_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Team membership record not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_member.user_id IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'Forbidden: you do not own this membership record' USING ERRCODE = '42501';
  END IF;

  IF v_member.payment_status NOT IN ('PENDING_PAYMENT', 'REJECTED') THEN
    RAISE EXCEPTION 'Team join pass is already in status % and cannot accept another UTR submission', v_member.payment_status
      USING ERRCODE = '22023';
  END IF;

  IF v_member.fee_inr <= 0 THEN
    RAISE EXCEPTION 'No payment is required for this team membership' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_reg FROM public.registrations WHERE id = v_member.registration_id;

  UPDATE public.registration_members
  SET utr_number = v_clean_utr,
      payment_status = 'PENDING_VERIFICATION',
      rejection_reason = NULL,
      submitted_at = NOW(),
      verified_by = NULL,
      verified_at = NULL
  WHERE id = v_member.id
  RETURNING * INTO v_member;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_user_id,
    v_profile.role,
    'MEMBER_PAYMENT_UTR_SUBMITTED',
    'registration_members',
    v_member.id::text,
    jsonb_build_object(
      'registration_id', v_member.registration_id,
      'pass_code', COALESCE(v_reg.pass_code, ''),
      'amount_inr', v_member.fee_inr,
      'utr_last4', right(v_clean_utr, 4)
    )
  );

  RETURN v_member;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_member_utr_tx(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_member_utr_tx(UUID, UUID, TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.verify_member_payment_tx(
  p_admin_id UUID,
  p_member_id UUID,
  p_decision TEXT,
  p_rejection_reason TEXT DEFAULT NULL,
  p_confirmed_amount_inr INTEGER DEFAULT NULL
)
RETURNS public.registration_members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin public.profiles%ROWTYPE;
  v_member public.registration_members%ROWTYPE;
  v_reg public.registrations%ROWTYPE;
  v_reason TEXT := NULLIF(trim(COALESCE(p_rejection_reason, '')), '');
BEGIN
  IF p_admin_id IS NULL OR p_member_id IS NULL THEN
    RAISE EXCEPTION 'Authentication and member ID required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_admin FROM public.profiles WHERE id = p_admin_id;
  IF NOT FOUND OR v_admin.is_active = false OR v_admin.role NOT IN ('admin', 'super_admin') THEN
    RAISE EXCEPTION 'Forbidden: active admin or super_admin required' USING ERRCODE = '42501';
  END IF;

  IF p_decision NOT IN ('VERIFIED', 'REJECTED') THEN
    RAISE EXCEPTION 'Decision must be VERIFIED or REJECTED' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_member
  FROM public.registration_members
  WHERE id = p_member_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Team membership payment record not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_member.payment_status <> 'PENDING_VERIFICATION' THEN
    RAISE EXCEPTION 'Team join payment has already been processed with status %', v_member.payment_status
      USING ERRCODE = '22023';
  END IF;

  IF p_decision = 'VERIFIED' THEN
    IF p_confirmed_amount_inr IS NULL OR p_confirmed_amount_inr <> v_member.fee_inr THEN
      RAISE EXCEPTION 'Confirmed bank amount (%) does not match expected amount (%)',
        COALESCE(p_confirmed_amount_inr::text, 'NULL'), v_member.fee_inr
        USING ERRCODE = '22023';
    END IF;
    v_reason := NULL;
  ELSE
    IF v_reason IS NULL OR char_length(v_reason) < 5 THEN
      RAISE EXCEPTION 'A rejection reason (at least 5 characters) is required when rejecting payment'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  SELECT * INTO v_reg FROM public.registrations WHERE id = v_member.registration_id;

  UPDATE public.registration_members
  SET payment_status = p_decision,
      rejection_reason = v_reason,
      verified_by = p_admin_id,
      verified_at = NOW()
  WHERE id = v_member.id
  RETURNING * INTO v_member;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_admin_id,
    v_admin.role,
    CASE WHEN p_decision = 'VERIFIED' THEN 'MEMBER_PAYMENT_VERIFIED' ELSE 'MEMBER_PAYMENT_REJECTED' END,
    'registration_members',
    v_member.id::text,
    jsonb_build_object(
      'registration_id', v_member.registration_id,
      'pass_code', COALESCE(v_reg.pass_code, ''),
      'amount_inr', v_member.fee_inr,
      'decision', p_decision,
      'rejection_reason', v_reason
    )
  );

  RETURN v_member;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_member_payment_tx(UUID, UUID, TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_member_payment_tx(UUID, UUID, TEXT, TEXT, INTEGER) TO service_role;
