import { useEffect, useRef } from 'react';

const OAUTH_STUCK_TIMEOUT_MS = 10000;

function hasOAuthCallbackParams() {
  if (typeof window === 'undefined') return false;
  const search = window.location?.search || '';
  const hash = window.location?.hash || '';
  const combined = `${search}${hash}`;
  return /(?:^|[?&#])(code|access_token|refresh_token|error)=/i.test(combined);
}

/**
 * Prevents the Google OAuth button from getting stuck on "Redirecting to Google..."
 * if the user hits Browser Back (bfcache restore via pageshow/pagehide), switches
 * back to the tab, or aborts navigation before redirect completes.
 */
export function useOAuthLoadingGuard(
  oauthLoading,
  setOauthLoading,
  { storageKeys = [] } = {},
) {
  const wasHiddenRef = useRef(false);
  const storageKeysRef = useRef(storageKeys);
  storageKeysRef.current = storageKeys;

  useEffect(() => {
    if (!oauthLoading || typeof window === 'undefined') {
      wasHiddenRef.current = false;
      return undefined;
    }

    wasHiddenRef.current = typeof document !== 'undefined' && document.visibilityState === 'hidden';

    const resetLoading = () => {
      wasHiddenRef.current = false;
      setOauthLoading(false);
      if (!hasOAuthCallbackParams() && storageKeysRef.current.length > 0) {
        try {
          storageKeysRef.current.forEach((key) => {
            if (key) sessionStorage.removeItem(key);
          });
        } catch {
          // Ignore storage errors in restricted contexts.
        }
      }
    };

    const handleVisibilityChange = () => {
      if (typeof document === 'undefined') return;
      if (document.visibilityState === 'hidden') {
        wasHiddenRef.current = true;
      } else if (wasHiddenRef.current) {
        resetLoading();
      }
    };

    window.addEventListener('pagehide', resetLoading);
    window.addEventListener('pageshow', resetLoading);
    window.addEventListener('popstate', resetLoading);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    const fallbackTimer = window.setTimeout(resetLoading, OAUTH_STUCK_TIMEOUT_MS);

    return () => {
      window.clearTimeout(fallbackTimer);
      window.removeEventListener('pagehide', resetLoading);
      window.removeEventListener('pageshow', resetLoading);
      window.removeEventListener('popstate', resetLoading);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [oauthLoading, setOauthLoading]);
}
