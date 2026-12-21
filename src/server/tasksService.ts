import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  activities,
  contracts,
  crmDeals,
  invoices,
  memberships,
  notifications,
  parties,
  partyNotes,
  projects,
  projectSubtasks,
  projectTaskComments,
  salesOrders,
  users,
  workspaceTasks,
} from '../db/schema.ts';
import type { WorkspaceState } from '../data/seed.ts';
import type {
  TaskPriority,
  TaskStatus,
  WorkspaceTaskEntityType,
  WorkspaceTaskType,
} from '../types/os.ts';
import type { AuthContext } from './auth.ts';
import {
  assertDealAccess,
  assertPartyAccess,
  canManageRecordOwners,
  isUserIdInScope,
} from './dataScope.ts';
import { recordAuditLog } from './platformService.ts';
import { getWorkspaceState } from './workspaceService.ts';

function uid(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(5).toString('hex')}`;
}

async function resolveTaskAssignee(
  workspaceId: string,
  auth: AuthContext,
  requestedUserId?: string | null,
): Promise<{ userId: string | null; name: string | null }> {
  if (requestedUserId === null) {
    if (auth.dataScope !== 'all') {
      return { userId: auth.userId, name: auth.fullName };
    }
    return { userId: null, name: null };
  }
  const targetId =
    auth.dataScope === 'own' || !canManageRecordOwners(auth)
      ? auth.userId
      : requestedUserId?.trim() || auth.userId;

  if (targetId === auth.userId) {
    return { userId: auth.userId, name: auth.fullName };
  }

  if (auth.dataScope === 'department' && !isUserIdInScope(auth, targetId)) {
    throw new Error(
      'Access denied: you can only assign tasks to members of your own department.',
    );
  }

  const [member] = await db
    .select({
      userId: users.id,
      fullName: users.fullName,
    })
    .from(memberships)
    .innerJoin(users, eq(memberships.userId, users.id))
    .where(
      and(
        eq(memberships.workspaceId, workspaceId),
        eq(memberships.userId, targetId),
        eq(memberships.status, 'active'),
        eq(users.status, 'active'),
      ),
    )
    .limit(1);

  if (!member) {
    throw new Error('Selected assignee is not an active member of this workspace.');
  }
  return { userId: member.userId, name: member.fullName };
}

function canMutateWorkspaceTask(
  auth: AuthContext,
  existing: { assigneeUserId: string | null; createdByUserId: string | null },
): boolean {
  if (auth.dataScope === 'all') return true;
  if (
    existing.assigneeUserId === auth.userId ||
    existing.createdByUserId === auth.userId
  ) {
    return true;
  }
  if (auth.dataScope === 'department') {
    return (
      isUserIdInScope(auth, existing.assigneeUserId) ||
      isUserIdInScope(auth, existing.createdByUserId)
    );
  }
  return false;
}

function canDeleteWorkspaceTask(
  auth: AuthContext,
  existing: { assigneeUserId: string | null; createdByUserId: string | null },
): boolean {
  if (auth.role === 'owner' || auth.role === 'admin') return true;
  if (
    auth.dataScope === 'all' &&
    (auth.role === 'manager' || auth.permissions.includes('members:manage'))
  ) {
    return true;
  }
  // Creator can always delete a task they created
  if (existing.createdByUserId === auth.userId) return true;
  // Legacy tasks without recorded creator assigned to self
  if (!existing.createdByUserId && existing.assigneeUserId === auth.userId) {
    return true;
  }
  // Department manager / lead can delete tasks within their department
  if (
    auth.dataScope === 'department' &&
    (auth.isDepartmentManager ||
      auth.role === 'manager' ||
      auth.permissions.includes('members:manage')) &&
    (isUserIdInScope(auth, existing.assigneeUserId) ||
      isUserIdInScope(auth, existing.createdByUserId))
  ) {
    return true;
  }
  return false;
}

async function validateLinkedEntity(
  workspaceId: string,
  auth: AuthContext,
  entityType: WorkspaceTaskEntityType,
  entityId?: string | null,
): Promise<{ entityType: WorkspaceTaskEntityType; entityId: string | null; labelFa?: string; labelEn?: string }> {
  const cleanId = entityId?.trim() || null;
  if (entityType === 'general' || !cleanId) {
    return { entityType: 'general', entityId: null };
  }

  switch (entityType) {
    case 'party': {
      await assertPartyAccess(workspaceId, auth, cleanId);
      const [row] = await db
        .select({ id: parties.id, nameFa: parties.nameFa, nameEn: parties.nameEn })
        .from(parties)
        .where(and(eq(parties.workspaceId, workspaceId), eq(parties.id, cleanId)))
        .limit(1);
      if (!row) throw new Error('Linked customer not found.');
      return { entityType: 'party', entityId: row.id, labelFa: row.nameFa, labelEn: row.nameEn };
    }
    case 'deal': {
      await assertDealAccess(workspaceId, auth, cleanId);
      const [row] = await db
        .select({ id: crmDeals.id, titleFa: crmDeals.titleFa, titleEn: crmDeals.titleEn })
        .from(crmDeals)
        .where(and(eq(crmDeals.workspaceId, workspaceId), eq(crmDeals.id, cleanId)))
        .limit(1);
      if (!row) throw new Error('Linked deal not found.');
      return { entityType: 'deal', entityId: row.id, labelFa: row.titleFa, labelEn: row.titleEn };
    }
    case 'project': {
      const [row] = await db
        .select({
          id: projects.id,
          partyId: projects.partyId,
          titleFa: projects.titleFa,
          titleEn: projects.titleEn,
        })
        .from(projects)
        .where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, cleanId)))
        .limit(1);
      if (!row) throw new Error('Linked project not found.');
      if (row.partyId) await assertPartyAccess(workspaceId, auth, row.partyId);
      return { entityType: 'project', entityId: row.id, labelFa: row.titleFa, labelEn: row.titleEn };
    }
    case 'invoice': {
      const [row] = await db
        .select({ id: invoices.id, number: invoices.number, partyId: invoices.partyId })
        .from(invoices)
        .where(and(eq(invoices.workspaceId, workspaceId), eq(invoices.id, cleanId)))
        .limit(1);
      if (!row) throw new Error('Linked invoice not found.');
      if (row.partyId) await assertPartyAccess(workspaceId, auth, row.partyId);
      return { entityType: 'invoice', entityId: row.id, labelFa: row.number, labelEn: row.number };
    }
    case 'contract': {
      const [row] = await db
        .select({ id: contracts.id, number: contracts.number, title: contracts.title, partyId: contracts.partyId })
        .from(contracts)
        .where(and(eq(contracts.workspaceId, workspaceId), eq(contracts.id, cleanId)))
        .limit(1);
      if (!row) throw new Error('Linked contract not found.');
      if (row.partyId) await assertPartyAccess(workspaceId, auth, row.partyId);
      return {
        entityType: 'contract',
        entityId: row.id,
        labelFa: `${row.number} · ${row.title}`,
        labelEn: `${row.number} · ${row.title}`,
      };
    }
    case 'order': {
      const [row] = await db
        .select({ id: salesOrders.id, number: salesOrders.number, partyId: salesOrders.partyId })
        .from(salesOrders)
        .where(and(eq(salesOrders.workspaceId, workspaceId), eq(salesOrders.id, cleanId)))
        .limit(1);
      if (!row) throw new Error('Linked sales order not found.');
      if (row.partyId) await assertPartyAccess(workspaceId, auth, row.partyId);
      return { entityType: 'order', entityId: row.id, labelFa: row.number, labelEn: row.number };
    }
  }
}

function parseOptionalDueAt(raw?: string | null): Date | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  // Support pure YYYY-MM-DD by anchoring to midday UTC so local date never shifts a day across timezones
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? `${trimmed}T12:00:00.000Z`
    : trimmed;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error('Invalid due date.');
  }
  return parsed;
}

export async function createWorkspaceTaskRecord(
  auth: AuthContext,
  input: {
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
  },
): Promise<WorkspaceState> {
  const title = input.title.trim();
  if (!title) throw new Error('Task title is required.');

  const taskType: WorkspaceTaskType = input.taskType ?? 'todo';
  const status: TaskStatus = input.status ?? 'todo';
  const priority: TaskPriority = input.priority ?? 'medium';
  const requestedEntityType: WorkspaceTaskEntityType = input.entityType ?? 'general';
  const dueAt = parseOptionalDueAt(input.dueAt);
  const estimatedMinutes =
    typeof input.estimatedMinutes === 'number' && Number.isFinite(input.estimatedMinutes)
      ? Math.max(0, Math.min(100000, Math.round(input.estimatedMinutes)))
      : 120;

  const [linked, assignee] = await Promise.all([
    validateLinkedEntity(auth.workspaceId, auth, requestedEntityType, input.entityId),
    resolveTaskAssignee(auth.workspaceId, auth, input.assigneeUserId),
  ]);

  const taskId = uid('wtsk');
  await db.insert(workspaceTasks).values({
    id: taskId,
    workspaceId: auth.workspaceId,
    title,
    description: input.description?.trim() || null,
    taskType,
    status,
    priority,
    entityType: linked.entityType,
    entityId: linked.entityId,
    assigneeUserId: assignee.userId,
    assigneeName: assignee.name,
    createdByUserId: auth.userId,
    estimatedMinutes,
    dueAt,
    completedAt: status === 'done' ? new Date() : null,
  });

  if (linked.entityType !== 'general' && linked.entityId) {
    await db.insert(activities).values({
      id: uid('act'),
      workspaceId: auth.workspaceId,
      entityType: linked.entityType,
      entityId: linked.entityId,
      actorType: 'USER',
      actorNameFa: auth.fullName,
      actorNameEn: auth.fullName,
      eventName: 'task.created',
      summaryFa: `وظیفه جدید «${title}» ثبت شد.`,
      summaryEn: `Scheduled task "${title}".`,
    });
  }

  if (assignee.userId && assignee.userId !== auth.userId) {
    await db.insert(notifications).values({
      id: uid('ntf'),
      workspaceId: auth.workspaceId,
      recipientUserId: assignee.userId,
      category: linked.entityType === 'party' || linked.entityType === 'deal' ? 'crm' : 'projects',
      titleFa: 'وظیفه جدید به شما محول شد',
      titleEn: 'New task assigned to you',
      bodyFa: `${auth.fullName} وظیفه «${title}» را به شما سپرد.`,
      bodyEn: `${auth.fullName} assigned "${title}" to you.`,
      linkSection: 'tasks',
      linkEntityId: taskId,
      actorName: auth.fullName,
    });
  }

  return getWorkspaceState(auth.workspaceId);
}

export async function updateWorkspaceTaskRecord(
  auth: AuthContext,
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
): Promise<WorkspaceState> {
  const [existing] = await db
    .select()
    .from(workspaceTasks)
    .where(
      and(
        eq(workspaceTasks.workspaceId, auth.workspaceId),
        eq(workspaceTasks.id, taskId),
      ),
    )
    .limit(1);

  if (!existing) {
    throw new Error('Task not found.');
  }

  // Allow project-linked task updates if user has access to the linked project or task scope
  let allowed = canMutateWorkspaceTask(auth, existing);
  if (!allowed && existing.entityType === 'project' && existing.entityId) {
    try {
      await validateLinkedEntity(auth.workspaceId, auth, 'project', existing.entityId);
      allowed = true;
    } catch {
      allowed = false;
    }
  }
  if (!allowed) {
    throw new Error('Access denied: you do not have permission to edit this task.');
  }

  const updateValues: Record<string, unknown> = {
    updatedAt: new Date(),
  };

  if (patch.title !== undefined) {
    const cleanTitle = patch.title.trim();
    if (!cleanTitle) throw new Error('Task title cannot be empty.');
    updateValues.title = cleanTitle;
  }
  if (patch.description !== undefined) {
    updateValues.description = patch.description?.trim() || null;
  }
  if (patch.taskType !== undefined) {
    updateValues.taskType = patch.taskType;
  }
  if (patch.priority !== undefined) {
    updateValues.priority = patch.priority;
  }
  if (
    typeof patch.estimatedMinutes === 'number' &&
    Number.isFinite(patch.estimatedMinutes)
  ) {
    updateValues.estimatedMinutes = Math.max(
      15,
      Math.min(100000, Math.round(patch.estimatedMinutes)),
    );
  }
  if (patch.dueAt !== undefined) {
    updateValues.dueAt = parseOptionalDueAt(patch.dueAt);
  }
  if (patch.outcomeNote !== undefined) {
    updateValues.outcomeNote = patch.outcomeNote?.trim() || null;
  }
  if (patch.status !== undefined) {
    updateValues.status = patch.status;
    updateValues.completedAt = patch.status === 'done' ? new Date() : null;
  }
  if (patch.entityType !== undefined || patch.entityId !== undefined) {
    const nextEntityType =
      patch.entityType ?? (existing.entityType as WorkspaceTaskEntityType);
    const nextEntityId =
      patch.entityId !== undefined ? patch.entityId : existing.entityId;
    const linked = await validateLinkedEntity(
      auth.workspaceId,
      auth,
      nextEntityType,
      nextEntityId,
    );
    updateValues.entityType = linked.entityType;
    updateValues.entityId = linked.entityId;
  }
  if (patch.assigneeUserId !== undefined) {
    const assignee = await resolveTaskAssignee(
      auth.workspaceId,
      auth,
      patch.assigneeUserId,
    );
    updateValues.assigneeUserId = assignee.userId;
    updateValues.assigneeName = assignee.name;
  }

  await db
    .update(workspaceTasks)
    .set(updateValues)
    .where(
      and(
        eq(workspaceTasks.workspaceId, auth.workspaceId),
        eq(workspaceTasks.id, taskId),
      ),
    );

  return getWorkspaceState(auth.workspaceId);
}

export async function completeWorkspaceTaskRecord(
  auth: AuthContext,
  taskId: string,
  input: {
    outcomeNote?: string;
    nextFollowUpDueAt?: string | null;
    nextFollowUpTitle?: string;
    nextFollowUpType?: WorkspaceTaskType;
  },
): Promise<WorkspaceState> {
  const [existing] = await db
    .select()
    .from(workspaceTasks)
    .where(
      and(
        eq(workspaceTasks.workspaceId, auth.workspaceId),
        eq(workspaceTasks.id, taskId),
      ),
    )
    .limit(1);

  if (!existing) {
    throw new Error('Task not found.');
  }

  if (!canMutateWorkspaceTask(auth, existing)) {
    throw new Error('Access denied: you do not have permission to complete this task.');
  }

  const outcome = input.outcomeNote?.trim() || null;
  const nextDue = parseOptionalDueAt(input.nextFollowUpDueAt);

  await db.transaction(async (tx) => {
    await tx
      .update(workspaceTasks)
      .set({
        status: 'done',
        completedAt: new Date(),
        outcomeNote: outcome ?? existing.outcomeNote,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(workspaceTasks.workspaceId, auth.workspaceId),
          eq(workspaceTasks.id, taskId),
        ),
      );

    // Sync completion outcome into customer's 360° timeline when linked to a party
    if (existing.entityType === 'party' && existing.entityId && outcome) {
      const noteKind =
        existing.taskType === 'call'
          ? 'call'
          : existing.taskType === 'meeting'
            ? 'meeting'
            : existing.taskType === 'email'
              ? 'email'
              : 'followup';
      await tx.insert(partyNotes).values({
        id: uid('pnt'),
        workspaceId: auth.workspaceId,
        partyId: existing.entityId,
        kind: noteKind,
        authorName: auth.fullName,
        content: `[${existing.title}] ${outcome}`,
        followUpAt: nextDue,
      });
    }

    // Complete & Schedule Next Follow-up atomically
    if (nextDue) {
      const nextTitle =
        input.nextFollowUpTitle?.trim() ||
        (existing.title.startsWith('پیگیری') || existing.title.toLowerCase().startsWith('follow')
          ? existing.title
          : `پیگیری: ${existing.title}`);
      await tx.insert(workspaceTasks).values({
        id: uid('wtsk'),
        workspaceId: auth.workspaceId,
        title: nextTitle,
        description: outcome ? `نتیجه پیگیری قبلی: ${outcome}` : null,
        taskType: input.nextFollowUpType ?? (existing.taskType === 'todo' ? 'followup' : (existing.taskType as WorkspaceTaskType)),
        status: 'todo',
        priority: existing.priority,
        entityType: existing.entityType,
        entityId: existing.entityId,
        assigneeUserId: existing.assigneeUserId ?? auth.userId,
        assigneeName: existing.assigneeName ?? auth.fullName,
        createdByUserId: auth.userId,
        dueAt: nextDue,
      });
    }
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function deleteWorkspaceTaskRecord(
  auth: AuthContext,
  taskId: string,
): Promise<WorkspaceState> {
  const [existing] = await db
    .select()
    .from(workspaceTasks)
    .where(
      and(
        eq(workspaceTasks.workspaceId, auth.workspaceId),
        eq(workspaceTasks.id, taskId),
      ),
    )
    .limit(1);

  if (!existing) {
    throw new Error('Task not found.');
  }

  if (!canDeleteWorkspaceTask(auth, existing)) {
    throw new Error(
      'Access denied: only the task creator, department manager, or an admin can delete this task.',
    );
  }

  await db
    .delete(workspaceTasks)
    .where(
      and(
        eq(workspaceTasks.workspaceId, auth.workspaceId),
        eq(workspaceTasks.id, taskId),
      ),
    );

  return getWorkspaceState(auth.workspaceId);
}

async function assertTaskCollaborationAccess(
  auth: AuthContext,
  taskId: string,
): Promise<{ id: string; entityType: string; entityId: string | null }> {
  const [task] = await db
    .select({
      id: workspaceTasks.id,
      entityType: workspaceTasks.entityType,
      entityId: workspaceTasks.entityId,
      assigneeUserId: workspaceTasks.assigneeUserId,
      createdByUserId: workspaceTasks.createdByUserId,
    })
    .from(workspaceTasks)
    .where(
      and(
        eq(workspaceTasks.workspaceId, auth.workspaceId),
        eq(workspaceTasks.id, taskId),
      ),
    )
    .limit(1);
  if (!task) throw new Error('Task not found.');

  if (canMutateWorkspaceTask(auth, task)) {
    return { id: task.id, entityType: task.entityType, entityId: task.entityId };
  }
  if (task.entityType !== 'general' && task.entityId) {
    await validateLinkedEntity(
      auth.workspaceId,
      auth,
      task.entityType as WorkspaceTaskEntityType,
      task.entityId,
    );
    return { id: task.id, entityType: task.entityType, entityId: task.entityId };
  }
  throw new Error('Access denied: you do not have permission to access this task.');
}

export async function createTaskSubtaskRecord(
  auth: AuthContext,
  taskId: string,
  title: string,
): Promise<WorkspaceState> {
  const cleanTitle = title.trim();
  if (!cleanTitle) throw new Error('Subtask title is required.');
  const task = await assertTaskCollaborationAccess(auth, taskId);
  const projectId = task.entityType === 'project' ? task.entityId : null;

  await db.insert(projectSubtasks).values({
    id: uid('sub'),
    workspaceId: auth.workspaceId,
    projectId,
    taskId: task.id,
    title: cleanTitle,
    completed: false,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function toggleTaskSubtaskRecord(
  auth: AuthContext,
  subtaskId: string,
  completed: boolean,
): Promise<WorkspaceState> {
  const [sub] = await db
    .select({
      id: projectSubtasks.id,
      taskId: projectSubtasks.taskId,
      projectId: projectSubtasks.projectId,
    })
    .from(projectSubtasks)
    .where(
      and(
        eq(projectSubtasks.workspaceId, auth.workspaceId),
        eq(projectSubtasks.id, subtaskId),
      ),
    )
    .limit(1);
  if (!sub) throw new Error('Subtask not found.');
  await assertTaskCollaborationAccess(auth, sub.taskId);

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

export async function deleteTaskSubtaskRecord(
  auth: AuthContext,
  subtaskId: string,
): Promise<WorkspaceState> {
  const [sub] = await db
    .select({
      id: projectSubtasks.id,
      taskId: projectSubtasks.taskId,
    })
    .from(projectSubtasks)
    .where(
      and(
        eq(projectSubtasks.workspaceId, auth.workspaceId),
        eq(projectSubtasks.id, subtaskId),
      ),
    )
    .limit(1);
  if (!sub) throw new Error('Subtask not found.');
  await assertTaskCollaborationAccess(auth, sub.taskId);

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

export async function createWorkspaceTaskCommentRecord(
  auth: AuthContext,
  taskId: string,
  content: string,
  ipAddress: string | null,
): Promise<WorkspaceState> {
  const clean = content.trim();
  if (!clean) throw new Error('Comment cannot be empty.');
  const task = await assertTaskCollaborationAccess(auth, taskId);
  const projectId = task.entityType === 'project' ? task.entityId : null;

  const commentId = uid('cmt');
  await db.insert(projectTaskComments).values({
    id: commentId,
    workspaceId: auth.workspaceId,
    projectId,
    taskId: task.id,
    authorUserId: auth.userId,
    authorName: auth.fullName,
    content: clean,
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'tasks.comment.added',
    entityType: 'workspace_task',
    entityId: task.id,
    afterJson: { commentId },
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function deleteWorkspaceTaskCommentRecord(
  auth: AuthContext,
  taskId: string,
  commentId: string,
  ipAddress: string | null,
): Promise<WorkspaceState> {
  await assertTaskCollaborationAccess(auth, taskId);
  const [comment] = await db
    .select({
      id: projectTaskComments.id,
      authorUserId: projectTaskComments.authorUserId,
    })
    .from(projectTaskComments)
    .where(
      and(
        eq(projectTaskComments.workspaceId, auth.workspaceId),
        eq(projectTaskComments.taskId, taskId),
        eq(projectTaskComments.id, commentId),
      ),
    )
    .limit(1);
  if (!comment) throw new Error('Comment not found.');

  const canDeleteOthers =
    auth.role === 'owner' ||
    auth.role === 'admin' ||
    auth.role === 'manager' ||
    Boolean(auth.isDepartmentManager) ||
    auth.permissions.includes('members:manage');
  if (!canDeleteOthers && comment.authorUserId !== auth.userId) {
    throw new Error('Access denied: you can only delete your own comments.');
  }

  await db
    .delete(projectTaskComments)
    .where(
      and(
        eq(projectTaskComments.workspaceId, auth.workspaceId),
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
    action: 'tasks.comment.deleted',
    entityType: 'workspace_task',
    entityId: taskId,
    afterJson: { commentId },
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}
