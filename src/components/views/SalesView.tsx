import { useEffect, useMemo, useState } from 'react';
import { CalendarClock, CheckCircle2, Download, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { usePaginatedQuery } from '../../hooks/usePaginatedQuery';
import { usePersistedViewMode } from '../../hooks/usePersistedViewMode';
import {
  currencyInputToUsd,
  formatDate,
  formatMoney,
  getTaxRateForPack,
  pickText,
  usdToCurrencyInput,
} from '../../lib/format';
import { t } from '../../lib/i18n';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type {
  CatalogItem,
  OrderLine,
  OrderStatus,
  Party,
  SalesOrder,
} from '../../types/os';
import { QuickTaskModal, type QuickTaskTarget } from '../QuickTaskModal';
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
}: SalesViewProps) {
  const {
    state,
    user,
    hasPermission,
    createOrder,
    confirmOrder,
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

  const handleMarkOrderPaid = async (orderId: string) => {
    if (payingOrderId) return;
    setPayingOrderId(orderId);
    try {
      await markOrderPaid(orderId);
    } finally {
      setPayingOrderId(null);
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
    if (!newOrderModalOpen) return;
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
  }, [newOrderModalOpen, state.parties, state.catalog, state.warehouses, warehouseId, currency, locale]);

  const taxRate = getTaxRateForPack(countryPack);
  const draftSubtotal = lines.reduce(
    (sum, l) => sum + l.quantity * l.unitPriceUsd,
    0,
  );
  const draftTax = Number((draftSubtotal * taxRate).toFixed(2));
  const draftTotal = draftSubtotal + draftTax;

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
      const ok = await createOrder({
        partyId,
        warehouseId: warehouseId || undefined,
        ownerUserId: orderOwnerUserId || undefined,
        lines: lines.map((l) =>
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
        ),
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

  return (
    <div className="space-y-6">
      {/* Filter Bar, Live Search & CSV Export */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#e8e8ed]/80 rounded-full">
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
              className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded-full transition-all whitespace-nowrap ${
                statusFilter === key
                  ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)]'
                  : 'text-[#6e6e73] hover:text-[#1d1d1f]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 flex-1 justify-end min-w-[240px]">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-[#86868b] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder={t(locale, 'pagSearchRecordsPh')}
              className="w-full h-9 rounded-full bg-white border border-[#d2d2d7] ps-9 pe-4 text-[13px] text-[#1d1d1f] placeholder:text-[#86868b] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none"
            />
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
              className="h-9 rounded-full bg-white border border-[#d2d2d7] px-3.5 text-[12.5px] text-[#1d1d1f] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none"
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

          <ViewModeSwitcher
            value={displayMode}
            onChange={setDisplayMode}
            locale={locale}
          />

          <button
            type="button"
            disabled={exportingCsv}
            onClick={() => void handleExportCsv()}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-[12.5px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t(locale, 'csvExportBtn')}</span>
          </button>

          {canWriteSales && onOpenNewOrderModal && (
            <button
              type="button"
              onClick={onOpenNewOrderModal}
              className="inline-flex items-center gap-1.5 h-9 px-4 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t(locale, 'newOrder')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Orders List (Table / Compact / Cards) */}
      <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden">
        {displayMode === 'cards' ? (
          ordersQuery.items.length === 0 ? (
            <div className="px-6 py-10 text-center text-[13px] text-[#86868b]">
              {t(locale, 'noResults')}
            </div>
          ) : (
            <div className="p-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 bg-[#f5f5f7]/40">
              {ordersQuery.items.map((order) => {
                const party = state.parties.find((p) => p.id === order.partyId);
                const statusClass =
                  order.status === 'paid'
                    ? 'text-emerald-700'
                    : order.status === 'confirmed'
                      ? 'text-[#0066cc]'
                      : order.status === 'returned'
                        ? 'text-rose-700'
                        : order.status === 'cancelled'
                          ? 'text-[#86868b]'
                          : 'text-amber-700';

                return (
                  <div
                    key={order.id}
                    onClick={() => setSelectedOrderId(order.id)}
                    className="bg-white border border-[#d2d2d7]/70 rounded-[16px] p-4 flex flex-col justify-between gap-3.5 cursor-pointer hover:border-[#0071e3]/50 hover:shadow-[0_6px_20px_rgba(0,0,0,0.05)] transition-all"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-mono text-[13.5px] font-semibold text-[#1d1d1f]">
                            {order.number}
                          </div>
                          <div className="text-[11.5px] text-[#6e6e73] tabular-nums mt-0.5">
                            {formatDate(order.createdAt, calendar, locale)}
                          </div>
                        </div>
                        <span className={`text-[12px] font-semibold ${statusClass}`}>
                          {t(locale, order.status)}
                        </span>
                      </div>

                      <div className="pt-1 border-t border-[#f5f5f7]">
                        <div className="text-[13.5px] font-medium text-[#1d1d1f] truncate">
                          {party ? pickText(party.name, locale) : '—'}
                        </div>
                        {order.ownerDisplayName && (
                          <div className="text-[11.5px] text-[#6e6e73] mt-0.5 truncate">
                            {locale === 'fa' ? 'مسئول: ' : 'Owner: '}
                            {order.ownerDisplayName}
                          </div>
                        )}
                      </div>

                      <div className="space-y-1 text-[12.5px] text-[#424245]">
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
                          <div className="text-[11.5px] text-[#86868b]">
                            +{order.lines.length - 3}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2.5 pt-2.5 border-t border-[#f5f5f7]">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[11.5px] text-[#6e6e73]">
                          {t(locale, 'tax')} {Math.round(order.taxRate * 100)}%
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
                        <span className="font-semibold text-[15px] text-[#1d1d1f] tabular-nums">
                          {formatMoney(order.totalUsd, currency, locale)}
                        </span>
                      </div>

                      <div
                        className="flex flex-wrap items-center justify-end gap-1.5"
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
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11.5px] font-medium text-[#424245] bg-[#f5f5f7] hover:bg-[#e5e5ea] rounded-full transition-colors"
                        >
                          <CalendarClock className="w-3.5 h-3.5 text-[#0071e3]" />
                          <span>{locale === 'fa' ? 'پیگیری' : 'Task'}</span>
                          {(openTasksByOrderId.get(order.id) ?? 0) > 0 && (
                            <span className="px-1.5 rounded-full bg-[#0071e3] text-white text-[10px] tabular-nums">
                              {openTasksByOrderId.get(order.id)}
                            </span>
                          )}
                        </button>
                        {order.status === 'draft' && canConfirm && (
                          <button
                            type="button"
                            onClick={() => confirmOrder(order.id)}
                            className="px-3 py-1.5 text-[11.5px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed]"
                          >
                            {t(locale, 'confirmOrder')}
                          </button>
                        )}
                        {order.status === 'confirmed' && canConfirm && (
                          <button
                            type="button"
                            disabled={payingOrderId === order.id}
                            onClick={() => void handleMarkOrderPaid(order.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-[11.5px] font-medium text-white bg-emerald-600 rounded-full hover:bg-emerald-700 disabled:opacity-60"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>
                              {payingOrderId === order.id
                                ? t(locale, 'savingEllipsis')
                                : locale === 'fa'
                                  ? 'ثبت پرداخت'
                                  : 'Mark Paid'}
                            </span>
                          </button>
                        )}
                        {(order.status === 'draft' || order.status === 'confirmed') &&
                          canConfirm && (
                            <button
                              type="button"
                              onClick={() => setPendingCancelOrder(order)}
                              className="px-2.5 py-1.5 text-[11.5px] font-medium text-[#6e6e73] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:text-rose-700 hover:border-rose-300"
                            >
                              {t(locale, 'salesCancelOrderBtn')}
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
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11.5px] font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-full hover:bg-rose-100"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>{t(locale, 'salesReturnOrderBtn')}</span>
                            </button>
                          )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : (
        <div className="overflow-x-auto">
          <table
            className={`w-full ${
              displayMode === 'compact' ? 'text-[12.5px]' : 'text-[14px]'
            }`}
          >
            <thead>
              <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73]">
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
            <tbody className="divide-y divide-[#f5f5f7]">
              {ordersQuery.items.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-6 py-10 text-center text-[13px] text-[#86868b]"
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
                    ? 'text-emerald-700'
                    : order.status === 'confirmed'
                      ? 'text-[#0066cc]'
                      : order.status === 'returned'
                        ? 'text-rose-700'
                        : order.status === 'cancelled'
                          ? 'text-[#86868b]'
                          : 'text-amber-700';

                const isCompact = displayMode === 'compact';
                return (
                  <tr
                    key={order.id}
                    onClick={() => setSelectedOrderId(order.id)}
                    className="hover:bg-[#f5f5f7]/60 cursor-pointer transition-colors"
                  >
                    <td className={`${isCompact ? 'px-4 py-2' : 'px-6 py-4'} align-top whitespace-nowrap`}>
                      <div className="font-mono text-[13px] font-semibold text-[#1d1d1f]">
                        {order.number}
                      </div>
                      <div className="text-[11.5px] text-[#6e6e73] tabular-nums mt-0.5">
                        {formatDate(order.createdAt, calendar, locale)}
                      </div>
                    </td>
                    <td className={`${isCompact ? 'px-3 py-2' : 'px-4 py-4'} align-top text-[#1d1d1f] font-medium`}>
                      <div>{party ? pickText(party.name, locale) : '—'}</div>
                      {order.ownerDisplayName && (
                        <div className="text-[11.5px] text-[#6e6e73] font-normal mt-0.5">
                          {order.ownerDisplayName}
                        </div>
                      )}
                    </td>
                    <td className={`${isCompact ? 'px-3 py-2' : 'px-4 py-4'} align-top`}>
                      {isCompact ? (
                        <div className="text-[12px] text-[#424245] truncate max-w-[220px]">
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
                              <div key={i} className="text-[13px] text-[#1d1d1f]">
                                <span className="font-semibold tabular-nums">
                                  {line.quantity}×
                                </span>{' '}
                                {label}
                              </div>
                            );
                          })}
                          <div className="text-[11.5px] text-[#6e6e73] pt-0.5">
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
                      className={`${isCompact ? 'px-3 py-2 text-[12px]' : 'px-4 py-4 text-[13px]'} align-top font-medium whitespace-nowrap ${statusClass}`}
                    >
                      {t(locale, order.status)}
                    </td>
                    <td className={`${isCompact ? 'px-3 py-2' : 'px-4 py-4'} align-top text-end tabular-nums whitespace-nowrap`}>
                      <div className="font-semibold text-[#1d1d1f]">
                        {formatMoney(order.totalUsd, currency, locale)}
                      </div>
                      {!isCompact && (
                        <div className="text-[11.5px] text-[#6e6e73]">
                          {t(locale, 'tax')} {Math.round(order.taxRate * 100)}%
                        </div>
                      )}
                    </td>
                    <td
                      className={`${isCompact ? 'px-4 py-2' : 'px-6 py-4'} align-top text-end whitespace-nowrap`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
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
                          className={`inline-flex items-center gap-1 ${isCompact ? 'px-2.5 py-1 text-[11.5px]' : 'px-3 py-1.5 text-[12px]'} font-medium text-[#424245] bg-[#f5f5f7] hover:bg-[#e5e5ea] rounded-full transition-colors`}
                        >
                          <CalendarClock className="w-3.5 h-3.5 text-[#0071e3]" />
                          {!isCompact && <span>{locale === 'fa' ? 'پیگیری' : 'Task'}</span>}
                          {(openTasksByOrderId.get(order.id) ?? 0) > 0 && (
                            <span className="px-1.5 rounded-full bg-[#0071e3] text-white text-[10px] tabular-nums">
                              {openTasksByOrderId.get(order.id)}
                            </span>
                          )}
                        </button>
                        {order.status === 'draft' && canConfirm && (
                          <button
                            type="button"
                            onClick={() => confirmOrder(order.id)}
                            className={`${isCompact ? 'px-2.5 py-1 text-[11.5px]' : 'px-3.5 py-1.5 text-[12px]'} font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] transition-all`}
                          >
                            {t(locale, 'confirmOrder')}
                          </button>
                        )}
                        {order.status === 'confirmed' && canConfirm && (
                          <button
                            type="button"
                            disabled={payingOrderId === order.id}
                            onClick={() => void handleMarkOrderPaid(order.id)}
                            className={`inline-flex items-center gap-1 ${isCompact ? 'px-2.5 py-1 text-[11.5px]' : 'px-3.5 py-1.5 text-[12px]'} font-medium text-white bg-emerald-600 rounded-full hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-60 transition-all`}
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>
                              {payingOrderId === order.id
                                ? t(locale, 'savingEllipsis')
                                : locale === 'fa'
                                  ? 'ثبت پرداخت'
                                  : 'Mark Paid'}
                            </span>
                          </button>
                        )}
                        {(order.status === 'draft' || order.status === 'confirmed') &&
                          canConfirm && (
                            <button
                              type="button"
                              onClick={() => setPendingCancelOrder(order)}
                              className={`${isCompact ? 'px-2.5 py-1 text-[11.5px]' : 'px-3 py-1.5 text-[12px]'} font-medium text-[#6e6e73] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:text-rose-700 hover:border-rose-300 transition-colors`}
                            >
                              {t(locale, 'salesCancelOrderBtn')}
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
                              className={`inline-flex items-center gap-1 ${isCompact ? 'px-2.5 py-1 text-[11.5px]' : 'px-3 py-1.5 text-[12px]'} font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-full hover:bg-rose-100 transition-colors`}
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>{t(locale, 'salesReturnOrderBtn')}</span>
                            </button>
                          )}
                        {(order.linkedInvoiceId || order.linkedProjectId) && (
                          <span className="text-[11.5px] text-[#6e6e73] font-mono">
                            {[
                              order.linkedInvoiceId ? 'INV' : null,
                              order.linkedProjectId ? 'PRJ' : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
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

      {/* Apple Store Configurator-Style Hybrid Order Modal */}
      {newOrderModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={onCloseNewOrderModal}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-white border border-[#d2d2d7] rounded-[24px] p-6 sm:p-7 space-y-6 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6 overflow-visible"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-4">
              <h3 className="font-display text-[21px] font-semibold text-[#1d1d1f]">
                {t(locale, 'newOrder')}
              </h3>
              <button
                type="button"
                onClick={onCloseNewOrderModal}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] hover:text-[#1d1d1f]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {state.parties.length === 0 && (
              <div className="p-3.5 text-[13px] text-amber-800 bg-amber-50 border border-amber-200 rounded-[12px]">
                {locale === 'fa'
                  ? 'برای ثبت فروش، ابتدا حداقل یک مشتری در بخش طرف‌های حساب ثبت کنید.'
                  : 'Create at least one customer in CRM Parties before recording a sale.'}
              </div>
            )}

            <div>
              <label className="block text-[13px] font-medium text-[#1d1d1f] mb-2">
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
                <label className="block text-[13px] font-medium text-[#1d1d1f] mb-2">
                  {t(locale, 'salesDispatchWarehouseLabel')}
                </label>
                <select
                  value={warehouseId}
                  onChange={(e) => setWarehouseId(e.target.value)}
                  className="w-full px-4 py-2 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors"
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
                <label className="block text-[13px] font-medium text-[#1d1d1f] mb-2">
                  {locale === 'fa' ? 'کاربر مسئول' : 'Record Owner'}
                </label>
                <select
                  value={orderOwnerUserId}
                  onChange={(e) => setOrderOwnerUserId(e.target.value)}
                  className="w-full px-4 py-2 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors"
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
                <span className="text-[13px] font-medium text-[#1d1d1f]">
                  {t(locale, 'itemsSummary')}
                </span>
                <div className="flex items-center gap-3">
                  {state.catalog.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleAddLine('catalog')}
                      className="text-[12.5px] font-medium text-[#0066cc] hover:underline"
                    >
                      + {locale === 'fa' ? 'از کاتالوگ' : 'From Catalog'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleAddLine('custom')}
                    className="text-[12.5px] font-medium text-[#1d1d1f] hover:text-[#0066cc] hover:underline"
                  >
                    + {locale === 'fa' ? 'ردیف دستی (بدون محصول)' : 'Custom Line'}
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
                    className="space-y-2 py-2.5 border-b border-[#f5f5f7]"
                  >
                    {state.catalog.length > 0 && (
                      <div className="flex items-center gap-1.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => handleLineModeToggle(index, 'catalog')}
                          className={`px-2.5 py-0.5 rounded-full font-medium transition-colors ${
                            line.mode === 'catalog'
                              ? 'bg-[#1d1d1f] text-white'
                              : 'bg-[#f5f5f7] text-[#6e6e73] hover:text-[#1d1d1f]'
                          }`}
                        >
                          {locale === 'fa' ? 'کاتالوگ انبار' : 'Catalog'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleLineModeToggle(index, 'custom')}
                          className={`px-2.5 py-0.5 rounded-full font-medium transition-colors ${
                            line.mode === 'custom'
                              ? 'bg-[#1d1d1f] text-white'
                              : 'bg-[#f5f5f7] text-[#6e6e73] hover:text-[#1d1d1f]'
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
                            className="w-full h-9 px-3.5 text-[12.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors"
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
                            className="w-full h-9 px-3 text-[12.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full tabular-nums focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors"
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
                          className="w-full h-9 px-3 text-[12.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full tabular-nums focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors"
                        />
                      </div>

                      <div
                        className={`${
                          line.mode === 'custom' ? 'col-span-1' : 'col-span-2'
                        } text-end text-[12.5px] font-semibold text-[#1d1d1f] tabular-nums truncate`}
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
                          className="h-9 w-9 inline-flex items-center justify-center rounded-full text-[#6e6e73] hover:bg-[#f5f5f7] hover:text-rose-600 disabled:opacity-30"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {line.mode === 'catalog' && selectedItem && (
                      <div className="text-[11.5px] text-[#6e6e73] font-mono px-2">
                        {selectedItem.sku} ·{' '}
                        {formatMoney(selectedItem.unitPriceUsd, currency, locale)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="bg-[#f5f5f7] rounded-[14px] p-4 space-y-2 text-[13px]">
              <div className="flex justify-between text-[#6e6e73]">
                <span>{t(locale, 'subtotal')}</span>
                <span className="tabular-nums text-[#1d1d1f]">
                  {formatMoney(draftSubtotal, currency, locale)}
                </span>
              </div>
              <div className="flex justify-between text-[#6e6e73]">
                <span>
                  {t(locale, 'tax')} ({(taxRate * 100).toFixed(1)}%)
                </span>
                <span className="tabular-nums text-[#1d1d1f]">
                  {formatMoney(draftTax, currency, locale)}
                </span>
              </div>
              <div className="flex justify-between text-[16px] font-semibold text-[#1d1d1f] pt-2 border-t border-[#d2d2d7]">
                <span>{t(locale, 'total')}</span>
                <span className="tabular-nums">
                  {formatMoney(draftTotal, currency, locale)}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={onCloseNewOrderModal}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="button"
                disabled={!canWriteSales || !partyId || !hasValidLines || submittingOrder}
                onClick={() => void handleSubmitOrder(false)}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#1d1d1f] rounded-full hover:bg-[#424245] active:scale-[0.98] disabled:opacity-45 transition-all"
              >
                {t(locale, 'createHybridOrder')}
              </button>
              {canConfirm && (
                <button
                  type="button"
                  disabled={!canWriteSales || !partyId || !hasValidLines || submittingOrder}
                  onClick={() => void handleSubmitOrder(true)}
                  className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] disabled:opacity-45 transition-all"
                >
                  {t(locale, 'createAndConfirm')}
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
            className="w-full max-w-md bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5">
              <div>
                <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f]">
                  {t(locale, 'salesReturnModalTitle')}
                </h3>
                <div className="text-[12px] font-mono text-[#6e6e73]">
                  {returnTargetOrder.number}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReturnTargetOrder(null)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5">
                {t(locale, 'salesReturnReasonLabel')}
              </label>
              <textarea
                required
                rows={3}
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
                placeholder={t(locale, 'salesReturnReasonPh')}
                className="w-full px-4 py-2.5 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[18px] focus:bg-white focus:outline-none focus:border-[#0071e3] resize-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setReturnTargetOrder(null)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f]"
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
      {/* Slide-Over Sales Order Detail Drawer (Opposite Main Sidebar) */}
      {selectedOrder && (() => {
        const party = state.parties.find((p) => p.id === selectedOrder.partyId);
        const warehouse = selectedOrder.warehouseId
          ? state.warehouses.find((w) => w.id === selectedOrder.warehouseId)
          : undefined;
        const orderTasks = (state.workspaceTasks ?? []).filter(
          (wt) => wt.entityType === 'order' && wt.entityId === selectedOrder.id,
        );
        const subtotalUsd = selectedOrder.lines.reduce(
          (s, l) => s + l.quantity * l.unitPriceUsd,
          0,
        );
        const taxUsd = Math.max(0, selectedOrder.totalUsd - subtotalUsd);
        const statusColor =
          selectedOrder.status === 'paid'
            ? 'bg-emerald-50 text-emerald-700'
            : selectedOrder.status === 'confirmed'
              ? 'bg-[#0071e3]/10 text-[#0066cc]'
              : selectedOrder.status === 'returned'
                ? 'bg-rose-50 text-rose-700'
                : selectedOrder.status === 'cancelled'
                  ? 'bg-[#f5f5f7] text-[#6e6e73]'
                  : 'bg-amber-50 text-amber-800';

        return (
          <div
            className="fixed inset-0 z-50 flex justify-end bg-black/35 backdrop-blur-[2px]"
            onClick={() => setSelectedOrderId(null)}
          >
            <aside
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[500px] h-full bg-white border-s border-[#d2d2d7] shadow-2xl flex flex-col"
            >
              {/* Header */}
              <div className="px-6 py-4 border-b border-[#e8e8ed] flex items-start justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[15px] font-semibold text-[#1d1d1f]">
                      {selectedOrder.number}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 text-[11.5px] font-semibold rounded-full ${statusColor}`}
                    >
                      {t(locale, selectedOrder.status)}
                    </span>
                  </div>
                  <div className="text-[12.5px] text-[#6e6e73] mt-1 tabular-nums">
                    {formatDate(selectedOrder.createdAt, calendar, locale, true)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedOrderId(null)}
                  aria-label={t(locale, 'close')}
                  className="h-8 w-8 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] flex items-center justify-center text-[#6e6e73]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Body */}
              <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
                {/* Customer & Metadata */}
                <div className="grid grid-cols-2 gap-3 p-4 rounded-[16px] bg-[#f5f5f7]">
                  <div>
                    <div className="text-[11px] text-[#6e6e73]">
                      {t(locale, 'party')}
                    </div>
                    <div className="text-[13.5px] font-semibold text-[#1d1d1f] mt-0.5 truncate">
                      {party ? pickText(party.name, locale) : '—'}
                    </div>
                    {party?.phone && party.phone !== '—' && (
                      <div className="text-[11.5px] font-mono text-[#6e6e73] mt-0.5" dir="ltr">
                        {party.phone}
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="text-[11px] text-[#6e6e73]">
                      {locale === 'fa' ? 'مسئول / انبار ارسال' : 'Owner / Warehouse'}
                    </div>
                    <div className="text-[13px] font-medium text-[#1d1d1f] mt-0.5 truncate">
                      {selectedOrder.ownerDisplayName ||
                        (locale === 'fa' ? 'تعیین نشده' : 'Unassigned')}
                    </div>
                    {warehouse && (
                      <div className="text-[11.5px] text-[#6e6e73] mt-0.5 truncate">
                        {warehouse.code} · {pickText(warehouse.name, locale)}
                      </div>
                    )}
                  </div>
                </div>

                {/* Order Line Items Breakdown */}
                <div className="space-y-2.5">
                  <h3 className="text-[13px] font-semibold text-[#1d1d1f]">
                    {t(locale, 'itemsSummary')} ({selectedOrder.lines.length})
                  </h3>
                  <div className="border border-[#e8e8ed] rounded-[16px] overflow-hidden divide-y divide-[#f5f5f7]">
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
                          className="px-4 py-3 flex items-start justify-between gap-3 bg-white text-[13px]"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-[#1d1d1f]">{label}</div>
                            <div className="text-[11.5px] text-[#6e6e73] tabular-nums mt-0.5">
                              {line.quantity} ×{' '}
                              {formatMoney(line.unitPriceUsd, currency, locale)}
                              {cat?.sku ? ` · ${cat.sku}` : ''}
                            </div>
                          </div>
                          <div className="font-semibold text-[#1d1d1f] tabular-nums shrink-0">
                            {formatMoney(lineTotalUsd, currency, locale)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Totals */}
                <div className="p-4 rounded-[16px] bg-[#fbfbfd] border border-[#e8e8ed] space-y-2 text-[13px] tabular-nums">
                  <div className="flex items-center justify-between text-[#6e6e73]">
                    <span>{locale === 'fa' ? 'جمع جزء' : 'Subtotal'}</span>
                    <span>{formatMoney(subtotalUsd, currency, locale)}</span>
                  </div>
                  <div className="flex items-center justify-between text-[#6e6e73]">
                    <span>
                      {t(locale, 'tax')} ({Math.round(selectedOrder.taxRate * 100)}%)
                    </span>
                    <span>{formatMoney(taxUsd, currency, locale)}</span>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-[#e8e8ed] text-[15px] font-semibold text-[#1d1d1f]">
                    <span>{t(locale, 'total')}</span>
                    <span>{formatMoney(selectedOrder.totalUsd, currency, locale)}</span>
                  </div>
                </div>

                {/* Linked Docs */}
                {(selectedOrder.linkedInvoiceId || selectedOrder.linkedProjectId) && (
                  <div className="flex flex-wrap items-center gap-2 text-[12px]">
                    {selectedOrder.linkedInvoiceId && (
                      <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 font-mono">
                        INV · {selectedOrder.linkedInvoiceId.slice(0, 10)}
                      </span>
                    )}
                    {selectedOrder.linkedProjectId && (
                      <span className="px-3 py-1 rounded-full bg-[#0071e3]/10 text-[#0066cc] font-mono">
                        PRJ · {selectedOrder.linkedProjectId.slice(0, 10)}
                      </span>
                    )}
                  </div>
                )}

                {/* Linked Tasks */}
                <div className="pt-3 border-t border-[#e8e8ed] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[13px] font-semibold text-[#1d1d1f]">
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
                      className="inline-flex items-center gap-1 px-3 py-1 text-[11.5px] font-medium text-[#0066cc] bg-[#0071e3]/8 hover:bg-[#0071e3]/15 rounded-full"
                    >
                      <CalendarClock className="w-3 h-3" />
                      <span>{locale === 'fa' ? '+ ثبت پیگیری' : '+ Add Task'}</span>
                    </button>
                  </div>
                  {orderTasks.length > 0 && (
                    <div className="divide-y divide-[#f5f5f7] border border-[#e8e8ed] rounded-[14px]">
                      {orderTasks.map((wt) => (
                        <div
                          key={wt.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-[12.5px]"
                        >
                          <span
                            className={
                              wt.status === 'done'
                                ? 'line-through text-[#86868b]'
                                : 'text-[#1d1d1f] font-medium'
                            }
                          >
                            {wt.title}
                          </span>
                          {wt.dueAt && (
                            <span className="text-[11.5px] text-[#6e6e73] tabular-nums shrink-0">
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
              {canConfirm && (
                <div className="px-6 py-3.5 border-t border-[#e8e8ed] bg-[#fbfbfd] flex flex-wrap items-center justify-end gap-2 shrink-0">
                  {selectedOrder.status === 'draft' && (
                    <button
                      type="button"
                      onClick={() => confirmOrder(selectedOrder.id)}
                      className="px-4 py-1.5 text-[12.5px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full"
                    >
                      {t(locale, 'confirmOrder')}
                    </button>
                  )}
                  {selectedOrder.status === 'confirmed' && (
                    <button
                      type="button"
                      disabled={payingOrderId === selectedOrder.id}
                      onClick={() => void handleMarkOrderPaid(selectedOrder.id)}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 text-[12.5px] font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-full"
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
                    selectedOrder.status === 'confirmed') && (
                    <button
                      type="button"
                      onClick={() => setPendingCancelOrder(selectedOrder)}
                      className="px-3.5 py-1.5 text-[12.5px] font-medium text-[#6e6e73] bg-white border border-[#d2d2d7] hover:text-rose-700 hover:border-rose-300 rounded-full"
                    >
                      {t(locale, 'salesCancelOrderBtn')}
                    </button>
                  )}
                  {(selectedOrder.status === 'confirmed' ||
                    selectedOrder.status === 'paid') && (
                    <button
                      type="button"
                      onClick={() => {
                        setReturnReason('');
                        setReturnTargetOrder(selectedOrder);
                      }}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 text-[12.5px] font-medium text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-full"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{t(locale, 'salesReturnOrderBtn')}</span>
                    </button>
                  )}
                </div>
              )}
            </aside>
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
