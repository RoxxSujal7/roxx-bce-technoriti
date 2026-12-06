import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { UserRound } from "lucide-react";
import { Container } from "react-bootstrap";
import { ThemedGravityStars } from "../components/ui/themed-gravity-stars";
import ButtonWithIcon from "../components/ui/ButtonWithIcon";
import PhotoLightbox from "../components/PhotoLightbox";
import { DEVELOPERS_LIST } from "../content/developers";
import { prefetchRoute } from "../lib/routePrefetch";
import "./DevelopersHub.scss";

const REVEAL_EASE = [0.22, 1, 0.36, 1];

const VIEW_MODES = [
  { id: "both", label: "Both Profiles", shortSlot: "All" },
  ...DEVELOPERS_LIST.map((dev) => ({
    id: dev.id,
    slotLabel: dev.slotLabel,
    name: dev.name,
    route: dev.route,
  })),
];

const DevelopersHub = () => {
  const [viewMode, setViewMode] = useState("both");
  const [failedPhotos, setFailedPhotos] = useState({});
  const [lightboxDev, setLightboxDev] = useState(null);

  const activeDev =
    viewMode === "both"
      ? null
      : DEVELOPERS_LIST.find((dev) => dev.id === viewMode) || DEVELOPERS_LIST[0];

  const handlePhotoError = (devId) => {
    setFailedPhotos((prev) => ({ ...prev, [devId]: true }));
  };

  const renderPortrait = (dev, compact = false) => {
    const hasValidPhoto = Boolean(dev.photo && !failedPhotos[dev.id]);
    if (hasValidPhoto) {
      return (
        <img
          src={dev.photo}
          alt={dev.photoAlt || dev.name}
          className="dev-showcase-img"
          style={{ objectPosition: dev.photoPosition || "50% 20%" }}
          onError={() => handlePhotoError(dev.id)}
        />
      );
    }
    return (
      <div
        className="dev-showcase-placeholder"
        aria-label={`${dev.name} portrait placeholder`}
      >
        <span className="dev-showcase-initials">{dev.initials}</span>
        <UserRound size={compact ? 24 : 32} aria-hidden="true" />
      </div>
    );
  };

  return (
    <div
      className={`developers-hub-page developers-hub-page--${activeDev?.accent || "both"}`}
    >
      <h1 className="visually-hidden">Select a Developer</h1>
      <ThemedGravityStars count={100} className="developers-hub-stars">
        <div className="dev-hub-spotlight" aria-hidden="true" />

        <Container className="dev-hub-container">
          {/* Navbar-style Capsule Switcher: Both + Developer 1 + Developer 2 */}
          <div className="dev-hub-switcher-wrap">
            <div
              className="dev-hub-capsule-group"
              role="tablist"
              aria-label="Choose developer view"
            >
              {VIEW_MODES.map((tab) => {
                const isSelected = tab.id === viewMode;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    className={`dev-hub-capsule-tab${isSelected ? " active" : ""}`}
                    onClick={() => setViewMode(tab.id)}
                    onMouseEnter={() => tab.route && prefetchRoute(tab.route)}
                  >
                    {tab.id === "both" ? (
                      <span className="dev-hub-tab-name">{tab.label}</span>
                    ) : (
                      <>
                        <span className="dev-hub-tab-slot">{tab.slotLabel}:</span>{" "}
                        <span className="dev-hub-tab-name">{tab.name}</span>
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <AnimatePresence mode="wait">
            {viewMode === "both" ? (
              <motion.section
                key="both"
                className="dev-both-grid"
                aria-label="Both Developer Profiles"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.28, ease: REVEAL_EASE }}
              >
                {DEVELOPERS_LIST.map((dev, index) => (
                  <motion.article
                    key={dev.id}
                    className={`dev-both-card dev-both-card--${dev.accent}`}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    whileHover={{ y: -4 }}
                    transition={{
                      duration: 0.45,
                      delay: index * 0.1,
                      ease: REVEAL_EASE,
                    }}
                    onClick={() => setLightboxDev(dev)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setLightboxDev(dev);
                      }
                    }}
                    tabIndex={0}
                    aria-label={`Preview ${dev.slotLabel}: ${dev.name} full-screen`}
                  >
                    <motion.div
                      className="dev-both-media"
                      initial={{ opacity: 0, x: 24, scale: 0.94 }}
                      animate={{ opacity: 1, x: 0, scale: 1 }}
                      transition={{
                        duration: 0.5,
                        delay: 0.08 + index * 0.1,
                        ease: REVEAL_EASE,
                      }}
                    >
                      {renderPortrait(dev, true)}
                      <div className="dev-showcase-sheen" aria-hidden="true" />
                    </motion.div>

                    <div className="dev-both-info">
                      <div className="dev-showcase-meta-row">
                        <span className="dev-showcase-badge">{dev.slotLabel}</span>
                        <span className="dev-showcase-dept">{dev.department}</span>
                      </div>

                      <div className="dev-showcase-title-mask">
                        <motion.h2
                          className="dev-both-name"
                          initial={{ opacity: 0, y: "100%" }}
                          animate={{ opacity: 1, y: "0%" }}
                          transition={{
                            duration: 0.45,
                            delay: 0.14 + index * 0.1,
                            ease: REVEAL_EASE,
                          }}
                        >
                          {dev.name}
                        </motion.h2>
                      </div>

                      <div className="dev-showcase-role">{dev.bracketRole}</div>
                      <div className="dev-showcase-rule" aria-hidden="true" />

                      <p className="dev-both-summary">{dev.summary}</p>

                      <ul className="dev-both-highlights">
                        {dev.focusAreas.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>

                      <div className="dev-showcase-stack" aria-label={`${dev.name} tech stack`}>
                        {dev.stack.map((tech) => (
                          <span key={tech} className="dev-showcase-pill">
                            {tech}
                          </span>
                        ))}
                      </div>

                      <div
                        className="dev-showcase-actions"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <ButtonWithIcon
                          to={dev.route}
                          onMouseEnter={() => prefetchRoute(dev.route)}
                          onFocus={() => prefetchRoute(dev.route)}
                          aria-label={`Open ${dev.slotLabel}: ${dev.name} ${dev.bracketRole}`}
                        >
                          View {dev.slotLabel} Profile
                        </ButtonWithIcon>
                      </div>
                    </div>
                  </motion.article>
                ))}
              </motion.section>
            ) : (
              activeDev && (
                <motion.section
                  key={activeDev.id}
                  className={`dev-showcase-stage dev-showcase-stage--${activeDev.accent}`}
                  aria-label={`${activeDev.slotLabel}: ${activeDev.name}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                >
                  {/* Left Portrait */}
                  <motion.div
                    className="dev-showcase-media dev-showcase-media--clickable"
                    initial={{ opacity: 0, x: 42, scale: 0.92 }}
                    animate={{ opacity: 1, x: 0, scale: 1 }}
                    exit={{ opacity: 0, x: -24, scale: 0.95 }}
                    transition={{ duration: 0.5, ease: REVEAL_EASE }}
                    onClick={() => setLightboxDev(activeDev)}
                  >
                    {renderPortrait(activeDev, false)}
                    <div className="dev-showcase-sheen" aria-hidden="true" />
                  </motion.div>

                  {/* Right Editorial Reveal Panel */}
                  <div className="dev-showcase-info">
                    <motion.div
                      className="dev-showcase-meta-row"
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.36, delay: 0.1, ease: REVEAL_EASE }}
                    >
                      <span className="dev-showcase-badge">
                        {activeDev.slotLabel}
                      </span>
                      <span className="dev-showcase-dept">
                        {activeDev.department}
                      </span>
                    </motion.div>

                    <div className="dev-showcase-title-mask">
                      <motion.h2
                        className="dev-showcase-name"
                        initial={{ opacity: 0, y: "100%" }}
                        animate={{ opacity: 1, y: "0%" }}
                        transition={{ duration: 0.48, delay: 0.15, ease: REVEAL_EASE }}
                      >
                        {activeDev.name}
                      </motion.h2>
                    </div>

                    <motion.div
                      className="dev-showcase-role"
                      initial={{ opacity: 0, x: 16 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.38, delay: 0.22, ease: REVEAL_EASE }}
                    >
                      {activeDev.bracketRole}
                    </motion.div>

                    <motion.div
                      className="dev-showcase-rule"
                      initial={{ scaleX: 0, opacity: 0 }}
                      animate={{ scaleX: 1, opacity: 1 }}
                      transition={{ duration: 0.42, delay: 0.25, ease: REVEAL_EASE }}
                      aria-hidden="true"
                    />

                    <motion.p
                      className="dev-showcase-summary"
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.38, delay: 0.29, ease: REVEAL_EASE }}
                    >
                      {activeDev.summary}
                    </motion.p>

                    <motion.ul
                      className="dev-showcase-highlights"
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.38, delay: 0.34, ease: REVEAL_EASE }}
                    >
                      {activeDev.focusAreas.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </motion.ul>

                    <motion.div
                      className="dev-showcase-stack"
                      aria-label={`${activeDev.name} tech stack`}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.36, delay: 0.39, ease: REVEAL_EASE }}
                    >
                      {activeDev.stack.map((tech) => (
                        <span key={tech} className="dev-showcase-pill">
                          {tech}
                        </span>
                      ))}
                    </motion.div>

                    <motion.div
                      className="dev-showcase-actions"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.36, delay: 0.44, ease: REVEAL_EASE }}
                    >
                      <ButtonWithIcon
                        to={activeDev.route}
                        onMouseEnter={() => prefetchRoute(activeDev.route)}
                        onFocus={() => prefetchRoute(activeDev.route)}
                        aria-label={`Open ${activeDev.slotLabel}: ${activeDev.name} ${activeDev.bracketRole}`}
                      >
                        View {activeDev.slotLabel} Profile
                      </ButtonWithIcon>
                    </motion.div>
                  </div>
                </motion.section>
              )
            )}
          </AnimatePresence>
        </Container>
      </ThemedGravityStars>

      <PhotoLightbox
        open={Boolean(lightboxDev)}
        src={lightboxDev?.photo || ""}
        alt={lightboxDev?.photoAlt || lightboxDev?.name || ""}
        photoPosition={lightboxDev?.photoPosition || "50% 20%"}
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
