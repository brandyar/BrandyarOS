import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowRightLeft,
  Building2,
  Check,
  Clock,
  ExternalLink,
  FileSignature,
  FolderKanban,
  Plus,
  Receipt,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  currencyInputToUsd,
  formatDate,
  formatMoney,
  pickText,
  usdToCurrencyInput,
} from '../../lib/format';
import { getTodayIsoDate, parseIsoDateParts, toIsoDateString } from '../../lib/jalali';
import { t, tPartySource } from '../../lib/i18n';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type { Deal, DealStage, WorkspaceTaskType } from '../../types/os';
import { DatePicker } from '../ui/DatePicker';

interface DealDetailDrawerProps {
  deal: Deal;
  canWrite: boolean;
  canManageOwners: boolean;
  canConvertQuote: boolean;
  canConvertOrder: boolean;
  canConvertContract: boolean;
  canConvertProject: boolean;
  converting: boolean;
  onClose: () => void;
  onOpenParty: (partyId: string) => void;
  onConvert: (kind: 'quote' | 'order' | 'project' | 'contract') => void;
  onOpenLinkedTarget: (kind: 'quote' | 'order' | 'project' | 'contract') => void;
  onDelete: (dealId: string) => void;
}

const ALL_STAGES: DealStage[] = [
  'qualification',
  'discovery',
  'proposal',
  'negotiation',
  'won',
  'lost',
];

const STAGE_LABEL_KEYS: Record<
  DealStage,
  | 'stageQualification'
  | 'stageDiscovery'
  | 'stageProposal'
  | 'stageNegotiation'
  | 'stageWon'
  | 'stageLost'
> = {
  qualification: 'stageQualification',
  discovery: 'stageDiscovery',
  proposal: 'stageProposal',
  negotiation: 'stageNegotiation',
  won: 'stageWon',
  lost: 'stageLost',
};

const STAGE_DEFAULT_PROB: Record<DealStage, number> = {
  qualification: 25,
  discovery: 45,
  proposal: 65,
  negotiation: 85,
  won: 100,
  lost: 0,
};

