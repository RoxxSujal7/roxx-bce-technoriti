-- ============================================================================
-- Migration: 20261213000001_phase05_security_hardening.sql
-- Purpose:   Phase 0.5 security hardening (new migration; older migrations untouched):
--            1. Global UTR ledger (`private.utr_ledger`) with space/case normalization
--               covering all 4 UTR columns, atomic claim/retry (REJECTED same-owner +
--               same-record only), and audited admin UTR release (`admin_release_utr_tx`).
--            2. Consistent 30-minute pending-join hold capacity across join, preview,
--               UTR submission, and verification (`private.is_member_slot_active`).
--            3. Server-side Auth Hooks (`private.hook_before_user_created` for
--               signup_open with admin-create bypass, and `private.hook_custom_access_token`
--               for staff-exempt signin_open with fail-open staff safety).
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 1. UTR normalization helper & pre-flight cross-column duplicate guard
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.normalize_utr(p_utr TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT upper(regexp_replace(coalesce(p_utr, ''), '\s+', '', 'g'));
$$;

REVOKE ALL ON FUNCTION private.normalize_utr(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.normalize_utr(TEXT) TO service_role;

DO $$
DECLARE
  v_dup_count INTEGER := 0;
BEGIN
  SELECT COUNT(*) INTO v_dup_count
  FROM (
    SELECT private.normalize_utr(utr) AS norm_utr
    FROM (
      SELECT p.utr_number AS utr FROM public.payments p WHERE p.utr_number IS NOT NULL
      UNION ALL
      SELECT m.utr_number AS utr FROM public.registration_members m WHERE m.utr_number IS NOT NULL
      UNION ALL
      SELECT r.leader_accommodation_utr_number AS utr FROM public.registrations r WHERE r.leader_accommodation_utr_number IS NOT NULL
      UNION ALL
      SELECT m.accommodation_utr_number AS utr FROM public.registration_members m WHERE m.accommodation_utr_number IS NOT NULL
    ) all_utrs
    WHERE NULLIF(private.normalize_utr(utr), '') IS NOT NULL
    GROUP BY private.normalize_utr(utr)
    HAVING COUNT(*) > 1
  ) dups;

  IF v_dup_count > 0 THEN
    RAISE EXCEPTION 'Cannot backfill private.utr_ledger: % duplicate normalized UTR(s) exist across payment columns. Inspect duplicates before applying this migration.',
      v_dup_count USING ERRCODE = '23505';
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Global UTR ledger + payments retry index + ledger helpers
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS private.utr_ledger (
  utr_number TEXT PRIMARY KEY,
  owner_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  source_kind TEXT NOT NULL CHECK (source_kind IN ('team_payment', 'member_payment', 'leader_accom', 'member_accom')),
  source_id UUID NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING_VERIFICATION', 'VERIFIED', 'REJECTED', 'REFUND_REVIEW', 'REFUNDED')),
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT utr_ledger_format_chk CHECK (utr_number ~ '^\d{12}$')
);

DO $$
DECLARE
  r RECORD;
BEGIN
  -- Ensure registration_members.payment_status permits REFUND_REVIEW and terminal REFUNDED (neither holds a team seat)
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
    WHERE c.conrelid = 'public.registration_members'::regclass
      AND c.contype = 'c'
      AND a.attname = 'payment_status'
  LOOP
    EXECUTE format('ALTER TABLE public.registration_members DROP CONSTRAINT %I', r.conname);
  END LOOP;

  ALTER TABLE public.registration_members
    ADD CONSTRAINT registration_members_payment_status_check
    CHECK (payment_status IN ('PENDING_PAYMENT', 'PENDING_VERIFICATION', 'VERIFIED', 'REJECTED', 'REFUND_REVIEW', 'REFUNDED'));
END $$;

CREATE INDEX IF NOT EXISTS idx_utr_ledger_source
  ON private.utr_ledger (source_kind, source_id);

CREATE INDEX IF NOT EXISTS idx_utr_ledger_owner
  ON private.utr_ledger (owner_user_id);

ALTER TABLE private.utr_ledger ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE private.utr_ledger FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE private.utr_ledger TO service_role;

-- Replace global unique constraint on public.payments.utr_number with active-only
-- partial unique index so a rejected payment record can accept a same-owner retry
-- with the same UTR while keeping the rejected row for audit and enforcing global
-- cross-column/cross-owner uniqueness in private.utr_ledger.
ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS uq_payments_utr_number;
CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_utr_number_active
  ON public.payments (utr_number)
  WHERE status <> 'REJECTED';

-- Normalize existing values if any stray whitespace exists, then backfill ledger
INSERT INTO private.utr_ledger (utr_number, owner_user_id, source_kind, source_id, status, claimed_at, updated_at)
SELECT
  private.normalize_utr(p.utr_number),
  COALESCE(r.user_id, p.user_id),
  'team_payment',
  p.registration_id,
  p.status,
  COALESCE(p.submitted_at, NOW()),
  COALESCE(p.verified_at, p.submitted_at, NOW())
FROM public.payments p
JOIN public.registrations r ON r.id = p.registration_id
WHERE private.normalize_utr(p.utr_number) ~ '^\d{12}$'
ON CONFLICT (utr_number) DO NOTHING;

INSERT INTO private.utr_ledger (utr_number, owner_user_id, source_kind, source_id, status, claimed_at, updated_at)
SELECT
  private.normalize_utr(m.utr_number),
  m.user_id,
  'member_payment',
  m.id,
  CASE
    WHEN m.payment_status IN ('PENDING_VERIFICATION', 'VERIFIED', 'REJECTED') THEN m.payment_status
    ELSE 'PENDING_VERIFICATION'
  END,
  COALESCE(m.submitted_at, m.joined_at, NOW()),
  COALESCE(m.verified_at, m.submitted_at, NOW())
FROM public.registration_members m
WHERE private.normalize_utr(m.utr_number) ~ '^\d{12}$'
ON CONFLICT (utr_number) DO NOTHING;

INSERT INTO private.utr_ledger (utr_number, owner_user_id, source_kind, source_id, status, claimed_at, updated_at)
SELECT
  private.normalize_utr(r.leader_accommodation_utr_number),
  r.user_id,
  'leader_accom',
  r.id,
  CASE r.leader_accommodation_payment_status
    WHEN 'verified' THEN 'VERIFIED'
    WHEN 'rejected' THEN 'REJECTED'
    ELSE 'PENDING_VERIFICATION'
  END,
  COALESCE(r.leader_accommodation_submitted_at, r.updated_at, NOW()),
  COALESCE(r.leader_accommodation_verified_at, r.leader_accommodation_submitted_at, NOW())
FROM public.registrations r
WHERE private.normalize_utr(r.leader_accommodation_utr_number) ~ '^\d{12}$'
ON CONFLICT (utr_number) DO NOTHING;

INSERT INTO private.utr_ledger (utr_number, owner_user_id, source_kind, source_id, status, claimed_at, updated_at)
SELECT
  private.normalize_utr(m.accommodation_utr_number),
  m.user_id,
  'member_accom',
  m.id,
  CASE m.accommodation_payment_status
    WHEN 'verified' THEN 'VERIFIED'
    WHEN 'rejected' THEN 'REJECTED'
    ELSE 'PENDING_VERIFICATION'
  END,
  COALESCE(m.accommodation_submitted_at, m.joined_at, NOW()),
  COALESCE(m.accommodation_verified_at, m.accommodation_submitted_at, NOW())
FROM public.registration_members m
WHERE private.normalize_utr(m.accommodation_utr_number) ~ '^\d{12}$'
ON CONFLICT (utr_number) DO NOTHING;

CREATE OR REPLACE FUNCTION private.is_utr_already_used(p_utr TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM private.utr_ledger l
    WHERE l.utr_number = private.normalize_utr(p_utr)
  );
$$;

REVOKE ALL ON FUNCTION private.is_utr_already_used(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.is_utr_already_used(TEXT) TO service_role;

DROP FUNCTION IF EXISTS private.claim_utr_for_owner(TEXT, UUID, TEXT, UUID);

CREATE OR REPLACE FUNCTION private.claim_utr_for_owner(
  p_utr_number TEXT,
  p_owner_user_id UUID,
  p_source_kind TEXT,
  p_source_id UUID,
  p_initial_status TEXT DEFAULT 'PENDING_VERIFICATION'
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  v_norm TEXT := private.normalize_utr(p_utr_number);
  v_existing private.utr_ledger%ROWTYPE;
  v_target_status TEXT := CASE
    WHEN p_initial_status = 'REFUND_REVIEW' THEN 'REFUND_REVIEW'
    ELSE 'PENDING_VERIFICATION'
  END;
BEGIN
  IF v_norm !~ '^\d{12}$' THEN
    RAISE EXCEPTION 'Invalid UTR format: must be exactly 12 numeric digits' USING ERRCODE = '22023';
  END IF;

  INSERT INTO private.utr_ledger (
    utr_number, owner_user_id, source_kind, source_id, status, claimed_at, updated_at
  ) VALUES (
    v_norm, p_owner_user_id, p_source_kind, p_source_id, v_target_status, NOW(), NOW()
  )
  ON CONFLICT (utr_number) DO NOTHING;

  IF FOUND THEN
    RETURN v_norm;
  END IF;

  SELECT * INTO v_existing
  FROM private.utr_ledger
  WHERE utr_number = v_norm
  FOR UPDATE;

  IF FOUND
     AND v_existing.status = 'REJECTED'
     AND v_existing.owner_user_id = p_owner_user_id
     AND v_existing.source_kind = p_source_kind
     AND v_existing.source_id = p_source_id THEN
    UPDATE private.utr_ledger
    SET status = v_target_status,
        updated_at = NOW()
    WHERE utr_number = v_norm;
    RETURN v_norm;
  END IF;

  RAISE EXCEPTION 'UTR % has already been submitted', v_norm USING ERRCODE = '23505';
END;
$$;

REVOKE ALL ON FUNCTION private.claim_utr_for_owner(TEXT, UUID, TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.claim_utr_for_owner(TEXT, UUID, TEXT, UUID, TEXT) TO service_role;

CREATE OR REPLACE FUNCTION private.update_utr_ledger_status(
  p_utr_number TEXT,
  p_status TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  v_norm TEXT := private.normalize_utr(p_utr_number);
BEGIN
  IF v_norm = '' OR p_status NOT IN ('PENDING_VERIFICATION', 'VERIFIED', 'REJECTED', 'REFUND_REVIEW', 'REFUNDED') THEN
    RETURN;
  END IF;

  UPDATE private.utr_ledger
  SET status = p_status,
      updated_at = NOW()
  WHERE utr_number = v_norm;
END;
$$;

REVOKE ALL ON FUNCTION private.update_utr_ledger_status(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.update_utr_ledger_status(TEXT, TEXT) TO service_role;

-- ----------------------------------------------------------------------------
-- 3. Consistent 30-minute member seat hold helper
-- ----------------------------------------------------------------------------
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
      AND p_joined_at > (NOW() - INTERVAL '30 minutes')
    );
$$;

REVOKE ALL ON FUNCTION private.is_member_slot_active(TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.is_member_slot_active(TEXT, TEXT, TIMESTAMPTZ) TO service_role;

-- ----------------------------------------------------------------------------
-- 4. Update UTR submission & verification RPCs with ledger + slot consistency
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_utr_tx(
  p_user_id UUID,
  p_registration_id UUID,
  p_utr_number TEXT,
  p_screenshot_path TEXT DEFAULT NULL
)
RETURNS public.payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_reg public.registrations%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_clean_utr TEXT := private.normalize_utr(p_utr_number);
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

  -- Atomic global claim (only allows retry if REJECTED by same owner on same registration)
  v_clean_utr := private.claim_utr_for_owner(v_clean_utr, p_user_id, 'team_payment', v_reg.id);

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

REVOKE ALL ON FUNCTION public.submit_utr_tx(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_utr_tx(UUID, UUID, TEXT, TEXT) TO service_role;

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

  -- Check remaining team capacity consistently (VERIFIED + submitted PENDING_VERIFICATION + active <30m holds)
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
          WHEN v_member.payment_status = 'PENDING_PAYMENT' AND v_member.joined_at <= (NOW() - INTERVAL '30 minutes') THEN
            'Your 30-minute hold expired and team ' || v_reg.pass_code || ' is now full. Recorded for admin refund review; no team seat was assigned.'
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
SET search_path = public, private, pg_temp
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_reg public.registrations%ROWTYPE;
  v_member public.registration_members%ROWTYPE;
  v_clean_utr TEXT := private.normalize_utr(p_utr_number);
  v_clean_shot TEXT := NULLIF(trim(COALESCE(p_screenshot_path, '')), '');
  v_expected_prefix TEXT :=
    p_user_id::text || '/' || CASE WHEN p_target_type = 'member' THEN 'member' ELSE 'reg' END || '/' || p_target_id::text || '/';
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND OR v_profile.is_active = false THEN
    RAISE EXCEPTION 'Account is inactive or missing profile' USING ERRCODE = '42501';
  END IF;

  IF p_target_type NOT IN ('leader', 'member') OR p_target_id IS NULL THEN
    RAISE EXCEPTION 'Invalid target_type or target_id' USING ERRCODE = '22023';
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

    v_clean_utr := private.claim_utr_for_owner(v_clean_utr, p_user_id, 'leader_accom', v_reg.id);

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
    IF v_member.payment_status IN ('REFUND_REVIEW', 'REFUNDED') THEN
      RAISE EXCEPTION 'Team join pass is in % status and cannot submit stay/mess payment.',
        v_member.payment_status USING ERRCODE = '22023';
    END IF;
    IF v_member.accommodation_fee_inr <= 0 OR v_member.accommodation_payment_status = 'not_required' THEN
      RAISE EXCEPTION 'No accommodation payment is required for this membership' USING ERRCODE = '22023';
    END IF;
    IF v_member.accommodation_payment_status NOT IN ('pending', 'rejected') THEN
      RAISE EXCEPTION 'Accommodation payment is already % and cannot accept another UTR',
        v_member.accommodation_payment_status USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_reg FROM public.registrations WHERE id = v_member.registration_id;

    v_clean_utr := private.claim_utr_for_owner(v_clean_utr, p_user_id, 'member_accom', v_member.id);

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
SET search_path = public, private, pg_temp
AS $$
DECLARE
  v_admin public.profiles%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_reg public.registrations%ROWTYPE;
  v_reason TEXT := NULLIF(trim(COALESCE(p_rejection_reason, '')), '');
  v_next_status TEXT := p_decision;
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

  PERFORM private.update_utr_ledger_status(v_payment.utr_number, p_decision);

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
SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
DECLARE
  v_admin public.profiles%ROWTYPE;
  v_member public.registration_members%ROWTYPE;
  v_reg public.registrations%ROWTYPE;
  v_reason TEXT := NULLIF(trim(COALESCE(p_rejection_reason, '')), '');
  v_next_status TEXT := p_decision;
  v_first_pass_unlocked BOOLEAN := false;
  v_verified_count INTEGER := 0;
  v_occupied_count INTEGER := 0;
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

  IF p_decision = 'VERIFIED' AND v_member.payment_status <> 'PENDING_VERIFICATION' THEN
    RAISE EXCEPTION 'Team join payment cannot be verified from status %', v_member.payment_status
      USING ERRCODE = '22023';
  END IF;

  IF p_decision = 'REJECTED' AND v_member.payment_status NOT IN ('PENDING_VERIFICATION', 'REFUND_REVIEW') THEN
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

    SELECT COUNT(*)::INTEGER INTO v_occupied_count
    FROM public.registration_members m
    WHERE m.registration_id = v_reg.id
      AND m.id <> v_member.id
      AND (
        m.payment_status = 'VERIFIED'
        OR (m.payment_status = 'PENDING_VERIFICATION' AND NULLIF(private.normalize_utr(m.utr_number), '') IS NOT NULL)
      );

    IF (1 + v_occupied_count) >= v_reg.team_size THEN
      RAISE EXCEPTION 'Team % capacity (% slots) is already occupied by verified or submitted members.',
        v_reg.pass_code, v_reg.team_size
        USING ERRCODE = '22023';
    END IF;

    IF p_confirmed_amount_inr IS NULL OR p_confirmed_amount_inr <> v_member.fee_inr THEN
      RAISE EXCEPTION 'Confirmed bank amount (%) does not match expected amount (%)',
        COALESCE(p_confirmed_amount_inr::text, 'NULL'), v_member.fee_inr
        USING ERRCODE = '22023';
    END IF;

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

  IF v_member.payment_status = 'REFUND_REVIEW' AND p_decision = 'REJECTED' THEN
    v_next_status := 'REFUNDED';
  END IF;

  UPDATE public.registration_members
  SET payment_status = v_next_status,
      rejection_reason = v_reason,
      verified_by = p_admin_id,
      verified_at = NOW()
  WHERE id = v_member.id
  RETURNING * INTO v_member;

  PERFORM private.update_utr_ledger_status(v_member.utr_number, v_next_status);

  IF v_next_status = 'VERIFIED' THEN
    v_first_pass_unlocked := private.mark_profile_first_pass_verified(v_member.user_id);
  END IF;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_admin_id,
    v_admin.role,
    CASE
      WHEN v_next_status = 'VERIFIED' THEN 'MEMBER_PAYMENT_VERIFIED'
      WHEN v_next_status = 'REFUNDED' THEN 'MEMBER_PAYMENT_REFUNDED'
      ELSE 'MEMBER_PAYMENT_REJECTED'
    END,
    'registration_members',
    v_member.id::text,
    jsonb_build_object(
      'registration_id', v_member.registration_id,
      'pass_code', COALESCE(v_reg.pass_code, ''),
      'amount_inr', v_member.fee_inr,
      'decision', p_decision,
      'final_status', v_next_status,
      'rejection_reason', v_reason,
      'first_pass_unlocked', v_first_pass_unlocked
    )
  );

  RETURN v_member;
END;
$function$;

REVOKE ALL ON FUNCTION public.verify_member_payment_tx(UUID, UUID, TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_member_payment_tx(UUID, UUID, TEXT, TEXT, INTEGER) TO service_role;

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
SET search_path = public, private, pg_temp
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

    PERFORM private.update_utr_ledger_status(v_reg.leader_accommodation_utr_number, p_decision);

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

    PERFORM private.update_utr_ledger_status(v_member.accommodation_utr_number, p_decision);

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

REVOKE ALL ON FUNCTION public.verify_accommodation_payment_tx(UUID, TEXT, UUID, TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_accommodation_payment_tx(UUID, TEXT, UUID, TEXT, TEXT, INTEGER) TO service_role;

-- ----------------------------------------------------------------------------
-- 5. Audited admin UTR release RPC (unverified / rejected UTRs only)
-- ----------------------------------------------------------------------------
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

      UPDATE public.registration_members
      SET utr_number = NULL,
          payment_status = 'PENDING_PAYMENT',
          rejection_reason = v_audit_note,
          submitted_at = NULL,
          verified_by = NULL,
          verified_at = NULL,
          joined_at = LEAST(joined_at, NOW() - INTERVAL '31 minutes')
      WHERE id = v_target_member.id
        AND private.normalize_utr(utr_number) = v_norm
        AND payment_status NOT IN ('VERIFIED', 'REFUNDED');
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

-- ----------------------------------------------------------------------------
-- 6. Consistent active-slot counting in preview_registration_by_code &
--    join_registration_by_code_tx (preserving tshirt_size guard!)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.preview_registration_by_code(
  p_user_id UUID,
  p_pass_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_pricing public.pricing_settings%ROWTYPE;
  v_has_paid BOOLEAN := false;
  v_default_fee INTEGER := 250;
  v_clean TEXT;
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
  IF v_clean !~ '^TR27-[0-9A-F]{10}$' THEN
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
      'occupied_slots', 1 + member_counts.active_count,
      'remaining_slots', GREATEST(
        0,
        COALESCE(r.team_size, 1) - (1 + member_counts.active_count)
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
        AND COALESCE(r.team_size, 1) > (1 + member_counts.active_count)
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
      SELECT count(*)::integer AS active_count
      FROM public.registration_members m
      WHERE m.registration_id = r.id
        AND private.is_member_slot_active(m.payment_status, m.utr_number, m.joined_at)
    ) AS member_counts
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
    WHERE r.pass_code = v_clean
    LIMIT 1
  ) sub;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.preview_registration_by_code(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.preview_registration_by_code(UUID, TEXT) TO service_role;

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

  -- Consistent capacity count: VERIFIED + submitted PENDING_VERIFICATION + active (<30m) holds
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

-- ----------------------------------------------------------------------------
-- 7. Supabase Postgres Auth Hooks: signup_open & staff-exempt signin_open
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.hook_before_user_created(event JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  v_user JSONB := COALESCE(event->'user', '{}'::jsonb);
  v_app_meta JSONB := COALESCE(v_user->'app_metadata', v_user->'raw_app_meta_data', '{}'::jsonb);
  v_meta_role TEXT := lower(trim(COALESCE(v_app_meta->>'role', '')));
  v_signup_open BOOLEAN := true;
BEGIN
  -- Admin-created users or explicit staff provisioning bypass participant signup lock
  IF lower(trim(COALESCE(v_app_meta->>'bypass_signup_gate', ''))) = 'true'
     OR v_meta_role IN ('super_admin', 'admin', 'coordinator', 'gate_staff') THEN
    RETURN '{}'::jsonb;
  END IF;

  BEGIN
    SELECT COALESCE(ps.signup_open, true)
    INTO v_signup_open
    FROM public.pricing_settings ps
    WHERE ps.id = 'default';
  EXCEPTION WHEN OTHERS THEN
    v_signup_open := true;
  END;

  IF COALESCE(v_signup_open, true) = false THEN
    RETURN jsonb_build_object(
      'error',
      jsonb_build_object(
        'http_code', 403,
        'message', 'New account sign-ups are currently closed.'
      )
    );
  END IF;

  RETURN '{}'::jsonb;
END;
$$;

CREATE OR REPLACE FUNCTION private.hook_custom_access_token(event JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  v_claims JSONB := COALESCE(event->'claims', '{}'::jsonb);
  v_user_id UUID := NULL;
  v_role TEXT := NULL;
  v_meta_role TEXT := lower(trim(COALESCE(v_claims->'app_metadata'->>'role', '')));
  v_signin_open BOOLEAN := true;
BEGIN
  -- Fail-open for staff: never lock out staff roles even before/without profile lookup
  IF v_meta_role IN ('super_admin', 'admin', 'coordinator', 'gate_staff') THEN
    RETURN jsonb_build_object('claims', v_claims);
  END IF;

  BEGIN
    v_user_id := NULLIF(trim(COALESCE(event->>'user_id', '')), '')::uuid;
  EXCEPTION WHEN OTHERS THEN
    v_user_id := NULL;
  END;

  IF v_user_id IS NOT NULL THEN
    BEGIN
      SELECT lower(trim(COALESCE(p.role, '')))
      INTO v_role
      FROM public.profiles p
      WHERE p.id = v_user_id;
    EXCEPTION WHEN OTHERS THEN
      -- Fail open on profile lookup errors so staff can never be locked out
      RETURN jsonb_build_object('claims', v_claims);
    END;
  END IF;

  IF NOT FOUND OR v_role IS NULL OR v_role = '' THEN
    -- Fail open when profile row does not exist yet or lookup returned nothing
    RETURN jsonb_build_object('claims', v_claims);
  END IF;

  IF v_role IN ('super_admin', 'admin', 'coordinator', 'gate_staff') THEN
    RETURN jsonb_build_object('claims', v_claims);
  END IF;

  BEGIN
    SELECT COALESCE(ps.signin_open, true)
    INTO v_signin_open
    FROM public.pricing_settings ps
    WHERE ps.id = 'default';
  EXCEPTION WHEN OTHERS THEN
    v_signin_open := true;
  END;

  IF COALESCE(v_signin_open, true) = false THEN
    RETURN jsonb_build_object(
      'error',
      jsonb_build_object(
        'http_code', 403,
        'message', 'Participant sign-in is currently paused. Staff members can sign in via Admin Login.'
      )
    );
  END IF;

  RETURN jsonb_build_object('claims', v_claims);
END;
$$;

REVOKE ALL ON FUNCTION private.hook_before_user_created(JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.hook_before_user_created(JSONB) TO service_role;

REVOKE ALL ON FUNCTION private.hook_custom_access_token(JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.hook_custom_access_token(JSONB) TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_auth_admin') THEN
    EXECUTE 'GRANT USAGE ON SCHEMA private TO supabase_auth_admin';
    EXECUTE 'GRANT USAGE ON SCHEMA public TO supabase_auth_admin';
    EXECUTE 'GRANT SELECT ON TABLE public.profiles TO supabase_auth_admin';
    EXECUTE 'GRANT SELECT ON TABLE public.pricing_settings TO supabase_auth_admin';
    EXECUTE 'GRANT EXECUTE ON FUNCTION private.hook_before_user_created(JSONB) TO supabase_auth_admin';
    EXECUTE 'GRANT EXECUTE ON FUNCTION private.hook_custom_access_token(JSONB) TO supabase_auth_admin';
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 8. Separate coordinator MFA policy (keeps existing super_admin/admin MFA
--    untouched while preventing immediate coordinator lockout when
--    enforce_privileged_mfa is already true)
-- ----------------------------------------------------------------------------
ALTER TABLE private.security_settings
  ADD COLUMN IF NOT EXISTS enforce_coordinator_mfa BOOLEAN NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.get_mfa_policies()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = private, pg_temp
AS $$
  SELECT jsonb_build_object(
    'enforce_privileged_mfa',
      COALESCE((SELECT s.enforce_privileged_mfa FROM private.security_settings s WHERE s.id = 1), true),
    'enforce_coordinator_mfa',
      COALESCE((SELECT s.enforce_coordinator_mfa FROM private.security_settings s WHERE s.id = 1), false)
  );
$$;

REVOKE ALL ON FUNCTION public.get_mfa_policies() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_mfa_policies() TO service_role;

CREATE OR REPLACE FUNCTION private.enable_coordinator_mfa_policy(p_actor_id UUID DEFAULT NULL)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, private, pg_temp
AS $$
DECLARE
  v_unenrolled_coordinators INTEGER := 0;
  v_actor_role TEXT := 'system_cutover';
BEGIN
  SELECT COUNT(*)::INTEGER
  INTO v_unenrolled_coordinators
  FROM public.profiles p
  WHERE p.role = 'coordinator'
    AND p.is_active = true
    AND NOT EXISTS (
      SELECT 1
      FROM auth.mfa_factors f
      WHERE f.user_id = p.id
        AND f.status = 'verified'
        AND f.factor_type::text IN ('totp', 'webauthn', 'phone')
    );

  IF v_unenrolled_coordinators > 0 THEN
    RAISE EXCEPTION 'Cannot enable strict coordinator MFA: % active coordinator account(s) still have no verified MFA factor.',
      v_unenrolled_coordinators USING ERRCODE = '22023';
  END IF;

  IF p_actor_id IS NOT NULL THEN
    SELECT role INTO v_actor_role
    FROM public.profiles
    WHERE id = p_actor_id AND is_active = true AND role = 'super_admin';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Invalid p_actor_id: coordinator MFA cutover actor must be an active super_admin or NULL.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  INSERT INTO private.security_settings (id, enforce_privileged_mfa, enforce_coordinator_mfa, updated_at, updated_by)
  VALUES (1, COALESCE((SELECT s.enforce_privileged_mfa FROM private.security_settings s WHERE s.id = 1), true), true, NOW(), p_actor_id)
  ON CONFLICT (id) DO UPDATE
    SET enforce_coordinator_mfa = true,
        updated_at = NOW(),
        updated_by = EXCLUDED.updated_by;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_actor_id,
    v_actor_role,
    'COORDINATOR_MFA_POLICY_ENABLED',
    'private.security_settings',
    '1',
    jsonb_build_object('enforce_coordinator_mfa', true)
  );

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION private.enable_coordinator_mfa_policy(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.enable_coordinator_mfa_policy(UUID) TO service_role;

-- ----------------------------------------------------------------------------
-- 9. Protect REFUND_REVIEW / PENDING_VERIFICATION / REFUNDED member records from
--    leader deletion or post-hold stay/screenshot mutations
-- ----------------------------------------------------------------------------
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

REVOKE ALL ON FUNCTION public.remove_team_member_tx(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.remove_team_member_tx(UUID, UUID, UUID) TO service_role;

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
  v_expected_prefix TEXT;
BEGIN
  IF p_user_id IS NULL OR p_target_id IS NULL THEN
    RAISE EXCEPTION 'Authentication and target ID are required' USING ERRCODE = '42501';
  END IF;

  IF p_target_type NOT IN ('registration', 'member') THEN
    RAISE EXCEPTION 'target_type must be registration or member' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND OR v_profile.is_active = false THEN
    RAISE EXCEPTION 'Account is inactive or missing profile' USING ERRCODE = '42501';
  END IF;

  v_expected_prefix := p_user_id::text || '/' || CASE WHEN p_target_type = 'member' THEN 'member' ELSE 'reg' END || '/' || p_target_id::text || '/';

  IF v_clean_shot IS NULL
     OR left(v_clean_shot, char_length(v_expected_prefix)) <> v_expected_prefix
     OR v_clean_shot LIKE '%..%'
     OR v_clean_shot !~ '^[0-9a-fA-F-]+/(reg|member)/[0-9a-fA-F-]+/[0-9a-zA-Z._-]+\.(webp|jpg|jpeg|png)$' THEN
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

    IF v_member.payment_status IN ('VERIFIED', 'REFUND_REVIEW', 'REFUNDED') THEN
      RAISE EXCEPTION 'Member payment screenshots cannot be modified in status %', v_member.payment_status USING ERRCODE = '22023';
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
  ELSE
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
    WHERE registration_id = v_reg.id
      AND user_id = p_user_id
      AND status IN ('PENDING_VERIFICATION', 'VERIFIED')
    ORDER BY submitted_at DESC, id DESC
    LIMIT 1
    FOR UPDATE;

    IF FOUND THEN
      IF v_pay.status = 'VERIFIED' THEN
        RAISE EXCEPTION 'Verified payment screenshots cannot be modified' USING ERRCODE = '22023';
      END IF;

      IF NULLIF(trim(COALESCE(v_pay.screenshot_path, '')), '') IS NOT NULL THEN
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
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.attach_payment_screenshot_tx(UUID, TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.attach_payment_screenshot_tx(UUID, TEXT, UUID, TEXT) TO service_role;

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
  v_leader_locked BOOLEAN := false;
  v_new_accom_status TEXT := 'not_required';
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

  -- Leader stay/mess update branch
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
    IF v_reg.leader_accommodation_payment_status IN ('submitted', 'verified') THEN
      RAISE EXCEPTION 'Your stay/mess selection is locked because your accommodation payment is %.',
        v_reg.leader_accommodation_payment_status USING ERRCODE = '22023';
    END IF;

    v_leader_locked := v_reg.status NOT IN ('PENDING_PAYMENT', 'REJECTED');
    IF v_reg.accommodation_payment_mode = 'team' AND v_leader_locked THEN
      RAISE EXCEPTION 'Team stay/mess choices are locked once the leader payment is %.',
        v_reg.status USING ERRCODE = '22023';
    END IF;

    IF v_leader_locked THEN
      IF v_reg.accommodation_payment_mode <> 'individual' OR v_reg.leader_accommodation_payment_status NOT IN ('pending', 'rejected') THEN
        RAISE EXCEPTION 'Stay selection is locked after payment submission.' USING ERRCODE = '22023';
      END IF;
      v_new_accom_status := CASE WHEN v_accom_fee > 0 THEN 'pending' ELSE 'not_required' END;
      UPDATE public.registrations
      SET accommodation_id = v_accom.id,
          accommodation_days = v_accom_days,
          leader_wants_mess = v_wants_mess,
          leader_wants_stay = v_wants_stay,
          leader_accommodation_fee_inr = v_accom_fee,
          leader_accommodation_payment_status = v_new_accom_status,
          updated_at = NOW()
      WHERE id = v_reg.id
      RETURNING * INTO v_reg;
    ELSIF v_reg.leader_accommodation_payment_status IN ('pending', 'rejected') AND v_reg.accommodation_payment_mode = 'individual' THEN
      v_new_accom_status := CASE WHEN v_accom_fee > 0 THEN 'pending' ELSE 'not_required' END;
      v_total_fee := v_reg.team_entry_fee_snapshot_inr + v_reg.primary_fee_snapshot_inr + v_reg.additional_fee_snapshot_inr;
      UPDATE public.registrations
      SET accommodation_id = v_accom.id,
          accommodation_days = v_accom_days,
          leader_wants_mess = v_wants_mess,
          leader_wants_stay = v_wants_stay,
          leader_accommodation_fee_inr = v_accom_fee,
          leader_accommodation_payment_status = v_new_accom_status,
          accommodation_fee_snapshot_inr = 0,
          computed_total_inr = v_total_fee,
          updated_at = NOW()
      WHERE id = v_reg.id
      RETURNING * INTO v_reg;
    ELSE
      v_new_accom_status := 'not_required';
      v_total_fee := v_reg.team_entry_fee_snapshot_inr + v_reg.primary_fee_snapshot_inr + v_reg.additional_fee_snapshot_inr + v_accom_fee;
      UPDATE public.registrations
      SET accommodation_id = v_accom.id,
          accommodation_days = v_accom_days,
          leader_wants_mess = v_wants_mess,
          leader_wants_stay = v_wants_stay,
          leader_accommodation_fee_inr = v_accom_fee,
          leader_accommodation_payment_status = v_new_accom_status,
          accommodation_fee_snapshot_inr = v_accom_fee,
          computed_total_inr = v_total_fee,
          updated_at = NOW()
      WHERE id = v_reg.id
      RETURNING * INTO v_reg;

      IF v_reg.accommodation_payment_mode = 'team' THEN
        PERFORM private.recompute_team_accommodation_totals(v_reg.id);
        SELECT * INTO v_reg FROM public.registrations WHERE id = v_reg.id;
      END IF;
    END IF;

    RETURN jsonb_build_object(
      'target_type', 'leader',
      'registration_id', v_reg.id,
      'accommodation_id', v_reg.accommodation_id,
      'accommodation_days', v_reg.accommodation_days,
      'wants_mess', v_wants_mess,
      'wants_stay', v_wants_stay,
      'accommodation_fee_inr', v_accom_fee,
      'accommodation_payment_status', v_reg.leader_accommodation_payment_status,
      'computed_total_inr', v_reg.computed_total_inr
    );
  END IF;

  -- Member stay/mess update branch
  SELECT * INTO v_member FROM public.registration_members WHERE id = p_member_id FOR UPDATE;
  IF NOT FOUND OR (p_registration_id IS NOT NULL AND v_member.registration_id IS DISTINCT FROM p_registration_id) THEN
    RAISE EXCEPTION 'Team membership record not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_member.user_id IS DISTINCT FROM v_actor_id THEN
    RAISE EXCEPTION 'Forbidden: you do not own this membership record' USING ERRCODE = '42501';
  END IF;
  IF v_member.payment_status IN ('REFUND_REVIEW', 'REFUNDED') THEN
    RAISE EXCEPTION 'Team join pass is in % status and stay options cannot be modified.',
      v_member.payment_status USING ERRCODE = '22023';
  END IF;
  IF v_member.accommodation_payment_status IN ('submitted', 'verified') THEN
    RAISE EXCEPTION 'Your stay/mess selection is locked because your accommodation payment is %.',
      v_member.accommodation_payment_status USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_reg FROM public.registrations WHERE id = v_member.registration_id FOR UPDATE;
  v_leader_locked := v_reg.status IN ('PENDING_VERIFICATION', 'VERIFIED');

  IF v_reg.accommodation_payment_mode = 'team' AND v_member.accommodation_payment_status IN ('not_required', 'pending', 'rejected') AND COALESCE(v_member.accommodation_fee_snapshot_inr, 0) = 0 THEN
    IF v_leader_locked AND (v_member.wants_mess OR v_member.wants_stay) AND v_member.accommodation_payment_status = 'not_required' THEN
      RAISE EXCEPTION 'Team stay/mess choices are locked after leader payment submission.' USING ERRCODE = '22023';
    END IF;
    v_new_accom_status := CASE
      WHEN v_leader_locked THEN (CASE WHEN v_accom_fee > 0 THEN 'pending' ELSE 'not_required' END)
      ELSE 'not_required'
    END;

    UPDATE public.registration_members
    SET accommodation_id = v_accom.id,
        accommodation_days = v_accom_days,
        wants_mess = v_wants_mess,
        wants_stay = v_wants_stay,
        accommodation_fee_inr = v_accom_fee,
        accommodation_payment_status = v_new_accom_status
    WHERE id = v_member.id
    RETURNING * INTO v_member;

    IF NOT v_leader_locked THEN
      PERFORM private.recompute_team_accommodation_totals(v_reg.id);
    END IF;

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
        'accommodation_payment_status', v_member.accommodation_payment_status
      )
    );

    RETURN jsonb_build_object(
      'target_type', 'member',
      'member_id', v_member.id,
      'registration_id', v_member.registration_id,
      'pass_code', v_reg.pass_code,
      'accommodation_id', v_member.accommodation_id,
      'accommodation_days', v_member.accommodation_days,
      'wants_mess', v_member.wants_mess,
      'wants_stay', v_member.wants_stay,
      'accommodation_fee_inr', v_member.accommodation_fee_inr,
      'accommodation_payment_status', v_member.accommodation_payment_status,
      'fee_inr', v_member.fee_inr,
      'payment_status', v_member.payment_status
    );
  END IF;

  IF v_member.accommodation_payment_status IN ('pending', 'rejected') THEN
    v_new_accom_status := CASE WHEN v_accom_fee > 0 THEN 'pending' ELSE 'not_required' END;
    UPDATE public.registration_members
    SET accommodation_id = v_accom.id,
        accommodation_days = v_accom_days,
        wants_mess = v_wants_mess,
        wants_stay = v_wants_stay,
        accommodation_fee_inr = v_accom_fee,
        accommodation_payment_status = v_new_accom_status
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
        'accommodation_payment_status', v_member.accommodation_payment_status
      )
    );

    RETURN jsonb_build_object(
      'target_type', 'member',
      'member_id', v_member.id,
      'registration_id', v_member.registration_id,
      'pass_code', v_reg.pass_code,
      'accommodation_id', v_member.accommodation_id,
      'accommodation_days', v_member.accommodation_days,
      'wants_mess', v_member.wants_mess,
      'wants_stay', v_member.wants_stay,
      'accommodation_fee_inr', v_member.accommodation_fee_inr,
      'accommodation_payment_status', v_member.accommodation_payment_status,
      'fee_inr', v_member.fee_inr,
      'payment_status', v_member.payment_status
    );
  END IF;

  IF v_member.payment_status NOT IN ('PENDING_PAYMENT', 'REJECTED') THEN
    RAISE EXCEPTION 'Stay options can only be updated before payment verification is submitted' USING ERRCODE = '22023';
  END IF;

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

  IF v_total_fee = 0 AND v_profile.has_paid_first_pass = false THEN
    UPDATE public.profiles
    SET has_paid_first_pass = true,
        first_pass_verified_at = NOW()
    WHERE id = v_actor_id;
  END IF;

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
