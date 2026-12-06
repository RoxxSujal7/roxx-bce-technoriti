import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import ButtonWithIcon from "./ui/ButtonWithIcon";
import "./PhotoLightbox.scss";

const REVEAL_EASE = [0.22, 1, 0.36, 1];

const PhotoLightbox = ({
  open = false,
  src = "",
  alt = "",
  photoPosition = "50% 20%",
  title = "",
  subtitle = "",
  badge = "",
  department = "",
  summary = "",
  focusAreas = [],
  stack = [],
  accent = "violet",
  ctaTo = "",
  ctaLabel = "",
  onClose,
}) => {
  useEffect(() => {
    if (!open || typeof document === "undefined") return undefined;

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        onClose?.();
      }
    };

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  const content = (
    <AnimatePresence>
      {open && src && (
        <motion.div
          className={`photo-lightbox-backdrop photo-lightbox-backdrop--${accent}`}
          role="dialog"
          aria-modal="true"
          aria-label={alt || title || "Full-screen photo preview"}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25, ease: "easeOut" }}
          onClick={onClose}
        >
          <button
            type="button"
            className="photo-lightbox-close"
            onClick={(e) => {
              e.stopPropagation();
              onClose?.();
            }}
            aria-label="Close full-screen photo"
          >
            <X size={22} aria-hidden="true" />
          </button>

          <div
            className="photo-lightbox-stage"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Left Portrait: starts slightly centered/scaled and glides left cleanly */}
            <motion.div
              className="photo-lightbox-media"
              initial={{ opacity: 0, x: 42, scale: 0.92 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24, scale: 0.94 }}
              transition={{ duration: 0.48, ease: REVEAL_EASE }}
            >
              <img
                src={src}
                alt={alt || title}
                className="photo-lightbox-img"
                style={{ objectPosition: photoPosition || "50% 20%" }}
              />
              <div className="photo-lightbox-sheen" aria-hidden="true" />
            </motion.div>

            {/* Right Editorial Reveal Panel */}
            <div className="photo-lightbox-info">
              {(badge || department) && (
                <motion.div
                  className="photo-lightbox-meta-row"
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  transition={{ duration: 0.36, delay: 0.14, ease: REVEAL_EASE }}
                >
                  {badge && <span className="photo-lightbox-badge">{badge}</span>}
                  {department && <span className="photo-lightbox-dept">{department}</span>}
                </motion.div>
              )}

              {title && (
                <div className="photo-lightbox-title-mask">
                  <motion.h2
                    className="photo-lightbox-title"
                    initial={{ opacity: 0, y: "100%" }}
                    animate={{ opacity: 1, y: "0%" }}
                    exit={{ opacity: 0, y: "40%" }}
                    transition={{ duration: 0.5, delay: 0.18, ease: REVEAL_EASE }}
                  >
                    {title}
                  </motion.h2>
                </div>
              )}

              {subtitle && (
                <motion.div
                  className="photo-lightbox-subtitle"
                  initial={{ opacity: 0, x: 18 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 10 }}
                  transition={{ duration: 0.4, delay: 0.26, ease: REVEAL_EASE }}
                >
                  {subtitle}
                </motion.div>
              )}

              <motion.div
                className="photo-lightbox-rule"
                initial={{ scaleX: 0, opacity: 0 }}
                animate={{ scaleX: 1, opacity: 1 }}
                exit={{ scaleX: 0, opacity: 0 }}
                transition={{ duration: 0.45, delay: 0.28, ease: REVEAL_EASE }}
                aria-hidden="true"
              />

              {summary && (
                <motion.p
                  className="photo-lightbox-summary"
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.4, delay: 0.32, ease: REVEAL_EASE }}
                >
                  {summary}
                </motion.p>
              )}

              {Array.isArray(focusAreas) && focusAreas.length > 0 && (
                <motion.ul
                  className="photo-lightbox-highlights"
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.4, delay: 0.38, ease: REVEAL_EASE }}
                >
                  {focusAreas.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </motion.ul>
              )}

              {Array.isArray(stack) && stack.length > 0 && (
                <motion.div
                  className="photo-lightbox-stack"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.38, delay: 0.43, ease: REVEAL_EASE }}
                >
                  {stack.map((tech) => (
                    <span key={tech} className="photo-lightbox-pill">
                      {tech}
                    </span>
                  ))}
                </motion.div>
              )}

              {ctaTo && ctaLabel && (
                <motion.div
                  className="photo-lightbox-actions"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.38, delay: 0.48, ease: REVEAL_EASE }}
                >
                  <ButtonWithIcon to={ctaTo} onClick={onClose}>
                    {ctaLabel}
                  </ButtonWithIcon>
                </motion.div>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document !== "undefined" && document.body) {
    return createPortal(content, document.body);
  }
  return content;
};

export default PhotoLightbox;
