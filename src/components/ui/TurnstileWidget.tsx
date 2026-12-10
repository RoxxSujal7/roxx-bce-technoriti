import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTheme } from '../../context/ThemeContext';

const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const SCRIPT_LOAD_TIMEOUT_MS = 8000;
const SLOW_LOADING_HINT_MS = 1200;
const AUTO_RESET_MS = 6000;
const STALL_TIMEOUT_MS = 13000;
const PENDING_SUBMIT_TIMEOUT_MS = 6000;

export type TurnstileStatus =
  | 'loading'
  | 'verifying'
  | 'interactive'
  | 'verified'
  | 'expired'
  | 'stalled'
  | 'error';

declare global {
  interface Window {
    turnstile?: {
      ready?: (callback: () => void) => void;
      render: (container: HTMLElement, options: Record<string, unknown>) => string | number;
      reset: (widgetId: string | number) => void;
      remove: (widgetId: string | number) => void;
    };
  }
}

let scriptPromise: Promise<Window['turnstile'] | null> | null = null;

function waitTurnstileReady(turnstile: Window['turnstile'] | undefined): Promise<Window['turnstile'] | null> {
  if (!turnstile || typeof turnstile.render !== 'function') {
    return Promise.resolve(null);
  }
  if (typeof turnstile.ready !== 'function') {
    return Promise.resolve(turnstile);
  }
  return new Promise((resolve) => {
    let settled = false;
    const guard = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(turnstile);
      }
    }, 2000);
    try {
      turnstile.ready!(() => {
        if (!settled) {
          settled = true;
          window.clearTimeout(guard);
          resolve(turnstile);
        }
      });
    } catch {
      if (!settled) {
        settled = true;
        window.clearTimeout(guard);
        resolve(turnstile);
      }
    }
  });
}

function loadTurnstileScript(): Promise<Window['turnstile'] | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return Promise.resolve(null);
  if (window.turnstile && typeof window.turnstile.render === 'function') {
    return waitTurnstileReady(window.turnstile);
  }
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve) => {
    const existing = document.querySelector('script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]');
    if (existing) {
      if (existing.getAttribute('data-turnstile-status') === 'error') {
        existing.remove();
      } else if (window.turnstile && typeof window.turnstile.render === 'function') {
        void waitTurnstileReady(window.turnstile).then(resolve);
        return;
      } else {
        let done = false;
        const finish = (ok: boolean) => {
          if (done) return;
          done = true;
          window.clearTimeout(timeoutId);
          if (!ok) {
            existing.setAttribute('data-turnstile-status', 'error');
            existing.remove();
            scriptPromise = null;
            resolve(null);
            return;
          }
          void waitTurnstileReady(window.turnstile).then((ts) => {
            if (!ts) scriptPromise = null;
            resolve(ts);
          });
        };
        const timeoutId = window.setTimeout(() => finish(false), SCRIPT_LOAD_TIMEOUT_MS);
        existing.addEventListener('load', () => finish(true), { once: true });
        existing.addEventListener('error', () => finish(false), { once: true });
        return;
      }
    }

    const script = document.createElement('script');
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;

    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      window.clearTimeout(timeoutId);
      if (!ok) {
        script.setAttribute('data-turnstile-status', 'error');
        script.remove();
        scriptPromise = null;
        resolve(null);
        return;
      }
      script.setAttribute('data-turnstile-status', 'loaded');
      void waitTurnstileReady(window.turnstile).then((ts) => {
        if (!ts) scriptPromise = null;
        resolve(ts);
      });
    };

    const timeoutId = window.setTimeout(() => finish(false), SCRIPT_LOAD_TIMEOUT_MS);
    script.onload = () => finish(true);
    script.onerror = () => finish(false);
    document.head.appendChild(script);
  });

  return scriptPromise;
}

export function getTurnstileSiteKey(): string {
  return String(process.env.REACT_APP_TURNSTILE_SITE_KEY || '').trim();
}

export function preloadTurnstileScript(): void {
  if (!getTurnstileSiteKey()) return;
  void loadTurnstileScript();
}

