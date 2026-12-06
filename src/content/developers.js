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
    bracketRole: '(Full-Stack Developer)',
    roleTitle: 'Full-Stack Developer',
    department: 'ECE • BCE Bhagalpur',
    batch: 'Batch 2024–2028',
    institution: 'Bhagalpur College of Engineering, Bhagalpur',
    route: '/developers/sujal',
    accent: 'violet',
    summary:
      'Designs and builds interactive 3D web experiences, motion UI, and full-stack campus portals.',
    focusAreas: [
      '3D Helix & Motion Showcase UI',
      'Festival Brand & Visual System',
      'Full-Stack Campus Web Portals',
    ],
    stack: ['React', 'TypeScript', 'Three.js', 'GSAP'],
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
      'Architected the PostgreSQL backend, Edge APIs, security controls, and interactive UI portals for Technoriti \u201927.',
    focusAreas: [
      'PostgreSQL, RLS & Transactional RPCs',
      'Deno Edge APIs & Zero-Trust Pricing',
      'Registration, Dashboard & Admin UI',
    ],
    stack: ['Supabase', 'PostgreSQL', 'Deno Edge', 'React 18'],
  },
];

export const AASHUTOSH_ARCHITECT_MODULES = [
  {
    id: 'registration-engine',
    category: 'FULL-STACK FLOW',
    title: 'Registration & Team Engine',
    route: '/register',
    ctaLabel: 'Open Registration',
    description:
      '4-step validated registration flow with server-computed pricing, offline UPI QR, and live unique Team Name checks per competition.',
    highlights: [
      'Server-side fee calculation',
      'Per-event unique Team Name index',
      '12-digit UTR & idempotency checks',
    ],
  },
  {
    id: 'delegate-dashboard',
    category: 'PARTICIPANT UI',
    title: 'Delegate Dashboard & Squads',
    route: '/dashboard',
    ctaLabel: 'View Dashboard',
    description:
      'Authenticated hub to manage passes, edit team details, generate TR27 invite codes, and join teammate squads.',
    highlights: [
      'Atomic team join with size caps',
      'Live editable registration details',
      'Unified leader & teammate pass view',
    ],
  },
  {
    id: 'admin-command-center',
    category: 'STAFF CONSOLE',
    title: 'MFA Admin & Coordinator Portal',
    route: '/admin-login',
    ctaLabel: 'Staff Portal',
    description:
      'AAL2 TOTP MFA staff portal with strict role separation, payment verification, CSV export, analytics, and audit logs.',
    highlights: [
      'Strict RBAC & TOTP MFA gate',
      'Live competition & FAQ editor',
      'Pass code, team & roll search',
    ],
  },
  {
    id: 'catalog-sync',
    category: 'LIVE CATALOG',
    title: 'Dynamic 26-Arena Sync',
    route: '/events',
    ctaLabel: 'Explore 26 Arenas',
    description:
      'Real-time catalog hydration merging bundled fallback data with live Supabase competition edits across all pages.',
    highlights: [
      'Single source of truth with DB sync',
      'Resilient anonymous REST fallback',
      'Synced team limits across all forms',
    ],
  },
];

export const AASHUTOSH_PILLARS = {
  backend: {
    eyebrow: '01 // BACKEND ARCHITECT',
    title: 'Database, Edge Functions & Access Control',
    points: [
      'PostgreSQL schemas, partial unique indexes, and PL/pgSQL RPCs (`create_registration_tx`, `update_registration_tx`, `join_registration_by_code_tx`, `check_team_name_availability`).',
      'Supabase Deno Edge Functions for registrations, UTR verification, staff rosters, and live event management.',
      'Fail-closed RLS policies, TOTP MFA staff gating, rate-limiting hooks, and immutable audit trails.',
    ],
  },
  frontend: {
    eyebrow: '02 // FULL-STACK UI SYSTEMS',
    title: 'Interactive Application UI & State Architecture',
    points: [
      'Multi-step Registration (`/register`) and Delegate Dashboard (`/dashboard`) with live debounced team-name conflict feedback.',
      'Admin & Coordinator Console (`/admin`) with Recharts analytics, payment inspection drawers, and full competition CMS.',
      'Synchronized dark/light theme tokens, accessible forms, and Jest security regression tests.',
    ],
  },
};

export function getDeveloperBySlug(slug) {
  return DEVELOPERS_LIST.find((dev) => dev.id === slug) || null;
}
