import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { and, asc, count, desc, eq, gt, ilike, or, sql, type SQL } from 'drizzle-orm';
import { db, getPool } from '../db/index.ts';
import {
  activities,
  auditLogs,
  employees,
  hrCustomRoles,
  hrDepartments,
  invitations,
  memberships,
  organizations,
  platformSettings,
  sessions,
  subscriptionPlans,
  users,
  workspaceModules,
  workspaces,
  type DesktopDownloadsConfig,
} from '../db/schema.ts';
import {
  createSession,
  hashPassword,
  hashToken,
  resolveEffectiveWorkspaceDataScope,
  resolveEffectiveWorkspacePermissions,
  resolveWorkspaceDepartmentContext,
  setSessionActiveWorkspace,
  verifyPassword,
  type AuthContext,
} from './auth.ts';
import { normalizeDataScope } from './dataScope.ts';
import {
  canAssignRole,
  getPermissionsForRole,
  getRbacMatrixSummary,
  redactWorkspaceStateForAuth,
  type WorkspaceRole,
} from './rbac.ts';
import { getWorkspaceState, seedWorkspaceData } from './workspaceService.ts';
import {
  getCountryProfile,
  type OnboardingBusinessTemplateId,
} from '../lib/countries.ts';
import type { DataVisibilityScope, ModuleId } from '../types/os.ts';
import { sendWorkspaceInviteEmail } from './emailService.ts';
import { getSessionSecretStatus } from './sessionSecret.ts';
import {
  CLOUD_ONLY_MODULES,
  getAppVersion,
  getDesktopCloudServerUrl,
  getDesktopConnectionMode,
  getDesktopMaxSeats,
  getProLanLockedModules,
  getRuntimeEdition,
  isDesktopEdition,
} from './edition.ts';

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

const PLAN_RANK: Record<SubscriptionPlan, number> = {
  free: 0,
  pro: 1,
  enterprise: 2,
};

export function normalizeSubscriptionPlan(raw?: string | null): SubscriptionPlan {
  if (raw === 'pro' || raw === 'enterprise') return raw;
  return 'free';
}

export function normalizeSubscriptionStatus(
  raw?: string | null,
): SubscriptionStatus {
  if (raw === 'trial' || raw === 'expired' || raw === 'cancelled') return raw;
  return 'active';
}

export function normalizeRegisteredVia(raw?: string | null): RegisteredVia {
  if (
    raw === 'desktop_offline' ||
    raw === 'desktop_online' ||
    raw === 'admin'
  ) {
    return raw;
  }
  return 'web';
}

export function resolveUserSubscription(
  userRow: {
    isPlatformAdmin?: boolean | null;
    subscriptionPlan?: string | null;
    subscriptionStatus?: string | null;
    subscriptionExpiresAt?: Date | null;
    trialUsedAt?: Date | null;
    desktopOnlineAccess?: boolean | null;
    maxSeatsOverride?: number | null;
    registeredVia?: string | null;
    lastDesktopSyncAt?: Date | null;
  },
  orgRow?: {
    subscriptionPlan?: string | null;
    subscriptionStatus?: string | null;
    subscriptionExpiresAt?: Date | null;
    trialUsedAt?: Date | null;
    maxSeats?: number | null;
  } | null,
  options?: {
    defaultTrialDays?: number;
  },
): UserSubscriptionSummary {
  const nowMs = Date.now();
  const userPlan = normalizeSubscriptionPlan(userRow.subscriptionPlan);
  const userStatus = normalizeSubscriptionStatus(userRow.subscriptionStatus);
  const userExp = userRow.subscriptionExpiresAt ?? null;
  const userExpired = userExp !== null && userExp.getTime() < nowMs;
  const userActive =
    !userExpired && (userStatus === 'active' || userStatus === 'trial');

  let effectivePlan: SubscriptionPlan = userPlan;
  let effectiveStatus: SubscriptionStatus =
    userExpired && (userStatus === 'active' || userStatus === 'trial')
      ? 'expired'
      : userStatus;
  let effectiveExp: Date | null = userExp;

  let orgPlan: SubscriptionPlan = 'free';
  let orgStatus: SubscriptionStatus = 'active';
  let orgExp: Date | null = null;
  let orgExpired = false;

  if (orgRow) {
    orgPlan = normalizeSubscriptionPlan(orgRow.subscriptionPlan);
    orgStatus = normalizeSubscriptionStatus(orgRow.subscriptionStatus);
    orgExp = orgRow.subscriptionExpiresAt ?? null;
    orgExpired = orgExp !== null && orgExp.getTime() < nowMs;
    const orgActive =
      !orgExpired && (orgStatus === 'active' || orgStatus === 'trial');
    if (
      orgActive &&
      (!userActive || PLAN_RANK[orgPlan] > PLAN_RANK[effectivePlan])
    ) {
      effectivePlan = orgPlan;
      effectiveStatus = orgStatus;
      effectiveExp = orgExp;
    } else if (
      effectivePlan === 'free' &&
      orgPlan !== 'free' &&
      (orgExpired || orgStatus === 'expired')
    ) {
      effectivePlan = orgPlan;
      effectiveStatus = 'expired';
      effectiveExp = orgExp;
    }
  }

  const isExpired =
    effectiveStatus === 'expired' ||
    (effectiveExp !== null && effectiveExp.getTime() < nowMs);
  const isEntitledStatus =
    !isExpired && (effectiveStatus === 'active' || effectiveStatus === 'trial');
  const desktopOnlineAccess = Boolean(userRow.desktopOnlineAccess);
  const canUseDesktopOnline =
    isEntitledStatus &&
    (desktopOnlineAccess ||
      effectivePlan === 'pro' ||
      effectivePlan === 'enterprise');
  const isPlatformAdmin = Boolean(userRow.isPlatformAdmin);
  const hasCloudPanelAccess =
    isDesktopEdition() ||
    isPlatformAdmin ||
    (isEntitledStatus &&
      (effectivePlan === 'pro' ||
        effectivePlan === 'enterprise' ||
        desktopOnlineAccess));

  const trialUsed = Boolean(
    userRow.trialUsedAt ||
      orgRow?.trialUsedAt ||
      userStatus === 'trial' ||
      (orgRow && orgStatus === 'trial') ||
      (userStatus === 'expired' && userPlan !== 'free') ||
      (orgRow && (orgStatus === 'expired' || orgExpired) && orgPlan !== 'free'),
  );
  const canStartTrial = !hasCloudPanelAccess && !trialUsed;
  const trialDays = Math.max(
    1,
    Math.min(90, Math.round(options?.defaultTrialDays ?? 30)),
  );
  const trialDaysRemaining =
    effectiveStatus === 'trial' && effectiveExp && !isExpired
      ? Math.max(
          1,
          Math.ceil((effectiveExp.getTime() - nowMs) / (24 * 60 * 60 * 1000)),
        )
      : effectiveStatus === 'trial' && isExpired
        ? 0
        : null;

  const defaultSeats =
    effectivePlan === 'enterprise' ? 10 : effectivePlan === 'pro' ? 3 : 3;
  const maxSeats =
    typeof orgRow?.maxSeats === 'number' && orgRow.maxSeats > 0
      ? orgRow.maxSeats
      : typeof userRow.maxSeatsOverride === 'number' && userRow.maxSeatsOverride > 0
        ? userRow.maxSeatsOverride
        : defaultSeats;

  return {
    plan: effectivePlan,
    status: effectiveStatus,
    expiresAt: effectiveExp ? effectiveExp.toISOString() : null,
    isExpired,
    desktopOnlineAccess,
    canUseDesktopOnline,
    hasCloudPanelAccess,
    trialUsed,
    canStartTrial,
    trialDays,
    trialDaysRemaining,
    maxSeats,
    registeredVia: normalizeRegisteredVia(userRow.registeredVia),
    lastDesktopSyncAt: userRow.lastDesktopSyncAt
      ? userRow.lastDesktopSyncAt.toISOString()
      : null,
  };
}

export async function getUserEffectiveSubscription(
  userId: string,
  organizationId?: string | null,
): Promise<UserSubscriptionSummary> {
  const [userRow] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!userRow) {
    return resolveUserSubscription({});
  }
  let orgRow: typeof organizations.$inferSelect | null = null;
  if (organizationId) {
    const [foundOrg] = await db
      .select()
      .from(organizations)
      .where(eq(organizations.id, organizationId))
      .limit(1);
    orgRow = foundOrg ?? null;
  } else {
    const [ownedOrg] = await db
      .select()
      .from(organizations)
      .where(eq(organizations.ownerUserId, userId))
      .limit(1);
    orgRow = ownedOrg ?? null;
  }

  let defaultTrialDays = 30;
  try {
    const [proPlan] = await db
      .select({ trialDays: subscriptionPlans.trialDays })
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.code, 'pro'))
      .limit(1);
    if (proPlan && typeof proPlan.trialDays === 'number' && proPlan.trialDays > 0) {
      defaultTrialDays = proPlan.trialDays;
    }
  } catch {
    defaultTrialDays = 30;
  }

  return resolveUserSubscription(userRow, orgRow, { defaultTrialDays });
}

function uid(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function makeSlug(name: string, fallback: string): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || fallback;
  return `${base}-${crypto.randomBytes(3).toString('hex')}`;
}

export async function recordAuditLog(input: {
  organizationId?: string | null;
  workspaceId?: string | null;
  actorUserId?: string | null;
  actorType?: 'USER' | 'MCP_AGENT';
  apiKeyId?: string | null;
  actorEmail: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  beforeJson?: Record<string, unknown> | null;
  afterJson?: Record<string, unknown> | null;
  ipAddress?: string | null;
}): Promise<void> {
  await db.insert(auditLogs).values({
    id: uid('aud'),
    organizationId: input.organizationId ?? null,
    workspaceId: input.workspaceId ?? null,
    actorUserId: input.actorUserId ?? null,
    actorType: input.actorType ?? 'USER',
    apiKeyId: input.apiKeyId ?? null,
    actorEmail: input.actorEmail,
    actorName: input.actorName,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    beforeJson: input.beforeJson ?? null,
    afterJson: input.afterJson ?? null,
    ipAddress: input.ipAddress ?? null,
  });
}

export async function getPublicPlatformConfig() {
  const [settingsRow] = await db
    .select()
    .from(platformSettings)
    .where(eq(platformSettings.id, 'default'))
    .limit(1);

  const existingUsers = await db.select({ id: users.id }).from(users).limit(1);
  const isFirstRunBootstrap = existingUsers.length === 0;

  return {
    instanceName: {
      fa: settingsRow?.instanceNameFa ?? 'برندیار',
      en: settingsRow?.instanceNameEn ?? 'Brandyar',
    },
    deploymentMode: (settingsRow?.deploymentMode ?? 'self_hosted') as
      | 'self_hosted'
      | 'cloud',
    allowPublicRegistration:
      isFirstRunBootstrap || (settingsRow?.allowPublicRegistration ?? true),
    inviteDeliveryMode: (settingsRow?.inviteDeliveryMode ?? 'link_only') as
      | 'link_only'
      | 'smtp_optional',
    isFirstRunBootstrap,
    edition: getRuntimeEdition(),
    isDesktop: isDesktopEdition(),
    appVersion: getAppVersion(),
    maxSeats: getDesktopMaxSeats(),
    cloudOnlyModules: isDesktopEdition() ? [...CLOUD_ONLY_MODULES] : [],
    proLanLockedModules: isDesktopEdition() ? getProLanLockedModules() : [],
    cloudServerUrl: getDesktopCloudServerUrl(),
    connectionMode: getDesktopConnectionMode(),
  };
}

export interface UserWorkspaceSummary {
  id: string;
  slug: string;
  name: { fa: string; en: string };
  organizationId: string | null;
  organizationName: { fa: string; en: string };
  role: WorkspaceRole;
  currency: string;
  locale: string;
  dataScope?: DataVisibilityScope;
}

