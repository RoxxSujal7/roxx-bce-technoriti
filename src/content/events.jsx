// Technoriti '27 - Complete 26 Competitions Source of Truth Dataset

export const EVENT_CATEGORIES = [
    { id: "coding", code: "01", label: "Coding & Cybersecurity" },
    { id: "robotics", code: "02", label: "Robotics & Hardware" },
    { id: "design", code: "03", label: "Design, Civil & Mechanical" },
    { id: "cultural", code: "04", label: "Cultural & Literary Arena" },
    { id: "gaming", code: "05", label: "Esports & Gaming" },
];

export const groupCompetitionsByCategory = (list = competitionsList) => {
    const groups = EVENT_CATEGORIES.map((cat) => ({
        ...cat,
        items: list.filter((c) => c.category_id === cat.id),
    })).filter((g) => g.items.length > 0);

    const knownIds = new Set(EVENT_CATEGORIES.map((c) => c.id));
    const otherItems = list.filter((c) => !knownIds.has(c.category_id));
    if (otherItems.length > 0) {
        groups.push({ id: "other", code: "06", label: "Other Competitions", items: otherItems });
    }
    return groups;
};

export const competitionsList = [
    // =========================================================================
    // 01 — CODING & CYBERSECURITY (4 Events)
    // =========================================================================
    {
        id: "hackathon",
        numId: "1",
        title: "The Limited-AI Hackathon",
        duration: "6 hours",
        teamType: "Team",
        department: "CSE",
        category: "Coding & Cybersecurity",
        category_id: "coding",
        imgsrc: "/rect55.png",
        desc: "A 6-hour intensive hackathon capping total AI assistance at 20 logged prompts via the official custom web portal (counter starts at 20/20 and locks AI at 0). Teams navigate three escalating stages: Stage 1 Build in Public (ship MVP + live GitHub progress), Stage 2 Constraint Hackathon (live technical constraints injected mid-round), and Stage 3 Reverse Hackathon & Full AI Lockdown.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 3 to 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 2 · February 2027",
        event_time: "10:00 AM – 4:00 PM",
        venue: "CSE Department, BCE Bhagalpur",
        faculty_coordinator: "Mrs. Anubhooti Purbey & Dr. Abha Kumari",
        coordinator: "Rohan Kumar Jha, Ravi Kumar, Richa Kumari (Desk: Aniket / Himanshu Vishwas)",
        coordinator_phone: "8802632032 / 9128571355",
        rulebook_pdf: "/rulebooks/events/CSE_Limited_AI_Hackathon.pdf",
        rulebook_page: 1,
        rulebook_section: "1. The Limited-AI Hackathon",
        rulebook_highlights: [
            { label: "3 Stages (6 Hours)", value: "Stage 1: Build in Public · Stage 2: Constraint Hackathon · Stage 3: Reverse Hackathon (0 AI Lockdown)" },
            { label: "AI Prompt Quota", value: "Strict cap of 20 AI prompts per team via the official custom web portal (live counter from 20/20 to 0)" },
            { label: "Submission & Demo", value: "GitHub repository commits, engineering architectural writeup, 5-min live demo + 2-min jury Q&A" }
        ],
        faqques: [
            "How is the 20-AI-prompt limit enforced?",
            "What are the three stages of the hackathon?",
            "What are the presentation and submission requirements?"
        ],
        faqans: [
            "All AI usage must go through the official Technoriti hackathon prompt portal, which logs and caps each team at 20 prompts across the event.",
            "Stage 1 is Build in Public, Stage 2 introduces live technical constraints (Constraint Hackathon), and Stage 3 is a Reverse Hackathon under full AI lockdown.",
            "Teams must push source code to GitHub and deliver a 5-minute live demo followed by a 2-minute jury Q&A."
        ]
    },
    {
        id: "codechaos",
        numId: "2",
        title: "Code Chaos",
        duration: "2.5 hours",
        teamType: "Team",
        department: "CSE",
        category: "Coding & Cybersecurity",
        category_id: "coding",
        imgsrc: "/rect55.png",
        desc: "Zero-AI team coding battle where 3 members share one workstation with no external internet. Rotate seats silently every 10 minutes in Relay Coding, write bug-free syntax with monitors switched off in 3-minute Blind Coding, and race to patch 5 hidden bugs in the final Bug Hunt.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 3",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 2 · February 2027",
        event_time: "2:00 PM – 5:00 PM",
        venue: "CSE Department, BCE Bhagalpur",
        faculty_coordinator: "Mr. Nikhil Kumar & Mrs. Sneh Krishna",
        coordinator: "Ravi Kumar (Desk: Dev Raj Dev / Anukul Anand)",
        coordinator_phone: "9631766064 / 7633072155",
        rulebook_pdf: "/rulebooks/events/CSE_Code_Chaos.pdf",
        rulebook_page: 1,
        rulebook_section: "2. Code Chaos",
        rulebook_highlights: [
            { label: "3 Chaos Rounds", value: "R1: Relay Coding (10-min whistle seat swaps) · R2: Blind Coding (3 min screens off) · R3: Bug Hunt (fix 5 hidden bugs)" },
            { label: "Hardware & AI Policy", value: "1 shared lab workstation per team · Strictly Zero AI and Zero Internet · C, C++, Java & Python supported" },
            { label: "Fair Play Rule", value: "No verbal handoff allowed during the 10-minute relay seat rotation" }
        ],
        faqques: [
            "How does the 10-minute relay rotation work?",
            "What happens during the blind coding segment?",
            "Which programming languages are supported?"
        ],
        faqans: [
            "Each team shares one workstation and rotates the active coder every 10 minutes without verbal handoff during the swap.",
            "For 3 minutes, monitors are powered off while the active coder writes syntactically valid logic without visual feedback.",
            "C, C++, Java, and Python are supported on local lab workstations with zero internet or AI access."
        ]
    },
    {
        id: "codingquiz",
        numId: "3",
        title: "The Coding Quiz Challenge",
        duration: "1.5 hours",
        teamType: "Solo",
        department: "CSE",
        category: "Coding & Cybersecurity",
        category_id: "coding",
        imgsrc: "/rect55.png",
        desc: "Fast-paced smartphone-based live quiz testing speed and CS fundamentals under strict 15–30 second timers per question across three escalating rounds: Rapid Fire Trivia, Guess the Output, and Spot the Bug.",
        prize_pool: "₹3,000",
        first_prize: "₹2,000",
        second_prize: "₹1,000",
        third_prize: "Certificate of Excellence",
        team_size: "Solo 1",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 1 · February 2027",
        event_time: "11:00 AM – 12:30 PM",
        venue: "CSE Department, BCE Bhagalpur",
        faculty_coordinator: "Dr. Mintu Singh & Mrs. Anubhooti Purbey",
        coordinator: "Richa Kumari (Desk: Ankit Srivastava / Aakash Bhardwaj)",
        coordinator_phone: "6200271610 / 9113490269",
        rulebook_pdf: "/rulebooks/events/CSE_Coding_Quiz_Challenge.pdf",
        rulebook_page: 1,
        rulebook_section: "3. The Coding Quiz Challenge",
        rulebook_highlights: [
            { label: "3 Live Rounds", value: "R1: Rapid Fire CS Trivia · R2: Guess the Output · R3: Spot the Bug" },
            { label: "Format & Device", value: "Individual participation on smartphones via the live quiz platform (15–30 seconds per question)" },
            { label: "Tie-Breaker", value: "Combined answer accuracy and millisecond response speed" }
        ],
        faqques: [
            "What device is needed to participate?",
            "What are the three rounds of the quiz?",
            "How are ties broken?"
        ],
        faqans: [
            "Participants join the live quiz platform on their smartphones; stable campus Wi-Fi will be provided.",
            "Round 1 is Rapid Fire CS Trivia, Round 2 is Guess the Output (C/C++/Python/JS snippets), and Round 3 is Spot the Bug.",
            "Scoring weights both answer correctness and response speed under the 15–30 second per-question timer."
        ]
    },
    {
        id: "cyberctf",
        numId: "4",
        title: "Cybersecurity Capture The Flag (CTF)",
        duration: "3 hours",
        teamType: "Team",
        department: "CSE",
        category: "Coding & Cybersecurity",
        category_id: "coding",
        imgsrc: "/rect55.png",
        desc: "A 3-hour, beginner-friendly cybersecurity treasure hunt in an isolated simulation sandbox. Capture hidden flag{...} tokens across Cryptography Puzzles, a Web Scavenger Hunt, and the Final Boss Vault to climb the live scoreboard.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 3",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 1 · February 2027",
        event_time: "2:00 PM – 5:00 PM",
        venue: "CSE Department, BCE Bhagalpur",
        faculty_coordinator: "Dr. Punam Prabha & Mrs. Sneh Krishna",
        coordinator: "Rohan Kumar Jha (Desk: Dev Raj Dev / Shailendra)",
        coordinator_phone: "9631766064 / 7295084407",
        rulebook_pdf: "/rulebooks/events/CSE_Cyber_Security_CTF.pdf",
        rulebook_page: 1,
        rulebook_section: "4. Cybersecurity Capture The Flag (CTF)",
        rulebook_highlights: [
            { label: "3 Progression Stages", value: "Stage 1: Cryptography Puzzle · Stage 2: Web Scavenger Hunt · Stage 3: The Boss Vault" },
            { label: "Flag Format & Scoring", value: "Submit captured flag{...} strings to the live jeopardy scoreboard (faster clears win ties)" },
            { label: "Scope Rule", value: "Target only the isolated simulation environment; automated brute-forcers or DoS tools are banned" }
        ],
        faqques: [
            "Do I need prior cybersecurity experience to join?",
            "What challenge categories are included?",
            "Are external scanning tools or brute-forcers allowed?"
        ],
        faqans: [
            "No prior CTF experience is required—early challenges are beginner-friendly and progressively unlock harder puzzles.",
            "Challenges cover classical & modern cryptography, web scavenger hunts, steganography, OSINT, and the final boss vault.",
            "Only manual inspection, browser DevTools, and approved decoding utilities are permitted against the isolated CTF environment."
        ]
    },
    {
        id: "openinnovation",
        numId: "5",
        title: "The Open Innovation Challenge",
        duration: "2 hours",
        teamType: "Team",
        department: "Electrical",
        category: "Robotics & Hardware",
        category_id: "robotics",
        imgsrc: "/rect55.png",
        desc: "Teams of 2 to 5 build and demonstrate original working software, hardware, embedded IoT, or sustainability prototypes solving real-world challenges across a two-round Pitch & PoC Demo followed by a Final Jury Evaluation & Viva.",
        prize_pool: "",
        team_size: "Team 2 to 5",
        min_team_size: 2,
        max_team_size: 5,
        event_date: "Day 3 · February 2027",
        event_time: "11:00 AM – 1:00 PM",
        venue: "ECE Department, BCE Bhagalpur",
        faculty_coordinator: "Mr. Saurabh Kumar, Dr. Dibya Bharti, Dr. Bablesh Kumar Jha, Mr. Diwakar Verma & Mr. Amit Kumar Singh",
        coordinator: "Shravan Kumar / Ashutosh Chandra",
        coordinator_phone: "7857052304 / 9341785939",
        fee_type: "per_team",
        fee_inr: 0,
        rulebook_pdf: "/rulebooks/events/EE_Open_Innovation_Challenge.pdf",
        rulebook_page: 1,
        rulebook_section: "3. The Open Innovation Challenge",
        rulebook_highlights: [
            { label: "Two-Round Format", value: "R1: Pitch & Working Proof-of-Concept Demo (5–7 min, 100 marks) · R2: Final Jury Evaluation & Technical Viva (5 min, 100 marks decide winners)" },
            { label: "Team & Originality", value: "2 to 5 members (cross-branch allowed) · Must present genuine in-house prototypes; ready-made/plagiarized kits disqualified" },
            { label: "Judging Rubric (100)", value: "Innovation, engineering feasibility, live working demo, scalability, and real-world impact" }
        ],
        faqques: [
            "What domains qualify for The Open Innovation Challenge?",
            "What should teams bring to the evaluation?",
            "How are prototypes judged?"
        ],
        faqans: [
            "Open to hardware, smart grid, renewable energy, embedded IoT, automation, and sustainable engineering prototypes.",
            "Teams must bring their working prototype or hardware setup along with schematics, block diagrams, and a brief demo pitch.",
            "Evaluated on innovation originality, engineering feasibility, working demonstration, and real-world societal impact."
        ]
    },

    // =========================================================================
    // 02 — ROBOTICS & HARDWARE (9 Events)
    // =========================================================================
    {
        id: "mazesolver",
        numId: "6",
        title: "The Maze Solver",
        duration: "2 hours",
        teamType: "Team",
        department: "Electrical",
        category: "Robotics & Hardware",
        category_id: "robotics",
        imgsrc: "/rect55.png",
        desc: "Teams of 2 to 4 build a fully autonomous bot fitting within a 20 × 20 cm footprint (unrestricted height, 12 V max onboard battery) to navigate a 25 × 25 cm cell maze (23.8 cm clearance). Teams get 5 minutes total across up to 2 runs, earning 50 points per checkpoint with completion time breaking ties.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 2 to 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 1 · February 2027",
        event_time: "2:00 PM – 4:00 PM",
        venue: "Conference Hall, BCE Bhagalpur",
        faculty_coordinator: "Mr. Saurabh Kumar, Dr. Dibya Bharti, Mrs. Baibhav Bishal & Prof. Sudhir Kumar",
        coordinator: "Luv Kumar (Desk: Manish Kumar / Saurav Singh)",
        coordinator_phone: "6206972867 / 9523338938 / 8340488701",
        rulebook_pdf: "/rulebooks/events/EE_Maze_Solver.pdf",
        rulebook_page: 1,
        rulebook_section: "1. The Maze Solver",
        rulebook_highlights: [
            { label: "Bot Specs", value: "100% Autonomous only · Max footprint 20 × 20 cm (height unrestricted) · Max 12 V DC onboard battery" },
            { label: "Maze Dimensions", value: "25 × 25 cm grid cells with 23.8 cm path clearance, matte black floor, and white/yellow boundary walls" },
            { label: "Run Time & Scoring", value: "5 minutes total across up to 2 rounds · 50 pts per checkpoint cleared; fastest completion time breaks ties" }
        ],
        faqques: [
            "What are the bot dimension and voltage limits?",
            "Is wireless or manual control allowed?",
            "How are wall touches or resets penalized?"
        ],
        faqans: [
            "Bots must fit strictly within a 20 cm × 20 cm × 20 cm cube and operate on a maximum 12 V DC onboard battery supply.",
            "No—bots must be 100% autonomous using onboard microcontrollers and sensors (IR, ultrasonic, ToF, or encoders).",
            "Time penalties are added for manual interventions or checkpoint resets; the lowest combined time + penalty score across 2 rounds wins."
        ]
    },
    {
        id: "hurdlemania",
        numId: "7",
        title: "Hurdle-Mania: A Robotics Challenge",
        duration: "3 hours",
        teamType: "Team",
        department: "Electrical",
        category: "Robotics & Hardware",
        category_id: "robotics",
        imgsrc: "/rect55.png",
        desc: "Teams of 2 to 4 pilot a wired or wireless (>=15 m range, mandatory E-Stop) custom rover across multi-terrain arena hurdles in the shortest time. Bots must stay within 25 × 25 × 15 cm, 5 kg max weight, and 18 V DC (max 3 runs; a clean obstacle run earns a 20-second bonus).",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 2 to 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 1 · February 2027",
        event_time: "10:00 AM – 1:00 PM",
        venue: "Main Ground, BCE Bhagalpur",
        faculty_coordinator: "Mr. Diwakar Verma, Ms. Nimmi & Mr. Ajnish Kumar Sharma",
        coordinator: "Kumar Gaurav (Desk: Ashish Kumar / Suraj Kumar)",
        coordinator_phone: "6299120260",
        rulebook_pdf: "/rulebooks/events/EE_Hurdlemania.pdf",
        rulebook_page: 1,
        rulebook_section: "2. Hurdlemania: A Robotics Challenge",
        rulebook_highlights: [
            { label: "Rover Limits", value: "Max 25 × 25 × 15 cm · Max 5 kg weight · Max 18 V DC supply · No Lego/ready-made kits allowed" },
            { label: "Control & Safety", value: "Wired or wireless (>=15 m range) with a mandatory Emergency Stop (E-Stop) mechanism" },
            { label: "Runs & Bonus", value: "Up to 3 arena attempts · Clean zero-touch obstacle run awards a 20-second time bonus" }
        ],
        faqques: [
            "What are the rover size, weight, and voltage limits?",
            "What obstacles are on the hurdle track?",
            "Are wired bots and bonus points supported?"
        ],
        faqans: [
            "Maximum size 25 cm × 25 cm × 15 cm, maximum weight 5 kg, and maximum supply voltage of 18 V DC. Ready-made Lego kits are not permitted.",
            "Expect inclines, speed breakers, sand/gravel patches, seesaw bridges, narrow planks, and hairpin turns.",
            "Yes—both wired and wireless rovers (>=15 m control range) with a mandatory E-Stop are permitted across max 3 runs; a clean run earns a 20-second bonus."
        ]
    },
    {
        id: "linefollower",
        numId: "8",
        title: "Line Follower Robo-Race",
        duration: "4.5 hours",
        teamType: "Team",
        department: "ECE",
        category: "Robotics & Hardware",
        category_id: "robotics",
        imgsrc: "/rect55.png",
        desc: "Build a fully autonomous line-following robot (25 × 25 cm max footprint, zero remote control) to trace a ~20 mm matte black track. Round 1 runs on an 8×8 ft arena (5 checkpoints + 15 tech marks = 40 marks), and the Final runs on a 10×10 or 12×12 ft track (8 checkpoints + 15 tech marks = 55 marks); shortest valid time breaks ties.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 3 to 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 2 · February 2027",
        event_time: "2:00 PM – 6:00 PM",
        venue: "ECE Department, BCE Bhagalpur",
        faculty_coordinator: "Mr. Rohit Kumar",
        coordinator: "Gulshan Kumar, Shashwat Kumar Sah (Desk: Manish Kumar / Saurav Singh)",
        coordinator_phone: "9523338938 / 8340488701",
        rulebook_pdf: "/rulebooks/events/ECE_Line_Follower_RoboRace.pdf",
        rulebook_page: 1,
        rulebook_section: "Line Follower RoboRace Official Rulebook",
        rulebook_highlights: [
            { label: "Bot & Track Specs", value: "Autonomous only (no remote) · Max 25 × 25 cm footprint · ~20 mm matte black line on white surface" },
            { label: "Round 1 Qualifier", value: "8×8 ft arena · 5 checkpoints (25 marks) + 15 technical marks = 40 marks total" },
            { label: "Grand Finale", value: "10×10 or 12×12 ft high-speed track · 8 checkpoints (40 marks) + 15 tech marks = 55 marks; lowest time wins ties" }
        ],
        faqques: [
            "How is scoring split between checkpoints and technical design?",
            "What arena sizes are used in Round 1 and the Final?",
            "Can microcontrollers like Arduino or ESP32 be used?"
        ],
        faqans: [
            "Round 1 evaluates 5 checkpoints (40 marks). The Final awards 5 marks per checkpoint across 8 checkpoints plus 15 technical marks (55 marks total), with completion time breaking ties.",
            "Round 1 elimination uses an 8×8 ft track; the Final uses a 10×10 or 12×12 ft high-speed track with sharp curves and intersections.",
            "Yes, any autonomous onboard microcontroller (Arduino, STM32, ESP32, RP2040) with IR or camera arrays is allowed. No remote control."
        ]
    },
    {
        id: "circuitinnovators",
        numId: "9",
        title: "Circuit Innovators Challenge",
        duration: "2 hours",
        teamType: "Team",
        department: "ECE",
        category: "Robotics & Hardware",
        category_id: "robotics",
        imgsrc: "/rect55.png",
        desc: "Two-round embedded hardware sprint: build, wire, and program working microcontroller prototypes using the organizer-supplied circuit box (Arduino Uno/MCU, sensors, motors) and your own laptops. Round 1 shortlists the Top 4 teams into the Round 2 Grand Finale, scored out of 100 marks.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 3 · February 2027",
        event_time: "10:00 AM – 12:00 PM",
        venue: "ECE Department, BCE Bhagalpur",
        faculty_coordinator: "Mr. Pushpendra Dwivedi",
        coordinator: "Prince Prabhakar, Shashwat Kumar Sah (Desk: Ranjan Kumar / Gaurav Kumar)",
        coordinator_phone: "8210355418 / 9341490218",
        rulebook_pdf: "/rulebooks/events/ECE_Circuit_Innovators_Challenge.pdf",
        rulebook_page: 1,
        rulebook_section: "Circuit Innovators Challenge — Two-Round Edition",
        rulebook_highlights: [
            { label: "Two-Round Funnel", value: "Round 1 Hardware Qualifier -> Top 4 teams advance to the Round 2 Grand Finale" },
            { label: "Supplied Kit & Setup", value: "Organizers supply standardized circuit box (Arduino Uno/MCU, sensors, motors); bring own laptop + Arduino IDE" },
            { label: "100-Mark Rubric", value: "Functional Output (30) · Programming (20) · Circuit Design (15) · Reliability (15) · Creativity (10) · Demo (10)" }
        ],
        faqques: [
            "What hardware components are supplied?",
            "What should participants bring?",
            "How are prototypes evaluated out of 100 marks?"
        ],
        faqans: [
            "Organizers provide a standardized circuit kit containing an Arduino Uno, breadboard, jumper wires, sensors, and motor/actuator modules.",
            "Teams must bring at least one laptop with Arduino IDE installed and USB programming cable.",
            "Judging (100 marks) covers circuit accuracy, clean firmware logic, problem-solving effectiveness, and live working demonstration."
        ]
    },
    {
        id: "matlab",
        numId: "10",
        title: "MATLAB Challenge",
        duration: "2 hours",
        teamType: "Team",
        department: "ECE",
        category: "Robotics & Hardware",
        category_id: "robotics",
        imgsrc: "/rect55.png",
        desc: "Open across all engineering branches over four progressive elimination stages totaling 135 minutes: R1 30 MCQs (+1/-0.25, 25 min -> Top 10–12), R2 5 coding & plotting tasks (40 min, 50 marks -> Top 8), R3 2 real-world simulations (40 min, 30 marks -> Top 5), and Final (30 min, 20 marks).",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 3 to 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 3 · February 2027",
        event_time: "1:00 PM – 3:00 PM",
        venue: "ECE Department, BCE Bhagalpur",
        faculty_coordinator: "Dr. Poonam Kumari",
        coordinator: "Somya Garima, Avinash Raj (Desk: Priyanshu / Rohit Kumar)",
        coordinator_phone: "",
        rulebook_pdf: "/rulebooks/events/ECE_MATLAB_Challenge.pdf",
        rulebook_page: 1,
        rulebook_section: "03. MATLAB Challenge",
        rulebook_highlights: [
            { label: "4 Timed Stages (135m)", value: "R1: 30 MCQs (+1/-0.25, 25m) -> R2: 5 Scripts/Plots (40m, 50m) -> R3: 2 Simulations (40m, 30m) -> Final: 30m (20m)" },
            { label: "Advancement Funnel", value: "Top 10–12 advance after R1 · Top 8 advance after R2 · Top 5 compete in the Final" },
            { label: "Final Evaluation", value: "60% Output Accuracy · 20% Code Efficiency & Cleanliness · 20% Plot Clarity & Labeling" }
        ],
        faqques: [
            "Who can participate in the MATLAB Challenge?",
            "What are the four timed elimination stages?",
            "How are final round submissions graded?"
        ],
        faqans: [
            "Open across all engineering branches; teams compete on on-site licensed MATLAB & Simulink workstations.",
            "R1: 30 MCQs (+1/-0.25, 25 min) -> R2: 5 coding & plotting problems (40 min, 50 marks) -> R3: 2 engineering simulations (40 min, 30 marks) -> Final (30 min, 20 marks).",
            "Evaluated on 60% output accuracy, 20% code quality/efficiency, and 20% plot readability & documentation."
        ]
    },
    {
        id: "robosoccer",
        numId: "11",
        title: "RoboSoccer - Robotics Football",
        duration: "4 hours",
        teamType: "Team",
        department: "Mechanical",
        category: "Robotics & Hardware",
        category_id: "robotics",
        imgsrc: "/rect55.png",
        desc: "Teams of 2 to 4 field custom soccer bots (max 30 cm W × 40 cm H, 7.0 kg incl. 5% tol., 24 V DC onboard battery) on an 18 × 12 ft turf arena with 60 cm goals and a 42 mm ball. Matches run 10 minutes across two 300-second halves + 150-second halftime in a single-elimination bracket.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 2 to 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 2 · February 2027",
        event_time: "10:00 AM – 2:00 PM",
        venue: "Indoor, BCE Bhagalpur",
        faculty_coordinator: "Dr. Paridhi Rai",
        coordinator: "Rishu Kumar, Nancy Kumari (Desk: Md. Aman Ansari / Madan Kumar Jha)",
        coordinator_phone: "9546684329 / 7360983955",
        rulebook_pdf: "/rulebooks/events/Mechanical_RoboSoccer.pdf",
        rulebook_page: 1,
        rulebook_section: "3. RoboSoccer (Robotics Football)",
        rulebook_highlights: [
            { label: "Bot Specs", value: "Max 30 cm W × 40 cm H · Max 7.0 kg (5% tolerance) · Max 24 V DC onboard battery" },
            { label: "Turf Arena", value: "18 × 12 ft artificial turf field · 60 cm goalposts · Standard 42 mm match ball" },
            { label: "Match Format", value: "Single-elimination knockout · 10-min matches (two 300s halves + 150s halftime)" }
        ],
        faqques: [
            "What are the soccer bot weight and dimension limits?",
            "What is the match duration and tournament format?",
            "Are ball-grabbing or suction mechanisms allowed?"
        ],
        faqans: [
            "Maximum bot weight is 7 kg; bots must fit standard arena dimensions and operate safely on wired or 2.4 GHz wireless control.",
            "Single-elimination knockout bracket with 10-minute matches (two 300-second halves) and golden-goal tiebreakers.",
            "Pushing, dribbling wedges, and mechanical kickers are allowed; full ball entrapment or suction is prohibited."
        ]
    },
    {
        id: "robosumo",
        numId: "12",
        title: "Robo Sumo Tournament - Heavy Robotics / Combat",
        duration: "3 hours",
        teamType: "Team",
        department: "Mechanical",
        category: "Robotics & Hardware",
        category_id: "robotics",
        imgsrc: "/rect55.png",
        desc: "Teams of 3 to 4 build heavy-pushing 2WD/4WD combat bots fitting inside a 30 × 30 × 30 cm box (5.0 kg max, 24.0–25.2 V DC). Best-of-3 Dohyo ring bouts run 2–3 minutes per round; pushing opponents out wins, while >30 seconds immobilization forfeits.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 3 to 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 2 · February 2027",
        event_time: "2:00 PM – 5:00 PM",
        venue: "Indoor, BCE Bhagalpur",
        faculty_coordinator: "Mr. Manoj Kumar & Mr. Kumar Gaurav",
        coordinator: "Umang Kumar, Sakshi Chouhan (Desk: Shubham Thakur / Vinit Kumar)",
        coordinator_phone: "9166344621 / 8302534925",
        rulebook_pdf: "/rulebooks/events/Mechanical_Robo_Sumo.pdf",
        rulebook_page: 1,
        rulebook_section: "4. Robo Sumo Tournament",
        rulebook_highlights: [
            { label: "Bot & Power Limits", value: "Must fit 30 × 30 × 30 cm box · Max 5.0 kg weight · 24.0–25.2 V DC · 2WD or 4WD drive" },
            { label: "Dohyo Bout Rules", value: "Best of 3 rounds (2–3 min each) · >30s immobilization results in round forfeit" },
            { label: "Banned Gear", value: "Pneumatics, hydraulics, magnetic downforce, suction cups, and destructive weapons strictly prohibited" }
        ],
        faqques: [
            "What are the size and weight limits for Robo Sumo?",
            "How are matches won?",
            "What weapons or attachments are allowed?"
        ],
        faqans: [
            "Bots must fit inside a 30 cm × 30 cm × 30 cm cube at match start and weigh at most 5 kg.",
            "Matches are best of 3 rounds; a round is won by pushing or flipping the opponent bot completely outside the dohyo ring.",
            "Wedges, scoops, and pushing blades are permitted; destructive projectile, flame, liquid, or RF-jamming mechanisms are banned."
        ]
    },
    {
        id: "robowar",
        numId: "13",
        title: "Robo-War",
        duration: "2.5 hours",
        teamType: "Team",
        department: "ECE",
        category: "Robotics & Hardware",
        category_id: "robotics",
        desc: "Under-8 kg robotic combat inside an armored arena (8.000 kg standard, 8.800 kg absolute cap including 10% tolerance; 8.801 kg+ ineligible). Teams of 4 battle across intense 3-minute (180 s) knockout bouts with mandatory master isolation switch and pre-match scrutineering.",
        team_size: "Team 4",
        min_team_size: 4,
        max_team_size: 4,
        event_date: "Day 1 · February 2027",
        event_time: "11:00 AM – 1:30 PM",
        venue: "ECE Department, BCE Bhagalpur",
        imgsrc: "/rect55.png",
        faculty_coordinator: "Prof. Prashant Kumar",
        coordinator: "Shashwat Kumar Sah, Gautam Kumar & Ayush Suman",
        coordinator_phone: "",
        fee_type: "per_member",
        fee_inr: 0,
        rulebook_pdf: "/rulebooks/events/ECE_Robo_War.pdf",
        rulebook_page: 1,
        rulebook_section: "TECHNORITI 2027 — Robo War Official Rulebook",
        rulebook_highlights: [
            { label: "Weight Class (<8 kg)", value: "8.000 kg standard · 8.800 kg absolute ceiling (incl. 10% tolerance); 8.801 kg+ rejected at weigh-in" },
            { label: "Bout & Safety Rules", value: "3-minute (180 s) armored arena bouts · Wired or wireless control · Mandatory accessible master isolation switch" },
            { label: "Scrutineering", value: "Pre-match safety & electrical inspection mandatory before entering the arena" }
        ],
        faqques: [
            "What bot classes and control modes are permitted?",
            "Are active spinners or pneumatics allowed?",
            "How are Robo-War bouts scored?"
        ],
        faqans: [
            "Teams of 4 operate wired or 2.4 GHz wireless combat robots complying with organizer safety inspection limits.",
            "Only mechanical wedges, flippers, and approved kinetic weapons cleared during bot scrutineering are allowed; flame, liquid, or RF jamming are strictly prohibited.",
            "Bouts are decided by knockout, immobilization, or judges' aggression, control, and damage scoring."
        ]
    },

    // =========================================================================
    // 03 — DESIGN, CIVIL & MECHANICAL (5 Events)
    // =========================================================================
    {
        id: "bridgeit",
        numId: "14",
        title: "BRIDGE IT - Load Bearing Challenge",
        duration: "2 hours",
        teamType: "Team",
        department: "Civil",
        category: "Design, Civil & Mechanical",
        category_id: "design",
        imgsrc: "/rect55.png",
        desc: "Build a load-bearing model bridge spanning a 60 cm clear gap (max 70 cm L × 15 cm W × 20 cm H, 500 g max mass) in 3 hours using the provided kit (100–120 sticks, glue, 2 m thread). Tested to failure and scored out of 100 marks.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 2 to 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 1 · February 2027",
        event_time: "11:00 AM – 1:00 PM",
        venue: "Civil Block, BCE Bhagalpur",
        faculty_coordinator: "Dr. Ashish Kumar Singh & Kishore Kunal",
        coordinator: "Harsh Kumar (Desk: Aman Kumar / Vivek Sharma)",
        coordinator_phone: "",
        rulebook_pdf: "/rulebooks/events/Civil_Bridge_It.pdf",
        rulebook_page: 1,
        rulebook_section: "1 BRIDGE IT — Load-Bearing Challenge",
        rulebook_highlights: [
            { label: "Span & Geometry", value: "60 cm clear span (no intermediate supports) · Max 70 cm L × 15 cm W × 20 cm H · Max 500 g dead weight" },
            { label: "Kit & Build Time", value: "3 hours on-site · Kit supplies 100–120 sticks, glue, and 2 m thread" },
            { label: "100-Mark Scoring", value: "Load Capacity (50) · Structural Efficiency Load ÷ Mass (25) · Design (10) · Dimensions (10) · Viva (5)" }
        ],
        faqques: [
            "What clear span and build time are allotted?",
            "Are construction materials provided on-site?",
            "How is structural efficiency scored?"
        ],
        faqans: [
            "Bridges must span a 60 cm clear gap and be constructed on-site within the 3-hour build window.",
            "Yes, standardized wooden sticks and adhesive are supplied at the start of the build phase.",
            "Bridges are load-tested to failure and scored out of 100 using structural efficiency (maximum load sustained divided by bridge self-weight)."
        ]
    },
    {
        id: "buildit",
        numId: "15",
        title: "BUILD IT - Tower Challenge",
        duration: "2 hours",
        teamType: "Team",
        department: "Civil",
        category: "Design, Civil & Mechanical",
        category_id: "design",
        imgsrc: "/rect55.png",
        desc: "Construct the tallest self-standing tower (80–150 cm tall, 30 × 30 cm max base) in 90 minutes from a 100-stick kit. Towers must pass a 60-second unsupported hold, carry a 250 g top load for 30 seconds, and pass the stability test for 100 marks.",
        prize_pool: "₹4,000",
        first_prize: "₹2,500",
        second_prize: "₹1,500",
        third_prize: "Certificate of Excellence",
        team_size: "Team 2 to 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 2 · February 2027",
        event_time: "2:00 PM – 4:00 PM",
        venue: "Civil Block, BCE Bhagalpur",
        faculty_coordinator: "Prof. Rajkishore & Md. Hamdam Alam",
        coordinator: "Alok Kumar (Desk: Md. Danish / Saurabh Kumar)",
        coordinator_phone: "",
        rulebook_pdf: "/rulebooks/events/Civil_Build_It.pdf",
        rulebook_page: 1,
        rulebook_section: "2 BUILD IT — Tower Challenge",
        rulebook_highlights: [
            { label: "Height & Footprint", value: "80–150 cm self-standing height · Max 30 × 30 cm base · 90-min build from 100 sticks kit" },
            { label: "Survival Tests", value: "60s unsupported hold + 250 g top load for 30s (+ optional 10s fan wind test)" },
            { label: "100-Mark Scoring", value: "Height (35) · Stability (25) · Top Load (20) · Material Efficiency (10) · Design (10)" }
        ],
        faqques: [
            "What are the height requirements and time limit?",
            "What stability tests must the tower pass?",
            "Are external fasteners permitted?"
        ],
        faqans: [
            "Towers must be free-standing between 80 cm and 150 cm tall and completed within 90 minutes.",
            "Each tower must survive a 60-second free-standing hold and support a 250 g top load for 30 seconds without collapse.",
            "Only organizer-provided materials may be used; no external pins, tape, or anchors to the floor are allowed."
        ]
    },
    {
        id: "seismicsurvivor",
        numId: "16",
        title: "SEISMIC SURVIVOR - Earthquake-Proof Building",
        duration: "2 hours",
        teamType: "Team",
        department: "Civil",
        category: "Design, Civil & Mechanical",
        category_id: "design",
        imgsrc: "/rect55.png",
        desc: "Build a minimum 3-storey earthquake-resistant model (60–80 cm H, 30 × 30 cm base) in 2–3 hours from 100–150 sticks & cardboard. Structures carry a 250–500 g roof load across 4 progressive shake-table levels (10s -> 10s -> 15s -> 15–20s), scored out of 100 marks.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 2 to 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 3 · February 2027",
        event_time: "10:00 AM – 12:00 PM",
        venue: "Civil Block, BCE Bhagalpur",
        faculty_coordinator: "Dr. Prabhakar Kumar & Brijbhan Rao",
        coordinator: "Atulya Kumar (Desk: Aman Kumar / Md. Danish)",
        coordinator_phone: "",
        rulebook_pdf: "/rulebooks/events/Civil_Seismic_Survivor.pdf",
        rulebook_page: 1,
        rulebook_section: "3 SEISMIC SURVIVOR — Earthquake-Proof Building",
        rulebook_highlights: [
            { label: "Structure Specs", value: "Min 3 storeys (60–80 cm H, 30 × 30 cm base) · Built in 2–3h using 100–150 sticks, cardboard & base plate" },
            { label: "4 Shake Levels", value: "250–500 g roof load tested across L1 (10s), L2 (10s), L3 (15s), and L4 (15–20s) shake-table excitation" },
            { label: "100-Mark Scoring", value: "Shake Survival Levels (10+20+25+20 = 75) · Efficiency (10) · Design (10) · Viva (5)" }
        ],
        faqques: [
            "How is the seismic test conducted?",
            "What roof load must the model carry?",
            "What structural features score best?"
        ],
        faqans: [
            "Models are mounted on a calibrated shake table and subjected to 4 progressive shake intensity levels.",
            "Structures must support a 250 g to 500 g roof dead load throughout the shaking sequence.",
            "Judging (100 marks) rewards lateral bracing efficiency, storey drift resistance, survival through Level 4, and mass economy."
        ]
    },
    {
        id: "rcthrust",
        numId: "17",
        title: "RC Thrust Challenge - Aerospace / Propulsion",
        duration: "4 hours",
        teamType: "Team",
        department: "Mechanical",
        category: "Design, Civil & Mechanical",
        category_id: "design",
        imgsrc: "/rect55.png",
        desc: "Build and test a custom electric RC propulsion rig (max 2.5 kg, 50 × 50 cm frame, up to 4S LiPo, mandatory signal-loss failsafe). Teams clear R1 Technical Inspection & Static Load-Cell Test Rig before competing in R2 Thrust-to-Weight & Payload/Tug trials.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 2 to 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 3 · February 2027",
        event_time: "10:00 AM – 2:00 PM",
        venue: "Heat Engine Lab (Mechanical Dept.), BCE Bhagalpur",
        faculty_coordinator: "Mechanical Engineering Dept. Faculty",
        coordinator: "Vivek Kumar / Ashutosh Jha (Desk: Nitish Kumar / Deepak Verma)",
        coordinator_phone: "7463906660 / 9508020647",
        rulebook_pdf: "/rulebooks/events/Mechanical_RC_Thrust_Challenge.pdf",
        rulebook_page: 1,
        rulebook_section: "RC Thrust Challenge",
        rulebook_highlights: [
            { label: "Rig & Safety Limits", value: "Max 2.5 kg weight · Max 50 × 50 cm frame · Max 4S LiPo battery · Mandatory throttle cut-off failsafe" },
            { label: "Two-Round Trials", value: "R1: Technical Inspection & Static Load-Cell Rig · R2: Thrust-to-Weight & Payload/Tug Challenge" },
            { label: "Judging Breakdown", value: "40% Thrust-to-Weight Ratio · 30% Engineering Presentation · 30% Controlled Flight / Performance" }
        ],
        faqques: [
            "What battery and motor limits apply?",
            "How is thrust measured?",
            "Why is a signal-loss failsafe mandatory?"
        ],
        faqans: [
            "Electric brushless/ducted fan propulsion rigs powered by a maximum 4S (14.8 V nominal) LiPo battery pack.",
            "Rigs are clamped to a calibrated static load-cell test stand to record peak and sustained thrust (in grams/Newtons) and thrust-to-weight efficiency.",
            "For arena safety, the receiver/ESC must automatically cut throttle to zero within 1 second if transmitter signal is lost."
        ]
    },
    {
        id: "solidworks",
        numId: "18",
        title: "SolidWorks Design Challenge - CAD / Mechanical Design",
        duration: "3 hours",
        teamType: "Solo",
        department: "Mechanical",
        category: "Design, Civil & Mechanical",
        category_id: "design",
        imgsrc: "/rect55.png",
        desc: "Solo CAD engineering marathon on on-site SolidWorks 2023+ lab workstations (personal laptops, USB drives, and AI banned) across 3 progressive rounds: R1 Part Modeling (45 min), R2 Assembly & Mates (90 min), and R3 Final Mechanism + Exploded 2D Drawings & Defense (120 min).",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Solo 1",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 1 · February 2027",
        event_time: "2:00 PM – 5:00 PM",
        venue: "C-DAC / Conference, BCE Bhagalpur",
        faculty_coordinator: "Mr. Ritesh Kumar",
        coordinator: "Umang Kumar (Desk: Vikash Singh / Ravi Ranjan)",
        coordinator_phone: "",
        rulebook_pdf: "/rulebooks/events/Mechanical_SolidWorks_Design_Challenge.pdf",
        rulebook_page: 1,
        rulebook_section: "2. SolidWorks Design Challenge",
        rulebook_highlights: [
            { label: "3 Timed CAD Rounds", value: "R1: Parametric Part (45m) · R2: Assembly & Mates (90m) · R3: Complex Mechanism + Exploded 2D Drawing & Defense (120m)" },
            { label: "Lab & File Rules", value: "On-site SolidWorks 2023+ workstations only (no personal laptops/drives/AI) · Save files as TeamID_RoundNo" },
            { label: "Scoring Criteria", value: "Dimensional accuracy, fully constrained sketches, zero interference, mass properties & time" }
        ],
        faqques: [
            "Can participants bring their own laptops or pre-made templates?",
            "What do the 3 CAD rounds test?",
            "How are submissions evaluated?"
        ],
        faqans: [
            "No—all modeling, assemblies, and engineering drawings must be created strictly on the on-site CAD lab workstations.",
            "Round 1 (45 min): parametric part modeling; Round 2 (90 min): multi-part mechanical assembly & mates; Round 3 (120 min): complex mechanism design & GD&T drawings.",
            "Scored on dimensional accuracy, fully defined sketches, verified mass properties, zero interference, and completion time."
        ]
    },

    // =========================================================================
    // 04 — CULTURAL & LITERARY ARENA (5 Events)
    // =========================================================================
    {
        id: "quiz",
        numId: "19",
        title: "Quiz Competition",
        duration: "2 hours",
        teamType: "Team",
        department: "ECE",
        category: "Cultural & Literary Arena",
        category_id: "cultural",
        imgsrc: "/rect55.png",
        desc: "Starts with a 20-minute written screening (30 questions; earliest submission wins ties). The Top 9 teams advance to KBC-style 4 stages / 8 themed rounds (narrowing 9 -> 6 -> 4 -> 2 -> Winner), with 1 lifeline awarded to Stage 4 finalists.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 3 · February 2027",
        event_time: "3:00 PM – 5:00 PM",
        venue: "ECE Department, BCE Bhagalpur",
        faculty_coordinator: "Dr. Shimpee Seema",
        coordinator: "Nikhil Choudhary, Nisha Bharti (Desk: Adarsh Raj / Swati Priya)",
        coordinator_phone: "",
        rulebook_pdf: "/rulebooks/events/ECE_Quiz_Competition.pdf",
        rulebook_page: 1,
        rulebook_section: "04. Quiz Competition",
        rulebook_highlights: [
            { label: "Written Elimination", value: "20 minutes · 30 multiple/short questions · Earliest submission timestamp breaks ties" },
            { label: "KBC Stage Funnel", value: "Top 9 teams advance across 4 stages / 8 themed rounds (9 -> 6 -> 4 -> 2 -> Champion)" },
            { label: "Finals & Fair Play", value: "Stage 4 finalists receive 1 strategic lifeline · No phones, smartwatches, or outside aids" }
        ],
        faqques: [
            "How do teams qualify for the stage rounds?",
            "What topics are covered in the quiz?",
            "Are electronic devices allowed?"
        ],
        faqans: [
            "All registered teams take a 20-minute written prelims of 30 questions; top-scoring teams advance to the KBC-style themed stage rounds.",
            "Science & technology milestones, history, current affairs, literature, pop culture, and visual/audio connect rounds.",
            "Strictly no smartphones, smartwatches, or reference materials are permitted during prelims or stage finals."
        ]
    },
    {
        id: "paintball",
        numId: "20",
        title: "PaintBall and Fun Event",
        duration: "2 hours",
        teamType: "Team",
        department: "ECE",
        category: "Cultural & Literary Arena",
        category_id: "cultural",
        imgsrc: "/rect55.png",
        desc: "Action-packed outdoor fun arena pairing tactical PaintBall zone skirmishes (safety masks & markers provided) with official high-energy team field games: Patintero (3×2 grid ~7.5×5 m, taggers restricted to lines) and Dodge-It (6-player mixed squads, Best of 3 sets, 5 center balls, 10s hold cap).",
        prize_pool: "",
        team_size: "Team 3 to 4",
        min_team_size: 3,
        max_team_size: 4,
        event_date: "Day 1 · February 2027",
        event_time: "3:00 PM – 5:00 PM",
        venue: "Volleyball Ground, BCE Bhagalpur",
        faculty_coordinator: "Dr. Shimpee Seema",
        coordinator: "Nisha Kumari, Tannu Verma & Khushi Kumari",
        coordinator_phone: "",
        fee_type: "per_team",
        fee_inr: 0,
        rulebook_pdf: "/rulebooks/events/ECE_PaintBall_and_Fun_Event.pdf",
        rulebook_page: 1,
        rulebook_section: "06. PaintBall and Fun Event",
        rulebook_highlights: [
            { label: "PaintBall Skirmish", value: "Timed obstacle-zone rounds with organizer-issued protective masks, vests & markers" },
            { label: "Patintero Field Game", value: "3×2 (~7.5×5 m) grid · Taggers keep both feet on grid lines while blocking runners" },
            { label: "Dodge-It Format", value: "6-player teams (incl. 1–2 girls) · Best of 3 sets with 5 center balls & strict 10-second hold limit" }
        ],
        faqques: [
            "Is PaintBall safety equipment provided?",
            "What other field games are part of the Fun Event?",
            "What are the squad rules for Patintero and Dodge-It?"
        ],
        faqans: [
            "Yes, protective masks, vests, markers, and paintball pellets are issued by the ECE organizing team before each round.",
            "Alongside PaintBall, the arena hosts official team field games Patintero (grid tag) and Dodge-It (Best of 3 dodgeball).",
            "Patintero runs on a 3×2 (~7.5×5 m) court with taggers staying on lines; Dodge-It fields 6 players (including 1–2 girls) with a 10-second ball hold rule."
        ]
    },
    {
        id: "nukkad",
        numId: "21",
        title: "Nukkad Natak",
        duration: "2 hours",
        teamType: "Team",
        department: "Cultural",
        category: "Cultural & Literary Arena",
        category_id: "cultural",
        imgsrc: "/rect55.png",
        desc: "High-impact live, strictly unamplified street play featuring 10 to 22 participants (including acoustic instrumentalists) in compulsory uniform single-coloured kurta & dupatta attire. Maximum 25 minutes stage time (no mics/recordings), scored out of 100 marks.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 10 to 22",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 1 · February 2027",
        event_time: "1:30 PM – 3:30 PM",
        venue: "Civil Block, BCE Bhagalpur",
        faculty_coordinator: "Mukesh Kr. Paswan",
        coordinator: "Rashendra Kumar (Desk: Prashant Kumar / Shreya Raj)",
        coordinator_phone: "",
        rulebook_pdf: "/rulebooks/events/Cultural_Nukkad_Natak.pdf",
        rulebook_page: 1,
        rulebook_section: "1 NUKKAD NATAK",
        rulebook_highlights: [
            { label: "Team & Dress Code", value: "10–22 participants (incl. instrumentalists) · Uniform single-coloured kurta & dupatta compulsory" },
            { label: "Live Vocals Only", value: "25-minute maximum duration · Microphones, amplifiers & pre-recorded tracks strictly banned" },
            { label: "100-Mark Rubric", value: "Theme Impact (25) · Acting & Voice (25) · Creativity (20) · Teamwork (20) · Time & Rules (10)" }
        ],
        faqques: [
            "What are the dress code and amplification rules?",
            "What is the time limit and team size?",
            "How are performances scored?"
        ],
        faqans: [
            "Performances must be completely unamplified (no microphones/speakers; acoustic percussion like dholak/dafli allowed) in uniform single-coloured kurta and dupatta attire.",
            "Maximum duration is 25 minutes including entry and exit. Online team registration supports 6–20 members (troupes up to 22 accommodated on-site).",
            "Judged out of 100 marks on social message impact, voice projection, synchronization, energy, and script originality."
        ]
    },
    {
        id: "singing",
        numId: "22",
        title: "Singing (Solo / Group)",
        duration: "2 hours",
        teamType: "Both",
        department: "Cultural",
        category: "Cultural & Literary Arena",
        category_id: "cultural",
        imgsrc: "/rect55.png",
        desc: "Live Solo (1) or Group (up to 7) vocal competition on Day 3 capped at 4 minutes per slot. Report & submit clean karaoke backing tracks 30 minutes prior (bring own instruments/cables); evaluated out of 100 marks.",
        prize_pool: "₹4,000",
        first_prize: "₹2,500",
        second_prize: "₹1,500",
        third_prize: "Certificate of Excellence",
        team_size: "Solo 1 / Group up to 7",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 3 · February 2027",
        event_time: "2:00 PM – 5:00 PM",
        venue: "Conference Hall, BCE Bhagalpur",
        faculty_coordinator: "Prof. Punam Prabha",
        coordinator: "Rahul Kumar (Desk: Ritik Raj / Shreya Raj)",
        coordinator_phone: "",
        rulebook_pdf: "/rulebooks/events/Cultural_Singing.pdf",
        rulebook_page: 1,
        rulebook_section: "2 SINGING",
        rulebook_highlights: [
            { label: "Format & Limit", value: "Solo (1) or Group (up to 7) · Strictly 4 minutes maximum live performance" },
            { label: "Reporting & Audio", value: "Report & submit karaoke track 30 min prior to slot · Bring personal instruments/cables" },
            { label: "100-Mark Rubric", value: "Vocal Quality (30) · Rhythm/Taal (25) · Expression (20) · Originality (15) · Time Management (10)" }
        ],
        faqques: [
            "Can I perform with a karaoke track or live instrument?",
            "What is the maximum performance time?",
            "How are entries judged?"
        ],
        faqans: [
            "Yes, clean karaoke backing tracks (submitted in MP3/WAV prior to the slot) or one acoustic accompaniment instrument are allowed; vocals must be live.",
            "Strictly 4 minutes maximum including stage setup/soundcheck.",
            "Scored out of 100 marks on pitch & sur, rhythm/taal, voice modulation, stage presence, and song selection."
        ]
    },
    {
        id: "dancing",
        numId: "23",
        title: "Dance (Solo / Group)",
        duration: "2 hours",
        teamType: "Both",
        department: "Cultural",
        category: "Cultural & Literary Arena",
        category_id: "cultural",
        imgsrc: "/rect55.png",
        desc: "Showcase Solo (1) or Group (2–7) choreography up to 4 minutes on Day 3. Report and submit edited audio tracks 30 minutes prior at the cultural desk; judged out of 100 marks across technique, choreography, sync, and expression.",
        prize_pool: "₹4,000",
        first_prize: "₹2,500",
        second_prize: "₹1,500",
        third_prize: "Certificate of Excellence",
        team_size: "Solo 1 / Group up to 7",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 3 · February 2027",
        event_time: "2:00 PM – 5:00 PM",
        venue: "Conference Hall, BCE Bhagalpur",
        faculty_coordinator: "Dr. Prabhakar Kumar",
        coordinator: "Shivani Kumari (Desk: Tanya Singh / Prashant Kumar)",
        coordinator_phone: "",
        rulebook_pdf: "/rulebooks/events/Cultural_Dance.pdf",
        rulebook_page: 1,
        rulebook_section: "3 DANCE",
        rulebook_highlights: [
            { label: "Format & Timing", value: "Solo (1) or Group (2–7 performers) · Maximum 4 minutes stage time" },
            { label: "Audio Submission", value: "Report & submit edited MP3 audio track at least 30 minutes prior to performance slot" },
            { label: "100-Mark Rubric", value: "Technique (25) · Choreography (25) · Synchronization (20) · Expression (20) · Overall Presentation (10)" }
        ],
        faqques: [
            "What dance styles are allowed?",
            "How should audio tracks be submitted?",
            "What is the judging rubric?"
        ],
        faqans: [
            "Classical, contemporary, hip-hop, folk, fusion, and freestyle solo or group choreographies (up to 7 performers).",
            "Teams must submit their edited MP3 audio track (max 4 minutes) at the cultural desk 2 hours before the event.",
            "Evaluated out of 100 marks on choreography, synchronization, expressions, energy, and costume/stage utilization."
        ]
    },

    // =========================================================================
    // 05 — ESPORTS & GAMING (3 Events)
    // =========================================================================
    {
        id: "freefire",
        numId: "24",
        title: "FreeFire E-Sports",
        duration: "2 hours",
        teamType: "Team",
        department: "Mechanical",
        category: "Esports & Gaming",
        category_id: "gaming",
        imgsrc: "/rect55.png",
        desc: "Mobile-only Squad ESPORTS mode battle royale across Bermuda, Purgatory & Kalahari (Death Cam ON, Gun Property OFF). Official placement points (#1: 12 down to #10: 1) + 1 pt/kill; Championship Rush rule requires a Booyah! once passing 90+ points.",
        prize_pool: "₹6,000",
        first_prize: "Squad: ₹3,000",
        second_prize: "Squad: ₹2,000",
        third_prize: "MVP: ₹1,000",
        team_size: "Team 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 2 · February 2027",
        event_time: "3:00 PM – 5:00 PM",
        venue: "CSE Department, BCE Bhagalpur",
        faculty_coordinator: "Mr. Janmejay Kumar",
        coordinator: "Rishu Kumar, Asmit (Desk: Dev Raj Dev / Ratan Kumar)",
        coordinator_phone: "9631766064 / 9142750917",
        rulebook_pdf: "/rulebooks/events/Mechanical_E_Sports.pdf",
        rulebook_page: 1,
        rulebook_section: "Section 5A: Free Fire E-Sports",
        rulebook_highlights: [
            { label: "Room Settings", value: "Bermuda, Purgatory & Kalahari · ESPORTS mode · Death Cam ON · Gun Property OFF" },
            { label: "Points & Rush Rule", value: "Placement pts (#1: 12, #2: 9, #3: 8 ... #10: 1) + 1 pt/finish · Teams at 90+ pts must secure a Booyah! to clinch the title" },
            { label: "Device Fair Play", value: "Mobile smartphones only; emulators, iPads/tablets, triggers, and third-party overlays banned" }
        ],
        faqques: [
            "Are emulators, iPads, or triggers allowed?",
            "What maps are played?",
            "How is leaderboard scoring calculated?"
        ],
        faqans: [
            "Strictly mobile smartphones only (Android / iOS). Emulators, PC clients, tablets, and external macro triggers are strictly banned.",
            "Bermuda, Purgatory, and Kalahari across qualifier lobbies and grand finals.",
            "Standard battle royale esports points: Placement points plus 1 point per finish."
        ]
    },
    {
        id: "bgmi",
        numId: "25",
        title: "BGMI E-Sports",
        duration: "3 hours",
        teamType: "Team",
        department: "Mechanical",
        category: "Esports & Gaming",
        category_id: "gaming",
        imgsrc: "/rect55.png",
        desc: "Squad TPP mobile & tablet tournament across Erangel, Miramar & Sanhok (emulators strictly banned). Qualifiers (3 matches) shortlist the Top 20 squads into 4-match Championship Finals, scored by official placement points (#1: 10, #2: 6, #3: 5, #4: 4, #5: 3, #6: 2, #7–#8: 1) + 1 pt/kill.",
        prize_pool: "₹6,000",
        first_prize: "Squad: ₹3,000",
        second_prize: "Squad: ₹2,000",
        third_prize: "MVP: ₹1,000",
        team_size: "Team 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 3 · February 2027",
        event_time: "10:00 AM – 1:00 PM",
        venue: "CSE Department, BCE Bhagalpur",
        faculty_coordinator: "Mr. Janmejay Kumar",
        coordinator: "Rishu Kumar, Asmit (Desk: Ratan Kumar / Nitish Kumar)",
        coordinator_phone: "9142750917",
        rulebook_pdf: "/rulebooks/events/Mechanical_E_Sports.pdf",
        rulebook_page: 1,
        rulebook_section: "Section 5B: BGMI E-Sports",
        rulebook_highlights: [
            { label: "Tournament Funnel", value: "Squad TPP on Erangel, Miramar & Sanhok · Qualifiers (3 matches) -> Top 20 Finals (4 matches)" },
            { label: "Scoring Table", value: "WWCD #1: 10 pts · #2: 6 · #3: 5 · #4: 4 · #5: 3 · #6: 2 · #7–#8: 1 pt + 1 pt per finish" },
            { label: "Allowed Hardware", value: "Mobile phones & tablets only · PC emulators, GFX tools, and unauthorized mods strictly banned" }
        ],
        faqques: [
            "How do squads qualify for the BGMI finals?",
            "What device and anti-cheat rules apply?",
            "Which maps and scoring points are used?"
        ],
        faqans: [
            "All registered 4-player squads play 3 Qualifier matches; the Top 20 squads advance to the 4-match Championship Finals.",
            "Only mobile phones and tablets are permitted (emulators, GFX tools, and cheat utilities are banned). Registered in-game IDs are verified.",
            "Erangel, Miramar, and Sanhok (Squad TPP). Placement awards 10/6/5/4/3/2/1/1 points (#1–#8) plus 1 point per finish."
        ]
    },
    {
        id: "chesscom",
        numId: "26",
        title: "Chess.com E-Sports",
        duration: "2 hours",
        teamType: "Solo",
        department: "Mechanical",
        category: "Esports & Gaming",
        category_id: "gaming",
        imgsrc: "/rect55.png",
        desc: "Individual 1v1 Rapid 10+0 championship hosted on Chess.com progressing from Play-Ins (Double Elimination) -> Group Stage -> Top 8 Playoff Bracket. Chess engines, assistance, or secondary screens lead to immediate disqualification.",
        prize_pool: "₹3,000",
        first_prize: "₹2,000",
        second_prize: "₹1,000",
        third_prize: "Certificate of Excellence",
        team_size: "Solo 1",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 3 · February 2027",
        event_time: "10:00 AM – 12:00 PM",
        venue: "CSE Department, BCE Bhagalpur",
        faculty_coordinator: "Mr. Janmejay Kumar",
        coordinator: "Rishu Kumar, Asmit (Desk: Sumit Kumar / Rahul Anand)",
        coordinator_phone: "",
        rulebook_pdf: "/rulebooks/events/Mechanical_E_Sports.pdf",
        rulebook_page: 1,
        rulebook_section: "Section 5C: Chess.com E-Sports",
        rulebook_highlights: [
            { label: "3-Stage Bracket", value: "Play-Ins (Double Elimination) -> Group Stage -> Top 8 Single/Knockout Playoff Bracket" },
            { label: "Time Control", value: "Individual 1v1 Rapid 10+0 (10 minutes per player, 0s increment) on verified Chess.com IDs" },
            { label: "Fair Play Zero-Tolerance", value: "Engines, opening databases, external coaching, or secondary screens trigger instant disqualification" }
        ],
        faqques: [
            "What time control and tournament stages are used?",
            "What account is required?",
            "How is fair play enforced?"
        ],
        faqans: [
            "Individual 1v1 Rapid 10+0 matches progress through Play-Ins (Double Elimination), a Group Stage, and a Top 8 Playoff Bracket.",
            "Participants must compete with an active, verified Chess.com account registered prior to round start.",
            "Chess.com fair-play detection and proctor monitoring strictly prohibit chess engines, opening books, or secondary screens — violations cause immediate disqualification."
        ]
    }
];

