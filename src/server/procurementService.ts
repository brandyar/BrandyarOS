import crypto from 'node:crypto';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  activities,
  catalogItems,
  journalEntries,
  journalLines,
  ledgerAccounts,
  parties,
  productCategories,
  productVariants,
  purchaseOrders,
  stockMovements,
  vendorBillPayments,
  vendorBills,
  warehouseStocks,
  warehouses,
  workspaceModules,
  workspaces,
} from '../db/schema.ts';
import { DEFAULT_LEDGER_ACCOUNTS, type WorkspaceState } from '../data/seed.ts';
import type {
  CascadeNotice,
  PaymentMethod,
  PurchaseOrderStatus,
  StockMovementType,
} from '../types/os.ts';
import { getCountryProfile } from '../lib/countries.ts';
import { sanitizeSafeUrl } from '../lib/storefrontThemes.ts';
import type { AuthContext } from './auth.ts';
import { recordAuditLog } from './platformService.ts';
import { getWorkspaceState } from './workspaceService.ts';

function uid(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function toCents(usd: number): number {
  return Math.max(0, Math.round(usd * 100));
}

function toSignedCents(usd: number): number {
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

type DbTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function assertModuleActive(
  tx: DbTx,
  workspaceId: string,
  moduleId: 'inventory' | 'finance',
): Promise<void> {
  const [mod] = await tx
    .select({ enabled: workspaceModules.enabled })
    .from(workspaceModules)
    .where(
      and(
        eq(workspaceModules.workspaceId, workspaceId),
        eq(workspaceModules.moduleId, moduleId),
      ),
    )
    .limit(1);
  if (mod && !mod.enabled) {
    throw new Error(`${moduleId} module is disabled in this workspace.`);
  }
}

async function ensureSystemAccountsTx(tx: DbTx, workspaceId: string): Promise<void> {
  const existing = await tx
    .select({ code: ledgerAccounts.code })
    .from(ledgerAccounts)
    .where(eq(ledgerAccounts.workspaceId, workspaceId));
  const codes = new Set(existing.map((e) => e.code));
  const missing = DEFAULT_LEDGER_ACCOUNTS.filter((acc) => !codes.has(acc.code));
  if (missing.length > 0) {
    await tx
      .insert(ledgerAccounts)
      .values(
        missing.map((acc) => ({
          id: uid('acc'),
          workspaceId,
          code: acc.code,
          nameFa: acc.name.fa,
          nameEn: acc.name.en,
          accountType: acc.type,
          isSystem: acc.isSystem,
          createdAt: new Date(),
        })),
      )
      .onConflictDoNothing();
  }
}

export async function ensureDefaultWarehouseTx(
  tx: DbTx,
  workspaceId: string,
): Promise<string> {
  const existing = await tx
    .select()
    .from(warehouses)
    .where(eq(warehouses.workspaceId, workspaceId));

  const preferred = existing.find((w) => w.isDefault) ?? existing[0];
  if (preferred) return preferred.id;

  const [wsRow] = await tx
    .select({ countryCode: workspaces.countryCode })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);
  const cp = getCountryProfile(wsRow?.countryCode);

  const newWhId = uid('wh');
  await tx.insert(warehouses).values({
    id: newWhId,
    workspaceId,
    code: 'WH-MAIN',
    nameFa: 'انبار مرکزی',
    nameEn: 'Main Warehouse',
    cityFa: cp.defaultCityFa,
    cityEn: cp.defaultCityEn,
    address: null,
    isDefault: true,
    status: 'active',
  });
  return newWhId;
}

async function upsertWarehouseStockDeltaTx(
  tx: DbTx,
  params: {
    workspaceId: string;
    warehouseId: string;
    catalogItemId: string;
    variantId?: string | null;
    deltaOnHand: number;
    requireSufficient?: boolean;
  },
): Promise<void> {
  const variantKey = params.variantId?.trim() || '';
  const [existing] = await tx
    .select()
    .from(warehouseStocks)
    .where(
      and(
        eq(warehouseStocks.workspaceId, params.workspaceId),
        eq(warehouseStocks.warehouseId, params.warehouseId),
        eq(warehouseStocks.catalogItemId, params.catalogItemId),
        eq(warehouseStocks.variantKey, variantKey),
      ),
    )
    .limit(1);

  const nextQty = (existing?.quantityOnHand ?? 0) + params.deltaOnHand;
  if (params.requireSufficient && nextQty < 0) {
    throw new Error('Insufficient stock in selected warehouse.');
  }
  const clampedQty = Math.max(0, nextQty);

  if (existing) {
    await tx
      .update(warehouseStocks)
      .set({
        quantityOnHand: clampedQty,
        updatedAt: new Date(),
      })
      .where(eq(warehouseStocks.id, existing.id));
  } else {
    await tx.insert(warehouseStocks).values({
      id: uid('whs'),
      workspaceId: params.workspaceId,
      warehouseId: params.warehouseId,
      catalogItemId: params.catalogItemId,
      variantId: variantKey || null,
      variantKey,
      quantityOnHand: clampedQty,
      quantityReserved: 0,
    });
  }
}

async function syncCatalogOnHandTx(
  tx: DbTx,
  workspaceId: string,
  catalogItemId: string,
  deltaFallback: number,
): Promise<number> {
  const whRows = await tx
    .select({ qty: warehouseStocks.quantityOnHand })
    .from(warehouseStocks)
    .where(
      and(
        eq(warehouseStocks.workspaceId, workspaceId),
        eq(warehouseStocks.catalogItemId, catalogItemId),
      ),
    );

  const [item] = await tx
    .select()
    .from(catalogItems)
    .where(
      and(
        eq(catalogItems.workspaceId, workspaceId),
        eq(catalogItems.id, catalogItemId),
      ),
    )
    .limit(1);
  if (!item) throw new Error('Catalog item not found.');

  const nextOnHand =
    whRows.length > 0
      ? whRows.reduce((s, r) => s + r.qty, 0)
      : Math.max(0, item.stockOnHand + deltaFallback);

  await tx
    .update(catalogItems)
    .set({ stockOnHand: nextOnHand })
    .where(eq(catalogItems.id, catalogItemId));

  return nextOnHand;
}

function slugifyCategory(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return base || `cat-${crypto.randomBytes(3).toString('hex')}`;
}

export async function createProductCategoryRecord(
  auth: AuthContext,
  input: { nameFa: string; nameEn: string; slug?: string },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;
  const baseSlug = slugifyCategory(input.slug?.trim() || input.nameEn.trim());

  const categoryId = uid('pcat');
  await db.transaction(async (tx) => {
    await assertModuleActive(tx, workspaceId, 'inventory');
    const existing = await tx
      .select({ slug: productCategories.slug })
      .from(productCategories)
      .where(eq(productCategories.workspaceId, workspaceId));
    const taken = new Set(existing.map((e) => e.slug));
    let uniqueSlug = baseSlug;
    let idx = 2;
    while (taken.has(uniqueSlug)) {
      uniqueSlug = `${baseSlug}-${idx++}`;
    }

    await tx.insert(productCategories).values({
      id: categoryId,
      workspaceId,
      nameFa: input.nameFa.trim(),
      nameEn: input.nameEn.trim() || input.nameFa.trim(),
      slug: uniqueSlug,
      parentId: null,
    });
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'inventory.category.created',
    entityType: 'product_category',
    entityId: categoryId,
    afterJson: { nameFa: input.nameFa.trim(), nameEn: input.nameEn.trim() },
    ipAddress,
  });

  return getWorkspaceState(workspaceId);
}

export async function deleteProductCategoryRecord(
  auth: AuthContext,
  categoryId: string,
  ipAddress: string | null,
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;
  const [cat] = await db
    .select()
    .from(productCategories)
    .where(
      and(
        eq(productCategories.workspaceId, workspaceId),
        eq(productCategories.id, categoryId),
      ),
    )
    .limit(1);
  if (!cat) throw new Error('Product category not found.');

  await db
    .delete(productCategories)
    .where(
      and(
        eq(productCategories.workspaceId, workspaceId),
        eq(productCategories.id, categoryId),
      ),
    );

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'inventory.category.deleted',
    entityType: 'product_category',
    entityId: categoryId,
    beforeJson: { nameEn: cat.nameEn },
    ipAddress,
  });

  return getWorkspaceState(workspaceId);
}

