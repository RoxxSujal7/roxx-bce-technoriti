// Technoriti '27 - Official Leadership, Coordinators & Attribution Dataset
// Sourced from BCE Notice No. 2363 dated 28 September 2026 & institutional records

import bimleshImg from '../assets/patrons/dr_bimlesh_kumar.webp';
import abhinavImg from '../assets/patrons/dr_abhinav_kumar.webp';
import shashankImg from '../assets/patrons/prof_shashank_shekhar.webp';
import pushpalataImg from '../assets/patrons/dr_pushpalata.webp';
import sujalPortrait from '../assets/developers/portrait.webp';

export const noticeAttribution = 'As per Notice No. 2363 dated 28 September 2026';

export const leadershipSections = [
    {
        id: 'patron',
        title: 'Patron',
        tier: 'featured',
        members: [
            {
                id: 'patron-bimlesh',
                name: 'Dr. Bimlesh Kumar',
                designation: 'Principal, Bhagalpur College of Engineering, Bhagalpur',
                img: bimleshImg,
                photos: [bimleshImg],
                caption: 'Education prepares a person to meet new challenges, scale fresh heights and lead a successful life through inclusiveness, integrity, innovation and creativity.',
            },
        ],
    },
    {
        id: 'co-patrons',
        title: 'Co-Patrons',
        tier: 'prominent',
        members: [
            {
                id: 'copatron-shashank',
                name: 'Prof. Shashank Shekhar',
                designation: 'HoD, Department of Applied Sciences and Humanities',
                img: shashankImg,
                photos: [shashankImg],
                caption: 'Nurturing fundamental scientific inquiry, ethical leadership, and academic rigor to empower future engineers at Technoriti \'27.',
            },
            {
                id: 'copatron-pushpalata',
                name: 'Dr. Pushpalata',
                designation: 'HoD, Department of Electronics & Communication Engineering',
                img: pushpalataImg,
                photos: [pushpalataImg],
                caption: 'Driving technological breakthroughs, research endeavors, and student engineering innovations as Co-Patron of Technoriti \'27.',
            },
        ],
    },
    {
        id: 'convenors',
        title: 'Convenor & Co-Convenors',
        tier: 'secondary',
        members: [
            {
                id: 'convenor-abhinav',
                name: 'Dr. Abhinav Kumar',
                designation: 'Convenor, Assistant Professor, Electronics & Communication Engineering',
                img: abhinavImg,
                photos: [abhinavImg],
                caption: 'Technoriti represents the relentless curiosity and technical prowess of young engineers — a national arena for builders, coders, and creators.',
            },
            {
                name: 'Dr. Mintu Singh',
                designation: 'Co-Convenor, Assistant Professor, Computer Science & Engineering',
            },
            {
                name: 'Dr. Bablesh Jha',
                designation: 'Co-Convenor, Assistant Professor, Electrical Engineering',
            },
        ],
    },
    {
        id: 'advisory-committee',
        title: 'Advisory Committee',
        tier: 'grid',
        members: [
            {
                name: 'Dr. Sudhir Y Kumar',
                designation: 'Professor, Electrical Engineering',
            },
            {
                name: 'Dr. Shiv Ranjan Kumar',
                designation: 'HoD, Mechanical Engineering',
            },
            {
                name: 'Dr. Raj Anwit',
                designation: 'HoD, Computer Science and Engineering',
            },
            {
                name: 'Dr. Subodh Kumar Suman',
                designation: 'HoD, Civil Engineering',
            },
            {
                name: 'Mr. Saurabh Kumar',
                designation: 'HoD, Electrical Engineering',
            },
            {
                name: 'Dr. Prashant Kumar',
                designation: 'Assistant Professor, Electronics & Communication Engineering',
            },
        ],
    },
    {
        id: 'organizing-committee',
        title: 'Organizing Committee',
        tier: 'grid',
        members: [
            {
                name: 'Dr. Sangita',
                designation: 'Assistant Professor, Mechanical Engineering',
            },
            {
                name: 'Mr. Saurav',
                designation: 'Assistant Professor, Civil Engineering',
            },
            {
                name: 'Dr. Shimpee Seema',
                designation: 'Assistant Professor, Electronics & Communication Engineering',
            },
            {
                name: 'Dr. Abha Kumari',
                designation: 'Assistant Professor, Computer Science & Engineering',
            },
            {
                name: 'Dr. Dibya Bharti',
                designation: 'Assistant Professor, Electrical Engineering',
            },
            {
                name: 'Dr. Paridhi Rai',
                designation: 'Assistant Professor, Mechanical Engineering',
            },
            {
                name: 'Dr. Ashish Kumar Singh',
                designation: 'Assistant Professor, Civil Engineering',
            },
            {
                name: 'Dr. Mukesh Kumar Rawanj',
                designation: 'Assistant Professor, Basic Science',
            },
            {
                name: 'Dr. Rajesh Kumar',
                designation: 'Assistant Professor, Basic Science',
            },
            {
                name: 'Mr. Janmejay Kumar',
                designation: 'Assistant Professor, Mechanical Engineering',
            },
        ],
    },
    {
        id: 'developers',
        title: 'Developers',
        tier: 'grid',
        members: [
            {
                id: 'developer-sujal',
                name: 'Sujal Kumar',
                designation: 'Full-Stack Developer • Electronics & Communication Engineering (ECE), BCE Bhagalpur',
                img: sujalPortrait,
                photoPosition: '50% 18%',
                route: '/developers/sujal',
            },
            {
                id: 'developer-aashutosh',
                name: 'Aashutosh Kumar Mishra',
                designation: 'Backend Architect & UI Systems Engineer • Mathematics & Computing (M&C), BCE Bhagalpur',
                img: `${process.env.PUBLIC_URL || ''}/developers/aashutosh.jpeg`,
                photoPosition: '42% 32%',
                route: '/developers/aashutosh',
            },
        ],
    },
    {
        id: 'preparation-of-brochure',
        title: 'Preparation of Brochure',
        tier: 'grid',
        members: [
            {
                name: 'Mr. Pushpendra Dwivedi',
                designation: 'Assistant Professor, Electronics & Communication Engineering',
            },
            {
                name: 'Mrs. Baibhav Bishal',
                designation: 'Assistant Professor, Electrical Engineering',
            },
            {
                name: 'Mr. Rajkishor',
                designation: 'Assistant Professor, Civil Engineering',
            },
            {
                name: 'Dr. Poonam Kumari',
                designation: 'Assistant Professor, Electronics & Communication Engineering',
            },
            {
                name: 'Dr. Aprajita',
                designation: 'Assistant Professor, Basic Science',
            },
        ],
    },
    {
        id: 'publicity-committee',
        title: 'Publicity Committee',
        tier: 'grid',
        members: [
            {
                name: 'Dr. Prabhakar Kumar',
                designation: 'Assistant Professor, Civil Engineering',
            },
            {
                name: 'Mr. Raushan Kumar',
                designation: 'Assistant Professor, Mechanical Engineering',
            },
            {
                name: 'Mr. Manoj Kumar',
                designation: 'Assistant Professor, Mechanical Engineering',
            },
            {
                name: 'Mr. Kumar Gaurav',
                designation: 'Assistant Professor, Mechanical Engineering',
            },
        ],
    },
    {
        id: 'hospitality-committee',
        title: 'Hospitality (Food, Snacks and Accommodation)',
        tier: 'grid',
        members: [
            {
                name: 'Mr. C.P. Singh',
                designation: 'Associate Professor, Mechanical Engineering',
            },
            {
                name: 'Mr. Kumar Jyotiraditya',
                designation: 'Assistant Professor, Mechanical Engineering',
            },
            {
                name: 'Ms. Anshulee Patel',
                designation: 'Assistant Professor, Civil Engineering',
            },
            {
                name: 'Mr. Shailesh Kumar',
                designation: 'Assistant Professor, Computer Science & Engineering',
            },
            {
                name: 'Mr. Ajnish Kumar Sharma',
                designation: 'Assistant Professor, Electrical Engineering',
            },
            {
                name: 'Ms. Nimmi',
                designation: 'Assistant Professor, Electrical Engineering',
            },
            {
                name: 'Mr. Sanjay Kumar',
                designation: 'Assistant Professor, Electrical Engineering',
            },
        ],
    },
    {
        id: 'print-electronic-media-committee',
        title: 'Print / Electronic Media Committee',
        tier: 'grid',
        members: [
            {
                name: 'Dr. Punam Prabha',
                designation: 'Assistant Professor, Computer Science & Engineering',
            },
            {
                name: 'Dr. Mukesh Kumar Paswan',
                designation: 'Assistant Professor, Department of Applied Sciences and Humanities',
            },
        ],
    },
    {
        id: 'certificates-awards-mementos-committee',
        title: 'Certificates, Awards & Mementos Committee',
        tier: 'grid',
        members: [
            {
                name: 'Dr. Ritesh Kumar',
                designation: 'Assistant Professor, Department of ME',
            },
            {
                name: 'Dr. Subhajit Das',
                designation: 'Assistant Professor, Basic Science',
            },
            {
                name: 'Dr. Rajesh Kumar',
                designation: 'Assistant Professor, Basic Science',
            },
            {
                name: 'Md. Arman Ahmad',
                designation: 'Assistant Professor, Basic Science',
            },
            {
                name: 'Mr. Rohit Kumar',
                designation: 'Assistant Professor, Electronics & Communication Engineering',
            },
        ],
    },
    {
        id: 'sponsorship-industry-collaboration-committee',
        title: 'Sponsorship and Industry Collaboration Committee',
        tier: 'grid',
        members: [
            {
                name: 'Dr. Prashant Kumar',
                designation: 'Assistant Professor, Electronics & Communication Engineering',
            },
            {
                name: 'Dr. Bablesh Jha',
                designation: 'Assistant Professor, Electrical Engineering',
            },
            {
                name: 'Mr. Diwakar Verma',
                designation: 'Assistant Professor, Electrical Engineering',
            },
            {
                name: 'Mr. Bikash Kumar Sah',
                designation: 'Assistant Professor, Civil Engineering',
            },
            {
                name: 'Dr. Biplab Goswami',
                designation: 'Assistant Professor, Basic Science',
            },
        ],
    },
    {
        id: 'it-av-technical-support-committee',
        title: 'IT, AV & Technical Support Committee',
        tier: 'grid',
        members: [
            {
                name: 'Mr. Nikhil Kumar',
                designation: 'Assistant Professor, Computer Science & Engineering',
            },
            {
                name: 'Mr. Amit Kumar Singh',
                designation: 'Assistant Professor, Electrical Engineering',
            },
        ],
    },
    {
        id: 'registration-help-desk-committee',
        title: 'Registration & Help Desk Committee',
        tier: 'grid',
        members: [
            {
                name: 'Dr. Punam Prabha',
                designation: 'Assistant Professor, Computer Science & Engineering',
            },
            {
                name: 'Dr. Poonam Kumari',
                designation: 'Assistant Professor, Electronics & Communication Engineering',
            },
            {
                name: 'Mr. Manoj Kumar',
                designation: 'Assistant Professor, Mechanical Engineering',
            },
            {
                name: 'Dr. Aprajita',
                designation: 'Assistant Professor, Basic Science',
            },
            {
                name: 'Mr. Raushan Kumar',
                designation: 'Assistant Professor, Mechanical Engineering',
            },
        ],
    },
];

