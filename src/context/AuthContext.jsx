import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ALL_STAFF_ROLES, resolveStaffPostLoginTarget } from '../components/StaffAuthGate';
import {
  fetchMyAuthPasswordStatus,
  fetchPublicRegistrationStatus,
  isPrizesVisible,
  isRegistrationOpen,
  isSupabaseConfigured,
  SESSION_EXPIRED_NOTICE_KEY,
  supabase,
} from '../lib/supabaseClient';

export const POST_AUTH_REDIRECT_KEY = 'technoriti_post_auth_redirect';
export const POST_AUTH_ORIGIN_KEY = 'technoriti_post_auth_origin';
export const PASSWORD_RECOVERY_ORIGIN_KEY = 'technoriti_recovery_origin';
const ALLOWED_REDIRECT_PATHS = new Set(['/', '/dashboard', '/register', '/admin', '/admin-login', '/staff', '/staff/list']);

export function sanitizeInternalRedirect(raw, fallback = '/dashboard') {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return fallback;
  }
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if (code <= 31 || code === 127) return fallback;
  }
  const basePath = trimmed.split('?')[0].split('#')[0];
  if (ALLOWED_REDIRECT_PATHS.has(basePath) || basePath === '/verify' || /^\/verify\/TR27-[0-9A-F]{10}$/i.test(basePath)) {
    return trimmed;
  }
  return fallback;
}

const AuthContext = createContext({
  configured: false,
  loading: true,
  session: null,
  user: null,
  profile: null,
  profileLoadError: false,
  mfaLoadError: false,
  authError: null,
  isPasswordRecovery: false,
  hasPassword: null,
  pendingOtpPasswordSetup: false,
  aal: { currentLevel: null, nextLevel: null },
  mfaFactors: [],
  needsMfaChallenge: false,
  registrationOpen: undefined,
  signupOpen: undefined,
  signinOpen: undefined,
  prizesVisible: false,
  registrationStatusLoading: false,
  registrationStatusError: null,
  clearAuthError: () => {},
  clearPasswordRecovery: () => {},
  beginOtpPasswordSetup: () => {},
  completeOtpPasswordSetup: () => {},
  refreshPasswordStatus: async () => null,
  refreshProfile: async () => null,
  refreshRegistrationStatus: async () => null,
  refreshMfaStatus: async () => ({ currentLevel: null, nextLevel: null, factors: [], mfaError: false }),
  signOut: async () => ({ error: null }),
});

