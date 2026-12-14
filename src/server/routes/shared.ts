import type express from 'express';
import { normalizeOriginScheme } from '../edition.ts';
import { createRateLimiter } from '../rateLimit.ts';

export const IS_PROD = process.env.NODE_ENV === 'production';
export const SERVER_PORT = IS_PROD
  ? Number(process.env.PORT || 3000)
  : process.env.BRANDYAR_EDITION === 'desktop'
    ? Number(process.env.PORT || process.env.DEFAULT_APP_PORT || 38420)
    : Number(process.env.DEFAULT_APP_PORT || 3000);

export const loginRateLimit = createRateLimiter({
  bucket: 'auth_login',
  windowMs: 15 * 60 * 1000,
  maxRequests: 15,
  message: 'Too many sign-in attempts. Please wait a few minutes and try again.',
});

export const registerRateLimit = createRateLimiter({
  bucket: 'auth_register',
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
  message: 'Too many registration attempts. Please try again later.',
});

export const inviteRateLimit = createRateLimiter({
  bucket: 'auth_invite',
  windowMs: 15 * 60 * 1000,
  maxRequests: 25,
  message: 'Too many invitation checks. Please try again shortly.',
});

export const passwordRateLimit = createRateLimiter({
  bucket: 'account_password',
  windowMs: 15 * 60 * 1000,
  maxRequests: 8,
  message: 'Too many password change attempts. Please wait before trying again.',
});

export function getClientIp(req: express.Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export function getOriginUrl(req: express.Request): string {
  const configured = normalizeOriginScheme(process.env.APP_URL || '');
  if (configured) return configured;
  const host = req.get('host') || `localhost:${SERVER_PORT}`;
  return `${req.protocol}://${host}`;
}

export function getUserAgent(req: express.Request): string | null {
  const ua = req.get('user-agent');
  return ua ? ua.slice(0, 240) : null;
}
