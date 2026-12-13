import crypto from 'node:crypto';
import type express from 'express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { users } from '../../db/schema.ts';
import {
  changeUserPassword,
  listUserActiveSessions,
  revokeOtherUserSessions,
  revokeUserSessionById,
} from '../accountAndSearchService.ts';
import {
  clearSessionCookie,
  createSession,
  getOrCreateDeviceId,
  hashPassword,
  requireAuth,
  revokeSession,
  setSessionCookies,
  verifyPassword,
  type AuthenticatedRequest,
} from '../auth.ts';
import {
  completePasswordReset,
  inspectPasswordResetToken,
  requestPublicPasswordReset,
} from '../csvAndRecoveryService.ts';
import { listPublicLanguages } from '../languageService.ts';
import {
  acceptInviteToken,
  createOrganizationAndWorkspaceForUser,
  createWorkspaceInOrganization,
  getPublicPlatformConfig,
  getUserWorkspaces,
  inspectInviteToken,
  recordAuditLog,
  switchUserActiveWorkspace,
} from '../platformService.ts';
import {
  getPermissionsForRole,
  requirePermission,
  type WorkspaceRole,
} from '../rbac.ts';
import { getWorkspaceState } from '../workspaceService.ts';
import {
  getClientIp,
  getUserAgent,
  inviteRateLimit,
  loginRateLimit,
  passwordRateLimit,
  registerRateLimit,
} from './shared.ts';
import { getDesktopMaxSeats } from '../edition.ts';

const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180),
  password: z.string().min(8).max(128),
  organizationName: z.string().trim().min(2).max(140).optional(),
  workspaceName: z.string().trim().min(2).max(140),
  preset: z.enum(['iran', 'global']).default('iran'),
  includeDemoData: z.boolean().default(true),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

const acceptInviteSchema = z.object({
  token: z.string().trim().min(12).max(120),
  fullName: z.string().trim().min(2).max(120).optional(),
  password: z.string().min(1).max(128),
});

const createWorkspaceSchema = z.object({
  nameFa: z.string().trim().min(2).max(140),
  nameEn: z.string().trim().min(2).max(140),
  preset: z.enum(['iran', 'global']).default('iran'),
  includeDemoData: z.boolean().default(true),
});

const switchWorkspaceSchema = z.object({
  workspaceId: z.string().trim().min(3).max(80),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128),
  revokeOtherSessions: z.boolean().default(true),
});

