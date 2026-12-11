import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, getPool } from './src/db/index.ts';
import { ensureDatabaseSchema } from './src/db/ensureSchema.ts';
import { users } from './src/db/schema.ts';
import {
  clearSessionCookie,
  createSession,
  getOrCreateDeviceId,
  hashPassword,
  requireAuth,
  requirePlatformAdmin,
  revokeSession,
  setSessionCookies,
  verifyPassword,
  type AuthenticatedRequest,
} from './src/server/auth.ts';
import {
  acceptInviteToken,
  adminProvisionOrganization,
  adminUpdateUserAccount,
  createOrganizationAndWorkspaceForUser,
  createWorkspaceInOrganization,
  createWorkspaceInvitation,
  getPlatformAdminOverview,
  getPlatformReadinessReport,
  getPublicPlatformConfig,
  getUserWorkspaces,
  getWorkspaceGovernance,
  inspectInviteToken,
  recordAuditLog,
  removeWorkspaceMember,
  revokeWorkspaceInvitation,
  switchUserActiveWorkspace,
  updatePlatformSettings,
  updateWorkspaceMember,
} from './src/server/platformService.ts';
import {
  changeUserPassword,
  listUserActiveSessions,
  revokeOtherUserSessions,
  revokeUserSessionById,
  searchWorkspaceGlobal,
} from './src/server/accountAndSearchService.ts';
import { createRateLimiter } from './src/server/rateLimit.ts';
import {
  getPermissionsForRole,
  hasPermission,
  requireAnyPermission,
  requirePermission,
  type WorkspaceRole,
} from './src/server/rbac.ts';
import {
  buildStorefrontSeoPayload,
  generateStorefrontRobotsTxt,
  generateStorefrontSitemapXml,
  injectSeoIntoHtml,
} from './src/server/storefrontSeo.ts';
import {
  acceptPublicPortalQuote,
  applyStoreThemeRecord,
  checkoutPublicStorefront,
  completePublicSandboxTransaction,
  createStoreBlogPostRecord,
  createStorePageRecord,
  deleteStoreBlogPostRecord,
  deleteStorePageRecord,
  deleteStoreProductReviewRecord,
  getPublicCustomerPortalByToken,
  getPublicSandboxTransaction,
  getPublicStorefrontBySlug,
  getWebsiteStudioOverview,
  handlePublicPaymentCallback,
  issueCustomerPortalTokenRecord,
  moderateStoreProductReviewRecord,
  resolveStorefrontByHost,
  revokeCustomerPortalTokenRecord,
  saveStorePageSections,
  submitPublicProductReview,
  submitPublicStoreInquiry,
  updateCatalogStorefrontItem,
  updateStoreBlogPostRecord,
  updateStoreConfigRecord,
  updateStoreShippingMethodsRecord,
  upsertStorePaymentGatewayRecord,
  verifyStoreCustomDomain,
} from './src/server/websiteService.ts';
import {
  applyBusinessModePreset,
  cancelOrderTransactional,
  completeProjectRecord,
  confirmOrderTransactional,
  convertLeadRecord,
  createCatalogItemRecord,
  createOrderRecord,
  createPartyRecord,
  exportWorkspaceBackupSnapshot,
  getWorkspaceState,
  recordInvoicePaymentTransactional,
  restockCatalogItem,
  returnOrderTransactional,
  seedWorkspaceData,
  toggleAutomationRecord,
  toggleWorkspaceModule,
  updateWorkspaceSettings,
  updateWorkspaceUiConfig,
} from './src/server/workspaceService.ts';
import {
  createManualTimeEntryRecord,
  createProjectRecord,
  createProjectTaskRecord,
  createSubtaskRecord,
  createTaskCommentRecord,
  deleteProjectTaskRecord,
  deleteSubtaskRecord,
  deleteTaskCommentRecord,
  deleteTimeEntryRecord,
  generateInvoiceFromBillableTime,
  startTimeEntryRecord,
  stopTimeEntryRecord,
  toggleSubtaskRecord,
  updateProjectTaskRecord,
} from './src/server/projectsService.ts';
import {
  convertQuoteToInvoiceTransactional,
  createExpenseRecord,
  createLedgerAccountRecord,
  createQuoteRecord,
  createRecurringInvoiceRecord,
  deleteExpenseRecord,
  deleteRecurringInvoiceRecord,
  issueCreditNoteTransactional,
  recordPartialInvoicePaymentTransactional,
  runDueRecurringInvoicesTransactional,
  runRecurringInvoiceNowTransactional,
  updateExpenseStatusTransactional,
  updateQuoteStatusRecord,
  updateRecurringInvoiceStatusRecord,
} from './src/server/financeService.ts';
import {
  queryPaginatedRecords,
  type PaginatedResource,
} from './src/server/recordsQueryService.ts';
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
} from './src/server/crmPipelineService.ts';
import {
  addContractMilestoneRecord,
  convertMilestoneToInvoiceTransactional,
  createContractRecord,
  deleteContractRecord,
  updateContractRecord,
} from './src/server/contractsService.ts';
import {
  createPlatformLanguage,
  deletePlatformLanguage,
  isLanguageEnabled,
  listAllPlatformLanguages,
  listPublicLanguages,
  updatePlatformLanguage,
} from './src/server/languageService.ts';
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
} from './src/server/filesService.ts';
import {
  getNotificationPreferences,
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  notifyWorkspaceMembers,
  updateNotificationPreferences,
} from './src/server/notificationsService.ts';
import {
  authenticateApiKeyToken,
  createWorkspaceApiKey,
  DELEGATABLE_API_KEY_PERMISSIONS,
  listWorkspaceApiKeys,
  revokeWorkspaceApiKey,
} from './src/server/apiKeyService.ts';
import {
  handleMcpJsonRpc,
  type JsonRpcRequest,
  type JsonRpcResponse,
} from './src/server/mcpService.ts';
import {
  createProductCategoryRecord,
  createProductVariantRecord,
  createPurchaseOrderRecord,
  createReorderPurchaseOrder,
  createVendorBillRecord,
  createWarehouseRecord,
  deleteProductCategoryRecord,
  deleteProductVariantRecord,
  receivePurchaseOrderTransactional,
  recordStockMovementTransactional,
  recordVendorBillPaymentTransactional,
  syncProductVariantMatrixRecord,
  updateCatalogItemRecord,
  updatePurchaseOrderStatusRecord,
} from './src/server/procurementService.ts';
import {
  createCampaignRecord,
  createCompensationPlanRecord,
  createCustomAutomationRecord,
  createCustomRoleRecord,
  createDepartmentRecord,
  createEmployeeRecord,
  createLeadFormRecord,
  createLeaveRequestRecord,
  createPayslipRecord,
  createSalaryAdvanceRecord,
  deleteAutomationRecord,
  deleteCampaignRecord,
  deleteCompensationPlanRecord,
  deleteCustomRoleRecord,
  deleteDepartmentRecord,
  deleteEmployeeRecord,
  deleteLeadFormRecord,
  deletePayslipRecord,
  dispatchWorkspaceWorkflowEvent,
  getPublicLeadFormBySlug,
  payPayslipTransactional,
  paySalaryAdvanceTransactional,
  reviewLeaveRequestRecord,
  reviewSalaryAdvanceRecord,
  submitPublicLeadForm,
  testRunAutomationRecord,
  toggleLeadFormRecord,
  updateCampaignRecord,
  updateCompensationPlanRecord,
  updateCustomRoleRecord,
  updateDepartmentRecord,
  updateEmployeeRecord,
} from './src/server/growthAndOpsService.ts';
import {
  completePasswordReset,
  exportWorkspaceCsv,
  importWorkspaceCsv,
  inspectPasswordResetToken,
  issuePasswordResetLinkAdmin,
  issuePasswordResetLinkForMember,
  requestPublicPasswordReset,
  type CsvExportResource,
} from './src/server/csvAndRecoveryService.ts';
import type {
  AutomationActionType,
  CatalogItemType,
  CommissionTier,
  CommissionTierMode,
  CompensationModelType,
  DealStage,
  LeaveDurationUnit,
  LeaveStatus,
  LeaveType,
  LinkedEntityType,
  ModuleId,
  PartyNoteKind,
  PartyRole,
  PartySource,
  PaymentMethod,
  PermissionKey,
  PurchaseOrderStatus,
  RecurringFrequency,
  StockMovementType,
  TaskPriority,
  TaskStatus,
} from './src/types/os.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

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

const createInviteSchema = z.object({
  email: z.string().trim().email().max(180),
  role: z.enum(['owner', 'admin', 'manager', 'member', 'viewer']).default('member'),
});

const updateMemberSchema = z.object({
  role: z.enum(['owner', 'admin', 'manager', 'member', 'viewer']).optional(),
  status: z.enum(['active', 'suspended']).optional(),
});

const platformSettingsSchema = z.object({
  instanceNameFa: z.string().trim().min(2).max(120).optional(),
  instanceNameEn: z.string().trim().min(2).max(120).optional(),
  deploymentMode: z.enum(['self_hosted', 'cloud']).optional(),
  allowPublicRegistration: z.boolean().optional(),
  inviteDeliveryMode: z.enum(['link_only', 'smtp_optional']).optional(),
});

const platformUserUpdateSchema = z.object({
  status: z.enum(['active', 'suspended']).optional(),
  isPlatformAdmin: z.boolean().optional(),
});

const platformOrgCreateSchema = z.object({
  organizationName: z.string().trim().min(2).max(140),
  workspaceName: z.string().trim().min(2).max(140),
  ownerEmail: z.string().trim().email().max(180),
  preset: z.enum(['iran', 'global']).default('iran'),
  includeDemoData: z.boolean().default(true),
});

const resetWorkspaceSchema = z.object({
  includeDemoData: z.boolean().default(true),
});

const settingsSchema = z.object({
  locale: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z]{2,8}(-[a-z0-9]{2,4})?$/)
    .optional(),
  calendar: z.enum(['jalali', 'gregorian']).optional(),
  currency: z.enum(['IRT', 'USD', 'EUR']).optional(),
  countryPack: z.enum(['pack-ir-essentials', 'pack-global-standard']).optional(),
  fiscalYearStartFa: z.string().min(1).max(80).optional(),
  fiscalYearStartEn: z.string().min(1).max(80).optional(),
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

const partyPhoneEntrySchema = z.object({
  id: z.string().trim().max(80).optional(),
  number: z.string().trim().min(1).max(40),
  role: z.string().trim().max(80).default(''),
  contactPerson: z.string().trim().max(120).optional(),
});

