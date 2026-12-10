-- ============================================================================
-- Migration: 20261210000011_widen_team_size_checks.sql
-- Problem:   registrations.registrations_team_size_check and
--            registration_arenas.chk_registration_arenas_team_size cap team_size
--            at <= 20, conflicting with manage-competitions (<= 25) and nukkad
--            (min 10, max 22).
-- Fix:       Widen both CHECK constraints to team_size >= 1 AND team_size <= 25
--            and idempotently align nukkad min_team_size = 10, max_team_size = 22.
-- ============================================================================

ALTER TABLE public.registrations
  DROP CONSTRAINT IF EXISTS registrations_team_size_check;

ALTER TABLE public.registrations
  ADD CONSTRAINT registrations_team_size_check
  CHECK (team_size >= 1 AND team_size <= 25);

ALTER TABLE public.registration_arenas
  DROP CONSTRAINT IF EXISTS chk_registration_arenas_team_size;

ALTER TABLE public.registration_arenas
  ADD CONSTRAINT chk_registration_arenas_team_size
  CHECK (team_size >= 1 AND team_size <= 25);

UPDATE public.competitions
SET
  min_team_size = 10,
  max_team_size = 22,
  updated_at = NOW()
WHERE id = 'nukkad'
  AND (min_team_size IS DISTINCT FROM 10 OR max_team_size IS DISTINCT FROM 22);
