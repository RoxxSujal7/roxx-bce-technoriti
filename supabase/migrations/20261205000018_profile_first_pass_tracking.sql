-- ============================================================================
-- ROXX BCE TECHNORITI '27 — Migration 018: Profile-Level First Pass Tracking
-- 1. Tracks has_paid_first_pass + first_pass_verified_at directly on public.profiles.
-- 2. Strictly requires VERIFIED payment before unlocking repeat_team_fee_inr (100).
-- 3. Protects has_paid_first_pass & first_pass_verified_at in profile trigger.
-- 4. Updates verify_payment_tx & verify_member_payment_tx to unlock the profile
--    upon first VERIFIED payment and refresh any remaining unpaid passes to 100.
-- 5. Updates create_registration_tx, update_registration_tx, and
--    join_registration_by_code_tx (preserving team_name from Migration 017).
-- ============================================================================

-- 1. Add profile tracking columns
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS has_paid_first_pass BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS first_pass_verified_at TIMESTAMPTZ;

-- Backfill any existing profiles that already have a VERIFIED registration or team join
UPDATE public.profiles p
SET has_paid_first_pass = true,
    first_pass_verified_at = COALESCE(
      p.first_pass_verified_at,
      (
        SELECT MIN(pay.verified_at)
        FROM public.payments pay
        WHERE pay.user_id = p.id
          AND pay.status = 'VERIFIED'
      ),
      (
        SELECT MIN(rm.verified_at)
        FROM public.registration_members rm
        WHERE rm.user_id = p.id
          AND rm.payment_status = 'VERIFIED'
      ),
      NOW()
    )
WHERE p.has_paid_first_pass = false
  AND (
    EXISTS (
      SELECT 1
      FROM public.registrations r
      WHERE r.user_id = p.id
        AND r.status = 'VERIFIED'
    )
    OR EXISTS (
      SELECT 1
      FROM public.registration_members rm
      WHERE rm.user_id = p.id
        AND rm.payment_status = 'VERIFIED'
    )
  );

