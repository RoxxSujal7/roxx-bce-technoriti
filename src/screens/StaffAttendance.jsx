import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import QrScanner from 'qr-scanner';
import { Camera, CheckCircle2, ListChecks, QrCode, Search, ShieldAlert, ShieldCheck, Users, X, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { callEdgeFunction } from '../lib/supabaseClient';
import { formatDateTime } from '../components/RegistrationDetailsPanel';
import './StaffAttendance.scss';

const STAFF_ROLES = new Set(['admin', 'super_admin', 'coordinator']);
const PASS_CODE_EXTRACT_RE = /TR27-[0-9A-F]{10}/;
const PASS_CODE_EXACT_RE = /^TR27-[0-9A-F]{10}$/;
const FOCUS_STORAGE_KEY = 'technoriti_staff_focus_checkpoint';

function extractPassCode(raw) {
  const text = String(raw || '').trim().toUpperCase();
  const match = text.match(PASS_CODE_EXTRACT_RE);
  return match && PASS_CODE_EXACT_RE.test(match[0]) ? match[0] : null;
}

const StaffAttendance = () => {
  const location = useLocation();
  const { loading: authLoading, session, profile } = useAuth();
  const videoRef = useRef(null);
  const scannerRef = useRef(null);
  const cameFromScannerRef = useRef(false);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [checkingKey, setCheckingKey] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [passInfo, setPassInfo] = useState(null);
  const [focusCheckpoint, setFocusCheckpoint] = useState(() => {
    try {
      return localStorage.getItem(FOCUS_STORAGE_KEY) || 'all';
    } catch {
      return 'all';
    }
  });

  const role = String(profile?.role || '').toLowerCase();
  const isStaff = Boolean(session && profile?.is_active !== false && STAFF_ROLES.has(role));
  const isCoordinator = role === 'coordinator';

  const handleFocusChange = (next) => {
    setFocusCheckpoint(next);
    try {
      localStorage.setItem(FOCUS_STORAGE_KEY, next);
    } catch (_) {}
  };

  const stopScanner = useCallback(() => {
    if (scannerRef.current) {
      try {
        scannerRef.current.stop();
        scannerRef.current.destroy();
      } catch (_) {}
      scannerRef.current = null;
    }
  }, []);

  const runLookup = useCallback(async (code) => {
    const clean = String(code || '').trim().toUpperCase();
    if (!PASS_CODE_EXACT_RE.test(clean)) {
      setPassInfo(null);
      setErrorMsg('Enter a valid Pass ID (TR27- followed by 10 hex characters).');
      return;
    }
    setLookupLoading(true);
    setErrorMsg('');
    try {
      const res = await callEdgeFunction('verify-pass', {
        method: 'POST',
        body: { pass_code: clean, action: 'lookup' },
      });
      setPassInfo(res);
    } catch (err) {
      setPassInfo(null);
      setErrorMsg(err?.message || 'Pass not found or unavailable.');
    } finally {
      setLookupLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!scannerOpen || !videoRef.current) {
      stopScanner();
      return undefined;
    }
    let active = true;
    setCameraError('');
    const scanner = new QrScanner(
      videoRef.current,
      (result) => {
        if (!active) return;
        const code = extractPassCode(result?.data ?? result);
        if (!code) return;
        cameFromScannerRef.current = true;
        setManualInput(code);
        setScannerOpen(false);
        stopScanner();
        void runLookup(code);
      },
      {
        preferredCamera: 'environment',
        highlightScanRegion: true,
        highlightCodeOutline: true,
      },
    );
    scannerRef.current = scanner;
    scanner.start().catch(() => {
      if (!active) return;
      setCameraError('Camera access denied or unavailable. Use the manual Pass ID box below.');
      setScannerOpen(false);
    });
    return () => {
      active = false;
      stopScanner();
    };
  }, [scannerOpen, stopScanner, runLookup]);

  const handleManualSubmit = (e) => {
    e.preventDefault();
    cameFromScannerRef.current = false;
    void runLookup(manualInput);
  };

  const handleCheckIn = async (person, row) => {
    if (!passInfo?.pass_code || checkingKey !== null) return;
    const key = `${person.member_id || 'leader'}::${row.key}`;
    setCheckingKey(key);
    setErrorMsg('');
    try {
      const res = await callEdgeFunction('verify-pass', {
        method: 'POST',
        body: {
          pass_code: passInfo.pass_code,
          action: 'checkin',
          member_id: person.member_id ?? null,
          checkpoint: row.checkpoint,
          day_label: row.day_label ?? null,
          competition_id: row.competition_id ?? null,
        },
      });
      setPassInfo(res);
      if (res?.checked_in && cameFromScannerRef.current) {
        setScannerOpen(true);
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Check-in failed.');
    } finally {
      setCheckingKey(null);
    }
  };

  if (authLoading) {
    return (
      <div className="container py-5" style={{ minHeight: '72vh', paddingTop: '110px' }}>
        <div className="mx-auto text-center text-white-50" style={{ maxWidth: 520, paddingTop: '48px' }}>
          Checking staff authorization...
        </div>
      </div>
    );
  }

  if (!isStaff) {
    return (
      <div className="container px-3 pb-5" style={{ minHeight: '72vh', paddingTop: '96px' }}>
        <div
          className="mx-auto rounded-4 border p-4 p-md-5 text-center"
          style={{
            maxWidth: 480,
            marginTop: '36px',
            background: 'var(--site-card-bg, #16141d)',
            borderColor: 'var(--site-border, rgba(255,255,255,0.14))',
          }}
        >
          <ShieldAlert size={36} className="text-warning mb-3" aria-hidden="true" />
          <h1 className="h5 fw-bold text-white mb-2">Staff only</h1>
          <p className="text-white-50 mb-4">Staff only</p>
          <Link
            to={`/admin-login?redirect=${encodeURIComponent(location.pathname)}`}
            className="btn btn-primary rounded-pill px-4 d-inline-flex align-items-center justify-content-center fw-semibold"
            style={{ minHeight: 48 }}
          >
            Staff Sign In
          </Link>
        </div>
      </div>
    );
  }

  const people = Array.isArray(passInfo?.people) ? passInfo.people : [];
  const allCheckpoints = people.flatMap((p) => (Array.isArray(p.checkpoints) ? p.checkpoints : []));
  const allAlreadyCheckedIn =
    allCheckpoints.length > 0 && allCheckpoints.every((c) => c.status === 'already_checked_in');
  const passStatusStr = String(passInfo?.status || '').toLowerCase();
  const scannerStatusText = scannerOpen
    ? 'Point the camera at the pass QR'
    : lookupLoading
      ? 'Pass found, checking...'
      : passInfo?.checked_in
        ? 'Checked in'
        : passStatusStr === 'already_checked_in' ||
            passStatusStr.startsWith('already checked in') ||
            allAlreadyCheckedIn
          ? 'Already checked in'
          : errorMsg || passStatusStr === 'not verified' || (passInfo && !passInfo.verified)
            ? 'Not allowed'
            : passInfo?.verified
              ? 'Pass verified · select checkpoint'
              : 'Camera off, tap Scan QR';

  return (
    <div className="container px-3 pb-5" style={{ minHeight: '80vh', paddingTop: '96px' }}>
      <div className="mx-auto" style={{ maxWidth: 680 }}>
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <div>
            <h1 className="h4 fw-bold text-white mb-0">Attendance &amp; Verify</h1>
            <div className="text-white-50 small">
              {isCoordinator ? 'Coordinator · Assigned Competitions' : 'Admin · Gate, Competitions, Mess & Hostel'}
            </div>
          </div>
          <Link
            to="/staff/list"
            className="btn btn-outline-light rounded-pill px-3 d-inline-flex align-items-center gap-2 fw-semibold"
            style={{ minHeight: 48 }}
          >
            <ListChecks size={18} aria-hidden="true" />
            <span>Attendance List</span>
          </Link>
        </div>

        {/* Scanner + Manual Entry Controls */}
        <div
          className="rounded-4 border p-3 p-md-4 mb-4"
          style={{
            background: 'var(--site-card-bg, #16141d)',
            borderColor: 'var(--site-border, rgba(255,255,255,0.14))',
          }}
        >
          <div className="mb-3">
            <div className="staff-scan-frame">
              <span className="staff-scan-bracket staff-scan-bracket--tl" aria-hidden="true" />
              <span className="staff-scan-bracket staff-scan-bracket--tr" aria-hidden="true" />
              <span className="staff-scan-bracket staff-scan-bracket--bl" aria-hidden="true" />
              <span className="staff-scan-bracket staff-scan-bracket--br" aria-hidden="true" />
              <video
                ref={videoRef}
                playsInline
                muted
                className={scannerOpen ? 'staff-scan-video' : 'd-none'}
              />
              {scannerOpen ? (
                <span className="staff-scan-line" aria-hidden="true" />
              ) : (
                <div className="staff-scan-idle">
                  <Camera size={28} aria-hidden="true" />
                  <span className="small">Camera off</span>
                </div>
              )}
            </div>
            <p
              role="status"
              aria-live="polite"
              aria-atomic="true"
              className="mt-2 mb-0 text-center text-white-50 small"
            >
              {scannerStatusText}
            </p>
          </div>

          {cameraError && (
            <div role="status" className="alert alert-warning rounded-3 py-2 small mb-3">
              {cameraError}
            </div>
          )}

          <div className="d-flex flex-wrap gap-2 mb-3">
            <button
              type="button"
              onClick={() => setScannerOpen((prev) => !prev)}
              className="btn btn-primary flex-grow-1 rounded-pill fw-semibold d-inline-flex align-items-center justify-content-center gap-2"
              style={{ minHeight: 48 }}
            >
              {scannerOpen ? <X size={18} aria-hidden="true" /> : <QrCode size={18} aria-hidden="true" />}
              <span>{scannerOpen ? 'Close Scanner' : 'Scan QR'}</span>
            </button>

            {!isCoordinator && (
              <select
                aria-label="Focus checkpoint"
                className="form-select"
                value={focusCheckpoint}
                onChange={(e) => handleFocusChange(e.target.value)}
                style={{ minHeight: 48, flex: '1 1 140px' }}
              >
                <option value="all">All checkpoints</option>
                <option value="gate">Focus: Gate</option>
                <option value="competition">Focus: Competition</option>
                <option value="mess">Focus: Mess</option>
                <option value="hostel">Focus: Hostel</option>
              </select>
            )}
          </div>

          <form
            onSubmit={handleManualSubmit}
            className="pt-3 border-top"
            style={{ borderColor: 'var(--site-border, rgba(255,255,255,0.12))' }}
          >
            <label htmlFor="staff-pass-search" className="form-label text-white-50 small fw-medium">
              Manual pass ID
            </label>
            <div className="d-flex gap-2">
              <input
                id="staff-pass-search"
                type="text"
                className="form-control"
                placeholder="TR27-XXXXXXXXXX"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value.toUpperCase())}
                style={{ minHeight: 48 }}
              />
              <button
                type="submit"
                className="btn btn-outline-light px-4 d-inline-flex align-items-center gap-2 flex-shrink-0 fw-semibold"
                style={{ minHeight: 48 }}
              >
                <Search size={18} aria-hidden="true" />
                <span>Lookup</span>
              </button>
            </div>
          </form>
        </div>

        {errorMsg && (
          <div role="alert" className="alert alert-danger rounded-4">
            {errorMsg}
          </div>
        )}

        {lookupLoading && (
          <div role="status" className="rounded-4 border p-4 text-center text-white-50">
            Looking up pass...
          </div>
        )}

        {!lookupLoading && passInfo && (
          <div
            className="rounded-4 border p-3 p-md-4"
            style={{
              background: 'var(--site-card-bg, #16141d)',
              borderColor: 'var(--site-border, rgba(255,255,255,0.14))',
            }}
          >
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
              <span className="font-monospace fw-bold text-white fs-5">{passInfo.pass_code}</span>
              <span
                className="d-inline-flex align-items-center gap-1 rounded-pill px-3 py-1 fw-bold small"
                style={
                  passInfo.verified
                    ? { background: 'rgba(34,197,94,0.18)', color: '#86efac', border: '1px solid rgba(34,197,94,0.45)' }
                    : { background: 'rgba(239,68,68,0.18)', color: '#fca5a5', border: '1px solid rgba(239,68,68,0.45)' }
                }
              >
                {passInfo.verified ? <ShieldCheck size={15} aria-hidden="true" /> : <XCircle size={15} aria-hidden="true" />}
                <span>{passInfo.verified ? 'VALID' : 'NOT VERIFIED'}</span>
              </span>
            </div>

            <dl className="row g-2 mb-4 small">
              <dt className="col-4 text-white-50">Holder</dt>
              <dd className="col-8 text-white fw-semibold mb-1">{passInfo.holder_name || '—'}</dd>

              <dt className="col-4 text-white-50">College</dt>
              <dd className="col-8 text-white mb-1">{passInfo.college || '—'}</dd>

              <dt className="col-4 text-white-50">Team</dt>
              <dd className="col-8 text-white mb-1">
                {passInfo.team_name ? `${passInfo.team_name} (${passInfo.team_size})` : `Solo (${passInfo.team_size || 1})`}
              </dd>

              <dt className="col-4 text-white-50">Arenas</dt>
              <dd className="col-8 text-white mb-1">{(passInfo.arenas || []).map((a) => a.title).join(', ') || '—'}</dd>

              {passInfo.stay_summary && (
                <>
                  <dt className="col-4 text-white-50">Stay</dt>
                  <dd className="col-8 text-white mb-1">{passInfo.stay_summary}</dd>
                </>
              )}
            </dl>

            <div className="d-flex align-items-center gap-2 text-white-50 small fw-semibold text-uppercase mb-3">
              <Users size={15} aria-hidden="true" />
              <span>{people.length > 1 ? `People & Checkpoints (${people.length})` : 'Checkpoints'}</span>
            </div>

            <div className="d-flex flex-column gap-3">
              {people.map((person) => {
                const pKey = person.member_id || 'leader';
                const allRows = Array.isArray(person.checkpoints) ? person.checkpoints : [];
                const visibleRows =
                  !isCoordinator && focusCheckpoint !== 'all'
                    ? allRows.filter((r) => r.checkpoint === focusCheckpoint)
                    : allRows;

                return (
                  <div
                    key={pKey}
                    className="rounded-3 border p-3"
                    style={{
                      borderColor: 'var(--site-border, rgba(255,255,255,0.12))',
                      background: 'rgba(255,255,255,0.03)',
                    }}
                  >
                    <div className="mb-3">
                      <div className="fw-bold text-white">{person.full_name}</div>
                      <div className="text-white-50 small">
                        {person.role}
                        {person.roll_number ? ` · ${person.roll_number}` : ''}
                      </div>
                    </div>

                    <div className="d-flex flex-column gap-2">
                      {visibleRows.length === 0 && (
                        <div className="text-white-50 small">No matching checkpoints for this focus filter.</div>
                      )}
                      {visibleRows.map((row) => {
                        const rowKey = `${pKey}::${row.key}`;
                        const isChecking = checkingKey === rowKey;
                        const statusStyle =
                          row.status === 'already_checked_in'
                            ? {
                                label: `ALREADY CHECKED IN (${formatDateTime(row.checked_in_at) || row.checked_in_at}${row.staff_name ? ` · ${row.staff_name}` : ''})`,
                                bg: 'rgba(245,158,11,0.18)',
                                color: '#fcd34d',
                                border: 'rgba(245,158,11,0.45)',
                              }
                            : row.status === 'valid'
                              ? {
                                  label: 'VALID',
                                  bg: 'rgba(34,197,94,0.18)',
                                  color: '#86efac',
                                  border: 'rgba(34,197,94,0.45)',
                                }
                              : {
                                  label: 'NOT VERIFIED / NOT ALLOWED',
                                  bg: 'rgba(239,68,68,0.18)',
                                  color: '#fca5a5',
                                  border: 'rgba(239,68,68,0.45)',
                                };

                        return (
                          <div
                            key={row.key}
                            className="rounded-3 border p-2 px-3 d-flex flex-column gap-2"
                            style={{ borderColor: 'rgba(255,255,255,0.1)' }}
                          >
                            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                              <span className="fw-semibold text-white small">{row.label}</span>
                              <span
                                className="rounded-pill px-2 py-1 fw-bold"
                                style={{
                                  fontSize: '0.7rem',
                                  background: statusStyle.bg,
                                  color: statusStyle.color,
                                  border: `1px solid ${statusStyle.border}`,
                                }}
                              >
                                {statusStyle.label}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleCheckIn(person, row)}
                              disabled={row.status !== 'valid' || checkingKey !== null}
                              className="btn btn-success w-100 rounded-pill fw-bold d-flex align-items-center justify-content-center gap-2"
                              style={{ minHeight: 48 }}
                            >
                              <CheckCircle2 size={18} aria-hidden="true" />
                              <span>
                                {isChecking
                                  ? 'Checking in...'
                                  : row.status === 'already_checked_in'
                                    ? 'Checked In'
                                    : row.status === 'valid'
                                      ? `Check in · ${row.label}`
                                      : 'Not Verified / Not Allowed'}
                              </span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default StaffAttendance;
