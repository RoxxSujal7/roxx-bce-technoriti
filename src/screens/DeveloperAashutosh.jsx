import React from "react";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  CheckCircle2,
  ShieldCheck,
  Workflow,
} from "lucide-react";
import { Container } from "react-bootstrap";
import { ThemedGravityStars } from "../components/ui/themed-gravity-stars";
import Elias from "../components/ui/elias-author-hero";
import { FONT_CSS } from "../components/ui/elias-fonts";
import {
  AASHUTOSH_ARCHITECT_MODULES,
  AASHUTOSH_PILLARS,
  getDeveloperBySlug,
} from "../content/developers";
import { prefetchRoute } from "../lib/routePrefetch";
import "./DeveloperAashutosh.scss";

const REVEAL_EASE = [0.22, 1, 0.36, 1];

const STACK_GROUPS = [
  {
    title: "Backend, Database & Security",
    items: [
      "PostgreSQL Schema & Migrations",
      "SQL RPC Functions",
      "Row-Level Security (RLS)",
      "Supabase Edge Functions (Deno)",
      "Role-Based Access Control",
      "Two-Factor Auth (2FA / TOTP)",
      "Unique Team Name Constraints",
      "UPI / UTR Payment Validation",
    ],
  },
  {
    title: "Frontend UI & Portal Systems",
    items: [
      "React 18",
      "TypeScript & JSX",
      "React Router & Route Prefetch",
      "Multi-Step Registration Forms",
      "Dashboard & Team Invite Flows",
      "Admin Panel & Analytics Charts",
      "Dark / Light Theme Support",
      "Jest Automated Tests",
    ],
  },
];

