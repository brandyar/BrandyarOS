import crypto from 'node:crypto';
import { isDesktopEdition } from './edition.ts';

export const MIN_PRODUCTION_SESSION_SECRET_LENGTH = 32;

// Process-wide in-memory ephemeral fallback strictly for local dev / desktop runs without an explicit env secret
const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

const KNOWN_WEAK_VALUES = new Set([
  'changeme',
  'change-me',
  'secret',
  'session_secret',
  'default',
  'password',
  '12345678901234567890123456789012',
  '00000000000000000000000000000000',
  'replace-me-with-a-random-secret',
]);

export interface SessionSecretStatus {
  configured: boolean;
  strong: boolean;
  length: number;
  reason?: string;
}

export function getSessionSecretStatus(): SessionSecretStatus {
  const raw = process.env.SESSION_SECRET?.trim() ?? '';
  if (!raw) {
    return {
      configured: false,
      strong: false,
      length: 0,
      reason: 'SESSION_SECRET is not set.',
    };
  }

  const lower = raw.toLowerCase();
  const uniqueChars = new Set(raw).size;

  if (raw.length < MIN_PRODUCTION_SESSION_SECRET_LENGTH) {
    return {
      configured: true,
      strong: false,
      length: raw.length,
      reason: `SESSION_SECRET must be at least ${MIN_PRODUCTION_SESSION_SECRET_LENGTH} characters (currently ${raw.length}).`,
    };
  }

  if (KNOWN_WEAK_VALUES.has(lower) || uniqueChars < 8) {
    return {
      configured: true,
      strong: false,
      length: raw.length,
      reason:
        'SESSION_SECRET has low entropy or uses a placeholder value. Generate a random value with: openssl rand -hex 32',
    };
  }

  return {
    configured: true,
    strong: true,
    length: raw.length,
  };
}

/**
 * Enforces a strong, persistent SESSION_SECRET in Cloud / Self-Hosted Production.
 * Prevents silent session loss and unreadable encrypted payment/email secrets after container restarts.
 */
export function assertProductionSessionSecret(): void {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd || isDesktopEdition()) {
    return;
  }

  const status = getSessionSecretStatus();
  if (status.strong) {
    return;
  }

  const allowEphemeral =
    (process.env.ALLOW_EPHEMERAL_SESSION_SECRET || '').trim().toLowerCase() ===
    'true';

  const guidance =
    `[security] ${status.reason} ` +
    `Set a strong persistent SESSION_SECRET (e.g. run "openssl rand -hex 32") in your environment variables so user sessions and encrypted gateway/email credentials remain valid across restarts.`;

  if (allowEphemeral) {
    console.warn(`${guidance} (Continuing because ALLOW_EPHEMERAL_SESSION_SECRET=true)`);
    return;
  }

  throw new Error(guidance);
}

/**
 * Returns the active session/encryption secret, shared consistently across
 * session token HMAC signing and AES-256-GCM credential encryption.
 */
export function getSessionSecret(): string {
  const raw = process.env.SESSION_SECRET?.trim() ?? '';
  if (raw.length >= 16) {
    return raw;
  }
  return EPHEMERAL_FALLBACK_SECRET;
}
