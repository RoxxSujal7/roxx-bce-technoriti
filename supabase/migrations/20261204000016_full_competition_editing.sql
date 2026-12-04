-- ============================================================================
-- ROXX BCE TECHNORITI 27 — Migration 016: Full Event Editing System
-- Expands public.competitions to store all event metadata (description, prizes,
-- coordinators, cover image, FAQs/rules) and updates manage_competition_update_tx
-- so both admin and super_admin can edit every aspect of every competition.
-- ============================================================================

-- 1. Add full event content & metadata columns to public.competitions
ALTER TABLE public.competitions
  ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS first_prize TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS second_prize TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS third_prize TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS coordinator TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS coordinator_phone TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS cover_img TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS faq_questions TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS faq_answers TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE public.competitions
  DROP CONSTRAINT IF EXISTS chk_competitions_faq_lengths;
ALTER TABLE public.competitions
  ADD CONSTRAINT chk_competitions_faq_lengths
  CHECK (
    cardinality(faq_questions) = cardinality(faq_answers)
    AND cardinality(faq_questions) <= 15
  );

-- 2. Backfill all 26 official competitions from bundled dataset
UPDATE public.competitions SET
  description = 'A 3-day hackathon enforcing a strict cap of 20 AI prompts through a custom portal. Teams progress through Build in Public, Constraint Hackathon, and a final Reverse Hackathon under full AI lockdown.',
  first_prize = '₹3,000',
  second_prize = '₹2,000',
  third_prize = 'Certificate of Excellence',
  coordinator = 'Aniket / Himanshu Vishwas',
  coordinator_phone = '8802632032 / 9128571355',
  cover_img = 'https://images.unsplash.com/photo-1531482615713-2afd69097998?auto=format&fit=crop&w=800&q=80',
  faq_questions = ARRAY['How is the 20-AI-prompt limit enforced?', 'What are the three stages of the hackathon?', 'What are the presentation and submission requirements?']::TEXT[],
  faq_answers = ARRAY['All AI usage must go through the official Technoriti hackathon prompt portal, which logs and caps each team at 20 prompts across the event.', 'Stage 1 is Build in Public, Stage 2 introduces live technical constraints (Constraint Hackathon), and Stage 3 is a Reverse Hackathon under full AI lockdown.', 'Teams must push source code to GitHub and deliver a 5-minute live demo followed by a 2-minute jury Q&A.']::TEXT[]
WHERE id = 'hackathon';

UPDATE public.competitions SET
  description = 'Teams of 2 to 3 share a single computer with no AI permitted. Competitors rotate seats every 10 minutes in relay coding, code blind for 3 minutes with screens off, and fix 5 hidden bugs in the bug hunt.',
  first_prize = '₹3,000',
  second_prize = '₹2,000',
  third_prize = 'Certificate of Excellence',
  coordinator = 'Dev Raj Dev / Anukul Anand',
  coordinator_phone = '9631766064 / 7633072155',
  cover_img = 'https://images.unsplash.com/photo-1515879218367-8466d910aaa4?auto=format&fit=crop&w=800&q=80',
  faq_questions = ARRAY['How does the 10-minute relay rotation work?', 'What happens during the blind coding segment?', 'Which programming languages are supported?']::TEXT[],
  faq_answers = ARRAY['Each team shares one workstation and rotates the active coder every 10 minutes without verbal handoff during the swap.', 'For 3 minutes, monitors are powered off while the active coder writes syntactically valid logic without visual feedback.', 'C, C++, Java, and Python are supported on local lab workstations with zero internet or AI access.']::TEXT[]
WHERE id = 'codechaos';

UPDATE public.competitions SET
  description = 'A fast-paced live quiz played on phones with 15 to 30 seconds per question. Test speed and accuracy across three rounds: rapid fire trivia, guess the output, and spot the bug.',
  first_prize = '₹2,000',
  second_prize = '₹1,000',
  third_prize = 'Certificate of Excellence',
  coordinator = 'Ankit Srivastava / Aakash Bhardwaj',
  coordinator_phone = '6200271610 / 9113490269',
  cover_img = 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?auto=format&fit=crop&w=800&q=80',
  faq_questions = ARRAY['What device is needed to participate?', 'What are the three rounds of the quiz?', 'How are ties broken?']::TEXT[],
  faq_answers = ARRAY['Participants join the live quiz platform on their smartphones; stable campus Wi-Fi will be provided.', 'Round 1 is Rapid Fire CS Trivia, Round 2 is Guess the Output (C/C++/Python/JS snippets), and Round 3 is Spot the Bug.', 'Scoring weights both answer correctness and response speed under the 15–30 second per-question timer.']::TEXT[]
WHERE id = 'codingquiz';

UPDATE public.competitions SET
  description = 'A 3-hour, beginner-friendly Capture The Flag treasure hunt across a safe simulated system. Solve puzzles across cryptography, a web scavenger hunt, and the final boss vault.',
  first_prize = '₹3,000',
  second_prize = '₹2,000',
  third_prize = 'Certificate of Excellence',
  coordinator = 'Dev Raj Dev / Shailendra',
  coordinator_phone = '9631766064 / 7295084407',
  cover_img = 'https://images.unsplash.com/photo-1550751827-4bd374c3f58b?auto=format&fit=crop&w=800&q=80',
  faq_questions = ARRAY['Do I need prior cybersecurity experience to join?', 'What challenge categories are included?', 'Are external scanning tools or brute-forcers allowed?']::TEXT[],
  faq_answers = ARRAY['No prior CTF experience is required—early challenges are beginner-friendly and progressively unlock harder puzzles.', 'Challenges cover classical & modern cryptography, web scavenger hunts, steganography, OSINT, and the final boss vault.', 'Only manual inspection, browser DevTools, and approved decoding utilities are permitted against the isolated CTF environment.']::TEXT[]
