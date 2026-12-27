import type express from 'express';
import { z } from 'zod';
import {
  createWorkspaceAiMemory,
  deleteAgentThread,
  deleteWorkspaceAiMemory,
  getAgentThreadMessages,
  getWorkspaceExecutiveBriefing,
  listAgentThreads,
  listWorkspaceAiMemory,
  setAgentMessageFeedback,
  toggleWorkspaceAiMemory,
} from '../agentMemoryAndBriefing.ts';
import {
  approvePendingAgentAction,
  getAgentCapabilitiesForUser,
  rejectPendingAgentAction,
  runWorkspaceAgentChat,
} from '../agentService.ts';
import { requireAuth, type AuthenticatedRequest } from '../auth.ts';
import { getRuntimeEdition } from '../edition.ts';
import { createRateLimiter } from '../rateLimit.ts';
import { getClientIp } from './shared.ts';

const agentChatRateLimit = createRateLimiter({
  bucket: 'workspace_agent_chat',
  windowMs: 5 * 60 * 1000,
  maxRequests: 45,
  message: 'Too many AI assistant requests. Please wait a moment and try again.',
});

const allowedAttachmentMimeTypes = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/ogg',
  'audio/wav',
]);

const agentAttachmentSchema = z.object({
  name: z.string().trim().min(1).max(160),
  mimeType: z
    .string()
    .trim()
    .refine(
      (v) => allowedAttachmentMimeTypes.has(v.split(';')[0].toLowerCase()),
      'Unsupported attachment MIME type.',
    ),
  base64Data: z.string().min(10).max(8_000_000),
});

const agentEntityContextSchema = z.object({
  entityType: z.enum(['party', 'deal', 'project', 'invoice', 'order']),
  entityId: z.string().trim().min(1).max(80),
  label: z.string().trim().max(160).optional(),
});

const agentChatBodySchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().trim().min(1).max(6000),
      }),
    )
    .min(1)
    .max(30),
  attachments: z.array(agentAttachmentSchema).max(3).optional(),
  threadId: z.string().trim().max(80).optional(),
  activeSection: z.string().trim().max(40).optional(),
  activeSubTab: z.string().trim().max(40).optional(),
  entityContext: agentEntityContextSchema.nullable().optional(),
  confirmBeforeMutate: z.boolean().optional(),
});

function formatAgentError(err: unknown): { status: number; code?: string; error: string } {
  const msg = err instanceof Error ? err.message : '';
  if (msg === 'GEMINI_NOT_CONFIGURED') {
    const isDesktop = getRuntimeEdition() === 'desktop';
    return {
      status: isDesktop ? 402 : 503,
      code: isDesktop ? 'CLOUD_PRO_REQUIRED' : 'GEMINI_NOT_CONFIGURED',
      error: isDesktop
        ? 'Brandyar AI Copilot is included with Brandyar Cloud Pro. Connect to Cloud mode to activate it.'
        : 'AI assistant is not configured on this server. Set GEMINI_API_KEY in the server environment to enable Brandyar Copilot.',
    };
  }
  const status =
    typeof (err as { status?: number })?.status === 'number'
      ? (err as { status: number }).status
      : 500;
  if (status === 429) {
    return {
      status: 429,
      error: 'AI quota reached temporarily. Please try again in a moment.',
    };
  }
  if (status === 401 || status === 403) {
    return {
      status: 502,
      error: 'Unable to authenticate with the AI service. Please verify server credentials.',
    };
  }
  return {
    status: 500,
    error: 'Assistant encountered an error while processing your request.',
  };
}

