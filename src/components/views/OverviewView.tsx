import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  CheckSquare,
  CreditCard,
  FileText,
  Package,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  apiGetAgentBriefing,
  apiGetTreasuryOverview,
  type ExecutiveBriefingResponse,
  type TreasuryCheckItem,
} from '../../lib/api';
import { formatDate, formatMoney, formatNumber, pickText } from '../../lib/format';
import { getTodayIsoDate } from '../../lib/jalali';
import { t } from '../../lib/i18n';
import { GlobalOnboardingWizard } from '../GlobalOnboardingWizard';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type { NavSection } from '../../types/os';

const HERO_IMAGE_PATH =
  '/assets/images/hero_brandyar_workspace_1796713790028.jpg';

interface OverviewViewProps {
  onNavigate: (section: NavSection) => void;
  onNavigateSubTab?: (section: NavSection, subTab: string) => void;
  onOpenNewOrder: () => void;
  onAskAgent?: (prompt: string) => void;
}

export function OverviewView({
  onNavigate,
  onNavigateSubTab,
  onOpenNewOrder,
  onAskAgent,
}: OverviewViewProps) {
  const {
    state,
    user,
    authToken,
    publicPlatformConfig,
    hasPermission,
    isModuleEnabled,
    confirmOrder,
    completeWorkspaceTask,
  } = useWorkspace();
  const { locale, calendar, currency } = state.config;
  const isFa = locale === 'fa';
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [dueChecks, setDueChecks] = useState<TreasuryCheckItem[]>([]);
  const [briefing, setBriefing] = useState<ExecutiveBriefingResponse | null>(null);
  const [briefingLoading, setBriefingLoading] = useState(false);

  const canReadFinance = isModuleEnabled('finance') && hasPermission('finance:read');
  const canReadProjects = isModuleEnabled('projects') && hasPermission('projects:read');
  const canReadInventory = isModuleEnabled('inventory') && hasPermission('inventory:read');
  const canReadSales = isModuleEnabled('sales') && hasPermission('sales:read');
  const canReadCrm = isModuleEnabled('crm') && hasPermission('crm:read');
  const canWriteSales = isModuleEnabled('sales') && hasPermission('sales:write');
  const canConfirmSales = isModuleEnabled('sales') && hasPermission('sales:confirm');
  const canOpenModules = hasPermission('modules:manage') || hasPermission('settings:manage');
  const canManageSettings = hasPermission('settings:manage');

  const dismissStorageKey = `brandyar_setup_wizard_dismissed_${state.config.id}`;
  const [setupWizardOpen, setSetupWizardOpen] = useState(false);
  const [setupBannerDismissed, setSetupBannerDismissed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(dismissStorageKey) === '1';
    } catch {
      return false;
    }
  });
  const needsSetupPrompt =
    canManageSettings &&
    !setupBannerDismissed &&
    (!state.config.businessTaxId?.trim() || !state.config.businessLegalName?.trim());

  const handleDismissSetupPrompt = () => {
    setSetupBannerDismissed(true);
    try {
      window.localStorage.setItem(dismissStorageKey, '1');
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    if (!canReadFinance || !authToken) {
      setDueChecks([]);
      return;
    }
    let cancelled = false;
    apiGetTreasuryOverview(authToken)
      .then((res) => {
        if (cancelled) return;
        const urgent = (res.checks ?? [])
          .filter(
            (c) =>
              (c.status === 'registered' ||
                c.status === 'in_bank' ||
                c.status === 'bounced') &&
              (c.isOverdue || c.isDueSoon || c.status === 'bounced'),
          )
          .sort((a, b) => a.daysUntilDue - b.daysUntilDue);
        setDueChecks(urgent);
      })
      .catch(() => {
        if (!cancelled) setDueChecks([]);
      });
    return () => {
      cancelled = true;
    };
  }, [canReadFinance, authToken]);

  const loadExecutiveBriefing = async (forceRefresh = false) => {
    if (!authToken || publicPlatformConfig?.isDesktop) return;
    setBriefingLoading(true);
    try {
      const res = await apiGetAgentBriefing(authToken, {
        locale,
        forceRefresh,
      });
      setBriefing(res);
    } catch {
      // Quietly ignore if AI briefing is unavailable in current edition
    } finally {
      setBriefingLoading(false);
    }
  };

  useEffect(() => {
    if (!authToken || publicPlatformConfig?.isDesktop) {
      setBriefing(null);
      return;
    }
    let cancelled = false;
    setBriefingLoading(true);
    apiGetAgentBriefing(authToken, { locale })
      .then((res) => {
        if (!cancelled) setBriefing(res);
      })
      .catch(() => {
        if (!cancelled) setBriefing(null);
      })
      .finally(() => {
        if (!cancelled) setBriefingLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authToken, locale, publicPlatformConfig?.isDesktop]);

  const goSection = (section: NavSection, subTab?: string) => {
    if (subTab && onNavigateSubTab) {
      onNavigateSubTab(section, subTab);
      return;
    }
    onNavigate(section);
  };

  const orderIdsSet = useMemo(
    () => new Set(state.orders.map((o) => o.id)),
    [state.orders],
  );

  const invoiceSettledRevenueUsd = state.invoices.reduce(
    (sum, i) => sum + (i.paidUsd || 0),
    0,
  );
  const invoiceReceivableUsd = state.invoices.reduce(
    (sum, i) =>
      sum + Math.max(0, i.totalUsd - (i.creditedUsd ?? 0) - (i.paidUsd || 0)),
    0,
  );

  // Commercial fallback when Finance/Accounting module is disabled:
  // combine sales orders with any standalone commercial invoices (e.g. project/contract invoices)
  // without double-counting invoices already linked to a sales order.
  const paidOrders = useMemo(
    () => state.orders.filter((o) => o.status === 'paid'),
    [state.orders],
  );
  const confirmedUnpaidOrders = useMemo(
    () =>
      state.orders
        .filter((o) => o.status === 'confirmed')
        .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')),
    [state.orders],
  );
  const standaloneInvoices = useMemo(
    () => state.invoices.filter((inv) => !inv.orderId || !orderIdsSet.has(inv.orderId)),
    [state.invoices, orderIdsSet],
  );

  const commercialSettledRevenueUsd = useMemo(() => {
    const fromOrders = paidOrders.reduce((sum, o) => sum + o.totalUsd, 0);
    const fromStandaloneInv = standaloneInvoices.reduce(
      (sum, inv) => sum + (inv.paidUsd || 0),
      0,
    );
    return Number((fromOrders + fromStandaloneInv).toFixed(2));
  }, [paidOrders, standaloneInvoices]);

  const commercialReceivableUsd = useMemo(() => {
    const fromOrders = confirmedUnpaidOrders.reduce(
      (sum, o) => sum + o.totalUsd,
      0,
    );
    const fromStandaloneInv = standaloneInvoices.reduce(
      (sum, inv) =>
        sum +
        Math.max(0, inv.totalUsd - (inv.creditedUsd ?? 0) - (inv.paidUsd || 0)),
      0,
    );
    return Number((fromOrders + fromStandaloneInv).toFixed(2));
  }, [confirmedUnpaidOrders, standaloneInvoices]);

  const settledRevenueUsd = canReadFinance
    ? invoiceSettledRevenueUsd
    : commercialSettledRevenueUsd;
  const receivableUsd = canReadFinance
    ? invoiceReceivableUsd
    : commercialReceivableUsd;

  const activeProjectsCount = state.projects.filter(
    (p) => p.status === 'active',
  ).length;

  const lowStockItems = useMemo(
    () =>
      state.catalog
        .filter(
          (c) =>
            c.trackInventory && c.stockOnHand - c.stockReserved <= c.reorderPoint,
        )
        .sort(
          (a, b) =>
            a.stockOnHand - a.stockReserved - (b.stockOnHand - b.stockReserved),
        ),
    [state.catalog],
  );

  const lowStockCount = state.catalogMetrics?.lowStockCount ?? lowStockItems.length;

  const partyById = useMemo(
    () => new Map(state.parties.map((p) => [p.id, p])),
    [state.parties],
  );

  const urgentInvoices = useMemo(() => {
    const now = Date.now();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    return state.invoices
      .map((inv) => {
        const remainingUsd = Math.max(
          0,
          Number((inv.totalUsd - (inv.creditedUsd ?? 0) - (inv.paidUsd || 0)).toFixed(2)),
        );
        const dueMs = inv.dueDate ? new Date(inv.dueDate).getTime() : null;
        const isOverdue = Boolean(dueMs !== null && !Number.isNaN(dueMs) && dueMs < now);
        const isDueSoon = Boolean(
          dueMs !== null && !Number.isNaN(dueMs) && dueMs >= now && dueMs <= now + sevenDaysMs,
        );
        return { inv, remainingUsd, dueMs, isOverdue, isDueSoon };
      })
      .filter(
        (x) =>
          x.inv.status !== 'paid' &&
          x.inv.status !== 'credited' &&
          x.remainingUsd > 0.005,
      )
      .sort((a, b) => {
        if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
        if (a.isDueSoon !== b.isDueSoon) return a.isDueSoon ? -1 : 1;
        if (a.dueMs !== null && b.dueMs !== null) return a.dueMs - b.dueMs;
        if (a.dueMs !== null) return -1;
        if (b.dueMs !== null) return 1;
        return b.remainingUsd - a.remainingUsd;
      });
  }, [state.invoices]);

  const openDeals = useMemo(() => {
    return state.deals
      .filter((d) => d.stage !== 'won' && d.stage !== 'lost')
      .sort((a, b) => {
        const ta = a.expectedCloseAt ? new Date(a.expectedCloseAt).getTime() : Number.MAX_SAFE_INTEGER;
        const tb = b.expectedCloseAt ? new Date(b.expectedCloseAt).getTime() : Number.MAX_SAFE_INTEGER;
        if (ta !== tb) return ta - tb;
        return b.valueUsd - a.valueUsd;
      });
  }, [state.deals]);

  const openPipelineUsd = useMemo(
    () => openDeals.reduce((sum, d) => sum + d.valueUsd, 0),
    [openDeals],
  );

  const todayIso = useMemo(() => getTodayIsoDate(), []);

  const urgentTasks = useMemo(() => {
    return (state.workspaceTasks ?? [])
      .filter((wt) => {
        if (wt.status === 'done') return false;
        if (!wt.dueAt) return false;
        if (user) {
          const assignedToMe = wt.assigneeUserId
            ? wt.assigneeUserId === user.id
            : wt.createdByUserId === user.id;
          if (!assignedToMe) return false;
        }
        return wt.dueAt.slice(0, 10) <= todayIso;
      })
      .sort((a, b) => (a.dueAt ?? '').localeCompare(b.dueAt ?? ''));
  }, [state.workspaceTasks, todayIso, user]);

  const showPendingSalesOrdersCard = !canReadFinance && canReadSales;

  const totalActionItems =
    urgentTasks.length +
    (canReadFinance ? urgentInvoices.length + dueChecks.length : 0) +
    (showPendingSalesOrdersCard ? confirmedUnpaidOrders.length : 0) +
    (canReadInventory ? lowStockCount : 0) +
    (canReadCrm ? openDeals.length : 0);

  const actionCenterSubtitle = useMemo(() => {
    const parts: string[] = [];
    if (canReadFinance) {
      parts.push(isFa ? 'سررسید فاکتورها و چک‌ها' : 'due invoices & checks');
    } else if (showPendingSalesOrdersCard) {
      parts.push(isFa ? 'سفارش‌های منتظر پرداخت' : 'orders awaiting payment');
    }
    if (canReadInventory) {
      parts.push(isFa ? 'هشدارهای موجودی' : 'low stock');
    }
    if (canReadCrm) {
      parts.push(isFa ? 'فرصت‌های فروش باز' : 'open deals');
    }
    if (parts.length === 0) {
      return isFa
        ? 'خلاصه وظایف و پیگیری‌های روزانه تیم'
        : 'Summary of daily tasks and team follow-ups';
    }
    return isFa
      ? `خلاصه ${parts.join('، ')}`
      : `Actionable summary of ${parts.join(', ')}`;
  }, [canReadFinance, showPendingSalesOrdersCard, canReadInventory, canReadCrm, isFa]);

  const kpiCards = useMemo(() => {
    const cards: Array<{
      id: string;
      label: string;
      value: string;
      sublabel: string;
      sublabelClass: string;
      onClick?: () => void;
    }> = [];

    if (canReadFinance || canReadSales) {
      const paidCount = canReadFinance
        ? state.invoices.filter((i) => i.status === 'paid').length
        : paidOrders.length;
      cards.push({
        id: 'revenue',
        label: canReadFinance
          ? t(locale, 'kpiRevenue')
          : isFa
            ? 'فروش تسویه‌شده'
            : 'Settled Sales',
        value: formatMoney(settledRevenueUsd, currency, locale),
        sublabel: canReadFinance
          ? `${formatNumber(paidCount, locale)} ${t(locale, 'markPaid')}`
          : `${formatNumber(paidCount, locale)} ${isFa ? 'سفارش پرداخت‌شده' : 'paid orders'}`,
        sublabelClass: 'text-[#0066cc] dark:text-[#2997ff]',
        onClick: () =>
          canReadFinance ? goSection('finance', 'invoices') : goSection('sales'),
      });

      const pendingCount = canReadFinance
        ? state.invoices.filter((i) => i.status === 'unpaid').length
        : confirmedUnpaidOrders.length;
      cards.push({
        id: 'receivable',
        label: canReadFinance
          ? t(locale, 'kpiReceivable')
          : isFa
            ? 'در انتظار دریافت'
            : 'Awaiting Payment',
        value: formatMoney(receivableUsd, currency, locale),
        sublabel: canReadFinance
          ? `${formatNumber(pendingCount, locale)} ${t(locale, 'unpaid')}`
          : `${formatNumber(pendingCount, locale)} ${isFa ? 'سفارش تأییدشده' : 'confirmed orders'}`,
        sublabelClass: pendingCount > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-[#6e6e73] dark:text-[#a1a1a6]',
        onClick: () =>
          canReadFinance ? goSection('finance', 'invoices') : goSection('sales'),
      });
    }

    if (canReadProjects) {
      cards.push({
        id: 'projects',
        label: t(locale, 'kpiActiveProjects'),
        value: formatNumber(activeProjectsCount, locale),
        sublabel: `${formatNumber(state.projects.length, locale)} ${t(locale, 'linkedProjects')}`,
        sublabelClass: 'text-[#6e6e73] dark:text-[#a1a1a6]',
        onClick: () => goSection('projects'),
      });
    } else if (canReadCrm) {
      cards.push({
        id: 'pipeline',
        label: t(locale, 'openPipeline'),
        value: formatMoney(openPipelineUsd, currency, locale),
        sublabel: `${formatNumber(openDeals.length, locale)} ${t(locale, 'openOpportunitiesLabel')}`,
        sublabelClass: 'text-[#0066cc] dark:text-[#2997ff]',
        onClick: () => goSection('crm', 'pipeline'),
      });
    }

    if (canReadInventory) {
      cards.push({
        id: 'inventory',
        label: t(locale, 'kpiLowStock'),
        value: formatNumber(lowStockCount, locale),
        sublabel:
          lowStockCount > 0
            ? t(locale, 'lowStockAlert')
            : t(locale, 'healthyStock'),
        sublabelClass:
          lowStockCount > 0 ? 'text-amber-700 font-medium dark:text-amber-400' : 'text-[#6e6e73] dark:text-[#a1a1a6]',
        onClick: () => goSection('inventory', 'catalog'),
      });
    } else if (canReadCrm && !cards.some((c) => c.id === 'customers')) {
      const customersCount = state.parties.filter((p) =>
        p.roles.includes('customer'),
      ).length;
      cards.push({
        id: 'customers',
        label: isFa ? 'مشتریان و سرنخ‌ها' : 'Customers & Leads',
        value: formatNumber(state.parties.length, locale),
        sublabel: isFa
          ? `${formatNumber(customersCount, locale)} مشتری فعال`
          : `${formatNumber(customersCount, locale)} active customers`,
        sublabelClass: 'text-[#6e6e73] dark:text-[#a1a1a6]',
        onClick: () => goSection('crm', 'directory'),
      });
    }

    return cards;
  }, [
    canReadFinance,
    canReadSales,
    canReadProjects,
    canReadInventory,
    canReadCrm,
    state.invoices,
    state.projects.length,
    state.parties,
    paidOrders.length,
    confirmedUnpaidOrders.length,
    settledRevenueUsd,
    receivableUsd,
    activeProjectsCount,
    openPipelineUsd,
    openDeals.length,
    lowStockCount,
    currency,
    locale,
    isFa,
  ]);

  const kpiGridColsClass =
    kpiCards.length <= 1
      ? 'grid-cols-1'
      : kpiCards.length === 2
        ? 'grid-cols-1 sm:grid-cols-2'
        : kpiCards.length === 3
          ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
          : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4';

  const activeActionCardIds = useMemo(() => {
    const ids: Array<'invoices' | 'checks' | 'pending_orders' | 'inventory' | 'deals'> = [];
    if (canReadFinance) {
      ids.push('invoices', 'checks');
    } else if (showPendingSalesOrdersCard) {
      ids.push('pending_orders');
    }
    if (canReadInventory) ids.push('inventory');
    if (canReadCrm) ids.push('deals');
    return ids;
  }, [canReadFinance, showPendingSalesOrdersCard, canReadInventory, canReadCrm]);

  const draftOrder = state.orders.find((o) => o.status === 'draft');

  return (
    <div className="space-y-8">
      <GlobalOnboardingWizard
        open={setupWizardOpen}
        onClose={() => setSetupWizardOpen(false)}
        onCompleted={() => setSetupBannerDismissed(true)}
      />

      {needsSetupPrompt && (
        <section className="bg-white border border-[#d2d2d7]/70 rounded-[18px] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 dark:bg-[#1c1c1e] dark:border-[#38383a]/70">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#0071e3]/10 text-[#0071e3] flex items-center justify-center shrink-0 mt-0.5 dark:text-[#2997ff]">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {isFa
                  ? 'راه‌اندازی سریع اطلاعات حقوقی، مالیات و ارز فضای کاری را کامل کنید'
                  : 'Complete your 60-second global tax, legal & currency setup'}
              </div>
              <p className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                {isFa
                  ? 'نام حقوقی، شناسه مالیاتی (VAT/TIN)، ارز صدور فاکتور و ماژول‌های تیم را در ۳ گام کوتاه تنظیم کنید.'
                  : 'Set your legal business name, VAT / Tax ID, billing currency, and active team modules in 3 quick steps.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
            <button
              type="button"
              onClick={() => setSetupWizardOpen(true)}
              className="px-4 py-2 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white text-[12.5px] font-medium transition-colors whitespace-nowrap shrink-0"
            >
              {isFa ? 'راه‌انداز سریع' : 'Quick Setup'}
            </button>
            <button
              type="button"
              onClick={handleDismissSetupPrompt}
              className="w-8 h-8 rounded-full hover:bg-[#f5f5f7] text-[#86868b] hover:text-[#1d1d1f] flex items-center justify-center transition-colors dark:hover:bg-[#2c2c2e] dark:text-[#8e8e93] dark:hover:text-[#f5f5f7]"
              aria-label={isFa ? 'بستن اعلان' : 'Dismiss'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </section>
      )}

      {/* Chapter 1: Absolute Black Apple-Style Showcase Hero */}
      <section className="bg-black text-white rounded-[28px] overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 p-8 sm:p-10 lg:p-12 flex flex-col justify-center space-y-5">
          <div className="text-[13px] font-medium text-[#2997ff]">
            {pickText(state.config.name, locale)}
          </div>
          <h1 className="font-display text-[28px] sm:text-[38px] font-semibold leading-[1.12] tracking-tight text-white max-w-xl">
            {t(locale, 'hybridFlowTitle')}
          </h1>
          <p className="text-[15px] sm:text-[16px] text-[#a1a1a6] leading-[1.55] max-w-xl dark:text-[#8e8e93]">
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
              <span className="font-display text-2xl font-semibold text-[#6e6e73] dark:text-[#a1a1a6]">
                {t(locale, 'brand')}
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Chapter 2: Pure White 18px Adaptive KPI Cards on Pale #f5f5f7 Field */}
      {kpiCards.length > 0 && (
        <section className={`grid ${kpiGridColsClass} gap-5`}>
          {kpiCards.map((card) => (
            <button
              key={card.id}
              type="button"
              onClick={card.onClick}
              className="text-start bg-white rounded-[18px] p-6 border border-[#d2d2d7]/60 hover:border-[#0071e3]/45 hover:shadow-[0_4px_16px_rgba(0,0,0,0.04)] transition-all dark:bg-[#1c1c1e] dark:border-[#38383a]/60"
            >
              <div className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">{card.label}</div>
              <div className="mt-3 font-display text-[26px] font-semibold text-[#1d1d1f] tabular-nums leading-tight truncate dark:text-[#f5f5f7]">
                {card.value}
              </div>
              <div className={`mt-2.5 text-[12.5px] tabular-nums ${card.sublabelClass}`}>
                {card.sublabel}
              </div>
            </button>
          ))}
        </section>
      )}

      {/* Chapter 2.2: Proactive Brandyar AI Executive Briefing */}
      {!publicPlatformConfig?.isDesktop &&
        briefing &&
        (briefing.aiNarrative || briefing.signals.length > 0 || briefing.quickPrompts.length > 0) && (
          <section className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-5 sm:p-6 space-y-4 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-[#0071e3]/10 text-[#0071e3] flex items-center justify-center shrink-0 dark:bg-[#2997ff]/15 dark:text-[#2997ff]">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-[15.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {t(locale, 'aiBriefingTitle')}
                  </h2>
                  <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    {t(locale, 'aiBriefingSubtitle')}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {onAskAgent && (
                  <button
                    type="button"
                    onClick={() => onAskAgent(t(locale, 'aiBriefingAskPrompt'))}
                    className="px-3.5 py-1.5 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white text-[12px] font-medium transition-colors whitespace-nowrap"
                  >
                    {t(locale, 'aiBriefingAskBtn')}
                  </button>
                )}
                <button
                  type="button"
                  disabled={briefingLoading}
                  onClick={() => void loadExecutiveBriefing(true)}
                  aria-label={t(locale, 'aiBriefingRefreshTitle')}
                  title={t(locale, 'aiBriefingRefreshTitle')}
                  className="w-8 h-8 rounded-full border border-[#d2d2d7]/80 hover:bg-[#f5f5f7] text-[#6e6e73] hover:text-[#1d1d1f] flex items-center justify-center transition-colors disabled:opacity-50 dark:border-[#38383a] dark:hover:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${briefingLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {briefing.aiNarrative && (
              <p className="text-[13.5px] leading-relaxed text-[#1d1d1f] bg-[#f5f5f7]/75 rounded-[14px] px-4 py-3 dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/65">
                {briefing.aiNarrative}
              </p>
            )}

            {briefing.signals.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                {briefing.signals.slice(0, 4).map((sig) => {
                  const severityTone =
                    sig.severity === 'high'
                      ? 'border-rose-200/90 bg-rose-50/55 hover:border-rose-300 dark:border-rose-500/30 dark:bg-rose-500/10'
                      : sig.severity === 'medium'
                        ? 'border-amber-200/90 bg-amber-50/55 hover:border-amber-300 dark:border-amber-500/30 dark:bg-amber-500/10'
                        : 'border-[#e5e5ea] bg-[#fbfbfd] hover:border-[#0071e3]/40 dark:border-[#2c2c2e] dark:bg-[#161618]';
                  const metricTone =
                    sig.severity === 'high'
                      ? 'text-rose-700 dark:text-rose-300'
                      : sig.severity === 'medium'
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-[#0066cc] dark:text-[#2997ff]';

                  return (
                    <button
                      key={sig.id}
                      type="button"
                      onClick={() => {
                        if (onAskAgent) {
                          onAskAgent(
                            sig.actionPrompt ??
                              (isFa ? sig.actionPromptFa : sig.actionPromptEn),
                          );
                        } else if (sig.navSection) {
                          goSection(sig.navSection as NavSection, sig.navSubTab);
                        }
                      }}
                      className={`text-start rounded-[14px] border p-3.5 transition-all flex flex-col justify-between gap-2 ${severityTone}`}
                    >
                      <div className="text-[12.5px] font-medium text-[#1d1d1f] leading-snug dark:text-[#f5f5f7]">
                        {sig.title ?? (isFa ? sig.titleFa : sig.titleEn)}
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-[13px] font-semibold tabular-nums ${metricTone}`}>
                          {sig.metric}
                        </span>
                        <span className="text-[11px] font-medium text-[#6e6e73] inline-flex items-center gap-0.5 dark:text-[#a1a1a6]">
                          <Sparkles className="w-3 h-3 text-[#0071e3] dark:text-[#2997ff]" />
                          {t(locale, 'aiBriefingActLabel')}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {onAskAgent && briefing.quickPrompts.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {briefing.quickPrompts.slice(0, 3).map((qp, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() =>
                      onAskAgent(qp.prompt ?? (isFa ? qp.promptFa : qp.promptEn))
                    }
                    className="px-3 py-1.5 rounded-full text-[12px] font-medium bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#1d1d1f] transition-colors dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:text-[#f5f5f7]"
                  >
                    {qp.label ?? (isFa ? qp.labelFa : qp.labelEn)}
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

      {/* Chapter 2.5: Today's Priorities & Follow-ups */}
      <section className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="px-6 py-4 border-b border-[#e5e5ea] bg-[#fbfbfd] flex flex-wrap items-center justify-between gap-3 dark:border-[#2c2c2e] dark:bg-[#161618]">
            <div>
              <h2 className="text-[17px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {isFa ? 'کارهای امروز و پیگیری‌ها' : "Today's Priorities & Follow-ups"}
              </h2>
              <p className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                {actionCenterSubtitle}
              </p>
            </div>
            <div className="text-[12.5px] font-medium text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
              {totalActionItems > 0 ? (
                <span>
                  {formatNumber(totalActionItems, locale)}{' '}
                  {isFa ? 'مورد قابل پیگیری' : 'items needing attention'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  {isFa ? 'همه موارد امروز مرتب است' : 'Everything is up to date'}
                </span>
              )}
            </div>
          </div>

          {/* Compact Tasks & Calendar Strip (keeps dashboard calm & minimal) */}
          <div
            className={`px-6 py-4 bg-white space-y-2.5 dark:bg-[#1c1c1e] ${
              activeActionCardIds.length > 0 ? 'border-b border-[#e5e5ea] dark:border-[#2c2c2e]' : ''
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <CheckSquare className="w-4 h-4 text-[#0071e3] shrink-0 dark:text-[#2997ff]" />
                <span className="text-[13.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {isFa ? 'وظایف و پیگیری‌های امروز' : "Today's Tasks & Follow-ups"}
                </span>
                <span className="text-[12px] text-[#86868b] tabular-nums dark:text-[#8e8e93]">
                  ({formatNumber(urgentTasks.length, locale)})
                </span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => goSection('tasks', 'calendar')}
                  className="text-[12px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] inline-flex items-center gap-1 transition-colors dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                >
                  <CalendarIcon className="w-3.5 h-3.5" />
                  <span>{isFa ? 'تقویم' : 'Calendar'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => goSection('tasks', 'list')}
                  className="text-[12px] font-medium text-[#0066cc] hover:underline inline-flex items-center gap-0.5 dark:text-[#2997ff]"
                >
                  <span>{t(locale, 'viewAll')}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {urgentTasks.length === 0 ? (
              <div className="flex items-center gap-2 text-[12.5px] text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {isFa
                    ? 'هیچ وظیفه یا پیگیری عقب‌افتاده یا امروزی باقی نمانده است.'
                    : 'No overdue or due-today tasks remaining.'}
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {urgentTasks.slice(0, 4).map((wt) => {
                  const isOverdue = Boolean(
                    wt.dueAt && wt.dueAt.slice(0, 10) < todayIso,
                  );
                  const linkedParty =
                    wt.entityType === 'party' && wt.entityId
                      ? partyById.get(wt.entityId)
                      : undefined;
                  return (
                    <div
                      key={wt.id}
                      className="flex items-center justify-between gap-2.5 px-3 py-2 rounded-[12px] bg-[#fbfbfd] border border-[#e5e5ea]/80 hover:border-[#d2d2d7] transition-colors dark:bg-[#161618] dark:border-[#2c2c2e]/80 dark:hover:border-[#48484a]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => void completeWorkspaceTask(wt.id, {})}
                          title={isFa ? 'تکمیل وظیفه' : 'Complete task'}
                          className="w-4 h-4 rounded-full border border-[#c7c7cc] hover:border-[#0071e3] flex items-center justify-center shrink-0 text-transparent hover:text-[#0071e3] transition-colors dark:hover:text-[#2997ff]"
                        >
                          <Check className="w-2.5 h-2.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => goSection('tasks', 'list')}
                          className="min-w-0 text-start"
                        >
                          <div className="text-[13px] font-medium text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                            {wt.title}
                          </div>
                          {linkedParty && (
                            <div className="text-[11px] text-[#6e6e73] truncate dark:text-[#a1a1a6]">
                              {pickText(linkedParty.name, locale)}
                            </div>
                          )}
                        </button>
                      </div>
                      {wt.dueAt && (
                        <span
                          className={`text-[11px] tabular-nums shrink-0 ${
                            isOverdue
                              ? 'text-rose-600 font-medium dark:text-rose-400'
                              : 'text-[#0071e3] font-medium dark:text-[#2997ff]'
                          }`}
                        >
                          {isOverdue
                            ? isFa
                              ? 'معوق'
                              : 'Overdue'
                            : isFa
                              ? 'امروز'
                              : 'Today'}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {activeActionCardIds.length > 0 && (
          <div
            className={`grid grid-cols-1 ${
              activeActionCardIds.length > 1 ? 'md:grid-cols-2' : ''
            } divide-y md:divide-y-0 md:grid-flow-row gap-px bg-[#e5e5ea] dark:bg-[#38383a]`}
          >
            {/* 1. Due / Unpaid Invoices (when Finance is enabled) */}
            {canReadFinance && (
              <div className="bg-white p-5 flex flex-col justify-between gap-3 dark:bg-[#1c1c1e]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-[#0071e3] shrink-0 dark:text-[#2997ff]" />
                    <span className="text-[13.5px] font-semibold text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                      {isFa ? 'فاکتورهای منتظر تسویه' : 'Invoices Awaiting Payment'}
                    </span>
                    <span className="text-[12px] text-[#86868b] tabular-nums dark:text-[#8e8e93]">
                      ({formatNumber(urgentInvoices.length, locale)})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => goSection('finance', 'invoices')}
                    className="text-[12px] font-medium text-[#0066cc] hover:underline inline-flex items-center gap-0.5 shrink-0 dark:text-[#2997ff]"
                  >
                    <span>{t(locale, 'viewAll')}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {urgentInvoices.length === 0 ? (
                  <div className="py-3 flex items-center gap-2 text-[12.5px] text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {isFa
                        ? 'هیچ فاکتور تسویه‌نشده‌ای وجود ندارد.'
                        : 'No unpaid or overdue invoices.'}
                    </span>
                  </div>
                ) : (
                  <div className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                    {urgentInvoices.slice(0, 3).map(({ inv, remainingUsd, isOverdue, isDueSoon }) => {
                      const party = partyById.get(inv.partyId);
                      return (
                        <button
                          key={inv.id}
                          type="button"
                          onClick={() => goSection('finance', 'invoices')}
                          className="w-full py-2.5 flex items-center justify-between gap-3 text-start hover:bg-[#f5f5f7]/60 -mx-2 px-2 rounded-[10px] transition-colors dark:hover:bg-[#2c2c2e]/60"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-[13px]">
                              <span className="font-mono font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                                {inv.number}
                              </span>
                              <span className="text-[#424245] truncate dark:text-[#d1d1d6]">
                                {party ? pickText(party.name, locale) : '—'}
                              </span>
                            </div>
                            <div className="text-[11.5px] mt-0.5 tabular-nums">
                              {inv.dueDate ? (
                                <span
                                  className={
                                    isOverdue
                                      ? 'text-rose-700 font-medium dark:text-rose-400'
                                      : isDueSoon
                                        ? 'text-amber-700 font-medium dark:text-amber-400'
                                        : 'text-[#86868b] dark:text-[#8e8e93]'
                                  }
                                >
                                  {isOverdue
                                    ? isFa
                                      ? 'سررسید گذشته'
                                      : 'Overdue'
                                    : isFa
                                      ? 'سررسید'
                                      : 'Due'}{' '}
                                  · {formatDate(inv.dueDate, calendar, locale)}
                                </span>
                              ) : (
                                <span className="text-[#86868b] dark:text-[#8e8e93]">
                                  {formatDate(inv.issuedAt, calendar, locale)}
                                </span>
                              )}
                            </div>
                          </div>
                          <span className="font-mono text-[13px] font-semibold text-[#1d1d1f] tabular-nums shrink-0 dark:text-[#f5f5f7]">
                            {formatMoney(remainingUsd, currency, locale)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* 2. Checks Due Soon / Overdue (when Finance is enabled) */}
            {canReadFinance && (
              <div className="bg-white p-5 flex flex-col justify-between gap-3 dark:bg-[#1c1c1e]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <CreditCard className="w-4 h-4 text-amber-600 shrink-0 dark:text-amber-400" />
                    <span className="text-[13.5px] font-semibold text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                      {isFa ? 'چک‌های در شرف سررسید و معوق' : 'Upcoming & Overdue Checks'}
                    </span>
                    <span className="text-[12px] text-[#86868b] tabular-nums dark:text-[#8e8e93]">
                      ({formatNumber(dueChecks.length, locale)})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => goSection('finance', 'checks')}
                    className="text-[12px] font-medium text-[#0066cc] hover:underline inline-flex items-center gap-0.5 shrink-0 dark:text-[#2997ff]"
                  >
                    <span>{t(locale, 'viewAll')}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {dueChecks.length === 0 ? (
                  <div className="py-3 flex items-center gap-2 text-[12.5px] text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {isFa
                        ? 'چک نزدیک به سررسید یا برگشتی ندارید.'
                        : 'No checks due soon or overdue.'}
                    </span>
                  </div>
                ) : (
                  <div className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                    {dueChecks.slice(0, 3).map((chk) => (
                      <button
                        key={chk.id}
                        type="button"
                        onClick={() => goSection('finance', 'checks')}
                        className="w-full py-2.5 flex items-center justify-between gap-3 text-start hover:bg-[#f5f5f7]/60 -mx-2 px-2 rounded-[10px] transition-colors dark:hover:bg-[#2c2c2e]/60"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-[13px]">
                            <span className="font-mono font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                              #{chk.checkNumber}
                            </span>
                            <span className="text-[#424245] truncate dark:text-[#d1d1d6]">
                              {chk.partyName || chk.issuerName || chk.bankName}
                            </span>
                          </div>
                          <div className="text-[11.5px] mt-0.5 tabular-nums flex items-center gap-1.5">
                            <span className="text-[#6e6e73] dark:text-[#a1a1a6]">
                              {chk.direction === 'receivable'
                                ? isFa
                                  ? 'دریافتی'
                                  : 'Receivable'
                                : isFa
                                  ? 'پرداختی'
                                  : 'Payable'}
                            </span>
                            <span>·</span>
                            <span
                              className={
                                chk.status === 'bounced' || chk.isOverdue
                                  ? 'text-rose-700 font-medium dark:text-rose-400'
                                  : 'text-amber-700 font-medium dark:text-amber-400'
                              }
                            >
                              {chk.status === 'bounced'
                                ? isFa
                                  ? 'برگشتی'
                                  : 'Bounced'
                                : formatDate(chk.dueDate, calendar, locale)}
                            </span>
                          </div>
                        </div>
                        <span className="font-mono text-[13px] font-semibold text-[#1d1d1f] tabular-nums shrink-0 dark:text-[#f5f5f7]">
                          {formatMoney(chk.amountUsd, currency, locale)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 2b. Commercial Orders Awaiting Payment (when Finance is OFF and Sales is ON) */}
            {showPendingSalesOrdersCard && (
              <div
                className={`bg-white p-5 flex flex-col justify-between gap-3 dark:bg-[#1c1c1e] ${
                  activeActionCardIds.length % 2 === 1 &&
                  activeActionCardIds[activeActionCardIds.length - 1] === 'pending_orders'
                    ? 'md:col-span-2'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <ShoppingBag className="w-4 h-4 text-[#0071e3] shrink-0 dark:text-[#2997ff]" />
                    <span className="text-[13.5px] font-semibold text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                      {isFa ? 'سفارش‌های منتظر پرداخت' : 'Orders Awaiting Payment'}
                    </span>
                    <span className="text-[12px] text-[#86868b] tabular-nums dark:text-[#8e8e93]">
                      ({formatNumber(confirmedUnpaidOrders.length, locale)})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => goSection('sales')}
                    className="text-[12px] font-medium text-[#0066cc] hover:underline inline-flex items-center gap-0.5 shrink-0 dark:text-[#2997ff]"
                  >
                    <span>{t(locale, 'viewAll')}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {confirmedUnpaidOrders.length === 0 ? (
                  <div className="py-3 flex items-center gap-2 text-[12.5px] text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {isFa
                        ? 'هیچ سفارش تسویه‌نشده‌ای در انتظار پرداخت نیست.'
                        : 'No confirmed orders awaiting payment.'}
                    </span>
                  </div>
                ) : (
                  <div className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                    {confirmedUnpaidOrders.slice(0, 3).map((ord) => {
                      const party = partyById.get(ord.partyId);
                      return (
                        <button
                          key={ord.id}
                          type="button"
                          onClick={() => goSection('sales')}
                          className="w-full py-2.5 flex items-center justify-between gap-3 text-start hover:bg-[#f5f5f7]/60 -mx-2 px-2 rounded-[10px] transition-colors dark:hover:bg-[#2c2c2e]/60"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-[13px]">
                              <span className="font-mono font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                                {ord.number}
                              </span>
                              <span className="text-[#424245] truncate dark:text-[#d1d1d6]">
                                {party ? pickText(party.name, locale) : '—'}
                              </span>
                            </div>
                            <div className="text-[11.5px] text-[#86868b] mt-0.5 tabular-nums dark:text-[#8e8e93]">
                              {formatDate(ord.createdAt, calendar, locale)}
                            </div>
                          </div>
                          <span className="font-mono text-[13px] font-semibold text-[#1d1d1f] tabular-nums shrink-0 dark:text-[#f5f5f7]">
                            {formatMoney(ord.totalUsd, currency, locale)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* 3. Low-Stock Inventory Alerts */}
            {canReadInventory && (
              <div
                className={`bg-white p-5 flex flex-col justify-between gap-3 dark:bg-[#1c1c1e] ${
                  activeActionCardIds.length % 2 === 1 &&
                  activeActionCardIds[activeActionCardIds.length - 1] === 'inventory'
                    ? 'md:col-span-2'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Package className="w-4 h-4 text-amber-600 shrink-0 dark:text-amber-400" />
                    <span className="text-[13.5px] font-semibold text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                      {isFa ? 'کالاهای کم‌موجود انبار' : 'Low-Stock Inventory'}
                    </span>
                    <span className="text-[12px] text-[#86868b] tabular-nums dark:text-[#8e8e93]">
                      ({formatNumber(lowStockCount, locale)})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => goSection('inventory', 'catalog')}
                    className="text-[12px] font-medium text-[#0066cc] hover:underline inline-flex items-center gap-0.5 shrink-0 dark:text-[#2997ff]"
                  >
                    <span>{t(locale, 'viewAll')}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {lowStockItems.length === 0 ? (
                  <div className="py-3 flex items-center gap-2 text-[12.5px] text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {isFa
                        ? 'موجودی تمام کالاها در وضعیت مناسب است.'
                        : 'All tracked inventory levels are healthy.'}
                    </span>
                  </div>
                ) : (
                  <div className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                    {lowStockItems.slice(0, 3).map((item) => {
                      const available = item.stockOnHand - item.stockReserved;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => goSection('inventory', 'catalog')}
                          className="w-full py-2.5 flex items-center justify-between gap-3 text-start hover:bg-[#f5f5f7]/60 -mx-2 px-2 rounded-[10px] transition-colors dark:hover:bg-[#2c2c2e]/60"
                        >
                          <div className="min-w-0">
                            <div className="text-[13px] font-medium text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                              {pickText(item.name, locale)}
                            </div>
                            <div className="text-[11.5px] text-[#86868b] font-mono mt-0.5 dark:text-[#8e8e93]">
                              {item.sku} · {isFa ? 'نقطه سفارش' : 'Reorder'}:{' '}
                              {formatNumber(item.reorderPoint, locale)}
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-amber-700 tabular-nums shrink-0 dark:text-amber-400">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            {formatNumber(available, locale)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* 4. Open CRM Sales Opportunities */}
            {canReadCrm && (
              <div
                className={`bg-white p-5 flex flex-col justify-between gap-3 dark:bg-[#1c1c1e] ${
                  activeActionCardIds.length % 2 === 1 &&
                  activeActionCardIds[activeActionCardIds.length - 1] === 'deals'
                    ? 'md:col-span-2'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0 dark:text-emerald-400" />
                    <span className="text-[13.5px] font-semibold text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                      {isFa ? 'فرصت‌های فروش نیازمند پیگیری' : 'Open Sales Opportunities'}
                    </span>
                    <span className="text-[12px] text-[#86868b] tabular-nums dark:text-[#8e8e93]">
                      ({formatNumber(openDeals.length, locale)})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => goSection('crm', 'pipeline')}
                    className="text-[12px] font-medium text-[#0066cc] hover:underline inline-flex items-center gap-0.5 shrink-0 dark:text-[#2997ff]"
                  >
                    <span>{t(locale, 'viewAll')}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {openDeals.length === 0 ? (
                  <div className="py-3 flex items-center gap-2 text-[12.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 dark:text-emerald-400" />
                    <span>
                      {isFa
                        ? 'فرصت فروش باز در قیف فروش ثبت نشده است.'
                        : 'No open opportunities in the pipeline.'}
                    </span>
                  </div>
                ) : (
                  <div className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                    {openDeals.slice(0, 3).map((deal) => {
                      const party = partyById.get(deal.partyId);
                      return (
                        <button
                          key={deal.id}
                          type="button"
                          onClick={() => goSection('crm', 'pipeline')}
                          className="w-full py-2.5 flex items-center justify-between gap-3 text-start hover:bg-[#f5f5f7]/60 -mx-2 px-2 rounded-[10px] transition-colors dark:hover:bg-[#2c2c2e]/60"
                        >
                          <div className="min-w-0">
                            <div className="text-[13px] font-medium text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                              {pickText(deal.title, locale)}
                            </div>
                            <div className="text-[11.5px] text-[#6e6e73] mt-0.5 flex items-center gap-1.5 tabular-nums dark:text-[#a1a1a6]">
                              <span className="truncate">
                                {party ? pickText(party.name, locale) : deal.code}
                              </span>
                              {deal.expectedCloseAt && (
                                <>
                                  <span>·</span>
                                  <span className="shrink-0">
                                    {formatDate(deal.expectedCloseAt, calendar, locale)}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                          <span className="font-mono text-[13px] font-semibold text-[#1d1d1f] tabular-nums shrink-0 dark:text-[#f5f5f7]">
                            {formatMoney(deal.valueUsd, currency, locale)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
          )}
      </section>

      {/* Chapter 3: Dual-Surface Operational Grid (Pure White Orders + Dark Graphite Event Bus) */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {canReadSales && (
          <div className="xl:col-span-7 bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="px-6 py-4 border-b border-[#d2d2d7]/60 flex items-center justify-between gap-4 dark:border-[#38383a]/60">
              <h2 className="text-[17px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'recentOrders')}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('sales')}
                className="text-[13px] font-medium text-[#0066cc] hover:underline flex items-center gap-1 whitespace-nowrap dark:text-[#2997ff]"
              >
                <span>{t(locale, 'viewAll')}</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[14px]">
              <thead>
                <tr className="border-b border-[#d2d2d7]/50 text-[12px] text-[#6e6e73] dark:border-[#38383a]/50 dark:text-[#a1a1a6]">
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
              <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                {state.orders.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-6 py-10 text-center text-[13px] text-[#86868b] dark:text-[#8e8e93]"
                    >
                      {t(locale, 'overviewNoOrders')}
                    </td>
                  </tr>
                ) : (
                  state.orders.slice(0, 5).map((order) => {
                  const party = state.parties.find((p) => p.id === order.partyId);
                  const statusColor =
                    order.status === 'paid'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : order.status === 'confirmed'
                        ? 'text-[#0066cc] dark:text-[#2997ff]'
                        : 'text-amber-700 dark:text-amber-400';
                  return (
                    <tr
                      key={order.id}
                      className="hover:bg-[#f5f5f7]/60 transition-colors dark:hover:bg-[#2c2c2e]/60"
                    >
                      <td className="px-6 py-3.5 font-mono text-[12.5px] font-medium text-[#1d1d1f] whitespace-nowrap dark:text-[#f5f5f7]">
                        {order.number}
                      </td>
                      <td className="px-4 py-3.5 text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {party ? pickText(party.name, locale) : '—'}
                      </td>
                      <td className={`px-4 py-3.5 text-[12.5px] font-medium ${statusColor}`}>
                        {t(locale, order.status)}
                      </td>
                      <td className="px-6 py-3.5 text-end font-semibold text-[#1d1d1f] tabular-nums whitespace-nowrap dark:text-[#f5f5f7]">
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
            <span className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
              {t(locale, 'eventBusCaption')}
            </span>
          </div>
          <div className="divide-y divide-[#28282b]">
            {state.activities.length === 0 ? (
              <div className="px-6 py-8 text-[13px] text-[#86868b] text-center dark:text-[#8e8e93]">
                {t(locale, 'overviewNoActivities')}
              </div>
            ) : (
              state.activities.slice(0, 6).map((act) => (
              <div key={act.id} className="px-6 py-4 space-y-1.5">
                <div className="flex items-center justify-between gap-3 text-[12px]">
                  <span className="font-mono text-[#2997ff] truncate">
                    {act.eventName}
                  </span>
                  <span className="text-[#86868b] tabular-nums whitespace-nowrap shrink-0 dark:text-[#8e8e93]">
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
