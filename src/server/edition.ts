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
    cachedPackageVersion = raw && raw !== '0.0.0' ? raw : '1.0.0';
  } catch {
    cachedPackageVersion = '1.0.0';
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

export function getDesktopDataDir(): string {
  const configured = process.env.BRANDYAR_DATA_DIR?.trim();
  if (configured) return path.resolve(configured);
  return path.resolve(process.cwd(), '.brandyar-desktop-data');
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
  const raw = Number(process.env.BRANDYAR_MAX_SEATS || 3);
  if (!Number.isFinite(raw) || raw < 1) return 3;
  return Math.min(25, Math.floor(raw));
}

export function isLanSharingEnabled(): boolean {
  if (!isDesktopEdition()) return true;
  const flag = (process.env.BRANDYAR_LAN_ENABLED || '').toLowerCase().trim();
  if (flag === 'true' || flag === '1') return true;
  return (process.env.BRANDYAR_BIND_HOST || '').trim() === '0.0.0.0';
}

export function getServerBindHost(): string {
  const explicit = process.env.BRANDYAR_BIND_HOST?.trim();
  if (explicit) return explicit;
  if (isDesktopEdition()) {
    return isLanSharingEnabled() ? '0.0.0.0' : '127.0.0.1';
  }
  return '0.0.0.0';
}

export function getLanUrls(port: number): string[] {
  const urls: string[] = [];
  const interfaces = os.networkInterfaces();
  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal && info.address) {
        urls.push(`http://${info.address}:${port}`);
      }
    }
  }
  return Array.from(new Set(urls));
}

export interface UpdaterConfig {
  channel: 'stable' | 'beta';
  endpoint: string;
  autoCheckOnStartup: boolean;
}

export function getUpdaterConfig(): UpdaterConfig {
  const channel =
    (process.env.BRANDYAR_UPDATE_CHANNEL || 'stable').toLowerCase().trim() ===
    'beta'
      ? 'beta'
      : 'stable';
  const configured = process.env.BRANDYAR_UPDATE_ENDPOINT?.trim();
  const appUrl = process.env.APP_URL?.trim()?.replace(/\/$/, '');
  const endpoint =
    configured ||
    (appUrl
      ? `${appUrl}/api/public/desktop/latest.json`
      : 'https://updates.brandyar.ir/desktop/latest.json');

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
