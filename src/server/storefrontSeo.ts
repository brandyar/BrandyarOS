import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  catalogItems,
  storeBlogPosts,
  storeConfigs,
  storePages,
  storeProductReviews,
  workspaces,
} from '../db/schema.ts';
import { sanitizeSafeUrl } from '../lib/storefrontThemes.ts';
import { resolveStorefrontByHost } from './websiteService.ts';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function serializeJsonLd(data: unknown): string {
  // Prevent premature </script> breakout in HTML contexts
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

function extractRequestOrigin(opts: {
  protocol?: string;
  host?: string;
  forwardedProto?: string;
}): string {
  const envUrl = process.env.APP_URL?.trim();
  const host = opts.host?.trim();
  if (host) {
    const proto =
      opts.forwardedProto?.split(',')[0]?.trim() ||
      opts.protocol ||
      (host.includes('localhost') || host.startsWith('127.') ? 'http' : 'https');
    return `${proto}://${host}`;
  }
  if (envUrl) {
    return envUrl.replace(/\/$/, '');
  }
  return 'https://localhost:3000';
}

function normalizeSlug(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
}

async function resolveTargetStoreConfig(opts: {
  explicitSlug?: string | null;
  rawHost?: string | null;
}): Promise<{
  config: typeof storeConfigs.$inferSelect;
  viaHost: boolean;
} | null> {
  const cleanedExplicit = normalizeSlug(opts.explicitSlug);
  if (cleanedExplicit) {
    const [row] = await db
      .select()
      .from(storeConfigs)
      .where(eq(storeConfigs.slug, cleanedExplicit))
      .limit(1);
    if (row && row.enabled) {
      return { config: row, viaHost: false };
    }
    return null;
  }

  const hostRes = await resolveStorefrontByHost(opts.rawHost);
  if (hostRes.matched && hostRes.storeSlug) {
    const [row] = await db
      .select()
      .from(storeConfigs)
      .where(eq(storeConfigs.slug, hostRes.storeSlug))
      .limit(1);
    if (row && row.enabled) {
      return { config: row, viaHost: true };
    }
  }
  return null;
}

export interface StorefrontSeoPayload {
  lang: string;
  dir: 'rtl' | 'ltr';
  title: string;
  description: string;
  siteName: string;
  canonicalUrl: string;
  ogType: 'website' | 'article' | 'product';
  ogImage?: string;
  robotsContent: string;
  jsonLdBlocks: unknown[];
}

export async function buildStorefrontSeoPayload(opts: {
  explicitSlug?: string | null;
  pageSlug?: string | null;
  postSlug?: string | null;
  productSlug?: string | null;
  rawHost?: string | null;
  protocol?: string;
  forwardedProto?: string;
}): Promise<StorefrontSeoPayload | null> {
  const resolved = await resolveTargetStoreConfig({
    explicitSlug: opts.explicitSlug,
    rawHost: opts.rawHost,
  });
  if (!resolved) return null;

  const { config, viaHost } = resolved;
  const [ws] = await db
    .select({ locale: workspaces.locale, currency: workspaces.currency })
    .from(workspaces)
    .where(eq(workspaces.id, config.workspaceId))
    .limit(1);

  const locale = ws?.locale === 'en' ? 'en' : 'fa';
  const dir: 'rtl' | 'ltr' = locale === 'fa' ? 'rtl' : 'ltr';
  const brandName = locale === 'fa' ? config.brandNameFa : config.brandNameEn;
  const tagline = locale === 'fa' ? config.taglineFa : config.taglineEn;
  const baseOrigin = extractRequestOrigin({
    host: opts.rawHost ?? undefined,
    protocol: opts.protocol,
    forwardedProto: opts.forwardedProto,
  });

  const makeStoreUrl = (params?: { page?: string; post?: string; product?: string }) => {
    const search = new URLSearchParams();
    if (!viaHost) {
      search.set('store', config.slug);
    }
    if (params?.page && params.page !== 'home') {
      search.set('page', params.page);
    }
    if (params?.post) {
      search.set('post', params.post);
    }
    if (params?.product) {
      search.set('product', params.product);
    }
    const qs = search.toString();
    return qs ? `${baseOrigin}/?${qs}` : `${baseOrigin}/`;
  };

  let title =
    (locale === 'fa' ? config.seoTitleFa : config.seoTitleEn).trim() ||
    (tagline ? `${brandName} — ${tagline}` : brandName);
  let description =
    (locale === 'fa' ? config.seoDescriptionFa : config.seoDescriptionEn).trim() ||
    tagline ||
    brandName;
  let canonicalUrl = makeStoreUrl();
  let ogType: 'website' | 'article' | 'product' = 'website';
  let ogImage =
    sanitizeSafeUrl(config.seoOgImageUrl) || sanitizeSafeUrl(config.logoUrl);

  const jsonLdBlocks: unknown[] = [
    {
      '@context': 'https://schema.org',
      '@type': 'Store',
      name: brandName,
      url: makeStoreUrl(),
      description,
      ...(ogImage ? { image: ogImage } : {}),
      ...(config.contactPhone ? { telephone: config.contactPhone } : {}),
      ...(config.contactEmail ? { email: config.contactEmail } : {}),
    },
  ];

  const priceCurrency =
    ws?.currency === 'EUR' ? 'EUR' : ws?.currency === 'IRT' ? 'IRR' : 'USD';

  // 0. Check Product Detail Page (?product=<slug|sku|id>)
  const rawProductParam = (opts.productSlug ?? '').trim();
  const cleanProductSlug = normalizeSlug(rawProductParam);
  if (rawProductParam) {
    const publishedItems = await db
      .select()
      .from(catalogItems)
      .where(
        and(
          eq(catalogItems.workspaceId, config.workspaceId),
          eq(catalogItems.isPublished, true),
        ),
      );
    const matchedProd = publishedItems.find((p) => {
      const pSlug = normalizeSlug(p.storeSlug);
      const pSku = normalizeSlug(p.sku);
      return (
        (pSlug && pSlug === cleanProductSlug) ||
        p.id === rawProductParam ||
        (pSku && pSku === cleanProductSlug) ||
        p.sku.toLowerCase() === rawProductParam.toLowerCase()
      );
    });

    if (matchedProd) {
      const prodName = locale === 'fa' ? matchedProd.nameFa : matchedProd.nameEn;
      const prodDesc =
        (locale === 'fa'
          ? matchedProd.storeDescriptionFa
          : matchedProd.storeDescriptionEn
        )?.trim() || '';
      const prodSeoTitle = (
        locale === 'fa' ? matchedProd.seoTitleFa : matchedProd.seoTitleEn
      )?.trim();
      const prodSeoDesc = (
        locale === 'fa' ? matchedProd.seoDescriptionFa : matchedProd.seoDescriptionEn
      )?.trim();

      const canonicalProductKey =
        normalizeSlug(matchedProd.storeSlug) ||
        normalizeSlug(matchedProd.sku) ||
        matchedProd.id;

      title = prodSeoTitle || `${prodName} | ${brandName}`;
      description = prodSeoDesc || prodDesc || description;
      canonicalUrl = makeStoreUrl({ product: canonicalProductKey });
      ogType = 'product';
      const prodImg = sanitizeSafeUrl(matchedProd.imageUrl);
      if (prodImg) ogImage = prodImg;

      const approvedReviews = await db
        .select()
        .from(storeProductReviews)
        .where(
          and(
            eq(storeProductReviews.workspaceId, config.workspaceId),
            eq(storeProductReviews.catalogItemId, matchedProd.id),
            eq(storeProductReviews.status, 'approved'),
          ),
        )
        .orderBy(desc(storeProductReviews.createdAt))
        .limit(10);

      const inStock =
        !matchedProd.trackInventory ||
        matchedProd.stockOnHand - matchedProd.stockReserved > 0;
      const avgRating =
        approvedReviews.length > 0
          ? Number(
              (
                approvedReviews.reduce((acc, r) => acc + r.rating, 0) /
                approvedReviews.length
              ).toFixed(2),
            )
          : null;

      jsonLdBlocks.push({
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: prodName,
        sku: matchedProd.sku,
        description,
        url: canonicalUrl,
        ...(prodImg ? { image: prodImg } : {}),
        brand: {
          '@type': 'Brand',
          name: brandName,
        },
        offers: {
          '@type': 'Offer',
          url: canonicalUrl,
          price: Number((matchedProd.unitPriceCents / 100).toFixed(2)),
          priceCurrency,
          availability: inStock
            ? 'https://schema.org/InStock'
            : 'https://schema.org/OutOfStock',
        },
        ...(avgRating !== null
          ? {
              aggregateRating: {
                '@type': 'AggregateRating',
                ratingValue: avgRating,
                reviewCount: approvedReviews.length,
              },
            }
          : {}),
        ...(approvedReviews.length > 0
          ? {
              review: approvedReviews.slice(0, 5).map((r) => ({
                '@type': 'Review',
                author: { '@type': 'Person', name: r.authorName },
                datePublished: r.createdAt.toISOString(),
                reviewBody: r.comment,
                reviewRating: {
                  '@type': 'Rating',
                  ratingValue: r.rating,
                  bestRating: 5,
                  worstRating: 1,
                },
              })),
            }
          : {}),
      });

      return {
        lang: locale,
        dir,
        title: title.slice(0, 120),
        description: description.slice(0, 260),
        siteName: brandName,
        canonicalUrl,
        ogType,
        ogImage,
        robotsContent: config.robotsDisallow ? 'noindex, nofollow' : 'index, follow',
        jsonLdBlocks,
      };
    }
  }

  // 1. Check Blog Post (?post=<slug>)
  const cleanPostSlug = normalizeSlug(opts.postSlug);
  if (cleanPostSlug) {
    const [post] = await db
      .select()
      .from(storeBlogPosts)
      .where(
        and(
          eq(storeBlogPosts.workspaceId, config.workspaceId),
          eq(storeBlogPosts.slug, cleanPostSlug),
          eq(storeBlogPosts.published, true),
        ),
      )
      .limit(1);

    if (post) {
      const postTitle = locale === 'fa' ? post.titleFa : post.titleEn;
      const postExcerpt = locale === 'fa' ? post.excerptFa : post.excerptEn;
      const postSeoTitle = (locale === 'fa' ? post.seoTitleFa : post.seoTitleEn).trim();
      const postSeoDesc = (
        locale === 'fa' ? post.seoDescriptionFa : post.seoDescriptionEn
      ).trim();

      title = postSeoTitle || `${postTitle} | ${brandName}`;
      description = postSeoDesc || postExcerpt || description;
      canonicalUrl = makeStoreUrl({ post: post.slug });
      ogType = 'article';
      const cover = sanitizeSafeUrl(post.coverImageUrl);
      if (cover) ogImage = cover;

      jsonLdBlocks.push({
        '@context': 'https://schema.org',
        '@type': 'BlogPosting',
        headline: postTitle,
        description,
        url: canonicalUrl,
        ...(cover ? { image: cover } : {}),
        datePublished: (post.publishedAt || post.createdAt).toISOString(),
        dateModified: post.updatedAt.toISOString(),
        author: {
          '@type': 'Person',
          name: post.authorName || brandName,
        },
        publisher: {
          '@type': 'Organization',
          name: brandName,
        },
      });
    }
  } else {
    // 2. Check Custom Page (?page=<slug>)
    const cleanPageSlug = normalizeSlug(opts.pageSlug);
    if (cleanPageSlug && cleanPageSlug !== 'home') {
      const [page] = await db
        .select()
        .from(storePages)
        .where(
          and(
            eq(storePages.workspaceId, config.workspaceId),
            eq(storePages.slug, cleanPageSlug),
            eq(storePages.published, true),
          ),
        )
        .limit(1);

      if (page) {
        const pageTitle = locale === 'fa' ? page.titleFa : page.titleEn;
        const pageSeoTitle = (locale === 'fa' ? page.seoTitleFa : page.seoTitleEn).trim();
        const pageSeoDesc = (
          locale === 'fa' ? page.seoDescriptionFa : page.seoDescriptionEn
        ).trim();

        title = pageSeoTitle || `${pageTitle} | ${brandName}`;
        if (pageSeoDesc) description = pageSeoDesc;
        canonicalUrl = makeStoreUrl({ page: page.slug });
      }
    }

    // 3. Add top published products ItemList + AggregateRating JSON-LD
    const topProducts = await db
      .select({
        id: catalogItems.id,
        sku: catalogItems.sku,
        nameFa: catalogItems.nameFa,
        nameEn: catalogItems.nameEn,
        unitPriceCents: catalogItems.unitPriceCents,
        imageUrl: catalogItems.imageUrl,
        trackInventory: catalogItems.trackInventory,
        stockOnHand: catalogItems.stockOnHand,
        stockReserved: catalogItems.stockReserved,
      })
      .from(catalogItems)
      .where(
        and(
          eq(catalogItems.workspaceId, config.workspaceId),
          eq(catalogItems.isPublished, true),
        ),
      )
      .orderBy(desc(catalogItems.isFeatured), asc(catalogItems.sku))
      .limit(12);

    if (topProducts.length > 0) {
      const itemIds = topProducts.map((p) => p.id);
      const reviewAggs = await db
        .select({
          catalogItemId: storeProductReviews.catalogItemId,
          avgRating: sql<number>`round(avg(${storeProductReviews.rating})::numeric, 2)::float`,
          cnt: sql<number>`count(*)::int`,
        })
        .from(storeProductReviews)
        .where(
          and(
            eq(storeProductReviews.workspaceId, config.workspaceId),
            eq(storeProductReviews.status, 'approved'),
            inArray(storeProductReviews.catalogItemId, itemIds),
          ),
        )
        .groupBy(storeProductReviews.catalogItemId);

      const ratingMap = new Map(reviewAggs.map((r) => [r.catalogItemId, r]));

      jsonLdBlocks.push({
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        itemListElement: topProducts.map((prod, index) => {
          const agg = ratingMap.get(prod.id);
          const inStock =
            !prod.trackInventory || prod.stockOnHand - prod.stockReserved > 0;
          const prodImg = sanitizeSafeUrl(prod.imageUrl);
          return {
            '@type': 'ListItem',
            position: index + 1,
            item: {
              '@type': 'Product',
              name: locale === 'fa' ? prod.nameFa : prod.nameEn,
              sku: prod.sku,
              ...(prodImg ? { image: prodImg } : {}),
              offers: {
                '@type': 'Offer',
                price: Number((prod.unitPriceCents / 100).toFixed(2)),
                priceCurrency,
                availability: inStock
                  ? 'https://schema.org/InStock'
                  : 'https://schema.org/OutOfStock',
              },
              ...(agg && agg.cnt > 0
                ? {
                    aggregateRating: {
                      '@type': 'AggregateRating',
                      ratingValue: agg.avgRating,
                      reviewCount: agg.cnt,
                    },
                  }
                : {}),
            },
          };
        }),
      });
    }
  }

  return {
    lang: locale,
    dir,
    title: title.slice(0, 120),
    description: description.slice(0, 260),
    siteName: brandName,
    canonicalUrl,
    ogType,
    ogImage,
    robotsContent: config.robotsDisallow ? 'noindex, nofollow' : 'index, follow',
    jsonLdBlocks,
  };
}

export function injectSeoIntoHtml(html: string, seo: StorefrontSeoPayload): string {
  // Strip default generic tags before injecting storefront-specific tags
  let out = html
    .replace(/<html\s+lang="[^"]*"\s+dir="[^"]*">/i, `<html lang="${escapeHtml(seo.lang)}" dir="${seo.dir}">`)
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<meta\s+name="description"[^>]*>/gi, '')
    .replace(/<meta\s+property="og:[^"]+"[^>]*>/gi, '')
    .replace(/<meta\s+name="twitter:[^"]+"[^>]*>/gi, '')
    .replace(/<meta\s+name="robots"[^>]*>/gi, '')
    .replace(/<link\s+rel="canonical"[^>]*>/gi, '');

  const headTags = [
    `<title>${escapeHtml(seo.title)}</title>`,
    `<meta name="description" content="${escapeHtml(seo.description)}" />`,
    `<meta name="robots" content="${escapeHtml(seo.robotsContent)}" />`,
    `<link rel="canonical" href="${escapeHtml(seo.canonicalUrl)}" />`,
    `<meta property="og:type" content="${seo.ogType}" />`,
    `<meta property="og:site_name" content="${escapeHtml(seo.siteName)}" />`,
    `<meta property="og:title" content="${escapeHtml(seo.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(seo.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(seo.canonicalUrl)}" />`,
    ...(seo.ogImage
      ? [
          `<meta property="og:image" content="${escapeHtml(seo.ogImage)}" />`,
          `<meta name="twitter:image" content="${escapeHtml(seo.ogImage)}" />`,
        ]
      : []),
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(seo.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(seo.description)}" />`,
    ...seo.jsonLdBlocks.map(
      (block) =>
        `<script type="application/ld+json">${serializeJsonLd(block)}</script>`,
    ),
  ].join('\n    ');

  return out.replace('</head>', `    ${headTags}\n  </head>`);
}

