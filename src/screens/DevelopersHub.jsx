import React from "react";
import { motion } from "framer-motion";
import { Layers, Maximize2, UserRound } from "lucide-react";
import { Container } from "react-bootstrap";
import { ThemedGravityStars } from "../components/ui/themed-gravity-stars";
import ButtonWithIcon from "../components/ui/ButtonWithIcon";
import PhotoLightbox from "../components/PhotoLightbox";
import { DEVELOPERS_LIST } from "../content/developers";
import { prefetchRoute } from "../lib/routePrefetch";
import "./DevelopersHub.scss";

const DevelopersHub = () => {
  const [failedPhotos, setFailedPhotos] = React.useState({});
  const [lightboxDev, setLightboxDev] = React.useState(null);

  const handleCardPointerMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - rect.top}px`);
  };

  return (
    <div className="developers-hub-page">
      <ThemedGravityStars count={100} className="developers-hub-stars">
        <Container className="developers-hub-container">
          <motion.header
            className="developers-hub-header"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
          >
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
          </motion.header>

          <section className="developers-hub-grid" aria-label="Developer Profiles">
            {DEVELOPERS_LIST.map((dev, index) => {
              const hasValidPhoto = Boolean(dev.photo && !failedPhotos[dev.id]);
              const baseDelay = index * 0.14;
              const easeOutQuint = [0.22, 1, 0.36, 1];

              return (
                <motion.article
                  key={dev.id}
                  className={`dev-choice-card dev-choice-card--${dev.accent}`}
                  initial={{ opacity: 0, y: 22 }}
                  animate={{ opacity: 1, y: 0 }}
                  whileHover={{ y: -6 }}
                  transition={{
                    duration: 0.45,
                    delay: baseDelay,
                    ease: easeOutQuint,
                  }}
                  onMouseMove={handleCardPointerMove}
                >
                  <div className="dev-choice-card-top">
                    <motion.div
                      className="dev-choice-slot-row"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.35, delay: baseDelay + 0.08, ease: easeOutQuint }}
                    >
                      <span className="dev-choice-slot-badge">{dev.slotLabel}</span>
                      <span className="dev-choice-dept">{dev.department}</span>
                    </motion.div>

                    <div className="dev-choice-identity">
                      <motion.div
                        className="dev-choice-photo-wrap"
                        initial={{ opacity: 0, x: 36, scale: 0.91 }}
                        animate={{ opacity: 1, x: 0, scale: 1 }}
                        transition={{ duration: 0.54, delay: baseDelay + 0.12, ease: easeOutQuint }}
                      >
                        {hasValidPhoto ? (
                          <button
                            type="button"
                            className="dev-choice-photo-btn"
                            onClick={() => setLightboxDev(dev)}
                            aria-label={`View full-screen photo of ${dev.name}`}
                            title="Click to view full-screen photo"
                          >
                            <img
                              src={dev.photo}
                              alt={dev.photoAlt || dev.name}
                              className="dev-choice-photo"
                              style={{ objectPosition: dev.photoPosition || "50% 20%" }}
                              onError={() =>
                                setFailedPhotos((prev) => ({ ...prev, [dev.id]: true }))
                              }
                              loading="lazy"
                            />
                            <span className="dev-choice-photo-zoom" aria-hidden="true">
                              <Maximize2 size={13} />
                            </span>
                          </button>
                        ) : (
                          <div
                            className="dev-choice-photo-placeholder"
                            aria-label={`${dev.name} portrait placeholder`}
                          >
                            <span className="dev-choice-initials">{dev.initials}</span>
                            <UserRound
                              size={20}
                              className="dev-choice-placeholder-icon"
                              aria-hidden="true"
                            />
                          </div>
                        )}
                      </motion.div>
                      <div className="dev-choice-heading-wrap">
                        <div className="dev-choice-name-mask">
                          <motion.h2
                            className="dev-choice-name"
                            initial={{ opacity: 0, y: "100%" }}
                            animate={{ opacity: 1, y: "0%" }}
                            transition={{ duration: 0.48, delay: baseDelay + 0.2, ease: easeOutQuint }}
                          >
                            {dev.name}
                          </motion.h2>
                        </div>
                        <motion.div
                          className="dev-choice-bracket-role"
                          initial={{ opacity: 0, x: 16 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ duration: 0.38, delay: baseDelay + 0.27, ease: easeOutQuint }}
                        >
                          {dev.bracketRole}
                        </motion.div>
                        <motion.div
                          className="dev-choice-role-rule"
                          initial={{ scaleX: 0, opacity: 0 }}
                          animate={{ scaleX: 1, opacity: 1 }}
                          transition={{ duration: 0.42, delay: baseDelay + 0.3, ease: easeOutQuint }}
                          aria-hidden="true"
                        />
                        <motion.p
                          className="dev-choice-summary"
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.38, delay: baseDelay + 0.34, ease: easeOutQuint }}
                        >
                          {dev.summary}
                        </motion.p>
                      </div>
                    </div>
                  </div>

                  <motion.div
                    className="dev-choice-body"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.38, delay: baseDelay + 0.38, ease: easeOutQuint }}
                  >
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
                  </motion.div>

                  <motion.div
                    className="dev-choice-footer"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.36, delay: baseDelay + 0.44, ease: easeOutQuint }}
                  >
                    <ButtonWithIcon
                      to={dev.route}
                      onMouseEnter={() => prefetchRoute(dev.route)}
                      onFocus={() => prefetchRoute(dev.route)}
                      aria-label={`Open ${dev.slotLabel}: ${dev.name} ${dev.bracketRole}`}
                    >
                      View {dev.slotLabel} Profile
                    </ButtonWithIcon>
                  </motion.div>
                </motion.article>
              );
            })}
          </section>
        </Container>
      </ThemedGravityStars>

      <PhotoLightbox
        open={Boolean(lightboxDev)}
        src={lightboxDev?.photo || ""}
        alt={lightboxDev?.photoAlt || lightboxDev?.name || ""}
        badge={lightboxDev?.slotLabel || ""}
        department={lightboxDev?.department || ""}
        title={lightboxDev?.name || ""}
        subtitle={lightboxDev?.bracketRole || ""}
        summary={lightboxDev?.summary || ""}
        focusAreas={lightboxDev?.focusAreas || []}
        stack={lightboxDev?.stack || []}
        accent={lightboxDev?.accent || "violet"}
        ctaTo={lightboxDev?.route || ""}
        ctaLabel={lightboxDev ? `View ${lightboxDev.slotLabel} Profile` : ""}
        onClose={() => setLightboxDev(null)}
      />
    </div>
  );
};

export default DevelopersHub;
