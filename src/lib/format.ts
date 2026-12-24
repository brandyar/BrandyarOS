import type {
  BilingualText,
  CalendarSystem,
  CountryPackId,
  CurrencyCode,
  Locale,
} from '../types/os';

export const DEFAULT_EXCHANGE_RATES: Record<CurrencyCode, number> = {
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

let activeExchangeRates: Record<CurrencyCode, number> = {
  ...DEFAULT_EXCHANGE_RATES,
};

export function setActiveExchangeRates(
  rates?: Partial<Record<CurrencyCode, number>> | null,
): void {
  const next: Record<CurrencyCode, number> = { ...DEFAULT_EXCHANGE_RATES };
  if (rates) {
    for (const key of Object.keys(DEFAULT_EXCHANGE_RATES) as CurrencyCode[]) {
      const val = rates[key];
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        next[key] = key === 'USD' ? 1 : val;
      }
    }
  }
  activeExchangeRates = next;
}

export function getExchangeRate(currency: CurrencyCode): number {
  return activeExchangeRates[currency] || DEFAULT_EXCHANGE_RATES[currency] || 1;
}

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
  const rate = getExchangeRate(currency);
  return Number((amountInCurrency / rate).toFixed(2));
}

export function usdToCurrencyInput(
  amountUsd: number,
  currency: CurrencyCode,
): number {
  const rate = getExchangeRate(currency);
  const converted = amountUsd * rate;
  if (currency === 'IRT') return Math.round(converted);
  return Number(converted.toFixed(2));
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
  const code = locale.toLowerCase().split('-')[0];
  if (code === 'fa') return 'fa-IR';
  if (code === 'en') return 'en-US';
  if (code === 'de') return 'de-DE';
  if (code === 'it') return 'it-IT';
  if (code === 'es') return 'es-ES';
  return locale;
}

export function formatMoneyAtRate(
  amountUsd: number,
  currency: CurrencyCode,
  locale: Locale,
  rateOverride?: number,
): string {
  const rate =
    typeof rateOverride === 'number' &&
    Number.isFinite(rateOverride) &&
    rateOverride > 0
      ? rateOverride
      : getExchangeRate(currency);
  const converted = amountUsd * rate;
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

export function formatMoney(
  amountUsd: number,
  currency: CurrencyCode,
  locale: Locale,
): string {
  return formatMoneyAtRate(amountUsd, currency, locale);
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