WHERE id = 'cyberctf';

UPDATE public.competitions SET
  description = 'Teams of 2 to 5 members fly a fixed-wing RC aircraft across 3 attempts, with a 4-second minimum valid flight. Scoring follows 20 + 2 × (t − 4) plus a +10 bonus for a safe landing.',
  first_prize = '₹3,000',
  second_prize = '₹2,000',
  third_prize = 'Certificate of Excellence',
  coordinator = 'Varun Singh / Deepankar Pandey',
  coordinator_phone = '9334634930 / 9102977705',
  cover_img = 'https://images.unsplash.com/photo-1559136555-9303baea8ebd?auto=format&fit=crop&w=800&q=80',
  faq_questions = ARRAY['What aircraft configurations are permitted?', 'How is the flight score calculated?', 'How many flight attempts does each team get?']::TEXT[],
  faq_answers = ARRAY['Fixed-wing electric RC aircraft built by the team using foam board, balsa, or depron with standard 2.4 GHz radio transmitters.', 'Valid flights must stay airborne at least 4 seconds. Score = 20 + 2 × (t − 4), plus a +10 bonus for an intact safe landing.', 'Each team receives up to 3 flight attempts; the highest single attempt score determines the leaderboard.']::TEXT[]
WHERE id = 'rcplane';

UPDATE public.competitions SET
  description = 'Teams of 2 to 4 build a fully autonomous bot fitting inside a 20 cm cube with a 12 V max supply. Across 2 rounds, final score equals completion time plus penalties, and the lowest score wins.',
  first_prize = '₹3,000',
  second_prize = '₹2,000',
  third_prize = 'Certificate of Excellence',
  coordinator = 'Manish Kumar / Saurav Singh',
  coordinator_phone = '9523338938 / 8340488701',
  cover_img = 'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=800&q=80',
  faq_questions = ARRAY['What are the bot dimension and voltage limits?', 'Is wireless or manual control allowed?', 'How are wall touches or resets penalized?']::TEXT[],
  faq_answers = ARRAY['Bots must fit strictly within a 20 cm × 20 cm × 20 cm cube and operate on a maximum 12 V DC onboard battery supply.', 'No—bots must be 100% autonomous using onboard microcontrollers and sensors (IR, ultrasonic, ToF, or encoders).', 'Time penalties are added for manual interventions or checkpoint resets; the lowest combined time + penalty score across 2 rounds wins.']::TEXT[]
WHERE id = 'mazesolver';

UPDATE public.competitions SET
  description = 'Teams of 2 to 4 navigate a wired or wireless rover over arena hurdles in the shortest time. Bots must stay within 25 × 25 × 15 cm, 3 kg weight, and 18 V maximum power.',
  first_prize = '₹3,000',
  second_prize = '₹2,000',
  third_prize = 'Certificate of Excellence',
  coordinator = 'Ashish Kumar / Suraj Kumar',
  coordinator_phone = '7903456789 / 9876543210',
  cover_img = 'https://images.unsplash.com/photo-1581092580497-e0d23cbdf1dc?auto=format&fit=crop&w=800&q=80',
  faq_questions = ARRAY['What are the rover size, weight, and voltage limits?', 'What obstacles are on the hurdle track?', 'Are wired bots allowed?']::TEXT[],
  faq_answers = ARRAY['Maximum footprint 25 cm × 25 cm × 15 cm, maximum weight 3 kg, and maximum supply voltage of 18 V DC.', 'Expect inclines, speed breakers, sand/gravel patches, seesaw bridges, narrow planks, and hairpin turns.', 'Yes, both wired (minimum 5 m slack tether) and wireless 2.4 GHz rovers are permitted.']::TEXT[]
WHERE id = 'hurdlemania';

UPDATE public.competitions SET
  description = 'Build a fully autonomous line-following robot with no remote control; completion time breaks ties. Round 1 elimination runs on an 8×8 ft arena (5 checkpoints, 40 marks), and the Final runs on a 10×10 or 12×12 ft arena (8 checkpoints, 55 marks).',
  first_prize = '₹3,000',
  second_prize = '₹2,000',
  third_prize = 'Certificate of Excellence',
  coordinator = 'Manish Kumar / Saurav Singh',
  coordinator_phone = '9523338938 / 8340488701',
  cover_img = 'https://images.unsplash.com/photo-1553406830-ef2513450d76?auto=format&fit=crop&w=800&q=80',
  faq_questions = ARRAY['How is scoring split between checkpoints and technical design?', 'What arena sizes are used in Round 1 and the Final?', 'Can microcontrollers like Arduino or ESP32 be used?']::TEXT[],
  faq_answers = ARRAY['Round 1 evaluates 5 checkpoints (40 marks). The Final awards 5 marks per checkpoint across 8 checkpoints plus 15 technical marks (55 marks total), with completion time breaking ties.', 'Round 1 elimination uses an 8×8 ft track; the Final uses a 10×10 or 12×12 ft high-speed track with sharp curves and intersections.', 'Yes, any autonomous onboard microcontroller (Arduino, STM32, ESP32, RP2040) with IR or camera arrays is allowed. No remote control.']::TEXT[]
