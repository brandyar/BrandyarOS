import crypto from 'node:crypto';
import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  organizations,
  platformPaymentGateways,
  subscriptionPayments,
  subscriptionPlans,
  users,
} from '../db/schema.ts';
import type { AuthContext } from './auth.ts';
import {
  DEFAULT_LICENSE_GRACE_DAYS,
  DEFAULT_MAINTENANCE_DAYS,
  PERPETUAL_MAINTENANCE_RENEWAL_RATIO,
  issueSignedDesktopLicense,
  type DesktopLicenseModel,
  type DesktopLicensePlan,
} from './desktopLicenseService.ts';
import { getAppVersion } from './edition.ts';
import { getWorkspaceFxRates } from './fxService.ts';
import { reconcileStripeInvoiceWebhookSession } from './invoicePaymentLinkService.ts';
import {
  decryptGatewaySecret,
  encryptGatewaySecret,
  maskCredentialPreview,
} from './paymentGateways.ts';
import {
  getOrganizationSeatUsage,
  getStoredDesktopDownloadLinks,
  getUserEffectiveSubscription,
  getUserWorkspaces,
  recordAuditLog,
  resolveUserSubscription,
  type SubscriptionPlan,
} from './platformService.ts';
import { redactWorkspaceStateForAuth } from './rbac.ts';
import { getWorkspaceState } from './workspaceService.ts';

export type PlatformPaymentProvider = 'zibal' | 'stripe' | 'paypal';
export type BillingCycle = 'monthly' | 'annual' | 'one_time';
export type BillingCurrency = 'IRT' | 'USD' | 'EUR' | 'GBP' | 'AED';
export type BillingMarket = 'iran' | 'global';
export type CheckoutMode = 'plan' | 'add_seats' | 'maintenance_renewal';

function isPerpetualLanCode(code: string | null | undefined): boolean {
  return code === 'pro_lan' || code === 'enterprise_lan';
}

function normalizeBillingCycle(raw: string | null | undefined): BillingCycle {
  if (raw === 'one_time') return 'one_time';
  if (raw === 'annual') return 'annual';
  return 'monthly';
}

function normalizeCheckoutMode(raw: string | null | undefined): CheckoutMode {
  if (raw === 'add_seats') return 'add_seats';
  if (raw === 'maintenance_renewal') return 'maintenance_renewal';
  return 'plan';
}

export interface SubscriptionPlanDTO {
  id: string;
  code: string;
  tier: SubscriptionPlan;
  nameFa: string;
  nameEn: string;
  descriptionFa: string;
  descriptionEn: string;
  badgeFa: string | null;
  badgeEn: string | null;
  priceMonthlyIrt: number;
  priceAnnualIrt: number;
  priceMonthlyUsdCents: number;
  priceAnnualUsdCents: number;
  priceMonthlyEurCents: number;
  priceAnnualEurCents: number;
  includedSeats: number;
  extraSeatMonthlyIrt: number;
  extraSeatAnnualIrt: number;
  extraSeatMonthlyUsdCents: number;
  extraSeatAnnualUsdCents: number;
  extraSeatMonthlyEurCents: number;
  extraSeatAnnualEurCents: number;
  maxSeats: number;
  licenseModel: DesktopLicenseModel;
  maintenanceDays: number;
  maintenanceRenewalRatio: number;
  allowsDesktopOnline: boolean;
  allowsCloudSync: boolean;
  allowsStorefront: boolean;
  trialDays: number;
  featuresFa: string[];
  featuresEn: string[];
  isActive: boolean;
  isFeatured: boolean;
  isSystem: boolean;
  sortOrder: number;
  updatedAt: string;
}

export interface PlatformPaymentGatewayDTO {
  provider: PlatformPaymentProvider;
  market: BillingMarket;
  enabled: boolean;
  sandbox: boolean;
  labelFa: string;
  labelEn: string;
  supportedCurrencies: BillingCurrency[];
  merchantIdPreview: string | null;
  hasMerchantId: boolean;
  hasSecretKey: boolean;
  hasWebhookSecret: boolean;
  envConfigured: boolean;
  updatedAt: string;
}

export interface SubscriptionPaymentDTO {
  id: string;
  userId: string;
  userEmail?: string;
  userName?: string;
  organizationId: string | null;
  planId: string;
  planCode: string;
  billingCycle: BillingCycle;
  seatCount: number;
  checkoutMode: CheckoutMode;
  market: BillingMarket;
  provider: PlatformPaymentProvider;
  currency: BillingCurrency;
  amountMinor: number;
  status: 'pending' | 'paid' | 'failed' | 'cancelled';
  refId: string | null;
  sandbox: boolean;
  verifiedAt: string | null;
  createdAt: string;
}

export interface SeatPricingBreakdown {
  effectiveSeats: number;
  includedSeats: number;
  extraSeats: number;
  baseMinor: number;
  extraSeatUnitMinor: number;
  totalMinor: number;
}

export function computePlanSeatPricing(
  plan: {
    includedSeats?: number | null;
    maxSeats?: number | null;
    priceMonthlyIrt?: number | null;
    priceAnnualIrt?: number | null;
    priceMonthlyUsdCents?: number | null;
    priceAnnualUsdCents?: number | null;
    priceMonthlyEurCents?: number | null;
    priceAnnualEurCents?: number | null;
    extraSeatMonthlyIrt?: number | null;
    extraSeatAnnualIrt?: number | null;
    extraSeatMonthlyUsdCents?: number | null;
    extraSeatAnnualUsdCents?: number | null;
    extraSeatMonthlyEurCents?: number | null;
    extraSeatAnnualEurCents?: number | null;
  },
  requestedSeats: number,
  currency: BillingCurrency,
  billingCycle: BillingCycle,
  fxRates?: Partial<Record<'GBP' | 'AED', number>>,
): SeatPricingBreakdown {
  const maxSeats = Math.max(1, Number(plan.maxSeats || 3));
  const includedSeats = Math.max(1, Math.min(maxSeats, Number(plan.includedSeats || 3)));
  const effectiveSeats = Math.max(
    includedSeats,
    Math.min(maxSeats, Math.floor(Number.isFinite(requestedSeats) ? requestedSeats : includedSeats)),
  );
  const extraSeats = Math.max(0, effectiveSeats - includedSeats);

  let baseMinor = 0;
  let extraSeatUnitMinor = 0;
  const useAnnualColumn = billingCycle === 'annual' || billingCycle === 'one_time';
  if (currency === 'IRT') {
    baseMinor = useAnnualColumn
      ? Number(plan.priceAnnualIrt || 0)
      : Number(plan.priceMonthlyIrt || 0);
    extraSeatUnitMinor = useAnnualColumn
      ? Number(plan.extraSeatAnnualIrt || 0)
      : Number(plan.extraSeatMonthlyIrt || 0);
  } else if (currency === 'EUR') {
    baseMinor = useAnnualColumn
      ? Number(plan.priceAnnualEurCents || 0)
      : Number(plan.priceMonthlyEurCents || 0);
    extraSeatUnitMinor = useAnnualColumn
      ? Number(plan.extraSeatAnnualEurCents || 0)
      : Number(plan.extraSeatMonthlyEurCents || 0);
  } else if (currency === 'GBP' || currency === 'AED') {
    const fallbackRate = currency === 'GBP' ? 0.79 : 3.6725;
    const rate =
      fxRates?.[currency] && Number(fxRates[currency]) > 0
        ? Number(fxRates[currency])
        : fallbackRate;
    const usdBase = useAnnualColumn
      ? Number(plan.priceAnnualUsdCents || 0)
      : Number(plan.priceMonthlyUsdCents || 0);
    const usdExtra = useAnnualColumn
      ? Number(plan.extraSeatAnnualUsdCents || 0)
      : Number(plan.extraSeatMonthlyUsdCents || 0);
    baseMinor = Math.round(usdBase * rate);
    extraSeatUnitMinor = Math.round(usdExtra * rate);
  } else {
    baseMinor = useAnnualColumn
      ? Number(plan.priceAnnualUsdCents || 0)
      : Number(plan.priceMonthlyUsdCents || 0);
    extraSeatUnitMinor = useAnnualColumn
      ? Number(plan.extraSeatAnnualUsdCents || 0)
      : Number(plan.extraSeatMonthlyUsdCents || 0);
  }

  return {
    effectiveSeats,
    includedSeats,
    extraSeats,
    baseMinor,
    extraSeatUnitMinor,
    totalMinor: Math.max(0, Math.round(baseMinor + extraSeats * extraSeatUnitMinor)),
  };
}