const partySchema = z.object({
  nameFa: z.string().trim().min(1).max(160),
  nameEn: z.string().trim().min(1).max(160),
  contactFa: z.string().trim().max(120).default('—'),
  contactEn: z.string().trim().max(120).default('—'),
  email: z.string().trim().email().default('contact@company.com'),
  phone: z.string().trim().max(40).default('—'),
  phones: z.array(partyPhoneEntrySchema).max(20).optional(),
  cityFa: z.string().trim().max(80).default('تهران'),
  cityEn: z.string().trim().max(80).default('Tehran'),
  roles: z
    .array(z.enum(['lead', 'customer', 'vendor', 'partner']))
    .min(1)
    .default(['lead']),
  source: z
    .enum(['direct', 'inbound', 'referral', 'campaign', 'partner'])
    .optional(),
  leadScore: z.number().int().min(0).max(100).optional(),
});

const updatePartySchema = z.object({
  source: z
    .enum(['direct', 'inbound', 'referral', 'campaign', 'partner'])
    .optional(),
  leadScore: z.number().int().min(0).max(100).optional(),
  nextFollowUpAt: z.string().max(64).nullable().optional(),
  roles: z
    .array(z.enum(['lead', 'customer', 'vendor', 'partner']))
    .min(1)
    .optional(),
  phone: z.string().trim().max(40).optional(),
  phones: z.array(partyPhoneEntrySchema).max(20).optional(),
  email: z.string().trim().email().max(180).optional(),
});

const createDealSchema = z.object({
  partyId: z.string().trim().min(1).max(80),
  titleFa: z.string().trim().min(2).max(180),
  titleEn: z.string().trim().min(2).max(180),
  stage: z
    .enum(['qualification', 'discovery', 'proposal', 'negotiation', 'won', 'lost'])
    .default('qualification'),
  valueUsd: z.number().finite().min(0).max(100_000_000),
  probability: z.number().int().min(0).max(100).optional(),
  expectedCloseAt: z.string().max(64).optional(),
  source: z
    .enum(['direct', 'inbound', 'referral', 'campaign', 'partner'])
    .optional(),
  notes: z.string().max(1500).optional(),
});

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
  lines: z
    .array(
      z.object({
        itemId: z.string().min(1),
        quantity: z.number().int().min(1).max(10000),
      }),
    )
    .min(1),
  confirmImmediately: z.boolean().default(false),
});

const restockSchema = z.object({
  amount: z.number().int().min(1).max(10000).default(5),
});

const createCatalogItemSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[A-Za-z0-9_-]+$/),
  barcode: z.string().trim().max(80).optional(),
  categoryId: z.string().trim().max(80).optional(),
  nameFa: z.string().trim().min(1).max(160),
  nameEn: z.string().trim().min(1).max(160),
  itemType: z.enum(['PHYSICAL_PRODUCT', 'SERVICE']),
  unitPriceUsd: z.number().finite().min(0).max(100_000_000),
  costPriceUsd: z.number().finite().min(0).max(100_000_000).optional(),
  trackInventory: z.boolean().optional(),
  stockOnHand: z.number().int().min(0).max(1_000_000).optional(),
  reorderPoint: z.number().int().min(0).max(100_000).optional(),
  warehouseId: z.string().trim().max(80).optional(),
});

const createProductCategorySchema = z.object({
  nameFa: z.string().trim().min(1).max(120),
  nameEn: z.string().trim().min(1).max(120),
  slug: z.string().trim().max(80).optional(),
});

const updateCatalogItemSchema = z.object({
  barcode: z.string().trim().max(80).nullable().optional(),
  categoryId: z.string().trim().max(80).nullable().optional(),
  costPriceUsd: z.number().finite().min(0).max(100_000_000).optional(),
  unitPriceUsd: z.number().finite().min(0).max(100_000_000).optional(),
  reorderPoint: z.number().int().min(0).max(100_000).optional(),
});

const createProductVariantSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[A-Za-z0-9_-]+$/),
  barcode: z.string().trim().max(80).optional(),
  nameFa: z.string().trim().min(1).max(160),
  nameEn: z.string().trim().min(1).max(160),
  attributes: z.record(z.string(), z.string()).optional(),
  priceDeltaUsd: z.number().finite().min(-100_000_000).max(100_000_000).optional(),
  costPriceUsd: z.number().finite().min(0).max(100_000_000).optional(),
  stockOnHand: z.number().int().min(0).max(1_000_000).optional(),
  warehouseId: z.string().trim().max(80).optional(),
});

const syncProductVariantMatrixSchema = z.object({
  warehouseId: z.string().trim().max(80).optional(),
  deleteRemoved: z.boolean().optional(),
  variants: z
    .array(
      z.object({
        id: z.string().trim().max(80).optional(),
        sku: z
          .string()
          .trim()
          .min(2)
          .max(40)
          .regex(/^[A-Za-z0-9_-]+$/),
        barcode: z.string().trim().max(80).optional(),
        nameFa: z.string().trim().min(1).max(160),
        nameEn: z.string().trim().min(1).max(160),
        attributes: z.record(z.string(), z.string()).default({}),
        priceDeltaUsd: z.number().finite().min(-100_000_000).max(100_000_000).default(0),
        costPriceUsd: z.number().finite().min(0).max(100_000_000).default(0),
        stockOnHand: z.number().int().min(0).max(1_000_000).optional(),
      }),
    )
    .max(150),
});

const createWarehouseSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(24)
    .regex(/^[A-Za-z0-9_-]+$/),
  nameFa: z.string().trim().min(1).max(120),
  nameEn: z.string().trim().min(1).max(120),
  cityFa: z.string().trim().min(1).max(80),
  cityEn: z.string().trim().min(1).max(80),
  address: z.string().trim().max(300).optional(),
  isDefault: z.boolean().optional(),
});

const stockMovementSchema = z.object({
  movementType: z.enum(['receipt', 'issue', 'transfer', 'adjustment']),
  catalogItemId: z.string().trim().min(1).max(80),
  variantId: z.string().trim().max(80).nullable().optional(),
  fromWarehouseId: z.string().trim().max(80).nullable().optional(),
  toWarehouseId: z.string().trim().max(80).nullable().optional(),
  quantity: z.number().int().min(1).max(1_000_000),
  note: z.string().trim().max(400).optional(),
});

const createPurchaseOrderSchema = z.object({
  vendorId: z.string().trim().min(1).max(80),
  warehouseId: z.string().trim().min(1).max(80),
  lines: z
    .array(
      z.object({
        itemId: z.string().trim().min(1).max(80),
        variantId: z.string().trim().max(80).optional(),
        description: z.string().trim().max(240).optional(),
        orderedQty: z.number().int().min(1).max(1_000_000),
        unitCostUsd: z.number().finite().min(0).max(100_000_000),
      }),
    )
    .min(1),
  expectedDate: z.string().max(64).optional(),
  notes: z.string().max(1500).optional(),
  markOrdered: z.boolean().optional(),
});

const updatePurchaseOrderStatusSchema = z.object({
  status: z.enum(['ordered', 'cancelled']),
});

const receivePurchaseOrderSchema = z.object({
  quantities: z
    .array(
      z.object({
        itemId: z.string().trim().min(1).max(80),
        variantId: z.string().trim().max(80).optional(),
        receiveQty: z.number().int().min(0).max(1_000_000),
      }),
    )
    .optional(),
  note: z.string().trim().max(400).optional(),
});

const createVendorBillSchema = z.object({
  vendorId: z.string().trim().max(80).optional(),
  purchaseOrderId: z.string().trim().max(80).optional(),
  subtotalUsd: z.number().finite().min(0).max(100_000_000).optional(),
  dueDate: z.string().max(64).optional(),
  notes: z.string().max(1500).optional(),
});

const recordVendorBillPaymentSchema = z.object({
  amountUsd: z.number().finite().positive().max(100_000_000),
  method: z.enum(['bank_transfer', 'card', 'cash', 'check']).default('bank_transfer'),
  reference: z.string().trim().max(120).optional(),
  note: z.string().trim().max(400).optional(),
});

const createProjectSchema = z.object({
  partyId: z.string().trim().min(1).max(80),
  titleFa: z.string().trim().min(2).max(180),
  titleEn: z.string().trim().min(2).max(180),
  description: z.string().max(1500).optional(),
  hourlyRateUsd: z.number().finite().min(0).max(100_000).default(85),
});

const createTaskSchema = z.object({
  titleFa: z.string().trim().min(2).max(180),
  titleEn: z.string().trim().min(2).max(180),
  assigneeFa: z.string().trim().max(120).optional(),
  assigneeEn: z.string().trim().max(120).optional(),
  status: z.enum(['todo', 'in_progress', 'done']).default('todo'),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  estimatedMinutes: z.number().int().min(15).max(100000).default(120),
  dueDate: z.string().max(64).optional(),
});

const updateTaskSchema = z.object({
  status: z.enum(['todo', 'in_progress', 'done']).optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  estimatedMinutes: z.number().int().min(15).max(100000).optional(),
  dueDate: z.string().max(64).optional(),
  assigneeFa: z.string().trim().max(120).optional(),
  assigneeEn: z.string().trim().max(120).optional(),
});

const createLedgerAccountSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(16)
    .regex(/^[A-Za-z0-9_-]+$/),
  nameFa: z.string().trim().min(2).max(140),
  nameEn: z.string().trim().min(2).max(140),
  type: z.enum(['asset', 'liability', 'equity', 'revenue', 'expense']),
});

const createQuoteSchema = z.object({
  partyId: z.string().trim().min(1).max(80),
  lines: z
    .array(
      z.object({
        description: z.string().trim().min(1).max(240),
        quantity: z.number().int().min(1).max(10000),
        unitPriceUsd: z.number().finite().min(0.01).max(100_000_000),
        itemId: z.string().trim().max(80).optional(),
      }),
    )
    .min(1),
  validUntil: z.string().max(64).optional(),
  notes: z.string().max(1500).optional(),
});

const updateQuoteStatusSchema = z.object({
  status: z.enum(['draft', 'sent', 'accepted', 'declined']),
});

const recordPartialPaymentSchema = z.object({
  amountUsd: z.number().finite().positive().max(100_000_000),
  method: z.enum(['bank_transfer', 'card', 'cash', 'check']).default('bank_transfer'),
  reference: z.string().trim().max(120).optional(),
  note: z.string().trim().max(500).optional(),
});

const createExpenseSchema = z.object({
  vendorName: z.string().trim().min(2).max(140),
  description: z.string().trim().min(2).max(500),
  accountCode: z.string().trim().min(2).max(16),
  projectId: z.string().trim().max(80).nullable().optional(),
  amountUsd: z.number().finite().positive().max(100_000_000),
  expenseDate: z.string().max(64).optional(),
  receiptRef: z.string().trim().max(120).optional(),
  approveImmediately: z.boolean().optional(),
});

const expenseDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
});

const issueCreditNoteSchema = z
  .object({
    fullCredit: z.boolean().optional(),
    amountUsd: z.number().finite().positive().max(100_000_000).optional(),
    reason: z.string().trim().min(2).max(500),
  })
  .refine((v) => v.fullCredit || (typeof v.amountUsd === 'number' && v.amountUsd > 0), {
    message: 'Credit amount or full credit selection is required.',
  });

