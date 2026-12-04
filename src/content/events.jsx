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
        category: "Coding & Cybersecurity",
        category_id: "coding",
        imgsrc: "/rect55.png",
        desc: "A 3-day hackathon enforcing a strict cap of 20 AI prompts through a custom portal. Teams progress through Build in Public, Constraint Hackathon, and a final Reverse Hackathon under full AI lockdown.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "1–4 Members",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "January 2027",
        event_time: "09:00 AM",
        venue: "Computer Center, BCE Bhagalpur",
        coordinator: "Aniket / Himanshu Vishwas",
        coordinator_phone: "8802632032 / 9128571355",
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
        category: "Coding & Cybersecurity",
        category_id: "coding",
        imgsrc: "/rect55.png",
        desc: "Teams of 2 to 3 share a single computer with no AI permitted. Competitors rotate seats every 10 minutes in relay coding, code blind for 3 minutes with screens off, and fix 5 hidden bugs in the bug hunt.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "2–3 Members",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "January 2027",
        event_time: "02:00 PM",
        venue: "Computer Center Lab 1, BCE Bhagalpur",
        coordinator: "Dev Raj Dev / Anukul Anand",
        coordinator_phone: "9631766064 / 7633072155",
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
        category: "Coding & Cybersecurity",
        category_id: "coding",
        imgsrc: "/rect55.png",
        desc: "A fast-paced live quiz played on phones with 15 to 30 seconds per question. Test speed and accuracy across three rounds: rapid fire trivia, guess the output, and spot the bug.",
        prize_pool: "₹3,000",
        first_prize: "₹2,000",
        second_prize: "₹1,000",
        third_prize: "Certificate of Excellence",
        team_size: "1–2 Members",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "January 2027",
        event_time: "11:30 AM",
        venue: "Computer Center Lab 2, BCE Bhagalpur",
        coordinator: "Ankit Srivastava / Aakash Bhardwaj",
        coordinator_phone: "6200271610 / 9113490269",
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
        category: "Coding & Cybersecurity",
        category_id: "coding",
        imgsrc: "/rect55.png",
        desc: "A 3-hour, beginner-friendly Capture The Flag treasure hunt across a safe simulated system. Solve puzzles across cryptography, a web scavenger hunt, and the final boss vault.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "1–4 Members",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "January 2027",
        event_time: "03:00 PM",
        venue: "Cyber Forensics Lab, BCE Bhagalpur",
        coordinator: "Dev Raj Dev / Shailendra",
        coordinator_phone: "9631766064 / 7295084407",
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

    // =========================================================================
    // 02 — ROBOTICS & HARDWARE (8 Events)
    // =========================================================================
    {
        id: "rcplane",
        numId: "5",
        title: "The RC Plane Challenge",
        category: "Robotics & Hardware",
        category_id: "robotics",
        imgsrc: "/rect55.png",
        desc: "Teams of 2 to 5 members fly a fixed-wing RC aircraft across 3 attempts, with a 4-second minimum valid flight. Scoring follows 20 + 2 × (t − 4) plus a +10 bonus for a safe landing.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "2–5 Members",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "January 2027",
        event_time: "09:30 AM",
        venue: "Main Sports Ground, BCE Bhagalpur",
        coordinator: "Varun Singh / Deepankar Pandey",
        coordinator_phone: "9334634930 / 9102977705",
        faqques: [
            "What aircraft configurations are permitted?",
            "How is the flight score calculated?",
            "How many flight attempts does each team get?"
        ],
        faqans: [
            "Fixed-wing electric RC aircraft built by the team using foam board, balsa, or depron with standard 2.4 GHz radio transmitters.",
            "Valid flights must stay airborne at least 4 seconds. Score = 20 + 2 × (t − 4), plus a +10 bonus for an intact safe landing.",
            "Each team receives up to 3 flight attempts; the highest single attempt score determines the leaderboard."
        ]
    },
    {
        id: "mazesolver",
        numId: "6",
        title: "The MAZE SOLVER",
        category: "Robotics & Hardware",
        category_id: "robotics",
        imgsrc: "/rect55.png",
        desc: "Teams of 2 to 4 build a fully autonomous bot fitting inside a 20 cm cube with a 12 V max supply. Across 2 rounds, final score equals completion time plus penalties, and the lowest score wins.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "2–4 Members",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "January 2027",
        event_time: "10:30 AM",
        venue: "Robotics Arena, BCE Bhagalpur",
        coordinator: "Manish Kumar / Saurav Singh",
        coordinator_phone: "9523338938 / 8340488701",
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
        title: "Hurdle-Mania",
        category: "Robotics & Hardware",
        category_id: "robotics",
        imgsrc: "/rect55.png",
        desc: "Teams of 2 to 4 navigate a wired or wireless rover over arena hurdles in the shortest time. Bots must stay within 25 × 25 × 15 cm, 3 kg weight, and 18 V maximum power.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "2–4 Members",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "January 2027",
        event_time: "12:00 PM",
        venue: "Central Courtyard Track, BCE Bhagalpur",
        coordinator: "Ashish Kumar / Suraj Kumar",
        coordinator_phone: "7903456789 / 9876543210",
        faqques: [
            "What are the rover size, weight, and voltage limits?",
            "What obstacles are on the hurdle track?",
            "Are wired bots allowed?"
        ],
        faqans: [
            "Maximum footprint 25 cm × 25 cm × 15 cm, maximum weight 3 kg, and maximum supply voltage of 18 V DC.",
            "Expect inclines, speed breakers, sand/gravel patches, seesaw bridges, narrow planks, and hairpin turns.",
            "Yes, both wired (minimum 5 m slack tether) and wireless 2.4 GHz rovers are permitted."
        ]
    },
    {
        id: "linefollower",
        numId: "8",
        title: "Line Follower Robo-Race",
        category: "Robotics & Hardware",
        category_id: "robotics",
        imgsrc: "/rect55.png",
        desc: "Build a fully autonomous line-following robot with no remote control; completion time breaks ties. Round 1 elimination runs on an 8×8 ft arena (5 checkpoints, 40 marks), and the Final runs on a 10×10 or 12×12 ft arena (8 checkpoints, 55 marks).",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "1–4 Members",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "January 2027",
        event_time: "10:00 AM",
        venue: "ECE Lab Hall, BCE Bhagalpur",
        coordinator: "Manish Kumar / Saurav Singh",
        coordinator_phone: "9523338938 / 8340488701",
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
        category: "Robotics & Hardware",
        category_id: "robotics",
        imgsrc: "/rect55.png",
        desc: "Teams of 2 to 4 members design, wire, and code a working hardware prototype in 2 hours using the supplied circuit box (Arduino Uno, sensors, motors) and their own laptops. Entries are evaluated out of 100 marks.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "2–4 Members",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "January 2027",
        event_time: "11:00 AM",
        venue: "IoT & Embedded Lab, ECE Block",
        coordinator: "Ranjan Kumar / Gaurav Kumar",
        coordinator_phone: "8210355418 / 9341490218",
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
        category: "Robotics & Hardware",
        category_id: "robotics",
        imgsrc: "/rect55.png",
        desc: "Open to teams of 2 from all branches across four timed stages: R1 30-MCQ quiz (25 min, top 10–12 advance), R2 coding and plotting (40 min, 5 tasks, top 8 advance), R3 simulation (40 min, top 5 advance), and the 30-minute Final.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "1–2 Members",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "January 2027",
        event_time: "01:30 PM",
        venue: "Simulation Center, BCE Bhagalpur",
        coordinator: "Priyanshu / Rohit Kumar",
        coordinator_phone: "7890123456 / 8901234567",
        faqques: [
            "Who can participate in the MATLAB Challenge?",
            "What are the four timed elimination stages?",
            "Which MATLAB version and toolboxes are provided?"
        ],
        faqans: [
            "Open to teams of up to 2 students across all engineering branches.",
            "R1: 30-MCQ screening (25 min); R2: 5 coding & plotting tasks (40 min); R3: Simulink system modeling (40 min); Final: 30-min engineering challenge.",
            "Licensed MATLAB & Simulink workstations with Control System and Signal Processing toolboxes are provided in the lab."
        ]
    },
    {
        id: "robosoccer",
        numId: "11",
        title: "RoboSoccer — Robotics Football",
        category: "Robotics & Hardware",
        category_id: "robotics",
        imgsrc: "/rect55.png",
        desc: "Teams of 2 to 4 field custom bots weighing up to 7 kg in a single-elimination bracket. Each match runs 10 minutes across two 300-second halves.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "2–4 Members",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "January 2027",
        event_time: "11:00 AM",
        venue: "Indoor Sports Complex, BCE Bhagalpur",
        coordinator: "Md. Aman Ansari / Madan Kumar Jha",
        coordinator_phone: "9546684329 / 7360983955",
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
        title: "Robo Sumo Tournament — Heavy Robotics / Combat",
        category: "Robotics & Hardware",
        category_id: "robotics",
        imgsrc: "/rect55.png",
        desc: "Teams of 2 to 4 build combat bots within a 30 cm cube and 5 kg weight limit. Matches run best of 3 rounds with the goal of pushing the opponent out of the ring.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "2–4 Members",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "January 2027",
        event_time: "02:30 PM",
        venue: "Robotics Arena, BCE Bhagalpur",
        coordinator: "Shubham Thakur / Vinit Kumar",
        coordinator_phone: "9166344621 / 8302534925",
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

    // =========================================================================
    // 03 — DESIGN, CIVIL & MECHANICAL (6 Events)
    // =========================================================================
    {
        id: "bridgeit",
        numId: "13",
        title: "BRIDGE IT — Load Bearing Challenge",
        category: "Design, Civil & Mechanical",
        category_id: "design",
        imgsrc: "/rect55.png",
        desc: "Build a model bridge spanning a 60 cm clear gap within 3 hours using organizer-provided materials. Bridges are load-tested until failure and scored out of 100 based on structural efficiency (load divided by mass).",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "1–4 Members",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "January 2027",
        event_time: "10:00 AM",
        venue: "Civil Structural Lab, BCE Bhagalpur",
        coordinator: "Aman Kumar / Vivek Sharma",
        coordinator_phone: "9334567812 / 8210987654",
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
        numId: "14",
        title: "BUILD IT — Tower Challenge",
        category: "Design, Civil & Mechanical",
        category_id: "design",
        imgsrc: "/rect55.png",
        desc: "Construct the tallest free-standing tower between 80 and 150 cm within 90 minutes. Towers are scored out of 100 marks after surviving a 60-second stability hold and carrying a 250 g top load for 30 seconds.",
        prize_pool: "₹4,000",
        first_prize: "₹2,500",
        second_prize: "₹1,500",
        third_prize: "Certificate of Excellence",
        team_size: "1–4 Members",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "January 2027",
        event_time: "01:00 PM",
        venue: "Civil Engineering Block, BCE Bhagalpur",
        coordinator: "Md. Danish / Saurabh Kumar",
        coordinator_phone: "8765432109 / 9876123450",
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
        numId: "15",
        title: "SEISMIC SURVIVOR — Earthquake-Proof Building",
        category: "Design, Civil & Mechanical",
        category_id: "design",
        imgsrc: "/rect55.png",
        desc: "Design a multi-storey frame structure (3 storeys suggested) to withstand 4 shake levels on a calibrated shake table. Models carry a 250 to 500 g roof load and are scored out of 100 marks.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "1–4 Members",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "January 2027",
        event_time: "03:00 PM",
        venue: "Geotechnical & Structural Lab, BCE Bhagalpur",
        coordinator: "Aman Kumar / Md. Danish",
        coordinator_phone: "9334567812 / 8765432109",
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
        id: "geostruct",
        numId: "16",
        title: "GEO-STRUCT: Disaster & Plate Dynamics",
        category: "Design, Civil & Mechanical",
        category_id: "design",
        imgsrc: "/rect55.png",
        desc: "Engineering analysis and physical modeling challenge focused on tectonic plate dynamics, soil liquefaction, slope stability, and disaster-resilient civil infrastructure.",
        prize_pool: "₹4,000",
        first_prize: "₹2,500",
        second_prize: "₹1,500",
        third_prize: "Certificate of Excellence",
        team_size: "1–4 Members",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "January 2027",
        event_time: "11:30 AM",
        venue: "Civil Seminar & Geo Lab, BCE Bhagalpur",
        coordinator: "Vivek Sharma / Saurabh Kumar",
        coordinator_phone: "8210987654 / 9876123450",
        faqques: [
            "What topics does GEO-STRUCT cover?",
            "What is the format of the competition?",
            "Do teams need to bring pre-built models?"
        ],
        faqans: [
            "Plate boundary dynamics, landslide & slope stabilization, foundation mitigation against liquefaction, and disaster-resilient planning.",
            "Teams analyze a real-world geotechnical disaster scenario and build/defend a stabilizing foundation or mitigation model.",
            "Base modeling supplies and problem dossiers are provided on-site; teams may bring scientific calculators and drafting tools."
        ]
    },
    {
        id: "rcthrust",
        numId: "17",
        title: "RC Thrust Challenge — Aerospace / Propulsion",
        category: "Design, Civil & Mechanical",
        category_id: "design",
        imgsrc: "/rect55.png",
        desc: "Teams of 3 to 4 fabricate a custom electric propulsion rig powered by at most a 4S LiPo battery. Rigs undergo static load-cell thrust testing with a mandatory signal-loss failsafe.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "3–4 Members",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "January 2027",
        event_time: "02:00 PM",
        venue: "Mechanical Propulsion Bay, BCE Bhagalpur",
        coordinator: "Nitish Kumar / Deepak Verma",
        coordinator_phone: "9123456789 / 7890564321",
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
        title: "SolidWorks Design Challenge — CAD / Mechanical Design",
        category: "Design, Civil & Mechanical",
        category_id: "design",
        imgsrc: "/rect55.png",
        desc: "Teams of 1 to 2 compete across 3 CAD rounds lasting 45, 90, and 120 minutes. All part modeling, assemblies, and drawings are created strictly on on-site CAD lab workstations.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "1–2 Members",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "January 2027",
        event_time: "10:30 AM",
        venue: "Mechanical CAD/CAM Center, BCE Bhagalpur",
        coordinator: "Vikash Singh / Ravi Ranjan",
        coordinator_phone: "7654321098 / 8901234578",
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
        category: "Cultural & Literary Arena",
        category_id: "cultural",
        imgsrc: "/rect55.png",
        desc: "Begins with a 20-minute written elimination of 30 questions to shortlist finalists. Qualifiers advance to KBC-style themed stage rounds spanning 9 teams and 8 rounds with a progressive elimination funnel.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "2–3 Members",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "January 2027",
        event_time: "11:00 AM",
        venue: "Main Auditorium, BCE Bhagalpur",
        coordinator: "Adarsh Raj / Swati Priya",
        coordinator_phone: "8210987644 / 9431234590",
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
        id: "debate",
        numId: "20",
        title: "Debate Competition",
        category: "Cultural & Literary Arena",
        category_id: "cultural",
        imgsrc: "/rect55.png",
        desc: "Debate the motion 'Development vs Environment Protection' with 4 participants per side. Competitors progress from a preliminary round into a cross-questioning round, where the top 2 speakers from each side win.",
        prize_pool: "₹4,000",
        first_prize: "₹2,500",
        second_prize: "₹1,500",
        third_prize: "Certificate of Excellence",
        team_size: "1–4 Members",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "January 2027",
        event_time: "01:30 PM",
        venue: "Humanities Seminar Hall, BCE Bhagalpur",
        coordinator: "Ananya Kumari / Aditya Prakash",
        coordinator_phone: "9123456711 / 8210987611",
        faqques: [
            "What is the debate motion and structure?",
            "How are winners selected?",
            "What languages are permitted?"
        ],
        faqans: [
            "Motion: 'Development vs Environment Protection'. A preliminary constructive speaking round is followed by an intense cross-questioning round.",
            "Judges evaluate factual depth, logical structure, rebuttal sharpness, and delivery to crown the top 2 speakers from each side.",
            "Participants may speak in English or Hindi with clear parliamentary decorum."
        ]
    },
    {
        id: "nukkad",
        numId: "21",
        title: "Nukkad Natak",
        category: "Cultural & Literary Arena",
        category_id: "cultural",
        imgsrc: "/rect55.png",
        desc: "Perform a live, unamplified street play on Day 2 with 10 to 22 participants in uniform single-coloured kurta and dupatta attire. Presentations are capped at 25 minutes and scored out of 100 marks.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "6–20 Members",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "January 2027",
        event_time: "04:00 PM",
        venue: "Administrative Block Lawn, BCE Bhagalpur",
        coordinator: "Prashant Kumar / Shreya Raj",
        coordinator_phone: "9431234568 / 8765432101",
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
        title: "Singing",
        category: "Cultural & Literary Arena",
        category_id: "cultural",
        imgsrc: "/rect55.png",
        desc: "Take the Day 2 stage solo or in a group of 1 to 7 participants. Live vocal performances have a 4-minute maximum duration and are judged out of 100 marks.",
        prize_pool: "₹4,000",
        first_prize: "₹2,500",
        second_prize: "₹1,500",
        third_prize: "Certificate of Excellence",
        team_size: "1–7 Members",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "January 2027",
        event_time: "05:30 PM",
        venue: "Main Auditorium Stage, BCE Bhagalpur",
        coordinator: "Ritik Raj / Shreya Raj",
        coordinator_phone: "9876543212 / 8765432101",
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
        title: "Dancing",
        category: "Cultural & Literary Arena",
        category_id: "cultural",
        imgsrc: "/rect55.png",
        desc: "Present a solo or group choreography of up to 7 participants on Day 3. Performances run up to 4 minutes and are evaluated out of 100 marks.",
        prize_pool: "₹4,000",
        first_prize: "₹2,500",
        second_prize: "₹1,500",
        third_prize: "Certificate of Excellence",
        team_size: "1–7 Members",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "January 2027",
        event_time: "06:00 PM",
        venue: "Main Auditorium Stage, BCE Bhagalpur",
        coordinator: "Tanya Singh / Prashant Kumar",
        coordinator_phone: "8901234599 / 9431234568",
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
        category: "Esports & Gaming",
        category_id: "gaming",
        imgsrc: "/rect55.png",
        desc: "Compete in mobile squad battle royale matches under Mechanical E-Sports. Coordinate rotations, finishes, and Booyah! placements to top the squad leaderboard.",
        prize_pool: "₹6,000",
        first_prize: "Squad: ₹3,000",
        second_prize: "Squad: ₹2,000",
        third_prize: "MVP: ₹1,000",
        team_size: "4 Members",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "January 2027",
        event_time: "05:00 PM",
        venue: "Esports Arena (Online / LAN Stage)",
        coordinator: "Dev Raj Dev / Ratan Kumar",
        coordinator_phone: "9631766064 / 9142750917",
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
        category: "Esports & Gaming",
        category_id: "gaming",
        imgsrc: "/rect55.png",
        desc: "Squad up for mobile battle royale qualifiers under Mechanical E-Sports. Top 20 squads from the qualifier lobbies advance to the championship finals.",
        prize_pool: "₹6,000",
        first_prize: "Squad: ₹3,000",
        second_prize: "Squad: ₹2,000",
        third_prize: "MVP: ₹1,000",
        team_size: "4 Members",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "January 2027",
        event_time: "06:30 PM",
        venue: "Esports Arena (Online / LAN Stage)",
        coordinator: "Ratan Kumar / Nitish Kumar",
        coordinator_phone: "9142750917 / 9123456789",
        faqques: [
            "How do squads qualify for the BGMI finals?",
            "What device and anti-cheat rules apply?",
            "Which maps are included in the rotation?"
        ],
        faqans: [
            "All registered 4-player squads compete in qualifier lobbies; the top 20 squads advance to the multi-map championship finals.",
            "Only mobile phones are permitted (no emulators, iPads, or GFX/cheat tools). Players must use their registered in-game IDs.",
            "Erangel, Miramar, and Sanhok (Squad TPP)."
        ]
    },
    {
        id: "chesscom",
        numId: "26",
        title: "Chess.com E-Sports",
        category: "Esports & Gaming",
        category_id: "gaming",
        imgsrc: "/rect55.png",
        desc: "Test your tactical calculation in an individual online rapid 10+0 tournament hosted on Chess.com. Fair play rules strictly prohibit engine assistance or secondary screens.",
        prize_pool: "₹3,000",
        first_prize: "₹2,000",
        second_prize: "₹1,000",
        third_prize: "Certificate of Excellence",
        team_size: "1 Member",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "January 2027",
        event_time: "10:00 AM",
        venue: "Library Reading Hall / Chess.com Arena",
        coordinator: "Sumit Kumar / Rahul Anand",
        coordinator_phone: "7856341290 / 9431876523",
        faqques: [
            "What time control and format are used?",
            "What account is required?",
            "How is fair play enforced?"
        ],
        faqans: [
            "Individual Rapid 10+0 (10 minutes per player, zero increment) Swiss / Arena rounds leading to top-board knockouts.",
            "Participants must compete with an active, verified Chess.com account registered prior to round start.",
            "Chess.com fair-play detection and proctor monitoring strictly prohibit chess engines, opening books, or secondary screens."
        ]
    }
];

