import { type FormEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Boxes,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FolderTree,
  Globe,
  Layers,
  Package,
  PackageCheck,
  PackagePlus,
  Percent,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  ShoppingCart,
  Tag,
  Trash2,
  Upload,
  Warehouse as WarehouseIcon,
  X,
} from 'lucide-react';
import { usePaginatedQuery } from '../../hooks/usePaginatedQuery';
import { usePersistedViewMode } from '../../hooks/usePersistedViewMode';
import { downloadCsvRows } from '../../lib/exportCsv';
import {
  currencyInputToUsd,
  formatDate,
  formatMoney,
  formatNumber,
  getTaxRateForPack,
  pickText,
} from '../../lib/format';
import {
  t,
  tPurchaseOrderStatus,
  tStockMovementType,
  translateError,
} from '../../lib/i18n';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type {
  CatalogItem,
  CatalogItemType,
  CsvImportResult,
  Party,
  PurchaseOrder,
  PurchaseOrderStatus,
  StockMovement,
  StockMovementType,
} from '../../types/os';
import { CollapsibleFilterBar } from '../ui/CollapsibleFilterBar';
import { DatePicker } from '../ui/DatePicker';
import { PaginationBar } from '../ui/PaginationBar';
import { ResponsiveDataView } from '../ui/ResponsiveDataView';
import { SearchableSelect } from '../ui/SearchableSelect';
import { ViewModeSwitcher } from '../ui/ViewModeSwitcher';
import { VariantMatrixModal } from '../inventory/VariantMatrixModal';
import { ImageUploadField } from '../ImageUploadField';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { PrintableReportModal } from '../ui/PrintableReportModal';
import { ProductDetailDrawer } from './ProductDetailDrawer';
import type { InventoryTab } from '../../lib/navigation';

type ManualMovementType = Exclude<StockMovementType, 'po_receipt' | 'sales_issue'>;

interface InventoryViewProps {
  activeTab?: InventoryTab;
  onTabChange?: (tab: InventoryTab) => void;
  initialEntityId?: string | null;
  onClearInitialEntity?: () => void;
}

const PILL_INPUT =
  'w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:outline-none focus:bg-white focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]';
const PILL_SELECT =
  'w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:outline-none focus:bg-white focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]';
const ROUNDED_TEXTAREA =
  'w-full px-4 py-2.5 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[18px] focus:outline-none focus:bg-white focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors resize-none dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]';

function usdToCurrencyDisplayNumber(usd: number, currency: string): string {
  const rate = currency === 'IRT' ? 68000 : currency === 'EUR' ? 0.92 : 1;
  const converted = usd * rate;
  if (currency === 'IRT') return String(Math.round(converted));
  return String(Number(converted.toFixed(2)));
}

function parseAttributesInput(raw: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const part of raw.split(',')) {
    const idx = part.indexOf(':');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k && v) result[k] = v;
  }
  return result;
}

