import crypto from 'node:crypto';
import type { DesktopConfigFile } from './edition.ts';

export type DesktopLicensePlan = 'pro_lan' | 'enterprise_lan';

export type DesktopLicenseModel = 'perpetual' | 'subscription';

export type DesktopMaintenanceStatus = 'none' | 'active' | 'grace' | 'expired';

export type DesktopEntitlementTier =
  | 'free_solo'
  | 'grandfathered_lan'
  | 'pro_lan'
  | 'enterprise_lan';

export type DesktopLicenseStatus =
  | 'none'
  | 'active'
  | 'grace'
  | 'expired'
  | 'invalid';

export const DEFAULT_LICENSE_GRACE_DAYS = 14;
export const DEFAULT_MAINTENANCE_DAYS = 365;
export const PERPETUAL_MAINTENANCE_RENEWAL_RATIO = 0.25;
export const FREE_SOLO_SEATS = 1;
export const GRANDFATHERED_MAX_SEATS = 3;
export const PRO_LAN_MIN_SEATS = 5;
export const PRO_LAN_MAX_SEATS = 25;
export const ENTERPRISE_LAN_MIN_SEATS = 10;
export const ENTERPRISE_LAN_MAX_SEATS = 500;
export const LICENSE_TOKEN_PREFIX = 'BYL1';

export interface DesktopLicensePayload {
  v: 1;
  licId: string;
  plan: DesktopLicensePlan;
  licenseModel?: DesktopLicenseModel;
  maxSeats: number;
  lanEnabled: true;
  issuedAt: string;
  expiresAt: string;
  updatesUntil?: string;
  graceDays: number;
  licenseeEmail: string;
  orgName: string;
  machineId?: string | null;
  paymentId?: string | null;
}

export interface VerifyDesktopLicenseResult {
  valid: boolean;
  status: Exclude<DesktopLicenseStatus, 'none'>;
  isPerpetual?: boolean;
  maintenanceStatus?: DesktopMaintenanceStatus;
  updatesUntil?: string;
  maintenanceDaysRemaining?: number;
  payload?: DesktopLicensePayload;
  reason?: string;
  daysRemaining?: number;
  graceDaysRemaining?: number;
  graceEndsAt?: string;
}

export interface DesktopEntitlement {
  tier: DesktopEntitlementTier;
  licenseStatus: DesktopLicenseStatus;
  isPerpetual: boolean;
  maintenanceStatus: DesktopMaintenanceStatus;
  updatesUntil: string | null;
  maintenanceDaysRemaining: number | null;
  maxSeats: number;
  maxSessionsPerUser: number;
  lanAllowed: boolean;
  isGrandfathered: boolean;
  grandfatheredSeats: number | null;
  machineId: string;
  expiresAt: string | null;
  graceEndsAt: string | null;
  daysRemaining: number | null;
  graceDaysRemaining: number | null;
  licenseError: string | null;
  license: {
    licId: string;
    plan: DesktopLicensePlan;
    licenseModel: DesktopLicenseModel;
    maxSeats: number;
    issuedAt: string;
    expiresAt: string;
    updatesUntil: string;
    graceDays: number;
    licenseeEmail: string;
    orgName: string;
    machineId: string | null;
    paymentId: string | null;
  } | null;
}

// Ephemeral in-memory Ed25519 keypair used ONLY when BRANDYAR_LICENSE_PRIVATE_KEY
// is not configured in environment (preview / local dev / isolated tests).
// Never hardcoded and never written to disk.
let ephemeralKeyPair: crypto.KeyPairKeyObjectResult | null = null;

function decodePemOrBase64(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.includes('-----BEGIN ')) {
    return trimmed.replace(/\\n/g, '\n');
  }
  const decoded = Buffer.from(trimmed, 'base64').toString('utf8').trim();
  if (decoded.includes('-----BEGIN ')) {
    return decoded;
  }
  return trimmed;
}

function getSigningKeyObject(): crypto.KeyObject {
  const envPriv = process.env.BRANDYAR_LICENSE_PRIVATE_KEY?.trim();
  if (envPriv) {
    return crypto.createPrivateKey(decodePemOrBase64(envPriv));
  }
  if (!ephemeralKeyPair) {
    ephemeralKeyPair = crypto.generateKeyPairSync('ed25519');
  }
  return ephemeralKeyPair.privateKey;
}