// Curated high-resolution competition imagery
export const competitionImages = {
    hackathon: `${process.env.PUBLIC_URL || ""}/videos/hackathon-poster.webp`,
    codechaos: `${process.env.PUBLIC_URL || ""}/videos/codechaos-poster.webp`,
    codingquiz: `${process.env.PUBLIC_URL || ""}/videos/codingquiz-poster.webp`,
    cyberctf: `${process.env.PUBLIC_URL || ""}/videos/cyberctf-poster.webp`,
    openinnovation: "https://images.unsplash.com/photo-1581092918056-0c4c3acd3789?auto=format&fit=crop&w=800&q=80",
    mazesolver: "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=800&q=80",
    hurdlemania: "https://images.unsplash.com/photo-1581092580497-e0d23cbdf1dc?auto=format&fit=crop&w=800&q=80",
    linefollower: "https://images.unsplash.com/photo-1553406830-ef2513450d76?auto=format&fit=crop&w=800&q=80",
    circuitinnovators: "https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&w=800&q=80",
    matlab: "https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=800&q=80",
    robosoccer: "https://images.unsplash.com/photo-1561557944-6e7860d1a7eb?auto=format&fit=crop&w=800&q=80",
    robosumo: "https://images.unsplash.com/photo-1485827404703-89b55fcc595e?auto=format&fit=crop&w=800&q=80",
    robowar: "https://images.unsplash.com/photo-1535378917042-10a22c95931a?auto=format&fit=crop&w=800&q=80",
    bridgeit: "https://images.unsplash.com/photo-1545558014-8692077e9b5c?auto=format&fit=crop&w=800&q=80",
    buildit: "https://images.unsplash.com/photo-1504307651254-35680f356dfd?auto=format&fit=crop&w=800&q=80",
    seismicsurvivor: "https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=800&q=80",
    rcthrust: "https://images.unsplash.com/photo-1517976487492-5750f3195933?auto=format&fit=crop&w=800&q=80",
    solidworks: "https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&w=800&q=80",
    quiz: "https://images.unsplash.com/photo-1606326608606-aa0b62935f2b?auto=format&fit=crop&w=800&q=80",
    paintball: "https://images.unsplash.com/photo-1511512578047-dfb367046420?auto=format&fit=crop&w=800&q=80",
    nukkad: "https://images.unsplash.com/photo-1460723237483-7a6dc9d0b212?auto=format&fit=crop&w=800&q=80",
    singing: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=800&q=80",
    dancing: `${process.env.PUBLIC_URL || ""}/videos/dance-poster.webp`,
    freefire: `${process.env.PUBLIC_URL || ""}/videos/freefire-poster.webp`,
    bgmi: `${process.env.PUBLIC_URL || ""}/videos/bgmi-poster.webp`,
    chesscom: `${process.env.PUBLIC_URL || ""}/videos/chess-poster.webp`,
};