const createRecurringInvoiceSchema = z.object({
  title: z.string().trim().min(2).max(160),
  partyId: z.string().trim().min(1).max(80),
  frequency: z.enum(['weekly', 'monthly', 'quarterly', 'annual']),
  lines: z
    .array(
      z.object({
        description: z.string().trim().min(1).max(240),
        quantity: z.number().int().min(1).max(10000),
        unitPriceUsd: z.number().finite().min(0.01).max(100_000_000),
        itemId: z.string().trim().max(80).optional(),
      }),
    )
    .min(1),
  nextRunDate: z.string().max(64).optional(),
  endDate: z.string().max(64).optional(),
  notes: z.string().max(1500).optional(),
});

const updateRecurringStatusSchema = z.object({
  status: z.enum(['active', 'paused']),
});

const createSubtaskSchema = z.object({
  title: z.string().trim().min(1).max(240),
});

const toggleSubtaskSchema = z.object({
  completed: z.boolean(),
});

const startTimeEntrySchema = z.object({
  projectId: z.string().trim().min(1).max(80),
  taskId: z.string().trim().max(80).nullable().optional(),
  description: z.string().trim().max(400).default(''),
  billable: z.boolean().default(true),
  hourlyRateUsd: z.number().finite().min(0).max(100_000).optional(),
});

const manualTimeEntrySchema = z.object({
  projectId: z.string().trim().min(1).max(80),
  taskId: z.string().trim().max(80).nullable().optional(),
  description: z.string().trim().min(1).max(400),
  durationMinutes: z.number().int().min(1).max(14400),
  billable: z.boolean().default(true),
  hourlyRateUsd: z.number().finite().min(0).max(100_000).optional(),
});

const invoiceTimeSchema = z.object({
  entryIds: z.array(z.string().trim().min(1)).optional(),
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

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128),
  revokeOtherSessions: z.boolean().default(true),
});

const loginRateLimit = createRateLimiter({
  bucket: 'auth_login',
  windowMs: 15 * 60 * 1000,
  maxRequests: 15,
  message: 'Too many sign-in attempts. Please wait a few minutes and try again.',
});

const registerRateLimit = createRateLimiter({
  bucket: 'auth_register',
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
  message: 'Too many registration attempts. Please try again later.',
});

const inviteRateLimit = createRateLimiter({
  bucket: 'auth_invite',
  windowMs: 15 * 60 * 1000,
  maxRequests: 25,
  message: 'Too many invitation checks. Please try again shortly.',
});

const passwordRateLimit = createRateLimiter({
  bucket: 'account_password',
  windowMs: 15 * 60 * 1000,
  maxRequests: 8,
  message: 'Too many password change attempts. Please wait before trying again.',
});

function getClientIp(req: express.Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function getOriginUrl(req: express.Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) return configured.replace(/\/$/, '');
  const host = req.get('host') || `localhost:${PORT}`;
  return `${req.protocol}://${host}`;
}

