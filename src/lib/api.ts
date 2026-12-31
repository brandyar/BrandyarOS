import type { WorkspaceState } from '../data/seed';
import type {
  BilingualText,
  CascadeNotice,
  CurrencyCode,
  DataVisibilityScope,
  PermissionKey,
  WorkspaceRole,
} from '../types/os';

export type SubscriptionPlan = 'free' | 'pro' | 'enterprise';
export type SubscriptionStatus = 'active' | 'trial' | 'expired' | 'cancelled';
export type RegisteredVia =
  | 'web'
  | 'desktop_offline'
  | 'desktop_online'
  | 'admin';

export interface UserSubscriptionSummary {
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  expiresAt: string | null;
  isExpired: boolean;
  desktopOnlineAccess: boolean;
  canUseDesktopOnline: boolean;
  hasCloudPanelAccess: boolean;
  trialUsed: boolean;
  canStartTrial: boolean;
  trialDays: number;
  trialDaysRemaining: number | null;
  maxSeats: number;
  registeredVia: RegisteredVia;
  lastDesktopSyncAt: string | null;
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: WorkspaceRole;
  dataScope?: DataVisibilityScope;
  departmentId?: string | null;
  departmentName?: BilingualText | null;
  departmentUserIds?: string[];
  isDepartmentManager?: boolean;
  permissions: PermissionKey[];
  isPlatformAdmin: boolean;
  subscription?: UserSubscriptionSummary;
}

export interface WorkspaceSummary {
  id: string;
  slug: string;
  name: BilingualText;
  organizationId: string | null;
  organizationName: BilingualText;
  role: WorkspaceRole;
  currency: string;
  locale: string;
}

export interface PublicPlatformConfig {
  instanceName: BilingualText;
  deploymentMode: 'self_hosted' | 'cloud';
  allowPublicRegistration: boolean;
  inviteDeliveryMode: 'link_only' | 'smtp_optional';
  isFirstRunBootstrap: boolean;
  edition?: 'cloud' | 'self_hosted' | 'desktop';
  isDesktop?: boolean;
  appVersion?: string;
  maxSeats?: number | null;
  cloudOnlyModules?: string[];
  proLanLockedModules?: string[];
  cloudServerUrl?: string;
  connectionMode?: 'offline' | 'online' | 'lan_client';
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
  workspaces: WorkspaceSummary[];
  state: WorkspaceState;
}

export interface SwitchWorkspaceResponse {
  user: AuthUser;
  workspaces: WorkspaceSummary[];
  state: WorkspaceState;
}

export interface InviteInspection {
  email: string;
  role: WorkspaceRole;
  workspaceName: BilingualText;
  organizationName: BilingualText;
  accountExists: boolean;
  expiresAt: string;
}

export interface ResetTokenInspection {
  valid: boolean;
  emailMasked: string;
  fullName: string;
  expiresAt: string;
}

export interface PasswordResetLinkResult {
  email: string;
  fullName: string;
  resetToken: string;
  url: string;
  expiresAt: string;
}

export interface PublicLeadFormDetails {
  slug: string;
  title: BilingualText;
  description?: string;
}

export interface WorkspaceMemberHrSummary {
  id: string;
  employeeCode?: string;
  role: BilingualText;
  departmentId?: string | null;
  department: BilingualText;
  status: 'active' | 'on_leave' | 'inactive';
  customRoleId?: string;
  customRoleName?: BilingualText;
  customRoleDataScope?: DataVisibilityScope;
  customPermissionsCount: number;
}

export interface WorkspaceMemberRecord {
  membershipId: string;
  userId: string;
  fullName: string;
  email: string;
  role: WorkspaceRole;
  dataScope?: DataVisibilityScope;
  effectiveDataScope?: DataVisibilityScope;
  status: 'active' | 'suspended';
  isPlatformAdmin: boolean;
  joinedAt: string;
  hrEmployee?: WorkspaceMemberHrSummary | null;
}

export interface WorkspaceInvitationRecord {
  id: string;
  email: string;
  role: WorkspaceRole;
  dataScope?: DataVisibilityScope;
  tokenHint: string;
  status: 'pending' | 'accepted' | 'revoked';
  expiresAt: string;
  createdAt: string;
  linkedEmployeeId?: string | null;
}

export interface AuditLogRecord {
  id: string;
  workspaceId?: string | null;
  organizationId?: string | null;
  actorType?: 'USER' | 'MCP_AGENT';
  apiKeyId?: string | null;
  actorName: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  ipAddress?: string | null;
  beforeJson?: Record<string, unknown> | null;
  afterJson?: Record<string, unknown> | null;
  createdAt: string;
}

