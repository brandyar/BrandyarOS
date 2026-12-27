import type {
  BusinessMode,
  CalendarSystem,
  CountryPackId,
  CurrencyCode,
  ModuleId,
} from '../types/os';

export interface CountryProfile {
  code: string;
  nameFa: string;
  nameEn: string;
  currency: CurrencyCode;
  calendar: CalendarSystem;
  timezone: string;
  defaultTaxRateBps: number;
  taxLabelFa: string;
  taxLabelEn: string;
  taxIdLabelFa: string;
  taxIdLabelEn: string;
  fiscalYearStartFa: string;
  fiscalYearStartEn: string;
  countryPack: CountryPackId;
  defaultCityFa: string;
  defaultCityEn: string;
}

export const COUNTRY_PROFILES: CountryProfile[] = [
  {
    code: 'AE',
    nameFa: 'امارات متحده عربی',
    nameEn: 'United Arab Emirates',
    currency: 'AED',
    calendar: 'gregorian',
    timezone: 'Asia/Dubai',
    defaultTaxRateBps: 500,
    taxLabelFa: 'مالیات ارزش افزوده (VAT)',
    taxLabelEn: 'VAT',
    taxIdLabelFa: 'شماره مالیاتی (TRN)',
    taxIdLabelEn: 'Tax Registration Number (TRN)',
    fiscalYearStartFa: 'ژانویه (۲۰۲۶)',
    fiscalYearStartEn: 'January (FY26)',
    countryPack: 'pack-global-standard',
    defaultCityFa: 'دبی',
    defaultCityEn: 'Dubai',
  },
  {
    code: 'TR',
    nameFa: 'ترکیه',
    nameEn: 'Turkey',
    currency: 'TRY',
    calendar: 'gregorian',
    timezone: 'Europe/Istanbul',
    defaultTaxRateBps: 2000,
    taxLabelFa: 'مالیات ارزش افزوده (KDV)',
    taxLabelEn: 'KDV / VAT',
    taxIdLabelFa: 'شماره مالیاتی (VKN)',
    taxIdLabelEn: 'Tax ID (VKN)',
    fiscalYearStartFa: 'ژانویه (۲۰۲۶)',
    fiscalYearStartEn: 'January (FY26)',
    countryPack: 'pack-global-standard',
    defaultCityFa: 'استانبول',
    defaultCityEn: 'Istanbul',
  },
  {
    code: 'SA',
    nameFa: 'عربستان سعودی',
    nameEn: 'Saudi Arabia',
    currency: 'SAR',
    calendar: 'gregorian',
    timezone: 'Asia/Riyadh',
    defaultTaxRateBps: 1500,
    taxLabelFa: 'مالیات ارزش افزوده (VAT)',
    taxLabelEn: 'VAT',
    taxIdLabelFa: 'شماره مالیاتی (VAT ID)',
    taxIdLabelEn: 'VAT Number',
    fiscalYearStartFa: 'ژانویه (۲۰۲۶)',
    fiscalYearStartEn: 'January (FY26)',
    countryPack: 'pack-global-standard',
    defaultCityFa: 'ریاض',
    defaultCityEn: 'Riyadh',
  },
  {
    code: 'DE',
    nameFa: 'آلمان',
    nameEn: 'Germany',
    currency: 'EUR',
    calendar: 'gregorian',
    timezone: 'Europe/Berlin',
    defaultTaxRateBps: 1900,
    taxLabelFa: 'مالیات ارزش افزوده (MwSt)',
    taxLabelEn: 'MwSt / VAT',
    taxIdLabelFa: 'شناسه مالیاتی (USt-IdNr)',
    taxIdLabelEn: 'VAT ID (USt-IdNr)',
    fiscalYearStartFa: 'ژانویه (۲۰۲۶)',
    fiscalYearStartEn: 'January (FY26)',
    countryPack: 'pack-global-standard',
    defaultCityFa: 'برلین',
    defaultCityEn: 'Berlin',
  },
  {
    code: 'IT',
    nameFa: 'ایتالیا',
    nameEn: 'Italy',
    currency: 'EUR',
    calendar: 'gregorian',
    timezone: 'Europe/Rome',
    defaultTaxRateBps: 2200,
    taxLabelFa: 'مالیات ارزش افزوده (IVA)',
    taxLabelEn: 'IVA / VAT',
    taxIdLabelFa: 'شناسه مالیاتی (Partita IVA)',
    taxIdLabelEn: 'Partita IVA',
    fiscalYearStartFa: 'ژانویه (۲۰۲۶)',
    fiscalYearStartEn: 'January (FY26)',
    countryPack: 'pack-global-standard',
    defaultCityFa: 'میلان',
    defaultCityEn: 'Milan',
  },
  {
    code: 'ES',
    nameFa: 'اسپانیا',
    nameEn: 'Spain',
    currency: 'EUR',
    calendar: 'gregorian',
    timezone: 'Europe/Madrid',
    defaultTaxRateBps: 2100,
    taxLabelFa: 'مالیات ارزش افزوده (IVA)',
    taxLabelEn: 'IVA / VAT',
    taxIdLabelFa: 'شناسه مالیاتی (NIF / CIF)',
    taxIdLabelEn: 'NIF / CIF',
    fiscalYearStartFa: 'ژانویه (۲۰۲۶)',
    fiscalYearStartEn: 'January (FY26)',
    countryPack: 'pack-global-standard',
    defaultCityFa: 'مادرید',
    defaultCityEn: 'Madrid',
  },
  {
    code: 'GB',
    nameFa: 'انگلستان',
    nameEn: 'United Kingdom',
    currency: 'GBP',
    calendar: 'gregorian',
    timezone: 'Europe/London',
    defaultTaxRateBps: 2000,
    taxLabelFa: 'مالیات ارزش افزوده (VAT)',
    taxLabelEn: 'VAT',
    taxIdLabelFa: 'شماره ثبت VAT',
    taxIdLabelEn: 'VAT Registration No.',
    fiscalYearStartFa: 'آوریل (۲۰۲۶)',
    fiscalYearStartEn: 'April (FY26)',
    countryPack: 'pack-global-standard',
    defaultCityFa: 'لندن',
    defaultCityEn: 'London',
  },
  {
    code: 'US',
    nameFa: 'ایالات متحده آمریکا',
    nameEn: 'United States',
    currency: 'USD',
    calendar: 'gregorian',
    timezone: 'America/New_York',
    defaultTaxRateBps: 850,
    taxLabelFa: 'مالیات فروش (Sales Tax)',
    taxLabelEn: 'Sales Tax',
    taxIdLabelFa: 'شناسه مالیاتی (EIN)',
    taxIdLabelEn: 'EIN / Tax ID',
    fiscalYearStartFa: 'ژانویه (۲۰۲۶)',
    fiscalYearStartEn: 'January (FY26)',
    countryPack: 'pack-global-standard',
    defaultCityFa: 'نیویورک',
    defaultCityEn: 'New York',
  },
  {
    code: 'CA',
    nameFa: 'کانادا',
    nameEn: 'Canada',
    currency: 'CAD',
    calendar: 'gregorian',
    timezone: 'America/Toronto',
    defaultTaxRateBps: 500,
    taxLabelFa: 'مالیات GST / HST',
    taxLabelEn: 'GST / HST',
    taxIdLabelFa: 'شماره کسب‌وکار (BN / GST)',
    taxIdLabelEn: 'Business / GST Number',
    fiscalYearStartFa: 'ژانویه (۲۰۲۶)',
    fiscalYearStartEn: 'January (FY26)',
    countryPack: 'pack-global-standard',
    defaultCityFa: 'تورنتو',
    defaultCityEn: 'Toronto',
  },
  {
    code: 'FR',
    nameFa: 'فرانسه',
    nameEn: 'France',
    currency: 'EUR',
    calendar: 'gregorian',
    timezone: 'Europe/Paris',
    defaultTaxRateBps: 2000,
    taxLabelFa: 'مالیات ارزش افزوده (TVA)',
    taxLabelEn: 'TVA / VAT',
    taxIdLabelFa: 'شماره TVA / SIRET',
    taxIdLabelEn: 'TVA / SIRET Number',
    fiscalYearStartFa: 'ژانویه (۲۰۲۶)',
    fiscalYearStartEn: 'January (FY26)',
    countryPack: 'pack-global-standard',
    defaultCityFa: 'پاریس',
    defaultCityEn: 'Paris',
  },
  {
    code: 'NL',
    nameFa: 'هلند',
    nameEn: 'Netherlands',
    currency: 'EUR',
    calendar: 'gregorian',
    timezone: 'Europe/Amsterdam',
    defaultTaxRateBps: 2100,
    taxLabelFa: 'مالیات ارزش افزوده (BTW)',
    taxLabelEn: 'BTW / VAT',
    taxIdLabelFa: 'شماره BTW / KvK',
    taxIdLabelEn: 'BTW / KvK Number',
    fiscalYearStartFa: 'ژانویه (۲۰۲۶)',
    fiscalYearStartEn: 'January (FY26)',
    countryPack: 'pack-global-standard',
    defaultCityFa: 'آمستردام',
    defaultCityEn: 'Amsterdam',
  },
  {
    code: 'AU',
    nameFa: 'استرالیا',
    nameEn: 'Australia',
    currency: 'AUD',
    calendar: 'gregorian',
    timezone: 'Australia/Sydney',
    defaultTaxRateBps: 1000,
    taxLabelFa: 'مالیات GST',
    taxLabelEn: 'GST',
    taxIdLabelFa: 'شناسه کسب‌وکار (ABN)',
    taxIdLabelEn: 'Australian Business Number (ABN)',
    fiscalYearStartFa: 'جولای (۲۰۲۶)',
    fiscalYearStartEn: 'July (FY26)',
    countryPack: 'pack-global-standard',
    defaultCityFa: 'سیدنی',
    defaultCityEn: 'Sydney',
  },
  {
    code: 'QA',
    nameFa: 'قطر',
    nameEn: 'Qatar',
    currency: 'USD',
    calendar: 'gregorian',
    timezone: 'Asia/Qatar',
    defaultTaxRateBps: 0,
    taxLabelFa: 'معاف از مالیات',
    taxLabelEn: 'Tax Exempt',
    taxIdLabelFa: 'شناسه مالیاتی',
    taxIdLabelEn: 'Tax Identification Number',
    fiscalYearStartFa: 'ژانویه (۲۰۲۶)',
    fiscalYearStartEn: 'January (FY26)',
    countryPack: 'pack-global-standard',
    defaultCityFa: 'دوحه',
    defaultCityEn: 'Doha',
  },
  {
    code: 'OM',
    nameFa: 'عمان',
    nameEn: 'Oman',
    currency: 'USD',
    calendar: 'gregorian',
    timezone: 'Asia/Muscat',
    defaultTaxRateBps: 500,
    taxLabelFa: 'مالیات ارزش افزوده (VAT)',
    taxLabelEn: 'VAT',
    taxIdLabelFa: 'شناسه مالیاتی (VATIN)',
    taxIdLabelEn: 'VATIN',
    fiscalYearStartFa: 'ژانویه (۲۰۲۶)',
    fiscalYearStartEn: 'January (FY26)',
    countryPack: 'pack-global-standard',
    defaultCityFa: 'مسقط',
    defaultCityEn: 'Muscat',
  },
  {
    code: 'IQ',
    nameFa: 'عراق',
    nameEn: 'Iraq',
    currency: 'USD',
    calendar: 'gregorian',
    timezone: 'Asia/Baghdad',
    defaultTaxRateBps: 0,
    taxLabelFa: 'مالیات',
    taxLabelEn: 'Tax',
    taxIdLabelFa: 'شناسه مالیاتی',
    taxIdLabelEn: 'Tax ID',
    fiscalYearStartFa: 'ژانویه (۲۰۲۶)',
    fiscalYearStartEn: 'January (FY26)',
    countryPack: 'pack-global-standard',
    defaultCityFa: 'بغداد',
    defaultCityEn: 'Baghdad',
  },
  {
    code: 'SG',
    nameFa: 'سنگاپور',
    nameEn: 'Singapore',
    currency: 'USD',
    calendar: 'gregorian',
    timezone: 'Asia/Singapore',
    defaultTaxRateBps: 900,
    taxLabelFa: 'مالیات GST',
    taxLabelEn: 'GST',
    taxIdLabelFa: 'شماره UEN / GST',
    taxIdLabelEn: 'UEN / GST Registration No.',
    fiscalYearStartFa: 'ژانویه (۲۰۲۶)',
    fiscalYearStartEn: 'January (FY26)',
    countryPack: 'pack-global-standard',
    defaultCityFa: 'سنگاپور',
    defaultCityEn: 'Singapore',
  },
  {
    code: 'IR',
    nameFa: 'ایران',
    nameEn: 'Iran',
    currency: 'IRT',
    calendar: 'jalali',
    timezone: 'Asia/Tehran',
    defaultTaxRateBps: 1000,
    taxLabelFa: 'مالیات بر ارزش افزوده',
    taxLabelEn: 'VAT',
    taxIdLabelFa: 'شناسه ملی / کد اقتصادی',
    taxIdLabelEn: 'National / Economic ID',
    fiscalYearStartFa: 'فروردین (۱۴۰۵)',
    fiscalYearStartEn: 'Farvardin (1405)',
    countryPack: 'pack-ir-essentials',
    defaultCityFa: 'تهران',
    defaultCityEn: 'Tehran',
  },
  {
    code: 'OTHER',
    nameFa: 'سایر کشورها (سفارشی)',
    nameEn: 'Other Country (Custom)',
    currency: 'USD',
    calendar: 'gregorian',
    timezone: 'UTC',
    defaultTaxRateBps: 0,
    taxLabelFa: 'مالیات',
    taxLabelEn: 'Tax / VAT',
    taxIdLabelFa: 'شناسه مالیاتی / VAT ID',
    taxIdLabelEn: 'Tax / VAT ID',
    fiscalYearStartFa: 'ژانویه (۲۰۲۶)',
    fiscalYearStartEn: 'January (FY26)',
    countryPack: 'pack-global-standard',
    defaultCityFa: 'مرکزی',
    defaultCityEn: 'Central',
  },
];

