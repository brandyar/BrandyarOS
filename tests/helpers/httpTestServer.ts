import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { getPool } from '../../src/db/index.ts';
import { ensureDatabaseSchema } from '../../src/db/ensureSchema.ts';
import {
  getActiveDbDriver,
  getAppVersion,
  getRuntimeEdition,
  isDesktopEdition,
} from '../../src/server/edition.ts';
import { requireAuth, type AuthenticatedRequest } from '../../src/server/auth.ts';
import { getUserEffectiveSubscription } from '../../src/server/platformService.ts';
import { registerAuthRoutes } from '../../src/server/routes/authRoutes.ts';
import { registerCrmSalesRoutes } from '../../src/server/routes/crmSalesRoutes.ts';
import { registerInventoryRoutes } from '../../src/server/routes/inventoryRoutes.ts';
import { registerProjectsRoutes } from '../../src/server/routes/projectsRoutes.ts';
import { registerFinanceRoutes } from '../../src/server/routes/financeRoutes.ts';
import { registerTreasuryRoutes } from '../../src/server/routes/treasuryRoutes.ts';
import { registerHrRoutes } from '../../src/server/routes/hrRoutes.ts';
import { registerGrowthOpsRoutes } from '../../src/server/routes/growthOpsRoutes.ts';
import { registerWebsiteRoutes } from '../../src/server/routes/websiteRoutes.ts';
import { registerPlatformMcpRoutes } from '../../src/server/routes/platformMcpRoutes.ts';
import { registerDesktopRoutes } from '../../src/server/routes/desktopRoutes.ts';
import { registerBillingRoutes } from '../../src/server/routes/billingRoutes.ts';
import { registerMediaRoutes } from '../../src/server/routes/mediaRoutes.ts';
import { registerAgentRoutes } from '../../src/server/routes/agentRoutes.ts';
import { registerTasksRoutes } from '../../src/server/routes/tasksRoutes.ts';

export interface IsolatedHttpServer {
  baseUrl: string;
  server: http.Server;
  close: () => Promise<void>;
}

/**
 * Starts an isolated Express server on an ephemeral loopback port (127.0.0.1:0)
 * mirroring production middleware and all 15 route modules without ever touching port 3000.
 */
