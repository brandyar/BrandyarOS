export type Locale = string;
export type TextDirection = 'rtl' | 'ltr';
export type CalendarSystem = 'jalali' | 'gregorian';
export type CurrencyCode =
  | 'IRT'
  | 'USD'
  | 'EUR'
  | 'GBP'
  | 'AED'
  | 'SAR'
  | 'TRY'
  | 'CAD'
  | 'AUD';
export type CountryPackId = 'pack-ir-essentials' | 'pack-global-standard';

export interface PlatformLanguage {
  code: string;
  nameNative: string;
  nameEn: string;
  direction: TextDirection;
  defaultCalendar: CalendarSystem;
  enabled: boolean;
  isSystem: boolean;
  translations: Record<string, string>;
  updatedAt?: string;
}

export type ModuleId =
  | 'crm'
  | 'sales'
  | 'inventory'
  | 'projects'
  | 'finance'
  | 'automation'
  | 'hr'
  | 'marketing'
  | 'website';

export type NavSection =
  | 'ai'
  | 'overview'
  | 'tasks'
  | ModuleId
  | 'contracts'
  | 'files'
  | 'modules'
  | 'settings'
  | 'platform';

export type WorkspaceRole = 'owner' | 'admin' | 'manager' | 'member' | 'viewer';
export type DataVisibilityScope = 'all' | 'department' | 'own';

export interface TeamOwnerSummary {
  userId: string;
  fullName: string;
  email: string;
  role: WorkspaceRole;
  dataScope: DataVisibilityScope;
  departmentId?: string;
  departmentName?: BilingualText;
}

export type PermissionKey =
  | 'crm:read'
  | 'crm:write'
  | 'sales:read'
  | 'sales:write'
  | 'sales:confirm'
  | 'inventory:read'
  | 'inventory:write'
  | 'projects:read'
  | 'projects:write'
  | 'finance:read'
  | 'finance:pay'
  | 'contracts:read'
  | 'contracts:write'
  | 'files:read'
  | 'files:write'
  | 'automation:read'
  | 'automation:write'
  | 'hr:read'
  | 'hr:write'
  | 'modules:manage'
  | 'members:read'
  | 'members:manage'
  | 'settings:manage'
  | 'audit:read'
  | 'workspaces:create';

export type PartyRole = 'lead' | 'customer' | 'vendor' | 'partner';
export type PartySource = 'direct' | 'inbound' | 'referral' | 'campaign' | 'partner';
export type DealStage =
  | 'qualification'
  | 'discovery'
  | 'proposal'
  | 'negotiation'
  | 'won'
  | 'lost';
export type PartyNoteKind = 'note' | 'call' | 'meeting' | 'email' | 'followup';
export type CatalogItemType = 'PHYSICAL_PRODUCT' | 'SERVICE' | 'DIGITAL';
export type OrderStatus = 'draft' | 'confirmed' | 'paid' | 'cancelled' | 'returned';
export type InvoiceStatus = 'unpaid' | 'partial' | 'paid' | 'credited';
export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type WorkspaceTaskType = 'todo' | 'followup' | 'call' | 'meeting' | 'email';
export type WorkspaceTaskEntityType =
  | 'general'
  | 'party'
  | 'deal'
  | 'project'
  | 'invoice'
  | 'contract'
  | 'order';

export interface WorkspaceTask {
  id: string;
  title: string;
  description?: string;
  taskType: WorkspaceTaskType;
  status: TaskStatus;
  priority: TaskPriority;
  entityType: WorkspaceTaskEntityType;
  entityId?: string;
  entityLabel?: string;
  assigneeUserId?: string;
  assigneeName?: string;
  createdByUserId?: string;
  estimatedMinutes?: number;
  dueAt?: string;
  completedAt?: string;
  outcomeNote?: string;
  subtasks?: ProjectSubtask[];
  comments?: ProjectTaskComment[];
  createdAt: string;
  updatedAt: string;
}
export type AccountType = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';
export type QuoteStatus = 'draft' | 'sent' | 'accepted' | 'declined' | 'converted';
export type RecurringFrequency = 'weekly' | 'monthly' | 'quarterly' | 'annual';
export type RecurringScheduleStatus = 'active' | 'paused' | 'completed';
export type ExpenseStatus = 'pending' | 'approved' | 'rejected';
export type PaymentMethod = 'bank_transfer' | 'card' | 'cash' | 'check';

export interface BilingualText {
  fa: string;
  en: string;
}

export type BusinessMode = 'hybrid' | 'service' | 'commerce';
export type PrimaryActionMode =
  | 'quick_menu'
  | 'deal'
  | 'project'
  | 'contract'
  | 'quote'
  | 'order'
  | 'file';