export function registerAuthRoutes(app: express.Express): void {
  // --- Public Localization Registry ---
  app.get('/api/i18n/languages', async (_req, res) => {
    try {
      const languages = await listPublicLanguages();
      res.json({ languages });
    } catch (err) {
      console.error('Public languages error:', err);
      res.status(500).json({ error: 'Unable to load platform languages.' });
    }
  });

  // --- Public Platform Config & Auth Routes ---
  app.get('/api/auth/platform-config', async (_req, res) => {
    try {
      const config = await getPublicPlatformConfig();
      res.json(config);
    } catch (err) {
      console.error('Platform config error:', err);
      res.status(500).json({ error: 'Unable to load instance configuration.' });
    }
  });

  app.post('/api/auth/register', registerRateLimit, async (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid registration details.' });
      return;
    }

    const {
      fullName,
      email,
      password,
      workspaceName,
      preset,
      includeDemoData,
    } = parsed.data;
    const organizationName = parsed.data.organizationName?.trim() || workspaceName;
    const normalizedEmail = email.toLowerCase();

    try {
      const platformConfig = await getPublicPlatformConfig();
      if (!platformConfig.allowPublicRegistration) {
        res.status(403).json({
          error:
            'Public registration is disabled on this instance. Please join with an invitation link.',
        });
        return;
      }

      const existing = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);
      if (existing.length > 0) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const existingAny = await db.select({ id: users.id }).from(users).limit(1);
      const isFirstUser = existingAny.length === 0;

      const maxSeats = getDesktopMaxSeats();
      if (maxSeats !== null) {
        const activeUsers = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.status, 'active'));
        if (activeUsers.length >= maxSeats) {
          res.status(403).json({
            error: `Desktop edition seat limit reached (${maxSeats} active users). Upgrade to Brandyar Cloud for unlimited seats.`,
          });
          return;
        }
      }

      const userId = `usr_${crypto.randomBytes(6).toString('hex')}`;
      const passwordHash = hashPassword(password);

      await db.insert(users).values({
        id: userId,
        email: normalizedEmail,
        fullName,
        passwordHash,
        isPlatformAdmin: isFirstUser,
        status: 'active',
      });

      const { workspaceId } = await createOrganizationAndWorkspaceForUser({
        userId,
        email: normalizedEmail,
        fullName,
        organizationName,
        workspaceName,
        preset,
        includeDemoData,
        ipAddress: getClientIp(req),
      });

      const deviceId = getOrCreateDeviceId(req);
      const token = await createSession(userId, workspaceId, {
        userAgent: getUserAgent(req),
        ipAddress: getClientIp(req),
        deviceId,
      });
      setSessionCookies(req, res, token, deviceId);
      const [state, userWorkspaces] = await Promise.all([
        getWorkspaceState(workspaceId),
        getUserWorkspaces(userId),
      ]);

      res.status(201).json({
        token,
        user: {
          id: userId,
          email: normalizedEmail,
          fullName,
          role: 'owner' as WorkspaceRole,
          permissions: getPermissionsForRole('owner'),
          isPlatformAdmin: isFirstUser,
        },
        workspaces: userWorkspaces,
        state,
      });
    } catch (err) {
      console.error('Register error:', err);
      res.status(500).json({ error: 'Failed to create account and workspace.' });
    }
  });

  app.post('/api/auth/login', loginRateLimit, async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid email or password.' });
      return;
    }

    const normalizedEmail = parsed.data.email.toLowerCase();

    try {
      const rows = await db
        .select()
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);
      const user = rows[0];
      if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      if (user.status !== 'active') {
        res.status(403).json({ error: 'Your account has been suspended.' });
        return;
      }

      const userWorkspaces = await getUserWorkspaces(user.id);
      if (userWorkspaces.length === 0) {
        res.status(403).json({ error: 'No active workspace membership found.' });
        return;
      }

      const initialWs = userWorkspaces[0];
      const deviceId = getOrCreateDeviceId(req);
      const token = await createSession(user.id, initialWs.id, {
        userAgent: getUserAgent(req),
        ipAddress: getClientIp(req),
        deviceId,
      });
      setSessionCookies(req, res, token, deviceId);
      const state = await getWorkspaceState(initialWs.id);

      await recordAuditLog({
        organizationId: initialWs.organizationId,
        workspaceId: initialWs.id,
        actorUserId: user.id,
        actorEmail: user.email,
        actorName: user.fullName,
        action: 'auth.login',
        entityType: 'user',
        entityId: user.id,
        ipAddress: getClientIp(req),
      });

      res.json({
        token,
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          role: initialWs.role,
          permissions: getPermissionsForRole(initialWs.role),
          isPlatformAdmin: user.isPlatformAdmin,
        },
        workspaces: userWorkspaces,
        state,
      });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'Sign-in failed. Please try again.' });
    }
  });

  app.get('/api/auth/invite/:token', inviteRateLimit, async (req, res) => {
    try {
      const details = await inspectInviteToken(String(req.params.token));
      res.json(details);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Invitation link is invalid.';
      res.status(404).json({ error: msg });
    }
  });

  app.post('/api/auth/accept-invite', inviteRateLimit, async (req, res) => {
    const parsed = acceptInviteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid invitation acceptance details.' });
      return;
    }

    try {
      const deviceId = getOrCreateDeviceId(req);
      const result = await acceptInviteToken({
        token: parsed.data.token,
        fullName: parsed.data.fullName,
        password: parsed.data.password,
        userAgent: getUserAgent(req),
        ipAddress: getClientIp(req),
        deviceId,
      });
      setSessionCookies(req, res, result.token, deviceId);
      res.json(result);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to accept invitation.';
      res.status(400).json({ error: msg });
    }
  });

  app.get('/api/auth/session', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const auth = req.auth!;
      const [state, userWorkspaces] = await Promise.all([
        getWorkspaceState(auth.workspaceId),
        getUserWorkspaces(auth.userId),
      ]);
      const deviceId = auth.deviceId || getOrCreateDeviceId(req);
      setSessionCookies(req, res, auth.rawToken, deviceId);
      res.json({
        token: auth.rawToken,
        user: {
          id: auth.userId,
          email: auth.email,
          fullName: auth.fullName,
          role: auth.role,
          permissions: auth.permissions,
          isPlatformAdmin: auth.isPlatformAdmin,
        },
        workspaces: userWorkspaces,
        state,
      });
    } catch (err) {
      console.error('Session hydrate error:', err);
      res.status(500).json({ error: 'Unable to restore session.' });
    }
  });

  app.post('/api/auth/forgot-password', loginRateLimit, async (req, res) => {
    const parsed = z.object({ email: z.string().trim().email().max(180) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    try {
      const result = await requestPublicPasswordReset(parsed.data.email, getClientIp(req));
      res.json(result);
    } catch {
      res.json({ ok: true });
    }
  });

  app.get('/api/auth/reset-password/:token', inviteRateLimit, async (req, res) => {
    try {
      const details = await inspectPasswordResetToken(String(req.params.token));
      res.json(details);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Password reset link is invalid or expired.';
      res.status(404).json({ error: msg });
    }
  });

  app.post('/api/auth/reset-password', passwordRateLimit, async (req, res) => {
    const parsed = z
      .object({
        token: z.string().trim().min(12).max(160),
        newPassword: z.string().min(8).max(128),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'New password must be at least 8 characters long.' });
      return;
    }
    try {
      const result = await completePasswordReset(
        parsed.data.token,
        parsed.data.newPassword,
        getClientIp(req),
      );
      res.json(result);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to reset password.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/auth/logout', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      if (req.auth?.rawToken) {
        await revokeSession(req.auth.rawToken);
        await recordAuditLog({
          organizationId: req.auth.organizationId,
          workspaceId: req.auth.workspaceId,
          actorUserId: req.auth.userId,
          actorEmail: req.auth.email,
          actorName: req.auth.fullName,
          action: 'auth.logout',
          entityType: 'session',
          entityId: req.auth.sessionId,
          ipAddress: getClientIp(req),
        });
      }
      clearSessionCookie(req, res);
      res.json({ ok: true });
    } catch (err) {
      console.error('Logout error:', err);
      res.status(500).json({ error: 'Failed to sign out.' });
    }
  });

  // --- Multi-Workspace Routes ---
  app.post(
    '/api/workspaces',
    requireAuth,
    requirePermission('workspaces:create'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createWorkspaceSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid workspace fields.' });
        return;
      }
      try {
        const result = await createWorkspaceInOrganization(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json(result);
      } catch (err) {
        console.error('Create workspace error:', err);
        res.status(500).json({ error: 'Failed to create workspace.' });
      }
    },
  );

  app.post(
    '/api/workspaces/switch',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const parsed = switchWorkspaceSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid workspace identifier.' });
        return;
      }
      try {
        const result = await switchUserActiveWorkspace(
          req.auth!,
          parsed.data.workspaceId,
          getClientIp(req),
        );
        res.json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to switch workspace.';
        res.status(403).json({ error: msg });
      }
    },
  );

  // --- Account Security & Active Sessions ---
  app.get(
    '/api/account/sessions',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const page = Number(req.query.page ?? 1);
        const pageSize = Number(req.query.pageSize ?? 6);
        const result = await listUserActiveSessions(req.auth!, {
          page: Number.isFinite(page) ? page : 1,
          pageSize: Number.isFinite(pageSize) ? pageSize : 6,
        });
        res.json(result);
      } catch (err) {
        console.error('List sessions error:', err);
        res.status(500).json({ error: 'Failed to load active sessions.' });
      }
    },
  );

  app.delete(
    '/api/account/sessions/:sessionId',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const page = Number(req.query.page ?? 1);
        const pageSize = Number(req.query.pageSize ?? 6);
        const result = await revokeUserSessionById(
          req.auth!,
          String(req.params.sessionId),
          getClientIp(req),
          {
            page: Number.isFinite(page) ? page : 1,
            pageSize: Number.isFinite(pageSize) ? pageSize : 6,
          },
        );
        if (result.revokedCurrent) {
          clearSessionCookie(req, res);
        }
        res.json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to revoke session.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/account/sessions/revoke-others',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await revokeOtherUserSessions(req.auth!, getClientIp(req));
        res.json(result);
      } catch (err) {
        console.error('Revoke other sessions error:', err);
        res.status(500).json({ error: 'Failed to revoke other sessions.' });
      }
    },
  );

  app.post(
    '/api/account/change-password',
    requireAuth,
    passwordRateLimit,
    async (req: AuthenticatedRequest, res) => {
      const parsed = changePasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'New password must be at least 8 characters long.',
        });
        return;
      }
      try {
        const result = await changeUserPassword(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update password.';
        res.status(400).json({ error: msg });
      }
    },
  );
}
