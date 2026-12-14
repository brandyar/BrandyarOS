import React, { useEffect, useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Download,
  Globe2,
  Loader2,
  Receipt,
  RotateCcw,
  Save,
} from 'lucide-react';
import { t, translateError } from '../lib/i18n';
import {
  COUNTRY_PROFILES,
  SUPPORTED_CURRENCIES,
  getCountryProfile,
} from '../lib/countries';
import { useWorkspace } from '../store/useWorkspaceStore';
import type { CalendarSystem, CountryPackId, CurrencyCode } from '../types/os';

const TAX_PRESETS: Array<{
  bps: number;
  labelFa: string;
  labelEn: string;
  taxNameFa: string;
  taxNameEn: string;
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

const TIMEZONE_OPTIONS = [
  { value: 'Asia/Tehran', labelFa: 'تهران (UTC+3:30)', labelEn: 'Asia/Tehran (UTC+3:30)' },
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
];

const FISCAL_YEAR_PRESETS = [
  { fa: 'فروردین (۱۴۰۵)', en: 'Farvardin (1405)' },
  { fa: 'ژانویه (۲۰۲۶)', en: 'January (FY26)' },
  { fa: 'آوریل (۲۰۲۶)', en: 'April (FY26)' },
  { fa: 'جولای (۲۰۲۶)', en: 'July (FY26)' },
];

const PAYMENT_TERMS_PRESETS = [0, 7, 14, 30, 60];

export function GeneralSettingsPanel() {
  const {
    state,
    languages,
    hasPermission,
    updateGeneralSettings,
    resetWorkspaceData,
    exportWorkspaceBackup,
  } = useWorkspace();

  const cfg = state.config;
  const locale = cfg.locale;
  const isFa = locale === 'fa';
  const canManageSettings = hasPermission('settings:manage');

  // Form State synchronized with workspace config
  const [nameFa, setNameFa] = useState(cfg.name.fa);
  const [nameEn, setNameEn] = useState(cfg.name.en);
  const [selectedLocale, setSelectedLocale] = useState(cfg.locale);
  const [countryCode, setCountryCode] = useState<string>(
    cfg.countryCode || (cfg.countryPack === 'pack-ir-essentials' ? 'IR' : 'US'),
  );
  const [calendar, setCalendar] = useState<CalendarSystem>(cfg.calendar);
  const [currency, setCurrency] = useState<CurrencyCode>(cfg.currency);
  const [countryPack, setCountryPack] = useState<CountryPackId>(cfg.countryPack);
  const [timezone, setTimezone] = useState(cfg.timezone || 'Asia/Tehran');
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

  useEffect(() => {
    setNameFa(cfg.name.fa);
    setNameEn(cfg.name.en);
    setSelectedLocale(cfg.locale);
    setCountryCode(
      cfg.countryCode || (cfg.countryPack === 'pack-ir-essentials' ? 'IR' : 'US'),
    );
    setCalendar(cfg.calendar);
    setCurrency(cfg.currency);
    setCountryPack(cfg.countryPack);
    setTimezone(cfg.timezone || 'Asia/Tehran');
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

  const handleApplyCountryDefaults = (targetCode: string) => {
    const profile = getCountryProfile(targetCode);
    setCountryCode(profile.code);
    setCurrency(profile.currency);
    setCalendar(profile.calendar);
    setTimezone(profile.timezone);
    setCountryPack(profile.countryPack);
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

    const ok = await updateGeneralSettings({
      nameFa: nameFa.trim() || cfg.name.fa,
      nameEn: nameEn.trim() || cfg.name.en,
      locale: selectedLocale,
      countryCode,
      calendar,
      currency,
      countryPack,
      timezone,
      fiscalYearStartFa: fiscalFa.trim() || cfg.fiscalYearStart.fa,
      fiscalYearStartEn: fiscalEn.trim() || cfg.fiscalYearStart.en,
      defaultTaxRateBps: Math.round(parsedRate * 100),
      taxLabelFa: taxLabelFa.trim() || null,
      taxLabelEn: taxLabelEn.trim() || null,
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

  const sampleSubtotal = currency === 'IRT' ? 10_000_000 : 1_000;
  const sampleTaxAmount = taxInclusive
    ? sampleSubtotal - sampleSubtotal / (1 + parsedTaxPercent / 100)
    : (sampleSubtotal * parsedTaxPercent) / 100;
  const sampleTotal = taxInclusive
    ? sampleSubtotal
    : sampleSubtotal + sampleTaxAmount;

  return (
    <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
      {savedNotice && (
        <div className="px-4 py-3 rounded-[14px] bg-emerald-50 border border-emerald-200 text-emerald-900 text-[13px] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {saveError && (
        <div className="px-4 py-3 rounded-[14px] bg-rose-50 border border-rose-200 text-rose-800 text-[13px]">
          {saveError}
        </div>
      )}

      {/* CARD 1: Business & Workspace Identity */}
      <section className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#f5f5f7] flex items-center gap-2.5">
          <Building2 className="w-4 h-4 text-[#6e6e73]" />
          <div>
            <h3 className="text-[15px] font-semibold text-[#1d1d1f]">
              {isFa ? 'هویت کسب‌وکار و اطلاعات رسمی' : 'Business Identity & Legal Profile'}
            </h3>
            <p className="text-[12px] text-[#6e6e73] mt-0.5">
              {isFa
                ? 'نام فضا و مشخصات ثبتی که روی فاکتورها، پیش‌فاکتورها و پرتال مشتری نمایش داده می‌شود.'
                : 'Workspace title and legal contact details printed on invoices, quotes, and customer portal.'}
            </p>
          </div>
        </div>

        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="space-y-1.5">
            <span className="text-[12.5px] font-medium text-[#424245]">
              {isFa ? 'نام فضای کاری (فارسی)' : 'Workspace Name (Persian)'}
            </span>
            <input
              type="text"
              disabled={!canManageSettings}
              value={nameFa}
              onChange={(e) => setNameFa(e.target.value)}
              className="w-full h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-[12.5px] font-medium text-[#424245]">
              {isFa ? 'نام فضای کاری (انگلیسی)' : 'Workspace Name (English)'}
            </span>
            <input
              type="text"
              dir="ltr"
              disabled={!canManageSettings}
              value={nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              className="w-full h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-[12.5px] font-medium text-[#424245]">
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
              className="w-full h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-[12.5px] font-medium text-[#424245]">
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
              className="w-full h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] font-mono text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-[12.5px] font-medium text-[#424245]">
              {isFa ? 'شماره تماس رسمی' : 'Official Phone'}
            </span>
            <input
              type="text"
              dir="ltr"
              disabled={!canManageSettings}
              value={businessPhone}
              onChange={(e) => setBusinessPhone(e.target.value)}
              placeholder={isFa ? '021-88001234' : '+1 (555) 010-2030'}
              className="w-full h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-[12.5px] font-medium text-[#424245]">
              {isFa ? 'ایمیل رسمی مالی و پشتیبانی' : 'Official Billing Email'}
            </span>
            <input
              type="email"
              dir="ltr"
              disabled={!canManageSettings}
              value={businessEmail}
              onChange={(e) => setBusinessEmail(e.target.value)}
              placeholder="billing@company.com"
              className="w-full h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60"
            />
          </label>

          <label className="space-y-1.5 md:col-span-2">
            <span className="text-[12.5px] font-medium text-[#424245]">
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
              className="w-full h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60"
            />
          </label>

          <label className="space-y-1.5 md:col-span-2">
            <span className="text-[12.5px] font-medium text-[#424245]">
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
              className="w-full p-3 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60"
            />
          </label>
        </div>
      </section>

      {/* CARD 2: Region, Language, Calendar, Currency & Fiscal Year */}
      <section className="bg-white border border-[#d2d2d7]/60 rounded-[18px] divide-y divide-[#f5f5f7] overflow-hidden">
        <div className="px-6 py-4 flex items-center gap-2.5">
          <Globe2 className="w-4 h-4 text-[#6e6e73]" />
          <div>
            <h3 className="text-[15px] font-semibold text-[#1d1d1f]">
              {isFa ? 'منطقه، زبان، ارز و سال مالی' : 'Region, Locale, Currency & Fiscal Year'}
            </h3>
            <p className="text-[12px] text-[#6e6e73] mt-0.5">
              {isFa
                ? 'نحوه نمایش تاریخ، منطقه زمانی، واحد پول اصلی و شروع دوره مالی سازمان.'
                : 'Display language, date calendar, timezone, primary currency, and fiscal year cycle.'}
            </p>
          </div>
        </div>

        {/* Country / Jurisdiction Profile (independent from UI language) */}
        <div className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-0.5 max-w-lg">
            <div className="text-[14px] font-semibold text-[#1d1d1f]">
              {isFa ? 'کشور فعالیت سازمان' : 'Organization Country / Jurisdiction'}
            </div>
            <div className="text-[12px] text-[#6e6e73] leading-relaxed">
              {isFa
                ? 'مستقل از زبان پنل است؛ می‌توانید پیش‌فرض‌های ارز، تقویم، منطقه زمانی و مالیات کشور انتخابی را با یک کلیک پر کرده و هر کدام را جداگانه تغییر دهید.'
                : 'Independent from UI language — optionally apply this country’s default currency, calendar, timezone, and tax rate, then customize any field.'}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              disabled={!canManageSettings}
              value={activeCountryProfile.code}
              onChange={(e) => setCountryCode(e.target.value)}
              className="h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60"
            >
              {COUNTRY_PROFILES.map((c) => (
                <option key={c.code} value={c.code}>
                  {isFa ? `${c.nameFa} (${c.currency})` : `${c.nameEn} (${c.currency})`}
                </option>
              ))}
            </select>
            {canManageSettings && (
              <button
                type="button"
                onClick={() => handleApplyCountryDefaults(activeCountryProfile.code)}
                className="h-10 px-3.5 rounded-xl bg-[#f5f5f7] hover:bg-[#e8e8ed] border border-[#d2d2d7] text-[12px] font-medium text-[#1d1d1f] whitespace-nowrap transition-colors"
              >
                {isFa ? 'اعمال پیش‌فرض‌های این کشور' : 'Apply country defaults'}
              </button>
            )}
          </div>
        </div>

        {/* Language */}
        <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-[14px] font-semibold text-[#1d1d1f]">
              {t(locale, 'languageLabel')}
            </div>
            <div className="text-[12px] text-[#6e6e73] mt-0.5">
              {isFa
                ? 'زبان و جهت (راست‌به‌چپ یا چپ‌به‌راست) رابط کاربری فضای کاری — مستقل از کشور.'
                : 'Workspace interface language and text direction — independent from country.'}
            </div>
          </div>
          <div className="inline-flex flex-wrap gap-1 p-1 bg-[#f5f5f7] rounded-xl self-start">
            {languages.map((lang) => (
              <button
                key={lang.code}
                type="button"
                disabled={!canManageSettings}
                onClick={() => setSelectedLocale(lang.code)}
                className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded-lg transition-all disabled:opacity-60 ${
                  selectedLocale === lang.code
                    ? 'bg-white text-[#1d1d1f] shadow-xs'
                    : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                }`}
              >
                {lang.nameNative}
              </button>
            ))}
          </div>
        </div>

        {/* Calendar & Currency */}
        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2.5">
            <div>
              <div className="text-[14px] font-semibold text-[#1d1d1f]">
                {t(locale, 'calendarLabel')}
              </div>
              <div className="text-[12px] text-[#6e6e73] mt-0.5">
                {isFa
                  ? 'تقویم نمایش تاریخ‌ها در فاکتور، پروژه و گزارش‌ها.'
                  : 'Calendar format used across invoices, tasks, and reports.'}
              </div>
            </div>
            <div className="inline-flex p-1 bg-[#f5f5f7] rounded-xl">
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
                      ? 'bg-white text-[#1d1d1f] shadow-xs'
                      : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <div>
              <div className="text-[14px] font-semibold text-[#1d1d1f]">
                {t(locale, 'currencyLabel')}
              </div>
              <div className="text-[12px] text-[#6e6e73] mt-0.5">
                {isFa
                  ? 'واحد پول اصلی نمایش مبالغ، فاکتورها و گزارش‌های مالی.'
                  : 'Primary display currency for sales, invoices, and accounting.'}
              </div>
            </div>
            <select
              disabled={!canManageSettings}
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="w-full max-w-xs h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60"
            >
              {SUPPORTED_CURRENCIES.map((cur) => (
                <option key={cur.code} value={cur.code}>
                  {isFa ? cur.labelFa : cur.labelEn}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Timezone & Fiscal Year */}
        <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="space-y-1.5">
            <span className="text-[12.5px] font-medium text-[#424245]">
              {isFa ? 'منطقه زمانی (Timezone)' : 'Timezone'}
            </span>
            <select
              disabled={!canManageSettings}
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60"
            >
              {TIMEZONE_OPTIONS.map((tz) => (
                <option key={tz.value} value={tz.value}>
                  {isFa ? tz.labelFa : tz.labelEn}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5">
            <span className="text-[12.5px] font-medium text-[#424245]">
              {isFa ? 'شروع سال مالی (فارسی)' : 'Fiscal Year Label (FA)'}
            </span>
            <input
              type="text"
              disabled={!canManageSettings}
              value={fiscalFa}
              onChange={(e) => setFiscalFa(e.target.value)}
              className="w-full h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-[12.5px] font-medium text-[#424245]">
              {isFa ? 'شروع سال مالی (انگلیسی)' : 'Fiscal Year Label (EN)'}
            </span>
            <input
              type="text"
              dir="ltr"
              disabled={!canManageSettings}
              value={fiscalEn}
              onChange={(e) => setFiscalEn(e.target.value)}
              className="w-full h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60"
            />
          </label>

          <div className="md:col-span-3 flex flex-wrap items-center gap-1.5">
            <span className="text-[11.5px] text-[#6e6e73] me-1">
              {isFa ? 'انتخاب سریع سال مالی:' : 'Quick presets:'}
            </span>
            {FISCAL_YEAR_PRESETS.map((preset) => (
              <button
                key={preset.en}
                type="button"
                disabled={!canManageSettings}
                onClick={() => {
                  setFiscalFa(preset.fa);
                  setFiscalEn(preset.en);
                }}
                className="px-2.5 py-1 rounded-lg bg-[#f5f5f7] hover:bg-[#e8e8ed] border border-[#d2d2d7]/70 text-[11.5px] text-[#424245] disabled:opacity-50"
              >
                {isFa ? preset.fa : preset.en}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* CARD 3: Tax Rules, Compliance Framework & Invoicing Defaults */}
      <section className="bg-white border border-[#d2d2d7]/60 rounded-[18px] divide-y divide-[#f5f5f7] overflow-hidden">
        <div className="px-6 py-4 flex items-center gap-2.5">
          <Receipt className="w-4 h-4 text-[#6e6e73]" />
          <div>
            <h3 className="text-[15px] font-semibold text-[#1d1d1f]">
              {isFa ? 'قوانین مالیاتی و تنظیمات فاکتور' : 'Tax Engine & Invoicing Rules'}
            </h3>
            <p className="text-[12px] text-[#6e6e73] mt-0.5">
              {isFa
                ? 'نرخ مالیات دلخواه، عنوان مالیات، نحوه محاسبه و استاندارد انطباق مالیاتی را بدون محدودیت تنظیم کنید.'
                : 'Configure custom tax rates (0%–50%), tax labels, inclusive/exclusive pricing, and compliance standard.'}
            </p>
          </div>
        </div>

        {/* Regional Compliance Pack */}
        <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-[14px] font-semibold text-[#1d1d1f]">
              {isFa ? 'استاندارد انطباق و گزارش‌دهی مالیاتی' : 'Regional Compliance Standard'}
            </div>
            <div className="text-[12px] text-[#6e6e73] mt-0.5">
              {isFa
                ? 'فرمت اسناد، چک صیادی / سامانه مودیان (ایران) یا استاندارد بین‌المللی ISO/UBL (جهانی) را مشخص می‌کند — نرخ مالیات مستقل است.'
                : 'Controls document compliance format (Iran Moadian & Sayadi vs Global ISO/UBL) — tax rate is independently configurable below.'}
            </div>
          </div>
          <div className="inline-flex p-1 bg-[#f5f5f7] rounded-xl self-start shrink-0">
            {(
              [
                [
                  'pack-ir-essentials',
                  isFa ? 'استاندارد ایران (مودیان / صیادی)' : 'Iran Standard (Moadian)',
                ],
                [
                  'pack-global-standard',
                  isFa ? 'استاندارد جهانی (ISO / UBL)' : 'Global Standard (ISO/UBL)',
                ],
              ] as [CountryPackId, string][]
            ).map(([packId, label]) => (
              <button
                key={packId}
                type="button"
                disabled={!canManageSettings}
                onClick={() => setCountryPack(packId)}
                className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded-lg transition-all disabled:opacity-60 ${
                  countryPack === packId
                    ? 'bg-white text-[#1d1d1f] shadow-xs'
                    : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Custom Tax Rate + Regional Presets */}
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="space-y-1.5">
              <span className="text-[12.5px] font-medium text-[#424245]">
                {isFa ? 'نرخ مالیات پیش‌فرض (٪)' : 'Default Tax Rate (%)'}
              </span>
              <div className="relative">
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  max="50"
                  dir="ltr"
                  disabled={!canManageSettings}
                  value={taxRatePercentStr}
                  onChange={(e) => setTaxRatePercentStr(e.target.value)}
                  className="w-full h-10 px-3.5 pe-9 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[14px] font-semibold tabular-nums text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[13px] font-medium text-[#6e6e73]">
                  %
                </span>
              </div>
            </label>

            <label className="space-y-1.5">
              <span className="text-[12.5px] font-medium text-[#424245]">
                {isFa ? 'عنوان مالیات در فاکتور (فارسی)' : 'Tax Label (Persian)'}
              </span>
              <input
                type="text"
                disabled={!canManageSettings}
                value={taxLabelFa}
                onChange={(e) => setTaxLabelFa(e.target.value)}
                placeholder="مالیات بر ارزش افزوده"
                className="w-full h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60"
              />
            </label>

            <label className="space-y-1.5">
              <span className="text-[12.5px] font-medium text-[#424245]">
                {isFa ? 'عنوان مالیات در فاکتور (انگلیسی)' : 'Tax Label (English)'}
              </span>
              <input
                type="text"
                dir="ltr"
                disabled={!canManageSettings}
                value={taxLabelEn}
                onChange={(e) => setTaxLabelEn(e.target.value)}
                placeholder="VAT / Sales Tax / GST"
                className="w-full h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60"
              />
            </label>
          </div>

          {/* Quick Tax Presets */}
          <div className="space-y-1.5">
            <div className="text-[11.5px] text-[#6e6e73]">
              {isFa
                ? 'انتخاب سریع نرخ‌های رایج (یا عدد دلخواه بالا را تایپ کنید):'
                : 'Quick regional rates (or enter any custom percentage above):'}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {TAX_PRESETS.map((preset) => {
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
                        ? 'bg-[#1d1d1f] text-white border-[#1d1d1f]'
                        : 'bg-[#f5f5f7] text-[#1d1d1f] border-[#d2d2d7]/70 hover:border-[#86868b]'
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
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#f5f5f7]/80 border border-[#d2d2d7]/60">
              <div>
                <div className="text-[13px] font-medium text-[#1d1d1f]">
                  {isFa ? 'نحوه اعمال مالیات روی قیمت‌ها' : 'Tax Calculation Mode'}
                </div>
                <div className="text-[11.5px] text-[#6e6e73] mt-0.5">
                  {taxInclusive
                    ? isFa
                      ? 'قیمت کالاها شامل مالیات است (Tax Inclusive)'
                      : 'Catalog prices already include tax (Inclusive)'
                    : isFa
                      ? 'مالیات به جمع کل فاکتور اضافه می‌شود (Tax Exclusive)'
                      : 'Tax is added on top of subtotal (Exclusive)'}
                </div>
              </div>
              <div className="inline-flex p-0.5 bg-white border border-[#d2d2d7] rounded-lg shrink-0">
                <button
                  type="button"
                  disabled={!canManageSettings}
                  onClick={() => setTaxInclusive(false)}
                  className={`px-2.5 py-1 text-[11.5px] font-medium rounded-md ${
                    !taxInclusive
                      ? 'bg-[#1d1d1f] text-white'
                      : 'text-[#6e6e73]'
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
                      ? 'bg-[#1d1d1f] text-white'
                      : 'text-[#6e6e73]'
                  }`}
                >
                  {isFa ? 'داخل قیمت' : 'Inclusive'}
                </button>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#fbfbfd] border border-[#d2d2d7]/60 text-[12px] text-[#424245] flex items-center justify-between gap-3 tabular-nums">
              <span>
                {isFa ? 'پیش‌نمایش محاسبه روی فاکتور نمونه:' : 'Sample invoice preview:'}
              </span>
              <span className="font-semibold text-[#1d1d1f]">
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
            <span className="text-[12.5px] font-medium text-[#424245]">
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
              className="w-full h-10 px-3.5 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] font-mono text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60"
            />
          </label>

          <div className="space-y-1.5">
            <label className="text-[12.5px] font-medium text-[#424245] block">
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
                className="w-24 h-10 px-3 rounded-xl bg-[#f5f5f7]/60 border border-[#d2d2d7] text-[13px] tabular-nums text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60"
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
                        ? 'bg-[#1d1d1f] text-white border-[#1d1d1f]'
                        : 'bg-[#f5f5f7] text-[#424245] border-[#d2d2d7]/70 hover:border-[#86868b]'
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

      {/* Primary Save Action Bar */}
      {canManageSettings && (
        <div className="flex items-center justify-between gap-4 bg-white border border-[#d2d2d7]/70 rounded-[16px] px-6 py-4">
          <div className="text-[12.5px] text-[#6e6e73] flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              {isFa
                ? 'تغییرات نرخ مالیات روی فاکتورها، سفارش‌ها و پیش‌فاکتورهای جدید اعمال می‌شود.'
                : 'Tax rate and invoicing changes apply automatically to all new orders, quotes, and invoices.'}
            </span>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="h-10 px-5 rounded-xl bg-[#0071e3] hover:bg-[#0077ed] text-white text-[13px] font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-60 shrink-0"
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
                  ? 'ذخیره تنظیمات عمومی'
                  : 'Save General Settings'}
            </span>
          </button>
        </div>
      )}

      {/* CARD 4: Backup & Data Management */}
      {canManageSettings && (
        <section className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="text-[15px] font-semibold text-[#1d1d1f]">
                {t(locale, 'wsBackupTitle')}
              </div>
              <div className="text-[12.5px] text-[#6e6e73] mt-0.5">
                {t(locale, 'wsBackupDesc')}
              </div>
            </div>
            <button
              type="button"
              disabled={exportingBackup}
              onClick={() => void handleDownloadBackup()}
              className="inline-flex items-center gap-2 px-4 py-2 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-xl hover:border-[#86868b] disabled:opacity-60 shrink-0 self-start"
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
            <div className="p-3 text-[12.5px] text-rose-700 bg-rose-50 border border-rose-200 rounded-[12px]">
              {translateError(locale, backupError)}
            </div>
          )}

          <div className="pt-4 border-t border-[#f5f5f7] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-[15px] font-semibold text-[#1d1d1f]">
                  {t(locale, 'wsCleanStartTitle')}
                </div>
                <div className="text-[12.5px] text-[#6e6e73] mt-0.5">
                  {t(locale, 'wsCleanStartDesc')}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0 self-start">
                <button
                  type="button"
                  onClick={() => setPendingResetMode('clean')}
                  className="px-4 py-1.5 text-[12.5px] font-medium text-rose-700 bg-[#f5f5f7] border border-[#d2d2d7] rounded-xl hover:border-rose-400 transition-colors"
                >
                  {t(locale, 'wsStartCleanBtn')}
                </button>
                <button
                  type="button"
                  onClick={() => setPendingResetMode('demo')}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-xl hover:border-[#86868b] transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t(locale, 'resetDemo')}</span>
                </button>
              </div>
            </div>

            {pendingResetMode && (
              <div className="p-4 bg-rose-50 border border-rose-200 rounded-[14px] space-y-3">
                <p className="text-[12.5px] text-rose-800 leading-relaxed">
                  {pendingResetMode === 'clean'
                    ? t(locale, 'wsConfirmCleanMsg')
                    : t(locale, 'wsConfirmLoadDemoMsg')}
                </p>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={resetBusy}
                    onClick={() => setPendingResetMode(null)}
                    className="px-3.5 py-1.5 text-[12px] font-medium text-[#424245] bg-white border border-[#d2d2d7] rounded-lg"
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
    </form>
  );
}
