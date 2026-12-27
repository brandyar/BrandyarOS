import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  Check,
  CheckCircle2,
  Database,
  Download,
  Globe2,
  Loader2,
  Monitor,
  Moon,
  Receipt,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  Sparkles,
  Sun,
} from 'lucide-react';
import {
  apiDownloadGdprExport,
  apiSyncLiveWorkspaceFxRates,
  apiUpdateWorkspaceFxRates,
} from '../lib/api';
import { GlobalOnboardingWizard } from './GlobalOnboardingWizard';
import { DEFAULT_EXCHANGE_RATES, formatDate } from '../lib/format';
import { t, translateError } from '../lib/i18n';
import {
  SUPPORTED_CURRENCIES,
  getCountryProfile,
  getVisibleCountryProfiles,
  getVisibleCurrencies,
  isIranContext,
} from '../lib/countries';
import { useTheme, type ThemeMode } from '../lib/theme';
import { useWorkspace } from '../store/useWorkspaceStore';
import type { CalendarSystem, CountryPackId, CurrencyCode } from '../types/os';

const TAX_PRESETS: Array<{
  bps: number;
  labelFa: string;
  labelEn: string;
  taxNameFa: string;
  taxNameEn: string;
  iranOnly?: boolean;
}> = [
  {
    bps: 0,
    labelFa: '۰٪ معاف',
    labelEn: '0% Exempt',
    taxNameFa: 'معاف از مالیات',
    taxNameEn: 'Tax Exempt',
  },
  {
    bps: 500,
    labelFa: '۵٪ امارات/خلیج',
    labelEn: '5% UAE / GCC',
    taxNameFa: 'مالیات ارزش افزوده',
    taxNameEn: 'VAT',
  },
  {
    bps: 850,
    labelFa: '۸.۵٪ آمریکا',
    labelEn: '8.5% US Sales',
    taxNameFa: 'مالیات فروش',
    taxNameEn: 'Sales Tax',
  },
  {
    bps: 900,
    labelFa: '۹٪',
    labelEn: '9%',
    taxNameFa: 'مالیات بر ارزش افزوده',
    taxNameEn: 'VAT',
  },
  {
    bps: 1000,
    labelFa: '۱۰٪ ایران',
    labelEn: '10% Iran VAT',
    taxNameFa: 'مالیات بر ارزش افزوده',
    taxNameEn: 'VAT',
    iranOnly: true,
  },
  {
    bps: 1500,
    labelFa: '۱۵٪ عربستان',
    labelEn: '15% KSA VAT',
    taxNameFa: 'مالیات ارزش افزوده',
    taxNameEn: 'VAT',
  },
  {
    bps: 1900,
    labelFa: '۱۹٪ آلمان',
    labelEn: '19% Germany',
    taxNameFa: 'مالیات ارزش افزوده',
    taxNameEn: 'MwSt / VAT',
  },
  {
    bps: 2000,
    labelFa: '۲۰٪ اروپا/انگلیس',
    labelEn: '20% UK / EU',
    taxNameFa: 'مالیات ارزش افزوده',
    taxNameEn: 'VAT',
  },
];

const TIMEZONE_OPTIONS: Array<{
  value: string;
  labelFa: string;
  labelEn: string;
  iranOnly?: boolean;
}> = [
  { value: 'Asia/Dubai', labelFa: 'دبی / ابوظبی (UTC+4)', labelEn: 'Asia/Dubai (UTC+4)' },
  { value: 'Asia/Riyadh', labelFa: 'ریاض (UTC+3)', labelEn: 'Asia/Riyadh (UTC+3)' },
  { value: 'Asia/Qatar', labelFa: 'دوحه (UTC+3)', labelEn: 'Asia/Qatar (UTC+3)' },
  { value: 'Asia/Muscat', labelFa: 'مسقط (UTC+4)', labelEn: 'Asia/Muscat (UTC+4)' },
  { value: 'Asia/Baghdad', labelFa: 'بغداد (UTC+3)', labelEn: 'Asia/Baghdad (UTC+3)' },
  { value: 'Europe/Istanbul', labelFa: 'استانبول (UTC+3)', labelEn: 'Europe/Istanbul (UTC+3)' },
  { value: 'Europe/Berlin', labelFa: 'برلین / اروپای مرکزی', labelEn: 'Europe/Berlin (CET)' },
  { value: 'Europe/Paris', labelFa: 'پاریس (CET)', labelEn: 'Europe/Paris (CET)' },
  { value: 'Europe/Amsterdam', labelFa: 'آمستردام (CET)', labelEn: 'Europe/Amsterdam (CET)' },
  { value: 'Europe/London', labelFa: 'لندن (GMT/BST)', labelEn: 'Europe/London (GMT)' },
  { value: 'America/New_York', labelFa: 'نیویورک (EST/EDT)', labelEn: 'America/New_York (ET)' },
  { value: 'America/Los_Angeles', labelFa: 'لس‌آنجلس (PST/PDT)', labelEn: 'America/Los_Angeles (PT)' },
  { value: 'America/Toronto', labelFa: 'تورنتو (ET)', labelEn: 'America/Toronto (ET)' },
  { value: 'Asia/Singapore', labelFa: 'سنگاپور (UTC+8)', labelEn: 'Asia/Singapore (SGT)' },
  { value: 'Australia/Sydney', labelFa: 'سیدنی (AEST)', labelEn: 'Australia/Sydney (AEST)' },
  { value: 'UTC', labelFa: 'ساعت هماهنگ جهانی (UTC)', labelEn: 'UTC' },
  {
    value: 'Asia/Tehran',
    labelFa: 'تهران (UTC+3:30)',
    labelEn: 'Asia/Tehran (UTC+3:30)',
    iranOnly: true,
  },
];

const FISCAL_YEAR_PRESETS: Array<{ fa: string; en: string; iranOnly?: boolean }> = [
  { fa: 'ژانویه (۲۰۲۶)', en: 'January (FY26)' },
  { fa: 'آوریل (۲۰۲۶)', en: 'April (FY26)' },
  { fa: 'جولای (۲۰۲۶)', en: 'July (FY26)' },
  { fa: 'فروردین (۱۴۰۵)', en: 'Farvardin (1405)', iranOnly: true },
];

const PAYMENT_TERMS_PRESETS = [0, 7, 14, 30, 60];

