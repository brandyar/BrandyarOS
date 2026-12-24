import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { createInitialWorkspaceState, type WorkspaceState } from '../data/seed';
import {
  apiActivateCloudTrial,
  apiFetchBlob,
  apiRequest,
  type ActiveSessionSummary,
  type AuthResponse,
  type AuthUser,
  type GlobalSearchResult,
  type InviteInspection,
  type MutationResponse,
  type NotificationsPaginatedResponse,
  type PaginatedResource,
  type PaginatedResponse,
  type PaginatedSessionsResponse,
  type PasswordResetLinkResult,
  type PlatformOverview,
  type PlatformReadinessReport,
  type PublicLeadFormDetails,
  type PublicPlatformConfig,
  type ResetTokenInspection,
  type SubscriptionPlan,
  type SubscriptionStatus,
  type SwitchWorkspaceResponse,
  type UserSubscriptionSummary,
  type WorkspaceGeneralSettingsPatch,
  type WorkspaceGovernance,
  type WorkspaceSummary,
} from '../lib/api';

export interface RecordQueryParams {
  page?: number;
  pageSize?: number;
  q?: string;
  status?: string;
  role?: string;
  type?: string;
  itemType?: string;
  categoryId?: string;
  warehouseId?: string;
  movementType?: string;
  projectId?: string;
  partyId?: string;
  folderId?: string;
  linkedEntityType?: string;
  linkedEntityId?: string;
  ownerUserId?: string;
}
import {
  DEFAULT_PLATFORM_LANGUAGES,
  getLocaleDirection,
  registerPlatformLanguages,
  registerWorkspaceLabelOverrides,
} from '../lib/i18n';
import { setActiveExchangeRates } from '../lib/format';
import {
  detectBrowserRegionAndLocale,
  type OnboardingBusinessTemplateId,
} from '../lib/countries';
import type {
  AccountType,
  ApiKeySummary,
  AutomationActionType,
  BusinessMode,
  CalendarSystem,
  CascadeNotice,
  CatalogItemType,
  CommissionTier,
  CommissionTierMode,
  CompensationModelType,
  ContractBillingCycle,
  ContractStatus,
  CountryPackId,
  CreateApiKeyResult,
  CsvImportResult,
  CurrencyCode,
  DataVisibilityScope,
  DealStage,
  DuplicatePartyGroup,
  ExpenseStatus,
  FileFolder,
  LeaveDurationUnit,
  LeaveStatus,
  LeaveType,
  LinkedEntityType,
  Locale,
  ModuleId,
  NotificationPreferences,
  OrderLine,
  PartyNoteKind,
  PartyPhoneContact,
  PartyRole,
  PartySource,
  PaymentMethod,
  PermissionKey,
  PlatformLanguage,
  PurchaseOrderStatus,
  QuoteStatus,
  RecurringFrequency,
  RecurringScheduleStatus,
  StockMovementType,
  TaskPriority,
  TaskStatus,
  TextDirection,
  WorkspaceFile,
  WorkspaceRole,
  WorkspaceTaskEntityType,
  WorkspaceTaskType,
  WorkspaceUiConfig,
} from '../types/os';

interface CreateOrderInput {
  partyId: string;
  warehouseId?: string;
  ownerUserId?: string | null;
  lines: OrderLine[];
  confirmImmediately: boolean;
}

interface UpdateDraftOrderInput {
  partyId?: string;
  warehouseId?: string | null;
  ownerUserId?: string | null;
  lines: OrderLine[];
}

interface UpdateQuoteInput {
  partyId?: string;
  status?: Exclude<QuoteStatus, 'converted'>;
  lines?: Array<{
    description: string;
    quantity: number;
    unitPriceUsd: number;
    itemId?: string;
  }>;
  validUntil?: string;
  notes?: string;
}

interface CreatePartyInput {
  nameFa: string;
  nameEn: string;
  contactFa: string;
  contactEn: string;
  email: string;
  phone: string;
  phones?: Array<Omit<PartyPhoneContact, 'id'> & { id?: string }>;
  cityFa: string;
  cityEn: string;
  roles: PartyRole[];
  source?: PartySource;
  leadScore?: number;
  ownerUserId?: string | null;
  initialDeal?: {
    titleFa: string;
    titleEn: string;
    stage?: DealStage;
    valueUsd?: number;
    probability?: number;
    expectedCloseAt?: string;
    notes?: string;
  };
}

interface CreateDealInput {
  partyId?: string;
  newParty?: {
    nameFa: string;
    nameEn: string;
    contactFa?: string;
    contactEn?: string;
    email?: string;
    phone?: string;
    cityFa?: string;
    cityEn?: string;
    roles?: PartyRole[];
    source?: PartySource;
  };
  titleFa: string;
  titleEn: string;
  stage: DealStage;
  valueUsd: number;
  probability?: number;
  expectedCloseAt?: string;
  source?: PartySource;
  notes?: string;
  ownerUserId?: string | null;
}

interface UpdateDealPatch {
  stage?: DealStage;
  valueUsd?: number;
  probability?: number;
  expectedCloseAt?: string;
  notes?: string;
  titleFa?: string;
  titleEn?: string;
  ownerUserId?: string | null;
}

interface AddPartyNoteInput {
  kind: PartyNoteKind;
  content: string;
  phoneNumber?: string;
  phoneRole?: string;
  dealId?: string;
  followUpAt?: string;
}

interface UpdatePartyPatch {
  nameFa?: string;
  nameEn?: string;
  contactFa?: string;
  contactEn?: string;
  cityFa?: string;
  cityEn?: string;
  source?: PartySource;
  leadScore?: number;
  nextFollowUpAt?: string | null;
  ownerUserId?: string | null;
  roles?: PartyRole[];
  phone?: string;
  phones?: Array<Omit<PartyPhoneContact, 'id'> & { id?: string }>;
  email?: string;
  preferredCurrency?: CurrencyCode | null;
  taxId?: string | null;
  taxCountryCode?: string | null;
  taxExemptReason?:
    | 'none'
    | 'eu_reverse_charge'
    | 'export_zero_rated'
    | 'tax_exempt_org'
    | null;
}

interface RegisterInput {
  fullName: string;
  email: string;
  password: string;
  organizationName?: string;
  workspaceName: string;
  preset?: 'iran' | 'global';
  countryCode?: string;
  locale?: string;
  businessTemplate?: OnboardingBusinessTemplateId;
  enabledModules?: ModuleId[];
  businessTaxId?: string;
  teamSize?: string;
  includeDemoData?: boolean;
  cloudServerUrl?: string;
}

interface LoginInput {
  email: string;
  password: string;
}

interface AcceptInviteInput {
  token: string;
  fullName?: string;
  password: string;
}

interface CreateWorkspaceInput {
  nameFa: string;
  nameEn: string;
  preset?: 'iran' | 'global';
  countryCode?: string;
  locale?: string;
  businessTemplate?: OnboardingBusinessTemplateId;
  enabledModules?: ModuleId[];
  includeDemoData?: boolean;
}

interface CreateCatalogItemInput {
  sku: string;
  barcode?: string;
  categoryId?: string;
  nameFa: string;
  nameEn: string;
  itemType: CatalogItemType;
  unitPriceUsd: number;
  costPriceUsd?: number;
  trackInventory?: boolean;
  stockOnHand?: number;
  reorderPoint?: number;
  warehouseId?: string;
  imageUrl?: string | null;
}

interface UpdateCatalogItemInput {
  barcode?: string | null;
  categoryId?: string | null;
  costPriceUsd?: number;
  unitPriceUsd?: number;
  reorderPoint?: number;
  isPublished?: boolean;
  imageUrl?: string | null;
}

export interface BulkCatalogActionInput {
  itemIds: string[];
  action: 'assign_category' | 'restock' | 'adjust_price_percent' | 'set_published' | 'delete';
  categoryId?: string | null;
  amount?: number;
  percent?: number;
  isPublished?: boolean;
}

interface CreateProductVariantInput {
  sku: string;
  barcode?: string;
  nameFa: string;
  nameEn: string;
  attributes?: Record<string, string>;
  priceDeltaUsd?: number;
  costPriceUsd?: number;
  stockOnHand?: number;
  warehouseId?: string;
}

interface CreateWarehouseInput {
  code: string;
  nameFa: string;
  nameEn: string;
  cityFa: string;
  cityEn: string;
  address?: string;
  isDefault?: boolean;
}

interface RecordStockMovementInput {
  movementType: Exclude<StockMovementType, 'po_receipt' | 'sales_issue'>;
  catalogItemId: string;
  variantId?: string | null;
  fromWarehouseId?: string | null;
  toWarehouseId?: string | null;
  quantity: number;
  note?: string;
}

interface CreatePurchaseOrderInput {
  vendorId: string;
  warehouseId: string;
  lines: Array<{
    itemId: string;
    variantId?: string;
    description?: string;
    orderedQty: number;
    unitCostUsd: number;
  }>;
  expectedDate?: string;
  notes?: string;
  markOrdered?: boolean;
}

interface ReceivePurchaseOrderInput {
  quantities?: Array<{ itemId: string; variantId?: string; receiveQty: number }>;
  note?: string;
}

interface CreateVendorBillInput {
  vendorId?: string;
  purchaseOrderId?: string;
  subtotalUsd?: number;
  dueDate?: string;
  notes?: string;
}

interface CreateProjectInput {
  partyId: string;
  titleFa: string;
  titleEn: string;
  description?: string;
  hourlyRateUsd: number;
}

interface CreateTaskInput {
  titleFa: string;
  titleEn: string;
  assigneeFa?: string;
  assigneeEn?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  estimatedMinutes?: number;
  dueDate?: string;
}

interface UpdateTaskPatch {
  titleFa?: string;
  titleEn?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  estimatedMinutes?: number;
  dueDate?: string;
  assigneeFa?: string;
  assigneeEn?: string;
}

interface StartTimerInput {
  projectId: string;
  taskId?: string | null;
  description: string;
  billable?: boolean;
  hourlyRateUsd?: number;
}

interface ManualTimeInput {
  projectId: string;
  taskId?: string | null;
  description: string;
  durationMinutes: number;
  billable?: boolean;
  hourlyRateUsd?: number;
}

interface CreateLedgerAccountInput {
  code: string;
  nameFa: string;
  nameEn: string;
  type: AccountType;
}

interface CreateQuoteInput {
  partyId: string;
  ownerUserId?: string | null;
  lines: Array<{
    description: string;
    quantity: number;
    unitPriceUsd: number;
    itemId?: string;
  }>;
  validUntil?: string;
  notes?: string;
}

interface RecordPartialPaymentInput {
  amountUsd: number;
  method: PaymentMethod;
  reference?: string;
  note?: string;
}

interface CreateExpenseInput {
  vendorName: string;
  description: string;
  accountCode: string;
  projectId?: string | null;
  amountUsd: number;
  expenseDate?: string;
  receiptRef?: string;
  approveImmediately?: boolean;
}

interface IssueCreditNoteInput {
  fullCredit?: boolean;
  amountUsd?: number;
  reason: string;
}

interface CreateRecurringInvoiceInput {
  title: string;
  partyId: string;
  frequency: RecurringFrequency;
  lines: Array<{
    description: string;
    quantity: number;
    unitPriceUsd: number;
    itemId?: string;
  }>;
  nextRunDate?: string;
  endDate?: string;
  notes?: string;
}

