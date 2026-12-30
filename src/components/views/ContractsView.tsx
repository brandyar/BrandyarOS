import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Download,
  FileSignature,
  FileText,
  FolderKanban,
  Plus,
  Receipt,
  Trash2,
  X,
} from 'lucide-react';
import { usePaginatedQuery } from '../../hooks/usePaginatedQuery';
import { usePersistedViewMode } from '../../hooks/usePersistedViewMode';
import { downloadCsvRows } from '../../lib/exportCsv';
import {
  currencyInputToUsd,
  formatDate,
  formatMoney,
  pickText,
} from '../../lib/format';
import {
  t,
  tContractBillingCycle,
  tContractMilestoneStatus,
  tContractStatus,
} from '../../lib/i18n';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type {
  Contract,
  ContractBillingCycle,
  ContractStatus,
  Party,
  Project,
  WorkspaceFile,
} from '../../types/os';
import { QuickTaskModal, type QuickTaskTarget } from '../QuickTaskModal';
import { CollapsibleFilterBar } from '../ui/CollapsibleFilterBar';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { DatePicker } from '../ui/DatePicker';
import { PaginationBar } from '../ui/PaginationBar';
import { SearchableSelect } from '../ui/SearchableSelect';
import { ViewModeSwitcher } from '../ui/ViewModeSwitcher';

interface ContractsViewProps {
  newContractModalOpen?: boolean;
  onCloseNewContractModal?: () => void;
  initialEntityId?: string | null;
  onClearInitialEntity?: () => void;
  initialPartyId?: string | null;
  onClearInitialParty?: () => void;
}

const CONTRACT_STATUSES: ContractStatus[] = [
  'draft',
  'sent',
  'active',
  'expiring',
  'expired',
  'terminated',
];

const BILLING_CYCLES: ContractBillingCycle[] = [
  'one_time',
  'monthly',
  'quarterly',
  'annual',
];

const STATUS_DOT_COLOR: Record<ContractStatus, string> = {
  draft: 'bg-[#86868b]',
  sent: 'bg-[#0071e3]',
  active: 'bg-emerald-600',
  expiring: 'bg-amber-500',
  expired: 'bg-rose-500',
  terminated: 'bg-rose-700',
};

interface DraftMilestone {
  key: string;
  title: string;
  amount: string;
  dueDate: string;
}

