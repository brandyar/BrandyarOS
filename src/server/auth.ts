import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { and, asc, desc, eq, gt, inArray, lte, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  employees,
  hrCustomRoles,
  hrDepartments,
  memberships,
  sessions,
  users,
  workspaces,
} from '../db/schema.ts';
import type { WorkspaceState } from '../data/seed.ts';
import {
  ALL_PERMISSIONS,
  getPermissionsForRole,
  isWorkspaceStateRedacted,
  redactWorkspaceStateForAuth,
  type PermissionKey,
  type WorkspaceRole,
} from './rbac.ts';
import { getSessionSecret } from './sessionSecret.ts';
import { isDesktopEdition } from './edition.ts';
import type { BilingualText, DataVisibilityScope } from '../types/os.ts';

const SESSION_TTL_DAYS = 30;
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * SESSION_TTL_DAYS; // 30 days sliding window
const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * SESSION_TTL_DAYS;
const DEVICE_COOKIE_MAX_AGE_SEC = 60 * 60 * 24 * 365;
const SLIDING_RENEW_THRESHOLD_MS = 1000 * 60 * 60 * 24 * 25; // refresh if < 25 days left

export const SESSION_COOKIE_NAME = 'brandyar_sid';
export const DEVICE_COOKIE_NAME = 'brandyar_did';

const VALID_PERMISSION_SET = new Set<string>(ALL_PERMISSIONS);
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

export function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string') {
    return proto.split(',')[0].trim().toLowerCase() === 'https';
  }
  return false;
}

function formatHttpOnlyCookie(
  name: string,
  value: string,
  maxAgeSeconds: number,
  https: boolean,
): string {
  const base = `${name}=${encodeURIComponent(value)}; HttpOnly; Path=/; Max-Age=${maxAgeSeconds}`;
  if (https) {
    // Required for HTTPS cross-site iframe previews and production HTTPS
    return `${base}; Secure; SameSite=None; Partitioned`;
  }
  return `${base}; SameSite=Lax`;
}

export function getOrCreateDeviceId(req: Request): string {
  const cookies = parseCookies(req);
  const existing = cookies[DEVICE_COOKIE_NAME];
  if (existing && /^[a-zA-Z0-9_-]{12,64}$/.test(existing)) {
    return existing;
  }
  return `dev_${crypto.randomBytes(12).toString('base64url')}`;
}

export function setSessionCookies(
  req: Request,
  res: Response,
  rawToken: string,
  deviceId: string,
): void {
  const https = isHttpsRequest(req);
  res.append(
    'Set-Cookie',
    formatHttpOnlyCookie(SESSION_COOKIE_NAME, rawToken, SESSION_MAX_AGE_SEC, https),
  );
  res.append(
    'Set-Cookie',
    formatHttpOnlyCookie(DEVICE_COOKIE_NAME, deviceId, DEVICE_COOKIE_MAX_AGE_SEC, https),
  );
}

export function clearSessionCookie(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  res.append('Set-Cookie', formatHttpOnlyCookie(SESSION_COOKIE_NAME, '', 0, https));
}

function isSameOriginForCsrf(req: Request): boolean {
  // Custom header cannot be sent cross-origin without CORS preflight approval
  const xrw = req.headers['x-requested-with'];
  if (typeof xrw === 'string' && xrw.trim().length > 0) {
    return true;
  }
  const origin = req.headers.origin;
  const rawHost =
    (typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : undefined) || req.headers.host;
  if (!origin || !rawHost) return false;
  try {
    const parsed = new URL(origin);
    return parsed.host.toLowerCase() === rawHost.toLowerCase();
  } catch {
    return false;
  }
}

function sanitizePermissions(raw: unknown): PermissionKey[] {
  if (!Array.isArray(raw)) return [];
  const filtered = raw.filter(
    (item): item is PermissionKey =>
      typeof item === 'string' && VALID_PERMISSION_SET.has(item),
  );
  return Array.from(new Set(filtered));
}

export async function resolveEffectiveWorkspacePermissions(
  workspaceId: string,
  userEmail: string,
  role: WorkspaceRole,
): Promise<PermissionKey[]> {
  if (role === 'owner' || role === 'admin') {
    return getPermissionsForRole(role);
  }
  try {
    const normalizedEmail = userEmail.trim().toLowerCase();
    const [emp] = await db
      .select({
        customRoleId: employees.customRoleId,
        customPermissions: employees.customPermissions,
      })
      .from(employees)
      .where(
        and(
          eq(employees.workspaceId, workspaceId),
          sql`lower(trim(${employees.email})) = ${normalizedEmail}`,
        ),
      )
      .orderBy(desc(employees.joinedAt))
      .limit(1);

    if (emp) {
      const directOverrides = sanitizePermissions(emp.customPermissions);
      if (directOverrides.length > 0) {
        return directOverrides;
      }
      if (emp.customRoleId) {
        const [customRole] = await db
          .select({ permissions: hrCustomRoles.permissions })
          .from(hrCustomRoles)
          .where(
            and(
              eq(hrCustomRoles.workspaceId, workspaceId),
              eq(hrCustomRoles.id, emp.customRoleId),
            ),
          )
          .limit(1);
        const rolePerms = sanitizePermissions(customRole?.permissions);
        if (rolePerms.length > 0) {
          return rolePerms;
        }
      }
    }
  } catch {
    // Fallback to role matrix if table not yet migrated
  }
  return getPermissionsForRole(role);
}

