-- ============================================================================
-- READ-ONLY Verification Queries (Part 3.2 + Phase 0.5/0.6)
-- Run these SELECT queries manually in Supabase SQL Editor AFTER reviewing and
-- applying migrations through 20261213000001_phase05_security_hardening.sql. Zero writes.
-- ============================================================================

-- 1. Verify submit_utr_tx, submit_member_utr_tx & submit_accommodation_utr_tx call private.claim_utr_for_owner
SELECT p.proname,
       p.prosecdef,
       p.proconfig,
       (pg_get_functiondef(p.oid) ILIKE '%private.claim_utr_for_owner%') AS checks_cross_column_utr
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('submit_utr_tx', 'submit_member_utr_tx', 'submit_accommodation_utr_tx')
ORDER BY p.proname;

-- 2. Verify get_coordinator_roster_page has ONLY 1 overload (4-arg with p_mask_phone DEFAULT true)
--    and NO PUBLIC/anon/authenticated EXECUTE privileges (service_role only)
WITH overloads AS (
  SELECT p.oid,
         p.proname,
         pg_get_function_identity_arguments(p.oid) AS args,
         p.prosecdef,
         p.proconfig,
         has_function_privilege('public', p.oid, 'EXECUTE') AS public_can_execute,
         has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can_execute,
         has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can_execute,
         has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_role_can_execute,
         (pg_get_functiondef(p.oid) ILIKE '%******%') AS masks_phone
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'get_coordinator_roster_page'
)
SELECT o.*,
       (SELECT COUNT(*) FROM overloads) AS overload_count,
       ((SELECT COUNT(*) FROM overloads) = 1
        AND NOT o.public_can_execute
        AND NOT o.anon_can_execute
        AND NOT o.authenticated_can_execute
        AND o.service_role_can_execute
        AND o.masks_phone) AS assertion_passed
FROM overloads o;

-- 3. Verify preview_registration_by_code enforces exact ^TR27-[0-9A-F]{10}$ and omits starts_with
SELECT p.proname,
       p.proconfig,
       (pg_get_functiondef(p.oid) ILIKE '%^TR27-[0-9A-F]{10}$%') AS exact_regex,
       (pg_get_functiondef(p.oid) ILIKE '%starts_with%') AS has_prefix_scan
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname = 'preview_registration_by_code';

-- 4. Verify check_team_name_availability uses VOLATILE rate limiting and revokes PUBLIC/anon EXECUTE
SELECT p.proname,
       p.provolatile,
       p.prosecdef,
       p.proconfig,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can_execute,
       (pg_get_functiondef(p.oid) ILIKE '%check_and_increment_rate_limit%') AS has_rate_limit,
       (pg_get_functiondef(p.oid) ILIKE '%x-real-ip%') AS uses_client_ip_header
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname = 'check_team_name_availability';

-- 5. Audit all SECURITY DEFINER function EXECUTE grants across public & private schemas
SELECT n.nspname AS schema_name,
       p.proname AS function_name,
       pg_get_function_identity_arguments(p.oid) AS args,
       p.proconfig AS config_vars,
       COALESCE(array_agg(DISTINCT g.grantee) FILTER (WHERE g.grantee IS NOT NULL), ARRAY[]::text[]) AS grantees
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
LEFT JOIN information_schema.routine_privileges g
  ON g.routine_schema = n.nspname
 AND g.routine_name = p.proname
WHERE n.nspname IN ('public', 'private')
  AND p.prosecdef = true
GROUP BY n.nspname, p.proname, p.oid, p.proconfig
ORDER BY n.nspname, p.proname;

-- 6. Verify remove_team_member_tx and admin_release_utr_tx consistency:
--    - remove_team_member_tx includes private in search_path, guards non-REJECTED utr_ledger rows,
--      preserves REJECTED ledger rows (no DELETE FROM private.utr_ledger), and audits TEAM_MEMBER_REMOVED
--    - admin_release_utr_tx handles missing registration_members rows via orphaned_source without P0002,
--      records orphaned_source in ADMIN_UTR_RELEASED audit logs, and blocks VERIFIED/REFUNDED members
SELECT p.proname,
       p.prosecdef,
       p.proconfig,
       (
         CASE p.proname
           WHEN 'remove_team_member_tx' THEN
             (pg_get_functiondef(p.oid) ILIKE '%private.utr_ledger%'
              AND pg_get_functiondef(p.oid) ILIKE '%REJECTED%'
              AND pg_get_functiondef(p.oid) NOT ILIKE '%DELETE FROM private.utr_ledger%'
              AND pg_get_functiondef(p.oid) ILIKE '%TEAM_MEMBER_REMOVED%'
              AND COALESCE(array_to_string(p.proconfig, ','), '') ILIKE '%private%')
           WHEN 'admin_release_utr_tx' THEN
             (pg_get_functiondef(p.oid) ~* 'v_orphaned_source\s*:=\s*true'
              AND pg_get_functiondef(p.oid) ILIKE '%''orphaned_source''%'
              AND pg_get_functiondef(p.oid) ILIKE '%ADMIN_UTR_RELEASED%'
              AND pg_get_functiondef(p.oid) ILIKE '%VERIFIED%'
              AND pg_get_functiondef(p.oid) ILIKE '%REFUNDED%'
              AND pg_get_functiondef(p.oid) ILIKE '%DELETE FROM private.utr_ledger%')
           ELSE false
         END
       ) AS assertion_passed
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('remove_team_member_tx', 'admin_release_utr_tx')
ORDER BY p.proname;
