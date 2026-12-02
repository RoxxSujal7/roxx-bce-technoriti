import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export const SITE_THEME_STORAGE_KEY = 'technoriti_site_theme';
export const SITE_LIGHT_CLASS = 'site-theme-light';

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

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(readStoredTheme);
  const isLight = theme === 'light';

  useEffect(() => {
    try {
      window.localStorage.setItem(SITE_THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage quota or privacy-mode failures
    }

    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle(SITE_LIGHT_CLASS, isLight);
      const themeMeta = document.querySelector('meta[name="theme-color"]');
      if (themeMeta) {
        themeMeta.setAttribute('content', isLight ? '#faf8fc' : '#000000');
      }
    }
  }, [theme, isLight]);

  const setTheme = useCallback((next) => {
    setThemeState(next === 'light' ? 'light' : 'dark');
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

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