function serializePlan(
  row: typeof subscriptionPlans.$inferSelect,
): SubscriptionPlanDTO {
  const tier: SubscriptionPlan =
    row.tier === 'enterprise' || row.tier === 'pro' ? row.tier : 'free';
  const maxSeats = Math.max(1, Number(row.maxSeats || 3));
  const includedSeats = Math.max(1, Math.min(maxSeats, Number(row.includedSeats || 3)));
  return {
    id: row.id,
    code: row.code,
    tier,
    nameFa: row.nameFa,
    nameEn: row.nameEn,
    descriptionFa: row.descriptionFa,
    descriptionEn: row.descriptionEn,
    badgeFa: row.badgeFa ?? null,
    badgeEn: row.badgeEn ?? null,
    priceMonthlyIrt: Number(row.priceMonthlyIrt || 0),
    priceAnnualIrt: Number(row.priceAnnualIrt || 0),
    priceMonthlyUsdCents: Number(row.priceMonthlyUsdCents || 0),
    priceAnnualUsdCents: Number(row.priceAnnualUsdCents || 0),
    priceMonthlyEurCents: Number(row.priceMonthlyEurCents || 0),
    priceAnnualEurCents: Number(row.priceAnnualEurCents || 0),
    includedSeats,
    extraSeatMonthlyIrt: Number(row.extraSeatMonthlyIrt || 0),
    extraSeatAnnualIrt: Number(row.extraSeatAnnualIrt || 0),
    extraSeatMonthlyUsdCents: Number(row.extraSeatMonthlyUsdCents || 0),
    extraSeatAnnualUsdCents: Number(row.extraSeatAnnualUsdCents || 0),
    extraSeatMonthlyEurCents: Number(row.extraSeatMonthlyEurCents || 0),
    extraSeatAnnualEurCents: Number(row.extraSeatAnnualEurCents || 0),
    maxSeats,
    licenseModel: isPerpetualLanCode(row.code) ? 'perpetual' : 'subscription',
    maintenanceDays: isPerpetualLanCode(row.code) ? DEFAULT_MAINTENANCE_DAYS : 0,
    maintenanceRenewalRatio: isPerpetualLanCode(row.code)
      ? PERPETUAL_MAINTENANCE_RENEWAL_RATIO
      : 0,
    allowsDesktopOnline: Boolean(row.allowsDesktopOnline),
    allowsCloudSync: Boolean(row.allowsCloudSync),
    allowsStorefront: Boolean(row.allowsStorefront),
    trialDays: Number(row.trialDays || 0),
    featuresFa: Array.isArray(row.featuresFa) ? row.featuresFa : [],
    featuresEn: Array.isArray(row.featuresEn) ? row.featuresEn : [],
    isActive: Boolean(row.isActive),
    isFeatured: Boolean(row.isFeatured),
    isSystem: Boolean(row.isSystem),
    sortOrder: Number(row.sortOrder || 0),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function isGatewayEnvConfigured(provider: PlatformPaymentProvider): boolean {
  if (provider === 'zibal') return Boolean(process.env.ZIBAL_MERCHANT_ID?.trim());
  if (provider === 'stripe') return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
  if (provider === 'paypal') {
    return Boolean(
      process.env.PAYPAL_CLIENT_ID?.trim() &&
        process.env.PAYPAL_CLIENT_SECRET?.trim(),
    );
  }
  return false;
}

function serializeGateway(
  row: typeof platformPaymentGateways.$inferSelect,
): PlatformPaymentGatewayDTO {
  const provider = (
    row.provider === 'zibal' || row.provider === 'paypal' ? row.provider : 'stripe'
  ) as PlatformPaymentProvider;
  const market: BillingMarket = row.market === 'iran' ? 'iran' : 'global';
  return {
    provider,
    market,
    enabled: Boolean(row.enabled),
    sandbox: Boolean(row.sandbox),
    labelFa: row.labelFa,
    labelEn: row.labelEn,
    supportedCurrencies: (provider === 'stripe'
      ? ['USD', 'EUR', 'GBP', 'AED']
      : provider === 'paypal'
        ? ['USD', 'EUR', 'GBP']
        : Array.isArray(row.supportedCurrencies)
          ? row.supportedCurrencies
          : ['IRT']) as BillingCurrency[],
    merchantIdPreview: row.merchantIdPreview ?? null,
    hasMerchantId: Boolean(row.merchantIdEnc),
    hasSecretKey: Boolean(row.secretKeyEnc),
    hasWebhookSecret: Boolean(row.webhookSecretEnc),
    envConfigured: isGatewayEnvConfigured(provider),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function ensureDefaultSubscriptionPlans(): Promise<void> {
  const existingRows = await db
    .select({
      id: subscriptionPlans.id,
      nameFa: subscriptionPlans.nameFa,
      nameEn: subscriptionPlans.nameEn,
      priceMonthlyIrt: subscriptionPlans.priceMonthlyIrt,
      priceAnnualIrt: subscriptionPlans.priceAnnualIrt,
      priceMonthlyUsdCents: subscriptionPlans.priceMonthlyUsdCents,
      includedSeats: subscriptionPlans.includedSeats,
      maxSeats: subscriptionPlans.maxSeats,
      isSystem: subscriptionPlans.isSystem,
      descriptionFa: subscriptionPlans.descriptionFa,
      descriptionEn: subscriptionPlans.descriptionEn,
      featuresFa: subscriptionPlans.featuresFa,
      featuresEn: subscriptionPlans.featuresEn,
    })
    .from(subscriptionPlans);
  const existingById = new Map(existingRows.map((r) => [r.id, r]));

  const defaults: Array<typeof subscriptionPlans.$inferInsert> = [
    {
      id: 'plan_free',
      code: 'free',
      tier: 'free',
      nameFa: 'انفرادی',
      nameEn: 'Start',
      descriptionFa: 'همه امکانات ضروری برای مدیریت مستقل کسب‌وکار روی یک کامپیوتر.',
      descriptionEn: 'Everything you need to run your business solo on one computer.',
      badgeFa: 'رایگان همیشگی',
      badgeEn: 'Free Forever',
      priceMonthlyIrt: 0,
      priceAnnualIrt: 0,
      priceMonthlyUsdCents: 0,
      priceAnnualUsdCents: 0,
      priceMonthlyEurCents: 0,
      priceAnnualEurCents: 0,
      includedSeats: 1,
      extraSeatMonthlyIrt: 0,
      extraSeatAnnualIrt: 0,
      extraSeatMonthlyUsdCents: 0,
      extraSeatAnnualUsdCents: 0,
      extraSeatMonthlyEurCents: 0,
      extraSeatAnnualEurCents: 0,
      maxSeats: 1,
      allowsDesktopOnline: false,
      allowsCloudSync: false,
      allowsStorefront: false,
      trialDays: 0,
      featuresFa: [
        'دیتابیس محلی امن و کارکرد مستقل بدون نیاز به اینترنت',
        'هسته ضروری: CRM، فروش و فاکتور، انبار، مالی و تقویم/پیگیری‌ها',
        'پشتیبان‌گیری دستی JSON و ارتقای آسان به شبکه یا ابری',
      ],
      featuresEn: [
        'Embedded local database with zero internet dependency',
        'Core essentials: CRM, Sales & Invoicing, Inventory, Finance & Tasks',
        'Manual JSON backup export & easy upgrade to LAN or Cloud',
      ],
      isActive: true,
      isFeatured: false,
      isSystem: true,
      sortOrder: 10,
    },
    {
      id: 'plan_pro_lan',
      code: 'pro_lan',
      tier: 'pro',
      nameFa: 'شبکه',
      nameEn: 'LAN',
      descriptionFa: 'لایسنس دائمی با یک‌بار پرداخت برای ۱۰ کاربر روی شبکه داخلی دفتر (تا ۲۵ کاربر) + ۱ سال آپدیت و پشتیبانی رایگان.',
      descriptionEn: 'One-time perpetual license for 10 seats on your office LAN (up to 25) + 1 year of free updates & support.',
      badgeFa: 'یک‌بار پرداخت · دائمی',
      badgeEn: 'One-Time · Perpetual',
      priceMonthlyIrt: 1_490_000,
      priceAnnualIrt: 14_900_000,
      priceMonthlyUsdCents: 2900,
      priceAnnualUsdCents: 29000,
      priceMonthlyEurCents: 2700,
      priceAnnualEurCents: 27000,
      includedSeats: 10,
      extraSeatMonthlyIrt: 150_000,
      extraSeatAnnualIrt: 1_500_000,
      extraSeatMonthlyUsdCents: 300,
      extraSeatAnnualUsdCents: 3000,
      extraSeatMonthlyEurCents: 280,
      extraSeatAnnualEurCents: 2800,
      maxSeats: 25,
      allowsDesktopOnline: false,
      allowsCloudSync: false,
      allowsStorefront: false,
      trialDays: 0,
      featuresFa: [
        'مالکیت دائمی نرم‌افزار روی شبکه داخلی دفتر (۱۰ کاربر پایه، قابل افزایش تا ۲۵ کاربر) — هرگز قفل نمی‌شود',
        'باز کردن ماژول‌های تیمی و ERP: پروژه‌ها، منابع انسانی (HR)، اتوماسیون و بازاریابی',
        'شامل ۱ سال آپدیت و پشتیبانی رایگان (تمدید سالانه پس از آن اختیاری و ۲۵٪ مبلغ پایه)',
        'همگام‌سازی ابری، هوش مصنوعی و فروشگاه اینترنتی به‌صورت افزونه/اشتراک مجزا ارائه می‌شوند',
      ],
      featuresEn: [
        'Perpetual Office LAN ownership (10 seats included, up to 25) — software never locks out',
        'Unlocks team ERP modules: Projects, HR, Automation & Marketing',
        'Includes 1 year of free updates & support (optional 25%/yr maintenance renewal)',
        'Cloud Sync, AI Copilot & Online Storefront remain separate recurring add-ons',
      ],
      isActive: true,
      isFeatured: false,
      isSystem: true,
      sortOrder: 15,
    },
    {
      id: 'plan_pro',
      code: 'pro',
      tier: 'pro',
      nameFa: 'ابری',
      nameEn: 'Cloud',
      descriptionFa: 'پایه ۱۰ کاربر + دسترسی از هر جا، فروشگاه اینترنتی، پورتال مشتریان و دستیار هوش مصنوعی.',
      descriptionEn: '10 seats included with anywhere access, online storefront, customer portal & AI Copilot.',
      badgeFa: 'محبوب‌ترین',
      badgeEn: 'Most Popular',
      priceMonthlyIrt: 2_490_000,
      priceAnnualIrt: 24_900_000,
      priceMonthlyUsdCents: 4900,
      priceAnnualUsdCents: 49000,
      priceMonthlyEurCents: 4500,
      priceAnnualEurCents: 45000,
      includedSeats: 10,
      extraSeatMonthlyIrt: 250_000,
      extraSeatAnnualIrt: 2_500_000,
      extraSeatMonthlyUsdCents: 500,
      extraSeatAnnualUsdCents: 5000,
      extraSeatMonthlyEurCents: 450,
      extraSeatAnnualEurCents: 4500,
      maxSeats: 500,
      allowsDesktopOnline: true,
      allowsCloudSync: true,
      allowsStorefront: true,
      trialDays: 30,
      featuresFa: [
        'تمامی امکانات شبکه + ۱۰ کاربر پایه (مقیاس‌پذیر برای تیم‌های بزرگ‌تر در بخش سازمانی)',
        'فروشگاه اینترنتی، سایت‌ساز، پورتال مشتریان و لینک پرداخت آنلاین',
        'دستیار هوش مصنوعی (۲۷ ابزار)، کلید API و سرور MCP',
        'بکاپ خودکار ابری، ۲ نشست همزمان/کاربر و جابه‌جایی بین ابری و دسکتاپ',
        'صرفه‌جویی ۲ ماه رایگان در پرداخت سالانه',
      ],
      featuresEn: [
        'Everything in LAN + 10 seats included (scalable for larger teams below)',
        'Online storefront, website builder, customer portal & payment links',
        'Brandyar AI (27 tools), Scoped API Keys & MCP 2.0 Server',
        'Automatic cloud backups, 2 concurrent devices/user & Cloud ↔ Desktop migration',
        'Save 2 months free with annual billing',
      ],
      isActive: true,
      isFeatured: true,
      isSystem: true,
      sortOrder: 20,
    },
    {
      id: 'plan_enterprise',
      code: 'enterprise',
      tier: 'enterprise',
      nameFa: 'استقرار اختصاصی',
      nameEn: 'Self-Hosted',
      descriptionFa: 'ویژه سازمان‌های بزرگ و چندشعبه‌ای با استقرار اختصاصی یا هر مدل متناسب با نیاز سازمان.',
      descriptionEn: 'Tailored for large and multi-branch organizations with dedicated self-hosted deployment or any model suited to your needs.',
      badgeFa: 'توافقی',
      badgeEn: 'Custom',
      priceMonthlyIrt: 5_900_000,
      priceAnnualIrt: 59_000_000,
      priceMonthlyUsdCents: 11900,
      priceAnnualUsdCents: 119000,
      priceMonthlyEurCents: 10900,
      priceAnnualEurCents: 109000,
      includedSeats: 10,
      extraSeatMonthlyIrt: 200_000,
      extraSeatAnnualIrt: 2_000_000,
      extraSeatMonthlyUsdCents: 400,
      extraSeatAnnualUsdCents: 4000,
      extraSeatMonthlyEurCents: 350,
      extraSeatAnnualEurCents: 3500,
      maxSeats: 500,
      allowsDesktopOnline: true,
      allowsCloudSync: true,
      allowsStorefront: true,
      trialDays: 30,
      featuresFa: [
        'تمامی امکانات ابری برای سازمان‌های بزرگ و چندشعبه‌ای',
        'قیمت‌گذاری توافقی متناسب با نیاز و مدل استقرار سازمان',
        'استقرار اختصاصی یا هر مدل متناسب با نیاز سازمان',
        'گزارش‌های ممیزی کامل، یکپارچه‌سازی اختصاصی و پشتیبانی ویژه SLA',
      ],
      featuresEn: [
        'Everything in Cloud tailored for multi-branch organizations',
        'Custom pricing aligned with your organization requirements',
        'Dedicated self-hosted deployment or any model suited to your organization',
        'Full audit trail, custom integrations & priority SLA support',
      ],
      isActive: true,
      isFeatured: false,
      isSystem: true,
      sortOrder: 30,
    },
  ];

  for (const plan of defaults) {
    const existing = existingById.get(plan.id!);
    if (!existing) {
      await db
        .insert(subscriptionPlans)
        .values(plan)
        .onConflictDoNothing({ target: subscriptionPlans.id });
      continue;
    }
    // Safe non-destructive upgrade for untouched legacy v1.0.x / v1.1.x system plans
    if (!existing.isSystem) continue;
    const isLegacyFree = plan.id === 'plan_free' && Number(existing.maxSeats) === 3;
    const isLegacyProLan =
      plan.id === 'plan_pro_lan' &&
      Number(existing.priceMonthlyIrt) === 0 &&
      Number(existing.priceAnnualIrt) === 9_900_000 &&
      Number(existing.includedSeats) === 5;
    const isLegacyPro =
      plan.id === 'plan_pro' &&
      (Number(existing.priceMonthlyIrt) === 750_000 ||
        (Number(existing.priceMonthlyIrt) === 890_000 &&
          Number(existing.priceAnnualIrt) === 8_900_000 &&
          Number(existing.priceMonthlyUsdCents) === 1900 &&
          Number(existing.includedSeats) === 3) ||
        (Number(existing.priceMonthlyIrt) === 1_490_000 &&
          Number(existing.priceAnnualIrt) === 14_900_000 &&
          Number(existing.includedSeats) === 5));
    const isLegacyEnt =
      plan.id === 'plan_enterprise' &&
      (Number(existing.priceMonthlyIrt) === 2_400_000 ||
        (Number(existing.priceMonthlyIrt) === 2_900_000 &&
          Number(existing.priceAnnualIrt) === 29_000_000 &&
          Number(existing.includedSeats) === 10));
    const isLegacyFreeCopy =
      plan.id === 'plan_free' &&
      (existing.nameFa === 'شروع' ||
        /Free Solo/i.test(existing.nameEn || '') ||
        /no LAN sharing/i.test(existing.descriptionEn || '') ||
        (Array.isArray(existing.featuresFa) &&
          existing.featuresFa.some((f) => /و پروژه|Full CRM.*Projects/i.test(String(f)))));
    const isLegacyProLanCopy =
      plan.id === 'plan_pro_lan' &&
      (existing.nameFa === 'پرو (LAN)' ||
        existing.nameEn === 'Pro (LAN)' ||
        /Offline/i.test(existing.nameEn || '') ||
        /آفلاین/.test(existing.nameFa || '') ||
        /monthly or annual/i.test(JSON.stringify(existing.featuresEn || [])) ||
        /ماهانه یا سالانه/.test(JSON.stringify(existing.featuresFa || [])) ||
        (Array.isArray(existing.featuresFa) &&
          existing.featuresFa.some((f) => /تمام ماژول‌های اصلی ERP|Full core ERP modules/i.test(String(f)))));
    const isLegacyProCopy =
      plan.id === 'plan_pro' &&
      (existing.nameFa === 'کلود (Cloud)' ||
        existing.nameFa === 'کلود' ||
        /Everything in Pro \+/i.test(JSON.stringify(existing.featuresEn || [])));
    const isLegacyEntCopy =
      plan.id === 'plan_enterprise' &&
      (existing.nameFa === 'استقرار اختصاصی (Self-Hosted)' ||
        existing.nameEn === 'Self-Hosted & Enterprise' ||
        /Docker|PostgreSQL/i.test(existing.descriptionFa || '') ||
        /Docker|PostgreSQL/i.test(existing.descriptionEn || '') ||
        (Array.isArray(existing.featuresFa) &&
          existing.featuresFa.some((f) => /Docker|PostgreSQL/i.test(String(f)))) ||
        (Array.isArray(existing.featuresEn) &&
          existing.featuresEn.some((f) => /Docker|PostgreSQL/i.test(String(f)))));
    if (isLegacyFree || isLegacyProLan || isLegacyPro || isLegacyEnt) {
      await db
        .update(subscriptionPlans)
        .set({
          nameFa: plan.nameFa,
          nameEn: plan.nameEn,
          descriptionFa: plan.descriptionFa,
          descriptionEn: plan.descriptionEn,
          badgeFa: plan.badgeFa,
          badgeEn: plan.badgeEn,
          priceMonthlyIrt: plan.priceMonthlyIrt,
          priceAnnualIrt: plan.priceAnnualIrt,
          priceMonthlyUsdCents: plan.priceMonthlyUsdCents,
          priceAnnualUsdCents: plan.priceAnnualUsdCents,
          priceMonthlyEurCents: plan.priceMonthlyEurCents,
          priceAnnualEurCents: plan.priceAnnualEurCents,
          includedSeats: plan.includedSeats,
          extraSeatMonthlyIrt: plan.extraSeatMonthlyIrt,
          extraSeatAnnualIrt: plan.extraSeatAnnualIrt,
          extraSeatMonthlyUsdCents: plan.extraSeatMonthlyUsdCents,
          extraSeatAnnualUsdCents: plan.extraSeatAnnualUsdCents,
          extraSeatMonthlyEurCents: plan.extraSeatMonthlyEurCents,
          extraSeatAnnualEurCents: plan.extraSeatAnnualEurCents,
          maxSeats: plan.maxSeats,
          featuresFa: plan.featuresFa,
          featuresEn: plan.featuresEn,
          sortOrder: plan.sortOrder,
          updatedAt: new Date(),
        })
        .where(eq(subscriptionPlans.id, plan.id!));
    } else if (isLegacyEntCopy || isLegacyFreeCopy || isLegacyProLanCopy || isLegacyProCopy) {
      // Refresh only descriptive copy without overwriting admin-customized pricing
      await db
        .update(subscriptionPlans)
        .set({
          nameFa: plan.nameFa,
          nameEn: plan.nameEn,
          descriptionFa: plan.descriptionFa,
          descriptionEn: plan.descriptionEn,
          badgeFa: plan.badgeFa,
          badgeEn: plan.badgeEn,
          featuresFa: plan.featuresFa,
          featuresEn: plan.featuresEn,
          updatedAt: new Date(),
        })
        .where(eq(subscriptionPlans.id, plan.id!));
    }
  }
}

export async function ensureDefaultPlatformGateways(): Promise<void> {
  const defaults: Array<typeof platformPaymentGateways.$inferInsert> = [
    {
      provider: 'zibal',
      market: 'iran',
      enabled: true,
      sandbox: true,
      labelFa: 'درگاه پرداخت زیبال (تومان - شتاب)',
      labelEn: 'Zibal Gateway (Iran / IRT)',
      supportedCurrencies: ['IRT'],
    },
    {
      provider: 'stripe',
      market: 'global',
      enabled: true,
      sandbox: true,
      labelFa: 'استرایپ (پرداخت ارزی کارت بانکی)',
      labelEn: 'Stripe Checkout (Cards · USD / EUR)',
      supportedCurrencies: ['USD', 'EUR'],
    },
    {
      provider: 'paypal',
      market: 'global',
      enabled: false,
      sandbox: true,
      labelFa: 'پی‌پال (پرداخت بین‌المللی)',
      labelEn: 'PayPal Checkout (USD / EUR)',
      supportedCurrencies: ['USD', 'EUR'],
    },
  ];

  for (const gw of defaults) {
    await db
      .insert(platformPaymentGateways)
      .values(gw)
      .onConflictDoNothing({ target: platformPaymentGateways.provider });
  }

  // Turn off legacy default-seeded PayPal rows that were never configured or explicitly saved by an admin
  const [ppRow] = await db
    .select()
    .from(platformPaymentGateways)
    .where(eq(platformPaymentGateways.provider, 'paypal'))
    .limit(1);
  if (
    ppRow &&
    ppRow.enabled &&
    !ppRow.merchantIdEnc &&
    !ppRow.secretKeyEnc &&
    ppRow.createdAt &&
    ppRow.updatedAt &&
    Math.abs(ppRow.updatedAt.getTime() - ppRow.createdAt.getTime()) < 2000
  ) {
    await db
      .update(platformPaymentGateways)
      .set({ enabled: false, updatedAt: new Date() })
      .where(eq(platformPaymentGateways.provider, 'paypal'));
  }
}

export async function listSubscriptionPlans(opts?: {
  activeOnly?: boolean;
}): Promise<SubscriptionPlanDTO[]> {
  await ensureDefaultSubscriptionPlans();
  const rows = opts?.activeOnly
    ? await db
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.isActive, true))
        .orderBy(asc(subscriptionPlans.sortOrder), asc(subscriptionPlans.createdAt))
    : await db
        .select()
        .from(subscriptionPlans)
        .orderBy(asc(subscriptionPlans.sortOrder), asc(subscriptionPlans.createdAt));

  return rows.map(serializePlan);
}

export interface UpsertPlanInput {
  code?: string;
  tier: SubscriptionPlan;
  nameFa: string;
  nameEn: string;
  descriptionFa?: string;
  descriptionEn?: string;
  badgeFa?: string | null;
  badgeEn?: string | null;
  priceMonthlyIrt: number;
  priceAnnualIrt: number;
  priceMonthlyUsdCents: number;
  priceAnnualUsdCents: number;
  priceMonthlyEurCents: number;
  priceAnnualEurCents: number;
  includedSeats?: number;
  extraSeatMonthlyIrt?: number;
  extraSeatAnnualIrt?: number;
  extraSeatMonthlyUsdCents?: number;
  extraSeatAnnualUsdCents?: number;
  extraSeatMonthlyEurCents?: number;
  extraSeatAnnualEurCents?: number;
  maxSeats: number;
  allowsDesktopOnline: boolean;
  allowsCloudSync: boolean;
  allowsStorefront: boolean;
  trialDays: number;
  featuresFa: string[];
  featuresEn: string[];
  isActive: boolean;
  isFeatured: boolean;
  sortOrder: number;
}

export async function createSubscriptionPlan(
  auth: AuthContext,
  input: UpsertPlanInput,
  ipAddress: string | null,
): Promise<SubscriptionPlanDTO[]> {
  await ensureDefaultSubscriptionPlans();
  const cleanCode = (input.code || input.nameEn)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  if (!cleanCode || cleanCode.length < 2) {
    throw new Error('Plan code must contain at least 2 alphanumeric characters.');
  }

  const dup = await db
    .select({ id: subscriptionPlans.id })
    .from(subscriptionPlans)
    .where(eq(subscriptionPlans.code, cleanCode))
    .limit(1);
  if (dup.length > 0) {
    throw new Error(`A subscription plan with code "${cleanCode}" already exists.`);
  }

  const clampedMaxSeats = Math.max(1, Math.min(10000, Math.round(input.maxSeats)));
  const clampedIncludedSeats = Math.max(
    1,
    Math.min(clampedMaxSeats, Math.round(input.includedSeats ?? Math.min(3, clampedMaxSeats))),
  );

  const id = `plan_${crypto.randomBytes(5).toString('hex')}`;
  await db.insert(subscriptionPlans).values({
    id,
    code: cleanCode,
    tier: input.tier,
    nameFa: input.nameFa.trim(),
    nameEn: input.nameEn.trim(),
    descriptionFa: (input.descriptionFa ?? '').trim(),
    descriptionEn: (input.descriptionEn ?? '').trim(),
    badgeFa: input.badgeFa?.trim() || null,
    badgeEn: input.badgeEn?.trim() || null,
    priceMonthlyIrt: Math.max(0, Math.round(input.priceMonthlyIrt)),
    priceAnnualIrt: Math.max(0, Math.round(input.priceAnnualIrt)),
    priceMonthlyUsdCents: Math.max(0, Math.round(input.priceMonthlyUsdCents)),
    priceAnnualUsdCents: Math.max(0, Math.round(input.priceAnnualUsdCents)),
    priceMonthlyEurCents: Math.max(0, Math.round(input.priceMonthlyEurCents)),
    priceAnnualEurCents: Math.max(0, Math.round(input.priceAnnualEurCents)),
    includedSeats: clampedIncludedSeats,
    extraSeatMonthlyIrt: Math.max(0, Math.round(input.extraSeatMonthlyIrt ?? 0)),
    extraSeatAnnualIrt: Math.max(0, Math.round(input.extraSeatAnnualIrt ?? 0)),
    extraSeatMonthlyUsdCents: Math.max(0, Math.round(input.extraSeatMonthlyUsdCents ?? 0)),
    extraSeatAnnualUsdCents: Math.max(0, Math.round(input.extraSeatAnnualUsdCents ?? 0)),
    extraSeatMonthlyEurCents: Math.max(0, Math.round(input.extraSeatMonthlyEurCents ?? 0)),
    extraSeatAnnualEurCents: Math.max(0, Math.round(input.extraSeatAnnualEurCents ?? 0)),
    maxSeats: clampedMaxSeats,
    allowsDesktopOnline: Boolean(input.allowsDesktopOnline),
    allowsCloudSync: Boolean(input.allowsCloudSync),
    allowsStorefront: Boolean(input.allowsStorefront),
    trialDays: Math.max(0, Math.min(365, Math.round(input.trialDays))),
    featuresFa: input.featuresFa.map((s) => s.trim()).filter(Boolean),
    featuresEn: input.featuresEn.map((s) => s.trim()).filter(Boolean),
    isActive: Boolean(input.isActive),
    isFeatured: Boolean(input.isFeatured),
    isSystem: false,
    sortOrder: Math.round(input.sortOrder),
    updatedAt: new Date(),
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'platform.plan.created',
    entityType: 'subscription_plan',
    entityId: id,
    afterJson: {
      code: cleanCode,
      tier: input.tier,
      priceMonthlyIrt: input.priceMonthlyIrt,
      priceMonthlyUsdCents: input.priceMonthlyUsdCents,
    },
    ipAddress,
  });

  return listSubscriptionPlans();
}

export async function updateSubscriptionPlan(
  auth: AuthContext,
  planId: string,
  input: Partial<UpsertPlanInput>,
  ipAddress: string | null,
): Promise<SubscriptionPlanDTO[]> {
  await ensureDefaultSubscriptionPlans();
  const [existing] = await db
    .select()
    .from(subscriptionPlans)
    .where(eq(subscriptionPlans.id, planId))
    .limit(1);
  if (!existing) {
    throw new Error('Subscription plan not found.');
  }

  const patch: Partial<typeof subscriptionPlans.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (input.tier !== undefined) patch.tier = input.tier;
  if (input.nameFa !== undefined) patch.nameFa = input.nameFa.trim();
  if (input.nameEn !== undefined) patch.nameEn = input.nameEn.trim();
  if (input.descriptionFa !== undefined) patch.descriptionFa = input.descriptionFa.trim();
  if (input.descriptionEn !== undefined) patch.descriptionEn = input.descriptionEn.trim();
  if (input.badgeFa !== undefined) patch.badgeFa = input.badgeFa?.trim() || null;
  if (input.badgeEn !== undefined) patch.badgeEn = input.badgeEn?.trim() || null;
  if (input.priceMonthlyIrt !== undefined) {
    patch.priceMonthlyIrt = Math.max(0, Math.round(input.priceMonthlyIrt));
  }
  if (input.priceAnnualIrt !== undefined) {
    patch.priceAnnualIrt = Math.max(0, Math.round(input.priceAnnualIrt));
  }
  if (input.priceMonthlyUsdCents !== undefined) {
    patch.priceMonthlyUsdCents = Math.max(0, Math.round(input.priceMonthlyUsdCents));
  }
  if (input.priceAnnualUsdCents !== undefined) {
    patch.priceAnnualUsdCents = Math.max(0, Math.round(input.priceAnnualUsdCents));
  }
  if (input.priceMonthlyEurCents !== undefined) {
    patch.priceMonthlyEurCents = Math.max(0, Math.round(input.priceMonthlyEurCents));
  }
  if (input.priceAnnualEurCents !== undefined) {
    patch.priceAnnualEurCents = Math.max(0, Math.round(input.priceAnnualEurCents));
  }
  const effectiveMaxSeats =
    input.maxSeats !== undefined
      ? Math.max(1, Math.min(10000, Math.round(input.maxSeats)))
      : Math.max(1, Number(existing.maxSeats || 3));
  if (input.maxSeats !== undefined) {
    patch.maxSeats = effectiveMaxSeats;
  }
  if (input.includedSeats !== undefined) {
    patch.includedSeats = Math.max(
      1,
      Math.min(effectiveMaxSeats, Math.round(input.includedSeats)),
    );
  } else if (input.maxSeats !== undefined && Number(existing.includedSeats || 1) > effectiveMaxSeats) {
    patch.includedSeats = effectiveMaxSeats;
  }
  if (input.extraSeatMonthlyIrt !== undefined) {
    patch.extraSeatMonthlyIrt = Math.max(0, Math.round(input.extraSeatMonthlyIrt));
  }
  if (input.extraSeatAnnualIrt !== undefined) {
    patch.extraSeatAnnualIrt = Math.max(0, Math.round(input.extraSeatAnnualIrt));
  }
  if (input.extraSeatMonthlyUsdCents !== undefined) {
    patch.extraSeatMonthlyUsdCents = Math.max(0, Math.round(input.extraSeatMonthlyUsdCents));
  }
  if (input.extraSeatAnnualUsdCents !== undefined) {
    patch.extraSeatAnnualUsdCents = Math.max(0, Math.round(input.extraSeatAnnualUsdCents));
  }
  if (input.extraSeatMonthlyEurCents !== undefined) {
    patch.extraSeatMonthlyEurCents = Math.max(0, Math.round(input.extraSeatMonthlyEurCents));
  }
  if (input.extraSeatAnnualEurCents !== undefined) {
    patch.extraSeatAnnualEurCents = Math.max(0, Math.round(input.extraSeatAnnualEurCents));
  }
  if (input.allowsDesktopOnline !== undefined) {
    patch.allowsDesktopOnline = Boolean(input.allowsDesktopOnline);
  }
  if (input.allowsCloudSync !== undefined) {
    patch.allowsCloudSync = Boolean(input.allowsCloudSync);
  }
  if (input.allowsStorefront !== undefined) {
    patch.allowsStorefront = Boolean(input.allowsStorefront);
  }
  if (input.trialDays !== undefined) {
    patch.trialDays = Math.max(0, Math.min(365, Math.round(input.trialDays)));
  }
  if (input.featuresFa !== undefined) {
    patch.featuresFa = input.featuresFa.map((s) => s.trim()).filter(Boolean);
  }
  if (input.featuresEn !== undefined) {
    patch.featuresEn = input.featuresEn.map((s) => s.trim()).filter(Boolean);
  }
  if (input.isActive !== undefined) patch.isActive = Boolean(input.isActive);
  if (input.isFeatured !== undefined) patch.isFeatured = Boolean(input.isFeatured);
  if (input.sortOrder !== undefined) patch.sortOrder = Math.round(input.sortOrder);

  await db
    .update(subscriptionPlans)
    .set(patch)
    .where(eq(subscriptionPlans.id, planId));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'platform.plan.updated',
    entityType: 'subscription_plan',
    entityId: planId,
    afterJson: patch as Record<string, unknown>,
    ipAddress,
  });

  return listSubscriptionPlans();
}

