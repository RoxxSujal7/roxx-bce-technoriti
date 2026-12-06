-- ============================================================================
-- ROXX BCE TECHNORITI '27 — Migration 023: Harden Screenshot Attachment & Payment Settings Grants
-- 1. Replaces attach_payment_screenshot_tx so VERIFIED payments/memberships are
--    rejected with ERRCODE 22023, and PENDING_VERIFICATION only allows attaching
--    a screenshot when screenshot_path (or pending_screenshot_path) is NULL.
-- 2. Keeps EXECUTE grants on attach_payment_screenshot_tx restricted to service_role.
-- 3. Restricts public.payment_settings table privileges to SELECT for authenticated.
-- ============================================================================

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

    IF v_member.payment_status = 'VERIFIED' THEN
      RAISE EXCEPTION 'Verified member payment screenshots cannot be modified' USING ERRCODE = '22023';
    END IF;

    IF v_member.payment_status = 'PENDING_VERIFICATION'
       AND NULLIF(trim(COALESCE(v_member.screenshot_path, '')), '') IS NOT NULL THEN
      RAISE EXCEPTION 'Payment screenshot is already attached while verification is pending' USING ERRCODE = '22023';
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

    IF v_reg.status = 'VERIFIED' THEN
      RAISE EXCEPTION 'Verified registration payment screenshots cannot be modified' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_pay
    FROM public.payments
    WHERE registration_id = v_reg.id AND user_id = p_user_id
    ORDER BY submitted_at DESC
    LIMIT 1
    FOR UPDATE;

    IF FOUND THEN
      IF v_pay.status = 'VERIFIED' THEN
        RAISE EXCEPTION 'Verified payment screenshots cannot be modified' USING ERRCODE = '22023';
      END IF;

      IF v_pay.status = 'PENDING_VERIFICATION'
         AND NULLIF(trim(COALESCE(v_pay.screenshot_path, '')), '') IS NOT NULL THEN
        RAISE EXCEPTION 'Payment screenshot is already attached while verification is pending' USING ERRCODE = '22023';
      END IF;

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
      IF v_reg.status = 'PENDING_VERIFICATION'
         AND NULLIF(trim(COALESCE(v_reg.pending_screenshot_path, '')), '') IS NOT NULL THEN
        RAISE EXCEPTION 'Payment screenshot is already attached while verification is pending' USING ERRCODE = '22023';
      END IF;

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

REVOKE ALL ON FUNCTION public.attach_payment_screenshot_tx(UUID, TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.attach_payment_screenshot_tx(UUID, TEXT, UUID, TEXT) TO service_role;

REVOKE ALL ON TABLE public.payment_settings FROM anon, authenticated;
GRANT SELECT ON TABLE public.payment_settings TO authenticated;