export async function generateStorefrontSitemapXml(opts: {
  explicitSlug?: string | null;
  rawHost?: string | null;
  protocol?: string;
  forwardedProto?: string;
}): Promise<string> {
  const baseOrigin = extractRequestOrigin({
    host: opts.rawHost ?? undefined,
    protocol: opts.protocol,
    forwardedProto: opts.forwardedProto,
  });

  const resolved = await resolveTargetStoreConfig({
    explicitSlug: opts.explicitSlug,
    rawHost: opts.rawHost,
  });

  if (!resolved || resolved.config.robotsDisallow) {
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      `  <url><loc>${escapeXml(`${baseOrigin}/`)}</loc></url>`,
      '</urlset>',
    ].join('\n');
  }

  const { config, viaHost } = resolved;
  const [pages, posts, products] = await Promise.all([
    db
      .select({
        slug: storePages.slug,
        isHome: storePages.isHome,
        updatedAt: storePages.updatedAt,
      })
      .from(storePages)
      .where(
        and(
          eq(storePages.workspaceId, config.workspaceId),
          eq(storePages.published, true),
        ),
      )
      .orderBy(desc(storePages.isHome), asc(storePages.sortOrder)),
    db
      .select({
        slug: storeBlogPosts.slug,
        updatedAt: storeBlogPosts.updatedAt,
      })
      .from(storeBlogPosts)
      .where(
        and(
          eq(storeBlogPosts.workspaceId, config.workspaceId),
          eq(storeBlogPosts.published, true),
        ),
      )
      .orderBy(desc(storeBlogPosts.publishedAt), desc(storeBlogPosts.createdAt)),
    db
      .select({
        id: catalogItems.id,
        sku: catalogItems.sku,
        storeSlug: catalogItems.storeSlug,
        createdAt: catalogItems.createdAt,
      })
      .from(catalogItems)
      .where(
        and(
          eq(catalogItems.workspaceId, config.workspaceId),
          eq(catalogItems.isPublished, true),
        ),
      )
      .orderBy(desc(catalogItems.isFeatured), asc(catalogItems.sku))
      .limit(500),
  ]);

  const makeUrl = (params?: { page?: string; post?: string; product?: string }) => {
    const search = new URLSearchParams();
    if (!viaHost) search.set('store', config.slug);
    if (params?.page) search.set('page', params.page);
    if (params?.post) search.set('post', params.post);
    if (params?.product) search.set('product', params.product);
    const qs = search.toString();
    return qs ? `${baseOrigin}/?${qs}` : `${baseOrigin}/`;
  };

  const entries: Array<{ loc: string; lastmod: string; priority: string }> = [
    {
      loc: makeUrl(),
      lastmod: config.updatedAt.toISOString(),
      priority: '1.0',
    },
  ];

  for (const pg of pages) {
    if (pg.isHome) continue;
    entries.push({
      loc: makeUrl({ page: pg.slug }),
      lastmod: pg.updatedAt.toISOString(),
      priority: '0.8',
    });
  }

  for (const prod of products) {
    const prodKey = normalizeSlug(prod.storeSlug) || normalizeSlug(prod.sku) || prod.id;
    entries.push({
      loc: makeUrl({ product: prodKey }),
      lastmod: prod.createdAt.toISOString(),
      priority: '0.85',
    });
  }

  for (const post of posts) {
    entries.push({
      loc: makeUrl({ post: post.slug }),
      lastmod: post.updatedAt.toISOString(),
      priority: '0.7',
    });
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries.map(
      (e) =>
        `  <url>\n    <loc>${escapeXml(e.loc)}</loc>\n    <lastmod>${escapeXml(e.lastmod)}</lastmod>\n    <priority>${e.priority}</priority>\n  </url>`,
    ),
    '</urlset>',
  ].join('\n');
}

export async function generateStorefrontRobotsTxt(opts: {
  explicitSlug?: string | null;
  rawHost?: string | null;
  protocol?: string;
  forwardedProto?: string;
}): Promise<string> {
  const baseOrigin = extractRequestOrigin({
    host: opts.rawHost ?? undefined,
    protocol: opts.protocol,
    forwardedProto: opts.forwardedProto,
  });
  const resolved = await resolveTargetStoreConfig({
    explicitSlug: opts.explicitSlug,
    rawHost: opts.rawHost,
  });

  const sitemapUrl =
    resolved && !resolved.viaHost
      ? `${baseOrigin}/sitemap.xml?store=${encodeURIComponent(resolved.config.slug)}`
      : `${baseOrigin}/sitemap.xml`;

  if (resolved?.config.robotsDisallow) {
    return ['User-agent: *', 'Disallow: /'].join('\n');
  }

  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    `Sitemap: ${sitemapUrl}`,
  ].join('\n');
}