export const VALID_COUNTRY_CODES = new Set(COUNTRY_PROFILES.map((c) => c.code));

export function getCountryProfile(code?: string | null): CountryProfile {
  const normalized = (code || '').trim().toUpperCase();
  const found = COUNTRY_PROFILES.find((c) => c.code === normalized);
  if (found) return found;
  return COUNTRY_PROFILES.find((c) => c.code === 'OTHER') ?? COUNTRY_PROFILES[0];
}

export function isIranContext(
  locale?: string | null,
  countryCode?: string | null,
): boolean {
  return locale === 'fa' || (countryCode || '').trim().toUpperCase() === 'IR';
}

export function getVisibleCountryProfiles(
  locale?: string | null,
  _currentCountryCode?: string | null,
): CountryProfile[] {
  if (locale === 'fa') {
    const iran = COUNTRY_PROFILES.find((c) => c.code === 'IR');
    if (iran) {
      return [iran, ...COUNTRY_PROFILES.filter((c) => c.code !== 'IR')];
    }
  }
  return COUNTRY_PROFILES;
}

export const SUPPORTED_CURRENCIES: Array<{
  code: CurrencyCode;
  labelFa: string;
  labelEn: string;
  symbol: string;
}> = [
  { code: 'USD', labelFa: 'دلار آمریکا (USD)', labelEn: 'USD ($)', symbol: '$' },
  { code: 'EUR', labelFa: 'یورو (EUR)', labelEn: 'EUR (€)', symbol: '€' },
  { code: 'AED', labelFa: 'درهم امارات (AED)', labelEn: 'AED (د.إ)', symbol: 'AED' },
  { code: 'GBP', labelFa: 'پوند انگلیس (GBP)', labelEn: 'GBP (£)', symbol: '£' },
  { code: 'TRY', labelFa: 'لیر ترکیه (TRY)', labelEn: 'TRY (₺)', symbol: '₺' },
  { code: 'SAR', labelFa: 'ریال عربستان (SAR)', labelEn: 'SAR (﷼)', symbol: 'SAR' },
  { code: 'CAD', labelFa: 'دلار کانادا (CAD)', labelEn: 'CAD (C$)', symbol: 'C$' },
  { code: 'AUD', labelFa: 'دلار استرالیا (AUD)', labelEn: 'AUD (A$)', symbol: 'A$' },
  { code: 'IRT', labelFa: 'تومان (IRT)', labelEn: 'IRT (Toman)', symbol: 'تومان' },
];