function getUserAgent(req: express.Request): string | null {
  const ua = req.get('user-agent');
  return ua ? ua.slice(0, 240) : null;
}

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

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  // Allow larger base64 payloads strictly on file upload endpoints; keep all other endpoints capped at 1mb.
  const uploadJsonParser = express.json({ limit: '16mb' });
  const defaultJsonParser = express.json({ limit: '1mb' });
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/workspace/files') && req.method === 'POST') {
      uploadJsonParser(req, res, next);
      return;
    }
    defaultJsonParser(req, res, next);
  });

  // Healthcheck for Coolify / Docker (live PostgreSQL check without leaking sensitive internals)
  app.get('/api/health', async (_req, res) => {
    const storageDriver =
      (process.env.STORAGE_DRIVER || 'local').toLowerCase().trim() === 's3'
        ? 's3'
        : 'local';
    try {
      await getPool().query('SELECT 1');
      res.json({
        ok: true,
        status: 'healthy',
        database: 'connected',
        storageDriver,
        uptimeSeconds: Math.floor(process.uptime()),
      });
    } catch {
      res.status(503).json({
        ok: false,
        status: 'degraded',
        database: 'unreachable',
        storageDriver,
      });
    }
  });

  // Lazily guarantee PostgreSQL tables exist on first API call
  app.use(
    [
      '/api/i18n',
      '/api/auth',
      '/api/public',
      '/api/account',
      '/api/workspace',
      '/api/workspaces',
      '/api/platform',
      '/api/mcp',
    ],
    async (_req, res, next) => {
      try {
        await ensureDatabaseSchema();
        next();
      } catch (err) {
        console.error('Database initialization error:', err);
        res.status(503).json({
          error:
            'Unable to connect to PostgreSQL. Verify DATABASE_URL and network access in Secrets.',
        });
      }
    },
  );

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

  // --- Public Host-Header Multi-Tenant Routing & Storefront APIs ---
  app.get('/api/public/resolve-host', async (req, res) => {
    try {
      const rawHost =
        (typeof req.headers['x-forwarded-host'] === 'string'
          ? req.headers['x-forwarded-host'].split(',')[0]
          : undefined) || req.headers.host;
      const result = await resolveStorefrontByHost(rawHost);
      res.json(result);
    } catch {
      res.json({ matched: false, mode: 'app' });
    }
  });

  app.get('/api/public/store/:slug', inviteRateLimit, async (req, res) => {
    try {
      const payload = await getPublicStorefrontBySlug(String(req.params.slug));
      res.json(payload);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Storefront not found or offline.';
      res.status(404).json({ error: msg });
    }
  });

  app.post('/api/public/store/:slug/inquiry', inviteRateLimit, async (req, res) => {
    const parsed = z
      .object({
        formSlug: z.string().trim().max(80).optional(),
        name: z.string().trim().min(2).max(140),
        company: z.string().trim().max(140).optional(),
        email: z.string().trim().email().max(180).optional().or(z.literal('')),
        phone: z.string().trim().min(5).max(40),
        notes: z.string().trim().max(1000).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete your name and phone number.' });
      return;
    }
    try {
      const result = await submitPublicStoreInquiry(String(req.params.slug), {
        ...parsed.data,
        email: parsed.data.email || undefined,
      });
      res.status(201).json(result);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to submit storefront inquiry.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/public/store/:slug/reviews', inviteRateLimit, async (req, res) => {
    const parsed = z
      .object({
        catalogItemId: z.string().trim().min(1).max(80),
        authorName: z.string().trim().min(2).max(120),
        authorEmail: z.string().trim().email().max(180).optional().or(z.literal('')),
        rating: z.number().int().min(1).max(5),
        title: z.string().trim().max(140).optional(),
        comment: z.string().trim().min(3).max(1500),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete your name, rating (1-5), and review comment.' });
      return;
    }
    try {
      const result = await submitPublicProductReview(String(req.params.slug), {
        ...parsed.data,
        authorEmail: parsed.data.authorEmail || undefined,
      });
      res.status(201).json(result);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to submit product review.';
      res.status(400).json({ error: msg });
    }
  });

  app.get('/sitemap.xml', async (req, res) => {
    try {
      const rawHost =
        (typeof req.headers['x-forwarded-host'] === 'string'
          ? req.headers['x-forwarded-host'].split(',')[0]
          : undefined) || req.headers.host;
      const explicitSlug =
        typeof req.query.store === 'string' ? req.query.store : undefined;
      const xml = await generateStorefrontSitemapXml({
        explicitSlug,
        rawHost,
        protocol: req.protocol,
        forwardedProto:
          typeof req.headers['x-forwarded-proto'] === 'string'
            ? req.headers['x-forwarded-proto']
            : undefined,
      });
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.send(xml);
    } catch {
      res.status(500).type('text/plain').send('Unable to generate sitemap.');
    }
  });

  app.get('/robots.txt', async (req, res) => {
    try {
      const rawHost =
        (typeof req.headers['x-forwarded-host'] === 'string'
          ? req.headers['x-forwarded-host'].split(',')[0]
          : undefined) || req.headers.host;
      const explicitSlug =
        typeof req.query.store === 'string' ? req.query.store : undefined;
      const txt = await generateStorefrontRobotsTxt({
        explicitSlug,
        rawHost,
        protocol: req.protocol,
        forwardedProto:
          typeof req.headers['x-forwarded-proto'] === 'string'
            ? req.headers['x-forwarded-proto']
            : undefined,
      });
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.send(txt);
    } catch {
      res.status(200).type('text/plain').send('User-agent: *\nAllow: /\nDisallow: /api/\n');
    }
  });

  app.post('/api/public/store/:slug/checkout', inviteRateLimit, async (req, res) => {
    const parsed = z
      .object({
        customerName: z.string().trim().min(2).max(140),
        email: z.string().trim().email().max(180).optional().or(z.literal('')),
        customerEmail: z.string().trim().email().max(180).optional().or(z.literal('')),
        phone: z.string().trim().min(5).max(40).optional(),
        customerPhone: z.string().trim().min(5).max(40).optional(),
        companyName: z.string().trim().max(140).optional(),
        city: z.string().trim().max(80).optional(),
        address: z.string().trim().max(400).optional(),
        shippingAddress: z.string().trim().max(400).optional(),
        note: z.string().trim().max(500).optional(),
        shippingMethodId: z.string().trim().max(60).optional(),
        paymentMethod: z.enum(['cod', 'zarinpal', 'zibal', 'stripe']).optional(),
        items: z
          .array(
            z.object({
              itemId: z.string().trim().min(1).max(80),
              variantId: z.string().trim().min(1).max(80).nullable().optional(),
              quantity: z.number().int().min(1).max(999).optional(),
              qty: z.number().int().min(1).max(999).optional(),
            }),
          )
          .min(1)
          .max(30),
      })
      .safeParse(req.body);

    const resolvedPhone = parsed.success
      ? (parsed.data.customerPhone || parsed.data.phone || '').trim()
      : '';
    if (!parsed.success || resolvedPhone.length < 5) {
      res.status(400).json({ error: 'Please complete your contact details and cart items.' });
      return;
    }

    const rawProto =
      (typeof req.headers['x-forwarded-proto'] === 'string'
        ? req.headers['x-forwarded-proto'].split(',')[0]
        : req.protocol) || 'https';
    const rawHost =
      (typeof req.headers['x-forwarded-host'] === 'string'
        ? req.headers['x-forwarded-host'].split(',')[0]
        : req.headers.host) || 'localhost:3000';
    const appBaseUrl =
      process.env.APP_URL?.trim() || `${rawProto.trim()}://${rawHost.trim()}`;

    try {
      const result = await checkoutPublicStorefront(
        String(req.params.slug),
        {
          customerName: parsed.data.customerName,
          email: (parsed.data.customerEmail || parsed.data.email || '').trim() || undefined,
          phone: resolvedPhone,
          companyName: parsed.data.companyName,
          city: parsed.data.city,
          address: parsed.data.shippingAddress || parsed.data.address,
          note: parsed.data.note,
          shippingMethodId: parsed.data.shippingMethodId,
          paymentMethod: parsed.data.paymentMethod,
          items: parsed.data.items.map((it) => ({
            itemId: it.itemId,
            variantId: it.variantId ?? null,
            quantity: it.quantity ?? it.qty ?? 1,
          })),
        },
        appBaseUrl,
      );
      res.status(201).json(result);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to complete storefront order.';
      res.status(400).json({ error: msg });
    }
  });

  app.get('/api/public/payments/callback/:provider', inviteRateLimit, async (req, res) => {
    const providerParsed = z
      .enum(['zarinpal', 'zibal', 'stripe'])
      .safeParse(req.params.provider);
    if (!providerParsed.success) {
      res.redirect('/?paymentStatus=failed');
      return;
    }
    try {
      const result = await handlePublicPaymentCallback(providerParsed.data, {
        txId: typeof req.query.txId === 'string' ? req.query.txId : undefined,
        Authority: typeof req.query.Authority === 'string' ? req.query.Authority : undefined,
        Status: typeof req.query.Status === 'string' ? req.query.Status : undefined,
        trackId: typeof req.query.trackId === 'string' ? req.query.trackId : undefined,
        success: typeof req.query.success === 'string' ? req.query.success : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        session_id: typeof req.query.session_id === 'string' ? req.query.session_id : undefined,
      });
      res.redirect(result.redirectUrl);
    } catch {
      res.redirect('/?paymentStatus=failed');
    }
  });

  app.get('/api/public/payments/sandbox/:txId', inviteRateLimit, async (req, res) => {
    try {
      const info = await getPublicSandboxTransaction(String(req.params.txId));
      res.json(info);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sandbox payment session not found.';
      res.status(404).json({ error: msg });
    }
  });

  app.post('/api/public/payments/sandbox/:txId/complete', inviteRateLimit, async (req, res) => {
    const parsed = z.object({ action: z.enum(['approve', 'cancel']) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid sandbox payment action.' });
      return;
    }
    try {
      const result = await completePublicSandboxTransaction(
        String(req.params.txId),
        parsed.data.action,
      );
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to complete sandbox payment.';
      res.status(400).json({ error: msg });
    }
  });

  app.get('/api/public/portal/:token', inviteRateLimit, async (req, res) => {
    try {
      const portal = await getPublicCustomerPortalByToken(String(req.params.token));
      res.json(portal);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Customer portal link is invalid or expired.';
      res.status(404).json({ error: msg });
    }
  });

  app.post('/api/public/portal/:token/quotes/:quoteId/accept', inviteRateLimit, async (req, res) => {
    try {
      const portal = await acceptPublicPortalQuote(
        String(req.params.token),
        String(req.params.quoteId),
      );
      res.json(portal);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to accept quote online.';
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
        res.status(400).json({ error: msg });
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
        res.status(400).json({ error: msg });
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
        res.status(400).json({ error: msg });
      }
    },
  );

  // --- Contracts & Payment Milestones ---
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
        res.status(400).json({ error: msg });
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
        res.status(400).json({ error: msg });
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
        res.status(400).json({ error: msg });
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
        res.status(400).json({ error: msg });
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
        res.status(400).json({ error: msg });
      }
    },
  );

  // --- Workspace UI Customization & Business Mode Presets ---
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

  // --- Protected Workspace API Routes (with Server-Side RBAC) ---
  app.get('/api/workspace', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const [state, userWorkspaces] = await Promise.all([
        getWorkspaceState(req.auth!.workspaceId),
        getUserWorkspaces(req.auth!.userId),
      ]);
      res.json({
        user: {
          id: req.auth!.userId,
          email: req.auth!.email,
          fullName: req.auth!.fullName,
          role: req.auth!.role,
          permissions: req.auth!.permissions,
          isPlatformAdmin: req.auth!.isPlatformAdmin,
        },
        workspaces: userWorkspaces,
        state,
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
        const canReadAudit = hasPermission(req.auth!.role, 'audit:read');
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
      try {
        const result = await createWorkspaceInvitation(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create invitation.';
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
        res.json({ governance });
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
        res.json({ governance });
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
        res.json({ governance });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to remove member.';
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
        );
        res.status(201).json({ state });
      } catch (err) {
        console.error('Create party error:', err);
        res.status(500).json({ error: 'Failed to create party.' });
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
        );
        res.json({ state });
      } catch (err) {
        console.error('Convert lead error:', err);
        res.status(400).json({ error: 'Failed to convert lead.' });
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
        res.status(400).json({ error: msg });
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
        res.status(400).json({ error: msg });
      }
    },
  );

  app.get(
    '/api/workspace/crm/duplicates',
    requireAuth,
    requirePermission('crm:read'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const groups = await findDuplicateParties(req.auth!.workspaceId);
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
        res.status(400).json({ error: msg });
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
        res.status(400).json({ error: msg });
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
        res.status(400).json({ error: msg });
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
        res.status(400).json({ error: msg });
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
        res.status(400).json({ error: msg });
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
        !hasPermission(req.auth!.role, 'sales:confirm')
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
        res.status(400).json({ error: msg });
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
        console.error('Confirm order error:', err);
        res.status(500).json({ error: 'Failed to confirm order.' });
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
        res.status(400).json({ error: msg });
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
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/catalog',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createCatalogItemSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid catalog item details.' });
        return;
      }
      try {
        const state = await createCatalogItemRecord(
          req.auth!.workspaceId,
          req.auth!.fullName,
          {
            ...parsed.data,
            itemType: parsed.data.itemType as CatalogItemType,
          },
        );
        await recordAuditLog({
          organizationId: req.auth!.organizationId,
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorEmail: req.auth!.email,
          actorName: req.auth!.fullName,
          action: 'catalog.item.created',
          entityType: 'catalog_item',
          entityId: parsed.data.sku.toUpperCase(),
          ipAddress: getClientIp(req),
        });
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create catalog item.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/inventory/:itemId/restock',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = restockSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid restock quantity.' });
        return;
      }
      try {
        const state = await restockCatalogItem(
          req.auth!.workspaceId,
          String(req.params.itemId),
          parsed.data.amount,
          req.auth!.fullName,
        );
        res.json({ state });
      } catch (err) {
        console.error('Restock error:', err);
        res.status(400).json({ error: 'Failed to adjust stock.' });
      }
    },
  );

  // --- Phase 3.1: Categories, Variants, Warehouses, Movements & Procurement ---
  app.post(
    '/api/workspace/inventory/categories',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createProductCategorySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid category payload.' });
        return;
      }
      try {
        const state = await createProductCategoryRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create product category.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/inventory/categories/:categoryId',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteProductCategoryRecord(
          req.auth!,
          String(req.params.categoryId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to delete product category.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/catalog/:itemId',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = updateCatalogItemSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid catalog item update payload.' });
        return;
      }
      try {
        const state = await updateCatalogItemRecord(
          req.auth!,
          String(req.params.itemId),
          parsed.data,
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update catalog item.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/catalog/:itemId/variants',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createProductVariantSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid product variant payload.' });
        return;
      }
      try {
        const state = await createProductVariantRecord(
          req.auth!,
          String(req.params.itemId),
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create product variant.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/catalog/:itemId/variants/:variantId',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteProductVariantRecord(
          req.auth!,
          String(req.params.itemId),
          String(req.params.variantId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to delete product variant.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.put(
    '/api/workspace/catalog/:itemId/variants/matrix',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = syncProductVariantMatrixSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid product variant matrix payload.' });
        return;
      }
      try {
        const state = await syncProductVariantMatrixRecord(
          req.auth!,
          String(req.params.itemId),
          parsed.data,
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to save variant matrix.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/inventory/warehouses',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createWarehouseSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid warehouse fields.' });
        return;
      }
      try {
        const state = await createWarehouseRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create warehouse.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/inventory/movements',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = stockMovementSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid stock movement payload.' });
        return;
      }
      try {
        const result = await recordStockMovementTransactional(
          req.auth!,
          {
            ...parsed.data,
            movementType: parsed.data.movementType as Exclude<
              StockMovementType,
              'po_receipt' | 'sales_issue'
            >,
          },
          getClientIp(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to record stock movement.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/procurement/purchase-orders',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createPurchaseOrderSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid purchase order payload.' });
        return;
      }
      try {
        const state = await createPurchaseOrderRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        void notifyWorkspaceMembers({
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorName: req.auth!.fullName,
          category: 'system',
          titleFa: 'سفارش خرید جدید ثبت شد',
          titleEn: 'New purchase order created',
          bodyFa: `${req.auth!.fullName} یک سفارش خرید تأمین‌کننده ثبت کرد.`,
          bodyEn: `${req.auth!.fullName} created a supplier purchase order.`,
          linkSection: 'inventory',
        }).catch(() => undefined);
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create purchase order.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/procurement/reorder-po',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          vendorId: z.string().trim().min(1).max(80),
          warehouseId: z.string().trim().min(1).max(80),
          itemIds: z.array(z.string().trim().min(1).max(80)).optional(),
          notes: z.string().max(1500).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid reorder purchase order payload.' });
        return;
      }
      try {
        const state = await createReorderPurchaseOrder(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create reorder purchase order.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/procurement/purchase-orders/:poId/status',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = updatePurchaseOrderStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid purchase order status.' });
        return;
      }
      try {
        const state = await updatePurchaseOrderStatusRecord(
          req.auth!,
          String(req.params.poId),
          parsed.data.status as Extract<
            PurchaseOrderStatus,
            'ordered' | 'cancelled'
          >,
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update purchase order.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/procurement/purchase-orders/:poId/receive',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = receivePurchaseOrderSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid goods receipt payload.' });
        return;
      }
      try {
        const result = await receivePurchaseOrderTransactional(
          req.auth!,
          String(req.params.poId),
          parsed.data,
          getClientIp(req),
        );
        void notifyWorkspaceMembers({
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorName: req.auth!.fullName,
          category: 'system',
          titleFa: 'رسید کالای سفارش خرید ثبت شد',
          titleEn: 'Purchase order goods received',
          bodyFa: `${req.auth!.fullName} رسید انبار برای سفارش خرید را ثبت کرد.`,
          bodyEn: `${req.auth!.fullName} received goods against a purchase order.`,
          linkSection: 'inventory',
        }).catch(() => undefined);
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to receive purchase order.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/projects',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createProjectSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid project payload.' });
        return;
      }
      try {
        const state = await createProjectRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create project.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/projects/:projectId/tasks',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createTaskSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid task payload.' });
        return;
      }
      try {
        const state = await createProjectTaskRecord(
          req.auth!,
          String(req.params.projectId),
          {
            ...parsed.data,
            status: parsed.data.status as TaskStatus,
            priority: parsed.data.priority as TaskPriority,
          },
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create task.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/projects/:projectId/tasks/:taskId',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = updateTaskSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid task update payload.' });
        return;
      }
      try {
        const state = await updateProjectTaskRecord(
          req.auth!,
          String(req.params.projectId),
          String(req.params.taskId),
          {
            ...parsed.data,
            status: parsed.data.status as TaskStatus | undefined,
            priority: parsed.data.priority as TaskPriority | undefined,
          },
        );
        res.json({ state });
      } catch (err) {
        console.error('Task update error:', err);
        res.status(500).json({ error: 'Failed to update task.' });
      }
    },
  );

  app.delete(
    '/api/workspace/projects/:projectId/tasks/:taskId',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteProjectTaskRecord(
          req.auth!,
          String(req.params.projectId),
          String(req.params.taskId),
        );
        res.json({ state });
      } catch (err) {
        console.error('Delete task error:', err);
        res.status(500).json({ error: 'Failed to delete task.' });
      }
    },
  );

  app.post(
    '/api/workspace/projects/:projectId/tasks/:taskId/subtasks',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createSubtaskSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid subtask title.' });
        return;
      }
      try {
        const state = await createSubtaskRecord(
          req.auth!,
          String(req.params.projectId),
          String(req.params.taskId),
          parsed.data.title,
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create subtask.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/subtasks/:subtaskId',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = toggleSubtaskSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid subtask state.' });
        return;
      }
      try {
        const state = await toggleSubtaskRecord(
          req.auth!,
          String(req.params.subtaskId),
          parsed.data.completed,
        );
        res.json({ state });
      } catch (err) {
        console.error('Subtask update error:', err);
        res.status(500).json({ error: 'Failed to update subtask.' });
      }
    },
  );

  app.delete(
    '/api/workspace/subtasks/:subtaskId',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteSubtaskRecord(
          req.auth!,
          String(req.params.subtaskId),
        );
        res.json({ state });
      } catch (err) {
        console.error('Delete subtask error:', err);
        res.status(500).json({ error: 'Failed to delete subtask.' });
      }
    },
  );

  app.post(
    '/api/workspace/projects/:projectId/tasks/:taskId/comments',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({ content: z.string().trim().min(1).max(2000) })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Comment cannot be empty.' });
        return;
      }
      try {
        const state = await createTaskCommentRecord(
          req.auth!,
          String(req.params.projectId),
          String(req.params.taskId),
          parsed.data.content,
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to add task comment.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/projects/:projectId/tasks/:taskId/comments/:commentId',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteTaskCommentRecord(
          req.auth!,
          String(req.params.projectId),
          String(req.params.taskId),
          String(req.params.commentId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to delete task comment.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/time-entries/start',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = startTimeEntrySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid timer payload.' });
        return;
      }
      try {
        const state = await startTimeEntryRecord(req.auth!, parsed.data);
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to start timer.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/time-entries/:entryId/stop',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await stopTimeEntryRecord(
          req.auth!,
          String(req.params.entryId),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to stop timer.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/time-entries',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = manualTimeEntrySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid time entry payload.' });
        return;
      }
      try {
        const state = await createManualTimeEntryRecord(req.auth!, parsed.data);
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to log time entry.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/time-entries/:entryId',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteTimeEntryRecord(
          req.auth!,
          String(req.params.entryId),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to delete time entry.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/projects/:projectId/invoice-time',
    requireAuth,
    requirePermission('projects:write'),
    requirePermission('sales:confirm'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = invoiceTimeSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid invoice generation payload.' });
        return;
      }
      try {
        const result = await generateInvoiceFromBillableTime(
          req.auth!,
          String(req.params.projectId),
          parsed.data.entryIds,
          getClientIp(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to generate invoice from billable time.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/projects/:projectId/complete',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await completeProjectRecord(
          req.auth!.workspaceId,
          String(req.params.projectId),
        );
        res.json({ state });
      } catch (err) {
        console.error('Complete project error:', err);
        res.status(500).json({ error: 'Failed to complete project.' });
      }
    },
  );

  app.post(
    '/api/workspace/invoices/:invoiceId/pay',
    requireAuth,
    requirePermission('finance:pay'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await recordInvoicePaymentTransactional(
          req.auth!.workspaceId,
          String(req.params.invoiceId),
        );
        await recordAuditLog({
          organizationId: req.auth!.organizationId,
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorEmail: req.auth!.email,
          actorName: req.auth!.fullName,
          action: 'finance.invoice.paid',
          entityType: 'invoice',
          entityId: String(req.params.invoiceId),
          ipAddress: getClientIp(req),
        });
        void notifyWorkspaceMembers({
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorName: req.auth!.fullName,
          category: 'finance',
          titleFa: 'فاکتور تسویه شد',
          titleEn: 'Invoice settled',
          bodyFa: `${req.auth!.fullName} پرداخت کامل فاکتور را در دفتر مالی ثبت کرد.`,
          bodyEn: `${req.auth!.fullName} recorded full settlement for an invoice.`,
          linkSection: 'finance',
        }).catch(() => undefined);
        void dispatchWorkspaceWorkflowEvent(
          req.auth!.workspaceId,
          'invoice.paid',
          { invoiceId: String(req.params.invoiceId) },
          req.auth!.fullName,
        ).catch(() => undefined);
        res.json(result);
      } catch (err) {
        console.error('Invoice payment error:', err);
        res.status(500).json({ error: 'Failed to record invoice payment.' });
      }
    },
  );

  // --- Finance 2.3: Partial Payments, Quotes, Expenses, Chart of Accounts ---
  app.post(
    '/api/workspace/invoices/:invoiceId/payments',
    requireAuth,
    requirePermission('finance:pay'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = recordPartialPaymentSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid payment payload.' });
        return;
      }
      try {
        const result = await recordPartialInvoicePaymentTransactional(
          req.auth!,
          String(req.params.invoiceId),
          parsed.data,
          getClientIp(req),
        );
        void dispatchWorkspaceWorkflowEvent(
          req.auth!.workspaceId,
          'invoice.paid',
          { invoiceId: String(req.params.invoiceId), amountUsd: parsed.data.amountUsd },
          req.auth!.fullName,
        ).catch(() => undefined);
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to record payment.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/finance/accounts',
    requireAuth,
    requirePermission('finance:pay'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createLedgerAccountSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid account fields.' });
        return;
      }
      try {
        const state = await createLedgerAccountRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create account.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/finance/quotes',
    requireAuth,
    requirePermission('sales:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createQuoteSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid quote fields.' });
        return;
      }
      try {
        const state = await createQuoteRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create quote.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/finance/quotes/:quoteId',
    requireAuth,
    requirePermission('sales:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = updateQuoteStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid quote status.' });
        return;
      }
      try {
        const state = await updateQuoteStatusRecord(
          req.auth!,
          String(req.params.quoteId),
          parsed.data.status,
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update quote.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/finance/quotes/:quoteId/convert',
    requireAuth,
    requirePermission('sales:confirm'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await convertQuoteToInvoiceTransactional(
          req.auth!,
          String(req.params.quoteId),
          getClientIp(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to convert quote.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/finance/expenses',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      if (
        !hasPermission(req.auth!.role, 'finance:pay') &&
        !hasPermission(req.auth!.role, 'sales:confirm')
      ) {
        res.status(403).json({
          error: 'Insufficient permissions: requires finance:pay.',
        });
        return;
      }
      const parsed = createExpenseSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid expense fields.' });
        return;
      }
      try {
        const result = await createExpenseRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to record expense.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/finance/expenses/:expenseId/decision',
    requireAuth,
    requirePermission('finance:pay'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = expenseDecisionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid expense decision.' });
        return;
      }
      try {
        const result = await updateExpenseStatusTransactional(
          req.auth!,
          String(req.params.expenseId),
          parsed.data.decision,
          getClientIp(req),
        );
        void notifyWorkspaceMembers({
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorName: req.auth!.fullName,
          category: 'finance',
          titleFa:
            parsed.data.decision === 'approved'
              ? 'هزینه مالی تأیید شد'
              : 'هزینه مالی رد شد',
          titleEn:
            parsed.data.decision === 'approved'
              ? 'Expense approved'
              : 'Expense rejected',
          bodyFa: `${req.auth!.fullName} وضعیت درخواست هزینه را به «${parsed.data.decision === 'approved' ? 'تأیید شده' : 'رد شده'}» تغییر داد.`,
          bodyEn: `${req.auth!.fullName} marked an expense as ${parsed.data.decision}.`,
          linkSection: 'finance',
        }).catch(() => undefined);
        res.json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update expense.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/finance/expenses/:expenseId',
    requireAuth,
    requirePermission('finance:pay'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteExpenseRecord(
          req.auth!,
          String(req.params.expenseId),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to delete expense.';
        res.status(400).json({ error: msg });
      }
    },
  );

  // --- Finance 2.3 Completion: Credit Notes & Refunds, Recurring Invoices ---
  app.post(
    '/api/workspace/invoices/:invoiceId/credit-notes',
    requireAuth,
    requirePermission('finance:pay'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = issueCreditNoteSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid credit note payload.' });
        return;
      }
      try {
        const result = await issueCreditNoteTransactional(
          req.auth!,
          String(req.params.invoiceId),
          parsed.data,
          getClientIp(req),
        );
        void notifyWorkspaceMembers({
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorName: req.auth!.fullName,
          category: 'finance',
          titleFa: 'اعلامیه بستانکار / بازپرداخت ثبت شد',
          titleEn: 'Credit note issued',
          bodyFa: `${req.auth!.fullName} اعلامیه بستانکار و سند برگشتی فاکتور را در دفتر کل ثبت کرد.`,
          bodyEn: `${req.auth!.fullName} issued a credit note with a reversing ledger entry.`,
          linkSection: 'finance',
        }).catch(() => undefined);
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to issue credit note.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/finance/recurring',
    requireAuth,
    requirePermission('sales:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createRecurringInvoiceSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid recurring invoice fields.' });
        return;
      }
      try {
        const state = await createRecurringInvoiceRecord(
          req.auth!,
          {
            ...parsed.data,
            frequency: parsed.data.frequency as RecurringFrequency,
          },
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to create recurring invoice schedule.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/finance/recurring/:scheduleId',
    requireAuth,
    requirePermission('sales:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = updateRecurringStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid recurring status.' });
        return;
      }
      try {
        const state = await updateRecurringInvoiceStatusRecord(
          req.auth!,
          String(req.params.scheduleId),
          parsed.data.status,
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to update recurring schedule.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/finance/recurring/:scheduleId',
    requireAuth,
    requirePermission('sales:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteRecurringInvoiceRecord(
          req.auth!,
          String(req.params.scheduleId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to delete recurring schedule.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/finance/recurring/run-due',
    requireAuth,
    requirePermission('sales:confirm'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await runDueRecurringInvoicesTransactional(
          req.auth!,
          getClientIp(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to run due recurring invoices.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/finance/recurring/:scheduleId/run',
    requireAuth,
    requirePermission('sales:confirm'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await runRecurringInvoiceNowTransactional(
          req.auth!,
          String(req.params.scheduleId),
          getClientIp(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to generate recurring invoice.';
        res.status(400).json({ error: msg });
      }
    },
  );

  // --- Phase 3.1: Vendor Bills & Accounts Payable ---
  app.post(
    '/api/workspace/finance/vendor-bills',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      if (
        !hasPermission(req.auth!.role, 'finance:pay') &&
        !hasPermission(req.auth!.role, 'inventory:write')
      ) {
        res.status(403).json({
          error: 'Insufficient permissions: requires finance:pay or inventory:write.',
        });
        return;
      }
      const parsed = createVendorBillSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid vendor bill payload.' });
        return;
      }
      try {
        const result = await createVendorBillRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        void notifyWorkspaceMembers({
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorName: req.auth!.fullName,
          category: 'finance',
          titleFa: 'فاکتور خرید تأمین‌کننده ثبت شد',
          titleEn: 'Vendor bill recorded',
          bodyFa: `${req.auth!.fullName} یک فاکتور خرید و سند بدهی حساب‌های پرداختنی ثبت کرد.`,
          bodyEn: `${req.auth!.fullName} recorded a vendor bill with an AP ledger posting.`,
          linkSection: 'finance',
        }).catch(() => undefined);
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create vendor bill.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/finance/vendor-bills/:billId/payments',
    requireAuth,
    requirePermission('finance:pay'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = recordVendorBillPaymentSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid vendor bill payment payload.' });
        return;
      }
      try {
        const result = await recordVendorBillPaymentTransactional(
          req.auth!,
          String(req.params.billId),
          {
            ...parsed.data,
            method: parsed.data.method as PaymentMethod,
          },
          getClientIp(req),
        );
        void notifyWorkspaceMembers({
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorName: req.auth!.fullName,
          category: 'finance',
          titleFa: 'پرداخت بابت فاکتور خرید ثبت شد',
          titleEn: 'Vendor bill payment recorded',
          bodyFa: `${req.auth!.fullName} پرداخت حساب‌های پرداختنی را در دفتر کل ثبت کرد.`,
          bodyEn: `${req.auth!.fullName} recorded a vendor bill AP payment.`,
          linkSection: 'finance',
        }).catch(() => undefined);
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to record vendor bill payment.';
        res.status(400).json({ error: msg });
      }
    },
  );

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
          actionType: z.enum(['create_notification', 'create_task', 'webhook']),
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

  // --- HR: Employees, Departments, Custom Roles, Compensation Plans, Leaves & Salary Advances ---
  const commissionTierSchema = z.object({
    id: z.string().trim().min(1).max(60).optional(),
    minSalesUsd: z.number().min(0),
    maxSalesUsd: z.number().min(0).nullable().optional(),
    ratePercent: z.number().min(0).max(100),
  });

  app.post(
    '/api/workspace/hr/employees',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          nameFa: z.string().trim().min(2).max(140),
          nameEn: z.string().trim().min(2).max(140),
          employeeCode: z.string().trim().max(40).optional(),
          roleFa: z.string().trim().min(2).max(120),
          roleEn: z.string().trim().min(2).max(120),
          departmentFa: z.string().trim().max(120).optional(),
          departmentEn: z.string().trim().max(120).optional(),
          departmentId: z.string().trim().max(80).nullable().optional(),
          email: z.string().trim().email().max(180),
          phone: z.string().trim().max(40).optional(),
          status: z.enum(['active', 'on_leave', 'inactive']).optional(),
          customRoleId: z.string().trim().max(80).nullable().optional(),
          customPermissions: z.array(z.string().trim().max(80)).optional(),
          compensationPlanId: z.string().trim().max(80).nullable().optional(),
          compensationType: z
            .enum(['fixed', 'fixed_plus_commission', 'commission_only'])
            .optional(),
          commissionTierMode: z
            .enum(['marginal', 'non_marginal', 'flat'])
            .optional(),
          baseSalaryUsd: z.number().min(0).optional(),
          flatCommissionPercent: z.number().min(0).max(100).optional(),
          commissionTiers: z.array(commissionTierSchema).optional(),
          monthlySalesVolumeUsd: z.number().min(0).optional(),
          annualLeaveQuotaDays: z.number().min(0).max(365).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid employee details.' });
        return;
      }
      try {
        const state = await createEmployeeRecord(
          req.auth!,
          {
            ...parsed.data,
            departmentId: parsed.data.departmentId ?? undefined,
            customRoleId: parsed.data.customRoleId ?? undefined,
            compensationPlanId: parsed.data.compensationPlanId ?? undefined,
            customPermissions: parsed.data.customPermissions as PermissionKey[] | undefined,
            compensationType: parsed.data.compensationType as CompensationModelType | undefined,
            commissionTierMode: parsed.data.commissionTierMode as CommissionTierMode | undefined,
            commissionTiers: parsed.data.commissionTiers?.map((t, i) => ({
              id: t.id || `tier-${i + 1}`,
              minSalesUsd: t.minSalesUsd,
              maxSalesUsd: t.maxSalesUsd ?? null,
              ratePercent: t.ratePercent,
            })) as CommissionTier[] | undefined,
          },
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to add employee.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/hr/employees/:employeeId',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          nameFa: z.string().trim().min(2).max(140).optional(),
          nameEn: z.string().trim().min(2).max(140).optional(),
          employeeCode: z.string().trim().max(40).optional(),
          roleFa: z.string().trim().min(2).max(120).optional(),
          roleEn: z.string().trim().min(2).max(120).optional(),
          departmentFa: z.string().trim().max(120).optional(),
          departmentEn: z.string().trim().max(120).optional(),
          departmentId: z.string().trim().max(80).nullable().optional(),
          email: z.string().trim().email().max(180).optional(),
          phone: z.string().trim().max(40).optional(),
          status: z.enum(['active', 'on_leave', 'inactive']).optional(),
          customRoleId: z.string().trim().max(80).nullable().optional(),
          customPermissions: z.array(z.string().trim().max(80)).optional(),
          compensationPlanId: z.string().trim().max(80).nullable().optional(),
          compensationType: z
            .enum(['fixed', 'fixed_plus_commission', 'commission_only'])
            .optional(),
          commissionTierMode: z
            .enum(['marginal', 'non_marginal', 'flat'])
            .optional(),
          baseSalaryUsd: z.number().min(0).optional(),
          flatCommissionPercent: z.number().min(0).max(100).optional(),
          commissionTiers: z.array(commissionTierSchema).optional(),
          monthlySalesVolumeUsd: z.number().min(0).optional(),
          annualLeaveQuotaDays: z.number().min(0).max(365).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid employee update payload.' });
        return;
      }
      try {
        const state = await updateEmployeeRecord(
          req.auth!,
          String(req.params.employeeId),
          {
            ...parsed.data,
            customPermissions: parsed.data.customPermissions as PermissionKey[] | undefined,
            compensationType: parsed.data.compensationType as CompensationModelType | undefined,
            commissionTierMode: parsed.data.commissionTierMode as CommissionTierMode | undefined,
            commissionTiers: parsed.data.commissionTiers?.map((t, i) => ({
              id: t.id || `tier-${i + 1}`,
              minSalesUsd: t.minSalesUsd,
              maxSalesUsd: t.maxSalesUsd ?? null,
              ratePercent: t.ratePercent,
            })) as CommissionTier[] | undefined,
          },
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to update employee.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/hr/employees/:employeeId',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteEmployeeRecord(
          req.auth!,
          String(req.params.employeeId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to remove employee.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/hr/departments',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          code: z.string().trim().min(1).max(32),
          nameFa: z.string().trim().min(2).max(140),
          nameEn: z.string().trim().min(2).max(140),
          managerEmployeeId: z.string().trim().max(80).nullable().optional(),
          descriptionFa: z.string().trim().max(400).optional(),
          descriptionEn: z.string().trim().max(400).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid department payload.' });
        return;
      }
      try {
        const state = await createDepartmentRecord(
          req.auth!,
          {
            code: parsed.data.code,
            nameFa: parsed.data.nameFa,
            nameEn: parsed.data.nameEn,
            managerEmployeeId: parsed.data.managerEmployeeId ?? undefined,
            description:
              parsed.data.descriptionFa || parsed.data.descriptionEn || undefined,
          },
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to create department.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/hr/departments/:departmentId',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          code: z.string().trim().min(1).max(32).optional(),
          nameFa: z.string().trim().min(2).max(140).optional(),
          nameEn: z.string().trim().min(2).max(140).optional(),
          managerEmployeeId: z.string().trim().max(80).nullable().optional(),
          descriptionFa: z.string().trim().max(400).optional(),
          descriptionEn: z.string().trim().max(400).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid department update payload.' });
        return;
      }
      try {
        const state = await updateDepartmentRecord(
          req.auth!,
          String(req.params.departmentId),
          {
            code: parsed.data.code,
            nameFa: parsed.data.nameFa,
            nameEn: parsed.data.nameEn,
            managerEmployeeId: parsed.data.managerEmployeeId,
            description:
              parsed.data.descriptionFa ?? parsed.data.descriptionEn,
          },
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to update department.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/hr/departments/:departmentId',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteDepartmentRecord(
          req.auth!,
          String(req.params.departmentId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete department.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/hr/custom-roles',
    requireAuth,
    requireAnyPermission('members:manage', 'settings:manage', 'hr:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          nameFa: z.string().trim().min(2).max(140),
          nameEn: z.string().trim().min(2).max(140),
          descriptionFa: z.string().trim().max(400).optional(),
          descriptionEn: z.string().trim().max(400).optional(),
          permissions: z.array(z.string().trim().max(80)).min(1),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid custom role payload.' });
        return;
      }
      try {
        const state = await createCustomRoleRecord(
          req.auth!,
          {
            nameFa: parsed.data.nameFa,
            nameEn: parsed.data.nameEn,
            description:
              parsed.data.descriptionFa || parsed.data.descriptionEn || undefined,
            permissions: parsed.data.permissions as PermissionKey[],
          },
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to create custom role.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/hr/custom-roles/:roleId',
    requireAuth,
    requireAnyPermission('members:manage', 'settings:manage', 'hr:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          nameFa: z.string().trim().min(2).max(140).optional(),
          nameEn: z.string().trim().min(2).max(140).optional(),
          descriptionFa: z.string().trim().max(400).optional(),
          descriptionEn: z.string().trim().max(400).optional(),
          permissions: z.array(z.string().trim().max(80)).min(1).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid custom role update payload.' });
        return;
      }
      try {
        const state = await updateCustomRoleRecord(
          req.auth!,
          String(req.params.roleId),
          {
            nameFa: parsed.data.nameFa,
            nameEn: parsed.data.nameEn,
            description:
              parsed.data.descriptionFa ?? parsed.data.descriptionEn,
            permissions: parsed.data.permissions as PermissionKey[] | undefined,
          },
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to update custom role.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/hr/custom-roles/:roleId',
    requireAuth,
    requireAnyPermission('members:manage', 'settings:manage', 'hr:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteCustomRoleRecord(
          req.auth!,
          String(req.params.roleId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete custom role.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/hr/compensation-plans',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          nameFa: z.string().trim().min(2).max(160),
          nameEn: z.string().trim().min(2).max(160),
          compensationType: z.enum(['fixed', 'fixed_plus_commission', 'commission_only']),
          commissionTierMode: z.enum(['marginal', 'non_marginal', 'flat']),
          baseSalaryUsd: z.number().min(0),
          flatCommissionPercent: z.number().min(0).max(100).optional(),
          tiers: z.array(commissionTierSchema).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid compensation plan payload.' });
        return;
      }
      try {
        const state = await createCompensationPlanRecord(
          req.auth!,
          {
            nameFa: parsed.data.nameFa,
            nameEn: parsed.data.nameEn,
            modelType: parsed.data.compensationType as CompensationModelType,
            tierMode: parsed.data.commissionTierMode as CommissionTierMode,
            defaultBaseSalaryUsd: parsed.data.baseSalaryUsd,
            flatCommissionPercent: parsed.data.flatCommissionPercent,
            tiers: parsed.data.tiers?.map((t, i) => ({
              id: t.id || `tier-${i + 1}`,
              minSalesUsd: t.minSalesUsd,
              maxSalesUsd: t.maxSalesUsd ?? null,
              ratePercent: t.ratePercent,
            })),
          },
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to create compensation plan.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/hr/compensation-plans/:planId',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          nameFa: z.string().trim().min(2).max(160).optional(),
          nameEn: z.string().trim().min(2).max(160).optional(),
          compensationType: z
            .enum(['fixed', 'fixed_plus_commission', 'commission_only'])
            .optional(),
          commissionTierMode: z.enum(['marginal', 'non_marginal', 'flat']).optional(),
          baseSalaryUsd: z.number().min(0).optional(),
          flatCommissionPercent: z.number().min(0).max(100).optional(),
          tiers: z.array(commissionTierSchema).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid compensation plan update payload.' });
        return;
      }
      try {
        const state = await updateCompensationPlanRecord(
          req.auth!,
          String(req.params.planId),
          {
            nameFa: parsed.data.nameFa,
            nameEn: parsed.data.nameEn,
            modelType: parsed.data.compensationType as CompensationModelType | undefined,
            tierMode: parsed.data.commissionTierMode as CommissionTierMode | undefined,
            defaultBaseSalaryUsd: parsed.data.baseSalaryUsd,
            flatCommissionPercent: parsed.data.flatCommissionPercent,
            tiers: parsed.data.tiers?.map((t, i) => ({
              id: t.id || `tier-${i + 1}`,
              minSalesUsd: t.minSalesUsd,
              maxSalesUsd: t.maxSalesUsd ?? null,
              ratePercent: t.ratePercent,
            })),
          },
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to update compensation plan.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/hr/compensation-plans/:planId',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteCompensationPlanRecord(
          req.auth!,
          String(req.params.planId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete compensation plan.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/hr/leaves',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          employeeId: z.string().trim().min(1).max(80),
          leaveType: z.enum(['annual', 'sick', 'remote', 'unpaid']).default('annual'),
          durationUnit: z.enum(['daily', 'hourly']).optional(),
          startDate: z.string().trim().min(4).max(40),
          endDate: z.string().trim().max(40).optional(),
          startTime: z.string().trim().max(10).optional(),
          endTime: z.string().trim().max(10).optional(),
          hoursCount: z.number().min(0.5).max(24).optional(),
          reason: z.string().trim().min(2).max(500),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid leave request payload.' });
        return;
      }
      try {
        const state = await createLeaveRequestRecord(
          req.auth!,
          {
            ...parsed.data,
            leaveType: parsed.data.leaveType as LeaveType,
            durationUnit: parsed.data.durationUnit as LeaveDurationUnit | undefined,
          },
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to create leave request.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/hr/leaves/:leaveId/review',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({ status: z.enum(['approved', 'rejected']) })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid leave review decision.' });
        return;
      }
      try {
        const state = await reviewLeaveRequestRecord(
          req.auth!,
          String(req.params.leaveId),
          parsed.data.status as Extract<LeaveStatus, 'approved' | 'rejected'>,
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to review leave request.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/hr/advances',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          employeeId: z.string().trim().min(1).max(80),
          amountUsd: z.number().positive(),
          reason: z.string().trim().min(2).max(500),
          repaymentMonth: z.string().trim().min(2).max(32),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid salary advance payload.' });
        return;
      }
      try {
        const state = await createSalaryAdvanceRecord(req.auth!, parsed.data, getClientIp(req));
        res.status(201).json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to submit salary advance.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/hr/advances/:advanceId/review',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({ status: z.enum(['approved', 'rejected']) })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid advance review payload.' });
        return;
      }
      try {
        const state = await reviewSalaryAdvanceRecord(
          req.auth!,
          String(req.params.advanceId),
          parsed.data.status,
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to review salary advance.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/hr/advances/:advanceId/pay',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await paySalaryAdvanceTransactional(
          req.auth!,
          String(req.params.advanceId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to disburse salary advance.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/hr/payslips',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          employeeId: z.string().trim().max(80).optional(),
          batchAllActive: z.boolean().optional(),
          periodLabel: z.string().trim().min(2).max(64),
          baseSalaryUsd: z.number().min(0).optional(),
          salesVolumeUsd: z.number().min(0).optional(),
          commissionUsd: z.number().min(0).optional(),
          bonusUsd: z.number().min(0).optional(),
          advanceDeductionUsd: z.number().min(0).optional(),
          otherDeductionUsd: z.number().min(0).optional(),
          notes: z.string().trim().max(500).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid payslip issuance payload.' });
        return;
      }
      try {
        const state = await createPayslipRecord(req.auth!, parsed.data, getClientIp(req));
        res.status(201).json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to issue payslip.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/hr/payslips/:payslipId/pay',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await payPayslipTransactional(
          req.auth!,
          String(req.params.payslipId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to settle payslip.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/hr/payslips/:payslipId',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deletePayslipRecord(
          req.auth!,
          String(req.params.payslipId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete payslip.';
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
  const csvExportResourceSchema = z.enum([
    'parties',
    'catalog',
    'orders',
    'invoices',
    'vendor_bills',
    'expenses',
    'ledger',
  ]);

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
      if (!hasPermission(req.auth!.role, requiredPerm)) {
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

  // --- Milestone 2.4: Document & File Management ---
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

  // --- Milestone 2.4: Central Notification Center ---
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

  // --- Milestone 3.6: Online Storefront, Modular Page Builder & Customer Portal ---
  const storeThemeIdSchema = z.enum([
    'minimal_apple',
    'modern_retail',
    'b2b_catalog',
    'luxury_atelier',
    'organic_artisan',
  ]);
  const storeButtonStyleSchema = z.enum(['pill', 'rounded', 'sharp']);
  const storeConfigPatchSchema = z.object({
    slug: z.string().trim().min(2).max(60).optional(),
    customDomain: z.string().trim().max(180).nullable().optional(),
    enabled: z.boolean().optional(),
    themeId: storeThemeIdSchema.optional(),
    brandNameFa: z.string().trim().min(1).max(160).optional(),
    brandNameEn: z.string().trim().min(1).max(160).optional(),
    taglineFa: z.string().trim().max(240).optional(),
    taglineEn: z.string().trim().max(240).optional(),
    logoUrl: z.string().trim().max(600).nullable().optional(),
    accentColor: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    buttonStyle: storeButtonStyleSchema.optional(),
    announcementFa: z.string().trim().max(240).optional(),
    announcementEn: z.string().trim().max(240).optional(),
    contactPhone: z.string().trim().max(60).nullable().optional(),
    contactEmail: z.string().trim().max(160).nullable().optional(),
    contactAddressFa: z.string().trim().max(320).optional(),
    contactAddressEn: z.string().trim().max(320).optional(),
    seoTitleFa: z.string().trim().max(160).optional(),
    seoTitleEn: z.string().trim().max(160).optional(),
    seoDescriptionFa: z.string().trim().max(320).optional(),
    seoDescriptionEn: z.string().trim().max(320).optional(),
    seoOgImageUrl: z.string().trim().max(600).nullable().optional(),
    robotsDisallow: z.boolean().optional(),
    enableCod: z.boolean().optional(),
    enableOnlineQuoteAccept: z.boolean().optional(),
  });

  const storeSectionBlockSchema = z.object({
    id: z.string().trim().min(1).max(80),
    type: z.enum([
      'hero',
      'categories',
      'featured_products',
      'promo_strip',
      'trust_badges',
      'testimonials',
      'faq',
      'rich_text',
      'lead_form',
      'blog_posts',
    ]),
    visible: z.boolean(),
    settings: z.record(z.string(), z.unknown()).default({}),
  });

  app.get(
    '/api/workspace/website/overview',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const overview = await getWebsiteStudioOverview(req.auth!);
        res.json(overview);
      } catch (err) {
        console.error('Website overview error:', err);
        res.status(500).json({ error: 'Failed to load website studio overview.' });
      }
    },
  );

  app.patch(
    '/api/workspace/website/config',
    requireAuth,
    requireAnyPermission('settings:manage', 'sales:write', 'inventory:write', 'crm:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = storeConfigPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid storefront settings payload.' });
        return;
      }
      try {
        const overview = await updateStoreConfigRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update storefront settings.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/website/domain/verify',
    requireAuth,
    requireAnyPermission('settings:manage', 'sales:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await verifyStoreCustomDomain(req.auth!, getClientIp(req));
        res.json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to verify custom domain DNS.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.put(
    '/api/workspace/website/shipping',
    requireAuth,
    requireAnyPermission('settings:manage', 'sales:write', 'inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          methods: z
            .array(
              z.object({
                id: z.string().trim().max(48).optional(),
                nameFa: z.string().trim().min(1).max(120),
                nameEn: z.string().trim().min(1).max(120),
                descriptionFa: z.string().trim().max(240).optional(),
                descriptionEn: z.string().trim().max(240).optional(),
                feeUsd: z.number().min(0).max(1_000_000),
                freeOverUsd: z.number().min(0).max(10_000_000).nullable().optional(),
                estimatedDays: z.string().trim().max(32).optional(),
                enabled: z.boolean(),
              }),
            )
            .min(1)
            .max(12),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid shipping methods payload.' });
        return;
      }
      try {
        const overview = await updateStoreShippingMethodsRecord(
          req.auth!,
          parsed.data.methods,
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to save shipping methods.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.put(
    '/api/workspace/website/payment-gateways/:provider',
    requireAuth,
    requirePermission('settings:manage'),
    async (req: AuthenticatedRequest, res) => {
      const providerParsed = z
        .enum(['zarinpal', 'zibal', 'stripe'])
        .safeParse(req.params.provider);
      const bodyParsed = z
        .object({
          enabled: z.boolean().optional(),
          sandbox: z.boolean().optional(),
          labelFa: z.string().trim().min(1).max(120).optional(),
          labelEn: z.string().trim().min(1).max(120).optional(),
          merchantId: z.string().trim().max(200).nullable().optional(),
          secretKey: z.string().trim().max(300).nullable().optional(),
        })
        .safeParse(req.body);

      if (!providerParsed.success || !bodyParsed.success) {
        res.status(400).json({ error: 'Invalid payment gateway configuration.' });
        return;
      }
      try {
        const overview = await upsertStorePaymentGatewayRecord(
          req.auth!,
          providerParsed.data,
          bodyParsed.data,
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to save payment gateway settings.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/website/theme',
    requireAuth,
    requireAnyPermission('settings:manage', 'sales:write', 'inventory:write', 'crm:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z.object({ themeId: storeThemeIdSchema }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid theme selection.' });
        return;
      }
      try {
        const overview = await applyStoreThemeRecord(
          req.auth!,
          parsed.data.themeId,
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to apply storefront theme.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/website/pages',
    requireAuth,
    requireAnyPermission('settings:manage', 'sales:write', 'inventory:write', 'crm:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          titleFa: z.string().trim().min(1).max(160),
          titleEn: z.string().trim().min(1).max(160),
          slug: z.string().trim().min(2).max(60),
          preset: z.enum(['about', 'contact', 'landing', 'terms']).optional(),
          showInNav: z.boolean().optional(),
          published: z.boolean().optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid store page details.' });
        return;
      }
      try {
        const result = await createStorePageRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create store page.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.put(
    '/api/workspace/website/pages/:pageId',
    requireAuth,
    requireAnyPermission('settings:manage', 'sales:write', 'inventory:write', 'crm:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          titleFa: z.string().trim().min(1).max(160).optional(),
          titleEn: z.string().trim().min(1).max(160).optional(),
          slug: z.string().trim().min(2).max(60).optional(),
          published: z.boolean().optional(),
          showInNav: z.boolean().optional(),
          seoTitleFa: z.string().trim().max(160).optional(),
          seoTitleEn: z.string().trim().max(160).optional(),
          seoDescriptionFa: z.string().trim().max(320).optional(),
          seoDescriptionEn: z.string().trim().max(320).optional(),
          sections: z.array(storeSectionBlockSchema).max(24),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid store page sections payload.' });
        return;
      }
      try {
        const overview = await saveStorePageSections(
          req.auth!,
          String(req.params.pageId),
          parsed.data,
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to save store page layout.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/website/pages/:pageId',
    requireAuth,
    requireAnyPermission('settings:manage', 'sales:write', 'inventory:write', 'crm:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const overview = await deleteStorePageRecord(
          req.auth!,
          String(req.params.pageId),
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to delete store page.';
        res.status(400).json({ error: msg });
      }
    },
  );

  // --- Phase 3.6.3: Store Blog Articles & Product Reviews Moderation ---
  const blogPostInputSchema = z.object({
    titleFa: z.string().trim().min(1).max(180),
    titleEn: z.string().trim().min(1).max(180),
    slug: z.string().trim().min(2).max(80),
    excerptFa: z.string().trim().max(400).optional(),
    excerptEn: z.string().trim().max(400).optional(),
    bodyFa: z.string().trim().max(25_000).optional(),
    bodyEn: z.string().trim().max(25_000).optional(),
    coverImageUrl: z.string().trim().max(600).nullable().optional(),
    categoryFa: z.string().trim().max(80).optional(),
    categoryEn: z.string().trim().max(80).optional(),
    authorName: z.string().trim().max(120).optional(),
    published: z.boolean().optional(),
    seoTitleFa: z.string().trim().max(160).optional(),
    seoTitleEn: z.string().trim().max(160).optional(),
    seoDescriptionFa: z.string().trim().max(320).optional(),
    seoDescriptionEn: z.string().trim().max(320).optional(),
  });

  app.post(
    '/api/workspace/website/blog',
    requireAuth,
    requireAnyPermission('settings:manage', 'sales:write', 'crm:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = blogPostInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid blog article payload.' });
        return;
      }
      try {
        const overview = await createStoreBlogPostRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json(overview);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to create article.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.put(
    '/api/workspace/website/blog/:postId',
    requireAuth,
    requireAnyPermission('settings:manage', 'sales:write', 'crm:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = blogPostInputSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid blog article update payload.' });
        return;
      }
      try {
        const overview = await updateStoreBlogPostRecord(
          req.auth!,
          String(req.params.postId),
          parsed.data,
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to update article.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/website/blog/:postId',
    requireAuth,
    requireAnyPermission('settings:manage', 'sales:write', 'crm:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const overview = await deleteStoreBlogPostRecord(
          req.auth!,
          String(req.params.postId),
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete article.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/website/reviews/:reviewId',
    requireAuth,
    requireAnyPermission('settings:manage', 'sales:write', 'crm:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          status: z.enum(['pending', 'approved', 'rejected']).optional(),
          replyText: z.string().trim().max(1000).nullable().optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid review moderation payload.' });
        return;
      }
      try {
        const overview = await moderateStoreProductReviewRecord(
          req.auth!,
          String(req.params.reviewId),
          parsed.data,
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to update review.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/website/reviews/:reviewId',
    requireAuth,
    requireAnyPermission('settings:manage', 'sales:write', 'crm:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const overview = await deleteStoreProductReviewRecord(
          req.auth!,
          String(req.params.reviewId),
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete review.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/website/catalog/:itemId',
    requireAuth,
    requireAnyPermission('inventory:write', 'sales:write', 'settings:manage'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          isPublished: z.boolean().optional(),
          isFeatured: z.boolean().optional(),
          compareAtPriceUsd: z.number().min(0).max(10_000_000).nullable().optional(),
          storeDescriptionFa: z.string().trim().max(2000).nullable().optional(),
          storeDescriptionEn: z.string().trim().max(2000).nullable().optional(),
          storeSlug: z.string().trim().max(80).nullable().optional(),
          seoTitleFa: z.string().trim().max(160).nullable().optional(),
          seoTitleEn: z.string().trim().max(160).nullable().optional(),
          seoDescriptionFa: z.string().trim().max(320).nullable().optional(),
          seoDescriptionEn: z.string().trim().max(320).nullable().optional(),
          imageUrl: z.string().trim().max(600).nullable().optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid catalog storefront update payload.' });
        return;
      }
      try {
        const overview = await updateCatalogStorefrontItem(
          req.auth!,
          String(req.params.itemId),
          parsed.data,
          getClientIp(req),
        );
        const state = await getWorkspaceState(req.auth!.workspaceId);
        res.json({ overview, state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update storefront product.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/website/portal-tokens',
    requireAuth,
    requireAnyPermission('crm:write', 'sales:write', 'settings:manage'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          partyId: z.string().trim().min(1).max(80),
          label: z.string().trim().max(160).optional(),
          expiryDays: z.number().int().min(1).max(365).nullable().optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid customer portal link request.' });
        return;
      }
      try {
        const result = await issueCustomerPortalTokenRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create customer portal link.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/website/portal-tokens/:tokenId/revoke',
    requireAuth,
    requireAnyPermission('crm:write', 'sales:write', 'settings:manage'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const overview = await revokeCustomerPortalTokenRecord(
          req.auth!,
          String(req.params.tokenId),
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to revoke customer portal link.';
        res.status(400).json({ error: msg });
      }
    },
  );

  // --- Milestone 4.3: Scoped API Keys & Streamable HTTP MCP Server ---
  const createApiKeySchema = z.object({
    name: z.string().trim().min(2).max(120),
    scopes: z.array(z.string().trim().min(1).max(60)).min(1).max(30),
    expiresInDays: z.number().int().min(1).max(730).nullable().optional(),
    rateLimitPerMin: z.number().int().min(1).max(300).default(60),
    allowSensitiveActions: z.boolean().default(false),
  });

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

  const jsonRpcSingleSchema = z.object({
    jsonrpc: z.literal('2.0'),
    id: z.union([z.string(), z.number(), z.null()]).optional(),
    method: z.string().min(1).max(120),
    params: z.record(z.string(), z.unknown()).optional(),
  });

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
        );
        res.status(201).json(result);
      } catch (err) {
        console.error('Provision organization error:', err);
        res.status(500).json({ error: 'Failed to provision organization.' });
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

  // --- Frontend Serving (Vite Middleware in Dev / Static Dist in Prod) + Dynamic Storefront SEO Injection ---
  const tryInjectStorefrontSeo = async (
    req: express.Request,
    rawHtml: string,
  ): Promise<string> => {
    try {
      const explicitSlug =
        typeof req.query.store === 'string' ? req.query.store : undefined;
      const pageSlug =
        typeof req.query.page === 'string' ? req.query.page : undefined;
      const postSlug =
        typeof req.query.post === 'string' ? req.query.post : undefined;
      const productSlug =
        typeof req.query.product === 'string' ? req.query.product : undefined;
      const rawHost =
        (typeof req.headers['x-forwarded-host'] === 'string'
          ? req.headers['x-forwarded-host'].split(',')[0]
          : undefined) || req.headers.host;

      const seoPayload = await buildStorefrontSeoPayload({
        explicitSlug,
        pageSlug,
        postSlug,
        productSlug,
        rawHost,
        protocol: req.protocol,
        forwardedProto:
          typeof req.headers['x-forwarded-proto'] === 'string'
            ? req.headers['x-forwarded-proto']
            : undefined,
      });
      if (!seoPayload) return rawHtml;
      return injectSeoIntoHtml(rawHtml, seoPayload);
    } catch {
      return rawHtml;
    }
  };

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.get('/', async (req, res, next) => {
      if (!req.query.store && !process.env.STOREFRONT_BASE_DOMAIN) {
        next();
        return;
      }
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        let html = fs.readFileSync(indexPath, 'utf-8');
        html = await vite.transformIndexHtml(req.originalUrl, html);
        html = await tryInjectStorefrontSeo(req, html);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(html);
      } catch (e) {
        next(e);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', async (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        try {
          const baseHtml = fs.readFileSync(indexFile, 'utf-8');
          const html = await tryInjectStorefrontSeo(req, baseHtml);
          res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).send(html);
        } catch {
          res.sendFile(indexFile);
        }
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  if (IS_PROD) {
    const secretLen = process.env.SESSION_SECRET?.trim().length ?? 0;
    if (secretLen < 24) {
      console.warn(
        '[security] SESSION_SECRET is missing or shorter than 24 characters. Set a strong random secret in Coolify environment variables so sessions persist across container restarts.',
      );
    }
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Brandyar server running on http://0.0.0.0:${PORT}`);
    // Non-blocking schema warmup so first request is fast while tolerating DB startup delay.
    if (process.env.DATABASE_URL) {
      void ensureDatabaseSchema().catch((err) => {
        console.warn(
          '[db] Initial schema warmup deferred (will retry on first API request):',
          err instanceof Error ? err.message : String(err),
        );
      });
    }
  });

  const shutdown = (signal: string) => {
    console.log(`[server] Received ${signal}, shutting down gracefully...`);
    server.close(() => {
      void getPool()
        .end()
        .catch(() => undefined)
        .finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(0), 8000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start Brandyar server:', err);
  process.exit(1);
});
