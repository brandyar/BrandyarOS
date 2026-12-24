import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { t } from '../../lib/i18n';
import type { Locale } from '../../types/os';

export interface LocalSelectOption {
  id: string;
  label: string;
  sublabel?: string;
  searchText?: string;
}

interface LocalSearchableSelectProps {
  options: LocalSelectOption[];
  value: string;
  onChange: (id: string) => void;
  locale: Locale;
  placeholder?: string;
  clearable?: boolean;
  disabled?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

export function LocalSearchableSelect({
  options,
  value,
  onChange,
  locale,
  placeholder,
  clearable = false,
  disabled = false,
  size = 'md',
  className = '',
}: LocalSearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.id === value) ?? null,
    [options, value],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options.slice(0, 50);
    return options
      .filter((opt) => {
        const hay = `${opt.label} ${opt.sublabel ?? ''} ${opt.searchText ?? ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 50);
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [open]);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => inputRef.current?.focus(), 10);
    } else {
      setQuery('');
      setActiveIndex(0);
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const handleSelect = (opt: LocalSelectOption) => {
    onChange(opt.id);
    setOpen(false);
  };

  const handleClear = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    onChange('');
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => Math.min(filtered.length - 1, prev + 1));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => Math.max(0, prev - 1));
      return;
    }
    if (e.key === 'Enter' && filtered[activeIndex]) {
      e.preventDefault();
      handleSelect(filtered[activeIndex]);
    }
  };

  const triggerHeight = size === 'sm' ? 'h-9 text-[12px]' : 'h-10 text-[13px]';

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen((v) => !v)}
        className={`w-full ${triggerHeight} rounded-full border bg-[#f5f5f7]/70 ps-4 pe-3 flex items-center justify-between gap-2 text-start transition-all disabled:opacity-50 disabled:cursor-not-allowed dark:bg-[#2c2c2e]/70 ${
          open
            ? 'bg-white border-[#0071e3] ring-2 ring-[#0071e3]/15 dark:bg-[#1c1c1e]'
            : 'border-[#d2d2d7] hover:border-[#aeaeb2] dark:border-[#38383a]'
        }`}
      >
        <span className="truncate flex items-center gap-2 min-w-0">
          <span
            className={`truncate ${
              selectedOption ? 'text-[#1d1d1f] font-medium dark:text-[#f5f5f7]' : 'text-[#86868b] dark:text-[#8e8e93]'
            }`}
          >
            {selectedOption?.label || placeholder || t(locale, 'comboSelectPh')}
          </span>
          {selectedOption?.sublabel && (
            <span className="hidden sm:inline truncate text-[11px] text-[#86868b] tabular-nums dark:text-[#8e8e93]">
              · {selectedOption.sublabel}
            </span>
          )}
        </span>

        <span className="flex items-center gap-1 shrink-0">
          {clearable && value && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              title={t(locale, 'comboClear')}
              onClick={handleClear}
              className="w-5 h-5 rounded-full flex items-center justify-center text-[#86868b] hover:bg-[#e5e5ea] dark:hover:bg-[#3a3a3c] hover:text-[#1d1d1f] transition-colors dark:text-[#8e8e93] dark:hover:text-[#f5f5f7]"
            >
              <X className="w-3 h-3" />
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-[#86868b] transition-transform dark:text-[#8e8e93] ${
              open ? 'rotate-180 text-[#0071e3] dark:text-[#2997ff]' : ''
            }`}
          />
        </span>
      </button>

      {open && (
        <div
          onKeyDown={handleKeyDown}
          className="absolute start-0 end-0 mt-1.5 min-w-[240px] rounded-[18px] bg-white border border-[#d2d2d7] shadow-xl z-50 overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]"
        >
          <div className="p-2 border-b border-[#e5e5ea] bg-[#fbfbfd] dark:border-[#2c2c2e] dark:bg-[#161618]">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-[#86868b] absolute start-3 pointer-events-none dark:text-[#8e8e93]" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t(locale, 'comboSearchPh')}
                className="w-full h-8 rounded-full bg-[#f5f5f7]/80 border border-[#d2d2d7] ps-8 pe-8 text-[12px] text-[#1d1d1f] placeholder:text-[#86868b] focus:bg-white focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none dark:bg-[#2c2c2e]/80 dark:border-[#38383a] dark:text-[#f5f5f7] dark:placeholder:text-[#8e8e93] dark:focus:bg-[#1c1c1e]"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute end-2.5 text-[#86868b] hover:text-[#1d1d1f] dark:text-[#8e8e93] dark:hover:text-[#f5f5f7]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-60 overflow-y-auto p-1.5 space-y-0.5">
            {filtered.length === 0 ? (
              <div className="py-6 text-center text-[12px] text-[#86868b] dark:text-[#8e8e93]">
                {t(locale, 'comboNoMatches')}
              </div>
            ) : (
              filtered.map((opt, idx) => {
                const isSelected = opt.id === value;
                const isHighlighted = idx === activeIndex;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => handleSelect(opt)}
                    className={`w-full px-3 py-2 rounded-xl text-start flex items-center justify-between gap-2 transition-colors ${
                      isSelected
                        ? 'bg-[#0071e3]/10 text-[#0071e3] dark:text-[#2997ff]'
                        : isHighlighted
                          ? 'bg-[#f5f5f7] text-[#1d1d1f] dark:bg-[#2c2c2e] dark:text-[#f5f5f7]'
                          : 'text-[#1d1d1f] hover:bg-[#f5f5f7] dark:text-[#f5f5f7] dark:hover:bg-[#2c2c2e]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium truncate">{opt.label}</div>
                      {opt.sublabel && (
                        <div className="text-[11px] text-[#86868b] truncate tabular-nums dark:text-[#8e8e93]">
                          {opt.sublabel}
                        </div>
                      )}
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-[#0071e3] shrink-0 dark:text-[#2997ff]" />}
                  </button>
                );
              })
            )}
          </div>

          <div className="px-3 py-1.5 border-t border-[#e5e5ea] bg-[#fbfbfd] text-[10px] text-[#86868b] flex items-center justify-between dark:border-[#2c2c2e] dark:bg-[#161618] dark:text-[#8e8e93]">
            <span>{t(locale, 'comboResultsHint')}</span>
            <span className="tabular-nums">{filtered.length}</span>
          </div>
        </div>
      )}
    </div>
  );
}
