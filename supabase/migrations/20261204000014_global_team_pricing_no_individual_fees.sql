-- Enforce unified global pass pricing (first_team_fee_inr vs repeat_team_fee_inr)
-- with zero per-competition individual fees, and only count prior paid/submitted passes.

UPDATE public.competitions
SET fee_inr = 0,
    updated_at = NOW()
WHERE fee_inr <> 0;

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
  v_prior_paid_count INTEGER := 0;
  v_first_fee INTEGER := 250;
  v_repeat_fee INTEGER := 100;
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
  v_first_fee := COALESCE(v_pricing.first_team_fee_inr, 250);
  v_repeat_fee := COALESCE(v_pricing.repeat_team_fee_inr, 100);

  -- Only users who have already submitted/verified their first pass pay the repeat fee
  SELECT (
    (SELECT COUNT(*)::INTEGER
     FROM public.registrations
     WHERE user_id = p_user_id
       AND status IN ('PENDING_VERIFICATION', 'VERIFIED'))
    + (SELECT COUNT(*)::INTEGER
       FROM public.registration_members
       WHERE user_id = p_user_id
         AND payment_status IN ('PENDING_VERIFICATION', 'VERIFIED'))
  ) INTO v_prior_paid_count;

  v_team_entry_fee := CASE
    WHEN v_prior_paid_count = 0 THEN v_first_fee
    ELSE v_repeat_fee
  END;

  -- Individual competition pricing is disabled; entry is governed by global pass pricing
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

  v_accom_fee := v_accom.price_per_person_inr * p_team_size;
  v_total := v_team_entry_fee + v_primary_fee + v_additional_fee + v_accom_fee;

  LOOP
    v_attempts := v_attempts + 1;
    v_pass_code := 'TR27-' || upper(encode(extensions.gen_random_bytes(5), 'hex'));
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

  INSERT INTO public.registration_arenas (registration_id, competition_id, is_primary, fee_snapshot_inr)
  SELECT v_created.id, v_primary.id, true, 0
  UNION ALL
  SELECT v_created.id, c.id, false, v_repeat_fee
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
      'prior_paid_count', v_prior_paid_count,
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
  v_pricing public.pricing_settings%ROWTYPE;
  v_prior_paid_count INTEGER := 0;
  v_first_fee INTEGER := 250;
  v_repeat_fee INTEGER := 100;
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

  SELECT (
    (SELECT COUNT(*)::INTEGER
     FROM public.registrations
     WHERE user_id = p_user_id
       AND id <> p_registration_id
       AND status IN ('PENDING_VERIFICATION', 'VERIFIED'))
    + (SELECT COUNT(*)::INTEGER
       FROM public.registration_members
       WHERE user_id = p_user_id
         AND payment_status IN ('PENDING_VERIFICATION', 'VERIFIED'))
  ) INTO v_prior_paid_count;

  v_team_entry_fee := CASE
    WHEN v_prior_paid_count = 0 THEN v_first_fee
    ELSE v_repeat_fee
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

  INSERT INTO public.registration_arenas (registration_id, competition_id, is_primary, fee_snapshot_inr)
  SELECT p_registration_id, v_primary.id, true, 0
  UNION ALL
  SELECT p_registration_id, c.id, false, v_repeat_fee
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
  v_prior_paid_count INTEGER := 0;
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

  SELECT (
    (SELECT COUNT(*)::INTEGER
     FROM public.registrations
     WHERE user_id = p_user_id
       AND status IN ('PENDING_VERIFICATION', 'VERIFIED'))
    + (SELECT COUNT(*)::INTEGER
       FROM public.registration_members
       WHERE user_id = p_user_id
         AND payment_status IN ('PENDING_VERIFICATION', 'VERIFIED'))
  ) INTO v_prior_paid_count;

  v_join_fee := CASE
    WHEN v_prior_paid_count = 0 THEN v_first_fee
    ELSE v_repeat_fee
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
    IF v_existing_member.payment_status = 'PENDING_PAYMENT' AND v_existing_member.fee_inr IS DISTINCT FROM v_join_fee THEN
      UPDATE public.registration_members
      SET fee_inr = v_join_fee,
          payment_status = v_member_status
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
      'is_first_team', (v_prior_paid_count = 0)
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
    'is_first_team', (v_prior_paid_count = 0)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.join_registration_by_code_tx(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.join_registration_by_code_tx(UUID, TEXT) TO service_role;

-- Reconcile existing unpaid registrations (no submitted UTR) to the unified global pricing
UPDATE public.registrations r
SET team_entry_fee_snapshot_inr = COALESCE((SELECT first_team_fee_inr FROM public.pricing_settings WHERE id = 'default'), 250),
    primary_fee_snapshot_inr = 0,
    additional_fee_snapshot_inr = COALESCE((
      SELECT COUNT(*)::INTEGER * COALESCE((SELECT repeat_team_fee_inr FROM public.pricing_settings WHERE id = 'default'), 100)
      FROM public.registration_arenas ra
      WHERE ra.registration_id = r.id AND ra.is_primary = false
    ), 0),
    computed_total_inr = COALESCE((SELECT first_team_fee_inr FROM public.pricing_settings WHERE id = 'default'), 250)
      + COALESCE((
        SELECT COUNT(*)::INTEGER * COALESCE((SELECT repeat_team_fee_inr FROM public.pricing_settings WHERE id = 'default'), 100)
        FROM public.registration_arenas ra
        WHERE ra.registration_id = r.id AND ra.is_primary = false
      ), 0)
      + r.accommodation_fee_snapshot_inr,
    updated_at = NOW()
WHERE r.status = 'PENDING_PAYMENT'
  AND NOT EXISTS (SELECT 1 FROM public.payments p WHERE p.registration_id = r.id);