export async function deleteSubscriptionPlan(
  auth: AuthContext,
  planId: string,
  ipAddress: string | null,
): Promise<SubscriptionPlanDTO[]> {
  await ensureDefaultSubscriptionPlans();
  const [existing] = await db
    .select()
    .from(subscriptionPlans)
    .where(eq(subscriptionPlans.id, planId))
    .limit(1);
  if (!existing) {
    throw new Error('Subscription plan not found.');
  }
  if (existing.isSystem) {
    throw new Error('Default system plans cannot be deleted. You can edit their pricing or deactivate them instead.');
  }

  const usedPayments = await db
    .select({ id: subscriptionPayments.id })
    .from(subscriptionPayments)
    .where(eq(subscriptionPayments.planId, planId))
    .limit(1);

  if (usedPayments.length > 0) {
    await db
      .update(subscriptionPlans)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(subscriptionPlans.id, planId));
  } else {
    await db.delete(subscriptionPlans).where(eq(subscriptionPlans.id, planId));
  }

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'platform.plan.deleted',
    entityType: 'subscription_plan',
    entityId: planId,
    ipAddress,
  });

  return listSubscriptionPlans();
}

export async function listPlatformPaymentGateways(): Promise<PlatformPaymentGatewayDTO[]> {
  await ensureDefaultPlatformGateways();
  const rows = await db
    .select()
    .from(platformPaymentGateways)
    .orderBy(asc(platformPaymentGateways.provider));
  const order: Record<string, number> = { zibal: 1, stripe: 2, paypal: 3 };
  return rows
    .sort((a, b) => (order[a.provider] ?? 9) - (order[b.provider] ?? 9))
    .map(serializeGateway);
}

export interface UpdatePlatformGatewayInput {
  enabled?: boolean;
  sandbox?: boolean;
  labelFa?: string;
  labelEn?: string;
  merchantId?: string | null;
  secretKey?: string | null;
  webhookSecret?: string | null;
  clearCredentials?: boolean;
}

export async function updatePlatformPaymentGateway(
  auth: AuthContext,
  provider: PlatformPaymentProvider,
  input: UpdatePlatformGatewayInput,
  ipAddress: string | null,
): Promise<PlatformPaymentGatewayDTO[]> {
  await ensureDefaultPlatformGateways();
  const [existing] = await db
    .select()
    .from(platformPaymentGateways)
    .where(eq(platformPaymentGateways.provider, provider))
    .limit(1);
  if (!existing) {
    throw new Error('Payment gateway provider not found.');
  }

  const patch: Partial<typeof platformPaymentGateways.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (typeof input.enabled === 'boolean') patch.enabled = input.enabled;
  if (typeof input.sandbox === 'boolean') patch.sandbox = input.sandbox;
  if (input.labelFa?.trim()) patch.labelFa = input.labelFa.trim();
  if (input.labelEn?.trim()) patch.labelEn = input.labelEn.trim();

  if (input.clearCredentials) {
    patch.merchantIdEnc = null;
    patch.merchantIdPreview = null;
    patch.secretKeyEnc = null;
    patch.webhookSecretEnc = null;
  } else {
    if (input.merchantId !== undefined && input.merchantId !== null && input.merchantId.trim().length > 0) {
      patch.merchantIdEnc = encryptGatewaySecret(input.merchantId);
      patch.merchantIdPreview = maskCredentialPreview(input.merchantId);
    }
    if (input.secretKey !== undefined && input.secretKey !== null && input.secretKey.trim().length > 0) {
      patch.secretKeyEnc = encryptGatewaySecret(input.secretKey);
    }
    if (input.webhookSecret !== undefined && input.webhookSecret !== null && input.webhookSecret.trim().length > 0) {
      patch.webhookSecretEnc = encryptGatewaySecret(input.webhookSecret);
    }
  }

  await db
    .update(platformPaymentGateways)
    .set(patch)
    .where(eq(platformPaymentGateways.provider, provider));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'platform.gateway.updated',
    entityType: 'platform_payment_gateway',
    entityId: provider,
    afterJson: {
      provider,
      enabled: patch.enabled ?? existing.enabled,
      sandbox: patch.sandbox ?? existing.sandbox,
      credentialsUpdated: Boolean(
        input.merchantId || input.secretKey || input.webhookSecret || input.clearCredentials,
      ),
    },
    ipAddress,
  });

  return listPlatformPaymentGateways();
}