export function getVisibleCurrencies(
  locale?: string | null,
  currentCountryCode?: string | null,
  currentCurrency?: string | null,
): typeof SUPPORTED_CURRENCIES {
  if (isIranContext(locale, currentCountryCode) || currentCurrency === 'IRT') {
    return SUPPORTED_CURRENCIES;
  }
  return SUPPORTED_CURRENCIES.filter((cur) => cur.code !== 'IRT');
}

export type OnboardingBusinessTemplateId =
  | 'service'
  | 'commerce'
  | 'operations'
  | 'full'
  | 'custom';

export interface OnboardingModuleItem {
  id: ModuleId;
  labelFa: string;
  labelEn: string;
}

export const ONBOARDING_MODULES: OnboardingModuleItem[] = [
  { id: 'crm', labelFa: 'مشتریان (CRM)', labelEn: 'CRM' },
  { id: 'sales', labelFa: 'فروش و سفارش‌ها', labelEn: 'Sales' },
  { id: 'inventory', labelFa: 'انبار و تدارکات', labelEn: 'Inventory' },
  { id: 'projects', labelFa: 'پروژه‌ها و وظایف', labelEn: 'Projects' },
  { id: 'finance', labelFa: 'مالی و حسابداری', labelEn: 'Finance' },
  { id: 'hr', labelFa: 'منابع انسانی (HR)', labelEn: 'HR & Payroll' },
  { id: 'website', labelFa: 'وبسایت و فروشگاه', labelEn: 'Website & Store' },
  { id: 'marketing', labelFa: 'بازاریابی', labelEn: 'Marketing' },
  { id: 'automation', labelFa: 'اتوماسیون', labelEn: 'Automation' },
];

