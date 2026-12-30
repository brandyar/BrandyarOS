import React, { useState } from 'react';
import { RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import { t } from '../../lib/i18n';
import type { Locale } from '../../types/os';

interface CollapsibleFilterBarProps {
  locale: Locale;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  /** Number of currently active secondary filters (excluding search). */
  activeFilterCount?: number;
  /** Optional reset handler shown when activeFilterCount > 0. */
  onResetFilters?: () => void;
  /** Secondary filter controls rendered inside the expandable tray. */
  children?: React.ReactNode;
  /** Optional primary toolbar actions rendered at the trailing end (e.g. view switcher, export, primary CTA). */
  endActions?: React.ReactNode;
  /** Whether the secondary filter tray is expanded by default (default: false to keep lists calm and mobile-first). */
  defaultOpen?: boolean;
  /** Optional controlled open state. */
  open?: boolean;
  onOpenChange?: (next: boolean) => void;
  className?: string;
}

/**
 * Canonical Brandyar collapsible filter bar.
 * Keeps search and primary actions immediately accessible on one calm row while
 * tucking secondary filters behind a clean "Filters" toggle button with active count.
 */
export function CollapsibleFilterBar({
  locale,
  searchValue,
  onSearchChange,
  searchPlaceholder,
  activeFilterCount = 0,
  onResetFilters,
  children,
  endActions,
  defaultOpen = false,
  open: controlledOpen,
  onOpenChange,
  className = '',
}: CollapsibleFilterBarProps) {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const isOpen = controlledOpen !== undefined ? controlledOpen : internalOpen;

  const toggleOpen = () => {
    const next = !isOpen;
    if (controlledOpen === undefined) {
      setInternalOpen(next);
    }
    onOpenChange?.(next);
  };

  const hasFilters = Boolean(children);

  return (
    <div className={`space-y-2.5 ${className}`}>
      <div className="flex flex-wrap items-center gap-2">
        {onSearchChange && (
          <div className="relative flex-1 min-w-[180px]">
            <Search className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#86868b] dark:text-[#8e8e93]" />
            <input
              type="search"
              value={searchValue ?? ''}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder || t(locale, 'searchPlaceholder')}
              className="w-full h-10 md:h-9 ps-10 pe-9 text-[13.5px] text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] dark:placeholder:text-[#8e8e93] bg-white dark:bg-[#1c1c1e] border border-[#d2d2d7] dark:border-[#38383a] rounded-full focus:outline-none focus:border-[#0071e3] dark:focus:border-[#2997ff] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors"
            />
            {searchValue && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label={t(locale, 'close')}
                className="absolute end-2.5 top-1/2 -translate-y-1/2 h-6 w-6 flex items-center justify-center rounded-full text-[#86868b] hover:text-[#1d1d1f] hover:bg-[#f5f5f7] dark:hover:text-[#f5f5f7] dark:hover:bg-[#2c2c2e] transition-colors"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        {hasFilters && (
          <button
            type="button"
            onClick={toggleOpen}
            aria-expanded={isOpen}
            className={`h-10 md:h-9 px-3.5 inline-flex items-center justify-center gap-1.5 rounded-full border text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
              isOpen || activeFilterCount > 0
                ? 'bg-[#1d1d1f] dark:bg-[#f5f5f7] text-white dark:text-[#1d1d1f] border-[#1d1d1f] dark:border-[#f5f5f7]'
                : 'bg-white dark:bg-[#1c1c1e] text-[#1d1d1f] dark:text-[#f5f5f7] border-[#d2d2d7] dark:border-[#38383a] hover:border-[#86868b] dark:hover:border-[#636366]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
            <span>{t(locale, 'filtersToggleLabel')}</span>
            {activeFilterCount > 0 && (
              <span className="tabular-nums font-mono text-[11px] opacity-90">
                ({activeFilterCount})
              </span>
            )}
          </button>
        )}

        {activeFilterCount > 0 && onResetFilters && !isOpen && (
          <button
            type="button"
            onClick={onResetFilters}
            title={t(locale, 'clearFiltersLabel')}
            aria-label={t(locale, 'clearFiltersLabel')}
            className="h-10 md:h-9 px-3 inline-flex items-center justify-center gap-1.5 rounded-full text-[12.5px] font-medium text-[#6e6e73] dark:text-[#a1a1a6] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] hover:bg-white dark:hover:bg-[#1c1c1e] transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">{t(locale, 'clearFiltersLabel')}</span>
          </button>
        )}

        {endActions && (
          <div className="flex items-center gap-2 ms-auto shrink-0">{endActions}</div>
        )}
      </div>

      {hasFilters && isOpen && (
        <div className="p-3.5 sm:p-4 bg-white dark:bg-[#1c1c1e] border border-[#d2d2d7]/80 dark:border-[#38383a]/80 rounded-[18px] space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">{children}</div>
          {activeFilterCount > 0 && onResetFilters && (
            <div className="pt-2.5 border-t border-[#f5f5f7] dark:border-[#2c2c2e] flex items-center justify-end">
              <button
                type="button"
                onClick={onResetFilters}
                className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#0066cc] dark:text-[#2997ff] hover:underline"
              >
                <RotateCcw className="h-3 w-3" />
                <span>{t(locale, 'clearFiltersLabel')}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
