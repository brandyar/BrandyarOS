import { and, desc, eq, gt, ilike, inArray, lte, ne, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  catalogItems,
  contracts,
  crmDeals,
  employees,
  invoices,
  memberships,
  organizations,
  parties,
  passwordResetTokens,
  projects,
  workspaceTasks,
  salesOrders,
  sessions,
  users,
  workspaceFiles,
  workspaceModules,
  workspaces,
} from '../db/schema.ts';
import { hashPassword, verifyPassword, type AuthContext } from './auth.ts';
import { getAllowedOwnerUserIds, getOwnedPartyIds } from './dataScope.ts';
import { isDesktopEdition } from './edition.ts';
import { recordAuditLog } from './platformService.ts';
import {
  hasEffectivePermission,
  type PermissionKey,
} from './rbac.ts';
import type { DataVisibilityScope, NavSection } from '../types/os.ts';

function parseDeviceLabel(ua: string | null): string {
  if (!ua) return 'Unknown Device';
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /Chrome\//i.test(ua) && !/Edg\//i.test(ua)
      ? 'Chrome'
      : /Firefox\//i.test(ua)
        ? 'Firefox'
        : /Safari\//i.test(ua) && !/Chrome\//i.test(ua)
          ? 'Safari'
          : 'Browser';

  const os = /iPhone|iPad|iOS/i.test(ua)
    ? 'iOS'
    : /Android/i.test(ua)
      ? 'Android'
      : /Mac OS X|Macintosh/i.test(ua)
        ? 'macOS'
        : /Windows/i.test(ua)
          ? 'Windows'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'Web';

  return `${browser} · ${os}`;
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

export interface PaginatedActiveSessions {
  sessions: ActiveSessionSummary[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export async function listUserActiveSessions(
  auth: AuthContext,
  opts?: { page?: number; pageSize?: number },
): Promise<PaginatedActiveSessions> {
  const now = new Date();

  // Clean up expired sessions for this user so historical rows never bloat the list
  await db
    .delete(sessions)
    .where(and(eq(sessions.userId, auth.userId), lte(sessions.expiresAt, now)));

  const pageSize = Math.min(50, Math.max(1, Math.floor(opts?.pageSize ?? 6)));
  const requestedPage = Math.max(1, Math.floor(opts?.page ?? 1));

  const rows = await db
    .select({
      id: sessions.id,
      userAgent: sessions.userAgent,
      ipAddress: sessions.ipAddress,
      createdAt: sessions.createdAt,
      lastSeenAt: sessions.lastSeenAt,
      expiresAt: sessions.expiresAt,
    })
    .from(sessions)
    .where(and(eq(sessions.userId, auth.userId), gt(sessions.expiresAt, now)))
    .orderBy(desc(sessions.lastSeenAt));

  // Always show the current device at the very top of page 1
  const mapped: ActiveSessionSummary[] = rows
    .map((r) => ({
      id: r.id,
      deviceLabel: parseDeviceLabel(r.userAgent),
      ipAddress: r.ipAddress ?? '—',
      createdAt: r.createdAt.toISOString(),
      lastSeenAt: r.lastSeenAt.toISOString(),
      expiresAt: r.expiresAt.toISOString(),
      isCurrent: r.id === auth.sessionId,
    }))
    .sort((a, b) => {
      if (a.isCurrent && !b.isCurrent) return -1;
      if (!a.isCurrent && b.isCurrent) return 1;
      return b.lastSeenAt.localeCompare(a.lastSeenAt);
    });

  const total = mapped.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requestedPage, totalPages);
  const start = (page - 1) * pageSize;

  return {
    sessions: mapped.slice(start, start + pageSize),
    total,
    page,
    pageSize,
    totalPages,
  };
}

export async function revokeUserSessionById(
  auth: AuthContext,
  targetSessionId: string,
  ipAddress?: string | null,
  pagination?: { page?: number; pageSize?: number },
) {
  const [target] = await db
    .select({ id: sessions.id })
    .from(sessions)
    .where(
      and(eq(sessions.id, targetSessionId), eq(sessions.userId, auth.userId)),
    )
    .limit(1);

  if (!target) {
    throw new Error('Session not found.');
  }

  await db
    .delete(sessions)
    .where(
      and(eq(sessions.id, targetSessionId), eq(sessions.userId, auth.userId)),
    );

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'auth.session.revoked',
    entityType: 'session',
    entityId: targetSessionId,
    ipAddress,
  });

  const remaining = await listUserActiveSessions(auth, pagination);
  return {
    ...remaining,
    revokedCurrent: targetSessionId === auth.sessionId,
  };
}

