-- Migration 022: Require completed Account Profile before creating any registration or team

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
  p_team_name text DEFAULT ''::text
)
 RETURNS registrations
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

  IF char_length(trim(COALESCE(v_profile.full_name, ''))) < 2
     OR char_length(trim(COALESCE(v_profile.roll_number, ''))) < 2
     OR regexp_replace(COALESCE(v_profile.phone, ''), '\D', '', 'g') !~ '^\d{10}$'
     OR char_length(trim(COALESCE(v_profile.branch, ''))) < 2
     OR char_length(trim(COALESCE(v_profile.college, ''))) < 2 THEN
    RAISE EXCEPTION 'Complete your Account Profile details (Full Name, College Registration Number, 10-digit Phone, Branch, and College) before creating a new registration.'
      USING ERRCODE = '22023';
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
$function$;

REVOKE ALL ON FUNCTION public.create_registration_tx(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT[], TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_registration_tx(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT[], TEXT, TEXT, TEXT) TO service_role;