export const ALL_MODULE_IDS: ModuleId[] = ONBOARDING_MODULES.map((m) => m.id);

export interface BusinessTemplateOption {
  id: OnboardingBusinessTemplateId;
  titleFa: string;
  titleEn: string;
  descFa: string;
  descEn: string;
  businessMode: BusinessMode;
  modules: ModuleId[];
}

export const BUSINESS_TEMPLATES: BusinessTemplateOption[] = [
  {
    id: 'service',
    titleFa: 'شرکت خدماتی / آژانس',
    titleEn: 'Services & Agency',
    descFa: 'مشتریان، پروژه‌ها، قراردادها و مالی',
    descEn: 'CRM, Projects, Contracts & Finance',
    businessMode: 'service',
    modules: ['crm', 'projects', 'finance'],
  },
  {
    id: 'commerce',
    titleFa: 'فروشگاه / بازرگانی',
    titleEn: 'Retail & Commerce',
    descFa: 'فروش، انبار، فروشگاه آنلاین و مالی',
    descEn: 'Sales, Inventory, Storefront & Finance',
    businessMode: 'commerce',
    modules: ['crm', 'sales', 'inventory', 'finance', 'website'],
  },
  {
    id: 'operations',
    titleFa: 'تیم داخلی و منابع انسانی',
    titleEn: 'Team Ops & HR',
    descFa: 'منابع انسانی، پروژه‌ها، اتوماسیون و مالی',
    descEn: 'HR, Projects, Automation & Finance',
    businessMode: 'service',
    modules: ['projects', 'hr', 'finance', 'automation'],
  },
  {
    id: 'full',
    titleFa: 'مجموعه کامل (همه بخش‌ها)',
    titleEn: 'All Modules',
    descFa: 'فعال‌سازی یکجای تمام ماژول‌های سیستم',
    descEn: 'Enable every module from day one',
    businessMode: 'hybrid',
    modules: [...ALL_MODULE_IDS],
  },
  {
    id: 'custom',
    titleFa: 'انتخاب سفارشی',
    titleEn: 'Custom Selection',
    descFa: 'دقیقاً ماژول‌های مورد نیازتان را تیک بزنید',
    descEn: 'Pick only the modules you want',
    businessMode: 'hybrid',
    modules: ['crm', 'finance'],
  },
];