export async function revokeOtherUserSessions(
  auth: AuthContext,
  ipAddress?: string | null,
) {
  await db
    .delete(sessions)
    .where(
      and(eq(sessions.userId, auth.userId), ne(sessions.id, auth.sessionId)),
    );

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'auth.sessions.revoked_others',
    entityType: 'user',
    entityId: auth.userId,
    ipAddress,
  });

  return listUserActiveSessions(auth, { page: 1 });
}

export async function changeUserPassword(
  auth: AuthContext,
  input: {
    currentPassword: string;
    newPassword: string;
    revokeOtherSessions: boolean;
  },
  ipAddress?: string | null,
) {
  const [userRow] = await db
    .select()
    .from(users)
    .where(eq(users.id, auth.userId))
    .limit(1);

  if (!userRow) {
    throw new Error('Account not found.');
  }

  if (!verifyPassword(input.currentPassword, userRow.passwordHash)) {
    throw new Error('Current password is incorrect.');
  }

  if (input.currentPassword === input.newPassword) {
    throw new Error('New password must be different from your current password.');
  }

  const nextHash = hashPassword(input.newPassword);
  await db
    .update(users)
    .set({ passwordHash: nextHash })
    .where(eq(users.id, auth.userId));

  if (input.revokeOtherSessions) {
    await db
      .delete(sessions)
      .where(
        and(eq(sessions.userId, auth.userId), ne(sessions.id, auth.sessionId)),
      );
  }

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'auth.password.changed',
    entityType: 'user',
    entityId: auth.userId,
    afterJson: { revokedOtherSessions: input.revokeOtherSessions },
    ipAddress,
  });

  return listUserActiveSessions(auth, { page: 1 });
}

export interface GlobalSearchResult {
  id: string;
  entityId: string;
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
  section: NavSection;
  titleFa: string;
  titleEn: string;
  subtitleFa: string;
  subtitleEn: string;
  amountUsd?: number;
  partyId?: string;
}

function escapeLikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export async function searchWorkspaceGlobal(
  auth: Pick<AuthContext, 'workspaceId' | 'role'> & {
    permissions?: PermissionKey[];
    userId?: string;
    dataScope?: DataVisibilityScope;
    departmentUserIds?: string[];
  },
  rawQuery: string,
  allowedPermissions?: PermissionKey[],
): Promise<GlobalSearchResult[]> {
  const cleaned = rawQuery.trim().slice(0, 100);
  if (!cleaned) return [];

  const pattern = `%${escapeLikePattern(cleaned)}%`;

  const modRows = await db
    .select({
      moduleId: workspaceModules.moduleId,
      enabled: workspaceModules.enabled,
    })
    .from(workspaceModules)
    .where(eq(workspaceModules.workspaceId, auth.workspaceId));

  const isEnabled = (modId: string) =>
    modRows.some((m) => m.moduleId === modId && m.enabled);

  const canPerm = (perm: PermissionKey) =>
    allowedPermissions
      ? allowedPermissions.includes(perm)
      : hasEffectivePermission(auth, perm);

  const canCrm = isEnabled('crm') && canPerm('crm:read');
  const canSales = isEnabled('sales') && canPerm('sales:read');
  const canInventory = isEnabled('inventory') && canPerm('inventory:read');
  const canProjects = isEnabled('projects') && canPerm('projects:read');
  const canFinance = isEnabled('finance') && canPerm('finance:read');
  const canHr = isEnabled('hr') && canPerm('hr:read');
  const canFiles = canPerm('files:read');
  const canContracts = canPerm('contracts:read');

  const allowedOwnerIds = auth.userId
    ? getAllowedOwnerUserIds({
        userId: auth.userId,
        dataScope: auth.dataScope ?? 'all',
        departmentUserIds: auth.departmentUserIds,
      })
    : null;
  const isScoped = allowedOwnerIds !== null;
  const ownedPartyIds = isScoped
    ? await getOwnedPartyIds(auth.workspaceId, allowedOwnerIds)
    : [];
  const ownedProjectIds =
    isScoped && canProjects && ownedPartyIds.length > 0
      ? (
          await db
            .select({ id: projects.id })
            .from(projects)
            .where(
              and(
                eq(projects.workspaceId, auth.workspaceId),
                inArray(projects.partyId, ownedPartyIds),
              ),
            )
        ).map((p) => p.id)
      : [];

  const [
    partyRows,
    dealRows,
    orderRows,
    catRows,
    prjRows,
    taskRows,
    invRows,
    empRows,
    fileRows,
    contractRows,
  ] = await Promise.all([
      canCrm
        ? db
            .select()
            .from(parties)
            .where(
              and(
                eq(parties.workspaceId, auth.workspaceId),
                ...(isScoped ? [inArray(parties.ownerUserId, allowedOwnerIds)] : []),
                or(
                  ilike(parties.code, pattern),
                  ilike(parties.nameFa, pattern),
                  ilike(parties.nameEn, pattern),
                  ilike(parties.contactFa, pattern),
                  ilike(parties.contactEn, pattern),
                  ilike(parties.email, pattern),
                  ilike(parties.cityFa, pattern),
                  ilike(parties.cityEn, pattern),
                ),
              ),
            )
            .limit(6)
        : Promise.resolve([]),
      canCrm
        ? db
            .select()
            .from(crmDeals)
            .where(
              and(
                eq(crmDeals.workspaceId, auth.workspaceId),
                ...(isScoped
                  ? [
                      ownedPartyIds.length > 0
                        ? or(
                            inArray(crmDeals.ownerUserId, allowedOwnerIds),
                            inArray(crmDeals.partyId, ownedPartyIds),
                          )
                        : inArray(crmDeals.ownerUserId, allowedOwnerIds),
                    ]
                  : []),
                or(
                  ilike(crmDeals.code, pattern),
                  ilike(crmDeals.titleFa, pattern),
                  ilike(crmDeals.titleEn, pattern),
                  ilike(crmDeals.stage, pattern),
                ),
              ),
            )
            .orderBy(desc(crmDeals.updatedAt))
            .limit(5)
        : Promise.resolve([]),
      canSales
        ? db
            .select()
            .from(salesOrders)
            .where(
              and(
                eq(salesOrders.workspaceId, auth.workspaceId),
                ...(isScoped
                  ? [
                      ownedPartyIds.length > 0
                        ? or(
                            inArray(salesOrders.ownerUserId, allowedOwnerIds),
                            inArray(salesOrders.partyId, ownedPartyIds),
                          )
                        : inArray(salesOrders.ownerUserId, allowedOwnerIds),
                    ]
                  : []),
                or(
                  ilike(salesOrders.number, pattern),
                  ilike(salesOrders.status, pattern),
                ),
              ),
            )
            .orderBy(desc(salesOrders.createdAt))
            .limit(6)
        : Promise.resolve([]),
      canInventory
        ? db
            .select()
            .from(catalogItems)
            .where(
              and(
                eq(catalogItems.workspaceId, auth.workspaceId),
                or(
                  ilike(catalogItems.sku, pattern),
                  ilike(catalogItems.nameFa, pattern),
                  ilike(catalogItems.nameEn, pattern),
                ),
              ),
            )
            .limit(6)
        : Promise.resolve([]),
      canProjects && (!isScoped || ownedPartyIds.length > 0)
        ? db
            .select()
            .from(projects)
            .where(
              and(
                eq(projects.workspaceId, auth.workspaceId),
                ...(isScoped ? [inArray(projects.partyId, ownedPartyIds)] : []),
                or(
                  ilike(projects.code, pattern),
                  ilike(projects.titleFa, pattern),
                  ilike(projects.titleEn, pattern),
                ),
              ),
            )
            .limit(5)
        : Promise.resolve([]),
      canProjects
        ? db
            .select()
            .from(workspaceTasks)
            .where(
              and(
                eq(workspaceTasks.workspaceId, auth.workspaceId),
                ...(isScoped
                  ? [
                      or(
                        inArray(workspaceTasks.assigneeUserId, allowedOwnerIds),
                        inArray(workspaceTasks.createdByUserId, allowedOwnerIds),
                        ...(ownedProjectIds.length > 0
                          ? [
                              and(
                                eq(workspaceTasks.entityType, 'project'),
                                inArray(workspaceTasks.entityId, ownedProjectIds),
                              ),
                            ]
                          : []),
                      ),
                    ]
                  : []),
                or(
                  ilike(workspaceTasks.title, pattern),
                  ilike(workspaceTasks.assigneeName, pattern),
                ),
              ),
            )
            .limit(6)
        : Promise.resolve([]),
      canFinance
        ? db
            .select()
            .from(invoices)
            .where(
              and(
                eq(invoices.workspaceId, auth.workspaceId),
                ...(isScoped
                  ? [
                      ownedPartyIds.length > 0
                        ? or(
                            inArray(invoices.ownerUserId, allowedOwnerIds),
                            inArray(invoices.partyId, ownedPartyIds),
                          )
                        : inArray(invoices.ownerUserId, allowedOwnerIds),
                    ]
                  : []),
                or(
                  ilike(invoices.number, pattern),
                  ilike(invoices.status, pattern),
                ),
              ),
            )
            .orderBy(desc(invoices.issuedAt))
            .limit(6)
        : Promise.resolve([]),
      canHr
        ? db
            .select()
            .from(employees)
            .where(
              and(
                eq(employees.workspaceId, auth.workspaceId),
                or(
                  ilike(employees.employeeCode, pattern),
                  ilike(employees.nameFa, pattern),
                  ilike(employees.nameEn, pattern),
                  ilike(employees.email, pattern),
                  ilike(employees.roleFa, pattern),
                  ilike(employees.roleEn, pattern),
                ),
              ),
            )
            .limit(5)
        : Promise.resolve([]),
      canFiles
        ? db
            .select()
            .from(workspaceFiles)
            .where(
              and(
                eq(workspaceFiles.workspaceId, auth.workspaceId),
                ilike(workspaceFiles.name, pattern),
              ),
            )
            .orderBy(desc(workspaceFiles.updatedAt))
            .limit(5)
        : Promise.resolve([]),
      canContracts && (!isScoped || ownedPartyIds.length > 0)
        ? db
            .select()
            .from(contracts)
            .where(
              and(
                eq(contracts.workspaceId, auth.workspaceId),
                ...(isScoped ? [inArray(contracts.partyId, ownedPartyIds)] : []),
                or(
                  ilike(contracts.number, pattern),
                  ilike(contracts.title, pattern),
                  ilike(contracts.status, pattern),
                ),
              ),
            )
            .orderBy(desc(contracts.updatedAt))
            .limit(5)
        : Promise.resolve([]),
    ]);

  const results: GlobalSearchResult[] = [];

  for (const p of partyRows) {
    results.push({
      id: `pty_${p.id}`,
      entityId: p.id,
      kind: 'party',
      section: 'crm',
      titleFa: p.nameFa,
      titleEn: p.nameEn,
      subtitleFa: `${p.code} · ${p.contactFa} · ${p.cityFa}`,
      subtitleEn: `${p.code} · ${p.contactEn} · ${p.cityEn}`,
      partyId: p.id,
    });
  }

  for (const d of dealRows) {
    results.push({
      id: `dl_${d.id}`,
      entityId: d.id,
      kind: 'deal',
      section: 'crm',
      titleFa: d.titleFa,
      titleEn: d.titleEn,
      subtitleFa: `${d.code} · معامله · ${d.probability}%`,
      subtitleEn: `${d.code} · Deal · ${d.probability}%`,
      amountUsd: Number((d.valueCents / 100).toFixed(2)),
      partyId: d.partyId,
    });
  }

  for (const o of orderRows) {
    results.push({
      id: `ord_${o.id}`,
      entityId: o.id,
      kind: 'order',
      section: 'sales',
      titleFa: o.number,
      titleEn: o.number,
      subtitleFa: `سفارش · ${o.status}`,
      subtitleEn: `Order · ${o.status}`,
      amountUsd: Number((o.totalCents / 100).toFixed(2)),
    });
  }

  for (const c of catRows) {
    results.push({
      id: `cat_${c.id}`,
      entityId: c.id,
      kind: 'catalog',
      section: 'inventory',
      titleFa: c.nameFa,
      titleEn: c.nameEn,
      subtitleFa: `${c.sku} · موجودی ${c.stockOnHand}`,
      subtitleEn: `${c.sku} · Stock ${c.stockOnHand}`,
      amountUsd: Number((c.unitPriceCents / 100).toFixed(2)),
    });
  }

  for (const prj of prjRows) {
    results.push({
      id: `prj_${prj.id}`,
      entityId: prj.id,
      kind: 'project',
      section: 'projects',
      titleFa: prj.titleFa,
      titleEn: prj.titleEn,
      subtitleFa: `${prj.code} · پروژه`,
      subtitleEn: `${prj.code} · Project`,
    });
  }

  for (const tk of taskRows) {
    results.push({
      id: `tsk_${tk.id}`,
      entityId: tk.id,
      kind: 'task',
      section: 'tasks',
      titleFa: tk.title,
      titleEn: tk.title,
      subtitleFa: `وظیفه · ${tk.assigneeName || '—'}`,
      subtitleEn: `Task · ${tk.assigneeName || '—'}`,
    });
  }

  for (const inv of invRows) {
    results.push({
      id: `inv_${inv.id}`,
      entityId: inv.id,
      kind: 'invoice',
      section: 'finance',
      titleFa: inv.number,
      titleEn: inv.number,
      subtitleFa: `فاکتور · ${inv.status}`,
      subtitleEn: `Invoice · ${inv.status}`,
      amountUsd: Number((inv.totalCents / 100).toFixed(2)),
    });
  }

  for (const emp of empRows) {
    results.push({
      id: `emp_${emp.id}`,
      entityId: emp.id,
      kind: 'employee',
      section: 'hr',
      titleFa: emp.nameFa,
      titleEn: emp.nameEn,
      subtitleFa: `${emp.employeeCode ? `${emp.employeeCode} · ` : ''}${emp.roleFa} · ${emp.departmentFa}`,
      subtitleEn: `${emp.employeeCode ? `${emp.employeeCode} · ` : ''}${emp.roleEn} · ${emp.departmentEn}`,
    });
  }

  for (const fl of fileRows) {
    results.push({
      id: `fil_${fl.id}`,
      entityId: fl.id,
      kind: 'file',
      section: 'files',
      titleFa: fl.name,
      titleEn: fl.name,
      subtitleFa: `سند · نسخه ${fl.currentVersion}`,
      subtitleEn: `File · v${fl.currentVersion}`,
    });
  }

  for (const ctr of contractRows) {
    results.push({
      id: `ctr_${ctr.id}`,
      entityId: ctr.id,
      kind: 'contract',
      section: 'contracts',
      titleFa: ctr.title,
      titleEn: ctr.title,
      subtitleFa: `${ctr.number} · قرارداد`,
      subtitleEn: `${ctr.number} · Contract`,
      amountUsd: Number((ctr.totalCents / 100).toFixed(2)),
    });
  }

  return results.slice(0, 28);
}

