-- ============================================================================
-- Migration: 20261210000007_drop_stale_12arg_create_registration_tx.sql
-- Problem:   20261207000025_per_arena_team_size_and_names.sql attempted to
--            DROP FUNCTION IF EXISTS public.create_registration_tx with 13
--            arguments instead of the 12-argument overload defined in
--            20261206000022_require_complete_profile_to_register.sql.
-- Fix:       Explicitly drop the legacy 12-argument overload so only the current
--            18-argument create_registration_tx exists on any DB replay.
-- ============================================================================

DROP FUNCTION IF EXISTS public.create_registration_tx(
  uuid, text, text, text, text, text, text, integer, text[], text, text, text
);
