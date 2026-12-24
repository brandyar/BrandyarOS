/**
 * International Tax & Cross-Border VAT/GST Engine (shared by server & client)
 * Supports EU Intra-Community B2B Reverse Charge (Directive 2006/112/EC Art. 196),
 * Zero-Rated Export supplies, Tax-Exempt organizations, and VAT/TRN/EIN format validation.
 */

export type TaxExemptReason =
  | 'none'
  | 'eu_reverse_charge'
  | 'export_zero_rated'
  | 'tax_exempt_org';

export type InvoiceTaxTreatment =
  | 'standard'
  | 'reverse_charge'
  | 'zero_rated_export'
  | 'exempt';

export const EU_COUNTRY_CODES = new Set<string>([
  'AT',
  'BE',
  'BG',
  'HR',
  'CY',
  'CZ',
  'DK',
  'EE',
  'FI',
  'FR',
  'DE',
  'GR',
  'EL',
  'HU',
  'IE',
  'IT',
  'LV',
  'LT',
  'LU',
  'MT',
  'NL',
  'PL',
  'PT',
  'RO',
  'SK',
  'SI',
  'ES',
  'SE',
]);

export const TAX_EXEMPT_REASONS: readonly TaxExemptReason[] = [
  'none',
  'eu_reverse_charge',
  'export_zero_rated',
  'tax_exempt_org',
] as const;

export const INVOICE_TAX_TREATMENTS: readonly InvoiceTaxTreatment[] = [
  'standard',
  'reverse_charge',
  'zero_rated_export',
  'exempt',
] as const;

export function isTaxExemptReason(value: unknown): value is TaxExemptReason {
  return (
    typeof value === 'string' &&
    (TAX_EXEMPT_REASONS as readonly string[]).includes(value)
  );
}

export function isInvoiceTaxTreatment(
  value: unknown,
): value is InvoiceTaxTreatment {
  return (
    typeof value === 'string' &&
    (INVOICE_TAX_TREATMENTS as readonly string[]).includes(value)
  );
}

export function isEuCountry(countryCode?: string | null): boolean {
  if (!countryCode) return false;
  return EU_COUNTRY_CODES.has(countryCode.trim().toUpperCase());
}

export interface TaxIdValidationResult {
  valid: boolean;
  normalized: string;
  expectedHintEn: string;
  expectedHintFa: string;
}

const TAX_ID_PATTERNS: Record<
  string,
  { regex: RegExp; hintEn: string; hintFa: string }
