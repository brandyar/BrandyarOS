import type express from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../auth.ts';
import { requirePermission } from '../rbac.ts';
import { completeProjectRecord } from '../workspaceService.ts';
import {
  createManualTimeEntryRecord,
  createProjectRecord,
  createProjectTaskRecord,
  createSubtaskRecord,
  createTaskCommentRecord,
  deleteProjectTaskRecord,
  deleteSubtaskRecord,
  deleteTaskCommentRecord,
  deleteTimeEntryRecord,
  generateInvoiceFromBillableTime,
  startTimeEntryRecord,
  stopTimeEntryRecord,
  toggleSubtaskRecord,
  updateProjectRecord,
  updateProjectTaskRecord,
} from '../projectsService.ts';
import type { TaskPriority, TaskStatus } from '../../types/os.ts';
import { getClientIp } from './shared.ts';

const createProjectSchema = z.object({
  partyId: z.string().trim().min(1).max(80),
  titleFa: z.string().trim().min(2).max(180),
  titleEn: z.string().trim().min(2).max(180),
  description: z.string().max(1500).optional(),
  hourlyRateUsd: z.number().finite().min(0).max(100_000).default(85),
});

const updateProjectSchema = z.object({
  partyId: z.string().trim().min(1).max(80).optional(),
  titleFa: z.string().trim().min(2).max(180).optional(),
  titleEn: z.string().trim().min(2).max(180).optional(),
  description: z.string().max(1500).nullable().optional(),
  hourlyRateUsd: z.number().finite().min(0).max(100_000).optional(),
  status: z.enum(['active', 'completed']).optional(),
});

const createTaskSchema = z.object({
  titleFa: z.string().trim().min(2).max(180),
  titleEn: z.string().trim().min(2).max(180),
  description: z.string().max(2000).optional(),
  taskType: z.enum(['todo', 'followup', 'call', 'meeting', 'email']).optional(),
  assigneeUserId: z.string().trim().max(120).nullable().optional(),
  assigneeFa: z.string().trim().max(120).optional(),
  assigneeEn: z.string().trim().max(120).optional(),
  status: z.enum(['todo', 'in_progress', 'done']).default('todo'),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  estimatedMinutes: z.number().int().min(15).max(100000).default(120),
  dueDate: z.string().max(64).optional(),
});

const updateTaskSchema = z.object({
  titleFa: z.string().trim().min(1).max(180).optional(),
  titleEn: z.string().trim().min(1).max(180).optional(),
  description: z.string().max(2000).nullable().optional(),
  taskType: z.enum(['todo', 'followup', 'call', 'meeting', 'email']).optional(),
  status: z.enum(['todo', 'in_progress', 'done']).optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  estimatedMinutes: z.number().int().min(15).max(100000).optional(),
  dueDate: z.string().max(64).optional(),
  assigneeUserId: z.string().trim().max(120).nullable().optional(),
  assigneeFa: z.string().trim().max(120).optional(),
  assigneeEn: z.string().trim().max(120).optional(),
});

const createSubtaskSchema = z.object({
  title: z.string().trim().min(1).max(240),
});

const toggleSubtaskSchema = z.object({
  completed: z.boolean(),
});

const startTimeEntrySchema = z.object({
  projectId: z.string().trim().min(1).max(80),
  taskId: z.string().trim().max(80).nullable().optional(),
  description: z.string().trim().max(400).default(''),
  billable: z.boolean().default(true),
  hourlyRateUsd: z.number().finite().min(0).max(100_000).optional(),
});

const manualTimeEntrySchema = z.object({
  projectId: z.string().trim().min(1).max(80),
  taskId: z.string().trim().max(80).nullable().optional(),
  description: z.string().trim().min(1).max(400),
  durationMinutes: z.number().int().min(1).max(14400),
  billable: z.boolean().default(true),
  hourlyRateUsd: z.number().finite().min(0).max(100_000).optional(),
});

const invoiceTimeSchema = z.object({
  entryIds: z.array(z.string().trim().min(1)).optional(),
});

