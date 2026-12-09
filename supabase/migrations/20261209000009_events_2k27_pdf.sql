-- Align public.competitions with BCE Technoriti 2K27 Event List (non-destructive, no DELETE).
-- Note: duration, department, and teamType remain in frontend src/content/events.jsx.

-- 1. Deactivate events removed from 2K27 PDF (0 registrations; coordinator_assignments kept intact)
UPDATE public.competitions
SET is_active = false
WHERE id IN ('geostruct', 'debate');

-- 2. Reactivate existing robowar row as Robo-War (0 registrations)
UPDATE public.competitions
SET
  is_active = true,
  num_id = 13,
  title = 'Robo-War',
  min_team_size = 4,
  max_team_size = 4
WHERE id = 'robowar';

-- 3. Title alignments for existing active events (fees untouched)
UPDATE public.competitions SET title = 'Hurdle-Mania: A Robotics Challenge' WHERE id = 'hurdlemania';
UPDATE public.competitions SET title = 'Singing (Solo / Group)' WHERE id = 'singing';
UPDATE public.competitions SET title = 'Dance (Solo / Group)' WHERE id = 'dancing';

-- 4. Insert new 2K27 events as hidden drafts (is_active = false)
-- DRAFT FEE, set the real fee before activating (fee_type / fee_inr).
INSERT INTO public.competitions (
  id,
  num_id,
  title,
  category,
  category_id,
  fee_type,
  fee_inr,
  min_team_size,
  max_team_size,
  is_active
) VALUES
  (
    'openinnovation',
    5,
    'The Open Innovation Challenge',
    'Robotics & Hardware',
    'robotics',
    'per_team',
    0,
    2,
    5,
    false
  ),
  (
    'paintball',
    20,
    'PaintBall and Fun Event',
    'Cultural & Literary Arena',
    'cultural',
    'per_team',
    0,
    3,
    4,
    false
  )
ON CONFLICT (id) DO NOTHING;

/*
-- ============================================================================
-- RUN MANUALLY AFTER CHECKING THE REGISTRATION
-- rcplane has 1 VERIFIED registration_arenas row (is_primary = false, non-staff).
-- ============================================================================
UPDATE public.competitions
SET is_active = false
WHERE id = 'rcplane';
*/

/*
-- ============================================================================
-- OPTIONAL TEAM-SIZE ALIGNMENTS (run only after verifying existing registrations)
-- ============================================================================
UPDATE public.competitions SET min_team_size = 3, max_team_size = 4 WHERE id = 'hackathon';
UPDATE public.competitions SET min_team_size = 3, max_team_size = 3 WHERE id = 'codechaos';
UPDATE public.competitions SET min_team_size = 1, max_team_size = 1 WHERE id = 'codingquiz';
UPDATE public.competitions SET min_team_size = 3, max_team_size = 3 WHERE id = 'cyberctf';
UPDATE public.competitions SET min_team_size = 3, max_team_size = 4 WHERE id = 'linefollower';
UPDATE public.competitions SET min_team_size = 4, max_team_size = 4 WHERE id = 'circuitinnovators';
UPDATE public.competitions SET min_team_size = 3, max_team_size = 4 WHERE id = 'matlab';
UPDATE public.competitions SET min_team_size = 3, max_team_size = 4 WHERE id = 'robosumo';
UPDATE public.competitions SET min_team_size = 2, max_team_size = 4 WHERE id = 'bridgeit';
UPDATE public.competitions SET min_team_size = 2, max_team_size = 4 WHERE id = 'buildit';
UPDATE public.competitions SET min_team_size = 2, max_team_size = 4 WHERE id = 'seismicsurvivor';
UPDATE public.competitions SET min_team_size = 2, max_team_size = 4 WHERE id = 'rcthrust';
UPDATE public.competitions SET min_team_size = 1, max_team_size = 1 WHERE id = 'solidworks';
UPDATE public.competitions SET min_team_size = 4, max_team_size = 4 WHERE id = 'quiz';
UPDATE public.competitions SET min_team_size = 10, max_team_size = 22 WHERE id = 'nukkad';
*/

/*
-- ============================================================================
-- ROLLBACK SQL
-- ============================================================================
UPDATE public.competitions SET is_active = true WHERE id IN ('geostruct', 'debate');
UPDATE public.competitions SET is_active = false, num_id = 10001, title = 'RoboWar', min_team_size = 1, max_team_size = 4 WHERE id = 'robowar';
UPDATE public.competitions SET title = 'Hurdle-Mania' WHERE id = 'hurdlemania';
UPDATE public.competitions SET title = 'Singing' WHERE id = 'singing';
UPDATE public.competitions SET title = 'Dancing' WHERE id = 'dancing';
UPDATE public.competitions SET is_active = false WHERE id IN ('openinnovation', 'paintball');
*/
