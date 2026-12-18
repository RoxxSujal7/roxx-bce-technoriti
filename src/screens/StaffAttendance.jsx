import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import QrScanner from 'qr-scanner';
import { Camera, CheckCircle2, ListChecks, QrCode, Search, ShieldCheck, Users, X, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ALL_STAFF_ROLES, renderStaffAccessGate } from '../components/StaffAuthGate';
import { callEdgeFunction } from '../lib/supabaseClient';
import { formatDateTime } from '../components/RegistrationDetailsPanel';

const STAFF_ROLES = ALL_STAFF_ROLES;
const PASS_CODE_EXTRACT_RE = /TR27-[0-9A-F]{10}/;
const PASS_CODE_EXACT_RE = /^TR27-[0-9A-F]{10}$/;
const FOCUS_STORAGE_KEY = 'technoriti_staff_focus_checkpoint';
const NO_QR_CODE_FOUND_MSG = QrScanner?.NO_QR_CODE_FOUND || 'No QR code found';
const BARCODE_DETECTOR_EMPTY_MSG = `Scanner error: ${NO_QR_CODE_FOUND_MSG}`;
const FATAL_SCANNER_ERROR_RE = /worker|csp|content security policy|securityerror|notallowed|permission/i;

function extractPassCode(raw) {
  const text = String(raw || '').trim().toUpperCase();
  const match = text.match(PASS_CODE_EXTRACT_RE);
  return match && PASS_CODE_EXACT_RE.test(match[0]) ? match[0] : null;
}

