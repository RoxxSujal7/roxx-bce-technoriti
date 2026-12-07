-- ============================================================================
-- ROXX BCE TECHNORITI '27 — Migration 071: Per-Member Optional Mess/Stay & Payment Modes
-- 1. Adds accommodation_payment_mode ('team' | 'individual', default 'team') and
--    leader_wants_mess / leader_wants_stay / leader_accommodation_* columns on
--    public.registrations.
-- 2. Adds wants_mess / wants_stay / accommodation_fee_inr /
--    accommodation_payment_status / accommodation_utr_number /
--    accommodation_verified_* columns on public.registration_members.
-- 3. Backfills existing rows safely: mode = 'team', flags derived from
--    accommodation_id, existing totals and statuses preserved untouched.
-- 4. Updates create_registration_tx, update_registration_tx,
--    join_registration_by_code_tx, remove_team_member_tx, and adds
--    update_member_accommodation_tx, submit_accommodation_utr_tx,
--    verify_accommodation_payment_tx.
-- ============================================================================

ALTER TABLE public.registrations
  ADD COLUMN IF NOT EXISTS accommodation_payment_mode TEXT NOT NULL DEFAULT 'team'
    CHECK (accommodation_payment_mode IN ('team', 'individual')),
  ADD COLUMN IF NOT EXISTS leader_wants_mess BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS leader_wants_stay BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS leader_accommodation_fee_inr INTEGER NOT NULL DEFAULT 0
    CHECK (leader_accommodation_fee_inr >= 0),
  ADD COLUMN IF NOT EXISTS leader_accommodation_payment_status TEXT NOT NULL DEFAULT 'not_required'
    CHECK (leader_accommodation_payment_status IN ('not_required', 'pending', 'submitted', 'verified', 'rejected')),
  ADD COLUMN IF NOT EXISTS leader_accommodation_utr_number TEXT,
  ADD COLUMN IF NOT EXISTS leader_accommodation_rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS leader_accommodation_submitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS leader_accommodation_verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS leader_accommodation_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS leader_accommodation_screenshot_path TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_registrations_leader_accom_utr_unique
  ON public.registrations (leader_accommodation_utr_number)
  WHERE leader_accommodation_utr_number IS NOT NULL;

ALTER TABLE public.registration_members
  ADD COLUMN IF NOT EXISTS wants_mess BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS wants_stay BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS accommodation_fee_inr INTEGER NOT NULL DEFAULT 0
    CHECK (accommodation_fee_inr >= 0),
  ADD COLUMN IF NOT EXISTS accommodation_payment_status TEXT NOT NULL DEFAULT 'not_required'
    CHECK (accommodation_payment_status IN ('not_required', 'pending', 'submitted', 'verified', 'rejected')),
  ADD COLUMN IF NOT EXISTS accommodation_utr_number TEXT,
  ADD COLUMN IF NOT EXISTS accommodation_rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS accommodation_submitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS accommodation_verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS accommodation_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS accommodation_screenshot_path TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_registration_members_accom_utr_unique
  ON public.registration_members (accommodation_utr_number)
  WHERE accommodation_utr_number IS NOT NULL;

-- Backfill existing registrations: keep mode 'team', derive leader flags from accommodation_id
UPDATE public.registrations r
SET leader_wants_mess = (r.accommodation_id IN ('mess', 'both')),
    leader_wants_stay = (r.accommodation_id IN ('lodging', 'both')),
    leader_accommodation_fee_inr = COALESCE(
      (SELECT ap.price_per_person_inr FROM public.accommodation_plans ap WHERE ap.id = r.accommodation_id),
      0
    ),
    leader_accommodation_payment_status = 'not_required'
WHERE r.leader_wants_mess = false
  AND r.leader_wants_stay = false
  AND r.accommodation_id IN ('lodging', 'mess', 'both');

-- Backfill existing registration_members: derive flags from parent registration's accommodation_id,
-- keeping accommodation_fee_inr = 0 and status = 'not_required' so existing totals/statuses do not change.
UPDATE public.registration_members m
SET wants_mess = (r.accommodation_id IN ('mess', 'both')),
    wants_stay = (r.accommodation_id IN ('lodging', 'both')),
    accommodation_fee_inr = 0,
    accommodation_payment_status = 'not_required'
FROM public.registrations r
WHERE m.registration_id = r.id
  AND m.wants_mess = false
  AND m.wants_stay = false
  AND r.accommodation_id IN ('lodging', 'mess', 'both');

CREATE SCHEMA IF NOT EXISTS private;

-- Helper: derive accommodation_id from wants_mess / wants_stay flags
CREATE OR REPLACE FUNCTION private.derive_accommodation_id(
  p_wants_mess BOOLEAN,
  p_wants_stay BOOLEAN
)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN COALESCE(p_wants_mess, false) AND COALESCE(p_wants_stay, false) THEN 'both'
    WHEN COALESCE(p_wants_mess, false) THEN 'mess'
    WHEN COALESCE(p_wants_stay, false) THEN 'lodging'
    ELSE 'none'
  END;
$$;

-- Helper: compute per-person accommodation fee from accommodation_plans (never hardcoded)
CREATE OR REPLACE FUNCTION private.compute_accommodation_fee(
  p_wants_mess BOOLEAN,
  p_wants_stay BOOLEAN
)
RETURNS INTEGER
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_plan_id TEXT;
  v_price INTEGER;
  v_lodging INTEGER := 0;
  v_mess INTEGER := 0;
BEGIN
  IF NOT COALESCE(p_wants_mess, false) AND NOT COALESCE(p_wants_stay, false) THEN
    RETURN 0;
  END IF;

  v_plan_id := private.derive_accommodation_id(p_wants_mess, p_wants_stay);
  SELECT price_per_person_inr INTO v_price
  FROM public.accommodation_plans
  WHERE id = v_plan_id AND is_active = true;

  IF FOUND THEN
    RETURN COALESCE(v_price, 0);
  END IF;

  IF COALESCE(p_wants_stay, false) THEN
    SELECT COALESCE(price_per_person_inr, 0) INTO v_lodging
    FROM public.accommodation_plans
    WHERE id = 'lodging' AND is_active = true;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Lodging accommodation plan is currently unavailable' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF COALESCE(p_wants_mess, false) THEN
    SELECT COALESCE(price_per_person_inr, 0) INTO v_mess
    FROM public.accommodation_plans
    WHERE id = 'mess' AND is_active = true;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Mess accommodation plan is currently unavailable' USING ERRCODE = '22023';
    END IF;
  END IF;

  RETURN COALESCE(v_lodging, 0) + COALESCE(v_mess, 0);
END;
$$;

-- Helper: recompute parent registration accommodation_fee_snapshot_inr & computed_total_inr
-- Only mutates unlocked team-mode registrations (PENDING_PAYMENT or REJECTED).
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

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_reg.accommodation_payment_mode = 'individual' THEN
    IF v_reg.status IN ('PENDING_PAYMENT', 'REJECTED') THEN
      UPDATE public.registrations
      SET accommodation_fee_snapshot_inr = 0,
          computed_total_inr = v_reg.team_entry_fee_snapshot_inr + v_reg.primary_fee_snapshot_inr + v_reg.additional_fee_snapshot_inr,
          updated_at = NOW()
      WHERE id = v_reg.id;
    END IF;
    RETURN;
  END IF;

  -- mode = 'team': only update if leader UTR is not submitted/verified
  IF v_reg.status NOT IN ('PENDING_PAYMENT', 'REJECTED') THEN
    RETURN;
  END IF;

  SELECT COALESCE(SUM(accommodation_fee_inr), 0)::INTEGER INTO v_members_sum
  FROM public.registration_members
  WHERE registration_id = v_reg.id
    AND accommodation_payment_status = 'not_required';

  v_accom_total := COALESCE(v_reg.leader_accommodation_fee_inr, 0) + COALESCE(v_members_sum, 0);

  UPDATE public.registrations
  SET accommodation_fee_snapshot_inr = v_accom_total,
      computed_total_inr = v_reg.team_entry_fee_snapshot_inr + v_reg.primary_fee_snapshot_inr + v_reg.additional_fee_snapshot_inr + v_accom_total,
      updated_at = NOW()
  WHERE id = v_reg.id;
