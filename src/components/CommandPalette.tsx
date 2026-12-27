import { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  CheckSquare,
  FileSignature,
  FileText,
  Folder,
  FolderKanban,
  HardDrive,
  Loader2,
  Package,
  Plus,
  Search,
  ShoppingCart,
  Sparkles,
  User,
  Users,
  X,
} from 'lucide-react';
import type { GlobalSearchResult } from '../lib/api';
import { formatMoney, pickText } from '../lib/format';
import { isTauriDesktop } from '../lib/desktopBridge';
import { t, tModuleCategory, tModuleName, translateError } from '../lib/i18n';
import { canAccessNavSection } from '../lib/permissions';
import { useWorkspace } from '../store/useWorkspaceStore';
import type { NavSection } from '../types/os';

export type CommandQuickAction =
  | 'new_party'
  | 'new_deal'
  | 'new_order'
  | 'new_quote'
  | 'new_project'
  | 'new_task'
  | 'open_desktop_settings';

export interface CommandNavigateTarget {
  section: NavSection;
  kind?: GlobalSearchResult['kind'];
  entityId?: string;
  partyId?: string;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (target: CommandNavigateTarget) => void;
  onQuickAction?: (action: CommandQuickAction) => void;
  onAskAgent?: (prompt: string) => void;
}

interface SearchHit {
  id: string;
  label: string;
  meta: string;
  section: NavSection;
  kind?: GlobalSearchResult['kind'];
  entityId?: string;
  partyId?: string;
  quickAction?: CommandQuickAction;
  aiPrompt?: string;
}