const StaffAttendance = () => {
  const location = useLocation();
  const {
    loading: authLoading,
    session,
    profile,
    profileLoadError = false,
    mfaLoadError = false,
    needsMfaChallenge = false,
    signOut,
  } = useAuth();
  const videoHostRef = useRef(null);
  const scannerRef = useRef(null);
  const mountedRef = useRef(true);
  const lookupSeqRef = useRef(0);
  const checkinSeqRef = useRef(0);
  const activePassCodeRef = useRef('');

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      lookupSeqRef.current += 1;
      checkinSeqRef.current += 1;
    };
  }, []);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [checkingKey, setCheckingKey] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [failedLookupCode, setFailedLookupCode] = useState('');
  const [checkinError, setCheckinError] = useState(null);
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
  const canRunStaff = isStaff && !needsMfaChallenge && !mfaLoadError && !profileLoadError;
  const isCoordinator = role === 'coordinator';
  const isGateStaff = role === 'gate_staff';
  const urlPassCode = extractPassCode(new URLSearchParams(location.search).get('code'));

  const handleFocusChange = (next) => {
    setFocusCheckpoint(next);
    try {
      localStorage.setItem(FOCUS_STORAGE_KEY, next);
    } catch (_) {}
  };

  const stopScanner = useCallback(() => {
    const activeInstance = scannerRef.current;
    if (activeInstance) {
      scannerRef.current = null;
      const { scanner, videoEl } = activeInstance;
      try {
        Promise.resolve(scanner?._qrEnginePromise).catch(() => {});
        void scanner?.pause?.(true);
        scanner?.destroy?.();
        scanner?.$overlay?.remove?.();
      } catch (_) {}
      try {
        videoEl?.remove?.();
      } catch (_) {}
    }
  }, []);

  const runLookup = useCallback(async (code) => {
    const clean = String(code || '').trim().toUpperCase();
    const seq = ++lookupSeqRef.current;
    checkinSeqRef.current += 1;
    setCheckingKey(null);
    setCheckinError(null);
    if (!PASS_CODE_EXACT_RE.test(clean)) {
      activePassCodeRef.current = '';
      setPassInfo(null);
      setFailedLookupCode('');
      setErrorMsg('Enter a valid Pass ID (TR27- followed by 10 hex characters).');
      setLookupLoading(false);
      return;
    }
    if (activePassCodeRef.current !== clean) {
      activePassCodeRef.current = '';
    }
    setLookupLoading(true);
    setErrorMsg('');
    setFailedLookupCode('');
    try {
      const res = await callEdgeFunction('verify-pass', {
        method: 'POST',
        body: { pass_code: clean, action: 'lookup' },
      });
      if (!mountedRef.current || seq !== lookupSeqRef.current) return;
      activePassCodeRef.current = res?.pass_code || clean;
      setPassInfo(res);
    } catch (err) {
      if (!mountedRef.current || seq !== lookupSeqRef.current) return;
      if (activePassCodeRef.current !== clean) {
        activePassCodeRef.current = '';
        setPassInfo(null);
      }
      setFailedLookupCode(clean);
      setErrorMsg(`Could not look up ${clean}: ${err?.message || 'Pass not found or unavailable.'}`);
    } finally {
      if (mountedRef.current && seq === lookupSeqRef.current) {
        setLookupLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!authLoading && canRunStaff && urlPassCode) {
      setManualInput(urlPassCode);
      void runLookup(urlPassCode);
    }
  }, [authLoading, canRunStaff, urlPassCode, runLookup]);

  useEffect(() => {
    if (!canRunStaff || !scannerOpen || !videoHostRef.current) {
      stopScanner();
      return undefined;
    }
    let active = true;
    setCameraError('');

    const hostEl = videoHostRef.current;
    const videoEl = document.createElement('video');
    videoEl.playsInline = true;
    videoEl.muted = true;
    videoEl.autoplay = true;
    videoEl.setAttribute('playsinline', '');
    videoEl.setAttribute('muted', '');
    videoEl.style.cssText = 'width:100%;max-height:300px;object-fit:cover;display:block;';
    hostEl.replaceChildren(videoEl);

    const scanner = new QrScanner(
      videoEl,
      (result) => {
        if (!active) return;
        const code = extractPassCode(result?.data ?? result);
        if (!code) {
          const invalidMsg = 'QR code scanned, but no valid TR27 Pass ID was found.';
          setCameraError((prev) => (prev === invalidMsg ? prev : invalidMsg));
          return;
        }
        active = false;
        setCameraError('');
        setManualInput(code);
        setScannerOpen(false);
        stopScanner();
        void runLookup(code);
      },
      {
        preferredCamera: 'environment',
        highlightScanRegion: true,
        highlightCodeOutline: true,
        onDecodeError: (err) => {
          if (!active) return;
          const msg = String(err?.message ?? err ?? '');
          if (!msg || msg === NO_QR_CODE_FOUND_MSG || msg === BARCODE_DETECTOR_EMPTY_MSG) {
            return;
          }
          if (!FATAL_SCANNER_ERROR_RE.test(msg)) {
            return;
          }
          active = false;
          setCameraError('QR scanner engine unavailable in this browser. Use the manual Pass ID box below.');
          setScannerOpen(false);
          stopScanner();
        },
      },
    );
    scannerRef.current = { scanner, videoEl };
    scanner.start().catch(() => {
      if (!active) return;
      active = false;
      setCameraError('Camera access denied or unavailable. Use the manual Pass ID box below.');
      setScannerOpen(false);
      stopScanner();
    });
    return () => {
      active = false;
      stopScanner();
    };
  }, [canRunStaff, scannerOpen, stopScanner, runLookup]);

  const handleManualSubmit = (e) => {
    e.preventDefault();
    void runLookup(manualInput);
  };

  const handleCheckIn = async (person, row) => {
    if (!passInfo?.pass_code || checkingKey !== null) return;
    const targetCode = passInfo.pass_code;
    const key = `${person.member_id || 'leader'}::${row.key}`;
    const seq = ++checkinSeqRef.current;
    setCheckingKey(key);
    setErrorMsg('');
    setFailedLookupCode('');
    setCheckinError(null);
    try {
      const res = await callEdgeFunction('verify-pass', {
        method: 'POST',
        body: {
          pass_code: targetCode,
          action: 'checkin',
          member_id: person.member_id ?? null,
          checkpoint: row.checkpoint,
          day_label: row.day_label ?? null,
          competition_id: row.competition_id ?? null,
        },
      });
      if (!mountedRef.current || seq !== checkinSeqRef.current || activePassCodeRef.current !== targetCode) {
        return;
      }
      if (res?.pass_code && res.pass_code === targetCode) {
        setPassInfo(res);
      }
      if (res?.ok === false || res?.checked_in === false) {
        const failMsg = res?.status ? `Check-in failed (${res.status}).` : 'Check-in was not recorded.';
        setErrorMsg(failMsg);
        setCheckinError({ key, person, row, message: failMsg });
      }
    } catch (err) {
      if (!mountedRef.current || seq !== checkinSeqRef.current || activePassCodeRef.current !== targetCode) {
        return;
      }
      const failMsg = err?.message || 'Check-in failed.';
      setErrorMsg(failMsg);
      setCheckinError({ key, person, row, message: failMsg });
    } finally {
      if (mountedRef.current && seq === checkinSeqRef.current) {
        setCheckingKey(null);
      }
    }
  };

  const gateView = renderStaffAccessGate({
    authLoading,
    session,
    profile,
    profileLoadError,
    mfaLoadError,
    needsMfaChallenge,
    hasAnyStaffRole: isStaff,
    isAuthorized: isStaff,
    signOut,
    redirectTo: `${location.pathname}${location.search || ''}`,
  });
  if (gateView) return gateView;

  const people = Array.isArray(passInfo?.people) ? passInfo.people : [];

  return (
    <div className="container px-3 pb-5" style={{ minHeight: '80vh', paddingTop: '96px' }}>
      <div className="mx-auto" style={{ maxWidth: 680 }}>
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <div>
            <h1 className="h4 fw-bold text-white mb-0">Attendance &amp; Verify</h1>
            <div className="text-white-50 small">
              {isCoordinator
                ? 'Coordinator · Assigned Competitions'
                : isGateStaff
                  ? 'Gate Staff · Pass Check-in'
                  : 'Admin · Gate, Competitions, Mess & Hostel'}
            </div>
          </div>
          {!isGateStaff && (
            <Link
              to="/staff/list"
              className="btn btn-outline-light rounded-pill px-3 d-inline-flex align-items-center gap-2 fw-semibold"
              style={{ minHeight: 48 }}
            >
              <ListChecks size={18} aria-hidden="true" />
              <span>Attendance List</span>
            </Link>
          )}
        </div>

        {/* Scanner + Manual Entry Controls */}
        <div
          className="rounded-4 border p-3 p-md-4 mb-4"
          style={{
            background: 'var(--site-card-bg, #16141d)',
            borderColor: 'var(--site-border, rgba(255,255,255,0.14))',
          }}
        >
          <div className="d-flex flex-wrap gap-2 mb-3">
            <button
              type="button"
              onClick={() => setScannerOpen((prev) => !prev)}
              className="btn btn-primary flex-grow-1 rounded-pill fw-bold d-inline-flex align-items-center justify-content-center gap-2"
              style={{ minHeight: 48 }}
            >
              {scannerOpen ? <X size={18} aria-hidden="true" /> : <QrCode size={18} aria-hidden="true" />}
              <span>{scannerOpen ? 'Close Scanner' : 'Scan QR'}</span>
            </button>

            {!isCoordinator && !isGateStaff && (
              <select
                aria-label="Focus checkpoint"
                className="form-select w-auto"
                value={focusCheckpoint}
                onChange={(e) => handleFocusChange(e.target.value)}
                style={{ minHeight: 48 }}
              >
                <option value="all">All checkpoints</option>
                <option value="gate">Focus: Gate</option>
                <option value="competition">Focus: Competition</option>
                <option value="mess">Focus: Mess</option>
                <option value="hostel">Focus: Hostel</option>
              </select>
            )}
          </div>

          {scannerOpen && (
            <div className="mb-3 rounded-3 overflow-hidden border position-relative bg-black">
              <div ref={videoHostRef} className="position-relative" />
              <div className="p-2 text-center text-white-50 small d-flex align-items-center justify-content-center gap-2">
                <Camera size={14} aria-hidden="true" />
                <span>Point rear camera at Official Entry Pass QR</span>
              </div>
            </div>
          )}

          {cameraError && (
            <div role="status" className="alert alert-warning rounded-3 py-2 small mb-3">
              {cameraError}
            </div>
          )}

          <form onSubmit={handleManualSubmit}>
            <label htmlFor="staff-pass-search" className="form-label text-white-50 small fw-semibold text-uppercase">
              Manual Pass ID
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
          <div role="alert" className="alert alert-danger rounded-4 d-flex flex-wrap align-items-center justify-content-between gap-2">
            <span>{errorMsg}</span>
            {failedLookupCode && (
              <button
                type="button"
                className="btn btn-sm btn-outline-light rounded-pill px-3"
                disabled={lookupLoading}
                onClick={() => void runLookup(failedLookupCode)}
              >
                Retry
              </button>
            )}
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
                  !isCoordinator && !isGateStaff && focusCheckpoint !== 'all'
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
                              className={`btn ${
                                row.status === 'valid'
                                  ? 'btn-success'
                                  : row.status === 'already_checked_in'
                                    ? 'btn-outline-warning'
                                    : 'btn-outline-danger'
                              } w-100 rounded-pill fw-bold d-flex align-items-center justify-content-center gap-2`}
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
                            {checkinError && checkinError.key === rowKey && (
                              <div role="alert" className="alert alert-danger py-2 px-3 mb-0 small d-flex flex-wrap align-items-center justify-content-between gap-2">
                                <span>{checkinError.message}</span>
                                {row.status === 'valid' && (
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-outline-light rounded-pill px-3"
                                    disabled={checkingKey !== null}
                                    onClick={() => void handleCheckIn(person, row)}
                                  >
                                    Retry
                                  </button>
                                )}
                              </div>
                            )}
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
