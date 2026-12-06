import React from "react";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  CheckCircle2,
  Database,
  LayoutDashboard,
  Lock,
  Maximize2,
  Server,
  ShieldCheck,
  Terminal,
  UserRound,
  Workflow,
} from "lucide-react";
import { Container } from "react-bootstrap";
import DeveloperSwitcher from "../components/DeveloperSwitcher";
import ButtonWithIcon from "../components/ui/ButtonWithIcon";
import PhotoLightbox from "../components/PhotoLightbox";
import { ThemedGravityStars } from "../components/ui/themed-gravity-stars";
import {
  AASHUTOSH_ARCHITECT_MODULES,
  AASHUTOSH_PILLARS,
  getDeveloperBySlug,
} from "../content/developers";
import { prefetchRoute } from "../lib/routePrefetch";
import "./DeveloperAashutosh.scss";

const REVEAL_EASE = [0.22, 1, 0.36, 1];

const ARCHITECTURE_SNAPSHOT = [
  {
    icon: Database,
    label: "Database",
    value: "PostgreSQL + RLS & RPCs",
  },
  {
    icon: Server,
    label: "Edge APIs",
    value: "Deno Functions & Zero-Trust Pricing",
  },
  {
    icon: Lock,
    label: "Security",
    value: "RBAC + AAL2 TOTP MFA",
  },
  {
    icon: LayoutDashboard,
    label: "Portal UI",
    value: "Registration, Dashboard & Admin",
  },
];

const STACK_GROUPS = [
  {
    title: "Backend, Database & Security",
    items: [
      "PostgreSQL Schema & Migrations",
      "PL/pgSQL Transactional RPCs",
      "Row-Level Security (RLS)",
      "Supabase Edge Functions (Deno)",
      "Role-Based Access Control (RBAC)",
      "TOTP MFA (AAL2 Enforcement)",
      "Per-Event Unique Index Engine",
      "Audit Trail & UTR Validation",
    ],
  },
  {
    title: "Frontend UI & Portal Systems",
    items: [
      "React 18",
      "TypeScript & JSX",
      "React Router & Route Prefetch",
      "Multi-Step Forms & Deep Linking",
      "Dashboard & Team Invite Flows",
      "Admin CMS & Analytics Charts",
      "Dark / Light Design Tokens",
      "Jest Security Regression Suite",
    ],
  },
];

