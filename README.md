# ROXX TECHNORITI '27

> **Official web application for TECHNORITI '27 — the annual technical & cultural festival of Bhagalpur College of Engineering, Bhagalpur (BCE Bhagalpur).**
>
> **Owner:** Sujal Kumar (`RoxxSujal7`)
> **Contributor:** Aashutosh Mishra (`mishra-aashu`)

---

## Live Homepage Preview

![TECHNORITI '27 Homepage](docs/assets/home-preview.png)

---

## System Architecture

> Interactive explorable diagram: [docs/architecture/technoriti-architecture.html](docs/architecture/technoriti-architecture.html)

![TECHNORITI '27 Platform Architecture](docs/assets/architecture-diagram.png)

---

## 1. Project Overview

**ROXX TECHNORITI** is the production full-stack festival platform powering **TECHNORITI '27** ([technoritibce.in](https://technoritibce.in)). Built with **React 18**, **TypeScript**, **Tailwind CSS**, **Sass**, **Bootstrap 5**, **Three.js / Framer Motion**, and **Supabase** (PostgreSQL + RLS + RPCs + 15 Deno Edge Functions), it handles public showcases, multi-step delegate registration and UPI verification, QR pass generation, multi-checkpoint gate/event/mess/hostel attendance scanning with live Telegram alerts, and role-based administration.

---

## 2. Key Features

- **4-Step Delegate Registration & Draft Resumption (`/register`):** Guided flow (`Delegate Info → Arenas → Stay & Mess → Review & Pay`) featuring Bihar college selection (`src/content/colleges.jsx`), server-computed fee calculation (`₹250` first competition + `₹100` per additional competition), team creation/joining, individual or team stay billing, unpaid draft editing (`/dashboard/edit/:registrationId`), and 12-digit UTR + screenshot submission.
- **26 Official Competition Arenas (`src/content/events.jsx`):** Canonical dataset across 5 categories (*Coding & Cybersecurity*, *Robotics & Hardware*, *Design, Civil & Mechanical*, *Cultural & Literary Arena*, and *Esports & Gaming*), displayed via **Cinematic List** (`CinematicList.jsx`), **Curved Lens WebGL** (`CurvedLensCarousel.jsx`), and the homepage **3D Halo Reel** (`HaloReel.jsx`).
- **QR Entry Pass & Multi-Checkpoint Attendance (`/verify/:code`, `/staff`, `/staff/list`):** Printable QR delegate passes (`EntryPassPrintModal.jsx`), mobile camera QR scanner (`qr-scanner`), day-wise Mess/Hostel (`day1..day7`), Gate Entry, and per-competition check-ins, plus live **Telegram Bot** alerts on QR lookups and check-ins.
- **Hardened Authentication & RBAC (`/signin`, `/signup`, `/admin-login`, `/admin`):** Supabase Auth with Google OAuth / Email OTP + password, Cloudflare Turnstile widget (`TurnstileWidget.tsx`), HMAC device-identity verification (`_shared/device.ts`), short-ID staff login normalization, TOTP MFA enforcement (`AAL2`) for privileged accounts, and strict roles (`super_admin`, `admin`, `coordinator`, `gate_staff`, `participant`).
- **Accommodation & Mess Tariff System (`/accommodation`):** Verified tariff tiers (Lodging, Mess, Complete Stay) synced with server-side stay validation.
- **Official Downloads, Tutorials, Sponsors & Leadership (`/downloads`, `/sponsors`, `/team`):** Dynamic Supabase-backed notices/downloads with single-click **Download & Read** in-page PDF viewing (`@embedpdf/*` + sanitized URLs + blob downloads), a **Tutorials** sub-section (`/downloads#tutorials`) with click-to-open `youtube-nocookie.com` video popover guides (`TutorialVideosSection.tsx` + local thumbnails), holographic sponsor cards (`HoloCard`), faculty & committee leadership showcase, and dedicated developer portfolios (`/developers`, `/developers/sujal`, `/developers/aashutosh`).
- **Observability & Telemetry:** Integrated **Vercel Web Analytics** (`@vercel/analytics/react`) and **Vercel Speed Insights** (`@vercel/speed-insights/react`).

---

## 3. Technology Stack

| Category | Technologies |
| :--- | :--- |
| **Core Framework** | React `18.2.0`, React DOM `18.2.0`, Create React App (`react-scripts` `5.0.1`) via CRACO (`^7.1.0`) |
| **Language & Typings** | TypeScript (`5.4.5`), JavaScript (ES2022) |
| **Styling & UI** | Tailwind CSS (`3.4.19`), Sass (`1.54.9`), Bootstrap `5.2.1`, `react-bootstrap` `2.5.0`, `@shadcn/react` `0.3.1`, Radix UI |
| **Animation & 3D** | Framer Motion (`11`), Motion (`14.14.0`), GSAP (`3.15.1`), Three.js (`0.187.0`), Recharts (`2.15.4`), Canvas 2D |
| **PDF, QR & Utilities** | `@embedpdf/*` (`2.14.4`), `pdf-lib` (`^1.17.1`), `qr-scanner` (`1.4.2`), `qrcode` (`1.5.4`), Lucide React (`1.78.0`), React Icons (`4.4.0`), `clsx`, `tailwind-merge` |
| **Routing & Telemetry** | React Router DOM (`6.4.0`) with `BrowserRouter` (plus legacy `#/` hash normalization), `@vercel/analytics`, `@vercel/speed-insights` |
| **Backend & Security** | Supabase (`@supabase/supabase-js` `2.119.2`), PostgreSQL RLS, 65 SQL migrations, transactional RPCs & Auth Hooks, 15 Deno Edge Functions |
| **Hosting & CI** | Vercel (`vercel.json` CSP, HSTS, `Permissions-Policy`, SPA rewrites), Apache (`.htaccess`), & GitHub Actions |

---

## 4. Application Routes (`BrowserRouter`)

Defined in [src/index.js](src/index.js) with lazy-loaded route chunks:

| Route Path | Screen | Purpose |
| :--- | :--- | :--- |
| `/` | `App.jsx` | Homepage: Hero Title Jumbotron, 3-Row Topic Slider, 3D Halo Reel, About, FAQ, Halftone Wordmark Footer |
| `/events` | `Events.jsx` | 26 Competition Arenas with search, category filters, Cinematic List & Curved Lens WebGL views |
| `/events/timeline` | `EventTimeline.jsx` | Festival schedule & timeline view |
| `/accommodation` | `Accommodation.jsx` | Campus Lodging & Mess tariff plans, stay rules, FAQ |
| `/downloads`, `/downloads#tutorials` | `Downloads.jsx` | Official notices, rulebooks, documents, and step-by-step video tutorials |
| `/sponsors` | `Sponsors.jsx` | Festival partners and sponsorship inquiry |
| `/team` | `Team.jsx` | Patron faculty, steering committee, and institutional leadership |
| `/developers`, `/developers/sujal`, `/developers/aashutosh` | `DevelopersHub.jsx`, `Developers.tsx`, `DeveloperAashutosh.jsx` | Developer portfolios & engineering showcase |
| `/about`, `/faq`, `/contact`, `/policies` | `About.jsx`, `FaqPage.jsx`, `Contact.jsx`, `Legal.jsx` | Institutional details, FAQs, campus contacts, and legal policies |
| `/register` | `Register.jsx` | 4-step delegate/team registration, fee calculation, stay selection & UTR submission |
| `/signin`, `/signup` | `Auth.jsx` | Participant sign-in & sign-up portal (`auth-fuse.tsx`) |
| `/dashboard`, `/dashboard/edit/:registrationId` | `Dashboard.jsx` | Delegate pass viewer, QR print modal, UTR/stay updates, draft resumption |
| `/admin-login` | `AdminLogin.jsx` | Staff/Admin sign-in portal (`neural-access-login.tsx`) with short-ID & MFA support |
| `/admin` | `Admin.jsx` | RBAC operations console (registrations, UTR verification, analytics, competitions, admins, notices) |
| `/staff`, `/staff/list` | `StaffAttendance.jsx`, `StaffList.jsx` | Staff QR scanner, manual pass lookup, multi-checkpoint check-in & roster |
| `/verify/:code`, `/verify` | `VerifyPass.jsx` | Pass verification lookup & checkpoint status view |
| `/pdf-demo` *(dev-only)* | `PdfDemo.tsx` | Local PDF reader playground (excluded from production builds; routes to `/404` in production) |
| `/404`, `*` | `NotFound.tsx` | Interactive lost-in-space 404 page (`DriftSpace404`) |

---

## 5. Backend Architecture (Supabase & 15 Edge Functions)

All privileged operations run through **Deno Edge Functions** under `supabase/functions/` with strict origin-checked CORS (`_shared/cors.ts`), rate limiting (`_shared/rateLimit.ts`), server-verified JWT + role checks (`_shared/auth.ts`), fail-closed Turnstile/auth-gate checks, HMAC device validation (`_shared/device.ts`), and transactional database enforcement (including `private.utr_ledger`, server-side `registration_open` / `registration_closes_at` gates, and Postgres `before_user_created` / `custom_access_token` Auth Hooks):

| Edge Function | Responsibility |
| :--- | :--- |
| `device-init` | Issues HMAC-signed device tokens for auth rate-limiting and client binding |
| `auth-email-gate` | Enforces cooldowns, fail-closed Turnstile & portal gate checks, redirect allowlist, and email provider routing |
| `create-registration` | Server-validated registration & team creation (`create_registration_tx`) |
| `update-registration` | Edits unpaid registration drafts, arenas, and accommodation options |
| `join-registration` | Team join, preview suggestions, and member removal with team-size guards |
| `submit-utr` | Validates 12-digit UTRs, `private.utr_ledger` uniqueness, and payment screenshot metadata |
| `get-my-registrations` | Returns authenticated delegate passes, team members, and stay status |
| `verify-payment` | Admin/Super Admin payment, refund-review & accommodation UTR approval/rejection + email notification |
| `get-admin-registrations` | Admin dashboard overview, status filters, analytics, trends, and CSV export |
| `get-coordinator-registrations` | Competition-scoped coordinator roster (with server-side phone masking for coordinators) |
| `manage-competitions` | Admin/Super Admin competition visibility, closing timestamp, and pricing/registration toggles |
| `manage-admins` | Super Admin role management (`admin`, `coordinator`, `gate_staff`, etc.) |
| `manage-documents` | Official document & notice management |
| `send-closing-reminders` | Cron-authenticated team-leader closing reminder emails (`7/3/1` day milestones) with daily cap & Resend rate-limit guards |
| `verify-pass` | Staff/Coordinator/Gate-Staff pass lookup, Gate/Competition/Mess/Hostel check-ins, and Telegram notifications |

---

## 6. Official 26 Competitions Roster

Centralized in [src/content/events.jsx](src/content/events.jsx) (synchronized with `public.competitions` `num_id` `1..26`):

| # | Slug | Competition Title | Category |
| :-: | :--- | :--- | :--- |
| 1 | `hackathon` | The Limited-AI Hackathon | Coding & Cybersecurity |
| 2 | `codechaos` | Code Chaos | Coding & Cybersecurity |
| 3 | `codingquiz` | The Coding Quiz Challenge | Coding & Cybersecurity |
| 4 | `cyberctf` | Cybersecurity Capture The Flag (CTF) | Coding & Cybersecurity |
| 5 | `openinnovation` | The Open Innovation Challenge | Robotics & Hardware |
| 6 | `mazesolver` | The Maze Solver | Robotics & Hardware |
| 7 | `hurdlemania` | Hurdle-Mania: A Robotics Challenge | Robotics & Hardware |
| 8 | `linefollower` | Line Follower Robo-Race | Robotics & Hardware |
| 9 | `circuitinnovators` | Circuit Innovators Challenge | Robotics & Hardware |
| 10 | `matlab` | MATLAB Challenge | Robotics & Hardware |
| 11 | `robosoccer` | RoboSoccer - Robotics Football | Robotics & Hardware |
| 12 | `robosumo` | Robo Sumo Tournament - Heavy Robotics / Combat | Robotics & Hardware |
| 13 | `robowar` | Robo-War | Robotics & Hardware |
| 14 | `bridgeit` | BRIDGE IT - Load Bearing Challenge | Design, Civil & Mechanical |
| 15 | `buildit` | BUILD IT - Tower Challenge | Design, Civil & Mechanical |
| 16 | `seismicsurvivor` | SEISMIC SURVIVOR - Earthquake-Proof Building | Design, Civil & Mechanical |
| 17 | `rcthrust` | RC Thrust Challenge - Aerospace / Propulsion | Design, Civil & Mechanical |
| 18 | `solidworks` | SolidWorks Design Challenge - CAD / Mechanical Design | Design, Civil & Mechanical |
| 19 | `quiz` | Quiz Competition | Cultural & Literary Arena |
| 20 | `paintball` | PaintBall and Fun Event | Cultural & Literary Arena |
| 21 | `nukkad` | Nukkad Natak | Cultural & Literary Arena |
| 22 | `singing` | Singing (Solo / Group) | Cultural & Literary Arena |
| 23 | `dancing` | Dance (Solo / Group) | Cultural & Literary Arena |
| 24 | `freefire` | FreeFire E-Sports | Esports & Gaming |
| 25 | `bgmi` | BGMI E-Sports | Esports & Gaming |
| 26 | `chesscom` | Chess.com E-Sports | Esports & Gaming |

---

## 7. Getting Started

### Prerequisites

- **Node.js:** v18+ (npm v8+)
- **Deno:** v2+ (for Edge Function type checks and `supabase/tests/edge_security_test.ts`)

### Installation

> `@shadcn/react` declares a `react >= 19` optional peer dependency while this app runs React `18.2.0`; install with `--legacy-peer-deps`.

```bash
git clone https://github.com/RoxxSujal7/roxx-bce-technoriti.git
cd roxx-bce-technoriti
npm install --legacy-peer-deps
```

### Environment Variables & Server Secrets

Copy [.env.example](.env.example) to `.env.local` for local development (never commit `.env.local` or secrets):

- **Frontend (`REACT_APP_*` in `.env.local` / Vercel):**
  - `REACT_APP_SUPABASE_URL`
  - `REACT_APP_SUPABASE_ANON_KEY`
  - `REACT_APP_SITE_URL` *(optional canonical origin override)*
  - `REACT_APP_REGISTRATION_OPEN` *(optional local registration-gate lock override)*
  - `REACT_APP_TURNSTILE_SITE_KEY` *(Cloudflare Turnstile site key; required alongside `TURNSTILE_SECRET_KEY`)*
  - `REACT_APP_UPI_VPA`, `REACT_APP_UPI_PAYEE_NAME` *(optional overrides)*
- **Supabase Edge Function Secrets (`supabase secrets set`):**
  - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ALLOWED_ORIGINS`
  - `DEVICE_TOKEN_SECRET`, `DEVICE_TOKEN_SECRET_PREVIOUS`, `TURNSTILE_SECRET_KEY`
  - `REGISTRATION_OPEN`, `ENFORCE_PRIVILEGED_MFA`, `ENFORCE_COORDINATOR_MFA`
  - `RESEND_API_KEY`, `EMAIL_FROM`
  - `REMINDER_CRON_SECRET`, `REMINDER_DAILY_CAP` *(keep `REMINDER_CRON_SECRET` unset until a closing date is configured)*
  - `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` *(live check-in notifications)*

### Running Locally

```bash
npm start
```

Opens at `http://localhost:3000`.

---

## 8. Quality Verification & Tests

```bash
# TypeScript static type check
npx tsc --noEmit

# Unit & security tests (use --runInBand on Windows to avoid parallel timer contention)
CI=true npm test -- --watchAll=false --runInBand

# Production build (runs tsc --noEmit && craco build; zero warnings allowed when CI=true)
CI=true npm run build

# Deno Edge Function type checks & security suite (do not stage deno.lock)
deno check --no-lock supabase/functions/*/index.ts
deno test --no-lock --allow-env --allow-read=supabase/migrations supabase/tests/edge_security_test.ts
```

---

## 9. Deploying & Known Limitations

- **Frontend (Vercel & Apache fallback):** Configured in [vercel.json](vercel.json) and [public/.htaccess](public/.htaccess) (`npm install --legacy-peer-deps`, `npm run build`, output `build/`, strict `Content-Security-Policy` including `frame-src https://challenges.cloudflare.com https://www.youtube-nocookie.com`, `HSTS`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(self)`).
- **Festival Month & Database Sync:** All user-facing frontend labels are updated to **February 2027**. Apply forward-only migration [20261219000001_update_event_date_february_2027.sql](supabase/migrations/20261219000001_update_event_date_february_2027.sql) on staging/production to update `public.competitions.event_date` rows.
- **Latest Verified Snapshot (`main` @ `581f445`):** `23/23` Jest suites (`183/183` tests), `15/15` Deno Edge checks, `43/43` Deno security tests, `npx tsc --noEmit` PASS, `CI=true npm run build` PASS.
- **Backend & Release Cutover:** Follow [docs/RELEASE_RUNBOOK.md](docs/RELEASE_RUNBOOK.md) for the exact production migration order, secrets checklist, Edge Function deployment, Postgres Auth Hooks wiring, smoke tests, and rollback steps:

```bash
npx supabase@latest functions deploy --project-ref <PROJECT_REF> --use-api
```

- **Known Limitations:**
  - `react-scripts` (`5.0.1`) carries upstream webpack/tooling advisories reported by `npm audit`.
  - `pdfium.wasm` is loaded from `cdn.jsdelivr.net`, so the in-page PDF reader fails if that CDN is unreachable.
  - `public/images/astronaut.webp` is optional; without it, the `/404` page (`DriftSpace404`) renders its canvas fallback.
  - Parallel `npm test` can time out under CPU contention on Windows; run with `--runInBand`.
  - **Tutorial Video Guides (`/downloads#tutorials`):**
    1. *Create Account (`0:30`):* `https://youtu.be/k1IXiiI5tW4`
    2. *Team Leader Registration (`0:56`):* `https://youtu.be/fMKdt42tIbU`
    3. *Teammate Join & Payment (`0:50`):* `https://youtu.be/6x6_tf5tzrg`
  - Scheduled closing-reminder cron runs (`.github/workflows/closing-reminders.yml`), live Resend email sends, and live Google OAuth logins through the new Auth Hooks require live cutover verification after deploy.

---

## 10. Ownership & Credits

- **Project Owner:** **Sujal Kumar** (`RoxxSujal7`)
- **Contributor:** **Aashutosh Mishra** (`mishra-aashu`)
- **Festival:** TECHNORITI '27 — Bhagalpur College of Engineering, Bhagalpur (BCE Bhagalpur)
- **License:** Proprietary / All rights reserved by BCE Bhagalpur for TECHNORITI '27.
