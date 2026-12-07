-- ============================================================================
-- Optimize registration RPCs (eliminate N+1 loops) and add pass_code pattern index
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_registrations_pass_code_pattern
  ON public.registrations (pass_code text_pattern_ops);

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
  v_rec RECORD;
  v_item_size INTEGER;
  v_clean_idemp TEXT := NULLIF(trim(COALESCE(p_idempotency_key, '')), '');
  v_clean_team_name TEXT := trim(regexp_replace(COALESCE(p_team_name, ''), '[[:space:]]+', ' ', 'g'));
  v_clean_year TEXT := NULLIF(trim(COALESCE(p_year_of_study, '')), '');
  v_year_of_study TEXT;
  v_conflict_title TEXT;
  v_conflict_name TEXT;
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

    FOR v_rec IN
      WITH raw_items AS (
        SELECT
          ord,
          trim(COALESCE(elem->>'competition_id', '')) AS competition_id,
          trim(COALESCE(elem->>'team_size', '')) AS raw_size,
          trim(regexp_replace(COALESCE(NULLIF(elem->>'team_name', ''), v_clean_team_name), '[[:space:]]+', ' ', 'g')) AS team_name
        FROM jsonb_array_elements(p_additional_arenas) WITH ORDINALITY AS t(elem, ord)
      ),
      deduped AS (
        SELECT DISTINCT ON (competition_id)
          ord, competition_id, raw_size, team_name
        FROM raw_items
        WHERE length(competition_id) > 0 AND competition_id <> v_primary.id
        ORDER BY competition_id, ord
      )
      SELECT
        d.competition_id,
        d.raw_size,
        d.team_name,
        c.id AS found_id,
        c.title,
        c.min_team_size,
        c.max_team_size
      FROM deduped d
      LEFT JOIN public.competitions c
        ON c.id = d.competition_id AND c.is_active = true
      ORDER BY d.ord
    LOOP
      IF v_rec.found_id IS NULL THEN
        RAISE EXCEPTION 'Invalid or inactive additional competition: %', v_rec.competition_id USING ERRCODE = '22023';
      END IF;
      IF length(v_rec.raw_size) = 0 THEN
        v_item_size := v_rec.min_team_size;
      ELSIF v_rec.raw_size ~ '^\d{1,2}$' THEN
        v_item_size := v_rec.raw_size::integer;
      ELSE
        RAISE EXCEPTION 'Invalid team size for %', v_rec.title USING ERRCODE = '22023';
      END IF;
      IF v_item_size < v_rec.min_team_size OR v_item_size > v_rec.max_team_size THEN
        RAISE EXCEPTION 'Team size % is outside allowed range (% to %) for %',
          v_item_size, v_rec.min_team_size, v_rec.max_team_size, v_rec.title
          USING ERRCODE = '22023';
      END IF;
      IF char_length(v_rec.team_name) < 2 OR char_length(v_rec.team_name) > 80 THEN
        RAISE EXCEPTION 'Team name for % must be between 2 and 80 characters', v_rec.title USING ERRCODE = '22023';
      END IF;
      v_add_entries := v_add_entries || jsonb_build_array(
        jsonb_build_object(
          'competition_id', v_rec.found_id,
          'title', v_rec.title,
          'team_size', v_item_size,
          'team_name', v_rec.team_name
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

    IF cardinality(v_clean_additional) > 0 THEN
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'competition_id', c.id,
            'title', c.title,
            'team_size', GREATEST(c.min_team_size, LEAST(c.max_team_size, p_team_size)),
            'team_name', v_clean_team_name
          )
        ),
        '[]'::jsonb
      )
      INTO v_add_entries
      FROM public.competitions c
      WHERE c.id = ANY(v_clean_additional) AND c.is_active = true;

      IF jsonb_array_length(v_add_entries) <> cardinality(v_clean_additional) THEN
        RAISE EXCEPTION 'One or more selected additional competitions are invalid or inactive' USING ERRCODE = '22023';
      END IF;
    END IF;
  END IF;

  v_additional_fee := jsonb_array_length(v_add_entries) * v_repeat_fee;

  -- Single set-based conflict check across primary + additional arenas
  WITH desired_arenas AS (
    SELECT v_primary.id AS competition_id, v_clean_team_name AS team_name
    UNION ALL
    SELECT (e->>'competition_id'), (e->>'team_name')
    FROM jsonb_array_elements(v_add_entries) AS e
  )
  SELECT COALESCE(c.title, ra.competition_id), d.team_name
  INTO v_conflict_title, v_conflict_name
  FROM desired_arenas d
  JOIN public.registration_arenas ra
    ON ra.competition_id = d.competition_id
   AND length(trim(ra.team_name)) > 0
   AND lower(trim(regexp_replace(ra.team_name, '[[:space:]]+', ' ', 'g'))) = lower(d.team_name)
  LEFT JOIN public.competitions c ON c.id = ra.competition_id
  LIMIT 1;

  IF v_conflict_title IS NOT NULL THEN
    RAISE EXCEPTION 'Team name "%" is not available for %. Please choose a different team name.',
      v_conflict_name, v_conflict_title
      USING ERRCODE = '22023';
  END IF;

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
  p_additional_arenas jsonb DEFAULT NULL::jsonb,
  p_year_of_study text DEFAULT NULL::text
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
  v_rec RECORD;
  v_item_size INTEGER;
  v_has_active_payment BOOLEAN := false;
  v_clean_team_name TEXT;
  v_clean_year TEXT := NULLIF(trim(COALESCE(p_year_of_study, '')), '');
  v_year_of_study TEXT;
  v_conflict_title TEXT;
  v_conflict_name TEXT;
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

  IF v_clean_year IS NOT NULL AND v_clean_year NOT IN ('1st Year', '2nd Year', '3rd Year', '4th Year') THEN
    RAISE EXCEPTION 'Invalid year of study: %', v_clean_year USING ERRCODE = '22023';
  END IF;
  v_year_of_study := COALESCE(v_clean_year, v_existing.year_of_study, v_profile.year_of_study);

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

    FOR v_rec IN
      WITH raw_items AS (
        SELECT
          ord,
          trim(COALESCE(elem->>'competition_id', '')) AS competition_id,
          trim(COALESCE(elem->>'team_size', '')) AS raw_size,
          trim(regexp_replace(COALESCE(NULLIF(elem->>'team_name', ''), v_clean_team_name), '[[:space:]]+', ' ', 'g')) AS team_name
        FROM jsonb_array_elements(p_additional_arenas) WITH ORDINALITY AS t(elem, ord)
      ),
      deduped AS (
        SELECT DISTINCT ON (competition_id)
          ord, competition_id, raw_size, team_name
        FROM raw_items
        WHERE length(competition_id) > 0 AND competition_id <> v_primary.id
        ORDER BY competition_id, ord
      )
      SELECT
        d.competition_id,
        d.raw_size,
        d.team_name,
        c.id AS found_id,
        c.title,
        c.min_team_size,
        c.max_team_size
      FROM deduped d
      LEFT JOIN public.competitions c
        ON c.id = d.competition_id AND c.is_active = true
      ORDER BY d.ord
    LOOP
      IF v_rec.found_id IS NULL THEN
        RAISE EXCEPTION 'Invalid or inactive additional competition: %', v_rec.competition_id USING ERRCODE = '22023';
      END IF;
      IF length(v_rec.raw_size) = 0 THEN
        v_item_size := v_rec.min_team_size;
      ELSIF v_rec.raw_size ~ '^\d{1,2}$' THEN
        v_item_size := v_rec.raw_size::integer;
      ELSE
        RAISE EXCEPTION 'Invalid team size for %', v_rec.title USING ERRCODE = '22023';
      END IF;
      IF v_item_size < v_rec.min_team_size OR v_item_size > v_rec.max_team_size THEN
        RAISE EXCEPTION 'Team size % is outside allowed range (% to %) for %',
          v_item_size, v_rec.min_team_size, v_rec.max_team_size, v_rec.title USING ERRCODE = '22023';
      END IF;
      IF char_length(v_rec.team_name) < 2 OR char_length(v_rec.team_name) > 80 THEN
        RAISE EXCEPTION 'Team name for % must be between 2 and 80 characters', v_rec.title USING ERRCODE = '22023';
      END IF;
      v_add_entries := v_add_entries || jsonb_build_array(
        jsonb_build_object(
          'competition_id', v_rec.found_id,
          'title', v_rec.title,
          'team_size', v_item_size,
          'team_name', v_rec.team_name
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

    IF cardinality(v_clean_additional) > 0 THEN
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'competition_id', c.id,
            'title', c.title,
            'team_size', GREATEST(c.min_team_size, LEAST(c.max_team_size, p_team_size)),
            'team_name', v_clean_team_name
          )
        ),
        '[]'::jsonb
      )
      INTO v_add_entries
      FROM public.competitions c
      WHERE c.id = ANY(v_clean_additional) AND c.is_active = true;

      IF jsonb_array_length(v_add_entries) <> cardinality(v_clean_additional) THEN
        RAISE EXCEPTION 'One or more selected additional competitions are invalid or inactive' USING ERRCODE = '22023';
      END IF;
    END IF;
  END IF;

  v_additional_fee := jsonb_array_length(v_add_entries) * v_repeat_fee;

  WITH desired_arenas AS (
    SELECT v_primary.id AS competition_id, v_clean_team_name AS team_name
    UNION ALL
    SELECT (e->>'competition_id'), (e->>'team_name')
    FROM jsonb_array_elements(v_add_entries) AS e
  )
  SELECT COALESCE(c.title, ra.competition_id), d.team_name
  INTO v_conflict_title, v_conflict_name
  FROM desired_arenas d
  JOIN public.registration_arenas ra
    ON ra.registration_id <> p_registration_id
   AND ra.competition_id = d.competition_id
   AND length(trim(ra.team_name)) > 0
   AND lower(trim(regexp_replace(ra.team_name, '[[:space:]]+', ' ', 'g'))) = lower(d.team_name)
  LEFT JOIN public.competitions c ON c.id = ra.competition_id
  LIMIT 1;

  IF v_conflict_title IS NOT NULL THEN
    RAISE EXCEPTION 'Team name "%" is not available for %. Please choose a different team name.',
      v_conflict_name, v_conflict_title USING ERRCODE = '22023';
  END IF;

  v_accom_fee := v_accom.price_per_person_inr * p_team_size;
  v_total := v_team_entry_fee + v_primary_fee + v_additional_fee + v_accom_fee;

  UPDATE public.registrations
  SET team_name = v_clean_team_name, full_name = trim(p_full_name), roll_number = trim(p_roll_number),
      phone = trim(p_phone), college = trim(p_college), branch = trim(p_branch),
      year_of_study = v_year_of_study,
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
      year_of_study = COALESCE(v_year_of_study, year_of_study),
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

REVOKE ALL ON FUNCTION public.create_registration_tx(
  uuid, text, text, text, text, text, text, integer, text[], text, text, text, text, jsonb
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_registration_tx(
  uuid, text, text, text, text, text, text, integer, text[], text, text, text, text, jsonb
) TO service_role;

REVOKE ALL ON FUNCTION public.update_registration_tx(
  uuid, uuid, text, text, text, text, text, text, integer, text[], text, text, jsonb, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_registration_tx(
  uuid, uuid, text, text, text, text, text, text, integer, text[], text, text, jsonb, text
) TO service_role;