WHERE id = 'linefollower';

UPDATE public.competitions SET
  description = 'Teams of 2 to 4 members design, wire, and code a working hardware prototype in 2 hours using the supplied circuit box (Arduino Uno, sensors, motors) and their own laptops. Entries are evaluated out of 100 marks.',
  first_prize = '₹3,000',
  second_prize = '₹2,000',
  third_prize = 'Certificate of Excellence',
  coordinator = 'Ranjan Kumar / Gaurav Kumar',
  coordinator_phone = '8210355418 / 9341490218',
  cover_img = 'https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&w=800&q=80',
  faq_questions = ARRAY['What hardware components are supplied?', 'What should participants bring?', 'How are prototypes evaluated out of 100 marks?']::TEXT[],
  faq_answers = ARRAY['Organizers provide a standardized circuit kit containing an Arduino Uno, breadboard, jumper wires, sensors, and motor/actuator modules.', 'Teams must bring at least one laptop with Arduino IDE installed and USB programming cable.', 'Judging (100 marks) covers circuit accuracy, clean firmware logic, problem-solving effectiveness, and live working demonstration.']::TEXT[]
WHERE id = 'circuitinnovators';

UPDATE public.competitions SET
  description = 'Open to teams of 2 from all branches across four timed stages: R1 30-MCQ quiz (25 min, top 10–12 advance), R2 coding and plotting (40 min, 5 tasks, top 8 advance), R3 simulation (40 min, top 5 advance), and the 30-minute Final.',
  first_prize = '₹3,000',
  second_prize = '₹2,000',
  third_prize = 'Certificate of Excellence',
  coordinator = 'Priyanshu / Rohit Kumar',
  coordinator_phone = '7890123456 / 8901234567',
  cover_img = 'https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=800&q=80',
  faq_questions = ARRAY['Who can participate in the MATLAB Challenge?', 'What are the four timed elimination stages?', 'Which MATLAB version and toolboxes are provided?']::TEXT[],
  faq_answers = ARRAY['Open to teams of up to 2 students across all engineering branches.', 'R1: 30-MCQ screening (25 min); R2: 5 coding & plotting tasks (40 min); R3: Simulink system modeling (40 min); Final: 30-min engineering challenge.', 'Licensed MATLAB & Simulink workstations with Control System and Signal Processing toolboxes are provided in the lab.']::TEXT[]
WHERE id = 'matlab';

UPDATE public.competitions SET
  description = 'Teams of 2 to 4 field custom bots weighing up to 7 kg in a single-elimination bracket. Each match runs 10 minutes across two 300-second halves.',
  first_prize = '₹3,000',
  second_prize = '₹2,000',
  third_prize = 'Certificate of Excellence',
  coordinator = 'Md. Aman Ansari / Madan Kumar Jha',
  coordinator_phone = '9546684329 / 7360983955',
  cover_img = 'https://images.unsplash.com/photo-1561557944-6e7860d1a7eb?auto=format&fit=crop&w=800&q=80',
  faq_questions = ARRAY['What are the soccer bot weight and dimension limits?', 'What is the match duration and tournament format?', 'Are ball-grabbing or suction mechanisms allowed?']::TEXT[],
  faq_answers = ARRAY['Maximum bot weight is 7 kg; bots must fit standard arena dimensions and operate safely on wired or 2.4 GHz wireless control.', 'Single-elimination knockout bracket with 10-minute matches (two 300-second halves) and golden-goal tiebreakers.', 'Pushing, dribbling wedges, and mechanical kickers are allowed; full ball entrapment or suction is prohibited.']::TEXT[]
WHERE id = 'robosoccer';

UPDATE public.competitions SET
  description = 'Teams of 2 to 4 build combat bots within a 30 cm cube and 5 kg weight limit. Matches run best of 3 rounds with the goal of pushing the opponent out of the ring.',
  first_prize = '₹3,000',
  second_prize = '₹2,000',
  third_prize = 'Certificate of Excellence',
  coordinator = 'Shubham Thakur / Vinit Kumar',
  coordinator_phone = '9166344621 / 8302534925',
  cover_img = 'https://images.unsplash.com/photo-1485827404703-89b55fcc595e?auto=format&fit=crop&w=800&q=80',
  faq_questions = ARRAY['What are the size and weight limits for Robo Sumo?', 'How are matches won?', 'What weapons or attachments are allowed?']::TEXT[],
  faq_answers = ARRAY['Bots must fit inside a 30 cm × 30 cm × 30 cm cube at match start and weigh at most 5 kg.', 'Matches are best of 3 rounds; a round is won by pushing or flipping the opponent bot completely outside the dohyo ring.', 'Wedges, scoops, and pushing blades are permitted; destructive projectile, flame, liquid, or RF-jamming mechanisms are banned.']::TEXT[]
WHERE id = 'robosumo';