export async function resolveEffectiveWorkspaceDataScope(
  workspaceId: string,
  userEmail: string,
  role: WorkspaceRole,
  membershipDataScope?: string | null,
): Promise<DataVisibilityScope> {
  // Owners and admins always retain full workspace visibility
  if (role === 'owner' || role === 'admin') {
    return 'all';
  }
  if (membershipDataScope === 'own') {
    return 'own';
  }
  if (membershipDataScope === 'department') {
    return 'department';
  }
  try {
    const normalizedEmail = userEmail.trim().toLowerCase();
    const [emp] = await db
      .select({
        customRoleId: employees.customRoleId,
      })
      .from(employees)
      .where(
        and(
          eq(employees.workspaceId, workspaceId),
          sql`lower(trim(${employees.email})) = ${normalizedEmail}`,
        ),
      )
      .orderBy(desc(employees.joinedAt))
      .limit(1);

    if (emp?.customRoleId) {
      const [customRole] = await db
        .select({ dataScope: hrCustomRoles.dataScope })
        .from(hrCustomRoles)
        .where(
          and(
            eq(hrCustomRoles.workspaceId, workspaceId),
            eq(hrCustomRoles.id, emp.customRoleId),
          ),
        )
        .limit(1);
      if (customRole?.dataScope === 'own') {
        return 'own';
      }
      if (customRole?.dataScope === 'department') {
        return 'department';
      }
    }
  } catch {
    // Fallback to 'all' if table/column not yet migrated
  }
  return 'all';
}

export interface WorkspaceDepartmentContext {
  departmentId: string | null;
  departmentName: BilingualText | null;
  departmentUserIds: string[];
  isDepartmentManager: boolean;
}

export async function resolveWorkspaceDepartmentContext(
  workspaceId: string,
  userId: string,
  userEmail: string,
): Promise<WorkspaceDepartmentContext> {
  const fallback: WorkspaceDepartmentContext = {
    departmentId: null,
    departmentName: null,
    departmentUserIds: [userId],
    isDepartmentManager: false,
  };
  try {
    const normalizedEmail = userEmail.trim().toLowerCase();
    const [empRows, deptRows, memberRows] = await Promise.all([
      db
        .select({
          id: employees.id,
          email: employees.email,
          departmentId: employees.departmentId,
        })
        .from(employees)
        .where(eq(employees.workspaceId, workspaceId)),
      db
        .select({
          id: hrDepartments.id,
          nameFa: hrDepartments.nameFa,
          nameEn: hrDepartments.nameEn,
          managerEmployeeId: hrDepartments.managerEmployeeId,
        })
        .from(hrDepartments)
        .where(eq(hrDepartments.workspaceId, workspaceId)),
      db
        .select({
          userId: memberships.userId,
          email: users.email,
        })
        .from(memberships)
        .innerJoin(users, eq(memberships.userId, users.id))
        .where(
          and(
            eq(memberships.workspaceId, workspaceId),
            eq(memberships.status, 'active'),
            eq(users.status, 'active'),
          ),
        ),
    ]);

    const myEmp = empRows.find(
      (e) => e.email.trim().toLowerCase() === normalizedEmail,
    );
    if (!myEmp) return fallback;

    const managedDepts = deptRows.filter((d) => d.managerEmployeeId === myEmp.id);
    const relevantDeptIds = new Set<string>();
    if (myEmp.departmentId) relevantDeptIds.add(myEmp.departmentId);
    for (const d of managedDepts) relevantDeptIds.add(d.id);

    if (relevantDeptIds.size === 0) {
      return fallback;
    }

    const primaryDept =
      managedDepts[0] ??
      deptRows.find((d) => d.id === myEmp.departmentId) ??
      null;

    const memberIdByEmail = new Map<string, string>();
    for (const m of memberRows) {
      memberIdByEmail.set(m.email.trim().toLowerCase(), m.userId);
    }

    const allowedUserIds = new Set<string>([userId]);
    for (const e of empRows) {
      if (e.departmentId && relevantDeptIds.has(e.departmentId)) {
        const uid = memberIdByEmail.get(e.email.trim().toLowerCase());
        if (uid) allowedUserIds.add(uid);
      }
    }

    return {
      departmentId: primaryDept?.id ?? myEmp.departmentId ?? null,
      departmentName: primaryDept
        ? { fa: primaryDept.nameFa, en: primaryDept.nameEn }
        : null,
      departmentUserIds: Array.from(allowedUserIds),
      isDepartmentManager: managedDepts.length > 0,
    };
  } catch {
    return fallback;
  }
}

