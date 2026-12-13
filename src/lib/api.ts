import type { WorkspaceState } from '../data/seed';
import type {
  BilingualText,
  CascadeNotice,
  PermissionKey,
  WorkspaceRole,
} from '../types/os';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: WorkspaceRole;
  permissions: PermissionKey[];
  isPlatformAdmin: boolean;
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

export interface WorkspaceMemberRecord {
  membershipId: string;
  userId: string;
  fullName: string;
  email: string;
  role: WorkspaceRole;
  status: 'active' | 'suspended';
  isPlatformAdmin: boolean;
  joinedAt: string;
}

export interface WorkspaceInvitationRecord {
  id: string;
  email: string;
  role: WorkspaceRole;
  tokenHint: string;
  status: 'pending' | 'accepted' | 'revoked';
  expiresAt: string;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  workspaceId?: string | null;
  actorType?: 'USER' | 'MCP_AGENT';
  apiKeyId?: string | null;
  actorName: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  beforeJson?: Record<string, unknown> | null;
  afterJson?: Record<string, unknown> | null;
  createdAt: string;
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

export interface PlatformOverview {
  settings: {
    instanceNameFa: string;
    instanceNameEn: string;
    deploymentMode: 'self_hosted' | 'cloud';
    allowPublicRegistration: boolean;
    inviteDeliveryMode: 'link_only' | 'smtp_optional';
  };
  stats: {
    organizations: number;
    workspaces: number;
    users: number;
    pendingInvitations: number;
  };
  organizations: Array<{
    id: string;
    slug: string;
    name: BilingualText;
    country: string;
    status: 'active' | 'suspended';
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
  kind:
    | 'party'
    | 'deal'
    | 'order'
    | 'catalog'
    | 'project'
    | 'task'
    | 'invoice'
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
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'BrandYar-OS',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const res = await fetch(path, {
    method: options.method ?? 'GET',
    headers,
    credentials: 'include',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      typeof payload?.error === 'string'
        ? payload.error
        : 'Request failed. Please try again.';
    throw new ApiError(message, res.status);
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
  cloudOnlyModules: string[];
  updater: {
    endpoint: string;
    channel: string;
    autoCheck: boolean;
  };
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


