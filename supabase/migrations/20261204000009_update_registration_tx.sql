-- Transactional registration editor for unpaid or rejected participant registrations.
-- Recomputes all fees server-side and keeps pass_code/status authoritative.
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
SET search_path = public
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_existing public.registrations%ROWTYPE;
  v_updated public.registrations%ROWTYPE;
  v_primary public.competitions%ROWTYPE;
  v_accom public.accommodation_plans%ROWTYPE;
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
    SELECT COUNT(*), COALESCE(SUM(c.fee_inr), 0)::INTEGER
    INTO v_add_found_count, v_additional_fee
    FROM public.competitions c
    WHERE c.id = ANY(v_clean_additional)
      AND c.is_active = true;

    IF v_add_found_count <> cardinality(v_clean_additional) THEN
      RAISE EXCEPTION 'One or more selected additional competitions are invalid or inactive' USING ERRCODE = '22023';
    END IF;
  END IF;

  v_accom_fee := v_accom.price_per_person_inr * p_team_size;
  v_total := v_primary_fee + v_additional_fee + v_accom_fee;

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
        'computed_total_inr', v_existing.computed_total_inr
      ),
      'after', jsonb_build_object(
        'primary_arena_id', v_primary.id,
        'team_size', p_team_size,
        'accommodation_id', v_accom.id,
        'computed_total_inr', v_total
      )
    )
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.update_registration_tx(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT[], TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_registration_tx(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT[], TEXT) TO service_role;