function sanitizeAuthCallbackUrl() {
  if (typeof window === 'undefined' || typeof window.history?.replaceState !== 'function') return;
  const search = new URLSearchParams(window.location.search);
  let changed = false;
  for (const key of ['code', 'error', 'error_code', 'error_description', 'type', 'token_hash']) {
    if (search.has(key)) {
      search.delete(key);
      changed = true;
    }
  }
  let nextHash = window.location.hash;
  if (/^#\/?(?:error|error_code|error_description|access_token)=/i.test(nextHash)) {
    nextHash = '';
    changed = true;
  }
  if (changed) {
    const qs = search.toString();
    const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${nextHash}`;
    window.history.replaceState({}, document.title, nextUrl);
  }
}

export function AuthProvider({ children }) {
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;

  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [authError, setAuthError] = useState(null);
  const [profileLoadError, setProfileLoadError] = useState(false);
  const [mfaLoadError, setMfaLoadError] = useState(false);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const [hasPassword, setHasPassword] = useState(null);
  const [pendingOtpPasswordSetup, setPendingOtpPasswordSetup] = useState(false);
  const [aal, setAal] = useState({ currentLevel: null, nextLevel: null });
  const [mfaFactors, setMfaFactors] = useState([]);
  const [registrationOpen, setRegistrationOpen] = useState(() => (isSupabaseConfigured ? false : isRegistrationOpen()));
  const [signupOpen, setSignupOpen] = useState(() => (isSupabaseConfigured ? false : isRegistrationOpen()));
  const [signinOpen, setSigninOpen] = useState(true);
  const [prizesVisible, setPrizesVisible] = useState(() => isPrizesVisible());
  const [registrationClosesAt, setRegistrationClosesAt] = useState(null);
  const [registrationStatusLoading, setRegistrationStatusLoading] = useState(isSupabaseConfigured);
  const [registrationStatusError, setRegistrationStatusError] = useState(null);

  const profileReqRef = useRef(0);
  const mfaReqRef = useRef(0);
  const passwordReqRef = useRef(0);
  const regStatusReqRef = useRef(0);
  const authEventSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const urlCallbackRef = useRef(null);
  const hadActiveSessionRef = useRef(false);
  const explicitSignOutRef = useRef(false);

  const fetchMfaState = useCallback(async () => {
    if (!supabase?.auth?.mfa) {
      return { currentLevel: null, nextLevel: null, factors: [], mfaError: false };
    }
    try {
      const [aalRes, factorsRes] = await Promise.all([
        typeof supabase.auth.mfa.getAuthenticatorAssuranceLevel === 'function'
          ? supabase.auth.mfa.getAuthenticatorAssuranceLevel()
          : Promise.resolve({ data: null, error: null }),
        typeof supabase.auth.mfa.listFactors === 'function'
          ? supabase.auth.mfa.listFactors()
          : Promise.resolve({ data: null, error: null }),
      ]);
      if (aalRes?.error || factorsRes?.error) {
        console.error('[AuthContext] MFA lookup failed:', aalRes?.error?.message || factorsRes?.error?.message || 'unknown error');
        return { currentLevel: null, nextLevel: null, factors: [], mfaError: true };
      }
      const nextAal = {
        currentLevel: aalRes?.data?.currentLevel ?? null,
        nextLevel: aalRes?.data?.nextLevel ?? null,
      };
      const verifiedTotp = (factorsRes?.data?.totp || []).filter((f) => f.status === 'verified');
      return { ...nextAal, factors: verifiedTotp, mfaError: false };
    } catch (err) {
      console.error('[AuthContext] MFA lookup threw:', err?.message || err);
      return { currentLevel: null, nextLevel: null, factors: [], mfaError: true };
    }
  }, []);

  const loadMfaStatus = useCallback(async () => {
    const reqId = ++mfaReqRef.current;
    const resolved = await fetchMfaState();
    if (!mountedRef.current || mfaReqRef.current !== reqId) {
      return resolved;
    }
    setAal({ currentLevel: resolved.currentLevel, nextLevel: resolved.nextLevel });
    setMfaFactors(resolved.factors);
    setMfaLoadError(Boolean(resolved.mfaError));
    return resolved;
  }, [fetchMfaState]);

  const fetchProfileRecord = useCallback(async (userId, reqId) => {
    if (!supabase || !userId) {
      return { stale: false, profile: null, profileLoadError: false };
    }

    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, email, full_name, roll_number, phone, college, branch, year_of_study, tshirt_size, role, is_active, has_paid_first_pass, first_pass_verified_at, created_at')
        .eq('id', userId)
        .maybeSingle();

      if (!mountedRef.current || profileReqRef.current !== reqId) {
        return { stale: true, profile: null, profileLoadError: false };
      }

      if (error || !data) {
        if (error) {
          console.error('[AuthContext] Profile lookup failed:', error.message || error.code || 'unknown error');
        }
        return { stale: false, profile: null, profileLoadError: true };
      }
      return { stale: false, profile: data, profileLoadError: false };
    } catch (err) {
      console.error('[AuthContext] Profile lookup threw:', err?.message || err);
      if (!mountedRef.current || profileReqRef.current !== reqId) {
        return { stale: true, profile: null, profileLoadError: false };
      }
      return { stale: false, profile: null, profileLoadError: true };
    }
  }, []);

  const loadProfile = useCallback(async (userId) => {
    const reqId = ++profileReqRef.current;
    const res = await fetchProfileRecord(userId, reqId);
    if (res.stale || !mountedRef.current) return null;
    setProfile(res.profile);
    setProfileLoadError(res.profileLoadError);
    return res.profile;
  }, [fetchProfileRecord]);

  const refreshRegistrationStatus = useCallback(async () => {
    const reqId = ++regStatusReqRef.current;
    if (mountedRef.current) {
      setRegistrationStatusLoading(true);
    }
    try {
      const res = await fetchPublicRegistrationStatus();
      if (!mountedRef.current || regStatusReqRef.current !== reqId) {
        return null;
      }
      const statusFailed =
        Boolean(res?.error) ||
        (isSupabaseConfigured && (!res || res.fromServer === false));
      if (statusFailed) {
        setRegistrationOpen(false);
        setSignupOpen(false);
        setRegistrationClosesAt(null);
        const msg =
          typeof res?.error === 'string'
            ? res.error
            : res?.error?.message || 'Unable to confirm registration status right now.';
        setRegistrationStatusError(msg);
        return res;
      }
      setRegistrationStatusError(null);
      if (typeof res?.registrationOpen === 'boolean') {
        setRegistrationOpen(res.registrationOpen);
      }
      if (typeof res?.signupOpen === 'boolean') {
        setSignupOpen(res.signupOpen);
      }
      if (typeof res?.signinOpen === 'boolean') {
        setSigninOpen(res.signinOpen);
      }
      if (typeof res?.prizesVisible === 'boolean') {
        setPrizesVisible(res.prizesVisible);
      }
      if (res && 'registrationClosesAt' in res) {
        setRegistrationClosesAt(res.registrationClosesAt ?? null);
      }
      return res;
    } catch (err) {
      if (mountedRef.current && regStatusReqRef.current === reqId) {
        setRegistrationOpen(false);
        setSignupOpen(false);
        setRegistrationClosesAt(null);
        setRegistrationStatusError(
          err?.message || 'Unable to confirm registration status right now.',
        );
      }
      return null;
    } finally {
      if (mountedRef.current && regStatusReqRef.current === reqId) {
        setRegistrationStatusLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!registrationClosesAt || !registrationOpen) return undefined;
    const closesMs = Date.parse(registrationClosesAt);
    if (Number.isNaN(closesMs)) {
      setRegistrationOpen(false);
      return undefined;
    }
    const delayMs = closesMs - Date.now();
    if (delayMs <= 0) {
      setRegistrationOpen(false);
      return undefined;
    }
    // Cap single setTimeout delay to 24h; if further out, re-sync on next refresh
    const boundedDelay = Math.min(delayMs, 24 * 60 * 60 * 1000);
    const id = window.setTimeout(() => {
      if (mountedRef.current && Date.now() >= closesMs) {
        setRegistrationOpen(false);
      } else if (mountedRef.current) {
        refreshRegistrationStatus();
      }
    }, boundedDelay);
    return () => window.clearTimeout(id);
  }, [registrationClosesAt, registrationOpen, refreshRegistrationStatus]);

  useEffect(() => {
    mountedRef.current = true;
    let active = true;

    if (!isSupabaseConfigured || !supabase) {
      const envOpen = isRegistrationOpen();
      setRegistrationOpen(envOpen);
      setSignupOpen(envOpen);
      setSigninOpen(true);
      setPrizesVisible(isPrizesVisible());
      setRegistrationStatusLoading(false);
      setLoading(false);
      return () => {
        active = false;
        mountedRef.current = false;
      };
    }

    refreshRegistrationStatus();

    if (!urlCallbackRef.current) {
      const urlSearch = new URLSearchParams(window.location.search);
      const rawHash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : '';
      const hashParams = /^\/?(?:error|error_code|error_description)=/i.test(rawHash)
        ? new URLSearchParams(rawHash.replace(/^\//, ''))
        : new URLSearchParams();
      const parsedError = urlSearch.get('error_description') || urlSearch.get('error') || hashParams.get('error_description') || hashParams.get('error');
      let errOrigin = null;
      if (parsedError) {
        try {
          errOrigin = sessionStorage.getItem(POST_AUTH_ORIGIN_KEY);
          sessionStorage.removeItem(POST_AUTH_ORIGIN_KEY);
          sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
        } catch (_) {}
      }
      urlCallbackRef.current = {
        hadOAuthCode: urlSearch.has('code'),
        urlError: parsedError,
        urlErrorCode: urlSearch.get('error_code') || urlSearch.get('error') || hashParams.get('error_code') || hashParams.get('error'),
        errOrigin,
        urlErrorNavigated: false,
        isRecoveryLink: urlSearch.get('type') === 'recovery' || window.location.hash.includes('type=recovery'),
      };
    }

    const { urlError, urlErrorCode, errOrigin, isRecoveryLink } = urlCallbackRef.current;

    if (urlError) {
      const errText = `${urlErrorCode || ''} ${urlError}`.toLowerCase();
      const friendlyErr = errText.includes('access_denied') || errText.includes('cancel')
        ? 'Sign-in was cancelled. Please try again.'
        : 'Authentication could not be completed. Please try signing in again.';
      setAuthError(friendlyErr);
      if (!urlCallbackRef.current.urlErrorNavigated) {
        urlCallbackRef.current.urlErrorNavigated = true;
        const target = errOrigin === '/admin-login'
          ? '/admin-login'
          : errOrigin === '/signup'
            ? '/signup'
            : '/signin';
        navigateRef.current(target, { replace: true });
      }
    }
    if (isRecoveryLink && !urlError) {
      setIsPasswordRecovery(true);
    }

    let initialResolved = false;
    let listenerStarted = false;

    const { data: sub } = supabase.auth.onAuthStateChange(async (event, nextSession) => {
      if (!active || !mountedRef.current) return;
      listenerStarted = true;
      const eventSeq = ++authEventSeqRef.current;

      if (event === 'SIGNED_OUT') {
        profileReqRef.current += 1;
        mfaReqRef.current += 1;
        let hasExpiredNotice = false;
        try {
          if (sessionStorage.getItem(SESSION_EXPIRED_NOTICE_KEY) === '1') {
            hasExpiredNotice = true;
            sessionStorage.removeItem(SESSION_EXPIRED_NOTICE_KEY);
          }
        } catch (_) {}
        const unexpectedExpiry = !explicitSignOutRef.current && (hasExpiredNotice || hadActiveSessionRef.current);
        hadActiveSessionRef.current = false;
        explicitSignOutRef.current = false;
        setSession(null);
        setProfile(null);
        setProfileLoadError(false);
        setMfaLoadError(false);
        if (unexpectedExpiry) {
          setAuthError('Your session has expired. Please sign in again.');
        }
        setAal({ currentLevel: null, nextLevel: null });
        setMfaFactors([]);
        setIsPasswordRecovery(false);
        setHasPassword(null);
        setPendingOtpPasswordSetup(false);
        passwordReqRef.current += 1;
        initialResolved = true;
        setLoading(false);
        return;
      }

      const isRecoveryEvent = event === 'PASSWORD_RECOVERY';
      if (isRecoveryEvent) {
        if (urlCallbackRef.current) {
          urlCallbackRef.current.hadOAuthCode = false;
        }
        setIsPasswordRecovery(true);
        let recoveryTarget = '/signin';
        try {
          const storedRecoveryOrigin = sessionStorage.getItem(PASSWORD_RECOVERY_ORIGIN_KEY);
          sessionStorage.removeItem(PASSWORD_RECOVERY_ORIGIN_KEY);
          if (
            storedRecoveryOrigin === '/admin-login' ||
            window.location.pathname === '/admin-login' ||
            window.location.hash.includes('/admin-login')
          ) {
            recoveryTarget = '/admin-login';
          }
        } catch (_) {}
        navigateRef.current(recoveryTarget, { replace: true });
      }
      let mfaState = { currentLevel: null, nextLevel: null, factors: [], mfaError: false };
      let resolvedProfile = null;
      let shouldResolveLoading = false;

      try {
        if (nextSession?.user?.id) {
          const reqId = ++profileReqRef.current;
          const mfaId = ++mfaReqRef.current;
          const pwId = ++passwordReqRef.current;
          const [profRes, resolvedMfa, pwRes] = await Promise.all([
            fetchProfileRecord(nextSession.user.id, reqId),
            fetchMfaState(),
            fetchMyAuthPasswordStatus(supabase),
          ]);
          if (!active || !mountedRef.current || profRes.stale || mfaReqRef.current !== mfaId || authEventSeqRef.current !== eventSeq) {
            return;
          }
          mfaState = resolvedMfa;
          resolvedProfile = profRes.profile;
          hadActiveSessionRef.current = true;
          explicitSignOutRef.current = false;
          setSession(nextSession);
          setProfile(profRes.profile);
          setProfileLoadError(profRes.profileLoadError);
          setMfaLoadError(Boolean(resolvedMfa.mfaError));
          setAal({ currentLevel: resolvedMfa.currentLevel, nextLevel: resolvedMfa.nextLevel });
          setMfaFactors(resolvedMfa.factors);
          if (passwordReqRef.current === pwId) {
            setHasPassword(pwRes.hasPassword);
          }
          shouldResolveLoading = true;
        } else {
          profileReqRef.current += 1;
          mfaReqRef.current += 1;
          passwordReqRef.current += 1;
          setSession(null);
          setProfile(null);
          setProfileLoadError(false);
          setMfaLoadError(false);
          setAal({ currentLevel: null, nextLevel: null });
          setMfaFactors([]);
          setHasPassword(null);
          setPendingOtpPasswordSetup(false);
          shouldResolveLoading = true;
        }
      } catch (err) {
        console.error('[AuthContext] Auth state change error:', err?.message || err);
        if (!active || !mountedRef.current || authEventSeqRef.current !== eventSeq) return;
        setProfile(null);
        setProfileLoadError(true);
        setMfaLoadError(true);
        shouldResolveLoading = true;
      } finally {
        if (shouldResolveLoading && active && mountedRef.current && !initialResolved) {
          initialResolved = true;
          setLoading(false);
        }
      }

      const pendingOAuthCode = Boolean(urlCallbackRef.current?.hadOAuthCode);
      if ((event === 'SIGNED_IN' || (event === 'INITIAL_SESSION' && nextSession)) && pendingOAuthCode && !isRecoveryLink && !isRecoveryEvent) {
        urlCallbackRef.current.hadOAuthCode = false;
        let storedTarget = null;
        let storedOrigin = null;
        try {
          storedTarget = sessionStorage.getItem(POST_AUTH_REDIRECT_KEY);
          storedOrigin = sessionStorage.getItem(POST_AUTH_ORIGIN_KEY);
          sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
          sessionStorage.removeItem(POST_AUTH_ORIGIN_KEY);
        } catch (_) {}

        if (mfaState.mfaError || (mfaState.nextLevel === 'aal2' && mfaState.currentLevel !== 'aal2')) {
          const isAdminOrigin = storedOrigin === '/admin-login' || storedTarget === '/admin' || storedTarget === '/admin-login';
          if (isAdminOrigin) {
            const safeRedirect = sanitizeInternalRedirect(storedTarget, '/admin');
            const loginTarget =
              safeRedirect && safeRedirect !== '/admin' && safeRedirect !== '/admin-login'
                ? `/admin-login?redirect=${encodeURIComponent(safeRedirect)}`
                : '/admin-login';
            navigateRef.current(loginTarget, { replace: true });
          } else {
            navigateRef.current('/signin', { replace: true });
          }
          return;
        }
        if (storedOrigin === '/admin-login') {
          const resolvedRole = String(resolvedProfile?.role || '').toLowerCase();
          const isActiveStaffUser = Boolean(
            resolvedProfile &&
              resolvedProfile.is_active === true &&
              ALL_STAFF_ROLES.has(resolvedRole),
          );
          if (!isActiveStaffUser) {
            navigateRef.current('/admin-login', { replace: true });
            return;
          }
          const safeTarget = sanitizeInternalRedirect(storedTarget, '/admin');
          navigateRef.current(resolveStaffPostLoginTarget(resolvedRole, safeTarget), { replace: true });
          return;
        }
        if (storedTarget) {
          navigateRef.current(sanitizeInternalRedirect(storedTarget), { replace: true });
        }
      }
    });

    const handleFailedPkceOrSessionError = (isPkceFailure) => {
      if (isPkceFailure && !urlError && !urlCallbackRef.current?.urlErrorNavigated) {
        urlCallbackRef.current.urlErrorNavigated = true;
        urlCallbackRef.current.hadOAuthCode = false;
        let failedOrigin = null;
        try {
          failedOrigin = sessionStorage.getItem(POST_AUTH_ORIGIN_KEY);
          sessionStorage.removeItem(POST_AUTH_ORIGIN_KEY);
          sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
        } catch (_) {}
        setAuthError('Authentication could not be completed. Please try signing in again.');
        const target = failedOrigin === '/admin-login'
          ? '/admin-login'
          : failedOrigin === '/signup'
            ? '/signup'
            : '/signin';
        navigateRef.current(target, { replace: true });
        return;
      }
      if (!urlError) {
        setAuthError('Unable to restore your session. Please sign in again.');
      }
    };

    // Fallback initialization if listener doesn't fire synchronously; never overrides an active listener event
    supabase.auth
      .getSession()
      .then(async ({ data, error }) => {
        if (!active || !mountedRef.current) return;
        const activeSession = data?.session ?? null;
        const pendingPkce = Boolean(urlCallbackRef.current?.hadOAuthCode);
        if (!activeSession && (pendingPkce || error)) {
          if (error) console.error('[AuthContext] getSession error:', error.message || error);
          handleFailedPkceOrSessionError(pendingPkce);
        }
        if (listenerStarted || initialResolved) return;
        if (activeSession?.user?.id) {
          const reqId = ++profileReqRef.current;
          const mfaId = ++mfaReqRef.current;
          const pwId = ++passwordReqRef.current;
          const [profRes, resolvedMfa, pwRes] = await Promise.all([
            fetchProfileRecord(activeSession.user.id, reqId),
            fetchMfaState(),
            fetchMyAuthPasswordStatus(supabase),
          ]);
          if (!active || !mountedRef.current || listenerStarted || initialResolved || profRes.stale || mfaReqRef.current !== mfaId) {
            return;
          }
          hadActiveSessionRef.current = true;
          explicitSignOutRef.current = false;
          setSession(activeSession);
          setProfile(profRes.profile);
          setProfileLoadError(profRes.profileLoadError);
          setMfaLoadError(Boolean(resolvedMfa.mfaError));
          setAal({ currentLevel: resolvedMfa.currentLevel, nextLevel: resolvedMfa.nextLevel });
          setMfaFactors(resolvedMfa.factors);
          if (passwordReqRef.current === pwId) {
            setHasPassword(pwRes.hasPassword);
          }
        } else {
          setSession(null);
          setMfaLoadError(false);
          setHasPassword(null);
        }
        if (active && mountedRef.current && !initialResolved) {
          initialResolved = true;
          setLoading(false);
        }
      })
      .catch((err) => {
        console.error('[AuthContext] getSession rejected:', err?.message || err);
        if (!active || !mountedRef.current) return;
        handleFailedPkceOrSessionError(Boolean(urlCallbackRef.current?.hadOAuthCode));
        if (!initialResolved) {
          initialResolved = true;
          setLoading(false);
        }
      })
      .finally(() => {
        // Strip callback params only after initializePromise/getSession settles so PKCE code exchange is never raced.
        if (active && mountedRef.current) {
          sanitizeAuthCallbackUrl();
        }
      });

    return () => {
      active = false;
      mountedRef.current = false;
      sub?.subscription?.unsubscribe();
    };
  }, [fetchProfileRecord, fetchMfaState, refreshRegistrationStatus]);

  const clearAuthError = useCallback(() => setAuthError(null), []);
  const clearPasswordRecovery = useCallback(() => setIsPasswordRecovery(false), []);
  const beginOtpPasswordSetup = useCallback(() => setPendingOtpPasswordSetup(true), []);
  const completeOtpPasswordSetup = useCallback(() => setPendingOtpPasswordSetup(false), []);

  const refreshPasswordStatus = useCallback(async () => {
    const reqId = ++passwordReqRef.current;
    const res = await fetchMyAuthPasswordStatus(supabase);
    if (!mountedRef.current || passwordReqRef.current !== reqId) {
      return res.hasPassword;
    }
    setHasPassword(res.hasPassword);
    return res.hasPassword;
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!session?.user?.id) return null;
    return await loadProfile(session.user.id);
  }, [session?.user?.id, loadProfile]);

  const signOut = useCallback(async () => {
    profileReqRef.current += 1;
    mfaReqRef.current += 1;
    passwordReqRef.current += 1;
    explicitSignOutRef.current = true;
    hadActiveSessionRef.current = false;
    try {
      sessionStorage.removeItem(SESSION_EXPIRED_NOTICE_KEY);
    } catch (_) {}
    let signOutErr = null;
    try {
      if (supabase) {
        const res = await supabase.auth.signOut();
        if (res?.error) {
          signOutErr = res.error;
          const localRes = await supabase.auth.signOut({ scope: 'local' }).catch((e) => ({ error: e }));
          if (localRes?.error) {
            console.error('[AuthContext] Local signOut fallback failed:', localRes.error?.message || localRes.error);
          }
        }
      }
    } catch (err) {
      signOutErr = err;
      if (supabase?.auth?.signOut) {
        const localRes = await supabase.auth.signOut({ scope: 'local' }).catch((e) => ({ error: e }));
        if (localRes?.error) {
          console.error('[AuthContext] Local signOut fallback failed:', localRes.error?.message || localRes.error);
        }
      }
    } finally {
      if (mountedRef.current) {
        setSession(null);
        setProfile(null);
        setProfileLoadError(false);
        setMfaLoadError(false);
        setAuthError(null);
        setAal({ currentLevel: null, nextLevel: null });
        setMfaFactors([]);
        setIsPasswordRecovery(false);
        setHasPassword(null);
        setPendingOtpPasswordSetup(false);
      }
    }
    return { error: signOutErr };
  }, []);

  const needsMfaChallenge = Boolean(
    session &&
    aal.nextLevel === 'aal2' &&
    aal.currentLevel !== 'aal2',
  );

  const contextValue = useMemo(
    () => ({
      configured: isSupabaseConfigured,
      loading,
      session,
      user: session?.user ?? null,
      profile,
      profileLoadError,
      mfaLoadError,
      authError,
      isPasswordRecovery,
      hasPassword,
      pendingOtpPasswordSetup,
      aal,
      mfaFactors,
      needsMfaChallenge,
      registrationOpen,
      signupOpen,
      signinOpen,
      prizesVisible,
      registrationClosesAt,
      registrationStatusLoading,
      registrationStatusError,
      clearAuthError,
      clearPasswordRecovery,
      beginOtpPasswordSetup,
      completeOtpPasswordSetup,
      refreshPasswordStatus,
      refreshProfile,
      refreshRegistrationStatus,
      refreshMfaStatus: loadMfaStatus,
      signOut,
    }),
    [loading, session, profile, profileLoadError, mfaLoadError, authError, isPasswordRecovery, hasPassword, pendingOtpPasswordSetup, aal, mfaFactors, needsMfaChallenge, registrationOpen, signupOpen, signinOpen, prizesVisible, registrationClosesAt, registrationStatusLoading, registrationStatusError, clearAuthError, clearPasswordRecovery, beginOtpPasswordSetup, completeOtpPasswordSetup, refreshPasswordStatus, refreshProfile, refreshRegistrationStatus, loadMfaStatus, signOut],
  );

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