// Curated high-resolution competition imagery
export const competitionImages = {
    hackathon: "https://images.unsplash.com/photo-1531482615713-2afd69097998?auto=format&fit=crop&w=800&q=80",
    codechaos: "https://images.unsplash.com/photo-1515879218367-8466d910aaa4?auto=format&fit=crop&w=800&q=80",
    codingquiz: "https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?auto=format&fit=crop&w=800&q=80",
    cyberctf: "https://images.unsplash.com/photo-1550751827-4bd374c3f58b?auto=format&fit=crop&w=800&q=80",
    rcplane: "https://images.unsplash.com/photo-1559136555-9303baea8ebd?auto=format&fit=crop&w=800&q=80",
    mazesolver: "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=800&q=80",
    hurdlemania: "https://images.unsplash.com/photo-1581092580497-e0d23cbdf1dc?auto=format&fit=crop&w=800&q=80",
    linefollower: "https://images.unsplash.com/photo-1553406830-ef2513450d76?auto=format&fit=crop&w=800&q=80",
    circuitinnovators: "https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&w=800&q=80",
    matlab: "https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=800&q=80",
    robosoccer: "https://images.unsplash.com/photo-1561557944-6e7860d1a7eb?auto=format&fit=crop&w=800&q=80",
    robosumo: "https://images.unsplash.com/photo-1485827404703-89b55fcc595e?auto=format&fit=crop&w=800&q=80",
    bridgeit: "https://images.unsplash.com/photo-1545558014-8692077e9b5c?auto=format&fit=crop&w=800&q=80",
    buildit: "https://images.unsplash.com/photo-1504307651254-35680f356dfd?auto=format&fit=crop&w=800&q=80",
    seismicsurvivor: "https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=800&q=80",
    geostruct: "https://images.unsplash.com/photo-1497435334941-8c899ee9e8e9?auto=format&fit=crop&w=800&q=80",
    rcthrust: "https://images.unsplash.com/photo-1517976487492-5750f3195933?auto=format&fit=crop&w=800&q=80",
    solidworks: "https://images.unsplash.com/photo-1581092335397-9583fe92d232?auto=format&fit=crop&w=800&q=80",
    quiz: "https://images.unsplash.com/photo-1606326608606-aa0b62935f2b?auto=format&fit=crop&w=800&q=80",
    debate: "https://images.unsplash.com/photo-1475721027785-f74eccf877e2?auto=format&fit=crop&w=800&q=80",
    nukkad: "https://images.unsplash.com/photo-1460723237483-7a6dc9d0b212?auto=format&fit=crop&w=800&q=80",
    singing: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=800&q=80",
    dancing: "https://images.unsplash.com/photo-1508700929628-666bc8bd84ea?auto=format&fit=crop&w=800&q=80",
    freefire: "https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=800&q=80",
    bgmi: "https://images.unsplash.com/photo-1593305841991-05c297ba4575?auto=format&fit=crop&w=800&q=80",
    chesscom: "https://images.unsplash.com/photo-1529699211952-734e80c4d42b?auto=format&fit=crop&w=800&q=80"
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

const staticCompetitionsById = new Map();

// Build eventmap lookup table mapping both numeric IDs and slug keys
const eventmap = {};

competitionsList.forEach((c) => {
    c.cover_img = competitionImages[c.id] || DEFAULT_COVER_IMG;
    staticCompetitionsById.set(c.id, c);
    eventmap[c.numId] = c;
    eventmap[c.id] = c;
});

/** Merges authoritative Supabase competition rows with bundled fallbacks. */
export const mergeCompetitionsWithDb = (dbRows, { includeInactive = false } = {}) => {
    if (!Array.isArray(dbRows) || dbRows.length === 0) {
        return competitionsList;
    }

    return [...dbRows]
        .filter((row) => row && row.id && (includeInactive || row.is_active !== false))
        .sort((a, b) => Number(a.num_id ?? 9999) - Number(b.num_id ?? 9999))
        .map((row) => {
            const base = staticCompetitionsById.get(row.id) || {};
            const minTeam = Number(row.min_team_size ?? base.min_team_size ?? 1);
            const maxTeam = Number(row.max_team_size ?? base.max_team_size ?? Math.max(1, minTeam));
            const desc = typeof row.description === "string" && row.description.trim()
                ? row.description.trim()
                : (base.desc || "");
            const faqQuestions = Array.isArray(row.faq_questions) ? row.faq_questions : (base.faqques || []);
            const faqAnswers = Array.isArray(row.faq_answers) ? row.faq_answers : (base.faqans || []);
            const coverImg = (typeof row.cover_img === "string" && row.cover_img.trim())
                || base.cover_img
                || competitionImages[row.id]
                || DEFAULT_COVER_IMG;

            return {
                ...base,
                id: row.id,
                numId: String(row.num_id ?? base.numId ?? ""),
                num_id: Number(row.num_id ?? base.numId ?? 0),
                title: row.title || base.title || row.id,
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
                team_size: formatTeamSizeLabel({ min_team_size: minTeam, max_team_size: maxTeam }, base.team_size),
                event_date: row.event_date || base.event_date || "January 2027",
                event_time: row.event_time || base.event_time || "09:00 AM",
                venue: row.venue || base.venue || "BCE Bhagalpur",
                coordinator: row.coordinator ?? base.coordinator ?? "",
                coordinator_phone: row.coordinator_phone ?? base.coordinator_phone ?? "",
                cover_img: coverImg,
                imgsrc: base.imgsrc || "/rect55.png",
                faqques: faqQuestions,
                faqans: faqAnswers,
                fee_type: row.fee_type || base.fee_type || "per_member",
                fee_inr: Number(row.fee_inr ?? base.fee_inr ?? 0),
                is_active: row.is_active !== false,
            };
        });
};

/** Formats competition list for CurvedLensCarousel */
export const getLensSlides = (list = competitionsList) => {
    return list.map((c) => {
        const baseImg = c.cover_img || competitionImages[c.id] || DEFAULT_COVER_IMG;
        return {
            title: c.title,
            kicker: (c.category || "COMPETITION").toUpperCase(),
            caption: `${c.prize_pool || "₹5,000"} Prize Pool • ${c.venue || "BCE Bhagalpur"}`,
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
        return {
            src: typeof baseImg === "string" ? baseImg.replace("w=800&q=80", "w=400&fm=webp&q=75") : baseImg,
            title: c.title,
            subtitle: c.category,
            alt: c.title,
            bgColor: "#170f22",
            textColor: "#ffffff",
            id: c.id
        };
    });
};

/** Formats competition list for CinematicList */
export const getCinematicItems = (list = competitionsList) => {
    return list.map((c, idx) => {
        const baseImg = c.cover_img || competitionImages[c.id] || DEFAULT_COVER_IMG;
        return {
            id: String(c.numId || idx + 1).padStart(2, "0"),
            title: c.title,
            location: c.category,
            src: typeof baseImg === "string" ? baseImg.replace("w=800&q=80", "w=640&fm=webp&q=75") : baseImg,
            alt: `${c.title} — ${c.category} Competition`,
            prize: `${c.prize_pool || "₹5,000"} Prize Pool`,
            venue: c.venue || "BCE Bhagalpur",
            teamSize: c.team_size || "1–4 Members",
            rawId: c.id
        };
    });
};

export default eventmap;
