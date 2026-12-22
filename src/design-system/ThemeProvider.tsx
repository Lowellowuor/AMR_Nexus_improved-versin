import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type ThemeMode = 'dark' | 'light';
export type TableDensity = 'comfortable' | 'compact';

interface ThemeContextValue {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  density: TableDensity;
  setDensity: (density: TableDensity) => void;
  toggleDensity: () => void;
  reducedMotion: boolean;
  setReducedMotion: (reduced: boolean) => void;
}

const THEME_STORAGE_KEY = 'amr_nexus_theme';
const DENSITY_STORAGE_KEY = 'amr_nexus_density';
const REDUCED_MOTION_STORAGE_KEY = 'amr_nexus_reduced_motion';

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

function readInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Storage unavailable
  }
  return 'light';
}

function readInitialDensity(): TableDensity {
  try {
    const saved = localStorage.getItem(DENSITY_STORAGE_KEY);
    if (saved === 'compact' || saved === 'comfortable') return saved;
  } catch {
    // Storage unavailable
  }
  return 'comfortable';
}

function readInitialReducedMotion(): boolean {
  try {
    const saved = localStorage.getItem(REDUCED_MOTION_STORAGE_KEY);
    if (saved === 'true') return true;
    if (saved === 'false') return false;
  } catch {
    // Storage unavailable
  }
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  return false;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(readInitialTheme);
  const [density, setDensityState] = useState<TableDensity>(readInitialDensity);
  const [reducedMotion, setReducedMotionState] = useState<boolean>(readInitialReducedMotion);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.dataset.theme = theme;

    const themeColor = theme === 'dark' ? '#171412' : '#faf6f2';
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"][data-dynamic-theme="true"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      meta.setAttribute('data-dynamic-theme', 'true');
      document.head.appendChild(meta);
    }
    meta.content = themeColor;

    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.density = density;
    try {
      localStorage.setItem(DENSITY_STORAGE_KEY, density);
    } catch {
      // Ignore storage errors
    }
  }, [density]);

  useEffect(() => {
    document.documentElement.dataset.reducedMotion = String(reducedMotion);
    try {
      localStorage.setItem(REDUCED_MOTION_STORAGE_KEY, String(reducedMotion));
    } catch {
      // Ignore storage errors
    }
  }, [reducedMotion]);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const setDensity = useCallback((next: TableDensity) => {
    setDensityState(next);
  }, []);

  const toggleDensity = useCallback(() => {
    setDensityState((prev) => (prev === 'comfortable' ? 'compact' : 'comfortable'));
  }, []);

  const setReducedMotion = useCallback((next: boolean) => {
    setReducedMotionState(next);
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      setTheme,
      toggleTheme,
      density,
      setDensity,
      toggleDensity,
      reducedMotion,
      setReducedMotion,
    }),
    [theme, setTheme, toggleTheme, density, setDensity, toggleDensity, reducedMotion, setReducedMotion]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return ctx;
}
