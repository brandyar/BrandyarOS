import crypto from 'node:crypto';
import type express from 'express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { users } from '../../db/schema.ts';
import {
  changeUserPassword,
  deleteUserAccountGdpr,
  exportUserGdprData,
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
  resolveEffectiveWorkspaceDataScope,
  resolveEffectiveWorkspacePermissions,
  resolveWorkspaceDepartmentContext,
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
import { sendWelcomeEmail } from '../emailService.ts';
import { listPublicLanguages } from '../languageService.ts';
import {
  acceptInviteToken,
  createOrganizationAndWorkspaceForUser,
  createWorkspaceInOrganization,
  getPublicPlatformConfig,
  getUserEffectiveSubscription,
  getUserWorkspaces,
  inspectInviteToken,
  normalizeSubscriptionPlan,
  normalizeSubscriptionStatus,
  recordAuditLog,
  switchUserActiveWorkspace,
  type UserSubscriptionSummary,
} from '../platformService.ts';
import {
  getPermissionsForRole,
  redactWorkspaceStateForAuth,
  requirePermission,
  type WorkspaceRole,
} from '../rbac.ts';
import { getWorkspaceState } from '../workspaceService.ts';
import {
  getClientIp,
  getOriginUrl,
  getUserAgent,
  inviteRateLimit,
  loginRateLimit,
  passwordRateLimit,
  registerRateLimit,
} from './shared.ts';
import {
  getDesktopCloudServerUrl,
  getDesktopConnectionMode,
  getDesktopMaxSeats,
  isDesktopEdition,
  setDesktopCloudServerUrl,
  setDesktopConnectionMode,
  validateCloudServerUrl,
} from '../edition.ts';

const onboardingModuleEnum = z.enum([
  'crm',
  'sales',
  'inventory',
  'projects',
  'finance',
  'automation',
  'hr',
  'marketing',
  'website',
]);

const onboardingBusinessTemplateEnum = z.enum([
  'service',
  'commerce',
  'operations',
  'full',
  'custom',
]);

const countryCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2,8}$/);

const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180),
  password: z.string().min(8).max(128),
  organizationName: z.string().trim().min(2).max(140).optional(),
  workspaceName: z.string().trim().min(2).max(140),
  preset: z.enum(['iran', 'global']).optional(),
  countryCode: countryCodeSchema.optional(),
  locale: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z]{2,8}(-[a-z0-9]{2,4})?$/)
    .optional(),
  businessTemplate: onboardingBusinessTemplateEnum.optional(),
  enabledModules: z.array(onboardingModuleEnum).max(9).optional(),
  businessTaxId: z.string().trim().max(64).optional(),
  teamSize: z.string().trim().max(32).optional(),
  includeDemoData: z.boolean().default(true),
  registeredVia: z.enum(['web', 'desktop_offline', 'desktop_online']).optional(),
  cloudServerUrl: z.string().trim().max(240).optional(),
});

async function callCloudVerifyAccount(
  cloudUrl: string,
  email: string,
  password: string,
  timeoutMs = 8000,
): Promise<
  | {
      ok: true;
      user: {
        id: string;
        email: string;
        fullName: string;
        isPlatformAdmin: boolean;
        subscription: UserSubscriptionSummary;
      };
    }
  | { ok: false; status: number; error: string; networkError?: boolean }
> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(`${cloudUrl}/api/public/desktop/verify-account`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ email, password }),
      signal: controller.signal,
    });
    const data = (await resp.json().catch(() => ({}))) as {
      verified?: boolean;
      error?: string;
      user?: {
        id: string;
        email: string;
        fullName: string;
        isPlatformAdmin: boolean;
        subscription: UserSubscriptionSummary;
      };
    };
    if (!resp.ok || !data.verified || !data.user) {
      return {
        ok: false,
        status: resp.status,
        error: data.error || 'Unable to verify account on central server.',
      };
    }
    return { ok: true, user: data.user };
  } catch {
    return {
      ok: false,
      status: 503,
      error: 'Unable to reach central Brandyar server.',
      networkError: true,
    };
  } finally {
    clearTimeout(timer);
  }
}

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
  preset: z.enum(['iran', 'global']).optional(),
  countryCode: countryCodeSchema.optional(),
  locale: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z]{2,8}(-[a-z0-9]{2,4})?$/)
    .optional(),
  businessTemplate: onboardingBusinessTemplateEnum.optional(),
  enabledModules: z.array(onboardingModuleEnum).max(9).optional(),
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
      countryCode,
      locale,
      businessTemplate,
      enabledModules,
      businessTaxId,
      teamSize,
      includeDemoData,
    } = parsed.data;
    const effectivePreset: 'iran' | 'global' = countryCode
      ? countryCode === 'IR'
        ? 'iran'
        : 'global'
      : preset ?? (locale === 'fa' ? 'iran' : 'global');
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

      if (isDesktopEdition()) {
        const activeUsers = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.status, 'active'));
        const maxSeats = getDesktopMaxSeats(activeUsers.length);
        if (maxSeats !== null && activeUsers.length >= maxSeats) {
          res.status(403).json({
            error: `Desktop seat limit reached (${maxSeats} active user${maxSeats > 1 ? 's' : ''}). Activate a Pro (Offline) license (base 10 seats, up to 25) or upgrade to Cloud.`,
          });
          return;
        }
      }

      let syncedSub: UserSubscriptionSummary | null = null;
      let cloudSynced = false;

      // Desktop edition MUST register the account on the central Brandyar server first so user & subscription records exist on the cloud server.
      if (isDesktopEdition()) {
        let cloudUrl: string;
        try {
          cloudUrl = parsed.data.cloudServerUrl
            ? setDesktopCloudServerUrl(parsed.data.cloudServerUrl)
            : validateCloudServerUrl(getDesktopCloudServerUrl());
        } catch (urlErr) {
          res.status(400).json({
            error:
              urlErr instanceof Error
                ? urlErr.message
                : 'Invalid central server URL.',
          });
          return;
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 12000);
        try {
          const upstream = await fetch(`${cloudUrl}/api/auth/register`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify({
              fullName,
              email: normalizedEmail,
              password,
              organizationName,
              workspaceName,
              preset: effectivePreset,
              countryCode,
              locale,
              businessTemplate,
              enabledModules,
              businessTaxId,
              teamSize,
              includeDemoData,
              registeredVia: 'desktop_offline',
            }),
            signal: controller.signal,
          }).finally(() => clearTimeout(timer));

          const upstreamData = (await upstream.json().catch(() => ({}))) as {
            error?: string;
            user?: { subscription?: UserSubscriptionSummary };
          };

          if (!upstream.ok) {
            if (upstream.status === 409) {
              res.status(409).json({
                error:
                  'An account with this email already exists on the central server. Please sign in instead.',
              });
              return;
            }
            res.status(upstream.status >= 400 && upstream.status < 500 ? upstream.status : 502).json({
              error:
                upstreamData.error ||
                'Central server rejected registration. Please try again.',
            });
            return;
          }

          syncedSub = upstreamData.user?.subscription ?? null;
          cloudSynced = true;
        } catch {
          res.status(503).json({
            error:
              'Internet connection to the central Brandyar server is required for initial registration so your account is synced.',
          });
          return;
        }
      }

      const userId = `usr_${crypto.randomBytes(6).toString('hex')}`;
      const passwordHash = hashPassword(password);
      const registeredVia = isDesktopEdition()
        ? 'desktop_offline'
        : parsed.data.registeredVia ?? 'web';
      const now = new Date();

      const grantPlatformAdmin = isFirstUser && !isDesktopEdition();

      await db.insert(users).values({
        id: userId,
        email: normalizedEmail,
        fullName,
        passwordHash,
        isPlatformAdmin: grantPlatformAdmin,
        status: 'active',
        subscriptionPlan: syncedSub
          ? normalizeSubscriptionPlan(syncedSub.plan)
          : 'free',
        subscriptionStatus: syncedSub
          ? normalizeSubscriptionStatus(syncedSub.status)
          : 'active',
        subscriptionExpiresAt: syncedSub?.expiresAt
          ? new Date(syncedSub.expiresAt)
          : null,
        desktopOnlineAccess: Boolean(syncedSub?.desktopOnlineAccess),
        registeredVia,
        lastDesktopSyncAt:
          cloudSynced || registeredVia.startsWith('desktop') ? now : null,
      });

      const { orgId, workspaceId } = await createOrganizationAndWorkspaceForUser({
        userId,
        email: normalizedEmail,
        fullName,
        organizationName,
        workspaceName,
        preset: effectivePreset,
        countryCode,
        locale,
        businessTemplate,
        enabledModules,
        businessTaxId,
        teamSize,
        includeDemoData,
        ipAddress: getClientIp(req),
      });

      if (isDesktopEdition() && getDesktopConnectionMode() !== 'lan_client') {
        setDesktopConnectionMode('offline', true);
      }

      const welcomeOrigin = (getOriginUrl(req) || process.env.APP_URL || '').trim().replace(/\/$/, '');
      const effectiveWelcomeLocale = locale || (effectivePreset === 'iran' ? 'fa' : 'en');
      void sendWelcomeEmail({
        toEmail: normalizedEmail,
        fullName,
        workspaceName,
        appUrl: welcomeOrigin || undefined,
        locale: effectiveWelcomeLocale,
      }).catch(() => {});

      const deviceId = getOrCreateDeviceId(req);
      const token = await createSession(userId, workspaceId, {
        userAgent: getUserAgent(req),
        ipAddress: getClientIp(req),
        deviceId,
      });
      setSessionCookies(req, res, token, deviceId);
      const ownerPermissions = getPermissionsForRole('owner');
      const [rawState, userWorkspaces, subscription] = await Promise.all([
        getWorkspaceState(workspaceId),
        getUserWorkspaces(userId),
        getUserEffectiveSubscription(userId, orgId),
      ]);

      res.status(201).json({
        token,
        cloudSynced,
        user: {
          id: userId,
          email: normalizedEmail,
          fullName,
          role: 'owner' as WorkspaceRole,
          dataScope: 'all' as const,
          permissions: ownerPermissions,
          isPlatformAdmin: grantPlatformAdmin,
          subscription,
        },
        workspaces: userWorkspaces,
        state: redactWorkspaceStateForAuth(
          rawState,
          subscription.hasCloudPanelAccess ? ownerPermissions : [],
          { userId, dataScope: 'all' },
        ),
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
      let user = rows[0];

      // In Desktop Offline mode, if the user registered on the Cloud server or another device,
      // verify against the central server and provision their local offline profile automatically.
      if (!user && isDesktopEdition()) {
        const cloudUrl = getDesktopCloudServerUrl();
        const cloudCheck = await callCloudVerifyAccount(
          cloudUrl,
          normalizedEmail,
          parsed.data.password,
          8000,
        );
        if (cloudCheck.ok) {
          if (isDesktopEdition()) {
            const activeUsers = await db
              .select({ id: users.id })
              .from(users)
              .where(eq(users.status, 'active'));
            const maxSeats = getDesktopMaxSeats(activeUsers.length);
            if (maxSeats !== null && activeUsers.length >= maxSeats) {
              res.status(403).json({
                error: `Desktop seat limit reached (${maxSeats} active user${maxSeats > 1 ? 's' : ''}). Activate a Pro (Offline) license (base 10 seats, up to 25) or upgrade to Cloud.`,
              });
              return;
            }
          }

          const localUserId = `usr_${crypto.randomBytes(6).toString('hex')}`;
          const sub = cloudCheck.user.subscription;
          await db.insert(users).values({
            id: localUserId,
            email: normalizedEmail,
            fullName: cloudCheck.user.fullName,
            passwordHash: hashPassword(parsed.data.password),
            isPlatformAdmin: false,
            status: 'active',
            subscriptionPlan: normalizeSubscriptionPlan(sub.plan),
            subscriptionStatus: normalizeSubscriptionStatus(sub.status),
            subscriptionExpiresAt: sub.expiresAt ? new Date(sub.expiresAt) : null,
            desktopOnlineAccess: Boolean(sub.desktopOnlineAccess || sub.canUseDesktopOnline),
            registeredVia: 'desktop_offline',
            lastDesktopSyncAt: new Date(),
          });

          const acceptLang = String(req.headers['accept-language'] || '').toLowerCase();
          const autoPreset: 'iran' | 'global' = acceptLang.startsWith('fa') ? 'iran' : 'global';
          await createOrganizationAndWorkspaceForUser({
            userId: localUserId,
            email: normalizedEmail,
            fullName: cloudCheck.user.fullName,
            organizationName: `${cloudCheck.user.fullName} Workspace`,
            workspaceName: `${cloudCheck.user.fullName} Offline`,
            preset: autoPreset,
            countryCode: autoPreset === 'iran' ? 'IR' : 'US',
            locale: autoPreset === 'iran' ? 'fa' : 'en',
            includeDemoData: false,
            ipAddress: getClientIp(req),
          });

          const [createdRow] = await db
            .select()
            .from(users)
            .where(eq(users.id, localUserId))
            .limit(1);
          user = createdRow;
        }
      }

      if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      if (user.status !== 'active') {
        res.status(403).json({ error: 'Your account has been suspended.' });
        return;
      }

      // In Desktop Offline mode, opportunistically refresh subscription entitlement from central server (fast timeout, never blocks offline login)
      if (isDesktopEdition()) {
        const cloudUrl = getDesktopCloudServerUrl();
        const cloudSync = await callCloudVerifyAccount(
          cloudUrl,
          normalizedEmail,
          parsed.data.password,
          2500,
        );
        if (cloudSync.ok) {
          const sub = cloudSync.user.subscription;
          await db
            .update(users)
            .set({
              subscriptionPlan: normalizeSubscriptionPlan(sub.plan),
              subscriptionStatus: normalizeSubscriptionStatus(sub.status),
              subscriptionExpiresAt: sub.expiresAt ? new Date(sub.expiresAt) : null,
              desktopOnlineAccess: Boolean(
                sub.desktopOnlineAccess || sub.canUseDesktopOnline,
              ),
              lastDesktopSyncAt: new Date(),
            })
            .where(eq(users.id, user.id));
        }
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
      const [rawState, subscription, permissions, dataScope, deptCtx] = await Promise.all([
        getWorkspaceState(initialWs.id),
        getUserEffectiveSubscription(user.id, initialWs.organizationId),
        resolveEffectiveWorkspacePermissions(
          initialWs.id,
          user.email,
          initialWs.role as WorkspaceRole,
        ),
        resolveEffectiveWorkspaceDataScope(
          initialWs.id,
          user.email,
          initialWs.role as WorkspaceRole,
          initialWs.dataScope,
        ),
        resolveWorkspaceDepartmentContext(initialWs.id, user.id, user.email),
      ]);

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
          dataScope,
          departmentId: deptCtx.departmentId,
          departmentName: deptCtx.departmentName,
          departmentUserIds: deptCtx.departmentUserIds,
          isDepartmentManager: deptCtx.isDepartmentManager,
          permissions,
          isPlatformAdmin: isDesktopEdition() ? false : user.isPlatformAdmin,
          subscription,
        },
        workspaces: userWorkspaces,
        state: redactWorkspaceStateForAuth(
          rawState,
          subscription.hasCloudPanelAccess ? permissions : [],
          {
            userId: user.id,
            dataScope,
            departmentUserIds: deptCtx.departmentUserIds,
          },
        ),
      });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'Sign-in failed. Please try again.' });
    }
  });

  // --- Central Server Desktop Account & Subscription Verification ---
  app.post('/api/public/desktop/verify-account', loginRateLimit, async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid email or password.' });
      return;
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    try {
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);
      if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      if (user.status !== 'active') {
        res.status(403).json({ error: 'Your account has been suspended.' });
        return;
      }

      const now = new Date();
      await db
        .update(users)
        .set({ lastDesktopSyncAt: now })
        .where(eq(users.id, user.id));

      const userWorkspaces = await getUserWorkspaces(user.id);
      const primaryOrgId = userWorkspaces[0]?.organizationId ?? null;
      const subscription = await getUserEffectiveSubscription(user.id, primaryOrgId);

      res.json({
        verified: true,
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          isPlatformAdmin: false,
          subscription,
        },
      });
    } catch (err) {
      console.error('Desktop verify-account error:', err);
      res.status(500).json({ error: 'Failed to verify account.' });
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
      const [rawState, userWorkspaces, subscription] = await Promise.all([
        getWorkspaceState(auth.workspaceId),
        getUserWorkspaces(auth.userId),
        getUserEffectiveSubscription(auth.userId, auth.organizationId),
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
          dataScope: auth.dataScope,
          departmentId: auth.departmentId,
          departmentName: auth.departmentName,
          departmentUserIds: auth.departmentUserIds,
          isDepartmentManager: auth.isDepartmentManager,
          permissions: auth.permissions,
          isPlatformAdmin: isDesktopEdition() ? false : auth.isPlatformAdmin,
          subscription,
        },
        workspaces: userWorkspaces,
        state: redactWorkspaceStateForAuth(
          rawState,
          subscription.hasCloudPanelAccess ? auth.permissions : [],
          {
            userId: auth.userId,
            dataScope: auth.dataScope,
            departmentUserIds: auth.departmentUserIds,
          },
        ),
      });
    } catch (err) {
      console.error('Session hydrate error:', err);
      res.status(500).json({ error: 'Unable to restore session.' });
    }
  });

  app.get(
    '/api/auth/entitlement',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const auth = req.auth!;
        const subscription = await getUserEffectiveSubscription(
          auth.userId,
          auth.organizationId,
        );
        res.json({ subscription });
      } catch (err) {
        console.error('Entitlement lookup error:', err);
        res.status(500).json({ error: 'Unable to check subscription entitlement.' });
      }
    },
  );

  app.post('/api/auth/forgot-password', loginRateLimit, async (req, res) => {
    const parsed = z.object({ email: z.string().trim().email().max(180) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    try {
      const result = await requestPublicPasswordReset(
        parsed.data.email,
        getClientIp(req),
        getOriginUrl(req),
      );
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

  app.get(
    '/api/account/gdpr-export',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const payload = await exportUserGdprData(req.auth!);
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="brandyar-gdpr-export-${new Date().toISOString().slice(0, 10)}.json"`,
        );
        res.json(payload);
      } catch (err) {
        console.error('GDPR export error:', err);
        res.status(500).json({ error: 'Unable to export GDPR account data.' });
      }
    },
  );

  app.post(
    '/api/account/gdpr-delete',
    requireAuth,
    passwordRateLimit,
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          password: z.string().min(1).max(128),
          confirmation: z.literal('DELETE'),
        })
        .safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({
          error: 'Current password and exact confirmation word "DELETE" are required.',
        });
        return;
      }
      try {
        await deleteUserAccountGdpr(req.auth!, parsed.data, getClientIp(req));
        clearSessionCookie(req, res);
        res.json({ ok: true });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to delete account.';
        res.status(400).json({ error: msg });
      }
    },
  );
}
