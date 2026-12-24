import React from 'react';
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { t } from '../../lib/i18n';
import { useWorkspace } from '../../store/useWorkspaceStore';

interface PaginationBarProps {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  loading?: boolean;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextSize: number) => void;
  pageSizeOptions?: number[];
}

export const PaginationBar: React.FC<PaginationBarProps> = ({
  page,
  pageSize,
  total,
  totalPages,
  loading = false,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 25, 50],
}) => {
  const { state } = useWorkspace();
  const locale = state.config.locale;

  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);

  // Build compact page list (max 5 visible numeric buttons)
  const getVisiblePages = (): number[] => {
    const pages: number[] = [];
    const maxButtons = 5;
    let from = Math.max(1, page - Math.floor(maxButtons / 2));
    const to = Math.min(totalPages, from + maxButtons - 1);
    if (to - from + 1 < maxButtons) {
      from = Math.max(1, to - maxButtons + 1);
    }
    for (let i = from; i <= to; i += 1) {
      pages.push(i);
    }
    return pages;
  };

  const visiblePages = getVisiblePages();

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-[#e5e5ea] bg-[#fbfbfd] text-[12px] text-[#6e6e73] dark:border-[#2c2c2e] dark:bg-[#161618] dark:text-[#a1a1a6]">
      {/* Range summary & subtle loading indicator */}
      <div className="flex items-center gap-2.5 tabular-nums">
        <span>
          {t(locale, 'pagShowing')}{' '}
          <strong className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
            {start}–{end}
          </strong>{' '}
          {t(locale, 'pagOf')}{' '}
          <strong className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">{total}</strong>
        </span>
        {loading && (
          <span className="inline-flex items-center gap-1 text-[#0071e3] dark:text-[#2997ff]">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>{t(locale, 'pagLoading')}</span>
          </span>
        )}
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex items-center gap-1.5">
          <select
            value={pageSize}
            onChange={(e) => {
              onPageSizeChange(Number(e.target.value));
              onPageChange(1);
            }}
            aria-label={t(locale, 'pagRowsPerPage')}
            className="h-7 rounded-full border border-[#d2d2d7] bg-white ps-3 pe-6 text-[12px] text-[#1d1d1f] tabular-nums focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 dark:border-[#38383a] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]"
          >
            {pageSizeOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
          <span className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
            {t(locale, 'pagRowsPerPage')}
          </span>
        </label>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => onPageChange(Math.max(1, page - 1))}
            className="h-7 px-2.5 rounded-full border border-[#d2d2d7] bg-white text-[#1d1d1f] inline-flex items-center gap-1 hover:bg-[#f5f5f7] disabled:opacity-40 disabled:cursor-not-allowed transition-colors dark:border-[#38383a] dark:bg-[#1c1c1e] dark:text-[#f5f5f7] dark:hover:bg-[#2c2c2e]"
          >
            <ChevronLeft className="w-3.5 h-3.5 rtl:rotate-180" />
            <span className="hidden sm:inline">{t(locale, 'pagPrev')}</span>
          </button>

          {visiblePages.map((p) => (
            <button
              key={p}
              type="button"
              disabled={loading}
              onClick={() => onPageChange(p)}
              className={`min-w-[28px] h-7 px-2 rounded-full text-[12px] font-medium tabular-nums transition-colors ${
                p === page
                  ? 'bg-[#1d1d1f] text-white dark:bg-[#f5f5f7] dark:text-[#1d1d1f]'
                  : 'text-[#6e6e73] hover:bg-[#e8e8ed]/70 hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:bg-[#3a3a3c]/70 dark:hover:text-[#f5f5f7]'
              }`}
            >
              {p}
            </button>
          ))}

          <button
            type="button"
            disabled={page >= totalPages || loading}
            onClick={() => onPageChange(Math.min(totalPages, page + 1))}
            className="h-7 px-2.5 rounded-full border border-[#d2d2d7] bg-white text-[#1d1d1f] inline-flex items-center gap-1 hover:bg-[#f5f5f7] disabled:opacity-40 disabled:cursor-not-allowed transition-colors dark:border-[#38383a] dark:bg-[#1c1c1e] dark:text-[#f5f5f7] dark:hover:bg-[#2c2c2e]"
          >
            <span className="hidden sm:inline">{t(locale, 'pagNext')}</span>
            <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
          </button>
        </div>
      </div>
    </div>
  );
};