function getSigningKey(): string {
  return getSessionSecret();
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

export function getMaxConcurrentSessionsPerUser(): number {
  const envOverride = Number(process.env.BRANDYAR_MAX_SESSIONS_PER_USER || '');
  if (Number.isFinite(envOverride) && envOverride >= 1) {
    return Math.min(20, Math.floor(envOverride));
  }
  return isDesktopEdition() ? 1 : 2;
}

export async function createSession(
  userId: string,
  activeWorkspaceId?: string | null,
  meta?: {
    userAgent?: string | null;
    ipAddress?: string | null;
    deviceId?: string | null;
  },
): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  const cleanUa = meta?.userAgent ? meta.userAgent.slice(0, 240) : null;
  const cleanIp = meta?.ipAddress ? meta.ipAddress.slice(0, 80) : null;
  const cleanDeviceId = meta?.deviceId ? meta.deviceId.slice(0, 80) : null;
  const maxSessions = getMaxConcurrentSessionsPerUser();

  // Prune already-expired sessions for this user to keep the sessions table clean
  await db
    .delete(sessions)
    .where(and(eq(sessions.userId, userId), lte(sessions.expiresAt, now)));

  // Look for existing active sessions belonging to this user (most recent first)
  const activeRows = await db
    .select({
      id: sessions.id,
      deviceId: sessions.deviceId,
      userAgent: sessions.userAgent,
    })
    .from(sessions)
    .where(and(eq(sessions.userId, userId), gt(sessions.expiresAt, now)))
    .orderBy(desc(sessions.lastSeenAt));

  let matchingRows = cleanDeviceId
    ? activeRows.filter((row) => row.deviceId === cleanDeviceId)
    : [];

  // Fallback: match legacy rows without a deviceId that share the exact same User-Agent
  if (matchingRows.length === 0 && cleanUa) {
    matchingRows = activeRows.filter(
      (row) => row.userAgent === cleanUa && (!row.deviceId || row.deviceId === cleanDeviceId),
    );
  }

  if (matchingRows.length > 0) {
    const primary = matchingRows[0];
    const matchingSet = new Set(matchingRows.map((r) => r.id));
    const otherActiveRows = activeRows.filter((r) => !matchingSet.has(r.id));
    const overflowIds = otherActiveRows
      .slice(Math.max(0, maxSessions - 1))
      .map((r) => r.id);
    const idsToDelete = [
      ...matchingRows.slice(1).map((r) => r.id),
      ...overflowIds,
    ];

    // Rotate the session token on the existing device record instead of creating a duplicate
    await db
      .update(sessions)
      .set({
        activeWorkspaceId: activeWorkspaceId ?? null,
        tokenHash,
        deviceId: cleanDeviceId ?? primary.deviceId,
        userAgent: cleanUa,
        ipAddress: cleanIp,
        lastSeenAt: now,
        expiresAt,
      })
      .where(eq(sessions.id, primary.id));

    if (idsToDelete.length > 0) {
      await db
        .delete(sessions)
        .where(and(eq(sessions.userId, userId), inArray(sessions.id, idsToDelete)));
    }

    return rawToken;
  }

  // Enforce concurrent device session limit by rotating out the oldest session(s)
  if (activeRows.length >= maxSessions) {
    const evictIds = activeRows
      .slice(Math.max(0, maxSessions - 1))
      .map((r) => r.id);
    if (evictIds.length > 0) {
      await db
        .delete(sessions)
        .where(and(eq(sessions.userId, userId), inArray(sessions.id, evictIds)));
    }
  }

  const id = `ses_${crypto.randomBytes(8).toString('hex')}`;
  await db.insert(sessions).values({
    id,
    userId,
    activeWorkspaceId: activeWorkspaceId ?? null,
    tokenHash,
    deviceId: cleanDeviceId,
    userAgent: cleanUa,
    ipAddress: cleanIp,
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
  const now = new Date();
  await db
    .update(sessions)
    .set({
      activeWorkspaceId: workspaceId,
      lastSeenAt: now,
      expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
    })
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
  dataScope: DataVisibilityScope;
  departmentId: string | null;
  departmentName: BilingualText | null;
  departmentUserIds: string[];
  isDepartmentManager: boolean;
  rawToken: string;
  deviceId: string | null;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthContext;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  if (req.auth) {
    next();
    return;
  }

  let rawToken: string | null = null;
  let authSource: 'bearer' | 'cookie' | null = null;

  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const candidate = header.slice('Bearer '.length).trim();
    if (candidate.length >= 20) {
      rawToken = candidate;
      authSource = 'bearer';
    }
  }

  if (!rawToken) {
    const cookies = parseCookies(req);
    const cookieToken = cookies[SESSION_COOKIE_NAME]?.trim();
    if (cookieToken && cookieToken.length >= 20) {
      rawToken = cookieToken;
      authSource = 'cookie';
    }
  }

  if (!rawToken || !authSource) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  // CSRF defense for cookie-authenticated state-changing requests
  if (authSource === 'cookie' && MUTATING_METHODS.has(req.method.toUpperCase())) {
    if (!isSameOriginForCsrf(req)) {
      res.status(403).json({ error: 'Cross-site request blocked.' });
      return;
    }
  }

  try {
    const tokenHash = hashToken(rawToken);
    const now = new Date();

    const sessionRows = await db
      .select({
        sessionId: sessions.id,
        activeWorkspaceId: sessions.activeWorkspaceId,
        deviceId: sessions.deviceId,
        lastSeenAt: sessions.lastSeenAt,
        expiresAt: sessions.expiresAt,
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
      if (authSource === 'cookie') {
        clearSessionCookie(req, res);
      }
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
        dataScope: memberships.dataScope,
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
    const remainingMs = sess.expiresAt.getTime() - now.getTime();
    const needsSlidingRenewal = remainingMs < SLIDING_RENEW_THRESHOLD_MS;

    if (needsWorkspaceHeal || needsLastSeenBump || needsSlidingRenewal) {
      const nextExpiresAt = new Date(now.getTime() + SESSION_TTL_MS);
      await db
        .update(sessions)
        .set({
          activeWorkspaceId: activeMembership.workspaceId,
          lastSeenAt: now,
          expiresAt: nextExpiresAt,
        })
        .where(eq(sessions.id, sess.sessionId));

      if (needsSlidingRenewal && authSource === 'cookie') {
        const deviceId = sess.deviceId || getOrCreateDeviceId(req);
        setSessionCookies(req, res, rawToken, deviceId);
      }
    }

    const role = activeMembership.role as WorkspaceRole;
    const [permissions, dataScope, deptCtx] = await Promise.all([
      resolveEffectiveWorkspacePermissions(
        activeMembership.workspaceId,
        sess.email,
        role,
      ),
      resolveEffectiveWorkspaceDataScope(
        activeMembership.workspaceId,
        sess.email,
        role,
        activeMembership.dataScope,
      ),
      resolveWorkspaceDepartmentContext(
        activeMembership.workspaceId,
        sess.userId,
        sess.email,
      ),
    ]);

    req.auth = {
      sessionId: sess.sessionId,
      userId: sess.userId,
      email: sess.email,
      fullName: sess.fullName,
      isPlatformAdmin: isDesktopEdition() ? false : sess.isPlatformAdmin,
      organizationId: activeMembership.organizationId ?? null,
      workspaceId: activeMembership.workspaceId,
      role,
      permissions,
      dataScope,
      departmentId: deptCtx.departmentId,
      departmentName: deptCtx.departmentName,
      departmentUserIds: deptCtx.departmentUserIds,
      isDepartmentManager: deptCtx.isDepartmentManager,
      rawToken,
      deviceId: sess.deviceId ?? null,
    };

    const originalJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      if (
        body &&
        typeof body === 'object' &&
        'state' in body &&
        (body as { state?: unknown }).state &&
        typeof (body as { state?: unknown }).state === 'object'
      ) {
        const candidate = (body as { state: WorkspaceState }).state;
        if (
          'config' in candidate &&
          'modules' in candidate &&
          !isWorkspaceStateRedacted(candidate)
        ) {
          const activePerms = req.auth?.permissions ?? permissions;
          const activeScope = req.auth
            ? {
                userId: req.auth.userId,
                dataScope: req.auth.dataScope,
                departmentUserIds: req.auth.departmentUserIds,
              }
            : {
                userId: sess.userId,
                dataScope,
                departmentUserIds: deptCtx.departmentUserIds,
              };
          return originalJson({
            ...(body as Record<string, unknown>),
            state: redactWorkspaceStateForAuth(candidate, activePerms, activeScope),
          });
        }
      }
      return originalJson(body);
    }) as Response['json'];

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
  if (isDesktopEdition() || !req.auth.isPlatformAdmin) {
    res.status(403).json({ error: 'Platform administrator access required.' });
    return;
  }
  next();
}
