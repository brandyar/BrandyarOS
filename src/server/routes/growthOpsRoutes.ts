import type express from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../auth.ts';
import { recordAuditLog } from '../platformService.ts';
import { hasEffectivePermission, requirePermission } from '../rbac.ts';
import {
  exportWorkspaceBackupSnapshot,
  getWorkspaceState,
  seedWorkspaceData,
  toggleAutomationRecord,
} from '../workspaceService.ts';
import {
  createFolderRecord,
  deleteFolderRecord,
  deleteWorkspaceFile,
  listWorkspaceFolders,
  readFileForDownload,
  renameFolderRecord,
  updateFileMetadata,
  uploadFileNewVersion,
  uploadWorkspaceFile,
} from '../filesService.ts';
import {
  getNotificationPreferences,
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  updateNotificationPreferences,
} from '../notificationsService.ts';
import {
  createCampaignRecord,
  createCustomAutomationRecord,
  createLeadFormRecord,
  deleteAutomationRecord,
  deleteCampaignRecord,
  deleteLeadFormRecord,
  getPublicLeadFormBySlug,
  submitPublicLeadForm,
  testRunAutomationRecord,
  toggleLeadFormRecord,
  updateCampaignRecord,
  updateCustomAutomationRecord,
  updateLeadFormRecord,
} from '../growthAndOpsService.ts';
import {
  exportWorkspaceCsv,
  importWorkspaceCsv,
  type CsvExportResource,
} from '../csvAndRecoveryService.ts';
import type {
  AutomationActionType,
  LinkedEntityType,
  ModuleId,
  PartySource,
} from '../../types/os.ts';
import { getClientIp, inviteRateLimit } from './shared.ts';

const resetWorkspaceSchema = z.object({
  includeDemoData: z.boolean().default(true),
});

const createFolderSchema = z.object({
  name: z.string().trim().min(1).max(100),
  parentId: z.string().trim().max(80).nullable().optional(),
});

const renameFolderSchema = z.object({
  name: z.string().trim().min(1).max(100),
});

const uploadFileSchema = z.object({
  name: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().max(120).default('application/octet-stream'),
  base64Content: z.string().min(1).max(15_000_000),
  folderId: z.string().trim().max(80).nullable().optional(),
  linkedEntityType: z
    .enum(['party', 'project', 'order', 'invoice'])
    .nullable()
    .optional(),
  linkedEntityId: z.string().trim().max(80).nullable().optional(),
  changeNote: z.string().trim().max(300).optional(),
});

const uploadFileVersionSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  mimeType: z.string().trim().max(120).default('application/octet-stream'),
  base64Content: z.string().min(1).max(15_000_000),
  changeNote: z.string().trim().max(300).optional(),
});

const updateFileMetaSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  folderId: z.string().trim().max(80).nullable().optional(),
  linkedEntityType: z
    .enum(['party', 'project', 'order', 'invoice'])
    .nullable()
    .optional(),
  linkedEntityId: z.string().trim().max(80).nullable().optional(),
});

const notificationPreferencesSchema = z.object({
  inAppCrm: z.boolean().optional(),
  inAppSales: z.boolean().optional(),
  inAppProjects: z.boolean().optional(),
  inAppFinance: z.boolean().optional(),
  inAppFiles: z.boolean().optional(),
  inAppSystem: z.boolean().optional(),
  emailDigestEnabled: z.boolean().optional(),
});

const csvExportResourceSchema = z.enum([
  'parties',
  'catalog',
  'orders',
  'invoices',
  'vendor_bills',
  'expenses',
  'ledger',
]);

