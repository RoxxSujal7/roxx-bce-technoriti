import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ExternalLink, Play, PlayCircle, X } from 'lucide-react';

export interface TutorialVideoItem {
  id: string;
  youtubeId: string;
  title: string;
  description: string;
  duration: string;
  badge: string;
  thumbnailSrc: string;
  accentColor: string;
}

export const TUTORIAL_VIDEOS: TutorialVideoItem[] = [
  {
    id: 'tutorial-signup',
    youtubeId: 'k1IXiiI5tW4',
    title: 'How to Create a New Account',
    description: 'Sign up with email OTP or Google Sign In to access your participant dashboard.',
    duration: '0:30',
    badge: 'Guide 1',
    thumbnailSrc: '/images/tutorials/signup.png',
    accentColor: '#38bdf8',
  },
  {
    id: 'tutorial-register',
    youtubeId: 'fMKdt42tIbU',
    title: 'How to Register (4-Step Team Leader Guide)',
    description: 'Complete delegate info, pick arenas, choose stay/mess, and submit your 12-digit UTR.',
    duration: '0:56',
    badge: 'Guide 2',
    thumbnailSrc: '/images/tutorials/register.png',
    accentColor: '#a855f7',
  },
  {
    id: 'tutorial-team-join',
    youtubeId: '6x6_tf5tzrg',
    title: 'How Teammates Join Using a Team Code',
    description: 'Enter your leader’s TR27 code, pay the ₹250 join fee, and submit your UTR screenshot.',
    duration: '0:50',
    badge: 'Guide 3',
    thumbnailSrc: '/images/tutorials/team-join.png',
    accentColor: '#34d399',
  },
];

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export function getSafeYouTubeEmbedUrl(youtubeId: string): string | null {
  if (!YOUTUBE_ID_RE.test(youtubeId)) return null;
  return `https://www.youtube-nocookie.com/embed/${youtubeId}?rel=0&autoplay=1&modestbranding=1`;
}

export function getSafeYouTubeWatchUrl(youtubeId: string): string | null {
  if (!YOUTUBE_ID_RE.test(youtubeId)) return null;
  return `https://youtu.be/${youtubeId}`;
}

