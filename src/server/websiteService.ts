import crypto from 'node:crypto';
import { and, asc, count, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  activities,
  catalogItems,
  contractMilestones,
  contracts,
  customerPortalTokens,
  financeQuotes,
  invoices,
  parties,
  productCategories,
  productVariants,
  salesOrders,
  storeConfigs,
  storePages,
  warehouses,
  workspaceFiles,
  workspaceModules,
  workspaces,
  type StoredOrderLine,
  type StoredSectionBlock,
} from '../db/schema.ts';
import {
  createDefaultHomeSections,
  sanitizeSafeUrl,
  SECTION_BLOCK_REGISTRY,
  STORE_THEMES,
} from '../lib/storefrontThemes.ts';
import type {
  CatalogItemType,
  ContractBillingCycle,
  ContractMilestoneStatus,
  ContractStatus,
  CountryPackId,
  CurrencyCode,
  CustomerPortalTokenSummary,
  InvoiceStatus,
  Locale,
  OrderStatus,
  PublicCustomerPortalPayload,
  PublicStoreCheckoutResult,
  PublicStorefrontPayload,
  PublicStorefrontProduct,
  QuoteStatus,
  StoreButtonStyle,
  StoreConfig,
  StorePage,
  StoreSectionBlock,
  StoreSectionType,
  StoreThemeId,
  WebsiteStudioOverview,
  CalendarSystem,
} from '../types/os.ts';
import type { AuthContext } from './auth.ts';
import { notifyWorkspaceMembers } from './notificationsService.ts';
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

function taxRateBpsForPack(pack: string): number {
  return pack === 'pack-ir-essentials' ? 1000 : 850;
}

function normalizeSlug(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
}

function isValidHexColor(color: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(color);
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
  return {
    id: row.id,
    slug: row.slug,
    customDomain: row.customDomain ?? undefined,
    enabled: row.enabled,
    themeId: (['minimal_apple', 'modern_retail', 'b2b_catalog'].includes(row.themeId)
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
    sections,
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
        enableCod: true,
        enableOnlineQuoteAccept: true,
      })
      .returning();
    configRow = inserted;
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
        sections: createDefaultHomeSections(configRow.brandNameFa, configRow.brandNameEn),
      })
      .returning();
    homePageRow = insertedPage;
  }

  return { configRow, homePageRow };
}