export function registerProjectsRoutes(app: express.Express) {
  app.post(
    '/api/workspace/projects',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createProjectSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid project payload.' });
        return;
      }
      try {
        const state = await createProjectRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create project.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/projects/:projectId',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = updateProjectSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid project update payload.' });
        return;
      }
      try {
        const state = await updateProjectRecord(
          req.auth!,
          String(req.params.projectId),
          parsed.data,
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update project.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/projects/:projectId/tasks',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createTaskSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid task payload.' });
        return;
      }
      try {
        const state = await createProjectTaskRecord(
          req.auth!,
          String(req.params.projectId),
          {
            ...parsed.data,
            status: parsed.data.status as TaskStatus,
            priority: parsed.data.priority as TaskPriority,
          },
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create task.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/projects/:projectId/tasks/:taskId',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = updateTaskSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid task update payload.' });
        return;
      }
      try {
        const state = await updateProjectTaskRecord(
          req.auth!,
          String(req.params.projectId),
          String(req.params.taskId),
          {
            ...parsed.data,
            status: parsed.data.status as TaskStatus | undefined,
            priority: parsed.data.priority as TaskPriority | undefined,
          },
        );
        res.json({ state });
      } catch (err) {
        console.error('Task update error:', err);
        res.status(500).json({ error: 'Failed to update task.' });
      }
    },
  );

  app.delete(
    '/api/workspace/projects/:projectId/tasks/:taskId',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteProjectTaskRecord(
          req.auth!,
          String(req.params.projectId),
          String(req.params.taskId),
        );
        res.json({ state });
      } catch (err) {
        console.error('Delete task error:', err);
        res.status(500).json({ error: 'Failed to delete task.' });
      }
    },
  );

  app.post(
    '/api/workspace/projects/:projectId/tasks/:taskId/subtasks',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createSubtaskSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid subtask title.' });
        return;
      }
      try {
        const state = await createSubtaskRecord(
          req.auth!,
          String(req.params.projectId),
          String(req.params.taskId),
          parsed.data.title,
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create subtask.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/subtasks/:subtaskId',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = toggleSubtaskSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid subtask state.' });
        return;
      }
      try {
        const state = await toggleSubtaskRecord(
          req.auth!,
          String(req.params.subtaskId),
          parsed.data.completed,
        );
        res.json({ state });
      } catch (err) {
        console.error('Subtask update error:', err);
        res.status(500).json({ error: 'Failed to update subtask.' });
      }
    },
  );

  app.delete(
    '/api/workspace/subtasks/:subtaskId',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteSubtaskRecord(
          req.auth!,
          String(req.params.subtaskId),
        );
        res.json({ state });
      } catch (err) {
        console.error('Delete subtask error:', err);
        res.status(500).json({ error: 'Failed to delete subtask.' });
      }
    },
  );

  app.post(
    '/api/workspace/projects/:projectId/tasks/:taskId/comments',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({ content: z.string().trim().min(1).max(2000) })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Comment cannot be empty.' });
        return;
      }
      try {
        const state = await createTaskCommentRecord(
          req.auth!,
          String(req.params.projectId),
          String(req.params.taskId),
          parsed.data.content,
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to add task comment.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/projects/:projectId/tasks/:taskId/comments/:commentId',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteTaskCommentRecord(
          req.auth!,
          String(req.params.projectId),
          String(req.params.taskId),
          String(req.params.commentId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to delete task comment.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/time-entries/start',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = startTimeEntrySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid timer payload.' });
        return;
      }
      try {
        const state = await startTimeEntryRecord(req.auth!, parsed.data);
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to start timer.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/time-entries/:entryId/stop',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await stopTimeEntryRecord(
          req.auth!,
          String(req.params.entryId),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to stop timer.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/time-entries',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = manualTimeEntrySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid time entry payload.' });
        return;
      }
      try {
        const state = await createManualTimeEntryRecord(req.auth!, parsed.data);
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to log time entry.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/time-entries/:entryId',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteTimeEntryRecord(
          req.auth!,
          String(req.params.entryId),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to delete time entry.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/projects/:projectId/invoice-time',
    requireAuth,
    requirePermission('projects:write'),
    requirePermission('sales:confirm'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = invoiceTimeSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid invoice generation payload.' });
        return;
      }
      try {
        const result = await generateInvoiceFromBillableTime(
          req.auth!,
          String(req.params.projectId),
          parsed.data.entryIds,
          getClientIp(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to generate invoice from billable time.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/projects/:projectId/complete',
    requireAuth,
    requirePermission('projects:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await completeProjectRecord(
          req.auth!.workspaceId,
          String(req.params.projectId),
        );
        res.json({ state });
      } catch (err) {
        console.error('Complete project error:', err);
        res.status(500).json({ error: 'Failed to complete project.' });
      }
    },
  );
}
