-- ============================================================================
-- ROXX BCE TECHNORITI '27 — Migration 080: Individual Stay & Multi-Day Billing
-- 1. Adds accommodation_days (1..7) to public.registrations and changes
--    leader stay billing to individual (1 person * daily_rate * days) instead
--    of multiplying by team_size.
-- 2. Adds individual stay columns (accommodation_id, accommodation_days,
--    accommodation_fee_snapshot_inr, event_fee_snapshot_inr) to
--    public.registration_members so invited teammates select & pay for their
--    own stay plan and duration when joining or before payment.
-- 3. Updates create_registration_tx, update_registration_tx,
--    join_registration_by_code_tx, preview_registration_by_code, and adds
--    update_member_accommodation_tx.
-- ============================================================================

ALTER TABLE public.registrations
  ADD COLUMN IF NOT EXISTS accommodation_days INTEGER NOT NULL DEFAULT 1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_registrations_accommodation_days'
      AND conrelid = 'public.registrations'::regclass
  ) THEN
    ALTER TABLE public.registrations
      ADD CONSTRAINT chk_registrations_accommodation_days
      CHECK (accommodation_days >= 1 AND accommodation_days <= 7);
  END IF;
END $$;

ALTER TABLE public.registration_members
  ADD COLUMN IF NOT EXISTS accommodation_id TEXT NOT NULL DEFAULT 'none' REFERENCES public.accommodation_plans(id),
  ADD COLUMN IF NOT EXISTS accommodation_days INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS accommodation_fee_snapshot_inr INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS event_fee_snapshot_inr INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_registration_members_accommodation_days'
      AND conrelid = 'public.registration_members'::regclass
  ) THEN
    ALTER TABLE public.registration_members
      ADD CONSTRAINT chk_registration_members_accommodation_days
      CHECK (accommodation_days >= 1 AND accommodation_days <= 7);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_registration_members_fee_breakdown'
      AND conrelid = 'public.registration_members'::regclass
  ) THEN
    ALTER TABLE public.registration_members
      ADD CONSTRAINT chk_registration_members_fee_breakdown
      CHECK (accommodation_fee_snapshot_inr >= 0 AND event_fee_snapshot_inr >= 0);
  END IF;
END $$;

-- Backfill wants_mess/wants_stay & event_fee_snapshot_inr on legacy rows
UPDATE public.registration_members
SET event_fee_snapshot_inr = GREATEST(0, COALESCE(fee_inr, 0) - COALESCE(accommodation_fee_snapshot_inr, 0)),
    accommodation_id = CASE
      WHEN COALESCE(accommodation_id, 'none') <> 'none' THEN accommodation_id
      ELSE private.derive_accommodation_id(wants_mess, wants_stay)
    END
WHERE (event_fee_snapshot_inr = 0 AND COALESCE(fee_inr, 0) > 0)
   OR (COALESCE(accommodation_id, 'none') = 'none' AND (COALESCE(wants_mess, false) OR COALESCE(wants_stay, false)));

