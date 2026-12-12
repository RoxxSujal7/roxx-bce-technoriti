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
        desc: "A 3-day hackathon enforcing a strict cap of 20 AI prompts through a custom portal. Teams progress through Build in Public, Constraint Hackathon, and a final Reverse Hackathon under full AI lockdown.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 3 to 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 2 · January 2027",
        event_time: "10:00 AM – 4:00 PM",
        venue: "CSE Department, BCE Bhagalpur",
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
        duration: "2.5 hours",
        teamType: "Team",
        department: "CSE",
        category: "Coding & Cybersecurity",
        category_id: "coding",
        imgsrc: "/rect55.png",
        desc: "Teams of 3 share a single computer with no AI permitted. Competitors rotate seats every 10 minutes in relay coding, code blind for 3 minutes with screens off, and fix 5 hidden bugs in the bug hunt.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 3",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 2 · January 2027",
        event_time: "2:00 PM – 5:00 PM",
        venue: "CSE Department, BCE Bhagalpur",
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
        duration: "1.5 hours",
        teamType: "Solo",
        department: "CSE",
        category: "Coding & Cybersecurity",
        category_id: "coding",
        imgsrc: "/rect55.png",
        desc: "A fast-paced live quiz played on phones with 15 to 30 seconds per question. Test speed and accuracy across three rounds: rapid fire trivia, guess the output, and spot the bug.",
        prize_pool: "₹3,000",
        first_prize: "₹2,000",
        second_prize: "₹1,000",
        third_prize: "Certificate of Excellence",
        team_size: "Solo 1",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 1 · January 2027",
        event_time: "11:00 AM – 12:30 PM",
        venue: "CSE Department, BCE Bhagalpur",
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
        duration: "3 hours",
        teamType: "Team",
        department: "CSE",
        category: "Coding & Cybersecurity",
        category_id: "coding",
        imgsrc: "/rect55.png",
        desc: "A 3-hour, beginner-friendly Capture The Flag treasure hunt across a safe simulated system. Solve puzzles across cryptography, a web scavenger hunt, and the final boss vault.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 3",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 1 · January 2027",
        event_time: "2:00 PM – 5:00 PM",
        venue: "CSE Department, BCE Bhagalpur",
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
        desc: "Teams of 2 to 5 present working electrical, hardware, or sustainability prototypes tackling real-world engineering problems across a 2-hour innovation showcase and jury evaluation.",
        prize_pool: "",
        team_size: "Team 2 to 5",
        min_team_size: 2,
        max_team_size: 5,
        event_date: "Day 3 · January 2027",
        event_time: "11:00 AM – 1:00 PM",
        venue: "ECE Department, BCE Bhagalpur",
        fee_type: "per_team",
        fee_inr: 0,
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
        desc: "Teams of 2 to 4 build a fully autonomous bot fitting inside a 20 cm cube with a 12 V max supply. Across 2 rounds, final score equals completion time plus penalties, and the lowest score wins.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 2 to 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 1 · January 2027",
        event_time: "2:00 PM – 4:00 PM",
        venue: "Conference Hall, BCE Bhagalpur",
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
        title: "Hurdle-Mania: A Robotics Challenge",
        duration: "3 hours",
        teamType: "Team",
        department: "Electrical",
        category: "Robotics & Hardware",
        category_id: "robotics",
        imgsrc: "/rect55.png",
        desc: "Teams of 2 to 4 navigate a wired or wireless rover over arena hurdles in the shortest time. Bots must stay within 25 × 25 × 15 cm, 3 kg weight, and 18 V maximum power.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 2 to 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 1 · January 2027",
        event_time: "10:00 AM – 1:00 PM",
        venue: "Main Ground, BCE Bhagalpur",
        coordinator: "Ashish Kumar / Suraj Kumar",
        coordinator_phone: "",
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
        duration: "4.5 hours",
        teamType: "Team",
        department: "ECE",
        category: "Robotics & Hardware",
        category_id: "robotics",
        imgsrc: "/rect55.png",
        desc: "Build a fully autonomous line-following robot with no remote control; completion time breaks ties. Round 1 elimination runs on an 8×8 ft arena (5 checkpoints, 40 marks), and the Final runs on a 10×10 or 12×12 ft arena (8 checkpoints, 55 marks).",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 3 to 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 2 · January 2027",
        event_time: "2:00 PM – 6:00 PM",
        venue: "ECE Department, BCE Bhagalpur",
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
        duration: "2 hours",
        teamType: "Team",
        department: "ECE",
        category: "Robotics & Hardware",
        category_id: "robotics",
        imgsrc: "/rect55.png",
        desc: "Teams of 4 members design, wire, and code a working hardware prototype in 2 hours using the supplied circuit box (Arduino Uno, sensors, motors) and their own laptops. Entries are evaluated out of 100 marks.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 3 · January 2027",
        event_time: "10:00 AM – 12:00 PM",
        venue: "ECE Department, BCE Bhagalpur",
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
        duration: "2 hours",
        teamType: "Team",
        department: "ECE",
        category: "Robotics & Hardware",
        category_id: "robotics",
        imgsrc: "/rect55.png",
        desc: "Open to teams of 3 to 4 from all branches across four timed stages: R1 30-MCQ quiz (25 min, top 10–12 advance), R2 coding and plotting (40 min, 5 tasks, top 8 advance), R3 simulation (40 min, top 5 advance), and the 30-minute Final.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 3 to 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 3 · January 2027",
        event_time: "1:00 PM – 3:00 PM",
        venue: "ECE Department, BCE Bhagalpur",
        coordinator: "Priyanshu / Rohit Kumar",
        coordinator_phone: "",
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
        title: "RoboSoccer - Robotics Football",
        duration: "4 hours",
        teamType: "Team",
        department: "Mechanical",
        category: "Robotics & Hardware",
        category_id: "robotics",
        imgsrc: "/rect55.png",
        desc: "Teams of 2 to 4 field custom bots weighing up to 7 kg in a single-elimination bracket. Each match runs 10 minutes across two 300-second halves.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 2 to 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 2 · January 2027",
        event_time: "10:00 AM – 2:00 PM",
        venue: "Indoor, BCE Bhagalpur",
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
        title: "Robo Sumo Tournament - Heavy Robotics / Combat",
        duration: "3 hours",
        teamType: "Team",
        department: "Mechanical",
        category: "Robotics & Hardware",
        category_id: "robotics",
        imgsrc: "/rect55.png",
        desc: "Teams of 3 to 4 build combat bots within a 30 cm cube and 5 kg weight limit. Matches run best of 3 rounds with the goal of pushing the opponent out of the ring.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 3 to 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 2 · January 2027",
        event_time: "2:00 PM – 5:00 PM",
        venue: "Indoor, BCE Bhagalpur",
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
    {
        id: "robowar",
        numId: "13",
        title: "Robo-War",
        duration: "2.5 hours",
        teamType: "Team",
        department: "ECE",
        category: "Robotics & Hardware",
        category_id: "robotics",
        desc: "Teams of 4 field custom-built combat robots inside an armored knockout arena for 2.5 hours of high-torque head-to-head battles.",
        team_size: "Team 4",
        min_team_size: 4,
        max_team_size: 4,
        event_date: "Day 1 · January 2027",
        event_time: "11:00 AM – 1:30 PM",
        venue: "ECE Department, BCE Bhagalpur",
        imgsrc: "/rect55.png",
        fee_type: "per_member",
        fee_inr: 0,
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
        desc: "Build a model bridge spanning a 60 cm clear gap within 3 hours using organizer-provided materials. Bridges are load-tested until failure and scored out of 100 based on structural efficiency (load divided by mass).",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 2 to 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 1 · January 2027",
        event_time: "11:00 AM – 1:00 PM",
        venue: "Civil Block, BCE Bhagalpur",
        coordinator: "Aman Kumar / Vivek Sharma",
        coordinator_phone: "",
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
        desc: "Construct the tallest free-standing tower between 80 and 150 cm within 90 minutes. Towers are scored out of 100 marks after surviving a 60-second stability hold and carrying a 250 g top load for 30 seconds.",
        prize_pool: "₹4,000",
        first_prize: "₹2,500",
        second_prize: "₹1,500",
        third_prize: "Certificate of Excellence",
        team_size: "Team 2 to 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 2 · January 2027",
        event_time: "2:00 PM – 4:00 PM",
        venue: "Civil Block, BCE Bhagalpur",
        coordinator: "Md. Danish / Saurabh Kumar",
        coordinator_phone: "",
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
        desc: "Design a multi-storey frame structure (3 storeys suggested) to withstand 4 shake levels on a calibrated shake table. Models carry a 250 to 500 g roof load and are scored out of 100 marks.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 2 to 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 3 · January 2027",
        event_time: "10:00 AM – 12:00 PM",
        venue: "Civil Block, BCE Bhagalpur",
        coordinator: "Aman Kumar / Md. Danish",
        coordinator_phone: "",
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
        desc: "Teams of 2 to 4 fabricate a custom electric propulsion rig powered by at most a 4S LiPo battery. Rigs undergo static load-cell thrust testing with a mandatory signal-loss failsafe.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 2 to 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 3 · January 2027",
        event_time: "10:00 AM – 2:00 PM",
        venue: "Heat Engine Lab (Mechanical Dept.), BCE Bhagalpur",
        coordinator: "Nitish Kumar / Deepak Verma",
        coordinator_phone: "",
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
        desc: "Solo participants compete across 3 CAD rounds lasting 45, 90, and 120 minutes. All part modeling, assemblies, and drawings are created strictly on on-site CAD lab workstations.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Solo 1",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 1 · January 2027",
        event_time: "2:00 PM – 5:00 PM",
        venue: "C-DAC / Conference, BCE Bhagalpur",
        coordinator: "Vikash Singh / Ravi Ranjan",
        coordinator_phone: "",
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
        desc: "Begins with a 20-minute written elimination of 30 questions to shortlist finalists. Qualifiers advance to KBC-style themed stage rounds spanning 9 teams and 8 rounds with a progressive elimination funnel.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 3 · January 2027",
        event_time: "3:00 PM – 5:00 PM",
        venue: "ECE Department, BCE Bhagalpur",
        coordinator: "Adarsh Raj / Swati Priya",
        coordinator_phone: "",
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
        desc: "Teams of 3 to 4 compete in tactical capture-and-elimination paintball skirmishes across obstacle-filled zones with safety gear provided on site.",
        prize_pool: "",
        team_size: "Team 3 to 4",
        min_team_size: 3,
        max_team_size: 4,
        event_date: "Day 1 · January 2027",
        event_time: "3:00 PM – 5:00 PM",
        venue: "Volleyball Ground, BCE Bhagalpur",
        fee_type: "per_team",
        fee_inr: 0,
        faqques: [
            "Is safety equipment provided?",
            "How are squad matches structured?",
            "Are personal markers or gear allowed?"
        ],
        faqans: [
            "Yes, protective masks, vests, markers, and paintball pellets are issued by the ECE organizing team before each round.",
            "Teams of 3 to 4 face off in timed objective/elimination rounds; fastest clean squad wins advance.",
            "Only official organizer-supplied markers and safety masks are allowed inside the arena."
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
        desc: "Perform a live, unamplified street play on Day 1 with 10 to 22 participants in uniform single-coloured kurta and dupatta attire. Presentations are capped at 25 minutes and scored out of 100 marks.",
        prize_pool: "₹5,000",
        first_prize: "₹3,000",
        second_prize: "₹2,000",
        third_prize: "Certificate of Excellence",
        team_size: "Team 10 to 22",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 1 · January 2027",
        event_time: "1:30 PM – 3:30 PM",
        venue: "Civil Block, BCE Bhagalpur",
        coordinator: "Prashant Kumar / Shreya Raj",
        coordinator_phone: "",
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
        desc: "Take the Day 3 stage solo or in a group of 1 to 7 participants. Live vocal performances have a 4-minute maximum duration and are judged out of 100 marks.",
        prize_pool: "₹4,000",
        first_prize: "₹2,500",
        second_prize: "₹1,500",
        third_prize: "Certificate of Excellence",
        team_size: "Solo 1 / Group up to 7",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 3 · January 2027",
        event_time: "2:00 PM – 5:00 PM",
        venue: "Conference Hall, BCE Bhagalpur",
        coordinator: "Ritik Raj / Shreya Raj",
        coordinator_phone: "",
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
        desc: "Present a solo or group choreography of up to 7 participants on Day 3. Performances run up to 4 minutes and are evaluated out of 100 marks.",
        prize_pool: "₹4,000",
        first_prize: "₹2,500",
        second_prize: "₹1,500",
        third_prize: "Certificate of Excellence",
        team_size: "Solo 1 / Group up to 7",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 3 · January 2027",
        event_time: "2:00 PM – 5:00 PM",
        venue: "Conference Hall, BCE Bhagalpur",
        coordinator: "Tanya Singh / Prashant Kumar",
        coordinator_phone: "",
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
        desc: "Compete in mobile squad battle royale matches under Mechanical E-Sports. Coordinate rotations, finishes, and Booyah! placements to top the squad leaderboard.",
        prize_pool: "₹6,000",
        first_prize: "Squad: ₹3,000",
        second_prize: "Squad: ₹2,000",
        third_prize: "MVP: ₹1,000",
        team_size: "Team 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 2 · January 2027",
        event_time: "3:00 PM – 5:00 PM",
        venue: "CSE Department, BCE Bhagalpur",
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
        duration: "3 hours",
        teamType: "Team",
        department: "Mechanical",
        category: "Esports & Gaming",
        category_id: "gaming",
        imgsrc: "/rect55.png",
        desc: "Squad up for mobile battle royale qualifiers under Mechanical E-Sports. Top 20 squads from the qualifier lobbies advance to the championship finals.",
        prize_pool: "₹6,000",
        first_prize: "Squad: ₹3,000",
        second_prize: "Squad: ₹2,000",
        third_prize: "MVP: ₹1,000",
        team_size: "Team 4",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 3 · January 2027",
        event_time: "10:00 AM – 1:00 PM",
        venue: "CSE Department, BCE Bhagalpur",
        coordinator: "Ratan Kumar / Nitish Kumar",
        coordinator_phone: "9142750917",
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
        duration: "2 hours",
        teamType: "Solo",
        department: "Mechanical",
        category: "Esports & Gaming",
        category_id: "gaming",
        imgsrc: "/rect55.png",
        desc: "Test your tactical calculation in an individual online rapid 10+0 tournament hosted on Chess.com. Fair play rules strictly prohibit engine assistance or secondary screens.",
        prize_pool: "₹3,000",
        first_prize: "₹2,000",
        second_prize: "₹1,000",
        third_prize: "Certificate of Excellence",
        team_size: "Solo 1",
        fee: "₹250 Pass (₹100 Repeat)",
        event_date: "Day 3 · January 2027",
        event_time: "10:00 AM – 12:00 PM",
        venue: "CSE Department, BCE Bhagalpur",
        coordinator: "Sumit Kumar / Rahul Anand",
        coordinator_phone: "",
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

const staticCompetitionsById = new Map();

// Build eventmap lookup table mapping both numeric IDs and slug keys
const eventmap = {};

competitionsList.forEach((c) => {
    c.cover_img = competitionImages[c.id] || DEFAULT_COVER_IMG;
    c.video_src = competitionVideos[c.id] || "";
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
                event_date: row.event_date || base.event_date || "January 2027",
                event_time: row.event_time || base.event_time || "09:00 AM",
                venue: row.venue || base.venue || "BCE Bhagalpur",
                coordinator: row.coordinator ?? base.coordinator ?? "",
                coordinator_phone: row.coordinator_phone ?? base.coordinator_phone ?? "",
                cover_img: coverImg,
                video_src: (typeof row.video_src === "string" && row.video_src.trim()) || base.video_src || competitionVideos[row.id] || "",
                imgsrc: base.imgsrc || "/rect55.png",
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
