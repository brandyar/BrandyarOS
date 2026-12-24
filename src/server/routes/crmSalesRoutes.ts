import type express from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../auth.ts';
import {
  createDirectWorkspaceMember,
  createWorkspaceInvitation,
  getUserEffectiveSubscription,
  getUserWorkspaces,
  getWorkspaceGovernance,
  queryAuditLogsPaginated,
  recordAuditLog,
  removeWorkspaceMember,
  revokeWorkspaceInvitation,
  syncWorkspaceMemberToHr,
  updateWorkspaceInvitation,
  updateWorkspaceMember,
} from '../platformService.ts';
import { searchWorkspaceGlobal } from '../accountAndSearchService.ts';
import { redactWorkspaceStateForAuth, requirePermission } from '../rbac.ts';
import {
  applyBusinessModePreset,
  cancelOrderTransactional,
  confirmOrderTransactional,
  convertLeadRecord,
  createOrderRecord,
  createPartyRecord,
  fulfillOrderTransactional,
  getWorkspaceState,
  markOrderPaidTransactional,
  returnOrderTransactional,
  toggleWorkspaceModule,
  updateDraftOrderRecord,
  updateWorkspaceSettings,
  updateWorkspaceUiConfig,
} from '../workspaceService.ts';
import {
  queryPaginatedRecords,
  type PaginatedResource,
} from '../recordsQueryService.ts';
import {
  convertDealToContract,
  convertDealToDraftOrder,
  convertDealToProject,
  convertDealToQuote,
  createDealRecord,
  createPartyNoteRecord,
  deleteDealRecord,
  findDuplicateParties,
  mergeDuplicateParties,
  updateDealRecord,
  updatePartyProfileRecord,
} from '../crmPipelineService.ts';
import {
  addContractMilestoneRecord,
  convertMilestoneToInvoiceTransactional,
  createContractRecord,
  deleteContractRecord,
  updateContractRecord,
} from '../contractsService.ts';
import { isLanguageEnabled } from '../languageService.ts';
import { notifyWorkspaceMembers } from '../notificationsService.ts';
import { dispatchWorkspaceWorkflowEvent } from '../growthAndOpsService.ts';
import { issuePasswordResetLinkForMember } from '../csvAndRecoveryService.ts';
import type {
  DealStage,
  ModuleId,
  PartyNoteKind,
  PartyRole,
  PartySource,
} from '../../types/os.ts';
import { getClientIp, getOriginUrl } from './shared.ts';
import { CLOUD_ONLY_MODULES, isModuleAllowedInEdition } from '../edition.ts';

const createInviteSchema = z.object({
  email: z.string().trim().email().max(180),
  role: z.enum(['owner', 'admin', 'manager', 'member', 'viewer']).default('member'),
  dataScope: z.enum(['all', 'department', 'own']).optional(),
  createEmployee: z.boolean().optional(),
  employeeName: z.string().trim().max(140).optional(),
  employeeRoleTitle: z.string().trim().max(120).optional(),
  departmentId: z.string().trim().max(80).nullable().optional(),
  customRoleId: z.string().trim().max(80).nullable().optional(),
});

const createDirectMemberSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180),
  password: z.string().min(8).max(128),
  role: z.enum(['owner', 'admin', 'manager', 'member', 'viewer']).default('member'),
  dataScope: z.enum(['all', 'department', 'own']).optional(),
  createEmployee: z.boolean().optional(),
  employeeRoleTitle: z.string().trim().max(120).optional(),
  departmentId: z.string().trim().max(80).nullable().optional(),
  customRoleId: z.string().trim().max(80).nullable().optional(),
});

const updateInvitationSchema = z.object({
  role: z.enum(['owner', 'admin', 'manager', 'member', 'viewer']).optional(),
  dataScope: z.enum(['all', 'department', 'own']).optional(),
});

const updateMemberSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  role: z.enum(['owner', 'admin', 'manager', 'member', 'viewer']).optional(),
  status: z.enum(['active', 'suspended']).optional(),
  dataScope: z.enum(['all', 'department', 'own']).optional(),
  employeeRoleTitle: z.string().trim().max(120).optional(),
  departmentId: z.string().trim().max(80).nullable().optional(),
  customRoleId: z.string().trim().max(80).nullable().optional(),
});

const settingsSchema = z.object({
  nameFa: z.string().trim().min(1).max(120).optional(),
  nameEn: z.string().trim().min(1).max(120).optional(),
  locale: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z]{2,8}(-[a-z0-9]{2,4})?$/)
    .optional(),
  calendar: z.enum(['jalali', 'gregorian']).optional(),
  currency: z
    .enum(['IRT', 'USD', 'EUR', 'GBP', 'AED', 'SAR', 'TRY', 'CAD', 'AUD'])
    .optional(),
  countryCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2,8}$/)
    .optional(),
  countryPack: z.enum(['pack-ir-essentials', 'pack-global-standard']).optional(),
  fiscalYearStartFa: z.string().trim().min(1).max(80).optional(),
  fiscalYearStartEn: z.string().trim().min(1).max(80).optional(),
  defaultTaxRateBps: z.number().int().min(0).max(5000).nullable().optional(),
  taxLabelFa: z.string().trim().max(60).nullable().optional(),
  taxLabelEn: z.string().trim().max(60).nullable().optional(),
  taxInclusive: z.boolean().optional(),
  timezone: z.string().trim().min(2).max(64).optional(),
  invoicePrefix: z
    .string()
    .trim()
    .min(1)
    .max(12)
    .regex(/^[A-Za-z0-9_-]+$/)
    .optional(),
  defaultPaymentTermsDays: z.number().int().min(0).max(365).optional(),
  businessLegalName: z.string().trim().max(160).nullable().optional(),
  businessTaxId: z.string().trim().max(60).nullable().optional(),
  businessPhone: z.string().trim().max(40).nullable().optional(),
  businessEmail: z
    .string()
    .trim()
    .max(160)
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
      message: 'Invalid business email address.',
    })
    .nullable()
    .optional(),
  businessAddress: z.string().trim().max(320).nullable().optional(),
  invoiceFooterNote: z.string().trim().max(500).nullable().optional(),
});

