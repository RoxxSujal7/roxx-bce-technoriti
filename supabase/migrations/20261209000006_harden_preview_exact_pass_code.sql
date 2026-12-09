-- ============================================================================
-- Migration: 20261209000006_harden_preview_exact_pass_code.sql
-- Problem:   preview_registration_by_code (20261208000082) accepted partial
--            pass codes >= 4 characters and ran starts_with(r.pass_code, ...)
--            returning up to 3 rows, letting any authenticated user enumerate
--            valid team codes, team names, leader names, and arenas.
-- Fix:       Require an exact, full-length pass code matching
--            ^TR27-[0-9A-F]{10}$, remove starts_with() prefix matching, limit to
--            at most 1 exact match, and return the same '[]'::jsonb for invalid
--            input, not-found, and inactive-or-disallowed states where
--            possible (unauthenticated/inactive still raises 42501 or returns
--            empty). Keep service_role-only grants and search_path pinned.
-- Risk:      Low — Dashboard Join Team users must enter the complete team code
--            (TR27-XXXXXXXXXX) rather than a 4-char prefix to preview before join.
-- Rollback:  Re-run CREATE OR REPLACE FUNCTION public.preview_registration_by_code(
--            UUID, TEXT) from
--            supabase/migrations/20261208000082_verified_only_team_membership.sql.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.preview_registration_by_code(
  p_user_id UUID,
  p_pass_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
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
    RETURN '[]'::jsonb;
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN '[]'::jsonb;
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
      'occupied_slots', 1 + COALESCE((
        SELECT count(*)::integer
        FROM public.registration_members m
        WHERE m.registration_id = r.id AND m.payment_status = 'VERIFIED'
      ), 0),
      'remaining_slots', GREATEST(
        0,
        COALESCE(r.team_size, 1) - (1 + COALESCE((
          SELECT count(*)::integer
          FROM public.registration_members m
          WHERE m.registration_id = r.id AND m.payment_status = 'VERIFIED'
        ), 0))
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
        AND COALESCE(r.team_size, 1) > (1 + COALESCE((
          SELECT count(*)::integer
          FROM public.registration_members m
          WHERE m.registration_id = r.id AND m.payment_status = 'VERIFIED'
        ), 0))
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