END;
$$;

-- Helper: check global UTR uniqueness across all payment tables/columns
CREATE OR REPLACE FUNCTION private.is_utr_already_used(p_utr TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (SELECT 1 FROM public.payments WHERE utr_number = p_utr)
      OR EXISTS (SELECT 1 FROM public.registration_members WHERE utr_number = p_utr OR accommodation_utr_number = p_utr)
      OR EXISTS (SELECT 1 FROM public.registrations WHERE leader_accommodation_utr_number = p_utr);
$$;

-- Drop old 14-arg overload so PostgREST has a single unambiguous signature with DEFAULTs
DROP FUNCTION IF EXISTS public.create_registration_tx(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT[], TEXT, TEXT, TEXT, TEXT, JSONB);

-- Updated create_registration_tx with optional payment mode and leader flags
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
  p_team_name TEXT DEFAULT NULL,
  p_year_of_study TEXT DEFAULT NULL,
  p_additional_arenas JSONB DEFAULT NULL,
  p_accommodation_payment_mode TEXT DEFAULT 'team',
  p_leader_wants_mess BOOLEAN DEFAULT NULL,
  p_leader_wants_stay BOOLEAN DEFAULT NULL
)
RETURNS public.registrations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_primary public.competitions%ROWTYPE;
  v_pricing public.pricing_settings%ROWTYPE;
  v_first_fee INTEGER := 250;
  v_repeat_fee INTEGER := 100;
  v_team_entry_fee INTEGER := 0;
  v_primary_fee INTEGER := 0;
  v_additional_fee INTEGER := 0;
  v_accom_fee INTEGER := 0;
  v_leader_accom_fee INTEGER := 0;
  v_leader_accom_status TEXT := 'not_required';
  v_total INTEGER := 0;
  v_pass_code TEXT;
  v_created public.registrations%ROWTYPE;
  v_existing public.registrations%ROWTYPE;
  v_clean_idemp TEXT := NULLIF(trim(COALESCE(p_idempotency_key, '')), '');
  v_clean_team_name TEXT := trim(regexp_replace(COALESCE(p_team_name, ''), '[[:space:]]+', ' ', 'g'));
  v_year_of_study TEXT := NULLIF(trim(COALESCE(p_year_of_study, '')), '');
  v_attempts INTEGER := 0;
  v_conflict_title TEXT;
  v_add_entries JSONB := '[]'::jsonb;
  v_seen_ids TEXT[] := ARRAY[]::TEXT[];
  v_item JSONB;
  v_item_id TEXT;
  v_item_team_name TEXT;
  v_item_team_size INTEGER;
  v_add_comp public.competitions%ROWTYPE;
  v_mode TEXT := COALESCE(NULLIF(trim(p_accommodation_payment_mode), ''), 'team');
  v_wants_mess BOOLEAN;
  v_wants_stay BOOLEAN;
  v_effective_accom_id TEXT;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF v_mode NOT IN ('team', 'individual') THEN
    RAISE EXCEPTION 'Invalid accommodation payment mode: %', v_mode USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND OR v_profile.is_active = false THEN
    RAISE EXCEPTION 'Account is inactive or missing profile' USING ERRCODE = '42501';
  END IF;

  IF length(trim(COALESCE(p_full_name, ''))) < 2
     OR length(trim(COALESCE(p_roll_number, ''))) < 2
     OR trim(COALESCE(p_phone, '')) !~ '^\d{10}$'
     OR length(trim(COALESCE(p_college, ''))) < 2
     OR length(trim(COALESCE(p_branch, ''))) < 2 THEN
    RAISE EXCEPTION 'Complete your profile details (Full Name, College Registration Number, 10-digit Phone, Branch, and College) before registering.'
      USING ERRCODE = '22023';
  END IF;

  IF v_year_of_study IS NULL THEN
    v_year_of_study := NULLIF(trim(COALESCE(v_profile.year_of_study, '')), '');
  END IF;

  IF v_year_of_study IS NULL OR v_year_of_study NOT IN ('1st Year', '2nd Year', '3rd Year', '4th Year') THEN
    RAISE EXCEPTION 'Please select your Year of Study (1st Year, 2nd Year, 3rd Year, or 4th Year) before registering.'
      USING ERRCODE = '22023';
  END IF;

  IF length(v_clean_team_name) < 2 OR length(v_clean_team_name) > 80 THEN
    RAISE EXCEPTION 'Team name must be between 2 and 80 characters' USING ERRCODE = '22023';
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

  IF p_team_size IS NULL OR p_team_size < v_primary.min_team_size OR p_team_size > v_primary.max_team_size THEN
    RAISE EXCEPTION 'Team size % is outside allowed range (%..%) for %',
      p_team_size, v_primary.min_team_size, v_primary.max_team_size, v_primary.title USING ERRCODE = '22023';
  END IF;

  v_conflict_title := public.find_user_conflicting_competition(p_user_id, v_primary.id, NULL);
  IF v_conflict_title IS NOT NULL THEN
    RAISE EXCEPTION 'You are already registered or in a team for %. You cannot participate in the same event twice.',
      v_conflict_title USING ERRCODE = '22023';
  END IF;

  IF p_leader_wants_mess IS NOT NULL OR p_leader_wants_stay IS NOT NULL THEN
    v_wants_mess := COALESCE(p_leader_wants_mess, false);
    v_wants_stay := COALESCE(p_leader_wants_stay, false);
    v_effective_accom_id := private.derive_accommodation_id(v_wants_mess, v_wants_stay);
  ELSE
    IF p_accommodation_id NOT IN ('none', 'lodging', 'mess', 'both') THEN
      RAISE EXCEPTION 'Invalid accommodation plan: %', p_accommodation_id USING ERRCODE = '22023';
    END IF;
    v_wants_mess := (p_accommodation_id IN ('mess', 'both'));
    v_wants_stay := (p_accommodation_id IN ('lodging', 'both'));
    v_effective_accom_id := p_accommodation_id;
  END IF;

  v_leader_accom_fee := private.compute_accommodation_fee(v_wants_mess, v_wants_stay);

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
      v_conflict_title := public.find_user_conflicting_competition(p_user_id, v_add_comp.id, NULL);
      IF v_conflict_title IS NOT NULL THEN
        RAISE EXCEPTION 'You are already registered or in a team for %. You cannot participate in the same event twice.',
          v_conflict_title USING ERRCODE = '22023';
      END IF;
      v_item_team_name := trim(regexp_replace(COALESCE(NULLIF(v_item->>'team_name', ''), v_clean_team_name), '[[:space:]]+', ' ', 'g'));
      IF length(v_item_team_name) < 2 OR length(v_item_team_name) > 80 THEN
        RAISE EXCEPTION 'Team name for % must be between 2 and 80 characters', v_add_comp.title USING ERRCODE = '22023';
      END IF;
      BEGIN
        v_item_team_size := COALESCE(NULLIF(trim(COALESCE(v_item->>'team_size', '')), '')::integer, v_add_comp.min_team_size);
      EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION 'Invalid team size for %', v_add_comp.title USING ERRCODE = '22023';
      END;
      IF v_item_team_size < v_add_comp.min_team_size OR v_item_team_size > v_add_comp.max_team_size THEN
        RAISE EXCEPTION 'Team size % is outside allowed range (%..%) for %',
          v_item_team_size, v_add_comp.min_team_size, v_add_comp.max_team_size, v_add_comp.title USING ERRCODE = '22023';
      END IF;
      v_seen_ids := array_append(v_seen_ids, v_item_id);
      v_add_entries := v_add_entries || jsonb_build_array(
        jsonb_build_object('competition_id', v_item_id, 'team_name', v_item_team_name, 'team_size', v_item_team_size)
      );
    END LOOP;
  ELSIF p_additional_arena_ids IS NOT NULL AND array_length(p_additional_arena_ids, 1) > 0 THEN
    FOR v_item_id IN SELECT unnest(p_additional_arena_ids)
    LOOP
      v_item_id := trim(COALESCE(v_item_id, ''));
      IF length(v_item_id) = 0 OR v_item_id = v_primary.id OR v_item_id = ANY(v_seen_ids) THEN
        CONTINUE;
      END IF;
      SELECT * INTO v_add_comp FROM public.competitions WHERE id = v_item_id AND is_active = true;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'One or more additional competitions are invalid or inactive' USING ERRCODE = '22023';
      END IF;
      v_conflict_title := public.find_user_conflicting_competition(p_user_id, v_add_comp.id, NULL);
      IF v_conflict_title IS NOT NULL THEN
        RAISE EXCEPTION 'You are already registered or in a team for %. You cannot participate in the same event twice.',
          v_conflict_title USING ERRCODE = '22023';
      END IF;
      v_item_team_size := LEAST(GREATEST(p_team_size, v_add_comp.min_team_size), v_add_comp.max_team_size);
      v_seen_ids := array_append(v_seen_ids, v_item_id);
      v_add_entries := v_add_entries || jsonb_build_array(
        jsonb_build_object('competition_id', v_item_id, 'team_name', v_clean_team_name, 'team_size', v_item_team_size)
      );
    END LOOP;
  END IF;

  v_additional_fee := jsonb_array_length(v_add_entries) * v_repeat_fee;

  SELECT COALESCE(c.title, ra.competition_id) INTO v_conflict_title
  FROM public.registration_arenas ra LEFT JOIN public.competitions c ON c.id = ra.competition_id
  WHERE ra.competition_id = v_primary.id AND length(trim(ra.team_name)) > 0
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
    WHERE ra.competition_id = (v_item->>'competition_id') AND length(trim(ra.team_name)) > 0
      AND lower(trim(regexp_replace(ra.team_name, '[[:space:]]+', ' ', 'g'))) = lower(v_item->>'team_name')
    LIMIT 1;
    IF v_conflict_title IS NOT NULL THEN
      RAISE EXCEPTION 'Team name "%" is not available for %. Please choose a different team name.',
        (v_item->>'team_name'), v_conflict_title USING ERRCODE = '22023';
    END IF;
  END LOOP;

  IF v_mode = 'team' THEN
    v_accom_fee := v_leader_accom_fee;
    v_leader_accom_status := 'not_required';
  ELSE
    v_accom_fee := 0;
    v_leader_accom_status := CASE WHEN v_leader_accom_fee > 0 THEN 'pending' ELSE 'not_required' END;
  END IF;

  v_total := v_team_entry_fee + v_primary_fee + v_additional_fee + v_accom_fee;

  LOOP
    v_attempts := v_attempts + 1;
    v_pass_code := 'TR27-' || upper(encode(extensions.gen_random_bytes(5), 'hex'));
    BEGIN
      INSERT INTO public.registrations (
        user_id, pass_code, team_name, full_name, roll_number, phone, college, branch, year_of_study,
        primary_arena_id, team_size, accommodation_id,
        accommodation_payment_mode, leader_wants_mess, leader_wants_stay,
        leader_accommodation_fee_inr, leader_accommodation_payment_status,
        team_entry_fee_snapshot_inr,
        primary_fee_snapshot_inr, additional_fee_snapshot_inr,
        accommodation_fee_snapshot_inr, computed_total_inr,
        status, idempotency_key
      ) VALUES (
        p_user_id, v_pass_code, v_clean_team_name, trim(p_full_name), trim(p_roll_number), trim(p_phone),
        trim(p_college), trim(p_branch), v_year_of_study,
        v_primary.id, p_team_size, v_effective_accom_id,
        v_mode, v_wants_mess, v_wants_stay,
        v_leader_accom_fee, v_leader_accom_status,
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
      year_of_study = v_year_of_study,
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
      'team_name', v_created.team_name,
      'primary_arena_id', v_primary.id,
      'accommodation_payment_mode', v_mode,
      'leader_wants_mess', v_wants_mess,
      'leader_wants_stay', v_wants_stay,
      'leader_accommodation_fee_inr', v_leader_accom_fee,
      'computed_total_inr', v_total
    )
  );

  RETURN v_created;
