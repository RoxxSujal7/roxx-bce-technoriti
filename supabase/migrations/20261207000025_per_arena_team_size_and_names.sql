-- ============================================================================
-- Per-competition team_size & team_name support for primary + additional arenas
-- ============================================================================

ALTER TABLE public.registration_arenas
  ADD COLUMN IF NOT EXISTS team_size integer NOT NULL DEFAULT 1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_registration_arenas_team_size'
      AND conrelid = 'public.registration_arenas'::regclass
  ) THEN
    ALTER TABLE public.registration_arenas
      ADD CONSTRAINT chk_registration_arenas_team_size
      CHECK (team_size >= 1 AND team_size <= 20);
  END IF;
END $$;

UPDATE public.registration_arenas ra
SET team_size = GREATEST(
  COALESCE(c.min_team_size, 1),
  LEAST(COALESCE(c.max_team_size, 20), COALESCE(r.team_size, 1))
)
FROM public.registrations r
JOIN public.competitions c ON c.id IS NOT NULL
WHERE ra.registration_id = r.id
  AND c.id = ra.competition_id;

DROP FUNCTION IF EXISTS public.create_registration_tx(
  uuid, text, text, text, text, text, text, integer, text[], text, text, text, text
);

CREATE OR REPLACE FUNCTION public.create_registration_tx(
  p_user_id uuid,
  p_full_name text,
  p_roll_number text,
  p_phone text,
  p_college text,
  p_branch text,
  p_primary_arena_id text,
  p_team_size integer,
  p_additional_arena_ids text[],
  p_accommodation_id text,
  p_idempotency_key text DEFAULT NULL::text,
  p_team_name text DEFAULT ''::text,
  p_year_of_study text DEFAULT NULL::text,
  p_additional_arenas jsonb DEFAULT NULL::jsonb
)
RETURNS public.registrations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_primary public.competitions%ROWTYPE;
  v_add_comp public.competitions%ROWTYPE;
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
  v_add_entries JSONB := '[]'::jsonb;
  v_item JSONB;
  v_item_id TEXT;
  v_item_size INTEGER;
  v_item_name TEXT;
  v_seen_ids TEXT[] := ARRAY[]::TEXT[];
  v_clean_idemp TEXT := NULLIF(trim(COALESCE(p_idempotency_key, '')), '');
  v_clean_team_name TEXT := trim(regexp_replace(COALESCE(p_team_name, ''), '[[:space:]]+', ' ', 'g'));
  v_clean_year TEXT := NULLIF(trim(COALESCE(p_year_of_study, '')), '');
  v_year_of_study TEXT;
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

  IF v_clean_year IS NOT NULL AND v_clean_year NOT IN ('1st Year', '2nd Year', '3rd Year', '4th Year') THEN
    RAISE EXCEPTION 'Invalid year of study: %', v_clean_year USING ERRCODE = '22023';
  END IF;
  v_year_of_study := COALESCE(v_clean_year, v_profile.year_of_study);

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

  v_team_entry_fee := CASE
    WHEN v_profile.has_paid_first_pass THEN v_repeat_fee
    ELSE v_first_fee
  END;

  v_primary_fee := 0;

  IF p_additional_arenas IS NOT NULL THEN
    IF jsonb_typeof(p_additional_arenas) <> 'array' OR jsonb_array_length(p_additional_arenas) > 10 THEN
      RAISE EXCEPTION 'Additional competitions must be an array of at most 10 entries' USING ERRCODE = '22023';
    END IF;
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_additional_arenas)
    LOOP
      v_item_id := trim(COALESCE(v_item->>'competition_id', ''));
      IF length(v_item_id) = 0 OR v_item_id = v_primary.id OR v_item_id = ANY(v_seen_ids) THEN
        CONTINUE;
      END IF;
      SELECT * INTO v_add_comp FROM public.competitions WHERE id = v_item_id AND is_active = true;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Invalid or inactive additional competition: %', v_item_id USING ERRCODE = '22023';
      END IF;
      IF length(trim(COALESCE(v_item->>'team_size', ''))) = 0 THEN
        v_item_size := v_add_comp.min_team_size;
      ELSIF trim(v_item->>'team_size') ~ '^\d{1,2}$' THEN
        v_item_size := trim(v_item->>'team_size')::integer;
      ELSE
        RAISE EXCEPTION 'Invalid team size for %', v_add_comp.title USING ERRCODE = '22023';
      END IF;
      IF v_item_size < v_add_comp.min_team_size OR v_item_size > v_add_comp.max_team_size THEN
        RAISE EXCEPTION 'Team size % is outside allowed range (% to %) for %',
          v_item_size, v_add_comp.min_team_size, v_add_comp.max_team_size, v_add_comp.title
          USING ERRCODE = '22023';
      END IF;
      v_item_name := trim(regexp_replace(COALESCE(NULLIF(v_item->>'team_name', ''), v_clean_team_name), '[[:space:]]+', ' ', 'g'));
      IF char_length(v_item_name) < 2 OR char_length(v_item_name) > 80 THEN
        RAISE EXCEPTION 'Team name for % must be between 2 and 80 characters', v_add_comp.title USING ERRCODE = '22023';
      END IF;
      v_seen_ids := array_append(v_seen_ids, v_item_id);
      v_add_entries := v_add_entries || jsonb_build_array(
        jsonb_build_object(
          'competition_id', v_add_comp.id,
          'title', v_add_comp.title,
          'team_size', v_item_size,
          'team_name', v_item_name
        )
      );
    END LOOP;
  ELSIF p_additional_arena_ids IS NOT NULL THEN
    SELECT COALESCE(ARRAY_AGG(DISTINCT trim(x)), ARRAY[]::TEXT[])
    INTO v_clean_additional
    FROM UNNEST(p_additional_arena_ids) AS x
    WHERE x IS NOT NULL AND length(trim(x)) > 0 AND trim(x) <> p_primary_arena_id;

    IF cardinality(v_clean_additional) > 10 THEN
      RAISE EXCEPTION 'Too many additional competitions requested (max 10)' USING ERRCODE = '22023';
    END IF;

    FOREACH v_item_id IN ARRAY v_clean_additional
    LOOP
      SELECT * INTO v_add_comp FROM public.competitions WHERE id = v_item_id AND is_active = true;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'One or more selected additional competitions are invalid or inactive' USING ERRCODE = '22023';
      END IF;
      v_item_size := GREATEST(v_add_comp.min_team_size, LEAST(v_add_comp.max_team_size, p_team_size));
      v_add_entries := v_add_entries || jsonb_build_array(
        jsonb_build_object(
          'competition_id', v_add_comp.id,
          'title', v_add_comp.title,
          'team_size', v_item_size,
          'team_name', v_clean_team_name
        )
      );
    END LOOP;
  END IF;

  v_additional_fee := jsonb_array_length(v_add_entries) * v_repeat_fee;

  SELECT COALESCE(c.title, ra.competition_id)
  INTO v_conflict_title
  FROM public.registration_arenas ra
  LEFT JOIN public.competitions c ON c.id = ra.competition_id
  WHERE ra.competition_id = v_primary.id
    AND length(trim(ra.team_name)) > 0
    AND lower(trim(regexp_replace(ra.team_name, '[[:space:]]+', ' ', 'g'))) = lower(v_clean_team_name)
  LIMIT 1;

  IF v_conflict_title IS NOT NULL THEN
    RAISE EXCEPTION 'Team name "%" is not available for %. Please choose a different team name.',
      v_clean_team_name, v_conflict_title
      USING ERRCODE = '22023';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(v_add_entries)
  LOOP
    SELECT COALESCE(c.title, ra.competition_id)
    INTO v_conflict_title
    FROM public.registration_arenas ra
    LEFT JOIN public.competitions c ON c.id = ra.competition_id
    WHERE ra.competition_id = (v_item->>'competition_id')
      AND length(trim(ra.team_name)) > 0
      AND lower(trim(regexp_replace(ra.team_name, '[[:space:]]+', ' ', 'g'))) = lower(v_item->>'team_name')
    LIMIT 1;

    IF v_conflict_title IS NOT NULL THEN
      RAISE EXCEPTION 'Team name "%" is not available for %. Please choose a different team name.',
        (v_item->>'team_name'), v_conflict_title
        USING ERRCODE = '22023';
    END IF;
  END LOOP;

  v_accom_fee := v_accom.price_per_person_inr * p_team_size;
  v_total := v_team_entry_fee + v_primary_fee + v_additional_fee + v_accom_fee;

  LOOP
    v_attempts := v_attempts + 1;
    v_pass_code := 'TR27-' || upper(encode(extensions.gen_random_bytes(5), 'hex'));
    BEGIN
      INSERT INTO public.registrations (
        user_id, pass_code, team_name, full_name, roll_number, phone, college, branch, year_of_study,
        primary_arena_id, team_size, accommodation_id,
        team_entry_fee_snapshot_inr,
        primary_fee_snapshot_inr, additional_fee_snapshot_inr,
        accommodation_fee_snapshot_inr, computed_total_inr,
        status, idempotency_key
      ) VALUES (
        p_user_id, v_pass_code, v_clean_team_name, trim(p_full_name), trim(p_roll_number), trim(p_phone),
        trim(p_college), trim(p_branch), v_year_of_study,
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
    INSERT INTO public.registration_arenas (registration_id, competition_id, is_primary, fee_snapshot_inr, team_name, team_size)
    SELECT v_created.id, v_primary.id, true, 0, v_clean_team_name, p_team_size
    UNION ALL
    SELECT v_created.id, (e->>'competition_id'), false, v_repeat_fee, (e->>'team_name'), (e->>'team_size')::integer
    FROM jsonb_array_elements(v_add_entries) AS e;
  EXCEPTION
    WHEN unique_violation THEN
      RAISE EXCEPTION 'One of the chosen team names is not available for its selected competition.'
        USING ERRCODE = '22023';
  END;

  UPDATE public.profiles
  SET full_name = trim(p_full_name),
      roll_number = trim(p_roll_number),
      phone = trim(p_phone),
      college = trim(p_college),
      branch = trim(p_branch),
      year_of_study = COALESCE(v_year_of_study, year_of_study),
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
      'additional_arenas', v_add_entries,
      'accommodation_id', v_accom.id,
      'year_of_study', v_year_of_study,
      'team_entry_fee_snapshot_inr', v_team_entry_fee,
      'has_paid_first_pass', v_profile.has_paid_first_pass,
      'computed_total_inr', v_total
    )
  );

  RETURN v_created;
