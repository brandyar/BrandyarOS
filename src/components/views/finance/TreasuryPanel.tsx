import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  Loader2,
  Plus,
  X,
} from 'lucide-react';
import {
  apiCreateTreasuryAccount,
  apiGetTreasuryOverview,
  apiRecordTreasuryTransaction,
  apiToggleTreasuryReconcile,
  apiUpdateTreasuryAccount,
  type TreasuryAccountKind,
  type TreasuryOverview,
  type TreasuryTxDirection,
} from '../../../lib/api';
import {
  currencyInputToUsd,
  formatDate,
  formatMoney,
  formatMoneyAtRate,
  formatNumber,
  pickText,
} from '../../../lib/format';
import { useWorkspace } from '../../../store/useWorkspaceStore';
import type { CurrencyCode } from '../../../types/os';
import { DatePicker } from '../../ui/DatePicker';
import { CollapsibleFilterBar } from '../../ui/CollapsibleFilterBar';
import { ResponsiveDataView } from '../../ui/ResponsiveDataView';

const TREASURY_CURRENCIES: CurrencyCode[] = [
  'USD',
  'EUR',
  'GBP',
  'AED',
  'SAR',
  'TRY',
  'CAD',
  'AUD',
  'IRT',
];

const INPUT_CLASS =
  'w-full px-3.5 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] focus:outline-none focus:bg-white focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]';

function kindLabel(kind: TreasuryAccountKind, isFa: boolean): string {
  switch (kind) {
    case 'bank':
      return isFa ? 'حساب بانکی' : 'Bank Account';
    case 'cash':
      return isFa ? 'صندوق نقدی' : 'Cash Box';
    case 'pos':
      return isFa ? 'کارتخوان (POS)' : 'POS Terminal';
    case 'petty_cash':
      return isFa ? 'تنخواه گردان' : 'Petty Cash';
  }
}

