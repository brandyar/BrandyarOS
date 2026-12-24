import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import { and, asc, count, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  activities,
  catalogItems,
  contractMilestones,
  contracts,
  customerPortalTokens,
  financeQuotes,
  invoicePayments,
  invoices,
  journalEntries,
  journalLines,
  marketingLeadForms,
  parties,
  productCategories,
  productVariants,
  salesOrders,
  storeBlogPosts,
  storeConfigs,
  storePages,
  storePaymentGateways,
  storePaymentTransactions,
  storeProductReviews,
  warehouses,
  workspaceFiles,
  workspaceModules,
  workspaces,
  type StoredOrderLine,
  type StoredSectionBlock,
  type StoredShippingMethod,
} from '../db/schema.ts';
import { computeTaxBreakdownCents } from '../lib/internationalTax.ts';
import {
  createDefaultHomeSections,
  createStarterPageSections,
  sanitizeSafeUrl,
  SECTION_BLOCK_REGISTRY,
  STORE_THEMES,
} from '../lib/storefrontThemes.ts';
import type {
  CalendarSystem,
  CatalogItemType,
  ContractBillingCycle,
  ContractMilestoneStatus,
  ContractStatus,
  CountryPackId,
  CurrencyCode,
  CustomerPortalTokenSummary,
  HostResolutionResult,
  InvoiceStatus,
  Locale,
  OrderStatus,
  PaymentGatewayProvider,
  PublicCustomerPortalPayload,
  PublicPaymentMethod,
  PublicStoreCheckoutResult,
  PublicStorefrontPayload,
  PublicStorefrontProduct,
  PublicStoreLeadForm,
  QuoteStatus,
  StoreBlogPost,
  StoreButtonStyle,
  StoreConfig,
  StorePage,
  StorePaymentGatewayConfig,
  StorePaymentTransactionSummary,
  StoreProductReview,
  StoreSectionBlock,
  StoreSectionType,
  StoreShippingMethod,
  StoreThemeId,
  WebsiteStudioOverview,
} from '../types/os.ts';
import type { AuthContext } from './auth.ts';
import { submitPublicLeadForm } from './growthAndOpsService.ts';
import { ensurePaymentLinkTokenForPortalInvoice } from './invoicePaymentLinkService.ts';
import { notifyWorkspaceMembers } from './notificationsService.ts';
import {
  decryptGatewaySecret,
  encryptGatewaySecret,
  initiateGatewayPayment,
  maskCredentialPreview,
  verifyGatewayPayment,
} from './paymentGateways.ts';
import { recordAuditLog } from './platformService.ts';

function uid(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function fromCents(cents: number): number {
  return Number((cents / 100).toFixed(2));
}

function toCents(usd: number): number {
  return Math.round(usd * 100);
}

function resolveTaxRateBps(ws: {
  countryPack: string;
  defaultTaxRateBps?: number | null;
}): number {
  if (
    typeof ws.defaultTaxRateBps === 'number' &&
    ws.defaultTaxRateBps >= 0 &&
    ws.defaultTaxRateBps <= 5000
  ) {
    return Math.round(ws.defaultTaxRateBps);
  }
  return ws.countryPack === 'pack-ir-essentials' ? 1000 : 850;
}

function normalizeSlug(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
}

const HOSTNAME_REGEX =
  /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/;

function normalizeHostname(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '')
    .replace(/\.$/, '');
  if (!cleaned || !HOSTNAME_REGEX.test(cleaned)) return null;
  return cleaned;
}

function isValidHexColor(color: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(color);
}

function getPlatformDomainConfig(): {
  baseDomain: string | null;
  appSubdomain: string;
  targetHost: string | null;
} {
  const baseDomain = normalizeHostname(process.env.STOREFRONT_BASE_DOMAIN);
  const appSubdomain =
    normalizeSlug(process.env.APP_SUBDOMAIN || 'app') || 'app';
  const appUrlHost = normalizeHostname(process.env.APP_URL);
  const targetHost =
    appUrlHost || (baseDomain ? `${appSubdomain}.${baseDomain}` : null);
  return { baseDomain, appSubdomain, targetHost };
}

function createDefaultShippingMethods(): StoredShippingMethod[] {
  return [
    {
      id: 'ship_standard',
      nameFa: 'پست / پیک استاندارد',
      nameEn: 'Standard Courier',
      descriptionFa: 'ارسال مطمئن به سراسر کشور با کد رهگیری',
      descriptionEn: 'Tracked nationwide courier delivery',
      feeCents: 300, // $3.00 (180,000 IRT in IRT formatting)
      freeOverCents: 5000, // Free over $50
      estimatedDays: '2-4',
      enabled: true,
    },
    {
      id: 'ship_express',
      nameFa: 'ارسال فوری (اکسپرس)',
      nameEn: 'Express Priority Delivery',
      descriptionFa: 'ارسال سریع همان‌روز یا روز کاری بعد',
      descriptionEn: 'Same-day or next-business-day priority dispatch',
      feeCents: 800,
      freeOverCents: null,
      estimatedDays: '1',
      enabled: true,
    },
    {
      id: 'ship_pickup',
      nameFa: 'تحویل حضوری از انبار / دفتر',
      nameEn: 'In-Person Warehouse Pickup',
      descriptionFa: 'تحویل بدون هزینه ارسال پس از آماده شدن سفارش',
      descriptionEn: 'Zero-fee pickup once your order is packed',
      feeCents: 0,
      freeOverCents: null,
      estimatedDays: '0-1',
      enabled: true,
    },
  ];
}

function mapShippingMethods(raw: StoredShippingMethod[] | null | undefined): StoreShippingMethod[] {
  const list = Array.isArray(raw) && raw.length > 0 ? raw : createDefaultShippingMethods();
  return list.map((m) => ({
    id: String(m.id || uid('ship')),
    nameFa: String(m.nameFa || m.nameEn || 'Standard'),
    nameEn: String(m.nameEn || m.nameFa || 'Standard'),
    descriptionFa: String(m.descriptionFa || ''),
    descriptionEn: String(m.descriptionEn || ''),
    feeUsd: fromCents(Math.max(0, Number(m.feeCents || 0))),
    freeOverUsd:
      m.freeOverCents !== null && m.freeOverCents !== undefined && Number(m.freeOverCents) > 0
        ? fromCents(Number(m.freeOverCents))
        : null,
    estimatedDays: String(m.estimatedDays || '1-3'),
    enabled: Boolean(m.enabled),
  }));
}

async function isWebsiteModuleEnabled(workspaceId: string): Promise<boolean> {
  const rows = await db
    .select({ enabled: workspaceModules.enabled })
    .from(workspaceModules)
    .where(
      and(
        eq(workspaceModules.workspaceId, workspaceId),
        eq(workspaceModules.moduleId, 'website'),
      ),
    )
    .limit(1);
  if (rows.length === 0) return true;
  return Boolean(rows[0].enabled);
}

