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
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    token?: string | null;
    body?: unknown;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const res = await fetch(path, {
    method: options.method ?? 'GET',
    headers,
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
    headers: {
      Authorization: `Bearer ${token}`,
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