export function DealDetailDrawer({
  deal,
  canWrite,
  canManageOwners,
  canConvertQuote,
  canConvertOrder,
  canConvertContract,
  canConvertProject,
  converting,
  onClose,
  onOpenParty,
  onConvert,
  onOpenLinkedTarget,
  onDelete,
}: DealDetailDrawerProps) {
  const {
    state,
    updateDeal,
    createWorkspaceTask,
    completeWorkspaceTask,
    updateWorkspaceTask,
  } = useWorkspace();
  const { locale, calendar, currency } = state.config;
  const isFa = locale === 'fa';
  const teamOwners = state.teamOwners ?? [];

  const party = useMemo(
    () => state.parties.find((p) => p.id === deal.partyId) ?? null,
    [state.parties, deal.partyId],
  );
  const linkedOrder = useMemo(
    () => (deal.linkedOrderId ? state.orders.find((o) => o.id === deal.linkedOrderId) : undefined),
    [state.orders, deal.linkedOrderId],
  );
  const linkedProject = useMemo(
    () =>
      deal.linkedProjectId
        ? state.projects.find((p) => p.id === deal.linkedProjectId)
        : undefined,
    [state.projects, deal.linkedProjectId],
  );
  const linkedQuote = useMemo(
    () => (deal.linkedQuoteId ? state.quotes.find((q) => q.id === deal.linkedQuoteId) : undefined),
    [state.quotes, deal.linkedQuoteId],
  );

  // Editable form state synced with current deal
  const [titleDraft, setTitleDraft] = useState(pickText(deal.title, locale));
  const [stageDraft, setStageDraft] = useState<DealStage>(deal.stage);
  const [amountDraft, setAmountDraft] = useState(
    deal.valueUsd > 0 ? String(usdToCurrencyInput(deal.valueUsd, currency)) : '',
  );
  const [probDraft, setProbDraft] = useState(String(deal.probability));
  const [closeDateDraft, setCloseDateDraft] = useState(
    deal.expectedCloseAt ? deal.expectedCloseAt.slice(0, 10) : '',
  );
  const [ownerDraft, setOwnerDraft] = useState(deal.ownerUserId ?? '');
  const [notesDraft, setNotesDraft] = useState(deal.notes ?? '');
  const [savedNotice, setSavedNotice] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Quick follow-up state
  const todayIso = useMemo(() => getTodayIsoDate(), []);
  const defaultFollowUpIso = useMemo(() => {
    const p = parseIsoDateParts(todayIso);
    const d = p ? new Date(p.gy, p.gm - 1, p.gd) : new Date();
    d.setDate(d.getDate() + 2);
    return toIsoDateString({ gy: d.getFullYear(), gm: d.getMonth() + 1, gd: d.getDate() });
  }, [todayIso]);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskType, setNewTaskType] = useState<WorkspaceTaskType>('followup');
  const [newTaskDue, setNewTaskDue] = useState(defaultFollowUpIso);
  const [savingTask, setSavingTask] = useState(false);

  useEffect(() => {
    setTitleDraft(pickText(deal.title, locale));
    setStageDraft(deal.stage);
    setAmountDraft(
      deal.valueUsd > 0 ? String(usdToCurrencyInput(deal.valueUsd, currency)) : '',
    );
    setProbDraft(String(deal.probability));
    setCloseDateDraft(deal.expectedCloseAt ? deal.expectedCloseAt.slice(0, 10) : '');
    setOwnerDraft(deal.ownerUserId ?? '');
    setNotesDraft(deal.notes ?? '');
    setConfirmDelete(false);
    setSavedNotice(false);
  }, [deal.id, deal.updatedAt, locale, currency]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const dealTasks = useMemo(
    () =>
      (state.workspaceTasks ?? [])
        .filter((wt) => wt.entityType === 'deal' && wt.entityId === deal.id)
        .sort((a, b) => {
          if (a.status === 'done' && b.status !== 'done') return 1;
          if (a.status !== 'done' && b.status === 'done') return -1;
          return (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999');
        }),
    [state.workspaceTasks, deal.id],
  );

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    if (!canWrite || !titleDraft.trim()) return;
    const rawNum = Number(amountDraft.replace(/,/g, ''));
    const nextValueUsd =
      amountDraft.trim() && Number.isFinite(rawNum) && rawNum >= 0
        ? currencyInputToUsd(rawNum, currency)
        : 0;
    const nextProb = Math.min(100, Math.max(0, Number(probDraft) || 0));

    updateDeal(deal.id, {
      titleFa: isFa ? titleDraft.trim() : deal.title.fa,
      titleEn: !isFa ? titleDraft.trim() : deal.title.en,
      stage: stageDraft,
      valueUsd: nextValueUsd,
      probability: nextProb,
      expectedCloseAt: closeDateDraft
        ? new Date(closeDateDraft).toISOString()
        : undefined,
      ownerUserId: canManageOwners ? ownerDraft || null : undefined,
      notes: notesDraft.trim(),
    });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  const handleAddFollowUp = async (e: FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim() || !canWrite) return;
    setSavingTask(true);
    const ok = await createWorkspaceTask({
      title: newTaskTitle.trim(),
      taskType: newTaskType,
      entityType: 'deal',
      entityId: deal.id,
      dueAt: newTaskDue || null,
    });
    setSavingTask(false);
    if (ok) {
      setNewTaskTitle('');
    }
  };

  const showConversions =
    (deal.stage === 'proposal' || deal.stage === 'negotiation' || deal.stage === 'won') &&
    ((canConvertQuote && !deal.linkedQuoteId) ||
      (canConvertOrder && !deal.linkedOrderId) ||
      (canConvertContract && !deal.linkedContractId) ||
      (canConvertProject && !deal.linkedProjectId));

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/30 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={isFa ? 'جزئیات فرصت فروش' : 'Deal details'}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[490px] bg-white h-full border-s border-[#d2d2d7] shadow-2xl flex flex-col dark:bg-[#1c1c1e] dark:border-[#38383a]"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#e8e8ed] flex items-start justify-between gap-3 shrink-0 dark:border-[#2c2c2e]">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11.5px] font-mono text-[#6e6e73] dark:text-[#a1a1a6]">
              <span>{deal.code}</span>
              <span>·</span>
              <span>{tPartySource(locale, deal.source)}</span>
              <span>·</span>
              <span className="tabular-nums">{deal.probability}%</span>
            </div>
            <h2 className="font-display text-[19px] font-semibold text-[#1d1d1f] mt-1 leading-snug dark:text-[#f5f5f7]">
              {pickText(deal.title, locale)}
            </h2>
            {party && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenParty(party.id);
                }}
                className="mt-1 inline-flex items-center gap-1.5 text-[12.5px] text-[#0066cc] hover:underline dark:text-[#2997ff]"
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>{pickText(party.name, locale)}</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(locale, 'close')}
            className="w-8 h-8 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#6e6e73] hover:text-[#1d1d1f] flex items-center justify-center shrink-0 dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Key Value Banner */}
          <div className="grid grid-cols-2 gap-3 p-4 rounded-[16px] bg-[#f5f5f7] dark:bg-[#2c2c2e]">
            <div>
              <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {isFa ? 'ارزش فرصت' : 'Deal Value'}
              </div>
              <div className="font-display text-[19px] font-semibold text-[#1d1d1f] tabular-nums mt-0.5 dark:text-[#f5f5f7]">
                {formatMoney(deal.valueUsd, currency, locale)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {isFa ? 'ارزش وزنی (احتمال)' : 'Weighted Value'}
              </div>
              <div className="font-display text-[19px] font-semibold text-[#0066cc] tabular-nums mt-0.5 dark:text-[#2997ff]">
                {formatMoney((deal.valueUsd * deal.probability) / 100, currency, locale)}
              </div>
            </div>
          </div>

          {/* Editable Deal Form */}
          <form onSubmit={handleSave} className="space-y-3.5">
            <div>
              <label className="block text-[11.5px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                {t(locale, 'dealTitleLabel')}
              </label>
              <input
                type="text"
                required
                disabled={!canWrite}
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                className="w-full px-3.5 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11.5px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {t(locale, 'moveStageLabel')}
                </label>
                <select
                  disabled={!canWrite}
                  value={stageDraft}
                  onChange={(e) => {
                    const next = e.target.value as DealStage;
                    setStageDraft(next);
                    setProbDraft(String(STAGE_DEFAULT_PROB[next]));
                  }}
                  className="w-full px-3.5 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                >
                  {ALL_STAGES.map((st) => (
                    <option key={st} value={st}>
                      {t(locale, STAGE_LABEL_KEYS[st])}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11.5px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa ? `مبلغ (${currency})` : `Value (${currency})`}
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  disabled={!canWrite}
                  value={amountDraft}
                  onChange={(e) => setAmountDraft(e.target.value)}
                  className="w-full px-3.5 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full tabular-nums focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11.5px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa ? 'احتمال موفقیت (٪)' : 'Probability (%)'}
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  disabled={!canWrite}
                  value={probDraft}
                  onChange={(e) => setProbDraft(e.target.value)}
                  className="w-full px-3.5 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full tabular-nums focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </div>

              <div>
                <label className="block text-[11.5px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa ? 'تاریخ پیش‌بینی بستن' : 'Expected Close'}
                </label>
                <DatePicker
                  value={closeDateDraft}
                  onChange={setCloseDateDraft}
                  disabled={!canWrite}
                  className="w-full px-3.5 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full tabular-nums focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </div>
            </div>

            {canManageOwners && (
              <div>
                <label className="block text-[11.5px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa ? 'کارشناس مسئول' : 'Deal Owner'}
                </label>
                <select
                  disabled={!canWrite}
                  value={ownerDraft}
                  onChange={(e) => setOwnerDraft(e.target.value)}
                  className="w-full px-3.5 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                >
                  <option value="">{isFa ? 'بدون مسئول' : 'Unassigned'}</option>
                  {teamOwners.map((o) => (
                    <option key={o.userId} value={o.userId}>
                      {o.fullName}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-[11.5px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                {isFa ? 'یادداشت‌ها و جزئیات مذاکره' : 'Notes & Context'}
              </label>
              <textarea
                rows={3}
                disabled={!canWrite}
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                placeholder={
                  isFa
                    ? 'شرایط پیشنهادی، نیازهای مشتری یا جمع‌بندی مذاکره...'
                    : 'Proposal terms, key requirements, or negotiation notes...'
                }
                className="w-full px-3.5 py-2.5 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[16px] focus:bg-white focus:outline-none focus:border-[#0071e3] resize-none disabled:opacity-60 dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
              />
            </div>

            {canWrite && (
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[12px] text-emerald-700 font-medium dark:text-emerald-400">
                  {savedNotice ? (isFa ? 'تغییرات ذخیره شد.' : 'Changes saved.') : ''}
                </span>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-[12.5px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full transition-colors"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isFa ? 'ذخیره تغییرات' : 'Save Changes'}</span>
                </button>
              </div>
            )}
          </form>

          {/* Linked Records & One-Click Conversions */}
          {(linkedOrder ||
            linkedProject ||
            linkedQuote ||
            deal.linkedContractId ||
            showConversions) && (
            <div className="pt-4 border-t border-[#e8e8ed] space-y-2.5 dark:border-[#2c2c2e]">
              <div className="text-[12px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {isFa ? 'اسناد متصل و تبدیل سریع' : 'Linked Records & Conversions'}
              </div>

              {(linkedQuote || linkedOrder || deal.linkedContractId || linkedProject) && (
                <div className="flex flex-wrap gap-2">
                  {linkedQuote && (
                    <button
                      type="button"
                      onClick={() => onOpenLinkedTarget('quote')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium rounded-full bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-400 dark:hover:bg-emerald-500/25"
                    >
                      <Receipt className="w-3.5 h-3.5" />
                      <span>{linkedQuote.number}</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                  {linkedOrder && (
                    <button
                      type="button"
                      onClick={() => onOpenLinkedTarget('order')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium rounded-full bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-400 dark:hover:bg-emerald-500/25"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" />
                      <span>{linkedOrder.number}</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                  {deal.linkedContractId && (
                    <button
                      type="button"
                      onClick={() => onOpenLinkedTarget('contract')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium rounded-full bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-400 dark:hover:bg-emerald-500/25"
                    >
                      <FileSignature className="w-3.5 h-3.5" />
                      <span>
                        {t(locale, 'linkedContractPrefix')}{' '}
                        {deal.linkedContractId.slice(0, 10)}
                      </span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                  {linkedProject && (
                    <button
                      type="button"
                      onClick={() => onOpenLinkedTarget('project')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium rounded-full bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-400 dark:hover:bg-emerald-500/25"
                    >
                      <FolderKanban className="w-3.5 h-3.5" />
                      <span>{linkedProject.code}</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}

              {showConversions && (
                <div className="grid grid-cols-2 gap-2">
                  {canConvertQuote && !deal.linkedQuoteId && (
                    <button
                      type="button"
                      disabled={converting}
                      onClick={() => onConvert('quote')}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-[12px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full disabled:opacity-50 dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                    >
                      <Receipt className="w-3.5 h-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                      <span>{t(locale, 'convertDealToQuote')}</span>
                    </button>
                  )}
                  {canConvertOrder && !deal.linkedOrderId && (
                    <button
                      type="button"
                      disabled={converting}
                      onClick={() => onConvert('order')}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-[12px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full disabled:opacity-50 dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                      <span>{t(locale, 'convertDealToOrder')}</span>
                    </button>
                  )}
                  {canConvertContract && !deal.linkedContractId && (
                    <button
                      type="button"
                      disabled={converting}
                      onClick={() => onConvert('contract')}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-[12px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full disabled:opacity-50 dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                    >
                      <FileSignature className="w-3.5 h-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                      <span>{t(locale, 'convertDealToContract')}</span>
                    </button>
                  )}
                  {canConvertProject && !deal.linkedProjectId && (
                    <button
                      type="button"
                      disabled={converting}
                      onClick={() => onConvert('project')}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-[12px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full disabled:opacity-50 dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                    >
                      <FolderKanban className="w-3.5 h-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                      <span>{t(locale, 'convertDealToProject')}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Linked Follow-ups & Tasks */}
          <div className="pt-4 border-t border-[#e8e8ed] space-y-3 dark:border-[#2c2c2e]">
            <div className="flex items-center justify-between">
              <div className="text-[12px] font-semibold text-[#1d1d1f] flex items-center gap-1.5 dark:text-[#f5f5f7]">
                <Clock className="w-3.5 h-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                <span>
                  {isFa ? 'پیگیری‌ها و وظایف این معامله' : 'Deal Follow-ups & Tasks'}
                </span>
                <span className="text-[#86868b] font-mono dark:text-[#8e8e93]">({dealTasks.length})</span>
              </div>
            </div>

            {canWrite && (
              <form
                onSubmit={handleAddFollowUp}
                className="p-3 bg-[#f5f5f7] rounded-[14px] space-y-2 dark:bg-[#2c2c2e]"
              >
                <input
                  type="text"
                  required
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder={
                    isFa
                      ? 'مثلاً: ارسال پروپوزال نهایی و تماس پیگیری...'
                      : 'e.g. Send revised proposal & follow up...'
                  }
                  className="w-full px-3 py-1.5 text-[12.5px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={newTaskType}
                    onChange={(e) => setNewTaskType(e.target.value as WorkspaceTaskType)}
                    className="px-2.5 py-1 text-[11.5px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                  >
                    <option value="followup">{isFa ? 'پیگیری' : 'Follow-up'}</option>
                    <option value="call">{isFa ? 'تماس' : 'Call'}</option>
                    <option value="meeting">{isFa ? 'جلسه' : 'Meeting'}</option>
                    <option value="todo">{isFa ? 'وظیفه' : 'Task'}</option>
                  </select>
                  <div className="flex-1 min-w-[130px]">
                    <DatePicker
                      value={newTaskDue}
                      onChange={setNewTaskDue}
                      className="w-full px-2.5 py-1 text-[11.5px] bg-white border border-[#d2d2d7] rounded-full tabular-nums dark:bg-[#1c1c1e] dark:border-[#38383a]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingTask || !newTaskTitle.trim()}
                    className="inline-flex items-center gap-1 px-3 py-1 text-[11.5px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-50 rounded-full"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{isFa ? 'ثبت' : 'Add'}</span>
                  </button>
                </div>
              </form>
            )}

            {dealTasks.length === 0 ? (
              <div className="text-[12px] text-[#86868b] py-2 dark:text-[#8e8e93]">
                {isFa
                  ? 'هنوز پیگیری اختصاصی برای این معامله ثبت نشده است.'
                  : 'No follow-ups scheduled for this deal yet.'}
              </div>
            ) : (
              <div className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                {dealTasks.map((wt) => {
                  const isOverdue = Boolean(
                    wt.status !== 'done' && wt.dueAt && wt.dueAt.slice(0, 10) < todayIso,
                  );
                  return (
                    <div key={wt.id} className="py-2.5 flex items-start gap-2.5">
                      <button
                        type="button"
                        disabled={!canWrite}
                        onClick={() =>
                          wt.status === 'done'
                            ? void updateWorkspaceTask(wt.id, { status: 'todo' })
                            : void completeWorkspaceTask(wt.id, {})
                        }
                        className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                          wt.status === 'done'
                            ? 'bg-emerald-500 border-emerald-500 text-white'
                            : 'border-[#c7c7cc] hover:border-[#0071e3] text-transparent'
                        }`}
                      >
                        <Check className="w-2.5 h-2.5" />
                      </button>
                      <div className="min-w-0 flex-1">
                        <div
                          className={`text-[13px] font-medium ${
                            wt.status === 'done'
                              ? 'line-through text-[#86868b] dark:text-[#8e8e93]'
                              : 'text-[#1d1d1f] dark:text-[#f5f5f7]'
                          }`}
                        >
                          {wt.title}
                        </div>
                        {wt.dueAt && (
                          <div
                            className={`text-[11px] tabular-nums mt-0.5 ${
                              isOverdue ? 'text-rose-600 font-medium dark:text-rose-400' : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                            }`}
                          >
                            {isOverdue ? (isFa ? 'معوق · ' : 'Overdue · ') : ''}
                            {formatDate(wt.dueAt, calendar, locale)}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer with 2-Step Safe Delete */}
        {canWrite && (
          <div className="px-6 py-3.5 border-t border-[#e8e8ed] bg-[#fbfbfd] flex items-center justify-between gap-3 shrink-0 dark:border-[#2c2c2e] dark:bg-[#161618]">
            {confirmDelete ? (
              <div className="flex items-center justify-between gap-2 w-full">
                <span className="text-[12px] text-rose-700 font-medium dark:text-rose-400">
                  {isFa ? 'این فرصت فروش حذف شود؟' : 'Delete this deal?'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-3 py-1.5 text-[12px] font-medium text-[#424245] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full dark:text-[#d1d1d6] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                  >
                    {t(locale, 'cancel')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDelete(deal.id);
                      onClose();
                    }}
                    className="px-3.5 py-1.5 text-[12px] font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-full"
                  >
                    {isFa ? 'تأیید حذف' : 'Confirm Delete'}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <span className="text-[11.5px] text-[#86868b] tabular-nums dark:text-[#8e8e93]">
                  {isFa ? 'بروزرسانی:' : 'Updated:'}{' '}
                  {formatDate(deal.updatedAt, calendar, locale)}
                </span>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium text-rose-600 hover:bg-rose-50 rounded-full transition-colors dark:text-rose-400 dark:hover:bg-rose-500/15"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isFa ? 'حذف فرصت' : 'Delete Deal'}</span>
                </button>
              </>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