export function registerGrowthOpsRoutes(app: express.Express) {
  // --- Public Lead Capture Forms ---
  app.get('/api/public/lead-forms/:slug', inviteRateLimit, async (req, res) => {
    try {
      const form = await getPublicLeadFormBySlug(String(req.params.slug));
      res.json(form);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Lead form not found or inactive.';
      res.status(404).json({ error: msg });
    }
  });

  app.post('/api/public/lead-forms/:slug', inviteRateLimit, async (req, res) => {
    const parsed = z
      .object({
        name: z.string().trim().min(2).max(140),
        company: z.string().trim().max(160).optional(),
        email: z.string().trim().email().max(180),
        phone: z.string().trim().max(40).optional(),
        city: z.string().trim().max(80).optional(),
        notes: z.string().trim().max(800).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete the required name and email fields.' });
      return;
    }
    try {
      const result = await submitPublicLeadForm(String(req.params.slug), parsed.data);
      res.status(201).json(result);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to submit lead form.';
      res.status(400).json({ error: msg });
    }
  });

  // --- Workflow Automations ---
  app.post(
    '/api/workspace/automations/:ruleId/toggle',
    requireAuth,
    requirePermission('automation:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await toggleAutomationRecord(
          req.auth!.workspaceId,
          String(req.params.ruleId),
        );
        res.json({ state });
      } catch (err) {
        console.error('Toggle automation error:', err);
        res.status(400).json({ error: 'Failed to toggle automation.' });
      }
    },
  );

  app.post(
    '/api/workspace/automations',
    requireAuth,
    requirePermission('automation:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          nameFa: z.string().trim().min(2).max(160),
          nameEn: z.string().trim().min(2).max(160),
          triggerEvent: z.enum([
            'order.confirmed',
            'deal.won',
            'invoice.paid',
            'stock.low',
            'lead.captured',
          ]),
          actionType: z.enum(['create_notification', 'create_task', 'webhook', 'ai_agent']),
          targetModule: z
            .enum([
              'crm',
              'sales',
              'inventory',
              'projects',
              'finance',
              'automation',
              'hr',
              'marketing',
              'website',
            ])
            .default('automation'),
          conditionLabelFa: z.string().trim().max(200).optional(),
          conditionLabelEn: z.string().trim().max(200).optional(),
          actionLabelFa: z.string().trim().max(200).optional(),
          actionLabelEn: z.string().trim().max(200).optional(),
          actionConfig: z.record(z.string(), z.unknown()).default({}),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid automation rule payload.' });
        return;
      }
      try {
        const state = await createCustomAutomationRecord(
          req.auth!,
          {
            ...parsed.data,
            actionType: parsed.data.actionType as Exclude<AutomationActionType, 'builtin'>,
            targetModule: parsed.data.targetModule as ModuleId,
          },
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create automation rule.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/automations/:ruleId',
    requireAuth,
    requirePermission('automation:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          nameFa: z.string().trim().min(2).max(160).optional(),
          nameEn: z.string().trim().min(2).max(160).optional(),
          triggerEvent: z
            .enum([
              'order.confirmed',
              'deal.won',
              'invoice.paid',
              'stock.low',
              'lead.captured',
            ])
            .optional(),
          actionType: z
            .enum(['create_notification', 'create_task', 'webhook', 'ai_agent'])
            .optional(),
          targetModule: z
            .enum([
              'crm',
              'sales',
              'inventory',
              'projects',
              'finance',
              'automation',
              'hr',
              'marketing',
              'website',
            ])
            .optional(),
          conditionLabelFa: z.string().trim().max(200).optional(),
          conditionLabelEn: z.string().trim().max(200).optional(),
          actionLabelFa: z.string().trim().max(200).optional(),
          actionLabelEn: z.string().trim().max(200).optional(),
          actionConfig: z.record(z.string(), z.unknown()).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid automation update payload.' });
        return;
      }
      try {
        const state = await updateCustomAutomationRecord(
          req.auth!,
          String(req.params.ruleId),
          {
            ...parsed.data,
            actionType: parsed.data.actionType as
              | Exclude<AutomationActionType, 'builtin'>
              | undefined,
            targetModule: parsed.data.targetModule as ModuleId | undefined,
          },
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update automation rule.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/automations/:ruleId',
    requireAuth,
    requirePermission('automation:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteAutomationRecord(
          req.auth!,
          String(req.params.ruleId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to delete automation rule.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/automations/:ruleId/test',
    requireAuth,
    requirePermission('automation:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await testRunAutomationRecord(
          req.auth!,
          String(req.params.ruleId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to test automation rule.';
        res.status(400).json({ error: msg });
      }
    },
  );

  // --- Marketing: Campaigns & Lead Capture Forms ---
  app.post(
    '/api/workspace/marketing/campaigns',
    requireAuth,
    requirePermission('crm:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          nameFa: z.string().trim().min(2).max(160),
          nameEn: z.string().trim().min(2).max(160),
          channelFa: z.string().trim().min(2).max(120),
          channelEn: z.string().trim().min(2).max(120),
          audienceFa: z.string().trim().min(2).max(160),
          audienceEn: z.string().trim().min(2).max(160),
          sentCount: z.number().int().min(0).max(10_000_000).optional(),
          conversionRate: z.number().finite().min(0).max(100).optional(),
          status: z.enum(['active', 'scheduled', 'completed']).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid campaign fields.' });
        return;
      }
      try {
        const state = await createCampaignRecord(req.auth!, parsed.data, getClientIp(req));
        res.status(201).json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to create campaign.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/marketing/campaigns/:campaignId',
    requireAuth,
    requirePermission('crm:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          nameFa: z.string().trim().min(2).max(160).optional(),
          nameEn: z.string().trim().min(2).max(160).optional(),
          channelFa: z.string().trim().min(2).max(120).optional(),
          channelEn: z.string().trim().min(2).max(120).optional(),
          audienceFa: z.string().trim().min(2).max(160).optional(),
          audienceEn: z.string().trim().min(2).max(160).optional(),
          status: z.enum(['active', 'scheduled', 'completed']).optional(),
          sentCount: z.number().int().min(0).max(10_000_000).optional(),
          conversionRate: z.number().finite().min(0).max(100).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid campaign update fields.' });
        return;
      }
      try {
        const state = await updateCampaignRecord(
          req.auth!,
          String(req.params.campaignId),
          parsed.data,
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to update campaign.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/marketing/campaigns/:campaignId',
    requireAuth,
    requirePermission('crm:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteCampaignRecord(
          req.auth!,
          String(req.params.campaignId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete campaign.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/marketing/lead-forms',
    requireAuth,
    requirePermission('crm:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          titleFa: z.string().trim().min(2).max(160),
          titleEn: z.string().trim().min(2).max(160),
          description: z.string().trim().max(500).optional(),
          defaultSource: z
            .enum(['direct', 'inbound', 'referral', 'campaign', 'partner'])
            .optional(),
          campaignId: z.string().trim().max(80).optional(),
          slug: z.string().trim().max(60).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid lead capture form fields.' });
        return;
      }
      try {
        const state = await createLeadFormRecord(
          req.auth!,
          {
            ...parsed.data,
            defaultSource: parsed.data.defaultSource as PartySource | undefined,
          },
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to create lead form.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/marketing/lead-forms/:formId/toggle',
    requireAuth,
    requirePermission('crm:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await toggleLeadFormRecord(
          req.auth!,
          String(req.params.formId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to toggle lead form.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/marketing/lead-forms/:formId',
    requireAuth,
    requirePermission('crm:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          titleFa: z.string().trim().min(2).max(160).optional(),
          titleEn: z.string().trim().min(2).max(160).optional(),
          description: z.string().trim().max(500).nullable().optional(),
          defaultSource: z
            .enum(['direct', 'inbound', 'referral', 'campaign', 'partner'])
            .optional(),
          campaignId: z.string().trim().max(80).nullable().optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid lead form update fields.' });
        return;
      }
      try {
        const state = await updateLeadFormRecord(
          req.auth!,
          String(req.params.formId),
          {
            ...parsed.data,
            defaultSource: parsed.data.defaultSource as PartySource | undefined,
          },
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to update lead form.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/marketing/lead-forms/:formId',
    requireAuth,
    requirePermission('crm:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteLeadFormRecord(
          req.auth!,
          String(req.params.formId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete lead form.';
        res.status(400).json({ error: msg });
      }
    },
  );

  // --- CSV Export & Bulk Import ---
  app.get(
    '/api/workspace/export/csv/:resource',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const parsed = csvExportResourceSchema.safeParse(req.params.resource);
      if (!parsed.success) {
        res.status(400).json({ error: 'Unsupported CSV export resource.' });
        return;
      }
      try {
        const result = await exportWorkspaceCsv(
          req.auth!,
          parsed.data as CsvExportResource,
        );
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${result.filename}"`,
        );
        res.setHeader('Cache-Control', 'private, no-store');
        res.send(result.csv);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to export CSV.';
        const statusCode = msg.toLowerCase().includes('insufficient permissions')
          ? 403
          : 400;
        res.status(statusCode).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/import/csv/:resource',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const parsedRes = z.enum(['parties', 'catalog']).safeParse(req.params.resource);
      if (!parsedRes.success) {
        res.status(400).json({ error: 'CSV import is supported for parties and catalog.' });
        return;
      }
      const requiredPerm = parsedRes.data === 'parties' ? 'crm:write' : 'inventory:write';
      if (!hasEffectivePermission(req.auth!, requiredPerm)) {
        res.status(403).json({
          error: `Insufficient permissions: requires ${requiredPerm}.`,
        });
        return;
      }
      const parsedBody = z
        .object({ csvText: z.string().min(3).max(1_000_000) })
        .safeParse(req.body);
      if (!parsedBody.success) {
        res.status(400).json({ error: 'Invalid CSV text payload.' });
        return;
      }
      try {
        const result = await importWorkspaceCsv(
          req.auth!,
          parsedRes.data,
          parsedBody.data.csvText,
          getClientIp(req),
        );
        const state = await getWorkspaceState(req.auth!.workspaceId);
        res.status(201).json({ result, state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to import CSV.';
        res.status(400).json({ error: msg });
      }
    },
  );

  // --- Document & File Management ---
  app.get(
    '/api/workspace/folders',
    requireAuth,
    requirePermission('files:read'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const folders = await listWorkspaceFolders(req.auth!.workspaceId);
        res.json({ folders });
      } catch (err) {
        console.error('List folders error:', err);
        res.status(500).json({ error: 'Failed to load folders.' });
      }
    },
  );

  app.post(
    '/api/workspace/folders',
    requireAuth,
    requirePermission('files:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createFolderSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid folder name.' });
        return;
      }
      try {
        const folders = await createFolderRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json({ folders });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create folder.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/folders/:folderId',
    requireAuth,
    requirePermission('files:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = renameFolderSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid folder name.' });
        return;
      }
      try {
        const folders = await renameFolderRecord(
          req.auth!,
          String(req.params.folderId),
          parsed.data.name,
          getClientIp(req),
        );
        res.json({ folders });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to rename folder.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/folders/:folderId',
    requireAuth,
    requirePermission('files:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const folders = await deleteFolderRecord(
          req.auth!,
          String(req.params.folderId),
          getClientIp(req),
        );
        res.json({ folders });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to delete folder.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/files',
    requireAuth,
    requirePermission('files:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = uploadFileSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid file upload payload.' });
        return;
      }
      try {
        const file = await uploadWorkspaceFile(
          req.auth!,
          {
            ...parsed.data,
            linkedEntityType: (parsed.data.linkedEntityType ?? null) as
              | LinkedEntityType
              | null,
          },
          getClientIp(req),
        );
        res.status(201).json({ file });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to upload file.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/files/:fileId/versions',
    requireAuth,
    requirePermission('files:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = uploadFileVersionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid file version payload.' });
        return;
      }
      try {
        const file = await uploadFileNewVersion(
          req.auth!,
          String(req.params.fileId),
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json({ file });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to upload new version.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/files/:fileId',
    requireAuth,
    requirePermission('files:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = updateFileMetaSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid file metadata payload.' });
        return;
      }
      try {
        const file = await updateFileMetadata(
          req.auth!,
          String(req.params.fileId),
          {
            ...parsed.data,
            linkedEntityType:
              parsed.data.linkedEntityType !== undefined
                ? (parsed.data.linkedEntityType as LinkedEntityType | null)
                : undefined,
          },
          getClientIp(req),
        );
        res.json({ file });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update file.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/files/:fileId',
    requireAuth,
    requirePermission('files:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        await deleteWorkspaceFile(
          req.auth!,
          String(req.params.fileId),
          getClientIp(req),
        );
        res.json({ ok: true });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to delete file.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.get(
    '/api/workspace/files/:fileId/download',
    requireAuth,
    requirePermission('files:read'),
    async (req: AuthenticatedRequest, res) => {
      const versionRaw = req.query.version ? Number(req.query.version) : undefined;
      const inlineRequested = req.query.inline === '1';
      try {
        const payload = await readFileForDownload(
          req.auth!,
          String(req.params.fileId),
          Number.isFinite(versionRaw) ? versionRaw : undefined,
        );
        const disposition =
          inlineRequested && payload.inlineSafe ? 'inline' : 'attachment';
        const encodedName = encodeURIComponent(payload.fileName);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Type', payload.mimeType);
        res.setHeader(
          'Content-Disposition',
          `${disposition}; filename="document"; filename*=UTF-8''${encodedName}`,
        );
        res.setHeader('Cache-Control', 'private, no-store');
        res.send(payload.buffer);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to read file.';
        res.status(404).json({ error: msg });
      }
    },
  );

  // --- Central Notification Center ---
  app.get(
    '/api/workspace/notifications/unread-count',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const unreadCount = await getUnreadNotificationCount(req.auth!);
        res.json({ unreadCount });
      } catch (err) {
        console.error('Unread count error:', err);
        res.status(500).json({ error: 'Failed to load unread count.' });
      }
    },
  );

  app.get(
    '/api/workspace/notifications',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const page = Number(req.query.page ?? 1);
      const pageSize = Number(req.query.pageSize ?? 15);
      const unreadOnly = req.query.unreadOnly === '1' || req.query.unreadOnly === 'true';
      try {
        const data = await listNotifications(req.auth!, {
          page: Number.isFinite(page) ? page : 1,
          pageSize: Number.isFinite(pageSize) ? pageSize : 15,
          unreadOnly,
        });
        res.json(data);
      } catch (err) {
        console.error('List notifications error:', err);
        res.status(500).json({ error: 'Failed to load notifications.' });
      }
    },
  );

  app.post(
    '/api/workspace/notifications/:notificationId/read',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const data = await markNotificationRead(
          req.auth!,
          String(req.params.notificationId),
        );
        res.json(data);
      } catch (err) {
        console.error('Mark notification read error:', err);
        res.status(500).json({ error: 'Failed to mark notification as read.' });
      }
    },
  );

  app.post(
    '/api/workspace/notifications/read-all',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const data = await markAllNotificationsRead(req.auth!);
        res.json(data);
      } catch (err) {
        console.error('Mark all notifications read error:', err);
        res.status(500).json({ error: 'Failed to mark notifications as read.' });
      }
    },
  );

  app.get(
    '/api/workspace/notifications/preferences',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const preferences = await getNotificationPreferences(req.auth!);
        res.json({ preferences });
      } catch (err) {
        console.error('Get notification preferences error:', err);
        res.status(500).json({ error: 'Failed to load notification preferences.' });
      }
    },
  );

  app.patch(
    '/api/workspace/notifications/preferences',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const parsed = notificationPreferencesSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid notification preferences.' });
        return;
      }
      try {
        const preferences = await updateNotificationPreferences(
          req.auth!,
          parsed.data,
        );
        res.json({ preferences });
      } catch (err) {
        console.error('Update notification preferences error:', err);
        res.status(500).json({ error: 'Failed to update notification preferences.' });
      }
    },
  );

  // --- Workspace Backup & Reset ---
  app.get(
    '/api/workspace/backup',
    requireAuth,
    requirePermission('settings:manage'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const snapshot = await exportWorkspaceBackupSnapshot(req.auth!);
        await recordAuditLog({
          organizationId: req.auth!.organizationId,
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorEmail: req.auth!.email,
          actorName: req.auth!.fullName,
          action: 'workspace.backup.exported',
          entityType: 'workspace',
          entityId: req.auth!.workspaceId,
          ipAddress: getClientIp(req),
        });
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="brandyar-backup-${req.auth!.workspaceId}.json"`,
        );
        res.json(snapshot);
      } catch (err) {
        console.error('Export workspace backup error:', err);
        res.status(500).json({ error: 'Failed to export workspace backup.' });
      }
    },
  );

  app.post(
    '/api/workspace/reset',
    requireAuth,
    requirePermission('settings:manage'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = resetWorkspaceSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid workspace reset parameters.' });
        return;
      }
      try {
        const current = await getWorkspaceState(req.auth!.workspaceId);
        await seedWorkspaceData(req.auth!.workspaceId, {
          nameFa: current.config.name.fa,
          nameEn: current.config.name.en,
          preset: current.config.locale === 'fa' ? 'iran' : 'global',
          skipWorkspaceInsert: true,
          includeDemoData: parsed.data.includeDemoData,
        });
        await recordAuditLog({
          organizationId: req.auth!.organizationId,
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorEmail: req.auth!.email,
          actorName: req.auth!.fullName,
          action: parsed.data.includeDemoData
            ? 'workspace.data.reset_demo'
            : 'workspace.data.reset_clean',
          entityType: 'workspace',
          entityId: req.auth!.workspaceId,
          afterJson: { includeDemoData: parsed.data.includeDemoData },
          ipAddress: getClientIp(req),
        });
        const state = await getWorkspaceState(req.auth!.workspaceId);
        res.json({ state });
      } catch (err) {
        console.error('Reset workspace error:', err);
        res.status(500).json({ error: 'Failed to reset workspace data.' });
      }
    },
  );
}