UPDATE public.competitions SET
  description = 'Build a model bridge spanning a 60 cm clear gap within 3 hours using organizer-provided materials. Bridges are load-tested until failure and scored out of 100 based on structural efficiency (load divided by mass).',
  first_prize = '₹3,000',
  second_prize = '₹2,000',
  third_prize = 'Certificate of Excellence',
  coordinator = 'Aman Kumar / Vivek Sharma',
  coordinator_phone = '9334567812 / 8210987654',
  cover_img = 'https://images.unsplash.com/photo-1545558014-8692077e9b5c?auto=format&fit=crop&w=800&q=80',
  faq_questions = ARRAY['What clear span and build time are allotted?', 'Are construction materials provided on-site?', 'How is structural efficiency scored?']::TEXT[],
  faq_answers = ARRAY['Bridges must span a 60 cm clear gap and be constructed on-site within the 3-hour build window.', 'Yes, standardized wooden sticks and adhesive are supplied at the start of the build phase.', 'Bridges are load-tested to failure and scored out of 100 using structural efficiency (maximum load sustained divided by bridge self-weight).']::TEXT[]
WHERE id = 'bridgeit';

UPDATE public.competitions SET
  description = 'Construct the tallest free-standing tower between 80 and 150 cm within 90 minutes. Towers are scored out of 100 marks after surviving a 60-second stability hold and carrying a 250 g top load for 30 seconds.',
  first_prize = '₹2,500',
  second_prize = '₹1,500',
  third_prize = 'Certificate of Excellence',
  coordinator = 'Md. Danish / Saurabh Kumar',
  coordinator_phone = '8765432109 / 9876123450',
  cover_img = 'https://images.unsplash.com/photo-1504307651254-35680f356dfd?auto=format&fit=crop&w=800&q=80',
  faq_questions = ARRAY['What are the height requirements and time limit?', 'What stability tests must the tower pass?', 'Are external fasteners permitted?']::TEXT[],
  faq_answers = ARRAY['Towers must be free-standing between 80 cm and 150 cm tall and completed within 90 minutes.', 'Each tower must survive a 60-second free-standing hold and support a 250 g top load for 30 seconds without collapse.', 'Only organizer-provided materials may be used; no external pins, tape, or anchors to the floor are allowed.']::TEXT[]
WHERE id = 'buildit';

UPDATE public.competitions SET
  description = 'Design a multi-storey frame structure (3 storeys suggested) to withstand 4 shake levels on a calibrated shake table. Models carry a 250 to 500 g roof load and are scored out of 100 marks.',
  first_prize = '₹3,000',
  second_prize = '₹2,000',
  third_prize = 'Certificate of Excellence',
  coordinator = 'Aman Kumar / Md. Danish',
  coordinator_phone = '9334567812 / 8765432109',
  cover_img = 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=800&q=80',
  faq_questions = ARRAY['How is the seismic test conducted?', 'What roof load must the model carry?', 'What structural features score best?']::TEXT[],
  faq_answers = ARRAY['Models are mounted on a calibrated shake table and subjected to 4 progressive shake intensity levels.', 'Structures must support a 250 g to 500 g roof dead load throughout the shaking sequence.', 'Judging (100 marks) rewards lateral bracing efficiency, storey drift resistance, survival through Level 4, and mass economy.']::TEXT[]
WHERE id = 'seismicsurvivor';

UPDATE public.competitions SET
  description = 'Engineering analysis and physical modeling challenge focused on tectonic plate dynamics, soil liquefaction, slope stability, and disaster-resilient civil infrastructure.',
  first_prize = '₹2,500',
  second_prize = '₹1,500',
  third_prize = 'Certificate of Excellence',
  coordinator = 'Vivek Sharma / Saurabh Kumar',
  coordinator_phone = '8210987654 / 9876123450',
  cover_img = 'https://images.unsplash.com/photo-1497435334941-8c899ee9e8e9?auto=format&fit=crop&w=800&q=80',
  faq_questions = ARRAY['What topics does GEO-STRUCT cover?', 'What is the format of the competition?', 'Do teams need to bring pre-built models?']::TEXT[],
  faq_answers = ARRAY['Plate boundary dynamics, landslide & slope stabilization, foundation mitigation against liquefaction, and disaster-resilient planning.', 'Teams analyze a real-world geotechnical disaster scenario and build/defend a stabilizing foundation or mitigation model.', 'Base modeling supplies and problem dossiers are provided on-site; teams may bring scientific calculators and drafting tools.']::TEXT[]
WHERE id = 'geostruct';

UPDATE public.competitions SET
  description = 'Teams of 3 to 4 fabricate a custom electric propulsion rig powered by at most a 4S LiPo battery. Rigs undergo static load-cell thrust testing with a mandatory signal-loss failsafe.',
  first_prize = '₹3,000',
  second_prize = '₹2,000',
  third_prize = 'Certificate of Excellence',
  coordinator = 'Nitish Kumar / Deepak Verma',
  coordinator_phone = '9123456789 / 7890564321',
  cover_img = 'https://images.unsplash.com/photo-1517976487492-5750f3195933?auto=format&fit=crop&w=800&q=80',
  faq_questions = ARRAY['What battery and motor limits apply?', 'How is thrust measured?', 'Why is a signal-loss failsafe mandatory?']::TEXT[],
  faq_answers = ARRAY['Electric brushless/ducted fan propulsion rigs powered by a maximum 4S (14.8 V nominal) LiPo battery pack.', 'Rigs are clamped to a calibrated static load-cell test stand to record peak and sustained thrust (in grams/Newtons) and thrust-to-weight efficiency.', 'For arena safety, the receiver/ESC must automatically cut throttle to zero within 1 second if transmitter signal is lost.']::TEXT[]
WHERE id = 'rcthrust';

