import type express from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../auth.ts';
import { requireAnyPermission, requirePermission } from '../rbac.ts';
import {
  generateStorefrontRobotsTxt,
  generateStorefrontSitemapXml,
} from '../storefrontSeo.ts';
import {
  acceptPublicPortalQuote,
  applyStoreThemeRecord,
  checkoutPublicStorefront,
  completePublicSandboxTransaction,
  createStoreBlogPostRecord,
  createStorePageRecord,
  deleteStoreBlogPostRecord,
  deleteStorePageRecord,
  deleteStoreProductReviewRecord,
  getPublicCustomerPortalByToken,
  getPublicSandboxTransaction,
  getPublicStorefrontBySlug,
  getWebsiteStudioOverview,
  handlePublicPaymentCallback,
  issueCustomerPortalTokenRecord,
  moderateStoreProductReviewRecord,
  resolveStorefrontByHost,
  revokeCustomerPortalTokenRecord,
  saveStorePageSections,
  submitPublicProductReview,
  submitPublicStoreInquiry,
  updateCatalogStorefrontItem,
  updateStoreBlogPostRecord,
  updateStoreConfigRecord,
  updateStoreShippingMethodsRecord,
  upsertStorePaymentGatewayRecord,
  verifyStoreCustomDomain,
} from '../websiteService.ts';
import { getWorkspaceState } from '../workspaceService.ts';
import { isDesktopEdition } from '../edition.ts';
import { getClientIp, inviteRateLimit } from './shared.ts';

const storeThemeIdSchema = z.enum([
  'minimal_apple',
  'modern_retail',
  'b2b_catalog',
  'luxury_atelier',
  'organic_artisan',
]);

const storeButtonStyleSchema = z.enum(['pill', 'rounded', 'sharp']);

const storeConfigPatchSchema = z.object({
  slug: z.string().trim().min(2).max(60).optional(),
  customDomain: z.string().trim().max(180).nullable().optional(),
  enabled: z.boolean().optional(),
  themeId: storeThemeIdSchema.optional(),
  brandNameFa: z.string().trim().min(1).max(160).optional(),
  brandNameEn: z.string().trim().min(1).max(160).optional(),
  taglineFa: z.string().trim().max(240).optional(),
  taglineEn: z.string().trim().max(240).optional(),
  logoUrl: z.string().trim().max(600).nullable().optional(),
  accentColor: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  buttonStyle: storeButtonStyleSchema.optional(),
  announcementFa: z.string().trim().max(240).optional(),
  announcementEn: z.string().trim().max(240).optional(),
  contactPhone: z.string().trim().max(60).nullable().optional(),
  contactEmail: z.string().trim().max(160).nullable().optional(),
  contactAddressFa: z.string().trim().max(320).optional(),
  contactAddressEn: z.string().trim().max(320).optional(),
  seoTitleFa: z.string().trim().max(160).optional(),
  seoTitleEn: z.string().trim().max(160).optional(),
  seoDescriptionFa: z.string().trim().max(320).optional(),
  seoDescriptionEn: z.string().trim().max(320).optional(),
  seoOgImageUrl: z.string().trim().max(600).nullable().optional(),
  robotsDisallow: z.boolean().optional(),
  enableCod: z.boolean().optional(),
  enableOnlineQuoteAccept: z.boolean().optional(),
});

const storeSectionBlockSchema = z.object({
  id: z.string().trim().min(1).max(80),
  type: z.enum([
    'hero',
    'categories',
    'featured_products',
    'promo_strip',
    'trust_badges',
    'testimonials',
    'faq',
    'rich_text',
    'lead_form',
    'blog_posts',
  ]),
  visible: z.boolean(),
  settings: z.record(z.string(), z.unknown()).default({}),
});