END;
$$;

-- Drop old 14-arg overload so PostgREST has a single unambiguous signature with DEFAULTs
DROP FUNCTION IF EXISTS public.update_registration_tx(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT[], TEXT, TEXT, TEXT, JSONB);

-- Updated update_registration_tx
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
  p_team_name TEXT DEFAULT NULL,
  p_year_of_study TEXT DEFAULT NULL,
  p_additional_arenas JSONB DEFAULT NULL,
  p_accommodation_payment_mode TEXT DEFAULT NULL,
  p_leader_wants_mess BOOLEAN DEFAULT NULL,
  p_leader_wants_stay BOOLEAN DEFAULT NULL
)
RETURNS public.registrations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_existing public.registrations%ROWTYPE;
  v_primary public.competitions%ROWTYPE;
  v_pricing public.pricing_settings%ROWTYPE;
  v_first_fee INTEGER := 250;
  v_repeat_fee INTEGER := 100;
  v_team_entry_fee INTEGER := 0;
  v_primary_fee INTEGER := 0;
  v_additional_fee INTEGER := 0;
  v_accom_fee INTEGER := 0;
  v_leader_accom_fee INTEGER := 0;
  v_leader_accom_status TEXT;
  v_members_accom_sum INTEGER := 0;
  v_total INTEGER := 0;
  v_updated public.registrations%ROWTYPE;
  v_clean_team_name TEXT := trim(regexp_replace(COALESCE(p_team_name, ''), '[[:space:]]+', ' ', 'g'));
  v_year_of_study TEXT := NULLIF(trim(COALESCE(p_year_of_study, '')), '');
  v_member_count INTEGER := 0;
  v_conflict_title TEXT;
  v_add_entries JSONB := '[]'::jsonb;
  v_seen_ids TEXT[] := ARRAY[]::TEXT[];
  v_item JSONB;
  v_item_id TEXT;
  v_item_team_name TEXT;
  v_item_team_size INTEGER;
  v_add_comp public.competitions%ROWTYPE;
  v_mode TEXT;
  v_wants_mess BOOLEAN;
  v_wants_stay BOOLEAN;
  v_effective_accom_id TEXT;
  v_any_accom_payment_started BOOLEAN := false;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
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

  IF v_existing.user_id IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'Forbidden: you do not own this registration' USING ERRCODE = '42501';
  END IF;

  IF v_existing.status NOT IN ('PENDING_PAYMENT', 'REJECTED') THEN
    RAISE EXCEPTION 'Registration cannot be edited once payment is %', v_existing.status
      USING ERRCODE = '22023';
  END IF;

  v_mode := COALESCE(NULLIF(trim(COALESCE(p_accommodation_payment_mode, '')), ''), v_existing.accommodation_payment_mode, 'team');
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
    v_effective_accom_id := private.derive_accommodation_id(v_wants_mess, v_wants_stay);
  ELSE
    IF p_accommodation_id NOT IN ('none', 'lodging', 'mess', 'both') THEN
      RAISE EXCEPTION 'Invalid accommodation plan: %', p_accommodation_id USING ERRCODE = '22023';
    END IF;
    v_wants_mess := (p_accommodation_id IN ('mess', 'both'));
    v_wants_stay := (p_accommodation_id IN ('lodging', 'both'));
    v_effective_accom_id := p_accommodation_id;
  END IF;

  IF (v_wants_mess IS DISTINCT FROM v_existing.leader_wants_mess OR v_wants_stay IS DISTINCT FROM v_existing.leader_wants_stay)
     AND v_existing.leader_accommodation_payment_status IN ('submitted', 'verified') THEN
    RAISE EXCEPTION 'Your stay/mess selection is locked because your accommodation payment is already %.',
      v_existing.leader_accommodation_payment_status USING ERRCODE = '22023';
  END IF;

  IF length(trim(COALESCE(p_full_name, ''))) < 2
     OR length(trim(COALESCE(p_roll_number, ''))) < 2
     OR trim(COALESCE(p_phone, '')) !~ '^\d{10}$'
     OR length(trim(COALESCE(p_college, ''))) < 2
     OR length(trim(COALESCE(p_branch, ''))) < 2 THEN
    RAISE EXCEPTION 'Complete your profile details (Full Name, College Registration Number, 10-digit Phone, Branch, and College) before updating registration.'
      USING ERRCODE = '22023';
  END IF;

  IF v_year_of_study IS NULL THEN
    v_year_of_study := NULLIF(trim(COALESCE(v_profile.year_of_study, '')), '');
  END IF;
  IF v_year_of_study IS NULL OR v_year_of_study NOT IN ('1st Year', '2nd Year', '3rd Year', '4th Year') THEN
    RAISE EXCEPTION 'Please select your Year of Study (1st Year, 2nd Year, 3rd Year, or 4th Year).' USING ERRCODE = '22023';
  END IF;

  IF length(v_clean_team_name) < 2 OR length(v_clean_team_name) > 80 THEN
    RAISE EXCEPTION 'Team name must be between 2 and 80 characters' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_primary FROM public.competitions WHERE id = p_primary_arena_id AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or inactive primary competition: %', p_primary_arena_id USING ERRCODE = '22023';
  END IF;

  IF p_team_size IS NULL OR p_team_size < v_primary.min_team_size OR p_team_size > v_primary.max_team_size THEN
    RAISE EXCEPTION 'Team size % is outside allowed range (%..%) for %',
      p_team_size, v_primary.min_team_size, v_primary.max_team_size, v_primary.title USING ERRCODE = '22023';
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_member_count FROM public.registration_members WHERE registration_id = p_registration_id;
  IF p_team_size < (1 + v_member_count) THEN
    RAISE EXCEPTION 'Team size cannot be reduced below % because % teammate(s) have already joined.',
      (1 + v_member_count), v_member_count USING ERRCODE = '22023';
  END IF;

  v_conflict_title := public.find_user_conflicting_competition(p_user_id, v_primary.id, p_registration_id);
  IF v_conflict_title IS NOT NULL THEN
    RAISE EXCEPTION 'You are already registered or in a team for %. You cannot participate in the same event twice.',
      v_conflict_title USING ERRCODE = '22023';
  END IF;

  IF v_existing.leader_accommodation_payment_status IN ('submitted', 'verified') THEN
    v_leader_accom_fee := v_existing.leader_accommodation_fee_inr;
    v_leader_accom_status := v_existing.leader_accommodation_payment_status;
  ELSE
    v_leader_accom_fee := private.compute_accommodation_fee(v_wants_mess, v_wants_stay);
    IF v_mode = 'team' THEN
      v_leader_accom_status := 'not_required';
    ELSE
      v_leader_accom_status := CASE WHEN v_leader_accom_fee > 0 THEN 'pending' ELSE 'not_required' END;
    END IF;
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
      v_conflict_title := public.find_user_conflicting_competition(p_user_id, v_add_comp.id, p_registration_id);
      IF v_conflict_title IS NOT NULL THEN
        RAISE EXCEPTION 'You are already registered or in a team for %. You cannot participate in the same event twice.',
          v_conflict_title USING ERRCODE = '22023';
      END IF;
      v_item_team_name := trim(regexp_replace(COALESCE(NULLIF(v_item->>'team_name', ''), v_clean_team_name), '[[:space:]]+', ' ', 'g'));
      IF length(v_item_team_name) < 2 OR length(v_item_team_name) > 80 THEN
        RAISE EXCEPTION 'Team name for % must be between 2 and 80 characters', v_add_comp.title USING ERRCODE = '22023';
      END IF;
      BEGIN
        v_item_team_size := COALESCE(NULLIF(trim(COALESCE(v_item->>'team_size', '')), '')::integer, v_add_comp.min_team_size);
      EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION 'Invalid team size for %', v_add_comp.title USING ERRCODE = '22023';
      END;
      IF v_item_team_size < v_add_comp.min_team_size OR v_item_team_size > v_add_comp.max_team_size THEN
        RAISE EXCEPTION 'Team size % is outside allowed range (%..%) for %',
          v_item_team_size, v_add_comp.min_team_size, v_add_comp.max_team_size, v_add_comp.title USING ERRCODE = '22023';
      END IF;
      v_seen_ids := array_append(v_seen_ids, v_item_id);
      v_add_entries := v_add_entries || jsonb_build_array(
        jsonb_build_object('competition_id', v_item_id, 'team_name', v_item_team_name, 'team_size', v_item_team_size)
      );
    END LOOP;
  ELSIF p_additional_arena_ids IS NOT NULL AND array_length(p_additional_arena_ids, 1) > 0 THEN
    FOR v_item_id IN SELECT unnest(p_additional_arena_ids)
    LOOP
      v_item_id := trim(COALESCE(v_item_id, ''));
      IF length(v_item_id) = 0 OR v_item_id = v_primary.id OR v_item_id = ANY(v_seen_ids) THEN
        CONTINUE;
      END IF;
      SELECT * INTO v_add_comp FROM public.competitions WHERE id = v_item_id AND is_active = true;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'One or more additional competitions are invalid or inactive' USING ERRCODE = '22023';
      END IF;
      v_conflict_title := public.find_user_conflicting_competition(p_user_id, v_add_comp.id, p_registration_id);
      IF v_conflict_title IS NOT NULL THEN
        RAISE EXCEPTION 'You are already registered or in a team for %. You cannot participate in the same event twice.',
          v_conflict_title USING ERRCODE = '22023';
      END IF;
      v_item_team_size := LEAST(GREATEST(p_team_size, v_add_comp.min_team_size), v_add_comp.max_team_size);
      v_seen_ids := array_append(v_seen_ids, v_item_id);
      v_add_entries := v_add_entries || jsonb_build_array(
        jsonb_build_object('competition_id', v_item_id, 'team_name', v_clean_team_name, 'team_size', v_item_team_size)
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

  -- Sync unsubmitted members' accommodation_payment_status when mode changes
  IF v_mode IS DISTINCT FROM v_existing.accommodation_payment_mode THEN
    IF v_mode = 'team' THEN
      UPDATE public.registration_members
      SET accommodation_payment_status = 'not_required'
      WHERE registration_id = p_registration_id
        AND accommodation_payment_status NOT IN ('submitted', 'verified');
    ELSE
      UPDATE public.registration_members
      SET accommodation_payment_status = CASE WHEN accommodation_fee_inr > 0 THEN 'pending' ELSE 'not_required' END
      WHERE registration_id = p_registration_id
        AND accommodation_payment_status NOT IN ('submitted', 'verified');
    END IF;
  END IF;

  IF v_mode = 'team' THEN
    SELECT COALESCE(SUM(accommodation_fee_inr), 0)::INTEGER INTO v_members_accom_sum
    FROM public.registration_members
    WHERE registration_id = p_registration_id
      AND accommodation_payment_status = 'not_required';
    v_accom_fee := v_leader_accom_fee + v_members_accom_sum;
  ELSE
    v_accom_fee := 0;
  END IF;

  v_total := v_team_entry_fee + v_primary_fee + v_additional_fee + v_accom_fee;

  UPDATE public.registrations
  SET team_name = v_clean_team_name, full_name = trim(p_full_name), roll_number = trim(p_roll_number),
      phone = trim(p_phone), college = trim(p_college), branch = trim(p_branch),
      year_of_study = v_year_of_study,
      primary_arena_id = v_primary.id, team_size = p_team_size, accommodation_id = v_effective_accom_id,
      accommodation_payment_mode = v_mode,
      leader_wants_mess = v_wants_mess,
      leader_wants_stay = v_wants_stay,
      leader_accommodation_fee_inr = v_leader_accom_fee,
      leader_accommodation_payment_status = v_leader_accom_status,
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
    VALUES (p_registration_id, v_primary.id, true, 0, v_clean_team_name, p_team_size)
    ON CONFLICT (registration_id, competition_id) DO UPDATE
      SET is_primary = true, fee_snapshot_inr = 0, team_name = EXCLUDED.team_name, team_size = EXCLUDED.team_size;

    INSERT INTO public.registration_arenas (registration_id, competition_id, is_primary, fee_snapshot_inr, team_name, team_size)
    SELECT p_registration_id, (e->>'competition_id'), false, v_repeat_fee, (e->>'team_name'), (e->>'team_size')::integer
    FROM jsonb_array_elements(v_add_entries) AS e
    ON CONFLICT (registration_id, competition_id) DO UPDATE
      SET is_primary = false, fee_snapshot_inr = EXCLUDED.fee_snapshot_inr, team_name = EXCLUDED.team_name, team_size = EXCLUDED.team_size;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'One of the chosen team names is not available for its selected competition.' USING ERRCODE = '22023';
  END;

  UPDATE public.profiles
  SET full_name = trim(p_full_name), roll_number = trim(p_roll_number), phone = trim(p_phone),
      college = trim(p_college), branch = trim(p_branch), year_of_study = v_year_of_study,
      has_paid_first_pass = CASE WHEN v_total = 0 AND has_paid_first_pass = false THEN true ELSE has_paid_first_pass END,
      first_pass_verified_at = CASE WHEN v_total = 0 AND has_paid_first_pass = false THEN NOW() ELSE first_pass_verified_at END
  WHERE id = p_user_id;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_user_id, v_profile.role, 'REGISTRATION_UPDATED', 'registrations', v_updated.id::text,
    jsonb_build_object(
      'pass_code', v_updated.pass_code,
      'accommodation_payment_mode', v_mode,
      'leader_wants_mess', v_wants_mess,
      'leader_wants_stay', v_wants_stay,
      'computed_total_inr', v_total
    )
  );

  RETURN v_updated;