export type DealConversionTarget = 'project' | 'contract' | 'quote' | 'order';

export interface WorkspaceUiConfig {
  businessMode: BusinessMode;
  primaryActionMode: PrimaryActionMode;
  dealConversionTargets: DealConversionTarget[];
  hiddenNavSections: NavSection[];
  sidebarOrder: NavSection[];
  labelOverrides: Record<string, string>;
}

export type FxRateSource = 'live' | 'manual' | 'default';

export interface FxRateEntry {
  currency: CurrencyCode;
  ratePerUsd: number;
  source: FxRateSource;
  updatedAt?: string;
  updatedByName?: string;
}

export interface WorkspaceConfig {
  id: string;
  slug: string;
  name: BilingualText;
  locale: Locale;
  calendar: CalendarSystem;
  currency: CurrencyCode;
  countryCode?: string;
  countryPack: CountryPackId;
  fiscalYearStart: BilingualText;
  defaultTaxRateBps?: number;
  taxLabel?: BilingualText;
  taxInclusive?: boolean;
  timezone?: string;
  invoicePrefix?: string;
  defaultPaymentTermsDays?: number;
  businessLegalName?: string;
  businessTaxId?: string;
  businessPhone?: string;
  businessEmail?: string;
  businessAddress?: string;
  invoiceFooterNote?: string;
  fxRates?: Record<CurrencyCode, number>;
  fxRateEntries?: FxRateEntry[];
  uiConfig: WorkspaceUiConfig;
}

export interface ModuleManifest {
  id: ModuleId;
  name: BilingualText;
  category: BilingualText;
  description: BilingualText;
  version: string;
  author: string;
  dependencies: ModuleId[];
  optionalDependencies: ModuleId[];
  permissions: string[];
  emits: string[];
  subscribes: string[];
  enabled: boolean;
}

export interface PartyPhoneContact {
  id: string;
  number: string;
  role: string;
  contactPerson?: string;
}

export interface Party {
  id: string;
  code: string;
  name: BilingualText;
  contactName: BilingualText;
  email: string;
  phone: string;
  phones?: PartyPhoneContact[];
  city: BilingualText;
  roles: PartyRole[];
  source: PartySource;
  leadScore: number;
  nextFollowUpAt?: string;
  preferredCurrency?: CurrencyCode;
  taxId?: string;
  taxCountryCode?: string;
  taxExemptReason?: 'none' | 'eu_reverse_charge' | 'export_zero_rated' | 'tax_exempt_org';
  ownerUserId?: string;
  ownerDisplayName?: string;
  lifetimeValueUsd: number;
  manualLifetimeValueUsd?: number;
  createdAt: string;
}