export async function getUserWorkspaces(
  userId: string,
): Promise<UserWorkspaceSummary[]> {
  const rows = await db
    .select({
      id: workspaces.id,
      slug: workspaces.slug,
      nameFa: workspaces.nameFa,
      nameEn: workspaces.nameEn,
      organizationId: workspaces.organizationId,
      orgNameFa: organizations.nameFa,
      orgNameEn: organizations.nameEn,
      role: memberships.role,
      dataScope: memberships.dataScope,
      currency: workspaces.currency,
      locale: workspaces.locale,
    })
    .from(memberships)
    .innerJoin(workspaces, eq(memberships.workspaceId, workspaces.id))
    .leftJoin(organizations, eq(workspaces.organizationId, organizations.id))
    .where(
      and(
        eq(memberships.userId, userId),
        eq(memberships.status, 'active'),
        eq(workspaces.status, 'active'),
      ),
    )
    .orderBy(asc(memberships.createdAt));

  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: { fa: r.nameFa, en: r.nameEn },
    organizationId: r.organizationId ?? null,
    organizationName: {
      fa: r.orgNameFa ?? r.nameFa,
      en: r.orgNameEn ?? r.nameEn,
    },
    role: r.role as WorkspaceRole,
    dataScope: normalizeDataScope(r.dataScope),
    currency: r.currency,
    locale: r.locale,
  }));
}

export async function createOrganizationAndWorkspaceForUser(input: {
  userId: string;
  email: string;
  fullName: string;
  organizationName: string;
  workspaceName: string;
  preset?: 'iran' | 'global';
  countryCode?: string;
  locale?: string;
  businessTemplate?: OnboardingBusinessTemplateId;
  enabledModules?: ModuleId[];
  businessTaxId?: string;
  teamSize?: string;
  includeDemoData?: boolean;
  ipAddress?: string | null;
}) {
  const orgId = uid('org');
  const workspaceId = uid('ws');
  const resolvedCountryCode = getCountryProfile(
    input.countryCode || (input.preset === 'iran' ? 'IR' : 'US'),
  ).code;
  const resolvedPreset: 'iran' | 'global' =
    resolvedCountryCode === 'IR' ? 'iran' : 'global';
  const includeDemo = input.includeDemoData ?? true;

  await db.insert(organizations).values({
    id: orgId,
    slug: makeSlug(input.organizationName, 'org'),
    nameFa: input.organizationName,
    nameEn: input.organizationName,
    country: resolvedCountryCode,
    status: 'active',
    ownerUserId: input.userId,
  });

  await seedWorkspaceData(workspaceId, {
    organizationId: orgId,
    nameFa: input.workspaceName,
    nameEn: input.workspaceName,
    preset: resolvedPreset,
    countryCode: resolvedCountryCode,
    locale: input.locale,
    businessTemplate: input.businessTemplate,
    enabledModules: input.enabledModules,
    businessTaxId: input.businessTaxId,
    teamSize: input.teamSize,
    ownerUserId: input.userId,
    includeDemoData: includeDemo,
  });

  await recordAuditLog({
    organizationId: orgId,
    workspaceId,
    actorUserId: input.userId,
    actorEmail: input.email,
    actorName: input.fullName,
    action: 'organization.created',
    entityType: 'organization',
    entityId: orgId,
    afterJson: {
      organizationName: input.organizationName,
      workspaceName: input.workspaceName,
      countryCode: resolvedCountryCode,
      locale: input.locale,
      businessTemplate: input.businessTemplate,
      enabledModules: input.enabledModules,
      includeDemoData: includeDemo,
    },
    ipAddress: input.ipAddress,
  });

  return { orgId, workspaceId };
}

export async function createWorkspaceInOrganization(
  auth: AuthContext,
  input: {
    nameFa: string;
    nameEn: string;
    preset?: 'iran' | 'global';
    countryCode?: string;
    locale?: string;
    businessTemplate?: OnboardingBusinessTemplateId;
    enabledModules?: ModuleId[];
    includeDemoData?: boolean;
  },
  ipAddress?: string | null,
) {
  const resolvedCountryCode = getCountryProfile(
    input.countryCode || (input.preset === 'iran' ? 'IR' : 'US'),
  ).code;
  const resolvedPreset: 'iran' | 'global' =
    resolvedCountryCode === 'IR' ? 'iran' : 'global';

  let orgId = auth.organizationId;
  if (!orgId) {
    orgId = uid('org');
    await db.insert(organizations).values({
      id: orgId,
      slug: makeSlug(input.nameEn, 'org'),
      nameFa: input.nameFa,
      nameEn: input.nameEn,
      country: resolvedCountryCode,
      status: 'active',
      ownerUserId: auth.userId,
    });
  }

  const includeDemo = input.includeDemoData ?? true;
  const workspaceId = uid('ws');
  await seedWorkspaceData(workspaceId, {
    organizationId: orgId,
    nameFa: input.nameFa,
    nameEn: input.nameEn,
    preset: resolvedPreset,
    countryCode: resolvedCountryCode,
    locale: input.locale,
    businessTemplate: input.businessTemplate,
    enabledModules: input.enabledModules,
    ownerUserId: auth.userId,
    includeDemoData: includeDemo,
  });

  await setSessionActiveWorkspace(auth.rawToken, workspaceId);

  await recordAuditLog({
    organizationId: orgId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'workspace.created',
    entityType: 'workspace',
    entityId: workspaceId,
    afterJson: {
      nameFa: input.nameFa,
      nameEn: input.nameEn,
      countryCode: resolvedCountryCode,
      locale: input.locale,
      businessTemplate: input.businessTemplate,
      enabledModules: input.enabledModules,
      includeDemoData: includeDemo,
    },
    ipAddress,
  });

  const ownerPermissions = getPermissionsForRole('owner');
  const [rawState, availableWorkspaces, subscription] = await Promise.all([
    getWorkspaceState(workspaceId),
    getUserWorkspaces(auth.userId),
    getUserEffectiveSubscription(auth.userId, orgId),
  ]);

  return {
    user: {
      id: auth.userId,
      email: auth.email,
      fullName: auth.fullName,
      role: 'owner' as WorkspaceRole,
      dataScope: 'all' as DataVisibilityScope,
      permissions: ownerPermissions,
      isPlatformAdmin: isDesktopEdition() ? false : auth.isPlatformAdmin,
      subscription,
    },
    workspaces: availableWorkspaces,
    state: redactWorkspaceStateForAuth(
      rawState,
      subscription.hasCloudPanelAccess ? ownerPermissions : [],
      { userId: auth.userId, dataScope: 'all' },
    ),
  };
}

export async function switchUserActiveWorkspace(
  auth: AuthContext,
  targetWorkspaceId: string,
  ipAddress?: string | null,
) {
  const [mem] = await db
    .select({
      workspaceId: memberships.workspaceId,
      role: memberships.role,
      dataScope: memberships.dataScope,
      organizationId: workspaces.organizationId,
    })
    .from(memberships)
    .innerJoin(workspaces, eq(memberships.workspaceId, workspaces.id))
    .where(
      and(
        eq(memberships.userId, auth.userId),
        eq(memberships.workspaceId, targetWorkspaceId),
        eq(memberships.status, 'active'),
        eq(workspaces.status, 'active'),
      ),
    )
    .limit(1);

  if (!mem) {
    throw new Error('You do not have active access to the selected workspace.');
  }

  await setSessionActiveWorkspace(auth.rawToken, targetWorkspaceId);

  await recordAuditLog({
    organizationId: mem.organizationId,
    workspaceId: targetWorkspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'workspace.switched',
    entityType: 'workspace',
    entityId: targetWorkspaceId,
    beforeJson: { workspaceId: auth.workspaceId },
    afterJson: { workspaceId: targetWorkspaceId },
    ipAddress,
  });

  const role = mem.role as WorkspaceRole;
  const [rawState, availableWorkspaces, permissions, dataScope, deptCtx, subscription] =
    await Promise.all([
      getWorkspaceState(targetWorkspaceId),
      getUserWorkspaces(auth.userId),
      resolveEffectiveWorkspacePermissions(targetWorkspaceId, auth.email, role),
      resolveEffectiveWorkspaceDataScope(
        targetWorkspaceId,
        auth.email,
        role,
        mem.dataScope,
      ),
      resolveWorkspaceDepartmentContext(targetWorkspaceId, auth.userId, auth.email),
      getUserEffectiveSubscription(auth.userId, mem.organizationId),
    ]);

  return {
    user: {
      id: auth.userId,
      email: auth.email,
      fullName: auth.fullName,
      role,
      dataScope,
      departmentId: deptCtx.departmentId,
      departmentName: deptCtx.departmentName,
      departmentUserIds: deptCtx.departmentUserIds,
      isDepartmentManager: deptCtx.isDepartmentManager,
      permissions,
      isPlatformAdmin: isDesktopEdition() ? false : auth.isPlatformAdmin,
      subscription,
    },
    workspaces: availableWorkspaces,
    state: redactWorkspaceStateForAuth(
      rawState,
      subscription.hasCloudPanelAccess ? permissions : [],
      {
        userId: auth.userId,
        dataScope,
        departmentUserIds: deptCtx.departmentUserIds,
      },
    ),
  };
}

