const faqs = [
    {
        id: "01",
        category: "ELIGIBILITY",
        question: "What is TECHNORITI '27 and who can participate?",
        answer: "TECHNORITI '27 is the annual technical festival of Bhagalpur College of Engineering (BCE Bhagalpur). Undergraduate, postgraduate, and polytechnic students from any recognized college or university across India are eligible to participate with a valid student ID."
    },
    {
        id: "02",
        category: "DATES & VENUE",
        question: "When and where will TECHNORITI '27 be held?",
        answer: "The 3-day festival takes place in February 2027 at the BCE Campus, Sabour, Bhagalpur, Bihar – 813210, across the CSE Department, ECE Department, Civil Block, Conference Hall, C-DAC / Conference, Heat Engine Lab (Mechanical Dept.), Indoor Arena, Main Ground, and Volleyball Ground."
    },
    {
        id: "03",
        category: "COMPETITIONS",
        question: "What competitions are featured at TECHNORITI '27?",
        answer: "There are 26 competitions across Coding & Cybersecurity (The Limited-AI Hackathon, Code Chaos, The Coding Quiz Challenge, Cybersecurity CTF), Robotics & Hardware (The Open Innovation Challenge, The Maze Solver, Hurdle-Mania, Line Follower Robo-Race, Circuit Innovators, MATLAB Challenge, RoboSoccer, Robo Sumo Tournament, Robo-War), Design, Civil & Mechanical (BRIDGE IT, BUILD IT, SEISMIC SURVIVOR, RC Thrust Challenge, SolidWorks), Cultural & Literary Arena (Quiz Competition, PaintBall and Fun Event, Nukkad Natak, Singing, Dance), and Esports & Gaming (FreeFire, BGMI, Chess.com)."
    },
    {
        id: "04",
        category: "REGISTRATION",
        question: "Can I participate in multiple competitions?",
        answer: "Yes. Select a primary event and add additional competitions during registration, provided their schedules do not overlap."
    },
    {
        id: "05",
        category: "PRIZES",
        question: "How are cash prizes distributed?",
        answer: "Total prizes worth ₹1,00,000+ are awarded during the valedictory ceremony. Cash awards are transferred directly to winning teams via NEFT/UPI alongside merit certificates."
    },
    {
        id: "06",
        category: "ACCOMMODATION",
        question: "How do I book campus accommodation and what are the charges?",
        answer: "Select a stay or meal package during event registration. Campus lodging is ₹50 per person per day, mess dining (3 meals) is ₹125 per day, and the combined stay + mess package is ₹175 per day. Separate supervised hostels are arranged for boys and girls."
    },
    {
        id: "07",
        category: "DOCUMENTS",
        question: "What documents are required for entry and room allotment?",
        answer: "Carry: (1) Original college ID card with 2 photocopies, (2) Government photo ID (Aadhaar / Voter ID / Driving License), (3) 3 passport-size photos, (4) College NOC or permission letter, and (5) Your registration and payment receipt."
    },
    {
        id: "08",
        category: "CONTINGENTS",
        question: "Can college teams or contingents book stay together?",
        answer: "Yes. Teams from the same institution are allotted shared rooms together based on availability."
    }
];

export function getVisibleFaqs(showPrizes = false) {
    return showPrizes ? faqs : faqs.filter((item) => item.category !== "PRIZES");
}

export default faqs;