export async function updateProductCategoryRecord(
  auth: AuthContext,
  categoryId: string,
  input: { nameFa?: string; nameEn?: string; slug?: string },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;

  await db.transaction(async (tx) => {
    await assertModuleActive(tx, workspaceId, 'inventory');
    const [existing] = await tx
      .select()
      .from(productCategories)
      .where(
        and(
          eq(productCategories.workspaceId, workspaceId),
          eq(productCategories.id, categoryId),
        ),
      )
      .limit(1);
    if (!existing) throw new Error('Product category not found.');

    const nextNameFa = input.nameFa?.trim() || existing.nameFa;
    const nextNameEn = input.nameEn?.trim() || existing.nameEn;
    let nextSlug = existing.slug;
    if (input.slug !== undefined && input.slug.trim()) {
      const baseSlug = slugifyCategory(input.slug.trim());
      const others = await tx
        .select({ id: productCategories.id, slug: productCategories.slug })
        .from(productCategories)
        .where(eq(productCategories.workspaceId, workspaceId));
      const taken = new Set(others.filter((o) => o.id !== categoryId).map((o) => o.slug));
      nextSlug = baseSlug;
      let idx = 2;
      while (taken.has(nextSlug)) {
        nextSlug = `${baseSlug}-${idx++}`;
      }
    }

    await tx
      .update(productCategories)
      .set({
        nameFa: nextNameFa,
        nameEn: nextNameEn,
        slug: nextSlug,
      })
      .where(
        and(
          eq(productCategories.workspaceId, workspaceId),
          eq(productCategories.id, categoryId),
        ),
      );
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'inventory.category.updated',
    entityType: 'product_category',
    entityId: categoryId,
    afterJson: input as Record<string, unknown>,
    ipAddress,
  });

  return getWorkspaceState(workspaceId);
}

export async function deleteCatalogItemRecord(
  auth: AuthContext,
  itemId: string,
  ipAddress: string | null,
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;
  const [existing] = await db
    .select()
    .from(catalogItems)
    .where(
      and(eq(catalogItems.workspaceId, workspaceId), eq(catalogItems.id, itemId)),
    )
    .limit(1);
  if (!existing) throw new Error('Catalog item not found.');

  await db
    .delete(catalogItems)
    .where(
      and(eq(catalogItems.workspaceId, workspaceId), eq(catalogItems.id, itemId)),
    );

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'catalog.item.deleted',
    entityType: 'catalog_item',
    entityId: itemId,
    beforeJson: { sku: existing.sku, nameFa: existing.nameFa },
    ipAddress,
  });

  return getWorkspaceState(workspaceId);
}

export async function bulkCatalogActionRecord(
  auth: AuthContext,
  input: {
    itemIds: string[];
    action: 'assign_category' | 'restock' | 'adjust_price_percent' | 'set_published' | 'delete';
    categoryId?: string | null;
    amount?: number;
    percent?: number;
    isPublished?: boolean;
  },
  ipAddress: string | null,
): Promise<{ state: WorkspaceState; affectedCount: number }> {
  const workspaceId = auth.workspaceId;
  const uniqueIds = Array.from(new Set(input.itemIds.map((id) => id.trim()).filter(Boolean)));
  if (uniqueIds.length === 0) {
    throw new Error('No catalog items selected.');
  }

  let affectedCount = 0;

  await db.transaction(async (tx) => {
    await assertModuleActive(tx, workspaceId, 'inventory');

    const matchedItems = await tx
      .select()
      .from(catalogItems)
      .where(
        and(
          eq(catalogItems.workspaceId, workspaceId),
          inArray(catalogItems.id, uniqueIds),
        ),
      );
    if (matchedItems.length === 0) {
      throw new Error('No matching catalog items found.');
    }
    const matchedIds = matchedItems.map((m) => m.id);

    if (input.action === 'assign_category') {
      const targetCategoryId = input.categoryId?.trim() || null;
      if (targetCategoryId) {
        const [cat] = await tx
          .select({ id: productCategories.id })
          .from(productCategories)
          .where(
            and(
              eq(productCategories.workspaceId, workspaceId),
              eq(productCategories.id, targetCategoryId),
            ),
          )
          .limit(1);
        if (!cat) throw new Error('Product category not found.');
      }
      await tx
        .update(catalogItems)
        .set({ categoryId: targetCategoryId })
        .where(
          and(
            eq(catalogItems.workspaceId, workspaceId),
            inArray(catalogItems.id, matchedIds),
          ),
        );
      affectedCount = matchedIds.length;
    } else if (input.action === 'set_published') {
      const nextPub = Boolean(input.isPublished);
      await tx
        .update(catalogItems)
        .set({ isPublished: nextPub })
        .where(
          and(
            eq(catalogItems.workspaceId, workspaceId),
            inArray(catalogItems.id, matchedIds),
          ),
        );
      affectedCount = matchedIds.length;
    } else if (input.action === 'adjust_price_percent') {
      const pct = input.percent ?? 0;
      if (!Number.isFinite(pct) || pct < -90 || pct > 1000) {
        throw new Error('Invalid price adjustment percentage.');
      }
      const factor = 1 + pct / 100;
      for (const item of matchedItems) {
        const nextCents = Math.max(0, Math.round(item.unitPriceCents * factor));
        await tx
          .update(catalogItems)
          .set({ unitPriceCents: nextCents })
          .where(
            and(
              eq(catalogItems.workspaceId, workspaceId),
              eq(catalogItems.id, item.id),
            ),
          );
        affectedCount += 1;
      }
    } else if (input.action === 'restock') {
      const qty = Math.max(1, Math.min(100_000, Math.floor(input.amount ?? 5)));
      const defaultWhId = await ensureDefaultWarehouseTx(tx, workspaceId);
      for (const item of matchedItems) {
        if (!item.trackInventory || item.itemType !== 'PHYSICAL_PRODUCT') {
          continue;
        }
        await upsertWarehouseStockDeltaTx(tx, {
          workspaceId,
          warehouseId: defaultWhId,
          catalogItemId: item.id,
          variantId: null,
          deltaOnHand: qty,
        });
        await syncCatalogOnHandTx(tx, workspaceId, item.id, qty);
        affectedCount += 1;
      }
    } else if (input.action === 'delete') {
      await tx
        .delete(catalogItems)
        .where(
          and(
            eq(catalogItems.workspaceId, workspaceId),
            inArray(catalogItems.id, matchedIds),
          ),
        );
      affectedCount = matchedIds.length;
    }
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: `catalog.bulk.${input.action}`,
    entityType: 'catalog_item',
    entityId: `bulk:${affectedCount}`,
    afterJson: {
      action: input.action,
      affectedCount,
      categoryId: input.categoryId ?? null,
      amount: input.amount,
      percent: input.percent,
      isPublished: input.isPublished,
    },
    ipAddress,
  });

  const state = await getWorkspaceState(workspaceId);
  return { state, affectedCount };
}

