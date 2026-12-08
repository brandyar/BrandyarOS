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
  hrLeaveRequests,
  marketingLeadForms,
  parties,
  projects,
  projectTasks,
  workflowRuns,
  workspaceModules,
} from '../db/schema.ts';
import type { WorkspaceState } from '../data/seed.ts';
import type {
  AutomationActionType,
  LeaveStatus,
  LeaveType,
  ModuleId,
  PartySource,
} from '../types/os.ts';
import type { AuthContext } from './auth.ts';
import { notifyWorkspaceMembers } from './notificationsService.ts';
import { recordAuditLog } from './platformService.ts';
import { getWorkspaceState } from './workspaceService.ts';

function uid(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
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
// HR — Employees & Leave Requests
// ============================================================

export async function createEmployeeRecord(
  auth: AuthContext,
  input: {
    nameFa: string;
    nameEn: string;
    roleFa: string;
    roleEn: string;
    departmentFa: string;
    departmentEn: string;
    email: string;
    status?: 'active' | 'on_leave' | 'inactive';
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertModuleActive(auth.workspaceId, 'hr');
  const empId = uid('emp');

  await db.insert(employees).values({
    id: empId,
    workspaceId: auth.workspaceId,
    nameFa: input.nameFa.trim(),
    nameEn: input.nameEn.trim(),
    roleFa: input.roleFa.trim(),
    roleEn: input.roleEn.trim(),
    departmentFa: input.departmentFa.trim(),
    departmentEn: input.departmentEn.trim(),
    email: input.email.trim().toLowerCase(),
    status: input.status ?? 'active',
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
    summaryFa: `کارمند جدید «${input.nameFa.trim()}» به تیم اضافه شد.`,
    summaryEn: `Onboarded employee "${input.nameEn.trim()}".`,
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
    afterJson: { email: input.email.trim().toLowerCase(), roleEn: input.roleEn },
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function updateEmployeeRecord(
  auth: AuthContext,
  employeeId: string,
  patch: {
    nameFa?: string;
    nameEn?: string;
    roleFa?: string;
    roleEn?: string;
    departmentFa?: string;
    departmentEn?: string;
    status?: 'active' | 'on_leave' | 'inactive';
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

  await db
    .update(employees)
    .set({
      nameFa: patch.nameFa?.trim() ?? existing.nameFa,
      nameEn: patch.nameEn?.trim() ?? existing.nameEn,
      roleFa: patch.roleFa?.trim() ?? existing.roleFa,
      roleEn: patch.roleEn?.trim() ?? existing.roleEn,
      departmentFa: patch.departmentFa?.trim() ?? existing.departmentFa,
      departmentEn: patch.departmentEn?.trim() ?? existing.departmentEn,
      status: patch.status ?? existing.status,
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
    beforeJson: { status: existing.status, roleEn: existing.roleEn },
    afterJson: patch,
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

export async function createLeaveRequestRecord(
  auth: AuthContext,
  input: {
    employeeId: string;
    leaveType: LeaveType;
    startDate: string;
    endDate: string;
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

  const start = new Date(input.startDate);
  const end = new Date(input.endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    throw new Error('Invalid leave date range.');
  }

  const leaveId = uid('lvr');
  await db.insert(hrLeaveRequests).values({
    id: leaveId,
    workspaceId: auth.workspaceId,
    employeeId: emp.id,
    leaveType: input.leaveType,
    startDate: start,
    endDate: end,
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
    afterJson: { employeeId: emp.id, leaveType: input.leaveType },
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

    if (status === 'approved') {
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
      cityFa: input.city?.trim() || 'تهران',
      cityEn: input.city?.trim() || 'Tehran',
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
      : input.actionType === 'create_task'
        ? {
            fa: `ایجاد وظیفه اجرایی: ${String(input.actionConfig.taskTitle ?? input.nameFa)}`,
            en: `Create task: ${String(input.actionConfig.taskTitle ?? input.nameEn)}`,
          }
        : {
            fa: `ارسال اعلان داخلی: ${String(input.actionConfig.message ?? input.nameFa)}`,
            en: `Send notification: ${String(input.actionConfig.message ?? input.nameEn)}`,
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

async function executeSingleRule(
  workspaceId: string,
  rule: typeof automations.$inferSelect,
  payload: Record<string, unknown>,
  actorName: string,
): Promise<void> {
  const started = Date.now();
  const actionType = (rule.actionType || 'builtin') as AutomationActionType;
  let status: 'success' | 'failed' | 'skipped' = 'success';
  let errorMessage: string | null = null;
  let summaryFa = `قانون «${rule.nameFa}» با موفقیت اجرا شد.`;
  let summaryEn = `Rule "${rule.nameEn}" executed cleanly.`;

  try {
    if (actionType === 'create_notification') {
      const msg =
        (typeof rule.actionConfig?.message === 'string' && rule.actionConfig.message.trim()) ||
        rule.actionEn;
      await notifyWorkspaceMembers({
        workspaceId,
        actorName,
        category: 'system',
        titleFa: rule.nameFa,
        titleEn: rule.nameEn,
        bodyFa: msg,
        bodyEn: msg,
        linkSection: 'automation',
      });
      summaryFa = `اعلان خودکار «${rule.nameFa}» برای اعضای فضای کاری ارسال شد.`;
      summaryEn = `Dispatched workspace notification for "${rule.nameEn}".`;
    } else if (actionType === 'create_task') {
      const [firstProject] = await db
        .select()
        .from(projects)
        .where(eq(projects.workspaceId, workspaceId))
        .orderBy(desc(projects.createdAt))
        .limit(1);
      if (!firstProject) {
        status = 'skipped';
        summaryFa = `پروژه‌ای برای ایجاد تسک خودکار «${rule.nameFa}» یافت نشد.`;
        summaryEn = `No project available to attach task for "${rule.nameEn}".`;
      } else {
        const title =
          (typeof rule.actionConfig?.taskTitle === 'string' &&
            rule.actionConfig.taskTitle.trim()) ||
          rule.nameEn;
        await db.insert(projectTasks).values({
          id: uid('tsk'),
          workspaceId,
          projectId: firstProject.id,
          titleFa: title,
          titleEn: title,
          assigneeFa: actorName,
          assigneeEn: actorName,
          status: 'todo',
          priority: 'medium',
          estimatedMinutes: 60,
          dueDate: new Date(Date.now() + 3 * 86400_000),
        });
        summaryFa = `تسک «${title}» در پروژه ${firstProject.code} ساخته شد.`;
        summaryEn = `Created task "${title}" in project ${firstProject.code}.`;
      }
    } else if (actionType === 'webhook') {
      const rawUrl = typeof rule.actionConfig?.url === 'string' ? rule.actionConfig.url : '';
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
