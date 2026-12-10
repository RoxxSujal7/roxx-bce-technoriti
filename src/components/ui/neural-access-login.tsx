import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, Lock, Moon, ShieldAlert, ShieldCheck, Sun } from 'lucide-react';
import { TechnoritiEmblem, TechnoritiWordmark } from '../TechnoritiLogo';
import {
  GoogleMarkIcon,
  getRedirectUrl,
  getSafeAuthErrorMessage,
  validateStrongPassword,
} from './auth-fuse';
import {
  PASSWORD_RECOVERY_ORIGIN_KEY,
  POST_AUTH_ORIGIN_KEY,
  POST_AUTH_REDIRECT_KEY,
  sanitizeInternalRedirect,
  useAuth,
} from '../../context/AuthContext';
import { supabase } from '../../lib/supabaseClient';
import {
  getAuthRateCooldownSeconds,
  parseRetryAfterSeconds,
  setAuthRateCooldown,
} from '../../lib/deviceIdentity';
import TurnstileWidget, { useSmartTurnstile } from './TurnstileWidget';
import { useTheme } from '../../context/ThemeContext';
import { useMotion } from '../../context/MotionContext';
import { useOAuthLoadingGuard } from '../../lib/useOAuthLoadingGuard';
import { STAFF_EMAIL_DOMAIN } from '../../lib/siteConfig';
import { cn } from '../../lib/utils';
import './neural-access-login.scss';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STAFF_ID_PATTERN = /^[a-z0-9._-]{2,40}$/;

export function normalizeStaffIdentifier(input: string): string {
  const cleaned = String(input ?? '').trim().toLowerCase();
  if (cleaned.includes('@')) return cleaned;
  if (STAFF_ID_PATTERN.test(cleaned)) {
    return `${cleaned}@${STAFF_EMAIL_DOMAIN}`;
  }
  return cleaned;
}

const MERCURY_BLOBS = [
  { size: 310, left: 12, top: 14, animationDelay: -3, animationDuration: 18 },
  { size: 220, left: 68, top: 18, animationDelay: -11, animationDuration: 23 },
  { size: 280, left: 32, top: 58, animationDelay: -7, animationDuration: 21 },
  { size: 195, left: 76, top: 64, animationDelay: -15, animationDuration: 19 },
  { size: 250, left: 18, top: 76, animationDelay: -5, animationDuration: 25 },
  { size: 330, left: 54, top: 42, animationDelay: -17, animationDuration: 27 },
] as const;

export interface NeuralAccessLoginProps {
  isActiveStaff: boolean;
  redirectTarget?: string;
  onMfaVerified?: (mfaState?: { currentLevel?: string | null; nextLevel?: string | null }) => void;
  onPasswordUpdated?: () => void;
  className?: string;
}

function MercuryNotice({
  id,
  variant = 'info',
  title,
  children,
}: {
  id?: string;
  variant?: 'error' | 'status' | 'info';
  title?: string;
  children: React.ReactNode;
}) {
  const roleAttr = variant === 'error' ? 'alert' : 'status';
  const Icon = variant === 'error' ? ShieldAlert : variant === 'status' ? ShieldCheck : Lock;

  return (
    <div
      id={id}
      role={roleAttr}
      className={cn(
        'mercury-notice',
        variant === 'error' && 'mercury-notice-error',
        variant === 'status' && 'mercury-notice-status',
      )}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0 opacity-85" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title && <div className="mercury-notice-title">{title}</div>}
        <div>{children}</div>
      </div>
    </div>
  );
}

function MercurySubmitButton({
  label,
  loadingLabel,
  disabled,
}: {
  label: string;
  loadingLabel?: string;
  disabled?: boolean;
}) {
  return (
    <div className="mercury-submit-wrap">
      <button type="submit" disabled={disabled} className="mercury-btn-base">
        {disabled && loadingLabel ? loadingLabel : label}
      </button>
    </div>
  );
}