END;
$$;

-- Drop old 2-arg overload so PostgREST has a single unambiguous signature with DEFAULTs
DROP FUNCTION IF EXISTS public.join_registration_by_code_tx(UUID, TEXT);

-- Updated join_registration_by_code_tx with optional per-member mess/stay flags
CREATE OR REPLACE FUNCTION public.join_registration_by_code_tx(
  p_user_id UUID,
  p_pass_code TEXT,
  p_wants_mess BOOLEAN DEFAULT false,
  p_wants_stay BOOLEAN DEFAULT false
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
  v_first_fee INTEGER := 250;
  v_repeat_fee INTEGER := 100;
  v_join_fee INTEGER := 0;
  v_member_status TEXT := 'PENDING_PAYMENT';
  v_member_count INTEGER := 0;
  v_created_member public.registration_members%ROWTYPE;
  v_clean_code TEXT := upper(trim(COALESCE(p_pass_code, '')));
  v_arena_record RECORD;
  v_conflict_title TEXT;
  v_wants_mess BOOLEAN := COALESCE(p_wants_mess, false);
  v_wants_stay BOOLEAN := COALESCE(p_wants_stay, false);
  v_accom_fee INTEGER := 0;
  v_accom_status TEXT := 'not_required';
  v_leader_locked BOOLEAN := false;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF length(v_clean_code) < 5 THEN
    RAISE EXCEPTION 'Please provide a valid team registration code' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND OR v_profile.is_active = false THEN
    RAISE EXCEPTION 'Account is inactive or missing profile' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_reg
  FROM public.registrations
  WHERE pass_code = v_clean_code
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No team registration found with code %', v_clean_code USING ERRCODE = 'P0002';
  END IF;

  IF v_reg.user_id = p_user_id THEN
    RAISE EXCEPTION 'You are already the leader of team %', v_reg.pass_code USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.registration_members
    WHERE registration_id = v_reg.id AND user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'You have already joined team %', v_reg.pass_code USING ERRCODE = '22023';
  END IF;

  FOR v_arena_record IN
    SELECT competition_id FROM public.registration_arenas WHERE registration_id = v_reg.id
  LOOP
    v_conflict_title := public.find_user_conflicting_competition(p_user_id, v_arena_record.competition_id, NULL);
    IF v_conflict_title IS NOT NULL THEN
      RAISE EXCEPTION 'You are already registered or in a team for %. You cannot participate in the same event twice.',
        v_conflict_title USING ERRCODE = '22023';
    END IF;
  END LOOP;

  IF length(trim(COALESCE(v_profile.full_name, ''))) < 2
     OR length(trim(COALESCE(v_profile.roll_number, ''))) < 2
     OR trim(COALESCE(v_profile.phone, '')) !~ '^\d{10}$'
     OR length(trim(COALESCE(v_profile.college, ''))) < 2
     OR length(trim(COALESCE(v_profile.branch, ''))) < 2
     OR COALESCE(v_profile.year_of_study, '') NOT IN ('1st Year', '2nd Year', '3rd Year', '4th Year') THEN
    RAISE EXCEPTION 'Complete your profile details (Full Name, College Registration Number, 10-digit Phone, Year of Study, Branch, and College) before joining a team.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_pricing FROM public.pricing_settings WHERE id = 'default';
  v_first_fee := COALESCE(v_pricing.first_team_fee_inr, 250);
  v_repeat_fee := COALESCE(v_pricing.repeat_team_fee_inr, 100);

  v_join_fee := CASE WHEN v_profile.has_paid_first_pass THEN v_repeat_fee ELSE v_first_fee END;
  v_member_status := CASE WHEN v_join_fee = 0 THEN 'VERIFIED' ELSE 'PENDING_PAYMENT' END;

  SELECT COUNT(*)::INTEGER INTO v_member_count
  FROM public.registration_members
  WHERE registration_id = v_reg.id;

  IF (1 + v_member_count) >= v_reg.team_size THEN
    RAISE EXCEPTION 'Team % is already full (% of % slots filled)',
      v_reg.pass_code, (1 + v_member_count), v_reg.team_size USING ERRCODE = '22023';
  END IF;

  v_accom_fee := private.compute_accommodation_fee(v_wants_mess, v_wants_stay);
  v_leader_locked := v_reg.status IN ('PENDING_VERIFICATION', 'VERIFIED');

  IF v_reg.accommodation_payment_mode = 'team' AND NOT v_leader_locked THEN
    v_accom_status := 'not_required';
  ELSE
    v_accom_status := CASE WHEN v_accom_fee > 0 THEN 'pending' ELSE 'not_required' END;
  END IF;

  INSERT INTO public.registration_members (
    registration_id, user_id, full_name, roll_number, fee_inr, payment_status,
    wants_mess, wants_stay, accommodation_fee_inr, accommodation_payment_status
  ) VALUES (
    v_reg.id, p_user_id, trim(v_profile.full_name), trim(v_profile.roll_number), v_join_fee, v_member_status,
    v_wants_mess, v_wants_stay, v_accom_fee, v_accom_status
  )
  RETURNING * INTO v_created_member;

  IF v_reg.accommodation_payment_mode = 'team' AND NOT v_leader_locked THEN
    PERFORM private.recompute_team_accommodation_totals(v_reg.id);
  END IF;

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
      'wants_mess', v_wants_mess,
      'wants_stay', v_wants_stay,
      'accommodation_fee_inr', v_accom_fee,
      'accommodation_payment_status', v_accom_status
    )
  );

  RETURN jsonb_build_object(
    'id', v_created_member.id,
    'registration_id', v_reg.id,
    'pass_code', v_reg.pass_code,
    'team_name', v_reg.team_name,
    'primary_arena_id', v_reg.primary_arena_id,
    'team_size', v_reg.team_size,
    'occupied_slots', 1 + v_member_count + 1,
    'fee_inr', v_created_member.fee_inr,
    'payment_status', v_created_member.payment_status,
    'wants_mess', v_created_member.wants_mess,
    'wants_stay', v_created_member.wants_stay,
    'accommodation_fee_inr', v_created_member.accommodation_fee_inr,
    'accommodation_payment_status', v_created_member.accommodation_payment_status,
    'accommodation_payment_mode', v_reg.accommodation_payment_mode,
    'joined_at', v_created_member.joined_at,
    'is_first_team', (NOT v_profile.has_paid_first_pass)
  );
