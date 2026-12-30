import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  Loader2,
  Plus,
  X,
} from 'lucide-react';
import {
  apiCreateTreasuryCheck,
  apiGetTreasuryOverview,
  apiTransitionCheckStatus,
  type CheckDirection,
  type CheckStatus,
  type TreasuryOverview,
} from '../../../lib/api';
import {
  currencyInputToUsd,
  formatDate,
  formatMoney,
  formatNumber,
  pickText,
} from '../../../lib/format';
import { useWorkspace } from '../../../store/useWorkspaceStore';
import { DatePicker } from '../../ui/DatePicker';
import { CollapsibleFilterBar } from '../../ui/CollapsibleFilterBar';
import { ResponsiveDataView } from '../../ui/ResponsiveDataView';

const INPUT_CLASS =
  'w-full px-3.5 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] focus:outline-none focus:bg-white focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]';

function checkStatusLabel(status: CheckStatus, isFa: boolean): string {
  switch (status) {
    case 'registered':
      return isFa ? 'در جریان (ثبت‌شده)' : 'Registered';
    case 'in_bank':
      return isFa ? 'واگذار شده به بانک' : 'Deposited in Bank';
    case 'cleared':
      return isFa ? 'پاس شده' : 'Cleared';
    case 'bounced':
      return isFa ? 'برگشتی' : 'Bounced';
    case 'endorsed':
      return isFa ? 'خرج شده' : 'Endorsed';
    case 'cancelled':
      return isFa ? 'باطل شده' : 'Cancelled';
  }
}

function checkStatusColor(status: CheckStatus): string {
  switch (status) {
    case 'cleared':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'bounced':
      return 'text-rose-700 dark:text-rose-400';
    case 'in_bank':
      return 'text-[#0071e3] dark:text-[#2997ff]';
    case 'endorsed':
      return 'text-amber-700 dark:text-amber-400';
    case 'cancelled':
      return 'text-[#86868b] dark:text-[#8e8e93]';
    default:
      return 'text-[#424245] dark:text-[#d1d1d6]';
  }
}

