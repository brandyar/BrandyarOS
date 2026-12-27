import { Check, Globe2, SlidersHorizontal } from 'lucide-react';
import {
  BUSINESS_TEMPLATES,
  getCountryProfile,
  getVisibleCountryProfiles,
  ONBOARDING_MODULES,
  TEAM_SIZE_OPTIONS,
  type OnboardingBusinessTemplateId,
} from '../lib/countries';
import type { Locale, ModuleId } from '../types/os';

interface OnboardingSetupFieldsProps {
  locale: Locale;
  countryCode: string;
  onCountryCodeChange: (code: string) => void;
  businessTemplate: OnboardingBusinessTemplateId;
  onBusinessTemplateChange: (tpl: OnboardingBusinessTemplateId) => void;
  selectedModules: ModuleId[];
  onSelectedModulesChange: (mods: ModuleId[]) => void;
  teamSize?: string;
  onTeamSizeChange?: (size: string) => void;
  businessTaxId?: string;
  onBusinessTaxIdChange?: (taxId: string) => void;
  compact?: boolean;
}

export function OnboardingSetupFields({
  locale,
  countryCode,
  onCountryCodeChange,
  businessTemplate,
  onBusinessTemplateChange,
  selectedModules,
  onSelectedModulesChange,
  teamSize,
  onTeamSizeChange,
  businessTaxId,
  onBusinessTaxIdChange,
  compact = false,
}: OnboardingSetupFieldsProps) {
  const isFa = locale === 'fa';
  const selectedCountry = getCountryProfile(countryCode);
  const taxPercent = Number((selectedCountry.defaultTaxRateBps / 100).toFixed(2));

  const primaryTemplates = BUSINESS_TEMPLATES.filter((t) => t.id !== 'custom');
  const isCustomMode = businessTemplate === 'custom';

  const handleSelectTemplate = (tplId: OnboardingBusinessTemplateId) => {
    onBusinessTemplateChange(tplId);
    const tpl = BUSINESS_TEMPLATES.find((t) => t.id === tplId);
    if (tpl && tplId !== 'custom') {
      onSelectedModulesChange([...tpl.modules]);
    }
  };

  const toggleModule = (modId: ModuleId) => {
    const exists = selectedModules.includes(modId);
    let next: ModuleId[];
    if (exists) {
      if (selectedModules.length <= 1) return; // keep at least 1 module active
      next = selectedModules.filter((m) => m !== modId);
    } else {
      next = [...selectedModules, modId];
    }
    onBusinessTemplateChange('custom');
    onSelectedModulesChange(next);
  };

  return (
    <div className={compact ? 'space-y-3.5' : 'space-y-4'}>
      {/* 1. Country / Jurisdiction Selector */}
      <div className="space-y-1.5">
        <label className="flex items-center justify-between text-[12.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
          <span className="inline-flex items-center gap-1.5">
            <Globe2 className="h-3.5 w-3.5 text-[#6e6e73] dark:text-[#a1a1a6]" />
            <span>
              {isFa ? 'کشور فعالیت سازمان' : 'Organization Country / Region'}
            </span>
          </span>
        </label>
        <select
          value={selectedCountry.code}
          onChange={(e) => onCountryCodeChange(e.target.value)}
          className="w-full h-10 px-3.5 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
        >
          {getVisibleCountryProfiles(locale, countryCode).map((c) => (
            <option key={c.code} value={c.code}>
              {isFa ? `${c.nameFa} (${c.currency})` : `${c.nameEn} (${c.currency})`}
            </option>
          ))}
        </select>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-[#6e6e73] tabular-nums px-0.5 dark:text-[#a1a1a6]">
          <span>{selectedCountry.currency}</span>
          <span aria-hidden="true">·</span>
          <span>
            {selectedCountry.calendar === 'jalali'
              ? isFa
                ? 'تقویم شمسی'
                : 'Jalali Calendar'
              : isFa
                ? 'تقویم میلادی'
                : 'Gregorian Calendar'}
          </span>
          <span aria-hidden="true">·</span>
          <span dir="ltr" className="font-mono text-[11px]">
            {selectedCountry.timezone}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {isFa
              ? `مالیات پیش‌فرض ${taxPercent.toLocaleString('fa-IR')}٪`
              : `Default Tax ${taxPercent}%`}
          </span>
          {selectedCountry.code === 'IR' ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#1d1d1f] dark:text-[#f5f5f7]">
                {isFa
                  ? 'سال مالی فروردین، سامانه مودیان، چک صیادی و درگاه‌های داخلی خودکار تنظیم می‌شوند'
                  : 'Farvardin fiscal year, Moadian e-invoicing, Sayadi checks & local gateways auto-configured'}
              </span>
            </>
          ) : (
            <>
              <span aria-hidden="true">·</span>
              <span>
                {isFa ? 'قابل تغییر در تنظیمات' : 'Editable in Settings'}
              </span>
            </>
          )}
        </div>
      </div>

      {/* 1b. Optional Team Size & Tax ID */}
      {(onTeamSizeChange || onBusinessTaxIdChange) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {onTeamSizeChange && (
            <div className="space-y-1">
              <label className="block text-[12px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                {isFa ? 'اندازه تیم (اختیاری)' : 'Team Size (optional)'}
              </label>
              <select
                value={teamSize || '1-5'}
                onChange={(e) => onTeamSizeChange(e.target.value)}
                className="w-full h-9 px-3 text-[12.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[11px] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
              >
                {TEAM_SIZE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {isFa ? opt.labelFa : opt.labelEn}
                  </option>
                ))}
              </select>
            </div>
          )}
          {onBusinessTaxIdChange && (
            <div className="space-y-1">
              <label className="block text-[12px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                {isFa
                  ? `${selectedCountry.taxIdLabelFa} (اختیاری)`
                  : `${selectedCountry.taxIdLabelEn} (optional)`}
              </label>
              <input
                type="text"
                dir="ltr"
                value={businessTaxId ?? ''}
                onChange={(e) => onBusinessTaxIdChange(e.target.value)}
                placeholder={
                  selectedCountry.code === 'IR'
                    ? '14001234567'
                    : selectedCountry.code === 'DE'
                      ? 'DE123456789'
                      : selectedCountry.code === 'AE'
                        ? '100000000000003'
                        : selectedCountry.code === 'GB'
                          ? 'GB123456789'
                          : 'TAX / VAT ID'
                }
                className="w-full h-9 px-3 text-[12.5px] font-mono text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[11px] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
              />
            </div>
          )}
        </div>
      )}

      {/* 2. Business Type & Starting Modules */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label className="text-[12.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
            {isFa ? 'نوع کسب‌وکار و ماژول‌های اولیه' : 'Business Focus & Starting Modules'}
          </label>
          <button
            type="button"
            onClick={() =>
              isCustomMode
                ? handleSelectTemplate('service')
                : onBusinessTemplateChange('custom')
            }
            className={`inline-flex items-center gap-1 text-[11.5px] font-medium transition-colors ${
              isCustomMode
                ? 'text-[#0071e3] dark:text-[#2997ff]'
                : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
            }`}
          >
            <SlidersHorizontal className="h-3 w-3" />
            <span>
              {isCustomMode
                ? isFa
                  ? 'بستن انتخاب دستی'
                  : 'Hide custom list'
                : isFa
                  ? 'انتخاب سفارشی'
                  : 'Customize modules'}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {primaryTemplates.map((tpl) => {
            const active = businessTemplate === tpl.id;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleSelectTemplate(tpl.id)}
                className={`px-3 py-2.5 rounded-[12px] border text-start transition-colors ${
                  active
                    ? 'border-[#0071e3] bg-[#0071e3]/[0.05]'
                    : 'border-[#d2d2d7] bg-white hover:border-[#86868b] dark:border-[#38383a] dark:bg-[#1c1c1e] dark:hover:border-[#636366]'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[12.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {isFa ? tpl.titleFa : tpl.titleEn}
                  </span>
                  {active && (
                    <Check className="h-3.5 w-3.5 text-[#0071e3] shrink-0 dark:text-[#2997ff]" />
                  )}
                </div>
                <div className="text-[11px] text-[#6e6e73] mt-0.5 leading-snug dark:text-[#a1a1a6]">
                  {isFa ? tpl.descFa : tpl.descEn}
                </div>
              </button>
            );
          })}
        </div>

        {isCustomMode && (
          <div className="p-3 rounded-[12px] bg-[#f5f5f7]/70 border border-[#d2d2d7]/80 space-y-2 dark:bg-[#2c2c2e]/70 dark:border-[#38383a]/80">
            <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
              {isFa
                ? 'ماژول‌هایی که می‌خواهید در منوی اولیه فعال باشند را انتخاب کنید:'
                : 'Select the modules you want enabled in your initial sidebar:'}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {ONBOARDING_MODULES.map((mod) => {
                const checked = selectedModules.includes(mod.id);
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => toggleModule(mod.id)}
                    className={`px-2.5 py-1.5 rounded-[9px] border text-[12px] font-medium flex items-center gap-1.5 transition-colors text-start ${
                      checked
                        ? 'bg-white border-[#0071e3] text-[#1d1d1f] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                        : 'bg-transparent border-[#d2d2d7] text-[#6e6e73] hover:text-[#1d1d1f] dark:border-[#38383a] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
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
        )}

        <p className="text-[11px] text-[#6e6e73] leading-relaxed dark:text-[#a1a1a6]">
          {isFa
            ? 'هیچ بخشی قفل نمی‌شود؛ هر زمان بخواهید می‌توانید از منوی «ماژول‌ها» سایر بخش‌ها را با یک کلیک روشن یا خاموش کنید.'
            : 'Nothing is locked — you can turn any module on or off anytime from the Modules menu.'}
        </p>
      </div>
    </div>
  );
}
