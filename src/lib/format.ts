import type {
  BilingualText,
  CalendarSystem,
  CountryPackId,
  CurrencyCode,
  Locale,
} from '../types/os';

const EXCHANGE_RATES: Record<CurrencyCode, number> = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
  AED: 3.67,
  SAR: 3.75,
  TRY: 34.5,
  CAD: 1.38,
  AUD: 1.52,
  IRT: 68000, // Toman per USD for realistic Iranian market display
};

export function pickText(text: BilingualText, locale: Locale): string {
  const code = locale.toLowerCase();
  if (code === 'fa') return text.fa;
  const dynamicRecord = text as unknown as Record<string, string | undefined>;
  if (typeof dynamicRecord[code] === 'string' && dynamicRecord[code]) {
    return dynamicRecord[code] as string;
  }
  return text.en;
}

export function currencyInputToUsd(
  amountInCurrency: number,
  currency: CurrencyCode,
): number {
  const rate = EXCHANGE_RATES[currency] || 1;
  return Number((amountInCurrency / rate).toFixed(2));
}

export function getTaxRateForPack(pack: CountryPackId): number {
  return pack === 'pack-ir-essentials' ? 0.1 : 0.085;
}

export function getTaxRateForConfig(config?: {
  countryPack: CountryPackId;
  defaultTaxRateBps?: number;
}): number {
  if (
    typeof config?.defaultTaxRateBps === 'number' &&
    Number.isFinite(config.defaultTaxRateBps) &&
    config.defaultTaxRateBps >= 0
  ) {
    return config.defaultTaxRateBps / 10000;
  }
  return getTaxRateForPack(config?.countryPack ?? 'pack-ir-essentials');
}

function resolveIntlLocale(locale: Locale): string {
  const code = locale.toLowerCase();
  if (code === 'fa') return 'fa-IR';
  if (code === 'en') return 'en-US';
  return locale;
}

export function formatMoney(
  amountUsd: number,
  currency: CurrencyCode,
  locale: Locale,
): string {
  const converted = amountUsd * EXCHANGE_RATES[currency];
  const numberLocale = resolveIntlLocale(locale);

  if (currency === 'IRT') {
    const rounded = Math.round(converted / 1000) * 1000;
    let formatted: string;
    try {
      formatted = new Intl.NumberFormat(numberLocale, {
        maximumFractionDigits: 0,
      }).format(rounded);
    } catch {
      formatted = new Intl.NumberFormat('en-US', {
        maximumFractionDigits: 0,
      }).format(rounded);
    }
    return locale === 'fa' ? `${formatted} تومان` : `${formatted} IRT`;
  }

  try {
    return new Intl.NumberFormat(numberLocale, {
      style: 'currency',
      currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(converted);
  } catch {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(converted);
  }
}

export function formatNumber(value: number, locale: Locale): string {
  try {
    return new Intl.NumberFormat(resolveIntlLocale(locale)).format(value);
  } catch {
    return new Intl.NumberFormat('en-US').format(value);
  }
}

export function formatDate(
  isoDate: string,
  calendar: CalendarSystem,
  locale: Locale,
  withTime = false,
): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;

  const calendarTag = calendar === 'jalali' ? 'persian' : 'gregory';
  const baseLocale = resolveIntlLocale(locale);
  const intlLocale = `${baseLocale}-u-ca-${calendarTag}`;

  try {
    return new Intl.DateTimeFormat(intlLocale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
    }).format(date);
  } catch {
    try {
      return new Intl.DateTimeFormat(`en-US-u-ca-${calendarTag}`, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
      }).format(date);
    } catch {
      return date.toISOString().slice(0, 10);
    }
  }
}
