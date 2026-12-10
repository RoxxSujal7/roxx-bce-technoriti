-- ============================================================================
-- Migration: 20261210000012_harden_registration_members_and_payment_settings_rls.sql
-- Problem:
--   1. registration_members RLS policy "Users can view members of their
--      registrations" allows team leaders to SELECT all columns of teammates'
--      rows directly via PostgREST, exposing teammates' private utr_number,
--      screenshot_path, accommodation_utr_number, accommodation_screenshot_path,
--      and rejection reasons; it also calls private.is_active_user() without a
--      (SELECT ...) initPlan wrapper.
--   2. payment_settings has a permissive USING (true) SELECT policy for
--      authenticated without a RESTRICTIVE active-user guard.
-- Fix:
--   1. Replace registration_members SELECT policy with:
--      - RESTRICTIVE active-user guard using (SELECT private.is_active_user())
--      - PERMISSIVE scoped policy allowing SELECT only on own membership rows
--        ((user_id = (SELECT auth.uid())) OR (SELECT private.is_admin_or_super()))
--        since leader/coordinator views use edge functions with masked fields.
--   2. Add RESTRICTIVE payment_settings_require_active_user policy enforcing
--      (SELECT private.is_active_user()) on SELECT for authenticated.
-- ============================================================================

DROP POLICY IF EXISTS "Users can view members of their registrations" ON public.registration_members;
DROP POLICY IF EXISTS "registration_members_require_active_user" ON public.registration_members;
DROP POLICY IF EXISTS "registration_members_select_scoped" ON public.registration_members;

CREATE POLICY "registration_members_require_active_user"
  ON public.registration_members
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING ((SELECT private.is_active_user()));

CREATE POLICY "registration_members_select_scoped"
  ON public.registration_members
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (SELECT private.is_admin_or_super())
  );

DROP POLICY IF EXISTS "payment_settings_require_active_user" ON public.payment_settings;

CREATE POLICY "payment_settings_require_active_user"
  ON public.payment_settings
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING ((SELECT private.is_active_user()));
