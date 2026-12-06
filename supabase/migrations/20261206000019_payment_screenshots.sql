-- ============================================================================
-- ROXX BCE TECHNORITI '27 — Migration 019: Payment Screenshots Storage & RPCs
-- 1. Creates private 'payment-screenshots' bucket (2 MB cap, WebP/JPEG/PNG).
-- 2. Adds optional screenshot_path columns to payments, registration_members,
--    and pending_screenshot_path on registrations.
-- 3. Extends submit_utr_tx & submit_member_utr_tx to persist screenshot_path.
-- 4. Adds attach_payment_screenshot_tx RPC so delegates can upload/update
--    payment screenshots later from Edit Registration or Dashboard.
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'payment-screenshots',
  'payment-screenshots',
  false,
  2097152,
  ARRAY['image/webp', 'image/jpeg', 'image/png']
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = 2097152,
    allowed_mime_types = ARRAY['image/webp', 'image/jpeg', 'image/png'];

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS screenshot_path TEXT;

ALTER TABLE public.registration_members
  ADD COLUMN IF NOT EXISTS screenshot_path TEXT;

ALTER TABLE public.registrations
  ADD COLUMN IF NOT EXISTS pending_screenshot_path TEXT;

DROP FUNCTION IF EXISTS public.submit_utr_tx(UUID, UUID, TEXT);
DROP FUNCTION IF EXISTS public.submit_member_utr_tx(UUID, UUID, TEXT);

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
       OR v_clean_shot !~ '^[0-9a-f-]+/(reg|member)/[0-9a-f-]+/[0-9a-zA-Z._-]+\.(webp|jpg|jpeg|png)$' THEN
      RAISE EXCEPTION 'Invalid payment screenshot path' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM public.registration_members WHERE utr_number = v_clean_utr) THEN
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
       OR v_clean_shot !~ '^[0-9a-f-]+/(reg|member)/[0-9a-f-]+/[0-9a-zA-Z._-]+\.(webp|jpg|jpeg|png)$' THEN
      RAISE EXCEPTION 'Invalid payment screenshot path' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM public.payments WHERE utr_number = v_clean_utr) THEN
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

CREATE OR REPLACE FUNCTION public.attach_payment_screenshot_tx(
  p_user_id UUID,
  p_target_type TEXT,
  p_target_id UUID,
  p_screenshot_path TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_reg public.registrations%ROWTYPE;
  v_pay public.payments%ROWTYPE;
  v_member public.registration_members%ROWTYPE;
  v_clean_shot TEXT := NULLIF(trim(COALESCE(p_screenshot_path, '')), '');
  v_expected_prefix TEXT := p_user_id::text || '/';
BEGIN
  IF p_user_id IS NULL OR p_target_id IS NULL THEN
    RAISE EXCEPTION 'Authentication and target ID are required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND OR v_profile.is_active = false THEN
    RAISE EXCEPTION 'Account is inactive or missing profile' USING ERRCODE = '42501';
  END IF;

  IF v_clean_shot IS NULL
     OR left(v_clean_shot, char_length(v_expected_prefix)) <> v_expected_prefix
     OR v_clean_shot LIKE '%..%'
     OR v_clean_shot !~ '^[0-9a-f-]+/(reg|member)/[0-9a-f-]+/[0-9a-zA-Z._-]+\.(webp|jpg|jpeg|png)$' THEN
    RAISE EXCEPTION 'Invalid payment screenshot path' USING ERRCODE = '22023';
  END IF;

  IF p_target_type = 'member' THEN
    SELECT * INTO v_member FROM public.registration_members WHERE id = p_target_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Team membership record not found' USING ERRCODE = 'P0002';
    END IF;
    IF v_member.user_id IS DISTINCT FROM p_user_id THEN
      RAISE EXCEPTION 'Forbidden: you do not own this membership record' USING ERRCODE = '42501';
    END IF;

    UPDATE public.registration_members
    SET screenshot_path = v_clean_shot
    WHERE id = v_member.id
    RETURNING * INTO v_member;

    INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
    VALUES (
      p_user_id,
      v_profile.role,
      'PAYMENT_SCREENSHOT_UPDATED',
      'registration_members',
      v_member.id::text,
      jsonb_build_object('registration_id', v_member.registration_id, 'has_screenshot', true)
    );

    RETURN jsonb_build_object(
      'target_type', 'member',
      'member_id', v_member.id,
      'screenshot_path', v_member.screenshot_path
    );
  ELSIF p_target_type = 'registration' THEN
    SELECT * INTO v_reg FROM public.registrations WHERE id = p_target_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Registration not found' USING ERRCODE = 'P0002';
    END IF;
    IF v_reg.user_id IS DISTINCT FROM p_user_id THEN
      RAISE EXCEPTION 'Forbidden: you do not own this registration' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_pay
    FROM public.payments
    WHERE registration_id = v_reg.id AND user_id = p_user_id
    ORDER BY submitted_at DESC
    LIMIT 1
    FOR UPDATE;

    IF FOUND THEN
      UPDATE public.payments
      SET screenshot_path = v_clean_shot
      WHERE id = v_pay.id
      RETURNING * INTO v_pay;

      INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
      VALUES (
        p_user_id,
        v_profile.role,
        'PAYMENT_SCREENSHOT_UPDATED',
        'payments',
        v_pay.id::text,
        jsonb_build_object('registration_id', v_reg.id, 'pass_code', v_reg.pass_code, 'has_screenshot', true)
      );

      RETURN jsonb_build_object(
        'target_type', 'payment',
        'payment_id', v_pay.id,
        'registration_id', v_reg.id,
        'screenshot_path', v_pay.screenshot_path
      );
    ELSE
      UPDATE public.registrations
      SET pending_screenshot_path = v_clean_shot
      WHERE id = v_reg.id
      RETURNING * INTO v_reg;

      INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
      VALUES (
        p_user_id,
        v_profile.role,
        'PAYMENT_SCREENSHOT_UPDATED',
        'registrations',
        v_reg.id::text,
        jsonb_build_object('registration_id', v_reg.id, 'pass_code', v_reg.pass_code, 'has_screenshot', true)
      );

      RETURN jsonb_build_object(
        'target_type', 'registration',
        'registration_id', v_reg.id,
        'screenshot_path', v_reg.pending_screenshot_path
      );
    END IF;
  ELSE
    RAISE EXCEPTION 'target_type must be registration or member' USING ERRCODE = '22023';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.submit_utr_tx(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_utr_tx(UUID, UUID, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.submit_member_utr_tx(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_member_utr_tx(UUID, UUID, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.attach_payment_screenshot_tx(UUID, TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.attach_payment_screenshot_tx(UUID, TEXT, UUID, TEXT) TO service_role;
