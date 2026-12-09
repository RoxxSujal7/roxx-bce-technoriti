import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

export const SITE_THEME_STORAGE_KEY = 'technoriti_site_theme';
export const SITE_LIGHT_CLASS = 'site-theme-light';
export const SITE_TRANSITION_CLASS = 'site-theme-transitioning';
const THEME_TRANSITION_MS = 220;

const DEFAULT_THEME_CONTEXT = {
  theme: 'dark',
  isLight: false,
  setTheme: () => {},
  toggleTheme: () => {},
};

const ThemeContext = createContext(DEFAULT_THEME_CONTEXT);

function readStoredTheme() {
  if (typeof window === 'undefined') return 'dark';
  try {
    return window.localStorage.getItem(SITE_THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

function prefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function syncDocumentTheme(nextTheme) {
  const nextIsLight = nextTheme === 'light';
  try {
    window.localStorage.setItem(SITE_THEME_STORAGE_KEY, nextTheme);
  } catch {
    // Ignore storage quota or privacy-mode failures
  }
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.classList.toggle(SITE_LIGHT_CLASS, nextIsLight);
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', nextIsLight ? '#faf8fc' : '#000000');
    }
  }
}

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(readStoredTheme);
  const isLight = theme === 'light';
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const hasMountedRef = useRef(false);
  const transitionTimerRef = useRef(null);
  const suppressCssTransitionRef = useRef(false);
  const activeViewTransitionRef = useRef(null);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      const root = document.documentElement;
      if (hasMountedRef.current && !suppressCssTransitionRef.current) {
        root.classList.add(SITE_TRANSITION_CLASS);
        if (transitionTimerRef.current) {
          window.clearTimeout(transitionTimerRef.current);
        }
        transitionTimerRef.current = window.setTimeout(() => {
          root.classList.remove(SITE_TRANSITION_CLASS);
          transitionTimerRef.current = null;
        }, THEME_TRANSITION_MS);
      } else {
        hasMountedRef.current = true;
      }
    }

    syncDocumentTheme(theme);
  }, [theme]);

  useEffect(() => {
    return () => {
      if (transitionTimerRef.current) {
        window.clearTimeout(transitionTimerRef.current);
      }
      if (typeof document !== 'undefined') {
        document.documentElement.classList.remove(SITE_TRANSITION_CLASS);
      }
    };
  }, []);

  const commitTheme = useCallback((nextTheme) => {
    const normalized = nextTheme === 'light' ? 'light' : 'dark';
    if (normalized === themeRef.current) return;

    const canUseViewTransition =
      typeof document !== 'undefined' &&
      typeof document.startViewTransition === 'function' &&
      !prefersReducedMotion();

    if (!canUseViewTransition) {
      setThemeState(normalized);
      return;
    }

    try {
      activeViewTransitionRef.current?.skipTransition?.();
    } catch {
      // Ignore skipped view transition errors
    }

    try {
      if (transitionTimerRef.current) {
        window.clearTimeout(transitionTimerRef.current);
        transitionTimerRef.current = null;
      }
      document.documentElement.classList.remove(SITE_TRANSITION_CLASS);
      suppressCssTransitionRef.current = true;
      const vt = document.startViewTransition(() => {
        flushSync(() => {
          setThemeState(normalized);
        });
        syncDocumentTheme(normalized);
      });
      activeViewTransitionRef.current = vt;
      Promise.resolve(vt?.finished)
        .catch(() => {})
        .finally(() => {
          if (activeViewTransitionRef.current === vt) {
            activeViewTransitionRef.current = null;
          }
          suppressCssTransitionRef.current = false;
        });
    } catch {
      suppressCssTransitionRef.current = false;
      setThemeState(normalized);
    }
  }, []);

  const setTheme = useCallback((next) => {
    commitTheme(next);
  }, [commitTheme]);

  const toggleTheme = useCallback(() => {
    commitTheme(themeRef.current === 'light' ? 'dark' : 'light');
  }, [commitTheme]);

  const value = useMemo(
    () => ({ theme, isLight, setTheme, toggleTheme }),
    [theme, isLight, setTheme, toggleTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext) || DEFAULT_THEME_CONTEXT;
}

export default ThemeContext;
