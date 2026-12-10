-- ============================================================================
-- ROXX BCE TECHNORITI '27 — Migration 20261210000004
-- Restores guards, 'team' mode recomputation, unique_violation handling,
-- and ₹0 profile unlock in update_registration_tx and
-- update_member_accommodation_tx that were regressed in 20261207000080.
-- ============================================================================

-- 1. Keep private.recompute_team_accommodation_totals safe for both bundled (080)
--    and unbundled team-mode (071) member accommodation rows.
CREATE OR REPLACE FUNCTION private.recompute_team_accommodation_totals(
  p_registration_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_reg public.registrations%ROWTYPE;
  v_members_sum INTEGER := 0;
  v_leader_accom INTEGER := 0;
  v_accom_total INTEGER := 0;
BEGIN
  SELECT * INTO v_reg
  FROM public.registrations
  WHERE id = p_registration_id
  FOR UPDATE;

  IF NOT FOUND OR v_reg.status NOT IN ('PENDING_PAYMENT', 'REJECTED') THEN
    RETURN;
  END IF;

  IF v_reg.accommodation_payment_mode = 'individual' THEN
    IF v_reg.leader_accommodation_payment_status IN ('pending', 'rejected', 'submitted', 'verified') THEN
      v_accom_total := 0;
    ELSE
      v_accom_total := COALESCE(v_reg.leader_accommodation_fee_inr, v_reg.accommodation_fee_snapshot_inr, 0);
    END IF;
    UPDATE public.registrations
    SET accommodation_fee_snapshot_inr = v_accom_total,
        computed_total_inr = v_reg.team_entry_fee_snapshot_inr + v_reg.primary_fee_snapshot_inr + v_reg.additional_fee_snapshot_inr + v_accom_total,
        updated_at = NOW()
    WHERE id = v_reg.id;
    RETURN;
  END IF;

  -- mode = 'team': sum unbundled team-covered member stays (accommodation_fee_snapshot_inr = 0)
  SELECT COALESCE(SUM(accommodation_fee_inr), 0)::INTEGER INTO v_members_sum
  FROM public.registration_members
  WHERE registration_id = v_reg.id
    AND accommodation_payment_status = 'not_required'
    AND COALESCE(accommodation_fee_snapshot_inr, 0) = 0;

  v_leader_accom := COALESCE(v_reg.leader_accommodation_fee_inr, v_reg.accommodation_fee_snapshot_inr, 0);
  v_accom_total := v_leader_accom + COALESCE(v_members_sum, 0);

  UPDATE public.registrations
  SET accommodation_fee_snapshot_inr = v_accom_total,
      computed_total_inr = v_reg.team_entry_fee_snapshot_inr + v_reg.primary_fee_snapshot_inr + v_reg.additional_fee_snapshot_inr + v_accom_total,
      updated_at = NOW()
  WHERE id = v_reg.id;
END;
$$;

REVOKE ALL ON FUNCTION private.recompute_team_accommodation_totals(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.recompute_team_accommodation_totals(UUID) TO service_role;

-- 2. Restore guards, 'team' mode totals, unique_violation handler, and ₹0 profile unlock in update_registration_tx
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
  p_year_of_study text DEFAULT NULL::text,
  p_accommodation_days integer DEFAULT 1,
  p_accommodation_payment_mode text DEFAULT NULL::text,
  p_leader_wants_mess boolean DEFAULT NULL::boolean,
  p_leader_wants_stay boolean DEFAULT NULL::boolean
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
  v_accom_days INTEGER := 1;
  v_accom_fee INTEGER := 0;
  v_leader_accom_fee INTEGER := 0;
  v_leader_accom_status TEXT := 'not_required';
  v_members_accom_sum INTEGER := 0;
  v_total_accom_snapshot INTEGER := 0;
  v_total INTEGER := 0;
  v_clean_additional TEXT[] := ARRAY[]::TEXT[];
  v_add_entries JSONB := '[]'::jsonb;
  v_item JSONB;
  v_item_id TEXT;
  v_item_size INTEGER;
  v_item_name TEXT;
  v_seen_ids TEXT[] := ARRAY[]::TEXT[];
  v_requested_comp_ids TEXT[] := ARRAY[]::TEXT[];
  v_has_active_payment BOOLEAN := false;
  v_any_accom_payment_started BOOLEAN := false;
  v_member_count INTEGER := 0;
  v_clean_team_name TEXT;
  v_clean_year TEXT := NULLIF(trim(COALESCE(p_year_of_study, '')), '');
  v_year_of_study TEXT;
  v_conflict_title TEXT;
  v_mode TEXT;
  v_effective_accom_id TEXT;
  v_wants_mess BOOLEAN := false;
  v_wants_stay BOOLEAN := false;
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

  IF length(trim(COALESCE(p_full_name, ''))) < 2
     OR length(trim(COALESCE(p_roll_number, ''))) < 2
     OR regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g') !~ '^\d{10}$'
     OR length(trim(COALESCE(p_college, ''))) < 2
     OR length(trim(COALESCE(p_branch, ''))) < 2 THEN
    RAISE EXCEPTION 'Complete your profile details (Full Name, College Registration Number, 10-digit Phone, Branch, and College) before updating registration.'
      USING ERRCODE = '22023';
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
  IF p_team_size IS NULL OR p_team_size < v_primary.min_team_size OR p_team_size > v_primary.max_team_size THEN
    RAISE EXCEPTION 'Team size % is outside allowed range (% to %) for %',
      p_team_size, v_primary.min_team_size, v_primary.max_team_size, v_primary.title USING ERRCODE = '22023';
  END IF;

  -- Prevent shrinking team_size below confirmed/verified teammates
  SELECT COUNT(*)::INTEGER INTO v_member_count
  FROM public.registration_members
  WHERE registration_id = p_registration_id
    AND (payment_status = 'VERIFIED' OR accommodation_payment_status = 'verified');

  IF p_team_size < (1 + v_member_count) THEN
    RAISE EXCEPTION 'Team size cannot be reduced below % because % teammate(s) have already joined.',
      (1 + v_member_count), v_member_count USING ERRCODE = '22023';
  END IF;

  v_mode := COALESCE(NULLIF(trim(COALESCE(p_accommodation_payment_mode, '')), ''), v_existing.accommodation_payment_mode, 'individual');
  IF v_mode NOT IN ('team', 'individual') THEN
    RAISE EXCEPTION 'Invalid accommodation payment mode: %', v_mode USING ERRCODE = '22023';
  END IF;

  IF v_mode IS DISTINCT FROM v_existing.accommodation_payment_mode THEN
    SELECT (
      v_existing.leader_accommodation_payment_status IN ('submitted', 'verified')
      OR EXISTS (
        SELECT 1 FROM public.payments p WHERE p.registration_id = v_existing.id
      )
      OR EXISTS (
        SELECT 1 FROM public.registration_members m
        WHERE m.registration_id = v_existing.id
          AND (
            m.payment_status IN ('PENDING_VERIFICATION', 'VERIFIED')
            OR m.accommodation_payment_status IN ('submitted', 'verified')
          )
      )
    ) INTO v_any_accom_payment_started;

    IF v_any_accom_payment_started THEN
      RAISE EXCEPTION 'Cannot switch accommodation payment mode after any payment has been submitted or verified.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_leader_wants_mess IS NOT NULL OR p_leader_wants_stay IS NOT NULL THEN
    v_wants_mess := COALESCE(p_leader_wants_mess, false);
    v_wants_stay := COALESCE(p_leader_wants_stay, false);
    v_effective_accom_id := COALESCE(NULLIF(trim(COALESCE(p_accommodation_id, '')), ''), private.derive_accommodation_id(v_wants_mess, v_wants_stay));
  ELSE
    v_effective_accom_id := COALESCE(NULLIF(trim(COALESCE(p_accommodation_id, '')), ''), 'none');
  END IF;

  SELECT * INTO v_accom FROM public.accommodation_plans WHERE id = v_effective_accom_id AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid accommodation plan: %', v_effective_accom_id USING ERRCODE = '22023';
  END IF;
  v_wants_mess := v_accom.id IN ('mess', 'both');
  v_wants_stay := v_accom.id IN ('lodging', 'both');

  IF v_accom.id = 'none' THEN
    v_accom_days := 1;
    v_accom_fee := 0;
  ELSE
    v_accom_days := COALESCE(p_accommodation_days, 1);
    IF v_accom_days < 1 OR v_accom_days > 7 THEN
      RAISE EXCEPTION 'Stay duration must be between 1 and 7 days' USING ERRCODE = '22023';
    END IF;
    v_accom_fee := v_accom.price_per_person_inr * v_accom_days;
  END IF;

  IF (
    v_wants_mess IS DISTINCT FROM v_existing.leader_wants_mess
    OR v_wants_stay IS DISTINCT FROM v_existing.leader_wants_stay
    OR v_accom_days IS DISTINCT FROM v_existing.accommodation_days
  ) AND v_existing.leader_accommodation_payment_status IN ('submitted', 'verified') THEN
    RAISE EXCEPTION 'Your stay/mess selection is locked because your accommodation payment is already %.',
      v_existing.leader_accommodation_payment_status USING ERRCODE = '22023';
  END IF;

  IF v_existing.leader_accommodation_payment_status IN ('submitted', 'verified') THEN
    v_leader_accom_fee := COALESCE(v_existing.leader_accommodation_fee_inr, 0);
    v_leader_accom_status := v_existing.leader_accommodation_payment_status;
  ELSIF v_existing.leader_accommodation_payment_status IN ('pending', 'rejected') THEN
    v_leader_accom_fee := v_accom_fee;
    IF v_mode = 'team' THEN
      v_leader_accom_status := 'not_required';
    ELSE
      v_leader_accom_status := CASE WHEN v_leader_accom_fee > 0 THEN 'pending' ELSE 'not_required' END;
    END IF;
  ELSE
    -- Bundled leader stay (080 default: leader_accommodation_payment_status = 'not_required')
    v_leader_accom_fee := v_accom_fee;
    v_leader_accom_status := 'not_required';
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
      v_seen_ids := array_append(v_seen_ids, v_item_id);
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

  v_requested_comp_ids := array_prepend(v_primary.id, v_seen_ids);
  v_conflict_title := public.find_user_conflicting_competition(p_user_id, v_requested_comp_ids, p_registration_id);
  IF v_conflict_title IS NOT NULL THEN
    RAISE EXCEPTION 'You are already registered or part of a team for %. You cannot register again for the same event.',
      v_conflict_title
      USING ERRCODE = '22023';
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

  -- Resync unsubmitted members' accommodation_payment_status when mode changes
  IF v_mode IS DISTINCT FROM v_existing.accommodation_payment_mode THEN
    IF v_mode = 'team' THEN
      UPDATE public.registration_members
      SET accommodation_payment_status = 'not_required'
      WHERE registration_id = p_registration_id
        AND accommodation_payment_status NOT IN ('submitted', 'verified');
    ELSE
      UPDATE public.registration_members
      SET accommodation_payment_status = CASE
        WHEN accommodation_fee_inr > 0 AND COALESCE(accommodation_fee_snapshot_inr, 0) = 0 THEN 'pending'
        ELSE 'not_required'
      END
      WHERE registration_id = p_registration_id
        AND accommodation_payment_status NOT IN ('submitted', 'verified');
    END IF;
  END IF;

  IF v_mode = 'team' THEN
    SELECT COALESCE(SUM(accommodation_fee_inr), 0)::INTEGER INTO v_members_accom_sum
    FROM public.registration_members
    WHERE registration_id = p_registration_id
      AND accommodation_payment_status = 'not_required'
      AND COALESCE(accommodation_fee_snapshot_inr, 0) = 0;
    v_total_accom_snapshot := v_leader_accom_fee + v_members_accom_sum;
  ELSIF v_leader_accom_status IN ('pending', 'rejected', 'submitted', 'verified') THEN
    -- Separate leader stay/mess UTR tracks leader_accommodation_fee_inr outside computed_total_inr
    v_total_accom_snapshot := 0;
  ELSE
    -- Bundled individual stay: leader pays only for their own stay * days
    v_total_accom_snapshot := v_leader_accom_fee;
  END IF;

  v_total := v_team_entry_fee + v_primary_fee + v_additional_fee + v_total_accom_snapshot;

  UPDATE public.registrations
  SET team_name = v_clean_team_name,
      full_name = trim(p_full_name),
      roll_number = trim(p_roll_number),
      phone = trim(p_phone),
      college = trim(p_college),
      branch = trim(p_branch),
      year_of_study = COALESCE(v_year_of_study, year_of_study),
      primary_arena_id = v_primary.id,
      team_size = p_team_size,
      accommodation_id = v_accom.id,
      accommodation_days = v_accom_days,
      accommodation_payment_mode = v_mode,
      leader_wants_mess = v_wants_mess,
      leader_wants_stay = v_wants_stay,
      leader_accommodation_fee_inr = v_leader_accom_fee,
      leader_accommodation_payment_status = v_leader_accom_status,
      team_entry_fee_snapshot_inr = v_team_entry_fee,
      primary_fee_snapshot_inr = 0,
      additional_fee_snapshot_inr = v_additional_fee,
      accommodation_fee_snapshot_inr = v_total_accom_snapshot,
      computed_total_inr = v_total,
      status = CASE
        WHEN v_total = 0 THEN 'VERIFIED'
        WHEN v_existing.status = 'VERIFIED' THEN 'VERIFIED'
        ELSE v_existing.status
      END,
      updated_at = NOW()
  WHERE id = p_registration_id
  RETURNING * INTO v_updated;

  DELETE FROM public.registration_arenas WHERE registration_id = p_registration_id;
  BEGIN
    INSERT INTO public.registration_arenas (registration_id, competition_id, is_primary, fee_snapshot_inr, team_name, team_size)
    SELECT p_registration_id, v_primary.id, true, 0, v_clean_team_name, p_team_size
    UNION ALL
    SELECT p_registration_id, (e->>'competition_id'), false, v_repeat_fee, (e->>'team_name'), (e->>'team_size')::integer
    FROM jsonb_array_elements(v_add_entries) AS e;
  EXCEPTION WHEN unique_violation THEN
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
      has_paid_first_pass = CASE WHEN v_total = 0 AND has_paid_first_pass = false THEN true ELSE has_paid_first_pass END,
      first_pass_verified_at = CASE WHEN v_total = 0 AND has_paid_first_pass = false THEN NOW() ELSE first_pass_verified_at END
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
      'accommodation_payment_mode', v_mode,
      'before', jsonb_build_object(
        'primary_arena_id', v_existing.primary_arena_id,
        'team_name', v_existing.team_name,
        'team_size', v_existing.team_size,
        'accommodation_id', v_existing.accommodation_id,
        'accommodation_days', v_existing.accommodation_days,
        'computed_total_inr', v_existing.computed_total_inr
      ),
      'after', jsonb_build_object(
        'primary_arena_id', v_primary.id,
        'team_name', v_clean_team_name,
        'team_size', p_team_size,
        'additional_arenas', v_add_entries,
        'accommodation_id', v_accom.id,
        'accommodation_days', v_accom_days,
        'accommodation_fee_snapshot_inr', v_total_accom_snapshot,
        'computed_total_inr', v_total
      )
    )
  );

  RETURN v_updated;