export async function getWorkspaceGovernance(workspaceId: string) {
  const [wsRow] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  const [orgRow] = wsRow?.organizationId
    ? await db
        .select()
        .from(organizations)
        .where(eq(organizations.id, wsRow.organizationId))
        .limit(1)
    : [];

  const [memberRows, inviteRows, auditRows, employeeRows, customRoleRows] =
    await Promise.all([
      db
        .select({
          membershipId: memberships.id,
          userId: users.id,
          fullName: users.fullName,
          email: users.email,
          role: memberships.role,
          dataScope: memberships.dataScope,
          status: memberships.status,
          isPlatformAdmin: users.isPlatformAdmin,
          joinedAt: memberships.createdAt,
        })
        .from(memberships)
        .innerJoin(users, eq(memberships.userId, users.id))
        .where(eq(memberships.workspaceId, workspaceId))
        .orderBy(asc(memberships.createdAt)),
      db
        .select()
        .from(invitations)
        .where(eq(invitations.workspaceId, workspaceId))
        .orderBy(desc(invitations.createdAt))
        .limit(30),
      db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.workspaceId, workspaceId))
        .orderBy(desc(auditLogs.createdAt))
        .limit(50),
      db
        .select({
          id: employees.id,
          employeeCode: employees.employeeCode,
          email: employees.email,
          roleFa: employees.roleFa,
          roleEn: employees.roleEn,
          departmentId: employees.departmentId,
          departmentFa: employees.departmentFa,
          departmentEn: employees.departmentEn,
          status: employees.status,
          customRoleId: employees.customRoleId,
          customPermissions: employees.customPermissions,
        })
        .from(employees)
        .where(eq(employees.workspaceId, workspaceId)),
      db
        .select({
          id: hrCustomRoles.id,
          nameFa: hrCustomRoles.nameFa,
          nameEn: hrCustomRoles.nameEn,
          permissions: hrCustomRoles.permissions,
          dataScope: hrCustomRoles.dataScope,
        })
        .from(hrCustomRoles)
        .where(eq(hrCustomRoles.workspaceId, workspaceId)),
    ]);

  const customRoleMap = new Map(customRoleRows.map((r) => [r.id, r]));
  const employeeByEmail = new Map<string, (typeof employeeRows)[number]>();
  for (const emp of employeeRows) {
    employeeByEmail.set(emp.email.trim().toLowerCase(), emp);
  }

  return {
    organization: orgRow
      ? {
          id: orgRow.id,
          slug: orgRow.slug,
          name: { fa: orgRow.nameFa, en: orgRow.nameEn },
          country: orgRow.country,
          status: orgRow.status,
        }
      : null,
    members: memberRows.map((m) => {
      const emp = employeeByEmail.get(m.email.trim().toLowerCase());
      const customRole = emp?.customRoleId
        ? customRoleMap.get(emp.customRoleId)
        : undefined;
      const directPermCount = Array.isArray(emp?.customPermissions)
        ? emp.customPermissions.length
        : 0;
      const rolePermCount = Array.isArray(customRole?.permissions)
        ? customRole.permissions.length
        : 0;
      const memberScope =
        m.role === 'owner' || m.role === 'admin'
          ? ('all' as DataVisibilityScope)
          : normalizeDataScope(m.dataScope);
      const customRoleScope: DataVisibilityScope = customRole
        ? normalizeDataScope(customRole.dataScope)
        : 'all';
      const effectiveDataScope: DataVisibilityScope =
        m.role === 'owner' || m.role === 'admin'
          ? 'all'
          : memberScope === 'own'
            ? 'own'
            : memberScope === 'department'
              ? 'department'
              : customRoleScope;
      return {
        membershipId: m.membershipId,
        userId: m.userId,
        fullName: m.fullName,
        email: m.email,
        role: m.role as WorkspaceRole,
        dataScope: memberScope,
        effectiveDataScope,
        status: m.status as 'active' | 'suspended',
        isPlatformAdmin: m.isPlatformAdmin,
        joinedAt: m.joinedAt.toISOString(),
        hrEmployee: emp
          ? {
              id: emp.id,
              employeeCode: emp.employeeCode ?? undefined,
              role: { fa: emp.roleFa, en: emp.roleEn },
              departmentId: emp.departmentId ?? null,
              department: { fa: emp.departmentFa, en: emp.departmentEn },
              status: emp.status as 'active' | 'on_leave' | 'inactive',
              customRoleId: emp.customRoleId ?? undefined,
              customRoleName: customRole
                ? { fa: customRole.nameFa, en: customRole.nameEn }
                : undefined,
              customRoleDataScope: customRole
                ? normalizeDataScope(customRole.dataScope)
                : undefined,
              customPermissionsCount:
                directPermCount > 0 ? directPermCount : rolePermCount,
            }
          : null,
      };
    }),
    invitations: inviteRows.map((inv) => {
      const emp = employeeByEmail.get(inv.email.trim().toLowerCase());
      return {
        id: inv.id,
        email: inv.email,
        role: inv.role as WorkspaceRole,
        dataScope:
          inv.role === 'owner' || inv.role === 'admin'
            ? ('all' as DataVisibilityScope)
            : normalizeDataScope(inv.dataScope),
        tokenHint: inv.tokenHint,
        status: inv.status as 'pending' | 'accepted' | 'revoked',
        expiresAt: inv.expiresAt.toISOString(),
        createdAt: inv.createdAt.toISOString(),
        linkedEmployeeId: emp?.id ?? null,
      };
    }),
    auditLogs: auditRows.map((log) => ({
      id: log.id,
      actorType: (log.actorType === 'MCP_AGENT' ? 'MCP_AGENT' : 'USER') as
        | 'USER'
        | 'MCP_AGENT',
      apiKeyId: log.apiKeyId ?? null,
      actorName: log.actorName,
      actorEmail: log.actorEmail,
      action: log.action,
      entityType: log.entityType,
      entityId: log.entityId,
      beforeJson: log.beforeJson,
      afterJson: log.afterJson,
      createdAt: log.createdAt.toISOString(),
    })),
    rbacMatrix: getRbacMatrixSummary(),
  };
}

export interface PaginatedAuditLogItem {
  id: string;
  workspaceId: string | null;
  organizationId: string | null;
  actorType: 'USER' | 'MCP_AGENT';
  apiKeyId: string | null;
  actorName: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  ipAddress: string | null;
  beforeJson: Record<string, unknown> | null;
  afterJson: Record<string, unknown> | null;
  createdAt: string;
}

export interface PaginatedAuditLogsResult {
  items: PaginatedAuditLogItem[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

function escapeIlikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export async function queryAuditLogsPaginated(options: {
  workspaceId?: string | null;
  page?: number;
  pageSize?: number;
  q?: string;
  actorType?: 'USER' | 'MCP_AGENT' | 'all';
  entityType?: string;
}): Promise<PaginatedAuditLogsResult> {
  const pageSize = Math.max(5, Math.min(100, Math.floor(options.pageSize ?? 20)));
  const requestedPage = Math.max(1, Math.min(10000, Math.floor(options.page ?? 1)));

  const conditions: SQL[] = [];
  if (options.workspaceId) {
    conditions.push(eq(auditLogs.workspaceId, options.workspaceId));
  }
  if (options.actorType === 'USER' || options.actorType === 'MCP_AGENT') {
    conditions.push(eq(auditLogs.actorType, options.actorType));
  }
  const cleanEntityType = options.entityType?.trim();
  if (cleanEntityType && cleanEntityType !== 'all') {
    conditions.push(eq(auditLogs.entityType, cleanEntityType));
  }
  const cleanQ = options.q?.trim();
  if (cleanQ) {
    const pattern = `%${escapeIlikePattern(cleanQ.slice(0, 100))}%`;
    const searchCond = or(
      ilike(auditLogs.action, pattern),
      ilike(auditLogs.actorName, pattern),
      ilike(auditLogs.actorEmail, pattern),
      ilike(auditLogs.entityType, pattern),
      ilike(auditLogs.entityId, pattern),
    );
    if (searchCond) {
      conditions.push(searchCond);
    }
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [countRow] = await db
    .select({ total: count() })
    .from(auditLogs)
    .where(whereClause);

  const total = Number(countRow?.total ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requestedPage, totalPages);
  const offset = (page - 1) * pageSize;

  const rows = await db
    .select()
    .from(auditLogs)
    .where(whereClause)
    .orderBy(desc(auditLogs.createdAt))
    .limit(pageSize)
    .offset(offset);

  return {
    items: rows.map((log) => ({
      id: log.id,
      workspaceId: log.workspaceId ?? null,
      organizationId: log.organizationId ?? null,
      actorType: (log.actorType === 'MCP_AGENT' ? 'MCP_AGENT' : 'USER') as
        | 'USER'
        | 'MCP_AGENT',
      apiKeyId: log.apiKeyId ?? null,
      actorName: log.actorName,
      actorEmail: log.actorEmail,
      action: log.action,
      entityType: log.entityType,
      entityId: log.entityId,
      ipAddress: log.ipAddress ?? null,
      beforeJson: (log.beforeJson as Record<string, unknown> | null) ?? null,
      afterJson: (log.afterJson as Record<string, unknown> | null) ?? null,
      createdAt: log.createdAt.toISOString(),
    })),
    page,
    pageSize,
    total,
    totalPages,
  };
}

export async function getOrganizationSeatUsage(organizationId: string): Promise<{
  activeMembers: number;
  pendingInvites: number;
  purchasedSeats: number;
  subscriptionPlanId: string | null;
}> {
  const [org] = await db
    .select({
      id: organizations.id,
      maxSeats: organizations.maxSeats,
      subscriptionPlan: organizations.subscriptionPlan,
      subscriptionPlanId: organizations.subscriptionPlanId,
    })
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .limit(1);

  const activeMembers = await db
    .select({ email: users.email })
    .from(memberships)
    .innerJoin(workspaces, eq(memberships.workspaceId, workspaces.id))
    .innerJoin(users, eq(memberships.userId, users.id))
    .where(
      and(
        eq(workspaces.organizationId, organizationId),
        eq(memberships.status, 'active'),
        eq(users.status, 'active'),
      ),
    );
  const activeEmails = new Set<string>(
    activeMembers.map((m) => m.email.trim().toLowerCase()),
  );

  const pendingInvs = await db
    .select({ email: invitations.email })
    .from(invitations)
    .where(
      and(
        eq(invitations.organizationId, organizationId),
        eq(invitations.status, 'pending'),
        gt(invitations.expiresAt, new Date()),
      ),
    );
  const pendingOnly = new Set<string>();
  for (const inv of pendingInvs) {
    const em = inv.email.trim().toLowerCase();
    if (!activeEmails.has(em)) pendingOnly.add(em);
  }

  let purchasedSeats = Number(org?.maxSeats || 0);
  if (purchasedSeats <= 0 && org?.subscriptionPlanId) {
    const [plan] = await db
      .select({
        includedSeats: subscriptionPlans.includedSeats,
        maxSeats: subscriptionPlans.maxSeats,
      })
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.id, org.subscriptionPlanId))
      .limit(1);
    if (plan) {
      purchasedSeats = Number(plan.includedSeats || plan.maxSeats || 3);
    }
  }
  if (purchasedSeats <= 0) {
    purchasedSeats =
      org?.subscriptionPlan === 'enterprise'
        ? 10
        : org?.subscriptionPlan === 'pro'
          ? 3
          : 3;
  }

  return {
    activeMembers: activeEmails.size,
    pendingInvites: pendingOnly.size,
    purchasedSeats,
    subscriptionPlanId: org?.subscriptionPlanId ?? null,
  };
}

async function enforceOrganizationSeatLimit(
  organizationId: string,
  candidateEmail: string,
  includePendingInvites: boolean,
): Promise<void> {
  const [org] = await db
    .select({
      id: organizations.id,
      maxSeats: organizations.maxSeats,
      subscriptionPlan: organizations.subscriptionPlan,
      subscriptionPlanId: organizations.subscriptionPlanId,
    })
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .limit(1);
  if (!org) return;

  // org.maxSeats stores the exact purchased seat count for this organization.
  let seatLimit = Number(org.maxSeats || 0);
  if (seatLimit <= 0 && org.subscriptionPlanId) {
    const [plan] = await db
      .select({
        includedSeats: subscriptionPlans.includedSeats,
        maxSeats: subscriptionPlans.maxSeats,
      })
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.id, org.subscriptionPlanId))
      .limit(1);
    if (plan) {
      seatLimit = Number(plan.includedSeats || plan.maxSeats || 0);
    }
  }
  if (seatLimit <= 0) {
    seatLimit =
      org.subscriptionPlan === 'enterprise'
        ? 10
        : org.subscriptionPlan === 'pro'
          ? 3
          : 3;
  }

  // Count distinct active member emails across all workspaces in this organization
  const activeMembers = await db
    .select({ email: users.email })
    .from(memberships)
    .innerJoin(workspaces, eq(memberships.workspaceId, workspaces.id))
    .innerJoin(users, eq(memberships.userId, users.id))
    .where(
      and(
        eq(workspaces.organizationId, organizationId),
        eq(memberships.status, 'active'),
        eq(users.status, 'active'),
      ),
    );

  const occupiedEmails = new Set<string>(
    activeMembers.map((m) => m.email.trim().toLowerCase()),
  );
  const normalizedCandidate = candidateEmail.trim().toLowerCase();
  if (occupiedEmails.has(normalizedCandidate)) {
    return;
  }

  if (includePendingInvites) {
    const pendingInvs = await db
      .select({ email: invitations.email })
      .from(invitations)
      .where(
        and(
          eq(invitations.organizationId, organizationId),
          eq(invitations.status, 'pending'),
          gt(invitations.expiresAt, new Date()),
        ),
      );
    for (const inv of pendingInvs) {
      occupiedEmails.add(inv.email.trim().toLowerCase());
    }
    if (occupiedEmails.has(normalizedCandidate)) {
      return;
    }
  }

  if (occupiedEmails.size >= seatLimit) {
    throw new Error(
      `Organization seat limit reached (${seatLimit} active seats purchased). Add more seats or upgrade in Settings > Billing.`,
    );
  }
}

const DEFAULT_ROLE_LABELS: Record<WorkspaceRole, { fa: string; en: string }> = {
  owner: { fa: 'مالک فضای کاری', en: 'Workspace Owner' },
  admin: { fa: 'مدیر سیستم', en: 'System Admin' },
  manager: { fa: 'مدیر عملیات', en: 'Operations Manager' },
  member: { fa: 'کارشناس', en: 'Team Member' },
  viewer: { fa: 'مشاهده‌گر', en: 'Viewer' },
};

async function isHrModuleEnabled(workspaceId: string): Promise<boolean> {
  const [row] = await db
    .select({ enabled: workspaceModules.enabled })
    .from(workspaceModules)
    .where(
      and(
        eq(workspaceModules.workspaceId, workspaceId),
        eq(workspaceModules.moduleId, 'hr'),
      ),
    )
    .limit(1);
  return row ? row.enabled : true;
}