export async function updateCatalogItemRecord(
  auth: AuthContext,
  itemId: string,
  patch: {
    barcode?: string | null;
    categoryId?: string | null;
    costPriceUsd?: number;
    unitPriceUsd?: number;
    reorderPoint?: number;
    isPublished?: boolean;
    imageUrl?: string | null;
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;

  await db.transaction(async (tx) => {
    await assertModuleActive(tx, workspaceId, 'inventory');
    const [existing] = await tx
      .select()
      .from(catalogItems)
      .where(
        and(eq(catalogItems.workspaceId, workspaceId), eq(catalogItems.id, itemId)),
      )
      .limit(1);
    if (!existing) throw new Error('Catalog item not found.');

    if (patch.categoryId) {
      const [cat] = await tx
        .select({ id: productCategories.id })
        .from(productCategories)
        .where(
          and(
            eq(productCategories.workspaceId, workspaceId),
            eq(productCategories.id, patch.categoryId),
          ),
        )
        .limit(1);
      if (!cat) throw new Error('Product category not found.');
    }

    await tx
      .update(catalogItems)
      .set({
        barcode:
          patch.barcode !== undefined
            ? patch.barcode?.trim() || null
            : existing.barcode,
        categoryId:
          patch.categoryId !== undefined
            ? patch.categoryId || null
            : existing.categoryId,
        costPriceCents:
          patch.costPriceUsd !== undefined
            ? toCents(patch.costPriceUsd)
            : existing.costPriceCents,
        unitPriceCents:
          patch.unitPriceUsd !== undefined
            ? toCents(patch.unitPriceUsd)
            : existing.unitPriceCents,
        reorderPoint:
          patch.reorderPoint !== undefined
            ? Math.max(0, Math.floor(patch.reorderPoint))
            : existing.reorderPoint,
        isPublished:
          patch.isPublished !== undefined
            ? patch.isPublished
            : existing.isPublished,
        imageUrl:
          patch.imageUrl !== undefined
            ? sanitizeSafeUrl(patch.imageUrl) ?? null
            : existing.imageUrl,
      })
      .where(
        and(eq(catalogItems.workspaceId, workspaceId), eq(catalogItems.id, itemId)),
      );
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'catalog.item.updated',
    entityType: 'catalog_item',
    entityId: itemId,
    afterJson: patch as Record<string, unknown>,
    ipAddress,
  });

  return getWorkspaceState(workspaceId);
}

export async function createProductVariantRecord(
  auth: AuthContext,
  catalogItemId: string,
  input: {
    sku: string;
    barcode?: string;
    nameFa: string;
    nameEn: string;
    attributes?: Record<string, string>;
    priceDeltaUsd?: number;
    costPriceUsd?: number;
    stockOnHand?: number;
    warehouseId?: string;
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;
  const cleanSku = input.sku.trim().toUpperCase();
  const variantId = uid('var');

  await db.transaction(async (tx) => {
    await assertModuleActive(tx, workspaceId, 'inventory');

    const [item] = await tx
      .select()
      .from(catalogItems)
      .where(
        and(
          eq(catalogItems.workspaceId, workspaceId),
          eq(catalogItems.id, catalogItemId),
        ),
      )
      .limit(1);
    if (!item) throw new Error('Catalog item not found.');

    const [dup] = await tx
      .select({ id: productVariants.id })
      .from(productVariants)
      .where(
        and(
          eq(productVariants.workspaceId, workspaceId),
          eq(productVariants.sku, cleanSku),
        ),
      )
      .limit(1);
    if (dup) throw new Error('A variant with this SKU already exists.');

    const initialQty = item.trackInventory
      ? Math.max(0, Math.floor(input.stockOnHand ?? 0))
      : 0;

    await tx.insert(productVariants).values({
      id: variantId,
      workspaceId,
      catalogItemId,
      sku: cleanSku,
      barcode: input.barcode?.trim() || null,
      nameFa: input.nameFa.trim(),
      nameEn: input.nameEn.trim() || input.nameFa.trim(),
      attributes: input.attributes ?? {},
      priceDeltaCents: toSignedCents(input.priceDeltaUsd ?? 0),
      costPriceCents: toCents(input.costPriceUsd ?? item.costPriceCents / 100),
      stockOnHand: initialQty,
      stockReserved: 0,
    });

    await tx
      .update(catalogItems)
      .set({ hasVariants: true })
      .where(eq(catalogItems.id, catalogItemId));

    if (item.trackInventory && initialQty > 0) {
      let targetWhId = input.warehouseId?.trim();
      if (targetWhId) {
        const [wh] = await tx
          .select({ id: warehouses.id })
          .from(warehouses)
          .where(
            and(
              eq(warehouses.workspaceId, workspaceId),
              eq(warehouses.id, targetWhId),
            ),
          )
          .limit(1);
        if (!wh) throw new Error('Warehouse not found.');
      } else {
        targetWhId = await ensureDefaultWarehouseTx(tx, workspaceId);
      }

      await upsertWarehouseStockDeltaTx(tx, {
        workspaceId,
        warehouseId: targetWhId,
        catalogItemId,
        variantId,
        deltaOnHand: initialQty,
      });

      const [{ totalMov }] = await tx
        .select({ totalMov: sql<number>`count(*)::int` })
        .from(stockMovements)
        .where(eq(stockMovements.workspaceId, workspaceId));

      await tx.insert(stockMovements).values({
        id: uid('smv'),
        workspaceId,
        number: `MOV-${new Date().getFullYear()}-${String(101 + Number(totalMov)).padStart(4, '0')}`,
        movementType: 'receipt',
        catalogItemId,
        variantId,
        toWarehouseId: targetWhId,
        quantity: initialQty,
        referenceType: 'variant_init',
        referenceId: variantId,
        note: `Initial variant stock (${cleanSku})`,
        createdByName: auth.fullName,
      });

      await syncCatalogOnHandTx(tx, workspaceId, catalogItemId, initialQty);
    }
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'catalog.variant.created',
    entityType: 'product_variant',
    entityId: variantId,
    afterJson: { catalogItemId, sku: cleanSku },
    ipAddress,
  });

  return getWorkspaceState(workspaceId);
}

export async function deleteProductVariantRecord(
  auth: AuthContext,
  itemId: string,
  variantId: string,
  ipAddress: string | null,
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;

  await db.transaction(async (tx) => {
    await assertModuleActive(tx, workspaceId, 'inventory');
    const [variant] = await tx
      .select()
      .from(productVariants)
      .where(
        and(
          eq(productVariants.workspaceId, workspaceId),
          eq(productVariants.catalogItemId, itemId),
          eq(productVariants.id, variantId),
        ),
      )
      .limit(1);
    if (!variant) throw new Error('Variant not found.');

    await tx
      .delete(warehouseStocks)
      .where(
        and(
          eq(warehouseStocks.workspaceId, workspaceId),
          eq(warehouseStocks.variantKey, variantId),
        ),
      );
    await tx
      .delete(productVariants)
      .where(eq(productVariants.id, variantId));

    const remaining = await tx
      .select({ id: productVariants.id })
      .from(productVariants)
      .where(
        and(
          eq(productVariants.workspaceId, workspaceId),
          eq(productVariants.catalogItemId, itemId),
        ),
      );

    await tx
      .update(catalogItems)
      .set({ hasVariants: remaining.length > 0 })
      .where(eq(catalogItems.id, itemId));

    await syncCatalogOnHandTx(tx, workspaceId, itemId, 0);
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'catalog.variant.deleted',
    entityType: 'product_variant',
    entityId: variantId,
    ipAddress,
  });

  return getWorkspaceState(workspaceId);
}

export interface SyncProductVariantMatrixEntry {
  id?: string;
  sku: string;
  barcode?: string;
  nameFa: string;
  nameEn: string;
  attributes: Record<string, string>;
  priceDeltaUsd: number;
  costPriceUsd: number;
  stockOnHand?: number;
}

export async function syncProductVariantMatrixRecord(
  auth: AuthContext,
  catalogItemId: string,
  input: {
    warehouseId?: string;
    deleteRemoved?: boolean;
    variants: SyncProductVariantMatrixEntry[];
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;

  await db.transaction(async (tx) => {
    await assertModuleActive(tx, workspaceId, 'inventory');

    const [item] = await tx
      .select()
      .from(catalogItems)
      .where(
        and(
          eq(catalogItems.workspaceId, workspaceId),
          eq(catalogItems.id, catalogItemId),
        ),
      )
      .limit(1);
    if (!item) throw new Error('Catalog item not found.');

    const existingVariants = await tx
      .select()
      .from(productVariants)
      .where(
        and(
          eq(productVariants.workspaceId, workspaceId),
          eq(productVariants.catalogItemId, catalogItemId),
        ),
      );
    const existingById = new Map(existingVariants.map((v) => [v.id, v]));

    // Validate unique SKUs inside the submitted matrix
    const seenSkus = new Set<string>();
    const normalizedEntries = input.variants.map((entry) => {
      const cleanSku = entry.sku.trim().toUpperCase();
      if (seenSkus.has(cleanSku)) {
        throw new Error(`Duplicate variant SKU in matrix: ${cleanSku}`);
      }
      seenSkus.add(cleanSku);

      const cleanAttrs: Record<string, string> = {};
      for (const [rawKey, rawVal] of Object.entries(entry.attributes ?? {})) {
        const k = rawKey.trim().slice(0, 60);
        const v = String(rawVal ?? '').trim().slice(0, 80);
        if (k && v && Object.keys(cleanAttrs).length < 5) {
          cleanAttrs[k] = v;
        }
      }

      return {
        ...entry,
        id: entry.id && existingById.has(entry.id) ? entry.id : undefined,
        sku: cleanSku,
        barcode: entry.barcode?.trim() || null,
        nameFa: entry.nameFa.trim(),
        nameEn: entry.nameEn.trim() || entry.nameFa.trim(),
        attributes: cleanAttrs,
      };
    });

    // Determine which existing variants will be deleted (if deleteRemoved is enabled)
    const keptExistingIds = new Set(
      normalizedEntries.map((e) => e.id).filter((id): id is string => Boolean(id)),
    );
    const removedIds = input.deleteRemoved
      ? existingVariants.filter((v) => !keptExistingIds.has(v.id)).map((v) => v.id)
      : [];

    // Check SKU collisions against all other variants in this workspace
    const allWsVariants = await tx
      .select({ id: productVariants.id, sku: productVariants.sku })
      .from(productVariants)
      .where(eq(productVariants.workspaceId, workspaceId));

    const removedIdSet = new Set(removedIds);
    for (const entry of normalizedEntries) {
      const clash = allWsVariants.find(
        (v) =>
          v.sku === entry.sku &&
          v.id !== entry.id &&
          !removedIdSet.has(v.id),
      );
      if (clash) {
        throw new Error(`A variant with SKU ${entry.sku} already exists.`);
      }
    }

    // Remove deleted matrix cells first so their SKUs are freed
    for (const delId of removedIds) {
      await tx
        .delete(warehouseStocks)
        .where(
          and(
            eq(warehouseStocks.workspaceId, workspaceId),
            eq(warehouseStocks.variantKey, delId),
          ),
        );
      await tx
        .delete(productVariants)
        .where(
          and(
            eq(productVariants.workspaceId, workspaceId),
            eq(productVariants.id, delId),
          ),
        );
    }

    // Resolve target warehouse once if inventory tracking is enabled
    let targetWhId: string | null = null;
    if (item.trackInventory) {
      const requestedWh = input.warehouseId?.trim();
      if (requestedWh) {
        const [wh] = await tx
          .select({ id: warehouses.id })
          .from(warehouses)
          .where(
            and(
              eq(warehouses.workspaceId, workspaceId),
              eq(warehouses.id, requestedWh),
            ),
          )
          .limit(1);
        if (!wh) throw new Error('Warehouse not found.');
        targetWhId = wh.id;
      } else {
        targetWhId = await ensureDefaultWarehouseTx(tx, workspaceId);
      }
    }

    const [{ totalMov }] = await tx
      .select({ totalMov: sql<number>`count(*)::int` })
      .from(stockMovements)
      .where(eq(stockMovements.workspaceId, workspaceId));
    let movSeq = Number(totalMov);

    // Temporarily release SKUs for existing variants whose SKU is being renamed to avoid swap collisions
    for (const entry of normalizedEntries) {
      if (!entry.id) continue;
      const existing = existingById.get(entry.id)!;
      if (existing.sku !== entry.sku) {
        await tx
          .update(productVariants)
          .set({ sku: `TMP_${entry.id}` })
          .where(eq(productVariants.id, entry.id));
      }
    }

    for (const entry of normalizedEntries) {
      const priceDeltaCents = toSignedCents(entry.priceDeltaUsd ?? 0);
      const costPriceCents = toCents(
        entry.costPriceUsd ?? item.costPriceCents / 100,
      );

      if (entry.id) {
        const existing = existingById.get(entry.id)!;
        const nextStock =
          item.trackInventory && entry.stockOnHand !== undefined
            ? Math.max(0, Math.floor(entry.stockOnHand))
            : existing.stockOnHand;
        const deltaStock = item.trackInventory ? nextStock - existing.stockOnHand : 0;

        await tx
          .update(productVariants)
          .set({
            sku: entry.sku,
            barcode: entry.barcode,
            nameFa: entry.nameFa,
            nameEn: entry.nameEn,
            attributes: entry.attributes,
            priceDeltaCents,
            costPriceCents,
            stockOnHand: nextStock,
          })
          .where(
            and(
              eq(productVariants.workspaceId, workspaceId),
              eq(productVariants.id, entry.id),
            ),
          );

        if (item.trackInventory && targetWhId && deltaStock !== 0) {
          await upsertWarehouseStockDeltaTx(tx, {
            workspaceId,
            warehouseId: targetWhId,
            catalogItemId,
            variantId: entry.id,
            deltaOnHand: deltaStock,
          });
          movSeq += 1;
          await tx.insert(stockMovements).values({
            id: uid('smv'),
            workspaceId,
            number: `MOV-${new Date().getFullYear()}-${String(101 + movSeq).padStart(4, '0')}`,
            movementType: 'adjustment',
            catalogItemId,
            variantId: entry.id,
            toWarehouseId: deltaStock > 0 ? targetWhId : null,
            fromWarehouseId: deltaStock < 0 ? targetWhId : null,
            quantity: Math.abs(deltaStock),
            referenceType: 'variant_matrix',
            referenceId: entry.id,
            note: `Variant matrix stock update (${entry.sku})`,
            createdByName: auth.fullName,
          });
        }
      } else {
        const variantId = uid('var');
        const initialQty = item.trackInventory
          ? Math.max(0, Math.floor(entry.stockOnHand ?? 0))
          : 0;

        await tx.insert(productVariants).values({
          id: variantId,
          workspaceId,
          catalogItemId,
          sku: entry.sku,
          barcode: entry.barcode,
          nameFa: entry.nameFa,
          nameEn: entry.nameEn,
          attributes: entry.attributes,
          priceDeltaCents,
          costPriceCents,
          stockOnHand: initialQty,
          stockReserved: 0,
        });

        if (item.trackInventory && targetWhId && initialQty > 0) {
          await upsertWarehouseStockDeltaTx(tx, {
            workspaceId,
            warehouseId: targetWhId,
            catalogItemId,
            variantId,
            deltaOnHand: initialQty,
          });
          movSeq += 1;
          await tx.insert(stockMovements).values({
            id: uid('smv'),
            workspaceId,
            number: `MOV-${new Date().getFullYear()}-${String(101 + movSeq).padStart(4, '0')}`,
            movementType: 'receipt',
            catalogItemId,
            variantId,
            toWarehouseId: targetWhId,
            quantity: initialQty,
            referenceType: 'variant_matrix',
            referenceId: variantId,
            note: `Variant matrix initial stock (${entry.sku})`,
            createdByName: auth.fullName,
          });
        }
      }
    }

    const remaining = await tx
      .select({ id: productVariants.id })
      .from(productVariants)
      .where(
        and(
          eq(productVariants.workspaceId, workspaceId),
          eq(productVariants.catalogItemId, catalogItemId),
        ),
      );

    await tx
      .update(catalogItems)
      .set({ hasVariants: remaining.length > 0 })
      .where(eq(catalogItems.id, catalogItemId));

    if (item.trackInventory) {
      await syncCatalogOnHandTx(tx, workspaceId, catalogItemId, 0);
    }
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'catalog.variant_matrix.synced',
    entityType: 'catalog_item',
    entityId: catalogItemId,
    afterJson: { count: input.variants.length, deleteRemoved: Boolean(input.deleteRemoved) },
    ipAddress,
  });

  return getWorkspaceState(workspaceId);
}

export async function createWarehouseRecord(
  auth: AuthContext,
  input: {
    code: string;
    nameFa: string;
    nameEn: string;
    cityFa: string;
    cityEn: string;
    address?: string;
    isDefault?: boolean;
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;
  const cleanCode = input.code.trim().toUpperCase();
  const whId = uid('wh');

  await db.transaction(async (tx) => {
    await assertModuleActive(tx, workspaceId, 'inventory');
    const existing = await tx
      .select({ id: warehouses.id, code: warehouses.code })
      .from(warehouses)
      .where(eq(warehouses.workspaceId, workspaceId));

    if (existing.some((w) => w.code.toUpperCase() === cleanCode)) {
      throw new Error('Warehouse code already exists in this workspace.');
    }

    const shouldBeDefault = input.isDefault || existing.length === 0;
    if (shouldBeDefault) {
      await tx
        .update(warehouses)
        .set({ isDefault: false })
        .where(eq(warehouses.workspaceId, workspaceId));
    }

    const [wsRow] = await tx
      .select({ countryCode: workspaces.countryCode })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);
    const cp = getCountryProfile(wsRow?.countryCode);

    await tx.insert(warehouses).values({
      id: whId,
      workspaceId,
      code: cleanCode,
      nameFa: input.nameFa.trim(),
      nameEn: input.nameEn.trim() || input.nameFa.trim(),
      cityFa: input.cityFa.trim() || cp.defaultCityFa,
      cityEn: input.cityEn.trim() || cp.defaultCityEn,
      address: input.address?.trim() || null,
      isDefault: shouldBeDefault,
      status: 'active',
    });

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'warehouse',
      entityId: whId,
      actorType: 'USER',
      actorNameFa: auth.fullName,
      actorNameEn: auth.fullName,
      eventName: 'inventory.warehouse.created',
      summaryFa: `انبار «${input.nameFa.trim()}» (${cleanCode}) ایجاد شد.`,
      summaryEn: `Created warehouse "${input.nameEn.trim()}" (${cleanCode}).`,
    });
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'inventory.warehouse.created',
    entityType: 'warehouse',
    entityId: whId,
    afterJson: { code: cleanCode, nameEn: input.nameEn.trim() },
    ipAddress,
  });

  return getWorkspaceState(workspaceId);
}

export async function recordStockMovementTransactional(
  auth: AuthContext,
  input: {
    movementType: Exclude<StockMovementType, 'po_receipt' | 'sales_issue'>;
    catalogItemId: string;
    variantId?: string | null;
    fromWarehouseId?: string | null;
    toWarehouseId?: string | null;
    quantity: number;
    note?: string;
  },
  ipAddress: string | null,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice | null }> {
  const workspaceId = auth.workspaceId;
  const qty = Math.max(1, Math.floor(input.quantity));
  let cascade: CascadeNotice | null = null;
  let movementId = '';

  await db.transaction(async (tx) => {
    await assertModuleActive(tx, workspaceId, 'inventory');

    const [item] = await tx
      .select()
      .from(catalogItems)
      .where(
        and(
          eq(catalogItems.workspaceId, workspaceId),
          eq(catalogItems.id, input.catalogItemId),
        ),
      )
      .limit(1);
    if (!item || !item.trackInventory) {
      throw new Error('Inventory-tracked catalog item not found.');
    }

    if (input.variantId) {
      const [variant] = await tx
        .select({ id: productVariants.id })
        .from(productVariants)
        .where(
          and(
            eq(productVariants.workspaceId, workspaceId),
            eq(productVariants.catalogItemId, item.id),
            eq(productVariants.id, input.variantId),
          ),
        )
        .limit(1);
      if (!variant) throw new Error('Product variant not found.');
    }

    const validateWh = async (whId: string | null | undefined) => {
      if (!whId) return null;
      const [wh] = await tx
        .select()
        .from(warehouses)
        .where(and(eq(warehouses.workspaceId, workspaceId), eq(warehouses.id, whId)))
        .limit(1);
      if (!wh) throw new Error('Warehouse not found.');
      return wh;
    };

    const fromWh = await validateWh(input.fromWarehouseId);
    const toWh = await validateWh(input.toWarehouseId);

    if (input.movementType === 'transfer') {
      if (!fromWh || !toWh) {
        throw new Error('Source and destination warehouses are required for transfer.');
      }
      if (fromWh.id === toWh.id) {
        throw new Error('Source and destination warehouses must be different.');
      }
      await upsertWarehouseStockDeltaTx(tx, {
        workspaceId,
        warehouseId: fromWh.id,
        catalogItemId: item.id,
        variantId: input.variantId,
        deltaOnHand: -qty,
        requireSufficient: true,
      });
      await upsertWarehouseStockDeltaTx(tx, {
        workspaceId,
        warehouseId: toWh.id,
        catalogItemId: item.id,
        variantId: input.variantId,
        deltaOnHand: qty,
      });
    } else if (input.movementType === 'receipt') {
      const destId = toWh?.id ?? (await ensureDefaultWarehouseTx(tx, workspaceId));
      await upsertWarehouseStockDeltaTx(tx, {
        workspaceId,
        warehouseId: destId,
        catalogItemId: item.id,
        variantId: input.variantId,
        deltaOnHand: qty,
      });
    } else if (input.movementType === 'issue') {
      const srcId = fromWh?.id ?? (await ensureDefaultWarehouseTx(tx, workspaceId));
      await upsertWarehouseStockDeltaTx(tx, {
        workspaceId,
        warehouseId: srcId,
        catalogItemId: item.id,
        variantId: input.variantId,
        deltaOnHand: -qty,
        requireSufficient: true,
      });
    } else {
      // adjustment: uses toWarehouseId for positive, fromWarehouseId for negative
      if (toWh) {
        await upsertWarehouseStockDeltaTx(tx, {
          workspaceId,
          warehouseId: toWh.id,
          catalogItemId: item.id,
          variantId: input.variantId,
          deltaOnHand: qty,
        });
      } else if (fromWh) {
        await upsertWarehouseStockDeltaTx(tx, {
          workspaceId,
          warehouseId: fromWh.id,
          catalogItemId: item.id,
          variantId: input.variantId,
          deltaOnHand: -qty,
          requireSufficient: true,
        });
      } else {
        throw new Error('Warehouse selection is required for stock adjustment.');
      }
    }

    if (input.variantId && input.movementType !== 'transfer') {
      const deltaVar =
        input.movementType === 'receipt' || (input.movementType === 'adjustment' && toWh)
          ? qty
          : -qty;
      const [variant] = await tx
        .select()
        .from(productVariants)
        .where(eq(productVariants.id, input.variantId))
        .limit(1);
      if (variant) {
        await tx
          .update(productVariants)
          .set({ stockOnHand: Math.max(0, variant.stockOnHand + deltaVar) })
          .where(eq(productVariants.id, variant.id));
      }
    }

    const totalDelta =
      input.movementType === 'transfer'
        ? 0
        : input.movementType === 'receipt' || (input.movementType === 'adjustment' && toWh)
          ? qty
          : -qty;
    await syncCatalogOnHandTx(tx, workspaceId, item.id, totalDelta);

    const [{ totalMov }] = await tx
      .select({ totalMov: sql<number>`count(*)::int` })
      .from(stockMovements)
      .where(eq(stockMovements.workspaceId, workspaceId));
    const movNumber = `MOV-${new Date().getFullYear()}-${String(101 + Number(totalMov)).padStart(4, '0')}`;
    movementId = uid('smv');

    await tx.insert(stockMovements).values({
      id: movementId,
      workspaceId,
      number: movNumber,
      movementType: input.movementType,
      catalogItemId: item.id,
      variantId: input.variantId || null,
      fromWarehouseId: fromWh?.id ?? null,
      toWarehouseId: toWh?.id ?? (input.movementType === 'receipt' ? await ensureDefaultWarehouseTx(tx, workspaceId) : null),
      quantity: qty,
      referenceType: input.movementType,
      referenceId: null,
      note: input.note?.trim() || null,
      createdByName: auth.fullName,
    });

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'inventory',
      entityId: item.id,
      actorType: 'USER',
      actorNameFa: auth.fullName,
      actorNameEn: auth.fullName,
      eventName: `inventory.movement.${input.movementType}`,
      summaryFa: `حواله انبار ${movNumber} برای «${item.nameFa}» به تعداد ${qty} ثبت شد.`,
      summaryEn: `Stock movement ${movNumber} (${input.movementType}) recorded for "${item.nameEn}" (${qty} units).`,
    });

    cascade = {
      id: uid('csc'),
      title: {
        fa: `حواله انبار ${movNumber} با موفقیت ثبت شد`,
        en: `Stock movement ${movNumber} committed`,
      },
      reactions: [
        {
          fa: `موجودی انبارها و کاتالوگ برای ${item.sku} همگام‌سازی شد.`,
          en: `Warehouse stocks & catalog balance synchronized for ${item.sku}.`,
        },
      ],
    };
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: `inventory.movement.${input.movementType}`,
    entityType: 'stock_movement',
    entityId: movementId,
    afterJson: {
      catalogItemId: input.catalogItemId,
      quantity: qty,
      fromWarehouseId: input.fromWarehouseId ?? null,
      toWarehouseId: input.toWarehouseId ?? null,
    },
    ipAddress,
  });

  return { state: await getWorkspaceState(workspaceId), cascade };
}