const DeveloperAashutosh = () => {
  const developer = getDeveloperBySlug("aashutosh");
  const [photoFailed, setPhotoFailed] = React.useState(false);
  const [lightboxOpen, setLightboxOpen] = React.useState(false);

  const scrollToModules = () => {
    const el = document.getElementById("aashutosh-modules");
    el?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="dev-aashutosh-page">
      <DeveloperSwitcher activeSlug="aashutosh" />

      <ThemedGravityStars count={100} className="dev-aashutosh-stars">
        <Container className="dev-aashutosh-container">
          {/* Executive Hero Section */}
          <section className="dev2-hero" aria-label="Developer 2 Overview">
            <div className="dev2-hero-copy">
              <motion.div
                className="dev2-eyebrow"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, ease: REVEAL_EASE }}
              >
                <Terminal size={13} aria-hidden="true" />
                <span>DEVELOPER 2 // BACKEND ARCHITECT &amp; UI SYSTEMS</span>
              </motion.div>

              <div className="dev2-name-mask">
                <motion.h1
                  className="dev2-name"
                  initial={{ opacity: 0, y: "100%" }}
                  animate={{ opacity: 1, y: "0%" }}
                  transition={{ duration: 0.52, delay: 0.08, ease: REVEAL_EASE }}
                >
                  {developer?.name}
                  <span className="dot_color">.</span>
                </motion.h1>
              </div>

              <motion.div
                className="dev2-role-stack"
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.42, delay: 0.16, ease: REVEAL_EASE }}
              >
                <div className="dev2-bracket-role">{developer?.bracketRole}</div>
                <div className="dev2-dept-text">
                  Mathematics &amp; Computing (M&amp;C) • {developer?.institution}
                </div>
              </motion.div>

              <motion.div
                className="dev2-hero-rule"
                initial={{ scaleX: 0, opacity: 0 }}
                animate={{ scaleX: 1, opacity: 1 }}
                transition={{ duration: 0.45, delay: 0.2, ease: REVEAL_EASE }}
                aria-hidden="true"
              />

              <motion.p
                className="dev2-bio"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.44, delay: 0.24, ease: REVEAL_EASE }}
              >
                {developer?.summary}
              </motion.p>

              <motion.div
                className="dev2-actions"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.44, delay: 0.3, ease: REVEAL_EASE }}
              >
                <ButtonWithIcon onClick={scrollToModules}>
                  Explore Architecture
                </ButtonWithIcon>
                <Link
                  to="/developers/sujal"
                  onMouseEnter={() => prefetchRoute("/developers/sujal")}
                  onFocus={() => prefetchRoute("/developers/sujal")}
                  className="dev2-pill-link"
                >
                  <span>Developer 1: Sujal Kumar</span>
                  <ArrowUpRight size={15} aria-hidden="true" />
                </Link>
              </motion.div>
            </div>

            <motion.aside
              className="dev2-profile-panel"
              aria-label="Portrait and System Architecture Snapshot"
              initial={{ opacity: 0, y: 20, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              whileHover={{ y: -4 }}
              transition={{ duration: 0.5, delay: 0.12, ease: REVEAL_EASE }}
            >
              <motion.div
                className="dev2-portrait-wrap"
                initial={{ opacity: 0, x: 24, scale: 0.94 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                transition={{ duration: 0.52, delay: 0.18, ease: REVEAL_EASE }}
              >
                {developer?.photo && !photoFailed ? (
                  <button
                    type="button"
                    className="dev2-portrait-btn"
                    onClick={() => setLightboxOpen(true)}
                    aria-label={`View full-screen photo of ${developer.name}`}
                    title="Click to view full-screen photo"
                  >
                    <img
                      src={developer.photo}
                      alt={developer.photoAlt || developer.name}
                      className="dev2-portrait-img"
                      style={{ objectPosition: developer.photoPosition || "42% 32%" }}
                      onError={() => setPhotoFailed(true)}
                    />
                    <span className="dev2-portrait-zoom" aria-hidden="true">
                      <Maximize2 size={14} />
                    </span>
                  </button>
                ) : (
                  <div
                    className="dev2-portrait-placeholder"
                    aria-label={`${developer?.name} portrait placeholder`}
                  >
                    <span>{developer?.initials || "AK"}</span>
                    <UserRound size={22} aria-hidden="true" />
                  </div>
                )}
              </motion.div>

              <div className="dev2-spec-column">
                <div className="dev2-spec-header">
                  <span className="dev2-spec-tag">PRODUCTION STACK</span>
                  <span className="dev2-spec-dot" aria-hidden="true" />
                </div>

                <div className="dev2-spec-list">
                  {ARCHITECTURE_SNAPSHOT.map((item) => {
                    const Icon = item.icon;
                    return (
                      <div key={item.label} className="dev2-spec-row">
                        <div className="dev2-spec-icon" aria-hidden="true">
                          <Icon size={15} />
                        </div>
                        <div className="dev2-spec-copy">
                          <div className="dev2-spec-label">{item.label}</div>
                          <div className="dev2-spec-value">{item.value}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </motion.aside>
          </section>

          {/* Two Core Engineering Pillars */}
          <section className="dev2-pillars-section" aria-labelledby="dev2-pillars-heading">
            <div className="dev2-section-head">
              <span className="dev2-section-kicker">ROLE &amp; OWNERSHIP</span>
              <h2 id="dev2-pillars-heading" className="dev2-section-title">
                Backend Architecture &amp; UI Systems Engineering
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
              <span className="dev2-section-kicker">SHIPPED PORTAL SYSTEMS</span>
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
                Tools &amp; Runtime Architecture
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

      <PhotoLightbox
        open={lightboxOpen && !photoFailed}
        src={developer?.photo || ""}
        alt={developer?.photoAlt || developer?.name || ""}
        photoPosition={developer?.photoPosition || "50% 20%"}
        badge={developer?.slotLabel || ""}
        department={developer?.department || ""}
        title={developer?.name || ""}
        subtitle={developer?.bracketRole || ""}
        summary={developer?.summary || ""}
        focusAreas={developer?.focusAreas || []}
        stack={developer?.stack || []}
        accent={developer?.accent || "cyan"}
        onClose={() => setLightboxOpen(false)}
      />
    </div>
  );
};

export default DeveloperAashutosh;
