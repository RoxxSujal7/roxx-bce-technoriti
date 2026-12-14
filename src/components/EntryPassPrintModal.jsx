import React, { useEffect, useState } from 'react';
import { Button, Modal } from 'react-bootstrap';
import QRCode from 'qrcode';
import { CheckCircle2, Printer, ShieldCheck, X } from 'lucide-react';
import bceLogo from '../assets/bce-logo.webp';
import { TechnoritiEmblem, TechnoritiWordmark } from './TechnoritiLogo';
import { formatDateTime } from './RegistrationDetailsPanel';
import { formatAccommodationChoiceLabel, getAccommodationStatusMeta } from '../lib/accommodation';
import { formatStayWithDays } from '../lib/competitionSelection';
import { getPublicSiteUrl } from '../lib/siteConfig';
import ErrorBoundary from './ErrorBoundary';
import './EntryPassPrintModal.scss';

function maskPhone(phone) {
  const str = String(phone || '').trim();
  if (!str) return '—';
  const digits = str.replace(/\D/g, '');
  if (digits.length <= 5) return str;
  return `${digits.slice(0, 2)}${'•'.repeat(digits.length - 5)}${digits.slice(-3)}`;
}

function buildFeeBreakdown({
  isJoined,
  totalFeeInr,
  passEntryFeeInr,
  stayFeeInr,
  teamEntryFeeInr,
  additionalFeeInr,
  arenas,
}) {
  const items = [];
  if (!isJoined && teamEntryFeeInr !== null && Number(teamEntryFeeInr) > 0) {
    items.push({ label: 'Pass', amount: Number(teamEntryFeeInr) });
    const paidExtraArenas = (Array.isArray(arenas) ? arenas : []).filter(
      (a) => !a.isPrimary && Number(a.feeInr) > 0,
    );
    if (paidExtraArenas.length > 0) {
      paidExtraArenas.forEach((a) => {
        items.push({ label: a.title || 'Additional Arena', amount: Number(a.feeInr) });
      });
    } else if (additionalFeeInr !== null && Number(additionalFeeInr) > 0) {
      items.push({ label: 'Additional Competitions', amount: Number(additionalFeeInr) });
    }
  } else if (passEntryFeeInr !== null) {
    items.push({ label: isJoined ? 'Join' : 'Pass', amount: Number(passEntryFeeInr) });
  }
  if (stayFeeInr !== null && Number(stayFeeInr) > 0) {
    items.push({ label: 'Stay', amount: Number(stayFeeInr) });
  }
  const sum = items.reduce((acc, item) => acc + item.amount, 0);
  const storedTotal = Number(totalFeeInr ?? 0);
  return {
    items,
    sum,
    hasMismatch: items.length > 0 && storedTotal > 0 && sum !== storedTotal,
  };
}

/**
 * Official printable Entry Pass preview modal and print sheet for VERIFIED
 * registrations (both owned/leader passes and verified joined-member passes).
 */
