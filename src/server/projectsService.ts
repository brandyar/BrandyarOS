import crypto from 'node:crypto';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  activities,
  invoices,
  journalEntries,
  journalLines,
  parties,
  projects,
  projectSubtasks,
  projectTaskComments,
  projectTasks,
  timeEntries,
  workspaceModules,
  workspaces,
} from '../db/schema.ts';
import type { WorkspaceState } from '../data/seed.ts';
import type {
  BilingualText,
  CascadeNotice,
  TaskPriority,
  TaskStatus,
} from '../types/os.ts';
import type { AuthContext } from './auth.ts';
import { recordAuditLog } from './platformService.ts';
import { getWorkspaceState } from './workspaceService.ts';

function uid(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function toCents(usd: number): number {
  return Math.max(0, Math.round(usd * 100));
}

function resolveTaxRateBps(ws: {
  countryPack: string;
  defaultTaxRateBps?: number | null;
}): number {
  if (
    typeof ws.defaultTaxRateBps === 'number' &&
    ws.defaultTaxRateBps >= 0 &&
    ws.defaultTaxRateBps <= 5000
  ) {
    return Math.round(ws.defaultTaxRateBps);
  }
  return ws.countryPack === 'pack-ir-essentials' ? 1000 : 850;
}

export async function createProjectRecord(
  auth: AuthContext,
  input: {
    partyId: string;
    titleFa: string;
    titleEn: string;
    description?: string;
    hourlyRateUsd: number;
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;
  let createdProjectId = '';

  await db.transaction(async (tx) => {
    const [party] = await tx
      .select()
      .from(parties)
      .where(
        and(eq(parties.workspaceId, workspaceId), eq(parties.id, input.partyId)),
      )
      .limit(1);
    if (!party) throw new Error('Client party not found in workspace.');

    const existing = await tx
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.workspaceId, workspaceId));

    createdProjectId = uid('prj');
    const code = `PRJ-${401 + existing.length}`;
    const hourlyRateCents = toCents(input.hourlyRateUsd);

    await tx.insert(projects).values({
      id: createdProjectId,
      workspaceId,
      code,
      titleFa: input.titleFa.trim(),
      titleEn: input.titleEn.trim(),
      description: input.description?.trim() || null,
      partyId: party.id,
      hourlyRateCents: hourlyRateCents > 0 ? hourlyRateCents : 8500,
      status: 'active',
    });

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'project',
      entityId: createdProjectId,
      actorType: 'USER',
      actorNameFa: auth.fullName,
      actorNameEn: auth.fullName,
      eventName: 'projects.project.created',
      summaryFa: `پروژه ${code} «${input.titleFa.trim()}» برای ${party.nameFa} ایجاد شد.`,
      summaryEn: `Project ${code} "${input.titleEn.trim()}" created for ${party.nameEn}.`,
    });
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'projects.project.created',
    entityType: 'project',
    entityId: createdProjectId,
    afterJson: { titleEn: input.titleEn, hourlyRateUsd: input.hourlyRateUsd },
    ipAddress,
  });

  return getWorkspaceState(workspaceId);
}

export async function createProjectTaskRecord(
  auth: AuthContext,
  projectId: string,
  input: {
    titleFa: string;
    titleEn: string;
    assigneeFa?: string;
    assigneeEn?: string;
    status?: TaskStatus;
    priority?: TaskPriority;
    estimatedMinutes?: number;
    dueDate?: string;
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;
  const [prj] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId)))
    .limit(1);
  if (!prj) throw new Error('Project not found.');

  const taskId = uid('tsk');
  const due = input.dueDate
    ? new Date(input.dueDate)
    : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const assigneeFa = input.assigneeFa?.trim() || auth.fullName;
  const assigneeEn = input.assigneeEn?.trim() || auth.fullName;

  await db.insert(projectTasks).values({
    id: taskId,
    workspaceId,
    projectId,
    titleFa: input.titleFa.trim(),
    titleEn: input.titleEn.trim(),
    assigneeFa,
    assigneeEn,
    status: input.status ?? 'todo',
    priority: input.priority ?? 'medium',
    estimatedMinutes: Math.max(15, Math.min(100000, Math.round(input.estimatedMinutes ?? 120))),
    dueDate: Number.isNaN(due.getTime())
      ? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
      : due,
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'projects.task.created',
    entityType: 'project_task',
    entityId: taskId,
    afterJson: { projectId, titleEn: input.titleEn, priority: input.priority ?? 'medium' },
    ipAddress,
  });

  return getWorkspaceState(workspaceId);
}

