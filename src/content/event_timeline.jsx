const PUBLIC_URL = process.env.PUBLIC_URL || "";

export const branches = [
  { key: "all", label: "All" },
  { key: "ece", label: "ECE" },
  { key: "cse", label: "CSE" },
  { key: "ee", label: "EE" },
  { key: "civil", label: "Civil" },
  { key: "mech", label: "Mechanical" },
  { key: "cultural", label: "Cultural" },
];

export const timelineEvents = [
  // ECE (6)
  {
    branch: "ece",
    year: "ECE 1",
    title: "Line Follower Robo-Race",
    description:
      "Build a fully autonomous line-following robot with no remote control; completion time breaks ties. Round 1 elimination runs on an 8x8 ft arena (5 checkpoints, 40 marks), and the Final runs on a 10x10 or 12x12 ft arena (8 checkpoints, 55 marks) with 5 marks per checkpoint and 15 technical marks.",
    badge: "ECE · Day 2 · 2:00 PM – 6:00 PM · ECE Department",
    image: `${PUBLIC_URL}/timeline/ece.svg`,
    link: "#/events",
  },
  {
    branch: "ece",
    year: "ECE 2",
    title: "Circuit Innovators Challenge",
    description:
      "Teams of 4 members design, wire, and code a working hardware prototype in 2 hours using the supplied circuit box (Arduino Uno, sensors, motors) and their own laptops. Entries are evaluated out of 100 marks for 1st, 2nd, and 3rd place.",
    badge: "ECE · Day 3 · 10:00 AM – 12:00 PM · ECE Department",
    image: `${PUBLIC_URL}/timeline/ece.svg`,
    link: "#/events",
  },
  {
    branch: "ece",
    year: "ECE 3",
    title: "MATLAB Challenge",
    description:
      "Open to teams of 3 to 4 from all branches across four timed stages: R1 30-MCQ quiz (25 min, top 10–12 advance), R2 coding and plotting (40 min, 5 tasks, top 8 advance), R3 simulation (40 min, top 5 advance), and the 30-minute Final.",
    badge: "ECE · Day 3 · 1:00 PM – 3:00 PM · ECE Department",
    image: `${PUBLIC_URL}/timeline/ece.svg`,
    link: "#/events",
  },
  {
    branch: "ece",
    year: "ECE 4",
    title: "Quiz Competition",
    description:
      "Begins with a 20-minute written elimination of 30 questions to shortlist finalists. Qualifiers advance to KBC-style themed stage rounds spanning 9 teams and 8 rounds with a progressive elimination funnel.",
    badge: "ECE · Day 3 · 3:00 PM – 5:00 PM · ECE Department",
    image: `${PUBLIC_URL}/timeline/ece.svg`,
    link: "#/events",
  },
  {
    branch: "ece",
    year: "ECE 5",
    title: "Robo-War",
    description:
      "Teams of 4 field custom-built combat robots inside an armored knockout arena for 2.5 hours of high-torque head-to-head battles.",
    badge: "ECE · Day 1 · 11:00 AM – 1:30 PM · ECE Department",
    image: `${PUBLIC_URL}/timeline/ece.svg`,
    link: "#/events",
  },
  {
    branch: "ece",
    year: "ECE 6",
    title: "PaintBall and Fun Event",
    description:
      "Teams of 3 to 4 compete in tactical capture-and-elimination paintball skirmishes across obstacle-filled zones during a 2-hour campus arena session.",
    badge: "ECE · Day 1 · 3:00 PM – 5:00 PM · Volleyball Ground",
    image: `${PUBLIC_URL}/timeline/ece.svg`,
    link: "#/events",
  },

  // CSE (4)
  {
    branch: "cse",
    year: "CSE 1",
    title: "The Limited-AI Hackathon",
    description:
      "A 3-day hackathon enforcing a strict cap of 20 AI prompts through a custom portal. Teams progress through Build in Public, Constraint Hackathon, and a final Reverse Hackathon under full AI lockdown.",
    badge: "CSE · Day 2 · 10:00 AM – 4:00 PM · CSE Department",
    image: `${PUBLIC_URL}/timeline/cse.svg`,
    link: "#/events",
  },
  {
    branch: "cse",
    year: "CSE 2",
    title: "Code Chaos",
    description:
      "Teams of 3 share a single computer with no AI permitted. Competitors rotate seats every 10 minutes in relay coding, code blind for 3 minutes with screens off, and fix 5 hidden bugs in the bug hunt.",
    badge: "CSE · Day 2 · 2:00 PM – 5:00 PM · CSE Department",
    image: `${PUBLIC_URL}/timeline/cse.svg`,
    link: "#/events",
  },
  {
    branch: "cse",
    year: "CSE 3",
    title: "The Coding Quiz Challenge",
    description:
      "A fast-paced live quiz played on phones with 15 to 30 seconds per question. Test speed and accuracy across three rounds: rapid fire trivia, guess the output, and spot the bug.",
    badge: "CSE · Day 1 · 11:00 AM – 12:30 PM · CSE Department",
    image: `${PUBLIC_URL}/timeline/cse.svg`,
    link: "#/events",
  },
  {
    branch: "cse",
    year: "CSE 4",
    title: "Cybersecurity Capture The Flag (CTF)",
    description:
      "A 3-hour, beginner-friendly Capture The Flag treasure hunt across a safe simulated system. Solve puzzles across cryptography, a web scavenger hunt, and the final boss vault.",
    badge: "CSE · Day 1 · 2:00 PM – 5:00 PM · CSE Department",
    image: `${PUBLIC_URL}/timeline/cse.svg`,
    link: "#/events",
  },

  // EE (3)
  {
    branch: "ee",
    year: "EE 1",
    title: "The Open Innovation Challenge",
    description:
      "Teams of 2 to 5 present working electrical, hardware, or sustainability prototypes tackling real-world engineering problems across a 2-hour innovation showcase.",
    badge: "EE · Day 3 · 11:00 AM – 1:00 PM · ECE Department",
    image: `${PUBLIC_URL}/timeline/ee.svg`,
    link: "#/events",
  },
  {
    branch: "ee",
    year: "EE 2",
    title: "The Maze Solver",
    description:
      "Teams of 2 to 4 build a fully autonomous bot fitting inside a 20 cm cube with a 12 V max supply. Across 2 rounds, final score equals completion time plus penalties, and the lowest score wins.",
    badge: "EE · Day 1 · 2:00 PM – 4:00 PM · Conference Hall",
    image: `${PUBLIC_URL}/timeline/ee.svg`,
    link: "#/events",
  },
  {
    branch: "ee",
    year: "EE 3",
    title: "Hurdle-Mania: A Robotics Challenge",
    description:
      "Teams of 2 to 4 navigate a wired or wireless rover over arena hurdles in the shortest time. Bots must stay within 25x25x15 cm, 3 kg weight, and 18 V maximum power.",
    badge: "EE · Day 1 · 10:00 AM – 1:00 PM · Main Ground",
    image: `${PUBLIC_URL}/timeline/ee.svg`,
    link: "#/events",
  },

  // Civil (3)
  {
    branch: "civil",
    year: "CIV 1",
    title: "BRIDGE IT — Load Bearing Challenge",
    description:
      "Build a model bridge spanning a 60 cm clear gap using organizer-provided materials. Bridges are load-tested until failure and scored out of 100 based on structural efficiency (load divided by mass).",
    badge: "Civil · Day 1 · 11:00 AM – 1:00 PM · Civil Block",
    image: `${PUBLIC_URL}/timeline/civil.svg`,
    link: "#/events",
  },
  {
    branch: "civil",
    year: "CIV 2",
    title: "BUILD IT — Tower Challenge",
    description:
      "Construct the tallest free-standing tower between 80 and 150 cm. Towers are scored out of 100 marks after surviving a 60-second stability hold and carrying a 250 g top load for 30 seconds.",
    badge: "Civil · Day 2 · 2:00 PM – 4:00 PM · Civil Block",
    image: `${PUBLIC_URL}/timeline/civil.svg`,
    link: "#/events",
  },
  {
    branch: "civil",
    year: "CIV 3",
    title: "SEISMIC SURVIVOR — Earthquake-Proof Building",
    description:
      "Design a multi-storey frame structure (3 storeys suggested) to withstand 4 shake levels on a calibrated shake table. Models carry a 250 to 500 g roof load and are scored out of 100 marks.",
    badge: "Civil · Day 3 · 10:00 AM – 12:00 PM · Civil Block",
    image: `${PUBLIC_URL}/timeline/civil.svg`,
    link: "#/events",
  },

  // Mechanical (7)
  {
    branch: "mech",
    year: "MECH 1",
    title: "RC Thrust Challenge — Aerospace / Propulsion",
    description:
      "Teams of 2 to 4 fabricate a custom electric propulsion rig powered by at most a 4S LiPo battery. Rigs undergo static load-cell thrust testing with a mandatory signal-loss failsafe.",
    badge: "Mechanical · Day 3 · 10:00 AM – 2:00 PM · Heat Engine Lab",
    image: `${PUBLIC_URL}/timeline/mech.svg`,
    link: "#/events",
  },
  {
    branch: "mech",
    year: "MECH 2",
    title: "SolidWorks Design Challenge — CAD / Mechanical Design",
    description:
      "Solo participants compete across 3 CAD rounds. All part modeling, assemblies, and drawings are created strictly on on-site CAD lab workstations.",
    badge: "Mechanical · Day 1 · 2:00 PM – 5:00 PM · C-DAC / Conference",
    image: `${PUBLIC_URL}/timeline/mech.svg`,
    link: "#/events",
  },
  {
    branch: "mech",
    year: "MECH 3",
    title: "RoboSoccer — Robotics Football",
    description:
      "Teams of 2 to 4 field custom bots weighing up to 7 kg in a single-elimination bracket. Each match runs 10 minutes across two 300-second halves.",
    badge: "Mechanical · Day 2 · 10:00 AM – 2:00 PM · Indoor",
    image: `${PUBLIC_URL}/timeline/mech.svg`,
    link: "#/events",
  },
  {
    branch: "mech",
    year: "MECH 4",
    title: "Robo Sumo Tournament — Heavy Robotics / Combat",
    description:
      "Teams of 3 to 4 build combat bots within a 30 cm cube and 5 kg weight limit. Matches run best of 3 rounds with the goal of pushing the opponent out of the ring.",
    badge: "Mechanical · Day 2 · 2:00 PM – 5:00 PM · Indoor",
    image: `${PUBLIC_URL}/timeline/mech.svg`,
    link: "#/events",
  },
  {
    branch: "mech",
    year: "MECH 5",
    title: "FreeFire E-Sports",
    description:
      "Compete in mobile squad battle royale matches under Mechanical E-Sports. Coordinate rotations, finishes, and Booyah! placements to top the squad leaderboard.",
    badge: "Mechanical · Day 2 · 3:00 PM – 5:00 PM · CSE Department",
    image: `${PUBLIC_URL}/timeline/mech.svg`,
    link: "#/events",
  },
  {
    branch: "mech",
    year: "MECH 6",
    title: "BGMI E-Sports",
    description:
      "Squad up for mobile battle royale qualifiers under Mechanical E-Sports. Top 20 squads from the qualifier lobbies advance to the championship finals.",
    badge: "Mechanical · Day 3 · 10:00 AM – 1:00 PM · CSE Department",
    image: `${PUBLIC_URL}/timeline/mech.svg`,
    link: "#/events",
  },
  {
    branch: "mech",
    year: "MECH 7",
    title: "Chess.com E-Sports",
    description:
      "Test your tactical calculation in an individual online rapid 10+0 tournament hosted on Chess.com. Fair play rules strictly prohibit engine assistance or secondary screens.",
    badge: "Mechanical · Day 3 · 10:00 AM – 12:00 PM · CSE Department",
    image: `${PUBLIC_URL}/timeline/mech.svg`,
    link: "#/events",
  },

  // Cultural (3)
  {
    branch: "cultural",
    year: "CUL 1",
    title: "Nukkad Natak",
    description:
      "Perform a live, unamplified street play on Day 1 with 10 to 22 participants in uniform single-coloured kurta and dupatta attire. Presentations are capped at 25 minutes and scored out of 100 marks.",
    badge: "Cultural · Day 1 · 1:30 PM – 3:30 PM · Civil Block",
    image: `${PUBLIC_URL}/timeline/cultural.svg`,
    link: "#/events",
  },
  {
    branch: "cultural",
    year: "CUL 2",
    title: "Singing (Solo / Group)",
    description:
      "Take the Day 3 stage solo (1) or in a group (up to 7 participants). Live vocal performances have a 4-minute maximum duration and are judged out of 100 marks.",
    badge: "Cultural · Day 3 · 2:00 PM – 5:00 PM · Conference Hall",
    image: `${PUBLIC_URL}/timeline/cultural.svg`,
    link: "#/events",
  },
  {
    branch: "cultural",
    year: "CUL 3",
    title: "Dance (Solo / Group)",
    description:
      "Present a solo or group choreography of up to 7 participants on Day 3. Performances run up to 4 minutes and are evaluated out of 100 marks.",
    badge: "Cultural · Day 3 · 2:00 PM – 5:00 PM · Conference Hall",
    image: `${PUBLIC_URL}/timeline/cultural.svg`,
    link: "#/events",
  },
];