export const TutorialVideosSection: React.FC = () => {
  const [activeVideo, setActiveVideo] = useState<TutorialVideoItem | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!activeVideo) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveVideo(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      triggerRef.current?.focus();
    };
  }, [activeVideo]);

  const handleOpen = (video: TutorialVideoItem, btn: HTMLButtonElement | null) => {
    triggerRef.current = btn;
    setActiveVideo(video);
  };

  const embedUrl = activeVideo ? getSafeYouTubeEmbedUrl(activeVideo.youtubeId) : null;
  const watchUrl = activeVideo ? getSafeYouTubeWatchUrl(activeVideo.youtubeId) : null;

  return (
    <section
      className="downloads-section-block mt-5"
      id="tutorials"
      aria-labelledby="tutorials-heading"
      style={{ scrollMarginTop: 96 }}
    >
      <div className="downloads-section-header mb-4">
        <span className="downloads-eyebrow d-inline-flex align-items-center gap-2">
          <PlayCircle size={14} aria-hidden="true" />
          Step-by-Step Video Guides
        </span>
        <h3 id="tutorials-heading" className="text-white mb-1 mt-2">
          Tutorials
        </h3>
        <p className="text-white-50 mb-0">
          Short walkthroughs covering account creation, team leader registration, and joining a team with a TR27 code.
        </p>
      </div>

      <div className="row gy-3 gy-md-4">
        {TUTORIAL_VIDEOS.map((video) => (
          <div className="col-lg-4 col-md-6" key={video.id}>
            <article className="download-resource-card h-100 rounded-4 overflow-hidden d-flex flex-column">
              <button
                type="button"
                onClick={(e) => handleOpen(video, e.currentTarget)}
                aria-label={`Play tutorial: ${video.title} (${video.duration})`}
                className="position-relative w-100 border-0 p-0 bg-dark text-start overflow-hidden"
                style={{ aspectRatio: '16 / 9', minHeight: 160, cursor: 'pointer' }}
              >
                <img
                  src={video.thumbnailSrc}
                  alt={video.title}
                  loading="lazy"
                  className="w-100 h-100"
                  style={{ objectFit: 'cover', display: 'block' }}
                />
                <span
                  aria-hidden="true"
                  className="position-absolute top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center"
                  style={{ background: 'rgba(9, 8, 15, 0.24)' }}
                >
                  <span
                    className="d-inline-flex align-items-center justify-content-center rounded-circle"
                    style={{
                      width: 56,
                      height: 56,
                      background: 'rgba(9, 8, 15, 0.84)',
                      border: `2px solid ${video.accentColor}`,
                      color: '#f8fafc',
                      boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
                    }}
                  >
                    <Play size={22} fill="currentColor" style={{ marginLeft: 2 }} />
                  </span>
                </span>
                <span
                  className="position-absolute bottom-0 end-0 m-2 px-2 py-1 rounded-2 fw-semibold"
                  style={{
                    fontSize: '0.75rem',
                    color: '#f8fafc',
                    background: 'rgba(9, 8, 15, 0.88)',
                  }}
                >
                  {video.duration}
                </span>
              </button>

              <div className="p-3 p-sm-4 d-flex flex-column flex-grow-1">
                <div className="download-category-eyebrow d-flex align-items-center justify-content-between gap-2 mb-2">
                  <span>{video.badge}</span>
                  <span className="download-format-badge">Video</span>
                </div>
                <h4 className="text-white mb-2">{video.title}</h4>
                <p className="text-white-50 small mb-4 flex-grow-1">{video.description}</p>
                <button
                  type="button"
                  onClick={(e) => handleOpen(video, e.currentTarget)}
                  aria-label={`Watch ${video.title}`}
                  className="downloads-action-btn w-100"
                  style={{ minHeight: 44 }}
                >
                  <Play size={16} aria-hidden="true" />
                  <span>Watch Tutorial</span>
                </button>
              </div>
            </article>
          </div>
        ))}
      </div>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {activeVideo && embedUrl && (
              <div
                className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center p-2 p-sm-4"
                style={{ zIndex: 1090 }}
                role="dialog"
                aria-modal="true"
                aria-labelledby="tutorial-modal-title"
              >
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="position-absolute top-0 start-0 w-100 h-100"
                  style={{ background: 'rgba(9, 8, 15, 0.88)', backdropFilter: 'blur(8px)' }}
                  onClick={() => setActiveVideo(null)}
                />

                <motion.div
                  initial={{ opacity: 0, scale: 0.94, clipPath: 'inset(6% 6% 6% 6% round 16px)' }}
                  animate={{ opacity: 1, scale: 1, clipPath: 'inset(0% 0% 0% 0% round 16px)' }}
                  exit={{ opacity: 0, scale: 0.96, clipPath: 'inset(6% 6% 6% 6% round 16px)' }}
                  transition={{ type: 'spring', stiffness: 260, damping: 26 }}
                  className="position-relative w-100 rounded-4 overflow-hidden"
                  style={{
                    maxWidth: 960,
                    background: '#0f0d1a',
                    border: '1px solid rgba(168, 85, 247, 0.35)',
                    boxShadow: '0 24px 64px rgba(0, 0, 0, 0.65)',
                  }}
                >
                  <div className="d-flex align-items-center justify-content-between gap-2 px-3 py-2 border-bottom border-secondary">
                    <div className="min-w-0">
                      <div
                        id="tutorial-modal-title"
                        className="text-white fw-semibold text-truncate"
                        style={{ fontSize: '0.95rem' }}
                      >
                        {activeVideo.title}
                      </div>
                    </div>
                    <div className="d-flex align-items-center gap-2 flex-shrink-0">
                      {watchUrl && (
                        <a
                          href={watchUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-sm btn-outline-light d-inline-flex align-items-center gap-1"
                          style={{ minHeight: 44, paddingInline: 12 }}
                        >
                          <ExternalLink size={14} aria-hidden="true" />
                          <span className="d-none d-sm-inline">YouTube</span>
                        </a>
                      )}
                      <button
                        ref={closeBtnRef}
                        type="button"
                        aria-label="Close tutorial video"
                        onClick={() => setActiveVideo(null)}
                        className="btn btn-sm btn-outline-light d-inline-flex align-items-center justify-content-center"
                        style={{ minWidth: 44, minHeight: 44 }}
                      >
                        <X size={18} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="w-100 bg-black" style={{ aspectRatio: '16 / 9' }}>
                    <iframe
                      title={activeVideo.title}
                      src={embedUrl}
                      width="100%"
                      height="100%"
                      style={{ border: 0, display: 'block', width: '100%', height: '100%' }}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                      allowFullScreen
                    />
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </section>
  );
};

export default TutorialVideosSection;