export async function updateProjectTaskRecord(
  auth: AuthContext,
  projectId: string,
  taskId: string,
  patch: {
    status?: TaskStatus;
    priority?: TaskPriority;
    estimatedMinutes?: number;
    dueDate?: string;
    assigneeFa?: string;
    assigneeEn?: string;
  },
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;
  const updateData: Partial<typeof projectTasks.$inferInsert> = {};
  if (patch.status) updateData.status = patch.status;
  if (patch.priority) updateData.priority = patch.priority;
  if (typeof patch.estimatedMinutes === 'number') {
    updateData.estimatedMinutes = Math.max(15, Math.min(100000, Math.round(patch.estimatedMinutes)));
  }
  if (patch.dueDate) {
    const dt = new Date(patch.dueDate);
    if (!Number.isNaN(dt.getTime())) updateData.dueDate = dt;
  }
  if (patch.assigneeFa !== undefined) updateData.assigneeFa = patch.assigneeFa.trim();
  if (patch.assigneeEn !== undefined) updateData.assigneeEn = patch.assigneeEn.trim();

  if (Object.keys(updateData).length > 0) {
    await db
      .update(projectTasks)
      .set(updateData)
      .where(
        and(
          eq(projectTasks.workspaceId, workspaceId),
          eq(projectTasks.projectId, projectId),
          eq(projectTasks.id, taskId),
        ),
      );
  }

  return getWorkspaceState(workspaceId);
}

export async function deleteProjectTaskRecord(
  auth: AuthContext,
  projectId: string,
  taskId: string,
): Promise<WorkspaceState> {
  await db
    .delete(projectTasks)
    .where(
      and(
        eq(projectTasks.workspaceId, auth.workspaceId),
        eq(projectTasks.projectId, projectId),
        eq(projectTasks.id, taskId),
      ),
    );
  return getWorkspaceState(auth.workspaceId);
}