export function TreasuryPanel() {
  const { state, authToken, hasPermission } = useWorkspace();
  const { locale, calendar, currency } = state.config;
  const isFa = locale === 'fa';
  const canPay = hasPermission('finance:pay');

  const [data, setData] = useState<TreasuryOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [txFilter, setTxFilter] = useState<
    'all' | 'inflow' | 'outflow' | 'transfer' | 'unreconciled'
  >('all');
  const [txAccountFilter, setTxAccountFilter] = useState<string>('all');
  const [txSearch, setTxSearch] = useState('');

  // Create account modal
  const [accModalOpen, setAccModalOpen] = useState(false);
  const [accName, setAccName] = useState('');
  const [accKind, setAccKind] = useState<TreasuryAccountKind>('bank');
  const [accCurrency, setAccCurrency] = useState<CurrencyCode>(currency);
  const [accBankName, setAccBankName] = useState('');
  const [accNumber, setAccNumber] = useState('');
  const [accIban, setAccIban] = useState('');
  const [accCard, setAccCard] = useState('');
  const [accOpening, setAccOpening] = useState('');
  const [accNotes, setAccNotes] = useState('');
  const [submittingAcc, setSubmittingAcc] = useState(false);

  // Record transaction modal
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txDirection, setTxDirection] = useState<TreasuryTxDirection>('inflow');
  const [txAccountId, setTxAccountId] = useState('');
  const [txCounterpartId, setTxCounterpartId] = useState('');
  const [txAmount, setTxAmount] = useState('');
  const [txFxRate, setTxFxRate] = useState('');
  const [txReference, setTxReference] = useState('');
  const [txDescription, setTxDescription] = useState('');
  const [txPartyId, setTxPartyId] = useState('');
  const [txDate, setTxDate] = useState(new Date().toISOString().slice(0, 10));
  const [submittingTx, setSubmittingTx] = useState(false);

  const loadOverview = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError(null);
    try {
      const overview = await apiGetTreasuryOverview(authToken);
      setData(overview);
      if (!txAccountId && overview.accounts.length > 0) {
        const activeFirst =
          overview.accounts.find((a) => a.status === 'active') ||
          overview.accounts[0];
        setTxAccountId(activeFirst.id);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isFa
            ? 'خطا در بارگذاری اطلاعات خزانه‌داری'
            : 'Failed to load treasury overview',
      );
    } finally {
      setLoading(false);
    }
  }, [authToken, isFa, txAccountId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const activeAccounts = useMemo(
    () => (data?.accounts ?? []).filter((a) => a.status === 'active'),
    [data],
  );

  const selectedSourceAccount = useMemo(
    () => activeAccounts.find((a) => a.id === txAccountId) ?? null,
    [activeAccounts, txAccountId],
  );
  const selectedTargetAccount = useMemo(
    () => activeAccounts.find((a) => a.id === txCounterpartId) ?? null,
    [activeAccounts, txCounterpartId],
  );
  const sourceAccCurrency: CurrencyCode =
    (selectedSourceAccount?.currency as CurrencyCode) || currency;
  const targetAccCurrency: CurrencyCode =
    (selectedTargetAccount?.currency as CurrencyCode) || currency;
  const isCrossCurrencyTransfer =
    txDirection === 'transfer' &&
    Boolean(selectedSourceAccount && selectedTargetAccount) &&
    sourceAccCurrency !== targetAccCurrency;

  const bookCrossRate = useMemo(() => {
    if (!isCrossCurrencyTransfer) return 1;
    const fxMap = (state.config.fxRates ?? {}) as Partial<Record<CurrencyCode, number>>;
    const srcRate = fxMap[sourceAccCurrency] ?? 1;
    const dstRate = fxMap[targetAccCurrency] ?? 1;
    return srcRate > 0 ? Number((dstRate / srcRate).toFixed(4)) : 1;
  }, [
    isCrossCurrencyTransfer,
    sourceAccCurrency,
    state.config.fxRates,
    targetAccCurrency,
  ]);

  useEffect(() => {
    if (isCrossCurrencyTransfer) {
      setTxFxRate(String(bookCrossRate));
    } else {
      setTxFxRate('');
    }
  }, [isCrossCurrencyTransfer, bookCrossRate]);

  const filteredTransactions = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    return (data?.transactions ?? []).filter((tx) => {
      if (txAccountFilter !== 'all' && tx.treasuryAccountId !== txAccountFilter) {
        return false;
      }
      if (txFilter === 'unreconciled' && tx.reconciled) return false;
      if (
        txFilter !== 'all' &&
        txFilter !== 'unreconciled' &&
        tx.direction !== txFilter
      ) {
        return false;
      }
      if (q) {
        const hay = `${tx.description} ${tx.reference} ${tx.treasuryAccountName} ${tx.partyName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, txAccountFilter, txFilter, txSearch]);

  const handleCreateAccount = async (e: FormEvent) => {
    e.preventDefault();
    if (!authToken || !accName.trim()) return;
    setSubmittingAcc(true);
    setError(null);
    try {
      const openingNum = Number(accOpening || 0);
      const openingBalanceUsd =
        Number.isFinite(openingNum) && openingNum > 0
          ? currencyInputToUsd(openingNum, accCurrency)
          : 0;
      const updated = await apiCreateTreasuryAccount(authToken, {
        name: accName.trim(),
        kind: accKind,
        bankName: accBankName.trim() || undefined,
        accountNumber: accNumber.trim() || undefined,
        iban: accIban.trim() || undefined,
        cardNumber: accCard.trim() || undefined,
        openingBalanceUsd,
        currency: accCurrency,
        notes: accNotes.trim() || undefined,
      });
      setData(updated);
      setAccModalOpen(false);
      setAccName('');
      setAccCurrency(currency);
      setAccBankName('');
      setAccNumber('');
      setAccIban('');
      setAccCard('');
      setAccOpening('');
      setAccNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create account.');
    } finally {
      setSubmittingAcc(false);
    }
  };

  const handleAccountCurrencyChange = async (
    accountId: string,
    nextCur: CurrencyCode,
  ) => {
    if (!authToken || !canPay) return;
    setBusyId(accountId);
    try {
      const updated = await apiUpdateTreasuryAccount(authToken, accountId, {
        currency: nextCur,
      });
      setData(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to change currency.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRecordTransaction = async (e: FormEvent) => {
    e.preventDefault();
    if (!authToken || !txAccountId || !txDescription.trim()) return;
    const amtNum = Number(txAmount);
    if (!Number.isFinite(amtNum) || amtNum <= 0) return;

    const parsedFxRate = isCrossCurrencyTransfer ? Number(txFxRate) : undefined;
    setSubmittingTx(true);
    setError(null);
    try {
      const updated = await apiRecordTreasuryTransaction(authToken, {
        treasuryAccountId: txAccountId,
        counterpartAccountId:
          txDirection === 'transfer' ? txCounterpartId || null : null,
        direction: txDirection,
        amountUsd: currencyInputToUsd(amtNum, sourceAccCurrency),
        fxRate:
          parsedFxRate && Number.isFinite(parsedFxRate) && parsedFxRate > 0
            ? parsedFxRate
            : undefined,
        reference: txReference.trim() || undefined,
        description: txDescription.trim(),
        partyId: txPartyId || null,
        txDate: txDate || undefined,
      });
      setData(updated);
      setTxModalOpen(false);
      setTxAmount('');
      setTxFxRate('');
      setTxReference('');
      setTxDescription('');
      setTxPartyId('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to record transaction.',
      );
    } finally {
      setSubmittingTx(false);
    }
  };

  const handleToggleReconcile = async (txId: string) => {
    if (!authToken || !canPay) return;
    setBusyId(txId);
    try {
      const updated = await apiToggleTreasuryReconcile(authToken, txId);
      setData(updated);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update reconciliation.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleArchiveToggle = async (
    accountId: string,
    currentStatus: 'active' | 'archived',
  ) => {
    if (!authToken || !canPay) return;
    setBusyId(accountId);
    try {
      const updated = await apiUpdateTreasuryAccount(authToken, accountId, {
        status: currentStatus === 'active' ? 'archived' : 'active',
      });
      setData(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update account.');
    } finally {
      setBusyId(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-12 flex items-center justify-center gap-2.5 text-[13.5px] text-[#6e6e73] dark:bg-[#1c1c1e] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>{isFa ? 'در حال بارگذاری خزانه‌داری...' : 'Loading treasury...'}</span>
      </div>
    );
  }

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

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-4 sm:p-5 space-y-1 sm:space-y-1.5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="text-[11.5px] sm:text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
            {isFa ? 'مجموع نقدینگی خزانه' : 'Total Cash & Bank Liquidity'}
          </div>
          <div className="font-display text-[17px] sm:text-[22px] font-semibold text-[#1d1d1f] tabular-nums truncate dark:text-[#f5f5f7]">
            {formatMoney(data?.summary.totalLiquidityUsd ?? 0, currency, locale)}
          </div>
          <div className="text-[11.5px] sm:text-[12px] text-[#86868b] tabular-nums dark:text-[#8e8e93]">
            {isFa
              ? `${formatNumber(data?.summary.activeAccountsCount ?? 0, locale)} حساب و صندوق فعال`
              : `${data?.summary.activeAccountsCount ?? 0} active accounts`}
            {data?.summary.currencyBreakdown &&
              data.summary.currencyBreakdown.length > 1 && (
                <span className="ms-1.5 font-mono text-[11px] text-[#0071e3] dark:text-[#2997ff]">
                  ·{' '}
                  {data.summary.currencyBreakdown
                    .map((b) => b.currency)
                    .join(' / ')}
                </span>
              )}
          </div>
        </div>

        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-4 sm:p-5 space-y-1 sm:space-y-1.5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="text-[11.5px] sm:text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
            {isFa ? 'مجموع واریزی‌های ثبت‌شده' : 'Recorded Inflows'}
          </div>
          <div className="font-display text-[17px] sm:text-[22px] font-semibold text-emerald-700 tabular-nums truncate dark:text-emerald-400">
            {formatMoney(data?.summary.totalInflowUsd ?? 0, currency, locale)}
          </div>
          <div className="text-[11.5px] sm:text-[12px] text-[#86868b] dark:text-[#8e8e93]">
            {isFa ? 'واریز نقدی، بانکی و وصول چک' : 'Bank, cash & cleared checks'}
          </div>
        </div>

        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-4 sm:p-5 space-y-1 sm:space-y-1.5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="text-[11.5px] sm:text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
            {isFa ? 'مجموع برداشت‌ها و پرداخت‌ها' : 'Recorded Outflows'}
          </div>
          <div className="font-display text-[17px] sm:text-[22px] font-semibold text-[#1d1d1f] tabular-nums truncate dark:text-[#f5f5f7]">
            {formatMoney(data?.summary.totalOutflowUsd ?? 0, currency, locale)}
          </div>
          <div className="text-[11.5px] sm:text-[12px] text-[#86868b] dark:text-[#8e8e93]">
            {isFa ? 'پرداخت هزینه، تامین‌کننده و چک' : 'Expenses, vendors & checks'}
          </div>
        </div>

        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-4 sm:p-5 space-y-1 sm:space-y-1.5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="text-[11.5px] sm:text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
            {isFa ? 'تراکنش‌های در انتظار تطبیق' : 'Pending Reconciliation'}
          </div>
          <div className="font-display text-[17px] sm:text-[22px] font-semibold text-amber-700 tabular-nums dark:text-amber-400">
            {formatNumber(data?.summary.unreconciledCount ?? 0, locale)}
          </div>
          <div className="text-[11.5px] sm:text-[12px] text-[#86868b] dark:text-[#8e8e93]">
            {isFa ? 'نیازمند بررسی با صورت‌حساب بانکی' : 'Match against bank statements'}
          </div>
        </div>
      </div>

      {/* Treasury Accounts Section */}
      <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
        <div className="px-5 py-4 border-b border-[#e5e5ea] flex flex-wrap items-center justify-between gap-3 dark:border-[#2c2c2e]">
          <div>
            <h3 className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {isFa ? 'حساب‌های بانکی، صندوق‌ها و کارتخوان‌ها' : 'Bank Accounts, Cash Boxes & POS'}
            </h3>
            <p className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
              {isFa
                ? 'مانده لحظه‌ای هر حساب پس از هر واریز، برداشت، انتقال یا پاس شدن چک به‌روزرسانی می‌شود.'
                : 'Live balances update atomically with every inflow, outflow, transfer, and cleared check.'}
            </p>
          </div>
          {canPay && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setAccModalOpen(true)}
                className="px-3.5 py-2 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isFa ? 'حساب جدید' : 'New Account'}</span>
              </button>
              <button
                type="button"
                onClick={() => setTxModalOpen(true)}
                className="px-4 py-2 text-[12.5px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>{isFa ? 'تراکنش جدید' : 'New Entry'}</span>
              </button>
            </div>
          )}
        </div>

        <div className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
          {(data?.accounts ?? []).map((acc) => (
            <div
              key={acc.id}
              className={`px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#fbfbfd] transition-colors dark:hover:bg-[#242426] ${
                acc.status === 'archived' ? 'opacity-60' : ''
              }`}
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  <span>{acc.name}</span>
                  <span className="text-[12px] font-normal text-[#6e6e73] dark:text-[#a1a1a6]">
                    · {kindLabel(acc.kind, isFa)}
                  </span>
                  {acc.isDefault && (
                    <span className="text-[11.5px] font-medium text-[#0071e3] dark:text-[#2997ff]">
                      · {isFa ? 'پیش‌فرض' : 'Default'}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                  {acc.bankName && <span>{acc.bankName}</span>}
                  {acc.accountNumber && (
                    <span className="font-mono">
                      {isFa ? 'حساب:' : 'Acc:'} {acc.accountNumber}
                    </span>
                  )}
                  {acc.iban && <span className="font-mono">{acc.iban}</span>}
                  {acc.cardNumber && (
                    <span className="font-mono">
                      {isFa ? 'کارت:' : 'Card:'} {acc.cardNumber}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
                {canPay && (
                  <select
                    aria-label={isFa ? 'ارز حساب' : 'Account Currency'}
                    disabled={busyId === acc.id}
                    value={acc.currency || currency}
                    onChange={(e) =>
                      void handleAccountCurrencyChange(
                        acc.id,
                        e.target.value as CurrencyCode,
                      )
                    }
                    className="px-2.5 py-1 text-[11.5px] font-mono bg-[#f5f5f7] border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e] dark:border-[#38383a] dark:text-[#f5f5f7]"
                  >
                    {TREASURY_CURRENCIES.map((cur) => (
                      <option key={cur} value={cur}>
                        {cur}
                      </option>
                    ))}
                  </select>
                )}
                <div className="text-end">
                  <div className="text-[15px] font-semibold text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                    {formatMoneyAtRate(
                      acc.currentBalanceUsd,
                      (acc.currency as CurrencyCode) || currency,
                      locale,
                    )}
                  </div>
                  {acc.currency && acc.currency !== currency && (
                    <div className="text-[11px] text-[#0071e3] tabular-nums dark:text-[#2997ff]">
                      ≈ {formatMoney(acc.currentBalanceUsd, currency, locale)}
                    </div>
                  )}
                  <div className="text-[11.5px] text-[#86868b] font-mono dark:text-[#8e8e93]">
                    {isFa ? 'سرفصل' : 'GL'} {acc.ledgerAccountCode} · {acc.currency}
                  </div>
                </div>
                {canPay && !acc.isDefault && (
                  <button
                    type="button"
                    disabled={busyId === acc.id}
                    onClick={() => void handleArchiveToggle(acc.id, acc.status)}
                    className="text-[12px] text-[#6e6e73] hover:text-[#1d1d1f] transition-colors whitespace-nowrap dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                  >
                    {acc.status === 'active'
                      ? isFa
                        ? 'بایگانی'
                        : 'Archive'
                      : isFa
                        ? 'فعال‌سازی'
                        : 'Restore'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Treasury Ledger & Reconciliation Table */}
      <div className="space-y-3">
        <CollapsibleFilterBar
          locale={locale}
          searchValue={txSearch}
          onSearchChange={setTxSearch}
          searchPlaceholder={
            isFa ? 'جستجو در شرح یا شماره پیگیری...' : 'Search description or ref...'
          }
          activeFilterCount={
            (txFilter !== 'all' ? 1 : 0) + (txAccountFilter !== 'all' ? 1 : 0)
          }
          onResetFilters={() => {
            setTxFilter('all');
            setTxAccountFilter('all');
            setTxSearch('');
          }}
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex p-1 bg-[#f5f5f7] rounded-[10px] overflow-x-auto no-scrollbar max-w-full dark:bg-[#2c2c2e]">
              {(
                [
                  ['all', isFa ? 'همه' : 'All'],
                  ['inflow', isFa ? 'واریز' : 'Inflow'],
                  ['outflow', isFa ? 'برداشت' : 'Outflow'],
                  ['transfer', isFa ? 'انتقال' : 'Transfer'],
                  ['unreconciled', isFa ? 'تطبیق‌نشده' : 'Unreconciled'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTxFilter(key)}
                  className={`px-3 py-1 text-[12px] font-medium rounded-[8px] transition-colors whitespace-nowrap shrink-0 ${
                    txFilter === key
                      ? 'bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                      : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <select
              value={txAccountFilter}
              onChange={(e) => setTxAccountFilter(e.target.value)}
              className="px-3 py-1.5 text-[12.5px] bg-white border border-[#d2d2d7] rounded-[10px] text-[#1d1d1f] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
            >
              <option value="all">{isFa ? 'همه حساب‌ها' : 'All accounts'}</option>
              {(data?.accounts ?? []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
        </CollapsibleFilterBar>

        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <ResponsiveDataView
            items={filteredTransactions}
            keyExtractor={(tx) => tx.id}
            mobileListClassName="p-3 space-y-2.5 bg-[#fbfbfd]/50 dark:bg-[#161618]"
            emptyState={
              <div className="p-10 text-center space-y-3">
                <p className="text-[13.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  {isFa
                    ? 'هنوز تراکنشی مطابق این فیلتر در خزانه‌داری ثبت نشده است.'
                    : 'No treasury transactions recorded yet.'}
                </p>
                {canPay && (
                  <button
                    type="button"
                    onClick={() => setTxModalOpen(true)}
                    className="px-4 py-2 text-[12.5px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isFa ? 'ثبت تراکنش' : 'New Entry'}</span>
                  </button>
                )}
              </div>
            }
            renderMobileCard={(tx) => (
              <div className="bg-white border border-[#d2d2d7]/70 rounded-[14px] p-3.5 space-y-2.5 dark:bg-[#1c1c1e] dark:border-[#38383a]/80">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-medium text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                      {tx.description}
                    </div>
                    <div className="text-[11.5px] text-[#6e6e73] mt-0.5 tabular-nums dark:text-[#a1a1a6]">
                      {formatDate(tx.txDate, calendar, locale)}
                      {tx.reference ? ` · ${tx.reference}` : ''}
                    </div>
                  </div>
                  <div className="text-end shrink-0 tabular-nums">
                    <span
                      className={`inline-flex items-center gap-1 text-[13.5px] font-semibold ${
                        tx.direction === 'inflow'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : tx.direction === 'outflow'
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-[#1d1d1f] dark:text-[#f5f5f7]'
                      }`}
                    >
                      {tx.direction === 'inflow' ? (
                        <ArrowDownLeft className="w-3.5 h-3.5" />
                      ) : tx.direction === 'outflow' ? (
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      ) : (
                        <ArrowLeftRight className="w-3.5 h-3.5" />
                      )}
                      {formatMoneyAtRate(
                        tx.amountUsd,
                        ((tx.sourceCurrency as CurrencyCode) || currency) as CurrencyCode,
                        locale,
                      )}
                    </span>
                    {tx.direction === 'transfer' &&
                      tx.sourceCurrency &&
                      tx.targetCurrency &&
                      tx.sourceCurrency !== tx.targetCurrency &&
                      tx.targetAmountUsd !== null &&
                      tx.targetAmountUsd !== undefined && (
                        <div className="text-[11px] font-mono text-[#0071e3] dark:text-[#2997ff]">
                          →{' '}
                          {formatMoneyAtRate(
                            tx.targetAmountUsd,
                            tx.targetCurrency as CurrencyCode,
                            locale,
                          )}
                        </div>
                      )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                  <div className="min-w-0 text-[11.5px] text-[#6e6e73] truncate dark:text-[#a1a1a6]">
                    <span className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {tx.treasuryAccountName}
                    </span>
                    {tx.counterpartAccountName && ` → ${tx.counterpartAccountName}`}
                    {tx.partyName ? ` · ${tx.partyName}` : ''}
                  </div>
                  <button
                    type="button"
                    disabled={!canPay || busyId === tx.id}
                    onClick={() => void handleToggleReconcile(tx.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11.5px] font-medium rounded-full transition-colors shrink-0 ${
                      tx.reconciled
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                        : 'bg-[#f5f5f7] text-[#424245] border border-[#d2d2d7] dark:bg-[#2c2c2e] dark:text-[#d1d1d6] dark:border-[#38383a]'
                    }`}
                  >
                    <Check className="w-3 h-3" />
                    <span>
                      {tx.reconciled
                        ? isFa
                          ? 'تطبیق‌شده'
                          : 'Reconciled'
                        : isFa
                          ? 'تأیید تطبیق'
                          : 'Reconcile'}
                    </span>
                  </button>
                </div>
              </div>
            )}
            renderDesktopTable={() => (
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="border-b border-[#e5e5ea] text-[#6e6e73] text-[12px] bg-[#fbfbfd] dark:border-[#2c2c2e] dark:text-[#a1a1a6] dark:bg-[#161618]">
                      <th className="py-2.5 px-4 text-start font-medium">
                        {isFa ? 'تاریخ / سند' : 'Date / Ref'}
                      </th>
                      <th className="py-2.5 px-4 text-start font-medium">
                        {isFa ? 'حساب خزانه' : 'Account'}
                      </th>
                      <th className="py-2.5 px-4 text-start font-medium">
                        {isFa ? 'شرح و طرف حساب' : 'Description & Party'}
                      </th>
                      <th className="py-2.5 px-4 text-end font-medium">
                        {isFa ? 'مبلغ' : 'Amount'}
                      </th>
                      <th className="py-2.5 px-4 text-end font-medium">
                        {isFa ? 'تطبیق بانکی' : 'Reconciliation'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                    {filteredTransactions.map((tx) => (
                      <tr key={tx.id} className="hover:bg-[#fbfbfd] dark:hover:bg-[#242426]">
                        <td className="py-3 px-4 whitespace-nowrap tabular-nums">
                          <div className="text-[#1d1d1f] font-medium dark:text-[#f5f5f7]">
                            {formatDate(tx.txDate, calendar, locale)}
                          </div>
                          <div className="text-[11.5px] text-[#86868b] font-mono dark:text-[#8e8e93]">
                            {tx.reference}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-[#1d1d1f] font-medium dark:text-[#f5f5f7]">
                            {tx.treasuryAccountName}
                          </div>
                          {tx.counterpartAccountName && (
                            <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                              → {tx.counterpartAccountName}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 max-w-md">
                          <div className="text-[#1d1d1f] truncate dark:text-[#f5f5f7]">{tx.description}</div>
                          <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                            {[tx.partyName, tx.invoiceNumber, tx.createdByName]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-end whitespace-nowrap tabular-nums">
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              tx.direction === 'inflow'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : tx.direction === 'outflow'
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : 'text-[#1d1d1f] dark:text-[#f5f5f7]'
                            }`}
                          >
                            {tx.direction === 'inflow' ? (
                              <ArrowDownLeft className="w-3.5 h-3.5" />
                            ) : tx.direction === 'outflow' ? (
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            ) : (
                              <ArrowLeftRight className="w-3.5 h-3.5" />
                            )}
                            {formatMoneyAtRate(
                              tx.amountUsd,
                              ((tx.sourceCurrency as CurrencyCode) || currency) as CurrencyCode,
                              locale,
                            )}
                          </span>
                          {tx.direction === 'transfer' &&
                            tx.sourceCurrency &&
                            tx.targetCurrency &&
                            tx.sourceCurrency !== tx.targetCurrency &&
                            tx.targetAmountUsd !== null &&
                            tx.targetAmountUsd !== undefined && (
                              <div className="text-[11px] font-mono text-[#0071e3] dark:text-[#2997ff]">
                                →{' '}
                                {formatMoneyAtRate(
                                  tx.targetAmountUsd,
                                  tx.targetCurrency as CurrencyCode,
                                  locale,
                                )}{' '}
                                {tx.fxRate ? `(@ ${tx.fxRate})` : ''}
                              </div>
                            )}
                        </td>
                        <td className="py-3 px-4 text-end whitespace-nowrap">
                          <button
                            type="button"
                            disabled={!canPay || busyId === tx.id}
                            onClick={() => void handleToggleReconcile(tx.id)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1 text-[12px] font-medium rounded-full transition-colors ${
                              tx.reconciled
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                                : 'bg-[#f5f5f7] text-[#424245] border border-[#d2d2d7] hover:border-[#86868b] dark:bg-[#2c2c2e] dark:text-[#d1d1d6] dark:border-[#38383a] dark:hover:border-[#636366]'
                            }`}
                          >
                            <Check className="w-3 h-3" />
                            <span>
                              {tx.reconciled
                                ? isFa
                                  ? 'تطبیق‌شده'
                                  : 'Reconciled'
                                : isFa
                                  ? 'تأیید تطبیق'
                                  : 'Reconcile'}
                            </span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          />
        </div>
      </div>

      {/* Modal: New Treasury Account */}
      {accModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/35 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleCreateAccount(e)}
            className="bg-white rounded-[20px] border border-[#d2d2d7] w-full max-w-lg p-6 space-y-4 shadow-xl dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {isFa ? 'تعریف حساب بانکی، صندوق یا کارتخوان' : 'New Treasury Account'}
              </h3>
              <button
                type="button"
                onClick={() => setAccModalOpen(false)}
                className="p-1 text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa ? 'عنوان حساب / صندوق *' : 'Account Name *'}
                </label>
                <input
                  required
                  value={accName}
                  onChange={(e) => setAccName(e.target.value)}
                  placeholder={isFa ? 'مثلاً: حساب جاری بانک سامان' : 'e.g. Operating Checking'}
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa ? 'نوع حساب' : 'Account Type'}
                </label>
                <select
                  value={accKind}
                  onChange={(e) => setAccKind(e.target.value as TreasuryAccountKind)}
                  className={INPUT_CLASS}
                >
                  <option value="bank">{kindLabel('bank', isFa)}</option>
                  <option value="cash">{kindLabel('cash', isFa)}</option>
                  <option value="pos">{kindLabel('pos', isFa)}</option>
                  <option value="petty_cash">{kindLabel('petty_cash', isFa)}</option>
                </select>
              </div>

              <div>
                <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa ? 'ارز پایه حساب' : 'Account Currency'}
                </label>
                <select
                  value={accCurrency}
                  onChange={(e) => setAccCurrency(e.target.value as CurrencyCode)}
                  className={`${INPUT_CLASS} font-mono`}
                >
                  {TREASURY_CURRENCIES.map((cur) => (
                    <option key={cur} value={cur}>
                      {cur}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa
                    ? `موجودی اول دوره (${accCurrency})`
                    : `Opening Balance (${accCurrency})`}
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={accOpening}
                  onChange={(e) => setAccOpening(e.target.value)}
                  placeholder="0"
                  className={`${INPUT_CLASS} tabular-nums`}
                />
              </div>

              <div>
                <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa ? 'نام بانک (اختیاری)' : 'Bank Name'}
                </label>
                <input
                  value={accBankName}
                  onChange={(e) => setAccBankName(e.target.value)}
                  placeholder={isFa ? 'بانک ملت / سامان / ملی' : 'Bank name'}
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa ? 'شماره حساب / ترمینال' : 'Account / Terminal #'}
                </label>
                <input
                  value={accNumber}
                  onChange={(e) => setAccNumber(e.target.value)}
                  className={`${INPUT_CLASS} font-mono`}
                />
              </div>

              <div>
                <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa ? 'شماره شبا (IBAN)' : 'IBAN / Routing'}
                </label>
                <input
                  value={accIban}
                  onChange={(e) => setAccIban(e.target.value)}
                  placeholder="IR..."
                  className={`${INPUT_CLASS} font-mono`}
                />
              </div>

              <div>
                <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa ? 'شماره کارت' : 'Card Number'}
                </label>
                <input
                  value={accCard}
                  onChange={(e) => setAccCard(e.target.value)}
                  className={`${INPUT_CLASS} font-mono`}
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAccModalOpen(false)}
                className="px-4 py-2 text-[12.5px] font-medium text-[#424245] bg-[#f5f5f7] rounded-full dark:text-[#d1d1d6] dark:bg-[#2c2c2e]"
              >
                {isFa ? 'انصراف' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={submittingAcc}
                className="px-5 py-2 text-[12.5px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full disabled:opacity-60"
              >
                {submittingAcc
                  ? isFa
                    ? 'در حال ذخیره...'
                    : 'Saving...'
                  : isFa
                    ? 'ثبت حساب'
                    : 'Save Account'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Record Treasury Transaction / Transfer */}
      {txModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/35 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleRecordTransaction(e)}
            className="bg-white rounded-[20px] border border-[#d2d2d7] w-full max-w-lg p-6 space-y-4 shadow-xl dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {isFa ? 'ثبت عملیات خزانه‌داری' : 'Record Treasury Transaction'}
              </h3>
              <button
                type="button"
                onClick={() => setTxModalOpen(false)}
                className="p-1 text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 bg-[#f5f5f7] rounded-[12px] dark:bg-[#2c2c2e]">
              {(
                [
                  ['inflow', isFa ? 'واریز به حساب' : 'Inflow'],
                  ['outflow', isFa ? 'برداشت از حساب' : 'Outflow'],
                  ['transfer', isFa ? 'انتقال بین حساب‌ها' : 'Transfer'],
                ] as const
              ).map(([dir, label]) => (
                <button
                  key={dir}
                  type="button"
                  onClick={() => setTxDirection(dir)}
                  className={`py-2 text-[12.5px] font-medium rounded-[9px] transition-colors ${
                    txDirection === dir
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
                  {txDirection === 'transfer'
                    ? isFa
                      ? 'از حساب مبدا *'
                      : 'From Account *'
                    : isFa
                      ? 'حساب / صندوق *'
                      : 'Account *'}
                </label>
                <select
                  required
                  value={txAccountId}
                  onChange={(e) => setTxAccountId(e.target.value)}
                  className={INPUT_CLASS}
                >
                  {activeAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.currency})
                    </option>
                  ))}
                </select>
              </div>

              {txDirection === 'transfer' ? (
                <div>
                  <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                    {isFa ? 'به حساب مقصد *' : 'To Account *'}
                  </label>
                  <select
                    required
                    value={txCounterpartId}
                    onChange={(e) => setTxCounterpartId(e.target.value)}
                    className={INPUT_CLASS}
                  >
                    <option value="">
                      {isFa ? 'انتخاب حساب مقصد...' : 'Select destination...'}
                    </option>
                    {activeAccounts
                      .filter((a) => a.id !== txAccountId)
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({a.currency})
                        </option>
                      ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                    {isFa ? 'طرف حساب (اختیاری)' : 'Counterparty (Optional)'}
                  </label>
                  <select
                    value={txPartyId}
                    onChange={(e) => setTxPartyId(e.target.value)}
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
              )}

              <div>
                <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa
                    ? `مبلغ (${sourceAccCurrency}) *`
                    : `Amount (${sourceAccCurrency}) *`}
                </label>
                <input
                  required
                  type="number"
                  min="0.01"
                  step="any"
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  className={`${INPUT_CLASS} tabular-nums`}
                />
              </div>

              {isCrossCurrencyTransfer && (
                <div>
                  <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                    {isFa
                      ? `نرخ تبدیل (1 ${sourceAccCurrency} = ${targetAccCurrency})`
                      : `FX Rate (1 ${sourceAccCurrency} = ${targetAccCurrency})`}
                  </label>
                  <input
                    type="number"
                    min="0.000001"
                    step="any"
                    value={txFxRate}
                    onChange={(e) => setTxFxRate(e.target.value)}
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                  {Number(txAmount) > 0 && Number(txFxRate) > 0 && (
                    <div className="text-[11px] text-[#0071e3] mt-1 tabular-nums dark:text-[#2997ff]">
                      ≈{' '}
                      {(Number(txAmount) * Number(txFxRate)).toLocaleString(
                        'en-US',
                        { maximumFractionDigits: 2 },
                      )}{' '}
                      {targetAccCurrency}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa ? 'تاریخ تراکنش' : 'Transaction Date'}
                </label>
                <DatePicker value={txDate} onChange={setTxDate} />
              </div>

              <div>
                <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa ? 'شماره پیگیری / فیش' : 'Reference / Slip #'}
                </label>
                <input
                  value={txReference}
                  onChange={(e) => setTxReference(e.target.value)}
                  placeholder={isFa ? 'مثلاً: شاپرک ۴۸۱۹۲۰' : 'e.g. WIRE-9041'}
                  className={`${INPUT_CLASS} font-mono`}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa ? 'شرح تراکنش *' : 'Description *'}
                </label>
                <input
                  required
                  value={txDescription}
                  onChange={(e) => setTxDescription(e.target.value)}
                  placeholder={
                    isFa
                      ? 'مثلاً: واریز تسویه دستگاه کارتخوان شعبه مرکزی'
                      : 'e.g. Daily POS batch settlement'
                  }
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTxModalOpen(false)}
                className="px-4 py-2 text-[12.5px] font-medium text-[#424245] bg-[#f5f5f7] rounded-full dark:text-[#d1d1d6] dark:bg-[#2c2c2e]"
              >
                {isFa ? 'انصراف' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={submittingTx}
                className="px-5 py-2 text-[12.5px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full disabled:opacity-60"
              >
                {submittingTx
                  ? isFa
                    ? 'در حال ثبت...'
                    : 'Recording...'
                  : isFa
                    ? 'ثبت تراکنش'
                    : 'Post Transaction'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