export const NeuralAccessLogin: React.FC<NeuralAccessLoginProps> = ({
  isActiveStaff,
  redirectTarget,
  onMfaVerified,
  onPasswordUpdated,
  className,
}) => {
  const location = useLocation();
  const redirectFromSearch = new URLSearchParams(location.search).get('redirect');
  const oauthRedirectTarget = redirectTarget
    ? sanitizeInternalRedirect(redirectTarget, '/admin')
    : redirectFromSearch
      ? sanitizeInternalRedirect(redirectFromSearch, '/admin')
      : '/admin';
  const { isLight, toggleTheme } = useTheme();
  const { useStaticFallback } = useMotion();
  const {
    configured,
    loading,
    session,
    profile,
    profileLoadError,
    mfaLoadError,
    authError,
    isPasswordRecovery,
    needsMfaChallenge,
    mfaFactors,
    clearAuthError,
    clearPasswordRecovery,
    refreshPasswordStatus,
    refreshMfaStatus,
    signOut,
  } = useAuth();

  const rawId = useId();
  const gooeyId = useMemo(() => `mercury-gooey-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`, [rawId]);
  const identityInputId = `${gooeyId}-identity`;
  const keyInputId = `${gooeyId}-key`;
  const loginErrorId = `${gooeyId}-login-error`;
  const mfaInputId = `${gooeyId}-mfa`;
  const mfaFactorSelectId = `${gooeyId}-mfa-factor`;
  const mfaErrorId = `${gooeyId}-mfa-error`;
  const recoveryEmailId = `${gooeyId}-recovery-email`;
  const recoveryMsgId = `${gooeyId}-recovery-msg`;
  const newPasswordId = `${gooeyId}-new-password`;
  const confirmPasswordId = `${gooeyId}-confirm-password`;
  const passwordPolicyHintId = `${gooeyId}-pw-hint`;
  const updateErrorId = `${gooeyId}-update-error`;

  const blobRefs = useRef<(HTMLDivElement | null)[]>([]);
  const mountedRef = useRef(true);

  // Form states
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Google OAuth state
  const [oauthLoading, setOauthLoading] = useState(false);
  const [oauthError, setOauthError] = useState<string | null>(null);

  useOAuthLoadingGuard(oauthLoading, setOauthLoading, {
    storageKeys: [POST_AUTH_REDIRECT_KEY, POST_AUTH_ORIGIN_KEY],
  });

  // Recovery request state
  const [showRecovery, setShowRecovery] = useState(false);
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [recoverySubmitting, setRecoverySubmitting] = useState(false);
  const [recoveryCooldown, setRecoveryCooldown] = useState(0);
  const recoveryTurnstile = useSmartTurnstile();
  const [recoveryStatus, setRecoveryStatus] = useState<string | null>(null);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);

  // Recovery password update state
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [updateSubmitting, setUpdateSubmitting] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [updateStatus, setUpdateStatus] = useState<string | null>(null);

  // MFA challenge state
  const [mfaCode, setMfaCode] = useState('');
  const [selectedFactorId, setSelectedFactorId] = useState('');
  const [mfaVerifying, setMfaVerifying] = useState(false);
  const [mfaError, setMfaError] = useState<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (recoveryCooldown <= 0) return undefined;
    const timer = window.setInterval(() => {
      setRecoveryCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [recoveryCooldown]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return undefined;

    const rmQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    const coarseQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(pointer: coarse)')
        : null;

    let rafId: number | null = null;
    let latestX = 0;
    let latestY = 0;
    let listening = false;

    const resetParallax = () => {
      blobRefs.current.forEach((blob) => {
        if (blob) {
          blob.style.marginLeft = '';
          blob.style.marginTop = '';
        }
      });
    };

    const applyParallax = () => {
      rafId = null;
      blobRefs.current.forEach((blob, index) => {
        if (blob) {
          const speed = (index + 1) * 20;
          blob.style.marginLeft = `${latestX * speed}px`;
          blob.style.marginTop = `${latestY * speed}px`;
        }
      });
    };

    const handleMouseMove = (e: MouseEvent) => {
      const vw = window.innerWidth || 1;
      const vh = window.innerHeight || 1;
      latestX = e.clientX / vw;
      latestY = e.clientY / vh;

      if (rafId === null) {
        rafId = window.requestAnimationFrame(applyParallax);
      }
    };

    const syncListener = () => {
      const disabled = Boolean(rmQuery?.matches || coarseQuery?.matches);
      if (disabled && listening) {
        document.removeEventListener('mousemove', handleMouseMove);
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
        resetParallax();
        listening = false;
      } else if (!disabled && !listening) {
        document.addEventListener('mousemove', handleMouseMove, { passive: true });
        listening = true;
      }
    };

    syncListener();
    rmQuery?.addEventListener?.('change', syncListener);
    coarseQuery?.addEventListener?.('change', syncListener);

    return () => {
      if (listening) {
        document.removeEventListener('mousemove', handleMouseMove);
      }
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      rmQuery?.removeEventListener?.('change', syncListener);
      coarseQuery?.removeEventListener?.('change', syncListener);
    };
  }, []);

  const clearSensitiveFields = () => {
    setPassword('');
    setShowPassword(false);
    setNewPassword('');
    setConfirmNewPassword('');
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    setMfaCode('');
    setSelectedFactorId('');
  };

  const handleSignIn = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;
    setLoginError(null);
    setOauthError(null);
    clearAuthError?.();

    if (!configured || !supabase) {
      setLoginError('Authentication service is currently unavailable. Please try again later.');
      return;
    }

    const cleanEmail = normalizeStaffIdentifier(email);
    if (!cleanEmail || !EMAIL_PATTERN.test(cleanEmail)) {
      setLoginError('Enter a valid staff ID or email address.');
      return;
    }
    if (!password) {
      setLoginError('Enter your password sequence key.');
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });
      if (!mountedRef.current) return;
      if (error) {
        setLoginError(getSafeAuthErrorMessage(error, 'Invalid email or password.'));
      } else {
        setPassword('');
        setShowPassword(false);
      }
    } catch {
      if (mountedRef.current) {
        setLoginError('Unable to sign in right now. Please try again.');
      }
    } finally {
      if (mountedRef.current) {
        setSubmitting(false);
      }
    }
  };

  const handleGoogleSignIn = async () => {
    if (oauthLoading) return;
    setOauthError(null);
    setLoginError(null);
    clearAuthError?.();

    if (!configured || !supabase) {
      setOauthError('Authentication service is currently unavailable. Please try again later.');
      return;
    }

    const clearOAuthKeys = () => {
      try {
        sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
        sessionStorage.removeItem(POST_AUTH_ORIGIN_KEY);
      } catch (_) {}
    };

    try {
      sessionStorage.setItem(POST_AUTH_REDIRECT_KEY, oauthRedirectTarget);
      sessionStorage.setItem(POST_AUTH_ORIGIN_KEY, '/admin-login');
    } catch (_) {}

    setOauthLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: getRedirectUrl(),
        },
      });
      if (error) {
        clearOAuthKeys();
        if (mountedRef.current) {
          setOauthError('Google authentication could not be started. Please try again.');
          setOauthLoading(false);
        }
      }
    } catch {
      clearOAuthKeys();
      if (mountedRef.current) {
        setOauthError('Unable to start Google OAuth flow.');
        setOauthLoading(false);
      }
    }
  };

  const executeRecoverySubmit = async (cleanEmail: string, resolvedCaptchaToken: string) => {
    setRecoverySubmitting(true);
    try {
      try {
        sessionStorage.setItem(PASSWORD_RECOVERY_ORIGIN_KEY, '/admin-login');
      } catch (_) {}
      const { error } = await supabase!.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: getRedirectUrl(),
        ...(resolvedCaptchaToken ? { captchaToken: resolvedCaptchaToken } : {}),
      });
      if (!mountedRef.current) return;
      if (error) {
        const msg = String(error.message || '').toLowerCase();
        if (error.status === 429 || msg.includes('rate limit')) {
          const waitSecs = parseRetryAfterSeconds(error, 60);
          setAuthRateCooldown(`admin_recover:${cleanEmail}`, waitSecs);
          setRecoveryCooldown(waitSecs);
          setRecoveryError(`Too many reset requests. Please wait ${waitSecs}s and try again.`);
        } else if (msg.includes('captcha')) {
          setRecoveryError('Security check failed. Please complete the verification and try again.');
        } else if (Number(error.status ?? 0) >= 500 || msg.includes('fetch') || msg.includes('network') || msg.includes('timeout')) {
          setRecoveryError('Recovery service temporarily unavailable. Please try again.');
        } else {
          setRecoveryError('Could not initiate password recovery. Check site configuration or try again.');
        }
        return;
      }
      setAuthRateCooldown(`admin_recover:${cleanEmail}`, 60);
      setRecoveryCooldown(60);
      setRecoveryStatus('If an account exists for that email, a recovery link has been sent.');
    } catch {
      if (mountedRef.current) {
        setRecoveryError('Could not initiate password recovery.');
      }
    } finally {
      if (mountedRef.current) {
        setRecoverySubmitting(false);
        recoveryTurnstile.reset();
      }
    }
  };

  const handleRecoverySubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (recoverySubmitting || recoveryTurnstile.waitingForVerification) return;
    setRecoveryError(null);
    setRecoveryStatus(null);

    if (!configured || !supabase) {
      setRecoveryError('Authentication service is currently unavailable. Please try again later.');
      return;
    }

    const cleanEmail = recoveryEmail.trim().toLowerCase();
    if (!cleanEmail || !EMAIL_PATTERN.test(cleanEmail)) {
      setRecoveryError('Enter a valid administrator email address.');
      return;
    }

    const persistedCooldown = getAuthRateCooldownSeconds(`admin_recover:${cleanEmail}`);
    if (persistedCooldown > 0) {
      setRecoveryCooldown(persistedCooldown);
      setRecoveryError(`Please wait ${persistedCooldown}s before requesting another recovery link.`);
      return;
    }

    recoveryTurnstile.ensureVerifiedOrQueue(
      (resolvedToken) => void executeRecoverySubmit(cleanEmail, resolvedToken),
      (msg) => setRecoveryError(msg),
    );
  };

  const handleUpdatePassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (updateSubmitting) return;
    setUpdateError(null);
    setUpdateStatus(null);

    const pwErr = validateStrongPassword(newPassword);
    if (pwErr) {
      setUpdateError(pwErr);
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setUpdateError('Passwords do not match.');
      return;
    }
    if (!supabase) {
      setUpdateError('Authentication service is currently unavailable. Please try again later.');
      return;
    }

    setUpdateSubmitting(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (!mountedRef.current) return;
      if (error) {
        setUpdateError(getSafeAuthErrorMessage(error, 'Unable to update password.'));
        return;
      }
      setUpdateStatus('Password updated successfully.');
      clearSensitiveFields();
      await refreshPasswordStatus?.();
      clearPasswordRecovery();
      onPasswordUpdated?.();
    } catch {
      if (mountedRef.current) {
        setUpdateError('Unable to update password. Please request a new recovery link.');
      }
    } finally {
      if (mountedRef.current) {
        setUpdateSubmitting(false);
      }
    }
  };

  const handleMfaVerify = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (mfaVerifying) return;
    setMfaError(null);

    const cleaned = mfaCode.replace(/\D/g, '');
    if (!/^\d{6}$/.test(cleaned)) {
      setMfaError('Enter the 6-digit verification code from your authenticator app.');
      return;
    }
    const factor = mfaFactors?.find((f) => f.id === selectedFactorId) ?? mfaFactors?.[0];
    if (!supabase?.auth?.mfa || !factor?.id) {
      setMfaError('MFA factor unavailable. Please sign in again.');
      return;
    }

    setMfaVerifying(true);
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: factor.id,
        code: cleaned,
      });
      if (!mountedRef.current) return;
      if (error) {
        setMfaError('Invalid or expired authenticator code. Please try again.');
        return;
      }
      setMfaCode('');
      const mfaState = await refreshMfaStatus();
      if (!mountedRef.current) return;
      onMfaVerified?.(mfaState);
    } catch {
      if (mountedRef.current) {
        setMfaError('Unable to verify authenticator code right now.');
      }
    } finally {
      if (mountedRef.current) {
        setMfaVerifying(false);
      }
    }
  };

  const handleSignOut = async () => {
    clearSensitiveFields();
    setLoginError(null);
    setOauthError(null);
    setMfaError(null);
    await signOut();
  };

  const renderBody = () => {
    if (loading || (session && !profile && !profileLoadError)) {
      return (
        <div role="status" className="py-6 text-center">
          <div className="mercury-spinner" aria-hidden="true" />
          <p className="m-0 text-sm font-semibold tracking-wide">
            Verifying administrative privileges...
          </p>
          <p className="mt-2 text-xs mercury-muted-copy">
            Verifying your session and staff permissions.
          </p>
        </div>
      );
    }

    // MFA Challenge takes strict precedence before recovery or dashboard entry
    if (session && needsMfaChallenge) {
      const currentFactorId =
        mfaFactors?.find((f) => f.id === selectedFactorId)?.id ?? mfaFactors?.[0]?.id ?? '';
      return (
        <form onSubmit={handleMfaVerify} noValidate>
          <div className="mb-6">
            <h2 className="m-0 text-lg font-bold tracking-tight">
              Two-factor verification
            </h2>
            <p className="mt-1 text-xs leading-relaxed mercury-muted-copy">
              Enter the 6-digit verification code from your authenticator app to continue.
            </p>
          </div>

          {mfaError && <MercuryNotice id={mfaErrorId} variant="error">{mfaError}</MercuryNotice>}

          {Array.isArray(mfaFactors) && mfaFactors.length > 1 && (
            <div className="mercury-form-group">
              <label htmlFor={mfaFactorSelectId}>Authenticator Device</label>
              <select
                id={mfaFactorSelectId}
                className="mercury-select"
                value={currentFactorId}
                onChange={(e) => setSelectedFactorId(e.target.value)}
              >
                {mfaFactors.map((f, idx) => (
                  <option key={f.id} value={f.id}>
                    {f.friendly_name || `Authenticator ${idx + 1}`}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="mercury-form-group">
            <label htmlFor={mfaInputId}>Authenticator Code</label>
            <div className="mercury-input-wrap">
              <input
                id={mfaInputId}
                name="mfa-code"
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                autoComplete="one-time-code"
                className="mercury-input tracking-[0.35em]"
                placeholder="123456"
                aria-invalid={Boolean(mfaError)}
                aria-describedby={mfaError ? mfaErrorId : undefined}
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                required
              />
            </div>
            <div className="mercury-input-glow" aria-hidden="true" />
          </div>

          <MercurySubmitButton
            label="Verify & Continue"
            loadingLabel="Verifying..."
            disabled={mfaVerifying}
          />

          <div className="mercury-footer-nav">
            <button
              type="button"
              onClick={handleSignOut}
              className="mercury-footer-action"
            >
              Sign out and use another account
            </button>
          </div>
        </form>
      );
    }

    if (session && isPasswordRecovery) {
      return (
        <form onSubmit={handleUpdatePassword} noValidate>
          <div className="mb-6">
            <h2 className="m-0 text-lg font-bold tracking-tight">Set new password</h2>
            <p className="mt-1 text-xs mercury-muted-copy">
              Choose a strong password to complete account recovery.
            </p>
          </div>

          {updateError && <MercuryNotice id={updateErrorId} variant="error">{updateError}</MercuryNotice>}
          {updateStatus && <MercuryNotice variant="status">{updateStatus}</MercuryNotice>}

          <div className="mercury-form-group">
            <label htmlFor={newPasswordId}>New Password</label>
            <div className="mercury-input-wrap">
              <input
                id={newPasswordId}
                name="new-password"
                type={showNewPassword ? 'text' : 'password'}
                className="mercury-input mercury-input-has-toggle"
                placeholder="Minimum 12 characters"
                minLength={12}
                autoComplete="new-password"
                aria-invalid={Boolean(updateError)}
                aria-describedby={updateError ? `${passwordPolicyHintId} ${updateErrorId}` : passwordPolicyHintId}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((prev) => !prev)}
                className="mercury-toggle-visibility"
                aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
              >
                {showNewPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
            <div className="mercury-input-glow" aria-hidden="true" />
            <p id={passwordPolicyHintId} className="mercury-hint">
              Minimum 12 characters including at least 3 of: uppercase, lowercase, number, symbol.
            </p>
          </div>

          <div className="mercury-form-group">
            <label htmlFor={confirmPasswordId}>Confirm New Password</label>
            <div className="mercury-input-wrap">
              <input
                id={confirmPasswordId}
                name="confirm-new-password"
                type={showConfirmPassword ? 'text' : 'password'}
                className="mercury-input mercury-input-has-toggle"
                placeholder="Re-enter new password"
                minLength={12}
                autoComplete="new-password"
                aria-invalid={Boolean(updateError)}
                aria-describedby={updateError ? updateErrorId : undefined}
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                required
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                className="mercury-toggle-visibility"
                aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
              >
                {showConfirmPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
            <div className="mercury-input-glow" aria-hidden="true" />
          </div>

          <MercurySubmitButton
            label="Update Password"
            loadingLabel="Updating..."
            disabled={updateSubmitting}
          />
        </form>
      );
    }

    if (session && (mfaLoadError || (profileLoadError && !profile))) {
      return (
        <div className="space-y-4">
          <MercuryNotice variant="error" title="Unable to Verify Account">
            You do not have permission to access the Admin Portal. Account authorization or MFA state could not be verified.
          </MercuryNotice>
          <div className="flex flex-col gap-3 sm:flex-row">
            <button type="button" onClick={handleSignOut} className="mercury-secondary-btn">
              Sign Out
            </button>
            <Link to="/" className="mercury-secondary-btn">
              Return Home
            </Link>
          </div>
        </div>
      );
    }

    if (session && !isActiveStaff) {
      const deactivated = profile?.is_active === false;
      return (
        <div className="space-y-4">
          <MercuryNotice variant="error" title="Access Denied">
            You do not have permission to access the Admin Portal.
            {deactivated && ' This staff account is currently deactivated.'}
          </MercuryNotice>
          <div className="flex flex-col gap-3">
            {!deactivated && (
              <Link to="/dashboard" className="mercury-secondary-btn">
                Go to Participant Dashboard
              </Link>
            )}
            <button type="button" onClick={handleSignOut} className="mercury-secondary-btn">
              Sign Out &amp; Use Another Account
            </button>
          </div>
        </div>
      );
    }

    if (showRecovery) {
      return (
        <form onSubmit={handleRecoverySubmit} noValidate>
          <div className="mb-6">
            <h2 className="m-0 text-lg font-bold tracking-tight">
              Encrypted Recovery
            </h2>
            <p className="mt-1 text-xs mercury-muted-copy">
              Enter your administrator email address to receive a recovery link.
            </p>
          </div>

          {recoveryError && <MercuryNotice id={recoveryMsgId} variant="error">{recoveryError}</MercuryNotice>}
          {recoveryStatus && <MercuryNotice id={recoveryMsgId} variant="status">{recoveryStatus}</MercuryNotice>}

          <div className="mercury-form-group">
            <label htmlFor={recoveryEmailId}>Administrator Email</label>
            <div className="mercury-input-wrap">
              <input
                id={recoveryEmailId}
                name="recovery-email"
                type="email"
                className="mercury-input"
                placeholder="staff@bcebhagalpur.ac.in"
                autoComplete="email"
                aria-invalid={Boolean(recoveryError)}
                aria-describedby={recoveryError || recoveryStatus ? recoveryMsgId : undefined}
                value={recoveryEmail}
                onChange={(e) => setRecoveryEmail(e.target.value)}
                required
              />
            </div>
            <div className="mercury-input-glow" aria-hidden="true" />
          </div>

          <TurnstileWidget
            action="admin_recover"
            resetKey={recoveryTurnstile.resetKey}
            onToken={recoveryTurnstile.setToken}
            onStatusChange={recoveryTurnstile.setStatus}
            onRetry={() => setRecoveryError(null)}
            className="mb-3 flex justify-center"
          />

          <MercurySubmitButton
            label={
              recoveryTurnstile.waitingForVerification
                ? 'Verifying security...'
                : recoveryCooldown > 0
                  ? `Wait ${recoveryCooldown}s`
                  : 'Send Recovery Link'
            }
            loadingLabel="Transmitting..."
            disabled={recoverySubmitting || recoveryTurnstile.waitingForVerification || recoveryCooldown > 0}
          />

          <div className="mercury-footer-nav">
            <button
              type="button"
              onClick={() => {
                setRecoveryError(null);
                setRecoveryStatus(null);
                setShowRecovery(false);
              }}
              className="mercury-footer-action"
            >
              Back to Sign In
            </button>
          </div>
        </form>
      );
    }

    const activeError = loginError || authError;

    return (
      <>
        <form onSubmit={handleSignIn} autoComplete="on" noValidate>
          {activeError && <MercuryNotice id={loginErrorId} variant="error">{activeError}</MercuryNotice>}
          {oauthError && <MercuryNotice variant="error">{oauthError}</MercuryNotice>}

          <div className="mercury-form-group">
            <label htmlFor={identityInputId}>User Identity</label>
            <div className="mercury-input-wrap">
              <input
                id={identityInputId}
                name="email"
                type="text"
                className="mercury-input"
                placeholder="Staff ID or email"
                autoComplete="username"
                aria-invalid={Boolean(activeError)}
                aria-describedby={activeError ? loginErrorId : undefined}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="mercury-input-glow" aria-hidden="true" />
          </div>

          <div className="mercury-form-group">
            <label htmlFor={keyInputId}>Sequence Key</label>
            <div className="mercury-input-wrap">
              <input
                id={keyInputId}
                name="password"
                type={showPassword ? 'text' : 'password'}
                className="mercury-input mercury-input-has-toggle"
                placeholder="••••••••"
                autoComplete="current-password"
                aria-invalid={Boolean(activeError)}
                aria-describedby={activeError ? loginErrorId : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="mercury-toggle-visibility"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            <div className="mercury-input-glow" aria-hidden="true" />
          </div>

          <MercurySubmitButton
            label="Initialize Stream"
            loadingLabel="Authenticating..."
            disabled={submitting}
          />
        </form>

        <div className="mercury-divider" aria-hidden="true">
          OR
        </div>

        <button
          type="button"
          disabled={oauthLoading || submitting}
          onClick={handleGoogleSignIn}
          className="mercury-oauth-btn"
        >
          <GoogleMarkIcon className="h-4 w-4 shrink-0" />
          <span>{oauthLoading ? 'Redirecting to Google...' : 'Continue with Google'}</span>
        </button>

        <nav className="mercury-footer-nav" aria-label="Admin login actions">
          <button
            type="button"
            onClick={() => {
              setLoginError(null);
              setOauthError(null);
              setShowRecovery(true);
            }}
            className="mercury-footer-action"
          >
            ENCRYPTED RECOVERY
          </button>
          <Link to="/signin" className="mercury-footer-action">
            PARTICIPANT SIGN IN
          </Link>
        </nav>
      </>
    );
  };

  return (
    <div className={cn('mercury-neural-wrapper', className)}>
      {!useStaticFallback && (
        <>
          <svg className="mercury-svg-filter-hidden" aria-hidden="true" focusable="false">
            <defs>
              <filter id={gooeyId} data-testid="mercury-gooey-filter">
                <feGaussianBlur in="SourceGraphic" stdDeviation="12" result="blur" />
                <feColorMatrix
                  in="blur"
                  mode="matrix"
                  values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 19 -9"
                  result="goo"
                />
                <feComposite in="SourceGraphic" in2="goo" operator="atop" />
              </filter>
            </defs>
          </svg>

          <div
            className="mercury-stage"
            data-testid="mercury-stage"
            aria-hidden="true"
          >
            {MERCURY_BLOBS.map((data, index) => (
              <div
                key={index}
                ref={(el) => {
                  blobRefs.current[index] = el;
                }}
                data-testid="mercury-blob"
                className={cn('mercury-blob', `mercury-blob-${index % 3}`)}
                style={{
                  width: `${data.size}px`,
                  height: `${data.size}px`,
                  left: `${data.left}%`,
                  top: `${data.top}%`,
                  animationDelay: `${data.animationDelay}s`,
                  animationDuration: `${data.animationDuration}s`,
                }}
              />
            ))}
          </div>
        </>
      )}

      <div className="mercury-topbar">
        <Link to="/" className="mercury-topbar-link">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Website</span>
        </Link>
        <div className="mercury-topbar-right">
          <span className="mercury-portal-tag d-inline-flex align-items-center gap-2">
            <TechnoritiEmblem className="h-5 w-auto shrink-0" />
            <TechnoritiWordmark className="h-[17px] w-auto shrink-0" />
            <span>{'// ADMIN PORTAL'}</span>
          </span>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
            title={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
            className="mercury-theme-btn"
          >
            {isLight ? <Moon className="h-4 w-4" aria-hidden="true" /> : <Sun className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>
      </div>

      <div className="mercury-center-stage">
        <main className="mercury-auth-container" aria-labelledby={`${gooeyId}-heading`}>
          <header className="mercury-header">
            <span className="mercury-brand-id">
              <span className="mercury-node-dot" aria-hidden="true" />
              System Node: 0x992
            </span>
            <h1 id={`${gooeyId}-heading`}>
              NEURAL
              <br />
              ACCESS
            </h1>
            <p className="mercury-subtitle">
              Staff &amp; Coordinator Portal · Authorized Access Only
            </p>
          </header>

          {renderBody()}
        </main>
      </div>

      <footer className="mercury-bottom-bar">
        BCE Bhagalpur · Authorized Staff &amp; Coordinators Only
      </footer>
    </div>
  );
};

export default NeuralAccessLogin;