export function CommandPalette({
  open,
  onClose,
  onNavigate,
  onQuickAction,
  onAskAgent,
}: CommandPaletteProps) {
  const {
    state,
    user,
    publicPlatformConfig,
    hasPermission,
    isModuleEnabled,
    searchGlobal,
  } = useWorkspace();
  const effectiveIsPlatformAdmin =
    Boolean(user?.isPlatformAdmin) &&
    !isTauriDesktop() &&
    !publicPlatformConfig?.isDesktop;
  const { locale, currency } = state.config;
  const isFa = locale === 'fa';

  const [query, setQuery] = useState('');
  const [serverResults, setServerResults] = useState<GlobalSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setServerResults([]);
      setSearching(false);
      setSearchError(null);
      setSelectedIndex(0);
    }
  }, [open]);

  // Debounced live database RBAC-scoped search
  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setServerResults([]);
      setSearching(false);
      setSearchError(null);
      return;
    }

    let cancelled = false;
    setSearching(true);
    setSearchError(null);

    const timer = window.setTimeout(() => {
      searchGlobal(trimmed)
        .then((results) => {
          if (!cancelled) {
            setServerResults(results);
            setSelectedIndex(0);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setSearchError(
              err instanceof Error ? err.message : 'Search unavailable.',
            );
            setServerResults([]);
          }
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query, searchGlobal]);

  const quickActionHits = useMemo<SearchHit[]>(() => {
    if (!onQuickAction) return [];
    const q = query.trim().toLowerCase();
    const candidates: Array<SearchHit & { keywords: string; allowed: boolean }> = [
      {
        id: 'qa_new_party',
        label: isFa ? 'ثبت مشتری / طرف‌حساب جدید' : 'New Customer / Party',
        meta: isFa ? 'عملیات سریع · CRM' : 'Quick Action · CRM',
        section: 'crm',
        quickAction: 'new_party',
        keywords: 'new customer party lead contact مشتری جدید طرف حساب مخاطب ثبت',
        allowed: isModuleEnabled('crm') && hasPermission('crm:write'),
      },
      {
        id: 'qa_new_deal',
        label: isFa ? 'ثبت فرصت فروش جدید' : 'New Sales Opportunity',
        meta: isFa ? 'عملیات سریع · قیف فروش' : 'Quick Action · Pipeline',
        section: 'crm',
        quickAction: 'new_deal',
        keywords: 'new deal opportunity lead pipeline فرصت فروش جدید سرنخ قیف استعلام',
        allowed: isModuleEnabled('crm') && hasPermission('crm:write'),
      },
      {
        id: 'qa_new_order',
        label: isFa ? 'ثبت سفارش فروش جدید' : 'New Sales Order',
        meta: isFa ? 'عملیات سریع · فروش' : 'Quick Action · Sales',
        section: 'sales',
        quickAction: 'new_order',
        keywords: 'new order sales invoice سفارش فروش جدید ثبت فاکتور',
        allowed: isModuleEnabled('sales') && hasPermission('sales:write'),
      },
      {
        id: 'qa_new_quote',
        label: isFa ? 'صدور پیش‌فاکتور جدید' : 'New Quote / Proforma',
        meta: isFa ? 'عملیات سریع · مالی' : 'Quick Action · Finance',
        section: 'finance',
        quickAction: 'new_quote',
        keywords: 'new quote proforma estimate پیش فاکتور پیش‌فاکتور جدید مالی',
        allowed: isModuleEnabled('finance') && hasPermission('sales:write'),
      },
      {
        id: 'qa_new_project',
        label: isFa ? 'ایجاد پروژه جدید' : 'New Project',
        meta: isFa ? 'عملیات سریع · پروژه‌ها' : 'Quick Action · Projects',
        section: 'projects',
        quickAction: 'new_project',
        keywords: 'new project task پروژه جدید ایجاد',
        allowed: isModuleEnabled('projects') && hasPermission('projects:write'),
      },
      {
        id: 'qa_new_task',
        label: isFa ? 'ثبت وظیفه / پیگیری جدید' : 'New Task / Follow-up',
        meta: isFa ? 'عملیات سریع · وظایف' : 'Quick Action · Tasks',
        section: 'tasks',
        quickAction: 'new_task',
        keywords: 'new task todo follow up وظیفه تسک پیگیری جدید',
        allowed: isModuleEnabled('projects') && hasPermission('projects:write'),
      },
      {
        id: 'qa_desktop_settings',
        label: isFa
          ? 'نسخه دسکتاپ، بروزرسانی و پشتیبان‌گیری'
          : 'Desktop Edition, Updates & Backup',
        meta: isFa ? 'تنظیمات · بکاپ' : 'Settings · Backup',
        section: 'settings',
        quickAction: 'open_desktop_settings',
        keywords:
          'desktop update backup restore offline دسکتاپ آپدیت بروزرسانی بکاپ پشتیبان بازیابی آفلاین',
        allowed: hasPermission('settings:manage'),
      },
    ];

    return candidates
      .filter(
        (item) =>
          item.allowed &&
          (!q ||
            item.label.toLowerCase().includes(q) ||
            item.keywords.toLowerCase().includes(q)),
      )
      .map(({ keywords: _k, allowed: _a, ...hit }) => hit);
  }, [onQuickAction, query, isFa, isModuleEnabled, hasPermission]);

  const moduleShortcuts = useMemo<SearchHit[]>(() => {
    const q = query.trim().toLowerCase();
    const list: SearchHit[] = [];

    for (const mod of state.modules.filter(
      (m) =>
        m.enabled &&
        canAccessNavSection(m.id, hasPermission, isModuleEnabled, user?.isPlatformAdmin),
    )) {
      const label = tModuleName(locale, mod.id);
      if (!q || label.toLowerCase().includes(q) || mod.id.includes(q)) {
        list.push({
          id: `mod_${mod.id}`,
          label,
          meta: tModuleCategory(locale, mod.id),
          section: mod.id,
        });
      }
    }

    const contractsLabel = t(locale, 'contractsNav');
    if (
      canAccessNavSection('contracts', hasPermission, isModuleEnabled, user?.isPlatformAdmin) &&
      (!q || contractsLabel.toLowerCase().includes(q) || 'contracts'.includes(q))
    ) {
      list.push({
        id: 'nav_contracts',
        label: contractsLabel,
        meta: t(locale, 'systemGroup'),
        section: 'contracts',
      });
    }

    const filesLabel = t(locale, 'filesNav');
    if (
      canAccessNavSection('files', hasPermission, isModuleEnabled, user?.isPlatformAdmin) &&
      (!q || filesLabel.toLowerCase().includes(q) || 'files'.includes(q))
    ) {
      list.push({
        id: 'nav_files',
        label: filesLabel,
        meta: t(locale, 'systemGroup'),
        section: 'files',
      });
    }

    if (!q) {
      list.push({
        id: 'nav_settings',
        label: t(locale, 'settings'),
        meta: t(locale, 'searchSettingsMeta'),
        section: 'settings',
      });
      if (effectiveIsPlatformAdmin) {
        list.push({
          id: 'nav_platform',
          label: t(locale, 'platformAdmin'),
          meta: t(locale, 'searchPlatformMeta'),
          section: 'platform',
        });
      }
    }

    return list;
  }, [query, state.modules, locale, effectiveIsPlatformAdmin, hasPermission, isModuleEnabled]);

  const hits = useMemo<SearchHit[]>(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      return [...quickActionHits, ...moduleShortcuts].slice(0, 14);
    }

    const dbHits: SearchHit[] = serverResults.map((r) => {
      const label = pickText({ fa: r.titleFa, en: r.titleEn }, locale);
      const baseMeta = pickText({ fa: r.subtitleFa, en: r.subtitleEn }, locale);
      const meta =
        r.amountUsd !== undefined
          ? `${baseMeta} · ${formatMoney(r.amountUsd, currency, locale)}`
          : baseMeta;
      return {
        id: r.id,
        label,
        meta,
        section: r.section,
        kind: r.kind,
        entityId: r.entityId,
        partyId: r.partyId,
      };
    });

    const aiHit: SearchHit[] =
      onAskAgent && !publicPlatformConfig?.isDesktop && trimmed.length >= 2
        ? [
            {
              id: 'ai_ask_query',
              label: isFa
                ? `${t(locale, 'aiCmdAskPrefix')}: «${trimmed}»`
                : `${t(locale, 'aiCmdAskPrefix')}: "${trimmed}"`,
              meta: t(locale, 'aiCmdMeta'),
              section: 'overview',
              aiPrompt: trimmed,
            },
          ]
        : [];

    if (dbHits.length === 0 && quickActionHits.length === 0) {
      return [...aiHit, ...moduleShortcuts.slice(0, 4)].slice(0, 16);
    }

    return [
      ...quickActionHits.slice(0, 3),
      ...dbHits.slice(0, 10),
      ...aiHit,
      ...moduleShortcuts.slice(0, 3),
    ].slice(0, 16);
  }, [
    query,
    quickActionHits,
    serverResults,
    moduleShortcuts,
    currency,
    locale,
    onAskAgent,
    publicPlatformConfig?.isDesktop,
    isFa,
  ]);

  const executeHit = (hit: SearchHit) => {
    if (hit.aiPrompt && onAskAgent) {
      onAskAgent(hit.aiPrompt);
    } else if (hit.quickAction && onQuickAction) {
      onQuickAction(hit.quickAction);
    } else {
      onNavigate({
        section: hit.section,
        kind: hit.kind,
        entityId: hit.entityId,
        partyId: hit.partyId,
      });
    }
    onClose();
  };

  const renderHitIcon = (hit: SearchHit) => {
    if (hit.aiPrompt) {
      return (
        <span className="w-6 h-6 rounded-full bg-[#0071e3]/12 text-[#0071e3] inline-flex items-center justify-center shrink-0 dark:bg-[#2997ff]/15 dark:text-[#2997ff]">
          <Sparkles className="w-3.5 h-3.5" />
        </span>
      );
    }
    if (hit.quickAction) {
      return (
        <span className="w-6 h-6 rounded-full bg-[#0071e3]/10 text-[#0071e3] inline-flex items-center justify-center shrink-0 dark:text-[#2997ff]">
          {hit.quickAction === 'open_desktop_settings' ? (
            <HardDrive className="w-3.5 h-3.5" />
          ) : (
            <Plus className="w-3.5 h-3.5" />
          )}
        </span>
      );
    }
    if (!hit.kind) return null;
    const iconCls = 'w-3.5 h-3.5 text-[#6e6e73] dark:text-[#a1a1a6]';
    const iconEl = (() => {
      switch (hit.kind) {
        case 'party':
          return <User className={iconCls} />;
        case 'deal':
          return <Briefcase className={iconCls} />;
        case 'order':
          return <ShoppingCart className={iconCls} />;
        case 'invoice':
          return <FileText className={iconCls} />;
        case 'catalog':
          return <Package className={iconCls} />;
        case 'project':
          return <FolderKanban className={iconCls} />;
        case 'task':
          return <CheckSquare className={iconCls} />;
        case 'employee':
          return <Users className={iconCls} />;
        case 'contract':
          return <FileSignature className={iconCls} />;
        default:
          return <Folder className={iconCls} />;
      }
    })();
    return (
      <span className="w-6 h-6 rounded-full bg-[#f5f5f7] inline-flex items-center justify-center shrink-0 dark:bg-[#2c2c2e]">
        {iconEl}
      </span>
    );
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (hits.length ? (prev + 1) % hits.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          hits.length ? (prev - 1 + hits.length) % hits.length : 0,
        );
      } else if (e.key === 'Enter' && hits[selectedIndex]) {
        e.preventDefault();
        executeHit(hits[selectedIndex]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, hits, selectedIndex, onNavigate, onQuickAction, onAskAgent]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 backdrop-blur-xs pt-20 sm:pt-24 px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white/95 backdrop-blur-xl border border-[#d2d2d7] rounded-[20px] shadow-[0_24px_60px_rgba(0,0,0,0.20)] overflow-hidden dark:bg-[#1c1c1e]/95 dark:border-[#38383a]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-5 py-4 border-b border-[#d2d2d7]/70 dark:border-[#38383a]/70">
          {searching ? (
            <Loader2 className="h-4.5 w-4.5 text-[#0071e3] animate-spin shrink-0 dark:text-[#2997ff]" />
          ) : (
            <Search className="h-4.5 w-4.5 text-[#6e6e73] shrink-0 dark:text-[#a1a1a6]" />
          )}
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder={t(locale, 'searchLivePlaceholder')}
            className="w-full text-[15px] text-[#1d1d1f] placeholder:text-[#86868b] focus:outline-none bg-transparent dark:text-[#f5f5f7] dark:placeholder:text-[#8e8e93]"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label={t(locale, 'close')}
            className="h-7 w-7 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] hover:text-[#1d1d1f] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
          {searchError ? (
            <div className="px-5 py-8 text-center text-[13.5px] text-rose-700 dark:text-rose-400">
              {translateError(locale, searchError)}
            </div>
          ) : hits.length === 0 ? (
            <div className="px-5 py-10 text-center text-[14px] text-[#6e6e73] dark:text-[#a1a1a6]">
              {searching
                ? t(locale, 'searchingDatabase')
                : t(locale, 'noResults')}
            </div>
          ) : (
            hits.map((hit, idx) => (
              <button
                key={hit.id}
                type="button"
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={() => executeHit(hit)}
                className={`w-full px-5 py-3 flex items-center justify-between gap-4 transition-colors text-start ${
                  idx === selectedIndex ? 'bg-[#f5f5f7] dark:bg-[#2c2c2e]' : 'hover:bg-[#f5f5f7]/60 dark:hover:bg-[#2c2c2e]/60'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  {renderHitIcon(hit)}
                  <span
                    className={`text-[14px] font-medium truncate transition-colors ${
                      idx === selectedIndex ? 'text-[#0066cc] dark:text-[#2997ff]' : 'text-[#1d1d1f] dark:text-[#f5f5f7]'
                    }`}
                  >
                    {hit.label}
                  </span>
                </span>
                <span className="text-[12px] text-[#6e6e73] truncate tabular-nums shrink-0 max-w-[50%] dark:text-[#a1a1a6]">
                  {hit.meta}
                </span>
              </button>
            ))
          )}
        </div>

        <div className="px-5 py-2.5 bg-[#f5f5f7]/80 border-t border-[#d2d2d7]/60 flex items-center justify-between text-[11.5px] text-[#6e6e73] dark:bg-[#2c2c2e]/80 dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
          <span>{t(locale, 'searchFooterHint')}</span>
          <span className="font-mono">↑↓ · Enter · Esc</span>
        </div>
      </div>
    </div>
  );
}
