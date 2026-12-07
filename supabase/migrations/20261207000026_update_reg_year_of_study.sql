-- Add optional p_year_of_study to update_registration_tx so update-registration handler matches signature cleanly
-- Drop both stale 13-arg overloads (p_additional_arenas jsonb and legacy p_year_of_study text)
DROP FUNCTION IF EXISTS public.update_registration_tx(
  uuid, uuid, text, text, text, text, text, text, integer, text[], text, text, jsonb
);
DROP FUNCTION IF EXISTS public.update_registration_tx(
  uuid, uuid, text, text, text, text, text, text, integer, text[], text, text, text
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
  v_clean_year TEXT := NULLIF(trim(COALESCE(p_year_of_study, '')), '');
  v_year_of_study TEXT;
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

REVOKE ALL ON FUNCTION public.update_registration_tx(
  uuid, uuid, text, text, text, text, text, text, integer, text[], text, text, jsonb, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_registration_tx(
  uuid, uuid, text, text, text, text, text, text, integer, text[], text, text, jsonb, text
) TO service_role;

REVOKE ALL ON FUNCTION public.create_registration_tx(
  uuid, text, text, text, text, text, text, integer, text[], text, text, text, text, jsonb
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_registration_tx(
  uuid, text, text, text, text, text, text, integer, text[], text, text, text, text, jsonb
) TO service_role;
