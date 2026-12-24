import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  ExternalLink,
  FileSignature,
  FileText,
  Link2,
  Mail,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  Printer,
  Repeat,
  ShoppingBag,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { apiIssueCustomerPortalToken } from '../../lib/api';
import { COUNTRY_PROFILES, SUPPORTED_CURRENCIES } from '../../lib/countries';
import {
  formatDate,
  formatMoney,
  pickText,
} from '../../lib/format';
import { getTodayIsoDate, parseIsoDateParts, toIsoDateString } from '../../lib/jalali';
import { t, tNoteKind, tPartySource } from '../../lib/i18n';
import {
  getTaxTreatmentLabel,
  resolveInternationalTax,
  validateTaxIdFormat,
  type TaxExemptReason,
} from '../../lib/internationalTax';
import { usePaginatedQuery } from '../../hooks/usePaginatedQuery';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type {
  Contract,
  CurrencyCode,
  DealStage,
  Party,
  PartyNoteKind,
  PartyPhoneContact,
  PartyRole,
  PartySource,
  WorkspaceTaskType,
} from '../../types/os';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { DatePicker } from '../ui/DatePicker';
import { CustomerStatementModal } from './CustomerStatementModal';

interface PartyProfileDrawerProps {
  party: Party;
  onClose: () => void;
  onCreateDealForParty: (partyId: string) => void;
  onQuickCreateForParty?: (
    kind: 'order' | 'quote' | 'contract',
    partyId: string,
  ) => void;
  onOpenRecord?: (
    section: 'sales' | 'contracts' | 'projects' | 'finance',
    entityId: string,
    subTab?: string,
  ) => void;
}

const PARTY_SOURCES: PartySource[] = [
  'direct',
  'inbound',
  'referral',
  'campaign',
  'partner',
];

