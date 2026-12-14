import type express from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../auth.ts';
import { recordAuditLog } from '../platformService.ts';
import { requirePermission } from '../rbac.ts';
import {
  createCatalogItemRecord,
  restockCatalogItem,
} from '../workspaceService.ts';
import { notifyWorkspaceMembers } from '../notificationsService.ts';
import {
  bulkCatalogActionRecord,
  createProductCategoryRecord,
  createProductVariantRecord,
  createPurchaseOrderRecord,
  createReorderPurchaseOrder,
  createWarehouseRecord,
  deleteCatalogItemRecord,
  deleteProductCategoryRecord,
  deleteProductVariantRecord,
  receivePurchaseOrderTransactional,
  recordStockMovementTransactional,
  syncProductVariantMatrixRecord,
  updateCatalogItemRecord,
  updateProductCategoryRecord,
  updatePurchaseOrderStatusRecord,
} from '../procurementService.ts';
import type {
  CatalogItemType,
  PurchaseOrderStatus,
  StockMovementType,
} from '../../types/os.ts';
import { getClientIp } from './shared.ts';

const restockSchema = z.object({
  amount: z.number().int().min(1).max(10000).default(5),
});

const createCatalogItemSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[A-Za-z0-9_-]+$/),
  barcode: z.string().trim().max(80).optional(),
  categoryId: z.string().trim().max(80).optional(),
  nameFa: z.string().trim().min(1).max(160),
  nameEn: z.string().trim().min(1).max(160),
  itemType: z.enum(['PHYSICAL_PRODUCT', 'SERVICE']),
  unitPriceUsd: z.number().finite().min(0).max(100_000_000),
  costPriceUsd: z.number().finite().min(0).max(100_000_000).optional(),
  trackInventory: z.boolean().optional(),
  stockOnHand: z.number().int().min(0).max(1_000_000).optional(),
  reorderPoint: z.number().int().min(0).max(100_000).optional(),
  warehouseId: z.string().trim().max(80).optional(),
  imageUrl: z.string().trim().max(500).nullable().optional(),
});

const createProductCategorySchema = z.object({
  nameFa: z.string().trim().min(1).max(120),
  nameEn: z.string().trim().min(1).max(120),
  slug: z.string().trim().max(80).optional(),
});

const updateProductCategorySchema = z.object({
  nameFa: z.string().trim().min(1).max(120).optional(),
  nameEn: z.string().trim().min(1).max(120).optional(),
  slug: z.string().trim().max(80).optional(),
});

const updateCatalogItemSchema = z.object({
  barcode: z.string().trim().max(80).nullable().optional(),
  categoryId: z.string().trim().max(80).nullable().optional(),
  costPriceUsd: z.number().finite().min(0).max(100_000_000).optional(),
  unitPriceUsd: z.number().finite().min(0).max(100_000_000).optional(),
  reorderPoint: z.number().int().min(0).max(100_000).optional(),
  isPublished: z.boolean().optional(),
  imageUrl: z.string().trim().max(500).nullable().optional(),
});

const bulkCatalogActionSchema = z.object({
  itemIds: z.array(z.string().trim().min(1).max(80)).min(1).max(200),
  action: z.enum([
    'assign_category',
    'restock',
    'adjust_price_percent',
    'set_published',
    'delete',
  ]),
  categoryId: z.string().trim().max(80).nullable().optional(),
  amount: z.number().int().min(1).max(100_000).optional(),
  percent: z.number().finite().min(-90).max(1000).optional(),
  isPublished: z.boolean().optional(),
});

const createProductVariantSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[A-Za-z0-9_-]+$/),
  barcode: z.string().trim().max(80).optional(),
  nameFa: z.string().trim().min(1).max(160),
  nameEn: z.string().trim().min(1).max(160),
  attributes: z.record(z.string(), z.string()).optional(),
  priceDeltaUsd: z.number().finite().min(-100_000_000).max(100_000_000).optional(),
  costPriceUsd: z.number().finite().min(0).max(100_000_000).optional(),
  stockOnHand: z.number().int().min(0).max(1_000_000).optional(),
  warehouseId: z.string().trim().max(80).optional(),
});