export interface PaginatedAuditLogsResponse {
  items: AuditLogRecord[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface AuditLogsQueryParams {
  page?: number;
  pageSize?: number;
  q?: string;
  actorType?: 'all' | 'USER' | 'MCP_AGENT';
  entityType?: string;
  workspaceId?: string;
}

export interface WorkspaceGeneralSettingsPatch {
  nameFa?: string;
  nameEn?: string;
  locale?: string;
  calendar?: 'jalali' | 'gregorian';
  currency?: 'IRT' | 'USD' | 'EUR' | 'GBP' | 'AED' | 'SAR' | 'TRY' | 'CAD' | 'AUD';
  countryCode?: string;
  countryPack?: 'pack-ir-essentials' | 'pack-global-standard';
  fiscalYearStartFa?: string;
  fiscalYearStartEn?: string;
  defaultTaxRateBps?: number | null;
  taxLabelFa?: string | null;
  taxLabelEn?: string | null;
  taxInclusive?: boolean;
  timezone?: string;
  invoicePrefix?: string;
  defaultPaymentTermsDays?: number;
  businessLegalName?: string | null;
  businessTaxId?: string | null;
  businessPhone?: string | null;
  businessEmail?: string | null;
  businessAddress?: string | null;
  invoiceFooterNote?: string | null;
}

export interface WorkspaceGovernance {
  organization: {
    id: string;
    slug: string;
    name: BilingualText;
    country: string;
    status: string;
  } | null;
  members: WorkspaceMemberRecord[];
  invitations: WorkspaceInvitationRecord[];
  auditLogs: AuditLogRecord[];
  rbacMatrix: Array<{
    permission: PermissionKey;
    roles: Record<WorkspaceRole, boolean>;
  }>;
}

export interface DesktopDownloadsSettings {
  version: string;
  releasesUrl: string;
  windowsUrl: string;
  macArmUrl: string;
  macIntelUrl: string;
  linuxUrl: string;
}

export interface PlatformOverview {
  settings: {
    instanceNameFa: string;
    instanceNameEn: string;
    deploymentMode: 'self_hosted' | 'cloud';
    allowPublicRegistration: boolean;
    inviteDeliveryMode: 'link_only' | 'smtp_optional';
    desktopDownloads?: DesktopDownloadsSettings;
    resolvedDesktopDownloads?: DesktopDownloadLinks;
  };
  stats: {
    organizations: number;
    workspaces: number;
    users: number;
    pendingInvitations: number;
    proUsers?: number;
    desktopUsers?: number;
  };
  organizations: Array<{
    id: string;
    slug: string;
    name: BilingualText;
    country: string;
    status: 'active' | 'suspended';
    subscriptionPlan: SubscriptionPlan;
    subscriptionStatus: SubscriptionStatus;
    subscriptionExpiresAt: string | null;
    maxSeats: number;
    ownerUserId: string | null;
    workspaceCount: number;
    memberCount: number;
    createdAt: string;
  }>;
  users: Array<{
    id: string;
    email: string;
    fullName: string;
    isPlatformAdmin: boolean;
    status: 'active' | 'suspended';
    workspaceCount: number;
    subscriptionPlan: SubscriptionPlan;
    subscriptionStatus: SubscriptionStatus;
    subscriptionExpiresAt: string | null;
    desktopOnlineAccess: boolean;
    canUseDesktopOnline: boolean;
    effectivePlan: SubscriptionPlan;
    maxSeatsOverride: number | null;
    registeredVia: RegisteredVia;
    lastDesktopSyncAt: string | null;
    subscriptionNotes: string | null;
    createdAt: string;
  }>;
  auditLogs: AuditLogRecord[];
}

export interface PlatformReadinessReport {
  database: {
    connected: boolean;
    latencyMs: number | null;
    pgVectorInstalled: boolean;
    pgVectorVersion: string | null;
  };
  security: {
    sessionSecretConfigured: boolean;
    sessionSecretStrong: boolean;
    appUrlConfigured: boolean;
    appUrlHttps: boolean;
  };
  storage: {
    driver: 'local' | 's3';
    localDirWritable: boolean;
    s3Configured: boolean;
  };
  runtime: {
    nodeVersion: string;
    nodeEnv: string;
    uptimeSeconds: number;
  };
}

export interface ActiveSessionSummary {
  id: string;
  deviceLabel: string;
  ipAddress: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export interface PaginatedSessionsResponse {
  sessions: ActiveSessionSummary[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface GlobalSearchResult {
  id: string;
  entityId?: string;
  kind:
    | 'party'
    | 'deal'
    | 'order'
    | 'catalog'
    | 'project'
    | 'task'
    | 'invoice'
    | 'employee'
    | 'contract'
    | 'file';
  section: import('../types/os').NavSection;
  titleFa: string;
  titleEn: string;
  subtitleFa: string;
  subtitleEn: string;
  amountUsd?: number;
  partyId?: string;
}

export type PaginatedResource =
  | 'parties'
  | 'orders'
  | 'catalog'
  | 'stock_movements'
  | 'purchase_orders'
  | 'vendor_bills'
  | 'projects'
  | 'time_entries'
  | 'invoices'
  | 'quotes'
  | 'credit_notes'
  | 'recurring_invoices'
  | 'expenses'
  | 'accounts'
  | 'ledger'
  | 'files'
  | 'contracts';

export interface PaginatedResponse<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface NotificationsPaginatedResponse
  extends PaginatedResponse<import('../types/os').WorkspaceNotification> {
  unreadCount: number;
}

export interface MutationResponse {
  state: WorkspaceState;
  cascade?: CascadeNotice | null;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    token?: string | null;
    body?: unknown;
    signal?: AbortSignal;
    timeoutMs?: number;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'BrandYar-OS',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const isLongRunningRoute =
    path.includes('/ai/') ||
    path.includes('/agent/') ||
    path.includes('/desktop/backup') ||
    path.includes('/desktop/restore') ||
    path.includes('/migration') ||
    path.includes('/import') ||
    path.includes('/pull-cloud');

  const resolvedTimeoutMs =
    options.timeoutMs ?? (isLongRunningRoute ? 120_000 : 25_000);
  const controller = !options.signal ? new AbortController() : null;
  const timer =
    controller && resolvedTimeoutMs > 0
      ? window.setTimeout(() => controller.abort(), resolvedTimeoutMs)
      : null;

  let res: Response;
  try {
    res = await fetch(path, {
      method: options.method ?? 'GET',
      headers,
      credentials: 'include',
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal ?? controller?.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError' && controller) {
      throw new ApiError(
        'Connection timed out. Please verify the host or server is reachable.',
        504,
      );
    }
    throw err;
  } finally {
    if (timer !== null) {
      window.clearTimeout(timer);
    }
  }

  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.toLowerCase().includes('application/json');

  if (res.status === 204) {
    return {} as T;
  }

  let payload: unknown = null;
  let parseFailed = false;
  try {
    payload = await res.json();
  } catch {
    parseFailed = true;
  }

  if (!res.ok) {
    const errObj =
      payload && typeof payload === 'object'
        ? (payload as Record<string, unknown>)
        : null;
    const message =
      typeof errObj?.error === 'string'
        ? errObj.error
        : 'Request failed. Please try again.';
    throw new ApiError(message, res.status);
  }

  if (parseFailed || (!isJson && payload === null)) {
    throw new ApiError(
      'Received an invalid non-JSON response from the server.',
      502,
    );
  }

  return payload as T;
}

export async function apiFetchBlob(
  path: string,
  token: string,
): Promise<{ blob: Blob; contentType: string; filename?: string }> {
  const res = await fetch(path, {
    method: 'GET',
    credentials: 'include',
    headers: {
      Authorization: `Bearer ${token}`,
      'X-Requested-With': 'BrandYar-OS',
    },
  });
  if (!res.ok) {
    const payload = await res.json().catch(() => ({}));
    const message =
      typeof payload?.error === 'string'
        ? payload.error
        : 'Failed to read file.';
    throw new ApiError(message, res.status);
  }
  const blob = await res.blob();
  const contentType = res.headers.get('content-type') || blob.type || 'application/octet-stream';
  const cd = res.headers.get('content-disposition') || '';
  const match = cd.match(/filename="?([^";]+)"?/i);
  return { blob, contentType, filename: match?.[1] };
}

// --- Website Studio, Public Storefront & Customer Portal APIs ---

export function apiGetWebsiteOverview(token: string) {
  return apiRequest<import('../types/os').WebsiteStudioOverview>(
    '/api/workspace/website/overview',
    { method: 'GET', token },
  );
}

export function apiUpdateStoreConfig(
  token: string,
  patch: Partial<{
    slug: string;
    customDomain: string | null;
    enabled: boolean;
    themeId: import('../types/os').StoreThemeId;
    brandNameFa: string;
    brandNameEn: string;
    taglineFa: string;
    taglineEn: string;
    logoUrl: string | null;
    accentColor: string;
    buttonStyle: import('../types/os').StoreButtonStyle;
    announcementFa: string;
    announcementEn: string;
    contactPhone: string | null;
    contactEmail: string | null;
    contactAddressFa: string;
    contactAddressEn: string;
    seoTitleFa: string;
    seoTitleEn: string;
    seoDescriptionFa: string;
    seoDescriptionEn: string;
    seoOgImageUrl: string | null;
    robotsDisallow: boolean;
    enableCod: boolean;
    enableOnlineQuoteAccept: boolean;
  }>,
) {
  return apiRequest<import('../types/os').WebsiteStudioOverview>(
    '/api/workspace/website/config',
    { method: 'PATCH', token, body: patch },
  );
}

export function apiApplyStoreTheme(
  token: string,
  themeId: import('../types/os').StoreThemeId,
) {
  return apiRequest<import('../types/os').WebsiteStudioOverview>(
    '/api/workspace/website/theme',
    { method: 'POST', token, body: { themeId } },
  );
}

export function apiVerifyStoreDomain(token: string) {
  return apiRequest<{
    verified: boolean;
    overview: import('../types/os').WebsiteStudioOverview;
  }>('/api/workspace/website/domain/verify', { method: 'POST', token });
}

export function apiSaveStoreShippingMethods(
  token: string,
  methods: Array<{
    id?: string;
    nameFa: string;
    nameEn: string;
    descriptionFa?: string;
    descriptionEn?: string;
    feeUsd: number;
    freeOverUsd?: number | null;
    estimatedDays?: string;
    enabled: boolean;
  }>,
) {
  return apiRequest<import('../types/os').WebsiteStudioOverview>(
    '/api/workspace/website/shipping',
    { method: 'PUT', token, body: { methods } },
  );
}

export function apiSaveStorePaymentGateway(
  token: string,
  provider: import('../types/os').PaymentGatewayProvider,
  payload: {
    enabled?: boolean;
    sandbox?: boolean;
    labelFa?: string;
    labelEn?: string;
    merchantId?: string | null;
    secretKey?: string | null;
  },
) {
  return apiRequest<import('../types/os').WebsiteStudioOverview>(
    `/api/workspace/website/payment-gateways/${encodeURIComponent(provider)}`,
    { method: 'PUT', token, body: payload },
  );
}

export function apiCreateStorePage(
  token: string,
  payload: {
    titleFa: string;
    titleEn: string;
    slug: string;
    preset?: 'about' | 'contact' | 'landing' | 'terms';
    showInNav?: boolean;
    published?: boolean;
  },
) {
  return apiRequest<{
    overview: import('../types/os').WebsiteStudioOverview;
    pageId: string;
  }>('/api/workspace/website/pages', { method: 'POST', token, body: payload });
}

export function apiSaveStorePage(
  token: string,
  pageId: string,
  payload: {
    titleFa?: string;
    titleEn?: string;
    slug?: string;
    published?: boolean;
    showInNav?: boolean;
    seoTitleFa?: string;
    seoTitleEn?: string;
    seoDescriptionFa?: string;
    seoDescriptionEn?: string;
    sections: import('../types/os').StoreSectionBlock[];
  },
) {
  return apiRequest<import('../types/os').WebsiteStudioOverview>(
    `/api/workspace/website/pages/${encodeURIComponent(pageId)}`,
    { method: 'PUT', token, body: payload },
  );
}

export function apiDeleteStorePage(token: string, pageId: string) {
  return apiRequest<import('../types/os').WebsiteStudioOverview>(
    `/api/workspace/website/pages/${encodeURIComponent(pageId)}`,
    { method: 'DELETE', token },
  );
}

export function apiCreateStoreBlogPost(
  token: string,
  payload: {
    titleFa: string;
    titleEn: string;
    slug: string;
    excerptFa?: string;
    excerptEn?: string;
    bodyFa?: string;
    bodyEn?: string;
    coverImageUrl?: string | null;
    categoryFa?: string;
    categoryEn?: string;
    authorName?: string;
    published?: boolean;
    seoTitleFa?: string;
    seoTitleEn?: string;
    seoDescriptionFa?: string;
    seoDescriptionEn?: string;
  },
) {
  return apiRequest<import('../types/os').WebsiteStudioOverview>(
    '/api/workspace/website/blog',
    { method: 'POST', token, body: payload },
  );
}

export function apiUpdateStoreBlogPost(
  token: string,
  postId: string,
  payload: Partial<{
    titleFa: string;
    titleEn: string;
    slug: string;
    excerptFa: string;
    excerptEn: string;
    bodyFa: string;
    bodyEn: string;
    coverImageUrl: string | null;
    categoryFa: string;
    categoryEn: string;
    authorName: string;
    published: boolean;
    seoTitleFa: string;
    seoTitleEn: string;
    seoDescriptionFa: string;
    seoDescriptionEn: string;
  }>,
) {
  return apiRequest<import('../types/os').WebsiteStudioOverview>(
    `/api/workspace/website/blog/${encodeURIComponent(postId)}`,
    { method: 'PUT', token, body: payload },
  );
}

export function apiDeleteStoreBlogPost(token: string, postId: string) {
  return apiRequest<import('../types/os').WebsiteStudioOverview>(
    `/api/workspace/website/blog/${encodeURIComponent(postId)}`,
    { method: 'DELETE', token },
  );
}

export function apiModerateStoreReview(
  token: string,
  reviewId: string,
  payload: {
    status?: 'pending' | 'approved' | 'rejected';
    replyText?: string | null;
  },
) {
  return apiRequest<import('../types/os').WebsiteStudioOverview>(
    `/api/workspace/website/reviews/${encodeURIComponent(reviewId)}`,
    { method: 'PATCH', token, body: payload },
  );
}

export function apiDeleteStoreReview(token: string, reviewId: string) {
  return apiRequest<import('../types/os').WebsiteStudioOverview>(
    `/api/workspace/website/reviews/${encodeURIComponent(reviewId)}`,
    { method: 'DELETE', token },
  );
}

export function apiUpdateStoreCatalogItem(
  token: string,
  itemId: string,
  payload: {
    categoryId?: string | null;
    isPublished?: boolean;
    isFeatured?: boolean;
    compareAtPriceUsd?: number | null;
    storeDescriptionFa?: string | null;
    storeDescriptionEn?: string | null;
    storeSlug?: string | null;
    seoTitleFa?: string | null;
    seoTitleEn?: string | null;
    seoDescriptionFa?: string | null;
    seoDescriptionEn?: string | null;
    imageUrl?: string | null;
  },
) {
  return apiRequest<{
    overview: import('../types/os').WebsiteStudioOverview;
    state: WorkspaceState;
  }>(`/api/workspace/website/catalog/${encodeURIComponent(itemId)}`, {
    method: 'PATCH',
    token,
    body: payload,
  });
}

export function apiIssueCustomerPortalToken(
  token: string,
  payload: { partyId: string; label?: string; expiryDays?: number | null },
) {
  return apiRequest<{
    overview: import('../types/os').WebsiteStudioOverview;
    rawToken: string;
    portalPath: string;
  }>('/api/workspace/website/portal-tokens', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function apiRevokeCustomerPortalToken(token: string, tokenId: string) {
  return apiRequest<import('../types/os').WebsiteStudioOverview>(
    `/api/workspace/website/portal-tokens/${encodeURIComponent(tokenId)}/revoke`,
    { method: 'POST', token },
  );
}

export function apiResolvePublicHost() {
  return apiRequest<import('../types/os').HostResolutionResult>(
    '/api/public/resolve-host',
    { method: 'GET' },
  );
}

export function apiGetPublicStorefront(slug: string) {
  return apiRequest<import('../types/os').PublicStorefrontPayload>(
    `/api/public/store/${encodeURIComponent(slug)}`,
    { method: 'GET' },
  );
}

export function apiSubmitPublicStoreInquiry(
  slug: string,
  payload: {
    formSlug?: string;
    name: string;
    company?: string;
    email?: string;
    phone: string;
    notes?: string;
  },
) {
  return apiRequest<{ ok: boolean }>(
    `/api/public/store/${encodeURIComponent(slug)}/inquiry`,
    { method: 'POST', body: payload },
  );
}

export function apiSubmitPublicProductReview(
  slug: string,
  payload: {
    catalogItemId: string;
    authorName: string;
    authorEmail?: string;
    rating: number;
    title?: string;
    comment: string;
  },
) {
  return apiRequest<{ ok: boolean; reviewId: string; verifiedPurchase: boolean }>(
    `/api/public/store/${encodeURIComponent(slug)}/reviews`,
    { method: 'POST', body: payload },
  );
}

export function apiCheckoutPublicStorefront(
  slug: string,
  payload: {
    customerName: string;
    customerPhone: string;
    customerEmail?: string;
    companyName?: string;
    shippingAddress?: string;
    note?: string;
    shippingMethodId?: string;
    paymentMethod?: 'cod' | import('../types/os').PaymentGatewayProvider;
    items: Array<{ itemId: string; variantId?: string | null; qty: number }>;
  },
) {
  return apiRequest<import('../types/os').PublicStoreCheckoutResult>(
    `/api/public/store/${encodeURIComponent(slug)}/checkout`,
    { method: 'POST', body: payload },
  );
}

export function apiGetPublicSandboxPayment(txId: string) {
  return apiRequest<{
    id: string;
    provider: import('../types/os').PaymentGatewayProvider;
    status: string;
    amountUsd: number;
    currency: import('../types/os').CurrencyCode;
    orderNumber: string;
    storeSlug: string;
    brandName: { fa: string; en: string };
    accentColor: string;
    portalToken?: string;
  }>(`/api/public/payments/sandbox/${encodeURIComponent(txId)}`, { method: 'GET' });
}

export function apiCompletePublicSandboxPayment(
  txId: string,
  action: 'approve' | 'cancel',
) {
  return apiRequest<{
    status: 'paid' | 'cancelled';
    refId?: string;
    portalToken?: string;
    storeSlug: string;
  }>(`/api/public/payments/sandbox/${encodeURIComponent(txId)}/complete`, {
    method: 'POST',
    body: { action },
  });
}

export function apiGetPublicCustomerPortal(portalToken: string) {
  return apiRequest<import('../types/os').PublicCustomerPortalPayload>(
    `/api/public/portal/${encodeURIComponent(portalToken)}`,
    { method: 'GET' },
  );
}

export function apiAcceptPublicPortalQuote(portalToken: string, quoteId: string) {
  return apiRequest<import('../types/os').PublicCustomerPortalPayload>(
    `/api/public/portal/${encodeURIComponent(portalToken)}/quotes/${encodeURIComponent(quoteId)}/accept`,
    { method: 'POST' },
  );
}

export interface DesktopEntitlementInfo {
  tier: 'free_solo' | 'grandfathered_lan' | 'pro_lan' | 'enterprise_lan';
  licenseStatus: 'none' | 'active' | 'grace' | 'expired' | 'invalid';
  isPerpetual: boolean;
  maintenanceStatus: 'none' | 'active' | 'grace' | 'expired';
  updatesUntil: string | null;
  maintenanceDaysRemaining: number | null;
  maxSeats: number;
  maxSessionsPerUser: number;
  lanAllowed: boolean;
  isGrandfathered: boolean;
  grandfatheredSeats: number | null;
  machineId: string;
  expiresAt: string | null;
  graceEndsAt: string | null;
  daysRemaining: number | null;
  graceDaysRemaining: number | null;
  licenseError: string | null;
  license: {
    licId: string;
    plan: 'pro_lan' | 'enterprise_lan';
    licenseModel: 'perpetual' | 'subscription';
    maxSeats: number;
    issuedAt: string;
    expiresAt: string;
    updatesUntil: string;
    graceDays: number;
    licenseeEmail: string;
    orgName: string;
    machineId: string | null;
    paymentId: string | null;
  } | null;
}

export interface IssuedDesktopLicenseItem {
  licId: string;
  plan: 'pro_lan' | 'enterprise_lan';
  licenseModel: 'perpetual' | 'subscription';
  maxSeats: number;
  issuedAt: string;
  expiresAt: string;
  updatesUntil: string;
  graceDays: number;
  licenseeEmail: string;
  orgName: string;
  machineId: string | null;
  paymentId: string | null;
  licenseKey: string;
  issuedBy: string;
}

export interface SystemRuntimeInfo {
  edition: 'cloud' | 'self_hosted' | 'desktop';
  isDesktop: boolean;
  appVersion: string;
  dbDriver: 'postgres' | 'pglite';
  dataDir: string | null;
  port: number;
  lanEnabled: boolean;
  lanUrls: string[];
  maxSeats: number | null;
  activeUsers: number;
  desktopEntitlement?: DesktopEntitlementInfo | null;
  cloudOnlyModules: string[];
  proLanLockedModules?: string[];
  connectionMode?: 'offline' | 'online' | 'lan_client';
  cloudServerUrl?: string;
  offlineOptIn?: boolean;
  hasPendingMigration?: boolean;
  updater: {
    endpoint: string;
    channel: string;
    autoCheck: boolean;
  };
}

export interface DesktopLanToggleResponse {
  lanEnabled: boolean;
  lanUrls: string[];
  liveApplied: boolean;
  restartRequired: boolean;
  message?: string;
}

export interface DesktopCloudConfigResponse {
  cloudServerUrl: string;
  connectionMode: 'offline' | 'online' | 'lan_client';
  offlineOptIn?: boolean;
}

export interface DesktopSyncEntitlementResponse {
  synced: boolean;
  cloudServerUrl: string;
  subscription: UserSubscriptionSummary;
}

export interface DesktopUpdateCheckResult {
  checkedAt: string;
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  notes?: string;
  pubDate?: string | null;
  platforms?: string[];
  channel: string;
  endpoint: string;
  offline: boolean;
  message?: string;
}

export function apiGetSystemRuntime() {
  return apiRequest<SystemRuntimeInfo>('/api/system/runtime', {
    method: 'GET',
  });
}

export function apiGetPublicDesktopDownloads() {
  return apiRequest<DesktopDownloadLinks>('/api/public/desktop/downloads', {
    method: 'GET',
  });
}

export function apiSetDesktopLan(token: string, enabled: boolean) {
  return apiRequest<DesktopLanToggleResponse>('/api/workspace/desktop/lan', {
    method: 'POST',
    token,
    body: { enabled },
  });
}

export function apiGetDesktopLicense(token: string) {
  return apiRequest<{ entitlement: DesktopEntitlementInfo }>(
    '/api/workspace/desktop/license',
    { method: 'GET', token },
  );
}

export function apiActivateDesktopLicense(token: string, licenseKey: string) {
  return apiRequest<{ entitlement: DesktopEntitlementInfo }>(
    '/api/workspace/desktop/license',
    { method: 'POST', token, body: { licenseKey } },
  );
}

export function apiRemoveDesktopLicense(token: string) {
  return apiRequest<{ entitlement: DesktopEntitlementInfo }>(
    '/api/workspace/desktop/license',
    { method: 'DELETE', token },
  );
}

export function apiGetUserDesktopLicenses(token: string) {
  return apiRequest<{ licenses: IssuedDesktopLicenseItem[] }>(
    '/api/billing/desktop-licenses',
    { method: 'GET', token },
  );
}

export function apiGetPlatformDesktopLicenses(token: string) {
  return apiRequest<{
    licenses: IssuedDesktopLicenseItem[];
    persistentSigningConfigured: boolean;
  }>('/api/platform/desktop-licenses', { method: 'GET', token });
}

export function apiIssuePlatformDesktopLicense(
  token: string,
  payload: {
    plan: 'pro_lan' | 'enterprise_lan';
    licenseModel?: 'perpetual' | 'subscription';
    maxSeats: number;
    durationDays?: number;
    graceDays?: number;
    licenseeEmail: string;
    orgName: string;
    machineId?: string | null;
  },
) {
  return apiRequest<{
    license: IssuedDesktopLicenseItem;
    persistentSigningConfigured: boolean;
  }>('/api/platform/desktop-licenses/issue', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function apiUpdateDesktopCloudConfig(
  token: string,
  payload: {
    cloudServerUrl?: string;
    connectionMode?: 'offline' | 'online' | 'lan_client';
    offlineOptIn?: boolean;
  },
) {
  return apiRequest<DesktopCloudConfigResponse>(
    '/api/workspace/desktop/cloud-config',
    {
      method: 'POST',
      token,
      body: payload,
    },
  );
}

export interface PendingCloudMigrationInfo {
  hasPending: boolean;
  exportedAt?: string;
  exportedByEmail?: string;
  workspaceNameFa?: string;
  workspaceNameEn?: string;
  totalRecords?: number;
}

export interface CloudMigrationImportResult {
  importedRecords: number;
  importedTables: number;
  exportedAt: string;
  state: import('../data/seed').WorkspaceState;
}

export function apiExportCloudMigrationBundle(token: string) {
  return apiRequest<Record<string, unknown>>(
    '/api/workspace/desktop/migration-bundle',
    { method: 'GET', token },
  );
}

export function apiGetPendingCloudMigration(token: string) {
  return apiRequest<PendingCloudMigrationInfo>(
    '/api/workspace/desktop/pending-migration',
    { method: 'GET', token },
  );
}

export function apiApplyPendingCloudMigration(token: string) {
  return apiRequest<CloudMigrationImportResult>(
    '/api/workspace/desktop/apply-pending-migration',
    { method: 'POST', token },
  );
}

export function apiDiscardPendingCloudMigration(token: string) {
  return apiRequest<{ discarded: boolean }>(
    '/api/workspace/desktop/pending-migration',
    { method: 'DELETE', token },
  );
}

export function apiImportCloudMigrationBundle(
  token: string,
  bundle: Record<string, unknown>,
) {
  return apiRequest<CloudMigrationImportResult>(
    '/api/workspace/desktop/import-bundle',
    { method: 'POST', token, body: { bundle } },
  );
}

export interface DesktopLocalBackupExportResponse {
  filename: string;
  appVersion: string;
  totalRecords: number;
  bundle: Record<string, unknown>;
}

export function apiExportDesktopBackup(token: string) {
  return apiRequest<DesktopLocalBackupExportResponse>(
    '/api/workspace/desktop/backup',
    { method: 'GET', token },
  );
}

export function apiRestoreDesktopBackup(
  token: string,
  bundle: Record<string, unknown>,
  confirmOverwrite: true,
) {
  return apiRequest<CloudMigrationImportResult>(
    '/api/workspace/desktop/restore',
    {
      method: 'POST',
      token,
      body: { bundle, confirmOverwrite },
    },
  );
}

export function apiPullCloudDataToLocal(
  token: string,
  payload: { password: string; cloudServerUrl?: string },
) {
  return apiRequest<CloudMigrationImportResult>(
    '/api/workspace/desktop/pull-cloud-data',
    { method: 'POST', token, body: payload },
  );
}

export function apiSyncDesktopEntitlement(
  token: string,
  payload: { password: string; cloudServerUrl?: string },
) {
  return apiRequest<DesktopSyncEntitlementResponse>(
    '/api/workspace/desktop/sync-entitlement',
    {
      method: 'POST',
      token,
      body: payload,
    },
  );
}

export function apiGetUserEntitlement(token: string) {
  return apiRequest<{ subscription: UserSubscriptionSummary }>(
    '/api/auth/entitlement',
    {
      method: 'GET',
      token,
    },
  );
}

export function apiCheckDesktopUpdate(token: string, currentVersion?: string) {
  return apiRequest<DesktopUpdateCheckResult>(
    '/api/workspace/desktop/check-update',
    {
      method: 'POST',
      token,
      body: currentVersion ? { currentVersion } : {},
    },
  );
}

// --- Treasury, Checks & Dual-Standard E-Invoicing API ---

export type TreasuryAccountKind = 'bank' | 'cash' | 'pos' | 'petty_cash';
export type TreasuryTxDirection = 'inflow' | 'outflow' | 'transfer';
export type CheckDirection = 'receivable' | 'payable';
export type CheckStatus =
  | 'registered'
  | 'in_bank'
  | 'cleared'
  | 'bounced'
  | 'endorsed'
  | 'cancelled';
export type EInvoiceStandard = 'ir_moadian' | 'global_ubl';
export type EInvoiceStatus =
  | 'draft'
  | 'ready'
  | 'submitted'
  | 'accepted'
  | 'rejected';

export interface TreasuryAccountItem {
  id: string;
  name: string;
  kind: TreasuryAccountKind;
  bankName: string;
  accountNumber: string;
  iban: string;
  cardNumber: string;
  ledgerAccountCode: string;
  openingBalanceUsd: number;
  currentBalanceUsd: number;
  nativeBalance: number;
  currency: string;
  isDefault: boolean;
  status: 'active' | 'archived';
  notes: string;
  createdAt: string;
}

export interface TreasuryTransactionItem {
  id: string;
  treasuryAccountId: string;
  treasuryAccountName: string;
  counterpartAccountId: string | null;
  counterpartAccountName: string | null;
  direction: TreasuryTxDirection;
  amountUsd: number;
  sourceCurrency?: string | null;
  targetCurrency?: string | null;
  fxRate?: number | null;
  targetAmountUsd?: number | null;
  reference: string;
  description: string;
  partyId: string | null;
  partyName: string | null;
  invoiceId: string | null;
  invoiceNumber: string | null;
  checkId: string | null;
  reconciled: boolean;
  reconciledAt: string | null;
  txDate: string;
  createdByName: string;
}

export interface TreasuryCheckItem {
  id: string;
  direction: CheckDirection;
  checkNumber: string;
  sayadId: string;
  bankName: string;
  branchName: string;
  issuerName: string;
  partyId: string | null;
  partyName: string | null;
  invoiceId: string | null;
  invoiceNumber: string | null;
  treasuryAccountId: string | null;
  treasuryAccountName: string | null;
  amountUsd: number;
  issueDate: string;
  dueDate: string;
  daysUntilDue: number;
  isOverdue: boolean;
  isDueSoon: boolean;
  status: CheckStatus;
  clearedAt: string | null;
  notes: string;
  createdByName: string;
}

export interface TreasuryOverview {
  summary: {
    totalLiquidityUsd: number;
    activeAccountsCount: number;
    unreconciledCount: number;
    totalInflowUsd: number;
    totalOutflowUsd: number;
    receivablePendingUsd: number;
    payablePendingUsd: number;
    dueSoonCount: number;
    overdueCount: number;
    bouncedCount: number;
    currencyBreakdown?: Array<{
      currency: string;
      accountCount: number;
      totalUsd: number;
      nativeBalance: number;
    }>;
  };
  accounts: TreasuryAccountItem[];
  transactions: TreasuryTransactionItem[];
  checks: TreasuryCheckItem[];
}

export interface TaxComplianceProfile {
  legalName: string;
  economicCode: string;
  nationalId: string;
  branchCode: string;
  postalCode: string;
  address: string;
  moadianMemoryId: string;
  moadianMode: 'sandbox' | 'production';
  globalScheme: 'UBL_2_1' | 'PEPPOL_BIS_3' | 'ZATCA_V2';
  peppolEndpointId: string;
  defaultInvoiceType: number;
}

export interface TaxComplianceInvoiceItem {
  invoiceId: string;
  invoiceNumber: string;
  issuedAt: string;
  partyName: string;
  buyerTaxId: string;
  buyerNationalId: string;
  subtotalUsd: number;
  taxUsd: number;
  totalUsd: number;
  taxRatePct: number;
  invoiceStatus: string;
  submissionId: string | null;
  standard: EInvoiceStandard;
  taxId: string | null;
  invoiceType: number;
  complianceStatus: EInvoiceStatus;
  referenceNumber: string | null;
  errorMessage: string | null;
  submittedAt: string | null;
  warnings: string[];
}

export interface TaxComplianceOverview {
  countryPack: string;
  standard: EInvoiceStandard;
  profile: TaxComplianceProfile;
  profileReady: boolean;
  profileWarnings: string[];
  summary: {
    totalInvoices: number;
    readyCount: number;
    submittedCount: number;
    acceptedCount: number;
    rejectedCount: number;
  };
  invoices: TaxComplianceInvoiceItem[];
}

export function apiGetTreasuryOverview(token: string) {
  return apiRequest<TreasuryOverview>('/api/workspace/finance/treasury', {
    method: 'GET',
    token,
  });
}

export function apiCreateTreasuryAccount(
  token: string,
  payload: {
    name: string;
    kind: TreasuryAccountKind;
    bankName?: string;
    accountNumber?: string;
    iban?: string;
    cardNumber?: string;
    openingBalanceUsd?: number;
    currency?: string;
    notes?: string;
  },
) {
  return apiRequest<TreasuryOverview>(
    '/api/workspace/finance/treasury/accounts',
    { method: 'POST', token, body: payload },
  );
}

export function apiUpdateTreasuryAccount(
  token: string,
  accountId: string,
  payload: {
    name?: string;
    bankName?: string;
    accountNumber?: string;
    iban?: string;
    cardNumber?: string;
    currency?: string;
    status?: 'active' | 'archived';
    notes?: string;
  },
) {
  return apiRequest<TreasuryOverview>(
    `/api/workspace/finance/treasury/accounts/${encodeURIComponent(accountId)}`,
    { method: 'PATCH', token, body: payload },
  );
}

export function apiRecordTreasuryTransaction(
  token: string,
  payload: {
    treasuryAccountId: string;
    counterpartAccountId?: string | null;
    direction: TreasuryTxDirection;
    amountUsd: number;
    fxRate?: number;
    reference?: string;
    description: string;
    partyId?: string | null;
    txDate?: string;
  },
) {
  return apiRequest<TreasuryOverview>(
    '/api/workspace/finance/treasury/transactions',
    { method: 'POST', token, body: payload },
  );
}

export function apiToggleTreasuryReconcile(token: string, txId: string) {
  return apiRequest<TreasuryOverview>(
    `/api/workspace/finance/treasury/transactions/${encodeURIComponent(txId)}/reconcile`,
    { method: 'POST', token },
  );
}

export function apiCreateTreasuryCheck(
  token: string,
  payload: {
    direction: CheckDirection;
    checkNumber: string;
    sayadId?: string;
    bankName: string;
    branchName?: string;
    issuerName: string;
    partyId?: string | null;
    invoiceId?: string | null;
    treasuryAccountId?: string | null;
    amountUsd: number;
    issueDate?: string;
    dueDate: string;
    notes?: string;
  },
) {
  return apiRequest<TreasuryOverview>(
    '/api/workspace/finance/treasury/checks',
    { method: 'POST', token, body: payload },
  );
}

export function apiTransitionCheckStatus(
  token: string,
  checkId: string,
  payload: {
    status: CheckStatus;
    treasuryAccountId?: string | null;
    note?: string;
  },
) {
  return apiRequest<TreasuryOverview>(
    `/api/workspace/finance/treasury/checks/${encodeURIComponent(checkId)}/status`,
    { method: 'PATCH', token, body: payload },
  );
}

export function apiGetTaxComplianceOverview(token: string) {
  return apiRequest<TaxComplianceOverview>(
    '/api/workspace/finance/tax-compliance',
    { method: 'GET', token },
  );
}

export function apiSaveTaxComplianceProfile(
  token: string,
  payload: {
    legalName: string;
    economicCode: string;
    nationalId?: string;
    branchCode?: string;
    postalCode?: string;
    address?: string;
    moadianMemoryId?: string;
    moadianMode?: 'sandbox' | 'production';
    globalScheme?: 'UBL_2_1' | 'PEPPOL_BIS_3' | 'ZATCA_V2';
    peppolEndpointId?: string;
    defaultInvoiceType?: 1 | 2;
  },
) {
  return apiRequest<TaxComplianceOverview>(
    '/api/workspace/finance/tax-compliance/profile',
    { method: 'PUT', token, body: payload },
  );
}

export function apiPrepareEInvoice(
  token: string,
  invoiceId: string,
  payload?: {
    invoiceType?: 1 | 2;
    buyerTaxId?: string;
    buyerNationalId?: string;
    serviceTaxCode?: string;
  },
) {
  return apiRequest<TaxComplianceOverview>(
    `/api/workspace/finance/tax-compliance/invoices/${encodeURIComponent(invoiceId)}/prepare`,
    { method: 'POST', token, body: payload || {} },
  );
}

export function apiUpdateEInvoiceStatus(
  token: string,
  invoiceId: string,
  payload: {
    status: EInvoiceStatus;
    referenceNumber?: string;
    errorMessage?: string;
  },
) {
  return apiRequest<TaxComplianceOverview>(
    `/api/workspace/finance/tax-compliance/invoices/${encodeURIComponent(invoiceId)}/status`,
    { method: 'PATCH', token, body: payload },
  );
}

export async function apiDownloadEInvoiceFile(
  token: string,
  invoiceId: string,
): Promise<{ filename: string; blob: Blob }> {
  const res = await fetch(
    `/api/workspace/finance/tax-compliance/invoices/${encodeURIComponent(invoiceId)}/export`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  if (!res.ok) {
    throw new Error('Failed to export e-invoice artifact.');
  }
  const cd = res.headers.get('Content-Disposition') || '';
  const match = cd.match(/filename="([^"]+)"/);
  const filename = match?.[1] || `einvoice-${invoiceId}.json`;
  const blob = await res.blob();
  return { filename, blob };
}

// --- Platform Subscription Plans, Payment Gateways (Zibal / Stripe / PayPal) & Billing Checkout ---

export type PlatformPaymentProvider = 'zibal' | 'stripe' | 'paypal';
export type BillingCycle = 'monthly' | 'annual' | 'one_time';
export type BillingCurrency = 'IRT' | 'USD' | 'EUR' | 'GBP' | 'AED';
export type BillingMarket = 'iran' | 'global';

export interface SubscriptionPlanItem {
  id: string;
  code: string;
  tier: SubscriptionPlan;
  nameFa: string;
  nameEn: string;
  descriptionFa: string;
  descriptionEn: string;
  badgeFa: string | null;
  badgeEn: string | null;
  priceMonthlyIrt: number;
  priceAnnualIrt: number;
  priceMonthlyUsdCents: number;
  priceAnnualUsdCents: number;
  priceMonthlyEurCents: number;
  priceAnnualEurCents: number;
  includedSeats: number;
  extraSeatMonthlyIrt: number;
  extraSeatAnnualIrt: number;
  extraSeatMonthlyUsdCents: number;
  extraSeatAnnualUsdCents: number;
  extraSeatMonthlyEurCents: number;
  extraSeatAnnualEurCents: number;
  maxSeats: number;
  licenseModel?: 'perpetual' | 'subscription';
  maintenanceDays?: number;
  maintenanceRenewalRatio?: number;
  allowsDesktopOnline: boolean;
  allowsCloudSync: boolean;
  allowsStorefront: boolean;
  trialDays: number;
  featuresFa: string[];
  featuresEn: string[];
  isActive: boolean;
  isFeatured: boolean;
  isSystem: boolean;
  sortOrder: number;
  updatedAt: string;
}

export interface PlatformPaymentGatewayItem {
  provider: PlatformPaymentProvider;
  market: BillingMarket;
  enabled: boolean;
  sandbox: boolean;
  labelFa: string;
  labelEn: string;
  supportedCurrencies: BillingCurrency[];
  merchantIdPreview: string | null;
  hasMerchantId: boolean;
  hasSecretKey: boolean;
  hasWebhookSecret: boolean;
  envConfigured: boolean;
  updatedAt: string;
}

export type CheckoutMode = 'plan' | 'add_seats' | 'maintenance_renewal';

export interface SubscriptionPaymentItem {
  id: string;
  userId: string;
  userEmail?: string;
  userName?: string;
  organizationId: string | null;
  planId: string;
  planCode: string;
  billingCycle: BillingCycle;
  seatCount: number;
  checkoutMode: CheckoutMode;
  market: BillingMarket;
  provider: PlatformPaymentProvider;
  currency: BillingCurrency;
  amountMinor: number;
  status: 'pending' | 'paid' | 'failed' | 'cancelled';
  refId: string | null;
  sandbox: boolean;
  verifiedAt: string | null;
  createdAt: string;
}

export interface PlatformBillingOverview {
  plans: SubscriptionPlanItem[];
  gateways: PlatformPaymentGatewayItem[];
  payments: SubscriptionPaymentItem[];
}

export interface UpsertPlanPayload {
  code?: string;
  tier: SubscriptionPlan;
  nameFa: string;
  nameEn: string;
  descriptionFa?: string;
  descriptionEn?: string;
  badgeFa?: string | null;
  badgeEn?: string | null;
  priceMonthlyIrt: number;
  priceAnnualIrt: number;
  priceMonthlyUsdCents: number;
  priceAnnualUsdCents: number;
  priceMonthlyEurCents: number;
  priceAnnualEurCents: number;
  includedSeats?: number;
  extraSeatMonthlyIrt?: number;
  extraSeatAnnualIrt?: number;
  extraSeatMonthlyUsdCents?: number;
  extraSeatAnnualUsdCents?: number;
  extraSeatMonthlyEurCents?: number;
  extraSeatAnnualEurCents?: number;
  maxSeats: number;
  allowsDesktopOnline: boolean;
  allowsCloudSync: boolean;
  allowsStorefront: boolean;
  trialDays: number;
  featuresFa: string[];
  featuresEn: string[];
  isActive: boolean;
  isFeatured: boolean;
  sortOrder: number;
}

export interface DesktopDownloadLinks {
  version: string;
  releasesUrl: string;
  windowsUrl: string;
  macArmUrl: string;
  macIntelUrl: string;
  linuxUrl: string;
}

export interface BillingSeatUsage {
  activeMembers: number;
  pendingInvites: number;
  purchasedSeats: number;
  currentPlanId: string | null;
  currentBillingCycle: BillingCycle | null;
  remainingDays: number | null;
}

export interface UserBillingCatalog {
  plans: SubscriptionPlanItem[];
  gateways: Array<{
    provider: PlatformPaymentProvider;
    market: BillingMarket;
    sandbox: boolean;
    labelFa: string;
    labelEn: string;
    supportedCurrencies: BillingCurrency[];
  }>;
  subscription: UserSubscriptionSummary;
  seatUsage?: BillingSeatUsage;
  billingFxRates?: {
    GBP: number;
    AED: number;
  };
  billingPortal?: {
    customerLinked: boolean;
    stripeEnabled: boolean;
    hasLiveKey: boolean;
  };
  desktopDownloadLinks?: DesktopDownloadLinks;
  payments: SubscriptionPaymentItem[];
}

export function apiGetPlatformBilling(token: string) {
  return apiRequest<PlatformBillingOverview>('/api/platform/billing', {
    method: 'GET',
    token,
  });
}

export function apiCreatePlatformPlan(token: string, payload: UpsertPlanPayload) {
  return apiRequest<{ plans: SubscriptionPlanItem[] }>('/api/platform/plans', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function apiUpdatePlatformPlan(
  token: string,
  planId: string,
  payload: Partial<UpsertPlanPayload>,
) {
  return apiRequest<{ plans: SubscriptionPlanItem[] }>(
    `/api/platform/plans/${encodeURIComponent(planId)}`,
    {
      method: 'PATCH',
      token,
      body: payload,
    },
  );
}

export function apiDeletePlatformPlan(token: string, planId: string) {
  return apiRequest<{ plans: SubscriptionPlanItem[] }>(
    `/api/platform/plans/${encodeURIComponent(planId)}`,
    {
      method: 'DELETE',
      token,
    },
  );
}

export function apiUpdatePlatformGateway(
  token: string,
  provider: PlatformPaymentProvider,
  payload: {
    enabled?: boolean;
    sandbox?: boolean;
    labelFa?: string;
    labelEn?: string;
    merchantId?: string | null;
    secretKey?: string | null;
    webhookSecret?: string | null;
    clearCredentials?: boolean;
  },
) {
  return apiRequest<{ gateways: PlatformPaymentGatewayItem[] }>(
    `/api/platform/gateways/${encodeURIComponent(provider)}`,
    {
      method: 'PATCH',
      token,
      body: payload,
    },
  );
}

export interface StripeGatewayTestResult {
  ok: boolean;
  mode: 'live' | 'test' | 'unknown';
  keyType: 'standard' | 'restricted' | 'invalid';
  checkoutReadable: boolean;
  customersReadable: boolean;
  message: string;
  warning?: string;
}

export function apiTestPlatformStripeGateway(
  token: string,
  secretKey?: string | null,
) {
  return apiRequest<StripeGatewayTestResult>(
    '/api/platform/gateways/stripe/test',
    {
      method: 'POST',
      token,
      body: { secretKey: secretKey?.trim() || undefined },
    },
  );
}

export function apiGetBillingCatalog(token: string) {
  return apiRequest<UserBillingCatalog>('/api/billing/plans', {
    method: 'GET',
    token,
  });
}

export function apiActivateCloudTrial(token: string) {
  return apiRequest<{
    subscription: UserSubscriptionSummary;
    workspaces: WorkspaceSummary[];
    state: WorkspaceState;
    trialDays: number;
    expiresAt: string;
  }>('/api/billing/activate-trial', {
    method: 'POST',
    token,
  });
}

function buildAuditQueryString(params: AuditLogsQueryParams): string {
  const sp = new URLSearchParams();
  if (params.page && params.page > 0) sp.set('page', String(params.page));
  if (params.pageSize && params.pageSize > 0)
    sp.set('pageSize', String(params.pageSize));
  if (params.q && params.q.trim()) sp.set('q', params.q.trim());
  if (params.actorType && params.actorType !== 'all')
    sp.set('actorType', params.actorType);
  if (params.entityType && params.entityType !== 'all')
    sp.set('entityType', params.entityType);
  if (params.workspaceId && params.workspaceId.trim())
    sp.set('workspaceId', params.workspaceId.trim());
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export function apiFetchWorkspaceAuditLogs(
  token: string,
  params: AuditLogsQueryParams = {},
) {
  return apiRequest<PaginatedAuditLogsResponse>(
    `/api/workspace/audit-logs${buildAuditQueryString(params)}`,
    {
      method: 'GET',
      token,
    },
  );
}

export function apiFetchPlatformAuditLogs(
  token: string,
  params: AuditLogsQueryParams = {},
) {
  return apiRequest<PaginatedAuditLogsResponse>(
    `/api/platform/audit-logs${buildAuditQueryString(params)}`,
    {
      method: 'GET',
      token,
    },
  );
}

export function apiInitiateSubscriptionCheckout(
  token: string,
  payload: {
    planId: string;
    billingCycle: BillingCycle;
    provider: PlatformPaymentProvider;
    currency: BillingCurrency;
    seatCount?: number;
    checkoutMode?: CheckoutMode;
  },
) {
  return apiRequest<{
    activatedImmediately: boolean;
    subscription?: UserSubscriptionSummary;
    paymentId?: string;
    paymentUrl?: string;
    provider?: PlatformPaymentProvider;
    isLocalSandbox?: boolean;
    amountMinor?: number;
    currency?: BillingCurrency;
    seatCount?: number;
    checkoutMode?: CheckoutMode;
  }>('/api/billing/checkout', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function apiCreateBillingPortalSession(token: string) {
  return apiRequest<{
    url: string | null;
    live: boolean;
    notice?: string;
  }>('/api/billing/portal-session', {
    method: 'POST',
    token,
  });
}

export function apiInspectSandboxSubscriptionPayment(paymentId: string) {
  return apiRequest<{
    id: string;
    planCode: string;
    planNameFa: string;
    planNameEn: string;
    billingCycle: string;
    seatCount?: number;
    checkoutMode?: CheckoutMode;
    provider: PlatformPaymentProvider;
    currency: BillingCurrency;
    amountMinor: number;
    status: string;
  }>(`/api/public/billing/sandbox/${encodeURIComponent(paymentId)}`, {
    method: 'GET',
  });
}

export function apiCompleteSandboxSubscriptionPayment(
  paymentId: string,
  outcome: 'success' | 'fail',
) {
  return apiRequest<{
    status: 'paid' | 'failed';
    planCode: string;
    tier?: SubscriptionPlan;
    refId?: string | null;
  }>(`/api/public/billing/sandbox/${encodeURIComponent(paymentId)}/complete`, {
    method: 'POST',
    body: { outcome },
  });
}

// --- Organization Media Library & Image Uploads ---

export type MediaCategory =
  | 'logos'
  | 'products'
  | 'blog'
  | 'sections'
  | 'seo'
  | 'general';

export interface WorkspaceMediaItem {
  url: string;
  storageKey: string;
  category: MediaCategory;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  updatedAt: string;
}

export interface WorkspaceMediaListResponse {
  organizationFolder: string;
  items: WorkspaceMediaItem[];
}

export function apiUploadWorkspaceMedia(
  token: string,
  payload: {
    category: MediaCategory;
    fileName?: string;
    mimeType?: string;
    base64Content: string;
  },
) {
  return apiRequest<WorkspaceMediaItem>('/api/workspace/media/upload', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function apiListWorkspaceMedia(
  token: string,
  category?: MediaCategory,
) {
  const qs = category ? `?category=${encodeURIComponent(category)}` : '';
  return apiRequest<WorkspaceMediaListResponse>(`/api/workspace/media${qs}`, {
    method: 'GET',
    token,
  });
}

export function apiDeleteWorkspaceMedia(token: string, storageKey: string) {
  return apiRequest<{ ok: boolean }>('/api/workspace/media', {
    method: 'DELETE',
    token,
    body: { storageKey },
  });
}

// --- Platform Super Admin Transactional Email Delivery ---

export type PlatformEmailProvider = 'sender' | 'resend' | 'brevo' | 'smtp';

export interface PlatformEmailSettingsView {
  enabled: boolean;
  provider: PlatformEmailProvider;
  fromName: string;
  fromEmail: string;
  replyToEmail: string;
  hasApiKey: boolean;
  apiKeyPreview: string | null;
  apiKeySource: 'database' | 'env' | 'none';
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  hasSmtpPass: boolean;
  smtpPassPreview: string | null;
  smtpPassSource: 'database' | 'env' | 'none';
  lastTestedAt: string | null;
  lastTestStatus: 'ok' | 'error' | null;
  lastTestMessage: string | null;
  updatedAt: string;
}

export interface UpdatePlatformEmailSettingsPayload {
  enabled?: boolean;
  provider?: PlatformEmailProvider;
  fromName?: string;
  fromEmail?: string;
  replyToEmail?: string | null;
  apiKey?: string;
  clearApiKey?: boolean;
  smtpHost?: string | null;
  smtpPort?: number;
  smtpSecure?: boolean;
  smtpUser?: string | null;
  smtpPass?: string;
  clearSmtpPass?: boolean;
}

export function apiGetPlatformEmailSettings(token: string) {
  return apiRequest<{ settings: PlatformEmailSettingsView }>(
    '/api/platform/email',
    {
      method: 'GET',
      token,
    },
  );
}

export function apiUpdatePlatformEmailSettings(
  token: string,
  payload: UpdatePlatformEmailSettingsPayload,
) {
  return apiRequest<{ settings: PlatformEmailSettingsView }>(
    '/api/platform/email',
    {
      method: 'PATCH',
      token,
      body: payload,
    },
  );
}

export function apiSendPlatformTestEmail(token: string, toEmail: string) {
  return apiRequest<{
    ok: boolean;
    provider: PlatformEmailProvider;
    messageId?: string;
    error?: string;
    settings: PlatformEmailSettingsView;
  }>('/api/platform/email/test', {
    method: 'POST',
    token,
    body: { toEmail },
  });
}

// --- Workspace Agentic AI Copilot ---

export interface AgentToolCapability {
  name: string;
  labelFa: string;
  labelEn: string;
  mutating: boolean;
}

export interface AgentStatusResponse {
  configured: boolean;
  edition?: 'cloud' | 'self_hosted' | 'desktop';
  model: string;
  enabledTools: AgentToolCapability[];
}

export interface AgentToolTraceItem {
  id: string;
  name: string;
  labelFa: string;
  labelEn: string;
  status: 'ok' | 'error' | 'pending_approval';
  mutated?: boolean;
  summary?: string;
}

export interface AgentPendingActionItem {
  id: string;
  toolName: string;
  labelFa: string;
  labelEn: string;
  summaryFa: string;
  summaryEn: string;
  preview: Record<string, unknown>;
  status: 'pending' | 'executed' | 'rejected' | 'failed';
  errorMessage?: string;
  resultSummary?: string;
}

export interface AgentAttachmentPayload {
  name: string;
  mimeType: string;
  base64Data: string;
}

export interface AgentEntityContextPayload {
  entityType: 'party' | 'deal' | 'project' | 'invoice' | 'order';
  entityId: string;
  label?: string;
}

export interface AgentNavigationTarget {
  section: string;
  subTab?: string;
  partyId?: string;
}

export interface AgentChatApiResponse {
  threadId?: string;
  messageId?: string;
  reply: string;
  toolTraces: AgentToolTraceItem[];
  pendingActions?: AgentPendingActionItem[];
  mutated: boolean;
  navigation?: AgentNavigationTarget;
  model: string;
}

export type AgentStreamEventItem =
  | { type: 'status'; phase: 'thinking' | 'tooling' | 'writing'; labelFa: string; labelEn: string }
  | { type: 'tool_start'; id: string; name: string; labelFa: string; labelEn: string }
  | { type: 'tool_result'; trace: AgentToolTraceItem }
  | { type: 'pending_action'; action: AgentPendingActionItem }
  | { type: 'text_delta'; delta: string }
  | { type: 'done'; response: AgentChatApiResponse }
  | { type: 'error'; error: string; code?: string };

export interface AgentThreadSummary {
  id: string;
  title: string;
  entityType: string | null;
  entityId: string | null;
  entityLabel: string | null;
  updatedAt: string;
  createdAt: string;
}

export interface AgentPersistedMessage {
  id: string;
  threadId: string;
  role: 'user' | 'assistant';
  text: string;
  attachments?: Array<{ name: string; mimeType: string; kind: 'image' | 'document' | 'audio' }>;
  toolTraces?: AgentToolTraceItem[];
  pendingActions?: AgentPendingActionItem[];
  navigation?: AgentNavigationTarget | null;
  mutated?: boolean;
  feedback?: 'up' | 'down' | null;
  model?: string | null;
  createdAt: string;
}

export type WorkspaceAiMemoryCategory = 'tone' | 'pricing' | 'sop' | 'policy' | 'general';

export interface WorkspaceAiMemoryItem {
  id: string;
  category: WorkspaceAiMemoryCategory;
  title: string;
  content: string;
  enabled: boolean;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExecutiveBriefingSignal {
  id: string;
  severity: 'high' | 'medium' | 'info';
  category: 'finance' | 'crm' | 'inventory' | 'tasks' | 'treasury';
  title?: string;
  titleFa: string;
  titleEn: string;
  metric: string;
  actionPrompt?: string;
  actionPromptFa: string;
  actionPromptEn: string;
  navSection?: string;
  navSubTab?: string;
}

export interface ExecutiveBriefingResponse {
  generatedAt: string;
  aiNarrative: string | null;
  aiPowered: boolean;
  currency: string;
  signals: ExecutiveBriefingSignal[];
  quickPrompts: Array<{
    label?: string;
    labelFa: string;
    labelEn: string;
    prompt?: string;
    promptFa: string;
    promptEn: string;
  }>;
}

export function apiGetAgentStatus(token: string) {
  return apiRequest<AgentStatusResponse>('/api/workspace/agent/status', {
    method: 'GET',
    token,
  });
}

export function apiGetAgentBriefing(
  token: string,
  options?: { locale?: string; forceRefresh?: boolean },
) {
  const qs = new URLSearchParams();
  if (options?.locale) qs.set('locale', options.locale);
  if (options?.forceRefresh) qs.set('refresh', '1');
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiRequest<ExecutiveBriefingResponse>(`/api/workspace/agent/briefing${suffix}`, {
    method: 'GET',
    token,
  });
}

export function apiSendAgentChat(
  token: string,
  payload: {
    messages: Array<{ role: 'user' | 'assistant'; text: string }>;
    attachments?: AgentAttachmentPayload[];
    threadId?: string;
    activeSection?: string;
    activeSubTab?: string;
    entityContext?: AgentEntityContextPayload | null;
    confirmBeforeMutate?: boolean;
  },
  signal?: AbortSignal,
) {
  return apiRequest<AgentChatApiResponse>('/api/workspace/agent/chat', {
    method: 'POST',
    token,
    body: payload,
    signal,
  });
}

export async function apiStreamAgentChat(
  token: string,
  payload: {
    messages: Array<{ role: 'user' | 'assistant'; text: string }>;
    attachments?: AgentAttachmentPayload[];
    threadId?: string;
    activeSection?: string;
    activeSubTab?: string;
    entityContext?: AgentEntityContextPayload | null;
    confirmBeforeMutate?: boolean;
  },
  onEvent: (event: AgentStreamEventItem) => void,
  signal?: AbortSignal,
): Promise<AgentChatApiResponse | null> {
  const res = await fetch('/api/workspace/agent/chat/stream', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'BrandYar-OS',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
    signal,
  });

  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const json = (await res.json()) as { error?: string };
      if (json?.error) message = json.error;
    } catch {
      // ignore parse failure
    }
    throw new ApiError(message, res.status);
  }

  if (!res.body) {
    throw new ApiError('Streaming response body unavailable.', 500);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalResponse: AgentChatApiResponse | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sepIndex: number;
    while ((sepIndex = buffer.indexOf('\n\n')) !== -1) {
      const frame = buffer.slice(0, sepIndex).trim();
      buffer = buffer.slice(sepIndex + 2);
      if (!frame) continue;
      for (const line of frame.split('\n')) {
        if (!line.startsWith('data:')) continue;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr) continue;
        try {
          const ev = JSON.parse(jsonStr) as AgentStreamEventItem;
          onEvent(ev);
          if (ev.type === 'done') {
            finalResponse = ev.response;
          } else if (ev.type === 'error') {
            throw new ApiError(ev.error, 500);
          }
        } catch (err) {
          if (err instanceof ApiError) throw err;
        }
      }
    }
  }

  return finalResponse;
}

export function apiListAgentThreads(token: string) {
  return apiRequest<{ threads: AgentThreadSummary[] }>('/api/workspace/agent/threads', {
    method: 'GET',
    token,
  });
}

export function apiGetAgentThread(token: string, threadId: string) {
  return apiRequest<{ thread: AgentThreadSummary; messages: AgentPersistedMessage[] }>(
    `/api/workspace/agent/threads/${encodeURIComponent(threadId)}`,
    { method: 'GET', token },
  );
}

export function apiDeleteAgentThread(token: string, threadId: string) {
  return apiRequest<{ ok: boolean }>(
    `/api/workspace/agent/threads/${encodeURIComponent(threadId)}`,
    { method: 'DELETE', token },
  );
}

export function apiSetAgentMessageFeedback(
  token: string,
  messageId: string,
  feedback: 'up' | 'down' | null,
) {
  return apiRequest<{ ok: boolean }>(
    `/api/workspace/agent/messages/${encodeURIComponent(messageId)}/feedback`,
    { method: 'POST', token, body: { feedback } },
  );
}

export function apiApproveAgentAction(token: string, actionId: string) {
  return apiRequest<{ action: AgentPendingActionItem; mutated: boolean }>(
    `/api/workspace/agent/actions/${encodeURIComponent(actionId)}/approve`,
    { method: 'POST', token },
  );
}

export function apiRejectAgentAction(token: string, actionId: string) {
  return apiRequest<{ action: AgentPendingActionItem }>(
    `/api/workspace/agent/actions/${encodeURIComponent(actionId)}/reject`,
    { method: 'POST', token },
  );
}

export function apiListAgentMemory(token: string) {
  return apiRequest<{ items: WorkspaceAiMemoryItem[] }>('/api/workspace/agent/memory', {
    method: 'GET',
    token,
  });
}

export function apiCreateAgentMemory(
  token: string,
  payload: { category: WorkspaceAiMemoryCategory; title: string; content: string },
) {
  return apiRequest<{ item: WorkspaceAiMemoryItem }>('/api/workspace/agent/memory', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function apiToggleAgentMemory(
  token: string,
  memoryId: string,
  enabled: boolean,
) {
  return apiRequest<{ ok: boolean }>(
    `/api/workspace/agent/memory/${encodeURIComponent(memoryId)}`,
    { method: 'PATCH', token, body: { enabled } },
  );
}

export function apiDeleteAgentMemory(token: string, memoryId: string) {
  return apiRequest<{ ok: boolean }>(
    `/api/workspace/agent/memory/${encodeURIComponent(memoryId)}`,
    { method: 'DELETE', token },
  );
}

// --- Multi-Currency & Live FX Rates ---

export interface WorkspaceFxRatesResponse {
  rates: Record<import('../types/os').CurrencyCode, number>;
  entries: import('../types/os').FxRateEntry[];
  state?: WorkspaceState;
}

export interface WorkspaceFxSyncResponse extends WorkspaceFxRatesResponse {
  syncedCurrencies: import('../types/os').CurrencyCode[];
  syncedAt: string;
}

export function apiGetWorkspaceFxRates(token: string) {
  return apiRequest<WorkspaceFxRatesResponse>('/api/workspace/fx-rates', {
    method: 'GET',
    token,
  });
}

export function apiUpdateWorkspaceFxRates(
  token: string,
  rates: Partial<Record<import('../types/os').CurrencyCode, number>>,
) {
  return apiRequest<WorkspaceFxRatesResponse>('/api/workspace/fx-rates', {
    method: 'PUT',
    token,
    body: { rates },
  });
}

export function apiSyncLiveWorkspaceFxRates(token: string) {
  return apiRequest<WorkspaceFxSyncResponse>('/api/workspace/fx-rates/sync', {
    method: 'POST',
    token,
  });
}

// --- Global E-Invoicing (Peppol BIS 3.0 UBL XML & ZATCA TLV/XML) ---

export interface ZatcaEInvoiceResponse {
  tlvBase64: string;
  xml: string;
  fields: {
    invoiceNumber: string;
    invoiceUuid: string;
    sellerName: string;
    vatNumber: string;
    timestampIso: string;
    totalWithVat: string;
    vatTotal: string;
    currencyCode: string;
  };
}

export function apiDownloadPeppolXml(token: string, invoiceId: string) {
  return apiFetchBlob(
    `/api/workspace/finance/invoices/${encodeURIComponent(invoiceId)}/einvoice/peppol`,
    token,
  );
}

export function apiGetZatcaEInvoice(token: string, invoiceId: string) {
  return apiRequest<ZatcaEInvoiceResponse>(
    `/api/workspace/finance/invoices/${encodeURIComponent(invoiceId)}/einvoice/zatca`,
    { method: 'GET', token },
  );
}

export function apiDownloadZatcaXml(token: string, invoiceId: string) {
  return apiFetchBlob(
    `/api/workspace/finance/invoices/${encodeURIComponent(invoiceId)}/einvoice/zatca?download=1`,
    token,
  );
}

// --- Customer Invoice Payment Links & Online Checkout ---

export type InvoicePayProvider = 'stripe' | 'zarinpal' | 'zibal';

export interface InvoicePaymentLinkSummary {
  id: string;
  invoiceId: string;
  token: string;
  payUrl: string;
  provider: InvoicePayProvider;
  currencyCode: CurrencyCode;
  amountUsd: number;
  billedAmount: number;
  status: string;
  sandbox: boolean;
  createdAt: string;
}

export interface PublicInvoicePayDetails {
  token: string;
  status: 'active' | 'pending' | 'paid' | 'expired' | 'cancelled';
  sandbox: boolean;
  provider: InvoicePayProvider;
  refId?: string | null;
  paidAt?: string | null;
  workspace: {
    nameFa: string;
    nameEn: string;
    legalName: string;
    taxId: string;
    email: string;
    locale: string;
    calendar: string;
  };
  invoice: {
    number: string;
    issuedAt: string;
    dueDate?: string | null;
    currencyCode: CurrencyCode;
    subtotalBilled: number;
    taxRatePercent: number;
    taxBilled: number;
    totalBilled: number;
    paidBilled: number;
    remainingBilled: number;
    taxTreatment: 'standard' | 'reverse_charge' | 'export_zero' | 'exempt';
    taxLegalNoteEn: string | null;
    taxLegalNoteFa: string | null;
    customerName: string;
    customerTaxId: string;
  };
  providers: Array<{
    id: InvoicePayProvider;
    labelEn: string;
    labelFa: string;
    sandbox: boolean;
  }>;
}

export function apiCreateInvoicePaymentLink(
  token: string,
  invoiceId: string,
  provider?: InvoicePayProvider,
) {
  return apiRequest<InvoicePaymentLinkSummary>(
    `/api/workspace/finance/invoices/${encodeURIComponent(invoiceId)}/payment-link`,
    {
      method: 'POST',
      token,
      body: provider ? { provider } : {},
    },
  );
}

export function apiSendInvoiceEmail(token: string, invoiceId: string) {
  return apiRequest<{
    delivered: boolean;
    skipped?: boolean;
    toEmail: string;
    error?: string;
  }>(`/api/workspace/finance/invoices/${encodeURIComponent(invoiceId)}/send-email`, {
    method: 'POST',
    token,
  });
}

export function apiGetPublicInvoicePayDetails(payToken: string) {
  return apiRequest<PublicInvoicePayDetails>(
    `/api/public/invoice-pay/${encodeURIComponent(payToken)}`,
    { method: 'GET' },
  );
}

export function apiInitiatePublicInvoiceCheckout(
  payToken: string,
  provider: InvoicePayProvider,
) {
  return apiRequest<{
    paymentUrl?: string;
    isLocalSandbox: boolean;
    sessionId: string;
  }>(`/api/public/invoice-pay/${encodeURIComponent(payToken)}/checkout`, {
    method: 'POST',
    body: { provider },
  });
}

export function apiCompleteSandboxInvoicePayment(
  payToken: string,
  outcome: 'success' | 'fail',
) {
  return apiRequest<{ paid: boolean; refId?: string }>(
    `/api/public/invoice-pay/${encodeURIComponent(payToken)}/sandbox-complete`,
    {
      method: 'POST',
      body: { outcome },
    },
  );
}

export function apiDownloadGdprExport(token: string) {
  return apiRequest<Record<string, unknown>>('/api/account/gdpr-export', {
    method: 'GET',
    token,
  });
}

export function apiDeleteAccountGdpr(
  token: string,
  password: string,
  confirmation: 'DELETE',
) {
  return apiRequest<{ ok: boolean }>('/api/account/gdpr-delete', {
    method: 'POST',
    token,
    body: { password, confirmation },
  });
}

export type ShowcaseLocale = 'fa' | 'en' | 'it';

export interface ShowcaseSeedSummary {
  organizationId: string;
  workspaceId: string;
  locale: ShowcaseLocale;
  brandName: string;
  storeSlug: string;
  counts: Record<string, number>;
}

export function apiSeedOrganizationShowcase(
  token: string,
  orgId: string,
  locale: ShowcaseLocale,
) {
  return apiRequest<{ summary: ShowcaseSeedSummary; overview: PlatformOverview }>(
    `/api/platform/organizations/${encodeURIComponent(orgId)}/seed-showcase`,
    {
      method: 'POST',
      token,
      body: { locale },
    },
  );
}