async function ensureHrEmployeeForTeamMember(
  auth: AuthContext,
  input: {
    email: string;
    fullName?: string;
    workspaceRole: WorkspaceRole;
    roleTitle?: string;
    departmentId?: string | null;
    customRoleId?: string | null;
  },
  ipAddress?: string | null,
): Promise<string> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const [existing] = await db
    .select({ id: employees.id })
    .from(employees)
    .where(
      and(
        eq(employees.workspaceId, auth.workspaceId),
        eq(employees.email, normalizedEmail),
      ),
    )
    .limit(1);
  if (existing) {
    return existing.id;
  }

  let resolvedDeptId: string | null = input.departmentId?.trim() || null;
  let resolvedDeptFa = 'عملیات';
  let resolvedDeptEn = 'Operations';
  if (resolvedDeptId) {
    const [dept] = await db
      .select()
      .from(hrDepartments)
      .where(
        and(
          eq(hrDepartments.workspaceId, auth.workspaceId),
          eq(hrDepartments.id, resolvedDeptId),
        ),
      )
      .limit(1);
    if (dept) {
      resolvedDeptFa = dept.nameFa;
      resolvedDeptEn = dept.nameEn;
    } else {
      resolvedDeptId = null;
    }
  }

  let resolvedCustomRoleId: string | null = input.customRoleId?.trim() || null;
  if (resolvedCustomRoleId) {
    const [cr] = await db
      .select({ id: hrCustomRoles.id })
      .from(hrCustomRoles)
      .where(
        and(
          eq(hrCustomRoles.workspaceId, auth.workspaceId),
          eq(hrCustomRoles.id, resolvedCustomRoleId),
        ),
      )
      .limit(1);
    if (!cr) {
      resolvedCustomRoleId = null;
    }
  }

  const [{ totalEmp }] = await db
    .select({ totalEmp: sql<number>`count(*)::int` })
    .from(employees)
    .where(eq(employees.workspaceId, auth.workspaceId));

  const empId = uid('emp');
  const code = `EMP-${101 + (Number(totalEmp) || 0)}`;
  const fallbackName = normalizedEmail.split('@')[0] || 'Team Member';
  const cleanName = input.fullName?.trim() || fallbackName;
  const roleDefaults =
    DEFAULT_ROLE_LABELS[input.workspaceRole] ?? DEFAULT_ROLE_LABELS.member;
  const roleFa = input.roleTitle?.trim() || roleDefaults.fa;
  const roleEn = input.roleTitle?.trim() || roleDefaults.en;

  await db.insert(employees).values({
    id: empId,
    workspaceId: auth.workspaceId,
    employeeCode: code,
    nameFa: cleanName,
    nameEn: cleanName,
    roleFa,
    roleEn,
    departmentFa: resolvedDeptFa,
    departmentEn: resolvedDeptEn,
    departmentId: resolvedDeptId,
    email: normalizedEmail,
    phone: null,
    status: 'active',
    customRoleId: resolvedCustomRoleId,
    customPermissions: [],
    compensationPlanId: null,
    compensationType: 'fixed',
    commissionTierMode: 'marginal',
    baseSalaryCents: 0,
    flatCommissionBps: 0,
    commissionTiers: [],
    monthlySalesCents: 0,
    annualLeaveQuotaDays: 26,
  });

  await db.insert(activities).values({
    id: uid('act'),
    workspaceId: auth.workspaceId,
    entityType: 'workspace',
    entityId: empId,
    actorType: 'USER',
    actorNameFa: auth.fullName,
    actorNameEn: auth.fullName,
    eventName: 'hr.employee.created',
    summaryFa: `پرونده پرسنل برای «${cleanName}» (${code}) از بخش تیم ایجاد شد.`,
    summaryEn: `Created HR staff profile for "${cleanName}" (${code}).`,
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'hr.employee.created',
    entityType: 'employee',
    entityId: empId,
    afterJson: {
      employeeCode: code,
      email: normalizedEmail,
      roleEn,
      source: 'team_sync',
    },
    ipAddress,
  });

  return empId;
}

export async function assertInvitationSeatEligibility(
  auth: AuthContext,
  email: string,
  role: WorkspaceRole,
): Promise<{ alreadyMember: boolean; normalizedEmail: string }> {
  if (!canAssignRole(auth.role, role)) {
    throw new Error('You cannot assign a role higher than or equal to Owner.');
  }
  const normalizedEmail = email.trim().toLowerCase();
  const existingMember = await db
    .select({ id: memberships.id })
    .from(memberships)
    .innerJoin(users, eq(memberships.userId, users.id))
    .where(
      and(
        eq(memberships.workspaceId, auth.workspaceId),
        eq(users.email, normalizedEmail),
      ),
    )
    .limit(1);
  if (existingMember.length > 0) {
    return { alreadyMember: true, normalizedEmail };
  }

  const initialDesktopCap = getDesktopMaxSeats();
  if (initialDesktopCap !== null) {
    const activeUsers = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.status, 'active'));
    const maxSeats = getDesktopMaxSeats(activeUsers.length) ?? initialDesktopCap;
    const existingAccount = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);
    if (existingAccount.length === 0 && activeUsers.length >= maxSeats) {
      throw new Error(
        `Desktop seat limit reached (${maxSeats} active user${maxSeats > 1 ? 's' : ''}). Activate a Pro (Offline) license (base 10 seats, up to 25) or upgrade to Cloud.`,
      );
    }
  } else if (auth.organizationId) {
    await enforceOrganizationSeatLimit(auth.organizationId, normalizedEmail, true);
  }
  return { alreadyMember: false, normalizedEmail };
}

export async function createWorkspaceInvitation(
  auth: AuthContext,
  input: {
    email: string;
    role: WorkspaceRole;
    dataScope?: DataVisibilityScope;
    createEmployee?: boolean;
    employeeName?: string;
    employeeRoleTitle?: string;
    departmentId?: string | null;
    customRoleId?: string | null;
  },
  ipAddress?: string | null,
  originUrl?: string,
) {
  if (input.createEmployee) {
    if (!auth.permissions.includes('hr:write')) {
      throw new Error('Insufficient permissions: requires hr:write to add HR employee profile.');
    }
    const hrEnabled = await isHrModuleEnabled(auth.workspaceId);
    if (!hrEnabled) {
      throw new Error('hr module is disabled in this workspace.');
    }
  }

  const { alreadyMember, normalizedEmail } = await assertInvitationSeatEligibility(
    auth,
    input.email,
    input.role,
  );
  if (alreadyMember) {
    throw new Error('This user is already a member of the workspace.');
  }

  // Revoke any older pending invitations for the same email in this workspace before issuing a fresh token
  await db
    .update(invitations)
    .set({ status: 'revoked' })
    .where(
      and(
        eq(invitations.workspaceId, auth.workspaceId),
        eq(invitations.email, normalizedEmail),
        eq(invitations.status, 'pending'),
      ),
    );

  const rawToken = crypto.randomBytes(24).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const tokenHint = rawToken.slice(0, 8);
  const inviteId = uid('invt');
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7); // 7 days
  const resolvedInviteScope: DataVisibilityScope =
    input.role === 'owner' || input.role === 'admin'
      ? 'all'
      : normalizeDataScope(input.dataScope);

  await db.insert(invitations).values({
    id: inviteId,
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    email: normalizedEmail,
    role: input.role,
    dataScope: resolvedInviteScope,
    tokenHash,
    tokenHint,
    invitedByUserId: auth.userId,
    status: 'pending',
    expiresAt,
  });

  if (input.createEmployee) {
    await ensureHrEmployeeForTeamMember(
      auth,
      {
        email: normalizedEmail,
        fullName: input.employeeName,
        workspaceRole: input.role,
        roleTitle: input.employeeRoleTitle,
        departmentId: input.departmentId,
        customRoleId: input.customRoleId,
      },
      ipAddress,
    );
  }

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'invitation.created',
    entityType: 'invitation',
    entityId: inviteId,
    afterJson: {
      email: normalizedEmail,
      role: input.role,
      dataScope: resolvedInviteScope,
      createEmployee: Boolean(input.createEmployee),
    },
    ipAddress,
  });

  let emailDelivered = false;
  const base = (originUrl || process.env.APP_URL || '').trim().replace(/\/$/, '');
  if (base) {
    const [wsRow] = await db
      .select({
        nameFa: workspaces.nameFa,
        nameEn: workspaces.nameEn,
        locale: workspaces.locale,
      })
      .from(workspaces)
      .where(eq(workspaces.id, auth.workspaceId))
      .limit(1);
    const wsLocale = wsRow?.locale || 'en';
    const workspaceName =
      wsLocale === 'fa'
        ? wsRow?.nameFa || wsRow?.nameEn || 'برندیار'
        : wsRow?.nameEn || wsRow?.nameFa || 'Brandyar';
    const inviteUrl = `${base}/?invite=${encodeURIComponent(rawToken)}&lang=${encodeURIComponent(wsLocale)}`;
    const mailRes = await sendWorkspaceInviteEmail({
      toEmail: normalizedEmail,
      inviterName: auth.fullName,
      workspaceName,
      roleLabel: input.role,
      inviteUrl,
      locale: wsLocale,
    }).catch(() => ({ delivered: false }));
    emailDelivered = mailRes.delivered;
  }

  const [governance, state] = await Promise.all([
    getWorkspaceGovernance(auth.workspaceId),
    getWorkspaceState(auth.workspaceId),
  ]);
  return {
    inviteToken: rawToken,
    inviteEmail: normalizedEmail,
    inviteRole: input.role,
    emailDelivered,
    governance,
    state,
  };
}

export async function createDirectWorkspaceMember(
  auth: AuthContext,
  input: {
    fullName: string;
    email: string;
    password: string;
    role: WorkspaceRole;
    dataScope?: DataVisibilityScope;
    createEmployee?: boolean;
    employeeRoleTitle?: string;
    departmentId?: string | null;
    customRoleId?: string | null;
  },
  ipAddress?: string | null,
) {
  const cleanName = input.fullName.trim();
  if (cleanName.length < 2) {
    throw new Error('Please enter the team member full name.');
  }
  if (input.password.length < 8 || input.password.length > 128) {
    throw new Error('Password must be at least 8 characters.');
  }

  if (input.createEmployee) {
    if (!auth.permissions.includes('hr:write')) {
      throw new Error(
        'Insufficient permissions: requires hr:write to add HR employee profile.',
      );
    }
    const hrEnabled = await isHrModuleEnabled(auth.workspaceId);
    if (!hrEnabled) {
      throw new Error('hr module is disabled in this workspace.');
    }
  }

  const { alreadyMember, normalizedEmail } = await assertInvitationSeatEligibility(
    auth,
    input.email,
    input.role,
  );
  if (alreadyMember) {
    throw new Error('This user is already a member of the workspace.');
  }

  const [existingAccount] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (existingAccount) {
    throw new Error(
      'An account with this email already exists. Send an invite link so they can sign in with their existing password.',
    );
  }

  const userId = uid('usr');
  const passwordHash = hashPassword(input.password);
  const resolvedMemberScope: DataVisibilityScope =
    input.role === 'owner' || input.role === 'admin'
      ? 'all'
      : normalizeDataScope(input.dataScope);

  await db.transaction(async (tx) => {
    await tx.insert(users).values({
      id: userId,
      email: normalizedEmail,
      fullName: cleanName,
      passwordHash,
      isPlatformAdmin: false,
      status: 'active',
      registeredVia: isDesktopEdition() ? 'desktop_offline' : 'web',
    });

    await tx.insert(memberships).values({
      id: uid('mem'),
      workspaceId: auth.workspaceId,
      userId,
      role: input.role,
      dataScope: resolvedMemberScope,
      status: 'active',
    });

    await tx
      .update(invitations)
      .set({ status: 'revoked' })
      .where(
        and(
          eq(invitations.workspaceId, auth.workspaceId),
          eq(invitations.email, normalizedEmail),
          eq(invitations.status, 'pending'),
        ),
      );
  });

  if (input.createEmployee) {
    await ensureHrEmployeeForTeamMember(
      auth,
      {
        email: normalizedEmail,
        fullName: cleanName,
        workspaceRole: input.role,
        roleTitle: input.employeeRoleTitle,
        departmentId: input.departmentId,
        customRoleId: input.customRoleId,
      },
      ipAddress,
    );
  }

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'member.created_direct',
    entityType: 'user',
    entityId: userId,
    afterJson: {
      email: normalizedEmail,
      fullName: cleanName,
      role: input.role,
      dataScope: resolvedMemberScope,
      createEmployee: Boolean(input.createEmployee),
    },
    ipAddress,
  });

  const [governance, state] = await Promise.all([
    getWorkspaceGovernance(auth.workspaceId),
    getWorkspaceState(auth.workspaceId),
  ]);

  return {
    member: {
      id: userId,
      email: normalizedEmail,
      fullName: cleanName,
      role: input.role,
    },
    governance,
    state,
  };
}