export function ChecksPanel() {
  const { state, authToken, hasPermission } = useWorkspace();
  const { locale, calendar, currency, countryPack, countryCode } = state.config;
  const isFa = locale === 'fa';
  const isIran = countryCode === 'IR' || countryPack === 'pack-ir-essentials';
  const canPay = hasPermission('finance:pay');

  const [data, setData] = useState<TreasuryOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [dirFilter, setDirFilter] = useState<'all' | CheckDirection>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | CheckStatus>('all');
  const [search, setSearch] = useState('');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [direction, setDirection] = useState<CheckDirection>('receivable');
  const [checkNumber, setCheckNumber] = useState('');
  const [sayadId, setSayadId] = useState('');
  const [bankName, setBankName] = useState('');
  const [branchName, setBranchName] = useState('');
  const [issuerName, setIssuerName] = useState('');
  const [partyId, setPartyId] = useState('');
  const [invoiceId, setInvoiceId] = useState('');
  const [treasuryAccountId, setTreasuryAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState(
    new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
  );
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadOverview = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError(null);
    try {
      const overview = await apiGetTreasuryOverview(authToken);
      setData(overview);
      if (!treasuryAccountId && overview.accounts.length > 0) {
        const bankDefault =
          overview.accounts.find((a) => a.kind === 'bank' && a.status === 'active') ||
          overview.accounts[0];
        setTreasuryAccountId(bankDefault.id);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isFa
            ? 'خطا در بارگذاری چک‌ها'
            : 'Failed to load checks',
      );
    } finally {
      setLoading(false);
    }
  }, [authToken, isFa, treasuryAccountId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const activeBankAccounts = useMemo(
    () => (data?.accounts ?? []).filter((a) => a.status === 'active'),
    [data],
  );

  const filteredChecks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.checks ?? []).filter((c) => {
      if (dirFilter !== 'all' && c.direction !== dirFilter) return false;
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (q) {
        const hay = `${c.checkNumber} ${c.sayadId} ${c.bankName} ${c.issuerName} ${c.partyName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, dirFilter, statusFilter, search]);

  const handleCreateCheck = async (e: FormEvent) => {
    e.preventDefault();
    if (!authToken || !checkNumber.trim() || !bankName.trim() || !issuerName.trim()) {
      return;
    }
    const amtNum = Number(amount);
    if (!Number.isFinite(amtNum) || amtNum <= 0) return;

    setSubmitting(true);
    setError(null);
    try {
      const updated = await apiCreateTreasuryCheck(authToken, {
        direction,
        checkNumber: checkNumber.trim(),
        sayadId: sayadId.trim() || undefined,
        bankName: bankName.trim(),
        branchName: branchName.trim() || undefined,
        issuerName: issuerName.trim(),
        partyId: partyId || null,
        invoiceId: invoiceId || null,
        treasuryAccountId: treasuryAccountId || null,
        amountUsd: currencyInputToUsd(amtNum, currency),
        dueDate,
        notes: notes.trim() || undefined,
      });
      setData(updated);
      setModalOpen(false);
      setCheckNumber('');
      setSayadId('');
      setBankName('');
      setBranchName('');
      setIssuerName('');
      setPartyId('');
      setInvoiceId('');
      setAmount('');
      setNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to register check.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransition = async (checkId: string, nextStatus: CheckStatus) => {
    if (!authToken || !canPay) return;
    setBusyId(checkId);
    setError(null);
    try {
      const updated = await apiTransitionCheckStatus(authToken, checkId, {
        status: nextStatus,
        treasuryAccountId: treasuryAccountId || undefined,
      });
      setData(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update check.');
    } finally {
      setBusyId(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-12 flex items-center justify-center gap-2.5 text-[13.5px] text-[#6e6e73] dark:bg-[#1c1c1e] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>{isFa ? 'در حال بارگذاری چک‌ها...' : 'Loading checks...'}</span>
      </div>
    );
  }

  const overdueCount = data?.summary.overdueCount ?? 0;
  const dueSoonCount = data?.summary.dueSoonCount ?? 0;

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3.5 text-[13px] text-rose-700 bg-rose-50 border border-rose-200 rounded-[14px] flex items-center justify-between gap-3 dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-rose-700 hover:text-rose-900 dark:text-rose-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Due-soon & Overdue Alert */}
      {(overdueCount > 0 || dueSoonCount > 0) && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-[16px] flex flex-wrap items-center justify-between gap-3 text-[13px] text-amber-900 dark:bg-amber-500/15 dark:border-amber-500/30 dark:text-amber-300">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 dark:text-amber-400" />
            <span>
              {isFa
                ? `هشدار سررسید چک‌ها: ${formatNumber(overdueCount, locale)} چک سررسید گذشته و ${formatNumber(dueSoonCount, locale)} چک در ۷ روز آینده سررسید می‌شوند.`
                : `Check maturity alert: ${overdueCount} overdue and ${dueSoonCount} maturing within 7 days.`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setStatusFilter('registered')}
            className="text-[12.5px] font-medium underline shrink-0"
          >
            {isFa ? 'مشاهده چک‌های در جریان' : 'View pending'}
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-4 sm:p-5 space-y-1 sm:space-y-1.5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="text-[11.5px] sm:text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
            {isFa ? 'چک‌های دریافتنی در جریان' : 'Receivable Checks Pending'}
          </div>
          <div className="font-display text-[17px] sm:text-[22px] font-semibold text-emerald-700 tabular-nums truncate dark:text-emerald-400">
            {formatMoney(data?.summary.receivablePendingUsd ?? 0, currency, locale)}
          </div>
          <div className="text-[11.5px] sm:text-[12px] text-[#86868b] dark:text-[#8e8e93]">
            {isFa ? 'نزد صندوق یا واگذار شده به بانک' : 'In hand or deposited'}
          </div>
        </div>

        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-4 sm:p-5 space-y-1 sm:space-y-1.5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="text-[11.5px] sm:text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
            {isFa ? 'چک‌های پرداختنی در جریان' : 'Payable Checks Pending'}
          </div>
          <div className="font-display text-[17px] sm:text-[22px] font-semibold text-[#1d1d1f] tabular-nums truncate dark:text-[#f5f5f7]">
            {formatMoney(data?.summary.payablePendingUsd ?? 0, currency, locale)}
          </div>
          <div className="text-[11.5px] sm:text-[12px] text-[#86868b] dark:text-[#8e8e93]">
            {isFa ? 'تعهدات سررسید پیش رو' : 'Upcoming payment commitments'}
          </div>
        </div>

        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-4 sm:p-5 space-y-1 sm:space-y-1.5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="text-[11.5px] sm:text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
            {isFa ? 'سررسید نزدیک / گذشته' : 'Due ≤ 7d / Overdue'}
          </div>
          <div className="font-display text-[17px] sm:text-[22px] font-semibold text-amber-700 tabular-nums dark:text-amber-400">
            {formatNumber(dueSoonCount + overdueCount, locale)}
          </div>
          <div className="text-[11.5px] sm:text-[12px] text-[#86868b] tabular-nums dark:text-[#8e8e93]">
            {isFa
              ? `${formatNumber(overdueCount, locale)} گذشته · ${formatNumber(dueSoonCount, locale)} نزدیک`
              : `${overdueCount} overdue · ${dueSoonCount} soon`}
          </div>
        </div>

        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-4 sm:p-5 space-y-1 sm:space-y-1.5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="text-[11.5px] sm:text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
            {isFa ? 'چک‌های برگشتی' : 'Bounced Checks'}
          </div>
          <div className="font-display text-[17px] sm:text-[22px] font-semibold text-rose-700 tabular-nums dark:text-rose-400">
            {formatNumber(data?.summary.bouncedCount ?? 0, locale)}
          </div>
          <div className="text-[11.5px] sm:text-[12px] text-[#86868b] dark:text-[#8e8e93]">
            {isFa ? 'نیازمند پیگیری حقوقی یا جایگزینی' : 'Requires follow-up'}
          </div>
        </div>
      </div>

      {/* Checks Table */}
      <div className="space-y-3">
        <CollapsibleFilterBar
          locale={locale}
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder={
            isFa
              ? 'شماره چک، شناسه صیادی، بانک یا صادرکننده...'
              : 'Check #, bank, issuer...'
          }
          activeFilterCount={
            (dirFilter !== 'all' ? 1 : 0) + (statusFilter !== 'all' ? 1 : 0)
          }
          onResetFilters={() => {
            setDirFilter('all');
            setStatusFilter('all');
            setSearch('');
          }}
          endActions={
            canPay ? (
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="px-4 py-2 text-[12.5px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isFa ? 'ثبت چک جدید' : 'Register Check'}</span>
              </button>
            ) : undefined
          }
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex p-1 bg-[#f5f5f7] rounded-[10px] dark:bg-[#2c2c2e]">
              {(
                [
                  ['all', isFa ? 'همه چک‌ها' : 'All'],
                  ['receivable', isFa ? 'دریافتنی' : 'Receivable'],
                  ['payable', isFa ? 'پرداختنی' : 'Payable'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setDirFilter(key)}
                  className={`px-3 py-1 text-[12px] font-medium rounded-[8px] transition-colors whitespace-nowrap ${
                    dirFilter === key
                      ? 'bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                      : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | CheckStatus)}
              className="px-3 py-1.5 text-[12.5px] bg-white border border-[#d2d2d7] rounded-[10px] text-[#1d1d1f] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
            >
              <option value="all">{isFa ? 'همه وضعیت‌ها' : 'All statuses'}</option>
              <option value="registered">{checkStatusLabel('registered', isFa)}</option>
              <option value="in_bank">{checkStatusLabel('in_bank', isFa)}</option>
              <option value="cleared">{checkStatusLabel('cleared', isFa)}</option>
              <option value="bounced">{checkStatusLabel('bounced', isFa)}</option>
              <option value="endorsed">{checkStatusLabel('endorsed', isFa)}</option>
              <option value="cancelled">{checkStatusLabel('cancelled', isFa)}</option>
            </select>
          </div>
        </CollapsibleFilterBar>

        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <ResponsiveDataView
            items={filteredChecks}
            keyExtractor={(ch) => ch.id}
            mobileListClassName="p-3 space-y-2.5 bg-[#fbfbfd]/50 dark:bg-[#161618]"
            emptyState={
              <div className="p-10 text-center space-y-3">
                <p className="text-[13.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  {isFa
                    ? 'چکی برای نمایش وجود ندارد. با ثبت چک، سررسیدها و پاس شدن خودکار در بانک و دفتر کل مدیریت می‌شود.'
                    : 'No checks registered yet. Register receivable or payable checks to track maturity and auto-post bank clearances.'}
                </p>
                {canPay && (
                  <button
                    type="button"
                    onClick={() => setModalOpen(true)}
                    className="px-4 py-2 text-[12.5px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isFa ? 'ثبت اولین چک' : 'Register First Check'}</span>
                  </button>
                )}
              </div>
            }
            renderMobileCard={(ch) => {
              const isFinal = ch.status === 'cleared' || ch.status === 'cancelled';
              return (
                <div className="bg-white border border-[#d2d2d7]/70 rounded-[14px] p-3.5 space-y-2.5 dark:bg-[#1c1c1e] dark:border-[#38383a]/80">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono text-[13.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {ch.checkNumber}
                        </span>
                        <span className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          · {ch.bankName}
                        </span>
                      </div>
                      <div className="text-[13px] font-medium text-[#1d1d1f] mt-0.5 truncate dark:text-[#f5f5f7]">
                        {ch.issuerName}
                      </div>
                      <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        {ch.direction === 'receivable'
                          ? isFa
                            ? 'چک دریافتنی'
                            : 'Receivable'
                          : isFa
                            ? 'چک پرداختنی'
                            : 'Payable'}
                        {ch.partyName ? ` · ${ch.partyName}` : ''}
                        {isIran && ch.sayadId ? ` · ${ch.sayadId}` : ''}
                      </div>
                    </div>
                    <div className="text-end shrink-0 tabular-nums">
                      <div className="text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {formatMoney(ch.amountUsd, currency, locale)}
                      </div>
                      <div
                        className={`text-[11.5px] font-medium mt-0.5 ${checkStatusColor(ch.status)}`}
                      >
                        {checkStatusLabel(ch.status, isFa)}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                    <div className="text-[11.5px] tabular-nums">
                      <span
                        className={`font-medium ${
                          ch.isOverdue
                            ? 'text-rose-700 dark:text-rose-400'
                            : ch.isDueSoon
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-[#424245] dark:text-[#d1d1d6]'
                        }`}
                      >
                        {formatDate(ch.dueDate, calendar, locale)}
                      </span>
                      {(ch.status === 'registered' || ch.status === 'in_bank') && (
                        <span className="ms-1.5 text-[#86868b] dark:text-[#8e8e93]">
                          ·{' '}
                          {ch.isOverdue
                            ? isFa
                              ? `${formatNumber(Math.abs(ch.daysUntilDue), locale)} روز تأخیر`
                              : `${Math.abs(ch.daysUntilDue)}d overdue`
                            : ch.daysUntilDue === 0
                              ? isFa
                                ? 'سررسید امروز'
                                : 'Due today'
                              : isFa
                                ? `${formatNumber(ch.daysUntilDue, locale)} روز مانده`
                                : `In ${ch.daysUntilDue}d`}
                        </span>
                      )}
                    </div>

                    {canPay && !isFinal ? (
                      <div className="inline-flex items-center gap-1.5 flex-wrap">
                        {ch.direction === 'receivable' && ch.status === 'registered' && (
                          <button
                            type="button"
                            disabled={busyId === ch.id}
                            onClick={() => void handleTransition(ch.id, 'in_bank')}
                            className="px-2.5 py-1 text-[11.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] rounded-full dark:text-[#f5f5f7] dark:bg-[#2c2c2e]"
                          >
                            {isFa ? 'واگذاری' : 'Deposit'}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyId === ch.id}
                          onClick={() => void handleTransition(ch.id, 'cleared')}
                          className="px-2.5 py-1 text-[11.5px] font-medium text-white bg-emerald-700 rounded-full inline-flex items-center gap-1"
                        >
                          <Check className="w-3 h-3" />
                          <span>{isFa ? 'پاس شد' : 'Clear'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === ch.id}
                          onClick={() => void handleTransition(ch.id, 'bounced')}
                          className="px-2.5 py-1 text-[11.5px] font-medium text-rose-700 bg-rose-50 rounded-full dark:text-rose-400 dark:bg-rose-500/15"
                        >
                          {isFa ? 'برگشتی' : 'Bounce'}
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11.5px] text-[#86868b] tabular-nums dark:text-[#8e8e93]">
                        {ch.clearedAt ? formatDate(ch.clearedAt, calendar, locale) : '—'}
                      </span>
                    )}
                  </div>
                </div>
              );
            }}
            renderDesktopTable={() => (
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="border-b border-[#e5e5ea] text-[#6e6e73] text-[12px] bg-[#fbfbfd] dark:border-[#2c2c2e] dark:text-[#a1a1a6] dark:bg-[#161618]">
                      <th className="py-2.5 px-4 text-start font-medium">
                        {isFa ? 'شماره چک / صیادی' : 'Check # / Ref'}
                      </th>
                      <th className="py-2.5 px-4 text-start font-medium">
                        {isFa ? 'نوع و طرف حساب' : 'Type & Issuer'}
                      </th>
                      <th className="py-2.5 px-4 text-start font-medium">
                        {isFa ? 'سررسید' : 'Due Date'}
                      </th>
                      <th className="py-2.5 px-4 text-end font-medium">
                        {isFa ? 'مبلغ' : 'Amount'}
                      </th>
                      <th className="py-2.5 px-4 text-start font-medium">
                        {isFa ? 'وضعیت' : 'Status'}
                      </th>
                      <th className="py-2.5 px-4 text-end font-medium">
                        {isFa ? 'عملیات' : 'Actions'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                    {filteredChecks.map((ch) => {
                      const isFinal = ch.status === 'cleared' || ch.status === 'cancelled';
                      return (
                        <tr key={ch.id} className="hover:bg-[#fbfbfd] dark:hover:bg-[#242426]">
                          <td className="py-3 px-4 whitespace-nowrap tabular-nums">
                            <div className="font-mono font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                              {ch.checkNumber}
                            </div>
                            <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                              {ch.bankName}
                              {isIran && ch.sayadId
                                ? isFa
                                  ? ` · صیاد ${ch.sayadId}`
                                  : ` · Sayad ${ch.sayadId}`
                                : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="text-[#1d1d1f] font-medium dark:text-[#f5f5f7]">
                              {ch.issuerName}
                            </div>
                            <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                              {ch.direction === 'receivable'
                                ? isFa
                                  ? 'چک دریافتنی'
                                  : 'Receivable'
                                : isFa
                                  ? 'چک پرداختنی'
                                  : 'Payable'}
                              {ch.partyName ? ` · ${ch.partyName}` : ''}
                              {ch.invoiceNumber ? ` · ${ch.invoiceNumber}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap tabular-nums">
                            <div
                              className={`font-medium ${
                                ch.isOverdue
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : ch.isDueSoon
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-[#1d1d1f] dark:text-[#f5f5f7]'
                              }`}
                            >
                              {formatDate(ch.dueDate, calendar, locale)}
                            </div>
                            {(ch.status === 'registered' || ch.status === 'in_bank') && (
                              <div className="text-[11.5px] text-[#86868b] dark:text-[#8e8e93]">
                                {ch.isOverdue
                                  ? isFa
                                    ? `${formatNumber(Math.abs(ch.daysUntilDue), locale)} روز تأخیر`
                                    : `${Math.abs(ch.daysUntilDue)}d overdue`
                                  : ch.daysUntilDue === 0
                                    ? isFa
                                      ? 'سررسید امروز'
                                      : 'Due today'
                                    : isFa
                                      ? `${formatNumber(ch.daysUntilDue, locale)} روز مانده`
                                      : `In ${ch.daysUntilDue}d`}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-end whitespace-nowrap font-semibold text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                            {formatMoney(ch.amountUsd, currency, locale)}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`text-[12.5px] font-medium ${checkStatusColor(ch.status)}`}
                            >
                              {checkStatusLabel(ch.status, isFa)}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-end whitespace-nowrap">
                            {canPay && !isFinal ? (
                              <div className="inline-flex items-center gap-1.5">
                                {ch.direction === 'receivable' && ch.status === 'registered' && (
                                  <button
                                    type="button"
                                    disabled={busyId === ch.id}
                                    onClick={() => void handleTransition(ch.id, 'in_bank')}
                                    className="px-2.5 py-1 text-[11.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e5e5ea] dark:hover:bg-[#3a3a3c] rounded-full transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]"
                                  >
                                    {isFa ? 'واگذاری به بانک' : 'Deposit'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={busyId === ch.id}
                                  onClick={() => void handleTransition(ch.id, 'cleared')}
                                  className="px-2.5 py-1 text-[11.5px] font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-full inline-flex items-center gap-1 transition-colors"
                                >
                                  <Check className="w-3 h-3" />
                                  <span>{isFa ? 'پاس شد' : 'Clear'}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === ch.id}
                                  onClick={() => void handleTransition(ch.id, 'bounced')}
                                  className="px-2.5 py-1 text-[11.5px] font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-full transition-colors dark:text-rose-400 dark:bg-rose-500/15 dark:hover:bg-rose-500/25"
                                >
                                  {isFa ? 'برگشتی' : 'Bounce'}
                                </button>
                              </div>
                            ) : (
                              <span className="text-[11.5px] text-[#86868b] dark:text-[#8e8e93]">
                                {ch.clearedAt
                                  ? formatDate(ch.clearedAt, calendar, locale)
                                  : '—'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          />
        </div>
      </div>

      {/* Modal: Register Check */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/35 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleCreateCheck(e)}
            className="bg-white rounded-[20px] border border-[#d2d2d7] w-full max-w-xl p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {isFa ? 'ثبت چک دریافتنی یا پرداختنی' : 'Register Check'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 bg-[#f5f5f7] rounded-[12px] dark:bg-[#2c2c2e]">
              {(
                [
                  ['receivable', isFa ? 'چک دریافتنی (از مشتری)' : 'Receivable Check'],
                  ['payable', isFa ? 'چک پرداختنی (به تامین‌کننده)' : 'Payable Check'],
                ] as const
              ).map(([dir, label]) => (
                <button
                  key={dir}
                  type="button"
                  onClick={() => setDirection(dir)}
                  className={`py-2 text-[12.5px] font-medium rounded-[9px] transition-colors ${
                    direction === dir
                      ? 'bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                      : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa ? 'شماره سریال چک *' : 'Check Number *'}
                </label>
                <input
                  required
                  value={checkNumber}
                  onChange={(e) => setCheckNumber(e.target.value)}
                  placeholder="482910"
                  className={`${INPUT_CLASS} font-mono`}
                />
              </div>

              {isIran && (
                <div>
                  <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                    {isFa ? 'شناسه ۱۶ رقمی صیادی' : 'Sayad 16-Digit ID'}
                  </label>
                  <input
                    value={sayadId}
                    onChange={(e) => setSayadId(e.target.value)}
                    placeholder="1234567890123456"
                    maxLength={16}
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </div>
              )}

              <div>
                <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa ? 'نام بانک *' : 'Bank Name *'}
                </label>
                <input
                  required
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder={isFa ? 'بانک ملت / پاسارگاد' : 'Bank name'}
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa ? 'نام صادرکننده / ذینفع *' : 'Issuer / Payee Name *'}
                </label>
                <input
                  required
                  value={issuerName}
                  onChange={(e) => setIssuerName(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa ? `مبلغ چک (${currency}) *` : `Amount (${currency}) *`}
                </label>
                <input
                  required
                  type="number"
                  min="0.01"
                  step="any"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className={`${INPUT_CLASS} tabular-nums`}
                />
              </div>

              <div>
                <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa ? 'تاریخ سررسید *' : 'Due Date *'}
                </label>
                <DatePicker value={dueDate} onChange={setDueDate} />
              </div>

              <div>
                <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa ? 'حساب بانکی هدف برای وصول / پاس' : 'Settlement Bank Account'}
                </label>
                <select
                  value={treasuryAccountId}
                  onChange={(e) => setTreasuryAccountId(e.target.value)}
                  className={INPUT_CLASS}
                >
                  {activeBankAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa ? 'طرف حساب (اختیاری)' : 'Customer / Vendor'}
                </label>
                <select
                  value={partyId}
                  onChange={(e) => setPartyId(e.target.value)}
                  className={INPUT_CLASS}
                >
                  <option value="">{isFa ? '— بدون انتخاب —' : '— None —'}</option>
                  {state.parties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {pickText(p.name, locale)}
                    </option>
                  ))}
                </select>
              </div>

              {direction === 'receivable' && (
                <div className="sm:col-span-2">
                  <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                    {isFa
                      ? 'اتصال به فاکتور (با پاس شدن چک، فاکتور خودکار تسویه می‌شود)'
                      : 'Link to Invoice (auto-settles when check clears)'}
                  </label>
                  <select
                    value={invoiceId}
                    onChange={(e) => setInvoiceId(e.target.value)}
                    className={INPUT_CLASS}
                  >
                    <option value="">{isFa ? '— بدون اتصال به فاکتور —' : '— None —'}</option>
                    {state.invoices
                      .filter((i) => i.status !== 'paid' && i.status !== 'credited')
                      .map((inv) => (
                        <option key={inv.id} value={inv.id}>
                          {inv.number} ({formatMoney(inv.totalUsd, currency, locale)})
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div className="sm:col-span-2">
                <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa ? 'توضیحات / شعبه' : 'Notes / Branch'}
                </label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={isFa ? 'شعبه، توضیحات یا یادداشت پیگیری...' : 'Optional notes...'}
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-[12.5px] font-medium text-[#424245] bg-[#f5f5f7] rounded-full dark:text-[#d1d1d6] dark:bg-[#2c2c2e]"
              >
                {isFa ? 'انصراف' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 text-[12.5px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full disabled:opacity-60"
              >
                {submitting
                  ? isFa
                    ? 'در حال ثبت...'
                    : 'Registering...'
                  : isFa
                    ? 'ثبت چک'
                    : 'Register Check'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