export function useSmartTurnstile() {
  const [token, setToken] = useState('');
  const [resetKey, setResetKey] = useState(0);
  const [status, setStatus] = useState<TurnstileStatus>('loading');
  const [waitingForVerification, setWaitingForVerification] = useState(false);
  const pendingSubmitRef = useRef<{
    onReady: (resolvedToken: string) => void;
    onBlocked: (message: string) => void;
  } | null>(null);
  const waitTimerRef = useRef<number | null>(null);

  useEffect(() => {
    preloadTurnstileScript();
  }, []);

  const clearPending = useCallback(() => {
    if (waitTimerRef.current !== null) {
      window.clearTimeout(waitTimerRef.current);
      waitTimerRef.current = null;
    }
    pendingSubmitRef.current = null;
    setWaitingForVerification(false);
  }, []);

  useEffect(() => () => clearPending(), [clearPending]);

  useEffect(() => {
    if (token && pendingSubmitRef.current) {
      const pending = pendingSubmitRef.current;
      clearPending();
      pending.onReady(token);
    }
  }, [token, clearPending]);

  useEffect(() => {
    if (!pendingSubmitRef.current) return;
    if (status === 'interactive' || status === 'stalled' || status === 'error') {
      const pending = pendingSubmitRef.current;
      clearPending();
      pending.onBlocked(
        status === 'interactive'
          ? 'Please complete the security check below before continuing.'
          : 'Security check could not finish. Please retry the check below and try again.',
      );
    }
  }, [status, clearPending]);

  const reset = useCallback(() => {
    clearPending();
    setToken('');
    setStatus(typeof window !== 'undefined' && window.turnstile ? 'verifying' : 'loading');
    setResetKey((k) => k + 1);
  }, [clearPending]);

  const ensureVerifiedOrQueue = useCallback(
    (onReady: (resolvedToken: string) => void, onBlocked: (message: string) => void): boolean => {
      if (!getTurnstileSiteKey()) {
        onReady('');
        return true;
      }
      if (token) {
        onReady(token);
        return true;
      }
      if (status === 'verifying') {
        clearPending();
        pendingSubmitRef.current = { onReady, onBlocked };
        setWaitingForVerification(true);
        waitTimerRef.current = window.setTimeout(() => {
          const pending = pendingSubmitRef.current;
          clearPending();
          pending?.onBlocked('Security check is taking too long. Please refresh the check below and try again.');
        }, PENDING_SUBMIT_TIMEOUT_MS);
        return false;
      }
      onBlocked(
        status === 'stalled' || status === 'error'
          ? 'Security check could not finish. Please retry the check below and try again.'
          : 'Please complete the security check below before continuing.',
      );
      return false;
    },
    [token, status, clearPending],
  );

  return {
    token,
    setToken,
    resetKey,
    status,
    setStatus,
    waitingForVerification,
    ensureVerifiedOrQueue,
    reset,
  };
}

export interface TurnstileWidgetProps {
  onToken?: (token: string) => void;
  onExpire?: () => void;
  onError?: () => void;
  onStatusChange?: (status: TurnstileStatus) => void;
  resetKey?: number;
  action?: string;
  className?: string;
}

