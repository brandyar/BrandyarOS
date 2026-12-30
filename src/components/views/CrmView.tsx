import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Archive,
  ArrowRightLeft,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  ExternalLink,
  FileSignature,
  FolderKanban,
  GitMerge,
  GripVertical,
  MoreHorizontal,
  Phone,
  Plus,
  Receipt,
  RotateCcw,
  Trash2,
  Trophy,
  Upload,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import { usePaginatedQuery } from '../../hooks/usePaginatedQuery';
import { usePersistedViewMode } from '../../hooks/usePersistedViewMode';
import {
  currencyInputToUsd,
  formatDate,
  formatMoney,
  pickText,
} from '../../lib/format';
import { getTodayIsoDate, parseIsoDateParts, toIsoDateString } from '../../lib/jalali';
import { t, tPartySource, type UiKey } from '../../lib/i18n';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type {
  CsvImportResult,
  DealStage,
  DuplicatePartyGroup,
  NavSection,
  Party,
  PartyRole,
  PartySource,
} from '../../types/os';
import { CollapsibleFilterBar } from '../ui/CollapsibleFilterBar';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { DatePicker } from '../ui/DatePicker';
import { PaginationBar } from '../ui/PaginationBar';
import { ResponsiveDataView } from '../ui/ResponsiveDataView';
import { SearchableSelect } from '../ui/SearchableSelect';
import { ViewModeSwitcher } from '../ui/ViewModeSwitcher';
import type { CrmTab } from '../../lib/navigation';
import { DealDetailDrawer } from './DealDetailDrawer';
import { PartyProfileDrawer } from './PartyProfileDrawer';

interface CrmViewProps {
  activeTab?: CrmTab;
  onTabChange?: (tab: CrmTab) => void;
  onNavigate?: (section: NavSection) => void;
  onNavigateSubTab?: (section: NavSection, subTab: string) => void;
  selectedPartyId: string | null;
  onSelectParty: (id: string | null) => void;
  newPartyModalOpen: boolean;
  onOpenNewPartyModal?: () => void;
  onCloseNewPartyModal: () => void;
  newDealModalOpen?: boolean;
  onCloseNewDealModal?: () => void;
  initialDealId?: string | null;
  onClearInitialDeal?: () => void;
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

const OPEN_PIPELINE_STAGES: DealStage[] = [
  'qualification',
  'discovery',
  'proposal',
  'negotiation',
];

const ALL_STAGES: DealStage[] = [...OPEN_PIPELINE_STAGES, 'won', 'lost'];

const LOST_REASON_PRESETS: Array<{ id: string; fa: string; en: string }> = [
  { id: 'price', fa: 'قیمت بالا / بودجه نامناسب', en: 'Price / Budget mismatch' },
  { id: 'competitor', fa: 'انتخاب رقیب', en: 'Chose a competitor' },
  { id: 'timing', fa: 'زمان‌بندی نامناسب / تعویق پروژه', en: 'Timing / Project postponed' },
  { id: 'no_response', fa: 'عدم پاسخگویی مشتری', en: 'No response / Unresponsive' },
  { id: 'scope', fa: 'خارج از محدوده خدمات ما', en: 'Out of scope' },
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

const PARTY_SOURCES: PartySource[] = [
  'direct',
  'inbound',
  'referral',
  'campaign',
  'partner',
];

export function CrmView({
  activeTab,
  onTabChange,
  onNavigate,
  onNavigateSubTab,
  selectedPartyId,
  onSelectParty,
  newPartyModalOpen,
  onOpenNewPartyModal,
  onCloseNewPartyModal,
  newDealModalOpen: externalNewDealOpen = false,
  onCloseNewDealModal,
  initialDealId,
  onClearInitialDeal,
  onQuickCreateForParty,
  onOpenRecord,
}: CrmViewProps) {
  const {
    state,
    user,
    hasPermission,
    isModuleEnabled,
    createParty,
    createDeal,
    updateDeal,
    deleteDeal,
    convertDealToOrder,
    convertDealToProject,
    convertDealToQuote,
    convertDealToContract,
    fetchDuplicateParties,
    mergeParties,
    exportCsvResource,
    importCsvResource,
    createWorkspaceTask,
  } = useWorkspace();
  const { locale, calendar, currency, uiConfig } = state.config;
  const canWriteCrm = hasPermission('crm:write');
  const teamOwners = state.teamOwners ?? [];
  const canManageOwners =
    user?.dataScope !== 'own' &&
    (user?.role === 'owner' ||
      user?.role === 'admin' ||
      user?.role === 'manager' ||
      hasPermission('members:manage')) &&
    teamOwners.length > 0;
  const conversionTargets = new Set(
    uiConfig?.dealConversionTargets ?? ['project', 'contract', 'quote', 'order'],
  );
  const canConvertOrder =
    canWriteCrm &&
    conversionTargets.has('order') &&
    hasPermission('sales:write') &&
    isModuleEnabled('sales');
  const canConvertProject =
    canWriteCrm &&
    conversionTargets.has('project') &&
    hasPermission('projects:write') &&
    isModuleEnabled('projects');
  const canConvertQuote =
    canWriteCrm &&
    conversionTargets.has('quote') &&
    hasPermission('sales:write');
  const canConvertContract =
    canWriteCrm &&
    conversionTargets.has('contract') &&
    hasPermission('contracts:write');

  const [localViewMode, setLocalViewMode] = useState<CrmTab>('pipeline');
  const viewMode = activeTab ?? localViewMode;
  const setViewMode = (mode: CrmTab) => {
    setLocalViewMode(mode);
    onTabChange?.(mode);
  };
  const [pipelineScope, setPipelineScope] = useState<'open' | 'closed'>('open');
  const [closedOutcomeFilter, setClosedOutcomeFilter] = useState<'all' | 'won' | 'lost'>('all');
  const [lostReasonTarget, setLostReasonTarget] = useState<{
    dealId: string;
    title: string;
    existingNotes: string;
  } | null>(null);
  const [lostReasonChoice, setLostReasonChoice] = useState<string>('');
  const [lostReasonNote, setLostReasonNote] = useState<string>('');
  const [closedFeedback, setClosedFeedback] = useState<{
    outcome: 'won' | 'lost';
    title: string;
  } | null>(null);
  const [draggedDealId, setDraggedDealId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<DealStage | null>(null);
  const [selectedDealId, setSelectedDealId] = useState<string | null>(null);

  useEffect(() => {
    if (!initialDealId) return;
    onTabChange?.('pipeline');
    setSelectedDealId(initialDealId);
    onClearInitialDeal?.();
  }, [initialDealId]);
  const [pendingDeleteDeal, setPendingDeleteDeal] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [expandedDealActionsId, setExpandedDealActionsId] = useState<string | null>(null);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [convertingDealId, setConvertingDealId] = useState<string | null>(null);
  const [conversionFeedback, setConversionFeedback] = useState<{
    kind: 'quote' | 'order' | 'project' | 'contract';
    dealTitle: string;
  } | null>(null);

  const todayIso = useMemo(() => getTodayIsoDate(), []);
  const defaultFollowUpIso = useMemo(() => {
    const p = parseIsoDateParts(todayIso);
    const d = p ? new Date(p.gy, p.gm - 1, p.gd) : new Date();
    d.setDate(d.getDate() + 2);
    return toIsoDateString({ gy: d.getFullYear(), gm: d.getMonth() + 1, gd: d.getDate() });
  }, [todayIso]);

  const [followUpDealId, setFollowUpDealId] = useState<string | null>(null);
  const [followUpTitle, setFollowUpTitle] = useState('');
  const [followUpDate, setFollowUpDate] = useState(defaultFollowUpIso);
  const [savingFollowUp, setSavingFollowUp] = useState(false);

  const handleQuickDealFollowUp = async (dealId: string, defaultTitle: string) => {
    const title = followUpTitle.trim() || defaultTitle;
    setSavingFollowUp(true);
    const ok = await createWorkspaceTask({
      title,
      taskType: 'followup',
      entityType: 'deal',
      entityId: dealId,
      dueAt: followUpDate || defaultFollowUpIso,
    });
    setSavingFollowUp(false);
    if (ok) {
      setFollowUpDealId(null);
      setFollowUpTitle('');
    }
  };

  const handleDealConversion = async (
    dealId: string,
    dealTitle: string,
    kind: 'quote' | 'order' | 'project' | 'contract',
  ) => {
    setExpandedDealActionsId(null);
    setConvertingDealId(dealId);
    setConversionFeedback(null);
    try {
      let ok = false;
      if (kind === 'quote') ok = await convertDealToQuote(dealId);
      else if (kind === 'order') ok = await convertDealToOrder(dealId);
      else if (kind === 'project') ok = await convertDealToProject(dealId);
      else ok = await convertDealToContract(dealId);
      if (ok) {
        setConversionFeedback({ kind, dealTitle });
      }
    } finally {
      setConvertingDealId(null);
    }
  };

  const openLinkedTarget = (kind: 'quote' | 'order' | 'project' | 'contract') => {
    if (kind === 'quote') {
      if (onNavigateSubTab) onNavigateSubTab('finance', 'quotes');
      else onNavigate?.('finance');
    } else if (kind === 'order') {
      onNavigate?.('sales');
    } else if (kind === 'project') {
      onNavigate?.('projects');
    } else {
      onNavigate?.('contracts');
    }
  };

  const [roleFilter, setRoleFilter] = useState<'all' | PartyRole>('all');
  const [ownerFilter, setOwnerFilter] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [dirPage, setDirPage] = useState(1);
  const [dirPageSize, setDirPageSize] = useState(10);
  const [dirDisplayMode, setDirDisplayMode] = usePersistedViewMode('crm_directory', 'table');

  const partiesQuery = usePaginatedQuery<Party>({
    resource: 'parties',
    page: dirPage,
    pageSize: dirPageSize,
    q: query,
    filters: { role: roleFilter, ownerUserId: ownerFilter },
    enabled: viewMode === 'directory',
    initialItems: state.parties,
  });

  // New Party Modal State
  const [nameFa, setNameFa] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [contactName, setContactName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneRows, setPhoneRows] = useState<
    Array<{ number: string; role: string; contactPerson: string }>
  >([{ number: '', role: '', contactPerson: '' }]);
  const [city, setCity] = useState('');
  const [role, setRole] = useState<PartyRole>('lead');
  const [partySource, setPartySource] = useState<PartySource>('inbound');
  const [partyOwnerUserId, setPartyOwnerUserId] = useState('');
  const [alsoCreateDeal, setAlsoCreateDeal] = useState(false);
  const [partyDealTitle, setPartyDealTitle] = useState('');
  const [partyDealAmount, setPartyDealAmount] = useState('');
  const [partyDealStage, setPartyDealStage] = useState<DealStage>('qualification');
  const [partyDealCloseDate, setPartyDealCloseDate] = useState(() => {
    const dt = new Date(Date.now() + 14 * 86400000);
    return dt.toISOString().slice(0, 10);
  });
  const [partyDealNotes, setPartyDealNotes] = useState('');
  const [creatingParty, setCreatingParty] = useState(false);

  // New Deal Modal State
  const [localDealModalOpen, setLocalDealModalOpen] = useState(false);
  const isDealModalOpen = externalNewDealOpen || localDealModalOpen;
  const setNewDealModalOpen = (open: boolean) => {
    setLocalDealModalOpen(open);
    if (!open) onCloseNewDealModal?.();
  };
  const [dealPartyMode, setDealPartyMode] = useState<'existing' | 'new'>('existing');
  const [quickPartyName, setQuickPartyName] = useState('');
  const [quickPartyPhone, setQuickPartyPhone] = useState('');
  const [quickPartyContact, setQuickPartyContact] = useState('');
  const [quickPartySource, setQuickPartySource] = useState<PartySource>('inbound');
  const [dealTitle, setDealTitle] = useState('');
  const [dealPartyId, setDealPartyId] = useState('');
  const [dealStage, setDealStage] = useState<DealStage>('qualification');
  const [dealAmount, setDealAmount] = useState('');
  const [dealProbability, setDealProbability] = useState('25');
  const [dealProbTouched, setDealProbTouched] = useState(false);
  const [dealCloseDate, setDealCloseDate] = useState(() => {
    const dt = new Date(Date.now() + 14 * 86400000);
    return dt.toISOString().slice(0, 10);
  });
  const [dealNotes, setDealNotes] = useState('');
  const [dealOwnerUserId, setDealOwnerUserId] = useState('');
  const [creatingDeal, setCreatingDeal] = useState(false);

  // Duplicate Detection & Merge Modal State
  const [dupModalOpen, setDupModalOpen] = useState(false);
  const [dupGroups, setDupGroups] = useState<DuplicatePartyGroup[]>([]);
  const [dupLoading, setDupLoading] = useState(false);
  const [primaryByGroup, setPrimaryByGroup] = useState<Record<number, string>>({});
  const [mergingId, setMergingId] = useState<string | null>(null);

  // CSV Export & Import Modal State
  const [exportingCsv, setExportingCsv] = useState(false);
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvResult, setCsvResult] = useState<CsvImportResult | null>(null);

  const roleLabel = (r: PartyRole) => {
    if (r === 'lead') return t(locale, 'roleLead');
    if (r === 'customer') return t(locale, 'roleCustomer');
    if (r === 'vendor') return t(locale, 'roleVendor');
    return t(locale, 'rolePartner');
  };

  const partyById = useMemo(
    () => new Map(state.parties.map((p) => [p.id, p])),
    [state.parties],
  );

  const orderById = useMemo(
    () => new Map(state.orders.map((o) => [o.id, o])),
    [state.orders],
  );

  const projectById = useMemo(
    () => new Map(state.projects.map((p) => [p.id, p])),
    [state.projects],
  );

  const quoteById = useMemo(
    () => new Map(state.quotes.map((q) => [q.id, q])),
    [state.quotes],
  );

  const ownerScopedDeals = useMemo(() => {
    if (ownerFilter === 'all') return state.deals;
    if (ownerFilter === 'unassigned') {
      return state.deals.filter((d) => !d.ownerUserId);
    }
    return state.deals.filter((d) => d.ownerUserId === ownerFilter);
  }, [state.deals, ownerFilter]);

  // Pipeline KPI Metrics
  const pipelineStats = useMemo(() => {
    const openDeals = ownerScopedDeals.filter(
      (d) => d.stage !== 'won' && d.stage !== 'lost',
    );
    const wonDeals = ownerScopedDeals.filter((d) => d.stage === 'won');
    const lostDeals = ownerScopedDeals.filter((d) => d.stage === 'lost');

    const openTotalUsd = openDeals.reduce((sum, d) => sum + d.valueUsd, 0);
    const weightedUsd = openDeals.reduce(
      (sum, d) => sum + (d.valueUsd * d.probability) / 100,
      0,
    );
    const wonTotalUsd = wonDeals.reduce((sum, d) => sum + d.valueUsd, 0);
    const closedCount = wonDeals.length + lostDeals.length;
    const winRatePct =
      closedCount > 0 ? Math.round((wonDeals.length / closedCount) * 100) : 0;

    return {
      openTotalUsd,
      openCount: openDeals.length,
      weightedUsd,
      wonTotalUsd,
      wonCount: wonDeals.length,
      lostCount: lostDeals.length,
      winRatePct,
    };
  }, [ownerScopedDeals]);

  const filteredDeals = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ownerScopedDeals;
    return ownerScopedDeals.filter((d) => {
      const party = partyById.get(d.partyId);
      return (
        pickText(d.title, locale).toLowerCase().includes(q) ||
        d.code.toLowerCase().includes(q) ||
        (d.ownerDisplayName && d.ownerDisplayName.toLowerCase().includes(q)) ||
        (party && pickText(party.name, locale).toLowerCase().includes(q))
      );
    });
  }, [ownerScopedDeals, query, locale, partyById]);