function mapStoreConfig(row: typeof storeConfigs.$inferSelect): StoreConfig {
  const validThemes: StoreThemeId[] = [
    'minimal_apple',
    'modern_retail',
    'b2b_catalog',
    'luxury_atelier',
    'organic_artisan',
  ];
  return {
    id: row.id,
    slug: row.slug,
    customDomain: row.customDomain ?? undefined,
    customDomainVerified: Boolean(row.customDomainVerified),
    domainVerificationToken: row.domainVerificationToken ?? undefined,
    enabled: row.enabled,
    themeId: (validThemes.includes(row.themeId as StoreThemeId)
      ? row.themeId
      : 'minimal_apple') as StoreThemeId,
    brandName: { fa: row.brandNameFa, en: row.brandNameEn },
    tagline: { fa: row.taglineFa, en: row.taglineEn },
    logoUrl: row.logoUrl ?? undefined,
    accentColor: row.accentColor,
    buttonStyle: (['pill', 'rounded', 'sharp'].includes(row.buttonStyle)
      ? row.buttonStyle
      : 'pill') as StoreButtonStyle,
    announcement: { fa: row.announcementFa, en: row.announcementEn },
    contactPhone: row.contactPhone ?? undefined,
    contactEmail: row.contactEmail ?? undefined,
    contactAddress: { fa: row.contactAddressFa, en: row.contactAddressEn },
    seoTitle: { fa: row.seoTitleFa, en: row.seoTitleEn },
    seoDescription: { fa: row.seoDescriptionFa, en: row.seoDescriptionEn },
    seoOgImageUrl: row.seoOgImageUrl ?? undefined,
    robotsDisallow: Boolean(row.robotsDisallow),
    shippingMethods: mapShippingMethods(row.shippingMethods),
    enableCod: row.enableCod,
    enableOnlineQuoteAccept: row.enableOnlineQuoteAccept,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapStorePage(row: typeof storePages.$inferSelect): StorePage {
  const sections: StoreSectionBlock[] = Array.isArray(row.sections)
    ? row.sections
        .filter((s) => s && typeof s.type === 'string' && s.type in SECTION_BLOCK_REGISTRY)
        .map((s) => ({
          id: String(s.id || uid('sec')),
          type: s.type as StoreSectionType,
          visible: Boolean(s.visible),
          settings: s.settings && typeof s.settings === 'object' ? s.settings : {},
        }))
    : [];
  return {
    id: row.id,
    slug: row.slug,
    title: { fa: row.titleFa, en: row.titleEn },
    isHome: row.isHome,
    published: row.published,
    showInNav: Boolean(row.showInNav),
    sortOrder: Number(row.sortOrder ?? 0),
    seoTitle: { fa: row.seoTitleFa ?? '', en: row.seoTitleEn ?? '' },
    seoDescription: { fa: row.seoDescriptionFa ?? '', en: row.seoDescriptionEn ?? '' },
    sections,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapBlogPost(row: typeof storeBlogPosts.$inferSelect): StoreBlogPost {
  return {
    id: row.id,
    slug: row.slug,
    title: { fa: row.titleFa, en: row.titleEn },
    excerpt: { fa: row.excerptFa, en: row.excerptEn },
    body: { fa: row.bodyFa, en: row.bodyEn },
    coverImageUrl: row.coverImageUrl ?? undefined,
    category: { fa: row.categoryFa, en: row.categoryEn },
    authorName: row.authorName,
    published: row.published,
    publishedAt: row.publishedAt?.toISOString(),
    seoTitle: { fa: row.seoTitleFa, en: row.seoTitleEn },
    seoDescription: { fa: row.seoDescriptionFa, en: row.seoDescriptionEn },
    updatedAt: row.updatedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

function mapProductReview(
  row: typeof storeProductReviews.$inferSelect,
  productMeta?: { nameFa: string; nameEn: string; sku: string },
): StoreProductReview {
  return {
    id: row.id,
    catalogItemId: row.catalogItemId,
    productName: productMeta
      ? { fa: productMeta.nameFa, en: productMeta.nameEn }
      : undefined,
    productSku: productMeta?.sku,
    authorName: row.authorName,
    authorEmail: row.authorEmail ?? undefined,
    rating: row.rating,
    title: row.title,
    comment: row.comment,
    verifiedPurchase: Boolean(row.verifiedPurchase),
    status: row.status as StoreProductReview['status'],
    replyText: row.replyText ?? undefined,
    repliedAt: row.repliedAt?.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

function mapPaymentGateway(
  row: typeof storePaymentGateways.$inferSelect,
): StorePaymentGatewayConfig {
  return {
    id: row.id,
    provider: row.provider as PaymentGatewayProvider,
    enabled: row.enabled,
    sandbox: row.sandbox,
    labelFa: row.labelFa,
    labelEn: row.labelEn,
    hasMerchantId: Boolean(row.merchantIdEnc),
    merchantIdPreview: row.merchantIdPreview ?? undefined,
    hasSecretKey: Boolean(row.secretKeyEnc),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function sanitizeSectionBlocks(rawSections: StoreSectionBlock[]): StoredSectionBlock[] {
  return rawSections
    .filter((sec) => sec && sec.type in SECTION_BLOCK_REGISTRY)
    .slice(0, 20)
    .map((sec) => {
      const nextSettings: Record<string, unknown> = { ...(sec.settings || {}) };
      if (typeof nextSettings.imageUrl === 'string') {
        nextSettings.imageUrl = sanitizeSafeUrl(nextSettings.imageUrl) ?? '';
      }
      return {
        id: String(sec.id || uid('sec')).slice(0, 64),
        type: sec.type,
        visible: Boolean(sec.visible),
        settings: nextSettings,
      };
    });
}

async function ensureDefaultPaymentGateways(
  workspaceId: string,
): Promise<Array<typeof storePaymentGateways.$inferSelect>> {
  const existing = await db
    .select()
    .from(storePaymentGateways)
    .where(eq(storePaymentGateways.workspaceId, workspaceId));

  const existingProviders = new Set(existing.map((r) => r.provider));
  const defaults: Array<{
    provider: PaymentGatewayProvider;
    labelFa: string;
    labelEn: string;
  }> = [
    {
      provider: 'zarinpal',
      labelFa: 'درگاه پرداخت زرین‌پال',
      labelEn: 'Zarinpal Payment Gateway',
    },
    {
      provider: 'zibal',
      labelFa: 'درگاه پرداخت زیبال',
      labelEn: 'Zibal Payment Gateway',
    },
    {
      provider: 'stripe',
      labelFa: 'پرداخت بین‌المللی Stripe',
      labelEn: 'Stripe Online Checkout',
    },
  ];

  const toInsert = defaults
    .filter((d) => !existingProviders.has(d.provider))
    .map((d) => ({
      id: uid('pgw'),
      workspaceId,
      provider: d.provider,
      enabled: false,
      sandbox: true,
      labelFa: d.labelFa,
      labelEn: d.labelEn,
    }));

  if (toInsert.length > 0) {
    await db
      .insert(storePaymentGateways)
      .values(toInsert)
      .onConflictDoNothing();
    return db
      .select()
      .from(storePaymentGateways)
      .where(eq(storePaymentGateways.workspaceId, workspaceId))
      .orderBy(asc(storePaymentGateways.provider));
  }

  return existing.sort((a, b) => a.provider.localeCompare(b.provider));
}

export async function ensureStoreBootstrapped(workspaceId: string): Promise<{
  configRow: typeof storeConfigs.$inferSelect;
  homePageRow: typeof storePages.$inferSelect;
}> {
  const [ws] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);
  if (!ws) {
    throw new Error('Workspace not found.');
  }

  let [configRow] = await db
    .select()
    .from(storeConfigs)
    .where(eq(storeConfigs.workspaceId, workspaceId))
    .limit(1);

  if (!configRow) {
    const baseSlug = normalizeSlug(ws.slug) || `store-${crypto.randomBytes(3).toString('hex')}`;
    const existingSlug = await db
      .select({ id: storeConfigs.id })
      .from(storeConfigs)
      .where(eq(storeConfigs.slug, baseSlug))
      .limit(1);
    const finalSlug =
      existingSlug.length === 0
        ? baseSlug
        : `${baseSlug}-${crypto.randomBytes(2).toString('hex')}`;

    const [inserted] = await db
      .insert(storeConfigs)
      .values({
        id: uid('stc'),
        workspaceId,
        slug: finalSlug,
        domainVerificationToken: `brandyar-verify=${crypto.randomBytes(12).toString('hex')}`,
        enabled: true,
        themeId: 'minimal_apple',
        brandNameFa: ws.nameFa,
        brandNameEn: ws.nameEn,
        taglineFa: 'فروشگاه آنلاین رسمی متصل به انبار و پرتال مشتریان',
        taglineEn: 'Official Online Store Connected to Live Inventory & Customer Portal',
        accentColor: '#0071e3',
        buttonStyle: 'pill',
        announcementFa: 'ارسال سریع سفارش‌ها همراه با لینک پرتال پیگیری اختصاصی',
        announcementEn: 'Fast fulfillment with live order tracking via your dedicated Customer Portal',
        contactAddressFa: 'تهران، دفتر مرکزی',
        contactAddressEn: 'Headquarters',
        seoTitleFa: ws.nameFa,
        seoTitleEn: ws.nameEn,
        seoDescriptionFa: `فروشگاه رسمی ${ws.nameFa}`,
        seoDescriptionEn: `Official store of ${ws.nameEn}`,
        shippingMethods: createDefaultShippingMethods(),
        enableCod: true,
        enableOnlineQuoteAccept: true,
      })
      .returning();
    configRow = inserted;
  } else if (
    !configRow.domainVerificationToken ||
    !Array.isArray(configRow.shippingMethods) ||
    configRow.shippingMethods.length === 0
  ) {
    const nextToken =
      configRow.domainVerificationToken ||
      `brandyar-verify=${crypto.randomBytes(12).toString('hex')}`;
    const nextShipping =
      Array.isArray(configRow.shippingMethods) && configRow.shippingMethods.length > 0
        ? configRow.shippingMethods
        : createDefaultShippingMethods();
    const [updated] = await db
      .update(storeConfigs)
      .set({
        domainVerificationToken: nextToken,
        shippingMethods: nextShipping,
      })
      .where(eq(storeConfigs.id, configRow.id))
      .returning();
    if (updated) configRow = updated;
  }

  let [homePageRow] = await db
    .select()
    .from(storePages)
    .where(and(eq(storePages.workspaceId, workspaceId), eq(storePages.isHome, true)))
    .limit(1);

  if (!homePageRow) {
    const [insertedPage] = await db
      .insert(storePages)
      .values({
        id: uid('spg'),
        workspaceId,
        slug: 'home',
        titleFa: 'صفحه اصلی',
        titleEn: 'Home',
        isHome: true,
        published: true,
        showInNav: true,
        sortOrder: 0,
        sections: createDefaultHomeSections(configRow.brandNameFa, configRow.brandNameEn),
      })
      .returning();
    homePageRow = insertedPage;
  }

  await ensureDefaultPaymentGateways(workspaceId);

  return { configRow, homePageRow };
}

export async function getWebsiteStudioOverview(
  auth: AuthContext,
): Promise<WebsiteStudioOverview> {
  const { configRow } = await ensureStoreBootstrapped(auth.workspaceId);

  const [
    pageRows,
    tokenRows,
    partyRows,
    catStatsRows,
    webOrderCountRows,
    gatewayRows,
    txRows,
    leadFormRows,
    blogRows,
    reviewRows,
    catalogMiniRows,
  ] = await Promise.all([
    db
      .select()
      .from(storePages)
      .where(eq(storePages.workspaceId, auth.workspaceId))
      .orderBy(desc(storePages.isHome), asc(storePages.sortOrder), asc(storePages.createdAt)),
    db
      .select()
      .from(customerPortalTokens)
      .where(eq(customerPortalTokens.workspaceId, auth.workspaceId))
      .orderBy(desc(customerPortalTokens.createdAt))
      .limit(100),
    db
      .select({
        id: parties.id,
        code: parties.code,
        nameFa: parties.nameFa,
        nameEn: parties.nameEn,
        email: parties.email,
      })
      .from(parties)
      .where(eq(parties.workspaceId, auth.workspaceId)),
    db
      .select({
        publishedCount: sql<number>`count(*) filter (where ${catalogItems.isPublished} = true)::int`,
        featuredCount: sql<number>`count(*) filter (where ${catalogItems.isPublished} = true and ${catalogItems.isFeatured} = true)::int`,
      })
      .from(catalogItems)
      .where(eq(catalogItems.workspaceId, auth.workspaceId)),
    db
      .select({ cnt: count() })
      .from(salesOrders)
      .where(
        and(
          eq(salesOrders.workspaceId, auth.workspaceId),
          sql`${salesOrders.number} LIKE 'SO-WEB-%'`,
        ),
      ),
    db
      .select()
      .from(storePaymentGateways)
      .where(eq(storePaymentGateways.workspaceId, auth.workspaceId))
      .orderBy(asc(storePaymentGateways.provider)),
    db
      .select()
      .from(storePaymentTransactions)
      .where(eq(storePaymentTransactions.workspaceId, auth.workspaceId))
      .orderBy(desc(storePaymentTransactions.createdAt))
      .limit(20),
    db
      .select({
        slug: marketingLeadForms.slug,
        titleFa: marketingLeadForms.titleFa,
        titleEn: marketingLeadForms.titleEn,
        description: marketingLeadForms.description,
      })
      .from(marketingLeadForms)
      .where(
        and(
          eq(marketingLeadForms.workspaceId, auth.workspaceId),
          eq(marketingLeadForms.active, true),
        ),
      )
      .orderBy(desc(marketingLeadForms.createdAt))
      .limit(50),
    db
      .select()
      .from(storeBlogPosts)
      .where(eq(storeBlogPosts.workspaceId, auth.workspaceId))
      .orderBy(desc(storeBlogPosts.createdAt))
      .limit(100),
    db
      .select()
      .from(storeProductReviews)
      .where(eq(storeProductReviews.workspaceId, auth.workspaceId))
      .orderBy(desc(storeProductReviews.createdAt))
      .limit(150),
    db
      .select({
        id: catalogItems.id,
        sku: catalogItems.sku,
        nameFa: catalogItems.nameFa,
        nameEn: catalogItems.nameEn,
      })
      .from(catalogItems)
      .where(eq(catalogItems.workspaceId, auth.workspaceId)),
  ]);

  const partyMap = new Map(partyRows.map((p) => [p.id, p]));
  const catalogMiniMap = new Map(catalogMiniRows.map((c) => [c.id, c]));
  const now = Date.now();

  const portalTokens: CustomerPortalTokenSummary[] = tokenRows.map((tok) => {
    const p = partyMap.get(tok.partyId);
    const isRevoked = Boolean(tok.revokedAt);
    const isExpired = Boolean(tok.expiresAt && tok.expiresAt.getTime() < now);
    const status: 'active' | 'revoked' | 'expired' = isRevoked
      ? 'revoked'
      : isExpired
        ? 'expired'
        : 'active';
    return {
      id: tok.id,
      partyId: tok.partyId,
      partyName: p ? { fa: p.nameFa, en: p.nameEn } : { fa: 'مشتری', en: 'Customer' },
      partyCode: p?.code ?? '—',
      partyEmail: p?.email ?? '',
      label: tok.label,
      tokenPrefix: tok.tokenPrefix,
      status,
      expiresAt: tok.expiresAt?.toISOString(),
      revokedAt: tok.revokedAt?.toISOString(),
      lastAccessedAt: tok.lastAccessedAt?.toISOString(),
      createdByName: tok.createdByName,
      createdAt: tok.createdAt.toISOString(),
    };
  });

  const activePortalLinks = portalTokens.filter((t) => t.status === 'active').length;
  const domainCfg = getPlatformDomainConfig();

  const recentTransactions: StorePaymentTransactionSummary[] = txRows.map((tx) => ({
    id: tx.id,
    orderId: tx.orderId,
    provider: tx.provider as PaymentGatewayProvider,
    amountUsd: fromCents(tx.amountCents),
    currency: (tx.currency || 'IRT') as CurrencyCode,
    status: tx.status as StorePaymentTransactionSummary['status'],
    refId: tx.refId ?? undefined,
    sandbox: tx.sandbox,
    createdAt: tx.createdAt.toISOString(),
    verifiedAt: tx.verifiedAt?.toISOString(),
  }));

  const leadForms: PublicStoreLeadForm[] = leadFormRows.map((lf) => ({
    slug: lf.slug,
    title: { fa: lf.titleFa, en: lf.titleEn },
    description: lf.description ?? undefined,
  }));

  const blogPosts = blogRows.map(mapBlogPost);
  const reviews = reviewRows.map((r) =>
    mapProductReview(r, catalogMiniMap.get(r.catalogItemId)),
  );

  return {
    storeConfig: mapStoreConfig(configRow),
    pages: pageRows.map(mapStorePage),
    blogPosts,
    reviews,
    portalTokens,
    paymentGateways: gatewayRows.map(mapPaymentGateway),
    recentTransactions,
    leadForms,
    domainInfo: {
      baseDomain: domainCfg.baseDomain,
      appSubdomain: domainCfg.appSubdomain,
      subdomainUrl: domainCfg.baseDomain
        ? `https://${configRow.slug}.${domainCfg.baseDomain}`
        : null,
      customDomainTargetHost: domainCfg.targetHost,
    },
    seoEndpoints: {
      sitemapPath: `/sitemap.xml?store=${encodeURIComponent(configRow.slug)}`,
      robotsPath: `/robots.txt?store=${encodeURIComponent(configRow.slug)}`,
    },
    stats: {
      publishedProducts: Number(catStatsRows[0]?.publishedCount ?? 0),
      featuredProducts: Number(catStatsRows[0]?.featuredCount ?? 0),
      activePortalLinks,
      storefrontOrders: Number(webOrderCountRows[0]?.cnt ?? 0),
      publishedPosts: blogPosts.filter((p) => p.published).length,
      pendingReviews: reviews.filter((r) => r.status === 'pending').length,
    },
  };
}

export async function updateStoreConfigRecord(
  auth: AuthContext,
  input: {
    slug?: string;
    customDomain?: string | null;
    enabled?: boolean;
    themeId?: StoreThemeId;
    brandNameFa?: string;
    brandNameEn?: string;
    taglineFa?: string;
    taglineEn?: string;
    logoUrl?: string | null;
    accentColor?: string;
    buttonStyle?: StoreButtonStyle;
    announcementFa?: string;
    announcementEn?: string;
    contactPhone?: string | null;
    contactEmail?: string | null;
    contactAddressFa?: string;
    contactAddressEn?: string;
    seoTitleFa?: string;
    seoTitleEn?: string;
    seoDescriptionFa?: string;
    seoDescriptionEn?: string;
    seoOgImageUrl?: string | null;
    robotsDisallow?: boolean;
    enableCod?: boolean;
    enableOnlineQuoteAccept?: boolean;
  },
  ipAddress?: string,
): Promise<WebsiteStudioOverview> {
  const { configRow } = await ensureStoreBootstrapped(auth.workspaceId);

  let nextSlug = configRow.slug;
  if (input.slug !== undefined) {
    const cleaned = normalizeSlug(input.slug);
    if (cleaned.length < 2) {
      throw new Error('Store URL slug must be at least 2 alphanumeric characters.');
    }
    const reservedSlugs = new Set(['app', 'www', 'api', 'admin', 'mail', 'portal', 'cdn']);
    if (reservedSlugs.has(cleaned)) {
      throw new Error('This store slug is reserved by the platform.');
    }
    if (cleaned !== configRow.slug) {
      const collision = await db
        .select({ id: storeConfigs.id })
        .from(storeConfigs)
        .where(eq(storeConfigs.slug, cleaned))
        .limit(1);
      if (collision.length > 0) {
        throw new Error('This store URL slug is already in use.');
      }
      nextSlug = cleaned;
    }
  }

  let nextCustomDomain = configRow.customDomain;
  let nextCustomDomainVerified = configRow.customDomainVerified;
  if (input.customDomain !== undefined) {
    const rawTrim = input.customDomain?.trim() || '';
    if (!rawTrim) {
      nextCustomDomain = null;
      nextCustomDomainVerified = false;
    } else {
      const normalized = normalizeHostname(rawTrim);
      if (!normalized) {
        throw new Error('Please enter a valid domain name (e.g. shop.yourbrand.com).');
      }
      if (normalized !== configRow.customDomain) {
        const collision = await db
          .select({ id: storeConfigs.id })
          .from(storeConfigs)
          .where(eq(storeConfigs.customDomain, normalized))
          .limit(1);
        if (collision.length > 0) {
          throw new Error('This custom domain is already connected to another workspace.');
        }
        nextCustomDomain = normalized;
        nextCustomDomainVerified = false;
      }
    }
  }

  const nextAccent =
    input.accentColor && isValidHexColor(input.accentColor)
      ? input.accentColor
      : configRow.accentColor;

  const nextLogoUrl =
    input.logoUrl === undefined
      ? configRow.logoUrl
      : sanitizeSafeUrl(input.logoUrl) ?? null;

  await db
    .update(storeConfigs)
    .set({
      slug: nextSlug,
      customDomain: nextCustomDomain,
      customDomainVerified: nextCustomDomainVerified,
      enabled: input.enabled ?? configRow.enabled,
      themeId: input.themeId ?? configRow.themeId,
      brandNameFa: input.brandNameFa?.trim() || configRow.brandNameFa,
      brandNameEn: input.brandNameEn?.trim() || configRow.brandNameEn,
      taglineFa: input.taglineFa !== undefined ? input.taglineFa.trim() : configRow.taglineFa,
      taglineEn: input.taglineEn !== undefined ? input.taglineEn.trim() : configRow.taglineEn,
      logoUrl: nextLogoUrl,
      accentColor: nextAccent,
      buttonStyle: input.buttonStyle ?? configRow.buttonStyle,
      announcementFa:
        input.announcementFa !== undefined
          ? input.announcementFa.trim()
          : configRow.announcementFa,
      announcementEn:
        input.announcementEn !== undefined
          ? input.announcementEn.trim()
          : configRow.announcementEn,
      contactPhone:
        input.contactPhone === undefined
          ? configRow.contactPhone
          : input.contactPhone?.trim() || null,
      contactEmail:
        input.contactEmail === undefined
          ? configRow.contactEmail
          : input.contactEmail?.trim() || null,
      contactAddressFa:
        input.contactAddressFa !== undefined
          ? input.contactAddressFa.trim()
          : configRow.contactAddressFa,
      contactAddressEn:
        input.contactAddressEn !== undefined
          ? input.contactAddressEn.trim()
          : configRow.contactAddressEn,
      seoTitleFa:
        input.seoTitleFa !== undefined ? input.seoTitleFa.trim() : configRow.seoTitleFa,
      seoTitleEn:
        input.seoTitleEn !== undefined ? input.seoTitleEn.trim() : configRow.seoTitleEn,
      seoDescriptionFa:
        input.seoDescriptionFa !== undefined
          ? input.seoDescriptionFa.trim()
          : configRow.seoDescriptionFa,
      seoDescriptionEn:
        input.seoDescriptionEn !== undefined
          ? input.seoDescriptionEn.trim()
          : configRow.seoDescriptionEn,
      seoOgImageUrl:
        input.seoOgImageUrl === undefined
          ? configRow.seoOgImageUrl
          : sanitizeSafeUrl(input.seoOgImageUrl) ?? null,
      robotsDisallow: input.robotsDisallow ?? configRow.robotsDisallow,
      enableCod: input.enableCod ?? configRow.enableCod,
      enableOnlineQuoteAccept:
        input.enableOnlineQuoteAccept ?? configRow.enableOnlineQuoteAccept,
      updatedAt: new Date(),
    })
    .where(eq(storeConfigs.id, configRow.id));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'website.config.updated',
    entityType: 'store_config',
    entityId: configRow.id,
    afterJson: {
      slug: nextSlug,
      customDomain: nextCustomDomain,
      themeId: input.themeId ?? configRow.themeId,
      enabled: input.enabled ?? configRow.enabled,
    },
    ipAddress,
  });

  return getWebsiteStudioOverview(auth);
}

export async function verifyStoreCustomDomain(
  auth: AuthContext,
  ipAddress?: string,
): Promise<{ verified: boolean; overview: WebsiteStudioOverview }> {
  const { configRow } = await ensureStoreBootstrapped(auth.workspaceId);
  const domain = normalizeHostname(configRow.customDomain);
  if (!domain) {
    throw new Error('Save a custom domain first before verifying DNS.');
  }
  const token = configRow.domainVerificationToken || '';
  const { targetHost, baseDomain } = getPlatformDomainConfig();

  let verified = false;
  try {
    const txtRecords = await dns.resolveTxt(domain);
    const flattened = txtRecords.map((parts) => parts.join(''));
    if (token && flattened.some((entry) => entry.includes(token))) {
      verified = true;
    }
  } catch {
    // NXDOMAIN or no TXT record yet
  }

  if (!verified) {
    try {
      const cnames = await dns.resolveCname(domain);
      const normalizedTargets = [targetHost, baseDomain].filter((v): v is string => Boolean(v));
      if (
        normalizedTargets.length > 0 &&
        cnames.some((c) => {
          const clean = c.toLowerCase().replace(/\.$/, '');
          return normalizedTargets.some((tHost) => clean === tHost || clean.endsWith(`.${tHost}`));
        })
      ) {
        verified = true;
      }
    } catch {
      // No CNAME found
    }
  }

  if (verified !== configRow.customDomainVerified) {
    await db
      .update(storeConfigs)
      .set({ customDomainVerified: verified, updatedAt: new Date() })
      .where(eq(storeConfigs.id, configRow.id));

    await recordAuditLog({
      organizationId: auth.organizationId,
      workspaceId: auth.workspaceId,
      actorUserId: auth.userId,
      actorEmail: auth.email,
      actorName: auth.fullName,
      action: 'website.domain.verified',
      entityType: 'store_config',
      entityId: configRow.id,
      afterJson: { customDomain: domain, verified },
      ipAddress,
    });
  }

  const overview = await getWebsiteStudioOverview(auth);
  return { verified, overview };
}

export async function updateStoreShippingMethodsRecord(
  auth: AuthContext,
  methods: Array<{
    id?: string;
    nameFa: string;
    nameEn: string;
    descriptionFa?: string;
    descriptionEn?: string;
    feeUsd: number;
    freeOverUsd?: number | null;
    estimatedDays?: string;
    enabled: boolean;
  }>,
  ipAddress?: string,
): Promise<WebsiteStudioOverview> {
  const { configRow } = await ensureStoreBootstrapped(auth.workspaceId);

  const sanitized: StoredShippingMethod[] = methods.slice(0, 12).map((m) => ({
    id: (m.id?.trim() || uid('ship')).slice(0, 48),
    nameFa: m.nameFa.trim() || m.nameEn.trim() || 'ارسال',
    nameEn: m.nameEn.trim() || m.nameFa.trim() || 'Shipping',
    descriptionFa: (m.descriptionFa ?? '').trim().slice(0, 240),
    descriptionEn: (m.descriptionEn ?? '').trim().slice(0, 240),
    feeCents: Math.max(0, toCents(Number(m.feeUsd) || 0)),
    freeOverCents:
      m.freeOverUsd !== null && m.freeOverUsd !== undefined && Number(m.freeOverUsd) > 0
        ? toCents(Number(m.freeOverUsd))
        : null,
    estimatedDays: (m.estimatedDays ?? '1-3').trim().slice(0, 32),
    enabled: Boolean(m.enabled),
  }));

  await db
    .update(storeConfigs)
    .set({ shippingMethods: sanitized, updatedAt: new Date() })
    .where(eq(storeConfigs.id, configRow.id));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'website.shipping.updated',
    entityType: 'store_config',
    entityId: configRow.id,
    afterJson: { methodCount: sanitized.length },
    ipAddress,
  });

  return getWebsiteStudioOverview(auth);
}

export async function upsertStorePaymentGatewayRecord(
  auth: AuthContext,
  provider: PaymentGatewayProvider,
  input: {
    enabled?: boolean;
    sandbox?: boolean;
    labelFa?: string;
    labelEn?: string;
    merchantId?: string | null;
    secretKey?: string | null;
  },
  ipAddress?: string,
): Promise<WebsiteStudioOverview> {
  await ensureStoreBootstrapped(auth.workspaceId);

  const [existing] = await db
    .select()
    .from(storePaymentGateways)
    .where(
      and(
        eq(storePaymentGateways.workspaceId, auth.workspaceId),
        eq(storePaymentGateways.provider, provider),
      ),
    )
    .limit(1);

  if (!existing) {
    throw new Error('Payment gateway record not found.');
  }

  let nextMerchantEnc = existing.merchantIdEnc;
  let nextMerchantPreview = existing.merchantIdPreview;
  if (input.merchantId !== undefined) {
    const trimmed = input.merchantId?.trim() || '';
    if (!trimmed) {
      nextMerchantEnc = null;
      nextMerchantPreview = null;
    } else {
      nextMerchantEnc = encryptGatewaySecret(trimmed);
      nextMerchantPreview = maskCredentialPreview(trimmed);
    }
  }

  let nextSecretEnc = existing.secretKeyEnc;
  if (input.secretKey !== undefined) {
    const trimmed = input.secretKey?.trim() || '';
    nextSecretEnc = trimmed ? encryptGatewaySecret(trimmed) : null;
  }

  await db
    .update(storePaymentGateways)
    .set({
      enabled: input.enabled ?? existing.enabled,
      sandbox: input.sandbox ?? existing.sandbox,
      labelFa: input.labelFa?.trim() || existing.labelFa,
      labelEn: input.labelEn?.trim() || existing.labelEn,
      merchantIdEnc: nextMerchantEnc,
      merchantIdPreview: nextMerchantPreview,
      secretKeyEnc: nextSecretEnc,
      updatedAt: new Date(),
    })
    .where(eq(storePaymentGateways.id, existing.id));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'website.payment_gateway.updated',
    entityType: 'store_payment_gateway',
    entityId: existing.id,
    afterJson: {
      provider,
      enabled: input.enabled ?? existing.enabled,
      sandbox: input.sandbox ?? existing.sandbox,
      hasMerchantId: Boolean(nextMerchantEnc),
      hasSecretKey: Boolean(nextSecretEnc),
    },
    ipAddress,
  });

  return getWebsiteStudioOverview(auth);
}

export async function applyStoreThemeRecord(
  auth: AuthContext,
  themeId: StoreThemeId,
  ipAddress?: string,
): Promise<WebsiteStudioOverview> {
  const preset = STORE_THEMES[themeId];
  if (!preset) {
    throw new Error('Invalid store theme preset.');
  }
  return updateStoreConfigRecord(
    auth,
    {
      themeId: preset.id,
      accentColor: preset.defaultAccent,
      buttonStyle: preset.defaultButtonStyle,
    },
    ipAddress,
  );
}

export async function createStorePageRecord(
  auth: AuthContext,
  input: {
    titleFa: string;
    titleEn: string;
    slug: string;
    preset?: 'about' | 'contact' | 'landing' | 'terms';
    showInNav?: boolean;
    published?: boolean;
  },
  ipAddress?: string,
): Promise<{ overview: WebsiteStudioOverview; pageId: string }> {
  const { configRow } = await ensureStoreBootstrapped(auth.workspaceId);

  const cleanedSlug = normalizeSlug(input.slug);
  if (cleanedSlug.length < 2 || cleanedSlug === 'home') {
    throw new Error('Page URL slug must be at least 2 alphanumeric characters and cannot be "home".');
  }

  const collision = await db
    .select({ id: storePages.id })
    .from(storePages)
    .where(
      and(eq(storePages.workspaceId, auth.workspaceId), eq(storePages.slug, cleanedSlug)),
    )
    .limit(1);
  if (collision.length > 0) {
    throw new Error('A page with this slug already exists.');
  }

  const existingCount = await db
    .select({ cnt: count() })
    .from(storePages)
    .where(eq(storePages.workspaceId, auth.workspaceId));

  const pageId = uid('spg');
  const starterSections = createStarterPageSections(
    input.preset ?? 'about',
    configRow.brandNameFa,
    configRow.brandNameEn,
  );

  await db.insert(storePages).values({
    id: pageId,
    workspaceId: auth.workspaceId,
    slug: cleanedSlug,
    titleFa: input.titleFa.trim(),
    titleEn: input.titleEn.trim(),
    isHome: false,
    published: input.published ?? true,
    showInNav: input.showInNav ?? true,
    sortOrder: Number(existingCount[0]?.cnt ?? 1),
    sections: starterSections,
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'website.page.created',
    entityType: 'store_page',
    entityId: pageId,
    afterJson: { slug: cleanedSlug, titleEn: input.titleEn.trim() },
    ipAddress,
  });

  const overview = await getWebsiteStudioOverview(auth);
  return { overview, pageId };
}

export async function saveStorePageSections(
  auth: AuthContext,
  pageId: string,
  input: {
    titleFa?: string;
    titleEn?: string;
    slug?: string;
    published?: boolean;
    showInNav?: boolean;
    seoTitleFa?: string;
    seoTitleEn?: string;
    seoDescriptionFa?: string;
    seoDescriptionEn?: string;
    sections: StoreSectionBlock[];
  },
  ipAddress?: string,
): Promise<WebsiteStudioOverview> {
  await ensureStoreBootstrapped(auth.workspaceId);

  const [existing] = await db
    .select()
    .from(storePages)
    .where(and(eq(storePages.workspaceId, auth.workspaceId), eq(storePages.id, pageId)))
    .limit(1);

  if (!existing) {
    throw new Error('Store page not found.');
  }

  let nextSlug = existing.slug;
  if (!existing.isHome && input.slug !== undefined) {
    const cleaned = normalizeSlug(input.slug);
    if (cleaned.length < 2 || cleaned === 'home') {
      throw new Error('Invalid page URL slug.');
    }
    if (cleaned !== existing.slug) {
      const collision = await db
        .select({ id: storePages.id })
        .from(storePages)
        .where(
          and(eq(storePages.workspaceId, auth.workspaceId), eq(storePages.slug, cleaned)),
        )
        .limit(1);
      if (collision.length > 0) {
        throw new Error('A page with this slug already exists.');
      }
      nextSlug = cleaned;
    }
  }

  const sanitized = sanitizeSectionBlocks(input.sections);

  await db
    .update(storePages)
    .set({
      slug: nextSlug,
      titleFa: input.titleFa?.trim() || existing.titleFa,
      titleEn: input.titleEn?.trim() || existing.titleEn,
      published: existing.isHome ? true : (input.published ?? existing.published),
      showInNav: existing.isHome ? true : (input.showInNav ?? existing.showInNav),
      seoTitleFa:
        input.seoTitleFa !== undefined ? input.seoTitleFa.trim() : existing.seoTitleFa,
      seoTitleEn:
        input.seoTitleEn !== undefined ? input.seoTitleEn.trim() : existing.seoTitleEn,
      seoDescriptionFa:
        input.seoDescriptionFa !== undefined
          ? input.seoDescriptionFa.trim()
          : existing.seoDescriptionFa,
      seoDescriptionEn:
        input.seoDescriptionEn !== undefined
          ? input.seoDescriptionEn.trim()
          : existing.seoDescriptionEn,
      sections: sanitized,
      updatedAt: new Date(),
    })
    .where(eq(storePages.id, existing.id));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'website.page.saved',
    entityType: 'store_page',
    entityId: existing.id,
    afterJson: { slug: nextSlug, sectionCount: sanitized.length },
    ipAddress,
  });

  return getWebsiteStudioOverview(auth);
}

export async function deleteStorePageRecord(
  auth: AuthContext,
  pageId: string,
  ipAddress?: string,
): Promise<WebsiteStudioOverview> {
  const [existing] = await db
    .select()
    .from(storePages)
    .where(and(eq(storePages.workspaceId, auth.workspaceId), eq(storePages.id, pageId)))
    .limit(1);

  if (!existing) {
    throw new Error('Store page not found.');
  }
  if (existing.isHome) {
    throw new Error('The storefront home page cannot be deleted.');
  }

  await db.delete(storePages).where(eq(storePages.id, existing.id));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'website.page.deleted',
    entityType: 'store_page',
    entityId: existing.id,
    afterJson: { slug: existing.slug },
    ipAddress,
  });

  return getWebsiteStudioOverview(auth);
}

