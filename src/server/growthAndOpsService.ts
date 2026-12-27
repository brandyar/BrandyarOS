import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  activities,
  automations,
  campaigns,
  employees,
  hrCompensationPlans,
  hrCustomRoles,
  hrDepartments,
  hrLeaveRequests,
  hrPayslips,
  hrSalaryAdvances,
  journalEntries,
  journalLines,
  marketingLeadForms,
  parties,
  projects,
  projectTasks,
  workflowRuns,
  workspaceModules,
  workspaces,
  workspaceTasks,
} from '../db/schema.ts';
import { getCountryProfile } from '../lib/countries.ts';
import type { WorkspaceState } from '../data/seed.ts';
import type {
  AutomationActionType,
  CommissionTier,
  CommissionTierMode,
  CompensationModelType,
  DataVisibilityScope,
  LeaveDurationUnit,
  LeaveStatus,
  LeaveType,
  ModuleId,
  PartySource,
  PermissionKey,
  WorkspaceRole,
} from '../types/os.ts';
import type { AuthContext } from './auth.ts';
import { runAutomationAiAction } from './agentMemoryAndBriefing.ts';
import { normalizeDataScope } from './dataScope.ts';
import { notifyWorkspaceMembers } from './notificationsService.ts';
import {
  assertInvitationSeatEligibility,
  createWorkspaceInvitation,
  recordAuditLog,
} from './platformService.ts';
import { ALL_PERMISSIONS } from './rbac.ts';
import { getWorkspaceState } from './workspaceService.ts';