export async function createSubtaskRecord(
  auth: AuthContext,
  projectId: string,
  taskId: string,
  title: string,
): Promise<WorkspaceState> {
  const [task] = await db
    .select({ id: projectTasks.id })
    .from(projectTasks)
    .where(
      and(
        eq(projectTasks.workspaceId, auth.workspaceId),
        eq(projectTasks.projectId, projectId),
        eq(projectTasks.id, taskId),
      ),
    )
    .limit(1);
  if (!task) throw new Error('Task not found.');

  await db.insert(projectSubtasks).values({
    id: uid('sub'),
    workspaceId: auth.workspaceId,
    projectId,
    taskId,
    title: title.trim(),
    completed: false,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function toggleSubtaskRecord(
  auth: AuthContext,
  subtaskId: string,
  completed: boolean,
): Promise<WorkspaceState> {
  await db
    .update(projectSubtasks)
    .set({ completed })
    .where(
      and(
        eq(projectSubtasks.workspaceId, auth.workspaceId),
        eq(projectSubtasks.id, subtaskId),
      ),
    );
  return getWorkspaceState(auth.workspaceId);
}

export async function deleteSubtaskRecord(
  auth: AuthContext,
  subtaskId: string,
): Promise<WorkspaceState> {
  await db
    .delete(projectSubtasks)
    .where(
      and(
        eq(projectSubtasks.workspaceId, auth.workspaceId),
        eq(projectSubtasks.id, subtaskId),
      ),
    );
  return getWorkspaceState(auth.workspaceId);
}

export async function startTimeEntryRecord(
  auth: AuthContext,
  input: {
    projectId: string;
    taskId?: string | null;
    description: string;
    billable?: boolean;
    hourlyRateUsd?: number;
  },
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;
  const now = new Date();

  await db.transaction(async (tx) => {
    const [prj] = await tx
      .select()
      .from(projects)
      .where(
        and(eq(projects.workspaceId, workspaceId), eq(projects.id, input.projectId)),
      )
      .limit(1);
    if (!prj) throw new Error('Project not found.');

    // Stop any currently running timer for this user in the same workspace
    const runningRows = await tx
      .select()
      .from(timeEntries)
      .where(
        and(
          eq(timeEntries.workspaceId, workspaceId),
          eq(timeEntries.userId, auth.userId),
          isNull(timeEntries.endedAt),
        ),
      );

    for (const r of runningRows) {
      const elapsedMin = Math.max(
        1,
        Math.round((now.getTime() - r.startedAt.getTime()) / 60000),
      );
      await tx
        .update(timeEntries)
        .set({ endedAt: now, durationMinutes: elapsedMin })
        .where(eq(timeEntries.id, r.id));
    }

    const rateCents =
      typeof input.hourlyRateUsd === 'number' && input.hourlyRateUsd > 0
        ? toCents(input.hourlyRateUsd)
        : prj.hourlyRateCents;

    await tx.insert(timeEntries).values({
      id: uid('tme'),
      workspaceId,
      projectId: prj.id,
      taskId: input.taskId || null,
      userId: auth.userId,
      userName: auth.fullName,
      description: input.description.trim() || prj.titleEn,
      startedAt: now,
      endedAt: null,
      durationMinutes: 0,
      billable: input.billable ?? true,
      hourlyRateCents: rateCents,
    });
  });

  return getWorkspaceState(workspaceId);
}

export async function stopTimeEntryRecord(
  auth: AuthContext,
  entryId: string,
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;
  const [entry] = await db
    .select()
    .from(timeEntries)
    .where(
      and(eq(timeEntries.workspaceId, workspaceId), eq(timeEntries.id, entryId)),
    )
    .limit(1);

  if (!entry) throw new Error('Time entry not found.');
  if (entry.endedAt) return getWorkspaceState(workspaceId);

  const now = new Date();
  const durationMinutes = Math.max(
    1,
    Math.round((now.getTime() - entry.startedAt.getTime()) / 60000),
  );

  await db
    .update(timeEntries)
    .set({ endedAt: now, durationMinutes })
    .where(
      and(eq(timeEntries.workspaceId, workspaceId), eq(timeEntries.id, entryId)),
    );

  return getWorkspaceState(workspaceId);
}

export async function createManualTimeEntryRecord(
  auth: AuthContext,
  input: {
    projectId: string;
    taskId?: string | null;
    description: string;
    durationMinutes: number;
    billable?: boolean;
    hourlyRateUsd?: number;
  },
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;
  const [prj] = await db
    .select()
    .from(projects)
    .where(
      and(eq(projects.workspaceId, workspaceId), eq(projects.id, input.projectId)),
    )
    .limit(1);
  if (!prj) throw new Error('Project not found.');

  const mins = Math.max(1, Math.min(14400, Math.round(input.durationMinutes)));
  const now = new Date();
  const startedAt = new Date(now.getTime() - mins * 60000);
  const rateCents =
    typeof input.hourlyRateUsd === 'number' && input.hourlyRateUsd > 0
      ? toCents(input.hourlyRateUsd)
      : prj.hourlyRateCents;

  await db.insert(timeEntries).values({
    id: uid('tme'),
    workspaceId,
    projectId: prj.id,
    taskId: input.taskId || null,
    userId: auth.userId,
    userName: auth.fullName,
    description: input.description.trim(),
    startedAt,
    endedAt: now,
    durationMinutes: mins,
    billable: input.billable ?? true,
    hourlyRateCents: rateCents,
  });

  return getWorkspaceState(workspaceId);
}

export async function deleteTimeEntryRecord(
  auth: AuthContext,
  entryId: string,
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;
  const [entry] = await db
    .select()
    .from(timeEntries)
    .where(
      and(eq(timeEntries.workspaceId, workspaceId), eq(timeEntries.id, entryId)),
    )
    .limit(1);

  if (!entry) throw new Error('Time entry not found.');
  if (entry.invoiceId) {
    throw new Error('Invoiced time entries cannot be deleted.');
  }

  await db
    .delete(timeEntries)
    .where(
      and(eq(timeEntries.workspaceId, workspaceId), eq(timeEntries.id, entryId)),
    );

  return getWorkspaceState(workspaceId);
}

export async function generateInvoiceFromBillableTime(
  auth: AuthContext,
  projectId: string,
  entryIds: string[] | undefined,
  ipAddress: string | null,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice }> {
  const workspaceId = auth.workspaceId;
  let createdInvoiceId = '';
  let createdInvoiceNumber = '';
  let cascade!: CascadeNotice;

  await db.transaction(async (tx) => {
    const [ws] = await tx
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);
    if (!ws) throw new Error('Workspace not found.');

    const [finMod] = await tx
      .select()
      .from(workspaceModules)
      .where(
        and(
          eq(workspaceModules.workspaceId, workspaceId),
          eq(workspaceModules.moduleId, 'finance'),
        ),
      )
      .limit(1);
    if (finMod && !finMod.enabled) {
      throw new Error('Finance module must be enabled to generate invoices.');
    }

    const [prj] = await tx
      .select()
      .from(projects)
      .where(
        and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId)),
      )
      .limit(1);
    if (!prj) throw new Error('Project not found.');

    const [party] = await tx
      .select()
      .from(parties)
      .where(
        and(eq(parties.workspaceId, workspaceId), eq(parties.id, prj.partyId)),
      )
      .limit(1);
    if (!party) throw new Error('Client party not found in workspace.');

    const candidateEntries = await tx
      .select()
      .from(timeEntries)
      .where(
        and(
          eq(timeEntries.workspaceId, workspaceId),
          eq(timeEntries.projectId, projectId),
          eq(timeEntries.billable, true),
          isNull(timeEntries.invoiceId),
          ...(entryIds && entryIds.length > 0
            ? [inArray(timeEntries.id, entryIds)]
            : []),
        ),
      );

    const eligible = candidateEntries.filter(
      (e) => e.endedAt !== null && e.durationMinutes > 0,
    );
    if (eligible.length === 0) {
      throw new Error('No completed unbilled billable time entries found for this project.');
    }

    // Exact integer cents computation per entry (zero floating-point drift)
    const subtotalCents = eligible.reduce(
      (sum, e) => sum + Math.round((e.durationMinutes * e.hourlyRateCents) / 60),
      0,
    );
    const totalMinutes = eligible.reduce((sum, e) => sum + e.durationMinutes, 0);
    const totalHoursLabel = (totalMinutes / 60).toFixed(1);

    const taxRateBps = resolveTaxRateBps(ws);
    const taxCents = Math.round((subtotalCents * taxRateBps) / 10000);
    const totalCents = subtotalCents + taxCents;

    const existingInvoices = await tx
      .select({ id: invoices.id })
      .from(invoices)
      .where(eq(invoices.workspaceId, workspaceId));
    createdInvoiceNumber = `INV-2026-${String(101 + existingInvoices.length).padStart(4, '0')}`;
    createdInvoiceId = uid('inv');

    await tx.insert(invoices).values({
      id: createdInvoiceId,
      workspaceId,
      number: createdInvoiceNumber,
      partyId: prj.partyId,
      orderId: null,
      projectId: prj.id,
      status: 'unpaid',
      subtotalCents,
      taxRateBps,
      taxCents,
      totalCents,
      countryPack: ws.countryPack,
    });

    await tx
      .update(timeEntries)
      .set({ invoiceId: createdInvoiceId })
      .where(
        and(
          eq(timeEntries.workspaceId, workspaceId),
          inArray(
            timeEntries.id,
            eligible.map((e) => e.id),
          ),
        ),
      );

    // Balanced Double-Entry General Ledger posting
    const entryId = uid('jrn');
    await tx.insert(journalEntries).values({
      id: entryId,
      workspaceId,
      reference: createdInvoiceNumber,
      descriptionFa: `صدور فاکتور ساعات کاری پروژه ${prj.code} (${totalHoursLabel} ساعت) برای ${party.nameFa}`,
      descriptionEn: `Billable time invoice for ${prj.code} (${totalHoursLabel}h) — ${party.nameEn}`,
    });

    await tx.insert(journalLines).values([
      {
        id: uid('jln'),
        workspaceId,
        entryId,
        accountCode: '1100',
        accountNameFa: 'حساب‌های دریافتنی تجاری',
        accountNameEn: 'Accounts Receivable',
        debitCents: totalCents,
        creditCents: 0,
      },
      {
        id: uid('jln'),
        workspaceId,
        entryId,
        accountCode: '4020',
        accountNameFa: 'درآمد خدمات و ساعات پروژه',
        accountNameEn: 'Project & Consulting Time Revenue',
        debitCents: 0,
        creditCents: subtotalCents,
      },
      {
        id: uid('jln'),
        workspaceId,
        entryId,
        accountCode: '2150',
        accountNameFa: 'مالیات بر ارزش افزوده پرداختنی',
        accountNameEn: 'VAT / Tax Payable',
        debitCents: 0,
        creditCents: taxCents,
      },
    ]);

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'invoice',
      entityId: createdInvoiceId,
      actorType: 'EVENT_BUS',
      actorNameFa: 'گذرگاه رویداد هسته',
      actorNameEn: 'Core Event Bus',
      eventName: 'projects.time.invoiced',
      summaryFa: `فاکتور ${createdInvoiceNumber} از ${eligible.length} ردیف زمان (${totalHoursLabel} ساعت) پروژه ${prj.code} صادر و در دفتر کل ثبت شد.`,
      summaryEn: `Invoice ${createdInvoiceNumber} generated from ${eligible.length} time entries (${totalHoursLabel}h) on ${prj.code} and posted to General Ledger.`,
    });

    const reactions: BilingualText[] = [
      {
        fa: `مالی: فاکتور ${createdInvoiceNumber} برای ${totalHoursLabel} ساعت کار قابل‌فاکتور صادر شد.`,
        en: `Finance: Issued ${createdInvoiceNumber} covering ${totalHoursLabel}h of billable project time.`,
      },
      {
        fa: `دفتر کل دوطرفه: سند بدهکار دریافتنی و بستانکار درآمد خدمات پروژه (۴۰۲۰) + مالیات (۲۱۵۰) ثبت شد.`,
        en: `Double-Entry Ledger: Debited Accounts Receivable (1100) and credited Time Revenue (4020) + Tax Payable (2150).`,
      },
    ];

    cascade = {
      id: uid('csc'),
      title: {
        fa: `تبدیل ساعات پروژه ${prj.code} به فاکتور ${createdInvoiceNumber}`,
        en: `Billed project ${prj.code} time to ${createdInvoiceNumber}`,
      },
      reactions,
    };
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'projects.time.invoiced',
    entityType: 'invoice',
    entityId: createdInvoiceId,
    afterJson: { projectId, invoiceNumber: createdInvoiceNumber },
    ipAddress,
  });

  const state = await getWorkspaceState(workspaceId);
  return { state, cascade };
}

