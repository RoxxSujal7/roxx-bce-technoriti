import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTheme } from '../../context/ThemeContext';

const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

declare global {
  interface Window {
    turnstile?: {
      render: (container: HTMLElement, options: Record<string, unknown>) => string | number;
      reset: (widgetId: string | number) => void;
      remove: (widgetId: string | number) => void;
    };
  }
}

let scriptPromise: Promise<Window['turnstile'] | null> | null = null;

function loadTurnstileScript(): Promise<Window['turnstile'] | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.turnstile && typeof window.turnstile.render === 'function') {
    return Promise.resolve(window.turnstile);
  }
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve) => {
    const existing = document.querySelector('script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]');
    if (existing) {
      if (window.turnstile && typeof window.turnstile.render === 'function') {
        resolve(window.turnstile);
        return;
      }
      existing.addEventListener('load', () => resolve(window.turnstile || null), { once: true });
      existing.addEventListener(
        'error',
        () => {
          scriptPromise = null;
          resolve(null);
        },
        { once: true },
      );
      return;
    }
    const script = document.createElement('script');
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(window.turnstile || null);
    script.onerror = () => {
      scriptPromise = null;
      resolve(null);
    };
    document.head.appendChild(script);
  });

  return scriptPromise;
}

export function getTurnstileSiteKey(): string {
  return String(process.env.REACT_APP_TURNSTILE_SITE_KEY || '').trim();
}

export interface TurnstileWidgetProps {
  onToken?: (token: string) => void;
  onExpire?: () => void;
  onError?: () => void;
  resetKey?: number;
  action?: string;
  className?: string;
}

export default function TurnstileWidget({
  onToken,
  onExpire,
  onError,
  resetKey = 0,
  action = 'auth',
  className = '',
}: TurnstileWidgetProps) {
  const siteKey = getTurnstileSiteKey();
  const { isLight } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | number | null>(null);
  const callbacksRef = useRef({ onToken, onExpire, onError });
  const [widgetState, setWidgetState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    callbacksRef.current = { onToken, onExpire, onError };
  }, [onToken, onExpire, onError]);

  const handleRetry = useCallback(() => {
    scriptPromise = null;
    setWidgetState('loading');
    callbacksRef.current.onToken?.('');
    setRetryCount((c) => c + 1);
  }, []);

  useEffect(() => {
    if (!siteKey) return undefined;
    let active = true;
    setWidgetState('loading');

    loadTurnstileScript().then((turnstile) => {
      if (!active || !containerRef.current) return;
      if (!turnstile || typeof turnstile.render !== 'function') {
        setWidgetState('error');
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
          appearance: 'always',
          size: 'flexible',
          action,
          callback: (token: string) => {
            setWidgetState('ready');
            callbacksRef.current.onToken?.(token);
          },
          'expired-callback': () => {
            callbacksRef.current.onToken?.('');
            callbacksRef.current.onExpire?.();
          },
          'error-callback': () => {
            setWidgetState('error');
            callbacksRef.current.onToken?.('');
            callbacksRef.current.onError?.();
          },
        });
        setWidgetState('ready');
      } catch {
        setWidgetState('error');
        callbacksRef.current.onToken?.('');
        callbacksRef.current.onError?.();
      }
    });

    return () => {
      active = false;
      if (widgetIdRef.current !== null && window.turnstile && typeof window.turnstile.remove === 'function') {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch (_) {}
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, isLight, action, retryCount]);

  useEffect(() => {
    if (!siteKey || resetKey === 0) return;
    if (widgetIdRef.current !== null && window.turnstile && typeof window.turnstile.reset === 'function') {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch (_) {}
    }
  }, [siteKey, resetKey]);

  if (!siteKey) return null;

  return (
    <div className={className} data-testid="turnstile-widget">
      <div className="w-full flex flex-col items-center gap-1.5">
        <div ref={containerRef} className="w-full flex justify-center min-h-[65px]" />
        {widgetState === 'loading' && (
          <p className={isLight ? 'm-0 text-[11px] text-[#14111a]/65' : 'm-0 text-[11px] text-white/65'}>
            Loading security check...
          </p>
        )}
        {widgetState === 'error' && (
          <div
            className={
              isLight
                ? 'flex items-center justify-between gap-2 w-full rounded-lg border border-amber-500/40 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-900'
                : 'flex items-center justify-between gap-2 w-full rounded-lg border border-amber-400/40 bg-amber-950/40 px-3 py-1.5 text-[11px] text-amber-100'
            }
          >
            <span>Security check unavailable. Check blockers or domain settings.</span>
            <button
              type="button"
              onClick={handleRetry}
              className="shrink-0 underline font-medium bg-transparent border-0 p-0 text-current cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
