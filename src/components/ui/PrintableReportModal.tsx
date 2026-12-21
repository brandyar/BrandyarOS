import { Download, Printer, X } from 'lucide-react';
import { downloadCsvRows } from '../../lib/exportCsv';
import { formatDate } from '../../lib/format';
import type { CalendarSystem, Locale } from '../../types/os';

export interface PrintableReportMetric {
  label: string;
  value: string;
  tone?: 'default' | 'emerald' | 'amber' | 'rose';
}

export interface PrintableReportColumn {
  header: string;
  align?: 'start' | 'end';
  mono?: boolean;
}

interface PrintableReportModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  filenameBase: string;
  workspaceName: string;
  locale: Locale;
  calendar: CalendarSystem;
  metrics?: PrintableReportMetric[];
  columns: PrintableReportColumn[];
  rows: string[][];
  footerNote?: string;
}

export function PrintableReportModal({
  open,
  onClose,
  title,
  subtitle,
  filenameBase,
  workspaceName,
  locale,
  calendar,
  metrics = [],
  columns,
  rows,
  footerNote,
}: PrintableReportModalProps) {
  if (!open) return null;

  const isFa = locale === 'fa';
  const generatedAt = formatDate(new Date().toISOString(), calendar, locale, true);

  const handleExportCsv = () => {
    downloadCsvRows(
      filenameBase,
      columns.map((c) => c.header),
      rows,
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-start justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl my-6 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Action Bar (hidden when printing) */}
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="text-[13px] font-medium text-white truncate">
            {title}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3.5 py-2 text-[12.5px] font-medium text-[#1d1d1f] bg-white hover:bg-[#f5f5f7] rounded-full inline-flex items-center gap-1.5 shadow-sm transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-[#0071e3]" />
              <span>{isFa ? 'خروجی اکسل / CSV' : 'Export Excel / CSV'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 text-[12.5px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1.5 shadow-sm transition-colors whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isFa ? 'چاپ / ذخیره PDF' : 'Print / Save PDF'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-white text-[#1d1d1f] hover:bg-[#f5f5f7] flex items-center justify-center shadow-sm transition-colors shrink-0"
              aria-label={isFa ? 'بستن' : 'Close'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Sheet */}
        <div className="brandyar-print-sheet bg-white rounded-[24px] border border-[#d2d2d7]/60 shadow-2xl p-6 sm:p-10 text-[#1d1d1f] space-y-6">
          {/* Header */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#d2d2d7]/60 pb-5">
            <div className="space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#0066cc]">
                {workspaceName}
              </div>
              <h1 className="text-[22px] font-semibold tracking-tight text-[#1d1d1f]">
                {title}
              </h1>
              {subtitle && (
                <p className="text-[12.5px] text-[#6e6e73]">{subtitle}</p>
              )}
            </div>
            <div className="text-end text-[12px] text-[#6e6e73] tabular-nums space-y-0.5">
              <div>
                {isFa ? 'تاریخ تهیه گزارش:' : 'Generated:'} {generatedAt}
              </div>
              <div>
                {isFa ? 'تعداد ردیف‌ها:' : 'Rows:'}{' '}
                <span className="font-semibold text-[#1d1d1f]">{rows.length}</span>
              </div>
            </div>
          </div>

          {/* Summary KPI Row */}
          {metrics.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {metrics.map((m, idx) => (
                <div
                  key={idx}
                  className="rounded-[14px] bg-[#f5f5f7] px-4 py-3 space-y-1"
                >
                  <div className="text-[11px] font-medium text-[#6e6e73]">
                    {m.label}
                  </div>
                  <div
                    className={`text-[16px] font-semibold tabular-nums ${
                      m.tone === 'emerald'
                        ? 'text-emerald-700'
                        : m.tone === 'amber'
                          ? 'text-amber-700'
                          : m.tone === 'rose'
                            ? 'text-rose-700'
                            : 'text-[#1d1d1f]'
                    }`}
                  >
                    {m.value}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Data Table */}
          <div className="overflow-x-auto border border-[#d2d2d7]/60 rounded-[16px]">
            <table className="w-full text-[12.5px] border-collapse">
              <thead>
                <tr className="bg-[#f5f5f7] border-b border-[#d2d2d7]/60 text-[#6e6e73]">
                  {columns.map((col, idx) => (
                    <th
                      key={idx}
                      className={`py-2.5 px-3.5 font-semibold whitespace-nowrap ${
                        col.align === 'end' ? 'text-end' : 'text-start'
                      }`}
                    >
                      {col.header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f5f5f7]">
                {rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={columns.length}
                      className="py-8 text-center text-[#6e6e73]"
                    >
                      {isFa ? 'داده‌ای برای نمایش وجود ندارد.' : 'No rows to display.'}
                    </td>
                  </tr>
                ) : (
                  rows.map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-[#fafafa]">
                      {row.map((cell, cIdx) => {
                        const col = columns[cIdx];
                        return (
                          <td
                            key={cIdx}
                            className={`py-2.5 px-3.5 text-[#1d1d1f] ${
                              col?.align === 'end'
                                ? 'text-end tabular-nums'
                                : 'text-start'
                            } ${col?.mono ? 'font-mono text-[12px]' : ''}`}
                          >
                            {cell}
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {footerNote && (
            <div className="text-[11.5px] text-[#6e6e73] border-t border-[#f5f5f7] pt-3">
              {footerNote}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
