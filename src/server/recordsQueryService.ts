import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  activities,
  catalogItems,
  contractMilestones,
  contracts,
  creditNotes,
  fileVersions,
  financeExpenses,
  financeQuotes,
  invoicePayments,
  invoices,
  journalEntries,
  journalLines,
  ledgerAccounts,
  memberships,
  parties,
  productVariants,
  projects,
  purchaseOrders,
  recurringInvoices,
  salesOrders,
  stockMovements,
  timeEntries,
  users,
  vendorBillPayments,
  vendorBills,
  warehouseStocks,
  workspaceFiles,
} from '../db/schema.ts';
import type {
  AccountType,
  BilingualText,
  CatalogItem,
  CatalogItemType,
  Contract,
  ContractBillingCycle,
  ContractMilestoneStatus,
  ContractStatus,
  CountryPackId,
  CreditNote,
  ExpenseStatus,
  FinanceExpense,
  FinanceQuote,
  Invoice,
  InvoiceStatus,
  JournalEntry,
  LedgerAccount,
  LinkedEntityType,
  OrderStatus,
  Party,
  PartyRole,
  PartySource,
  PaymentMethod,
  PermissionKey,
  ProductVariant,
  PurchaseOrder,
  PurchaseOrderStatus,
  QuoteStatus,
  RecurringFrequency,
  RecurringInvoiceSchedule,
  RecurringScheduleStatus,
  SalesOrder,
  StockMovement,
  StockMovementType,
  StorageDriverKind,
  TimeEntry,
  VendorBill,
  VendorBillStatus,
  WarehouseStock,
  WorkspaceFile,
} from '../types/os.ts';
import type { AuthContext } from './auth.ts';
import { getAllowedOwnerUserIds, getOwnedPartyIds } from './dataScope.ts';
import { hasAnyEffectivePermission } from './rbac.ts';

export type PaginatedResource =
  | 'parties'
  | 'orders'
  | 'catalog'
  | 'stock_movements'
  | 'purchase_orders'
  | 'vendor_bills'
  | 'projects'
  | 'time_entries'
  | 'invoices'
  | 'quotes'
  | 'credit_notes'
  | 'recurring_invoices'
  | 'expenses'
  | 'accounts'
  | 'ledger'
  | 'files'
  | 'contracts';

export interface PaginatedQueryParams {
  page: number;
  pageSize: number;
  q?: string;
  status?: string;
  role?: string;
  type?: string;
  itemType?: string;
  categoryId?: string;
  warehouseId?: string;
  movementType?: string;
  projectId?: string;
  partyId?: string;
  folderId?: string;
  linkedEntityType?: string;
  linkedEntityId?: string;
  ownerUserId?: string;
}

export interface PaginatedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ProjectSummaryRow {
  id: string;
  code: string;
  title: { fa: string; en: string };
  partyId: string;
  hourlyRateUsd: number;
  status: 'active' | 'completed';
  createdAt: string;
}

function fromCents(cents: number): number {
  return Number((cents / 100).toFixed(2));
}

function assertAnyPermission(auth: AuthContext, perms: PermissionKey[]): void {
  const ok = hasAnyEffectivePermission(auth, ...perms);
  if (!ok) {
    throw new Error(`Insufficient permissions: requires ${perms[0]}.`);
  }
}

function buildMeta(total: number, page: number, pageSize: number) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  return {
    total,
    page: safePage,
    pageSize,
    totalPages,
    offset: (safePage - 1) * pageSize,
  };
}

async function resolveUserNameMap(workspaceId: string): Promise<Map<string, string>> {
  const rows = await db
    .select({ userId: memberships.userId, fullName: users.fullName })
    .from(memberships)
    .innerJoin(users, eq(memberships.userId, users.id))
    .where(eq(memberships.workspaceId, workspaceId));
  return new Map(rows.map((r) => [r.userId, r.fullName]));
}

function buildOwnerOrPartyScope(
  ownerCol: typeof salesOrders.ownerUserId | typeof invoices.ownerUserId | typeof financeQuotes.ownerUserId,
  partyIdCol: typeof salesOrders.partyId | typeof invoices.partyId | typeof financeQuotes.partyId,
  ownerIds: string[],
  ownedPartyIds: string[],
): SQL {
  const ownerCond =
    ownerIds.length === 1 ? eq(ownerCol, ownerIds[0]) : inArray(ownerCol, ownerIds);
  if (ownedPartyIds.length > 0) {
    return or(ownerCond, inArray(partyIdCol, ownedPartyIds))!;
  }
  return ownerCond;
}

function buildPartyOnlyScope(
  partyIdCol:
    | typeof projects.partyId
    | typeof creditNotes.partyId
    | typeof recurringInvoices.partyId
    | typeof contracts.partyId,
  ownedPartyIds: string[],
): SQL {
  if (ownedPartyIds.length > 0) {
    return inArray(partyIdCol, ownedPartyIds);
  }
  return sql`1 = 0`;
}