const blogPostInputSchema = z.object({
  titleFa: z.string().trim().min(1).max(180),
  titleEn: z.string().trim().min(1).max(180),
  slug: z.string().trim().min(2).max(80),
  excerptFa: z.string().trim().max(400).optional(),
  excerptEn: z.string().trim().max(400).optional(),
  bodyFa: z.string().trim().max(25_000).optional(),
  bodyEn: z.string().trim().max(25_000).optional(),
  coverImageUrl: z.string().trim().max(600).nullable().optional(),
  categoryFa: z.string().trim().max(80).optional(),
  categoryEn: z.string().trim().max(80).optional(),
  authorName: z.string().trim().max(120).optional(),
  published: z.boolean().optional(),
  seoTitleFa: z.string().trim().max(160).optional(),
  seoTitleEn: z.string().trim().max(160).optional(),
  seoDescriptionFa: z.string().trim().max(320).optional(),
  seoDescriptionEn: z.string().trim().max(320).optional(),
});

export function registerWebsiteRoutes(app: express.Express) {
  // --- Public Host-Header Multi-Tenant Routing & Storefront APIs ---
  app.get('/api/public/resolve-host', async (req, res) => {
    try {
      const rawHost =
        (typeof req.headers['x-forwarded-host'] === 'string'
          ? req.headers['x-forwarded-host'].split(',')[0]
          : undefined) || req.headers.host;
      const result = await resolveStorefrontByHost(rawHost);
      res.json(result);
    } catch {
      res.json({ matched: false, mode: 'app' });
    }
  });

  app.get('/api/public/store/:slug', inviteRateLimit, async (req, res) => {
    try {
      const payload = await getPublicStorefrontBySlug(String(req.params.slug));
      res.json(payload);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Storefront not found or offline.';
      res.status(404).json({ error: msg });
    }
  });

  app.post('/api/public/store/:slug/inquiry', inviteRateLimit, async (req, res) => {
    const parsed = z
      .object({
        formSlug: z.string().trim().max(80).optional(),
        name: z.string().trim().min(2).max(140),
        company: z.string().trim().max(140).optional(),
        email: z.string().trim().email().max(180).optional().or(z.literal('')),
        phone: z.string().trim().min(5).max(40),
        notes: z.string().trim().max(1000).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete your name and phone number.' });
      return;
    }
    try {
      const result = await submitPublicStoreInquiry(String(req.params.slug), {
        ...parsed.data,
        email: parsed.data.email || undefined,
      });
      res.status(201).json(result);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to submit storefront inquiry.';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/public/store/:slug/reviews', inviteRateLimit, async (req, res) => {
    const parsed = z
      .object({
        catalogItemId: z.string().trim().min(1).max(80),
        authorName: z.string().trim().min(2).max(120),
        authorEmail: z.string().trim().email().max(180).optional().or(z.literal('')),
        rating: z.number().int().min(1).max(5),
        title: z.string().trim().max(140).optional(),
        comment: z.string().trim().min(3).max(1500),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete your name, rating (1-5), and review comment.' });
      return;
    }
    try {
      const result = await submitPublicProductReview(String(req.params.slug), {
        ...parsed.data,
        authorEmail: parsed.data.authorEmail || undefined,
      });
      res.status(201).json(result);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to submit product review.';
      res.status(400).json({ error: msg });
    }
  });

  app.get('/sitemap.xml', async (req, res) => {
    try {
      const rawHost =
        (typeof req.headers['x-forwarded-host'] === 'string'
          ? req.headers['x-forwarded-host'].split(',')[0]
          : undefined) || req.headers.host;
      const explicitSlug =
        typeof req.query.store === 'string' ? req.query.store : undefined;
      const xml = await generateStorefrontSitemapXml({
        explicitSlug,
        rawHost,
        protocol: req.protocol,
        forwardedProto:
          typeof req.headers['x-forwarded-proto'] === 'string'
            ? req.headers['x-forwarded-proto']
            : undefined,
      });
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.send(xml);
    } catch {
      res.status(500).type('text/plain').send('Unable to generate sitemap.');
    }
  });

  app.get('/robots.txt', async (req, res) => {
    try {
      const rawHost =
        (typeof req.headers['x-forwarded-host'] === 'string'
          ? req.headers['x-forwarded-host'].split(',')[0]
          : undefined) || req.headers.host;
      const explicitSlug =
        typeof req.query.store === 'string' ? req.query.store : undefined;
      const txt = await generateStorefrontRobotsTxt({
        explicitSlug,
        rawHost,
        protocol: req.protocol,
        forwardedProto:
          typeof req.headers['x-forwarded-proto'] === 'string'
            ? req.headers['x-forwarded-proto']
            : undefined,
      });
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.send(txt);
    } catch {
      res.status(200).type('text/plain').send('User-agent: *\nAllow: /\nDisallow: /api/\n');
    }
  });

  app.post('/api/public/store/:slug/checkout', inviteRateLimit, async (req, res) => {
    const parsed = z
      .object({
        customerName: z.string().trim().min(2).max(140),
        email: z.string().trim().email().max(180).optional().or(z.literal('')),
        customerEmail: z.string().trim().email().max(180).optional().or(z.literal('')),
        phone: z.string().trim().min(5).max(40).optional(),
        customerPhone: z.string().trim().min(5).max(40).optional(),
        companyName: z.string().trim().max(140).optional(),
        city: z.string().trim().max(80).optional(),
        address: z.string().trim().max(400).optional(),
        shippingAddress: z.string().trim().max(400).optional(),
        note: z.string().trim().max(500).optional(),
        shippingMethodId: z.string().trim().max(60).optional(),
        paymentMethod: z.enum(['cod', 'zarinpal', 'zibal', 'stripe']).optional(),
        items: z
          .array(
            z.object({
              itemId: z.string().trim().min(1).max(80),
              variantId: z.string().trim().min(1).max(80).nullable().optional(),
              quantity: z.number().int().min(1).max(999).optional(),
              qty: z.number().int().min(1).max(999).optional(),
            }),
          )
          .min(1)
          .max(30),
      })
      .safeParse(req.body);

    const resolvedPhone = parsed.success
      ? (parsed.data.customerPhone || parsed.data.phone || '').trim()
      : '';
    if (!parsed.success || resolvedPhone.length < 5) {
      res.status(400).json({ error: 'Please complete your contact details and cart items.' });
      return;
    }

    const rawProto =
      (typeof req.headers['x-forwarded-proto'] === 'string'
        ? req.headers['x-forwarded-proto'].split(',')[0]
        : req.protocol) || 'https';
    const rawHost =
      (typeof req.headers['x-forwarded-host'] === 'string'
        ? req.headers['x-forwarded-host'].split(',')[0]
        : req.headers.host) || 'localhost:3000';
    const appBaseUrl =
      process.env.APP_URL?.trim() || `${rawProto.trim()}://${rawHost.trim()}`;

    try {
      const result = await checkoutPublicStorefront(
        String(req.params.slug),
        {
          customerName: parsed.data.customerName,
          email: (parsed.data.customerEmail || parsed.data.email || '').trim() || undefined,
          phone: resolvedPhone,
          companyName: parsed.data.companyName,
          city: parsed.data.city,
          address: parsed.data.shippingAddress || parsed.data.address,
          note: parsed.data.note,
          shippingMethodId: parsed.data.shippingMethodId,
          paymentMethod: parsed.data.paymentMethod,
          items: parsed.data.items.map((it) => ({
            itemId: it.itemId,
            variantId: it.variantId ?? null,
            quantity: it.quantity ?? it.qty ?? 1,
          })),
        },
        appBaseUrl,
      );
      res.status(201).json(result);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to complete storefront order.';
      res.status(400).json({ error: msg });
    }
  });

  app.get('/api/public/payments/callback/:provider', inviteRateLimit, async (req, res) => {
    const providerParsed = z
      .enum(['zarinpal', 'zibal', 'stripe'])
      .safeParse(req.params.provider);
    if (!providerParsed.success) {
      res.redirect('/?paymentStatus=failed');
      return;
    }
    try {
      const result = await handlePublicPaymentCallback(providerParsed.data, {
        txId: typeof req.query.txId === 'string' ? req.query.txId : undefined,
        Authority: typeof req.query.Authority === 'string' ? req.query.Authority : undefined,
        Status: typeof req.query.Status === 'string' ? req.query.Status : undefined,
        trackId: typeof req.query.trackId === 'string' ? req.query.trackId : undefined,
        success: typeof req.query.success === 'string' ? req.query.success : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
        session_id: typeof req.query.session_id === 'string' ? req.query.session_id : undefined,
      });
      res.redirect(result.redirectUrl);
    } catch {
      res.redirect('/?paymentStatus=failed');
    }
  });

  app.get('/api/public/payments/sandbox/:txId', inviteRateLimit, async (req, res) => {
    try {
      const info = await getPublicSandboxTransaction(String(req.params.txId));
      res.json(info);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sandbox payment session not found.';
      res.status(404).json({ error: msg });
    }
  });

  app.post('/api/public/payments/sandbox/:txId/complete', inviteRateLimit, async (req, res) => {
    const parsed = z.object({ action: z.enum(['approve', 'cancel']) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid sandbox payment action.' });
      return;
    }
    try {
      const result = await completePublicSandboxTransaction(
        String(req.params.txId),
        parsed.data.action,
      );
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to complete sandbox payment.';
      res.status(400).json({ error: msg });
    }
  });

  app.get('/api/public/portal/:token', inviteRateLimit, async (req, res) => {
    try {
      const portal = await getPublicCustomerPortalByToken(String(req.params.token));
      res.json(portal);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Customer portal link is invalid or expired.';
      res.status(404).json({ error: msg });
    }
  });

  app.post('/api/public/portal/:token/quotes/:quoteId/accept', inviteRateLimit, async (req, res) => {
    try {
      const portal = await acceptPublicPortalQuote(
        String(req.params.token),
        String(req.params.quoteId),
      );
      res.json(portal);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to accept quote online.';
      res.status(400).json({ error: msg });
    }
  });

  // --- Workspace Website Studio, Storefront Builder & Customer Portal ---
  app.use('/api/workspace/website', (_req, res, next) => {
    if (isDesktopEdition()) {
      res.status(403).json({
        error:
          'Website & Online Storefront requires Brandyar Cloud / Pro edition.',
        code: 'CLOUD_EDITION_REQUIRED',
      });
      return;
    }
    next();
  });

  app.get(
    '/api/workspace/website/overview',
    requireAuth,
    requireAnyPermission(
      'settings:manage',
      'sales:write',
      'inventory:write',
      'crm:write',
      'sales:read',
      'inventory:read',
      'crm:read',
    ),
    async (req: AuthenticatedRequest, res) => {
      try {
        const overview = await getWebsiteStudioOverview(req.auth!);
        res.json(overview);
      } catch (err) {
        console.error('Website overview error:', err);
        res.status(500).json({ error: 'Failed to load website studio overview.' });
      }
    },
  );

  app.patch(
    '/api/workspace/website/config',
    requireAuth,
    requireAnyPermission('settings:manage', 'sales:write', 'inventory:write', 'crm:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = storeConfigPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid storefront settings payload.' });
        return;
      }
      try {
        const overview = await updateStoreConfigRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update storefront settings.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/website/domain/verify',
    requireAuth,
    requireAnyPermission('settings:manage', 'sales:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await verifyStoreCustomDomain(req.auth!, getClientIp(req));
        res.json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to verify custom domain DNS.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.put(
    '/api/workspace/website/shipping',
    requireAuth,
    requireAnyPermission('settings:manage', 'sales:write', 'inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          methods: z
            .array(
              z.object({
                id: z.string().trim().max(48).optional(),
                nameFa: z.string().trim().min(1).max(120),
                nameEn: z.string().trim().min(1).max(120),
                descriptionFa: z.string().trim().max(240).optional(),
                descriptionEn: z.string().trim().max(240).optional(),
                feeUsd: z.number().min(0).max(1_000_000),
                freeOverUsd: z.number().min(0).max(10_000_000).nullable().optional(),
                estimatedDays: z.string().trim().max(32).optional(),
                enabled: z.boolean(),
              }),
            )
            .min(1)
            .max(12),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid shipping methods payload.' });
        return;
      }
      try {
        const overview = await updateStoreShippingMethodsRecord(
          req.auth!,
          parsed.data.methods,
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to save shipping methods.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.put(
    '/api/workspace/website/payment-gateways/:provider',
    requireAuth,
    requirePermission('settings:manage'),
    async (req: AuthenticatedRequest, res) => {
      const providerParsed = z
        .enum(['zarinpal', 'zibal', 'stripe'])
        .safeParse(req.params.provider);
      const bodyParsed = z
        .object({
          enabled: z.boolean().optional(),
          sandbox: z.boolean().optional(),
          labelFa: z.string().trim().min(1).max(120).optional(),
          labelEn: z.string().trim().min(1).max(120).optional(),
          merchantId: z.string().trim().max(200).nullable().optional(),
          secretKey: z.string().trim().max(300).nullable().optional(),
        })
        .safeParse(req.body);

      if (!providerParsed.success || !bodyParsed.success) {
        res.status(400).json({ error: 'Invalid payment gateway configuration.' });
        return;
      }
      try {
        const overview = await upsertStorePaymentGatewayRecord(
          req.auth!,
          providerParsed.data,
          bodyParsed.data,
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to save payment gateway settings.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/website/theme',
    requireAuth,
    requireAnyPermission('settings:manage', 'sales:write', 'inventory:write', 'crm:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z.object({ themeId: storeThemeIdSchema }).safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid theme selection.' });
        return;
      }
      try {
        const overview = await applyStoreThemeRecord(
          req.auth!,
          parsed.data.themeId,
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to apply storefront theme.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/website/pages',
    requireAuth,
    requireAnyPermission('settings:manage', 'sales:write', 'inventory:write', 'crm:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          titleFa: z.string().trim().min(1).max(160),
          titleEn: z.string().trim().min(1).max(160),
          slug: z.string().trim().min(2).max(60),
          preset: z.enum(['about', 'contact', 'landing', 'terms']).optional(),
          showInNav: z.boolean().optional(),
          published: z.boolean().optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid store page details.' });
        return;
      }
      try {
        const result = await createStorePageRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create store page.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.put(
    '/api/workspace/website/pages/:pageId',
    requireAuth,
    requireAnyPermission('settings:manage', 'sales:write', 'inventory:write', 'crm:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          titleFa: z.string().trim().min(1).max(160).optional(),
          titleEn: z.string().trim().min(1).max(160).optional(),
          slug: z.string().trim().min(2).max(60).optional(),
          published: z.boolean().optional(),
          showInNav: z.boolean().optional(),
          seoTitleFa: z.string().trim().max(160).optional(),
          seoTitleEn: z.string().trim().max(160).optional(),
          seoDescriptionFa: z.string().trim().max(320).optional(),
          seoDescriptionEn: z.string().trim().max(320).optional(),
          sections: z.array(storeSectionBlockSchema).max(24),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid store page sections payload.' });
        return;
      }
      try {
        const overview = await saveStorePageSections(
          req.auth!,
          String(req.params.pageId),
          parsed.data,
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to save store page layout.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/website/pages/:pageId',
    requireAuth,
    requireAnyPermission('settings:manage', 'sales:write', 'inventory:write', 'crm:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const overview = await deleteStorePageRecord(
          req.auth!,
          String(req.params.pageId),
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to delete store page.';
        res.status(400).json({ error: msg });
      }
    },
  );

  // --- Store Blog Articles & Product Reviews Moderation ---
  app.post(
    '/api/workspace/website/blog',
    requireAuth,
    requireAnyPermission('settings:manage', 'sales:write', 'crm:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = blogPostInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid blog article payload.' });
        return;
      }
      try {
        const overview = await createStoreBlogPostRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json(overview);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to create article.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.put(
    '/api/workspace/website/blog/:postId',
    requireAuth,
    requireAnyPermission('settings:manage', 'sales:write', 'crm:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = blogPostInputSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid blog article update payload.' });
        return;
      }
      try {
        const overview = await updateStoreBlogPostRecord(
          req.auth!,
          String(req.params.postId),
          parsed.data,
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to update article.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/website/blog/:postId',
    requireAuth,
    requireAnyPermission('settings:manage', 'sales:write', 'crm:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const overview = await deleteStoreBlogPostRecord(
          req.auth!,
          String(req.params.postId),
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete article.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/website/reviews/:reviewId',
    requireAuth,
    requireAnyPermission('settings:manage', 'sales:write', 'crm:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          status: z.enum(['pending', 'approved', 'rejected']).optional(),
          replyText: z.string().trim().max(1000).nullable().optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid review moderation payload.' });
        return;
      }
      try {
        const overview = await moderateStoreProductReviewRecord(
          req.auth!,
          String(req.params.reviewId),
          parsed.data,
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to update review.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/website/reviews/:reviewId',
    requireAuth,
    requireAnyPermission('settings:manage', 'sales:write', 'crm:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const overview = await deleteStoreProductReviewRecord(
          req.auth!,
          String(req.params.reviewId),
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete review.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/website/catalog/:itemId',
    requireAuth,
    requireAnyPermission('inventory:write', 'sales:write', 'settings:manage'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          categoryId: z.string().trim().max(80).nullable().optional(),
          isPublished: z.boolean().optional(),
          isFeatured: z.boolean().optional(),
          compareAtPriceUsd: z.number().min(0).max(10_000_000).nullable().optional(),
          storeDescriptionFa: z.string().trim().max(2000).nullable().optional(),
          storeDescriptionEn: z.string().trim().max(2000).nullable().optional(),
          storeSlug: z.string().trim().max(80).nullable().optional(),
          seoTitleFa: z.string().trim().max(160).nullable().optional(),
          seoTitleEn: z.string().trim().max(160).nullable().optional(),
          seoDescriptionFa: z.string().trim().max(320).nullable().optional(),
          seoDescriptionEn: z.string().trim().max(320).nullable().optional(),
          imageUrl: z.string().trim().max(600).nullable().optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid catalog storefront update payload.' });
        return;
      }
      try {
        const overview = await updateCatalogStorefrontItem(
          req.auth!,
          String(req.params.itemId),
          parsed.data,
          getClientIp(req),
        );
        const state = await getWorkspaceState(req.auth!.workspaceId);
        res.json({ overview, state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update storefront product.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/website/portal-tokens',
    requireAuth,
    requireAnyPermission('crm:write', 'sales:write', 'settings:manage'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          partyId: z.string().trim().min(1).max(80),
          label: z.string().trim().max(160).optional(),
          expiryDays: z.number().int().min(1).max(365).nullable().optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid customer portal link request.' });
        return;
      }
      try {
        const result = await issueCustomerPortalTokenRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create customer portal link.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/website/portal-tokens/:tokenId/revoke',
    requireAuth,
    requireAnyPermission('crm:write', 'sales:write', 'settings:manage'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const overview = await revokeCustomerPortalTokenRecord(
          req.auth!,
          String(req.params.tokenId),
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to revoke customer portal link.';
        res.status(400).json({ error: msg });
      }
    },
  );
}
