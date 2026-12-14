import { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { formatDate, formatMoney, formatNumber, pickText } from '../../lib/format';
import { t } from '../../lib/i18n';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type { NavSection } from '../../types/os';

const HERO_IMAGE_PATH =
  '/assets/images/hero_brandyar_workspace_1796713790028.jpg';

interface OverviewViewProps {
  onNavigate: (section: NavSection) => void;
  onOpenNewOrder: () => void;
}

export function OverviewView({
  onNavigate,
  onOpenNewOrder,
}: OverviewViewProps) {
  const { state, hasPermission, isModuleEnabled, confirmOrder } = useWorkspace();
  const { locale, calendar, currency } = state.config;
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const canReadFinance = isModuleEnabled('finance') && hasPermission('finance:read');
  const canReadProjects = isModuleEnabled('projects') && hasPermission('projects:read');
  const canReadInventory = isModuleEnabled('inventory') && hasPermission('inventory:read');
  const canReadSales = isModuleEnabled('sales') && hasPermission('sales:read');
  const canReadCrm = isModuleEnabled('crm') && hasPermission('crm:read');
  const canWriteSales = isModuleEnabled('sales') && hasPermission('sales:write');
  const canConfirmSales = isModuleEnabled('sales') && hasPermission('sales:confirm');
  const canOpenModules = hasPermission('modules:manage') || hasPermission('settings:manage');

  const settledRevenueUsd = state.invoices.reduce(
    (sum, i) => sum + (i.paidUsd || 0),
    0,
  );

  const receivableUsd = state.invoices.reduce(
    (sum, i) =>
      sum + Math.max(0, i.totalUsd - (i.creditedUsd ?? 0) - (i.paidUsd || 0)),
    0,
  );

  const activeProjectsCount = state.projects.filter(
    (p) => p.status === 'active',
  ).length;

  const lowStockCount =
    state.catalogMetrics?.lowStockCount ??
    state.catalog.filter(
      (c) => c.trackInventory && c.stockOnHand - c.stockReserved <= c.reorderPoint,
    ).length;

  const draftOrder = state.orders.find((o) => o.status === 'draft');

  return (
    <div className="space-y-8">
      {/* Chapter 1: Absolute Black Apple-Style Showcase Hero */}
      <section className="bg-black text-white rounded-[28px] overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 p-8 sm:p-10 lg:p-12 flex flex-col justify-center space-y-5">
          <div className="text-[13px] font-medium text-[#2997ff]">
            {pickText(state.config.name, locale)}
          </div>
          <h1 className="font-display text-[28px] sm:text-[38px] font-semibold leading-[1.12] tracking-tight text-white max-w-xl">
            {t(locale, 'hybridFlowTitle')}
          </h1>
          <p className="text-[15px] sm:text-[16px] text-[#a1a1a6] leading-[1.55] max-w-xl">
            {t(locale, 'hybridFlowDesc')}
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            {draftOrder && canConfirmSales ? (
              <button
                type="button"
                onClick={() => confirmOrder(draftOrder.id)}
                className="px-5 py-2.5 text-[14px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] transition-all whitespace-nowrap"
              >
                {t(locale, 'confirmOrder')} ({draftOrder.number})
              </button>
            ) : canWriteSales ? (
              <button
                type="button"
                onClick={onOpenNewOrder}
                className="px-5 py-2.5 text-[14px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] transition-all whitespace-nowrap"
              >
                {t(locale, 'newOrder')}
              </button>
            ) : canReadProjects ? (
              <button
                type="button"
                onClick={() => onNavigate('projects')}
                className="px-5 py-2.5 text-[14px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] transition-all whitespace-nowrap"
              >
                {t(locale, 'mod_projects')}
              </button>
            ) : canReadCrm ? (
              <button
                type="button"
                onClick={() => onNavigate('crm')}
                className="px-5 py-2.5 text-[14px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] transition-all whitespace-nowrap"
              >
                {t(locale, 'mod_crm')}
              </button>
            ) : null}
            {canOpenModules && (
              <button
                type="button"
                onClick={() => onNavigate('modules')}
                className="px-5 py-2.5 text-[14px] font-medium text-white bg-[#272729] rounded-full hover:bg-[#2a2a2c] border border-[#424245]/70 active:scale-[0.98] transition-all whitespace-nowrap"
              >
                {t(locale, 'modules')}
              </button>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 relative min-h-[240px] lg:min-h-[320px] bg-black flex items-center justify-center overflow-hidden">
          {!heroImgFailed ? (
            <img
              src={HERO_IMAGE_PATH}
              alt="Brandyar Business Operating System hardware console"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-[#1d1d1f] flex items-center justify-center p-8 text-center">
              <span className="font-display text-2xl font-semibold text-[#6e6e73]">
                {t(locale, 'brand')}
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Chapter 2: Pure White 18px KPI Cards on Pale #f5f5f7 Field */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        <div className="bg-white rounded-[18px] p-6 border border-[#d2d2d7]/60">
          <div className="text-[13px] text-[#6e6e73]">
            {t(locale, 'kpiRevenue')}
          </div>
          <div className="mt-3 font-display text-[26px] font-semibold text-[#1d1d1f] tabular-nums leading-tight">
            {canReadFinance
              ? formatMoney(settledRevenueUsd, currency, locale)
              : isModuleEnabled('finance')
                ? '—'
                : t(locale, 'disabledModuleNotice')}
          </div>
          <div className="mt-2.5 text-[12.5px] text-[#0066cc] tabular-nums">
            {canReadFinance
              ? `${formatNumber(
                  state.invoices.filter((i) => i.status === 'paid').length,
                  locale,
                )} ${t(locale, 'markPaid')}`
              : '—'}
          </div>
        </div>

        <div className="bg-white rounded-[18px] p-6 border border-[#d2d2d7]/60">
          <div className="text-[13px] text-[#6e6e73]">
            {t(locale, 'kpiReceivable')}
          </div>
          <div className="mt-3 font-display text-[26px] font-semibold text-[#1d1d1f] tabular-nums leading-tight">
            {canReadFinance
              ? formatMoney(receivableUsd, currency, locale)
              : isModuleEnabled('finance')
                ? '—'
                : t(locale, 'disabledModuleNotice')}
          </div>
          <div className="mt-2.5 text-[12.5px] text-[#6e6e73] tabular-nums">
            {canReadFinance
              ? `${formatNumber(
                  state.invoices.filter((i) => i.status === 'unpaid').length,
                  locale,
                )} ${t(locale, 'unpaid')}`
              : '—'}
          </div>
        </div>

        <div className="bg-white rounded-[18px] p-6 border border-[#d2d2d7]/60">
          <div className="text-[13px] text-[#6e6e73]">
            {t(locale, 'kpiActiveProjects')}
          </div>
          <div className="mt-3 font-display text-[26px] font-semibold text-[#1d1d1f] tabular-nums leading-tight">
            {canReadProjects
              ? formatNumber(activeProjectsCount, locale)
              : '—'}
          </div>
          <div className="mt-2.5 text-[12.5px] text-[#6e6e73]">
            {canReadProjects
              ? `${formatNumber(state.projects.length, locale)} ${t(locale, 'linkedProjects')}`
              : isModuleEnabled('projects')
                ? '—'
                : t(locale, 'disabledModuleNotice')}
          </div>
        </div>

        <div className="bg-white rounded-[18px] p-6 border border-[#d2d2d7]/60">
          <div className="text-[13px] text-[#6e6e73]">
            {t(locale, 'kpiLowStock')}
          </div>
          <div className="mt-3 font-display text-[26px] font-semibold text-[#1d1d1f] tabular-nums leading-tight">
            {canReadInventory
              ? formatNumber(lowStockCount, locale)
              : '—'}
          </div>
          <div
            className={`mt-2.5 text-[12.5px] ${
              lowStockCount > 0 && canReadInventory
                ? 'text-amber-700 font-medium'
                : 'text-[#6e6e73]'
            }`}
          >
            {canReadInventory
              ? lowStockCount > 0
                ? t(locale, 'lowStockAlert')
                : t(locale, 'healthyStock')
              : isModuleEnabled('inventory')
                ? '—'
                : t(locale, 'disabledModuleNotice')}
          </div>
        </div>
      </section>

      {/* Chapter 3: Dual-Surface Operational Grid (Pure White Orders + Dark Graphite Event Bus) */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {canReadSales && (
          <div className="xl:col-span-7 bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#d2d2d7]/60 flex items-center justify-between gap-4">
              <h2 className="text-[17px] font-semibold text-[#1d1d1f]">
                {t(locale, 'recentOrders')}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('sales')}
                className="text-[13px] font-medium text-[#0066cc] hover:underline flex items-center gap-1 whitespace-nowrap"
              >
                <span>{t(locale, 'viewAll')}</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[14px]">
              <thead>
                <tr className="border-b border-[#d2d2d7]/50 text-[12px] text-[#6e6e73]">
                  <th className="text-start font-medium px-6 py-3">
                    {t(locale, 'orderNumber')}
                  </th>
                  <th className="text-start font-medium px-4 py-3">
                    {t(locale, 'party')}
                  </th>
                  <th className="text-start font-medium px-4 py-3">
                    {t(locale, 'status')}
                  </th>
                  <th className="text-end font-medium px-6 py-3">
                    {t(locale, 'total')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f5f5f7]">
                {state.orders.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-6 py-10 text-center text-[13px] text-[#86868b]"
                    >
                      {t(locale, 'overviewNoOrders')}
                    </td>
                  </tr>
                ) : (
                  state.orders.slice(0, 5).map((order) => {
                  const party = state.parties.find((p) => p.id === order.partyId);
                  const statusColor =
                    order.status === 'paid'
                      ? 'text-emerald-700'
                      : order.status === 'confirmed'
                        ? 'text-[#0066cc]'
                        : 'text-amber-700';
                  return (
                    <tr
                      key={order.id}
                      className="hover:bg-[#f5f5f7]/60 transition-colors"
                    >
                      <td className="px-6 py-3.5 font-mono text-[12.5px] font-medium text-[#1d1d1f] whitespace-nowrap">
                        {order.number}
                      </td>
                      <td className="px-4 py-3.5 text-[#1d1d1f]">
                        {party ? pickText(party.name, locale) : '—'}
                      </td>
                      <td className={`px-4 py-3.5 text-[12.5px] font-medium ${statusColor}`}>
                        {t(locale, order.status)}
                      </td>
                      <td className="px-6 py-3.5 text-end font-semibold text-[#1d1d1f] tabular-nums whitespace-nowrap">
                        {formatMoney(order.totalUsd, currency, locale)}
                      </td>
                    </tr>
                  );
                }))}
              </tbody>
            </table>
          </div>
        </div>
        )}

        <div
          className={`${
            canReadSales ? 'xl:col-span-5' : 'xl:col-span-12'
          } bg-[#1d1d1f] text-white rounded-[18px] overflow-hidden`}
        >
          <div className="px-6 py-4 border-b border-[#2a2a2c] flex items-center justify-between gap-4">
            <h2 className="text-[17px] font-semibold text-white">
              {t(locale, 'recentEvents')}
            </h2>
            <span className="text-[11px] text-[#86868b]">
              {t(locale, 'eventBusCaption')}
            </span>
          </div>
          <div className="divide-y divide-[#28282b]">
            {state.activities.length === 0 ? (
              <div className="px-6 py-8 text-[13px] text-[#86868b] text-center">
                {t(locale, 'overviewNoActivities')}
              </div>
            ) : (
              state.activities.slice(0, 6).map((act) => (
              <div key={act.id} className="px-6 py-4 space-y-1.5">
                <div className="flex items-center justify-between gap-3 text-[12px]">
                  <span className="font-mono text-[#2997ff] truncate">
                    {act.eventName}
                  </span>
                  <span className="text-[#86868b] tabular-nums whitespace-nowrap shrink-0">
                    {formatDate(act.createdAt, calendar, locale, true)}
                  </span>
                </div>
                <p className="text-[13px] text-[#d2d2d7] leading-relaxed">
                  {pickText(act.summary, locale)}
                </p>
              </div>
            )))}
          </div>
        </div>
      </section>
    </div>
  );
}
