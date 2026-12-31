import {
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Download,
  FileText,
  Link2,
  Pause,
  Pencil,
  Play,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { Fragment, type FormEvent, useEffect, useMemo, useState } from 'react';
import { usePaginatedQuery } from '../../hooks/usePaginatedQuery';
import { usePersistedViewMode } from '../../hooks/usePersistedViewMode';
import { apiCreateInvoicePaymentLink } from '../../lib/api';
import { downloadCsvRows } from '../../lib/exportCsv';
import {
  currencyInputToUsd,
  formatDate,
  formatMoney,
  formatMoneyAtRate,
  formatNumber,
  getTaxRateForConfig,
  pickText,
  usdToCurrencyInput,
} from '../../lib/format';
import {
  t,
  tAccountType,
  tExpenseStatus,
  tPaymentMethod,
  tQuoteStatus,
  tRecurringFrequency,
  tRecurringScheduleStatus,
  tVendorBillStatus,
  translateError,
} from '../../lib/i18n';
import { computeTaxBreakdownUsd } from '../../lib/internationalTax';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type {
  AccountType,
  CatalogItem,
  CreditNote,
  ExpenseStatus,
  FinanceExpense,
  FinanceQuote,
  Invoice,
  InvoiceStatus,
  JournalEntry,
  LedgerAccount,
  Party,
  PaymentMethod,
  QuoteStatus,
  RecurringFrequency,
  RecurringInvoiceSchedule,
  RecurringScheduleStatus,
  VendorBill,
  VendorBillStatus,
} from '../../types/os';
import { CollapsibleFilterBar } from '../ui/CollapsibleFilterBar';
import { DatePicker } from '../ui/DatePicker';
import { PaginationBar } from '../ui/PaginationBar';
import { ResponsiveDataView } from '../ui/ResponsiveDataView';
import { SearchableSelect } from '../ui/SearchableSelect';
import { ViewModeSwitcher } from '../ui/ViewModeSwitcher';
import type { FinanceTab } from '../../lib/navigation';
import { QuickTaskModal, type QuickTaskTarget } from '../QuickTaskModal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { PrintableReportModal } from '../ui/PrintableReportModal';
import { InvoiceDetailDrawer } from './InvoiceDetailDrawer';
import { InvoicePrintModal } from './InvoicePrintModal';
import { ChecksPanel } from './finance/ChecksPanel';
import { TaxCompliancePanel } from './finance/TaxCompliancePanel';
import { TreasuryPanel } from './finance/TreasuryPanel';

interface FinanceViewProps {
  activeTab?: FinanceTab;
  onTabChange?: (tab: FinanceTab) => void;
  newQuoteModalOpen?: boolean;
  onCloseNewQuoteModal?: () => void;
  initialEntityId?: string | null;
  onClearInitialEntity?: () => void;
  initialPartyId?: string | null;
  onClearInitialParty?: () => void;
  onOpenParty?: (partyId: string) => void;
}

const ACCOUNT_TYPES: AccountType[] = [
  'asset',
  'liability',
  'equity',
  'revenue',
  'expense',
];
const PAYMENT_METHODS: PaymentMethod[] = [
  'bank_transfer',
  'card',
  'cash',
  'check',
];
const EDITABLE_QUOTE_STATUSES: Array<Exclude<QuoteStatus, 'converted'>> = [
  'draft',
  'sent',
  'accepted',
  'declined',
];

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

export function FinanceView({
  activeTab,
  onTabChange,
  newQuoteModalOpen = false,
  onCloseNewQuoteModal,
  initialEntityId,
  onClearInitialEntity,
  initialPartyId,
  onClearInitialParty,
  onOpenParty,
}: FinanceViewProps) {
  const {
    state,
    user,
    authToken,
    publicPlatformConfig,
    hasPermission,
    isModuleEnabled,
    actionError,
    clearActionError,
    recordPartialPayment,
    createManualInvoice,
    createLedgerAccount,
    createQuote,
    updateQuoteStatus,
    updateQuote,
    convertQuoteToInvoice,
    convertQuoteToOrder,
    createExpense,
    decideExpense,
    deleteExpense,
    issueCreditNote,
    createRecurringInvoice,
    updateRecurringStatus,
    deleteRecurringInvoice,
    runRecurringInvoiceNow,
    runDueRecurringInvoices,
    createVendorBill,
    recordVendorBillPayment,
    exportCsvResource,
  } = useWorkspace();

  const { locale, calendar, currency, countryPack } = state.config;
  const canPay = hasPermission('finance:pay');
  const canWriteQuotes = hasPermission('sales:write');
  const canCreateManualInvoice = canPay || canWriteQuotes;
  const canConvertQuotes = hasPermission('sales:confirm');
  const canSubmitExpenses = canPay || canConvertQuotes;
  const canCreateVendorBill = canPay || hasPermission('inventory:write');
  const teamOwners = state.teamOwners ?? [];
  const canManageOwners =
    user?.dataScope !== 'own' &&
    (user?.role === 'owner' ||
      user?.role === 'admin' ||
      user?.role === 'manager' ||
      hasPermission('members:manage')) &&
    teamOwners.length > 0;

  const [localTab, setLocalTab] = useState<FinanceTab>('invoices');
  const [invDisplayMode, setInvDisplayMode] = usePersistedViewMode('finance_invoices', 'table');
  const [qtDisplayMode, setQtDisplayMode] = usePersistedViewMode('finance_quotes', 'table');
  const [expDisplayMode, setExpDisplayMode] = usePersistedViewMode('finance_expenses', 'table');
  const tab = activeTab ?? localTab;
  const setTab = (next: FinanceTab) => {
    setLocalTab(next);
    onTabChange?.(next);
  };
  const [expandedInvoiceId, setExpandedInvoiceId] = useState<string | null>(
    null,
  );
  const [expandedBillId, setExpandedBillId] = useState<string | null>(null);
  const [printTarget, setPrintTarget] = useState<{
    invoice?: Invoice | null;
    quote?: FinanceQuote | null;
  } | null>(null);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);
  const [pendingDeleteExpense, setPendingDeleteExpense] =
    useState<FinanceExpense | null>(null);
  const [financeReportOpen, setFinanceReportOpen] = useState<
    'invoices' | 'expenses' | null
  >(null);
  const [payLinkBusyId, setPayLinkBusyId] = useState<string | null>(null);
  const [copiedPayLinkId, setCopiedPayLinkId] = useState<string | null>(null);

  useEffect(() => {
    if (!initialEntityId) return;
    setTab('invoices');
    setSelectedInvoiceId(initialEntityId);
    onClearInitialEntity?.();
  }, [initialEntityId]);

  const selectedInvoice = useMemo(
    () =>
      selectedInvoiceId
        ? state.invoices.find((inv) => inv.id === selectedInvoiceId) ?? null
        : null,
    [selectedInvoiceId, state.invoices],
  );

  const [payLinkError, setPayLinkError] = useState<string | null>(null);
  const isCloudEdition = !publicPlatformConfig?.isDesktop;

  const handleCopyInvoicePayLink = async (inv: Invoice) => {
    if (!authToken || !isCloudEdition) return;
    setPayLinkBusyId(inv.id);
    setPayLinkError(null);
    try {
      const link = await apiCreateInvoicePaymentLink(authToken, inv.id);
      const fullUrl =
        link.payUrl.startsWith('http://') || link.payUrl.startsWith('https://')
          ? link.payUrl
          : `${window.location.origin}/?payInvoice=${encodeURIComponent(link.token)}`;
      await navigator.clipboard.writeText(fullUrl).catch(() => {});
      setCopiedPayLinkId(inv.id);
      window.setTimeout(() => setCopiedPayLinkId((prev) => (prev === inv.id ? null : prev)), 2200);
    } catch (err) {
      setPayLinkError(
        err instanceof Error
          ? err.message
          : locale === 'fa'
            ? 'ساخت لینک پرداخت انجام نشد.'
            : 'Unable to create invoice payment link.',
      );
      window.setTimeout(() => setPayLinkError(null), 5000);
    } finally {
      setPayLinkBusyId(null);
    }
  };

  // Server-side pagination & search states for all list tabs
  const [invPage, setInvPage] = useState(1);
  const [invPageSize, setInvPageSize] = useState(10);
  const [invQuery, setInvQuery] = useState('');
  const [invStatus, setInvStatus] = useState<'all' | InvoiceStatus>('all');
  const [invOwnerFilter, setInvOwnerFilter] = useState<string>('all');

  const [qtPage, setQtPage] = useState(1);
  const [qtPageSize, setQtPageSize] = useState(10);
  const [qtQuery, setQtQuery] = useState('');
  const [qtStatus, setQtStatus] = useState<'all' | QuoteStatus>('all');
  const [qtOwnerFilter, setQtOwnerFilter] = useState<string>('all');
  const [qtOwnerUserId, setQtOwnerUserId] = useState<string>('');

  const [cnPage, setCnPage] = useState(1);
  const [cnPageSize, setCnPageSize] = useState(10);
  const [cnQuery, setCnQuery] = useState('');

  const [recPage, setRecPage] = useState(1);
  const [recPageSize, setRecPageSize] = useState(10);
  const [recQuery, setRecQuery] = useState('');
  const [recStatus, setRecStatus] = useState<'all' | RecurringScheduleStatus>('all');

  const [expPage, setExpPage] = useState(1);
  const [expPageSize, setExpPageSize] = useState(10);
  const [expQuery, setExpQuery] = useState('');
  const [expStatus, setExpStatus] = useState<'all' | ExpenseStatus>('all');

  const [billPage, setBillPage] = useState(1);
  const [billPageSize, setBillPageSize] = useState(10);
  const [billQuery, setBillQuery] = useState('');
  const [billStatus, setBillStatus] = useState<'all' | VendorBillStatus>('all');

  const [accPage, setAccPage] = useState(1);
  const [accPageSize, setAccPageSize] = useState(25);
  const [accQuery, setAccQuery] = useState('');
  const [accTypeFilter, setAccTypeFilter] = useState<'all' | AccountType>('all');

  const [ledPage, setLedPage] = useState(1);
  const [ledPageSize, setLedPageSize] = useState(10);
  const [ledQuery, setLedQuery] = useState('');

  const [quickTaskTarget, setQuickTaskTarget] = useState<QuickTaskTarget | null>(null);

  const openTasksByInvoiceId = useMemo(() => {
    const map = new Map<string, number>();
    for (const wt of state.workspaceTasks ?? []) {
      if (wt.entityType === 'invoice' && wt.entityId && wt.status !== 'done') {
        map.set(wt.entityId, (map.get(wt.entityId) ?? 0) + 1);
      }
    }
    return map;
  }, [state.workspaceTasks]);

  const openInvoiceQuickTask = (inv: Invoice, partyName?: string) => {
    setQuickTaskTarget({
      entityType: 'invoice',
      entityId: inv.id,
      entityLabel: partyName ? `${inv.number} · ${partyName}` : inv.number,
      defaultTitle:
        locale === 'fa'
          ? `پیگیری وصول فاکتور ${inv.number}`
          : `Follow up on invoice ${inv.number}`,
      defaultTaskType: 'followup',
    });
  };

  const invoicesQuery = usePaginatedQuery<Invoice>({
    resource: 'invoices',
    page: invPage,
    pageSize: invPageSize,
    q: invQuery,
    filters: { status: invStatus, ownerUserId: invOwnerFilter },
    enabled: tab === 'invoices',
    initialItems: state.invoices,
  });

  const quotesQuery = usePaginatedQuery<FinanceQuote>({
    resource: 'quotes',
    page: qtPage,
    pageSize: qtPageSize,
    q: qtQuery,
    filters: { status: qtStatus, ownerUserId: qtOwnerFilter },
    enabled: tab === 'quotes',
    initialItems: state.quotes,
  });

  const creditNotesQuery = usePaginatedQuery<CreditNote>({
    resource: 'credit_notes',
    page: cnPage,
    pageSize: cnPageSize,
    q: cnQuery,
    enabled: tab === 'creditNotes',
    initialItems: state.creditNotes,
  });

  const recurringQuery = usePaginatedQuery<RecurringInvoiceSchedule>({
    resource: 'recurring_invoices',
    page: recPage,
    pageSize: recPageSize,
    q: recQuery,
    filters: { status: recStatus },
    enabled: tab === 'recurring',
    initialItems: state.recurringInvoices,
  });

  const expensesQuery = usePaginatedQuery<FinanceExpense>({
    resource: 'expenses',
    page: expPage,
    pageSize: expPageSize,
    q: expQuery,
    filters: { status: expStatus },
    enabled: tab === 'expenses',
    initialItems: state.expenses,
  });

  const vendorBillsQuery = usePaginatedQuery<VendorBill>({
    resource: 'vendor_bills',
    page: billPage,
    pageSize: billPageSize,
    q: billQuery,
    filters: { status: billStatus },
    enabled: tab === 'vendorBills',
    initialItems: state.vendorBills,
  });

  const accountsQuery = usePaginatedQuery<LedgerAccount>({
    resource: 'accounts',
    page: accPage,
    pageSize: accPageSize,
    q: accQuery,
    filters: { type: accTypeFilter },
    enabled: tab === 'accounts',
    initialItems: state.accounts,
  });

  const ledgerQuery = usePaginatedQuery<JournalEntry>({
    resource: 'ledger',
    page: ledPage,
    pageSize: ledPageSize,
    q: ledQuery,
    enabled: tab === 'ledger',
    initialItems: state.ledger,
  });

  // Payment Modal State
  const [paymentInvoice, setPaymentInvoice] = useState<Invoice | null>(null);
  const [payAmountInput, setPayAmountInput] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('bank_transfer');
  const [payRef, setPayRef] = useState('');
  const [payNote, setPayNote] = useState('');
  const [payBusy, setPayBusy] = useState(false);

  // Credit Note Modal State
  const [creditTargetInvoice, setCreditTargetInvoice] = useState<Invoice | null>(
    null,
  );
  const [cnFullCredit, setCnFullCredit] = useState(true);
  const [cnAmountInput, setCnAmountInput] = useState('');
  const [cnReason, setCnReason] = useState('');
  const [cnBusy, setCnBusy] = useState(false);

  // Recurring Modal & Actions State
  const [recModalOpen, setRecModalOpen] = useState(false);
  const [recTitle, setRecTitle] = useState('');
  const [recPartyId, setRecPartyId] = useState(state.parties[0]?.id ?? '');
  const [recFrequency, setRecFrequency] = useState<RecurringFrequency>('monthly');
  const [recNextRunDate, setRecNextRunDate] = useState('');
  const [recEndDate, setRecEndDate] = useState('');
  const [recNotes, setRecNotes] = useState('');
  const [recLines, setRecLines] = useState<
    Array<{
      description: string;
      quantity: string;
      unitPriceInput: string;
      itemId?: string;
    }>
  >([{ description: '', quantity: '1', unitPriceInput: '' }]);
  const [recBusy, setRecBusy] = useState(false);
  const [runningRecId, setRunningRecId] = useState<string | null>(null);
  const [runningDueAll, setRunningDueAll] = useState(false);
  const [confirmDeleteRecId, setConfirmDeleteRecId] = useState<string | null>(
    null,
  );

  // Quote Modal State
  const [localQuoteOpen, setLocalQuoteOpen] = useState(false);
  const [editingQuote, setEditingQuote] = useState<FinanceQuote | null>(null);
  const quoteDialogOpen = newQuoteModalOpen || localQuoteOpen || Boolean(editingQuote);
  const closeQuoteDialog = () => {
    setLocalQuoteOpen(false);
    setEditingQuote(null);
    onCloseNewQuoteModal?.();
  };
  const [qtPartyId, setQtPartyId] = useState(state.parties[0]?.id ?? '');
  const [qtValidUntil, setQtValidUntil] = useState('');
  const [qtNotes, setQtNotes] = useState('');
  const [qtLines, setQtLines] = useState<
    Array<{
      description: string;
      quantity: string;
      unitPriceInput: string;
      itemId?: string;
    }>
  >([{ description: '', quantity: '1', unitPriceInput: '' }]);
  const [qtBusy, setQtBusy] = useState(false);
  const [convertingQuoteId, setConvertingQuoteId] = useState<string | null>(
    null,
  );
  const [convertingQuoteToOrderId, setConvertingQuoteToOrderId] = useState<string | null>(
    null,
  );

  useEffect(() => {
    if (!initialPartyId || !newQuoteModalOpen) return;
    setEditingQuote(null);
    setQtPartyId(initialPartyId);
    onClearInitialParty?.();
  }, [initialPartyId, newQuoteModalOpen]);

  const openEditQuote = (qt: FinanceQuote) => {
    setEditingQuote(qt);
    setQtPartyId(qt.partyId);
    setQtValidUntil(qt.validUntil ? qt.validUntil.slice(0, 10) : '');
    setQtNotes(qt.notes ?? '');
    setQtLines(
      qt.lines.length > 0
        ? qt.lines.map((l) => ({
            description: l.description,
            quantity: String(Math.max(1, l.quantity)),
            unitPriceInput: String(usdToCurrencyInput(l.unitPriceUsd, currency)),
            itemId: l.itemId,
          }))
        : [{ description: '', quantity: '1', unitPriceInput: '' }],
    );
  };

  // Standalone Manual Invoice Modal State
  const [manualInvOpen, setManualInvOpen] = useState(false);
  const [miPartyId, setMiPartyId] = useState(state.parties[0]?.id ?? '');
  const [miOwnerUserId, setMiOwnerUserId] = useState('');
  const [miDueDate, setMiDueDate] = useState('');
  const [miNotes, setMiNotes] = useState('');
  const [miMarkPaid, setMiMarkPaid] = useState(false);
  const [miLines, setMiLines] = useState<
    Array<{
      description: string;
      quantity: string;
      unitPriceInput: string;
      itemId?: string;
    }>
  >([{ description: '', quantity: '1', unitPriceInput: '' }]);
  const [miBusy, setMiBusy] = useState(false);

  // Expense Modal State
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [expVendor, setExpVendor] = useState('');
  const [expDesc, setExpDesc] = useState('');
  const [expAccountCode, setExpAccountCode] = useState('5100');
  const [expProjectId, setExpProjectId] = useState('');
  const [expAmountInput, setExpAmountInput] = useState('');
  const [expDate, setExpDate] = useState('');
  const [expReceipt, setExpReceipt] = useState('');
  const [expApproveNow, setExpApproveNow] = useState(false);
  const [expBusy, setExpBusy] = useState(false);

  // New Account Modal State
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [accCode, setAccCode] = useState('');
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<AccountType>('expense');
  const [accBusy, setAccBusy] = useState(false);

  // New Vendor Bill & AP Payment Modal State
  const [billModalOpen, setBillModalOpen] = useState(false);
  const [billPoId, setBillPoId] = useState('');
  const [billVendorId, setBillVendorId] = useState('');
  const [billVendorLabel, setBillVendorLabel] = useState('');
  const [billSubtotalInput, setBillSubtotalInput] = useState('');
  const [billDueDate, setBillDueDate] = useState('');
  const [billNotes, setBillNotes] = useState('');
  const [billBusy, setBillBusy] = useState(false);

  const [payBillTarget, setPayBillTarget] = useState<VendorBill | null>(null);
  const [payBillAmountInput, setPayBillAmountInput] = useState('');
  const [payBillMethod, setPayBillMethod] = useState<PaymentMethod>('bank_transfer');
  const [payBillRef, setPayBillRef] = useState('');
  const [payBillNote, setPayBillNote] = useState('');
  const [payBillBusy, setPayBillBusy] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);

  const handleExportCsv = async (
    resource: 'invoices' | 'vendor_bills' | 'expenses' | 'ledger',
  ) => {
    setExportingCsv(true);
    try {
      const { blob, filename } = await exportCsvResource(resource);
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

  useEffect(() => {
    if (quoteDialogOpen && !qtPartyId && state.parties[0]) {
      setQtPartyId(state.parties[0].id);
    }
  }, [quoteDialogOpen, qtPartyId, state.parties]);

  useEffect(() => {
    if (recModalOpen && !recPartyId && state.parties[0]) {
      setRecPartyId(state.parties[0].id);
    }
  }, [recModalOpen, recPartyId, state.parties]);

  useEffect(() => {
    if (manualInvOpen && !miPartyId && state.parties[0]) {
      setMiPartyId(state.parties[0].id);
    }
  }, [manualInvOpen, miPartyId, state.parties]);

  const expenseAccounts = useMemo(
    () => state.accounts.filter((a) => a.type === 'expense'),
    [state.accounts],
  );

  useEffect(() => {
    if (
      expenseAccounts.length > 0 &&
      !expenseAccounts.some((a) => a.code === expAccountCode)
    ) {
      setExpAccountCode(expenseAccounts[0].code);
    }
  }, [expenseAccounts, expAccountCode]);

  // Compute live account balances directly from the immutable Double-Entry Ledger
  const ledgerSummary = useMemo(() => {
    const rawTotals = new Map<string, { debit: number; credit: number }>();
    for (const entry of state.ledger) {
      for (const line of entry.lines) {
        const cur = rawTotals.get(line.accountCode) ?? { debit: 0, credit: 0 };
        cur.debit += line.debitUsd;
        cur.credit += line.creditUsd;
        rawTotals.set(line.accountCode, cur);
      }
    }

    const accountBalances = new Map<string, number>();
    for (const acc of state.accounts) {
      const totals = rawTotals.get(acc.code) ?? { debit: 0, credit: 0 };
      const isDebitNormal = acc.type === 'asset' || acc.type === 'expense';
      const balance = isDebitNormal
        ? totals.debit - totals.credit
        : totals.credit - totals.debit;
      accountBalances.set(acc.code, Number(balance.toFixed(2)));
    }

    const revenueAccounts = state.accounts
      .filter((a) => a.type === 'revenue')
      .map((a) => ({ account: a, balance: accountBalances.get(a.code) ?? 0 }));
    const expenseAccountsList = state.accounts
      .filter((a) => a.type === 'expense')
      .map((a) => ({ account: a, balance: accountBalances.get(a.code) ?? 0 }));
    const assetAccounts = state.accounts
      .filter((a) => a.type === 'asset')
      .map((a) => ({ account: a, balance: accountBalances.get(a.code) ?? 0 }));
    const liabilityAccounts = state.accounts
      .filter((a) => a.type === 'liability')
      .map((a) => ({ account: a, balance: accountBalances.get(a.code) ?? 0 }));
    const equityAccounts = state.accounts
      .filter((a) => a.type === 'equity')
      .map((a) => ({ account: a, balance: accountBalances.get(a.code) ?? 0 }));

    const totalRevenue = Number(
      revenueAccounts.reduce((s, r) => s + r.balance, 0).toFixed(2),
    );
    const totalExpenses = Number(
      expenseAccountsList.reduce((s, r) => s + r.balance, 0).toFixed(2),
    );
    const netIncome = Number((totalRevenue - totalExpenses).toFixed(2));
    const profitMargin =
      totalRevenue > 0 ? Number(((netIncome / totalRevenue) * 100).toFixed(1)) : 0;

    const totalAssets = Number(
      assetAccounts.reduce((s, r) => s + r.balance, 0).toFixed(2),
    );
    const totalLiabilities = Number(
      liabilityAccounts.reduce((s, r) => s + r.balance, 0).toFixed(2),
    );
    const totalEquityBase = Number(
      equityAccounts.reduce((s, r) => s + r.balance, 0).toFixed(2),
    );
    const totalEquityWithEarnings = Number(
      (totalEquityBase + netIncome).toFixed(2),
    );
    const totalLiabAndEquity = Number(
      (totalLiabilities + totalEquityWithEarnings).toFixed(2),
    );

    const cashBalance = accountBalances.get('1010') ?? 0;
    const receivablesBalance = accountBalances.get('1100') ?? 0;
    const payablesBalance = accountBalances.get('2010') ?? 0;

    // Direct Cash Flow Statement computed from 1010 Operating Cash & Bank ledger entries
    let collectionsInflowUsd = 0;
    let expensesOutflowUsd = 0;
    let refundsOutflowUsd = 0;
    let vendorPaymentsOutflowUsd = 0;
    for (const entry of state.ledger) {
      const isRefundRef = entry.reference.startsWith('CN-');
      const isVendorPayRef = entry.reference.startsWith('VPAY-');
      for (const line of entry.lines) {
        if (line.accountCode !== '1010') continue;
        collectionsInflowUsd += line.debitUsd;
        if (line.creditUsd > 0) {
          if (isRefundRef) refundsOutflowUsd += line.creditUsd;
          else if (isVendorPayRef) vendorPaymentsOutflowUsd += line.creditUsd;
          else expensesOutflowUsd += line.creditUsd;
        }
      }
    }
    collectionsInflowUsd = Number(collectionsInflowUsd.toFixed(2));
    expensesOutflowUsd = Number(expensesOutflowUsd.toFixed(2));
    refundsOutflowUsd = Number(refundsOutflowUsd.toFixed(2));
    vendorPaymentsOutflowUsd = Number(vendorPaymentsOutflowUsd.toFixed(2));
    const totalCashOutflowUsd = Number(
      (expensesOutflowUsd + refundsOutflowUsd + vendorPaymentsOutflowUsd).toFixed(2),
    );
    const netCashFlowUsd = Number(
      (collectionsInflowUsd - totalCashOutflowUsd).toFixed(2),
    );

    return {
      accountBalances,
      revenueAccounts,
      expenseAccountsList,
      assetAccounts,
      liabilityAccounts,
      equityAccounts,
      totalRevenue,
      totalExpenses,
      netIncome,
      profitMargin,
      totalAssets,
      totalLiabilities,
      totalEquityWithEarnings,
      totalLiabAndEquity,
      isBalanced: Math.abs(totalAssets - totalLiabAndEquity) < 0.02,
      cashBalance,
      receivablesBalance,
      payablesBalance,
      cashFlow: {
        collectionsInflowUsd,
        expensesOutflowUsd,
        refundsOutflowUsd,
        vendorPaymentsOutflowUsd,
        totalCashOutflowUsd,
        netCashFlowUsd,
      },
    };
  }, [state.ledger, state.accounts]);

  // AR Aging Buckets computed from open uncredited receivables
  const arAging = useMemo(() => {
    const now = Date.now();
    const buckets = { d0_30: 0, d31_60: 0, d61_90: 0, d90_plus: 0 };
    for (const inv of state.invoices) {
      const remaining = Math.max(
        0,
        inv.totalUsd - (inv.creditedUsd ?? 0) - inv.paidUsd,
      );
      if (remaining <= 0.005) continue;
      const ageDays = Math.max(
        0,
        Math.floor((now - new Date(inv.issuedAt).getTime()) / 86400_000),
      );
      if (ageDays <= 30) buckets.d0_30 += remaining;
      else if (ageDays <= 60) buckets.d31_60 += remaining;
      else if (ageDays <= 90) buckets.d61_90 += remaining;
      else buckets.d90_plus += remaining;
    }
    return buckets;
  }, [state.invoices]);

  // AP Aging Buckets computed from open vendor bills
  const apAging = useMemo(() => {
    const now = Date.now();
    const buckets = { d0_30: 0, d31_60: 0, d61_90: 0, d90_plus: 0 };
    for (const bill of state.vendorBills) {
      const remaining = Math.max(0, bill.totalUsd - bill.paidUsd);
      if (remaining <= 0.005) continue;
      const ageDays = Math.max(
        0,
        Math.floor((now - new Date(bill.issuedAt).getTime()) / 86400_000),
      );
      if (ageDays <= 30) buckets.d0_30 += remaining;
      else if (ageDays <= 60) buckets.d31_60 += remaining;
      else if (ageDays <= 90) buckets.d61_90 += remaining;
      else buckets.d90_plus += remaining;
    }
    return buckets;
  }, [state.vendorBills]);

  const unbilledPurchaseOrders = useMemo(
    () =>
      state.purchaseOrders.filter(
        (po) => !po.linkedBillId && po.status !== 'cancelled',
      ),
    [state.purchaseOrders],
  );

  const dueRecurringCount = useMemo(() => {
    const now = Date.now();
    return state.recurringInvoices.filter(
      (r) => r.status === 'active' && new Date(r.nextRunDate).getTime() <= now,
    ).length;
  }, [state.recurringInvoices]);

  const openPaymentModal = (inv: Invoice) => {
    const remainingUsd = Math.max(
      0,
      Number((inv.totalUsd - (inv.creditedUsd ?? 0) - inv.paidUsd).toFixed(2)),
    );
    setPaymentInvoice(inv);
    setPayAmountInput(usdToCurrencyDisplayNumber(remainingUsd, currency));
    setPayMethod('bank_transfer');
    setPayRef('');
    setPayNote('');
  };

  const handleRecordPaymentSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!paymentInvoice) return;
    const rawNum = Number(payAmountInput);
    if (!Number.isFinite(rawNum) || rawNum <= 0) return;
    const remainingUsd = Math.max(
      0,
      Number(
        (
          paymentInvoice.totalUsd -
          (paymentInvoice.creditedUsd ?? 0) -
          paymentInvoice.paidUsd
        ).toFixed(2),
      ),
    );
    const convertedUsd = currencyInputToUsd(rawNum, currency);
    // Snap tiny rounding delta if user clicked "Pay Remaining"
    const safeAmountUsd =
      Math.abs(convertedUsd - remainingUsd) <= 0.05
        ? remainingUsd
        : convertedUsd;

    setPayBusy(true);
    const ok = await recordPartialPayment(paymentInvoice.id, {
      amountUsd: safeAmountUsd,
      method: payMethod,
      reference: payRef.trim() || undefined,
      note: payNote.trim() || undefined,
    });
    setPayBusy(false);
    if (ok) {
      setPaymentInvoice(null);
    }
  };

  const openCreditNoteModal = (inv: Invoice) => {
    const maxCreditUsd = Math.max(
      0,
      Number((inv.totalUsd - (inv.creditedUsd ?? 0)).toFixed(2)),
    );
    setCreditTargetInvoice(inv);
    setCnFullCredit(true);
    setCnAmountInput(usdToCurrencyDisplayNumber(maxCreditUsd, currency));
    setCnReason('');
  };

  const creditNoteImpactPreview = useMemo(() => {
    if (!creditTargetInvoice) return null;
    const maxCreditUsd = Math.max(
      0,
      creditTargetInvoice.totalUsd - (creditTargetInvoice.creditedUsd ?? 0),
    );
    const requestedUsd = cnFullCredit
      ? maxCreditUsd
      : Math.min(
          maxCreditUsd,
          Math.max(0, currencyInputToUsd(Number(cnAmountInput) || 0, currency)),
        );
    const unpaidBefore = Math.max(0, maxCreditUsd - creditTargetInvoice.paidUsd);
    const arReducedUsd = Math.min(requestedUsd, unpaidBefore);
    const refundUsd = Math.max(0, requestedUsd - arReducedUsd);
    return {
      maxCreditUsd: Number(maxCreditUsd.toFixed(2)),
      requestedUsd: Number(requestedUsd.toFixed(2)),
      arReducedUsd: Number(arReducedUsd.toFixed(2)),
      refundUsd: Number(refundUsd.toFixed(2)),
    };
  }, [creditTargetInvoice, cnFullCredit, cnAmountInput, currency]);

  const handleIssueCreditNoteSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!creditTargetInvoice || !cnReason.trim()) return;
    const rawNum = Number(cnAmountInput);
    if (!cnFullCredit && (!Number.isFinite(rawNum) || rawNum <= 0)) return;

    setCnBusy(true);
    const ok = await issueCreditNote(creditTargetInvoice.id, {
      fullCredit: cnFullCredit,
      amountUsd: cnFullCredit ? undefined : currencyInputToUsd(rawNum, currency),
      reason: cnReason.trim(),
    });
    setCnBusy(false);
    if (ok) {
      setCreditTargetInvoice(null);
      setTab('creditNotes');
    }
  };

  const recPreview = useMemo(() => {
    const taxRate = getTaxRateForConfig(state.config);
    const linesSumUsd = recLines.reduce((sum, l) => {
      const qty = Math.max(0, Number(l.quantity) || 0);
      const priceInCurr = Math.max(0, Number(l.unitPriceInput) || 0);
      return sum + qty * currencyInputToUsd(priceInCurr, currency);
    }, 0);
    const { subtotalUsd, taxUsd, totalUsd } = computeTaxBreakdownUsd(
      linesSumUsd,
      taxRate,
      Boolean(state.config.taxInclusive),
    );
    return {
      subtotalUsd,
      taxRate,
      taxUsd,
      totalUsd,
    };
  }, [recLines, state.config, currency]);

  const handleCreateRecurringSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!recTitle.trim() || !recPartyId) return;
    const validLines = recLines
      .map((l) => ({
        description: l.description.trim(),
        quantity: Math.max(1, Math.round(Number(l.quantity) || 1)),
        unitPriceUsd: currencyInputToUsd(
          Math.max(0, Number(l.unitPriceInput) || 0),
          currency,
        ),
        itemId: l.itemId,
      }))
      .filter((l) => l.description.length > 0 && l.unitPriceUsd > 0);
    if (validLines.length === 0) return;

    setRecBusy(true);
    const ok = await createRecurringInvoice({
      title: recTitle.trim(),
      partyId: recPartyId,
      frequency: recFrequency,
      lines: validLines,
      nextRunDate: recNextRunDate || undefined,
      endDate: recEndDate || undefined,
      notes: recNotes.trim() || undefined,
    });
    setRecBusy(false);
    if (ok) {
      setRecModalOpen(false);
      setRecTitle('');
      setRecNextRunDate('');
      setRecEndDate('');
      setRecNotes('');
      setRecLines([{ description: '', quantity: '1', unitPriceInput: '' }]);
      setTab('recurring');
    }
  };

  const quotePreview = useMemo(() => {
    const taxRate = getTaxRateForConfig(state.config);
    const linesSumUsd = qtLines.reduce((sum, l) => {
      const qty = Math.max(0, Number(l.quantity) || 0);
      const priceInCurr = Math.max(0, Number(l.unitPriceInput) || 0);
      return sum + qty * currencyInputToUsd(priceInCurr, currency);
    }, 0);
    const { subtotalUsd, taxUsd, totalUsd } = computeTaxBreakdownUsd(
      linesSumUsd,
      taxRate,
      Boolean(state.config.taxInclusive),
    );
    return {
      subtotalUsd,
      taxRate,
      taxUsd,
      totalUsd,
    };
  }, [qtLines, state.config, currency]);

  const handleCreateQuoteSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!qtPartyId) return;
    const validLines = qtLines
      .map((l) => ({
        description: l.description.trim(),
        quantity: Math.max(1, Math.round(Number(l.quantity) || 1)),
        unitPriceUsd: currencyInputToUsd(
          Math.max(0, Number(l.unitPriceInput) || 0),
          currency,
        ),
        itemId: l.itemId,
      }))
      .filter((l) => l.description.length > 0 && l.unitPriceUsd > 0);
    if (validLines.length === 0) return;

    setQtBusy(true);
    const ok = editingQuote
      ? await updateQuote(editingQuote.id, {
          partyId: qtPartyId,
          lines: validLines,
          validUntil: qtValidUntil || undefined,
          notes: qtNotes.trim(),
        })
      : await createQuote({
          partyId: qtPartyId,
          ownerUserId: qtOwnerUserId || undefined,
          lines: validLines,
          validUntil: qtValidUntil || undefined,
          notes: qtNotes.trim() || undefined,
        });
    setQtBusy(false);
    if (ok) {
      setQtLines([{ description: '', quantity: '1', unitPriceInput: '' }]);
      setQtNotes('');
      setQtValidUntil('');
      setQtOwnerUserId('');
      closeQuoteDialog();
      setTab('quotes');
    }
  };

  const manualInvPreview = useMemo(() => {
    const taxRate = getTaxRateForConfig(state.config);
    const linesSumUsd = miLines.reduce((sum, l) => {
      const qty = Math.max(0, Number(l.quantity) || 0);
      const priceInCurr = Math.max(0, Number(l.unitPriceInput) || 0);
      return sum + qty * currencyInputToUsd(priceInCurr, currency);
    }, 0);
    const { subtotalUsd, taxUsd, totalUsd } = computeTaxBreakdownUsd(
      linesSumUsd,
      taxRate,
      Boolean(state.config.taxInclusive),
    );
    return {
      subtotalUsd,
      taxRate,
      taxUsd,
      totalUsd,
    };
  }, [miLines, state.config, currency]);

  const handleCreateManualInvoiceSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!miPartyId) return;
    const validLines = miLines
      .map((l) => ({
        description: l.description.trim(),
        quantity: Math.max(1, Math.round(Number(l.quantity) || 1)),
        unitPriceUsd: currencyInputToUsd(
          Math.max(0, Number(l.unitPriceInput) || 0),
          currency,
        ),
        itemId: l.itemId,
      }))
      .filter((l) => l.description.length > 0 && l.unitPriceUsd > 0);
    if (validLines.length === 0) return;

    setMiBusy(true);
    const ok = await createManualInvoice({
      partyId: miPartyId,
      ownerUserId: miOwnerUserId || undefined,
      lines: validLines,
      dueDate: miDueDate || undefined,
      notes: miNotes.trim() || undefined,
      markPaidImmediately: canPay ? miMarkPaid : false,
    });
    setMiBusy(false);
    if (ok) {
      setMiLines([{ description: '', quantity: '1', unitPriceInput: '' }]);
      setMiNotes('');
      setMiDueDate('');
      setMiOwnerUserId('');
      setMiMarkPaid(false);
      setManualInvOpen(false);
      setTab('invoices');
    }
  };

  const handleConvertQuote = async (quoteId: string) => {
    setConvertingQuoteId(quoteId);
    const ok = await convertQuoteToInvoice(quoteId);
    setConvertingQuoteId(null);
    if (ok) setTab('invoices');
  };

  const handleConvertQuoteToOrder = async (quoteId: string) => {
    if (convertingQuoteToOrderId) return;
    setConvertingQuoteToOrderId(quoteId);
    try {
      await convertQuoteToOrder(quoteId);
    } finally {
      setConvertingQuoteToOrderId(null);
    }
  };

  const handleCreateExpenseSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const rawNum = Number(expAmountInput);
    if (
      !expVendor.trim() ||
      !expDesc.trim() ||
      !Number.isFinite(rawNum) ||
      rawNum <= 0
    ) {
      return;
    }
    setExpBusy(true);
    const ok = await createExpense({
      vendorName: expVendor.trim(),
      description: expDesc.trim(),
      accountCode: expAccountCode,
      projectId: expProjectId || null,
      amountUsd: currencyInputToUsd(rawNum, currency),
      expenseDate: expDate || undefined,
      receiptRef: expReceipt.trim() || undefined,
      approveImmediately: canPay ? expApproveNow : false,
    });
    setExpBusy(false);
    if (ok) {
      setExpenseModalOpen(false);
      setExpVendor('');
      setExpDesc('');
      setExpAmountInput('');
      setExpReceipt('');
      setExpProjectId('');
      setExpDate('');
      setExpApproveNow(false);
    }
  };

  const handleCreateAccountSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = accName.trim();
    if (!accCode.trim() || !trimmedName) return;
    setAccBusy(true);
    const ok = await createLedgerAccount({
      code: accCode.trim(),
      nameFa: trimmedName,
      nameEn: trimmedName,
      type: accType,
    });
    setAccBusy(false);
    if (ok) {
      setAccountModalOpen(false);
      setAccCode('');
      setAccName('');
      setAccType('expense');
    }
  };

  const handleCreateVendorBillSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!billPoId && (!billVendorId || Number(billSubtotalInput) <= 0)) return;
    setBillBusy(true);
    const ok = await createVendorBill(
      billPoId
        ? {
            purchaseOrderId: billPoId,
            dueDate: billDueDate || undefined,
            notes: billNotes.trim() || undefined,
          }
        : {
            vendorId: billVendorId,
            subtotalUsd: currencyInputToUsd(
              Math.max(0, Number(billSubtotalInput) || 0),
              currency,
            ),
            dueDate: billDueDate || undefined,
            notes: billNotes.trim() || undefined,
          },
    );
    setBillBusy(false);
    if (ok) {
      setBillModalOpen(false);
      setBillPoId('');
      setBillVendorId('');
      setBillVendorLabel('');
      setBillSubtotalInput('');
      setBillDueDate('');
      setBillNotes('');
      setTab('vendorBills');
    }
  };

  const openPayBillModal = (bill: VendorBill) => {
    clearActionError();
    const rem = Math.max(0, Number((bill.totalUsd - bill.paidUsd).toFixed(2)));
    setPayBillTarget(bill);
    setPayBillAmountInput(usdToCurrencyDisplayNumber(rem, currency));
    setPayBillMethod('bank_transfer');
    setPayBillRef('');
    setPayBillNote('');
  };

  const handlePayBillSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!payBillTarget) return;
    const rawNum = Number(payBillAmountInput);
    if (!Number.isFinite(rawNum) || rawNum <= 0) return;
    const rem = Math.max(
      0,
      Number((payBillTarget.totalUsd - payBillTarget.paidUsd).toFixed(2)),
    );
    const convertedUsd = currencyInputToUsd(rawNum, currency);
    const safeAmountUsd =
      Math.abs(convertedUsd - rem) <= 0.05 ? rem : convertedUsd;

    setPayBillBusy(true);
    const ok = await recordVendorBillPayment(payBillTarget.id, {
      amountUsd: safeAmountUsd,
      method: payBillMethod,
      reference: payBillRef.trim() || undefined,
      note: payBillNote.trim() || undefined,
    });
    setPayBillBusy(false);
    if (ok) setPayBillTarget(null);
  };

  return (
    <div className="space-y-6">
      {/* Executive Financial KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-4 sm:p-5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="text-[11.5px] sm:text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
            {t(locale, 'finKpiRevenue')}
          </div>
          <div className="mt-1.5 sm:mt-2 text-[18px] sm:text-[24px] font-semibold tracking-tight text-[#1d1d1f] tabular-nums truncate dark:text-[#f5f5f7]">
            {formatMoney(ledgerSummary.totalRevenue, currency, locale)}
          </div>
        </div>

        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-4 sm:p-5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="text-[11.5px] sm:text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
            {t(locale, 'finKpiExpenses')}
          </div>
          <div className="mt-1.5 sm:mt-2 text-[18px] sm:text-[24px] font-semibold tracking-tight text-[#1d1d1f] tabular-nums truncate dark:text-[#f5f5f7]">
            {formatMoney(ledgerSummary.totalExpenses, currency, locale)}
          </div>
        </div>

        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-4 sm:p-5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="flex items-center justify-between text-[11.5px] sm:text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
            <span className="truncate">{t(locale, 'finKpiNetProfit')}</span>
            <span className="tabular-nums text-[#0066cc] shrink-0 ms-1 dark:text-[#2997ff]">
              {ledgerSummary.profitMargin}%
            </span>
          </div>
          <div
            className={`mt-1.5 sm:mt-2 text-[18px] sm:text-[24px] font-semibold tracking-tight tabular-nums truncate ${
              ledgerSummary.netIncome >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatMoney(ledgerSummary.netIncome, currency, locale)}
          </div>
        </div>

        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-4 sm:p-5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="text-[11.5px] sm:text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
            {t(locale, 'finKpiCashBalance')}
          </div>
          <div className="mt-1.5 sm:mt-2 text-[18px] sm:text-[24px] font-semibold tracking-tight text-[#0066cc] tabular-nums truncate dark:text-[#2997ff]">
            {formatMoney(ledgerSummary.cashBalance, currency, locale)}
          </div>
          <div className="mt-1 text-[11px] sm:text-[11.5px] text-[#6e6e73] tabular-nums truncate dark:text-[#a1a1a6]">
            {t(locale, 'finKpiReceivables')}:{' '}
            {formatMoney(ledgerSummary.receivablesBalance, currency, locale)} ·{' '}
            {t(locale, 'finKpiPayables')}:{' '}
            {formatMoney(ledgerSummary.payablesBalance, currency, locale)}
          </div>
        </div>
      </div>

      {actionError && (
        <div className="p-3.5 text-[13px] text-rose-700 bg-rose-50 border border-rose-200 rounded-[14px] dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30">
          {translateError(locale, actionError)}
        </div>
      )}

      {payLinkError && (
        <div className="p-3.5 text-[13px] text-amber-900 bg-amber-50 border border-amber-200 rounded-[14px] dark:text-amber-200 dark:bg-amber-500/15 dark:border-amber-500/30">
          {payLinkError}
        </div>
      )}

      {/* Active Sub-section Heading & Contextual Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-[20px] font-semibold text-[#1d1d1f] tracking-tight dark:text-[#f5f5f7]">
          {t(
            locale,
            (
              {
                invoices: 'invoicesTab',
                treasury: 'treasuryTab',
                checks: 'checksTab',
                taxCompliance: 'taxComplianceTab',
                quotes: 'quotesTab',
                creditNotes: 'creditNotesTab',
                recurring: 'recurringTab',
                expenses: 'expensesTab',
                vendorBills: 'vendorBillsTab',
                accounts: 'accountsTab',
                statements: 'statementsTab',
                ledger: 'ledgerTab',
              } as const
            )[tab],
          )}
        </h2>

        <div className="flex flex-wrap items-center gap-2">
          {(tab === 'invoices' ||
            tab === 'vendorBills' ||
            tab === 'expenses' ||
            tab === 'ledger') && (
            <button
              type="button"
              disabled={exportingCsv}
              onClick={() =>
                void handleExportCsv(
                  tab === 'vendorBills' ? 'vendor_bills' : tab,
                )
              }
              className="px-4 py-2 text-[13px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] disabled:opacity-60 rounded-full inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
            >
              <Download className="w-3.5 h-3.5" />
              {t(locale, 'csvExportBtn')}
            </button>
          )}
          {(tab === 'invoices' || tab === 'expenses') && (
            <button
              type="button"
              onClick={() => setFinanceReportOpen(tab)}
              className="px-4 py-2 text-[13px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
            >
              <Printer className="w-3.5 h-3.5 text-[#0071e3] dark:text-[#2997ff]" />
              {locale === 'fa' ? 'چاپ گزارش' : 'Print Report'}
            </button>
          )}
          {tab === 'invoices' && canCreateManualInvoice && (
            <button
              type="button"
              onClick={() => setManualInvOpen(true)}
              className="px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              {locale === 'fa' ? 'فاکتور جدید' : 'New Invoice'}
            </button>
          )}
          {tab === 'quotes' && canWriteQuotes && (
            <button
              type="button"
              onClick={() => setLocalQuoteOpen(true)}
              className="px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              {t(locale, 'finNewQuoteBtn')}
            </button>
          )}
          {tab === 'recurring' && canConvertQuotes && dueRecurringCount > 0 && (
            <button
              type="button"
              disabled={runningDueAll}
              onClick={async () => {
                setRunningDueAll(true);
                await runDueRecurringInvoices();
                setRunningDueAll(false);
              }}
              className="px-4 py-2 text-[13px] font-medium text-[#1d1d1f] bg-amber-100 hover:bg-amber-200 disabled:opacity-60 rounded-full inline-flex items-center gap-1.5 transition-colors dark:text-[#f5f5f7] dark:bg-amber-500/20"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {t(locale, 'finRunDueNowBtn')} ({formatNumber(dueRecurringCount, locale)})
            </button>
          )}
          {tab === 'recurring' && canWriteQuotes && (
            <button
              type="button"
              onClick={() => setRecModalOpen(true)}
              className="px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              {t(locale, 'finNewRecurringBtn')}
            </button>
          )}
          {tab === 'expenses' && canSubmitExpenses && (
            <button
              type="button"
              onClick={() => setExpenseModalOpen(true)}
              className="px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              {t(locale, 'finNewExpenseBtn')}
            </button>
          )}
          {tab === 'vendorBills' && canCreateVendorBill && (
            <button
              type="button"
              onClick={() => {
                clearActionError();
                setBillModalOpen(true);
              }}
              className="px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              {t(locale, 'finNewVendorBillBtn')}
            </button>
          )}
          {tab === 'accounts' && canPay && (
            <button
              type="button"
              onClick={() => setAccountModalOpen(true)}
              className="px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              {t(locale, 'finNewAccountBtn')}
            </button>
          )}
        </div>
      </div>

      {tab === 'treasury' && <TreasuryPanel />}
      {tab === 'checks' && <ChecksPanel />}
      {tab === 'taxCompliance' && <TaxCompliancePanel />}

      {/* ==================== TAB 1: INVOICES & PARTIAL PAYMENTS ==================== */}
      {tab === 'invoices' && (
        <div className="space-y-3">
          <CollapsibleFilterBar
            locale={locale}
            searchValue={invQuery}
            onSearchChange={(val) => {
              setInvQuery(val);
              setInvPage(1);
            }}
            searchPlaceholder={t(locale, 'pagSearchRecordsPh')}
            activeFilterCount={
              (invStatus !== 'all' ? 1 : 0) +
              (canManageOwners && invOwnerFilter !== 'all' ? 1 : 0)
            }
            onResetFilters={() => {
              setInvStatus('all');
              setInvOwnerFilter('all');
              setInvQuery('');
              setInvPage(1);
            }}
            endActions={
              <div className="flex items-center gap-2">
                <div className="hidden md:inline-flex">
                  <ViewModeSwitcher
                    value={invDisplayMode}
                    onChange={setInvDisplayMode}
                    locale={locale}
                  />
                </div>
                <button
                  type="button"
                  disabled={invoicesQuery.items.length === 0}
                  onClick={() => {
                    const isFa = locale === 'fa';
                    downloadCsvRows(
                      'brandyar-invoices',
                      isFa
                        ? ['شماره فاکتور', 'مشتری / طرف‌حساب', 'تاریخ صدور', 'سررسید', 'وضعیت', 'مبلغ کل', 'برگشت/اعتبار', 'پرداخت‌شده', 'مانده']
                        : ['Invoice #', 'Customer', 'Issued Date', 'Due Date', 'Status', 'Total', 'Credited', 'Paid', 'Remaining'],
                      invoicesQuery.items.map((inv) => {
                        const party = state.parties.find((p) => p.id === inv.partyId);
                        const creditedUsd = inv.creditedUsd ?? 0;
                        const remainingUsd = Math.max(
                          0,
                          Number((inv.totalUsd - creditedUsd - inv.paidUsd).toFixed(2)),
                        );
                        const statusLabel =
                          inv.status === 'credited'
                            ? t(locale, 'finStatusCredited')
                            : inv.status === 'paid'
                              ? t(locale, 'markPaid')
                              : inv.status === 'partial'
                                ? t(locale, 'finPartialStatus')
                                : t(locale, 'unpaid');
                        return [
                          inv.number,
                          party ? pickText(party.name, locale) : '',
                          formatDate(inv.issuedAt, calendar, locale),
                          inv.dueDate ? formatDate(inv.dueDate, calendar, locale) : '',
                          statusLabel,
                          formatMoney(inv.totalUsd, currency, locale),
                          creditedUsd > 0.005 ? formatMoney(creditedUsd, currency, locale) : '',
                          formatMoney(inv.paidUsd, currency, locale),
                          formatMoney(remainingUsd, currency, locale),
                        ];
                      }),
                    );
                  }}
                  title={locale === 'fa' ? 'خروجی اکسل (CSV) فاکتورهای فعلی' : 'Export current invoices to CSV'}
                  aria-label={locale === 'fa' ? 'خروجی اکسل (CSV) فاکتورهای فعلی' : 'Export current invoices to CSV'}
                  className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-white border border-[#d2d2d7] hover:border-[#86868b] text-[#1d1d1f] disabled:opacity-40 transition-colors dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366] dark:text-[#f5f5f7]"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              </div>
            }
          >
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex items-center p-0.5 bg-[#f5f5f7] rounded-full border border-[#d2d2d7]/60 overflow-x-auto no-scrollbar max-w-full dark:bg-[#2c2c2e] dark:border-[#38383a]/60">
                {(
                  [
                    { key: 'all', label: t(locale, 'all') },
                    { key: 'unpaid', label: t(locale, 'unpaid') },
                    { key: 'partial', label: t(locale, 'finPartialStatus') },
                    { key: 'paid', label: t(locale, 'markPaid') },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      setInvStatus(opt.key);
                      setInvPage(1);
                    }}
                    className={`px-3 py-1 text-[12px] font-medium rounded-full transition-colors whitespace-nowrap shrink-0 ${
                      invStatus === opt.key
                        ? 'bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                        : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {canManageOwners && (
                <select
                  aria-label={
                    locale === 'fa' ? 'فیلتر کارشناس مسئول' : 'Filter by owner'
                  }
                  value={invOwnerFilter}
                  onChange={(e) => {
                    setInvOwnerFilter(e.target.value);
                    setInvPage(1);
                  }}
                  className="h-9 rounded-full bg-white border border-[#d2d2d7] ps-3.5 pe-7 text-[12.5px] text-[#1d1d1f] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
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
            </div>
          </CollapsibleFilterBar>

          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            {invoicesQuery.items.length === 0 ? (
              <div className="px-6 py-10 text-center text-[13px] text-[#86868b] dark:text-[#8e8e93]">
                {t(locale, 'noResults')}
              </div>
            ) : (
              <>
                <div
                  className={
                    invDisplayMode === 'cards'
                      ? 'p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 bg-[#fbfbfd]/50 dark:bg-[#161618]'
                      : 'p-3 grid grid-cols-1 gap-3 bg-[#fbfbfd]/50 dark:bg-[#161618] md:hidden'
                  }
                >
                  {invoicesQuery.items.map((inv) => {
                  const party = state.parties.find((p) => p.id === inv.partyId);
                  const linkedProject = inv.projectId
                    ? state.projects.find((pr) => pr.id === inv.projectId)
                    : undefined;
                  const linkedQuote = inv.quoteId
                    ? state.quotes.find((qt) => qt.id === inv.quoteId)
                    : undefined;
                  const creditedUsd = inv.creditedUsd ?? 0;
                  const maxCreditUsd = Math.max(
                    0,
                    Number((inv.totalUsd - creditedUsd).toFixed(2)),
                  );
                  const remainingUsd = Math.max(
                    0,
                    Number((inv.totalUsd - creditedUsd - inv.paidUsd).toFixed(2)),
                  );
                  const isExpanded = expandedInvoiceId === inv.id;

                  return (
                    <div
                      key={inv.id}
                      className="rounded-[16px] border border-[#e5e5ea] bg-white p-4 hover:border-[#c7c7cc] hover:shadow-[0_4px_16px_rgba(0,0,0,0.04)] transition-all flex flex-col justify-between gap-3 dark:border-[#2c2c2e] dark:bg-[#1c1c1e]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => setSelectedInvoiceId(inv.id)}
                            className="font-mono text-[14px] font-semibold text-[#1d1d1f] hover:text-[#0066cc] transition-colors text-start dark:text-[#f5f5f7] dark:hover:text-[#2997ff]"
                          >
                            {inv.number}
                          </button>
                          <div className="text-[13px] font-medium text-[#424245] truncate mt-0.5 dark:text-[#d1d1d6]">
                            {party ? pickText(party.name, locale) : '—'}
                          </div>
                          {inv.ownerDisplayName && (
                            <div className="text-[11px] text-[#6e6e73] truncate mt-0.5 dark:text-[#a1a1a6]">
                              {locale === 'fa' ? 'مسئول: ' : 'Owner: '}
                              {inv.ownerDisplayName}
                            </div>
                          )}
                          {linkedProject && (
                            <div className="text-[11px] text-[#86868b] mt-0.5 dark:text-[#8e8e93]">
                              {t(locale, 'projectsSourceProject')} · {linkedProject.code}
                            </div>
                          )}
                          {linkedQuote && (
                            <div className="text-[11px] text-[#86868b] mt-0.5 dark:text-[#8e8e93]">
                              {t(locale, 'finSourceQuote')} · {linkedQuote.number}
                            </div>
                          )}
                        </div>

                        <div className="text-end shrink-0 text-[12px] font-medium">
                          {inv.status === 'credited' ? (
                            <span className="text-rose-700 dark:text-rose-400">{t(locale, 'finStatusCredited')}</span>
                          ) : inv.status === 'paid' ? (
                            <span className="text-emerald-700 dark:text-emerald-400">{t(locale, 'markPaid')}</span>
                          ) : inv.status === 'partial' ? (
                            <span className="text-[#0066cc] dark:text-[#2997ff]">{t(locale, 'finPartialStatus')}</span>
                          ) : (
                            <span className="text-amber-700 dark:text-amber-400">{t(locale, 'unpaid')}</span>
                          )}
                          {inv.payments.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedInvoiceId(isExpanded ? null : inv.id)
                              }
                              className="mt-0.5 flex items-center justify-end gap-0.5 text-[11px] text-[#6e6e73] hover:text-[#1d1d1f] ms-auto dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                            >
                              <span>({inv.payments.length})</span>
                              {isExpanded ? (
                                <ChevronUp className="w-3 h-3" />
                              ) : (
                                <ChevronDown className="w-3 h-3" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3 pt-2.5 border-t border-[#f2f2f5] tabular-nums dark:border-[#2c2c2e]">
                        <div>
                          <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                            {t(locale, 'issuedAt')}
                          </div>
                          <div className="text-[12.5px] text-[#1d1d1f] mt-0.5 dark:text-[#f5f5f7]">
                            {formatDate(inv.issuedAt, calendar, locale)}
                          </div>
                          {inv.dueDate && (
                            <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                              {t(locale, 'finPrintDueDate')}:{' '}
                              {formatDate(inv.dueDate, calendar, locale)}
                            </div>
                          )}
                        </div>

                        <div className="text-end">
                          <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                            {t(locale, 'total')}
                          </div>
                          <div className="font-mono font-semibold text-[14px] text-[#1d1d1f] mt-0.5 dark:text-[#f5f5f7]">
                            {formatMoney(inv.totalUsd, currency, locale)}
                          </div>
                          {inv.currencyCode && inv.currencyCode !== currency && (
                            <div className="text-[11px] font-mono text-[#0071e3] tabular-nums dark:text-[#2997ff]">
                              {formatMoneyAtRate(
                                inv.totalUsd,
                                inv.currencyCode,
                                locale,
                                inv.fxRateAtIssue,
                              )}{' '}
                              ({inv.currencyCode})
                            </div>
                          )}
                          {typeof inv.fxGainLossUsd === 'number' &&
                            Math.abs(inv.fxGainLossUsd) >= 0.01 && (
                              <div
                                className={`text-[11px] font-mono tabular-nums ${
                                  inv.fxGainLossUsd > 0
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-rose-700 dark:text-rose-400'
                                }`}
                              >
                                {locale === 'fa'
                                  ? inv.fxGainLossUsd > 0
                                    ? 'سود تسعیر: +'
                                    : 'زیان تسعیر: -'
                                  : inv.fxGainLossUsd > 0
                                    ? 'FX Gain: +'
                                    : 'FX Loss: -'}
                                {formatMoney(
                                  Math.abs(inv.fxGainLossUsd),
                                  currency,
                                  locale,
                                )}
                              </div>
                            )}
                          {creditedUsd > 0.005 && (
                            <div className="text-[11px] text-rose-700 dark:text-rose-400">
                              {t(locale, 'finCreditedAmount')}:{' '}
                              {formatMoney(creditedUsd, currency, locale)}
                            </div>
                          )}
                          {remainingUsd > 0.005 ? (
                            <div className="text-[11px] text-amber-700 dark:text-amber-400">
                              {t(locale, 'finRemainingBalance')}:{' '}
                              {formatMoney(remainingUsd, currency, locale)}
                            </div>
                          ) : (
                            <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                              {t(locale, 'tax')} {(inv.taxRate * 100).toFixed(1)}%
                            </div>
                          )}
                        </div>
                      </div>

                      {isExpanded && inv.payments.length > 0 && (
                        <div className="pt-2.5 border-t border-[#f2f2f5] space-y-1.5 dark:border-[#2c2c2e]">
                          <div className="text-[11px] font-semibold text-[#6e6e73] dark:text-[#a1a1a6]">
                            {t(locale, 'finPaymentHistoryTitle')}
                          </div>
                          {inv.payments.map((pay) => (
                            <div
                              key={pay.id}
                              className="flex items-center justify-between gap-2 text-[11.5px] bg-[#f5f5f7]/70 rounded-[10px] px-2.5 py-1.5 dark:bg-[#2c2c2e]/70"
                            >
                              <div className="min-w-0 truncate text-[#424245] dark:text-[#d1d1d6]">
                                <span className="font-mono font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                                  {pay.reference}
                                </span>{' '}
                                · {tPaymentMethod(locale, pay.method)}
                              </div>
                              <span className="font-mono tabular-nums font-semibold text-emerald-700 shrink-0 dark:text-emerald-400">
                                {formatMoney(pay.amountUsd, currency, locale)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2.5 border-t border-[#f2f2f5] dark:border-[#2c2c2e]">
                        <button
                          type="button"
                          onClick={() =>
                            openInvoiceQuickTask(
                              inv,
                              party ? pickText(party.name, locale) : undefined,
                            )
                          }
                          title={
                            locale === 'fa'
                              ? 'ثبت پیگیری یا وظیفه برای این فاکتور'
                              : 'Schedule follow-up task for this invoice'
                          }
                          className="px-3 py-1.5 text-[11.5px] font-medium text-[#424245] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full inline-flex items-center gap-1 transition-colors dark:text-[#d1d1d6] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                        >
                          <CalendarClock className="w-3.5 h-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                          <span>{locale === 'fa' ? 'پیگیری' : 'Task'}</span>
                          {(openTasksByInvoiceId.get(inv.id) ?? 0) > 0 && (
                            <span className="px-1.5 rounded-full bg-[#0071e3] text-white text-[10px] tabular-nums">
                              {openTasksByInvoiceId.get(inv.id)}
                            </span>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => setPrintTarget({ invoice: inv })}
                          className="px-3 py-1.5 text-[11.5px] font-medium text-[#424245] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full inline-flex items-center gap-1 transition-colors dark:text-[#d1d1d6] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          {t(locale, 'finPrintPreviewBtn')}
                        </button>

                        {canPay && maxCreditUsd > 0.005 && (
                          <button
                            type="button"
                            onClick={() => openCreditNoteModal(inv)}
                            className="px-3 py-1.5 text-[11.5px] font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-full inline-flex items-center gap-1 transition-colors dark:text-rose-400 dark:bg-rose-500/15 dark:hover:bg-rose-500/25"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            {t(locale, 'finIssueCreditNoteBtn')}
                          </button>
                        )}

                        {canPay &&
                          inv.status !== 'paid' &&
                          inv.status !== 'credited' &&
                          remainingUsd > 0.005 && (
                            <button
                              type="button"
                              onClick={() => openPaymentModal(inv)}
                              className="px-3 py-1.5 text-[11.5px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1 transition-colors"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              {t(locale, 'finRecordPaymentBtn')}
                            </button>
                          )}
                      </div>
                    </div>
                  );
                })}
                </div>
                {invDisplayMode !== 'cards' && (
                  <div className="hidden md:block overflow-x-auto">
                    <table className={`w-full ${invDisplayMode === 'compact' ? 'text-[12.5px]' : 'text-[13.5px]'}`}>
              <thead>
                <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                  <th className={`text-start font-medium ${invDisplayMode === 'compact' ? 'px-4 py-2.5' : 'px-6 py-3.5'}`}>
                    {t(locale, 'invoiceNumber')}
                  </th>
                  <th className={`text-start font-medium ${invDisplayMode === 'compact' ? 'px-3 py-2.5' : 'px-4 py-3.5'}`}>
                    {t(locale, 'party')}
                  </th>
                  <th className={`text-start font-medium ${invDisplayMode === 'compact' ? 'px-3 py-2.5' : 'px-4 py-3.5'}`}>
                    {t(locale, 'issuedAt')}
                  </th>
                  <th className={`text-start font-medium ${invDisplayMode === 'compact' ? 'px-3 py-2.5' : 'px-4 py-3.5'}`}>
                    {t(locale, 'status')}
                  </th>
                  <th className={`text-end font-medium ${invDisplayMode === 'compact' ? 'px-3 py-2.5' : 'px-4 py-3.5'}`}>
                    {t(locale, 'total')}
                  </th>
                  <th className={`text-end font-medium ${invDisplayMode === 'compact' ? 'px-4 py-2.5' : 'px-6 py-3.5'}`}>
                    {t(locale, 'actions')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                {invoicesQuery.items.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-6 py-10 text-center text-[13px] text-[#86868b] dark:text-[#8e8e93]"
                    >
                      {t(locale, 'noResults')}
                    </td>
                  </tr>
                ) : (
                  invoicesQuery.items.map((inv) => {
                    const party = state.parties.find((p) => p.id === inv.partyId);
                    const linkedProject = inv.projectId
                      ? state.projects.find((pr) => pr.id === inv.projectId)
                      : undefined;
                    const linkedQuote = inv.quoteId
                      ? state.quotes.find((qt) => qt.id === inv.quoteId)
                      : undefined;
                    const creditedUsd = inv.creditedUsd ?? 0;
                    const maxCreditUsd = Math.max(
                      0,
                      Number((inv.totalUsd - creditedUsd).toFixed(2)),
                    );
                    const remainingUsd = Math.max(
                      0,
                      Number((inv.totalUsd - creditedUsd - inv.paidUsd).toFixed(2)),
                    );
                    const isExpanded = expandedInvoiceId === inv.id;
                    const isCompact = invDisplayMode === 'compact';
                    const cellPy = isCompact ? 'py-2' : 'py-4';
                    const cellPx = isCompact ? 'px-3' : 'px-4';
                    const edgePx = isCompact ? 'px-4' : 'px-6';

                    return (
                      <Fragment key={inv.id}>
                        <tr className="hover:bg-[#f5f5f7]/60 transition-colors dark:hover:bg-[#2c2c2e]/60">
                          <td className={`${edgePx} ${cellPy} whitespace-nowrap`}>
                            <button
                              type="button"
                              onClick={() => setSelectedInvoiceId(inv.id)}
                              className={`font-mono font-semibold text-[#1d1d1f] hover:text-[#0066cc] transition-colors text-start dark:text-[#f5f5f7] dark:hover:text-[#2997ff] ${isCompact ? 'text-[12px]' : 'text-[13px]'}`}
                            >
                              {inv.number}
                            </button>
                            {!isCompact && linkedProject && (
                              <div className="text-[11.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                                {t(locale, 'projectsSourceProject')} ·{' '}
                                {linkedProject.code}
                              </div>
                            )}
                            {!isCompact && linkedQuote && (
                              <div className="text-[11.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                                {t(locale, 'finSourceQuote')} · {linkedQuote.number}
                              </div>
                            )}
                          </td>
                          <td className={`${cellPx} ${cellPy} text-[#1d1d1f] font-medium dark:text-[#f5f5f7]`}>
                            <div>{party ? pickText(party.name, locale) : '—'}</div>
                            {inv.ownerDisplayName && (
                              <div className="text-[11px] text-[#6e6e73] font-normal mt-0.5 dark:text-[#a1a1a6]">
                                {inv.ownerDisplayName}
                              </div>
                            )}
                          </td>
                          <td className={`${cellPx} ${cellPy} text-[12px] text-[#6e6e73] tabular-nums whitespace-nowrap dark:text-[#a1a1a6]`}>
                            <div>{formatDate(inv.issuedAt, calendar, locale)}</div>
                            {!isCompact && inv.dueDate && (
                              <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                                {t(locale, 'finPrintDueDate')}:{' '}
                                {formatDate(inv.dueDate, calendar, locale)}
                              </div>
                            )}
                          </td>
                          <td className={`${cellPx} ${cellPy} whitespace-nowrap text-[12px] font-medium`}>
                            {inv.status === 'credited' ? (
                              <span className="text-rose-700 dark:text-rose-400">
                                {t(locale, 'finStatusCredited')}
                              </span>
                            ) : inv.status === 'paid' ? (
                              <span className="text-emerald-700 dark:text-emerald-400">
                                {t(locale, 'markPaid')}
                              </span>
                            ) : inv.status === 'partial' ? (
                              <span className="text-[#0066cc] dark:text-[#2997ff]">
                                {t(locale, 'finPartialStatus')}
                              </span>
                            ) : (
                              <span className="text-amber-700 dark:text-amber-400">
                                {t(locale, 'unpaid')}
                              </span>
                            )}
                            {inv.payments.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedInvoiceId(isExpanded ? null : inv.id)
                                }
                                className="ms-2 inline-flex items-center gap-0.5 text-[11.5px] text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                              >
                                ({inv.payments.length})
                                {isExpanded ? (
                                  <ChevronUp className="w-3 h-3" />
                                ) : (
                                  <ChevronDown className="w-3 h-3" />
                                )}
                              </button>
                            )}
                          </td>
                          <td className={`${cellPx} ${cellPy} text-end tabular-nums whitespace-nowrap`}>
                            <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                              {formatMoney(inv.totalUsd, currency, locale)}
                            </div>
                            {inv.currencyCode && inv.currencyCode !== currency && (
                              <div className="text-[11px] font-mono text-[#0071e3] dark:text-[#2997ff]">
                                {formatMoneyAtRate(
                                  inv.totalUsd,
                                  inv.currencyCode,
                                  locale,
                                  inv.fxRateAtIssue,
                                )}{' '}
                                ({inv.currencyCode})
                              </div>
                            )}
                            {!isCompact &&
                              typeof inv.fxGainLossUsd === 'number' &&
                              Math.abs(inv.fxGainLossUsd) >= 0.01 && (
                                <div
                                  className={`text-[11px] font-mono ${
                                    inv.fxGainLossUsd > 0
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-rose-700 dark:text-rose-400'
                                  }`}
                                >
                                  {locale === 'fa'
                                    ? inv.fxGainLossUsd > 0
                                      ? 'سود تسعیر: +'
                                      : 'زیان تسعیر: -'
                                    : inv.fxGainLossUsd > 0
                                      ? 'FX Gain: +'
                                      : 'FX Loss: -'}
                                  {formatMoney(
                                    Math.abs(inv.fxGainLossUsd),
                                    currency,
                                    locale,
                                  )}
                                </div>
                              )}
                            {!isCompact && creditedUsd > 0.005 && (
                              <div className="text-[11.5px] text-rose-700 dark:text-rose-400">
                                {t(locale, 'finCreditedAmount')}:{' '}
                                {formatMoney(creditedUsd, currency, locale)}
                              </div>
                            )}
                            {remainingUsd > 0.005 ? (
                              <div className="text-[11px] text-amber-700 dark:text-amber-400">
                                {t(locale, 'finRemainingBalance')}:{' '}
                                {formatMoney(remainingUsd, currency, locale)}
                              </div>
                            ) : (
                              !isCompact && (
                                <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                                  {t(locale, 'tax')} {(inv.taxRate * 100).toFixed(1)}%
                                </div>
                              )
                            )}
                          </td>
                          <td className={`${edgePx} ${cellPy} text-end whitespace-nowrap`}>
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  openInvoiceQuickTask(
                                    inv,
                                    party ? pickText(party.name, locale) : undefined,
                                  )
                                }
                                title={
                                  locale === 'fa'
                                    ? 'ثبت پیگیری یا وظیفه برای این فاکتور'
                                    : 'Schedule follow-up task for this invoice'
                                }
                                className={`${isCompact ? 'px-2.5 py-1 text-[11.5px]' : 'px-3 py-1.5 text-[12px]'} font-medium text-[#424245] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full inline-flex items-center gap-1 transition-colors dark:text-[#d1d1d6] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]`}
                              >
                                <CalendarClock className="w-3.5 h-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                                {!isCompact && (locale === 'fa' ? 'پیگیری' : 'Task')}
                                {(openTasksByInvoiceId.get(inv.id) ?? 0) > 0 && (
                                  <span className="px-1.5 rounded-full bg-[#0071e3] text-white text-[10px] tabular-nums">
                                    {openTasksByInvoiceId.get(inv.id)}
                                  </span>
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => setPrintTarget({ invoice: inv })}
                                title={t(locale, 'finPrintPreviewBtn')}
                                className={`${isCompact ? 'px-2.5 py-1 text-[11.5px]' : 'px-3 py-1.5 text-[12px]'} font-medium text-[#424245] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full inline-flex items-center gap-1 transition-colors dark:text-[#d1d1d6] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]`}
                              >
                                <Printer className="w-3.5 h-3.5" />
                                {!isCompact && t(locale, 'finPrintPreviewBtn')}
                              </button>

                              {isCloudEdition &&
                                authToken &&
                                inv.status !== 'paid' &&
                                inv.status !== 'credited' &&
                                remainingUsd > 0.005 && (
                                  <button
                                    type="button"
                                    disabled={payLinkBusyId === inv.id}
                                    onClick={() => void handleCopyInvoicePayLink(inv)}
                                    title={
                                      locale === 'fa'
                                        ? 'کپی لینک پرداخت آنلاین'
                                        : 'Copy Online Payment Link'
                                    }
                                    className={`${isCompact ? 'px-2.5 py-1 text-[11.5px]' : 'px-3 py-1.5 text-[12px]'} font-medium text-[#0071e3] bg-[#0071e3]/10 hover:bg-[#0071e3]/15 rounded-full inline-flex items-center gap-1 transition-colors disabled:opacity-60 dark:text-[#2997ff]`}
                                  >
                                    {copiedPayLinkId === inv.id ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                    ) : (
                                      <Link2 className="w-3.5 h-3.5" />
                                    )}
                                    {!isCompact &&
                                      (copiedPayLinkId === inv.id
                                        ? locale === 'fa'
                                          ? 'کپی شد'
                                          : 'Copied'
                                        : locale === 'fa'
                                          ? 'لینک پرداخت'
                                          : 'Pay Link')}
                                  </button>
                                )}

                              {canPay && maxCreditUsd > 0.005 && (
                                <button
                                  type="button"
                                  onClick={() => openCreditNoteModal(inv)}
                                  title={t(locale, 'finIssueCreditNoteBtn')}
                                  className={`${isCompact ? 'px-2.5 py-1 text-[11.5px]' : 'px-3 py-1.5 text-[12px]'} font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-full inline-flex items-center gap-1 transition-colors dark:text-rose-400 dark:bg-rose-500/15 dark:hover:bg-rose-500/25`}
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  {!isCompact && t(locale, 'finIssueCreditNoteBtn')}
                                </button>
                              )}

                              {canPay &&
                                inv.status !== 'paid' &&
                                inv.status !== 'credited' &&
                                remainingUsd > 0.005 && (
                                  <button
                                    type="button"
                                    onClick={() => openPaymentModal(inv)}
                                    className={`${isCompact ? 'px-2.5 py-1 text-[11.5px]' : 'px-3.5 py-1.5 text-[12px]'} font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1 transition-colors`}
                                  >
                                    <CreditCard className="w-3.5 h-3.5" />
                                    {t(locale, 'finRecordPaymentBtn')}
                                  </button>
                                )}
                            </div>
                          </td>
                        </tr>

                        {isExpanded && inv.payments.length > 0 && (
                          <tr key={`${inv.id}-history`} className="bg-[#f5f5f7]/40 dark:bg-[#2c2c2e]/40">
                            <td colSpan={6} className="px-6 py-3.5">
                              <div className="text-[12px] font-semibold text-[#6e6e73] mb-2 dark:text-[#a1a1a6]">
                                {t(locale, 'finPaymentHistoryTitle')}
                              </div>
                              <div className="space-y-1.5">
                                {inv.payments.map((pay) => (
                                  <div
                                    key={pay.id}
                                    className="flex flex-wrap items-center justify-between gap-3 text-[12.5px] bg-white border border-[#d2d2d7]/50 rounded-[12px] px-4 py-2 dark:bg-[#1c1c1e] dark:border-[#38383a]/50"
                                  >
                                    <div className="flex flex-wrap items-center gap-2 text-[#424245] dark:text-[#d1d1d6]">
                                      <span className="font-mono font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                                        {pay.reference}
                                      </span>
                                      <span>·</span>
                                      <span>{tPaymentMethod(locale, pay.method)}</span>
                                      <span>·</span>
                                      <span className="tabular-nums text-[#6e6e73] dark:text-[#a1a1a6]">
                                        {formatDate(pay.paidAt, calendar, locale, true)}
                                      </span>
                                      {pay.note && (
                                        <>
                                          <span>·</span>
                                          <span className="text-[#6e6e73] dark:text-[#a1a1a6]">
                                            {pay.note}
                                          </span>
                                        </>
                                      )}
                                    </div>
                                    <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                                      {formatMoney(pay.amountUsd, currency, locale)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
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
              page={invoicesQuery.page}
              pageSize={invoicesQuery.pageSize}
              total={invoicesQuery.total}
              totalPages={invoicesQuery.totalPages}
              loading={invoicesQuery.loading}
              onPageChange={setInvPage}
              onPageSizeChange={setInvPageSize}
            />
          </div>
        </div>
      )}

      {/* ==================== TAB 2: QUOTES & ESTIMATES ==================== */}
      {tab === 'quotes' && (
        <div className="space-y-3">
          <CollapsibleFilterBar
            locale={locale}
            searchValue={qtQuery}
            onSearchChange={(val) => {
              setQtQuery(val);
              setQtPage(1);
            }}
            searchPlaceholder={t(locale, 'pagSearchRecordsPh')}
            activeFilterCount={
              (qtStatus !== 'all' ? 1 : 0) +
              (canManageOwners && qtOwnerFilter !== 'all' ? 1 : 0)
            }
            onResetFilters={() => {
              setQtStatus('all');
              setQtOwnerFilter('all');
              setQtQuery('');
              setQtPage(1);
            }}
            endActions={
              <div className="flex items-center gap-2">
                <div className="hidden md:inline-flex">
                  <ViewModeSwitcher
                    value={qtDisplayMode}
                    onChange={setQtDisplayMode}
                    locale={locale}
                  />
                </div>
                <button
                  type="button"
                  disabled={quotesQuery.items.length === 0}
                  onClick={() => {
                    const isFa = locale === 'fa';
                    downloadCsvRows(
                      'brandyar-quotes',
                      isFa
                        ? ['شماره پیش‌فاکتور', 'مشتری / طرف‌حساب', 'اعتبار تا', 'وضعیت', 'مبلغ کل', 'مالیات %']
                        : ['Quote #', 'Customer', 'Valid Until', 'Status', 'Total', 'Tax %'],
                      quotesQuery.items.map((qt) => {
                        const party = state.parties.find((p) => p.id === qt.partyId);
                        return [
                          qt.number,
                          party ? pickText(party.name, locale) : '',
                          formatDate(qt.validUntil, calendar, locale),
                          tQuoteStatus(locale, qt.status),
                          formatMoney(qt.totalUsd, currency, locale),
                          `${(qt.taxRate * 100).toFixed(1)}%`,
                        ];
                      }),
                    );
                  }}
                  title={locale === 'fa' ? 'خروجی اکسل (CSV) پیش‌فاکتورها' : 'Export quotes to CSV'}
                  aria-label={locale === 'fa' ? 'خروجی اکسل (CSV) پیش‌فاکتورها' : 'Export quotes to CSV'}
                  className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-white border border-[#d2d2d7] hover:border-[#86868b] text-[#1d1d1f] disabled:opacity-40 transition-colors dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366] dark:text-[#f5f5f7]"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              </div>
            }
          >
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={qtStatus}
                onChange={(e) => {
                  setQtStatus(e.target.value as 'all' | QuoteStatus);
                  setQtPage(1);
                }}
                className="h-9 rounded-full bg-white border border-[#d2d2d7] ps-3.5 pe-7 text-[12.5px] text-[#1d1d1f] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
              >
                <option value="all">{t(locale, 'all')}</option>
                {(['draft', 'sent', 'accepted', 'declined', 'converted'] as const).map(
                  (st) => (
                    <option key={st} value={st}>
                      {tQuoteStatus(locale, st)}
                    </option>
                  ),
                )}
              </select>

              {canManageOwners && (
                <select
                  aria-label={
                    locale === 'fa' ? 'فیلتر کارشناس مسئول' : 'Filter by owner'
                  }
                  value={qtOwnerFilter}
                  onChange={(e) => {
                    setQtOwnerFilter(e.target.value);
                    setQtPage(1);
                  }}
                  className="h-9 rounded-full bg-white border border-[#d2d2d7] ps-3.5 pe-7 text-[12.5px] text-[#1d1d1f] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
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
            </div>
          </CollapsibleFilterBar>

          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            {quotesQuery.items.length === 0 ? (
              <div className="px-6 py-12 text-center text-[13.5px] text-[#86868b] dark:text-[#8e8e93]">
                {qtQuery || qtStatus !== 'all' || qtOwnerFilter !== 'all'
                  ? t(locale, 'noResults')
                  : t(locale, 'finNoQuotesYet')}
              </div>
            ) : (
              <>
                <div
                  className={
                    qtDisplayMode === 'cards'
                      ? 'p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 bg-[#fbfbfd]/50 dark:bg-[#161618]'
                      : 'p-3 grid grid-cols-1 gap-3 bg-[#fbfbfd]/50 dark:bg-[#161618] md:hidden'
                  }
                >
                  {quotesQuery.items.map((qt) => {
                const party = state.parties.find((p) => p.id === qt.partyId);
                const linkedInv = qt.linkedInvoiceId
                  ? state.invoices.find((i) => i.id === qt.linkedInvoiceId)
                  : undefined;
                return (
                  <div
                    key={qt.id}
                    className="rounded-[16px] border border-[#e5e5ea] bg-white p-4 hover:border-[#c7c7cc] hover:shadow-[0_4px_16px_rgba(0,0,0,0.04)] transition-all flex flex-col justify-between gap-3 dark:border-[#2c2c2e] dark:bg-[#1c1c1e]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {qt.number}
                        </div>
                        <div className="text-[13px] font-medium text-[#424245] truncate mt-0.5 dark:text-[#d1d1d6]">
                          {party ? pickText(party.name, locale) : '—'}
                        </div>
                        {qt.ownerDisplayName && (
                          <div className="text-[11px] text-[#6e6e73] truncate mt-0.5 dark:text-[#a1a1a6]">
                            {locale === 'fa' ? 'مسئول: ' : 'Owner: '}
                            {qt.ownerDisplayName}
                          </div>
                        )}
                        {linkedInv && (
                          <div className="text-[11px] text-emerald-700 font-mono mt-0.5 dark:text-emerald-400">
                            → {linkedInv.number}
                          </div>
                        )}
                      </div>
                      <div className="shrink-0">
                        {qt.status === 'converted' || !canWriteQuotes ? (
                          <span
                            className={`text-[12px] font-medium ${
                              qt.status === 'converted'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : qt.status === 'declined'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-[#0066cc] dark:text-[#2997ff]'
                            }`}
                          >
                            {tQuoteStatus(locale, qt.status)}
                          </span>
                        ) : (
                          <select
                            value={qt.status}
                            onChange={(e) =>
                              updateQuoteStatus(
                                qt.id,
                                e.target.value as Exclude<QuoteStatus, 'converted'>,
                              )
                            }
                            className="px-2.5 py-1 text-[11.5px] bg-[#f5f5f7]/80 border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:outline-none focus:bg-white focus:border-[#0071e3] dark:bg-[#2c2c2e]/80 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
                          >
                            {EDITABLE_QUOTE_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {tQuoteStatus(locale, st)}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-2.5 border-t border-[#f2f2f5] tabular-nums dark:border-[#2c2c2e]">
                      <div>
                        <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                          {t(locale, 'finValidUntil')}
                        </div>
                        <div className="text-[12.5px] text-[#1d1d1f] mt-0.5 dark:text-[#f5f5f7]">
                          {formatDate(qt.validUntil, calendar, locale)}
                        </div>
                      </div>
                      <div className="text-end">
                        <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                          {t(locale, 'total')}
                        </div>
                        <div className="font-mono font-semibold text-[14px] text-[#1d1d1f] mt-0.5 dark:text-[#f5f5f7]">
                          {formatMoney(qt.totalUsd, currency, locale)}
                        </div>
                        <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          {t(locale, 'tax')} {(qt.taxRate * 100).toFixed(1)}%
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2.5 border-t border-[#f2f2f5] dark:border-[#2c2c2e]">
                      <button
                        type="button"
                        onClick={() => setPrintTarget({ quote: qt })}
                        className="px-3 py-1.5 text-[11.5px] font-medium text-[#424245] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full inline-flex items-center gap-1 transition-colors whitespace-nowrap dark:text-[#d1d1d6] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        {t(locale, 'finPrintPreviewBtn')}
                      </button>
                      {canWriteQuotes &&
                        (qt.status === 'draft' || qt.status === 'sent') && (
                          <button
                            type="button"
                            onClick={() => openEditQuote(qt)}
                            className="px-2.5 py-1.5 text-[11.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full inline-flex items-center gap-1 transition-colors whitespace-nowrap dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>{locale === 'fa' ? 'ویرایش' : 'Edit'}</span>
                          </button>
                        )}
                      {canWriteQuotes &&
                        isModuleEnabled('sales') &&
                        qt.status !== 'converted' && (
                          <button
                            type="button"
                            disabled={convertingQuoteToOrderId === qt.id}
                            onClick={() => void handleConvertQuoteToOrder(qt.id)}
                            title={
                              locale === 'fa'
                                ? 'تبدیل پیش‌فاکتور به سفارش فروش (با اتصال به انبار و پروژه)'
                                : 'Convert quote to sales order (links inventory & projects)'
                            }
                            className="px-3 py-1.5 text-[11.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] disabled:opacity-60 rounded-full inline-flex items-center gap-1 transition-colors whitespace-nowrap dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                          >
                            <ShoppingBag className="w-3.5 h-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                            <span>
                              {convertingQuoteToOrderId === qt.id
                                ? t(locale, 'savingEllipsis')
                                : locale === 'fa'
                                  ? 'سفارش فروش'
                                  : 'To Order'}
                            </span>
                          </button>
                        )}
                      {canConvertQuotes && qt.status !== 'converted' && (
                        <button
                          type="button"
                          disabled={convertingQuoteId === qt.id}
                          onClick={() => handleConvertQuote(qt.id)}
                          className="px-3 py-1.5 text-[11.5px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-60 rounded-full inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          {t(locale, 'finConvertToInvoiceBtn')}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
                </div>
                {qtDisplayMode !== 'cards' && (
                  <div className="hidden md:block overflow-x-auto">
                    <table className={`w-full ${qtDisplayMode === 'compact' ? 'text-[12.5px]' : 'text-[13.5px]'}`}>
                <thead>
                  <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                    <th className={`text-start font-medium ${qtDisplayMode === 'compact' ? 'px-4 py-2.5' : 'px-6 py-3.5'}`}>
                      {t(locale, 'finQuoteNumber')}
                    </th>
                    <th className={`text-start font-medium ${qtDisplayMode === 'compact' ? 'px-3 py-2.5' : 'px-4 py-3.5'}`}>
                      {t(locale, 'party')}
                    </th>
                    <th className={`text-start font-medium ${qtDisplayMode === 'compact' ? 'px-3 py-2.5' : 'px-4 py-3.5'}`}>
                      {t(locale, 'finValidUntil')}
                    </th>
                    <th className={`text-start font-medium ${qtDisplayMode === 'compact' ? 'px-3 py-2.5' : 'px-4 py-3.5'}`}>
                      {t(locale, 'status')}
                    </th>
                    <th className={`text-end font-medium ${qtDisplayMode === 'compact' ? 'px-3 py-2.5' : 'px-4 py-3.5'}`}>
                      {t(locale, 'total')}
                    </th>
                    <th className={`text-end font-medium ${qtDisplayMode === 'compact' ? 'px-4 py-2.5' : 'px-6 py-3.5'}`}>
                      {t(locale, 'actions')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                  {quotesQuery.items.map((qt) => {
                    const party = state.parties.find((p) => p.id === qt.partyId);
                    const linkedInv = qt.linkedInvoiceId
                      ? state.invoices.find((i) => i.id === qt.linkedInvoiceId)
                      : undefined;
                    const isCompact = qtDisplayMode === 'compact';
                    const cellPy = isCompact ? 'py-2' : 'py-4';
                    const cellPx = isCompact ? 'px-3' : 'px-4';
                    const edgePx = isCompact ? 'px-4' : 'px-6';
                    return (
                      <tr
                        key={qt.id}
                        className="hover:bg-[#f5f5f7]/60 transition-colors dark:hover:bg-[#2c2c2e]/60"
                      >
                        <td className={`${edgePx} ${cellPy} whitespace-nowrap`}>
                          <div className={`font-mono font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] ${isCompact ? 'text-[12px]' : 'text-[13px]'}`}>
                            {qt.number}
                          </div>
                          {!isCompact && linkedInv && (
                            <div className="text-[11.5px] text-emerald-700 font-mono mt-0.5 dark:text-emerald-400">
                              → {linkedInv.number}
                            </div>
                          )}
                        </td>
                        <td className={`${cellPx} ${cellPy} text-[#1d1d1f] font-medium dark:text-[#f5f5f7]`}>
                          <div>{party ? pickText(party.name, locale) : '—'}</div>
                          {qt.ownerDisplayName && (
                            <div className="text-[11px] text-[#6e6e73] font-normal mt-0.5 dark:text-[#a1a1a6]">
                              {qt.ownerDisplayName}
                            </div>
                          )}
                        </td>
                        <td className={`${cellPx} ${cellPy} text-[12px] text-[#6e6e73] tabular-nums whitespace-nowrap dark:text-[#a1a1a6]`}>
                          {formatDate(qt.validUntil, calendar, locale)}
                        </td>
                        <td className={`${cellPx} ${cellPy} whitespace-nowrap`}>
                          {qt.status === 'converted' || !canWriteQuotes ? (
                            <span
                              className={`text-[12px] font-medium ${
                                qt.status === 'converted'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : qt.status === 'declined'
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : 'text-[#0066cc] dark:text-[#2997ff]'
                              }`}
                            >
                              {tQuoteStatus(locale, qt.status)}
                            </span>
                          ) : (
                            <select
                              value={qt.status}
                              onChange={(e) =>
                                updateQuoteStatus(
                                  qt.id,
                                  e.target.value as Exclude<
                                    QuoteStatus,
                                    'converted'
                                  >,
                                )
                              }
                              className={`${isCompact ? 'px-2.5 py-0.5 text-[11.5px]' : 'px-3 py-1 text-[12px]'} bg-[#f5f5f7]/80 border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:outline-none focus:bg-white focus:border-[#0071e3] transition-colors dark:bg-[#2c2c2e]/80 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]`}
                            >
                              {EDITABLE_QUOTE_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {tQuoteStatus(locale, st)}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                        <td className={`${cellPx} ${cellPy} text-end tabular-nums whitespace-nowrap`}>
                          <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                            {formatMoney(qt.totalUsd, currency, locale)}
                          </div>
                          {!isCompact && (
                            <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                              {t(locale, 'tax')} {(qt.taxRate * 100).toFixed(1)}%
                            </div>
                          )}
                        </td>
                        <td className={`${edgePx} ${cellPy} text-end whitespace-nowrap`}>
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPrintTarget({ quote: qt })}
                              title={t(locale, 'finPrintPreviewBtn')}
                              className={`${isCompact ? 'px-2.5 py-1 text-[11.5px]' : 'px-3 py-1.5 text-[12px]'} font-medium text-[#424245] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full inline-flex items-center gap-1 transition-colors whitespace-nowrap dark:text-[#d1d1d6] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]`}
                            >
                              <Printer className="w-3.5 h-3.5" />
                              {!isCompact && t(locale, 'finPrintPreviewBtn')}
                            </button>
                            {canWriteQuotes &&
                              (qt.status === 'draft' || qt.status === 'sent') && (
                                <button
                                  type="button"
                                  onClick={() => openEditQuote(qt)}
                                  title={locale === 'fa' ? 'ویرایش پیش‌فاکتور' : 'Edit quote'}
                                  className={`${isCompact ? 'px-2 py-1 text-[11.5px]' : 'px-2.5 py-1.5 text-[12px]'} font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full inline-flex items-center gap-1 transition-colors whitespace-nowrap dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]`}
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  {!isCompact && <span>{locale === 'fa' ? 'ویرایش' : 'Edit'}</span>}
                                </button>
                              )}
                            {canWriteQuotes &&
                              isModuleEnabled('sales') &&
                              qt.status !== 'converted' && (
                                <button
                                  type="button"
                                  disabled={convertingQuoteToOrderId === qt.id}
                                  onClick={() => void handleConvertQuoteToOrder(qt.id)}
                                  title={
                                    locale === 'fa'
                                      ? 'تبدیل پیش‌فاکتور به سفارش فروش'
                                      : 'Convert quote to sales order'
                                  }
                                  className={`${isCompact ? 'px-2.5 py-1 text-[11.5px]' : 'px-3 py-1.5 text-[12px]'} font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] disabled:opacity-60 rounded-full inline-flex items-center gap-1 transition-colors whitespace-nowrap dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]`}
                                >
                                  <ShoppingBag className="w-3.5 h-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                                  <span>
                                    {convertingQuoteToOrderId === qt.id
                                      ? t(locale, 'savingEllipsis')
                                      : locale === 'fa'
                                        ? 'سفارش'
                                        : 'Order'}
                                  </span>
                                </button>
                              )}
                            {canConvertQuotes && qt.status !== 'converted' && (
                              <button
                                type="button"
                                disabled={convertingQuoteId === qt.id}
                                onClick={() => handleConvertQuote(qt.id)}
                                className={`${isCompact ? 'px-2.5 py-1 text-[11.5px]' : 'px-3.5 py-1.5 text-[12px]'} font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-60 rounded-full inline-flex items-center gap-1 transition-colors whitespace-nowrap`}
                              >
                                <FileText className="w-3.5 h-3.5" />
                                {t(locale, 'finConvertToInvoiceBtn')}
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
              </>
            )}
            <PaginationBar
              page={quotesQuery.page}
              pageSize={quotesQuery.pageSize}
              total={quotesQuery.total}
              totalPages={quotesQuery.totalPages}
              loading={quotesQuery.loading}
              onPageChange={setQtPage}
              onPageSizeChange={setQtPageSize}
            />
          </div>
        </div>
      )}

      {/* ==================== TAB 2B: CREDIT NOTES & REFUNDS ==================== */}
      {tab === 'creditNotes' && (
        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="px-4 py-3 border-b border-[#e5e5ea] bg-[#fbfbfd] flex flex-wrap items-center justify-between gap-3 dark:border-[#2c2c2e] dark:bg-[#161618]">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-[#86868b] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none dark:text-[#8e8e93]" />
              <input
                type="text"
                value={cnQuery}
                onChange={(e) => {
                  setCnQuery(e.target.value);
                  setCnPage(1);
                }}
                placeholder={t(locale, 'pagSearchRecordsPh')}
                className="w-full h-9 rounded-full bg-white border border-[#d2d2d7] ps-9 pe-4 text-[13px] text-[#1d1d1f] placeholder:text-[#86868b] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7] dark:placeholder:text-[#8e8e93]"
              />
            </div>
          </div>

          <ResponsiveDataView
            items={creditNotesQuery.items}
            keyExtractor={(cn) => cn.id}
            mobileListClassName="p-3 space-y-2.5 bg-[#fbfbfd]/50 dark:bg-[#161618]"
            emptyState={
              <div className="px-6 py-12 text-center text-[13.5px] text-[#86868b] dark:text-[#8e8e93]">
                {cnQuery ? t(locale, 'noResults') : t(locale, 'finNoCreditNotesYet')}
              </div>
            }
            renderMobileCard={(cn) => {
              const party = state.parties.find((p) => p.id === cn.partyId);
              const inv = state.invoices.find((i) => i.id === cn.invoiceId);
              return (
                <div className="bg-white border border-[#e5e5ea] rounded-[14px] p-3.5 space-y-2 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[13px] font-semibold text-rose-700 dark:text-rose-400">
                          {cn.number}
                        </span>
                        <span className="text-[11.5px] text-[#86868b] tabular-nums dark:text-[#8e8e93]">
                          {formatDate(cn.issuedAt, calendar, locale)}
                        </span>
                      </div>
                      <div className="text-[13px] font-medium text-[#1d1d1f] truncate mt-0.5 dark:text-[#f5f5f7]">
                        {party ? pickText(party.name, locale) : '—'}
                      </div>
                    </div>
                    <div className="text-end shrink-0 tabular-nums">
                      <div className="font-mono text-[14px] font-semibold text-rose-700 dark:text-rose-400">
                        -{formatMoney(cn.totalUsd, currency, locale)}
                      </div>
                      <div className="font-mono text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        {inv?.number ?? cn.invoiceId}
                      </div>
                    </div>
                  </div>
                  <div className="text-[12.5px] text-[#424245] dark:text-[#d1d1d6]">
                    {cn.reason}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#f2f2f5] text-[11.5px] text-[#86868b] tabular-nums dark:border-[#2c2c2e] dark:text-[#8e8e93]">
                    <div className="flex flex-wrap items-center gap-2">
                      {cn.arReducedUsd > 0 && (
                        <span>
                          {t(locale, 'finCreditArHint')}:{' '}
                          {formatMoney(cn.arReducedUsd, currency, locale)}
                        </span>
                      )}
                      {cn.refundUsd > 0 && (
                        <span>
                          {t(locale, 'finCreditRefundHint')}:{' '}
                          {formatMoney(cn.refundUsd, currency, locale)}
                        </span>
                      )}
                    </div>
                    <span>{cn.createdByName}</span>
                  </div>
                </div>
              );
            }}
            renderDesktopTable={() => (
              <div className="overflow-x-auto">
                <table className="w-full text-[13.5px]">
                  <thead>
                    <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                      <th className="text-start font-medium px-6 py-3.5">
                        {t(locale, 'finCreditNoteNumber')}
                      </th>
                      <th className="text-start font-medium px-4 py-3.5">
                        {t(locale, 'finSourceInvoice')}
                      </th>
                      <th className="text-start font-medium px-4 py-3.5">
                        {t(locale, 'party')}
                      </th>
                      <th className="text-start font-medium px-4 py-3.5">
                        {t(locale, 'finCreditReasonLabel')}
                      </th>
                      <th className="text-end font-medium px-6 py-3.5">
                        {t(locale, 'total')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                    {creditNotesQuery.items.map((cn) => {
                      const party = state.parties.find((p) => p.id === cn.partyId);
                      const inv = state.invoices.find((i) => i.id === cn.invoiceId);
                      return (
                        <tr
                          key={cn.id}
                          className="hover:bg-[#f5f5f7]/60 transition-colors dark:hover:bg-[#2c2c2e]/60"
                        >
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="font-mono text-[13px] font-semibold text-rose-700 dark:text-rose-400">
                              {cn.number}
                            </div>
                            <div className="text-[11.5px] text-[#86868b] tabular-nums dark:text-[#8e8e93]">
                              {formatDate(cn.issuedAt, calendar, locale)}
                            </div>
                          </td>
                          <td className="px-4 py-4 font-mono text-[13px] text-[#1d1d1f] whitespace-nowrap dark:text-[#f5f5f7]">
                            {inv?.number ?? cn.invoiceId}
                          </td>
                          <td className="px-4 py-4 font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                            {party ? pickText(party.name, locale) : '—'}
                          </td>
                          <td className="px-4 py-4 text-[#424245] dark:text-[#d1d1d6]">
                            <div>{cn.reason}</div>
                            <div className="text-[11.5px] text-[#86868b] mt-0.5 tabular-nums dark:text-[#8e8e93]">
                              {cn.arReducedUsd > 0 && (
                                <span className="me-3">
                                  {t(locale, 'finCreditArHint')}:{' '}
                                  {formatMoney(cn.arReducedUsd, currency, locale)}
                                </span>
                              )}
                              {cn.refundUsd > 0 && (
                                <span>
                                  {t(locale, 'finCreditRefundHint')}:{' '}
                                  {formatMoney(cn.refundUsd, currency, locale)}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-4 text-end tabular-nums whitespace-nowrap">
                            <div className="font-semibold text-rose-700 dark:text-rose-400">
                              -{formatMoney(cn.totalUsd, currency, locale)}
                            </div>
                            <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                              {cn.createdByName}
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
            page={creditNotesQuery.page}
            pageSize={creditNotesQuery.pageSize}
            total={creditNotesQuery.total}
            totalPages={creditNotesQuery.totalPages}
            loading={creditNotesQuery.loading}
            onPageChange={setCnPage}
            onPageSizeChange={setCnPageSize}
          />
        </div>
      )}

      {/* ==================== TAB 2C: RECURRING INVOICES ==================== */}
      {tab === 'recurring' && (
        <div className="space-y-3">
          <CollapsibleFilterBar
            locale={locale}
            searchValue={recQuery}
            onSearchChange={(val) => {
              setRecQuery(val);
              setRecPage(1);
            }}
            searchPlaceholder={t(locale, 'pagSearchRecordsPh')}
            activeFilterCount={recStatus !== 'all' ? 1 : 0}
            onResetFilters={() => {
              setRecStatus('all');
              setRecQuery('');
              setRecPage(1);
            }}
          >
            <select
              value={recStatus}
              onChange={(e) => {
                setRecStatus(
                  e.target.value as 'all' | RecurringScheduleStatus,
                );
                setRecPage(1);
              }}
              className="h-9 rounded-full bg-white border border-[#d2d2d7] ps-3.5 pe-7 text-[12.5px] text-[#1d1d1f] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
            >
              <option value="all">{t(locale, 'all')}</option>
              {(['active', 'paused', 'completed'] as const).map((st) => (
                <option key={st} value={st}>
                  {tRecurringScheduleStatus(locale, st)}
                </option>
              ))}
            </select>
          </CollapsibleFilterBar>

          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <ResponsiveDataView
              items={recurringQuery.items}
              keyExtractor={(rec) => rec.id}
              mobileListClassName="p-3 space-y-2.5 bg-[#fbfbfd]/50 dark:bg-[#161618]"
              emptyState={
                <div className="px-6 py-12 text-center text-[13.5px] text-[#86868b] dark:text-[#8e8e93]">
                  {recQuery || recStatus !== 'all'
                    ? t(locale, 'noResults')
                    : t(locale, 'finNoRecurringYet')}
                </div>
              }
              renderMobileCard={(rec) => {
                const party = state.parties.find((p) => p.id === rec.partyId);
                const isDue =
                  rec.status === 'active' &&
                  new Date(rec.nextRunDate).getTime() <= Date.now();
                return (
                  <div className="bg-white border border-[#e5e5ea] rounded-[14px] p-3.5 space-y-2.5 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[14px] font-semibold text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                          {rec.title}
                        </div>
                        <div className="text-[12px] text-[#6e6e73] truncate mt-0.5 dark:text-[#a1a1a6]">
                          {party ? pickText(party.name, locale) : '—'} ·{' '}
                          {tRecurringFrequency(locale, rec.frequency)}
                        </div>
                      </div>
                      <div className="text-end shrink-0 tabular-nums">
                        <div className="font-mono text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {formatMoney(rec.totalUsd, currency, locale)}
                        </div>
                        <div
                          className={`text-[11.5px] font-medium mt-0.5 ${
                            rec.status === 'active'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : rec.status === 'paused'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                          }`}
                        >
                          {tRecurringScheduleStatus(locale, rec.status)}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] tabular-nums text-[#6e6e73] dark:text-[#a1a1a6]">
                      <div
                        className={
                          isDue
                            ? 'font-semibold text-amber-700 dark:text-amber-400'
                            : ''
                        }
                      >
                        {t(locale, 'finNextRunDate')}:{' '}
                        {formatDate(rec.nextRunDate, calendar, locale)}
                        {isDue && ` · ${t(locale, 'finDueBadge')}`}
                      </div>
                      <div>
                        {t(locale, 'finGeneratedCountLabel')}:{' '}
                        <span className="font-mono font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {formatNumber(rec.generatedCount, locale)}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-[#f2f2f5] dark:border-[#2c2c2e]">
                      {canConvertQuotes && rec.status !== 'completed' && (
                        <button
                          type="button"
                          disabled={runningRecId === rec.id}
                          onClick={async () => {
                            setRunningRecId(rec.id);
                            await runRecurringInvoiceNow(rec.id);
                            setRunningRecId(null);
                          }}
                          className="px-3 py-1.5 text-[11.5px] font-medium text-white bg-[#0071e3] rounded-full inline-flex items-center gap-1 disabled:opacity-60"
                        >
                          <RefreshCw className="w-3 h-3" />
                          {t(locale, 'finGenerateNowBtn')}
                        </button>
                      )}
                      {canWriteQuotes && rec.status !== 'completed' && (
                        <button
                          type="button"
                          onClick={() =>
                            updateRecurringStatus(
                              rec.id,
                              rec.status === 'active' ? 'paused' : 'active',
                            )
                          }
                          className="px-3 py-1.5 text-[11.5px] font-medium text-[#424245] bg-[#f5f5f7] rounded-full inline-flex items-center gap-1 dark:text-[#d1d1d6] dark:bg-[#2c2c2e]"
                        >
                          {rec.status === 'active' ? (
                            <>
                              <Pause className="w-3 h-3" />
                              {t(locale, 'finPauseScheduleBtn')}
                            </>
                          ) : (
                            <>
                              <Play className="w-3 h-3" />
                              {t(locale, 'finResumeScheduleBtn')}
                            </>
                          )}
                        </button>
                      )}
                      {canWriteQuotes &&
                        (confirmDeleteRecId === rec.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteRecurringInvoice(rec.id);
                                setConfirmDeleteRecId(null);
                              }}
                              className="px-2.5 py-1 text-[11.5px] font-medium text-white bg-rose-600 rounded-full"
                            >
                              {t(locale, 'finConfirmDeleteSchedule')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteRecId(null)}
                              className="px-2 py-1 text-[11.5px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]"
                            >
                              {t(locale, 'cancel')}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteRecId(rec.id)}
                            className="text-[#86868b] hover:text-rose-600 p-1.5 dark:text-[#8e8e93]"
                            aria-label={t(locale, 'remove')}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        ))}
                    </div>
                  </div>
                );
              }}
              renderDesktopTable={() => (
                <div className="overflow-x-auto">
                  <table className="w-full text-[13.5px]">
                    <thead>
                      <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                        <th className="text-start font-medium px-6 py-3.5">
                          {t(locale, 'finRecurringTitleLabel')}
                        </th>
                        <th className="text-start font-medium px-4 py-3.5">
                          {t(locale, 'party')}
                        </th>
                        <th className="text-start font-medium px-4 py-3.5">
                          {t(locale, 'finNextRunDate')}
                        </th>
                        <th className="text-start font-medium px-4 py-3.5">
                          {t(locale, 'finGeneratedCountLabel')}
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
                      {recurringQuery.items.map((rec) => {
                        const party = state.parties.find((p) => p.id === rec.partyId);
                        const isDue =
                          rec.status === 'active' &&
                          new Date(rec.nextRunDate).getTime() <= Date.now();
                        return (
                          <tr
                            key={rec.id}
                            className="hover:bg-[#f5f5f7]/60 transition-colors dark:hover:bg-[#2c2c2e]/60"
                          >
                            <td className="px-6 py-4">
                              <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                                {rec.title}
                              </div>
                              <div className="text-[11.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                                {tRecurringFrequency(locale, rec.frequency)} ·{' '}
                                {formatNumber(rec.lines.length, locale)}{' '}
                                {t(locale, 'itemsSummary')}
                              </div>
                            </td>
                            <td className="px-4 py-4 font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                              {party ? pickText(party.name, locale) : '—'}
                            </td>
                            <td className="px-4 py-4 text-[12.5px] tabular-nums whitespace-nowrap">
                              <div
                                className={
                                  isDue ? 'font-semibold text-amber-700 dark:text-amber-400' : 'text-[#424245] dark:text-[#d1d1d6]'
                                }
                              >
                                {formatDate(rec.nextRunDate, calendar, locale)}
                                {isDue && (
                                  <span className="ms-2 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                                    · {t(locale, 'finDueBadge')}
                                  </span>
                                )}
                              </div>
                              {rec.endDate && (
                                <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                                  {t(locale, 'finEndDateOptional')}:{' '}
                                  {formatDate(rec.endDate, calendar, locale)}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-4 font-mono tabular-nums text-[#424245] dark:text-[#d1d1d6]">
                              {formatNumber(rec.generatedCount, locale)}
                            </td>
                            <td className="px-4 py-4 whitespace-nowrap text-[12.5px] font-medium">
                              {rec.status === 'active' ? (
                                <span className="text-emerald-700 dark:text-emerald-400">
                                  {tRecurringScheduleStatus(locale, rec.status)}
                                </span>
                              ) : rec.status === 'paused' ? (
                                <span className="text-amber-700 dark:text-amber-400">
                                  {tRecurringScheduleStatus(locale, rec.status)}
                                </span>
                              ) : (
                                <span className="text-[#6e6e73] dark:text-[#a1a1a6]">
                                  {tRecurringScheduleStatus(locale, rec.status)}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-4 text-end font-semibold text-[#1d1d1f] tabular-nums whitespace-nowrap dark:text-[#f5f5f7]">
                              {formatMoney(rec.totalUsd, currency, locale)}
                            </td>
                            <td className="px-6 py-4 text-end whitespace-nowrap">
                              <div className="inline-flex items-center gap-2">
                                {canConvertQuotes && rec.status !== 'completed' && (
                                  <button
                                    type="button"
                                    disabled={runningRecId === rec.id}
                                    onClick={async () => {
                                      setRunningRecId(rec.id);
                                      await runRecurringInvoiceNow(rec.id);
                                      setRunningRecId(null);
                                    }}
                                    className="px-3 py-1.5 text-[12px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-60 rounded-full inline-flex items-center gap-1 transition-colors"
                                  >
                                    <RefreshCw className="w-3.5 h-3.5" />
                                    {t(locale, 'finGenerateNowBtn')}
                                  </button>
                                )}
                                {canWriteQuotes && rec.status !== 'completed' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateRecurringStatus(
                                        rec.id,
                                        rec.status === 'active' ? 'paused' : 'active',
                                      )
                                    }
                                    className="px-3 py-1.5 text-[12px] font-medium text-[#424245] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full inline-flex items-center gap-1 transition-colors dark:text-[#d1d1d6] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                                  >
                                    {rec.status === 'active' ? (
                                      <>
                                        <Pause className="w-3.5 h-3.5" />
                                        {t(locale, 'finPauseScheduleBtn')}
                                      </>
                                    ) : (
                                      <>
                                        <Play className="w-3.5 h-3.5" />
                                        {t(locale, 'finResumeScheduleBtn')}
                                      </>
                                    )}
                                  </button>
                                )}
                                {canWriteQuotes &&
                                  (confirmDeleteRecId === rec.id ? (
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          await deleteRecurringInvoice(rec.id);
                                          setConfirmDeleteRecId(null);
                                        }}
                                        className="px-2.5 py-1 text-[11.5px] font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-full"
                                      >
                                        {t(locale, 'finConfirmDeleteSchedule')}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteRecId(null)}
                                        className="px-2 py-1 text-[11.5px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                                      >
                                        {t(locale, 'cancel')}
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteRecId(rec.id)}
                                      className="text-[#86868b] hover:text-rose-600 p-1 transition-colors dark:text-[#8e8e93] dark:hover:text-rose-300"
                                      aria-label={t(locale, 'remove')}
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  ))}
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
              page={recurringQuery.page}
              pageSize={recurringQuery.pageSize}
              total={recurringQuery.total}
              totalPages={recurringQuery.totalPages}
              loading={recurringQuery.loading}
              onPageChange={setRecPage}
              onPageSizeChange={setRecPageSize}
            />
          </div>
        </div>
      )}

      {/* ==================== TAB 3: EXPENSES ==================== */}
      {tab === 'expenses' && (
        <div className="space-y-3">
          <CollapsibleFilterBar
            locale={locale}
            searchValue={expQuery}
            onSearchChange={(val) => {
              setExpQuery(val);
              setExpPage(1);
            }}
            searchPlaceholder={t(locale, 'pagSearchRecordsPh')}
            activeFilterCount={expStatus !== 'all' ? 1 : 0}
            onResetFilters={() => {
              setExpStatus('all');
              setExpQuery('');
              setExpPage(1);
            }}
            endActions={
              <div className="flex items-center gap-2">
                <div className="hidden md:inline-flex">
                  <ViewModeSwitcher
                    value={expDisplayMode}
                    onChange={setExpDisplayMode}
                    locale={locale}
                  />
                </div>
                <button
                  type="button"
                  disabled={expensesQuery.items.length === 0}
                  onClick={() => {
                    const isFa = locale === 'fa';
                    downloadCsvRows(
                      'brandyar-expenses',
                      isFa
                        ? ['شماره هزینه', 'تاریخ', 'تأمین‌کننده / فروشنده', 'شرح', 'حساب هزینه', 'وضعیت', 'مبلغ', 'ثبت‌کننده']
                        : ['Expense #', 'Date', 'Vendor', 'Description', 'Account', 'Status', 'Amount', 'Submitted By'],
                      expensesQuery.items.map((exp) => {
                        const acc = state.accounts.find((a) => a.code === exp.accountCode);
                        return [
                          exp.number,
                          formatDate(exp.expenseDate, calendar, locale),
                          exp.vendorName,
                          exp.description,
                          `${exp.accountCode}${acc ? ` - ${pickText(acc.name, locale)}` : ''}`,
                          tExpenseStatus(locale, exp.status),
                          formatMoney(exp.amountUsd, currency, locale),
                          exp.createdByName,
                        ];
                      }),
                    );
                  }}
                  title={locale === 'fa' ? 'خروجی اکسل (CSV) هزینه‌ها' : 'Export expenses to CSV'}
                  aria-label={locale === 'fa' ? 'خروجی اکسل (CSV) هزینه‌ها' : 'Export expenses to CSV'}
                  className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-white border border-[#d2d2d7] hover:border-[#86868b] text-[#1d1d1f] disabled:opacity-40 transition-colors dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366] dark:text-[#f5f5f7]"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
              </div>
            }
          >
            <select
              value={expStatus}
              onChange={(e) => {
                setExpStatus(e.target.value as 'all' | ExpenseStatus);
                setExpPage(1);
              }}
              className="h-9 rounded-full bg-white border border-[#d2d2d7] ps-3.5 pe-7 text-[12.5px] text-[#1d1d1f] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
            >
              <option value="all">{t(locale, 'all')}</option>
              <option value="pending">{tExpenseStatus(locale, 'pending')}</option>
              <option value="approved">{tExpenseStatus(locale, 'approved')}</option>
              <option value="rejected">{tExpenseStatus(locale, 'rejected')}</option>
            </select>
          </CollapsibleFilterBar>

          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            {expensesQuery.items.length === 0 ? (
              <div className="px-6 py-12 text-center text-[13.5px] text-[#86868b] dark:text-[#8e8e93]">
                {expQuery || expStatus !== 'all'
                  ? t(locale, 'noResults')
                  : t(locale, 'finNoExpensesYet')}
              </div>
            ) : (
              <>
                <div
                  className={
                    expDisplayMode === 'cards'
                      ? 'p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 bg-[#fbfbfd]/50 dark:bg-[#161618]'
                      : 'p-3 grid grid-cols-1 gap-3 bg-[#fbfbfd]/50 dark:bg-[#161618] md:hidden'
                  }
                >
                  {expensesQuery.items.map((exp) => {
                const acc = state.accounts.find((a) => a.code === exp.accountCode);
                const prj = exp.projectId
                  ? state.projects.find((p) => p.id === exp.projectId)
                  : undefined;
                return (
                  <div
                    key={exp.id}
                    className="rounded-[16px] border border-[#e5e5ea] bg-white p-4 hover:border-[#c7c7cc] hover:shadow-[0_4px_16px_rgba(0,0,0,0.04)] transition-all flex flex-col justify-between gap-3 dark:border-[#2c2c2e] dark:bg-[#1c1c1e]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[13px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                            {exp.number}
                          </span>
                          <span className="text-[11px] text-[#86868b] tabular-nums dark:text-[#8e8e93]">
                            {formatDate(exp.expenseDate, calendar, locale)}
                          </span>
                        </div>
                        <div className="text-[14px] font-semibold text-[#1d1d1f] truncate mt-0.5 dark:text-[#f5f5f7]">
                          {exp.vendorName}
                        </div>
                        {exp.description && (
                          <div className="text-[12px] text-[#6e6e73] line-clamp-2 mt-0.5 dark:text-[#a1a1a6]">
                            {exp.description}
                          </div>
                        )}
                      </div>
                      <span
                        className={`text-[12px] font-medium shrink-0 ${
                          exp.status === 'approved'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : exp.status === 'rejected'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {tExpenseStatus(locale, exp.status)}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-2.5 border-t border-[#f2f2f5] tabular-nums dark:border-[#2c2c2e]">
                      <div className="min-w-0">
                        <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                          {t(locale, 'finExpenseAccountLabel')}
                        </div>
                        <div className="text-[12px] text-[#424245] truncate mt-0.5 dark:text-[#d1d1d6]">
                          <span className="font-mono text-[#86868b] me-1 dark:text-[#8e8e93]">
                            {exp.accountCode}
                          </span>
                          {acc ? pickText(acc.name, locale) : ''}
                        </div>
                        <div className="text-[11px] text-[#86868b] truncate mt-0.5 dark:text-[#8e8e93]">
                          {exp.createdByName}
                          {prj ? ` · ${prj.code}` : ''}
                        </div>
                      </div>
                      <div className="text-end">
                        <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                          {t(locale, 'total')}
                        </div>
                        <div className="font-mono font-semibold text-[14.5px] text-[#1d1d1f] mt-0.5 dark:text-[#f5f5f7]">
                          {formatMoney(exp.amountUsd, currency, locale)}
                        </div>
                      </div>
                    </div>

                    {canPay && (exp.status === 'pending' || exp.status !== 'approved') && (
                      <div className="flex items-center justify-end gap-1.5 pt-2.5 border-t border-[#f2f2f5] dark:border-[#2c2c2e]">
                        {exp.status === 'pending' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => decideExpense(exp.id, 'rejected')}
                              className="px-3 py-1.5 text-[11.5px] font-medium text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-full transition-colors dark:text-rose-400 dark:bg-rose-500/15 dark:hover:bg-rose-500/25"
                            >
                              {t(locale, 'finRejectBtn')}
                            </button>
                            <button
                              type="button"
                              onClick={() => decideExpense(exp.id, 'approved')}
                              className="px-3 py-1.5 text-[11.5px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1 transition-colors"
                            >
                              <Check className="w-3.5 h-3.5" />
                              {t(locale, 'finApproveBtn')}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPendingDeleteExpense(exp)}
                            className="text-[#86868b] hover:text-rose-600 p-1.5 rounded-full hover:bg-rose-50 transition-colors dark:text-[#8e8e93] dark:hover:text-rose-300 dark:hover:bg-rose-500/15"
                            aria-label={t(locale, 'remove')}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
                </div>
                {expDisplayMode !== 'cards' && (
                  <div className="hidden md:block overflow-x-auto">
                    <table className={`w-full ${expDisplayMode === 'compact' ? 'text-[12.5px]' : 'text-[13.5px]'}`}>
                <thead>
                  <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                    <th className={`text-start font-medium ${expDisplayMode === 'compact' ? 'px-4 py-2.5' : 'px-6 py-3.5'}`}>
                      {t(locale, 'finExpenseNumber')}
                    </th>
                    <th className={`text-start font-medium ${expDisplayMode === 'compact' ? 'px-3 py-2.5' : 'px-4 py-3.5'}`}>
                      {t(locale, 'finVendorLabel')}
                    </th>
                    <th className={`text-start font-medium ${expDisplayMode === 'compact' ? 'px-3 py-2.5' : 'px-4 py-3.5'}`}>
                      {t(locale, 'finExpenseAccountLabel')}
                    </th>
                    <th className={`text-start font-medium ${expDisplayMode === 'compact' ? 'px-3 py-2.5' : 'px-4 py-3.5'}`}>
                      {t(locale, 'status')}
                    </th>
                    <th className={`text-end font-medium ${expDisplayMode === 'compact' ? 'px-3 py-2.5' : 'px-4 py-3.5'}`}>
                      {t(locale, 'total')}
                    </th>
                    <th className={`text-end font-medium ${expDisplayMode === 'compact' ? 'px-4 py-2.5' : 'px-6 py-3.5'}`}>
                      {t(locale, 'actions')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                  {expensesQuery.items.map((exp) => {
                    const acc = state.accounts.find(
                      (a) => a.code === exp.accountCode,
                    );
                    const prj = exp.projectId
                      ? state.projects.find((p) => p.id === exp.projectId)
                      : undefined;
                    const isCompact = expDisplayMode === 'compact';
                    const cellPy = isCompact ? 'py-2' : 'py-4';
                    const cellPx = isCompact ? 'px-3' : 'px-4';
                    const edgePx = isCompact ? 'px-4' : 'px-6';
                    return (
                      <tr
                        key={exp.id}
                        className="hover:bg-[#f5f5f7]/60 transition-colors dark:hover:bg-[#2c2c2e]/60"
                      >
                        <td className={`${edgePx} ${cellPy} whitespace-nowrap`}>
                          <div className={`font-mono font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] ${isCompact ? 'text-[12px]' : 'text-[13px]'}`}>
                            {exp.number}
                          </div>
                          <div className="text-[11px] text-[#86868b] tabular-nums dark:text-[#8e8e93]">
                            {formatDate(exp.expenseDate, calendar, locale)}
                          </div>
                        </td>
                        <td className={`${cellPx} ${cellPy}`}>
                          <div className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                            {exp.vendorName}
                          </div>
                          {!isCompact && (
                            <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                              {exp.description}
                            </div>
                          )}
                          {!isCompact && (
                            <div className="text-[11.5px] text-[#86868b] mt-0.5 flex flex-wrap items-center gap-1.5 dark:text-[#8e8e93]">
                              <span>{exp.createdByName}</span>
                              {prj && (
                                <>
                                  <span>·</span>
                                  <span className="font-mono text-[#0066cc] dark:text-[#2997ff]">
                                    {prj.code}
                                  </span>
                                </>
                              )}
                              {exp.receiptRef && (
                                <>
                                  <span>·</span>
                                  <span className="font-mono">
                                    {exp.receiptRef}
                                  </span>
                                </>
                              )}
                            </div>
                          )}
                        </td>
                        <td className={`${cellPx} ${cellPy} text-[12px] text-[#424245] whitespace-nowrap dark:text-[#d1d1d6]`}>
                          <span className="font-mono text-[#86868b] me-1.5 dark:text-[#8e8e93]">
                            {exp.accountCode}
                          </span>
                          {acc ? pickText(acc.name, locale) : ''}
                        </td>
                        <td className={`${cellPx} ${cellPy} whitespace-nowrap text-[12px] font-medium`}>
                          <span
                            className={
                              exp.status === 'approved'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : exp.status === 'rejected'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-amber-700 dark:text-amber-400'
                            }
                          >
                            {tExpenseStatus(locale, exp.status)}
                          </span>
                        </td>
                        <td className={`${cellPx} ${cellPy} text-end font-mono tabular-nums font-semibold text-[#1d1d1f] whitespace-nowrap dark:text-[#f5f5f7]`}>
                          {formatMoney(exp.amountUsd, currency, locale)}
                        </td>
                        <td className={`${edgePx} ${cellPy} text-end whitespace-nowrap`}>
                          {canPay && exp.status === 'pending' ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => decideExpense(exp.id, 'approved')}
                                className={`${isCompact ? 'px-2.5 py-1 text-[11.5px]' : 'px-3.5 py-1.5 text-[12px]'} font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1 transition-colors`}
                              >
                                <Check className="w-3.5 h-3.5" />
                                {t(locale, 'finApproveBtn')}
                              </button>
                              <button
                                type="button"
                                onClick={() => decideExpense(exp.id, 'rejected')}
                                className={`${isCompact ? 'px-2.5 py-1 text-[11.5px]' : 'px-3 py-1.5 text-[12px]'} font-medium text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-full transition-colors dark:text-rose-400 dark:bg-rose-500/15 dark:hover:bg-rose-500/25`}
                              >
                                {t(locale, 'finRejectBtn')}
                              </button>
                            </div>
                          ) : canPay && exp.status !== 'approved' ? (
                            <button
                              type="button"
                              onClick={() => setPendingDeleteExpense(exp)}
                              className="text-[#86868b] hover:text-rose-600 p-1 transition-colors dark:text-[#8e8e93] dark:hover:text-rose-300"
                              aria-label={t(locale, 'remove')}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          ) : (
                            <span className="text-[#d2d2d7]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
            <PaginationBar
              page={expensesQuery.page}
              pageSize={expensesQuery.pageSize}
              total={expensesQuery.total}
              totalPages={expensesQuery.totalPages}
              loading={expensesQuery.loading}
              onPageChange={setExpPage}
              onPageSizeChange={setExpPageSize}
            />
          </div>
        </div>
      )}

      {/* ==================== TAB 3B: VENDOR BILLS & ACCOUNTS PAYABLE ==================== */}
      {tab === 'vendorBills' && (
        <div className="space-y-3">
          <CollapsibleFilterBar
            locale={locale}
            searchValue={billQuery}
            onSearchChange={(val) => {
              setBillQuery(val);
              setBillPage(1);
            }}
            searchPlaceholder={t(locale, 'pagSearchRecordsPh')}
            activeFilterCount={billStatus !== 'all' ? 1 : 0}
            onResetFilters={() => {
              setBillStatus('all');
              setBillQuery('');
              setBillPage(1);
            }}
          >
            <select
              value={billStatus}
              onChange={(e) => {
                setBillStatus(e.target.value as 'all' | VendorBillStatus);
                setBillPage(1);
              }}
              className="h-9 rounded-full bg-white border border-[#d2d2d7] ps-3.5 pe-7 text-[12.5px] text-[#1d1d1f] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
            >
              <option value="all">{t(locale, 'all')}</option>
              <option value="unpaid">{tVendorBillStatus(locale, 'unpaid')}</option>
              <option value="partial">{tVendorBillStatus(locale, 'partial')}</option>
              <option value="paid">{tVendorBillStatus(locale, 'paid')}</option>
            </select>
          </CollapsibleFilterBar>

          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <ResponsiveDataView
              items={vendorBillsQuery.items}
              keyExtractor={(bill) => bill.id}
              mobileListClassName="p-3 space-y-2.5 bg-[#fbfbfd]/50 dark:bg-[#161618]"
              emptyState={
                <div className="px-6 py-12 text-center text-[13.5px] text-[#86868b] dark:text-[#8e8e93]">
                  {billQuery || billStatus !== 'all'
                    ? t(locale, 'noResults')
                    : t(locale, 'finNoVendorBillsYet')}
                </div>
              }
              renderMobileCard={(bill) => {
                const vendor = state.parties.find((p) => p.id === bill.vendorId);
                const linkedPo = bill.purchaseOrderId
                  ? state.purchaseOrders.find((p) => p.id === bill.purchaseOrderId)
                  : undefined;
                const remainingUsd = Math.max(
                  0,
                  Number((bill.totalUsd - bill.paidUsd).toFixed(2)),
                );
                const isExpanded = expandedBillId === bill.id;
                return (
                  <div className="bg-white border border-[#e5e5ea] rounded-[14px] p-3.5 space-y-2.5 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-[13.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                            {bill.number}
                          </span>
                          {linkedPo && (
                            <span className="font-mono text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                              · {linkedPo.number}
                            </span>
                          )}
                        </div>
                        <div className="text-[13px] font-medium text-[#1d1d1f] truncate mt-0.5 dark:text-[#f5f5f7]">
                          {vendor ? pickText(vendor.name, locale) : '—'}
                        </div>
                        {bill.notes && (
                          <div className="text-[11.5px] text-[#6e6e73] truncate dark:text-[#a1a1a6]">
                            {bill.notes}
                          </div>
                        )}
                      </div>
                      <div className="text-end shrink-0 tabular-nums">
                        <div className="font-mono text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {formatMoney(bill.totalUsd, currency, locale)}
                        </div>
                        {remainingUsd > 0.005 && (
                          <div className="text-[11px] text-amber-700 dark:text-amber-400">
                            {t(locale, 'finRemainingBalance')}:{' '}
                            {formatMoney(remainingUsd, currency, locale)}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] tabular-nums text-[#6e6e73] dark:text-[#a1a1a6]">
                      <div>
                        {formatDate(bill.issuedAt, calendar, locale)}
                        {bill.dueDate
                          ? ` · ${t(locale, 'finPrintDueDate')}: ${formatDate(bill.dueDate, calendar, locale)}`
                          : ''}
                      </div>
                      <div className="inline-flex items-center gap-1.5">
                        <span
                          className={`font-medium ${
                            bill.status === 'paid'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : bill.status === 'partial'
                                ? 'text-[#0066cc] dark:text-[#2997ff]'
                                : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {tVendorBillStatus(locale, bill.status)}
                        </span>
                        {bill.payments.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedBillId(isExpanded ? null : bill.id)
                            }
                            className="inline-flex items-center gap-0.5 text-[#6e6e73] dark:text-[#a1a1a6]"
                          >
                            ({bill.payments.length})
                            {isExpanded ? (
                              <ChevronUp className="w-3 h-3" />
                            ) : (
                              <ChevronDown className="w-3 h-3" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    {isExpanded && bill.payments.length > 0 && (
                      <div className="pt-2 border-t border-[#f2f2f5] space-y-1.5 dark:border-[#2c2c2e]">
                        {bill.payments.map((pay) => (
                          <div
                            key={pay.id}
                            className="flex items-center justify-between gap-2 text-[11.5px] bg-[#f5f5f7]/60 rounded-[10px] px-3 py-1.5 dark:bg-[#2c2c2e]/60"
                          >
                            <span className="truncate text-[#424245] dark:text-[#d1d1d6]">
                              <span className="font-mono font-medium">
                                {pay.reference}
                              </span>{' '}
                              · {tPaymentMethod(locale, pay.method)}
                            </span>
                            <span className="font-mono tabular-nums font-semibold text-rose-700 shrink-0 dark:text-rose-400">
                              -{formatMoney(pay.amountUsd, currency, locale)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {canPay && bill.status !== 'paid' && remainingUsd > 0.005 && (
                      <div className="flex justify-end pt-2 border-t border-[#f2f2f5] dark:border-[#2c2c2e]">
                        <button
                          type="button"
                          onClick={() => openPayBillModal(bill)}
                          className="px-3.5 py-1.5 text-[12px] font-medium text-white bg-[#0071e3] rounded-full inline-flex items-center gap-1"
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                          {t(locale, 'finRecordPaymentBtn')}
                        </button>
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
                        <th className="text-start font-medium px-6 py-3.5">
                          {t(locale, 'finBillNumberCol')}
                        </th>
                        <th className="text-start font-medium px-4 py-3.5">
                          {t(locale, 'finVendorLabel')}
                        </th>
                        <th className="text-start font-medium px-4 py-3.5">
                          {t(locale, 'issuedAt')}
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
                      {vendorBillsQuery.items.map((bill) => {
                        const vendor = state.parties.find((p) => p.id === bill.vendorId);
                        const linkedPo = bill.purchaseOrderId
                          ? state.purchaseOrders.find((p) => p.id === bill.purchaseOrderId)
                          : undefined;
                        const remainingUsd = Math.max(
                          0,
                          Number((bill.totalUsd - bill.paidUsd).toFixed(2)),
                        );
                        const isExpanded = expandedBillId === bill.id;

                        return (
                          <Fragment key={bill.id}>
                            <tr className="hover:bg-[#f5f5f7]/60 transition-colors dark:hover:bg-[#2c2c2e]/60">
                              <td className="px-6 py-4 whitespace-nowrap">
                                <div className="font-mono text-[13px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                                  {bill.number}
                                </div>
                                {linkedPo && (
                                  <div className="text-[11.5px] text-[#6e6e73] font-mono mt-0.5 dark:text-[#a1a1a6]">
                                    {t(locale, 'finLinkedPoPrefix')} · {linkedPo.number}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-4">
                                <div className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                                  {vendor ? pickText(vendor.name, locale) : '—'}
                                </div>
                                {bill.notes && (
                                  <div className="text-[11.5px] text-[#6e6e73] truncate max-w-[260px] dark:text-[#a1a1a6]">
                                    {bill.notes}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-4 text-[12.5px] text-[#6e6e73] tabular-nums whitespace-nowrap dark:text-[#a1a1a6]">
                                <div>{formatDate(bill.issuedAt, calendar, locale)}</div>
                                {bill.dueDate && (
                                  <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                                    {t(locale, 'finPrintDueDate')}:{' '}
                                    {formatDate(bill.dueDate, calendar, locale)}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-4 whitespace-nowrap text-[12.5px] font-medium">
                                <span
                                  className={
                                    bill.status === 'paid'
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : bill.status === 'partial'
                                        ? 'text-[#0066cc] dark:text-[#2997ff]'
                                        : 'text-amber-700 dark:text-amber-400'
                                  }
                                >
                                  {tVendorBillStatus(locale, bill.status)}
                                </span>
                                {bill.payments.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedBillId(isExpanded ? null : bill.id)
                                    }
                                    className="ms-2 inline-flex items-center gap-0.5 text-[11.5px] text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                                  >
                                    ({bill.payments.length})
                                    {isExpanded ? (
                                      <ChevronUp className="w-3 h-3" />
                                    ) : (
                                      <ChevronDown className="w-3 h-3" />
                                    )}
                                  </button>
                                )}
                              </td>
                              <td className="px-4 py-4 text-end tabular-nums whitespace-nowrap">
                                <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                                  {formatMoney(bill.totalUsd, currency, locale)}
                                </div>
                                {remainingUsd > 0.005 ? (
                                  <div className="text-[11.5px] text-amber-700 dark:text-amber-400">
                                    {t(locale, 'finRemainingBalance')}:{' '}
                                    {formatMoney(remainingUsd, currency, locale)}
                                  </div>
                                ) : (
                                  <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                                    {t(locale, 'tax')} {(bill.taxRate * 100).toFixed(1)}%
                                  </div>
                                )}
                              </td>
                              <td className="px-6 py-4 text-end whitespace-nowrap">
                                {canPay && bill.status !== 'paid' && remainingUsd > 0.005 ? (
                                  <button
                                    type="button"
                                    onClick={() => openPayBillModal(bill)}
                                    className="px-3.5 py-1.5 text-[12px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1 transition-colors"
                                  >
                                    <CreditCard className="w-3.5 h-3.5" />
                                    {t(locale, 'finRecordPaymentBtn')}
                                  </button>
                                ) : (
                                  <span className="text-[#d2d2d7]">—</span>
                                )}
                              </td>
                            </tr>

                            {isExpanded && bill.payments.length > 0 && (
                              <tr key={`${bill.id}-pay-history`} className="bg-[#f5f5f7]/40 dark:bg-[#2c2c2e]/40">
                                <td colSpan={6} className="px-6 py-3.5">
                                  <div className="text-[12px] font-semibold text-[#6e6e73] mb-2 dark:text-[#a1a1a6]">
                                    {t(locale, 'finPaymentHistoryTitle')}
                                  </div>
                                  <div className="space-y-1.5">
                                    {bill.payments.map((pay) => (
                                      <div
                                        key={pay.id}
                                        className="flex flex-wrap items-center justify-between gap-3 text-[12.5px] bg-white border border-[#d2d2d7]/50 rounded-[12px] px-4 py-2 dark:bg-[#1c1c1e] dark:border-[#38383a]/50"
                                      >
                                        <div className="flex flex-wrap items-center gap-2 text-[#424245] dark:text-[#d1d1d6]">
                                          <span className="font-mono font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                                            {pay.reference}
                                          </span>
                                          <span>·</span>
                                          <span>{tPaymentMethod(locale, pay.method)}</span>
                                          <span>·</span>
                                          <span className="tabular-nums text-[#6e6e73] dark:text-[#a1a1a6]">
                                            {formatDate(pay.paidAt, calendar, locale, true)}
                                          </span>
                                          {pay.note && (
                                            <>
                                              <span>·</span>
                                              <span className="text-[#6e6e73] dark:text-[#a1a1a6]">{pay.note}</span>
                                            </>
                                          )}
                                        </div>
                                        <span className="font-mono tabular-nums font-semibold text-rose-700 dark:text-rose-400">
                                          -{formatMoney(pay.amountUsd, currency, locale)}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            />
            <PaginationBar
              page={vendorBillsQuery.page}
              pageSize={vendorBillsQuery.pageSize}
              total={vendorBillsQuery.total}
              totalPages={vendorBillsQuery.totalPages}
              loading={vendorBillsQuery.loading}
              onPageChange={setBillPage}
              onPageSizeChange={setBillPageSize}
            />
          </div>
        </div>
      )}

      {/* ==================== TAB 4: CHART OF ACCOUNTS ==================== */}
      {tab === 'accounts' && (
        <div className="space-y-3">
          <CollapsibleFilterBar
            locale={locale}
            searchValue={accQuery}
            onSearchChange={(val) => {
              setAccQuery(val);
              setAccPage(1);
            }}
            searchPlaceholder={t(locale, 'pagSearchRecordsPh')}
            activeFilterCount={accTypeFilter !== 'all' ? 1 : 0}
            onResetFilters={() => {
              setAccTypeFilter('all');
              setAccQuery('');
              setAccPage(1);
            }}
          >
            <select
              value={accTypeFilter}
              onChange={(e) => {
                setAccTypeFilter(e.target.value as 'all' | AccountType);
                setAccPage(1);
              }}
              className="h-9 rounded-full bg-white border border-[#d2d2d7] ps-3.5 pe-7 text-[12.5px] text-[#1d1d1f] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
            >
              <option value="all">{t(locale, 'all')}</option>
              {ACCOUNT_TYPES.map((tp) => (
                <option key={tp} value={tp}>
                  {tAccountType(locale, tp)}
                </option>
              ))}
            </select>
          </CollapsibleFilterBar>

          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <ResponsiveDataView
              items={accountsQuery.items}
              keyExtractor={(acc) => acc.id}
              mobileListClassName="p-3 space-y-2.5 bg-[#fbfbfd]/50 dark:bg-[#161618]"
              emptyState={
                <div className="px-6 py-10 text-center text-[13px] text-[#86868b] dark:text-[#8e8e93]">
                  {t(locale, 'noResults')}
                </div>
              }
              renderMobileCard={(acc) => {
                const balance = ledgerSummary.accountBalances.get(acc.code) ?? 0;
                return (
                  <div className="bg-white border border-[#e5e5ea] rounded-[14px] p-3.5 flex items-center justify-between gap-3 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[13px] font-semibold text-[#0066cc] dark:text-[#2997ff]">
                          {acc.code}
                        </span>
                        <span className="text-[13.5px] font-medium text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                          {pickText(acc.name, locale)}
                        </span>
                      </div>
                      <div className="text-[11.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                        {tAccountType(locale, acc.type)} ·{' '}
                        {acc.isSystem
                          ? t(locale, 'finSystemAccountLabel')
                          : t(locale, 'finCustomAccountLabel')}
                      </div>
                    </div>
                    <div className="font-mono text-[14px] font-semibold text-[#1d1d1f] tabular-nums shrink-0 dark:text-[#f5f5f7]">
                      {formatMoney(balance, currency, locale)}
                    </div>
                  </div>
                );
              }}
              renderDesktopTable={() => (
                <div className="overflow-x-auto">
                  <table className="w-full text-[13.5px]">
                    <thead>
                      <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                        <th className="text-start font-medium px-6 py-3.5">
                          {t(locale, 'finAccountCodeLabel')}
                        </th>
                        <th className="text-start font-medium px-4 py-3.5">
                          {t(locale, 'account')}
                        </th>
                        <th className="text-start font-medium px-4 py-3.5">
                          {t(locale, 'finAccountTypeLabel')}
                        </th>
                        <th className="text-start font-medium px-4 py-3.5">
                          {t(locale, 'type')}
                        </th>
                        <th className="text-end font-medium px-6 py-3.5">
                          {t(locale, 'finAccountBalanceCol')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                      {accountsQuery.items.map((acc) => {
                        const balance = ledgerSummary.accountBalances.get(acc.code) ?? 0;
                        return (
                          <tr
                            key={acc.id}
                            className="hover:bg-[#f5f5f7]/60 transition-colors dark:hover:bg-[#2c2c2e]/60"
                          >
                            <td className="px-6 py-3.5 font-mono text-[13px] font-semibold text-[#0066cc] whitespace-nowrap dark:text-[#2997ff]">
                              {acc.code}
                            </td>
                            <td className="px-4 py-3.5 text-[#1d1d1f] font-medium dark:text-[#f5f5f7]">
                              {pickText(acc.name, locale)}
                            </td>
                            <td className="px-4 py-3.5 text-[12.5px] text-[#424245] whitespace-nowrap dark:text-[#d1d1d6]">
                              {tAccountType(locale, acc.type)}
                            </td>
                            <td className="px-4 py-3.5 text-[12px] text-[#86868b] whitespace-nowrap dark:text-[#8e8e93]">
                              {acc.isSystem
                                ? t(locale, 'finSystemAccountLabel')
                                : t(locale, 'finCustomAccountLabel')}
                            </td>
                            <td className="px-6 py-3.5 text-end font-mono tabular-nums font-semibold text-[#1d1d1f] whitespace-nowrap dark:text-[#f5f5f7]">
                              {formatMoney(balance, currency, locale)}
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
              page={accountsQuery.page}
              pageSize={accountsQuery.pageSize}
              total={accountsQuery.total}
              totalPages={accountsQuery.totalPages}
              loading={accountsQuery.loading}
              onPageChange={setAccPage}
              onPageSizeChange={setAccPageSize}
            />
          </div>
        </div>
      )}

      {/* ==================== TAB 5: FINANCIAL STATEMENTS (P&L, BALANCE SHEET, AR AGING) ==================== */}
      {tab === 'statements' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            {/* Profit & Loss Statement */}
            <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
              <div className="px-6 py-5 border-b border-[#f5f5f7] dark:border-[#2c2c2e]">
                <h3 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'finPnlTitle')}
                </h3>
                <p className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                  {t(locale, 'finPnlSubtitle')}
                </p>
              </div>
              <div className="p-6 space-y-5 text-[13.5px]">
                <div className="space-y-2">
                  <div className="text-[12px] font-semibold text-[#6e6e73] dark:text-[#a1a1a6]">
                    {t(locale, 'finPnlRevenueSection')}
                  </div>
                  {ledgerSummary.revenueAccounts.map(({ account, balance }) => (
                    <div
                      key={account.id}
                      className="flex items-center justify-between gap-2 text-[#424245] dark:text-[#d1d1d6]"
                    >
                      <span>
                        <span className="font-mono text-[12px] text-[#86868b] me-2 dark:text-[#8e8e93]">
                          {account.code}
                        </span>
                        {pickText(account.name, locale)}
                      </span>
                      <span className="font-mono tabular-nums font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {formatMoney(balance, currency, locale)}
                      </span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between pt-2 border-t border-[#f5f5f7] font-semibold text-[#1d1d1f] dark:border-[#2c2c2e] dark:text-[#f5f5f7]">
                    <span>{t(locale, 'finPnlTotalRevenue')}</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(ledgerSummary.totalRevenue, currency, locale)}
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-[12px] font-semibold text-[#6e6e73] dark:text-[#a1a1a6]">
                    {t(locale, 'finPnlExpensesSection')}
                  </div>
                  {ledgerSummary.expenseAccountsList.map(({ account, balance }) => (
                    <div
                      key={account.id}
                      className="flex items-center justify-between gap-2 text-[#424245] dark:text-[#d1d1d6]"
                    >
                      <span>
                        <span className="font-mono text-[12px] text-[#86868b] me-2 dark:text-[#8e8e93]">
                          {account.code}
                        </span>
                        {pickText(account.name, locale)}
                      </span>
                      <span className="font-mono tabular-nums font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {formatMoney(balance, currency, locale)}
                      </span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between pt-2 border-t border-[#f5f5f7] font-semibold text-[#1d1d1f] dark:border-[#2c2c2e] dark:text-[#f5f5f7]">
                    <span>{t(locale, 'finPnlTotalExpenses')}</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(ledgerSummary.totalExpenses, currency, locale)}
                    </span>
                  </div>
                </div>

                <div className="pt-4 border-t border-[#d2d2d7]/70 flex items-center justify-between dark:border-[#38383a]/70">
                  <div>
                    <div className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {t(locale, 'finPnlNetIncome')}
                    </div>
                    <div className="text-[12px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                      {t(locale, 'finPnlMargin')}: {ledgerSummary.profitMargin}%
                    </div>
                  </div>
                  <div
                    className={`font-mono text-[18px] font-semibold tabular-nums ${
                      ledgerSummary.netIncome >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {formatMoney(ledgerSummary.netIncome, currency, locale)}
                  </div>
                </div>
              </div>
            </div>

            {/* Balance Sheet */}
            <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
              <div className="px-6 py-5 border-b border-[#f5f5f7] flex items-start justify-between gap-3 dark:border-[#2c2c2e]">
                <div>
                  <h3 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {t(locale, 'finBalanceSheetTitle')}
                  </h3>
                  <p className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                    {t(locale, 'finBalanceSheetSubtitle')}
                  </p>
                </div>
                {ledgerSummary.isBalanced && (
                  <span className="inline-flex items-center gap-1 text-[12px] font-medium text-emerald-700 shrink-0 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    {t(locale, 'finBalancedCheck')}
                  </span>
                )}
              </div>
              <div className="p-6 space-y-5 text-[13.5px]">
                {/* Assets */}
                <div className="space-y-2">
                  <div className="text-[12px] font-semibold text-[#6e6e73] dark:text-[#a1a1a6]">
                    {t(locale, 'finAssetsSection')}
                  </div>
                  {ledgerSummary.assetAccounts.map(({ account, balance }) => (
                    <div
                      key={account.id}
                      className="flex items-center justify-between gap-2 text-[#424245] dark:text-[#d1d1d6]"
                    >
                      <span>
                        <span className="font-mono text-[12px] text-[#86868b] me-2 dark:text-[#8e8e93]">
                          {account.code}
                        </span>
                        {pickText(account.name, locale)}
                      </span>
                      <span className="font-mono tabular-nums font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {formatMoney(balance, currency, locale)}
                      </span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between pt-2 border-t border-[#f5f5f7] font-semibold text-[#1d1d1f] dark:border-[#2c2c2e] dark:text-[#f5f5f7]">
                    <span>{t(locale, 'finTotalAssets')}</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(ledgerSummary.totalAssets, currency, locale)}
                    </span>
                  </div>
                </div>

                {/* Liabilities */}
                <div className="space-y-2">
                  <div className="text-[12px] font-semibold text-[#6e6e73] dark:text-[#a1a1a6]">
                    {t(locale, 'finLiabilitiesSection')}
                  </div>
                  {ledgerSummary.liabilityAccounts.map(({ account, balance }) => (
                    <div
                      key={account.id}
                      className="flex items-center justify-between gap-2 text-[#424245] dark:text-[#d1d1d6]"
                    >
                      <span>
                        <span className="font-mono text-[12px] text-[#86868b] me-2 dark:text-[#8e8e93]">
                          {account.code}
                        </span>
                        {pickText(account.name, locale)}
                      </span>
                      <span className="font-mono tabular-nums font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {formatMoney(balance, currency, locale)}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Equity */}
                <div className="space-y-2">
                  <div className="text-[12px] font-semibold text-[#6e6e73] dark:text-[#a1a1a6]">
                    {t(locale, 'finEquitySection')}
                  </div>
                  {ledgerSummary.equityAccounts.map(({ account, balance }) => (
                    <div
                      key={account.id}
                      className="flex items-center justify-between gap-2 text-[#424245] dark:text-[#d1d1d6]"
                    >
                      <span>
                        <span className="font-mono text-[12px] text-[#86868b] me-2 dark:text-[#8e8e93]">
                          {account.code}
                        </span>
                        {pickText(account.name, locale)}
                      </span>
                      <span className="font-mono tabular-nums font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {formatMoney(balance, currency, locale)}
                      </span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between gap-2 text-[#424245] dark:text-[#d1d1d6]">
                    <span>{t(locale, 'finCurrentPeriodEarnings')}</span>
                    <span className="font-mono tabular-nums font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {formatMoney(ledgerSummary.netIncome, currency, locale)}
                    </span>
                  </div>
                </div>

                <div className="pt-4 border-t border-[#d2d2d7]/70 flex items-center justify-between font-semibold text-[#1d1d1f] dark:border-[#38383a]/70 dark:text-[#f5f5f7]">
                  <span className="text-[15px]">
                    {t(locale, 'finTotalLiabEquity')}
                  </span>
                  <span className="font-mono text-[18px] tabular-nums">
                    {formatMoney(
                      ledgerSummary.totalLiabAndEquity,
                      currency,
                      locale,
                    )}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            {/* Cash Flow Statement (Direct Method from 1010 Cash Ledger) */}
            <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
              <div className="px-6 py-5 border-b border-[#f5f5f7] dark:border-[#2c2c2e]">
                <h3 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'finCashFlowTitle')}
                </h3>
                <p className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                  {t(locale, 'finCashFlowSubtitle')}
                </p>
              </div>
              <div className="p-6 space-y-5 text-[13.5px]">
                <div className="space-y-2">
                  <div className="text-[12px] font-semibold text-[#6e6e73] dark:text-[#a1a1a6]">
                    {t(locale, 'finCashInflowsLabel')}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[#424245] dark:text-[#d1d1d6]">
                    <span>{t(locale, 'finCashCollectionsItem')}</span>
                    <span className="font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-400">
                      +{formatMoney(ledgerSummary.cashFlow.collectionsInflowUsd, currency, locale)}
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-[12px] font-semibold text-[#6e6e73] dark:text-[#a1a1a6]">
                    {t(locale, 'finCashOutflowsLabel')}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[#424245] dark:text-[#d1d1d6]">
                    <span>{t(locale, 'finCashExpensesItem')}</span>
                    <span className="font-mono tabular-nums font-medium text-rose-700 dark:text-rose-400">
                      -{formatMoney(ledgerSummary.cashFlow.expensesOutflowUsd, currency, locale)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[#424245] dark:text-[#d1d1d6]">
                    <span>{t(locale, 'finCashVendorPaymentsItem')}</span>
                    <span className="font-mono tabular-nums font-medium text-rose-700 dark:text-rose-400">
                      -{formatMoney(ledgerSummary.cashFlow.vendorPaymentsOutflowUsd, currency, locale)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[#424245] dark:text-[#d1d1d6]">
                    <span>{t(locale, 'finCashRefundsItem')}</span>
                    <span className="font-mono tabular-nums font-medium text-rose-700 dark:text-rose-400">
                      -{formatMoney(ledgerSummary.cashFlow.refundsOutflowUsd, currency, locale)}
                    </span>
                  </div>
                </div>

                <div className="pt-4 border-t border-[#d2d2d7]/70 flex items-center justify-between dark:border-[#38383a]/70">
                  <div>
                    <div className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {t(locale, 'finNetCashFlowLabel')}
                    </div>
                    <div className="text-[12px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                      {t(locale, 'finEndingCashCheck')}:{' '}
                      {formatMoney(ledgerSummary.cashBalance, currency, locale)}
                    </div>
                  </div>
                  <div
                    className={`font-mono text-[18px] font-semibold tabular-nums ${
                      ledgerSummary.cashFlow.netCashFlowUsd >= 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {formatMoney(ledgerSummary.cashFlow.netCashFlowUsd, currency, locale)}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-6">
              {/* AR Aging Strip */}
              <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
                <div className="flex items-center justify-between gap-2 mb-4">
                  <h3 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {t(locale, 'finArAgingTitle')}
                  </h3>
                  <span className="font-mono text-[13px] font-semibold text-[#0066cc] tabular-nums dark:text-[#2997ff]">
                    {formatMoney(ledgerSummary.receivablesBalance, currency, locale)}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {(
                    [
                      ['finAging0_30', arAging.d0_30],
                      ['finAging31_60', arAging.d31_60],
                      ['finAging61_90', arAging.d61_90],
                      ['finAging90Plus', arAging.d90_plus],
                    ] as const
                  ).map(([labelKey, amount]) => (
                    <div
                      key={labelKey}
                      className="bg-[#f5f5f7]/70 rounded-[14px] p-4 dark:bg-[#2c2c2e]/70"
                    >
                      <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        {t(locale, labelKey)}
                      </div>
                      <div className="mt-1.5 font-mono text-[17px] font-semibold text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                        {formatMoney(amount, currency, locale)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* AP Aging Strip */}
              <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
                <div className="flex items-center justify-between gap-2 mb-4">
                  <h3 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {t(locale, 'finApAgingTitle')}
                  </h3>
                  <span className="font-mono text-[13px] font-semibold text-amber-700 tabular-nums dark:text-amber-400">
                    {formatMoney(ledgerSummary.payablesBalance, currency, locale)}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {(
                    [
                      ['finAging0_30', apAging.d0_30],
                      ['finAging31_60', apAging.d31_60],
                      ['finAging61_90', apAging.d61_90],
                      ['finAging90Plus', apAging.d90_plus],
                    ] as const
                  ).map(([labelKey, amount]) => (
                    <div
                      key={labelKey}
                      className="bg-[#f5f5f7]/70 rounded-[14px] p-4 dark:bg-[#2c2c2e]/70"
                    >
                      <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        {t(locale, labelKey)}
                      </div>
                      <div className="mt-1.5 font-mono text-[17px] font-semibold text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                        {formatMoney(amount, currency, locale)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 6: DOUBLE-ENTRY LEDGER ==================== */}
      {tab === 'ledger' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] px-4 py-3 flex items-center justify-between gap-3 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-[#86868b] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none dark:text-[#8e8e93]" />
              <input
                type="text"
                value={ledQuery}
                onChange={(e) => {
                  setLedQuery(e.target.value);
                  setLedPage(1);
                }}
                placeholder={t(locale, 'pagSearchRecordsPh')}
                className="w-full h-9 rounded-full bg-[#f5f5f7]/70 border border-[#d2d2d7] ps-9 pe-4 text-[13px] text-[#1d1d1f] placeholder:text-[#86868b] focus:bg-white focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:text-[#f5f5f7] dark:placeholder:text-[#8e8e93] dark:focus:bg-[#1c1c1e]"
              />
            </div>
          </div>

          {ledgerQuery.items.length === 0 ? (
            <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] px-6 py-12 text-center text-[13.5px] text-[#86868b] dark:bg-[#1c1c1e] dark:border-[#38383a]/60 dark:text-[#8e8e93]">
              {t(locale, 'noResults')}
            </div>
          ) : (
            ledgerQuery.items.map((entry) => (
              <div
                key={entry.id}
                className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60"
              >
                <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#f5f5f7] flex flex-wrap items-center justify-between gap-2 dark:border-[#2c2c2e]">
                  <div className="text-[14px] sm:text-[14.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    <span className="font-mono text-[12.5px] text-[#0066cc] me-2.5 font-medium dark:text-[#2997ff]">
                      {entry.reference}
                    </span>
                    {pickText(entry.description, locale)}
                  </div>
                  <div className="text-[12px] sm:text-[12.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                    {formatDate(entry.createdAt, calendar, locale, true)}
                  </div>
                </div>
                <div className="divide-y divide-[#f5f5f7] md:hidden dark:divide-[#2c2c2e]">
                  {entry.lines.map((line, i) => (
                    <div key={i} className="px-4 py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0 text-[13px] text-[#424245] dark:text-[#d1d1d6]">
                        <span className="font-mono text-[12px] text-[#86868b] me-2 dark:text-[#8e8e93]">
                          {line.accountCode}
                        </span>
                        <span className="truncate">{pickText(line.accountName, locale)}</span>
                      </div>
                      <div className="text-end shrink-0 font-mono text-[12.5px] tabular-nums">
                        {line.debitUsd > 0 && (
                          <div className="text-[#1d1d1f] font-medium dark:text-[#f5f5f7]">
                            <span className="text-[10.5px] text-[#86868b] me-1 dark:text-[#8e8e93]">
                              {t(locale, 'debit')}
                            </span>
                            {formatMoney(line.debitUsd, currency, locale)}
                          </div>
                        )}
                        {line.creditUsd > 0 && (
                          <div className="text-[#1d1d1f] font-medium dark:text-[#f5f5f7]">
                            <span className="text-[10.5px] text-[#86868b] me-1 dark:text-[#8e8e93]">
                              {t(locale, 'credit')}
                            </span>
                            {formatMoney(line.creditUsd, currency, locale)}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                <table className="hidden md:table w-full text-[13px]">
                  <thead>
                    <tr className="text-[#6e6e73] border-b border-[#f5f5f7] dark:text-[#a1a1a6] dark:border-[#2c2c2e]">
                      <th className="text-start font-medium px-6 py-2.5">
                        {t(locale, 'account')}
                      </th>
                      <th className="text-end font-medium px-4 py-2.5">
                        {t(locale, 'debit')}
                      </th>
                      <th className="text-end font-medium px-6 py-2.5">
                        {t(locale, 'credit')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                    {entry.lines.map((line, i) => (
                      <tr key={i}>
                        <td className="px-6 py-3 text-[#424245] dark:text-[#d1d1d6]">
                          <span className="font-mono text-[#86868b] me-2.5 dark:text-[#8e8e93]">
                            {line.accountCode}
                          </span>
                          {pickText(line.accountName, locale)}
                        </td>
                        <td className="px-4 py-3 text-end font-mono tabular-nums text-[#1d1d1f] font-medium dark:text-[#f5f5f7]">
                          {line.debitUsd > 0
                            ? formatMoney(line.debitUsd, currency, locale)
                            : '—'}
                        </td>
                        <td className="px-6 py-3 text-end font-mono tabular-nums text-[#1d1d1f] font-medium dark:text-[#f5f5f7]">
                          {line.creditUsd > 0
                            ? formatMoney(line.creditUsd, currency, locale)
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))
          )}

          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <PaginationBar
              page={ledgerQuery.page}
              pageSize={ledgerQuery.pageSize}
              total={ledgerQuery.total}
              totalPages={ledgerQuery.totalPages}
              loading={ledgerQuery.loading}
              onPageChange={setLedPage}
              onPageSizeChange={setLedPageSize}
            />
          </div>
        </div>
      )}

      {/* ==================== MODAL: RECORD PARTIAL / FULL PAYMENT ==================== */}
      {paymentInvoice && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-[24px] w-full max-w-lg shadow-2xl border border-[#d2d2d7]/60 overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="px-6 py-4 border-b border-[#f5f5f7] flex items-center justify-between dark:border-[#2c2c2e]">
              <div>
                <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'finRecordPaymentBtn')}
                </h2>
                <div className="text-[12px] text-[#6e6e73] font-mono dark:text-[#a1a1a6]">
                  {paymentInvoice.number} · {t(locale, 'finRemainingBalance')}:{' '}
                  {formatMoney(
                    Math.max(
                      0,
                      paymentInvoice.totalUsd -
                        (paymentInvoice.creditedUsd ?? 0) -
                        paymentInvoice.paidUsd,
                    ),
                    currency,
                    locale,
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPaymentInvoice(null)}
                className="w-8 h-8 rounded-full hover:bg-[#f5f5f7] flex items-center justify-center text-[#6e6e73] dark:hover:bg-[#2c2c2e] dark:text-[#a1a1a6]"
                aria-label={t(locale, 'close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRecordPaymentSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                      {t(locale, 'finPaymentAmountLabel')} ({currency})
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const rem = Math.max(
                          0,
                          paymentInvoice.totalUsd -
                            (paymentInvoice.creditedUsd ?? 0) -
                            paymentInvoice.paidUsd,
                        );
                        setPayAmountInput(
                          usdToCurrencyDisplayNumber(rem, currency),
                        );
                      }}
                      className="text-[11.5px] font-medium text-[#0066cc] hover:underline dark:text-[#2997ff]"
                    >
                      {t(locale, 'finPayFullRemainingBtn')}
                    </button>
                  </div>
                  <input
                    type="number"
                    required
                    min={0.01}
                    step="any"
                    value={payAmountInput}
                    onChange={(e) => setPayAmountInput(e.target.value)}
                    className={`${PILL_INPUT} tabular-nums`}
                  />
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {t(locale, 'finPaymentMethodLabel')}
                  </label>
                  <select
                    value={payMethod}
                    onChange={(e) =>
                      setPayMethod(e.target.value as PaymentMethod)
                    }
                    className={PILL_SELECT}
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {tPaymentMethod(locale, m)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                  {t(locale, 'finPaymentRefLabel')}
                </label>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder={t(locale, 'finPaymentRefPh')}
                  className={PILL_INPUT}
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                  {t(locale, 'finPaymentNoteLabel')}
                </label>
                <input
                  type="text"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder={t(locale, 'finPaymentNotePh')}
                  className={PILL_INPUT}
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setPaymentInvoice(null)}
                  className="px-4 py-2 text-[13px] font-medium text-[#424245] hover:bg-[#f5f5f7] rounded-full transition-colors dark:text-[#d1d1d6] dark:hover:bg-[#2c2c2e]"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={payBusy || !payAmountInput}
                  className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-60 rounded-full transition-colors"
                >
                  {payBusy
                    ? t(locale, 'savingEllipsis')
                    : t(locale, 'finRecordPaymentBtn')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: NEW QUOTE ==================== */}
      {quoteDialogOpen && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-[24px] w-full max-w-2xl shadow-2xl border border-[#d2d2d7]/60 overflow-visible my-6 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="px-6 py-4 border-b border-[#f5f5f7] flex items-center justify-between dark:border-[#2c2c2e]">
              <div>
                <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {editingQuote
                    ? locale === 'fa'
                      ? 'ویرایش پیش‌فاکتور'
                      : 'Edit Quote'
                    : t(locale, 'finNewQuoteBtn')}
                </h2>
                {editingQuote && (
                  <div className="text-[12px] font-mono text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                    {editingQuote.number}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={closeQuoteDialog}
                className="w-8 h-8 rounded-full hover:bg-[#f5f5f7] flex items-center justify-center text-[#6e6e73] dark:hover:bg-[#2c2c2e] dark:text-[#a1a1a6]"
                aria-label={t(locale, 'close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateQuoteSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {t(locale, 'selectParty')}
                  </label>
                  <SearchableSelect<Party>
                    resource="parties"
                    value={qtPartyId}
                    onChange={(id) => setQtPartyId(id)}
                    selectedLabel={(() => {
                      const p = state.parties.find((x) => x.id === qtPartyId);
                      return p ? pickText(p.name, locale) : undefined;
                    })()}
                    selectedSublabel={
                      state.parties.find((x) => x.id === qtPartyId)?.code
                    }
                    placeholder={t(locale, 'selectParty')}
                    getOptionId={(p) => p.id}
                    getOptionLabel={(p) => pickText(p.name, locale)}
                    getOptionSublabel={(p) => `${p.code} · ${p.email}`}
                  />
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {t(locale, 'finValidUntil')}
                  </label>
                  <DatePicker
                    value={qtValidUntil}
                    onChange={setQtValidUntil}
                    className={`${PILL_INPUT} tabular-nums`}
                  />
                </div>
              </div>

              {canManageOwners && (
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {locale === 'fa' ? 'کاربر مسئول' : 'Record Owner'}
                  </label>
                  <select
                    value={qtOwnerUserId}
                    onChange={(e) => setQtOwnerUserId(e.target.value)}
                    className={PILL_INPUT}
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

              {/* Dynamic Line Items */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                    {t(locale, 'finQuoteLinesLabel')} ({currency})
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setQtLines((prev) => [
                        ...prev,
                        { description: '', quantity: '1', unitPriceInput: '' },
                      ])
                    }
                    className="text-[12px] font-medium text-[#0066cc] hover:underline inline-flex items-center gap-1 dark:text-[#2997ff]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {t(locale, 'addLine')}
                  </button>
                </div>

                {qtLines.map((line, idx) => {
                  const matchedCat = line.itemId
                    ? state.catalog.find((c) => c.id === line.itemId)
                    : undefined;
                  return (
                  <div
                    key={idx}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                  >
                    <div className="sm:col-span-3">
                      <SearchableSelect<CatalogItem>
                        resource="catalog"
                        size="sm"
                        clearable
                        value={line.itemId ?? ''}
                        selectedLabel={
                          matchedCat ? pickText(matchedCat.name, locale) : undefined
                        }
                        placeholder={t(locale, 'finQuoteFromCatalogPh')}
                        getOptionId={(c) => c.id}
                        getOptionLabel={(c) => pickText(c.name, locale)}
                        getOptionSublabel={(c) =>
                          `${c.sku} · ${formatMoney(c.unitPriceUsd, currency, locale)}`
                        }
                        onChange={(id, cat) => {
                          if (!id || !cat) {
                            setQtLines((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, itemId: undefined } : item,
                              ),
                            );
                            return;
                          }
                          setQtLines((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    itemId: cat.id,
                                    description: pickText(cat.name, locale),
                                    unitPriceInput: usdToCurrencyDisplayNumber(
                                      cat.unitPriceUsd,
                                      currency,
                                    ),
                                  }
                                : item,
                            ),
                          );
                        }}
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <input
                        type="text"
                        required
                        value={line.description}
                        onChange={(e) =>
                          setQtLines((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, description: e.target.value }
                                : item,
                            ),
                          )
                        }
                        placeholder={t(locale, 'finQuoteLineDescPh')}
                        className={PILL_INPUT}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="number"
                        required
                        min={1}
                        value={line.quantity}
                        onChange={(e) =>
                          setQtLines((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, quantity: e.target.value }
                                : item,
                            ),
                          )
                        }
                        placeholder={t(locale, 'quantity')}
                        className={`${PILL_INPUT} tabular-nums text-center`}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="number"
                        required
                        min={0.01}
                        step="any"
                        value={line.unitPriceInput}
                        onChange={(e) =>
                          setQtLines((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, unitPriceInput: e.target.value }
                                : item,
                            ),
                          )
                        }
                        placeholder={t(locale, 'unitPrice')}
                        className={`${PILL_INPUT} tabular-nums`}
                      />
                    </div>
                    <div className="sm:col-span-1 flex justify-end">
                      {qtLines.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setQtLines((prev) =>
                              prev.filter((_, i) => i !== idx),
                            )
                          }
                          className="text-[#86868b] hover:text-rose-600 p-1 dark:text-[#8e8e93] dark:hover:text-rose-300"
                          aria-label={t(locale, 'remove')}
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
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                  {t(locale, 'notesLabel')}
                </label>
                <textarea
                  rows={2}
                  value={qtNotes}
                  onChange={(e) => setQtNotes(e.target.value)}
                  placeholder={t(locale, 'finQuoteNotesPh')}
                  className={ROUNDED_TEXTAREA}
                />
              </div>

              {/* Totals Preview */}
              <div className="bg-[#f5f5f7]/70 rounded-[14px] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[13px] dark:bg-[#2c2c2e]/70">
                <div className="text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                  {t(locale, 'subtotal')}:{' '}
                  {formatMoney(quotePreview.subtotalUsd, currency, locale)} ·{' '}
                  {t(locale, 'tax')} ({(quotePreview.taxRate * 100).toFixed(1)}%):{' '}
                  {formatMoney(quotePreview.taxUsd, currency, locale)}
                </div>
                <div className="font-semibold text-[15px] text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                  {t(locale, 'total')}:{' '}
                  {formatMoney(quotePreview.totalUsd, currency, locale)}
                </div>
              </div>

              <div className="pt-1 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={closeQuoteDialog}
                  className="px-4 py-2 text-[13px] font-medium text-[#424245] hover:bg-[#f5f5f7] rounded-full transition-colors dark:text-[#d1d1d6] dark:hover:bg-[#2c2c2e]"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={qtBusy || quotePreview.subtotalUsd <= 0}
                  className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-60 rounded-full transition-colors"
                >
                  {qtBusy
                    ? t(locale, 'savingEllipsis')
                    : editingQuote
                      ? locale === 'fa'
                        ? 'ذخیره تغییرات'
                        : 'Save Changes'
                      : t(locale, 'create')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: STANDALONE MANUAL INVOICE ==================== */}
      {manualInvOpen && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-[24px] w-full max-w-2xl shadow-2xl border border-[#d2d2d7]/60 overflow-visible my-6 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="px-6 py-4 border-b border-[#f5f5f7] flex items-center justify-between dark:border-[#2c2c2e]">
              <div>
                <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {locale === 'fa'
                    ? 'صدور فاکتور دستی جدید'
                    : 'Issue Standalone Invoice'}
                </h2>
                <p className="text-[12px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                  {locale === 'fa'
                    ? 'بدون نیاز به تعریف قبلی کالا در انبار — می‌توانید شرح خدمات یا ردیف‌ها را مستقیم وارد کنید.'
                    : 'No pre-defined catalog product required — type any service or item line directly.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManualInvOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-[#f5f5f7] flex items-center justify-center text-[#6e6e73] dark:hover:bg-[#2c2c2e] dark:text-[#a1a1a6]"
                aria-label={t(locale, 'close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleCreateManualInvoiceSubmit}
              className="p-6 space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {t(locale, 'selectParty')}
                  </label>
                  <SearchableSelect<Party>
                    resource="parties"
                    value={miPartyId}
                    onChange={(id) => setMiPartyId(id)}
                    selectedLabel={(() => {
                      const p = state.parties.find((x) => x.id === miPartyId);
                      return p ? pickText(p.name, locale) : undefined;
                    })()}
                    selectedSublabel={
                      state.parties.find((x) => x.id === miPartyId)?.code
                    }
                    placeholder={t(locale, 'selectParty')}
                    getOptionId={(p) => p.id}
                    getOptionLabel={(p) => pickText(p.name, locale)}
                    getOptionSublabel={(p) => `${p.code} · ${p.email}`}
                  />
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {locale === 'fa' ? 'تاریخ سررسید (اختیاری)' : 'Due Date (Optional)'}
                  </label>
                  <DatePicker
                    value={miDueDate}
                    onChange={setMiDueDate}
                    className={`${PILL_INPUT} tabular-nums`}
                  />
                </div>
              </div>

              {canManageOwners && (
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {locale === 'fa' ? 'کاربر مسئول' : 'Record Owner'}
                  </label>
                  <select
                    value={miOwnerUserId}
                    onChange={(e) => setMiOwnerUserId(e.target.value)}
                    className={PILL_INPUT}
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

              {/* Dynamic Line Items (Catalog optional, free-text first-class) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                    {t(locale, 'finQuoteLinesLabel')} ({currency})
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setMiLines((prev) => [
                        ...prev,
                        { description: '', quantity: '1', unitPriceInput: '' },
                      ])
                    }
                    className="text-[12px] font-medium text-[#0066cc] hover:underline inline-flex items-center gap-1 dark:text-[#2997ff]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {t(locale, 'addLine')}
                  </button>
                </div>

                {miLines.map((line, idx) => {
                  const matchedCat = line.itemId
                    ? state.catalog.find((c) => c.id === line.itemId)
                    : undefined;
                  return (
                    <div
                      key={idx}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                    >
                      <div className="sm:col-span-3">
                        <SearchableSelect<CatalogItem>
                          resource="catalog"
                          size="sm"
                          clearable
                          value={line.itemId ?? ''}
                          selectedLabel={
                            matchedCat
                              ? pickText(matchedCat.name, locale)
                              : undefined
                          }
                          placeholder={t(locale, 'finQuoteFromCatalogPh')}
                          getOptionId={(c) => c.id}
                          getOptionLabel={(c) => pickText(c.name, locale)}
                          getOptionSublabel={(c) =>
                            `${c.sku} · ${formatMoney(c.unitPriceUsd, currency, locale)}`
                          }
                          onChange={(id, cat) => {
                            if (!id || !cat) {
                              setMiLines((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? { ...item, itemId: undefined }
                                    : item,
                                ),
                              );
                              return;
                            }
                            setMiLines((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      itemId: cat.id,
                                      description: pickText(cat.name, locale),
                                      unitPriceInput: usdToCurrencyDisplayNumber(
                                        cat.unitPriceUsd,
                                        currency,
                                      ),
                                    }
                                  : item,
                              ),
                            );
                          }}
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <input
                          type="text"
                          required
                          value={line.description}
                          onChange={(e) =>
                            setMiLines((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, description: e.target.value }
                                  : item,
                              ),
                            )
                          }
                          placeholder={t(locale, 'finQuoteLineDescPh')}
                          className={PILL_INPUT}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <input
                          type="number"
                          required
                          min={1}
                          value={line.quantity}
                          onChange={(e) =>
                            setMiLines((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, quantity: e.target.value }
                                  : item,
                              ),
                            )
                          }
                          placeholder={t(locale, 'quantity')}
                          className={`${PILL_INPUT} tabular-nums text-center`}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <input
                          type="number"
                          required
                          min={0.01}
                          step="any"
                          value={line.unitPriceInput}
                          onChange={(e) =>
                            setMiLines((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, unitPriceInput: e.target.value }
                                  : item,
                              ),
                            )
                          }
                          placeholder={t(locale, 'unitPrice')}
                          className={`${PILL_INPUT} tabular-nums`}
                        />
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        {miLines.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setMiLines((prev) =>
                                prev.filter((_, i) => i !== idx),
                              )
                            }
                            className="text-[#86868b] hover:text-rose-600 p-1 dark:text-[#8e8e93] dark:hover:text-rose-300"
                            aria-label={t(locale, 'remove')}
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
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                  {t(locale, 'notesLabel')}
                </label>
                <textarea
                  rows={2}
                  value={miNotes}
                  onChange={(e) => setMiNotes(e.target.value)}
                  placeholder={t(locale, 'finQuoteNotesPh')}
                  className={ROUNDED_TEXTAREA}
                />
              </div>

              {canPay && (
                <label className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-[14px] bg-emerald-50/70 border border-emerald-200/70 text-[13px] text-[#1d1d1f] cursor-pointer dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-[#f5f5f7]">
                  <input
                    type="checkbox"
                    checked={miMarkPaid}
                    onChange={(e) => setMiMarkPaid(e.target.checked)}
                    className="w-4 h-4 rounded accent-[#0071e3]"
                  />
                  <span>
                    {locale === 'fa'
                      ? 'ثبت به‌عنوان پرداخت‌شده (تسویه نقدی/بانکی فوری و ثبت در ارزش مشتری)'
                      : 'Mark as paid immediately (posts cash/bank settlement & updates customer LTV)'}
                  </span>
                </label>
              )}

              {/* Totals Preview */}
              <div className="bg-[#f5f5f7]/70 rounded-[14px] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[13px] dark:bg-[#2c2c2e]/70">
                <div className="text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                  {t(locale, 'subtotal')}:{' '}
                  {formatMoney(manualInvPreview.subtotalUsd, currency, locale)}{' '}
                  · {t(locale, 'tax')} (
                  {(manualInvPreview.taxRate * 100).toFixed(1)}%):{' '}
                  {formatMoney(manualInvPreview.taxUsd, currency, locale)}
                </div>
                <div className="font-semibold text-[15px] text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                  {t(locale, 'total')}:{' '}
                  {formatMoney(manualInvPreview.totalUsd, currency, locale)}
                </div>
              </div>

              <div className="pt-1 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setManualInvOpen(false)}
                  className="px-4 py-2 text-[13px] font-medium text-[#424245] hover:bg-[#f5f5f7] rounded-full transition-colors dark:text-[#d1d1d6] dark:hover:bg-[#2c2c2e]"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={miBusy || !miPartyId || manualInvPreview.subtotalUsd <= 0}
                  className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-60 rounded-full transition-colors"
                >
                  {miBusy
                    ? t(locale, 'savingEllipsis')
                    : locale === 'fa'
                      ? 'صدور فاکتور'
                      : 'Issue Invoice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: RECORD EXPENSE ==================== */}
      {expenseModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-[24px] w-full max-w-lg shadow-2xl border border-[#d2d2d7]/60 overflow-visible my-6 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="px-6 py-4 border-b border-[#f5f5f7] flex items-center justify-between dark:border-[#2c2c2e]">
              <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'finNewExpenseBtn')}
              </h2>
              <button
                type="button"
                onClick={() => setExpenseModalOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-[#f5f5f7] flex items-center justify-center text-[#6e6e73] dark:hover:bg-[#2c2c2e] dark:text-[#a1a1a6]"
                aria-label={t(locale, 'close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateExpenseSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {t(locale, 'finVendorLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    value={expVendor}
                    onChange={(e) => setExpVendor(e.target.value)}
                    placeholder={t(locale, 'finVendorPh')}
                    className={PILL_INPUT}
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {t(locale, 'total')} ({currency})
                  </label>
                  <input
                    type="number"
                    required
                    min={0.01}
                    step="any"
                    value={expAmountInput}
                    onChange={(e) => setExpAmountInput(e.target.value)}
                    className={`${PILL_INPUT} tabular-nums`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                  {t(locale, 'finExpenseDescLabel')}
                </label>
                <input
                  type="text"
                  required
                  value={expDesc}
                  onChange={(e) => setExpDesc(e.target.value)}
                  placeholder={t(locale, 'finExpenseDescPh')}
                  className={PILL_INPUT}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {t(locale, 'finExpenseAccountLabel')}
                  </label>
                  <SearchableSelect<LedgerAccount>
                    resource="accounts"
                    filters={{ type: 'expense' }}
                    value={expAccountCode}
                    onChange={(code) => code && setExpAccountCode(code)}
                    selectedLabel={(() => {
                      const acc = expenseAccounts.find(
                        (a) => a.code === expAccountCode,
                      );
                      return acc
                        ? `${acc.code} — ${pickText(acc.name, locale)}`
                        : expAccountCode;
                    })()}
                    getOptionId={(acc) => acc.code}
                    getOptionLabel={(acc) => pickText(acc.name, locale)}
                    getOptionSublabel={(acc) => acc.code}
                  />
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {t(locale, 'finExpenseProjectLabel')}
                  </label>
                  <SearchableSelect<{
                    id: string;
                    code: string;
                    title: { fa: string; en: string };
                  }>
                    resource="projects"
                    clearable
                    clearLabel={t(locale, 'finNoProjectOption')}
                    value={expProjectId}
                    onChange={(id) => setExpProjectId(id)}
                    selectedLabel={(() => {
                      const prj = state.projects.find(
                        (p) => p.id === expProjectId,
                      );
                      return prj ? pickText(prj.title, locale) : undefined;
                    })()}
                    selectedSublabel={
                      state.projects.find((p) => p.id === expProjectId)?.code
                    }
                    placeholder={t(locale, 'finNoProjectOption')}
                    getOptionId={(p) => p.id}
                    getOptionLabel={(p) => pickText(p.title, locale)}
                    getOptionSublabel={(p) => p.code}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {t(locale, 'finExpenseDateLabel')}
                  </label>
                  <DatePicker
                    value={expDate}
                    onChange={setExpDate}
                    className={`${PILL_INPUT} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {t(locale, 'finReceiptRefLabel')}
                  </label>
                  <input
                    type="text"
                    value={expReceipt}
                    onChange={(e) => setExpReceipt(e.target.value)}
                    placeholder={t(locale, 'finReceiptRefPh')}
                    className={PILL_INPUT}
                  />
                </div>
              </div>

              {canPay && (
                <label className="inline-flex items-center gap-2 text-[13px] text-[#1d1d1f] cursor-pointer select-none dark:text-[#f5f5f7]">
                  <input
                    type="checkbox"
                    checked={expApproveNow}
                    onChange={(e) => setExpApproveNow(e.target.checked)}
                    className="w-4 h-4 rounded accent-[#0071e3]"
                  />
                  {t(locale, 'finApproveNowCheck')}
                </label>
              )}

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setExpenseModalOpen(false)}
                  className="px-4 py-2 text-[13px] font-medium text-[#424245] hover:bg-[#f5f5f7] rounded-full transition-colors dark:text-[#d1d1d6] dark:hover:bg-[#2c2c2e]"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={expBusy || !expVendor.trim() || !expAmountInput}
                  className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-60 rounded-full transition-colors"
                >
                  {expBusy ? t(locale, 'savingEllipsis') : t(locale, 'save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: ADD LEDGER ACCOUNT ==================== */}
      {accountModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-[24px] w-full max-w-md shadow-2xl border border-[#d2d2d7]/60 overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="px-6 py-4 border-b border-[#f5f5f7] flex items-center justify-between dark:border-[#2c2c2e]">
              <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'finNewAccountBtn')}
              </h2>
              <button
                type="button"
                onClick={() => setAccountModalOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-[#f5f5f7] flex items-center justify-center text-[#6e6e73] dark:hover:bg-[#2c2c2e] dark:text-[#a1a1a6]"
                aria-label={t(locale, 'close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateAccountSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {t(locale, 'finAccountCodeLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    value={accCode}
                    onChange={(e) => setAccCode(e.target.value)}
                    placeholder={t(locale, 'finAccountCodePh')}
                    className={`${PILL_INPUT} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {t(locale, 'finAccountTypeLabel')}
                  </label>
                  <select
                    value={accType}
                    onChange={(e) => setAccType(e.target.value as AccountType)}
                    className={PILL_SELECT}
                  >
                    {ACCOUNT_TYPES.map((tp) => (
                      <option key={tp} value={tp}>
                        {tAccountType(locale, tp)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                  {t(locale, 'finAccountNameLabel')}
                </label>
                <input
                  type="text"
                  required
                  value={accName}
                  onChange={(e) => setAccName(e.target.value)}
                  placeholder={t(locale, 'finAccountNamePh')}
                  className={PILL_INPUT}
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setAccountModalOpen(false)}
                  className="px-4 py-2 text-[13px] font-medium text-[#424245] hover:bg-[#f5f5f7] rounded-full transition-colors dark:text-[#d1d1d6] dark:hover:bg-[#2c2c2e]"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={accBusy}
                  className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-60 rounded-full transition-colors"
                >
                  {accBusy ? t(locale, 'savingEllipsis') : t(locale, 'create')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: ISSUE CREDIT NOTE & REFUND ==================== */}
      {creditTargetInvoice && creditNoteImpactPreview && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-[24px] w-full max-w-lg shadow-2xl border border-[#d2d2d7]/60 overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="px-6 py-4 border-b border-[#f5f5f7] flex items-center justify-between dark:border-[#2c2c2e]">
              <div>
                <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'finCreditNoteTitle')}
                </h2>
                <div className="text-[12px] text-[#6e6e73] font-mono dark:text-[#a1a1a6]">
                  {creditTargetInvoice.number} · {t(locale, 'total')}:{' '}
                  {formatMoney(creditNoteImpactPreview.maxCreditUsd, currency, locale)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCreditTargetInvoice(null)}
                className="w-8 h-8 rounded-full hover:bg-[#f5f5f7] flex items-center justify-center text-[#6e6e73] dark:hover:bg-[#2c2c2e] dark:text-[#a1a1a6]"
                aria-label={t(locale, 'close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleIssueCreditNoteSubmit} className="p-6 space-y-4">
              <label className="inline-flex items-center gap-2 text-[13px] text-[#1d1d1f] cursor-pointer select-none dark:text-[#f5f5f7]">
                <input
                  type="checkbox"
                  checked={cnFullCredit}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setCnFullCredit(checked);
                    if (checked) {
                      setCnAmountInput(
                        usdToCurrencyDisplayNumber(
                          creditNoteImpactPreview.maxCreditUsd,
                          currency,
                        ),
                      );
                    }
                  }}
                  className="w-4 h-4 rounded accent-[#0071e3]"
                />
                {t(locale, 'finCreditFullCheck')}
              </label>

              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                  {t(locale, 'finCreditAmountLabel')} ({currency})
                </label>
                <input
                  type="number"
                  required={!cnFullCredit}
                  disabled={cnFullCredit}
                  min={0.01}
                  step="any"
                  value={cnAmountInput}
                  onChange={(e) => setCnAmountInput(e.target.value)}
                  className={`${PILL_INPUT} tabular-nums disabled:opacity-60`}
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                  {t(locale, 'finCreditReasonLabel')}
                </label>
                <textarea
                  rows={2}
                  required
                  value={cnReason}
                  onChange={(e) => setCnReason(e.target.value)}
                  placeholder={t(locale, 'finCreditReasonPh')}
                  className={ROUNDED_TEXTAREA}
                />
              </div>

              <div className="bg-[#f5f5f7]/70 rounded-[14px] px-4 py-3 space-y-1.5 text-[12.5px] dark:bg-[#2c2c2e]/70">
                <div className="flex items-center justify-between text-[#424245] dark:text-[#d1d1d6]">
                  <span>{t(locale, 'finCreditArHint')}</span>
                  <span className="font-mono tabular-nums font-medium">
                    {formatMoney(creditNoteImpactPreview.arReducedUsd, currency, locale)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-rose-700 font-medium dark:text-rose-400">
                  <span>{t(locale, 'finCreditRefundHint')}</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(creditNoteImpactPreview.refundUsd, currency, locale)}
                  </span>
                </div>
              </div>

              <div className="pt-1 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setCreditTargetInvoice(null)}
                  className="px-4 py-2 text-[13px] font-medium text-[#424245] hover:bg-[#f5f5f7] rounded-full transition-colors dark:text-[#d1d1d6] dark:hover:bg-[#2c2c2e]"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={cnBusy || !cnReason.trim()}
                  className="px-5 py-2 text-[13px] font-medium text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 rounded-full transition-colors"
                >
                  {cnBusy ? t(locale, 'savingEllipsis') : t(locale, 'finIssueCreditNoteBtn')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: NEW RECURRING INVOICE SCHEDULE ==================== */}
      {recModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-[24px] w-full max-w-2xl shadow-2xl border border-[#d2d2d7]/60 overflow-visible my-6 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="px-6 py-4 border-b border-[#f5f5f7] flex items-center justify-between dark:border-[#2c2c2e]">
              <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'finNewRecurringBtn')}
              </h2>
              <button
                type="button"
                onClick={() => setRecModalOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-[#f5f5f7] flex items-center justify-center text-[#6e6e73] dark:hover:bg-[#2c2c2e] dark:text-[#a1a1a6]"
                aria-label={t(locale, 'close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateRecurringSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {t(locale, 'finRecurringTitleLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    value={recTitle}
                    onChange={(e) => setRecTitle(e.target.value)}
                    placeholder={t(locale, 'finRecurringTitlePh')}
                    className={PILL_INPUT}
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {t(locale, 'selectParty')}
                  </label>
                  <SearchableSelect<Party>
                    resource="parties"
                    value={recPartyId}
                    onChange={(id) => setRecPartyId(id)}
                    selectedLabel={(() => {
                      const p = state.parties.find((x) => x.id === recPartyId);
                      return p ? pickText(p.name, locale) : undefined;
                    })()}
                    selectedSublabel={
                      state.parties.find((x) => x.id === recPartyId)?.code
                    }
                    placeholder={t(locale, 'selectParty')}
                    getOptionId={(p) => p.id}
                    getOptionLabel={(p) => pickText(p.name, locale)}
                    getOptionSublabel={(p) => `${p.code} · ${p.email}`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {t(locale, 'finRecurringFreqLabel')}
                  </label>
                  <select
                    value={recFrequency}
                    onChange={(e) =>
                      setRecFrequency(e.target.value as RecurringFrequency)
                    }
                    className={PILL_SELECT}
                  >
                    {(['weekly', 'monthly', 'quarterly', 'annual'] as const).map(
                      (freq) => (
                        <option key={freq} value={freq}>
                          {tRecurringFrequency(locale, freq)}
                        </option>
                      ),
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {t(locale, 'finNextRunDate')}
                  </label>
                  <DatePicker
                    value={recNextRunDate}
                    onChange={setRecNextRunDate}
                    className={`${PILL_INPUT} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {t(locale, 'finEndDateOptional')}
                  </label>
                  <DatePicker
                    value={recEndDate}
                    onChange={setRecEndDate}
                    className={`${PILL_INPUT} tabular-nums`}
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                    {t(locale, 'finQuoteLinesLabel')} ({currency})
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setRecLines((prev) => [
                        ...prev,
                        { description: '', quantity: '1', unitPriceInput: '' },
                      ])
                    }
                    className="text-[12px] font-medium text-[#0066cc] hover:underline inline-flex items-center gap-1 dark:text-[#2997ff]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {t(locale, 'addLine')}
                  </button>
                </div>

                {recLines.map((line, idx) => {
                  const matchedCat = line.itemId
                    ? state.catalog.find((c) => c.id === line.itemId)
                    : undefined;
                  return (
                    <div
                      key={idx}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                    >
                      <div className="sm:col-span-3">
                        <SearchableSelect<CatalogItem>
                          resource="catalog"
                          size="sm"
                          clearable
                          value={line.itemId ?? ''}
                          selectedLabel={
                            matchedCat ? pickText(matchedCat.name, locale) : undefined
                          }
                          placeholder={t(locale, 'finQuoteFromCatalogPh')}
                          getOptionId={(c) => c.id}
                          getOptionLabel={(c) => pickText(c.name, locale)}
                          getOptionSublabel={(c) =>
                            `${c.sku} · ${formatMoney(c.unitPriceUsd, currency, locale)}`
                          }
                          onChange={(id, cat) => {
                            if (!id || !cat) {
                              setRecLines((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, itemId: undefined } : item,
                                ),
                              );
                              return;
                            }
                            setRecLines((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      itemId: cat.id,
                                      description: pickText(cat.name, locale),
                                      unitPriceInput: usdToCurrencyDisplayNumber(
                                        cat.unitPriceUsd,
                                        currency,
                                      ),
                                    }
                                  : item,
                              ),
                            );
                          }}
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <input
                          type="text"
                          required
                          value={line.description}
                          onChange={(e) =>
                            setRecLines((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, description: e.target.value }
                                  : item,
                              ),
                            )
                          }
                          placeholder={t(locale, 'finQuoteLineDescPh')}
                          className={PILL_INPUT}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <input
                          type="number"
                          required
                          min={1}
                          value={line.quantity}
                          onChange={(e) =>
                            setRecLines((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, quantity: e.target.value }
                                  : item,
                              ),
                            )
                          }
                          placeholder={t(locale, 'quantity')}
                          className={`${PILL_INPUT} tabular-nums text-center`}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <input
                          type="number"
                          required
                          min={0.01}
                          step="any"
                          value={line.unitPriceInput}
                          onChange={(e) =>
                            setRecLines((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, unitPriceInput: e.target.value }
                                  : item,
                              ),
                            )
                          }
                          placeholder={t(locale, 'unitPrice')}
                          className={`${PILL_INPUT} tabular-nums`}
                        />
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        {recLines.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setRecLines((prev) =>
                                prev.filter((_, i) => i !== idx),
                              )
                            }
                            className="text-[#86868b] hover:text-rose-600 p-1 dark:text-[#8e8e93] dark:hover:text-rose-300"
                            aria-label={t(locale, 'remove')}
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
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                  {t(locale, 'notesLabel')}
                </label>
                <textarea
                  rows={2}
                  value={recNotes}
                  onChange={(e) => setRecNotes(e.target.value)}
                  placeholder={t(locale, 'finQuoteNotesPh')}
                  className={ROUNDED_TEXTAREA}
                />
              </div>

              <div className="bg-[#f5f5f7]/70 rounded-[14px] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[13px] dark:bg-[#2c2c2e]/70">
                <div className="text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                  {t(locale, 'subtotal')}:{' '}
                  {formatMoney(recPreview.subtotalUsd, currency, locale)} ·{' '}
                  {t(locale, 'tax')} ({(recPreview.taxRate * 100).toFixed(1)}%):{' '}
                  {formatMoney(recPreview.taxUsd, currency, locale)}
                </div>
                <div className="font-semibold text-[15px] text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                  {t(locale, 'total')}:{' '}
                  {formatMoney(recPreview.totalUsd, currency, locale)}
                </div>
              </div>

              <div className="pt-1 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setRecModalOpen(false)}
                  className="px-4 py-2 text-[13px] font-medium text-[#424245] hover:bg-[#f5f5f7] rounded-full transition-colors dark:text-[#d1d1d6] dark:hover:bg-[#2c2c2e]"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={recBusy || !recTitle.trim() || recPreview.subtotalUsd <= 0}
                  className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-60 rounded-full transition-colors"
                >
                  {recBusy ? t(locale, 'savingEllipsis') : t(locale, 'create')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: NEW VENDOR BILL ==================== */}
      {billModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-[24px] w-full max-w-lg shadow-2xl border border-[#d2d2d7]/60 overflow-visible my-6 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="px-6 py-4 border-b border-[#f5f5f7] flex items-center justify-between dark:border-[#2c2c2e]">
              <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'finNewVendorBillBtn')}
              </h2>
              <button
                type="button"
                onClick={() => setBillModalOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-[#f5f5f7] flex items-center justify-center text-[#6e6e73] dark:hover:bg-[#2c2c2e] dark:text-[#a1a1a6]"
                aria-label={t(locale, 'close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateVendorBillSubmit} className="p-6 space-y-4">
              {unbilledPurchaseOrders.length > 0 && (
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {t(locale, 'finBillFromPoOptionalLabel')}
                  </label>
                  <select
                    value={billPoId}
                    onChange={(e) => setBillPoId(e.target.value)}
                    className={PILL_SELECT}
                  >
                    <option value="">{t(locale, 'finManualBillOption')}</option>
                    {unbilledPurchaseOrders.map((po) => {
                      const v = state.parties.find((p) => p.id === po.vendorId);
                      return (
                        <option key={po.id} value={po.id}>
                          {po.number} · {v ? pickText(v.name, locale) : po.vendorId} ·{' '}
                          {formatMoney(po.totalUsd, currency, locale)}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              {!billPoId && (
                <>
                  <div>
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                      {t(locale, 'finVendorLabel')}
                    </label>
                    <SearchableSelect<Party>
                      resource="parties"
                      value={billVendorId}
                      selectedLabel={billVendorLabel || undefined}
                      getOptionId={(p) => p.id}
                      getOptionLabel={(p) => pickText(p.name, locale)}
                      getOptionSublabel={(p) => p.code}
                      onChange={(id, p) => {
                        setBillVendorId(id);
                        setBillVendorLabel(p ? pickText(p.name, locale) : '');
                      }}
                    />
                  </div>

                  <div>
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                      {t(locale, 'subtotal')} ({currency})
                    </label>
                    <input
                      type="number"
                      required
                      min={0.01}
                      step="any"
                      value={billSubtotalInput}
                      onChange={(e) => setBillSubtotalInput(e.target.value)}
                      dir="ltr"
                      className={`${PILL_INPUT} tabular-nums`}
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                  {t(locale, 'finPrintDueDate')}
                </label>
                <DatePicker
                  value={billDueDate}
                  onChange={setBillDueDate}
                  className={PILL_INPUT}
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                  {t(locale, 'notesLabel')}
                </label>
                <textarea
                  rows={2}
                  value={billNotes}
                  onChange={(e) => setBillNotes(e.target.value)}
                  className={ROUNDED_TEXTAREA}
                />
              </div>

              <div className="pt-1 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setBillModalOpen(false)}
                  className="px-4 py-2 text-[13px] font-medium text-[#424245] hover:bg-[#f5f5f7] rounded-full transition-colors dark:text-[#d1d1d6] dark:hover:bg-[#2c2c2e]"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={
                    billBusy ||
                    (!billPoId && (!billVendorId || Number(billSubtotalInput) <= 0))
                  }
                  className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-60 rounded-full transition-colors"
                >
                  {billBusy ? t(locale, 'savingEllipsis') : t(locale, 'create')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: RECORD VENDOR BILL PAYMENT ==================== */}
      {payBillTarget && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-[24px] w-full max-w-lg shadow-2xl border border-[#d2d2d7]/60 overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="px-6 py-4 border-b border-[#f5f5f7] flex items-center justify-between dark:border-[#2c2c2e]">
              <div>
                <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'finRecordVendorPaymentTitle')}
                </h2>
                <div className="text-[12px] text-[#6e6e73] font-mono dark:text-[#a1a1a6]">
                  {payBillTarget.number} · {t(locale, 'finRemainingBalance')}:{' '}
                  {formatMoney(
                    Math.max(0, payBillTarget.totalUsd - payBillTarget.paidUsd),
                    currency,
                    locale,
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPayBillTarget(null)}
                className="w-8 h-8 rounded-full hover:bg-[#f5f5f7] flex items-center justify-center text-[#6e6e73] dark:hover:bg-[#2c2c2e] dark:text-[#a1a1a6]"
                aria-label={t(locale, 'close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handlePayBillSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                      {t(locale, 'finPaymentAmountLabel')} ({currency})
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const rem = Math.max(
                          0,
                          payBillTarget.totalUsd - payBillTarget.paidUsd,
                        );
                        setPayBillAmountInput(
                          usdToCurrencyDisplayNumber(rem, currency),
                        );
                      }}
                      className="text-[11.5px] font-medium text-[#0066cc] hover:underline dark:text-[#2997ff]"
                    >
                      {t(locale, 'finPayFullRemainingBtn')}
                    </button>
                  </div>
                  <input
                    type="number"
                    required
                    min={0.01}
                    step="any"
                    value={payBillAmountInput}
                    onChange={(e) => setPayBillAmountInput(e.target.value)}
                    dir="ltr"
                    className={`${PILL_INPUT} tabular-nums`}
                  />
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {t(locale, 'finPaymentMethodLabel')}
                  </label>
                  <select
                    value={payBillMethod}
                    onChange={(e) =>
                      setPayBillMethod(e.target.value as PaymentMethod)
                    }
                    className={PILL_SELECT}
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {tPaymentMethod(locale, m)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                  {t(locale, 'finPaymentRefLabel')}
                </label>
                <input
                  type="text"
                  value={payBillRef}
                  onChange={(e) => setPayBillRef(e.target.value)}
                  placeholder={t(locale, 'finPaymentRefPh')}
                  className={PILL_INPUT}
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                  {t(locale, 'finPaymentNoteLabel')}
                </label>
                <input
                  type="text"
                  value={payBillNote}
                  onChange={(e) => setPayBillNote(e.target.value)}
                  placeholder={t(locale, 'finPaymentNotePh')}
                  className={PILL_INPUT}
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setPayBillTarget(null)}
                  className="px-4 py-2 text-[13px] font-medium text-[#424245] hover:bg-[#f5f5f7] rounded-full transition-colors dark:text-[#d1d1d6] dark:hover:bg-[#2c2c2e]"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={payBillBusy || !payBillAmountInput}
                  className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-60 rounded-full transition-colors"
                >
                  {payBillBusy
                    ? t(locale, 'savingEllipsis')
                    : t(locale, 'finRecordPaymentBtn')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== PRINT / PDF PREVIEW MODAL ==================== */}
      {printTarget && (
        <InvoicePrintModal
          invoice={printTarget.invoice}
          quote={printTarget.quote}
          onClose={() => setPrintTarget(null)}
        />
      )}

      <QuickTaskModal
        target={quickTaskTarget}
        onClose={() => setQuickTaskTarget(null)}
      />

      <InvoiceDetailDrawer
        invoice={selectedInvoice}
        canWrite={canPay}
        onClose={() => setSelectedInvoiceId(null)}
        onPrint={(inv) => setPrintTarget({ invoice: inv })}
        onRecordPayment={(inv) => {
          setSelectedInvoiceId(null);
          openPaymentModal(inv);
        }}
        onMarkPaid={async (invId) => {
          const inv = state.invoices.find((i) => i.id === invId);
          if (!inv) return;
          const rem = Math.max(
            0,
            Number((inv.totalUsd - (inv.creditedUsd ?? 0) - inv.paidUsd).toFixed(2)),
          );
          if (rem <= 0) return;
          await recordPartialPayment(inv.id, {
            amountUsd: rem,
            method: 'bank_transfer',
            reference: 'FULL',
          });
        }}
        onOpenParty={
          onOpenParty
            ? (partyId) => {
                setSelectedInvoiceId(null);
                onOpenParty(partyId);
              }
            : undefined
        }
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteExpense)}
        locale={locale}
        title={locale === 'fa' ? 'حذف سند هزینه؟' : 'Delete expense record?'}
        description={
          pendingDeleteExpense
            ? locale === 'fa'
              ? `آیا از حذف هزینه «${pendingDeleteExpense.number} · ${pendingDeleteExpense.vendorName}» مطمئن هستید؟`
              : `Are you sure you want to delete expense "${pendingDeleteExpense.number} · ${pendingDeleteExpense.vendorName}"?`
            : undefined
        }
        onCancel={() => setPendingDeleteExpense(null)}
        onConfirm={async () => {
          if (!pendingDeleteExpense) return;
          await deleteExpense(pendingDeleteExpense.id);
          setPendingDeleteExpense(null);
        }}
      />

      <PrintableReportModal
        open={financeReportOpen === 'expenses'}
        onClose={() => setFinanceReportOpen(null)}
        title={locale === 'fa' ? 'گزارش هزینه‌های عملیاتی' : 'Operating Expenses Report'}
        subtitle={
          locale === 'fa'
            ? 'لیست هزینه‌های ثبت‌شده به تفکیک تأمین‌کننده و سرفصل حسابداری'
            : 'Recorded business expenses grouped by vendor and ledger account'
        }
        filenameBase="brandyar-expenses-report"
        workspaceName={pickText(state.config.name, locale)}
        locale={locale}
        calendar={calendar}
        metrics={[
          {
            label: locale === 'fa' ? 'تعداد اسناد' : 'Total Records',
            value: formatNumber(state.expenses.length, locale),
          },
          {
            label: locale === 'fa' ? 'جمع هزینه‌های تاییدشده' : 'Approved Total',
            value: formatMoney(
              state.expenses
                .filter((e) => e.status === 'approved')
                .reduce((s, e) => s + e.amountUsd, 0),
              currency,
              locale,
            ),
            tone: 'emerald',
          },
          {
            label: locale === 'fa' ? 'در انتظار تایید' : 'Pending Approval',
            value: formatMoney(
              state.expenses
                .filter((e) => e.status === 'pending')
                .reduce((s, e) => s + e.amountUsd, 0),
              currency,
              locale,
            ),
            tone: 'amber',
          },
          {
            label: locale === 'fa' ? 'جمع کل هزینه‌ها' : 'Grand Total',
            value: formatMoney(
              state.expenses.reduce((s, e) => s + e.amountUsd, 0),
              currency,
              locale,
            ),
          },
        ]}
        columns={
          locale === 'fa'
            ? [
                { header: 'شماره', mono: true },
                { header: 'تاریخ' },
                { header: 'فروشنده / شرح' },
                { header: 'سرفصل حساب' },
                { header: 'وضعیت' },
                { header: 'مبلغ', align: 'end' },
              ]
            : [
                { header: 'Ref #', mono: true },
                { header: 'Date' },
                { header: 'Vendor / Description' },
                { header: 'Account' },
                { header: 'Status' },
                { header: 'Amount', align: 'end' },
              ]
        }
        rows={state.expenses.map((exp) => {
          const acc = state.accounts.find((a) => a.code === exp.accountCode);
          return [
            exp.number,
            formatDate(exp.expenseDate, calendar, locale),
            `${exp.vendorName} — ${exp.description}`,
            `${exp.accountCode}${acc ? ` · ${pickText(acc.name, locale)}` : ''}`,
            tExpenseStatus(locale, exp.status),
            formatMoney(exp.amountUsd, currency, locale),
          ];
        })}
      />

      <PrintableReportModal
        open={financeReportOpen === 'invoices'}
        onClose={() => setFinanceReportOpen(null)}
        title={locale === 'fa' ? 'گزارش فاکتورها و وصولی‌ها' : 'Invoices & Receivables Report'}
        subtitle={
          locale === 'fa'
            ? 'خلاصه وضعیت فاکتورهای فروش، دریافتی‌ها و مانده مطالبات'
            : 'Summary of sales invoices, collected amounts, and open balances'
        }
        filenameBase="brandyar-invoices-report"
        workspaceName={pickText(state.config.name, locale)}
        locale={locale}
        calendar={calendar}
        metrics={[
          {
            label: locale === 'fa' ? 'تعداد فاکتورها' : 'Total Invoices',
            value: formatNumber(state.invoices.length, locale),
          },
          {
            label: locale === 'fa' ? 'جمع فروش فاکتور‌شده' : 'Total Invoiced',
            value: formatMoney(
              state.invoices.reduce((s, i) => s + i.totalUsd, 0),
              currency,
              locale,
            ),
          },
          {
            label: locale === 'fa' ? 'وصول‌شده' : 'Collected',
            value: formatMoney(
              state.invoices.reduce((s, i) => s + i.paidUsd, 0),
              currency,
              locale,
            ),
            tone: 'emerald',
          },
          {
            label: locale === 'fa' ? 'مانده مطالبات' : 'Open Receivables',
            value: formatMoney(
              state.invoices.reduce(
                (s, i) => s + Math.max(0, i.totalUsd - (i.creditedUsd ?? 0) - i.paidUsd),
                0,
              ),
              currency,
              locale,
            ),
            tone: 'rose',
          },
        ]}
        columns={
          locale === 'fa'
            ? [
                { header: 'شماره فاکتور', mono: true },
                { header: 'مشتری' },
                { header: 'تاریخ صدور' },
                { header: 'وضعیت' },
                { header: 'مبلغ کل', align: 'end' },
                { header: 'مانده', align: 'end' },
              ]
            : [
                { header: 'Invoice #', mono: true },
                { header: 'Customer' },
                { header: 'Issued' },
                { header: 'Status' },
                { header: 'Total', align: 'end' },
                { header: 'Balance', align: 'end' },
              ]
        }
        rows={state.invoices.map((inv) => {
          const p = state.parties.find((x) => x.id === inv.partyId);
          const rem = Math.max(
            0,
            Number((inv.totalUsd - (inv.creditedUsd ?? 0) - inv.paidUsd).toFixed(2)),
          );
          return [
            inv.number,
            p ? pickText(p.name, locale) : '—',
            formatDate(inv.issuedAt, calendar, locale),
            inv.status === 'paid'
              ? locale === 'fa'
                ? 'تسویه‌شده'
                : 'Paid'
              : inv.status === 'partial'
                ? locale === 'fa'
                  ? 'جزئی'
                  : 'Partial'
                : inv.status === 'credited'
                  ? locale === 'fa'
                    ? 'بستانکار'
                    : 'Credited'
                  : locale === 'fa'
                    ? 'باز'
                    : 'Unpaid',
            formatMoney(inv.totalUsd, currency, locale),
            formatMoney(rem, currency, locale),
          ];
        })}
      />
    </div>
  );
}
