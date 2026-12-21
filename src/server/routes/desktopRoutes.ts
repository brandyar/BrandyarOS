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
  applyDesktopLicenseKey,
  compareSemver,
  getActiveDbDriver,
  getAppVersion,
  getDesktopCloudServerUrl,
  getDesktopConnectionMode,
  getDesktopDataDir,
  getDesktopEntitlement,
  getDesktopMaxSeats,
  getLanUrls,
  getProLanLockedModules,
  getRuntimeEdition,
  getUpdaterConfig,
  isDesktopEdition,
  isDesktopOfflineOptIn,
  isLanSharingEnabled,
  removeDesktopLicenseKey,
  setDesktopCloudServerUrl,
  setDesktopConnectionMode,
  toggleDesktopLanSharing,
} from '../edition.ts';
import {
  MIGRATION_BUNDLE_VERSION,
  applyPendingCloudMigration,
  discardPendingCloudMigration,
  exportCloudMigrationBundle,
  importCloudMigrationBundle,
  inspectPendingCloudMigration,
  pullCloudDataDirectlyToLocal,
} from '../desktopMigrationService.ts';
import {
  getStoredDesktopDownloadLinks,
  getUserEffectiveSubscription,
  normalizeSubscriptionPlan,
  normalizeSubscriptionStatus,
  recordAuditLog,
  type UserSubscriptionSummary,
} from '../platformService.ts';
import { requirePermission } from '../rbac.ts';
import { getClientIp, SERVER_PORT } from './shared.ts';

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
    `https://dl.brandyar.com/${version}`;

  const platforms: Record<string, TauriReleasePlatformArtifact> = {};
  const winSig = process.env.BRANDYAR_WIN_X64_SIG?.trim();
  if (winSig) {
    platforms['windows-x86_64'] = {
      signature: winSig,
      url: `${baseDownloadUrl}/Brandyar_${version}_x64-setup.exe`,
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
      url: `${baseDownloadUrl}/Brandyar_${version}_amd64.AppImage`,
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

let lastKnownActiveUsers = 0;

export function registerDesktopRoutes(app: express.Express): void {
  // --- Live Runtime & Desktop Edition Metadata ---
  app.get('/api/system/runtime', async (_req, res) => {
    try {
      const edition = getRuntimeEdition();
      const desktop = isDesktopEdition();
      const maxSeats = getDesktopMaxSeats();
      const dbDriver = getActiveDbDriver();
      let activeUsers = lastKnownActiveUsers;
      try {
        const usersQuery = db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.status, 'active'))
          .then((rows) => {
            lastKnownActiveUsers = rows.length;
            return rows.length;
          });
        if (dbDriver === 'pglite') {
          activeUsers = await Promise.race<number>([
            usersQuery,
            new Promise<number>((resolve) =>
              setTimeout(() => resolve(lastKnownActiveUsers), 600),
            ),
          ]);
        } else {
          activeUsers = await usersQuery;
        }
      } catch {
        activeUsers = lastKnownActiveUsers;
      }

      const desktopEntitlement = desktop ? getDesktopEntitlement(activeUsers) : null;
      const lanEnabled = isLanSharingEnabled();
      res.json({
        edition,
        isDesktop: desktop,
        appVersion: getAppVersion(),
        dbDriver,
        dataDir: desktop ? getDesktopDataDir() : null,
        port: SERVER_PORT,
        lanEnabled,
        lanUrls: desktop && lanEnabled ? getLanUrls(SERVER_PORT) : [],
        maxSeats: desktopEntitlement ? desktopEntitlement.maxSeats : maxSeats,
        activeUsers,
        desktopEntitlement,
        cloudOnlyModules: desktop ? [...CLOUD_ONLY_MODULES] : [],
        proLanLockedModules: desktop && desktopEntitlement ? getProLanLockedModules(desktopEntitlement) : [],
        connectionMode: getDesktopConnectionMode(),
        cloudServerUrl: getDesktopCloudServerUrl(),
        offlineOptIn: isDesktopOfflineOptIn(),
        hasPendingMigration: desktop
          ? inspectPendingCloudMigration().hasPending
          : false,
        updater: getUpdaterConfig(),
      });
    } catch (err) {
      console.error('Runtime info error:', err);
      res.status(500).json({ error: 'Failed to inspect runtime environment.' });
    }
  });

  // --- Desktop Offline License Status & Activation ---
  app.get(
    '/api/workspace/desktop/license',
    requireAuth,
    async (_req: AuthenticatedRequest, res) => {
      try {
        const activeRows = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.status, 'active'));
        const entitlement = getDesktopEntitlement(activeRows.length);
        res.json({ entitlement });
      } catch (err) {
        console.error('Desktop license status error:', err);
        res.status(500).json({ error: 'Failed to inspect desktop license status.' });
      }
    },
  );

  app.post(
    '/api/workspace/desktop/license',
    requireAuth,
    requirePermission('settings:manage'),
    async (req: AuthenticatedRequest, res) => {
      if (!isDesktopEdition()) {
        res.status(400).json({
          error: 'Offline license keys are only available in Brandyar Desktop edition.',
        });
        return;
      }
      const parsed = z
        .object({ licenseKey: z.string().trim().min(20).max(4000) })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please paste a valid offline license key.' });
        return;
      }
      try {
        const entitlement = applyDesktopLicenseKey(parsed.data.licenseKey);
        await recordAuditLog({
          organizationId: req.auth!.organizationId,
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorEmail: req.auth!.email,
          actorName: req.auth!.fullName,
          action: 'desktop.license.activated',
          entityType: 'desktop_license',
          entityId: entitlement.license?.licId ?? entitlement.machineId,
          afterJson: {
            tier: entitlement.tier,
            maxSeats: entitlement.maxSeats,
            expiresAt: entitlement.expiresAt,
          },
          ipAddress: getClientIp(req),
        });
        res.json({ entitlement });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to activate offline license key.',
        });
      }
    },
  );

  app.delete(
    '/api/workspace/desktop/license',
    requireAuth,
    requirePermission('settings:manage'),
    async (_req: AuthenticatedRequest, res) => {
      if (!isDesktopEdition()) {
        res.status(400).json({
          error: 'Offline license keys are only available in Brandyar Desktop edition.',
        });
        return;
      }
      try {
        const entitlement = removeDesktopLicenseKey();
        res.json({ entitlement });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to remove offline license key.',
        });
      }
    },
  );

  // --- Office LAN Sharing Toggle (Requires Pro LAN License or Grandfathered Install) ---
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
      if (parsed.data.enabled) {
        const activeRows = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.status, 'active'));
        const entitlement = getDesktopEntitlement(activeRows.length);
        if (!entitlement.lanAllowed) {
          res.status(403).json({
            error:
              'Office LAN sharing requires an active Pro (Offline) license (base 10 seats, up to 25) or Cloud. Free Solo supports 1 local user.',
            code: 'LAN_LICENSE_REQUIRED',
            entitlement,
          });
          return;
        }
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
          connectionMode: z.enum(['offline', 'online', 'lan_client']).optional(),
          offlineOptIn: z.boolean().optional(),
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
          nextMode = setDesktopConnectionMode(
            parsed.data.connectionMode,
            parsed.data.offlineOptIn ?? parsed.data.connectionMode !== 'online',
          );
        }

        res.json({
          cloudServerUrl: nextCloudUrl,
          connectionMode: nextMode,
          offlineOptIn: isDesktopOfflineOptIn(),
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

  // --- Cloud-to-Local Workspace Data Migration Bundle (Pro Online -> Offline Transfer) ---
  app.get(
    '/api/workspace/desktop/migration-bundle',
    requireAuth,
    requirePermission('settings:manage'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const bundle = await exportCloudMigrationBundle(req.auth!);
        res.setHeader('Cache-Control', 'no-store');
        res.json(bundle);
      } catch (err) {
        console.error('Export cloud migration bundle error:', err);
        res.status(500).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to export cloud workspace data.',
        });
      }
    },
  );

  app.get(
    '/api/workspace/desktop/pending-migration',
    requireAuth,
    (_req, res) => {
      if (!isDesktopEdition()) {
        res.json({ hasPending: false });
        return;
      }
      res.json(inspectPendingCloudMigration());
    },
  );

  app.post(
    '/api/workspace/desktop/apply-pending-migration',
    requireAuth,
    requirePermission('settings:manage'),
    async (req: AuthenticatedRequest, res) => {
      if (!isDesktopEdition()) {
        res.status(400).json({
          error: 'Pending cloud migration is only available in Brandyar Desktop.',
        });
        return;
      }
      try {
        const result = await applyPendingCloudMigration(
          req.auth!,
          getClientIp(req),
        );
        res.json(result);
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to import staged cloud data.',
        });
      }
    },
  );

  app.delete(
    '/api/workspace/desktop/pending-migration',
    requireAuth,
    requirePermission('settings:manage'),
    (_req, res) => {
      if (isDesktopEdition()) {
        discardPendingCloudMigration();
      }
      res.json({ discarded: true });
    },
  );

  app.post(
    '/api/workspace/desktop/import-bundle',
    requireAuth,
    requirePermission('settings:manage'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await importCloudMigrationBundle(
          req.auth!,
          req.body?.bundle ?? req.body,
          getClientIp(req),
        );
        res.json(result);
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to import workspace migration bundle.',
        });
      }
    },
  );

  // --- One-Click Local Desktop Database Backup & Restore (Desktop Offline Host Only) ---
  app.get(
    '/api/workspace/desktop/backup',
    requireAuth,
    requirePermission('settings:manage'),
    async (req: AuthenticatedRequest, res) => {
      if (!isDesktopEdition()) {
        res.status(400).json({
          error: 'Local desktop backup is only available in Brandyar Desktop edition.',
        });
        return;
      }
      try {
        const bundle = await exportCloudMigrationBundle(req.auth!);
        const totalRecords = Object.values(bundle.counts).reduce(
          (sum, n) => sum + (Number(n) || 0),
          0,
        );
        const dateStamp = new Date().toISOString().slice(0, 10);
        const filename = `brandyar-backup-${dateStamp}.json`;

        await recordAuditLog({
          organizationId: req.auth!.organizationId,
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorEmail: req.auth!.email,
          actorName: req.auth!.fullName,
          action: 'desktop.local_backup.exported',
          entityType: 'workspace',
          entityId: req.auth!.workspaceId,
          afterJson: {
            filename,
            totalRecords,
            appVersion: getAppVersion(),
          },
          ipAddress: getClientIp(req),
        });

        res.setHeader('Cache-Control', 'no-store');
        res.json({
          filename,
          appVersion: getAppVersion(),
          totalRecords,
          bundle,
        });
      } catch (err) {
        console.error('Desktop local backup export error:', err);
        res.status(500).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to create local workspace backup.',
        });
      }
    },
  );

  app.post(
    '/api/workspace/desktop/restore',
    requireAuth,
    requirePermission('settings:manage'),
    async (req: AuthenticatedRequest, res) => {
      if (!isDesktopEdition()) {
        res.status(400).json({
          error:
            'Local desktop backup restore is only available in Brandyar Desktop edition.',
        });
        return;
      }

      const restoreSchema = z.object({
        confirmOverwrite: z.literal(true),
        bundle: z.object({
          schemaVersion: z.literal(MIGRATION_BUNDLE_VERSION),
          exportedAt: z.string().max(64).optional(),
          exportedBy: z
            .object({
              email: z.string().max(255).optional(),
              fullName: z.string().max(255).optional(),
            })
            .optional(),
          workspaceMeta: z.record(z.string(), z.unknown()).optional(),
          counts: z.record(z.string(), z.number()).optional(),
          tables: z.record(
            z.string(),
            z.array(z.record(z.string(), z.unknown())),
          ),
        }),
      });

      const parsed = restoreSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error:
            'Invalid backup file or overwrite confirmation missing. Please select a valid Brandyar JSON backup file.',
        });
        return;
      }

      const totalRows = Object.values(parsed.data.bundle.tables).reduce(
        (sum, rows) => sum + rows.length,
        0,
      );
      if (totalRows > 200_000) {
        res.status(413).json({
          error: 'Backup file exceeds the maximum allowed record limit.',
        });
        return;
      }

      try {
        const result = await importCloudMigrationBundle(
          req.auth!,
          parsed.data.bundle,
          getClientIp(req),
          {
            allowDifferentEmail: true,
            auditAction: 'desktop.local_backup.restored',
          },
        );
        res.json(result);
      } catch (err) {
        console.error('Desktop local backup restore error:', err);
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to restore local workspace backup.',
        });
      }
    },
  );

  app.post(
    '/api/workspace/desktop/pull-cloud-data',
    requireAuth,
    requirePermission('settings:manage'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          password: z.string().min(1).max(128),
          cloudServerUrl: z.string().trim().min(8).max(240).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Please enter your account password to pull data from Brandyar Cloud.',
        });
        return;
      }
      try {
        const result = await pullCloudDataDirectlyToLocal(
          req.auth!,
          parsed.data.password,
          parsed.data.cloudServerUrl,
          getClientIp(req),
        );
        res.json(result);
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Unable to pull workspace data from Brandyar Cloud.',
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

  // --- Public Desktop Installer Download Links (Configurable in Platform Admin) ---
  app.get('/api/public/desktop/downloads', async (_req, res) => {
    try {
      const links = await getStoredDesktopDownloadLinks();
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.json(links);
    } catch (err) {
      console.error('Desktop downloads fetch error:', err);
      res.status(500).json({ error: 'Failed to load desktop download links.' });
    }
  });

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
        const timer = setTimeout(() => controller.abort(), 12000);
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
      } catch (err) {
        const detail =
          err instanceof Error && err.message
            ? err.message
            : 'Network error';
        res.json({
          checkedAt: new Date().toISOString(),
          currentVersion,
          latestVersion: currentVersion,
          updateAvailable: false,
          channel: updater.channel,
          endpoint: updater.endpoint,
          offline: true,
          message: `Unable to reach update server (${detail}).`,
        });
      }
    },
  );
}
