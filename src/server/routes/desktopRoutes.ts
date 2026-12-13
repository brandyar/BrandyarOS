import fs from 'node:fs';
import path from 'node:path';
import type express from 'express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { users } from '../../db/schema.ts';
import { requireAuth, type AuthenticatedRequest } from '../auth.ts';
import {
  CLOUD_ONLY_MODULES,
  compareSemver,
  getActiveDbDriver,
  getAppVersion,
  getDesktopCloudServerUrl,
  getDesktopConnectionMode,
  getDesktopDataDir,
  getDesktopMaxSeats,
  getLanUrls,
  getRuntimeEdition,
  getUpdaterConfig,
  isDesktopEdition,
  isLanSharingEnabled,
  setDesktopCloudServerUrl,
  setDesktopConnectionMode,
  toggleDesktopLanSharing,
} from '../edition.ts';
import {
  getUserEffectiveSubscription,
  normalizeSubscriptionPlan,
  normalizeSubscriptionStatus,
  type UserSubscriptionSummary,
} from '../platformService.ts';
import { requirePermission } from '../rbac.ts';
import { SERVER_PORT } from './shared.ts';

export interface TauriReleasePlatformArtifact {
  signature: string;
  url: string;
}

export interface TauriReleaseManifest {
  version: string;
  notes: string;
  pub_date: string;
  platforms: Record<string, TauriReleasePlatformArtifact>;
}