export interface StripeGatewayTestResult {
  ok: boolean;
  mode: 'live' | 'test' | 'unknown';
  keyType: 'standard' | 'restricted' | 'invalid';
  checkoutReadable: boolean;
  customersReadable: boolean;
  message: string;
  warning?: string;
}

export async function testPlatformStripeGateway(
  secretKeyOverride?: string | null,
): Promise<StripeGatewayTestResult> {
  await ensureDefaultPlatformGateways();
  const [gateway] = await db
    .select()
    .from(platformPaymentGateways)
    .where(eq(platformPaymentGateways.provider, 'stripe'))
    .limit(1);

  const storedSecret = gateway?.secretKeyEnc
    ? decryptGatewaySecret(gateway.secretKeyEnc)
    : null;
  const stripeKey =
    secretKeyOverride?.trim() ||
    storedSecret ||
    process.env.STRIPE_SECRET_KEY?.trim() ||
    null;

  if (!stripeKey) {
    return {
      ok: false,
      mode: 'unknown',
      keyType: 'invalid',
      checkoutReadable: false,
      customersReadable: false,
      message: 'No Stripe Secret Key is configured yet. Paste your sk_live_... or rk_live_... key and try again.',
    };
  }

  if (stripeKey.startsWith('pk_')) {
    return {
      ok: false,
      mode: stripeKey.startsWith('pk_live_') ? 'live' : 'test',
      keyType: 'invalid',
      checkoutReadable: false,
      customersReadable: false,
      message:
        'You entered a Publishable Key (pk_...). Stripe Checkout requires a Secret Key (sk_live_...) or a Restricted Key (rk_live_...) with Checkout Sessions Write permission.',
    };
  }

  const keyType: 'standard' | 'restricted' | 'invalid' = stripeKey.startsWith('rk_')
    ? 'restricted'
    : stripeKey.startsWith('sk_')
      ? 'standard'
      : 'invalid';
  const mode: 'live' | 'test' | 'unknown' =
    stripeKey.startsWith('sk_live_') || stripeKey.startsWith('rk_live_')
      ? 'live'
      : stripeKey.startsWith('sk_test_') || stripeKey.startsWith('rk_test_')
        ? 'test'
        : 'unknown';

  try {
    const [checkoutReadRes, checkoutWriteRes, custRes, invRes, portalWriteRes] =
      await Promise.all([
        fetch('https://api.stripe.com/v1/checkout/sessions?limit=1', {
          method: 'GET',
          headers: { Authorization: `Bearer ${stripeKey}` },
          signal: AbortSignal.timeout(10_000),
        }),
        // Stripe checks API key Write permissions (403) before validating required parameters (400),
        // so an empty POST safely confirms Checkout Sessions: Write without creating any session.
        fetch('https://api.stripe.com/v1/checkout/sessions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${stripeKey}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: '',
          signal: AbortSignal.timeout(10_000),
        }),
        fetch('https://api.stripe.com/v1/customers?limit=1', {
          method: 'GET',
          headers: { Authorization: `Bearer ${stripeKey}` },
          signal: AbortSignal.timeout(10_000),
        }),
        fetch('https://api.stripe.com/v1/invoices?limit=1', {
          method: 'GET',
          headers: { Authorization: `Bearer ${stripeKey}` },
          signal: AbortSignal.timeout(10_000),
        }),
        fetch('https://api.stripe.com/v1/billing_portal/sessions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${stripeKey}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: '',
          signal: AbortSignal.timeout(10_000),
        }),
      ]);

    const checkoutJson = (await checkoutReadRes.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    const checkoutWriteJson = (await checkoutWriteRes.json().catch(() => ({}))) as {
      error?: { message?: string };
    };

    if (checkoutReadRes.status === 401 || checkoutWriteRes.status === 401) {
      return {
        ok: false,
        mode,
        keyType,
        checkoutReadable: false,
        customersReadable: false,
        message:
          checkoutJson.error?.message ||
          'Stripe rejected this API key (401 Unauthorized). Check that the key is complete and not revoked.',
      };
    }

    if (checkoutReadRes.status === 403 || checkoutWriteRes.status === 403) {
      return {
        ok: false,
        mode,
        keyType,
        checkoutReadable: checkoutReadRes.ok,
        customersReadable: custRes.ok,
        message:
          checkoutWriteJson.error?.message ||
          'This Restricted Key (rk_...) does not have Checkout Sessions: Write permission. In Stripe Dashboard → Developers → API keys → edit this key and set Checkout Sessions to Write.',
      };
    }

    if (!checkoutReadRes.ok) {
      return {
        ok: false,
        mode,
        keyType,
        checkoutReadable: false,
        customersReadable: custRes.ok,
        message:
          checkoutJson.error?.message ||
          `Stripe API returned HTTP ${checkoutReadRes.status}.`,
      };
    }

    const warnings: string[] = [];
    if (custRes.status === 403) {
      warnings.push('Customers permission is disabled on this key (recommended: Customers Write).');
    }
    if (invRes.status === 403) {
      warnings.push('Invoices permission is disabled on this key (recommended: Invoices Write for PDF receipts).');
    }
    if (portalWriteRes.status === 403) {
      warnings.push('Customer Portal Write permission is disabled (optional, needed for Manage Billing button).');
    }
    if (gateway && gateway.sandbox && mode === 'live') {
      warnings.push(
        'Gateway is currently set to Sandbox Test mode while using a Live key. Switch the card toggle to "Live Production" and save.',
      );
    } else if (gateway && !gateway.sandbox && mode === 'test') {
      warnings.push(
        'Gateway is currently set to Live Production mode while using a Test key.',
      );
    }

    return {
      ok: true,
      mode,
      keyType,
      checkoutReadable: true,
      customersReadable: custRes.ok,
      message: `Connected to Stripe (${mode.toUpperCase()} · ${keyType === 'restricted' ? 'Restricted Key · Write Verified' : 'Standard Secret Key'}).`,
      warning: warnings.length > 0 ? warnings.join(' ') : undefined,
    };
  } catch (err) {
    return {
      ok: false,
      mode,
      keyType,
      checkoutReadable: false,
      customersReadable: false,
      message:
        err instanceof Error
          ? `Could not reach Stripe API: ${err.message}`
          : 'Could not reach Stripe API.',
    };
  }
}

export async function listPlatformBillingPayments(
  limit = 60,
): Promise<SubscriptionPaymentDTO[]> {
  const rows = await db
    .select({
      payment: subscriptionPayments,
      userEmail: users.email,
      userName: users.fullName,
    })
    .from(subscriptionPayments)
    .leftJoin(users, eq(subscriptionPayments.userId, users.id))
    .orderBy(desc(subscriptionPayments.createdAt))
    .limit(Math.max(1, Math.min(200, limit)));

  return rows.map(({ payment, userEmail, userName }) => ({
    id: payment.id,
    userId: payment.userId,
    userEmail: userEmail ?? undefined,
    userName: userName ?? undefined,
    organizationId: payment.organizationId ?? null,
    planId: payment.planId,
    planCode: payment.planCode,
    billingCycle: normalizeBillingCycle(payment.billingCycle),
    seatCount: Math.max(1, Number(payment.seatCount || 1)),
    checkoutMode: normalizeCheckoutMode(payment.checkoutMode),
    market: payment.market === 'iran' ? 'iran' : 'global',
    provider: (
      payment.provider === 'zibal' || payment.provider === 'paypal'
        ? payment.provider
        : 'stripe'
    ) as PlatformPaymentProvider,
    currency: (
      payment.currency === 'USD' ||
      payment.currency === 'EUR' ||
      payment.currency === 'GBP' ||
      payment.currency === 'AED'
        ? payment.currency
        : 'IRT'
    ) as BillingCurrency,
    amountMinor: Number(payment.amountMinor || 0),
    status: (
      payment.status === 'paid' ||
      payment.status === 'failed' ||
      payment.status === 'cancelled'
        ? payment.status
        : 'pending'
    ) as SubscriptionPaymentDTO['status'],
    refId: payment.refId ?? null,
    sandbox: Boolean(payment.sandbox),
    verifiedAt: payment.verifiedAt ? payment.verifiedAt.toISOString() : null,
    createdAt: payment.createdAt.toISOString(),
  }));
}

export interface DesktopDownloadLinks {
  version: string;
  releasesUrl: string;
  windowsUrl: string;
  macArmUrl: string;
  macIntelUrl: string;
  linuxUrl: string;
}

function sanitizeSafeHttpUrl(raw: string | undefined, fallback: string): string {
  const trimmed = raw?.trim();
  if (!trimmed) return fallback;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed.replace(/\/+$/, '');
    }
  } catch {
    // fallback below
  }
  return fallback;
}

export async function getDesktopDownloadLinks(): Promise<DesktopDownloadLinks> {
  return getStoredDesktopDownloadLinks();
}

