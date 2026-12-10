-- ============================================================================
-- Migration: 20261210000008_guard_duplicate_event_on_verify.sql
-- Problem:   Migration 20261208000082 narrowed find_user_conflicting_competition
--            to VERIFIED rows only, allowing unverified teams/joins for the
--            same event. verify_payment_tx and verify_member_payment_tx did not
--            re-check find_user_conflicting_competition before marking VERIFIED,
--            allowing admins (or concurrent verifications) to verify duplicate
--            teams for the same user in the same competition.
-- Fix:       Add private.registration_competition_ids(UUID), serialize per-user
--            VERIFIED checks via profiles FOR UPDATE, and re-run
--            find_user_conflicting_competition in both verify_payment_tx and
--            verify_member_payment_tx before setting status = 'VERIFIED'.
-- ============================================================================

CREATE OR REPLACE FUNCTION private.registration_competition_ids(
  p_registration_id UUID
)
RETURNS TEXT[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(ARRAY_AGG(DISTINCT comp_id), ARRAY[]::TEXT[])
  FROM (
    SELECT r.primary_arena_id AS comp_id
    FROM public.registrations r
    WHERE r.id = p_registration_id
    UNION ALL
    SELECT ra.competition_id AS comp_id
    FROM public.registration_arenas ra
    WHERE ra.registration_id = p_registration_id
  ) AS rc
  WHERE comp_id IS NOT NULL;
$$;

REVOKE ALL ON FUNCTION private.registration_competition_ids(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.registration_competition_ids(UUID) TO service_role;

CREATE OR REPLACE FUNCTION public.verify_payment_tx(
  p_admin_id UUID,
  p_payment_id UUID,
  p_decision TEXT,
  p_rejection_reason TEXT DEFAULT NULL,
  p_confirmed_amount_inr INTEGER DEFAULT NULL
)
RETURNS public.payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin public.profiles%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_reg public.registrations%ROWTYPE;
  v_reason TEXT := NULLIF(trim(COALESCE(p_rejection_reason, '')), '');
  v_first_pass_unlocked BOOLEAN := false;
  v_conflict_title TEXT;
BEGIN
  IF p_admin_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_admin FROM public.profiles WHERE id = p_admin_id;
  IF NOT FOUND OR v_admin.is_active = false OR v_admin.role NOT IN ('admin', 'super_admin') THEN
    RAISE EXCEPTION 'Forbidden: active admin or super_admin required' USING ERRCODE = '42501';
  END IF;

  IF p_decision NOT IN ('VERIFIED', 'REJECTED') THEN
    RAISE EXCEPTION 'Decision must be VERIFIED or REJECTED' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment submission not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_payment.status <> 'PENDING_VERIFICATION' THEN
    RAISE EXCEPTION 'Payment has already been processed with status %', v_payment.status
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_reg
  FROM public.registrations
  WHERE id = v_payment.registration_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parent registration record missing' USING ERRCODE = 'P0002';
  END IF;

  IF v_reg.status <> 'PENDING_VERIFICATION' THEN
    RAISE EXCEPTION 'Registration is not awaiting verification (current status: %)', v_reg.status
      USING ERRCODE = '22023';
  END IF;

  IF p_decision = 'VERIFIED' THEN
    IF p_confirmed_amount_inr IS NULL OR p_confirmed_amount_inr <> v_payment.amount_inr THEN
      RAISE EXCEPTION 'Confirmed bank amount (%) does not match expected amount (%)',
        COALESCE(p_confirmed_amount_inr::text, 'NULL'), v_payment.amount_inr
        USING ERRCODE = '22023';
    END IF;

    -- Serialize concurrent verifications for this participant before checking event conflicts
    PERFORM 1 FROM public.profiles WHERE id = v_reg.user_id FOR UPDATE;
    v_conflict_title := public.find_user_conflicting_competition(
      v_reg.user_id,
      private.registration_competition_ids(v_reg.id),
      v_reg.id
    );
    IF v_conflict_title IS NOT NULL THEN
      RAISE EXCEPTION 'Participant is already verified in another team or registration for %. Reject this duplicate payment instead.',
        v_conflict_title
        USING ERRCODE = '22023';
    END IF;

    v_reason := NULL;
  ELSE
    IF v_reason IS NULL OR char_length(v_reason) < 5 THEN
      RAISE EXCEPTION 'A rejection reason (at least 5 characters) is required when rejecting payment'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.payments
  SET status = p_decision,
      rejection_reason = v_reason,
      verified_by = p_admin_id,
      verified_at = NOW()
  WHERE id = v_payment.id
  RETURNING * INTO v_payment;

  UPDATE public.registrations
  SET status = p_decision
  WHERE id = v_reg.id;

  IF p_decision = 'VERIFIED' THEN
    v_first_pass_unlocked := private.mark_profile_first_pass_verified(v_reg.user_id);
  END IF;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_admin_id,
    v_admin.role,
    CASE WHEN p_decision = 'VERIFIED' THEN 'PAYMENT_VERIFIED' ELSE 'PAYMENT_REJECTED' END,
    'payments',
    v_payment.id::text,
    jsonb_build_object(
      'registration_id', v_reg.id,
      'pass_code', v_reg.pass_code,
      'amount_inr', v_payment.amount_inr,
      'decision', p_decision,
      'rejection_reason', v_reason,
      'first_pass_unlocked', v_first_pass_unlocked
    )
  );

  RETURN v_payment;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_payment_tx(UUID, UUID, TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_payment_tx(UUID, UUID, TEXT, TEXT, INTEGER) TO service_role;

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
  v_conflict_title TEXT;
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

    -- Serialize concurrent verifications for this participant before checking event conflicts
    PERFORM 1 FROM public.profiles WHERE id = v_member.user_id FOR UPDATE;
    v_conflict_title := public.find_user_conflicting_competition(
      v_member.user_id,
      private.registration_competition_ids(v_reg.id),
      v_reg.id
    );
    IF v_conflict_title IS NOT NULL THEN
      RAISE EXCEPTION 'Participant is already verified in another team or registration for %. Reject this duplicate join payment instead.',
        v_conflict_title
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

REVOKE ALL ON FUNCTION public.verify_member_payment_tx(UUID, UUID, TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_member_payment_tx(UUID, UUID, TEXT, TEXT, INTEGER) TO service_role;