const EntryPassPrintModal = ({ passData, onClose }) => {
  const [qrDataUrl, setQrDataUrl] = useState('');

  useEffect(() => {
    if (!passData) {
      document.body.classList.remove('printing-entry-pass');
      setQrDataUrl('');
      return undefined;
    }

    document.body.classList.add('printing-entry-pass');
    let active = true;

    if (!passData.passCode) {
      setQrDataUrl('');
      return () => {
        active = false;
        document.body.classList.remove('printing-entry-pass');
      };
    }

    const qrPayload = `${getPublicSiteUrl()}/verify/${passData.passCode}`;

    QRCode.toDataURL(qrPayload, {
      scale: 10,
      margin: 4,
      errorCorrectionLevel: 'M',
      color: { dark: '#000000', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch((err) => {
        console.warn('EntryPassPrintModal QR generation failed:', err);
        if (active) setQrDataUrl('');
      });

    return () => {
      active = false;
      document.body.classList.remove('printing-entry-pass');
    };
  }, [passData]);

  const handlePrint = () => {
    window.print();
  };

  if (!passData) return null;

  return (
    <Modal
      show={Boolean(passData)}
      onHide={onClose}
      size="lg"
      centered
      scrollable
      className="entry-pass-print-modal"
      backdropClassName="entry-pass-print-backdrop no-print"
    >
      <div className="entry-pass-modal-toolbar no-print">
        <div className="d-flex align-items-center gap-2 min-w-0">
          <ShieldCheck size={18} className="text-success flex-shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <div className="fw-bold text-white small text-truncate">
              Official Entry Pass Preview • {passData.passCode || '—'}
            </div>
            <div className="text-white-50" style={{ fontSize: '0.74rem' }}>
              Ready for A4 printing or &ldquo;Save as PDF&rdquo;
            </div>
          </div>
        </div>
        <div className="d-flex align-items-center gap-2 flex-shrink-0">
          <Button
            type="button"
            size="sm"
            variant="success"
            className="rounded-pill px-3 d-inline-flex align-items-center gap-1 fw-semibold"
            onClick={handlePrint}
          >
            <Printer size={14} aria-hidden="true" />
            <span>Print / Save PDF</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline-light"
            className="rounded-pill px-2 d-inline-flex align-items-center justify-content-center"
            onClick={onClose}
            aria-label="Close Pass Preview"
          >
            <X size={16} aria-hidden="true" />
          </Button>
        </div>
      </div>

      <Modal.Body className="entry-pass-modal-body">
        <ErrorBoundary
          resetKey={passData.passCode || 'entry-pass'}
          onClose={onClose}
          title="Unable to render entry pass"
          description="Reload the page or close this preview to continue."
        >
          <EntryPassPrintSheet passData={passData} qrDataUrl={qrDataUrl} />
        </ErrorBoundary>
      </Modal.Body>
    </Modal>
  );
};

function EntryPassPrintSheet({ passData, qrDataUrl }) {
  const {
    passCode = '—',
    roleLabel = '',
    isJoined = false,
    teamName,
    teamLeaderName,
    teamSize = 1,
    stayLabel = '—',
    delegate,
    arenas,
    members,
    utrNumber,
    verifiedAt,
    createdAt,
    joinedAt,
    totalFeeInr = 0,
    passEntryFeeInr = 0,
    stayFeeInr = 0,
    teamEntryFeeInr = 0,
    additionalFeeInr = 0,
    accommodationPaymentMode,
    leaderAccomLabel,
    leaderAccomFeeInr = 0,
    leaderAccomStatus,
    leaderStatus,
  } = passData;

  const safeDelegate = delegate && typeof delegate === 'object' ? delegate : {};
  const safeArenas = Array.isArray(arenas) ? arenas : [];

  const feeBreakdown = buildFeeBreakdown({
    isJoined,
    totalFeeInr,
    passEntryFeeInr,
    stayFeeInr,
    teamEntryFeeInr,
    additionalFeeInr,
    arenas: safeArenas,
  });

  const verifiedStr = formatDateTime(verifiedAt);
  const registeredStr = formatDateTime(isJoined ? joinedAt || createdAt : createdAt);
  const generatedStr = formatDateTime(new Date().toISOString());

  return (
    <article className="entry-pass-sheet" aria-label="Official TECHNORITI '27 Entry Pass">
          {/* Top Accent Strip */}
          <div className="pass-accent-bar" />

          {/* Institutional Header */}
          <header className="pass-header">
            <div className="pass-brand">
              <div className="pass-seal-pair">
                <img
                  src={bceLogo}
                  alt="Bhagalpur College of Engineering Seal"
                  className="pass-bce-seal"
                />
                <span className="pass-seal-divider" aria-hidden="true" />
                <TechnoritiEmblem className="pass-technoriti-emblem" variant="light" />
              </div>
              <div className="pass-brand-copy">
                <div className="pass-festival-eyebrow">BHAGALPUR COLLEGE OF ENGINEERING • ESTD. 1960</div>
                <h2 className="pass-festival-title">
                  <TechnoritiWordmark className="pass-technoriti-wordmark" variant="light" />
                  <span className="pass-official-badge">OFFICIAL ENTRY PASS</span>
                </h2>
                <div className="pass-festival-sub">
                  Sabour, Bhagalpur, Bihar – 813210 • East India&apos;s Premier Technical Festival
                </div>
              </div>
            </div>

            <div className="pass-code-box">
              <div className="pass-verified-pill">
                <CheckCircle2 size={13} aria-hidden="true" />
                <span>VERIFIED PASS</span>
              </div>
              <div className="pass-code-value">{passCode}</div>
              <div className="pass-role-tag">{roleLabel}</div>
            </div>
          </header>

          {/* Hero Identity + QR Code Band */}
          <section className="pass-hero-band">
            <div className="pass-hero-info">
              <div className="pass-hero-label">PASS HOLDER</div>
              <div className="pass-holder-name">{safeDelegate.fullName || 'Registered Delegate'}</div>
              <div className="pass-holder-sub">
                {[safeDelegate.college, safeDelegate.branch, safeDelegate.yearOfStudy].filter(Boolean).join(' • ') ||
                  'Verified Festival Participant'}
              </div>
              <div className="pass-hero-chips">
                {teamName && (
                  <span className="pass-chip">
                    <strong>Team:</strong> {teamName}
                  </span>
                )}
                <span className="pass-chip">
                  <strong>Primary Arena:</strong> {safeArenas[0]?.title || '—'}
                </span>
                <span className="pass-chip">
                  <strong>Stay:</strong> {stayLabel}
                </span>
              </div>
            </div>

            <div className="pass-qr-wrap">
              <div className="pass-qr-frame">
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt={`QR code for ${passCode}`} className="pass-qr-img" />
                ) : (
                  <div className="pass-qr-fallback">{passCode}</div>
                )}
              </div>
              <span className="pass-qr-id font-monospace">{passCode}</span>
              <span className="pass-qr-caption">GATE VERIFICATION QR</span>
            </div>
          </section>

          {/* Two-Column Filled Details */}
          <section className="pass-columns">
            <div className="pass-panel">
              <h3 className="pass-panel-title">Delegate &amp; Academic Details</h3>
              <dl className="pass-dl">
                <div>
                  <dt>Full Name</dt>
                  <dd>{safeDelegate.fullName || '—'}</dd>
                </div>
                <div>
                  <dt>Roll No. / ID</dt>
                  <dd className="font-monospace">{safeDelegate.rollNumber || '—'}</dd>
                </div>
                <div>
                  <dt>College / Institute</dt>
                  <dd>{safeDelegate.college || '—'}</dd>
                </div>
                <div>
                  <dt>Branch &amp; Year</dt>
                  <dd>
                    {[safeDelegate.branch, safeDelegate.yearOfStudy].filter(Boolean).join(' · ') || '—'}
                  </dd>
                </div>
                <div>
                  <dt>Phone</dt>
                  <dd className="font-monospace">{maskPhone(safeDelegate.phone)}</dd>
                </div>
                <div>
                  <dt>Email</dt>
                  <dd className="pass-dd-break">{safeDelegate.email || '—'}</dd>
                </div>
              </dl>
            </div>

            <div className="pass-panel">
              <h3 className="pass-panel-title">Payment &amp; Verification Receipt</h3>
              <dl className="pass-dl">
                <div>
                  <dt>Verification Status</dt>
                  <dd className="pass-status-ok">CONFIRMED &amp; VERIFIED</dd>
                </div>
                <div>
                  <dt>Verified UTR</dt>
                  <dd className="font-monospace">{utrNumber || 'Fee Waived / Confirmed'}</dd>
                </div>
                <div>
                  <dt>{isJoined ? 'Your Total Paid' : 'Total Fee Paid'}</dt>
                  <dd className="pass-fee-strong">₹{totalFeeInr}</dd>
                </div>
                {feeBreakdown.items.length > 0 && (
                  <div>
                    <dt>Fee Breakdown</dt>
                    <dd className="pass-dd-break">
                      {feeBreakdown.items.map((item) => `${item.label} ₹${item.amount}`).join(' + ')}
                      {feeBreakdown.hasMismatch
                        ? ` (items sum ₹${feeBreakdown.sum} vs total ₹${totalFeeInr})`
                        : ''}
                    </dd>
                  </div>
                )}
                <div>
                  <dt>Campus Stay</dt>
                  <dd>{stayLabel}</dd>
                </div>
                <div>
                  <dt>Verified On</dt>
                  <dd>{verifiedStr || registeredStr || '—'}</dd>
                </div>
              </dl>
            </div>
          </section>

          {/* Registered Competitions Table */}
          <section className="pass-panel pass-panel-full">
            <h3 className="pass-panel-title">Registered Competitions &amp; Schedule ({safeArenas.length})</h3>
            <div className="pass-table-scroll">
              <table className="pass-table">
                <thead>
                  <tr>
                    <th>Competition Arena</th>
                    <th>Type</th>
                    <th>Team Name</th>
                    <th>Mode</th>
                    <th>Venue &amp; Schedule</th>
                    <th className="text-end">Fee</th>
                  </tr>
                </thead>
                <tbody>
                  {safeArenas.map((arena) => {
                    const schedule = [arena.venue, arena.eventDate, arena.eventTime].filter(Boolean).join(' • ');
                    return (
                      <tr key={arena.id}>
                        <td className="fw-semibold pass-col-wrap">{arena.title}</td>
                        <td className="pass-col-nowrap">{arena.isPrimary ? 'Primary' : 'Additional'}</td>
                        <td className="font-monospace pass-col-wrap">{arena.teamName || '—'}</td>
                        <td className="pass-col-nowrap">{arena.teamSize > 1 ? `Team (${arena.teamSize})` : 'Solo'}</td>
                        <td className="pass-col-schedule">{schedule || 'As per festival schedule'}</td>
                        <td className="text-end fw-semibold pass-col-nowrap pass-col-fee">
                          {arena.feeInr != null
                            ? Number(arena.feeInr) > 0
                              ? `₹${arena.feeInr}`
                              : 'Included'
                            : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Team Roster Table */}
          {(() => {
            const verifiedMembers = (Array.isArray(members) ? members : []).filter(
              (m) => String(m?.payment_status || '').toUpperCase() === 'VERIFIED',
            );
            const leaderConfirmed = String(leaderStatus || '').toUpperCase() === 'VERIFIED';
            if (!(teamSize > 1 || verifiedMembers.length > 0)) return null;
            return (
              <section className="pass-panel pass-panel-full">
                <h3 className="pass-panel-title">
                  Team Roster ({(leaderConfirmed ? 1 : 0) + verifiedMembers.length} / {teamSize} Members)
                </h3>
                <div className="pass-table-scroll">
                  <table className="pass-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Member Name</th>
                        <th>Roll No. / ID</th>
                        <th>Role</th>
                        <th>Mess / Stay</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td className="pass-col-nowrap">1</td>
                        <td className="fw-semibold pass-col-nowrap">{teamLeaderName || safeDelegate.fullName || 'Team Leader'}</td>
                        <td className="font-monospace pass-col-nowrap">{!isJoined ? safeDelegate.rollNumber || '—' : '—'}</td>
                        <td className="pass-col-nowrap">Team Leader</td>
                        <td className="pass-col-nowrap">
                          {leaderAccomLabel || stayLabel}
                          {leaderAccomFeeInr > 0 ? ` (₹${leaderAccomFeeInr})` : ''}
                          {accommodationPaymentMode === 'individual' && leaderAccomFeeInr > 0
                            ? ` · ${getAccommodationStatusMeta(leaderAccomStatus).label}`
                            : ''}
                        </td>
                        <td className={leaderConfirmed ? 'pass-status-ok pass-col-nowrap' : 'pass-col-nowrap'}>
                          {String(leaderStatus || 'PENDING').replace(/_/g, ' ')}
                        </td>
                      </tr>
                      {verifiedMembers.map((m, idx) => {
                        const hasDaysStay = Boolean(m.accommodation_id && m.accommodation_id !== 'none');
                        const mLabel = hasDaysStay
                          ? formatStayWithDays(m.accommodation_id, m.accommodation_days || 1)
                          : formatAccommodationChoiceLabel(m.wants_mess, m.wants_stay, m.accommodation_id || 'none');
                        const mFee = Number(m.accommodation_fee_inr ?? m.accommodation_fee_snapshot_inr ?? 0);
                        const mAccomStatus = getAccommodationStatusMeta(m.accommodation_payment_status);
                        return (
                          <tr key={m.id || idx}>
                            <td className="pass-col-nowrap">{idx + 2}</td>
                            <td className="fw-semibold pass-col-nowrap">{m.full_name || 'Member'}</td>
                            <td className="font-monospace pass-col-nowrap">{m.roll_number || '—'}</td>
                            <td className="pass-col-nowrap">Team Member</td>
                            <td className="pass-col-nowrap">
                              {mLabel}
                              {mFee > 0
                                ? (m.accommodation_payment_status && m.accommodation_payment_status !== 'not_required'
                                    ? ` (₹${mFee} · ${mAccomStatus.label})`
                                    : ` (₹${mFee})`)
                                : ''}
                            </td>
                            <td className="pass-col-nowrap">{String(m.payment_status || 'VERIFIED').replace(/_/g, ' ')}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })()}

          {/* Perforation & Gate Instructions Footer */}
          <footer className="pass-footer">
            <div className="pass-instructions">
              <strong>Gate Entry Instructions:</strong> Carry a printed or PDF copy of this pass along with your
              original College Photo ID card to the BCE Bhagalpur Main Gate &amp; Registration Desk. Pass is strictly
              non-transferable.
            </div>
            <div className="pass-footer-meta">
              <span>Pass ID: {passCode}</span>
              <span>Issued: {registeredStr || 'Confirmed'}</span>
              <span>Printed: {generatedStr}</span>
            </div>
          </footer>
        </article>
  );
}

export default EntryPassPrintModal;
