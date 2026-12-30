import type express from 'express';
import { z } from 'zod';
import {
  requireAuth,
  requirePlatformAdmin,
  type AuthenticatedRequest,
} from '../auth.ts';
import {
  adminCreateUserAccount,
  adminProvisionOrganization,
  adminUpdateOrganizationSubscription,
  adminUpdateUserAccount,
  getPlatformAdminOverview,
  getPlatformReadinessReport,
  queryAuditLogsPaginated,
  recordAuditLog,
  updatePlatformSettings,
} from '../platformService.ts';
import { seedShowcaseDemoForOrganization } from '../showcaseDemoService.ts';
import { requirePermission } from '../rbac.ts';
import {
  createPlatformLanguage,
  deletePlatformLanguage,
  listAllPlatformLanguages,
  updatePlatformLanguage,
} from '../languageService.ts';
import {
  authenticateApiKeyToken,
  createWorkspaceApiKey,
  DELEGATABLE_API_KEY_PERMISSIONS,
  listWorkspaceApiKeys,
  revokeWorkspaceApiKey,
} from '../apiKeyService.ts';
import {
  handleMcpJsonRpc,
  type JsonRpcRequest,
  type JsonRpcResponse,
} from '../mcpService.ts';
import { issuePasswordResetLinkAdmin } from '../csvAndRecoveryService.ts';
import {
  getPlatformEmailSettings,
  sendPlatformTestEmail,
  updatePlatformEmailSettings,
} from '../emailService.ts';
import type { PermissionKey } from '../../types/os.ts';
import { getClientIp, getOriginUrl } from './shared.ts';

const createApiKeySchema = z.object({
  name: z.string().trim().min(2).max(120),
  scopes: z.array(z.string().trim().min(1).max(60)).min(1).max(30),
  expiresInDays: z.number().int().min(1).max(730).nullable().optional(),
  rateLimitPerMin: z.number().int().min(1).max(300).default(60),
  allowSensitiveActions: z.boolean().default(false),
});

const jsonRpcSingleSchema = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.string(), z.number(), z.null()]).optional(),
  method: z.string().min(1).max(120),
  params: z.record(z.string(), z.unknown()).optional(),
});

const optionalDesktopHttpUrl = z
  .string()
  .trim()
  .max(1000)
  .refine(
    (v) => {
      if (v === '') return true;
      try {
        const u = new URL(v);
        return u.protocol === 'https:' || u.protocol === 'http:';
      } catch {
        return false;
      }
    },
    { message: 'Installer link must be a valid http:// or https:// URL.' },
  );

const platformSettingsSchema = z.object({
  instanceNameFa: z.string().trim().min(2).max(120).optional(),
  instanceNameEn: z.string().trim().min(2).max(120).optional(),
  deploymentMode: z.enum(['self_hosted', 'cloud']).optional(),
  allowPublicRegistration: z.boolean().optional(),
  inviteDeliveryMode: z.enum(['link_only', 'smtp_optional']).optional(),
  desktopDownloads: z
    .object({
      version: z.string().trim().max(40).optional(),
      releasesUrl: optionalDesktopHttpUrl.optional(),
      windowsUrl: optionalDesktopHttpUrl.optional(),
      macArmUrl: optionalDesktopHttpUrl.optional(),
      macIntelUrl: optionalDesktopHttpUrl.optional(),
      linuxUrl: optionalDesktopHttpUrl.optional(),
    })
    .optional(),
});

const platformEmailSettingsSchema = z.object({
  enabled: z.boolean().optional(),
  provider: z.enum(['sender', 'resend', 'brevo', 'smtp']).optional(),
  fromName: z.string().trim().min(1).max(120).optional(),
  fromEmail: z
    .string()
    .trim()
    .max(180)
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
      message: 'Invalid sender email address.',
    })
    .optional(),
  replyToEmail: z
    .string()
    .trim()
    .max(180)
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
      message: 'Invalid reply-to email address.',
    })
    .nullable()
    .optional(),
  apiKey: z.string().trim().max(500).optional(),
  clearApiKey: z.boolean().optional(),
  smtpHost: z.string().trim().max(253).nullable().optional(),
  smtpPort: z.number().int().min(1).max(65535).optional(),
  smtpSecure: z.boolean().optional(),
  smtpUser: z.string().trim().max(180).nullable().optional(),
  smtpPass: z.string().max(300).optional(),
  clearSmtpPass: z.boolean().optional(),
});