export async function activateOrganizationCloudTrial(
  auth: AuthContext,
  ipAddress: string | null,
) {
  await ensureDefaultSubscriptionPlans();

  const [userRow] = await db
    .select()
    .from(users)
    .where(eq(users.id, auth.userId))
    .limit(1);
  if (!userRow) {
    throw new Error('User account not found.');
  }

  let orgRow: typeof organizations.$inferSelect | null = null;
  if (auth.organizationId) {
    const [foundOrg] = await db
      .select()
      .from(organizations)
      .where(eq(organizations.id, auth.organizationId))
      .limit(1);
    orgRow = foundOrg ?? null;
  }

  const allPlans = await listSubscriptionPlans({ activeOnly: true });
  const proPlan =
    allPlans.find((p) => p.code === 'pro') ??
    allPlans.find((p) => p.tier === 'pro') ??
    null;
  const trialDays = Math.max(
    1,
    Math.min(90, proPlan && proPlan.trialDays > 0 ? proPlan.trialDays : 30),
  );
  const targetMaxSeats = proPlan
    ? Math.max(proPlan.includedSeats, Math.min(proPlan.maxSeats, 10))
    : 10;

  const currentSub = resolveUserSubscription(userRow, orgRow, {
    defaultTrialDays: trialDays,
  });

  if (currentSub.hasCloudPanelAccess) {
    throw new Error('Your cloud workspace subscription or trial is already active.');
  }
  if (currentSub.trialUsed) {
    throw new Error(
      `The ${trialDays}-day free cloud trial has already been used for this organization or account. Please upgrade to Pro or use the free Desktop edition.`,
    );
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + trialDays * 24 * 60 * 60 * 1000);

  // Atomic conditional update to prevent concurrent double-activation of the one-time trial
  if (orgRow) {
    const updatedOrg = await db
      .update(organizations)
      .set({
        subscriptionPlan: 'pro',
        subscriptionPlanId: proPlan?.id ?? 'plan_pro',
        subscriptionStatus: 'trial',
        subscriptionExpiresAt: expiresAt,
        trialUsedAt: now,
        maxSeats: targetMaxSeats,
      })
      .where(
        and(eq(organizations.id, orgRow.id), isNull(organizations.trialUsedAt)),
      )
      .returning({ id: organizations.id });

    if (updatedOrg.length === 0) {
      throw new Error(
        `The ${trialDays}-day free cloud trial has already been activated for this organization.`,
      );
    }

    await db
      .update(users)
      .set({
        subscriptionPlan: 'pro',
        subscriptionPlanId: proPlan?.id ?? 'plan_pro',
        subscriptionStatus: 'trial',
        subscriptionExpiresAt: expiresAt,
        trialUsedAt: userRow.trialUsedAt ?? now,
        desktopOnlineAccess: true,
        maxSeatsOverride: targetMaxSeats,
      })
      .where(eq(users.id, auth.userId));
  } else {
    const updatedUser = await db
      .update(users)
      .set({
        subscriptionPlan: 'pro',
        subscriptionPlanId: proPlan?.id ?? 'plan_pro',
        subscriptionStatus: 'trial',
        subscriptionExpiresAt: expiresAt,
        trialUsedAt: now,
        desktopOnlineAccess: true,
        maxSeatsOverride: targetMaxSeats,
      })
      .where(and(eq(users.id, auth.userId), isNull(users.trialUsedAt)))
      .returning({ id: users.id });

    if (updatedUser.length === 0) {
      throw new Error(
        `The ${trialDays}-day free cloud trial has already been activated for this account.`,
      );
    }
  }

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'billing.trial.activated',
    entityType: 'organization',
    entityId: auth.organizationId ?? auth.userId,
    afterJson: {
      planCode: proPlan?.code ?? 'pro',
      trialDays,
      expiresAt: expiresAt.toISOString(),
    },
    ipAddress,
  });

  const [subscription, userWorkspaces, rawState] = await Promise.all([
    getUserEffectiveSubscription(auth.userId, auth.organizationId),
    getUserWorkspaces(auth.userId),
    getWorkspaceState(auth.workspaceId),
  ]);

  return {
    subscription,
    workspaces: userWorkspaces,
    state: redactWorkspaceStateForAuth(rawState, auth.permissions, {
      userId: auth.userId,
      dataScope: auth.dataScope,
      departmentUserIds: auth.departmentUserIds,
    }),
    trialDays,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function getBillingCatalogForUser(auth: AuthContext) {
  const [
    plans,
    gateways,
    subscription,
    myPayments,
    desktopDownloadLinks,
    seatStats,
    fxSnap,
    userRow,
    orgRow,
  ] = await Promise.all([
    listSubscriptionPlans({ activeOnly: true }),
    listPlatformPaymentGateways(),
    getUserEffectiveSubscription(auth.userId, auth.organizationId),
    db
      .select()
      .from(subscriptionPayments)
      .where(
        auth.organizationId
          ? eq(subscriptionPayments.organizationId, auth.organizationId)
          : eq(subscriptionPayments.userId, auth.userId),
      )
      .orderBy(desc(subscriptionPayments.createdAt))
      .limit(20),
    getDesktopDownloadLinks(),
    auth.organizationId
      ? getOrganizationSeatUsage(auth.organizationId)
      : Promise.resolve({
          activeMembers: 1,
          pendingInvites: 0,
          purchasedSeats: 3,
          subscriptionPlanId: null as string | null,
        }),
    auth.workspaceId ? getWorkspaceFxRates(auth.workspaceId).catch(() => null) : Promise.resolve(null),
    db
      .select({ stripeCustomerId: users.stripeCustomerId })
      .from(users)
      .where(eq(users.id, auth.userId))
      .limit(1)
      .then((rows) => rows[0] ?? null),
    auth.organizationId
      ? db
          .select({ stripeCustomerId: organizations.stripeCustomerId })
          .from(organizations)
          .where(eq(organizations.id, auth.organizationId))
          .limit(1)
          .then((rows) => rows[0] ?? null)
      : Promise.resolve(null),
  ]);

  const lastPaidPlanPayment = myPayments.find(
    (p) => p.status === 'paid' && p.checkoutMode !== 'add_seats',
  );
  const expiresMs = subscription.expiresAt
    ? new Date(subscription.expiresAt).getTime()
    : 0;
  const remainingDays =
    expiresMs > Date.now()
      ? Math.max(1, Math.ceil((expiresMs - Date.now()) / (24 * 60 * 60 * 1000)))
      : null;
  const currentBillingCycle: BillingCycle | null =
    lastPaidPlanPayment?.billingCycle === 'one_time'
      ? 'one_time'
      : lastPaidPlanPayment?.billingCycle === 'annual'
        ? 'annual'
        : lastPaidPlanPayment?.billingCycle === 'monthly'
          ? 'monthly'
          : remainingDays && remainingDays > 35
            ? 'annual'
            : subscription.status === 'active' && subscription.plan !== 'free'
              ? 'monthly'
              : null;

  const stripeGw = gateways.find((g) => g.provider === 'stripe');
  const stripeCustomerId = orgRow?.stripeCustomerId || userRow?.stripeCustomerId || null;

  return {
    plans,
    gateways: gateways
      .filter((g) => g.enabled)
      .map((g) => ({
        provider: g.provider,
        market: g.market,
        sandbox: g.sandbox,
        labelFa: g.labelFa,
        labelEn: g.labelEn,
        supportedCurrencies: g.supportedCurrencies,
      })),
    subscription,
    seatUsage: {
      activeMembers: Math.max(1, seatStats.activeMembers),
      pendingInvites: seatStats.pendingInvites,
      purchasedSeats: Math.max(1, subscription.maxSeats || seatStats.purchasedSeats),
      currentPlanId: seatStats.subscriptionPlanId,
      currentBillingCycle,
      remainingDays,
    },
    billingFxRates: {
      GBP: fxSnap?.rates.GBP ?? 0.79,
      AED: fxSnap?.rates.AED ?? 3.6725,
    },
    billingPortal: {
      customerLinked: Boolean(stripeCustomerId),
      stripeEnabled: Boolean(stripeGw?.enabled),
      hasLiveKey: Boolean(stripeGw?.hasSecretKey || stripeGw?.envConfigured),
    },
    desktopDownloadLinks,
    payments: myPayments.map((p) => ({
      id: p.id,
      userId: p.userId,
      organizationId: p.organizationId ?? null,
      planId: p.planId,
      planCode: p.planCode,
      billingCycle: normalizeBillingCycle(p.billingCycle),
      seatCount: Math.max(1, Number(p.seatCount || 1)),
      checkoutMode: normalizeCheckoutMode(p.checkoutMode),
      market: (p.market === 'iran' ? 'iran' : 'global') as BillingMarket,
      provider: p.provider as PlatformPaymentProvider,
      currency: p.currency as BillingCurrency,
      amountMinor: Number(p.amountMinor || 0),
      status: p.status as SubscriptionPaymentDTO['status'],
      refId: p.refId ?? null,
      sandbox: Boolean(p.sandbox),
      verifiedAt: p.verifiedAt ? p.verifiedAt.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
    })),
  };
}

function buildLocalSandboxCheckout(paymentId: string, appBaseUrl: string) {
  const authority = `sim_${crypto.randomBytes(12).toString('hex')}`;
  const cleanBase = appBaseUrl.replace(/\/$/, '');
  return {
    authority,
    paymentUrl: `${cleanBase}/?subPaySim=${encodeURIComponent(paymentId)}`,
    isLocalSandbox: true,
  };
}

async function getPayPalAccessToken(
  clientId: string,
  clientSecret: string,
  sandbox: boolean,
): Promise<string> {
  const base = sandbox
    ? 'https://api-m.sandbox.paypal.com'
    : 'https://api-m.paypal.com';
  const basic = Buffer.from(`${clientId}:${clientSecret}`, 'utf8').toString('base64');
  const res = await fetch(`${base}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    error_description?: string;
  };
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || 'PayPal authentication failed.');
  }
  return data.access_token;
}

async function saveStripeCustomerIdForPayment(
  userId: string,
  organizationId: string | null | undefined,
  stripeCustomerId: string | null | undefined,
): Promise<void> {
  const cleanId = stripeCustomerId?.trim();
  if (!cleanId) return;
  await db
    .update(users)
    .set({ stripeCustomerId: cleanId })
    .where(eq(users.id, userId));
  if (organizationId) {
    await db
      .update(organizations)
      .set({ stripeCustomerId: cleanId })
      .where(eq(organizations.id, organizationId));
  }
}

export async function createStripeBillingPortalSession(
  auth: AuthContext,
  appBaseUrl: string,
  ipAddress: string | null,
): Promise<{ url: string | null; live: boolean; notice?: string }> {
  await ensureDefaultPlatformGateways();
  const [gw] = await db
    .select()
    .from(platformPaymentGateways)
    .where(eq(platformPaymentGateways.provider, 'stripe'))
    .limit(1);

  const secretKey =
    (gw?.secretKeyEnc ? decryptGatewaySecret(gw.secretKeyEnc) : '') ||
    process.env.STRIPE_SECRET_KEY?.trim() ||
    '';

  const [userRow] = await db
    .select({ stripeCustomerId: users.stripeCustomerId })
    .from(users)
    .where(eq(users.id, auth.userId))
    .limit(1);
  const orgRow = auth.organizationId
    ? await db
        .select({ stripeCustomerId: organizations.stripeCustomerId })
        .from(organizations)
        .where(eq(organizations.id, auth.organizationId))
        .limit(1)
        .then((rows) => rows[0] ?? null)
    : null;

  const customerId = orgRow?.stripeCustomerId || userRow?.stripeCustomerId || null;
  if (!secretKey) {
    return {
      url: null,
      live: false,
      notice:
        'Stripe secret key is not configured yet. Billing Portal launches automatically once live Stripe credentials are added.',
    };
  }
  if (!customerId) {
    return {
      url: null,
      live: false,
      notice:
        'No Stripe customer profile is linked to this organization yet. Complete your first Stripe checkout to activate Billing Portal & VAT receipts.',
    };
  }

  const returnUrl = `${appBaseUrl.replace(/\/$/, '')}/`;
  const params = new URLSearchParams();
  params.set('customer', customerId);
  params.set('return_url', returnUrl);

  const res = await fetch('https://api.stripe.com/v1/billing_portal/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params.toString(),
    signal: AbortSignal.timeout(10_000),
  });
  const json = (await res.json().catch(() => ({}))) as {
    url?: string;
    error?: { message?: string };
  };
  if (!res.ok || !json.url) {
    throw new Error(
      json.error?.message || 'Unable to create Stripe Billing Portal session.',
    );
  }

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'billing.stripe_portal.opened',
    entityType: 'organization',
    entityId: auth.organizationId ?? auth.userId,
    ipAddress,
  });

  return { url: json.url, live: true };
}

async function activatePaidSubscription(
  payment: typeof subscriptionPayments.$inferSelect,
  plan: typeof subscriptionPlans.$inferSelect,
  refId: string,
  ipAddress: string | null,
) {
  const now = new Date();
  const isAddSeats = payment.checkoutMode === 'add_seats';
  const isMaintenanceRenewal = payment.checkoutMode === 'maintenance_renewal';
  const isPerpetualLan = isPerpetualLanCode(plan.code);
  const durationDays =
    isPerpetualLan || payment.billingCycle === 'annual' || payment.billingCycle === 'one_time'
      ? DEFAULT_MAINTENANCE_DAYS
      : 30;
  const maxAllowed = Math.max(1, Number(plan.maxSeats || 3));
  const includedSeats = Math.max(1, Math.min(maxAllowed, Number(plan.includedSeats || 3)));
  const purchasedSeats = Math.max(
    includedSeats,
    Math.min(maxAllowed, Number(payment.seatCount || includedSeats)),
  );

  const isProLanPlan = isPerpetualLan;
  const tier: SubscriptionPlan =
    plan.tier === 'enterprise' || plan.tier === 'pro' ? plan.tier : 'free';
  const allowsOnline = isProLanPlan
    ? false
    : Boolean(plan.allowsDesktopOnline || tier !== 'free');

  await db
    .update(subscriptionPayments)
    .set({
      status: 'paid',
      refId,
      verifiedAt: now,
    })
    .where(eq(subscriptionPayments.id, payment.id));

  let resolvedExpiresAt = new Date(
    now.getTime() + durationDays * 24 * 60 * 60 * 1000,
  );
  if (isMaintenanceRenewal) {
    // Extend updates & support maintenance from current future end date if still active
    const existingEnd = payment.organizationId
      ? await db
          .select({ subscriptionExpiresAt: organizations.subscriptionExpiresAt })
          .from(organizations)
          .where(eq(organizations.id, payment.organizationId))
          .limit(1)
          .then((r) => r[0]?.subscriptionExpiresAt ?? null)
      : await db
          .select({ subscriptionExpiresAt: users.subscriptionExpiresAt })
          .from(users)
          .where(eq(users.id, payment.userId))
          .limit(1)
          .then((r) => r[0]?.subscriptionExpiresAt ?? null);
    const baseMs =
      existingEnd && existingEnd.getTime() > now.getTime()
        ? existingEnd.getTime()
        : now.getTime();
    resolvedExpiresAt = new Date(baseMs + DEFAULT_MAINTENANCE_DAYS * 24 * 60 * 60 * 1000);
  }

  if (isAddSeats) {
    // Mid-cycle prorated seat top-up: preserve existing expiry date and raise seat capacity
    if (payment.organizationId) {
      const [org] = await db
        .select({
          maxSeats: organizations.maxSeats,
          subscriptionExpiresAt: organizations.subscriptionExpiresAt,
        })
        .from(organizations)
        .where(eq(organizations.id, payment.organizationId))
        .limit(1);
      const nextSeats = Math.max(Number(org?.maxSeats || 1), purchasedSeats);
      if (org?.subscriptionExpiresAt) {
        resolvedExpiresAt = org.subscriptionExpiresAt;
      }
      await db
        .update(organizations)
        .set({ maxSeats: nextSeats })
        .where(eq(organizations.id, payment.organizationId));
      await db
        .update(users)
        .set({ maxSeatsOverride: nextSeats })
        .where(eq(users.id, payment.userId));
    } else {
      const [u] = await db
        .select({
          maxSeatsOverride: users.maxSeatsOverride,
          subscriptionExpiresAt: users.subscriptionExpiresAt,
        })
        .from(users)
        .where(eq(users.id, payment.userId))
        .limit(1);
      const nextSeats = Math.max(Number(u?.maxSeatsOverride || 1), purchasedSeats);
      if (u?.subscriptionExpiresAt) {
        resolvedExpiresAt = u.subscriptionExpiresAt;
      }
      await db
        .update(users)
        .set({ maxSeatsOverride: nextSeats })
        .where(eq(users.id, payment.userId));
    }
  } else {
    await db
      .update(users)
      .set({
        subscriptionPlan: tier,
        subscriptionPlanId: plan.id,
        subscriptionStatus: 'active',
        subscriptionExpiresAt: resolvedExpiresAt,
        desktopOnlineAccess: allowsOnline,
        maxSeatsOverride: purchasedSeats,
      })
      .where(eq(users.id, payment.userId));

    if (payment.organizationId) {
      await db
        .update(organizations)
        .set({
          subscriptionPlan: tier,
          subscriptionPlanId: plan.id,
          subscriptionStatus: 'active',
          subscriptionExpiresAt: resolvedExpiresAt,
          maxSeats: purchasedSeats,
        })
        .where(eq(organizations.id, payment.organizationId));
    }
  }

  const [userRow] = await db
    .select({ email: users.email, fullName: users.fullName })
    .from(users)
    .where(eq(users.id, payment.userId))
    .limit(1);

  let issuedLicenseKey: string | null = null;
  if (isProLanPlan) {
    const orgRow = payment.organizationId
      ? await db
          .select({ nameEn: organizations.nameEn, nameFa: organizations.nameFa })
          .from(organizations)
          .where(eq(organizations.id, payment.organizationId))
          .limit(1)
          .then((r) => r[0] ?? null)
      : null;
    const issued = issueSignedDesktopLicense({
      plan: plan.code === 'enterprise_lan' ? 'enterprise_lan' : 'pro_lan',
      licenseModel: 'perpetual',
      maxSeats: purchasedSeats,
      updatesUntil: resolvedExpiresAt,
      graceDays: DEFAULT_LICENSE_GRACE_DAYS,
      licenseeEmail: userRow?.email ?? 'subscriber@brandyar.local',
      orgName: orgRow?.nameEn || orgRow?.nameFa || userRow?.fullName || 'Brandyar Office',
      paymentId: payment.id,
    });
    issuedLicenseKey = issued.licenseKey;
    await recordAuditLog({
      organizationId: payment.organizationId,
      workspaceId: payment.workspaceId,
      actorUserId: payment.userId,
      actorEmail: userRow?.email ?? 'subscriber@brandyar.local',
      actorName: userRow?.fullName ?? 'Subscriber',
      action: 'desktop.license.issued',
      entityType: 'desktop_license',
      entityId: issued.payload.licId,
      afterJson: {
        ...issued.payload,
        licenseKey: issued.licenseKey,
        issuedBy: isMaintenanceRenewal ? 'maintenance_renewal' : 'billing_checkout',
      },
      ipAddress,
    });
  }

  await recordAuditLog({
    organizationId: payment.organizationId,
    workspaceId: payment.workspaceId,
    actorUserId: payment.userId,
    actorEmail: userRow?.email ?? 'subscriber@brandyar.local',
    actorName: userRow?.fullName ?? 'Subscriber',
    action: isAddSeats
      ? 'billing.seats.added'
      : isMaintenanceRenewal
        ? 'billing.maintenance.renewed'
        : 'billing.subscription.activated',
    entityType: 'subscription_payment',
    entityId: payment.id,
    afterJson: {
      planCode: plan.code,
      tier,
      billingCycle: payment.billingCycle,
      seatCount: purchasedSeats,
      checkoutMode: normalizeCheckoutMode(payment.checkoutMode),
      provider: payment.provider,
      currency: payment.currency,
      amountMinor: payment.amountMinor,
      refId,
      expiresAt: resolvedExpiresAt.toISOString(),
      ...(issuedLicenseKey ? { hasDesktopLicense: true, licenseModel: 'perpetual' } : {}),
    },
    ipAddress,
  });

  return {
    planCode: plan.code,
    tier,
    seatCount: purchasedSeats,
    expiresAt: resolvedExpiresAt.toISOString(),
    refId,
    ...(issuedLicenseKey ? { issuedLicenseKey } : {}),
  };
}

export async function initiateSubscriptionCheckout(
  auth: AuthContext,
  input: {
    planId: string;
    billingCycle: BillingCycle;
    provider: PlatformPaymentProvider;
    currency: BillingCurrency;
    seatCount?: number;
    checkoutMode?: CheckoutMode;
  },
  appBaseUrl: string,
  ipAddress: string | null,
) {
  await ensureDefaultSubscriptionPlans();
  await ensureDefaultPlatformGateways();

  const [plan] = await db
    .select()
    .from(subscriptionPlans)
    .where(eq(subscriptionPlans.id, input.planId))
    .limit(1);
  if (!plan || !plan.isActive) {
    throw new Error('Selected subscription plan is not available.');
  }

  const checkoutMode: CheckoutMode = normalizeCheckoutMode(input.checkoutMode);
  const isPerpetualLan = isPerpetualLanCode(plan.code);

  const [currentSub, seatStats] = await Promise.all([
    getUserEffectiveSubscription(auth.userId, auth.organizationId),
    auth.organizationId
      ? getOrganizationSeatUsage(auth.organizationId)
      : Promise.resolve({
          activeMembers: 1,
          pendingInvites: 0,
          purchasedSeats: 3,
          subscriptionPlanId: null as string | null,
        }),
  ]);

  const requestedSeats =
    typeof input.seatCount === 'number' && Number.isFinite(input.seatCount)
      ? Math.floor(input.seatCount)
      : Math.max(Number(plan.includedSeats || 3), seatStats.activeMembers);

  if (requestedSeats > Number(plan.maxSeats || 3)) {
    throw new Error(
      `This plan supports up to ${plan.maxSeats} active seats. Please choose a higher tier for larger teams.`,
    );
  }

  if (plan.tier !== 'free' && requestedSeats < seatStats.activeMembers) {
    throw new Error(
      `Your organization currently has ${seatStats.activeMembers} active members. Select at least ${seatStats.activeMembers} seats or deactivate unused members first.`,
    );
  }

  if (checkoutMode === 'maintenance_renewal' && !isPerpetualLan) {
    throw new Error(
      'Annual updates & support renewal is only available for perpetual LAN licenses.',
    );
  }

  if (isPerpetualLan && checkoutMode === 'plan' && input.billingCycle === 'monthly') {
    throw new Error(
      'LAN is licensed as a one-time perpetual purchase with 1 year of included updates & support.',
    );
  }

  const isAnnualOnlyPlan =
    plan.tier !== 'free' &&
    !isPerpetualLan &&
    Number(plan.priceMonthlyIrt || 0) === 0 &&
    Number(plan.priceAnnualIrt || 0) > 0 &&
    Number(plan.priceMonthlyUsdCents || 0) === 0 &&
    Number(plan.priceAnnualUsdCents || 0) > 0;
  if (isAnnualOnlyPlan && input.billingCycle !== 'annual') {
    throw new Error('This plan is billed annually only.');
  }

  let effectiveCycle: BillingCycle = isPerpetualLan
    ? checkoutMode === 'maintenance_renewal'
      ? 'annual'
      : 'one_time'
    : isAnnualOnlyPlan
      ? 'annual'
      : input.billingCycle === 'one_time'
        ? 'annual'
        : input.billingCycle;
  let amountMinor = 0;
  let effectiveSeats = Math.max(
    Math.max(1, Number(plan.includedSeats || 3)),
    Math.min(Math.max(1, Number(plan.maxSeats || 3)), requestedSeats),
  );
  let proratedDaysNote: number | null = null;
  let addedSeatsCount = 0;

  const market: BillingMarket = input.currency === 'IRT' ? 'iran' : 'global';

  const fxSnap = auth.workspaceId
    ? await getWorkspaceFxRates(auth.workspaceId).catch(() => null)
    : null;
  const subFxRates = {
    GBP: fxSnap?.rates.GBP ?? 0.79,
    AED: fxSnap?.rates.AED ?? 3.6725,
  };

  if (checkoutMode === 'add_seats') {
    if (
      currentSub.plan === 'free' ||
      currentSub.status !== 'active' ||
      currentSub.isExpired ||
      !currentSub.expiresAt
    ) {
      throw new Error(
        'Mid-cycle prorated seat top-up requires an active paid subscription. Please purchase or renew a full plan instead.',
      );
    }
    if (
      (seatStats.subscriptionPlanId && plan.id !== seatStats.subscriptionPlanId) ||
      (!seatStats.subscriptionPlanId && plan.tier !== currentSub.plan)
    ) {
      throw new Error(
        'Mid-cycle seat top-ups must match your active subscription plan. Choose full checkout to switch plans.',
      );
    }
    const currentPurchasedSeats = Math.max(
      1,
      currentSub.maxSeats || seatStats.purchasedSeats,
    );
    if (effectiveSeats <= currentPurchasedSeats) {
      throw new Error(
        `Select more than your current ${currentPurchasedSeats} seats to add capacity.`,
      );
    }
    const expiresMs = new Date(currentSub.expiresAt).getTime();
    const remainingMs = expiresMs - Date.now();
    if (remainingMs <= 0) {
      throw new Error('Your current billing cycle has expired. Please renew your plan.');
    }

    const [lastPaid] = await db
      .select({ billingCycle: subscriptionPayments.billingCycle })
      .from(subscriptionPayments)
      .where(
        and(
          auth.organizationId
            ? eq(subscriptionPayments.organizationId, auth.organizationId)
            : eq(subscriptionPayments.userId, auth.userId),
          eq(subscriptionPayments.status, 'paid'),
          eq(subscriptionPayments.checkoutMode, 'plan'),
        ),
      )
      .orderBy(desc(subscriptionPayments.createdAt))
      .limit(1);

    const remainingDays = Math.max(1, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));
    effectiveCycle =
      lastPaid?.billingCycle === 'annual'
        ? 'annual'
        : lastPaid?.billingCycle === 'monthly'
          ? 'monthly'
          : remainingDays > 35
            ? 'annual'
            : 'monthly';
    const totalCycleDays = effectiveCycle === 'annual' ? 365 : 30;
    const clampedRemainingDays = Math.min(totalCycleDays, remainingDays);
    proratedDaysNote = clampedRemainingDays;
    addedSeatsCount = effectiveSeats - currentPurchasedSeats;

    const targetPricing = computePlanSeatPricing(
      plan,
      effectiveSeats,
      input.currency,
      effectiveCycle,
      subFxRates,
    );
    const currentPricing = computePlanSeatPricing(
      plan,
      currentPurchasedSeats,
      input.currency,
      effectiveCycle,
      subFxRates,
    );
    const fullCycleDelta = Math.max(
      0,
      targetPricing.totalMinor - currentPricing.totalMinor,
    );
    if (fullCycleDelta <= 0) {
      throw new Error(
        'Extra seat pricing is not configured for this plan and currency.',
      );
    }

    const minCharge = input.currency === 'IRT' ? 1_000 : 100;
    amountMinor = Math.max(
      minCharge,
      Math.round((fullCycleDelta * clampedRemainingDays) / totalCycleDays),
    );
  } else if (checkoutMode === 'maintenance_renewal') {
    const basePricing = computePlanSeatPricing(
      plan,
      effectiveSeats,
      input.currency,
      'one_time',
      subFxRates,
    );
    effectiveSeats = basePricing.effectiveSeats;
    const minCharge = input.currency === 'IRT' ? 1_000 : 100;
    amountMinor = Math.max(
      minCharge,
      Math.round(basePricing.totalMinor * PERPETUAL_MAINTENANCE_RENEWAL_RATIO),
    );
  } else {
    const pricing = computePlanSeatPricing(
      plan,
      effectiveSeats,
      input.currency,
      effectiveCycle,
      subFxRates,
    );
    effectiveSeats = pricing.effectiveSeats;
    amountMinor = pricing.totalMinor;
  }

  // Free plan activation requires no payment gateway
  if (amountMinor <= 0 && plan.tier === 'free') {
    const freeSeats = Math.max(1, Number(plan.maxSeats || 3));
    await db
      .update(users)
      .set({
        subscriptionPlan: 'free',
        subscriptionPlanId: plan.id,
        subscriptionStatus: 'active',
        subscriptionExpiresAt: null,
        desktopOnlineAccess: false,
        maxSeatsOverride: freeSeats,
      })
      .where(eq(users.id, auth.userId));

    const updatedSub = await getUserEffectiveSubscription(
      auth.userId,
      auth.organizationId,
    );
    return {
      activatedImmediately: true,
      subscription: updatedSub,
    };
  }

  if (amountMinor <= 0) {
    throw new Error('This plan does not have a valid price configured for the selected currency.');
  }

  // Enforce market <-> provider compatibility
  if (input.provider === 'zibal' && input.currency !== 'IRT') {
    throw new Error('Zibal gateway only supports Iranian Toman (IRT) payments.');
  }
  if (
    (input.provider === 'stripe' || input.provider === 'paypal') &&
    input.currency === 'IRT'
  ) {
    throw new Error('Stripe and PayPal support global currencies only.');
  }
  if (input.provider === 'paypal' && input.currency === 'AED') {
    throw new Error('PayPal does not support AED directly. Please select Stripe or USD/EUR/GBP.');
  }

  const [gateway] = await db
    .select()
    .from(platformPaymentGateways)
    .where(eq(platformPaymentGateways.provider, input.provider))
    .limit(1);
  if (!gateway || !gateway.enabled) {
    throw new Error('The selected payment gateway is currently disabled by Platform Admin.');
  }

  const paymentId = `spay_${crypto.randomBytes(8).toString('hex')}`;
  const cleanBase = appBaseUrl.replace(/\/$/, '');
  const callbackUrl = `${cleanBase}/api/public/billing/callback/${input.provider}?paymentId=${encodeURIComponent(paymentId)}`;

  const merchantId = decryptGatewaySecret(gateway.merchantIdEnc);
  const secretKey = decryptGatewaySecret(gateway.secretKeyEnc);
  const planTitle =
    checkoutMode === 'add_seats'
      ? `${plan.nameEn} (+${addedSeatsCount} seats · ${proratedDaysNote}d prorated)`
      : checkoutMode === 'maintenance_renewal'
        ? `${plan.nameEn} (${effectiveSeats} seats · 1-year Updates & Support Renewal)`
        : effectiveCycle === 'one_time'
          ? `${plan.nameEn} (${effectiveSeats} seats · Perpetual License + 1yr Updates)`
          : `${plan.nameEn} (${effectiveSeats} seats · ${effectiveCycle === 'annual' ? 'Annual' : 'Monthly'})`;
  const zibalDescFa =
    checkoutMode === 'add_seats'
      ? `برندیار - افزودن ${addedSeatsCount} کاربر به ${plan.nameFa} (${proratedDaysNote} روز باقیمانده)`
      : checkoutMode === 'maintenance_renewal'
        ? `برندیار - تمدید سالانه آپدیت و پشتیبانی ${plan.nameFa} (${effectiveSeats} کاربر)`
        : effectiveCycle === 'one_time'
          ? `برندیار - لایسنس دائمی ${plan.nameFa} (${effectiveSeats} کاربر · شامل ۱ سال آپدیت و پشتیبانی)`
          : `اشتراک برندیار - ${plan.nameFa} (${effectiveSeats} کاربر · ${effectiveCycle === 'annual' ? 'سالانه' : 'ماهانه'})`;

  let initResult: { authority: string; paymentUrl: string; isLocalSandbox: boolean };

  if (input.provider === 'zibal') {
    const zibalMerchant =
      merchantId || process.env.ZIBAL_MERCHANT_ID?.trim() || null;
    if (gateway.sandbox && !zibalMerchant) {
      initResult = buildLocalSandboxCheckout(paymentId, cleanBase);
    } else {
      const resolvedMerchant = gateway.sandbox ? zibalMerchant || 'zibal' : zibalMerchant;
      if (!resolvedMerchant) {
        throw new Error('Zibal Merchant ID is not configured in Platform Admin.');
      }
      // Zibal expects exact Rials (1 Toman = 10 Rials)
      const amountRials = Math.max(10_000, Math.round(amountMinor * 10));
      try {
        const resp = await fetch('https://gateway.zibal.ir/v1/request', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            merchant: resolvedMerchant,
            amount: amountRials,
            callbackUrl,
            orderId: paymentId,
            description: zibalDescFa,
          }),
          signal: AbortSignal.timeout(10_000),
        });
        const json = (await resp.json().catch(() => ({}))) as {
          result?: number;
          trackId?: number | string;
          message?: string;
        };
        if (json.result === 100 && json.trackId) {
          const trackId = String(json.trackId);
          initResult = {
            authority: trackId,
            paymentUrl: `https://gateway.zibal.ir/start/${encodeURIComponent(trackId)}`,
            isLocalSandbox: false,
          };
        } else if (gateway.sandbox) {
          initResult = buildLocalSandboxCheckout(paymentId, cleanBase);
        } else {
          throw new Error(json.message || 'Zibal payment request was rejected.');
        }
      } catch (err) {
        if (gateway.sandbox) {
          initResult = buildLocalSandboxCheckout(paymentId, cleanBase);
        } else {
          throw err instanceof Error ? err : new Error('Unable to reach Zibal gateway.');
        }
      }
    }
  } else if (input.provider === 'stripe') {
    const stripeKey = secretKey || process.env.STRIPE_SECRET_KEY?.trim() || null;
    if (gateway.sandbox && !stripeKey) {
      initResult = buildLocalSandboxCheckout(paymentId, cleanBase);
    } else {
      if (!stripeKey) {
        throw new Error('Stripe Secret Key is not configured in Platform Admin.');
      }
      if (stripeKey.startsWith('pk_')) {
        throw new Error(
          'You entered a Stripe Publishable Key (pk_...) in the Secret Key field. Please enter a Secret Key (sk_live_...) or Restricted Key (rk_live_...) instead.',
        );
      }

      const [existingUserRow] = await db
        .select({ stripeCustomerId: users.stripeCustomerId })
        .from(users)
        .where(eq(users.id, auth.userId))
        .limit(1);
      const existingOrgRow = auth.organizationId
        ? await db
            .select({ stripeCustomerId: organizations.stripeCustomerId })
            .from(organizations)
            .where(eq(organizations.id, auth.organizationId))
            .limit(1)
            .then((rows) => rows[0] ?? null)
        : null;
      const existingStripeCustomerId =
        existingOrgRow?.stripeCustomerId || existingUserRow?.stripeCustomerId || null;

      const stripeCurrency = input.currency.toLowerCase();
      const buildStripeParams = (opts: {
        enableAutoTax: boolean;
        enableInvoiceCreation: boolean;
        enableCustomerCreation: boolean;
      }) => {
        const params = new URLSearchParams();
        params.set('mode', 'payment');
        params.set(
          'success_url',
          `${callbackUrl}&status=success&session_id={CHECKOUT_SESSION_ID}`,
        );
        params.set('cancel_url', `${callbackUrl}&status=cancelled`);
        params.set('line_items[0][price_data][currency]', stripeCurrency);
        params.set(
          'line_items[0][price_data][unit_amount]',
          String(Math.max(50, Math.round(amountMinor))),
        );
        params.set('line_items[0][price_data][product_data][name]', `Brandyar ${planTitle}`);
        if (opts.enableAutoTax) {
          params.set('line_items[0][price_data][tax_behavior]', 'exclusive');
        }
        params.set('line_items[0][quantity]', '1');
        if (existingStripeCustomerId && opts.enableCustomerCreation) {
          params.set('customer', existingStripeCustomerId);
          params.set('customer_update[address]', 'auto');
          params.set('customer_update[name]', 'auto');
        } else {
          params.set('customer_email', auth.email);
          if (opts.enableCustomerCreation) {
            params.set('customer_creation', 'always');
          }
        }
        params.set('billing_address_collection', 'auto');
        if (opts.enableInvoiceCreation) {
          params.set('tax_id_collection[enabled]', 'true');
          params.set('invoice_creation[enabled]', 'true');
        }
        if (opts.enableAutoTax) {
          params.set('automatic_tax[enabled]', 'true');
        }
        params.set('client_reference_id', paymentId);
        params.set('metadata[kind]', 'subscription');
        params.set('metadata[paymentId]', paymentId);
        params.set('metadata[userId]', auth.userId);
        if (auth.organizationId) {
          params.set('metadata[organizationId]', auth.organizationId);
        }
        params.set('metadata[planCode]', plan.code);
        params.set('metadata[billingCycle]', effectiveCycle);
        return params;
      };

      const callStripeCheckout = async (opts: {
        enableAutoTax: boolean;
        enableInvoiceCreation: boolean;
        enableCustomerCreation: boolean;
      }) => {
        const resp = await fetch('https://api.stripe.com/v1/checkout/sessions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${stripeKey}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: buildStripeParams(opts).toString(),
          signal: AbortSignal.timeout(12_000),
        });
        const json = (await resp.json().catch(() => ({}))) as {
          id?: string;
          url?: string;
          error?: { message?: string; code?: string; type?: string };
        };
        return { resp, json };
      };

      const isLiveKey =
        stripeKey.startsWith('sk_live_') || stripeKey.startsWith('rk_live_');

      try {
        let enableAutoTax = true;
        let enableInvoiceCreation = true;
        let enableCustomerCreation = true;

        let { resp, json } = await callStripeCheckout({
          enableAutoTax,
          enableInvoiceCreation,
          enableCustomerCreation,
        });

        // Retry without Stripe Tax when account hasn't configured Stripe Tax (e.g. missing head office address) or restricted key lacks tax permissions
        if (
          !resp.ok &&
          json.error?.message &&
          /automatic[_\s]tax|head office address|origin address|settings\/tax|tax registration|stripe tax|tax_behavior|rak_tax|tax[_\s]calculation|tax[_\s]settings/i.test(
            json.error.message,
          )
        ) {
          enableAutoTax = false;
          ({ resp, json } = await callStripeCheckout({
            enableAutoTax,
            enableInvoiceCreation,
            enableCustomerCreation,
          }));
        }

        // Retry without invoice_creation / tax_id_collection when a restricted key (rk_...) lacks Invoices: Write permission
        if (
          !resp.ok &&
          json.error?.message &&
          /invoice_creation|tax_id_collection|rak_invoice|invoice/i.test(json.error.message)
        ) {
          enableInvoiceCreation = false;
          ({ resp, json } = await callStripeCheckout({
            enableAutoTax,
            enableInvoiceCreation,
            enableCustomerCreation,
          }));
        }

        // Retry without customer_creation when a restricted key (rk_...) lacks Customers: Write permission
        if (
          !resp.ok &&
          json.error?.message &&
          /customer_creation|rak_customer|no such customer/i.test(json.error.message)
        ) {
          enableCustomerCreation = false;
          ({ resp, json } = await callStripeCheckout({
            enableAutoTax,
            enableInvoiceCreation,
            enableCustomerCreation,
          }));
        }

        if (resp.ok && json.id && json.url) {
          initResult = {
            authority: json.id,
            paymentUrl: json.url,
            isLocalSandbox: false,
          };
        } else if (gateway.sandbox && !isLiveKey) {
          initResult = buildLocalSandboxCheckout(paymentId, cleanBase);
        } else {
          const rawErr = json.error?.message || '';
          console.error('[Stripe Checkout Error]', resp.status, rawErr);
          if (/does not have the required permissions|rak_/i.test(rawErr)) {
            throw new Error(
              `Stripe Restricted Key (rk_...) is missing required API permissions. In Stripe Dashboard → Developers → API keys → edit your Restricted Key and grant Write access to: Checkout Sessions (required), Customers, Invoices, and Customer Portal — or use a Standard Secret Key (sk_live_...). Stripe message: ${rawErr}`,
            );
          }
          throw new Error(
            rawErr || `Stripe Checkout could not be created (HTTP ${resp.status}).`,
          );
        }
      } catch (err) {
        if (gateway.sandbox && !isLiveKey) {
          initResult = buildLocalSandboxCheckout(paymentId, cleanBase);
        } else {
          throw err instanceof Error ? err : new Error('Unable to reach Stripe API.');
        }
      }
    }
  } else {
    // PayPal REST v2 Orders API (Global USD / EUR)
    const ppClientId = merchantId || process.env.PAYPAL_CLIENT_ID?.trim() || null;
    const ppSecret = secretKey || process.env.PAYPAL_CLIENT_SECRET?.trim() || null;
    if (gateway.sandbox && (!ppClientId || !ppSecret)) {
      initResult = buildLocalSandboxCheckout(paymentId, cleanBase);
    } else {
      if (!ppClientId || !ppSecret) {
        throw new Error('PayPal Client ID and Client Secret are not configured in Platform Admin.');
      }
      const ppBase = gateway.sandbox
        ? 'https://api-m.sandbox.paypal.com'
        : 'https://api-m.paypal.com';
      try {
        const accessToken = await getPayPalAccessToken(
          ppClientId,
          ppSecret,
          gateway.sandbox,
        );
        const valueStr = (Math.max(50, Math.round(amountMinor)) / 100).toFixed(2);
        const resp = await fetch(`${ppBase}/v2/checkout/orders`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            intent: 'CAPTURE',
            purchase_units: [
              {
                reference_id: paymentId,
                description: `Brandyar ${planTitle}`,
                amount: {
                  currency_code: input.currency,
                  value: valueStr,
                },
              },
            ],
            application_context: {
              brand_name: 'Brandyar',
              user_action: 'PAY_NOW',
              return_url: `${callbackUrl}&status=success`,
              cancel_url: `${callbackUrl}&status=cancelled`,
            },
          }),
          signal: AbortSignal.timeout(10_000),
        });
        const json = (await resp.json().catch(() => ({}))) as {
          id?: string;
          links?: Array<{ rel?: string; href?: string }>;
          message?: string;
        };
        const approveLink = json.links?.find((l) => l.rel === 'approve')?.href;
        if (resp.ok && json.id && approveLink) {
          initResult = {
            authority: json.id,
            paymentUrl: approveLink,
            isLocalSandbox: false,
          };
        } else if (gateway.sandbox) {
          initResult = buildLocalSandboxCheckout(paymentId, cleanBase);
        } else {
          throw new Error(json.message || 'PayPal order could not be created.');
        }
      } catch (err) {
        if (gateway.sandbox) {
          initResult = buildLocalSandboxCheckout(paymentId, cleanBase);
        } else {
          throw err instanceof Error ? err : new Error('Unable to reach PayPal API.');
        }
      }
    }
  }

  await db.insert(subscriptionPayments).values({
    id: paymentId,
    userId: auth.userId,
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    planId: plan.id,
    planCode: plan.code,
    billingCycle: effectiveCycle,
    seatCount: effectiveSeats,
    checkoutMode,
    market,
    provider: input.provider,
    currency: input.currency,
    amountMinor,
    status: 'pending',
    authority: initResult.authority,
    sandbox: gateway.sandbox,
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'billing.checkout.initiated',
    entityType: 'subscription_payment',
    entityId: paymentId,
    afterJson: {
      planCode: plan.code,
      billingCycle: effectiveCycle,
      seatCount: effectiveSeats,
      checkoutMode,
      provider: input.provider,
      currency: input.currency,
      amountMinor,
      sandbox: gateway.sandbox,
    },
    ipAddress,
  });

  return {
    activatedImmediately: false,
    paymentId,
    paymentUrl: initResult.paymentUrl,
    provider: input.provider,
    isLocalSandbox: initResult.isLocalSandbox,
    amountMinor,
    currency: input.currency,
    seatCount: effectiveSeats,
    checkoutMode,
  };
}