const moduleToggleSchema = z.object({
  moduleId: z.enum([
    'crm',
    'sales',
    'inventory',
    'projects',
    'finance',
    'automation',
    'hr',
    'marketing',
    'website',
  ]),
});

const partyPhoneEntrySchema = z.object({
  id: z.string().trim().max(80).optional(),
  number: z.string().trim().min(1).max(40),
  role: z.string().trim().max(80).default(''),
  contactPerson: z.string().trim().max(120).optional(),
});

const optionalEmailSchema = z
  .union([z.string().trim().email().max(180), z.literal(''), z.literal('—')])
  .optional()
  .transform((val) => (val && val.trim() ? val.trim() : '—'));

const partySchema = z.object({
  nameFa: z.string().trim().min(1).max(160),
  nameEn: z.string().trim().min(1).max(160),
  contactFa: z.string().trim().max(120).default('—'),
  contactEn: z.string().trim().max(120).default('—'),
  email: optionalEmailSchema,
  phone: z.string().trim().max(40).default('—'),
  phones: z.array(partyPhoneEntrySchema).max(20).optional(),
  cityFa: z.string().trim().max(80).default('—'),
  cityEn: z.string().trim().max(80).default('—'),
  roles: z
    .array(z.enum(['lead', 'customer', 'vendor', 'partner']))
    .min(1)
    .default(['lead']),
  source: z
    .enum(['direct', 'inbound', 'referral', 'campaign', 'partner'])
    .optional(),
  leadScore: z.number().int().min(0).max(100).optional(),
  ownerUserId: z.string().trim().max(80).nullable().optional(),
  initialDeal: z
    .object({
      titleFa: z.string().trim().min(2).max(180),
      titleEn: z.string().trim().min(2).max(180),
      stage: z
        .enum(['qualification', 'discovery', 'proposal', 'negotiation', 'won', 'lost'])
        .default('qualification'),
      valueUsd: z.number().finite().min(0).max(100_000_000).default(0),
      probability: z.number().int().min(0).max(100).optional(),
      expectedCloseAt: z.string().max(64).optional(),
      notes: z.string().max(1500).optional(),
    })
    .optional(),
});

const updatePartySchema = z.object({
  nameFa: z.string().trim().min(1).max(160).optional(),
  nameEn: z.string().trim().min(1).max(160).optional(),
  contactFa: z.string().trim().max(120).optional(),
  contactEn: z.string().trim().max(120).optional(),
  cityFa: z.string().trim().max(80).optional(),
  cityEn: z.string().trim().max(80).optional(),
  source: z
    .enum(['direct', 'inbound', 'referral', 'campaign', 'partner'])
    .optional(),
  leadScore: z.number().int().min(0).max(100).optional(),
  nextFollowUpAt: z.string().max(64).nullable().optional(),
  ownerUserId: z.string().trim().max(80).nullable().optional(),
  roles: z
    .array(z.enum(['lead', 'customer', 'vendor', 'partner']))
    .min(1)
    .optional(),
  phone: z.string().trim().max(40).optional(),
  phones: z.array(partyPhoneEntrySchema).max(20).optional(),
  email: optionalEmailSchema,
  preferredCurrency: z
    .enum(['USD', 'EUR', 'GBP', 'AED', 'SAR', 'TRY', 'CAD', 'AUD', 'IRT'])
    .nullable()
    .optional(),
  taxId: z.string().trim().max(60).nullable().optional(),
  taxCountryCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^([A-Z]{2,8})?$/)
    .nullable()
    .optional(),
  taxExemptReason: z
    .enum(['none', 'eu_reverse_charge', 'export_zero_rated', 'tax_exempt_org'])
    .nullable()
    .optional(),
});

const inlineNewPartySchema = z.object({
  nameFa: z.string().trim().min(1).max(160),
  nameEn: z.string().trim().min(1).max(160),
  contactFa: z.string().trim().max(120).optional(),
  contactEn: z.string().trim().max(120).optional(),
  email: optionalEmailSchema,
  phone: z.string().trim().max(40).optional(),
  cityFa: z.string().trim().max(80).optional(),
  cityEn: z.string().trim().max(80).optional(),
  roles: z
    .array(z.enum(['lead', 'customer', 'vendor', 'partner']))
    .min(1)
    .optional(),
  source: z
    .enum(['direct', 'inbound', 'referral', 'campaign', 'partner'])
    .optional(),
});