END;
$$;

-- Updated remove_team_member_tx: keep verified accommodation members too, recompute unlocked team total
CREATE OR REPLACE FUNCTION public.remove_team_member_tx(
  p_actor_id UUID,
  p_registration_id UUID,
  p_member_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_reg public.registrations%ROWTYPE;
  v_member public.registration_members%ROWTYPE;
  v_remaining_count INTEGER := 0;
BEGIN
  IF p_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_registration_id IS NULL OR p_member_id IS NULL THEN
    RAISE EXCEPTION 'registration_id and member_id are required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_actor_id;
  IF NOT FOUND OR v_profile.is_active = false THEN
    RAISE EXCEPTION 'Account is inactive or missing profile' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_reg
  FROM public.registrations
  WHERE id = p_registration_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registration not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_reg.user_id IS DISTINCT FROM p_actor_id THEN
    RAISE EXCEPTION 'Forbidden: only the team leader can remove members from this team'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_member
  FROM public.registration_members
  WHERE id = p_member_id
    AND registration_id = p_registration_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Team member not found in this registration' USING ERRCODE = 'P0002';
  END IF;

  IF v_member.payment_status = 'VERIFIED' OR v_member.accommodation_payment_status = 'verified' THEN
    RAISE EXCEPTION 'Verified team members cannot be removed by the team leader.'
      USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.registration_members WHERE id = v_member.id;

  PERFORM private.recompute_team_accommodation_totals(v_reg.id);

  SELECT COUNT(*) INTO v_remaining_count
  FROM public.registration_members
  WHERE registration_id = v_reg.id;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_actor_id,
    v_profile.role,
    'TEAM_MEMBER_REMOVED',
    'registrations',
    v_reg.id::text,
    jsonb_build_object(
      'pass_code', v_reg.pass_code,
      'removed_member_id', v_member.id,
      'removed_user_id', v_member.user_id,
      'removed_name', v_member.full_name,
      'previous_payment_status', v_member.payment_status,
      'previous_accommodation_payment_status', v_member.accommodation_payment_status,
      'occupied_slots', 1 + v_remaining_count,
      'team_size', v_reg.team_size
    )
  );

  RETURN jsonb_build_object(
    'registration_id', v_reg.id,
    'pass_code', v_reg.pass_code,
    'removed_member_id', v_member.id,
    'removed_user_id', v_member.user_id,
    'removed_name', v_member.full_name,
    'previous_payment_status', v_member.payment_status,
    'screenshot_path', COALESCE(v_member.screenshot_path, v_member.accommodation_screenshot_path),
    'occupied_slots', 1 + v_remaining_count,
    'team_size', v_reg.team_size
  );