export async function verifySubscriptionGatewayCallback(
  provider: PlatformPaymentProvider,
  query: Record<string, string | undefined>,
  ipAddress: string | null,
): Promise<{
  paid: boolean;
  planCode?: string;
  tier?: SubscriptionPlan;
  refId?: string;
  message?: string;
}> {
  const paymentId = query.paymentId?.trim();
  const trackId = query.trackId?.trim();
  const sessionId = query.session_id?.trim();
  const paypalToken = query.token?.trim();

  let payment: typeof subscriptionPayments.$inferSelect | undefined;
  if (paymentId) {
    const [row] = await db
      .select()
      .from(subscriptionPayments)
      .where(eq(subscriptionPayments.id, paymentId))
      .limit(1);
    payment = row;
  }
  if (!payment) {
    const lookupAuth = trackId || sessionId || paypalToken;
    if (lookupAuth) {
      const [row] = await db
        .select()
        .from(subscriptionPayments)
        .where(eq(subscriptionPayments.authority, lookupAuth))
        .limit(1);
      payment = row;
    }
  }

  if (!payment || payment.provider !== provider) {
    return { paid: false, message: 'Subscription payment record not found.' };
  }

  if (payment.status === 'paid') {
    return {
      paid: true,
      planCode: payment.planCode,
      refId: payment.refId ?? payment.authority,
    };
  }

  const cancelled =
    (provider === 'zibal' && query.success === '0') ||
    query.status === 'cancelled';
  if (cancelled) {
    await db
      .update(subscriptionPayments)
      .set({ status: 'cancelled' })
      .where(eq(subscriptionPayments.id, payment.id));
    return { paid: false, message: 'Payment was cancelled by user.' };
  }

  const [gateway] = await db
    .select()
    .from(platformPaymentGateways)
    .where(eq(platformPaymentGateways.provider, provider))
    .limit(1);
  const [plan] = await db
    .select()
    .from(subscriptionPlans)
    .where(eq(subscriptionPlans.id, payment.planId))
    .limit(1);

  if (!gateway || !plan) {
    return { paid: false, message: 'Payment gateway or plan not found.' };
  }

  const merchantId = decryptGatewaySecret(gateway.merchantIdEnc);
  const secretKey = decryptGatewaySecret(gateway.secretKeyEnc);

  let verified = false;
  let refId: string | undefined;
  let errorMsg = 'Payment verification failed.';

  if (provider === 'zibal') {
    const resolvedMerchant = gateway.sandbox
      ? merchantId || process.env.ZIBAL_MERCHANT_ID?.trim() || 'zibal'
      : merchantId || process.env.ZIBAL_MERCHANT_ID?.trim() || null;
    if (!resolvedMerchant) {
      return { paid: false, message: 'Zibal merchant credentials missing.' };
    }
    const resp = await fetch('https://gateway.zibal.ir/v1/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        merchant: resolvedMerchant,
        trackId: Number(payment.authority) || payment.authority,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const json = (await resp.json().catch(() => ({}))) as {
      result?: number;
      refNumber?: number | string;
      amount?: number;
      message?: string;
    };
    const expectedRials = Math.round(Number(payment.amountMinor) * 10);
    const amountMatches = !json.amount || Number(json.amount) === expectedRials;
    if ((json.result === 100 || json.result === 201) && amountMatches) {
      verified = true;
      refId = String(json.refNumber ?? payment.authority);
    } else {
      errorMsg = json.message || 'Zibal verification did not confirm payment.';
    }
  } else if (provider === 'stripe') {
    const stripeKey = secretKey || process.env.STRIPE_SECRET_KEY?.trim() || null;
    if (!stripeKey) {
      return { paid: false, message: 'Stripe secret key missing.' };
    }
    const resp = await fetch(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(payment.authority)}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${stripeKey}` },
        signal: AbortSignal.timeout(10_000),
      },
    );
    const json = (await resp.json().catch(() => ({}))) as {
      payment_status?: string;
      payment_intent?: string;
      customer?: string;
      amount_subtotal?: number;
      amount_total?: number;
      error?: { message?: string };
    };
    const paidEnough =
      json.amount_total === undefined ||
      Number(json.amount_subtotal ?? json.amount_total) >= Number(payment.amountMinor) ||
      Number(json.amount_total) >= Number(payment.amountMinor);
    if (resp.ok && json.payment_status === 'paid' && paidEnough) {
      verified = true;
      refId = String(json.payment_intent || payment.authority);
      await saveStripeCustomerIdForPayment(
        payment.userId,
        payment.organizationId,
        json.customer,
      );
    } else {
      errorMsg = json.error?.message || 'Stripe payment is not settled.';
    }
  } else if (provider === 'paypal') {
    const ppClientId = merchantId || process.env.PAYPAL_CLIENT_ID?.trim() || null;
    const ppSecret = secretKey || process.env.PAYPAL_CLIENT_SECRET?.trim() || null;
    if (!ppClientId || !ppSecret) {
      return { paid: false, message: 'PayPal credentials missing.' };
    }
    const ppBase = gateway.sandbox
      ? 'https://api-m.sandbox.paypal.com'
      : 'https://api-m.paypal.com';
    const accessToken = await getPayPalAccessToken(
      ppClientId,
      ppSecret,
      gateway.sandbox,
    );
    const resp = await fetch(
      `${ppBase}/v2/checkout/orders/${encodeURIComponent(payment.authority)}/capture`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(10_000),
      },
    );
    const json = (await resp.json().catch(() => ({}))) as {
      status?: string;
      purchase_units?: Array<{
        payments?: { captures?: Array<{ id?: string; status?: string }> };
      }>;
      message?: string;
    };
    const capture = json.purchase_units?.[0]?.payments?.captures?.[0];
    if (resp.ok && (json.status === 'COMPLETED' || capture?.status === 'COMPLETED')) {
      verified = true;
      refId = capture?.id || payment.authority;
    } else {
      errorMsg = json.message || 'PayPal capture was not completed.';
    }
  }

  if (!verified) {
    await db
      .update(subscriptionPayments)
      .set({ status: 'failed' })
      .where(eq(subscriptionPayments.id, payment.id));
    return { paid: false, message: errorMsg };
  }

  const activated = await activatePaidSubscription(
    payment,
    plan,
    refId || payment.authority,
    ipAddress,
  );
  return {
    paid: true,
    planCode: activated.planCode,
    tier: activated.tier,
    refId: activated.refId,
  };
}

export async function inspectSandboxSubscriptionPayment(paymentId: string) {
  const [payment] = await db
    .select()
    .from(subscriptionPayments)
    .where(eq(subscriptionPayments.id, paymentId))
    .limit(1);
  if (!payment || !payment.sandbox || !payment.authority.startsWith('sim_')) {
    throw new Error('Sandbox payment session not found.');
  }
  const [plan] = await db
    .select()
    .from(subscriptionPlans)
    .where(eq(subscriptionPlans.id, payment.planId))
    .limit(1);

  return {
    id: payment.id,
    planCode: payment.planCode,
    planNameFa: plan?.nameFa ?? payment.planCode,
    planNameEn: plan?.nameEn ?? payment.planCode,
    billingCycle: payment.billingCycle,
    seatCount: Math.max(1, Number(payment.seatCount || 1)),
    checkoutMode: normalizeCheckoutMode(payment.checkoutMode),
    provider: payment.provider,
    currency: payment.currency,
    amountMinor: Number(payment.amountMinor),
    status: payment.status,
  };
}

export async function completeSandboxSubscriptionPayment(
  paymentId: string,
  outcome: 'success' | 'fail',
  ipAddress: string | null,
) {
  const [payment] = await db
    .select()
    .from(subscriptionPayments)
    .where(eq(subscriptionPayments.id, paymentId))
    .limit(1);
  if (!payment || !payment.sandbox || !payment.authority.startsWith('sim_')) {
    throw new Error('Sandbox payment session not found.');
  }
  if (payment.status === 'paid') {
    return { status: 'paid' as const, planCode: payment.planCode, refId: payment.refId };
  }
  if (outcome !== 'success') {
    await db
      .update(subscriptionPayments)
      .set({ status: 'failed' })
      .where(eq(subscriptionPayments.id, payment.id));
    return { status: 'failed' as const, planCode: payment.planCode };
  }

  const [plan] = await db
    .select()
    .from(subscriptionPlans)
    .where(eq(subscriptionPlans.id, payment.planId))
    .limit(1);
  if (!plan) {
    throw new Error('Plan no longer exists.');
  }

  const refId = `SIM-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const activated = await activatePaidSubscription(payment, plan, refId, ipAddress);
  return {
    status: 'paid' as const,
    planCode: activated.planCode,
    tier: activated.tier,
    refId: activated.refId,
  };
}

function verifyStripeWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string,
  webhookSecret: string,
): boolean {
  const parts = signatureHeader.split(',').map((p) => p.trim());
  let timestamp = '';
  const v1Sigs: string[] = [];
  for (const part of parts) {
    const [k, v] = part.split('=');
    if (k === 't' && v) timestamp = v;
    if (k === 'v1' && v) v1Sigs.push(v);
  }
  const tsNum = Number.parseInt(timestamp, 10);
  if (!Number.isFinite(tsNum) || v1Sigs.length === 0) return false;

  // Reject replayed webhook deliveries older than 5 minutes
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - tsNum) > 300) return false;

  const signedPayload = `${timestamp}.${rawBody.toString('utf8')}`;
  const expectedHex = crypto
    .createHmac('sha256', webhookSecret)
    .update(signedPayload, 'utf8')
    .digest('hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');

  for (const sig of v1Sigs) {
    try {
      const actualBuf = Buffer.from(sig, 'hex');
      if (
        actualBuf.length === expectedBuf.length &&
        crypto.timingSafeEqual(expectedBuf, actualBuf)
      ) {
        return true;
      }
    } catch {
      // ignore malformed hex
    }
  }
  return false;
}

