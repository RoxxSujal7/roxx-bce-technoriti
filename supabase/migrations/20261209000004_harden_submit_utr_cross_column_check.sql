-- ============================================================================
-- Migration: 20261209000004_harden_submit_utr_cross_column_check.sql
-- Problem:   submit_utr_tx and submit_member_utr_tx (from 20261206000019) only
--            checked registration_members.utr_number / payments.utr_number, so a
--            12-digit UTR already submitted for individual stay/mess
--            (registrations.leader_accommodation_utr_number or
--            registration_members.accommodation_utr_number) could be replayed
--            for an event or member pass payment.
-- Fix:       Replace the partial EXISTS checks in both submit_utr_tx and
--            submit_member_utr_tx with private.is_utr_already_used(v_clean_utr),
--            matching submit_accommodation_utr_tx (20261207000071). Keeps the
--            exact signatures, return types, search_path, grants, and 23505
--            error code. No table or data mutations.
-- Risk:      Low — rejects duplicate UTRs across stay and event payments using
--            existing indexes; legitimate distinct UTRs are unaffected.
-- Rollback:  Re-run the original CREATE OR REPLACE FUNCTION statements for
--            public.submit_utr_tx(UUID, UUID, TEXT, TEXT) and
--            public.submit_member_utr_tx(UUID, UUID, TEXT, TEXT) from
--            supabase/migrations/20261206000019_payment_screenshots.sql.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.submit_utr_tx(
  p_user_id UUID,
  p_registration_id UUID,
  p_utr_number TEXT,
  p_screenshot_path TEXT DEFAULT NULL
)
RETURNS public.payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_reg public.registrations%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_clean_utr TEXT := trim(COALESCE(p_utr_number, ''));
  v_clean_shot TEXT := NULLIF(trim(COALESCE(p_screenshot_path, '')), '');
  v_expected_prefix TEXT := p_user_id::text || '/';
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

  IF private.is_utr_already_used(v_clean_utr) THEN
    RAISE EXCEPTION 'UTR % has already been submitted', v_clean_utr USING ERRCODE = '23505';
  END IF;

  SELECT * INTO v_reg
  FROM public.registrations
  WHERE id = p_registration_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registration not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_reg.user_id IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'Forbidden: you do not own this registration' USING ERRCODE = '42501';
  END IF;

  IF v_reg.status NOT IN ('PENDING_PAYMENT', 'REJECTED') THEN
    RAISE EXCEPTION 'Registration is already in status % and cannot accept another UTR submission', v_reg.status
      USING ERRCODE = '22023';
  END IF;

  v_clean_shot := COALESCE(v_clean_shot, NULLIF(trim(COALESCE(v_reg.pending_screenshot_path, '')), ''));

  INSERT INTO public.payments (
    registration_id, user_id, utr_number, amount_inr, status, screenshot_path
  ) VALUES (
    v_reg.id, p_user_id, v_clean_utr, v_reg.computed_total_inr, 'PENDING_VERIFICATION', v_clean_shot
  )
  RETURNING * INTO v_payment;

  UPDATE public.registrations
  SET status = 'PENDING_VERIFICATION',
      pending_screenshot_path = NULL
  WHERE id = v_reg.id;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_user_id,
    v_profile.role,
    'PAYMENT_UTR_SUBMITTED',
    'payments',
    v_payment.id::text,
    jsonb_build_object(
      'registration_id', v_reg.id,
      'amount_inr', v_reg.computed_total_inr,
      'utr_last4', right(v_clean_utr, 4),
      'has_screenshot', (v_clean_shot IS NOT NULL)
    )
  );

  RETURN v_payment;
END;
$function$;

CREATE OR REPLACE FUNCTION public.submit_member_utr_tx(
  p_user_id UUID,
  p_member_id UUID,
  p_utr_number TEXT,
  p_screenshot_path TEXT DEFAULT NULL
)
RETURNS public.registration_members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_member public.registration_members%ROWTYPE;
  v_reg public.registrations%ROWTYPE;
  v_clean_utr TEXT := trim(COALESCE(p_utr_number, ''));
  v_clean_shot TEXT := NULLIF(trim(COALESCE(p_screenshot_path, '')), '');
  v_expected_prefix TEXT := p_user_id::text || '/';
BEGIN
  IF p_user_id IS NULL OR p_member_id IS NULL THEN
    RAISE EXCEPTION 'Authentication and member ID are required' USING ERRCODE = '42501';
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

  IF private.is_utr_already_used(v_clean_utr) THEN
    RAISE EXCEPTION 'UTR % has already been submitted', v_clean_utr USING ERRCODE = '23505';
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

  SELECT * INTO v_reg FROM public.registrations WHERE id = v_member.registration_id;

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

REVOKE ALL ON FUNCTION public.submit_utr_tx(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_utr_tx(UUID, UUID, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.submit_member_utr_tx(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_member_utr_tx(UUID, UUID, TEXT, TEXT) TO service_role;
