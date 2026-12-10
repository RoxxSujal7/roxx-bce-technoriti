-- Align public.competitions with BCE Technoriti 2K27 Event List (non-destructive, no DELETE).
-- Renumbers all rows to 1..26 (PDF order) and 101..104 (extra rows) to avoid UNIQUE(num_id) conflicts.
-- Note: duration, department, and teamType remain in frontend src/content/events.jsx.

BEGIN;

-- 1. Shift existing num_id values out of 1..1000 so renumbering never collides (idempotent on re-run)
UPDATE public.competitions
SET num_id = num_id + 1000
WHERE num_id <= 1000;

-- 2. Insert new 2K27 events with their final PDF num_id (standard 250/100 pricing_settings applies)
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
    true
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
    true
  )
ON CONFLICT (id) DO NOTHING;

-- 3. Assign final num_id values (1..26 PDF order, 101..104 extra rows)
UPDATE public.competitions AS c
SET num_id = m.final_num_id
FROM (
  VALUES
    ('hackathon', 1),
    ('codechaos', 2),
    ('codingquiz', 3),
    ('cyberctf', 4),
    ('openinnovation', 5),
    ('mazesolver', 6),
    ('hurdlemania', 7),
    ('linefollower', 8),
    ('circuitinnovators', 9),
    ('matlab', 10),
    ('robosoccer', 11),
    ('robosumo', 12),
    ('robowar', 13),
    ('bridgeit', 14),
    ('buildit', 15),
    ('seismicsurvivor', 16),
    ('rcthrust', 17),
    ('solidworks', 18),
    ('quiz', 19),
    ('paintball', 20),
    ('nukkad', 21),
    ('singing', 22),
    ('dancing', 23),
    ('freefire', 24),
    ('bgmi', 25),
    ('chesscom', 26),
    ('rcplane', 101),
    ('geostruct', 102),
    ('debate', 103),
    ('cinematography', 104)
) AS m(id, final_num_id)
WHERE c.id = m.id;

-- 4. Deactivate events removed from 2K27 PDF (0 registrations; coordinator_assignments kept intact)
UPDATE public.competitions
SET is_active = false
WHERE id IN ('geostruct', 'debate');

-- 5. Reactivate existing robowar row as Robo-War (0 registrations)
UPDATE public.competitions
SET
  is_active = true,
  title = 'Robo-War',
  min_team_size = 4,
  max_team_size = 4
WHERE id = 'robowar';

-- 6. Title alignments for existing active events (fees untouched)
UPDATE public.competitions SET title = 'Hurdle-Mania: A Robotics Challenge' WHERE id = 'hurdlemania';
UPDATE public.competitions SET title = 'Singing (Solo / Group)' WHERE id = 'singing';
UPDATE public.competitions SET title = 'Dance (Solo / Group)' WHERE id = 'dancing';

COMMIT;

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
BEGIN;
UPDATE public.competitions SET num_id = num_id + 1000 WHERE num_id <= 1000;
UPDATE public.competitions AS c
SET num_id = m.old_num_id
FROM (
  VALUES
    ('hackathon', 1), ('codechaos', 2), ('codingquiz', 3), ('cyberctf', 4),
    ('rcplane', 5), ('mazesolver', 6), ('hurdlemania', 7), ('linefollower', 8),
    ('circuitinnovators', 9), ('matlab', 10), ('robosoccer', 11), ('robosumo', 12),
    ('bridgeit', 13), ('buildit', 14), ('seismicsurvivor', 15), ('geostruct', 16),
    ('rcthrust', 17), ('solidworks', 18), ('quiz', 19), ('debate', 20),
    ('nukkad', 21), ('singing', 22), ('dancing', 23), ('freefire', 24),
    ('bgmi', 25), ('chesscom', 26), ('robowar', 10001), ('cinematography', 10024)
) AS m(id, old_num_id)
WHERE c.id = m.id;
UPDATE public.competitions SET is_active = true WHERE id IN ('geostruct', 'debate');
UPDATE public.competitions SET is_active = false, title = 'RoboWar', min_team_size = 1, max_team_size = 4 WHERE id = 'robowar';
UPDATE public.competitions SET title = 'Hurdle-Mania' WHERE id = 'hurdlemania';
UPDATE public.competitions SET title = 'Singing' WHERE id = 'singing';
UPDATE public.competitions SET title = 'Dancing' WHERE id = 'dancing';
UPDATE public.competitions SET is_active = false WHERE id IN ('openinnovation', 'paintball');
COMMIT;
*/