// =============================================================================
// BLOG / ARTICLES CRUD & CUSTOMER REVIEWS MODERATION (Phase 3.6.3)
// =============================================================================

export async function createStoreBlogPostRecord(
  auth: AuthContext,
  input: {
    titleFa: string;
    titleEn: string;
    slug: string;
    excerptFa?: string;
    excerptEn?: string;
    bodyFa?: string;
    bodyEn?: string;
    coverImageUrl?: string | null;
    categoryFa?: string;
    categoryEn?: string;
    authorName?: string;
    published?: boolean;
    seoTitleFa?: string;
    seoTitleEn?: string;
    seoDescriptionFa?: string;
    seoDescriptionEn?: string;
  },
  ipAddress?: string,
): Promise<WebsiteStudioOverview> {
  await ensureStoreBootstrapped(auth.workspaceId);

  const cleanedSlug = normalizeSlug(input.slug || input.titleEn || input.titleFa);
  if (cleanedSlug.length < 2) {
    throw new Error('Article slug must contain at least 2 alphanumeric characters.');
  }

  const collision = await db
    .select({ id: storeBlogPosts.id })
    .from(storeBlogPosts)
    .where(
      and(
        eq(storeBlogPosts.workspaceId, auth.workspaceId),
        eq(storeBlogPosts.slug, cleanedSlug),
      ),
    )
    .limit(1);
  if (collision.length > 0) {
    throw new Error('An article with this slug already exists.');
  }

  const id = uid('post');
  const isPublished = input.published !== false;
  await db.insert(storeBlogPosts).values({
    id,
    workspaceId: auth.workspaceId,
    slug: cleanedSlug,
    titleFa: input.titleFa.trim() || input.titleEn.trim(),
    titleEn: input.titleEn.trim() || input.titleFa.trim(),
    excerptFa: (input.excerptFa ?? '').trim(),
    excerptEn: (input.excerptEn ?? '').trim(),
    bodyFa: (input.bodyFa ?? '').trim(),
    bodyEn: (input.bodyEn ?? '').trim(),
    coverImageUrl: sanitizeSafeUrl(input.coverImageUrl) ?? null,
    categoryFa: (input.categoryFa ?? '').trim(),
    categoryEn: (input.categoryEn ?? '').trim(),
    authorName: (input.authorName ?? auth.fullName).trim(),
    published: isPublished,
    publishedAt: isPublished ? new Date() : null,
    seoTitleFa: (input.seoTitleFa ?? '').trim(),
    seoTitleEn: (input.seoTitleEn ?? '').trim(),
    seoDescriptionFa: (input.seoDescriptionFa ?? '').trim(),
    seoDescriptionEn: (input.seoDescriptionEn ?? '').trim(),
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'website.blog.created',
    entityType: 'store_blog_post',
    entityId: id,
    afterJson: { slug: cleanedSlug, published: isPublished },
    ipAddress,
  });

  return getWebsiteStudioOverview(auth);
}