interface WorkspaceContextValue {
  authenticated: boolean;
  sessionRestoring: boolean;
  user: AuthUser | null;
  workspaces: WorkspaceSummary[];
  publicPlatformConfig: PublicPlatformConfig | null;
  languages: PlatformLanguage[];
  authLocale: Locale;
  setAuthLocale: (locale: Locale) => void;
  authError: string | null;
  clearAuthError: () => void;
  authBusy: boolean;
  actionError: string | null;
  clearActionError: () => void;
  hasPermission: (permission: PermissionKey) => boolean;
  register: (input: RegisterInput) => Promise<void>;
  login: (input: LoginInput) => Promise<void>;
  inspectInvite: (inviteToken: string) => Promise<InviteInspection>;
  acceptInvite: (input: AcceptInviteInput) => Promise<void>;
  logout: () => Promise<void>;
  switchWorkspace: (workspaceId: string) => Promise<void>;
  createWorkspace: (input: CreateWorkspaceInput) => Promise<boolean>;
  fetchGovernance: () => Promise<WorkspaceGovernance>;
  createInvitation: (input: {
    email: string;
    role: WorkspaceRole;
    dataScope?: DataVisibilityScope;
    createEmployee?: boolean;
    employeeName?: string;
    employeeRoleTitle?: string;
    departmentId?: string | null;
    customRoleId?: string | null;
  }) => Promise<{
    inviteToken: string;
    inviteEmail: string;
    inviteRole: WorkspaceRole;
    emailDelivered?: boolean;
    governance: WorkspaceGovernance;
  }>;
  createDirectMember: (input: {
    fullName: string;
    email: string;
    password: string;
    role: WorkspaceRole;
    dataScope?: DataVisibilityScope;
    createEmployee?: boolean;
    employeeRoleTitle?: string;
    departmentId?: string | null;
    customRoleId?: string | null;
  }) => Promise<{
    member: {
      id: string;
      email: string;
      fullName: string;
      role: WorkspaceRole;
    };
    governance: WorkspaceGovernance;
  }>;
  revokeInvitation: (invitationId: string) => Promise<WorkspaceGovernance>;
  updateInvitation: (
    invitationId: string,
    patch: {
      role?: WorkspaceRole;
      dataScope?: DataVisibilityScope;
    },
  ) => Promise<WorkspaceGovernance>;
  updateMember: (
    membershipId: string,
    patch: {
      fullName?: string;
      role?: WorkspaceRole;
      status?: 'active' | 'suspended';
      dataScope?: DataVisibilityScope;
      employeeRoleTitle?: string;
      departmentId?: string | null;
      customRoleId?: string | null;
    },
  ) => Promise<WorkspaceGovernance>;
  removeMember: (membershipId: string) => Promise<WorkspaceGovernance>;
  syncMemberToHr: (
    membershipId: string,
    input?: {
      roleTitle?: string;
      departmentId?: string | null;
      customRoleId?: string | null;
    },
  ) => Promise<WorkspaceGovernance>;
  fetchApiKeys: () => Promise<{
    apiKeys: ApiKeySummary[];
    availableScopes: PermissionKey[];
  }>;
  createApiKey: (input: {
    name: string;
    scopes: PermissionKey[];
    expiresInDays?: number | null;
    rateLimitPerMin?: number;
    allowSensitiveActions?: boolean;
  }) => Promise<CreateApiKeyResult>;
  revokeApiKey: (keyId: string) => Promise<ApiKeySummary[]>;
  fetchPlatformOverview: () => Promise<PlatformOverview>;
  fetchPlatformReadiness: () => Promise<PlatformReadinessReport>;
  updatePlatformSettings: (
    patch: Partial<PlatformOverview['settings']>,
  ) => Promise<PlatformOverview>;
  adminUpdateUser: (
    userId: string,
    patch: {
      fullName?: string;
      status?: 'active' | 'suspended';
      isPlatformAdmin?: boolean;
      subscriptionPlan?: SubscriptionPlan;
      subscriptionStatus?: SubscriptionStatus;
      subscriptionExpiresAt?: string | null;
      desktopOnlineAccess?: boolean;
      maxSeatsOverride?: number | null;
      subscriptionNotes?: string | null;
    },
  ) => Promise<PlatformOverview>;
  adminCreateUser: (input: {
    fullName: string;
    email: string;
    password: string;
    organizationName?: string;
    workspaceName?: string;
    preset?: 'iran' | 'global';
    includeDemoData?: boolean;
    isPlatformAdmin?: boolean;
    subscriptionPlan?: SubscriptionPlan;
    subscriptionStatus?: SubscriptionStatus;
    subscriptionExpiresAt?: string | null;
    desktopOnlineAccess?: boolean;
    maxSeatsOverride?: number | null;
    subscriptionNotes?: string | null;
  }) => Promise<PlatformOverview>;
  adminUpdateOrganizationSubscription: (
    orgId: string,
    patch: {
      status?: 'active' | 'suspended';
      subscriptionPlan?: SubscriptionPlan;
      subscriptionStatus?: SubscriptionStatus;
      subscriptionExpiresAt?: string | null;
      maxSeats?: number;
      applyToMembers?: boolean;
    },
  ) => Promise<PlatformOverview>;
  updateCurrentUserSubscription: (subscription: UserSubscriptionSummary) => void;
  activateCloudTrial: () => Promise<boolean>;
  refreshWorkspaceSession: () => Promise<void>;
  adminProvisionOrganization: (input: {
    organizationName: string;
    workspaceName: string;
    ownerEmail: string;
    preset: 'iran' | 'global';
    includeDemoData?: boolean;
  }) => Promise<{
    inviteToken: string;
    ownerEmail: string;
    overview: PlatformOverview;
  }>;
  fetchAdminLanguages: () => Promise<PlatformLanguage[]>;
  createPlatformLanguage: (input: {
    code: string;
    nameNative: string;
    nameEn: string;
    direction: TextDirection;
    defaultCalendar: CalendarSystem;
    enabled?: boolean;
    translations?: Record<string, string>;
  }) => Promise<PlatformLanguage[]>;
  updatePlatformLanguage: (
    code: string,
    patch: {
      nameNative?: string;
      nameEn?: string;
      direction?: TextDirection;
      defaultCalendar?: CalendarSystem;
      enabled?: boolean;
      translations?: Record<string, string>;
    },
  ) => Promise<PlatformLanguage[]>;
  deletePlatformLanguage: (code: string) => Promise<PlatformLanguage[]>;
  fetchActiveSessions: (
    page?: number,
    pageSize?: number,
  ) => Promise<PaginatedSessionsResponse>;
  revokeSessionById: (
    sessionId: string,
    page?: number,
    pageSize?: number,
  ) => Promise<PaginatedSessionsResponse>;
  revokeOtherSessions: () => Promise<PaginatedSessionsResponse>;
  changePassword: (input: {
    currentPassword: string;
    newPassword: string;
    revokeOtherSessions: boolean;
  }) => Promise<PaginatedSessionsResponse>;
  searchGlobal: (query: string) => Promise<GlobalSearchResult[]>;
  stateVersion: number;
  queryRecords: <T>(
    resource: PaginatedResource,
    params?: RecordQueryParams,
    signal?: AbortSignal,
  ) => Promise<PaginatedResponse<T>>;
  state: WorkspaceState;
  authToken: string | null;
  applyWorkspaceState: (next: WorkspaceState) => void;
  lastCascade: CascadeNotice | null;
  clearCascade: () => void;
  isModuleEnabled: (id: ModuleId) => boolean;
  toggleModule: (id: ModuleId) => void;
  setLocale: (locale: Locale) => void;
  setCalendar: (calendar: CalendarSystem) => void;
  setCurrency: (currency: CurrencyCode) => void;
  setCountryPack: (pack: CountryPackId) => void;
  updateGeneralSettings: (
    patch: WorkspaceGeneralSettingsPatch,
  ) => Promise<boolean>;
  applyMarketPreset: (preset: 'iran' | 'global') => void;
  createParty: (input: CreatePartyInput) => Promise<boolean>;
  updatePartyProfile: (partyId: string, patch: UpdatePartyPatch) => void;
  addPartyNote: (partyId: string, input: AddPartyNoteInput) => Promise<boolean>;
  convertLeadToCustomer: (partyId: string) => void;
  createDeal: (input: CreateDealInput) => Promise<boolean>;
  updateDeal: (dealId: string, patch: UpdateDealPatch) => void;
  deleteDeal: (dealId: string) => void;
  convertDealToOrder: (dealId: string) => Promise<boolean>;
  convertDealToProject: (dealId: string) => Promise<boolean>;
  convertDealToQuote: (dealId: string) => Promise<boolean>;
  convertDealToContract: (dealId: string) => Promise<boolean>;
  createContract: (input: {
    title: string;
    partyId: string;
    projectId?: string;
    dealId?: string;
    fileId?: string;
    status?: ContractStatus;
    billingCycle: ContractBillingCycle;
    totalUsd: number;
    startDate: string;
    endDate?: string;
    notes?: string;
    milestones?: Array<{ title: string; amountUsd: number; dueDate: string }>;
  }) => Promise<boolean>;
  updateContract: (
    contractId: string,
    patch: {
      title?: string;
      status?: ContractStatus;
      billingCycle?: ContractBillingCycle;
      projectId?: string | null;
      fileId?: string | null;
      endDate?: string | null;
      notes?: string | null;
    },
  ) => Promise<boolean>;
  deleteContract: (contractId: string) => Promise<boolean>;
  addContractMilestone: (
    contractId: string,
    input: { title: string; amountUsd: number; dueDate: string },
  ) => Promise<boolean>;
  invoiceContractMilestone: (
    contractId: string,
    milestoneId: string,
  ) => Promise<boolean>;
  updateWorkspaceUiConfig: (patch: Partial<WorkspaceUiConfig>) => Promise<boolean>;
  applyBusinessMode: (mode: BusinessMode) => Promise<boolean>;
  createOrder: (input: CreateOrderInput) => Promise<boolean>;
  updateDraftOrder: (
    orderId: string,
    input: UpdateDraftOrderInput,
  ) => Promise<boolean>;
  confirmOrder: (orderId: string) => void;
  fulfillOrder: (orderId: string, trackingNote?: string) => Promise<boolean>;
  markOrderPaid: (orderId: string) => Promise<boolean>;
  createCatalogItem: (input: CreateCatalogItemInput) => Promise<boolean>;
  updateCatalogItem: (itemId: string, patch: UpdateCatalogItemInput) => Promise<boolean>;
  deleteCatalogItem: (itemId: string) => Promise<boolean>;
  bulkCatalogAction: (input: BulkCatalogActionInput) => Promise<boolean>;
  createCategory: (input: { nameFa: string; nameEn: string; slug?: string }) => Promise<boolean>;
  updateCategory: (
    categoryId: string,
    input: { nameFa?: string; nameEn?: string; slug?: string },
  ) => Promise<boolean>;
  deleteCategory: (categoryId: string) => Promise<boolean>;
  createProductVariant: (itemId: string, input: CreateProductVariantInput) => Promise<boolean>;
  deleteProductVariant: (itemId: string, variantId: string) => Promise<boolean>;
  syncProductVariantMatrix: (
    itemId: string,
    input: {
      warehouseId?: string;
      deleteRemoved?: boolean;
      variants: Array<{
        id?: string;
        sku: string;
        barcode?: string;
        nameFa: string;
        nameEn: string;
        attributes: Record<string, string>;
        priceDeltaUsd: number;
        costPriceUsd: number;
        stockOnHand?: number;
      }>;
    },
  ) => Promise<boolean>;
  createWarehouse: (input: CreateWarehouseInput) => Promise<boolean>;
  recordStockMovement: (input: RecordStockMovementInput) => Promise<boolean>;
  createPurchaseOrder: (input: CreatePurchaseOrderInput) => Promise<boolean>;
  updatePurchaseOrderStatus: (
    poId: string,
    status: Extract<PurchaseOrderStatus, 'ordered' | 'cancelled'>,
  ) => Promise<boolean>;
  receivePurchaseOrder: (poId: string, input?: ReceivePurchaseOrderInput) => Promise<boolean>;
  createVendorBill: (input: CreateVendorBillInput) => Promise<boolean>;
  recordVendorBillPayment: (
    billId: string,
    input: RecordPartialPaymentInput,
  ) => Promise<boolean>;
  restockItem: (itemId: string, amount?: number) => void;
  createProject: (input: CreateProjectInput) => Promise<boolean>;
  updateProject: (
    projectId: string,
    patch: {
      titleFa?: string;
      titleEn?: string;
      partyId?: string | null;
      status?: 'planning' | 'active' | 'completed';
      hourlyRateUsd?: number;
      description?: string;
    },
  ) => Promise<boolean>;
  createTask: (projectId: string, input: CreateTaskInput) => Promise<boolean>;
  updateTaskStatus: (projectId: string, taskId: string, status: TaskStatus) => void;
  updateTask: (projectId: string, taskId: string, patch: UpdateTaskPatch) => Promise<boolean>;
  deleteTask: (projectId: string, taskId: string) => Promise<boolean>;
  createSubtask: (projectId: string, taskId: string, title: string) => Promise<boolean>;
  toggleSubtask: (subtaskId: string, completed: boolean) => void;
  deleteSubtask: (subtaskId: string) => void;
  startTimer: (input: StartTimerInput) => Promise<boolean>;
  stopTimer: (entryId: string) => Promise<boolean>;
  logManualTime: (input: ManualTimeInput) => Promise<boolean>;
  deleteTimeEntry: (entryId: string) => void;
  invoiceProjectTime: (projectId: string, entryIds?: string[]) => Promise<boolean>;
  completeProject: (projectId: string) => void;
  recordInvoicePayment: (invoiceId: string) => void;
  recordPartialPayment: (
    invoiceId: string,
    input: RecordPartialPaymentInput,
  ) => Promise<boolean>;
  createLedgerAccount: (input: CreateLedgerAccountInput) => Promise<boolean>;
  createQuote: (input: CreateQuoteInput) => Promise<boolean>;
  createManualInvoice: (input: {
    partyId: string;
    ownerUserId?: string | null;
    lines: Array<{
      description: string;
      quantity: number;
      unitPriceUsd: number;
      itemId?: string;
    }>;
    dueDate?: string;
    notes?: string;
    markPaidImmediately?: boolean;
  }) => Promise<boolean>;
  createWorkspaceTask: (input: {
    title: string;
    description?: string;
    taskType?: WorkspaceTaskType;
    status?: TaskStatus;
    priority?: TaskPriority;
    entityType?: WorkspaceTaskEntityType;
    entityId?: string | null;
    assigneeUserId?: string | null;
    estimatedMinutes?: number;
    dueAt?: string | null;
  }) => Promise<boolean>;
  updateWorkspaceTask: (
    taskId: string,
    patch: {
      title?: string;
      description?: string | null;
      taskType?: WorkspaceTaskType;
      status?: TaskStatus;
      priority?: TaskPriority;
      entityType?: WorkspaceTaskEntityType;
      entityId?: string | null;
      assigneeUserId?: string | null;
      estimatedMinutes?: number;
      dueAt?: string | null;
      outcomeNote?: string | null;
    },
  ) => Promise<boolean>;
  completeWorkspaceTask: (
    taskId: string,
    input?: {
      outcomeNote?: string;
      nextFollowUpDueAt?: string | null;
      nextFollowUpTitle?: string;
      nextFollowUpType?: WorkspaceTaskType;
    },
  ) => Promise<boolean>;
  deleteWorkspaceTask: (taskId: string) => Promise<boolean>;
  createTaskSubtask: (taskId: string, title: string) => Promise<boolean>;
  toggleTaskSubtask: (subtaskId: string, completed: boolean) => Promise<boolean>;
  deleteTaskSubtask: (subtaskId: string) => Promise<boolean>;
  createWorkspaceTaskComment: (taskId: string, content: string) => Promise<boolean>;
  deleteWorkspaceTaskComment: (
    taskId: string,
    commentId: string,
  ) => Promise<boolean>;
  updateQuoteStatus: (
    quoteId: string,
    status: Exclude<QuoteStatus, 'converted'>,
  ) => void;
  updateQuote: (quoteId: string, input: UpdateQuoteInput) => Promise<boolean>;
  convertQuoteToInvoice: (quoteId: string) => Promise<boolean>;
  convertQuoteToOrder: (quoteId: string) => Promise<boolean>;
  createExpense: (input: CreateExpenseInput) => Promise<boolean>;
  decideExpense: (
    expenseId: string,
    decision: Exclude<ExpenseStatus, 'pending'>,
  ) => Promise<boolean>;
  deleteExpense: (expenseId: string) => void;
  issueCreditNote: (
    invoiceId: string,
    input: IssueCreditNoteInput,
  ) => Promise<boolean>;
  createRecurringInvoice: (
    input: CreateRecurringInvoiceInput,
  ) => Promise<boolean>;
  updateRecurringStatus: (
    scheduleId: string,
    status: Extract<RecurringScheduleStatus, 'active' | 'paused'>,
  ) => Promise<boolean>;
  deleteRecurringInvoice: (scheduleId: string) => Promise<boolean>;
  runRecurringInvoiceNow: (scheduleId: string) => Promise<boolean>;
  runDueRecurringInvoices: () => Promise<boolean>;
  toggleAutomation: (ruleId: string) => void;
  resetDemoData: () => void;
  resetWorkspaceData: (includeDemoData: boolean) => Promise<boolean>;
  exportWorkspaceBackup: () => Promise<Record<string, unknown>>;
  // --- Document & File Management ---
  fetchFolders: () => Promise<FileFolder[]>;
  createFolder: (input: { name: string; parentId?: string | null }) => Promise<FileFolder[]>;
  renameFolder: (folderId: string, name: string) => Promise<FileFolder[]>;
  deleteFolder: (folderId: string) => Promise<FileFolder[]>;
  uploadFile: (input: {
    name: string;
    mimeType: string;
    base64Content: string;
    folderId?: string | null;
    linkedEntityType?: LinkedEntityType | null;
    linkedEntityId?: string | null;
    changeNote?: string;
  }) => Promise<WorkspaceFile>;
  uploadFileVersion: (
    fileId: string,
    input: {
      name?: string;
      mimeType: string;
      base64Content: string;
      changeNote?: string;
    },
  ) => Promise<WorkspaceFile>;
  updateFileMeta: (
    fileId: string,
    patch: {
      name?: string;
      folderId?: string | null;
      linkedEntityType?: LinkedEntityType | null;
      linkedEntityId?: string | null;
    },
  ) => Promise<WorkspaceFile>;
  deleteFile: (fileId: string) => Promise<void>;
  fetchFileBlob: (
    fileId: string,
    options?: { version?: number; inline?: boolean },
  ) => Promise<{ blob: Blob; contentType: string }>;
  // --- Central Notification Center ---
  unreadNotificationCount: number;
  refreshUnreadCount: () => Promise<void>;
  fetchNotifications: (options?: {
    page?: number;
    pageSize?: number;
    unreadOnly?: boolean;
  }) => Promise<NotificationsPaginatedResponse>;
  markNotificationRead: (notificationId: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  fetchNotificationPreferences: () => Promise<NotificationPreferences>;
  updateNotificationPreferences: (
    patch: Partial<NotificationPreferences>,
  ) => Promise<NotificationPreferences>;
  // --- Essential Operational Suites (HR, Marketing, Automation, Dispatch/Returns, Merge, Recovery, CSV) ---
  cancelOrder: (orderId: string) => Promise<boolean>;
  returnOrder: (orderId: string, reason: string) => Promise<boolean>;
  createReorderPo: (input: {
    vendorId: string;
    warehouseId: string;
    itemIds?: string[];
    notes?: string;
  }) => Promise<boolean>;
  fetchDuplicateParties: () => Promise<DuplicatePartyGroup[]>;
  mergeParties: (primaryPartyId: string, duplicatePartyId: string) => Promise<boolean>;
  addTaskComment: (projectId: string, taskId: string, content: string) => Promise<boolean>;
  deleteTaskComment: (
    projectId: string,
    taskId: string,
    commentId: string,
  ) => Promise<boolean>;
  createEmployee: (input: {
    nameFa: string;
    nameEn: string;
    employeeCode?: string;
    roleFa: string;
    roleEn: string;
    departmentFa?: string;
    departmentEn?: string;
    departmentId?: string | null;
    email: string;
    phone?: string;
    status?: 'active' | 'on_leave' | 'inactive';
    customRoleId?: string | null;
    customPermissions?: PermissionKey[];
    compensationPlanId?: string | null;
    compensationType?: CompensationModelType;
    commissionTierMode?: CommissionTierMode;
    baseSalaryUsd?: number;
    flatCommissionPercent?: number;
    commissionTiers?: CommissionTier[];
    monthlySalesVolumeUsd?: number;
    annualLeaveQuotaDays?: number;
    sendInvite?: boolean;
    inviteRole?: WorkspaceRole;
  }) => Promise<boolean>;
  createEmployeeWithInvite: (input: {
    nameFa: string;
    nameEn: string;
    employeeCode?: string;
    roleFa: string;
    roleEn: string;
    departmentFa?: string;
    departmentEn?: string;
    departmentId?: string | null;
    email: string;
    phone?: string;
    status?: 'active' | 'on_leave' | 'inactive';
    customRoleId?: string | null;
    customPermissions?: PermissionKey[];
    compensationPlanId?: string | null;
    compensationType?: CompensationModelType;
    commissionTierMode?: CommissionTierMode;
    baseSalaryUsd?: number;
    flatCommissionPercent?: number;
    commissionTiers?: CommissionTier[];
    monthlySalesVolumeUsd?: number;
    annualLeaveQuotaDays?: number;
    sendInvite?: boolean;
    inviteRole?: WorkspaceRole;
  }) => Promise<{
    ok: boolean;
    invite?: {
      inviteToken: string;
      inviteEmail: string;
      inviteRole: WorkspaceRole;
      emailDelivered: boolean;
    } | null;
    alreadyMember?: boolean;
  }>;
  inviteEmployee: (
    employeeId: string,
    role: WorkspaceRole,
  ) => Promise<{
    inviteToken: string;
    inviteEmail: string;
    inviteRole: WorkspaceRole;
    emailDelivered: boolean;
  } | null>;
  updateEmployee: (
    employeeId: string,
    patch: {
      nameFa?: string;
      nameEn?: string;
      employeeCode?: string;
      roleFa?: string;
      roleEn?: string;
      departmentFa?: string;
      departmentEn?: string;
      departmentId?: string | null;
      email?: string;
      phone?: string;
      status?: 'active' | 'on_leave' | 'inactive';
      customRoleId?: string | null;
      customPermissions?: PermissionKey[];
      compensationPlanId?: string | null;
      compensationType?: CompensationModelType;
      commissionTierMode?: CommissionTierMode;
      baseSalaryUsd?: number;
      flatCommissionPercent?: number;
      commissionTiers?: CommissionTier[];
      monthlySalesVolumeUsd?: number;
      annualLeaveQuotaDays?: number;
    },
  ) => Promise<boolean>;
  deleteEmployee: (employeeId: string) => Promise<boolean>;
  createDepartment: (input: {
    code: string;
    nameFa: string;
    nameEn: string;
    managerEmployeeId?: string | null;
    descriptionFa?: string;
    descriptionEn?: string;
  }) => Promise<boolean>;
  updateDepartment: (
    departmentId: string,
    patch: {
      code?: string;
      nameFa?: string;
      nameEn?: string;
      managerEmployeeId?: string | null;
      descriptionFa?: string;
      descriptionEn?: string;
    },
  ) => Promise<boolean>;
  deleteDepartment: (departmentId: string) => Promise<boolean>;
  createCustomRole: (input: {
    nameFa: string;
    nameEn: string;
    descriptionFa?: string;
    descriptionEn?: string;
    permissions: PermissionKey[];
    dataScope?: DataVisibilityScope;
  }) => Promise<boolean>;
  updateCustomRole: (
    roleId: string,
    patch: {
      nameFa?: string;
      nameEn?: string;
      descriptionFa?: string;
      descriptionEn?: string;
      permissions?: PermissionKey[];
      dataScope?: DataVisibilityScope;
    },
  ) => Promise<boolean>;
  deleteCustomRole: (roleId: string) => Promise<boolean>;
  createCompensationPlan: (input: {
    nameFa: string;
    nameEn: string;
    compensationType: CompensationModelType;
    commissionTierMode: CommissionTierMode;
    baseSalaryUsd: number;
    flatCommissionPercent?: number;
    tiers?: CommissionTier[];
  }) => Promise<boolean>;
  updateCompensationPlan: (
    planId: string,
    patch: {
      nameFa?: string;
      nameEn?: string;
      compensationType?: CompensationModelType;
      commissionTierMode?: CommissionTierMode;
      baseSalaryUsd?: number;
      flatCommissionPercent?: number;
      tiers?: CommissionTier[];
    },
  ) => Promise<boolean>;
  deleteCompensationPlan: (planId: string) => Promise<boolean>;
  createLeaveRequest: (input: {
    employeeId: string;
    leaveType: LeaveType;
    durationUnit?: LeaveDurationUnit;
    startDate: string;
    endDate?: string;
    startTime?: string;
    endTime?: string;
    hoursCount?: number;
    reason: string;
  }) => Promise<boolean>;
  reviewLeaveRequest: (
    leaveId: string,
    status: Extract<LeaveStatus, 'approved' | 'rejected'>,
  ) => Promise<boolean>;
  createSalaryAdvance: (input: {
    employeeId: string;
    amountUsd: number;
    reason: string;
    repaymentMonth: string;
  }) => Promise<boolean>;
  reviewSalaryAdvance: (
    advanceId: string,
    status: 'approved' | 'rejected',
  ) => Promise<boolean>;
  paySalaryAdvance: (advanceId: string) => Promise<boolean>;
  createPayslip: (input: {
    employeeId?: string;
    batchAllActive?: boolean;
    periodLabel: string;
    baseSalaryUsd?: number;
    salesVolumeUsd?: number;
    commissionUsd?: number;
    bonusUsd?: number;
    advanceDeductionUsd?: number;
    otherDeductionUsd?: number;
    notes?: string;
  }) => Promise<boolean>;
  payPayslip: (payslipId: string) => Promise<boolean>;
  deletePayslip: (payslipId: string) => Promise<boolean>;
  createCampaign: (input: {
    nameFa: string;
    nameEn: string;
    channelFa: string;
    channelEn: string;
    audienceFa: string;
    audienceEn: string;
    sentCount?: number;
    conversionRate?: number;
    status?: 'active' | 'scheduled' | 'completed';
  }) => Promise<boolean>;
  updateCampaign: (
    campaignId: string,
    patch: {
      nameFa?: string;
      nameEn?: string;
      channelFa?: string;
      channelEn?: string;
      audienceFa?: string;
      audienceEn?: string;
      status?: 'active' | 'scheduled' | 'completed';
      sentCount?: number;
      conversionRate?: number;
    },
  ) => Promise<boolean>;
  deleteCampaign: (campaignId: string) => Promise<boolean>;
  createLeadForm: (input: {
    titleFa: string;
    titleEn: string;
    description?: string;
    defaultSource?: PartySource;
    campaignId?: string;
    slug?: string;
  }) => Promise<boolean>;
  updateLeadForm: (
    formId: string,
    patch: {
      titleFa?: string;
      titleEn?: string;
      description?: string;
      defaultSource?: PartySource;
      campaignId?: string | null;
    },
  ) => Promise<boolean>;
  toggleLeadForm: (formId: string) => Promise<boolean>;
  deleteLeadForm: (formId: string) => Promise<boolean>;
  createCustomAutomation: (input: {
    nameFa: string;
    nameEn: string;
    triggerEvent: 'order.confirmed' | 'deal.won' | 'invoice.paid' | 'stock.low' | 'lead.captured';
    actionType: Exclude<AutomationActionType, 'builtin'>;
    targetModule: ModuleId;
    conditionLabelFa?: string;
    conditionLabelEn?: string;
    actionLabelFa?: string;
    actionLabelEn?: string;
    actionConfig: Record<string, unknown>;
  }) => Promise<boolean>;
  updateCustomAutomation: (
    ruleId: string,
    patch: {
      nameFa?: string;
      nameEn?: string;
      triggerEvent?: 'order.confirmed' | 'deal.won' | 'invoice.paid' | 'stock.low' | 'lead.captured';
      actionType?: Exclude<AutomationActionType, 'builtin'>;
      targetModule?: ModuleId;
      conditionLabelFa?: string;
      conditionLabelEn?: string;
      actionLabelFa?: string;
      actionLabelEn?: string;
      actionConfig?: Record<string, unknown>;
    },
  ) => Promise<boolean>;
  deleteAutomation: (ruleId: string) => Promise<boolean>;
  testRunAutomation: (ruleId: string) => Promise<boolean>;
  issueMemberResetLink: (membershipId: string) => Promise<PasswordResetLinkResult>;
  adminIssueResetLink: (userId: string) => Promise<PasswordResetLinkResult>;
  requestPasswordReset: (email: string) => Promise<void>;
  inspectResetToken: (resetToken: string) => Promise<ResetTokenInspection>;
  completePasswordReset: (resetToken: string, newPassword: string) => Promise<void>;
  fetchPublicLeadForm: (slug: string) => Promise<PublicLeadFormDetails>;
  submitPublicLeadForm: (
    slug: string,
    input: {
      name: string;
      company?: string;
      email: string;
      phone?: string;
      city?: string;
      notes?: string;
    },
  ) => Promise<void>;
  exportCsvResource: (
    resource:
      | 'parties'
      | 'catalog'
      | 'orders'
      | 'invoices'
      | 'vendor_bills'
      | 'expenses'
      | 'ledger',
  ) => Promise<{ blob: Blob; filename: string }>;
  importCsvResource: (
    resource: 'parties' | 'catalog',
    csvText: string,
  ) => Promise<CsvImportResult>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  // Keep auth token strictly in memory (never in localStorage or sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [publicPlatformConfig, setPublicPlatformConfig] =
    useState<PublicPlatformConfig | null>(null);
  const [languages, setLanguages] = useState<PlatformLanguage[]>(
    DEFAULT_PLATFORM_LANGUAGES,
  );
  const [state, setState] = useState<WorkspaceState>(() =>
    createInitialWorkspaceState(),
  );
  const [stateVersion, setStateVersion] = useState(0);
  const [authLocale, setAuthLocaleState] = useState<Locale>(() => {
    try {
      const urlLang = new URLSearchParams(window.location.search)
        .get('lang')
        ?.trim()
        .toLowerCase();
      if (urlLang === 'fa' || urlLang === 'en') {
        return urlLang;
      }
      const saved = window.localStorage.getItem('brandyar_auth_locale');
      if (saved && saved.trim()) {
        return saved.trim().toLowerCase() as Locale;
      }
      return detectBrowserRegionAndLocale().locale;
    } catch {
      return 'en';
    }
  });
  const setAuthLocale = useCallback((nextLocale: Locale) => {
    const normalized = nextLocale.trim().toLowerCase() as Locale;
    setAuthLocaleState(normalized);
    try {
      window.localStorage.setItem('brandyar_auth_locale', normalized);
    } catch {
      // ignore storage errors in restricted iframes
    }
  }, []);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [sessionRestoring, setSessionRestoring] = useState(true);
  const [actionError, setActionError] = useState<string | null>(null);
  const [lastCascade, setLastCascade] = useState<CascadeNotice | null>(null);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);

