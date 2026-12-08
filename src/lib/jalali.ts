import type { Locale } from '../types/os';

export interface JalaliDateParts {
  jy: number;
  jm: number; // 1..12
  jd: number; // 1..31
}

export interface GregorianDateParts {
  gy: number;
  gm: number; // 1..12
  gd: number; // 1..31
}

export const JALALI_MONTHS_FA = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
] as const;

export const JALALI_MONTHS_EN = [
  'Farvardin',
  'Ordibehesht',
  'Khordad',
  'Tir',
  'Mordad',
  'Shahrivar',
  'Mehr',
  'Aban',
  'Azar',
  'Dey',
  'Bahman',
  'Esfand',
] as const;

export const GREGORIAN_MONTHS_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const GREGORIAN_MONTHS_FA = [
  'ژانویه',
  'فوریه',
  'مارس',
  'آوریل',
  'مه',
  'ژوئن',
  'ژوئیه',
  'اوت',
  'سپتامبر',
  'اکتبر',
  'نوامبر',
  'دسامبر',
] as const;

export const JALALI_WEEKDAYS_FA = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'] as const;
export const JALALI_WEEKDAYS_EN = ['Sa', 'Su', 'Mo', 'Tu', 'We', 'Th', 'Fr'] as const;

export const GREGORIAN_WEEKDAYS_EN = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;
export const GREGORIAN_WEEKDAYS_FA = ['ی', 'د', 'س', 'چ', 'پ', 'ج', 'ش'] as const;

/**
 * Converts a Gregorian date (gy, gm 1-12, gd 1-31) to Solar Hijri / Jalali (jy, jm 1-12, jd 1-31).
 */
export function gregorianToJalali(gy: number, gm: number, gd: number): JalaliDateParts {
  const g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  const gy2 = gm > 2 ? gy + 1 : gy;
  let days =
    355666 +
    365 * gy +
    Math.floor((gy2 + 3) / 4) -
    Math.floor((gy2 + 99) / 100) +
    Math.floor((gy2 + 399) / 400) +
    gd +
    g_d_m[gm - 1];
  let jy = -1595 + 33 * Math.floor(days / 12053);
  days %= 12053;
  jy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    jy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  const jm = days < 186 ? 1 + Math.floor(days / 31) : 7 + Math.floor((days - 186) / 30);
  const jd = 1 + (days < 186 ? days % 31 : (days - 186) % 30);
  return { jy, jm, jd };
}

/**
 * Converts a Solar Hijri / Jalali date (jy, jm 1-12, jd 1-31) to Gregorian (gy, gm 1-12, gd 1-31).
 */
export function jalaliToGregorian(jy: number, jm: number, jd: number): GregorianDateParts {
  const jy1 = jy + 1595;
  let days =
    -355668 +
    365 * jy1 +
    Math.floor(jy1 / 33) * 8 +
    Math.floor(((jy1 % 33) + 3) / 4) +
    jd +
    (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
  let gy = 400 * Math.floor(days / 146097);
  days %= 146097;
  if (days > 36524) {
    gy += 100 * Math.floor(--days / 36524);
    days %= 36524;
    if (days >= 365) days++;
  }
  gy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    gy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  let gd = days + 1;
  const sal_a = [
    0,
    31,
    (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0 ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];
  let gm = 0;
  for (gm = 0; gm < 13 && gd > sal_a[gm]; gm++) {
    gd -= sal_a[gm];
  }
  return { gy, gm, gd };
}

export function isJalaliLeapYear(jy: number): boolean {
  const gThis = jalaliToGregorian(jy, 12, 30);
  const back = gregorianToJalali(gThis.gy, gThis.gm, gThis.gd);
  return back.jy === jy && back.jm === 12 && back.jd === 30;
}

export function getJalaliMonthLength(jy: number, jm: number): number {
  if (jm >= 1 && jm <= 6) return 31;
  if (jm >= 7 && jm <= 11) return 30;
  return isJalaliLeapYear(jy) ? 30 : 29;
}

export function getGregorianMonthLength(gy: number, gm: number): number {
  return new Date(gy, gm, 0).getDate();
}

export function parseIsoDateParts(iso: string): GregorianDateParts | null {
  if (!iso) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (match) {
    const gy = Number(match[1]);
    const gm = Number(match[2]);
    const gd = Number(match[3]);
    if (gy >= 1900 && gm >= 1 && gm <= 12 && gd >= 1 && gd <= 31) {
      return { gy, gm, gd };
    }
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return {
    gy: d.getFullYear(),
    gm: d.getMonth() + 1,
    gd: d.getDate(),
  };
}

export function toIsoDateString(parts: GregorianDateParts): string {
  const y = String(parts.gy).padStart(4, '0');
  const m = String(parts.gm).padStart(2, '0');
  const d = String(parts.gd).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  return toIsoDateString({
    gy: now.getFullYear(),
    gm: now.getMonth() + 1,
    gd: now.getDate(),
  });
}

export function getJalaliMonthName(jm: number, locale: Locale): string {
  const idx = Math.max(0, Math.min(11, jm - 1));
  return locale === 'fa' ? JALALI_MONTHS_FA[idx] : JALALI_MONTHS_EN[idx];
}

export function getGregorianMonthName(gm: number, locale: Locale): string {
  const idx = Math.max(0, Math.min(11, gm - 1));
  return locale === 'fa' ? GREGORIAN_MONTHS_FA[idx] : GREGORIAN_MONTHS_EN[idx];
}