export async function createPurchaseOrderRecord(
  auth: AuthContext,
  input: {
    vendorId: string;
    warehouseId: string;
    lines: Array<{
      itemId: string;
      variantId?: string;
      description?: string;
      orderedQty: number;
      unitCostUsd: number;
    }>;
    expectedDate?: string;
    notes?: string;
    markOrdered?: boolean;
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;
  let poId = '';

  await db.transaction(async (tx) => {
    await assertModuleActive(tx, workspaceId, 'inventory');

    const [ws] = await tx
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);
    const [vendor] = await tx
      .select()
      .from(parties)
      .where(and(eq(parties.workspaceId, workspaceId), eq(parties.id, input.vendorId)))
      .limit(1);
    const [wh] = await tx
      .select()
      .from(warehouses)
      .where(and(eq(warehouses.workspaceId, workspaceId), eq(warehouses.id, input.warehouseId)))
      .limit(1);
    if (!ws || !vendor || !wh) {
      throw new Error('Vendor or warehouse not found in workspace.');
    }

    const catRows = await tx
      .select()
      .from(catalogItems)
      .where(eq(catalogItems.workspaceId, workspaceId));
    const catMap = new Map(catRows.map((c) => [c.id, c]));

    const storedLines = input.lines.map((l) => {
      const cat = catMap.get(l.itemId);
      if (!cat) throw new Error('Catalog item not found in workspace.');
      return {
        itemId: cat.id,
        variantId: l.variantId || undefined,
        description: (l.description?.trim() || cat.nameEn).slice(0, 240),
        orderedQty: Math.max(1, Math.floor(l.orderedQty)),
        receivedQty: 0,
        unitCostCents: toCents(l.unitCostUsd),
      };
    });

    const subtotalCents = storedLines.reduce(
      (s, l) => s + l.orderedQty * l.unitCostCents,
      0,
    );
    const taxRateBps = resolveTaxRateBps(ws);
    const taxCents = Math.round((subtotalCents * taxRateBps) / 10000);
    const totalCents = subtotalCents + taxCents;

    const [{ totalPo }] = await tx
      .select({ totalPo: sql<number>`count(*)::int` })
      .from(purchaseOrders)
      .where(eq(purchaseOrders.workspaceId, workspaceId));
    const number = `PO-${new Date().getFullYear()}-${String(101 + Number(totalPo)).padStart(4, '0')}`;
    poId = uid('po');

    const expectedParsed = input.expectedDate ? new Date(input.expectedDate) : null;
    await tx.insert(purchaseOrders).values({
      id: poId,
      workspaceId,
      number,
      vendorId: vendor.id,
      warehouseId: wh.id,
      status: input.markOrdered ? 'ordered' : 'draft',
      lines: storedLines,
      subtotalCents,
      taxRateBps,
      taxCents,
      totalCents,
      expectedDate:
        expectedParsed && !Number.isNaN(expectedParsed.getTime())
          ? expectedParsed
          : new Date(Date.now() + 7 * 86400_000),
      notes: input.notes?.trim() || null,
      createdByName: auth.fullName,
    });

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'purchase_order',
      entityId: poId,
      actorType: 'USER',
      actorNameFa: auth.fullName,
      actorNameEn: auth.fullName,
      eventName: 'procurement.po.created',
      summaryFa: `سفارش خرید ${number} برای تأمین‌کننده «${vendor.nameFa}» ثبت شد.`,
      summaryEn: `Purchase order ${number} created for "${vendor.nameEn}".`,
    });
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'procurement.po.created',
    entityType: 'purchase_order',
    entityId: poId,
    afterJson: { vendorId: input.vendorId, warehouseId: input.warehouseId },
    ipAddress,
  });

  return getWorkspaceState(workspaceId);
}