function getConfiguredLicensePublicKeyRaw(): string | null {
  const envPub = process.env.BRANDYAR_LICENSE_PUBLIC_KEY?.trim();
  if (envPub) return envPub;
  const bakedPub = (
    globalThis as { __BRANDYAR_BAKED_LICENSE_PUBLIC_KEY__?: string }
  ).__BRANDYAR_BAKED_LICENSE_PUBLIC_KEY__?.trim();
  if (bakedPub && !/PRIVATE\s+KEY/i.test(bakedPub)) return bakedPub;
  return null;
}

function getVerifyKeyObjects(): crypto.KeyObject[] {
  const keys: crypto.KeyObject[] = [];
  const configuredPub = getConfiguredLicensePublicKeyRaw();
  if (configuredPub) {
    try {
      keys.push(crypto.createPublicKey(decodePemOrBase64(configuredPub)));
    } catch {
      // Ignore malformed public key so we don't crash runtime inspection
    }
  }
  const envPriv = process.env.BRANDYAR_LICENSE_PRIVATE_KEY?.trim();
  if (envPriv) {
    try {
      keys.push(crypto.createPublicKey(crypto.createPrivateKey(decodePemOrBase64(envPriv))));
    } catch {
      // Ignore malformed env key
    }
  }
  if (keys.length === 0) {
    if (!ephemeralKeyPair) {
      ephemeralKeyPair = crypto.generateKeyPairSync('ed25519');
    }
    keys.push(ephemeralKeyPair.publicKey);
  }
  return keys;
}

export function isPersistentLicenseSigningConfigured(): boolean {
  return Boolean(process.env.BRANDYAR_LICENSE_PRIVATE_KEY?.trim());
}

export function getActiveLicensePublicKeyPem(): string {
  const keys = getVerifyKeyObjects();
  return keys[0].export({ type: 'spki', format: 'pem' }).toString();
}

export function normalizeMachineId(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().toUpperCase();
  if (!cleaned) return null;
  if (!/^BYM-[A-Z0-9]{4}(?:-[A-Z0-9]{4}){2}$/.test(cleaned)) {
    throw new Error('Invalid Machine ID format. Expected BYM-XXXX-XXXX-XXXX.');
  }
  return cleaned;
}