END;
$function$;

REVOKE ALL ON FUNCTION public.update_registration_tx(
  uuid, uuid, text, text, text, text, text, text, integer, text[], text, text, jsonb, text, integer, text, boolean, boolean
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_registration_tx(
  uuid, uuid, text, text, text, text, text, text, integer, text[], text, text, jsonb, text, integer, text, boolean, boolean
) TO service_role;

-- 3. Restore leader/member accommodation payment locks & 'team' mode recomputation in update_member_accommodation_tx
CREATE OR REPLACE FUNCTION public.update_member_accommodation_tx(
  p_actor_id UUID DEFAULT NULL,
  p_user_id UUID DEFAULT NULL,
  p_registration_id UUID DEFAULT NULL,
  p_member_id UUID DEFAULT NULL,
  p_accommodation_id TEXT DEFAULT NULL,
  p_accommodation_days INTEGER DEFAULT 1,
  p_wants_mess BOOLEAN DEFAULT NULL,
  p_wants_stay BOOLEAN DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor_id UUID := COALESCE(p_actor_id, p_user_id);
  v_profile public.profiles%ROWTYPE;
  v_member public.registration_members%ROWTYPE;
  v_reg public.registrations%ROWTYPE;
  v_accom public.accommodation_plans%ROWTYPE;
  v_pricing public.pricing_settings%ROWTYPE;
  v_clean_accom_id TEXT;
  v_wants_mess BOOLEAN := false;
  v_wants_stay BOOLEAN := false;
  v_accom_days INTEGER := 1;
  v_accom_fee INTEGER := 0;
  v_event_fee INTEGER := 0;
  v_total_fee INTEGER := 0;
  v_leader_locked BOOLEAN := false;
  v_new_accom_status TEXT := 'not_required';
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication is required' USING ERRCODE = '42501';
  END IF;

  IF p_accommodation_id IS NOT NULL AND length(trim(p_accommodation_id)) > 0 THEN
    v_clean_accom_id := lower(trim(p_accommodation_id));
  ELSIF p_wants_mess IS NOT NULL OR p_wants_stay IS NOT NULL THEN
    v_clean_accom_id := private.derive_accommodation_id(COALESCE(p_wants_mess, false), COALESCE(p_wants_stay, false));
  ELSE
    v_clean_accom_id := 'none';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_actor_id FOR UPDATE;
  IF NOT FOUND OR v_profile.is_active = false THEN
    RAISE EXCEPTION 'Account is inactive or missing profile' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_accom
  FROM public.accommodation_plans
  WHERE id = v_clean_accom_id AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid accommodation plan: %', v_clean_accom_id USING ERRCODE = '22023';
  END IF;

  v_wants_mess := v_accom.id IN ('mess', 'both');
  v_wants_stay := v_accom.id IN ('lodging', 'both');

  IF v_accom.id = 'none' THEN
    v_accom_days := 1;
    v_accom_fee := 0;
  ELSE
    v_accom_days := COALESCE(p_accommodation_days, 1);
    IF v_accom_days < 1 OR v_accom_days > 7 THEN
      RAISE EXCEPTION 'Stay duration must be between 1 and 7 days' USING ERRCODE = '22023';
    END IF;
    v_accom_fee := v_accom.price_per_person_inr * v_accom_days;
  END IF;

  -- Leader stay/mess update branch
  IF p_member_id IS NULL THEN
    IF p_registration_id IS NULL THEN
      RAISE EXCEPTION 'Registration ID or member ID is required' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO v_reg FROM public.registrations WHERE id = p_registration_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Registration not found' USING ERRCODE = 'P0002';
    END IF;
    IF v_reg.user_id IS DISTINCT FROM v_actor_id THEN
      RAISE EXCEPTION 'Forbidden: only the team leader can update leader stay/mess selection.' USING ERRCODE = '42501';
    END IF;
    IF v_reg.leader_accommodation_payment_status IN ('submitted', 'verified') THEN
      RAISE EXCEPTION 'Your stay/mess selection is locked because your accommodation payment is %.',
        v_reg.leader_accommodation_payment_status USING ERRCODE = '22023';
    END IF;

    v_leader_locked := v_reg.status NOT IN ('PENDING_PAYMENT', 'REJECTED');
    IF v_reg.accommodation_payment_mode = 'team' AND v_leader_locked THEN
      RAISE EXCEPTION 'Team stay/mess choices are locked once the leader payment is %.',
        v_reg.status USING ERRCODE = '22023';
    END IF;

    IF v_leader_locked THEN
      -- Separate leader accommodation flow (after main registration payment submission/verification)
      IF v_reg.accommodation_payment_mode <> 'individual' OR v_reg.leader_accommodation_payment_status NOT IN ('pending', 'rejected') THEN
        RAISE EXCEPTION 'Stay selection is locked after payment submission.' USING ERRCODE = '22023';
      END IF;
      v_new_accom_status := CASE WHEN v_accom_fee > 0 THEN 'pending' ELSE 'not_required' END;
      UPDATE public.registrations
      SET accommodation_id = v_accom.id,
          accommodation_days = v_accom_days,
          leader_wants_mess = v_wants_mess,
          leader_wants_stay = v_wants_stay,
          leader_accommodation_fee_inr = v_accom_fee,
          leader_accommodation_payment_status = v_new_accom_status,
          updated_at = NOW()
      WHERE id = v_reg.id
      RETURNING * INTO v_reg;
    ELSIF v_reg.leader_accommodation_payment_status IN ('pending', 'rejected') AND v_reg.accommodation_payment_mode = 'individual' THEN
      v_new_accom_status := CASE WHEN v_accom_fee > 0 THEN 'pending' ELSE 'not_required' END;
      v_total_fee := v_reg.team_entry_fee_snapshot_inr + v_reg.primary_fee_snapshot_inr + v_reg.additional_fee_snapshot_inr;
      UPDATE public.registrations
      SET accommodation_id = v_accom.id,
          accommodation_days = v_accom_days,
          leader_wants_mess = v_wants_mess,
          leader_wants_stay = v_wants_stay,
          leader_accommodation_fee_inr = v_accom_fee,
          leader_accommodation_payment_status = v_new_accom_status,
          accommodation_fee_snapshot_inr = 0,
          computed_total_inr = v_total_fee,
          updated_at = NOW()
      WHERE id = v_reg.id
      RETURNING * INTO v_reg;
    ELSE
      -- Bundled leader stay (080) or 'team' mode before leader UTR submission
      v_new_accom_status := 'not_required';
      v_total_fee := v_reg.team_entry_fee_snapshot_inr + v_reg.primary_fee_snapshot_inr + v_reg.additional_fee_snapshot_inr + v_accom_fee;
      UPDATE public.registrations
      SET accommodation_id = v_accom.id,
          accommodation_days = v_accom_days,
          leader_wants_mess = v_wants_mess,
          leader_wants_stay = v_wants_stay,
          leader_accommodation_fee_inr = v_accom_fee,
          leader_accommodation_payment_status = v_new_accom_status,
          accommodation_fee_snapshot_inr = v_accom_fee,
          computed_total_inr = v_total_fee,
          updated_at = NOW()
      WHERE id = v_reg.id
      RETURNING * INTO v_reg;

      IF v_reg.accommodation_payment_mode = 'team' THEN
        PERFORM private.recompute_team_accommodation_totals(v_reg.id);
        SELECT * INTO v_reg FROM public.registrations WHERE id = v_reg.id;
      END IF;
    END IF;

    RETURN jsonb_build_object(
      'target_type', 'leader',
      'registration_id', v_reg.id,
      'accommodation_id', v_reg.accommodation_id,
      'accommodation_days', v_reg.accommodation_days,
      'wants_mess', v_wants_mess,
      'wants_stay', v_wants_stay,
      'accommodation_fee_inr', v_accom_fee,
      'accommodation_payment_status', v_reg.leader_accommodation_payment_status,
      'computed_total_inr', v_reg.computed_total_inr
    );
  END IF;

  -- Member stay/mess update branch
  SELECT * INTO v_member FROM public.registration_members WHERE id = p_member_id FOR UPDATE;
  IF NOT FOUND OR (p_registration_id IS NOT NULL AND v_member.registration_id IS DISTINCT FROM p_registration_id) THEN
    RAISE EXCEPTION 'Team membership record not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_member.user_id IS DISTINCT FROM v_actor_id THEN
    RAISE EXCEPTION 'Forbidden: you do not own this membership record' USING ERRCODE = '42501';
  END IF;
  IF v_member.accommodation_payment_status IN ('submitted', 'verified') THEN
    RAISE EXCEPTION 'Your stay/mess selection is locked because your accommodation payment is %.',
      v_member.accommodation_payment_status USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_reg FROM public.registrations WHERE id = v_member.registration_id FOR UPDATE;
  v_leader_locked := v_reg.status IN ('PENDING_VERIFICATION', 'VERIFIED');

  IF v_reg.accommodation_payment_mode = 'team' AND v_member.accommodation_payment_status IN ('not_required', 'pending', 'rejected') AND COALESCE(v_member.accommodation_fee_snapshot_inr, 0) = 0 THEN
    -- Team mode: unbundled member stay covered by leader (or late opt-in if leader locked)
    IF v_leader_locked AND (v_member.wants_mess OR v_member.wants_stay) AND v_member.accommodation_payment_status = 'not_required' THEN
      RAISE EXCEPTION 'Team stay/mess choices are locked after leader payment submission.' USING ERRCODE = '22023';
    END IF;
    v_new_accom_status := CASE
      WHEN v_leader_locked THEN (CASE WHEN v_accom_fee > 0 THEN 'pending' ELSE 'not_required' END)
      ELSE 'not_required'
    END;

    UPDATE public.registration_members
    SET accommodation_id = v_accom.id,
        accommodation_days = v_accom_days,
        wants_mess = v_wants_mess,
        wants_stay = v_wants_stay,
        accommodation_fee_inr = v_accom_fee,
        accommodation_payment_status = v_new_accom_status
    WHERE id = v_member.id
    RETURNING * INTO v_member;

    IF NOT v_leader_locked THEN
      PERFORM private.recompute_team_accommodation_totals(v_reg.id);
    END IF;

    INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
    VALUES (
      v_actor_id,
      v_profile.role,
      'MEMBER_STAY_UPDATED',
      'registration_members',
      v_member.id::text,
      jsonb_build_object(
        'registration_id', v_member.registration_id,
        'pass_code', v_reg.pass_code,
        'accommodation_id', v_accom.id,
        'accommodation_days', v_accom_days,
        'accommodation_fee_inr', v_accom_fee,
        'accommodation_payment_status', v_member.accommodation_payment_status
      )
    );

    RETURN jsonb_build_object(
      'target_type', 'member',
      'member_id', v_member.id,
      'registration_id', v_member.registration_id,
      'pass_code', v_reg.pass_code,
      'accommodation_id', v_member.accommodation_id,
      'accommodation_days', v_member.accommodation_days,
      'wants_mess', v_member.wants_mess,
      'wants_stay', v_member.wants_stay,
      'accommodation_fee_inr', v_member.accommodation_fee_inr,
      'accommodation_payment_status', v_member.accommodation_payment_status,
      'fee_inr', v_member.fee_inr,
      'payment_status', v_member.payment_status
    );
  END IF;

  -- Separate member accommodation flow (071) after join fee payment submission/verification
  IF v_member.accommodation_payment_status IN ('pending', 'rejected') THEN
    v_new_accom_status := CASE WHEN v_accom_fee > 0 THEN 'pending' ELSE 'not_required' END;
    UPDATE public.registration_members
    SET accommodation_id = v_accom.id,
        accommodation_days = v_accom_days,
        wants_mess = v_wants_mess,
        wants_stay = v_wants_stay,
        accommodation_fee_inr = v_accom_fee,
        accommodation_payment_status = v_new_accom_status
    WHERE id = v_member.id
    RETURNING * INTO v_member;

    INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
    VALUES (
      v_actor_id,
      v_profile.role,
      'MEMBER_STAY_UPDATED',
      'registration_members',
      v_member.id::text,
      jsonb_build_object(
        'registration_id', v_member.registration_id,
        'pass_code', v_reg.pass_code,
        'accommodation_id', v_accom.id,
        'accommodation_days', v_accom_days,
        'accommodation_fee_inr', v_accom_fee,
        'accommodation_payment_status', v_member.accommodation_payment_status
      )
    );

    RETURN jsonb_build_object(
      'target_type', 'member',
      'member_id', v_member.id,
      'registration_id', v_member.registration_id,
      'pass_code', v_reg.pass_code,
      'accommodation_id', v_member.accommodation_id,
      'accommodation_days', v_member.accommodation_days,
      'wants_mess', v_member.wants_mess,
      'wants_stay', v_member.wants_stay,
      'accommodation_fee_inr', v_member.accommodation_fee_inr,
      'accommodation_payment_status', v_member.accommodation_payment_status,
      'fee_inr', v_member.fee_inr,
      'payment_status', v_member.payment_status
    );
  END IF;

  -- Bundled member stay (080) before join pass payment submission
  IF v_member.payment_status NOT IN ('PENDING_PAYMENT', 'REJECTED') THEN
    RAISE EXCEPTION 'Stay options can only be updated before payment verification is submitted' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_pricing FROM public.pricing_settings WHERE id = 'default';
  v_event_fee := CASE
    WHEN v_profile.has_paid_first_pass THEN COALESCE(v_pricing.repeat_team_fee_inr, 100)
    ELSE COALESCE(v_pricing.first_team_fee_inr, 250)
  END;
  v_total_fee := v_event_fee + v_accom_fee;

  UPDATE public.registration_members
  SET event_fee_snapshot_inr = v_event_fee,
      accommodation_id = v_accom.id,
      accommodation_days = v_accom_days,
      accommodation_fee_snapshot_inr = v_accom_fee,
      wants_mess = v_wants_mess,
      wants_stay = v_wants_stay,
      accommodation_fee_inr = v_accom_fee,
      accommodation_payment_status = 'not_required',
      fee_inr = v_total_fee,
      payment_status = CASE WHEN v_total_fee = 0 THEN 'VERIFIED' ELSE v_member.payment_status END
  WHERE id = v_member.id
  RETURNING * INTO v_member;

  IF v_total_fee = 0 AND v_profile.has_paid_first_pass = false THEN
    UPDATE public.profiles
    SET has_paid_first_pass = true,
        first_pass_verified_at = NOW()
    WHERE id = v_actor_id;
  END IF;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    v_actor_id,
    v_profile.role,
    'MEMBER_STAY_UPDATED',
    'registration_members',
    v_member.id::text,
    jsonb_build_object(
      'registration_id', v_member.registration_id,
      'pass_code', v_reg.pass_code,
      'accommodation_id', v_accom.id,
      'accommodation_days', v_accom_days,
      'accommodation_fee_inr', v_accom_fee,
      'event_fee_inr', v_event_fee,
      'fee_inr', v_total_fee
    )
  );

  RETURN jsonb_build_object(
    'target_type', 'member',
    'member_id', v_member.id,
    'registration_id', v_member.registration_id,
    'pass_code', v_reg.pass_code,
    'event_fee_inr', v_event_fee,
    'accommodation_id', v_member.accommodation_id,
    'accommodation_days', v_member.accommodation_days,
    'wants_mess', v_member.wants_mess,
    'wants_stay', v_member.wants_stay,
    'accommodation_fee_inr', v_member.accommodation_fee_snapshot_inr,
    'fee_inr', v_member.fee_inr,
    'payment_status', v_member.payment_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_member_accommodation_tx(UUID, UUID, UUID, UUID, TEXT, INTEGER, BOOLEAN, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_member_accommodation_tx(UUID, UUID, UUID, UUID, TEXT, INTEGER, BOOLEAN, BOOLEAN) TO service_role;