export const competitionVideos = {
    hackathon: `${process.env.PUBLIC_URL || ""}/videos/hackathon-showcase.mp4`,
    codechaos: `${process.env.PUBLIC_URL || ""}/videos/codechaos-showcase.mp4`,
    codingquiz: `${process.env.PUBLIC_URL || ""}/videos/codingquiz-showcase.mp4`,
    cyberctf: `${process.env.PUBLIC_URL || ""}/videos/cyberctf-showcase.mp4`,
    dancing: `${process.env.PUBLIC_URL || ""}/videos/dance-showcase.mp4`,
    freefire: `${process.env.PUBLIC_URL || ""}/videos/freefire-showcase.mp4`,
    bgmi: `${process.env.PUBLIC_URL || ""}/videos/bgmi-showcase.mp4`,
    chesscom: `${process.env.PUBLIC_URL || ""}/videos/chess-showcase.mp4`,
};

const DEFAULT_COVER_IMG = "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=800&q=80";

export const formatTeamSizeLabel = (comp, fallback = "1–4 Members") => {
    const min = Number(comp?.min_team_size);
    const max = Number(comp?.max_team_size);
    if (!Number.isFinite(min) || !Number.isFinite(max) || min < 1 || max < min) {
        return fallback;
    }
    if (min === max) {
        return min === 1 ? "1 Member" : `${min} Members`;
    }
    return `${min}–${max} Members`;
};