const syncProductVariantMatrixSchema = z.object({
  warehouseId: z.string().trim().max(80).optional(),
  deleteRemoved: z.boolean().optional(),
  variants: z
    .array(
      z.object({
        id: z.string().trim().max(80).optional(),
        sku: z
          .string()
          .trim()
          .min(2)
          .max(40)
          .regex(/^[A-Za-z0-9_-]+$/),
        barcode: z.string().trim().max(80).optional(),
        nameFa: z.string().trim().min(1).max(160),
        nameEn: z.string().trim().min(1).max(160),
        attributes: z.record(z.string(), z.string()).default({}),
        priceDeltaUsd: z.number().finite().min(-100_000_000).max(100_000_000).default(0),
        costPriceUsd: z.number().finite().min(0).max(100_000_000).default(0),
        stockOnHand: z.number().int().min(0).max(1_000_000).optional(),
      }),
    )
    .max(150),
});

const createWarehouseSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(24)
    .regex(/^[A-Za-z0-9_-]+$/),
  nameFa: z.string().trim().min(1).max(120),
  nameEn: z.string().trim().min(1).max(120),
  cityFa: z.string().trim().min(1).max(80),
  cityEn: z.string().trim().min(1).max(80),
  address: z.string().trim().max(300).optional(),
  isDefault: z.boolean().optional(),
});

const stockMovementSchema = z.object({
  movementType: z.enum(['receipt', 'issue', 'transfer', 'adjustment']),
  catalogItemId: z.string().trim().min(1).max(80),
  variantId: z.string().trim().max(80).nullable().optional(),
  fromWarehouseId: z.string().trim().max(80).nullable().optional(),
  toWarehouseId: z.string().trim().max(80).nullable().optional(),
  quantity: z.number().int().min(1).max(1_000_000),
  note: z.string().trim().max(400).optional(),
});

const createPurchaseOrderSchema = z.object({
  vendorId: z.string().trim().min(1).max(80),
  warehouseId: z.string().trim().min(1).max(80),
  lines: z
    .array(
      z.object({
        itemId: z.string().trim().min(1).max(80),
        variantId: z.string().trim().max(80).optional(),
        description: z.string().trim().max(240).optional(),
        orderedQty: z.number().int().min(1).max(1_000_000),
        unitCostUsd: z.number().finite().min(0).max(100_000_000),
      }),
    )
    .min(1),
  expectedDate: z.string().max(64).optional(),
  notes: z.string().max(1500).optional(),
  markOrdered: z.boolean().optional(),
});

const updatePurchaseOrderStatusSchema = z.object({
  status: z.enum(['ordered', 'cancelled']),
});

const receivePurchaseOrderSchema = z.object({
  quantities: z
    .array(
      z.object({
        itemId: z.string().trim().min(1).max(80),
        variantId: z.string().trim().max(80).optional(),
        receiveQty: z.number().int().min(0).max(1_000_000),
      }),
    )
    .optional(),
  note: z.string().trim().max(400).optional(),
});