export async function updatePurchaseOrderStatusRecord(
  auth: AuthContext,
  poId: string,
  status: Extract<PurchaseOrderStatus, 'ordered' | 'cancelled'>,
  ipAddress: string | null,
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;

  await db.transaction(async (tx) => {
    await assertModuleActive(tx, workspaceId, 'inventory');
    const [po] = await tx
      .select()
      .from(purchaseOrders)
      .where(and(eq(purchaseOrders.workspaceId, workspaceId), eq(purchaseOrders.id, poId)))
      .limit(1);
    if (!po) throw new Error('Purchase order not found.');
    if (po.status === 'received' || po.status === 'partial_received') {
      throw new Error('Cannot change status after goods have been received.');
    }

    await tx
      .update(purchaseOrders)
      .set({ status })
      .where(and(eq(purchaseOrders.workspaceId, workspaceId), eq(purchaseOrders.id, poId)));
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'procurement.po.status_updated',
    entityType: 'purchase_order',
    entityId: poId,
    afterJson: { status },
    ipAddress,
  });

  return getWorkspaceState(workspaceId);
}

export async function receivePurchaseOrderTransactional(
  auth: AuthContext,
  poId: string,
  input: {
    quantities?: Array<{ itemId: string; variantId?: string; receiveQty: number }>;
    note?: string;
  },
  ipAddress: string | null,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice | null }> {
  const workspaceId = auth.workspaceId;
  let cascade: CascadeNotice | null = null;

  await db.transaction(async (tx) => {
    await assertModuleActive(tx, workspaceId, 'inventory');
    const [po] = await tx
      .select()
      .from(purchaseOrders)
      .where(and(eq(purchaseOrders.workspaceId, workspaceId), eq(purchaseOrders.id, poId)))
      .limit(1);
    if (!po) throw new Error('Purchase order not found.');
    if (po.status === 'cancelled') {
      throw new Error('Cancelled purchase order cannot be received.');
    }
    if (po.status === 'received') {
      throw new Error('Purchase order has already been fully received.');
    }

    const qtyOverrideMap = new Map<string, number>();
    for (const q of input.quantities ?? []) {
      qtyOverrideMap.set(`${q.itemId}:${q.variantId ?? ''}`, Math.max(0, Math.floor(q.receiveQty)));
    }

    let totalReceivedNow = 0;
    const updatedLines = [];
    for (const line of po.lines) {
      const remaining = Math.max(0, line.orderedQty - line.receivedQty);
      const key = `${line.itemId}:${line.variantId ?? ''}`;
      const requested =
        input.quantities && input.quantities.length > 0
          ? Math.min(remaining, qtyOverrideMap.get(key) ?? 0)
          : remaining;

      if (requested > 0) {
        totalReceivedNow += requested;
        const [catItem] = await tx
          .select()
          .from(catalogItems)
          .where(
            and(eq(catalogItems.workspaceId, workspaceId), eq(catalogItems.id, line.itemId)),
          )
          .limit(1);

        if (catItem?.trackInventory) {
          await upsertWarehouseStockDeltaTx(tx, {
            workspaceId,
            warehouseId: po.warehouseId,
            catalogItemId: line.itemId,
            variantId: line.variantId ?? null,
            deltaOnHand: requested,
          });
          if (line.variantId) {
            const [variant] = await tx
              .select()
              .from(productVariants)
              .where(eq(productVariants.id, line.variantId))
              .limit(1);
            if (variant) {
              await tx
                .update(productVariants)
                .set({ stockOnHand: variant.stockOnHand + requested })
                .where(eq(productVariants.id, variant.id));
            }
          }
          await syncCatalogOnHandTx(tx, workspaceId, line.itemId, requested);
        }

        const [{ totalMov }] = await tx
          .select({ totalMov: sql<number>`count(*)::int` })
          .from(stockMovements)
          .where(eq(stockMovements.workspaceId, workspaceId));
        await tx.insert(stockMovements).values({
          id: uid('smv'),
          workspaceId,
          number: `MOV-${new Date().getFullYear()}-${String(101 + Number(totalMov)).padStart(4, '0')}`,
          movementType: 'po_receipt',
          catalogItemId: line.itemId,
          variantId: line.variantId ?? null,
          toWarehouseId: po.warehouseId,
          quantity: requested,
          referenceType: 'purchase_order',
          referenceId: po.id,
          note: input.note?.trim() || `Goods receipt for ${po.number}`,
          createdByName: auth.fullName,
        });
      }

      updatedLines.push({
        ...line,
        receivedQty: line.receivedQty + requested,
      });
    }

    if (totalReceivedNow <= 0) {
      throw new Error('No receivable quantities selected for this purchase order.');
    }

    const allDone = updatedLines.every((l) => l.receivedQty >= l.orderedQty);
    const nextStatus: PurchaseOrderStatus = allDone ? 'received' : 'partial_received';

    await tx
      .update(purchaseOrders)
      .set({
        lines: updatedLines,
        status: nextStatus,
        receivedAt: allDone ? new Date() : po.receivedAt,
      })
      .where(eq(purchaseOrders.id, po.id));

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'purchase_order',
      entityId: po.id,
      actorType: 'EVENT_BUS',
      actorNameFa: 'گذرگاه رویداد هسته',
      actorNameEn: 'Core Event Bus',
      eventName: 'procurement.po.received',
      summaryFa: `رسید کالای سفارش خرید ${po.number} (${totalReceivedNow} واحد) در انبار ثبت شد.`,
      summaryEn: `Received ${totalReceivedNow} unit(s) for Purchase Order ${po.number} into warehouse stock.`,
    });

    cascade = {
      id: uid('csc'),
      title: {
        fa: `رسید انبار برای ${po.number} ثبت شد`,
        en: `Goods receipt committed for ${po.number}`,
      },
      reactions: [
        {
          fa: `${totalReceivedNow} واحد کالا به موجودی انبار مقصد اضافه و حواله ورود ثبت گردید.`,
          en: `Added ${totalReceivedNow} unit(s) to target warehouse stock & movement log.`,
        },
      ],
    };
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'procurement.po.received',
    entityType: 'purchase_order',
    entityId: poId,
    afterJson: { note: input.note ?? null },
    ipAddress,
  });

  return { state: await getWorkspaceState(workspaceId), cascade };
}