> = {
  DE: {
    regex: /^DE[0-9]{9}$/,
    hintEn: 'Format: DE followed by 9 digits (e.g. DE123456789)',
    hintFa: 'فرمت: DE به‌همراه ۹ رقم (مثلاً DE123456789)',
  },
  FR: {
    regex: /^FR[A-Z0-9]{2}[0-9]{9}$/,
    hintEn: 'Format: FR + 2 chars + 9 digits (e.g. FR12345678901)',
    hintFa: 'فرمت: FR + ۲ کاراکتر + ۹ رقم',
  },
  NL: {
    regex: /^NL[0-9]{9}B[0-9]{2}$/,
    hintEn: 'Format: NL + 9 digits + B + 2 digits (e.g. NL123456789B01)',
    hintFa: 'فرمت: NL + ۹ رقم + B + ۲ رقم',
  },
  ES: {
    regex: /^ES[A-Z0-9][0-9]{7}[A-Z0-9]$/,
    hintEn: 'Format: ES + 9 alphanumeric chars',
    hintFa: 'فرمت: ES + ۹ کاراکتر',
  },
  IT: {
    regex: /^IT[0-9]{11}$/,
    hintEn: 'Format: IT + 11 digits',
    hintFa: 'فرمت: IT + ۱۱ رقم',
  },
  GB: {
    regex: /^(GB)?([0-9]{9}|[0-9]{12}|GD[0-9]{3}|HA[0-9]{3})$/,
    hintEn: 'Format: GB + 9 or 12 digits (e.g. GB123456789)',
    hintFa: 'فرمت: GB + ۹ یا ۱۲ رقم',
  },
  AE: {
    regex: /^[0-9]{15}$/,
    hintEn: 'UAE TRN: 15 digits (e.g. 100123456700003)',
    hintFa: 'شماره TRN امارات: ۱۵ رقم',
  },
  SA: {
    regex: /^3[0-9]{13}3$/,
    hintEn: 'KSA ZATCA VAT: 15 digits starting & ending with 3',
    hintFa: 'شماره VAT عربستان (ZATCA): ۱۵ رقم با شروع و پایان ۳',
  },
  US: {
    regex: /^[0-9]{2}-?[0-9]{7}$/,
    hintEn: 'US EIN: XX-XXXXXXX (9 digits)',
    hintFa: 'شماره EIN آمریکا: ۹ رقم (XX-XXXXXXX)',
  },
  CA: {
    regex: /^[0-9]{9}(RT[0-9]{4})?$/,
    hintEn: 'Canada BN/GST: 9 digits (optional RT0001)',
    hintFa: 'شماره GST کانادا: ۹ رقم',
  },
  AU: {
    regex: /^[0-9]{11}$/,
    hintEn: 'Australian ABN: 11 digits',
    hintFa: 'شماره ABN استرالیا: ۱۱ رقم',
  },
  TR: {
    regex: /^[0-9]{10,11}$/,
    hintEn: 'Turkey VKN: 10–11 digits',
    hintFa: 'شماره VKN ترکیه: ۱۰ یا ۱۱ رقم',
  },
  IR: {
    regex: /^[0-9]{10,14}$/,
    hintEn: 'Iran National / Economic ID: 10–14 digits',
    hintFa: 'شناسه ملی / کد اقتصادی: ۱۰ تا ۱۴ رقم',
  },
};

