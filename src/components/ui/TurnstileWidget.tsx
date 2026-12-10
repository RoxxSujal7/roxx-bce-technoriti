import React, { useEffect, useRef } from 'react';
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
      existing.addEventListener('load', () => resolve(window.turnstile || null), { once: true });
      existing.addEventListener('error', () => {
        scriptPromise = null;
        resolve(null);
      }, { once: true });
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

  useEffect(() => {
    callbacksRef.current = { onToken, onExpire, onError };
  }, [onToken, onExpire, onError]);

  useEffect(() => {
    if (!siteKey) return undefined;
    let active = true;

    loadTurnstileScript().then((turnstile) => {
      if (!active || !turnstile || !containerRef.current) return;
      if (widgetIdRef.current !== null && typeof turnstile.remove === 'function') {
        try {
          turnstile.remove(widgetIdRef.current);
        } catch (_) {}
        widgetIdRef.current = null;
      }
      widgetIdRef.current = turnstile.render(containerRef.current, {
        sitekey: siteKey,
        theme: isLight ? 'light' : 'dark',
        appearance: 'interaction-only',
        action,
        callback: (token: string) => callbacksRef.current.onToken?.(token),
        'expired-callback': () => {
          callbacksRef.current.onToken?.('');
          callbacksRef.current.onExpire?.();
        },
        'error-callback': () => {
          callbacksRef.current.onToken?.('');
          callbacksRef.current.onError?.();
        },
      });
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
  }, [siteKey, isLight, action]);

  useEffect(() => {
    if (!siteKey || resetKey === 0) return;
    if (widgetIdRef.current !== null && window.turnstile && typeof window.turnstile.reset === 'function') {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch (_) {}
    }
  }, [siteKey, resetKey]);

  if (!siteKey) return null;

  return <div ref={containerRef} className={className} data-testid="turnstile-widget" />;
}