export async function startIsolatedHttpServer(): Promise<IsolatedHttpServer> {
  await ensureDatabaseSchema();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    if (req.path.startsWith('/api/') && !req.path.startsWith('/api/public/media/')) {
      res.setHeader('Cache-Control', 'no-store');
    }
    next();
  });

  const uploadJsonParser = express.json({ limit: '16mb' });
  const defaultJsonParser = express.json({ limit: '1mb' });
  const stripeWebhookRawParser = express.raw({
    type: 'application/json',
    limit: '2mb',
  });

  app.use((req, res, next) => {
    if (
      req.path === '/api/public/billing/webhook/stripe' &&
      req.method === 'POST'
    ) {
      stripeWebhookRawParser(req, res, next);
      return;
    }
    if (
      (req.path.startsWith('/api/workspace/files') ||
        req.path === '/api/workspace/media/upload' ||
        req.path === '/api/workspace/desktop/import-bundle' ||
        req.path === '/api/workspace/desktop/restore') &&
      req.method === 'POST'
    ) {
      uploadJsonParser(req, res, next);
      return;
    }
    defaultJsonParser(req, res, next);
  });

  app.get('/api/health', async (_req, res) => {
    try {
      await getPool().query('SELECT 1');
      res.json({
        ok: true,
        status: 'healthy',
        database: 'connected',
        dbDriver: getActiveDbDriver(),
        edition: getRuntimeEdition(),
        appVersion: getAppVersion(),
      });
    } catch {
      res.status(503).json({ ok: false, status: 'degraded' });
    }
  });

  const CLOUD_LOCK_ALLOWED_WORKSPACE_PATHS = new Set([
    '/backup/export',
    '/desktop/export-bundle',
    '/desktop/pull-cloud',
  ]);

  app.use(
    '/api/workspace',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      if (isDesktopEdition() || req.auth?.isPlatformAdmin) {
        next();
        return;
      }
      if (CLOUD_LOCK_ALLOWED_WORKSPACE_PATHS.has(req.path)) {
        next();
        return;
      }
      try {
        const subscription = await getUserEffectiveSubscription(
          req.auth!.userId,
          req.auth!.organizationId,
        );
        if (!subscription.hasCloudPanelAccess) {
          res.status(402).json({
            error: 'Cloud trial or Pro plan required.',
            code: 'CLOUD_TRIAL_OR_PRO_REQUIRED',
            subscription,
          });
          return;
        }
        next();
      } catch {
        res.status(500).json({ error: 'Unable to verify cloud subscription status.' });
      }
    },
  );

  registerAuthRoutes(app);
  registerTasksRoutes(app);
  registerCrmSalesRoutes(app);
  registerInventoryRoutes(app);
  registerProjectsRoutes(app);
  registerFinanceRoutes(app);
  registerTreasuryRoutes(app);
  registerHrRoutes(app);
  registerGrowthOpsRoutes(app);
  registerWebsiteRoutes(app);
  registerPlatformMcpRoutes(app);
  registerDesktopRoutes(app);
  registerBillingRoutes(app);
  registerMediaRoutes(app);
  registerAgentRoutes(app);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (res.headersSent) {
        next(err);
        return;
      }
      const errObj = err as { type?: string; status?: number };
      if (errObj?.type === 'entity.too.large' || errObj?.status === 413) {
        res.status(413).json({ error: 'Request payload exceeds size limit.' });
        return;
      }
      if (
        errObj?.type === 'entity.parse.failed' ||
        (err instanceof SyntaxError && errObj?.status === 400)
      ) {
        res.status(400).json({ error: 'Invalid JSON request payload.' });
        return;
      }
      res.status(500).json({ error: 'Internal server error.' });
    },
  );

  const server = await new Promise<http.Server>((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });

  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    server,
    close: async () => {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
        if (typeof server.closeAllConnections === 'function') {
          server.closeAllConnections();
        }
      });
    },
  };
}

export class CookieClient {
  private cookies = new Map<string, string>();
  constructor(
    private readonly baseUrl: string,
    private readonly defaultIp = '10.99.0.1',
  ) {}

  setCookie(name: string, value: string): void {
    this.cookies.set(name, value);
  }

  clearCookies(): void {
    this.cookies.clear();
  }

  getCookieHeader(): string {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  private captureSetCookies(res: Response): void {
    const rawList =
      typeof res.headers.getSetCookie === 'function'
        ? res.headers.getSetCookie()
        : res.headers.get('set-cookie')
          ? [res.headers.get('set-cookie')!]
          : [];
    for (const raw of rawList) {
      const firstPart = raw.split(';')[0] ?? '';
      const eqIdx = firstPart.indexOf('=');
      if (eqIdx <= 0) continue;
      const name = firstPart.slice(0, eqIdx).trim();
      const value = firstPart.slice(eqIdx + 1).trim();
      if (!value || raw.toLowerCase().includes('max-age=0')) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, value);
      }
    }
  }

  async request<T = Record<string, unknown>>(
    method: string,
    urlPath: string,
    opts?: {
      body?: unknown;
      rawBody?: string;
      headers?: Record<string, string>;
      ip?: string;
    },
  ): Promise<{ status: number; data: T; headers: Headers }> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      Origin: this.baseUrl,
      'X-Forwarded-For': opts?.ip ?? this.defaultIp,
      ...(opts?.headers ?? {}),
    };
    const cookieHeader = this.getCookieHeader();
    if (cookieHeader) {
      headers.Cookie = cookieHeader;
    }

    let body: string | undefined;
    if (opts?.rawBody !== undefined) {
      headers['Content-Type'] = headers['Content-Type'] ?? 'application/json';
      body = opts.rawBody;
    } else if (opts?.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.body);
    }

    const res = await fetch(`${this.baseUrl}${urlPath}`, {
      method,
      headers,
      body,
      redirect: 'manual',
    });
    this.captureSetCookies(res);

    const text = await res.text();
    let data: unknown = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { rawText: text };
    }

    return {
      status: res.status,
      data: data as T,
      headers: res.headers,
    };
  }
}
