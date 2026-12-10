-- ============================================================================
-- Migration: 20261210000010_harden_submit_accommodation_utr_screenshot.sql
-- Problem:   submit_accommodation_utr_tx (from 20261207000071) stored
--            p_screenshot_path without checking the caller prefix, target folder,
--            path traversal ('..'), or allowed filename/extension regex that
--            submit_utr_tx and submit_member_utr_tx enforce.
-- Fix:       Replace public.submit_accommodation_utr_tx(UUID, TEXT, UUID, TEXT, TEXT)
--            to validate p_target_type ('leader' or 'member') and verify that
--            non-empty p_screenshot_path matches
--            <p_user_id>/(reg|member)/<p_target_id>/<file>.(webp|jpg|jpeg|png)
--            with no '..' traversal. Preserves signature, grants, search_path,
--            and audit logging (adding has_screenshot boolean).
-- Rollback:  Re-run CREATE OR REPLACE FUNCTION public.submit_accommodation_utr_tx
--            from supabase/migrations/20261207000071_per_member_accommodation_modes.sql.
-- ============================================================================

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
  v_expected_prefix TEXT;
BEGIN
  IF p_user_id IS NULL OR p_target_id IS NULL THEN
    RAISE EXCEPTION 'Authentication and target ID are required' USING ERRCODE = '42501';
  END IF;

  IF p_target_type NOT IN ('leader', 'member') THEN
    RAISE EXCEPTION 'Invalid target_type: must be leader or member' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND OR v_profile.is_active = false THEN
    RAISE EXCEPTION 'Account is inactive or missing profile' USING ERRCODE = '42501';
  END IF;

  IF v_clean_utr !~ '^\d{12}$' THEN
    RAISE EXCEPTION 'Invalid UTR format: must be exactly 12 numeric digits' USING ERRCODE = '22023';
  END IF;

  v_expected_prefix :=
    p_user_id::text || '/' || CASE WHEN p_target_type = 'member' THEN 'member' ELSE 'reg' END || '/' || p_target_id::text || '/';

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
      jsonb_build_object(
        'pass_code', v_reg.pass_code,
        'amount_inr', v_reg.leader_accommodation_fee_inr,
        'utr_last4', right(v_clean_utr, 4),
        'has_screenshot', (v_reg.leader_accommodation_screenshot_path IS NOT NULL)
      )
    );

    RETURN jsonb_build_object(
      'target_type', 'leader',
      'registration_id', v_reg.id,
      'pass_code', v_reg.pass_code,
      'fee_inr', v_reg.leader_accommodation_fee_inr,
      'accommodation_payment_status', v_reg.leader_accommodation_payment_status,
      'utr_number', v_reg.leader_accommodation_utr_number
    );
  ELSE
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
      jsonb_build_object(
        'registration_id', v_member.registration_id,
        'pass_code', COALESCE(v_reg.pass_code, ''),
        'amount_inr', v_member.accommodation_fee_inr,
        'utr_last4', right(v_clean_utr, 4),
        'has_screenshot', (v_member.accommodation_screenshot_path IS NOT NULL)
      )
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
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_accommodation_utr_tx(UUID, TEXT, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_accommodation_utr_tx(UUID, TEXT, UUID, TEXT, TEXT) TO service_role;
