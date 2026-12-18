-- Remove non-PDF legacy competitions and align all 26 official BCE Technoriti '27
-- events in public.competitions with BCE Technoriti'27 — Event List.pdf.
-- Note: coordinator_assignments & pass_checkins have ON DELETE CASCADE;
-- registrations(primary_arena_id) & registration_arenas(competition_id) are guarded.

BEGIN;

-- 1. Align team sizes, metadata, and descriptions with the 2K27 PDF
UPDATE public.competitions
SET
  min_team_size = 3,
  max_team_size = 4,
  updated_at = NOW()
WHERE id = 'hackathon';

UPDATE public.competitions
SET
  min_team_size = 3,
  max_team_size = 3,
  description = 'Teams of 3 share a single computer with no AI permitted. Competitors rotate seats every 10 minutes in relay coding, code blind for 3 minutes with screens off, and fix 5 hidden bugs in the bug hunt.',
  updated_at = NOW()
WHERE id = 'codechaos';

UPDATE public.competitions
SET
  description = 'Teams of 4 members design, wire, and code a working hardware prototype in 2 hours using the supplied circuit box (Arduino Uno, sensors, motors) and their own laptops. Entries are evaluated out of 100 marks.',
  updated_at = NOW()
WHERE id = 'circuitinnovators';

UPDATE public.competitions
SET
  description = 'Open to teams of 3 to 4 from all branches across four timed stages: R1 30-MCQ quiz (25 min, top 10–12 advance), R2 coding and plotting (40 min, 5 tasks, top 8 advance), R3 simulation (40 min, top 5 advance), and the 30-minute Final.',
  updated_at = NOW()
WHERE id = 'matlab';

UPDATE public.competitions
SET
  description = 'Teams of 3 to 4 build combat bots within a 30 cm cube and 5 kg weight limit. Matches run best of 3 rounds with the goal of pushing the opponent out of the ring.',
  updated_at = NOW()
WHERE id = 'robosumo';

UPDATE public.competitions
SET
  description = 'Teams of 2 to 4 fabricate a custom electric propulsion rig powered by at most a 4S LiPo battery. Rigs undergo static load-cell thrust testing with a mandatory signal-loss failsafe.',
  updated_at = NOW()
WHERE id = 'rcthrust';

UPDATE public.competitions
SET
  description = 'Solo participants compete across 3 CAD rounds lasting 45, 90, and 120 minutes. All part modeling, assemblies, and drawings are created strictly on on-site CAD lab workstations.',
  updated_at = NOW()
WHERE id = 'solidworks';

UPDATE public.competitions
SET
  description = 'Teams of 2 to 5 present working electrical, hardware, or sustainability prototypes tackling real-world engineering problems across a 2-hour innovation showcase and jury evaluation.',
  venue = 'EE Innovation Arena, BCE Bhagalpur',
  event_date = 'January 2027',
  event_time = '10:00 AM',
  cover_img = 'https://images.unsplash.com/photo-1581092918056-0c4c3acd3789?auto=format&fit=crop&w=800&q=80',
  is_active = true,
  updated_at = NOW()
WHERE id = 'openinnovation';

UPDATE public.competitions
SET
  description = 'Teams of 4 field custom-built combat robots inside an armored knockout arena for 2.5 hours of high-torque head-to-head battles.',
  venue = 'Robotics Arena, BCE Bhagalpur',
  event_date = 'January 2027',
  event_time = '03:00 PM',
  cover_img = 'https://images.unsplash.com/photo-1535378917042-10a22c95931a?auto=format&fit=crop&w=800&q=80',
  is_active = true,
  updated_at = NOW()
WHERE id = 'robowar';

UPDATE public.competitions
SET
  description = 'Teams of 3 to 4 compete in tactical capture-and-elimination paintball skirmishes across obstacle-filled zones with safety gear provided on site.',
  venue = 'Central Lawn Arena, BCE Bhagalpur',
  event_date = 'January 2027',
  event_time = '02:00 PM',
  cover_img = 'https://images.unsplash.com/photo-1511512578047-dfb367046420?auto=format&fit=crop&w=800&q=80',
  is_active = true,
  updated_at = NOW()
WHERE id = 'paintball';

-- 2. Remove events that are not present in the official 2K27 PDF (only if unreferenced by registrations)
DELETE FROM public.competitions c
WHERE c.id NOT IN (
  'hackathon',
  'codechaos',
  'codingquiz',
  'cyberctf',
  'openinnovation',
  'mazesolver',
  'hurdlemania',
  'linefollower',
  'circuitinnovators',
  'matlab',
  'robosoccer',
  'robosumo',
  'robowar',
  'bridgeit',
  'buildit',
  'seismicsurvivor',
  'rcthrust',
  'solidworks',
  'quiz',
  'paintball',
  'nukkad',
  'singing',
  'dancing',
  'freefire',
  'bgmi',
  'chesscom'
)
AND NOT EXISTS (
  SELECT 1 FROM public.registrations r WHERE r.primary_arena_id = c.id
)
AND NOT EXISTS (
  SELECT 1 FROM public.registration_arenas ra WHERE ra.competition_id = c.id
);

COMMIT;
