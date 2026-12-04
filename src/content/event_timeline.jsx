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
  // ECE (5)
  {
    branch: "ece",
    year: "ECE 1",
    title: "Line Follower Robo-Race",
    description:
      "Build a fully autonomous line-following robot with no remote control; completion time breaks ties. Round 1 elimination runs on an 8x8 ft arena (5 checkpoints, 40 marks), and the Final runs on a 10x10 or 12x12 ft arena (8 checkpoints, 55 marks) with 5 marks per checkpoint and 15 technical marks.",
    badge: "ECE",
    image: `${PUBLIC_URL}/timeline/ece.svg`,
    link: "#/events",
  },
  {
    branch: "ece",
    year: "ECE 2",
    title: "Circuit Innovators Challenge",
    description:
      "Teams of 2 to 4 members design, wire, and code a working hardware prototype in 2 hours using the supplied circuit box (Arduino Uno, sensors, motors) and their own laptops. Entries are evaluated out of 100 marks for 1st, 2nd, and 3rd place.",
    badge: "ECE",
    image: `${PUBLIC_URL}/timeline/ece.svg`,
    link: "#/events",
  },
  {
    branch: "ece",
    year: "ECE 3",
    title: "MATLAB Challenge",
    description:
      "Open to teams of 2 from all branches across four timed stages: R1 30-MCQ quiz (25 min, top 10–12 advance), R2 coding and plotting (40 min, 5 tasks, top 8 advance), R3 simulation (40 min, top 5 advance), and the 30-minute Final.",
    badge: "ECE",
    image: `${PUBLIC_URL}/timeline/ece.svg`,
    link: "#/events",
  },
  {
    branch: "ece",
    year: "ECE 4",
    title: "Quiz Competition",
    // TODO(confirm): Verify final format — 9 teams / 8 rounds (Technority ECE PDF) vs 5 teams / 6 rounds (combined PDF).
    description:
      "Begins with a 20-minute written elimination of 30 questions to shortlist finalists. Qualifiers advance to KBC-style themed stage rounds spanning 9 teams and 8 rounds with a progressive elimination funnel.",
    badge: "ECE",
    image: `${PUBLIC_URL}/timeline/ece.svg`,
    link: "#/events",
  },
  {
    branch: "ece",
    year: "ECE 5",
    title: "Debate Competition",
    description:
      "Debate the motion 'Development vs Environment Protection' with 4 participants per side. Competitors progress from a preliminary round into a cross-questioning round, where the top 2 speakers from each side win.",
    badge: "ECE",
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
    badge: "CSE",
    image: `${PUBLIC_URL}/timeline/cse.svg`,
    link: "#/events",
  },
  {
    branch: "cse",
    year: "CSE 2",
    title: "Code Chaos",
    description:
      "Teams of 2 to 3 share a single computer with no AI permitted. Competitors rotate seats every 10 minutes in relay coding, code blind for 3 minutes with screens off, and fix 5 hidden bugs in the bug hunt.",
    badge: "CSE",
    image: `${PUBLIC_URL}/timeline/cse.svg`,
    link: "#/events",
  },
  {
    branch: "cse",
    year: "CSE 3",
    title: "The Coding Quiz Challenge",
    description:
      "A fast-paced live quiz played on phones with 15 to 30 seconds per question. Test speed and accuracy across three rounds: rapid fire trivia, guess the output, and spot the bug.",
    badge: "CSE",
    image: `${PUBLIC_URL}/timeline/cse.svg`,
    link: "#/events",
  },
  {
    branch: "cse",
    year: "CSE 4",
    title: "Cybersecurity Capture The Flag (CTF)",
    description:
      "A 3-hour, beginner-friendly Capture The Flag treasure hunt across a safe simulated system. Solve puzzles across cryptography, a web scavenger hunt, and the final boss vault.",
    badge: "CSE",
    image: `${PUBLIC_URL}/timeline/cse.svg`,
    link: "#/events",
  },

  // EE (3)
  {
    branch: "ee",
    year: "EE 1",
    title: "The RC Plane Challenge",
    description:
      "Teams of 2 to 5 members fly a fixed-wing RC aircraft across 3 attempts, with a 4-second minimum valid flight. Scoring follows 20 + 2 x (t - 4) plus a +10 bonus for a safe landing.",
    badge: "EE",
    image: `${PUBLIC_URL}/timeline/ee.svg`,
    link: "#/events",
  },
  {
    branch: "ee",
    year: "EE 2",
    title: "The MAZE SOLVER",
    description:
      "Teams of 2 to 4 build a fully autonomous bot fitting inside a 20 cm cube with a 12 V max supply. Across 2 rounds, final score equals completion time plus penalties, and the lowest score wins.",
    badge: "EE",
    image: `${PUBLIC_URL}/timeline/ee.svg`,
    link: "#/events",
  },
  {
    branch: "ee",
    year: "EE 3",
    title: "Hurdle-Mania",
    description:
      "Teams of 2 to 4 navigate a wired or wireless rover over arena hurdles in the shortest time. Bots must stay within 25x25x15 cm, 3 kg weight, and 18 V maximum power.",
    badge: "EE",
    image: `${PUBLIC_URL}/timeline/ee.svg`,
    link: "#/events",
  },

  // Civil (4)
  {
    branch: "civil",
    year: "CIV 1",
    title: "BRIDGE IT — Load Bearing Challenge",
    description:
      "Build a model bridge spanning a 60 cm clear gap within 3 hours using organizer-provided materials. Bridges are load-tested until failure and scored out of 100 based on structural efficiency (load divided by mass).",
    badge: "Civil",
    image: `${PUBLIC_URL}/timeline/civil.svg`,
    link: "#/events",
  },
  {
    branch: "civil",
    year: "CIV 2",
    title: "BUILD IT — Tower Challenge",
    description:
      "Construct the tallest free-standing tower between 80 and 150 cm within 90 minutes. Towers are scored out of 100 marks after surviving a 60-second stability hold and carrying a 250 g top load for 30 seconds.",
    badge: "Civil",
    image: `${PUBLIC_URL}/timeline/civil.svg`,
    link: "#/events",
  },
  {
    branch: "civil",
    year: "CIV 3",
    title: "SEISMIC SURVIVOR — Earthquake-Proof Building",
    description:
      "Design a multi-storey frame structure (3 storeys suggested) to withstand 4 shake levels on a calibrated shake table. Models carry a 250 to 500 g roof load and are scored out of 100 marks.",
    badge: "Civil",
    image: `${PUBLIC_URL}/timeline/civil.svg`,
    link: "#/events",
  },
  {
    branch: "civil",
    year: "CIV 4",
    title: "GEO-STRUCT: Disaster & Plate Dynamics",
    description:
      "Analyze tectonic plate dynamics, soil liquefaction, and slope stability to model and defend a disaster-resilient civil foundation system.",
    badge: "Civil",
    image: `${PUBLIC_URL}/timeline/civil.svg`,
    link: "#/events",
  },

  // Mechanical (7)
  {
    branch: "mech",
    year: "MECH 1",
    title: "RC Thrust Challenge — Aerospace / Propulsion",
    description:
      "Teams of 3 to 4 fabricate a custom electric propulsion rig powered by at most a 4S LiPo battery. Rigs undergo static load-cell thrust testing with a mandatory signal-loss failsafe.",
    badge: "Mechanical",
    image: `${PUBLIC_URL}/timeline/mech.svg`,
    link: "#/events",
  },
  {
    branch: "mech",
    year: "MECH 2",
    title: "SolidWorks Design Challenge — CAD / Mechanical Design",
    description:
      "Teams of 1 to 2 compete across 3 CAD rounds lasting 45, 90, and 120 minutes. All part modeling, assemblies, and drawings are created strictly on on-site CAD lab workstations.",
    badge: "Mechanical",
    image: `${PUBLIC_URL}/timeline/mech.svg`,
    link: "#/events",
  },
  {
    branch: "mech",
    year: "MECH 3",
    title: "RoboSoccer — Robotics Football",
    description:
      "Teams of 2 to 4 field custom bots weighing up to 7 kg in a single-elimination bracket. Each match runs 10 minutes across two 300-second halves.",
    badge: "Mechanical",
    image: `${PUBLIC_URL}/timeline/mech.svg`,
    link: "#/events",
  },
  {
    branch: "mech",
    year: "MECH 4",
    title: "Robo Sumo Tournament — Heavy Robotics / Combat",
    description:
      "Teams of 2 to 4 build combat bots within a 30 cm cube and 5 kg weight limit. Matches run best of 3 rounds with the goal of pushing the opponent out of the ring.",
    badge: "Mechanical",
    image: `${PUBLIC_URL}/timeline/mech.svg`,
    link: "#/events",
  },
  {
    branch: "mech",
    year: "MECH 5",
    title: "FreeFire E-Sports",
    description:
      "Compete in mobile squad battle royale matches under Mechanical E-Sports. Coordinate rotations, finishes, and Booyah! placements to top the squad leaderboard.",
    badge: "Mechanical",
    image: `${PUBLIC_URL}/timeline/mech.svg`,
    link: "#/events",
  },
  {
    branch: "mech",
    year: "MECH 6",
    title: "BGMI E-Sports",
    description:
      "Squad up for mobile battle royale qualifiers under Mechanical E-Sports. Top 20 squads from the qualifier lobbies advance to the championship finals.",
    badge: "Mechanical",
    image: `${PUBLIC_URL}/timeline/mech.svg`,
    link: "#/events",
  },
  {
    branch: "mech",
    year: "MECH 7",
    title: "Chess.com E-Sports",
    description:
      "Test your tactical calculation in an individual online rapid 10+0 tournament hosted on Chess.com. Fair play rules strictly prohibit engine assistance or secondary screens.",
    badge: "Mechanical",
    image: `${PUBLIC_URL}/timeline/mech.svg`,
    link: "#/events",
  },

  // Cultural (3)
  {
    branch: "cultural",
    year: "CUL 1",
    title: "Nukkad Natak",
    description:
      "Perform a live, unamplified street play on Day 2 with 10 to 22 participants in uniform single-coloured kurta and dupatta attire. Presentations are capped at 25 minutes and scored out of 100 marks.",
    badge: "Cultural · Day 2",
    image: `${PUBLIC_URL}/timeline/cultural.svg`,
    link: "#/events",
  },
  {
    branch: "cultural",
    year: "CUL 2",
    title: "Singing",
    description:
      "Take the Day 2 stage solo or in a group of 1 to 7 participants. Live vocal performances have a 4-minute maximum duration and are judged out of 100 marks.",
    badge: "Cultural · Day 2",
    image: `${PUBLIC_URL}/timeline/cultural.svg`,
    link: "#/events",
  },
  {
    branch: "cultural",
    year: "CUL 3",
    title: "Dancing",
    description:
      "Present a solo or group choreography of up to 7 participants on Day 3. Performances run up to 4 minutes and are evaluated out of 100 marks.",
    badge: "Cultural · Day 3",
    image: `${PUBLIC_URL}/timeline/cultural.svg`,
    link: "#/events",
  },
];