export async function handleStripeSubscriptionWebhook(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  ipAddress: string | null,
): Promise<{ received: boolean; activated?: boolean }> {
  await ensureDefaultPlatformGateways();
  const [gw] = await db
    .select()
    .from(platformPaymentGateways)
    .where(eq(platformPaymentGateways.provider, 'stripe'))
    .limit(1);

  const webhookSecret =
    (gw?.webhookSecretEnc
      ? decryptGatewaySecret(gw.webhookSecretEnc)
      : '') ||
    process.env.STRIPE_WEBHOOK_SECRET?.trim() ||
    '';

  if (!webhookSecret) {
    throw new Error('Stripe webhook secret is not configured.');
  }
  if (!signatureHeader || !verifyStripeWebhookSignature(rawBody, signatureHeader, webhookSecret)) {
    throw new Error('Invalid Stripe webhook signature.');
  }

  const event = JSON.parse(rawBody.toString('utf8')) as {
    type?: string;
    data?: {
      object?: {
        id?: string;
        customer?: string;
        payment_status?: string;
        status?: string;
        amount_subtotal?: number;
        amount_total?: number;
        currency?: string;
        payment_intent?: string;
        lines?: { data?: Array<{ price?: { recurring?: { interval?: string } } }> };
        metadata?: {
          kind?: string;
          paymentId?: string;
          invoicePaymentLinkId?: string;
        };
      };
    };
  };

  if (event.type === 'customer.subscription.deleted') {
    const subObj = event.data?.object;
    const customerId = subObj?.customer?.trim();
    if (customerId) {
      await db
        .update(users)
        .set({ subscriptionStatus: 'cancelled' })
        .where(eq(users.stripeCustomerId, customerId));
      await db
        .update(organizations)
        .set({ subscriptionStatus: 'cancelled' })
        .where(eq(organizations.stripeCustomerId, customerId));
      await recordAuditLog({
        organizationId: null,
        workspaceId: null,
        actorUserId: null,
        actorEmail: 'stripe-webhook@brandyar.local',
        actorName: 'Stripe Webhook',
        action: 'billing.stripe_subscription.cancelled',
        entityType: 'stripe_customer',
        entityId: customerId,
        ipAddress,
      });
    }
    return { received: true, activated: false };
  }

  if (event.type === 'invoice.payment_succeeded') {
    const stripeInv = event.data?.object;
    const customerId = stripeInv?.customer?.trim();
    if (customerId) {
      const interval = stripeInv?.lines?.data?.[0]?.price?.recurring?.interval;
      const extendDays = interval === 'year' ? 365 : 30;
      const nextExpiry = new Date(Date.now() + extendDays * 24 * 60 * 60 * 1000);
      await db
        .update(organizations)
        .set({
          subscriptionStatus: 'active',
          subscriptionExpiresAt: nextExpiry,
        })
        .where(eq(organizations.stripeCustomerId, customerId));
      await db
        .update(users)
        .set({
          subscriptionStatus: 'active',
          subscriptionExpiresAt: nextExpiry,
        })
        .where(eq(users.stripeCustomerId, customerId));
      await recordAuditLog({
        organizationId: null,
        workspaceId: null,
        actorUserId: null,
        actorEmail: 'stripe-webhook@brandyar.local',
        actorName: 'Stripe Webhook',
        action: 'billing.stripe_invoice.renewed',
        entityType: 'stripe_customer',
        entityId: customerId,
        afterJson: {
          stripeInvoiceId: stripeInv?.id ?? null,
          expiresAt: nextExpiry.toISOString(),
        },
        ipAddress,
      });
    }
    return { received: true, activated: true };
  }

  if (event.type !== 'checkout.session.completed') {
    return { received: true, activated: false };
  }

  const session = event.data?.object;
  if (!session || session.payment_status !== 'paid') {
    return { received: true, activated: false };
  }

  if (session.metadata?.kind === 'customer_invoice') {
    const settled = await reconcileStripeInvoiceWebhookSession(session, ipAddress);
    return { received: true, activated: settled };
  }

  let payment: typeof subscriptionPayments.$inferSelect | undefined;
  if (session.id) {
    const [byAuth] = await db
      .select()
      .from(subscriptionPayments)
      .where(
        and(
          eq(subscriptionPayments.provider, 'stripe'),
          eq(subscriptionPayments.authority, session.id),
        ),
      )
      .limit(1);
    payment = byAuth;
  }
  if (!payment && session.metadata?.paymentId) {
    const [byId] = await db
      .select()
      .from(subscriptionPayments)
      .where(
        and(
          eq(subscriptionPayments.provider, 'stripe'),
          eq(subscriptionPayments.id, session.metadata.paymentId),
        ),
      )
      .limit(1);
    payment = byId;
  }

  if (!payment || payment.status === 'paid') {
    return { received: true, activated: false };
  }

  const expectedAmount = Number(payment.amountMinor);
  const actualSubtotalOrTotal = Number(
    session.amount_subtotal ?? session.amount_total ?? -1,
  );
  const actualTotal = Number(session.amount_total ?? -1);
  const amountMatches =
    actualSubtotalOrTotal >= expectedAmount || actualTotal >= expectedAmount;
  const currencyMatches =
    String(session.currency || '').toUpperCase() === payment.currency.toUpperCase();
  if (!amountMatches || !currencyMatches) {
    throw new Error('Stripe webhook amount or currency mismatch.');
  }

  await saveStripeCustomerIdForPayment(
    payment.userId,
    payment.organizationId,
    session.customer,
  );

  const [plan] = await db
    .select()
    .from(subscriptionPlans)
    .where(eq(subscriptionPlans.id, payment.planId))
    .limit(1);
  if (!plan) {
    return { received: true, activated: false };
  }

  await activatePaidSubscription(
    payment,
    plan,
    session.payment_intent || session.id || payment.authority,
    ipAddress,
  );
  return { received: true, activated: true };
}