const createDealSchema = z
  .object({
    partyId: z.string().trim().max(80).optional(),
    newParty: inlineNewPartySchema.optional(),
    titleFa: z.string().trim().min(2).max(180),
    titleEn: z.string().trim().min(2).max(180),
    stage: z
      .enum(['qualification', 'discovery', 'proposal', 'negotiation', 'won', 'lost'])
      .default('qualification'),
    valueUsd: z.number().finite().min(0).max(100_000_000).default(0),
    probability: z.number().int().min(0).max(100).optional(),
    expectedCloseAt: z.string().max(64).optional(),
    source: z
      .enum(['direct', 'inbound', 'referral', 'campaign', 'partner'])
      .optional(),
    notes: z.string().max(1500).optional(),
    ownerUserId: z.string().trim().max(80).nullable().optional(),
  })
  .refine(
    (data) =>
      Boolean(data.partyId && data.partyId.trim().length > 0) ||
      Boolean(data.newParty && (data.newParty.nameFa.trim() || data.newParty.nameEn.trim())),
    {
      message: 'Either partyId or newParty details must be provided.',
    },
  );

const updateDealSchema = z.object({
  stage: z
    .enum(['qualification', 'discovery', 'proposal', 'negotiation', 'won', 'lost'])
    .optional(),
  valueUsd: z.number().finite().min(0).max(100_000_000).optional(),
  probability: z.number().int().min(0).max(100).optional(),
  expectedCloseAt: z.string().max(64).optional(),
  notes: z.string().max(1500).optional(),
  titleFa: z.string().trim().min(2).max(180).optional(),
  titleEn: z.string().trim().min(2).max(180).optional(),
  ownerUserId: z.string().trim().max(80).nullable().optional(),
});

const partyNoteSchema = z.object({
  kind: z.enum(['note', 'call', 'meeting', 'email', 'followup']).default('note'),
  content: z.string().trim().min(1).max(2000),
  phoneNumber: z.string().trim().max(40).optional(),
  phoneRole: z.string().trim().max(80).optional(),
  dealId: z.string().trim().max(80).optional(),
  followUpAt: z.string().max(64).optional(),
});

const orderSchema = z.object({
  partyId: z.string().min(1),
  warehouseId: z.string().trim().max(80).optional(),
  ownerUserId: z.string().trim().max(80).nullable().optional(),
  lines: z
    .array(
      z
        .object({
          itemId: z.string().trim().max(80).optional(),
          description: z.string().trim().max(240).optional(),
          quantity: z.number().int().min(1).max(10000),
          unitPriceUsd: z.number().finite().min(0).max(100_000_000).optional(),
        })
        .refine(
          (l) =>
            Boolean(l.itemId && l.itemId.length > 0) ||
            Boolean(l.description && l.description.length > 0),
          {
            message:
              'Each order line must reference a catalog item or provide a description.',
          },
        ),
    )
    .min(1),
  confirmImmediately: z.boolean().default(false),
});

const updateDraftOrderSchema = z.object({
  partyId: z.string().trim().min(1).max(80).optional(),
  warehouseId: z.string().trim().max(80).nullable().optional(),
  ownerUserId: z.string().trim().max(80).nullable().optional(),
  lines: z
    .array(
      z
        .object({
          itemId: z.string().trim().max(80).optional(),
          description: z.string().trim().max(240).optional(),
          quantity: z.number().int().min(1).max(10000),
          unitPriceUsd: z.number().finite().min(0).max(100_000_000).optional(),
        })
        .refine(
          (l) =>
            Boolean(l.itemId && l.itemId.length > 0) ||
            Boolean(l.description && l.description.length > 0),
          {
            message:
              'Each order line must reference a catalog item or provide a description.',
          },
        ),
    )
    .min(1),
});

const createContractSchema = z.object({
  title: z.string().trim().min(2).max(200),
  partyId: z.string().min(1).max(80),
  projectId: z.string().max(80).optional(),
  dealId: z.string().max(80).optional(),
  fileId: z.string().max(80).optional(),
  status: z
    .enum(['draft', 'sent', 'active', 'expiring', 'expired', 'terminated'])
    .optional(),
  billingCycle: z.enum(['one_time', 'monthly', 'quarterly', 'annual']),
  totalUsd: z.number().min(0).max(1_000_000_000),
  startDate: z.string().min(4).max(40),
  endDate: z.string().max(40).optional(),
  notes: z.string().max(2000).optional(),
  milestones: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(200),
        amountUsd: z.number().min(0).max(1_000_000_000),
        dueDate: z.string().min(4).max(40),
      }),
    )
    .max(24)
    .optional(),
});

const updateContractSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  status: z
    .enum(['draft', 'sent', 'active', 'expiring', 'expired', 'terminated'])
    .optional(),
  billingCycle: z.enum(['one_time', 'monthly', 'quarterly', 'annual']).optional(),
  projectId: z.string().max(80).nullable().optional(),
  fileId: z.string().max(80).nullable().optional(),
  endDate: z.string().max(40).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});

const addMilestoneSchema = z.object({
  title: z.string().trim().min(1).max(200),
  amountUsd: z.number().min(0).max(1_000_000_000),
  dueDate: z.string().min(4).max(40),
});

const navSectionValues = [
  'overview',
  'crm',
  'sales',
  'inventory',
  'projects',
  'finance',
  'automation',
  'hr',
  'marketing',
  'website',
  'contracts',
  'files',
  'modules',
  'settings',
  'platform',
] as const;