-- 2. Harden profile mutation guard so participants cannot tamper with has_paid_first_pass
CREATE OR REPLACE FUNCTION public.prevent_privileged_profile_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_user NOT IN ('postgres', 'supabase_admin', 'service_role') THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.is_active IS DISTINCT FROM OLD.is_active
       OR NEW.email IS DISTINCT FROM OLD.email
       OR NEW.id IS DISTINCT FROM OLD.id
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR NEW.has_paid_first_pass IS DISTINCT FROM OLD.has_paid_first_pass
       OR NEW.first_pass_verified_at IS DISTINCT FROM OLD.first_pass_verified_at THEN
      RAISE EXCEPTION 'Forbidden: privileged profile attributes cannot be modified by participant requests'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- 3. Update create_registration_tx to check v_profile.has_paid_first_pass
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
  p_idempotency_key TEXT DEFAULT NULL,
  p_team_name TEXT DEFAULT ''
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
  v_first_fee INTEGER := 250;
  v_repeat_fee INTEGER := 100;
  v_team_entry_fee INTEGER := 0;
  v_primary_fee INTEGER := 0;
  v_additional_fee INTEGER := 0;
  v_accom_fee INTEGER := 0;
  v_total INTEGER := 0;
  v_clean_additional TEXT[] := ARRAY[]::TEXT[];
  v_all_arena_ids TEXT[] := ARRAY[]::TEXT[];
  v_add_found_count INTEGER := 0;
  v_clean_idemp TEXT := NULLIF(trim(COALESCE(p_idempotency_key, '')), '');
  v_clean_team_name TEXT := trim(regexp_replace(COALESCE(p_team_name, ''), '[[:space:]]+', ' ', 'g'));
  v_conflict_title TEXT;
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

  IF char_length(v_clean_team_name) < 2 OR char_length(v_clean_team_name) > 80 THEN
    RAISE EXCEPTION 'Team name must be between 2 and 80 characters' USING ERRCODE = '22023';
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
  v_first_fee := COALESCE(v_pricing.first_team_fee_inr, 250);
  v_repeat_fee := COALESCE(v_pricing.repeat_team_fee_inr, 100);

  -- Repeat fee unlocks strictly after the profile's first payment is VERIFIED
  v_team_entry_fee := CASE
    WHEN v_profile.has_paid_first_pass THEN v_repeat_fee
    ELSE v_first_fee
  END;

  v_primary_fee := 0;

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
    SELECT COUNT(*)::INTEGER
    INTO v_add_found_count
    FROM public.competitions c
    WHERE c.id = ANY(v_clean_additional)
      AND c.is_active = true;

    IF v_add_found_count <> cardinality(v_clean_additional) THEN
      RAISE EXCEPTION 'One or more selected additional competitions are invalid or inactive' USING ERRCODE = '22023';
    END IF;

    v_additional_fee := cardinality(v_clean_additional) * v_repeat_fee;
  END IF;

  v_all_arena_ids := ARRAY[v_primary.id] || v_clean_additional;

  SELECT COALESCE(c.title, ra.competition_id)
  INTO v_conflict_title
  FROM public.registration_arenas ra
  LEFT JOIN public.competitions c ON c.id = ra.competition_id
  WHERE ra.competition_id = ANY(v_all_arena_ids)
    AND length(trim(ra.team_name)) > 0
    AND lower(trim(regexp_replace(ra.team_name, '[[:space:]]+', ' ', 'g'))) = lower(v_clean_team_name)
  LIMIT 1;

  IF v_conflict_title IS NOT NULL THEN
    RAISE EXCEPTION 'Team name "%" is not available for %. Please choose a different team name.',
      v_clean_team_name, v_conflict_title
      USING ERRCODE = '22023';
  END IF;

  v_accom_fee := v_accom.price_per_person_inr * p_team_size;
  v_total := v_team_entry_fee + v_primary_fee + v_additional_fee + v_accom_fee;

  LOOP
    v_attempts := v_attempts + 1;
    v_pass_code := 'TR27-' || upper(encode(extensions.gen_random_bytes(5), 'hex'));
    BEGIN
      INSERT INTO public.registrations (
        user_id, pass_code, team_name, full_name, roll_number, phone, college, branch,
        primary_arena_id, team_size, accommodation_id,
        team_entry_fee_snapshot_inr,
        primary_fee_snapshot_inr, additional_fee_snapshot_inr,
        accommodation_fee_snapshot_inr, computed_total_inr,
        status, idempotency_key
      ) VALUES (
        p_user_id, v_pass_code, v_clean_team_name, trim(p_full_name), trim(p_roll_number), trim(p_phone),
        trim(p_college), trim(p_branch),
        v_primary.id, p_team_size, v_accom.id,
        v_team_entry_fee,
        0, v_additional_fee, v_accom_fee, v_total,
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

  BEGIN
    INSERT INTO public.registration_arenas (registration_id, competition_id, is_primary, fee_snapshot_inr, team_name)
    SELECT v_created.id, v_primary.id, true, 0, v_clean_team_name
    UNION ALL
    SELECT v_created.id, c.id, false, v_repeat_fee, v_clean_team_name
    FROM public.competitions c
    WHERE c.id = ANY(v_clean_additional)
      AND c.is_active = true;
  EXCEPTION
    WHEN unique_violation THEN
      RAISE EXCEPTION 'Team name "%" is not available for one of the selected competitions.', v_clean_team_name
        USING ERRCODE = '22023';
  END;

  UPDATE public.profiles
  SET full_name = trim(p_full_name),
      roll_number = trim(p_roll_number),
      phone = trim(p_phone),
      college = trim(p_college),
      branch = trim(p_branch),
      has_paid_first_pass = CASE
        WHEN v_total = 0 AND has_paid_first_pass = false THEN true
        ELSE has_paid_first_pass
      END,
      first_pass_verified_at = CASE
        WHEN v_total = 0 AND has_paid_first_pass = false THEN NOW()
        ELSE first_pass_verified_at
      END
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
      'team_name', v_clean_team_name,
      'primary_arena_id', v_primary.id,
      'team_size', p_team_size,
      'accommodation_id', v_accom.id,
      'team_entry_fee_snapshot_inr', v_team_entry_fee,
      'has_paid_first_pass', v_profile.has_paid_first_pass,
      'computed_total_inr', v_total
    )
  );

  RETURN v_created;
