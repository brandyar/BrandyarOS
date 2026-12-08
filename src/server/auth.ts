import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { and, asc, eq, gt } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { memberships, sessions, users, workspaces } from '../db/schema.ts';
import {
  getPermissionsForRole,
  type PermissionKey,
  type WorkspaceRole,
} from './rbac.ts';

const FALLBACK_SESSION_KEY = crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days

function getSigningKey(): string {
  return process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : FALLBACK_SESSION_KEY;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function hashToken(rawToken: string): string {
  return crypto
    .createHmac('sha256', getSigningKey())
    .update(rawToken)
    .digest('hex');
}

export async function createSession(
  userId: string,
  activeWorkspaceId?: string | null,
  meta?: { userAgent?: string | null; ipAddress?: string | null },
): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const id = `ses_${crypto.randomBytes(8).toString('hex')}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

  await db.insert(sessions).values({
    id,
    userId,
    activeWorkspaceId: activeWorkspaceId ?? null,
    tokenHash,
    userAgent: meta?.userAgent ? meta.userAgent.slice(0, 240) : null,
    ipAddress: meta?.ipAddress ? meta.ipAddress.slice(0, 80) : null,
    lastSeenAt: now,
    expiresAt,
  });

  return rawToken;
}

export async function setSessionActiveWorkspace(
  rawToken: string,
  workspaceId: string,
): Promise<void> {
  const tokenHash = hashToken(rawToken);
  await db
    .update(sessions)
    .set({ activeWorkspaceId: workspaceId, lastSeenAt: new Date() })
    .where(eq(sessions.tokenHash, tokenHash));
}

export async function revokeSession(rawToken: string): Promise<void> {
  const tokenHash = hashToken(rawToken);
  await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
}

export interface AuthContext {
  sessionId: string;
  userId: string;
  email: string;
  fullName: string;
  isPlatformAdmin: boolean;
  organizationId: string | null;
  workspaceId: string;
  role: WorkspaceRole;
  permissions: PermissionKey[];
  rawToken: string;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthContext;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const rawToken = header.slice('Bearer '.length).trim();
  if (!rawToken || rawToken.length < 20) {
    res.status(401).json({ error: 'Invalid session token.' });
    return;
  }

  try {
    const tokenHash = hashToken(rawToken);
    const now = new Date();

    const sessionRows = await db
      .select({
        sessionId: sessions.id,
        activeWorkspaceId: sessions.activeWorkspaceId,
        lastSeenAt: sessions.lastSeenAt,
        userId: users.id,
        email: users.email,
        fullName: users.fullName,
        isPlatformAdmin: users.isPlatformAdmin,
        userStatus: users.status,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
      .limit(1);

    const sess = sessionRows[0];
    if (!sess) {
      res.status(401).json({ error: 'Session expired or invalid.' });
      return;
    }

    if (sess.userStatus !== 'active') {
      res.status(403).json({ error: 'Your account has been suspended.' });
      return;
    }

    const userMemberships = await db
      .select({
        workspaceId: memberships.workspaceId,
        role: memberships.role,
        organizationId: workspaces.organizationId,
        workspaceStatus: workspaces.status,
      })
      .from(memberships)
      .innerJoin(workspaces, eq(memberships.workspaceId, workspaces.id))
      .where(
        and(
          eq(memberships.userId, sess.userId),
          eq(memberships.status, 'active'),
          eq(workspaces.status, 'active'),
        ),
      )
      .orderBy(asc(memberships.createdAt));

    if (userMemberships.length === 0) {
      res.status(403).json({ error: 'No active workspace membership found.' });
      return;
    }

    const activeMembership =
      userMemberships.find((m) => m.workspaceId === sess.activeWorkspaceId) ??
      userMemberships[0];

    const needsWorkspaceHeal = sess.activeWorkspaceId !== activeMembership.workspaceId;
    const needsLastSeenBump = now.getTime() - sess.lastSeenAt.getTime() > 60_000;

    if (needsWorkspaceHeal || needsLastSeenBump) {
      await db
        .update(sessions)
        .set({
          activeWorkspaceId: activeMembership.workspaceId,
          lastSeenAt: now,
        })
        .where(eq(sessions.id, sess.sessionId));
    }

    const role = activeMembership.role as WorkspaceRole;

    req.auth = {
      sessionId: sess.sessionId,
      userId: sess.userId,
      email: sess.email,
      fullName: sess.fullName,
      isPlatformAdmin: sess.isPlatformAdmin,
      organizationId: activeMembership.organizationId ?? null,
      workspaceId: activeMembership.workspaceId,
      role,
      permissions: getPermissionsForRole(role),
      rawToken,
    };
    next();
  } catch (err) {
    console.error('Auth verification error:', err);
    res.status(500).json({ error: 'Unable to verify session.' });
  }
}

export function requirePlatformAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.auth) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (!req.auth.isPlatformAdmin) {
    res.status(403).json({ error: 'Platform administrator access required.' });
    return;
  }
  next();
}
