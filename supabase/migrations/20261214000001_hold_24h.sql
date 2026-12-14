-- ============================================================================
-- Extend unpaid team-join seat hold from 30 minutes to 24 hours.
-- Keeps 20261213000001_phase05_security_hardening.sql untouched for applied DBs.
-- ============================================================================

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
    p_payment_status = 'VERIFIED'
    OR (
      p_payment_status = 'PENDING_VERIFICATION'
      AND NULLIF(private.normalize_utr(p_utr_number), '') IS NOT NULL
    )
    OR (
      p_payment_status = 'PENDING_PAYMENT'
      AND p_joined_at > (NOW() - INTERVAL '24 hours')
    );
$$;

REVOKE ALL ON FUNCTION private.is_member_slot_active(TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.is_member_slot_active(TEXT, TEXT, TIMESTAMPTZ) TO service_role;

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

  -- Check remaining team capacity consistently (VERIFIED + submitted PENDING_VERIFICATION + active <24h holds)
  SELECT COUNT(*)::INTEGER INTO v_other_active
  FROM public.registration_members m
  WHERE m.registration_id = v_reg.id
    AND m.id <> v_member.id
    AND private.is_member_slot_active(m.payment_status, m.utr_number, m.joined_at);

  IF (1 + v_other_active) >= v_reg.team_size THEN
    -- Never discard a submitted payment UTR when the hold expired or the team filled up:
    -- record it in UTR ledger & registration_members as REFUND_REVIEW without granting a seat.
    v_clean_utr := private.claim_utr_for_owner(v_clean_utr, p_user_id, 'member_payment', v_member.id, 'REFUND_REVIEW');

    UPDATE public.registration_members
    SET utr_number = v_clean_utr,
        payment_status = 'REFUND_REVIEW',
        rejection_reason = CASE
          WHEN v_member.payment_status = 'PENDING_PAYMENT' AND v_member.joined_at <= (NOW() - INTERVAL '24 hours') THEN
            'Your 24-hour hold expired and team ' || v_reg.pass_code || ' is now full. Recorded for admin refund review; no team seat was assigned.'
          ELSE
            'Team ' || v_reg.pass_code || ' filled before your retry. Recorded for admin refund review; no team seat was assigned.'
        END,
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
        'reason', 'hold_expired_or_team_full'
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
      AND status = 'PENDING_VERIFICATION';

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
    UPDATE public.registration_members
    SET utr_number = NULL,
        payment_status = 'PENDING_PAYMENT',
        rejection_reason = v_audit_note,
        submitted_at = NULL,
        verified_by = NULL,
        verified_at = NULL,
        joined_at = LEAST(joined_at, NOW() - INTERVAL '25 hours')
    WHERE id = v_ledger.source_id
      AND private.normalize_utr(utr_number) = v_norm
      AND payment_status NOT IN ('VERIFIED', 'REFUNDED');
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
  ELSIF v_ledger.source_kind = 'member_accom' THEN
    UPDATE public.registration_members
    SET accommodation_utr_number = NULL,
        accommodation_payment_status = 'pending',
        accommodation_rejection_reason = v_audit_note,
        accommodation_submitted_at = NULL,
        accommodation_verified_by = NULL,
        accommodation_verified_at = NULL
    WHERE id = v_ledger.source_id
      AND private.normalize_utr(accommodation_utr_number) = v_norm
      AND accommodation_payment_status <> 'verified';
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
      'reason', v_clean_reason
    )
  );

  RETURN jsonb_build_object(
    'released', true,
    'utr_last4', right(v_norm, 4),
    'source_kind', v_ledger.source_kind,
    'source_id', v_ledger.source_id,
    'previous_status', v_ledger.status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_release_utr_tx(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_release_utr_tx(UUID, TEXT, TEXT) TO service_role;
