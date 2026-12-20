import crypto from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { apiKeys, workspaces } from '../db/schema.ts';
import { hashToken, type AuthContext } from './auth.ts';
import { recordAuditLog } from './platformService.ts';
import { ALL_PERMISSIONS, type PermissionKey } from './rbac.ts';
import type { ApiKeySummary, CreateApiKeyResult } from '../types/os.ts';

function uid(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

/**
 * Operational permissions that can be safely delegated to scoped API keys / MCP clients.
 * Workspace IAM, member management, and settings mutation remain restricted to interactive users.
 */
export const DELEGATABLE_API_KEY_PERMISSIONS: PermissionKey[] = [
  'crm:read',
  'crm:write',
  'sales:read',
  'sales:write',
  'sales:confirm',
  'inventory:read',
  'projects:read',
  'projects:write',
  'finance:read',
  'contracts:read',
  'files:read',
  'automation:read',
];

const DELEGATABLE_SET = new Set<PermissionKey>(DELEGATABLE_API_KEY_PERMISSIONS);

// Per-API-key sliding window store (60s window)
const keyRateLimitStore = new Map<string, number[]>();
const MAX_RATE_KEYS = 5000;

function checkPerKeyRateLimit(
  keyId: string,
  maxRequestsPerMin: number,
): { allowed: true } | { allowed: false; retryAfterSec: number } {
  const now = Date.now();
  const windowMs = 60_000;
  const cutoff = now - windowMs;

  if (keyRateLimitStore.size >= MAX_RATE_KEYS && !keyRateLimitStore.has(keyId)) {
    for (const [k, list] of keyRateLimitStore.entries()) {
      if (list.length === 0 || list[list.length - 1] <= cutoff) {
        keyRateLimitStore.delete(k);
      }
    }
    if (keyRateLimitStore.size >= MAX_RATE_KEYS) {
      const oldest = keyRateLimitStore.keys().next().value;
      if (oldest) keyRateLimitStore.delete(oldest);
    }
  }

  const timestamps = (keyRateLimitStore.get(keyId) ?? []).filter(
    (ts) => ts > cutoff,
  );

  if (timestamps.length >= maxRequestsPerMin) {
    const oldestInWindow = timestamps[0] ?? now;
    const retryAfterSec = Math.max(
      1,
      Math.ceil((oldestInWindow + windowMs - now) / 1000),
    );
    keyRateLimitStore.set(keyId, timestamps);
    return { allowed: false, retryAfterSec };
  }

  timestamps.push(now);
  keyRateLimitStore.set(keyId, timestamps);
  return { allowed: true };
}

function mapApiKeyRow(row: typeof apiKeys.$inferSelect): ApiKeySummary {
  const validScopes = (Array.isArray(row.scopes) ? row.scopes : []).filter((s) =>
    ALL_PERMISSIONS.includes(s as PermissionKey),
  ) as PermissionKey[];

  return {
    id: row.id,
    name: row.name,
    keyPrefix: row.keyPrefix,
    scopes: validScopes,
    rateLimitPerMin: row.rateLimitPerMin,
    allowSensitiveActions: row.allowSensitiveActions,
    status: row.status === 'revoked' ? 'revoked' : 'active',
    createdByName: row.createdByName,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : undefined,
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : undefined,
    lastUsedIp: row.lastUsedIp ?? undefined,
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : undefined,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listWorkspaceApiKeys(
  workspaceId: string,
): Promise<ApiKeySummary[]> {
  const rows = await db
    .select()
    .from(apiKeys)
    .where(eq(apiKeys.workspaceId, workspaceId))
    .orderBy(desc(apiKeys.createdAt));

  return rows.map(mapApiKeyRow);
}

export async function createWorkspaceApiKey(
  auth: AuthContext,
  input: {
    name: string;
    scopes: PermissionKey[];
    expiresInDays?: number | null;
    rateLimitPerMin?: number;
    allowSensitiveActions?: boolean;
  },
  ipAddress?: string | null,
): Promise<CreateApiKeyResult> {
  const cleanName = input.name.trim();
  if (cleanName.length < 2) {
    throw new Error('API key name must be at least 2 characters.');
  }

  const dedupedScopes = Array.from(new Set(input.scopes));
  if (dedupedScopes.length === 0) {
    throw new Error('Select at least one permission scope for this API key.');
  }

  if (auth.dataScope !== 'all') {
    throw new Error(
      'Privilege escalation blocked: API keys require full workspace data visibility scope.',
    );
  }

  for (const scope of dedupedScopes) {
    if (!DELEGATABLE_SET.has(scope)) {
      throw new Error(`Scope "${scope}" cannot be delegated to an API key.`);
    }
    if (!auth.permissions.includes(scope)) {
      throw new Error(
        `Privilege escalation blocked: you do not hold permission "${scope}".`,
      );
    }
  }

  const rateLimit = Math.max(
    1,
    Math.min(300, Math.round(input.rateLimitPerMin ?? 60)),
  );
  const allowSensitive = Boolean(input.allowSensitiveActions);
  const expiresAt =
    typeof input.expiresInDays === 'number' && input.expiresInDays > 0
      ? new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000)
      : null;

  const rawSecret = `byk_${crypto.randomBytes(24).toString('base64url')}`;
  const keyHash = hashToken(rawSecret);
  const keyPrefix = `${rawSecret.slice(0, 10)}...${rawSecret.slice(-4)}`;
  const keyId = uid('key');

  const [inserted] = await db
    .insert(apiKeys)
    .values({
      id: keyId,
      workspaceId: auth.workspaceId,
      createdByUserId: auth.userId,
      createdByName: auth.fullName,
      name: cleanName,
      keyPrefix,
      keyHash,
      scopes: dedupedScopes,
      rateLimitPerMin: rateLimit,
      allowSensitiveActions: allowSensitive,
      status: 'active',
      expiresAt,
    })
    .returning();

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorType: 'USER',
    apiKeyId: keyId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'api_key.created',
    entityType: 'api_key',
    entityId: keyId,
    afterJson: {
      name: cleanName,
      keyPrefix,
      scopes: dedupedScopes,
      rateLimitPerMin: rateLimit,
      allowSensitiveActions: allowSensitive,
      expiresAt: expiresAt ? expiresAt.toISOString() : null,
    },
    ipAddress,
  });

  return {
    apiKey: mapApiKeyRow(inserted),
    rawSecret,
  };
}

