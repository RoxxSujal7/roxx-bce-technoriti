import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { cn } from "../lib/utils";
import { useMotion } from "../context/MotionContext";
import {
  isReducedMotionPreferred,
  isSaveDataEnabled,
  useElementInView,
} from "../lib/videoPlayback";
import "./CinematicList.scss";

/**
 * @typedef {Object} CinematicItemProps
 * @property {string} id - Stable sequence number (e.g. "01")
 * @property {string} title - Competition name or question
 * @property {string} [location] - Category, track or tag
 * @property {string} [src] - Background image URL
 * @property {string} [alt] - Image description
 * @property {string} [prize] - Prize pool summary
 * @property {string} [venue] - Venue details
 * @property {string} [teamSize] - Team specification
 * @property {React.ReactNode} [answer] - Answer content for FAQ mode
 * @property {"event" | "faq"} [variant] - Mode variant
 * @property {boolean} [isExpanded] - Whether row is actively expanded
 * @property {React.ReactNode} [expandedDetail] - Optional inline detail drawer for phone viewports
 * @property {() => void} [onClick] - Click handler
 */

/**
 * CinematicListItem - Individual expandable row
 * @param {CinematicItemProps} props
 */
export function CinematicListItem({
  id,
  title,
  location,
  src,
  videoSrc,
  alt,
  prize,
  venue,
  teamSize,
  answer,
  variant = "event",
  isExpanded = false,
  expandedDetail,
  canRestoreFocus = true,
  onClick,
}) {
  const isFaq = variant === "faq" || Boolean(answer);
  const hasInlineDetail = !isFaq && expandedDetail != null && expandedDetail !== false;
  const panelId = useId();
  const itemRef = useRef(null);
  const triggerRef = useRef(null);
  const hadInlineFocusRef = useRef(false);
  const wasExpandedRef = useRef(isExpanded);
  const [isHovered, setIsHovered] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const { useStaticFallback } = useMotion();
  const isInView = useElementInView(itemRef);
  const saveData = useMemo(isSaveDataEnabled, []);
  const prefersReduced = isReducedMotionPreferred() || useStaticFallback;
  const shouldPlayVideo = Boolean(
    videoSrc &&
      !videoFailed &&
      (isHovered || isExpanded) &&
      isInView &&
      !saveData &&
      !prefersReduced
  );

  useEffect(() => {
    setVideoFailed(false);
  }, [videoSrc]);

  useEffect(() => {
    const wasExpanded = wasExpandedRef.current;
    const justExpanded = isExpanded && !wasExpanded;
    const justCollapsed = !isExpanded && wasExpanded;
    wasExpandedRef.current = isExpanded;
    if (justExpanded && hasInlineDetail && itemRef.current?.scrollIntoView) {
      const prefersReduced =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        Boolean(window.matchMedia("(prefers-reduced-motion: reduce)")?.matches);
      const isPhoneViewport =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        Boolean(window.matchMedia("(max-width: 767px)")?.matches);
      itemRef.current.scrollIntoView({
        behavior: prefersReduced ? "auto" : "smooth",
        block: isPhoneViewport ? "start" : "nearest",
      });
    } else if (
      justCollapsed &&
      hadInlineFocusRef.current &&
      canRestoreFocus &&
      !isFaq &&
      typeof document !== "undefined" &&
      document.activeElement === document.body
    ) {
      hadInlineFocusRef.current = false;
      triggerRef.current?.focus?.();
    } else if (!isExpanded) {
      hadInlineFocusRef.current = false;
    }
  }, [isExpanded, hasInlineDetail, canRestoreFocus, isFaq]);

  return (
    <div
      ref={itemRef}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className={cn(
        "cinematic-list-item group",
        isFaq && "variant-faq",
        isExpanded && "is-expanded"
      )}
    >
      <div className="cinematic-row-band">
        {/* Background Image / Video Layer (only when src or videoSrc is present) */}
        {(src || videoSrc) && (
          <div className="cinematic-bg-layer" aria-hidden="true">
            {shouldPlayVideo ? (
              <video
                src={videoSrc}
                poster={src || undefined}
                autoPlay
                muted
                loop
                playsInline
                disablePictureInPicture
                controls={false}
                preload="metadata"
                onError={() => setVideoFailed(true)}
                className="cinematic-bg-img"
              />
            ) : (
              <img
                src={src}
                alt=""
                loading="lazy"
                decoding="async"
                className="cinematic-bg-img"
              />
            )}
            <div className="cinematic-bg-gradient" />
          </div>
        )}

        {/* Semantic Interactive Row Trigger */}
        <button
          ref={triggerRef}
          type="button"
          onClick={onClick}
          aria-expanded={isExpanded}
          aria-controls={(isFaq && answer) || (hasInlineDetail && isExpanded) ? panelId : undefined}
          className="cinematic-row-trigger"
        >
          <span className="cinematic-content">
            <span className="cinematic-left">
              <span className="cinematic-item-num">{id}</span>
              <span className="cinematic-text-col">
                <span className="cinematic-item-title">{title}</span>
                {location && <span className="cinematic-mobile-location">{location}</span>}
              </span>
            </span>

            <span className="cinematic-right">
              {location && <span className="cinematic-desktop-location">{location}</span>}
              <span className="cinematic-arrow-btn" aria-hidden="true">
                <svg
                  className="cinematic-arrow-icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M5 12h14" />
                  <path d="m12 5 7 7-7 7" />
                </svg>
              </span>
            </span>
          </span>
        </button>

        {/* Expanded Meta Footer (Event Mode) */}
        {!isFaq && (prize || venue || teamSize) && (
          <div className="cinematic-expanded-footer">
            <div className="cinematic-meta-pills">
              {prize && <span className="cinematic-pill">{prize}</span>}
              {venue && <span className="cinematic-pill">{venue}</span>}
              {teamSize && <span className="cinematic-pill">{teamSize}</span>}
            </div>
            <span className="cinematic-action-hint">
              {hasInlineDetail
                ? isExpanded
                  ? "Tap row again to close details ↑"
                  : "Tap row for full rules & registration ↓"
                : "Select row to view full rules & registration ➔"}
            </span>
          </div>
        )}
      </div>

      {/* Inline Expanded Detail Drawer (Directly Below Tapped Row) */}
      {hasInlineDetail && isExpanded && (
        <div
          id={panelId}
          className="cinematic-inline-detail"
          onFocusCapture={() => {
            hadInlineFocusRef.current = true;
          }}
          onBlurCapture={(e) => {
            if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) {
              hadInlineFocusRef.current = false;
            }
          }}
        >
          {expandedDetail}
        </div>
      )}

      {/* Expanded Answer Body (FAQ Mode) */}
      {isFaq && answer && (
        <div
          id={panelId}
          aria-hidden={!isExpanded}
          className="cinematic-faq-answer-wrapper"
        >
          <div className="cinematic-faq-answer-inner">
            <div className="cinematic-faq-answer-content">
              {answer}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * CinematicList - Container for competition or FAQ rows
 * @param {{
 *   items: CinematicItemProps[],
 *   onItemSelect?: (item: CinematicItemProps) => void,
 *   selectedId?: string,
 *   renderExpandedDetail?: (item: CinematicItemProps) => React.ReactNode,
 *   variant?: "event" | "faq",
 *   className?: string
 * }} props
 */
export function CinematicList({
  items = [],
  onItemSelect,
  selectedId,
  renderExpandedDetail,
  variant = "event",
  className,
}) {
  const [expandedId, setExpandedId] = useState(null);

  const handleRowClick = (item) => {
    if (selectedId === undefined) {
      setExpandedId((prev) => (prev === item.id ? null : item.id));
    }
    onItemSelect?.(item);
  };

  if (!items || items.length === 0) return null;

  return (
    <div className={cn("cinematic-list-container py-4", variant === "faq" && "cinematic-faq-container", className)}>
      <div className="cinematic-list-wrapper">
        {items.map((item) => {
          const isRowExpanded =
            selectedId !== undefined ? selectedId === item.rawId : expandedId === item.id;
          return (
            <CinematicListItem
              key={item.id}
              {...item}
              variant={variant}
              isExpanded={isRowExpanded}
              canRestoreFocus={selectedId !== undefined ? selectedId == null : expandedId == null}
              expandedDetail={
                isRowExpanded && renderExpandedDetail ? renderExpandedDetail(item) : undefined
              }
              onClick={() => handleRowClick(item)}
            />
          );
        })}
        <div className="cinematic-row-divider" />
      </div>
    </div>
  );
}

export default CinematicList;