export function GeneralSettingsPanel() {
  const {
    authToken,
    state,
    languages,
    hasPermission,
    updateGeneralSettings,
    resetWorkspaceData,
    exportWorkspaceBackup,
    refreshWorkspaceSession,
  } = useWorkspace();

  const cfg = state.config;
  const { mode: themeMode, setMode: setThemePreference } = useTheme();
  const locale = cfg.locale;
  const isFa = locale === 'fa';
  const canManageSettings = hasPermission('settings:manage');
  const canManageFx = canManageSettings || hasPermission('finance:pay');

  type GeneralSettingsSubTab = 'identity' | 'region' | 'fx' | 'tax' | 'data';
  const [subTab, setSubTab] = useState<GeneralSettingsSubTab>('identity');

  // Form State synchronized with workspace config
  const [nameFa, setNameFa] = useState(cfg.name.fa);
  const [nameEn, setNameEn] = useState(cfg.name.en);
  const [selectedLocale, setSelectedLocale] = useState(cfg.locale);
  const [countryCode, setCountryCode] = useState<string>(
    cfg.countryCode || (cfg.countryPack === 'pack-ir-essentials' ? 'IR' : 'US'),
  );
  const [calendar, setCalendar] = useState<CalendarSystem>(cfg.calendar);
  const [currency, setCurrency] = useState<CurrencyCode>(cfg.currency);
  const [timezone, setTimezone] = useState(
    cfg.timezone || (cfg.countryCode === 'IR' ? 'Asia/Tehran' : 'UTC'),
  );
  const [fiscalFa, setFiscalFa] = useState(cfg.fiscalYearStart.fa);
  const [fiscalEn, setFiscalEn] = useState(cfg.fiscalYearStart.en);

  const initialTaxPercent =
    typeof cfg.defaultTaxRateBps === 'number'
      ? Number((cfg.defaultTaxRateBps / 100).toFixed(2))
      : cfg.countryPack === 'pack-ir-essentials'
        ? 10
        : 8.5;
  const [taxRatePercentStr, setTaxRatePercentStr] = useState(
    String(initialTaxPercent),
  );
  const [taxLabelFa, setTaxLabelFa] = useState(
    cfg.taxLabel?.fa ||
      (cfg.countryPack === 'pack-ir-essentials'
        ? 'مالیات بر ارزش افزوده'
        : 'مالیات فروش'),
  );
  const [taxLabelEn, setTaxLabelEn] = useState(
    cfg.taxLabel?.en ||
      (cfg.countryPack === 'pack-ir-essentials' ? 'VAT' : 'Sales Tax'),
  );
  const [taxInclusive, setTaxInclusive] = useState(Boolean(cfg.taxInclusive));
  const [invoicePrefix, setInvoicePrefix] = useState(cfg.invoicePrefix || 'INV');
  const [paymentTermsDays, setPaymentTermsDays] = useState(
    String(cfg.defaultPaymentTermsDays ?? 14),
  );

  const [businessLegalName, setBusinessLegalName] = useState(
    cfg.businessLegalName || '',
  );
  const [businessTaxId, setBusinessTaxId] = useState(cfg.businessTaxId || '');
  const [businessPhone, setBusinessPhone] = useState(cfg.businessPhone || '');
  const [businessEmail, setBusinessEmail] = useState(cfg.businessEmail || '');
  const [businessAddress, setBusinessAddress] = useState(
    cfg.businessAddress || '',
  );
  const [invoiceFooterNote, setInvoiceFooterNote] = useState(
    cfg.invoiceFooterNote || '',
  );

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [pendingResetMode, setPendingResetMode] = useState<'clean' | 'demo' | null>(
    null,
  );
  const [resetBusy, setResetBusy] = useState(false);
  const [exportingBackup, setExportingBackup] = useState(false);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [gdprExporting, setGdprExporting] = useState(false);
  const [gdprNotice, setGdprNotice] = useState<string | null>(null);
  const [gdprError, setGdprError] = useState<string | null>(null);

  // Multi-Currency & Live FX state
  const [fxDrafts, setFxDrafts] = useState<Record<CurrencyCode, string>>(() => {
    const initial = {} as Record<CurrencyCode, string>;
    for (const item of SUPPORTED_CURRENCIES) {
      const rate = cfg.fxRates?.[item.code] ?? DEFAULT_EXCHANGE_RATES[item.code];
      initial[item.code] = String(rate);
    }
    return initial;
  });
  const [fxSyncing, setFxSyncing] = useState(false);
  const [fxSaving, setFxSaving] = useState(false);
  const [fxNotice, setFxNotice] = useState<string | null>(null);
  const [fxError, setFxError] = useState<string | null>(null);

  useEffect(() => {
    const next = {} as Record<CurrencyCode, string>;
    for (const item of SUPPORTED_CURRENCIES) {
      const rate = cfg.fxRates?.[item.code] ?? DEFAULT_EXCHANGE_RATES[item.code];
      next[item.code] = String(rate);
    }
    setFxDrafts(next);
  }, [cfg.fxRates]);

  const handleSyncLiveFx = async () => {
    if (!authToken || !canManageFx) return;
    setFxSyncing(true);
    setFxError(null);
    setFxNotice(null);
    try {
      const res = await apiSyncLiveWorkspaceFxRates(authToken);
      await refreshWorkspaceSession();
      setFxNotice(
        isFa
          ? `نرخ زنده ${res.syncedCurrencies.length} ارز بین‌المللی با موفقیت همگام‌سازی شد.`
          : `Synced live market FX rates for ${res.syncedCurrencies.length} global currencies.`,
      );
      setTimeout(() => setFxNotice(null), 5000);
    } catch (err) {
      setFxError(
        err instanceof Error
          ? err.message
          : isFa
            ? 'همگام‌سازی نرخ ارز ناموفق بود.'
            : 'Unable to sync live FX rates.',
      );
    } finally {
      setFxSyncing(false);
    }
  };

  const handleSaveManualFx = async () => {
    if (!authToken || !canManageFx) return;
    setFxError(null);
    setFxNotice(null);
    const payload: Partial<Record<CurrencyCode, number>> = {};
    for (const item of visibleCurrencies) {
      if (item.code === 'USD') continue;
      const parsed = Number(fxDrafts[item.code]);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        setFxError(
          isFa
            ? `نرخ ارز ${item.code} باید عدد مثبت معتبر باشد.`
            : `Exchange rate for ${item.code} must be a positive number.`,
        );
        return;
      }
      payload[item.code] = parsed;
    }
    setFxSaving(true);
    try {
      await apiUpdateWorkspaceFxRates(authToken, payload);
      await refreshWorkspaceSession();
      setFxNotice(
        isFa
          ? 'نرخ‌های تبدیل ارز با موفقیت ذخیره و در کل سیستم اعمال شد.'
          : 'Workspace exchange rates saved and applied across all modules.',
      );
      setTimeout(() => setFxNotice(null), 4000);
    } catch (err) {
      setFxError(
        err instanceof Error
          ? err.message
          : isFa
            ? 'ذخیره نرخ ارز ناموفق بود.'
            : 'Failed to save exchange rates.',
      );
    } finally {
      setFxSaving(false);
    }
  };

  useEffect(() => {
    setNameFa(cfg.name.fa);
    setNameEn(cfg.name.en);
    setSelectedLocale(cfg.locale);
    setCountryCode(
      cfg.countryCode || (cfg.countryPack === 'pack-ir-essentials' ? 'IR' : 'US'),
    );
    setCalendar(cfg.calendar);
    setCurrency(cfg.currency);
    setTimezone(cfg.timezone || (cfg.countryCode === 'IR' ? 'Asia/Tehran' : 'UTC'));
    setFiscalFa(cfg.fiscalYearStart.fa);
    setFiscalEn(cfg.fiscalYearStart.en);
    const pct =
      typeof cfg.defaultTaxRateBps === 'number'
        ? Number((cfg.defaultTaxRateBps / 100).toFixed(2))
        : cfg.countryPack === 'pack-ir-essentials'
          ? 10
          : 8.5;
    setTaxRatePercentStr(String(pct));
    setTaxLabelFa(
      cfg.taxLabel?.fa ||
        (cfg.countryPack === 'pack-ir-essentials'
          ? 'مالیات بر ارزش افزوده'
          : 'مالیات فروش'),
    );
    setTaxLabelEn(
      cfg.taxLabel?.en ||
        (cfg.countryPack === 'pack-ir-essentials' ? 'VAT' : 'Sales Tax'),
    );
    setTaxInclusive(Boolean(cfg.taxInclusive));
    setInvoicePrefix(cfg.invoicePrefix || 'INV');
    setPaymentTermsDays(String(cfg.defaultPaymentTermsDays ?? 14));
    setBusinessLegalName(cfg.businessLegalName || '');
    setBusinessTaxId(cfg.businessTaxId || '');
    setBusinessPhone(cfg.businessPhone || '');
    setBusinessEmail(cfg.businessEmail || '');
    setBusinessAddress(cfg.businessAddress || '');
    setInvoiceFooterNote(cfg.invoiceFooterNote || '');
  }, [cfg]);

  const activeCountryProfile = getCountryProfile(countryCode);
  const showIranOptions = isIranContext(selectedLocale, countryCode);
  const visibleCountries = getVisibleCountryProfiles(selectedLocale, countryCode);
  const visibleCurrencies = getVisibleCurrencies(selectedLocale, countryCode, currency);
  const visibleTimezones = TIMEZONE_OPTIONS.filter(
    (tz) => showIranOptions || timezone === tz.value || !tz.iranOnly,
  );
  const visibleFiscalPresets = FISCAL_YEAR_PRESETS.filter(
    (preset) => showIranOptions || !preset.iranOnly,
  );
  const visibleTaxPresets = TAX_PRESETS.filter(
    (preset) => showIranOptions || !preset.iranOnly,
  );

  const handleCountryCodeChange = (nextCode: string) => {
    const prevCode = countryCode;
    const profile = getCountryProfile(nextCode);
    setCountryCode(profile.code);
    if (profile.code === 'IR') {
      // Automatically configure all Iran-specific regional defaults
      setCurrency(profile.currency);
      setCalendar(profile.calendar);
      setTimezone(profile.timezone);
      setFiscalFa(profile.fiscalYearStartFa);
      setFiscalEn(profile.fiscalYearStartEn);
      setTaxRatePercentStr(String(Number((profile.defaultTaxRateBps / 100).toFixed(2))));
      setTaxLabelFa(profile.taxLabelFa);
      setTaxLabelEn(profile.taxLabelEn);
    } else if (prevCode === 'IR') {
      // Cleanly switch Iran-specific values to the newly selected country's defaults
      setCurrency(profile.currency);
      setCalendar(profile.calendar);
      setTimezone(profile.timezone);
      setFiscalFa(profile.fiscalYearStartFa);
      setFiscalEn(profile.fiscalYearStartEn);
      setTaxRatePercentStr(String(Number((profile.defaultTaxRateBps / 100).toFixed(2))));
      setTaxLabelFa(profile.taxLabelFa);
      setTaxLabelEn(profile.taxLabelEn);
    } else if (selectedLocale !== 'fa') {
      if (calendar === 'jalali') setCalendar('gregorian');
      if (currency === 'IRT') setCurrency(profile.currency);
      if (timezone === 'Asia/Tehran') setTimezone(profile.timezone);
    }
  };

  const handleApplyCountryDefaults = (targetCode: string) => {
    const profile = getCountryProfile(targetCode);
    setCountryCode(profile.code);
    setCurrency(profile.currency);
    setCalendar(profile.calendar);
    setTimezone(profile.timezone);
    setFiscalFa(profile.fiscalYearStartFa);
    setFiscalEn(profile.fiscalYearStartEn);
    setTaxRatePercentStr(String(Number((profile.defaultTaxRateBps / 100).toFixed(2))));
    setTaxLabelFa(profile.taxLabelFa);
    setTaxLabelEn(profile.taxLabelEn);
  };

  const parsedTaxPercent = Math.max(
    0,
    Math.min(50, Number.parseFloat(taxRatePercentStr) || 0),
  );
  const currentTaxBps = Math.round(parsedTaxPercent * 100);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageSettings) return;
    setSaving(true);
    setSavedNotice(null);
    setSaveError(null);

    const parsedRate = Number.parseFloat(taxRatePercentStr);
    if (!Number.isFinite(parsedRate) || parsedRate < 0 || parsedRate > 50) {
      setSaveError(
        isFa
          ? 'نرخ مالیات باید عددی بین ۰ تا ۵۰ درصد باشد.'
          : 'Tax rate must be between 0% and 50%.',
      );
      setSaving(false);
      return;
    }

    const cleanPrefix = invoicePrefix.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (!cleanPrefix) {
      setSaveError(
        isFa
          ? 'پیشوند شماره فاکتور باید شامل حروف انگلیسی یا عدد باشد (مثلاً INV).'
          : 'Invoice prefix must contain alphanumeric characters (e.g. INV).',
      );
      setSaving(false);
      return;
    }

    const termsNum = Math.max(
      0,
      Math.min(365, Math.round(Number(paymentTermsDays) || 0)),
    );

    const resolvedCountryPack: CountryPackId = activeCountryProfile.countryPack;
    const resolvedCalendar: CalendarSystem = showIranOptions ? calendar : 'gregorian';
    const cleanNameEn = nameEn.trim() || cfg.name.en;
    const cleanNameFa = showIranOptions ? nameFa.trim() || cfg.name.fa : cleanNameEn;
    const cleanFiscalEn = fiscalEn.trim() || cfg.fiscalYearStart.en;
    const cleanFiscalFa = showIranOptions
      ? fiscalFa.trim() || cfg.fiscalYearStart.fa
      : cleanFiscalEn;
    const cleanTaxLabelEn = taxLabelEn.trim() || null;
    const cleanTaxLabelFa = showIranOptions
      ? taxLabelFa.trim() || null
      : cleanTaxLabelEn;

    const ok = await updateGeneralSettings({
      nameFa: cleanNameFa,
      nameEn: cleanNameEn,
      locale: selectedLocale,
      countryCode: activeCountryProfile.code,
      calendar: resolvedCalendar,
      currency,
      countryPack: resolvedCountryPack,
      timezone,
      fiscalYearStartFa: cleanFiscalFa,
      fiscalYearStartEn: cleanFiscalEn,
      defaultTaxRateBps: Math.round(parsedRate * 100),
      taxLabelFa: cleanTaxLabelFa,
      taxLabelEn: cleanTaxLabelEn,
      taxInclusive,
      invoicePrefix: cleanPrefix,
      defaultPaymentTermsDays: termsNum,
      businessLegalName: businessLegalName.trim() || null,
      businessTaxId: businessTaxId.trim() || null,
      businessPhone: businessPhone.trim() || null,
      businessEmail: businessEmail.trim() || null,
      businessAddress: businessAddress.trim() || null,
      invoiceFooterNote: invoiceFooterNote.trim() || null,
    });

    setSaving(false);
    if (ok) {
      setSavedNotice(
        isFa
          ? 'تنظیمات عمومی سازمان با موفقیت ذخیره و در تمام ماژول‌ها اعمال شد.'
          : 'General workspace settings saved and applied across all modules.',
      );
    } else {
      setSaveError(
        isFa
          ? 'ذخیره تنظیمات با خطا مواجه شد. لطفاً مقادیر ورودی را بررسی کنید.'
          : 'Failed to save settings. Please verify your inputs.',
      );
    }
  };

  const handleConfirmReset = async () => {
    if (!pendingResetMode) return;
    setResetBusy(true);
    await resetWorkspaceData(pendingResetMode === 'demo');
    setResetBusy(false);
    setPendingResetMode(null);
  };

  const handleDownloadBackup = async () => {
    setExportingBackup(true);
    setBackupError(null);
    try {
      const snapshot = await exportWorkspaceBackup();
      const jsonText = JSON.stringify(snapshot, null, 2);
      const blob = new Blob([jsonText], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `brandyar-backup-${cfg.id}-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
    } catch (err) {
      setBackupError(
        err instanceof Error ? err.message : 'Failed to export workspace backup.',
      );
    } finally {
      setExportingBackup(false);
    }
  };

  const handleDownloadGdprExport = async () => {
    if (!authToken) return;
    setGdprExporting(true);
    setGdprError(null);
    setGdprNotice(null);
    try {
      const payload = await apiDownloadGdprExport(authToken);
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `brandyar-gdpr-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
      setGdprNotice(
        isFa
          ? 'فایل کامل داده‌های شخصی حساب شما (مطابق GDPR) دانلود شد.'
          : 'Your personal GDPR data archive (JSON) has been downloaded.',
      );
    } catch (err) {
      setGdprError(
        err instanceof Error
          ? err.message
          : isFa
            ? 'دریافت خروجی GDPR ناموفق بود.'
            : 'Failed to export GDPR personal data archive.',
      );
    } finally {
      setGdprExporting(false);
    }
  };

  const sampleSubtotal = currency === 'IRT' ? 10_000_000 : 1_000;
  const sampleTaxAmount = taxInclusive
    ? sampleSubtotal - sampleSubtotal / (1 + parsedTaxPercent / 100)
    : (sampleSubtotal * parsedTaxPercent) / 100;
  const sampleTotal = taxInclusive
    ? sampleSubtotal
    : sampleSubtotal + sampleTaxAmount;

  const subTabs: Array<{
    id: GeneralSettingsSubTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'identity',
      label: isFa ? 'هویت کسب‌وکار' : 'Business Identity',
      icon: Building2,
    },
    {
      id: 'region',
      label: isFa ? 'منطقه و زبان' : 'Region & Locale',
      icon: Globe2,
    },
    {
      id: 'fx',
      label: isFa ? 'چندارزی و نرخ ارز' : 'Multi-Currency & FX',
      icon: ArrowLeftRight,
    },
    {
      id: 'tax',
      label: isFa ? 'مالیات و فاکتور' : 'Tax & Invoicing',
      icon: Receipt,
    },
    ...(canManageSettings
      ? [
          {
            id: 'data' as const,
            label: isFa ? 'پشتیبان و داده' : 'Backup & Data',
            icon: Database,
          },
        ]
      : []),
  ];

  const isFormTab = subTab === 'identity' || subTab === 'region' || subTab === 'tax';

  return (
    <div className="space-y-5">
      {/* Clean Sub-Navigation for General Settings */}
      <div className="bg-white border border-[#d2d2d7]/60 rounded-[16px] p-1.5 flex flex-wrap items-center justify-between gap-2 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
        <div className="flex flex-wrap items-center gap-1">
          {subTabs.map((item) => {
            const Icon = item.icon;
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubTab(item.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-[12px] text-[12.5px] font-medium transition-all ${
                  active
                    ? 'bg-[#1d1d1f] text-white shadow-xs dark:bg-[#f5f5f7] dark:text-[#1d1d1f]'
                    : 'text-[#6e6e73] hover:text-[#1d1d1f] hover:bg-[#f5f5f7] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7] dark:hover:bg-[#2c2c2e]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {canManageSettings && (
          <button
            type="button"
            onClick={() => setWizardOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[12px] text-[12px] font-medium text-[#0071e3] dark:text-[#2997ff] bg-[#0071e3]/8 dark:bg-[#2997ff]/15 hover:bg-[#0071e3]/14 dark:hover:bg-[#2997ff]/25 transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isFa ? 'راه‌انداز سریع' : 'Quick Setup'}
            </span>
          </button>
        )}
      </div>

      {isFormTab && (
        <form onSubmit={(e) => void handleSave(e)} className="space-y-5">
          {savedNotice && (
            <div className="px-4 py-3 rounded-[14px] bg-emerald-50 border border-emerald-200 text-emerald-900 text-[13px] flex items-center gap-2 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{savedNotice}</span>
            </div>
          )}

          {saveError && (
            <div className="px-4 py-3 rounded-[14px] bg-rose-50 border border-rose-200 text-rose-800 text-[13px] dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-300">
              {saveError}
            </div>
          )}

          {/* CARD 1: Business & Workspace Identity */}
          {subTab === 'identity' && (
            <section className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
        <div className="px-6 py-4 border-b border-[#f5f5f7] flex items-center gap-2.5 dark:border-[#2c2c2e]">
          <Building2 className="w-4 h-4 text-[#6e6e73] dark:text-[#a1a1a6]" />
          <div>
            <h3 className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {isFa ? 'هویت کسب‌وکار و اطلاعات رسمی' : 'Business Identity & Legal Profile'}
            </h3>
            <p className="text-[12px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
              {isFa
                ? 'نام فضا و مشخصات ثبتی که روی فاکتورها، پیش‌فاکتورها و پرتال مشتری نمایش داده می‌شود.'
                : 'Workspace title and legal contact details printed on invoices, quotes, and customer portal.'}
            </p>
          </div>
        </div>

        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          {showIranOptions && (
            <label className="space-y-1.5">
              <span className="text-[12.5px] font-medium text-[#424245] dark:text-[#d1d1d6]">
                {isFa ? 'نام فضای کاری (فارسی)' : 'Workspace Name (Persian)'}
              </span>
              <input
                type="text"
                disabled={!canManageSettings}
                value={nameFa}
                onChange={(e) => setNameFa(e.target.value)}
                className="w-full h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:bg-[#2c2c2e]/60 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
              />
            </label>
          )}

          <label className={`space-y-1.5 ${showIranOptions ? '' : 'md:col-span-2'}`}>
            <span className="text-[12.5px] font-medium text-[#424245] dark:text-[#d1d1d6]">
              {showIranOptions
                ? isFa
                  ? 'نام فضای کاری (انگلیسی)'
                  : 'Workspace Name (English)'
                : 'Workspace Name'}
            </span>
            <input
              type="text"
              dir="ltr"
              disabled={!canManageSettings}
              value={nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              className="w-full h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:bg-[#2c2c2e]/60 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-[12.5px] font-medium text-[#424245] dark:text-[#d1d1d6]">
              {isFa ? 'نام رسمی / ثبتی شرکت' : 'Registered Legal Name'}
            </span>
            <input
              type="text"
              disabled={!canManageSettings}
              value={businessLegalName}
              onChange={(e) => setBusinessLegalName(e.target.value)}
              placeholder={
                isFa ? 'مثلاً شرکت فناوری برندیار (سهامی خاص)' : 'e.g. Brandyar Technologies LLC'
              }
              className="w-full h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:bg-[#2c2c2e]/60 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-[12.5px] font-medium text-[#424245] dark:text-[#d1d1d6]">
              {isFa
                ? activeCountryProfile.taxIdLabelFa
                : activeCountryProfile.taxIdLabelEn}
            </span>
            <input
              type="text"
              dir="ltr"
              disabled={!canManageSettings}
              value={businessTaxId}
              onChange={(e) => setBusinessTaxId(e.target.value)}
              placeholder={
                activeCountryProfile.code === 'IR'
                  ? '14001234567'
                  : activeCountryProfile.code === 'AE'
                    ? '100012345600003'
                    : 'VAT / EIN / Tax ID'
              }
              className="w-full h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] font-mono text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:bg-[#2c2c2e]/60 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-[12.5px] font-medium text-[#424245] dark:text-[#d1d1d6]">
              {isFa ? 'شماره تماس رسمی' : 'Official Phone'}
            </span>
            <input
              type="text"
              dir="ltr"
              disabled={!canManageSettings}
              value={businessPhone}
              onChange={(e) => setBusinessPhone(e.target.value)}
              placeholder={isFa ? '021-88001234' : '+1 (555) 010-2030'}
              className="w-full h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:bg-[#2c2c2e]/60 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-[12.5px] font-medium text-[#424245] dark:text-[#d1d1d6]">
              {isFa ? 'ایمیل رسمی مالی و پشتیبانی' : 'Official Billing Email'}
            </span>
            <input
              type="email"
              dir="ltr"
              disabled={!canManageSettings}
              value={businessEmail}
              onChange={(e) => setBusinessEmail(e.target.value)}
              placeholder="billing@company.com"
              className="w-full h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:bg-[#2c2c2e]/60 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
            />
          </label>

          <label className="space-y-1.5 md:col-span-2">
            <span className="text-[12.5px] font-medium text-[#424245] dark:text-[#d1d1d6]">
              {isFa ? 'نشانی دفتر مرکزی' : 'Business Address'}
            </span>
            <input
              type="text"
              disabled={!canManageSettings}
              value={businessAddress}
              onChange={(e) => setBusinessAddress(e.target.value)}
              placeholder={
                isFa ? 'تهران، خیابان ولیعصر، ...' : '1200 Market St, Suite 400'
              }
              className="w-full h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:bg-[#2c2c2e]/60 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
            />
          </label>

          <label className="space-y-1.5 md:col-span-2">
            <span className="text-[12.5px] font-medium text-[#424245] dark:text-[#d1d1d6]">
              {isFa
                ? 'یادداشت پیش‌فرض پایین فاکتورها (شماره شبا / شرایط تسویه)'
                : 'Default Invoice Footer Note (Bank IBAN / Terms)'}
            </span>
            <textarea
              rows={2}
              disabled={!canManageSettings}
              value={invoiceFooterNote}
              onChange={(e) => setInvoiceFooterNote(e.target.value)}
              placeholder={
                isFa
                  ? 'مثلاً شماره شبا IR... — لطفاً پس از واریز رسید را ارسال فرمایید.'
                  : 'e.g. Wire transfer details or thank-you message printed on invoices.'
              }
              className="w-full p-3 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:bg-[#2c2c2e]/60 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
            />
          </label>
        </div>
            </section>
          )}

          {/* CARD 2: Region, Language, Calendar, Currency & Fiscal Year */}
          {subTab === 'region' && (
            <section className="bg-white border border-[#d2d2d7]/60 rounded-[18px] divide-y divide-[#f5f5f7] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60 dark:divide-[#2c2c2e]">
        <div className="px-6 py-4 flex items-center gap-2.5">
          <Globe2 className="w-4 h-4 text-[#6e6e73] dark:text-[#a1a1a6]" />
          <div>
            <h3 className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {isFa ? 'منطقه، زبان، ارز و سال مالی' : 'Region, Locale, Currency & Fiscal Year'}
            </h3>
            <p className="text-[12px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
              {isFa
                ? 'نحوه نمایش تاریخ، منطقه زمانی، واحد پول اصلی و شروع دوره مالی سازمان.'
                : 'Display language, date calendar, timezone, primary currency, and fiscal year cycle.'}
            </p>
          </div>
        </div>

        {/* Country / Jurisdiction Profile (independent from UI language) */}
        <div className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-0.5 max-w-lg">
            <div className="text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {isFa ? 'کشور فعالیت سازمان' : 'Organization Country / Jurisdiction'}
            </div>
            <div className="text-[12px] text-[#6e6e73] leading-relaxed dark:text-[#a1a1a6]">
              {activeCountryProfile.code === 'IR'
                ? isFa
                  ? 'تنظیمات ایران به‌صورت خودکار اعمال شد: تومان (IRT)، تقویم شمسی، ساعت تهران، سال مالی فروردین، مالیات ۱۰٪، سامانه مودیان، چک صیادی و درگاه‌های داخلی.'
                  : 'Iran regional configuration is automatically applied: IRT currency, Jalali calendar, Asia/Tehran timezone, Farvardin fiscal year, 10% VAT, Moadian e-invoicing, Sayadi checks, and local payment gateways.'
                : isFa
                  ? 'مستقل از زبان پنل است؛ می‌توانید پیش‌فرض‌های ارز، تقویم، منطقه زمانی و مالیات کشور انتخابی را با یک کلیک پر کرده و هر کدام را جداگانه تغییر دهید.'
                  : 'Independent from UI language — optionally apply this country’s default currency, calendar, timezone, and tax rate, then customize any field.'}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              disabled={!canManageSettings}
              value={activeCountryProfile.code}
              onChange={(e) => handleCountryCodeChange(e.target.value)}
              className="h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:bg-[#2c2c2e]/60 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
            >
              {visibleCountries.map((c) => (
                <option key={c.code} value={c.code}>
                  {isFa ? `${c.nameFa} (${c.currency})` : `${c.nameEn} (${c.currency})`}
                </option>
              ))}
            </select>
            {canManageSettings && (
              <button
                type="button"
                onClick={() => handleApplyCountryDefaults(activeCountryProfile.code)}
                className="h-10 px-3.5 rounded-xl bg-[#f5f5f7] dark:bg-[#2c2c2e] hover:bg-[#e8e8ed] dark:hover:bg-[#3a3a3c] text-[12px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7] whitespace-nowrap shrink-0 transition-colors"
              >
                {isFa ? 'اعمال پیش‌فرض' : 'Apply Defaults'}
              </button>
            )}
          </div>
        </div>

        {/* Appearance / Theme Mode */}
        <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {t(locale, 'appearanceTitle')}
            </div>
            <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6] mt-0.5">
              {t(locale, 'appearanceDesc')}
            </div>
          </div>
          <div className="inline-flex flex-wrap gap-1 p-1 bg-[#f5f5f7] dark:bg-[#2c2c2e] rounded-xl self-start">
            {(
              [
                ['light', t(locale, 'lightModeLabel'), Sun],
                ['dark', t(locale, 'darkModeLabel'), Moon],
                ['system', t(locale, 'systemThemeLabel'), Monitor],
              ] as Array<[ThemeMode, string, React.ComponentType<{ className?: string }>]>
            ).map(([option, label, Icon]) => (
              <button
                key={option}
                type="button"
                onClick={() => setThemePreference(option)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[12.5px] font-medium rounded-lg transition-all whitespace-nowrap ${
                  themeMode === option
                    ? 'bg-white dark:bg-[#1c1c1e] text-[#1d1d1f] dark:text-[#f5f5f7] shadow-xs'
                    : 'text-[#6e6e73] dark:text-[#a1a1a6] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Language */}
        <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {t(locale, 'languageLabel')}
            </div>
            <div className="text-[12px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
              {t(locale, 'languageSubDesc')}
            </div>
          </div>
          <div className="inline-flex flex-wrap gap-1 p-1 bg-[#f5f5f7] rounded-xl self-start dark:bg-[#2c2c2e]">
            {languages.map((lang) => (
              <button
                key={lang.code}
                type="button"
                disabled={!canManageSettings}
                onClick={() => {
                  setSelectedLocale(lang.code);
                  if (lang.code !== 'fa' && countryCode !== 'IR' && calendar === 'jalali') {
                    setCalendar('gregorian');
                  }
                }}
                className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded-lg transition-all disabled:opacity-60 ${
                  selectedLocale === lang.code
                    ? 'bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                    : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                }`}
              >
                {lang.nameNative}
              </button>
            ))}
          </div>
        </div>

        {/* Calendar & Currency */}
        <div
          className={`p-6 grid grid-cols-1 gap-6 ${showIranOptions ? 'md:grid-cols-2' : ''}`}
        >
          {showIranOptions && (
            <div className="space-y-2.5">
              <div>
                <div className="text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'calendarLabel')}
                </div>
                <div className="text-[12px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                  {t(locale, 'calendarSubDesc')}
                </div>
              </div>
              <div className="inline-flex p-1 bg-[#f5f5f7] rounded-xl dark:bg-[#2c2c2e]">
                {(
                  [
                    ['jalali', t(locale, 'jalali')],
                    ['gregorian', t(locale, 'gregorian')],
                  ] as [CalendarSystem, string][]
                ).map(([cal, label]) => (
                  <button
                    key={cal}
                    type="button"
                    disabled={!canManageSettings}
                    onClick={() => setCalendar(cal)}
                    className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded-lg transition-all disabled:opacity-60 ${
                      calendar === cal
                        ? 'bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                        : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2.5">
            <div>
              <div className="text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'currencyLabel')}
              </div>
              <div className="text-[12px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                {isFa
                  ? 'واحد پول اصلی نمایش مبالغ، فاکتورها و گزارش‌های مالی.'
                  : 'Primary display currency for sales, invoices, and accounting.'}
              </div>
            </div>
            <select
              disabled={!canManageSettings}
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="w-full max-w-xs h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:bg-[#2c2c2e]/60 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
            >
              {visibleCurrencies.map((cur) => (
                <option key={cur.code} value={cur.code}>
                  {isFa ? cur.labelFa : cur.labelEn}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Timezone & Fiscal Year */}
        <div
          className={`p-6 grid grid-cols-1 gap-4 ${
            showIranOptions ? 'md:grid-cols-3' : 'md:grid-cols-2'
          }`}
        >
          <label className="space-y-1.5">
            <span className="text-[12.5px] font-medium text-[#424245] dark:text-[#d1d1d6]">
              {isFa ? 'منطقه زمانی (Timezone)' : 'Timezone'}
            </span>
            <select
              disabled={!canManageSettings}
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:bg-[#2c2c2e]/60 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
            >
              {visibleTimezones.map((tz) => (
                <option key={tz.value} value={tz.value}>
                  {isFa ? tz.labelFa : tz.labelEn}
                </option>
              ))}
            </select>
          </label>

          {showIranOptions && (
            <label className="space-y-1.5">
              <span className="text-[12.5px] font-medium text-[#424245] dark:text-[#d1d1d6]">
                {isFa ? 'شروع سال مالی (فارسی)' : 'Fiscal Year Label (FA)'}
              </span>
              <input
                type="text"
                disabled={!canManageSettings}
                value={fiscalFa}
                onChange={(e) => setFiscalFa(e.target.value)}
                className="w-full h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:bg-[#2c2c2e]/60 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
              />
            </label>
          )}

          <label className="space-y-1.5">
            <span className="text-[12.5px] font-medium text-[#424245] dark:text-[#d1d1d6]">
              {showIranOptions
                ? isFa
                  ? 'شروع سال مالی (انگلیسی)'
                  : 'Fiscal Year Label (EN)'
                : 'Fiscal Year Label'}
            </span>
            <input
              type="text"
              dir="ltr"
              disabled={!canManageSettings}
              value={fiscalEn}
              onChange={(e) => setFiscalEn(e.target.value)}
              className="w-full h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:bg-[#2c2c2e]/60 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
            />
          </label>

          <div
            className={`${showIranOptions ? 'md:col-span-3' : 'md:col-span-2'} flex flex-wrap items-center gap-1.5`}
          >
            <span className="text-[11.5px] text-[#6e6e73] me-1 dark:text-[#a1a1a6]">
              {isFa ? 'انتخاب سریع سال مالی:' : 'Quick presets:'}
            </span>
            {visibleFiscalPresets.map((preset) => (
              <button
                key={preset.en}
                type="button"
                disabled={!canManageSettings}
                onClick={() => {
                  setFiscalFa(preset.fa);
                  setFiscalEn(preset.en);
                }}
                className="px-2.5 py-1 rounded-lg bg-[#f5f5f7] hover:bg-[#e8e8ed] border border-[#d2d2d7]/70 text-[11.5px] text-[#424245] disabled:opacity-50 dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:border-[#38383a]/70 dark:text-[#d1d1d6]"
              >
                {isFa ? preset.fa : preset.en}
              </button>
            ))}
          </div>
        </div>
            </section>
          )}

          {/* CARD 3: Tax Rules, Compliance Framework & Invoicing Defaults */}
          {subTab === 'tax' && (
            <section className="bg-white border border-[#d2d2d7]/60 rounded-[18px] divide-y divide-[#f5f5f7] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60 dark:divide-[#2c2c2e]">
        <div className="px-6 py-4 flex items-center gap-2.5">
          <Receipt className="w-4 h-4 text-[#6e6e73] dark:text-[#a1a1a6]" />
          <div>
            <h3 className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {isFa ? 'قوانین مالیاتی و تنظیمات فاکتور' : 'Tax Engine & Invoicing Rules'}
            </h3>
            <p className="text-[12px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
              {isFa
                ? 'نرخ مالیات دلخواه، عنوان مالیات، نحوه محاسبه و تنظیمات پیش‌فرض فاکتور را مشخص کنید.'
                : 'Configure custom tax rates (0%–50%), tax labels, inclusive/exclusive pricing, and invoicing defaults.'}
            </p>
          </div>
        </div>

        {/* Custom Tax Rate + Regional Presets */}
        <div className="p-6 space-y-4">
          <div
            className={`grid grid-cols-1 gap-4 ${
              showIranOptions ? 'md:grid-cols-3' : 'md:grid-cols-2'
            }`}
          >
            <label className="space-y-1.5">
              <span className="text-[12.5px] font-medium text-[#424245] dark:text-[#d1d1d6]">
                {isFa ? 'نرخ مالیات پیش‌فرض (٪)' : 'Default Tax Rate (%)'}
              </span>
              <div className="relative">
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  max="50"
                  dir="ltr"
                  disabled={!canManageSettings}
                  value={taxRatePercentStr}
                  onChange={(e) => setTaxRatePercentStr(e.target.value)}
                  className="w-full h-10 px-3.5 pe-9 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[14px] font-semibold tabular-nums text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:bg-[#2c2c2e]/60 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[13px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                  %
                </span>
              </div>
            </label>

            {showIranOptions && (
              <label className="space-y-1.5">
                <span className="text-[12.5px] font-medium text-[#424245] dark:text-[#d1d1d6]">
                  {isFa ? 'عنوان مالیات در فاکتور (فارسی)' : 'Tax Label (Persian)'}
                </span>
                <input
                  type="text"
                  disabled={!canManageSettings}
                  value={taxLabelFa}
                  onChange={(e) => setTaxLabelFa(e.target.value)}
                  placeholder="مالیات بر ارزش افزوده"
                  className="w-full h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:bg-[#2c2c2e]/60 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
                />
              </label>
            )}

            <label className="space-y-1.5">
              <span className="text-[12.5px] font-medium text-[#424245] dark:text-[#d1d1d6]">
                {showIranOptions
                  ? isFa
                    ? 'عنوان مالیات در فاکتور (انگلیسی)'
                    : 'Tax Label (English)'
                  : 'Tax Label'}
              </span>
              <input
                type="text"
                dir="ltr"
                disabled={!canManageSettings}
                value={taxLabelEn}
                onChange={(e) => setTaxLabelEn(e.target.value)}
                placeholder="VAT / Sales Tax / GST"
                className="w-full h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:bg-[#2c2c2e]/60 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
              />
            </label>
          </div>

          {/* Quick Tax Presets */}
          <div className="space-y-1.5">
            <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
              {isFa
                ? 'انتخاب سریع نرخ‌های رایج (یا عدد دلخواه بالا را تایپ کنید):'
                : 'Quick regional rates (or enter any custom percentage above):'}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {visibleTaxPresets.map((preset) => {
                const isSelected = currentTaxBps === preset.bps;
                return (
                  <button
                    key={preset.bps}
                    type="button"
                    disabled={!canManageSettings}
                    onClick={() => {
                      setTaxRatePercentStr(String(preset.bps / 100));
                      setTaxLabelFa(preset.taxNameFa);
                      setTaxLabelEn(preset.taxNameEn);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-[12px] font-medium tabular-nums border transition-colors disabled:opacity-50 ${
                      isSelected
                        ? 'bg-[#1d1d1f] text-white border-[#1d1d1f] dark:bg-[#f5f5f7] dark:text-[#1d1d1f] dark:border-[#f5f5f7]'
                        : 'bg-[#f5f5f7] text-[#1d1d1f] border-[#d2d2d7]/70 hover:border-[#86868b] dark:bg-[#2c2c2e] dark:text-[#f5f5f7] dark:border-[#38383a]/70 dark:hover:border-[#636366]'
                    }`}
                  >
                    {isFa ? preset.labelFa : preset.labelEn}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tax Calculation Mode + Live Preview */}
          <div className="pt-2 grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#f5f5f7]/80 border border-[#d2d2d7]/60 dark:bg-[#2c2c2e]/80 dark:border-[#38383a]/60">
              <div>
                <div className="text-[13px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {isFa ? 'نحوه اعمال مالیات روی قیمت‌ها' : 'Tax Calculation Mode'}
                </div>
                <div className="text-[11.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                  {taxInclusive
                    ? isFa
                      ? 'قیمت کالاها شامل مالیات است (Tax Inclusive)'
                      : 'Catalog prices already include tax (Inclusive)'
                    : isFa
                      ? 'مالیات به جمع کل فاکتور اضافه می‌شود (Tax Exclusive)'
                      : 'Tax is added on top of subtotal (Exclusive)'}
                </div>
              </div>
              <div className="inline-flex p-0.5 bg-white border border-[#d2d2d7] rounded-lg shrink-0 dark:bg-[#1c1c1e] dark:border-[#38383a]">
                <button
                  type="button"
                  disabled={!canManageSettings}
                  onClick={() => setTaxInclusive(false)}
                  className={`px-2.5 py-1 text-[11.5px] font-medium rounded-md ${
                    !taxInclusive
                      ? 'bg-[#1d1d1f] text-white dark:bg-[#f5f5f7] dark:text-[#1d1d1f]'
                      : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                  }`}
                >
                  {isFa ? 'افزوده' : 'Exclusive'}
                </button>
                <button
                  type="button"
                  disabled={!canManageSettings}
                  onClick={() => setTaxInclusive(true)}
                  className={`px-2.5 py-1 text-[11.5px] font-medium rounded-md ${
                    taxInclusive
                      ? 'bg-[#1d1d1f] text-white dark:bg-[#f5f5f7] dark:text-[#1d1d1f]'
                      : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                  }`}
                >
                  {isFa ? 'داخل قیمت' : 'Inclusive'}
                </button>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#fbfbfd] border border-[#d2d2d7]/60 text-[12px] text-[#424245] flex items-center justify-between gap-3 tabular-nums dark:bg-[#161618] dark:border-[#38383a]/60 dark:text-[#d1d1d6]">
              <span>
                {isFa ? 'پیش‌نمایش محاسبه روی فاکتور نمونه:' : 'Sample invoice preview:'}
              </span>
              <span className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {isFa
                  ? `${Math.round(sampleSubtotal).toLocaleString('fa-IR')} + ${Math.round(sampleTaxAmount).toLocaleString('fa-IR')} (${parsedTaxPercent.toLocaleString('fa-IR')}٪) = ${Math.round(sampleTotal).toLocaleString('fa-IR')} ${currency === 'IRT' ? 'تومان' : currency}`
                  : `${sampleSubtotal.toLocaleString('en-US')} + ${sampleTaxAmount.toFixed(2)} (${parsedTaxPercent}%) = ${sampleTotal.toFixed(2)} ${currency}`}
              </span>
            </div>
          </div>
        </div>

        {/* Invoice Prefix & Default Payment Terms */}
        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="space-y-1.5">
            <span className="text-[12.5px] font-medium text-[#424245] dark:text-[#d1d1d6]">
              {isFa ? 'پیشوند شماره فاکتورها' : 'Invoice Number Prefix'}
            </span>
            <input
              type="text"
              dir="ltr"
              maxLength={12}
              disabled={!canManageSettings}
              value={invoicePrefix}
              onChange={(e) => setInvoicePrefix(e.target.value.toUpperCase())}
              placeholder="INV"
              className="w-full h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] font-mono text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:bg-[#2c2c2e]/60 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
            />
          </label>

          <div className="space-y-1.5">
            <label className="text-[12.5px] font-medium text-[#424245] block dark:text-[#d1d1d6]">
              {isFa ? 'مهلت تسویه پیش‌فرض فاکتور (روز)' : 'Default Payment Terms (Days)'}
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min="0"
                max="365"
                dir="ltr"
                disabled={!canManageSettings}
                value={paymentTermsDays}
                onChange={(e) => setPaymentTermsDays(e.target.value)}
                className="w-24 h-10 px-3 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] tabular-nums text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:bg-[#2c2c2e]/60 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
              />
              <div className="flex flex-wrap gap-1.5">
                {PAYMENT_TERMS_PRESETS.map((days) => (
                  <button
                    key={days}
                    type="button"
                    disabled={!canManageSettings}
                    onClick={() => setPaymentTermsDays(String(days))}
                    className={`px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium tabular-nums border ${
                      Number(paymentTermsDays) === days
                        ? 'bg-[#1d1d1f] text-white border-[#1d1d1f] dark:bg-[#f5f5f7] dark:text-[#1d1d1f] dark:border-[#f5f5f7]'
                        : 'bg-[#f5f5f7] text-[#424245] border-[#d2d2d7]/70 hover:border-[#86868b] dark:bg-[#2c2c2e] dark:text-[#d1d1d6] dark:border-[#38383a]/70 dark:hover:border-[#636366]'
                    }`}
                  >
                    {days === 0
                      ? isFa
                        ? 'نقدی'
                        : 'Due on receipt'
                      : isFa
                        ? `${days.toLocaleString('fa-IR')} روز`
                        : `Net ${days}`}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
            </section>
          )}

          {/* Primary Save Action Bar */}
          {canManageSettings && (
            <div className="flex items-center justify-between gap-4 bg-white border border-[#d2d2d7]/70 rounded-[16px] px-6 py-4 dark:bg-[#1c1c1e] dark:border-[#38383a]/70">
              <div className="text-[12.5px] text-[#6e6e73] flex items-center gap-2 dark:text-[#a1a1a6]">
                <Check className="w-4 h-4 text-emerald-600 shrink-0 dark:text-emerald-400" />
                <span>
                  {isFa
                    ? 'تغییرات روی فاکتورها، سفارش‌ها و پیش‌فاکتورهای جدید اعمال می‌شود.'
                    : 'Changes apply automatically across your workspace and new documents.'}
                </span>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="h-10 px-5 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white text-[13px] font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-60 shrink-0"
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                <span>
                  {saving
                    ? isFa
                      ? 'در حال ذخیره...'
                      : 'Saving...'
                    : isFa
                      ? 'ذخیره تنظیمات'
                      : 'Save Settings'}
                </span>
              </button>
            </div>
          )}
        </form>
      )}

      {/* CARD 2B: Multi-Currency & Live FX Rates (standalone outside General Settings form) */}
      {subTab === 'fx' && (
        <section className="bg-white border border-[#d2d2d7]/60 rounded-[18px] divide-y divide-[#f5f5f7] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60 dark:divide-[#2c2c2e]">
          <div className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <ArrowLeftRight className="w-4 h-4 text-[#6e6e73] dark:text-[#a1a1a6]" />
              <div>
                <h3 className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {isFa
                    ? 'چندارزی و نرخ تبدیل زنده (Multi-Currency & Live FX)'
                    : 'Multi-Currency & Live FX Rates'}
                </h3>
                <p className="text-[12px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                  {isFa
                    ? 'نرخ هر ارز به ازای ۱ دلار مبنا (USD). فاکتورها نرخ لحظه صدور را قفل می‌کنند و هنگام تسویه سود یا زیان تسعیر ارز (۴۲۰۰ / ۵۹۰۰) خودکار ثبت می‌شود.'
                    : 'Rates per 1 base USD. Invoices lock their FX rate at issuance and automatically post realized FX Gain (4200) or Loss (5900) upon settlement.'}
                </p>
              </div>
            </div>
            {canManageFx && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={fxSyncing || fxSaving}
                  onClick={() => void handleSyncLiveFx()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[12px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] border border-[#d2d2d7] rounded-full transition-colors disabled:opacity-50 dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:border-[#38383a]"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${fxSyncing ? 'animate-spin' : ''}`} />
                  <span>
                    {fxSyncing
                      ? isFa
                        ? 'در حال همگام‌سازی...'
                        : 'Syncing...'
                      : isFa
                        ? 'دریافت نرخ زنده'
                        : 'Sync Live Rates'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={fxSaving || fxSyncing}
                  onClick={() => void handleSaveManualFx()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-[12px] font-medium text-white bg-[#1d1d1f] hover:bg-black rounded-full transition-colors disabled:opacity-50 dark:text-[#1d1d1f] dark:bg-[#f5f5f7] dark:hover:bg-white"
                >
                  {fxSaving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>{isFa ? 'ذخیره نرخ‌ها' : 'Save Rates'}</span>
                </button>
              </div>
            )}
          </div>

          {(fxNotice || fxError) && (
            <div className="px-6 py-3">
              {fxNotice && (
                <div className="flex items-center gap-2 text-[12.5px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2 dark:text-emerald-300 dark:bg-emerald-500/15 dark:border-emerald-500/30">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>{fxNotice}</span>
                </div>
              )}
              {fxError && (
                <div className="text-[12.5px] text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2 dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30">
                  {translateError(locale, fxError)}
                </div>
              )}
            </div>
          )}

          <div className="p-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {visibleCurrencies.map((cur) => {
                const entry = cfg.fxRateEntries?.find(
                  (e) => e.currency === cur.code,
                );
                const isBase = cur.code === 'USD';
                const sourceLabel = isBase
                  ? isFa
                    ? 'مبنا'
                    : 'Base'
                  : entry?.source === 'live'
                    ? isFa
                      ? 'زنده'
                      : 'Live'
                    : entry?.source === 'manual'
                      ? isFa
                        ? 'دستی'
                        : 'Manual'
                      : isFa
                        ? 'پیش‌فرض'
                        : 'Default';

                return (
                  <div
                    key={cur.code}
                    className="p-3.5 rounded-2xl bg-[#f5f5f7]/70 border border-[#e5e5ea] flex flex-col gap-2 dark:bg-[#2c2c2e]/70 dark:border-[#2c2c2e]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-[13px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {cur.code}
                        </span>
                        <span className="text-[11.5px] text-[#6e6e73] truncate dark:text-[#a1a1a6]">
                          {isFa ? cur.labelFa : cur.labelEn}
                        </span>
                      </div>
                      <span
                        className={`text-[10.5px] font-medium ${
                          entry?.source === 'live'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : entry?.source === 'manual'
                              ? 'text-[#0071e3] dark:text-[#2997ff]'
                              : 'text-[#86868b] dark:text-[#8e8e93]'
                        }`}
                      >
                        {sourceLabel}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-[#86868b] shrink-0 dark:text-[#8e8e93]" dir="ltr">
                        1 USD =
                      </span>
                      <input
                        type="number"
                        inputMode="decimal"
                        dir="ltr"
                        step="any"
                        min="0"
                        disabled={isBase || !canManageFx}
                        value={isBase ? '1' : fxDrafts[cur.code] ?? ''}
                        onChange={(e) =>
                          setFxDrafts((prev) => ({
                            ...prev,
                            [cur.code]: e.target.value,
                          }))
                        }
                        className="w-full h-9 px-3 rounded-xl bg-white border border-[#d2d2d7] text-[13px] font-mono text-[#1d1d1f] tabular-nums focus:outline-none focus:border-[#0071e3] disabled:bg-[#f5f5f7] disabled:text-[#6e6e73] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
                      />
                    </div>

                    {entry?.updatedAt && !isBase && (
                      <div className="text-[10.5px] text-[#86868b] tabular-nums dark:text-[#8e8e93]">
                        {isFa ? 'بروزرسانی: ' : 'Updated: '}
                        {formatDate(entry.updatedAt, calendar, locale, true)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* CARD 4: Backup & Data Management */}
      {subTab === 'data' && canManageSettings && (
        <section className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 space-y-5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'wsBackupTitle')}
              </div>
              <div className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                {t(locale, 'wsBackupDesc')}
              </div>
            </div>
            <button
              type="button"
              disabled={exportingBackup}
              onClick={() => void handleDownloadBackup()}
              className="inline-flex items-center gap-2 px-4 py-2 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-xl hover:border-[#86868b] disabled:opacity-60 shrink-0 self-start dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a] dark:hover:border-[#636366]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>
                {exportingBackup
                  ? t(locale, 'wsExportingBackup')
                  : t(locale, 'wsDownloadBackupBtn')}
              </span>
            </button>
          </div>

          {backupError && (
            <div className="p-3 text-[12.5px] text-rose-700 bg-rose-50 border border-rose-200 rounded-[12px] dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30">
              {translateError(locale, backupError)}
            </div>
          )}

          <div className="pt-4 border-t border-[#f5f5f7] space-y-3 dark:border-[#2c2c2e]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-[15px] font-semibold text-[#1d1d1f] flex items-center gap-2 dark:text-[#f5f5f7]">
                  <Shield className="w-4 h-4 text-[#0071e3] dark:text-[#2997ff]" />
                  <span>
                    {isFa
                      ? 'حریم خصوصی GDPR، اسناد حقوقی و خروجی شخصی'
                      : 'GDPR Privacy, Legal Center & Personal Export'}
                  </span>
                </div>
                <div className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                  {isFa
                    ? 'دریافت آرشیو JSON اطلاعات کاربری یا مشاهده قرارداد پردازش داده (DPA) و سیاست کوکی‌ها. برای حذف دائمی حساب کاربری از بخش «امنیت» استفاده کنید.'
                    : 'Download a portable JSON copy of your personal account data or review legal agreements. Visit Settings → Security for permanent account deletion.'}
                </div>
              </div>
              <button
                type="button"
                disabled={gdprExporting}
                onClick={() => void handleDownloadGdprExport()}
                className="inline-flex items-center gap-2 px-4 py-2 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-xl hover:border-[#86868b] disabled:opacity-60 shrink-0 self-start dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a] dark:hover:border-[#636366]"
              >
                {gdprExporting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>
                  {gdprExporting
                    ? isFa
                      ? 'در حال آماده‌سازی...'
                      : 'Preparing...'
                    : isFa
                      ? 'خروجی داده‌های شخصی (GDPR)'
                      : 'Export GDPR Data'}
                </span>
              </button>
            </div>

            {gdprNotice && (
              <div className="p-3 text-[12.5px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-[12px] dark:text-emerald-300 dark:bg-emerald-500/15 dark:border-emerald-500/30">
                {gdprNotice}
              </div>
            )}
            {gdprError && (
              <div className="p-3 text-[12.5px] text-rose-700 bg-rose-50 border border-rose-200 rounded-[12px] dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30">
                {translateError(locale, gdprError)}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1 text-[12px]">
              <a
                href="/terms"
                className="px-3 py-1.5 rounded-lg bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#424245] font-medium transition-colors dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:text-[#d1d1d6]"
              >
                {isFa ? 'شرایط استفاده' : 'Terms of Service'}
              </a>
              <a
                href="/privacy"
                className="px-3 py-1.5 rounded-lg bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#424245] font-medium transition-colors dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:text-[#d1d1d6]"
              >
                {isFa ? 'حریم خصوصی' : 'Privacy Policy'}
              </a>
              <a
                href="/dpa"
                className="px-3 py-1.5 rounded-lg bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#424245] font-medium transition-colors dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:text-[#d1d1d6]"
              >
                {isFa ? 'توافق‌نامه GDPR (DPA)' : 'GDPR DPA'}
              </a>
              <a
                href="/cookies"
                className="px-3 py-1.5 rounded-lg bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#424245] font-medium transition-colors dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:text-[#d1d1d6]"
              >
                {isFa ? 'سیاست کوکی‌ها' : 'Cookie Policy'}
              </a>
            </div>
          </div>

          <div className="pt-4 border-t border-[#f5f5f7] space-y-3 dark:border-[#2c2c2e]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'wsCleanStartTitle')}
                </div>
                <div className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                  {t(locale, 'wsCleanStartDesc')}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0 self-start">
                <button
                  type="button"
                  onClick={() => setPendingResetMode('clean')}
                  className="px-4 py-1.5 text-[12.5px] font-medium text-rose-700 bg-[#f5f5f7] border border-[#d2d2d7] rounded-xl hover:border-rose-400 transition-colors dark:text-rose-400 dark:bg-[#2c2c2e] dark:border-[#38383a]"
                >
                  {t(locale, 'wsStartCleanBtn')}
                </button>
                <button
                  type="button"
                  onClick={() => setPendingResetMode('demo')}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-xl hover:border-[#86868b] transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a] dark:hover:border-[#636366]"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t(locale, 'resetDemo')}</span>
                </button>
              </div>
            </div>

            {pendingResetMode && (
              <div className="p-4 bg-rose-50 border border-rose-200 rounded-[14px] space-y-3 dark:bg-rose-500/15 dark:border-rose-500/30">
                <p className="text-[12.5px] text-rose-800 leading-relaxed dark:text-rose-300">
                  {pendingResetMode === 'clean'
                    ? t(locale, 'wsConfirmCleanMsg')
                    : t(locale, 'wsConfirmLoadDemoMsg')}
                </p>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={resetBusy}
                    onClick={() => setPendingResetMode(null)}
                    className="px-3.5 py-1.5 text-[12px] font-medium text-[#424245] bg-white border border-[#d2d2d7] rounded-lg dark:text-[#d1d1d6] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                  >
                    {t(locale, 'cancel')}
                  </button>
                  <button
                    type="button"
                    disabled={resetBusy}
                    onClick={() => void handleConfirmReset()}
                    className="px-4 py-1.5 text-[12px] font-medium text-white bg-rose-700 rounded-lg hover:bg-rose-800 disabled:opacity-60"
                  >
                    {t(locale, 'wsConfirmProceedBtn')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      <GlobalOnboardingWizard
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
      />
    </div>
  );
}
