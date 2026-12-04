-- ============================================================================
-- ROXX BCE TECHNORITI '27 — Migration 015: Official 26 Competitions Catalog
-- Syncs public.competitions with src/content/events.jsx across the 5 arenas:
--   01 Coding & Cybersecurity (4)
--   02 Robotics & Hardware (8)
--   03 Design, Civil & Mechanical (6)
--   04 Cultural & Literary Arena (5)
--   05 Esports & Gaming (3)
-- Preserves fee_inr = 0 global pass pricing and historical FK integrity.
-- ============================================================================

-- 1. Shift existing num_id values out of 1..26 and mark legacy rows inactive
UPDATE public.competitions
SET num_id = num_id + 10000,
    is_active = false,
    updated_at = NOW()
WHERE num_id < 10000;

-- 2. Upsert the 26 official Technoriti '27 competitions
INSERT INTO public.competitions (
  id, num_id, title, category, category_id, fee_type, fee_inr,
  additional_fee_scope, min_team_size, max_team_size, prize_pool,
  event_date, event_time, venue, is_active
) VALUES
  -- 01 — Coding & Cybersecurity
  ('hackathon', 1, 'The Limited-AI Hackathon', 'Coding & Cybersecurity', 'coding', 'per_member', 0, 'single_delegate', 1, 4, '₹5,000', 'January 2027', '09:00 AM', 'Computer Center, BCE Bhagalpur', true),
  ('codechaos', 2, 'Code Chaos', 'Coding & Cybersecurity', 'coding', 'per_member', 0, 'single_delegate', 2, 3, '₹5,000', 'January 2027', '02:00 PM', 'Computer Center Lab 1, BCE Bhagalpur', true),
  ('codingquiz', 3, 'The Coding Quiz Challenge', 'Coding & Cybersecurity', 'coding', 'per_member', 0, 'single_delegate', 1, 2, '₹3,000', 'January 2027', '11:30 AM', 'Computer Center Lab 2, BCE Bhagalpur', true),
  ('cyberctf', 4, 'Cybersecurity Capture The Flag (CTF)', 'Coding & Cybersecurity', 'coding', 'per_member', 0, 'single_delegate', 1, 4, '₹5,000', 'January 2027', '03:00 PM', 'Cyber Forensics Lab, BCE Bhagalpur', true),

  -- 02 — Robotics & Hardware
  ('rcplane', 5, 'The RC Plane Challenge', 'Robotics & Hardware', 'robotics', 'per_member', 0, 'single_delegate', 2, 5, '₹5,000', 'January 2027', '09:30 AM', 'Main Sports Ground, BCE Bhagalpur', true),
  ('mazesolver', 6, 'The MAZE SOLVER', 'Robotics & Hardware', 'robotics', 'per_member', 0, 'single_delegate', 2, 4, '₹5,000', 'January 2027', '10:30 AM', 'Robotics Arena, BCE Bhagalpur', true),
  ('hurdlemania', 7, 'Hurdle-Mania', 'Robotics & Hardware', 'robotics', 'per_member', 0, 'single_delegate', 2, 4, '₹5,000', 'January 2027', '12:00 PM', 'Central Courtyard Track, BCE Bhagalpur', true),
  ('linefollower', 8, 'Line Follower Robo-Race', 'Robotics & Hardware', 'robotics', 'per_member', 0, 'single_delegate', 1, 4, '₹5,000', 'January 2027', '10:00 AM', 'ECE Lab Hall, BCE Bhagalpur', true),
  ('circuitinnovators', 9, 'Circuit Innovators Challenge', 'Robotics & Hardware', 'robotics', 'per_member', 0, 'single_delegate', 2, 4, '₹5,000', 'January 2027', '11:00 AM', 'IoT & Embedded Lab, ECE Block', true),
  ('matlab', 10, 'MATLAB Challenge', 'Robotics & Hardware', 'robotics', 'per_member', 0, 'single_delegate', 1, 2, '₹5,000', 'January 2027', '01:30 PM', 'Simulation Center, BCE Bhagalpur', true),
  ('robosoccer', 11, 'RoboSoccer — Robotics Football', 'Robotics & Hardware', 'robotics', 'per_member', 0, 'single_delegate', 2, 4, '₹5,000', 'January 2027', '11:00 AM', 'Indoor Sports Complex, BCE Bhagalpur', true),
  ('robosumo', 12, 'Robo Sumo Tournament — Heavy Robotics / Combat', 'Robotics & Hardware', 'robotics', 'per_member', 0, 'single_delegate', 2, 4, '₹5,000', 'January 2027', '02:30 PM', 'Robotics Arena, BCE Bhagalpur', true),

  -- 03 — Design, Civil & Mechanical
  ('bridgeit', 13, 'BRIDGE IT — Load Bearing Challenge', 'Design, Civil & Mechanical', 'design', 'per_member', 0, 'single_delegate', 1, 4, '₹5,000', 'January 2027', '10:00 AM', 'Civil Structural Lab, BCE Bhagalpur', true),
  ('buildit', 14, 'BUILD IT — Tower Challenge', 'Design, Civil & Mechanical', 'design', 'per_member', 0, 'single_delegate', 1, 4, '₹4,000', 'January 2027', '01:00 PM', 'Civil Engineering Block, BCE Bhagalpur', true),
  ('seismicsurvivor', 15, 'SEISMIC SURVIVOR — Earthquake-Proof Building', 'Design, Civil & Mechanical', 'design', 'per_member', 0, 'single_delegate', 1, 4, '₹5,000', 'January 2027', '03:00 PM', 'Geotechnical & Structural Lab, BCE Bhagalpur', true),
  ('geostruct', 16, 'GEO-STRUCT: Disaster & Plate Dynamics', 'Design, Civil & Mechanical', 'design', 'per_member', 0, 'single_delegate', 1, 4, '₹4,000', 'January 2027', '11:30 AM', 'Civil Seminar & Geo Lab, BCE Bhagalpur', true),
  ('rcthrust', 17, 'RC Thrust Challenge — Aerospace / Propulsion', 'Design, Civil & Mechanical', 'design', 'per_member', 0, 'single_delegate', 3, 4, '₹5,000', 'January 2027', '02:00 PM', 'Mechanical Propulsion Bay, BCE Bhagalpur', true),
  ('solidworks', 18, 'SolidWorks Design Challenge — CAD / Mechanical Design', 'Design, Civil & Mechanical', 'design', 'per_member', 0, 'single_delegate', 1, 2, '₹5,000', 'January 2027', '10:30 AM', 'Mechanical CAD/CAM Center, BCE Bhagalpur', true),

  -- 04 — Cultural & Literary Arena
  ('quiz', 19, 'Quiz Competition', 'Cultural & Literary Arena', 'cultural', 'per_team', 0, 'team', 2, 3, '₹5,000', 'January 2027', '11:00 AM', 'Main Auditorium, BCE Bhagalpur', true),
  ('debate', 20, 'Debate Competition', 'Cultural & Literary Arena', 'cultural', 'per_member', 0, 'single_delegate', 1, 4, '₹4,000', 'January 2027', '01:30 PM', 'Humanities Seminar Hall, BCE Bhagalpur', true),
  ('nukkad', 21, 'Nukkad Natak', 'Cultural & Literary Arena', 'cultural', 'per_team', 0, 'team', 6, 20, '₹5,000', 'January 2027', '04:00 PM', 'Administrative Block Lawn, BCE Bhagalpur', true),
  ('singing', 22, 'Singing', 'Cultural & Literary Arena', 'cultural', 'per_member', 0, 'single_delegate', 1, 7, '₹4,000', 'January 2027', '05:30 PM', 'Main Auditorium Stage, BCE Bhagalpur', true),
  ('dancing', 23, 'Dancing', 'Cultural & Literary Arena', 'cultural', 'per_member', 0, 'single_delegate', 1, 7, '₹4,000', 'January 2027', '06:00 PM', 'Main Auditorium Stage, BCE Bhagalpur', true),

  -- 05 — Esports & Gaming
  ('freefire', 24, 'FreeFire E-Sports', 'Esports & Gaming', 'gaming', 'per_team', 0, 'team', 4, 4, '₹6,000', 'January 2027', '05:00 PM', 'Esports Arena (Online / LAN Stage)', true),
  ('bgmi', 25, 'BGMI E-Sports', 'Esports & Gaming', 'gaming', 'per_team', 0, 'team', 4, 4, '₹6,000', 'January 2027', '06:30 PM', 'Esports Arena (Online / LAN Stage)', true),
  ('chesscom', 26, 'Chess.com E-Sports', 'Esports & Gaming', 'gaming', 'per_member', 0, 'single_delegate', 1, 1, '₹3,000', 'January 2027', '10:00 AM', 'Library Reading Hall / Chess.com Arena', true)
