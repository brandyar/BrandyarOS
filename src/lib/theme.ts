import { useEffect, useState } from 'react';

export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

const THEME_STORAGE_KEY = 'brandyar_theme';
const THEME_EVENT = 'brandyar-theme-change';

export function getStoredThemeMode(): ThemeMode {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  } catch {
    // ignore storage access issues
  }
  return 'light';
}

export function resolveTheme(mode: ThemeMode): ResolvedTheme {
  if (mode === 'dark') return 'dark';
  if (mode === 'light') return 'light';
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }
  return 'light';
}

export function applyThemeMode(mode: ThemeMode): ResolvedTheme {
  const resolved = resolveTheme(mode);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.classList.toggle('dark', resolved === 'dark');
    root.style.colorScheme = resolved;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        'content',
        resolved === 'dark' ? '#111113' : '#f5f5f7',
      );
    }
  }
  return resolved;
}

export function setThemeMode(mode: ThemeMode): ResolvedTheme {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // ignore storage access issues
  }
  const resolved = applyThemeMode(mode);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: mode }));
  }
  return resolved;
}

export function useTheme() {
  const [mode, setModeState] = useState<ThemeMode>(() => getStoredThemeMode());
  const [resolved, setResolved] = useState<ResolvedTheme>(() =>
    resolveTheme(getStoredThemeMode()),
  );

  useEffect(() => {
    setResolved(applyThemeMode(mode));

    const handleCustom = (e: Event) => {
      const next = (e as CustomEvent<ThemeMode>).detail;
      if (next === 'light' || next === 'dark' || next === 'system') {
        setModeState(next);
        setResolved(resolveTheme(next));
      }
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === THEME_STORAGE_KEY) {
        const next = getStoredThemeMode();
        setModeState(next);
        setResolved(applyThemeMode(next));
      }
    };

    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    const handleMedia = () => {
      if (getStoredThemeMode() === 'system') {
        setResolved(applyThemeMode('system'));
      }
    };

    window.addEventListener(THEME_EVENT, handleCustom);
    window.addEventListener('storage', handleStorage);
    media?.addEventListener?.('change', handleMedia);
    return () => {
      window.removeEventListener(THEME_EVENT, handleCustom);
      window.removeEventListener('storage', handleStorage);
      media?.removeEventListener?.('change', handleMedia);
    };
  }, [mode]);

  const setMode = (next: ThemeMode) => {
    setModeState(next);
    setResolved(setThemeMode(next));
  };

  const toggleLightDark = () => {
    setMode(resolved === 'dark' ? 'light' : 'dark');
  };

  return {
    mode,
    resolved,
    isDark: resolved === 'dark',
    setMode,
    toggleLightDark,
  };
}