export function InventoryView({
  activeTab,
  onTabChange,
  initialEntityId,
  onClearInitialEntity,
}: InventoryViewProps = {}) {
  const {
    state,
    hasPermission,
    actionError,
    clearActionError,
    createCatalogItem,
    updateCatalogItem,
    deleteCatalogItem,
    bulkCatalogAction,
    createCategory,
    updateCategory,
    deleteCategory,
    createProductVariant,
    deleteProductVariant,
    syncProductVariantMatrix,
    createWarehouse,
    recordStockMovement,
    createPurchaseOrder,
    updatePurchaseOrderStatus,
    receivePurchaseOrder,
    createVendorBill,
    restockItem,
    createReorderPo,
    exportCsvResource,
    importCsvResource,
  } = useWorkspace();

  const { locale, calendar, currency, countryPack } = state.config;
  const canWriteInventory = hasPermission('inventory:write');
  const canPayFinance = hasPermission('finance:pay');

  const [localTab] = useState<InventoryTab>('catalog');
  const tab = activeTab ?? localTab;
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [pendingDeleteCategory, setPendingDeleteCategory] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [stockReportOpen, setStockReportOpen] = useState(false);

  useEffect(() => {
    if (!initialEntityId) return;
    onTabChange?.('catalog');
    setSelectedProductId(initialEntityId);
    onClearInitialEntity?.();
  }, [initialEntityId]);

  const selectedProduct = useMemo(
    () =>
      selectedProductId
        ? state.catalog.find((c) => c.id === selectedProductId) ?? null
        : null,
    [selectedProductId, state.catalog],
  );

  // Paginated Queries
  const [catPage, setCatPage] = useState(1);
  const [catPageSize, setCatPageSize] = useState(10);
  const [catDisplayMode, setCatDisplayMode] = usePersistedViewMode('inventory_catalog', 'table');
  const [catQuery, setCatQuery] = useState('');
  const [catTypeFilter, setCatTypeFilter] = useState<'all' | CatalogItemType>('all');
  const [catCategoryFilter, setCatCategoryFilter] = useState<string>('all');
  const [catStockFilter, setCatStockFilter] = useState<'all' | 'low_stock'>('all');

  const [movPage, setMovPage] = useState(1);
  const [movPageSize, setMovPageSize] = useState(10);
  const [movQuery, setMovQuery] = useState('');
  const [movWhFilter, setMovWhFilter] = useState<string>('all');
  const [movTypeFilter, setMovTypeFilter] = useState<'all' | StockMovementType>('all');

  const [poPage, setPoPage] = useState(1);
  const [poPageSize, setPoPageSize] = useState(10);
  const [poQuery, setPoQuery] = useState('');
  const [poStatusFilter, setPoStatusFilter] = useState<'all' | PurchaseOrderStatus>('all');
  const [poWhFilter, setPoWhFilter] = useState<string>('all');

  const catalogQuery = usePaginatedQuery<CatalogItem>({
    resource: 'catalog',
    page: catPage,
    pageSize: catPageSize,
    q: catQuery,
    filters: {
      itemType: catTypeFilter,
      categoryId: catCategoryFilter,
      status: catStockFilter,
    },
    enabled: tab === 'catalog',
    initialItems: state.catalog,
  });

  const movementsQuery = usePaginatedQuery<StockMovement>({
    resource: 'stock_movements',
    page: movPage,
    pageSize: movPageSize,
    q: movQuery,
    filters: {
      warehouseId: movWhFilter,
      movementType: movTypeFilter,
    },
    enabled: tab === 'warehouses',
    initialItems: state.stockMovements,
  });

  const purchaseOrdersQuery = usePaginatedQuery<PurchaseOrder>({
    resource: 'purchase_orders',
    page: poPage,
    pageSize: poPageSize,
    q: poQuery,
    filters: {
      status: poStatusFilter,
      warehouseId: poWhFilter,
    },
    enabled: tab === 'purchaseOrders',
    initialItems: state.purchaseOrders,
  });

  // Lookup Maps
  const categoryMap = useMemo(
    () => new Map(state.categories.map((c) => [c.id, c])),
    [state.categories],
  );
  const warehouseMap = useMemo(
    () => new Map(state.warehouses.map((w) => [w.id, w])),
    [state.warehouses],
  );
  const catalogMap = useMemo(
    () => new Map(state.catalog.map((c) => [c.id, c])),
    [state.catalog],
  );
  const partyMap = useMemo(
    () => new Map(state.parties.map((p) => [p.id, p])),
    [state.parties],
  );

  const defaultWarehouseId = useMemo(
    () => state.warehouses.find((w) => w.isDefault)?.id ?? state.warehouses[0]?.id ?? '',
    [state.warehouses],
  );

  const physicalItems = useMemo(
    () => state.catalog.filter((c) => c.itemType === 'PHYSICAL_PRODUCT'),
    [state.catalog],
  );
  const totalCatalogCount = state.catalogMetrics?.totalCatalogCount ?? state.catalog.length;
  const physicalItemsCount = state.catalogMetrics?.physicalItemsCount ?? physicalItems.length;
  const serviceItemsCount =
    state.catalogMetrics?.serviceItemsCount ?? state.catalog.length - physicalItems.length;

  const catalogStockMetrics = useMemo(() => {
    if (state.catalogMetrics) {
      return {
        availableUnits: state.catalogMetrics.availableUnits,
        reservedUnits: state.catalogMetrics.reservedUnits,
        totalCostValueUsd: state.catalogMetrics.totalCostValueUsd,
      };
    }
    let availableUnits = 0;
    let reservedUnits = 0;
    let totalCostValueUsd = 0;
    for (const item of physicalItems) {
      availableUnits += Math.max(0, item.stockOnHand - item.stockReserved);
      reservedUnits += item.stockReserved;
      totalCostValueUsd += item.stockOnHand * (item.costPriceUsd ?? 0);
    }
    return { availableUnits, reservedUnits, totalCostValueUsd };
  }, [state.catalogMetrics, physicalItems]);

  const lowStockItems = useMemo(
    () =>
      state.catalog.filter(
        (c) => c.trackInventory && c.stockOnHand - c.stockReserved <= c.reorderPoint,
      ),
    [state.catalog],
  );
  const lowStockCount = state.catalogMetrics?.lowStockCount ?? lowStockItems.length;

  // Low-Stock Reorder PO Modal State
  const [reorderModalOpen, setReorderModalOpen] = useState(false);
  const [reorderVendorId, setReorderVendorId] = useState('');
  const [reorderWarehouseId, setReorderWarehouseId] = useState('');
  const [reorderItemIds, setReorderItemIds] = useState<string[]>([]);
  const [reorderNotes, setReorderNotes] = useState('');
  const [reorderBusy, setReorderBusy] = useState(false);

  // Catalog CSV Export / Import State
  const [exportingCsv, setExportingCsv] = useState(false);
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvResult, setCsvResult] = useState<CsvImportResult | null>(null);

  const vendorOptions = useMemo(() => {
    const vendors = state.parties.filter((p) => p.roles.includes('vendor'));
    return vendors.length > 0 ? vendors : state.parties;
  }, [state.parties]);

  const openReorderModal = () => {
    clearActionError();
    setReorderVendorId(vendorOptions[0]?.id ?? '');
    setReorderWarehouseId(defaultWarehouseId);
    setReorderItemIds(lowStockItems.map((i) => i.id));
    setReorderNotes('');
    setReorderModalOpen(true);
  };

  const handleSubmitReorderPo = async (e: FormEvent) => {
    e.preventDefault();
    if (!reorderVendorId || !reorderWarehouseId || reorderItemIds.length === 0) return;
    setReorderBusy(true);
    const ok = await createReorderPo({
      vendorId: reorderVendorId,
      warehouseId: reorderWarehouseId,
      itemIds: reorderItemIds,
      notes: reorderNotes.trim() || undefined,
    });
    setReorderBusy(false);
    if (ok) {
      setReorderModalOpen(false);
      onTabChange?.('purchaseOrders');
    }
  };

  const handleExportCatalogCsv = async () => {
    setExportingCsv(true);
    try {
      const { blob, filename } = await exportCsvResource('catalog');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setExportingCsv(false);
    }
  };

  const handleImportCatalogCsv = async (e: FormEvent) => {
    e.preventDefault();
    if (!csvText.trim()) return;
    setCsvImporting(true);
    try {
      const res = await importCsvResource('catalog', csvText);
      setCsvResult(res);
    } finally {
      setCsvImporting(false);
    }
  };

  const warehouseSummaries = useMemo(() => {
    const serverWhMap = new Map(
      (state.catalogMetrics?.warehouses ?? []).map((w) => [w.warehouseId, w]),
    );
    return state.warehouses.map((wh) => {
      const serverAgg = serverWhMap.get(wh.id);
      if (serverAgg) {
        return {
          warehouse: wh,
          skuCount: serverAgg.skuCount,
          totalUnits: serverAgg.totalUnits,
          totalReserved: serverAgg.totalReserved,
          totalCostValueUsd: serverAgg.totalCostValueUsd,
        };
      }
      const stocks = state.warehouseStocks.filter((s) => s.warehouseId === wh.id);
      const itemSet = new Set(stocks.filter((s) => s.quantityOnHand > 0).map((s) => s.catalogItemId));
      let totalUnits = 0;
      let totalReserved = 0;
      let totalCostValueUsd = 0;
      for (const s of stocks) {
        totalUnits += s.quantityOnHand;
        totalReserved += s.quantityReserved;
        const cat = catalogMap.get(s.catalogItemId);
        if (cat) {
          totalCostValueUsd += s.quantityOnHand * (cat.costPriceUsd ?? 0);
        }
      }
      return {
        warehouse: wh,
        skuCount: itemSet.size,
        totalUnits,
        totalReserved,
        totalCostValueUsd: Number(totalCostValueUsd.toFixed(2)),
      };
    });
  }, [state.warehouses, state.catalogMetrics, state.warehouseStocks, catalogMap]);

  // --- Modal 1: New Catalog Item ---
  const [newItemOpen, setNewItemOpen] = useState(false);
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemType, setItemType] = useState<CatalogItemType>('PHYSICAL_PRODUCT');
  const [costPriceInput, setCostPriceInput] = useState('');
  const [unitPriceInput, setUnitPriceInput] = useState('');
  const [trackInventory, setTrackInventory] = useState(true);
  const [stockOnHand, setStockOnHand] = useState('10');
  const [reorderPoint, setReorderPoint] = useState('3');
  const [itemWarehouseId, setItemWarehouseId] = useState(defaultWarehouseId);
  const [itemImageUrl, setItemImageUrl] = useState('');
  const [creatingItem, setCreatingItem] = useState(false);

  useEffect(() => {
    if (newItemOpen && !itemWarehouseId && defaultWarehouseId) {
      setItemWarehouseId(defaultWarehouseId);
    }
  }, [newItemOpen, itemWarehouseId, defaultWarehouseId]);

  const handleCreateItem = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = itemName.trim();
    if (!sku.trim() || !trimmedName) return;
    setCreatingItem(true);
    const ok = await createCatalogItem({
      sku: sku.trim().toUpperCase(),
      barcode: barcode.trim() || undefined,
      categoryId: categoryId || undefined,
      nameFa: trimmedName,
      nameEn: trimmedName,
      itemType,
      unitPriceUsd: currencyInputToUsd(Math.max(0, Number(unitPriceInput) || 0), currency),
      costPriceUsd: currencyInputToUsd(Math.max(0, Number(costPriceInput) || 0), currency),
      trackInventory: itemType === 'PHYSICAL_PRODUCT' ? trackInventory : false,
      stockOnHand:
        itemType === 'PHYSICAL_PRODUCT' && trackInventory
          ? Math.max(0, Math.floor(Number(stockOnHand) || 0))
          : 0,
      reorderPoint:
        itemType === 'PHYSICAL_PRODUCT' && trackInventory
          ? Math.max(0, Math.floor(Number(reorderPoint) || 0))
          : 0,
      warehouseId: itemWarehouseId || undefined,
      imageUrl: itemImageUrl.trim() || undefined,
    });
    setCreatingItem(false);
    if (ok) {
      setSku('');
      setBarcode('');
      setCategoryId('');
      setItemName('');
      setCostPriceInput('');
      setUnitPriceInput('');
      setStockOnHand('10');
      setReorderPoint('3');
      setItemImageUrl('');
      setNewItemOpen(false);
    }
  };

  // --- Modal 2: Edit Catalog Item ---
  const [editItem, setEditItem] = useState<CatalogItem | null>(null);
  const [editBarcode, setEditBarcode] = useState('');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editCostInput, setEditCostInput] = useState('');
  const [editPriceInput, setEditPriceInput] = useState('');
  const [editReorder, setEditReorder] = useState('0');
  const [editImageUrl, setEditImageUrl] = useState('');
  const [editBusy, setEditBusy] = useState(false);

  const openEditModal = (item: CatalogItem) => {
    clearActionError();
    setEditItem(item);
    setEditBarcode(item.barcode ?? '');
    setEditCategoryId(item.categoryId ?? '');
    setEditCostInput(usdToCurrencyDisplayNumber(item.costPriceUsd ?? 0, currency));
    setEditPriceInput(usdToCurrencyDisplayNumber(item.unitPriceUsd, currency));
    setEditReorder(String(item.reorderPoint));
    setEditImageUrl(item.imageUrl ?? '');
  };

  const handleEditItemSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editItem) return;
    setEditBusy(true);
    const ok = await updateCatalogItem(editItem.id, {
      barcode: editBarcode.trim() || null,
      categoryId: editCategoryId || null,
      costPriceUsd: currencyInputToUsd(Math.max(0, Number(editCostInput) || 0), currency),
      unitPriceUsd: currencyInputToUsd(Math.max(0, Number(editPriceInput) || 0), currency),
      reorderPoint: Math.max(0, Math.floor(Number(editReorder) || 0)),
      imageUrl: editImageUrl.trim() || null,
    });
    setEditBusy(false);
    if (ok) setEditItem(null);
  };

  // --- Modal 3 & Tab: Manage Categories ---
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [catBusy, setCatBusy] = useState(false);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatSlug, setEditCatSlug] = useState('');
  const [editCatBusy, setEditCatBusy] = useState(false);

  const handleCreateCategory = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newCatName.trim();
    if (!trimmed) return;
    setCatBusy(true);
    const ok = await createCategory({
      nameFa: trimmed,
      nameEn: trimmed,
    });
    setCatBusy(false);
    if (ok) {
      setNewCatName('');
    }
  };

  const openEditCategory = (cat: (typeof state.categories)[number]) => {
    clearActionError();
    setEditingCategoryId(cat.id);
    setEditCatName(pickText(cat.name, locale));
    setEditCatSlug(cat.slug);
  };

  const handleUpdateCategorySubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = editCatName.trim();
    if (!editingCategoryId || !trimmed) return;
    setEditCatBusy(true);
    const ok = await updateCategory(editingCategoryId, {
      nameFa: trimmed,
      nameEn: trimmed,
      slug: editCatSlug.trim() || undefined,
    });
    setEditCatBusy(false);
    if (ok) {
      setEditingCategoryId(null);
    }
  };

  // --- Bulk Selection & Actions for Products ---
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [bulkCategoryId, setBulkCategoryId] = useState<string>('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkRestockOpen, setBulkRestockOpen] = useState(false);
  const [bulkRestockQty, setBulkRestockQty] = useState('5');
  const [bulkPriceOpen, setBulkPriceOpen] = useState(false);
  const [bulkPricePercent, setBulkPricePercent] = useState('10');
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);
  const [singleDeleteItem, setSingleDeleteItem] = useState<CatalogItem | null>(null);
  const [singleDeleteBusy, setSingleDeleteBusy] = useState(false);

  // Clear selection when page or filters change
  useEffect(() => {
    setSelectedItemIds([]);
  }, [catPage, catPageSize, catQuery, catTypeFilter, catCategoryFilter, catStockFilter]);

  const pageItemIds = useMemo(
    () => catalogQuery.items.map((i) => i.id),
    [catalogQuery.items],
  );
  const allPageSelected =
    pageItemIds.length > 0 && pageItemIds.every((id) => selectedItemIds.includes(id));
  const somePageSelected =
    pageItemIds.some((id) => selectedItemIds.includes(id)) && !allPageSelected;

  const toggleSelectAllOnPage = () => {
    if (allPageSelected) {
      setSelectedItemIds([]);
    } else {
      setSelectedItemIds(pageItemIds);
    }
  };

  const toggleSelectItem = (itemId: string) => {
    setSelectedItemIds((prev) =>
      prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [...prev, itemId],
    );
  };

  const handleBulkAssignCategory = async () => {
    if (selectedItemIds.length === 0) return;
    setBulkBusy(true);
    const ok = await bulkCatalogAction({
      itemIds: selectedItemIds,
      action: 'assign_category',
      categoryId: bulkCategoryId || null,
    });
    setBulkBusy(false);
    if (ok) {
      setSelectedItemIds([]);
      setBulkCategoryId('');
    }
  };

  const handleBulkPublishToggle = async (isPublished: boolean) => {
    if (selectedItemIds.length === 0) return;
    setBulkBusy(true);
    const ok = await bulkCatalogAction({
      itemIds: selectedItemIds,
      action: 'set_published',
      isPublished,
    });
    setBulkBusy(false);
    if (ok) setSelectedItemIds([]);
  };

  const handleBulkRestockSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const qty = Math.max(1, Math.floor(Number(bulkRestockQty) || 0));
    if (selectedItemIds.length === 0 || qty < 1) return;
    setBulkBusy(true);
    const ok = await bulkCatalogAction({
      itemIds: selectedItemIds,
      action: 'restock',
      amount: qty,
    });
    setBulkBusy(false);
    if (ok) {
      setBulkRestockOpen(false);
      setSelectedItemIds([]);
    }
  };

  const handleBulkPriceSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const pct = Number(bulkPricePercent);
    if (selectedItemIds.length === 0 || !Number.isFinite(pct) || pct === 0) return;
    setBulkBusy(true);
    const ok = await bulkCatalogAction({
      itemIds: selectedItemIds,
      action: 'adjust_price_percent',
      percent: pct,
    });
    setBulkBusy(false);
    if (ok) {
      setBulkPriceOpen(false);
      setSelectedItemIds([]);
    }
  };

  const handleBulkDeleteConfirm = async () => {
    if (selectedItemIds.length === 0) return;
    setBulkBusy(true);
    const ok = await bulkCatalogAction({
      itemIds: selectedItemIds,
      action: 'delete',
    });
    setBulkBusy(false);
    if (ok) {
      setBulkDeleteConfirmOpen(false);
      setSelectedItemIds([]);
    }
  };

  const handleSingleDeleteConfirm = async () => {
    if (!singleDeleteItem) return;
    setSingleDeleteBusy(true);
    const ok = await deleteCatalogItem(singleDeleteItem.id);
    setSingleDeleteBusy(false);
    if (ok) {
      setSingleDeleteItem(null);
      setSelectedItemIds((prev) => prev.filter((id) => id !== singleDeleteItem.id));
    }
  };

  // --- Modal 4: Product Variants Matrix Manager ---
  const [variantItemId, setVariantItemId] = useState<string | null>(null);
  const variantItem = useMemo(
    () =>
      variantItemId
        ? catalogQuery.items.find((c) => c.id === variantItemId) ??
          state.catalog.find((c) => c.id === variantItemId) ??
          null
        : null,
    [variantItemId, catalogQuery.items, state.catalog],
  );

  const openVariantModal = (item: CatalogItem) => {
    clearActionError();
    setVariantItemId(item.id);
  };

  // --- Modal 5: New Warehouse ---
  const [whModalOpen, setWhModalOpen] = useState(false);
  const [whCode, setWhCode] = useState('');
  const [whName, setWhName] = useState('');
  const [whCity, setWhCity] = useState('');
  const [whAddress, setWhAddress] = useState('');
  const [whIsDefault, setWhIsDefault] = useState(false);
  const [whBusy, setWhBusy] = useState(false);

  const handleCreateWarehouse = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = whName.trim();
    if (!whCode.trim() || !trimmedName) return;
    const defaultCity = locale === 'fa' ? 'تهران' : 'New York';
    const trimmedCity = whCity.trim() || defaultCity;
    setWhBusy(true);
    const ok = await createWarehouse({
      code: whCode.trim().toUpperCase(),
      nameFa: trimmedName,
      nameEn: trimmedName,
      cityFa: trimmedCity,
      cityEn: trimmedCity,
      address: whAddress.trim() || undefined,
      isDefault: whIsDefault,
    });
    setWhBusy(false);
    if (ok) {
      setWhCode('');
      setWhName('');
      setWhCity('');
      setWhAddress('');
      setWhIsDefault(false);
      setWhModalOpen(false);
    }
  };

  // --- Modal 6: Record Stock Movement ---
  const [movModalOpen, setMovModalOpen] = useState(false);
  const [movType, setMovType] = useState<ManualMovementType>('transfer');
  const [movAdjDirection, setMovAdjDirection] = useState<'add' | 'remove'>('add');
  const [movItemId, setMovItemId] = useState('');
  const [movSelectedItem, setMovSelectedItem] = useState<CatalogItem | undefined>(undefined);
  const [movVariantId, setMovVariantId] = useState('');
  const [movFromWhId, setMovFromWhId] = useState('');
  const [movToWhId, setMovToWhId] = useState('');
  const [movQty, setMovQty] = useState('1');
  const [movNote, setMovNote] = useState('');
  const [movBusy, setMovBusy] = useState(false);

  const openMovementModal = (presetWhId?: string) => {
    clearActionError();
    const firstWh = presetWhId || defaultWarehouseId;
    const secondWh = state.warehouses.find((w) => w.id !== firstWh)?.id ?? '';
    setMovType(secondWh ? 'transfer' : 'receipt');
    setMovAdjDirection('add');
    setMovItemId('');
    setMovSelectedItem(undefined);
    setMovVariantId('');
    setMovFromWhId(firstWh);
    setMovToWhId(secondWh || firstWh);
    setMovQty('1');
    setMovNote('');
    setMovModalOpen(true);
  };

  const handleRecordMovement = async (e: FormEvent) => {
    e.preventDefault();
    const qtyNum = Math.max(1, Math.floor(Number(movQty) || 0));
    if (!movItemId || qtyNum <= 0) return;

    const fromId =
      movType === 'transfer' || movType === 'issue' || (movType === 'adjustment' && movAdjDirection === 'remove')
        ? movFromWhId || null
        : null;
    const toId =
      movType === 'transfer' || movType === 'receipt' || (movType === 'adjustment' && movAdjDirection === 'add')
        ? movToWhId || null
        : null;

    setMovBusy(true);
    const ok = await recordStockMovement({
      movementType: movType,
      catalogItemId: movItemId,
      variantId: movVariantId || null,
      fromWarehouseId: fromId,
      toWarehouseId: toId,
      quantity: qtyNum,
      note: movNote.trim() || undefined,
    });
    setMovBusy(false);
    if (ok) setMovModalOpen(false);
  };

  // --- Modal 7: New Purchase Order ---
  const [poModalOpen, setPoModalOpen] = useState(false);
  const [poVendorId, setPoVendorId] = useState('');
  const [poVendorLabel, setPoVendorLabel] = useState('');
  const [poWarehouseId, setPoWarehouseId] = useState(defaultWarehouseId);
  const [poExpectedDate, setPoExpectedDate] = useState('');
  const [poNotes, setPoNotes] = useState('');
  const [poMarkOrdered, setPoMarkOrdered] = useState(true);
  const [poLines, setPoLines] = useState<
    Array<{
      itemId: string;
      itemLabel: string;
      variantId: string;
      description: string;
      orderedQty: string;
      unitCostInput: string;
    }>
  >([{ itemId: '', itemLabel: '', variantId: '', description: '', orderedQty: '5', unitCostInput: '' }]);
  const [poBusy, setPoBusy] = useState(false);

  useEffect(() => {
    if (poModalOpen && !poWarehouseId && defaultWarehouseId) {
      setPoWarehouseId(defaultWarehouseId);
    }
  }, [poModalOpen, poWarehouseId, defaultWarehouseId]);

  const poPreview = useMemo(() => {
    const taxRate = getTaxRateForPack(countryPack);
    const subUsd = poLines.reduce((sum, l) => {
      const qty = Math.max(0, Math.floor(Number(l.orderedQty) || 0));
      const unitUsd = currencyInputToUsd(Math.max(0, Number(l.unitCostInput) || 0), currency);
      return sum + qty * unitUsd;
    }, 0);
    const taxUsd = subUsd * taxRate;
    return {
      subtotalUsd: Number(subUsd.toFixed(2)),
      taxRate,
      taxUsd: Number(taxUsd.toFixed(2)),
      totalUsd: Number((subUsd + taxUsd).toFixed(2)),
    };
  }, [poLines, countryPack, currency]);

  const handleCreatePoSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!poVendorId || !poWarehouseId) return;
    const validLines = poLines
      .filter((l) => l.itemId && (Number(l.orderedQty) || 0) >= 1)
      .map((l) => ({
        itemId: l.itemId,
        variantId: l.variantId || undefined,
        description: l.description.trim() || undefined,
        orderedQty: Math.max(1, Math.floor(Number(l.orderedQty) || 1)),
        unitCostUsd: currencyInputToUsd(Math.max(0, Number(l.unitCostInput) || 0), currency),
      }));
    if (validLines.length === 0) return;

    setPoBusy(true);
    const ok = await createPurchaseOrder({
      vendorId: poVendorId,
      warehouseId: poWarehouseId,
      lines: validLines,
      expectedDate: poExpectedDate || undefined,
      notes: poNotes.trim() || undefined,
      markOrdered: poMarkOrdered,
    });
    setPoBusy(false);
    if (ok) {
      setPoVendorId('');
      setPoVendorLabel('');
      setPoExpectedDate('');
      setPoNotes('');
      setPoLines([{ itemId: '', itemLabel: '', variantId: '', description: '', orderedQty: '5', unitCostInput: '' }]);
      setPoModalOpen(false);
    }
  };

  // --- Modal 8: Receive Purchase Order Goods ---
  const [receiveTargetPo, setReceiveTargetPo] = useState<PurchaseOrder | null>(null);
  const [receiveQtyMap, setReceiveQtyMap] = useState<Record<string, string>>({});
  const [receiveNote, setReceiveNote] = useState('');
  const [receiveBusy, setReceiveBusy] = useState(false);

  const openReceivePoModal = (po: PurchaseOrder) => {
    clearActionError();
    const init: Record<string, string> = {};
    for (const line of po.lines) {
      const rem = Math.max(0, line.orderedQty - line.receivedQty);
      init[`${line.itemId}:${line.variantId ?? ''}`] = String(rem);
    }
    setReceiveQtyMap(init);
    setReceiveNote('');
    setReceiveTargetPo(po);
  };

  const handleReceivePoSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!receiveTargetPo) return;
    const quantities = receiveTargetPo.lines.map((line) => {
      const key = `${line.itemId}:${line.variantId ?? ''}`;
      return {
        itemId: line.itemId,
        variantId: line.variantId,
        receiveQty: Math.max(0, Math.floor(Number(receiveQtyMap[key]) || 0)),
      };
    });
    setReceiveBusy(true);
    const ok = await receivePurchaseOrder(receiveTargetPo.id, {
      quantities,
      note: receiveNote.trim() || undefined,
    });
    setReceiveBusy(false);
    if (ok) setReceiveTargetPo(null);
  };

  return (
    <div className="space-y-6">
      {/* Operational Summary & Contextual Sub-section Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-[20px] font-semibold text-[#1d1d1f] tracking-tight dark:text-[#f5f5f7]">
            {t(
              locale,
              tab === 'catalog'
                ? 'invTabCatalog'
                : tab === 'categories'
                  ? 'invTabCategories'
                  : tab === 'warehouses'
                    ? 'invTabWarehouses'
                    : 'invTabPurchaseOrders',
            )}
          </h2>
          <div className="text-[12.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
            {formatNumber(totalCatalogCount, locale)} {t(locale, 'itemsSummary')} ·{' '}
            {formatNumber(state.categories.length, locale)} {t(locale, 'invTabCategories')} ·{' '}
            {formatNumber(state.warehouses.length, locale)} {t(locale, 'invWarehousesCountLabel')} ·{' '}
            <span className={lowStockCount > 0 ? 'text-amber-700 font-medium dark:text-amber-400' : ''}>
              {formatNumber(lowStockCount, locale)} {t(locale, 'lowStockAlert')}
            </span>
          </div>
        </div>

        {/* Tab-Contextual Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {tab === 'catalog' && (
            <button
              type="button"
              disabled={exportingCsv}
              onClick={() => void handleExportCatalogCsv()}
              title={t(locale, 'csvExportBtn')}
              aria-label={t(locale, 'csvExportBtn')}
              className="inline-flex items-center justify-center w-9 h-9 text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] disabled:opacity-50 transition-colors dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366]"
            >
              <Download className="h-4 w-4" />
            </button>
          )}
          {canWriteInventory && tab === 'catalog' && (
            <>
              <button
                type="button"
                onClick={() => {
                  clearActionError();
                  setCsvResult(null);
                  setCsvModalOpen(true);
                }}
                title={t(locale, 'csvImportBtn')}
                aria-label={t(locale, 'csvImportBtn')}
                className="inline-flex items-center justify-center w-9 h-9 text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] transition-colors dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366]"
              >
                <Upload className="h-4 w-4" />
              </button>
              {lowStockCount > 0 && lowStockItems.length > 0 && (
                <button
                  type="button"
                  onClick={openReorderModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[12.5px] font-medium text-amber-900 bg-amber-100 border border-amber-300 rounded-full hover:bg-amber-200 transition-colors whitespace-nowrap dark:text-amber-300 dark:bg-amber-500/20 dark:border-amber-500/30"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>
                    {t(locale, 'invReorderPoBtn')} ({formatNumber(lowStockCount, locale)})
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  clearActionError();
                  if (onTabChange) {
                    onTabChange('categories');
                  } else {
                    setCatModalOpen(true);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] transition-colors whitespace-nowrap dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366]"
              >
                <FolderTree className="h-3.5 w-3.5" />
                <span>{t(locale, 'invManageCategoriesBtn')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  clearActionError();
                  setNewItemOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] transition-all whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                <span>{t(locale, 'newCatalogItem')}</span>
              </button>
            </>
          )}

          {tab === 'categories' && onTabChange && (
            <button
              type="button"
              onClick={() => onTabChange('catalog')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] transition-colors whitespace-nowrap dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366]"
            >
              <Package className="h-3.5 w-3.5" />
              <span>{t(locale, 'invTabCatalog')}</span>
            </button>
          )}

          {canWriteInventory && tab === 'warehouses' && (
              <>
                <button
                  type="button"
                  onClick={() => openMovementModal()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] transition-colors whitespace-nowrap dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366]"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  <span>{t(locale, 'invRecordMovementBtn')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearActionError();
                    setWhModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] transition-all whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" />
                  <span>{t(locale, 'invNewWarehouseBtn')}</span>
                </button>
              </>
            )}

          {canWriteInventory && tab === 'purchaseOrders' && (
            <button
              type="button"
              onClick={() => {
                clearActionError();
                setPoModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] transition-all whitespace-nowrap"
            >
              <ShoppingCart className="h-4 w-4" />
              <span>{t(locale, 'invNewPoBtn')}</span>
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <div className="p-3.5 text-[13px] text-rose-700 bg-rose-50 border border-rose-200 rounded-[14px] dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30">
          {translateError(locale, actionError)}
        </div>
      )}

      {/* ==================== TAB 1: CATALOG, CATEGORIES & VARIANTS ==================== */}
      {tab === 'catalog' && (
        <div className="space-y-6">
          {/* Executive Inventory & Catalog KPI Summary Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-3.5 sm:p-4 flex flex-col justify-between gap-1.5 sm:gap-2 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
              <div className="flex items-center justify-between text-[#6e6e73] dark:text-[#a1a1a6]">
                <span className="text-[11.5px] sm:text-[12px] font-medium truncate">{t(locale, 'invKpiTotalCatalog')}</span>
                <Package className="w-4 h-4 text-[#0071e3] shrink-0 dark:text-[#2997ff]" />
              </div>
              <div className="font-display text-[20px] sm:text-[24px] font-semibold text-[#1d1d1f] tabular-nums truncate dark:text-[#f5f5f7]">
                {formatNumber(totalCatalogCount, locale)}
              </div>
              <div className="text-[11px] sm:text-[11.5px] text-[#6e6e73] tabular-nums truncate dark:text-[#a1a1a6]">
                {formatNumber(physicalItemsCount, locale)} · {formatNumber(serviceItemsCount, locale)} ({t(locale, 'invKpiPhysicalVsService')})
              </div>
            </div>

            <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-3.5 sm:p-4 flex flex-col justify-between gap-1.5 sm:gap-2 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
              <div className="flex items-center justify-between text-[#6e6e73] dark:text-[#a1a1a6]">
                <span className="text-[11.5px] sm:text-[12px] font-medium truncate">{t(locale, 'invKpiAvailableUnits')}</span>
                <WarehouseIcon className="w-4 h-4 text-emerald-600 shrink-0 dark:text-emerald-400" />
              </div>
              <div className="font-display text-[20px] sm:text-[24px] font-semibold text-[#1d1d1f] tabular-nums truncate dark:text-[#f5f5f7]">
                {formatNumber(catalogStockMetrics.availableUnits, locale)}
              </div>
              <div className="text-[11px] sm:text-[11.5px] text-[#6e6e73] tabular-nums truncate dark:text-[#a1a1a6]">
                {t(locale, 'invKpiReservedUnits')}: {formatNumber(catalogStockMetrics.reservedUnits, locale)}
              </div>
            </div>

            <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-3.5 sm:p-4 flex flex-col justify-between gap-1.5 sm:gap-2 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
              <div className="flex items-center justify-between text-[#6e6e73] dark:text-[#a1a1a6]">
                <span className="text-[11.5px] sm:text-[12px] font-medium truncate">{t(locale, 'invKpiStockCostValue')}</span>
                <Layers className="w-4 h-4 text-indigo-600 shrink-0 dark:text-indigo-400" />
              </div>
              <div className="font-display text-[18px] sm:text-[22px] font-semibold text-[#1d1d1f] tabular-nums truncate dark:text-[#f5f5f7]">
                {formatMoney(catalogStockMetrics.totalCostValueUsd, currency, locale)}
              </div>
              <div className="text-[11px] sm:text-[11.5px] text-[#6e6e73] tabular-nums truncate dark:text-[#a1a1a6]">
                {formatNumber(state.warehouses.length, locale)} · {t(locale, 'invKpiAcrossWarehouses')}
              </div>
            </div>

            <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-3.5 sm:p-4 flex flex-col justify-between gap-1.5 sm:gap-2 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
              <div className="flex items-center justify-between text-[#6e6e73] dark:text-[#a1a1a6]">
                <span className="text-[11.5px] sm:text-[12px] font-medium truncate">{t(locale, 'invKpiLowStockStatus')}</span>
                <AlertTriangle
                  className={`w-4 h-4 shrink-0 ${lowStockCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}
                />
              </div>
              <div
                className={`font-display text-[20px] sm:text-[24px] font-semibold tabular-nums truncate ${
                  lowStockCount > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {formatNumber(lowStockCount, locale)}
              </div>
              <div className="text-[11px] sm:text-[11.5px] text-[#6e6e73] truncate dark:text-[#a1a1a6]">
                {lowStockCount > 0 ? t(locale, 'invKpiNeedsReorder') : t(locale, 'healthyStock')}
              </div>
            </div>
          </section>

          {/* Unified Catalog & Multi-Warehouse Stock Table */}
          <section className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <CollapsibleFilterBar
              locale={locale}
              className="px-4 py-3 border-b border-[#e5e5ea] bg-[#fbfbfd] dark:border-[#2c2c2e] dark:bg-[#161618]"
              searchValue={catQuery}
              onSearchChange={(val) => {
                setCatQuery(val);
                setCatPage(1);
              }}
              searchPlaceholder={t(locale, 'invSearchCatalogPh')}
              activeFilterCount={
                (catStockFilter !== 'all' ? 1 : 0) +
                (catCategoryFilter !== 'all' ? 1 : 0) +
                (catTypeFilter !== 'all' ? 1 : 0)
              }
              onResetFilters={() => {
                setCatStockFilter('all');
                setCatCategoryFilter('all');
                setCatTypeFilter('all');
                setCatPage(1);
              }}
              endActions={
                <>
                  <div className="hidden md:inline-flex">
                    <ViewModeSwitcher
                      value={catDisplayMode}
                      onChange={setCatDisplayMode}
                      locale={locale}
                    />
                  </div>

                  <button
                    type="button"
                    disabled={catalogQuery.items.length === 0}
                    onClick={() => {
                      const isFa = locale === 'fa';
                      downloadCsvRows(
                        'brandyar-catalog',
                        isFa
                          ? ['کد کالا (SKU)', 'نام کالا', 'دسته‌بندی', 'نوع', 'قیمت فروش', 'قیمت تمام‌شده', 'موجودی کل', 'رزرو', 'قابل فروش', 'وضعیت فروشگاه']
                          : ['SKU', 'Product Name', 'Category', 'Type', 'Selling Price', 'Cost Price', 'On Hand', 'Reserved', 'Available', 'Storefront'],
                        catalogQuery.items.map((item) => {
                          const cat = item.categoryId ? categoryMap.get(item.categoryId) : undefined;
                          const available = item.stockOnHand - item.stockReserved;
                          return [
                            item.sku,
                            pickText(item.name, locale),
                            cat ? pickText(cat.name, locale) : '',
                            item.itemType === 'PHYSICAL_PRODUCT'
                              ? t(locale, 'physicalProduct')
                              : t(locale, 'serviceItem'),
                            formatMoney(item.unitPriceUsd, currency, locale),
                            (item.costPriceUsd ?? 0) > 0
                              ? formatMoney(item.costPriceUsd ?? 0, currency, locale)
                              : '',
                            item.trackInventory ? item.stockOnHand : '',
                            item.trackInventory ? item.stockReserved : '',
                            item.trackInventory ? available : '',
                            item.isPublished !== false
                              ? t(locale, 'invStoreStatusPublished')
                              : t(locale, 'invStoreStatusHidden'),
                          ];
                        }),
                      );
                    }}
                    title={locale === 'fa' ? 'خروجی اکسل (CSV) لیست فعلی' : 'Export current list to CSV'}
                    aria-label={locale === 'fa' ? 'خروجی اکسل (CSV) لیست فعلی' : 'Export current list to CSV'}
                    className="inline-flex items-center justify-center w-10 h-10 md:w-9 md:h-9 rounded-full bg-white border border-[#d2d2d7] hover:border-[#86868b] text-[#1d1d1f] disabled:opacity-40 transition-colors dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366] dark:text-[#f5f5f7]"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setStockReportOpen(true)}
                    title={locale === 'fa' ? 'گزارش چاپی و ارزش موجودی انبار' : 'Print Stock Valuation Report'}
                    aria-label={locale === 'fa' ? 'گزارش چاپی و ارزش موجودی انبار' : 'Print Stock Valuation Report'}
                    className="inline-flex items-center justify-center gap-1.5 h-10 md:h-9 px-3 rounded-full bg-white border border-[#d2d2d7] hover:border-[#86868b] text-[12px] font-medium text-[#1d1d1f] transition-colors whitespace-nowrap dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366] dark:text-[#f5f5f7]"
                  >
                    <Printer className="w-3.5 h-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                    <span className="hidden sm:inline">
                      {locale === 'fa' ? 'گزارش موجودی' : 'Stock Report'}
                    </span>
                  </button>
                </>
              }
            >
              <div className="inline-flex items-center p-0.5 bg-[#f5f5f7] rounded-full border border-[#d2d2d7]/60 dark:bg-[#2c2c2e] dark:border-[#38383a]/60">
                <button
                  type="button"
                  onClick={() => {
                    setCatStockFilter('all');
                    setCatPage(1);
                  }}
                  className={`px-3 py-1 text-[12px] font-medium rounded-full transition-colors whitespace-nowrap ${
                    catStockFilter === 'all'
                      ? 'bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                      : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                  }`}
                >
                  {t(locale, 'invFilterAllStock')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCatStockFilter('low_stock');
                    setCatPage(1);
                  }}
                  className={`px-3 py-1 text-[12px] font-medium rounded-full transition-colors whitespace-nowrap ${
                    catStockFilter === 'low_stock'
                      ? 'bg-white text-amber-700 shadow-xs dark:bg-[#1c1c1e] dark:text-amber-400'
                      : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                  }`}
                >
                  {t(locale, 'invFilterLowStockOnly')}
                </button>
              </div>

              <select
                value={catCategoryFilter}
                onChange={(e) => {
                  setCatCategoryFilter(e.target.value);
                  setCatPage(1);
                }}
                className="h-9 rounded-full bg-white border border-[#d2d2d7] ps-3.5 pe-7 text-[12.5px] text-[#1d1d1f] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
              >
                <option value="all">{t(locale, 'invAllCategoriesOption')}</option>
                <option value="uncategorized">
                  {t(locale, 'invUncategorizedFilterOption')}
                </option>
                {state.categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {pickText(cat.name, locale)}
                  </option>
                ))}
              </select>

              <select
                value={catTypeFilter}
                onChange={(e) => {
                  setCatTypeFilter(e.target.value as 'all' | CatalogItemType);
                  setCatPage(1);
                }}
                className="h-9 rounded-full bg-white border border-[#d2d2d7] ps-3.5 pe-7 text-[12.5px] text-[#1d1d1f] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
              >
                <option value="all">{t(locale, 'all')}</option>
                <option value="PHYSICAL_PRODUCT">{t(locale, 'physicalProduct')}</option>
                <option value="SERVICE">{t(locale, 'serviceItem')}</option>
              </select>
            </CollapsibleFilterBar>

            {/* Bulk Actions Toolbar (shown when 1+ rows are selected) */}
            {canWriteInventory && selectedItemIds.length > 0 && (
              <div className="px-4 py-2.5 border-b border-[#0071e3]/20 bg-[#0071e3]/[0.06] flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center justify-center min-w-[24px] h-6 px-2 rounded-full bg-[#0071e3] text-white text-[12px] font-semibold tabular-nums">
                    {formatNumber(selectedItemIds.length, locale)}
                  </span>
                  <span className="text-[12.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {t(locale, 'invBulkSelectedCount')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedItemIds([])}
                    className="text-[12px] text-[#6e6e73] hover:text-[#1d1d1f] underline underline-offset-2 ms-1 dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                  >
                    {t(locale, 'invBulkClearSelection')}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {/* Bulk Category Assign */}
                  <div className="inline-flex items-center gap-1 bg-white border border-[#d2d2d7] rounded-full p-0.5 ps-2.5 dark:bg-[#1c1c1e] dark:border-[#38383a]">
                    <Tag className="w-3.5 h-3.5 text-[#6e6e73] shrink-0 dark:text-[#a1a1a6]" />
                    <select
                      value={bulkCategoryId}
                      onChange={(e) => setBulkCategoryId(e.target.value)}
                      disabled={bulkBusy}
                      className="h-7 bg-transparent text-[12px] text-[#1d1d1f] focus:outline-none max-w-[150px] dark:text-[#f5f5f7]"
                    >
                      <option value="">{t(locale, 'invNoCategoryOption')}</option>
                      {state.categories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {pickText(cat.name, locale)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => void handleBulkAssignCategory()}
                      className="h-7 px-2.5 rounded-full bg-[#1d1d1f] hover:bg-[#333336] text-white text-[11.5px] font-medium disabled:opacity-50 transition-colors dark:bg-[#f5f5f7] dark:hover:bg-white dark:text-[#1d1d1f]"
                    >
                      {t(locale, 'invBulkApplyCategory')}
                    </button>
                  </div>

                  {/* Bulk Restock */}
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => {
                      clearActionError();
                      setBulkRestockQty('5');
                      setBulkRestockOpen(true);
                    }}
                    className="h-8 px-3 rounded-full bg-white border border-[#d2d2d7] hover:border-[#86868b] text-[12px] font-medium text-[#1d1d1f] inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366] dark:text-[#f5f5f7]"
                  >
                    <PackagePlus className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>{t(locale, 'invBulkRestock')}</span>
                  </button>

                  {/* Bulk Price % */}
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => {
                      clearActionError();
                      setBulkPricePercent('10');
                      setBulkPriceOpen(true);
                    }}
                    className="h-8 px-3 rounded-full bg-white border border-[#d2d2d7] hover:border-[#86868b] text-[12px] font-medium text-[#1d1d1f] inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366] dark:text-[#f5f5f7]"
                  >
                    <Percent className="w-3.5 h-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                    <span>{t(locale, 'invBulkPriceAdjust')}</span>
                  </button>

                  {/* Bulk Publish / Hide on Storefront */}
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => void handleBulkPublishToggle(true)}
                    title={t(locale, 'invBulkPublish')}
                    className="h-8 px-3 rounded-full bg-white border border-[#d2d2d7] hover:border-emerald-400 text-[12px] font-medium text-emerald-700 inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-emerald-400"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{t(locale, 'invBulkPublish')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => void handleBulkPublishToggle(false)}
                    title={t(locale, 'invBulkHide')}
                    className="h-8 px-3 rounded-full bg-white border border-[#d2d2d7] hover:border-[#86868b] text-[12px] font-medium text-[#424245] inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366] dark:text-[#d1d1d6]"
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{t(locale, 'invBulkHide')}</span>
                  </button>

                  {/* Bulk Delete */}
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => {
                      clearActionError();
                      setBulkDeleteConfirmOpen(true);
                    }}
                    title={t(locale, 'invBulkDelete')}
                    className="h-8 px-3 rounded-full bg-rose-50 border border-rose-200 hover:bg-rose-100 text-[12px] font-medium text-rose-700 inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors dark:bg-rose-500/15 dark:border-rose-500/30 dark:hover:bg-rose-500/25 dark:text-rose-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{t(locale, 'invBulkDelete')}</span>
                  </button>
                </div>
              </div>
            )}

            {catalogQuery.items.length === 0 ? (
              <div className="px-6 py-12 text-center text-[13px] text-[#86868b] dark:text-[#8e8e93]">
                {t(locale, 'noResults')}
              </div>
            ) : (
              <>
                <div
                  className={
                    catDisplayMode === 'cards'
                      ? 'p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 bg-[#fbfbfd]/50 dark:bg-[#161618]'
                      : 'p-3 grid grid-cols-1 gap-3 bg-[#fbfbfd]/50 dark:bg-[#161618] md:hidden'
                  }
                >
                  {catalogQuery.items.map((item) => {
                    const available = item.stockOnHand - item.stockReserved;
                    const isLow = item.trackInventory && available <= item.reorderPoint;
                    const cat = item.categoryId ? categoryMap.get(item.categoryId) : undefined;
                    const isPublished = item.isPublished !== false;
                    const isSelected = selectedItemIds.includes(item.id);
                    const variantCount = item.variants?.length ?? 0;

                    const itemWhStocks = (
                      item.warehouseStocks ??
                      state.warehouseStocks.filter((s) => s.catalogItemId === item.id)
                    ).filter((s) => s.quantityOnHand > 0);
                    const whQtyByWh = new Map<string, number>();
                    for (const st of itemWhStocks) {
                      whQtyByWh.set(
                        st.warehouseId,
                        (whQtyByWh.get(st.warehouseId) ?? 0) + st.quantityOnHand,
                      );
                    }
                    const whDistSummary =
                      whQtyByWh.size > 0
                        ? Array.from(whQtyByWh.entries())
                            .map(([whId, qty]) => {
                              const w = warehouseMap.get(whId);
                              return `${w ? w.code : whId}: ${formatNumber(qty, locale)}`;
                            })
                            .join(' · ')
                        : '';

                    return (
                      <div
                        key={item.id}
                        className={`rounded-[16px] border p-4 bg-white transition-all flex flex-col justify-between gap-3 dark:bg-[#1c1c1e] ${
                          isSelected
                            ? 'border-[#0071e3] ring-2 ring-[#0071e3]/15 bg-[#0071e3]/[0.02]'
                            : 'border-[#e5e5ea] hover:border-[#c7c7cc] hover:shadow-[0_4px_16px_rgba(0,0,0,0.04)] dark:border-[#2c2c2e]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex items-start gap-2.5 min-w-0 flex-1">
                            {canWriteInventory && (
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleSelectItem(item.id)}
                                aria-label={pickText(item.name, locale)}
                                className="mt-1 w-4 h-4 rounded border-[#d2d2d7] accent-[#0071e3] cursor-pointer shrink-0 dark:border-[#38383a]"
                              />
                            )}
                            {item.imageUrl ? (
                              <img
                                src={item.imageUrl}
                                alt={pickText(item.name, locale)}
                                className="w-11 h-11 rounded-xl object-cover border border-[#e5e5ea] bg-[#f5f5f7] shrink-0 dark:border-[#2c2c2e] dark:bg-[#2c2c2e]"
                                loading="lazy"
                              />
                            ) : (
                              <div className="w-11 h-11 rounded-xl border border-[#e5e5ea] bg-[#f5f5f7] text-[#86868b] flex items-center justify-center shrink-0 dark:border-[#2c2c2e] dark:bg-[#2c2c2e] dark:text-[#8e8e93]">
                                <Package className="w-5 h-5" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <button
                                type="button"
                                onClick={() => setSelectedProductId(item.id)}
                                className="font-semibold text-[14px] text-[#1d1d1f] hover:text-[#0066cc] transition-colors truncate block max-w-full text-start dark:text-[#f5f5f7] dark:hover:text-[#2997ff]"
                              >
                                {pickText(item.name, locale)}
                              </button>
                              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                                <span className="font-mono text-[#424245] dark:text-[#d1d1d6]">{item.sku}</span>
                                <span>
                                  {item.itemType === 'PHYSICAL_PRODUCT'
                                    ? t(locale, 'physicalProduct')
                                    : t(locale, 'serviceItem')}
                                </span>
                                {cat && (
                                  <span className="text-[#1d1d1f] font-medium dark:text-[#f5f5f7]">
                                    · {pickText(cat.name, locale)}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={!canWriteInventory}
                            onClick={() =>
                              void updateCatalogItem(item.id, {
                                isPublished: !isPublished,
                              })
                            }
                            title={
                              isPublished
                                ? t(locale, 'invStoreStatusPublished')
                                : t(locale, 'invStoreStatusHidden')
                            }
                            aria-label={t(locale, 'invToggleStoreVisibilityTooltip')}
                            className={`inline-flex items-center justify-center w-8 h-8 rounded-full border shrink-0 transition-colors ${
                              isPublished
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30 dark:hover:bg-emerald-500/25'
                                : 'bg-[#f5f5f7] text-[#86868b] border-[#e5e5ea] hover:bg-[#e8e8ed] dark:bg-[#2c2c2e] dark:text-[#8e8e93] dark:border-[#2c2c2e] dark:hover:bg-[#3a3a3c]'
                            } disabled:opacity-60`}
                          >
                            {isPublished ? (
                              <Globe className="w-3.5 h-3.5" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-3 pt-2.5 border-t border-[#f2f2f5] tabular-nums dark:border-[#2c2c2e]">
                          <div>
                            <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                              {t(locale, 'invColPricing')}
                            </div>
                            <div className="font-mono font-semibold text-[14px] text-[#1d1d1f] mt-0.5 dark:text-[#f5f5f7]">
                              {formatMoney(item.unitPriceUsd, currency, locale)}
                            </div>
                            {(item.costPriceUsd ?? 0) > 0 && (
                              <div className="text-[11px] text-[#86868b] font-mono dark:text-[#8e8e93]">
                                {t(locale, 'invCostPrefix')}{' '}
                                {formatMoney(item.costPriceUsd ?? 0, currency, locale)}
                              </div>
                            )}
                          </div>

                          <div>
                            <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                              {t(locale, 'invColStockWarehouse')}
                            </div>
                            {item.trackInventory ? (
                              <div className="mt-0.5">
                                <div className="flex items-center gap-1.5 text-[13px]">
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                      isLow ? 'bg-amber-500' : 'bg-emerald-500'
                                    }`}
                                  />
                                  <span
                                    className={
                                      isLow
                                        ? 'font-semibold text-amber-700 dark:text-amber-400'
                                        : 'font-semibold text-emerald-700 dark:text-emerald-400'
                                    }
                                  >
                                    {formatNumber(available, locale)}
                                  </span>
                                  <span className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                                    / {formatNumber(item.stockOnHand, locale)}
                                  </span>
                                </div>
                                {whDistSummary && (
                                  <div
                                    title={whDistSummary}
                                    className="text-[11px] text-[#86868b] truncate mt-0.5 dark:text-[#8e8e93]"
                                  >
                                    {whDistSummary}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="text-[13px] text-[#86868b] mt-0.5 dark:text-[#8e8e93]">—</div>
                            )}
                          </div>
                        </div>

                        {canWriteInventory && (
                          <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[#f2f2f5] dark:border-[#2c2c2e]">
                            <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                              {variantCount > 0 ? (
                                <span className="text-[#0071e3] font-medium tabular-nums dark:text-[#2997ff]">
                                  {formatNumber(variantCount, locale)} {t(locale, 'invVariantsLabel')}
                                </span>
                              ) : item.barcode ? (
                                <span className="font-mono text-[#86868b] dark:text-[#8e8e93]">{item.barcode}</span>
                              ) : (
                                <span />
                              )}
                            </div>
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditModal(item)}
                                title={t(locale, 'invEditItemBtn')}
                                aria-label={t(locale, 'invEditItemBtn')}
                                className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[#424245] hover:text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] transition-colors dark:text-[#d1d1d6] dark:hover:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openVariantModal(item)}
                                title={t(locale, 'invVariantsBtn')}
                                aria-label={t(locale, 'invVariantsBtn')}
                                className="relative w-8 h-8 rounded-full inline-flex items-center justify-center text-[#424245] hover:text-[#0071e3] bg-[#f5f5f7] hover:bg-[#e8e8ed] transition-colors dark:text-[#d1d1d6] dark:hover:text-[#2997ff] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                              >
                                <Layers className="w-3.5 h-3.5" />
                                {variantCount > 0 && (
                                  <span className="absolute -top-0.5 -end-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#0071e3] text-white text-[9px] font-semibold flex items-center justify-center tabular-nums">
                                    {variantCount}
                                  </span>
                                )}
                              </button>
                              {item.trackInventory && (
                                <button
                                  type="button"
                                  onClick={() => restockItem(item.id, 5)}
                                  title={t(locale, 'invQuickRestockTooltip')}
                                  aria-label={t(locale, 'invQuickRestockTooltip')}
                                  className="w-8 h-8 rounded-full inline-flex items-center justify-center text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 transition-colors dark:text-emerald-400 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 dark:border-emerald-500/30"
                                >
                                  <PackagePlus className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  clearActionError();
                                  setSingleDeleteItem(item);
                                }}
                                title={t(locale, 'invDeleteItemTooltip')}
                                aria-label={t(locale, 'invDeleteItemTooltip')}
                                className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[#86868b] hover:text-rose-600 hover:bg-rose-50 transition-colors dark:text-[#8e8e93] dark:hover:text-rose-300 dark:hover:bg-rose-500/15"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                {catDisplayMode !== 'cards' && (
                  <div className="hidden md:block overflow-x-auto">
                    <table className={`w-full border-collapse ${catDisplayMode === 'compact' ? 'text-[12px]' : 'text-[13px]'}`}>
                <thead>
                  <tr className="border-b border-[#e5e5ea] bg-[#fbfbfd]/70 dark:bg-[#161618]/80 text-[11.5px] text-[#6e6e73] dark:border-[#2c2c2e] dark:text-[#a1a1a6]">
                    {canWriteInventory && (
                      <th className={`w-10 ps-4 pe-2 text-center ${catDisplayMode === 'compact' ? 'py-2' : 'py-3'}`}>
                        <input
                          type="checkbox"
                          checked={allPageSelected}
                          ref={(el) => {
                            if (el) el.indeterminate = somePageSelected;
                          }}
                          onChange={toggleSelectAllOnPage}
                          aria-label={t(locale, 'all')}
                          className="w-4 h-4 rounded border-[#d2d2d7] accent-[#0071e3] cursor-pointer align-middle dark:border-[#38383a]"
                        />
                      </th>
                    )}
                    <th className={`text-start font-medium px-3 ${catDisplayMode === 'compact' ? 'py-2' : 'py-3'}`}>
                      {t(locale, 'invColProductSku')}
                    </th>
                    <th className={`text-start font-medium px-3 whitespace-nowrap ${catDisplayMode === 'compact' ? 'py-2' : 'py-3'}`}>
                      {t(locale, 'invCategoryCol')}
                    </th>
                    <th className={`text-end font-medium px-3 whitespace-nowrap ${catDisplayMode === 'compact' ? 'py-2' : 'py-3'}`}>
                      {t(locale, 'invColPricing')}
                    </th>
                    <th className={`text-start font-medium px-3 whitespace-nowrap ${catDisplayMode === 'compact' ? 'py-2' : 'py-3'}`}>
                      {t(locale, 'invColStockWarehouse')}
                    </th>
                    <th className={`text-center font-medium px-2.5 whitespace-nowrap ${catDisplayMode === 'compact' ? 'py-2' : 'py-3'}`}>
                      {t(locale, 'invColStoreStatus')}
                    </th>
                    <th className={`text-end font-medium ps-2.5 pe-4 whitespace-nowrap ${catDisplayMode === 'compact' ? 'py-2' : 'py-3'}`}>
                      {t(locale, 'actions')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f2f2f5] dark:divide-[#2c2c2e]">
                  {catalogQuery.items.length === 0 ? (
                    <tr>
                      <td
                        colSpan={canWriteInventory ? 7 : 6}
                        className="px-6 py-12 text-center text-[13px] text-[#86868b] dark:text-[#8e8e93]"
                      >
                        {t(locale, 'noResults')}
                      </td>
                    </tr>
                  ) : (
                    catalogQuery.items.map((item) => {
                      const available = item.stockOnHand - item.stockReserved;
                      const isLow = item.trackInventory && available <= item.reorderPoint;
                      const cat = item.categoryId ? categoryMap.get(item.categoryId) : undefined;
                      const isPublished = item.isPublished !== false;
                      const isSelected = selectedItemIds.includes(item.id);
                      const variantCount = item.variants?.length ?? 0;
                      const isCompact = catDisplayMode === 'compact';
                      const cellPy = isCompact ? 'py-1.5' : 'py-3';

                      const itemWhStocks = (
                        item.warehouseStocks ??
                        state.warehouseStocks.filter((s) => s.catalogItemId === item.id)
                      ).filter((s) => s.quantityOnHand > 0);
                      const whQtyByWh = new Map<string, number>();
                      for (const st of itemWhStocks) {
                        whQtyByWh.set(
                          st.warehouseId,
                          (whQtyByWh.get(st.warehouseId) ?? 0) + st.quantityOnHand,
                        );
                      }
                      const whDistSummary =
                        whQtyByWh.size > 0
                          ? Array.from(whQtyByWh.entries())
                              .map(([whId, qty]) => {
                                const w = warehouseMap.get(whId);
                                return `${w ? w.code : whId}: ${formatNumber(qty, locale)}`;
                              })
                              .join(' · ')
                          : '';

                      return (
                        <tr
                          key={item.id}
                          className={`transition-colors ${
                            isSelected ? 'bg-[#0071e3]/[0.05]' : 'hover:bg-[#f5f5f7]/60 dark:hover:bg-[#2c2c2e]/60'
                          }`}
                        >
                          {canWriteInventory && (
                            <td className={`w-10 ps-4 pe-2 ${cellPy} text-center align-middle`}>
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleSelectItem(item.id)}
                                aria-label={pickText(item.name, locale)}
                                className="w-4 h-4 rounded border-[#d2d2d7] accent-[#0071e3] cursor-pointer align-middle dark:border-[#38383a]"
                              />
                            </td>
                          )}

                          {/* Product Name + SKU / Barcode / Meta */}
                          <td className={`px-3 ${cellPy} align-middle min-w-[200px] max-w-[300px]`}>
                            <div className="flex items-center gap-2.5 min-w-0">
                              {item.imageUrl ? (
                                <img
                                  src={item.imageUrl}
                                  alt={pickText(item.name, locale)}
                                  className={`${isCompact ? 'w-7 h-7 rounded-md' : 'w-9 h-9 rounded-lg'} object-cover border border-[#e5e5ea] bg-[#f5f5f7] shrink-0 dark:border-[#2c2c2e] dark:bg-[#2c2c2e]`}
                                  loading="lazy"
                                />
                              ) : (
                                <div className={`${isCompact ? 'w-7 h-7 rounded-md' : 'w-9 h-9 rounded-lg'} border border-[#e5e5ea] bg-[#f5f5f7] text-[#86868b] flex items-center justify-center shrink-0 dark:border-[#2c2c2e] dark:bg-[#2c2c2e] dark:text-[#8e8e93]`}>
                                  <Package className={isCompact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <button
                                  type="button"
                                  onClick={() => setSelectedProductId(item.id)}
                                  className="font-medium text-[#1d1d1f] hover:text-[#0066cc] transition-colors truncate block max-w-full text-start dark:text-[#f5f5f7] dark:hover:text-[#2997ff]"
                                >
                                  {pickText(item.name, locale)}
                                </button>
                                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                                  <span className="font-mono text-[#424245] dark:text-[#d1d1d6]">{item.sku}</span>
                                  {!isCompact && item.barcode && (
                                    <span className="font-mono text-[#86868b] dark:text-[#8e8e93]">{item.barcode}</span>
                                  )}
                                  {!isCompact && (
                                    <span>
                                      {item.itemType === 'PHYSICAL_PRODUCT'
                                        ? t(locale, 'physicalProduct')
                                        : t(locale, 'serviceItem')}
                                    </span>
                                  )}
                                  {variantCount > 0 && (
                                    <span className="text-[#0071e3] font-medium dark:text-[#2997ff]">
                                      {formatNumber(variantCount, locale)} {t(locale, 'invVariantsLabel')}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Category */}
                          <td className={`px-3 ${cellPy} align-middle whitespace-nowrap`}>
                            {cat ? (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-medium bg-[#f5f5f7] text-[#1d1d1f] border border-[#e5e5ea] dark:bg-[#2c2c2e] dark:text-[#f5f5f7] dark:border-[#2c2c2e]">
                                {pickText(cat.name, locale)}
                              </span>
                            ) : (
                              <span className="text-[12px] text-[#86868b] dark:text-[#8e8e93]">—</span>
                            )}
                          </td>

                          {/* Selling Price + Cost Price */}
                          <td className={`px-3 ${cellPy} align-middle text-end tabular-nums whitespace-nowrap`}>
                            <div className={`font-mono font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] ${isCompact ? 'text-[12px]' : 'text-[13px]'}`}>
                              {formatMoney(item.unitPriceUsd, currency, locale)}
                            </div>
                            {!isCompact && (item.costPriceUsd ?? 0) > 0 && (
                              <div className="text-[11px] text-[#86868b] font-mono mt-0.5 dark:text-[#8e8e93]">
                                {t(locale, 'invCostPrefix')}{' '}
                                {formatMoney(item.costPriceUsd ?? 0, currency, locale)}
                              </div>
                            )}
                          </td>

                          {/* Stock Level + Warehouse Distribution */}
                          <td className={`px-3 ${cellPy} align-middle tabular-nums max-w-[190px]`}>
                            {item.trackInventory ? (
                              <div>
                                <div className="flex items-center gap-1.5 whitespace-nowrap">
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                      isLow ? 'bg-amber-500' : 'bg-emerald-500'
                                    }`}
                                  />
                                  <span
                                    className={
                                      isLow
                                        ? 'font-semibold text-amber-700 dark:text-amber-400'
                                        : 'font-semibold text-emerald-700 dark:text-emerald-400'
                                    }
                                  >
                                    {formatNumber(available, locale)}
                                  </span>
                                  <span className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                                    / {formatNumber(item.stockOnHand, locale)}
                                  </span>
                                </div>
                                {!isCompact && whDistSummary && (
                                  <div
                                    title={whDistSummary}
                                    className="text-[11px] text-[#86868b] truncate mt-0.5 dark:text-[#8e8e93]"
                                  >
                                    {whDistSummary}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-[#86868b] dark:text-[#8e8e93]">—</span>
                            )}
                          </td>

                          {/* Storefront Visibility */}
                          <td className={`px-2.5 ${cellPy} align-middle text-center whitespace-nowrap`}>
                            <button
                              type="button"
                              disabled={!canWriteInventory}
                              onClick={() =>
                                void updateCatalogItem(item.id, {
                                  isPublished: !isPublished,
                                })
                              }
                              title={
                                isPublished
                                  ? t(locale, 'invStoreStatusPublished')
                                  : t(locale, 'invStoreStatusHidden')
                              }
                              aria-label={t(locale, 'invToggleStoreVisibilityTooltip')}
                              className={`inline-flex items-center justify-center ${isCompact ? 'w-7 h-7' : 'w-8 h-8'} rounded-full border transition-colors ${
                                isPublished
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30 dark:hover:bg-emerald-500/25'
                                  : 'bg-[#f5f5f7] text-[#86868b] border-[#e5e5ea] hover:bg-[#e8e8ed] dark:bg-[#2c2c2e] dark:text-[#8e8e93] dark:border-[#2c2c2e] dark:hover:bg-[#3a3a3c]'
                              } disabled:opacity-60`}
                            >
                              {isPublished ? (
                                <Globe className="w-3.5 h-3.5" />
                              ) : (
                                <EyeOff className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </td>

                          {/* Compact Icon-Only Row Actions */}
                          <td className={`ps-2.5 pe-4 ${cellPy} align-middle text-end whitespace-nowrap`}>
                            {canWriteInventory ? (
                              <div className="inline-flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditModal(item)}
                                  title={t(locale, 'invEditItemBtn')}
                                  aria-label={t(locale, 'invEditItemBtn')}
                                  className={`${isCompact ? 'w-7 h-7' : 'w-8 h-8'} rounded-full inline-flex items-center justify-center text-[#424245] hover:text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] transition-colors dark:text-[#d1d1d6] dark:hover:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]`}
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openVariantModal(item)}
                                  title={t(locale, 'invVariantsBtn')}
                                  aria-label={t(locale, 'invVariantsBtn')}
                                  className={`relative ${isCompact ? 'w-7 h-7' : 'w-8 h-8'} rounded-full inline-flex items-center justify-center text-[#424245] hover:text-[#0071e3] bg-[#f5f5f7] hover:bg-[#e8e8ed] transition-colors dark:text-[#d1d1d6] dark:hover:text-[#2997ff] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]`}
                                >
                                  <Layers className="w-3.5 h-3.5" />
                                  {variantCount > 0 && (
                                    <span className="absolute -top-0.5 -end-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#0071e3] text-white text-[9px] font-semibold flex items-center justify-center tabular-nums">
                                      {variantCount}
                                    </span>
                                  )}
                                </button>
                                {item.trackInventory && (
                                  <button
                                    type="button"
                                    onClick={() => restockItem(item.id, 5)}
                                    title={t(locale, 'invQuickRestockTooltip')}
                                    aria-label={t(locale, 'invQuickRestockTooltip')}
                                    className={`${isCompact ? 'w-7 h-7' : 'w-8 h-8'} rounded-full inline-flex items-center justify-center text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 transition-colors dark:text-emerald-400 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 dark:border-emerald-500/30`}
                                  >
                                    <PackagePlus className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    clearActionError();
                                    setSingleDeleteItem(item);
                                  }}
                                  title={t(locale, 'invDeleteItemTooltip')}
                                  aria-label={t(locale, 'invDeleteItemTooltip')}
                                  className={`${isCompact ? 'w-7 h-7' : 'w-8 h-8'} rounded-full inline-flex items-center justify-center text-[#86868b] hover:text-rose-600 hover:bg-rose-50 transition-colors dark:text-[#8e8e93] dark:hover:text-rose-300 dark:hover:bg-rose-500/15`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs text-[#86868b] dark:text-[#8e8e93]">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
                )}
              </>
            )}
            <PaginationBar
              page={catalogQuery.page}
              pageSize={catalogQuery.pageSize}
              total={catalogQuery.total}
              totalPages={catalogQuery.totalPages}
              loading={catalogQuery.loading}
              onPageChange={setCatPage}
              onPageSizeChange={setCatPageSize}
            />
          </section>
        </div>
      )}

      {/* ==================== TAB: DEDICATED PRODUCT CATEGORIES ==================== */}
      {tab === 'categories' && (
        <div className="space-y-5">
          {/* Auto-Sync Notice Banner */}
          <div className="px-4 py-3.5 rounded-[16px] bg-[#0071e3]/[0.06] border border-[#0071e3]/20 flex items-center gap-3 text-[13px] text-[#1d1d1f] dark:text-[#f5f5f7]">
            <Globe className="w-4 h-4 text-[#0071e3] shrink-0 dark:text-[#2997ff]" />
            <span>{t(locale, 'invCategoriesSyncBanner')}</span>
          </div>

          {/* Create New Category Card */}
          {canWriteInventory && (
            <form
              onSubmit={handleCreateCategory}
              className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-4 flex flex-wrap items-center gap-3 dark:bg-[#1c1c1e] dark:border-[#38383a]/60"
            >
              <input
                required
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder={t(locale, 'invCategoryNamePh')}
                className={`${PILL_INPUT} flex-1 min-w-[220px]`}
              />
              <button
                type="submit"
                disabled={catBusy || !newCatName.trim()}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-60 rounded-full whitespace-nowrap transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>{catBusy ? t(locale, 'savingEllipsis') : t(locale, 'invAddCategoryBtn')}</span>
              </button>
            </form>
          )}

          {/* Categories Table */}
          <section className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <ResponsiveDataView
              items={state.categories}
              keyExtractor={(cat) => cat.id}
              mobileListClassName="p-3 space-y-2.5 bg-[#fbfbfd]/50 dark:bg-[#161618]"
              emptyState={
                <div className="px-6 py-12 text-center space-y-2">
                  <FolderTree className="w-8 h-8 text-[#86868b] mx-auto opacity-60 dark:text-[#8e8e93]" />
                  <div className="text-[14.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {t(locale, 'invCategoriesEmptyTitle')}
                  </div>
                  <p className="text-[12.5px] text-[#6e6e73] max-w-md mx-auto dark:text-[#a1a1a6]">
                    {t(locale, 'invCategoriesEmptyDesc')}
                  </p>
                </div>
              }
              renderMobileCard={(cat) => {
                const catItems = state.catalog.filter((i) => i.categoryId === cat.id);
                const totalCount = cat.itemCount ?? catItems.length;
                const publishedCount = catItems.filter((i) => i.isPublished !== false).length;
                return (
                  <div className="rounded-[16px] border border-[#e5e5ea] bg-white p-3.5 space-y-2.5 dark:border-[#2c2c2e] dark:bg-[#1c1c1e]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-[14px] text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                          {pickText(cat.name, locale)}
                        </div>
                        <div className="text-[11.5px] font-mono text-[#6e6e73] mt-0.5 truncate dark:text-[#a1a1a6]" dir="ltr">
                          {cat.slug}
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11.5px] font-medium shrink-0 tabular-nums ${
                          publishedCount > 0
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30'
                            : 'bg-[#f5f5f7] text-[#86868b] dark:bg-[#2c2c2e] dark:text-[#8e8e93]'
                        }`}
                      >
                        <Globe className="w-3 h-3" />
                        {formatNumber(publishedCount, locale)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#f2f2f5] dark:border-[#2c2c2e]">
                      <div className="text-[12px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                        {t(locale, 'itemsSummary')}:{' '}
                        <span className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {formatNumber(totalCount, locale)}
                        </span>
                      </div>
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setCatCategoryFilter(cat.id);
                            setCatPage(1);
                            onTabChange?.('catalog');
                          }}
                          title={t(locale, 'invCategoryViewItemsBtn')}
                          aria-label={t(locale, 'invCategoryViewItemsBtn')}
                          className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[#424245] hover:text-[#0071e3] bg-[#f5f5f7] hover:bg-[#e8e8ed] transition-colors dark:text-[#d1d1d6] dark:hover:text-[#2997ff] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                        >
                          <Package className="w-3.5 h-3.5" />
                        </button>
                        {canWriteInventory && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditCategory(cat)}
                              title={t(locale, 'invEditCategoryTitle')}
                              aria-label={t(locale, 'invEditCategoryTitle')}
                              className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[#424245] hover:text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] transition-colors dark:text-[#d1d1d6] dark:hover:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingDeleteCategory({
                                  id: cat.id,
                                  name: pickText(cat.name, locale),
                                })
                              }
                              title={t(locale, 'remove')}
                              aria-label={t(locale, 'remove')}
                              className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[#86868b] hover:text-rose-600 hover:bg-rose-50 transition-colors dark:text-[#8e8e93] dark:hover:text-rose-300 dark:hover:bg-rose-500/15"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              }}
              renderDesktopTable={() => (
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="border-b border-[#e5e5ea] bg-[#fbfbfd]/70 dark:bg-[#161618]/80 text-[11.5px] text-[#6e6e73] dark:border-[#2c2c2e] dark:text-[#a1a1a6]">
                        <th className="text-start font-medium px-5 py-3">
                          {t(locale, 'invCategoryCol')}
                        </th>
                        <th className="text-start font-medium px-4 py-3">
                          {t(locale, 'invCategorySlugLabel')}
                        </th>
                        <th className="text-center font-medium px-4 py-3">
                          {t(locale, 'itemsSummary')}
                        </th>
                        <th className="text-center font-medium px-4 py-3">
                          {t(locale, 'invCategoryPublishedCount')}
                        </th>
                        <th className="text-end font-medium px-5 py-3">
                          {t(locale, 'actions')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f2f2f5] dark:divide-[#2c2c2e]">
                      {state.categories.map((cat) => {
                        const catItems = state.catalog.filter((i) => i.categoryId === cat.id);
                        const totalCount = cat.itemCount ?? catItems.length;
                        const publishedCount = catItems.filter(
                          (i) => i.isPublished !== false,
                        ).length;

                        return (
                          <tr key={cat.id} className="hover:bg-[#f5f5f7]/60 transition-colors dark:hover:bg-[#2c2c2e]/60">
                            <td className="px-5 py-3.5">
                              <div className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                                {pickText(cat.name, locale)}
                              </div>
                              {state.config.countryPack === 'pack-ir-essentials' &&
                                cat.name.fa !== cat.name.en && (
                                  <div className="text-[11.5px] text-[#86868b] dark:text-[#8e8e93]" dir="ltr">
                                    {locale === 'fa' ? cat.name.en : cat.name.fa}
                                  </div>
                                )}
                            </td>
                            <td className="px-4 py-3.5 font-mono text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]" dir="ltr">
                              {cat.slug}
                            </td>
                            <td className="px-4 py-3.5 text-center tabular-nums font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                              {formatNumber(totalCount, locale)}
                            </td>
                            <td className="px-4 py-3.5 text-center tabular-nums">
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11.5px] font-medium ${
                                  publishedCount > 0
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30'
                                    : 'bg-[#f5f5f7] text-[#86868b] dark:bg-[#2c2c2e] dark:text-[#8e8e93]'
                                }`}
                              >
                                <Globe className="w-3 h-3" />
                                {formatNumber(publishedCount, locale)}
                              </span>
                            </td>
                            <td className="px-5 py-3.5 text-end whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCatCategoryFilter(cat.id);
                                    setCatPage(1);
                                    onTabChange?.('catalog');
                                  }}
                                  title={t(locale, 'invCategoryViewItemsBtn')}
                                  aria-label={t(locale, 'invCategoryViewItemsBtn')}
                                  className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[#424245] hover:text-[#0071e3] bg-[#f5f5f7] hover:bg-[#e8e8ed] transition-colors dark:text-[#d1d1d6] dark:hover:text-[#2997ff] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                                >
                                  <Package className="w-3.5 h-3.5" />
                                </button>
                                {canWriteInventory && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => openEditCategory(cat)}
                                      title={t(locale, 'invEditCategoryTitle')}
                                      aria-label={t(locale, 'invEditCategoryTitle')}
                                      className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[#424245] hover:text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] transition-colors dark:text-[#d1d1d6] dark:hover:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPendingDeleteCategory({
                                          id: cat.id,
                                          name: pickText(cat.name, locale),
                                        })
                                      }
                                      title={t(locale, 'remove')}
                                      aria-label={t(locale, 'remove')}
                                      className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[#86868b] hover:text-rose-600 hover:bg-rose-50 transition-colors dark:text-[#8e8e93] dark:hover:text-rose-300 dark:hover:bg-rose-500/15"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            />
          </section>
        </div>
      )}

      {/* ==================== TAB 2: MULTI-WAREHOUSE & STOCK MOVEMENTS ==================== */}
      {tab === 'warehouses' && (
        <div className="space-y-6">
          {/* Warehouse Portfolio Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {warehouseSummaries.map(({ warehouse, skuCount, totalUnits, totalReserved, totalCostValueUsd }) => (
              <div
                key={warehouse.id}
                className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-5 flex flex-col justify-between gap-4 dark:bg-[#1c1c1e] dark:border-[#38383a]/60"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    <span className="font-mono font-semibold text-[#0066cc] dark:text-[#2997ff]">
                      {warehouse.code}
                      {warehouse.isDefault && (
                        <span className="font-sans text-[#6e6e73] font-normal dark:text-[#a1a1a6]">
                          {' '}· {t(locale, 'invDefaultWarehouseBadge')}
                        </span>
                      )}
                    </span>
                    <span>{pickText(warehouse.city, locale)}</span>
                  </div>
                  <h3 className="text-[16px] font-semibold text-[#1d1d1f] flex items-center gap-2 dark:text-[#f5f5f7]">
                    <WarehouseIcon className="w-4 h-4 text-[#6e6e73] shrink-0 dark:text-[#a1a1a6]" />
                    <span className="truncate">{pickText(warehouse.name, locale)}</span>
                  </h3>
                  {warehouse.address && (
                    <p className="text-[12px] text-[#86868b] truncate dark:text-[#8e8e93]">{warehouse.address}</p>
                  )}
                </div>

                <div className="pt-3 border-t border-[#f5f5f7] flex items-end justify-between gap-3 dark:border-[#2c2c2e]">
                  <div className="text-[12px] text-[#6e6e73] tabular-nums space-y-0.5 dark:text-[#a1a1a6]">
                    <div>
                      {formatNumber(skuCount, locale)} {t(locale, 'invSkusStoredLabel')} ·{' '}
                      <span className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {formatNumber(totalUnits, locale)} {t(locale, 'invUnitsLabel')}
                      </span>
                    </div>
                    <div>
                      {t(locale, 'reserved')}: {formatNumber(totalReserved, locale)}
                    </div>
                  </div>
                  <div className="text-end">
                    <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">{t(locale, 'invWarehouseValueLabel')}</div>
                    <div className="font-mono text-[14.5px] font-semibold text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                      {formatMoney(totalCostValueUsd, currency, locale)}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </section>

          {/* Stock Movements Audit Table */}
          <section className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <CollapsibleFilterBar
              locale={locale}
              className="px-4 py-3 border-b border-[#e5e5ea] bg-[#fbfbfd] dark:border-[#2c2c2e] dark:bg-[#161618]"
              searchValue={movQuery}
              onSearchChange={(val) => {
                setMovQuery(val);
                setMovPage(1);
              }}
              searchPlaceholder={t(locale, 'pagSearchRecordsPh')}
              activeFilterCount={
                (movWhFilter !== 'all' ? 1 : 0) + (movTypeFilter !== 'all' ? 1 : 0)
              }
              onResetFilters={() => {
                setMovWhFilter('all');
                setMovTypeFilter('all');
                setMovPage(1);
              }}
            >
              <select
                value={movWhFilter}
                onChange={(e) => {
                  setMovWhFilter(e.target.value);
                  setMovPage(1);
                }}
                className="h-9 rounded-full bg-white border border-[#d2d2d7] ps-3.5 pe-7 text-[12.5px] text-[#1d1d1f] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
              >
                <option value="all">{t(locale, 'invAllWarehousesOption')}</option>
                {state.warehouses.map((wh) => (
                  <option key={wh.id} value={wh.id}>
                    {wh.code} · {pickText(wh.name, locale)}
                  </option>
                ))}
              </select>

              <select
                value={movTypeFilter}
                onChange={(e) => {
                  setMovTypeFilter(e.target.value as 'all' | StockMovementType);
                  setMovPage(1);
                }}
                className="h-9 rounded-full bg-white border border-[#d2d2d7] ps-3.5 pe-7 text-[12.5px] text-[#1d1d1f] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
              >
                <option value="all">{t(locale, 'all')}</option>
                {(['receipt', 'issue', 'transfer', 'adjustment', 'po_receipt', 'sales_issue'] as const).map(
                  (mt) => (
                    <option key={mt} value={mt}>
                      {tStockMovementType(locale, mt)}
                    </option>
                  ),
                )}
              </select>
            </CollapsibleFilterBar>

            <ResponsiveDataView
              items={movementsQuery.items}
              keyExtractor={(mov) => mov.id}
              loading={movementsQuery.loading}
              mobileListClassName="p-3 space-y-2.5 bg-[#fbfbfd]/50 dark:bg-[#161618]"
              emptyState={
                <div className="px-6 py-12 text-center text-[13.5px] text-[#86868b] dark:text-[#8e8e93]">
                  {t(locale, 'invNoMovementsYet')}
                </div>
              }
              renderMobileCard={(mov) => {
                const cat = catalogMap.get(mov.catalogItemId);
                const variant = mov.variantId
                  ? cat?.variants?.find((v) => v.id === mov.variantId)
                  : undefined;
                const fromWh = mov.fromWarehouseId ? warehouseMap.get(mov.fromWarehouseId) : undefined;
                const toWh = mov.toWarehouseId ? warehouseMap.get(mov.toWarehouseId) : undefined;

                return (
                  <div className="rounded-[16px] border border-[#e5e5ea] bg-white p-3.5 space-y-2.5 dark:border-[#2c2c2e] dark:bg-[#1c1c1e]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-[13.5px] text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                          {mov.itemName
                            ? pickText(mov.itemName, locale)
                            : cat
                              ? pickText(cat.name, locale)
                              : mov.catalogItemId}
                        </div>
                        <div className="text-[11px] font-mono text-[#6e6e73] mt-0.5 tabular-nums dark:text-[#a1a1a6]">
                          {mov.number} · {formatDate(mov.createdAt, calendar, locale, true)}
                        </div>
                      </div>
                      <span
                        className={`text-[12px] font-semibold shrink-0 ${
                          mov.movementType === 'receipt' || mov.movementType === 'po_receipt'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : mov.movementType === 'transfer'
                              ? 'text-[#0066cc] dark:text-[#2997ff]'
                              : mov.movementType === 'adjustment'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {tStockMovementType(locale, mov.movementType)}
                      </span>
                    </div>

                    {(mov.variantSku || variant) && (
                      <div className="text-[11.5px] text-[#6e6e73] font-mono dark:text-[#a1a1a6]">
                        {mov.variantSku ?? variant?.sku}
                        {(mov.variantName || variant?.name) && (
                          <> · {pickText((mov.variantName ?? variant?.name)!, locale)}</>
                        )}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#f2f2f5] dark:border-[#2c2c2e]">
                      <div className="text-[12px] font-mono text-[#424245] dark:text-[#d1d1d6]">
                        {fromWh ? fromWh.code : '—'} → {toWh ? toWh.code : '—'}
                      </div>
                      <div className="font-mono text-[14px] font-semibold text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                        {formatNumber(mov.quantity, locale)}
                      </div>
                    </div>

                    {(mov.note || mov.createdByName) && (
                      <div className="text-[11.5px] text-[#6e6e73] flex items-center justify-between gap-2 dark:text-[#a1a1a6]">
                        <span className="truncate">{mov.note || '—'}</span>
                        <span className="shrink-0 text-[#86868b] dark:text-[#8e8e93]">{mov.createdByName}</span>
                      </div>
                    )}
                  </div>
                );
              }}
              renderDesktopTable={() => (
                <div className="overflow-x-auto">
                  <table className="w-full text-[13.5px]">
                    <thead>
                      <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                        <th className="text-start font-medium px-6 py-3.5">{t(locale, 'invMovementNumCol')}</th>
                        <th className="text-start font-medium px-4 py-3.5">{t(locale, 'type')}</th>
                        <th className="text-start font-medium px-4 py-3.5">{t(locale, 'invItemCol')}</th>
                        <th className="text-start font-medium px-4 py-3.5">{t(locale, 'invRouteCol')}</th>
                        <th className="text-end font-medium px-4 py-3.5">{t(locale, 'quantity')}</th>
                        <th className="text-start font-medium px-6 py-3.5">{t(locale, 'notesLabel')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                      {movementsQuery.items.map((mov) => {
                        const cat = catalogMap.get(mov.catalogItemId);
                        const variant = mov.variantId
                          ? cat?.variants?.find((v) => v.id === mov.variantId)
                          : undefined;
                        const fromWh = mov.fromWarehouseId ? warehouseMap.get(mov.fromWarehouseId) : undefined;
                        const toWh = mov.toWarehouseId ? warehouseMap.get(mov.toWarehouseId) : undefined;

                        return (
                          <tr key={mov.id} className="hover:bg-[#f5f5f7]/60 transition-colors dark:hover:bg-[#2c2c2e]/60">
                            <td className="px-6 py-3.5 whitespace-nowrap">
                              <div className="font-mono text-[12.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                                {mov.number}
                              </div>
                              <div className="text-[11px] text-[#86868b] tabular-nums dark:text-[#8e8e93]">
                                {formatDate(mov.createdAt, calendar, locale, true)}
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-[12.5px] font-medium whitespace-nowrap">
                              <span
                                className={
                                  mov.movementType === 'receipt' || mov.movementType === 'po_receipt'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : mov.movementType === 'transfer'
                                      ? 'text-[#0066cc] dark:text-[#2997ff]'
                                      : mov.movementType === 'adjustment'
                                        ? 'text-amber-700 dark:text-amber-400'
                                        : 'text-rose-700 dark:text-rose-400'
                                }
                              >
                                {tStockMovementType(locale, mov.movementType)}
                              </span>
                            </td>
                            <td className="px-4 py-3.5">
                              <div className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                                {mov.itemName
                                  ? pickText(mov.itemName, locale)
                                  : cat
                                    ? pickText(cat.name, locale)
                                    : mov.catalogItemId}
                              </div>
                              {(mov.variantSku || variant) && (
                                <div className="text-[11.5px] text-[#6e6e73] font-mono dark:text-[#a1a1a6]">
                                  {mov.variantSku ?? variant?.sku}
                                  {(mov.variantName || variant?.name) && (
                                    <> · {pickText((mov.variantName ?? variant?.name)!, locale)}</>
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-[12.5px] text-[#424245] whitespace-nowrap font-mono dark:text-[#d1d1d6]">
                              {fromWh ? fromWh.code : '—'} → {toWh ? toWh.code : '—'}
                            </td>
                            <td className="px-4 py-3.5 text-end font-mono tabular-nums font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                              {formatNumber(mov.quantity, locale)}
                            </td>
                            <td className="px-6 py-3.5 text-[12.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                              <div>{mov.note || '—'}</div>
                              <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">{mov.createdByName}</div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            />
            <PaginationBar
              page={movementsQuery.page}
              pageSize={movementsQuery.pageSize}
              total={movementsQuery.total}
              totalPages={movementsQuery.totalPages}
              loading={movementsQuery.loading}
              onPageChange={setMovPage}
              onPageSizeChange={setMovPageSize}
            />
          </section>
        </div>
      )}

      {/* ==================== TAB 3: PROCUREMENT & PURCHASE ORDERS ==================== */}
      {tab === 'purchaseOrders' && (
        <section className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <CollapsibleFilterBar
            locale={locale}
            className="px-4 py-3 border-b border-[#e5e5ea] bg-[#fbfbfd] dark:border-[#2c2c2e] dark:bg-[#161618]"
            searchValue={poQuery}
            onSearchChange={(val) => {
              setPoQuery(val);
              setPoPage(1);
            }}
            searchPlaceholder={t(locale, 'pagSearchRecordsPh')}
            activeFilterCount={
              (poWhFilter !== 'all' ? 1 : 0) + (poStatusFilter !== 'all' ? 1 : 0)
            }
            onResetFilters={() => {
              setPoWhFilter('all');
              setPoStatusFilter('all');
              setPoPage(1);
            }}
          >
            <select
              value={poWhFilter}
              onChange={(e) => {
                setPoWhFilter(e.target.value);
                setPoPage(1);
              }}
              className="h-9 rounded-full bg-white border border-[#d2d2d7] ps-3.5 pe-7 text-[12.5px] text-[#1d1d1f] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
            >
              <option value="all">{t(locale, 'invAllWarehousesOption')}</option>
              {state.warehouses.map((wh) => (
                <option key={wh.id} value={wh.id}>
                  {wh.code} · {pickText(wh.name, locale)}
                </option>
              ))}
            </select>

            <select
              value={poStatusFilter}
              onChange={(e) => {
                setPoStatusFilter(e.target.value as 'all' | PurchaseOrderStatus);
                setPoPage(1);
              }}
              className="h-9 rounded-full bg-white border border-[#d2d2d7] ps-3.5 pe-7 text-[12.5px] text-[#1d1d1f] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
            >
              <option value="all">{t(locale, 'all')}</option>
              {(['draft', 'ordered', 'partial_received', 'received', 'cancelled'] as const).map(
                (st) => (
                  <option key={st} value={st}>
                    {tPurchaseOrderStatus(locale, st)}
                  </option>
                ),
              )}
            </select>
          </CollapsibleFilterBar>

          <ResponsiveDataView
            items={purchaseOrdersQuery.items}
            keyExtractor={(po) => po.id}
            loading={purchaseOrdersQuery.loading}
            mobileListClassName="p-3 space-y-2.5 bg-[#fbfbfd]/50 dark:bg-[#161618]"
            emptyState={
              <div className="px-6 py-12 text-center text-[13.5px] text-[#86868b] dark:text-[#8e8e93]">
                {t(locale, 'invNoPosYet')}
              </div>
            }
            renderMobileCard={(po) => {
              const vendor = partyMap.get(po.vendorId);
              const wh = warehouseMap.get(po.warehouseId);
              const orderedTotal = po.lines.reduce((s, l) => s + l.orderedQty, 0);
              const receivedTotal = po.lines.reduce((s, l) => s + l.receivedQty, 0);
              const linkedBill = po.linkedBillId
                ? state.vendorBills.find((b) => b.id === po.linkedBillId)
                : undefined;

              return (
                <div className="rounded-[16px] border border-[#e5e5ea] bg-white p-3.5 space-y-2.5 dark:border-[#2c2c2e] dark:bg-[#1c1c1e]">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-[13.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {po.number}
                      </div>
                      <div className="text-[12.5px] font-medium text-[#424245] truncate mt-0.5 dark:text-[#d1d1d6]">
                        {vendor ? pickText(vendor.name, locale) : '—'}
                      </div>
                      <div className="text-[11px] text-[#86868b] tabular-nums mt-0.5 dark:text-[#8e8e93]">
                        {formatDate(po.createdAt, calendar, locale)}
                        {wh && <> · {wh.code}</>}
                      </div>
                    </div>
                    <div className="text-end shrink-0">
                      <span
                        className={`text-[12px] font-semibold ${
                          po.status === 'received'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : po.status === 'partial_received' || po.status === 'ordered'
                              ? 'text-[#0066cc] dark:text-[#2997ff]'
                              : po.status === 'cancelled'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                        }`}
                      >
                        {tPurchaseOrderStatus(locale, po.status)}
                      </span>
                      {linkedBill && (
                        <div className="font-mono text-[10.5px] text-emerald-700 mt-0.5 dark:text-emerald-400">
                          → {linkedBill.number}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#f2f2f5] tabular-nums dark:border-[#2c2c2e]">
                    <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      <span className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {formatNumber(receivedTotal, locale)} / {formatNumber(orderedTotal, locale)}{' '}
                        {t(locale, 'invUnitsLabel')}
                      </span>{' '}
                      · {formatNumber(po.lines.length, locale)} {t(locale, 'itemsSummary')}
                    </div>
                    <div className="font-mono text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {formatMoney(po.totalUsd, currency, locale)}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-[#f2f2f5] dark:border-[#2c2c2e]">
                    {canWriteInventory && po.status === 'draft' && (
                      <button
                        type="button"
                        onClick={() => updatePurchaseOrderStatus(po.id, 'ordered')}
                        className="px-3 py-1.5 text-[12px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                      >
                        {t(locale, 'invMarkOrderedBtn')}
                      </button>
                    )}
                    {canWriteInventory &&
                      (po.status === 'ordered' || po.status === 'partial_received') && (
                        <button
                          type="button"
                          onClick={() => openReceivePoModal(po)}
                          className="px-3 py-1.5 text-[12px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1 transition-colors"
                        >
                          <PackageCheck className="w-3.5 h-3.5" />
                          {t(locale, 'invReceiveGoodsBtn')}
                        </button>
                      )}
                    {(canWriteInventory || canPayFinance) &&
                      !po.linkedBillId &&
                      po.status !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() => createVendorBill({ purchaseOrderId: po.id })}
                          className="px-3 py-1.5 text-[12px] font-medium text-[#0066cc] bg-[#0071e3]/10 hover:bg-[#0071e3]/15 rounded-full inline-flex items-center gap-1 transition-colors dark:text-[#2997ff]"
                        >
                          <Receipt className="w-3.5 h-3.5" />
                          {t(locale, 'invIssueVendorBillBtn')}
                        </button>
                      )}
                    {canWriteInventory &&
                      (po.status === 'draft' || po.status === 'ordered') && (
                        <button
                          type="button"
                          onClick={() => updatePurchaseOrderStatus(po.id, 'cancelled')}
                          className="px-2.5 py-1.5 text-[12px] font-medium text-rose-700 hover:bg-rose-50 rounded-full transition-colors dark:text-rose-400 dark:hover:bg-rose-500/15"
                        >
                          {t(locale, 'invCancelPoBtn')}
                        </button>
                      )}
                  </div>
                </div>
              );
            }}
            renderDesktopTable={() => (
              <div className="overflow-x-auto">
                <table className="w-full text-[13.5px]">
                  <thead>
                    <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                      <th className="text-start font-medium px-6 py-3.5">{t(locale, 'invPoNumberCol')}</th>
                      <th className="text-start font-medium px-4 py-3.5">{t(locale, 'finVendorLabel')}</th>
                      <th className="text-start font-medium px-4 py-3.5">{t(locale, 'invDestWarehouseCol')}</th>
                      <th className="text-start font-medium px-4 py-3.5">{t(locale, 'invPoReceiptProgress')}</th>
                      <th className="text-start font-medium px-4 py-3.5">{t(locale, 'status')}</th>
                      <th className="text-end font-medium px-4 py-3.5">{t(locale, 'total')}</th>
                      <th className="text-end font-medium px-6 py-3.5">{t(locale, 'actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                    {purchaseOrdersQuery.items.map((po) => {
                      const vendor = partyMap.get(po.vendorId);
                      const wh = warehouseMap.get(po.warehouseId);
                      const orderedTotal = po.lines.reduce((s, l) => s + l.orderedQty, 0);
                      const receivedTotal = po.lines.reduce((s, l) => s + l.receivedQty, 0);
                      const linkedBill = po.linkedBillId
                        ? state.vendorBills.find((b) => b.id === po.linkedBillId)
                        : undefined;

                      return (
                        <tr key={po.id} className="hover:bg-[#f5f5f7]/60 transition-colors dark:hover:bg-[#2c2c2e]/60">
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="font-mono text-[13px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                              {po.number}
                            </div>
                            <div className="text-[11px] text-[#86868b] tabular-nums dark:text-[#8e8e93]">
                              {formatDate(po.createdAt, calendar, locale)}
                              {po.expectedDate && (
                                <> · {t(locale, 'invExpectedPrefix')} {formatDate(po.expectedDate, calendar, locale)}</>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-4 font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                            {vendor ? pickText(vendor.name, locale) : '—'}
                          </td>
                          <td className="px-4 py-4 text-[12.5px] text-[#424245] whitespace-nowrap dark:text-[#d1d1d6]">
                            {wh ? `${wh.code} · ${pickText(wh.name, locale)}` : '—'}
                          </td>
                          <td className="px-4 py-4 text-[12.5px] tabular-nums">
                            <div className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                              {formatNumber(receivedTotal, locale)} / {formatNumber(orderedTotal, locale)}{' '}
                              {t(locale, 'invUnitsLabel')}
                            </div>
                            <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                              {formatNumber(po.lines.length, locale)} {t(locale, 'itemsSummary')}
                            </div>
                          </td>
                          <td className="px-4 py-4 whitespace-nowrap text-[12.5px] font-medium">
                            <span
                              className={
                                po.status === 'received'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : po.status === 'partial_received' || po.status === 'ordered'
                                    ? 'text-[#0066cc] dark:text-[#2997ff]'
                                    : po.status === 'cancelled'
                                      ? 'text-rose-600 dark:text-rose-400'
                                      : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                              }
                            >
                              {tPurchaseOrderStatus(locale, po.status)}
                            </span>
                            {linkedBill && (
                              <div className="font-mono text-[11px] text-emerald-700 mt-0.5 dark:text-emerald-400">
                                → {linkedBill.number}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-4 text-end font-mono tabular-nums font-semibold text-[#1d1d1f] whitespace-nowrap dark:text-[#f5f5f7]">
                            {formatMoney(po.totalUsd, currency, locale)}
                          </td>
                          <td className="px-6 py-4 text-end whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {canWriteInventory && po.status === 'draft' && (
                                <button
                                  type="button"
                                  onClick={() => updatePurchaseOrderStatus(po.id, 'ordered')}
                                  className="px-3 py-1.5 text-[12px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                                >
                                  {t(locale, 'invMarkOrderedBtn')}
                                </button>
                              )}
                              {canWriteInventory &&
                                (po.status === 'ordered' || po.status === 'partial_received') && (
                                  <button
                                    type="button"
                                    onClick={() => openReceivePoModal(po)}
                                    className="px-3.5 py-1.5 text-[12px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1 transition-colors"
                                  >
                                    <PackageCheck className="w-3.5 h-3.5" />
                                    {t(locale, 'invReceiveGoodsBtn')}
                                  </button>
                                )}
                              {(canWriteInventory || canPayFinance) &&
                                !po.linkedBillId &&
                                po.status !== 'cancelled' && (
                                  <button
                                    type="button"
                                    onClick={() => createVendorBill({ purchaseOrderId: po.id })}
                                    className="px-3 py-1.5 text-[12px] font-medium text-[#0066cc] bg-[#0071e3]/10 hover:bg-[#0071e3]/15 rounded-full inline-flex items-center gap-1 transition-colors dark:text-[#2997ff]"
                                  >
                                    <Receipt className="w-3.5 h-3.5" />
                                    {t(locale, 'invIssueVendorBillBtn')}
                                  </button>
                                )}
                              {canWriteInventory &&
                                (po.status === 'draft' || po.status === 'ordered') && (
                                  <button
                                    type="button"
                                    onClick={() => updatePurchaseOrderStatus(po.id, 'cancelled')}
                                    className="px-2.5 py-1.5 text-[12px] font-medium text-rose-700 hover:bg-rose-50 rounded-full transition-colors dark:text-rose-400 dark:hover:bg-rose-500/15"
                                  >
                                    {t(locale, 'invCancelPoBtn')}
                                  </button>
                                )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          />
          <PaginationBar
            page={purchaseOrdersQuery.page}
            pageSize={purchaseOrdersQuery.pageSize}
            total={purchaseOrdersQuery.total}
            totalPages={purchaseOrdersQuery.totalPages}
            loading={purchaseOrdersQuery.loading}
            onPageChange={setPoPage}
            onPageSizeChange={setPoPageSize}
          />
        </section>
      )}

      {/* ==================== MODAL: NEW CATALOG ITEM ==================== */}
      {newItemOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setNewItemOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl bg-white border border-[#d2d2d7] rounded-[24px] p-6 sm:p-7 space-y-5 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6 dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'newCatalogItem')}
              </h3>
              <button
                type="button"
                onClick={() => setNewItemOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] hover:text-[#1d1d1f] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateItem} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'catalogSkuLabel')}
                  </label>
                  <input
                    required
                    minLength={2}
                    maxLength={40}
                    pattern="[A-Za-z0-9_-]+"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder="BY-SKU-01"
                    dir="ltr"
                    className={`${PILL_INPUT} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'invBarcodeLabel')}
                  </label>
                  <input
                    maxLength={80}
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    placeholder="6260123456789"
                    dir="ltr"
                    className={`${PILL_INPUT} font-mono`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'catalogTypeLabel')}
                  </label>
                  <select
                    value={itemType}
                    onChange={(e) => {
                      const next = e.target.value as CatalogItemType;
                      setItemType(next);
                      setTrackInventory(next === 'PHYSICAL_PRODUCT');
                    }}
                    className={PILL_SELECT}
                  >
                    <option value="PHYSICAL_PRODUCT">{t(locale, 'physicalProduct')}</option>
                    <option value="SERVICE">{t(locale, 'serviceItem')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'invCategoryCol')}
                  </label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className={PILL_SELECT}
                  >
                    <option value="">{t(locale, 'invNoCategoryOption')}</option>
                    {state.categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {pickText(cat.name, locale)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                  {t(locale, 'catalogItemNameLabel')}
                </label>
                <input
                  required
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder={t(locale, 'catalogItemNamePh')}
                  className={PILL_INPUT}
                />
              </div>

              <div>
                <ImageUploadField
                  category="products"
                  compact
                  label={t(locale, 'webProductImageUrl')}
                  value={itemImageUrl}
                  onChange={setItemImageUrl}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'invCostPriceLabel')} ({currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={costPriceInput}
                    onChange={(e) => setCostPriceInput(e.target.value)}
                    dir="ltr"
                    className={`${PILL_INPUT} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'catalogPriceLabel')} ({currency})
                  </label>
                  <input
                    required
                    type="number"
                    min={0}
                    step="any"
                    value={unitPriceInput}
                    onChange={(e) => setUnitPriceInput(e.target.value)}
                    dir="ltr"
                    className={`${PILL_INPUT} tabular-nums`}
                  />
                </div>
              </div>

              {itemType === 'PHYSICAL_PRODUCT' && (
                <div className="space-y-3 pt-1">
                  <label className="inline-flex items-center gap-2 text-[13px] text-[#1d1d1f] dark:text-[#f5f5f7]">
                    <input
                      type="checkbox"
                      checked={trackInventory}
                      onChange={(e) => setTrackInventory(e.target.checked)}
                      className="rounded border-[#d2d2d7] text-[#0071e3] dark:border-[#38383a] dark:text-[#2997ff]"
                    />
                    <span>{t(locale, 'catalogTrackInventoryLabel')}</span>
                  </label>

                  {trackInventory && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                          {t(locale, 'catalogInitialStockLabel')}
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={stockOnHand}
                          onChange={(e) => setStockOnHand(e.target.value)}
                          dir="ltr"
                          className={`${PILL_INPUT} tabular-nums`}
                        />
                      </div>
                      <div>
                        <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                          {t(locale, 'catalogReorderPointLabel')}
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={reorderPoint}
                          onChange={(e) => setReorderPoint(e.target.value)}
                          dir="ltr"
                          className={`${PILL_INPUT} tabular-nums`}
                        />
                      </div>
                      <div>
                        <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                          {t(locale, 'invTargetWarehouseLabel')}
                        </label>
                        <select
                          value={itemWarehouseId}
                          onChange={(e) => setItemWarehouseId(e.target.value)}
                          className={PILL_SELECT}
                        >
                          {state.warehouses.map((wh) => (
                            <option key={wh.id} value={wh.id}>
                              {wh.code} · {pickText(wh.name, locale)}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setNewItemOpen(false)}
                  className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={creatingItem}
                  className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
                >
                  {creatingItem ? t(locale, 'catalogCreatingBtn') : t(locale, 'catalogCreateBtn')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: EDIT CATALOG ITEM ==================== */}
      {editItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
          onClick={() => setEditItem(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-5 shadow-[0_24px_60px_rgba(0,0,0,0.22)] dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <div>
                <h3 className="font-display text-[18px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'invEditItemTitle')}
                </h3>
                <div className="text-[12px] text-[#6e6e73] font-mono dark:text-[#a1a1a6]">
                  {editItem.sku} · {pickText(editItem.name, locale)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditItem(null)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleEditItemSubmit} className="space-y-4">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                  {t(locale, 'invBarcodeLabel')}
                </label>
                <input
                  value={editBarcode}
                  onChange={(e) => setEditBarcode(e.target.value)}
                  dir="ltr"
                  className={`${PILL_INPUT} font-mono`}
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                  {t(locale, 'invCategoryCol')}
                </label>
                <select
                  value={editCategoryId}
                  onChange={(e) => setEditCategoryId(e.target.value)}
                  className={PILL_SELECT}
                >
                  <option value="">{t(locale, 'invNoCategoryOption')}</option>
                  {state.categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {pickText(cat.name, locale)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'invCostPriceLabel')} ({currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={editCostInput}
                    onChange={(e) => setEditCostInput(e.target.value)}
                    dir="ltr"
                    className={`${PILL_INPUT} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'catalogPriceLabel')} ({currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={editPriceInput}
                    onChange={(e) => setEditPriceInput(e.target.value)}
                    dir="ltr"
                    className={`${PILL_INPUT} tabular-nums`}
                  />
                </div>
              </div>

              {editItem.trackInventory && (
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'catalogReorderPointLabel')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editReorder}
                    onChange={(e) => setEditReorder(e.target.value)}
                    dir="ltr"
                    className={`${PILL_INPUT} tabular-nums`}
                  />
                </div>
              )}

              <div>
                <ImageUploadField
                  category="products"
                  compact
                  label={t(locale, 'webProductImageUrl')}
                  value={editImageUrl}
                  onChange={setEditImageUrl}
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditItem(null)}
                  className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={editBusy}
                  className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
                >
                  {editBusy ? t(locale, 'savingEllipsis') : t(locale, 'saveChanges')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: MANAGE CATEGORIES ==================== */}
      {catModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
          onClick={() => setCatModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-5 shadow-[0_24px_60px_rgba(0,0,0,0.22)] dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <h3 className="font-display text-[18px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'invManageCategoriesBtn')}
              </h3>
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-56 overflow-y-auto divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
              {state.categories.length === 0 ? (
                <div className="py-6 text-center text-[13px] text-[#86868b] dark:text-[#8e8e93]">
                  {t(locale, 'noResults')}
                </div>
              ) : (
                state.categories.map((cat) => {
                  const count =
                    cat.itemCount ?? state.catalog.filter((i) => i.categoryId === cat.id).length;
                  return (
                    <div key={cat.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-[13.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {pickText(cat.name, locale)}
                        </div>
                        <div className="text-[11.5px] text-[#86868b] font-mono dark:text-[#8e8e93]">
                          {cat.slug} · {formatNumber(count, locale)} {t(locale, 'itemsSummary')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingDeleteCategory({
                            id: cat.id,
                            name: pickText(cat.name, locale),
                          })
                        }
                        aria-label={t(locale, 'remove')}
                        className="p-1.5 text-[#86868b] hover:text-rose-600 transition-colors dark:text-[#8e8e93] dark:hover:text-rose-300"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <form onSubmit={handleCreateCategory} className="pt-3 border-t border-[#e5e5ea] flex items-center gap-2.5 dark:border-[#2c2c2e]">
              <input
                required
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder={t(locale, 'invCategoryNamePh')}
                className={`${PILL_INPUT} flex-1`}
              />
              <button
                type="submit"
                disabled={catBusy || !newCatName.trim()}
                className="px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-60 rounded-full whitespace-nowrap"
              >
                {catBusy ? t(locale, 'savingEllipsis') : t(locale, 'invAddCategoryBtn')}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: PRODUCT VARIANTS MATRIX MANAGER ==================== */}
      {variantItem && (
        <VariantMatrixModal
          item={variantItem}
          warehouses={state.warehouses}
          defaultWarehouseId={defaultWarehouseId}
          locale={locale}
          currency={currency}
          actionError={actionError}
          onClose={() => setVariantItemId(null)}
          onSaveMatrix={(payload) => syncProductVariantMatrix(variantItem.id, payload)}
          onAddSingleVariant={(payload) => createProductVariant(variantItem.id, payload)}
          onDeleteVariant={(variantId) => deleteProductVariant(variantItem.id, variantId)}
        />
      )}

      {/* ==================== MODAL: NEW WAREHOUSE ==================== */}
      {whModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
          onClick={() => setWhModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-5 shadow-[0_24px_60px_rgba(0,0,0,0.22)] dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <h3 className="font-display text-[18px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'invNewWarehouseBtn')}
              </h3>
              <button
                type="button"
                onClick={() => setWhModalOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateWarehouse} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'invWarehouseCodeLabel')}
                  </label>
                  <input
                    required
                    minLength={2}
                    maxLength={24}
                    pattern="[A-Za-z0-9_-]+"
                    value={whCode}
                    onChange={(e) => setWhCode(e.target.value)}
                    placeholder="WH-WEST"
                    dir="ltr"
                    className={`${PILL_INPUT} font-mono`}
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-[13px] text-[#1d1d1f] dark:text-[#f5f5f7]">
                    <input
                      type="checkbox"
                      checked={whIsDefault}
                      onChange={(e) => setWhIsDefault(e.target.checked)}
                      className="rounded border-[#d2d2d7] text-[#0071e3] dark:border-[#38383a] dark:text-[#2997ff]"
                    />
                    <span>{t(locale, 'invDefaultWarehouseBadge')}</span>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'invWarehouseNameLabel')}
                  </label>
                  <input
                    required
                    value={whName}
                    onChange={(e) => setWhName(e.target.value)}
                    placeholder={t(locale, 'invWarehouseNamePh')}
                    className={PILL_INPUT}
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'city')}
                  </label>
                  <input
                    required
                    value={whCity}
                    onChange={(e) => setWhCity(e.target.value)}
                    placeholder={t(locale, 'invCityPh')}
                    className={PILL_INPUT}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                  {t(locale, 'invAddressOptionalLabel')}
                </label>
                <input
                  value={whAddress}
                  onChange={(e) => setWhAddress(e.target.value)}
                  className={PILL_INPUT}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setWhModalOpen(false)}
                  className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={whBusy || !whCode.trim() || !whName.trim()}
                  className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
                >
                  {whBusy ? t(locale, 'savingEllipsis') : t(locale, 'create')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: RECORD STOCK MOVEMENT ==================== */}
      {movModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setMovModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-5 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6 overflow-visible dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <h3 className="font-display text-[18px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'invRecordMovementBtn')}
              </h3>
              <button
                type="button"
                onClick={() => setMovModalOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleRecordMovement} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'invMovementTypeLabel')}
                  </label>
                  <select
                    value={movType}
                    onChange={(e) => setMovType(e.target.value as ManualMovementType)}
                    className={PILL_SELECT}
                  >
                    <option value="transfer">{tStockMovementType(locale, 'transfer')}</option>
                    <option value="receipt">{tStockMovementType(locale, 'receipt')}</option>
                    <option value="issue">{tStockMovementType(locale, 'issue')}</option>
                    <option value="adjustment">{tStockMovementType(locale, 'adjustment')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'quantity')}
                  </label>
                  <input
                    required
                    type="number"
                    min={1}
                    value={movQty}
                    onChange={(e) => setMovQty(e.target.value)}
                    dir="ltr"
                    className={`${PILL_INPUT} tabular-nums`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                  {t(locale, 'invItemCol')}
                </label>
                <SearchableSelect<CatalogItem>
                  resource="catalog"
                  filters={{ itemType: 'PHYSICAL_PRODUCT' }}
                  value={movItemId}
                  selectedLabel={movSelectedItem ? pickText(movSelectedItem.name, locale) : undefined}
                  selectedSublabel={movSelectedItem?.sku}
                  getOptionId={(c) => c.id}
                  getOptionLabel={(c) => pickText(c.name, locale)}
                  getOptionSublabel={(c) => `${c.sku} · ${formatNumber(c.stockOnHand, locale)}`}
                  onChange={(id, item) => {
                    setMovItemId(id);
                    setMovSelectedItem(item);
                    setMovVariantId('');
                  }}
                />
              </div>

              {(movSelectedItem?.variants?.length ?? 0) > 0 && (
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'invVariantOptionalLabel')}
                  </label>
                  <select
                    value={movVariantId}
                    onChange={(e) => setMovVariantId(e.target.value)}
                    className={PILL_SELECT}
                  >
                    <option value="">{t(locale, 'invBaseItemOption')}</option>
                    {movSelectedItem?.variants?.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.sku} · {pickText(v.name, locale)}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {movType === 'adjustment' && (
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'invAdjustmentDirLabel')}
                  </label>
                  <select
                    value={movAdjDirection}
                    onChange={(e) => setMovAdjDirection(e.target.value as 'add' | 'remove')}
                    className={PILL_SELECT}
                  >
                    <option value="add">{t(locale, 'invAdjustmentAdd')}</option>
                    <option value="remove">{t(locale, 'invAdjustmentRemove')}</option>
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(movType === 'transfer' ||
                  movType === 'issue' ||
                  (movType === 'adjustment' && movAdjDirection === 'remove')) && (
                  <div>
                    <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                      {t(locale, 'invFromWarehouseLabel')}
                    </label>
                    <select
                      required
                      value={movFromWhId}
                      onChange={(e) => setMovFromWhId(e.target.value)}
                      className={PILL_SELECT}
                    >
                      {state.warehouses.map((wh) => (
                        <option key={wh.id} value={wh.id}>
                          {wh.code} · {pickText(wh.name, locale)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {(movType === 'transfer' ||
                  movType === 'receipt' ||
                  (movType === 'adjustment' && movAdjDirection === 'add')) && (
                  <div>
                    <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                      {t(locale, 'invToWarehouseLabel')}
                    </label>
                    <select
                      required
                      value={movToWhId}
                      onChange={(e) => setMovToWhId(e.target.value)}
                      className={PILL_SELECT}
                    >
                      {state.warehouses.map((wh) => (
                        <option key={wh.id} value={wh.id}>
                          {wh.code} · {pickText(wh.name, locale)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                  {t(locale, 'notesLabel')}
                </label>
                <textarea
                  rows={2}
                  value={movNote}
                  onChange={(e) => setMovNote(e.target.value)}
                  className={ROUNDED_TEXTAREA}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setMovModalOpen(false)}
                  className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={movBusy || !movItemId}
                  className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
                >
                  {movBusy ? t(locale, 'savingEllipsis') : t(locale, 'invCommitMovementBtn')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: NEW PURCHASE ORDER ==================== */}
      {poModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setPoModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-5 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6 overflow-visible dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <h3 className="font-display text-[18px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'invNewPoBtn')}
              </h3>
              <button
                type="button"
                onClick={() => setPoModalOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreatePoSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'finVendorLabel')}
                  </label>
                  <SearchableSelect<Party>
                    resource="parties"
                    value={poVendorId}
                    selectedLabel={poVendorLabel || undefined}
                    getOptionId={(p) => p.id}
                    getOptionLabel={(p) => pickText(p.name, locale)}
                    getOptionSublabel={(p) => p.code}
                    onChange={(id, p) => {
                      setPoVendorId(id);
                      setPoVendorLabel(p ? pickText(p.name, locale) : '');
                    }}
                  />
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'invDestWarehouseCol')}
                  </label>
                  <select
                    required
                    value={poWarehouseId}
                    onChange={(e) => setPoWarehouseId(e.target.value)}
                    className={PILL_SELECT}
                  >
                    {state.warehouses.map((wh) => (
                      <option key={wh.id} value={wh.id}>
                        {wh.code} · {pickText(wh.name, locale)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'invExpectedDeliveryLabel')}
                  </label>
                  <DatePicker
                    value={poExpectedDate}
                    onChange={setPoExpectedDate}
                    className={PILL_INPUT}
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-[13px] text-[#1d1d1f] dark:text-[#f5f5f7]">
                    <input
                      type="checkbox"
                      checked={poMarkOrdered}
                      onChange={(e) => setPoMarkOrdered(e.target.checked)}
                      className="rounded border-[#d2d2d7] text-[#0071e3] dark:border-[#38383a] dark:text-[#2997ff]"
                    />
                    <span>{t(locale, 'invSendOrderImmediatelyLabel')}</span>
                  </label>
                </div>
              </div>

              {/* PO Line Items */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-[12px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {t(locale, 'invPoLinesTitle')}
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setPoLines((prev) => [
                        ...prev,
                        { itemId: '', itemLabel: '', variantId: '', description: '', orderedQty: '1', unitCostInput: '' },
                      ])
                    }
                    className="text-[12px] font-medium text-[#0066cc] hover:underline dark:text-[#2997ff]"
                  >
                    + {t(locale, 'finAddLineBtn')}
                  </button>
                </div>

                {poLines.map((line, idx) => {
                  const chosenItem = line.itemId ? catalogMap.get(line.itemId) : undefined;
                  return (
                    <div
                      key={idx}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                    >
                      <div className="sm:col-span-5">
                        <SearchableSelect<CatalogItem>
                          resource="catalog"
                          size="sm"
                          value={line.itemId}
                          selectedLabel={line.itemLabel || undefined}
                          getOptionId={(c) => c.id}
                          getOptionLabel={(c) => pickText(c.name, locale)}
                          getOptionSublabel={(c) => c.sku}
                          onChange={(itemId, item) => {
                            setPoLines((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? {
                                      ...row,
                                      itemId,
                                      itemLabel: item ? pickText(item.name, locale) : '',
                                      variantId: '',
                                      description: item ? pickText(item.name, locale) : '',
                                      unitCostInput: item
                                        ? usdToCurrencyDisplayNumber(
                                            item.costPriceUsd && item.costPriceUsd > 0
                                              ? item.costPriceUsd
                                              : item.unitPriceUsd * 0.65,
                                            currency,
                                          )
                                        : row.unitCostInput,
                                    }
                                  : row,
                              ),
                            );
                          }}
                        />
                      </div>

                      <div className="sm:col-span-2">
                        {(chosenItem?.variants?.length ?? 0) > 0 ? (
                          <select
                            value={line.variantId}
                            onChange={(e) =>
                              setPoLines((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, variantId: e.target.value } : row,
                                ),
                              )
                            }
                            className={PILL_SELECT}
                          >
                            <option value="">—</option>
                            {chosenItem?.variants?.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.sku}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            value={line.description}
                            onChange={(e) =>
                              setPoLines((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, description: e.target.value } : row,
                                ),
                              )
                            }
                            placeholder={t(locale, 'finQuoteLineDescPh')}
                            className={PILL_INPUT}
                          />
                        )}
                      </div>

                      <div className="sm:col-span-2">
                        <input
                          type="number"
                          required
                          min={1}
                          value={line.orderedQty}
                          onChange={(e) =>
                            setPoLines((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, orderedQty: e.target.value } : row,
                              ),
                            )
                          }
                          placeholder={t(locale, 'quantity')}
                          dir="ltr"
                          className={`${PILL_INPUT} tabular-nums text-center`}
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <input
                          type="number"
                          required
                          min={0}
                          step="any"
                          value={line.unitCostInput}
                          onChange={(e) =>
                            setPoLines((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, unitCostInput: e.target.value } : row,
                              ),
                            )
                          }
                          placeholder={t(locale, 'invUnitCostLabel')}
                          dir="ltr"
                          className={`${PILL_INPUT} tabular-nums`}
                        />
                      </div>

                      <div className="sm:col-span-1 flex justify-end">
                        {poLines.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setPoLines((prev) => prev.filter((_, i) => i !== idx))
                            }
                            aria-label={t(locale, 'remove')}
                            className="p-1 text-[#86868b] hover:text-rose-600 dark:text-[#8e8e93] dark:hover:text-rose-300"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                  {t(locale, 'notesLabel')}
                </label>
                <textarea
                  rows={2}
                  value={poNotes}
                  onChange={(e) => setPoNotes(e.target.value)}
                  className={ROUNDED_TEXTAREA}
                />
              </div>

              <div className="bg-[#f5f5f7]/70 rounded-[14px] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[13px] dark:bg-[#2c2c2e]/70">
                <div className="text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                  {t(locale, 'subtotal')}: {formatMoney(poPreview.subtotalUsd, currency, locale)} ·{' '}
                  {t(locale, 'tax')} ({(poPreview.taxRate * 100).toFixed(1)}%):{' '}
                  {formatMoney(poPreview.taxUsd, currency, locale)}
                </div>
                <div className="font-semibold text-[15px] text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                  {t(locale, 'total')}: {formatMoney(poPreview.totalUsd, currency, locale)}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPoModalOpen(false)}
                  className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={poBusy || !poVendorId || !poWarehouseId || poLines.every((l) => !l.itemId)}
                  className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
                >
                  {poBusy ? t(locale, 'savingEllipsis') : t(locale, 'create')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: RECEIVE PURCHASE ORDER GOODS ==================== */}
      {receiveTargetPo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setReceiveTargetPo(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-5 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6 dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <div>
                <h3 className="font-display text-[18px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'invReceiveGoodsBtn')}
                </h3>
                <div className="text-[12px] text-[#6e6e73] font-mono dark:text-[#a1a1a6]">
                  {receiveTargetPo.number} ·{' '}
                  {warehouseMap.get(receiveTargetPo.warehouseId)?.code ?? receiveTargetPo.warehouseId}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReceiveTargetPo(null)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleReceivePoSubmit} className="space-y-4">
              <div className="space-y-3">
                {receiveTargetPo.lines.map((line) => {
                  const key = `${line.itemId}:${line.variantId ?? ''}`;
                  const rem = Math.max(0, line.orderedQty - line.receivedQty);
                  const cat = catalogMap.get(line.itemId);
                  return (
                    <div
                      key={key}
                      className="flex items-center justify-between gap-3 bg-[#f5f5f7]/60 rounded-[14px] px-4 py-2.5 dark:bg-[#2c2c2e]/60"
                    >
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                          {cat ? pickText(cat.name, locale) : line.description}
                        </div>
                        <div className="text-[11.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                          {t(locale, 'invPoReceiptProgress')}: {formatNumber(line.receivedQty, locale)} /{' '}
                          {formatNumber(line.orderedQty, locale)}
                        </div>
                      </div>
                      <input
                        type="number"
                        min={0}
                        max={rem}
                        value={receiveQtyMap[key] ?? '0'}
                        onChange={(e) =>
                          setReceiveQtyMap((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                        dir="ltr"
                        className="w-24 px-3 py-1.5 text-[13px] tabular-nums text-center bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                      />
                    </div>
                  );
                })}
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                  {t(locale, 'notesLabel')}
                </label>
                <textarea
                  rows={2}
                  value={receiveNote}
                  onChange={(e) => setReceiveNote(e.target.value)}
                  className={ROUNDED_TEXTAREA}
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setReceiveTargetPo(null)}
                  className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={receiveBusy}
                  className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
                >
                  {receiveBusy ? t(locale, 'savingEllipsis') : t(locale, 'invCommitReceiptBtn')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: LOW-STOCK REORDER PO ==================== */}
      {reorderModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setReorderModalOpen(false)}
        >
          <form
            onSubmit={handleSubmitReorderPo}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6 dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'invReorderPoTitle')}
              </h3>
              <button
                type="button"
                onClick={() => setReorderModalOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'invVendorLabel')}
                </label>
                <select
                  required
                  value={reorderVendorId}
                  onChange={(e) => setReorderVendorId(e.target.value)}
                  className={PILL_SELECT}
                >
                  {vendorOptions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {pickText(v.name, locale)} ({v.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'invWarehouseLabel')}
                </label>
                <select
                  required
                  value={reorderWarehouseId}
                  onChange={(e) => setReorderWarehouseId(e.target.value)}
                  className={PILL_SELECT}
                >
                  {state.warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.code} · {pickText(w.name, locale)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2 max-h-56 overflow-y-auto">
              {lowStockItems.map((item) => {
                const checked = reorderItemIds.includes(item.id);
                const avail = item.stockOnHand - item.stockReserved;
                return (
                  <label
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 bg-[#f5f5f7]/70 rounded-[14px] cursor-pointer dark:bg-[#2c2c2e]/70"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setReorderItemIds((prev) =>
                            checked
                              ? prev.filter((id) => id !== item.id)
                              : [...prev, item.id],
                          )
                        }
                        className="w-4 h-4 accent-[#0071e3]"
                      />
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                          {pickText(item.name, locale)}
                        </div>
                        <div className="text-[11.5px] font-mono text-[#6e6e73] dark:text-[#a1a1a6]">
                          {item.sku}
                        </div>
                      </div>
                    </div>
                    <span className="text-[12px] text-amber-700 font-medium tabular-nums shrink-0 dark:text-amber-400">
                      {formatNumber(avail, locale)} / {formatNumber(item.reorderPoint, locale)}
                    </span>
                  </label>
                );
              })}
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                {t(locale, 'notesLabel')}
              </label>
              <textarea
                rows={2}
                value={reorderNotes}
                onChange={(e) => setReorderNotes(e.target.value)}
                className={ROUNDED_TEXTAREA}
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setReorderModalOpen(false)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={reorderBusy || !reorderVendorId || !reorderWarehouseId || reorderItemIds.length === 0}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
              >
                {reorderBusy ? t(locale, 'savingEllipsis') : t(locale, 'invCreateReorderPoBtn')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MODAL: CSV IMPORT CATALOG ==================== */}
      {csvModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setCsvModalOpen(false)}
        >
          <form
            onSubmit={handleImportCatalogCsv}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6 dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'csvImportCatalogTitle')}
              </h3>
              <button
                type="button"
                onClick={() => setCsvModalOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="text-[12px] text-[#6e6e73] font-mono bg-[#f5f5f7] p-3 rounded-[12px] dark:text-[#a1a1a6] dark:bg-[#2c2c2e]" dir="ltr">
              sku, name, itemType, unitPriceUsd, costPriceUsd, stockOnHand, reorderPoint
            </div>

            <div>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  file.text().then((txt) => setCsvText(txt));
                }}
                className="text-[12.5px] text-[#424245] dark:text-[#d1d1d6]"
              />
            </div>

            <textarea
              rows={6}
              required
              dir="ltr"
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={t(locale, 'csvPastePlaceholder')}
              className={ROUNDED_TEXTAREA + ' font-mono text-[12.5px]'}
            />

            {csvResult && (
              <div className="p-3.5 bg-[#f5f5f7] rounded-[14px] space-y-1 text-[12.5px] dark:bg-[#2c2c2e]">
                <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'csvImportResultLabel')}: {csvResult.importedCount} ·{' '}
                  {t(locale, 'csvSkippedLabel')}: {csvResult.skippedCount}
                </div>
                {csvResult.errors.slice(0, 5).map((err, i) => (
                  <div key={i} className="text-rose-700 font-mono text-[11.5px] dark:text-rose-400">
                    #{err.row}: {err.message}
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCsvModalOpen(false)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                {t(locale, 'close')}
              </button>
              <button
                type="submit"
                disabled={csvImporting || !csvText.trim()}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
              >
                {csvImporting ? t(locale, 'savingEllipsis') : t(locale, 'csvImportBtn')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MODAL: EDIT CATEGORY ==================== */}
      {editingCategoryId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
          onClick={() => setEditingCategoryId(null)}
        >
          <form
            onSubmit={handleUpdateCategorySubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <h3 className="font-display text-[17px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'invEditCategoryTitle')}
              </h3>
              <button
                type="button"
                onClick={() => setEditingCategoryId(null)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'invCategoryCol')}
                </label>
                <input
                  required
                  value={editCatName}
                  onChange={(e) => setEditCatName(e.target.value)}
                  placeholder={t(locale, 'invCategoryNamePh')}
                  className={PILL_INPUT}
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'invCategorySlugLabel')}
                </label>
                <input
                  value={editCatSlug}
                  onChange={(e) => setEditCatSlug(e.target.value)}
                  dir="ltr"
                  className={`${PILL_INPUT} font-mono`}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingCategoryId(null)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={editCatBusy || !editCatName.trim()}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
              >
                {editCatBusy ? t(locale, 'savingEllipsis') : t(locale, 'saveChanges')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MODAL: BULK RESTOCK ==================== */}
      {bulkRestockOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
          onClick={() => setBulkRestockOpen(false)}
        >
          <form
            onSubmit={handleBulkRestockSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3 dark:border-[#38383a]/60">
              <h3 className="font-display text-[17px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'invBulkRestockModalTitle')}
              </h3>
              <button
                type="button"
                onClick={() => setBulkRestockOpen(false)}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                {t(locale, 'invBulkRestockQtyLabel')}
              </label>
              <input
                type="number"
                required
                min={1}
                max={100000}
                dir="ltr"
                value={bulkRestockQty}
                onChange={(e) => setBulkRestockQty(e.target.value)}
                className={`${PILL_INPUT} tabular-nums`}
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setBulkRestockOpen(false)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={bulkBusy}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
              >
                {bulkBusy ? t(locale, 'savingEllipsis') : t(locale, 'invBulkRestock')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MODAL: BULK PRICE PERCENT ADJUST ==================== */}
      {bulkPriceOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
          onClick={() => setBulkPriceOpen(false)}
        >
          <form
            onSubmit={handleBulkPriceSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3 dark:border-[#38383a]/60">
              <h3 className="font-display text-[17px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'invBulkPriceModalTitle')}
              </h3>
              <button
                type="button"
                onClick={() => setBulkPriceOpen(false)}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                {t(locale, 'invBulkPricePercentLabel')}
              </label>
              <input
                type="number"
                required
                min={-90}
                max={1000}
                step="0.5"
                dir="ltr"
                value={bulkPricePercent}
                onChange={(e) => setBulkPricePercent(e.target.value)}
                className={`${PILL_INPUT} tabular-nums`}
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setBulkPriceOpen(false)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={bulkBusy}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
              >
                {bulkBusy ? t(locale, 'savingEllipsis') : t(locale, 'saveChanges')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MODAL: CONFIRM BULK DELETE ==================== */}
      {bulkDeleteConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
          onClick={() => setBulkDeleteConfirmOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <h3 className="font-display text-[17px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {t(locale, 'invBulkDeleteConfirmTitle')} (
              {formatNumber(selectedItemIds.length, locale)})
            </h3>
            <p className="text-[13px] text-[#6e6e73] leading-relaxed dark:text-[#a1a1a6]">
              {t(locale, 'invBulkDeleteConfirmDesc')}
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setBulkDeleteConfirmOpen(false)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => void handleBulkDeleteConfirm()}
                className="px-5 py-2 text-[13px] font-medium text-white bg-rose-600 rounded-full hover:bg-rose-700 disabled:opacity-60"
              >
                {bulkBusy ? t(locale, 'savingEllipsis') : t(locale, 'invBulkDelete')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: CONFIRM SINGLE DELETE ==================== */}
      {singleDeleteItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
          onClick={() => setSingleDeleteItem(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <h3 className="font-display text-[17px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {t(locale, 'invSingleDeleteConfirmTitle')}
            </h3>
            <p className="text-[13px] text-[#6e6e73] leading-relaxed dark:text-[#a1a1a6]">
              {t(locale, 'invSingleDeleteConfirmDesc')}{' '}
              <span className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                ({pickText(singleDeleteItem.name, locale)})
              </span>
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSingleDeleteItem(null)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="button"
                disabled={singleDeleteBusy}
                onClick={() => void handleSingleDeleteConfirm()}
                className="px-5 py-2 text-[13px] font-medium text-white bg-rose-600 rounded-full hover:bg-rose-700 disabled:opacity-60"
              >
                {singleDeleteBusy ? t(locale, 'savingEllipsis') : t(locale, 'remove')}
              </button>
            </div>
          </div>
        </div>
      )}
      <ProductDetailDrawer
        item={selectedProduct}
        canWrite={canWriteInventory}
        onClose={() => setSelectedProductId(null)}
        onEdit={(item) => {
          setSelectedProductId(null);
          openEditModal(item);
        }}
        onAdjustStock={(item) => {
          setSelectedProductId(null);
          openMovementModal();
          setMovItemId(item.id);
          setMovSelectedItem(item);
        }}
        onDelete={(item) => {
          setSelectedProductId(null);
          clearActionError();
          setSingleDeleteItem(item);
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteCategory)}
        locale={locale}
        title={locale === 'fa' ? 'حذف دسته‌بندی کالا؟' : 'Delete product category?'}
        description={
          pendingDeleteCategory
            ? locale === 'fa'
              ? `آیا از حذف دسته‌بندی «${pendingDeleteCategory.name}» مطمئن هستید؟ کالاهای این دسته بدون دسته‌بندی باقی می‌مانند.`
              : `Are you sure you want to delete category "${pendingDeleteCategory.name}"? Items in this category will remain uncategorized.`
            : undefined
        }
        onCancel={() => setPendingDeleteCategory(null)}
        onConfirm={async () => {
          if (!pendingDeleteCategory) return;
          await deleteCategory(pendingDeleteCategory.id);
          setPendingDeleteCategory(null);
        }}
      />

      <PrintableReportModal
        open={stockReportOpen}
        onClose={() => setStockReportOpen(false)}
        title={
          locale === 'fa'
            ? 'گزارش موجودی و ارزش‌گذاری انبار'
            : 'Inventory Stock & Valuation Report'
        }
        subtitle={
          locale === 'fa'
            ? 'وضعیت موجودی کل، رزرو، نقطه سفارش و ارزش تمام‌شده کالاها'
            : 'Stock on hand, reserved units, reorder status, and inventory valuation'
        }
        filenameBase="brandyar-inventory-valuation"
        workspaceName={pickText(state.config.name, locale)}
        locale={locale}
        calendar={calendar}
        metrics={[
          {
            label: locale === 'fa' ? 'کل اقلام کاتالوگ' : 'Total SKUs',
            value: formatNumber(state.catalog.length, locale),
          },
          {
            label: locale === 'fa' ? 'واحدهای موجود' : 'Total Units',
            value: formatNumber(
              state.catalog
                .filter((i) => i.trackInventory)
                .reduce((s, i) => s + i.stockOnHand, 0),
              locale,
            ),
          },
          {
            label: locale === 'fa' ? 'کالاهای کم‌موجودی' : 'Low / Out of Stock',
            value: formatNumber(
              state.catalog.filter(
                (i) => i.trackInventory && i.stockOnHand <= i.reorderPoint,
              ).length,
              locale,
            ),
            tone: 'amber',
          },
          {
            label: locale === 'fa' ? 'ارزش کل موجودی' : 'Stock Valuation',
            value: formatMoney(
              state.catalog
                .filter((i) => i.trackInventory)
                .reduce(
                  (s, i) =>
                    s +
                    i.stockOnHand *
                      ((i.costPriceUsd ?? 0) > 0
                        ? (i.costPriceUsd ?? 0)
                        : i.unitPriceUsd),
                  0,
                ),
              currency,
              locale,
            ),
            tone: 'emerald',
          },
        ]}
        columns={
          locale === 'fa'
            ? [
                { header: 'کد (SKU)', mono: true },
                { header: 'نام کالا' },
                { header: 'دسته‌بندی' },
                { header: 'موجودی', align: 'end' },
                { header: 'قابل فروش', align: 'end' },
                { header: 'وضعیت' },
                { header: 'ارزش موجودی', align: 'end' },
              ]
            : [
                { header: 'SKU', mono: true },
                { header: 'Product' },
                { header: 'Category' },
                { header: 'On Hand', align: 'end' },
                { header: 'Available', align: 'end' },
                { header: 'Status' },
                { header: 'Valuation', align: 'end' },
              ]
        }
        rows={state.catalog.map((item) => {
          const cat = item.categoryId ? categoryMap.get(item.categoryId) : undefined;
          const avail = Math.max(0, item.stockOnHand - item.stockReserved);
          const unitCost =
            (item.costPriceUsd ?? 0) > 0
              ? (item.costPriceUsd ?? 0)
              : item.unitPriceUsd;
          const val = item.trackInventory ? item.stockOnHand * unitCost : 0;
          const statusText = !item.trackInventory
            ? locale === 'fa'
              ? 'خدمت'
              : 'Service'
            : item.stockOnHand <= 0
              ? locale === 'fa'
                ? 'ناموجود'
                : 'Out of Stock'
              : item.stockOnHand <= item.reorderPoint
                ? locale === 'fa'
                  ? 'کم‌موجودی'
                  : 'Low Stock'
                : locale === 'fa'
                  ? 'موجود'
                  : 'In Stock';
          return [
            item.sku,
            pickText(item.name, locale),
            cat ? pickText(cat.name, locale) : '—',
            item.trackInventory ? formatNumber(item.stockOnHand, locale) : '—',
            item.trackInventory ? formatNumber(avail, locale) : '—',
            statusText,
            item.trackInventory ? formatMoney(val, currency, locale) : '—',
          ];
        })}
      />
    </div>
  );
}