UPDATE public.competitions SET
  description = 'Teams of 1 to 2 compete across 3 CAD rounds lasting 45, 90, and 120 minutes. All part modeling, assemblies, and drawings are created strictly on on-site CAD lab workstations.',
  first_prize = '₹3,000',
  second_prize = '₹2,000',
  third_prize = 'Certificate of Excellence',
  coordinator = 'Vikash Singh / Ravi Ranjan',
  coordinator_phone = '7654321098 / 8901234578',
  cover_img = 'https://images.unsplash.com/photo-1581092335397-9583fe92d232?auto=format&fit=crop&w=800&q=80',
  faq_questions = ARRAY['Can participants bring their own laptops or pre-made templates?', 'What do the 3 CAD rounds test?', 'How are submissions evaluated?']::TEXT[],
  faq_answers = ARRAY['No—all modeling, assemblies, and engineering drawings must be created strictly on the on-site CAD lab workstations.', 'Round 1 (45 min): parametric part modeling; Round 2 (90 min): multi-part mechanical assembly & mates; Round 3 (120 min): complex mechanism design & GD&T drawings.', 'Scored on dimensional accuracy, fully defined sketches, verified mass properties, zero interference, and completion time.']::TEXT[]
WHERE id = 'solidworks';

UPDATE public.competitions SET
  description = 'Begins with a 20-minute written elimination of 30 questions to shortlist finalists. Qualifiers advance to KBC-style themed stage rounds spanning 9 teams and 8 rounds with a progressive elimination funnel.',
  first_prize = '₹3,000',
  second_prize = '₹2,000',
  third_prize = 'Certificate of Excellence',
  coordinator = 'Adarsh Raj / Swati Priya',
  coordinator_phone = '8210987644 / 9431234590',
  cover_img = 'https://images.unsplash.com/photo-1606326608606-aa0b62935f2b?auto=format&fit=crop&w=800&q=80',
  faq_questions = ARRAY['How do teams qualify for the stage rounds?', 'What topics are covered in the quiz?', 'Are electronic devices allowed?']::TEXT[],
  faq_answers = ARRAY['All registered teams take a 20-minute written prelims of 30 questions; top-scoring teams advance to the KBC-style themed stage rounds.', 'Science & technology milestones, history, current affairs, literature, pop culture, and visual/audio connect rounds.', 'Strictly no smartphones, smartwatches, or reference materials are permitted during prelims or stage finals.']::TEXT[]
WHERE id = 'quiz';

UPDATE public.competitions SET
  description = 'Debate the motion ''Development vs Environment Protection'' with 4 participants per side. Competitors progress from a preliminary round into a cross-questioning round, where the top 2 speakers from each side win.',
  first_prize = '₹2,500',
  second_prize = '₹1,500',
  third_prize = 'Certificate of Excellence',
  coordinator = 'Ananya Kumari / Aditya Prakash',
  coordinator_phone = '9123456711 / 8210987611',
  cover_img = 'https://images.unsplash.com/photo-1475721027785-f74eccf877e2?auto=format&fit=crop&w=800&q=80',
  faq_questions = ARRAY['What is the debate motion and structure?', 'How are winners selected?', 'What languages are permitted?']::TEXT[],
  faq_answers = ARRAY['Motion: ''Development vs Environment Protection''. A preliminary constructive speaking round is followed by an intense cross-questioning round.', 'Judges evaluate factual depth, logical structure, rebuttal sharpness, and delivery to crown the top 2 speakers from each side.', 'Participants may speak in English or Hindi with clear parliamentary decorum.']::TEXT[]
WHERE id = 'debate';

UPDATE public.competitions SET
  description = 'Perform a live, unamplified street play on Day 2 with 10 to 22 participants in uniform single-coloured kurta and dupatta attire. Presentations are capped at 25 minutes and scored out of 100 marks.',
  first_prize = '₹3,000',
  second_prize = '₹2,000',
  third_prize = 'Certificate of Excellence',
  coordinator = 'Prashant Kumar / Shreya Raj',
  coordinator_phone = '9431234568 / 8765432101',
  cover_img = 'https://images.unsplash.com/photo-1460723237483-7a6dc9d0b212?auto=format&fit=crop&w=800&q=80',
  faq_questions = ARRAY['What are the dress code and amplification rules?', 'What is the time limit and team size?', 'How are performances scored?']::TEXT[],
  faq_answers = ARRAY['Performances must be completely unamplified (no microphones/speakers; acoustic percussion like dholak/dafli allowed) in uniform single-coloured kurta and dupatta attire.', 'Maximum duration is 25 minutes including entry and exit. Online team registration supports 6–20 members (troupes up to 22 accommodated on-site).', 'Judged out of 100 marks on social message impact, voice projection, synchronization, energy, and script originality.']::TEXT[]
WHERE id = 'nukkad';

UPDATE public.competitions SET
  description = 'Take the Day 2 stage solo or in a group of 1 to 7 participants. Live vocal performances have a 4-minute maximum duration and are judged out of 100 marks.',
  first_prize = '₹2,500',
  second_prize = '₹1,500',
  third_prize = 'Certificate of Excellence',
  coordinator = 'Ritik Raj / Shreya Raj',
  coordinator_phone = '9876543212 / 8765432101',
  cover_img = 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=800&q=80',
  faq_questions = ARRAY['Can I perform with a karaoke track or live instrument?', 'What is the maximum performance time?', 'How are entries judged?']::TEXT[],
  faq_answers = ARRAY['Yes, clean karaoke backing tracks (submitted in MP3/WAV prior to the slot) or one acoustic accompaniment instrument are allowed; vocals must be live.', 'Strictly 4 minutes maximum including stage setup/soundcheck.', 'Scored out of 100 marks on pitch & sur, rhythm/taal, voice modulation, stage presence, and song selection.']::TEXT[]
