-- ============================================================================
-- ROXX BCE TECHNORITI '27 — Migration 017: Unique Team Name Per Event
-- 1. Adds team_name to public.registrations and public.registration_arenas.
-- 2. Enforces case-insensitive & whitespace-normalized uniqueness per event.
-- 3. Adds check_team_name_availability() RPC for instant UI availability checks.
-- 4. Updates create_registration_tx, update_registration_tx, and
--    get_coordinator_roster_page to store, validate, and return team_name.
-- ============================================================================

-- 1. Add team_name columns
ALTER TABLE public.registrations
  ADD COLUMN IF NOT EXISTS team_name TEXT NOT NULL DEFAULT '';

ALTER TABLE public.registrations
  DROP CONSTRAINT IF EXISTS chk_registrations_team_name_len;
ALTER TABLE public.registrations
  ADD CONSTRAINT chk_registrations_team_name_len
  CHECK (char_length(team_name) <= 80);

ALTER TABLE public.registration_arenas
  ADD COLUMN IF NOT EXISTS team_name TEXT NOT NULL DEFAULT '';

ALTER TABLE public.registration_arenas
  DROP CONSTRAINT IF EXISTS chk_registration_arenas_team_name_len;
ALTER TABLE public.registration_arenas
  ADD CONSTRAINT chk_registration_arenas_team_name_len
  CHECK (char_length(team_name) <= 80);

-- Sync any existing registration_arenas rows if registrations already had team_name
UPDATE public.registration_arenas ra
SET team_name = r.team_name
FROM public.registrations r
WHERE r.id = ra.registration_id
  AND ra.team_name <> r.team_name;

-- Enforce per-competition case-insensitive + whitespace-normalized uniqueness
DROP INDEX IF EXISTS public.uq_registration_arenas_comp_team_name;
CREATE UNIQUE INDEX uq_registration_arenas_comp_team_name
  ON public.registration_arenas (
    competition_id,
    lower(trim(regexp_replace(team_name, '[[:space:]]+', ' ', 'g')))
  )
  WHERE length(trim(team_name)) > 0;