export async function syncWorkspaceMemberToHr(
  auth: AuthContext,
  membershipId: string,
  input?: {
    roleTitle?: string;
    departmentId?: string | null;
    customRoleId?: string | null;
  },
  ipAddress?: string | null,
) {
  const hrEnabled = await isHrModuleEnabled(auth.workspaceId);
  if (!hrEnabled) {
    throw new Error('hr module is disabled in this workspace.');
  }

  const [member] = await db
    .select({
      membershipId: memberships.id,
      role: memberships.role,
      email: users.email,
      fullName: users.fullName,
    })
    .from(memberships)
    .innerJoin(users, eq(memberships.userId, users.id))
    .where(
      and(
        eq(memberships.id, membershipId),
        eq(memberships.workspaceId, auth.workspaceId),
      ),
    )
    .limit(1);

  if (!member) {
    throw new Error('Workspace member not found.');
  }

  await ensureHrEmployeeForTeamMember(
    auth,
    {
      email: member.email,
      fullName: member.fullName,
      workspaceRole: member.role as WorkspaceRole,
      roleTitle: input?.roleTitle,
      departmentId: input?.departmentId,
      customRoleId: input?.customRoleId,
    },
    ipAddress,
  );

  const [governance, state] = await Promise.all([
    getWorkspaceGovernance(auth.workspaceId),
    getWorkspaceState(auth.workspaceId),
  ]);
  return { governance, state };
}

export async function revokeWorkspaceInvitation(
  auth: AuthContext,
  invitationId: string,
  ipAddress?: string | null,
) {
  const [inv] = await db
    .select()
    .from(invitations)
    .where(
      and(
        eq(invitations.id, invitationId),
        eq(invitations.workspaceId, auth.workspaceId),
      ),
    )
    .limit(1);

  if (!inv) {
    throw new Error('Invitation not found.');
  }

  await db
    .update(invitations)
    .set({ status: 'revoked' })
    .where(eq(invitations.id, invitationId));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'invitation.revoked',
    entityType: 'invitation',
    entityId: invitationId,
    beforeJson: { status: inv.status, email: inv.email },
    afterJson: { status: 'revoked' },
    ipAddress,
  });

  return getWorkspaceGovernance(auth.workspaceId);
}

export async function updateWorkspaceInvitation(
  auth: AuthContext,
  invitationId: string,
  patch: {
    role?: WorkspaceRole;
    dataScope?: DataVisibilityScope;
  },
  ipAddress?: string | null,
) {
  const [inv] = await db
    .select()
    .from(invitations)
    .where(
      and(
        eq(invitations.id, invitationId),
        eq(invitations.workspaceId, auth.workspaceId),
      ),
    )
    .limit(1);

  if (!inv) {
    throw new Error('Invitation not found.');
  }
  if (inv.status !== 'pending') {
    throw new Error('Only pending invitations can be modified.');
  }
  if (patch.role && !canAssignRole(auth.role, patch.role)) {
    throw new Error('You do not have permission to assign this role.');
  }

  const nextRole = patch.role ?? (inv.role as WorkspaceRole);
  const nextDataScope: DataVisibilityScope =
    nextRole === 'owner' || nextRole === 'admin'
      ? 'all'
      : patch.dataScope !== undefined
        ? normalizeDataScope(patch.dataScope)
        : normalizeDataScope(inv.dataScope);

  await db
    .update(invitations)
    .set({ role: nextRole, dataScope: nextDataScope })
    .where(eq(invitations.id, invitationId));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'invitation.updated',
    entityType: 'invitation',
    entityId: invitationId,
    beforeJson: {
      role: inv.role,
      dataScope: normalizeDataScope(inv.dataScope),
    },
    afterJson: {
      role: nextRole,
      dataScope: nextDataScope,
    },
    ipAddress,
  });

  return getWorkspaceGovernance(auth.workspaceId);
}

export async function updateWorkspaceMember(
  auth: AuthContext,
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
  ipAddress?: string | null,
) {
  const [target] = await db
    .select({
      id: memberships.id,
      workspaceId: memberships.workspaceId,
      userId: memberships.userId,
      role: memberships.role,
      status: memberships.status,
      dataScope: memberships.dataScope,
      email: users.email,
      fullName: users.fullName,
    })
    .from(memberships)
    .innerJoin(users, eq(memberships.userId, users.id))
    .where(
      and(
        eq(memberships.id, membershipId),
        eq(memberships.workspaceId, auth.workspaceId),
      ),
    )
    .limit(1);

  if (!target) {
    throw new Error('Workspace member not found.');
  }

  if (target.role === 'owner' && auth.role !== 'owner') {
    throw new Error('Only an owner can modify another owner.');
  }

  if (patch.role && !canAssignRole(auth.role, patch.role)) {
    throw new Error('You do not have permission to assign this role.');
  }

  if (patch.status === 'suspended' && target.userId === auth.userId) {
    throw new Error('You cannot suspend your own membership.');
  }

  const isDemotingOwner =
    target.role === 'owner' &&
    ((patch.role && patch.role !== 'owner') || patch.status === 'suspended');

  if (isDemotingOwner) {
    const activeOwners = await db
      .select({ id: memberships.id })
      .from(memberships)
      .where(
        and(
          eq(memberships.workspaceId, auth.workspaceId),
          eq(memberships.role, 'owner'),
          eq(memberships.status, 'active'),
        ),
      );
    if (activeOwners.length <= 1) {
      throw new Error('Workspace must retain at least one active owner.');
    }
  }

  const nextRole = patch.role ?? (target.role as WorkspaceRole);
  const nextStatus = patch.status ?? (target.status as 'active' | 'suspended');
  const nextDataScope: DataVisibilityScope =
    nextRole === 'owner' || nextRole === 'admin'
      ? 'all'
      : patch.dataScope !== undefined
        ? normalizeDataScope(patch.dataScope)
        : normalizeDataScope(target.dataScope);

  await db
    .update(memberships)
    .set({ role: nextRole, status: nextStatus, dataScope: nextDataScope })
    .where(eq(memberships.id, membershipId));

  const trimmedName = patch.fullName?.trim();
  const nextFullName =
    trimmedName && trimmedName.length >= 2 ? trimmedName : target.fullName;
  if (trimmedName && trimmedName.length >= 2 && trimmedName !== target.fullName) {
    await db
      .update(users)
      .set({ fullName: trimmedName })
      .where(eq(users.id, target.userId));
  }

  const hasHrUpdates =
    patch.employeeRoleTitle !== undefined ||
    patch.departmentId !== undefined ||
    patch.customRoleId !== undefined ||
    (trimmedName && trimmedName.length >= 2 && trimmedName !== target.fullName);

  if (hasHrUpdates && auth.permissions.includes('hr:write')) {
    const hrEnabled = await isHrModuleEnabled(auth.workspaceId);
    if (hrEnabled) {
      const normalizedEmail = target.email.trim().toLowerCase();
      const [existingEmp] = await db
        .select()
        .from(employees)
        .where(
          and(
            eq(employees.workspaceId, auth.workspaceId),
            sql`lower(trim(${employees.email})) = ${normalizedEmail}`,
          ),
        )
        .limit(1);

      if (existingEmp) {
        const empUpdates: Partial<typeof employees.$inferInsert> = {};
        if (trimmedName && trimmedName.length >= 2) {
          empUpdates.nameFa = trimmedName;
          empUpdates.nameEn = trimmedName;
        }
        if (patch.employeeRoleTitle !== undefined) {
          const cleanTitle = patch.employeeRoleTitle.trim();
          if (cleanTitle) {
            empUpdates.roleFa = cleanTitle;
            empUpdates.roleEn = cleanTitle;
          }
        }
        if (patch.departmentId !== undefined) {
          const nextDeptId = patch.departmentId?.trim() || null;
          if (nextDeptId) {
            const [dept] = await db
              .select()
              .from(hrDepartments)
              .where(
                and(
                  eq(hrDepartments.workspaceId, auth.workspaceId),
                  eq(hrDepartments.id, nextDeptId),
                ),
              )
              .limit(1);
            if (dept) {
              empUpdates.departmentId = dept.id;
              empUpdates.departmentFa = dept.nameFa;
              empUpdates.departmentEn = dept.nameEn;
            }
          } else {
            empUpdates.departmentId = null;
          }
        }
        if (patch.customRoleId !== undefined) {
          const nextCrId = patch.customRoleId?.trim() || null;
          if (nextCrId) {
            const [cr] = await db
              .select({ id: hrCustomRoles.id })
              .from(hrCustomRoles)
              .where(
                and(
                  eq(hrCustomRoles.workspaceId, auth.workspaceId),
                  eq(hrCustomRoles.id, nextCrId),
                ),
              )
              .limit(1);
            empUpdates.customRoleId = cr ? cr.id : null;
          } else {
            empUpdates.customRoleId = null;
          }
        }
        if (Object.keys(empUpdates).length > 0) {
          await db
            .update(employees)
            .set(empUpdates)
            .where(eq(employees.id, existingEmp.id));
        }
      } else if (
        patch.employeeRoleTitle?.trim() ||
        patch.departmentId ||
        patch.customRoleId
      ) {
        await ensureHrEmployeeForTeamMember(
          auth,
          {
            email: target.email,
            fullName: nextFullName,
            workspaceRole: nextRole,
            roleTitle: patch.employeeRoleTitle,
            departmentId: patch.departmentId,
            customRoleId: patch.customRoleId,
          },
          ipAddress,
        );
      }
    }
  }

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'member.updated',
    entityType: 'membership',
    entityId: membershipId,
    beforeJson: {
      fullName: target.fullName,
      role: target.role,
      status: target.status,
      dataScope: normalizeDataScope(target.dataScope),
    },
    afterJson: {
      fullName: nextFullName,
      role: nextRole,
      status: nextStatus,
      dataScope: nextDataScope,
      ...(patch.departmentId !== undefined ? { departmentId: patch.departmentId } : {}),
      ...(patch.customRoleId !== undefined ? { customRoleId: patch.customRoleId } : {}),
    },
    ipAddress,
  });

  return getWorkspaceGovernance(auth.workspaceId);
}

export async function removeWorkspaceMember(
  auth: AuthContext,
  membershipId: string,
  ipAddress?: string | null,
) {
  const [target] = await db
    .select()
    .from(memberships)
    .where(
      and(
        eq(memberships.id, membershipId),
        eq(memberships.workspaceId, auth.workspaceId),
      ),
    )
    .limit(1);

  if (!target) {
    throw new Error('Member not found.');
  }

  if (target.userId === auth.userId) {
    throw new Error('You cannot remove yourself from the active workspace.');
  }

  if (target.role === 'owner' && auth.role !== 'owner') {
    throw new Error('Only an owner can remove another owner.');
  }

  if (target.role === 'owner') {
    const activeOwners = await db
      .select({ id: memberships.id })
      .from(memberships)
      .where(
        and(
          eq(memberships.workspaceId, auth.workspaceId),
          eq(memberships.role, 'owner'),
          eq(memberships.status, 'active'),
        ),
      );
    if (activeOwners.length <= 1) {
      throw new Error('Cannot remove the last active owner.');
    }
  }

  await db.delete(memberships).where(eq(memberships.id, membershipId));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'member.removed',
    entityType: 'membership',
    entityId: membershipId,
    beforeJson: { userId: target.userId, role: target.role },
    ipAddress,
  });

  return getWorkspaceGovernance(auth.workspaceId);
}