END;
$$;

-- New RPC: update_member_accommodation_tx (own choice for member or leader; leader cannot override member after submission)
CREATE OR REPLACE FUNCTION public.update_member_accommodation_tx(
  p_actor_id UUID,
  p_registration_id UUID,
  p_member_id UUID DEFAULT NULL,
  p_wants_mess BOOLEAN DEFAULT false,
  p_wants_stay BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_reg public.registrations%ROWTYPE;
  v_member public.registration_members%ROWTYPE;
  v_wants_mess BOOLEAN := COALESCE(p_wants_mess, false);
  v_wants_stay BOOLEAN := COALESCE(p_wants_stay, false);
  v_new_fee INTEGER := 0;
  v_new_status TEXT := 'not_required';
  v_leader_locked BOOLEAN := false;
BEGIN
  IF p_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_actor_id;
  IF NOT FOUND OR v_profile.is_active = false THEN
    RAISE EXCEPTION 'Account is inactive or missing profile' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_reg
  FROM public.registrations
  WHERE id = p_registration_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registration not found' USING ERRCODE = 'P0002';
  END IF;

  v_leader_locked := v_reg.status IN ('PENDING_VERIFICATION', 'VERIFIED');
  v_new_fee := private.compute_accommodation_fee(v_wants_mess, v_wants_stay);

  -- Updating leader's own accommodation choice
  IF p_member_id IS NULL THEN
    IF v_reg.user_id IS DISTINCT FROM p_actor_id THEN
      RAISE EXCEPTION 'Forbidden: only the team leader can update leader stay/mess selection.'
        USING ERRCODE = '42501';
    END IF;

    IF v_reg.accommodation_payment_mode = 'team' AND v_leader_locked THEN
      RAISE EXCEPTION 'Team stay/mess choices are locked once the leader payment is %.',
        v_reg.status USING ERRCODE = '22023';
    END IF;

    IF v_reg.leader_accommodation_payment_status IN ('submitted', 'verified') THEN
      RAISE EXCEPTION 'Your stay/mess selection is locked because your accommodation payment is %.',
        v_reg.leader_accommodation_payment_status USING ERRCODE = '22023';
    END IF;

    IF v_reg.accommodation_payment_mode = 'team' THEN
      v_new_status := 'not_required';
    ELSE
      v_new_status := CASE WHEN v_new_fee > 0 THEN 'pending' ELSE 'not_required' END;
    END IF;

    UPDATE public.registrations
    SET leader_wants_mess = v_wants_mess,
        leader_wants_stay = v_wants_stay,
        leader_accommodation_fee_inr = v_new_fee,
        leader_accommodation_payment_status = v_new_status,
        accommodation_id = private.derive_accommodation_id(v_wants_mess, v_wants_stay),
        updated_at = NOW()
    WHERE id = v_reg.id;

    IF v_reg.accommodation_payment_mode = 'team' THEN
      PERFORM private.recompute_team_accommodation_totals(v_reg.id);
    END IF;

    RETURN jsonb_build_object(
      'target_type', 'leader',
      'registration_id', v_reg.id,
      'wants_mess', v_wants_mess,
      'wants_stay', v_wants_stay,
      'accommodation_fee_inr', v_new_fee,
      'accommodation_payment_status', v_new_status
    );
  END IF;

  -- Updating a member row
  SELECT * INTO v_member
  FROM public.registration_members
  WHERE id = p_member_id
    AND registration_id = p_registration_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Team membership record not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_member.user_id IS DISTINCT FROM p_actor_id THEN
    RAISE EXCEPTION 'Forbidden: each member can only update their own stay/mess choice.'
      USING ERRCODE = '42501';
  END IF;

  IF v_member.accommodation_payment_status IN ('submitted', 'verified') THEN
    RAISE EXCEPTION 'Your stay/mess selection is locked because your accommodation payment is %.',
      v_member.accommodation_payment_status USING ERRCODE = '22023';
  END IF;

  IF v_reg.accommodation_payment_mode = 'team' AND NOT v_leader_locked THEN
    v_new_status := 'not_required';
  ELSIF v_reg.accommodation_payment_mode = 'team' AND v_leader_locked THEN
    -- Team mode locked after leader UTR: member cannot alter existing team-included choice,
    -- but if they had none (false/false), opting in routes through individual accommodation payment.
    IF v_member.wants_mess OR v_member.wants_stay THEN
      RAISE EXCEPTION 'Team stay/mess choices are locked after leader payment submission.'
        USING ERRCODE = '22023';
    END IF;
    v_new_status := CASE WHEN v_new_fee > 0 THEN 'pending' ELSE 'not_required' END;
  ELSE
    v_new_status := CASE WHEN v_new_fee > 0 THEN 'pending' ELSE 'not_required' END;
  END IF;

  UPDATE public.registration_members
  SET wants_mess = v_wants_mess,
      wants_stay = v_wants_stay,
      accommodation_fee_inr = v_new_fee,
      accommodation_payment_status = v_new_status
  WHERE id = v_member.id
  RETURNING * INTO v_member;

  IF v_reg.accommodation_payment_mode = 'team' AND NOT v_leader_locked THEN
    PERFORM private.recompute_team_accommodation_totals(v_reg.id);
  END IF;

  RETURN jsonb_build_object(
    'target_type', 'member',
    'member_id', v_member.id,
    'registration_id', v_reg.id,
    'wants_mess', v_member.wants_mess,
    'wants_stay', v_member.wants_stay,
    'accommodation_fee_inr', v_member.accommodation_fee_inr,
    'accommodation_payment_status', v_member.accommodation_payment_status
  );
END;
$$;

-- New RPC: submit_accommodation_utr_tx (separate UTR for individual mess/stay)
CREATE OR REPLACE FUNCTION public.submit_accommodation_utr_tx(
  p_user_id UUID,
  p_target_type TEXT,
  p_target_id UUID,
  p_utr_number TEXT,
  p_screenshot_path TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_reg public.registrations%ROWTYPE;
  v_member public.registration_members%ROWTYPE;
  v_clean_utr TEXT := trim(COALESCE(p_utr_number, ''));
  v_clean_shot TEXT := NULLIF(trim(COALESCE(p_screenshot_path, '')), '');
BEGIN
  IF p_user_id IS NULL OR p_target_id IS NULL THEN
    RAISE EXCEPTION 'Authentication and target ID are required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND OR v_profile.is_active = false THEN
    RAISE EXCEPTION 'Account is inactive or missing profile' USING ERRCODE = '42501';
  END IF;

  IF v_clean_utr !~ '^\d{12}$' THEN
    RAISE EXCEPTION 'Invalid UTR format: must be exactly 12 numeric digits' USING ERRCODE = '22023';
  END IF;

  IF private.is_utr_already_used(v_clean_utr) THEN
    RAISE EXCEPTION 'UTR % has already been submitted', v_clean_utr USING ERRCODE = '23505';
  END IF;

  IF p_target_type = 'leader' THEN
    SELECT * INTO v_reg FROM public.registrations WHERE id = p_target_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Registration not found' USING ERRCODE = 'P0002';
    END IF;
    IF v_reg.user_id IS DISTINCT FROM p_user_id THEN
      RAISE EXCEPTION 'Forbidden: you do not own this registration' USING ERRCODE = '42501';
    END IF;
    IF v_reg.accommodation_payment_mode <> 'individual' THEN
      RAISE EXCEPTION 'Leader accommodation UTR is only used in individual payment mode' USING ERRCODE = '22023';
    END IF;
    IF v_reg.leader_accommodation_fee_inr <= 0 OR v_reg.leader_accommodation_payment_status = 'not_required' THEN
      RAISE EXCEPTION 'No accommodation payment is required' USING ERRCODE = '22023';
    END IF;
    IF v_reg.leader_accommodation_payment_status NOT IN ('pending', 'rejected') THEN
      RAISE EXCEPTION 'Accommodation payment is already % and cannot accept another UTR',
        v_reg.leader_accommodation_payment_status USING ERRCODE = '22023';
    END IF;

    UPDATE public.registrations
    SET leader_accommodation_utr_number = v_clean_utr,
        leader_accommodation_payment_status = 'submitted',
        leader_accommodation_rejection_reason = NULL,
        leader_accommodation_submitted_at = NOW(),
        leader_accommodation_verified_by = NULL,
        leader_accommodation_verified_at = NULL,
        leader_accommodation_screenshot_path = COALESCE(v_clean_shot, leader_accommodation_screenshot_path),
        updated_at = NOW()
    WHERE id = v_reg.id
    RETURNING * INTO v_reg;

    INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
    VALUES (
      p_user_id, v_profile.role, 'LEADER_ACCOMMODATION_UTR_SUBMITTED', 'registrations', v_reg.id::text,
      jsonb_build_object('pass_code', v_reg.pass_code, 'amount_inr', v_reg.leader_accommodation_fee_inr, 'utr_last4', right(v_clean_utr, 4))
    );

    RETURN jsonb_build_object(
      'target_type', 'leader',
      'registration_id', v_reg.id,
      'pass_code', v_reg.pass_code,
      'fee_inr', v_reg.leader_accommodation_fee_inr,
      'accommodation_payment_status', v_reg.leader_accommodation_payment_status,
      'utr_number', v_reg.leader_accommodation_utr_number
    );
  ELSIF p_target_type = 'member' THEN
    SELECT * INTO v_member FROM public.registration_members WHERE id = p_target_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Team membership record not found' USING ERRCODE = 'P0002';
    END IF;
    IF v_member.user_id IS DISTINCT FROM p_user_id THEN
      RAISE EXCEPTION 'Forbidden: you do not own this membership record' USING ERRCODE = '42501';
    END IF;
    IF v_member.accommodation_fee_inr <= 0 OR v_member.accommodation_payment_status = 'not_required' THEN
      RAISE EXCEPTION 'No accommodation payment is required for this membership' USING ERRCODE = '22023';
    END IF;
    IF v_member.accommodation_payment_status NOT IN ('pending', 'rejected') THEN
      RAISE EXCEPTION 'Accommodation payment is already % and cannot accept another UTR',
        v_member.accommodation_payment_status USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_reg FROM public.registrations WHERE id = v_member.registration_id;

    UPDATE public.registration_members
    SET accommodation_utr_number = v_clean_utr,
        accommodation_payment_status = 'submitted',
        accommodation_rejection_reason = NULL,
        accommodation_submitted_at = NOW(),
        accommodation_verified_by = NULL,
        accommodation_verified_at = NULL,
        accommodation_screenshot_path = COALESCE(v_clean_shot, accommodation_screenshot_path)
    WHERE id = v_member.id
    RETURNING * INTO v_member;

    INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
    VALUES (
      p_user_id, v_profile.role, 'MEMBER_ACCOMMODATION_UTR_SUBMITTED', 'registration_members', v_member.id::text,
      jsonb_build_object('registration_id', v_member.registration_id, 'pass_code', COALESCE(v_reg.pass_code, ''), 'amount_inr', v_member.accommodation_fee_inr, 'utr_last4', right(v_clean_utr, 4))
    );

    RETURN jsonb_build_object(
      'target_type', 'member',
      'member_id', v_member.id,
      'registration_id', v_member.registration_id,
      'pass_code', COALESCE(v_reg.pass_code, ''),
      'fee_inr', v_member.accommodation_fee_inr,
      'accommodation_payment_status', v_member.accommodation_payment_status,
      'utr_number', v_member.accommodation_utr_number
    );
  ELSE
    RAISE EXCEPTION 'Invalid target_type: must be leader or member' USING ERRCODE = '22023';
  END IF;
END;
$$;

-- New RPC: verify_accommodation_payment_tx (admin verifies/rejects individual stay/mess UTR)
CREATE OR REPLACE FUNCTION public.verify_accommodation_payment_tx(
  p_admin_id UUID,
  p_target_type TEXT,
  p_target_id UUID,
  p_decision TEXT,
  p_rejection_reason TEXT DEFAULT NULL,
  p_confirmed_amount_inr INTEGER DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin public.profiles%ROWTYPE;
  v_reg public.registrations%ROWTYPE;
  v_member public.registration_members%ROWTYPE;
  v_reason TEXT := NULLIF(trim(COALESCE(p_rejection_reason, '')), '');
  v_expected_fee INTEGER := 0;
  v_next_status TEXT;
BEGIN
  IF p_admin_id IS NULL OR p_target_id IS NULL THEN
    RAISE EXCEPTION 'Authentication and target ID required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_admin FROM public.profiles WHERE id = p_admin_id;
  IF NOT FOUND OR v_admin.is_active = false OR v_admin.role NOT IN ('admin', 'super_admin') THEN
    RAISE EXCEPTION 'Forbidden: active admin or super_admin required' USING ERRCODE = '42501';
  END IF;

  IF p_decision NOT IN ('VERIFIED', 'REJECTED') THEN
    RAISE EXCEPTION 'Decision must be VERIFIED or REJECTED' USING ERRCODE = '22023';
  END IF;

  v_next_status := CASE WHEN p_decision = 'VERIFIED' THEN 'verified' ELSE 'rejected' END;

  IF p_decision = 'REJECTED' AND (v_reason IS NULL OR char_length(v_reason) < 5) THEN
    RAISE EXCEPTION 'A rejection reason (at least 5 characters) is required when rejecting payment'
      USING ERRCODE = '22023';
  END IF;

  IF p_target_type = 'leader' THEN
    SELECT * INTO v_reg FROM public.registrations WHERE id = p_target_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Registration not found' USING ERRCODE = 'P0002';
    END IF;
    IF v_reg.leader_accommodation_payment_status <> 'submitted' THEN
      RAISE EXCEPTION 'Leader accommodation payment has already been processed with status %',
        v_reg.leader_accommodation_payment_status USING ERRCODE = '22023';
    END IF;

    v_expected_fee := v_reg.leader_accommodation_fee_inr;
    IF p_decision = 'VERIFIED' THEN
      IF p_confirmed_amount_inr IS NULL OR p_confirmed_amount_inr <> v_expected_fee THEN
        RAISE EXCEPTION 'Confirmed bank amount (%) does not match expected amount (%)',
          COALESCE(p_confirmed_amount_inr::text, 'NULL'), v_expected_fee USING ERRCODE = '22023';
      END IF;
      v_reason := NULL;
    END IF;

    UPDATE public.registrations
    SET leader_accommodation_payment_status = v_next_status,
        leader_accommodation_rejection_reason = v_reason,
        leader_accommodation_verified_by = p_admin_id,
        leader_accommodation_verified_at = NOW(),
        updated_at = NOW()
    WHERE id = v_reg.id
    RETURNING * INTO v_reg;

    INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
    VALUES (
      p_admin_id, v_admin.role,
      CASE WHEN p_decision = 'VERIFIED' THEN 'LEADER_ACCOMMODATION_VERIFIED' ELSE 'LEADER_ACCOMMODATION_REJECTED' END,
      'registrations', v_reg.id::text,
      jsonb_build_object('pass_code', v_reg.pass_code, 'fee_inr', v_expected_fee, 'rejection_reason', v_reason)
    );

    RETURN jsonb_build_object(
      'target_type', 'leader',
      'registration_id', v_reg.id,
      'pass_code', v_reg.pass_code,
      'fee_inr', v_expected_fee,
      'accommodation_payment_status', v_reg.leader_accommodation_payment_status,
      'rejection_reason', v_reg.leader_accommodation_rejection_reason,
      'verified_at', v_reg.leader_accommodation_verified_at
    );
  ELSIF p_target_type = 'member' THEN
    SELECT * INTO v_member FROM public.registration_members WHERE id = p_target_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Team membership accommodation payment record not found' USING ERRCODE = 'P0002';
    END IF;
    IF v_member.accommodation_payment_status <> 'submitted' THEN
      RAISE EXCEPTION 'Member accommodation payment has already been processed with status %',
        v_member.accommodation_payment_status USING ERRCODE = '22023';
    END IF;

    v_expected_fee := v_member.accommodation_fee_inr;
    IF p_decision = 'VERIFIED' THEN
      IF p_confirmed_amount_inr IS NULL OR p_confirmed_amount_inr <> v_expected_fee THEN
        RAISE EXCEPTION 'Confirmed bank amount (%) does not match expected amount (%)',
          COALESCE(p_confirmed_amount_inr::text, 'NULL'), v_expected_fee USING ERRCODE = '22023';
      END IF;
      v_reason := NULL;
    END IF;

    SELECT * INTO v_reg FROM public.registrations WHERE id = v_member.registration_id;

    UPDATE public.registration_members
    SET accommodation_payment_status = v_next_status,
        accommodation_rejection_reason = v_reason,
        accommodation_verified_by = p_admin_id,
        accommodation_verified_at = NOW()
    WHERE id = v_member.id
    RETURNING * INTO v_member;

    INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
    VALUES (
      p_admin_id, v_admin.role,
      CASE WHEN p_decision = 'VERIFIED' THEN 'MEMBER_ACCOMMODATION_VERIFIED' ELSE 'MEMBER_ACCOMMODATION_REJECTED' END,
      'registration_members', v_member.id::text,
      jsonb_build_object('registration_id', v_member.registration_id, 'pass_code', COALESCE(v_reg.pass_code, ''), 'fee_inr', v_expected_fee, 'rejection_reason', v_reason)
    );

    RETURN jsonb_build_object(
      'target_type', 'member',
      'member_id', v_member.id,
      'registration_id', v_member.registration_id,
      'pass_code', COALESCE(v_reg.pass_code, ''),
      'fee_inr', v_expected_fee,
      'accommodation_payment_status', v_member.accommodation_payment_status,
      'rejection_reason', v_member.accommodation_rejection_reason,
      'verified_at', v_member.accommodation_verified_at
    );
  ELSE
    RAISE EXCEPTION 'Invalid target_type: must be leader or member' USING ERRCODE = '22023';
  END IF;
END;
$$;

-- Lock down all new/updated RPCs to service_role only
REVOKE ALL ON FUNCTION private.derive_accommodation_id(BOOLEAN, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.compute_accommodation_fee(BOOLEAN, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.recompute_team_accommodation_totals(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.is_utr_already_used(TEXT) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.create_registration_tx(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT[], TEXT, TEXT, TEXT, TEXT, JSONB, TEXT, BOOLEAN, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_registration_tx(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT[], TEXT, TEXT, TEXT, TEXT, JSONB, TEXT, BOOLEAN, BOOLEAN) TO service_role;

REVOKE ALL ON FUNCTION public.update_registration_tx(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT[], TEXT, TEXT, TEXT, JSONB, TEXT, BOOLEAN, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_registration_tx(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT[], TEXT, TEXT, TEXT, JSONB, TEXT, BOOLEAN, BOOLEAN) TO service_role;

REVOKE ALL ON FUNCTION public.join_registration_by_code_tx(UUID, TEXT, BOOLEAN, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.join_registration_by_code_tx(UUID, TEXT, BOOLEAN, BOOLEAN) TO service_role;

REVOKE ALL ON FUNCTION public.remove_team_member_tx(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.remove_team_member_tx(UUID, UUID, UUID) TO service_role;

REVOKE ALL ON FUNCTION public.update_member_accommodation_tx(UUID, UUID, UUID, BOOLEAN, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_member_accommodation_tx(UUID, UUID, UUID, BOOLEAN, BOOLEAN) TO service_role;

REVOKE ALL ON FUNCTION public.submit_accommodation_utr_tx(UUID, TEXT, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_accommodation_utr_tx(UUID, TEXT, UUID, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.verify_accommodation_payment_tx(UUID, TEXT, UUID, TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_accommodation_payment_tx(UUID, TEXT, UUID, TEXT, TEXT, INTEGER) TO service_role;