const NOTE_KINDS: PartyNoteKind[] = [
  'note',
  'call',
  'meeting',
  'email',
  'followup',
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

export function PartyProfileDrawer({
  party,
  onClose,
  onCreateDealForParty,
  onQuickCreateForParty,
  onOpenRecord,
}: PartyProfileDrawerProps) {
  const {
    state,
    authToken,
    user,
    hasPermission,
    isModuleEnabled,
    convertLeadToCustomer,
    updatePartyProfile,
    addPartyNote,
    createWorkspaceTask,
    completeWorkspaceTask,
    updateWorkspaceTask,
    deleteWorkspaceTask,
  } = useWorkspace();
  const { locale, calendar, currency } = state.config;
  const canWrite = hasPermission('crm:write');
  const canWriteSales = hasPermission('sales:write');
  const canWriteContracts = hasPermission('contracts:write');
  const teamOwners = state.teamOwners ?? [];
  const canManageOwners =
    user?.dataScope !== 'own' &&
    (user?.role === 'owner' ||
      user?.role === 'admin' ||
      user?.role === 'manager' ||
      hasPermission('members:manage')) &&
    teamOwners.length > 0;

  const [statementOpen, setStatementOpen] = useState(false);
  const [editingBasicInfo, setEditingBasicInfo] = useState(false);
  const [editName, setEditName] = useState(pickText(party.name, locale));
  const [editContact, setEditContact] = useState(pickText(party.contactName, locale));
  const [editEmail, setEditEmail] = useState(party.email === '—' ? '' : party.email);
  const [editCity, setEditCity] = useState(pickText(party.city, locale));
  const [savingBasicInfo, setSavingBasicInfo] = useState(false);
  const [portalBusy, setPortalBusy] = useState(false);
  const [portalCopied, setPortalCopied] = useState(false);

  const partyPhones = useMemo<PartyPhoneContact[]>(() => {
    if (party.phones && party.phones.length > 0) {
      return party.phones;
    }
    if (party.phone && party.phone !== '—') {
      return [
        {
          id: `${party.id}_primary`,
          number: party.phone,
          role: '',
          contactPerson: pickText(party.contactName, locale),
        },
      ];
    }
    return [];
  }, [party.id, party.phone, party.phones, party.contactName, locale]);

  const [drawerTab, setDrawerTab] = useState<'timeline' | 'tasks' | 'deals' | 'ops'>(
    'timeline',
  );
  const todayIso = useMemo(() => getTodayIsoDate(), []);
  const addDays = (days: number) => {
    const p = parseIsoDateParts(todayIso);
    const d = p ? new Date(p.gy, p.gm - 1, p.gd) : new Date();
    d.setDate(d.getDate() + days);
    return toIsoDateString({ gy: d.getFullYear(), gm: d.getMonth() + 1, gd: d.getDate() });
  };
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskType, setNewTaskType] = useState<WorkspaceTaskType>('followup');
  const [newTaskDue, setNewTaskDue] = useState(() => addDays(2));
  const [savingTask, setSavingTask] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<
    | { kind: 'task'; id: string; label: string }
    | { kind: 'phone'; id: string; label: string }
    | null
  >(null);

  const partyDealIds = useMemo(
    () => new Set(state.deals.filter((d) => d.partyId === party.id).map((d) => d.id)),
    [state.deals, party.id],
  );
  const partyTasks = useMemo(
    () =>
      (state.workspaceTasks ?? [])
        .filter(
          (wt) =>
            (wt.entityType === 'party' && wt.entityId === party.id) ||
            (wt.entityType === 'deal' && wt.entityId && partyDealIds.has(wt.entityId)),
        )
        .sort((a, b) => {
          if (a.status === 'done' && b.status !== 'done') return 1;
          if (a.status !== 'done' && b.status === 'done') return -1;
          return (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999');
        }),
    [state.workspaceTasks, party.id, partyDealIds],
  );
  const openPartyTasksCount = partyTasks.filter((tItem) => tItem.status !== 'done').length;

  const handleCreatePartyTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    setSavingTask(true);
    const ok = await createWorkspaceTask({
      title: newTaskTitle.trim(),
      taskType: newTaskType,
      entityType: 'party',
      entityId: party.id,
      dueAt: newTaskDue || null,
    });
    setSavingTask(false);
    if (ok) {
      setNewTaskTitle('');
    }
  };
  const manualLtvUsd = party.manualLifetimeValueUsd ?? 0;
  const systemLtvUsd = Math.max(
    0,
    Number((party.lifetimeValueUsd - manualLtvUsd).toFixed(2)),
  );
  const openPipelineUsd = useMemo(
    () =>
      state.deals
        .filter(
          (d) =>
            d.partyId === party.id && d.stage !== 'won' && d.stage !== 'lost',
        )
        .reduce((sum, d) => sum + d.valueUsd, 0),
    [state.deals, party.id],
  );
  const [noteKind, setNoteKind] = useState<PartyNoteKind>('call');
  const [selectedPhoneId, setSelectedPhoneId] = useState<string>(
    partyPhones[0]?.id ?? '',
  );
  const [noteContent, setNoteContent] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  // Add Phone Contact inline form
  const [addingPhone, setAddingPhone] = useState(false);
  const [newPhoneNumber, setNewPhoneNumber] = useState('');
  const [newPhoneRole, setNewPhoneRole] = useState('');
  const [newPhonePerson, setNewPhonePerson] = useState('');

  // International Tax ID draft (saved on blur / Enter)
  const [taxIdDraft, setTaxIdDraft] = useState(party.taxId ?? '');

  useEffect(() => {
    setSelectedPhoneId(partyPhones[0]?.id ?? '');
    setTaxIdDraft(party.taxId ?? '');
    setEditingBasicInfo(false);
    setEditName(pickText(party.name, locale));
    setEditContact(pickText(party.contactName, locale));
    setEditEmail(party.email === '—' ? '' : party.email);
    setEditCity(pickText(party.city, locale));
  }, [party.id, party.taxId, partyPhones, locale]);

  const handleSaveBasicInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite || !editName.trim() || savingBasicInfo) return;
    setSavingBasicInfo(true);
    try {
      const trimmedName = editName.trim();
      const trimmedContact = editContact.trim() || trimmedName;
      const trimmedCity = editCity.trim() || '—';
      updatePartyProfile(party.id, {
        ...(locale === 'fa'
          ? {
              nameFa: trimmedName,
              contactFa: trimmedContact,
              cityFa: trimmedCity,
            }
          : {
              nameEn: trimmedName,
              contactEn: trimmedContact,
              cityEn: trimmedCity,
            }),
        email: editEmail.trim(),
      });
      setEditingBasicInfo(false);
    } finally {
      setSavingBasicInfo(false);
    }
  };

  const handleCopyPortalLink = async () => {
    if (!authToken || portalBusy) return;
    setPortalBusy(true);
    try {
      const res = await apiIssueCustomerPortalToken(authToken, {
        partyId: party.id,
        label: pickText(party.name, locale),
      });
      const fullUrl = res.portalPath.startsWith('http')
        ? res.portalPath
        : `${window.location.origin}${res.portalPath}`;
      await navigator.clipboard.writeText(fullUrl);
      setPortalCopied(true);
      window.setTimeout(() => setPortalCopied(false), 2600);
    } finally {
      setPortalBusy(false);
    }
  };

  const taxPreview = useMemo(
    () =>
      resolveInternationalTax({
        workspaceCountryCode: state.config.countryCode,
        workspaceDefaultTaxRateBps:
          state.config.defaultTaxRateBps ??
          (state.config.countryPack === 'pack-ir-essentials' ? 1000 : 850),
        partyTaxId: taxIdDraft,
        partyCountryCode: party.taxCountryCode,
        partyTaxExemptReason: party.taxExemptReason,
      }),
    [
      state.config.countryCode,
      state.config.defaultTaxRateBps,
      taxIdDraft,
      party.taxCountryCode,
      party.taxExemptReason,
    ],
  );

  const taxIdValidation = useMemo(
    () => validateTaxIdFormat(taxIdDraft, party.taxCountryCode),
    [taxIdDraft, party.taxCountryCode],
  );

  const commitTaxId = () => {
    if (!canWrite) return;
    const normalized = taxIdDraft.trim().toUpperCase();
    if (normalized === (party.taxId ?? '')) return;
    updatePartyProfile(party.id, { taxId: normalized || null });
  };

  const roleLabel = (r: PartyRole) => {
    if (r === 'lead') return t(locale, 'roleLead');
    if (r === 'customer') return t(locale, 'roleCustomer');
    if (r === 'vendor') return t(locale, 'roleVendor');
    return t(locale, 'rolePartner');
  };

  const linkedDeals = useMemo(
    () => state.deals.filter((d) => d.partyId === party.id),
    [state.deals, party.id],
  );
  const linkedOrders = useMemo(
    () => state.orders.filter((o) => o.partyId === party.id),
    [state.orders, party.id],
  );
  const linkedInvoices = useMemo(
    () => state.invoices.filter((inv) => inv.partyId === party.id),
    [state.invoices, party.id],
  );
  const linkedProjects = useMemo(
    () => state.projects.filter((p) => p.partyId === party.id),
    [state.projects, party.id],
  );
  const contractsQuery = usePaginatedQuery<Contract>({
    resource: 'contracts',
    page: 1,
    pageSize: 100,
    enabled: hasPermission('contracts:read'),
  });
  const linkedContracts = useMemo(
    () => contractsQuery.items.filter((c) => c.partyId === party.id),
    [contractsQuery.items, party.id],
  );
  const partyFinancialSummary = useMemo(() => {
    const totalBilledUsd = linkedInvoices.reduce((s, i) => s + i.totalUsd, 0);
    const totalPaidUsd = linkedInvoices.reduce((s, i) => s + i.paidUsd, 0);
    const totalCreditedUsd = linkedInvoices.reduce(
      (s, i) => s + (i.creditedUsd ?? 0),
      0,
    );
    const openBalanceUsd = Math.max(
      0,
      Number((totalBilledUsd - totalPaidUsd - totalCreditedUsd).toFixed(2)),
    );
    const checkPayments = linkedInvoices.flatMap((inv) =>
      inv.payments
        .filter((pm) => pm.method === 'check')
        .map((pm) => ({ ...pm, invoiceNumber: inv.number })),
    );
    const projectIds = new Set(linkedProjects.map((p) => p.id));
    const loggedMinutes = (state.timeEntries ?? [])
      .filter((te) => projectIds.has(te.projectId))
      .reduce((s, te) => s + te.durationMinutes, 0);
    return {
      totalBilledUsd,
      totalPaidUsd,
      openBalanceUsd,
      checkPayments,
      loggedHours: Number((loggedMinutes / 60).toFixed(1)),
    };
  }, [linkedInvoices, linkedProjects, state.timeEntries]);

  const unifiedTimeline = useMemo(() => {
    const notes = state.partyNotes
      .filter((n) => n.partyId === party.id)
      .map((n) => ({
        id: n.id,
        type: 'note' as const,
        createdAt: n.createdAt,
        kind: n.kind,
        author: n.authorName,
        content: n.content,
        phoneNumber: n.phoneNumber,
        phoneRole: n.phoneRole,
        followUpAt: n.followUpAt,
      }));

    const events = state.activities
      .filter(
        (a) =>
          a.entityId === party.id ||
          linkedDeals.some((d) => d.id === a.entityId) ||
          linkedOrders.some(
            (o) =>
              o.id === a.entityId ||
              o.linkedInvoiceId === a.entityId ||
              o.linkedProjectId === a.entityId,
          ),
      )
      .slice(0, 12)
      .map((a) => ({
        id: a.id,
        type: 'event' as const,
        createdAt: a.createdAt,
        eventName: a.eventName,
        actor: pickText(a.actorName, locale),
        summary: pickText(a.summary, locale),
      }));

    return [...notes, ...events].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [state.partyNotes, state.activities, party.id, linkedDeals, linkedOrders, locale]);

  const handleAddPhoneContact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPhoneNumber.trim() || !canWrite) return;
    const nextEntry: PartyPhoneContact = {
      id: `pph_${Date.now()}`,
      number: newPhoneNumber.trim(),
      role: newPhoneRole.trim(),
      contactPerson: newPhonePerson.trim() || undefined,
    };
    const nextList = [...partyPhones, nextEntry];
    updatePartyProfile(party.id, {
      phones: nextList,
      phone: nextList[0]?.number,
    });
    setNewPhoneNumber('');
    setNewPhoneRole('');
    setNewPhonePerson('');
    setAddingPhone(false);
    setSelectedPhoneId(nextEntry.id);
  };

  const handleSetPrimaryPhone = (targetId: string) => {
    if (!canWrite) return;
    const target = partyPhones.find((p) => p.id === targetId);
    if (!target) return;
    const reordered = [
      target,
      ...partyPhones.filter((p) => p.id !== targetId),
    ];
    updatePartyProfile(party.id, {
      phones: reordered,
      phone: reordered[0]?.number,
    });
  };

  const handleDeletePhone = (targetId: string) => {
    if (!canWrite) return;
    const remaining = partyPhones.filter((p) => p.id !== targetId);
    updatePartyProfile(party.id, {
      phones: remaining,
      phone: remaining[0]?.number ?? '—',
    });
    if (selectedPhoneId === targetId) {
      setSelectedPhoneId(remaining[0]?.id ?? '');
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteContent.trim() || !canWrite) return;
    const matchedPhone = partyPhones.find((p) => p.id === selectedPhoneId);
    setSavingNote(true);
    try {
      const ok = await addPartyNote(party.id, {
        kind: noteKind,
        content: noteContent.trim(),
        phoneNumber: matchedPhone?.number,
        phoneRole: matchedPhone
          ? [matchedPhone.role, matchedPhone.contactPerson]
              .filter(Boolean)
              .join(' · ') || undefined
          : undefined,
        followUpAt: followUpDate ? new Date(followUpDate).toISOString() : undefined,
      });
      if (ok) {
        setNoteContent('');
        setFollowUpDate('');
      }
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white h-full overflow-y-auto border-s border-[#d2d2d7] p-6 sm:p-7 space-y-5 dark:bg-[#1c1c1e] dark:border-[#38383a]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="border-b border-[#d2d2d7]/60 pb-4 space-y-3 dark:border-[#38383a]/60">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[12px] text-[#6e6e73] font-mono dark:text-[#a1a1a6]">
                {party.code} · {party.roles.map(roleLabel).join(' / ')} ·{' '}
                {tPartySource(locale, party.source)}
              </div>
              <h2 className="font-display text-[22px] font-semibold text-[#1d1d1f] mt-1 leading-snug dark:text-[#f5f5f7]">
                {pickText(party.name, locale)}
              </h2>
              <div className="text-[13px] text-[#6e6e73] mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 dark:text-[#a1a1a6]">
                <span>{pickText(party.contactName, locale)}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1" dir="ltr">
                  <Mail className="h-3.5 w-3.5 text-[#86868b] dark:text-[#8e8e93]" />
                  {party.email}
                </span>
                <span aria-hidden="true">·</span>
                <span>{pickText(party.city, locale)}</span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {canWrite && (
                <button
                  type="button"
                  onClick={() => {
                    setEditName(pickText(party.name, locale));
                    setEditContact(pickText(party.contactName, locale));
                    setEditEmail(party.email === '—' ? '' : party.email);
                    setEditCity(pickText(party.city, locale));
                    setEditingBasicInfo((prev) => !prev);
                  }}
                  title={locale === 'fa' ? 'ویرایش اطلاعات پایه' : 'Edit basic profile'}
                  className={`h-8 px-3 inline-flex items-center gap-1 rounded-full text-[12px] font-medium transition-colors ${
                    editingBasicInfo
                      ? 'bg-[#0071e3] text-white'
                      : 'bg-[#f5f5f7] text-[#424245] hover:bg-[#e8e8ed] dark:bg-[#2c2c2e] dark:text-[#d1d1d6] dark:hover:bg-[#3a3a3c]'
                  }`}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>{locale === 'fa' ? 'ویرایش' : 'Edit'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] hover:text-[#1d1d1f] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {editingBasicInfo && canWrite && (
            <form
              onSubmit={handleSaveBasicInfo}
              className="p-3.5 bg-[#f5f5f7] rounded-[14px] space-y-2.5 dark:bg-[#2c2c2e]"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder={locale === 'fa' ? 'نام مشتری / شرکت' : 'Customer / Company name'}
                  className="w-full px-3.5 py-1.5 text-[13px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                />
                <input
                  value={editContact}
                  onChange={(e) => setEditContact(e.target.value)}
                  placeholder={locale === 'fa' ? 'نام فرد رابط' : 'Contact person'}
                  className="w-full px-3.5 py-1.5 text-[13px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                />
                <input
                  type="email"
                  dir="ltr"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full px-3.5 py-1.5 text-[13px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                />
                <input
                  value={editCity}
                  onChange={(e) => setEditCity(e.target.value)}
                  placeholder={locale === 'fa' ? 'شهر' : 'City'}
                  className="w-full px-3.5 py-1.5 text-[13px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingBasicInfo(false)}
                  className="px-3 py-1 text-[12px] text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={savingBasicInfo || !editName.trim()}
                  className="px-4 py-1 text-[12px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full disabled:opacity-60"
                >
                  {t(locale, 'save')}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Multi-Phone Numbers & Organizational Roles Section */}
        <div className="p-4 bg-[#f5f5f7] rounded-[16px] space-y-3 dark:bg-[#2c2c2e]">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[12.5px] font-semibold text-[#1d1d1f] flex items-center gap-1.5 dark:text-[#f5f5f7]">
              <Phone className="h-3.5 w-3.5 text-[#0071e3] dark:text-[#2997ff]" />
              <span>{t(locale, 'crmPhoneNumbersTitle')}</span>
              <span className="text-[#86868b] font-mono text-[11.5px] dark:text-[#8e8e93]">
                ({partyPhones.length})
              </span>
            </div>
            {canWrite && !addingPhone && (
              <button
                type="button"
                onClick={() => setAddingPhone(true)}
                className="inline-flex items-center gap-1 px-3 py-1 text-[12px] font-medium text-[#0066cc] bg-white border border-[#d2d2d7] rounded-full hover:border-[#0071e3] transition-colors whitespace-nowrap dark:text-[#2997ff] dark:bg-[#1c1c1e] dark:border-[#38383a]"
              >
                <Plus className="h-3 w-3" />
                <span>{t(locale, 'crmAddPhoneBtn')}</span>
              </button>
            )}
          </div>

          {partyPhones.length > 0 && (
            <div className="space-y-2">
              {partyPhones.map((ph, idx) => (
                <div
                  key={ph.id}
                  onClick={() => {
                    setSelectedPhoneId(ph.id);
                    setNoteKind('call');
                    setDrawerTab('timeline');
                  }}
                  className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-white border rounded-[12px] transition-colors cursor-pointer dark:bg-[#1c1c1e] ${
                    selectedPhoneId === ph.id
                      ? 'border-[#0071e3]/70 ring-1 ring-[#0071e3]/20'
                      : 'border-[#d2d2d7]/70 hover:border-[#86868b] dark:border-[#38383a]/70 dark:hover:border-[#636366]'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span
                      className="font-mono text-[13px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]"
                      dir="ltr"
                    >
                      {ph.number}
                    </span>
                    {ph.role && (
                      <>
                        <span className="text-[#86868b] dark:text-[#8e8e93]" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[12px] font-medium text-[#0066cc] dark:text-[#2997ff]">
                          {ph.role}
                        </span>
                      </>
                    )}
                    {ph.contactPerson && (
                      <>
                        <span className="text-[#86868b] dark:text-[#8e8e93]" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          {ph.contactPerson}
                        </span>
                      </>
                    )}
                    {idx === 0 && (
                      <span className="text-[11px] text-emerald-700 font-medium dark:text-emerald-400">
                        ({t(locale, 'crmPrimaryPhoneBadge')})
                      </span>
                    )}
                  </div>

                  {canWrite && (
                    <div
                      className="flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {idx > 0 && (
                        <button
                          type="button"
                          title={t(locale, 'crmSetPrimaryPhoneBtn')}
                          onClick={() => handleSetPrimaryPhone(ph.id)}
                          className="p-1 text-[#86868b] hover:text-[#0071e3] rounded-full dark:text-[#8e8e93] dark:hover:text-[#2997ff]"
                        >
                          <Star className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {partyPhones.length > 1 && (
                        <button
                          type="button"
                          aria-label={t(locale, 'delete')}
                          onClick={() =>
                            setPendingDelete({
                              kind: 'phone',
                              id: ph.id,
                              label: ph.number,
                            })
                          }
                          className="p-1 text-[#86868b] hover:text-rose-600 rounded-full dark:text-[#8e8e93] dark:hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {addingPhone && canWrite && (
            <form
              onSubmit={handleAddPhoneContact}
              className="p-3 bg-white border border-[#d2d2d7] rounded-[14px] space-y-2.5 dark:bg-[#1c1c1e] dark:border-[#38383a]"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  required
                  dir="ltr"
                  value={newPhoneNumber}
                  onChange={(e) => setNewPhoneNumber(e.target.value)}
                  placeholder={t(locale, 'crmPhoneNumberPh')}
                  className="w-full px-3.5 py-1.5 text-[13px] font-mono bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
                <input
                  required
                  value={newPhoneRole}
                  onChange={(e) => setNewPhoneRole(e.target.value)}
                  placeholder={t(locale, 'crmPhoneRolePh')}
                  className="w-full px-3.5 py-1.5 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <input
                  value={newPhonePerson}
                  onChange={(e) => setNewPhonePerson(e.target.value)}
                  placeholder={t(locale, 'crmPhonePersonPh')}
                  className="flex-1 px-3.5 py-1.5 text-[12.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
                <button
                  type="button"
                  onClick={() => setAddingPhone(false)}
                  className="px-3 py-1.5 text-[12px] text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-[12px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] whitespace-nowrap"
                >
                  {t(locale, 'save')}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Quick Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {canWrite && party.roles.includes('lead') && (
            <button
              type="button"
              onClick={() => convertLeadToCustomer(party.id)}
              className="px-3.5 py-1.5 text-[12.5px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] whitespace-nowrap transition-colors"
            >
              {t(locale, 'convertToCustomer')}
            </button>
          )}
          {canWrite && (
            <button
              type="button"
              onClick={() => onCreateDealForParty(party.id)}
              className="inline-flex items-center gap-1 px-3.5 py-1.5 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full whitespace-nowrap transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
            >
              <Plus className="h-3.5 w-3.5 text-[#0071e3] dark:text-[#2997ff]" />
              <span>{t(locale, 'newDeal')}</span>
            </button>
          )}
          {onQuickCreateForParty && canWriteSales && isModuleEnabled('sales') && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onQuickCreateForParty('order', party.id);
              }}
              className="inline-flex items-center gap-1 px-3.5 py-1.5 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full whitespace-nowrap transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
            >
              <ShoppingBag className="h-3.5 w-3.5 text-[#0071e3] dark:text-[#2997ff]" />
              <span>{locale === 'fa' ? '+ سفارش' : '+ Order'}</span>
            </button>
          )}
          {onQuickCreateForParty && canWriteSales && isModuleEnabled('finance') && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onQuickCreateForParty('quote', party.id);
              }}
              className="inline-flex items-center gap-1 px-3.5 py-1.5 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full whitespace-nowrap transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
            >
              <FileText className="h-3.5 w-3.5 text-[#0071e3] dark:text-[#2997ff]" />
              <span>{locale === 'fa' ? '+ پیش‌فاکتور' : '+ Quote'}</span>
            </button>
          )}
          {onQuickCreateForParty && canWriteContracts && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onQuickCreateForParty('contract', party.id);
              }}
              className="inline-flex items-center gap-1 px-3.5 py-1.5 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full whitespace-nowrap transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
            >
              <FileSignature className="h-3.5 w-3.5 text-[#0071e3] dark:text-[#2997ff]" />
              <span>{locale === 'fa' ? '+ قرارداد' : '+ Contract'}</span>
            </button>
          )}
          {authToken && canWrite && (
            <button
              type="button"
              disabled={portalBusy}
              onClick={() => void handleCopyPortalLink()}
              className="inline-flex items-center gap-1 px-3.5 py-1.5 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] disabled:opacity-60 rounded-full whitespace-nowrap transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
            >
              <Link2 className="h-3.5 w-3.5 text-[#0071e3] dark:text-[#2997ff]" />
              <span>
                {portalCopied
                  ? locale === 'fa'
                    ? 'لینک پورتال کپی شد'
                    : 'Portal Link Copied'
                  : locale === 'fa'
                    ? 'لینک پورتال'
                    : 'Portal Link'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setStatementOpen(true)}
            className="inline-flex items-center gap-1 px-3.5 py-1.5 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full whitespace-nowrap transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
          >
            <Printer className="h-3.5 w-3.5 text-[#0071e3] dark:text-[#2997ff]" />
            <span>{locale === 'fa' ? 'صورت‌حساب' : 'Statement'}</span>
          </button>
        </div>

        {/* 360 Key Metrics + Editable Lead Score, Source, Owner & Preferred Currency */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5 p-4 bg-[#f5f5f7] rounded-[14px] dark:bg-[#2c2c2e]">
          <div>
            <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
              {t(locale, 'ltv')}
            </div>
            <div className="font-display text-[17px] font-semibold text-[#1d1d1f] tabular-nums mt-0.5 dark:text-[#f5f5f7]">
              {formatMoney(party.lifetimeValueUsd, currency, locale)}
            </div>
            <div className="text-[10.5px] text-[#6e6e73] tabular-nums mt-0.5 dark:text-[#a1a1a6]">
              {manualLtvUsd > 0
                ? locale === 'fa'
                  ? `خریدهای ثبت‌شده: ${formatMoney(systemLtvUsd, currency, locale)} · سابقه قبلی: ${formatMoney(manualLtvUsd, currency, locale)}`
                  : `Purchases: ${formatMoney(systemLtvUsd, currency, locale)} · Historical: ${formatMoney(manualLtvUsd, currency, locale)}`
                : locale === 'fa'
                  ? 'محاسبه خودکار از خریدها و پرداخت‌ها'
                  : 'Auto-calculated from purchases & payments'}
            </div>
          </div>

          <div>
            <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
              {locale === 'fa' ? 'ارزش فرصت‌های باز' : 'Open Pipeline'}
            </div>
            <div className="font-display text-[17px] font-semibold text-[#0066cc] tabular-nums mt-0.5 dark:text-[#2997ff]">
              {formatMoney(openPipelineUsd, currency, locale)}
            </div>
            <div className="text-[10.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
              {locale === 'fa' ? 'فرصت‌های جاری در قیف' : 'Active deals in pipeline'}
            </div>
          </div>

          <div>
            <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
              {t(locale, 'leadScore')}
            </div>
            {canWrite ? (
              <select
                aria-label={t(locale, 'leadScore')}
                value={party.leadScore}
                onChange={(e) =>
                  updatePartyProfile(party.id, {
                    leadScore: Number(e.target.value),
                  })
                }
                className="mt-0.5 text-[14px] font-semibold text-[#1d1d1f] bg-transparent border-b border-[#d2d2d7] focus:outline-none focus:border-[#0071e3] tabular-nums dark:text-[#f5f5f7] dark:border-[#38383a]"
              >
                {[20, 35, 50, 65, 75, 85, 92, 100].map((sc) => (
                  <option key={sc} value={sc}>
                    {sc} / 100
                  </option>
                ))}
                {![20, 35, 50, 65, 75, 85, 92, 100].includes(party.leadScore) && (
                  <option value={party.leadScore}>{party.leadScore} / 100</option>
                )}
              </select>
            ) : (
              <div className="text-[15px] font-semibold text-[#1d1d1f] tabular-nums mt-0.5 dark:text-[#f5f5f7]">
                {party.leadScore} / 100
              </div>
            )}
          </div>

          <div>
            <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
              {t(locale, 'acquisitionSource')}
            </div>
            {canWrite ? (
              <select
                aria-label={t(locale, 'acquisitionSource')}
                value={party.source}
                onChange={(e) =>
                  updatePartyProfile(party.id, {
                    source: e.target.value as PartySource,
                  })
                }
                className="mt-0.5 text-[13px] font-medium text-[#1d1d1f] bg-transparent border-b border-[#d2d2d7] focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:border-[#38383a]"
              >
                {PARTY_SOURCES.map((src) => (
                  <option key={src} value={src}>
                    {tPartySource(locale, src)}
                  </option>
                ))}
              </select>
            ) : (
              <div className="text-[13.5px] font-medium text-[#1d1d1f] mt-0.5 dark:text-[#f5f5f7]">
                {tPartySource(locale, party.source)}
              </div>
            )}
          </div>

          <div>
            <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
              {locale === 'fa' ? 'مسئول پرونده' : 'Record Owner'}
            </div>
            {canManageOwners && canWrite ? (
              <select
                aria-label={locale === 'fa' ? 'مسئول پرونده' : 'Record Owner'}
                value={party.ownerUserId ?? ''}
                onChange={(e) =>
                  updatePartyProfile(party.id, {
                    ownerUserId: e.target.value || null,
                  })
                }
                className="mt-0.5 max-w-full text-[13px] font-medium text-[#1d1d1f] bg-transparent border-b border-[#d2d2d7] focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:border-[#38383a]"
              >
                <option value="">
                  {locale === 'fa' ? 'بدون مسئول' : 'Unassigned'}
                </option>
                {teamOwners.map((owner) => (
                  <option key={owner.userId} value={owner.userId}>
                    {owner.fullName}
                  </option>
                ))}
              </select>
            ) : (
              <div className="text-[13px] font-medium text-[#1d1d1f] mt-0.5 truncate dark:text-[#f5f5f7]">
                {party.ownerDisplayName ||
                  (locale === 'fa' ? 'تعیین نشده' : 'Unassigned')}
              </div>
            )}
          </div>

          <div>
            <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
              {locale === 'fa' ? 'ارز فاکتور' : 'Billing Currency'}
            </div>
            {canWrite ? (
              <select
                aria-label={locale === 'fa' ? 'ارز فاکتور' : 'Billing Currency'}
                value={party.preferredCurrency ?? ''}
                onChange={(e) =>
                  updatePartyProfile(party.id, {
                    preferredCurrency: e.target.value
                      ? (e.target.value as CurrencyCode)
                      : null,
                  })
                }
                className="mt-0.5 text-[13px] font-medium text-[#1d1d1f] bg-transparent border-b border-[#d2d2d7] focus:outline-none focus:border-[#0071e3] font-mono dark:text-[#f5f5f7] dark:border-[#38383a]"
              >
                <option value="">
                  {locale === 'fa' ? `پیش‌فرض (${currency})` : `Default (${currency})`}
                </option>
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code}
                  </option>
                ))}
              </select>
            ) : (
              <div className="text-[13.5px] font-medium font-mono text-[#1d1d1f] mt-0.5 dark:text-[#f5f5f7]">
                {party.preferredCurrency ?? currency}
              </div>
            )}
          </div>

          <div>
            <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
              {t(locale, 'nextFollowUp')}
            </div>
            <div className="text-[13px] font-medium text-[#1d1d1f] tabular-nums mt-0.5 dark:text-[#f5f5f7]">
              {party.nextFollowUpAt
                ? formatDate(party.nextFollowUpAt, calendar, locale)
                : '—'}
            </div>
          </div>
        </div>

        {/* International Tax & VAT Profile (EU VAT / UAE TRN / KSA ZATCA / Reverse Charge) */}
        <div className="p-4 bg-[#f5f5f7] rounded-[14px] space-y-3 dark:bg-[#2c2c2e]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[12.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {locale === 'fa'
                ? 'پروفایل مالیاتی بین‌المللی (VAT / TRN / Reverse Charge)'
                : 'International Tax & VAT Profile'}
            </div>
            <div
              className={`text-[11.5px] font-medium ${
                taxPreview.treatment === 'standard'
                  ? 'text-[#6e6e73] dark:text-[#a1a1a6]'
                  : 'text-[#0066cc] dark:text-[#2997ff]'
              }`}
            >
              {getTaxTreatmentLabel(taxPreview.treatment, locale)}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                {locale === 'fa' ? 'کشور مالیاتی' : 'Tax Country'}
              </label>
              {canWrite ? (
                <select
                  aria-label={locale === 'fa' ? 'کشور مالیاتی' : 'Tax Country'}
                  value={party.taxCountryCode ?? ''}
                  onChange={(e) =>
                    updatePartyProfile(party.id, {
                      taxCountryCode: e.target.value || null,
                    })
                  }
                  className="w-full px-3 py-1.5 text-[12.5px] bg-white border border-[#d2d2d7] rounded-[10px] text-[#1d1d1f] focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
                >
                  <option value="">
                    {locale === 'fa' ? 'پیش‌فرض سازمان' : 'Workspace Default'}
                  </option>
                  {COUNTRY_PROFILES.map((cp) => (
                    <option key={cp.code} value={cp.code}>
                      {cp.code} — {locale === 'fa' ? cp.nameFa : cp.nameEn}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="text-[13px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {party.taxCountryCode || state.config.countryCode}
                </div>
              )}
            </div>

            <div>
              <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                {locale === 'fa' ? 'شناسه مالیاتی / VAT / TRN' : 'VAT / TRN / EIN ID'}
              </label>
              {canWrite ? (
                <input
                  type="text"
                  dir="ltr"
                  value={taxIdDraft}
                  onChange={(e) => setTaxIdDraft(e.target.value)}
                  onBlur={commitTaxId}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitTaxId();
                    }
                  }}
                  placeholder="DE123456789"
                  className={`w-full px-3 py-1.5 text-[12.5px] font-mono bg-white border rounded-[10px] text-[#1d1d1f] focus:outline-none dark:bg-[#1c1c1e] dark:text-[#f5f5f7] ${
                    taxIdDraft.trim() && !taxIdValidation.valid
                      ? 'border-amber-500 focus:border-amber-600'
                      : 'border-[#d2d2d7] focus:border-[#0071e3] dark:border-[#38383a]'
                  }`}
                />
              ) : (
                <div className="text-[13px] font-mono font-medium text-[#1d1d1f] dark:text-[#f5f5f7]" dir="ltr">
                  {party.taxId || '—'}
                </div>
              )}
            </div>

            <div>
              <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                {locale === 'fa' ? 'قانون مالیات فاکتور' : 'Tax Rule'}
              </label>
              {canWrite ? (
                <select
                  aria-label={locale === 'fa' ? 'قانون مالیات فاکتور' : 'Tax Rule'}
                  value={party.taxExemptReason ?? 'none'}
                  onChange={(e) =>
                    updatePartyProfile(party.id, {
                      taxExemptReason: e.target.value as TaxExemptReason,
                    })
                  }
                  className="w-full px-3 py-1.5 text-[12.5px] bg-white border border-[#d2d2d7] rounded-[10px] text-[#1d1d1f] focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
                >
                  <option value="none">
                    {locale === 'fa'
                      ? 'خودکار (استاندارد / Reverse Charge اروپا)'
                      : 'Auto (Standard / EU Reverse Charge)'}
                  </option>
                  <option value="eu_reverse_charge">
                    {locale === 'fa'
                      ? 'مالیات معکوس اروپا (۰٪)'
                      : 'EU Reverse Charge (0%)'}
                  </option>
                  <option value="export_zero_rated">
                    {locale === 'fa'
                      ? 'صادرات با نرخ صفر (۰٪)'
                      : 'Zero-Rated Export (0%)'}
                  </option>
                  <option value="tax_exempt_org">
                    {locale === 'fa'
                      ? 'معاف از مالیات (۰٪)'
                      : 'Tax-Exempt Organization (0%)'}
                  </option>
                </select>
              ) : (
                <div className="text-[13px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {getTaxTreatmentLabel(taxPreview.treatment, locale)}
                </div>
              )}
            </div>
          </div>

          {taxIdDraft.trim() && !taxIdValidation.valid && (
            <div className="text-[11.5px] text-amber-700 dark:text-amber-400">
              {locale === 'fa'
                ? taxIdValidation.expectedHintFa
                : taxIdValidation.expectedHintEn}
            </div>
          )}
        </div>

        {/* Drawer Segmented Tabs */}
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#e8e8ed]/80 rounded-full dark:bg-[#3a3a3c]/80">
          {(
            [
              ['timeline', `${t(locale, 'drawerTabTimeline')} (${unifiedTimeline.length})`],
              [
                'tasks',
                `${locale === 'fa' ? 'پیگیری‌ها و وظایف' : 'Tasks'} (${openPartyTasksCount})`,
              ],
              ['deals', `${t(locale, 'drawerTabDeals')} (${linkedDeals.length})`],
              [
                'ops',
                `${locale === 'fa' ? 'مسیر و مالی' : 'Lifecycle'} (${linkedOrders.length + linkedContracts.length + linkedProjects.length + linkedInvoices.length})`,
              ],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setDrawerTab(key)}
              className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded-full transition-all whitespace-nowrap ${
                drawerTab === key
                  ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                  : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Tab: Tasks & Follow-ups for this Customer */}
        {drawerTab === 'tasks' && (
          <div className="space-y-4">
            {canWrite && (
              <form
                onSubmit={handleCreatePartyTask}
                className="p-4 bg-[#f5f5f7] rounded-[14px] space-y-3 dark:bg-[#2c2c2e]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[12.5px] font-semibold text-[#1d1d1f] flex items-center gap-1.5 dark:text-[#f5f5f7]">
                    <Repeat className="h-3.5 w-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                    <span>
                      {locale === 'fa'
                        ? 'ثبت وظیفه یا تاریخ پیگیری بعدی'
                        : 'Schedule Follow-up or Task'}
                    </span>
                  </div>
                  <select
                    value={newTaskType}
                    onChange={(e) =>
                      setNewTaskType(e.target.value as WorkspaceTaskType)
                    }
                    className="px-3 py-1 text-[12px] bg-white border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
                  >
                    <option value="followup">
                      {locale === 'fa' ? 'پیگیری' : 'Follow-up'}
                    </option>
                    <option value="call">
                      {locale === 'fa' ? 'تماس تلفنی' : 'Call'}
                    </option>
                    <option value="meeting">
                      {locale === 'fa' ? 'جلسه' : 'Meeting'}
                    </option>
                    <option value="email">
                      {locale === 'fa' ? 'ایمیل / پیام' : 'Message'}
                    </option>
                    <option value="todo">
                      {locale === 'fa' ? 'وظیفه' : 'Task'}
                    </option>
                  </select>
                </div>

                <input
                  type="text"
                  required
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder={
                    locale === 'fa'
                      ? 'مثلاً: تماس برای بررسی نهایی پیش‌فاکتور...'
                      : 'e.g. Call to follow up on proposal...'
                  }
                  className="w-full px-3.5 py-2 text-[13px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="w-44">
                      <DatePicker
                        value={newTaskDue}
                        onChange={setNewTaskDue}
                        className="w-full px-3 py-1 text-[12px] bg-white border border-[#d2d2d7] rounded-full tabular-nums dark:bg-[#1c1c1e] dark:border-[#38383a]"
                      />
                    </div>
                    {[
                      { label: locale === 'fa' ? 'فردا' : 'Tomorrow', d: 1 },
                      { label: locale === 'fa' ? '۳ روز بعد' : '+3d', d: 3 },
                      { label: locale === 'fa' ? 'هفته بعد' : '+7d', d: 7 },
                    ].map((chip) => (
                      <button
                        key={chip.d}
                        type="button"
                        onClick={() => setNewTaskDue(addDays(chip.d))}
                        className="px-2.5 py-1 text-[11px] font-medium text-[#424245] bg-white border border-[#d2d2d7]/70 hover:border-[#0071e3] rounded-full dark:text-[#d1d1d6] dark:bg-[#1c1c1e] dark:border-[#38383a]/70"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="submit"
                    disabled={savingTask || !newTaskTitle.trim()}
                    className="px-4 py-1.5 text-[12.5px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-60 rounded-full"
                  >
                    {savingTask
                      ? t(locale, 'savingEllipsis')
                      : locale === 'fa'
                        ? 'ثبت پیگیری'
                        : 'Schedule'}
                  </button>
                </div>
              </form>
            )}

            {partyTasks.length === 0 ? (
              <div className="py-6 text-center text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {locale === 'fa'
                  ? 'هنوز هیچ پیگیری یا وظیفه‌ای برای این طرف حساب ثبت نشده است.'
                  : 'No follow-ups or tasks scheduled for this party yet.'}
              </div>
            ) : (
              <div className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                {partyTasks.map((wt) => {
                  const isOverdue = Boolean(
                    wt.status !== 'done' &&
                      wt.dueAt &&
                      wt.dueAt.slice(0, 10) < todayIso,
                  );
                  return (
                    <div
                      key={wt.id}
                      className="py-3 flex items-start justify-between gap-3"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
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
                        <div className="min-w-0">
                          <div
                            className={`text-[13.5px] font-medium ${
                              wt.status === 'done'
                                ? 'line-through text-[#86868b] dark:text-[#8e8e93]'
                                : 'text-[#1d1d1f] dark:text-[#f5f5f7]'
                            }`}
                          >
                            {wt.title}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                            {wt.dueAt && (
                              <span
                                className={
                                  isOverdue ? 'text-rose-600 font-medium dark:text-rose-400' : ''
                                }
                              >
                                {isOverdue
                                  ? `${locale === 'fa' ? 'معوق · ' : 'Overdue · '}`
                                  : ''}
                                {formatDate(wt.dueAt, calendar, locale)}
                              </span>
                            )}
                            {wt.assigneeName && <span>· {wt.assigneeName}</span>}
                          </div>
                        </div>
                      </div>

                      {canWrite && (
                        <div className="flex items-center gap-1 shrink-0">
                          {wt.status !== 'done' && (
                            <button
                              type="button"
                              onClick={() =>
                                void completeWorkspaceTask(wt.id, {
                                  nextFollowUpDueAt: addDays(3),
                                })
                              }
                              title={
                                locale === 'fa'
                                  ? 'تکمیل و ثبت پیگیری بعدی برای ۳ روز دیگر'
                                  : 'Complete & schedule next in 3 days'
                              }
                              className="px-2.5 py-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-full whitespace-nowrap dark:text-emerald-400 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25"
                            >
                              {locale === 'fa' ? 'تکمیل + ۳ روز بعد' : 'Done + 3d'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setPendingDelete({
                                kind: 'task',
                                id: wt.id,
                                label: wt.title,
                              })
                            }
                            className="p-1 text-[#86868b] hover:text-rose-600 dark:text-[#8e8e93] dark:hover:text-rose-300"
                            aria-label={t(locale, 'delete')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab 1: Interaction Notes Composer + Unified Timeline */}
        {drawerTab === 'timeline' && (
          <div className="space-y-5">
            {canWrite && (
              <form
                onSubmit={handleAddNote}
                className="p-4 bg-[#f5f5f7] rounded-[14px] space-y-3 dark:bg-[#2c2c2e]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[12.5px] font-semibold text-[#1d1d1f] flex items-center gap-1.5 dark:text-[#f5f5f7]">
                    <MessageSquare className="h-3.5 w-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                    <span>{t(locale, 'logInteraction')}</span>
                  </div>
                  <select
                    value={noteKind}
                    onChange={(e) => setNoteKind(e.target.value as PartyNoteKind)}
                    className="px-3 py-1 text-[12px] bg-white border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:outline-none focus:border-[#0071e3] transition-colors dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
                  >
                    {NOTE_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {tNoteKind(locale, k)}
                      </option>
                    ))}
                  </select>
                </div>

                {partyPhones.length > 0 && (
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <label className="text-[12px] font-medium text-[#6e6e73] inline-flex items-center gap-1 shrink-0 dark:text-[#a1a1a6]">
                      <Phone className="h-3.5 w-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                      <span>{t(locale, 'crmCalledPhoneLabel')}:</span>
                    </label>
                    <select
                      value={selectedPhoneId}
                      onChange={(e) => setSelectedPhoneId(e.target.value)}
                      className="flex-1 px-3.5 py-1.5 text-[12.5px] bg-white border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:outline-none focus:border-[#0071e3] transition-colors dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
                    >
                      <option value="">{t(locale, 'crmSelectCalledPhone')}</option>
                      {partyPhones.map((ph) => (
                        <option key={ph.id} value={ph.id}>
                          {ph.number}
                          {ph.role ? ` — ${ph.role}` : ''}
                          {ph.contactPerson ? ` (${ph.contactPerson})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <textarea
                  required
                  rows={2}
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  placeholder={t(locale, 'notePlaceholder')}
                  className="w-full px-4 py-2.5 text-[13px] bg-white text-[#1d1d1f] border border-[#d2d2d7] rounded-[18px] focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:bg-[#1c1c1e] dark:text-[#f5f5f7] dark:border-[#38383a]"
                />

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-2 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    <Calendar className="h-3.5 w-3.5 shrink-0" />
                    <span className="whitespace-nowrap">{t(locale, 'nextFollowUp')}:</span>
                    <div className="w-48">
                      <DatePicker
                        value={followUpDate}
                        onChange={setFollowUpDate}
                        className="w-full px-3 py-1 text-[12px] bg-white border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:outline-none focus:border-[#0071e3] transition-colors dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={savingNote}
                    className="px-4 py-1.5 text-[12.5px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60 whitespace-nowrap"
                  >
                    {savingNote
                      ? t(locale, 'savingEllipsis')
                      : t(locale, 'save')}
                  </button>
                </div>
              </form>
            )}

            <div className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
              {unifiedTimeline.length === 0 ? (
                <div className="py-6 text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  {t(locale, 'noResults')}
                </div>
              ) : (
                unifiedTimeline.map((item) => (
                  <div key={item.id} className="py-3.5 space-y-1">
                    {item.type === 'note' ? (
                      <>
                        <div className="flex items-center justify-between gap-2 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                              {tNoteKind(locale, item.kind)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{item.author}</span>
                            {item.phoneNumber && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 text-[#0066cc] font-medium dark:text-[#2997ff]">
                                  <Phone className="h-3 w-3" />
                                  <span>{t(locale, 'crmCalledNumberPrefix')}</span>
                                  <span className="font-mono" dir="ltr">
                                    {item.phoneNumber}
                                  </span>
                                  {item.phoneRole && (
                                    <span className="text-[#6e6e73] dark:text-[#a1a1a6]">
                                      ({item.phoneRole})
                                    </span>
                                  )}
                                </span>
                              </>
                            )}
                          </span>
                          <span className="tabular-nums whitespace-nowrap">
                            {formatDate(item.createdAt, calendar, locale, true)}
                          </span>
                        </div>
                        <p className="text-[13.5px] text-[#1d1d1f] leading-relaxed dark:text-[#f5f5f7]">
                          {item.content}
                        </p>
                        {item.followUpAt && (
                          <div className="text-[11.5px] text-[#0066cc] tabular-nums dark:text-[#2997ff]">
                            {t(locale, 'nextFollowUp')}:{' '}
                            {formatDate(item.followUpAt, calendar, locale)}
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        <div className="flex items-center justify-between gap-2 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          <span className="font-mono text-[#0066cc] dark:text-[#2997ff]">
                            {item.eventName}
                          </span>
                          <span className="tabular-nums whitespace-nowrap">
                            {formatDate(item.createdAt, calendar, locale, true)}
                          </span>
                        </div>
                        <p className="text-[13px] text-[#424245] dark:text-[#d1d1d6]">
                          {item.summary}
                        </p>
                      </>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Tab 2: Linked Deals */}
        {drawerTab === 'deals' && (
          <div className="space-y-3">
            {linkedDeals.length === 0 ? (
              <div className="p-6 text-center bg-[#f5f5f7] rounded-[14px] space-y-2.5 dark:bg-[#2c2c2e]">
                <p className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  {t(locale, 'noDealsForParty')}
                </p>
                {canWrite && (
                  <button
                    type="button"
                    onClick={() => onCreateDealForParty(party.id)}
                    className="px-4 py-1.5 text-[12.5px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed]"
                  >
                    {t(locale, 'newDeal')}
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-[#f5f5f7] border border-[#d2d2d7]/70 rounded-[14px] dark:divide-[#2c2c2e] dark:border-[#38383a]/70">
                {linkedDeals.map((d) => (
                  <div key={d.id} className="px-4 py-3.5 space-y-1">
                    <div className="flex items-start justify-between gap-3">
                      <div className="font-medium text-[13.5px] text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {pickText(d.title, locale)}
                      </div>
                      <div className="text-[13.5px] font-semibold text-[#1d1d1f] tabular-nums whitespace-nowrap dark:text-[#f5f5f7]">
                        {formatMoney(d.valueUsd, currency, locale)}
                      </div>
                    </div>
                    <div className="text-[12px] text-[#6e6e73] flex flex-wrap items-center gap-2 tabular-nums dark:text-[#a1a1a6]">
                      <span className="font-mono">{d.code}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          d.stage === 'won'
                            ? 'text-emerald-700 font-medium dark:text-emerald-400'
                            : d.stage === 'lost'
                              ? 'text-rose-700 font-medium dark:text-rose-400'
                              : 'text-[#0066cc] font-medium dark:text-[#2997ff]'
                        }
                      >
                        {t(locale, STAGE_LABEL_KEYS[d.stage])}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{d.probability}%</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {formatDate(d.expectedCloseAt, calendar, locale)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Continuous Lifecycle Chain (Sales -> Contract -> Project -> Finance) */}
        {drawerTab === 'ops' && (
          <div className="space-y-5">
            {/* Lifecycle Chain Summary Strip */}
            <div className="rounded-[16px] bg-[#f5f5f7] p-4 space-y-3 dark:bg-[#2c2c2e]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[12px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {locale === 'fa'
                    ? 'زنجیره پیوسته فروش ← قرارداد ← پروژه ← مالی'
                    : 'Lifecycle: Sales → Contract → Project → Finance'}
                </div>
                <button
                  type="button"
                  onClick={() => setStatementOpen(true)}
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-[#0066cc] hover:underline whitespace-nowrap dark:text-[#2997ff]"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>
                    {locale === 'fa' ? 'چاپ صورت‌حساب' : 'Print Statement'}
                  </span>
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-[12px] bg-white px-3 py-2.5 border border-[#d2d2d7]/50 dark:bg-[#1c1c1e] dark:border-[#38383a]/50">
                  <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    {locale === 'fa' ? '۱. فروش و سفارش' : '1. Sales & Orders'}
                  </div>
                  <div className="text-[14px] font-semibold text-[#1d1d1f] tabular-nums mt-0.5 dark:text-[#f5f5f7]">
                    {linkedDeals.length} · {linkedOrders.length}
                  </div>
                </div>
                <div className="rounded-[12px] bg-white px-3 py-2.5 border border-[#d2d2d7]/50 dark:bg-[#1c1c1e] dark:border-[#38383a]/50">
                  <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    {locale === 'fa' ? '۲. قراردادها' : '2. Contracts'}
                  </div>
                  <div className="text-[14px] font-semibold text-[#1d1d1f] tabular-nums mt-0.5 dark:text-[#f5f5f7]">
                    {linkedContracts.length}
                  </div>
                </div>
                <div className="rounded-[12px] bg-white px-3 py-2.5 border border-[#d2d2d7]/50 dark:bg-[#1c1c1e] dark:border-[#38383a]/50">
                  <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    {locale === 'fa' ? '۳. پروژه و ساعت‌کار' : '3. Projects'}
                  </div>
                  <div className="text-[14px] font-semibold text-[#1d1d1f] tabular-nums mt-0.5 dark:text-[#f5f5f7]">
                    {linkedProjects.length}
                    {partyFinancialSummary.loggedHours > 0
                      ? ` · ${partyFinancialSummary.loggedHours}h`
                      : ''}
                  </div>
                </div>
                <div className="rounded-[12px] bg-white px-3 py-2.5 border border-[#d2d2d7]/50 dark:bg-[#1c1c1e] dark:border-[#38383a]/50">
                  <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    {locale === 'fa' ? '۴. مانده مالی' : '4. Open Balance'}
                  </div>
                  <div
                    className={`text-[13.5px] font-semibold tabular-nums mt-0.5 ${
                      partyFinancialSummary.openBalanceUsd > 0
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {formatMoney(
                      partyFinancialSummary.openBalanceUsd,
                      currency,
                      locale,
                    )}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-[#6e6e73] tabular-nums pt-1 border-t border-[#d2d2d7]/40 dark:text-[#a1a1a6] dark:border-[#38383a]/40">
                <span>
                  {locale === 'fa' ? 'جمع فاکتورها:' : 'Billed:'}{' '}
                  <strong className="text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {formatMoney(
                      partyFinancialSummary.totalBilledUsd,
                      currency,
                      locale,
                    )}
                  </strong>
                </span>
                <span>
                  {locale === 'fa' ? 'وصول‌شده:' : 'Paid:'}{' '}
                  <strong className="text-emerald-700 dark:text-emerald-400">
                    {formatMoney(
                      partyFinancialSummary.totalPaidUsd,
                      currency,
                      locale,
                    )}
                  </strong>
                </span>
                {partyFinancialSummary.checkPayments.length > 0 && (
                  <span>
                    {locale === 'fa' ? 'چک‌های ثبت‌شده:' : 'Checks:'}{' '}
                    <strong className="text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {partyFinancialSummary.checkPayments.length}
                    </strong>
                  </span>
                )}
              </div>
            </div>

            {/* Stage 1: Sales Orders */}
            <div className="space-y-2">
              <h3 className="text-[12.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {locale === 'fa' ? '۱. سفارش‌های فروش' : '1. Sales Orders'} (
                {linkedOrders.length})
              </h3>
              <div className="divide-y divide-[#f5f5f7] border border-[#d2d2d7]/70 rounded-[14px] overflow-hidden dark:divide-[#2c2c2e] dark:border-[#38383a]/70">
                {linkedOrders.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => {
                      if (onOpenRecord) {
                        onClose();
                        onOpenRecord('sales', o.id);
                      }
                    }}
                    className="w-full text-start px-4 py-3 flex items-center justify-between text-[13px] gap-2 hover:bg-[#f5f5f7]/70 transition-colors dark:hover:bg-[#2c2c2e]/70"
                  >
                    <div className="min-w-0 flex items-center gap-1.5">
                      <span className="font-mono font-medium text-[#0066cc] dark:text-[#2997ff]">
                        {o.number}
                      </span>
                      <span className="text-[11.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                        {formatDate(o.createdAt, calendar, locale)}
                      </span>
                      {o.fulfilledAt && (
                        <span className="text-[10.5px] text-emerald-700 font-medium dark:text-emerald-400">
                          · {locale === 'fa' ? 'ارسال‌شده' : 'Dispatched'}
                        </span>
                      )}
                    </div>
                    <span className="text-[#6e6e73] shrink-0 inline-flex items-center gap-1.5 dark:text-[#a1a1a6]">
                      <span>
                        {t(locale, o.status)} ·{' '}
                        <span className="tabular-nums text-[#1d1d1f] font-semibold dark:text-[#f5f5f7]">
                          {formatMoney(o.totalUsd, currency, locale)}
                        </span>
                      </span>
                      {onOpenRecord && <ExternalLink className="w-3 h-3 text-[#86868b] dark:text-[#8e8e93]" />}
                    </span>
                  </button>
                ))}
                {linkedOrders.length === 0 && (
                  <div className="px-4 py-3.5 text-[12.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    {t(locale, 'noResults')}
                  </div>
                )}
              </div>
            </div>

            {/* Stage 2: Contracts */}
            <div className="space-y-2">
              <h3 className="text-[12.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {locale === 'fa' ? '۲. قراردادها' : '2. Contracts'} (
                {linkedContracts.length})
              </h3>
              <div className="divide-y divide-[#f5f5f7] border border-[#d2d2d7]/70 rounded-[14px] overflow-hidden dark:divide-[#2c2c2e] dark:border-[#38383a]/70">
                {linkedContracts.map((c) => {
                  const paidMs = c.milestones.filter((m) => m.status === 'paid').length;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        if (onOpenRecord) {
                          onClose();
                          onOpenRecord('contracts', c.id);
                        }
                      }}
                      className="w-full text-start px-4 py-3 flex items-center justify-between text-[13px] gap-3 hover:bg-[#f5f5f7]/70 transition-colors dark:hover:bg-[#2c2c2e]/70"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                          <span className="font-mono text-[12px] text-[#0066cc] me-1.5 dark:text-[#2997ff]">
                            {c.number}
                          </span>
                          {c.title}
                        </div>
                        <div className="text-[11.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                          {c.status}
                          {c.milestones.length > 0
                            ? ` · ${paidMs}/${c.milestones.length} ${locale === 'fa' ? 'قسط/مرحله' : 'milestones'}`
                            : ''}
                        </div>
                      </div>
                      <span className="tabular-nums text-[#1d1d1f] font-semibold shrink-0 inline-flex items-center gap-1.5 dark:text-[#f5f5f7]">
                        <span>{formatMoney(c.totalUsd, currency, locale)}</span>
                        {onOpenRecord && <ExternalLink className="w-3 h-3 text-[#86868b] dark:text-[#8e8e93]" />}
                      </span>
                    </button>
                  );
                })}
                {linkedContracts.length === 0 && (
                  <div className="px-4 py-3.5 text-[12.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    {t(locale, 'noResults')}
                  </div>
                )}
              </div>
            </div>

            {/* Stage 3: Projects */}
            <div className="space-y-2">
              <h3 className="text-[12.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {locale === 'fa' ? '۳. پروژه‌ها و اجرا' : '3. Projects & Delivery'} (
                {linkedProjects.length})
              </h3>
              <div className="divide-y divide-[#f5f5f7] border border-[#d2d2d7]/70 rounded-[14px] overflow-hidden dark:divide-[#2c2c2e] dark:border-[#38383a]/70">
                {linkedProjects.map((p) => {
                  const doneCount = p.tasks.filter((tk) => tk.status === 'done').length;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        if (onOpenRecord) {
                          onClose();
                          onOpenRecord('projects', p.id);
                        }
                      }}
                      className="w-full text-start px-4 py-3 flex items-center justify-between text-[13px] gap-3 hover:bg-[#f5f5f7]/70 transition-colors dark:hover:bg-[#2c2c2e]/70"
                    >
                      <div className="min-w-0">
                        <div className="text-[#1d1d1f] font-medium truncate dark:text-[#f5f5f7]">
                          <span className="font-mono text-[12px] text-[#0066cc] me-1.5 dark:text-[#2997ff]">
                            {p.code}
                          </span>
                          {pickText(p.title, locale)}
                        </div>
                        <div className="text-[11.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                          {doneCount}/{p.tasks.length}{' '}
                          {locale === 'fa' ? 'وظیفه تکمیل‌شده' : 'tasks done'}
                        </div>
                      </div>
                      <span className="text-[#6e6e73] shrink-0 text-[12px] inline-flex items-center gap-1.5 dark:text-[#a1a1a6]">
                        <span>{t(locale, p.status)}</span>
                        {onOpenRecord && <ExternalLink className="w-3 h-3 text-[#86868b] dark:text-[#8e8e93]" />}
                      </span>
                    </button>
                  );
                })}
                {linkedProjects.length === 0 && (
                  <div className="px-4 py-3.5 text-[12.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    {t(locale, 'noResults')}
                  </div>
                )}
              </div>
            </div>

            {/* Stage 4: Invoices, Payments & Checks */}
            <div className="space-y-2">
              <h3 className="text-[12.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {locale === 'fa'
                  ? '۴. فاکتورها، پرداخت‌ها و چک‌ها'
                  : '4. Invoices, Payments & Cheques'}{' '}
                ({linkedInvoices.length})
              </h3>
              <div className="divide-y divide-[#f5f5f7] border border-[#d2d2d7]/70 rounded-[14px] overflow-hidden dark:divide-[#2c2c2e] dark:border-[#38383a]/70">
                {linkedInvoices.map((inv) => {
                  const rem = Math.max(
                    0,
                    Number((inv.totalUsd - (inv.creditedUsd ?? 0) - inv.paidUsd).toFixed(2)),
                  );
                  return (
                    <button
                      key={inv.id}
                      type="button"
                      onClick={() => {
                        if (onOpenRecord) {
                          onClose();
                          onOpenRecord('finance', inv.id, 'invoices');
                        }
                      }}
                      className="w-full text-start px-4 py-3 flex items-center justify-between text-[13px] gap-3 hover:bg-[#f5f5f7]/70 transition-colors dark:hover:bg-[#2c2c2e]/70"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-medium text-[#0066cc] dark:text-[#2997ff]">
                          {inv.number}
                        </div>
                        <div className="text-[11.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                          {formatDate(inv.issuedAt, calendar, locale)}
                          {inv.payments.length > 0
                            ? ` · ${inv.payments.length} ${locale === 'fa' ? 'پرداخت' : 'payments'}`
                            : ''}
                        </div>
                      </div>
                      <div className="text-end shrink-0 flex items-center gap-2">
                        <div>
                          <div className="tabular-nums text-[#1d1d1f] font-semibold dark:text-[#f5f5f7]">
                            {formatMoney(inv.totalUsd, currency, locale)}
                          </div>
                          <div
                            className={`text-[11.5px] tabular-nums font-medium ${
                              rem <= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {rem <= 0
                              ? t(locale, 'markPaid')
                              : `${locale === 'fa' ? 'مانده:' : 'Due:'} ${formatMoney(rem, currency, locale)}`}
                          </div>
                        </div>
                        {onOpenRecord && <ExternalLink className="w-3 h-3 text-[#86868b] dark:text-[#8e8e93]" />}
                      </div>
                    </button>
                  );
                })}
                {linkedInvoices.length === 0 && (
                  <div className="px-4 py-3.5 text-[12.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    {t(locale, 'noResults')}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        locale={locale}
        title={
          pendingDelete?.kind === 'phone'
            ? locale === 'fa'
              ? 'حذف شماره تماس؟'
              : 'Delete phone number?'
            : locale === 'fa'
              ? 'حذف وظیفه؟'
              : 'Delete task?'
        }
        description={
          pendingDelete
            ? locale === 'fa'
              ? `آیا از حذف «${pendingDelete.label}» مطمئن هستید؟`
              : `Are you sure you want to remove "${pendingDelete.label}"?`
            : undefined
        }
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (!pendingDelete) return;
          if (pendingDelete.kind === 'phone') {
            handleDeletePhone(pendingDelete.id);
          } else {
            await deleteWorkspaceTask(pendingDelete.id);
          }
          setPendingDelete(null);
        }}
      />
      <CustomerStatementModal
        party={statementOpen ? party : null}
        onClose={() => setStatementOpen(false)}
      />
    </div>
  );
}