ON CONFLICT (id) DO UPDATE SET
  num_id = EXCLUDED.num_id,
  title = EXCLUDED.title,
  category = EXCLUDED.category,
  category_id = EXCLUDED.category_id,
  fee_type = EXCLUDED.fee_type,
  fee_inr = EXCLUDED.fee_inr,
  additional_fee_scope = EXCLUDED.additional_fee_scope,
  min_team_size = EXCLUDED.min_team_size,
  max_team_size = EXCLUDED.max_team_size,
  prize_pool = EXCLUDED.prize_pool,
  event_date = EXCLUDED.event_date,
  event_time = EXCLUDED.event_time,
  venue = EXCLUDED.venue,
  is_active = true,
  updated_at = NOW();

-- 3. Remove unreferenced legacy competitions; keep referenced ones inactive for FK integrity
DELETE FROM public.competitions c
WHERE c.id NOT IN (
  'hackathon', 'codechaos', 'codingquiz', 'cyberctf',
  'rcplane', 'mazesolver', 'hurdlemania', 'linefollower', 'circuitinnovators', 'matlab', 'robosoccer', 'robosumo',
  'bridgeit', 'buildit', 'seismicsurvivor', 'geostruct', 'rcthrust', 'solidworks',
  'quiz', 'debate', 'nukkad', 'singing', 'dancing',
  'freefire', 'bgmi', 'chesscom'
)
AND NOT EXISTS (SELECT 1 FROM public.registrations r WHERE r.primary_arena_id = c.id)
AND NOT EXISTS (SELECT 1 FROM public.registration_arenas ra WHERE ra.competition_id = c.id)
AND NOT EXISTS (SELECT 1 FROM public.coordinator_assignments ca WHERE ca.competition_id = c.id);