const platformTestEmailSchema = z.object({
  toEmail: z.string().trim().email().max(180),
});

const platformUserUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  status: z.enum(['active', 'suspended']).optional(),
  isPlatformAdmin: z.boolean().optional(),
  subscriptionPlan: z.enum(['free', 'pro', 'enterprise']).optional(),
  subscriptionStatus: z.enum(['active', 'trial', 'expired', 'cancelled']).optional(),
  subscriptionExpiresAt: z.string().max(40).nullable().optional(),
  desktopOnlineAccess: z.boolean().optional(),
  maxSeatsOverride: z.number().int().min(1).max(1000).nullable().optional(),
  subscriptionNotes: z.string().max(500).nullable().optional(),
});

const platformUserCreateSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180),
  password: z.string().min(8).max(128),
  organizationName: z.string().trim().min(2).max(140).optional(),
  workspaceName: z.string().trim().min(2).max(140).optional(),
  preset: z.enum(['iran', 'global']).default('iran'),
  includeDemoData: z.boolean().default(false),
  isPlatformAdmin: z.boolean().default(false),
  subscriptionPlan: z.enum(['free', 'pro', 'enterprise']).default('free'),
  subscriptionStatus: z
    .enum(['active', 'trial', 'expired', 'cancelled'])
    .default('active'),
  subscriptionExpiresAt: z.string().max(40).nullable().optional(),
  desktopOnlineAccess: z.boolean().optional(),
  maxSeatsOverride: z.number().int().min(1).max(1000).nullable().optional(),
  subscriptionNotes: z.string().max(500).nullable().optional(),
});

const platformOrgSubscriptionUpdateSchema = z.object({
  status: z.enum(['active', 'suspended']).optional(),
  subscriptionPlan: z.enum(['free', 'pro', 'enterprise']).optional(),
  subscriptionStatus: z.enum(['active', 'trial', 'expired', 'cancelled']).optional(),
  subscriptionExpiresAt: z.string().max(40).nullable().optional(),
  maxSeats: z.number().int().min(1).max(1000).optional(),
  applyToMembers: z.boolean().default(false),
});

const platformOrgCreateSchema = z.object({
  organizationName: z.string().trim().min(2).max(140),
  workspaceName: z.string().trim().min(2).max(140),
  ownerEmail: z.string().trim().email().max(180),
  preset: z.enum(['iran', 'global']).default('iran'),
  includeDemoData: z.boolean().default(true),
});

const platformLanguageCreateSchema = z.object({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z]{2,8}(-[a-z0-9]{2,4})?$/),
  nameNative: z.string().trim().min(1).max(80),
  nameEn: z.string().trim().min(1).max(80),
  direction: z.enum(['rtl', 'ltr']),
  defaultCalendar: z.enum(['jalali', 'gregorian']).default('gregorian'),
  enabled: z.boolean().default(true),
  translations: z.record(z.string(), z.string().max(500)).optional(),
});

const platformLanguageUpdateSchema = z.object({
  nameNative: z.string().trim().min(1).max(80).optional(),
  nameEn: z.string().trim().min(1).max(80).optional(),
  direction: z.enum(['rtl', 'ltr']).optional(),
  defaultCalendar: z.enum(['jalali', 'gregorian']).optional(),
  enabled: z.boolean().optional(),
  translations: z.record(z.string(), z.string().max(500)).optional(),
});