WHERE id = 'singing';

UPDATE public.competitions SET
  description = 'Present a solo or group choreography of up to 7 participants on Day 3. Performances run up to 4 minutes and are evaluated out of 100 marks.',
  first_prize = '₹2,500',
  second_prize = '₹1,500',
  third_prize = 'Certificate of Excellence',
  coordinator = 'Tanya Singh / Prashant Kumar',
  coordinator_phone = '8901234599 / 9431234568',
  cover_img = 'https://images.unsplash.com/photo-1508700929628-666bc8bd84ea?auto=format&fit=crop&w=800&q=80',
  faq_questions = ARRAY['What dance styles are allowed?', 'How should audio tracks be submitted?', 'What is the judging rubric?']::TEXT[],
  faq_answers = ARRAY['Classical, contemporary, hip-hop, folk, fusion, and freestyle solo or group choreographies (up to 7 performers).', 'Teams must submit their edited MP3 audio track (max 4 minutes) at the cultural desk 2 hours before the event.', 'Evaluated out of 100 marks on choreography, synchronization, expressions, energy, and costume/stage utilization.']::TEXT[]
WHERE id = 'dancing';

UPDATE public.competitions SET
  description = 'Compete in mobile squad battle royale matches under Mechanical E-Sports. Coordinate rotations, finishes, and Booyah! placements to top the squad leaderboard.',
  first_prize = 'Squad: ₹3,000',
  second_prize = 'Squad: ₹2,000',
  third_prize = 'MVP: ₹1,000',
  coordinator = 'Dev Raj Dev / Ratan Kumar',
  coordinator_phone = '9631766064 / 9142750917',
  cover_img = 'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=800&q=80',
  faq_questions = ARRAY['Are emulators, iPads, or triggers allowed?', 'What maps are played?', 'How is leaderboard scoring calculated?']::TEXT[],
  faq_answers = ARRAY['Strictly mobile smartphones only (Android / iOS). Emulators, PC clients, tablets, and external macro triggers are strictly banned.', 'Bermuda, Purgatory, and Kalahari across qualifier lobbies and grand finals.', 'Standard battle royale esports points: Placement points plus 1 point per finish.']::TEXT[]
WHERE id = 'freefire';

UPDATE public.competitions SET
  description = 'Squad up for mobile battle royale qualifiers under Mechanical E-Sports. Top 20 squads from the qualifier lobbies advance to the championship finals.',
  first_prize = 'Squad: ₹3,000',
  second_prize = 'Squad: ₹2,000',
  third_prize = 'MVP: ₹1,000',
  coordinator = 'Ratan Kumar / Nitish Kumar',
  coordinator_phone = '9142750917 / 9123456789',
  cover_img = 'https://images.unsplash.com/photo-1593305841991-05c297ba4575?auto=format&fit=crop&w=800&q=80',
  faq_questions = ARRAY['How do squads qualify for the BGMI finals?', 'What device and anti-cheat rules apply?', 'Which maps are included in the rotation?']::TEXT[],
  faq_answers = ARRAY['All registered 4-player squads compete in qualifier lobbies; the top 20 squads advance to the multi-map championship finals.', 'Only mobile phones are permitted (no emulators, iPads, or GFX/cheat tools). Players must use their registered in-game IDs.', 'Erangel, Miramar, and Sanhok (Squad TPP).']::TEXT[]
WHERE id = 'bgmi';

UPDATE public.competitions SET
  description = 'Test your tactical calculation in an individual online rapid 10+0 tournament hosted on Chess.com. Fair play rules strictly prohibit engine assistance or secondary screens.',
  first_prize = '₹2,000',
  second_prize = '₹1,000',
  third_prize = 'Certificate of Excellence',
  coordinator = 'Sumit Kumar / Rahul Anand',
  coordinator_phone = '7856341290 / 9431876523',
  cover_img = 'https://images.unsplash.com/photo-1529699211952-734e80c4d42b?auto=format&fit=crop&w=800&q=80',
  faq_questions = ARRAY['What time control and format are used?', 'What account is required?', 'How is fair play enforced?']::TEXT[],
  faq_answers = ARRAY['Individual Rapid 10+0 (10 minutes per player, zero increment) Swiss / Arena rounds leading to top-board knockouts.', 'Participants must compete with an active, verified Chess.com account registered prior to round start.', 'Chess.com fair-play detection and proctor monitoring strictly prohibit chess engines, opening books, or secondary screens.']::TEXT[]
WHERE id = 'chesscom';

-- 3. Update manage_competition_update_tx for full event editing by admin & super_admin
CREATE OR REPLACE FUNCTION public.manage_competition_update_tx(
  p_actor_id UUID,
  p_competition_id TEXT,
  p_updates JSONB
)
RETURNS public.competitions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor public.profiles%ROWTYPE;
  v_comp public.competitions%ROWTYPE;
  v_has_fee BOOLEAN := COALESCE(p_updates ? 'fee_inr', false) OR COALESCE(p_updates ? 'fee_type', false);
  v_fee INTEGER;
  v_fee_type TEXT;
  v_title TEXT;
  v_category TEXT;
  v_category_id TEXT;
  v_description TEXT;
  v_min_team INTEGER;
  v_max_team INTEGER;
  v_prize_pool TEXT;
  v_first_prize TEXT;
  v_second_prize TEXT;
  v_third_prize TEXT;
  v_venue TEXT;
  v_event_date TEXT;
  v_event_time TEXT;
  v_coordinator TEXT;
  v_coordinator_phone TEXT;
  v_cover_img TEXT;
  v_faq_questions TEXT[];
  v_faq_answers TEXT[];