export async function updateStoreBlogPostRecord(
  auth: AuthContext,
  postId: string,
  input: {
    titleFa?: string;
    titleEn?: string;
    slug?: string;
    excerptFa?: string;
    excerptEn?: string;
    bodyFa?: string;
    bodyEn?: string;
    coverImageUrl?: string | null;
    categoryFa?: string;
    categoryEn?: string;
    authorName?: string;
    published?: boolean;
    seoTitleFa?: string;
    seoTitleEn?: string;
    seoDescriptionFa?: string;
    seoDescriptionEn?: string;
  },
  ipAddress?: string,
): Promise<WebsiteStudioOverview> {
  const [existing] = await db
    .select()
    .from(storeBlogPosts)
    .where(
      and(
        eq(storeBlogPosts.workspaceId, auth.workspaceId),
        eq(storeBlogPosts.id, postId),
      ),
    )
    .limit(1);
  if (!existing) {
    throw new Error('Article not found.');
  }

  let nextSlug = existing.slug;
  if (input.slug !== undefined) {
    const cleaned = normalizeSlug(input.slug);
    if (cleaned.length < 2) {
      throw new Error('Invalid article slug.');
    }
    if (cleaned !== existing.slug) {
      const collision = await db
        .select({ id: storeBlogPosts.id })
        .from(storeBlogPosts)
        .where(
          and(
            eq(storeBlogPosts.workspaceId, auth.workspaceId),
            eq(storeBlogPosts.slug, cleaned),
          ),
        )
        .limit(1);
      if (collision.length > 0) {
        throw new Error('An article with this slug already exists.');
      }
      nextSlug = cleaned;
    }
  }

  const nextPublished = input.published ?? existing.published;
  await db
    .update(storeBlogPosts)
    .set({
      slug: nextSlug,
      titleFa: input.titleFa?.trim() || existing.titleFa,
      titleEn: input.titleEn?.trim() || existing.titleEn,
      excerptFa: input.excerptFa !== undefined ? input.excerptFa.trim() : existing.excerptFa,
      excerptEn: input.excerptEn !== undefined ? input.excerptEn.trim() : existing.excerptEn,
      bodyFa: input.bodyFa !== undefined ? input.bodyFa.trim() : existing.bodyFa,
      bodyEn: input.bodyEn !== undefined ? input.bodyEn.trim() : existing.bodyEn,
      coverImageUrl:
        input.coverImageUrl === undefined
          ? existing.coverImageUrl
          : sanitizeSafeUrl(input.coverImageUrl) ?? null,
      categoryFa:
        input.categoryFa !== undefined ? input.categoryFa.trim() : existing.categoryFa,
      categoryEn:
        input.categoryEn !== undefined ? input.categoryEn.trim() : existing.categoryEn,
      authorName:
        input.authorName !== undefined ? input.authorName.trim() : existing.authorName,
      published: nextPublished,
      publishedAt:
        nextPublished && !existing.publishedAt ? new Date() : existing.publishedAt,
      seoTitleFa:
        input.seoTitleFa !== undefined ? input.seoTitleFa.trim() : existing.seoTitleFa,
      seoTitleEn:
        input.seoTitleEn !== undefined ? input.seoTitleEn.trim() : existing.seoTitleEn,
      seoDescriptionFa:
        input.seoDescriptionFa !== undefined
          ? input.seoDescriptionFa.trim()
          : existing.seoDescriptionFa,
      seoDescriptionEn:
        input.seoDescriptionEn !== undefined
          ? input.seoDescriptionEn.trim()
          : existing.seoDescriptionEn,
      updatedAt: new Date(),
    })
    .where(eq(storeBlogPosts.id, existing.id));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'website.blog.updated',
    entityType: 'store_blog_post',
    entityId: existing.id,
    afterJson: { slug: nextSlug, published: nextPublished },
    ipAddress,
  });

  return getWebsiteStudioOverview(auth);
}

export async function deleteStoreBlogPostRecord(
  auth: AuthContext,
  postId: string,
  ipAddress?: string,
): Promise<WebsiteStudioOverview> {
  const [existing] = await db
    .select()
    .from(storeBlogPosts)
    .where(
      and(
        eq(storeBlogPosts.workspaceId, auth.workspaceId),
        eq(storeBlogPosts.id, postId),
      ),
    )
    .limit(1);
  if (!existing) {
    throw new Error('Article not found.');
  }

  await db.delete(storeBlogPosts).where(eq(storeBlogPosts.id, existing.id));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'website.blog.deleted',
    entityType: 'store_blog_post',
    entityId: existing.id,
    afterJson: { slug: existing.slug },
    ipAddress,
  });

  return getWebsiteStudioOverview(auth);
}

export async function moderateStoreProductReviewRecord(
  auth: AuthContext,
  reviewId: string,
  input: {
    status?: 'pending' | 'approved' | 'rejected';
    replyText?: string | null;
  },
  ipAddress?: string,
): Promise<WebsiteStudioOverview> {
  const [existing] = await db
    .select()
    .from(storeProductReviews)
    .where(
      and(
        eq(storeProductReviews.workspaceId, auth.workspaceId),
        eq(storeProductReviews.id, reviewId),
      ),
    )
    .limit(1);
  if (!existing) {
    throw new Error('Product review not found.');
  }

  const nextReply =
    input.replyText === undefined
      ? existing.replyText
      : input.replyText?.trim() || null;

  await db
    .update(storeProductReviews)
    .set({
      status: input.status ?? existing.status,
      replyText: nextReply,
      repliedAt: nextReply ? new Date() : null,
    })
    .where(eq(storeProductReviews.id, existing.id));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'website.review.moderated',
    entityType: 'store_product_review',
    entityId: existing.id,
    afterJson: {
      status: input.status ?? existing.status,
      hasReply: Boolean(nextReply),
    },
    ipAddress,
  });

  return getWebsiteStudioOverview(auth);
}

export async function deleteStoreProductReviewRecord(
  auth: AuthContext,
  reviewId: string,
  ipAddress?: string,
): Promise<WebsiteStudioOverview> {
  const [existing] = await db
    .select()
    .from(storeProductReviews)
    .where(
      and(
        eq(storeProductReviews.workspaceId, auth.workspaceId),
        eq(storeProductReviews.id, reviewId),
      ),
    )
    .limit(1);
  if (!existing) {
    throw new Error('Product review not found.');
  }

  await db.delete(storeProductReviews).where(eq(storeProductReviews.id, existing.id));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'website.review.deleted',
    entityType: 'store_product_review',
    entityId: existing.id,
    ipAddress,
  });

  return getWebsiteStudioOverview(auth);
}

export async function updateCatalogStorefrontItem(
  auth: AuthContext,
  itemId: string,
  input: {
    categoryId?: string | null;
    isPublished?: boolean;
    isFeatured?: boolean;
    compareAtPriceUsd?: number | null;
    storeDescriptionFa?: string | null;
    storeDescriptionEn?: string | null;
    storeSlug?: string | null;
    seoTitleFa?: string | null;
    seoTitleEn?: string | null;
    seoDescriptionFa?: string | null;
    seoDescriptionEn?: string | null;
    imageUrl?: string | null;
  },
  ipAddress?: string,
): Promise<WebsiteStudioOverview> {
  const [item] = await db
    .select()
    .from(catalogItems)
    .where(
      and(eq(catalogItems.workspaceId, auth.workspaceId), eq(catalogItems.id, itemId)),
    )
    .limit(1);
  if (!item) {
    throw new Error('Catalog item not found.');
  }

  if (input.categoryId) {
    const [cat] = await db
      .select({ id: productCategories.id })
      .from(productCategories)
      .where(
        and(
          eq(productCategories.workspaceId, auth.workspaceId),
          eq(productCategories.id, input.categoryId),
        ),
      )
      .limit(1);
    if (!cat) {
      throw new Error('Product category not found.');
    }
  }

  const normalizedSlug =
    input.storeSlug === undefined
      ? item.storeSlug
      : input.storeSlug?.trim()
        ? input.storeSlug
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9-]+/g, '-')
            .replace(/-+/g, '-')
            .replace(/^-|-$/g, '')
            .slice(0, 80) || null
        : null;

  await db
    .update(catalogItems)
    .set({
      categoryId:
        input.categoryId !== undefined
          ? input.categoryId || null
          : item.categoryId,
      isPublished: input.isPublished ?? item.isPublished,
      isFeatured: input.isFeatured ?? item.isFeatured,
      compareAtPriceCents:
        input.compareAtPriceUsd === undefined
          ? item.compareAtPriceCents
          : input.compareAtPriceUsd && input.compareAtPriceUsd > 0
            ? toCents(input.compareAtPriceUsd)
            : null,
      storeDescriptionFa:
        input.storeDescriptionFa === undefined
          ? item.storeDescriptionFa
          : input.storeDescriptionFa?.trim() || null,
      storeDescriptionEn:
        input.storeDescriptionEn === undefined
          ? item.storeDescriptionEn
          : input.storeDescriptionEn?.trim() || null,
      storeSlug: normalizedSlug,
      seoTitleFa:
        input.seoTitleFa === undefined
          ? item.seoTitleFa
          : input.seoTitleFa?.trim() || null,
      seoTitleEn:
        input.seoTitleEn === undefined
          ? item.seoTitleEn
          : input.seoTitleEn?.trim() || null,
      seoDescriptionFa:
        input.seoDescriptionFa === undefined
          ? item.seoDescriptionFa
          : input.seoDescriptionFa?.trim() || null,
      seoDescriptionEn:
        input.seoDescriptionEn === undefined
          ? item.seoDescriptionEn
          : input.seoDescriptionEn?.trim() || null,
      imageUrl:
        input.imageUrl === undefined
          ? item.imageUrl
          : sanitizeSafeUrl(input.imageUrl) ?? null,
    })
    .where(eq(catalogItems.id, item.id));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'website.catalog_item.updated',
    entityType: 'catalog_item',
    entityId: item.id,
    afterJson: {
      isPublished: input.isPublished ?? item.isPublished,
      isFeatured: input.isFeatured ?? item.isFeatured,
    },
    ipAddress,
  });

  return getWebsiteStudioOverview(auth);
}

