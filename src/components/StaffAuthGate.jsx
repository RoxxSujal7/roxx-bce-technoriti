import React from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';

export const ALL_STAFF_ROLES = new Set(['admin', 'super_admin', 'coordinator', 'gate_staff']);
const PASS_CODE_PARAM_RE = /^TR27-[0-9A-F]{10}$/;

export function buildStaffVerifyTarget(code) {
  const clean = String(code || '').trim().toUpperCase();
  return PASS_CODE_PARAM_RE.test(clean) ? `/staff?code=${encodeURIComponent(clean)}` : '/staff';
}

export function resolveStaffPostLoginTarget(role, requestedTarget) {
  const cleanRole = String(role || '').toLowerCase();
  if (cleanRole === 'gate_staff') {
    return '/staff';
  }
  if (cleanRole === 'coordinator' && (requestedTarget === '/verify' || requestedTarget.startsWith('/verify/'))) {
    const codePart = requestedTarget.slice('/verify/'.length).split(/[?#]/)[0];
    return buildStaffVerifyTarget(decodeURIComponent(codePart || ''));
  }
  return requestedTarget;
}

function GateCard({ title, message, action }) {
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
        <h1 className="h5 fw-bold text-white mb-2">{title}</h1>
        <p className="text-white-50 mb-4">{message}</p>
        {action}
      </div>
    </div>
  );
}

/**
 * Enforces fail-closed MFA / profile verification checks and renders the
 * staff sign-in / error card when the current user cannot access a staff route.
 * Returns null when the caller is authorized at the required assurance level.
 */
export function renderStaffAccessGate({
  authLoading,
  session,
  profile,
  profileLoadError = false,
  mfaLoadError = false,
  needsMfaChallenge = false,
  hasAnyStaffRole = false,
  isAuthorized = false,
  signOut,
  redirectTo,
  unauthorizedRedirectTo = null,
  unauthorizedTitle = 'Staff only',
  unauthorizedMessage = 'Staff only',
}) {
  if (authLoading) {
    return (
      <div className="container py-5" style={{ minHeight: '72vh', paddingTop: '110px' }}>
        <div className="mx-auto text-center text-white-50" style={{ maxWidth: 520, paddingTop: '48px' }}>
          Checking staff authorization...
        </div>
      </div>
    );
  }

  if ((mfaLoadError && session) || (profileLoadError && session && !profile)) {
    return (
      <GateCard
        title="Unable to Verify Access"
        message="Could not verify your staff role or multi-factor authentication status from the server. Sign out and try again."
        action={
          <button
            type="button"
            onClick={() => void signOut?.()}
            className="btn btn-outline-light rounded-pill px-4 fw-semibold"
            style={{ minHeight: 48 }}
          >
            Sign Out
          </button>
        }
      />
    );
  }

  if (hasAnyStaffRole && needsMfaChallenge) {
    return <Navigate to={`/admin-login?redirect=${encodeURIComponent(redirectTo)}`} replace />;
  }

  if (!isAuthorized) {
    if (unauthorizedRedirectTo) {
      return <Navigate to={unauthorizedRedirectTo} replace />;
    }
    return (
      <GateCard
        title={unauthorizedTitle}
        message={unauthorizedMessage}
        action={
          <Link
            to={`/admin-login?redirect=${encodeURIComponent(redirectTo)}`}
            className="btn btn-primary rounded-pill px-4 d-inline-flex align-items-center justify-content-center fw-semibold"
            style={{ minHeight: 48 }}
          >
            Staff Sign In
          </Link>
        }
      />
    );
  }

  return null;
}

export function useCurrentRedirectPath() {
  const location = useLocation();
  return `${location.pathname}${location.search || ''}`;
}
