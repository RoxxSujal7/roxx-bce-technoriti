import React, { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import "./PhotoLightbox.scss";

const PhotoLightbox = ({
  open = false,
  src = "",
  alt = "",
  title = "",
  subtitle = "",
  badge = "",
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

  return (
    <AnimatePresence>
      {open && src && (
        <motion.div
          className="photo-lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={alt || title || "Full-screen photo preview"}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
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

          <motion.div
            className="photo-lightbox-dialog"
            initial={{ opacity: 0, scale: 0.9, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 10 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="photo-lightbox-media">
              <img src={src} alt={alt || title} className="photo-lightbox-img" />
            </div>

            {(title || subtitle || badge) && (
              <div className="photo-lightbox-caption">
                {badge && <span className="photo-lightbox-badge">{badge}</span>}
                {title && <div className="photo-lightbox-title">{title}</div>}
                {subtitle && <div className="photo-lightbox-subtitle">{subtitle}</div>}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default PhotoLightbox;