export async function issueCustomerPortalTokenRecord(
  auth: AuthContext,
  input: {
    partyId: string;
    label?: string;
    expiryDays?: number | null;
  },
  ipAddress?: string,
): Promise<{ overview: WebsiteStudioOverview; rawToken: string; portalPath: string }> {
  const [party] = await db
    .select()
    .from(parties)
    .where(
      and(eq(parties.workspaceId, auth.workspaceId), eq(parties.id, input.partyId)),
    )
    .limit(1);
  if (!party) {
    throw new Error('Customer party not found in this workspace.');
  }

  const rawToken = `byp_${crypto.randomBytes(24).toString('base64url')}`;
  const tokenHash = hashToken(rawToken);
  const tokenPrefix = rawToken.slice(0, 12);
  const expiresAt =
    input.expiryDays && input.expiryDays > 0
      ? new Date(Date.now() + input.expiryDays * 86400_000)
      : null;

  const id = uid('ptk');
  await db.insert(customerPortalTokens).values({
    id,
    workspaceId: auth.workspaceId,
    partyId: party.id,
    label: input.label?.trim() || `${party.nameFa} Portal`,
    tokenHash,
    tokenPrefix,
    expiresAt,
    createdByUserId: auth.userId,
    createdByName: auth.fullName,
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'website.portal_token.issued',
    entityType: 'customer_portal_token',
    entityId: id,
    afterJson: {
      partyId: party.id,
      tokenPrefix,
      expiresAt: expiresAt?.toISOString() ?? null,
    },
    ipAddress,
  });

  const overview = await getWebsiteStudioOverview(auth);
  return {
    overview,
    rawToken,
    portalPath: `/?portal=${encodeURIComponent(rawToken)}`,
  };
}

export async function revokeCustomerPortalTokenRecord(
  auth: AuthContext,
  tokenId: string,
  ipAddress?: string,
): Promise<WebsiteStudioOverview> {
  const [existing] = await db
    .select()
    .from(customerPortalTokens)
    .where(
      and(
        eq(customerPortalTokens.workspaceId, auth.workspaceId),
        eq(customerPortalTokens.id, tokenId),
      ),
    )
    .limit(1);
  if (!existing) {
    throw new Error('Customer portal link not found.');
  }

  await db
    .update(customerPortalTokens)
    .set({ revokedAt: new Date() })
    .where(eq(customerPortalTokens.id, existing.id));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'website.portal_token.revoked',
    entityType: 'customer_portal_token',
    entityId: existing.id,
    ipAddress,
  });

  return getWebsiteStudioOverview(auth);
}

// =============================================================================
// HOST-HEADER MULTI-TENANT RESOLUTION (Subdomains & Custom Domains)
// =============================================================================

export async function resolveStorefrontByHost(
  rawHost?: string | null,
): Promise<HostResolutionResult> {
  const host = normalizeHostname(rawHost);
  const { baseDomain, appSubdomain } = getPlatformDomainConfig();

  if (!host) {
    return { matched: false, mode: 'app', baseDomain: baseDomain ?? undefined };
  }

  // 1. Check exact Custom Domain match first
  const [customRow] = await db
    .select({
      slug: storeConfigs.slug,
      workspaceId: storeConfigs.workspaceId,
      enabled: storeConfigs.enabled,
    })
    .from(storeConfigs)
    .where(eq(storeConfigs.customDomain, host))
    .limit(1);

  if (customRow && customRow.enabled && (await isWebsiteModuleEnabled(customRow.workspaceId))) {
    return {
      matched: true,
      mode: 'custom_domain',
      storeSlug: customRow.slug,
      host,
      baseDomain: baseDomain ?? undefined,
    };
  }

  // 2. Check Tenant Subdomain (<slug>.<STOREFRONT_BASE_DOMAIN>)
  if (baseDomain && host.endsWith(`.${baseDomain}`)) {
    const sub = host.slice(0, -(baseDomain.length + 1));
    const reserved = new Set([appSubdomain, 'app', 'www', 'api', 'admin', 'mail', 'portal']);
    if (sub && !sub.includes('.') && !reserved.has(sub)) {
      const [subRow] = await db
        .select({
          slug: storeConfigs.slug,
          workspaceId: storeConfigs.workspaceId,
          enabled: storeConfigs.enabled,
        })
        .from(storeConfigs)
        .where(eq(storeConfigs.slug, sub))
        .limit(1);

      if (subRow && subRow.enabled && (await isWebsiteModuleEnabled(subRow.workspaceId))) {
        return {
          matched: true,
          mode: 'subdomain',
          storeSlug: subRow.slug,
          host,
          baseDomain,
        };
      }
    }
  }

  return {
    matched: false,
    mode: 'app',
    host,
    baseDomain: baseDomain ?? undefined,
  };
}

// =============================================================================
// PUBLIC STOREFRONT ENDPOINTS (No Auth Required, Strictly Scoped to Published)
// =============================================================================

export async function getPublicStorefrontBySlug(
  slug: string,
): Promise<PublicStorefrontPayload> {
  const cleanedSlug = normalizeSlug(slug);
  const [configRow] = await db
    .select()
    .from(storeConfigs)
    .where(eq(storeConfigs.slug, cleanedSlug))
    .limit(1);

  if (!configRow || !configRow.enabled) {
    throw new Error('Storefront not found or currently offline.');
  }

  const modEnabled = await isWebsiteModuleEnabled(configRow.workspaceId);
  if (!modEnabled) {
    throw new Error('Storefront not found or currently offline.');
  }

  const [ws] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, configRow.workspaceId))
    .limit(1);
  if (!ws) {
    throw new Error('Storefront workspace not found.');
  }

  const { configRow: freshConfig, homePageRow } = await ensureStoreBootstrapped(
    configRow.workspaceId,
  );

  const [pageRows, catRows, itemRows, gatewayRows, leadFormRows, blogRows, approvedReviewRows] =
    await Promise.all([
      db
        .select()
        .from(storePages)
        .where(
          and(
            eq(storePages.workspaceId, configRow.workspaceId),
            eq(storePages.published, true),
          ),
        )
        .orderBy(desc(storePages.isHome), asc(storePages.sortOrder), asc(storePages.createdAt)),
      db
        .select()
        .from(productCategories)
        .where(eq(productCategories.workspaceId, configRow.workspaceId))
        .orderBy(asc(productCategories.nameEn)),
      db
        .select()
        .from(catalogItems)
        .where(
          and(
            eq(catalogItems.workspaceId, configRow.workspaceId),
            eq(catalogItems.isPublished, true),
          ),
        )
        .orderBy(desc(catalogItems.isFeatured), asc(catalogItems.sku))
        .limit(200),
      db
        .select({
          id: storePaymentGateways.id,
          provider: storePaymentGateways.provider,
          labelFa: storePaymentGateways.labelFa,
          labelEn: storePaymentGateways.labelEn,
          sandbox: storePaymentGateways.sandbox,
        })
        .from(storePaymentGateways)
        .where(
          and(
            eq(storePaymentGateways.workspaceId, configRow.workspaceId),
            eq(storePaymentGateways.enabled, true),
          ),
        ),
      db
        .select({
          slug: marketingLeadForms.slug,
          titleFa: marketingLeadForms.titleFa,
          titleEn: marketingLeadForms.titleEn,
          description: marketingLeadForms.description,
        })
        .from(marketingLeadForms)
        .where(
          and(
            eq(marketingLeadForms.workspaceId, configRow.workspaceId),
            eq(marketingLeadForms.active, true),
          ),
        ),
      db
        .select()
        .from(storeBlogPosts)
        .where(
          and(
            eq(storeBlogPosts.workspaceId, configRow.workspaceId),
            eq(storeBlogPosts.published, true),
          ),
        )
        .orderBy(desc(storeBlogPosts.publishedAt), desc(storeBlogPosts.createdAt))
        .limit(50),
      db
        .select()
        .from(storeProductReviews)
        .where(
          and(
            eq(storeProductReviews.workspaceId, configRow.workspaceId),
            eq(storeProductReviews.status, 'approved'),
          ),
        )
        .orderBy(desc(storeProductReviews.createdAt))
        .limit(300),
    ]);

  const itemIds = itemRows.map((i) => i.id);
  const variantRows =
    itemIds.length > 0
      ? await db
          .select()
          .from(productVariants)
          .where(
            and(
              eq(productVariants.workspaceId, configRow.workspaceId),
              inArray(productVariants.catalogItemId, itemIds),
            ),
          )
      : [];

  const variantsByItem = new Map<string, typeof variantRows>();
  for (const v of variantRows) {
    const list = variantsByItem.get(v.catalogItemId) ?? [];
    list.push(v);
    variantsByItem.set(v.catalogItemId, list);
  }

  const ratingStatsByItem = new Map<string, { sum: number; count: number }>();
  for (const rev of approvedReviewRows) {
    const curr = ratingStatsByItem.get(rev.catalogItemId) ?? { sum: 0, count: 0 };
    curr.sum += rev.rating;
    curr.count += 1;
    ratingStatsByItem.set(rev.catalogItemId, curr);
  }

  const categoryCountMap = new Map<string, number>();
  const products: PublicStorefrontProduct[] = itemRows.map((item) => {
    if (item.categoryId) {
      categoryCountMap.set(
        item.categoryId,
        (categoryCountMap.get(item.categoryId) ?? 0) + 1,
      );
    }
    const itemVars = variantsByItem.get(item.id) ?? [];
    const rStats = ratingStatsByItem.get(item.id);
    return {
      id: item.id,
      sku: item.sku,
      categoryId: item.categoryId ?? undefined,
      name: { fa: item.nameFa, en: item.nameEn },
      itemType: item.itemType as CatalogItemType,
      unitPriceUsd: fromCents(item.unitPriceCents),
      compareAtPriceUsd: item.compareAtPriceCents
        ? fromCents(item.compareAtPriceCents)
        : undefined,
      storeDescription:
        item.storeDescriptionFa || item.storeDescriptionEn
          ? {
              fa: item.storeDescriptionFa ?? item.storeDescriptionEn ?? '',
              en: item.storeDescriptionEn ?? item.storeDescriptionFa ?? '',
            }
          : undefined,
      storeSlug: item.storeSlug ?? undefined,
      seoTitle:
        item.seoTitleFa || item.seoTitleEn
          ? {
              fa: item.seoTitleFa ?? item.seoTitleEn ?? '',
              en: item.seoTitleEn ?? item.seoTitleFa ?? '',
            }
          : undefined,
      seoDescription:
        item.seoDescriptionFa || item.seoDescriptionEn
          ? {
              fa: item.seoDescriptionFa ?? item.seoDescriptionEn ?? '',
              en: item.seoDescriptionEn ?? item.seoDescriptionFa ?? '',
            }
          : undefined,
      imageUrl: sanitizeSafeUrl(item.imageUrl),
      isFeatured: item.isFeatured,
      trackInventory: item.trackInventory,
      availableStock: item.trackInventory
        ? Math.max(0, item.stockOnHand - item.stockReserved)
        : 9999,
      hasVariants: itemVars.length > 0,
      averageRating:
        rStats && rStats.count > 0
          ? Number((rStats.sum / rStats.count).toFixed(1))
          : undefined,
      reviewCount: rStats?.count ?? 0,
      variants: itemVars.map((v) => ({
        id: v.id,
        sku: v.sku,
        name: { fa: v.nameFa, en: v.nameEn },
        attributes: v.attributes ?? {},
        priceUsd: fromCents(Math.max(0, item.unitPriceCents + v.priceDeltaCents)),
        availableStock: item.trackInventory
          ? Math.max(0, v.stockOnHand - v.stockReserved)
          : 9999,
      })),
    };
  });

  const mappedConfig = mapStoreConfig(freshConfig);
  const enabledShipping = mappedConfig.shippingMethods.filter((m) => m.enabled);

  const paymentMethods: PublicPaymentMethod[] = [];
  for (const gw of gatewayRows) {
    paymentMethods.push({
      id: gw.id,
      provider: gw.provider as PaymentGatewayProvider,
      labelFa: gw.labelFa,
      labelEn: gw.labelEn,
      sandbox: gw.sandbox,
    });
  }
  if (mappedConfig.enableCod || paymentMethods.length === 0) {
    paymentMethods.push({
      id: 'cod',
      provider: 'cod',
      labelFa: 'پرداخت در محل / حواله بانکی',
      labelEn: 'Pay on Delivery / Bank Transfer',
    });
  }

  return {
    store: mappedConfig,
    homePage: mapStorePage(homePageRow),
    pages: pageRows.map(mapStorePage),
    blogPosts: blogRows.map(mapBlogPost),
    reviews: approvedReviewRows.map((r) => ({
      ...mapProductReview(r),
      // Never expose customer emails publicly on storefront
      authorEmail: undefined,
    })),
    leadForms: leadFormRows.map((lf) => ({
      slug: lf.slug,
      title: { fa: lf.titleFa, en: lf.titleEn },
      description: lf.description ?? undefined,
    })),
    shippingMethods: enabledShipping,
    paymentMethods,
    workspace: {
      locale: ws.locale as Locale,
      calendar: ws.calendar as CalendarSystem,
      currency: ws.currency as CurrencyCode,
      countryPack: ws.countryPack as CountryPackId,
    },
    categories: catRows
      .map((c) => ({
        id: c.id,
        name: { fa: c.nameFa, en: c.nameEn },
        slug: c.slug,
        productCount: categoryCountMap.get(c.id) ?? 0,
      }))
      .filter((c) => c.productCount > 0),
    products,
  };
}

