-- ============================================================================
-- Migration: 20261210000006_fix_mark_profile_first_pass_member_stay.sql
-- Problem:   private.mark_profile_first_pass_verified overwrote unpaid
--            registration_members.fee_inr = v_repeat_fee, wiping out
--            accommodation_fee_snapshot_inr, leaving event_fee_snapshot_inr
--            stale, and auto-verifying rows when v_repeat_fee = 0 even if
--            accommodation fees were owed.
-- Fix:       Update event_fee_snapshot_inr = v_repeat_fee, preserve
--            COALESCE(accommodation_fee_snapshot_inr, 0) in fee_inr, and only
--            auto-verify when total member fee = 0.
-- ============================================================================

CREATE OR REPLACE FUNCTION private.mark_profile_first_pass_verified(
  p_user_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner public.profiles%ROWTYPE;
  v_pricing public.pricing_settings%ROWTYPE;
  v_repeat_fee INTEGER := 100;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT * INTO v_owner FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND OR v_owner.has_paid_first_pass = true THEN
    RETURN false;
  END IF;

  UPDATE public.profiles
  SET has_paid_first_pass = true,
      first_pass_verified_at = NOW()
  WHERE id = p_user_id;

  SELECT * INTO v_pricing FROM public.pricing_settings WHERE id = 'default';
  v_repeat_fee := COALESCE(v_pricing.repeat_team_fee_inr, 100);

  -- Refresh remaining unpaid registrations (that have no submitted/verified payment) to repeat fee
  UPDATE public.registrations r
  SET team_entry_fee_snapshot_inr = v_repeat_fee,
      computed_total_inr = v_repeat_fee
        + COALESCE(r.primary_fee_snapshot_inr, 0)
        + COALESCE(r.additional_fee_snapshot_inr, 0)
        + COALESCE(r.accommodation_fee_snapshot_inr, 0),
      status = CASE
        WHEN (
          v_repeat_fee
          + COALESCE(r.primary_fee_snapshot_inr, 0)
          + COALESCE(r.additional_fee_snapshot_inr, 0)
          + COALESCE(r.accommodation_fee_snapshot_inr, 0)
        ) = 0 THEN 'VERIFIED'
        ELSE r.status
      END,
      updated_at = NOW()
  WHERE r.user_id = p_user_id
    AND r.status IN ('PENDING_PAYMENT', 'REJECTED')
    AND NOT EXISTS (
      SELECT 1
      FROM public.payments p
      WHERE p.registration_id = r.id
        AND p.status IN ('PENDING_VERIFICATION', 'VERIFIED')
    );

  -- Refresh remaining unpaid team join memberships while preserving bundled stay fee snapshots
  UPDATE public.registration_members rm
  SET event_fee_snapshot_inr = v_repeat_fee,
      fee_inr = v_repeat_fee + COALESCE(rm.accommodation_fee_snapshot_inr, 0),
      payment_status = CASE
        WHEN (v_repeat_fee + COALESCE(rm.accommodation_fee_snapshot_inr, 0)) = 0 THEN 'VERIFIED'
        ELSE rm.payment_status
      END
  WHERE rm.user_id = p_user_id
    AND rm.payment_status IN ('PENDING_PAYMENT', 'REJECTED');

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION private.mark_profile_first_pass_verified(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.mark_profile_first_pass_verified(UUID) TO service_role;