const uiConfigPatchSchema = z.object({
  businessMode: z.enum(['hybrid', 'service', 'commerce']).optional(),
  primaryActionMode: z
    .enum(['quick_menu', 'deal', 'project', 'contract', 'quote', 'order', 'file'])
    .optional(),
  dealConversionTargets: z
    .array(z.enum(['project', 'contract', 'quote', 'order']))
    .max(4)
    .optional(),
  hiddenNavSections: z.array(z.enum(navSectionValues)).max(20).optional(),
  sidebarOrder: z.array(z.enum(navSectionValues)).max(20).optional(),
  labelOverrides: z.record(z.string().max(60), z.string().max(80)).optional(),
});

const businessModeSchema = z.object({
  mode: z.enum(['hybrid', 'service', 'commerce']),
});

const paginatedResourceSchema = z.enum([
  'parties',
  'orders',
  'catalog',
  'stock_movements',
  'purchase_orders',
  'vendor_bills',
  'projects',
  'time_entries',
  'invoices',
  'quotes',
  'credit_notes',
  'recurring_invoices',
  'expenses',
  'accounts',
  'ledger',
  'files',
  'contracts',
]);

export function registerCrmSalesRoutes(app: express.Express) {
  app.post(
    '/api/workspace/deals/:dealId/convert-project',
    requireAuth,
    requirePermission('crm:write'),
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await convertDealToProject(
          req.auth!,
          String(req.params.dealId),
          getClientIp(req),
        );
        void notifyWorkspaceMembers({
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorName: req.auth!.fullName,
          category: 'projects',
          titleFa: 'معامله به پروژه تبدیل شد',
          titleEn: 'Deal converted to project',
          bodyFa: `${req.auth!.fullName} یک معامله CRM را به پروژه اجرایی تبدیل کرد.`,
          bodyEn: `${req.auth!.fullName} converted a CRM deal into an active project.`,
          linkSection: 'projects',
        }).catch(() => undefined);
        res.json(result);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to convert deal to project.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/deals/:dealId/convert-quote',
    requireAuth,
    requirePermission('crm:write'),
    requirePermission('sales:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await convertDealToQuote(
          req.auth!,
          String(req.params.dealId),
          getClientIp(req),
        );
        void notifyWorkspaceMembers({
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorName: req.auth!.fullName,
          category: 'finance',
          titleFa: 'معامله به پیش‌فاکتور تبدیل شد',
          titleEn: 'Deal converted to quote',
          bodyFa: `${req.auth!.fullName} از روی یک معامله CRM پیش‌فاکتور جدید ایجاد کرد.`,
          bodyEn: `${req.auth!.fullName} drafted a new finance quote from a CRM deal.`,
          linkSection: 'finance',
        }).catch(() => undefined);
        res.json(result);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to convert deal to quote.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/deals/:dealId/convert-contract',
    requireAuth,
    requirePermission('crm:write'),
    requirePermission('contracts:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await convertDealToContract(
          req.auth!,
          String(req.params.dealId),
          getClientIp(req),
        );
        void notifyWorkspaceMembers({
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorName: req.auth!.fullName,
          category: 'crm',
          titleFa: 'معامله به قرارداد تبدیل شد',
          titleEn: 'Deal converted to contract',
          bodyFa: `${req.auth!.fullName} یک معامله CRM را به پیش‌نویس قرارداد تبدیل کرد.`,
          bodyEn: `${req.auth!.fullName} converted a CRM deal into a draft contract.`,
          linkSection: 'contracts',
        }).catch(() => undefined);
        res.json(result);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to convert deal to contract.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  // --- Contracts & Payment Milestones ---
  app.post(
    '/api/workspace/contracts',
    requireAuth,
    requirePermission('contracts:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createContractSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid contract details.' });
        return;
      }
      try {
        const result = await createContractRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        void notifyWorkspaceMembers({
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorName: req.auth!.fullName,
          category: 'crm',
          titleFa: 'قرارداد جدید ثبت شد',
          titleEn: 'New contract created',
          bodyFa: `${req.auth!.fullName} قرارداد «${parsed.data.title}» را ثبت کرد.`,
          bodyEn: `${req.auth!.fullName} created contract "${parsed.data.title}".`,
          linkSection: 'contracts',
        }).catch(() => undefined);
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create contract.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/contracts/:contractId',
    requireAuth,
    requirePermission('contracts:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = updateContractSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid contract update fields.' });
        return;
      }
      try {
        const result = await updateContractRecord(
          req.auth!,
          String(req.params.contractId),
          parsed.data,
          getClientIp(req),
        );
        res.json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update contract.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/contracts/:contractId',
    requireAuth,
    requirePermission('contracts:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await deleteContractRecord(
          req.auth!,
          String(req.params.contractId),
          getClientIp(req),
        );
        res.json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to delete contract.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/contracts/:contractId/milestones',
    requireAuth,
    requirePermission('contracts:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = addMilestoneSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid milestone details.' });
        return;
      }
      try {
        const result = await addContractMilestoneRecord(
          req.auth!,
          String(req.params.contractId),
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to add milestone.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/contracts/:contractId/milestones/:milestoneId/invoice',
    requireAuth,
    requirePermission('contracts:write'),
    requirePermission('sales:confirm'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await convertMilestoneToInvoiceTransactional(
          req.auth!,
          String(req.params.contractId),
          String(req.params.milestoneId),
          getClientIp(req),
        );
        void notifyWorkspaceMembers({
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorName: req.auth!.fullName,
          category: 'finance',
          titleFa: 'فاکتور مرحله قرارداد صادر شد',
          titleEn: 'Contract milestone invoiced',
          bodyFa: `${req.auth!.fullName} یک مرحله پرداخت قرارداد را به فاکتور مالی و سند حسابداری تبدیل کرد.`,
          bodyEn: `${req.auth!.fullName} converted a contract payment milestone into a ledger-backed invoice.`,
          linkSection: 'finance',
        }).catch(() => undefined);
        res.json(result);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to invoice contract milestone.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  // --- Workspace UI Customization & Business Mode Presets ---
  app.patch(
    '/api/workspace/ui-config',
    requireAuth,
    requirePermission('settings:manage'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = uiConfigPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid UI customization settings.' });
        return;
      }
      try {
        const state = await updateWorkspaceUiConfig(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update UI settings.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/business-mode',
    requireAuth,
    requirePermission('settings:manage'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = businessModeSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid business mode.' });
        return;
      }
      try {
        const state = await applyBusinessModePreset(
          req.auth!,
          parsed.data.mode,
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to apply business mode.';
        res.status(400).json({ error: msg });
      }
    },
  );

  // --- Protected Workspace API Routes (with Server-Side RBAC) ---
  app.get('/api/workspace', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const [rawState, userWorkspaces, subscription] = await Promise.all([
        getWorkspaceState(req.auth!.workspaceId),
        getUserWorkspaces(req.auth!.userId),
        getUserEffectiveSubscription(req.auth!.userId, req.auth!.organizationId),
      ]);
      res.json({
        user: {
          id: req.auth!.userId,
          email: req.auth!.email,
          fullName: req.auth!.fullName,
          role: req.auth!.role,
          dataScope: req.auth!.dataScope,
          departmentId: req.auth!.departmentId,
          departmentName: req.auth!.departmentName,
          departmentUserIds: req.auth!.departmentUserIds,
          isDepartmentManager: req.auth!.isDepartmentManager,
          permissions: req.auth!.permissions,
          isPlatformAdmin: req.auth!.isPlatformAdmin,
          subscription,
        },
        workspaces: userWorkspaces,
        state: redactWorkspaceStateForAuth(
          rawState,
          subscription.hasCloudPanelAccess ? req.auth!.permissions : [],
          {
            userId: req.auth!.userId,
            dataScope: req.auth!.dataScope,
            departmentUserIds: req.auth!.departmentUserIds,
          },
        ),
      });
    } catch (err) {
      console.error('Fetch workspace error:', err);
      res.status(500).json({ error: 'Failed to load workspace.' });
    }
  });

  app.get(
    '/api/workspace/search',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      try {
        const results = await searchWorkspaceGlobal(req.auth!, q);
        res.json({ results });
      } catch (err) {
        console.error('Global search error:', err);
        res.status(500).json({ error: 'Search failed.' });
      }
    },
  );

  app.get(
    '/api/workspace/governance',
    requireAuth,
    requirePermission('members:read'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const gov = await getWorkspaceGovernance(req.auth!.workspaceId);
        const canReadAudit = req.auth!.permissions.includes('audit:read');
        res.json({
          ...gov,
          auditLogs: canReadAudit ? gov.auditLogs : [],
        });
      } catch (err) {
        console.error('Governance fetch error:', err);
        res.status(500).json({ error: 'Failed to load workspace team & governance.' });
      }
    },
  );

  app.get(
    '/api/workspace/audit-logs',
    requireAuth,
    requirePermission('audit:read'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const page = Number(req.query.page) || 1;
        const pageSize = Number(req.query.pageSize) || 20;
        const q = typeof req.query.q === 'string' ? req.query.q : '';
        const actorTypeRaw =
          typeof req.query.actorType === 'string' ? req.query.actorType : 'all';
        const actorType =
          actorTypeRaw === 'USER' || actorTypeRaw === 'MCP_AGENT'
            ? actorTypeRaw
            : 'all';
        const entityType =
          typeof req.query.entityType === 'string' ? req.query.entityType : '';
        const result = await queryAuditLogsPaginated({
          workspaceId: req.auth!.workspaceId,
          page,
          pageSize,
          q,
          actorType,
          entityType,
        });
        res.json(result);
      } catch (err) {
        console.error('Workspace audit logs fetch error:', err);
        res.status(500).json({ error: 'Failed to load workspace audit logs.' });
      }
    },
  );

  app.post(
    '/api/workspace/invitations',
    requireAuth,
    requirePermission('members:manage'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createInviteSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid invitation fields.' });
        return;
      }
      if (parsed.data.createEmployee && !req.auth!.permissions.includes('hr:write')) {
        res.status(403).json({
          error: 'Insufficient permissions: requires hr:write.',
        });
        return;
      }
      try {
        const result = await createWorkspaceInvitation(
          req.auth!,
          parsed.data,
          getClientIp(req),
          getOriginUrl(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create invitation.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/members/direct',
    requireAuth,
    requirePermission('members:manage'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createDirectMemberSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error:
            'Please provide a valid full name, email, and password (minimum 8 characters).',
        });
        return;
      }
      if (parsed.data.createEmployee && !req.auth!.permissions.includes('hr:write')) {
        res.status(403).json({
          error: 'Insufficient permissions: requires hr:write.',
        });
        return;
      }
      try {
        const result = await createDirectWorkspaceMember(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create team member account.';
        const status = msg.includes('already exists') ? 409 : 400;
        res.status(status).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/invitations/:invitationId',
    requireAuth,
    requirePermission('members:manage'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = updateInvitationSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid invitation update fields.' });
        return;
      }
      try {
        const governance = await updateWorkspaceInvitation(
          req.auth!,
          String(req.params.invitationId),
          parsed.data,
          getClientIp(req),
        );
        const state = await getWorkspaceState(req.auth!.workspaceId);
        res.json({ governance, state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update invitation.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/invitations/:invitationId',
    requireAuth,
    requirePermission('members:manage'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const governance = await revokeWorkspaceInvitation(
          req.auth!,
          String(req.params.invitationId),
          getClientIp(req),
        );
        const state = await getWorkspaceState(req.auth!.workspaceId);
        res.json({ governance, state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to revoke invitation.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/members/:membershipId',
    requireAuth,
    requirePermission('members:manage'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = updateMemberSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid member update fields.' });
        return;
      }
      try {
        const governance = await updateWorkspaceMember(
          req.auth!,
          String(req.params.membershipId),
          parsed.data,
          getClientIp(req),
        );
        const state = await getWorkspaceState(req.auth!.workspaceId);
        res.json({ governance, state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update member.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/members/:membershipId',
    requireAuth,
    requirePermission('members:manage'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const governance = await removeWorkspaceMember(
          req.auth!,
          String(req.params.membershipId),
          getClientIp(req),
        );
        const state = await getWorkspaceState(req.auth!.workspaceId);
        res.json({ governance, state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to remove member.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/members/:membershipId/sync-hr',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          roleTitle: z.string().trim().max(120).optional(),
          departmentId: z.string().trim().max(80).nullable().optional(),
          customRoleId: z.string().trim().max(80).nullable().optional(),
        })
        .safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid HR sync details.' });
        return;
      }
      try {
        const result = await syncWorkspaceMemberToHr(
          req.auth!,
          String(req.params.membershipId),
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to add member to HR staff.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/members/:membershipId/reset-link',
    requireAuth,
    requirePermission('members:manage'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await issuePasswordResetLinkForMember(
          req.auth!,
          String(req.params.membershipId),
          getOriginUrl(req),
          getClientIp(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to generate password reset link.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.get(
    '/api/workspace/records/:resource',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const parsedRes = paginatedResourceSchema.safeParse(req.params.resource);
      if (!parsedRes.success) {
        res.status(400).json({ error: 'Unknown record resource.' });
        return;
      }
      const rawPage = Number(req.query.page ?? 1);
      const rawPageSize = Number(req.query.pageSize ?? 10);
      const page = Number.isFinite(rawPage) ? Math.max(1, Math.floor(rawPage)) : 1;
      const pageSize = Number.isFinite(rawPageSize)
        ? Math.min(100, Math.max(1, Math.floor(rawPageSize)))
        : 10;
      const q =
        typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : undefined;
      const status =
        typeof req.query.status === 'string'
          ? req.query.status.slice(0, 40)
          : undefined;
      const role =
        typeof req.query.role === 'string'
          ? req.query.role.slice(0, 40)
          : undefined;
      const type =
        typeof req.query.type === 'string'
          ? req.query.type.slice(0, 40)
          : undefined;
      const itemType =
        typeof req.query.itemType === 'string'
          ? req.query.itemType.slice(0, 40)
          : undefined;
      const categoryId =
        typeof req.query.categoryId === 'string'
          ? req.query.categoryId.slice(0, 80)
          : undefined;
      const warehouseId =
        typeof req.query.warehouseId === 'string'
          ? req.query.warehouseId.slice(0, 80)
          : undefined;
      const movementType =
        typeof req.query.movementType === 'string'
          ? req.query.movementType.slice(0, 40)
          : undefined;
      const projectId =
        typeof req.query.projectId === 'string'
          ? req.query.projectId.slice(0, 80)
          : undefined;
      const partyId =
        typeof req.query.partyId === 'string'
          ? req.query.partyId.slice(0, 80)
          : undefined;
      const folderId =
        typeof req.query.folderId === 'string'
          ? req.query.folderId.slice(0, 80)
          : undefined;
      const linkedEntityType =
        typeof req.query.linkedEntityType === 'string'
          ? req.query.linkedEntityType.slice(0, 40)
          : undefined;
      const linkedEntityId =
        typeof req.query.linkedEntityId === 'string'
          ? req.query.linkedEntityId.slice(0, 80)
          : undefined;
      const ownerUserId =
        typeof req.query.ownerUserId === 'string'
          ? req.query.ownerUserId.slice(0, 80)
          : undefined;

      try {
        const result = await queryPaginatedRecords(
          req.auth!,
          parsedRes.data as PaginatedResource,
          {
            page,
            pageSize,
            q,
            status,
            role,
            type,
            itemType,
            categoryId,
            warehouseId,
            movementType,
            projectId,
            partyId,
            folderId,
            linkedEntityType,
            linkedEntityId,
            ownerUserId,
          },
        );
        res.json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to load records.';
        const statusCode = msg.toLowerCase().includes('insufficient permissions')
          ? 403
          : 400;
        res.status(statusCode).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/settings',
    requireAuth,
    requirePermission('settings:manage'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = settingsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid settings payload.' });
        return;
      }
      try {
        if (parsed.data.locale) {
          const allowed = await isLanguageEnabled(parsed.data.locale);
          if (!allowed) {
            res
              .status(400)
              .json({ error: 'Selected language is not enabled on this server.' });
            return;
          }
        }
        const state = await updateWorkspaceSettings(
          req.auth!.workspaceId,
          parsed.data,
        );
        await recordAuditLog({
          organizationId: req.auth!.organizationId,
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorEmail: req.auth!.email,
          actorName: req.auth!.fullName,
          action: 'workspace.settings.updated',
          entityType: 'workspace',
          entityId: req.auth!.workspaceId,
          afterJson: parsed.data as Record<string, unknown>,
          ipAddress: getClientIp(req),
        });
        res.json({ state });
      } catch (err) {
        console.error('Settings update error:', err);
        res.status(500).json({ error: 'Failed to update settings.' });
      }
    },
  );

  app.post(
    '/api/workspace/modules/toggle',
    requireAuth,
    requirePermission('modules:manage'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = moduleToggleSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid module identifier.' });
        return;
      }
      const targetModuleId = parsed.data.moduleId as ModuleId;
      if (!isModuleAllowedInEdition(targetModuleId)) {
        const isCloudOnly = CLOUD_ONLY_MODULES.includes(targetModuleId);
        res.status(403).json({
          code: isCloudOnly ? 'CLOUD_ONLY_MODULE' : 'PRO_LAN_LICENSE_REQUIRED',
          error: isCloudOnly
            ? 'This module requires Brandyar Pro Cloud or Enterprise edition and is unavailable in Desktop offline mode.'
            : 'This module requires an active Pro (Offline) license (base 10 seats, up to 25) or Cloud. Free Solo includes CRM, Sales, Inventory, and Finance.',
        });
        return;
      }
      try {
        const state = await toggleWorkspaceModule(
          req.auth!.workspaceId,
          parsed.data.moduleId as ModuleId,
          req.auth!.fullName,
        );
        await recordAuditLog({
          organizationId: req.auth!.organizationId,
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorEmail: req.auth!.email,
          actorName: req.auth!.fullName,
          action: 'workspace.module.toggled',
          entityType: 'module',
          entityId: parsed.data.moduleId,
          ipAddress: getClientIp(req),
        });
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error && err.message.startsWith('Module is required')
            ? err.message
            : 'Failed to toggle module.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/parties',
    requireAuth,
    requirePermission('crm:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = partySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid party fields.' });
        return;
      }
      try {
        const state = await createPartyRecord(
          req.auth!.workspaceId,
          req.auth!.fullName,
          { ...parsed.data, roles: parsed.data.roles as PartyRole[] },
          req.auth!,
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create party.';
        if (msg.startsWith('Access denied:')) {
          res.status(403).json({ error: msg });
          return;
        }
        console.error('Create party error:', err);
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/parties/:partyId/convert',
    requireAuth,
    requirePermission('crm:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await convertLeadRecord(
          req.auth!.workspaceId,
          String(req.params.partyId),
          req.auth!.fullName,
          req.auth!,
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to convert lead.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/parties/:partyId',
    requireAuth,
    requirePermission('crm:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = updatePartySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid party update fields.' });
        return;
      }
      try {
        const state = await updatePartyProfileRecord(
          req.auth!,
          String(req.params.partyId),
          {
            ...parsed.data,
            source: parsed.data.source as PartySource | undefined,
            roles: parsed.data.roles as PartyRole[] | undefined,
          },
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update party.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/parties/:partyId/notes',
    requireAuth,
    requirePermission('crm:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = partyNoteSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid interaction note.' });
        return;
      }
      try {
        const state = await createPartyNoteRecord(
          req.auth!,
          String(req.params.partyId),
          {
            kind: parsed.data.kind as PartyNoteKind,
            content: parsed.data.content,
            dealId: parsed.data.dealId,
            followUpAt: parsed.data.followUpAt,
          },
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to save interaction note.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  app.get(
    '/api/workspace/crm/duplicates',
    requireAuth,
    requirePermission('crm:read'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const groups = await findDuplicateParties(req.auth!.workspaceId, req.auth!);
        res.json({ groups });
      } catch (err) {
        console.error('Find CRM duplicates error:', err);
        res.status(500).json({ error: 'Failed to scan for duplicate parties.' });
      }
    },
  );

  app.post(
    '/api/workspace/crm/parties/merge',
    requireAuth,
    requirePermission('crm:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          primaryPartyId: z.string().trim().min(1).max(80),
          duplicatePartyId: z.string().trim().min(1).max(80),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid merge payload.' });
        return;
      }
      try {
        const state = await mergeDuplicateParties(
          req.auth!,
          parsed.data.primaryPartyId,
          parsed.data.duplicatePartyId,
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to merge duplicate parties.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/deals',
    requireAuth,
    requirePermission('crm:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createDealSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid deal fields.' });
        return;
      }
      try {
        const result = await createDealRecord(
          req.auth!,
          {
            ...parsed.data,
            stage: parsed.data.stage as DealStage,
            source: parsed.data.source as PartySource | undefined,
          },
          getClientIp(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create deal.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/deals/:dealId',
    requireAuth,
    requirePermission('crm:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = updateDealSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid deal update payload.' });
        return;
      }
      try {
        const result = await updateDealRecord(
          req.auth!,
          String(req.params.dealId),
          {
            ...parsed.data,
            stage: parsed.data.stage as DealStage | undefined,
          },
          getClientIp(req),
        );
        if (parsed.data.stage === 'won') {
          void dispatchWorkspaceWorkflowEvent(
            req.auth!.workspaceId,
            'deal.won',
            { dealId: String(req.params.dealId) },
            req.auth!.fullName,
          ).catch(() => undefined);
        }
        res.json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update deal.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/deals/:dealId',
    requireAuth,
    requirePermission('crm:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteDealRecord(
          req.auth!,
          String(req.params.dealId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to delete deal.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/deals/:dealId/convert-order',
    requireAuth,
    requirePermission('crm:write'),
    requirePermission('sales:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await convertDealToDraftOrder(
          req.auth!,
          String(req.params.dealId),
          getClientIp(req),
        );
        void notifyWorkspaceMembers({
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorName: req.auth!.fullName,
          category: 'crm',
          titleFa: 'معامله به سفارش تبدیل شد',
          titleEn: 'Deal converted to sales order',
          bodyFa: `${req.auth!.fullName} یک معامله را به پیش‌نویس سفارش فروش تبدیل کرد.`,
          bodyEn: `${req.auth!.fullName} converted a CRM deal into a draft sales order.`,
          linkSection: 'sales',
        }).catch(() => undefined);
        res.json(result);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to convert deal to sales order.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/orders',
    requireAuth,
    requirePermission('sales:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = orderSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid order payload.' });
        return;
      }
      if (
        parsed.data.confirmImmediately &&
        !req.auth!.permissions.includes('sales:confirm')
      ) {
        res.status(403).json({
          error: 'Insufficient permissions: requires sales:confirm.',
        });
        return;
      }
      try {
        const result = await createOrderRecord(
          req.auth!.workspaceId,
          req.auth!.fullName,
          parsed.data,
          req.auth!,
        );
        if (parsed.data.confirmImmediately) {
          void dispatchWorkspaceWorkflowEvent(
            req.auth!.workspaceId,
            'order.confirmed',
            { partyId: parsed.data.partyId, warehouseId: parsed.data.warehouseId },
            req.auth!.fullName,
          ).catch(() => undefined);
        }
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create order.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/orders/:orderId',
    requireAuth,
    requirePermission('sales:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = updateDraftOrderSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid order update payload.' });
        return;
      }
      try {
        const result = await updateDraftOrderRecord(
          req.auth!,
          String(req.params.orderId),
          parsed.data,
          getClientIp(req),
        );
        res.json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update draft order.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/orders/:orderId/fulfill',
    requireAuth,
    requirePermission('sales:confirm'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({ trackingNote: z.string().trim().max(300).optional() })
        .safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid fulfillment payload.' });
        return;
      }
      try {
        const result = await fulfillOrderTransactional(
          req.auth!,
          String(req.params.orderId),
          parsed.data.trackingNote,
          getClientIp(req),
        );
        res.json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to dispatch order.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/orders/:orderId/confirm',
    requireAuth,
    requirePermission('sales:confirm'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await confirmOrderTransactional(
          req.auth!.workspaceId,
          String(req.params.orderId),
          req.auth!,
        );
        void notifyWorkspaceMembers({
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorName: req.auth!.fullName,
          category: 'sales',
          titleFa: 'سفارش فروش تأیید شد',
          titleEn: 'Sales order confirmed',
          bodyFa: `${req.auth!.fullName} سفارش فروش را تأیید و فاکتور مربوطه را صادر کرد.`,
          bodyEn: `${req.auth!.fullName} confirmed a sales order and generated its invoice.`,
          linkSection: 'sales',
        }).catch(() => undefined);
        void dispatchWorkspaceWorkflowEvent(
          req.auth!.workspaceId,
          'order.confirmed',
          { orderId: String(req.params.orderId) },
          req.auth!.fullName,
        ).catch(() => undefined);
        res.json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to confirm order.';
        if (msg.startsWith('Access denied:')) {
          res.status(403).json({ error: msg });
          return;
        }
        console.error('Confirm order error:', err);
        res.status(500).json({ error: 'Failed to confirm order.' });
      }
    },
  );

  app.post(
    '/api/workspace/orders/:orderId/pay',
    requireAuth,
    requirePermission('sales:confirm'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await markOrderPaidTransactional(
          req.auth!.workspaceId,
          String(req.params.orderId),
          req.auth!,
        );
        void notifyWorkspaceMembers({
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorName: req.auth!.fullName,
          category: 'sales',
          titleFa: 'پرداخت سفارش فروش ثبت شد',
          titleEn: 'Sales order marked paid',
          bodyFa: `${req.auth!.fullName} پرداخت سفارش فروش را ثبت کرد.`,
          bodyEn: `${req.auth!.fullName} marked a sales order as paid.`,
          linkSection: 'sales',
        }).catch(() => undefined);
        res.json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to mark order as paid.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/orders/:orderId/cancel',
    requireAuth,
    requirePermission('sales:confirm'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await cancelOrderTransactional(
          req.auth!,
          String(req.params.orderId),
          getClientIp(req),
        );
        res.json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to cancel order.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/orders/:orderId/return',
    requireAuth,
    requirePermission('sales:confirm'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({ reason: z.string().trim().min(2).max(500).default('Customer return') })
        .safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid return reason.' });
        return;
      }
      try {
        const result = await returnOrderTransactional(
          req.auth!,
          String(req.params.orderId),
          parsed.data.reason,
          getClientIp(req),
        );
        res.json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to return order.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );
}
