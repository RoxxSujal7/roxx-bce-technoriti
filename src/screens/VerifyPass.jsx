import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, Search, ShieldCheck, Users, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ALL_STAFF_ROLES, buildStaffVerifyTarget, renderStaffAccessGate } from '../components/StaffAuthGate';
import { callEdgeFunction } from '../lib/supabaseClient';
import { formatDateTime } from '../components/RegistrationDetailsPanel';

const STAFF_VERIFY_ROLES = new Set(['admin', 'super_admin']);
const PASS_CODE_RE = /^TR27-[0-9A-F]{10}$/;

const VerifyPass = () => {
  const { code: routeCode = '' } = useParams();
  const navigate = useNavigate();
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

  const normalizedCode = String(routeCode || '').trim().toUpperCase();
  const [searchInput, setSearchInput] = useState(normalizedCode);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [checkingInKey, setCheckingInKey] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [failedLookupCode, setFailedLookupCode] = useState('');
  const [checkinError, setCheckinError] = useState(null);
  const [passInfo, setPassInfo] = useState(null);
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

  const role = String(profile?.role || '').toLowerCase();
  const isActiveAccount = Boolean(session && profile?.is_active !== false);
  const hasAnyStaffRole = Boolean(isActiveAccount && ALL_STAFF_ROLES.has(role));
  const isAdmin = Boolean(isActiveAccount && STAFF_VERIFY_ROLES.has(role));
  const canVerifyHere = isAdmin && !needsMfaChallenge && !mfaLoadError && !profileLoadError;
  const shouldRedirectToStaff = Boolean(isActiveAccount && (role === 'gate_staff' || role === 'coordinator'));

  useEffect(() => {
    setSearchInput(normalizedCode);
  }, [normalizedCode]);

  const runLookup = useCallback(async (targetCode) => {
    const clean = String(targetCode || '').trim().toUpperCase();
    const seq = ++lookupSeqRef.current;
    checkinSeqRef.current += 1;
    setCheckingInKey(null);
    setCheckinError(null);
    if (!clean) {
      activePassCodeRef.current = '';
      setPassInfo(null);
      setFailedLookupCode('');
      setErrorMsg('');
      setLookupLoading(false);
      return;
    }
    if (!PASS_CODE_RE.test(clean)) {
      activePassCodeRef.current = '';
      setPassInfo(null);
      setFailedLookupCode('');
      setErrorMsg('Invalid Pass ID format. Expected TR27- followed by 10 hex characters.');
      setLookupLoading(false);
      return;
    }
    const previousCode = activePassCodeRef.current;
    if (previousCode !== clean) {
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
      if (!mountedRef.current || lookupSeqRef.current !== seq) return;
      activePassCodeRef.current = res?.pass_code || clean;
      setPassInfo(res);
    } catch (err) {
      if (!mountedRef.current || lookupSeqRef.current !== seq) return;
      if (activePassCodeRef.current !== clean) {
        activePassCodeRef.current = '';
        setPassInfo(null);
      }
      setFailedLookupCode(clean);
      setErrorMsg(err?.message || `Unable to verify pass ${clean}.`);
    } finally {
      if (mountedRef.current && lookupSeqRef.current === seq) {
        setLookupLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!authLoading && canVerifyHere) {
      void runLookup(normalizedCode);
    }
  }, [authLoading, canVerifyHere, normalizedCode, runLookup]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (lookupLoading) return;
    const clean = String(searchInput || '').trim().toUpperCase();
    if (!clean) return;
    navigate(`/verify/${encodeURIComponent(clean)}`);
  };

  const handleCheckIn = async (memberId) => {
    if (!passInfo?.pass_code || checkingInKey !== null) return;
    const targetCode = passInfo.pass_code;
    const seq = ++checkinSeqRef.current;
    const key = memberId || 'leader';
    setCheckingInKey(key);
    setErrorMsg('');
    setFailedLookupCode('');
    setCheckinError(null);
    try {
      const res = await callEdgeFunction('verify-pass', {
        method: 'POST',
        body: {
          pass_code: targetCode,
          action: 'checkin',
          member_id: memberId ?? null,
        },
      });
      if (!mountedRef.current || checkinSeqRef.current !== seq || activePassCodeRef.current !== targetCode) {
        return;
      }
      if (res?.pass_code && res.pass_code === targetCode) {
        setPassInfo(res);
      }
      if (res?.ok === false || res?.checked_in === false) {
        const failMsg = res?.status ? `Check-in failed (${res.status}).` : 'Check-in was not recorded.';
        setErrorMsg(failMsg);
        setCheckinError({ key, memberId, message: failMsg });
      }
    } catch (err) {
      if (!mountedRef.current || checkinSeqRef.current !== seq || activePassCodeRef.current !== targetCode) {
        return;
      }
      const failMsg = err?.message || 'Check-in failed.';
      setErrorMsg(failMsg);
      setCheckinError({ key, memberId, message: failMsg });
    } finally {
      if (mountedRef.current && checkinSeqRef.current === seq) {
        setCheckingInKey(null);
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
    hasAnyStaffRole,
    isAuthorized: isAdmin,
    signOut,
    redirectTo: `${location.pathname}${location.search || ''}`,
    unauthorizedRedirectTo: shouldRedirectToStaff ? buildStaffVerifyTarget(normalizedCode) : null,
    unauthorizedTitle: 'Staff Verification Only',
    unauthorizedMessage: 'This pass can be verified by event staff only',
  });
  if (gateView) return gateView;

  const people = Array.isArray(passInfo?.people) && passInfo.people.length > 0
    ? passInfo.people
    : passInfo
      ? [
          {
            member_id: null,
            full_name: passInfo.holder_name || 'Delegate',
            roll_number: '',
            role: passInfo.role || 'Solo Entry',
            already_checked_in: Boolean(passInfo.already_checked_in),
            checked_in_at: passInfo.checked_in_at || null,
          },
        ]
      : [];

  const allCheckedIn = people.length > 0 && people.every((p) => p.already_checked_in);

  const badgeMeta = !passInfo
    ? null
    : !passInfo.verified
      ? { label: 'NOT VERIFIED', bg: 'rgba(239,68,68,0.18)', color: '#fca5a5', border: 'rgba(239,68,68,0.45)', Icon: XCircle }
      : allCheckedIn
        ? {
            label: 'ALREADY CHECKED IN',
            bg: 'rgba(245,158,11,0.18)',
            color: '#fcd34d',
            border: 'rgba(245,158,11,0.45)',
            Icon: CheckCircle2,
          }
        : { label: 'VALID', bg: 'rgba(34,197,94,0.18)', color: '#86efac', border: 'rgba(34,197,94,0.45)', Icon: ShieldCheck };

  return (
    <div className="container py-5" style={{ minHeight: '75vh', paddingTop: '110px' }}>
      <div className="mx-auto" style={{ maxWidth: 640, marginTop: '24px' }}>
        <form onSubmit={handleSearchSubmit} className="mb-4">
          <label htmlFor="verify-pass-search" className="form-label text-white-50 small fw-semibold text-uppercase">
            Search by Pass ID
          </label>
          <div className="d-flex gap-2">
            <input
              id="verify-pass-search"
              type="text"
              className="form-control"
              placeholder="TR27-XXXXXXXXXX"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value.toUpperCase())}
              style={{ minHeight: 48 }}
            />
            <button
              type="submit"
              className="btn btn-primary px-4 d-inline-flex align-items-center gap-2 flex-shrink-0 fw-semibold"
              style={{ minHeight: 48 }}
              disabled={lookupLoading}
            >
              <Search size={18} aria-hidden="true" />
              <span>{lookupLoading ? 'Looking up...' : 'Lookup'}</span>
            </button>
          </div>
        </form>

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
            Looking up pass {normalizedCode}...
          </div>
        )}

        {!lookupLoading && passInfo && (
          <div
            className="rounded-4 border p-4"
            style={{
              background: 'var(--site-card-bg, #16141d)',
              borderColor: 'var(--site-border, rgba(255,255,255,0.14))',
            }}
          >
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
              <span className="font-monospace fw-bold text-white fs-5">{passInfo.pass_code}</span>
              {badgeMeta && (
                <span
                  className="d-inline-flex align-items-center gap-1 rounded-pill px-3 py-1 fw-bold small"
                  style={{ background: badgeMeta.bg, color: badgeMeta.color, border: `1px solid ${badgeMeta.border}` }}
                >
                  <badgeMeta.Icon size={15} aria-hidden="true" />
                  <span>{badgeMeta.label}</span>
                </span>
              )}
            </div>

            <dl className="row g-2 mb-4 small">
              <dt className="col-4 text-white-50">Holder</dt>
              <dd className="col-8 text-white fw-semibold mb-1">{passInfo.holder_name || '—'}</dd>

              <dt className="col-4 text-white-50">College</dt>
              <dd className="col-8 text-white mb-1">{passInfo.college || '—'}</dd>

              <dt className="col-4 text-white-50">Role</dt>
              <dd className="col-8 text-white mb-1">{passInfo.role || '—'}</dd>

              <dt className="col-4 text-white-50">Team</dt>
              <dd className="col-8 text-white mb-1">
                {passInfo.team_name ? `${passInfo.team_name} (${passInfo.team_size})` : `Solo (${passInfo.team_size || 1})`}
              </dd>

              <dt className="col-4 text-white-50">Arenas</dt>
              <dd className="col-8 text-white mb-1">
                {(passInfo.arenas || []).map((a) => a.title).join(', ') || '—'}
              </dd>

              <dt className="col-4 text-white-50">Stay</dt>
              <dd className="col-8 text-white mb-1">{passInfo.stay_summary || 'No Stay'}</dd>
            </dl>

            <div className="border-top pt-3" style={{ borderColor: 'var(--site-border, rgba(255,255,255,0.12))' }}>
              <div className="d-flex align-items-center gap-2 text-white-50 small fw-semibold text-uppercase mb-3">
                <Users size={15} aria-hidden="true" />
                <span>{people.length > 1 ? `Team Check-In (${people.length})` : 'Participant Check-In'}</span>
              </div>

              <div className="d-flex flex-column gap-3">
                {people.map((person) => {
                  const key = person.member_id || 'leader';
                  const isChecking = checkingInKey === key;
                  const personVerified = typeof person.verified === 'boolean' ? person.verified : Boolean(passInfo.verified);
                  const checkedInTime = person.checked_in_at
                    ? formatDateTime(person.checked_in_at) || person.checked_in_at
                    : '';
                  return (
                    <div
                      key={key}
                      className="rounded-3 border p-3"
                      style={{
                        borderColor: 'var(--site-border, rgba(255,255,255,0.12))',
                        background: 'rgba(255,255,255,0.03)',
                      }}
                    >
                      <div className="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-2">
                        <div>
                          <div className="fw-bold text-white">{person.full_name}</div>
                          <div className="text-white-50 small">
                            {person.role}
                            {person.roll_number ? ` · ${person.roll_number}` : ''}
                          </div>
                        </div>
                        <span
                          className="rounded-pill px-2 py-1 fw-semibold"
                          style={{
                            fontSize: '0.72rem',
                            background: !personVerified
                              ? 'rgba(239,68,68,0.18)'
                              : person.already_checked_in
                                ? 'rgba(245,158,11,0.18)'
                                : 'rgba(148,163,184,0.14)',
                            color: !personVerified
                              ? '#fca5a5'
                              : person.already_checked_in
                                ? '#fcd34d'
                                : '#cbd5e1',
                          }}
                        >
                          {!personVerified
                            ? 'Not verified'
                            : person.already_checked_in
                              ? `Checked in at ${checkedInTime}`
                              : 'Not checked in'}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleCheckIn(person.member_id)}
                        disabled={!personVerified || person.already_checked_in || checkingInKey !== null}
                        className={`btn ${
                          !personVerified
                            ? 'btn-outline-danger'
                            : person.already_checked_in
                              ? 'btn-outline-warning'
                              : 'btn-success'
                        } w-100 rounded-pill fw-bold d-flex align-items-center justify-content-center gap-2`}
                        style={{ minHeight: 48 }}
                      >
                        <CheckCircle2 size={18} aria-hidden="true" />
                        <span>
                          {isChecking
                            ? 'Checking in...'
                            : person.already_checked_in
                              ? 'Already Checked In'
                              : !personVerified
                                ? 'Not verified'
                                : 'Check in'}
                        </span>
                      </button>
                      {checkinError && checkinError.key === key && (
                        <div role="alert" className="alert alert-danger py-2 px-3 mt-2 mb-0 small d-flex flex-wrap align-items-center justify-content-between gap-2">
                          <span>{checkinError.message}</span>
                          {personVerified && !person.already_checked_in && (
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-light rounded-pill px-3"
                              disabled={checkingInKey !== null}
                              onClick={() => void handleCheckIn(person.member_id)}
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
          </div>
        )}
      </div>
    </div>
  );
};

export default VerifyPass;