export async function submitPublicProductReview(
  slug: string,
  input: {
    catalogItemId: string;
    authorName: string;
    authorEmail?: string;
    rating: number;
    title?: string;
    comment: string;
  },
): Promise<{ ok: boolean; reviewId: string; verifiedPurchase: boolean }> {
  const cleanedSlug = normalizeSlug(slug);
  const [configRow] = await db
    .select()
    .from(storeConfigs)
    .where(eq(storeConfigs.slug, cleanedSlug))
    .limit(1);

  if (!configRow || !configRow.enabled) {
    throw new Error('Storefront not found or currently offline.');
  }
  if (!(await isWebsiteModuleEnabled(configRow.workspaceId))) {
    throw new Error('Storefront not found or currently offline.');
  }

  const [item] = await db
    .select({ id: catalogItems.id, nameFa: catalogItems.nameFa, nameEn: catalogItems.nameEn })
    .from(catalogItems)
    .where(
      and(
        eq(catalogItems.workspaceId, configRow.workspaceId),
        eq(catalogItems.id, input.catalogItemId),
        eq(catalogItems.isPublished, true),
      ),
    )
    .limit(1);
  if (!item) {
    throw new Error('Product not found in this storefront.');
  }

  let verifiedPurchase = false;
  const emailNorm = input.authorEmail?.trim().toLowerCase() || '';
  if (emailNorm) {
    const matchedParties = await db
      .select({ id: parties.id })
      .from(parties)
      .where(
        and(
          eq(parties.workspaceId, configRow.workspaceId),
          sql`lower(${parties.email}) = ${emailNorm}`,
        ),
      )
      .limit(5);
    if (matchedParties.length > 0) {
      const partyIds = matchedParties.map((p) => p.id);
      const [orderMatch] = await db
        .select({ id: salesOrders.id })
        .from(salesOrders)
        .where(
          and(
            eq(salesOrders.workspaceId, configRow.workspaceId),
            inArray(salesOrders.partyId, partyIds),
          ),
        )
        .limit(1);
      if (orderMatch) {
        verifiedPurchase = true;
      }
    }
  }

  const reviewId = uid('rev');
  const clampedRating = Math.min(5, Math.max(1, Math.round(input.rating)));
  await db.insert(storeProductReviews).values({
    id: reviewId,
    workspaceId: configRow.workspaceId,
    catalogItemId: item.id,
    authorName: input.authorName.trim(),
    authorEmail: emailNorm || null,
    rating: clampedRating,
    title: (input.title ?? '').trim(),
    comment: input.comment.trim(),
    verifiedPurchase,
    status: 'pending',
  });

  await notifyWorkspaceMembers({
    workspaceId: configRow.workspaceId,
    actorName: input.authorName.trim(),
    category: 'sales',
    titleFa: `دیدگاه جدید (${clampedRating} ستاره) برای ${item.nameFa}`,
    titleEn: `New ${clampedRating}-star review for ${item.nameEn}`,
    bodyFa: `${input.authorName.trim()}: ${input.comment.trim().slice(0, 120)}`,
    bodyEn: `${input.authorName.trim()}: ${input.comment.trim().slice(0, 120)}`,
    linkSection: 'website',
    linkEntityId: reviewId,
  });

  return { ok: true, reviewId, verifiedPurchase };
}

export async function submitPublicStoreInquiry(
  slug: string,
  input: {
    formSlug?: string;
    name: string;
    company?: string;
    email?: string;
    phone: string;
    notes?: string;
  },
): Promise<{ ok: boolean }> {
  // If linked to an explicit Marketing Lead Form, delegate so its submission counter & automations run
  if (input.formSlug?.trim()) {
    const fallbackEmail =
      input.email?.trim() || `lead-${Date.now().toString(36)}@store-inquiry.local`;
    await submitPublicLeadForm(input.formSlug.trim(), {
      name: input.name,
      company: input.company,
      email: fallbackEmail,
      phone: input.phone,
      notes: input.notes,
    });
    return { ok: true };
  }

  const cleanedSlug = normalizeSlug(slug);
  const [configRow] = await db
    .select()
    .from(storeConfigs)
    .where(eq(storeConfigs.slug, cleanedSlug))
    .limit(1);
  if (!configRow || !configRow.enabled) {
    throw new Error('Storefront not found or currently offline.');
  }

  const workspaceId = configRow.workspaceId;
  const partyId = uid('pty');
  const displayName = input.company?.trim() || input.name.trim();
  const normalizedEmail =
    input.email?.trim().toLowerCase() || `lead-${crypto.randomBytes(4).toString('hex')}@store.local`;

  await db.transaction(async (tx) => {
    const [{ totalParties }] = await tx
      .select({ totalParties: sql<number>`count(*)::int` })
      .from(parties)
      .where(eq(parties.workspaceId, workspaceId));

    await tx.insert(parties).values({
      id: partyId,
      workspaceId,
      code: `WEB-L${101 + Number(totalParties)}`,
      nameFa: displayName,
      nameEn: displayName,
      contactFa: input.name.trim(),
      contactEn: input.name.trim(),
      email: normalizedEmail,
      phone: input.phone.trim(),
      cityFa: 'آنلاین',
      cityEn: 'Online',
      roles: ['lead'],
      source: 'inbound',
      leadScore: 75,
      lifetimeValueCents: 0,
    });

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'party',
      entityId: partyId,
      actorType: 'customer',
      actorNameFa: input.name.trim(),
      actorNameEn: input.name.trim(),
      eventName: 'store.lead.submitted',
      summaryFa: `درخواست مشاوره جدید از فروشگاه آنلاین توسط ${input.name.trim()} ثبت شد.${input.notes ? ` (${input.notes.trim().slice(0, 120)})` : ''}`,
      summaryEn: `New inquiry submitted on online storefront by ${input.name.trim()}.${input.notes ? ` (${input.notes.trim().slice(0, 120)})` : ''}`,
    });
  });

  notifyWorkspaceMembers({
    workspaceId,
    category: 'crm',
    actorName: input.name.trim(),
    titleFa: `سرنخ جدید از فروشگاه آنلاین`,
    titleEn: `New Storefront Lead`,
    bodyFa: `${input.name.trim()} فرم درخواست فروشگاه را تکمیل کرد.`,
    bodyEn: `${input.name.trim()} submitted the embedded storefront inquiry form.`,
    linkSection: 'crm',
    linkEntityId: partyId,
  }).catch(() => {});

  return { ok: true };
}

export async function checkoutPublicStorefront(
  slug: string,
  input: {
    customerName: string;
    email?: string;
    phone: string;
    companyName?: string;
    city?: string;
    address?: string;
    note?: string;
    shippingMethodId?: string;
    paymentMethod?: 'cod' | PaymentGatewayProvider;
    items: Array<{ itemId: string; variantId?: string | null; quantity: number }>;
  },
  appBaseUrl: string,
): Promise<PublicStoreCheckoutResult> {
  const cleanedSlug = normalizeSlug(slug);
  const [configRow] = await db
    .select()
    .from(storeConfigs)
    .where(eq(storeConfigs.slug, cleanedSlug))
    .limit(1);

  if (!configRow || !configRow.enabled) {
    throw new Error('Storefront not found or currently offline.');
  }

  const modEnabled = await isWebsiteModuleEnabled(configRow.workspaceId);
  if (!modEnabled) {
    throw new Error('Storefront not found or currently offline.');
  }

  const workspaceId = configRow.workspaceId;

  const [ws] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);
  if (!ws) throw new Error('Workspace not found.');

  // Resolve shipping method authoritatively on server
  const configuredShipping =
    Array.isArray(configRow.shippingMethods) && configRow.shippingMethods.length > 0
      ? configRow.shippingMethods.filter((m) => m.enabled)
      : createDefaultShippingMethods().filter((m) => m.enabled);

  const selectedShipping =
    (input.shippingMethodId
      ? configuredShipping.find((m) => m.id === input.shippingMethodId)
      : undefined) ?? configuredShipping[0];

  // Validate requested online gateway if not COD
  const requestedPaymentMethod = input.paymentMethod ?? 'cod';
  let activeGateway: typeof storePaymentGateways.$inferSelect | null = null;
  if (requestedPaymentMethod !== 'cod') {
    const [gw] = await db
      .select()
      .from(storePaymentGateways)
      .where(
        and(
          eq(storePaymentGateways.workspaceId, workspaceId),
          eq(storePaymentGateways.provider, requestedPaymentMethod),
          eq(storePaymentGateways.enabled, true),
        ),
      )
      .limit(1);
    if (!gw) {
      throw new Error('Selected payment gateway is not enabled for this store.');
    }
    activeGateway = gw;
  }

  const txResult = await db.transaction(async (tx) => {
    const requestedIds = [...new Set(input.items.map((i) => i.itemId))];
    const dbItems = await tx
      .select()
      .from(catalogItems)
      .where(
        and(
          eq(catalogItems.workspaceId, workspaceId),
          eq(catalogItems.isPublished, true),
          inArray(catalogItems.id, requestedIds),
        ),
      );
    const itemMap = new Map(dbItems.map((i) => [i.id, i]));

    const variantIds = input.items
      .map((i) => i.variantId)
      .filter((id): id is string => Boolean(id));
    const dbVariants =
      variantIds.length > 0
        ? await tx
            .select()
            .from(productVariants)
            .where(
              and(
                eq(productVariants.workspaceId, workspaceId),
                inArray(productVariants.id, variantIds),
              ),
            )
        : [];
    const variantMap = new Map(dbVariants.map((v) => [v.id, v]));

    const orderLines: StoredOrderLine[] = [];
    let subtotalCents = 0;

    for (const line of input.items) {
      const item = itemMap.get(line.itemId);
      if (!item) {
        throw new Error('One or more items in your cart are no longer available.');
      }
      const qty = Math.max(1, Math.min(999, Math.round(line.quantity)));
      let unitPriceCents = item.unitPriceCents;

      if (line.variantId) {
        const variant = variantMap.get(line.variantId);
        if (!variant || variant.catalogItemId !== item.id) {
          throw new Error('Selected product variant is unavailable.');
        }
        unitPriceCents = Math.max(0, item.unitPriceCents + variant.priceDeltaCents);
        if (item.trackInventory) {
          const avail = Math.max(0, variant.stockOnHand - variant.stockReserved);
          if (qty > avail) {
            throw new Error(`Insufficient stock for ${item.nameEn} (${variant.nameEn}).`);
          }
          await tx
            .update(productVariants)
            .set({ stockReserved: variant.stockReserved + qty })
            .where(eq(productVariants.id, variant.id));
        }
      } else if (item.trackInventory) {
        const avail = Math.max(0, item.stockOnHand - item.stockReserved);
        if (qty > avail) {
          throw new Error(`Insufficient stock for ${item.nameEn}.`);
        }
      }

      if (item.trackInventory) {
        await tx
          .update(catalogItems)
          .set({ stockReserved: item.stockReserved + qty })
          .where(eq(catalogItems.id, item.id));
      }

      orderLines.push({
        itemId: item.id,
        quantity: qty,
        unitPriceCents,
      });
      subtotalCents += unitPriceCents * qty;
    }

    // Server-authoritative shipping fee calculation
    let shippingCents = 0;
    if (selectedShipping) {
      const qualifiesFree =
        selectedShipping.freeOverCents !== null &&
        selectedShipping.freeOverCents !== undefined &&
        selectedShipping.freeOverCents > 0 &&
        subtotalCents >= selectedShipping.freeOverCents;
      shippingCents = qualifiesFree ? 0 : Math.max(0, selectedShipping.feeCents);
    }

    const taxRateBps = resolveTaxRateBps(ws);
    const taxableBaseCents = subtotalCents + shippingCents;
    const {
      subtotalCents: netSubtotalCents,
      taxCents,
      totalCents,
    } = computeTaxBreakdownCents(
      taxableBaseCents,
      taxRateBps,
      Boolean(ws.taxInclusive),
    );
    subtotalCents = netSubtotalCents;

    // Match existing CRM party by email or phone, or create a new customer party
    const normalizedEmail =
      input.email?.trim().toLowerCase() ||
      `buyer-${input.phone.replace(/[^0-9]/g, '').slice(-8) || crypto.randomBytes(3).toString('hex')}@store.local`;

    const existingParties = await tx
      .select()
      .from(parties)
      .where(
        and(
          eq(parties.workspaceId, workspaceId),
          sql`(lower(${parties.email}) = ${normalizedEmail} OR ${parties.phone} = ${input.phone.trim()})`,
        ),
      )
      .limit(1);

    let partyId: string;
    if (existingParties.length > 0) {
      partyId = existingParties[0].id;
    } else {
      partyId = uid('pty');
      const codeNum = Math.floor(1000 + Math.random() * 9000);
      const displayName = input.companyName?.trim() || input.customerName.trim();
      await tx.insert(parties).values({
        id: partyId,
        workspaceId,
        code: `WEB-${codeNum}`,
        nameFa: displayName,
        nameEn: displayName,
        contactFa: input.customerName.trim(),
        contactEn: input.customerName.trim(),
        email: normalizedEmail,
        phone: input.phone.trim(),
        cityFa: input.city?.trim() || 'آنلاین',
        cityEn: input.city?.trim() || 'Online',
        roles: ['customer'],
        source: 'inbound',
        leadScore: 85,
        lifetimeValueCents: 0,
      });
    }

    const [defaultWh] = await tx
      .select({ id: warehouses.id })
      .from(warehouses)
      .where(
        and(eq(warehouses.workspaceId, workspaceId), eq(warehouses.isDefault, true)),
      )
      .limit(1);

    const orderId = uid('ord');
    const randNum = Math.floor(10000 + Math.random() * 89999);
    const orderNumber = `SO-WEB-${randNum}`;
    const invoiceId = uid('inv');
    const invoiceNumber = `INV-WEB-${randNum}`;

    await tx.insert(salesOrders).values({
      id: orderId,
      workspaceId,
      number: orderNumber,
      partyId,
      warehouseId: defaultWh?.id ?? null,
      status: activeGateway ? 'confirmed' : 'draft',
      lines: orderLines,
      subtotalCents: taxableBaseCents,
      taxRateBps,
      taxCents,
      totalCents,
    });

    // Issue linked Finance Invoice + balanced AR/Revenue/Tax journal entry
    const now = new Date();
    const dueDate = new Date(now.getTime() + 7 * 86400_000);
    await tx.insert(invoices).values({
      id: invoiceId,
      workspaceId,
      number: invoiceNumber,
      partyId,
      orderId,
      status: 'unpaid',
      subtotalCents: taxableBaseCents,
      taxRateBps,
      taxCents,
      totalCents,
      paidCents: 0,
      creditedCents: 0,
      countryPack: ws.countryPack,
      issuedAt: now,
      dueDate,
    });

    const arEntryId = uid('jrn');
    await tx.insert(journalEntries).values({
      id: arEntryId,
      workspaceId,
      reference: invoiceNumber,
      descriptionFa: `صدور فاکتور سفارش آنلاین ${orderNumber}`,
      descriptionEn: `Storefront invoice issued for ${orderNumber}`,
    });

    const arLines: Array<typeof journalLines.$inferInsert> = [
      {
        id: uid('jln'),
        workspaceId,
        entryId: arEntryId,
        accountCode: '1100',
        accountNameFa: 'حساب‌های دریافتنی تجاری',
        accountNameEn: 'Accounts Receivable',
        debitCents: totalCents,
        creditCents: 0,
      },
      {
        id: uid('jln'),
        workspaceId,
        entryId: arEntryId,
        accountCode: '4000',
        accountNameFa: 'درآمد فروش کالا و خدمات',
        accountNameEn: 'Sales & Shipping Revenue',
        debitCents: 0,
        creditCents: taxableBaseCents,
      },
    ];
    if (taxCents > 0) {
      arLines.push({
        id: uid('jln'),
        workspaceId,
        entryId: arEntryId,
        accountCode: '2150',
        accountNameFa: 'مالیات بر ارزش افزوده پرداختنی',
        accountNameEn: 'Sales Tax / VAT Payable',
        debitCents: 0,
        creditCents: taxCents,
      });
    }
    await tx.insert(journalLines).values(arLines);

    const shippingNoteFa = selectedShipping ? ` (${selectedShipping.nameFa})` : '';
    const shippingNoteEn = selectedShipping ? ` (${selectedShipping.nameEn})` : '';
    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'order',
      entityId: orderId,
      actorType: 'customer',
      actorNameFa: input.customerName.trim(),
      actorNameEn: input.customerName.trim(),
      eventName: 'store.order.placed',
      summaryFa: `سفارش آنلاین ${orderNumber} توسط ${input.customerName.trim()} ثبت شد${shippingNoteFa}.`,
      summaryEn: `Online storefront order ${orderNumber} placed by ${input.customerName.trim()}${shippingNoteEn}.`,
    });

    // Automatically mint a 30-day Customer Portal token
    const rawToken = `byp_${crypto.randomBytes(24).toString('base64url')}`;
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 30 * 86400_000);
    await tx.insert(customerPortalTokens).values({
      id: uid('ptk'),
      workspaceId,
      partyId,
      label: `Order ${orderNumber}`,
      tokenHash,
      tokenPrefix: rawToken.slice(0, 12),
      expiresAt,
      createdByUserId: null,
      createdByName: 'Online Storefront',
    });

    return {
      orderNumber,
      orderId,
      invoiceId,
      partyId,
      subtotalCents,
      shippingCents,
      taxCents,
      totalCents,
      portalToken: rawToken,
      portalUrl: `/?portal=${encodeURIComponent(rawToken)}`,
      customerName: input.customerName.trim(),
      normalizedEmail,
    };
  });

  // Notify workspace team asynchronously
  notifyWorkspaceMembers({
    workspaceId,
    category: 'sales',
    actorName: txResult.customerName,
    titleFa: `سفارش آنلاین جدید (${txResult.orderNumber})`,
    titleEn: `New Online Store Order (${txResult.orderNumber})`,
    bodyFa: `${txResult.customerName} سفارش جدیدی در فروشگاه آنلاین ثبت کرد.`,
    bodyEn: `${txResult.customerName} placed a new order via the online storefront.`,
    linkSection: 'sales',
    linkEntityId: txResult.orderId,
  }).catch(() => {});

  // If online gateway selected, initiate gateway payment session
  if (activeGateway) {
    const transactionId = uid('ptx');
    const cleanBase = appBaseUrl.replace(/\/$/, '');
    const callbackUrl = `${cleanBase}/api/public/payments/callback/${encodeURIComponent(
      activeGateway.provider,
    )}?txId=${encodeURIComponent(transactionId)}`;

    const init = await initiateGatewayPayment({
      provider: activeGateway.provider as PaymentGatewayProvider,
      sandbox: activeGateway.sandbox,
      merchantId: decryptGatewaySecret(activeGateway.merchantIdEnc),
      secretKey: decryptGatewaySecret(activeGateway.secretKeyEnc),
      transactionId,
      orderNumber: txResult.orderNumber,
      amountCents: txResult.totalCents,
      currency: ws.currency as CurrencyCode,
      customerEmail: txResult.normalizedEmail,
      customerPhone: input.phone.trim(),
      callbackUrl,
      appBaseUrl: cleanBase,
    });

    await db.insert(storePaymentTransactions).values({
      id: transactionId,
      workspaceId,
      orderId: txResult.orderId,
      invoiceId: txResult.invoiceId,
      partyId: txResult.partyId,
      provider: activeGateway.provider,
      amountCents: txResult.totalCents,
      currency: ws.currency,
      status: 'pending',
      authority: init.authority,
      sandbox: activeGateway.sandbox || init.isLocalSandbox,
      storeSlug: configRow.slug,
      portalRawToken: txResult.portalToken,
    });

    return {
      orderNumber: txResult.orderNumber,
      orderId: txResult.orderId,
      invoiceId: txResult.invoiceId,
      subtotalUsd: fromCents(txResult.subtotalCents),
      shippingUsd: fromCents(txResult.shippingCents),
      taxUsd: fromCents(txResult.taxCents),
      totalUsd: fromCents(txResult.totalCents),
      portalToken: txResult.portalToken,
      portalUrl: txResult.portalUrl,
      customerName: txResult.customerName,
      paymentRequired: true,
      paymentUrl: init.paymentUrl,
      transactionId,
      paymentProvider: activeGateway.provider as PaymentGatewayProvider,
    };
  }

  return {
    orderNumber: txResult.orderNumber,
    orderId: txResult.orderId,
    invoiceId: txResult.invoiceId,
    subtotalUsd: fromCents(txResult.subtotalCents),
    shippingUsd: fromCents(txResult.shippingCents),
    taxUsd: fromCents(txResult.taxCents),
    totalUsd: fromCents(txResult.totalCents),
    portalToken: txResult.portalToken,
    portalUrl: txResult.portalUrl,
    customerName: txResult.customerName,
    paymentRequired: false,
    paymentProvider: 'cod',
  };
}