  const activeLocale = token ? state.config.locale : authLocale;

  useEffect(() => {
    const dir = getLocaleDirection(activeLocale);
    document.documentElement.lang = activeLocale;
    document.documentElement.dir = dir;
  }, [activeLocale, languages]);

  useEffect(() => {
    apiRequest<PublicPlatformConfig>('/api/auth/platform-config')
      .then((cfg) => setPublicPlatformConfig(cfg))
      .catch(() => undefined);

    apiRequest<{ languages: PlatformLanguage[] }>('/api/i18n/languages')
      .then((res) => {
        if (res.languages?.length > 0) {
          registerPlatformLanguages(res.languages);
          setLanguages(res.languages);
          setAuthLocaleState((prev) => {
            if (res.languages.some((l) => l.code === prev)) return prev;
            const fallback = (res.languages[0]?.code ?? 'fa') as Locale;
            try {
              window.localStorage.setItem('brandyar_auth_locale', fallback);
            } catch {
              // ignore
            }
            return fallback;
          });
        }
      })
      .catch(() => undefined);

    // Restore authenticated session automatically from HttpOnly cookie on page reload
    let active = true;
    apiRequest<AuthResponse>('/api/auth/session')
      .then((res) => {
        if (!active) return;
        if (!res || !res.token || !res.user || !res.state || !res.state.config) {
          return;
        }
        setToken(res.token);
        setUser(res.user);
        setWorkspaces(Array.isArray(res.workspaces) ? res.workspaces : []);
        setState(res.state);
        setStateVersion((v) => v + 1);
      })
      .catch(() => {
        // No active session cookie — stay logged out cleanly
      })
      .finally(() => {
        if (active) setSessionRestoring(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const isCloudPanelLocked = Boolean(
    user &&
      !user.isPlatformAdmin &&
      !publicPlatformConfig?.isDesktop &&
      user.subscription &&
      !user.subscription.hasCloudPanelAccess,
  );

  const refreshUnreadCount = useCallback(async () => {
    if (!token || isCloudPanelLocked) {
      setUnreadNotificationCount(0);
      return;
    }
    try {
      const res = await apiRequest<{ unreadCount: number }>(
        '/api/workspace/notifications/unread-count',
        { token },
      );
      setUnreadNotificationCount(res.unreadCount ?? 0);
    } catch {
      // ignore transient polling errors
    }
  }, [token, isCloudPanelLocked]);

  useEffect(() => {
    if (!token || isCloudPanelLocked) {
      setUnreadNotificationCount(0);
      return;
    }
    void refreshUnreadCount();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshUnreadCount();
      }
    }, 30000);
    return () => window.clearInterval(timer);
  }, [token, stateVersion, isCloudPanelLocked, refreshUnreadCount]);

  const hasPermission = useCallback(
    (permission: PermissionKey) => {
      if (!user) return false;
      return user.permissions.includes(permission);
    },
    [user],
  );

  const applyValidState = useCallback((next: WorkspaceState | undefined | null) => {
    if (next && typeof next === 'object' && next.config && typeof next.config === 'object') {
      setState(next);
      if (next.config.locale) {
        setAuthLocale(next.config.locale);
      }
      setStateVersion((v) => v + 1);
      return true;
    }
    return false;
  }, [setAuthLocale]);

  const refreshWorkspaceSession = useCallback(async () => {
    if (!token) return;
    try {
      const res = await apiRequest<{
        user?: AuthUser;
        workspaces?: WorkspaceSummary[];
        state?: WorkspaceState;
      }>('/api/workspace', { token });
      if (res?.user) setUser(res.user);
      if (Array.isArray(res?.workspaces)) setWorkspaces(res.workspaces);
      if (res?.state) applyValidState(res.state);
    } catch {
      // Ignore background refresh error
    }
  }, [token, applyValidState]);

  const lastLocalMutationAtRef = useRef<number>(0);

  const runMutation = async (
    path: string,
    method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    body?: unknown,
  ): Promise<boolean> => {
    if (!token) return false;
    setActionError(null);
    lastLocalMutationAtRef.current = Date.now();
    try {
      const res = await apiRequest<MutationResponse>(path, {
        method,
        token,
        body,
      });
      lastLocalMutationAtRef.current = Date.now();
      applyValidState(res?.state);
      if (res?.cascade) {
        setLastCascade(res.cascade);
      }
      return true;
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Operation failed.',
      );
      return false;
    }
  };

  // Real-time multi-user sync via authenticated SSE (/api/workspace/events).
  // Works seamlessly in Cloud, Desktop Offline, and Desktop Office LAN without manual page refresh.
  useEffect(() => {
    if (!token || isCloudPanelLocked) return;

    let disposed = false;
    let activeController: AbortController | null = null;
    let reconnectTimer: number | null = null;
    let debounceTimer: number | null = null;
    let retryDelayMs = 2000;
    let hasConnectedOnce = false;
    const currentUserId = user?.id ?? null;

    const scheduleRefresh = () => {
      if (disposed) return;
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        if (!disposed) {
          void refreshWorkspaceSession();
          void refreshUnreadCount();
        }
      }, 250);
    };

    const connectStream = async () => {
      if (disposed) return;
      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;

      try {
        const res = await fetch('/api/workspace/events', {
          method: 'GET',
          headers: {
            Accept: 'text/event-stream',
            Authorization: `Bearer ${token}`,
            'X-Requested-With': 'BrandYar-OS',
          },
          credentials: 'include',
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          throw new Error(`SSE status ${res.status}`);
        }

        const isReconnect = hasConnectedOnce;
        hasConnectedOnce = true;
        retryDelayMs = 2000;
        if (isReconnect) {
          scheduleRefresh();
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!disposed) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';

          for (const frame of frames) {
            if (!frame.trim() || frame.startsWith(':')) continue;
            let eventName = 'message';
            let dataRaw = '';
            for (const line of frame.split('\n')) {
              if (line.startsWith('event:')) {
                eventName = line.slice(6).trim();
              } else if (line.startsWith('data:')) {
                dataRaw += line.slice(5).trim();
              }
            }
            if (eventName === 'workspace.updated' && dataRaw) {
              try {
                const payload = JSON.parse(dataRaw) as {
                  actorUserId?: string | null;
                };
                const justMutatedLocally =
                  payload.actorUserId &&
                  currentUserId &&
                  payload.actorUserId === currentUserId &&
                  Date.now() - lastLocalMutationAtRef.current < 1200;
                if (!justMutatedLocally) {
                  scheduleRefresh();
                }
              } catch {
                scheduleRefresh();
              }
            }
          }
        }
      } catch {
        // Network drop or server restart — reconnect with backoff below
      }

      if (!disposed) {
        reconnectTimer = window.setTimeout(() => {
          retryDelayMs = Math.min(15_000, Math.round(retryDelayMs * 1.7));
          void connectStream();
        }, retryDelayMs);
      }
    };

    const handleVisibilityOrOnline = () => {
      if (document.visibilityState === 'visible') {
        scheduleRefresh();
      }
    };

    window.addEventListener('online', handleVisibilityOrOnline);
    document.addEventListener('visibilitychange', handleVisibilityOrOnline);
    void connectStream();

    return () => {
      disposed = true;
      activeController?.abort();
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      window.removeEventListener('online', handleVisibilityOrOnline);
      document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
    };
  }, [
    token,
    user?.id,
    state.config.id,
    isCloudPanelLocked,
    refreshWorkspaceSession,
    refreshUnreadCount,
  ]);

  const register = async (input: RegisterInput) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await apiRequest<AuthResponse>('/api/auth/register', {
        method: 'POST',
        body: input,
      });
      if (!res?.token || !res?.user || !res?.state?.config) {
        throw new Error('Unexpected registration response from server.');
      }
      setToken(res.token);
      setUser(res.user);
      setWorkspaces(Array.isArray(res.workspaces) ? res.workspaces : []);
      applyValidState(res.state);
      setLastCascade(null);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const login = async (input: LoginInput) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await apiRequest<AuthResponse>('/api/auth/login', {
        method: 'POST',
        body: input,
      });
      if (!res?.token || !res?.user || !res?.state?.config) {
        throw new Error('Unexpected sign-in response from server.');
      }
      setToken(res.token);
      setUser(res.user);
      setWorkspaces(Array.isArray(res.workspaces) ? res.workspaces : []);
      applyValidState(res.state);
      setLastCascade(null);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const inspectInvite = useCallback(async (inviteToken: string) => {
    return apiRequest<InviteInspection>(
      `/api/auth/invite/${encodeURIComponent(inviteToken.trim())}`,
    );
  }, []);

  const acceptInvite = async (input: AcceptInviteInput) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await apiRequest<AuthResponse>('/api/auth/accept-invite', {
        method: 'POST',
        body: input,
      });
      if (!res?.token || !res?.user || !res?.state?.config) {
        throw new Error('Unexpected invitation response from server.');
      }
      setToken(res.token);
      setUser(res.user);
      setWorkspaces(Array.isArray(res.workspaces) ? res.workspaces : []);
      applyValidState(res.state);
      setLastCascade(null);
      if (window.location.search.includes('invite=')) {
        window.history.replaceState({}, '', window.location.pathname);
      }
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to accept invitation.',
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const logout = async () => {
    if (state.config?.locale) {
      setAuthLocale(state.config.locale);
    }
    if (token) {
      await apiRequest('/api/auth/logout', { method: 'POST', token }).catch(
        () => undefined,
      );
    }
    setToken(null);
    setUser(null);
    setWorkspaces([]);
    setLastCascade(null);
    setActionError(null);
  };

  const switchWorkspace = async (workspaceId: string) => {
    if (!token || workspaceId === state.config.id) return;
    setActionError(null);
    try {
      const res = await apiRequest<SwitchWorkspaceResponse>(
        '/api/workspaces/switch',
        {
          method: 'POST',
          token,
          body: { workspaceId },
        },
      );
      if (res?.user) setUser(res.user);
      if (Array.isArray(res?.workspaces)) setWorkspaces(res.workspaces);
      applyValidState(res?.state);
      setLastCascade(null);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to switch workspace.',
      );
    }
  };

  const createWorkspace = async (input: CreateWorkspaceInput): Promise<boolean> => {
    if (!token) return false;
    setActionError(null);
    try {
      const res = await apiRequest<SwitchWorkspaceResponse>('/api/workspaces', {
        method: 'POST',
        token,
        body: input,
      });
      if (res?.user) setUser(res.user);
      if (Array.isArray(res?.workspaces)) setWorkspaces(res.workspaces);
      applyValidState(res?.state);
      setLastCascade(null);
      return true;
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to create workspace.',
      );
      return false;
    }
  };

  const fetchGovernance = useCallback(async () => {
    if (!token) throw new Error('Not authenticated.');
    return apiRequest<WorkspaceGovernance>('/api/workspace/governance', {
      token,
    });
  }, [token]);

  const createInvitation = async (input: {
    email: string;
    role: WorkspaceRole;
    dataScope?: DataVisibilityScope;
    createEmployee?: boolean;
    employeeName?: string;
    employeeRoleTitle?: string;
    departmentId?: string | null;
    customRoleId?: string | null;
  }) => {
    if (!token) throw new Error('Not authenticated.');
    const res = await apiRequest<{
      inviteToken: string;
      inviteEmail: string;
      inviteRole: WorkspaceRole;
      emailDelivered?: boolean;
      governance: WorkspaceGovernance;
      state?: WorkspaceState;
    }>('/api/workspace/invitations', {
      method: 'POST',
      token,
      body: input,
    });
    if (res.state) applyValidState(res.state);
    return res;
  };

  const createDirectMember = async (input: {
    fullName: string;
    email: string;
    password: string;
    role: WorkspaceRole;
    dataScope?: DataVisibilityScope;
    createEmployee?: boolean;
    employeeRoleTitle?: string;
    departmentId?: string | null;
    customRoleId?: string | null;
  }) => {
    if (!token) throw new Error('Not authenticated.');
    const res = await apiRequest<{
      member: {
        id: string;
        email: string;
        fullName: string;
        role: WorkspaceRole;
      };
      governance: WorkspaceGovernance;
      state?: WorkspaceState;
    }>('/api/workspace/members/direct', {
      method: 'POST',
      token,
      body: input,
    });
    if (res.state) applyValidState(res.state);
    return res;
  };

  const revokeInvitation = async (invitationId: string) => {
    if (!token) throw new Error('Not authenticated.');
    const res = await apiRequest<{
      governance: WorkspaceGovernance;
      state?: WorkspaceState;
    }>(`/api/workspace/invitations/${invitationId}`, { method: 'DELETE', token });
    if (res.state) applyValidState(res.state);
    return res.governance;
  };

  const updateInvitation = async (
    invitationId: string,
    patch: {
      role?: WorkspaceRole;
      dataScope?: DataVisibilityScope;
    },
  ) => {
    if (!token) throw new Error('Not authenticated.');
    const res = await apiRequest<{
      governance: WorkspaceGovernance;
      state?: WorkspaceState;
    }>(`/api/workspace/invitations/${invitationId}`, {
      method: 'PATCH',
      token,
      body: patch,
    });
    if (res.state) applyValidState(res.state);
    return res.governance;
  };

  const updateMember = async (
    membershipId: string,
    patch: {
      fullName?: string;
      role?: WorkspaceRole;
      status?: 'active' | 'suspended';
      dataScope?: DataVisibilityScope;
      employeeRoleTitle?: string;
      departmentId?: string | null;
      customRoleId?: string | null;
    },
  ) => {
    if (!token) throw new Error('Not authenticated.');
    const res = await apiRequest<{
      governance: WorkspaceGovernance;
      state?: WorkspaceState;
    }>(`/api/workspace/members/${membershipId}`, {
      method: 'PATCH',
      token,
      body: patch,
    });
    if (res.state) applyValidState(res.state);
    void refreshWorkspaceSession();
    return res.governance;
  };

  const removeMember = async (membershipId: string) => {
    if (!token) throw new Error('Not authenticated.');
    const res = await apiRequest<{
      governance: WorkspaceGovernance;
      state?: WorkspaceState;
    }>(`/api/workspace/members/${membershipId}`, { method: 'DELETE', token });
    if (res.state) applyValidState(res.state);
    return res.governance;
  };

  const syncMemberToHr = async (
    membershipId: string,
    input?: {
      roleTitle?: string;
      departmentId?: string | null;
      customRoleId?: string | null;
    },
  ) => {
    if (!token) throw new Error('Not authenticated.');
    const res = await apiRequest<{
      governance: WorkspaceGovernance;
      state?: WorkspaceState;
    }>(`/api/workspace/members/${encodeURIComponent(membershipId)}/sync-hr`, {
      method: 'POST',
      token,
      body: input ?? {},
    });
    if (res.state) applyValidState(res.state);
    return res.governance;
  };

  const fetchApiKeys = useCallback(async () => {
    if (!token) throw new Error('Not authenticated.');
    return apiRequest<{
      apiKeys: ApiKeySummary[];
      availableScopes: PermissionKey[];
    }>('/api/workspace/api-keys', { token });
  }, [token]);

  const createApiKey = async (input: {
    name: string;
    scopes: PermissionKey[];
    expiresInDays?: number | null;
    rateLimitPerMin?: number;
    allowSensitiveActions?: boolean;
  }) => {
    if (!token) throw new Error('Not authenticated.');
    return apiRequest<CreateApiKeyResult>('/api/workspace/api-keys', {
      method: 'POST',
      token,
      body: input,
    });
  };

  const revokeApiKey = async (keyId: string) => {
    if (!token) throw new Error('Not authenticated.');
    const res = await apiRequest<{ apiKeys: ApiKeySummary[] }>(
      `/api/workspace/api-keys/${encodeURIComponent(keyId)}`,
      { method: 'DELETE', token },
    );
    return res.apiKeys;
  };

  const fetchPlatformOverview = useCallback(async () => {
    if (!token) throw new Error('Not authenticated.');
    return apiRequest<PlatformOverview>('/api/platform/overview', { token });
  }, [token]);

  const fetchPlatformReadiness = useCallback(async () => {
    if (!token) throw new Error('Not authenticated.');
    return apiRequest<PlatformReadinessReport>('/api/platform/readiness', {
      token,
    });
  }, [token]);

  const updatePlatformSettings = async (
    patch: Partial<PlatformOverview['settings']>,
  ) => {
    if (!token) throw new Error('Not authenticated.');
    const overview = await apiRequest<PlatformOverview>('/api/platform/settings', {
      method: 'PATCH',
      token,
      body: patch,
    });
    setPublicPlatformConfig((prev) =>
      prev
        ? {
            ...prev,
            instanceName: {
              fa: overview.settings.instanceNameFa,
              en: overview.settings.instanceNameEn,
            },
            deploymentMode: overview.settings.deploymentMode,
            allowPublicRegistration: overview.settings.allowPublicRegistration,
            inviteDeliveryMode: overview.settings.inviteDeliveryMode,
          }
        : null,
    );
    return overview;
  };

  const adminUpdateUser = async (
    userId: string,
    patch: {
      fullName?: string;
      status?: 'active' | 'suspended';
      isPlatformAdmin?: boolean;
      subscriptionPlan?: SubscriptionPlan;
      subscriptionStatus?: SubscriptionStatus;
      subscriptionExpiresAt?: string | null;
      desktopOnlineAccess?: boolean;
      maxSeatsOverride?: number | null;
      subscriptionNotes?: string | null;
    },
  ) => {
    if (!token) throw new Error('Not authenticated.');
    return apiRequest<PlatformOverview>(`/api/platform/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      token,
      body: patch,
    });
  };

  const adminCreateUser = async (input: {
    fullName: string;
    email: string;
    password: string;
    organizationName?: string;
    workspaceName?: string;
    preset?: 'iran' | 'global';
    includeDemoData?: boolean;
    isPlatformAdmin?: boolean;
    subscriptionPlan?: SubscriptionPlan;
    subscriptionStatus?: SubscriptionStatus;
    subscriptionExpiresAt?: string | null;
    desktopOnlineAccess?: boolean;
    maxSeatsOverride?: number | null;
    subscriptionNotes?: string | null;
  }) => {
    if (!token) throw new Error('Not authenticated.');
    return apiRequest<PlatformOverview>('/api/platform/users', {
      method: 'POST',
      token,
      body: input,
    });
  };

  const adminUpdateOrganizationSubscription = async (
    orgId: string,
    patch: {
      status?: 'active' | 'suspended';
      subscriptionPlan?: SubscriptionPlan;
      subscriptionStatus?: SubscriptionStatus;
      subscriptionExpiresAt?: string | null;
      maxSeats?: number;
      applyToMembers?: boolean;
    },
  ) => {
    if (!token) throw new Error('Not authenticated.');
    return apiRequest<PlatformOverview>(
      `/api/platform/organizations/${encodeURIComponent(orgId)}/subscription`,
      {
        method: 'PATCH',
        token,
        body: patch,
      },
    );
  };

  const updateCurrentUserSubscription = useCallback(
    (subscription: UserSubscriptionSummary) => {
      setUser((prev) => (prev ? { ...prev, subscription } : prev));
    },
    [],
  );

  const activateCloudTrial = useCallback(async (): Promise<boolean> => {
    if (!token) return false;
    setActionError(null);
    try {
      const res = await apiActivateCloudTrial(token);
      if (res?.subscription) {
        setUser((prev) => (prev ? { ...prev, subscription: res.subscription } : prev));
      }
      if (Array.isArray(res?.workspaces)) {
        setWorkspaces(res.workspaces);
      }
      if (res?.state) {
        applyValidState(res.state);
      }
      return true;
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Failed to activate 30-day free trial.',
      );
      return false;
    }
  }, [token, applyValidState]);

  const adminProvisionOrganization = async (input: {
    organizationName: string;
    workspaceName: string;
    ownerEmail: string;
    preset: 'iran' | 'global';
    includeDemoData?: boolean;
  }) => {
    if (!token) throw new Error('Not authenticated.');
    return apiRequest<{
      inviteToken: string;
      ownerEmail: string;
      overview: PlatformOverview;
    }>('/api/platform/organizations', {
      method: 'POST',
      token,
      body: input,
    });
  };

  const syncRuntimeLanguages = useCallback((allLangs: PlatformLanguage[]) => {
    const enabled = allLangs.filter((l) => l.enabled);
    if (enabled.length > 0) {
      registerPlatformLanguages(enabled);
      setLanguages(enabled);
    }
  }, []);

  const fetchAdminLanguages = useCallback(async () => {
    if (!token) throw new Error('Not authenticated.');
    const res = await apiRequest<{ languages: PlatformLanguage[] }>(
      '/api/platform/languages',
      { token },
    );
    syncRuntimeLanguages(res.languages);
    return res.languages;
  }, [token, syncRuntimeLanguages]);

  const createPlatformLanguage = async (input: {
    code: string;
    nameNative: string;
    nameEn: string;
    direction: TextDirection;
    defaultCalendar: CalendarSystem;
    enabled?: boolean;
    translations?: Record<string, string>;
  }) => {
    if (!token) throw new Error('Not authenticated.');
    const res = await apiRequest<{ languages: PlatformLanguage[] }>(
      '/api/platform/languages',
      { method: 'POST', token, body: input },
    );
    syncRuntimeLanguages(res.languages);
    return res.languages;
  };

  const updatePlatformLanguage = async (
    code: string,
    patch: {
      nameNative?: string;
      nameEn?: string;
      direction?: TextDirection;
      defaultCalendar?: CalendarSystem;
      enabled?: boolean;
      translations?: Record<string, string>;
    },
  ) => {
    if (!token) throw new Error('Not authenticated.');
    const res = await apiRequest<{ languages: PlatformLanguage[] }>(
      `/api/platform/languages/${encodeURIComponent(code)}`,
      { method: 'PATCH', token, body: patch },
    );
    syncRuntimeLanguages(res.languages);
    return res.languages;
  };

  const deletePlatformLanguage = async (code: string) => {
    if (!token) throw new Error('Not authenticated.');
    const res = await apiRequest<{ languages: PlatformLanguage[] }>(
      `/api/platform/languages/${encodeURIComponent(code)}`,
      { method: 'DELETE', token },
    );
    syncRuntimeLanguages(res.languages);
    return res.languages;
  };

  const fetchActiveSessions = useCallback(
    async (page = 1, pageSize = 6) => {
      if (!token) throw new Error('Not authenticated.');
      const qs = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });
      return apiRequest<PaginatedSessionsResponse>(
        `/api/account/sessions?${qs.toString()}`,
        { token },
      );
    },
    [token],
  );

  const revokeSessionById = async (
    sessionId: string,
    page = 1,
    pageSize = 6,
  ) => {
    if (!token) throw new Error('Not authenticated.');
    const qs = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
    });
    const res = await apiRequest<
      PaginatedSessionsResponse & { revokedCurrent: boolean }
    >(`/api/account/sessions/${encodeURIComponent(sessionId)}?${qs.toString()}`, {
      method: 'DELETE',
      token,
    });
    if (res.revokedCurrent) {
      setToken(null);
      setUser(null);
      setWorkspaces([]);
      setLastCascade(null);
      setActionError(null);
      return { sessions: [], total: 0, page: 1, pageSize, totalPages: 1 };
    }
    return {
      sessions: res.sessions,
      total: res.total,
      page: res.page,
      pageSize: res.pageSize,
      totalPages: res.totalPages,
    };
  };

  const revokeOtherSessions = async () => {
    if (!token) throw new Error('Not authenticated.');
    return apiRequest<PaginatedSessionsResponse>(
      '/api/account/sessions/revoke-others',
      { method: 'POST', token },
    );
  };

  const changePassword = async (input: {
    currentPassword: string;
    newPassword: string;
    revokeOtherSessions: boolean;
  }) => {
    if (!token) throw new Error('Not authenticated.');
    return apiRequest<PaginatedSessionsResponse>(
      '/api/account/change-password',
      { method: 'POST', token, body: input },
    );
  };

  const searchGlobal = useCallback(
    async (query: string) => {
      if (!token || !query.trim()) return [];
      const res = await apiRequest<{ results: GlobalSearchResult[] }>(
        `/api/workspace/search?q=${encodeURIComponent(query.trim())}`,
        { token },
      );
      return res.results;
    },
    [token],
  );

  const queryRecords = useCallback(
    async <T,>(
      resource: PaginatedResource,
      params: RecordQueryParams = {},
      signal?: AbortSignal,
    ): Promise<PaginatedResponse<T>> => {
      if (!token) {
        return {
          items: [],
          page: params.page ?? 1,
          pageSize: params.pageSize ?? 10,
          total: 0,
          totalPages: 1,
        };
      }
      const qs = new URLSearchParams();
      if (params.page !== undefined) qs.set('page', String(params.page));
      if (params.pageSize !== undefined) qs.set('pageSize', String(params.pageSize));
      if (params.q && params.q.trim()) qs.set('q', params.q.trim());
      if (params.status && params.status !== 'all') qs.set('status', params.status);
      if (params.role && params.role !== 'all') qs.set('role', params.role);
      if (params.type && params.type !== 'all') qs.set('type', params.type);
      if (params.itemType && params.itemType !== 'all') qs.set('itemType', params.itemType);
      if (params.categoryId && params.categoryId !== 'all') qs.set('categoryId', params.categoryId);
      if (params.warehouseId && params.warehouseId !== 'all') qs.set('warehouseId', params.warehouseId);
      if (params.movementType && params.movementType !== 'all') qs.set('movementType', params.movementType);
      if (params.projectId && params.projectId !== 'all') qs.set('projectId', params.projectId);
      if (params.partyId && params.partyId !== 'all') qs.set('partyId', params.partyId);
      if (params.folderId && params.folderId !== 'all') qs.set('folderId', params.folderId);
      if (params.linkedEntityType && params.linkedEntityType !== 'all') {
        qs.set('linkedEntityType', params.linkedEntityType);
      }
      if (params.linkedEntityId) qs.set('linkedEntityId', params.linkedEntityId);
      if (params.ownerUserId && params.ownerUserId !== 'all') {
        qs.set('ownerUserId', params.ownerUserId);
      }
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      return apiRequest<PaginatedResponse<T>>(
        `/api/workspace/records/${resource}${suffix}`,
        { token, signal },
      );
    },
    [token],
  );

  const isModuleEnabled = (id: ModuleId) =>
    state.modules.some((m) => m.id === id && m.enabled);

  const toggleModule = (id: ModuleId) => {
    void runMutation('/api/workspace/modules/toggle', 'POST', { moduleId: id });
  };

  const setLocale = (locale: Locale) => {
    setAuthLocale(locale);
    void runMutation('/api/workspace/settings', 'PATCH', { locale });
  };

  const setCalendar = (calendar: CalendarSystem) => {
    void runMutation('/api/workspace/settings', 'PATCH', { calendar });
  };

  const setCurrency = (currency: CurrencyCode) => {
    void runMutation('/api/workspace/settings', 'PATCH', { currency });
  };

  const setCountryPack = (countryPack: CountryPackId) => {
    void runMutation('/api/workspace/settings', 'PATCH', { countryPack });
  };

  const updateGeneralSettings = async (
    patch: WorkspaceGeneralSettingsPatch,
  ): Promise<boolean> => {
    const ok = await runMutation('/api/workspace/settings', 'PATCH', patch);
    if (ok && (patch.nameFa !== undefined || patch.nameEn !== undefined)) {
      void refreshWorkspaceSession();
    }
    return ok;
  };

  const applyMarketPreset = (preset: 'iran' | 'global') => {
    const patch =
      preset === 'iran'
        ? {
            locale: 'fa',
            calendar: 'jalali',
            currency: 'IRT',
            countryPack: 'pack-ir-essentials',
            fiscalYearStartFa: 'فروردین (۱۴۰۵)',
            fiscalYearStartEn: 'Farvardin (1405)',
          }
        : {
            locale: 'en',
            calendar: 'gregorian',
            currency: 'USD',
            countryPack: 'pack-global-standard',
            fiscalYearStartFa: 'ژانویه (۲۰۲۶)',
            fiscalYearStartEn: 'January (FY26)',
          };
    setAuthLocale(patch.locale as Locale);
    void runMutation('/api/workspace/settings', 'PATCH', patch);
  };

  const createParty = (input: CreatePartyInput) => {
    return runMutation('/api/workspace/parties', 'POST', input);
  };

  const updatePartyProfile = (partyId: string, patch: UpdatePartyPatch) => {
    void runMutation(`/api/workspace/parties/${partyId}`, 'PATCH', patch);
  };

  const addPartyNote = (partyId: string, input: AddPartyNoteInput) => {
    return runMutation(`/api/workspace/parties/${partyId}/notes`, 'POST', input);
  };

  const convertLeadToCustomer = (partyId: string) => {
    void runMutation(`/api/workspace/parties/${partyId}/convert`, 'POST');
  };

  const createDeal = (input: CreateDealInput) => {
    return runMutation('/api/workspace/deals', 'POST', input);
  };

  const updateDeal = (dealId: string, patch: UpdateDealPatch) => {
    void runMutation(`/api/workspace/deals/${dealId}`, 'PATCH', patch);
  };

  const deleteDeal = (dealId: string) => {
    void runMutation(`/api/workspace/deals/${dealId}`, 'DELETE');
  };

  const convertDealToOrder = (dealId: string) => {
    return runMutation(`/api/workspace/deals/${dealId}/convert-order`, 'POST');
  };

  const convertDealToProject = (dealId: string) => {
    return runMutation(`/api/workspace/deals/${dealId}/convert-project`, 'POST');
  };

  const convertDealToQuote = (dealId: string) => {
    return runMutation(`/api/workspace/deals/${dealId}/convert-quote`, 'POST');
  };

  const convertDealToContract = (dealId: string) => {
    return runMutation(`/api/workspace/deals/${dealId}/convert-contract`, 'POST');
  };

  const createContract = (input: {
    title: string;
    partyId: string;
    projectId?: string;
    dealId?: string;
    fileId?: string;
    status?: ContractStatus;
    billingCycle: ContractBillingCycle;
    totalUsd: number;
    startDate: string;
    endDate?: string;
    notes?: string;
    milestones?: Array<{ title: string; amountUsd: number; dueDate: string }>;
  }) => {
    return runMutation('/api/workspace/contracts', 'POST', input);
  };

  const updateContract = (
    contractId: string,
    patch: {
      title?: string;
      status?: ContractStatus;
      billingCycle?: ContractBillingCycle;
      projectId?: string | null;
      fileId?: string | null;
      endDate?: string | null;
      notes?: string | null;
    },
  ) => {
    return runMutation(`/api/workspace/contracts/${contractId}`, 'PATCH', patch);
  };

  const deleteContract = (contractId: string) => {
    return runMutation(`/api/workspace/contracts/${contractId}`, 'DELETE');
  };

  const addContractMilestone = (
    contractId: string,
    input: { title: string; amountUsd: number; dueDate: string },
  ) => {
    return runMutation(
      `/api/workspace/contracts/${contractId}/milestones`,
      'POST',
      input,
    );
  };

  const invoiceContractMilestone = (contractId: string, milestoneId: string) => {
    return runMutation(
      `/api/workspace/contracts/${contractId}/milestones/${milestoneId}/invoice`,
      'POST',
    );
  };

  const updateWorkspaceUiConfig = (patch: Partial<WorkspaceUiConfig>) => {
    return runMutation('/api/workspace/ui-config', 'PATCH', patch);
  };

  const applyBusinessMode = (mode: BusinessMode) => {
    return runMutation('/api/workspace/business-mode', 'POST', { mode });
  };

  useEffect(() => {
    registerWorkspaceLabelOverrides(
      token ? (state.config.uiConfig?.labelOverrides ?? {}) : {},
    );
  }, [token, state.config.uiConfig]);

  // Keep client-side currency formatter aligned with workspace live/custom FX rates
  setActiveExchangeRates(token ? state.config.fxRates : undefined);
  useEffect(() => {
    setActiveExchangeRates(token ? state.config.fxRates : undefined);
  }, [token, state.config.fxRates]);

  const createOrder = (input: CreateOrderInput) => {
    return runMutation('/api/workspace/orders', 'POST', {
      partyId: input.partyId,
      warehouseId: input.warehouseId,
      ownerUserId: input.ownerUserId,
      lines: input.lines.map((l) => ({
        itemId: l.itemId || undefined,
        description: l.description || undefined,
        quantity: l.quantity,
        unitPriceUsd: l.unitPriceUsd,
      })),
      confirmImmediately: input.confirmImmediately,
    });
  };

  const updateDraftOrder = (orderId: string, input: UpdateDraftOrderInput) => {
    return runMutation(`/api/workspace/orders/${orderId}`, 'PATCH', {
      partyId: input.partyId,
      warehouseId: input.warehouseId,
      ownerUserId: input.ownerUserId,
      lines: input.lines.map((l) => ({
        itemId: l.itemId || undefined,
        description: l.description || undefined,
        quantity: l.quantity,
        unitPriceUsd: l.unitPriceUsd,
      })),
    });
  };

  const confirmOrder = (orderId: string) => {
    void runMutation(`/api/workspace/orders/${orderId}/confirm`, 'POST');
  };

  const fulfillOrder = (orderId: string, trackingNote?: string) => {
    return runMutation(`/api/workspace/orders/${orderId}/fulfill`, 'POST', {
      trackingNote: trackingNote?.trim() || undefined,
    });
  };

  const markOrderPaid = (orderId: string) => {
    return runMutation(`/api/workspace/orders/${orderId}/pay`, 'POST');
  };

  const cancelOrder = (orderId: string) => {
    return runMutation(`/api/workspace/orders/${orderId}/cancel`, 'POST');
  };

  const returnOrder = (orderId: string, reason: string) => {
    return runMutation(`/api/workspace/orders/${orderId}/return`, 'POST', {
      reason,
    });
  };

  const createCatalogItem = (input: CreateCatalogItemInput) => {
    return runMutation('/api/workspace/catalog', 'POST', input);
  };

  const updateCatalogItem = (itemId: string, patch: UpdateCatalogItemInput) => {
    return runMutation(`/api/workspace/catalog/${itemId}`, 'PATCH', patch);
  };

  const deleteCatalogItem = (itemId: string) => {
    return runMutation(`/api/workspace/catalog/${itemId}`, 'DELETE');
  };

  const bulkCatalogAction = (input: BulkCatalogActionInput) => {
    return runMutation('/api/workspace/catalog/bulk', 'POST', input);
  };

  const createCategory = (input: { nameFa: string; nameEn: string; slug?: string }) => {
    return runMutation('/api/workspace/inventory/categories', 'POST', input);
  };

  const updateCategory = (
    categoryId: string,
    input: { nameFa?: string; nameEn?: string; slug?: string },
  ) => {
    return runMutation(`/api/workspace/inventory/categories/${categoryId}`, 'PATCH', input);
  };

  const deleteCategory = (categoryId: string) => {
    return runMutation(`/api/workspace/inventory/categories/${categoryId}`, 'DELETE');
  };

  const createProductVariant = (itemId: string, input: CreateProductVariantInput) => {
    return runMutation(`/api/workspace/catalog/${itemId}/variants`, 'POST', input);
  };

  const deleteProductVariant = (itemId: string, variantId: string) => {
    return runMutation(`/api/workspace/catalog/${itemId}/variants/${variantId}`, 'DELETE');
  };

  const syncProductVariantMatrix = (
    itemId: string,
    input: {
      warehouseId?: string;
      deleteRemoved?: boolean;
      variants: Array<{
        id?: string;
        sku: string;
        barcode?: string;
        nameFa: string;
        nameEn: string;
        attributes: Record<string, string>;
        priceDeltaUsd: number;
        costPriceUsd: number;
        stockOnHand?: number;
      }>;
    },
  ) => {
    return runMutation(`/api/workspace/catalog/${itemId}/variants/matrix`, 'PUT', input);
  };

  const createWarehouse = (input: CreateWarehouseInput) => {
    return runMutation('/api/workspace/inventory/warehouses', 'POST', input);
  };

  const recordStockMovement = (input: RecordStockMovementInput) => {
    return runMutation('/api/workspace/inventory/movements', 'POST', input);
  };

  const createPurchaseOrder = (input: CreatePurchaseOrderInput) => {
    return runMutation('/api/workspace/procurement/purchase-orders', 'POST', input);
  };

  const updatePurchaseOrderStatus = (
    poId: string,
    status: Extract<PurchaseOrderStatus, 'ordered' | 'cancelled'>,
  ) => {
    return runMutation(`/api/workspace/procurement/purchase-orders/${poId}/status`, 'PATCH', {
      status,
    });
  };

  const receivePurchaseOrder = (poId: string, input: ReceivePurchaseOrderInput = {}) => {
    return runMutation(`/api/workspace/procurement/purchase-orders/${poId}/receive`, 'POST', input);
  };

  const createVendorBill = (input: CreateVendorBillInput) => {
    return runMutation('/api/workspace/finance/vendor-bills', 'POST', input);
  };

  const recordVendorBillPayment = (
    billId: string,
    input: RecordPartialPaymentInput,
  ) => {
    return runMutation(`/api/workspace/finance/vendor-bills/${billId}/payments`, 'POST', input);
  };

  const restockItem = (itemId: string, amount = 5) => {
    void runMutation(`/api/workspace/inventory/${itemId}/restock`, 'POST', {
      amount,
    });
  };

  const createProject = (input: CreateProjectInput) => {
    return runMutation('/api/workspace/projects', 'POST', input);
  };

  const updateProject = (
    projectId: string,
    patch: {
      titleFa?: string;
      titleEn?: string;
      partyId?: string | null;
      status?: 'planning' | 'active' | 'completed';
      hourlyRateUsd?: number;
      description?: string;
    },
  ) => {
    return runMutation(
      `/api/workspace/projects/${encodeURIComponent(projectId)}`,
      'PATCH',
      patch,
    );
  };

  const createTask = (projectId: string, input: CreateTaskInput) => {
    return runMutation(`/api/workspace/projects/${projectId}/tasks`, 'POST', input);
  };

  const updateTaskStatus = (
    projectId: string,
    taskId: string,
    status: TaskStatus,
  ) => {
    void runMutation(
      `/api/workspace/projects/${projectId}/tasks/${taskId}`,
      'PATCH',
      { status },
    );
  };

  const updateTask = (
    projectId: string,
    taskId: string,
    patch: UpdateTaskPatch,
  ) => {
    return runMutation(
      `/api/workspace/projects/${projectId}/tasks/${taskId}`,
      'PATCH',
      patch,
    );
  };

  const deleteTask = (projectId: string, taskId: string) => {
    return runMutation(
      `/api/workspace/projects/${projectId}/tasks/${taskId}`,
      'DELETE',
    );
  };

  const createSubtask = (projectId: string, taskId: string, title: string) => {
    return runMutation(
      `/api/workspace/projects/${projectId}/tasks/${taskId}/subtasks`,
      'POST',
      { title },
    );
  };

  const toggleSubtask = (subtaskId: string, completed: boolean) => {
    void runMutation(`/api/workspace/subtasks/${subtaskId}`, 'PATCH', {
      completed,
    });
  };

  const deleteSubtask = (subtaskId: string) => {
    void runMutation(`/api/workspace/subtasks/${subtaskId}`, 'DELETE');
  };

  const startTimer = (input: StartTimerInput) => {
    return runMutation('/api/workspace/time-entries/start', 'POST', input);
  };

  const stopTimer = (entryId: string) => {
    return runMutation(`/api/workspace/time-entries/${entryId}/stop`, 'POST');
  };

  const logManualTime = (input: ManualTimeInput) => {
    return runMutation('/api/workspace/time-entries', 'POST', input);
  };

  const deleteTimeEntry = (entryId: string) => {
    void runMutation(`/api/workspace/time-entries/${entryId}`, 'DELETE');
  };

  const invoiceProjectTime = (projectId: string, entryIds?: string[]) => {
    return runMutation(
      `/api/workspace/projects/${projectId}/invoice-time`,
      'POST',
      entryIds ? { entryIds } : {},
    );
  };

  const completeProject = (projectId: string) => {
    void runMutation(`/api/workspace/projects/${projectId}/complete`, 'POST');
  };

  const recordInvoicePayment = (invoiceId: string) => {
    void runMutation(`/api/workspace/invoices/${invoiceId}/pay`, 'POST');
  };

  const recordPartialPayment = (
    invoiceId: string,
    input: RecordPartialPaymentInput,
  ) => {
    return runMutation(
      `/api/workspace/invoices/${invoiceId}/payments`,
      'POST',
      input,
    );
  };

  const createLedgerAccount = (input: CreateLedgerAccountInput) => {
    return runMutation('/api/workspace/finance/accounts', 'POST', input);
  };

  const createQuote = (input: CreateQuoteInput) => {
    return runMutation('/api/workspace/finance/quotes', 'POST', input);
  };

  const createManualInvoice = (input: {
    partyId: string;
    ownerUserId?: string | null;
    lines: Array<{
      description: string;
      quantity: number;
      unitPriceUsd: number;
      itemId?: string;
    }>;
    dueDate?: string;
    notes?: string;
    markPaidImmediately?: boolean;
  }) => {
    return runMutation('/api/workspace/finance/invoices', 'POST', input);
  };

  const createWorkspaceTask = (input: {
    title: string;
    description?: string;
    taskType?: WorkspaceTaskType;
    status?: TaskStatus;
    priority?: TaskPriority;
    entityType?: WorkspaceTaskEntityType;
    entityId?: string | null;
    assigneeUserId?: string | null;
    estimatedMinutes?: number;
    dueAt?: string | null;
  }) => {
    return runMutation('/api/workspace/tasks', 'POST', input);
  };

  const updateWorkspaceTask = (
    taskId: string,
    patch: {
      title?: string;
      description?: string | null;
      taskType?: WorkspaceTaskType;
      status?: TaskStatus;
      priority?: TaskPriority;
      entityType?: WorkspaceTaskEntityType;
      entityId?: string | null;
      assigneeUserId?: string | null;
      estimatedMinutes?: number;
      dueAt?: string | null;
      outcomeNote?: string | null;
    },
  ) => {
    return runMutation(`/api/workspace/tasks/${taskId}`, 'PATCH', patch);
  };

  const completeWorkspaceTask = (
    taskId: string,
    input: {
      outcomeNote?: string;
      nextFollowUpDueAt?: string | null;
      nextFollowUpTitle?: string;
      nextFollowUpType?: WorkspaceTaskType;
    } = {},
  ) => {
    return runMutation(`/api/workspace/tasks/${taskId}/complete`, 'POST', input);
  };

  const deleteWorkspaceTask = (taskId: string) => {
    return runMutation(`/api/workspace/tasks/${taskId}`, 'DELETE');
  };

  const createTaskSubtask = (taskId: string, title: string) => {
    return runMutation(`/api/workspace/tasks/${taskId}/subtasks`, 'POST', { title });
  };

  const toggleTaskSubtask = (subtaskId: string, completed: boolean) => {
    return runMutation(`/api/workspace/tasks/subtasks/${subtaskId}`, 'PATCH', {
      completed,
    });
  };

  const deleteTaskSubtask = (subtaskId: string) => {
    return runMutation(`/api/workspace/tasks/subtasks/${subtaskId}`, 'DELETE');
  };

  const createWorkspaceTaskComment = (taskId: string, content: string) => {
    return runMutation(`/api/workspace/tasks/${taskId}/comments`, 'POST', {
      content,
    });
  };

  const deleteWorkspaceTaskComment = (taskId: string, commentId: string) => {
    return runMutation(
      `/api/workspace/tasks/${taskId}/comments/${commentId}`,
      'DELETE',
    );
  };

  const updateQuoteStatus = (
    quoteId: string,
    status: Exclude<QuoteStatus, 'converted'>,
  ) => {
    void runMutation(`/api/workspace/finance/quotes/${quoteId}`, 'PATCH', {
      status,
    });
  };

  const updateQuote = (quoteId: string, input: UpdateQuoteInput) => {
    return runMutation(`/api/workspace/finance/quotes/${quoteId}`, 'PATCH', input);
  };

  const convertQuoteToInvoice = (quoteId: string) => {
    return runMutation(
      `/api/workspace/finance/quotes/${quoteId}/convert`,
      'POST',
    );
  };

  const convertQuoteToOrder = (quoteId: string) => {
    return runMutation(
      `/api/workspace/finance/quotes/${quoteId}/convert-order`,
      'POST',
    );
  };

  const createExpense = (input: CreateExpenseInput) => {
    return runMutation('/api/workspace/finance/expenses', 'POST', input);
  };

  const decideExpense = (
    expenseId: string,
    decision: Exclude<ExpenseStatus, 'pending'>,
  ) => {
    return runMutation(
      `/api/workspace/finance/expenses/${expenseId}/decision`,
      'POST',
      { decision },
    );
  };

  const deleteExpense = (expenseId: string) => {
    void runMutation(`/api/workspace/finance/expenses/${expenseId}`, 'DELETE');
  };

  const issueCreditNote = (
    invoiceId: string,
    input: IssueCreditNoteInput,
  ) => {
    return runMutation(
      `/api/workspace/invoices/${invoiceId}/credit-notes`,
      'POST',
      input,
    );
  };

  const createRecurringInvoice = (input: CreateRecurringInvoiceInput) => {
    return runMutation('/api/workspace/finance/recurring', 'POST', input);
  };

  const updateRecurringStatus = (
    scheduleId: string,
    status: Extract<RecurringScheduleStatus, 'active' | 'paused'>,
  ) => {
    return runMutation(
      `/api/workspace/finance/recurring/${scheduleId}`,
      'PATCH',
      { status },
    );
  };

  const deleteRecurringInvoice = (scheduleId: string) => {
    return runMutation(
      `/api/workspace/finance/recurring/${scheduleId}`,
      'DELETE',
    );
  };

  const runRecurringInvoiceNow = (scheduleId: string) => {
    return runMutation(
      `/api/workspace/finance/recurring/${scheduleId}/run`,
      'POST',
    );
  };

  const runDueRecurringInvoices = () => {
    return runMutation('/api/workspace/finance/recurring/run-due', 'POST');
  };

  const toggleAutomation = (ruleId: string) => {
    void runMutation(`/api/workspace/automations/${ruleId}/toggle`, 'POST');
  };

  const resetWorkspaceData = (includeDemoData: boolean) => {
    setLastCascade(null);
    return runMutation('/api/workspace/reset', 'POST', { includeDemoData });
  };

  const resetDemoData = () => {
    void resetWorkspaceData(true);
  };

  const exportWorkspaceBackup = async () => {
    if (!token) throw new Error('Not authenticated.');
    return apiRequest<Record<string, unknown>>('/api/workspace/backup', {
      token,
    });
  };

  // --- Document & File Management Actions ---
  const fetchFolders = useCallback(async () => {
    if (!token) return [];
    const res = await apiRequest<{ folders: FileFolder[] }>('/api/workspace/folders', {
      token,
    });
    return res.folders;
  }, [token]);

  const createFolder = async (input: { name: string; parentId?: string | null }) => {
    if (!token) throw new Error('Not authenticated.');
    const res = await apiRequest<{ folders: FileFolder[] }>('/api/workspace/folders', {
      method: 'POST',
      token,
      body: input,
    });
    setStateVersion((v) => v + 1);
    return res.folders;
  };

  const renameFolder = async (folderId: string, name: string) => {
    if (!token) throw new Error('Not authenticated.');
    const res = await apiRequest<{ folders: FileFolder[] }>(
      `/api/workspace/folders/${encodeURIComponent(folderId)}`,
      { method: 'PATCH', token, body: { name } },
    );
    setStateVersion((v) => v + 1);
    return res.folders;
  };

  const deleteFolder = async (folderId: string) => {
    if (!token) throw new Error('Not authenticated.');
    const res = await apiRequest<{ folders: FileFolder[] }>(
      `/api/workspace/folders/${encodeURIComponent(folderId)}`,
      { method: 'DELETE', token },
    );
    setStateVersion((v) => v + 1);
    return res.folders;
  };

  const uploadFile = async (input: {
    name: string;
    mimeType: string;
    base64Content: string;
    folderId?: string | null;
    linkedEntityType?: LinkedEntityType | null;
    linkedEntityId?: string | null;
    changeNote?: string;
  }) => {
    if (!token) throw new Error('Not authenticated.');
    const res = await apiRequest<{ file: WorkspaceFile }>('/api/workspace/files', {
      method: 'POST',
      token,
      body: input,
    });
    setStateVersion((v) => v + 1);
    return res.file;
  };

  const uploadFileVersion = async (
    fileId: string,
    input: {
      name?: string;
      mimeType: string;
      base64Content: string;
      changeNote?: string;
    },
  ) => {
    if (!token) throw new Error('Not authenticated.');
    const res = await apiRequest<{ file: WorkspaceFile }>(
      `/api/workspace/files/${encodeURIComponent(fileId)}/versions`,
      { method: 'POST', token, body: input },
    );
    setStateVersion((v) => v + 1);
    return res.file;
  };

  const updateFileMeta = async (
    fileId: string,
    patch: {
      name?: string;
      folderId?: string | null;
      linkedEntityType?: LinkedEntityType | null;
      linkedEntityId?: string | null;
    },
  ) => {
    if (!token) throw new Error('Not authenticated.');
    const res = await apiRequest<{ file: WorkspaceFile }>(
      `/api/workspace/files/${encodeURIComponent(fileId)}`,
      { method: 'PATCH', token, body: patch },
    );
    setStateVersion((v) => v + 1);
    return res.file;
  };

  const deleteFile = async (fileId: string) => {
    if (!token) throw new Error('Not authenticated.');
    await apiRequest<{ ok: boolean }>(
      `/api/workspace/files/${encodeURIComponent(fileId)}`,
      { method: 'DELETE', token },
    );
    setStateVersion((v) => v + 1);
  };

  const fetchFileBlob = useCallback(
    async (
      fileId: string,
      options: { version?: number; inline?: boolean } = {},
    ) => {
      if (!token) throw new Error('Not authenticated.');
      const qs = new URLSearchParams();
      if (options.version !== undefined) qs.set('version', String(options.version));
      if (options.inline) qs.set('inline', '1');
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      return apiFetchBlob(
        `/api/workspace/files/${encodeURIComponent(fileId)}/download${suffix}`,
        token,
      );
    },
    [token],
  );

  // --- Central Notification Center Actions ---
  const fetchNotifications = useCallback(
    async (options: { page?: number; pageSize?: number; unreadOnly?: boolean } = {}) => {
      if (!token) {
        return {
          items: [],
          unreadCount: 0,
          page: 1,
          pageSize: 15,
          total: 0,
          totalPages: 1,
        };
      }
      const qs = new URLSearchParams();
      if (options.page) qs.set('page', String(options.page));
      if (options.pageSize) qs.set('pageSize', String(options.pageSize));
      if (options.unreadOnly) qs.set('unreadOnly', '1');
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      const res = await apiRequest<NotificationsPaginatedResponse>(
        `/api/workspace/notifications${suffix}`,
        { token },
      );
      setUnreadNotificationCount(res.unreadCount ?? 0);
      return res;
    },
    [token],
  );

  const markNotificationRead = async (notificationId: string) => {
    if (!token) return;
    const res = await apiRequest<{ unreadCount: number }>(
      `/api/workspace/notifications/${encodeURIComponent(notificationId)}/read`,
      { method: 'POST', token },
    );
    setUnreadNotificationCount(res.unreadCount ?? 0);
  };

  const markAllNotificationsRead = async () => {
    if (!token) return;
    const res = await apiRequest<{ unreadCount: number }>(
      '/api/workspace/notifications/read-all',
      { method: 'POST', token },
    );
    setUnreadNotificationCount(res.unreadCount ?? 0);
  };

  const fetchNotificationPreferences = useCallback(async () => {
    if (!token) throw new Error('Not authenticated.');
    const res = await apiRequest<{ preferences: NotificationPreferences }>(
      '/api/workspace/notifications/preferences',
      { token },
    );
    return res.preferences;
  }, [token]);

  const updateNotificationPreferences = async (
    patch: Partial<NotificationPreferences>,
  ) => {
    if (!token) throw new Error('Not authenticated.');
    const res = await apiRequest<{ preferences: NotificationPreferences }>(
      '/api/workspace/notifications/preferences',
      { method: 'PATCH', token, body: patch },
    );
    return res.preferences;
  };

  const createReorderPo = (input: {
    vendorId: string;
    warehouseId: string;
    itemIds?: string[];
    notes?: string;
  }) => {
    return runMutation('/api/workspace/procurement/reorder-po', 'POST', input);
  };

  const fetchDuplicateParties = useCallback(async () => {
    if (!token) throw new Error('Not authenticated.');
    const res = await apiRequest<{ groups: DuplicatePartyGroup[] }>(
      '/api/workspace/crm/duplicates',
      { token },
    );
    return res.groups;
  }, [token]);

  const mergeParties = (primaryPartyId: string, duplicatePartyId: string) => {
    return runMutation('/api/workspace/crm/parties/merge', 'POST', {
      primaryPartyId,
      duplicatePartyId,
    });
  };

  const addTaskComment = (projectId: string, taskId: string, content: string) => {
    return runMutation(
      `/api/workspace/projects/${projectId}/tasks/${taskId}/comments`,
      'POST',
      { content },
    );
  };

  const deleteTaskComment = (
    projectId: string,
    taskId: string,
    commentId: string,
  ) => {
    return runMutation(
      `/api/workspace/projects/${projectId}/tasks/${taskId}/comments/${commentId}`,
      'DELETE',
    );
  };

  const createEmployee = (input: {
    nameFa: string;
    nameEn: string;
    employeeCode?: string;
    roleFa: string;
    roleEn: string;
    departmentFa?: string;
    departmentEn?: string;
    departmentId?: string | null;
    email: string;
    phone?: string;
    status?: 'active' | 'on_leave' | 'inactive';
    customRoleId?: string | null;
    customPermissions?: PermissionKey[];
    compensationPlanId?: string | null;
    compensationType?: CompensationModelType;
    commissionTierMode?: CommissionTierMode;
    baseSalaryUsd?: number;
    flatCommissionPercent?: number;
    commissionTiers?: CommissionTier[];
    monthlySalesVolumeUsd?: number;
    annualLeaveQuotaDays?: number;
    sendInvite?: boolean;
    inviteRole?: WorkspaceRole;
  }) => {
    return runMutation('/api/workspace/hr/employees', 'POST', input);
  };

  const createEmployeeWithInvite = async (input: {
    nameFa: string;
    nameEn: string;
    employeeCode?: string;
    roleFa: string;
    roleEn: string;
    departmentFa?: string;
    departmentEn?: string;
    departmentId?: string | null;
    email: string;
    phone?: string;
    status?: 'active' | 'on_leave' | 'inactive';
    customRoleId?: string | null;
    customPermissions?: PermissionKey[];
    compensationPlanId?: string | null;
    compensationType?: CompensationModelType;
    commissionTierMode?: CommissionTierMode;
    baseSalaryUsd?: number;
    flatCommissionPercent?: number;
    commissionTiers?: CommissionTier[];
    monthlySalesVolumeUsd?: number;
    annualLeaveQuotaDays?: number;
    sendInvite?: boolean;
    inviteRole?: WorkspaceRole;
  }) => {
    if (!token) {
      setActionError('Please sign in first.');
      return { ok: false };
    }
    setActionError(null);
    try {
      const res = await apiRequest<{
        state: WorkspaceState;
        invite?: {
          inviteToken: string;
          inviteEmail: string;
          inviteRole: WorkspaceRole;
          emailDelivered: boolean;
        } | null;
        alreadyMember?: boolean;
      }>('/api/workspace/hr/employees', {
        method: 'POST',
        token,
        body: input,
      });
      if (res?.state) applyValidState(res.state);
      return {
        ok: true,
        invite: res?.invite ?? null,
        alreadyMember: Boolean(res?.alreadyMember),
      };
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to create employee.',
      );
      return { ok: false };
    }
  };

  const inviteEmployee = async (employeeId: string, role: WorkspaceRole) => {
    if (!token) {
      setActionError('Please sign in first.');
      return null;
    }
    setActionError(null);
    try {
      const res = await apiRequest<{
        inviteToken: string;
        inviteEmail: string;
        inviteRole: WorkspaceRole;
        emailDelivered: boolean;
        state: WorkspaceState;
      }>(`/api/workspace/hr/employees/${encodeURIComponent(employeeId)}/invite`, {
        method: 'POST',
        token,
        body: { role },
      });
      if (res?.state) applyValidState(res.state);
      return {
        inviteToken: res.inviteToken,
        inviteEmail: res.inviteEmail,
        inviteRole: res.inviteRole,
        emailDelivered: res.emailDelivered,
      };
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to invite employee.',
      );
      return null;
    }
  };

  const updateEmployee = async (
    employeeId: string,
    patch: {
      nameFa?: string;
      nameEn?: string;
      employeeCode?: string;
      roleFa?: string;
      roleEn?: string;
      departmentFa?: string;
      departmentEn?: string;
      departmentId?: string | null;
      email?: string;
      phone?: string;
      status?: 'active' | 'on_leave' | 'inactive';
      customRoleId?: string | null;
      customPermissions?: PermissionKey[];
      compensationPlanId?: string | null;
      compensationType?: CompensationModelType;
      commissionTierMode?: CommissionTierMode;
      baseSalaryUsd?: number;
      flatCommissionPercent?: number;
      commissionTiers?: CommissionTier[];
      monthlySalesVolumeUsd?: number;
      annualLeaveQuotaDays?: number;
    },
  ) => {
    const ok = await runMutation(
      `/api/workspace/hr/employees/${encodeURIComponent(employeeId)}`,
      'PATCH',
      patch,
    );
    if (ok) void refreshWorkspaceSession();
    return ok;
  };

  const deleteEmployee = (employeeId: string) => {
    return runMutation(
      `/api/workspace/hr/employees/${encodeURIComponent(employeeId)}`,
      'DELETE',
    );
  };

  const createDepartment = (input: {
    code: string;
    nameFa: string;
    nameEn: string;
    managerEmployeeId?: string | null;
    descriptionFa?: string;
    descriptionEn?: string;
  }) => {
    return runMutation('/api/workspace/hr/departments', 'POST', input);
  };

  const updateDepartment = (
    departmentId: string,
    patch: {
      code?: string;
      nameFa?: string;
      nameEn?: string;
      managerEmployeeId?: string | null;
      descriptionFa?: string;
      descriptionEn?: string;
    },
  ) => {
    return runMutation(
      `/api/workspace/hr/departments/${encodeURIComponent(departmentId)}`,
      'PATCH',
      patch,
    );
  };

  const deleteDepartment = (departmentId: string) => {
    return runMutation(
      `/api/workspace/hr/departments/${encodeURIComponent(departmentId)}`,
      'DELETE',
    );
  };

  const createCustomRole = (input: {
    nameFa: string;
    nameEn: string;
    descriptionFa?: string;
    descriptionEn?: string;
    permissions: PermissionKey[];
    dataScope?: DataVisibilityScope;
  }) => {
    return runMutation('/api/workspace/hr/custom-roles', 'POST', input);
  };

  const updateCustomRole = async (
    roleId: string,
    patch: {
      nameFa?: string;
      nameEn?: string;
      descriptionFa?: string;
      descriptionEn?: string;
      permissions?: PermissionKey[];
      dataScope?: DataVisibilityScope;
    },
  ) => {
    const ok = await runMutation(
      `/api/workspace/hr/custom-roles/${encodeURIComponent(roleId)}`,
      'PATCH',
      patch,
    );
    if (ok) void refreshWorkspaceSession();
    return ok;
  };

  const deleteCustomRole = async (roleId: string) => {
    const ok = await runMutation(
      `/api/workspace/hr/custom-roles/${encodeURIComponent(roleId)}`,
      'DELETE',
    );
    if (ok) void refreshWorkspaceSession();
    return ok;
  };

  const createCompensationPlan = (input: {
    nameFa: string;
    nameEn: string;
    compensationType: CompensationModelType;
    commissionTierMode: CommissionTierMode;
    baseSalaryUsd: number;
    flatCommissionPercent?: number;
    tiers?: CommissionTier[];
  }) => {
    return runMutation('/api/workspace/hr/compensation-plans', 'POST', input);
  };

  const updateCompensationPlan = (
    planId: string,
    patch: {
      nameFa?: string;
      nameEn?: string;
      compensationType?: CompensationModelType;
      commissionTierMode?: CommissionTierMode;
      baseSalaryUsd?: number;
      flatCommissionPercent?: number;
      tiers?: CommissionTier[];
    },
  ) => {
    return runMutation(
      `/api/workspace/hr/compensation-plans/${encodeURIComponent(planId)}`,
      'PATCH',
      patch,
    );
  };

  const deleteCompensationPlan = (planId: string) => {
    return runMutation(
      `/api/workspace/hr/compensation-plans/${encodeURIComponent(planId)}`,
      'DELETE',
    );
  };

  const createLeaveRequest = (input: {
    employeeId: string;
    leaveType: LeaveType;
    durationUnit?: LeaveDurationUnit;
    startDate: string;
    endDate?: string;
    startTime?: string;
    endTime?: string;
    hoursCount?: number;
    reason: string;
  }) => {
    return runMutation('/api/workspace/hr/leaves', 'POST', input);
  };

  const reviewLeaveRequest = (
    leaveId: string,
    status: Extract<LeaveStatus, 'approved' | 'rejected'>,
  ) => {
    return runMutation(
      `/api/workspace/hr/leaves/${encodeURIComponent(leaveId)}/review`,
      'PATCH',
      { status },
    );
  };

  const createSalaryAdvance = (input: {
    employeeId: string;
    amountUsd: number;
    reason: string;
    repaymentMonth: string;
  }) => {
    return runMutation('/api/workspace/hr/advances', 'POST', input);
  };

  const reviewSalaryAdvance = (
    advanceId: string,
    status: 'approved' | 'rejected',
  ) => {
    return runMutation(
      `/api/workspace/hr/advances/${encodeURIComponent(advanceId)}/review`,
      'PATCH',
      { status },
    );
  };

  const paySalaryAdvance = (advanceId: string) => {
    return runMutation(
      `/api/workspace/hr/advances/${encodeURIComponent(advanceId)}/pay`,
      'POST',
    );
  };

  const createPayslip = (input: {
    employeeId?: string;
    batchAllActive?: boolean;
    periodLabel: string;
    baseSalaryUsd?: number;
    salesVolumeUsd?: number;
    commissionUsd?: number;
    bonusUsd?: number;
    advanceDeductionUsd?: number;
    otherDeductionUsd?: number;
    notes?: string;
  }) => {
    return runMutation('/api/workspace/hr/payslips', 'POST', input);
  };

  const payPayslip = (payslipId: string) => {
    return runMutation(
      `/api/workspace/hr/payslips/${encodeURIComponent(payslipId)}/pay`,
      'POST',
    );
  };

  const deletePayslip = (payslipId: string) => {
    return runMutation(
      `/api/workspace/hr/payslips/${encodeURIComponent(payslipId)}`,
      'DELETE',
    );
  };

  const createCampaign = (input: {
    nameFa: string;
    nameEn: string;
    channelFa: string;
    channelEn: string;
    audienceFa: string;
    audienceEn: string;
    sentCount?: number;
    conversionRate?: number;
    status?: 'active' | 'scheduled' | 'completed';
  }) => {
    return runMutation('/api/workspace/marketing/campaigns', 'POST', input);
  };

  const updateCampaign = (
    campaignId: string,
    patch: {
      nameFa?: string;
      nameEn?: string;
      channelFa?: string;
      channelEn?: string;
      audienceFa?: string;
      audienceEn?: string;
      status?: 'active' | 'scheduled' | 'completed';
      sentCount?: number;
      conversionRate?: number;
    },
  ) => {
    return runMutation(
      `/api/workspace/marketing/campaigns/${encodeURIComponent(campaignId)}`,
      'PATCH',
      patch,
    );
  };

  const deleteCampaign = (campaignId: string) => {
    return runMutation(
      `/api/workspace/marketing/campaigns/${encodeURIComponent(campaignId)}`,
      'DELETE',
    );
  };

  const createLeadForm = (input: {
    titleFa: string;
    titleEn: string;
    description?: string;
    defaultSource?: PartySource;
    campaignId?: string;
    slug?: string;
  }) => {
    return runMutation('/api/workspace/marketing/lead-forms', 'POST', input);
  };

  const updateLeadForm = (
    formId: string,
    patch: {
      titleFa?: string;
      titleEn?: string;
      description?: string;
      defaultSource?: PartySource;
      campaignId?: string | null;
    },
  ) => {
    return runMutation(
      `/api/workspace/marketing/lead-forms/${encodeURIComponent(formId)}`,
      'PATCH',
      patch,
    );
  };

  const toggleLeadForm = (formId: string) => {
    return runMutation(
      `/api/workspace/marketing/lead-forms/${encodeURIComponent(formId)}/toggle`,
      'POST',
    );
  };

  const deleteLeadForm = (formId: string) => {
    return runMutation(
      `/api/workspace/marketing/lead-forms/${encodeURIComponent(formId)}`,
      'DELETE',
    );
  };

  const createCustomAutomation = (input: {
    nameFa: string;
    nameEn: string;
    triggerEvent: 'order.confirmed' | 'deal.won' | 'invoice.paid' | 'stock.low' | 'lead.captured';
    actionType: Exclude<AutomationActionType, 'builtin'>;
    targetModule: ModuleId;
    conditionLabelFa?: string;
    conditionLabelEn?: string;
    actionLabelFa?: string;
    actionLabelEn?: string;
    actionConfig: Record<string, unknown>;
  }) => {
    return runMutation('/api/workspace/automations', 'POST', input);
  };

  const updateCustomAutomation = (
    ruleId: string,
    patch: {
      nameFa?: string;
      nameEn?: string;
      triggerEvent?: 'order.confirmed' | 'deal.won' | 'invoice.paid' | 'stock.low' | 'lead.captured';
      actionType?: Exclude<AutomationActionType, 'builtin'>;
      targetModule?: ModuleId;
      conditionLabelFa?: string;
      conditionLabelEn?: string;
      actionLabelFa?: string;
      actionLabelEn?: string;
      actionConfig?: Record<string, unknown>;
    },
  ) => {
    return runMutation(
      `/api/workspace/automations/${encodeURIComponent(ruleId)}`,
      'PATCH',
      patch,
    );
  };

  const deleteAutomation = (ruleId: string) => {
    return runMutation(
      `/api/workspace/automations/${encodeURIComponent(ruleId)}`,
      'DELETE',
    );
  };

  const testRunAutomation = (ruleId: string) => {
    return runMutation(
      `/api/workspace/automations/${encodeURIComponent(ruleId)}/test`,
      'POST',
    );
  };

  const issueMemberResetLink = async (membershipId: string) => {
    if (!token) throw new Error('Not authenticated.');
    return apiRequest<PasswordResetLinkResult>(
      `/api/workspace/members/${encodeURIComponent(membershipId)}/reset-link`,
      { method: 'POST', token },
    );
  };

  const adminIssueResetLink = async (userId: string) => {
    if (!token) throw new Error('Not authenticated.');
    return apiRequest<PasswordResetLinkResult>(
      `/api/platform/users/${encodeURIComponent(userId)}/reset-link`,
      { method: 'POST', token },
    );
  };

  const requestPasswordReset = useCallback(async (email: string) => {
    await apiRequest<{ ok: true }>('/api/auth/forgot-password', {
      method: 'POST',
      body: { email },
    });
  }, []);

  const inspectResetToken = useCallback(async (resetToken: string) => {
    return apiRequest<ResetTokenInspection>(
      `/api/auth/reset-password/${encodeURIComponent(resetToken.trim())}`,
    );
  }, []);

  const completePasswordReset = useCallback(
    async (resetToken: string, newPassword: string) => {
      await apiRequest<{ ok: true }>('/api/auth/reset-password', {
        method: 'POST',
        body: { token: resetToken, newPassword },
      });
    },
    [],
  );

  const fetchPublicLeadForm = useCallback(async (slug: string) => {
    return apiRequest<PublicLeadFormDetails>(
      `/api/public/lead-forms/${encodeURIComponent(slug.trim().toLowerCase())}`,
    );
  }, []);

  const submitPublicLeadForm = useCallback(
    async (
      slug: string,
      input: {
        name: string;
        company?: string;
        email: string;
        phone?: string;
        city?: string;
        notes?: string;
      },
    ) => {
      await apiRequest<{ ok: true; leadId: string }>(
        `/api/public/lead-forms/${encodeURIComponent(slug.trim().toLowerCase())}`,
        { method: 'POST', body: input },
      );
    },
    [],
  );

  const exportCsvResource = useCallback(
    async (
      resource:
        | 'parties'
        | 'catalog'
        | 'orders'
        | 'invoices'
        | 'vendor_bills'
        | 'expenses'
        | 'ledger',
    ) => {
      if (!token) throw new Error('Not authenticated.');
      const res = await apiFetchBlob(
        `/api/workspace/export/csv/${encodeURIComponent(resource)}`,
        token,
      );
      return {
        blob: res.blob,
        filename: res.filename || `${resource}.csv`,
      };
    },
    [token],
  );

  const importCsvResource = async (
    resource: 'parties' | 'catalog',
    csvText: string,
  ) => {
    if (!token) throw new Error('Not authenticated.');
    const res = await apiRequest<{ result: CsvImportResult; state: WorkspaceState }>(
      `/api/workspace/import/csv/${encodeURIComponent(resource)}`,
      {
        method: 'POST',
        token,
        body: { csvText },
      },
    );
    applyValidState(res?.state);
    return res.result;
  };

  return (
    <WorkspaceContext.Provider
      value={{
        authenticated: Boolean(token && user),
        sessionRestoring,
        user,
        workspaces,
        publicPlatformConfig,
        languages,
        authLocale,
        setAuthLocale,
        authError,
        clearAuthError: () => setAuthError(null),
        authBusy,
        actionError,
        clearActionError: () => setActionError(null),
        hasPermission,
        register,
        login,
        inspectInvite,
        acceptInvite,
        logout,
        switchWorkspace,
        createWorkspace,
        fetchGovernance,
        createInvitation,
        createDirectMember,
        revokeInvitation,
        updateInvitation,
        updateMember,
        removeMember,
        syncMemberToHr,
        fetchApiKeys,
        createApiKey,
        revokeApiKey,
        fetchPlatformOverview,
        fetchPlatformReadiness,
        updatePlatformSettings,
        adminUpdateUser,
        adminCreateUser,
        adminUpdateOrganizationSubscription,
        updateCurrentUserSubscription,
        activateCloudTrial,
        refreshWorkspaceSession,
        adminProvisionOrganization,
        fetchAdminLanguages,
        createPlatformLanguage,
        updatePlatformLanguage,
        deletePlatformLanguage,
        fetchActiveSessions,
        revokeSessionById,
        revokeOtherSessions,
        changePassword,
        searchGlobal,
        stateVersion,
        queryRecords,
        state,
        authToken: token,
        applyWorkspaceState: (next: WorkspaceState) => {
          applyValidState(next);
        },
        lastCascade,
        clearCascade: () => setLastCascade(null),
        isModuleEnabled,
        toggleModule,
        setLocale,
        setCalendar,
        setCurrency,
        setCountryPack,
        updateGeneralSettings,
        applyMarketPreset,
        createParty,
        updatePartyProfile,
        addPartyNote,
        convertLeadToCustomer,
        createDeal,
        updateDeal,
        deleteDeal,
        convertDealToOrder,
        convertDealToProject,
        convertDealToQuote,
        convertDealToContract,
        createContract,
        updateContract,
        deleteContract,
        addContractMilestone,
        invoiceContractMilestone,
        updateWorkspaceUiConfig,
        applyBusinessMode,
        createOrder,
        updateDraftOrder,
        confirmOrder,
        fulfillOrder,
        markOrderPaid,
        cancelOrder,
        returnOrder,
        createCatalogItem,
        updateCatalogItem,
        deleteCatalogItem,
        bulkCatalogAction,
        createCategory,
        updateCategory,
        deleteCategory,
        createProductVariant,
        deleteProductVariant,
        syncProductVariantMatrix,
        createWarehouse,
        recordStockMovement,
        createPurchaseOrder,
        createReorderPo,
        updatePurchaseOrderStatus,
        receivePurchaseOrder,
        createVendorBill,
        recordVendorBillPayment,
        restockItem,
        createProject,
        updateProject,
        createTask,
        updateTaskStatus,
        updateTask,
        deleteTask,
        createSubtask,
        toggleSubtask,
        deleteSubtask,
        addTaskComment,
        deleteTaskComment,
        startTimer,
        stopTimer,
        logManualTime,
        deleteTimeEntry,
        invoiceProjectTime,
        completeProject,
        recordInvoicePayment,
        recordPartialPayment,
        createLedgerAccount,
        createQuote,
        updateQuoteStatus,
        updateQuote,
        convertQuoteToInvoice,
        convertQuoteToOrder,
        createExpense,
        decideExpense,
        deleteExpense,
        issueCreditNote,
        createRecurringInvoice,
        updateRecurringStatus,
        deleteRecurringInvoice,
        runRecurringInvoiceNow,
        runDueRecurringInvoices,
        toggleAutomation,
        createCustomAutomation,
        updateCustomAutomation,
        deleteAutomation,
        testRunAutomation,
        resetDemoData,
        resetWorkspaceData,
        exportWorkspaceBackup,
        fetchFolders,
        createFolder,
        renameFolder,
        deleteFolder,
        uploadFile,
        uploadFileVersion,
        updateFileMeta,
        deleteFile,
        fetchFileBlob,
        unreadNotificationCount,
        refreshUnreadCount,
        fetchNotifications,
        markNotificationRead,
        markAllNotificationsRead,
        fetchNotificationPreferences,
        updateNotificationPreferences,
        fetchDuplicateParties,
        mergeParties,
        createEmployee,
        createEmployeeWithInvite,
        inviteEmployee,
        updateEmployee,
        deleteEmployee,
        createDepartment,
        updateDepartment,
        deleteDepartment,
        createCustomRole,
        updateCustomRole,
        deleteCustomRole,
        createCompensationPlan,
        updateCompensationPlan,
        deleteCompensationPlan,
        createLeaveRequest,
        reviewLeaveRequest,
        createSalaryAdvance,
        reviewSalaryAdvance,
        paySalaryAdvance,
        createPayslip,
        payPayslip,
        deletePayslip,
        createCampaign,
        updateCampaign,
        deleteCampaign,
        createLeadForm,
        updateLeadForm,
        toggleLeadForm,
        deleteLeadForm,
        issueMemberResetLink,
        adminIssueResetLink,
        requestPasswordReset,
        inspectResetToken,
        completePasswordReset,
        fetchPublicLeadForm,
        submitPublicLeadForm,
        exportCsvResource,
        importCsvResource,
        createManualInvoice,
        createWorkspaceTask,
        updateWorkspaceTask,
        completeWorkspaceTask,
        deleteWorkspaceTask,
        createTaskSubtask,
        toggleTaskSubtask,
        deleteTaskSubtask,
        createWorkspaceTaskComment,
        deleteWorkspaceTaskComment,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