export async function inspectInviteToken(rawToken: string) {
  const tokenHash = hashToken(rawToken.trim());
  const now = new Date();

  const [row] = await db
    .select({
      id: invitations.id,
      email: invitations.email,
      role: invitations.role,
      expiresAt: invitations.expiresAt,
      workspaceNameFa: workspaces.nameFa,
      workspaceNameEn: workspaces.nameEn,
      orgNameFa: organizations.nameFa,
      orgNameEn: organizations.nameEn,
    })
    .from(invitations)
    .innerJoin(workspaces, eq(invitations.workspaceId, workspaces.id))
    .leftJoin(organizations, eq(invitations.organizationId, organizations.id))
    .where(
      and(
        eq(invitations.tokenHash, tokenHash),
        eq(invitations.status, 'pending'),
        gt(invitations.expiresAt, now),
      ),
    )
    .limit(1);

  if (!row) {
    throw new Error('Invitation link is invalid, already used, or expired.');
  }

  const [existingUser] = await db
    .select({ id: users.id, fullName: users.fullName })
    .from(users)
    .where(eq(users.email, row.email))
    .limit(1);

  return {
    email: row.email,
    role: row.role as WorkspaceRole,
    workspaceName: { fa: row.workspaceNameFa, en: row.workspaceNameEn },
    organizationName: {
      fa: row.orgNameFa ?? row.workspaceNameFa,
      en: row.orgNameEn ?? row.workspaceNameEn,
    },
    accountExists: Boolean(existingUser),
    expiresAt: row.expiresAt.toISOString(),
  };
}

export async function acceptInviteToken(input: {
  token: string;
  fullName?: string;
  password: string;
  userAgent?: string | null;
  ipAddress?: string | null;
  deviceId?: string | null;
}) {
  const tokenHash = hashToken(input.token.trim());
  const now = new Date();

  const [inv] = await db
    .select()
    .from(invitations)
    .where(
      and(
        eq(invitations.tokenHash, tokenHash),
        eq(invitations.status, 'pending'),
        gt(invitations.expiresAt, now),
      ),
    )
    .limit(1);

  if (!inv) {
    throw new Error('Invitation link is invalid, already used, or expired.');
  }

  const [existingUser] = await db
    .select()
    .from(users)
    .where(eq(users.email, inv.email))
    .limit(1);

  let userId: string;
  let fullName: string;
  let isPlatformAdmin = false;

  if (existingUser) {
    if (existingUser.status !== 'active') {
      throw new Error('Your account has been suspended.');
    }
    if (!verifyPassword(input.password, existingUser.passwordHash)) {
      throw new Error('Incorrect password for existing account.');
    }
    userId = existingUser.id;
    fullName = existingUser.fullName;
    isPlatformAdmin = isDesktopEdition() ? false : existingUser.isPlatformAdmin;
  } else {
    if (!input.fullName || input.fullName.trim().length < 2) {
      throw new Error('Please enter your full name to complete registration.');
    }
    if (input.password.length < 8) {
      throw new Error('Password must be at least 8 characters.');
    }
    const initialDesktopCap = getDesktopMaxSeats();
    if (initialDesktopCap !== null) {
      const activeUsers = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.status, 'active'));
      const maxSeats = getDesktopMaxSeats(activeUsers.length) ?? initialDesktopCap;
      if (activeUsers.length >= maxSeats) {
        throw new Error(
          `Desktop seat limit reached (${maxSeats} active user${maxSeats > 1 ? 's' : ''}). Activate a Pro (Offline) license (base 10 seats, up to 25) or upgrade to Cloud.`,
        );
      }
    } else if (inv.organizationId) {
      await enforceOrganizationSeatLimit(inv.organizationId, inv.email, false);
    }
    userId = uid('usr');
    fullName = input.fullName.trim();
    await db.insert(users).values({
      id: userId,
      email: inv.email,
      fullName,
      passwordHash: hashPassword(input.password),
      isPlatformAdmin: false,
      status: 'active',
      registeredVia: isDesktopEdition() ? 'desktop_offline' : 'web',
    });

    // In Desktop LAN mode, opportunistically mirror new teammate registration to central cloud server
    // using a short non-blocking timeout so pure-offline office onboarding is never disrupted.
    if (isDesktopEdition()) {
      const [invWs] = await db
        .select({
          countryCode: workspaces.countryCode,
          locale: workspaces.locale,
        })
        .from(workspaces)
        .where(eq(workspaces.id, inv.workspaceId))
        .limit(1);
      const mirrorCountry = invWs?.countryCode || 'US';
      const mirrorLocale = invWs?.locale || (mirrorCountry === 'IR' ? 'fa' : 'en');
      const cloudUrl = getDesktopCloudServerUrl();
      void fetch(`${cloudUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          fullName,
          email: inv.email,
          password: input.password,
          organizationName: `${fullName} (LAN Team)`,
          workspaceName: `${fullName} Desktop`,
          preset: mirrorCountry === 'IR' ? 'iran' : 'global',
          countryCode: mirrorCountry,
          locale: mirrorLocale,
          includeDemoData: false,
          registeredVia: 'desktop_offline',
        }),
        signal: AbortSignal.timeout(4000),
      }).catch(() => {});
    }
  }

  const resolvedAcceptedScope: DataVisibilityScope =
    inv.role === 'owner' || inv.role === 'admin'
      ? 'all'
      : normalizeDataScope(inv.dataScope);

  await db.transaction(async (tx) => {
    const [existingMem] = await tx
      .select({ id: memberships.id })
      .from(memberships)
      .where(
        and(
          eq(memberships.workspaceId, inv.workspaceId),
          eq(memberships.userId, userId),
        ),
      )
      .limit(1);

    if (existingMem) {
      await tx
        .update(memberships)
        .set({ role: inv.role, dataScope: resolvedAcceptedScope, status: 'active' })
        .where(eq(memberships.id, existingMem.id));
    } else {
      await tx.insert(memberships).values({
        id: uid('mem'),
        workspaceId: inv.workspaceId,
        userId,
        role: inv.role,
        dataScope: resolvedAcceptedScope,
        status: 'active',
      });
    }

    await tx
      .update(invitations)
      .set({ status: 'accepted', acceptedAt: now })
      .where(eq(invitations.id, inv.id));
  });

  // If an HR employee record was pre-created from Team invite with an email-prefix placeholder name,
  // upgrade its display name to the user's actual fullName upon acceptance.
  const emailPrefix = inv.email.split('@')[0] || '';
  if (emailPrefix && fullName !== emailPrefix) {
    await db
      .update(employees)
      .set({ nameFa: fullName, nameEn: fullName })
      .where(
        and(
          eq(employees.workspaceId, inv.workspaceId),
          eq(employees.email, inv.email.trim().toLowerCase()),
          eq(employees.nameEn, emailPrefix),
        ),
      );
  }

  await recordAuditLog({
    organizationId: inv.organizationId,
    workspaceId: inv.workspaceId,
    actorUserId: userId,
    actorEmail: inv.email,
    actorName: fullName,
    action: 'invitation.accepted',
    entityType: 'invitation',
    entityId: inv.id,
    afterJson: { email: inv.email, role: inv.role, dataScope: resolvedAcceptedScope },
    ipAddress: input.ipAddress,
  });

  const sessionToken = await createSession(userId, inv.workspaceId, {
    userAgent: input.userAgent,
    ipAddress: input.ipAddress,
    deviceId: input.deviceId,
  });
  const role = inv.role as WorkspaceRole;
  const [wsRow] = await db
    .select({ organizationId: workspaces.organizationId })
    .from(workspaces)
    .where(eq(workspaces.id, inv.workspaceId))
    .limit(1);
  const [rawState, availableWorkspaces, permissions, dataScope, deptCtx, subscription] =
    await Promise.all([
      getWorkspaceState(inv.workspaceId),
      getUserWorkspaces(userId),
      resolveEffectiveWorkspacePermissions(inv.workspaceId, inv.email, role),
      resolveEffectiveWorkspaceDataScope(
        inv.workspaceId,
        inv.email,
        role,
        resolvedAcceptedScope,
      ),
      resolveWorkspaceDepartmentContext(inv.workspaceId, userId, inv.email),
      getUserEffectiveSubscription(userId, wsRow?.organizationId ?? null),
    ]);

  return {
    token: sessionToken,
    user: {
      id: userId,
      email: inv.email,
      fullName,
      role,
      dataScope,
      departmentId: deptCtx.departmentId,
      departmentName: deptCtx.departmentName,
      departmentUserIds: deptCtx.departmentUserIds,
      isDepartmentManager: deptCtx.isDepartmentManager,
      permissions,
      isPlatformAdmin,
      subscription,
    },
    workspaces: availableWorkspaces,
    state: redactWorkspaceStateForAuth(
      rawState,
      subscription.hasCloudPanelAccess ? permissions : [],
      {
        userId,
        dataScope,
        departmentUserIds: deptCtx.departmentUserIds,
      },
    ),
  };
}

// --- Platform Super Admin Services ---

export async function getPlatformAdminOverview() {
  const [
    [settingsRow],
    orgRows,
    wsRows,
    userRows,
    memRows,
    invRows,
    auditRows,
  ] = await Promise.all([
    db
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.id, 'default'))
      .limit(1),
    db.select().from(organizations).orderBy(desc(organizations.createdAt)),
    db.select().from(workspaces).orderBy(desc(workspaces.createdAt)),
    db.select().from(users).orderBy(desc(users.createdAt)),
    db.select().from(memberships),
    db
      .select()
      .from(invitations)
      .where(eq(invitations.status, 'pending')),
    db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(60),
  ]);

  const orgById = new Map(orgRows.map((o) => [o.id, o]));
  const wsById = new Map(wsRows.map((w) => [w.id, w]));

  const mappedUsers = userRows.map((u) => {
    const userMems = memRows.filter(
      (m) => m.userId === u.id && m.status === 'active',
    );
    const primaryOrgId =
      userMems
        .map((m) => wsById.get(m.workspaceId)?.organizationId ?? null)
        .find((oid) => oid !== null) ??
      orgRows.find((o) => o.ownerUserId === u.id)?.id ??
      null;
    const primaryOrg = primaryOrgId ? orgById.get(primaryOrgId) ?? null : null;
    const sub = resolveUserSubscription(u, primaryOrg);
    return {
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      isPlatformAdmin: u.isPlatformAdmin,
      status: u.status as 'active' | 'suspended',
      workspaceCount: userMems.length,
      subscriptionPlan: normalizeSubscriptionPlan(u.subscriptionPlan),
      subscriptionStatus: normalizeSubscriptionStatus(u.subscriptionStatus),
      subscriptionExpiresAt: u.subscriptionExpiresAt
        ? u.subscriptionExpiresAt.toISOString()
        : null,
      desktopOnlineAccess: Boolean(u.desktopOnlineAccess),
      canUseDesktopOnline: sub.canUseDesktopOnline,
      effectivePlan: sub.plan,
      maxSeatsOverride: u.maxSeatsOverride ?? null,
      registeredVia: normalizeRegisteredVia(u.registeredVia),
      lastDesktopSyncAt: u.lastDesktopSyncAt
        ? u.lastDesktopSyncAt.toISOString()
        : null,
      subscriptionNotes: u.subscriptionNotes ?? null,
      createdAt: u.createdAt.toISOString(),
    };
  });

  const proUsers = mappedUsers.filter(
    (u) =>
      u.canUseDesktopOnline ||
      u.effectivePlan === 'pro' ||
      u.effectivePlan === 'enterprise',
  ).length;
  const desktopUsers = mappedUsers.filter(
    (u) =>
      u.registeredVia === 'desktop_offline' ||
      u.registeredVia === 'desktop_online',
  ).length;

  const storedDesktopDownloads = normalizeStoredDesktopDownloads(
    settingsRow?.desktopDownloads,
  );
  const resolvedDesktopDownloads = resolveDesktopDownloadLinks(
    storedDesktopDownloads,
  );

  return {
    settings: {
      instanceNameFa: settingsRow?.instanceNameFa ?? 'برندیار',
      instanceNameEn: settingsRow?.instanceNameEn ?? 'Brandyar',
      deploymentMode: (settingsRow?.deploymentMode ?? 'self_hosted') as
        | 'self_hosted'
        | 'cloud',
      allowPublicRegistration: settingsRow?.allowPublicRegistration ?? true,
      inviteDeliveryMode: (settingsRow?.inviteDeliveryMode ?? 'link_only') as
        | 'link_only'
        | 'smtp_optional',
      desktopDownloads: storedDesktopDownloads,
      resolvedDesktopDownloads,
    },
    stats: {
      organizations: orgRows.length,
      workspaces: wsRows.length,
      users: userRows.length,
      pendingInvitations: invRows.length,
      proUsers,
      desktopUsers,
    },
    organizations: orgRows.map((org) => {
      const orgWs = wsRows.filter((w) => w.organizationId === org.id);
      const wsIds = new Set(orgWs.map((w) => w.id));
      const orgMembers = new Set(
        memRows.filter((m) => wsIds.has(m.workspaceId)).map((m) => m.userId),
      );
      return {
        id: org.id,
        slug: org.slug,
        name: { fa: org.nameFa, en: org.nameEn },
        country: org.country,
        status: org.status as 'active' | 'suspended',
        subscriptionPlan: normalizeSubscriptionPlan(org.subscriptionPlan),
        subscriptionStatus: normalizeSubscriptionStatus(org.subscriptionStatus),
        subscriptionExpiresAt: org.subscriptionExpiresAt
          ? org.subscriptionExpiresAt.toISOString()
          : null,
        maxSeats: org.maxSeats ?? 3,
        ownerUserId: org.ownerUserId ?? null,
        workspaceCount: orgWs.length,
        memberCount: orgMembers.size,
        createdAt: org.createdAt.toISOString(),
      };
    }),
    users: mappedUsers,
    auditLogs: auditRows.map((a) => ({
      id: a.id,
      workspaceId: a.workspaceId,
      actorType: (a.actorType === 'MCP_AGENT' ? 'MCP_AGENT' : 'USER') as
        | 'USER'
        | 'MCP_AGENT',
      apiKeyId: a.apiKeyId ?? null,
      actorName: a.actorName,
      actorEmail: a.actorEmail,
      action: a.action,
      entityType: a.entityType,
      entityId: a.entityId,
      createdAt: a.createdAt.toISOString(),
    })),
  };
}

export interface ResolvedDesktopDownloadLinks {
  version: string;
  releasesUrl: string;
  windowsUrl: string;
  macArmUrl: string;
  macIntelUrl: string;
  linuxUrl: string;
}

function sanitizeOptionalHttpUrl(raw: string | undefined | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed.replace(/\/+$/, '');
    }
  } catch {
    // ignore invalid URL
  }
  return '';
}

export function normalizeStoredDesktopDownloads(
  raw: DesktopDownloadsConfig | null | undefined,
): Required<DesktopDownloadsConfig> {
  return {
    version: (raw?.version || '').trim().slice(0, 40),
    releasesUrl: sanitizeOptionalHttpUrl(raw?.releasesUrl),
    windowsUrl: sanitizeOptionalHttpUrl(raw?.windowsUrl),
    macArmUrl: sanitizeOptionalHttpUrl(raw?.macArmUrl),
    macIntelUrl: sanitizeOptionalHttpUrl(raw?.macIntelUrl),
    linuxUrl: sanitizeOptionalHttpUrl(raw?.linuxUrl),
  };
}

export function resolveDesktopDownloadLinks(
  stored?: DesktopDownloadsConfig | null,
): ResolvedDesktopDownloadLinks {
  const cfg = normalizeStoredDesktopDownloads(stored);
  const version = cfg.version || getAppVersion();

  const envBaseDownload = sanitizeOptionalHttpUrl(
    process.env.BRANDYAR_DESKTOP_DOWNLOAD_BASE_URL,
  );
  const envReleases = sanitizeOptionalHttpUrl(
    process.env.BRANDYAR_DESKTOP_RELEASES_URL,
  );

  let derivedBaseDownload =
    envBaseDownload || `https://dl.brandyar.com/${version}`;

  if (cfg.releasesUrl) {
    if (cfg.releasesUrl.endsWith('/download')) {
      derivedBaseDownload = cfg.releasesUrl;
    } else if (/\/releases\/latest$/i.test(cfg.releasesUrl)) {
      derivedBaseDownload = `${cfg.releasesUrl}/download`;
    } else if (/\/releases\/tag\/[^/]+$/i.test(cfg.releasesUrl)) {
      derivedBaseDownload = cfg.releasesUrl.replace(
        /\/releases\/tag\//i,
        '/releases/download/',
      );
    } else {
      derivedBaseDownload = cfg.releasesUrl.endsWith(`/${version}`)
        ? cfg.releasesUrl
        : `${cfg.releasesUrl}/${version}`;
    }
  }

  const defaultReleasesUrl = derivedBaseDownload.endsWith('/download')
    ? derivedBaseDownload.slice(0, -'/download'.length)
    : derivedBaseDownload.endsWith(`/${version}`)
      ? derivedBaseDownload.slice(0, -`/${version}`.length)
      : derivedBaseDownload;

  const releasesUrl = cfg.releasesUrl || envReleases || defaultReleasesUrl;

  return {
    version,
    releasesUrl,
    windowsUrl:
      cfg.windowsUrl || `${derivedBaseDownload}/Brandyar_${version}_x64-setup.exe`,
    macArmUrl:
      cfg.macArmUrl || `${derivedBaseDownload}/Brandyar_${version}_aarch64.dmg`,
    macIntelUrl:
      cfg.macIntelUrl || `${derivedBaseDownload}/Brandyar_${version}_x64.dmg`,
    linuxUrl:
      cfg.linuxUrl || `${derivedBaseDownload}/Brandyar_${version}_amd64.AppImage`,
  };
}

export async function getStoredDesktopDownloadLinks(): Promise<ResolvedDesktopDownloadLinks> {
  try {
    const [row] = await db
      .select({ desktopDownloads: platformSettings.desktopDownloads })
      .from(platformSettings)
      .where(eq(platformSettings.id, 'default'))
      .limit(1);
    return resolveDesktopDownloadLinks(row?.desktopDownloads);
  } catch {
    return resolveDesktopDownloadLinks(null);
  }
}

export async function updatePlatformSettings(
  auth: AuthContext,
  patch: Partial<{
    instanceNameFa: string;
    instanceNameEn: string;
    deploymentMode: 'self_hosted' | 'cloud';
    allowPublicRegistration: boolean;
    inviteDeliveryMode: 'link_only' | 'smtp_optional';
    desktopDownloads: DesktopDownloadsConfig;
  }>,
  ipAddress?: string | null,
) {
  const updateValues: Partial<typeof platformSettings.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (patch.instanceNameFa !== undefined) {
    updateValues.instanceNameFa = patch.instanceNameFa;
  }
  if (patch.instanceNameEn !== undefined) {
    updateValues.instanceNameEn = patch.instanceNameEn;
  }
  if (patch.deploymentMode !== undefined) {
    updateValues.deploymentMode = patch.deploymentMode;
  }
  if (patch.allowPublicRegistration !== undefined) {
    updateValues.allowPublicRegistration = patch.allowPublicRegistration;
  }
  if (patch.inviteDeliveryMode !== undefined) {
    updateValues.inviteDeliveryMode = patch.inviteDeliveryMode;
  }
  if (patch.desktopDownloads !== undefined) {
    const [existing] = await db
      .select({ desktopDownloads: platformSettings.desktopDownloads })
      .from(platformSettings)
      .where(eq(platformSettings.id, 'default'))
      .limit(1);
    const merged = normalizeStoredDesktopDownloads({
      ...(existing?.desktopDownloads ?? {}),
      ...patch.desktopDownloads,
    });
    updateValues.desktopDownloads = merged;
  }

  await db
    .update(platformSettings)
    .set(updateValues)
    .where(eq(platformSettings.id, 'default'));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'platform.settings.updated',
    entityType: 'platform_settings',
    entityId: 'default',
    afterJson: patch as Record<string, unknown>,
    ipAddress,
  });

  return getPlatformAdminOverview();
}