export async function createVendorBillRecord(
  auth: AuthContext,
  input: {
    vendorId?: string;
    purchaseOrderId?: string;
    subtotalUsd?: number;
    dueDate?: string;
    notes?: string;
  },
  ipAddress: string | null,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice | null }> {
  const workspaceId = auth.workspaceId;
  let billId = '';
  let cascade: CascadeNotice | null = null;

  await db.transaction(async (tx) => {
    await assertModuleActive(tx, workspaceId, 'finance');
    await ensureSystemAccountsTx(tx, workspaceId);

    const [ws] = await tx
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);
    if (!ws) throw new Error('Workspace not found.');

    let vendorId = input.vendorId?.trim() || '';
    let subtotalCents = toCents(input.subtotalUsd ?? 0);
    let taxRateBps = resolveTaxRateBps(ws);
    let taxCents = Math.round((subtotalCents * taxRateBps) / 10000);
    let totalCents = subtotalCents + taxCents;
    let poRefNumber = '';

    if (input.purchaseOrderId) {
      const [po] = await tx
        .select()
        .from(purchaseOrders)
        .where(
          and(
            eq(purchaseOrders.workspaceId, workspaceId),
            eq(purchaseOrders.id, input.purchaseOrderId),
          ),
        )
        .limit(1);
      if (!po) throw new Error('Purchase order not found.');
      if (po.linkedBillId) {
        throw new Error('Purchase order already has a linked vendor bill.');
      }
      vendorId = po.vendorId;
      subtotalCents = po.subtotalCents;
      taxRateBps = po.taxRateBps;
      taxCents = po.taxCents;
      totalCents = po.totalCents;
      poRefNumber = po.number;
    }

    if (subtotalCents <= 0) {
      throw new Error('Vendor bill amount must be greater than zero.');
    }

    const [vendor] = await tx
      .select()
      .from(parties)
      .where(and(eq(parties.workspaceId, workspaceId), eq(parties.id, vendorId)))
      .limit(1);
    if (!vendor) throw new Error('Vendor party not found.');

    const [{ totalBills }] = await tx
      .select({ totalBills: sql<number>`count(*)::int` })
      .from(vendorBills)
      .where(eq(vendorBills.workspaceId, workspaceId));
    const billNumber = `BILL-${new Date().getFullYear()}-${String(101 + Number(totalBills)).padStart(4, '0')}`;
    billId = uid('bill');

    const parsedDue = input.dueDate ? new Date(input.dueDate) : null;
    const dueDate =
      parsedDue && !Number.isNaN(parsedDue.getTime())
        ? parsedDue
        : new Date(Date.now() + 30 * 86400_000);

    await tx.insert(vendorBills).values({
      id: billId,
      workspaceId,
      number: billNumber,
      vendorId: vendor.id,
      purchaseOrderId: input.purchaseOrderId || null,
      status: 'unpaid',
      subtotalCents,
      taxRateBps,
      taxCents,
      totalCents,
      paidCents: 0,
      dueDate,
      notes: input.notes?.trim() || (poRefNumber ? `Bill for ${poRefNumber}` : null),
      createdByName: auth.fullName,
    });

    if (input.purchaseOrderId) {
      await tx
        .update(purchaseOrders)
        .set({ linkedBillId: billId })
        .where(eq(purchaseOrders.id, input.purchaseOrderId));
    }

    // Balanced Double-Entry Ledger: Dr 1200 Inventory Asset + Dr 2150 Input VAT / Cr 2010 AP
    const entryId = uid('jrn');
    await tx.insert(journalEntries).values({
      id: entryId,
      workspaceId,
      reference: billNumber,
      descriptionFa: `ثبت فاکتور خرید ${billNumber} — ${vendor.nameFa}`,
      descriptionEn: `Vendor bill ${billNumber} — ${vendor.nameEn}`,
    });
    await tx.insert(journalLines).values([
      {
        id: uid('jln'),
        workspaceId,
        entryId,
        accountCode: '1200',
        accountNameFa: 'موجودی کالا / انبار',
        accountNameEn: 'Inventory Asset',
        debitCents: subtotalCents,
        creditCents: 0,
      },
      {
        id: uid('jln'),
        workspaceId,
        entryId,
        accountCode: '2150',
        accountNameFa: 'مالیات بر ارزش افزوده پرداختنی',
        accountNameEn: 'VAT / Tax Payable',
        debitCents: taxCents,
        creditCents: 0,
      },
      {
        id: uid('jln'),
        workspaceId,
        entryId,
        accountCode: '2010',
        accountNameFa: 'حساب‌های پرداختنی تجاری',
        accountNameEn: 'Accounts Payable',
        debitCents: 0,
        creditCents: totalCents,
      },
    ]);

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'vendor_bill',
      entityId: billId,
      actorType: 'EVENT_BUS',
      actorNameFa: 'گذرگاه رویداد هسته',
      actorNameEn: 'Core Event Bus',
      eventName: 'finance.vendor_bill.created',
      summaryFa: `فاکتور خرید ${billNumber} برای «${vendor.nameFa}» صادر و سند حسابداری بدهی ثبت شد.`,
      summaryEn: `Vendor bill ${billNumber} issued for "${vendor.nameEn}" with balanced AP ledger entry.`,
    });

    cascade = {
      id: uid('csc'),
      title: {
        fa: `فاکتور خرید ${billNumber} و سند بدهی ثبت شد`,
        en: `Vendor bill ${billNumber} & AP ledger entry posted`,
      },
      reactions: [
        {
          fa: 'حساب‌های پرداختنی (2010) و دارایی موجودی (1200) در دفتر کل به‌روزرسانی شدند.',
          en: 'Updated Accounts Payable (2010) and Inventory Asset (1200) in General Ledger.',
        },
      ],
    };
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'finance.vendor_bill.created',
    entityType: 'vendor_bill',
    entityId: billId,
    afterJson: { purchaseOrderId: input.purchaseOrderId ?? null },
    ipAddress,
  });

  return { state: await getWorkspaceState(workspaceId), cascade };
}

