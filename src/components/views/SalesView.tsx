import { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { usePaginatedQuery } from '../../hooks/usePaginatedQuery';
import { usePersistedViewMode } from '../../hooks/usePersistedViewMode';
import { apiCreateInvoicePaymentLink } from '../../lib/api';
import {
  currencyInputToUsd,
  formatDate,
  formatMoney,
  getTaxRateForConfig,
  pickText,
  usdToCurrencyInput,
} from '../../lib/format';
import { t } from '../../lib/i18n';
import { computeTaxBreakdownUsd } from '../../lib/internationalTax';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type {
  CatalogItem,
  OrderLine,
  OrderStatus,
  Party,
  SalesOrder,
} from '../../types/os';
import { QuickTaskModal, type QuickTaskTarget } from '../QuickTaskModal';
import { CollapsibleFilterBar } from '../ui/CollapsibleFilterBar';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { PaginationBar } from '../ui/PaginationBar';
import { SearchableSelect } from '../ui/SearchableSelect';
import { ViewModeSwitcher } from '../ui/ViewModeSwitcher';

interface SalesViewProps {
  newOrderModalOpen: boolean;
  onOpenNewOrderModal?: () => void;
  onCloseNewOrderModal: () => void;
  initialEntityId?: string | null;
  onClearInitialEntity?: () => void;
  initialPartyId?: string | null;
  onClearInitialParty?: () => void;
  onOpenInvoice?: (invoiceId: string) => void;
  onOpenProject?: (projectId: string) => void;
  onOpenParty?: (partyId: string) => void;
}

interface DraftOrderLine extends OrderLine {
  mode: 'catalog' | 'custom';
  priceInput: string;
}

export function SalesView({
  newOrderModalOpen,
  onOpenNewOrderModal,
  onCloseNewOrderModal,
  initialEntityId,
  onClearInitialEntity,
  initialPartyId,
  onClearInitialParty,
  onOpenInvoice,
  onOpenProject,
  onOpenParty,
}: SalesViewProps) {
  const {
    state,
    authToken,
    user,
    hasPermission,
    createOrder,
    updateDraftOrder,
    confirmOrder,
    fulfillOrder,
    markOrderPaid,
    cancelOrder,
    returnOrder,
    exportCsvResource,
  } = useWorkspace();
  const { locale, calendar, currency, countryPack } = state.config;
  const canWriteSales = hasPermission('sales:write');
  const canConfirm = hasPermission('sales:confirm');
  const teamOwners = state.teamOwners ?? [];
  const canManageOwners =
    user?.dataScope !== 'own' &&
    (user?.role === 'owner' ||
      user?.role === 'admin' ||
      user?.role === 'manager' ||
      hasPermission('members:manage')) &&
    teamOwners.length > 0;
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [ownerFilter, setOwnerFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [displayMode, setDisplayMode] = usePersistedViewMode(
    'sales_orders',
    'table',
  );

  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  useEffect(() => {
    if (!initialEntityId) return;
    setSelectedOrderId(initialEntityId);
    onClearInitialEntity?.();
  }, [initialEntityId]);
  const [pendingCancelOrder, setPendingCancelOrder] = useState<SalesOrder | null>(null);
  const [cancellingOrder, setCancellingOrder] = useState(false);
  const [returnTargetOrder, setReturnTargetOrder] = useState<SalesOrder | null>(null);
  const [returnReason, setReturnReason] = useState('');
  const [returningBusy, setReturningBusy] = useState(false);
  const [payingOrderId, setPayingOrderId] = useState<string | null>(null);
  const [quickTaskTarget, setQuickTaskTarget] = useState<QuickTaskTarget | null>(null);
  const [editingOrder, setEditingOrder] = useState<SalesOrder | null>(null);
  const [fulfillTargetOrder, setFulfillTargetOrder] = useState<SalesOrder | null>(null);
  const [fulfillNote, setFulfillNote] = useState('');
  const [fulfillingBusy, setFulfillingBusy] = useState(false);
  const [receiptOrder, setReceiptOrder] = useState<SalesOrder | null>(null);
  const [copyingPayLink, setCopyingPayLink] = useState(false);
  const [payLinkCopied, setPayLinkCopied] = useState(false);

  const handleMarkOrderPaid = async (orderId: string) => {
    if (payingOrderId) return;
    setPayingOrderId(orderId);
    try {
      await markOrderPaid(orderId);
    } finally {
      setPayingOrderId(null);
    }
  };

  const hasPhysicalItems = (order: SalesOrder) =>
    order.lines.some(
      (l) =>
        Boolean(l.itemId) &&
        state.catalog.find((c) => c.id === l.itemId)?.itemType ===
          'PHYSICAL_PRODUCT',
    );

  const handleCopyInvoicePayLink = async (invoiceId: string) => {
    if (!authToken || copyingPayLink) return;
    setCopyingPayLink(true);
    try {
      const res = await apiCreateInvoicePaymentLink(authToken, invoiceId);
      const fullUrl = res.payUrl.startsWith('http')
        ? res.payUrl
        : `${window.location.origin}${res.payUrl}`;
      await navigator.clipboard.writeText(fullUrl);
      setPayLinkCopied(true);
      window.setTimeout(() => setPayLinkCopied(false), 2500);
    } finally {
      setCopyingPayLink(false);
    }
  };

  const handleFulfillSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fulfillTargetOrder || fulfillingBusy) return;
    setFulfillingBusy(true);
    try {
      const ok = await fulfillOrder(fulfillTargetOrder.id, fulfillNote);
      if (ok) {
        setFulfillNote('');
        setFulfillTargetOrder(null);
      }
    } finally {
      setFulfillingBusy(false);
    }
  };

  const openTasksByOrderId = useMemo(() => {
    const map = new Map<string, number>();
    for (const wt of state.workspaceTasks ?? []) {
      if (wt.entityType === 'order' && wt.entityId && wt.status !== 'done') {
        map.set(wt.entityId, (map.get(wt.entityId) ?? 0) + 1);
      }
    }
    return map;
  }, [state.workspaceTasks]);

  const openOrderQuickTask = (order: SalesOrder, partyName?: string) => {
    setQuickTaskTarget({
      entityType: 'order',
      entityId: order.id,
      entityLabel: partyName ? `${order.number} · ${partyName}` : order.number,
      defaultTitle:
        locale === 'fa'
          ? `پیگیری سفارش ${order.number}`
          : `Follow up on order ${order.number}`,
      defaultTaskType: 'followup',
    });
  };

  const ordersQuery = usePaginatedQuery<SalesOrder>({
    resource: 'orders',
    page,
    pageSize,
    q: searchQuery,
    filters: { status: statusFilter, ownerUserId: ownerFilter },
    initialItems: state.orders,
  });

  const selectedOrder = useMemo(
    () =>
      selectedOrderId
        ? ordersQuery.items.find((o) => o.id === selectedOrderId) ??
          state.orders.find((o) => o.id === selectedOrderId) ??
          null
        : null,
    [selectedOrderId, ordersQuery.items, state.orders],
  );

  const [partyId, setPartyId] = useState(state.parties[0]?.id ?? '');
  const [orderOwnerUserId, setOrderOwnerUserId] = useState('');
  const [warehouseId, setWarehouseId] = useState(
    () =>
      state.warehouses.find((w) => w.isDefault)?.id ??
      state.warehouses[0]?.id ??
      '',
  );
  const [lines, setLines] = useState<DraftOrderLine[]>(() => {
    const physical = state.catalog.find((c) => c.itemType === 'PHYSICAL_PRODUCT');
    const service = state.catalog.find((c) => c.itemType === 'SERVICE');
    const initial: DraftOrderLine[] = [];
    if (physical) {
      initial.push({
        mode: 'catalog',
        itemId: physical.id,
        description: pickText(physical.name, locale),
        quantity: 1,
        unitPriceUsd: physical.unitPriceUsd,
        priceInput: String(usdToCurrencyInput(physical.unitPriceUsd, currency)),
      });
    } else if (service) {
      initial.push({
        mode: 'catalog',
        itemId: service.id,
        description: pickText(service.name, locale),
        quantity: 1,
        unitPriceUsd: service.unitPriceUsd,
        priceInput: String(usdToCurrencyInput(service.unitPriceUsd, currency)),
      });
    } else if (state.catalog[0]) {
      initial.push({
        mode: 'catalog',
        itemId: state.catalog[0].id,
        description: pickText(state.catalog[0].name, locale),
        quantity: 1,
        unitPriceUsd: state.catalog[0].unitPriceUsd,
        priceInput: String(usdToCurrencyInput(state.catalog[0].unitPriceUsd, currency)),
      });
    } else {
      initial.push({
        mode: 'custom',
        description: '',
        quantity: 1,
        unitPriceUsd: 0,
        priceInput: '',
      });
    }
    return initial;
  });

  useEffect(() => {
    if (!initialPartyId || !newOrderModalOpen) return;
    setEditingOrder(null);
    setPartyId(initialPartyId);
    onClearInitialParty?.();
  }, [initialPartyId, newOrderModalOpen]);

  useEffect(() => {
    if (!newOrderModalOpen || editingOrder) return;
    if (!state.parties.some((p) => p.id === partyId) && state.parties[0]) {
      setPartyId(state.parties[0].id);
    }
    if (!state.warehouses.some((w) => w.id === warehouseId) && state.warehouses[0]) {
      const def = state.warehouses.find((w) => w.isDefault) ?? state.warehouses[0];
      setWarehouseId(def.id);
    }
    if (lines.length === 0) {
      if (state.catalog[0]) {
        const first = state.catalog[0];
        setLines([
          {
            mode: 'catalog',
            itemId: first.id,
            description: pickText(first.name, locale),
            quantity: 1,
            unitPriceUsd: first.unitPriceUsd,
            priceInput: String(usdToCurrencyInput(first.unitPriceUsd, currency)),
          },
        ]);
      } else {
        setLines([
          {
            mode: 'custom',
            description: '',
            quantity: 1,
            unitPriceUsd: 0,
            priceInput: '',
          },
        ]);
      }
    }
  }, [newOrderModalOpen, editingOrder, state.parties, state.catalog, state.warehouses, warehouseId, currency, locale]);

  const openEditDraftOrder = (order: SalesOrder) => {
    setEditingOrder(order);
    setPartyId(order.partyId);
    setWarehouseId(
      order.warehouseId ??
        state.warehouses.find((w) => w.isDefault)?.id ??
        state.warehouses[0]?.id ??
        '',
    );
    setOrderOwnerUserId(order.ownerUserId ?? '');
    setLines(
      order.lines.length > 0
        ? order.lines.map((l) => {
            const cat = l.itemId
              ? state.catalog.find((c) => c.id === l.itemId)
              : undefined;
            return {
              mode: cat ? 'catalog' : 'custom',
              itemId: cat ? cat.id : undefined,
              description:
                l.description ||
                (cat ? pickText(cat.name, locale) : ''),
              quantity: Math.max(1, l.quantity),
              unitPriceUsd: l.unitPriceUsd,
              priceInput: String(usdToCurrencyInput(l.unitPriceUsd, currency)),
            };
          })
        : [
            {
              mode: 'custom',
              description: '',
              quantity: 1,
              unitPriceUsd: 0,
              priceInput: '',
            },
          ],
    );
  };

  const closeOrderModal = () => {
    setEditingOrder(null);
    onCloseNewOrderModal();
  };

  const taxRate = getTaxRateForConfig(state.config);
  const taxInclusive = Boolean(state.config.taxInclusive);
  const draftLinesSum = lines.reduce(
    (sum, l) => sum + l.quantity * l.unitPriceUsd,
    0,
  );
  const {
    subtotalUsd: draftSubtotal,
    taxUsd: draftTax,
    totalUsd: draftTotal,
  } = computeTaxBreakdownUsd(draftLinesSum, taxRate, taxInclusive);

  const handleItemChange = (
    index: number,
    itemId: string,
    selectedCatalogItem?: CatalogItem,
  ) => {
    const item =
      selectedCatalogItem ?? state.catalog.find((c) => c.id === itemId);
    if (!item) return;
    setLines((prev) =>
      prev.map((l, idx) =>
        idx === index
          ? {
              ...l,
              mode: 'catalog',
              itemId: item.id,
              description: pickText(item.name, locale),
              unitPriceUsd: item.unitPriceUsd,
              priceInput: String(usdToCurrencyInput(item.unitPriceUsd, currency)),
            }
          : l,
      ),
    );
  };

  const handleCustomDescChange = (index: number, description: string) => {
    setLines((prev) =>
      prev.map((l, idx) => (idx === index ? { ...l, description } : l)),
    );
  };

  const handleCustomPriceChange = (index: number, raw: string) => {
    const numeric = Number(raw);
    const usd =
      raw.trim() !== '' && Number.isFinite(numeric) && numeric >= 0
        ? currencyInputToUsd(numeric, currency)
        : 0;
    setLines((prev) =>
      prev.map((l, idx) =>
        idx === index ? { ...l, priceInput: raw, unitPriceUsd: usd } : l,
      ),
    );
  };

  const handleLineModeToggle = (index: number, mode: 'catalog' | 'custom') => {
    setLines((prev) =>
      prev.map((l, idx) => {
        if (idx !== index) return l;
        if (mode === 'catalog' && state.catalog[0]) {
          const cat = state.catalog.find((c) => c.id === l.itemId) ?? state.catalog[0];
          return {
            ...l,
            mode: 'catalog',
            itemId: cat.id,
            description: pickText(cat.name, locale),
            unitPriceUsd: cat.unitPriceUsd,
            priceInput: String(usdToCurrencyInput(cat.unitPriceUsd, currency)),
          };
        }
        return {
          ...l,
          mode: 'custom',
          itemId: undefined,
          description: l.mode === 'catalog' ? '' : l.description ?? '',
        };
      }),
    );
  };

  const handleQtyChange = (index: number, quantity: number) => {
    const safeQty = Math.max(1, quantity);
    setLines((prev) =>
      prev.map((l, idx) => (idx === index ? { ...l, quantity: safeQty } : l)),
    );
  };

  const handleAddLine = (mode: 'catalog' | 'custom' = state.catalog.length > 0 ? 'catalog' : 'custom') => {
    if (mode === 'catalog' && state.catalog[0]) {
      const fallback = state.catalog[0];
      setLines((prev) => [
        ...prev,
        {
          mode: 'catalog',
          itemId: fallback.id,
          description: pickText(fallback.name, locale),
          quantity: 1,
          unitPriceUsd: fallback.unitPriceUsd,
          priceInput: String(usdToCurrencyInput(fallback.unitPriceUsd, currency)),
        },
      ]);
      return;
    }
    setLines((prev) => [
      ...prev,
      {
        mode: 'custom',
        description: '',
        quantity: 1,
        unitPriceUsd: 0,
        priceInput: '',
      },
    ]);
  };

  const handleRemoveLine = (index: number) => {
    if (lines.length <= 1) return;
    setLines((prev) => prev.filter((_, idx) => idx !== index));
  };

  const hasValidLines =
    lines.length > 0 &&
    lines.every((l) =>
      l.mode === 'catalog'
        ? Boolean(l.itemId)
        : Boolean(l.description && l.description.trim().length > 0),
    );

  const [submittingOrder, setSubmittingOrder] = useState(false);

  const handleSubmitOrder = async (confirmImmediately: boolean) => {
    if (!partyId || !hasValidLines || submittingOrder) return;
    setSubmittingOrder(true);
    try {
      const mappedLines = lines.map((l) =>
        l.mode === 'catalog' && l.itemId
          ? {
              itemId: l.itemId,
              description: l.description,
              quantity: l.quantity,
              unitPriceUsd: l.unitPriceUsd,
            }
          : {
              description: (l.description ?? '').trim(),
              quantity: l.quantity,
              unitPriceUsd: l.unitPriceUsd,
            },
      );
      if (editingOrder) {
        const ok = await updateDraftOrder(editingOrder.id, {
          partyId,
          warehouseId: warehouseId || null,
          ownerUserId: orderOwnerUserId || null,
          lines: mappedLines,
        });
        if (ok) {
          if (confirmImmediately && canConfirm) {
            confirmOrder(editingOrder.id);
          }
          setEditingOrder(null);
        }
        return;
      }
      const ok = await createOrder({
        partyId,
        warehouseId: warehouseId || undefined,
        ownerUserId: orderOwnerUserId || undefined,
        lines: mappedLines,
        confirmImmediately,
      });
      if (ok) {
        setOrderOwnerUserId('');
        onCloseNewOrderModal();
      }
    } finally {
      setSubmittingOrder(false);
    }
  };

  const handleExportCsv = async () => {
    setExportingCsv(true);
    try {
      const { blob, filename } = await exportCsvResource('orders');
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

  const handleReturnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnTargetOrder || !returnReason.trim()) return;
    setReturningBusy(true);
    const ok = await returnOrder(returnTargetOrder.id, returnReason.trim());
    setReturningBusy(false);
    if (ok) {
      setReturnReason('');
      setReturnTargetOrder(null);
    }
  };

  const salesActiveFilterCount =
    (statusFilter !== 'all' ? 1 : 0) +
    (canManageOwners && ownerFilter !== 'all' ? 1 : 0);

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Sales Header & Primary Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-[20px] sm:text-[22px] font-semibold text-[#1d1d1f] tracking-tight dark:text-[#f5f5f7]">
          {t(locale, 'notifCat_sales')}
        </h2>

        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden md:block">
            <ViewModeSwitcher
              value={displayMode}
              onChange={setDisplayMode}
              locale={locale}
            />
          </div>

          <button
            type="button"
            disabled={exportingCsv}
            onClick={() => void handleExportCsv()}
            title={t(locale, 'csvExportBtn')}
            aria-label={t(locale, 'csvExportBtn')}
            className="inline-flex items-center gap-1.5 h-10 md:h-9 px-3 sm:px-3.5 text-[12.5px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] disabled:opacity-50 whitespace-nowrap dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366]"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t(locale, 'csvExportBtn')}</span>
          </button>

          {canWriteSales && onOpenNewOrderModal && (
            <button
              type="button"
              onClick={onOpenNewOrderModal}
              className="inline-flex items-center gap-1.5 h-10 md:h-9 px-4 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t(locale, 'newOrder')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Filter Bar & Search */}
      <CollapsibleFilterBar
        locale={locale}
        searchValue={searchQuery}
        onSearchChange={(val) => {
          setSearchQuery(val);
          setPage(1);
        }}
        searchPlaceholder={t(locale, 'pagSearchRecordsPh')}
        activeFilterCount={salesActiveFilterCount}
        onResetFilters={() => {
          setStatusFilter('all');
          setOwnerFilter('all');
          setPage(1);
        }}
      >
        <div className="inline-flex items-center gap-1 p-1 bg-[#f5f5f7] rounded-full overflow-x-auto no-scrollbar max-w-full dark:bg-[#2c2c2e]">
          {(
            [
              ['all', t(locale, 'all')],
              ['draft', t(locale, 'draft')],
              ['confirmed', t(locale, 'confirmed')],
              ['paid', t(locale, 'paid')],
              ['cancelled', t(locale, 'cancelled')],
              ['returned', t(locale, 'returned')],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setStatusFilter(key);
                setPage(1);
              }}
              className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded-full transition-all whitespace-nowrap shrink-0 ${
                statusFilter === key
                  ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                  : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {canManageOwners && (
          <select
            aria-label={
              locale === 'fa' ? 'فیلتر بر اساس کارشناس مسئول' : 'Filter by owner'
            }
            value={ownerFilter}
            onChange={(e) => {
              setOwnerFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-full bg-[#f5f5f7] border border-[#d2d2d7] px-3.5 text-[12.5px] text-[#1d1d1f] focus:border-[#0071e3] focus:outline-none dark:bg-[#2c2c2e] dark:border-[#38383a] dark:text-[#f5f5f7]"
          >
            <option value="all">
              {locale === 'fa' ? 'همه کارشناسان' : 'All owners'}
            </option>
            {teamOwners.map((owner) => (
              <option key={owner.userId} value={owner.userId}>
                {owner.fullName}
              </option>
            ))}
            <option value="unassigned">
              {locale === 'fa' ? 'بدون مسئول' : 'Unassigned'}
            </option>
          </select>
        )}
      </CollapsibleFilterBar>

      {/* Orders List (Always Cards on Mobile <md; Table / Compact / Cards on Desktop) */}
      <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
        {ordersQuery.items.length === 0 ? (
          <div className="px-6 py-10 text-center text-[13px] text-[#86868b] dark:text-[#8e8e93]">
            {t(locale, 'noResults')}
          </div>
        ) : (
          <>
            <div
              className={`${
                displayMode === 'cards' ? 'grid' : 'grid md:hidden'
              } p-3.5 sm:p-5 grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4 bg-[#f5f5f7]/40 dark:bg-[#2c2c2e]/40`}
            >
              {ordersQuery.items.map((order) => {
                const party = state.parties.find((p) => p.id === order.partyId);
                const statusClass =
                  order.status === 'paid'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : order.status === 'confirmed'
                      ? 'text-[#0066cc] dark:text-[#2997ff]'
                      : order.status === 'returned'
                        ? 'text-rose-700 dark:text-rose-400'
                        : order.status === 'cancelled'
                          ? 'text-[#86868b] dark:text-[#8e8e93]'
                          : 'text-amber-700 dark:text-amber-400';

                return (
                  <div
                    key={order.id}
                    onClick={() => setSelectedOrderId(order.id)}
                    className="bg-white border border-[#d2d2d7]/70 rounded-[16px] p-4 flex flex-col justify-between gap-3.5 cursor-pointer hover:border-[#0071e3]/50 hover:shadow-[0_6px_20px_rgba(0,0,0,0.05)] transition-all dark:bg-[#1c1c1e] dark:border-[#38383a]/70"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-mono text-[13.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                            {order.number}
                          </div>
                          <div className="text-[11.5px] text-[#6e6e73] tabular-nums mt-0.5 dark:text-[#a1a1a6]">
                            {formatDate(order.createdAt, calendar, locale)}
                          </div>
                        </div>
                        <span className={`text-[12px] font-semibold ${statusClass}`}>
                          {t(locale, order.status)}
                        </span>
                      </div>

                      <div className="pt-1 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                        <div className="text-[13.5px] font-medium text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                          {party ? pickText(party.name, locale) : '—'}
                        </div>
                        {order.ownerDisplayName && (
                          <div className="text-[11.5px] text-[#6e6e73] mt-0.5 truncate dark:text-[#a1a1a6]">
                            {locale === 'fa' ? 'مسئول: ' : 'Owner: '}
                            {order.ownerDisplayName}
                          </div>
                        )}
                      </div>

                      <div className="space-y-1 text-[12.5px] text-[#424245] dark:text-[#d1d1d6]">
                        {order.lines.slice(0, 3).map((line, i) => {
                          const cat = line.itemId
                            ? state.catalog.find((c) => c.id === line.itemId)
                            : undefined;
                          const label =
                            line.description ||
                            (cat ? pickText(cat.name, locale) : line.itemId || (locale === 'fa' ? 'ردیف فروش' : 'Custom Item'));
                          return (
                            <div key={i} className="truncate">
                              <span className="font-semibold tabular-nums">
                                {line.quantity}×
                              </span>{' '}
                              {label}
                            </div>
                          );
                        })}
                        {order.lines.length > 3 && (
                          <div className="text-[11.5px] text-[#86868b] dark:text-[#8e8e93]">
                            +{order.lines.length - 3}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2.5 pt-2.5 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          {t(locale, 'tax')} {(order.taxRate * 100).toFixed(1).replace(/\.0$/, '')}%
                          {(order.linkedInvoiceId || order.linkedProjectId) && (
                            <span className="ms-2 font-mono">
                              {[
                                order.linkedInvoiceId ? 'INV' : null,
                                order.linkedProjectId ? 'PRJ' : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          )}
                        </span>
                        <span className="font-semibold text-[15px] text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                          {formatMoney(order.totalUsd, currency, locale)}
                        </span>
                      </div>

                      <div
                        className="flex flex-wrap items-center justify-end gap-1.5 pt-0.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            openOrderQuickTask(
                              order,
                              party ? pickText(party.name, locale) : undefined,
                            )
                          }
                          title={
                            locale === 'fa'
                              ? 'ثبت پیگیری یا وظیفه برای این سفارش'
                              : 'Schedule follow-up task for this order'
                          }
                          aria-label={locale === 'fa' ? 'پیگیری' : 'Task'}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11.5px] font-medium text-[#424245] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full transition-colors whitespace-nowrap shrink-0 dark:text-[#d1d1d6] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                        >
                          <CalendarClock className="w-3.5 h-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                          {(openTasksByOrderId.get(order.id) ?? 0) > 0 && (
                            <span className="px-1.5 rounded-full bg-[#0071e3] text-white text-[10px] tabular-nums">
                              {openTasksByOrderId.get(order.id)}
                            </span>
                          )}
                        </button>
                        {order.status === 'draft' && canWriteSales && (
                          <button
                            type="button"
                            onClick={() => openEditDraftOrder(order)}
                            title={locale === 'fa' ? 'ویرایش پیش‌نویس سفارش' : 'Edit draft order'}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full transition-colors whitespace-nowrap shrink-0 dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>{locale === 'fa' ? 'ویرایش' : 'Edit'}</span>
                          </button>
                        )}
                        {order.status === 'draft' && canConfirm && (
                          <button
                            type="button"
                            onClick={() => confirmOrder(order.id)}
                            title={t(locale, 'confirmOrder')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-[11.5px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full transition-colors whitespace-nowrap shrink-0"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{locale === 'fa' ? 'تأیید' : 'Confirm'}</span>
                          </button>
                        )}
                        {(order.status === 'confirmed' || order.status === 'paid') &&
                          !order.fulfilledAt &&
                          hasPhysicalItems(order) &&
                          canConfirm && (
                            <button
                              type="button"
                              onClick={() => {
                                setFulfillNote('');
                                setFulfillTargetOrder(order);
                              }}
                              title={locale === 'fa' ? 'ارسال و تحویل سفارش از انبار' : 'Dispatch order from warehouse'}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11.5px] font-medium text-[#0066cc] bg-[#0071e3]/10 hover:bg-[#0071e3]/18 rounded-full transition-colors whitespace-nowrap shrink-0 dark:text-[#2997ff]"
                            >
                              <Truck className="w-3.5 h-3.5" />
                              <span>{locale === 'fa' ? 'ارسال' : 'Dispatch'}</span>
                            </button>
                          )}
                        {order.status === 'confirmed' && canConfirm && (
                          <button
                            type="button"
                            disabled={payingOrderId === order.id}
                            onClick={() => void handleMarkOrderPaid(order.id)}
                            title={locale === 'fa' ? 'ثبت پرداخت سفارش' : 'Mark order as paid'}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-[11.5px] font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-full disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>
                              {payingOrderId === order.id
                                ? t(locale, 'savingEllipsis')
                                : locale === 'fa'
                                  ? 'پرداخت'
                                  : 'Mark Paid'}
                            </span>
                          </button>
                        )}
                        {(order.status === 'draft' || order.status === 'confirmed') &&
                          !order.fulfilledAt &&
                          canConfirm && (
                            <button
                              type="button"
                              onClick={() => setPendingCancelOrder(order)}
                              title={t(locale, 'salesCancelOrderBtn')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11.5px] font-medium text-[#6e6e73] bg-[#f5f5f7] hover:bg-rose-50 hover:text-rose-700 rounded-full transition-colors whitespace-nowrap shrink-0 dark:text-[#a1a1a6] dark:bg-[#2c2c2e] dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>{locale === 'fa' ? 'لغو' : 'Cancel'}</span>
                            </button>
                          )}
                        {(order.status === 'confirmed' || order.status === 'paid') &&
                          canConfirm && (
                            <button
                              type="button"
                              onClick={() => {
                                setReturnReason('');
                                setReturnTargetOrder(order);
                              }}
                              title={t(locale, 'salesReturnOrderBtn')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11.5px] font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-full transition-colors whitespace-nowrap shrink-0 dark:text-rose-400 dark:bg-rose-500/15 dark:hover:bg-rose-500/25"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>{locale === 'fa' ? 'مرجوعی' : 'Return'}</span>
                            </button>
                          )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {displayMode !== 'cards' && (
              <div className="hidden md:block overflow-x-auto">
                <table
                  className={`w-full ${
                    displayMode === 'compact' ? 'text-[12.5px]' : 'text-[14px]'
                  }`}
                >
            <thead>
              <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                <th className="text-start font-medium px-6 py-3.5">
                  {t(locale, 'orderNumber')}
                </th>
                <th className="text-start font-medium px-4 py-3.5">
                  {t(locale, 'party')}
                </th>
                <th className="text-start font-medium px-4 py-3.5">
                  {t(locale, 'itemsSummary')}
                </th>
                <th className="text-start font-medium px-4 py-3.5">
                  {t(locale, 'status')}
                </th>
                <th className="text-end font-medium px-4 py-3.5">
                  {t(locale, 'total')}
                </th>
                <th className="text-end font-medium px-6 py-3.5">
                  {t(locale, 'actions')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
              {ordersQuery.items.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-6 py-10 text-center text-[13px] text-[#86868b] dark:text-[#8e8e93]"
                  >
                    {t(locale, 'noResults')}
                  </td>
                </tr>
              ) : (
                ordersQuery.items.map((order) => {
                const party = state.parties.find((p) => p.id === order.partyId);
                const physicalCount = order.lines.filter(
                  (l) =>
                    state.catalog.find((c) => c.id === l.itemId)?.itemType ===
                    'PHYSICAL_PRODUCT',
                ).length;
                const serviceCount = order.lines.filter(
                  (l) =>
                    state.catalog.find((c) => c.id === l.itemId)?.itemType ===
                    'SERVICE',
                ).length;

                const statusClass =
                  order.status === 'paid'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : order.status === 'confirmed'
                      ? 'text-[#0066cc] dark:text-[#2997ff]'
                      : order.status === 'returned'
                        ? 'text-rose-700 dark:text-rose-400'
                        : order.status === 'cancelled'
                          ? 'text-[#86868b] dark:text-[#8e8e93]'
                          : 'text-amber-700 dark:text-amber-400';

                const isCompact = displayMode === 'compact';
                return (
                  <tr
                    key={order.id}
                    onClick={() => setSelectedOrderId(order.id)}
                    className="hover:bg-[#f5f5f7]/60 cursor-pointer transition-colors dark:hover:bg-[#2c2c2e]/60"
                  >
                    <td className={`${isCompact ? 'px-4 py-2' : 'px-6 py-4'} align-top whitespace-nowrap`}>
                      <div className="font-mono text-[13px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {order.number}
                      </div>
                      <div className="text-[11.5px] text-[#6e6e73] tabular-nums mt-0.5 dark:text-[#a1a1a6]">
                        {formatDate(order.createdAt, calendar, locale)}
                      </div>
                    </td>
                    <td className={`${isCompact ? 'px-3 py-2' : 'px-4 py-4'} align-top text-[#1d1d1f] font-medium dark:text-[#f5f5f7]`}>
                      <div>{party ? pickText(party.name, locale) : '—'}</div>
                      {order.ownerDisplayName && (
                        <div className="text-[11.5px] text-[#6e6e73] font-normal mt-0.5 dark:text-[#a1a1a6]">
                          {order.ownerDisplayName}
                        </div>
                      )}
                    </td>
                    <td className={`${isCompact ? 'px-3 py-2' : 'px-4 py-4'} align-top`}>
                      {isCompact ? (
                        <div className="text-[12px] text-[#424245] truncate max-w-[220px] dark:text-[#d1d1d6]">
                          {order.lines
                            .map((line) => {
                              const cat = line.itemId
                                ? state.catalog.find((c) => c.id === line.itemId)
                                : undefined;
                              const label =
                                line.description ||
                                (cat ? pickText(cat.name, locale) : line.itemId || (locale === 'fa' ? 'ردیف فروش' : 'Custom Item'));
                              return `${line.quantity}× ${label}`;
                            })
                            .join(' · ')}
                        </div>
                      ) : (
                        <div className="space-y-1">
                          {order.lines.map((line, i) => {
                            const cat = line.itemId
                              ? state.catalog.find((c) => c.id === line.itemId)
                              : undefined;
                            const label =
                              line.description ||
                              (cat ? pickText(cat.name, locale) : line.itemId || (locale === 'fa' ? 'ردیف فروش' : 'Custom Item'));
                            return (
                              <div key={i} className="text-[13px] text-[#1d1d1f] dark:text-[#f5f5f7]">
                                <span className="font-semibold tabular-nums">
                                  {line.quantity}×
                                </span>{' '}
                                {label}
                              </div>
                            );
                          })}
                          <div className="text-[11.5px] text-[#6e6e73] pt-0.5 dark:text-[#a1a1a6]">
                            {physicalCount > 0 &&
                              `${physicalCount} ${t(locale, 'physicalProduct')}`}
                            {physicalCount > 0 && serviceCount > 0 && ' · '}
                            {serviceCount > 0 &&
                              `${serviceCount} ${t(locale, 'serviceItem')}`}
                          </div>
                        </div>
                      )}
                    </td>
                    <td
                      className={`${isCompact ? 'px-3 py-2 text-[12px]' : 'px-4 py-4 text-[13px]'} align-top whitespace-nowrap`}
                    >
                      <div className={`font-medium ${statusClass}`}>
                        {t(locale, order.status)}
                      </div>
                      {!isCompact && order.fulfilledAt && (
                        <div className="text-[11px] text-emerald-700 font-medium mt-0.5 dark:text-emerald-400">
                          {locale === 'fa' ? 'ارسال‌شده' : 'Dispatched'}
                        </div>
                      )}
                      {!isCompact && (order.linkedInvoiceId || order.linkedProjectId) && (
                        <div className="text-[11px] text-[#86868b] font-mono mt-0.5 dark:text-[#8e8e93]">
                          {[
                            order.linkedInvoiceId ? 'INV' : null,
                            order.linkedProjectId ? 'PRJ' : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                    </td>
                    <td className={`${isCompact ? 'px-3 py-2' : 'px-4 py-4'} align-top text-end tabular-nums whitespace-nowrap`}>
                      <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {formatMoney(order.totalUsd, currency, locale)}
                      </div>
                      {!isCompact && (
                        <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          {t(locale, 'tax')} {(order.taxRate * 100).toFixed(1).replace(/\.0$/, '')}%
                        </div>
                      )}
                    </td>
                    <td
                      className={`${isCompact ? 'px-4 py-2' : 'px-6 py-4'} align-top text-end whitespace-nowrap`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            openOrderQuickTask(
                              order,
                              party ? pickText(party.name, locale) : undefined,
                            )
                          }
                          title={
                            locale === 'fa'
                              ? 'ثبت پیگیری یا وظیفه برای این سفارش'
                              : 'Schedule follow-up task for this order'
                          }
                          aria-label={locale === 'fa' ? 'پیگیری' : 'Task'}
                          className={`inline-flex items-center justify-center gap-1 ${
                            isCompact ? 'px-2 py-1 text-[11.5px]' : 'px-2.5 py-1.5 text-[12px]'
                          } font-medium text-[#424245] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full transition-colors shrink-0 dark:text-[#d1d1d6] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]`}
                        >
                          <CalendarClock className="w-3.5 h-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                          {(openTasksByOrderId.get(order.id) ?? 0) > 0 && (
                            <span className="px-1.5 rounded-full bg-[#0071e3] text-white text-[10px] tabular-nums">
                              {openTasksByOrderId.get(order.id)}
                            </span>
                          )}
                        </button>
                        {order.status === 'draft' && canWriteSales && (
                          <button
                            type="button"
                            onClick={() => openEditDraftOrder(order)}
                            title={locale === 'fa' ? 'ویرایش پیش‌نویس سفارش' : 'Edit draft order'}
                            aria-label={locale === 'fa' ? 'ویرایش' : 'Edit'}
                            className={`inline-flex items-center gap-1 ${
                              isCompact ? 'px-2 py-1 text-[11.5px]' : 'px-2.5 py-1.5 text-[12px]'
                            } font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full transition-colors whitespace-nowrap shrink-0 dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            {!isCompact && <span>{locale === 'fa' ? 'ویرایش' : 'Edit'}</span>}
                          </button>
                        )}
                        {order.status === 'draft' && canConfirm && (
                          <button
                            type="button"
                            onClick={() => confirmOrder(order.id)}
                            title={t(locale, 'confirmOrder')}
                            className={`inline-flex items-center gap-1 ${
                              isCompact ? 'px-2.5 py-1 text-[11.5px]' : 'px-3 py-1.5 text-[12px]'
                            } font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full active:scale-[0.98] transition-all whitespace-nowrap shrink-0`}
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{locale === 'fa' ? 'تأیید' : 'Confirm'}</span>
                          </button>
                        )}
                        {(order.status === 'confirmed' || order.status === 'paid') &&
                          !order.fulfilledAt &&
                          hasPhysicalItems(order) &&
                          canConfirm && (
                            <button
                              type="button"
                              onClick={() => {
                                setFulfillNote('');
                                setFulfillTargetOrder(order);
                              }}
                              title={locale === 'fa' ? 'ارسال و تحویل سفارش از انبار' : 'Dispatch order from warehouse'}
                              aria-label={locale === 'fa' ? 'ارسال' : 'Dispatch'}
                              className={`inline-flex items-center gap-1 ${
                                isCompact ? 'px-2 py-1 text-[11.5px]' : 'px-2.5 py-1.5 text-[12px]'
                              } font-medium text-[#0066cc] bg-[#0071e3]/10 hover:bg-[#0071e3]/18 rounded-full transition-colors whitespace-nowrap shrink-0 dark:text-[#2997ff]`}
                            >
                              <Truck className="w-3.5 h-3.5" />
                              {!isCompact && <span>{locale === 'fa' ? 'ارسال' : 'Dispatch'}</span>}
                            </button>
                          )}
                        {order.status === 'confirmed' && canConfirm && (
                          <button
                            type="button"
                            disabled={payingOrderId === order.id}
                            onClick={() => void handleMarkOrderPaid(order.id)}
                            title={locale === 'fa' ? 'ثبت پرداخت سفارش' : 'Mark order as paid'}
                            className={`inline-flex items-center gap-1 ${
                              isCompact ? 'px-2.5 py-1 text-[11.5px]' : 'px-3 py-1.5 text-[12px]'
                            } font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-full active:scale-[0.98] disabled:opacity-60 transition-all whitespace-nowrap shrink-0`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>
                              {payingOrderId === order.id
                                ? t(locale, 'savingEllipsis')
                                : locale === 'fa'
                                  ? 'پرداخت'
                                  : isCompact
                                    ? 'Paid'
                                    : 'Mark Paid'}
                            </span>
                          </button>
                        )}
                        {(order.status === 'draft' || order.status === 'confirmed') &&
                          !order.fulfilledAt &&
                          canConfirm && (
                            <button
                              type="button"
                              onClick={() => setPendingCancelOrder(order)}
                              title={t(locale, 'salesCancelOrderBtn')}
                              aria-label={t(locale, 'salesCancelOrderBtn')}
                              className={`inline-flex items-center gap-1 ${
                                isCompact ? 'px-2 py-1 text-[11.5px]' : 'px-2.5 py-1.5 text-[12px]'
                              } font-medium text-[#6e6e73] bg-[#f5f5f7] hover:bg-rose-50 hover:text-rose-700 rounded-full transition-colors whitespace-nowrap shrink-0 dark:text-[#a1a1a6] dark:bg-[#2c2c2e] dark:hover:bg-rose-500/15 dark:hover:text-rose-300`}
                            >
                              <Ban className="w-3.5 h-3.5" />
                              {!isCompact && <span>{locale === 'fa' ? 'لغو' : 'Cancel'}</span>}
                            </button>
                          )}
                        {(order.status === 'confirmed' || order.status === 'paid') &&
                          canConfirm && (
                            <button
                              type="button"
                              onClick={() => {
                                setReturnReason('');
                                setReturnTargetOrder(order);
                              }}
                              title={t(locale, 'salesReturnOrderBtn')}
                              aria-label={t(locale, 'salesReturnOrderBtn')}
                              className={`inline-flex items-center gap-1 ${
                                isCompact ? 'px-2 py-1 text-[11.5px]' : 'px-2.5 py-1.5 text-[12px]'
                              } font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-full transition-colors whitespace-nowrap shrink-0 dark:text-rose-400 dark:bg-rose-500/15 dark:hover:bg-rose-500/25`}
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              {!isCompact && <span>{locale === 'fa' ? 'مرجوعی' : 'Return'}</span>}
                            </button>
                          )}
                      </div>
                    </td>
                  </tr>
                );
              }))}
            </tbody>
          </table>
              </div>
            )}
          </>
        )}
        <PaginationBar
          page={ordersQuery.page}
          pageSize={ordersQuery.pageSize}
          total={ordersQuery.total}
          totalPages={ordersQuery.totalPages}
          loading={ordersQuery.loading}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </div>

      {/* Apple Store Configurator-Style Hybrid Order Modal (Create / Edit Draft) */}
      {(newOrderModalOpen || Boolean(editingOrder)) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={closeOrderModal}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-white border border-[#d2d2d7] rounded-[24px] p-6 sm:p-7 space-y-6 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6 overflow-visible dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-4 dark:border-[#38383a]/60">
              <div>
                <h3 className="font-display text-[21px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {editingOrder
                    ? locale === 'fa'
                      ? 'ویرایش پیش‌نویس سفارش'
                      : 'Edit Draft Order'
                    : t(locale, 'newOrder')}
                </h3>
                {editingOrder && (
                  <div className="text-[12px] font-mono text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                    {editingOrder.number}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={closeOrderModal}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] hover:text-[#1d1d1f] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {state.parties.length === 0 && (
              <div className="p-3.5 text-[13px] text-amber-800 bg-amber-50 border border-amber-200 rounded-[12px] dark:text-amber-300 dark:bg-amber-500/15 dark:border-amber-500/30">
                {locale === 'fa'
                  ? 'برای ثبت فروش، ابتدا حداقل یک مشتری در بخش طرف‌های حساب ثبت کنید.'
                  : 'Create at least one customer in CRM Parties before recording a sale.'}
              </div>
            )}

            <div>
              <label className="block text-[13px] font-medium text-[#1d1d1f] mb-2 dark:text-[#f5f5f7]">
                {t(locale, 'selectParty')}
              </label>
              <SearchableSelect<Party>
                resource="parties"
                value={partyId}
                onChange={(id) => setPartyId(id)}
                selectedLabel={(() => {
                  const p = state.parties.find((x) => x.id === partyId);
                  return p ? pickText(p.name, locale) : undefined;
                })()}
                selectedSublabel={
                  state.parties.find((x) => x.id === partyId)?.code
                }
                placeholder={t(locale, 'selectParty')}
                getOptionId={(p) => p.id}
                getOptionLabel={(p) => pickText(p.name, locale)}
                getOptionSublabel={(p) => `${p.code} · ${p.email}`}
              />
            </div>

            {state.warehouses.length > 0 && state.catalog.length > 0 && (
              <div>
                <label className="block text-[13px] font-medium text-[#1d1d1f] mb-2 dark:text-[#f5f5f7]">
                  {t(locale, 'salesDispatchWarehouseLabel')}
                </label>
                <select
                  value={warehouseId}
                  onChange={(e) => setWarehouseId(e.target.value)}
                  className="w-full px-4 py-2 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                >
                  {state.warehouses.map((wh) => (
                    <option key={wh.id} value={wh.id}>
                      {wh.code} · {pickText(wh.name, locale)} ({pickText(wh.city, locale)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {canManageOwners && (
              <div>
                <label className="block text-[13px] font-medium text-[#1d1d1f] mb-2 dark:text-[#f5f5f7]">
                  {locale === 'fa' ? 'کاربر مسئول' : 'Record Owner'}
                </label>
                <select
                  value={orderOwnerUserId}
                  onChange={(e) => setOrderOwnerUserId(e.target.value)}
                  className="w-full px-4 py-2 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                >
                  <option value="">
                    {locale === 'fa'
                      ? 'خودکار (مسئول مشتری / شما)'
                      : 'Auto (Customer owner / You)'}
                  </option>
                  {teamOwners.map((owner) => (
                    <option key={owner.userId} value={owner.userId}>
                      {owner.fullName}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[13px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'itemsSummary')}
                </span>
                <div className="flex items-center gap-3">
                  {state.catalog.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleAddLine('catalog')}
                      className="text-[12.5px] font-medium text-[#0066cc] hover:underline dark:text-[#2997ff]"
                    >
                      + {locale === 'fa' ? 'از کاتالوگ' : 'From Catalog'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleAddLine('custom')}
                    className="text-[12.5px] font-medium text-[#1d1d1f] hover:text-[#0066cc] hover:underline dark:text-[#f5f5f7] dark:hover:text-[#2997ff]"
                  >
                    + {locale === 'fa' ? 'ردیف دستی' : 'Custom Line'}
                  </button>
                </div>
              </div>

              {lines.map((line, index) => {
                const selectedItem =
                  line.mode === 'catalog' && line.itemId
                    ? state.catalog.find((c) => c.id === line.itemId)
                    : undefined;
                return (
                  <div
                    key={index}
                    className="space-y-2 py-2.5 border-b border-[#f5f5f7] dark:border-[#2c2c2e]"
                  >
                    {state.catalog.length > 0 && (
                      <div className="flex items-center gap-1.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => handleLineModeToggle(index, 'catalog')}
                          className={`px-2.5 py-0.5 rounded-full font-medium transition-colors ${
                            line.mode === 'catalog'
                              ? 'bg-[#1d1d1f] text-white dark:bg-[#f5f5f7] dark:text-[#1d1d1f]'
                              : 'bg-[#f5f5f7] text-[#6e6e73] hover:text-[#1d1d1f] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                          }`}
                        >
                          {locale === 'fa' ? 'کاتالوگ انبار' : 'Catalog'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleLineModeToggle(index, 'custom')}
                          className={`px-2.5 py-0.5 rounded-full font-medium transition-colors ${
                            line.mode === 'custom'
                              ? 'bg-[#1d1d1f] text-white dark:bg-[#f5f5f7] dark:text-[#1d1d1f]'
                              : 'bg-[#f5f5f7] text-[#6e6e73] hover:text-[#1d1d1f] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                          }`}
                        >
                          {locale === 'fa' ? 'ردیف دستی' : 'Custom'}
                        </button>
                      </div>
                    )}

                    <div className="grid grid-cols-12 gap-2 items-center">
                      <div className={line.mode === 'custom' ? 'col-span-5' : 'col-span-7'}>
                        {line.mode === 'catalog' ? (
                          <SearchableSelect<CatalogItem>
                            resource="catalog"
                            size="sm"
                            value={line.itemId ?? ''}
                            selectedLabel={
                              selectedItem
                                ? pickText(selectedItem.name, locale)
                                : undefined
                            }
                            selectedSublabel={selectedItem?.sku}
                            placeholder={t(locale, 'itemsSummary')}
                            getOptionId={(cat) => cat.id}
                            getOptionLabel={(cat) => pickText(cat.name, locale)}
                            getOptionSublabel={(cat) =>
                              `${
                                cat.itemType === 'PHYSICAL_PRODUCT'
                                  ? t(locale, 'physicalProduct')
                                  : t(locale, 'serviceItem')
                              } · ${cat.sku} · ${formatMoney(cat.unitPriceUsd, currency, locale)}`
                            }
                            onChange={(id, cat) => handleItemChange(index, id, cat)}
                          />
                        ) : (
                          <input
                            type="text"
                            value={line.description ?? ''}
                            onChange={(e) =>
                              handleCustomDescChange(index, e.target.value)
                            }
                            placeholder={
                              locale === 'fa'
                                ? 'شرح کالا یا خدمت (مثلاً طراحی سایت یا مشاوره)'
                                : 'Item or service description'
                            }
                            className="w-full h-9 px-3.5 text-[12.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                          />
                        )}
                      </div>

                      {line.mode === 'custom' && (
                        <div className="col-span-3">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={line.priceInput}
                            onChange={(e) =>
                              handleCustomPriceChange(index, e.target.value)
                            }
                            placeholder={
                              locale === 'fa'
                                ? `قیمت (${currency})`
                                : `Price (${currency})`
                            }
                            className="w-full h-9 px-3 text-[12.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full tabular-nums focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                          />
                        </div>
                      )}

                      <div className="col-span-2">
                        <input
                          type="number"
                          min={1}
                          value={line.quantity}
                          onChange={(e) =>
                            handleQtyChange(index, Number(e.target.value))
                          }
                          aria-label={t(locale, 'quantity')}
                          className="w-full h-9 px-3 text-[12.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full tabular-nums focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                        />
                      </div>

                      <div
                        className={`${
                          line.mode === 'custom' ? 'col-span-1' : 'col-span-2'
                        } text-end text-[12.5px] font-semibold text-[#1d1d1f] tabular-nums truncate dark:text-[#f5f5f7]`}
                      >
                        {formatMoney(
                          line.quantity * line.unitPriceUsd,
                          currency,
                          locale,
                        )}
                      </div>

                      <div className="col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleRemoveLine(index)}
                          disabled={lines.length <= 1}
                          aria-label={t(locale, 'remove')}
                          className="h-9 w-9 inline-flex items-center justify-center rounded-full text-[#6e6e73] hover:bg-[#f5f5f7] hover:text-rose-600 disabled:opacity-30 dark:text-[#a1a1a6] dark:hover:bg-[#2c2c2e] dark:hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {line.mode === 'catalog' && selectedItem && (
                      <div className="text-[11.5px] text-[#6e6e73] font-mono px-2 dark:text-[#a1a1a6]">
                        {selectedItem.sku} ·{' '}
                        {formatMoney(selectedItem.unitPriceUsd, currency, locale)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="bg-[#f5f5f7] rounded-[14px] p-4 space-y-2 text-[13px] dark:bg-[#2c2c2e]">
              <div className="flex justify-between text-[#6e6e73] dark:text-[#a1a1a6]">
                <span>{t(locale, 'subtotal')}</span>
                <span className="tabular-nums text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {formatMoney(draftSubtotal, currency, locale)}
                </span>
              </div>
              <div className="flex justify-between text-[#6e6e73] dark:text-[#a1a1a6]">
                <span>
                  {t(locale, 'tax')} ({(taxRate * 100).toFixed(1).replace(/\.0$/, '')}%)
                  {taxInclusive
                    ? locale === 'fa'
                      ? ' · لحاظ‌شده در قیمت'
                      : ' · included'
                    : ''}
                </span>
                <span className="tabular-nums text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {formatMoney(draftTax, currency, locale)}
                </span>
              </div>
              <div className="flex justify-between text-[16px] font-semibold text-[#1d1d1f] pt-2 border-t border-[#d2d2d7] dark:text-[#f5f5f7] dark:border-[#38383a]">
                <span>{t(locale, 'total')}</span>
                <span className="tabular-nums">
                  {formatMoney(draftTotal, currency, locale)}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={closeOrderModal}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="button"
                disabled={!canWriteSales || !partyId || !hasValidLines || submittingOrder}
                onClick={() => void handleSubmitOrder(false)}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#1d1d1f] rounded-full hover:bg-[#424245] active:scale-[0.98] disabled:opacity-45 transition-all dark:text-[#1d1d1f] dark:bg-[#f5f5f7] dark:hover:bg-white"
              >
                {editingOrder
                  ? locale === 'fa'
                    ? 'ذخیره تغییرات'
                    : 'Save Changes'
                  : t(locale, 'createHybridOrder')}
              </button>
              {canConfirm && (
                <button
                  type="button"
                  disabled={!canWriteSales || !partyId || !hasValidLines || submittingOrder}
                  onClick={() => void handleSubmitOrder(true)}
                  className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] disabled:opacity-45 transition-all"
                >
                  {editingOrder
                    ? locale === 'fa'
                      ? 'ذخیره و تأیید'
                      : 'Save & Confirm'
                    : t(locale, 'createAndConfirm')}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Return Order */}
      {returnTargetOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
          onClick={() => setReturnTargetOrder(null)}
        >
          <form
            onSubmit={handleReturnSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <div>
                <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'salesReturnModalTitle')}
                </h3>
                <div className="text-[12px] font-mono text-[#6e6e73] dark:text-[#a1a1a6]">
                  {returnTargetOrder.number}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReturnTargetOrder(null)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                {t(locale, 'salesReturnReasonLabel')}
              </label>
              <textarea
                required
                rows={3}
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
                placeholder={t(locale, 'salesReturnReasonPh')}
                className="w-full px-4 py-2.5 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[18px] focus:bg-white focus:outline-none focus:border-[#0071e3] resize-none dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setReturnTargetOrder(null)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={returningBusy || !returnReason.trim()}
                className="px-5 py-2 text-[13px] font-medium text-white bg-rose-600 rounded-full hover:bg-rose-700 disabled:opacity-60"
              >
                {returningBusy ? t(locale, 'savingEllipsis') : t(locale, 'salesConfirmReturnBtn')}
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Modal: Fulfill / Dispatch Order */}
      {fulfillTargetOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
          onClick={() => setFulfillTargetOrder(null)}
        >
          <form
            onSubmit={handleFulfillSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <div>
                <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {locale === 'fa' ? 'ارسال و تحویل سفارش' : 'Dispatch & Fulfill Order'}
                </h3>
                <div className="text-[12px] font-mono text-[#6e6e73] dark:text-[#a1a1a6]">
                  {fulfillTargetOrder.number}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setFulfillTargetOrder(null)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-[12.5px] text-[#6e6e73] leading-relaxed dark:text-[#a1a1a6]">
              {locale === 'fa'
                ? 'با ثبت ارسال، موجودی رزروشده کالاهای فیزیکی این سفارش آزاد شده و به صورت قطعی از موجودی انبار کسر می‌شود.'
                : 'Dispatching releases reserved physical stock and permanently deducts on-hand inventory from the warehouse.'}
            </p>

            <div>
              <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                {locale === 'fa' ? 'کد رهگیری یا یادداشت ارسال (اختیاری)' : 'Tracking code / dispatch note (optional)'}
              </label>
              <input
                type="text"
                value={fulfillNote}
                onChange={(e) => setFulfillNote(e.target.value)}
                placeholder={
                  locale === 'fa'
                    ? 'مثلاً تیپاکس ۱۲۳۴۵۶ یا تحویل حضوری'
                    : 'e.g. DHL #928412 or hand-delivered'
                }
                className="w-full h-10 px-4 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setFulfillTargetOrder(null)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={fulfillingBusy}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
              >
                <Truck className="w-3.5 h-3.5" />
                <span>
                  {fulfillingBusy
                    ? t(locale, 'savingEllipsis')
                    : locale === 'fa'
                      ? 'ثبت ارسال'
                      : 'Confirm Dispatch'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Slide-Over Sales Order Detail Drawer (Opposite Main Sidebar) */}
      {selectedOrder && (() => {
        const party = state.parties.find((p) => p.id === selectedOrder.partyId);
        const warehouse = selectedOrder.warehouseId
          ? state.warehouses.find((w) => w.id === selectedOrder.warehouseId)
          : undefined;
        const linkedInvoice = selectedOrder.linkedInvoiceId
          ? state.invoices.find((inv) => inv.id === selectedOrder.linkedInvoiceId)
          : undefined;
        const linkedProject = selectedOrder.linkedProjectId
          ? state.projects.find((prj) => prj.id === selectedOrder.linkedProjectId)
          : undefined;
        const orderTasks = (state.workspaceTasks ?? []).filter(
          (wt) => wt.entityType === 'order' && wt.entityId === selectedOrder.id,
        );
        const linesSumUsd = selectedOrder.lines.reduce(
          (s, l) => s + l.quantity * l.unitPriceUsd,
          0,
        );
        const subtotalUsd =
          typeof selectedOrder.subtotalUsd === 'number'
            ? selectedOrder.subtotalUsd
            : linesSumUsd;
        const taxUsd =
          typeof selectedOrder.taxUsd === 'number'
            ? selectedOrder.taxUsd
            : Math.max(0, selectedOrder.totalUsd - subtotalUsd);
        const orderLooksTaxInclusive =
          taxUsd > 0 && Math.abs(linesSumUsd - selectedOrder.totalUsd) < 0.02;
        const statusColor =
          selectedOrder.status === 'paid'
            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
            : selectedOrder.status === 'confirmed'
              ? 'bg-[#0071e3]/10 text-[#0066cc] dark:text-[#2997ff]'
              : selectedOrder.status === 'returned'
                ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-400'
                : selectedOrder.status === 'cancelled'
                  ? 'bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]'
                  : 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300';
        const isTerminal =
          selectedOrder.status === 'cancelled' || selectedOrder.status === 'returned';
        const lifecycleSteps = [
          {
            key: 'created',
            label: locale === 'fa' ? 'ثبت' : 'Created',
            done: true,
          },
          {
            key: 'confirmed',
            label: locale === 'fa' ? 'تأیید' : 'Confirmed',
            done: selectedOrder.status === 'confirmed' || selectedOrder.status === 'paid',
          },
          {
            key: 'dispatched',
            label: locale === 'fa' ? 'ارسال/تحویل' : 'Dispatched',
            done: Boolean(selectedOrder.fulfilledAt),
          },
          {
            key: 'paid',
            label: locale === 'fa' ? 'تسویه' : 'Paid',
            done: selectedOrder.status === 'paid',
          },
        ];

        return (
          <div
            className="fixed inset-0 z-50 flex justify-end bg-black/35 backdrop-blur-[2px]"
            onClick={() => setSelectedOrderId(null)}
          >
            <aside
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[520px] h-full bg-white border-s border-[#d2d2d7] shadow-2xl flex flex-col dark:bg-[#1c1c1e] dark:border-[#38383a]"
            >
              {/* Header */}
              <div className="px-6 py-4 border-b border-[#e8e8ed] flex items-start justify-between gap-3 shrink-0 dark:border-[#2c2c2e]">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {selectedOrder.number}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 text-[11.5px] font-semibold rounded-full ${statusColor}`}
                    >
                      {t(locale, selectedOrder.status)}
                    </span>
                    {selectedOrder.fulfilledAt && (
                      <span className="px-2.5 py-0.5 text-[11px] font-medium rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                        {locale === 'fa' ? 'ارسال‌شده' : 'Dispatched'}
                      </span>
                    )}
                  </div>
                  <div className="text-[12.5px] text-[#6e6e73] mt-1 tabular-nums dark:text-[#a1a1a6]">
                    {formatDate(selectedOrder.createdAt, calendar, locale, true)}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setReceiptOrder(selectedOrder)}
                    title={locale === 'fa' ? 'چاپ رسید سفارش' : 'Print order receipt'}
                    className="inline-flex items-center gap-1 h-8 px-3 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[12px] font-medium text-[#1d1d1f] transition-colors dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:text-[#f5f5f7]"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>{locale === 'fa' ? 'رسید' : 'Receipt'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedOrderId(null)}
                    aria-label={t(locale, 'close')}
                    className="h-8 w-8 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] flex items-center justify-center text-[#6e6e73] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:text-[#a1a1a6]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Body */}
              <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
                {/* Order Lifecycle Stepper */}
                {!isTerminal && (
                  <div className="px-4 py-3 rounded-[14px] bg-[#fbfbfd] border border-[#e8e8ed] dark:bg-[#161618] dark:border-[#2c2c2e]">
                    <div className="grid grid-cols-4 gap-2">
                      {lifecycleSteps.map((step, idx) => (
                        <div key={step.key} className="flex flex-col items-center text-center gap-1.5">
                          <div className="w-full flex items-center">
                            <div
                              className={`h-[2px] flex-1 ${
                                idx === 0
                                  ? 'bg-transparent'
                                  : step.done
                                    ? 'bg-[#0071e3]'
                                    : 'bg-[#e8e8ed] dark:bg-[#3a3a3c]'
                              }`}
                            />
                            <span
                              className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-semibold shrink-0 ${
                                step.done
                                  ? 'bg-[#0071e3] text-white'
                                  : 'bg-[#e8e8ed] text-[#86868b] dark:bg-[#3a3a3c] dark:text-[#8e8e93]'
                              }`}
                            >
                              {step.done ? <Check className="w-3 h-3" /> : idx + 1}
                            </span>
                            <div
                              className={`h-[2px] flex-1 ${
                                idx === lifecycleSteps.length - 1
                                  ? 'bg-transparent'
                                  : lifecycleSteps[idx + 1]?.done
                                    ? 'bg-[#0071e3]'
                                    : 'bg-[#e8e8ed] dark:bg-[#3a3a3c]'
                              }`}
                            />
                          </div>
                          <span
                            className={`text-[11px] font-medium ${
                              step.done ? 'text-[#1d1d1f] dark:text-[#f5f5f7]' : 'text-[#86868b] dark:text-[#8e8e93]'
                            }`}
                          >
                            {step.label}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Customer & Metadata */}
                <div className="grid grid-cols-2 gap-3 p-4 rounded-[16px] bg-[#f5f5f7] dark:bg-[#2c2c2e]">
                  <div>
                    <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      {t(locale, 'party')}
                    </div>
                    {party && onOpenParty ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedOrderId(null);
                          onOpenParty(party.id);
                        }}
                        className="text-[13.5px] font-semibold text-[#0066cc] hover:underline mt-0.5 truncate max-w-full inline-flex items-center gap-1 dark:text-[#2997ff]"
                      >
                        <span className="truncate">{pickText(party.name, locale)}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </button>
                    ) : (
                      <div className="text-[13.5px] font-semibold text-[#1d1d1f] mt-0.5 truncate dark:text-[#f5f5f7]">
                        {party ? pickText(party.name, locale) : '—'}
                      </div>
                    )}
                    {party?.phone && party.phone !== '—' && (
                      <div className="text-[11.5px] font-mono text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]" dir="ltr">
                        {party.phone}
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      {locale === 'fa' ? 'مسئول / انبار ارسال' : 'Owner / Warehouse'}
                    </div>
                    <div className="text-[13px] font-medium text-[#1d1d1f] mt-0.5 truncate dark:text-[#f5f5f7]">
                      {selectedOrder.ownerDisplayName ||
                        (locale === 'fa' ? 'تعیین نشده' : 'Unassigned')}
                    </div>
                    {warehouse && (
                      <div className="text-[11.5px] text-[#6e6e73] mt-0.5 truncate dark:text-[#a1a1a6]">
                        {warehouse.code} · {pickText(warehouse.name, locale)}
                      </div>
                    )}
                    {selectedOrder.fulfilledAt && (
                      <div className="text-[11px] text-emerald-700 mt-0.5 tabular-nums dark:text-emerald-400">
                        {locale === 'fa' ? 'تاریخ ارسال: ' : 'Dispatched: '}
                        {formatDate(selectedOrder.fulfilledAt, calendar, locale)}
                      </div>
                    )}
                  </div>
                </div>

                {/* Order Line Items Breakdown */}
                <div className="space-y-2.5">
                  <h3 className="text-[13px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {t(locale, 'itemsSummary')} ({selectedOrder.lines.length})
                  </h3>
                  <div className="border border-[#e8e8ed] rounded-[16px] overflow-hidden divide-y divide-[#f5f5f7] dark:border-[#2c2c2e] dark:divide-[#2c2c2e]">
                    {selectedOrder.lines.map((line, idx) => {
                      const cat = line.itemId
                        ? state.catalog.find((c) => c.id === line.itemId)
                        : undefined;
                      const label =
                        line.description ||
                        (cat
                          ? pickText(cat.name, locale)
                          : line.itemId ||
                            (locale === 'fa' ? 'ردیف فروش' : 'Custom Item'));
                      const lineTotalUsd = line.quantity * line.unitPriceUsd;
                      return (
                        <div
                          key={idx}
                          className="px-4 py-3 flex items-start justify-between gap-3 bg-white text-[13px] dark:bg-[#1c1c1e]"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">{label}</div>
                            <div className="text-[11.5px] text-[#6e6e73] tabular-nums mt-0.5 dark:text-[#a1a1a6]">
                              {line.quantity} ×{' '}
                              {formatMoney(line.unitPriceUsd, currency, locale)}
                              {cat?.sku ? ` · ${cat.sku}` : ''}
                            </div>
                          </div>
                          <div className="font-semibold text-[#1d1d1f] tabular-nums shrink-0 dark:text-[#f5f5f7]">
                            {formatMoney(lineTotalUsd, currency, locale)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Totals */}
                <div className="p-4 rounded-[16px] bg-[#fbfbfd] border border-[#e8e8ed] space-y-2 text-[13px] tabular-nums dark:bg-[#161618] dark:border-[#2c2c2e]">
                  <div className="flex items-center justify-between text-[#6e6e73] dark:text-[#a1a1a6]">
                    <span>{locale === 'fa' ? 'جمع جزء' : 'Subtotal'}</span>
                    <span>{formatMoney(subtotalUsd, currency, locale)}</span>
                  </div>
                  <div className="flex items-center justify-between text-[#6e6e73] dark:text-[#a1a1a6]">
                    <span>
                      {t(locale, 'tax')} ({(selectedOrder.taxRate * 100).toFixed(1).replace(/\.0$/, '')}%)
                      {orderLooksTaxInclusive
                        ? locale === 'fa'
                          ? ' · لحاظ‌شده در قیمت'
                          : ' · included'
                        : ''}
                    </span>
                    <span>{formatMoney(taxUsd, currency, locale)}</span>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-[#e8e8ed] text-[15px] font-semibold text-[#1d1d1f] dark:border-[#2c2c2e] dark:text-[#f5f5f7]">
                    <span>{t(locale, 'total')}</span>
                    <span>{formatMoney(selectedOrder.totalUsd, currency, locale)}</span>
                  </div>
                </div>

                {/* Linked Docs (Clickable Deep Links + Payment Link) */}
                {(selectedOrder.linkedInvoiceId || selectedOrder.linkedProjectId) && (
                  <div className="flex flex-wrap items-center gap-2 text-[12px]">
                    {selectedOrder.linkedInvoiceId && (
                      <button
                        type="button"
                        onClick={() => {
                          if (onOpenInvoice && selectedOrder.linkedInvoiceId) {
                            setSelectedOrderId(null);
                            onOpenInvoice(selectedOrder.linkedInvoiceId);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-mono transition-colors dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 dark:text-emerald-400"
                      >
                        <span>
                          {linkedInvoice?.number ??
                            `INV · ${selectedOrder.linkedInvoiceId.slice(0, 10)}`}
                        </span>
                        {onOpenInvoice && <ExternalLink className="w-3 h-3" />}
                      </button>
                    )}
                    {linkedInvoice && linkedInvoice.status !== 'paid' && authToken && (
                      <button
                        type="button"
                        disabled={copyingPayLink}
                        onClick={() => void handleCopyInvoicePayLink(linkedInvoice.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#1d1d1f] font-medium transition-colors dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:text-[#f5f5f7]"
                      >
                        <Copy className="w-3 h-3" />
                        <span>
                          {payLinkCopied
                            ? locale === 'fa'
                              ? 'لینک پرداخت کپی شد'
                              : 'Pay Link Copied'
                            : locale === 'fa'
                              ? 'کپی لینک پرداخت'
                              : 'Copy Pay Link'}
                        </span>
                      </button>
                    )}
                    {selectedOrder.linkedProjectId && (
                      <button
                        type="button"
                        onClick={() => {
                          if (onOpenProject && selectedOrder.linkedProjectId) {
                            setSelectedOrderId(null);
                            onOpenProject(selectedOrder.linkedProjectId);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0071e3]/10 hover:bg-[#0071e3]/18 text-[#0066cc] font-medium transition-colors dark:text-[#2997ff]"
                      >
                        <span>
                          {linkedProject
                            ? pickText(linkedProject.title, locale)
                            : `PRJ · ${selectedOrder.linkedProjectId.slice(0, 10)}`}
                        </span>
                        {onOpenProject && <ExternalLink className="w-3 h-3" />}
                      </button>
                    )}
                  </div>
                )}

                {/* Linked Tasks */}
                <div className="pt-3 border-t border-[#e8e8ed] space-y-2.5 dark:border-[#2c2c2e]">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[13px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {locale === 'fa' ? 'پیگیری‌ها و وظایف' : 'Linked Follow-ups'} (
                      {orderTasks.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        openOrderQuickTask(
                          selectedOrder,
                          party ? pickText(party.name, locale) : undefined,
                        )
                      }
                      className="inline-flex items-center gap-1 px-3 py-1 text-[11.5px] font-medium text-[#0066cc] bg-[#0071e3]/8 hover:bg-[#0071e3]/15 rounded-full dark:text-[#2997ff]"
                    >
                      <CalendarClock className="w-3 h-3" />
                      <span>{locale === 'fa' ? '+ ثبت پیگیری' : '+ Add Task'}</span>
                    </button>
                  </div>
                  {orderTasks.length > 0 && (
                    <div className="divide-y divide-[#f5f5f7] border border-[#e8e8ed] rounded-[14px] dark:divide-[#2c2c2e] dark:border-[#2c2c2e]">
                      {orderTasks.map((wt) => (
                        <div
                          key={wt.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-[12.5px]"
                        >
                          <span
                            className={
                              wt.status === 'done'
                                ? 'line-through text-[#86868b] dark:text-[#8e8e93]'
                                : 'text-[#1d1d1f] font-medium dark:text-[#f5f5f7]'
                            }
                          >
                            {wt.title}
                          </span>
                          {wt.dueAt && (
                            <span className="text-[11.5px] text-[#6e6e73] tabular-nums shrink-0 dark:text-[#a1a1a6]">
                              {formatDate(wt.dueAt, calendar, locale)}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Footer Actions */}
              {(canConfirm || (selectedOrder.status === 'draft' && canWriteSales)) && (
                <div className="px-6 py-3.5 border-t border-[#e8e8ed] bg-[#fbfbfd] flex flex-wrap items-center justify-end gap-2 shrink-0 dark:border-[#2c2c2e] dark:bg-[#161618]">
                  {selectedOrder.status === 'draft' && canWriteSales && (
                    <button
                      type="button"
                      onClick={() => openEditDraftOrder(selectedOrder)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full transition-colors whitespace-nowrap dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>{locale === 'fa' ? 'ویرایش' : 'Edit'}</span>
                    </button>
                  )}
                  {selectedOrder.status === 'draft' && canConfirm && (
                    <button
                      type="button"
                      onClick={() => confirmOrder(selectedOrder.id)}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 text-[12.5px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full transition-colors whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{t(locale, 'confirmOrder')}</span>
                    </button>
                  )}
                  {(selectedOrder.status === 'confirmed' ||
                    selectedOrder.status === 'paid') &&
                    !selectedOrder.fulfilledAt &&
                    canConfirm && (
                      <button
                        type="button"
                        onClick={() => {
                          setFulfillNote('');
                          setFulfillTargetOrder(selectedOrder);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12.5px] font-medium text-[#0066cc] bg-[#0071e3]/10 hover:bg-[#0071e3]/18 rounded-full transition-colors whitespace-nowrap dark:text-[#2997ff]"
                      >
                        <Truck className="w-3.5 h-3.5" />
                        <span>{locale === 'fa' ? 'ثبت ارسال' : 'Dispatch'}</span>
                      </button>
                    )}
                  {selectedOrder.status === 'confirmed' && canConfirm && (
                    <button
                      type="button"
                      disabled={payingOrderId === selectedOrder.id}
                      onClick={() => void handleMarkOrderPaid(selectedOrder.id)}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 text-[12.5px] font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-full transition-colors whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        {payingOrderId === selectedOrder.id
                          ? t(locale, 'savingEllipsis')
                          : locale === 'fa'
                            ? 'ثبت پرداخت'
                            : 'Mark Paid'}
                      </span>
                    </button>
                  )}
                  {(selectedOrder.status === 'draft' ||
                    selectedOrder.status === 'confirmed') &&
                    !selectedOrder.fulfilledAt &&
                    canConfirm && (
                      <button
                        type="button"
                        onClick={() => setPendingCancelOrder(selectedOrder)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12.5px] font-medium text-[#6e6e73] bg-[#f5f5f7] hover:bg-rose-50 hover:text-rose-700 rounded-full transition-colors whitespace-nowrap dark:text-[#a1a1a6] dark:bg-[#2c2c2e] dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>{locale === 'fa' ? 'لغو' : 'Cancel'}</span>
                      </button>
                    )}
                  {(selectedOrder.status === 'confirmed' ||
                    selectedOrder.status === 'paid') &&
                    canConfirm && (
                      <button
                        type="button"
                        onClick={() => {
                          setReturnReason('');
                          setReturnTargetOrder(selectedOrder);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12.5px] font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-full transition-colors whitespace-nowrap dark:text-rose-400 dark:bg-rose-500/15 dark:hover:bg-rose-500/25"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{locale === 'fa' ? 'مرجوعی' : 'Return'}</span>
                      </button>
                    )}
                </div>
              )}
            </aside>
          </div>
        );
      })()}

      {/* Printable Order Receipt Modal (Safe React Rendering — Works even without Finance module) */}
      {receiptOrder && (() => {
        const party = state.parties.find((p) => p.id === receiptOrder.partyId);
        const linesSumUsd = receiptOrder.lines.reduce(
          (s, l) => s + l.quantity * l.unitPriceUsd,
          0,
        );
        const subtotalUsd =
          typeof receiptOrder.subtotalUsd === 'number'
            ? receiptOrder.subtotalUsd
            : linesSumUsd;
        const taxUsd =
          typeof receiptOrder.taxUsd === 'number'
            ? receiptOrder.taxUsd
            : Math.max(0, receiptOrder.totalUsd - subtotalUsd);
        return (
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 overflow-y-auto print:static print:bg-white print:p-0"
            onClick={() => setReceiptOrder(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl bg-white border border-[#d2d2d7] rounded-[24px] p-6 sm:p-8 space-y-6 shadow-2xl print:border-0 print:shadow-none print:rounded-none print:max-w-none dark:bg-[#1c1c1e] dark:border-[#38383a]"
            >
              <div className="flex items-start justify-between gap-4 border-b border-[#e8e8ed] pb-4 dark:border-[#2c2c2e]">
                <div>
                  <div className="text-[11.5px] font-semibold uppercase tracking-wider text-[#6e6e73] dark:text-[#a1a1a6]">
                    {locale === 'fa' ? 'رسید سفارش فروش' : 'Sales Order Receipt'}
                  </div>
                  <h3 className="font-display text-[20px] font-semibold text-[#1d1d1f] mt-0.5 dark:text-[#f5f5f7]">
                    {state.config.businessLegalName || pickText(state.config.name, locale)}
                  </h3>
                  <div className="text-[12.5px] font-mono text-[#6e6e73] mt-1 dark:text-[#a1a1a6]">
                    {receiptOrder.number} · {formatDate(receiptOrder.createdAt, calendar, locale)}
                  </div>
                </div>
                <div className="flex items-center gap-2 print:hidden">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-[12.5px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>{locale === 'fa' ? 'چاپ' : 'Print'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setReceiptOrder(null)}
                    aria-label={t(locale, 'close')}
                    className="h-8 w-8 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] flex items-center justify-center text-[#6e6e73] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:text-[#a1a1a6]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 text-[13px]">
                <div>
                  <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">{t(locale, 'party')}</div>
                  <div className="font-semibold text-[#1d1d1f] mt-0.5 dark:text-[#f5f5f7]">
                    {party ? pickText(party.name, locale) : '—'}
                  </div>
                  {party?.phone && party.phone !== '—' && (
                    <div className="text-[12px] font-mono text-[#6e6e73] dark:text-[#a1a1a6]" dir="ltr">
                      {party.phone}
                    </div>
                  )}
                </div>
                <div className="text-end">
                  <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">{t(locale, 'status')}</div>
                  <div className="font-semibold text-[#1d1d1f] mt-0.5 dark:text-[#f5f5f7]">
                    {t(locale, receiptOrder.status)}
                    {receiptOrder.fulfilledAt
                      ? locale === 'fa'
                        ? ' · ارسال‌شده'
                        : ' · Dispatched'
                      : ''}
                  </div>
                </div>
              </div>

              <table className="w-full text-[13px] border-t border-b border-[#e8e8ed] dark:border-[#2c2c2e]">
                <thead>
                  <tr className="text-[11.5px] text-[#6e6e73] border-b border-[#e8e8ed] dark:text-[#a1a1a6] dark:border-[#2c2c2e]">
                    <th className="text-start py-2.5 font-medium">{t(locale, 'itemsSummary')}</th>
                    <th className="text-center py-2.5 font-medium">{t(locale, 'quantity')}</th>
                    <th className="text-end py-2.5 font-medium">{t(locale, 'total')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                  {receiptOrder.lines.map((line, idx) => {
                    const cat = line.itemId
                      ? state.catalog.find((c) => c.id === line.itemId)
                      : undefined;
                    const label =
                      line.description ||
                      (cat ? pickText(cat.name, locale) : locale === 'fa' ? 'ردیف فروش' : 'Item');
                    return (
                      <tr key={idx}>
                        <td className="py-2.5 text-[#1d1d1f] dark:text-[#f5f5f7]">{label}</td>
                        <td className="py-2.5 text-center tabular-nums text-[#424245] dark:text-[#d1d1d6]">
                          {line.quantity}
                        </td>
                        <td className="py-2.5 text-end tabular-nums font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {formatMoney(line.quantity * line.unitPriceUsd, currency, locale)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="space-y-1.5 text-[13px] tabular-nums">
                <div className="flex justify-between text-[#6e6e73] dark:text-[#a1a1a6]">
                  <span>{t(locale, 'subtotal')}</span>
                  <span>{formatMoney(subtotalUsd, currency, locale)}</span>
                </div>
                <div className="flex justify-between text-[#6e6e73] dark:text-[#a1a1a6]">
                  <span>
                    {t(locale, 'tax')} ({(receiptOrder.taxRate * 100).toFixed(1).replace(/\.0$/, '')}%)
                  </span>
                  <span>{formatMoney(taxUsd, currency, locale)}</span>
                </div>
                <div className="flex justify-between text-[16px] font-semibold text-[#1d1d1f] pt-2 border-t border-[#e8e8ed] dark:text-[#f5f5f7] dark:border-[#2c2c2e]">
                  <span>{t(locale, 'total')}</span>
                  <span>{formatMoney(receiptOrder.totalUsd, currency, locale)}</span>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      <QuickTaskModal
        target={quickTaskTarget}
        onClose={() => setQuickTaskTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingCancelOrder)}
        locale={locale}
        busy={cancellingOrder}
        title={locale === 'fa' ? 'لغو سفارش فروش؟' : 'Cancel sales order?'}
        description={
          pendingCancelOrder
            ? locale === 'fa'
              ? `سفارش «${pendingCancelOrder.number}» لغو خواهد شد.`
              : `Order "${pendingCancelOrder.number}" will be marked as cancelled.`
            : undefined
        }
        confirmLabel={locale === 'fa' ? 'تأیید لغو سفارش' : 'Cancel Order'}
        onCancel={() => {
          if (!cancellingOrder) setPendingCancelOrder(null);
        }}
        onConfirm={async () => {
          if (!pendingCancelOrder) return;
          setCancellingOrder(true);
          try {
            await cancelOrder(pendingCancelOrder.id);
          } finally {
            setCancellingOrder(false);
            setPendingCancelOrder(null);
          }
        }}
      />
    </div>
  );
}