export function validateTaxIdFormat(
  rawTaxId: string | null | undefined,
  countryCode?: string | null,
): TaxIdValidationResult {
  const normalized = (rawTaxId ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');

  const cc = (countryCode ?? '').trim().toUpperCase();
  const rule = TAX_ID_PATTERNS[cc];

  if (!normalized) {
    return {
      valid: true,
      normalized: '',
      expectedHintEn: rule?.hintEn ?? 'Enter VAT / TRN / EIN / Tax ID',
      expectedHintFa: rule?.hintFa ?? 'شناسه مالیاتی / VAT / TRN را وارد کنید',
    };
  }

  if (rule) {
    return {
      valid: rule.regex.test(normalized),
      normalized,
      expectedHintEn: rule.hintEn,
      expectedHintFa: rule.hintFa,
    };
  }

  // Generic EU VAT fallback (2-letter country prefix + 6-12 alphanumerics)
  if (isEuCountry(cc)) {
    const euGeneric = /^[A-Z]{2}[A-Z0-9]{6,12}$/;
    return {
      valid: euGeneric.test(normalized),
      normalized,
      expectedHintEn: `EU VAT format: ${cc} followed by 6–12 characters`,
      expectedHintFa: `فرمت VAT اروپا: ${cc} به‌همراه ۶ تا ۱۲ کاراکتر`,
    };
  }

  return {
    valid: /^[A-Z0-9-]{5,32}$/.test(normalized),
    normalized,
    expectedHintEn: '5–32 alphanumeric characters',
    expectedHintFa: '۵ تا ۳۲ کاراکتر عددی یا حرفی',
  };
}

export interface InternationalTaxResolution {
  effectiveTaxRateBps: number;
  treatment: InvoiceTaxTreatment;
  legalNoteEn: string | null;
  legalNoteFa: string | null;
  isReverseCharge: boolean;
  isZeroRated: boolean;
}

export const REVERSE_CHARGE_NOTE_EN =
  'Reverse Charge — VAT to be accounted for by the recipient under Article 196 of EU Directive 2006/112/EC.';
export const REVERSE_CHARGE_NOTE_FA =
  'مالیات معکوس (Reverse Charge) — پرداخت VAT طبق ماده ۱۹۶ دستورالعمل ۲۰۰۶/۱۱۲ اتحادیه اروپا بر عهده خریدار است.';

export const ZERO_RATED_EXPORT_NOTE_EN =
  'Zero-Rated Export Supply (0% VAT/GST) — Goods or services supplied outside the domestic tax territory.';
export const ZERO_RATED_EXPORT_NOTE_FA =
  'صادرات با نرخ صفر (۰٪ مالیات) — کالا یا خدمات خارج از قلمرو مالیاتی داخلی عرضه شده است.';

export const TAX_EXEMPT_ORG_NOTE_EN =
  'Tax-Exempt Supply (0%) — Recipient holds verified tax-exempt status.';
export const TAX_EXEMPT_ORG_NOTE_FA =
  'معاف از مالیات (۰٪) — طرف حساب دارای معافیت قانونی مالیاتی است.';

export function resolveInternationalTax(input: {
  workspaceCountryCode?: string | null;
  workspaceDefaultTaxRateBps: number;
  partyTaxId?: string | null;
  partyCountryCode?: string | null;
  partyTaxExemptReason?: TaxExemptReason | string | null;
}): InternationalTaxResolution {
  const wsCc = (input.workspaceCountryCode ?? '').trim().toUpperCase();
  const partyCc = (input.partyCountryCode ?? '').trim().toUpperCase();
  const partyTaxId = (input.partyTaxId ?? '').trim();
  const reason: TaxExemptReason = isTaxExemptReason(input.partyTaxExemptReason)
    ? input.partyTaxExemptReason
    : 'none';

  if (reason === 'eu_reverse_charge') {
    return {
      effectiveTaxRateBps: 0,
      treatment: 'reverse_charge',
      legalNoteEn: REVERSE_CHARGE_NOTE_EN,
      legalNoteFa: REVERSE_CHARGE_NOTE_FA,
      isReverseCharge: true,
      isZeroRated: false,
    };
  }

  if (reason === 'export_zero_rated') {
    return {
      effectiveTaxRateBps: 0,
      treatment: 'zero_rated_export',
      legalNoteEn: ZERO_RATED_EXPORT_NOTE_EN,
      legalNoteFa: ZERO_RATED_EXPORT_NOTE_FA,
      isReverseCharge: false,
      isZeroRated: true,
    };
  }

  if (reason === 'tax_exempt_org') {
    return {
      effectiveTaxRateBps: 0,
      treatment: 'exempt',
      legalNoteEn: TAX_EXEMPT_ORG_NOTE_EN,
      legalNoteFa: TAX_EXEMPT_ORG_NOTE_FA,
      isReverseCharge: false,
      isZeroRated: false,
    };
  }

  // Automatic EU Intra-Community B2B Reverse Charge:
  // Supplier is in an EU member state, Customer is in a different EU member state, and has a VAT ID.
  if (
    wsCc &&
    partyCc &&
    wsCc !== partyCc &&
    isEuCountry(wsCc) &&
    isEuCountry(partyCc) &&
    partyTaxId.length >= 6
  ) {
    return {
      effectiveTaxRateBps: 0,
      treatment: 'reverse_charge',
      legalNoteEn: REVERSE_CHARGE_NOTE_EN,
      legalNoteFa: REVERSE_CHARGE_NOTE_FA,
      isReverseCharge: true,
      isZeroRated: false,
    };
  }

  return {
    effectiveTaxRateBps: Math.max(0, Math.round(input.workspaceDefaultTaxRateBps)),
    treatment: 'standard',
    legalNoteEn: null,
    legalNoteFa: null,
    isReverseCharge: false,
    isZeroRated: false,
  };
}

export function getTaxTreatmentLabel(
  treatment: InvoiceTaxTreatment | undefined,
  locale: 'fa' | 'en' | string,
): string {
  const isFa = locale === 'fa';
  switch (treatment) {
    case 'reverse_charge':
      return isFa ? 'مالیات معکوس (Reverse Charge ۰٪)' : 'Reverse Charge (0% VAT)';
    case 'zero_rated_export':
      return isFa ? 'صادرات با نرخ صفر (۰٪)' : 'Zero-Rated Export (0%)';
    case 'exempt':
      return isFa ? 'معاف از مالیات (۰٪)' : 'Tax Exempt (0%)';
    default:
      return isFa ? 'نرخ استاندارد مالیات' : 'Standard Tax Rate';
  }
}

export function getTaxTreatmentLegalNote(
  treatment: InvoiceTaxTreatment | undefined,
  customNote: string | undefined,
  locale: 'fa' | 'en' | string,
): string | null {
  const isFa = locale === 'fa';
  if (treatment === 'reverse_charge') {
    return isFa ? REVERSE_CHARGE_NOTE_FA : customNote || REVERSE_CHARGE_NOTE_EN;
  }
  if (treatment === 'zero_rated_export') {
    return isFa ? ZERO_RATED_EXPORT_NOTE_FA : customNote || ZERO_RATED_EXPORT_NOTE_EN;
  }
  if (treatment === 'exempt') {
    return isFa ? TAX_EXEMPT_ORG_NOTE_FA : customNote || TAX_EXEMPT_ORG_NOTE_EN;
  }
  return customNote || null;
}

/**
 * Computes net subtotal, tax, and gross total in integer cents.
 * - When `taxInclusive` is true, `enteredAmountCents` already includes tax:
 *   totalCents = enteredAmountCents, subtotalCents = round(gross * 10000 / (10000 + rateBps)),
 *   taxCents = totalCents - subtotalCents (guaranteed exact balance: subtotal + tax === total).
 * - When `taxInclusive` is false, tax is added on top of `enteredAmountCents`.
 */
export function computeTaxBreakdownCents(
  enteredAmountCents: number,
  taxRateBps: number,
  taxInclusive = false,
): { subtotalCents: number; taxCents: number; totalCents: number } {
  const safeEntered = Math.max(0, Math.round(enteredAmountCents));
  const safeRateBps = Math.max(0, Math.round(taxRateBps));
  if (safeEntered === 0 || safeRateBps === 0) {
    return {
      subtotalCents: safeEntered,
      taxCents: 0,
      totalCents: safeEntered,
    };
  }
  if (taxInclusive) {
    const subtotalCents = Math.round(
      (safeEntered * 10000) / (10000 + safeRateBps),
    );
    const taxCents = safeEntered - subtotalCents;
    return { subtotalCents, taxCents, totalCents: safeEntered };
  }
  const taxCents = Math.round((safeEntered * safeRateBps) / 10000);
  return {
    subtotalCents: safeEntered,
    taxCents,
    totalCents: safeEntered + taxCents,
  };
}

/**
 * UI preview helper matching `computeTaxBreakdownCents` in USD floats.
 */
export function computeTaxBreakdownUsd(
  enteredAmountUsd: number,
  taxRate: number,
  taxInclusive = false,
): { subtotalUsd: number; taxUsd: number; totalUsd: number } {
  const safeEntered = Math.max(0, Number.isFinite(enteredAmountUsd) ? enteredAmountUsd : 0);
  const safeRate = Math.max(0, Number.isFinite(taxRate) ? taxRate : 0);
  if (safeEntered === 0 || safeRate === 0) {
    const rounded = Number(safeEntered.toFixed(2));
    return { subtotalUsd: rounded, taxUsd: 0, totalUsd: rounded };
  }
  if (taxInclusive) {
    const totalUsd = Number(safeEntered.toFixed(2));
    const subtotalUsd = Number((safeEntered / (1 + safeRate)).toFixed(2));
    const taxUsd = Number(Math.max(0, totalUsd - subtotalUsd).toFixed(2));
    return { subtotalUsd, taxUsd, totalUsd };
  }
  const subtotalUsd = Number(safeEntered.toFixed(2));
  const taxUsd = Number((safeEntered * safeRate).toFixed(2));
  const totalUsd = Number((subtotalUsd + taxUsd).toFixed(2));
  return { subtotalUsd, taxUsd, totalUsd };
}