function loadDesktopReleaseManifest(): TauriReleaseManifest {
  const manifestPath = process.env.BRANDYAR_DESKTOP_MANIFEST_PATH?.trim();
  if (manifestPath) {
    try {
      const resolved = path.resolve(manifestPath);
      if (fs.existsSync(resolved)) {
        const parsed = JSON.parse(
          fs.readFileSync(resolved, 'utf-8'),
        ) as TauriReleaseManifest;
        if (parsed?.version && parsed?.platforms) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[desktop-updater] Failed to parse manifest file:', err);
    }
  }

  const inlineJson = process.env.BRANDYAR_DESKTOP_MANIFEST_JSON?.trim();
  if (inlineJson) {
    try {
      const parsed = JSON.parse(inlineJson) as TauriReleaseManifest;
      if (parsed?.version && parsed?.platforms) {
        return parsed;
      }
    } catch (err) {
      console.warn('[desktop-updater] Failed to parse manifest env JSON:', err);
    }
  }

  const version = getAppVersion();
  const baseDownloadUrl =
    process.env.BRANDYAR_DESKTOP_DOWNLOAD_BASE_URL?.trim()?.replace(/\/$/, '') ||
    'https://github.com/brandyar/brandyar-desktop/releases/latest/download';

  const platforms: Record<string, TauriReleasePlatformArtifact> = {};
  const winSig = process.env.BRANDYAR_WIN_X64_SIG?.trim();
  if (winSig) {
    platforms['windows-x86_64'] = {
      signature: winSig,
      url: `${baseDownloadUrl}/Brandyar_${version}_x64-setup.nsis.zip`,
    };
  }
  const macArmSig = process.env.BRANDYAR_MAC_ARM64_SIG?.trim();
  if (macArmSig) {
    platforms['darwin-aarch64'] = {
      signature: macArmSig,
      url: `${baseDownloadUrl}/Brandyar_aarch64.app.tar.gz`,
    };
  }
  const macX64Sig = process.env.BRANDYAR_MAC_X64_SIG?.trim();
  if (macX64Sig) {
    platforms['darwin-x86_64'] = {
      signature: macX64Sig,
      url: `${baseDownloadUrl}/Brandyar_x64.app.tar.gz`,
    };
  }
  const linuxSig = process.env.BRANDYAR_LINUX_X64_SIG?.trim();
  if (linuxSig) {
    platforms['linux-x86_64'] = {
      signature: linuxSig,
      url: `${baseDownloadUrl}/Brandyar_${version}_amd64.AppImage.tar.gz`,
    };
  }

  return {
    version,
    notes:
      process.env.BRANDYAR_DESKTOP_RELEASE_NOTES?.trim() ||
      'Brandyar Desktop stable release with offline PostgreSQL (PGlite), 3-user LAN mode, and signed automatic updates.',
    pub_date:
      process.env.BRANDYAR_DESKTOP_PUB_DATE?.trim() ||
      new Date().toISOString(),
    platforms,
  };
}

export function registerDesktopRoutes(app: express.Express): void {
  // --- Live Runtime & Desktop Edition Metadata ---
  app.get('/api/system/runtime', async (_req, res) => {
    try {
      const edition = getRuntimeEdition();
      const desktop = isDesktopEdition();
      const maxSeats = getDesktopMaxSeats();
      let activeUsers = 0;
      try {
        const activeRows = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.status, 'active'));
        activeUsers = activeRows.length;
      } catch {
        activeUsers = 0;
      }

      const lanEnabled = isLanSharingEnabled();
      res.json({
        edition,
        isDesktop: desktop,
        appVersion: getAppVersion(),
        dbDriver: getActiveDbDriver(),
        dataDir: desktop ? getDesktopDataDir() : null,
        port: SERVER_PORT,
        lanEnabled,
        lanUrls: desktop && lanEnabled ? getLanUrls(SERVER_PORT) : [],
        maxSeats,
        activeUsers,
        cloudOnlyModules: desktop ? [...CLOUD_ONLY_MODULES] : [],
        connectionMode: getDesktopConnectionMode(),
        cloudServerUrl: getDesktopCloudServerUrl(),
        updater: getUpdaterConfig(),
      });
    } catch (err) {
      console.error('Runtime info error:', err);
      res.status(500).json({ error: 'Failed to inspect runtime environment.' });
    }
  });

  // --- Live 3-User Local Office LAN Sharing Toggle (Desktop Mode) ---
  app.post(
    '/api/workspace/desktop/lan',
    requireAuth,
    requirePermission('settings:manage'),
    async (req: AuthenticatedRequest, res) => {
      if (!isDesktopEdition()) {
        res.status(400).json({
          error: 'LAN sharing toggle is only available in Brandyar Desktop edition.',
        });
        return;
      }
      const parsed = z.object({ enabled: z.boolean() }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid LAN toggle payload.' });
        return;
      }
      try {
        const result = await toggleDesktopLanSharing(
          parsed.data.enabled,
          SERVER_PORT,
        );
        res.json(result);
      } catch (err) {
        console.error('Desktop LAN toggle error:', err);
        res.status(500).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to update LAN sharing setting.',
        });
      }
    },
  );

  // --- Desktop Cloud Server URL & Connection Mode Configuration ---
  app.post(
    '/api/workspace/desktop/cloud-config',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          cloudServerUrl: z.string().trim().min(8).max(240).optional(),
          connectionMode: z.enum(['offline', 'online']).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid desktop cloud configuration.' });
        return;
      }

      try {
        let nextCloudUrl = getDesktopCloudServerUrl();
        if (parsed.data.cloudServerUrl) {
          nextCloudUrl = setDesktopCloudServerUrl(parsed.data.cloudServerUrl);
        }

        let nextMode = getDesktopConnectionMode();
        if (parsed.data.connectionMode) {
          if (parsed.data.connectionMode === 'online') {
            const sub = await getUserEffectiveSubscription(
              req.auth!.userId,
              req.auth!.organizationId,
            );
            if (!sub.canUseDesktopOnline) {
              res.status(403).json({
                error:
                  'Online Cloud mode in Desktop requires an active Pro or Enterprise subscription.',
              });
              return;
            }
          }
          nextMode = setDesktopConnectionMode(parsed.data.connectionMode);
        }

        res.json({
          cloudServerUrl: nextCloudUrl,
          connectionMode: nextMode,
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to save desktop cloud configuration.',
        });
      }
    },
  );

  // --- Sync User Subscription Entitlement from Central Cloud Server ---
  app.post(
    '/api/workspace/desktop/sync-entitlement',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          password: z.string().min(1).max(128),
          cloudServerUrl: z.string().trim().min(8).max(240).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Please enter your account password to verify with the central server.',
        });
        return;
      }

      let cloudUrl: string;
      try {
        cloudUrl = parsed.data.cloudServerUrl
          ? setDesktopCloudServerUrl(parsed.data.cloudServerUrl)
          : getDesktopCloudServerUrl();
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error ? err.message : 'Invalid central server URL.',
        });
        return;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      try {
        const upstream = await fetch(
          `${cloudUrl}/api/public/desktop/verify-account`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify({
              email: req.auth!.email,
              password: parsed.data.password,
            }),
            signal: controller.signal,
          },
        ).finally(() => clearTimeout(timer));

        const data = (await upstream.json().catch(() => ({}))) as {
          verified?: boolean;
          error?: string;
          user?: { subscription?: UserSubscriptionSummary };
        };

        if (!upstream.ok || !data.verified || !data.user?.subscription) {
          res.status(upstream.status === 401 || upstream.status === 403 ? upstream.status : 502).json({
            error:
              data.error ||
              'Could not verify your account with the central server.',
          });
          return;
        }

        const remoteSub = data.user.subscription;
        await db
          .update(users)
          .set({
            subscriptionPlan: normalizeSubscriptionPlan(remoteSub.plan),
            subscriptionStatus: normalizeSubscriptionStatus(remoteSub.status),
            subscriptionExpiresAt: remoteSub.expiresAt
              ? new Date(remoteSub.expiresAt)
              : null,
            desktopOnlineAccess: Boolean(
              remoteSub.desktopOnlineAccess || remoteSub.canUseDesktopOnline,
            ),
            lastDesktopSyncAt: new Date(),
          })
          .where(eq(users.id, req.auth!.userId));

        const updatedSub = await getUserEffectiveSubscription(
          req.auth!.userId,
          req.auth!.organizationId,
        );

        res.json({
          synced: true,
          cloudServerUrl: cloudUrl,
          subscription: updatedSub,
        });
      } catch {
        res.status(503).json({
          error:
            'Unable to reach the central Brandyar server. Check your internet connection and server address.',
        });
      }
    },
  );

  // --- Tauri v2 Static Auto-Updater Manifest (latest.json) ---
  app.get('/api/public/desktop/latest.json', (_req, res) => {
    const manifest = loadDesktopReleaseManifest();
    res.setHeader('Cache-Control', 'public, max-age=120');
    res.json(manifest);
  });

  // --- Tauri v2 Dynamic Auto-Updater Endpoint ---
  // Configured in tauri.conf.json as: https://your-host/api/public/desktop/releases/{{target}}/{{arch}}/{{current_version}}
  app.get(
    '/api/public/desktop/releases/:target/:arch/:currentVersion',
    (req, res) => {
      const target = String(req.params.target || '').toLowerCase().trim();
      const arch = String(req.params.arch || '').toLowerCase().trim();
      const currentVersion = String(req.params.currentVersion || '').trim();
      const manifest = loadDesktopReleaseManifest();

      const platformKey = `${target}-${arch}`;
      const artifact = manifest.platforms[platformKey];

      if (!artifact || !artifact.url || !artifact.signature) {
        res.status(204).end();
        return;
      }

      if (compareSemver(manifest.version, currentVersion) <= 0) {
        res.status(204).end();
        return;
      }

      res.setHeader('Cache-Control', 'public, max-age=120');
      res.json({
        version: manifest.version,
        notes: manifest.notes,
        pub_date: manifest.pub_date,
        url: artifact.url,
        signature: artifact.signature,
      });
    },
  );

  // --- In-App Update Checker (CORS-safe server proxy for Desktop / Settings UI) ---
  app.post(
    '/api/workspace/desktop/check-update',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      const currentVersion =
        typeof req.body?.currentVersion === 'string' &&
        req.body.currentVersion.trim().length > 0
          ? req.body.currentVersion.trim()
          : getAppVersion();
      const updater = getUpdaterConfig();

      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        const upstream = await fetch(updater.endpoint, {
          headers: {
            Accept: 'application/json',
            'User-Agent': `BrandyarDesktop/${currentVersion}`,
          },
          signal: controller.signal,
        }).finally(() => clearTimeout(timer));

        if (!upstream.ok) {
          res.json({
            checkedAt: new Date().toISOString(),
            currentVersion,
            latestVersion: currentVersion,
            updateAvailable: false,
            channel: updater.channel,
            endpoint: updater.endpoint,
            offline: true,
            message: `Update server returned HTTP ${upstream.status}.`,
          });
          return;
        }

        const manifest = (await upstream.json()) as Partial<TauriReleaseManifest>;
        const latestVersion = manifest.version || currentVersion;
        const updateAvailable = compareSemver(latestVersion, currentVersion) > 0;

        res.json({
          checkedAt: new Date().toISOString(),
          currentVersion,
          latestVersion,
          updateAvailable,
          notes: manifest.notes || '',
          pubDate: manifest.pub_date || null,
          platforms: Object.keys(manifest.platforms || {}),
          channel: updater.channel,
          endpoint: updater.endpoint,
          offline: false,
        });
      } catch {
        res.json({
          checkedAt: new Date().toISOString(),
          currentVersion,
          latestVersion: currentVersion,
          updateAvailable: false,
          channel: updater.channel,
          endpoint: updater.endpoint,
          offline: true,
          message: 'Unable to reach update server (offline or unreachable).',
        });
      }
    },
  );
}