const DeveloperAashutosh = () => {
  const developer = getDeveloperBySlug("aashutosh");

  const eliasBooks = [
    {
      label: "Core Layer 01",
      title: "PostgreSQL, RLS & RPC Functions",
      coverLines: ["Postgres,", "RLS &", "RPC"],
      topics: ["PostgreSQL", "Supabase", "Role Access"],
      art: "sunrise",
      colors: { cover: "#e8eef2", type: "#12202c", spine: "#cfdbe3" },
      chapter: "Layer 01",
      chapterTitle: "PostgreSQL, RLS & RPC",
      text: "Designed relational schemas, row-level security policies, and transactional SQL RPC functions powering registration integrity.",
    },
    {
      label: "Core Layer 02",
      title: "Edge Functions & Payment Verification",
      coverLines: ["Edge APIs", "& Payment", "Checks"],
      topics: ["Deno Edge", "Supabase", "UPI / UTR"],
      art: "lamp",
      colors: { cover: "#e2eff3", type: "#0f2830", spine: "#c4dfe8" },
      chapter: "Layer 02",
      chapterTitle: "Edge Functions & UTR",
      text: "Built server-side Deno Edge Functions for team registration, join flows, and UTR payment verification without client trust.",
    },
    {
      label: "Core Layer 03",
      title: "Registration, Dashboard & Admin UI",
      coverLines: ["Portal UI", "& Admin", "Systems"],
      topics: ["React 18", "Portal UI", "2FA Login"],
      art: "path",
      colors: { cover: "#eef2f5", type: "#16232e", spine: "#d7e1e8" },
      chapter: "Layer 03",
      chapterTitle: "Portal UI & 2FA",
      text: "Engineered multi-step event registration, team management dashboards, entry passes, and admin verification workflows.",
    },
  ];

  return (
    <div className="dev-aashutosh-page">
      <style>{FONT_CSS}</style>

      <div className="dev-aashutosh-elias-wrap">
        <Elias
          className="dev-aashutosh-elias"
          brand={{ name: "Aashutosh", href: "#/developers/aashutosh" }}
          navLinks={{
            left: [
              { label: "Developers", href: "#/developers" },
              { label: "Sujal", href: "#/developers/sujal" },
            ],
            right: [
              {
                label: "Aashutosh",
                href: "#/developers/aashutosh",
                active: true,
              },
              { label: "Register", href: "#/register" },
            ],
          }}
          navCta={{ label: "Dashboard", href: "#/dashboard" }}
          navStatus={{
            label: "Technoriti '27",
            detail: "BCE Bhagalpur",
          }}
          name={{ first: "Aashutosh", last: "Mishra" }}
          portrait={
            developer?.photo
              ? {
                  src: developer.photo,
                  alt: developer.photoAlt || developer.name,
                  width: 1000,
                  height: 1200,
                }
              : undefined
          }
          intro={{
            roles: [],
            headline: [],
            description: "",
          }}
          books={eliasBooks}
          bookCard={{
            href: "#/developers/aashutosh",
            open: "Inspect",
            close: "Close and show the next layer",
            folio: "01",
          }}
          letter={{
            eyebrow: "Technoriti '27",
            greeting: "Dear tomorrow,",
            stamp: "Shipped",
            postmark: "BCE",
            seal: "AM",
            sealing: "Sealing for",
            counter: "Note",
            messages: [
              "Every schema migration, RLS policy, and edge function was built so participants can register, form teams, and verify passes without friction.",
              "From atomic team creation to server-side payment checks, the portal keeps every state transition predictable and auditable.",
              "Whether you are checking in a team or auditing registrations in the admin panel, the system is ready for Technoriti ’27.",
              "Built with care at Bhagalpur College of Engineering for the Mathematics & Computing community.",
            ],
          }}
        />
      </div>

      <ThemedGravityStars count={100} className="dev-aashutosh-stars">
        <Container className="dev-aashutosh-container">
          {/* Two Core Engineering Pillars */}
          <section className="dev2-pillars-section" aria-labelledby="dev2-pillars-heading">
            <div className="dev2-section-head">
              <span className="dev2-section-kicker">CORE WORK</span>
              <h2 id="dev2-pillars-heading" className="dev2-section-title">
                Backend &amp; Portal Engineering
              </h2>
            </div>

            <div className="dev2-pillars-grid">
              <motion.article
                className="dev2-pillar-card"
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                whileHover={{ y: -4 }}
                transition={{ duration: 0.46, delay: 0.14, ease: REVEAL_EASE }}
              >
                <div className="dev2-pillar-top">
                  <div className="dev2-pillar-icon" aria-hidden="true">
                    <ShieldCheck size={20} />
                  </div>
                  <div>
                    <div className="dev2-pillar-eyebrow">{AASHUTOSH_PILLARS.backend.eyebrow}</div>
                    <h3 className="dev2-pillar-title">{AASHUTOSH_PILLARS.backend.title}</h3>
                  </div>
                </div>
                <ul className="dev2-pillar-list">
                  {AASHUTOSH_PILLARS.backend.points.map((point) => (
                    <li key={point}>
                      <CheckCircle2 size={15} aria-hidden="true" className="dev2-check-icon" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </motion.article>

              <motion.article
                className="dev2-pillar-card"
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                whileHover={{ y: -4 }}
                transition={{ duration: 0.46, delay: 0.22, ease: REVEAL_EASE }}
              >
                <div className="dev2-pillar-top">
                  <div className="dev2-pillar-icon" aria-hidden="true">
                    <Workflow size={20} />
                  </div>
                  <div>
                    <div className="dev2-pillar-eyebrow">{AASHUTOSH_PILLARS.frontend.eyebrow}</div>
                    <h3 className="dev2-pillar-title">{AASHUTOSH_PILLARS.frontend.title}</h3>
                  </div>
                </div>
                <ul className="dev2-pillar-list">
                  {AASHUTOSH_PILLARS.frontend.points.map((point) => (
                    <li key={point}>
                      <CheckCircle2 size={15} aria-hidden="true" className="dev2-check-icon" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </motion.article>
            </div>
          </section>

          {/* Shipped Modules */}
          <section
            id="aashutosh-modules"
            className="dev2-modules-section"
            aria-labelledby="dev2-modules-heading"
          >
            <div className="dev2-section-head">
              <span className="dev2-section-kicker">PORTAL MODULES</span>
              <h2 id="dev2-modules-heading" className="dev2-section-title">
                Live Modules Built for Technoriti &apos;27
              </h2>
            </div>

            <div className="dev2-modules-grid">
              {AASHUTOSH_ARCHITECT_MODULES.map((mod, idx) => (
                <motion.article
                  key={mod.id}
                  className="dev2-module-card"
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  whileHover={{ y: -4 }}
                  transition={{ duration: 0.44, delay: 0.08 + idx * 0.07, ease: REVEAL_EASE }}
                >
                  <div className="dev2-module-meta">{mod.category}</div>
                  <h3 className="dev2-module-title">{mod.title}</h3>
                  <p className="dev2-module-desc">{mod.description}</p>
                  <ul className="dev2-module-highlights">
                    {mod.highlights.map((hl) => (
                      <li key={hl}>{hl}</li>
                    ))}
                  </ul>
                  <Link
                    to={mod.route}
                    onMouseEnter={() => prefetchRoute(mod.route)}
                    onFocus={() => prefetchRoute(mod.route)}
                    className="dev2-module-link"
                  >
                    <span>{mod.ctaLabel}</span>
                    <ArrowUpRight size={15} aria-hidden="true" />
                  </Link>
                </motion.article>
              ))}
            </div>
          </section>

          {/* Tech Stack Matrix */}
          <section className="dev2-stack-section" aria-labelledby="dev2-stack-heading">
            <div className="dev2-section-head">
              <span className="dev2-section-kicker">TECHNOLOGY STACK</span>
              <h2 id="dev2-stack-heading" className="dev2-section-title">
                Tools &amp; Stack
              </h2>
            </div>

            <div className="dev2-stack-grid">
              {STACK_GROUPS.map((group, idx) => (
                <motion.div
                  key={group.title}
                  className="dev2-stack-card"
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  whileHover={{ y: -3 }}
                  transition={{ duration: 0.42, delay: 0.08 + idx * 0.09, ease: REVEAL_EASE }}
                >
                  <h3 className="dev2-stack-card-title">{group.title}</h3>
                  <div className="dev2-stack-pills">
                    {group.items.map((tech) => (
                      <span key={tech} className="dev2-stack-pill">
                        {tech}
                      </span>
                    ))}
                  </div>
                </motion.div>
              ))}
            </div>
          </section>
        </Container>
      </ThemedGravityStars>
    </div>
  );
};

export default DeveloperAashutosh;