export async function handlePayPalSubscriptionWebhook(
  body: Record<string, unknown>,
  ipAddress: string | null,
): Promise<{ received: boolean; activated?: boolean }> {
  const resource = (body.resource ?? {}) as Record<string, unknown>;
  const supp = (resource.supplementary_data ?? {}) as Record<string, unknown>;
  const rel = (supp.related_ids ?? {}) as Record<string, unknown>;
  const orderId =
    (typeof rel.order_id === 'string' && rel.order_id.trim()) ||
    (typeof resource.id === 'string' && resource.id.trim()) ||
    '';

  if (!orderId) {
    return { received: true, activated: false };
  }

  const [payment] = await db
    .select()
    .from(subscriptionPayments)
    .where(
      and(
        eq(subscriptionPayments.provider, 'paypal'),
        eq(subscriptionPayments.authority, orderId),
      ),
    )
    .limit(1);
  if (!payment || payment.status === 'paid') {
    return { received: true, activated: false };
  }

  const [gw] = await db
    .select()
    .from(platformPaymentGateways)
    .where(eq(platformPaymentGateways.provider, 'paypal'))
    .limit(1);
  const clientId =
    (gw?.merchantIdEnc ? decryptGatewaySecret(gw.merchantIdEnc) : '') ||
    process.env.PAYPAL_CLIENT_ID?.trim() ||
    '';
  const clientSecret =
    (gw?.secretKeyEnc ? decryptGatewaySecret(gw.secretKeyEnc) : '') ||
    process.env.PAYPAL_CLIENT_SECRET?.trim() ||
    '';

  if (!clientId || !clientSecret) {
    return { received: true, activated: false };
  }

  // Zero-trust server-to-server verification directly against PayPal REST Orders API
  const sandbox = Boolean(gw?.sandbox ?? payment.sandbox);
  const accessToken = await getPayPalAccessToken(clientId, clientSecret, sandbox);
  const base = sandbox
    ? 'https://api-m.sandbox.paypal.com'
    : 'https://api-m.paypal.com';

  const orderRes = await fetch(
    `${base}/v2/checkout/orders/${encodeURIComponent(orderId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (!orderRes.ok) {
    return { received: true, activated: false };
  }

  let orderJson = (await orderRes.json().catch(() => ({}))) as {
    status?: string;
    purchase_units?: Array<{
      amount?: { currency_code?: string; value?: string };
      payments?: { captures?: Array<{ id?: string; status?: string }> };
    }>;
  };

  if (orderJson.status === 'APPROVED') {
    const capRes = await fetch(
      `${base}/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (capRes.ok) {
      orderJson = (await capRes.json().catch(() => orderJson)) as typeof orderJson;
    }
  }

  const unit = orderJson.purchase_units?.[0];
  const capture = unit?.payments?.captures?.[0];
  const isCompleted =
    orderJson.status === 'COMPLETED' || capture?.status === 'COMPLETED';
  if (!isCompleted) {
    return { received: true, activated: false };
  }

  const expectedValue = (Number(payment.amountMinor) / 100).toFixed(2);
  const actualValue = unit?.amount?.value;
  const actualCurrency = unit?.amount?.currency_code;
  if (
    (actualValue && Number(actualValue).toFixed(2) !== expectedValue) ||
    (actualCurrency && actualCurrency.toUpperCase() !== payment.currency.toUpperCase())
  ) {
    throw new Error('PayPal verified order amount or currency mismatch.');
  }

  const [plan] = await db
    .select()
    .from(subscriptionPlans)
    .where(eq(subscriptionPlans.id, payment.planId))
    .limit(1);
  if (!plan) {
    return { received: true, activated: false };
  }

  await activatePaidSubscription(
    payment,
    plan,
    capture?.id || orderId,
    ipAddress,
  );
  return { received: true, activated: true };
}

export interface IssuedDesktopLicenseSummary {
  licId: string;
  plan: DesktopLicensePlan;
  licenseModel: DesktopLicenseModel;
  maxSeats: number;
  issuedAt: string;
  expiresAt: string;
  updatesUntil: string;
  graceDays: number;
  licenseeEmail: string;
  orgName: string;
  machineId: string | null;
  paymentId: string | null;
  licenseKey: string;
  issuedBy: string;
}

function serializeIssuedLicenseLog(
  row: typeof auditLogs.$inferSelect,
): IssuedDesktopLicenseSummary | null {
  const data = row.afterJson as Record<string, unknown> | null;
  if (!data || typeof data.licenseKey !== 'string' || typeof data.licId !== 'string') {
    return null;
  }
  const expiresAt = String(data.expiresAt || '');
  return {
    licId: String(data.licId),
    plan: data.plan === 'enterprise_lan' ? 'enterprise_lan' : 'pro_lan',
    licenseModel: data.licenseModel === 'perpetual' ? 'perpetual' : 'subscription',
    maxSeats: Math.max(1, Number(data.maxSeats || 5)),
    issuedAt: String(data.issuedAt || row.createdAt.toISOString()),
    expiresAt,
    updatesUntil: String(data.updatesUntil || expiresAt),
    graceDays: Number(data.graceDays ?? DEFAULT_LICENSE_GRACE_DAYS),
    licenseeEmail: String(data.licenseeEmail || ''),
    orgName: String(data.orgName || ''),
    machineId: typeof data.machineId === 'string' && data.machineId ? data.machineId : null,
    paymentId: typeof data.paymentId === 'string' && data.paymentId ? data.paymentId : null,
    licenseKey: data.licenseKey,
    issuedBy: String(data.issuedBy || 'admin'),
  };
}

export async function issueAdminDesktopLicense(
  auth: AuthContext,
  input: {
    plan?: DesktopLicensePlan;
    licenseModel?: DesktopLicenseModel;
    maxSeats: number;
    durationDays?: number;
    graceDays?: number;
    licenseeEmail: string;
    orgName: string;
    machineId?: string | null;
    organizationId?: string | null;
  },
  ipAddress: string | null,
): Promise<IssuedDesktopLicenseSummary> {
  const licenseModel: DesktopLicenseModel =
    input.licenseModel === 'subscription' ? 'subscription' : 'perpetual';
  const issued = issueSignedDesktopLicense({
    plan: input.plan === 'enterprise_lan' ? 'enterprise_lan' : 'pro_lan',
    licenseModel,
    maxSeats: input.maxSeats,
    durationDays: input.durationDays ?? DEFAULT_MAINTENANCE_DAYS,
    graceDays: input.graceDays ?? DEFAULT_LICENSE_GRACE_DAYS,
    licenseeEmail: input.licenseeEmail,
    orgName: input.orgName,
    machineId: input.machineId ?? null,
  });

  await recordAuditLog({
    organizationId: input.organizationId ?? auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'desktop.license.issued',
    entityType: 'desktop_license',
    entityId: issued.payload.licId,
    afterJson: {
      ...issued.payload,
      licenseKey: issued.licenseKey,
      issuedBy: auth.email,
    },
    ipAddress,
  });

  return {
    licId: issued.payload.licId,
    plan: issued.payload.plan,
    licenseModel: issued.payload.licenseModel ?? 'perpetual',
    maxSeats: issued.payload.maxSeats,
    issuedAt: issued.payload.issuedAt,
    expiresAt: issued.payload.expiresAt,
    updatesUntil: issued.payload.updatesUntil ?? issued.payload.expiresAt,
    graceDays: issued.payload.graceDays,
    licenseeEmail: issued.payload.licenseeEmail,
    orgName: issued.payload.orgName,
    machineId: issued.payload.machineId ?? null,
    paymentId: issued.payload.paymentId ?? null,
    licenseKey: issued.licenseKey,
    issuedBy: auth.email,
  };
}

export async function listDesktopLicensesForUser(
  auth: AuthContext,
): Promise<IssuedDesktopLicenseSummary[]> {
  const rows = await db
    .select()
    .from(auditLogs)
    .where(
      and(
        eq(auditLogs.action, 'desktop.license.issued'),
        auth.organizationId
          ? eq(auditLogs.organizationId, auth.organizationId)
          : eq(auditLogs.actorUserId, auth.userId),
      ),
    )
    .orderBy(desc(auditLogs.createdAt))
    .limit(25);

  return rows
    .map(serializeIssuedLicenseLog)
    .filter((item): item is IssuedDesktopLicenseSummary => item !== null);
}

export async function listAllDesktopLicensesForAdmin(
  limit = 50,
): Promise<IssuedDesktopLicenseSummary[]> {
  const rows = await db
    .select()
    .from(auditLogs)
    .where(eq(auditLogs.action, 'desktop.license.issued'))
    .orderBy(desc(auditLogs.createdAt))
    .limit(Math.max(1, Math.min(200, limit)));

  return rows
    .map(serializeIssuedLicenseLog)
    .filter((item): item is IssuedDesktopLicenseSummary => item !== null);
}


