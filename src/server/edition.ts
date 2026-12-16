import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ModuleId } from '../types/os.ts';

export type RuntimeEdition = 'cloud' | 'self_hosted' | 'desktop';
export type DatabaseDriver = 'postgres' | 'pglite';

export const CLOUD_ONLY_MODULES: readonly ModuleId[] = ['website'] as const;

let cachedPackageVersion: string | null = null;

export function getAppVersion(): string {
  const fromEnv = process.env.BRANDYAR_VERSION?.trim();
  if (fromEnv) return fromEnv;
  if (cachedPackageVersion) return cachedPackageVersion;
  try {
    const pkgPath = path.resolve(process.cwd(), 'package.json');
    const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as {
      version?: string;
    };
    const raw = parsed.version?.trim();
    cachedPackageVersion = raw && raw !== '0.0.0' ? raw : '1.0.7';
  } catch {
    cachedPackageVersion = '1.0.7';
  }
  return cachedPackageVersion;
}

export function getRuntimeEdition(): RuntimeEdition {
  const raw = (process.env.BRANDYAR_EDITION || '').toLowerCase().trim();
  if (raw === 'desktop') return 'desktop';
  if (raw === 'cloud') return 'cloud';
  return 'self_hosted';
}

export function isDesktopEdition(): boolean {
  return getRuntimeEdition() === 'desktop';
}

export function getActiveDbDriver(): DatabaseDriver {
  const explicit = (process.env.BRANDYAR_DB_DRIVER || '').toLowerCase().trim();
  if (explicit === 'pglite') return 'pglite';
  if (explicit === 'postgres') return 'postgres';
  if (isDesktopEdition() && !process.env.DATABASE_URL?.trim()) {
    return 'pglite';
  }
  return 'postgres';
}

export type DesktopConnectionMode = 'offline' | 'online';

export interface DesktopConfigFile {
  port?: number;
  lanEnabled?: boolean;
  maxSeats?: number;
  autoCheckUpdates?: boolean;
  connectionMode?: DesktopConnectionMode | 'lan_client';
  cloudServerUrl?: string;
  lanHostUrl?: string;
  offlineOptIn?: boolean;
}

const DEFAULT_CLOUD_SERVER_URL = 'https://my.brandyar.com';

export function getDesktopDataDir(): string {
  const configured = process.env.BRANDYAR_DATA_DIR?.trim();
  if (configured) return path.resolve(configured);
  return path.resolve(process.cwd(), '.brandyar-desktop-data');
}

export function getDesktopConfigPath(): string {
  return path.join(getDesktopDataDir(), 'desktop-config.json');
}

export function getPendingCloudMigrationPath(): string {
  return path.join(getDesktopDataDir(), 'pending-cloud-migration.json');
}

