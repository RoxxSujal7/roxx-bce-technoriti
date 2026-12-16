-- ============================================================================
-- Replace timed unpaid-hold expiry with no-expiry holds until registration closes,
-- and add admin-controlled registration_closes_at auto-close + reminder support.
-- Leaves 20261213000001 and 20261214000001 untouched for applied DBs.
-- ============================================================================

ALTER TABLE public.pricing_settings
  ADD COLUMN IF NOT EXISTS registration_closes_at TIMESTAMPTZ;

-- 1. Helper: true when registration_open is true AND closing deadline has not passed
CREATE OR REPLACE FUNCTION private.is_registration_open_now()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    (
      SELECT
        COALESCE(ps.registration_open, true)
        AND (ps.registration_closes_at IS NULL OR ps.registration_closes_at > NOW())
      FROM public.pricing_settings ps
      WHERE ps.id = 'default'
      LIMIT 1
    ),
    false
  );
$$;

REVOKE ALL ON FUNCTION private.is_registration_open_now() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.is_registration_open_now() TO service_role;

-- 2. Unpaid team joins (PENDING_PAYMENT) keep their seat indefinitely until
--    removed by the leader or registration closes; REJECTED/REFUND_* do not.
CREATE OR REPLACE FUNCTION private.is_member_slot_active(
  p_payment_status TEXT,
  p_utr_number TEXT,
  p_joined_at TIMESTAMPTZ
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT
    p_payment_status IN ('VERIFIED', 'PENDING_PAYMENT')
    OR (
      p_payment_status = 'PENDING_VERIFICATION'
      AND NULLIF(private.normalize_utr(p_utr_number), '') IS NOT NULL
    );
$$;

REVOKE ALL ON FUNCTION private.is_member_slot_active(TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.is_member_slot_active(TEXT, TEXT, TIMESTAMPTZ) TO service_role;

-- 3. submit_member_utr_tx: enforce registration_closes_at and remove expired-hold wording
CREATE OR REPLACE FUNCTION public.submit_member_utr_tx(
  p_user_id UUID,
  p_member_id UUID,
  p_utr_number TEXT,
  p_screenshot_path TEXT DEFAULT NULL
)
RETURNS public.registration_members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_pricing public.pricing_settings%ROWTYPE;
  v_member public.registration_members%ROWTYPE;
  v_reg public.registrations%ROWTYPE;
  v_clean_utr TEXT := private.normalize_utr(p_utr_number);
  v_clean_shot TEXT := NULLIF(trim(COALESCE(p_screenshot_path, '')), '');
  v_expected_prefix TEXT := p_user_id::text || '/';
  v_other_active INTEGER := 0;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND OR v_profile.is_active = false THEN
    RAISE EXCEPTION 'Account is inactive or missing profile' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_pricing FROM public.pricing_settings WHERE id = 'default';
  IF NOT private.is_registration_open_now() THEN
    RAISE EXCEPTION 'Registration has closed; UTR submission is no longer accepted.' USING ERRCODE = '22023';
  END IF;

  IF v_clean_utr !~ '^\d{12}$' THEN
    RAISE EXCEPTION 'Invalid UTR format: must be exactly 12 numeric digits' USING ERRCODE = '22023';
  END IF;

  IF v_clean_shot IS NOT NULL THEN
    IF left(v_clean_shot, char_length(v_expected_prefix)) <> v_expected_prefix
       OR v_clean_shot LIKE '%..%'
       OR v_clean_shot !~ '^[0-9a-fA-F-]+/(reg|member)/[0-9a-fA-F-]+/[0-9a-zA-Z._-]+\.(webp|jpg|jpeg|png)$' THEN
      RAISE EXCEPTION 'Invalid payment screenshot path' USING ERRCODE = '22023';
    END IF;
  END IF;

  SELECT * INTO v_member
  FROM public.registration_members
  WHERE id = p_member_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Team membership record not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_member.user_id IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'Forbidden: you do not own this membership record' USING ERRCODE = '42501';
  END IF;

  IF v_member.payment_status NOT IN ('PENDING_PAYMENT', 'REJECTED') THEN
    RAISE EXCEPTION 'Team join pass is already in status % and cannot accept another UTR submission', v_member.payment_status
      USING ERRCODE = '22023';
  END IF;

  IF v_member.fee_inr <= 0 THEN
    RAISE EXCEPTION 'No payment is required for this team membership' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_reg
  FROM public.registrations
  WHERE id = v_member.registration_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parent registration record missing' USING ERRCODE = 'P0002';
  END IF;

  -- Check remaining team capacity consistently (VERIFIED + submitted PENDING_VERIFICATION + PENDING_PAYMENT)
  SELECT COUNT(*)::INTEGER INTO v_other_active
  FROM public.registration_members m
  WHERE m.registration_id = v_reg.id
    AND m.id <> v_member.id
    AND private.is_member_slot_active(m.payment_status, m.utr_number, m.joined_at);

  IF (1 + v_other_active) >= v_reg.team_size THEN
    -- If a rejected member retries after another member filled the team,
    -- record the UTR for admin refund review without assigning a seat.
    v_clean_utr := private.claim_utr_for_owner(v_clean_utr, p_user_id, 'member_payment', v_member.id, 'REFUND_REVIEW');

    UPDATE public.registration_members
    SET utr_number = v_clean_utr,
        payment_status = 'REFUND_REVIEW',
        rejection_reason = 'Team ' || v_reg.pass_code || ' is now full. Recorded for admin refund review; no team seat was assigned.',
        submitted_at = NOW(),
        verified_by = NULL,
        verified_at = NULL,
        screenshot_path = COALESCE(v_clean_shot, screenshot_path)
    WHERE id = v_member.id
    RETURNING * INTO v_member;

    INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
    VALUES (
      p_user_id,
      v_profile.role,
      'MEMBER_PAYMENT_REFUND_REVIEW',
      'registration_members',
      v_member.id::text,
      jsonb_build_object(
        'registration_id', v_member.registration_id,
        'pass_code', COALESCE(v_reg.pass_code, ''),
        'amount_inr', v_member.fee_inr,
        'utr_last4', right(v_clean_utr, 4),
        'has_screenshot', (v_member.screenshot_path IS NOT NULL),
        'reason', 'team_full_before_retry'
      )
    );

    RETURN v_member;
  END IF;

  v_clean_utr := private.claim_utr_for_owner(v_clean_utr, p_user_id, 'member_payment', v_member.id);

  UPDATE public.registration_members
  SET utr_number = v_clean_utr,
      payment_status = 'PENDING_VERIFICATION',
      rejection_reason = NULL,
      submitted_at = NOW(),
      verified_by = NULL,
      verified_at = NULL,
      screenshot_path = COALESCE(v_clean_shot, screenshot_path)
  WHERE id = v_member.id
  RETURNING * INTO v_member;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_user_id,
    v_profile.role,
    'MEMBER_PAYMENT_UTR_SUBMITTED',
    'registration_members',
    v_member.id::text,
    jsonb_build_object(
      'registration_id', v_member.registration_id,
      'pass_code', COALESCE(v_reg.pass_code, ''),
      'amount_inr', v_member.fee_inr,
      'utr_last4', right(v_clean_utr, 4),
      'has_screenshot', (v_member.screenshot_path IS NOT NULL)
    )
  );

  RETURN v_member;
END;
$function$;

REVOKE ALL ON FUNCTION public.submit_member_utr_tx(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_member_utr_tx(UUID, UUID, TEXT, TEXT) TO service_role;

-- 4. join_registration_by_code_tx: also enforce registration_closes_at inside SQL
CREATE OR REPLACE FUNCTION public.join_registration_by_code_tx(
  p_user_id uuid,
  p_pass_code text,
  p_accommodation_id text DEFAULT 'none'::text,
  p_accommodation_days integer DEFAULT 1,
  p_wants_mess boolean DEFAULT NULL::boolean,
  p_wants_stay boolean DEFAULT NULL::boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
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

  IF NOT private.is_registration_open_now() THEN
    RAISE EXCEPTION 'Registration has closed; joining teams is no longer allowed.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_pricing FROM public.pricing_settings WHERE id = 'default';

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
     OR COALESCE(v_profile.year_of_study, '') NOT IN ('1st Year', '2nd Year', '3rd Year', '4th Year')
     OR COALESCE(v_profile.tshirt_size, '') NOT IN ('XS', 'S', 'M', 'L', 'XL', 'XXL') THEN
    RAISE EXCEPTION 'Complete your profile details (Full Name, College Registration Number, 10-digit Phone, Year of Study, Your T-Shirt Size, Branch, and College) before joining a team.'
      USING ERRCODE = '22023';
  END IF;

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

  -- Consistent capacity count: VERIFIED + submitted PENDING_VERIFICATION + unpaid PENDING_PAYMENT joins
  SELECT COUNT(*)::INTEGER INTO v_member_count
  FROM public.registration_members m
  WHERE m.registration_id = v_reg.id
    AND private.is_member_slot_active(m.payment_status, m.utr_number, m.joined_at);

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
$function$;

REVOKE ALL ON FUNCTION public.join_registration_by_code_tx(UUID, TEXT, TEXT, INTEGER, BOOLEAN, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.join_registration_by_code_tx(UUID, TEXT, TEXT, INTEGER, BOOLEAN, BOOLEAN) TO service_role;

-- 5. admin_release_utr_tx: remove joined_at hold-expiry clamp now that holds do not expire
CREATE OR REPLACE FUNCTION public.admin_release_utr_tx(
  p_admin_id UUID,
  p_utr_number TEXT,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  v_admin public.profiles%ROWTYPE;
  v_ledger private.utr_ledger%ROWTYPE;
  v_norm TEXT := private.normalize_utr(p_utr_number);
  v_clean_reason TEXT := NULLIF(trim(COALESCE(p_reason, '')), '');
  v_audit_note TEXT;
  v_target_member public.registration_members%ROWTYPE;
  v_target_reg public.registrations%ROWTYPE;
  v_active_other INTEGER := 0;
  v_next_member_status TEXT := 'PENDING_PAYMENT';
  v_orphaned_source BOOLEAN := false;
BEGIN
  IF p_admin_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_admin FROM public.profiles WHERE id = p_admin_id;
  IF NOT FOUND OR v_admin.is_active = false OR v_admin.role NOT IN ('admin', 'super_admin') THEN
    RAISE EXCEPTION 'Forbidden: active admin or super_admin required' USING ERRCODE = '42501';
  END IF;

  IF v_norm !~ '^\d{12}$' THEN
    RAISE EXCEPTION 'Invalid UTR format: must be exactly 12 numeric digits' USING ERRCODE = '22023';
  END IF;

  IF v_clean_reason IS NULL OR char_length(v_clean_reason) < 5 THEN
    RAISE EXCEPTION 'A reason (at least 5 characters) is required to release a UTR claim' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_ledger
  FROM private.utr_ledger
  WHERE utr_number = v_norm
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UTR % not found in ledger', v_norm USING ERRCODE = 'P0002';
  END IF;

  IF v_ledger.status IN ('VERIFIED', 'REFUNDED') THEN
    RAISE EXCEPTION 'Cannot release a % UTR (%).', v_ledger.status, v_norm USING ERRCODE = '22023';
  END IF;

  v_audit_note := 'UTR released by admin: ' || v_clean_reason;

  IF v_ledger.source_kind = 'team_payment' THEN
    UPDATE public.payments
    SET status = 'REJECTED',
        rejection_reason = COALESCE(rejection_reason, v_audit_note),
        verified_by = COALESCE(verified_by, p_admin_id),
        verified_at = COALESCE(verified_at, NOW())
    WHERE registration_id = v_ledger.source_id
      AND private.normalize_utr(utr_number) = v_norm
      AND status IN ('PENDING_VERIFICATION', 'REJECTED');
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Payment row for UTR % was not found in releasable state', v_norm USING ERRCODE = 'P0002';
    END IF;

    UPDATE public.registrations
    SET status = 'PENDING_PAYMENT'
    WHERE id = v_ledger.source_id
      AND status = 'PENDING_VERIFICATION'
      AND NOT EXISTS (
        SELECT 1 FROM public.payments p
        WHERE p.registration_id = v_ledger.source_id
          AND p.status IN ('PENDING_VERIFICATION', 'VERIFIED')
      );
  ELSIF v_ledger.source_kind = 'member_payment' THEN
    SELECT * INTO v_target_member
    FROM public.registration_members
    WHERE id = v_ledger.source_id
    FOR UPDATE;
    IF NOT FOUND THEN
      v_orphaned_source := true;
    ELSE
      IF v_target_member.payment_status IN ('VERIFIED', 'REFUNDED') THEN
        RAISE EXCEPTION 'Cannot release a % UTR (%).', v_target_member.payment_status, v_norm USING ERRCODE = '22023';
      END IF;

      IF private.normalize_utr(v_target_member.utr_number) IS DISTINCT FROM v_norm THEN
        RAISE EXCEPTION 'Member payment row for UTR % was not found in releasable state', v_norm USING ERRCODE = 'P0002';
      END IF;

      SELECT * INTO v_target_reg
      FROM public.registrations
      WHERE id = v_target_member.registration_id
      FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Parent registration record missing for released UTR' USING ERRCODE = 'P0002';
      END IF;

      v_next_member_status := 'PENDING_PAYMENT';
      IF v_target_member.payment_status IN ('REJECTED', 'REFUND_REVIEW') THEN
        SELECT COUNT(*)::INTEGER INTO v_active_other
        FROM public.registration_members m
        WHERE m.registration_id = v_target_reg.id
          AND m.id <> v_target_member.id
          AND private.is_member_slot_active(m.payment_status, m.utr_number, m.joined_at);
        IF (1 + v_active_other) >= v_target_reg.team_size THEN
          -- Team filled while member was REJECTED/REFUND_REVIEW; release the UTR claim
          -- without restoring an over-capacity seat.
          v_next_member_status := 'REJECTED';
        END IF;
      END IF;

      UPDATE public.registration_members
      SET utr_number = NULL,
          payment_status = v_next_member_status,
          rejection_reason = v_audit_note,
          submitted_at = NULL,
          verified_by = NULL,
          verified_at = NULL
      WHERE id = v_target_member.id;
    END IF;
  ELSIF v_ledger.source_kind = 'leader_accom' THEN
    UPDATE public.registrations
    SET leader_accommodation_utr_number = NULL,
        leader_accommodation_payment_status = 'pending',
        leader_accommodation_rejection_reason = v_audit_note,
        leader_accommodation_submitted_at = NULL,
        leader_accommodation_verified_by = NULL,
        leader_accommodation_verified_at = NULL,
        updated_at = NOW()
    WHERE id = v_ledger.source_id
      AND private.normalize_utr(leader_accommodation_utr_number) = v_norm
      AND leader_accommodation_payment_status <> 'verified';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Leader accommodation row for UTR % was not found in releasable state', v_norm USING ERRCODE = 'P0002';
    END IF;
  ELSIF v_ledger.source_kind = 'member_accom' THEN
    SELECT * INTO v_target_member
    FROM public.registration_members
    WHERE id = v_ledger.source_id
    FOR UPDATE;
    IF NOT FOUND THEN
      v_orphaned_source := true;
    ELSE
      IF v_target_member.accommodation_payment_status = 'verified' THEN
        RAISE EXCEPTION 'Cannot release a verified accommodation UTR (%).', v_norm USING ERRCODE = '22023';
      END IF;

      UPDATE public.registration_members
      SET accommodation_utr_number = NULL,
          accommodation_payment_status = 'pending',
          accommodation_rejection_reason = v_audit_note,
          accommodation_submitted_at = NULL,
          accommodation_verified_by = NULL,
          accommodation_verified_at = NULL
      WHERE id = v_target_member.id
        AND private.normalize_utr(accommodation_utr_number) = v_norm
        AND accommodation_payment_status <> 'verified';
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Member accommodation row for UTR % was not found in releasable state', v_norm USING ERRCODE = 'P0002';
      END IF;
    END IF;
  END IF;

  DELETE FROM private.utr_ledger WHERE utr_number = v_norm;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_admin_id,
    v_admin.role,
    'ADMIN_UTR_RELEASED',
    'utr_ledger',
    v_ledger.source_id::text,
    jsonb_build_object(
      'utr_last4', right(v_norm, 4),
      'source_kind', v_ledger.source_kind,
      'source_id', v_ledger.source_id,
      'previous_owner_id', v_ledger.owner_user_id,
      'previous_status', v_ledger.status,
      'orphaned_source', v_orphaned_source,
      'reason', v_clean_reason
    )
  );

  RETURN jsonb_build_object(
    'released', true,
    'utr_last4', right(v_norm, 4),
    'source_kind', v_ledger.source_kind,
    'source_id', v_ledger.source_id,
    'previous_status', v_ledger.status,
    'orphaned_source', v_orphaned_source
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_release_utr_tx(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_release_utr_tx(UUID, TEXT, TEXT) TO service_role;

-- 6. admin_set_portal_gates_tx: support registration_closes_at timestamp set or clear
DROP FUNCTION IF EXISTS public.admin_set_portal_gates_tx(UUID, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN);

CREATE OR REPLACE FUNCTION public.admin_set_portal_gates_tx(
  p_actor_id UUID,
  p_registration_open BOOLEAN DEFAULT NULL,
  p_signup_open BOOLEAN DEFAULT NULL,
  p_signin_open BOOLEAN DEFAULT NULL,
  p_prizes_visible BOOLEAN DEFAULT NULL,
  p_registration_closes_at TIMESTAMPTZ DEFAULT NULL,
  p_clear_registration_closes_at BOOLEAN DEFAULT false
)
RETURNS public.pricing_settings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor public.profiles%ROWTYPE;
  v_before public.pricing_settings%ROWTYPE;
  v_after public.pricing_settings%ROWTYPE;
  v_clear_close BOOLEAN := COALESCE(p_clear_registration_closes_at, false);
BEGIN
  IF p_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_actor FROM public.profiles WHERE id = p_actor_id;
  IF NOT FOUND OR v_actor.is_active = false OR v_actor.role NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Forbidden: active admin or super_admin required' USING ERRCODE = '42501';
  END IF;

  IF p_registration_open IS NULL
     AND p_signup_open IS NULL
     AND p_signin_open IS NULL
     AND p_prizes_visible IS NULL
     AND p_registration_closes_at IS NULL
     AND NOT v_clear_close THEN
    RAISE EXCEPTION 'At least one portal gate field or closing date is required' USING ERRCODE = '22023';
  END IF;

  IF p_registration_closes_at IS NOT NULL AND v_clear_close THEN
    RAISE EXCEPTION 'Cannot both set and clear registration_closes_at' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.pricing_settings (id, first_team_fee_inr, repeat_team_fee_inr, registration_open, signup_open, signin_open, prizes_visible, registration_closes_at)
  VALUES ('default', 250, 100, true, true, true, false, NULL)
  ON CONFLICT (id) DO NOTHING;

  SELECT * INTO v_before FROM public.pricing_settings WHERE id = 'default' FOR UPDATE;

  UPDATE public.pricing_settings
  SET registration_open = COALESCE(p_registration_open, registration_open),
      signup_open = COALESCE(p_signup_open, signup_open),
      signin_open = COALESCE(p_signin_open, signin_open),
      prizes_visible = COALESCE(p_prizes_visible, prizes_visible),
      registration_closes_at = CASE
        WHEN v_clear_close THEN NULL
        WHEN p_registration_closes_at IS NOT NULL THEN p_registration_closes_at
        ELSE registration_closes_at
      END,
      updated_by = p_actor_id,
      updated_at = NOW()
  WHERE id = 'default'
  RETURNING * INTO v_after;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_actor_id,
    v_actor.role,
    'PORTAL_GATES_UPDATED',
    'pricing_settings',
    'default',
    jsonb_build_object(
      'before', jsonb_build_object(
        'registration_open', v_before.registration_open,
        'signup_open', v_before.signup_open,
        'signin_open', v_before.signin_open,
        'prizes_visible', v_before.prizes_visible,
        'registration_closes_at', v_before.registration_closes_at
      ),
      'after', jsonb_build_object(
        'registration_open', v_after.registration_open,
        'signup_open', v_after.signup_open,
        'signin_open', v_after.signin_open,
        'prizes_visible', v_after.prizes_visible,
        'registration_closes_at', v_after.registration_closes_at
      )
    )
  );

  RETURN v_after;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_portal_gates_tx(UUID, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, TIMESTAMPTZ, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_portal_gates_tx(UUID, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, TIMESTAMPTZ, BOOLEAN) TO service_role;

-- 7. Guard against shrinking team_size below active unpaid/pending/verified member slots
CREATE OR REPLACE FUNCTION private.guard_registration_team_size_shrink()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  v_active INTEGER := 0;
BEGIN
  IF NEW.team_size IS DISTINCT FROM OLD.team_size AND NEW.team_size < OLD.team_size THEN
    SELECT COUNT(*)::INTEGER INTO v_active
    FROM public.registration_members m
    WHERE m.registration_id = NEW.id
      AND (
        private.is_member_slot_active(m.payment_status, m.utr_number, m.joined_at)
        OR m.accommodation_payment_status = 'verified'
      );
    IF NEW.team_size < (1 + v_active) THEN
      RAISE EXCEPTION 'Team size cannot be reduced below % because % active teammate slot(s) are occupied.',
        (1 + v_active), v_active
        USING ERRCODE = '22023';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_registrations_team_size_shrink ON public.registrations;
CREATE TRIGGER trg_registrations_team_size_shrink
  BEFORE UPDATE OF team_size ON public.registrations
  FOR EACH ROW
  EXECUTE FUNCTION private.guard_registration_team_size_shrink();

REVOKE ALL ON FUNCTION private.guard_registration_team_size_shrink() FROM PUBLIC, anon, authenticated;

-- 8. remove_team_member_tx: keep active-slot count consistent & enforce registration_open
CREATE OR REPLACE FUNCTION public.remove_team_member_tx(
  p_actor_id UUID,
  p_registration_id UUID,
  p_member_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, pg_temp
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

  IF NOT private.is_registration_open_now() THEN
    RAISE EXCEPTION 'Registration has closed; team roster edits are no longer allowed.' USING ERRCODE = '22023';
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

  IF v_member.payment_status IN ('VERIFIED', 'PENDING_VERIFICATION', 'REFUND_REVIEW', 'REFUNDED')
     OR v_member.accommodation_payment_status IN ('submitted', 'verified')
     OR EXISTS (
       SELECT 1
       FROM private.utr_ledger l
       WHERE l.source_kind IN ('member_payment', 'member_accom')
         AND l.source_id = v_member.id
         AND l.status <> 'REJECTED'
     ) THEN
    RAISE EXCEPTION 'Members with submitted, verified, or refund-review payments cannot be removed by the team leader.'
      USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.registration_members WHERE id = v_member.id;

  PERFORM private.recompute_team_accommodation_totals(v_reg.id);

  SELECT COUNT(*)::INTEGER INTO v_remaining_count
  FROM public.registration_members m
  WHERE m.registration_id = v_reg.id
    AND private.is_member_slot_active(m.payment_status, m.utr_number, m.joined_at);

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

REVOKE ALL ON FUNCTION public.remove_team_member_tx(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.remove_team_member_tx(UUID, UUID, UUID) TO service_role;

-- 9. Index matching daily reminder budget & updated_at queries
DROP INDEX IF EXISTS public.idx_email_notifications_event_created;
CREATE INDEX IF NOT EXISTS idx_email_notifications_event_updated
  ON public.email_notifications (event_type, updated_at DESC)
  WHERE status = 'SENT';