// =============================================================================
// PAYMENT GATEWAY VERIFICATION & ATOMIC INVOICE + DOUBLE-ENTRY SETTLEMENT
// =============================================================================

async function settleVerifiedPaymentTransaction(
  txId: string,
  refId: string,
): Promise<{
  settled: boolean;
  portalToken?: string;
  storeSlug: string;
}> {
  const outcome = await db.transaction(async (tx) => {
    const [ptx] = await tx
      .select()
      .from(storePaymentTransactions)
      .where(eq(storePaymentTransactions.id, txId))
      .limit(1);
    if (!ptx) {
      throw new Error('Payment transaction not found.');
    }
    if (ptx.status === 'paid') {
      return {
        settled: true,
        alreadyPaid: true,
        workspaceId: ptx.workspaceId,
        orderId: ptx.orderId,
        portalToken: ptx.portalRawToken ?? undefined,
        storeSlug: ptx.storeSlug,
      };
    }

    const now = new Date();
    await tx
      .update(storePaymentTransactions)
      .set({
        status: 'paid',
        refId,
        verifiedAt: now,
      })
      .where(eq(storePaymentTransactions.id, ptx.id));

    // Settle linked Finance Invoice + balanced Cash/AR Double-Entry Ledger posting
    if (ptx.invoiceId) {
      const [inv] = await tx
        .select()
        .from(invoices)
        .where(
          and(
            eq(invoices.workspaceId, ptx.workspaceId),
            eq(invoices.id, ptx.invoiceId),
          ),
        )
        .limit(1);

      if (inv && inv.status !== 'paid' && inv.status !== 'credited') {
        const remainingCents = Math.max(0, inv.totalCents - (inv.paidCents ?? 0));
        const settleCents = Math.min(remainingCents, ptx.amountCents);
        if (settleCents > 0) {
          await tx.insert(invoicePayments).values({
            id: uid('pay'),
            workspaceId: ptx.workspaceId,
            invoiceId: inv.id,
            amountCents: settleCents,
            method: 'card',
            reference: `${ptx.provider.toUpperCase()}-${refId}`,
            note: ptx.sandbox ? 'Online Gateway (Sandbox)' : 'Online Payment Gateway',
            paidAt: now,
          });

          const nextPaid = (inv.paidCents ?? 0) + settleCents;
          const nextStatus = nextPaid >= inv.totalCents ? 'paid' : 'partial';

          await tx
            .update(invoices)
            .set({
              status: nextStatus,
              paidCents: nextPaid,
              paidAt: nextStatus === 'paid' ? now : null,
            })
            .where(eq(invoices.id, inv.id));

          // Balanced Double-Entry Journal: Dr 1010 Operating Cash / Cr 1100 Accounts Receivable
          const entryId = uid('jrn');
          await tx.insert(journalEntries).values({
            id: entryId,
            workspaceId: ptx.workspaceId,
            reference: `PG-${refId}`,
            descriptionFa: `تسویه آنلاین فاکتور ${inv.number} از درگاه ${ptx.provider}`,
            descriptionEn: `Online gateway settlement for ${inv.number} via ${ptx.provider}`,
          });

          await tx.insert(journalLines).values([
            {
              id: uid('jln'),
              workspaceId: ptx.workspaceId,
              entryId,
              accountCode: '1010',
              accountNameFa: 'نقد و بانک عملیاتی',
              accountNameEn: 'Operating Cash & Bank',
              debitCents: settleCents,
              creditCents: 0,
            },
            {
              id: uid('jln'),
              workspaceId: ptx.workspaceId,
              entryId,
              accountCode: '1100',
              accountNameFa: 'حساب‌های دریافتنی تجاری',
              accountNameEn: 'Accounts Receivable',
              debitCents: 0,
              creditCents: settleCents,
            },
          ]);
        }
      }
    }

    // Mark Sales Order paid
    await tx
      .update(salesOrders)
      .set({ status: 'paid' })
      .where(
        and(
          eq(salesOrders.workspaceId, ptx.workspaceId),
          eq(salesOrders.id, ptx.orderId),
        ),
      );

    // Update CRM Party LTV
    if (ptx.partyId) {
      const [party] = await tx
        .select()
        .from(parties)
        .where(
          and(
            eq(parties.workspaceId, ptx.workspaceId),
            eq(parties.id, ptx.partyId),
          ),
        )
        .limit(1);
      if (party) {
        const nextRoles = Array.from(
          new Set([...party.roles.filter((r) => r !== 'lead'), 'customer']),
        );
        await tx
          .update(parties)
          .set({
            roles: nextRoles,
            lifetimeValueCents: party.lifetimeValueCents + ptx.amountCents,
          })
          .where(eq(parties.id, party.id));
      }
    }

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId: ptx.workspaceId,
      entityType: 'order',
      entityId: ptx.orderId,
      actorType: 'customer',
      actorNameFa: 'درگاه پرداخت آنلاین',
      actorNameEn: 'Online Payment Gateway',
      eventName: 'store.payment.verified',
      summaryFa: `پرداخت آنلاین از درگاه ${ptx.provider} با کد پیگیری ${refId} تأیید و فاکتور تسویه شد.`,
      summaryEn: `Online payment via ${ptx.provider} (Ref ${refId}) verified and invoice settled.`,
    });

    return {
      settled: true,
      alreadyPaid: false,
      workspaceId: ptx.workspaceId,
      orderId: ptx.orderId,
      portalToken: ptx.portalRawToken ?? undefined,
      storeSlug: ptx.storeSlug,
    };
  });

  if (!outcome.alreadyPaid) {
    notifyWorkspaceMembers({
      workspaceId: outcome.workspaceId,
      category: 'finance',
      actorName: 'Payment Gateway',
      titleFa: `پرداخت آنلاین سفارش تأیید شد`,
      titleEn: `Online Store Payment Settled`,
      bodyFa: `پرداخت آنلاین با کد رهگیری ${refId} با موفقیت تأیید و در دفتر کل ثبت شد.`,
      bodyEn: `Online payment (Ref ${refId}) was verified and posted to the General Ledger.`,
      linkSection: 'finance',
      linkEntityId: outcome.orderId,
    }).catch(() => {});
  }

  return {
    settled: outcome.settled,
    portalToken: outcome.portalToken,
    storeSlug: outcome.storeSlug,
  };
}

export async function handlePublicPaymentCallback(
  provider: PaymentGatewayProvider,
  query: {
    txId?: string;
    Authority?: string;
    Status?: string;
    trackId?: string;
    success?: string;
    status?: string;
    session_id?: string;
  },
): Promise<{
  verified: boolean;
  redirectUrl: string;
}> {
  let ptx: typeof storePaymentTransactions.$inferSelect | undefined;
  if (query.txId) {
    const [row] = await db
      .select()
      .from(storePaymentTransactions)
      .where(
        and(
          eq(storePaymentTransactions.id, query.txId),
          eq(storePaymentTransactions.provider, provider),
        ),
      )
      .limit(1);
    ptx = row;
  } else if (query.Authority || query.trackId || query.session_id) {
    const authKey = String(query.Authority || query.trackId || query.session_id);
    const [row] = await db
      .select()
      .from(storePaymentTransactions)
      .where(eq(storePaymentTransactions.authority, authKey))
      .limit(1);
    ptx = row;
  }

  if (!ptx) {
    return { verified: false, redirectUrl: '/?paymentStatus=failed' };
  }

  const baseRedirect = ptx.portalRawToken
    ? `/?portal=${encodeURIComponent(ptx.portalRawToken)}`
    : `/?store=${encodeURIComponent(ptx.storeSlug)}`;

  // Check explicit cancellation flags from providers
  const isCancelled =
    (provider === 'zarinpal' && query.Status && query.Status !== 'OK') ||
    (provider === 'zibal' && query.success === '0') ||
    (provider === 'stripe' && query.status === 'cancelled');

  if (isCancelled) {
    if (ptx.status === 'pending') {
      await db
        .update(storePaymentTransactions)
        .set({ status: 'cancelled' })
        .where(eq(storePaymentTransactions.id, ptx.id));
    }
    return { verified: false, redirectUrl: `${baseRedirect}&paymentStatus=failed` };
  }

  const [gw] = await db
    .select()
    .from(storePaymentGateways)
    .where(
      and(
        eq(storePaymentGateways.workspaceId, ptx.workspaceId),
        eq(storePaymentGateways.provider, provider),
      ),
    )
    .limit(1);

  const verification = await verifyGatewayPayment({
    provider,
    sandbox: ptx.sandbox,
    merchantId: decryptGatewaySecret(gw?.merchantIdEnc),
    secretKey: decryptGatewaySecret(gw?.secretKeyEnc),
    authority: ptx.authority,
    amountCents: ptx.amountCents,
    currency: (ptx.currency || 'IRT') as CurrencyCode,
  });

  if (!verification.verified) {
    if (ptx.status === 'pending') {
      await db
        .update(storePaymentTransactions)
        .set({ status: 'failed' })
        .where(eq(storePaymentTransactions.id, ptx.id));
    }
    return { verified: false, redirectUrl: `${baseRedirect}&paymentStatus=failed` };
  }

  await settleVerifiedPaymentTransaction(ptx.id, verification.refId || ptx.authority);
  return { verified: true, redirectUrl: `${baseRedirect}&paymentStatus=paid` };
}