export async function exportUserGdprData(auth: AuthContext) {
  const [userRow] = await db
    .select({
      id: users.id,
      email: users.email,
      fullName: users.fullName,
      status: users.status,
      subscriptionPlan: users.subscriptionPlan,
      subscriptionStatus: users.subscriptionStatus,
      subscriptionExpiresAt: users.subscriptionExpiresAt,
      registeredVia: users.registeredVia,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.id, auth.userId))
    .limit(1);

  if (!userRow) {
    throw new Error('User account not found.');
  }

  const [membershipRows, sessionRows, userAuditRows] = await Promise.all([
    db
      .select({
        membershipId: memberships.id,
        role: memberships.role,
        status: memberships.status,
        workspaceId: workspaces.id,
        workspaceSlug: workspaces.slug,
        workspaceNameFa: workspaces.nameFa,
        workspaceNameEn: workspaces.nameEn,
        countryCode: workspaces.countryCode,
        currency: workspaces.currency,
        locale: workspaces.locale,
        organizationId: organizations.id,
        organizationNameFa: organizations.nameFa,
        organizationNameEn: organizations.nameEn,
      })
      .from(memberships)
      .innerJoin(workspaces, eq(memberships.workspaceId, workspaces.id))
      .leftJoin(organizations, eq(workspaces.organizationId, organizations.id))
      .where(eq(memberships.userId, auth.userId)),
    db
      .select({
        id: sessions.id,
        userAgent: sessions.userAgent,
        ipAddress: sessions.ipAddress,
        createdAt: sessions.createdAt,
        lastSeenAt: sessions.lastSeenAt,
        expiresAt: sessions.expiresAt,
      })
      .from(sessions)
      .where(eq(sessions.userId, auth.userId))
      .orderBy(desc(sessions.lastSeenAt)),
    db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        workspaceId: auditLogs.workspaceId,
        ipAddress: auditLogs.ipAddress,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .where(eq(auditLogs.actorUserId, auth.userId))
      .orderBy(desc(auditLogs.createdAt))
      .limit(200),
  ]);

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'account.gdpr_exported',
    entityType: 'user',
    entityId: auth.userId,
  });

  return {
    schema: 'brandyar.gdpr.export.v1',
    exportedAt: new Date().toISOString(),
    account: {
      id: userRow.id,
      email: userRow.email,
      fullName: userRow.fullName,
      status: userRow.status,
      subscriptionPlan: userRow.subscriptionPlan,
      subscriptionStatus: userRow.subscriptionStatus,
      subscriptionExpiresAt: userRow.subscriptionExpiresAt?.toISOString() ?? null,
      registeredVia: userRow.registeredVia,
      createdAt: userRow.createdAt.toISOString(),
    },
    memberships: membershipRows,
    activeSessions: sessionRows.map((s) => ({
      id: s.id,
      deviceLabel: parseDeviceLabel(s.userAgent),
      ipAddress: s.ipAddress ?? '—',
      createdAt: s.createdAt.toISOString(),
      lastSeenAt: s.lastSeenAt.toISOString(),
      expiresAt: s.expiresAt.toISOString(),
    })),
    recentActivityLog: userAuditRows.map((a) => ({
      id: a.id,
      action: a.action,
      entityType: a.entityType,
      entityId: a.entityId,
      workspaceId: a.workspaceId,
      ipAddress: a.ipAddress ?? '—',
      createdAt: a.createdAt.toISOString(),
    })),
  };
}

