import { type FormEvent, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Boxes,
  Download,
  Edit3,
  Layers,
  Package,
  PackageCheck,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShoppingCart,
  Trash2,
  Upload,
  Warehouse as WarehouseIcon,
  X,
} from 'lucide-react';
import { usePaginatedQuery } from '../../hooks/usePaginatedQuery';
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
import { PaginationBar } from '../ui/PaginationBar';
import { SearchableSelect } from '../ui/SearchableSelect';
import type { InventoryTab } from '../../lib/navigation';

type ManualMovementType = Exclude<StockMovementType, 'po_receipt' | 'sales_issue'>;

interface InventoryViewProps {
  activeTab?: InventoryTab;
  onTabChange?: (tab: InventoryTab) => void;
}

const PILL_INPUT =
  'w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:outline-none focus:bg-white focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors';
const PILL_SELECT =
  'w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:outline-none focus:bg-white focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors';
const ROUNDED_TEXTAREA =
  'w-full px-4 py-2.5 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[18px] focus:outline-none focus:bg-white focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors resize-none';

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

export function InventoryView({ activeTab, onTabChange }: InventoryViewProps = {}) {
  const {
    state,
    hasPermission,
    actionError,
    clearActionError,
    createCatalogItem,
    updateCatalogItem,
    createCategory,
    deleteCategory,
    createProductVariant,
    deleteProductVariant,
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
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // Paginated Queries
  const [catPage, setCatPage] = useState(1);
  const [catPageSize, setCatPageSize] = useState(10);
  const [catQuery, setCatQuery] = useState('');
  const [catTypeFilter, setCatTypeFilter] = useState<'all' | CatalogItemType>('all');
  const [catCategoryFilter, setCatCategoryFilter] = useState<string>('all');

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

  const lowStockItems = useMemo(
    () =>
      state.catalog.filter(
        (c) => c.trackInventory && c.stockOnHand - c.stockReserved <= c.reorderPoint,
      ),
    [state.catalog],
  );
  const lowStockCount = lowStockItems.length;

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
    return state.warehouses.map((wh) => {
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
  }, [state.warehouses, state.warehouseStocks, catalogMap]);

  // --- Modal 1: New Catalog Item ---
  const [newItemOpen, setNewItemOpen] = useState(false);
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [nameFa, setNameFa] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [itemType, setItemType] = useState<CatalogItemType>('PHYSICAL_PRODUCT');
  const [costPriceInput, setCostPriceInput] = useState('');
  const [unitPriceInput, setUnitPriceInput] = useState('');
  const [trackInventory, setTrackInventory] = useState(true);
  const [stockOnHand, setStockOnHand] = useState('10');
  const [reorderPoint, setReorderPoint] = useState('3');
  const [itemWarehouseId, setItemWarehouseId] = useState(defaultWarehouseId);
  const [creatingItem, setCreatingItem] = useState(false);

  useEffect(() => {
    if (newItemOpen && !itemWarehouseId && defaultWarehouseId) {
      setItemWarehouseId(defaultWarehouseId);
    }
  }, [newItemOpen, itemWarehouseId, defaultWarehouseId]);

  const handleCreateItem = async (e: FormEvent) => {
    e.preventDefault();
    if (!sku.trim() || !nameFa.trim()) return;
    setCreatingItem(true);
    const ok = await createCatalogItem({
      sku: sku.trim().toUpperCase(),
      barcode: barcode.trim() || undefined,
      categoryId: categoryId || undefined,
      nameFa: nameFa.trim(),
      nameEn: nameEn.trim() || nameFa.trim(),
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
    });
    setCreatingItem(false);
    if (ok) {
      setSku('');
      setBarcode('');
      setCategoryId('');
      setNameFa('');
      setNameEn('');
      setCostPriceInput('');
      setUnitPriceInput('');
      setStockOnHand('10');
      setReorderPoint('3');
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
  const [editBusy, setEditBusy] = useState(false);

  const openEditModal = (item: CatalogItem) => {
    clearActionError();
    setEditItem(item);
    setEditBarcode(item.barcode ?? '');
    setEditCategoryId(item.categoryId ?? '');
    setEditCostInput(usdToCurrencyDisplayNumber(item.costPriceUsd ?? 0, currency));
    setEditPriceInput(usdToCurrencyDisplayNumber(item.unitPriceUsd, currency));
    setEditReorder(String(item.reorderPoint));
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
    });
    setEditBusy(false);
    if (ok) setEditItem(null);
  };

  // --- Modal 3: Manage Categories ---
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCatFa, setNewCatFa] = useState('');
  const [newCatEn, setNewCatEn] = useState('');
  const [catBusy, setCatBusy] = useState(false);

  const handleCreateCategory = async (e: FormEvent) => {
    e.preventDefault();
    if (!newCatFa.trim()) return;
    setCatBusy(true);
    const ok = await createCategory({
      nameFa: newCatFa.trim(),
      nameEn: newCatEn.trim() || newCatFa.trim(),
    });
    setCatBusy(false);
    if (ok) {
      setNewCatFa('');
      setNewCatEn('');
    }
  };

  // --- Modal 4: Product Variants Manager ---
  const [variantItemId, setVariantItemId] = useState<string | null>(null);
  const variantItem = useMemo(
    () => (variantItemId ? state.catalog.find((c) => c.id === variantItemId) ?? null : null),
    [variantItemId, state.catalog],
  );
  const [varSku, setVarSku] = useState('');
  const [varBarcode, setVarBarcode] = useState('');
  const [varNameFa, setVarNameFa] = useState('');
  const [varNameEn, setVarNameEn] = useState('');
  const [varAttrsText, setVarAttrsText] = useState('');
  const [varPriceDeltaInput, setVarPriceDeltaInput] = useState('0');
  const [varCostInput, setVarCostInput] = useState('');
  const [varInitialStock, setVarInitialStock] = useState('0');
  const [varWhId, setVarWhId] = useState(defaultWarehouseId);
  const [varBusy, setVarBusy] = useState(false);

  const openVariantModal = (item: CatalogItem) => {
    clearActionError();
    setVariantItemId(item.id);
    setVarSku(`${item.sku}-V1`);
    setVarBarcode('');
    setVarNameFa('');
    setVarNameEn('');
    setVarAttrsText('');
    setVarPriceDeltaInput('0');
    setVarCostInput(usdToCurrencyDisplayNumber(item.costPriceUsd ?? 0, currency));
    setVarInitialStock('0');
    setVarWhId(defaultWarehouseId);
  };

  const handleAddVariant = async (e: FormEvent) => {
    e.preventDefault();
    if (!variantItem || !varSku.trim() || !varNameFa.trim()) return;
    setVarBusy(true);
    const ok = await createProductVariant(variantItem.id, {
      sku: varSku.trim().toUpperCase(),
      barcode: varBarcode.trim() || undefined,
      nameFa: varNameFa.trim(),
      nameEn: varNameEn.trim() || varNameFa.trim(),
      attributes: parseAttributesInput(varAttrsText),
      priceDeltaUsd: currencyInputToUsd(Number(varPriceDeltaInput) || 0, currency),
      costPriceUsd: currencyInputToUsd(Math.max(0, Number(varCostInput) || 0), currency),
      stockOnHand: variantItem.trackInventory
        ? Math.max(0, Math.floor(Number(varInitialStock) || 0))
        : 0,
      warehouseId: varWhId || undefined,
    });
    setVarBusy(false);
    if (ok) {
      setVarSku(`${variantItem.sku}-V${(variantItem.variants?.length ?? 0) + 2}`);
      setVarBarcode('');
      setVarNameFa('');
      setVarNameEn('');
      setVarAttrsText('');
      setVarPriceDeltaInput('0');
      setVarInitialStock('0');
    }
  };

  // --- Modal 5: New Warehouse ---
  const [whModalOpen, setWhModalOpen] = useState(false);
  const [whCode, setWhCode] = useState('');
  const [whNameFa, setWhNameFa] = useState('');
  const [whNameEn, setWhNameEn] = useState('');
  const [whCityFa, setWhCityFa] = useState('');
  const [whCityEn, setWhCityEn] = useState('');
  const [whAddress, setWhAddress] = useState('');
  const [whIsDefault, setWhIsDefault] = useState(false);
  const [whBusy, setWhBusy] = useState(false);

  const handleCreateWarehouse = async (e: FormEvent) => {
    e.preventDefault();
    if (!whCode.trim() || !whNameFa.trim()) return;
    setWhBusy(true);
    const ok = await createWarehouse({
      code: whCode.trim().toUpperCase(),
      nameFa: whNameFa.trim(),
      nameEn: whNameEn.trim() || whNameFa.trim(),
      cityFa: whCityFa.trim() || 'تهران',
      cityEn: whCityEn.trim() || whCityFa.trim() || 'Tehran',
      address: whAddress.trim() || undefined,
      isDefault: whIsDefault,
    });
    setWhBusy(false);
    if (ok) {
      setWhCode('');
      setWhNameFa('');
      setWhNameEn('');
      setWhCityFa('');
      setWhCityEn('');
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
          <h2 className="font-display text-[20px] font-semibold text-[#1d1d1f] tracking-tight">
            {t(
              locale,
              tab === 'catalog'
                ? 'invTabCatalog'
                : tab === 'warehouses'
                  ? 'invTabWarehouses'
                  : 'invTabPurchaseOrders',
            )}
          </h2>
          <div className="text-[12.5px] text-[#6e6e73] tabular-nums">
            {formatNumber(state.catalog.length, locale)} {t(locale, 'itemsSummary')} ·{' '}
            {formatNumber(state.warehouses.length, locale)} {t(locale, 'invWarehousesCountLabel')} ·{' '}
            <span className={lowStockCount > 0 ? 'text-amber-700 font-medium' : ''}>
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
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[12.5px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t(locale, 'csvExportBtn')}</span>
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
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[12.5px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] transition-colors whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{t(locale, 'csvImportBtn')}</span>
              </button>
              {lowStockItems.length > 0 && (
                <button
                  type="button"
                  onClick={openReorderModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[12.5px] font-medium text-amber-900 bg-amber-100 border border-amber-300 rounded-full hover:bg-amber-200 transition-colors whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>
                    {t(locale, 'invReorderPoBtn')} ({formatNumber(lowStockItems.length, locale)})
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  clearActionError();
                  setCatModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] transition-colors whitespace-nowrap"
              >
                <Layers className="h-3.5 w-3.5" />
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

          {canWriteInventory && tab === 'warehouses' && (
              <>
                <button
                  type="button"
                  onClick={() => openMovementModal()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] transition-colors whitespace-nowrap"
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
        <div className="p-3.5 text-[13px] text-rose-700 bg-rose-50 border border-rose-200 rounded-[14px]">
          {translateError(locale, actionError)}
        </div>
      )}

      {/* ==================== TAB 1: CATALOG, CATEGORIES & VARIANTS ==================== */}
      {tab === 'catalog' && (
        <div className="space-y-8">
          {physicalItems.length > 0 && (
            <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {physicalItems.map((item) => {
                const available = item.stockOnHand - item.stockReserved;
                const isLow = available <= item.reorderPoint;
                const showImg = Boolean(item.imageUrl && !failedImages[item.id]);
                const cat = item.categoryId ? categoryMap.get(item.categoryId) : undefined;
                const variantCount = item.variants?.length ?? 0;

                return (
                  <div
                    key={item.id}
                    className="bg-white border border-[#d2d2d7]/60 rounded-[22px] overflow-hidden flex flex-col justify-between"
                  >
                    <div className="aspect-[16/10] bg-[#f5f5f7] overflow-hidden flex items-center justify-center">
                      {showImg ? (
                        <img
                          src={item.imageUrl}
                          alt={pickText(item.name, locale)}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedImages((prev) => ({ ...prev, [item.id]: true }))
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="flex flex-col items-center gap-2 text-[#86868b]">
                          <Package className="h-8 w-8" />
                          <span className="font-mono text-xs">{item.sku}</span>
                        </div>
                      )}
                    </div>

                    <div className="p-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                      <div className="space-y-1.5 min-w-0">
                        <div className="text-[12px] font-mono text-[#6e6e73] flex flex-wrap items-center gap-1.5">
                          <span>{item.sku}</span>
                          {item.barcode && (
                            <>
                              <span>·</span>
                              <span>{item.barcode}</span>
                            </>
                          )}
                          {cat && (
                            <>
                              <span>·</span>
                              <span className="font-sans">{pickText(cat.name, locale)}</span>
                            </>
                          )}
                          <span>·</span>
                          <span
                            className={`font-sans ${
                              isLow ? 'text-amber-700 font-medium' : 'text-emerald-700'
                            }`}
                          >
                            {isLow ? t(locale, 'lowStockAlert') : t(locale, 'healthyStock')}
                          </span>
                        </div>
                        <h3 className="font-display text-[20px] font-semibold text-[#1d1d1f] leading-snug">
                          {pickText(item.name, locale)}
                        </h3>
                        <div className="text-[13px] text-[#6e6e73] tabular-nums">
                          {t(locale, 'onHand')}: {formatNumber(item.stockOnHand, locale)} ·{' '}
                          {t(locale, 'reserved')}: {formatNumber(item.stockReserved, locale)} ·{' '}
                          <span className="font-semibold text-[#1d1d1f]">
                            {t(locale, 'available')}: {formatNumber(available, locale)}
                          </span>
                          {variantCount > 0 && (
                            <>
                              {' '}
                              · {formatNumber(variantCount, locale)} {t(locale, 'invVariantsLabel')}
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                        <div className="text-end">
                          <div className="font-display text-[19px] font-semibold text-[#1d1d1f] tabular-nums">
                            {formatMoney(item.unitPriceUsd, currency, locale)}
                          </div>
                          {(item.costPriceUsd ?? 0) > 0 && (
                            <div className="text-[11.5px] text-[#6e6e73] tabular-nums">
                              {t(locale, 'invCostPriceLabel')}:{' '}
                              {formatMoney(item.costPriceUsd ?? 0, currency, locale)}
                            </div>
                          )}
                        </div>
                        {canWriteInventory && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openVariantModal(item)}
                              className="px-3 py-1.5 text-[12px] font-medium text-[#424245] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full transition-colors whitespace-nowrap"
                            >
                              {t(locale, 'invVariantsBtn')}
                            </button>
                            <button
                              type="button"
                              onClick={() => restockItem(item.id, 5)}
                              className="px-3.5 py-1.5 text-[12.5px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] transition-all whitespace-nowrap"
                            >
                              {t(locale, 'restock')}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </section>
          )}

          {/* Unified Catalog & Multi-Warehouse Stock Table */}
          <section className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#e5e5ea] bg-[#fbfbfd] flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-[#86868b] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={catQuery}
                  onChange={(e) => {
                    setCatQuery(e.target.value);
                    setCatPage(1);
                  }}
                  placeholder={t(locale, 'invSearchCatalogPh')}
                  className="w-full h-9 rounded-full bg-white border border-[#d2d2d7] ps-9 pe-4 text-[13px] text-[#1d1d1f] placeholder:text-[#86868b] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={catCategoryFilter}
                  onChange={(e) => {
                    setCatCategoryFilter(e.target.value);
                    setCatPage(1);
                  }}
                  className="h-9 rounded-full bg-white border border-[#d2d2d7] ps-3.5 pe-7 text-[12.5px] text-[#1d1d1f] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none"
                >
                  <option value="all">{t(locale, 'invAllCategoriesOption')}</option>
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
                  className="h-9 rounded-full bg-white border border-[#d2d2d7] ps-3.5 pe-7 text-[12.5px] text-[#1d1d1f] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none"
                >
                  <option value="all">{t(locale, 'all')}</option>
                  <option value="PHYSICAL_PRODUCT">{t(locale, 'physicalProduct')}</option>
                  <option value="SERVICE">{t(locale, 'serviceItem')}</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-[13.5px]">
                <thead>
                  <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73]">
                    <th className="text-start font-medium px-6 py-3.5">{t(locale, 'sku')}</th>
                    <th className="text-start font-medium px-4 py-3.5">{t(locale, 'name')}</th>
                    <th className="text-start font-medium px-4 py-3.5">{t(locale, 'invCategoryCol')}</th>
                    <th className="text-end font-medium px-4 py-3.5">{t(locale, 'invCostPriceLabel')}</th>
                    <th className="text-end font-medium px-4 py-3.5">{t(locale, 'unitPrice')}</th>
                    <th className="text-start font-medium px-4 py-3.5">{t(locale, 'invWarehouseDistCol')}</th>
                    <th className="text-end font-medium px-4 py-3.5">{t(locale, 'available')}</th>
                    <th className="text-end font-medium px-6 py-3.5">{t(locale, 'actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f5f5f7]">
                  {catalogQuery.items.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-6 py-10 text-center text-[13px] text-[#86868b]">
                        {t(locale, 'noResults')}
                      </td>
                    </tr>
                  ) : (
                    catalogQuery.items.map((item) => {
                      const available = item.stockOnHand - item.stockReserved;
                      const isLow = item.trackInventory && available <= item.reorderPoint;
                      const cat = item.categoryId ? categoryMap.get(item.categoryId) : undefined;
                      const itemWhStocks = state.warehouseStocks.filter(
                        (s) => s.catalogItemId === item.id && s.quantityOnHand > 0,
                      );
                      const whQtyByWh = new Map<string, number>();
                      for (const st of itemWhStocks) {
                        whQtyByWh.set(st.warehouseId, (whQtyByWh.get(st.warehouseId) ?? 0) + st.quantityOnHand);
                      }

                      return (
                        <tr key={item.id} className="hover:bg-[#f5f5f7]/60 transition-colors">
                          <td className="px-6 py-3.5 whitespace-nowrap">
                            <div className="font-mono text-[12.5px] font-medium text-[#1d1d1f]">
                              {item.sku}
                            </div>
                            {item.barcode && (
                              <div className="font-mono text-[11px] text-[#86868b]">
                                {item.barcode}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="font-medium text-[#1d1d1f]">
                              {pickText(item.name, locale)}
                            </div>
                            <div className="text-[11.5px] text-[#6e6e73]">
                              {item.itemType === 'PHYSICAL_PRODUCT'
                                ? t(locale, 'physicalProduct')
                                : t(locale, 'serviceItem')}
                              {(item.variants?.length ?? 0) > 0 && (
                                <> · {formatNumber(item.variants?.length ?? 0, locale)} {t(locale, 'invVariantsLabel')}</>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-[12.5px] text-[#424245] whitespace-nowrap">
                            {cat ? pickText(cat.name, locale) : '—'}
                          </td>
                          <td className="px-4 py-3.5 text-end font-mono tabular-nums text-[#6e6e73] whitespace-nowrap">
                            {(item.costPriceUsd ?? 0) > 0
                              ? formatMoney(item.costPriceUsd ?? 0, currency, locale)
                              : '—'}
                          </td>
                          <td className="px-4 py-3.5 text-end font-mono tabular-nums text-[#1d1d1f] font-medium whitespace-nowrap">
                            {formatMoney(item.unitPriceUsd, currency, locale)}
                          </td>
                          <td className="px-4 py-3.5 text-[12px] text-[#6e6e73] tabular-nums">
                            {!item.trackInventory
                              ? '—'
                              : whQtyByWh.size === 0
                                ? t(locale, 'invUnassignedStock')
                                : Array.from(whQtyByWh.entries())
                                    .map(([whId, qty]) => {
                                      const w = warehouseMap.get(whId);
                                      return `${w ? w.code : whId}: ${formatNumber(qty, locale)}`;
                                    })
                                    .join(' · ')}
                          </td>
                          <td className="px-4 py-3.5 text-end tabular-nums whitespace-nowrap">
                            {item.trackInventory ? (
                              <span
                                className={
                                  isLow
                                    ? 'font-semibold text-amber-700'
                                    : 'font-medium text-emerald-700'
                                }
                              >
                                {formatNumber(available, locale)}{' '}
                                <span className="text-[11px] font-normal text-[#6e6e73]">
                                  / {formatNumber(item.stockOnHand, locale)}
                                </span>
                              </span>
                            ) : (
                              <span className="text-[#86868b]">—</span>
                            )}
                          </td>
                          <td className="px-6 py-3.5 text-end whitespace-nowrap">
                            {canWriteInventory ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditModal(item)}
                                  className="px-2.5 py-1 text-[12px] font-medium text-[#424245] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full inline-flex items-center gap-1 transition-colors"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  {t(locale, 'invEditItemBtn')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openVariantModal(item)}
                                  className="px-2.5 py-1 text-[12px] font-medium text-[#424245] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full transition-colors"
                                >
                                  {t(locale, 'invVariantsBtn')}
                                </button>
                                {item.trackInventory && (
                                  <button
                                    type="button"
                                    onClick={() => restockItem(item.id, 5)}
                                    className="px-3 py-1 text-[12px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] transition-colors"
                                  >
                                    {t(locale, 'restock')}
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="text-xs text-[#86868b]">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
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

      {/* ==================== TAB 2: MULTI-WAREHOUSE & STOCK MOVEMENTS ==================== */}
      {tab === 'warehouses' && (
        <div className="space-y-6">
          {/* Warehouse Portfolio Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {warehouseSummaries.map(({ warehouse, skuCount, totalUnits, totalReserved, totalCostValueUsd }) => (
              <div
                key={warehouse.id}
                className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[12px] text-[#6e6e73]">
                    <span className="font-mono font-semibold text-[#0066cc]">
                      {warehouse.code}
                      {warehouse.isDefault && (
                        <span className="font-sans text-[#6e6e73] font-normal">
                          {' '}· {t(locale, 'invDefaultWarehouseBadge')}
                        </span>
                      )}
                    </span>
                    <span>{pickText(warehouse.city, locale)}</span>
                  </div>
                  <h3 className="text-[16px] font-semibold text-[#1d1d1f] flex items-center gap-2">
                    <WarehouseIcon className="w-4 h-4 text-[#6e6e73] shrink-0" />
                    <span className="truncate">{pickText(warehouse.name, locale)}</span>
                  </h3>
                  {warehouse.address && (
                    <p className="text-[12px] text-[#86868b] truncate">{warehouse.address}</p>
                  )}
                </div>

                <div className="pt-3 border-t border-[#f5f5f7] flex items-end justify-between gap-3">
                  <div className="text-[12px] text-[#6e6e73] tabular-nums space-y-0.5">
                    <div>
                      {formatNumber(skuCount, locale)} {t(locale, 'invSkusStoredLabel')} ·{' '}
                      <span className="font-semibold text-[#1d1d1f]">
                        {formatNumber(totalUnits, locale)} {t(locale, 'invUnitsLabel')}
                      </span>
                    </div>
                    <div>
                      {t(locale, 'reserved')}: {formatNumber(totalReserved, locale)}
                    </div>
                  </div>
                  <div className="text-end">
                    <div className="text-[11px] text-[#86868b]">{t(locale, 'invWarehouseValueLabel')}</div>
                    <div className="font-mono text-[14.5px] font-semibold text-[#1d1d1f] tabular-nums">
                      {formatMoney(totalCostValueUsd, currency, locale)}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </section>

          {/* Stock Movements Audit Table */}
          <section className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#e5e5ea] bg-[#fbfbfd] flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-[#86868b] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={movQuery}
                  onChange={(e) => {
                    setMovQuery(e.target.value);
                    setMovPage(1);
                  }}
                  placeholder={t(locale, 'pagSearchRecordsPh')}
                  className="w-full h-9 rounded-full bg-white border border-[#d2d2d7] ps-9 pe-4 text-[13px] text-[#1d1d1f] placeholder:text-[#86868b] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={movWhFilter}
                  onChange={(e) => {
                    setMovWhFilter(e.target.value);
                    setMovPage(1);
                  }}
                  className="h-9 rounded-full bg-white border border-[#d2d2d7] ps-3.5 pe-7 text-[12.5px] text-[#1d1d1f] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none"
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
                  className="h-9 rounded-full bg-white border border-[#d2d2d7] ps-3.5 pe-7 text-[12.5px] text-[#1d1d1f] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none"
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
              </div>
            </div>

            {movementsQuery.items.length === 0 ? (
              <div className="px-6 py-12 text-center text-[13.5px] text-[#86868b]">
                {t(locale, 'invNoMovementsYet')}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[13.5px]">
                  <thead>
                    <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73]">
                      <th className="text-start font-medium px-6 py-3.5">{t(locale, 'invMovementNumCol')}</th>
                      <th className="text-start font-medium px-4 py-3.5">{t(locale, 'type')}</th>
                      <th className="text-start font-medium px-4 py-3.5">{t(locale, 'invItemCol')}</th>
                      <th className="text-start font-medium px-4 py-3.5">{t(locale, 'invRouteCol')}</th>
                      <th className="text-end font-medium px-4 py-3.5">{t(locale, 'quantity')}</th>
                      <th className="text-start font-medium px-6 py-3.5">{t(locale, 'notesLabel')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f5f5f7]">
                    {movementsQuery.items.map((mov) => {
                      const cat = catalogMap.get(mov.catalogItemId);
                      const variant = mov.variantId
                        ? cat?.variants?.find((v) => v.id === mov.variantId)
                        : undefined;
                      const fromWh = mov.fromWarehouseId ? warehouseMap.get(mov.fromWarehouseId) : undefined;
                      const toWh = mov.toWarehouseId ? warehouseMap.get(mov.toWarehouseId) : undefined;

                      return (
                        <tr key={mov.id} className="hover:bg-[#f5f5f7]/60 transition-colors">
                          <td className="px-6 py-3.5 whitespace-nowrap">
                            <div className="font-mono text-[12.5px] font-semibold text-[#1d1d1f]">
                              {mov.number}
                            </div>
                            <div className="text-[11px] text-[#86868b] tabular-nums">
                              {formatDate(mov.createdAt, calendar, locale, true)}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-[12.5px] font-medium whitespace-nowrap">
                            <span
                              className={
                                mov.movementType === 'receipt' || mov.movementType === 'po_receipt'
                                  ? 'text-emerald-700'
                                  : mov.movementType === 'transfer'
                                    ? 'text-[#0066cc]'
                                    : mov.movementType === 'adjustment'
                                      ? 'text-amber-700'
                                      : 'text-rose-700'
                              }
                            >
                              {tStockMovementType(locale, mov.movementType)}
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="font-medium text-[#1d1d1f]">
                              {cat ? pickText(cat.name, locale) : mov.catalogItemId}
                            </div>
                            {variant && (
                              <div className="text-[11.5px] text-[#6e6e73] font-mono">
                                {variant.sku} · {pickText(variant.name, locale)}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-[12.5px] text-[#424245] whitespace-nowrap font-mono">
                            {fromWh ? fromWh.code : '—'} → {toWh ? toWh.code : '—'}
                          </td>
                          <td className="px-4 py-3.5 text-end font-mono tabular-nums font-semibold text-[#1d1d1f]">
                            {formatNumber(mov.quantity, locale)}
                          </td>
                          <td className="px-6 py-3.5 text-[12.5px] text-[#6e6e73]">
                            <div>{mov.note || '—'}</div>
                            <div className="text-[11px] text-[#86868b]">{mov.createdByName}</div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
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
        <section className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#e5e5ea] bg-[#fbfbfd] flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-[#86868b] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={poQuery}
                onChange={(e) => {
                  setPoQuery(e.target.value);
                  setPoPage(1);
                }}
                placeholder={t(locale, 'pagSearchRecordsPh')}
                className="w-full h-9 rounded-full bg-white border border-[#d2d2d7] ps-9 pe-4 text-[13px] text-[#1d1d1f] placeholder:text-[#86868b] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={poWhFilter}
                onChange={(e) => {
                  setPoWhFilter(e.target.value);
                  setPoPage(1);
                }}
                className="h-9 rounded-full bg-white border border-[#d2d2d7] ps-3.5 pe-7 text-[12.5px] text-[#1d1d1f] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none"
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
                className="h-9 rounded-full bg-white border border-[#d2d2d7] ps-3.5 pe-7 text-[12.5px] text-[#1d1d1f] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none"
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
            </div>
          </div>

          {purchaseOrdersQuery.items.length === 0 ? (
            <div className="px-6 py-12 text-center text-[13.5px] text-[#86868b]">
              {t(locale, 'invNoPosYet')}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13.5px]">
                <thead>
                  <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73]">
                    <th className="text-start font-medium px-6 py-3.5">{t(locale, 'invPoNumberCol')}</th>
                    <th className="text-start font-medium px-4 py-3.5">{t(locale, 'finVendorLabel')}</th>
                    <th className="text-start font-medium px-4 py-3.5">{t(locale, 'invDestWarehouseCol')}</th>
                    <th className="text-start font-medium px-4 py-3.5">{t(locale, 'invPoReceiptProgress')}</th>
                    <th className="text-start font-medium px-4 py-3.5">{t(locale, 'status')}</th>
                    <th className="text-end font-medium px-4 py-3.5">{t(locale, 'total')}</th>
                    <th className="text-end font-medium px-6 py-3.5">{t(locale, 'actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f5f5f7]">
                  {purchaseOrdersQuery.items.map((po) => {
                    const vendor = partyMap.get(po.vendorId);
                    const wh = warehouseMap.get(po.warehouseId);
                    const orderedTotal = po.lines.reduce((s, l) => s + l.orderedQty, 0);
                    const receivedTotal = po.lines.reduce((s, l) => s + l.receivedQty, 0);
                    const linkedBill = po.linkedBillId
                      ? state.vendorBills.find((b) => b.id === po.linkedBillId)
                      : undefined;

                    return (
                      <tr key={po.id} className="hover:bg-[#f5f5f7]/60 transition-colors">
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="font-mono text-[13px] font-semibold text-[#1d1d1f]">
                            {po.number}
                          </div>
                          <div className="text-[11px] text-[#86868b] tabular-nums">
                            {formatDate(po.createdAt, calendar, locale)}
                            {po.expectedDate && (
                              <> · {t(locale, 'invExpectedPrefix')} {formatDate(po.expectedDate, calendar, locale)}</>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-4 font-medium text-[#1d1d1f]">
                          {vendor ? pickText(vendor.name, locale) : '—'}
                        </td>
                        <td className="px-4 py-4 text-[12.5px] text-[#424245] whitespace-nowrap">
                          {wh ? `${wh.code} · ${pickText(wh.name, locale)}` : '—'}
                        </td>
                        <td className="px-4 py-4 text-[12.5px] tabular-nums">
                          <div className="font-medium text-[#1d1d1f]">
                            {formatNumber(receivedTotal, locale)} / {formatNumber(orderedTotal, locale)}{' '}
                            {t(locale, 'invUnitsLabel')}
                          </div>
                          <div className="text-[11.5px] text-[#6e6e73]">
                            {formatNumber(po.lines.length, locale)} {t(locale, 'itemsSummary')}
                          </div>
                        </td>
                        <td className="px-4 py-4 whitespace-nowrap text-[12.5px] font-medium">
                          <span
                            className={
                              po.status === 'received'
                                ? 'text-emerald-700'
                                : po.status === 'partial_received' || po.status === 'ordered'
                                  ? 'text-[#0066cc]'
                                  : po.status === 'cancelled'
                                    ? 'text-rose-600'
                                    : 'text-[#6e6e73]'
                            }
                          >
                            {tPurchaseOrderStatus(locale, po.status)}
                          </span>
                          {linkedBill && (
                            <div className="font-mono text-[11px] text-emerald-700 mt-0.5">
                              → {linkedBill.number}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-4 text-end font-mono tabular-nums font-semibold text-[#1d1d1f] whitespace-nowrap">
                          {formatMoney(po.totalUsd, currency, locale)}
                        </td>
                        <td className="px-6 py-4 text-end whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {canWriteInventory && po.status === 'draft' && (
                              <button
                                type="button"
                                onClick={() => updatePurchaseOrderStatus(po.id, 'ordered')}
                                className="px-3 py-1.5 text-[12px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full transition-colors"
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
                                  className="px-3 py-1.5 text-[12px] font-medium text-[#0066cc] bg-[#0071e3]/10 hover:bg-[#0071e3]/15 rounded-full inline-flex items-center gap-1 transition-colors"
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
                                  className="px-2.5 py-1.5 text-[12px] font-medium text-rose-700 hover:bg-rose-50 rounded-full transition-colors"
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
            className="w-full max-w-xl bg-white border border-[#d2d2d7] rounded-[24px] p-6 sm:p-7 space-y-5 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5">
              <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f]">
                {t(locale, 'newCatalogItem')}
              </h3>
              <button
                type="button"
                onClick={() => setNewItemOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] hover:text-[#1d1d1f]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateItem} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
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
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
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
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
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
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
                    {t(locale, 'catalogNameFaLabel')}
                  </label>
                  <input
                    required
                    value={nameFa}
                    onChange={(e) => setNameFa(e.target.value)}
                    className={PILL_INPUT}
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
                    {t(locale, 'catalogNameEnLabel')}
                  </label>
                  <input
                    value={nameEn}
                    onChange={(e) => setNameEn(e.target.value)}
                    dir="ltr"
                    className={PILL_INPUT}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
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
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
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
                  <label className="inline-flex items-center gap-2 text-[13px] text-[#1d1d1f]">
                    <input
                      type="checkbox"
                      checked={trackInventory}
                      onChange={(e) => setTrackInventory(e.target.checked)}
                      className="rounded border-[#d2d2d7] text-[#0071e3]"
                    />
                    <span>{t(locale, 'catalogTrackInventoryLabel')}</span>
                  </label>

                  {trackInventory && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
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
                        <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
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
                        <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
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
                  className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f]"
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
            className="w-full max-w-md bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-5 shadow-[0_24px_60px_rgba(0,0,0,0.22)]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5">
              <div>
                <h3 className="font-display text-[18px] font-semibold text-[#1d1d1f]">
                  {t(locale, 'invEditItemTitle')}
                </h3>
                <div className="text-[12px] text-[#6e6e73] font-mono">
                  {editItem.sku} · {pickText(editItem.name, locale)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditItem(null)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleEditItemSubmit} className="space-y-4">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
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
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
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
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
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
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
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
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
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

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditItem(null)}
                  className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f]"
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
            className="w-full max-w-lg bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-5 shadow-[0_24px_60px_rgba(0,0,0,0.22)]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5">
              <h3 className="font-display text-[18px] font-semibold text-[#1d1d1f]">
                {t(locale, 'invManageCategoriesBtn')}
              </h3>
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-56 overflow-y-auto divide-y divide-[#f5f5f7]">
              {state.categories.length === 0 ? (
                <div className="py-6 text-center text-[13px] text-[#86868b]">
                  {t(locale, 'noResults')}
                </div>
              ) : (
                state.categories.map((cat) => {
                  const count = state.catalog.filter((i) => i.categoryId === cat.id).length;
                  return (
                    <div key={cat.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-[13.5px] font-medium text-[#1d1d1f]">
                          {pickText(cat.name, locale)}
                        </div>
                        <div className="text-[11.5px] text-[#86868b] font-mono">
                          {cat.slug} · {formatNumber(count, locale)} {t(locale, 'itemsSummary')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteCategory(cat.id)}
                        aria-label={t(locale, 'remove')}
                        className="p-1.5 text-[#86868b] hover:text-rose-600 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <form onSubmit={handleCreateCategory} className="pt-3 border-t border-[#e5e5ea] space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  required
                  value={newCatFa}
                  onChange={(e) => setNewCatFa(e.target.value)}
                  placeholder={t(locale, 'invCategoryNameFaPh')}
                  className={PILL_INPUT}
                />
                <input
                  value={newCatEn}
                  onChange={(e) => setNewCatEn(e.target.value)}
                  placeholder={t(locale, 'invCategoryNameEnPh')}
                  dir="ltr"
                  className={PILL_INPUT}
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={catBusy || !newCatFa.trim()}
                  className="px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-60 rounded-full"
                >
                  {catBusy ? t(locale, 'savingEllipsis') : t(locale, 'invAddCategoryBtn')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: PRODUCT VARIANTS MANAGER ==================== */}
      {variantItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setVariantItemId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-5 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5">
              <div>
                <h3 className="font-display text-[18px] font-semibold text-[#1d1d1f] flex items-center gap-2">
                  <Boxes className="w-4 h-4 text-[#0071e3]" />
                  <span>{t(locale, 'invVariantsManagerTitle')}</span>
                </h3>
                <div className="text-[12px] text-[#6e6e73]">
                  <span className="font-mono">{variantItem.sku}</span> · {pickText(variantItem.name, locale)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setVariantItemId(null)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-56 overflow-y-auto divide-y divide-[#f5f5f7]">
              {(variantItem.variants?.length ?? 0) === 0 ? (
                <div className="py-5 text-center text-[13px] text-[#86868b]">
                  {t(locale, 'invNoVariantsYet')}
                </div>
              ) : (
                variantItem.variants?.map((v) => {
                  const attrText = Object.entries(v.attributes)
                    .map(([k, val]) => `${k}: ${val}`)
                    .join(' · ');
                  return (
                    <div key={v.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-medium text-[#1d1d1f]">
                          {pickText(v.name, locale)}
                        </div>
                        <div className="text-[11.5px] text-[#6e6e73] font-mono truncate">
                          {v.sku}
                          {v.barcode && ` · ${v.barcode}`}
                          {attrText && ` · ${attrText}`}
                        </div>
                      </div>
                      <div className="flex items-center gap-4 shrink-0">
                        <div className="text-end tabular-nums text-[12.5px]">
                          <div className="font-semibold text-[#1d1d1f]">
                            {formatMoney(variantItem.unitPriceUsd + v.priceDeltaUsd, currency, locale)}
                          </div>
                          {variantItem.trackInventory && (
                            <div className="text-[11.5px] text-[#6e6e73]">
                              {t(locale, 'onHand')}: {formatNumber(v.stockOnHand, locale)}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => deleteProductVariant(variantItem.id, v.id)}
                          aria-label={t(locale, 'remove')}
                          className="p-1.5 text-[#86868b] hover:text-rose-600 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form onSubmit={handleAddVariant} className="pt-4 border-t border-[#e5e5ea] space-y-3">
              <div className="text-[12.5px] font-semibold text-[#1d1d1f]">
                {t(locale, 'invAddVariantTitle')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  required
                  minLength={2}
                  maxLength={40}
                  pattern="[A-Za-z0-9_-]+"
                  value={varSku}
                  onChange={(e) => setVarSku(e.target.value)}
                  placeholder={t(locale, 'catalogSkuLabel')}
                  dir="ltr"
                  className={`${PILL_INPUT} font-mono`}
                />
                <input
                  value={varBarcode}
                  onChange={(e) => setVarBarcode(e.target.value)}
                  placeholder={t(locale, 'invBarcodeLabel')}
                  dir="ltr"
                  className={`${PILL_INPUT} font-mono`}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  required
                  value={varNameFa}
                  onChange={(e) => setVarNameFa(e.target.value)}
                  placeholder={t(locale, 'catalogNameFaLabel')}
                  className={PILL_INPUT}
                />
                <input
                  value={varNameEn}
                  onChange={(e) => setVarNameEn(e.target.value)}
                  placeholder={t(locale, 'catalogNameEnLabel')}
                  dir="ltr"
                  className={PILL_INPUT}
                />
              </div>
              <input
                value={varAttrsText}
                onChange={(e) => setVarAttrsText(e.target.value)}
                placeholder={t(locale, 'invVariantAttrsPh')}
                className={PILL_INPUT}
              />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] text-[#6e6e73] mb-1">
                    {t(locale, 'invCostPriceLabel')} ({currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={varCostInput}
                    onChange={(e) => setVarCostInput(e.target.value)}
                    dir="ltr"
                    className={`${PILL_INPUT} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#6e6e73] mb-1">
                    {t(locale, 'invPriceDeltaLabel')} ({currency})
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={varPriceDeltaInput}
                    onChange={(e) => setVarPriceDeltaInput(e.target.value)}
                    dir="ltr"
                    className={`${PILL_INPUT} tabular-nums`}
                  />
                </div>
                {variantItem.trackInventory && (
                  <>
                    <div>
                      <label className="block text-[11px] text-[#6e6e73] mb-1">
                        {t(locale, 'catalogInitialStockLabel')}
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={varInitialStock}
                        onChange={(e) => setVarInitialStock(e.target.value)}
                        dir="ltr"
                        className={`${PILL_INPUT} tabular-nums`}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#6e6e73] mb-1">
                        {t(locale, 'invTargetWarehouseLabel')}
                      </label>
                      <select
                        value={varWhId}
                        onChange={(e) => setVarWhId(e.target.value)}
                        className={PILL_SELECT}
                      >
                        {state.warehouses.map((wh) => (
                          <option key={wh.id} value={wh.id}>
                            {wh.code}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}
              </div>
              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={varBusy || !varSku.trim() || !varNameFa.trim()}
                  className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-60 rounded-full"
                >
                  {varBusy ? t(locale, 'savingEllipsis') : t(locale, 'invAddVariantBtn')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: NEW WAREHOUSE ==================== */}
      {whModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
          onClick={() => setWhModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-5 shadow-[0_24px_60px_rgba(0,0,0,0.22)]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5">
              <h3 className="font-display text-[18px] font-semibold text-[#1d1d1f]">
                {t(locale, 'invNewWarehouseBtn')}
              </h3>
              <button
                type="button"
                onClick={() => setWhModalOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateWarehouse} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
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
                  <label className="inline-flex items-center gap-2 text-[13px] text-[#1d1d1f]">
                    <input
                      type="checkbox"
                      checked={whIsDefault}
                      onChange={(e) => setWhIsDefault(e.target.checked)}
                      className="rounded border-[#d2d2d7] text-[#0071e3]"
                    />
                    <span>{t(locale, 'invDefaultWarehouseBadge')}</span>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
                    {t(locale, 'invWarehouseNameFaLabel')}
                  </label>
                  <input
                    required
                    value={whNameFa}
                    onChange={(e) => setWhNameFa(e.target.value)}
                    className={PILL_INPUT}
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
                    {t(locale, 'invWarehouseNameEnLabel')}
                  </label>
                  <input
                    value={whNameEn}
                    onChange={(e) => setWhNameEn(e.target.value)}
                    dir="ltr"
                    className={PILL_INPUT}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
                    {t(locale, 'invCityFaLabel')}
                  </label>
                  <input
                    required
                    value={whCityFa}
                    onChange={(e) => setWhCityFa(e.target.value)}
                    className={PILL_INPUT}
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
                    {t(locale, 'invCityEnLabel')}
                  </label>
                  <input
                    value={whCityEn}
                    onChange={(e) => setWhCityEn(e.target.value)}
                    dir="ltr"
                    className={PILL_INPUT}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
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
                  className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f]"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={whBusy || !whCode.trim() || !whNameFa.trim()}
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
            className="w-full max-w-lg bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-5 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6 overflow-visible"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5">
              <h3 className="font-display text-[18px] font-semibold text-[#1d1d1f]">
                {t(locale, 'invRecordMovementBtn')}
              </h3>
              <button
                type="button"
                onClick={() => setMovModalOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleRecordMovement} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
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
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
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
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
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
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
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
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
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
                    <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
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
                    <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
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
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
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
                  className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f]"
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
            className="w-full max-w-2xl bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-5 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6 overflow-visible"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5">
              <h3 className="font-display text-[18px] font-semibold text-[#1d1d1f]">
                {t(locale, 'invNewPoBtn')}
              </h3>
              <button
                type="button"
                onClick={() => setPoModalOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreatePoSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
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
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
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
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
                    {t(locale, 'invExpectedDeliveryLabel')}
                  </label>
                  <input
                    type="date"
                    value={poExpectedDate}
                    onChange={(e) => setPoExpectedDate(e.target.value)}
                    className={PILL_INPUT}
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-[13px] text-[#1d1d1f]">
                    <input
                      type="checkbox"
                      checked={poMarkOrdered}
                      onChange={(e) => setPoMarkOrdered(e.target.checked)}
                      className="rounded border-[#d2d2d7] text-[#0071e3]"
                    />
                    <span>{t(locale, 'invSendOrderImmediatelyLabel')}</span>
                  </label>
                </div>
              </div>

              {/* PO Line Items */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-[12px] font-semibold text-[#1d1d1f]">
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
                    className="text-[12px] font-medium text-[#0066cc] hover:underline"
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
                            className="p-1 text-[#86868b] hover:text-rose-600"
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
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
                  {t(locale, 'notesLabel')}
                </label>
                <textarea
                  rows={2}
                  value={poNotes}
                  onChange={(e) => setPoNotes(e.target.value)}
                  className={ROUNDED_TEXTAREA}
                />
              </div>

              <div className="bg-[#f5f5f7]/70 rounded-[14px] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[13px]">
                <div className="text-[#6e6e73] tabular-nums">
                  {t(locale, 'subtotal')}: {formatMoney(poPreview.subtotalUsd, currency, locale)} ·{' '}
                  {t(locale, 'tax')} ({(poPreview.taxRate * 100).toFixed(1)}%):{' '}
                  {formatMoney(poPreview.taxUsd, currency, locale)}
                </div>
                <div className="font-semibold text-[15px] text-[#1d1d1f] tabular-nums">
                  {t(locale, 'total')}: {formatMoney(poPreview.totalUsd, currency, locale)}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPoModalOpen(false)}
                  className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f]"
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
            className="w-full max-w-lg bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-5 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5">
              <div>
                <h3 className="font-display text-[18px] font-semibold text-[#1d1d1f]">
                  {t(locale, 'invReceiveGoodsBtn')}
                </h3>
                <div className="text-[12px] text-[#6e6e73] font-mono">
                  {receiveTargetPo.number} ·{' '}
                  {warehouseMap.get(receiveTargetPo.warehouseId)?.code ?? receiveTargetPo.warehouseId}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReceiveTargetPo(null)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73]"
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
                      className="flex items-center justify-between gap-3 bg-[#f5f5f7]/60 rounded-[14px] px-4 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-[#1d1d1f] truncate">
                          {cat ? pickText(cat.name, locale) : line.description}
                        </div>
                        <div className="text-[11.5px] text-[#6e6e73] tabular-nums">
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
                        className="w-24 px-3 py-1.5 text-[13px] tabular-nums text-center bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3]"
                      />
                    </div>
                  );
                })}
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5">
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
                  className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f]"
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
            className="w-full max-w-lg bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5">
              <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f]">
                {t(locale, 'invReorderPoTitle')}
              </h3>
              <button
                type="button"
                onClick={() => setReorderModalOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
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
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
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
                    className="flex items-center justify-between gap-3 px-4 py-2.5 bg-[#f5f5f7]/70 rounded-[14px] cursor-pointer"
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
                        <div className="text-[13px] font-medium text-[#1d1d1f] truncate">
                          {pickText(item.name, locale)}
                        </div>
                        <div className="text-[11.5px] font-mono text-[#6e6e73]">
                          {item.sku}
                        </div>
                      </div>
                    </div>
                    <span className="text-[12px] text-amber-700 font-medium tabular-nums shrink-0">
                      {formatNumber(avail, locale)} / {formatNumber(item.reorderPoint, locale)}
                    </span>
                  </label>
                );
              })}
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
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
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f]"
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
            className="w-full max-w-lg bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5">
              <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f]">
                {t(locale, 'csvImportCatalogTitle')}
              </h3>
              <button
                type="button"
                onClick={() => setCsvModalOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="text-[12px] text-[#6e6e73] font-mono bg-[#f5f5f7] p-3 rounded-[12px]" dir="ltr">
              sku, nameFa, nameEn, itemType, unitPriceUsd, costPriceUsd, stockOnHand, reorderPoint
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
                className="text-[12.5px] text-[#424245]"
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
              <div className="p-3.5 bg-[#f5f5f7] rounded-[14px] space-y-1 text-[12.5px]">
                <div className="font-semibold text-[#1d1d1f]">
                  {t(locale, 'csvImportResultLabel')}: {csvResult.importedCount} ·{' '}
                  {t(locale, 'csvSkippedLabel')}: {csvResult.skippedCount}
                </div>
                {csvResult.errors.slice(0, 5).map((err, i) => (
                  <div key={i} className="text-rose-700 font-mono text-[11.5px]">
                    #{err.row}: {err.message}
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCsvModalOpen(false)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f]"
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
    </div>
  );
}