-- Keep leader stay fee intact when private.recompute_team_accommodation_totals runs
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
    v_accom_total := COALESCE(v_reg.leader_accommodation_fee_inr, v_reg.accommodation_fee_snapshot_inr, 0);
    UPDATE public.registrations
    SET accommodation_fee_snapshot_inr = v_accom_total,
        computed_total_inr = v_reg.team_entry_fee_snapshot_inr + v_reg.primary_fee_snapshot_inr + v_reg.additional_fee_snapshot_inr + v_accom_total,
        updated_at = NOW()
    WHERE id = v_reg.id;
    RETURN;
  END IF;

  SELECT COALESCE(SUM(accommodation_fee_inr), 0)::INTEGER INTO v_members_sum
  FROM public.registration_members
  WHERE registration_id = v_reg.id
    AND accommodation_payment_status = 'not_required';

  v_accom_total := COALESCE(v_reg.leader_accommodation_fee_inr, v_reg.accommodation_fee_snapshot_inr, 0) + COALESCE(v_members_sum, 0);

  UPDATE public.registrations
  SET accommodation_fee_snapshot_inr = v_accom_total,
      computed_total_inr = v_reg.team_entry_fee_snapshot_inr + v_reg.primary_fee_snapshot_inr + v_reg.additional_fee_snapshot_inr + v_accom_total,
      updated_at = NOW()
  WHERE id = v_reg.id;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. create_registration_tx (unified 071 + 080, individual stay & 1..7 days)
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.create_registration_tx(
  uuid, text, text, text, text, text, text, integer, text[], text, text, text, text, jsonb
);
DROP FUNCTION IF EXISTS public.create_registration_tx(
  uuid, text, text, text, text, text, text, integer, text[], text, text, text, text, jsonb, text, boolean, boolean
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
  p_additional_arenas jsonb DEFAULT NULL::jsonb,
  p_accommodation_days integer DEFAULT 1,
  p_accommodation_payment_mode text DEFAULT 'individual'::text,
  p_leader_wants_mess boolean DEFAULT NULL::boolean,
  p_leader_wants_stay boolean DEFAULT NULL::boolean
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
  v_accom_days INTEGER := 1;
  v_accom_fee INTEGER := 0;
  v_total INTEGER := 0;
  v_clean_additional TEXT[] := ARRAY[]::TEXT[];
  v_add_entries JSONB := '[]'::jsonb;
  v_item JSONB;
  v_item_id TEXT;
  v_item_size INTEGER;
  v_item_name TEXT;
  v_seen_ids TEXT[] := ARRAY[]::TEXT[];
  v_requested_comp_ids TEXT[] := ARRAY[]::TEXT[];
  v_clean_idemp TEXT := NULLIF(trim(COALESCE(p_idempotency_key, '')), '');
  v_clean_team_name TEXT := trim(regexp_replace(COALESCE(p_team_name, ''), '[[:space:]]+', ' ', 'g'));
  v_clean_year TEXT := NULLIF(trim(COALESCE(p_year_of_study, '')), '');
  v_year_of_study TEXT;
  v_conflict_title TEXT;
  v_pass_code TEXT;
  v_attempts INTEGER := 0;
  v_mode TEXT := COALESCE(NULLIF(trim(COALESCE(p_accommodation_payment_mode, '')), ''), 'individual');
  v_effective_accom_id TEXT;
  v_wants_mess BOOLEAN := false;
  v_wants_stay BOOLEAN := false;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF v_mode NOT IN ('team', 'individual') THEN
    v_mode := 'individual';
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

  IF p_leader_wants_mess IS NOT NULL OR p_leader_wants_stay IS NOT NULL THEN
    v_wants_mess := COALESCE(p_leader_wants_mess, false);
    v_wants_stay := COALESCE(p_leader_wants_stay, false);
    v_effective_accom_id := COALESCE(NULLIF(trim(COALESCE(p_accommodation_id, '')), ''), private.derive_accommodation_id(v_wants_mess, v_wants_stay));
  ELSE
    v_effective_accom_id := COALESCE(NULLIF(trim(COALESCE(p_accommodation_id, '')), ''), 'none');
    v_wants_mess := v_effective_accom_id IN ('mess', 'both');
    v_wants_stay := v_effective_accom_id IN ('lodging', 'both');
  END IF;

  SELECT * INTO v_accom
  FROM public.accommodation_plans
  WHERE id = v_effective_accom_id AND is_active = true;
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
  v_conflict_title := public.find_user_conflicting_competition(p_user_id, v_requested_comp_ids, NULL);
  IF v_conflict_title IS NOT NULL THEN
    RAISE EXCEPTION 'You are already registered or part of a team for %. You cannot register again for the same event.',
      v_conflict_title
      USING ERRCODE = '22023';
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

  -- Individual billing: leader pays ONLY for their own stay * days
  v_total := v_team_entry_fee + v_primary_fee + v_additional_fee + v_accom_fee;

  LOOP
    v_attempts := v_attempts + 1;
    v_pass_code := 'TR27-' || upper(encode(extensions.gen_random_bytes(5), 'hex'));
    BEGIN
      INSERT INTO public.registrations (
        user_id, pass_code, team_name, full_name, roll_number, phone, college, branch, year_of_study,
        primary_arena_id, team_size, accommodation_id, accommodation_days,
        accommodation_payment_mode, leader_wants_mess, leader_wants_stay,
        leader_accommodation_fee_inr, leader_accommodation_payment_status,
        team_entry_fee_snapshot_inr,
        primary_fee_snapshot_inr, additional_fee_snapshot_inr,
        accommodation_fee_snapshot_inr, computed_total_inr,
        status, idempotency_key
      ) VALUES (
        p_user_id, v_pass_code, v_clean_team_name, trim(p_full_name), trim(p_roll_number), trim(p_phone),
        trim(p_college), trim(p_branch), v_year_of_study,
        v_primary.id, p_team_size, v_accom.id, v_accom_days,
        v_mode, v_wants_mess, v_wants_stay,
        v_accom_fee, 'not_required',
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
        IF v_attempts >= 8 THEN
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
    'REGISTRATION_CREATED',
    'registrations',
    v_created.id::text,
    jsonb_build_object(
      'pass_code', v_created.pass_code,
      'primary_arena_id', v_primary.id,
      'team_name', v_clean_team_name,
      'team_size', p_team_size,
      'additional_arenas', v_add_entries,
      'accommodation_id', v_accom.id,
      'accommodation_days', v_accom_days,
      'accommodation_fee_snapshot_inr', v_accom_fee,
      'computed_total_inr', v_total
    )
  );

  RETURN v_created;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_registration_tx(
  uuid, text, text, text, text, text, text, integer, text[], text, text, text, text, jsonb, integer, text, boolean, boolean
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_registration_tx(
  uuid, text, text, text, text, text, text, integer, text[], text, text, text, text, jsonb, integer, text, boolean, boolean
) TO service_role;

-- ----------------------------------------------------------------------------
-- 2. update_registration_tx (unified 071 + 080)
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.update_registration_tx(
  uuid, uuid, text, text, text, text, text, text, integer, text[], text, text, jsonb, text
);
DROP FUNCTION IF EXISTS public.update_registration_tx(
  uuid, uuid, text, text, text, text, text, text, integer, text[], text, text, text, jsonb
);
DROP FUNCTION IF EXISTS public.update_registration_tx(
  uuid, uuid, text, text, text, text, text, text, integer, text[], text, text, text, jsonb, text, boolean, boolean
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

  v_mode := COALESCE(NULLIF(trim(COALESCE(p_accommodation_payment_mode, '')), ''), v_existing.accommodation_payment_mode, 'individual');
  IF v_mode NOT IN ('team', 'individual') THEN
    v_mode := 'individual';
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

  -- Individual billing: leader pays ONLY for their own stay * days
  v_total := v_team_entry_fee + v_primary_fee + v_additional_fee + v_accom_fee;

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
      leader_accommodation_fee_inr = v_accom_fee,
      team_entry_fee_snapshot_inr = v_team_entry_fee,
      primary_fee_snapshot_inr = 0,
      additional_fee_snapshot_inr = v_additional_fee,
      accommodation_fee_snapshot_inr = v_accom_fee,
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
  INSERT INTO public.registration_arenas (registration_id, competition_id, is_primary, fee_snapshot_inr, team_name, team_size)
  SELECT p_registration_id, v_primary.id, true, 0, v_clean_team_name, p_team_size
  UNION ALL
  SELECT p_registration_id, (e->>'competition_id'), false, v_repeat_fee, (e->>'team_name'), (e->>'team_size')::integer
  FROM jsonb_array_elements(v_add_entries) AS e;

  UPDATE public.profiles
  SET full_name = trim(p_full_name),
      roll_number = trim(p_roll_number),
      phone = trim(p_phone),
      college = trim(p_college),
      branch = trim(p_branch),
      year_of_study = COALESCE(v_year_of_study, year_of_study)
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
        'accommodation_fee_snapshot_inr', v_accom_fee,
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

-- ----------------------------------------------------------------------------
-- 3. join_registration_by_code_tx (unified 071 + 080 with stay plan & days)
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.join_registration_by_code_tx(UUID, TEXT);
DROP FUNCTION IF EXISTS public.join_registration_by_code_tx(UUID, TEXT, BOOLEAN, BOOLEAN);

CREATE OR REPLACE FUNCTION public.join_registration_by_code_tx(
  p_user_id UUID,
  p_pass_code TEXT,
  p_accommodation_id TEXT DEFAULT 'none',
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
  v_profile public.profiles%ROWTYPE;
  v_reg public.registrations%ROWTYPE;
  v_pricing public.pricing_settings%ROWTYPE;
  v_accom public.accommodation_plans%ROWTYPE;
  v_existing_member public.registration_members%ROWTYPE;
  v_created_member public.registration_members%ROWTYPE;
  v_clean_code TEXT := upper(trim(COALESCE(p_pass_code, '')));
  v_clean_accom_id TEXT := COALESCE(NULLIF(lower(trim(COALESCE(p_accommodation_id, ''))), ''), 'none');
  v_wants_mess BOOLEAN := false;
  v_wants_stay BOOLEAN := false;
  v_accom_days INTEGER := 1;
  v_accom_fee INTEGER := 0;
  v_member_count INTEGER := 0;
  v_first_fee INTEGER := 250;
  v_repeat_fee INTEGER := 100;
  v_event_fee INTEGER := 0;
  v_join_fee INTEGER := 0;
  v_member_status TEXT := 'PENDING_PAYMENT';
  v_target_comp_ids TEXT[] := ARRAY[]::TEXT[];
  v_primary_title TEXT;
  v_conflict_title TEXT;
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

  IF v_clean_accom_id = 'none' AND (COALESCE(p_wants_mess, false) OR COALESCE(p_wants_stay, false)) THEN
    v_clean_accom_id := private.derive_accommodation_id(COALESCE(p_wants_mess, false), COALESCE(p_wants_stay, false));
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

  SELECT * INTO v_reg
  FROM public.registrations
  WHERE upper(pass_code) = v_clean_code
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No registration found with code %', v_clean_code USING ERRCODE = 'P0002';
  END IF;

  SELECT COALESCE(c.title, v_reg.primary_arena_id)
  INTO v_primary_title
  FROM (SELECT 1) AS _one
  LEFT JOIN public.competitions c ON c.id = v_reg.primary_arena_id;

  IF v_reg.user_id = p_user_id THEN
    RAISE EXCEPTION 'You are already registered as the team leader for %. You cannot join your own team again.',
      COALESCE(v_primary_title, v_reg.primary_arena_id)
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_existing_member
  FROM public.registration_members
  WHERE registration_id = v_reg.id AND user_id = p_user_id
  FOR UPDATE;

  IF FOUND THEN
    RAISE EXCEPTION 'You have already joined team % for %. You cannot join the same team or event again.',
      v_reg.pass_code, COALESCE(v_primary_title, v_reg.primary_arena_id)
      USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(ARRAY_AGG(DISTINCT comp_id), ARRAY[]::TEXT[])
  INTO v_target_comp_ids
  FROM (
    SELECT v_reg.primary_arena_id AS comp_id
    UNION ALL
    SELECT ra.competition_id AS comp_id
    FROM public.registration_arenas ra
    WHERE ra.registration_id = v_reg.id
  ) AS reg_comps
  WHERE comp_id IS NOT NULL AND length(trim(comp_id)) > 0;

  v_conflict_title := public.find_user_conflicting_competition(p_user_id, v_target_comp_ids, v_reg.id);
  IF v_conflict_title IS NOT NULL THEN
    RAISE EXCEPTION 'You are already registered or part of a team for %. You cannot join another team for the same event.',
      v_conflict_title
      USING ERRCODE = '22023';
  END IF;

  IF char_length(trim(COALESCE(v_profile.full_name, ''))) < 2
     OR char_length(trim(COALESCE(v_profile.roll_number, ''))) < 2
     OR regexp_replace(COALESCE(v_profile.phone, ''), '\D', '', 'g') !~ '^\d{10}$'
     OR char_length(trim(COALESCE(v_profile.branch, ''))) < 2
     OR char_length(trim(COALESCE(v_profile.college, ''))) < 2
     OR COALESCE(v_profile.year_of_study, '') NOT IN ('1st Year', '2nd Year', '3rd Year', '4th Year') THEN
    RAISE EXCEPTION 'Complete your profile details (Full Name, College Registration Number, 10-digit Phone, Year of Study, Branch, and College) before joining a team.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_pricing FROM public.pricing_settings WHERE id = 'default';
  v_first_fee := COALESCE(v_pricing.first_team_fee_inr, 250);
  v_repeat_fee := COALESCE(v_pricing.repeat_team_fee_inr, 100);

  v_event_fee := CASE
    WHEN v_profile.has_paid_first_pass THEN v_repeat_fee
    ELSE v_first_fee
  END;

  v_join_fee := v_event_fee + v_accom_fee;

  v_member_status := CASE
    WHEN v_join_fee = 0 THEN 'VERIFIED'
    ELSE 'PENDING_PAYMENT'
  END;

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
    event_fee_snapshot_inr,
    accommodation_id,
    accommodation_days,
    accommodation_fee_snapshot_inr,
    wants_mess,
    wants_stay,
    accommodation_fee_inr,
    accommodation_payment_status,
    fee_inr,
    payment_status
  ) VALUES (
    v_reg.id,
    p_user_id,
    trim(v_profile.full_name),
    trim(v_profile.roll_number),
    v_event_fee,
    v_accom.id,
    v_accom_days,
    v_accom_fee,
    v_wants_mess,
    v_wants_stay,
    v_accom_fee,
    'not_required',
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
      'event_fee_inr', v_event_fee,
      'accommodation_id', v_accom.id,
      'accommodation_days', v_accom_days,
      'accommodation_fee_inr', v_accom_fee,
      'fee_inr', v_join_fee,
      'payment_status', v_member_status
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
    'event_fee_inr', v_event_fee,
    'accommodation_id', v_accom.id,
    'accommodation_days', v_accom_days,
    'accommodation_fee_inr', v_accom_fee,
    'fee_inr', v_join_fee,
    'payment_status', v_member_status,
    'utr_number', NULL
  );
END;
$$;

REVOKE ALL ON FUNCTION public.join_registration_by_code_tx(UUID, TEXT, TEXT, INTEGER, BOOLEAN, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.join_registration_by_code_tx(UUID, TEXT, TEXT, INTEGER, BOOLEAN, BOOLEAN) TO service_role;

-- ----------------------------------------------------------------------------
-- 4. update_member_accommodation_tx (unified 071 + 080 stay/days update)
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.update_member_accommodation_tx(UUID, UUID, UUID, BOOLEAN, BOOLEAN);
DROP FUNCTION IF EXISTS public.update_member_accommodation_tx(UUID, UUID, TEXT, INTEGER);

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
    IF v_reg.status NOT IN ('PENDING_PAYMENT', 'REJECTED') THEN
      RAISE EXCEPTION 'Stay selection is locked after payment submission.' USING ERRCODE = '22023';
    END IF;
    v_total_fee := v_reg.team_entry_fee_snapshot_inr + v_reg.primary_fee_snapshot_inr + v_reg.additional_fee_snapshot_inr + v_accom_fee;
    UPDATE public.registrations
    SET accommodation_id = v_accom.id,
        accommodation_days = v_accom_days,
        leader_wants_mess = v_wants_mess,
        leader_wants_stay = v_wants_stay,
        leader_accommodation_fee_inr = v_accom_fee,
        accommodation_fee_snapshot_inr = v_accom_fee,
        computed_total_inr = v_total_fee,
        updated_at = NOW()
    WHERE id = v_reg.id
    RETURNING * INTO v_reg;

    RETURN jsonb_build_object(
      'target_type', 'leader',
      'registration_id', v_reg.id,
      'accommodation_id', v_reg.accommodation_id,
      'accommodation_days', v_reg.accommodation_days,
      'wants_mess', v_wants_mess,
      'wants_stay', v_wants_stay,
      'accommodation_fee_inr', v_accom_fee,
      'computed_total_inr', v_reg.computed_total_inr
    );
  END IF;

  SELECT * INTO v_member FROM public.registration_members WHERE id = p_member_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Team membership record not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_member.user_id IS DISTINCT FROM v_actor_id THEN
    RAISE EXCEPTION 'Forbidden: you do not own this membership record' USING ERRCODE = '42501';
  END IF;
  IF v_member.payment_status NOT IN ('PENDING_PAYMENT', 'REJECTED') THEN
    RAISE EXCEPTION 'Stay options can only be updated before payment verification is submitted' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_reg FROM public.registrations WHERE id = v_member.registration_id;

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

-- ----------------------------------------------------------------------------
-- 5. Update preview_registration_by_code to include stay breakdown fields
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.preview_registration_by_code(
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
  v_pricing public.pricing_settings%ROWTYPE;
  v_has_paid BOOLEAN := false;
  v_default_fee INTEGER := 250;
  v_clean TEXT;
  v_prefixed TEXT;
  v_result JSONB := '[]'::jsonb;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active account profile required' USING ERRCODE = '42501';
  END IF;

  v_clean := upper(regexp_replace(coalesce(p_pass_code, ''), '\s+', '', 'g'));
  IF length(v_clean) < 4 THEN
    RETURN '[]'::jsonb;
  END IF;

  v_prefixed := CASE WHEN v_clean LIKE 'TR27-%' THEN v_clean ELSE 'TR27-' || v_clean END;
  IF length(v_prefixed) < 9 THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT * INTO v_pricing FROM public.pricing_settings WHERE id = 'default';
  v_has_paid := COALESCE(v_profile.has_paid_first_pass, false)
    OR EXISTS (
      SELECT 1 FROM public.registrations r WHERE r.user_id = p_user_id AND r.status = 'VERIFIED'
    )
    OR EXISTS (
      SELECT 1 FROM public.registration_members rm WHERE rm.user_id = p_user_id AND rm.payment_status = 'VERIFIED'
    );

  v_default_fee := CASE
    WHEN v_has_paid THEN COALESCE(v_pricing.repeat_team_fee_inr, 100)
    ELSE COALESCE(v_pricing.first_team_fee_inr, 250)
  END;

  SELECT COALESCE(jsonb_agg(item), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT jsonb_build_object(
      'registration_id', r.id,
      'pass_code', r.pass_code,
      'team_name', r.team_name,
      'leader_name', r.full_name,
      'primary_arena_id', r.primary_arena_id,
      'competition_title', COALESCE(c.title, r.primary_arena_id),
      'team_size', COALESCE(r.team_size, 1),
      'occupied_slots', 1 + COALESCE((
        SELECT count(*)::integer FROM public.registration_members m WHERE m.registration_id = r.id
      ), 0),
      'remaining_slots', GREATEST(
        0,
        COALESCE(r.team_size, 1) - (1 + COALESCE((
          SELECT count(*)::integer FROM public.registration_members m WHERE m.registration_id = r.id
        ), 0))
      ),
      'is_leader', (r.user_id = p_user_id),
      'already_joined', EXISTS (
        SELECT 1 FROM public.registration_members m WHERE m.registration_id = r.id AND m.user_id = p_user_id
      ),
      'already_in_event', (conflict_info.conflict_title IS NOT NULL),
      'conflicting_event_title', conflict_info.conflict_title,
      'member_payment_status', (
        SELECT m.payment_status FROM public.registration_members m WHERE m.registration_id = r.id AND m.user_id = p_user_id LIMIT 1
      ),
      'your_event_fee_inr', COALESCE(
        (SELECT m.event_fee_snapshot_inr FROM public.registration_members m WHERE m.registration_id = r.id AND m.user_id = p_user_id LIMIT 1),
        v_default_fee
      ),
      'your_accommodation_id', COALESCE(
        (SELECT m.accommodation_id FROM public.registration_members m WHERE m.registration_id = r.id AND m.user_id = p_user_id LIMIT 1),
        'none'
      ),
      'your_accommodation_days', COALESCE(
        (SELECT m.accommodation_days FROM public.registration_members m WHERE m.registration_id = r.id AND m.user_id = p_user_id LIMIT 1),
        1
      ),
      'your_accommodation_fee_inr', COALESCE(
        (SELECT m.accommodation_fee_snapshot_inr FROM public.registration_members m WHERE m.registration_id = r.id AND m.user_id = p_user_id LIMIT 1),
        0
      ),
      'your_fee_inr', COALESCE(
        (SELECT m.fee_inr FROM public.registration_members m WHERE m.registration_id = r.id AND m.user_id = p_user_id LIMIT 1),
        v_default_fee
      ),
      'can_join', (
        r.user_id <> p_user_id
        AND conflict_info.conflict_title IS NULL
        AND NOT EXISTS (SELECT 1 FROM public.registration_members m WHERE m.registration_id = r.id AND m.user_id = p_user_id)
        AND COALESCE(r.team_size, 1) > (1 + COALESCE((
          SELECT count(*)::integer FROM public.registration_members m WHERE m.registration_id = r.id
        ), 0))
      ),
      'additional_arenas', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'competition_id', ra.competition_id,
          'title', COALESCE(ac.title, ra.competition_id),
          'team_size', ra.team_size,
          'team_name', ra.team_name
        ))
        FROM public.registration_arenas ra
        LEFT JOIN public.competitions ac ON ac.id = ra.competition_id
        WHERE ra.registration_id = r.id AND ra.is_primary = false
      ), '[]'::jsonb)
    ) AS item
    FROM public.registrations r
    LEFT JOIN public.competitions c ON c.id = r.primary_arena_id
    CROSS JOIN LATERAL (
      SELECT public.find_user_conflicting_competition(
        p_user_id,
        ARRAY(
          SELECT DISTINCT comp_id
          FROM (
            SELECT r.primary_arena_id AS comp_id
            UNION ALL
            SELECT ra.competition_id AS comp_id
            FROM public.registration_arenas ra
            WHERE ra.registration_id = r.id
          ) AS rc
          WHERE comp_id IS NOT NULL
        ),
        r.id
      ) AS conflict_title
    ) AS conflict_info
    WHERE r.pass_code = v_prefixed
       OR r.pass_code = v_clean
       OR starts_with(r.pass_code, v_prefixed)
    ORDER BY (r.pass_code = v_prefixed OR r.pass_code = v_clean) DESC, r.created_at DESC
    LIMIT 3
  ) sub;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.preview_registration_by_code(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.preview_registration_by_code(UUID, TEXT) TO service_role;