export interface Deal {
  id: string;
  code: string;
  partyId: string;
  title: BilingualText;
  stage: DealStage;
  valueUsd: number;
  probability: number;
  expectedCloseAt: string;
  ownerUserId?: string;
  ownerDisplayName?: string;
  ownerName: BilingualText;
  source: PartySource;
  linkedOrderId?: string;
  linkedProjectId?: string;
  linkedQuoteId?: string;
  linkedContractId?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PartyNote {
  id: string;
  partyId: string;
  dealId?: string;
  kind: PartyNoteKind;
  authorName: string;
  content: string;
  phoneNumber?: string;
  phoneRole?: string;
  followUpAt?: string;
  createdAt: string;
}

export interface ProductCategory {
  id: string;
  name: BilingualText;
  slug: string;
  parentId?: string;
  itemCount?: number;
  createdAt: string;
}

export interface ProductVariant {
  id: string;
  catalogItemId: string;
  sku: string;
  barcode?: string;
  name: BilingualText;
  attributes: Record<string, string>;
  priceDeltaUsd: number;
  costPriceUsd: number;
  stockOnHand: number;
  stockReserved: number;
  createdAt: string;
}

export interface Warehouse {
  id: string;
  code: string;
  name: BilingualText;
  city: BilingualText;
  address?: string;
  isDefault: boolean;
  status: 'active' | 'inactive';
  createdAt: string;
}

export interface WarehouseStock {
  id: string;
  warehouseId: string;
  catalogItemId: string;
  variantId?: string;
  quantityOnHand: number;
  quantityReserved: number;
  updatedAt: string;
}

export interface WarehouseAggregateMetric {
  warehouseId: string;
  skuCount: number;
  totalUnits: number;
  totalReserved: number;
  totalCostValueUsd: number;
}

export interface CatalogAggregateMetrics {
  totalCatalogCount: number;
  physicalItemsCount: number;
  serviceItemsCount: number;
  totalVariantsCount: number;
  availableUnits: number;
  reservedUnits: number;
  totalCostValueUsd: number;
  lowStockCount: number;
  warehouses: WarehouseAggregateMetric[];
}

export type StockMovementType =
  | 'receipt'
  | 'issue'
  | 'transfer'
  | 'adjustment'
  | 'po_receipt'
  | 'sales_reserve'
  | 'sales_release'
  | 'sales_return';

export interface StockMovement {
  id: string;
  number: string;
  movementType: StockMovementType;
  catalogItemId: string;
  itemSku?: string;
  itemName?: BilingualText;
  variantId?: string;
  variantSku?: string;
  variantName?: BilingualText;
  fromWarehouseId?: string;
  toWarehouseId?: string;
  quantity: number;
  referenceType?: string;
  referenceId?: string;
  note?: string;
  createdByName: string;
  createdAt: string;
}

export type PurchaseOrderStatus =
  | 'draft'
  | 'ordered'
  | 'partial_received'
  | 'received'
  | 'cancelled';

export interface PurchaseOrderLine {
  itemId: string;
  variantId?: string;
  description: string;
  orderedQty: number;
  receivedQty: number;
  unitCostUsd: number;
}

export interface PurchaseOrder {
  id: string;
  number: string;
  vendorId: string;
  warehouseId: string;
  status: PurchaseOrderStatus;
  lines: PurchaseOrderLine[];
  subtotalUsd: number;
  taxRate: number;
  taxUsd: number;
  totalUsd: number;
  expectedDate?: string;
  notes?: string;
  linkedBillId?: string;
  createdByName: string;
  createdAt: string;
  receivedAt?: string;
}

export type VendorBillStatus = 'unpaid' | 'partial' | 'paid';

export interface VendorBillPayment {
  id: string;
  billId: string;
  amountUsd: number;
  method: PaymentMethod;
  reference: string;
  note?: string;
  paidAt: string;
}

export interface VendorBill {
  id: string;
  number: string;
  vendorId: string;
  purchaseOrderId?: string;
  status: VendorBillStatus;
  subtotalUsd: number;
  taxRate: number;
  taxUsd: number;
  totalUsd: number;
  paidUsd: number;
  issuedAt: string;
  dueDate?: string;
  paidAt?: string;
  notes?: string;
  createdByName: string;
  payments: VendorBillPayment[];
}

export interface CatalogItem {
  id: string;
  sku: string;
  barcode?: string;
  categoryId?: string;
  name: BilingualText;
  itemType: CatalogItemType;
  unitPriceUsd: number;
  costPriceUsd?: number;
  trackInventory: boolean;
  hasVariants?: boolean;
  stockOnHand: number;
  stockReserved: number;
  reorderPoint: number;
  imageUrl?: string;
  isPublished?: boolean;
  isFeatured?: boolean;
  compareAtPriceUsd?: number;
  storeDescription?: BilingualText;
  storeSlug?: string;
  seoTitle?: BilingualText;
  seoDescription?: BilingualText;
  projectTemplateTasks?: BilingualText[];
  variants?: ProductVariant[];
  warehouseStocks?: WarehouseStock[];
}

export interface OrderLine {
  itemId?: string;
  description?: string;
  quantity: number;
  unitPriceUsd: number;
}

export interface SalesOrder {
  id: string;
  number: string;
  partyId: string;
  warehouseId?: string;
  status: OrderStatus;
  lines: OrderLine[];
  subtotalUsd: number;
  taxRate: number;
  taxUsd: number;
  totalUsd: number;
  createdAt: string;
  confirmedAt?: string;
  fulfilledAt?: string;
  linkedInvoiceId?: string;
  linkedProjectId?: string;
  ownerUserId?: string;
  ownerDisplayName?: string;
}

export interface ProjectSubtask {
  id: string;
  taskId: string;
  title: string;
  completed: boolean;
  createdAt: string;
}

export interface ProjectTaskComment {
  id: string;
  projectId?: string;
  taskId: string;
  authorUserId?: string;
  authorName: string;
  content: string;
  createdAt: string;
}

export interface ProjectTask {
  id: string;
  title: BilingualText;
  description?: string;
  taskType?: WorkspaceTaskType;
  assigneeUserId?: string;
  assignee: BilingualText;
  status: TaskStatus;
  priority: TaskPriority;
  estimatedMinutes: number;
  dueDate: string;
  outcomeNote?: string;
  subtasks: ProjectSubtask[];
  comments?: ProjectTaskComment[];
}

export interface Project {
  id: string;
  code: string;
  title: BilingualText;
  description?: string;
  partyId: string;
  linkedOrderId?: string;
  hourlyRateUsd: number;
  status: 'active' | 'completed';
  createdAt: string;
  tasks: ProjectTask[];
}

export interface TimeEntry {
  id: string;
  projectId: string;
  taskId?: string;
  userId?: string;
  userName: string;
  description: string;
  startedAt: string;
  endedAt?: string;
  durationMinutes: number;
  billable: boolean;
  hourlyRateUsd: number;
  invoiceId?: string;
  createdAt: string;
}

export interface LedgerAccount {
  id: string;
  code: string;
  name: BilingualText;
  type: AccountType;
  isSystem: boolean;
  createdAt: string;
}

export interface QuoteLine {
  description: string;
  quantity: number;
  unitPriceUsd: number;
  itemId?: string;
}

export interface FinanceQuote {
  id: string;
  number: string;
  partyId: string;
  status: QuoteStatus;
  lines: QuoteLine[];
  subtotalUsd: number;
  taxRate: number;
  taxUsd: number;
  totalUsd: number;
  taxTreatment?: 'standard' | 'reverse_charge' | 'zero_rated_export' | 'exempt';
  taxExemptNote?: string;
  customerTaxId?: string;
  customerCountryCode?: string;
  validUntil: string;
  notes?: string;
  linkedInvoiceId?: string;
  ownerUserId?: string;
  ownerDisplayName?: string;
  createdAt: string;
}

export interface InvoicePayment {
  id: string;
  invoiceId: string;
  amountUsd: number;
  method: PaymentMethod;
  reference: string;
  note?: string;
  paidAt: string;
}

export interface FinanceExpense {
  id: string;
  number: string;
  vendorName: string;
  description: string;
  accountCode: string;
  projectId?: string;
  amountUsd: number;
  status: ExpenseStatus;
  expenseDate: string;
  receiptRef?: string;
  createdByName: string;
  approvedAt?: string;
  createdAt: string;
}

export interface CreditNote {
  id: string;
  number: string;
  invoiceId: string;
  invoiceNumber?: string;
  partyId: string;
  reason: string;
  subtotalUsd: number;
  taxRate: number;
  taxUsd: number;
  totalUsd: number;
  refundUsd: number;
  arReducedUsd: number;
  createdByName: string;
  issuedAt: string;
}

export interface RecurringInvoiceSchedule {
  id: string;
  title: string;
  partyId: string;
  frequency: RecurringFrequency;
  lines: QuoteLine[];
  subtotalUsd: number;
  taxRate: number;
  taxUsd: number;
  totalUsd: number;
  status: RecurringScheduleStatus;
  nextRunDate: string;
  lastGeneratedAt?: string;
  endDate?: string;
  generatedCount: number;
  notes?: string;
  createdByName: string;
  createdAt: string;
}

export interface Invoice {
  id: string;
  number: string;
  partyId: string;
  orderId?: string;
  projectId?: string;
  quoteId?: string;
  status: InvoiceStatus;
  subtotalUsd: number;
  taxRate: number;
  taxUsd: number;
  totalUsd: number;
  paidUsd: number;
  creditedUsd: number;
  currencyCode?: CurrencyCode;
  fxRateAtIssue?: number;
  fxGainLossUsd?: number;
  taxTreatment?: 'standard' | 'reverse_charge' | 'zero_rated_export' | 'exempt';
  taxExemptNote?: string;
  customerTaxId?: string;
  customerCountryCode?: string;
  paymentLinkToken?: string;
  countryPack: CountryPackId;
  issuedAt: string;
  dueDate?: string;
  paidAt?: string;
  ownerUserId?: string;
  ownerDisplayName?: string;
  lines?: QuoteLine[];
  notes?: string;
  payments: InvoicePayment[];
}

export interface JournalLine {
  accountCode: string;
  accountName: BilingualText;
  debitUsd: number;
  creditUsd: number;
}

export interface JournalEntry {
  id: string;
  reference: string;
  description: BilingualText;
  createdAt: string;
  lines: JournalLine[];
}

export interface ActivityRecord {
  id: string;
  entityType:
    | 'party'
    | 'deal'
    | 'order'
    | 'invoice'
    | 'quote'
    | 'credit_note'
    | 'recurring_invoice'
    | 'expense'
    | 'project'
    | 'inventory'
    | 'warehouse'
    | 'purchase_order'
    | 'vendor_bill'
    | 'contract'
    | 'file'
    | 'workspace';
  entityId: string;
  actorType: 'USER' | 'EVENT_BUS' | 'AUTOMATION';
  actorName: BilingualText;
  eventName: string;
  summary: BilingualText;
  createdAt: string;
}

export type AutomationActionType =
  | 'builtin'
  | 'create_notification'
  | 'create_task'
  | 'webhook'
  | 'ai_agent';

export interface AutomationRule {
  id: string;
  name: BilingualText;
  triggerEvent: string;
  conditionLabel: BilingualText;
  actionLabel: BilingualText;
  targetModule: ModuleId;
  enabled: boolean;
  runsCount: number;
  isCustom?: boolean;
  actionType?: AutomationActionType;
  actionConfig?: Record<string, unknown>;
}

export interface WorkflowRun {
  id: string;
  ruleId?: string;
  ruleName: BilingualText;
  triggerEvent: string;
  actionType: AutomationActionType;
  status: 'success' | 'failed' | 'skipped';
  summary: BilingualText;
  errorMessage?: string;
  durationMs: number;
  createdAt: string;
}

export type CompensationModelType =
  | 'fixed'
  | 'fixed_plus_commission'
  | 'commission_only';

export type CommissionTierMode = 'marginal' | 'non_marginal' | 'flat';

export interface CommissionTier {
  id: string;
  minSalesUsd: number;
  maxSalesUsd?: number | null;
  ratePercent: number;
  bonusUsd?: number;
}

export interface HrCompensationPlan {
  id: string;
  name: BilingualText;
  modelType: CompensationModelType;
  tierMode: CommissionTierMode;
  defaultBaseSalaryUsd: number;
  flatCommissionPercent: number;
  tiers: CommissionTier[];
  createdAt: string;
}

export interface HrDepartment {
  id: string;
  code: string;
  name: BilingualText;
  managerEmployeeId?: string;
  description?: string;
  createdAt: string;
}

export interface HrCustomRole {
  id: string;
  name: BilingualText;
  description?: string;
  permissions: PermissionKey[];
  dataScope?: DataVisibilityScope;
  createdAt: string;
}

export type EmployeeAccessState = 'active' | 'suspended' | 'invited' | 'none';

export interface EmployeeAccessSummary {
  state: EmployeeAccessState;
  workspaceRole?: WorkspaceRole;
  membershipId?: string;
  invitationId?: string;
  inviteExpiresAt?: string;
}

export interface Employee {
  id: string;
  employeeCode?: string;
  name: BilingualText;
  role: BilingualText;
  department: BilingualText;
  departmentId?: string;
  email: string;
  phone?: string;
  status: 'active' | 'on_leave' | 'inactive';
  customRoleId?: string;
  customPermissions?: PermissionKey[];
  compensationPlanId?: string;
  compensationType: CompensationModelType;
  commissionTierMode: CommissionTierMode;
  baseSalaryUsd: number;
  flatCommissionPercent: number;
  commissionTiers: CommissionTier[];
  monthlySalesVolumeUsd: number;
  annualLeaveQuotaDays: number;
  joinedAt: string;
  access?: EmployeeAccessSummary;
}

export type LeaveType = 'annual' | 'sick' | 'unpaid' | 'remote';
export type LeaveStatus = 'pending' | 'approved' | 'rejected';
export type LeaveDurationUnit = 'daily' | 'hourly';

export interface HrLeaveRequest {
  id: string;
  employeeId: string;
  leaveType: LeaveType;
  durationUnit: LeaveDurationUnit;
  startDate: string;
  endDate: string;
  startTime?: string;
  endTime?: string;
  hoursCount?: number;
  reason: string;
  status: LeaveStatus;
  reviewedByName?: string;
  reviewedAt?: string;
  createdAt: string;
}

export type SalaryAdvanceStatus = 'pending' | 'approved' | 'rejected' | 'paid';

export interface HrSalaryAdvance {
  id: string;
  number: string;
  employeeId: string;
  amountUsd: number;
  reason: string;
  repaymentMonth?: string;
  status: SalaryAdvanceStatus;
  reviewedByName?: string;
  reviewedAt?: string;
  paidAt?: string;
  journalEntryId?: string;
  createdAt: string;
}

export type PayslipStatus = 'issued' | 'paid';

export interface HrPayslip {
  id: string;
  number: string;
  employeeId: string;
  periodLabel: string;
  baseSalaryUsd: number;
  salesVolumeUsd: number;
  commissionUsd: number;
  bonusUsd: number;
  advanceDeductionUsd: number;
  otherDeductionUsd: number;
  netPayableUsd: number;
  status: PayslipStatus;
  notes?: string;
  journalEntryId?: string;
  issuedByName?: string;
  issuedAt: string;
  paidAt?: string;
  createdAt: string;
}

export interface Campaign {
  id: string;
  name: BilingualText;
  channel: BilingualText;
  audience: BilingualText;
  sentCount: number;
  conversionRate: number;
  status: 'active' | 'scheduled' | 'completed';
  launchedAt: string;
}

export interface MarketingLeadForm {
  id: string;
  slug: string;
  title: BilingualText;
  description?: string;
  defaultSource: PartySource;
  campaignId?: string;
  active: boolean;
  submissionsCount: number;
  createdAt: string;
}

export interface DuplicatePartyGroup {
  reason: 'email' | 'phone' | 'name';
  matchValue: string;
  parties: Party[];
}

export interface CsvImportResult {
  resource: 'parties' | 'catalog';
  importedCount: number;
  skippedCount: number;
  errors: Array<{ row: number; message: string }>;
}

export interface CascadeNotice {
  id: string;
  title: BilingualText;
  reactions: BilingualText[];
}

export type LinkedEntityType = 'party' | 'project' | 'order' | 'invoice';
export type StorageDriverKind = 'local' | 's3';

export interface FileFolder {
  id: string;
  parentId?: string;
  name: string;
  createdByName: string;
  fileCount?: number;
  createdAt: string;
}

export interface FileVersion {
  id: string;
  fileId: string;
  versionNumber: number;
  sizeBytes: number;
  mimeType: string;
  changeNote?: string;
  uploadedByName: string;
  createdAt: string;
}

export interface WorkspaceFile {
  id: string;
  folderId?: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  currentVersion: number;
  storageDriver: StorageDriverKind;
  linkedEntityType?: LinkedEntityType;
  linkedEntityId?: string;
  linkedEntityLabel?: BilingualText;
  uploadedByName: string;
  createdAt: string;
  updatedAt: string;
  versions: FileVersion[];
}

export type NotificationCategory =
  | 'crm'
  | 'sales'
  | 'projects'
  | 'finance'
  | 'files'
  | 'system';

export interface WorkspaceNotification {
  id: string;
  category: NotificationCategory;
  title: BilingualText;
  body: BilingualText;
  linkSection?: NavSection;
  linkEntityId?: string;
  actorName: string;
  isRead: boolean;
  readAt?: string;
  createdAt: string;
}

export interface NotificationPreferences {
  inAppCrm: boolean;
  inAppSales: boolean;
  inAppProjects: boolean;
  inAppFinance: boolean;
  inAppFiles: boolean;
  inAppSystem: boolean;
  emailDigestEnabled: boolean;
  updatedAt?: string;
}

export type ContractStatus =
  | 'draft'
  | 'sent'
  | 'active'
  | 'expiring'
  | 'expired'
  | 'terminated';

export type ContractBillingCycle = 'one_time' | 'monthly' | 'quarterly' | 'annual';
export type ContractMilestoneStatus = 'pending' | 'invoiced' | 'paid';

export interface ContractMilestone {
  id: string;
  contractId: string;
  title: string;
  amountUsd: number;
  dueDate: string;
  status: ContractMilestoneStatus;
  invoiceId?: string;
  createdAt: string;
}

export interface Contract {
  id: string;
  number: string;
  title: string;
  partyId: string;
  partyName?: BilingualText;
  projectId?: string;
  projectCode?: string;
  dealId?: string;
  fileId?: string;
  fileName?: string;
  status: ContractStatus;
  billingCycle: ContractBillingCycle;
  totalUsd: number;
  startDate: string;
  endDate?: string;
  notes?: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  milestones: ContractMilestone[];
}

export type AuditActorType = 'USER' | 'MCP_AGENT';

export interface ApiKeySummary {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: PermissionKey[];
  rateLimitPerMin: number;
  allowSensitiveActions: boolean;
  status: 'active' | 'revoked';
  createdByName: string;
  expiresAt?: string;
  lastUsedAt?: string;
  lastUsedIp?: string;
  revokedAt?: string;
  createdAt: string;
}

export interface CreateApiKeyResult {
  apiKey: ApiKeySummary;
  rawSecret: string;
}

// --- Online Storefront, Modular Website Builder & Customer Portal (Phase 3.6) ---

export type StoreThemeId =
  | 'minimal_apple'
  | 'modern_retail'
  | 'b2b_catalog'
  | 'luxury_atelier'
  | 'organic_artisan';
export type StoreButtonStyle = 'pill' | 'rounded' | 'sharp';
export type StoreSectionType =
  | 'hero'
  | 'categories'
  | 'featured_products'
  | 'promo_strip'
  | 'trust_badges'
  | 'testimonials'
  | 'faq'
  | 'rich_text'
  | 'lead_form'
  | 'blog_posts';

export interface StoreSectionBlock {
  id: string;
  type: StoreSectionType;
  visible: boolean;
  settings: Record<string, unknown>;
}

export interface StoreShippingMethod {
  id: string;
  nameFa: string;
  nameEn: string;
  descriptionFa: string;
  descriptionEn: string;
  feeUsd: number;
  freeOverUsd?: number | null;
  estimatedDays: string;
  enabled: boolean;
}

export type PaymentGatewayProvider = 'zarinpal' | 'zibal' | 'stripe';

export interface StorePaymentGatewayConfig {
  id: string;
  provider: PaymentGatewayProvider;
  enabled: boolean;
  sandbox: boolean;
  labelFa: string;
  labelEn: string;
  hasMerchantId: boolean;
  merchantIdPreview?: string;
  hasSecretKey: boolean;
  updatedAt: string;
}

export interface PublicPaymentMethod {
  id: string;
  provider: 'cod' | PaymentGatewayProvider;
  labelFa: string;
  labelEn: string;
  sandbox?: boolean;
}

export interface StorePaymentTransactionSummary {
  id: string;
  orderId: string;
  provider: PaymentGatewayProvider;
  amountUsd: number;
  currency: CurrencyCode;
  status: 'pending' | 'paid' | 'failed' | 'cancelled';
  refId?: string;
  sandbox: boolean;
  createdAt: string;
  verifiedAt?: string;
}

export interface HostResolutionResult {
  matched: boolean;
  mode: 'custom_domain' | 'subdomain' | 'app';
  storeSlug?: string;
  host?: string;
  baseDomain?: string;
}

export interface PublicStoreLeadForm {
  slug: string;
  title: BilingualText;
  description?: string;
}

export interface StoreConfig {
  id: string;
  slug: string;
  customDomain?: string;
  customDomainVerified: boolean;
  domainVerificationToken?: string;
  enabled: boolean;
  themeId: StoreThemeId;
  brandName: BilingualText;
  tagline: BilingualText;
  logoUrl?: string;
  accentColor: string;
  buttonStyle: StoreButtonStyle;
  announcement: BilingualText;
  contactPhone?: string;
  contactEmail?: string;
  contactAddress: BilingualText;
  seoTitle: BilingualText;
  seoDescription: BilingualText;
  seoOgImageUrl?: string;
  robotsDisallow: boolean;
  shippingMethods: StoreShippingMethod[];
  enableCod: boolean;
  enableOnlineQuoteAccept: boolean;
  updatedAt: string;
}

export interface StorePage {
  id: string;
  slug: string;
  title: BilingualText;
  isHome: boolean;
  published: boolean;
  showInNav: boolean;
  sortOrder: number;
  seoTitle?: BilingualText;
  seoDescription?: BilingualText;
  sections: StoreSectionBlock[];
  updatedAt: string;
}

export interface StoreBlogPost {
  id: string;
  slug: string;
  title: BilingualText;
  excerpt: BilingualText;
  body: BilingualText;
  coverImageUrl?: string;
  category: BilingualText;
  authorName: string;
  published: boolean;
  publishedAt?: string;
  seoTitle?: BilingualText;
  seoDescription?: BilingualText;
  updatedAt: string;
  createdAt: string;
}

export interface StoreProductReview {
  id: string;
  catalogItemId: string;
  productName?: BilingualText;
  productSku?: string;
  authorName: string;
  authorEmail?: string;
  rating: number;
  title: string;
  comment: string;
  verifiedPurchase: boolean;
  status: 'pending' | 'approved' | 'rejected';
  replyText?: string;
  repliedAt?: string;
  createdAt: string;
}

export interface ProductReviewSummary {
  averageRating: number;
  reviewCount: number;
}

export interface CustomerPortalTokenSummary {
  id: string;
  partyId: string;
  partyName: BilingualText;
  partyCode: string;
  partyEmail: string;
  label: string;
  tokenPrefix: string;
  status: 'active' | 'revoked' | 'expired';
  expiresAt?: string;
  revokedAt?: string;
  lastAccessedAt?: string;
  createdByName: string;
  createdAt: string;
}

export interface WebsiteStudioOverview {
  storeConfig: StoreConfig;
  pages: StorePage[];
  blogPosts: StoreBlogPost[];
  reviews: StoreProductReview[];
  portalTokens: CustomerPortalTokenSummary[];
  paymentGateways: StorePaymentGatewayConfig[];
  recentTransactions: StorePaymentTransactionSummary[];
  leadForms: PublicStoreLeadForm[];
  domainInfo: {
    baseDomain: string | null;
    appSubdomain: string;
    subdomainUrl: string | null;
    customDomainTargetHost: string | null;
  };
  seoEndpoints: {
    sitemapPath: string;
    robotsPath: string;
  };
  stats: {
    publishedProducts: number;
    featuredProducts: number;
    activePortalLinks: number;
    storefrontOrders: number;
    publishedPosts: number;
    pendingReviews: number;
  };
}

export interface PublicStorefrontProduct {
  id: string;
  sku: string;
  categoryId?: string;
  name: BilingualText;
  itemType: CatalogItemType;
  unitPriceUsd: number;
  compareAtPriceUsd?: number;
  storeDescription?: BilingualText;
  storeSlug?: string;
  seoTitle?: BilingualText;
  seoDescription?: BilingualText;
  imageUrl?: string;
  isFeatured: boolean;
  trackInventory: boolean;
  availableStock: number;
  hasVariants: boolean;
  averageRating?: number;
  reviewCount?: number;
  variants: Array<{
    id: string;
    sku: string;
    name: BilingualText;
    attributes: Record<string, string>;
    priceUsd: number;
    availableStock: number;
  }>;
}

export interface PublicStorefrontPayload {
  store: StoreConfig;
  homePage: StorePage;
  pages: StorePage[];
  blogPosts: StoreBlogPost[];
  reviews: StoreProductReview[];
  leadForms: PublicStoreLeadForm[];
  shippingMethods: StoreShippingMethod[];
  paymentMethods: PublicPaymentMethod[];
  workspace: {
    locale: Locale;
    calendar: CalendarSystem;
    currency: CurrencyCode;
    countryPack: CountryPackId;
  };
  categories: Array<{
    id: string;
    name: BilingualText;
    slug: string;
    productCount: number;
  }>;
  products: PublicStorefrontProduct[];
}

export interface PublicStoreCheckoutResult {
  orderNumber: string;
  orderId: string;
  invoiceId?: string;
  subtotalUsd: number;
  shippingUsd: number;
  taxUsd: number;
  totalUsd: number;
  portalToken: string;
  portalUrl: string;
  customerName: string;
  paymentRequired?: boolean;
  paymentUrl?: string;
  transactionId?: string;
  paymentProvider?: 'cod' | PaymentGatewayProvider;
}

export interface PublicCustomerPortalPayload {
  workspace: {
    name: BilingualText;
    locale: Locale;
    calendar: CalendarSystem;
    currency: CurrencyCode;
    countryPack: CountryPackId;
  };
  storeSlug?: string;
  storeBrandName?: BilingualText;
  accentColor: string;
  enableOnlineQuoteAccept: boolean;
  party: {
    id: string;
    code: string;
    name: BilingualText;
    contactName: BilingualText;
    email: string;
    phone: string;
    city: BilingualText;
  };
  orders: Array<{
    id: string;
    number: string;
    status: OrderStatus;
    subtotalUsd: number;
    taxUsd: number;
    totalUsd: number;
    createdAt: string;
    lines: Array<{
      itemId: string;
      itemName: BilingualText;
      quantity: number;
      unitPriceUsd: number;
    }>;
  }>;
  invoices: Array<{
    id: string;
    number: string;
    status: InvoiceStatus;
    currencyCode?: CurrencyCode;
    subtotalUsd: number;
    taxUsd: number;
    totalUsd: number;
    paidUsd: number;
    paymentUrl?: string;
    issuedAt: string;
    dueDate: string;
    lines: Array<{
      description: string;
      quantity: number;
      unitPriceUsd: number;
    }>;
  }>;
  quotes: Array<{
    id: string;
    number: string;
    status: QuoteStatus;
    subtotalUsd: number;
    taxUsd: number;
    totalUsd: number;
    validUntil: string;
    notes?: string;
    createdAt: string;
    lines: Array<{
      description: string;
      quantity: number;
      unitPriceUsd: number;
    }>;
  }>;
  contracts: Array<{
    id: string;
    number: string;
    title: string;
    status: ContractStatus;
    billingCycle: ContractBillingCycle;
    totalUsd: number;
    startDate: string;
    endDate?: string;
    milestones: Array<{
      id: string;
      title: string;
      amountUsd: number;
      dueDate: string;
      status: ContractMilestoneStatus;
    }>;
  }>;
  files: Array<{
    id: string;
    name: string;
    mimeType: string;
    sizeBytes: number;
    createdAt: string;
  }>;
}

