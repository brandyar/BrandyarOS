import type express from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../auth.ts';
import { redactWorkspaceStateForAuth } from '../rbac.ts';
import {
  completeWorkspaceTaskRecord,
  createWorkspaceTaskRecord,
  deleteWorkspaceTaskRecord,
  updateWorkspaceTaskRecord,
} from '../tasksService.ts';

const TASK_TYPE_ENUM = z.enum(['todo', 'followup', 'call', 'meeting', 'email']);
const TASK_STATUS_ENUM = z.enum(['todo', 'in_progress', 'done']);
const TASK_PRIORITY_ENUM = z.enum(['low', 'medium', 'high', 'urgent']);
const TASK_ENTITY_ENUM = z.enum([
  'general',
  'party',
  'deal',
  'project',
  'invoice',
  'contract',
  'order',
]);

const createTaskSchema = z.object({
  title: z.string().min(1).max(260),
  description: z.string().max(2000).optional(),
  taskType: TASK_TYPE_ENUM.optional(),
  priority: TASK_PRIORITY_ENUM.optional(),
  entityType: TASK_ENTITY_ENUM.optional(),
  entityId: z.string().max(120).nullable().optional(),
  assigneeUserId: z.string().max(120).nullable().optional(),
  dueAt: z.string().max(64).nullable().optional(),
});

const updateTaskSchema = z.object({
  title: z.string().min(1).max(260).optional(),
  description: z.string().max(2000).nullable().optional(),
  taskType: TASK_TYPE_ENUM.optional(),
  status: TASK_STATUS_ENUM.optional(),
  priority: TASK_PRIORITY_ENUM.optional(),
  assigneeUserId: z.string().max(120).nullable().optional(),
  dueAt: z.string().max(64).nullable().optional(),
  outcomeNote: z.string().max(2000).nullable().optional(),
});

const completeTaskSchema = z.object({
  outcomeNote: z.string().max(2000).optional(),
  nextFollowUpDueAt: z.string().max(64).nullable().optional(),
  nextFollowUpTitle: z.string().max(260).optional(),
  nextFollowUpType: TASK_TYPE_ENUM.optional(),
});

function canWriteTasks(req: AuthenticatedRequest): boolean {
  const auth = req.auth;
  if (!auth) return false;
  if (auth.role === 'owner' || auth.role === 'admin' || auth.role === 'manager' || auth.role === 'member') {
    return true;
  }
  const perms = auth.permissions ?? [];
  return (
    perms.includes('crm:write') ||
    perms.includes('projects:write') ||
    perms.includes('sales:write') ||
    perms.includes('finance:pay') ||
    perms.includes('contracts:write')
  );
}

export function registerTasksRoutes(app: express.Express): void {
  app.post(
    '/api/workspace/tasks',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      if (!canWriteTasks(req)) {
        res.status(403).json({ error: 'Read-only role cannot create tasks.' });
        return;
      }
      const parsed = createTaskSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid task fields.' });
        return;
      }
      try {
        const rawState = await createWorkspaceTaskRecord(req.auth!, parsed.data);
        const state = redactWorkspaceStateForAuth(rawState, req.auth!.permissions, {
          userId: req.auth!.userId,
          dataScope: req.auth!.dataScope,
          departmentUserIds: req.auth!.departmentUserIds,
        });
        res.status(201).json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to create task.';
        const status = msg.startsWith('Access denied') ? 403 : 400;
        res.status(status).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/tasks/:taskId',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      if (!canWriteTasks(req)) {
        res.status(403).json({ error: 'Read-only role cannot update tasks.' });
        return;
      }
      const parsed = updateTaskSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid task update fields.' });
        return;
      }
      try {
        const rawState = await updateWorkspaceTaskRecord(
          req.auth!,
          String(req.params.taskId),
          parsed.data,
        );
        const state = redactWorkspaceStateForAuth(rawState, req.auth!.permissions, {
          userId: req.auth!.userId,
          dataScope: req.auth!.dataScope,
          departmentUserIds: req.auth!.departmentUserIds,
        });
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to update task.';
        const status = msg.startsWith('Access denied')
          ? 403
          : msg.includes('not found')
            ? 404
            : 400;
        res.status(status).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/tasks/:taskId/complete',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      if (!canWriteTasks(req)) {
        res.status(403).json({ error: 'Read-only role cannot complete tasks.' });
        return;
      }
      const parsed = completeTaskSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid task completion fields.' });
        return;
      }
      try {
        const rawState = await completeWorkspaceTaskRecord(
          req.auth!,
          String(req.params.taskId),
          parsed.data,
        );
        const state = redactWorkspaceStateForAuth(rawState, req.auth!.permissions, {
          userId: req.auth!.userId,
          dataScope: req.auth!.dataScope,
          departmentUserIds: req.auth!.departmentUserIds,
        });
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to complete task.';
        const status = msg.startsWith('Access denied')
          ? 403
          : msg.includes('not found')
            ? 404
            : 400;
        res.status(status).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/tasks/:taskId',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      if (!canWriteTasks(req)) {
        res.status(403).json({ error: 'Read-only role cannot delete tasks.' });
        return;
      }
      try {
        const rawState = await deleteWorkspaceTaskRecord(
          req.auth!,
          String(req.params.taskId),
        );
        const state = redactWorkspaceStateForAuth(rawState, req.auth!.permissions, {
          userId: req.auth!.userId,
          dataScope: req.auth!.dataScope,
          departmentUserIds: req.auth!.departmentUserIds,
        });
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete task.';
        const status = msg.startsWith('Access denied')
          ? 403
          : msg.includes('not found')
            ? 404
            : 400;
        res.status(status).json({ error: msg });
      }
    },
  );
}
