-- ============================================================================
-- ROXX BCE TECHNORITI '27 — Migration 082: Verified-Only Team Membership
-- Ensures users with unverified payments (PENDING_PAYMENT, PENDING_VERIFICATION,
-- or REJECTED) are NOT treated as registered/participating for duplicate-event
-- locks and do NOT occupy team slots or appear as confirmed team members until
-- their payment is VERIFIED.
-- ============================================================================

-- 1. Only count VERIFIED registrations and VERIFIED team memberships as active participation
CREATE OR REPLACE FUNCTION public.find_user_conflicting_competition(
  p_user_id UUID,
  p_competition_ids TEXT[],
  p_exclude_registration_id UUID DEFAULT NULL
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_conflict_title TEXT;
BEGIN
  IF p_user_id IS NULL OR p_competition_ids IS NULL OR cardinality(p_competition_ids) = 0 THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(c.title, conflict_comp.competition_id)
  INTO v_conflict_title
  FROM (
    SELECT r.primary_arena_id AS competition_id
    FROM public.registrations r
    WHERE r.user_id = p_user_id
      AND r.status = 'VERIFIED'
      AND (p_exclude_registration_id IS NULL OR r.id <> p_exclude_registration_id)
      AND r.primary_arena_id = ANY(p_competition_ids)

    UNION ALL

    SELECT ra.competition_id
    FROM public.registrations r
    JOIN public.registration_arenas ra ON ra.registration_id = r.id
    WHERE r.user_id = p_user_id
      AND r.status = 'VERIFIED'
      AND (p_exclude_registration_id IS NULL OR r.id <> p_exclude_registration_id)
      AND ra.competition_id = ANY(p_competition_ids)

    UNION ALL

    SELECT r.primary_arena_id AS competition_id
    FROM public.registration_members rm
    JOIN public.registrations r ON r.id = rm.registration_id
    WHERE rm.user_id = p_user_id
      AND rm.payment_status = 'VERIFIED'
      AND (p_exclude_registration_id IS NULL OR r.id <> p_exclude_registration_id)
      AND r.primary_arena_id = ANY(p_competition_ids)

    UNION ALL

    SELECT ra.competition_id
    FROM public.registration_members rm
    JOIN public.registrations r ON r.id = rm.registration_id
    JOIN public.registration_arenas ra ON ra.registration_id = r.id
    WHERE rm.user_id = p_user_id
      AND rm.payment_status = 'VERIFIED'
      AND (p_exclude_registration_id IS NULL OR r.id <> p_exclude_registration_id)
      AND ra.competition_id = ANY(p_competition_ids)
  ) AS conflict_comp
  LEFT JOIN public.competitions c ON c.id = conflict_comp.competition_id
  LIMIT 1;

  RETURN v_conflict_title;
END;
$$;

REVOKE ALL ON FUNCTION public.find_user_conflicting_competition(UUID, TEXT[], UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.find_user_conflicting_competition(UUID, TEXT[], UUID) TO service_role;

-- 2. Only count VERIFIED members in team capacity & occupied_slots during join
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
  v_verified_member_count INTEGER := 0;
  v_occupied_slots INTEGER := 1;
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

  SELECT COUNT(*)::INTEGER INTO v_verified_member_count
  FROM public.registration_members
  WHERE registration_id = v_reg.id
    AND payment_status = 'VERIFIED';

  IF (1 + v_verified_member_count) >= v_reg.team_size THEN
    RAISE EXCEPTION 'Team % is already full (% of % slots filled)',
      v_reg.pass_code, (1 + v_verified_member_count), v_reg.team_size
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

  v_occupied_slots := 1 + v_verified_member_count + (CASE WHEN v_member_status = 'VERIFIED' THEN 1 ELSE 0 END);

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
      'occupied_slots', v_occupied_slots,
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
    'occupied_slots', v_occupied_slots,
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

-- 3. Only count VERIFIED members in preview_registration_by_code slots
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
        SELECT count(*)::integer
        FROM public.registration_members m
        WHERE m.registration_id = r.id AND m.payment_status = 'VERIFIED'
      ), 0),
      'remaining_slots', GREATEST(
        0,
        COALESCE(r.team_size, 1) - (1 + COALESCE((
          SELECT count(*)::integer
          FROM public.registration_members m
          WHERE m.registration_id = r.id AND m.payment_status = 'VERIFIED'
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
          SELECT count(*)::integer
          FROM public.registration_members m
          WHERE m.registration_id = r.id AND m.payment_status = 'VERIFIED'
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

-- 4. Guard verify_member_payment_tx against exceeding team_size when multiple pending members exist
CREATE OR REPLACE FUNCTION public.verify_member_payment_tx(
  p_admin_id uuid,
  p_member_id uuid,
  p_decision text,
  p_rejection_reason text DEFAULT NULL::text,
  p_confirmed_amount_inr integer DEFAULT NULL::integer
)
RETURNS public.registration_members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_admin public.profiles%ROWTYPE;
  v_member public.registration_members%ROWTYPE;
  v_reg public.registrations%ROWTYPE;
  v_reason TEXT := NULLIF(trim(COALESCE(p_rejection_reason, '')), '');
  v_first_pass_unlocked BOOLEAN := false;
  v_verified_count INTEGER := 0;
BEGIN
  IF p_admin_id IS NULL OR p_member_id IS NULL THEN
    RAISE EXCEPTION 'Authentication and member ID required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_admin FROM public.profiles WHERE id = p_admin_id;
  IF NOT FOUND OR v_admin.is_active = false OR v_admin.role NOT IN ('admin', 'super_admin') THEN
    RAISE EXCEPTION 'Forbidden: active admin or super_admin required' USING ERRCODE = '42501';
  END IF;

  IF p_decision NOT IN ('VERIFIED', 'REJECTED') THEN
    RAISE EXCEPTION 'Decision must be VERIFIED or REJECTED' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_member
  FROM public.registration_members
  WHERE id = p_member_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Team membership payment record not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_member.payment_status <> 'PENDING_VERIFICATION' THEN
    RAISE EXCEPTION 'Team join payment has already been processed with status %', v_member.payment_status
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_reg
  FROM public.registrations
  WHERE id = v_member.registration_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parent registration record missing' USING ERRCODE = 'P0002';
  END IF;

  IF p_decision = 'VERIFIED' THEN
    SELECT COUNT(*)::INTEGER INTO v_verified_count
    FROM public.registration_members
    WHERE registration_id = v_reg.id
      AND payment_status = 'VERIFIED';

    IF (1 + v_verified_count) >= v_reg.team_size THEN
      RAISE EXCEPTION 'Team % already has all % verified member slots filled.',
        v_reg.pass_code, v_reg.team_size
        USING ERRCODE = '22023';
    END IF;

    IF p_confirmed_amount_inr IS NULL OR p_confirmed_amount_inr <> v_member.fee_inr THEN
      RAISE EXCEPTION 'Confirmed bank amount (%) does not match expected amount (%)',
        COALESCE(p_confirmed_amount_inr::text, 'NULL'), v_member.fee_inr
        USING ERRCODE = '22023';
    END IF;
    v_reason := NULL;
  ELSE
    IF v_reason IS NULL OR char_length(v_reason) < 5 THEN
      RAISE EXCEPTION 'A rejection reason (at least 5 characters) is required when rejecting payment'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.registration_members
  SET payment_status = p_decision,
      rejection_reason = v_reason,
      verified_by = p_admin_id,
      verified_at = NOW()
  WHERE id = v_member.id
  RETURNING * INTO v_member;

  IF p_decision = 'VERIFIED' THEN
    v_first_pass_unlocked := private.mark_profile_first_pass_verified(v_member.user_id);
  END IF;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_admin_id,
    v_admin.role,
    CASE WHEN p_decision = 'VERIFIED' THEN 'MEMBER_PAYMENT_VERIFIED' ELSE 'MEMBER_PAYMENT_REJECTED' END,
    'registration_members',
    v_member.id::text,
    jsonb_build_object(
      'registration_id', v_member.registration_id,
      'pass_code', COALESCE(v_reg.pass_code, ''),
      'amount_inr', v_member.fee_inr,
      'decision', p_decision,
      'rejection_reason', v_reason,
      'first_pass_unlocked', v_first_pass_unlocked
    )
  );

  RETURN v_member;
END;
$function$;
