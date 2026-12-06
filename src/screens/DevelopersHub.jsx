import React from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Code2, Cpu, Layers } from "lucide-react";
import { Container } from "react-bootstrap";
import { ThemedGravityStars } from "../components/ui/themed-gravity-stars";
import { DEVELOPERS_LIST } from "../content/developers";
import { prefetchRoute } from "../lib/routePrefetch";
import "./DevelopersHub.scss";

const DevelopersHub = () => {
  return (
    <div className="developers-hub-page">
      <ThemedGravityStars count={100} className="developers-hub-stars">
        <Container className="developers-hub-container">
          <header className="developers-hub-header">
            <div className="developers-hub-eyebrow">
              <Layers size={13} aria-hidden="true" />
              <span>TECHNORITI &apos;27 BUILDERS</span>
            </div>
            <h1 className="developers-hub-title">
              Select a Developer<span className="dot_color">.</span>
            </h1>
            <p className="developers-hub-subtitle">
              Choose a profile based on role to view their work and system contributions.
            </p>
          </header>

          <section className="developers-hub-grid" aria-label="Developer Profiles">
            {DEVELOPERS_LIST.map((dev) => {
              const isBackendUi = dev.id === "aashutosh";
              const RoleIcon = isBackendUi ? Cpu : Code2;

              return (
                <article
                  key={dev.id}
                  className={`dev-choice-card dev-choice-card--${dev.accent}`}
                >
                  <div className="dev-choice-card-top">
                    <div className="dev-choice-slot-row">
                      <span className="dev-choice-slot-badge">{dev.slotLabel}</span>
                      <span className="dev-choice-dept">{dev.department}</span>
                    </div>

                    <div className="dev-choice-identity">
                      <div className="dev-choice-avatar" aria-hidden="true">
                        <RoleIcon size={22} />
                      </div>
                      <div className="dev-choice-heading-wrap">
                        <h2 className="dev-choice-name">{dev.name}</h2>
                        <div className="dev-choice-bracket-role">{dev.bracketRole}</div>
                      </div>
                    </div>

                    <p className="dev-choice-summary">{dev.summary}</p>
                  </div>

                  <div className="dev-choice-body">
                    <ul className="dev-choice-focus-list">
                      {dev.focusAreas.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>

                    <div className="dev-choice-stack" aria-label={`${dev.name} tech stack`}>
                      {dev.stack.map((tech) => (
                        <span key={tech} className="dev-choice-tech-pill">
                          {tech}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="dev-choice-footer">
                    <Link
                      to={dev.route}
                      onMouseEnter={() => prefetchRoute(dev.route)}
                      onFocus={() => prefetchRoute(dev.route)}
                      aria-label={`Open ${dev.slotLabel}: ${dev.name} ${dev.bracketRole}`}
                      className="dev-choice-cta"
                    >
                      <span>View {dev.slotLabel} Profile</span>
                      <ArrowUpRight size={17} aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </section>
        </Container>
      </ThemedGravityStars>
    </div>
  );
};

export default DevelopersHub;