export const digitalVision = {
    title: 'THE PERSON BEHIND THE DIGITAL VISION',
    name: 'Sujal Kumar',
    department: 'Electronics and Communication Engineering (ECE)',
    batch: '2024–2028',
    institution: 'Bhagalpur College of Engineering'
};

export const teams = [
    {
        group: 'Student Leadership & Coordinators',
        list: [
            {
                content: 'Shubham Thakur',
                name: 'Shubham Thakur',
                role: 'Lead Coordinator',
                department: 'BCE Bhagalpur',
                phone: '9166344621',
                bio: 'Student festival lead coordinator.',
                img: ''
            },
            {
                content: 'Vinit Kumar',
                name: 'Vinit Kumar',
                role: 'Event Coordinator',
                department: 'BCE Bhagalpur',
                phone: '8302534925',
                bio: 'Events management & operations coordinator.',
                img: ''
            },
            {
                content: 'Md. Aman Ansari',
                name: 'Md. Aman Ansari',
                role: 'Technical Coordinator',
                department: 'BCE Bhagalpur',
                phone: '9546684329',
                bio: 'Technical challenges & arena management.',
                img: ''
            },
            {
                content: 'Madan Kumar Jha',
                name: 'Madan Kumar Jha',
                role: 'Logistics Coordinator',
                department: 'BCE Bhagalpur',
                phone: '7360983955',
                bio: 'On-ground logistics & equipment coordination.',
                img: ''
            },
            {
                content: 'Manish Kumar',
                name: 'Manish Kumar',
                role: 'Hospitality Coordinator',
                department: 'BCE Bhagalpur',
                phone: '9523338938',
                bio: 'Participant hospitality & dining services.',
                img: ''
            },
            {
                content: 'Saurav Singh',
                name: 'Saurav Singh',
                role: 'Arena Coordinator',
                department: 'BCE Bhagalpur',
                phone: '8340488701',
                bio: 'Robotics arena & sports complex coordinator.',
                img: ''
            },
            {
                content: 'Varun Singh',
                name: 'Varun Singh',
                role: 'Public Relations',
                department: 'BCE Bhagalpur',
                phone: '9334634930',
                bio: 'Media, communications & outreach.',
                img: ''
            },
            {
                content: 'Deepankar Pandey',
                name: 'Deepankar Pandey',
                role: 'Operations Coordinator',
                department: 'BCE Bhagalpur',
                phone: '9102977705',
                bio: 'Day-to-day festival operations & schedule.',
                img: ''
            },
            {
                content: 'Himanshu Vishwas',
                name: 'Himanshu Vishwas',
                role: 'Security & Flow',
                department: 'BCE Bhagalpur',
                phone: '9128571355',
                bio: 'Crowd management, security & flow.',
                img: ''
            },
            {
                content: 'Dev Raj Dev',
                name: 'Dev Raj Dev',
                role: 'Sponsorship Coordinator',
                department: 'BCE Bhagalpur',
                phone: '9631766064',
                bio: 'Industry partnerships & sponsorships.',
                img: ''
            }
        ]
    }
];

export default teams;
