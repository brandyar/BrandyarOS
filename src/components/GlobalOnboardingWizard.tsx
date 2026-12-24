import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Globe2,
  Layers,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import {
  BUSINESS_TEMPLATES,
  COUNTRY_PROFILES,
  SUPPORTED_CURRENCIES,
  getCountryProfile,
  ONBOARDING_MODULES,
  resolveOnboardingModules,
  type OnboardingBusinessTemplateId,
} from '../lib/countries';
import { pickText } from '../lib/format';
import { useWorkspace } from '../store/useWorkspaceStore';
import type { CurrencyCode, Locale, ModuleId } from '../types/os';

interface GlobalOnboardingWizardProps {
  open: boolean;
  onClose: () => void;
  onCompleted?: () => void;
}

export function GlobalOnboardingWizard({
  open,
  onClose,
  onCompleted,
}: GlobalOnboardingWizardProps) {
  const {
    state,
    languages,
    hasPermission,
    updateGeneralSettings,
    applyBusinessMode,
    toggleModule,
  } = useWorkspace();
  const cfg = state.config;
  const activeLocale = cfg.locale;
  const isFa = activeLocale === 'fa';
  const canManageModules = hasPermission('modules:manage');

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 1: Region, Locale & Currency
  const [countryCode, setCountryCode] = useState<string>(
    cfg.countryCode || (cfg.countryPack === 'pack-ir-essentials' ? 'IR' : 'US'),
  );
  const [locale, setLocale] = useState<Locale>(cfg.locale);
  const [currency, setCurrency] = useState<CurrencyCode>(cfg.currency);

  // Step 2: Legal Identity & Tax
  const [businessLegalName, setBusinessLegalName] = useState(
    cfg.businessLegalName || pickText(cfg.name, cfg.locale),
  );
  const [businessTaxId, setBusinessTaxId] = useState(cfg.businessTaxId || '');
  const [taxRatePercentStr, setTaxRatePercentStr] = useState(
    String(
      typeof cfg.defaultTaxRateBps === 'number'
        ? Number((cfg.defaultTaxRateBps / 100).toFixed(2))
        : 0,
    ),
  );
  const [businessEmail, setBusinessEmail] = useState(cfg.businessEmail || '');
  const [businessAddress, setBusinessAddress] = useState(cfg.businessAddress || '');

  // Step 3: Team Focus & Active Modules
  const [businessTemplate, setBusinessTemplate] =
    useState<OnboardingBusinessTemplateId>('service');
  const [selectedModules, setSelectedModules] = useState<ModuleId[]>(() => {
    const active = state.modules.filter((m) => m.enabled).map((m) => m.id);
    return active.length > 0 ? active : ['crm', 'projects', 'finance'];
  });

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setError(null);
    setCountryCode(
      cfg.countryCode || (cfg.countryPack === 'pack-ir-essentials' ? 'IR' : 'US'),
    );
    setLocale(cfg.locale);
    setCurrency(cfg.currency);
    setBusinessLegalName(cfg.businessLegalName || pickText(cfg.name, cfg.locale));
    setBusinessTaxId(cfg.businessTaxId || '');
    setTaxRatePercentStr(
      String(
        typeof cfg.defaultTaxRateBps === 'number'
          ? Number((cfg.defaultTaxRateBps / 100).toFixed(2))
          : 0,
      ),
    );
    setBusinessEmail(cfg.businessEmail || '');
    setBusinessAddress(cfg.businessAddress || '');
    const active = state.modules.filter((m) => m.enabled).map((m) => m.id);
    if (active.length > 0) setSelectedModules(active);
  }, [open, cfg, state.modules]);

  if (!open) return null;

  const selectedProfile = getCountryProfile(countryCode);

  const handleCountrySelect = (nextCode: string) => {
    setCountryCode(nextCode);
    const prof = getCountryProfile(nextCode);
    setCurrency(prof.currency);
    setTaxRatePercentStr(String(Number((prof.defaultTaxRateBps / 100).toFixed(2))));
    if (nextCode === 'IR') {
      setLocale('fa');
    } else if (locale === 'fa') {
      setLocale('en');
    }
  };

  const handleTemplateSelect = (tplId: OnboardingBusinessTemplateId) => {
    setBusinessTemplate(tplId);
    const tpl = BUSINESS_TEMPLATES.find((t) => t.id === tplId);
    if (tpl && tplId !== 'custom') {
      setSelectedModules([...tpl.modules]);
    }
  };

  const handleToggleWizardModule = (modId: ModuleId) => {
    const exists = selectedModules.includes(modId);
    if (exists && selectedModules.length <= 1) return;
    const next = exists
      ? selectedModules.filter((m) => m !== modId)
      : [...selectedModules, modId];
    setBusinessTemplate('custom');
    setSelectedModules(next);
  };

  const handleFinish = async () => {
    setSaving(true);
    setError(null);
    const parsedTax = Number(taxRatePercentStr);
    const safeTaxBps =
      Number.isFinite(parsedTax) && parsedTax >= 0 && parsedTax <= 50
        ? Math.round(parsedTax * 100)
        : selectedProfile.defaultTaxRateBps;

    try {
      const ok = await updateGeneralSettings({
        countryCode: selectedProfile.code,
        locale,
        calendar: selectedProfile.calendar,
        currency,
        countryPack: selectedProfile.countryPack,
        fiscalYearStartFa: selectedProfile.fiscalYearStartFa,
        fiscalYearStartEn: selectedProfile.fiscalYearStartEn,
        timezone: selectedProfile.timezone,
        taxLabelFa: selectedProfile.taxLabelFa,
        taxLabelEn: selectedProfile.taxLabelEn,
        defaultTaxRateBps: safeTaxBps,
        businessLegalName: businessLegalName.trim() || null,
        businessTaxId: businessTaxId.trim() || null,
        businessEmail: businessEmail.trim() || null,
        businessAddress: businessAddress.trim() || null,
      });

      if (!ok) {
        setError(
          isFa
            ? 'ذخیره تنظیمات با خطا مواجه شد.'
            : 'Unable to save workspace configuration.',
        );
        setSaving(false);
        return;
      }

      if (canManageModules) {
        const plan = resolveOnboardingModules(businessTemplate, selectedModules);
        await applyBusinessMode(plan.businessMode);
        const targetSet = new Set(plan.enabledModules);
        for (const mod of state.modules) {
          if (mod.enabled !== targetSet.has(mod.id)) {
            toggleModule(mod.id);
          }
        }
      }

      try {
        window.localStorage.setItem(
          `brandyar_setup_wizard_dismissed_${cfg.id}`,
          '1',
        );
      } catch {
        // ignore storage errors
      }
      onCompleted?.();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isFa
            ? 'خطا در ذخیره پیکربندی.'
            : 'Failed to apply configuration.',
      );
    } finally {
      setSaving(false);
    }
  };

  const enabledLanguages = languages.filter((l) => l.enabled);

  return (
    <div
      dir={isFa ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="w-full max-w-2xl bg-white border border-[#d2d2d7]/70 rounded-[24px] shadow-xl overflow-hidden my-6 dark:bg-[#1c1c1e] dark:border-[#38383a]/70">
        {/* Header */}
        <div className="px-6 py-5 border-b border-[#f0f0f3] flex items-center justify-between gap-4 dark:border-[#2c2c2e]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#0071e3]/10 text-[#0071e3] flex items-center justify-center shrink-0 dark:text-[#2997ff]">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-[17px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {isFa ? 'ویزارد پیکربندی سریع ۶۰ ثانیه‌ای' : '60-Second Global Setup Wizard'}
              </h2>
              <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {isFa
                  ? `مرحله ${step} از ۳ · منطقه، مشخصات مالیاتی و ماژول‌های کاری`
                  : `Step ${step} of 3 · Region, tax profile, and team modules`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#424245] flex items-center justify-center transition-colors dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:text-[#d1d1d6]"
            aria-label={isFa ? 'بستن' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Indicator */}
        <div className="px-6 pt-4 pb-2">
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 1 as const, icon: Globe2, fa: '۱. منطقه و ارز', en: '1. Region & Currency' },
              { id: 2 as const, icon: Building2, fa: '۲. هویت و مالیات', en: '2. Tax & Identity' },
              { id: 3 as const, icon: Layers, fa: '۳. ماژول‌های کاری', en: '3. Modules' },
            ].map((item) => {
              const active = step === item.id;
              const done = step > item.id;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStep(item.id)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-[12px] border text-[12px] font-medium transition-colors ${
                    active
                      ? 'border-[#0071e3] bg-[#0071e3]/[0.06] text-[#0071e3] dark:text-[#2997ff]'
                      : done
                        ? 'border-emerald-200 bg-emerald-50/70 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400'
                        : 'border-[#e5e5ea] bg-[#f5f5f7]/60 text-[#6e6e73] dark:border-[#2c2c2e] dark:bg-[#2c2c2e]/60 dark:text-[#a1a1a6]'
                  }`}
                >
                  {done ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">{isFa ? item.fa : item.en}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {step === 1 && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-[12.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {isFa ? 'کشور یا حوزه مالیاتی سازمان' : 'Country / Tax Jurisdiction'}
                </label>
                <select
                  value={selectedProfile.code}
                  onChange={(e) => handleCountrySelect(e.target.value)}
                  className="w-full h-10 px-3.5 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                >
                  {COUNTRY_PROFILES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {isFa ? `${c.nameFa} (${c.currency})` : `${c.nameEn} (${c.currency})`}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {isFa ? 'زبان پیش‌فرض فضای کاری' : 'Workspace Language'}
                  </label>
                  <select
                    value={locale}
                    onChange={(e) => setLocale(e.target.value as Locale)}
                    className="w-full h-10 px-3.5 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  >
                    {(enabledLanguages.length > 0
                      ? enabledLanguages
                      : [
                          { code: 'en', nameNative: 'English', nameEn: 'English' },
                          { code: 'fa', nameNative: 'فارسی', nameEn: 'Persian' },
                        ]
                    ).map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.nameNative} ({lang.nameEn})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {isFa ? 'ارز نمایش و صدور فاکتور' : 'Default Display & Billing Currency'}
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                    className="w-full h-10 px-3.5 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  >
                    {SUPPORTED_CURRENCIES.map((cur) => (
                      <option key={cur.code} value={cur.code}>
                        {isFa ? cur.labelFa : cur.labelEn}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="rounded-[14px] bg-[#f5f5f7] px-4 py-3 text-[12px] text-[#424245] flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums dark:bg-[#2c2c2e] dark:text-[#d1d1d6]">
                <span>
                  {isFa ? 'تقویم:' : 'Calendar:'}{' '}
                  <strong>
                    {selectedProfile.calendar === 'jalali'
                      ? isFa
                        ? 'شمسی'
                        : 'Jalali'
                      : isFa
                        ? 'میلادی (ISO)'
                        : 'Gregorian (ISO)'}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {isFa ? 'منطقه زمانی:' : 'Timezone:'}{' '}
                  <strong dir="ltr" className="font-mono">
                    {selectedProfile.timezone}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {isFa ? 'بسته مالیاتی:' : 'Compliance Pack:'}{' '}
                  <strong>
                    {selectedProfile.countryPack === 'pack-ir-essentials'
                      ? isFa
                        ? 'ایران'
                        : 'Iran Essentials'
                      : isFa
                        ? 'استاندارد جهانی'
                        : 'Global Standard'}
                  </strong>
                </span>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {isFa ? 'نام حقوقی شرکت (روی فاکتور)' : 'Legal Business Name (Invoices)'}
                  </label>
                  <input
                    type="text"
                    value={businessLegalName}
                    onChange={(e) => setBusinessLegalName(e.target.value)}
                    placeholder={isFa ? 'مثلاً شرکت توسعه نوین اطلس' : 'e.g. Acme Studio Ltd.'}
                    className="w-full h-10 px-3.5 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {isFa ? selectedProfile.taxIdLabelFa : selectedProfile.taxIdLabelEn}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={businessTaxId}
                    onChange={(e) => setBusinessTaxId(e.target.value)}
                    placeholder={
                      selectedProfile.code === 'DE'
                        ? 'DE123456789'
                        : selectedProfile.code === 'AE'
                          ? '100000000000003'
                          : 'TAX / VAT ID'
                    }
                    className="w-full h-10 px-3.5 text-[13.5px] font-mono bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {isFa
                      ? `نرخ مالیات پیش‌فرض (${selectedProfile.taxLabelFa} ٪)`
                      : `Default ${selectedProfile.taxLabelEn} Rate (%)`}
                  </label>
                  <input
                    type="number"
                    dir="ltr"
                    step="0.1"
                    min="0"
                    max="50"
                    value={taxRatePercentStr}
                    onChange={(e) => setTaxRatePercentStr(e.target.value)}
                    className="w-full h-10 px-3.5 text-[13.5px] font-mono tabular-nums bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {isFa ? 'ایمیل رسمی صورت‌حساب' : 'Billing Contact Email'}
                  </label>
                  <input
                    type="email"
                    dir="ltr"
                    value={businessEmail}
                    onChange={(e) => setBusinessEmail(e.target.value)}
                    placeholder="billing@company.com"
                    className="w-full h-10 px-3.5 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[12.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {isFa ? 'نشانی رسمی سازمان' : 'Registered Business Address'}
                </label>
                <input
                  type="text"
                  value={businessAddress}
                  onChange={(e) => setBusinessAddress(e.target.value)}
                  placeholder={
                    isFa
                      ? 'خیابان، پلاک، شهر، کدپستی'
                      : 'Street address, city, postal code, country'
                  }
                  className="w-full h-10 px-3.5 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {BUSINESS_TEMPLATES.filter((t) => t.id !== 'custom').map((tpl) => {
                  const active = businessTemplate === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => handleTemplateSelect(tpl.id)}
                      className={`px-3.5 py-2.5 rounded-[14px] border text-start transition-colors ${
                        active
                          ? 'border-[#0071e3] bg-[#0071e3]/[0.06]'
                          : 'border-[#d2d2d7] bg-white hover:border-[#86868b] dark:border-[#38383a] dark:bg-[#1c1c1e] dark:hover:border-[#636366]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {isFa ? tpl.titleFa : tpl.titleEn}
                        </span>
                        {active && <Check className="w-4 h-4 text-[#0071e3] dark:text-[#2997ff]" />}
                      </div>
                      <p className="text-[11.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                        {isFa ? tpl.descFa : tpl.descEn}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="p-3.5 rounded-[14px] bg-[#f5f5f7]/80 border border-[#e5e5ea] space-y-2.5 dark:bg-[#2c2c2e]/80 dark:border-[#2c2c2e]">
                <div className="text-[12px] font-medium text-[#424245] dark:text-[#d1d1d6]">
                  {isFa
                    ? 'ماژول‌های فعال فضای کاری:'
                    : 'Active workspace modules:'}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {ONBOARDING_MODULES.map((mod) => {
                    const checked = selectedModules.includes(mod.id);
                    return (
                      <button
                        key={mod.id}
                        type="button"
                        disabled={!canManageModules}
                        onClick={() => handleToggleWizardModule(mod.id)}
                        className={`px-2.5 py-1.5 rounded-[10px] border text-[12px] font-medium flex items-center gap-1.5 text-start transition-colors ${
                          checked
                            ? 'bg-white border-[#0071e3] text-[#1d1d1f] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                            : 'bg-transparent border-[#d2d2d7] text-[#6e6e73] dark:border-[#38383a] dark:text-[#a1a1a6]'
                        }`}
                      >
                        <span
                          className={`h-3.5 w-3.5 rounded-[4px] border flex items-center justify-center shrink-0 ${
                            checked
                              ? 'bg-[#0071e3] border-[#0071e3] text-white'
                              : 'border-[#c7c7cc] bg-white dark:bg-[#1c1c1e]'
                          }`}
                        >
                          {checked && <Check className="h-2.5 w-2.5" />}
                        </span>
                        <span className="truncate">
                          {isFa ? mod.labelFa : mod.labelEn}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-[12px] bg-rose-50 border border-rose-200 text-[12.5px] text-rose-700 dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-400">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[#f0f0f3] bg-[#fbfbfd] flex items-center justify-between gap-3 dark:border-[#2c2c2e] dark:bg-[#161618]">
          <div>
            {step > 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#d2d2d7] bg-white text-[13px] font-medium text-[#1d1d1f] hover:bg-[#f5f5f7] transition-colors dark:border-[#38383a] dark:bg-[#1c1c1e] dark:text-[#f5f5f7] dark:hover:bg-[#2c2c2e]"
              >
                {isFa ? (
                  <ArrowRight className="w-3.5 h-3.5" />
                ) : (
                  <ArrowLeft className="w-3.5 h-3.5" />
                )}
                <span>{isFa ? 'مرحله قبل' : 'Back'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-full text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] transition-colors dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                {isFa ? 'انصراف' : 'Skip for now'}
              </button>
            )}
          </div>

          <div>
            {step < 3 ? (
              <button
                type="button"
                onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white text-[13px] font-medium transition-colors"
              >
                <span>{isFa ? 'ادامه' : 'Continue'}</span>
                {isFa ? (
                  <ArrowLeft className="w-3.5 h-3.5" />
                ) : (
                  <ArrowRight className="w-3.5 h-3.5" />
                )}
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleFinish()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white text-[13px] font-medium transition-colors disabled:opacity-60"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {saving
                    ? isFa
                      ? 'در حال اعمال...'
                      : 'Applying Setup...'
                    : isFa
                      ? 'ذخیره و پایان راه‌اندازی'
                      : 'Save & Finish Setup'}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