  const selectedParty =
    state.parties.find((p) => p.id === selectedPartyId) ??
    partiesQuery.items.find((p) => p.id === selectedPartyId) ??
    null;

  const selectedDeal = useMemo(
    () => (selectedDealId ? state.deals.find((d) => d.id === selectedDealId) ?? null : null),
    [selectedDealId, state.deals],
  );

  const closedDeals = useMemo(() => {
    return filteredDeals
      .filter((d) => {
        if (d.stage !== 'won' && d.stage !== 'lost') return false;
        if (closedOutcomeFilter !== 'all' && d.stage !== closedOutcomeFilter) {
          return false;
        }
        return true;
      })
      .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  }, [filteredDeals, closedOutcomeFilter]);

  useEffect(() => {
    if (externalNewDealOpen) {
      setDealPartyMode(state.parties.length > 0 ? 'existing' : 'new');
      setDealPartyId((prev) => prev || state.parties[0]?.id || '');
      setQuickPartyName('');
      setQuickPartyPhone('');
      setQuickPartyContact('');
      setQuickPartySource('inbound');
      setDealTitle('');
      setDealStage('qualification');
      setDealAmount('');
      setDealProbability('25');
      setDealProbTouched(false);
      setDealNotes('');
      setDealOwnerUserId('');
    }
  }, [externalNewDealOpen, state.parties]);

  const openNewDealModal = (presetPartyId?: string) => {
    const hasPreset = Boolean(presetPartyId);
    setDealPartyMode(hasPreset || state.parties.length > 0 ? 'existing' : 'new');
    setDealPartyId(presetPartyId ?? state.parties[0]?.id ?? '');
    setQuickPartyName('');
    setQuickPartyPhone('');
    setQuickPartyContact('');
    setQuickPartySource('inbound');
    setDealTitle('');
    setDealStage('qualification');
    setDealAmount('');
    setDealProbability('25');
    setDealProbTouched(false);
    setDealNotes('');
    setDealOwnerUserId('');
    setNewDealModalOpen(true);
  };

