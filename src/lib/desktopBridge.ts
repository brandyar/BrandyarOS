export type DesktopConnectionMode = 'offline' | 'online' | 'lan_client';

export interface TauriDesktopInfo {
  version: string;
  port: number;
  lanEnabled: boolean;
  maxSeats: number;
  autoCheckUpdates: boolean;
  connectionMode: DesktopConnectionMode;
  cloudServerUrl: string;
  lanHostUrl?: string;
  offlineOptIn?: boolean;
  dataDir: string;
}

export interface TauriDesktopConfig {
  port: number;
  lanEnabled: boolean;
  maxSeats: number;
  autoCheckUpdates: boolean;
  connectionMode: DesktopConnectionMode;
  cloudServerUrl: string;
  lanHostUrl?: string;
  offlineOptIn?: boolean;
}

export interface TauriLanProbeResult {
  reachable: boolean;
  normalizedUrl: string;
  message: string;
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

export function probeLanHostTauri(lanUrl: string): Promise<TauriLanProbeResult> {
  return invokeTauri<TauriLanProbeResult>('probe_lan_host', { lanUrl });
}

export function setDesktopConnectionModeTauri(
  mode: DesktopConnectionMode,
  cloudUrl?: string,
  offlineOptIn?: boolean,
  lanUrl?: string,
  initialPath?: string,
): Promise<TauriDesktopConfig> {
  return invokeTauri<TauriDesktopConfig>('set_desktop_connection_mode', {
    mode,
    cloudUrl: cloudUrl ?? null,
    lanUrl: lanUrl ?? null,
    offlineOptIn: typeof offlineOptIn === 'boolean' ? offlineOptIn : null,
    initialPath: initialPath ?? null,
  });
}

export function stageCloudMigrationAndSwitchOfflineTauri(
  bundleJson: string,
): Promise<TauriDesktopConfig> {
  return invokeTauri<TauriDesktopConfig>(
    'stage_cloud_migration_and_switch_offline',
    { bundleJson },
  );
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

/**
 * Resolves the shareable origin URL for invite and password-reset links.
 * When opened from a local Desktop host (127.0.0.1 / localhost) with LAN sharing enabled,
 * automatically substitutes the host's first reachable LAN IP URL so teammates on other
 * computers in the office can open the link directly.
 */
export async function resolveShareableAppOrigin(): Promise<{
  origin: string;
  usedLanUrl: boolean;
  isDesktopLoopbackOnly: boolean;
}> {
  const fallback =
    typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:38420';
  if (typeof window === 'undefined') {
    return { origin: fallback, usedLanUrl: false, isDesktopLoopbackOnly: false };
  }
  const host = window.location.hostname.toLowerCase();
  const isLoopback = host === '127.0.0.1' || host === 'localhost' || host === '::1';
  if (!isLoopback) {
    return { origin: fallback, usedLanUrl: false, isDesktopLoopbackOnly: false };
  }
  try {
    const res = await fetch('/api/system/runtime', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const rt = (await res.json()) as {
        isDesktop?: boolean;
        lanEnabled?: boolean;
        lanUrls?: string[];
      };
      if (rt.isDesktop && rt.lanEnabled && Array.isArray(rt.lanUrls) && rt.lanUrls.length > 0) {
        return {
          origin: rt.lanUrls[0].replace(/\/+$/, ''),
          usedLanUrl: true,
          isDesktopLoopbackOnly: false,
        };
      }
      if (rt.isDesktop && !rt.lanEnabled) {
        return {
          origin: fallback,
          usedLanUrl: false,
          isDesktopLoopbackOnly: true,
        };
      }
    }
  } catch {
    // fallback to current origin
  }
  return { origin: fallback, usedLanUrl: false, isDesktopLoopbackOnly: false };
}

export interface ParsedInviteOrHostInput {
  token: string | null;
  hostOrigin: string | null;
  initialPath: string | null;
}

/**
 * Extracts invite token and host origin whether a user pastes a bare invite code,
 * a bare LAN IP/port, or a full invite URL such as `http://192.168.1.42:38420/?invite=TOKEN`.
 */
export function parseInviteOrHostInput(raw: string): ParsedInviteOrHostInput {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { token: null, hostOrigin: null, initialPath: null };
  }

  const looksLikeUrl =
    /^https?:\/\//i.test(trimmed) ||
    trimmed.includes('?invite=') ||
    /^[a-z0-9.-]+(:\d+)?(\/|\?)/i.test(trimmed);

  if (looksLikeUrl) {
    try {
      const candidate = /^https?:\/\//i.test(trimmed)
        ? trimmed
        : `http://${trimmed.replace(/^\/+/, '')}`;
      const parsed = new URL(candidate);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        const inviteParam = parsed.searchParams.get('invite')?.trim() || null;
        const langParam = parsed.searchParams.get('lang')?.trim() || null;
        let initialPath: string | null = null;
        if (inviteParam) {
          const qs = new URLSearchParams({ invite: inviteParam });
          if (langParam) qs.set('lang', langParam);
          initialPath = `/?${qs.toString()}`;
        }
        return {
          token: inviteParam,
          hostOrigin: parsed.origin,
          initialPath,
        };
      }
    } catch {
      // Fall back to search-param extraction or bare token
    }
  }

  const match = trimmed.match(/[?&]invite=([^&#\s]+)/i);
  if (match && match[1]) {
    try {
      const decoded = decodeURIComponent(match[1]).trim();
      if (decoded) {
        return {
          token: decoded,
          hostOrigin: null,
          initialPath: `/?invite=${encodeURIComponent(decoded)}`,
        };
      }
    } catch {
      return {
        token: match[1].trim(),
        hostOrigin: null,
        initialPath: `/?invite=${encodeURIComponent(match[1].trim())}`,
      };
    }
  }

  return { token: trimmed, hostOrigin: null, initialPath: null };
}

