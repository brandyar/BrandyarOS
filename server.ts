import 'dotenv/config';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { closePool, getPool, isDatabaseConfigured } from './src/db/index.ts';
import { ensureDatabaseSchema } from './src/db/ensureSchema.ts';
import {
  buildStorefrontSeoPayload,
  injectSeoIntoHtml,
} from './src/server/storefrontSeo.ts';
import {
  getActiveDbDriver,
  getAppVersion,
  getLanUrls,
  getRuntimeEdition,
  getServerBindHost,
  isDesktopEdition,
  isLanSharingEnabled,
  setLanToggleController,
} from './src/server/edition.ts';
import { assertProductionSessionSecret } from './src/server/sessionSecret.ts';
import { requireAuth, type AuthenticatedRequest } from './src/server/auth.ts';
import { getUserEffectiveSubscription } from './src/server/platformService.ts';
import { IS_PROD, SERVER_PORT } from './src/server/routes/shared.ts';
import { registerAuthRoutes } from './src/server/routes/authRoutes.ts';
import { registerCrmSalesRoutes } from './src/server/routes/crmSalesRoutes.ts';
import { registerInventoryRoutes } from './src/server/routes/inventoryRoutes.ts';
import { registerProjectsRoutes } from './src/server/routes/projectsRoutes.ts';
import { registerFinanceRoutes } from './src/server/routes/financeRoutes.ts';
import { registerTreasuryRoutes } from './src/server/routes/treasuryRoutes.ts';
import { registerHrRoutes } from './src/server/routes/hrRoutes.ts';
import { registerGrowthOpsRoutes } from './src/server/routes/growthOpsRoutes.ts';
import { registerWebsiteRoutes } from './src/server/routes/websiteRoutes.ts';
import { registerPlatformMcpRoutes } from './src/server/routes/platformMcpRoutes.ts';
import { registerDesktopRoutes } from './src/server/routes/desktopRoutes.ts';
import { registerBillingRoutes } from './src/server/routes/billingRoutes.ts';
import { registerMediaRoutes } from './src/server/routes/mediaRoutes.ts';
import { registerAgentRoutes } from './src/server/routes/agentRoutes.ts';
import { registerTasksRoutes } from './src/server/routes/tasksRoutes.ts';
import {
  broadcastWorkspaceChange,
  subscribeWorkspaceClient,
} from './src/server/realtimeHub.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function startServer() {
  // Fail fast in Cloud / Self-Hosted Production if SESSION_SECRET is missing or weak
  assertProductionSessionSecret();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Global HTTP security headers (iframe-safe for previews and compatible with payment redirects)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    );
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');

    const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    if (IS_PROD && (req.secure || forwardedProto === 'https')) {
      res.setHeader(
        'Strict-Transport-Security',
        'max-age=31536000; includeSubDomains',
      );
    }

    // Prevent browsers or intermediate proxies from caching private/dynamic API JSON responses
    if (
      req.path.startsWith('/api/') &&
      !req.path.startsWith('/api/public/media/')
    ) {
      res.setHeader('Cache-Control', 'no-store');
    }

    next();
  });

  // In Desktop edition, immediately enforce loopback-only access whenever LAN sharing is OFF.
  if (isDesktopEdition()) {
    app.use((req, res, next) => {
      if (isLanSharingEnabled()) {
        next();
        return;
      }
      const remote = req.socket.remoteAddress || '';
      const isLoopback =
        remote === '127.0.0.1' ||
        remote === '::1' ||
        remote === '::ffff:127.0.0.1';
      if (isLoopback) {
        next();
        return;
      }
      res.status(403).json({
        error: 'Local office network sharing is disabled on this desktop host.',
      });
    });
  }

  // Allow larger payloads strictly on file upload & desktop workspace migration import endpoints;
  // preserve raw Buffer on Stripe webhook for HMAC signature verification; keep all others capped at 1mb.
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
        req.path === '/api/workspace/desktop/restore' ||
        req.path.startsWith('/api/workspace/agent/chat')) &&
      req.method === 'POST'
    ) {
      uploadJsonParser(req, res, next);
      return;
    }
    defaultJsonParser(req, res, next);
  });

  // Healthcheck for Coolify / Docker / Tauri sidecar (live PostgreSQL or PGlite check)
  app.get('/api/health', async (_req, res) => {
    const storageDriver =
      (process.env.STORAGE_DRIVER || 'local').toLowerCase().trim() === 's3'
        ? 's3'
        : 'local';
    const edition = getRuntimeEdition();
    const dbDriver = getActiveDbDriver();
    const appVersion = getAppVersion();
    try {
      const pingPromise = getPool().query('SELECT 1');
      if (dbDriver === 'pglite') {
        const outcome = await Promise.race<'connected' | 'busy'>([
          pingPromise.then(() => 'connected' as const),
          new Promise<'busy'>((resolve) =>
            setTimeout(() => resolve('busy'), 600),
          ),
        ]);
        res.json({
          ok: true,
          status: 'healthy',
          database: outcome,
          dbDriver,
          edition,
          appVersion,
          storageDriver,
          uptimeSeconds: Math.floor(process.uptime()),
        });
        return;
      }

      await pingPromise;
      res.json({
        ok: true,
        status: 'healthy',
        database: 'connected',
        dbDriver,
        edition,
        appVersion,
        storageDriver,
        uptimeSeconds: Math.floor(process.uptime()),
      });
    } catch {
      res.status(503).json({
        ok: false,
        status: 'degraded',
        database: 'unreachable',
        dbDriver,
        edition,
        appVersion,
        storageDriver,
      });
    }
  });

  // Lazily guarantee PostgreSQL tables exist on first API call
  app.use(
    [
      '/api/i18n',
      '/api/auth',
      '/api/public',
      '/api/account',
      '/api/workspace',
      '/api/workspaces',
      '/api/platform',
      '/api/billing',
      '/api/mcp',
      '/api/system',
    ],
    async (_req, res, next) => {
      try {
        await ensureDatabaseSchema();
        next();
      } catch (err) {
        console.error('Database initialization error:', err);
        const isLocalPglite = getActiveDbDriver() === 'pglite';
        res.status(503).json({
          error: isLocalPglite
            ? 'Local desktop database failed to initialize. Please restart the app or update to the latest version.'
            : 'Unable to connect to PostgreSQL. Verify DATABASE_URL and network access in Secrets.',
        });
      }
    },
  );

  // Server-side Cloud Panel Entitlement Gate:
  // On Web/Cloud, organizations must activate their 14-day free trial or hold an active Pro/Enterprise plan
  // to access workspace data and mutations. Desktop Offline edition, Platform Admins, and data export/migration routes bypass this gate.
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
            error: subscription.trialUsed
              ? 'Your 14-day free cloud trial has ended. Upgrade to Pro or continue for free with Brandyar Desktop.'
              : 'Activate your free 14-day cloud trial or upgrade to Pro to access the cloud workspace panel.',
            code: 'CLOUD_TRIAL_OR_PRO_REQUIRED',
            subscription,
          });
          return;
        }
        next();
      } catch (err) {
        console.error('Cloud entitlement check error:', err);
        res
          .status(500)
          .json({ error: 'Unable to verify cloud subscription status.' });
      }
    },
  );

  // Real-time multi-user sync: broadcast lightweight workspace invalidation signals
  // whenever any authenticated mutation succeeds on /api/workspace/*.
  app.use('/api/workspace', (req: AuthenticatedRequest, res, next) => {
    const method = req.method.toUpperCase();
    const isMutating =
      method === 'POST' ||
      method === 'PUT' ||
      method === 'PATCH' ||
      method === 'DELETE';
    if (isMutating && req.path !== '/events') {
      res.on('finish', () => {
        if (
          res.statusCode >= 200 &&
          res.statusCode < 300 &&
          req.auth?.workspaceId
        ) {
          const segment = req.path.split('/').filter(Boolean)[0] ?? 'workspace';
          broadcastWorkspaceChange(req.auth.workspaceId, {
            actorUserId: req.auth.userId,
            resource: segment,
            method,
          });
        }
      });
    }
    next();
  });

  // Authenticated Server-Sent Events stream for live multi-user workspace sync (Cloud + LAN)
  app.get(
    '/api/workspace/events',
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      subscribeWorkspaceClient(
        req.auth!.workspaceId,
        req.auth!.userId,
        req,
        res,
      );
    },
  );

  // --- Modular Domain Route Registration ---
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

  // --- Frontend Serving (Vite Middleware in Dev / Static Dist in Prod) + Dynamic Storefront SEO Injection ---
  const tryInjectStorefrontSeo = async (
    req: express.Request,
    rawHtml: string,
  ): Promise<string> => {
    try {
      const explicitSlug =
        typeof req.query.store === 'string' ? req.query.store : undefined;
      const pageSlug =
        typeof req.query.page === 'string' ? req.query.page : undefined;
      const postSlug =
        typeof req.query.post === 'string' ? req.query.post : undefined;
      const productSlug =
        typeof req.query.product === 'string' ? req.query.product : undefined;
      const rawHost =
        (typeof req.headers['x-forwarded-host'] === 'string'
          ? req.headers['x-forwarded-host'].split(',')[0]
          : undefined) || req.headers.host;

      const seoPayload = await buildStorefrontSeoPayload({
        explicitSlug,
        pageSlug,
        postSlug,
        productSlug,
        rawHost,
        protocol: req.protocol,
        forwardedProto:
          typeof req.headers['x-forwarded-proto'] === 'string'
            ? req.headers['x-forwarded-proto']
            : undefined,
      });
      if (!seoPayload) return rawHtml;
      return injectSeoIntoHtml(rawHtml, seoPayload);
    } catch {
      return rawHtml;
    }
  };

  const distDir =
    process.env.BRANDYAR_FRONTEND_DIR?.trim() ||
    path.resolve(__dirname, 'dist');
  const hasBuiltDist = fs.existsSync(path.join(distDir, 'index.html'));

  let useViteMiddleware = !IS_PROD;
  if (IS_PROD && !hasBuiltDist && !isDesktopEdition()) {
    try {
      await import('vite');
      useViteMiddleware = true;
      console.warn(
        '[server] Production dist/index.html not found; falling back to Vite middleware.',
      );
    } catch {
      useViteMiddleware = false;
    }
  }

  if (useViteMiddleware) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.get('/', async (req, res, next) => {
      if (!req.query.store && !process.env.STOREFRONT_BASE_DOMAIN) {
        next();
        return;
      }
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        let html = fs.readFileSync(indexPath, 'utf-8');
        html = await vite.transformIndexHtml(req.originalUrl, html);
        html = await tryInjectStorefrontSeo(req, html);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(html);
      } catch (e) {
        next(e);
      }
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir, { index: false }));
    app.get('*', async (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      if (req.path.startsWith('/assets/')) {
        res.status(404).type('text/plain').send('Asset not found.');
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        try {
          const baseHtml = fs.readFileSync(indexFile, 'utf-8');
          const html = await tryInjectStorefrontSeo(req, baseHtml);
          res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).send(html);
        } catch {
          res.sendFile(indexFile);
        }
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  // Clean JSON 404 for unknown /api/* endpoints
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global Express error handler: handles malformed/oversized payloads and hides internal stack traces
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

      const errObj = err as {
        type?: string;
        status?: number;
        statusCode?: number;
        message?: string;
      };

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

      console.error('[server] Unhandled request error:', err);
      res.status(500).json({ error: 'Internal server error.' });
    },
  );

  const bindHost = getServerBindHost();
  const primaryBoundAllInterfaces = bindHost === '0.0.0.0' || bindHost === '::';
  const extraLanServers = new Map<string, http.Server>();

  const listNonLoopbackIpv4 = (): string[] => {
    const ips: string[] = [];
    const ifaces = os.networkInterfaces();
    for (const entries of Object.values(ifaces)) {
      if (!entries) continue;
      for (const info of entries) {
        if (info.family === 'IPv4' && !info.internal && info.address) {
          ips.push(info.address);
        }
      }
    }
    return Array.from(new Set(ips));
  };

  const closeExtraLanServers = async () => {
    const entries = Array.from(extraLanServers.entries());
    extraLanServers.clear();
    await Promise.all(
      entries.map(
        ([, srv]) =>
          new Promise<void>((resolve) => {
            try {
              srv.close(() => resolve());
              if (typeof srv.closeAllConnections === 'function') {
                srv.closeAllConnections();
              }
            } catch {
              resolve();
            }
          }),
      ),
    );
  };

  if (isDesktopEdition()) {
    setLanToggleController(async (enabled) => {
      if (!enabled) {
        await closeExtraLanServers();
        return {
          lanEnabled: false,
          lanUrls: [],
          liveApplied: true,
          restartRequired: false,
        };
      }

      if (primaryBoundAllInterfaces) {
        return {
          lanEnabled: true,
          lanUrls: getLanUrls(SERVER_PORT),
          liveApplied: true,
          restartRequired: false,
        };
      }

      const lanIps = listNonLoopbackIpv4();
      const boundUrls: string[] = [];
      let failedAny = false;

      for (const ip of lanIps) {
        if (extraLanServers.has(ip)) {
          boundUrls.push(`http://${ip}:${SERVER_PORT}`);
          continue;
        }
        const ok = await new Promise<boolean>((resolve) => {
          const lanSrv = http.createServer(app);
          const onError = (err: NodeJS.ErrnoException) => {
            console.warn(`[desktop-lan] Failed to bind ${ip}:${SERVER_PORT}:`, err.message);
            resolve(false);
          };
          lanSrv.once('error', onError);
          lanSrv.listen(SERVER_PORT, ip, () => {
            lanSrv.removeListener('error', onError);
            extraLanServers.set(ip, lanSrv);
            resolve(true);
          });
        });
        if (ok) {
          boundUrls.push(`http://${ip}:${SERVER_PORT}`);
        } else {
          failedAny = true;
        }
      }

      const liveApplied = boundUrls.length > 0 || lanIps.length === 0;
      return {
        lanEnabled: true,
        lanUrls: boundUrls.length > 0 ? boundUrls : getLanUrls(SERVER_PORT),
        liveApplied,
        restartRequired: !liveApplied && failedAny,
        message:
          !liveApplied && failedAny
            ? 'Saved LAN setting. Restart Brandyar Desktop to bind local network interfaces.'
            : undefined,
      };
    });
  }

  const server = app.listen(SERVER_PORT, bindHost, () => {
    console.log(
      `Brandyar server (${getRuntimeEdition()} / ${getActiveDbDriver()}) running on http://${bindHost}:${SERVER_PORT}`,
    );
    // Non-blocking schema warmup so first request is fast while tolerating DB startup delay.
    if (isDatabaseConfigured()) {
      void ensureDatabaseSchema().catch((err) => {
        console.warn(
          '[db] Initial schema warmup deferred (will retry on first API request):',
          err instanceof Error ? err.message : String(err),
        );
      });
    }
  });

  const shutdown = (signal: string) => {
    console.log(`[server] Received ${signal}, shutting down gracefully...`);
    void closeExtraLanServers();
    server.close(() => {
      void closePool()
        .catch(() => undefined)
        .finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(0), 8000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start Brandyar server:', err);
  process.exit(1);
});