function uid(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function toCents(usd: number): number {
  return Math.round((Number.isFinite(usd) ? usd : 0) * 100);
}

const VALID_PERMISSIONS_SET = new Set<string>(ALL_PERMISSIONS);

function sanitizePermissionList(list?: string[]): PermissionKey[] {
  if (!Array.isArray(list)) return [];
  return Array.from(
    new Set(
      list.filter(
        (p): p is PermissionKey =>
          typeof p === 'string' && VALID_PERMISSIONS_SET.has(p),
      ),
    ),
  );
}

function sanitizeCommissionTiers(tiers?: CommissionTier[]): CommissionTier[] {
  if (!Array.isArray(tiers)) return [];
  return tiers
    .map((t, index) => ({
      id: t.id?.trim() || `tier_${index + 1}`,
      minSalesUsd: Math.max(0, Number(t.minSalesUsd) || 0),
      maxSalesUsd:
        t.maxSalesUsd === null || t.maxSalesUsd === undefined || Number(t.maxSalesUsd) <= 0
          ? null
          : Math.max(0, Number(t.maxSalesUsd)),
      ratePercent: Math.min(100, Math.max(0, Number(t.ratePercent) || 0)),
      bonusUsd: Math.max(0, Number(t.bonusUsd) || 0),
    }))
    .sort((a, b) => a.minSalesUsd - b.minSalesUsd);
}

function computeHourlyDuration(startTime?: string, endTime?: string, explicitHours?: number): number {
  if (typeof explicitHours === 'number' && explicitHours > 0) {
    return Math.min(24, Math.max(1, Math.round(explicitHours)));
  }
  if (startTime && endTime) {
    const [sh, sm] = startTime.split(':').map(Number);
    const [eh, em] = endTime.split(':').map(Number);
    if (!Number.isNaN(sh) && !Number.isNaN(eh)) {
      const diffHours = (eh * 60 + (em || 0) - (sh * 60 + (sm || 0))) / 60;
      if (diffHours > 0) {
        return Math.min(24, Math.max(1, Math.round(diffHours)));
      }
    }
  }
  return 2;
}

async function isModuleActive(workspaceId: string, moduleId: ModuleId): Promise<boolean> {
  const [row] = await db
    .select({ enabled: workspaceModules.enabled })
    .from(workspaceModules)
    .where(
      and(
        eq(workspaceModules.workspaceId, workspaceId),
        eq(workspaceModules.moduleId, moduleId),
      ),
    )
    .limit(1);
  return row ? row.enabled : true;
}

async function assertModuleActive(workspaceId: string, moduleId: ModuleId): Promise<void> {
  const active = await isModuleActive(workspaceId, moduleId);
  if (!active) {
    throw new Error(`${moduleId} module is disabled in this workspace.`);
  }
}

function isPrivateOrBlockedIp(ip: string): boolean {
  const cleaned = ip.replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();
  if (cleaned === '::1' || cleaned === '::' || cleaned.startsWith('fe80:') || cleaned.startsWith('fc') || cleaned.startsWith('fd')) {
    return true;
  }
  if (cleaned.startsWith('::ffff:')) {
    const mapped = cleaned.slice('::ffff:'.length);
    if (net.isIPv4(mapped)) return isPrivateOrBlockedIp(mapped);
    return true;
  }
  if (net.isIPv4(cleaned)) {
    const parts = cleaned.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  return false;
}

export async function assertSafeWebhookUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid webhook URL format.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Webhook URL must use http or https protocol.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.home.arpa')
  ) {
    throw new Error('Local or internal webhook hosts are blocked.');
  }
  if (net.isIP(hostname) && isPrivateOrBlockedIp(hostname)) {
    throw new Error('Private IP addresses are blocked for webhooks.');
  }
  try {
    const resolved = await dns.lookup(hostname, { all: true });
    for (const addr of resolved) {
      if (isPrivateOrBlockedIp(addr.address)) {
        throw new Error('Webhook host resolves to a blocked private network.');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('blocked')) {
      throw err;
    }
    throw new Error('Unable to resolve webhook hostname safely.');
  }
  return parsed;
}

// ============================================================
// HR — Employees, Departments, Custom RBAC Roles, Compensation Plans, Leaves & Salary Advances
// ============================================================

export async function createEmployeeRecord(
  auth: AuthContext,
  input: {
    employeeCode?: string;
    nameFa: string;
    nameEn: string;
    roleFa: string;
    roleEn: string;
    departmentFa?: string;
    departmentEn?: string;
    departmentId?: string;
    email: string;
    phone?: string;
    status?: 'active' | 'on_leave' | 'inactive';
    customRoleId?: string;
    customPermissions?: string[];
    compensationPlanId?: string;
    compensationType?: CompensationModelType;
    commissionTierMode?: CommissionTierMode;
    baseSalaryUsd?: number;
    flatCommissionPercent?: number;
    commissionTiers?: CommissionTier[];
    monthlySalesVolumeUsd?: number;
    annualLeaveQuotaDays?: number;
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'hr');
  const empId = uid('emp');

  let resolvedDeptFa = input.departmentFa?.trim() || 'عملیات';
  let resolvedDeptEn = input.departmentEn?.trim() || 'Operations';
  let resolvedDeptId: string | null = input.departmentId?.trim() || null;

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

  let compType: CompensationModelType = input.compensationType ?? 'fixed';
  let tierMode: CommissionTierMode = input.commissionTierMode ?? 'marginal';
  let baseSalaryCents = toCents(input.baseSalaryUsd ?? 2000);
  let flatCommissionBps = Math.round((input.flatCommissionPercent ?? 0) * 100);
  let tiers = sanitizeCommissionTiers(input.commissionTiers);
  let resolvedPlanId: string | null = input.compensationPlanId?.trim() || null;

  if (resolvedPlanId && !input.compensationType) {
    const [plan] = await db
      .select()
      .from(hrCompensationPlans)
      .where(
        and(
          eq(hrCompensationPlans.workspaceId, auth.workspaceId),
          eq(hrCompensationPlans.id, resolvedPlanId),
        ),
      )
      .limit(1);
    if (plan) {
      compType = (plan.modelType || 'fixed_plus_commission') as CompensationModelType;
      tierMode = (plan.tierMode || 'marginal') as CommissionTierMode;
      baseSalaryCents = plan.defaultBaseSalaryCents;
      flatCommissionBps = plan.flatCommissionBps;
      tiers = Array.isArray(plan.tiers) ? plan.tiers : [];
    } else {
      resolvedPlanId = null;
    }
  }

  if (compType === 'commission_only') {
    baseSalaryCents = 0;
  }

  const [{ totalEmp }] = await db
    .select({ totalEmp: sql<number>`count(*)::int` })
    .from(employees)
    .where(eq(employees.workspaceId, auth.workspaceId));

  const code =
    input.employeeCode?.trim() || `EMP-${101 + (Number(totalEmp) || 0)}`;

  await db.insert(employees).values({
    id: empId,
    workspaceId: auth.workspaceId,
    employeeCode: code,
    nameFa: input.nameFa.trim(),
    nameEn: input.nameEn.trim(),
    roleFa: input.roleFa.trim(),
    roleEn: input.roleEn.trim(),
    departmentFa: resolvedDeptFa,
    departmentEn: resolvedDeptEn,
    departmentId: resolvedDeptId,
    email: input.email.trim().toLowerCase(),
    phone: input.phone?.trim() || null,
    status: input.status ?? 'active',
    customRoleId: input.customRoleId?.trim() || null,
    customPermissions: sanitizePermissionList(input.customPermissions),
    compensationPlanId: resolvedPlanId,
    compensationType: compType,
    commissionTierMode: tierMode,
    baseSalaryCents,
    flatCommissionBps,
    commissionTiers: tiers,
    monthlySalesCents: toCents(input.monthlySalesVolumeUsd ?? 0),
    annualLeaveQuotaDays: Math.max(0, Math.min(365, Math.round(input.annualLeaveQuotaDays ?? 26))),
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
    summaryFa: `کارمند جدید «${input.nameFa.trim()}» (${code}) به تیم اضافه شد.`,
    summaryEn: `Onboarded employee "${input.nameEn.trim()}" (${code}).`,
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
      email: input.email.trim().toLowerCase(),
      roleEn: input.roleEn,
      compensationType: compType,
    },
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function updateEmployeeRecord(
  auth: AuthContext,
  employeeId: string,
  patch: {
    employeeCode?: string;
    nameFa?: string;
    nameEn?: string;
    roleFa?: string;
    roleEn?: string;
    departmentFa?: string;
    departmentEn?: string;
    departmentId?: string | null;
    email?: string;
    phone?: string | null;
    status?: 'active' | 'on_leave' | 'inactive';
    customRoleId?: string | null;
    customPermissions?: string[];
    compensationPlanId?: string | null;
    compensationType?: CompensationModelType;
    commissionTierMode?: CommissionTierMode;
    baseSalaryUsd?: number;
    flatCommissionPercent?: number;
    commissionTiers?: CommissionTier[];
    monthlySalesVolumeUsd?: number;
    annualLeaveQuotaDays?: number;
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'hr');
  const [existing] = await db
    .select()
    .from(employees)
    .where(and(eq(employees.workspaceId, auth.workspaceId), eq(employees.id, employeeId)))
    .limit(1);
  if (!existing) throw new Error('Employee not found in workspace.');

  let nextDeptId =
    patch.departmentId !== undefined ? patch.departmentId : existing.departmentId;
  let nextDeptFa = patch.departmentFa?.trim() ?? existing.departmentFa;
  let nextDeptEn = patch.departmentEn?.trim() ?? existing.departmentEn;

  if (patch.departmentId) {
    const [dept] = await db
      .select()
      .from(hrDepartments)
      .where(
        and(
          eq(hrDepartments.workspaceId, auth.workspaceId),
          eq(hrDepartments.id, patch.departmentId),
        ),
      )
      .limit(1);
    if (dept) {
      nextDeptId = dept.id;
      nextDeptFa = dept.nameFa;
      nextDeptEn = dept.nameEn;
    }
  }

  const nextCompType =
    (patch.compensationType ?? existing.compensationType ?? 'fixed') as CompensationModelType;
  const nextBaseSalaryCents =
    nextCompType === 'commission_only'
      ? 0
      : patch.baseSalaryUsd !== undefined
        ? toCents(patch.baseSalaryUsd)
        : existing.baseSalaryCents;

  await db
    .update(employees)
    .set({
      employeeCode:
        patch.employeeCode !== undefined
          ? patch.employeeCode.trim() || existing.employeeCode
          : existing.employeeCode,
      nameFa: patch.nameFa?.trim() || existing.nameFa,
      nameEn: patch.nameEn?.trim() || existing.nameEn,
      roleFa: patch.roleFa?.trim() || existing.roleFa,
      roleEn: patch.roleEn?.trim() || existing.roleEn,
      departmentFa: nextDeptFa,
      departmentEn: nextDeptEn,
      departmentId: nextDeptId,
      email: patch.email ? patch.email.trim().toLowerCase() : existing.email,
      phone:
        patch.phone !== undefined
          ? patch.phone?.trim() || null
          : existing.phone,
      status: patch.status ?? existing.status,
      customRoleId:
        patch.customRoleId !== undefined
          ? patch.customRoleId?.trim() || null
          : existing.customRoleId,
      customPermissions:
        patch.customPermissions !== undefined
          ? sanitizePermissionList(patch.customPermissions)
          : existing.customPermissions,
      compensationPlanId:
        patch.compensationPlanId !== undefined
          ? patch.compensationPlanId?.trim() || null
          : existing.compensationPlanId,
      compensationType: nextCompType,
      commissionTierMode:
        patch.commissionTierMode ?? existing.commissionTierMode ?? 'marginal',
      baseSalaryCents: nextBaseSalaryCents,
      flatCommissionBps:
        patch.flatCommissionPercent !== undefined
          ? Math.round(patch.flatCommissionPercent * 100)
          : existing.flatCommissionBps,
      commissionTiers:
        patch.commissionTiers !== undefined
          ? sanitizeCommissionTiers(patch.commissionTiers)
          : existing.commissionTiers,
      monthlySalesCents:
        patch.monthlySalesVolumeUsd !== undefined
          ? toCents(patch.monthlySalesVolumeUsd)
          : existing.monthlySalesCents,
      annualLeaveQuotaDays:
        patch.annualLeaveQuotaDays !== undefined
          ? Math.max(0, Math.min(365, Math.round(patch.annualLeaveQuotaDays)))
          : existing.annualLeaveQuotaDays,
    })
    .where(and(eq(employees.workspaceId, auth.workspaceId), eq(employees.id, employeeId)));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'hr.employee.updated',
    entityType: 'employee',
    entityId: employeeId,
    beforeJson: {
      status: existing.status,
      roleEn: existing.roleEn,
      compensationType: existing.compensationType,
      customRoleId: existing.customRoleId,
    },
    afterJson: patch as Record<string, unknown>,
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function deleteEmployeeRecord(
  auth: AuthContext,
  employeeId: string,
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'hr');
  const [existing] = await db
    .select()
    .from(employees)
    .where(and(eq(employees.workspaceId, auth.workspaceId), eq(employees.id, employeeId)))
    .limit(1);
  if (!existing) throw new Error('Employee not found in workspace.');

  await db
    .delete(employees)
    .where(and(eq(employees.workspaceId, auth.workspaceId), eq(employees.id, employeeId)));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'hr.employee.deleted',
    entityType: 'employee',
    entityId: employeeId,
    beforeJson: { email: existing.email, nameEn: existing.nameEn },
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function createEmployeeWithOptionalInvite(
  auth: AuthContext,
  input: Parameters<typeof createEmployeeRecord>[1] & {
    sendInvite?: boolean;
    inviteRole?: WorkspaceRole;
  },
  ipAddress: string | null,
  originUrl?: string,
) {
  let shouldInvite = Boolean(input.sendInvite);
  const inviteRole: WorkspaceRole = input.inviteRole ?? 'member';
  let alreadyMember = false;

  if (shouldInvite) {
    if (!auth.permissions.includes('members:manage')) {
      throw new Error('Insufficient permissions: requires members:manage.');
    }
    const eligibility = await assertInvitationSeatEligibility(
      auth,
      input.email,
      inviteRole,
    );
    if (eligibility.alreadyMember) {
      alreadyMember = true;
      shouldInvite = false;
    }
  }

  let state = await createEmployeeRecord(auth, input, ipAddress);
  let invite: {
    inviteToken: string;
    inviteEmail: string;
    inviteRole: WorkspaceRole;
    emailDelivered: boolean;
  } | null = null;

  if (shouldInvite) {
    const invRes = await createWorkspaceInvitation(
      auth,
      { email: input.email, role: inviteRole },
      ipAddress,
      originUrl,
    );
    invite = {
      inviteToken: invRes.inviteToken,
      inviteEmail: invRes.inviteEmail,
      inviteRole: invRes.inviteRole,
      emailDelivered: invRes.emailDelivered,
    };
    state = invRes.state;
  }

  return { state, invite, alreadyMember };
}

export async function inviteEmployeeToWorkspace(
  auth: AuthContext,
  employeeId: string,
  role: WorkspaceRole,
  ipAddress: string | null,
  originUrl?: string,
) {
  await assertModuleActive(auth.workspaceId, 'hr');
  const [emp] = await db
    .select({ id: employees.id, email: employees.email })
    .from(employees)
    .where(
      and(
        eq(employees.workspaceId, auth.workspaceId),
        eq(employees.id, employeeId),
      ),
    )
    .limit(1);

  if (!emp) {
    throw new Error('Employee not found in workspace.');
  }

  const invRes = await createWorkspaceInvitation(
    auth,
    { email: emp.email, role },
    ipAddress,
    originUrl,
  );

  return {
    inviteToken: invRes.inviteToken,
    inviteEmail: invRes.inviteEmail,
    inviteRole: invRes.inviteRole,
    emailDelivered: invRes.emailDelivered,
    state: invRes.state,
  };
}

// --- HR Departments ---

export async function createDepartmentRecord(
  auth: AuthContext,
  input: {
    code?: string;
    nameFa: string;
    nameEn: string;
    managerEmployeeId?: string;
    description?: string;
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'hr');
  const deptId = uid('dept');
  const rawCode =
    input.code?.trim().toUpperCase() ||
    `DEPT-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  await db.insert(hrDepartments).values({
    id: deptId,
    workspaceId: auth.workspaceId,
    code: rawCode,
    nameFa: input.nameFa.trim(),
    nameEn: input.nameEn.trim(),
    managerEmployeeId: input.managerEmployeeId?.trim() || null,
    description: input.description?.trim() || null,
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'hr.department.created',
    entityType: 'hr_department',
    entityId: deptId,
    afterJson: { code: rawCode, nameEn: input.nameEn.trim() },
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function updateDepartmentRecord(
  auth: AuthContext,
  departmentId: string,
  patch: {
    code?: string;
    nameFa?: string;
    nameEn?: string;
    managerEmployeeId?: string | null;
    description?: string | null;
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'hr');
  const [existing] = await db
    .select()
    .from(hrDepartments)
    .where(
      and(
        eq(hrDepartments.workspaceId, auth.workspaceId),
        eq(hrDepartments.id, departmentId),
      ),
    )
    .limit(1);
  if (!existing) throw new Error('Department not found.');

  const nextNameFa = patch.nameFa?.trim() || existing.nameFa;
  const nextNameEn = patch.nameEn?.trim() || existing.nameEn;

  await db.transaction(async (tx) => {
    await tx
      .update(hrDepartments)
      .set({
        code: patch.code?.trim().toUpperCase() || existing.code,
        nameFa: nextNameFa,
        nameEn: nextNameEn,
        managerEmployeeId:
          patch.managerEmployeeId !== undefined
            ? patch.managerEmployeeId?.trim() || null
            : existing.managerEmployeeId,
        description:
          patch.description !== undefined
            ? patch.description?.trim() || null
            : existing.description,
      })
      .where(
        and(
          eq(hrDepartments.workspaceId, auth.workspaceId),
          eq(hrDepartments.id, departmentId),
        ),
      );

    await tx
      .update(employees)
      .set({
        departmentFa: nextNameFa,
        departmentEn: nextNameEn,
      })
      .where(
        and(
          eq(employees.workspaceId, auth.workspaceId),
          eq(employees.departmentId, departmentId),
        ),
      );
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'hr.department.updated',
    entityType: 'hr_department',
    entityId: departmentId,
    afterJson: patch as Record<string, unknown>,
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function deleteDepartmentRecord(
  auth: AuthContext,
  departmentId: string,
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'hr');
  await db.transaction(async (tx) => {
    await tx
      .update(employees)
      .set({ departmentId: null })
      .where(
        and(
          eq(employees.workspaceId, auth.workspaceId),
          eq(employees.departmentId, departmentId),
        ),
      );
    await tx
      .delete(hrDepartments)
      .where(
        and(
          eq(hrDepartments.workspaceId, auth.workspaceId),
          eq(hrDepartments.id, departmentId),
        ),
      );
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'hr.department.deleted',
    entityType: 'hr_department',
    entityId: departmentId,
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

// --- Custom RBAC Roles ---

export async function createCustomRoleRecord(
  auth: AuthContext,
  input: {
    nameFa: string;
    nameEn: string;
    description?: string;
    permissions: string[];
    dataScope?: DataVisibilityScope;
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'hr');
  const roleId = uid('crole');
  const perms = sanitizePermissionList(input.permissions);
  const scope = normalizeDataScope(input.dataScope);

  await db.insert(hrCustomRoles).values({
    id: roleId,
    workspaceId: auth.workspaceId,
    nameFa: input.nameFa.trim(),
    nameEn: input.nameEn.trim(),
    description: input.description?.trim() || null,
    permissions: perms,
    dataScope: scope,
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'hr.custom_role.created',
    entityType: 'hr_custom_role',
    entityId: roleId,
    afterJson: { nameEn: input.nameEn.trim(), permissions: perms, dataScope: scope },
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function updateCustomRoleRecord(
  auth: AuthContext,
  roleId: string,
  patch: {
    nameFa?: string;
    nameEn?: string;
    description?: string | null;
    permissions?: string[];
    dataScope?: DataVisibilityScope;
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'hr');
  const [existing] = await db
    .select()
    .from(hrCustomRoles)
    .where(
      and(
        eq(hrCustomRoles.workspaceId, auth.workspaceId),
        eq(hrCustomRoles.id, roleId),
      ),
    )
    .limit(1);
  if (!existing) throw new Error('Custom role not found.');

  const nextScope =
    patch.dataScope !== undefined
      ? normalizeDataScope(patch.dataScope)
      : normalizeDataScope(existing.dataScope);

  await db
    .update(hrCustomRoles)
    .set({
      nameFa: patch.nameFa?.trim() || existing.nameFa,
      nameEn: patch.nameEn?.trim() || existing.nameEn,
      description:
        patch.description !== undefined
          ? patch.description?.trim() || null
          : existing.description,
      permissions:
        patch.permissions !== undefined
          ? sanitizePermissionList(patch.permissions)
          : existing.permissions,
      dataScope: nextScope,
    })
    .where(
      and(
        eq(hrCustomRoles.workspaceId, auth.workspaceId),
        eq(hrCustomRoles.id, roleId),
      ),
    );

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'hr.custom_role.updated',
    entityType: 'hr_custom_role',
    entityId: roleId,
    afterJson: { ...(patch as Record<string, unknown>), dataScope: nextScope },
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function deleteCustomRoleRecord(
  auth: AuthContext,
  roleId: string,
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'hr');
  await db.transaction(async (tx) => {
    await tx
      .update(employees)
      .set({ customRoleId: null })
      .where(
        and(
          eq(employees.workspaceId, auth.workspaceId),
          eq(employees.customRoleId, roleId),
        ),
      );
    await tx
      .delete(hrCustomRoles)
      .where(
        and(
          eq(hrCustomRoles.workspaceId, auth.workspaceId),
          eq(hrCustomRoles.id, roleId),
        ),
      );
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'hr.custom_role.deleted',
    entityType: 'hr_custom_role',
    entityId: roleId,
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

// --- Compensation Plans (Fixed, Fixed+Commission, Commission-Only, Marginal & Non-Marginal Tiers) ---

export async function createCompensationPlanRecord(
  auth: AuthContext,
  input: {
    nameFa: string;
    nameEn: string;
    modelType: CompensationModelType;
    tierMode: CommissionTierMode;
    defaultBaseSalaryUsd: number;
    flatCommissionPercent?: number;
    tiers?: CommissionTier[];
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'hr');
  const planId = uid('cplan');
  const cleanTiers = sanitizeCommissionTiers(input.tiers);

  await db.insert(hrCompensationPlans).values({
    id: planId,
    workspaceId: auth.workspaceId,
    nameFa: input.nameFa.trim(),
    nameEn: input.nameEn.trim(),
    modelType: input.modelType,
    tierMode: input.tierMode,
    defaultBaseSalaryCents:
      input.modelType === 'commission_only'
        ? 0
        : toCents(input.defaultBaseSalaryUsd),
    flatCommissionBps: Math.round((input.flatCommissionPercent ?? 0) * 100),
    tiers: cleanTiers,
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'hr.compensation_plan.created',
    entityType: 'hr_compensation_plan',
    entityId: planId,
    afterJson: {
      nameEn: input.nameEn.trim(),
      modelType: input.modelType,
      tierMode: input.tierMode,
    },
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function updateCompensationPlanRecord(
  auth: AuthContext,
  planId: string,
  patch: {
    nameFa?: string;
    nameEn?: string;
    modelType?: CompensationModelType;
    tierMode?: CommissionTierMode;
    defaultBaseSalaryUsd?: number;
    flatCommissionPercent?: number;
    tiers?: CommissionTier[];
    propagateToAssignedEmployees?: boolean;
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'hr');
  const [existing] = await db
    .select()
    .from(hrCompensationPlans)
    .where(
      and(
        eq(hrCompensationPlans.workspaceId, auth.workspaceId),
        eq(hrCompensationPlans.id, planId),
      ),
    )
    .limit(1);
  if (!existing) throw new Error('Compensation plan not found.');

  const nextModelType = (patch.modelType ?? existing.modelType) as CompensationModelType;
  const nextTierMode = (patch.tierMode ?? existing.tierMode) as CommissionTierMode;
  const nextBaseCents =
    nextModelType === 'commission_only'
      ? 0
      : patch.defaultBaseSalaryUsd !== undefined
        ? toCents(patch.defaultBaseSalaryUsd)
        : existing.defaultBaseSalaryCents;
  const nextFlatBps =
    patch.flatCommissionPercent !== undefined
      ? Math.round(patch.flatCommissionPercent * 100)
      : existing.flatCommissionBps;
  const nextTiers =
    patch.tiers !== undefined
      ? sanitizeCommissionTiers(patch.tiers)
      : existing.tiers;

  await db.transaction(async (tx) => {
    await tx
      .update(hrCompensationPlans)
      .set({
        nameFa: patch.nameFa?.trim() || existing.nameFa,
        nameEn: patch.nameEn?.trim() || existing.nameEn,
        modelType: nextModelType,
        tierMode: nextTierMode,
        defaultBaseSalaryCents: nextBaseCents,
        flatCommissionBps: nextFlatBps,
        tiers: nextTiers,
      })
      .where(
        and(
          eq(hrCompensationPlans.workspaceId, auth.workspaceId),
          eq(hrCompensationPlans.id, planId),
        ),
      );

    if (patch.propagateToAssignedEmployees) {
      await tx
        .update(employees)
        .set({
          compensationType: nextModelType,
          commissionTierMode: nextTierMode,
          baseSalaryCents: nextBaseCents,
          flatCommissionBps: nextFlatBps,
          commissionTiers: nextTiers,
        })
        .where(
          and(
            eq(employees.workspaceId, auth.workspaceId),
            eq(employees.compensationPlanId, planId),
          ),
        );
    }
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'hr.compensation_plan.updated',
    entityType: 'hr_compensation_plan',
    entityId: planId,
    afterJson: patch as Record<string, unknown>,
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function deleteCompensationPlanRecord(
  auth: AuthContext,
  planId: string,
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'hr');
  await db.transaction(async (tx) => {
    await tx
      .update(employees)
      .set({ compensationPlanId: null })
      .where(
        and(
          eq(employees.workspaceId, auth.workspaceId),
          eq(employees.compensationPlanId, planId),
        ),
      );
    await tx
      .delete(hrCompensationPlans)
      .where(
        and(
          eq(hrCompensationPlans.workspaceId, auth.workspaceId),
          eq(hrCompensationPlans.id, planId),
        ),
      );
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'hr.compensation_plan.deleted',
    entityType: 'hr_compensation_plan',
    entityId: planId,
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

// --- Daily & Hourly Leave Requests ---

export async function createLeaveRequestRecord(
  auth: AuthContext,
  input: {
    employeeId: string;
    leaveType: LeaveType;
    durationUnit?: LeaveDurationUnit;
    startDate: string;
    endDate?: string;
    startTime?: string;
    endTime?: string;
    hoursCount?: number;
    reason: string;
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'hr');
  const [emp] = await db
    .select()
    .from(employees)
    .where(and(eq(employees.workspaceId, auth.workspaceId), eq(employees.id, input.employeeId)))
    .limit(1);
  if (!emp) throw new Error('Employee not found in workspace.');

  const durationUnit: LeaveDurationUnit = input.durationUnit ?? 'daily';
  const start = new Date(input.startDate);
  const end =
    durationUnit === 'hourly'
      ? start
      : new Date(input.endDate || input.startDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    throw new Error('Invalid leave date range.');
  }

  const hoursCount =
    durationUnit === 'hourly'
      ? computeHourlyDuration(input.startTime, input.endTime, input.hoursCount)
      : null;

  const leaveId = uid('lvr');
  await db.insert(hrLeaveRequests).values({
    id: leaveId,
    workspaceId: auth.workspaceId,
    employeeId: emp.id,
    leaveType: input.leaveType,
    durationUnit,
    startDate: start,
    endDate: end,
    startTime: durationUnit === 'hourly' ? (input.startTime?.trim() || '09:00') : null,
    endTime: durationUnit === 'hourly' ? (input.endTime?.trim() || '12:00') : null,
    hoursCount,
    reason: input.reason.trim(),
    status: 'pending',
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'hr.leave.requested',
    entityType: 'hr_leave_request',
    entityId: leaveId,
    afterJson: {
      employeeId: emp.id,
      leaveType: input.leaveType,
      durationUnit,
      hoursCount,
    },
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function reviewLeaveRequestRecord(
  auth: AuthContext,
  leaveId: string,
  status: Extract<LeaveStatus, 'approved' | 'rejected'>,
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'hr');
  const [leave] = await db
    .select()
    .from(hrLeaveRequests)
    .where(and(eq(hrLeaveRequests.workspaceId, auth.workspaceId), eq(hrLeaveRequests.id, leaveId)))
    .limit(1);
  if (!leave) throw new Error('Leave request not found.');

  await db.transaction(async (tx) => {
    await tx
      .update(hrLeaveRequests)
      .set({
        status,
        reviewedByName: auth.fullName,
        reviewedAt: new Date(),
      })
      .where(
        and(eq(hrLeaveRequests.workspaceId, auth.workspaceId), eq(hrLeaveRequests.id, leaveId)),
      );

    if (status === 'approved' && leave.durationUnit !== 'hourly') {
      await tx
        .update(employees)
        .set({ status: 'on_leave' })
        .where(
          and(eq(employees.workspaceId, auth.workspaceId), eq(employees.id, leave.employeeId)),
        );
    }
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: `hr.leave.${status}`,
    entityType: 'hr_leave_request',
    entityId: leaveId,
    beforeJson: { status: leave.status },
    afterJson: { status },
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

// --- Salary Advances (درخواست مساعده حقوق) + Double-Entry Ledger Integration ---

export async function createSalaryAdvanceRecord(
  auth: AuthContext,
  input: {
    employeeId: string;
    amountUsd: number;
    reason: string;
    repaymentMonth?: string;
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'hr');
  const [emp] = await db
    .select()
    .from(employees)
    .where(
      and(
        eq(employees.workspaceId, auth.workspaceId),
        eq(employees.id, input.employeeId),
      ),
    )
    .limit(1);
  if (!emp) throw new Error('Employee not found in workspace.');

  const amountCents = toCents(input.amountUsd);
  if (amountCents <= 0) {
    throw new Error('Salary advance amount must be greater than zero.');
  }

  const [{ totalAdv }] = await db
    .select({ totalAdv: sql<number>`count(*)::int` })
    .from(hrSalaryAdvances)
    .where(eq(hrSalaryAdvances.workspaceId, auth.workspaceId));

  const advId = uid('adv');
  const advNumber = `ADV-${new Date().getFullYear()}-${String(101 + (Number(totalAdv) || 0)).padStart(4, '0')}`;

  await db.insert(hrSalaryAdvances).values({
    id: advId,
    workspaceId: auth.workspaceId,
    number: advNumber,
    employeeId: emp.id,
    amountCents,
    reason: input.reason.trim(),
    repaymentMonth: input.repaymentMonth?.trim() || null,
    status: 'pending',
  });

  await db.insert(activities).values({
    id: uid('act'),
    workspaceId: auth.workspaceId,
    entityType: 'workspace',
    entityId: advId,
    actorType: 'USER',
    actorNameFa: auth.fullName,
    actorNameEn: auth.fullName,
    eventName: 'hr.advance.requested',
    summaryFa: `درخواست مساعده ${advNumber} برای «${emp.nameFa}» ثبت شد.`,
    summaryEn: `Salary advance ${advNumber} requested for "${emp.nameEn}".`,
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'hr.advance.requested',
    entityType: 'hr_salary_advance',
    entityId: advId,
    afterJson: {
      number: advNumber,
      employeeId: emp.id,
      amountUsd: input.amountUsd,
    },
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function reviewSalaryAdvanceRecord(
  auth: AuthContext,
  advanceId: string,
  status: 'approved' | 'rejected',
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'hr');
  const [adv] = await db
    .select()
    .from(hrSalaryAdvances)
    .where(
      and(
        eq(hrSalaryAdvances.workspaceId, auth.workspaceId),
        eq(hrSalaryAdvances.id, advanceId),
      ),
    )
    .limit(1);
  if (!adv) throw new Error('Salary advance request not found.');
  if (adv.status === 'paid') {
    throw new Error('Paid salary advance cannot be modified.');
  }

  await db
    .update(hrSalaryAdvances)
    .set({
      status,
      reviewedByName: auth.fullName,
      reviewedAt: new Date(),
    })
    .where(
      and(
        eq(hrSalaryAdvances.workspaceId, auth.workspaceId),
        eq(hrSalaryAdvances.id, advanceId),
      ),
    );

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: `hr.advance.${status}`,
    entityType: 'hr_salary_advance',
    entityId: advanceId,
    beforeJson: { status: adv.status },
    afterJson: { status },
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function paySalaryAdvanceTransactional(
  auth: AuthContext,
  advanceId: string,
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'hr');
  const [adv] = await db
    .select()
    .from(hrSalaryAdvances)
    .where(
      and(
        eq(hrSalaryAdvances.workspaceId, auth.workspaceId),
        eq(hrSalaryAdvances.id, advanceId),
      ),
    )
    .limit(1);
  if (!adv) throw new Error('Salary advance request not found.');
  if (adv.status === 'paid') {
    throw new Error('This salary advance has already been disbursed.');
  }
  if (adv.status === 'rejected') {
    throw new Error('Rejected salary advance cannot be disbursed.');
  }

  const [emp] = await db
    .select()
    .from(employees)
    .where(
      and(
        eq(employees.workspaceId, auth.workspaceId),
        eq(employees.id, adv.employeeId),
      ),
    )
    .limit(1);

  const empNameFa = emp?.nameFa || 'کارمند';
  const empNameEn = emp?.nameEn || 'Employee';
  const entryId = uid('jrn');
  const now = new Date();

  await db.transaction(async (tx) => {
    const [finMod] = await tx
      .select({ enabled: workspaceModules.enabled })
      .from(workspaceModules)
      .where(
        and(
          eq(workspaceModules.workspaceId, auth.workspaceId),
          eq(workspaceModules.moduleId, 'finance'),
        ),
      )
      .limit(1);
    const financeEnabled = !finMod || finMod.enabled;

    if (financeEnabled) {
      await tx.insert(journalEntries).values({
        id: entryId,
        workspaceId: auth.workspaceId,
        reference: adv.number,
        descriptionFa: `پرداخت مساعده حقوق ${adv.number} — ${empNameFa}`,
        descriptionEn: `Disbursed salary advance ${adv.number} — ${empNameEn}`,
        createdAt: now,
      });

      await tx.insert(journalLines).values([
        {
          id: uid('jln'),
          workspaceId: auth.workspaceId,
          entryId,
          accountCode: '1150',
          accountNameFa: 'پیش‌پرداخت و مساعده کارکنان',
          accountNameEn: 'Employee Salary Advances',
          debitCents: adv.amountCents,
          creditCents: 0,
        },
        {
          id: uid('jln'),
          workspaceId: auth.workspaceId,
          entryId,
          accountCode: '1010',
          accountNameFa: 'نقد و بانک عملیاتی',
          accountNameEn: 'Operating Cash & Bank',
          debitCents: 0,
          creditCents: adv.amountCents,
        },
      ]);
    }

    await tx
      .update(hrSalaryAdvances)
      .set({
        status: 'paid',
        reviewedByName: adv.reviewedByName ?? auth.fullName,
        reviewedAt: adv.reviewedAt ?? now,
        paidAt: now,
        journalEntryId: financeEnabled ? entryId : null,
      })
      .where(
        and(
          eq(hrSalaryAdvances.workspaceId, auth.workspaceId),
          eq(hrSalaryAdvances.id, advanceId),
        ),
      );

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId: auth.workspaceId,
      entityType: 'expense',
      entityId: advanceId,
      actorType: 'USER',
      actorNameFa: auth.fullName,
      actorNameEn: auth.fullName,
      eventName: 'hr.advance.paid',
      summaryFa: `مساعده ${adv.number} (${empNameFa}) پرداخت و سند حسابداری دوطرفه در دفتر کل ثبت شد.`,
      summaryEn: `Salary advance ${adv.number} (${empNameEn}) disbursed and posted to Double-Entry General Ledger.`,
    });
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'hr.advance.paid',
    entityType: 'hr_salary_advance',
    entityId: advanceId,
    beforeJson: { status: adv.status },
    afterJson: { status: 'paid', journalEntryId: entryId },
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

// --- Payslip Issuance & Double-Entry Ledger Settlement ---

function computeEmployeeCompensationBreakdown(emp: {
  compensationType: string;
  commissionTierMode: string;
  baseSalaryCents: number;
  flatCommissionBps: number;
  commissionTiers: CommissionTier[];
  monthlySalesCents: number;
  salesOverrideUsd?: number;
}): {
  baseSalaryUsd: number;
  salesVolumeUsd: number;
  commissionUsd: number;
  tierBonusUsd: number;
} {
  const baseSalaryUsd =
    emp.compensationType === 'commission_only'
      ? 0
      : Number(((emp.baseSalaryCents || 0) / 100).toFixed(2));
  const salesVolumeUsd =
    emp.salesOverrideUsd !== undefined
      ? Math.max(0, Number(emp.salesOverrideUsd) || 0)
      : Number(((emp.monthlySalesCents || 0) / 100).toFixed(2));

  if (emp.compensationType === 'fixed' || salesVolumeUsd <= 0) {
    return { baseSalaryUsd, salesVolumeUsd, commissionUsd: 0, tierBonusUsd: 0 };
  }

  const tiers = sanitizeCommissionTiers(emp.commissionTiers);
  const flatPercent = (emp.flatCommissionBps || 0) / 100;

  if (emp.commissionTierMode === 'flat' || tiers.length === 0) {
    const commissionUsd = Number(((salesVolumeUsd * flatPercent) / 100).toFixed(2));
    return { baseSalaryUsd, salesVolumeUsd, commissionUsd, tierBonusUsd: 0 };
  }

  if (emp.commissionTierMode === 'non_marginal') {
    let matchedTier = tiers[0];
    for (const t of tiers) {
      if (salesVolumeUsd >= t.minSalesUsd) {
        matchedTier = t;
      }
    }
    const commissionUsd = Number(
      ((salesVolumeUsd * (matchedTier?.ratePercent ?? 0)) / 100).toFixed(2),
    );
    const tierBonusUsd = Number((matchedTier?.bonusUsd ?? 0).toFixed(2));
    return { baseSalaryUsd, salesVolumeUsd, commissionUsd, tierBonusUsd };
  }

  // Marginal progressive brackets
  let commissionUsd = 0;
  let tierBonusUsd = 0;
  for (const t of tiers) {
    if (salesVolumeUsd <= t.minSalesUsd) continue;
    const upper =
      t.maxSalesUsd !== null && t.maxSalesUsd !== undefined && t.maxSalesUsd > t.minSalesUsd
        ? Math.min(salesVolumeUsd, t.maxSalesUsd)
        : salesVolumeUsd;
    const slice = Math.max(0, upper - t.minSalesUsd);
    commissionUsd += (slice * t.ratePercent) / 100;
    if (salesVolumeUsd >= t.minSalesUsd && (t.bonusUsd ?? 0) > 0) {
      tierBonusUsd += t.bonusUsd ?? 0;
    }
  }
  return {
    baseSalaryUsd,
    salesVolumeUsd,
    commissionUsd: Number(commissionUsd.toFixed(2)),
    tierBonusUsd: Number(tierBonusUsd.toFixed(2)),
  };
}

export async function createPayslipRecord(
  auth: AuthContext,
  input: {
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
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'hr');
  const periodLabel = input.periodLabel?.trim();
  if (!periodLabel) {
    throw new Error('Payslip period label is required.');
  }

  const allEmployees = await db
    .select()
    .from(employees)
    .where(eq(employees.workspaceId, auth.workspaceId));

  const targetEmployees = input.batchAllActive
    ? allEmployees.filter((e) => e.status !== 'inactive')
    : allEmployees.filter((e) => e.id === input.employeeId);

  if (targetEmployees.length === 0) {
    throw new Error('No matching employee found for payslip issuance.');
  }

  const existingPayslips = await db
    .select()
    .from(hrPayslips)
    .where(eq(hrPayslips.workspaceId, auth.workspaceId));

  const existingAdvances = await db
    .select()
    .from(hrSalaryAdvances)
    .where(eq(hrSalaryAdvances.workspaceId, auth.workspaceId));

  let seqOffset = existingPayslips.length;
  const createdIds: string[] = [];

  await db.transaction(async (tx) => {
    for (const emp of targetEmployees) {
      if (
        input.batchAllActive &&
        existingPayslips.some(
          (ps) =>
            ps.employeeId === emp.id &&
            ps.periodLabel.trim().toLowerCase() === periodLabel.toLowerCase(),
        )
      ) {
        continue;
      }

      const autoCalc = computeEmployeeCompensationBreakdown({
        compensationType: emp.compensationType,
        commissionTierMode: emp.commissionTierMode,
        baseSalaryCents: emp.baseSalaryCents,
        flatCommissionBps: emp.flatCommissionBps,
        commissionTiers: Array.isArray(emp.commissionTiers) ? emp.commissionTiers : [],
        monthlySalesCents: emp.monthlySalesCents,
        salesOverrideUsd: !input.batchAllActive ? input.salesVolumeUsd : undefined,
      });

      const baseSalaryUsd =
        !input.batchAllActive && input.baseSalaryUsd !== undefined
          ? Math.max(0, Number(input.baseSalaryUsd) || 0)
          : autoCalc.baseSalaryUsd;
      const salesVolumeUsd = autoCalc.salesVolumeUsd;
      const commissionUsd =
        !input.batchAllActive && input.commissionUsd !== undefined
          ? Math.max(0, Number(input.commissionUsd) || 0)
          : autoCalc.commissionUsd;
      const bonusUsd =
        !input.batchAllActive && input.bonusUsd !== undefined
          ? Math.max(0, Number(input.bonusUsd) || 0)
          : autoCalc.tierBonusUsd;

      const defaultAdvanceUsd = existingAdvances
        .filter(
          (a) =>
            a.employeeId === emp.id &&
            (a.status === 'approved' || a.status === 'paid') &&
            (!a.repaymentMonth || periodLabel.includes(a.repaymentMonth)),
        )
        .reduce((sum, a) => sum + (a.amountCents || 0) / 100, 0);

      const advanceDeductionUsd =
        !input.batchAllActive && input.advanceDeductionUsd !== undefined
          ? Math.max(0, Number(input.advanceDeductionUsd) || 0)
          : Number(defaultAdvanceUsd.toFixed(2));

      const otherDeductionUsd =
        !input.batchAllActive && input.otherDeductionUsd !== undefined
          ? Math.max(0, Number(input.otherDeductionUsd) || 0)
          : 0;

      const grossUsd = baseSalaryUsd + commissionUsd + bonusUsd;
      const netPayableUsd = Math.max(
        0,
        Number((grossUsd - advanceDeductionUsd - otherDeductionUsd).toFixed(2)),
      );

      seqOffset += 1;
      const payslipId = uid('pay_hr');
      const payslipNumber = `PAY-${new Date().getFullYear()}-${String(100 + seqOffset).padStart(4, '0')}`;

      await tx.insert(hrPayslips).values({
        id: payslipId,
        workspaceId: auth.workspaceId,
        number: payslipNumber,
        employeeId: emp.id,
        periodLabel,
        baseSalaryCents: toCents(baseSalaryUsd),
        salesVolumeCents: toCents(salesVolumeUsd),
        commissionCents: toCents(commissionUsd),
        bonusCents: toCents(bonusUsd),
        advanceDeductionCents: toCents(advanceDeductionUsd),
        otherDeductionCents: toCents(otherDeductionUsd),
        netPayableCents: toCents(netPayableUsd),
        status: 'issued',
        notes: input.notes?.trim() || null,
        issuedByName: auth.fullName,
        issuedAt: new Date(),
      });

      createdIds.push(payslipId);
    }
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: input.batchAllActive ? 'hr.payslip.batch_issued' : 'hr.payslip.issued',
    entityType: 'hr_payslip',
    entityId: createdIds[0] || auth.workspaceId,
    afterJson: {
      periodLabel,
      count: createdIds.length,
    },
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function payPayslipTransactional(
  auth: AuthContext,
  payslipId: string,
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'hr');
  const [ps] = await db
    .select()
    .from(hrPayslips)
    .where(
      and(
        eq(hrPayslips.workspaceId, auth.workspaceId),
        eq(hrPayslips.id, payslipId),
      ),
    )
    .limit(1);
  if (!ps) throw new Error('Payslip not found.');
  if (ps.status === 'paid') {
    throw new Error('This payslip has already been settled.');
  }

  const [emp] = await db
    .select()
    .from(employees)
    .where(
      and(
        eq(employees.workspaceId, auth.workspaceId),
        eq(employees.id, ps.employeeId),
      ),
    )
    .limit(1);

  const empNameFa = emp?.nameFa || 'پرسنل';
  const empNameEn = emp?.nameEn || 'Employee';
  const grossCents =
    (ps.baseSalaryCents || 0) + (ps.commissionCents || 0) + (ps.bonusCents || 0);
  const effectiveAdvCents = Math.min(grossCents, Math.max(0, ps.advanceDeductionCents || 0));
  const effectiveOtherCents = Math.min(
    Math.max(0, grossCents - effectiveAdvCents),
    Math.max(0, ps.otherDeductionCents || 0),
  );
  const netCashCents = Math.max(0, grossCents - effectiveAdvCents - effectiveOtherCents);

  const entryId = uid('jrn');
  const now = new Date();

  await db.transaction(async (tx) => {
    const [finMod] = await tx
      .select({ enabled: workspaceModules.enabled })
      .from(workspaceModules)
      .where(
        and(
          eq(workspaceModules.workspaceId, auth.workspaceId),
          eq(workspaceModules.moduleId, 'finance'),
        ),
      )
      .limit(1);
    const financeEnabled = !finMod || finMod.enabled;

    if (grossCents > 0 && financeEnabled) {
      await tx.insert(journalEntries).values({
        id: entryId,
        workspaceId: auth.workspaceId,
        reference: ps.number,
        descriptionFa: `تسویه فیش حقوقی ${ps.number} (${ps.periodLabel}) — ${empNameFa}`,
        descriptionEn: `Payroll settlement ${ps.number} (${ps.periodLabel}) — ${empNameEn}`,
        createdAt: now,
      });

      const linesToInsert: Array<{
        id: string;
        workspaceId: string;
        entryId: string;
        accountCode: string;
        accountNameFa: string;
        accountNameEn: string;
        debitCents: number;
        creditCents: number;
      }> = [
        {
          id: uid('jln'),
          workspaceId: auth.workspaceId,
          entryId,
          accountCode: '5200',
          accountNameFa: 'هزینه تیم و پیمانکاران اجرایی',
          accountNameEn: 'Team & Contractor Costs',
          debitCents: grossCents,
          creditCents: 0,
        },
      ];

      if (effectiveAdvCents > 0) {
        linesToInsert.push({
          id: uid('jln'),
          workspaceId: auth.workspaceId,
          entryId,
          accountCode: '1150',
          accountNameFa: 'پیش‌پرداخت و مساعده کارکنان',
          accountNameEn: 'Employee Salary Advances',
          debitCents: 0,
          creditCents: effectiveAdvCents,
        });
      }

      if (effectiveOtherCents > 0) {
        linesToInsert.push({
          id: uid('jln'),
          workspaceId: auth.workspaceId,
          entryId,
          accountCode: '2010',
          accountNameFa: 'حساب‌های پرداختنی تجاری',
          accountNameEn: 'Accounts Payable',
          debitCents: 0,
          creditCents: effectiveOtherCents,
        });
      }

      if (netCashCents > 0) {
        linesToInsert.push({
          id: uid('jln'),
          workspaceId: auth.workspaceId,
          entryId,
          accountCode: '1010',
          accountNameFa: 'نقد و بانک عملیاتی',
          accountNameEn: 'Operating Cash & Bank',
          debitCents: 0,
          creditCents: netCashCents,
        });
      }

      await tx.insert(journalLines).values(linesToInsert);
    }

    await tx
      .update(hrPayslips)
      .set({
        status: 'paid',
        paidAt: now,
        journalEntryId: grossCents > 0 && financeEnabled ? entryId : null,
      })
      .where(
        and(
          eq(hrPayslips.workspaceId, auth.workspaceId),
          eq(hrPayslips.id, payslipId),
        ),
      );

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId: auth.workspaceId,
      entityType: 'expense',
      entityId: payslipId,
      actorType: 'USER',
      actorNameFa: auth.fullName,
      actorNameEn: auth.fullName,
      eventName: 'hr.payslip.paid',
      summaryFa: `فیش حقوقی ${ps.number} (${empNameFa}) پرداخت و سند حسابداری دوطرفه در دفتر کل ثبت شد.`,
      summaryEn: `Payslip ${ps.number} (${empNameEn}) paid and posted to Double-Entry General Ledger.`,
    });
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'hr.payslip.paid',
    entityType: 'hr_payslip',
    entityId: payslipId,
    beforeJson: { status: ps.status },
    afterJson: { status: 'paid', journalEntryId: grossCents > 0 ? entryId : null },
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function deletePayslipRecord(
  auth: AuthContext,
  payslipId: string,
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'hr');
  const [ps] = await db
    .select()
    .from(hrPayslips)
    .where(
      and(
        eq(hrPayslips.workspaceId, auth.workspaceId),
        eq(hrPayslips.id, payslipId),
      ),
    )
    .limit(1);
  if (!ps) throw new Error('Payslip not found.');
  if (ps.status === 'paid') {
    throw new Error('Paid payslip with ledger journal entry cannot be deleted.');
  }

  await db
    .delete(hrPayslips)
    .where(
      and(
        eq(hrPayslips.workspaceId, auth.workspaceId),
        eq(hrPayslips.id, payslipId),
      ),
    );

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'hr.payslip.deleted',
    entityType: 'hr_payslip',
    entityId: payslipId,
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

// ============================================================
// Marketing — Campaigns & Public Lead Capture Forms
// ============================================================

export async function createCampaignRecord(
  auth: AuthContext,
  input: {
    nameFa: string;
    nameEn: string;
    channelFa: string;
    channelEn: string;
    audienceFa: string;
    audienceEn: string;
    sentCount?: number;
    conversionRate?: number;
    status?: 'active' | 'scheduled' | 'completed';
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'marketing');
  const campId = uid('cmp');

  await db.insert(campaigns).values({
    id: campId,
    workspaceId: auth.workspaceId,
    nameFa: input.nameFa.trim(),
    nameEn: input.nameEn.trim(),
    channelFa: input.channelFa.trim(),
    channelEn: input.channelEn.trim(),
    audienceFa: input.audienceFa.trim(),
    audienceEn: input.audienceEn.trim(),
    sentCount: Math.max(0, Math.floor(input.sentCount ?? 0)),
    conversionRateBps: Math.max(0, Math.round((input.conversionRate ?? 0) * 100)),
    status: input.status ?? 'active',
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'marketing.campaign.created',
    entityType: 'campaign',
    entityId: campId,
    afterJson: { nameEn: input.nameEn, status: input.status ?? 'active' },
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function updateCampaignRecord(
  auth: AuthContext,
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
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'marketing');
  const [existing] = await db
    .select()
    .from(campaigns)
    .where(and(eq(campaigns.workspaceId, auth.workspaceId), eq(campaigns.id, campaignId)))
    .limit(1);
  if (!existing) throw new Error('Campaign not found.');

  await db
    .update(campaigns)
    .set({
      nameFa: patch.nameFa?.trim() || existing.nameFa,
      nameEn: patch.nameEn?.trim() || existing.nameEn,
      channelFa: patch.channelFa?.trim() || existing.channelFa,
      channelEn: patch.channelEn?.trim() || existing.channelEn,
      audienceFa: patch.audienceFa?.trim() || existing.audienceFa,
      audienceEn: patch.audienceEn?.trim() || existing.audienceEn,
      status: patch.status ?? existing.status,
      sentCount:
        typeof patch.sentCount === 'number'
          ? Math.max(0, Math.floor(patch.sentCount))
          : existing.sentCount,
      conversionRateBps:
        typeof patch.conversionRate === 'number'
          ? Math.max(0, Math.round(patch.conversionRate * 100))
          : existing.conversionRateBps,
    })
    .where(and(eq(campaigns.workspaceId, auth.workspaceId), eq(campaigns.id, campaignId)));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'marketing.campaign.updated',
    entityType: 'campaign',
    entityId: campaignId,
    afterJson: patch,
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function deleteCampaignRecord(
  auth: AuthContext,
  campaignId: string,
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'marketing');
  const [existing] = await db
    .select()
    .from(campaigns)
    .where(and(eq(campaigns.workspaceId, auth.workspaceId), eq(campaigns.id, campaignId)))
    .limit(1);
  if (!existing) throw new Error('Campaign not found.');

  await db
    .delete(campaigns)
    .where(and(eq(campaigns.workspaceId, auth.workspaceId), eq(campaigns.id, campaignId)));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'marketing.campaign.deleted',
    entityType: 'campaign',
    entityId: campaignId,
    beforeJson: { nameEn: existing.nameEn },
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function createLeadFormRecord(
  auth: AuthContext,
  input: {
    titleFa: string;
    titleEn: string;
    description?: string;
    defaultSource?: PartySource;
    campaignId?: string;
    slug?: string;
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'marketing');
  const rawSlug =
    input.slug?.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') ||
    input.titleEn
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') ||
    'lead-form';
  const finalSlug = `${rawSlug.slice(0, 36)}-${crypto.randomBytes(2).toString('hex')}`;
  const formId = uid('lfm');

  await db.insert(marketingLeadForms).values({
    id: formId,
    workspaceId: auth.workspaceId,
    slug: finalSlug,
    titleFa: input.titleFa.trim(),
    titleEn: input.titleEn.trim(),
    description: input.description?.trim() || null,
    defaultSource: input.defaultSource ?? 'inbound',
    campaignId: input.campaignId || null,
    active: true,
    submissionsCount: 0,
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'marketing.lead_form.created',
    entityType: 'marketing_lead_form',
    entityId: formId,
    afterJson: { slug: finalSlug, titleEn: input.titleEn },
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function toggleLeadFormRecord(
  auth: AuthContext,
  formId: string,
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'marketing');
  const [existing] = await db
    .select()
    .from(marketingLeadForms)
    .where(and(eq(marketingLeadForms.workspaceId, auth.workspaceId), eq(marketingLeadForms.id, formId)))
    .limit(1);
  if (!existing) throw new Error('Lead capture form not found.');

  await db
    .update(marketingLeadForms)
    .set({ active: !existing.active })
    .where(and(eq(marketingLeadForms.workspaceId, auth.workspaceId), eq(marketingLeadForms.id, formId)));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'marketing.lead_form.toggled',
    entityType: 'marketing_lead_form',
    entityId: formId,
    afterJson: { active: !existing.active },
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function updateLeadFormRecord(
  auth: AuthContext,
  formId: string,
  patch: {
    titleFa?: string;
    titleEn?: string;
    description?: string | null;
    defaultSource?: PartySource;
    campaignId?: string | null;
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'marketing');
  const [existing] = await db
    .select()
    .from(marketingLeadForms)
    .where(
      and(
        eq(marketingLeadForms.workspaceId, auth.workspaceId),
        eq(marketingLeadForms.id, formId),
      ),
    )
    .limit(1);
  if (!existing) throw new Error('Lead capture form not found.');

  await db
    .update(marketingLeadForms)
    .set({
      titleFa: patch.titleFa?.trim() || existing.titleFa,
      titleEn: patch.titleEn?.trim() || existing.titleEn,
      description:
        patch.description !== undefined
          ? patch.description?.trim() || null
          : existing.description,
      defaultSource: patch.defaultSource ?? existing.defaultSource,
      campaignId:
        patch.campaignId !== undefined
          ? patch.campaignId || null
          : existing.campaignId,
    })
    .where(
      and(
        eq(marketingLeadForms.workspaceId, auth.workspaceId),
        eq(marketingLeadForms.id, formId),
      ),
    );

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'marketing.lead_form.updated',
    entityType: 'marketing_lead_form',
    entityId: formId,
    afterJson: patch as Record<string, unknown>,
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function deleteLeadFormRecord(
  auth: AuthContext,
  formId: string,
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'marketing');
  await db
    .delete(marketingLeadForms)
    .where(and(eq(marketingLeadForms.workspaceId, auth.workspaceId), eq(marketingLeadForms.id, formId)));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'marketing.lead_form.deleted',
    entityType: 'marketing_lead_form',
    entityId: formId,
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function getPublicLeadFormBySlug(slug: string) {
  const [form] = await db
    .select({
      slug: marketingLeadForms.slug,
      titleFa: marketingLeadForms.titleFa,
      titleEn: marketingLeadForms.titleEn,
      description: marketingLeadForms.description,
      active: marketingLeadForms.active,
      workspaceId: marketingLeadForms.workspaceId,
    })
    .from(marketingLeadForms)
    .where(eq(marketingLeadForms.slug, slug.trim().toLowerCase()))
    .limit(1);

  if (!form || !form.active) {
    throw new Error('Lead capture form not found or inactive.');
  }
  const modActive = await isModuleActive(form.workspaceId, 'marketing');
  if (!modActive) {
    throw new Error('Lead capture form not found or inactive.');
  }

  return {
    slug: form.slug,
    title: { fa: form.titleFa, en: form.titleEn },
    description: form.description ?? undefined,
  };
}

export async function submitPublicLeadForm(
  slug: string,
  input: {
    name: string;
    company?: string;
    email: string;
    phone?: string;
    city?: string;
    notes?: string;
  },
) {
  const [form] = await db
    .select()
    .from(marketingLeadForms)
    .where(eq(marketingLeadForms.slug, slug.trim().toLowerCase()))
    .limit(1);

  if (!form || !form.active) {
    throw new Error('Lead capture form not found or inactive.');
  }
  const modActive = await isModuleActive(form.workspaceId, 'marketing');
  if (!modActive) {
    throw new Error('Lead capture form not found or inactive.');
  }

  const partyId = uid('pty');
  const displayName = input.company?.trim() || input.name.trim();
  const contactName = input.name.trim();

  await db.transaction(async (tx) => {
    const [wsRow] = await tx
      .select({ countryCode: workspaces.countryCode })
      .from(workspaces)
      .where(eq(workspaces.id, form.workspaceId))
      .limit(1);
    const cp = getCountryProfile(wsRow?.countryCode);

    const [{ totalParties }] = await tx
      .select({ totalParties: sql<number>`count(*)::int` })
      .from(parties)
      .where(eq(parties.workspaceId, form.workspaceId));

    await tx.insert(parties).values({
      id: partyId,
      workspaceId: form.workspaceId,
      code: `PTY-${101 + Number(totalParties)}`,
      nameFa: displayName,
      nameEn: displayName,
      contactFa: contactName,
      contactEn: contactName,
      email: input.email.trim().toLowerCase(),
      phone: input.phone?.trim() || '—',
      cityFa: input.city?.trim() || cp.defaultCityFa,
      cityEn: input.city?.trim() || cp.defaultCityEn,
      roles: ['lead'],
      source: form.defaultSource || 'inbound',
      leadScore: 70,
      lifetimeValueCents: 0,
    });

    await tx
      .update(marketingLeadForms)
      .set({ submissionsCount: form.submissionsCount + 1 })
      .where(eq(marketingLeadForms.id, form.id));

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId: form.workspaceId,
      entityType: 'party',
      entityId: partyId,
      actorType: 'AUTOMATION',
      actorNameFa: 'فرم جذب سرنخ',
      actorNameEn: 'Lead Capture Form',
      eventName: 'lead.captured',
      summaryFa: `سرنخ جدید «${displayName}» از فرم «${form.titleFa}» در CRM ثبت شد.`,
      summaryEn: `New inbound lead "${displayName}" captured via form "${form.titleEn}".`,
    });
  });

  void notifyWorkspaceMembers({
    workspaceId: form.workspaceId,
    actorName: contactName,
    category: 'crm',
    titleFa: 'سرنخ جدید از فرم عمومی ثبت شد',
    titleEn: 'New lead captured from public form',
    bodyFa: `${displayName} (${input.email}) از طریق فرم «${form.titleFa}» ثبت شد.`,
    bodyEn: `${displayName} (${input.email}) submitted "${form.titleEn}".`,
    linkSection: 'crm',
    linkEntityId: partyId,
  }).catch(() => undefined);

  void dispatchWorkspaceWorkflowEvent(form.workspaceId, 'lead.captured', {
    leadName: displayName,
    email: input.email,
    formTitle: form.titleEn,
  }).catch(() => undefined);

  return { ok: true, leadId: partyId };
}

// ============================================================
// Automation — Custom Rules, SSRF-Safe Webhooks & Execution Logs
// ============================================================

export async function createCustomAutomationRecord(
  auth: AuthContext,
  input: {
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
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'automation');

  if (input.actionType === 'webhook') {
    const rawUrl = typeof input.actionConfig.url === 'string' ? input.actionConfig.url : '';
    await assertSafeWebhookUrl(rawUrl);
  }

  const ruleId = uid('aut');
  const ruleKey = `custom_${crypto.randomBytes(4).toString('hex')}`;
  const defaultActionLabel =
    input.actionType === 'webhook'
      ? {
          fa: `ارسال وب‌هوک به ${String(input.actionConfig.url ?? '')}`,
          en: `Send webhook to ${String(input.actionConfig.url ?? '')}`,
        }
      : input.actionType === 'ai_agent'
        ? {
            fa: `تحلیل و اقدام هوشمند AI: ${String(input.actionConfig.prompt ?? input.nameFa).slice(0, 70)}`,
            en: `AI Agent step: ${String(input.actionConfig.prompt ?? input.nameEn).slice(0, 70)}`,
          }
        : input.actionType === 'create_task'
          ? {
              fa: `ایجاد وظیفه: ${String(input.actionConfig.taskTitle ?? input.actionConfig.title ?? input.nameFa)}`,
              en: `Create task: ${String(input.actionConfig.taskTitle ?? input.actionConfig.title ?? input.nameEn)}`,
            }
          : {
              fa: `ارسال اعلان داخلی: ${String(input.actionConfig.body ?? input.actionConfig.message ?? input.nameFa)}`,
              en: `Send notification: ${String(input.actionConfig.body ?? input.actionConfig.message ?? input.nameEn)}`,
            };

  await db.insert(automations).values({
    id: ruleId,
    workspaceId: auth.workspaceId,
    ruleKey,
    nameFa: input.nameFa.trim(),
    nameEn: input.nameEn.trim(),
    triggerEvent: input.triggerEvent,
    conditionFa: input.conditionLabelFa?.trim() || 'همیشه هنگام رخداد رویداد',
    conditionEn: input.conditionLabelEn?.trim() || 'Always when triggered',
    actionFa: input.actionLabelFa?.trim() || defaultActionLabel.fa,
    actionEn: input.actionLabelEn?.trim() || defaultActionLabel.en,
    targetModule: input.targetModule,
    enabled: true,
    runsCount: 0,
    isCustom: true,
    actionType: input.actionType,
    actionConfig: input.actionConfig,
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'automation.rule.created',
    entityType: 'automation',
    entityId: ruleId,
    afterJson: {
      triggerEvent: input.triggerEvent,
      actionType: input.actionType,
      nameEn: input.nameEn,
    },
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function updateCustomAutomationRecord(
  auth: AuthContext,
  ruleId: string,
  input: {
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
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'automation');
  const [existing] = await db
    .select()
    .from(automations)
    .where(and(eq(automations.workspaceId, auth.workspaceId), eq(automations.id, ruleId)))
    .limit(1);
  if (!existing) throw new Error('Automation rule not found.');
  if (!existing.isCustom) {
    throw new Error('Core system automation rules cannot be edited (you may toggle them).');
  }

  const nextActionType = (input.actionType ?? existing.actionType) as Exclude<
    AutomationActionType,
    'builtin'
  >;
  const nextConfig = input.actionConfig ?? existing.actionConfig ?? {};
  if (nextActionType === 'webhook') {
    const rawUrl = typeof nextConfig.url === 'string' ? nextConfig.url : '';
    await assertSafeWebhookUrl(rawUrl);
  }

  const nextNameFa = input.nameFa?.trim() || existing.nameFa;
  const nextNameEn = input.nameEn?.trim() || existing.nameEn;

  const defaultActionLabel =
    nextActionType === 'webhook'
      ? {
          fa: `ارسال وب‌هوک به ${String(nextConfig.url ?? '')}`,
          en: `Send webhook to ${String(nextConfig.url ?? '')}`,
        }
      : nextActionType === 'ai_agent'
        ? {
            fa: `تحلیل و اقدام هوشمند AI: ${String(nextConfig.prompt ?? nextNameFa).slice(0, 70)}`,
            en: `AI Agent step: ${String(nextConfig.prompt ?? nextNameEn).slice(0, 70)}`,
          }
        : nextActionType === 'create_task'
          ? {
              fa: `ایجاد وظیفه: ${String(nextConfig.taskTitle ?? nextConfig.title ?? nextNameFa)}`,
              en: `Create task: ${String(nextConfig.taskTitle ?? nextConfig.title ?? nextNameEn)}`,
            }
          : {
              fa: `ارسال اعلان داخلی: ${String(nextConfig.body ?? nextConfig.message ?? nextNameFa)}`,
              en: `Send notification: ${String(nextConfig.body ?? nextConfig.message ?? nextNameEn)}`,
            };

  await db
    .update(automations)
    .set({
      nameFa: nextNameFa,
      nameEn: nextNameEn,
      triggerEvent: input.triggerEvent ?? existing.triggerEvent,
      actionType: nextActionType,
      targetModule: input.targetModule ?? existing.targetModule,
      conditionFa:
        input.conditionLabelFa !== undefined
          ? input.conditionLabelFa.trim() || 'همیشه هنگام رخداد رویداد'
          : existing.conditionFa,
      conditionEn:
        input.conditionLabelEn !== undefined
          ? input.conditionLabelEn.trim() || 'Always when triggered'
          : existing.conditionEn,
      actionFa:
        input.actionLabelFa !== undefined
          ? input.actionLabelFa.trim() || defaultActionLabel.fa
          : defaultActionLabel.fa,
      actionEn:
        input.actionLabelEn !== undefined
          ? input.actionLabelEn.trim() || defaultActionLabel.en
          : defaultActionLabel.en,
      actionConfig: nextConfig,
    })
    .where(and(eq(automations.workspaceId, auth.workspaceId), eq(automations.id, ruleId)));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'automation.rule.updated',
    entityType: 'automation',
    entityId: ruleId,
    afterJson: {
      triggerEvent: input.triggerEvent ?? existing.triggerEvent,
      actionType: nextActionType,
      nameEn: nextNameEn,
    },
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function deleteAutomationRecord(
  auth: AuthContext,
  ruleId: string,
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'automation');
  const [existing] = await db
    .select()
    .from(automations)
    .where(and(eq(automations.workspaceId, auth.workspaceId), eq(automations.id, ruleId)))
    .limit(1);
  if (!existing) throw new Error('Automation rule not found.');
  if (!existing.isCustom) {
    throw new Error('Core system automation rules cannot be deleted (you may disable them).');
  }

  await db
    .delete(automations)
    .where(and(eq(automations.workspaceId, auth.workspaceId), eq(automations.id, ruleId)));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'automation.rule.deleted',
    entityType: 'automation',
    entityId: ruleId,
    beforeJson: { nameEn: existing.nameEn },
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

function evaluateAutomationCondition(
  config: Record<string, unknown> | null | undefined,
  payload: Record<string, unknown>,
): { matched: boolean; reasonFa?: string; reasonEn?: string } {
  if (payload.testRun === true) {
    return { matched: true };
  }
  const cond =
    config && typeof config.condition === 'object' && config.condition !== null
      ? (config.condition as Record<string, unknown>)
      : null;
  if (!cond || !cond.kind || cond.kind === 'always') {
    return { matched: true };
  }
  if (cond.kind === 'min_amount_usd') {
    const threshold = Number(cond.value ?? 0);
    if (!Number.isFinite(threshold) || threshold <= 0) {
      return { matched: true };
    }
    const candidates = [
      payload.totalUsd,
      payload.amountUsd,
      payload.valueUsd,
      payload.amount,
      payload.total,
    ]
      .map((v) => Number(v))
      .filter((n) => Number.isFinite(n));
    const observed = candidates[0] ?? 0;
    if (observed < threshold) {
      return {
        matched: false,
        reasonFa: `شرط حداقل مبلغ ($${threshold}) برقرار نبود (مقدار رویداد: $${observed}).`,
        reasonEn: `Minimum amount condition ($${threshold}) not met (observed: $${observed}).`,
      };
    }
    return { matched: true };
  }
  if (cond.kind === 'text_contains') {
    const keyword = typeof cond.value === 'string' ? cond.value.trim().toLowerCase() : '';
    if (!keyword) return { matched: true };
    const haystack = JSON.stringify(payload).toLowerCase();
    if (!haystack.includes(keyword)) {
      return {
        matched: false,
        reasonFa: `شرط شامل بودن عبارت «${keyword}» در داده‌های رویداد برقرار نبود.`,
        reasonEn: `Condition requiring keyword "${keyword}" was not matched in event payload.`,
      };
    }
    return { matched: true };
  }
  return { matched: true };
}

async function executeSingleRule(
  workspaceId: string,
  rule: typeof automations.$inferSelect,
  payload: Record<string, unknown>,
  actorName: string,
): Promise<void> {
  const started = Date.now();
  const actionType = (rule.actionType || 'builtin') as AutomationActionType;
  const cfg = (rule.actionConfig ?? {}) as Record<string, unknown>;
  let status: 'success' | 'failed' | 'skipped' = 'success';
  let errorMessage: string | null = null;
  let summaryFa = `قانون «${rule.nameFa}» با موفقیت اجرا شد.`;
  let summaryEn = `Rule "${rule.nameEn}" executed cleanly.`;

  try {
    const condResult = evaluateAutomationCondition(cfg, payload);
    if (!condResult.matched) {
      status = 'skipped';
      summaryFa = condResult.reasonFa ?? `شرط قانون «${rule.nameFa}» برقرار نبود.`;
      summaryEn = condResult.reasonEn ?? `Condition for "${rule.nameEn}" was not met.`;
    } else if (actionType === 'create_notification') {
      const title =
        (typeof cfg.title === 'string' && cfg.title.trim()) || rule.nameEn;
      const msg =
        (typeof cfg.body === 'string' && cfg.body.trim()) ||
        (typeof cfg.message === 'string' && cfg.message.trim()) ||
        rule.actionEn;
      await notifyWorkspaceMembers({
        workspaceId,
        actorName,
        category: 'system',
        titleFa: title,
        titleEn: title,
        bodyFa: msg,
        bodyEn: msg,
        linkSection: 'automation',
      });
      summaryFa = `اعلان خودکار «${title}» برای اعضای فضای کاری ارسال شد.`;
      summaryEn = `Dispatched workspace notification "${title}".`;
    } else if (actionType === 'create_task') {
      const title =
        (typeof cfg.taskTitle === 'string' && cfg.taskTitle.trim()) ||
        (typeof cfg.title === 'string' && cfg.title.trim()) ||
        rule.nameEn;
      const taskTarget = cfg.taskTarget === 'project' ? 'project' : 'workspace';
      const dueInDays = Math.max(
        0,
        Math.min(365, Math.round(Number(cfg.dueInDays ?? 2) || 2)),
      );
      const dueDate = new Date(Date.now() + dueInDays * 86400_000);
      const priority =
        cfg.priority === 'low' ||
        cfg.priority === 'medium' ||
        cfg.priority === 'high' ||
        cfg.priority === 'urgent'
          ? cfg.priority
          : 'medium';

      if (taskTarget === 'project') {
        const requestedProjectId =
          typeof cfg.projectId === 'string' && cfg.projectId.trim()
            ? cfg.projectId.trim()
            : null;
        const [targetProject] = requestedProjectId
          ? await db
              .select()
              .from(projects)
              .where(
                and(
                  eq(projects.workspaceId, workspaceId),
                  eq(projects.id, requestedProjectId),
                ),
              )
              .limit(1)
          : await db
              .select()
              .from(projects)
              .where(eq(projects.workspaceId, workspaceId))
              .orderBy(desc(projects.createdAt))
              .limit(1);

        if (!targetProject) {
          status = 'skipped';
          summaryFa = `پروژه‌ای برای ایجاد تسک خودکار «${rule.nameFa}» یافت نشد.`;
          summaryEn = `No project available to attach task for "${rule.nameEn}".`;
        } else {
          const taskType =
            cfg.taskType === 'call' ||
            cfg.taskType === 'meeting' ||
            cfg.taskType === 'followup' ||
            cfg.taskType === 'email'
              ? cfg.taskType
              : 'todo';
          const assigneeUserId =
            typeof cfg.assigneeUserId === 'string' && cfg.assigneeUserId.trim()
              ? cfg.assigneeUserId.trim()
              : null;
          const assigneeName =
            (typeof cfg.assigneeName === 'string' && cfg.assigneeName.trim()) ||
            actorName;
          await db.insert(workspaceTasks).values({
            id: uid('wtsk'),
            workspaceId,
            title,
            description: `Auto-created by rule "${rule.nameEn}" (${rule.triggerEvent})`,
            taskType,
            status: 'todo',
            priority,
            entityType: 'project',
            entityId: targetProject.id,
            assigneeUserId,
            assigneeName,
            estimatedMinutes: 60,
            dueAt: dueDate,
          });
          summaryFa = `تسک «${title}» در پروژه ${targetProject.code} ساخته شد.`;
          summaryEn = `Created task "${title}" in project ${targetProject.code}.`;
        }
      } else {
        const taskType =
          cfg.taskType === 'call' ||
          cfg.taskType === 'meeting' ||
          cfg.taskType === 'followup' ||
          cfg.taskType === 'email'
            ? cfg.taskType
            : 'followup';
        const assigneeUserId =
          typeof cfg.assigneeUserId === 'string' && cfg.assigneeUserId.trim()
            ? cfg.assigneeUserId.trim()
            : null;
        await db.insert(workspaceTasks).values({
          id: uid('wtsk'),
          workspaceId,
          title,
          description: `Auto-created by rule "${rule.nameEn}" (${rule.triggerEvent})`,
          taskType,
          status: 'todo',
          priority,
          entityType: 'general',
          assigneeUserId,
          estimatedMinutes: 60,
          dueAt: dueDate,
        });
        summaryFa = `وظیفه «${title}» با سررسید +${dueInDays} روز ثبت شد.`;
        summaryEn = `Created task "${title}" due in +${dueInDays} days.`;
      }
    } else if (actionType === 'webhook') {
      const rawUrl = typeof cfg.url === 'string' ? cfg.url : '';
      const safeUrl = await assertSafeWebhookUrl(rawUrl);
      const response = await fetch(safeUrl.toString(), {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Brandyar-Workflow-Runner/1.0',
          'X-Brandyar-Event': rule.triggerEvent,
        },
        body: JSON.stringify({
          event: rule.triggerEvent,
          workspaceId,
          ruleId: rule.id,
          timestamp: new Date().toISOString(),
          payload,
        }),
      });
      if (!response.ok) {
        throw new Error(`Webhook responded with HTTP ${response.status}`);
      }
      summaryFa = `وب‌هوک ${safeUrl.hostname} با کد ${response.status} اجرا شد.`;
      summaryEn = `Webhook to ${safeUrl.hostname} succeeded (HTTP ${response.status}).`;
    } else if (actionType === 'ai_agent') {
      const prompt = typeof cfg.prompt === 'string' ? cfg.prompt : '';
      const outputMode =
        cfg.outputMode === 'create_task' || cfg.outputMode === 'both'
          ? cfg.outputMode
          : 'notify';
      const aiResult = await runAutomationAiAction({
        workspaceId,
        ruleNameFa: rule.nameFa,
        ruleNameEn: rule.nameEn,
        triggerEvent: rule.triggerEvent,
        prompt,
        payload,
      });

      if (outputMode === 'notify' || outputMode === 'both') {
        await notifyWorkspaceMembers({
          workspaceId,
          actorName: 'Brandyar AI',
          category: 'system',
          titleFa: aiResult.titleFa,
          titleEn: aiResult.titleEn,
          bodyFa: aiResult.bodyFa,
          bodyEn: aiResult.bodyEn,
          linkSection: 'automation',
        });
      }
      if (outputMode === 'create_task' || outputMode === 'both') {
        const dueDate = new Date(Date.now() + 2 * 86400_000);
        await db.insert(workspaceTasks).values({
          id: uid('wtsk'),
          workspaceId,
          title: aiResult.suggestedTaskTitle || aiResult.titleEn,
          description: `${aiResult.bodyEn}\n${aiResult.bodyFa}`,
          taskType: 'followup',
          status: 'todo',
          priority: 'high',
          entityType: 'general',
          estimatedMinutes: 45,
          dueAt: dueDate,
        });
      }
      summaryFa = `تحلیل هوشمند AI اجرا شد: ${aiResult.titleFa}`;
      summaryEn = `AI Agent step completed: ${aiResult.titleEn}`;
    }
  } catch (err) {
    status = 'failed';
    errorMessage = err instanceof Error ? err.message : 'Workflow action failed.';
    summaryFa = `خطا در اجرای قانون «${rule.nameFa}»: ${errorMessage}`;
    summaryEn = `Failed rule "${rule.nameEn}": ${errorMessage}`;
  }

  const durationMs = Math.max(1, Date.now() - started);

  await db
    .update(automations)
    .set({ runsCount: rule.runsCount + 1 })
    .where(eq(automations.id, rule.id));

  await db.insert(workflowRuns).values({
    id: uid('wfr'),
    workspaceId,
    ruleId: rule.id,
    ruleNameFa: rule.nameFa,
    ruleNameEn: rule.nameEn,
    triggerEvent: rule.triggerEvent,
    actionType,
    status,
    summaryFa,
    summaryEn,
    errorMessage,
    durationMs,
  });
}

export async function dispatchWorkspaceWorkflowEvent(
  workspaceId: string,
  triggerEvent: string,
  payload: Record<string, unknown>,
  actorName = 'Automation Engine',
): Promise<void> {
  if (!(await isModuleActive(workspaceId, 'automation'))) return;

  const matchingRules = await db
    .select()
    .from(automations)
    .where(
      and(
        eq(automations.workspaceId, workspaceId),
        eq(automations.triggerEvent, triggerEvent),
        eq(automations.enabled, true),
        eq(automations.isCustom, true),
      ),
    );

  for (const rule of matchingRules) {
    await executeSingleRule(workspaceId, rule, payload, actorName);
  }
}

export async function testRunAutomationRecord(
  auth: AuthContext,
  ruleId: string,
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'automation');
  const [rule] = await db
    .select()
    .from(automations)
    .where(and(eq(automations.workspaceId, auth.workspaceId), eq(automations.id, ruleId)))
    .limit(1);
  if (!rule) throw new Error('Automation rule not found.');

  await executeSingleRule(
    auth.workspaceId,
    rule,
    { testRun: true, triggeredBy: auth.email },
    auth.fullName,
  );

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'automation.rule.tested',
    entityType: 'automation',
    entityId: ruleId,
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}
