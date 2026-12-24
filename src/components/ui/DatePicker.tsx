import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { formatDate, formatNumber } from '../../lib/format';
import { t } from '../../lib/i18n';
import {
  GREGORIAN_WEEKDAYS_EN,
  GREGORIAN_WEEKDAYS_FA,
  JALALI_WEEKDAYS_EN,
  JALALI_WEEKDAYS_FA,
  getGregorianMonthLength,
  getGregorianMonthName,
  getJalaliMonthLength,
  getJalaliMonthName,
  getTodayIsoDate,
  gregorianToJalali,
  jalaliToGregorian,
  parseIsoDateParts,
  toIsoDateString,
} from '../../lib/jalali';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type { CalendarSystem, Locale } from '../../types/os';

export interface DatePickerProps {
  value: string;
  onChange: (isoDate: string) => void;
  calendar?: CalendarSystem;
  locale?: Locale;
  placeholder?: string;
  required?: boolean;
  clearable?: boolean;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
}

export function DatePicker({
  value,
  onChange,
  calendar: calendarProp,
  locale: localeProp,
  placeholder,
  required = false,
  clearable,
  disabled = false,
  className,
  ariaLabel,
}: DatePickerProps) {
  const { state } = useWorkspace();
  const calendar = calendarProp ?? state.config.calendar;
  const locale = localeProp ?? state.config.locale;
  const isRtl = locale === 'fa' || locale === 'ar';
  const canClear = clearable ?? !required;

  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 288,
  });

  // Parse currently selected date (or fallback to today for initial calendar month view)
  const selectedGreg = useMemo(() => parseIsoDateParts(value), [value]);
  const todayIso = useMemo(() => getTodayIsoDate(), []);
  const todayGreg = useMemo(
    () => parseIsoDateParts(todayIso) ?? { gy: 2026, gm: 12, gd: 8 },
    [todayIso],
  );

  const selectedJalali = useMemo(
    () =>
      selectedGreg
        ? gregorianToJalali(selectedGreg.gy, selectedGreg.gm, selectedGreg.gd)
        : null,
    [selectedGreg],
  );
  const todayJalali = useMemo(
    () => gregorianToJalali(todayGreg.gy, todayGreg.gm, todayGreg.gd),
    [todayGreg],
  );

  // Active viewed year/month in current calendar system
  const [viewYear, setViewYear] = useState<number>(() =>
    calendar === 'jalali'
      ? (selectedJalali?.jy ?? todayJalali.jy)
      : (selectedGreg?.gy ?? todayGreg.gy),
  );
  const [viewMonth, setViewMonth] = useState<number>(() =>
    calendar === 'jalali'
      ? (selectedJalali?.jm ?? todayJalali.jm)
      : (selectedGreg?.gm ?? todayGreg.gm),
  );

  // Sync viewed month when popover opens or calendar system changes
  useEffect(() => {
    if (calendar === 'jalali') {
      const target = selectedJalali ?? todayJalali;
      setViewYear(target.jy);
      setViewMonth(target.jm);
    } else {
      const target = selectedGreg ?? todayGreg;
      setViewYear(target.gy);
      setViewMonth(target.gm);
    }
  }, [calendar, open, selectedJalali, selectedGreg, todayJalali, todayGreg]);

  // Compute portal position relative to trigger button
  useEffect(() => {
    if (!open) return;
    const updatePosition = () => {
      const el = triggerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const popWidth = 292;
      const popHeight = 330;
      const spaceBelow = window.innerHeight - rect.bottom;
      const top =
        spaceBelow < popHeight && rect.top > popHeight
          ? Math.max(8, rect.top - popHeight - 6)
          : Math.min(window.innerHeight - popHeight - 8, rect.bottom + 6);

      let left = isRtl ? rect.right - popWidth : rect.left;
      if (left + popWidth > window.innerWidth - 8) {
        left = window.innerWidth - popWidth - 8;
      }
      if (left < 8) left = 8;

      setCoords({ top, left, width: popWidth });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, isRtl]);

  // Close on outside click or Escape
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handlePrevMonth = () => {
    if (viewMonth === 1) {
      setViewMonth(12);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 12) {
      setViewMonth(1);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectDay = (day: number) => {
    if (calendar === 'jalali') {
      const greg = jalaliToGregorian(viewYear, viewMonth, day);
      onChange(toIsoDateString(greg));
    } else {
      onChange(toIsoDateString({ gy: viewYear, gm: viewMonth, gd: day }));
    }
    setOpen(false);
  };

  const handleSelectToday = () => {
    onChange(todayIso);
    setOpen(false);
  };

  // Build calendar cells for current viewYear & viewMonth
  const { daysInMonth, startOffset, weekdays, yearOptions } = useMemo(() => {
    if (calendar === 'jalali') {
      const len = getJalaliMonthLength(viewYear, viewMonth);
      const firstGreg = jalaliToGregorian(viewYear, viewMonth, 1);
      // JS getDay(): 0=Sun, 1=Mon, ..., 6=Sat.
      // In Jalali calendar, week starts on Saturday (offset 0 for Sat, 1 for Sun, ..., 6 for Fri)
      const jsDow = new Date(firstGreg.gy, firstGreg.gm - 1, firstGreg.gd).getDay();
      const offset = (jsDow + 1) % 7;
      const baseYear = todayJalali.jy;
      const years: number[] = [];
      for (let y = baseYear - 15; y <= baseYear + 15; y++) {
        years.push(y);
      }
      if (!years.includes(viewYear)) {
        years.push(viewYear);
        years.sort((a, b) => a - b);
      }
      return {
        daysInMonth: len,
        startOffset: offset,
        weekdays: locale === 'fa' ? JALALI_WEEKDAYS_FA : JALALI_WEEKDAYS_EN,
        yearOptions: years,
      };
    } else {
      const len = getGregorianMonthLength(viewYear, viewMonth);
      const offset = new Date(viewYear, viewMonth - 1, 1).getDay(); // 0=Sun .. 6=Sat
      const baseYear = todayGreg.gy;
      const years: number[] = [];
      for (let y = baseYear - 15; y <= baseYear + 15; y++) {
        years.push(y);
      }
      if (!years.includes(viewYear)) {
        years.push(viewYear);
        years.sort((a, b) => a - b);
      }
      return {
        daysInMonth: len,
        startOffset: offset,
        weekdays: locale === 'fa' ? GREGORIAN_WEEKDAYS_FA : GREGORIAN_WEEKDAYS_EN,
        yearOptions: years,
      };
    }
  }, [calendar, viewYear, viewMonth, locale, todayJalali.jy, todayGreg.gy]);

  const displayLabel = useMemo(() => {
    if (!selectedGreg) return '';
    const iso = toIsoDateString(selectedGreg);
    if (calendar === 'jalali' && selectedJalali) {
      const numericSlash = `${formatNumber(selectedJalali.jy, locale)}/${String(
        selectedJalali.jm,
      ).padStart(2, '0')}/${String(selectedJalali.jd).padStart(2, '0')}`;
      const human = formatDate(iso, 'jalali', locale);
      return `${human} (${numericSlash})`;
    }
    return formatDate(iso, 'gregorian', locale);
  }, [selectedGreg, selectedJalali, calendar, locale]);

  const defaultButtonClass =
    'w-full h-9 px-3.5 text-[13px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full hover:border-[#86868b] focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:hover:border-[#636366] dark:focus:bg-[#1c1c1e]';

  return (
    <>
      <div className="relative w-full">
        <button
          ref={triggerRef}
          type="button"
          disabled={disabled}
          aria-label={ariaLabel ?? placeholder ?? t(locale, 'datePickerSelectPlaceholder')}
          onClick={() => !disabled && setOpen((prev) => !prev)}
          className={`${className ?? defaultButtonClass} flex items-center justify-between gap-2 text-start disabled:opacity-60`}
        >
          <span
            className={`truncate tabular-nums ${
              displayLabel ? 'text-[#1d1d1f] dark:text-[#f5f5f7]' : 'text-[#86868b] dark:text-[#8e8e93]'
            }`}
          >
            {displayLabel || placeholder || t(locale, 'datePickerSelectPlaceholder')}
          </span>
          <span className="flex items-center gap-1 shrink-0 text-[#6e6e73] dark:text-[#a1a1a6]">
            {canClear && value && !disabled && (
              <span
                role="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.stopPropagation();
                  onChange('');
                }}
                className="p-0.5 hover:text-[#1d1d1f] rounded-full dark:hover:text-[#f5f5f7]"
              >
                <X className="h-3.5 w-3.5" />
              </span>
            )}
            <CalendarIcon className="h-3.5 w-3.5 text-[#0071e3] dark:text-[#2997ff]" />
          </span>
        </button>
      </div>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            dir={isRtl ? 'rtl' : 'ltr'}
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              width: coords.width,
              zIndex: 9999,
            }}
            className="bg-white border border-[#d2d2d7] rounded-[20px] p-3.5 shadow-[0_20px_50px_rgba(0,0,0,0.22)] select-none space-y-3 dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            {/* Header: Month & Year Selectors + Prev/Next */}
            <div className="flex items-center justify-between gap-1.5">
              <button
                type="button"
                onClick={handlePrevMonth}
                aria-label={t(locale, 'datePickerPrevMonth')}
                className="h-7 w-7 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#1d1d1f] hover:bg-[#e8e8ed] transition-colors shrink-0 dark:bg-[#2c2c2e] dark:text-[#f5f5f7] dark:hover:bg-[#3a3a3c]"
              >
                {isRtl ? (
                  <ChevronRight className="h-4 w-4" />
                ) : (
                  <ChevronLeft className="h-4 w-4" />
                )}
              </button>

              <div className="flex items-center gap-1.5 flex-1 justify-center">
                <select
                  value={viewMonth}
                  onChange={(e) => setViewMonth(Number(e.target.value))}
                  className="px-2.5 py-1 text-[12.5px] font-semibold text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a]"
                >
                  {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                    <option key={m} value={m}>
                      {calendar === 'jalali'
                        ? getJalaliMonthName(m, locale)
                        : getGregorianMonthName(m, locale)}
                    </option>
                  ))}
                </select>

                <select
                  value={viewYear}
                  onChange={(e) => setViewYear(Number(e.target.value))}
                  className="px-2 py-1 text-[12.5px] font-semibold text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] tabular-nums dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a]"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {calendar === 'jalali' && locale === 'fa'
                        ? formatNumber(y, locale)
                        : y}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={handleNextMonth}
                aria-label={t(locale, 'datePickerNextMonth')}
                className="h-7 w-7 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#1d1d1f] hover:bg-[#e8e8ed] transition-colors shrink-0 dark:bg-[#2c2c2e] dark:text-[#f5f5f7] dark:hover:bg-[#3a3a3c]"
              >
                {isRtl ? (
                  <ChevronLeft className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
              </button>
            </div>

            {/* Weekday Header */}
            <div className="grid grid-cols-7 gap-1 text-center">
              {weekdays.map((wd, i) => (
                <div
                  key={i}
                  className="text-[11px] font-semibold text-[#86868b] py-1 dark:text-[#8e8e93]"
                >
                  {wd}
                </div>
              ))}
            </div>

            {/* Days Grid */}
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: startOffset }).map((_, i) => (
                <div key={`empty-${i}`} className="h-8" />
              ))}
              {Array.from({ length: daysInMonth }, (_, idx) => idx + 1).map((day) => {
                const isSelected =
                  calendar === 'jalali'
                    ? selectedJalali?.jy === viewYear &&
                      selectedJalali?.jm === viewMonth &&
                      selectedJalali?.jd === day
                    : selectedGreg?.gy === viewYear &&
                      selectedGreg?.gm === viewMonth &&
                      selectedGreg?.gd === day;

                const isToday =
                  calendar === 'jalali'
                    ? todayJalali.jy === viewYear &&
                      todayJalali.jm === viewMonth &&
                      todayJalali.jd === day
                    : todayGreg.gy === viewYear &&
                      todayGreg.gm === viewMonth &&
                      todayGreg.gd === day;

                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => handleSelectDay(day)}
                    className={`h-8 w-full rounded-full text-[12.5px] tabular-nums flex items-center justify-center transition-colors ${
                      isSelected
                        ? 'bg-[#0071e3] text-white font-semibold'
                        : isToday
                          ? 'bg-[#0071e3]/10 text-[#0066cc] font-semibold border border-[#0071e3]/40 dark:text-[#2997ff]'
                          : 'text-[#1d1d1f] hover:bg-[#f5f5f7] dark:text-[#f5f5f7] dark:hover:bg-[#2c2c2e]'
                    }`}
                  >
                    {calendar === 'jalali' && locale === 'fa'
                      ? formatNumber(day, locale)
                      : day}
                  </button>
                );
              })}
            </div>

            {/* Footer: Today & Clear */}
            <div className="flex items-center justify-between pt-2 border-t border-[#e5e5ea] dark:border-[#2c2c2e]">
              <button
                type="button"
                onClick={handleSelectToday}
                className="px-3 py-1 text-[12px] font-medium text-[#0066cc] bg-[#0071e3]/10 hover:bg-[#0071e3]/15 rounded-full transition-colors dark:text-[#2997ff]"
              >
                {t(locale, 'datePickerTodayBtn')}
              </button>

              {canClear && value && (
                <button
                  type="button"
                  onClick={() => {
                    onChange('');
                    setOpen(false);
                  }}
                  className="px-3 py-1 text-[12px] font-medium text-[#6e6e73] hover:text-rose-600 rounded-full transition-colors dark:text-[#a1a1a6] dark:hover:text-rose-300"
                >
                  {t(locale, 'datePickerClearBtn')}
                </button>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