/** Builds a direct rulebook PDF URL pointing to this event's exact section page. */
export const getEventRulebookUrl = (comp) => {
    if (!comp?.rulebook_pdf) return "";
    const base = `${process.env.PUBLIC_URL || ""}${comp.rulebook_pdf}`;
    const page = Number(comp.rulebook_page);
    if (Number.isFinite(page) && page >= 1) {
        return `${base}#page=${page}&view=FitH`;
    }
    return base;
};

const staticCompetitionsById = new Map();

// Build eventmap lookup table mapping both numeric IDs and slug keys
const eventmap = {};

competitionsList.forEach((c) => {
    c.cover_img = competitionImages[c.id] || DEFAULT_COVER_IMG;
    c.video_src = competitionVideos[c.id] || "";
    c.rulebook_url = getEventRulebookUrl(c);
    staticCompetitionsById.set(c.id, c);
    eventmap[c.numId] = c;
    eventmap[c.id] = c;
});

/** Merges authoritative Supabase competition rows with bundled fallbacks. */
export const mergeCompetitionsWithDb = (dbRows, { includeInactive = false, includeHidden = false } = {}) => {
    if (!Array.isArray(dbRows) || dbRows.length === 0) {
        return competitionsList;
    }

    return [...dbRows]
        .filter((row) =>
            row &&
            row.id &&
            (includeHidden || row.is_visible !== false) &&
            (includeInactive || row.is_active !== false)
        )
        .sort((a, b) => Number(a.num_id ?? 9999) - Number(b.num_id ?? 9999))
        .map((row) => {
            const base = staticCompetitionsById.get(row.id) || {};
            const minTeam = Number(row.min_team_size ?? base.min_team_size ?? 1);
            const maxTeam = Number(row.max_team_size ?? base.max_team_size ?? Math.max(1, minTeam));
            const desc = typeof row.description === "string" && row.description.trim()
                ? row.description.trim()
                : (base.desc || "");
            const faqQuestions = Array.isArray(row.faq_questions) && row.faq_questions.length > 0
                ? row.faq_questions
                : (base.faqques || []);
            const faqAnswers = Array.isArray(row.faq_answers) && row.faq_answers.length > 0
                ? row.faq_answers
                : (base.faqans || []);
            const coverImg = (typeof row.cover_img === "string" && row.cover_img.trim())
                || base.cover_img
                || competitionImages[row.id]
                || DEFAULT_COVER_IMG;
            const coordinator = (typeof row.coordinator === "string" && row.coordinator.trim())
                || base.coordinator
                || "";
            const coordinatorPhone = (typeof row.coordinator_phone === "string" && row.coordinator_phone.trim())
                || base.coordinator_phone
                || "";
            const rulebookPdf = base.rulebook_pdf || row.rulebook_pdf || "";
            const rulebookPage = Number(base.rulebook_page ?? row.rulebook_page ?? 1);
            const rulebookSection = base.rulebook_section || row.rulebook_section || "";

            return {
                ...base,
                id: row.id,
                numId: String(row.num_id ?? base.numId ?? ""),
                num_id: Number(row.num_id ?? base.numId ?? 0),
                title: base.title || row.title || row.id,
                duration: base.duration || "",
                teamType: base.teamType || "",
                department: base.department || "",
                category: row.category || base.category || "Competition",
                category_id: row.category_id || base.category_id || "coding",
                desc,
                description: desc,
                prize_pool: row.prize_pool || base.prize_pool || "₹5,000",
                first_prize: row.first_prize ?? base.first_prize ?? "",
                second_prize: row.second_prize ?? base.second_prize ?? "",
                third_prize: row.third_prize ?? base.third_prize ?? "",
                min_team_size: minTeam,
                max_team_size: maxTeam,
                team_size: base.team_size || formatTeamSizeLabel({ min_team_size: minTeam, max_team_size: maxTeam }, base.team_size),
                event_date: row.event_date || base.event_date || "February 2027",
                event_time: row.event_time || base.event_time || "09:00 AM",
                venue: row.venue || base.venue || "BCE Bhagalpur",
                faculty_coordinator: row.faculty_coordinator || base.faculty_coordinator || "",
                coordinator,
                coordinator_phone: coordinatorPhone,
                cover_img: coverImg,
                video_src: (typeof row.video_src === "string" && row.video_src.trim()) || base.video_src || competitionVideos[row.id] || "",
                imgsrc: base.imgsrc || "/rect55.png",
                rulebook_pdf: rulebookPdf,
                rulebook_page: rulebookPage,
                rulebook_section: rulebookSection,
                rulebook_url: getEventRulebookUrl({ rulebook_pdf: rulebookPdf, rulebook_page: rulebookPage }),
                rulebook_highlights: Array.isArray(base.rulebook_highlights) ? base.rulebook_highlights : [],
                faqques: faqQuestions,
                faqans: faqAnswers,
                fee_type: row.fee_type || base.fee_type || "per_member",
                fee_inr: Number(row.fee_inr ?? base.fee_inr ?? 0),
                is_active: row.is_active !== false,
                is_visible: row.is_visible !== false,
            };
        });
};