export function resolveOnboardingModules(
  template?: OnboardingBusinessTemplateId | null,
  customModules?: ModuleId[] | null,
): { enabledModules: ModuleId[]; businessMode: BusinessMode } {
  const validSet = new Set<ModuleId>(ALL_MODULE_IDS);
  if (customModules && customModules.length > 0) {
    const cleaned = Array.from(new Set(customModules.filter((m) => validSet.has(m))));
    if (cleaned.length > 0) {
      const tpl = BUSINESS_TEMPLATES.find((t) => t.id === template);
      const inferredMode: BusinessMode =
        tpl && tpl.id !== 'custom'
          ? tpl.businessMode
          : cleaned.includes('inventory') || cleaned.includes('sales')
            ? cleaned.includes('projects')
              ? 'hybrid'
              : 'commerce'
            : 'service';
      return { enabledModules: cleaned, businessMode: inferredMode };
    }
  }
  const tpl = BUSINESS_TEMPLATES.find((t) => t.id === template) ?? BUSINESS_TEMPLATES[3];
  return {
    enabledModules: [...tpl.modules],
    businessMode: tpl.businessMode,
  };
}

export const TEAM_SIZE_OPTIONS = [
  { id: '1-5', labelFa: '۱ تا ۵ نفر', labelEn: '1–5 people' },
  { id: '6-20', labelFa: '۶ تا ۲۰ نفر', labelEn: '6–20 people' },
  { id: '21-100', labelFa: '۲۱ تا ۱۰۰ نفر', labelEn: '21–100 people' },
  { id: '100+', labelFa: 'بیش از ۱۰۰ نفر', labelEn: '100+ people' },
] as const;