  const handleSubmitParty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameFa.trim() && !nameEn.trim()) return;
    if (alsoCreateDeal && !partyDealTitle.trim()) return;

    const validPhones = phoneRows
      .map((r) => ({
        number: r.number.trim(),
        role: r.role.trim(),
        contactPerson: r.contactPerson.trim() || undefined,
      }))
      .filter((r) => r.number.length > 0);
    const primaryPhone = validPhones[0]?.number || '—';

    const rawDealNum = Number(partyDealAmount.replace(/,/g, ''));
    const dealValueUsd =
      partyDealAmount.trim() && Number.isFinite(rawDealNum) && rawDealNum >= 0
        ? currencyInputToUsd(rawDealNum, currency)
        : 0;

    setCreatingParty(true);
    try {
      const ok = await createParty({
        nameFa: nameFa.trim() || nameEn.trim(),
        nameEn: nameEn.trim() || nameFa.trim(),
        contactFa: contactName.trim() || validPhones[0]?.contactPerson || '—',
        contactEn: contactName.trim() || validPhones[0]?.contactPerson || '—',
        email: email.trim() || '—',
        phone: primaryPhone,
        phones:
          validPhones.length > 0
            ? validPhones
            : primaryPhone !== '—'
              ? [{ number: primaryPhone, role: '' }]
              : [],
        cityFa: city.trim() || '—',
        cityEn: city.trim() || '—',
        roles: [role],
        source: partySource,
        ownerUserId: partyOwnerUserId || undefined,
        leadScore: role === 'customer' ? 85 : 55,
        initialDeal:
          alsoCreateDeal && partyDealTitle.trim()
            ? {
                titleFa: partyDealTitle.trim(),
                titleEn: partyDealTitle.trim(),
                stage: partyDealStage,
                valueUsd: dealValueUsd,
                probability: STAGE_DEFAULT_PROB[partyDealStage],
                expectedCloseAt: partyDealCloseDate
                  ? new Date(partyDealCloseDate).toISOString()
                  : undefined,
                notes: partyDealNotes.trim() || undefined,
              }
            : undefined,
      });

      if (ok) {
        const shouldOpenPipeline = alsoCreateDeal && Boolean(partyDealTitle.trim());
        setNameFa('');
        setNameEn('');
        setContactName('');
        setEmail('');
        setPhoneRows([{ number: '', role: '', contactPerson: '' }]);
        setCity('');
        setPartyOwnerUserId('');
        setAlsoCreateDeal(false);
        setPartyDealTitle('');
        setPartyDealAmount('');
        setPartyDealStage('qualification');
        setPartyDealNotes('');
        onCloseNewPartyModal();
        partiesQuery.refetch();
        if (shouldOpenPipeline) {
          setViewMode('pipeline');
        }
      }
    } finally {
      setCreatingParty(false);
    }
  };

  const handleSubmitDeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dealTitle.trim()) return;
    if (dealPartyMode === 'existing' && !dealPartyId) return;
    if (dealPartyMode === 'new' && !quickPartyName.trim()) return;

    const rawNum = Number(dealAmount.replace(/,/g, ''));
    const valueUsd =
      dealAmount.trim() && Number.isFinite(rawNum) && rawNum >= 0
        ? currencyInputToUsd(rawNum, currency)
        : 0;
    const prob = Math.min(
      100,
      Math.max(0, Number(dealProbability) || STAGE_DEFAULT_PROB[dealStage]),
    );

    setCreatingDeal(true);
    try {
      const ok = await createDeal({
        partyId: dealPartyMode === 'existing' ? dealPartyId : undefined,
        newParty:
          dealPartyMode === 'new'
            ? {
                nameFa: quickPartyName.trim(),
                nameEn: quickPartyName.trim(),
                phone: quickPartyPhone.trim() || undefined,
                contactFa: quickPartyContact.trim() || undefined,
                contactEn: quickPartyContact.trim() || undefined,
                roles: [dealStage === 'won' ? 'customer' : 'lead'],
                source: quickPartySource,
              }
            : undefined,
        titleFa: dealTitle.trim(),
        titleEn: dealTitle.trim(),
        stage: dealStage,
        valueUsd,
        probability: prob,
        expectedCloseAt: dealCloseDate
          ? new Date(dealCloseDate).toISOString()
          : undefined,
        source: dealPartyMode === 'new' ? quickPartySource : undefined,
        ownerUserId: dealOwnerUserId || undefined,
        notes: dealNotes.trim() || undefined,
      });
      if (ok) {
        setDealOwnerUserId('');
        setNewDealModalOpen(false);
        setViewMode('pipeline');
        if (dealPartyMode === 'new') {
          partiesQuery.refetch();
        }
      }
    } finally {
      setCreatingDeal(false);
    }
  };

  const requestStageChange = (
    deal: { id: string; title: { fa: string; en: string }; stage: DealStage; notes?: string },
    nextStage: DealStage,
  ) => {
    if (!canWriteCrm || deal.stage === nextStage) return;
    if (nextStage === 'lost') {
      setLostReasonChoice('');
      setLostReasonNote('');
      setLostReasonTarget({
        dealId: deal.id,
        title: pickText(deal.title, locale),
        existingNotes: deal.notes ?? '',
      });
      return;
    }
    updateDeal(deal.id, { stage: nextStage });
    if (nextStage === 'won') {
      setClosedFeedback({
        outcome: 'won',
        title: pickText(deal.title, locale),
      });
    }
  };

  const handleConfirmLostDeal = (e: FormEvent) => {
    e.preventDefault();
    if (!lostReasonTarget) return;
    const preset = LOST_REASON_PRESETS.find((p) => p.id === lostReasonChoice);
    const reasonParts: string[] = [];
    if (preset) {
      reasonParts.push(locale === 'fa' ? preset.fa : preset.en);
    }
    if (lostReasonNote.trim()) {
      reasonParts.push(lostReasonNote.trim());
    }
    const reasonLine =
      reasonParts.length > 0
        ? locale === 'fa'
          ? `[علت عدم موفقیت: ${reasonParts.join(' — ')}]`
          : `[Lost Reason: ${reasonParts.join(' — ')}]`
        : '';
    const existing = lostReasonTarget.existingNotes.trim();
    const combinedNotes = reasonLine
      ? existing
        ? `${existing}\n${reasonLine}`
        : reasonLine
      : existing;

    updateDeal(lostReasonTarget.dealId, {
      stage: 'lost',
      notes: combinedNotes || undefined,
    });
    setClosedFeedback({
      outcome: 'lost',
      title: lostReasonTarget.title,
    });
    setLostReasonTarget(null);
    setLostReasonChoice('');
    setLostReasonNote('');
  };

  const handleDropOnStage = (stage: DealStage, transferredId?: string) => {
    const dealId = transferredId || draggedDealId;
    setDragOverStage(null);
    setDraggedDealId(null);
    if (!dealId || !canWriteCrm) return;
    const targetDeal = state.deals.find((d) => d.id === dealId);
    if (targetDeal && targetDeal.stage !== stage) {
      requestStageChange(targetDeal, stage);
    }
  };

  const openDuplicatesModal = async () => {
    setDupModalOpen(true);
    setDupLoading(true);
    try {
      const groups = await fetchDuplicateParties();
      setDupGroups(groups);
      const defaults: Record<number, string> = {};
      groups.forEach((g, idx) => {
        if (g.parties[0]) defaults[idx] = g.parties[0].id;
      });
      setPrimaryByGroup(defaults);
    } finally {
      setDupLoading(false);
    }
  };

  const handleMergePair = async (primaryId: string, duplicateId: string) => {
    if (!primaryId || !duplicateId || primaryId === duplicateId) return;
    setMergingId(duplicateId);
    const ok = await mergeParties(primaryId, duplicateId);
    setMergingId(null);
    if (ok) {
      await openDuplicatesModal();
    }
  };

  const handleExportPartiesCsv = async () => {
    setExportingCsv(true);
    try {
      const { blob, filename } = await exportCsvResource('parties');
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

  const handleImportPartiesCsv = async (e: FormEvent) => {
    e.preventDefault();
    if (!csvText.trim()) return;
    setCsvImporting(true);
    try {
      const res = await importCsvResource('parties', csvText);
      setCsvResult(res);
    } finally {
      setCsvImporting(false);
    }
  };

  const crmActiveFilterCount =
    (viewMode === 'directory' && roleFilter !== 'all' ? 1 : 0) +
    (canManageOwners && ownerFilter !== 'all' ? 1 : 0);

  const hasSecondaryFilters = viewMode === 'directory' || canManageOwners;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Top CRM Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-[20px] sm:text-[22px] font-semibold text-[#1d1d1f] tracking-tight dark:text-[#f5f5f7]">
          {viewMode === 'pipeline' ? t(locale, 'crmPipelineTab') : t(locale, 'crmDirectoryTab')}
        </h2>

        <div className="flex items-center gap-2 shrink-0">
          {viewMode === 'pipeline' && canWriteCrm && (
            <button
              type="button"
              onClick={() => openNewDealModal()}
              className="inline-flex items-center gap-1.5 h-10 md:h-9 px-4 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t(locale, 'newDeal')}</span>
            </button>
          )}

          {viewMode === 'directory' && (
            <>
              <div className="hidden md:block">
                <ViewModeSwitcher
                  value={dirDisplayMode}
                  onChange={setDirDisplayMode}
                  locale={locale}
                />
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setToolsMenuOpen((o) => !o)}
                  aria-label={locale === 'fa' ? 'ابزارها' : 'Tools'}
                  className="inline-flex items-center gap-1.5 h-10 md:h-9 px-3 text-[12.5px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] whitespace-nowrap shrink-0 dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366]"
                >
                  <MoreHorizontal className="h-4 w-4" />
                  <span className="hidden xl:inline">
                    {locale === 'fa' ? 'ابزارها' : 'Tools'}
                  </span>
                </button>
                {toolsMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-20"
                      onClick={() => setToolsMenuOpen(false)}
                    />
                    <div className="absolute end-0 mt-1.5 z-30 w-52 bg-white border border-[#d2d2d7] rounded-[14px] shadow-[0_12px_32px_rgba(0,0,0,0.12)] py-1.5 text-[12.5px] dark:bg-[#1c1c1e] dark:border-[#38383a]">
                      <button
                        type="button"
                        disabled={exportingCsv}
                        onClick={() => {
                          setToolsMenuOpen(false);
                          void handleExportPartiesCsv();
                        }}
                        className="w-full px-3.5 py-2 flex items-center gap-2 text-start text-[#1d1d1f] hover:bg-[#f5f5f7] disabled:opacity-50 dark:text-[#f5f5f7] dark:hover:bg-[#2c2c2e]"
                      >
                        <Download className="h-3.5 w-3.5 text-[#6e6e73] dark:text-[#a1a1a6]" />
                        <span>{t(locale, 'csvExportBtn')}</span>
                      </button>
                      {canWriteCrm && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setToolsMenuOpen(false);
                              setCsvResult(null);
                              setCsvModalOpen(true);
                            }}
                            className="w-full px-3.5 py-2 flex items-center gap-2 text-start text-[#1d1d1f] hover:bg-[#f5f5f7] dark:text-[#f5f5f7] dark:hover:bg-[#2c2c2e]"
                          >
                            <Upload className="h-3.5 w-3.5 text-[#6e6e73] dark:text-[#a1a1a6]" />
                            <span>{t(locale, 'csvImportBtn')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setToolsMenuOpen(false);
                              void openDuplicatesModal();
                            }}
                            className="w-full px-3.5 py-2 flex items-center gap-2 text-start text-[#1d1d1f] hover:bg-[#f5f5f7] dark:text-[#f5f5f7] dark:hover:bg-[#2c2c2e]"
                          >
                            <GitMerge className="h-3.5 w-3.5 text-[#6e6e73] dark:text-[#a1a1a6]" />
                            <span>{t(locale, 'crmFindDuplicatesBtn')}</span>
                          </button>
                        </>
                      )}
                    </div>
                  </>
                )}
              </div>

              {canWriteCrm && onOpenNewPartyModal && (
                <button
                  type="button"
                  onClick={onOpenNewPartyModal}
                  className="inline-flex items-center gap-1.5 h-10 md:h-9 px-4 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t(locale, 'newParty')}</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Collapsible Search & Filter Bar */}
      <CollapsibleFilterBar
        locale={locale}
        searchValue={query}
        onSearchChange={(val) => {
          setQuery(val);
          setDirPage(1);
        }}
        searchPlaceholder={t(locale, 'searchPlaceholder')}
        activeFilterCount={crmActiveFilterCount}
        onResetFilters={() => {
          setRoleFilter('all');
          setOwnerFilter('all');
          setDirPage(1);
        }}
      >
        {hasSecondaryFilters && (
          <>
            {viewMode === 'directory' && (
              <div className="inline-flex items-center gap-1 p-1 bg-[#f5f5f7] rounded-full overflow-x-auto no-scrollbar max-w-full dark:bg-[#2c2c2e]">
                {(
                  [
                    ['all', t(locale, 'all')],
                    ['customer', t(locale, 'customers')],
                    ['lead', t(locale, 'leads')],
                    ['vendor', t(locale, 'vendors')],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setRoleFilter(key);
                      setDirPage(1);
                    }}
                    className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded-full transition-all whitespace-nowrap shrink-0 ${
                      roleFilter === key
                        ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                        : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {canManageOwners && (
              <select
                aria-label={
                  locale === 'fa' ? 'فیلتر کارشناس مسئول' : 'Filter by owner'
                }
                value={ownerFilter}
                onChange={(e) => {
                  setOwnerFilter(e.target.value);
                  setDirPage(1);
                }}
                className="h-9 rounded-full bg-[#f5f5f7] border border-[#d2d2d7] px-3.5 text-[12.5px] text-[#1d1d1f] focus:border-[#0071e3] focus:outline-none dark:bg-[#2c2c2e] dark:border-[#38383a] dark:text-[#f5f5f7]"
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
          </>
        )}
      </CollapsibleFilterBar>

      {/* Clear Deal Conversion Success Banner with One-Click Navigation */}
      {viewMode === 'pipeline' && conversionFeedback && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-[14px] text-[13px] text-emerald-900 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 dark:text-emerald-400" />
            <span className="font-medium truncate">
              {locale === 'fa'
                ? conversionFeedback.kind === 'quote'
                  ? `پیش‌فاکتور برای فرصت «${conversionFeedback.dealTitle}» در بخش مالی ثبت شد.`
                  : conversionFeedback.kind === 'order'
                    ? `سفارش فروش برای فرصت «${conversionFeedback.dealTitle}» در بخش فروش ثبت شد.`
                    : conversionFeedback.kind === 'project'
                      ? `پروژه اجرایی برای فرصت «${conversionFeedback.dealTitle}» ساخته شد.`
                      : `قرارداد برای فرصت «${conversionFeedback.dealTitle}» ثبت شد.`
                : conversionFeedback.kind === 'quote'
                  ? `Quote created in Finance for "${conversionFeedback.dealTitle}".`
                  : conversionFeedback.kind === 'order'
                    ? `Sales order created in Sales for "${conversionFeedback.dealTitle}".`
                    : conversionFeedback.kind === 'project'
                      ? `Delivery project created for "${conversionFeedback.dealTitle}".`
                      : `Contract created for "${conversionFeedback.dealTitle}".`}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openLinkedTarget(conversionFeedback.kind)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-full transition-colors"
            >
              <span>
                {locale === 'fa'
                  ? conversionFeedback.kind === 'quote'
                    ? 'مشاهده در پیش‌فاکتورها'
                    : conversionFeedback.kind === 'order'
                      ? 'مشاهده در فروش'
                      : conversionFeedback.kind === 'project'
                        ? 'مشاهده در پروژه‌ها'
                        : 'مشاهده در قراردادها'
                  : conversionFeedback.kind === 'quote'
                    ? 'Open Quotes'
                    : conversionFeedback.kind === 'order'
                      ? 'Open Sales'
                      : conversionFeedback.kind === 'project'
                        ? 'Open Projects'
                        : 'Open Contracts'}
              </span>
              <ExternalLink className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => setConversionFeedback(null)}
              aria-label={t(locale, 'close')}
              className="p-1 text-emerald-700 hover:text-emerald-900 rounded-full dark:text-emerald-400"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* VIEW 1: SALES PIPELINE KANBAN & CLOSED DEALS ARCHIVE */}
      {viewMode === 'pipeline' && (
        <div className="space-y-5">
          {/* 4-Column Pipeline KPI Summary Strip (2x2 on Mobile) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <button
              type="button"
              onClick={() => setPipelineScope('open')}
              className={`text-start bg-white border rounded-[16px] sm:rounded-[18px] p-3.5 sm:p-5 transition-all min-w-0 dark:bg-[#1c1c1e] ${
                pipelineScope === 'open'
                  ? 'border-[#0071e3]/50 ring-2 ring-[#0071e3]/10'
                  : 'border-[#d2d2d7]/60 hover:border-[#0071e3]/40 dark:border-[#38383a]/60'
              }`}
            >
              <div className="text-[12px] sm:text-[12.5px] text-[#6e6e73] truncate dark:text-[#a1a1a6]">
                {t(locale, 'openPipeline')}
              </div>
              <div className="font-display text-[18px] sm:text-[22px] font-semibold text-[#1d1d1f] tabular-nums mt-1 truncate dark:text-[#f5f5f7]">
                {formatMoney(pipelineStats.openTotalUsd, currency, locale)}
              </div>
              <div className="text-[11.5px] sm:text-[12px] text-[#6e6e73] mt-1 tabular-nums truncate dark:text-[#a1a1a6]">
                {pipelineStats.openCount} {t(locale, 'openOpportunitiesLabel')}
              </div>
            </button>

            <div className="bg-white border border-[#d2d2d7]/60 rounded-[16px] sm:rounded-[18px] p-3.5 sm:p-5 min-w-0 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
              <div className="text-[12px] sm:text-[12.5px] text-[#6e6e73] truncate dark:text-[#a1a1a6]">
                {t(locale, 'weightedForecast')}
              </div>
              <div className="font-display text-[18px] sm:text-[22px] font-semibold text-[#0066cc] tabular-nums mt-1 truncate dark:text-[#2997ff]">
                {formatMoney(pipelineStats.weightedUsd, currency, locale)}
              </div>
              <div className="text-[11.5px] sm:text-[12px] text-[#6e6e73] mt-1 truncate dark:text-[#a1a1a6]">
                {t(locale, 'weightedForecastHint')}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setPipelineScope('closed');
                setClosedOutcomeFilter('won');
              }}
              className={`text-start bg-white border rounded-[16px] sm:rounded-[18px] p-3.5 sm:p-5 transition-all min-w-0 dark:bg-[#1c1c1e] ${
                pipelineScope === 'closed' && closedOutcomeFilter === 'won'
                  ? 'border-emerald-500/60 ring-2 ring-emerald-500/10'
                  : 'border-[#d2d2d7]/60 hover:border-emerald-500/40 dark:border-[#38383a]/60'
              }`}
            >
              <div className="text-[12px] sm:text-[12.5px] text-[#6e6e73] truncate dark:text-[#a1a1a6]">
                {t(locale, 'wonRevenue')}
              </div>
              <div className="font-display text-[18px] sm:text-[22px] font-semibold text-emerald-700 tabular-nums mt-1 truncate dark:text-emerald-400">
                {formatMoney(pipelineStats.wonTotalUsd, currency, locale)}
              </div>
              <div className="text-[11.5px] sm:text-[12px] text-[#6e6e73] mt-1 tabular-nums truncate dark:text-[#a1a1a6]">
                {pipelineStats.wonCount} {t(locale, 'dealsClosedWonLabel')}
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setPipelineScope('closed');
                setClosedOutcomeFilter('all');
              }}
              className={`text-start bg-white border rounded-[16px] sm:rounded-[18px] p-3.5 sm:p-5 flex flex-col justify-between transition-all min-w-0 dark:bg-[#1c1c1e] ${
                pipelineScope === 'closed' && closedOutcomeFilter !== 'won'
                  ? 'border-[#0071e3]/50 ring-2 ring-[#0071e3]/10'
                  : 'border-[#d2d2d7]/60 hover:border-[#0071e3]/40 dark:border-[#38383a]/60'
              }`}
            >
              <div>
                <div className="text-[12px] sm:text-[12.5px] text-[#6e6e73] truncate dark:text-[#a1a1a6]">
                  {t(locale, 'winRate')}
                </div>
                <div className="font-display text-[18px] sm:text-[22px] font-semibold text-[#1d1d1f] tabular-nums mt-1 truncate dark:text-[#f5f5f7]">
                  {pipelineStats.winRatePct}%
                </div>
              </div>
              <div className="text-[11.5px] sm:text-[12px] text-[#6e6e73] mt-1 tabular-nums truncate dark:text-[#a1a1a6]">
                {locale === 'fa'
                  ? `${pipelineStats.wonCount} موفق · ${pipelineStats.lostCount} ناموفق`
                  : `${pipelineStats.wonCount} Won · ${pipelineStats.lostCount} Lost`}
              </div>
            </button>
          </div>

          {/* Pipeline Scope Switcher: Active Pipeline (Open) vs Closed Deals Archive */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 bg-[#e8e8ed]/80 rounded-full dark:bg-[#3a3a3c]/80">
              <button
                type="button"
                onClick={() => setPipelineScope('open')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12.5px] font-medium rounded-full transition-all whitespace-nowrap ${
                  pipelineScope === 'open'
                    ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                    : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                }`}
              >
                <span>{locale === 'fa' ? 'قیف فعال' : 'Active Pipeline'}</span>
                <span className="px-1.5 py-0.5 text-[11px] rounded-full bg-[#f5f5f7] text-[#424245] tabular-nums dark:bg-[#2c2c2e] dark:text-[#d1d1d6]">
                  {pipelineStats.openCount}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setPipelineScope('closed')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12.5px] font-medium rounded-full transition-all whitespace-nowrap ${
                  pipelineScope === 'closed'
                    ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                    : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                }`}
              >
                <Archive className="w-3.5 h-3.5" />
                <span>{locale === 'fa' ? 'بایگانی بسته‌شده‌ها' : 'Closed Deals'}</span>
                <span className="px-1.5 py-0.5 text-[11px] rounded-full bg-[#f5f5f7] text-[#424245] tabular-nums dark:bg-[#2c2c2e] dark:text-[#d1d1d6]">
                  {pipelineStats.wonCount + pipelineStats.lostCount}
                </span>
              </button>
            </div>

            {pipelineScope === 'closed' ? (
              <div className="inline-flex items-center gap-1 p-1 bg-[#f5f5f7] border border-[#d2d2d7]/70 rounded-full dark:bg-[#2c2c2e] dark:border-[#38383a]/70">
                {(
                  [
                    ['all', locale === 'fa' ? 'همه' : 'All'],
                    ['won', `${t(locale, 'stageWon')} (${pipelineStats.wonCount})`],
                    ['lost', `${t(locale, 'stageLost')} (${pipelineStats.lostCount})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setClosedOutcomeFilter(key)}
                    className={`px-3 py-1 text-[12px] font-medium rounded-full transition-all whitespace-nowrap ${
                      closedOutcomeFilter === key
                        ? key === 'won'
                          ? 'bg-emerald-600 text-white'
                          : key === 'lost'
                            ? 'bg-rose-600 text-white'
                            : 'bg-[#1d1d1f] text-white dark:bg-[#f5f5f7] dark:text-[#1d1d1f]'
                        : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            ) : (
              <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {locale === 'fa'
                  ? 'فرصت‌های موفق و ناموفق پس از بسته‌شدن از قیف فعال خارج و به بایگانی منتقل می‌شوند.'
                  : 'Won & Lost deals automatically exit the active pipeline into Closed Deals.'}
              </div>
            )}
          </div>

          {/* Feedback banner when a deal exits the active pipeline */}
          {closedFeedback && (
            <div
              className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-[14px] border text-[13px] ${
                closedFeedback.outcome === 'won'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300'
                  : 'bg-[#f5f5f7] border-[#d2d2d7] text-[#1d1d1f] dark:bg-[#2c2c2e] dark:border-[#38383a] dark:text-[#f5f5f7]'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {closedFeedback.outcome === 'won' ? (
                  <Trophy className="w-4 h-4 text-emerald-600 shrink-0 dark:text-emerald-400" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-600 shrink-0 dark:text-rose-400" />
                )}
                <span className="truncate">
                  {closedFeedback.outcome === 'won'
                    ? locale === 'fa'
                      ? `فرصت «${closedFeedback.title}» به‌عنوان موفق بسته شد و به بایگانی بسته‌شده‌ها منتقل گردید.`
                      : `"${closedFeedback.title}" closed as Won and moved to Closed Deals.`
                    : locale === 'fa'
                      ? `فرصت «${closedFeedback.title}» به‌عنوان ناموفق بسته شد و به بایگانی منتقل گردید.`
                      : `"${closedFeedback.title}" closed as Lost and moved to Closed Deals.`}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setPipelineScope('closed');
                    setClosedOutcomeFilter(closedFeedback.outcome);
                    setClosedFeedback(null);
                  }}
                  className="px-3 py-1 text-[12px] font-medium bg-white border border-[#d2d2d7] rounded-full hover:border-[#0071e3] text-[#1d1d1f] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
                >
                  {locale === 'fa' ? 'مشاهده در بایگانی' : 'View in Archive'}
                </button>
                <button
                  type="button"
                  aria-label={t(locale, 'close')}
                  onClick={() => setClosedFeedback(null)}
                  className="p-1 text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {pipelineScope === 'open' ? (
            <>
          {/* Kanban Board (Open Stages Only) */}
          <div className="overflow-x-auto pb-2">
            <div className="grid gap-4 min-w-[880px] grid-cols-4">
              {OPEN_PIPELINE_STAGES.map((stage) => {
                const stageDeals = filteredDeals.filter((d) => d.stage === stage);
                const stageTotalUsd = stageDeals.reduce(
                  (sum, d) => sum + d.valueUsd,
                  0,
                );
                const isDropTarget = dragOverStage === stage;

                return (
                  <div
                    key={stage}
                    onDragOver={(e) => {
                      if (!canWriteCrm) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragOverStage !== stage) setDragOverStage(stage);
                    }}
                    onDragLeave={(e) => {
                      if (
                        !e.currentTarget.contains(e.relatedTarget as Node | null) &&
                        dragOverStage === stage
                      ) {
                        setDragOverStage(null);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const transferred = e.dataTransfer.getData('text/plain');
                      handleDropOnStage(stage, transferred);
                    }}
                    className={`rounded-[18px] p-3.5 transition-all flex flex-col gap-3 min-h-[380px] border-2 ${
                      isDropTarget
                        ? 'bg-[#0071e3]/8 dark:bg-[#2997ff]/12 border-dashed border-[#0071e3] dark:border-[#2997ff]'
                        : 'bg-[#ebebef]/70 border-transparent dark:bg-[#161618] dark:border-[#2c2c2e]/80'
                    }`}
                  >
                    {/* Column Header */}
                    <div className="px-1 pb-2.5 border-b border-[#d2d2d7]/70 flex items-baseline justify-between gap-2 dark:border-[#38383a]/70">
                      <div>
                        <h3 className="text-[13.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {t(locale, STAGE_LABEL_KEYS[stage])}
                        </h3>
                        <div className="text-[11.5px] text-[#6e6e73] tabular-nums mt-0.5 dark:text-[#a1a1a6]">
                          {formatMoney(stageTotalUsd, currency, locale)}
                        </div>
                      </div>
                      <span className="text-[12px] font-medium text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                        {stageDeals.length}
                      </span>
                    </div>

                    {/* Deal Cards */}
                    <div className="space-y-2.5 flex-1">
                      {stageDeals.map((deal) => {
                        const party = partyById.get(deal.partyId);
                        const linkedOrder = deal.linkedOrderId
                          ? orderById.get(deal.linkedOrderId)
                          : undefined;
                        const hasConvertibleActions =
                          (deal.stage === 'proposal' ||
                            deal.stage === 'negotiation' ||
                            deal.stage === 'won') &&
                          ((canConvertProject && !deal.linkedProjectId) ||
                            (canConvertContract && !deal.linkedContractId) ||
                            (canConvertQuote && !deal.linkedQuoteId) ||
                            (canConvertOrder && !deal.linkedOrderId));
                        const isActionsOpen = expandedDealActionsId === deal.id;

                        return (
                          <div
                            key={deal.id}
                            draggable={canWriteCrm}
                            onDragStart={(e) => {
                              e.dataTransfer.setData('text/plain', deal.id);
                              e.dataTransfer.effectAllowed = 'move';
                              setDraggedDealId(deal.id);
                            }}
                            onDragEnd={() => {
                              setDraggedDealId(null);
                              setDragOverStage(null);
                            }}
                            onClick={() => setSelectedDealId(deal.id)}
                            className={`bg-white border border-[#d2d2d7]/70 rounded-[14px] p-2.5 space-y-1.5 transition-all cursor-pointer hover:border-[#0071e3]/60 hover:shadow-xs dark:bg-[#1c1c1e] dark:border-[#38383a]/70 ${
                              draggedDealId === deal.id
                                ? 'opacity-45 scale-[0.98] ring-2 ring-[#0071e3]/40'
                                : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="inline-flex items-center gap-1 text-[11px] font-mono text-[#6e6e73] tabular-nums whitespace-nowrap dark:text-[#a1a1a6]">
                                {canWriteCrm && (
                                  <GripVertical className="h-3 w-3 text-[#a1a1a6] shrink-0 cursor-grab active:cursor-grabbing dark:text-[#8e8e93]" />
                                )}
                                <span>
                                  {deal.code} · {deal.probability}%
                                </span>
                              </div>
                              {canWriteCrm && (
                                <button
                                  type="button"
                                  aria-label="Delete deal"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setPendingDeleteDeal({
                                      id: deal.id,
                                      title: pickText(deal.title, locale),
                                    });
                                  }}
                                  className="text-[#86868b] hover:text-rose-600 p-0.5 shrink-0 dark:text-[#8e8e93] dark:hover:text-rose-300"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>

                            <div className="text-[13px] font-semibold text-[#1d1d1f] leading-snug line-clamp-2 dark:text-[#f5f5f7]">
                              {pickText(deal.title, locale)}
                            </div>

                            {party && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectParty(party.id);
                                }}
                                className="text-[11.5px] text-[#0066cc] hover:underline text-start block truncate max-w-full dark:text-[#2997ff]"
                              >
                                {pickText(party.name, locale)}
                              </button>
                            )}

                            <div className="flex items-center justify-between gap-1.5 pt-0.5 text-[11.5px] tabular-nums">
                              <span className="font-semibold text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                                {formatMoney(deal.valueUsd, currency, locale)}
                              </span>
                              <span className="text-[#6e6e73] whitespace-nowrap shrink-0 text-[11px] dark:text-[#a1a1a6]">
                                {formatDate(
                                  deal.expectedCloseAt,
                                  calendar,
                                  locale,
                                )}
                              </span>
                            </div>

                            {/* Next Follow-up Indicator & Inline Quick Scheduler */}
                            {deal.stage !== 'won' && deal.stage !== 'lost' && (() => {
                              const openFollowUps = (state.workspaceTasks ?? [])
                                .filter(
                                  (wt) =>
                                    wt.status !== 'done' &&
                                    ((wt.entityType === 'deal' && wt.entityId === deal.id) ||
                                      (wt.entityType === 'party' && wt.entityId === deal.partyId)),
                                )
                                .sort((a, b) => (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999'));
                              const nextFu = openFollowUps[0];
                              const isOverdue = Boolean(
                                nextFu?.dueAt && nextFu.dueAt.slice(0, 10) < todayIso,
                              );
                              const isEditingThis = followUpDealId === deal.id;

                              return (
                                <div
                                  className="pt-1 border-t border-[#f5f5f7] space-y-1.5 dark:border-[#2c2c2e]"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="flex items-center justify-between gap-1.5">
                                    {nextFu ? (
                                      <button
                                        type="button"
                                        onClick={() => onNavigateSubTab?.('tasks', 'list')}
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium truncate max-w-full ${
                                          isOverdue
                                            ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-400'
                                            : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                                        }`}
                                        title={nextFu.title}
                                      >
                                        <Clock className="w-2.5 h-2.5 shrink-0" />
                                        <span className="truncate">
                                          {isOverdue
                                            ? locale === 'fa'
                                              ? 'پیگیری معوق'
                                              : 'Overdue'
                                            : locale === 'fa'
                                              ? 'پیگیری'
                                              : 'Follow-up'}
                                          {nextFu.dueAt
                                            ? ` · ${formatDate(nextFu.dueAt, calendar, locale)}`
                                            : ''}
                                        </span>
                                      </button>
                                    ) : (
                                      <span className="text-[10.5px] text-[#86868b] dark:text-[#8e8e93]">
                                        {locale === 'fa'
                                          ? 'بدون پیگیری بعدی'
                                          : 'No follow-up'}
                                      </span>
                                    )}
                                    {canWriteCrm && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (isEditingThis) {
                                            setFollowUpDealId(null);
                                          } else {
                                            setFollowUpDealId(deal.id);
                                            setFollowUpTitle('');
                                            setFollowUpDate(defaultFollowUpIso);
                                          }
                                        }}
                                        className="text-[10.5px] font-medium text-[#0066cc] hover:underline shrink-0 dark:text-[#2997ff]"
                                      >
                                        {isEditingThis
                                          ? t(locale, 'cancel')
                                          : locale === 'fa'
                                            ? '+ پیگیری'
                                            : '+ Follow-up'}
                                      </button>
                                    )}
                                  </div>

                                  {isEditingThis && (
                                    <div className="p-2 rounded-[10px] bg-[#f5f5f7] space-y-1.5 dark:bg-[#2c2c2e]">
                                      <input
                                        type="text"
                                        value={followUpTitle}
                                        onChange={(e) => setFollowUpTitle(e.target.value)}
                                        placeholder={
                                          locale === 'fa'
                                            ? `پیگیری: ${pickText(deal.title, locale)}`
                                            : `Follow-up: ${pickText(deal.title, locale)}`
                                        }
                                        className="w-full px-2.5 py-1 text-[11.5px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                                      />
                                      <div className="flex items-center gap-1.5">
                                        <div className="flex-1">
                                          <DatePicker
                                            value={followUpDate}
                                            onChange={setFollowUpDate}
                                            className="w-full px-2.5 py-1 text-[11px] bg-white border border-[#d2d2d7] rounded-full tabular-nums dark:bg-[#1c1c1e] dark:border-[#38383a]"
                                          />
                                        </div>
                                        <button
                                          type="button"
                                          disabled={savingFollowUp}
                                          onClick={() =>
                                            void handleQuickDealFollowUp(
                                              deal.id,
                                              locale === 'fa'
                                                ? `پیگیری: ${pickText(deal.title, locale)}`
                                                : `Follow-up: ${pickText(deal.title, locale)}`,
                                            )
                                          }
                                          className="px-2.5 py-1 text-[11px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full shrink-0"
                                        >
                                          {locale === 'fa' ? 'ثبت' : 'Save'}
                                        </button>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })()}

                            {(linkedOrder ||
                              deal.linkedProjectId ||
                              deal.linkedQuoteId ||
                              deal.linkedContractId) && (
                              <div
                                className="text-[11px] font-mono pt-1 border-t border-[#f5f5f7] flex flex-wrap gap-1.5 dark:border-[#2c2c2e]"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {linkedOrder && (
                                  <button
                                    type="button"
                                    onClick={() => openLinkedTarget('order')}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 hover:bg-emerald-100 whitespace-nowrap transition-colors dark:bg-emerald-500/15 dark:text-emerald-400 dark:hover:bg-emerald-500/25"
                                  >
                                    <span>
                                      {t(locale, 'linkedOrderPrefix')} {linkedOrder.number}
                                    </span>
                                    <ExternalLink className="h-2.5 w-2.5" />
                                  </button>
                                )}
                                {deal.linkedProjectId && (
                                  <button
                                    type="button"
                                    onClick={() => openLinkedTarget('project')}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 hover:bg-emerald-100 whitespace-nowrap transition-colors dark:bg-emerald-500/15 dark:text-emerald-400 dark:hover:bg-emerald-500/25"
                                  >
                                    <span>
                                      {t(locale, 'linkedProjectPrefix')}{' '}
                                      {projectById.get(deal.linkedProjectId)?.code ??
                                        deal.linkedProjectId.slice(0, 8)}
                                    </span>
                                    <ExternalLink className="h-2.5 w-2.5" />
                                  </button>
                                )}
                                {deal.linkedQuoteId && (
                                  <button
                                    type="button"
                                    onClick={() => openLinkedTarget('quote')}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 hover:bg-emerald-100 whitespace-nowrap transition-colors dark:bg-emerald-500/15 dark:text-emerald-400 dark:hover:bg-emerald-500/25"
                                  >
                                    <span>
                                      {t(locale, 'linkedQuotePrefix')}{' '}
                                      {quoteById.get(deal.linkedQuoteId)?.number ??
                                        deal.linkedQuoteId.slice(0, 8)}
                                    </span>
                                    <ExternalLink className="h-2.5 w-2.5" />
                                  </button>
                                )}
                                {deal.linkedContractId && (
                                  <button
                                    type="button"
                                    onClick={() => openLinkedTarget('contract')}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 hover:bg-emerald-100 whitespace-nowrap transition-colors dark:bg-emerald-500/15 dark:text-emerald-400 dark:hover:bg-emerald-500/25"
                                  >
                                    <span>
                                      {t(locale, 'linkedContractPrefix')}{' '}
                                      {deal.linkedContractId.slice(0, 10)}
                                    </span>
                                    <ExternalLink className="h-2.5 w-2.5" />
                                  </button>
                                )}
                              </div>
                            )}

                            {/* Compact Stage Selector + Collapsible Deal Conversion Actions */}
                            {canWriteCrm && (
                              <div
                                className="pt-1.5 border-t border-[#f5f5f7] space-y-1.5 dark:border-[#2c2c2e]"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="flex items-center gap-1.5">
                                    <select
                                      aria-label={t(locale, 'moveStageLabel')}
                                      value={deal.stage}
                                      onChange={(e) =>
                                        requestStageChange(
                                          deal,
                                          e.target.value as DealStage,
                                        )
                                      }
                                      className="flex-1 min-w-0 px-2.5 py-1 text-[11.5px] bg-[#f5f5f7] border border-[#d2d2d7]/70 rounded-full text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] transition-colors dark:bg-[#2c2c2e] dark:border-[#38383a]/70 dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
                                    >
                                    {ALL_STAGES.map((st) => (
                                      <option key={st} value={st}>
                                        {t(locale, STAGE_LABEL_KEYS[st])}
                                      </option>
                                    ))}
                                  </select>

                                    {hasConvertibleActions && (
                                      <button
                                        type="button"
                                        title={t(locale, 'dealNextActionsBtn')}
                                        onClick={() =>
                                          setExpandedDealActionsId((prev) =>
                                            prev === deal.id ? null : deal.id,
                                          )
                                        }
                                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-full border transition-colors whitespace-nowrap shrink-0 ${
                                          isActionsOpen
                                            ? 'bg-[#0071e3] text-white border-[#0071e3]'
                                            : 'bg-[#0071e3]/10 text-[#0066cc] border-[#0071e3]/25 hover:bg-[#0071e3]/15 dark:text-[#2997ff]'
                                        }`}
                                      >
                                        <span>{t(locale, 'actions')}</span>
                                        <ChevronDown
                                          className={`h-3 w-3 transition-transform ${
                                            isActionsOpen ? 'rotate-180' : ''
                                          }`}
                                        />
                                      </button>
                                    )}
                                  </div>

                                  {canManageOwners ? (
                                    <select
                                      aria-label={
                                        locale === 'fa' ? 'مسئول فرصت' : 'Deal owner'
                                      }
                                      value={deal.ownerUserId ?? ''}
                                      onChange={(e) =>
                                        updateDeal(deal.id, {
                                          ownerUserId: e.target.value || null,
                                        })
                                      }
                                      className="w-full px-2.5 py-1 text-[11px] bg-[#f5f5f7]/70 border border-[#d2d2d7]/60 rounded-full text-[#424245] focus:bg-white focus:outline-none focus:border-[#0071e3] transition-colors dark:bg-[#2c2c2e]/70 dark:border-[#38383a]/60 dark:text-[#d1d1d6] dark:focus:bg-[#1c1c1e]"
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
                                  ) : deal.ownerDisplayName ? (
                                    <div className="text-[11px] text-[#6e6e73] truncate px-1 dark:text-[#a1a1a6]">
                                      {deal.ownerDisplayName}
                                    </div>
                                  ) : null}

                                {hasConvertibleActions && isActionsOpen && (
                                  <div className="flex flex-col gap-1 pt-0.5">
                                    {canConvertProject && !deal.linkedProjectId && (
                                      <button
                                        type="button"
                                        disabled={convertingDealId === deal.id}
                                        onClick={() =>
                                          void handleDealConversion(
                                            deal.id,
                                            pickText(deal.title, locale),
                                            'project',
                                          )
                                        }
                                        className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1 text-[11.5px] font-medium text-[#0066cc] bg-[#0071e3]/8 rounded-full hover:bg-[#0071e3]/15 disabled:opacity-50 transition-colors whitespace-nowrap dark:text-[#2997ff]"
                                      >
                                        <FolderKanban className="h-3 w-3 shrink-0" />
                                        <span className="truncate">
                                          {t(locale, 'convertDealToProject')}
                                        </span>
                                      </button>
                                    )}
                                    {canConvertContract && !deal.linkedContractId && (
                                      <button
                                        type="button"
                                        disabled={convertingDealId === deal.id}
                                        onClick={() =>
                                          void handleDealConversion(
                                            deal.id,
                                            pickText(deal.title, locale),
                                            'contract',
                                          )
                                        }
                                        className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1 text-[11.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] rounded-full hover:bg-[#e8e8ed] disabled:opacity-50 transition-colors whitespace-nowrap dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                                      >
                                        <FileSignature className="h-3 w-3 shrink-0" />
                                        <span className="truncate">
                                          {t(locale, 'convertDealToContract')}
                                        </span>
                                      </button>
                                    )}
                                    {canConvertQuote && !deal.linkedQuoteId && (
                                      <button
                                        type="button"
                                        disabled={convertingDealId === deal.id}
                                        onClick={() =>
                                          void handleDealConversion(
                                            deal.id,
                                            pickText(deal.title, locale),
                                            'quote',
                                          )
                                        }
                                        className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1 text-[11.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] rounded-full hover:bg-[#e8e8ed] disabled:opacity-50 transition-colors whitespace-nowrap dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                                      >
                                        <Receipt className="h-3 w-3 shrink-0" />
                                        <span className="truncate">
                                          {t(locale, 'convertDealToQuote')}
                                        </span>
                                      </button>
                                    )}
                                    {canConvertOrder && !deal.linkedOrderId && (
                                      <button
                                        type="button"
                                        disabled={convertingDealId === deal.id}
                                        onClick={() =>
                                          void handleDealConversion(
                                            deal.id,
                                            pickText(deal.title, locale),
                                            'order',
                                          )
                                        }
                                        className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1 text-[11.5px] font-medium text-[#0066cc] bg-[#0071e3]/8 rounded-full hover:bg-[#0071e3]/15 disabled:opacity-50 transition-colors whitespace-nowrap dark:text-[#2997ff]"
                                      >
                                        <ArrowRightLeft className="h-3 w-3 shrink-0" />
                                        <span className="truncate">
                                          {t(locale, 'convertDealToOrder')}
                                        </span>
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {stageDeals.length === 0 && (
                        <div className="py-8 text-center text-[12px] text-[#86868b] dark:text-[#8e8e93]">
                          {t(locale, 'noDealsInStage')}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Drag-to-Close Dock (Won / Lost Exit Targets) */}
          {canWriteCrm && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverStage !== 'won') setDragOverStage('won');
                }}
                onDragLeave={(e) => {
                  if (
                    !e.currentTarget.contains(e.relatedTarget as Node | null) &&
                    dragOverStage === 'won'
                  ) {
                    setDragOverStage(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const transferred = e.dataTransfer.getData('text/plain');
                  handleDropOnStage('won', transferred);
                }}
                className={`rounded-[16px] px-4 py-3.5 border-2 border-dashed flex items-center justify-center gap-2 text-[13px] font-medium transition-all ${
                  dragOverStage === 'won'
                    ? 'bg-emerald-100 border-emerald-600 text-emerald-900 scale-[1.01] dark:bg-emerald-500/20 dark:text-emerald-300'
                    : draggedDealId
                      ? 'bg-emerald-50/90 border-emerald-400 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                      : 'bg-emerald-50/40 border-emerald-300/70 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-400'
                }`}
              >
                <Trophy className="w-4 h-4 shrink-0" />
                <span>
                  {locale === 'fa'
                    ? 'بکشید اینجا برای بستن به‌عنوان موفق (Won)'
                    : 'Drop here to close as Won'}
                </span>
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverStage !== 'lost') setDragOverStage('lost');
                }}
                onDragLeave={(e) => {
                  if (
                    !e.currentTarget.contains(e.relatedTarget as Node | null) &&
                    dragOverStage === 'lost'
                  ) {
                    setDragOverStage(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const transferred = e.dataTransfer.getData('text/plain');
                  handleDropOnStage('lost', transferred);
                }}
                className={`rounded-[16px] px-4 py-3.5 border-2 border-dashed flex items-center justify-center gap-2 text-[13px] font-medium transition-all ${
                  dragOverStage === 'lost'
                    ? 'bg-rose-100 border-rose-600 text-rose-900 scale-[1.01] dark:bg-rose-500/20 dark:text-rose-300'
                    : draggedDealId
                      ? 'bg-rose-50/90 border-rose-400 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300'
                      : 'bg-rose-50/40 border-rose-300/70 text-rose-700 dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-400'
                }`}
              >
                <XCircle className="w-4 h-4 shrink-0" />
                <span>
                  {locale === 'fa'
                    ? 'بکشید اینجا برای بستن به‌عنوان ناموفق (Lost)'
                    : 'Drop here to close as Lost'}
                </span>
              </div>
            </div>
          )}
            </>
          ) : (
            /* CLOSED DEALS ARCHIVE (MOBILE CARDS + DESKTOP TABLE) */
            <ResponsiveDataView
              items={closedDeals}
              keyExtractor={(deal) => deal.id}
              emptyState={
                <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] px-6 py-12 text-center text-[13.5px] text-[#6e6e73] dark:bg-[#1c1c1e] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                  {locale === 'fa'
                    ? 'هنوز هیچ فرصت بسته‌شده‌ای (موفق یا ناموفق) ثبت نشده است.'
                    : 'No closed deals (Won or Lost) yet.'}
                </div>
              }
              renderMobileCard={(deal) => {
                const party = partyById.get(deal.partyId);
                const linkedOrder = deal.linkedOrderId
                  ? orderById.get(deal.linkedOrderId)
                  : undefined;
                const lostReasonMatch = deal.notes?.match(
                  /\[(?:علت عدم موفقیت|Lost Reason):\s*([^\]]+)\]/,
                );
                const lostReasonText = lostReasonMatch?.[1]?.trim();

                return (
                  <div
                    onClick={() => setSelectedDealId(deal.id)}
                    className="bg-white border border-[#d2d2d7]/70 rounded-[16px] p-4 space-y-2.5 cursor-pointer active:scale-[0.99] transition-all dark:bg-[#1c1c1e] dark:border-[#38383a]/70"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="font-semibold text-[14px] text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                          {pickText(deal.title, locale)}
                        </div>
                        <div className="text-[12px] text-[#6e6e73] truncate mt-0.5 dark:text-[#a1a1a6]">
                          <span className="font-mono">{deal.code}</span>
                          {party ? ` · ${pickText(party.name, locale)}` : ''}
                        </div>
                      </div>
                      <div className="font-semibold text-[13.5px] text-[#1d1d1f] tabular-nums whitespace-nowrap shrink-0 dark:text-[#f5f5f7]">
                        {formatMoney(deal.valueUsd, currency, locale)}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          deal.stage === 'won'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {deal.stage === 'won' ? (
                          <Trophy className="w-3.5 h-3.5" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5" />
                        )}
                        <span>{t(locale, STAGE_LABEL_KEYS[deal.stage])}</span>
                      </span>
                      <span className="text-[#86868b] tabular-nums dark:text-[#8e8e93]">
                        {formatDate(deal.updatedAt || deal.expectedCloseAt, calendar, locale)}
                      </span>
                    </div>

                    {deal.stage === 'lost' && lostReasonText && (
                      <div className="text-[12px] text-rose-700 bg-rose-50/70 border border-rose-200/70 rounded-[10px] px-2.5 py-1.5 dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30">
                        {lostReasonText}
                      </div>
                    )}

                    {(linkedOrder || deal.linkedProjectId || deal.linkedQuoteId || canWriteCrm) && (
                      <div
                        className="pt-2 border-t border-[#f5f5f7] flex flex-wrap items-center justify-between gap-2 dark:border-[#2c2c2e]"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex flex-wrap gap-1.5 text-[11px] font-mono">
                          {linkedOrder && (
                            <button
                              type="button"
                              onClick={() => openLinkedTarget('order')}
                              className="inline-flex items-center gap-1 text-emerald-700 hover:underline dark:text-emerald-400"
                            >
                              <span>{linkedOrder.number}</span>
                              <ExternalLink className="h-2.5 w-2.5" />
                            </button>
                          )}
                          {deal.linkedProjectId && (
                            <button
                              type="button"
                              onClick={() => openLinkedTarget('project')}
                              className="inline-flex items-center gap-1 text-emerald-700 hover:underline dark:text-emerald-400"
                            >
                              <span>
                                {projectById.get(deal.linkedProjectId)?.code ??
                                  deal.linkedProjectId.slice(0, 8)}
                              </span>
                              <ExternalLink className="h-2.5 w-2.5" />
                            </button>
                          )}
                        </div>
                        {canWriteCrm && (
                          <div className="flex flex-wrap items-center gap-1.5 ms-auto">
                            {deal.stage === 'won' && canConvertOrder && !deal.linkedOrderId && (
                              <button
                                type="button"
                                disabled={convertingDealId === deal.id}
                                onClick={() =>
                                  void handleDealConversion(
                                    deal.id,
                                    pickText(deal.title, locale),
                                    'order',
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11.5px] font-medium text-[#0066cc] bg-[#0071e3]/10 rounded-full disabled:opacity-50 dark:text-[#2997ff]"
                              >
                                <ArrowRightLeft className="w-3 h-3" />
                                <span>{t(locale, 'convertDealToOrder')}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                updateDeal(deal.id, { stage: 'negotiation' });
                                setPipelineScope('open');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11.5px] font-medium text-[#424245] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full dark:text-[#d1d1d6] dark:bg-[#2c2c2e] dark:border-[#38383a]"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>{locale === 'fa' ? 'بازگشایی' : 'Reopen'}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              }}
              renderDesktopTable={() => (
                <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
                  <div className="overflow-x-auto">
                    <table className="w-full text-[13.5px]">
                      <thead>
                        <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                          <th className="text-start font-medium px-5 py-3.5">
                            {locale === 'fa' ? 'فرصت / مشتری' : 'Deal / Party'}
                          </th>
                          <th className="text-start font-medium px-4 py-3.5">
                            {locale === 'fa' ? 'نتیجه' : 'Outcome'}
                          </th>
                          <th className="text-end font-medium px-4 py-3.5">
                            {locale === 'fa' ? 'مبلغ' : 'Value'}
                          </th>
                          <th className="text-start font-medium px-4 py-3.5">
                            {locale === 'fa' ? 'اسناد مرتبط / علت' : 'Linked Docs / Reason'}
                          </th>
                          <th className="text-end font-medium px-5 py-3.5">
                            {t(locale, 'actions')}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                        {closedDeals.map((deal) => {
                          const party = partyById.get(deal.partyId);
                          const linkedOrder = deal.linkedOrderId
                            ? orderById.get(deal.linkedOrderId)
                            : undefined;
                          const lostReasonMatch = deal.notes?.match(
                            /\[(?:علت عدم موفقیت|Lost Reason):\s*([^\]]+)\]/,
                          );
                          const lostReasonText = lostReasonMatch?.[1]?.trim();

                          return (
                            <tr
                              key={deal.id}
                              onClick={() => setSelectedDealId(deal.id)}
                              className="hover:bg-[#f5f5f7]/60 cursor-pointer transition-colors dark:hover:bg-[#2c2c2e]/60"
                            >
                              <td className="px-5 py-3.5 align-top">
                                <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                                  {pickText(deal.title, locale)}
                                </div>
                                <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                                  <span className="font-mono">{deal.code}</span>
                                  {party && (
                                    <>
                                      <span>·</span>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onSelectParty(party.id);
                                        }}
                                        className="text-[#0066cc] hover:underline dark:text-[#2997ff]"
                                      >
                                        {pickText(party.name, locale)}
                                      </button>
                                    </>
                                  )}
                                  {deal.ownerDisplayName && (
                                    <>
                                      <span>·</span>
                                      <span>{deal.ownerDisplayName}</span>
                                    </>
                                  )}
                                </div>
                              </td>
                              <td className="px-4 py-3.5 align-top whitespace-nowrap">
                                <span
                                  className={`inline-flex items-center gap-1 text-[12px] font-semibold ${
                                    deal.stage === 'won'
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-rose-700 dark:text-rose-400'
                                  }`}
                                >
                                  {deal.stage === 'won' ? (
                                    <Trophy className="w-3.5 h-3.5" />
                                  ) : (
                                    <XCircle className="w-3.5 h-3.5" />
                                  )}
                                  <span>{t(locale, STAGE_LABEL_KEYS[deal.stage])}</span>
                                </span>
                                <div className="text-[11px] text-[#86868b] tabular-nums mt-1 dark:text-[#8e8e93]">
                                  {formatDate(deal.updatedAt || deal.expectedCloseAt, calendar, locale)}
                                </div>
                              </td>
                              <td className="px-4 py-3.5 align-top text-end font-semibold text-[#1d1d1f] tabular-nums whitespace-nowrap dark:text-[#f5f5f7]">
                                {formatMoney(deal.valueUsd, currency, locale)}
                              </td>
                              <td
                                className="px-4 py-3.5 align-top"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {deal.stage === 'lost' && lostReasonText && (
                                  <div className="text-[12px] text-rose-700 bg-rose-50/70 border border-rose-200/70 rounded-[10px] px-2.5 py-1 mb-1.5 inline-block dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30">
                                    {lostReasonText}
                                  </div>
                                )}
                                <div className="flex flex-wrap gap-1.5 text-[11px] font-mono">
                                  {linkedOrder && (
                                    <button
                                      type="button"
                                      onClick={() => openLinkedTarget('order')}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-400 dark:hover:bg-emerald-500/25"
                                    >
                                      <span>
                                        {t(locale, 'linkedOrderPrefix')} {linkedOrder.number}
                                      </span>
                                      <ExternalLink className="h-2.5 w-2.5" />
                                    </button>
                                  )}
                                  {deal.linkedProjectId && (
                                    <button
                                      type="button"
                                      onClick={() => openLinkedTarget('project')}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-400 dark:hover:bg-emerald-500/25"
                                    >
                                      <span>
                                        {t(locale, 'linkedProjectPrefix')}{' '}
                                        {projectById.get(deal.linkedProjectId)?.code ??
                                          deal.linkedProjectId.slice(0, 8)}
                                      </span>
                                      <ExternalLink className="h-2.5 w-2.5" />
                                    </button>
                                  )}
                                  {deal.linkedQuoteId && (
                                    <button
                                      type="button"
                                      onClick={() => openLinkedTarget('quote')}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-400 dark:hover:bg-emerald-500/25"
                                    >
                                      <span>
                                        {t(locale, 'linkedQuotePrefix')}{' '}
                                        {quoteById.get(deal.linkedQuoteId)?.number ??
                                          deal.linkedQuoteId.slice(0, 8)}
                                      </span>
                                      <ExternalLink className="h-2.5 w-2.5" />
                                    </button>
                                  )}
                                  {deal.linkedContractId && (
                                    <button
                                      type="button"
                                      onClick={() => openLinkedTarget('contract')}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-400 dark:hover:bg-emerald-500/25"
                                    >
                                      <span>
                                        {t(locale, 'linkedContractPrefix')}{' '}
                                        {deal.linkedContractId.slice(0, 10)}
                                      </span>
                                      <ExternalLink className="h-2.5 w-2.5" />
                                    </button>
                                  )}
                                  {!linkedOrder &&
                                    !deal.linkedProjectId &&
                                    !deal.linkedQuoteId &&
                                    !deal.linkedContractId &&
                                    !lostReasonText && (
                                      <span className="text-[#86868b] font-sans dark:text-[#8e8e93]">—</span>
                                    )}
                                </div>
                              </td>
                              <td
                                className="px-5 py-3.5 align-top text-end whitespace-nowrap"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {canWriteCrm && (
                                  <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                    {deal.stage === 'won' &&
                                      canConvertOrder &&
                                      !deal.linkedOrderId && (
                                        <button
                                          type="button"
                                          disabled={convertingDealId === deal.id}
                                          onClick={() =>
                                            void handleDealConversion(
                                              deal.id,
                                              pickText(deal.title, locale),
                                              'order',
                                            )
                                          }
                                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11.5px] font-medium text-[#0066cc] bg-[#0071e3]/10 hover:bg-[#0071e3]/15 rounded-full disabled:opacity-50 dark:text-[#2997ff]"
                                        >
                                          <ArrowRightLeft className="w-3 h-3" />
                                          <span>{t(locale, 'convertDealToOrder')}</span>
                                        </button>
                                      )}
                                    {deal.stage === 'won' &&
                                      canConvertProject &&
                                      !deal.linkedProjectId && (
                                        <button
                                          type="button"
                                          disabled={convertingDealId === deal.id}
                                          onClick={() =>
                                            void handleDealConversion(
                                              deal.id,
                                              pickText(deal.title, locale),
                                              'project',
                                            )
                                          }
                                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full disabled:opacity-50 dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                                        >
                                          <FolderKanban className="w-3 h-3" />
                                          <span>{t(locale, 'convertDealToProject')}</span>
                                        </button>
                                      )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        updateDeal(deal.id, { stage: 'negotiation' });
                                        setPipelineScope('open');
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11.5px] font-medium text-[#424245] bg-[#f5f5f7] hover:bg-[#e8e8ed] border border-[#d2d2d7] rounded-full dark:text-[#d1d1d6] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:border-[#38383a]"
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                      <span>
                                        {locale === 'fa' ? 'بازگشایی' : 'Reopen'}
                                      </span>
                                    </button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            />
          )}
        </div>
      )}

      {/* VIEW 2: UNIFIED PARTIES DIRECTORY */}
      {viewMode === 'directory' && (
        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          {partiesQuery.items.length === 0 ? (
            <div className="px-6 py-12 text-center text-[14px] text-[#6e6e73] dark:text-[#a1a1a6]">
              {t(locale, 'noResults')}
            </div>
          ) : (
            <>
              {/* Mobile ALWAYS renders clean touch cards; Desktop renders cards when dirDisplayMode === 'cards' */}
              <div
                className={`${
                  dirDisplayMode === 'cards' ? 'grid' : 'grid md:hidden'
                } p-3.5 sm:p-5 grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4 bg-[#f5f5f7]/40 dark:bg-[#2c2c2e]/40`}
              >
                {partiesQuery.items.map((party) => (
                  <div
                    key={party.id}
                    onClick={() => onSelectParty(party.id)}
                    className="bg-white border border-[#d2d2d7]/70 hover:border-[#0071e3]/60 rounded-[16px] p-4 flex flex-col justify-between gap-3 cursor-pointer transition-all hover:shadow-[0_6px_20px_rgba(0,0,0,0.06)] dark:bg-[#1c1c1e] dark:border-[#38383a]/70"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-[14.5px] text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                            {pickText(party.name, locale)}
                          </div>
                          <div className="text-[11.5px] text-[#6e6e73] font-mono truncate mt-0.5 dark:text-[#a1a1a6]">
                            {party.code}
                            {party.email && party.email !== '—' ? ` · ${party.email}` : ''}
                          </div>
                        </div>
                        <span
                          className={`text-[12px] font-semibold tabular-nums shrink-0 ${
                            party.leadScore >= 80
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : party.leadScore >= 50
                                ? 'text-[#0066cc] dark:text-[#2997ff]'
                                : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                          }`}
                        >
                          {party.leadScore}/100
                        </span>
                      </div>

                      <div className="text-[12.5px] text-[#424245] space-y-1 pt-1 border-t border-[#f5f5f7] dark:text-[#d1d1d6] dark:border-[#2c2c2e]">
                        <div className="truncate">
                          {pickText(party.contactName, locale)}
                          {pickText(party.city, locale) && pickText(party.city, locale) !== '—'
                            ? ` · ${pickText(party.city, locale)}`
                            : ''}
                        </div>
                        <div className="flex items-center gap-1.5 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          <Phone className="h-3 w-3 shrink-0" />
                          <span className="font-mono" dir="ltr">
                            {party.phones?.[0]?.number || party.phone}
                          </span>
                        </div>
                        <div className="text-[11.5px] text-[#6e6e73] truncate dark:text-[#a1a1a6]">
                          {party.roles.map(roleLabel).join(' · ')} ·{' '}
                          {tPartySource(locale, party.source)}
                          {party.ownerDisplayName ? ` · ${party.ownerDisplayName}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                      <div className="min-w-0">
                        <div className="text-[10.5px] text-[#86868b] dark:text-[#8e8e93]">
                          {t(locale, 'ltv')}
                        </div>
                        <div className="font-semibold text-[13.5px] text-[#1d1d1f] tabular-nums truncate dark:text-[#f5f5f7]">
                          {formatMoney(party.lifetimeValueUsd, currency, locale)}
                        </div>
                      </div>
                      {canWriteCrm && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openNewDealModal(party.id);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-[12px] font-medium text-[#0066cc] bg-[#0071e3]/8 rounded-full hover:bg-[#0071e3]/15 transition-colors whitespace-nowrap shrink-0 dark:text-[#2997ff]"
                        >
                          <Plus className="h-3 w-3" />
                          <span>{t(locale, 'crmQuickAddDealBtn')}</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {dirDisplayMode !== 'cards' && (
                <div className="hidden md:block overflow-x-auto">
                  <table
                    className={`w-full ${
                      dirDisplayMode === 'compact' ? 'text-[12.5px]' : 'text-[14px]'
                    }`}
                  >
                <thead>
                  <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                    <th
                      className={`text-start font-medium ${
                        dirDisplayMode === 'compact' ? 'px-4 py-2' : 'px-6 py-3.5'
                      }`}
                    >
                      {t(locale, 'name')}
                    </th>
                    <th
                      className={`text-start font-medium ${
                        dirDisplayMode === 'compact' ? 'px-3 py-2' : 'px-4 py-3.5'
                      }`}
                    >
                      {t(locale, 'contact')}
                    </th>
                    <th
                      className={`text-start font-medium ${
                        dirDisplayMode === 'compact' ? 'px-3 py-2' : 'px-4 py-3.5'
                      }`}
                    >
                      {t(locale, 'roles')}
                    </th>
                    <th
                      className={`text-start font-medium ${
                        dirDisplayMode === 'compact' ? 'px-3 py-2' : 'px-4 py-3.5'
                      }`}
                    >
                      {t(locale, 'acquisitionSource')}
                    </th>
                    <th
                      className={`text-start font-medium ${
                        dirDisplayMode === 'compact' ? 'px-3 py-2' : 'px-4 py-3.5'
                      }`}
                    >
                      {t(locale, 'leadScore')}
                    </th>
                    <th
                      className={`text-end font-medium ${
                        dirDisplayMode === 'compact' ? 'px-4 py-2' : 'px-6 py-3.5'
                      }`}
                    >
                      {t(locale, 'ltv')}
                    </th>
                    {canWriteCrm && (
                      <th
                        className={`text-end font-medium w-32 ${
                          dirDisplayMode === 'compact' ? 'px-3 py-2' : 'px-4 py-3.5'
                        }`}
                      >
                        {t(locale, 'actions')}
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                  {partiesQuery.items.map((party) => {
                    const isCompact = dirDisplayMode === 'compact';
                    return (
                      <tr
                        key={party.id}
                        onClick={() => onSelectParty(party.id)}
                        className="hover:bg-[#f5f5f7]/70 cursor-pointer transition-colors dark:hover:bg-[#2c2c2e]/70"
                      >
                        <td className={isCompact ? 'px-4 py-2' : 'px-6 py-4'}>
                          <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                            {pickText(party.name, locale)}
                            {isCompact && (
                              <span className="ms-2 text-[11px] font-mono font-normal text-[#86868b] dark:text-[#8e8e93]">
                                {party.code}
                              </span>
                            )}
                          </div>
                          {!isCompact && (
                            <div className="text-[12px] text-[#6e6e73] font-mono mt-0.5 dark:text-[#a1a1a6]">
                              {party.code}
                              {party.email && party.email !== '—' ? ` · ${party.email}` : ''}
                              {party.ownerDisplayName ? (
                                <span className="font-sans">
                                  {' · '}
                                  {party.ownerDisplayName}
                                </span>
                              ) : null}
                            </div>
                          )}
                        </td>
                        <td
                          className={`${
                            isCompact ? 'px-3 py-2' : 'px-4 py-4'
                          } text-[#424245] dark:text-[#d1d1d6]`}
                        >
                          {isCompact ? (
                            <div className="flex items-center gap-2 whitespace-nowrap">
                              <span className="truncate max-w-[140px]">
                                {pickText(party.contactName, locale)}
                              </span>
                              <span className="font-mono text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]" dir="ltr">
                                {party.phones?.[0]?.number || party.phone}
                              </span>
                            </div>
                          ) : (
                            <>
                              <div>
                                {pickText(party.contactName, locale)}
                                {pickText(party.city, locale) &&
                                pickText(party.city, locale) !== '—' ? (
                                  <>
                                    {' · '}
                                    <span className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                                      {pickText(party.city, locale)}
                                    </span>
                                  </>
                                ) : null}
                              </div>
                              <div className="text-[12px] text-[#6e6e73] mt-0.5 flex flex-wrap items-center gap-1.5 dark:text-[#a1a1a6]">
                                <span className="font-mono" dir="ltr">
                                  {party.phones?.[0]?.number || party.phone}
                                </span>
                                {party.phones?.[0]?.role && (
                                  <span className="text-[#0066cc] dark:text-[#2997ff]">
                                    ({party.phones[0].role})
                                  </span>
                                )}
                                {(party.phones?.length ?? 0) > 1 && (
                                  <span className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                                    +{(party.phones?.length ?? 1) - 1}{' '}
                                    {t(locale, 'crmMorePhonesCount')}
                                  </span>
                                )}
                              </div>
                            </>
                          )}
                        </td>
                        <td
                          className={`${
                            isCompact ? 'px-3 py-2 text-[12px]' : 'px-4 py-4 text-[13px]'
                          } text-[#6e6e73] whitespace-nowrap dark:text-[#a1a1a6]`}
                        >
                          {party.roles.map(roleLabel).join(' · ')}
                        </td>
                        <td
                          className={`${
                            isCompact ? 'px-3 py-2 text-[12px]' : 'px-4 py-4 text-[13px]'
                          } text-[#6e6e73] whitespace-nowrap dark:text-[#a1a1a6]`}
                        >
                          {tPartySource(locale, party.source)}
                        </td>
                        <td
                          className={`${
                            isCompact ? 'px-3 py-2 text-[12px]' : 'px-4 py-4 text-[13px]'
                          } font-medium tabular-nums whitespace-nowrap`}
                        >
                          <span
                            className={
                              party.leadScore >= 80
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : party.leadScore >= 50
                                  ? 'text-[#0066cc] dark:text-[#2997ff]'
                                  : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                            }
                          >
                            {party.leadScore}
                          </span>
                          <span className="text-[#86868b] dark:text-[#8e8e93]"> / 100</span>
                        </td>
                        <td
                          className={`${
                            isCompact ? 'px-4 py-2' : 'px-6 py-4'
                          } text-end font-semibold text-[#1d1d1f] tabular-nums whitespace-nowrap dark:text-[#f5f5f7]`}
                        >
                          {formatMoney(party.lifetimeValueUsd, currency, locale)}
                        </td>
                        {canWriteCrm && (
                          <td className={`${isCompact ? 'px-3 py-2' : 'px-4 py-4'} text-end`}>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openNewDealModal(party.id);
                              }}
                              className={`inline-flex items-center gap-1 font-medium text-[#0066cc] bg-[#0071e3]/8 rounded-full hover:bg-[#0071e3]/15 transition-colors whitespace-nowrap dark:text-[#2997ff] ${
                                isCompact ? 'px-2.5 py-1 text-[11.5px]' : 'px-3 py-1.5 text-[12px]'
                              }`}
                            >
                              <Plus className="h-3 w-3" />
                              <span>{t(locale, 'crmQuickAddDealBtn')}</span>
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                  {partiesQuery.items.length === 0 && (
                    <tr>
                      <td
                        colSpan={canWriteCrm ? 7 : 6}
                        className="px-6 py-12 text-center text-[14px] text-[#6e6e73] dark:text-[#a1a1a6]"
                      >
                        {t(locale, 'noResults')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
                </div>
              )}
            </>
          )}
          <PaginationBar
            page={partiesQuery.page}
            pageSize={partiesQuery.pageSize}
            total={partiesQuery.total}
            totalPages={partiesQuery.totalPages}
            loading={partiesQuery.loading}
            onPageChange={setDirPage}
            onPageSizeChange={setDirPageSize}
          />
        </div>
      )}

      {/* 360° Party Profile Drawer */}
      {selectedParty && (
        <PartyProfileDrawer
          party={selectedParty}
          onClose={() => onSelectParty(null)}
          onCreateDealForParty={(pid) => {
            onSelectParty(null);
            openNewDealModal(pid);
          }}
          onQuickCreateForParty={onQuickCreateForParty}
          onOpenRecord={onOpenRecord}
        />
      )}

      {/* New Deal Modal (with inline New Contact / Caller creation) */}
      {isDealModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setNewDealModalOpen(false)}
        >
          <form
            onSubmit={handleSubmitDeal}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white border border-[#d2d2d7] rounded-[24px] p-6 sm:p-7 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-auto dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <h3 className="font-display text-[20px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'newDeal')}
              </h3>
              <button
                type="button"
                onClick={() => setNewDealModalOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] hover:text-[#1d1d1f] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3.5">
              <div>
                <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'dealTitleLabel')}
                </label>
                <input
                  required
                  value={dealTitle}
                  onChange={(e) => setDealTitle(e.target.value)}
                  placeholder={t(locale, 'dealTitlePlaceholder')}
                  className="w-full px-4 py-2 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </div>

              {/* Contact Mode Switcher: Existing Contact vs Quick New Caller */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[12.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {t(locale, 'selectParty')}
                  </label>
                  <div className="inline-flex items-center gap-0.5 p-0.5 bg-[#ebebef] dark:bg-[#2c2c2e] rounded-full">
                    <button
                      type="button"
                      onClick={() => setDealPartyMode('existing')}
                      className={`px-3 py-1 text-[11.5px] font-medium rounded-full transition-all whitespace-nowrap ${
                        dealPartyMode === 'existing'
                          ? 'bg-white text-[#1d1d1f] shadow-[0_1px_3px_rgba(0,0,0,0.08)] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                          : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                      }`}
                    >
                      {t(locale, 'crmExistingPartyTab')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDealPartyMode('new')}
                      className={`inline-flex items-center gap-1 px-3 py-1 text-[11.5px] font-medium rounded-full transition-all whitespace-nowrap ${
                        dealPartyMode === 'new'
                          ? 'bg-white text-[#0066cc] shadow-[0_1px_3px_rgba(0,0,0,0.08)] dark:bg-[#1c1c1e] dark:text-[#2997ff]'
                          : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                      }`}
                    >
                      <UserPlus className="h-3 w-3" />
                      <span>{t(locale, 'crmQuickNewPartyTab')}</span>
                    </button>
                  </div>
                </div>

                {dealPartyMode === 'existing' ? (
                  <SearchableSelect<Party>
                    resource="parties"
                    value={dealPartyId}
                    onChange={(id) => setDealPartyId(id)}
                    selectedLabel={(() => {
                      const p = partyById.get(dealPartyId);
                      return p ? pickText(p.name, locale) : undefined;
                    })()}
                    selectedSublabel={partyById.get(dealPartyId)?.code}
                    placeholder={t(locale, 'selectParty')}
                    getOptionId={(p) => p.id}
                    getOptionLabel={(p) => pickText(p.name, locale)}
                    getOptionSublabel={(p) =>
                      `${p.code}${p.phone && p.phone !== '—' ? ` · ${p.phone}` : ''}`
                    }
                  />
                ) : (
                  <div className="p-3.5 bg-[#f5f5f7]/80 border border-[#d2d2d7]/70 rounded-[18px] space-y-2.5 dark:bg-[#2c2c2e]/80 dark:border-[#38383a]/70">
                    <p className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      {t(locale, 'crmQuickPartyHint')}
                    </p>
                    <input
                      required
                      value={quickPartyName}
                      onChange={(e) => setQuickPartyName(e.target.value)}
                      placeholder={t(locale, 'crmQuickPartyNamePh')}
                      className="w-full px-3.5 py-2 text-[13.5px] text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        dir="ltr"
                        value={quickPartyPhone}
                        onChange={(e) => setQuickPartyPhone(e.target.value)}
                        placeholder={t(locale, 'crmQuickPartyPhonePh')}
                        className="w-full px-3.5 py-2 text-[13px] font-mono text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                      />
                      <select
                        value={quickPartySource}
                        onChange={(e) =>
                          setQuickPartySource(e.target.value as PartySource)
                        }
                        className="w-full px-3.5 py-2 text-[13px] text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                      >
                        {PARTY_SOURCES.map((src) => (
                          <option key={src} value={src}>
                            {tPartySource(locale, src)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <input
                      value={quickPartyContact}
                      onChange={(e) => setQuickPartyContact(e.target.value)}
                      placeholder={t(locale, 'contact')}
                      className="w-full px-3.5 py-1.5 text-[13px] text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {t(locale, 'dealValueLabel')} ({currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    dir="ltr"
                    value={dealAmount}
                    onChange={(e) => setDealAmount(e.target.value)}
                    placeholder={t(locale, 'crmOptionalValuePh')}
                    className="w-full px-4 py-2 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 tabular-nums transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
                <div>
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {t(locale, 'dealProbabilityLabel')}
                  </label>
                  <input
                    required
                    type="number"
                    min={0}
                    max={100}
                    dir="ltr"
                    value={dealProbability}
                    onChange={(e) => {
                      setDealProbability(e.target.value);
                      setDealProbTouched(true);
                    }}
                    className="w-full px-4 py-2 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 tabular-nums transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {t(locale, 'pipelineStageLabel')}
                  </label>
                  <select
                    value={dealStage}
                    onChange={(e) => {
                      const nextStage = e.target.value as DealStage;
                      setDealStage(nextStage);
                      if (!dealProbTouched) {
                        setDealProbability(String(STAGE_DEFAULT_PROB[nextStage]));
                      }
                    }}
                    className="w-full px-3.5 py-2 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  >
                    {ALL_STAGES.map((st) => (
                      <option key={st} value={st}>
                        {t(locale, STAGE_LABEL_KEYS[st])}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {t(locale, 'expectedCloseLabel')}
                  </label>
                  <DatePicker
                    value={dealCloseDate}
                    onChange={setDealCloseDate}
                    required
                    className="w-full px-3.5 py-2 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
              </div>

              {canManageOwners && (
                <div>
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {locale === 'fa' ? 'کاربر مسئول' : 'Record Owner'}
                  </label>
                  <select
                    value={dealOwnerUserId}
                    onChange={(e) => setDealOwnerUserId(e.target.value)}
                    className="w-full px-3.5 py-2 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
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

              <div>
                <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'notesLabel')}
                </label>
                <textarea
                  rows={2}
                  value={dealNotes}
                  onChange={(e) => setDealNotes(e.target.value)}
                  placeholder={t(locale, 'notePlaceholder')}
                  className="w-full px-4 py-2.5 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[18px] focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setNewDealModalOpen(false)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={creatingDeal}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
              >
                {creatingDeal
                  ? t(locale, 'creatingEllipsis')
                  : t(locale, 'create')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* New Party Modal (with optional instant Sales Pipeline entry) */}
      {newPartyModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={onCloseNewPartyModal}
        >
          <form
            onSubmit={handleSubmitParty}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white border border-[#d2d2d7] rounded-[24px] p-6 sm:p-7 space-y-5 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-auto dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <h3 className="font-display text-[20px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'newParty')}
              </h3>
              <button
                type="button"
                onClick={onCloseNewPartyModal}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] hover:text-[#1d1d1f] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3.5">
              <div>
                <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                  {t(locale, 'partyNameLabel')}
                </label>
                <input
                  required
                  value={locale === 'fa' ? nameFa : nameEn}
                  onChange={(e) =>
                    locale === 'fa'
                      ? setNameFa(e.target.value)
                      : setNameEn(e.target.value)
                  }
                  className="w-full px-4 py-2 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'contact')}
                  </label>
                  <input
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    className="w-full px-4 py-2 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
                <div>
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'city')}
                  </label>
                  <input
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-4 py-2 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                  {t(locale, 'emailLabel')}
                </label>
                <input
                  type="email"
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-4 py-2 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </div>

              <div className="space-y-2 p-3.5 bg-[#f5f5f7]/80 rounded-[16px] dark:bg-[#2c2c2e]/80">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[12.5px] font-medium text-[#1d1d1f] inline-flex items-center gap-1.5 dark:text-[#f5f5f7]">
                    <Phone className="h-3.5 w-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                    <span>{t(locale, 'crmPhoneNumbersTitle')}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setPhoneRows((prev) => [
                        ...prev,
                        { number: '', role: '', contactPerson: '' },
                      ])
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11.5px] font-medium text-[#0066cc] bg-white border border-[#d2d2d7] rounded-full hover:border-[#0071e3] whitespace-nowrap dark:text-[#2997ff] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                  >
                    <Plus className="h-3 w-3" />
                    <span>{t(locale, 'crmAddPhoneBtn')}</span>
                  </button>
                </div>

                <div className="space-y-2 max-h-44 overflow-y-auto pe-1">
                  {phoneRows.map((row, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-12 gap-2 items-center"
                    >
                      <input
                        dir="ltr"
                        value={row.number}
                        onChange={(e) => {
                          const val = e.target.value;
                          setPhoneRows((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, number: val } : item,
                            ),
                          );
                        }}
                        placeholder={t(locale, 'crmPhoneNumberPh')}
                        className="col-span-5 px-3 py-1.5 text-[12.5px] font-mono text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                      />
                      <input
                        value={row.role}
                        onChange={(e) => {
                          const val = e.target.value;
                          setPhoneRows((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, role: val } : item,
                            ),
                          );
                        }}
                        placeholder={t(locale, 'crmPhoneRolePh')}
                        className="col-span-6 px-3 py-1.5 text-[12.5px] text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                      />
                      {phoneRows.length > 1 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setPhoneRows((prev) =>
                              prev.filter((_, i) => i !== idx),
                            )
                          }
                          aria-label={t(locale, 'cancel')}
                          className="col-span-1 flex items-center justify-center text-[#86868b] hover:text-rose-600 dark:text-[#8e8e93] dark:hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <span className="col-span-1" />
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'roles')}
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as PartyRole)}
                    className="w-full px-4 py-2 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  >
                    <option value="lead">{t(locale, 'roleLead')}</option>
                    <option value="customer">{t(locale, 'roleCustomer')}</option>
                    <option value="vendor">{t(locale, 'roleVendor')}</option>
                    <option value="partner">{t(locale, 'rolePartner')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(locale, 'acquisitionSource')}
                  </label>
                  <select
                    value={partySource}
                    onChange={(e) =>
                      setPartySource(e.target.value as PartySource)
                    }
                    className="w-full px-4 py-2 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  >
                    {PARTY_SOURCES.map((src) => (
                      <option key={src} value={src}>
                        {tPartySource(locale, src)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {canManageOwners && (
                <div>
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {locale === 'fa' ? 'کاربر مسئول' : 'Record Owner'}
                  </label>
                  <select
                    value={partyOwnerUserId}
                    onChange={(e) => setPartyOwnerUserId(e.target.value)}
                    className="w-full px-4 py-2 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  >
                    <option value="">
                      {locale === 'fa' ? 'خودکار (شما)' : 'Auto (You)'}
                    </option>
                    {teamOwners.map((owner) => (
                      <option key={owner.userId} value={owner.userId}>
                        {owner.fullName}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Optional: Also open a Sales Opportunity in Pipeline */}
              <div className="pt-1 border-t border-[#e8e8ed] dark:border-[#2c2c2e]">
                <label className="flex items-start gap-2.5 cursor-pointer select-none py-1.5">
                  <input
                    type="checkbox"
                    checked={alsoCreateDeal}
                    onChange={(e) => setAlsoCreateDeal(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-[#0071e3] cursor-pointer"
                  />
                  <span className="min-w-0">
                    <span className="block text-[13px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {t(locale, 'crmAlsoCreateDealToggle')}
                    </span>
                    <span className="block text-[11.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                      {t(locale, 'crmAlsoCreateDealHint')}
                    </span>
                  </span>
                </label>

                {alsoCreateDeal && (
                  <div className="mt-2.5 p-3.5 bg-[#f5f5f7]/80 border border-[#d2d2d7]/70 rounded-[18px] space-y-3 dark:bg-[#2c2c2e]/80 dark:border-[#38383a]/70">
                    <div>
                      <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                        {t(locale, 'dealTitleLabel')}
                      </label>
                      <input
                        required
                        value={partyDealTitle}
                        onChange={(e) => setPartyDealTitle(e.target.value)}
                        placeholder={t(locale, 'dealTitlePlaceholder')}
                        className="w-full px-3.5 py-2 text-[13.5px] text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                          {t(locale, 'dealValueLabel')} ({currency})
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          dir="ltr"
                          value={partyDealAmount}
                          onChange={(e) => setPartyDealAmount(e.target.value)}
                          placeholder={t(locale, 'crmOptionalValuePh')}
                          className="w-full px-3.5 py-2 text-[13px] text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] tabular-nums dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                        />
                      </div>
                      <div>
                        <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                          {t(locale, 'pipelineStageLabel')}
                        </label>
                        <select
                          value={partyDealStage}
                          onChange={(e) =>
                            setPartyDealStage(e.target.value as DealStage)
                          }
                          className="w-full px-3 py-2 text-[13px] text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                        >
                          {ALL_STAGES.map((st) => (
                            <option key={st} value={st}>
                              {t(locale, STAGE_LABEL_KEYS[st])}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                        {t(locale, 'expectedCloseLabel')}
                      </label>
                      <DatePicker
                        value={partyDealCloseDate}
                        onChange={setPartyDealCloseDate}
                        className="w-full px-3.5 py-2 text-[13px] text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                      />
                    </div>

                    <div>
                      <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                        {t(locale, 'notesLabel')}
                      </label>
                      <textarea
                        rows={2}
                        value={partyDealNotes}
                        onChange={(e) => setPartyDealNotes(e.target.value)}
                        placeholder={t(locale, 'notePlaceholder')}
                        className="w-full px-3.5 py-2 text-[13px] text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-[14px] focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onCloseNewPartyModal}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={creatingParty}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] transition-all disabled:opacity-60"
              >
                {creatingParty
                  ? t(locale, 'creatingEllipsis')
                  : t(locale, 'create')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Duplicate Parties Detection & Merge */}
      {dupModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setDupModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-5 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6 dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <div>
                <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'crmFindDuplicatesBtn')}
                </h3>
                <p className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                  {t(locale, 'crmDuplicatesDesc')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDupModalOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {dupLoading ? (
              <div className="py-10 text-center text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {t(locale, 'loadingMembers')}
              </div>
            ) : dupGroups.length === 0 ? (
              <div className="py-10 text-center text-[13.5px] text-emerald-700 bg-emerald-50/70 rounded-[16px] dark:text-emerald-400 dark:bg-emerald-500/15">
                {t(locale, 'crmNoDuplicatesFound')}
              </div>
            ) : (
              <div className="space-y-4 max-h-[60vh] overflow-y-auto pe-1">
                {dupGroups.map((group, idx) => {
                  const chosenPrimaryId =
                    primaryByGroup[idx] ?? group.parties[0]?.id ?? '';
                  return (
                    <div
                      key={`${group.reason}-${group.matchValue}-${idx}`}
                      className="border border-[#d2d2d7]/70 rounded-[16px] p-4 space-y-3 dark:border-[#38383a]/70"
                    >
                      <div className="flex items-center justify-between text-[12px]">
                        <span className="font-semibold text-[#0066cc] dark:text-[#2997ff]">
                          {t(locale, `crmDupReason_${group.reason}` as UiKey)}
                        </span>
                        <span className="font-mono text-[#6e6e73] dark:text-[#a1a1a6]" dir="ltr">
                          {group.matchValue}
                        </span>
                      </div>

                      <div className="space-y-2">
                        {group.parties.map((party) => {
                          const isPrimary = party.id === chosenPrimaryId;
                          return (
                            <div
                              key={party.id}
                              className={`flex flex-wrap items-center justify-between gap-2 p-3 rounded-[12px] border ${
                                isPrimary
                                  ? 'bg-[#0071e3]/[0.05] border-[#0071e3]/50'
                                  : 'bg-[#f5f5f7]/60 border-[#d2d2d7]/50 dark:bg-[#2c2c2e]/60 dark:border-[#38383a]/50'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="text-[13.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                                  {pickText(party.name, locale)}{' '}
                                  <span className="font-mono text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                                    ({party.code})
                                  </span>
                                </div>
                                <div className="text-[12px] text-[#6e6e73] font-mono dark:text-[#a1a1a6]">
                                  {party.email} · {party.phone}
                                </div>
                              </div>

                              <div className="flex items-center gap-2">
                                {isPrimary ? (
                                  <span className="px-3 py-1 text-[11.5px] font-medium text-[#0066cc] bg-white border border-[#0071e3]/40 rounded-full dark:text-[#2997ff] dark:bg-[#1c1c1e]">
                                    {t(locale, 'crmPrimaryRecordBadge')}
                                  </span>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPrimaryByGroup((prev) => ({
                                          ...prev,
                                          [idx]: party.id,
                                        }))
                                      }
                                      className="px-3 py-1 text-[11.5px] font-medium text-[#424245] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] dark:text-[#d1d1d6] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366]"
                                    >
                                      {t(locale, 'crmKeepAsPrimaryBtn')}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={mergingId === party.id}
                                      onClick={() =>
                                        void handleMergePair(chosenPrimaryId, party.id)
                                      }
                                      className="px-3 py-1 text-[11.5px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-50"
                                    >
                                      {t(locale, 'crmMergeIntoPrimaryBtn')}
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: CSV Import Parties */}
      {csvModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setCsvModalOpen(false)}
        >
          <form
            onSubmit={handleImportPartiesCsv}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6 dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'csvImportPartiesTitle')}
              </h3>
              <button
                type="button"
                onClick={() => setCsvModalOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="text-[12px] text-[#6e6e73] font-mono bg-[#f5f5f7] p-3 rounded-[12px] dark:text-[#a1a1a6] dark:bg-[#2c2c2e]" dir="ltr">
              name, contactName, email, phone, city, roles, source
            </div>

            <div>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  file.text().then((txt) => setCsvText(txt));
                }}
                className="text-[12.5px] text-[#424245] dark:text-[#d1d1d6]"
              />
            </div>

            <textarea
              rows={6}
              required
              dir="ltr"
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={t(locale, 'csvPastePlaceholder')}
              className="w-full px-4 py-2.5 text-[12.5px] font-mono bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[18px] focus:bg-white focus:outline-none focus:border-[#0071e3] resize-none dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
            />

            {csvResult && (
              <div className="p-3.5 bg-[#f5f5f7] rounded-[14px] space-y-1 text-[12.5px] dark:bg-[#2c2c2e]">
                <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'csvImportResultLabel')}: {csvResult.importedCount} ·{' '}
                  {t(locale, 'csvSkippedLabel')}: {csvResult.skippedCount}
                </div>
                {csvResult.errors.slice(0, 5).map((err, i) => (
                  <div key={i} className="text-rose-700 font-mono text-[11.5px] dark:text-rose-400">
                    #{err.row}: {err.message}
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCsvModalOpen(false)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                {t(locale, 'close')}
              </button>
              <button
                type="submit"
                disabled={csvImporting || !csvText.trim()}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
              >
                {csvImporting ? t(locale, 'savingEllipsis') : t(locale, 'csvImportBtn')}
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Slide-Over Deal Detail Drawer (Opposite Main Sidebar) */}
      {selectedDeal && (
        <DealDetailDrawer
          deal={selectedDeal}
          canWrite={canWriteCrm}
          canManageOwners={canManageOwners}
          canConvertQuote={canConvertQuote}
          canConvertOrder={canConvertOrder}
          canConvertContract={canConvertContract}
          canConvertProject={canConvertProject}
          converting={convertingDealId === selectedDeal.id}
          onClose={() => setSelectedDealId(null)}
          onOpenParty={(pid) => onSelectParty(pid)}
          onConvert={(kind) =>
            void handleDealConversion(
              selectedDeal.id,
              pickText(selectedDeal.title, locale),
              kind,
            )
          }
          onOpenLinkedTarget={openLinkedTarget}
          onDelete={(id) => deleteDeal(id)}
        />
      )}

      {/* Lost Reason Modal when closing a deal as Lost */}
      {lostReasonTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
          onClick={() => setLostReasonTarget(null)}
        >
          <form
            onSubmit={handleConfirmLostDeal}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <div className="min-w-0">
                <h3 className="font-display text-[18px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {locale === 'fa'
                    ? 'ثبت علت عدم موفقیت فرصت'
                    : 'Close Deal as Lost'}
                </h3>
                <div className="text-[12.5px] text-[#6e6e73] truncate mt-0.5 dark:text-[#a1a1a6]">
                  {lostReasonTarget.title}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLostReasonTarget(null)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] shrink-0 dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                {locale === 'fa' ? 'علت اصلی (اختیاری)' : 'Primary reason (optional)'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {LOST_REASON_PRESETS.map((preset) => {
                  const active = lostReasonChoice === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        setLostReasonChoice((prev) =>
                          prev === preset.id ? '' : preset.id,
                        )
                      }
                      className={`px-3 py-1.5 text-[12px] font-medium rounded-full border transition-colors ${
                        active
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-[#f5f5f7] text-[#424245] border-[#d2d2d7] hover:border-rose-400 dark:bg-[#2c2c2e] dark:text-[#d1d1d6] dark:border-[#38383a]'
                      }`}
                    >
                      {locale === 'fa' ? preset.fa : preset.en}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                {locale === 'fa' ? 'توضیح تکمیلی (اختیاری)' : 'Additional note (optional)'}
              </label>
              <textarea
                rows={2}
                value={lostReasonNote}
                onChange={(e) => setLostReasonNote(e.target.value)}
                placeholder={
                  locale === 'fa'
                    ? 'مثلاً مشتری برای فصل آینده درخواست پیگیری مجدد داد...'
                    : 'e.g., Client asked to revisit next quarter...'
                }
                className="w-full px-3.5 py-2.5 text-[13px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[16px] focus:bg-white focus:outline-none focus:border-[#0071e3] resize-none dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setLostReasonTarget(null)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-[13px] font-medium text-white bg-rose-600 rounded-full hover:bg-rose-700"
              >
                {locale === 'fa' ? 'ثبت ناموفق' : 'Mark Lost'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Safe Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(pendingDeleteDeal)}
        locale={locale}
        title={locale === 'fa' ? 'حذف فرصت فروش؟' : 'Delete this deal?'}
        description={
          pendingDeleteDeal
            ? locale === 'fa'
              ? `فرصت «${pendingDeleteDeal.title}» به‌صورت دائمی حذف می‌شود.`
              : `"${pendingDeleteDeal.title}" will be permanently removed from the pipeline.`
            : undefined
        }
        onCancel={() => setPendingDeleteDeal(null)}
        onConfirm={() => {
          if (pendingDeleteDeal) {
            deleteDeal(pendingDeleteDeal.id);
            if (selectedDealId === pendingDeleteDeal.id) setSelectedDealId(null);
          }
          setPendingDeleteDeal(null);
        }}
      />
    </div>
  );
}