export function registerInventoryRoutes(app: express.Express) {
  app.post(
    '/api/workspace/catalog',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createCatalogItemSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid catalog item details.' });
        return;
      }
      try {
        const state = await createCatalogItemRecord(
          req.auth!.workspaceId,
          req.auth!.fullName,
          {
            ...parsed.data,
            itemType: parsed.data.itemType as CatalogItemType,
          },
        );
        await recordAuditLog({
          organizationId: req.auth!.organizationId,
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorEmail: req.auth!.email,
          actorName: req.auth!.fullName,
          action: 'catalog.item.created',
          entityType: 'catalog_item',
          entityId: parsed.data.sku.toUpperCase(),
          ipAddress: getClientIp(req),
        });
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create catalog item.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/inventory/:itemId/restock',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = restockSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid restock quantity.' });
        return;
      }
      try {
        const state = await restockCatalogItem(
          req.auth!.workspaceId,
          String(req.params.itemId),
          parsed.data.amount,
          req.auth!.fullName,
        );
        res.json({ state });
      } catch (err) {
        console.error('Restock error:', err);
        res.status(400).json({ error: 'Failed to adjust stock.' });
      }
    },
  );

  // --- Categories, Variants, Warehouses, Movements & Procurement ---
  app.post(
    '/api/workspace/inventory/categories',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createProductCategorySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid category payload.' });
        return;
      }
      try {
        const state = await createProductCategoryRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create product category.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/inventory/categories/:categoryId',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = updateProductCategorySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid category update payload.' });
        return;
      }
      try {
        const state = await updateProductCategoryRecord(
          req.auth!,
          String(req.params.categoryId),
          parsed.data,
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update product category.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/inventory/categories/:categoryId',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteProductCategoryRecord(
          req.auth!,
          String(req.params.categoryId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to delete product category.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/catalog/bulk',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = bulkCatalogActionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid bulk catalog action payload.' });
        return;
      }
      try {
        const result = await bulkCatalogActionRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to execute bulk catalog action.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/catalog/:itemId',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = updateCatalogItemSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid catalog item update payload.' });
        return;
      }
      try {
        const state = await updateCatalogItemRecord(
          req.auth!,
          String(req.params.itemId),
          parsed.data,
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update catalog item.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/catalog/:itemId',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteCatalogItemRecord(
          req.auth!,
          String(req.params.itemId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to delete catalog item.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/catalog/:itemId/variants',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createProductVariantSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid product variant payload.' });
        return;
      }
      try {
        const state = await createProductVariantRecord(
          req.auth!,
          String(req.params.itemId),
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create product variant.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/catalog/:itemId/variants/:variantId',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteProductVariantRecord(
          req.auth!,
          String(req.params.itemId),
          String(req.params.variantId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to delete product variant.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.put(
    '/api/workspace/catalog/:itemId/variants/matrix',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = syncProductVariantMatrixSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid product variant matrix payload.' });
        return;
      }
      try {
        const state = await syncProductVariantMatrixRecord(
          req.auth!,
          String(req.params.itemId),
          parsed.data,
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to save variant matrix.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/inventory/warehouses',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createWarehouseSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid warehouse fields.' });
        return;
      }
      try {
        const state = await createWarehouseRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create warehouse.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/inventory/movements',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = stockMovementSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid stock movement payload.' });
        return;
      }
      try {
        const result = await recordStockMovementTransactional(
          req.auth!,
          {
            ...parsed.data,
            movementType: parsed.data.movementType as Exclude<
              StockMovementType,
              'po_receipt' | 'sales_issue'
            >,
          },
          getClientIp(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to record stock movement.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/procurement/purchase-orders',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createPurchaseOrderSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid purchase order payload.' });
        return;
      }
      try {
        const state = await createPurchaseOrderRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        void notifyWorkspaceMembers({
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorName: req.auth!.fullName,
          category: 'system',
          titleFa: 'سفارش خرید جدید ثبت شد',
          titleEn: 'New purchase order created',
          bodyFa: `${req.auth!.fullName} یک سفارش خرید تأمین‌کننده ثبت کرد.`,
          bodyEn: `${req.auth!.fullName} created a supplier purchase order.`,
          linkSection: 'inventory',
        }).catch(() => undefined);
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create purchase order.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/procurement/reorder-po',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          vendorId: z.string().trim().min(1).max(80),
          warehouseId: z.string().trim().min(1).max(80),
          itemIds: z.array(z.string().trim().min(1).max(80)).optional(),
          notes: z.string().max(1500).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid reorder purchase order payload.' });
        return;
      }
      try {
        const state = await createReorderPurchaseOrder(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create reorder purchase order.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/procurement/purchase-orders/:poId/status',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = updatePurchaseOrderStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid purchase order status.' });
        return;
      }
      try {
        const state = await updatePurchaseOrderStatusRecord(
          req.auth!,
          String(req.params.poId),
          parsed.data.status as Extract<
            PurchaseOrderStatus,
            'ordered' | 'cancelled'
          >,
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update purchase order.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/procurement/purchase-orders/:poId/receive',
    requireAuth,
    requirePermission('inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = receivePurchaseOrderSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid goods receipt payload.' });
        return;
      }
      try {
        const result = await receivePurchaseOrderTransactional(
          req.auth!,
          String(req.params.poId),
          parsed.data,
          getClientIp(req),
        );
        void notifyWorkspaceMembers({
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorName: req.auth!.fullName,
          category: 'system',
          titleFa: 'رسید کالای سفارش خرید ثبت شد',
          titleEn: 'Purchase order goods received',
          bodyFa: `${req.auth!.fullName} رسید انبار برای سفارش خرید را ثبت کرد.`,
          bodyEn: `${req.auth!.fullName} received goods against a purchase order.`,
          linkSection: 'inventory',
        }).catch(() => undefined);
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to receive purchase order.';
        res.status(400).json({ error: msg });
      }
    },
  );
}
