import type express from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../auth.ts';
import { requireAnyPermission } from '../rbac.ts';
import {
  deleteWorkspaceMedia,
  listWorkspaceMedia,
  readPublicMediaAsset,
  uploadWorkspaceMedia,
} from '../mediaService.ts';
import { getClientIp } from './shared.ts';

const uploadMediaSchema = z.object({
  category: z
    .enum(['logos', 'products', 'blog', 'sections', 'seo', 'general'])
    .optional(),
  fileName: z.string().max(180).optional(),
  mimeType: z.string().max(80).optional(),
  base64Content: z.string().min(8).max(12_000_000),
});

const deleteMediaSchema = z.object({
  storageKey: z.string().min(10).max(320),
});

export function registerMediaRoutes(app: express.Express): void {
  // Publicly serve uploaded organization media assets with strict content-type and security headers
  app.get(
    '/api/public/media/:orgId/:workspaceId/:category/:fileName',
    async (req, res) => {
      try {
        const asset = await readPublicMediaAsset({
          orgId: String(req.params.orgId || ''),
          workspaceId: String(req.params.workspaceId || ''),
          category: String(req.params.category || ''),
          fileName: String(req.params.fileName || ''),
        });
        if (!asset) {
          res.status(404).json({ error: 'Media asset not found.' });
          return;
        }
        res.setHeader('Content-Type', asset.mimeType);
        res.setHeader('Content-Length', String(asset.buffer.length));
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Security-Policy', "default-src 'none'");
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.send(asset.buffer);
      } catch {
        res.status(404).json({ error: 'Media asset not found.' });
      }
    },
  );

  // List uploaded media assets for the authenticated organization workspace
  app.get(
    '/api/workspace/media',
    requireAuth,
    requireAnyPermission(
      'files:read',
      'inventory:read',
      'crm:read',
      'sales:read',
      'settings:manage',
    ),
    async (req: AuthenticatedRequest, res) => {
      try {
        const category =
          typeof req.query.category === 'string'
            ? req.query.category
            : undefined;
        const result = await listWorkspaceMedia(req.auth!, category);
        res.json(result);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to load media library.';
        res.status(400).json({ error: message });
      }
    },
  );

  // Upload a validated raster image into the organization's categorized folder
  app.post(
    '/api/workspace/media/upload',
    requireAuth,
    requireAnyPermission(
      'files:write',
      'inventory:write',
      'crm:write',
      'sales:write',
      'settings:manage',
    ),
    async (req: AuthenticatedRequest, res) => {
      const parsed = uploadMediaSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid image upload payload.' });
        return;
      }
      try {
        const item = await uploadWorkspaceMedia(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json(item);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Image upload failed.';
        res.status(400).json({ error: message });
      }
    },
  );

  // Delete an uploaded image strictly inside the caller's organization workspace folder
  app.delete(
    '/api/workspace/media',
    requireAuth,
    requireAnyPermission(
      'files:write',
      'inventory:write',
      'crm:write',
      'sales:write',
      'settings:manage',
    ),
    async (req: AuthenticatedRequest, res) => {
      const parsed = deleteMediaSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid media deletion payload.' });
        return;
      }
      try {
        await deleteWorkspaceMedia(
          req.auth!,
          parsed.data.storageKey,
          getClientIp(req),
        );
        res.json({ ok: true });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to delete media asset.';
        res.status(400).json({ error: message });
      }
    },
  );
}
