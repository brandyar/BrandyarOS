import { useEffect, useMemo, useState } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import type { GlobalSearchResult } from '../lib/api';
import { formatMoney, pickText } from '../lib/format';
import { t, tModuleCategory, tModuleName, translateError } from '../lib/i18n';
import { canAccessNavSection } from '../lib/permissions';
import { useWorkspace } from '../store/useWorkspaceStore';
import type { NavSection } from '../types/os';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (section: NavSection, partyId?: string) => void;
}

interface SearchHit {
  id: string;
  label: string;
  meta: string;
  section: NavSection;
  partyId?: string;
}

export function CommandPalette({
  open,
  onClose,
  onNavigate,
}: CommandPaletteProps) {
  const { state, user, hasPermission, isModuleEnabled, searchGlobal } =
    useWorkspace();
  const { locale, currency } = state.config;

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

  // Debounced live PostgreSQL RBAC-scoped search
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
      if (user?.isPlatformAdmin) {
        list.push({
          id: 'nav_platform',
          label: t(locale, 'platformAdmin'),
          meta: t(locale, 'searchPlatformMeta'),
          section: 'platform',
        });
      }
    }

    return list;
  }, [query, state.modules, locale, user?.isPlatformAdmin, hasPermission, isModuleEnabled]);

  const hits = useMemo<SearchHit[]>(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      return moduleShortcuts.slice(0, 10);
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
        partyId: r.partyId,
      };
    });

    return [...dbHits, ...moduleShortcuts.slice(0, 3)].slice(0, 14);
  }, [query, serverResults, moduleShortcuts, currency, locale]);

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
        const active = hits[selectedIndex];
        onNavigate(active.section, active.partyId);
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, hits, selectedIndex, onNavigate]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 backdrop-blur-xs pt-20 sm:pt-24 px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white/95 backdrop-blur-xl border border-[#d2d2d7] rounded-[20px] shadow-[0_24px_60px_rgba(0,0,0,0.20)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-5 py-4 border-b border-[#d2d2d7]/70">
          {searching ? (
            <Loader2 className="h-4.5 w-4.5 text-[#0071e3] animate-spin shrink-0" />
          ) : (
            <Search className="h-4.5 w-4.5 text-[#6e6e73] shrink-0" />
          )}
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t(locale, 'searchLivePlaceholder')}
            className="w-full text-[15px] text-[#1d1d1f] placeholder:text-[#86868b] focus:outline-none bg-transparent"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label={t(locale, 'close')}
            className="h-7 w-7 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] hover:text-[#1d1d1f]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto divide-y divide-[#f5f5f7]">
          {searchError ? (
            <div className="px-5 py-8 text-center text-[13.5px] text-rose-700">
              {translateError(locale, searchError)}
            </div>
          ) : hits.length === 0 ? (
            <div className="px-5 py-10 text-center text-[14px] text-[#6e6e73]">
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
                onClick={() => {
                  onNavigate(hit.section, hit.partyId);
                  onClose();
                }}
                className={`w-full px-5 py-3 flex items-center justify-between gap-4 transition-colors text-start ${
                  idx === selectedIndex ? 'bg-[#f5f5f7]' : 'hover:bg-[#f5f5f7]/60'
                }`}
              >
                <span
                  className={`text-[14px] font-medium truncate transition-colors ${
                    idx === selectedIndex ? 'text-[#0066cc]' : 'text-[#1d1d1f]'
                  }`}
                >
                  {hit.label}
                </span>
                <span className="text-[12px] text-[#6e6e73] truncate tabular-nums shrink-0 max-w-[55%]">
                  {hit.meta}
                </span>
              </button>
            ))
          )}
        </div>

        <div className="px-5 py-2.5 bg-[#f5f5f7]/80 border-t border-[#d2d2d7]/60 flex items-center justify-between text-[11.5px] text-[#6e6e73]">
          <span>{t(locale, 'searchFooterHint')}</span>
          <span className="font-mono">↑↓ · Enter · Esc</span>
        </div>
      </div>
    </div>
  );
}