export function registerAgentRoutes(app: express.Express): void {
  app.get(
    '/api/workspace/agent/status',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const capabilities = await getAgentCapabilitiesForUser(req.auth!);
        res.json(capabilities);
      } catch (err) {
        console.error('[agent] status error:', err);
        res.status(500).json({ error: 'Unable to load assistant capabilities.' });
      }
    },
  );

  // Proactive Daily Executive Briefing
  app.get(
    '/api/workspace/agent/briefing',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const locale = typeof req.query.locale === 'string' ? req.query.locale.slice(0, 10) : undefined;
        const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
        const briefing = await getWorkspaceExecutiveBriefing(req.auth!, {
          locale,
          forceRefresh,
        });
        res.json(briefing);
      } catch (err) {
        console.error('[agent] briefing error:', err);
        res.status(500).json({ error: 'Unable to build executive briefing.' });
      }
    },
  );

  // Standard (non-streaming) chat endpoint (backward compatible)
  app.post(
    '/api/workspace/agent/chat',
    requireAuth,
    agentChatRateLimit,
    async (req: AuthenticatedRequest, res) => {
      const parsed = agentChatBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid chat message payload.' });
        return;
      }

      const lastMsg = parsed.data.messages[parsed.data.messages.length - 1];
      if (!lastMsg || lastMsg.role !== 'user') {
        res.status(400).json({ error: 'The latest message must come from the user.' });
        return;
      }

      try {
        const result = await runWorkspaceAgentChat({
          auth: req.auth!,
          messages: parsed.data.messages,
          attachments: parsed.data.attachments,
          threadId: parsed.data.threadId,
          activeSection: parsed.data.activeSection,
          activeSubTab: parsed.data.activeSubTab,
          entityContext: parsed.data.entityContext ?? null,
          confirmBeforeMutate: parsed.data.confirmBeforeMutate ?? false,
          ipAddress: getClientIp(req),
        });
        res.json(result);
      } catch (err) {
        console.error('[agent] chat execution error:', err);
        const formatted = formatAgentError(err);
        res.status(formatted.status).json({
          code: formatted.code,
          error: formatted.error,
        });
      }
    },
  );

  // Real-time SSE Streaming chat endpoint
  app.post(
    '/api/workspace/agent/chat/stream',
    requireAuth,
    agentChatRateLimit,
    async (req: AuthenticatedRequest, res) => {
      const parsed = agentChatBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid chat message payload.' });
        return;
      }

      const lastMsg = parsed.data.messages[parsed.data.messages.length - 1];
      if (!lastMsg || lastMsg.role !== 'user') {
        res.status(400).json({ error: 'The latest message must come from the user.' });
        return;
      }

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      if (typeof res.flushHeaders === 'function') {
        res.flushHeaders();
      }

      let closed = false;
      req.on('close', () => {
        closed = true;
      });

      const writeEvent = (payload: unknown) => {
        if (closed || res.writableEnded) return;
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      };

      try {
        await runWorkspaceAgentChat({
          auth: req.auth!,
          messages: parsed.data.messages,
          attachments: parsed.data.attachments,
          threadId: parsed.data.threadId,
          activeSection: parsed.data.activeSection,
          activeSubTab: parsed.data.activeSubTab,
          entityContext: parsed.data.entityContext ?? null,
          confirmBeforeMutate: parsed.data.confirmBeforeMutate ?? true,
          ipAddress: getClientIp(req),
          onEvent: (ev) => writeEvent(ev),
        });
      } catch (err) {
        console.error('[agent] stream execution error:', err);
        const formatted = formatAgentError(err);
        writeEvent({
          type: 'error',
          code: formatted.code,
          error: formatted.error,
        });
      } finally {
        if (!res.writableEnded) {
          res.end();
        }
      }
    },
  );

  // Persistent conversation threads
  app.get(
    '/api/workspace/agent/threads',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const threads = await listAgentThreads(req.auth!);
        res.json({ threads });
      } catch (err) {
        console.error('[agent] list threads error:', err);
        res.status(500).json({ error: 'Unable to load conversation history.' });
      }
    },
  );

  app.get(
    '/api/workspace/agent/threads/:threadId',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const data = await getAgentThreadMessages(req.auth!, String(req.params.threadId));
        if (!data) {
          res.status(404).json({ error: 'Conversation not found.' });
          return;
        }
        res.json(data);
      } catch (err) {
        console.error('[agent] get thread error:', err);
        res.status(500).json({ error: 'Unable to load conversation messages.' });
      }
    },
  );

  app.delete(
    '/api/workspace/agent/threads/:threadId',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const deleted = await deleteAgentThread(req.auth!, String(req.params.threadId));
        if (!deleted) {
          res.status(404).json({ error: 'Conversation not found.' });
          return;
        }
        res.json({ ok: true });
      } catch (err) {
        console.error('[agent] delete thread error:', err);
        res.status(500).json({ error: 'Unable to delete conversation.' });
      }
    },
  );

  // Assistant reply feedback (thumbs up / down)
  app.post(
    '/api/workspace/agent/messages/:messageId/feedback',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({ feedback: z.enum(['up', 'down']).nullable() })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid feedback value.' });
        return;
      }
      try {
        const ok = await setAgentMessageFeedback(
          req.auth!,
          String(req.params.messageId),
          parsed.data.feedback,
        );
        if (!ok) {
          res.status(404).json({ error: 'Message not found.' });
          return;
        }
        res.json({ ok: true });
      } catch (err) {
        console.error('[agent] feedback error:', err);
        res.status(500).json({ error: 'Unable to save feedback.' });
      }
    },
  );

  // Human-in-the-Loop Action Approval & Rejection
  app.post(
    '/api/workspace/agent/actions/:actionId/approve',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await approvePendingAgentAction({
          auth: req.auth!,
          actionId: String(req.params.actionId),
          ipAddress: getClientIp(req),
        });
        res.json(result);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to execute action.';
        res.status(msg.includes('not found') ? 404 : 400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/agent/actions/:actionId/reject',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const action = await rejectPendingAgentAction({
          auth: req.auth!,
          actionId: String(req.params.actionId),
        });
        res.json({ action });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to reject action.';
        res.status(msg.includes('not found') ? 404 : 400).json({ error: msg });
      }
    },
  );

  // Workspace AI Knowledge / Memory Rules
  app.get(
    '/api/workspace/agent/memory',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const items = await listWorkspaceAiMemory(req.auth!.workspaceId);
        res.json({ items });
      } catch (err) {
        console.error('[agent] memory list error:', err);
        res.status(500).json({ error: 'Unable to load workspace AI memory.' });
      }
    },
  );

  app.post(
    '/api/workspace/agent/memory',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          category: z.enum(['tone', 'pricing', 'sop', 'policy', 'general']).default('general'),
          title: z.string().trim().min(2).max(140),
          content: z.string().trim().min(4).max(2000),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid memory entry.' });
        return;
      }
      try {
        const item = await createWorkspaceAiMemory(req.auth!, parsed.data);
        res.status(201).json({ item });
      } catch (err) {
        console.error('[agent] memory create error:', err);
        res.status(500).json({ error: 'Unable to save workspace AI rule.' });
      }
    },
  );

  app.patch(
    '/api/workspace/agent/memory/:memoryId',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const parsed = z.object({ enabled: z.boolean() }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid payload.' });
        return;
      }
      try {
        const ok = await toggleWorkspaceAiMemory(
          req.auth!.workspaceId,
          String(req.params.memoryId),
          parsed.data.enabled,
        );
        if (!ok) {
          res.status(404).json({ error: 'Memory rule not found.' });
          return;
        }
        res.json({ ok: true });
      } catch (err) {
        console.error('[agent] memory toggle error:', err);
        res.status(500).json({ error: 'Unable to update memory rule.' });
      }
    },
  );

  app.delete(
    '/api/workspace/agent/memory/:memoryId',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const ok = await deleteWorkspaceAiMemory(
          req.auth!.workspaceId,
          String(req.params.memoryId),
        );
        if (!ok) {
          res.status(404).json({ error: 'Memory rule not found.' });
          return;
        }
        res.json({ ok: true });
      } catch (err) {
        console.error('[agent] memory delete error:', err);
        res.status(500).json({ error: 'Unable to delete memory rule.' });
      }
    },
  );
}
