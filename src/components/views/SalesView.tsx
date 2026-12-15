import { useEffect, useState } from 'react';
import { Download, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { usePaginatedQuery } from '../../hooks/usePaginatedQuery';
import { usePersistedViewMode } from '../../hooks/usePersistedViewMode';
import {
  formatDate,
  formatMoney,
  getTaxRateForPack,
  pickText,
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
import { PaginationBar } from '../ui/PaginationBar';
import { SearchableSelect } from '../ui/SearchableSelect';
import { ViewModeSwitcher } from '../ui/ViewModeSwitcher';

interface SalesViewProps {
  newOrderModalOpen: boolean;
  onCloseNewOrderModal: () => void;
}

export function SalesView({
  newOrderModalOpen,
  onCloseNewOrderModal,
}: SalesViewProps) {
  const {
    state,
    hasPermission,
    createOrder,
    confirmOrder,
    cancelOrder,
    returnOrder,
    exportCsvResource,
  } = useWorkspace();
  const { locale, calendar, currency, countryPack } = state.config;
  const canWriteSales = hasPermission('sales:write');
  const canConfirm = hasPermission('sales:confirm');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [displayMode, setDisplayMode] = usePersistedViewMode(
    'sales_orders',
    'table',
  );

  const [returnTargetOrder, setReturnTargetOrder] = useState<SalesOrder | null>(null);
  const [returnReason, setReturnReason] = useState('');
  const [returningBusy, setReturningBusy] = useState(false);

  const ordersQuery = usePaginatedQuery<SalesOrder>({
    resource: 'orders',
    page,
    pageSize,
    q: searchQuery,
    filters: { status: statusFilter },
    initialItems: state.orders,
  });

  const [partyId, setPartyId] = useState(state.parties[0]?.id ?? '');
  const [warehouseId, setWarehouseId] = useState(
    () =>
      state.warehouses.find((w) => w.isDefault)?.id ??
      state.warehouses[0]?.id ??
      '',
  );
  const [lines, setLines] = useState<OrderLine[]>(() => {
    const physical = state.catalog.find((c) => c.itemType === 'PHYSICAL_PRODUCT');
    const service = state.catalog.find((c) => c.itemType === 'SERVICE');
    const initial: OrderLine[] = [];
    if (physical) initial.push({ itemId: physical.id, quantity: 2, unitPriceUsd: physical.unitPriceUsd });
    if (service) initial.push({ itemId: service.id, quantity: 1, unitPriceUsd: service.unitPriceUsd });
    if (initial.length === 0 && state.catalog[0]) {
      initial.push({ itemId: state.catalog[0].id, quantity: 1, unitPriceUsd: state.catalog[0].unitPriceUsd });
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
    const validLines = lines.filter((l) =>
      state.catalog.some((c) => c.id === l.itemId),
    );
    if (validLines.length === 0 && state.catalog.length > 0) {
      const physical = state.catalog.find((c) => c.itemType === 'PHYSICAL_PRODUCT');
      const service = state.catalog.find((c) => c.itemType === 'SERVICE');
      const next: OrderLine[] = [];
      if (physical) next.push({ itemId: physical.id, quantity: 2, unitPriceUsd: physical.unitPriceUsd });
      if (service) next.push({ itemId: service.id, quantity: 1, unitPriceUsd: service.unitPriceUsd });
      if (next.length === 0) {
        next.push({ itemId: state.catalog[0].id, quantity: 1, unitPriceUsd: state.catalog[0].unitPriceUsd });
      }
      setLines(next);
    }
  }, [newOrderModalOpen, state.parties, state.catalog, state.warehouses, warehouseId]);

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
          ? { ...l, itemId: item.id, unitPriceUsd: item.unitPriceUsd }
          : l,
      ),
    );
  };

  const handleQtyChange = (index: number, quantity: number) => {
    const safeQty = Math.max(1, quantity);
    setLines((prev) =>
      prev.map((l, idx) => (idx === index ? { ...l, quantity: safeQty } : l)),
    );
  };

  const handleAddLine = () => {
    const fallback = state.catalog[0];
    if (!fallback) return;
    setLines((prev) => [
      ...prev,
      { itemId: fallback.id, quantity: 1, unitPriceUsd: fallback.unitPriceUsd },
    ]);
  };

  const handleRemoveLine = (index: number) => {
    if (lines.length <= 1) return;
    setLines((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmitOrder = (confirmImmediately: boolean) => {
    if (!partyId || lines.length === 0) return;
    createOrder({
      partyId,
      warehouseId: warehouseId || undefined,
      lines,
      confirmImmediately,
    });
    onCloseNewOrderModal();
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
                    className="bg-white border border-[#d2d2d7]/70 rounded-[16px] p-4 flex flex-col justify-between gap-3.5 hover:shadow-[0_6px_20px_rgba(0,0,0,0.05)] transition-all"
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

                      <div className="text-[13.5px] font-medium text-[#1d1d1f] truncate pt-1 border-t border-[#f5f5f7]">
                        {party ? pickText(party.name, locale) : '—'}
                      </div>

                      <div className="space-y-1 text-[12.5px] text-[#424245]">
                        {order.lines.slice(0, 3).map((line, i) => {
                          const cat = state.catalog.find((c) => c.id === line.itemId);
                          return (
                            <div key={i} className="truncate">
                              <span className="font-semibold tabular-nums">
                                {line.quantity}×
                              </span>{' '}
                              {cat ? pickText(cat.name, locale) : line.itemId}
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

                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {order.status === 'draft' && canConfirm && (
                          <button
                            type="button"
                            onClick={() => confirmOrder(order.id)}
                            className="px-3 py-1.5 text-[11.5px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed]"
                          >
                            {t(locale, 'confirmOrder')}
                          </button>
                        )}
                        {(order.status === 'draft' || order.status === 'confirmed') &&
                          canConfirm && (
                            <button
                              type="button"
                              onClick={() => void cancelOrder(order.id)}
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
                    className="hover:bg-[#f5f5f7]/60 transition-colors"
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
                      {party ? pickText(party.name, locale) : '—'}
                    </td>
                    <td className={`${isCompact ? 'px-3 py-2' : 'px-4 py-4'} align-top`}>
                      {isCompact ? (
                        <div className="text-[12px] text-[#424245] truncate max-w-[220px]">
                          {order.lines
                            .map((line) => {
                              const cat = state.catalog.find(
                                (c) => c.id === line.itemId,
                              );
                              return `${line.quantity}× ${cat ? pickText(cat.name, locale) : line.itemId}`;
                            })
                            .join(' · ')}
                        </div>
                      ) : (
                        <div className="space-y-1">
                          {order.lines.map((line, i) => {
                            const cat = state.catalog.find(
                              (c) => c.id === line.itemId,
                            );
                            return (
                              <div key={i} className="text-[13px] text-[#1d1d1f]">
                                <span className="font-semibold tabular-nums">
                                  {line.quantity}×
                                </span>{' '}
                                {cat ? pickText(cat.name, locale) : line.itemId}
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
                    <td className={`${isCompact ? 'px-4 py-2' : 'px-6 py-4'} align-top text-end whitespace-nowrap`}>
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        {order.status === 'draft' && canConfirm && (
                          <button
                            type="button"
                            onClick={() => confirmOrder(order.id)}
                            className={`${isCompact ? 'px-2.5 py-1 text-[11.5px]' : 'px-3.5 py-1.5 text-[12px]'} font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] transition-all`}
                          >
                            {t(locale, 'confirmOrder')}
                          </button>
                        )}
                        {(order.status === 'draft' || order.status === 'confirmed') &&
                          canConfirm && (
                            <button
                              type="button"
                              onClick={() => void cancelOrder(order.id)}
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

            {(state.parties.length === 0 || state.catalog.length === 0) && (
              <div className="p-3.5 text-[13px] text-amber-800 bg-amber-50 border border-amber-200 rounded-[12px]">
                {t(locale, 'salesNeedPartyAndCatalogNotice')}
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

            {state.warehouses.length > 0 && (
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

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[13px] font-medium text-[#1d1d1f]">
                  {t(locale, 'itemsSummary')}
                </span>
                <button
                  type="button"
                  onClick={handleAddLine}
                  className="text-[13px] font-medium text-[#0066cc] hover:underline"
                >
                  + {t(locale, 'addLine')}
                </button>
              </div>

              {lines.map((line, index) => {
                const selectedItem = state.catalog.find(
                  (c) => c.id === line.itemId,
                );
                return (
                  <div
                    key={index}
                    className="grid grid-cols-12 gap-2.5 items-center py-2.5 border-b border-[#f5f5f7]"
                  >
                    <div className="col-span-7">
                      <SearchableSelect<CatalogItem>
                        resource="catalog"
                        size="sm"
                        value={line.itemId}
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
                      {selectedItem && (
                        <div className="text-[11.5px] text-[#6e6e73] mt-1 font-mono px-2">
                          {selectedItem.sku} ·{' '}
                          {formatMoney(selectedItem.unitPriceUsd, currency, locale)}
                        </div>
                      )}
                    </div>
                    <div className="col-span-2">
                      <input
                        type="number"
                        min={1}
                        value={line.quantity}
                        onChange={(e) =>
                          handleQtyChange(index, Number(e.target.value))
                        }
                        aria-label={t(locale, 'quantity')}
                        className="w-full px-3.5 py-2 text-[13px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full tabular-nums focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors"
                      />
                    </div>
                    <div className="col-span-2 text-end text-[13px] font-semibold text-[#1d1d1f] tabular-nums">
                      {formatMoney(
                        line.quantity * line.unitPriceUsd,
                        currency,
                        locale,
                      )}
                    </div>
                    <div className="col-span-1 text-end">
                      <button
                        type="button"
                        onClick={() => handleRemoveLine(index)}
                        disabled={lines.length <= 1}
                        aria-label={t(locale, 'remove')}
                        className="h-8 w-8 inline-flex items-center justify-center rounded-full text-[#6e6e73] hover:bg-[#f5f5f7] hover:text-rose-600 disabled:opacity-30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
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
                disabled={!canWriteSales || !partyId || lines.length === 0}
                onClick={() => handleSubmitOrder(false)}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#1d1d1f] rounded-full hover:bg-[#424245] active:scale-[0.98] disabled:opacity-45 transition-all"
              >
                {t(locale, 'createHybridOrder')}
              </button>
              {canConfirm && (
                <button
                  type="button"
                  disabled={!canWriteSales || !partyId || lines.length === 0}
                  onClick={() => handleSubmitOrder(true)}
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
    </div>
  );
}