export async function getPublicSandboxTransaction(txId: string) {
  const [ptx] = await db
    .select()
    .from(storePaymentTransactions)
    .where(eq(storePaymentTransactions.id, txId))
    .limit(1);
  if (!ptx || !ptx.sandbox || !ptx.authority.startsWith('sim_')) {
    throw new Error('Sandbox payment session not found.');
  }

  const [order] = await db
    .select({ number: salesOrders.number })
    .from(salesOrders)
    .where(eq(salesOrders.id, ptx.orderId))
    .limit(1);
  const [store] = await db
    .select({
      brandNameFa: storeConfigs.brandNameFa,
      brandNameEn: storeConfigs.brandNameEn,
      accentColor: storeConfigs.accentColor,
    })
    .from(storeConfigs)
    .where(eq(storeConfigs.workspaceId, ptx.workspaceId))
    .limit(1);

  return {
    id: ptx.id,
    provider: ptx.provider as PaymentGatewayProvider,
    status: ptx.status,
    amountUsd: fromCents(ptx.amountCents),
    currency: ptx.currency as CurrencyCode,
    orderNumber: order?.number ?? ptx.orderId,
    storeSlug: ptx.storeSlug,
    brandName: store
      ? { fa: store.brandNameFa, en: store.brandNameEn }
      : { fa: 'فروشگاه', en: 'Store' },
    accentColor: store?.accentColor ?? '#0071e3',
    portalToken: ptx.portalRawToken ?? undefined,
  };
}

export async function completePublicSandboxTransaction(
  txId: string,
  action: 'approve' | 'cancel',
): Promise<{
  status: 'paid' | 'cancelled';
  refId?: string;
  portalToken?: string;
  storeSlug: string;
}> {
  const [ptx] = await db
    .select()
    .from(storePaymentTransactions)
    .where(eq(storePaymentTransactions.id, txId))
    .limit(1);
  if (!ptx || !ptx.sandbox || !ptx.authority.startsWith('sim_')) {
    throw new Error('Sandbox payment session not found.');
  }

  if (action === 'cancel') {
    if (ptx.status === 'pending') {
      await db
        .update(storePaymentTransactions)
        .set({ status: 'cancelled' })
        .where(eq(storePaymentTransactions.id, ptx.id));
    }
    return {
      status: 'cancelled',
      portalToken: ptx.portalRawToken ?? undefined,
      storeSlug: ptx.storeSlug,
    };
  }

  const refId = `SIM-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const res = await settleVerifiedPaymentTransaction(ptx.id, refId);
  return {
    status: 'paid',
    refId,
    portalToken: res.portalToken,
    storeSlug: res.storeSlug,
  };
}

// =============================================================================
// PUBLIC CUSTOMER PORTAL ENDPOINTS (Strictly Scoped to Token's Workspace + Party)
// =============================================================================

async function resolveValidPortalToken(rawToken: string) {
  const tokenHash = hashToken(rawToken.trim());
  const [tok] = await db
    .select()
    .from(customerPortalTokens)
    .where(
      and(
        eq(customerPortalTokens.tokenHash, tokenHash),
        isNull(customerPortalTokens.revokedAt),
      ),
    )
    .limit(1);

  if (!tok) {
    throw new Error('Customer portal link is invalid or has been revoked.');
  }
  if (tok.expiresAt && tok.expiresAt.getTime() < Date.now()) {
    throw new Error('This customer portal link has expired.');
  }

  return tok;
}

export async function getPublicCustomerPortalByToken(
  rawToken: string,
): Promise<PublicCustomerPortalPayload> {
  const tok = await resolveValidPortalToken(rawToken);

  await db
    .update(customerPortalTokens)
    .set({ lastAccessedAt: new Date() })
    .where(eq(customerPortalTokens.id, tok.id));

  const [
    wsRows,
    storeRows,
    partyRows,
    orderRows,
    invoiceRows,
    quoteRows,
    contractRows,
    fileRows,
    catalogRows,
  ] = await Promise.all([
    db.select().from(workspaces).where(eq(workspaces.id, tok.workspaceId)).limit(1),
    db
      .select()
      .from(storeConfigs)
      .where(eq(storeConfigs.workspaceId, tok.workspaceId))
      .limit(1),
    db
      .select()
      .from(parties)
      .where(and(eq(parties.workspaceId, tok.workspaceId), eq(parties.id, tok.partyId)))
      .limit(1),
    db
      .select()
      .from(salesOrders)
      .where(
        and(
          eq(salesOrders.workspaceId, tok.workspaceId),
          eq(salesOrders.partyId, tok.partyId),
        ),
      )
      .orderBy(desc(salesOrders.createdAt))
      .limit(50),
    db
      .select()
      .from(invoices)
      .where(
        and(eq(invoices.workspaceId, tok.workspaceId), eq(invoices.partyId, tok.partyId)),
      )
      .orderBy(desc(invoices.issuedAt))
      .limit(50),
    db
      .select()
      .from(financeQuotes)
      .where(
        and(
          eq(financeQuotes.workspaceId, tok.workspaceId),
          eq(financeQuotes.partyId, tok.partyId),
        ),
      )
      .orderBy(desc(financeQuotes.createdAt))
      .limit(50),
    db
      .select()
      .from(contracts)
      .where(
        and(
          eq(contracts.workspaceId, tok.workspaceId),
          eq(contracts.partyId, tok.partyId),
        ),
      )
      .orderBy(desc(contracts.createdAt))
      .limit(30),
    db
      .select()
      .from(workspaceFiles)
      .where(
        and(
          eq(workspaceFiles.workspaceId, tok.workspaceId),
          eq(workspaceFiles.linkedEntityType, 'party'),
          eq(workspaceFiles.linkedEntityId, tok.partyId),
        ),
      )
      .orderBy(desc(workspaceFiles.createdAt))
      .limit(30),
    db
      .select({
        id: catalogItems.id,
        nameFa: catalogItems.nameFa,
        nameEn: catalogItems.nameEn,
      })
      .from(catalogItems)
      .where(eq(catalogItems.workspaceId, tok.workspaceId)),
  ]);

  const ws = wsRows[0];
  const party = partyRows[0];
  if (!ws || !party) {
    throw new Error('Customer portal record could not be loaded.');
  }

  const contractIds = contractRows.map((c) => c.id);
  const milestoneRows =
    contractIds.length > 0
      ? await db
          .select()
          .from(contractMilestones)
          .where(
            and(
              eq(contractMilestones.workspaceId, tok.workspaceId),
              inArray(contractMilestones.contractId, contractIds),
            ),
          )
          .orderBy(asc(contractMilestones.dueDate))
      : [];

  const catalogNameMap = new Map(
    catalogRows.map((c) => [c.id, { fa: c.nameFa, en: c.nameEn }]),
  );
  const milestonesByContract = new Map<string, typeof milestoneRows>();
  for (const m of milestoneRows) {
    const list = milestonesByContract.get(m.contractId) ?? [];
    list.push(m);
    milestonesByContract.set(m.contractId, list);
  }

  const invoicePayTokenEntries = await Promise.all(
    invoiceRows.map(async (inv) => {
      const remainingCents = Math.max(
        0,
        inv.totalCents - (inv.creditedCents ?? 0) - inv.paidCents,
      );
      if (inv.status === 'paid' || remainingCents <= 0) {
        return [inv.id, null] as const;
      }
      const payToken = await ensurePaymentLinkTokenForPortalInvoice(
        tok.workspaceId,
        inv.id,
      ).catch(() => null);
      return [inv.id, payToken] as const;
    }),
  );
  const invoicePayUrlMap = new Map(
    invoicePayTokenEntries
      .filter((entry): entry is readonly [string, string] => Boolean(entry[1]))
      .map(([id, token]) => [id, `/?payInvoice=${encodeURIComponent(token)}`]),
  );

  const store = storeRows[0];

  return {
    workspace: {
      name: { fa: ws.nameFa, en: ws.nameEn },
      locale: ws.locale as Locale,
      calendar: ws.calendar as CalendarSystem,
      currency: ws.currency as CurrencyCode,
      countryPack: ws.countryPack as CountryPackId,
    },
    storeSlug: store?.enabled ? store.slug : undefined,
    storeBrandName: store
      ? { fa: store.brandNameFa, en: store.brandNameEn }
      : { fa: ws.nameFa, en: ws.nameEn },
    accentColor: store?.accentColor ?? '#0071e3',
    enableOnlineQuoteAccept: store?.enableOnlineQuoteAccept ?? true,
    party: {
      id: party.id,
      code: party.code,
      name: { fa: party.nameFa, en: party.nameEn },
      contactName: { fa: party.contactFa, en: party.contactEn },
      email: party.email,
      phone: party.phone,
      city: { fa: party.cityFa, en: party.cityEn },
    },
    orders: orderRows.map((o) => ({
      id: o.id,
      number: o.number,
      status: o.status as OrderStatus,
      subtotalUsd: fromCents(o.subtotalCents),
      taxUsd: fromCents(o.taxCents),
      totalUsd: fromCents(o.totalCents),
      createdAt: o.createdAt.toISOString(),
      lines: (o.lines ?? []).map((l) => {
        const mapped = l.itemId ? catalogNameMap.get(l.itemId) : undefined;
        const fallbackLabel = l.description || l.itemId || 'Custom item';
        return {
          itemId: l.itemId ?? 'custom',
          itemName: mapped ?? { fa: fallbackLabel, en: fallbackLabel },
          quantity: l.quantity,
          unitPriceUsd: fromCents(l.unitPriceCents),
        };
      }),
    })),
    invoices: invoiceRows.map((inv) => ({
      id: inv.id,
      number: inv.number,
      status: inv.status as InvoiceStatus,
      currencyCode: (inv.currencyCode as CurrencyCode) || (ws.currency as CurrencyCode),
      subtotalUsd: fromCents(inv.subtotalCents),
      taxUsd: fromCents(inv.taxCents),
      totalUsd: fromCents(inv.totalCents),
      paidUsd: fromCents(inv.paidCents),
      paymentUrl: invoicePayUrlMap.get(inv.id),
      issuedAt: inv.issuedAt.toISOString(),
      dueDate: (inv.dueDate ?? inv.issuedAt).toISOString(),
      lines: [],
    })),
    quotes: quoteRows.map((q) => ({
      id: q.id,
      number: q.number,
      status: q.status as QuoteStatus,
      subtotalUsd: fromCents(q.subtotalCents),
      taxUsd: fromCents(q.taxCents),
      totalUsd: fromCents(q.totalCents),
      validUntil: q.validUntil.toISOString(),
      notes: q.notes ?? undefined,
      createdAt: q.createdAt.toISOString(),
      lines: (q.lines ?? []).map((l) => ({
        description: l.description,
        quantity: l.quantity,
        unitPriceUsd: fromCents(l.unitPriceCents),
      })),
    })),
    contracts: contractRows.map((c) => ({
      id: c.id,
      number: c.number,
      title: c.title,
      status: c.status as ContractStatus,
      billingCycle: c.billingCycle as ContractBillingCycle,
      totalUsd: fromCents(c.totalCents),
      startDate: c.startDate.toISOString(),
      endDate: c.endDate?.toISOString(),
      milestones: (milestonesByContract.get(c.id) ?? []).map((m) => ({
        id: m.id,
        title: m.title,
        amountUsd: fromCents(m.amountCents),
        dueDate: m.dueDate.toISOString(),
        status: m.status as ContractMilestoneStatus,
      })),
    })),
    files: fileRows.map((f) => ({
      id: f.id,
      name: f.name,
      mimeType: f.mimeType,
      sizeBytes: Number(f.sizeBytes),
      createdAt: f.createdAt.toISOString(),
    })),
  };
}

export async function acceptPublicPortalQuote(
  rawToken: string,
  quoteId: string,
): Promise<PublicCustomerPortalPayload> {
  const tok = await resolveValidPortalToken(rawToken);

  const [store] = await db
    .select()
    .from(storeConfigs)
    .where(eq(storeConfigs.workspaceId, tok.workspaceId))
    .limit(1);
  if (store && !store.enableOnlineQuoteAccept) {
    throw new Error('Online quote acceptance is disabled for this workspace.');
  }

  const [quote] = await db
    .select()
    .from(financeQuotes)
    .where(
      and(
        eq(financeQuotes.workspaceId, tok.workspaceId),
        eq(financeQuotes.partyId, tok.partyId),
        eq(financeQuotes.id, quoteId),
      ),
    )
    .limit(1);

  if (!quote) {
    throw new Error('Quote not found.');
  }
  if (quote.status !== 'draft' && quote.status !== 'sent') {
    throw new Error('Only pending quotes can be accepted.');
  }

  await db
    .update(financeQuotes)
    .set({ status: 'accepted' })
    .where(eq(financeQuotes.id, quote.id));

  await db.insert(activities).values({
    id: uid('act'),
    workspaceId: tok.workspaceId,
    entityType: 'quote',
    entityId: quote.id,
    actorType: 'customer',
    actorNameFa: 'پرتال مشتری',
    actorNameEn: 'Customer Portal',
    eventName: 'portal.quote.accepted',
    summaryFa: `پیش‌فاکتور ${quote.number} توسط مشتری در پرتال اختصاصی تأیید شد.`,
    summaryEn: `Quote ${quote.number} was accepted online via the Customer Portal.`,
  });

  notifyWorkspaceMembers({
    workspaceId: tok.workspaceId,
    category: 'finance',
    actorName: 'Customer Portal',
    titleFa: `تأیید آنلاین پیش‌فاکتور (${quote.number})`,
    titleEn: `Quote Accepted Online (${quote.number})`,
    bodyFa: `مشتری پیش‌فاکتور ${quote.number} را در پرتال اختصاصی تأیید کرد.`,
    bodyEn: `Customer accepted quote ${quote.number} directly from their Customer Portal.`,
    linkSection: 'finance',
    linkEntityId: quote.id,
  }).catch(() => {});

  return getPublicCustomerPortalByToken(rawToken);
}