export async function deleteUserAccountGdpr(
  auth: AuthContext,
  input: { password: string; confirmation: string },
  ipAddress?: string | null,
): Promise<{ deleted: true }> {
  if (input.confirmation.trim().toUpperCase() !== 'DELETE') {
    throw new Error('Please type DELETE to confirm permanent account deletion.');
  }

  const [userRow] = await db
    .select({
      id: users.id,
      email: users.email,
      passwordHash: users.passwordHash,
      isPlatformAdmin: users.isPlatformAdmin,
    })
    .from(users)
    .where(eq(users.id, auth.userId))
    .limit(1);

  if (!userRow) {
    throw new Error('User account not found.');
  }
  if (!verifyPassword(input.password, userRow.passwordHash)) {
    throw new Error('Current password is incorrect.');
  }

  if (userRow.isPlatformAdmin && !isDesktopEdition()) {
    const otherAdmins = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.isPlatformAdmin, true), ne(users.id, auth.userId)))
      .limit(1);
    const totalOtherUsers = await db
      .select({ id: users.id })
      .from(users)
      .where(ne(users.id, auth.userId))
      .limit(1);
    if (otherAdmins.length === 0 && totalOtherUsers.length > 0) {
      throw new Error(
        'Cannot delete the sole platform administrator while other user accounts exist.',
      );
    }
  }

  const ownedOrgs = await db
    .select({ id: organizations.id, nameEn: organizations.nameEn })
    .from(organizations)
    .where(eq(organizations.ownerUserId, auth.userId));

  const soleOwnedEmptyOrgIds: string[] = [];
  for (const org of ownedOrgs) {
    const orgWorkspaces = await db
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.organizationId, org.id));
    let hasOtherActiveMember = false;
    for (const ws of orgWorkspaces) {
      const otherMembers = await db
        .select({ id: memberships.id })
        .from(memberships)
        .where(
          and(
            eq(memberships.workspaceId, ws.id),
            ne(memberships.userId, auth.userId),
            eq(memberships.status, 'active'),
          ),
        )
        .limit(1);
      if (otherMembers.length > 0) {
        hasOtherActiveMember = true;
        break;
      }
    }
    if (hasOtherActiveMember) {
      throw new Error(
        `Transfer ownership of "${org.nameEn}" or remove other members before deleting your account.`,
      );
    }
    soleOwnedEmptyOrgIds.push(org.id);
  }

  await db.transaction(async (tx) => {
    await tx.delete(sessions).where(eq(sessions.userId, auth.userId));
    await tx.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, auth.userId));
    await tx.delete(memberships).where(eq(memberships.userId, auth.userId));

    for (const orgId of soleOwnedEmptyOrgIds) {
      await tx.delete(workspaces).where(eq(workspaces.organizationId, orgId));
      await tx.delete(organizations).where(eq(organizations.id, orgId));
    }

    await tx.delete(users).where(eq(users.id, auth.userId));
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: null,
    actorEmail: 'gdpr-erased@redacted.local',
    actorName: 'GDPR Erased Account',
    action: 'account.gdpr_deleted',
    entityType: 'user',
    entityId: auth.userId,
    ipAddress,
  });

  return { deleted: true };
}