END;
$function$;

DROP FUNCTION IF EXISTS public.update_registration_tx(
  uuid, uuid, text, text, text, text, text, text, integer, text[], text, text
);

CREATE OR REPLACE FUNCTION public.update_registration_tx(
  p_user_id uuid,
  p_registration_id uuid,
  p_full_name text,
  p_roll_number text,
  p_phone text,
  p_college text,
  p_branch text,
  p_primary_arena_id text,
  p_team_size integer,
  p_additional_arena_ids text[],
  p_accommodation_id text,
  p_team_name text DEFAULT NULL::text,
  p_additional_arenas jsonb DEFAULT NULL::jsonb
)
RETURNS public.registrations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_existing public.registrations%ROWTYPE;
  v_updated public.registrations%ROWTYPE;
  v_primary public.competitions%ROWTYPE;
  v_add_comp public.competitions%ROWTYPE;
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
  v_add_entries JSONB := '[]'::jsonb;
  v_item JSONB;
  v_item_id TEXT;
  v_item_size INTEGER;
  v_item_name TEXT;
  v_seen_ids TEXT[] := ARRAY[]::TEXT[];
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

  SELECT * INTO v_existing FROM public.registrations WHERE id = p_registration_id FOR UPDATE;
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
    SELECT 1 FROM public.payments
    WHERE registration_id = p_registration_id AND status IN ('PENDING_VERIFICATION', 'VERIFIED')
  ) INTO v_has_active_payment;
  IF v_has_active_payment THEN
    RAISE EXCEPTION 'Registration has an active payment pending verification or verified' USING ERRCODE = '22023';
  END IF;

  v_clean_team_name := trim(regexp_replace(COALESCE(p_team_name, v_existing.team_name, ''), '[[:space:]]+', ' ', 'g'));
  IF char_length(v_clean_team_name) < 2 OR char_length(v_clean_team_name) > 80 THEN
    RAISE EXCEPTION 'Team name must be between 2 and 80 characters' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_primary FROM public.competitions WHERE id = p_primary_arena_id AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or inactive primary competition: %', p_primary_arena_id USING ERRCODE = '22023';
  END IF;
  IF p_team_size < v_primary.min_team_size OR p_team_size > v_primary.max_team_size THEN
    RAISE EXCEPTION 'Team size % is outside allowed range (% to %) for %',
      p_team_size, v_primary.min_team_size, v_primary.max_team_size, v_primary.title USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_accom FROM public.accommodation_plans WHERE id = p_accommodation_id AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid accommodation plan: %', p_accommodation_id USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_pricing FROM public.pricing_settings WHERE id = 'default';
  v_first_fee := COALESCE(v_pricing.first_team_fee_inr, 250);
  v_repeat_fee := COALESCE(v_pricing.repeat_team_fee_inr, 100);
  v_team_entry_fee := CASE WHEN v_profile.has_paid_first_pass THEN v_repeat_fee ELSE v_first_fee END;
  v_primary_fee := 0;

  IF p_additional_arenas IS NOT NULL THEN
    IF jsonb_typeof(p_additional_arenas) <> 'array' OR jsonb_array_length(p_additional_arenas) > 10 THEN
      RAISE EXCEPTION 'Additional competitions must be an array of at most 10 entries' USING ERRCODE = '22023';
    END IF;
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_additional_arenas)
    LOOP
      v_item_id := trim(COALESCE(v_item->>'competition_id', ''));
      IF length(v_item_id) = 0 OR v_item_id = v_primary.id OR v_item_id = ANY(v_seen_ids) THEN
        CONTINUE;
      END IF;
      SELECT * INTO v_add_comp FROM public.competitions WHERE id = v_item_id AND is_active = true;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Invalid or inactive additional competition: %', v_item_id USING ERRCODE = '22023';
      END IF;
      IF length(trim(COALESCE(v_item->>'team_size', ''))) = 0 THEN
        v_item_size := v_add_comp.min_team_size;
      ELSIF trim(v_item->>'team_size') ~ '^\d{1,2}$' THEN
        v_item_size := trim(v_item->>'team_size')::integer;
      ELSE
        RAISE EXCEPTION 'Invalid team size for %', v_add_comp.title USING ERRCODE = '22023';
      END IF;
      IF v_item_size < v_add_comp.min_team_size OR v_item_size > v_add_comp.max_team_size THEN
        RAISE EXCEPTION 'Team size % is outside allowed range (% to %) for %',
          v_item_size, v_add_comp.min_team_size, v_add_comp.max_team_size, v_add_comp.title USING ERRCODE = '22023';
      END IF;
      v_item_name := trim(regexp_replace(COALESCE(NULLIF(v_item->>'team_name', ''), v_clean_team_name), '[[:space:]]+', ' ', 'g'));
      IF char_length(v_item_name) < 2 OR char_length(v_item_name) > 80 THEN
        RAISE EXCEPTION 'Team name for % must be between 2 and 80 characters', v_add_comp.title USING ERRCODE = '22023';
      END IF;
      v_seen_ids := array_append(v_seen_ids, v_item_id);
      v_add_entries := v_add_entries || jsonb_build_array(
        jsonb_build_object(
          'competition_id', v_add_comp.id,
          'title', v_add_comp.title,
          'team_size', v_item_size,
          'team_name', v_item_name
        )
      );
    END LOOP;
  ELSIF p_additional_arena_ids IS NOT NULL THEN
    SELECT COALESCE(ARRAY_AGG(DISTINCT trim(x)), ARRAY[]::TEXT[])
    INTO v_clean_additional
    FROM UNNEST(p_additional_arena_ids) AS x
    WHERE x IS NOT NULL AND length(trim(x)) > 0 AND trim(x) <> p_primary_arena_id;

    IF cardinality(v_clean_additional) > 10 THEN
      RAISE EXCEPTION 'Too many additional competitions requested (max 10)' USING ERRCODE = '22023';
    END IF;

    FOREACH v_item_id IN ARRAY v_clean_additional
    LOOP
      SELECT * INTO v_add_comp FROM public.competitions WHERE id = v_item_id AND is_active = true;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'One or more selected additional competitions are invalid or inactive' USING ERRCODE = '22023';
      END IF;
      v_item_size := GREATEST(v_add_comp.min_team_size, LEAST(v_add_comp.max_team_size, p_team_size));
      v_add_entries := v_add_entries || jsonb_build_array(
        jsonb_build_object(
          'competition_id', v_add_comp.id,
          'title', v_add_comp.title,
          'team_size', v_item_size,
          'team_name', v_clean_team_name
        )
      );
    END LOOP;
  END IF;

  v_additional_fee := jsonb_array_length(v_add_entries) * v_repeat_fee;

  SELECT COALESCE(c.title, ra.competition_id) INTO v_conflict_title
  FROM public.registration_arenas ra LEFT JOIN public.competitions c ON c.id = ra.competition_id
  WHERE ra.registration_id <> p_registration_id AND ra.competition_id = v_primary.id
    AND length(trim(ra.team_name)) > 0
    AND lower(trim(regexp_replace(ra.team_name, '[[:space:]]+', ' ', 'g'))) = lower(v_clean_team_name)
  LIMIT 1;
  IF v_conflict_title IS NOT NULL THEN
    RAISE EXCEPTION 'Team name "%" is not available for %. Please choose a different team name.',
      v_clean_team_name, v_conflict_title USING ERRCODE = '22023';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(v_add_entries)
  LOOP
    SELECT COALESCE(c.title, ra.competition_id) INTO v_conflict_title
    FROM public.registration_arenas ra LEFT JOIN public.competitions c ON c.id = ra.competition_id
    WHERE ra.registration_id <> p_registration_id AND ra.competition_id = (v_item->>'competition_id')
      AND length(trim(ra.team_name)) > 0
      AND lower(trim(regexp_replace(ra.team_name, '[[:space:]]+', ' ', 'g'))) = lower(v_item->>'team_name')
    LIMIT 1;
    IF v_conflict_title IS NOT NULL THEN
      RAISE EXCEPTION 'Team name "%" is not available for %. Please choose a different team name.',
        (v_item->>'team_name'), v_conflict_title USING ERRCODE = '22023';
    END IF;
  END LOOP;

  v_accom_fee := v_accom.price_per_person_inr * p_team_size;
  v_total := v_team_entry_fee + v_primary_fee + v_additional_fee + v_accom_fee;

  UPDATE public.registrations
  SET team_name = v_clean_team_name, full_name = trim(p_full_name), roll_number = trim(p_roll_number),
      phone = trim(p_phone), college = trim(p_college), branch = trim(p_branch),
      primary_arena_id = v_primary.id, team_size = p_team_size, accommodation_id = v_accom.id,
      team_entry_fee_snapshot_inr = v_team_entry_fee, primary_fee_snapshot_inr = 0,
      additional_fee_snapshot_inr = v_additional_fee, accommodation_fee_snapshot_inr = v_accom_fee,
      computed_total_inr = v_total, status = CASE WHEN v_total = 0 THEN 'VERIFIED' ELSE v_existing.status END,
      updated_at = NOW()
  WHERE id = p_registration_id RETURNING * INTO v_updated;

  DELETE FROM public.registration_arenas
  WHERE registration_id = p_registration_id
    AND competition_id <> v_primary.id
    AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_add_entries) AS e
      WHERE (e->>'competition_id') = public.registration_arenas.competition_id
    );

  BEGIN
    INSERT INTO public.registration_arenas (registration_id, competition_id, is_primary, fee_snapshot_inr, team_name, team_size)
    SELECT p_registration_id, v_primary.id, true, 0, v_clean_team_name, p_team_size
    UNION ALL
    SELECT p_registration_id, (e->>'competition_id'), false, v_repeat_fee, (e->>'team_name'), (e->>'team_size')::integer
    FROM jsonb_array_elements(v_add_entries) AS e
    ON CONFLICT (registration_id, competition_id) DO UPDATE
      SET is_primary = EXCLUDED.is_primary,
          fee_snapshot_inr = EXCLUDED.fee_snapshot_inr,
          team_name = EXCLUDED.team_name,
          team_size = EXCLUDED.team_size;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'One of the chosen team names is not available for its selected competition.' USING ERRCODE = '22023';
  END;

  UPDATE public.profiles
  SET full_name = trim(p_full_name), roll_number = trim(p_roll_number), phone = trim(p_phone),
      college = trim(p_college), branch = trim(p_branch),
      has_paid_first_pass = CASE WHEN v_total = 0 AND has_paid_first_pass = false THEN true ELSE has_paid_first_pass END,
      first_pass_verified_at = CASE WHEN v_total = 0 AND has_paid_first_pass = false THEN NOW() ELSE first_pass_verified_at END
  WHERE id = p_user_id;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_user_id, v_profile.role, 'REGISTRATION_UPDATED', 'registrations', p_registration_id::text,
    jsonb_build_object(
      'pass_code', v_updated.pass_code,
      'before', jsonb_build_object('team_name', v_existing.team_name, 'primary_arena_id', v_existing.primary_arena_id, 'team_size', v_existing.team_size, 'accommodation_id', v_existing.accommodation_id, 'team_entry_fee_snapshot_inr', v_existing.team_entry_fee_snapshot_inr, 'computed_total_inr', v_existing.computed_total_inr),
      'after', jsonb_build_object('team_name', v_clean_team_name, 'primary_arena_id', v_primary.id, 'team_size', p_team_size, 'additional_arenas', v_add_entries, 'accommodation_id', v_accom.id, 'team_entry_fee_snapshot_inr', v_team_entry_fee, 'computed_total_inr', v_total)
    )
  );

  RETURN v_updated;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_coordinator_roster_page(
  p_competition_ids text[] DEFAULT ARRAY[]::text[],
  p_offset integer DEFAULT 0,
  p_limit integer DEFAULT 20
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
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
                'team_name', ra.team_name,
                'team_size', ra.team_size,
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
$function$;
