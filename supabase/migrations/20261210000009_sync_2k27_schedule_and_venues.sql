-- Sync public.competitions event_date, event_time, venue, and schedule-accurate descriptions
-- with BCE Technoriti'27 — Event List and Schedule.pdf (Day 1, Day 2, Day 3).

BEGIN;

UPDATE public.competitions AS c
SET
  event_date = m.event_date,
  event_time = m.event_time,
  venue = m.venue,
  updated_at = NOW()
FROM (
  VALUES
    ('hackathon',         'Day 2 · January 2027', '10:00 AM – 4:00 PM',  'CSE Department, BCE Bhagalpur'),
    ('codechaos',         'Day 2 · January 2027', '2:00 PM – 5:00 PM',   'CSE Department, BCE Bhagalpur'),
    ('codingquiz',        'Day 1 · January 2027', '11:00 AM – 12:30 PM', 'CSE Department, BCE Bhagalpur'),
    ('cyberctf',          'Day 1 · January 2027', '2:00 PM – 5:00 PM',   'CSE Department, BCE Bhagalpur'),
    ('openinnovation',    'Day 3 · January 2027', '11:00 AM – 1:00 PM',  'ECE Department, BCE Bhagalpur'),
    ('mazesolver',        'Day 1 · January 2027', '2:00 PM – 4:00 PM',   'Conference Hall, BCE Bhagalpur'),
    ('hurdlemania',       'Day 1 · January 2027', '10:00 AM – 1:00 PM',  'Main Ground, BCE Bhagalpur'),
    ('linefollower',      'Day 2 · January 2027', '2:00 PM – 6:00 PM',   'ECE Department, BCE Bhagalpur'),
    ('circuitinnovators', 'Day 3 · January 2027', '10:00 AM – 12:00 PM', 'ECE Department, BCE Bhagalpur'),
    ('matlab',            'Day 3 · January 2027', '1:00 PM – 3:00 PM',   'ECE Department, BCE Bhagalpur'),
    ('robosoccer',        'Day 2 · January 2027', '10:00 AM – 2:00 PM',  'Indoor, BCE Bhagalpur'),
    ('robosumo',          'Day 2 · January 2027', '2:00 PM – 5:00 PM',   'Indoor, BCE Bhagalpur'),
    ('robowar',           'Day 1 · January 2027', '11:00 AM – 1:30 PM',  'ECE Department, BCE Bhagalpur'),
    ('bridgeit',          'Day 1 · January 2027', '11:00 AM – 1:00 PM',  'Civil Block, BCE Bhagalpur'),
    ('buildit',           'Day 2 · January 2027', '2:00 PM – 4:00 PM',   'Civil Block, BCE Bhagalpur'),
    ('seismicsurvivor',   'Day 3 · January 2027', '10:00 AM – 12:00 PM', 'Civil Block, BCE Bhagalpur'),
    ('rcthrust',          'Day 3 · January 2027', '10:00 AM – 2:00 PM',  'Heat Engine Lab (Mechanical Dept.), BCE Bhagalpur'),
    ('solidworks',        'Day 1 · January 2027', '2:00 PM – 5:00 PM',   'C-DAC / Conference, BCE Bhagalpur'),
    ('quiz',              'Day 3 · January 2027', '3:00 PM – 5:00 PM',   'ECE Department, BCE Bhagalpur'),
    ('paintball',         'Day 1 · January 2027', '3:00 PM – 5:00 PM',   'Volleyball Ground, BCE Bhagalpur'),
    ('nukkad',            'Day 1 · January 2027', '1:30 PM – 3:30 PM',   'Civil Block, BCE Bhagalpur'),
    ('singing',           'Day 3 · January 2027', '2:00 PM – 5:00 PM',   'Conference Hall, BCE Bhagalpur'),
    ('dancing',           'Day 3 · January 2027', '2:00 PM – 5:00 PM',   'Conference Hall, BCE Bhagalpur'),
    ('freefire',          'Day 2 · January 2027', '3:00 PM – 5:00 PM',   'CSE Department, BCE Bhagalpur'),
    ('bgmi',              'Day 3 · January 2027', '10:00 AM – 1:00 PM',  'CSE Department, BCE Bhagalpur'),
    ('chesscom',          'Day 3 · January 2027', '10:00 AM – 12:00 PM', 'CSE Department, BCE Bhagalpur')
) AS m(id, event_date, event_time, venue)
WHERE c.id = m.id;

UPDATE public.competitions
SET
  description = 'Perform a live, unamplified street play on Day 1 with 10 to 22 participants in uniform single-coloured kurta and dupatta attire. Presentations are capped at 25 minutes and scored out of 100 marks.',
  updated_at = NOW()
WHERE id = 'nukkad';

UPDATE public.competitions
SET
  description = 'Take the Day 3 stage solo or in a group of 1 to 7 participants. Live vocal performances have a 4-minute maximum duration and are judged out of 100 marks.',
  updated_at = NOW()
WHERE id = 'singing';

COMMIT;