export async function createTaskCommentRecord(
  auth: AuthContext,
  projectId: string,
  taskId: string,
  content: string,
  ipAddress: string | null,
): Promise<WorkspaceState> {
  const [task] = await db
    .select({ id: projectTasks.id })
    .from(projectTasks)
    .where(
      and(
        eq(projectTasks.workspaceId, auth.workspaceId),
        eq(projectTasks.projectId, projectId),
        eq(projectTasks.id, taskId),
      ),
    )
    .limit(1);
  if (!task) throw new Error('Project task not found.');

  const commentId = uid('cmt');
  await db.insert(projectTaskComments).values({
    id: commentId,
    workspaceId: auth.workspaceId,
    projectId,
    taskId,
    authorUserId: auth.userId,
    authorName: auth.fullName,
    content: content.trim(),
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'projects.task.comment_added',
    entityType: 'project_task',
    entityId: taskId,
    afterJson: { commentId },
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function deleteTaskCommentRecord(
  auth: AuthContext,
  projectId: string,
  taskId: string,
  commentId: string,
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await db
    .delete(projectTaskComments)
    .where(
      and(
        eq(projectTaskComments.workspaceId, auth.workspaceId),
        eq(projectTaskComments.projectId, projectId),
        eq(projectTaskComments.taskId, taskId),
        eq(projectTaskComments.id, commentId),
      ),
    );

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'projects.task.comment_deleted',
    entityType: 'project_task',
    entityId: taskId,
    afterJson: { commentId },
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

