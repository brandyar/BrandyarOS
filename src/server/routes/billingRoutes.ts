import type express from 'express';
import { z } from 'zod';
import {
  requireAuth,
  requirePlatformAdmin,
  type AuthenticatedRequest,
} from '../auth.ts';
import { requirePermission } from '../rbac.ts';
import {
  activateOrganizationCloudTrial,
  completeSandboxSubscriptionPayment,
  createStripeBillingPortalSession,
  createSubscriptionPlan,
  deleteSubscriptionPlan,
  getBillingCatalogForUser,
  handlePayPalSubscriptionWebhook,
  handleStripeSubscriptionWebhook,
  initiateSubscriptionCheckout,
  inspectSandboxSubscriptionPayment,
  issueAdminDesktopLicense,
  listAllDesktopLicensesForAdmin,
  listDesktopLicensesForUser,
  listPlatformBillingPayments,
  listPlatformPaymentGateways,
  listSubscriptionPlans,
  testPlatformStripeGateway,
  updatePlatformPaymentGateway,
  updateSubscriptionPlan,
  verifySubscriptionGatewayCallback,
  type PlatformPaymentProvider,
} from '../platformBillingService.ts';
import { isPersistentLicenseSigningConfigured } from '../desktopLicenseService.ts';
import { getClientIp, getOriginUrl } from './shared.ts';

const planBodySchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[a-z0-9-]+$/i)
    .optional(),
  tier: z.enum(['free', 'pro', 'enterprise']),
  nameFa: z.string().trim().min(2).max(120),
  nameEn: z.string().trim().min(2).max(120),
  descriptionFa: z.string().max(400).optional(),
  descriptionEn: z.string().max(400).optional(),
  badgeFa: z.string().max(60).nullable().optional(),
  badgeEn: z.string().max(60).nullable().optional(),
  priceMonthlyIrt: z.number().int().min(0).max(5_000_000_000),
  priceAnnualIrt: z.number().int().min(0).max(50_000_000_000),
  priceMonthlyUsdCents: z.number().int().min(0).max(10_000_000),
  priceAnnualUsdCents: z.number().int().min(0).max(100_000_000),
  priceMonthlyEurCents: z.number().int().min(0).max(10_000_000),
  priceAnnualEurCents: z.number().int().min(0).max(100_000_000),
  includedSeats: z.number().int().min(1).max(10000).optional(),
  extraSeatMonthlyIrt: z.number().int().min(0).max(5_000_000_000).optional(),
  extraSeatAnnualIrt: z.number().int().min(0).max(50_000_000_000).optional(),
  extraSeatMonthlyUsdCents: z.number().int().min(0).max(10_000_000).optional(),
  extraSeatAnnualUsdCents: z.number().int().min(0).max(100_000_000).optional(),
  extraSeatMonthlyEurCents: z.number().int().min(0).max(10_000_000).optional(),
  extraSeatAnnualEurCents: z.number().int().min(0).max(100_000_000).optional(),
  maxSeats: z.number().int().min(1).max(10000),
  allowsDesktopOnline: z.boolean(),
  allowsCloudSync: z.boolean(),
  allowsStorefront: z.boolean(),
  trialDays: z.number().int().min(0).max(365),
  featuresFa: z.array(z.string().max(180)).max(20),
  featuresEn: z.array(z.string().max(180)).max(20),
  isActive: z.boolean(),
  isFeatured: z.boolean(),
  sortOrder: z.number().int().min(0).max(1000),
});

const planPatchSchema = planBodySchema.partial();

const gatewayPatchSchema = z.object({
  enabled: z.boolean().optional(),
  sandbox: z.boolean().optional(),
  labelFa: z.string().trim().min(2).max(120).optional(),
  labelEn: z.string().trim().min(2).max(120).optional(),
  merchantId: z.string().max(240).nullable().optional(),
  secretKey: z.string().max(400).nullable().optional(),
  webhookSecret: z.string().max(400).nullable().optional(),
  clearCredentials: z.boolean().optional(),
});