const TIMEZONE_TO_COUNTRY: Record<string, string> = {
  'Asia/Tehran': 'IR',
  'Asia/Dubai': 'AE',
  'Europe/Istanbul': 'TR',
  'Asia/Riyadh': 'SA',
  'Europe/Berlin': 'DE',
  'Europe/Vienna': 'DE',
  'Europe/Zurich': 'DE',
  'Europe/Rome': 'IT',
  'Europe/Madrid': 'ES',
  'Europe/London': 'GB',
  'America/New_York': 'US',
  'America/Chicago': 'US',
  'America/Denver': 'US',
  'America/Los_Angeles': 'US',
  'America/Toronto': 'CA',
  'America/Vancouver': 'CA',
  'Europe/Paris': 'FR',
  'Europe/Amsterdam': 'NL',
  'Australia/Sydney': 'AU',
  'Australia/Melbourne': 'AU',
  'Asia/Qatar': 'QA',
  'Asia/Muscat': 'OM',
  'Asia/Baghdad': 'IQ',
  'Asia/Singapore': 'SG',
};

const BUILT_IN_AUTH_LOCALES = ['fa', 'en', 'de', 'it', 'es'] as const;
type BuiltInAuthLocale = (typeof BUILT_IN_AUTH_LOCALES)[number];

const LOCALE_DEFAULT_COUNTRY: Record<BuiltInAuthLocale, string> = {
  fa: 'IR',
  en: 'US',
  de: 'DE',
  it: 'IT',
  es: 'ES',
};

function parseBuiltInLocale(raw?: string | null): BuiltInAuthLocale | null {
  if (!raw) return null;
  const base = raw.trim().toLowerCase().split(/[-_]/)[0];
  if (
    base === 'fa' ||
    base === 'en' ||
    base === 'de' ||
    base === 'it' ||
    base === 'es'
  ) {
    return base;
  }
  return null;
}

export function detectBrowserRegionAndLocale(): {
  locale: BuiltInAuthLocale;
  countryCode: string;
} {
  try {
    if (typeof window !== 'undefined') {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      const tzCountry = TIMEZONE_TO_COUNTRY[tz];

      const urlLang = parseBuiltInLocale(
        new URLSearchParams(window.location.search).get('lang'),
      );
      if (urlLang) {
        return {
          locale: urlLang,
          countryCode:
            urlLang === 'en' && tzCountry && tzCountry !== 'IR'
              ? tzCountry
              : LOCALE_DEFAULT_COUNTRY[urlLang],
        };
      }

      const saved = parseBuiltInLocale(
        window.localStorage.getItem('brandyar_auth_locale'),
      );
      if (saved) {
        return {
          locale: saved,
          countryCode:
            saved === 'fa'
              ? tzCountry || 'IR'
              : saved === 'en'
                ? tzCountry && tzCountry !== 'IR'
                  ? tzCountry
                  : 'US'
                : LOCALE_DEFAULT_COUNTRY[saved],
        };
      }

      const langs =
        navigator.languages && navigator.languages.length > 0
          ? navigator.languages
          : [navigator.language || 'en'];
      const primary = (langs[0] || '').toLowerCase();
      const detectedLang = parseBuiltInLocale(primary);
      const hasPersian = langs.some((l) => l.toLowerCase().startsWith('fa'));

      if (primary.startsWith('fa') || tz === 'Asia/Tehran') {
        return {
          locale: hasPersian || tz === 'Asia/Tehran' ? 'fa' : 'en',
          countryCode: 'IR',
        };
      }
      if (detectedLang && detectedLang !== 'en') {
        return {
          locale: detectedLang,
          countryCode: tzCountry || LOCALE_DEFAULT_COUNTRY[detectedLang],
        };
      }
      if (tzCountry) {
        return { locale: 'en', countryCode: tzCountry };
      }
      const regionMatch = primary.match(/[-_]([a-z]{2})$/);
      if (regionMatch) {
        const candidate = regionMatch[1].toUpperCase();
        if (VALID_COUNTRY_CODES.has(candidate)) {
          return { locale: 'en', countryCode: candidate };
        }
      }
    }
  } catch {
    // Fallback cleanly to English / US when browser APIs are unavailable
  }
  return { locale: 'en', countryCode: 'US' };
}