export default function TurnstileWidget({
  onToken,
  onExpire,
  onError,
  onStatusChange,
  resetKey = 0,
  action = 'auth',
  className = '',
}: TurnstileWidgetProps) {
  const siteKey = getTurnstileSiteKey();
  const { isLight } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | number | null>(null);
  const callbacksRef = useRef({ onToken, onExpire, onError, onStatusChange });
  const statusRef = useRef<TurnstileStatus>('loading');
  const needsInteractionRef = useRef(false);
  const autoRetriedRef = useRef(false);
  const slowLoadTimerRef = useRef<number | null>(null);
  const autoResetTimerRef = useRef<number | null>(null);
  const stallTimerRef = useRef<number | null>(null);
  const [status, setStatus] = useState<TurnstileStatus>('loading');
  const [showSlowLoading, setShowSlowLoading] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    callbacksRef.current = { onToken, onExpire, onError, onStatusChange };
  }, [onToken, onExpire, onError, onStatusChange]);

  const updateStatus = useCallback((next: TurnstileStatus) => {
    statusRef.current = next;
    setStatus(next);
    if (next !== 'loading') {
      setShowSlowLoading(false);
    }
    callbacksRef.current.onStatusChange?.(next);
  }, []);

  const clearVerifyTimers = useCallback(() => {
    if (autoResetTimerRef.current !== null) {
      window.clearTimeout(autoResetTimerRef.current);
      autoResetTimerRef.current = null;
    }
    if (stallTimerRef.current !== null) {
      window.clearTimeout(stallTimerRef.current);
      stallTimerRef.current = null;
    }
  }, []);

  const clearAllTimers = useCallback(() => {
    if (slowLoadTimerRef.current !== null) {
      window.clearTimeout(slowLoadTimerRef.current);
      slowLoadTimerRef.current = null;
    }
    clearVerifyTimers();
  }, [clearVerifyTimers]);

  const startVerifyTimers = useCallback(() => {
    clearVerifyTimers();
    autoResetTimerRef.current = window.setTimeout(() => {
      if (
        !needsInteractionRef.current &&
        !autoRetriedRef.current &&
        statusRef.current === 'verifying' &&
        widgetIdRef.current !== null &&
        window.turnstile &&
        typeof window.turnstile.reset === 'function'
      ) {
        autoRetriedRef.current = true;
        try {
          window.turnstile.reset(widgetIdRef.current);
        } catch (_) {}
      }
    }, AUTO_RESET_MS);
    stallTimerRef.current = window.setTimeout(() => {
      if (!needsInteractionRef.current && statusRef.current === 'verifying') {
        updateStatus('stalled');
      }
    }, STALL_TIMEOUT_MS);
  }, [clearVerifyTimers, updateStatus]);

  const handleRetry = useCallback(() => {
    clearAllTimers();
    needsInteractionRef.current = false;
    autoRetriedRef.current = false;
    if (widgetIdRef.current !== null && window.turnstile && typeof window.turnstile.remove === 'function') {
      try {
        window.turnstile.remove(widgetIdRef.current);
      } catch (_) {}
      widgetIdRef.current = null;
    }
    if (typeof document !== 'undefined' && (!window.turnstile || typeof window.turnstile.render !== 'function')) {
      const existing = document.querySelector('script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]');
      existing?.remove();
    }
    scriptPromise = null;
    updateStatus('loading');
    callbacksRef.current.onToken?.('');
    setRetryCount((c) => c + 1);
  }, [clearAllTimers, updateStatus]);

  useEffect(() => {
    if (!siteKey) return undefined;
    let active = true;
    needsInteractionRef.current = false;
    autoRetriedRef.current = false;
    clearAllTimers();
    setShowSlowLoading(false);
    updateStatus('loading');

    slowLoadTimerRef.current = window.setTimeout(() => {
      if (active && statusRef.current === 'loading') {
        setShowSlowLoading(true);
      }
    }, SLOW_LOADING_HINT_MS);

    loadTurnstileScript().then((turnstile) => {
      if (!active || !containerRef.current) return;
      if (slowLoadTimerRef.current !== null) {
        window.clearTimeout(slowLoadTimerRef.current);
        slowLoadTimerRef.current = null;
      }
      if (!turnstile || typeof turnstile.render !== 'function') {
        updateStatus('error');
        callbacksRef.current.onToken?.('');
        callbacksRef.current.onError?.();
        return;
      }
      if (widgetIdRef.current !== null && typeof turnstile.remove === 'function') {
        try {
          turnstile.remove(widgetIdRef.current);
        } catch (_) {}
        widgetIdRef.current = null;
      }
      try {
        widgetIdRef.current = turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme: isLight ? 'light' : 'dark',
          appearance: 'interaction-only',
          size: 'flexible',
          'refresh-expired': 'auto',
          'refresh-timeout': 'auto',
          action,
          callback: (token: string) => {
            if (!active) return;
            needsInteractionRef.current = false;
            autoRetriedRef.current = false;
            clearVerifyTimers();
            updateStatus('verified');
            callbacksRef.current.onToken?.(token);
          },
          'before-interactive-callback': () => {
            if (!active) return;
            needsInteractionRef.current = true;
            clearVerifyTimers();
            updateStatus('interactive');
          },
          'after-interactive-callback': () => {
            if (!active) return;
            needsInteractionRef.current = false;
            if (statusRef.current === 'interactive') {
              updateStatus('verifying');
              startVerifyTimers();
            }
          },
          'expired-callback': () => {
            if (!active) return;
            needsInteractionRef.current = false;
            callbacksRef.current.onToken?.('');
            callbacksRef.current.onExpire?.();
            updateStatus('expired');
          },
          'timeout-callback': () => {
            if (!active) return;
            needsInteractionRef.current = false;
            callbacksRef.current.onToken?.('');
            if (!autoRetriedRef.current && widgetIdRef.current !== null && typeof turnstile.reset === 'function') {
              autoRetriedRef.current = true;
              try {
                turnstile.reset(widgetIdRef.current);
                updateStatus('verifying');
                startVerifyTimers();
                return;
              } catch (_) {}
            }
            clearVerifyTimers();
            updateStatus('stalled');
          },
          'error-callback': () => {
            if (!active) return;
            needsInteractionRef.current = false;
            clearVerifyTimers();
            callbacksRef.current.onToken?.('');
            updateStatus('error');
            callbacksRef.current.onError?.();
          },
        });
        updateStatus('verifying');
        startVerifyTimers();
      } catch {
        clearVerifyTimers();
        updateStatus('error');
        callbacksRef.current.onToken?.('');
        callbacksRef.current.onError?.();
      }
    });

    return () => {
      active = false;
      clearAllTimers();
      if (widgetIdRef.current !== null && window.turnstile && typeof window.turnstile.remove === 'function') {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch (_) {}
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, isLight, action, retryCount, clearAllTimers, clearVerifyTimers, startVerifyTimers, updateStatus]);

  useEffect(() => {
    if (!siteKey || resetKey === 0) return;
    needsInteractionRef.current = false;
    autoRetriedRef.current = false;
    if (widgetIdRef.current !== null && window.turnstile && typeof window.turnstile.reset === 'function') {
      try {
        window.turnstile.reset(widgetIdRef.current);
        updateStatus('verifying');
        startVerifyTimers();
      } catch (_) {}
    }
  }, [siteKey, resetKey, startVerifyTimers, updateStatus]);

  if (!siteKey) return null;

  return (
    <div className={className} data-testid="turnstile-widget">
      <div className="w-full flex flex-col items-center gap-1.5">
        <div
          ref={containerRef}
          className={
            status === 'interactive'
              ? 'w-full flex justify-center min-h-[65px]'
              : 'w-full flex justify-center'
          }
        />
        {status === 'loading' && showSlowLoading && (
          <p className={isLight ? 'm-0 text-[11px] text-[#14111a]/65' : 'm-0 text-[11px] text-white/65'}>
            Loading security check...
          </p>
        )}
        {(status === 'stalled' || status === 'error') && (
          <div
            className={
              isLight
                ? 'flex items-center justify-between gap-2 w-full rounded-lg border border-amber-500/40 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-900'
                : 'flex items-center justify-between gap-2 w-full rounded-lg border border-amber-400/40 bg-amber-950/40 px-3 py-1.5 text-[11px] text-amber-100'
            }
          >
            <span>
              {status === 'stalled'
                ? 'Security check is taking longer than usual.'
                : 'Security check unavailable. Check blockers or domain settings.'}
            </span>
            <button
              type="button"
              onClick={handleRetry}
              className="shrink-0 underline font-medium bg-transparent border-0 p-0 text-current cursor-pointer"
            >
              {status === 'stalled' ? 'Refresh check' : 'Retry'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