export function generateMachineId(): string {
  const hex = crypto.randomBytes(6).toString('hex').toUpperCase();
  return `BYM-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
}

export function clampPlanSeats(plan: DesktopLicensePlan, rawSeats: number): number {
  const n = Number.isFinite(rawSeats) ? Math.floor(rawSeats) : PRO_LAN_MIN_SEATS;
  if (plan === 'enterprise_lan') {
    return Math.max(ENTERPRISE_LAN_MIN_SEATS, Math.min(ENTERPRISE_LAN_MAX_SEATS, n));
  }
  return Math.max(PRO_LAN_MIN_SEATS, Math.min(PRO_LAN_MAX_SEATS, n));
}

export interface IssueDesktopLicenseInput {
  plan?: DesktopLicensePlan;
  licenseModel?: DesktopLicenseModel;
  maxSeats: number;
  durationDays?: number;
  expiresAt?: Date | string;
  updatesUntil?: Date | string;
  graceDays?: number;
  licenseeEmail: string;
  orgName: string;
  machineId?: string | null;
  paymentId?: string | null;
}

export interface IssuedDesktopLicense {
  licenseKey: string;
  payload: DesktopLicensePayload;
}

export function issueSignedDesktopLicense(
  input: IssueDesktopLicenseInput,
): IssuedDesktopLicense {
  const plan: DesktopLicensePlan =
    input.plan === 'enterprise_lan' ? 'enterprise_lan' : 'pro_lan';
  const licenseModel: DesktopLicenseModel =
    input.licenseModel === 'subscription' ? 'subscription' : 'perpetual';
  const maxSeats = clampPlanSeats(plan, input.maxSeats);
  const graceDays = Math.max(
    0,
    Math.min(60, Math.floor(input.graceDays ?? DEFAULT_LICENSE_GRACE_DAYS)),
  );
  const now = new Date();
  let expiresDate: Date;
  if (input.updatesUntil) {
    expiresDate =
      input.updatesUntil instanceof Date
        ? input.updatesUntil
        : new Date(input.updatesUntil);
    if (Number.isNaN(expiresDate.getTime())) {
      throw new Error('Invalid license updates expiration date.');
    }
  } else if (input.expiresAt) {
    expiresDate =
      input.expiresAt instanceof Date
        ? input.expiresAt
        : new Date(input.expiresAt);
    if (Number.isNaN(expiresDate.getTime())) {
      throw new Error('Invalid license expiration date.');
    }
  } else {
    const days = Math.max(
      1,
      Math.min(3650, Math.floor(input.durationDays ?? DEFAULT_MAINTENANCE_DAYS)),
    );
    expiresDate = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
  }

  const normalizedMachine = normalizeMachineId(input.machineId ?? null);
  const email = input.licenseeEmail.trim().toLowerCase();
  if (!email) {
    throw new Error('Licensee email is required.');
  }
  const orgName = input.orgName.trim() || 'Brandyar Office';

  const isoBoundary = expiresDate.toISOString();
  const payload: DesktopLicensePayload = {
    v: 1,
    licId: `lic_${crypto.randomBytes(6).toString('hex')}`,
    plan,
    licenseModel,
    maxSeats,
    lanEnabled: true,
    issuedAt: now.toISOString(),
    expiresAt: isoBoundary,
    updatesUntil: isoBoundary,
    graceDays,
    licenseeEmail: email,
    orgName: orgName.slice(0, 120),
    machineId: normalizedMachine,
    paymentId: input.paymentId ?? null,
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signingData = Buffer.from(`${LICENSE_TOKEN_PREFIX}.${payloadB64}`, 'utf8');
  const privateKey = getSigningKeyObject();
  const signature = crypto.sign(null, signingData, privateKey).toString('base64url');

  return {
    licenseKey: `${LICENSE_TOKEN_PREFIX}.${payloadB64}.${signature}`,
    payload,
  };
}

export function verifySignedDesktopLicense(
  rawKey: string,
  options?: {
    expectedMachineId?: string | null;
    now?: Date;
  },
): VerifyDesktopLicenseResult {
  const token = rawKey.trim().replace(/\s+/g, '');
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== LICENSE_TOKEN_PREFIX) {
    return {
      valid: false,
      status: 'invalid',
      reason: 'License key format is invalid.',
    };
  }

  const [, payloadB64, sigB64] = parts;
  let sigBuf: Buffer;
  try {
    sigBuf = Buffer.from(sigB64, 'base64url');
  } catch {
    return {
      valid: false,
      status: 'invalid',
      reason: 'License signature encoding is invalid.',
    };
  }

  const signedBytes = Buffer.from(`${LICENSE_TOKEN_PREFIX}.${payloadB64}`, 'utf8');
  const verifyKeys = getVerifyKeyObjects();
  let sigVerified = false;
  for (const key of verifyKeys) {
    try {
      if (crypto.verify(null, signedBytes, key, sigBuf)) {
        sigVerified = true;
        break;
      }
    } catch {
      // try next key
    }
  }

  if (!sigVerified) {
    return {
      valid: false,
      status: 'invalid',
      reason: 'License signature verification failed.',
    };
  }

  let payload: DesktopLicensePayload;
  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    ) as DesktopLicensePayload;
    if (
      parsed?.v !== 1 ||
      typeof parsed.licId !== 'string' ||
      (parsed.plan !== 'pro_lan' && parsed.plan !== 'enterprise_lan') ||
      typeof parsed.maxSeats !== 'number' ||
      !Number.isFinite(parsed.maxSeats) ||
      typeof parsed.expiresAt !== 'string'
    ) {
      return {
        valid: false,
        status: 'invalid',
        reason: 'License payload is malformed.',
      };
    }
    // Legacy tokens issued before licenseModel existed default to 'subscription'
    // so existing time-limited keys keep exact historical expiry semantics.
    const normalizedModel: DesktopLicenseModel =
      parsed.licenseModel === 'perpetual' ? 'perpetual' : 'subscription';
    const normalizedUpdatesUntil =
      typeof parsed.updatesUntil === 'string' && parsed.updatesUntil.trim()
        ? parsed.updatesUntil
        : parsed.expiresAt;
    payload = {
      ...parsed,
      licenseModel: normalizedModel,
      updatesUntil: normalizedUpdatesUntil,
      maxSeats: clampPlanSeats(parsed.plan, parsed.maxSeats),
      graceDays: Math.max(
        0,
        Math.min(60, Math.floor(parsed.graceDays ?? DEFAULT_LICENSE_GRACE_DAYS)),
      ),
    };
  } catch {
    return {
      valid: false,
      status: 'invalid',
      reason: 'License payload could not be decoded.',
    };
  }

  const updatesUntilStr = payload.updatesUntil || payload.expiresAt;
  const expDate = new Date(updatesUntilStr);
  if (Number.isNaN(expDate.getTime())) {
    return {
      valid: false,
      status: 'invalid',
      reason: 'License expiration date is invalid.',
    };
  }

  if (payload.machineId && options?.expectedMachineId) {
    if (
      payload.machineId.toUpperCase() !== options.expectedMachineId.trim().toUpperCase()
    ) {
      return {
        valid: false,
        status: 'invalid',
        reason: `This license is bound to a different machine (${payload.machineId}).`,
      };
    }
  }

  const nowMs = (options?.now ?? new Date()).getTime();
  const expMs = expDate.getTime();
  const graceMs = payload.graceDays * 24 * 60 * 60 * 1000;
  const graceEndsMs = expMs + graceMs;
  const dayMs = 24 * 60 * 60 * 1000;
  const isPerpetual = payload.licenseModel === 'perpetual';

  if (isPerpetual) {
    const maintenanceStatus: DesktopMaintenanceStatus =
      nowMs <= expMs
        ? 'active'
        : nowMs <= graceEndsMs
          ? 'grace'
          : 'expired';
    const maintenanceDaysRemaining =
      nowMs <= expMs ? Math.max(0, Math.ceil((expMs - nowMs) / dayMs)) : 0;
    const graceDaysRemaining =
      maintenanceStatus === 'grace'
        ? Math.max(1, Math.ceil((graceEndsMs - nowMs) / dayMs))
        : 0;

    return {
      valid: true,
      status: 'active',
      isPerpetual: true,
      maintenanceStatus,
      updatesUntil: updatesUntilStr,
      maintenanceDaysRemaining,
      payload,
      daysRemaining: maintenanceDaysRemaining,
      graceDaysRemaining,
      graceEndsAt: new Date(graceEndsMs).toISOString(),
    };
  }

  if (nowMs <= expMs) {
    const daysLeft = Math.max(0, Math.ceil((expMs - nowMs) / dayMs));
    return {
      valid: true,
      status: 'active',
      isPerpetual: false,
      maintenanceStatus: 'active',
      updatesUntil: updatesUntilStr,
      maintenanceDaysRemaining: daysLeft,
      payload,
      daysRemaining: daysLeft,
      graceEndsAt: new Date(graceEndsMs).toISOString(),
    };
  }

  if (nowMs <= graceEndsMs) {
    const graceLeft = Math.max(1, Math.ceil((graceEndsMs - nowMs) / dayMs));
    return {
      valid: true,
      status: 'grace',
      isPerpetual: false,
      maintenanceStatus: 'grace',
      updatesUntil: updatesUntilStr,
      maintenanceDaysRemaining: 0,
      payload,
      daysRemaining: 0,
      graceDaysRemaining: graceLeft,
      graceEndsAt: new Date(graceEndsMs).toISOString(),
    };
  }

  return {
    valid: false,
    status: 'expired',
    isPerpetual: false,
    maintenanceStatus: 'expired',
    updatesUntil: updatesUntilStr,
    maintenanceDaysRemaining: 0,
    payload,
    daysRemaining: 0,
    graceDaysRemaining: 0,
    graceEndsAt: new Date(graceEndsMs).toISOString(),
    reason: 'License and 14-day grace period have expired. Renew to re-enable Office LAN and extra seats.',
  };
}

export function resolveDesktopEntitlementFromConfig(
  cfg: DesktopConfigFile,
  machineId: string,
  options?: {
    envMaxSeatsOverride?: number | null;
    now?: Date;
  },
): DesktopEntitlement {
  const grandfatheredRaw =
    typeof cfg.grandfatheredSeats === 'number' && cfg.grandfatheredSeats >= 2
      ? Math.min(GRANDFATHERED_MAX_SEATS, Math.floor(cfg.grandfatheredSeats))
      : null;

  const baseFallback = (): DesktopEntitlement => {
    const hasEnvOverride =
      typeof options?.envMaxSeatsOverride === 'number' &&
      Number.isFinite(options.envMaxSeatsOverride) &&
      options.envMaxSeatsOverride >= 1;
    const isGrandfathered = grandfatheredRaw !== null;
    const fallbackSeats = hasEnvOverride
      ? Math.min(PRO_LAN_MAX_SEATS, Math.floor(options!.envMaxSeatsOverride!))
      : isGrandfathered
        ? grandfatheredRaw
        : FREE_SOLO_SEATS;
    const lanAllowed = hasEnvOverride
      ? fallbackSeats > 1
      : isGrandfathered;

    return {
      tier: isGrandfathered ? 'grandfathered_lan' : 'free_solo',
      licenseStatus: 'none',
      isPerpetual: false,
      maintenanceStatus: 'none',
      updatesUntil: null,
      maintenanceDaysRemaining: null,
      maxSeats: fallbackSeats,
      maxSessionsPerUser: 1,
      lanAllowed,
      isGrandfathered,
      grandfatheredSeats: grandfatheredRaw,
      machineId,
      expiresAt: null,
      graceEndsAt: null,
      daysRemaining: null,
      graceDaysRemaining: null,
      licenseError: null,
      license: null,
    };
  };

  const rawKey = cfg.licenseKey?.trim();
  if (!rawKey) {
    return baseFallback();
  }

  const check = verifySignedDesktopLicense(rawKey, {
    expectedMachineId: machineId,
    now: options?.now,
  });

  const buildLicenseMeta = (payload: DesktopLicensePayload) => ({
    licId: payload.licId,
    plan: payload.plan,
    licenseModel: (payload.licenseModel === 'perpetual'
      ? 'perpetual'
      : 'subscription') as DesktopLicenseModel,
    maxSeats: payload.maxSeats,
    issuedAt: payload.issuedAt,
    expiresAt: payload.expiresAt,
    updatesUntil: payload.updatesUntil || payload.expiresAt,
    graceDays: payload.graceDays,
    licenseeEmail: payload.licenseeEmail,
    orgName: payload.orgName,
    machineId: payload.machineId ?? null,
    paymentId: payload.paymentId ?? null,
  });

  if (check.payload && (check.status === 'active' || check.status === 'grace')) {
    const isPerpetual = Boolean(check.isPerpetual);
    const updatesUntil = check.updatesUntil ?? check.payload.updatesUntil ?? check.payload.expiresAt;
    const maintenanceStatus: DesktopMaintenanceStatus = check.maintenanceStatus ?? 'active';
    return {
      tier: check.payload.plan,
      licenseStatus: check.status,
      isPerpetual,
      maintenanceStatus,
      updatesUntil,
      maintenanceDaysRemaining: check.maintenanceDaysRemaining ?? check.daysRemaining ?? null,
      maxSeats: check.payload.maxSeats,
      maxSessionsPerUser: 1,
      lanAllowed: true,
      isGrandfathered: grandfatheredRaw !== null,
      grandfatheredSeats: grandfatheredRaw,
      machineId,
      expiresAt: isPerpetual ? null : check.payload.expiresAt,
      graceEndsAt: check.graceEndsAt ?? null,
      daysRemaining: isPerpetual ? null : check.daysRemaining ?? null,
      graceDaysRemaining: check.graceDaysRemaining ?? null,
      licenseError:
        !isPerpetual && check.status === 'grace'
          ? 'Your LAN license expired. You are in the 14-day grace period—renew soon to keep Office LAN active.'
          : null,
      license: buildLicenseMeta(check.payload),
    };
  }

  const fallback = baseFallback();
  return {
    ...fallback,
    licenseStatus: check.status,
    maintenanceStatus: check.status === 'expired' ? 'expired' : 'none',
    updatesUntil: check.updatesUntil ?? check.payload?.updatesUntil ?? check.payload?.expiresAt ?? null,
    maintenanceDaysRemaining: check.status === 'expired' ? 0 : null,
    expiresAt: check.payload?.expiresAt ?? null,
    graceEndsAt: check.graceEndsAt ?? null,
    daysRemaining: check.status === 'expired' ? 0 : null,
    graceDaysRemaining: check.status === 'expired' ? 0 : null,
    licenseError: check.reason ?? 'License key could not be verified.',
    license: check.payload ? buildLicenseMeta(check.payload) : null,
  };
}
