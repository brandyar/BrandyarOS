import { useCallback, useState } from 'react';

export type ListViewMode = 'table' | 'compact' | 'cards';

const STORAGE_PREFIX = 'brandyar_list_view_mode_';

export function usePersistedViewMode(
  viewKey: string,
  defaultMode: ListViewMode = 'table',
): [ListViewMode, (mode: ListViewMode) => void] {
  const [mode, setModeState] = useState<ListViewMode>(() => {
    if (typeof window === 'undefined') return defaultMode;
    try {
      const saved = window.localStorage.getItem(`${STORAGE_PREFIX}${viewKey}`);
      if (saved === 'table' || saved === 'compact' || saved === 'cards') {
        return saved;
      }
    } catch {
      // Ignore storage access restrictions
    }
    return defaultMode;
  });

  const setMode = useCallback(
    (next: ListViewMode) => {
      setModeState(next);
      if (typeof window === 'undefined') return;
      try {
        window.localStorage.setItem(`${STORAGE_PREFIX}${viewKey}`, next);
      } catch {
        // Ignore storage write restrictions
      }
    },
    [viewKey],
  );

  return [mode, setMode];
}
