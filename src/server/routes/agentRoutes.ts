import type express from 'express';
import { z } from 'zod';
import {
  getAgentCapabilitiesForUser,
  runWorkspaceAgentChat,
} from '../agentService.ts';
import { requireAuth, type AuthenticatedRequest } from '../auth.ts';
import { getRuntimeEdition } from '../edition.ts';
import { createRateLimiter } from '../rateLimit.ts';
import { getClientIp } from './shared.ts';

const agentChatRateLimit = createRateLimiter({
  bucket: 'workspace_agent_chat',
  windowMs: 5 * 60 * 1000,
  maxRequests: 40,
  message: 'Too many AI assistant requests. Please wait a moment and try again.',
});

const agentChatBodySchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().trim().min(1).max(4000),
      }),
    )
    .min(1)
    .max(30),
  activeSection: z.string().trim().max(40).optional(),
  activeSubTab: z.string().trim().max(40).optional(),
});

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
          activeSection: parsed.data.activeSection,
          activeSubTab: parsed.data.activeSubTab,
          ipAddress: getClientIp(req),
        });
        res.json(result);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg === 'GEMINI_NOT_CONFIGURED') {
          const isDesktop = getRuntimeEdition() === 'desktop';
          res.status(isDesktop ? 402 : 503).json({
            code: isDesktop ? 'CLOUD_PRO_REQUIRED' : 'GEMINI_NOT_CONFIGURED',
            error: isDesktop
              ? 'Brandyar AI Copilot is included with Brandyar Cloud Pro. Connect to Cloud mode to activate it.'
              : 'AI assistant is not configured on this server. Set GEMINI_API_KEY in the server environment to enable Brandyar Copilot.',
          });
          return;
        }
        const status =
          typeof (err as { status?: number })?.status === 'number'
            ? (err as { status: number }).status
            : 500;
        if (status === 429) {
          res.status(429).json({
            error: 'AI quota reached temporarily. Please try again in a moment.',
          });
          return;
        }
        if (status === 401 || status === 403) {
          res.status(502).json({
            error: 'Unable to authenticate with the AI service. Please verify server credentials.',
          });
          return;
        }
        console.error('[agent] chat execution error:', err);
        res.status(500).json({
          error: 'Assistant encountered an error while processing your request.',
        });
      }
    },
  );
}