END;
$$;

REVOKE ALL ON FUNCTION public.create_registration_tx(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT[], TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_registration_tx(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT[], TEXT, TEXT, TEXT) TO service_role;

-- 4. Update update_registration_tx to check v_profile.has_paid_first_pass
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
  p_accommodation_id TEXT,
  p_team_name TEXT DEFAULT NULL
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
  v_pricing public.pricing_settings%ROWTYPE;
  v_first_fee INTEGER := 250;
  v_repeat_fee INTEGER := 100;
  v_team_entry_fee INTEGER := 0;
  v_primary_fee INTEGER := 0;
  v_additional_fee INTEGER := 0;
  v_accom_fee INTEGER := 0;
  v_total INTEGER := 0;
  v_clean_additional TEXT[] := ARRAY[]::TEXT[];
  v_all_arena_ids TEXT[] := ARRAY[]::TEXT[];
  v_add_found_count INTEGER := 0;
  v_has_active_payment BOOLEAN := false;
  v_clean_team_name TEXT;
  v_conflict_title TEXT;
BEGIN
  IF p_user_id IS NULL OR p_registration_id IS NULL THEN
    RAISE EXCEPTION 'Authentication and registration ID are required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id FOR UPDATE;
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

  v_clean_team_name := trim(regexp_replace(COALESCE(p_team_name, v_existing.team_name, ''), '[[:space:]]+', ' ', 'g'));
  IF char_length(v_clean_team_name) < 2 OR char_length(v_clean_team_name) > 80 THEN
    RAISE EXCEPTION 'Team name must be between 2 and 80 characters' USING ERRCODE = '22023';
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
  v_first_fee := COALESCE(v_pricing.first_team_fee_inr, 250);
  v_repeat_fee := COALESCE(v_pricing.repeat_team_fee_inr, 100);

  v_team_entry_fee := CASE
    WHEN v_profile.has_paid_first_pass THEN v_repeat_fee
    ELSE v_first_fee
  END;

  v_primary_fee := 0;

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
    SELECT COUNT(*)::INTEGER
    INTO v_add_found_count
    FROM public.competitions c
    WHERE c.id = ANY(v_clean_additional)
      AND c.is_active = true;

    IF v_add_found_count <> cardinality(v_clean_additional) THEN
      RAISE EXCEPTION 'One or more selected additional competitions are invalid or inactive' USING ERRCODE = '22023';
    END IF;

    v_additional_fee := cardinality(v_clean_additional) * v_repeat_fee;
  END IF;

  v_all_arena_ids := ARRAY[v_primary.id] || v_clean_additional;

  SELECT COALESCE(c.title, ra.competition_id)
  INTO v_conflict_title
  FROM public.registration_arenas ra
  LEFT JOIN public.competitions c ON c.id = ra.competition_id
  WHERE ra.registration_id <> p_registration_id
    AND ra.competition_id = ANY(v_all_arena_ids)
    AND length(trim(ra.team_name)) > 0
    AND lower(trim(regexp_replace(ra.team_name, '[[:space:]]+', ' ', 'g'))) = lower(v_clean_team_name)
  LIMIT 1;

  IF v_conflict_title IS NOT NULL THEN
    RAISE EXCEPTION 'Team name "%" is not available for %. Please choose a different team name.',
      v_clean_team_name, v_conflict_title
      USING ERRCODE = '22023';
  END IF;

  v_accom_fee := v_accom.price_per_person_inr * p_team_size;
  v_total := v_team_entry_fee + v_primary_fee + v_additional_fee + v_accom_fee;

  UPDATE public.registrations
  SET team_name = v_clean_team_name,
      full_name = trim(p_full_name),
      roll_number = trim(p_roll_number),
      phone = trim(p_phone),
      college = trim(p_college),
      branch = trim(p_branch),
      primary_arena_id = v_primary.id,
      team_size = p_team_size,
      accommodation_id = v_accom.id,
      team_entry_fee_snapshot_inr = v_team_entry_fee,
      primary_fee_snapshot_inr = 0,
      additional_fee_snapshot_inr = v_additional_fee,
      accommodation_fee_snapshot_inr = v_accom_fee,
      computed_total_inr = v_total,
      status = CASE WHEN v_total = 0 THEN 'VERIFIED' ELSE v_existing.status END,
      updated_at = NOW()
  WHERE id = p_registration_id
  RETURNING * INTO v_updated;

  DELETE FROM public.registration_arenas
  WHERE registration_id = p_registration_id
    AND competition_id <> v_primary.id
    AND NOT (competition_id = ANY(v_clean_additional));

  BEGIN
    UPDATE public.registration_arenas
    SET team_name = v_clean_team_name
    WHERE registration_id = p_registration_id;

    INSERT INTO public.registration_arenas (registration_id, competition_id, is_primary, fee_snapshot_inr, team_name)
    SELECT p_registration_id, v_primary.id, true, 0, v_clean_team_name
    UNION ALL
    SELECT p_registration_id, c.id, false, v_repeat_fee, v_clean_team_name
    FROM public.competitions c
    WHERE cardinality(v_clean_additional) > 0
      AND c.id = ANY(v_clean_additional)
      AND c.is_active = true
    ON CONFLICT (registration_id, competition_id) DO UPDATE
      SET is_primary = EXCLUDED.is_primary,
          fee_snapshot_inr = EXCLUDED.fee_snapshot_inr,
          team_name = EXCLUDED.team_name;
  EXCEPTION
    WHEN unique_violation THEN
      RAISE EXCEPTION 'Team name "%" is not available for one of the selected competitions.', v_clean_team_name
        USING ERRCODE = '22023';
  END;

  UPDATE public.profiles
  SET full_name = trim(p_full_name),
      roll_number = trim(p_roll_number),
      phone = trim(p_phone),
      college = trim(p_college),
      branch = trim(p_branch),
      has_paid_first_pass = CASE
        WHEN v_total = 0 AND has_paid_first_pass = false THEN true
        ELSE has_paid_first_pass
      END,
      first_pass_verified_at = CASE
        WHEN v_total = 0 AND has_paid_first_pass = false THEN NOW()
        ELSE first_pass_verified_at
      END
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
        'team_name', v_existing.team_name,
        'primary_arena_id', v_existing.primary_arena_id,
        'team_size', v_existing.team_size,
        'accommodation_id', v_existing.accommodation_id,
        'team_entry_fee_snapshot_inr', v_existing.team_entry_fee_snapshot_inr,
        'computed_total_inr', v_existing.computed_total_inr
      ),
      'after', jsonb_build_object(
        'team_name', v_clean_team_name,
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

REVOKE ALL ON FUNCTION public.update_registration_tx(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT[], TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_registration_tx(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT[], TEXT, TEXT) TO service_role;

-- 5. Update join_registration_by_code_tx to check v_profile.has_paid_first_pass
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
  v_first_fee INTEGER := 250;
  v_repeat_fee INTEGER := 100;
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

  IF v_clean_code !~ '^TR27-[A-Z0-9]{4,24}$' THEN
    RAISE EXCEPTION 'Invalid team code format (expected TR27-...)' USING ERRCODE = '22023';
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

  SELECT * INTO v_pricing FROM public.pricing_settings WHERE id = 'default';
  v_first_fee := COALESCE(v_pricing.first_team_fee_inr, 250);
  v_repeat_fee := COALESCE(v_pricing.repeat_team_fee_inr, 100);

  v_join_fee := CASE
    WHEN v_profile.has_paid_first_pass THEN v_repeat_fee
    ELSE v_first_fee
  END;

  v_member_status := CASE
    WHEN v_join_fee = 0 THEN 'VERIFIED'
    ELSE 'PENDING_PAYMENT'
  END;

  SELECT * INTO v_existing_member
  FROM public.registration_members
  WHERE registration_id = v_reg.id AND user_id = p_user_id
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing_member.payment_status IN ('PENDING_PAYMENT', 'REJECTED')
       AND v_existing_member.fee_inr IS DISTINCT FROM v_join_fee THEN
      UPDATE public.registration_members
      SET fee_inr = v_join_fee,
          payment_status = CASE WHEN v_join_fee = 0 THEN 'VERIFIED' ELSE v_existing_member.payment_status END
      WHERE id = v_existing_member.id
      RETURNING * INTO v_existing_member;
    END IF;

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

  IF v_join_fee = 0 AND v_profile.has_paid_first_pass = false THEN
    UPDATE public.profiles
    SET has_paid_first_pass = true,
        first_pass_verified_at = NOW()
    WHERE id = p_user_id;
  END IF;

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
      'is_first_team', (NOT v_profile.has_paid_first_pass)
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
    'is_first_team', (NOT v_profile.has_paid_first_pass)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.join_registration_by_code_tx(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.join_registration_by_code_tx(UUID, TEXT) TO service_role;

-- 6. Internal helper to unlock repeat pricing for a profile on first VERIFIED payment
--    and refresh any remaining unpaid (no submitted UTR) registrations/memberships to repeat fee
CREATE OR REPLACE FUNCTION private.mark_profile_first_pass_verified(
  p_user_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner public.profiles%ROWTYPE;
  v_pricing public.pricing_settings%ROWTYPE;
  v_repeat_fee INTEGER := 100;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT * INTO v_owner FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND OR v_owner.has_paid_first_pass = true THEN
    RETURN false;
  END IF;

  UPDATE public.profiles
  SET has_paid_first_pass = true,
      first_pass_verified_at = NOW()
  WHERE id = p_user_id;

  SELECT * INTO v_pricing FROM public.pricing_settings WHERE id = 'default';
  v_repeat_fee := COALESCE(v_pricing.repeat_team_fee_inr, 100);

  -- Refresh remaining unpaid registrations (that have no submitted/verified payment) to repeat fee
  UPDATE public.registrations r
  SET team_entry_fee_snapshot_inr = v_repeat_fee,
      computed_total_inr = v_repeat_fee + r.additional_fee_snapshot_inr + r.accommodation_fee_snapshot_inr,
      status = CASE
        WHEN (v_repeat_fee + r.additional_fee_snapshot_inr + r.accommodation_fee_snapshot_inr) = 0 THEN 'VERIFIED'
        ELSE r.status
      END,
      updated_at = NOW()
  WHERE r.user_id = p_user_id
    AND r.status IN ('PENDING_PAYMENT', 'REJECTED')
    AND NOT EXISTS (
      SELECT 1
      FROM public.payments p
      WHERE p.registration_id = r.id
        AND p.status IN ('PENDING_VERIFICATION', 'VERIFIED')
    );

  -- Refresh remaining unpaid team join memberships to repeat fee
  UPDATE public.registration_members rm
  SET fee_inr = v_repeat_fee,
      payment_status = CASE
        WHEN v_repeat_fee = 0 THEN 'VERIFIED'
        ELSE rm.payment_status
      END
  WHERE rm.user_id = p_user_id
    AND rm.payment_status IN ('PENDING_PAYMENT', 'REJECTED');

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION private.mark_profile_first_pass_verified(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.mark_profile_first_pass_verified(UUID) TO service_role;

-- 7. Update verify_payment_tx to mark profile.has_paid_first_pass = true on VERIFIED
CREATE OR REPLACE FUNCTION public.verify_payment_tx(
  p_admin_id UUID,
  p_payment_id UUID,
  p_decision TEXT,
  p_rejection_reason TEXT DEFAULT NULL,
  p_confirmed_amount_inr INTEGER DEFAULT NULL
)
RETURNS public.payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin public.profiles%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_reg public.registrations%ROWTYPE;
  v_reason TEXT := NULLIF(trim(COALESCE(p_rejection_reason, '')), '');
  v_first_pass_unlocked BOOLEAN := false;
BEGIN
  IF p_admin_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_admin FROM public.profiles WHERE id = p_admin_id;
  IF NOT FOUND OR v_admin.is_active = false OR v_admin.role NOT IN ('admin', 'super_admin') THEN
    RAISE EXCEPTION 'Forbidden: active admin or super_admin required' USING ERRCODE = '42501';
  END IF;

  IF p_decision NOT IN ('VERIFIED', 'REJECTED') THEN
    RAISE EXCEPTION 'Decision must be VERIFIED or REJECTED' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment submission not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_payment.status <> 'PENDING_VERIFICATION' THEN
    RAISE EXCEPTION 'Payment has already been processed with status %', v_payment.status
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_reg
  FROM public.registrations
  WHERE id = v_payment.registration_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parent registration record missing' USING ERRCODE = 'P0002';
  END IF;

  IF v_reg.status <> 'PENDING_VERIFICATION' THEN
    RAISE EXCEPTION 'Registration is not awaiting verification (current status: %)', v_reg.status
      USING ERRCODE = '22023';
  END IF;

  IF p_decision = 'VERIFIED' THEN
    IF p_confirmed_amount_inr IS NULL OR p_confirmed_amount_inr <> v_payment.amount_inr THEN
      RAISE EXCEPTION 'Confirmed bank amount (%) does not match expected amount (%)',
        COALESCE(p_confirmed_amount_inr::text, 'NULL'), v_payment.amount_inr
        USING ERRCODE = '22023';
    END IF;
    v_reason := NULL;
  ELSE
    IF v_reason IS NULL OR char_length(v_reason) < 5 THEN
      RAISE EXCEPTION 'A rejection reason (at least 5 characters) is required when rejecting payment'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.payments
  SET status = p_decision,
      rejection_reason = v_reason,
      verified_by = p_admin_id,
      verified_at = NOW()
  WHERE id = v_payment.id
  RETURNING * INTO v_payment;

  UPDATE public.registrations
  SET status = p_decision
  WHERE id = v_reg.id;

  IF p_decision = 'VERIFIED' THEN
    v_first_pass_unlocked := private.mark_profile_first_pass_verified(v_reg.user_id);
  END IF;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_admin_id,
    v_admin.role,
    CASE WHEN p_decision = 'VERIFIED' THEN 'PAYMENT_VERIFIED' ELSE 'PAYMENT_REJECTED' END,
    'payments',
    v_payment.id::text,
    jsonb_build_object(
      'registration_id', v_reg.id,
      'pass_code', v_reg.pass_code,
      'amount_inr', v_payment.amount_inr,
      'decision', p_decision,
      'rejection_reason', v_reason,
      'first_pass_unlocked', v_first_pass_unlocked
    )
  );

  RETURN v_payment;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_payment_tx(UUID, UUID, TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_payment_tx(UUID, UUID, TEXT, TEXT, INTEGER) TO service_role;

-- 8. Update verify_member_payment_tx to mark profile.has_paid_first_pass = true on VERIFIED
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
  v_first_pass_unlocked BOOLEAN := false;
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

  IF p_decision = 'VERIFIED' THEN
    v_first_pass_unlocked := private.mark_profile_first_pass_verified(v_member.user_id);
  END IF;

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
      'rejection_reason', v_reason,
      'first_pass_unlocked', v_first_pass_unlocked
    )
  );

  RETURN v_member;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_member_payment_tx(UUID, UUID, TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_member_payment_tx(UUID, UUID, TEXT, TEXT, INTEGER) TO service_role;

-- 9. Reconcile any unpaid registrations (no active payment) for unverified profiles back to first_team_fee_inr
UPDATE public.registrations r
SET team_entry_fee_snapshot_inr = CASE
      WHEN p.has_paid_first_pass THEN COALESCE((SELECT repeat_team_fee_inr FROM public.pricing_settings WHERE id = 'default'), 100)
      ELSE COALESCE((SELECT first_team_fee_inr FROM public.pricing_settings WHERE id = 'default'), 250)
    END,
    primary_fee_snapshot_inr = 0,
    computed_total_inr = (
      CASE
        WHEN p.has_paid_first_pass THEN COALESCE((SELECT repeat_team_fee_inr FROM public.pricing_settings WHERE id = 'default'), 100)
        ELSE COALESCE((SELECT first_team_fee_inr FROM public.pricing_settings WHERE id = 'default'), 250)
      END
    ) + r.additional_fee_snapshot_inr + r.accommodation_fee_snapshot_inr,
    updated_at = NOW()
FROM public.profiles p
WHERE p.id = r.user_id
  AND r.status IN ('PENDING_PAYMENT', 'REJECTED')
  AND NOT EXISTS (
    SELECT 1
    FROM public.payments pay
    WHERE pay.registration_id = r.id
      AND pay.status IN ('PENDING_VERIFICATION', 'VERIFIED')
  );
