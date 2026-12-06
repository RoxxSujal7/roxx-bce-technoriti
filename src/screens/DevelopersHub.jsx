import React from "react";
import { Layers, UserRound } from "lucide-react";
import { Container } from "react-bootstrap";
import { ThemedGravityStars } from "../components/ui/themed-gravity-stars";
import ButtonWithIcon from "../components/ui/ButtonWithIcon";
import { DEVELOPERS_LIST } from "../content/developers";
import { prefetchRoute } from "../lib/routePrefetch";
import "./DevelopersHub.scss";

const DevelopersHub = () => {
  const [failedPhotos, setFailedPhotos] = React.useState({});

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
                      <div className="dev-choice-photo-wrap">
                        {dev.photo && !failedPhotos[dev.id] ? (
                          <img
                            src={dev.photo}
                            alt={dev.photoAlt || dev.name}
                            className="dev-choice-photo"
                            style={{ objectPosition: dev.photoPosition || "50% 20%" }}
                            onError={() => setFailedPhotos((prev) => ({ ...prev, [dev.id]: true }))}
                            loading="lazy"
                          />
                        ) : (
                          <div className="dev-choice-photo-placeholder" aria-label={`${dev.name} portrait placeholder`}>
                            <span className="dev-choice-initials">{dev.initials}</span>
                            <UserRound size={20} className="dev-choice-placeholder-icon" aria-hidden="true" />
                          </div>
                        )}
                      </div>
                      <div className="dev-choice-heading-wrap">
                        <h2 className="dev-choice-name">{dev.name}</h2>
                        <div className="dev-choice-bracket-role">{dev.bracketRole}</div>
                        <p className="dev-choice-summary">{dev.summary}</p>
                      </div>
                    </div>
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
                    <ButtonWithIcon
                      to={dev.route}
                      onMouseEnter={() => prefetchRoute(dev.route)}
                      onFocus={() => prefetchRoute(dev.route)}
                      aria-label={`Open ${dev.slotLabel}: ${dev.name} ${dev.bracketRole}`}
                    >
                      View {dev.slotLabel} Profile
                    </ButtonWithIcon>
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
