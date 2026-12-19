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
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  apiGetTreasuryOverview,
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
}

export function OverviewView({
  onNavigate,
  onNavigateSubTab,
  onOpenNewOrder,
}: OverviewViewProps) {
  const {
    state,
    user,
    authToken,
    hasPermission,
    isModuleEnabled,
    confirmOrder,
    completeWorkspaceTask,
  } = useWorkspace();
  const { locale, calendar, currency } = state.config;
  const isFa = locale === 'fa';
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [dueChecks, setDueChecks] = useState<TreasuryCheckItem[]>([]);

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

  const goSection = (section: NavSection, subTab?: string) => {
    if (subTab && onNavigateSubTab) {
      onNavigateSubTab(section, subTab);
      return;
    }
    onNavigate(section);
  };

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

  const showTodayActionCenter =
    true || canReadFinance || canReadInventory || canReadCrm;

  const totalActionItems =
    urgentTasks.length +
    (canReadFinance ? urgentInvoices.length + dueChecks.length : 0) +
    (canReadInventory ? lowStockCount : 0) +
    (canReadCrm ? openDeals.length : 0);

  const draftOrder = state.orders.find((o) => o.status === 'draft');

  return (
    <div className="space-y-8">
      <GlobalOnboardingWizard
        open={setupWizardOpen}
        onClose={() => setSetupWizardOpen(false)}
        onCompleted={() => setSetupBannerDismissed(true)}
      />

      {needsSetupPrompt && (
        <section className="bg-white border border-[#d2d2d7]/70 rounded-[18px] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#0071e3]/10 text-[#0071e3] flex items-center justify-center shrink-0 mt-0.5">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[14px] font-semibold text-[#1d1d1f]">
                {isFa
                  ? 'راه‌اندازی سریع اطلاعات حقوقی، مالیات و ارز فضای کاری را کامل کنید'
                  : 'Complete your 60-second global tax, legal & currency setup'}
              </div>
              <p className="text-[12.5px] text-[#6e6e73] mt-0.5">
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
              className="px-4 py-2 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white text-[12.5px] font-medium transition-colors whitespace-nowrap"
            >
              {isFa ? 'شروع ویزارد ۶۰ ثانیه‌ای' : 'Launch Setup Wizard'}
            </button>
            <button
              type="button"
              onClick={handleDismissSetupPrompt}
              className="w-8 h-8 rounded-full hover:bg-[#f5f5f7] text-[#86868b] hover:text-[#1d1d1f] flex items-center justify-center transition-colors"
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

      {/* Chapter 2.5: Today's Priorities & Follow-ups */}
      {showTodayActionCenter && (
        <section className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden">
          <div className="px-6 py-4 border-b border-[#e5e5ea] bg-[#fbfbfd] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[17px] font-semibold text-[#1d1d1f]">
                {isFa ? 'کارهای امروز و پیگیری‌ها' : "Today's Priorities & Follow-ups"}
              </h2>
              <p className="text-[12.5px] text-[#6e6e73] mt-0.5">
                {isFa
                  ? 'خلاصه سررسید فاکتورها، چک‌ها، هشدارهای موجودی و فرصت‌های فروش باز'
                  : 'Actionable summary of due invoices, upcoming checks, low stock, and open deals'}
              </p>
            </div>
            <div className="text-[12.5px] font-medium text-[#6e6e73] tabular-nums">
              {totalActionItems > 0 ? (
                <span>
                  {formatNumber(totalActionItems, locale)}{' '}
                  {isFa ? 'مورد قابل پیگیری' : 'items needing attention'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-emerald-700">
                  <CheckCircle2 className="w-4 h-4" />
                  {isFa ? 'همه موارد امروز مرتب است' : 'Everything is up to date'}
                </span>
              )}
            </div>
          </div>

          {/* Compact Tasks & Calendar Strip (keeps dashboard calm & minimal) */}
          <div className="px-6 py-4 bg-white border-b border-[#e5e5ea] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <CheckSquare className="w-4 h-4 text-[#0071e3] shrink-0" />
                <span className="text-[13.5px] font-semibold text-[#1d1d1f]">
                  {isFa ? 'وظایف و پیگیری‌های امروز' : "Today's Tasks & Follow-ups"}
                </span>
                <span className="text-[12px] text-[#86868b] tabular-nums">
                  ({formatNumber(urgentTasks.length, locale)})
                </span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => goSection('tasks', 'calendar')}
                  className="text-[12px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] inline-flex items-center gap-1 transition-colors"
                >
                  <CalendarIcon className="w-3.5 h-3.5" />
                  <span>{isFa ? 'تقویم' : 'Calendar'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => goSection('tasks', 'list')}
                  className="text-[12px] font-medium text-[#0066cc] hover:underline inline-flex items-center gap-0.5"
                >
                  <span>{t(locale, 'viewAll')}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {urgentTasks.length === 0 ? (
              <div className="flex items-center gap-2 text-[12.5px] text-emerald-700">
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
                      className="flex items-center justify-between gap-2.5 px-3 py-2 rounded-[12px] bg-[#fbfbfd] border border-[#e5e5ea]/80 hover:border-[#d2d2d7] transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => void completeWorkspaceTask(wt.id, {})}
                          title={isFa ? 'تکمیل وظیفه' : 'Complete task'}
                          className="w-4 h-4 rounded-full border border-[#c7c7cc] hover:border-[#0071e3] flex items-center justify-center shrink-0 text-transparent hover:text-[#0071e3] transition-colors"
                        >
                          <Check className="w-2.5 h-2.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => goSection('tasks', 'list')}
                          className="min-w-0 text-start"
                        >
                          <div className="text-[13px] font-medium text-[#1d1d1f] truncate">
                            {wt.title}
                          </div>
                          {linkedParty && (
                            <div className="text-[11px] text-[#6e6e73] truncate">
                              {pickText(linkedParty.name, locale)}
                            </div>
                          )}
                        </button>
                      </div>
                      {wt.dueAt && (
                        <span
                          className={`text-[11px] tabular-nums shrink-0 ${
                            isOverdue
                              ? 'text-rose-600 font-medium'
                              : 'text-[#0071e3] font-medium'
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

          <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:grid-flow-row gap-px bg-[#e5e5ea]">
            {/* 1. Due / Unpaid Invoices */}
            {canReadFinance && (
              <div className="bg-white p-5 flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-[#0071e3] shrink-0" />
                    <span className="text-[13.5px] font-semibold text-[#1d1d1f] truncate">
                      {isFa ? 'فاکتورهای منتظر تسویه' : 'Invoices Awaiting Payment'}
                    </span>
                    <span className="text-[12px] text-[#86868b] tabular-nums">
                      ({formatNumber(urgentInvoices.length, locale)})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => goSection('finance', 'invoices')}
                    className="text-[12px] font-medium text-[#0066cc] hover:underline inline-flex items-center gap-0.5 shrink-0"
                  >
                    <span>{t(locale, 'viewAll')}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {urgentInvoices.length === 0 ? (
                  <div className="py-3 flex items-center gap-2 text-[12.5px] text-emerald-700">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {isFa
                        ? 'هیچ فاکتور تسویه‌نشده‌ای وجود ندارد.'
                        : 'No unpaid or overdue invoices.'}
                    </span>
                  </div>
                ) : (
                  <div className="divide-y divide-[#f5f5f7]">
                    {urgentInvoices.slice(0, 3).map(({ inv, remainingUsd, isOverdue, isDueSoon }) => {
                      const party = partyById.get(inv.partyId);
                      return (
                        <button
                          key={inv.id}
                          type="button"
                          onClick={() => goSection('finance', 'invoices')}
                          className="w-full py-2.5 flex items-center justify-between gap-3 text-start hover:bg-[#f5f5f7]/60 -mx-2 px-2 rounded-[10px] transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-[13px]">
                              <span className="font-mono font-semibold text-[#1d1d1f]">
                                {inv.number}
                              </span>
                              <span className="text-[#424245] truncate">
                                {party ? pickText(party.name, locale) : '—'}
                              </span>
                            </div>
                            <div className="text-[11.5px] mt-0.5 tabular-nums">
                              {inv.dueDate ? (
                                <span
                                  className={
                                    isOverdue
                                      ? 'text-rose-700 font-medium'
                                      : isDueSoon
                                        ? 'text-amber-700 font-medium'
                                        : 'text-[#86868b]'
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
                                <span className="text-[#86868b]">
                                  {formatDate(inv.issuedAt, calendar, locale)}
                                </span>
                              )}
                            </div>
                          </div>
                          <span className="font-mono text-[13px] font-semibold text-[#1d1d1f] tabular-nums shrink-0">
                            {formatMoney(remainingUsd, currency, locale)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* 2. Checks Due Soon / Overdue */}
            {canReadFinance && (
              <div className="bg-white p-5 flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <CreditCard className="w-4 h-4 text-amber-600 shrink-0" />
                    <span className="text-[13.5px] font-semibold text-[#1d1d1f] truncate">
                      {isFa ? 'چک‌های در شرف سررسید و معوق' : 'Upcoming & Overdue Checks'}
                    </span>
                    <span className="text-[12px] text-[#86868b] tabular-nums">
                      ({formatNumber(dueChecks.length, locale)})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => goSection('finance', 'checks')}
                    className="text-[12px] font-medium text-[#0066cc] hover:underline inline-flex items-center gap-0.5 shrink-0"
                  >
                    <span>{t(locale, 'viewAll')}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {dueChecks.length === 0 ? (
                  <div className="py-3 flex items-center gap-2 text-[12.5px] text-emerald-700">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {isFa
                        ? 'چک نزدیک به سررسید یا برگشتی ندارید.'
                        : 'No checks due soon or overdue.'}
                    </span>
                  </div>
                ) : (
                  <div className="divide-y divide-[#f5f5f7]">
                    {dueChecks.slice(0, 3).map((chk) => (
                      <button
                        key={chk.id}
                        type="button"
                        onClick={() => goSection('finance', 'checks')}
                        className="w-full py-2.5 flex items-center justify-between gap-3 text-start hover:bg-[#f5f5f7]/60 -mx-2 px-2 rounded-[10px] transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-[13px]">
                            <span className="font-mono font-semibold text-[#1d1d1f]">
                              #{chk.checkNumber}
                            </span>
                            <span className="text-[#424245] truncate">
                              {chk.partyName || chk.issuerName || chk.bankName}
                            </span>
                          </div>
                          <div className="text-[11.5px] mt-0.5 tabular-nums flex items-center gap-1.5">
                            <span className="text-[#6e6e73]">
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
                                  ? 'text-rose-700 font-medium'
                                  : 'text-amber-700 font-medium'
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
                        <span className="font-mono text-[13px] font-semibold text-[#1d1d1f] tabular-nums shrink-0">
                          {formatMoney(chk.amountUsd, currency, locale)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 3. Low-Stock Inventory Alerts */}
            {canReadInventory && (
              <div className="bg-white p-5 flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Package className="w-4 h-4 text-amber-600 shrink-0" />
                    <span className="text-[13.5px] font-semibold text-[#1d1d1f] truncate">
                      {isFa ? 'کالاهای کم‌موجود انبار' : 'Low-Stock Inventory'}
                    </span>
                    <span className="text-[12px] text-[#86868b] tabular-nums">
                      ({formatNumber(lowStockCount, locale)})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => goSection('inventory', 'catalog')}
                    className="text-[12px] font-medium text-[#0066cc] hover:underline inline-flex items-center gap-0.5 shrink-0"
                  >
                    <span>{t(locale, 'viewAll')}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {lowStockItems.length === 0 ? (
                  <div className="py-3 flex items-center gap-2 text-[12.5px] text-emerald-700">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {isFa
                        ? 'موجودی تمام کالاها در وضعیت مناسب است.'
                        : 'All tracked inventory levels are healthy.'}
                    </span>
                  </div>
                ) : (
                  <div className="divide-y divide-[#f5f5f7]">
                    {lowStockItems.slice(0, 3).map((item) => {
                      const available = item.stockOnHand - item.stockReserved;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => goSection('inventory', 'catalog')}
                          className="w-full py-2.5 flex items-center justify-between gap-3 text-start hover:bg-[#f5f5f7]/60 -mx-2 px-2 rounded-[10px] transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="text-[13px] font-medium text-[#1d1d1f] truncate">
                              {pickText(item.name, locale)}
                            </div>
                            <div className="text-[11.5px] text-[#86868b] font-mono mt-0.5">
                              {item.sku} · {isFa ? 'نقطه سفارش' : 'Reorder'}:{' '}
                              {formatNumber(item.reorderPoint, locale)}
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-amber-700 tabular-nums shrink-0">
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
              <div className="bg-white p-5 flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="text-[13.5px] font-semibold text-[#1d1d1f] truncate">
                      {isFa ? 'فرصت‌های فروش نیازمند پیگیری' : 'Open Sales Opportunities'}
                    </span>
                    <span className="text-[12px] text-[#86868b] tabular-nums">
                      ({formatNumber(openDeals.length, locale)})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => goSection('crm', 'pipeline')}
                    className="text-[12px] font-medium text-[#0066cc] hover:underline inline-flex items-center gap-0.5 shrink-0"
                  >
                    <span>{t(locale, 'viewAll')}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {openDeals.length === 0 ? (
                  <div className="py-3 flex items-center gap-2 text-[12.5px] text-[#6e6e73]">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      {isFa
                        ? 'فرصت فروش باز در قیف فروش ثبت نشده است.'
                        : 'No open opportunities in the pipeline.'}
                    </span>
                  </div>
                ) : (
                  <div className="divide-y divide-[#f5f5f7]">
                    {openDeals.slice(0, 3).map((deal) => {
                      const party = partyById.get(deal.partyId);
                      return (
                        <button
                          key={deal.id}
                          type="button"
                          onClick={() => goSection('crm', 'pipeline')}
                          className="w-full py-2.5 flex items-center justify-between gap-3 text-start hover:bg-[#f5f5f7]/60 -mx-2 px-2 rounded-[10px] transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="text-[13px] font-medium text-[#1d1d1f] truncate">
                              {pickText(deal.title, locale)}
                            </div>
                            <div className="text-[11.5px] text-[#6e6e73] mt-0.5 flex items-center gap-1.5 tabular-nums">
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
                          <span className="font-mono text-[13px] font-semibold text-[#1d1d1f] tabular-nums shrink-0">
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
        </section>
      )}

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