export async function recordVendorBillPaymentTransactional(
  auth: AuthContext,
  billId: string,
  input: {
    amountUsd: number;
    method: PaymentMethod;
    reference?: string;
    note?: string;
  },
  ipAddress: string | null,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice | null }> {
  const workspaceId = auth.workspaceId;
  let cascade: CascadeNotice | null = null;

  await db.transaction(async (tx) => {
    await assertModuleActive(tx, workspaceId, 'finance');
    await ensureSystemAccountsTx(tx, workspaceId);

    const [bill] = await tx
      .select()
      .from(vendorBills)
      .where(and(eq(vendorBills.workspaceId, workspaceId), eq(vendorBills.id, billId)))
      .limit(1);
    if (!bill) throw new Error('Vendor bill not found.');
    if (bill.status === 'paid') {
      throw new Error('Vendor bill is already fully paid.');
    }

    const remainingCents = Math.max(0, bill.totalCents - bill.paidCents);
    const amountCents = toCents(input.amountUsd);
    if (amountCents <= 0 || amountCents > remainingCents + 1) {
      throw new Error('Payment amount exceeds remaining vendor bill balance.');
    }
    const clampedCents = Math.min(amountCents, remainingCents);

    const existingPays = await tx
      .select({ id: vendorBillPayments.id })
      .from(vendorBillPayments)
      .where(eq(vendorBillPayments.billId, bill.id));
    const ref =
      input.reference?.trim() ||
      `${bill.number.replace('BILL-', 'VPAY-')}-${existingPays.length + 1}`;
    const now = new Date();

    await tx.insert(vendorBillPayments).values({
      id: uid('vpay'),
      workspaceId,
      billId: bill.id,
      amountCents: clampedCents,
      method: input.method,
      reference: ref,
      note: input.note?.trim() || null,
      paidAt: now,
    });

    const nextPaidCents = bill.paidCents + clampedCents;
    const isFullyPaid = nextPaidCents >= bill.totalCents;

    await tx
      .update(vendorBills)
      .set({
        paidCents: nextPaidCents,
        status: isFullyPaid ? 'paid' : 'partial',
        paidAt: isFullyPaid ? now : bill.paidAt,
      })
      .where(eq(vendorBills.id, bill.id));

    // Double-entry: Dr 2010 AP / Cr 1010 Cash & Bank
    const entryId = uid('jrn');
    await tx.insert(journalEntries).values({
      id: entryId,
      workspaceId,
      reference: ref,
      descriptionFa: `پرداخت بابت فاکتور خرید ${bill.number}`,
      descriptionEn: `Payment toward vendor bill ${bill.number}`,
    });
    await tx.insert(journalLines).values([
      {
        id: uid('jln'),
        workspaceId,
        entryId,
        accountCode: '2010',
        accountNameFa: 'حساب‌های پرداختنی تجاری',
        accountNameEn: 'Accounts Payable',
        debitCents: clampedCents,
        creditCents: 0,
      },
      {
        id: uid('jln'),
        workspaceId,
        entryId,
        accountCode: '1010',
        accountNameFa: 'نقد و بانک عملیاتی',
        accountNameEn: 'Operating Cash & Bank',
        debitCents: 0,
        creditCents: clampedCents,
      },
    ]);

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'vendor_bill',
      entityId: bill.id,
      actorType: 'EVENT_BUS',
      actorNameFa: 'گذرگاه رویداد هسته',
      actorNameEn: 'Core Event Bus',
      eventName: 'finance.vendor_bill.paid',
      summaryFa: `پرداخت ${ref} برای فاکتور خرید ${bill.number} ثبت و سند حسابداری صادر شد.`,
      summaryEn: `Recorded vendor payment ${ref} for bill ${bill.number} in General Ledger.`,
    });

    cascade = {
      id: uid('csc'),
      title: {
        fa: `پرداخت فاکتور خرید ${bill.number} ثبت شد`,
        en: `Payment recorded for ${bill.number}`,
      },
      reactions: [
        {
          fa: `حساب‌های پرداختنی (2010) بدهکار و نقد و بانک (1010) به مبلغ پرداختی بستانکار شد.`,
          en: `Debited Accounts Payable (2010) and credited Operating Cash (1010).`,
        },
      ],
    };
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'finance.vendor_bill.payment_recorded',
    entityType: 'vendor_bill',
    entityId: billId,
    afterJson: { amountUsd: input.amountUsd, method: input.method },
    ipAddress,
  });

  return { state: await getWorkspaceState(workspaceId), cascade };
}