export async function adminUpdateUserAccount(
  auth: AuthContext,
  targetUserId: string,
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
  ipAddress?: string | null,
) {
  const [target] = await db
    .select()
    .from(users)
    .where(eq(users.id, targetUserId))
    .limit(1);

  if (!target) {
    throw new Error('User not found.');
  }

  if (target.id === auth.userId && patch.status === 'suspended') {
    throw new Error('You cannot suspend your own administrator account.');
  }

  const demotingAdmin =
    target.isPlatformAdmin &&
    (patch.isPlatformAdmin === false || patch.status === 'suspended');

  if (demotingAdmin) {
    const activeAdmins = await db
      .select({ id: users.id })
      .from(users)
      .where(
        and(eq(users.isPlatformAdmin, true), eq(users.status, 'active')),
      );
    if (activeAdmins.length <= 1) {
      throw new Error('Instance must retain at least one active Platform Admin.');
    }
  }

  const nextFullName = patch.fullName?.trim() || target.fullName;
  const nextStatus = patch.status ?? target.status;
  const nextAdmin = patch.isPlatformAdmin ?? target.isPlatformAdmin;
  const nextPlan = patch.subscriptionPlan ?? normalizeSubscriptionPlan(target.subscriptionPlan);
  const nextSubStatus =
    patch.subscriptionStatus ?? normalizeSubscriptionStatus(target.subscriptionStatus);

  let nextExpiresAt: Date | null = target.subscriptionExpiresAt ?? null;
  if (patch.subscriptionExpiresAt !== undefined) {
    if (patch.subscriptionExpiresAt === null || patch.subscriptionExpiresAt === '') {
      nextExpiresAt = null;
    } else {
      const parsedDate = new Date(patch.subscriptionExpiresAt);
      if (Number.isNaN(parsedDate.getTime())) {
        throw new Error('Invalid subscription expiration date.');
      }
      nextExpiresAt = parsedDate;
    }
  }

  let nextDesktopOnline = target.desktopOnlineAccess;
  if (typeof patch.desktopOnlineAccess === 'boolean') {
    nextDesktopOnline = patch.desktopOnlineAccess;
  } else if (patch.subscriptionPlan !== undefined) {
    nextDesktopOnline = nextPlan === 'pro' || nextPlan === 'enterprise';
  }

  const nextMaxSeats =
    patch.maxSeatsOverride !== undefined
      ? patch.maxSeatsOverride
      : target.maxSeatsOverride;

  const nextNotes =
    patch.subscriptionNotes !== undefined
      ? patch.subscriptionNotes?.trim() || null
      : target.subscriptionNotes;

  await db
    .update(users)
    .set({
      fullName: nextFullName,
      status: nextStatus,
      isPlatformAdmin: nextAdmin,
      subscriptionPlan: nextPlan,
      subscriptionStatus: nextSubStatus,
      subscriptionExpiresAt: nextExpiresAt,
      desktopOnlineAccess: nextDesktopOnline,
      maxSeatsOverride: nextMaxSeats,
      subscriptionNotes: nextNotes,
    })
    .where(eq(users.id, targetUserId));

  if (nextStatus === 'suspended') {
    await db.delete(sessions).where(eq(sessions.userId, targetUserId));
  }

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'platform.user.updated',
    entityType: 'user',
    entityId: targetUserId,
    beforeJson: {
      fullName: target.fullName,
      status: target.status,
      isPlatformAdmin: target.isPlatformAdmin,
      subscriptionPlan: target.subscriptionPlan,
      subscriptionStatus: target.subscriptionStatus,
      desktopOnlineAccess: target.desktopOnlineAccess,
    },
    afterJson: {
      fullName: nextFullName,
      status: nextStatus,
      isPlatformAdmin: nextAdmin,
      subscriptionPlan: nextPlan,
      subscriptionStatus: nextSubStatus,
      subscriptionExpiresAt: nextExpiresAt ? nextExpiresAt.toISOString() : null,
      desktopOnlineAccess: nextDesktopOnline,
      maxSeatsOverride: nextMaxSeats,
    },
    ipAddress,
  });

  return getPlatformAdminOverview();
}

