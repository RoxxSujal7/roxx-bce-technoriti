import sujalPortrait from '../assets/developers/portrait.webp';

export const DEVELOPER_DIRECTORY_URL = '/developers';

export const DEVELOPERS_LIST = [
  {
    id: 'sujal',
    slotLabel: 'Developer 1',
    name: 'Sujal Kumar',
    shortName: 'Sujal Kumar',
    initials: 'SK',
    photo: sujalPortrait,
    photoAlt: 'Portrait of Sujal Kumar',
    photoPosition: '50% 18%',
    bracketRole: '(Technical Lead • Full-Stack & Security)',
    roleTitle: 'Technical Lead • Full-Stack & Security Engineer',
    department: 'ECE • BCE Bhagalpur',
    batch: 'Batch 2024–2028',
    institution: 'Bhagalpur College of Engineering, Bhagalpur',
    route: '/developers/sujal',
    accent: 'violet',
    summary:
      "Technical lead for the Technoriti '27 platform: designed the database security model and role-based access, built authentication and two-factor admin login, and led integration, testing and release.",
    focusAreas: [
      'Database Security Model, RLS & Role-Based Access',
      'Authentication, Google Sign-in & Two-Factor Admin Login',
      'Admin Backend, Test Coverage & Release Quality',
    ],
    stack: ['TypeScript', 'React', 'Supabase', 'PostgreSQL', 'Deno Edge', 'Three.js'],
  },
  {
    id: 'aashutosh',
    slotLabel: 'Developer 2',
    name: 'Aashutosh Kumar Mishra',
    shortName: 'Aashutosh Kumar Mishra',
    initials: 'AK',
    photo: `${process.env.PUBLIC_URL || ''}/developers/aashutosh.jpeg`,
    photoAlt: 'Portrait of Aashutosh Kumar Mishra',
    photoPosition: '42% 32%',
    bracketRole: '(Backend & UI • Backend Architect)',
    roleTitle: 'Backend Architect • Backend & UI Systems Engineer',
    department: 'M&C • BCE Bhagalpur',
    batch: 'BCE Bhagalpur',
    institution: 'Bhagalpur College of Engineering, Bhagalpur',
    route: '/developers/aashutosh',
    accent: 'cyan',
    summary:
      'Built the PostgreSQL database, Supabase Edge Functions, authentication controls, and interactive portal UI for Technoriti \u201927.',
    focusAreas: [
      'PostgreSQL, RLS & RPC Functions',
      'Edge Functions & Payment Verification',
      'Registration, Dashboard & Admin UI',
    ],
    stack: ['Supabase', 'PostgreSQL', 'Deno Edge', 'React 18'],
  },
];

export const AASHUTOSH_ARCHITECT_MODULES = [
  {
    id: 'registration-engine',
    category: 'REGISTRATION FLOW',
    title: 'Registration & Team Flow',
    route: '/register',
    ctaLabel: 'Open Registration',
    description:
      '4-step event registration with server-side fee calculation, UPI QR & screenshot submission, and live team name checks per event.',
    highlights: [
      'Server-side fee calculation',
      'Unique team name check per event',
      '12-digit UTR & payment screenshot upload',
    ],
  },
  {
    id: 'delegate-dashboard',
    category: 'PARTICIPANT PORTAL',
    title: 'Participant Dashboard & Teams',
    route: '/dashboard',
    ctaLabel: 'View Dashboard',
    description:
      'Participant dashboard to check event passes, edit registration details, share TR27 invite codes, and join teams.',
    highlights: [
      'Join teams with size limit checks',
      'Edit submitted registration details',
      'Pass view for leaders & teammates',
    ],
  },
  {
    id: 'admin-command-center',
    category: 'STAFF CONSOLE',
    title: 'Admin & Coordinator Portal',
    route: '/admin-login',
    ctaLabel: 'Staff Portal',
    description:
      'Two-factor protected staff portal with role-based access, UPI payment review, CSV export, analytics, and activity logs.',
    highlights: [
      'Role-based access & 2FA login',
      'Live competition & FAQ editor',
      'Pass code, team & roll search',
    ],
  },
  {
    id: 'catalog-sync',
    category: 'EVENT CATALOG',
    title: '26-Arena Live Sync',
    route: '/events',
    ctaLabel: 'Explore 26 Arenas',
    description:
      'Keeps competition rules, fees, and team limits updated from Supabase across the events, registration, and dashboard pages.',
    highlights: [
      'Live updates from Supabase database',
      'Bundled event data fallback',
      'Synced team limits across all forms',
    ],
  },
];

export const AASHUTOSH_PILLARS = {
  backend: {
    eyebrow: '01 // BACKEND ARCHITECTURE',
    title: 'Database, Edge Functions & Access Control',
    points: [
      'PostgreSQL tables, unique team-name constraints, and SQL RPC functions for creating, editing, and joining team registrations.',
      'Supabase Deno Edge Functions for registration submission, UPI/UTR payment verification, staff management, and event updates.',
      'Row-Level Security (RLS) policies, two-factor admin login, request validation, and staff action logs.',
    ],
  },
  frontend: {
    eyebrow: '02 // FRONTEND & PORTAL UI',
    title: 'Registration, Dashboard & Admin Interface',
    points: [
      'Multi-step Registration (/register) and Participant Dashboard (/dashboard) with live team name availability checks.',
      'Admin & Coordinator Console (/admin) with analytics charts, payment inspection drawer, and event/FAQ management.',
      'Synchronized dark and light theme styling, accessible form validation, and automated tests for core security rules.',
    ],
  },
};

export function getDeveloperBySlug(slug) {
  return DEVELOPERS_LIST.find((dev) => dev.id === slug) || null;
}