export async function getWebsiteStudioOverview(
  auth: AuthContext,
): Promise<WebsiteStudioOverview> {
  const { configRow } = await ensureStoreBootstrapped(auth.workspaceId);

  const [pageRows, tokenRows, partyRows, catStatsRows, webOrderCountRows] =
    await Promise.all([
      db
        .select()
        .from(storePages)
        .where(eq(storePages.workspaceId, auth.workspaceId))
        .orderBy(desc(storePages.isHome), asc(storePages.createdAt)),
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
    ]);

  const partyMap = new Map(partyRows.map((p) => [p.id, p]));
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

  return {
    storeConfig: mapStoreConfig(configRow),
    pages: pageRows.map(mapStorePage),
    portalTokens,
    stats: {
      publishedProducts: Number(catStatsRows[0]?.publishedCount ?? 0),
      featuredProducts: Number(catStatsRows[0]?.featuredCount ?? 0),
      activePortalLinks,
      storefrontOrders: Number(webOrderCountRows[0]?.cnt ?? 0),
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
      customDomain:
        input.customDomain === undefined
          ? configRow.customDomain
          : input.customDomain?.trim().toLowerCase() || null,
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
    afterJson: { slug: nextSlug, themeId: input.themeId ?? configRow.themeId, enabled: input.enabled ?? configRow.enabled },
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

export async function saveStorePageSections(
  auth: AuthContext,
  pageId: string,
  input: {
    titleFa?: string;
    titleEn?: string;
    published?: boolean;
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

  const sanitized = sanitizeSectionBlocks(input.sections);

  await db
    .update(storePages)
    .set({
      titleFa: input.titleFa?.trim() || existing.titleFa,
      titleEn: input.titleEn?.trim() || existing.titleEn,
      published: input.published ?? existing.published,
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
    afterJson: { slug: existing.slug, sectionCount: sanitized.length },
    ipAddress,
  });

  return getWebsiteStudioOverview(auth);
}

export async function updateCatalogStorefrontItem(
  auth: AuthContext,
  itemId: string,
  input: {
    isPublished?: boolean;
    isFeatured?: boolean;
    compareAtPriceUsd?: number | null;
    storeDescriptionFa?: string | null;
    storeDescriptionEn?: string | null;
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

  await db
    .update(catalogItems)
    .set({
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
    afterJson: { partyId: party.id, tokenPrefix, expiresAt: expiresAt?.toISOString() ?? null },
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

  const { homePageRow } = await ensureStoreBootstrapped(configRow.workspaceId);

  const [catRows, itemRows] = await Promise.all([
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

  const categoryCountMap = new Map<string, number>();
  const products: PublicStorefrontProduct[] = itemRows.map((item) => {
    if (item.categoryId) {
      categoryCountMap.set(
        item.categoryId,
        (categoryCountMap.get(item.categoryId) ?? 0) + 1,
      );
    }
    const itemVars = variantsByItem.get(item.id) ?? [];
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
      imageUrl: sanitizeSafeUrl(item.imageUrl),
      isFeatured: item.isFeatured,
      trackInventory: item.trackInventory,
      availableStock: item.trackInventory
        ? Math.max(0, item.stockOnHand - item.stockReserved)
        : 9999,
      hasVariants: itemVars.length > 0,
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

  return {
    store: mapStoreConfig(configRow),
    homePage: mapStorePage(homePageRow),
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

export async function checkoutPublicStorefront(
  slug: string,
  input: {
    customerName: string;
    email: string;
    phone: string;
    city?: string;
    address?: string;
    note?: string;
    items: Array<{ itemId: string; variantId?: string; quantity: number }>;
  },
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

  const result = await db.transaction(async (tx) => {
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

    const taxRateBps = taxRateBpsForPack(ws.countryPack);
    const taxCents = Math.round((subtotalCents * taxRateBps) / 10000);
    const totalCents = subtotalCents + taxCents;

    // Match existing CRM party by email or create a new customer party
    const normalizedEmail = input.email.trim().toLowerCase();
    const existingParties = await tx
      .select()
      .from(parties)
      .where(
        and(
          eq(parties.workspaceId, workspaceId),
          sql`lower(${parties.email}) = ${normalizedEmail}`,
        ),
      )
      .limit(1);

    let partyId: string;
    if (existingParties.length > 0) {
      partyId = existingParties[0].id;
    } else {
      partyId = uid('pty');
      const codeNum = Math.floor(1000 + Math.random() * 9000);
      await tx.insert(parties).values({
        id: partyId,
        workspaceId,
        code: `WEB-${codeNum}`,
        nameFa: input.customerName.trim(),
        nameEn: input.customerName.trim(),
        contactFa: input.customerName.trim(),
        contactEn: input.customerName.trim(),
        email: normalizedEmail,
        phone: input.phone.trim(),
        cityFa: input.city?.trim() || 'نامشخص',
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
    const orderNumber = `SO-WEB-${Math.floor(10000 + Math.random() * 89999)}`;

    await tx.insert(salesOrders).values({
      id: orderId,
      workspaceId,
      number: orderNumber,
      partyId,
      warehouseId: defaultWh?.id ?? null,
      status: 'draft',
      lines: orderLines,
      subtotalCents,
      taxRateBps,
      taxCents,
      totalCents,
    });

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'order',
      entityId: orderId,
      actorType: 'customer',
      actorNameFa: input.customerName.trim(),
      actorNameEn: input.customerName.trim(),
      eventName: 'store.order.placed',
      summaryFa: `سفارش آنلاین ${orderNumber} توسط ${input.customerName.trim()} از فروشگاه ثبت شد.`,
      summaryEn: `Online storefront order ${orderNumber} placed by ${input.customerName.trim()}.`,
    });

    // Automatically mint a 30-day Customer Portal token so the buyer can immediately track their order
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
      totalUsd: fromCents(totalCents),
      portalToken: rawToken,
      portalUrl: `/?portal=${encodeURIComponent(rawToken)}`,
      customerName: input.customerName.trim(),
    };
  });

  // Notify workspace team asynchronously
  notifyWorkspaceMembers({
    workspaceId,
    category: 'sales',
    actorName: result.customerName,
    titleFa: `سفارش آنلاین جدید (${result.orderNumber})`,
    titleEn: `New Online Store Order (${result.orderNumber})`,
    bodyFa: `${result.customerName} سفارش جدیدی در فروشگاه آنلاین ثبت کرد.`,
    bodyEn: `${result.customerName} placed a new order via the online storefront.`,
    linkSection: 'sales',
    linkEntityId: result.orderId,
  }).catch(() => {});

  return result;
}

// =============================================================================
// PUBLIC CUSTOMER PORTAL ENDPOINTS (Strictly Scoped to Token's Workspace + Party)
// =============================================================================

async function resolveValidPortalToken(rawToken: string) {
  const tokenHash = hashToken(rawToken.trim());
  const [tok] = await db
    .select()
    .from(customerPortalTokens)
    .where(and(eq(customerPortalTokens.tokenHash, tokenHash), isNull(customerPortalTokens.revokedAt)))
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

  const [wsRows, storeRows, partyRows, orderRows, invoiceRows, quoteRows, contractRows, fileRows, catalogRows] =
    await Promise.all([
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
          and(
            eq(invoices.workspaceId, tok.workspaceId),
            eq(invoices.partyId, tok.partyId),
          ),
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
      lines: (o.lines ?? []).map((l) => ({
        itemId: l.itemId,
        itemName: catalogNameMap.get(l.itemId) ?? { fa: l.itemId, en: l.itemId },
        quantity: l.quantity,
        unitPriceUsd: fromCents(l.unitPriceCents),
      })),
    })),
    invoices: invoiceRows.map((inv) => ({
      id: inv.id,
      number: inv.number,
      status: inv.status as InvoiceStatus,
      subtotalUsd: fromCents(inv.subtotalCents),
      taxUsd: fromCents(inv.taxCents),
      totalUsd: fromCents(inv.totalCents),
      paidUsd: fromCents(inv.paidCents),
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
