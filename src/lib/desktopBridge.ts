export type DesktopConnectionMode = 'offline' | 'online';

export interface TauriDesktopInfo {
  version: string;
  port: number;
  lanEnabled: boolean;
  maxSeats: number;
  autoCheckUpdates: boolean;
  connectionMode: DesktopConnectionMode;
  cloudServerUrl: string;
  dataDir: string;
}

export interface TauriDesktopConfig {
  port: number;
  lanEnabled: boolean;
  maxSeats: number;
  autoCheckUpdates: boolean;
  connectionMode: DesktopConnectionMode;
  cloudServerUrl: string;
}

export interface TauriUpdateCheckResult {
  available: boolean;
  currentVersion: string;
  version: string | null;
  notes: string | null;
  pubDate: string | null;
}

export interface TauriUpdateProgress {
  downloaded: number;
  total: number | null;
  percent: number;
}

interface TauriGlobal {
  core?: {
    invoke: <T = unknown>(
      cmd: string,
      args?: Record<string, unknown>,
    ) => Promise<T>;
  };
  event?: {
    listen: <T = unknown>(
      event: string,
      handler: (event: { payload: T }) => void,
    ) => Promise<() => void>;
  };
}

declare global {
  interface Window {
    __TAURI__?: TauriGlobal;
  }
}

export function isTauriDesktop(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.__TAURI__?.core?.invoke === 'function'
  );
}

async function invokeTauri<T>(
  cmd: string,
  args?: Record<string, unknown>,
): Promise<T> {
  const invoke = window.__TAURI__?.core?.invoke;
  if (!invoke) {
    throw new Error('Desktop bridge is only available inside the Tauri app.');
  }
  return invoke<T>(cmd, args);
}

export function getDesktopInfo(): Promise<TauriDesktopInfo> {
  return invokeTauri<TauriDesktopInfo>('get_desktop_info');
}

export function setLanSharing(enabled: boolean): Promise<TauriDesktopConfig> {
  return invokeTauri<TauriDesktopConfig>('set_lan_sharing', { enabled });
}

export function setDesktopConnectionModeTauri(
  mode: DesktopConnectionMode,
  cloudUrl?: string,
): Promise<TauriDesktopConfig> {
  return invokeTauri<TauriDesktopConfig>('set_desktop_connection_mode', {
    mode,
    cloudUrl: cloudUrl ?? null,
  });
}

export function setAutoCheckUpdates(
  enabled: boolean,
): Promise<TauriDesktopConfig> {
  return invokeTauri<TauriDesktopConfig>('set_auto_check_updates', { enabled });
}

export function checkTauriUpdate(): Promise<TauriUpdateCheckResult> {
  return invokeTauri<TauriUpdateCheckResult>('check_for_update');
}

export async function downloadAndInstallTauriUpdate(
  onProgress?: (progress: TauriUpdateProgress) => void,
): Promise<void> {
  let unlisten: (() => void) | null = null;
  try {
    if (onProgress && window.__TAURI__?.event?.listen) {
      unlisten = await window.__TAURI__.event.listen<TauriUpdateProgress>(
        'desktop-update-progress',
        (ev) => {
          onProgress(ev.payload);
        },
      );
    }
    await invokeTauri<void>('download_and_install_update');
  } finally {
    if (unlisten) {
      unlisten();
    }
  }
}

export function restartDesktopApp(): Promise<void> {
  return invokeTauri<void>('restart_desktop_app');
}