const formatEventMeta = (c) =>
    [c.team_size, c.duration, c.department].filter(Boolean).join(" · ");

/** Formats competition list for CurvedLensCarousel */
export const getLensSlides = (list = competitionsList, { showPrizes = false } = {}) => {
    return list.map((c) => {
        const baseImg = c.cover_img || competitionImages[c.id] || DEFAULT_COVER_IMG;
        const venue = c.venue || "BCE Bhagalpur";
        const meta = formatEventMeta(c);
        return {
            title: c.title,
            kicker: (c.category || "COMPETITION").toUpperCase(),
            caption: showPrizes ? `${c.prize_pool || "₹5,000"} Prize Pool • ${meta || venue}` : (meta || venue),
            duration: c.duration || "",
            department: c.department || "",
            teamType: c.teamType || "",
            teamSize: c.team_size || "",
            image: typeof baseImg === "string" ? baseImg.replace("w=800&q=80", "w=640&fm=webp&q=75") : baseImg,
            alt: c.title,
            id: c.id
        };
    });
};

/** Formats competition list for HaloReel */
export const getHaloReelItems = (list = competitionsList) => {
    return list.map((c) => {
        const baseImg = c.cover_img || competitionImages[c.id] || DEFAULT_COVER_IMG;
        const videoSrc = c.video_src || competitionVideos[c.id] || "";
        const meta = formatEventMeta(c);
        return {
            src: typeof baseImg === "string" ? baseImg.replace("w=800&q=80", "w=400&fm=webp&q=75") : baseImg,
            videoSrc,
            title: c.title,
            subtitle: [c.category, meta].filter(Boolean).join(" · "),
            duration: c.duration || "",
            department: c.department || "",
            teamType: c.teamType || "",
            teamSize: c.team_size || "",
            alt: c.title,
            bgColor: "#170f22",
            textColor: "#ffffff",
            id: c.id
        };
    });
};

/** Formats competition list for CinematicList */
export const getCinematicItems = (list = competitionsList, { showPrizes = false } = {}) => {
    return list.map((c, idx) => {
        const baseImg = c.cover_img || competitionImages[c.id] || DEFAULT_COVER_IMG;
        const videoSrc = c.video_src || competitionVideos[c.id] || "";
        const meta = formatEventMeta(c);
        return {
            id: String(c.numId || idx + 1).padStart(2, "0"),
            title: c.title,
            location: c.category,
            src: typeof baseImg === "string" ? baseImg.replace("w=800&q=80", "w=640&fm=webp&q=75") : baseImg,
            videoSrc,
            alt: `${c.title} — ${c.category} Competition`,
            prize: showPrizes ? `${c.prize_pool || "₹5,000"} Prize Pool` : undefined,
            venue: c.venue || "BCE Bhagalpur",
            teamSize: meta || c.team_size || "1–4 Members",
            duration: c.duration || "",
            department: c.department || "",
            teamType: c.teamType || "",
            rawId: c.id
        };
    });
};

export default eventmap;