export async function adminCreateUserAccount(
  auth: AuthContext,
  input: {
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
  },
  ipAddress?: string | null,
) {
  const normalizedEmail = input.email.trim().toLowerCase();
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);
  if (existing) {
    throw new Error('An account with this email already exists.');
  }

  const plan = input.subscriptionPlan ?? 'free';
  const subStatus = input.subscriptionStatus ?? 'active';
  let expiresAt: Date | null = null;
  if (input.subscriptionExpiresAt) {
    const parsedDate = new Date(input.subscriptionExpiresAt);
    if (Number.isNaN(parsedDate.getTime())) {
      throw new Error('Invalid subscription expiration date.');
    }
    expiresAt = parsedDate;
  }
  const desktopOnlineAccess =
    typeof input.desktopOnlineAccess === 'boolean'
      ? input.desktopOnlineAccess
      : plan === 'pro' || plan === 'enterprise';

  const userId = uid('usr');
  await db.insert(users).values({
    id: userId,
    email: normalizedEmail,
    fullName: input.fullName.trim(),
    passwordHash: hashPassword(input.password),
    isPlatformAdmin: Boolean(input.isPlatformAdmin),
    status: 'active',
    subscriptionPlan: plan,
    subscriptionStatus: subStatus,
    subscriptionExpiresAt: expiresAt,
    desktopOnlineAccess,
    maxSeatsOverride: input.maxSeatsOverride ?? null,
    registeredVia: 'admin',
    subscriptionNotes: input.subscriptionNotes?.trim() || null,
  });

  const wsName = input.workspaceName?.trim() || `${input.fullName.trim()} Workspace`;
  const orgName = input.organizationName?.trim() || wsName;

  const { orgId } = await createOrganizationAndWorkspaceForUser({
    userId,
    email: normalizedEmail,
    fullName: input.fullName.trim(),
    organizationName: orgName,
    workspaceName: wsName,
    preset: input.preset ?? 'iran',
    includeDemoData: input.includeDemoData ?? false,
    ipAddress,
  });

  await db
    .update(organizations)
    .set({
      subscriptionPlan: plan,
      subscriptionStatus: subStatus,
      subscriptionExpiresAt: expiresAt,
      maxSeats:
        input.maxSeatsOverride ??
        (plan === 'enterprise' ? 50 : plan === 'pro' ? 15 : 3),
    })
    .where(eq(organizations.id, orgId));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'platform.user.created',
    entityType: 'user',
    entityId: userId,
    afterJson: {
      email: normalizedEmail,
      subscriptionPlan: plan,
      desktopOnlineAccess,
    },
    ipAddress,
  });

  return getPlatformAdminOverview();
}

export async function adminUpdateOrganizationSubscription(
  auth: AuthContext,
  orgId: string,
  patch: {
    status?: 'active' | 'suspended';
    subscriptionPlan?: SubscriptionPlan;
    subscriptionStatus?: SubscriptionStatus;
    subscriptionExpiresAt?: string | null;
    maxSeats?: number;
    applyToMembers?: boolean;
  },
  ipAddress?: string | null,
) {
  const [org] = await db
    .select()
    .from(organizations)
    .where(eq(organizations.id, orgId))
    .limit(1);
  if (!org) {
    throw new Error('Organization not found.');
  }

  const nextStatus = patch.status ?? org.status;
  const nextPlan =
    patch.subscriptionPlan ?? normalizeSubscriptionPlan(org.subscriptionPlan);
  const nextSubStatus =
    patch.subscriptionStatus ?? normalizeSubscriptionStatus(org.subscriptionStatus);

  let nextExpiresAt: Date | null = org.subscriptionExpiresAt ?? null;
  if (patch.subscriptionExpiresAt !== undefined) {
    if (patch.subscriptionExpiresAt === null || patch.subscriptionExpiresAt === '') {
      nextExpiresAt = null;
    } else {
      const parsedDate = new Date(patch.subscriptionExpiresAt);
      if (Number.isNaN(parsedDate.getTime())) {
        throw new Error('Invalid subscription expiration date.');
      }
      nextExpiresAt = parsedDate;
    }
  }

  const nextMaxSeats =
    typeof patch.maxSeats === 'number' && Number.isFinite(patch.maxSeats)
      ? Math.max(1, Math.min(1000, Math.floor(patch.maxSeats)))
      : org.maxSeats;

  await db
    .update(organizations)
    .set({
      status: nextStatus,
      subscriptionPlan: nextPlan,
      subscriptionStatus: nextSubStatus,
      subscriptionExpiresAt: nextExpiresAt,
      maxSeats: nextMaxSeats,
    })
    .where(eq(organizations.id, orgId));

  if (patch.applyToMembers) {
    const orgWorkspaces = await db
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.organizationId, orgId));
    const wsIds = new Set(orgWorkspaces.map((w) => w.id));
    const allMems = await db.select().from(memberships);
    const memberUserIds = new Set(
      allMems
        .filter((m) => wsIds.has(m.workspaceId) && m.status === 'active')
        .map((m) => m.userId),
    );
    if (org.ownerUserId) memberUserIds.add(org.ownerUserId);

    const enableOnline = nextPlan === 'pro' || nextPlan === 'enterprise';
    for (const memberId of memberUserIds) {
      await db
        .update(users)
        .set({
          subscriptionPlan: nextPlan,
          subscriptionStatus: nextSubStatus,
          subscriptionExpiresAt: nextExpiresAt,
          desktopOnlineAccess: enableOnline,
        })
        .where(eq(users.id, memberId));
    }
  }

  await recordAuditLog({
    organizationId: orgId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'platform.organization.subscription_updated',
    entityType: 'organization',
    entityId: orgId,
    beforeJson: {
      status: org.status,
      subscriptionPlan: org.subscriptionPlan,
      subscriptionStatus: org.subscriptionStatus,
      maxSeats: org.maxSeats,
    },
    afterJson: {
      status: nextStatus,
      subscriptionPlan: nextPlan,
      subscriptionStatus: nextSubStatus,
      subscriptionExpiresAt: nextExpiresAt ? nextExpiresAt.toISOString() : null,
      maxSeats: nextMaxSeats,
      applyToMembers: Boolean(patch.applyToMembers),
    },
    ipAddress,
  });

  return getPlatformAdminOverview();
}

export async function adminProvisionOrganization(
  auth: AuthContext,
  input: {
    organizationName: string;
    workspaceName: string;
    ownerEmail: string;
    preset: 'iran' | 'global';
    includeDemoData?: boolean;
  },
  ipAddress?: string | null,
  originUrl?: string,
) {
  const orgId = uid('org');
  const workspaceId = uid('ws');
  const normalizedEmail = input.ownerEmail.trim().toLowerCase();
  const includeDemo = input.includeDemoData ?? true;

  await db.insert(organizations).values({
    id: orgId,
    slug: makeSlug(input.organizationName, 'org'),
    nameFa: input.organizationName,
    nameEn: input.organizationName,
    country: input.preset === 'iran' ? 'IR' : 'US',
    status: 'active',
    ownerUserId: null,
  });

  await seedWorkspaceData(workspaceId, {
    organizationId: orgId,
    nameFa: input.workspaceName,
    nameEn: input.workspaceName,
    preset: input.preset,
    includeDemoData: includeDemo,
  });

  const rawToken = crypto.randomBytes(24).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const inviteId = uid('invt');
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 14); // 14 days

  await db.insert(invitations).values({
    id: inviteId,
    organizationId: orgId,
    workspaceId,
    email: normalizedEmail,
    role: 'owner',
    tokenHash,
    tokenHint: rawToken.slice(0, 8),
    invitedByUserId: auth.userId,
    status: 'pending',
    expiresAt,
  });

  await recordAuditLog({
    organizationId: orgId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'platform.organization.provisioned',
    entityType: 'organization',
    entityId: orgId,
    afterJson: {
      organizationName: input.organizationName,
      workspaceName: input.workspaceName,
      ownerEmail: normalizedEmail,
      includeDemoData: includeDemo,
    },
    ipAddress,
  });

  let emailDelivered = false;
  const base = (originUrl || process.env.APP_URL || '').trim().replace(/\/$/, '');
  if (base) {
    const provLocale = input.preset === 'iran' ? 'fa' : 'en';
    const inviteUrl = `${base}/?invite=${encodeURIComponent(rawToken)}&lang=${provLocale}`;
    const mailRes = await sendWorkspaceInviteEmail({
      toEmail: normalizedEmail,
      inviterName: auth.fullName,
      workspaceName: input.workspaceName,
      roleLabel: 'owner',
      inviteUrl,
      locale: provLocale,
    }).catch(() => ({ delivered: false }));
    emailDelivered = mailRes.delivered;
  }

  const overview = await getPlatformAdminOverview();
  return {
    inviteToken: rawToken,
    ownerEmail: normalizedEmail,
    emailDelivered,
    overview,
  };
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

export async function getPlatformReadinessReport(): Promise<PlatformReadinessReport> {
  let dbConnected = false;
  let latencyMs: number | null = null;
  let pgVectorInstalled = false;
  let pgVectorVersion: string | null = null;

  try {
    const pool = getPool();
    const start = Date.now();
    await pool.query('SELECT 1');
    latencyMs = Date.now() - start;
    dbConnected = true;

    const extRes = await pool.query<{ extversion: string }>(
      "SELECT extversion FROM pg_extension WHERE extname = 'vector' LIMIT 1",
    );
    if (extRes.rows[0]) {
      pgVectorInstalled = true;
      pgVectorVersion = extRes.rows[0].extversion;
    }
  } catch {
    dbConnected = false;
  }

  const sessionStatus = getSessionSecretStatus();
  const appUrl = process.env.APP_URL?.trim() ?? '';

  const requestedDriver = (process.env.STORAGE_DRIVER || 'local')
    .toLowerCase()
    .trim();
  const driver: 'local' | 's3' = requestedDriver === 's3' ? 's3' : 'local';

  let localDirWritable = false;
  try {
    const configuredDir = process.env.STORAGE_LOCAL_DIR?.trim();
    const baseDir = configuredDir
      ? path.resolve(process.cwd(), configuredDir)
      : path.resolve(process.cwd(), 'storage', 'uploads');
    await fs.mkdir(baseDir, { recursive: true });
    await fs.access(baseDir, fs.constants.W_OK);
    localDirWritable = true;
  } catch {
    localDirWritable = false;
  }

  const s3Configured = Boolean(
    process.env.S3_BUCKET &&
      process.env.S3_ACCESS_KEY_ID &&
      process.env.S3_SECRET_ACCESS_KEY,
  );

  return {
    database: {
      connected: dbConnected,
      latencyMs,
      pgVectorInstalled,
      pgVectorVersion,
    },
    security: {
      sessionSecretConfigured: sessionStatus.configured,
      sessionSecretStrong: sessionStatus.strong,
      appUrlConfigured: appUrl.length > 0,
      appUrlHttps: appUrl.toLowerCase().startsWith('https://'),
    },
    storage: {
      driver,
      localDirWritable,
      s3Configured,
    },
    runtime: {
      nodeVersion: process.version,
      nodeEnv: process.env.NODE_ENV || 'development',
      uptimeSeconds: Math.floor(process.uptime()),
    },
  };
}
