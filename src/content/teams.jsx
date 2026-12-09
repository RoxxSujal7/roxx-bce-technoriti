// Technoriti '27 - Official Leadership, Coordinators & Attribution Dataset
// Sourced from BCE Notice No. 2363 dated 28 September 2026 & institutional records

import bimleshImg from '../assets/patrons/dr_bimlesh_kumar.webp';
import abhinavImg from '../assets/patrons/dr_abhinav_kumar.webp';
import shashankImg from '../assets/patrons/prof_shashank_shekhar.webp';
import pushpalataImg from '../assets/patrons/dr_pushpalata.webp';
import sujalPortrait from '../assets/developers/portrait.webp';
import drAbhaKumariImg from '../assets/faculty/dr_abha_kumari.webp';
import drAshishKumarSinghImg from '../assets/faculty/dr_ashish_kumar_singh.webp';
import drMintuSinghImg from '../assets/faculty/dr_mintu_singh.webp';
import drParidhiRaiImg from '../assets/faculty/dr_paridhi_rai.webp';
import drPrabhakarKumarImg from '../assets/faculty/dr_prabhakar_kumar.webp';
import drPunamPrabhaImg from '../assets/faculty/dr_punam_prabha.webp';
import drRajAnwitImg from '../assets/faculty/dr_raj_anwit.webp';
import drRajeshKumarImg from '../assets/faculty/dr_rajesh_kumar.webp';
import drRiteshKumarImg from '../assets/faculty/dr_ritesh_kumar.webp';
import drSangitaImg from '../assets/faculty/dr_sangita.webp';
import drShimpeeSeemaImg from '../assets/faculty/dr_shimpee_seema.webp';
import drShivRanjanKumarImg from '../assets/faculty/dr_shiv_ranjan_kumar.webp';
import drSubodhKumarSumanImg from '../assets/faculty/dr_subodh_kumar_suman.webp';
import mrBikashKumarSahImg from '../assets/faculty/mr_bikash_kumar_sah.webp';
import mrCPSinghImg from '../assets/faculty/mr_c_p_singh.webp';
import mrJanmejayKumarImg from '../assets/faculty/mr_janmejay_kumar.webp';
import mrKumarGauravImg from '../assets/faculty/mr_kumar_gaurav.webp';
import mrKumarJyotiradityaImg from '../assets/faculty/mr_kumar_jyotiraditya.webp';
import mrManojKumarImg from '../assets/faculty/mr_manoj_kumar.webp';
import mrNikhilKumarImg from '../assets/faculty/mr_nikhil_kumar.webp';
import mrPushpendraDwivediImg from '../assets/faculty/mr_pushpendra_dwivedi.webp';
import mrRajkishorImg from '../assets/faculty/mr_rajkishor.webp';
import mrRaushanKumarImg from '../assets/faculty/mr_raushan_kumar.webp';
import mrRohitKumarImg from '../assets/faculty/mr_rohit_kumar.webp';
import mrSauravImg from '../assets/faculty/mr_saurav.webp';
import mrShaileshKumarImg from '../assets/faculty/mr_shailesh_kumar.webp';
import msAnshuleePatelImg from '../assets/faculty/ms_anshulee_patel.webp';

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
        title: 'Convenor',
        tier: 'featured',
        members: [
            {
                id: 'convenor-abhinav',
                name: 'Dr. Abhinav Kumar',
                designation: 'Convenor, Assistant Professor, Electronics & Communication Engineering',
                img: abhinavImg,
                photos: [abhinavImg],
                caption: 'Technoriti represents the relentless curiosity and technical prowess of young engineers — a national arena for builders, coders, and creators.',
            },
        ],
    },
    {
        id: 'co-convenors',
        title: 'Co-Convenors',
        tier: 'prominent',
        members: [
            {
                id: 'coconvenor-mintu',
                name: 'Dr. Mintu Singh',
                designation: 'Co-Convenor, Assistant Professor, Computer Science & Engineering',
                img: drMintuSinghImg,
                photos: [drMintuSinghImg],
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
                img: drShivRanjanKumarImg,
            },
            {
                name: 'Dr. Raj Anwit',
                designation: 'HoD, Computer Science and Engineering',
                img: drRajAnwitImg,
            },
            {
                name: 'Dr. Subodh Kumar Suman',
                designation: 'HoD, Civil Engineering',
                img: drSubodhKumarSumanImg,
                photoPosition: '50% 10%',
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
                img: drSangitaImg,
            },
            {
                name: 'Mr. Saurav',
                designation: 'Assistant Professor, Civil Engineering',
                img: mrSauravImg,
                photoPosition: '50% 8%',
            },
            {
                name: 'Dr. Shimpee Seema',
                designation: 'Assistant Professor, Electronics & Communication Engineering',
                img: drShimpeeSeemaImg,
            },
            {
                name: 'Dr. Abha Kumari',
                designation: 'Assistant Professor, Computer Science & Engineering',
                img: drAbhaKumariImg,
            },
            {
                name: 'Dr. Dibya Bharti',
                designation: 'Assistant Professor, Electrical Engineering',
            },
            {
                name: 'Dr. Paridhi Rai',
                designation: 'Assistant Professor, Mechanical Engineering',
                img: drParidhiRaiImg,
                photoPosition: '50% 15%',
            },
            {
                name: 'Dr. Ashish Kumar Singh',
                designation: 'Assistant Professor, Civil Engineering',
                img: drAshishKumarSinghImg,
                photoPosition: '50% 35%',
            },
            {
                name: 'Dr. Mukesh Kumar Rawanj',
                designation: 'Assistant Professor, Basic Science',
            },
            {
                name: 'Dr. Rajesh Kumar',
                designation: 'Assistant Professor, Basic Science',
                img: drRajeshKumarImg,
                photoPosition: '50% 20%',
            },
            {
                name: 'Mr. Janmejay Kumar',
                designation: 'Assistant Professor, Mechanical Engineering',
                img: mrJanmejayKumarImg,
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
                img: mrPushpendraDwivediImg,
                photoPosition: '50% 18%',
            },
            {
                name: 'Mrs. Baibhav Bishal',
                designation: 'Assistant Professor, Electrical Engineering',
            },
            {
                name: 'Mr. Rajkishor',
                designation: 'Assistant Professor, Civil Engineering',
                img: mrRajkishorImg,
                photoPosition: '50% 25%',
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
                img: drPrabhakarKumarImg,
            },
            {
                name: 'Mr. Raushan Kumar',
                designation: 'Assistant Professor, Mechanical Engineering',
                img: mrRaushanKumarImg,
            },
            {
                name: 'Mr. Manoj Kumar',
                designation: 'Assistant Professor, Mechanical Engineering',
                img: mrManojKumarImg,
            },
            {
                name: 'Mr. Kumar Gaurav',
                designation: 'Assistant Professor, Mechanical Engineering',
                img: mrKumarGauravImg,
                photoPosition: '50% 18%',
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
                img: mrCPSinghImg,
            },
            {
                name: 'Mr. Kumar Jyotiraditya',
                designation: 'Assistant Professor, Mechanical Engineering',
                img: mrKumarJyotiradityaImg,
                photoPosition: '50% 10%',
            },
            {
                name: 'Ms. Anshulee Patel',
                designation: 'Assistant Professor, Civil Engineering',
                img: msAnshuleePatelImg,
                photoPosition: '50% 18%',
            },
            {
                name: 'Mr. Shailesh Kumar',
                designation: 'Assistant Professor, Computer Science & Engineering',
                img: mrShaileshKumarImg,
                photoPosition: '50% 28%',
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
                img: drPunamPrabhaImg,
                photoPosition: '50% 20%',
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
                img: drRiteshKumarImg,
            },
            {
                name: 'Dr. Subhajit Das',
                designation: 'Assistant Professor, Basic Science',
            },
            {
                name: 'Dr. Rajesh Kumar',
                designation: 'Assistant Professor, Basic Science',
                img: drRajeshKumarImg,
                photoPosition: '50% 20%',
            },
            {
                name: 'Md. Arman Ahmad',
                designation: 'Assistant Professor, Basic Science',
            },
            {
                name: 'Mr. Rohit Kumar',
                designation: 'Assistant Professor, Electronics & Communication Engineering',
                img: mrRohitKumarImg,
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
                img: mrBikashKumarSahImg,
                photoPosition: '50% 15%',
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
                img: mrNikhilKumarImg,
                photoPosition: '50% 20%',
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
                img: drPunamPrabhaImg,
                photoPosition: '50% 20%',
            },
            {
                name: 'Dr. Poonam Kumari',
                designation: 'Assistant Professor, Electronics & Communication Engineering',
            },
            {
                name: 'Mr. Manoj Kumar',
                designation: 'Assistant Professor, Mechanical Engineering',
                img: mrManojKumarImg,
            },
            {
                name: 'Dr. Aprajita',
                designation: 'Assistant Professor, Basic Science',
            },
            {
                name: 'Mr. Raushan Kumar',
                designation: 'Assistant Professor, Mechanical Engineering',
                img: mrRaushanKumarImg,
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
