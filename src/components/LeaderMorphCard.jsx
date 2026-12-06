import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import ReadingMorphCard from './ui/reading-morph-card';

const FOCAL_POSITIONS = {
  'patron-bimlesh': '50% 18%',
  'copatron-shashank': '50% 20%',
  'copatron-pushpalata': '50% 22%',
  'convenor-abhinav': '50% 20%',
};

function extractNoticeNumber(attribution) {
  const match = String(attribution || '').match(/Notice\s+No\.?\s*([A-Za-z0-9-]+)/i);
  return match ? `No. ${match[1]}` : '';
}

function getConciseRole(roleTitle, designation) {
  if (/co-convenor/i.test(designation || '')) return 'Co-Convenor';
  if (/convenor/i.test(designation || '') || /convenor/i.test(roleTitle || '')) return 'Convenor';
  if (/co-patron/i.test(roleTitle || '')) return 'Co-Patron';
  if (/patron/i.test(roleTitle || '')) return 'Patron';
  return roleTitle || 'Leadership';
}

const LeaderMorphCard = ({
  member,
  roleTitle = 'Leadership',
  noticeAttribution = '',
  open,
  onOpenChange,
  loading = 'lazy',
  objectPosition,
  className = '',
}) => {
  const [dialogOpen, setDialogOpen] = useState(false);
  const dialogTitleId = useId();
  const dialogDescId = useId();
  const dialogRef = useRef(null);
  const closeBtnRef = useRef(null);
  const openerRef = useRef(null);

  const name = member?.name || '';
  const designation = member?.designation || '';
  const caption = member?.caption || '';

  const scenes = useMemo(() => {
    const raw =
      Array.isArray(member?.photos) && member.photos.length > 0
        ? member.photos
        : member?.img
          ? [member.img]
          : [];
    return raw.map((src) => ({ src, alt: name || 'Leadership member' }));
  }, [member?.img, member?.photos, name]);

  const stats = useMemo(() => {
    const noticeNo = extractNoticeNumber(noticeAttribution);
    const items = [
      { value: getConciseRole(roleTitle, designation), label: 'Role' },
      { value: 'BCE Bhagalpur', label: 'Institution' },
      { value: "Technoriti '27", label: 'Edition' },
    ];
    if (noticeNo) {
      items.push({ value: noticeNo, label: 'Official Notice', restOnly: true });
    }
    return items;
  }, [designation, noticeAttribution, roleTitle]);

  const resolvedPosition =
    objectPosition || FOCAL_POSITIONS[member?.id] || '50% 22%';

  useEffect(() => {
    if (!dialogOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    const rootEl = document.getElementById('root');
    if (rootEl) {
      rootEl.inert = true;
      rootEl.setAttribute('aria-hidden', 'true');
    }
    document.body.style.overflow = 'hidden';
    closeBtnRef.current?.focus();

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setDialogOpen(false);
        return;
      }
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(
        dialogRef.current.querySelectorAll(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusable.length === 0) {
        e.preventDefault();
        dialogRef.current.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !dialogRef.current.contains(document.activeElement))) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (rootEl) {
        rootEl.inert = false;
        rootEl.removeAttribute('aria-hidden');
      }
      document.body.style.overflow = prevOverflow;
      openerRef.current?.focus();
    };
  }, [dialogOpen]);

  const handleOpenDialog = () => {
    if (!caption) return;
    openerRef.current = document.activeElement;
    setDialogOpen(true);
  };

  return (
    <>
      <ReadingMorphCard
        title={name}
        author={designation}
        synopsis={caption}
        stats={stats}
        scenes={scenes}
        resumeLabel={caption ? 'Read Message' : undefined}
        onResume={caption ? handleOpenDialog : undefined}
        open={open}
        onOpenChange={onOpenChange}
        pauseClose={dialogOpen}
        width="min(460px, 100%)"
        height="544px"
        fontHref={null}
        objectPosition={resolvedPosition}
        loading={loading}
        className={className}
      />

      {dialogOpen && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="rmc-dialog-backdrop"
              onClick={(e) => {
                if (e.target === e.currentTarget) setDialogOpen(false);
              }}
            >
              <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={dialogTitleId}
                aria-describedby={dialogDescId}
                tabIndex={-1}
                className="rmc-dialog-panel"
              >
                <div className="d-flex align-items-start justify-content-between gap-3 mb-3">
                  <div className="d-flex align-items-center gap-3 min-w-0">
                    {scenes[0]?.src ? (
                      <img
                        src={scenes[0].src}
                        alt=""
                        aria-hidden="true"
                        style={{
                          width: 56,
                          height: 56,
                          borderRadius: 12,
                          objectFit: 'cover',
                          objectPosition: resolvedPosition,
                          flexShrink: 0,
                        }}
                      />
                    ) : null}
                    <div className="min-w-0">
                      <div
                        className="text-uppercase fw-semibold mb-1"
                        style={{
                          fontSize: '0.72rem',
                          letterSpacing: '0.08em',
                          color: 'var(--site-accent-bright, #e879f9)',
                        }}
                      >
                        {roleTitle}
                      </div>
                      <h2 id={dialogTitleId} className="h5 fw-bold mb-1">
                        {name}
                      </h2>
                      {designation ? (
                        <p className="small mb-0 opacity-75">{designation}</p>
                      ) : null}
                    </div>
                  </div>
                  <button
                    ref={closeBtnRef}
                    type="button"
                    aria-label="Close message"
                    className="rmc-dialog-close"
                    onClick={() => setDialogOpen(false)}
                  >
                    <X size={18} aria-hidden="true" />
                  </button>
                </div>

                <blockquote
                  id={dialogDescId}
                  className="mb-3 pt-3"
                  style={{
                    borderTop: '1px solid var(--site-border, rgba(255, 255, 255, 0.16))',
                    fontSize: '0.98rem',
                    lineHeight: 1.65,
                  }}
                >
                  {caption}
                </blockquote>

                {noticeAttribution ? (
                  <p className="small mb-0 opacity-75">{noticeAttribution}</p>
                ) : null}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
};

export default LeaderMorphCard;