BEGIN
  IF p_actor_id IS NULL OR NULLIF(trim(COALESCE(p_competition_id, '')), '') IS NULL OR p_updates IS NULL THEN
    RAISE EXCEPTION 'Invalid competition update arguments' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_actor FROM public.profiles WHERE id = p_actor_id;
  IF NOT FOUND OR v_actor.is_active = false OR v_actor.role NOT IN ('admin', 'super_admin') THEN
    RAISE EXCEPTION 'Forbidden: active admin or super_admin required' USING ERRCODE = '42501';
  END IF;

  IF v_has_fee AND v_actor.role <> 'super_admin' THEN
    RAISE EXCEPTION 'Forbidden: only super_admin can modify competition fees' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_comp FROM public.competitions WHERE id = trim(p_competition_id) FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Competition not found: %', trim(p_competition_id) USING ERRCODE = 'P0002';
  END IF;

  IF p_updates ? 'fee_inr' THEN
    v_fee := (p_updates ->> 'fee_inr')::INTEGER;
    IF v_fee < 0 OR v_fee > 25000 THEN
      RAISE EXCEPTION 'fee_inr out of allowed bounds' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'fee_type' THEN
    v_fee_type := p_updates ->> 'fee_type';
    IF v_fee_type NOT IN ('per_member', 'per_team') THEN
      RAISE EXCEPTION 'Invalid fee_type' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'title' THEN
    v_title := trim(COALESCE(p_updates ->> 'title', ''));
    IF char_length(v_title) < 2 OR char_length(v_title) > 160 THEN
      RAISE EXCEPTION 'title must be 2 to 160 characters' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'category' THEN
    v_category := trim(COALESCE(p_updates ->> 'category', ''));
    IF char_length(v_category) < 2 OR char_length(v_category) > 80 THEN
      RAISE EXCEPTION 'category must be 2 to 80 characters' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'category_id' THEN
    v_category_id := trim(COALESCE(p_updates ->> 'category_id', ''));
    IF v_category_id NOT IN ('coding', 'robotics', 'design', 'cultural', 'gaming') THEN
      RAISE EXCEPTION 'Invalid category_id' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'description' THEN
    v_description := trim(COALESCE(p_updates ->> 'description', ''));
    IF char_length(v_description) < 5 OR char_length(v_description) > 3000 THEN
      RAISE EXCEPTION 'description must be 5 to 3000 characters' USING ERRCODE = '22023';
    END IF;
  END IF;

  v_min_team := CASE
    WHEN p_updates ? 'min_team_size' THEN (p_updates ->> 'min_team_size')::INTEGER
    ELSE v_comp.min_team_size
  END;
  v_max_team := CASE
    WHEN p_updates ? 'max_team_size' THEN (p_updates ->> 'max_team_size')::INTEGER
    ELSE v_comp.max_team_size
  END;
  IF v_min_team < 1 OR v_min_team > 25 OR v_max_team < 1 OR v_max_team > 25 OR v_max_team < v_min_team THEN
    RAISE EXCEPTION 'Team size limits must satisfy 1 <= min_team_size <= max_team_size <= 25' USING ERRCODE = '22023';
  END IF;

  IF p_updates ? 'prize_pool' THEN
    v_prize_pool := trim(COALESCE(p_updates ->> 'prize_pool', ''));
    IF char_length(v_prize_pool) < 1 OR char_length(v_prize_pool) > 120 THEN
      RAISE EXCEPTION 'prize_pool must be 1 to 120 characters' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'first_prize' THEN
    v_first_prize := trim(COALESCE(p_updates ->> 'first_prize', ''));
    IF char_length(v_first_prize) > 160 THEN
      RAISE EXCEPTION 'first_prize must be at most 160 characters' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'second_prize' THEN
    v_second_prize := trim(COALESCE(p_updates ->> 'second_prize', ''));
    IF char_length(v_second_prize) > 160 THEN
      RAISE EXCEPTION 'second_prize must be at most 160 characters' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'third_prize' THEN
    v_third_prize := trim(COALESCE(p_updates ->> 'third_prize', ''));
    IF char_length(v_third_prize) > 160 THEN
      RAISE EXCEPTION 'third_prize must be at most 160 characters' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'venue' THEN
    v_venue := trim(COALESCE(p_updates ->> 'venue', ''));
    IF char_length(v_venue) < 2 OR char_length(v_venue) > 160 THEN
      RAISE EXCEPTION 'venue must be 2 to 160 characters' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'event_date' THEN
    v_event_date := trim(COALESCE(p_updates ->> 'event_date', ''));
    IF char_length(v_event_date) < 2 OR char_length(v_event_date) > 80 THEN
      RAISE EXCEPTION 'event_date must be 2 to 80 characters' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'event_time' THEN
    v_event_time := trim(COALESCE(p_updates ->> 'event_time', ''));
    IF char_length(v_event_time) < 2 OR char_length(v_event_time) > 40 THEN
      RAISE EXCEPTION 'event_time must be 2 to 40 characters' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'coordinator' THEN
    v_coordinator := trim(COALESCE(p_updates ->> 'coordinator', ''));
    IF char_length(v_coordinator) > 160 THEN
      RAISE EXCEPTION 'coordinator must be at most 160 characters' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'coordinator_phone' THEN
    v_coordinator_phone := trim(COALESCE(p_updates ->> 'coordinator_phone', ''));
    IF char_length(v_coordinator_phone) > 80 THEN
      RAISE EXCEPTION 'coordinator_phone must be at most 80 characters' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'cover_img' THEN
    v_cover_img := trim(COALESCE(p_updates ->> 'cover_img', ''));
    IF char_length(v_cover_img) > 500 THEN
      RAISE EXCEPTION 'cover_img must be at most 500 characters' USING ERRCODE = '22023';
    END IF;
    IF char_length(v_cover_img) > 0 AND v_cover_img !~ '^(https?://|/)' THEN
      RAISE EXCEPTION 'cover_img must start with http://, https://, or /' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF (p_updates ? 'faq_questions') OR (p_updates ? 'faq_answers') THEN
    IF NOT (p_updates ? 'faq_questions' AND p_updates ? 'faq_answers')
       OR jsonb_typeof(p_updates -> 'faq_questions') <> 'array'
       OR jsonb_typeof(p_updates -> 'faq_answers') <> 'array' THEN
      RAISE EXCEPTION 'faq_questions and faq_answers must both be JSON arrays' USING ERRCODE = '22023';
    END IF;

    SELECT COALESCE(ARRAY_AGG(trim(x) ORDER BY ord), ARRAY[]::TEXT[])
    INTO v_faq_questions
    FROM jsonb_array_elements_text(p_updates -> 'faq_questions') WITH ORDINALITY AS t(x, ord);

    SELECT COALESCE(ARRAY_AGG(trim(x) ORDER BY ord), ARRAY[]::TEXT[])
    INTO v_faq_answers
    FROM jsonb_array_elements_text(p_updates -> 'faq_answers') WITH ORDINALITY AS t(x, ord);

    IF cardinality(v_faq_questions) <> cardinality(v_faq_answers) OR cardinality(v_faq_questions) > 15 THEN
      RAISE EXCEPTION 'faq_questions and faq_answers must have equal length (max 15)' USING ERRCODE = '22023';
    END IF;

    IF EXISTS (SELECT 1 FROM unnest(v_faq_questions) q WHERE char_length(q) < 2 OR char_length(q) > 300)
       OR EXISTS (SELECT 1 FROM unnest(v_faq_answers) a WHERE char_length(a) < 2 OR char_length(a) > 1500) THEN
      RAISE EXCEPTION 'Each FAQ question (2..300 chars) and answer (2..1500 chars) must be non-empty' USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.competitions
  SET is_active = CASE WHEN p_updates ? 'is_active' THEN (p_updates ->> 'is_active')::BOOLEAN ELSE is_active END,
      title = CASE WHEN p_updates ? 'title' THEN v_title ELSE title END,
      category = CASE WHEN p_updates ? 'category' THEN v_category ELSE category END,
      category_id = CASE WHEN p_updates ? 'category_id' THEN v_category_id ELSE category_id END,
      description = CASE WHEN p_updates ? 'description' THEN v_description ELSE description END,
      min_team_size = v_min_team,
      max_team_size = v_max_team,
      prize_pool = CASE WHEN p_updates ? 'prize_pool' THEN v_prize_pool ELSE prize_pool END,
      first_prize = CASE WHEN p_updates ? 'first_prize' THEN v_first_prize ELSE first_prize END,
      second_prize = CASE WHEN p_updates ? 'second_prize' THEN v_second_prize ELSE second_prize END,
      third_prize = CASE WHEN p_updates ? 'third_prize' THEN v_third_prize ELSE third_prize END,
      venue = CASE WHEN p_updates ? 'venue' THEN v_venue ELSE venue END,
      event_date = CASE WHEN p_updates ? 'event_date' THEN v_event_date ELSE event_date END,
      event_time = CASE WHEN p_updates ? 'event_time' THEN v_event_time ELSE event_time END,
      coordinator = CASE WHEN p_updates ? 'coordinator' THEN v_coordinator ELSE coordinator END,
      coordinator_phone = CASE WHEN p_updates ? 'coordinator_phone' THEN v_coordinator_phone ELSE coordinator_phone END,
      cover_img = CASE WHEN p_updates ? 'cover_img' THEN v_cover_img ELSE cover_img END,
      faq_questions = CASE WHEN p_updates ? 'faq_questions' THEN v_faq_questions ELSE faq_questions END,
      faq_answers = CASE WHEN p_updates ? 'faq_answers' THEN v_faq_answers ELSE faq_answers END,
      fee_inr = CASE WHEN p_updates ? 'fee_inr' THEN v_fee ELSE fee_inr END,
      fee_type = CASE WHEN p_updates ? 'fee_type' THEN v_fee_type ELSE fee_type END
  WHERE id = v_comp.id
  RETURNING * INTO v_comp;

  INSERT INTO public.audit_logs (actor_id, actor_role, action, target_table, target_id, details)
  VALUES (
    p_actor_id,
    v_actor.role,
    'COMPETITION_UPDATED',
    'competitions',
    v_comp.id,
    p_updates
  );

  RETURN v_comp;
END;
$$;

REVOKE ALL ON FUNCTION public.manage_competition_update_tx(UUID, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.manage_competition_update_tx(UUID, TEXT, JSONB) TO service_role;
