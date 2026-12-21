import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ModuleId } from '../types/os.ts';
import {
  FREE_SOLO_SEATS,
  GRANDFATHERED_MAX_SEATS,
  generateMachineId,
  resolveDesktopEntitlementFromConfig,
  verifySignedDesktopLicense,
  type DesktopEntitlement,
} from './desktopLicenseService.ts';

export type RuntimeEdition = 'cloud' | 'self_hosted' | 'desktop';
export type DatabaseDriver = 'postgres' | 'pglite';

export const CLOUD_ONLY_MODULES: readonly ModuleId[] = ['website'] as const;
export const PRO_LAN_GATED_MODULES: readonly ModuleId[] = [
  'projects',
  'hr',
  'automation',
  'marketing',
] as const;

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
    cachedPackageVersion = raw && raw !== '0.0.0' ? raw : '1.0.11';
  } catch {
    cachedPackageVersion = '1.0.11';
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

export type DesktopConnectionMode = 'offline' | 'online' | 'lan_client';

export interface DesktopConfigFile {
  port?: number;
  lanEnabled?: boolean;
  maxSeats?: number;
  autoCheckUpdates?: boolean;
  connectionMode?: DesktopConnectionMode;
  cloudServerUrl?: string;
  lanHostUrl?: string;
  offlineOptIn?: boolean;
  installationId?: string;
  licenseKey?: string | null;
  grandfatheredSeats?: number | null;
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
    ...(current.maxSeats !== undefined ? { maxSeats: current.maxSeats } : {}),
    autoCheckUpdates: current.autoCheckUpdates ?? true,
    connectionMode: current.connectionMode ?? 'offline',
    cloudServerUrl: current.cloudServerUrl ?? getDefaultCloudServerUrl(),
    ...(current.lanHostUrl !== undefined ? { lanHostUrl: current.lanHostUrl } : {}),
    ...(current.installationId !== undefined ? { installationId: current.installationId } : {}),
    ...(current.licenseKey !== undefined ? { licenseKey: current.licenseKey } : {}),
    ...(current.grandfatheredSeats !== undefined
      ? { grandfatheredSeats: current.grandfatheredSeats }
      : {}),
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

export function isModuleAllowedForDesktopTier(
  moduleId: ModuleId,
  entitlement: DesktopEntitlement,
): boolean {
  if (CLOUD_ONLY_MODULES.includes(moduleId)) return false;
  if (PRO_LAN_GATED_MODULES.includes(moduleId)) {
    return entitlement.lanAllowed;
  }
  return true;
}

export function getProLanLockedModules(
  entitlement?: DesktopEntitlement,
): ModuleId[] {
  if (!isDesktopEdition()) return [];
  const effective = entitlement ?? getDesktopEntitlement();
  return effective.lanAllowed ? [] : [...PRO_LAN_GATED_MODULES];
}

export function isModuleAllowedInEdition(
  moduleId: ModuleId,
  edition: RuntimeEdition = getRuntimeEdition(),
  entitlement?: DesktopEntitlement,
): boolean {
  if (edition !== 'desktop') return true;
  const effective = entitlement ?? getDesktopEntitlement();
  return isModuleAllowedForDesktopTier(moduleId, effective);
}

export function getDesktopMachineId(): string {
  const cfg = readDesktopConfigFile();
  if (cfg.installationId && /^BYM-[A-Z0-9]{4}(?:-[A-Z0-9]{4}){2}$/.test(cfg.installationId)) {
    return cfg.installationId;
  }
  const generated = generateMachineId();
  try {
    writeDesktopConfigFile({ installationId: generated });
  } catch {
    // Non-fatal in read-only test contexts
  }
  return generated;
}

/**
 * Automatically grandfathers pre-existing desktop installs that already have
 * 2 or 3 active users (e.g. upgraded from v1.0.9) so existing offices never lose access.
 */
export function ensureDesktopGrandfathering(existingActiveUserCount: number): number | null {
  if (!isDesktopEdition()) return null;
  const cfg = readDesktopConfigFile();
  if (typeof cfg.grandfatheredSeats === 'number' && cfg.grandfatheredSeats >= 2) {
    return Math.min(GRANDFATHERED_MAX_SEATS, Math.floor(cfg.grandfatheredSeats));
  }
  if (!cfg.licenseKey && existingActiveUserCount >= 2) {
    const seats = Math.min(GRANDFATHERED_MAX_SEATS, Math.floor(existingActiveUserCount));
    try {
      writeDesktopConfigFile({ grandfatheredSeats: seats });
    } catch {
      // ignore write error
    }
    return seats;
  }
  return null;
}

export function getDesktopEntitlement(activeUserCount?: number): DesktopEntitlement {
  if (typeof activeUserCount === 'number' && activeUserCount >= 2) {
    ensureDesktopGrandfathering(activeUserCount);
  }
  const cfg = readDesktopConfigFile();
  const machineId =
    cfg.installationId && /^BYM-[A-Z0-9]{4}(?:-[A-Z0-9]{4}){2}$/.test(cfg.installationId)
      ? cfg.installationId
      : isDesktopEdition()
        ? getDesktopMachineId()
        : `BYM-${crypto.createHash('sha256').update(getDesktopDataDir()).digest('hex').slice(0, 12).toUpperCase().replace(/(.{4})(.{4})(.{4})/, '$1-$2-$3')}`;
  const envSeatsRaw = process.env.BRANDYAR_MAX_SEATS?.trim();
  const envSeats = envSeatsRaw ? Number(envSeatsRaw) : null;
  return resolveDesktopEntitlementFromConfig(cfg, machineId, {
    envMaxSeatsOverride: envSeats !== null && Number.isFinite(envSeats) ? envSeats : null,
  });
}

export function applyDesktopLicenseKey(rawKey: string): DesktopEntitlement {
  if (!isDesktopEdition()) {
    throw new Error('Offline license keys are only used in Brandyar Desktop edition.');
  }
  const trimmed = rawKey.trim().replace(/\s+/g, '');
  if (!trimmed) {
    throw new Error('License key is required.');
  }
  const machineId = getDesktopMachineId();
  const check = verifySignedDesktopLicense(trimmed, {
    expectedMachineId: machineId,
  });
  if (!check.valid || !check.payload) {
    throw new Error(check.reason || 'Invalid or expired offline license key.');
  }
  writeDesktopConfigFile({
    licenseKey: trimmed,
    maxSeats: check.payload.maxSeats,
  });
  return getDesktopEntitlement();
}

export function removeDesktopLicenseKey(): DesktopEntitlement {
  if (!isDesktopEdition()) {
    throw new Error('Offline license keys are only used in Brandyar Desktop edition.');
  }
  runtimeLanOverride = null;
  const cfg = readDesktopConfigFile();
  const stillGrandfathered =
    typeof cfg.grandfatheredSeats === 'number' && cfg.grandfatheredSeats >= 2;
  writeDesktopConfigFile({
    licenseKey: null,
    maxSeats: stillGrandfathered
      ? Math.min(GRANDFATHERED_MAX_SEATS, cfg.grandfatheredSeats!)
      : FREE_SOLO_SEATS,
    ...(stillGrandfathered ? {} : { lanEnabled: false }),
  });
  return getDesktopEntitlement();
}

export function getDesktopMaxSeats(activeUserCount?: number): number | null {
  if (!isDesktopEdition()) return null;
  return getDesktopEntitlement(activeUserCount).maxSeats;
}

export function isLanSharingEnabled(): boolean {
  if (!isDesktopEdition()) return true;
  const entitlement = getDesktopEntitlement();
  if (!entitlement.lanAllowed) return false;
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
  if (enabled && isDesktopEdition()) {
    const entitlement = getDesktopEntitlement();
    if (!entitlement.lanAllowed) {
      throw new Error(
        'Office LAN sharing requires an active Pro (Offline) license (base 10 seats, up to 25) or Cloud. Free Solo is limited to 1 local user.',
      );
    }
  }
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
  if (cfg.connectionMode === 'online') return 'online';
  if (cfg.connectionMode === 'lan_client') return 'lan_client';
  return 'offline';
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
          : mode !== 'online',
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