export async function revokeWorkspaceApiKey(
  auth: AuthContext,
  keyId: string,
  ipAddress?: string | null,
): Promise<ApiKeySummary[]> {
  const [existing] = await db
    .select()
    .from(apiKeys)
    .where(and(eq(apiKeys.id, keyId), eq(apiKeys.workspaceId, auth.workspaceId)))
    .limit(1);

  if (!existing) {
    throw new Error('API key not found in this workspace.');
  }

  if (existing.status !== 'revoked') {
    await db
      .update(apiKeys)
      .set({ status: 'revoked', revokedAt: new Date() })
      .where(
        and(eq(apiKeys.id, keyId), eq(apiKeys.workspaceId, auth.workspaceId)),
      );

    await recordAuditLog({
      organizationId: auth.organizationId,
      workspaceId: auth.workspaceId,
      actorUserId: auth.userId,
      actorType: 'USER',
      apiKeyId: keyId,
      actorEmail: auth.email,
      actorName: auth.fullName,
      action: 'api_key.revoked',
      entityType: 'api_key',
      entityId: keyId,
      beforeJson: { status: existing.status, keyPrefix: existing.keyPrefix },
      afterJson: { status: 'revoked' },
      ipAddress,
    });
  }

  return listWorkspaceApiKeys(auth.workspaceId);
}

export interface McpApiKeyContext {
  keyId: string;
  keyName: string;
  keyPrefix: string;
  organizationId: string | null;
  workspaceId: string;
  workspaceNameFa: string;
  workspaceNameEn: string;
  currency: string;
  locale: string;
  scopes: PermissionKey[];
  allowSensitiveActions: boolean;
  rateLimitPerMin: number;
  ipAddress: string | null;
}

export type AuthenticateApiKeyResult =
  | { ok: true; context: McpApiKeyContext }
  | { ok: false; status: 401 | 403 | 429; error: string; retryAfterSec?: number };

export async function authenticateApiKeyToken(
  rawToken: string,
  ipAddress?: string | null,
): Promise<AuthenticateApiKeyResult> {
  const trimmed = rawToken.trim();
  if (!trimmed.startsWith('byk_') || trimmed.length < 24) {
    return { ok: false, status: 401, error: 'Invalid API key format.' };
  }

  const keyHash = hashToken(trimmed);
  const rows = await db
    .select({
      key: apiKeys,
      orgId: workspaces.organizationId,
      wsNameFa: workspaces.nameFa,
      wsNameEn: workspaces.nameEn,
      wsCurrency: workspaces.currency,
      wsLocale: workspaces.locale,
      wsStatus: workspaces.status,
    })
    .from(apiKeys)
    .innerJoin(workspaces, eq(apiKeys.workspaceId, workspaces.id))
    .where(eq(apiKeys.keyHash, keyHash))
    .limit(1);

  const row = rows[0];
  if (!row) {
    return { ok: false, status: 401, error: 'API key not recognized.' };
  }

  if (row.key.status !== 'active') {
    return { ok: false, status: 401, error: 'API key has been revoked.' };
  }

  if (row.key.expiresAt && row.key.expiresAt.getTime() <= Date.now()) {
    return { ok: false, status: 401, error: 'API key has expired.' };
  }

  if (row.wsStatus !== 'active') {
    return { ok: false, status: 403, error: 'Workspace is suspended.' };
  }

  const limitCheck = checkPerKeyRateLimit(
    row.key.id,
    row.key.rateLimitPerMin || 60,
  );
  if (!limitCheck.allowed) {
    return {
      ok: false,
      status: 429,
      retryAfterSec: limitCheck.retryAfterSec,
      error: `API key rate limit exceeded. Retry in ${limitCheck.retryAfterSec}s.`,
    };
  }

  const now = new Date();
  const shouldBumpLastUsed =
    !row.key.lastUsedAt || now.getTime() - row.key.lastUsedAt.getTime() > 30_000;
  if (shouldBumpLastUsed) {
    await db
      .update(apiKeys)
      .set({
        lastUsedAt: now,
        lastUsedIp: ipAddress ? ipAddress.slice(0, 80) : null,
      })
      .where(eq(apiKeys.id, row.key.id));
  }

  const scopes = (Array.isArray(row.key.scopes) ? row.key.scopes : []).filter(
    (s) => DELEGATABLE_SET.has(s as PermissionKey),
  ) as PermissionKey[];

  return {
    ok: true,
    context: {
      keyId: row.key.id,
      keyName: row.key.name,
      keyPrefix: row.key.keyPrefix,
      organizationId: row.orgId ?? null,
      workspaceId: row.key.workspaceId,
      workspaceNameFa: row.wsNameFa,
      workspaceNameEn: row.wsNameEn,
      currency: row.wsCurrency,
      locale: row.wsLocale,
      scopes,
      allowSensitiveActions: row.key.allowSensitiveActions,
      rateLimitPerMin: row.key.rateLimitPerMin,
      ipAddress: ipAddress ?? null,
    },
  };
}