export function ContractsView({
  newContractModalOpen = false,
  onCloseNewContractModal,
  initialEntityId,
  onClearInitialEntity,
  initialPartyId,
  onClearInitialParty,
}: ContractsViewProps) {
  const {
    state,
    hasPermission,
    isModuleEnabled,
    createContract,
    updateContract,
    deleteContract,
    addContractMilestone,
    invoiceContractMilestone,
  } = useWorkspace();
  const { locale, calendar, currency } = state.config;
  const canWrite = hasPermission('contracts:write');
  const canInvoiceMilestone = canWrite && hasPermission('sales:confirm');

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ContractStatus>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [displayMode, setDisplayMode] = usePersistedViewMode('contracts_list', 'table');

  const contractsQuery = usePaginatedQuery<Contract>({
    resource: 'contracts',
    page,
    pageSize,
    q: query,
    filters: { status: statusFilter },
  });

  const [localCreateOpen, setLocalCreateOpen] = useState(false);
  const isCreateOpen = newContractModalOpen || localCreateOpen;
  const closeCreate = () => {
    setLocalCreateOpen(false);
    onCloseNewContractModal?.();
  };

  // Create Contract Form State
  const [title, setTitle] = useState('');
  const [partyId, setPartyId] = useState('');
  const [projectId, setProjectId] = useState('');

  useEffect(() => {
    if (!initialPartyId || !newContractModalOpen) return;
    setPartyId(initialPartyId);
    onClearInitialParty?.();
  }, [initialPartyId, newContractModalOpen]);
  const [fileId, setFileId] = useState('');
  const [status, setStatus] = useState<ContractStatus>('draft');
  const [billingCycle, setBillingCycle] = useState<ContractBillingCycle>('one_time');
  const [totalAmount, setTotalAmount] = useState('');
  const [startDate, setStartDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [endDate, setEndDate] = useState(() =>
    new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
  );
  const [notes, setNotes] = useState('');
  const [draftMilestones, setDraftMilestones] = useState<DraftMilestone[]>([
    {
      key: 'm1',
      title: '',
      amount: '',
      dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    },
  ]);
  const [submitting, setSubmitting] = useState(false);

  // Detail / Milestones Modal State
  const [selectedContractId, setSelectedContractId] = useState<string | null>(null);

  useEffect(() => {
    if (!initialEntityId) return;
    setSelectedContractId(initialEntityId);
    onClearInitialEntity?.();
  }, [initialEntityId]);
  const [newMsTitle, setNewMsTitle] = useState('');
  const [newMsAmount, setNewMsAmount] = useState('');
  const [newMsDueDate, setNewMsDueDate] = useState(() =>
    new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [quickTaskTarget, setQuickTaskTarget] = useState<QuickTaskTarget | null>(null);
  const [pendingDeleteContract, setPendingDeleteContract] =
    useState<Contract | null>(null);

  const openTasksByContractId = useMemo(() => {
    const map = new Map<string, number>();
    for (const wt of state.workspaceTasks ?? []) {
      if (wt.entityType === 'contract' && wt.entityId && wt.status !== 'done') {
        map.set(wt.entityId, (map.get(wt.entityId) ?? 0) + 1);
      }
    }
    return map;
  }, [state.workspaceTasks]);

  const openContractQuickTask = (ctr: Contract) => {
    setQuickTaskTarget({
      entityType: 'contract',
      entityId: ctr.id,
      entityLabel: `${ctr.number} · ${ctr.title}`,
      defaultTitle:
        locale === 'fa'
          ? `پیگیری قرارداد ${ctr.title}`
          : `Follow up on contract ${ctr.title}`,
      defaultTaskType: 'followup',
    });
  };

  const selectedContract = useMemo(
    () => contractsQuery.items.find((c) => c.id === selectedContractId) ?? null,
    [contractsQuery.items, selectedContractId],
  );

  const kpis = useMemo(() => {
    const activeCount = contractsQuery.items.filter(
      (c) => c.status === 'active' || c.status === 'expiring',
    ).length;
    const totalUsd = contractsQuery.items.reduce((sum, c) => sum + c.totalUsd, 0);
    const pendingMilestones = contractsQuery.items.reduce(
      (sum, c) => sum + c.milestones.filter((m) => m.status === 'pending').length,
      0,
    );
    return { activeCount, totalUsd, pendingMilestones };
  }, [contractsQuery.items]);

  const handleAddDraftMilestone = () => {
    setDraftMilestones((prev) => [
      ...prev,
      {
        key: `m_${Date.now()}_${prev.length}`,
        title: '',
        amount: '',
        dueDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
      },
    ]);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !partyId) return;
    setSubmitting(true);

    const parsedMilestones = draftMilestones
      .filter((m) => m.title.trim().length > 0 && Number(m.amount) > 0)
      .map((m) => ({
        title: m.title.trim(),
        amountUsd: currencyInputToUsd(Number(m.amount), currency),
        dueDate: m.dueDate,
      }));

    const parsedTotalUsd =
      parsedMilestones.length > 0
        ? parsedMilestones.reduce((s, m) => s + m.amountUsd, 0)
        : currencyInputToUsd(Number(totalAmount || 0), currency);

    const ok = await createContract({
      title: title.trim(),
      partyId,
      projectId: projectId || undefined,
      fileId: fileId || undefined,
      status,
      billingCycle,
      totalUsd: parsedTotalUsd,
      startDate,
      endDate: endDate || undefined,
      notes: notes.trim() || undefined,
      milestones: parsedMilestones.length > 0 ? parsedMilestones : undefined,
    });

    setSubmitting(false);
    if (ok) {
      setTitle('');
      setPartyId('');
      setProjectId('');
      setFileId('');
      setTotalAmount('');
      setNotes('');
      setDraftMilestones([
        {
          key: 'm1',
          title: '',
          amount: '',
          dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
        },
      ]);
      closeCreate();
      contractsQuery.refetch();
    }
  };

  const handleAddMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedContract || !newMsTitle.trim() || Number(newMsAmount) <= 0) return;
    setBusyId('add_ms');
    const ok = await addContractMilestone(selectedContract.id, {
      title: newMsTitle.trim(),
      amountUsd: currencyInputToUsd(Number(newMsAmount), currency),
      dueDate: newMsDueDate,
    });
    setBusyId(null);
    if (ok) {
      setNewMsTitle('');
      setNewMsAmount('');
      contractsQuery.refetch();
    }
  };

  const handleInvoiceMilestone = async (contractId: string, milestoneId: string) => {
    setBusyId(milestoneId);
    const ok = await invoiceContractMilestone(contractId, milestoneId);
    setBusyId(null);
    if (ok) {
      contractsQuery.refetch();
    }
  };

  const handleDeleteContract = async (contractId: string) => {
    setBusyId(`del_${contractId}`);
    const ok = await deleteContract(contractId);
    setBusyId(null);
    if (ok) {
      setSelectedContractId(null);
      contractsQuery.refetch();
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[24px] font-semibold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7]">
            {t(locale, 'contractsTitle')}
          </h1>
          <p className="text-[13.5px] text-[#6e6e73] mt-1 dark:text-[#a1a1a6]">
            {t(locale, 'contractsSubtitle')}
          </p>
        </div>

        {canWrite && (
          <button
            type="button"
            onClick={() => setLocalCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] transition-all self-start sm:self-auto whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>{t(locale, 'newContract')}</span>
          </button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-4 sm:p-5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
            {t(locale, 'contractActiveCount')}
          </div>
          <div className="font-display text-[20px] sm:text-[26px] font-semibold text-[#1d1d1f] tabular-nums truncate mt-1 dark:text-[#f5f5f7]">
            {kpis.activeCount}
          </div>
        </div>
        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-4 sm:p-5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
            {t(locale, 'contractTotalValue')}
          </div>
          <div className="font-display text-[20px] sm:text-[26px] font-semibold text-[#1d1d1f] tabular-nums truncate mt-1 dark:text-[#f5f5f7]">
            {formatMoney(kpis.totalUsd, currency, locale)}
          </div>
        </div>
        <div className="col-span-2 sm:col-span-1 bg-white border border-[#d2d2d7]/60 rounded-[18px] p-4 sm:p-5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
            {t(locale, 'contractPendingMilestones')}
          </div>
          <div className="font-display text-[20px] sm:text-[26px] font-semibold text-[#0071e3] tabular-nums truncate mt-1 dark:text-[#2997ff]">
            {kpis.pendingMilestones}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <CollapsibleFilterBar
        locale={locale}
        searchValue={query}
        onSearchChange={(val) => {
          setQuery(val);
          setPage(1);
        }}
        searchPlaceholder={t(locale, 'pagSearchRecordsPh')}
        activeFilterCount={statusFilter !== 'all' ? 1 : 0}
        onResetFilters={() => {
          setStatusFilter('all');
          setPage(1);
        }}
        endActions={
          <>
            <div className="hidden md:inline-flex">
              <ViewModeSwitcher
                value={displayMode}
                onChange={setDisplayMode}
                locale={locale}
              />
            </div>

            <button
              type="button"
              disabled={contractsQuery.items.length === 0}
              onClick={() => {
                const isFa = locale === 'fa';
                downloadCsvRows(
                  'brandyar-contracts',
                  isFa
                    ? ['شماره قرارداد', 'عنوان', 'طرف‌حساب', 'وضعیت', 'دوره صورت‌حساب', 'مراحل فاکتور شده', 'مبلغ کل', 'تاریخ شروع', 'تاریخ پایان']
                    : ['Contract #', 'Title', 'Party', 'Status', 'Billing Cycle', 'Milestones', 'Total Value', 'Start Date', 'End Date'],
                  contractsQuery.items.map((ctr) => {
                    const invoicedCount = ctr.milestones.filter(
                      (m) => m.status === 'invoiced' || m.status === 'paid',
                    ).length;
                    return [
                      ctr.number,
                      ctr.title,
                      ctr.partyName ? pickText(ctr.partyName, locale) : '',
                      tContractStatus(locale, ctr.status),
                      tContractBillingCycle(locale, ctr.billingCycle),
                      `${invoicedCount}/${ctr.milestones.length}`,
                      formatMoney(ctr.totalUsd, currency, locale),
                      ctr.startDate ? formatDate(ctr.startDate, calendar, locale) : '',
                      ctr.endDate ? formatDate(ctr.endDate, calendar, locale) : '',
                    ];
                  }),
                );
              }}
              title={locale === 'fa' ? 'خروجی اکسل (CSV) قراردادها' : 'Export contracts to CSV'}
              aria-label={locale === 'fa' ? 'خروجی اکسل (CSV) قراردادها' : 'Export contracts to CSV'}
              className="inline-flex items-center justify-center w-10 h-10 md:w-9 md:h-9 rounded-full bg-white border border-[#d2d2d7]/80 hover:border-[#86868b] text-[#1d1d1f] disabled:opacity-40 transition-colors dark:bg-[#1c1c1e] dark:border-[#38383a]/80 dark:hover:border-[#636366] dark:text-[#f5f5f7]"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          </>
        }
      >
        <select
          aria-label={t(locale, 'contractStatus')}
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as 'all' | ContractStatus);
            setPage(1);
          }}
          className="h-9 px-3.5 text-[12.5px] bg-white border border-[#d2d2d7]/80 rounded-full text-[#1d1d1f] focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]/80 dark:text-[#f5f5f7]"
        >
          <option value="all">{t(locale, 'contractAllStatuses')}</option>
          {CONTRACT_STATUSES.map((st) => (
            <option key={st} value={st}>
              {tContractStatus(locale, st)}
            </option>
          ))}
        </select>
      </CollapsibleFilterBar>

      {/* Contracts List / Cards */}
      <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
        {contractsQuery.items.length === 0 && !contractsQuery.loading ? (
          <div className="py-16 px-6 text-center space-y-2">
            <FileSignature className="h-8 w-8 text-[#86868b] mx-auto dark:text-[#8e8e93]" />
            <div className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {t(locale, 'contractNoContracts')}
            </div>
            <p className="text-[13px] text-[#6e6e73] max-w-md mx-auto dark:text-[#a1a1a6]">
              {t(locale, 'contractNoContractsDesc')}
            </p>
          </div>
        ) : (
          <>
            <div
              className={
                displayMode === 'cards'
                  ? 'p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 bg-[#fbfbfd]/50 dark:bg-[#161618]'
                  : 'p-3 grid grid-cols-1 gap-3 bg-[#fbfbfd]/50 dark:bg-[#161618] md:hidden'
              }
            >
              {contractsQuery.items.map((ctr) => {
                const invoicedCount = ctr.milestones.filter(
                  (m) => m.status === 'invoiced' || m.status === 'paid',
                ).length;
                return (
                  <div
                    key={ctr.id}
                    onClick={() => setSelectedContractId(ctr.id)}
                  className="rounded-[16px] border border-[#e5e5ea] bg-white p-4 hover:border-[#c7c7cc] hover:shadow-[0_4px_16px_rgba(0,0,0,0.04)] cursor-pointer transition-all flex flex-col justify-between gap-3 dark:border-[#2c2c2e] dark:bg-[#1c1c1e]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-[14.5px] text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                        {ctr.title}
                      </div>
                      <div className="text-[11.5px] text-[#6e6e73] font-mono mt-0.5 flex flex-wrap items-center gap-1.5 dark:text-[#a1a1a6]">
                        <span>{ctr.number}</span>
                        {ctr.projectCode && (
                          <span className="inline-flex items-center gap-1 text-[#0066cc] dark:text-[#2997ff]">
                            <FolderKanban className="h-3 w-3" />
                            {ctr.projectCode}
                          </span>
                        )}
                      </div>
                      <div className="text-[12.5px] text-[#424245] truncate mt-1 dark:text-[#d1d1d6]">
                        {ctr.partyName ? pickText(ctr.partyName, locale) : '—'}
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#1d1d1f] shrink-0 dark:text-[#f5f5f7]">
                      <span
                        className={`h-2 w-2 rounded-full ${STATUS_DOT_COLOR[ctr.status]}`}
                      />
                      {tContractStatus(locale, ctr.status)}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-2.5 border-t border-[#f2f2f5] tabular-nums dark:border-[#2c2c2e]">
                    <div>
                      <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                        {t(locale, 'contractMilestones')}
                      </div>
                      <div className="text-[12.5px] font-medium text-[#1d1d1f] mt-0.5 dark:text-[#f5f5f7]">
                        {invoicedCount} / {ctr.milestones.length}{' '}
                        {t(locale, 'contractMilestoneCount')}
                      </div>
                      <div className="text-[11px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                        {tContractBillingCycle(locale, ctr.billingCycle)}
                      </div>
                    </div>
                    <div className="text-end">
                      <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                        {t(locale, 'contractValue')}
                      </div>
                      <div className="font-mono font-semibold text-[14.5px] text-[#1d1d1f] mt-0.5 dark:text-[#f5f5f7]">
                        {formatMoney(ctr.totalUsd, currency, locale)}
                      </div>
                      {ctr.endDate && (
                        <div className="text-[11px] text-[#86868b] mt-0.5 dark:text-[#8e8e93]">
                          {formatDate(ctr.endDate, calendar, locale)}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[#f2f2f5] dark:border-[#2c2c2e]">
                    {ctr.fileName ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-[#6e6e73] truncate dark:text-[#a1a1a6]">
                        <FileText className="h-3 w-3 shrink-0" />
                        <span className="truncate">{ctr.fileName}</span>
                      </span>
                    ) : (
                      <span />
                    )}
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openContractQuickTask(ctr);
                        }}
                        title={locale === 'fa' ? 'ثبت پیگیری یا وظیفه برای این قرارداد' : 'Schedule task for this contract'}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11.5px] font-medium text-[#424245] bg-[#f5f5f7] hover:bg-[#e5e5ea] dark:hover:bg-[#3a3a3c] rounded-full transition-colors whitespace-nowrap dark:text-[#d1d1d6] dark:bg-[#2c2c2e]"
                      >
                        <CalendarClock className="h-3 w-3 text-[#0071e3] dark:text-[#2997ff]" />
                        <span>{locale === 'fa' ? 'پیگیری' : 'Task'}</span>
                        {(openTasksByContractId.get(ctr.id) ?? 0) > 0 && (
                          <span className="px-1.5 py-0.2 rounded-full bg-[#0071e3] text-white text-[10px] tabular-nums">
                            {openTasksByContractId.get(ctr.id)}
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedContractId(ctr.id);
                        }}
                        className="px-3 py-1 text-[11.5px] font-medium text-[#0066cc] bg-[#0071e3]/8 hover:bg-[#0071e3]/15 rounded-full transition-colors whitespace-nowrap dark:text-[#2997ff]"
                      >
                        {t(locale, 'contractViewDetails')}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
            </div>
            {displayMode !== 'cards' && (
              <div className="hidden md:block overflow-x-auto">
            <table className={`w-full ${displayMode === 'compact' ? 'text-[12.5px]' : 'text-[13.5px]'}`}>
              <thead>
                <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                  <th className={`text-start font-medium ${displayMode === 'compact' ? 'px-4 py-2.5' : 'px-6 py-3.5'}`}>
                    {t(locale, 'contractTitle')}
                  </th>
                  <th className={`text-start font-medium ${displayMode === 'compact' ? 'px-3 py-2.5' : 'px-4 py-3.5'}`}>
                    {t(locale, 'party')}
                  </th>
                  <th className={`text-start font-medium ${displayMode === 'compact' ? 'px-3 py-2.5' : 'px-4 py-3.5'}`}>
                    {t(locale, 'contractStatus')}
                  </th>
                  <th className={`text-start font-medium ${displayMode === 'compact' ? 'px-3 py-2.5' : 'px-4 py-3.5'}`}>
                    {t(locale, 'contractBillingCycle')}
                  </th>
                  <th className={`text-start font-medium ${displayMode === 'compact' ? 'px-3 py-2.5' : 'px-4 py-3.5'}`}>
                    {t(locale, 'contractMilestones')}
                  </th>
                  <th className={`text-end font-medium ${displayMode === 'compact' ? 'px-3 py-2.5' : 'px-4 py-3.5'}`}>
                    {t(locale, 'contractValue')}
                  </th>
                  <th className={`text-end font-medium ${displayMode === 'compact' ? 'px-4 py-2.5' : 'px-6 py-3.5'}`}>
                    {t(locale, 'actions')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                {contractsQuery.items.map((ctr) => {
                  const invoicedCount = ctr.milestones.filter(
                    (m) => m.status === 'invoiced' || m.status === 'paid',
                  ).length;
                  const isCompact = displayMode === 'compact';
                  const cellPy = isCompact ? 'py-2' : 'py-4';
                  const cellPx = isCompact ? 'px-3' : 'px-4';
                  const edgePx = isCompact ? 'px-4' : 'px-6';
                  return (
                    <tr
                      key={ctr.id}
                      onClick={() => setSelectedContractId(ctr.id)}
                      className="hover:bg-[#f5f5f7]/70 cursor-pointer transition-colors dark:hover:bg-[#2c2c2e]/70"
                    >
                      <td className={`${edgePx} ${cellPy}`}>
                        <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {ctr.title}
                        </div>
                        <div className="text-[11.5px] text-[#6e6e73] font-mono mt-0.5 flex flex-wrap items-center gap-2 dark:text-[#a1a1a6]">
                          <span>{ctr.number}</span>
                          {!isCompact && ctr.projectCode && (
                            <span className="inline-flex items-center gap-1 text-[#0066cc] dark:text-[#2997ff]">
                              <FolderKanban className="h-3 w-3" />
                              {ctr.projectCode}
                            </span>
                          )}
                          {!isCompact && ctr.fileName && (
                            <span className="inline-flex items-center gap-1 text-[#424245] dark:text-[#d1d1d6]">
                              <FileText className="h-3 w-3" />
                              {ctr.fileName}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className={`${cellPx} ${cellPy} text-[#1d1d1f] dark:text-[#f5f5f7]`}>
                        {ctr.partyName ? pickText(ctr.partyName, locale) : '—'}
                      </td>
                      <td className={`${cellPx} ${cellPy}`}>
                        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                          <span
                            className={`h-2 w-2 rounded-full ${STATUS_DOT_COLOR[ctr.status]}`}
                          />
                          {tContractStatus(locale, ctr.status)}
                        </span>
                      </td>
                      <td className={`${cellPx} ${cellPy} text-[#6e6e73] text-[12px] dark:text-[#a1a1a6]`}>
                        {tContractBillingCycle(locale, ctr.billingCycle)}
                      </td>
                      <td className={`${cellPx} ${cellPy} text-[12px] text-[#424245] tabular-nums dark:text-[#d1d1d6]`}>
                        {invoicedCount} / {ctr.milestones.length}{' '}
                        {!isCompact && t(locale, 'contractMilestoneCount')}
                      </td>
                      <td className={`${cellPx} ${cellPy} text-end font-semibold text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]`}>
                        {formatMoney(ctr.totalUsd, currency, locale)}
                      </td>
                      <td className={`${edgePx} ${cellPy} text-end`}>
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openContractQuickTask(ctr);
                            }}
                            title={locale === 'fa' ? 'ثبت پیگیری یا وظیفه برای این قرارداد' : 'Schedule task for this contract'}
                            className={`inline-flex items-center gap-1 ${isCompact ? 'px-2.5 py-1 text-[11.5px]' : 'px-3 py-1.5 text-[12px]'} font-medium text-[#424245] bg-[#f5f5f7] hover:bg-[#e5e5ea] dark:hover:bg-[#3a3a3c] rounded-full transition-colors whitespace-nowrap dark:text-[#d1d1d6] dark:bg-[#2c2c2e]`}
                          >
                            <CalendarClock className="h-3.5 w-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                            {!isCompact && <span>{locale === 'fa' ? 'پیگیری' : 'Task'}</span>}
                            {(openTasksByContractId.get(ctr.id) ?? 0) > 0 && (
                              <span className="px-1.5 rounded-full bg-[#0071e3] text-white text-[10px] tabular-nums">
                                {openTasksByContractId.get(ctr.id)}
                              </span>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedContractId(ctr.id);
                            }}
                            className={`${isCompact ? 'px-2.5 py-1 text-[11.5px]' : 'px-3.5 py-1.5 text-[12px]'} font-medium text-[#0066cc] bg-[#0071e3]/8 hover:bg-[#0071e3]/15 rounded-full transition-colors whitespace-nowrap dark:text-[#2997ff]`}
                          >
                            {t(locale, 'contractViewDetails')}
                          </button>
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
          page={contractsQuery.page}
          totalPages={contractsQuery.totalPages}
          total={contractsQuery.total}
          pageSize={pageSize}
          loading={contractsQuery.loading}
          onPageChange={setPage}
          onPageSizeChange={(next) => {
            setPageSize(next);
            setPage(1);
          }}
        />
      </div>

      {/* Create Contract Modal */}
      {isCreateOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
          onClick={closeCreate}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white border border-[#d2d2d7] rounded-[22px] p-6 space-y-5 shadow-[0_24px_60px_rgba(0,0,0,0.2)] dark:bg-[#1c1c1e] dark:border-[#38383a]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-[19px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'newContract')}
              </h2>
              <button
                type="button"
                onClick={closeCreate}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] hover:text-[#1d1d1f] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-4">
              <div>
                <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                  {t(locale, 'contractTitle')}
                </label>
                <input
                  required
                  minLength={2}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t(locale, 'contractTitlePh')}
                  className="w-full px-4 py-2.5 text-[14px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'party')}
                  </label>
                  <SearchableSelect<Party>
                    resource="parties"
                    value={partyId}
                    onChange={(id) => setPartyId(id)}
                    getOptionId={(p) => p.id}
                    getOptionLabel={(p) => pickText(p.name, locale)}
                    getOptionSublabel={(p) => p.code}
                  />
                </div>

                <div>
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'contractBillingCycle')}
                  </label>
                  <select
                    value={billingCycle}
                    onChange={(e) =>
                      setBillingCycle(e.target.value as ContractBillingCycle)
                    }
                    className="w-full px-4 py-2.5 text-[14px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
                  >
                    {BILLING_CYCLES.map((cy) => (
                      <option key={cy} value={cy}>
                        {tContractBillingCycle(locale, cy)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {isModuleEnabled('projects') && (
                  <div>
                    <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                      {t(locale, 'contractLinkedProject')}
                    </label>
                    <SearchableSelect<Project>
                      resource="projects"
                      value={projectId}
                      onChange={(id) => setProjectId(id)}
                      getOptionId={(pr) => pr.id}
                      getOptionLabel={(pr) =>
                        `${pr.code} · ${pickText(pr.title, locale)}`
                      }
                      clearable
                    />
                  </div>
                )}

                {hasPermission('files:read') && (
                  <div>
                    <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                      {t(locale, 'contractSignedFile')}
                    </label>
                    <SearchableSelect<WorkspaceFile>
                      resource="files"
                      value={fileId}
                      onChange={(id) => setFileId(id)}
                      getOptionId={(f) => f.id}
                      getOptionLabel={(f) => f.name}
                      getOptionSublabel={(f) => `v${f.currentVersion}`}
                      clearable
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'contractStatus')}
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ContractStatus)}
                    className="w-full px-4 py-2.5 text-[14px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
                  >
                    {(['draft', 'sent', 'active'] as ContractStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {tContractStatus(locale, st)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'contractStartDate')}
                  </label>
                  <DatePicker
                    required
                    value={startDate}
                    onChange={setStartDate}
                    className="w-full px-4 py-2.5 text-[14px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full text-[#1d1d1f] tabular-nums focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
                <div>
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'contractEndDate')}
                  </label>
                  <DatePicker
                    value={endDate}
                    onChange={setEndDate}
                    className="w-full px-4 py-2.5 text-[14px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full text-[#1d1d1f] tabular-nums focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                  {t(locale, 'contractValue')} ({currency})
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={totalAmount}
                  onChange={(e) => setTotalAmount(e.target.value)}
                  placeholder="0"
                  className="w-full px-4 py-2.5 text-[14px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full text-[#1d1d1f] tabular-nums focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
                />
              </div>

              {/* Payment Milestones Builder */}
              <div className="pt-2 border-t border-[#f5f5f7] space-y-3 dark:border-[#2c2c2e]">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {t(locale, 'contractMilestones')}
                  </span>
                  <button
                    type="button"
                    onClick={handleAddDraftMilestone}
                    className="inline-flex items-center gap-1 text-[12px] font-medium text-[#0066cc] hover:underline dark:text-[#2997ff]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{t(locale, 'contractAddMilestone')}</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {draftMilestones.map((ms, idx) => (
                    <div
                      key={ms.key}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                    >
                      <input
                        value={ms.title}
                        onChange={(e) =>
                          setDraftMilestones((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, title: e.target.value } : row,
                            ),
                          )
                        }
                        placeholder={t(locale, 'contractMilestoneTitlePh')}
                        className="sm:col-span-5 px-3.5 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
                      />
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={ms.amount}
                        onChange={(e) =>
                          setDraftMilestones((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, amount: e.target.value } : row,
                            ),
                          )
                        }
                        placeholder={`${t(locale, 'contractMilestoneAmount')} (${currency})`}
                        className="sm:col-span-3 px-3.5 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full text-[#1d1d1f] tabular-nums focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
                      />
                      <div className="sm:col-span-3">
                        <DatePicker
                          value={ms.dueDate}
                          onChange={(iso) =>
                            setDraftMilestones((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, dueDate: iso } : row,
                              ),
                            )
                          }
                          className="w-full px-3.5 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full text-[#1d1d1f] tabular-nums focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
                        />
                      </div>
                      <button
                        type="button"
                        aria-label={t(locale, 'close')}
                        onClick={() =>
                          setDraftMilestones((prev) =>
                            prev.filter((_, i) => i !== idx),
                          )
                        }
                        className="sm:col-span-1 h-8 w-8 flex items-center justify-center rounded-full text-[#86868b] hover:text-rose-600 hover:bg-rose-50 mx-auto dark:text-[#8e8e93] dark:hover:text-rose-300 dark:hover:bg-rose-500/15"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t(locale, 'contractNotesPh')}
                  className="w-full px-4 py-3 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[18px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeCreate}
                  className="px-4 py-2 text-[13px] font-medium text-[#424245] bg-[#f5f5f7] rounded-full dark:text-[#d1d1d6] dark:bg-[#2c2c2e]"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting || !partyId || !title.trim()}
                  className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-50"
                >
                  {submitting
                    ? t(locale, 'contractSaving')
                    : t(locale, 'contractCreateBtn')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Slide-Over Contract Detail & Payment Milestones Drawer (Opposite Sidebar) */}
      {selectedContract && (() => {
        const contractTasks = (state.workspaceTasks ?? []).filter(
          (wt) => wt.entityType === 'contract' && wt.entityId === selectedContract.id,
        );
        const totalMilestones = selectedContract.milestones.length;
        const billedMilestones = selectedContract.milestones.filter(
          (m) => m.status === 'invoiced' || m.status === 'paid',
        ).length;
        const progressPct =
          totalMilestones > 0
            ? Math.round((billedMilestones / totalMilestones) * 100)
            : 0;

        return (
          <div
            className="fixed inset-0 z-50 flex justify-end bg-black/35 backdrop-blur-[2px]"
            onClick={() => setSelectedContractId(null)}
          >
            <aside
              role="dialog"
              aria-modal="true"
              className="w-full max-w-xl h-full bg-white border-s border-[#d2d2d7] shadow-2xl flex flex-col dark:bg-[#1c1c1e] dark:border-[#38383a]"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="px-6 py-4 border-b border-[#e8e8ed] flex items-start justify-between gap-4 shrink-0 dark:border-[#2c2c2e]">
                <div className="min-w-0">
                  <div className="text-[12px] font-mono text-[#6e6e73] flex flex-wrap items-center gap-1.5 dark:text-[#a1a1a6]">
                    <span>{selectedContract.number}</span>
                    <span>·</span>
                    <span>
                      {tContractBillingCycle(locale, selectedContract.billingCycle)}
                    </span>
                    {selectedContract.projectCode && (
                      <>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 text-[#0066cc] dark:text-[#2997ff]">
                          <FolderKanban className="h-3 w-3" />
                          {selectedContract.projectCode}
                        </span>
                      </>
                    )}
                  </div>
                  <h2 className="font-display text-[19px] font-semibold text-[#1d1d1f] mt-1 dark:text-[#f5f5f7]">
                    {selectedContract.title}
                  </h2>
                  <div className="text-[13px] text-[#6e6e73] mt-1 flex flex-wrap items-center gap-3 dark:text-[#a1a1a6]">
                    <span>
                      {selectedContract.partyName
                        ? pickText(selectedContract.partyName, locale)
                        : '—'}
                    </span>
                    <span className="tabular-nums">
                      {formatDate(selectedContract.startDate, calendar, locale)}
                      {selectedContract.endDate
                        ? ` → ${formatDate(selectedContract.endDate, calendar, locale)}`
                        : ''}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedContractId(null)}
                  aria-label={t(locale, 'close')}
                  className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] hover:text-[#1d1d1f] shrink-0 dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
                {/* Status & Total Summary */}
                <div className="p-4 bg-[#f5f5f7]/80 rounded-[16px] space-y-3 dark:bg-[#2c2c2e]/80">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        {t(locale, 'contractValue')}
                      </div>
                      <div className="font-display text-[21px] font-semibold text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                        {formatMoney(selectedContract.totalUsd, currency, locale)}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openContractQuickTask(selectedContract)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] hover:border-[#0071e3] rounded-full transition-colors dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                      >
                        <CalendarClock className="h-3.5 w-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                        <span>
                          {locale === 'fa' ? 'وظیفه / پیگیری' : 'Task / Follow-up'}
                        </span>
                      </button>

                      <select
                        aria-label={t(locale, 'contractStatus')}
                        disabled={!canWrite}
                        value={selectedContract.status}
                        onChange={async (e) => {
                          const ok = await updateContract(selectedContract.id, {
                            status: e.target.value as ContractStatus,
                          });
                          if (ok) contractsQuery.refetch();
                        }}
                        className="px-3.5 py-1.5 text-[12.5px] bg-white border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
                      >
                        {CONTRACT_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {tContractStatus(locale, st)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {totalMilestones > 0 && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                        <span>{t(locale, 'contractMilestones')}</span>
                        <span>
                          {billedMilestones} / {totalMilestones} ({progressPct}%)
                        </span>
                      </div>
                      <div className="h-1.5 bg-white rounded-full overflow-hidden dark:bg-[#1c1c1e]">
                        <div
                          className="h-full bg-[#0071e3] rounded-full transition-all"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {selectedContract.fileName && (
                  <div className="flex items-center gap-2 px-4 py-2.5 bg-[#f5f5f7]/60 rounded-[12px] text-[12.5px] text-[#424245] dark:bg-[#2c2c2e]/60 dark:text-[#d1d1d6]">
                    <FileText className="h-4 w-4 text-[#0071e3] shrink-0 dark:text-[#2997ff]" />
                    <span className="truncate">{selectedContract.fileName}</span>
                  </div>
                )}

                {selectedContract.notes && (
                  <p className="text-[13px] text-[#424245] bg-[#f5f5f7]/50 rounded-[14px] px-4 py-3 whitespace-pre-wrap dark:text-[#d1d1d6] dark:bg-[#2c2c2e]/50">
                    {selectedContract.notes}
                  </p>
                )}

                {/* Payment Milestones List */}
                <div className="space-y-3">
                  <h3 className="text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {t(locale, 'contractMilestones')}
                  </h3>

                  {selectedContract.milestones.length === 0 ? (
                    <div className="text-[13px] text-[#6e6e73] py-4 text-center bg-[#f5f5f7]/50 rounded-[14px] dark:text-[#a1a1a6] dark:bg-[#2c2c2e]/50">
                      {t(locale, 'contractNoMilestones')}
                    </div>
                  ) : (
                    <div className="divide-y divide-[#f5f5f7] border border-[#d2d2d7]/60 rounded-[16px] overflow-hidden dark:divide-[#2c2c2e] dark:border-[#38383a]/60">
                      {selectedContract.milestones.map((ms) => (
                        <div
                          key={ms.id}
                          className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-[#1c1c1e]"
                        >
                          <div className="min-w-0">
                            <div className="text-[13.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                              {ms.title}
                            </div>
                            <div className="text-[12px] text-[#6e6e73] tabular-nums mt-0.5 dark:text-[#a1a1a6]">
                              {formatDate(ms.dueDate, calendar, locale)} ·{' '}
                              <span
                                className={
                                  ms.status === 'paid'
                                    ? 'text-emerald-700 font-medium dark:text-emerald-400'
                                    : ms.status === 'invoiced'
                                      ? 'text-[#0066cc] font-medium dark:text-[#2997ff]'
                                      : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                                }
                              >
                                {tContractMilestoneStatus(locale, ms.status)}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            <span className="font-semibold text-[13.5px] text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                              {formatMoney(ms.amountUsd, currency, locale)}
                            </span>

                            {ms.status === 'pending' && canInvoiceMilestone && (
                              <button
                                type="button"
                                disabled={busyId === ms.id}
                                onClick={() =>
                                  handleInvoiceMilestone(selectedContract.id, ms.id)
                                }
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full transition-colors disabled:opacity-50 whitespace-nowrap"
                              >
                                <Receipt className="h-3.5 w-3.5" />
                                <span>{t(locale, 'contractMilestoneInvoiceBtn')}</span>
                              </button>
                            )}

                            {ms.status !== 'pending' && (
                              <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600 shrink-0 dark:text-emerald-400" />
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Add New Milestone Form */}
                  {canWrite && (
                    <form
                      onSubmit={handleAddMilestone}
                      className="pt-3 border-t border-[#f5f5f7] space-y-2.5 dark:border-[#2c2c2e]"
                    >
                      <input
                        required
                        value={newMsTitle}
                        onChange={(e) => setNewMsTitle(e.target.value)}
                        placeholder={t(locale, 'contractMilestoneTitlePh')}
                        className="w-full px-3.5 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
                      />
                      <div className="grid grid-cols-12 gap-2 items-center">
                        <input
                          required
                          type="number"
                          min={1}
                          step="any"
                          value={newMsAmount}
                          onChange={(e) => setNewMsAmount(e.target.value)}
                          placeholder={`${t(locale, 'contractMilestoneAmount')} (${currency})`}
                          className="col-span-5 px-3.5 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full text-[#1d1d1f] tabular-nums focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
                        />
                        <div className="col-span-4">
                          <DatePicker
                            required
                            value={newMsDueDate}
                            onChange={setNewMsDueDate}
                            className="w-full px-3 py-2 text-[12.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full text-[#1d1d1f] tabular-nums focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={busyId === 'add_ms'}
                          className="col-span-3 px-3.5 py-2 text-[12.5px] font-medium text-white bg-[#1d1d1f] hover:bg-[#424245] rounded-full transition-colors disabled:opacity-50 whitespace-nowrap dark:text-[#1d1d1f] dark:bg-[#f5f5f7] dark:hover:bg-white"
                        >
                          + {t(locale, 'create')}
                        </button>
                      </div>
                    </form>
                  )}
                </div>

                {/* Linked Workspace Tasks */}
                {contractTasks.length > 0 && (
                  <div className="pt-4 border-t border-[#e8e8ed] space-y-2.5 dark:border-[#2c2c2e]">
                    <h3 className="text-[13px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {locale === 'fa' ? 'پیگیری‌ها و وظایف متصل' : 'Linked Tasks'} (
                      {contractTasks.length})
                    </h3>
                    <div className="divide-y divide-[#f5f5f7] border border-[#e8e8ed] rounded-[14px] dark:divide-[#2c2c2e] dark:border-[#2c2c2e]">
                      {contractTasks.map((wt) => (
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
                  </div>
                )}
              </div>

              {/* Footer */}
              {canWrite && (
                <div className="px-6 py-3.5 border-t border-[#e8e8ed] bg-[#fbfbfd] flex items-center justify-end shrink-0 dark:border-[#2c2c2e] dark:bg-[#161618]">
                  <button
                    type="button"
                    disabled={busyId === `del_${selectedContract.id}`}
                    onClick={() => setPendingDeleteContract(selectedContract)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12.5px] font-medium text-rose-600 hover:bg-rose-50 rounded-full transition-colors dark:text-rose-400 dark:hover:bg-rose-500/15"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{t(locale, 'contractDeleteBtn')}</span>
                  </button>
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
        open={Boolean(pendingDeleteContract)}
        locale={locale}
        busy={
          pendingDeleteContract
            ? busyId === `del_${pendingDeleteContract.id}`
            : false
        }
        title={locale === 'fa' ? 'حذف قرارداد؟' : 'Delete this contract?'}
        description={
          pendingDeleteContract
            ? locale === 'fa'
              ? `قرارداد «${pendingDeleteContract.title}» و مراحل پرداخت آن به‌صورت دائمی حذف می‌شود.`
              : `"${pendingDeleteContract.title}" and its milestones will be permanently removed.`
            : undefined
        }
        onCancel={() => setPendingDeleteContract(null)}
        onConfirm={async () => {
          if (!pendingDeleteContract) return;
          await handleDeleteContract(pendingDeleteContract.id);
          setPendingDeleteContract(null);
        }}
      />
    </div>
  );
}