-- 2. Zero-PII availability check RPC for Register & Edit Registration forms
CREATE OR REPLACE FUNCTION public.check_team_name_availability(
  p_team_name TEXT,
  p_competition_ids TEXT[],
  p_exclude_registration_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_norm_name TEXT := lower(trim(regexp_replace(COALESCE(p_team_name, ''), '[[:space:]]+', ' ', 'g')));
  v_comp_ids TEXT[] := ARRAY[]::TEXT[];
  v_conflicts TEXT[] := ARRAY[]::TEXT[];
BEGIN
  IF char_length(v_norm_name) < 2 OR char_length(v_norm_name) > 80 THEN
    RETURN jsonb_build_object(
      'available', false,
      'reason', 'INVALID_LENGTH',
      'conflicting_competition_ids', '[]'::jsonb
    );
  END IF;

  IF p_competition_ids IS NOT NULL THEN
    SELECT COALESCE(ARRAY_AGG(DISTINCT trim(x)), ARRAY[]::TEXT[])
    INTO v_comp_ids
    FROM UNNEST(p_competition_ids) AS x
    WHERE x IS NOT NULL AND length(trim(x)) > 0;
  END IF;

  IF cardinality(v_comp_ids) = 0 THEN
    RETURN jsonb_build_object(
      'available', true,
      'conflicting_competition_ids', '[]'::jsonb
    );
  END IF;

  SELECT COALESCE(ARRAY_AGG(DISTINCT ra.competition_id ORDER BY ra.competition_id), ARRAY[]::TEXT[])
  INTO v_conflicts
  FROM public.registration_arenas ra
  WHERE ra.competition_id = ANY(v_comp_ids)
    AND length(trim(ra.team_name)) > 0
    AND lower(trim(regexp_replace(ra.team_name, '[[:space:]]+', ' ', 'g'))) = v_norm_name
    AND (p_exclude_registration_id IS NULL OR ra.registration_id <> p_exclude_registration_id);

  RETURN jsonb_build_object(
    'available', (cardinality(v_conflicts) = 0),
    'conflicting_competition_ids', to_jsonb(v_conflicts)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.check_team_name_availability(TEXT, TEXT[], UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_team_name_availability(TEXT, TEXT[], UUID) TO anon, authenticated, service_role;

-- 3. Update create_registration_tx with p_team_name & per-event uniqueness
DROP FUNCTION IF EXISTS public.create_registration_tx(
  UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT[], TEXT, TEXT
);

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
  v_prior_paid_count INTEGER := 0;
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
      'team_name', v_clean_team_name,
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

REVOKE ALL ON FUNCTION public.create_registration_tx(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT[], TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_registration_tx(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT[], TEXT, TEXT, TEXT) TO service_role;

-- 4. Update update_registration_tx with p_team_name & per-event uniqueness
DROP FUNCTION IF EXISTS public.update_registration_tx(
  UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT[], TEXT
);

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
  v_prior_paid_count INTEGER := 0;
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

-- 5. Include team_name in coordinator roster RPC
CREATE OR REPLACE FUNCTION public.get_coordinator_roster_page(
  p_competition_ids TEXT[] DEFAULT ARRAY[]::TEXT[],
  p_offset INTEGER DEFAULT 0,
  p_limit INTEGER DEFAULT 20
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_filter TEXT[] := COALESCE(p_competition_ids, ARRAY[]::TEXT[]);
  v_offset INTEGER := GREATEST(0, COALESCE(p_offset, 0));
  v_limit INTEGER := GREATEST(1, LEAST(100, COALESCE(p_limit, 20)));
  v_total BIGINT := 0;
  v_rows JSONB := '[]'::jsonb;
BEGIN
  WITH matched AS (
    SELECT r.id, r.created_at
    FROM public.registrations r
    WHERE cardinality(v_filter) = 0
       OR EXISTS (
         SELECT 1
         FROM public.registration_arenas ra
         WHERE ra.registration_id = r.id
           AND ra.competition_id = ANY(v_filter)
       )
  )
  SELECT COUNT(*)::BIGINT INTO v_total FROM matched;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', r.id,
        'pass_code', r.pass_code,
        'team_name', r.team_name,
        'full_name', r.full_name,
        'roll_number', r.roll_number,
        'phone', r.phone,
        'college', r.college,
        'branch', r.branch,
        'primary_arena_id', r.primary_arena_id,
        'team_size', r.team_size,
        'accommodation_id', r.accommodation_id,
        'status', r.status,
        'created_at', r.created_at,
        'primary_competition', CASE
          WHEN pc.id IS NULL THEN NULL
          ELSE jsonb_build_object('id', pc.id, 'title', pc.title)
        END,
        'arenas', COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'competition_id', ra.competition_id,
                'is_primary', ra.is_primary,
                'competition', CASE
                  WHEN ac.id IS NULL THEN NULL
                  ELSE jsonb_build_object('id', ac.id, 'title', ac.title)
                END
              )
              ORDER BY ra.is_primary DESC, ra.competition_id ASC
            )
            FROM public.registration_arenas ra
            LEFT JOIN public.competitions ac ON ac.id = ra.competition_id
            WHERE ra.registration_id = r.id
          ),
          '[]'::jsonb
        )
      )
      ORDER BY r.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_rows
  FROM (
    SELECT r.*
    FROM public.registrations r
    WHERE cardinality(v_filter) = 0
       OR EXISTS (
         SELECT 1
         FROM public.registration_arenas ra
         WHERE ra.registration_id = r.id
           AND ra.competition_id = ANY(v_filter)
       )
    ORDER BY r.created_at DESC
    OFFSET v_offset
    LIMIT v_limit
  ) r
  LEFT JOIN public.competitions pc ON pc.id = r.primary_arena_id;

  RETURN jsonb_build_object(
    'total', v_total,
    'rows', v_rows
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_coordinator_roster_page(TEXT[], INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_coordinator_roster_page(TEXT[], INTEGER, INTEGER) TO service_role;