export function readDesktopConfigFile(): DesktopConfigFile {
  try {
    const cfgPath = getDesktopConfigPath();
    if (!fs.existsSync(cfgPath)) return {};
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as DesktopConfigFile;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function writeDesktopConfigFile(
  patch: Partial<DesktopConfigFile>,
): DesktopConfigFile {
  const dir = getDesktopDataDir();
  fs.mkdirSync(dir, { recursive: true });
  const current = readDesktopConfigFile();
  const next: DesktopConfigFile = {
    port: current.port ?? Number(process.env.PORT || 38420),
    lanEnabled: current.lanEnabled ?? false,
    maxSeats: current.maxSeats ?? Number(process.env.BRANDYAR_MAX_SEATS || 3),
    autoCheckUpdates: current.autoCheckUpdates ?? true,
    connectionMode: current.connectionMode ?? 'offline',
    cloudServerUrl: current.cloudServerUrl ?? getDefaultCloudServerUrl(),
    ...(current.lanHostUrl !== undefined ? { lanHostUrl: current.lanHostUrl } : {}),
    offlineOptIn: current.offlineOptIn ?? true,
    ...patch,
  };
  const cfgPath = getDesktopConfigPath();
  const serialized = JSON.stringify(next, null, 2);
  const tmpPath = `${cfgPath}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmpPath, serialized, 'utf-8');
    fs.renameSync(tmpPath, cfgPath);
  } catch {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup failure
    }
    fs.writeFileSync(cfgPath, serialized, 'utf-8');
  }
  return next;
}

export function validateCloudServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new Error('Cloud server URL is required.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Cloud server URL must be a valid URL (e.g. https://my.brandyar.com).');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Cloud server URL must not contain embedded credentials.');
  }
  const hostname = parsed.hostname.toLowerCase();
  const blockedHosts = new Set([
    '0.0.0.0',
    '::',
    '[::]',
    '169.254.169.254',
    'metadata.google.internal',
    'metadata.goog',
  ]);
  if (blockedHosts.has(hostname) || hostname.startsWith('169.254.')) {
    throw new Error('Cloud server host is not allowed.');
  }
  const isLocalDevHost = hostname === 'localhost' || hostname === '127.0.0.1';
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocalDevHost)) {
    throw new Error('Cloud server URL must use HTTPS (or http://localhost for local development).');
  }
  return `${parsed.origin}${parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '')}`;
}

function getDefaultCloudServerUrl(): string {
  const fromEnv =
    process.env.BRANDYAR_CLOUD_URL?.trim() ||
    (!isDesktopEdition() ? process.env.APP_URL?.trim() : '');
  if (fromEnv) {
    try {
      return validateCloudServerUrl(fromEnv);
    } catch {
      // fall back to default
    }
  }
  return DEFAULT_CLOUD_SERVER_URL;
}

let runtimeLanOverride: boolean | null = null;
let runtimeCloudUrlOverride: string | null = null;
let runtimeConnectionModeOverride: DesktopConnectionMode | null = null;

export interface LanToggleResult {
  lanEnabled: boolean;
  lanUrls: string[];
  liveApplied: boolean;
  restartRequired: boolean;
  message?: string;
}

type LanToggleController = (enabled: boolean) => Promise<LanToggleResult>;
let activeLanController: LanToggleController | null = null;

export function setLanToggleController(controller: LanToggleController): void {
  activeLanController = controller;
}

export function getPgliteDataDir(): string {
  return path.join(getDesktopDataDir(), 'pgdata');
}

export function isModuleAllowedInEdition(
  moduleId: ModuleId,
  edition: RuntimeEdition = getRuntimeEdition(),
): boolean {
  if (edition !== 'desktop') return true;
  return !CLOUD_ONLY_MODULES.includes(moduleId);
}

export function getDesktopMaxSeats(): number | null {
  if (!isDesktopEdition()) return null;
  const fromCfg = readDesktopConfigFile().maxSeats;
  const raw = Number(fromCfg ?? process.env.BRANDYAR_MAX_SEATS ?? 3);
  if (!Number.isFinite(raw) || raw < 1) return 3;
  return Math.min(25, Math.floor(raw));
}

export function isLanSharingEnabled(): boolean {
  if (!isDesktopEdition()) return true;
  if (runtimeLanOverride !== null) return runtimeLanOverride;
  const cfg = readDesktopConfigFile();
  if (typeof cfg.lanEnabled === 'boolean') return cfg.lanEnabled;
  const flag = (process.env.BRANDYAR_LAN_ENABLED || '').toLowerCase().trim();
  if (flag === 'true' || flag === '1') return true;
  return (process.env.BRANDYAR_BIND_HOST || '').trim() === '0.0.0.0';
}

export function setRuntimeLanFlag(enabled: boolean): void {
  runtimeLanOverride = enabled;
}

export async function toggleDesktopLanSharing(
  enabled: boolean,
  port: number,
): Promise<LanToggleResult> {
  runtimeLanOverride = enabled;
  try {
    writeDesktopConfigFile({ lanEnabled: enabled });
  } catch (err) {
    console.warn('[desktop-lan] Failed to write desktop-config.json:', err);
  }

  if (activeLanController) {
    return activeLanController(enabled);
  }

  return {
    lanEnabled: enabled,
    lanUrls: enabled ? getLanUrls(port) : [],
    liveApplied: false,
    restartRequired: true,
    message: 'LAN setting saved. Restart Brandyar Desktop to rebind network interfaces.',
  };
}

export function getDesktopCloudServerUrl(): string {
  if (runtimeCloudUrlOverride) return runtimeCloudUrlOverride;
  const cfg = readDesktopConfigFile();
  if (cfg.cloudServerUrl) {
    try {
      return validateCloudServerUrl(cfg.cloudServerUrl);
    } catch {
      // fall through
    }
  }
  return getDefaultCloudServerUrl();
}

export function setDesktopCloudServerUrl(rawUrl: string): string {
  const valid = validateCloudServerUrl(rawUrl);
  runtimeCloudUrlOverride = valid;
  try {
    writeDesktopConfigFile({ cloudServerUrl: valid });
  } catch (err) {
    console.warn('[desktop-cloud] Failed to write desktop-config.json:', err);
  }
  return valid;
}

export function getDesktopConnectionMode(): DesktopConnectionMode {
  if (!isDesktopEdition()) return 'online';
  if (runtimeConnectionModeOverride) return runtimeConnectionModeOverride;
  const cfg = readDesktopConfigFile();
  return cfg.connectionMode === 'online' ? 'online' : 'offline';
}

export function setDesktopConnectionMode(
  mode: DesktopConnectionMode,
  offlineOptIn?: boolean,
): DesktopConnectionMode {
  runtimeConnectionModeOverride = mode;
  try {
    writeDesktopConfigFile({
      connectionMode: mode,
      offlineOptIn:
        typeof offlineOptIn === 'boolean'
          ? offlineOptIn
          : mode === 'offline',
    });
  } catch (err) {
    console.warn('[desktop-mode] Failed to write desktop-config.json:', err);
  }
  return mode;
}

export function isDesktopOfflineOptIn(): boolean {
  if (!isDesktopEdition()) return false;
  const cfg = readDesktopConfigFile();
  if (typeof cfg.offlineOptIn === 'boolean') {
    return cfg.offlineOptIn;
  }
  return cfg.connectionMode !== 'online';
}

export function getServerBindHost(): string {
  const explicit = process.env.BRANDYAR_BIND_HOST?.trim();
  if (explicit) return explicit;
  if (isDesktopEdition()) {
    return isLanSharingEnabled() ? '0.0.0.0' : '127.0.0.1';
  }
  return '0.0.0.0';
}

function scoreLanCandidate(ifaceName: string, ip: string): number {
  const name = ifaceName.toLowerCase();
  const isVirtual =
    /(vethernet|hyper-v|wsl|docker|vmnet|vbox|virtualbox|virbr|br-|tun|tap|utun|tailscale|zerotier|wg|hamachi|loopback|npcap)/.test(
      name,
    );
  const isLinkLocal = ip.startsWith('169.254.');
  let score = isVirtual ? 50 : 0;
  if (isLinkLocal) score += 100;
  if (ip.startsWith('192.168.')) {
    score += 1;
  } else if (ip.startsWith('10.')) {
    score += 2;
  } else if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) {
    score += 3;
  } else {
    score += 10;
  }
  return score;
}

export function getLanUrls(port: number): string[] {
  const candidates: Array<{ url: string; score: number }> = [];
  const seen = new Set<string>();
  const interfaces = os.networkInterfaces();
  for (const [ifaceName, entries] of Object.entries(interfaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal && info.address) {
        if (info.address.startsWith('169.254.')) continue;
        const url = `http://${info.address}:${port}`;
        if (!seen.has(url)) {
          seen.add(url);
          candidates.push({
            url,
            score: scoreLanCandidate(ifaceName, info.address),
          });
        }
      }
    }
  }
  candidates.sort((a, b) => a.score - b.score);
  return candidates.map((c) => c.url);
}

export interface UpdaterConfig {
  channel: 'stable' | 'beta';
  endpoint: string;
  autoCheckOnStartup: boolean;
}

export function normalizeOriginScheme(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const lower = trimmed.toLowerCase();
  const isLocal =
    lower.startsWith('localhost') ||
    lower.startsWith('127.0.0.1') ||
    lower.startsWith('[::1]');
  return `${isLocal ? 'http' : 'https'}://${trimmed}`;
}

export function getUpdaterConfig(): UpdaterConfig {
  const channel =
    (process.env.BRANDYAR_UPDATE_CHANNEL || 'stable').toLowerCase().trim() ===
    'beta'
      ? 'beta'
      : 'stable';
  const configured = process.env.BRANDYAR_UPDATE_ENDPOINT?.trim();
  const endpoint =
    (configured ? normalizeOriginScheme(configured) : '') ||
    'https://dl.brandyar.com/latest.json';

  return {
    channel,
    endpoint,
    autoCheckOnStartup: process.env.BRANDYAR_AUTO_UPDATE !== 'false',
  };
}

export function compareSemver(a: string, b: string): number {
  const normalize = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => Number.parseInt(n, 10) || 0);
  const pa = normalize(a);
  const pb = normalize(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}