export async function createReorderPurchaseOrder(
  auth: AuthContext,
  input: {
    vendorId: string;
    warehouseId: string;
    itemIds?: string[];
    notes?: string;
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  const catRows = await db
    .select()
    .from(catalogItems)
    .where(eq(catalogItems.workspaceId, auth.workspaceId));

  const filterIds = input.itemIds && input.itemIds.length > 0 ? new Set(input.itemIds) : null;
  const lowItems = catRows.filter((item) => {
    if (!item.trackInventory) return false;
    if (filterIds && !filterIds.has(item.id)) return false;
    return item.stockOnHand - item.stockReserved <= item.reorderPoint;
  });

  if (lowItems.length === 0) {
    throw new Error('No low-stock inventory items found to reorder.');
  }

  const lines = lowItems.map((item) => {
    const available = item.stockOnHand - item.stockReserved;
    const deficit = Math.max(5, item.reorderPoint * 2 - available);
    const unitCostUsd =
      item.costPriceCents > 0
        ? Number((item.costPriceCents / 100).toFixed(2))
        : Number(((item.unitPriceCents / 100) * 0.65).toFixed(2));
    return {
      itemId: item.id,
      description: `${item.nameEn} (${item.sku})`,
      orderedQty: deficit,
      unitCostUsd: Math.max(0.01, unitCostUsd),
    };
  });

  return createPurchaseOrderRecord(
    auth,
    {
      vendorId: input.vendorId,
      warehouseId: input.warehouseId,
      lines,
      notes:
        input.notes?.trim() ||
        'Auto-generated from low-stock reorder alerts',
      markOrdered: false,
    },
    ipAddress,
  );
}

