import React, { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, Search, ShieldAlert, ShieldCheck, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { callEdgeFunction } from '../lib/supabaseClient';
import { formatDateTime } from '../components/RegistrationDetailsPanel';

const STAFF_VERIFY_ROLES = new Set(['admin', 'super_admin']);
const PASS_CODE_RE = /^TR27-[0-9A-F]{10}$/;

const VerifyPass = () => {
  const { code: routeCode = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { loading: authLoading, session, profile } = useAuth();

  const normalizedCode = String(routeCode || '').trim().toUpperCase();
  const [searchInput, setSearchInput] = useState(normalizedCode);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [checkinLoading, setCheckinLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [passInfo, setPassInfo] = useState(null);

  const isAdmin = Boolean(
    session &&
      profile?.is_active !== false &&
      STAFF_VERIFY_ROLES.has(String(profile?.role || '').toLowerCase()),
  );

  useEffect(() => {
    setSearchInput(normalizedCode);
  }, [normalizedCode]);

  const runLookup = useCallback(async (targetCode) => {
    const clean = String(targetCode || '').trim().toUpperCase();
    if (!clean) {
      setPassInfo(null);
      setErrorMsg('');
      return;
    }
    if (!PASS_CODE_RE.test(clean)) {
      setPassInfo(null);
      setErrorMsg('Invalid Pass ID format. Expected TR27- followed by 10 hex characters.');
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
      setErrorMsg(err?.message || 'Unable to verify pass.');
    } finally {
      setLookupLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && isAdmin && normalizedCode) {
      void runLookup(normalizedCode);
    }
  }, [authLoading, isAdmin, normalizedCode, runLookup]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const clean = String(searchInput || '').trim().toUpperCase();
    if (!clean) return;
    navigate(`/verify/${encodeURIComponent(clean)}`);
  };

  const handleCheckIn = async () => {
    if (!passInfo?.pass_code || checkinLoading) return;
    setCheckinLoading(true);
    setErrorMsg('');
    try {
      const res = await callEdgeFunction('verify-pass', {
        method: 'POST',
        body: { pass_code: passInfo.pass_code, action: 'checkin' },
      });
      setPassInfo(res);
    } catch (err) {
      setErrorMsg(err?.message || 'Check-in failed.');
    } finally {
      setCheckinLoading(false);
    }
  };

  if (authLoading) {
    return (
      <div className="container py-5" style={{ minHeight: '70vh', paddingTop: '110px' }}>
        <div className="mx-auto text-center text-white-50" style={{ maxWidth: 520, paddingTop: '48px' }}>
          Checking staff authorization...
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    const signInTarget = `/admin-login?redirect=${encodeURIComponent(location.pathname)}`;
    return (
      <div className="container py-5" style={{ minHeight: '72vh', paddingTop: '110px' }}>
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
          <h1 className="h5 fw-bold text-white mb-2">Staff Verification Only</h1>
          <p className="text-white-50 mb-4">
            This pass can be verified by event staff only
          </p>
          <Link
            to={signInTarget}
            className="btn btn-primary rounded-pill px-4 d-inline-flex align-items-center justify-content-center fw-semibold"
            style={{ minHeight: 48 }}
          >
            Staff Sign In
          </Link>
        </div>
      </div>
    );
  }

  const badgeMeta = !passInfo
    ? null
    : !passInfo.verified
      ? { label: 'NOT VERIFIED', bg: 'rgba(239,68,68,0.18)', color: '#fca5a5', border: 'rgba(239,68,68,0.45)', Icon: XCircle }
      : passInfo.already_checked_in
        ? {
            label: `ALREADY CHECKED IN (${formatDateTime(passInfo.checked_in_at) || passInfo.checked_in_at})`,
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
            >
              <Search size={18} aria-hidden="true" />
              <span>Lookup</span>
            </button>
          </div>
        </form>

        {errorMsg && (
          <div role="alert" className="alert alert-danger rounded-4">
            {errorMsg}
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

            <button
              type="button"
              onClick={handleCheckIn}
              disabled={!passInfo.verified || passInfo.already_checked_in || checkinLoading}
              className="btn btn-success w-100 rounded-pill fw-bold d-flex align-items-center justify-content-center gap-2"
              style={{ minHeight: 52, fontSize: '1.05rem' }}
            >
              <CheckCircle2 size={20} aria-hidden="true" />
              <span>
                {checkinLoading
                  ? 'Checking in...'
                  : passInfo.already_checked_in
                    ? 'Already Checked In'
                    : !passInfo.verified
                      ? 'Payment Not Verified'
                      : 'Check in'}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default VerifyPass;