const checkoutSchema = z.object({
  planId: z.string().trim().min(2).max(80),
  billingCycle: z.enum(['monthly', 'annual', 'one_time']).default('monthly'),
  provider: z.enum(['zibal', 'stripe', 'paypal']),
  currency: z.enum(['IRT', 'USD', 'EUR', 'GBP', 'AED']),
  seatCount: z.number().int().min(1).max(10000).optional(),
  checkoutMode: z.enum(['plan', 'add_seats', 'maintenance_renewal']).default('plan'),
});

export function registerBillingRoutes(app: express.Express): void {
  // --- Platform Super Admin: Plans, Gateways & Billing Ledger ---
  app.get(
    '/api/platform/billing',
    requireAuth,
    requirePlatformAdmin,
    async (_req, res) => {
      try {
        const [plans, gateways, payments] = await Promise.all([
          listSubscriptionPlans(),
          listPlatformPaymentGateways(),
          listPlatformBillingPayments(80),
        ]);
        res.json({ plans, gateways, payments });
      } catch (err) {
        console.error('Platform billing load error:', err);
        res.status(500).json({ error: 'Failed to load platform plans and gateways.' });
      }
    },
  );

  app.post(
    '/api/platform/plans',
    requireAuth,
    requirePlatformAdmin,
    async (req: AuthenticatedRequest, res) => {
      const parsed = planBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid subscription plan fields.' });
        return;
      }
      try {
        const plans = await createSubscriptionPlan(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json({ plans });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error ? err.message : 'Failed to create subscription plan.',
        });
      }
    },
  );

  app.patch(
    '/api/platform/plans/:planId',
    requireAuth,
    requirePlatformAdmin,
    async (req: AuthenticatedRequest, res) => {
      const parsed = planPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid subscription plan update fields.' });
        return;
      }
      try {
        const plans = await updateSubscriptionPlan(
          req.auth!,
          String(req.params.planId),
          parsed.data,
          getClientIp(req),
        );
        res.json({ plans });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error ? err.message : 'Failed to update subscription plan.',
        });
      }
    },
  );

  app.delete(
    '/api/platform/plans/:planId',
    requireAuth,
    requirePlatformAdmin,
    async (req: AuthenticatedRequest, res) => {
      try {
        const plans = await deleteSubscriptionPlan(
          req.auth!,
          String(req.params.planId),
          getClientIp(req),
        );
        res.json({ plans });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error ? err.message : 'Failed to delete subscription plan.',
        });
      }
    },
  );

  app.patch(
    '/api/platform/gateways/:provider',
    requireAuth,
    requirePlatformAdmin,
    async (req: AuthenticatedRequest, res) => {
      const providerRaw = String(req.params.provider || '').toLowerCase();
      if (
        providerRaw !== 'zibal' &&
        providerRaw !== 'stripe' &&
        providerRaw !== 'paypal'
      ) {
        res.status(400).json({ error: 'Unsupported payment gateway provider.' });
        return;
      }
      const parsed = gatewayPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid payment gateway configuration.' });
        return;
      }
      try {
        const gateways = await updatePlatformPaymentGateway(
          req.auth!,
          providerRaw as PlatformPaymentProvider,
          parsed.data,
          getClientIp(req),
        );
        res.json({ gateways });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to update payment gateway configuration.',
        });
      }
    },
  );

  app.post(
    '/api/platform/gateways/stripe/test',
    requireAuth,
    requirePlatformAdmin,
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          secretKey: z.string().max(400).nullable().optional(),
        })
        .safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid test parameters.' });
        return;
      }
      try {
        const result = await testPlatformStripeGateway(parsed.data.secretKey);
        res.json(result);
      } catch (err) {
        res.status(500).json({
          ok: false,
          mode: 'unknown',
          keyType: 'invalid',
          checkoutReadable: false,
          customersReadable: false,
          message:
            err instanceof Error
              ? err.message
              : 'Failed to test Stripe connection.',
        });
      }
    },
  );

  // --- Platform Super Admin: Offline Pro LAN License Issuing ---
  app.get(
    '/api/platform/desktop-licenses',
    requireAuth,
    requirePlatformAdmin,
    async (_req, res) => {
      try {
        const licenses = await listAllDesktopLicensesForAdmin(100);
        res.json({
          licenses,
          persistentSigningConfigured: isPersistentLicenseSigningConfigured(),
        });
      } catch (err) {
        console.error('List desktop licenses error:', err);
        res.status(500).json({ error: 'Failed to load issued desktop licenses.' });
      }
    },
  );

  app.post(
    '/api/platform/desktop-licenses/issue',
    requireAuth,
    requirePlatformAdmin,
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          plan: z.enum(['pro_lan', 'enterprise_lan']).default('pro_lan'),
          licenseModel: z.enum(['perpetual', 'subscription']).default('perpetual'),
          maxSeats: z.number().int().min(5).max(500),
          durationDays: z.number().int().min(1).max(3650).default(365),
          graceDays: z.number().int().min(0).max(60).default(14),
          licenseeEmail: z.string().trim().email(),
          orgName: z.string().trim().min(2).max(120),
          machineId: z.string().trim().max(40).nullable().optional(),
          organizationId: z.string().trim().max(80).nullable().optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid offline license parameters.' });
        return;
      }
      try {
        const issued = await issueAdminDesktopLicense(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json({
          license: issued,
          persistentSigningConfigured: isPersistentLicenseSigningConfigured(),
        });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to issue offline desktop license.',
        });
      }
    },
  );

  // --- Authenticated Subscriber Billing Catalog & Checkout ---
  app.get('/api/billing/plans', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const catalog = await getBillingCatalogForUser(req.auth!);
      res.json(catalog);
    } catch (err) {
      console.error('Billing catalog error:', err);
      res.status(500).json({ error: 'Unable to load subscription plans.' });
    }
  });

  app.get(
    '/api/billing/desktop-licenses',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const licenses = await listDesktopLicensesForUser(req.auth!);
        res.json({ licenses });
      } catch (err) {
        console.error('User desktop licenses error:', err);
        res.status(500).json({ error: 'Unable to load offline desktop license keys.' });
      }
    },
  );

  app.post(
    '/api/billing/activate-trial',
    requireAuth,
    requirePermission('settings:manage'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await activateOrganizationCloudTrial(
          req.auth!,
          getClientIp(req),
        );
        res.status(200).json(result);
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to activate 30-day free trial.',
        });
      }
    },
  );

  app.post(
    '/api/billing/checkout',
    requireAuth,
    requirePermission('settings:manage'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = checkoutSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid checkout parameters.' });
        return;
      }
      try {
        const result = await initiateSubscriptionCheckout(
          req.auth!,
          parsed.data,
          getOriginUrl(req),
          getClientIp(req),
        );
        res.status(201).json(result);
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to start subscription payment.',
        });
      }
    },
  );

  app.post(
    '/api/billing/portal-session',
    requireAuth,
    requirePermission('settings:manage'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await createStripeBillingPortalSession(
          req.auth!,
          getOriginUrl(req),
          getClientIp(req),
        );
        res.json(result);
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to open billing portal.',
        });
      }
    },
  );

  // --- Public Active Subscription Plans Catalog (for brandyar.com live pricing sync) ---
  app.get('/api/public/billing/plans', async (_req, res) => {
    try {
      const plans = await listSubscriptionPlans({ activeOnly: true });
      const publicPlans = plans.map((p) => ({
        id: p.id,
        code: p.code,
        tier: p.tier,
        nameFa: p.nameFa,
        nameEn: p.nameEn,
        descriptionFa: p.descriptionFa,
        descriptionEn: p.descriptionEn,
        badgeFa: p.badgeFa,
        badgeEn: p.badgeEn,
        priceMonthlyIrt: p.priceMonthlyIrt,
        priceAnnualIrt: p.priceAnnualIrt,
        priceMonthlyUsdCents: p.priceMonthlyUsdCents,
        priceAnnualUsdCents: p.priceAnnualUsdCents,
        priceMonthlyEurCents: p.priceMonthlyEurCents,
        priceAnnualEurCents: p.priceAnnualEurCents,
        includedSeats: p.includedSeats,
        extraSeatMonthlyIrt: p.extraSeatMonthlyIrt,
        extraSeatAnnualIrt: p.extraSeatAnnualIrt,
        extraSeatMonthlyUsdCents: p.extraSeatMonthlyUsdCents,
        extraSeatAnnualUsdCents: p.extraSeatAnnualUsdCents,
        extraSeatMonthlyEurCents: p.extraSeatMonthlyEurCents,
        extraSeatAnnualEurCents: p.extraSeatAnnualEurCents,
        maxSeats: p.maxSeats,
        allowsDesktopOnline: p.allowsDesktopOnline,
        allowsCloudSync: p.allowsCloudSync,
        allowsStorefront: p.allowsStorefront,
        trialDays: p.trialDays,
        featuresFa: p.featuresFa,
        featuresEn: p.featuresEn,
        isFeatured: p.isFeatured,
        isCustomPricing: p.tier === 'enterprise' || p.code === 'enterprise',
        contactRequired: p.tier === 'enterprise' || p.code === 'enterprise',
        sortOrder: p.sortOrder,
        updatedAt: p.updatedAt,
      }));
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=120');
      res.json({ plans: publicPlans });
    } catch (err) {
      console.error('Public billing plans load error:', err);
      res.status(500).json({ error: 'Failed to load public subscription plans.' });
    }
  });

  // --- Public Gateway Return Callback (Zibal, Stripe, PayPal) ---
  app.get('/api/public/billing/callback/:provider', async (req, res) => {
    const providerRaw = String(req.params.provider || '').toLowerCase();
    const origin = getOriginUrl(req);
    if (
      providerRaw !== 'zibal' &&
      providerRaw !== 'stripe' &&
      providerRaw !== 'paypal'
    ) {
      res.redirect(`${origin}/?billingResult=failed`);
      return;
    }

    const queryMap: Record<string, string | undefined> = {};
    for (const [k, v] of Object.entries(req.query)) {
      if (typeof v === 'string') queryMap[k] = v;
    }

    try {
      const result = await verifySubscriptionGatewayCallback(
        providerRaw as PlatformPaymentProvider,
        queryMap,
        getClientIp(req),
      );
      if (result.paid) {
        const planParam = result.planCode
          ? `&plan=${encodeURIComponent(result.planCode)}`
          : '';
        res.redirect(`${origin}/?billingResult=paid${planParam}`);
      } else {
        res.redirect(`${origin}/?billingResult=failed`);
      }
    } catch (err) {
      console.error('Billing callback verification error:', err);
      res.redirect(`${origin}/?billingResult=failed`);
    }
  });

  // --- Local Sandbox Payment Screen Support (Strictly for sandbox sim_ sessions) ---
  app.get('/api/public/billing/sandbox/:paymentId', async (req, res) => {
    try {
      const details = await inspectSandboxSubscriptionPayment(
        String(req.params.paymentId),
      );
      res.json(details);
    } catch (err) {
      res.status(404).json({
        error:
          err instanceof Error ? err.message : 'Sandbox payment session not found.',
      });
    }
  });

  app.post('/api/public/billing/sandbox/:paymentId/complete', async (req, res) => {
    const parsed = z
      .object({ outcome: z.enum(['success', 'fail']) })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid sandbox payment outcome.' });
      return;
    }
    try {
      const result = await completeSandboxSubscriptionPayment(
        String(req.params.paymentId),
        parsed.data.outcome,
        getClientIp(req),
      );
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to complete sandbox payment.',
      });
    }
  });

  // --- Fail-Safe Payment Gateway Webhooks (Stripe HMAC-SHA256 & PayPal Server-Verified) ---
  app.post('/api/public/billing/webhook/stripe', async (req, res) => {
    try {
      const rawBody = Buffer.isBuffer(req.body)
        ? req.body
        : Buffer.from(
            typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {}),
            'utf8',
          );
      const sig = req.header('stripe-signature');
      const result = await handleStripeSubscriptionWebhook(
        rawBody,
        sig,
        getClientIp(req),
      );
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Invalid Stripe webhook request.',
      });
    }
  });

  app.post('/api/public/billing/webhook/paypal', async (req, res) => {
    try {
      const body =
        req.body && typeof req.body === 'object'
          ? (req.body as Record<string, unknown>)
          : {};
      const result = await handlePayPalSubscriptionWebhook(
        body,
        getClientIp(req),
      );
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Invalid PayPal webhook request.',
      });
    }
  });
}