export async function queryPaginatedRecords(
  auth: AuthContext,
  resource: PaginatedResource,
  params: PaginatedQueryParams,
): Promise<PaginatedResult<unknown>> {
  const workspaceId = auth.workspaceId;
  const allowedOwnerIds = getAllowedOwnerUserIds(auth);
  const page = Math.max(1, Math.floor(params.page || 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(params.pageSize || 10)));
  const q = params.q?.trim() || '';
  const pattern = q ? `%${q}%` : '';

  switch (resource) {
    case 'parties': {
      assertAnyPermission(auth, ['crm:read', 'sales:read', 'projects:read', 'finance:read']);
      const filters: SQL[] = [eq(parties.workspaceId, workspaceId)];
      if (pattern) {
        const searchCond = or(
          ilike(parties.nameFa, pattern),
          ilike(parties.nameEn, pattern),
          ilike(parties.contactFa, pattern),
          ilike(parties.contactEn, pattern),
          ilike(parties.code, pattern),
          ilike(parties.email, pattern),
          ilike(parties.phone, pattern),
          sql`${parties.phones}::text ILIKE ${pattern}`,
          ilike(parties.cityFa, pattern),
          ilike(parties.cityEn, pattern),
        );
        if (searchCond) filters.push(searchCond);
      }
      if (params.role && params.role !== 'all') {
        filters.push(
          sql`${parties.roles} @> ${JSON.stringify([params.role])}::jsonb`,
        );
      }
      if (allowedOwnerIds !== null) {
        filters.push(
          allowedOwnerIds.length === 1
            ? eq(parties.ownerUserId, allowedOwnerIds[0])
            : inArray(parties.ownerUserId, allowedOwnerIds),
        );
      } else if (params.ownerUserId && params.ownerUserId !== 'all') {
        if (params.ownerUserId === 'unassigned') {
          filters.push(isNull(parties.ownerUserId));
        } else {
          filters.push(eq(parties.ownerUserId, params.ownerUserId));
        }
      }
      const whereClause = and(...filters);
      const [{ total }] = await db
        .select({ total: count() })
        .from(parties)
        .where(whereClause);
      const meta = buildMeta(Number(total), page, pageSize);
      const [rows, userNameMap] = await Promise.all([
        db
          .select()
          .from(parties)
          .where(whereClause)
          .orderBy(desc(parties.createdAt))
          .limit(meta.pageSize)
          .offset(meta.offset),
        resolveUserNameMap(workspaceId),
      ]);

      const items: Party[] = rows.map((p) => {
        const storedPhones = Array.isArray(p.phones) ? p.phones : [];
        const normalizedPhones =
          storedPhones.length > 0
            ? storedPhones
            : p.phone && p.phone !== '—'
              ? [{ id: `${p.id}_primary`, number: p.phone, role: '' }]
              : [];
        return {
          id: p.id,
          code: p.code,
          name: { fa: p.nameFa, en: p.nameEn },
          contactName: { fa: p.contactFa, en: p.contactEn },
          email: p.email,
          phone: normalizedPhones[0]?.number || p.phone,
          phones: normalizedPhones,
          city: { fa: p.cityFa, en: p.cityEn },
          roles: p.roles as PartyRole[],
          source: (p.source || 'direct') as PartySource,
          leadScore: p.leadScore ?? 50,
          nextFollowUpAt: p.nextFollowUpAt
            ? p.nextFollowUpAt.toISOString()
            : undefined,
          lifetimeValueUsd: fromCents(
            (p.lifetimeValueCents ?? 0) + (p.manualLifetimeValueCents ?? 0),
          ),
          manualLifetimeValueUsd: fromCents(p.manualLifetimeValueCents ?? 0),
          ownerUserId: p.ownerUserId ?? undefined,
          ownerDisplayName: p.ownerUserId
            ? userNameMap.get(p.ownerUserId)
            : undefined,
          createdAt: p.createdAt.toISOString(),
        };
      });
      return { items, page: meta.page, pageSize: meta.pageSize, total: meta.total, totalPages: meta.totalPages };
    }

    case 'catalog': {
      assertAnyPermission(auth, ['inventory:read', 'sales:read', 'finance:read']);
      const filters: SQL[] = [eq(catalogItems.workspaceId, workspaceId)];
      if (pattern) {
        const matchedVariantParents = await db
          .select({ catalogItemId: productVariants.catalogItemId })
          .from(productVariants)
          .where(
            and(
              eq(productVariants.workspaceId, workspaceId),
              or(
                ilike(productVariants.sku, pattern),
                ilike(productVariants.barcode, pattern),
                ilike(productVariants.nameFa, pattern),
                ilike(productVariants.nameEn, pattern),
              ),
            ),
          )
          .limit(200);
        const variantParentIds = Array.from(
          new Set(matchedVariantParents.map((v) => v.catalogItemId)),
        );
        const searchCond =
          variantParentIds.length > 0
            ? or(
                ilike(catalogItems.sku, pattern),
                ilike(catalogItems.barcode, pattern),
                ilike(catalogItems.nameFa, pattern),
                ilike(catalogItems.nameEn, pattern),
                inArray(catalogItems.id, variantParentIds),
              )
            : or(
                ilike(catalogItems.sku, pattern),
                ilike(catalogItems.barcode, pattern),
                ilike(catalogItems.nameFa, pattern),
                ilike(catalogItems.nameEn, pattern),
              );
        if (searchCond) filters.push(searchCond);
      }
      if (params.itemType && params.itemType !== 'all') {
        filters.push(eq(catalogItems.itemType, params.itemType));
      }
      if (params.categoryId && params.categoryId !== 'all') {
        if (params.categoryId === 'uncategorized') {
          filters.push(isNull(catalogItems.categoryId));
        } else {
          filters.push(eq(catalogItems.categoryId, params.categoryId));
        }
      }
      if (params.status === 'low_stock') {
        filters.push(eq(catalogItems.trackInventory, true));
        filters.push(
          sql`(${catalogItems.stockOnHand} - ${catalogItems.stockReserved}) <= ${catalogItems.reorderPoint}`,
        );
      }
      const whereClause = and(...filters);
      const [{ total }] = await db
        .select({ total: count() })
        .from(catalogItems)
        .where(whereClause);
      const meta = buildMeta(Number(total), page, pageSize);
      const rows = await db
        .select()
        .from(catalogItems)
        .where(whereClause)
        .orderBy(asc(catalogItems.sku))
        .limit(meta.pageSize)
        .offset(meta.offset);

      const itemIds = rows.map((r) => r.id);
      const [varRows, whStockRows] =
        itemIds.length > 0
          ? await Promise.all([
              db
                .select()
                .from(productVariants)
                .where(
                  and(
                    eq(productVariants.workspaceId, workspaceId),
                    inArray(productVariants.catalogItemId, itemIds),
                  ),
                )
                .orderBy(asc(productVariants.sku)),
              db
                .select()
                .from(warehouseStocks)
                .where(
                  and(
                    eq(warehouseStocks.workspaceId, workspaceId),
                    inArray(warehouseStocks.catalogItemId, itemIds),
                  ),
                ),
            ])
          : [[], []];

      const items: CatalogItem[] = rows.map((c) => {
        const variants: ProductVariant[] = varRows
          .filter((v) => v.catalogItemId === c.id)
          .map((v) => ({
            id: v.id,
            catalogItemId: v.catalogItemId,
            sku: v.sku,
            barcode: v.barcode ?? undefined,
            name: { fa: v.nameFa, en: v.nameEn },
            attributes: v.attributes ?? {},
            priceDeltaUsd: fromCents(v.priceDeltaCents),
            costPriceUsd: fromCents(v.costPriceCents),
            stockOnHand: v.stockOnHand,
            stockReserved: v.stockReserved,
            createdAt: v.createdAt.toISOString(),
          }));
        const itemWarehouseStocks: WarehouseStock[] = whStockRows
          .filter((s) => s.catalogItemId === c.id)
          .map((s) => ({
            id: s.id,
            warehouseId: s.warehouseId,
            catalogItemId: s.catalogItemId,
            variantId: s.variantId ?? undefined,
            quantityOnHand: s.quantityOnHand,
            quantityReserved: s.quantityReserved,
            updatedAt: s.updatedAt.toISOString(),
          }));
        return {
          id: c.id,
          sku: c.sku,
          barcode: c.barcode ?? undefined,
          categoryId: c.categoryId ?? undefined,
          name: { fa: c.nameFa, en: c.nameEn },
          itemType: c.itemType as CatalogItemType,
          unitPriceUsd: fromCents(c.unitPriceCents),
          costPriceUsd: fromCents(c.costPriceCents ?? 0),
          trackInventory: c.trackInventory,
          hasVariants: c.hasVariants || variants.length > 0,
          stockOnHand: c.stockOnHand,
          stockReserved: c.stockReserved,
          reorderPoint: c.reorderPoint,
          imageUrl: c.imageUrl ?? undefined,
          isPublished: c.isPublished ?? true,
          isFeatured: c.isFeatured ?? false,
          compareAtPriceUsd: c.compareAtPriceCents
            ? fromCents(c.compareAtPriceCents)
            : undefined,
          storeDescription:
            c.storeDescriptionFa || c.storeDescriptionEn
              ? {
                  fa: c.storeDescriptionFa ?? c.storeDescriptionEn ?? '',
                  en: c.storeDescriptionEn ?? c.storeDescriptionFa ?? '',
                }
              : undefined,
          projectTemplateTasks: c.projectTemplateTasks ?? undefined,
          variants,
          warehouseStocks: itemWarehouseStocks,
        };
      });
      return { items, page: meta.page, pageSize: meta.pageSize, total: meta.total, totalPages: meta.totalPages };
    }

    case 'stock_movements': {
      assertAnyPermission(auth, ['inventory:read']);
      const filters: SQL[] = [eq(stockMovements.workspaceId, workspaceId)];
      if (params.movementType && params.movementType !== 'all') {
        filters.push(eq(stockMovements.movementType, params.movementType));
      }
      if (params.warehouseId && params.warehouseId !== 'all') {
        const whCond = or(
          eq(stockMovements.fromWarehouseId, params.warehouseId),
          eq(stockMovements.toWarehouseId, params.warehouseId),
        );
        if (whCond) filters.push(whCond);
      }
      if (pattern) {
        const matchedItems = await db
          .select({ id: catalogItems.id })
          .from(catalogItems)
          .where(
            and(
              eq(catalogItems.workspaceId, workspaceId),
              or(
                ilike(catalogItems.sku, pattern),
                ilike(catalogItems.nameFa, pattern),
                ilike(catalogItems.nameEn, pattern),
              ),
            ),
          )
          .limit(200);
        const matchedIds = matchedItems.map((m) => m.id);
        const searchCond =
          matchedIds.length > 0
            ? or(
                ilike(stockMovements.number, pattern),
                ilike(stockMovements.note, pattern),
                inArray(stockMovements.catalogItemId, matchedIds),
              )
            : or(
                ilike(stockMovements.number, pattern),
                ilike(stockMovements.note, pattern),
              );
        if (searchCond) filters.push(searchCond);
      }
      const whereClause = and(...filters);
      const [{ total }] = await db
        .select({ total: count() })
        .from(stockMovements)
        .where(whereClause);
      const meta = buildMeta(Number(total), page, pageSize);
      const rows = await db
        .select()
        .from(stockMovements)
        .where(whereClause)
        .orderBy(desc(stockMovements.createdAt))
        .limit(meta.pageSize)
        .offset(meta.offset);

      const movItemIds = Array.from(new Set(rows.map((r) => r.catalogItemId)));
      const movVariantIds = Array.from(
        new Set(rows.map((r) => r.variantId).filter((v): v is string => Boolean(v))),
      );
      const [movCatRows, movVarRows] = await Promise.all([
        movItemIds.length > 0
          ? db
              .select({
                id: catalogItems.id,
                sku: catalogItems.sku,
                nameFa: catalogItems.nameFa,
                nameEn: catalogItems.nameEn,
              })
              .from(catalogItems)
              .where(
                and(
                  eq(catalogItems.workspaceId, workspaceId),
                  inArray(catalogItems.id, movItemIds),
                ),
              )
          : Promise.resolve([]),
        movVariantIds.length > 0
          ? db
              .select({
                id: productVariants.id,
                sku: productVariants.sku,
                nameFa: productVariants.nameFa,
                nameEn: productVariants.nameEn,
              })
              .from(productVariants)
              .where(
                and(
                  eq(productVariants.workspaceId, workspaceId),
                  inArray(productVariants.id, movVariantIds),
                ),
              )
          : Promise.resolve([]),
      ]);
      const movCatMap = new Map(movCatRows.map((c) => [c.id, c]));
      const movVarMap = new Map(movVarRows.map((v) => [v.id, v]));

      const items: StockMovement[] = rows.map((m) => {
        const cat = movCatMap.get(m.catalogItemId);
        const variant = m.variantId ? movVarMap.get(m.variantId) : undefined;
        return {
          id: m.id,
          number: m.number,
          movementType: m.movementType as StockMovementType,
          catalogItemId: m.catalogItemId,
          itemSku: cat?.sku,
          itemName: cat ? { fa: cat.nameFa, en: cat.nameEn } : undefined,
          variantId: m.variantId ?? undefined,
          variantSku: variant?.sku,
          variantName: variant ? { fa: variant.nameFa, en: variant.nameEn } : undefined,
          fromWarehouseId: m.fromWarehouseId ?? undefined,
          toWarehouseId: m.toWarehouseId ?? undefined,
          quantity: m.quantity,
          referenceType: m.referenceType ?? undefined,
          referenceId: m.referenceId ?? undefined,
          note: m.note ?? undefined,
          createdByName: m.createdByName,
          createdAt: m.createdAt.toISOString(),
        };
      });
      return { items, page: meta.page, pageSize: meta.pageSize, total: meta.total, totalPages: meta.totalPages };
    }

    case 'purchase_orders': {
      assertAnyPermission(auth, ['inventory:read', 'finance:read']);
      const filters: SQL[] = [eq(purchaseOrders.workspaceId, workspaceId)];
      if (params.status && params.status !== 'all') {
        filters.push(eq(purchaseOrders.status, params.status));
      }
      if (params.warehouseId && params.warehouseId !== 'all') {
        filters.push(eq(purchaseOrders.warehouseId, params.warehouseId));
      }
      if (pattern) {
        const matchedVendors = await db
          .select({ id: parties.id })
          .from(parties)
          .where(
            and(
              eq(parties.workspaceId, workspaceId),
              or(ilike(parties.nameFa, pattern), ilike(parties.nameEn, pattern)),
            ),
          );
        const vendorIds = matchedVendors.map((p) => p.id);
        const searchCond =
          vendorIds.length > 0
            ? or(
                ilike(purchaseOrders.number, pattern),
                ilike(purchaseOrders.notes, pattern),
                inArray(purchaseOrders.vendorId, vendorIds),
              )
            : or(
                ilike(purchaseOrders.number, pattern),
                ilike(purchaseOrders.notes, pattern),
              );
        if (searchCond) filters.push(searchCond);
      }
      const whereClause = and(...filters);
      const [{ total }] = await db
        .select({ total: count() })
        .from(purchaseOrders)
        .where(whereClause);
      const meta = buildMeta(Number(total), page, pageSize);
      const rows = await db
        .select()
        .from(purchaseOrders)
        .where(whereClause)
        .orderBy(desc(purchaseOrders.createdAt))
        .limit(meta.pageSize)
        .offset(meta.offset);

      const items: PurchaseOrder[] = rows.map((po) => ({
        id: po.id,
        number: po.number,
        vendorId: po.vendorId,
        warehouseId: po.warehouseId,
        status: po.status as PurchaseOrderStatus,
        lines: po.lines.map((l) => ({
          itemId: l.itemId,
          variantId: l.variantId,
          description: l.description,
          orderedQty: l.orderedQty,
          receivedQty: l.receivedQty,
          unitCostUsd: fromCents(l.unitCostCents),
        })),
        subtotalUsd: fromCents(po.subtotalCents),
        taxRate: po.taxRateBps / 10000,
        taxUsd: fromCents(po.taxCents),
        totalUsd: fromCents(po.totalCents),
        expectedDate: po.expectedDate ? po.expectedDate.toISOString() : undefined,
        notes: po.notes ?? undefined,
        linkedBillId: po.linkedBillId ?? undefined,
        createdByName: po.createdByName,
        createdAt: po.createdAt.toISOString(),
        receivedAt: po.receivedAt ? po.receivedAt.toISOString() : undefined,
      }));
      return { items, page: meta.page, pageSize: meta.pageSize, total: meta.total, totalPages: meta.totalPages };
    }

    case 'vendor_bills': {
      assertAnyPermission(auth, ['finance:read', 'inventory:read']);
      const filters: SQL[] = [eq(vendorBills.workspaceId, workspaceId)];
      if (params.status && params.status !== 'all') {
        filters.push(eq(vendorBills.status, params.status));
      }
      if (params.partyId && params.partyId !== 'all') {
        filters.push(eq(vendorBills.vendorId, params.partyId));
      }
      if (pattern) {
        const matchedVendors = await db
          .select({ id: parties.id })
          .from(parties)
          .where(
            and(
              eq(parties.workspaceId, workspaceId),
              or(ilike(parties.nameFa, pattern), ilike(parties.nameEn, pattern)),
            ),
          );
        const vendorIds = matchedVendors.map((p) => p.id);
        const searchCond =
          vendorIds.length > 0
            ? or(
                ilike(vendorBills.number, pattern),
                ilike(vendorBills.notes, pattern),
                inArray(vendorBills.vendorId, vendorIds),
              )
            : or(
                ilike(vendorBills.number, pattern),
                ilike(vendorBills.notes, pattern),
              );
        if (searchCond) filters.push(searchCond);
      }
      const whereClause = and(...filters);
      const [{ total }] = await db
        .select({ total: count() })
        .from(vendorBills)
        .where(whereClause);
      const meta = buildMeta(Number(total), page, pageSize);
      const rows = await db
        .select()
        .from(vendorBills)
        .where(whereClause)
        .orderBy(desc(vendorBills.issuedAt))
        .limit(meta.pageSize)
        .offset(meta.offset);

      const billIds = rows.map((r) => r.id);
      const payRows =
        billIds.length > 0
          ? await db
              .select()
              .from(vendorBillPayments)
              .where(
                and(
                  eq(vendorBillPayments.workspaceId, workspaceId),
                  inArray(vendorBillPayments.billId, billIds),
                ),
              )
              .orderBy(desc(vendorBillPayments.paidAt))
          : [];

      const items: VendorBill[] = rows.map((b) => ({
        id: b.id,
        number: b.number,
        vendorId: b.vendorId,
        purchaseOrderId: b.purchaseOrderId ?? undefined,
        status: b.status as VendorBillStatus,
        subtotalUsd: fromCents(b.subtotalCents),
        taxRate: b.taxRateBps / 10000,
        taxUsd: fromCents(b.taxCents),
        totalUsd: fromCents(b.totalCents),
        paidUsd: fromCents(b.paidCents),
        issuedAt: b.issuedAt.toISOString(),
        dueDate: b.dueDate ? b.dueDate.toISOString() : undefined,
        paidAt: b.paidAt ? b.paidAt.toISOString() : undefined,
        notes: b.notes ?? undefined,
        createdByName: b.createdByName,
        payments: payRows
          .filter((vp) => vp.billId === b.id)
          .map((vp) => ({
            id: vp.id,
            billId: vp.billId,
            amountUsd: fromCents(vp.amountCents),
            method: vp.method as PaymentMethod,
            reference: vp.reference,
            note: vp.note ?? undefined,
            paidAt: vp.paidAt.toISOString(),
          })),
      }));
      return { items, page: meta.page, pageSize: meta.pageSize, total: meta.total, totalPages: meta.totalPages };
    }

    case 'orders': {
      assertAnyPermission(auth, ['sales:read']);
      const filters: SQL[] = [eq(salesOrders.workspaceId, workspaceId)];
      if (allowedOwnerIds !== null) {
        const ownedPartyIds = await getOwnedPartyIds(workspaceId, allowedOwnerIds);
        filters.push(
          buildOwnerOrPartyScope(
            salesOrders.ownerUserId,
            salesOrders.partyId,
            allowedOwnerIds,
            ownedPartyIds,
          ),
        );
      } else if (params.ownerUserId && params.ownerUserId !== 'all') {
        if (params.ownerUserId === 'unassigned') {
          filters.push(isNull(salesOrders.ownerUserId));
        } else {
          filters.push(eq(salesOrders.ownerUserId, params.ownerUserId));
        }
      }
      if (params.status && params.status !== 'all') {
        filters.push(eq(salesOrders.status, params.status));
      }
      if (pattern) {
        const matchedParties = await db
          .select({ id: parties.id })
          .from(parties)
          .where(
            and(
              eq(parties.workspaceId, workspaceId),
              or(ilike(parties.nameFa, pattern), ilike(parties.nameEn, pattern)),
            ),
          );
        const partyIds = matchedParties.map((p) => p.id);
        const searchCond =
          partyIds.length > 0
            ? or(
                ilike(salesOrders.number, pattern),
                inArray(salesOrders.partyId, partyIds),
              )
            : ilike(salesOrders.number, pattern);
        if (searchCond) filters.push(searchCond);
      }
      const whereClause = and(...filters);
      const [{ total }] = await db
        .select({ total: count() })
        .from(salesOrders)
        .where(whereClause);
      const meta = buildMeta(Number(total), page, pageSize);
      const [rows, userNameMap] = await Promise.all([
        db
          .select()
          .from(salesOrders)
          .where(whereClause)
          .orderBy(desc(salesOrders.createdAt))
          .limit(meta.pageSize)
          .offset(meta.offset),
        resolveUserNameMap(workspaceId),
      ]);

      const orderIds = rows.map((o) => o.id);
      const fulfilledAtByOrderId = new Map<string, string>();
      if (orderIds.length > 0) {
        const [dispatchRows, fulfillActs] = await Promise.all([
          db
            .select({
              referenceId: stockMovements.referenceId,
              createdAt: stockMovements.createdAt,
            })
            .from(stockMovements)
            .where(
              and(
                eq(stockMovements.workspaceId, workspaceId),
                eq(stockMovements.movementType, 'sales_dispatch'),
                eq(stockMovements.referenceType, 'sales_order'),
                inArray(stockMovements.referenceId, orderIds),
              ),
            )
            .orderBy(desc(stockMovements.createdAt)),
          db
            .select({
              entityId: activities.entityId,
              createdAt: activities.createdAt,
            })
            .from(activities)
            .where(
              and(
                eq(activities.workspaceId, workspaceId),
                eq(activities.entityType, 'order'),
                eq(activities.eventName, 'sales.order.fulfilled'),
                inArray(activities.entityId, orderIds),
              ),
            )
            .orderBy(desc(activities.createdAt)),
        ]);
        for (const m of dispatchRows) {
          if (m.referenceId && !fulfilledAtByOrderId.has(m.referenceId)) {
            fulfilledAtByOrderId.set(m.referenceId, m.createdAt.toISOString());
          }
        }
        for (const a of fulfillActs) {
          if (a.entityId && !fulfilledAtByOrderId.has(a.entityId)) {
            fulfilledAtByOrderId.set(a.entityId, a.createdAt.toISOString());
          }
        }
      }

      const items: SalesOrder[] = rows.map((o) => ({
        id: o.id,
        number: o.number,
        partyId: o.partyId,
        warehouseId: o.warehouseId ?? undefined,
        status: o.status as OrderStatus,
        lines: o.lines.map((l) => ({
          itemId: l.itemId,
          description: l.description,
          quantity: l.quantity,
          unitPriceUsd: fromCents(l.unitPriceCents),
        })),
        subtotalUsd: fromCents(o.subtotalCents),
        taxRate: o.taxRateBps / 10000,
        taxUsd: fromCents(o.taxCents),
        totalUsd: fromCents(o.totalCents),
        ownerUserId: o.ownerUserId ?? undefined,
        ownerDisplayName: o.ownerUserId
          ? userNameMap.get(o.ownerUserId)
          : undefined,
        createdAt: o.createdAt.toISOString(),
        confirmedAt: o.confirmedAt ? o.confirmedAt.toISOString() : undefined,
        fulfilledAt: fulfilledAtByOrderId.get(o.id),
        linkedInvoiceId: o.linkedInvoiceId ?? undefined,
        linkedProjectId: o.linkedProjectId ?? undefined,
      }));
      return { items, page: meta.page, pageSize: meta.pageSize, total: meta.total, totalPages: meta.totalPages };
    }

    case 'projects': {
      assertAnyPermission(auth, ['projects:read', 'finance:read']);
      const filters: SQL[] = [eq(projects.workspaceId, workspaceId)];
      if (allowedOwnerIds !== null) {
        const ownedPartyIds = await getOwnedPartyIds(workspaceId, allowedOwnerIds);
        filters.push(buildPartyOnlyScope(projects.partyId, ownedPartyIds));
      }
      if (params.status && params.status !== 'all') {
        filters.push(eq(projects.status, params.status));
      }
      if (pattern) {
        const searchCond = or(
          ilike(projects.code, pattern),
          ilike(projects.titleFa, pattern),
          ilike(projects.titleEn, pattern),
        );
        if (searchCond) filters.push(searchCond);
      }
      const whereClause = and(...filters);
      const [{ total }] = await db
        .select({ total: count() })
        .from(projects)
        .where(whereClause);
      const meta = buildMeta(Number(total), page, pageSize);
      const rows = await db
        .select()
        .from(projects)
        .where(whereClause)
        .orderBy(desc(projects.createdAt))
        .limit(meta.pageSize)
        .offset(meta.offset);

      const items: ProjectSummaryRow[] = rows.map((p) => ({
        id: p.id,
        code: p.code,
        title: { fa: p.titleFa, en: p.titleEn },
        partyId: p.partyId,
        hourlyRateUsd: fromCents(p.hourlyRateCents ?? 8500),
        status: p.status as 'active' | 'completed',
        createdAt: p.createdAt.toISOString(),
      }));
      return { items, page: meta.page, pageSize: meta.pageSize, total: meta.total, totalPages: meta.totalPages };
    }

    case 'time_entries': {
      assertAnyPermission(auth, ['projects:read']);
      const filters: SQL[] = [eq(timeEntries.workspaceId, workspaceId)];
      if (allowedOwnerIds !== null) {
        const ownedPartyIds = await getOwnedPartyIds(workspaceId, allowedOwnerIds);
        const ownedProjectRows =
          ownedPartyIds.length > 0
            ? await db
                .select({ id: projects.id })
                .from(projects)
                .where(
                  and(
                    eq(projects.workspaceId, workspaceId),
                    inArray(projects.partyId, ownedPartyIds),
                  ),
                )
            : [];
        const ownedProjectIds = ownedProjectRows.map((p) => p.id);
        filters.push(
          ownedProjectIds.length > 0
            ? or(
                eq(timeEntries.userId, auth.userId),
                inArray(timeEntries.projectId, ownedProjectIds),
              )!
            : eq(timeEntries.userId, auth.userId),
        );
      }
      if (params.projectId && params.projectId !== 'all') {
        filters.push(eq(timeEntries.projectId, params.projectId));
      }
      if (pattern) {
        const searchCond = or(
          ilike(timeEntries.description, pattern),
          ilike(timeEntries.userName, pattern),
        );
        if (searchCond) filters.push(searchCond);
      }
      const whereClause = and(...filters);
      const [{ total }] = await db
        .select({ total: count() })
        .from(timeEntries)
        .where(whereClause);
      const meta = buildMeta(Number(total), page, pageSize);
      const rows = await db
        .select()
        .from(timeEntries)
        .where(whereClause)
        .orderBy(desc(timeEntries.startedAt))
        .limit(meta.pageSize)
        .offset(meta.offset);

      const items: TimeEntry[] = rows.map((te) => ({
        id: te.id,
        projectId: te.projectId,
        taskId: te.taskId ?? undefined,
        userId: te.userId ?? undefined,
        userName: te.userName,
        description: te.description,
        startedAt: te.startedAt.toISOString(),
        endedAt: te.endedAt ? te.endedAt.toISOString() : undefined,
        durationMinutes: te.durationMinutes,
        billable: te.billable,
        hourlyRateUsd: fromCents(te.hourlyRateCents ?? 8500),
        invoiceId: te.invoiceId ?? undefined,
        createdAt: te.createdAt.toISOString(),
      }));
      return { items, page: meta.page, pageSize: meta.pageSize, total: meta.total, totalPages: meta.totalPages };
    }

    case 'invoices': {
      assertAnyPermission(auth, ['finance:read']);
      const filters: SQL[] = [eq(invoices.workspaceId, workspaceId)];
      if (allowedOwnerIds !== null) {
        const ownedPartyIds = await getOwnedPartyIds(workspaceId, allowedOwnerIds);
        filters.push(
          buildOwnerOrPartyScope(
            invoices.ownerUserId,
            invoices.partyId,
            allowedOwnerIds,
            ownedPartyIds,
          ),
        );
      } else if (params.ownerUserId && params.ownerUserId !== 'all') {
        if (params.ownerUserId === 'unassigned') {
          filters.push(isNull(invoices.ownerUserId));
        } else {
          filters.push(eq(invoices.ownerUserId, params.ownerUserId));
        }
      }
      if (params.status && params.status !== 'all') {
        filters.push(eq(invoices.status, params.status));
      }
      if (pattern) {
        const matchedParties = await db
          .select({ id: parties.id })
          .from(parties)
          .where(
            and(
              eq(parties.workspaceId, workspaceId),
              or(ilike(parties.nameFa, pattern), ilike(parties.nameEn, pattern)),
            ),
          );
        const partyIds = matchedParties.map((p) => p.id);
        const searchCond =
          partyIds.length > 0
            ? or(
                ilike(invoices.number, pattern),
                inArray(invoices.partyId, partyIds),
              )
            : ilike(invoices.number, pattern);
        if (searchCond) filters.push(searchCond);
      }
      const whereClause = and(...filters);
      const [{ total }] = await db
        .select({ total: count() })
        .from(invoices)
        .where(whereClause);
      const meta = buildMeta(Number(total), page, pageSize);
      const [rows, userNameMap] = await Promise.all([
        db
          .select()
          .from(invoices)
          .where(whereClause)
          .orderBy(desc(invoices.issuedAt))
          .limit(meta.pageSize)
          .offset(meta.offset),
        resolveUserNameMap(workspaceId),
      ]);

      const invIds = rows.map((r) => r.id);
      const payments =
        invIds.length > 0
          ? await db
              .select()
              .from(invoicePayments)
              .where(
                and(
                  eq(invoicePayments.workspaceId, workspaceId),
                  inArray(invoicePayments.invoiceId, invIds),
                ),
              )
              .orderBy(desc(invoicePayments.paidAt))
          : [];

      const items: Invoice[] = rows.map((inv) => {
        const effectivePaidCents =
          inv.status === 'paid' && inv.paidCents === 0
            ? inv.totalCents
            : inv.paidCents;
        return {
          id: inv.id,
          number: inv.number,
          partyId: inv.partyId,
          orderId: inv.orderId ?? undefined,
          projectId: inv.projectId ?? undefined,
          quoteId: inv.quoteId ?? undefined,
          status: inv.status as InvoiceStatus,
          subtotalUsd: fromCents(inv.subtotalCents),
          taxRate: inv.taxRateBps / 10000,
          taxUsd: fromCents(inv.taxCents),
          totalUsd: fromCents(inv.totalCents),
          paidUsd: fromCents(effectivePaidCents),
          creditedUsd: fromCents(inv.creditedCents ?? 0),
          countryPack: inv.countryPack as CountryPackId,
          ownerUserId: inv.ownerUserId ?? undefined,
          ownerDisplayName: inv.ownerUserId
            ? userNameMap.get(inv.ownerUserId)
            : undefined,
          issuedAt: inv.issuedAt.toISOString(),
          dueDate: inv.dueDate ? inv.dueDate.toISOString() : undefined,
          paidAt: inv.paidAt ? inv.paidAt.toISOString() : undefined,
          lines: Array.isArray(inv.lines)
            ? inv.lines.map((l) => ({
                description: l.description,
                quantity: l.quantity,
                unitPriceUsd: fromCents(l.unitPriceCents),
                itemId: l.itemId,
              }))
            : undefined,
          notes: inv.notes ?? undefined,
          payments: payments
            .filter((pay) => pay.invoiceId === inv.id)
            .map((pay) => ({
              id: pay.id,
              invoiceId: pay.invoiceId,
              amountUsd: fromCents(pay.amountCents),
              method: pay.method as PaymentMethod,
              reference: pay.reference,
              note: pay.note ?? undefined,
              paidAt: pay.paidAt.toISOString(),
            })),
        };
      });
      return { items, page: meta.page, pageSize: meta.pageSize, total: meta.total, totalPages: meta.totalPages };
    }

    case 'quotes': {
      assertAnyPermission(auth, ['finance:read', 'sales:read']);
      const filters: SQL[] = [eq(financeQuotes.workspaceId, workspaceId)];
      if (allowedOwnerIds !== null) {
        const ownedPartyIds = await getOwnedPartyIds(workspaceId, allowedOwnerIds);
        filters.push(
          buildOwnerOrPartyScope(
            financeQuotes.ownerUserId,
            financeQuotes.partyId,
            allowedOwnerIds,
            ownedPartyIds,
          ),
        );
      } else if (params.ownerUserId && params.ownerUserId !== 'all') {
        if (params.ownerUserId === 'unassigned') {
          filters.push(isNull(financeQuotes.ownerUserId));
        } else {
          filters.push(eq(financeQuotes.ownerUserId, params.ownerUserId));
        }
      }
      if (params.status && params.status !== 'all') {
        filters.push(eq(financeQuotes.status, params.status));
      }
      if (pattern) {
        const matchedParties = await db
          .select({ id: parties.id })
          .from(parties)
          .where(
            and(
              eq(parties.workspaceId, workspaceId),
              or(ilike(parties.nameFa, pattern), ilike(parties.nameEn, pattern)),
            ),
          );
        const partyIds = matchedParties.map((p) => p.id);
        const searchCond =
          partyIds.length > 0
            ? or(
                ilike(financeQuotes.number, pattern),
                inArray(financeQuotes.partyId, partyIds),
              )
            : ilike(financeQuotes.number, pattern);
        if (searchCond) filters.push(searchCond);
      }
      const whereClause = and(...filters);
      const [{ total }] = await db
        .select({ total: count() })
        .from(financeQuotes)
        .where(whereClause);
      const meta = buildMeta(Number(total), page, pageSize);
      const [rows, userNameMap] = await Promise.all([
        db
          .select()
          .from(financeQuotes)
          .where(whereClause)
          .orderBy(desc(financeQuotes.createdAt))
          .limit(meta.pageSize)
          .offset(meta.offset),
        resolveUserNameMap(workspaceId),
      ]);

      const items: FinanceQuote[] = rows.map((qt) => ({
        id: qt.id,
        number: qt.number,
        partyId: qt.partyId,
        status: qt.status as QuoteStatus,
        lines: qt.lines.map((l) => ({
          description: l.description,
          quantity: l.quantity,
          unitPriceUsd: fromCents(l.unitPriceCents),
          itemId: l.itemId,
        })),
        subtotalUsd: fromCents(qt.subtotalCents),
        taxRate: qt.taxRateBps / 10000,
        taxUsd: fromCents(qt.taxCents),
        totalUsd: fromCents(qt.totalCents),
        validUntil: qt.validUntil.toISOString(),
        notes: qt.notes ?? undefined,
        linkedInvoiceId: qt.linkedInvoiceId ?? undefined,
        ownerUserId: qt.ownerUserId ?? undefined,
        ownerDisplayName: qt.ownerUserId
          ? userNameMap.get(qt.ownerUserId)
          : undefined,
        createdAt: qt.createdAt.toISOString(),
      }));
      return { items, page: meta.page, pageSize: meta.pageSize, total: meta.total, totalPages: meta.totalPages };
    }

    case 'credit_notes': {
      assertAnyPermission(auth, ['finance:read']);
      const filters: SQL[] = [eq(creditNotes.workspaceId, workspaceId)];
      if (allowedOwnerIds !== null) {
        const ownedPartyIds = await getOwnedPartyIds(workspaceId, allowedOwnerIds);
        filters.push(buildPartyOnlyScope(creditNotes.partyId, ownedPartyIds));
      }
      if (pattern) {
        const matchedParties = await db
          .select({ id: parties.id })
          .from(parties)
          .where(
            and(
              eq(parties.workspaceId, workspaceId),
              or(ilike(parties.nameFa, pattern), ilike(parties.nameEn, pattern)),
            ),
          );
        const partyIds = matchedParties.map((p) => p.id);
        const searchCond =
          partyIds.length > 0
            ? or(
                ilike(creditNotes.number, pattern),
                ilike(creditNotes.reason, pattern),
                inArray(creditNotes.partyId, partyIds),
              )
            : or(
                ilike(creditNotes.number, pattern),
                ilike(creditNotes.reason, pattern),
              );
        if (searchCond) filters.push(searchCond);
      }
      const whereClause = and(...filters);
      const [{ total }] = await db
        .select({ total: count() })
        .from(creditNotes)
        .where(whereClause);
      const meta = buildMeta(Number(total), page, pageSize);
      const rows = await db
        .select()
        .from(creditNotes)
        .where(whereClause)
        .orderBy(desc(creditNotes.issuedAt))
        .limit(meta.pageSize)
        .offset(meta.offset);

      const items: CreditNote[] = rows.map((cn) => ({
        id: cn.id,
        number: cn.number,
        invoiceId: cn.invoiceId,
        partyId: cn.partyId,
        reason: cn.reason,
        subtotalUsd: fromCents(cn.subtotalCents),
        taxRate: cn.taxRateBps / 10000,
        taxUsd: fromCents(cn.taxCents),
        totalUsd: fromCents(cn.totalCents),
        refundUsd: fromCents(cn.refundCents),
        arReducedUsd: fromCents(cn.arReducedCents),
        createdByName: cn.createdByName,
        issuedAt: cn.issuedAt.toISOString(),
      }));
      return { items, page: meta.page, pageSize: meta.pageSize, total: meta.total, totalPages: meta.totalPages };
    }

    case 'recurring_invoices': {
      assertAnyPermission(auth, ['finance:read']);
      const filters: SQL[] = [eq(recurringInvoices.workspaceId, workspaceId)];
      if (allowedOwnerIds !== null) {
        const ownedPartyIds = await getOwnedPartyIds(workspaceId, allowedOwnerIds);
        filters.push(buildPartyOnlyScope(recurringInvoices.partyId, ownedPartyIds));
      }
      if (params.status && params.status !== 'all') {
        filters.push(eq(recurringInvoices.status, params.status));
      }
      if (pattern) {
        const matchedParties = await db
          .select({ id: parties.id })
          .from(parties)
          .where(
            and(
              eq(parties.workspaceId, workspaceId),
              or(ilike(parties.nameFa, pattern), ilike(parties.nameEn, pattern)),
            ),
          );
        const partyIds = matchedParties.map((p) => p.id);
        const searchCond =
          partyIds.length > 0
            ? or(
                ilike(recurringInvoices.title, pattern),
                inArray(recurringInvoices.partyId, partyIds),
              )
            : ilike(recurringInvoices.title, pattern);
        if (searchCond) filters.push(searchCond);
      }
      const whereClause = and(...filters);
      const [{ total }] = await db
        .select({ total: count() })
        .from(recurringInvoices)
        .where(whereClause);
      const meta = buildMeta(Number(total), page, pageSize);
      const rows = await db
        .select()
        .from(recurringInvoices)
        .where(whereClause)
        .orderBy(asc(recurringInvoices.nextRunDate))
        .limit(meta.pageSize)
        .offset(meta.offset);

      const items: RecurringInvoiceSchedule[] = rows.map((rec) => ({
        id: rec.id,
        title: rec.title,
        partyId: rec.partyId,
        frequency: rec.frequency as RecurringFrequency,
        lines: rec.lines.map((l) => ({
          description: l.description,
          quantity: l.quantity,
          unitPriceUsd: fromCents(l.unitPriceCents),
          itemId: l.itemId,
        })),
        subtotalUsd: fromCents(rec.subtotalCents),
        taxRate: rec.taxRateBps / 10000,
        taxUsd: fromCents(rec.taxCents),
        totalUsd: fromCents(rec.totalCents),
        status: rec.status as RecurringScheduleStatus,
        nextRunDate: rec.nextRunDate.toISOString(),
        endDate: rec.endDate ? rec.endDate.toISOString() : undefined,
        lastGeneratedAt: rec.lastGeneratedAt ? rec.lastGeneratedAt.toISOString() : undefined,
        generatedCount: rec.generatedCount,
        notes: rec.notes ?? undefined,
        createdByName: rec.createdByName,
        createdAt: rec.createdAt.toISOString(),
      }));
      return { items, page: meta.page, pageSize: meta.pageSize, total: meta.total, totalPages: meta.totalPages };
    }

    case 'expenses': {
      assertAnyPermission(auth, ['finance:read']);
      const filters: SQL[] = [eq(financeExpenses.workspaceId, workspaceId)];
      if (params.status && params.status !== 'all') {
        filters.push(eq(financeExpenses.status, params.status));
      }
      if (params.projectId && params.projectId !== 'all') {
        filters.push(eq(financeExpenses.projectId, params.projectId));
      }
      if (pattern) {
        const searchCond = or(
          ilike(financeExpenses.number, pattern),
          ilike(financeExpenses.vendorName, pattern),
          ilike(financeExpenses.description, pattern),
          ilike(financeExpenses.receiptRef, pattern),
        );
        if (searchCond) filters.push(searchCond);
      }
      const whereClause = and(...filters);
      const [{ total }] = await db
        .select({ total: count() })
        .from(financeExpenses)
        .where(whereClause);
      const meta = buildMeta(Number(total), page, pageSize);
      const rows = await db
        .select()
        .from(financeExpenses)
        .where(whereClause)
        .orderBy(desc(financeExpenses.expenseDate))
        .limit(meta.pageSize)
        .offset(meta.offset);

      const items: FinanceExpense[] = rows.map((exp) => ({
        id: exp.id,
        number: exp.number,
        vendorName: exp.vendorName,
        description: exp.description,
        accountCode: exp.accountCode,
        projectId: exp.projectId ?? undefined,
        amountUsd: fromCents(exp.amountCents),
        status: exp.status as ExpenseStatus,
        expenseDate: exp.expenseDate.toISOString(),
        receiptRef: exp.receiptRef ?? undefined,
        createdByName: exp.createdByName,
        approvedAt: exp.approvedAt ? exp.approvedAt.toISOString() : undefined,
        createdAt: exp.createdAt.toISOString(),
      }));
      return { items, page: meta.page, pageSize: meta.pageSize, total: meta.total, totalPages: meta.totalPages };
    }

    case 'accounts': {
      assertAnyPermission(auth, ['finance:read']);
      const filters: SQL[] = [eq(ledgerAccounts.workspaceId, workspaceId)];
      if (params.type && params.type !== 'all') {
        filters.push(eq(ledgerAccounts.accountType, params.type));
      }
      if (pattern) {
        const searchCond = or(
          ilike(ledgerAccounts.code, pattern),
          ilike(ledgerAccounts.nameFa, pattern),
          ilike(ledgerAccounts.nameEn, pattern),
        );
        if (searchCond) filters.push(searchCond);
      }
      const whereClause = and(...filters);
      const [{ total }] = await db
        .select({ total: count() })
        .from(ledgerAccounts)
        .where(whereClause);
      const meta = buildMeta(Number(total), page, pageSize);
      const rows = await db
        .select()
        .from(ledgerAccounts)
        .where(whereClause)
        .orderBy(asc(ledgerAccounts.code))
        .limit(meta.pageSize)
        .offset(meta.offset);

      const items: LedgerAccount[] = rows.map((acc) => ({
        id: acc.id,
        code: acc.code,
        name: { fa: acc.nameFa, en: acc.nameEn },
        type: acc.accountType as AccountType,
        isSystem: acc.isSystem,
        createdAt: acc.createdAt.toISOString(),
      }));
      return { items, page: meta.page, pageSize: meta.pageSize, total: meta.total, totalPages: meta.totalPages };
    }

    case 'ledger': {
      assertAnyPermission(auth, ['finance:read']);
      const filters: SQL[] = [eq(journalEntries.workspaceId, workspaceId)];
      if (pattern) {
        const searchCond = or(
          ilike(journalEntries.reference, pattern),
          ilike(journalEntries.descriptionFa, pattern),
          ilike(journalEntries.descriptionEn, pattern),
        );
        if (searchCond) filters.push(searchCond);
      }
      const whereClause = and(...filters);
      const [{ total }] = await db
        .select({ total: count() })
        .from(journalEntries)
        .where(whereClause);
      const meta = buildMeta(Number(total), page, pageSize);
      const rows = await db
        .select()
        .from(journalEntries)
        .where(whereClause)
        .orderBy(desc(journalEntries.createdAt))
        .limit(meta.pageSize)
        .offset(meta.offset);

      const entryIds = rows.map((r) => r.id);
      const lines =
        entryIds.length > 0
          ? await db
              .select()
              .from(journalLines)
              .where(
                and(
                  eq(journalLines.workspaceId, workspaceId),
                  inArray(journalLines.entryId, entryIds),
                ),
              )
          : [];

      const items: JournalEntry[] = rows.map((entry) => ({
        id: entry.id,
        reference: entry.reference,
        description: { fa: entry.descriptionFa, en: entry.descriptionEn },
        createdAt: entry.createdAt.toISOString(),
        lines: lines
          .filter((l) => l.entryId === entry.id)
          .map((l) => ({
            accountCode: l.accountCode,
            accountName: { fa: l.accountNameFa, en: l.accountNameEn },
            debitUsd: fromCents(l.debitCents),
            creditUsd: fromCents(l.creditCents),
          })),
      }));
      return { items, page: meta.page, pageSize: meta.pageSize, total: meta.total, totalPages: meta.totalPages };
    }

    case 'files': {
      assertAnyPermission(auth, ['files:read']);
      const filters: SQL[] = [eq(workspaceFiles.workspaceId, workspaceId)];
      if (allowedOwnerIds !== null) {
        const ownedPartyIds = await getOwnedPartyIds(workspaceId, allowedOwnerIds);
        const [scopedProjects, scopedOrders, scopedInvoices] = await Promise.all([
          ownedPartyIds.length > 0
            ? db
                .select({ id: projects.id })
                .from(projects)
                .where(
                  and(
                    eq(projects.workspaceId, workspaceId),
                    inArray(projects.partyId, ownedPartyIds),
                  ),
                )
            : Promise.resolve([]),
          db
            .select({ id: salesOrders.id })
            .from(salesOrders)
            .where(
              and(
                eq(salesOrders.workspaceId, workspaceId),
                buildOwnerOrPartyScope(
                  salesOrders.ownerUserId,
                  salesOrders.partyId,
                  allowedOwnerIds,
                  ownedPartyIds,
                ),
              ),
            ),
          db
            .select({ id: invoices.id })
            .from(invoices)
            .where(
              and(
                eq(invoices.workspaceId, workspaceId),
                buildOwnerOrPartyScope(
                  invoices.ownerUserId,
                  invoices.partyId,
                  allowedOwnerIds,
                  ownedPartyIds,
                ),
              ),
            ),
        ]);
        const visibleProjectIds = scopedProjects.map((p) => p.id);
        const visibleOrderIds = scopedOrders.map((o) => o.id);
        const visibleInvoiceIds = scopedInvoices.map((i) => i.id);

        const scopeClauses: SQL[] = [sql`${workspaceFiles.linkedEntityType} IS NULL`];
        if (ownedPartyIds.length > 0) {
          scopeClauses.push(
            and(
              eq(workspaceFiles.linkedEntityType, 'party'),
              inArray(workspaceFiles.linkedEntityId, ownedPartyIds),
            )!,
          );
        }
        if (visibleProjectIds.length > 0) {
          scopeClauses.push(
            and(
              eq(workspaceFiles.linkedEntityType, 'project'),
              inArray(workspaceFiles.linkedEntityId, visibleProjectIds),
            )!,
          );
        }
        if (visibleOrderIds.length > 0) {
          scopeClauses.push(
            and(
              eq(workspaceFiles.linkedEntityType, 'order'),
              inArray(workspaceFiles.linkedEntityId, visibleOrderIds),
            )!,
          );
        }
        if (visibleInvoiceIds.length > 0) {
          scopeClauses.push(
            and(
              eq(workspaceFiles.linkedEntityType, 'invoice'),
              inArray(workspaceFiles.linkedEntityId, visibleInvoiceIds),
            )!,
          );
        }
        const combined = or(...scopeClauses);
        if (combined) filters.push(combined);
      }
      if (params.folderId && params.folderId !== 'all') {
        if (params.folderId === 'root') {
          filters.push(sql`${workspaceFiles.folderId} IS NULL`);
        } else {
          filters.push(eq(workspaceFiles.folderId, params.folderId));
        }
      }
      if (params.linkedEntityType && params.linkedEntityType !== 'all') {
        if (params.linkedEntityType === 'unlinked') {
          filters.push(sql`${workspaceFiles.linkedEntityType} IS NULL`);
        } else {
          filters.push(eq(workspaceFiles.linkedEntityType, params.linkedEntityType));
        }
      }
      if (params.linkedEntityId) {
        filters.push(eq(workspaceFiles.linkedEntityId, params.linkedEntityId));
      }
      if (pattern) {
        const searchCond = or(
          ilike(workspaceFiles.name, pattern),
          ilike(workspaceFiles.mimeType, pattern),
          ilike(workspaceFiles.uploadedByName, pattern),
        );
        if (searchCond) filters.push(searchCond);
      }

      const whereClause = and(...filters);
      const [{ total }] = await db
        .select({ total: count() })
        .from(workspaceFiles)
        .where(whereClause);
      const meta = buildMeta(Number(total), page, pageSize);
      const rows = await db
        .select()
        .from(workspaceFiles)
        .where(whereClause)
        .orderBy(desc(workspaceFiles.updatedAt))
        .limit(meta.pageSize)
        .offset(meta.offset);

      const fileIds = rows.map((r) => r.id);
      const partyIds = rows
        .filter((r) => r.linkedEntityType === 'party' && r.linkedEntityId)
        .map((r) => r.linkedEntityId as string);
      const projectIds = rows
        .filter((r) => r.linkedEntityType === 'project' && r.linkedEntityId)
        .map((r) => r.linkedEntityId as string);
      const orderIds = rows
        .filter((r) => r.linkedEntityType === 'order' && r.linkedEntityId)
        .map((r) => r.linkedEntityId as string);
      const invoiceIds = rows
        .filter((r) => r.linkedEntityType === 'invoice' && r.linkedEntityId)
        .map((r) => r.linkedEntityId as string);

      const [verRows, partyRows, projectRows, orderRows, invoiceRows] =
        await Promise.all([
          fileIds.length > 0
            ? db
                .select()
                .from(fileVersions)
                .where(
                  and(
                    eq(fileVersions.workspaceId, workspaceId),
                    inArray(fileVersions.fileId, fileIds),
                  ),
                )
                .orderBy(desc(fileVersions.versionNumber))
            : Promise.resolve([]),
          partyIds.length > 0
            ? db
                .select({ id: parties.id, nameFa: parties.nameFa, nameEn: parties.nameEn })
                .from(parties)
                .where(
                  and(eq(parties.workspaceId, workspaceId), inArray(parties.id, partyIds)),
                )
            : Promise.resolve([]),
          projectIds.length > 0
            ? db
                .select({
                  id: projects.id,
                  code: projects.code,
                  titleFa: projects.titleFa,
                  titleEn: projects.titleEn,
                })
                .from(projects)
                .where(
                  and(
                    eq(projects.workspaceId, workspaceId),
                    inArray(projects.id, projectIds),
                  ),
                )
            : Promise.resolve([]),
          orderIds.length > 0
            ? db
                .select({ id: salesOrders.id, number: salesOrders.number })
                .from(salesOrders)
                .where(
                  and(
                    eq(salesOrders.workspaceId, workspaceId),
                    inArray(salesOrders.id, orderIds),
                  ),
                )
            : Promise.resolve([]),
          invoiceIds.length > 0
            ? db
                .select({ id: invoices.id, number: invoices.number })
                .from(invoices)
                .where(
                  and(
                    eq(invoices.workspaceId, workspaceId),
                    inArray(invoices.id, invoiceIds),
                  ),
                )
            : Promise.resolve([]),
        ]);

      const labelMap = new Map<string, BilingualText>();
      for (const p of partyRows) labelMap.set(`party:${p.id}`, { fa: p.nameFa, en: p.nameEn });
      for (const pr of projectRows)
        labelMap.set(`project:${pr.id}`, {
          fa: `${pr.code} · ${pr.titleFa}`,
          en: `${pr.code} · ${pr.titleEn}`,
        });
      for (const o of orderRows)
        labelMap.set(`order:${o.id}`, { fa: o.number, en: o.number });
      for (const inv of invoiceRows)
        labelMap.set(`invoice:${inv.id}`, { fa: inv.number, en: inv.number });

      const items: WorkspaceFile[] = rows.map((f) => ({
        id: f.id,
        folderId: f.folderId ?? undefined,
        name: f.name,
        mimeType: f.mimeType,
        sizeBytes: f.sizeBytes,
        currentVersion: f.currentVersion,
        storageDriver: f.storageDriver as StorageDriverKind,
        linkedEntityType: (f.linkedEntityType as LinkedEntityType | null) ?? undefined,
        linkedEntityId: f.linkedEntityId ?? undefined,
        linkedEntityLabel:
          f.linkedEntityType && f.linkedEntityId
            ? labelMap.get(`${f.linkedEntityType}:${f.linkedEntityId}`)
            : undefined,
        uploadedByName: f.uploadedByName,
        createdAt: f.createdAt.toISOString(),
        updatedAt: f.updatedAt.toISOString(),
        versions: verRows
          .filter((v) => v.fileId === f.id)
          .map((v) => ({
            id: v.id,
            fileId: v.fileId,
            versionNumber: v.versionNumber,
            sizeBytes: v.sizeBytes,
            mimeType: v.mimeType,
            changeNote: v.changeNote ?? undefined,
            uploadedByName: v.uploadedByName,
            createdAt: v.createdAt.toISOString(),
          })),
      }));

      return { items, page: meta.page, pageSize: meta.pageSize, total: meta.total, totalPages: meta.totalPages };
    }

    case 'contracts': {
      assertAnyPermission(auth, ['contracts:read']);
      const filters: SQL[] = [eq(contracts.workspaceId, workspaceId)];
      if (allowedOwnerIds !== null) {
        const ownedPartyIds = await getOwnedPartyIds(workspaceId, allowedOwnerIds);
        filters.push(buildPartyOnlyScope(contracts.partyId, ownedPartyIds));
      }
      if (params.status && params.status !== 'all') {
        filters.push(eq(contracts.status, params.status));
      }
      if (params.partyId && params.partyId !== 'all') {
        filters.push(eq(contracts.partyId, params.partyId));
      }
      if (pattern) {
        const matchedParties = await db
          .select({ id: parties.id })
          .from(parties)
          .where(
            and(
              eq(parties.workspaceId, workspaceId),
              or(ilike(parties.nameFa, pattern), ilike(parties.nameEn, pattern)),
            ),
          );
        const partyIds = matchedParties.map((p) => p.id);
        const searchCond =
          partyIds.length > 0
            ? or(
                ilike(contracts.number, pattern),
                ilike(contracts.title, pattern),
                inArray(contracts.partyId, partyIds),
              )
            : or(
                ilike(contracts.number, pattern),
                ilike(contracts.title, pattern),
              );
        if (searchCond) filters.push(searchCond);
      }

      const whereClause = and(...filters);
      const [{ total }] = await db
        .select({ total: count() })
        .from(contracts)
        .where(whereClause);
      const meta = buildMeta(Number(total), page, pageSize);
      const rows = await db
        .select()
        .from(contracts)
        .where(whereClause)
        .orderBy(desc(contracts.updatedAt))
        .limit(meta.pageSize)
        .offset(meta.offset);

      const contractIds = rows.map((r) => r.id);
      const partyIds = Array.from(new Set(rows.map((r) => r.partyId)));
      const projectIds = Array.from(
        new Set(rows.map((r) => r.projectId).filter((v): v is string => Boolean(v))),
      );
      const fileIds = Array.from(
        new Set(rows.map((r) => r.fileId).filter((v): v is string => Boolean(v))),
      );

      const [msRows, partyRows, projRows, fileRows] = await Promise.all([
        contractIds.length > 0
          ? db
              .select()
              .from(contractMilestones)
              .where(
                and(
                  eq(contractMilestones.workspaceId, workspaceId),
                  inArray(contractMilestones.contractId, contractIds),
                ),
              )
              .orderBy(asc(contractMilestones.dueDate))
          : Promise.resolve([]),
        partyIds.length > 0
          ? db
              .select({ id: parties.id, nameFa: parties.nameFa, nameEn: parties.nameEn })
              .from(parties)
              .where(
                and(eq(parties.workspaceId, workspaceId), inArray(parties.id, partyIds)),
              )
          : Promise.resolve([]),
        projectIds.length > 0
          ? db
              .select({ id: projects.id, code: projects.code })
              .from(projects)
              .where(
                and(
                  eq(projects.workspaceId, workspaceId),
                  inArray(projects.id, projectIds),
                ),
              )
          : Promise.resolve([]),
        fileIds.length > 0
          ? db
              .select({ id: workspaceFiles.id, name: workspaceFiles.name })
              .from(workspaceFiles)
              .where(
                and(
                  eq(workspaceFiles.workspaceId, workspaceId),
                  inArray(workspaceFiles.id, fileIds),
                ),
              )
          : Promise.resolve([]),
      ]);

      const invIds = Array.from(
        new Set(msRows.map((m) => m.invoiceId).filter((v): v is string => Boolean(v))),
      );
      const invRows =
        invIds.length > 0
          ? await db
              .select({ id: invoices.id, status: invoices.status })
              .from(invoices)
              .where(
                and(eq(invoices.workspaceId, workspaceId), inArray(invoices.id, invIds)),
              )
          : [];
      const paidInvoiceSet = new Set(
        invRows.filter((i) => i.status === 'paid').map((i) => i.id),
      );

      const partyMap = new Map<string, BilingualText>(
        partyRows.map((p) => [p.id, { fa: p.nameFa, en: p.nameEn }]),
      );
      const projMap = new Map<string, string>(projRows.map((p) => [p.id, p.code]));
      const fileMap = new Map<string, string>(fileRows.map((f) => [f.id, f.name]));

      const items: Contract[] = rows.map((c) => ({
        id: c.id,
        number: c.number,
        title: c.title,
        partyId: c.partyId,
        partyName: partyMap.get(c.partyId),
        projectId: c.projectId ?? undefined,
        projectCode: c.projectId ? projMap.get(c.projectId) : undefined,
        dealId: c.dealId ?? undefined,
        fileId: c.fileId ?? undefined,
        fileName: c.fileId ? fileMap.get(c.fileId) : undefined,
        status: c.status as ContractStatus,
        billingCycle: c.billingCycle as ContractBillingCycle,
        totalUsd: fromCents(c.totalCents),
        startDate: c.startDate.toISOString(),
        endDate: c.endDate ? c.endDate.toISOString() : undefined,
        notes: c.notes ?? undefined,
        createdByName: c.createdByName,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
        milestones: msRows
          .filter((m) => m.contractId === c.id)
          .map((m) => {
            const derivedStatus: ContractMilestoneStatus =
              m.invoiceId && paidInvoiceSet.has(m.invoiceId)
                ? 'paid'
                : (m.status as ContractMilestoneStatus);
            return {
              id: m.id,
              contractId: m.contractId,
              title: m.title,
              amountUsd: fromCents(m.amountCents),
              dueDate: m.dueDate.toISOString(),
              status: derivedStatus,
              invoiceId: m.invoiceId ?? undefined,
              createdAt: m.createdAt.toISOString(),
            };
          }),
      }));

      return { items, page: meta.page, pageSize: meta.pageSize, total: meta.total, totalPages: meta.totalPages };
    }
  }
}