export function registerPlatformMcpRoutes(app: express.Express) {
  // --- Scoped API Keys & Streamable HTTP MCP Server ---
  app.get(
    '/api/workspace/api-keys',
    requireAuth,
    requirePermission('settings:manage'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const apiKeys = await listWorkspaceApiKeys(req.auth!.workspaceId);
        res.json({
          apiKeys,
          availableScopes: DELEGATABLE_API_KEY_PERMISSIONS.filter((p) =>
            req.auth!.permissions.includes(p),
          ),
        });
      } catch (err) {
        console.error('List API keys error:', err);
        res.status(500).json({ error: 'Failed to load workspace API keys.' });
      }
    },
  );

  app.post(
    '/api/workspace/api-keys',
    requireAuth,
    requirePermission('settings:manage'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createApiKeySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid API key configuration.' });
        return;
      }
      try {
        const result = await createWorkspaceApiKey(
          req.auth!,
          {
            name: parsed.data.name,
            scopes: parsed.data.scopes as PermissionKey[],
            expiresInDays: parsed.data.expiresInDays ?? null,
            rateLimitPerMin: parsed.data.rateLimitPerMin,
            allowSensitiveActions: parsed.data.allowSensitiveActions,
          },
          getClientIp(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to issue API key.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/api-keys/:keyId',
    requireAuth,
    requirePermission('settings:manage'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const apiKeys = await revokeWorkspaceApiKey(
          req.auth!,
          String(req.params.keyId),
          getClientIp(req),
        );
        res.json({ apiKeys });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to revoke API key.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.get('/api/mcp', (_req, res) => {
    res.status(405).json({
      error:
        'Use HTTP POST with Bearer API Key authentication (byk_...) for MCP JSON-RPC 2.0 requests.',
    });
  });

  app.post('/api/mcp', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        jsonrpc: '2.0',
        id: null,
        error: {
          code: -32001,
          message: 'Missing Bearer API key in Authorization header.',
        },
      });
      return;
    }

    const rawKey = authHeader.slice('Bearer '.length).trim();
    const authResult = await authenticateApiKeyToken(rawKey, getClientIp(req));
    if (!authResult.ok) {
      if (authResult.retryAfterSec) {
        res.setHeader('Retry-After', String(authResult.retryAfterSec));
      }
      res.status(authResult.status).json({
        jsonrpc: '2.0',
        id: null,
        error: {
          code: authResult.status === 429 ? -32029 : -32001,
          message: authResult.error,
        },
      });
      return;
    }

    const body = req.body;
    res.setHeader('Cache-Control', 'no-store');

    if (Array.isArray(body)) {
      if (body.length === 0 || body.length > 20) {
        res.status(400).json({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32600, message: 'Invalid JSON-RPC batch size.' },
        });
        return;
      }
      const responses: JsonRpcResponse[] = [];
      for (const item of body) {
        const parsedItem = jsonRpcSingleSchema.safeParse(item);
        if (!parsedItem.success) {
          responses.push({
            jsonrpc: '2.0',
            id: null,
            error: { code: -32600, message: 'Invalid JSON-RPC request object.' },
          });
          continue;
        }
        const reply = await handleMcpJsonRpc(
          authResult.context,
          parsedItem.data as JsonRpcRequest,
        );
        if (reply) responses.push(reply);
      }
      if (responses.length === 0) {
        res.status(202).end();
        return;
      }
      res.json(responses);
      return;
    }

    const parsed = jsonRpcSingleSchema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request.' },
      });
      return;
    }

    const reply = await handleMcpJsonRpc(
      authResult.context,
      parsed.data as JsonRpcRequest,
    );
    if (!reply) {
      res.status(202).end();
      return;
    }
    res.json(reply);
  });

  // --- Platform Super Admin Control Plane ---
  app.get(
    '/api/platform/readiness',
    requireAuth,
    requirePlatformAdmin,
    async (_req, res) => {
      try {
        const report = await getPlatformReadinessReport();
        res.json(report);
      } catch (err) {
        console.error('Platform readiness error:', err);
        res.status(500).json({ error: 'Failed to inspect server readiness.' });
      }
    },
  );

  app.get(
    '/api/platform/overview',
    requireAuth,
    requirePlatformAdmin,
    async (_req, res) => {
      try {
        const overview = await getPlatformAdminOverview();
        res.json(overview);
      } catch (err) {
        console.error('Platform overview error:', err);
        res.status(500).json({ error: 'Failed to load platform administration.' });
      }
    },
  );

  app.get(
    '/api/platform/audit-logs',
    requireAuth,
    requirePlatformAdmin,
    async (req, res) => {
      try {
        const page = Number(req.query.page) || 1;
        const pageSize = Number(req.query.pageSize) || 25;
        const q = typeof req.query.q === 'string' ? req.query.q : '';
        const actorTypeRaw =
          typeof req.query.actorType === 'string' ? req.query.actorType : 'all';
        const actorType =
          actorTypeRaw === 'USER' || actorTypeRaw === 'MCP_AGENT'
            ? actorTypeRaw
            : 'all';
        const entityType =
          typeof req.query.entityType === 'string' ? req.query.entityType : '';
        const workspaceId =
          typeof req.query.workspaceId === 'string' && req.query.workspaceId.trim()
            ? req.query.workspaceId.trim()
            : null;
        const result = await queryAuditLogsPaginated({
          workspaceId,
          page,
          pageSize,
          q,
          actorType,
          entityType,
        });
        res.json(result);
      } catch (err) {
        console.error('Platform audit logs fetch error:', err);
        res.status(500).json({ error: 'Failed to load global audit logs.' });
      }
    },
  );

  app.patch(
    '/api/platform/settings',
    requireAuth,
    requirePlatformAdmin,
    async (req: AuthenticatedRequest, res) => {
      const parsed = platformSettingsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid platform settings payload.' });
        return;
      }
      try {
        const overview = await updatePlatformSettings(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        console.error('Platform settings update error:', err);
        res.status(500).json({ error: 'Failed to update platform settings.' });
      }
    },
  );

  app.post(
    '/api/platform/users',
    requireAuth,
    requirePlatformAdmin,
    async (req: AuthenticatedRequest, res) => {
      const parsed = platformUserCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid user details. Password must be at least 8 characters.' });
        return;
      }
      try {
        const overview = await adminCreateUserAccount(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json(overview);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create user account.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/platform/users/:userId',
    requireAuth,
    requirePlatformAdmin,
    async (req: AuthenticatedRequest, res) => {
      const parsed = platformUserUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid user update fields.' });
        return;
      }
      try {
        const overview = await adminUpdateUserAccount(
          req.auth!,
          String(req.params.userId),
          parsed.data,
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update user account.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/platform/users/:userId/reset-link',
    requireAuth,
    requirePlatformAdmin,
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await issuePasswordResetLinkAdmin(
          req.auth!,
          String(req.params.userId),
          getOriginUrl(req),
          getClientIp(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to issue password reset link.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/platform/organizations',
    requireAuth,
    requirePlatformAdmin,
    async (req: AuthenticatedRequest, res) => {
      const parsed = platformOrgCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid organization fields.' });
        return;
      }
      try {
        const result = await adminProvisionOrganization(
          req.auth!,
          parsed.data,
          getClientIp(req),
          getOriginUrl(req),
        );
        res.status(201).json(result);
      } catch (err) {
        console.error('Provision organization error:', err);
        res.status(500).json({ error: 'Failed to provision organization.' });
      }
    },
  );

  app.patch(
    '/api/platform/organizations/:orgId/subscription',
    requireAuth,
    requirePlatformAdmin,
    async (req: AuthenticatedRequest, res) => {
      const parsed = platformOrgSubscriptionUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid organization subscription fields.' });
        return;
      }
      try {
        const overview = await adminUpdateOrganizationSubscription(
          req.auth!,
          String(req.params.orgId),
          parsed.data,
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to update organization subscription.';
        res.status(400).json({ error: msg });
      }
    },
  );

  const seedShowcaseSchema = z.object({
    locale: z.enum(['fa', 'en', 'it']),
  });

  app.post(
    '/api/platform/organizations/:orgId/seed-showcase',
    requireAuth,
    requirePlatformAdmin,
    async (req: AuthenticatedRequest, res) => {
      const parsed = seedShowcaseSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid showcase locale. Choose fa, en, or it.' });
        return;
      }
      const orgId = String(req.params.orgId || '').trim();
      if (!orgId || orgId.length > 120) {
        res.status(400).json({ error: 'Invalid organization ID.' });
        return;
      }
      try {
        const summary = await seedShowcaseDemoForOrganization(
          orgId,
          parsed.data.locale,
          req.auth!.fullName,
        );
        await recordAuditLog({
          organizationId: orgId,
          workspaceId: summary.workspaceId,
          actorUserId: req.auth!.userId,
          actorEmail: req.auth!.email,
          actorName: req.auth!.fullName,
          action: 'platform.organization.seed_showcase',
          entityType: 'organization',
          entityId: orgId,
          afterJson: {
            locale: parsed.data.locale,
            storeSlug: summary.storeSlug,
            counts: summary.counts,
          },
          ipAddress: getClientIp(req),
        });
        const overview = await getPlatformAdminOverview();
        res.json({ summary, overview });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to load showcase demo data.';
        const status = /not found/i.test(msg) ? 404 : 500;
        if (status === 500) {
          console.error('Seed showcase demo error:', err);
        }
        res.status(status).json({
          error: status === 404 ? msg : 'Failed to load showcase demo data.',
        });
      }
    },
  );

  // --- Platform Super Admin Languages & Translation Studio ---
  app.get(
    '/api/platform/languages',
    requireAuth,
    requirePlatformAdmin,
    async (_req, res) => {
      try {
        const languages = await listAllPlatformLanguages();
        res.json({ languages });
      } catch (err) {
        console.error('List platform languages error:', err);
        res.status(500).json({ error: 'Failed to load platform languages.' });
      }
    },
  );

  app.post(
    '/api/platform/languages',
    requireAuth,
    requirePlatformAdmin,
    async (req: AuthenticatedRequest, res) => {
      const parsed = platformLanguageCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error:
            'Invalid language details. Code must be 2-8 lowercase letters (e.g. ar, tr, de).',
        });
        return;
      }
      try {
        const languages = await createPlatformLanguage(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json({ languages });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create language.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/platform/languages/:code',
    requireAuth,
    requirePlatformAdmin,
    async (req: AuthenticatedRequest, res) => {
      const parsed = platformLanguageUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid language update payload.' });
        return;
      }
      try {
        const languages = await updatePlatformLanguage(
          req.auth!,
          String(req.params.code),
          parsed.data,
          getClientIp(req),
        );
        res.json({ languages });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update language.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/platform/languages/:code',
    requireAuth,
    requirePlatformAdmin,
    async (req: AuthenticatedRequest, res) => {
      try {
        const languages = await deletePlatformLanguage(
          req.auth!,
          String(req.params.code),
          getClientIp(req),
        );
        res.json({ languages });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to delete language.';
        res.status(400).json({ error: msg });
      }
    },
  );

  // --- Platform Super Admin Transactional Email Settings (Sender / Resend / Brevo / SMTP) ---
  app.get(
    '/api/platform/email',
    requireAuth,
    requirePlatformAdmin,
    async (_req, res) => {
      try {
        const settings = await getPlatformEmailSettings();
        res.json({ settings });
      } catch (err) {
        console.error('Load platform email settings error:', err);
        res.status(500).json({ error: 'Failed to load email service settings.' });
      }
    },
  );

  app.patch(
    '/api/platform/email',
    requireAuth,
    requirePlatformAdmin,
    async (req: AuthenticatedRequest, res) => {
      const parsed = platformEmailSettingsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error:
            parsed.error.issues[0]?.message ||
            'Invalid email service settings payload.',
        });
        return;
      }
      try {
        const settings = await updatePlatformEmailSettings(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.json({ settings });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to save email service settings.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/platform/email/test',
    requireAuth,
    requirePlatformAdmin,
    async (req: AuthenticatedRequest, res) => {
      const parsed = platformTestEmailSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please enter a valid recipient email address.' });
        return;
      }
      try {
        const result = await sendPlatformTestEmail(
          req.auth!,
          parsed.data.toEmail,
          getClientIp(req),
        );
        res.json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to send test email.';
        res.status(400).json({ error: msg });
      }
    },
  );
}
