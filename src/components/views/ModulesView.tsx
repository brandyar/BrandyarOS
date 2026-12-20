import {
  t,
  tModuleCategory,
  tModuleDesc,
  tModuleName,
  type UiKey,
} from '../../lib/i18n';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type { CountryPackId } from '../../types/os';

const COUNTRY_PACKS: {
  id: CountryPackId;
  nameKey: UiKey;
  metaKey: UiKey;
  descKey: UiKey;
}[] = [
  {
    id: 'pack-ir-essentials',
    nameKey: 'packIranName',
    metaKey: 'packIranMeta',
    descKey: 'packIranDesc',
  },
  {
    id: 'pack-global-standard',
    nameKey: 'packGlobalName',
    metaKey: 'packGlobalMeta',
    descKey: 'packGlobalDesc',
  },
];

export function ModulesView() {
  const { state, hasPermission, publicPlatformConfig, toggleModule, setCountryPack } =
    useWorkspace();
  const { locale, countryPack } = state.config;
  const canManageModules = hasPermission('modules:manage');
  const canManageSettings = hasPermission('settings:manage');
  const isFa = locale === 'fa';
  const cloudOnlySet = new Set(
    publicPlatformConfig?.isDesktop
      ? (publicPlatformConfig.cloudOnlyModules ?? [])
      : [],
  );
  const proLanLockedSet = new Set(
    publicPlatformConfig?.isDesktop
      ? (publicPlatformConfig.proLanLockedModules ?? [])
      : [],
  );

  return (
    <div className="space-y-12">
      {/* Core & Ecosystem Modules */}
      <section className="space-y-6">
        <div className="space-y-1.5">
          <h2 className="font-display text-[28px] font-semibold text-[#1d1d1f] tracking-tight">
            {t(locale, 'enabledModulesTitle')}
          </h2>
          <p className="text-[15px] text-[#6e6e73] max-w-3xl leading-relaxed">
            {t(locale, 'enabledModulesSubtitle')}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {state.modules.map((mod) => {
            const blockingDependents = state.modules.filter(
              (m) => m.enabled && m.dependencies.includes(mod.id),
            );
            const lockedOn = mod.enabled && blockingDependents.length > 0;
            const lockedCloudOnly = cloudOnlySet.has(mod.id);
            const lockedProLan = !lockedCloudOnly && proLanLockedSet.has(mod.id);
            const lockedByTier = lockedCloudOnly || lockedProLan;

            return (
              <div
                key={mod.id}
                className={`bg-white border rounded-[20px] p-6 flex flex-col justify-between gap-5 ${
                  lockedByTier
                    ? 'border-[#d2d2d7]/50 opacity-85'
                    : 'border-[#d2d2d7]/60'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="text-[12px] text-[#6e6e73]">
                        {tModuleCategory(locale, mod.id)} · {mod.author}
                      </div>
                      <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f]">
                        {tModuleName(locale, mod.id)}
                      </h3>
                    </div>

                    <button
                      type="button"
                      disabled={lockedOn || lockedByTier || !canManageModules}
                      onClick={() => canManageModules && toggleModule(mod.id)}
                      className={`px-4 py-1.5 text-[12.5px] font-medium rounded-full transition-all whitespace-nowrap shrink-0 active:scale-[0.98] ${
                        lockedByTier
                          ? 'bg-[#f5f5f7] text-[#6e6e73] border border-[#d2d2d7] cursor-not-allowed'
                          : lockedOn || !canManageModules
                            ? 'bg-[#f5f5f7] text-[#86868b] cursor-not-allowed'
                            : mod.enabled
                              ? 'bg-[#1d1d1f] text-white hover:bg-[#424245]'
                              : 'bg-[#0071e3] text-white hover:bg-[#0077ed]'
                      }`}
                    >
                      {lockedCloudOnly
                        ? isFa
                          ? 'ویژه کلود'
                          : 'Pro Cloud'
                        : lockedProLan
                          ? isFa
                            ? 'پرو LAN / کلود'
                            : 'Pro LAN / Cloud'
                          : mod.enabled
                            ? t(locale, 'enabled')
                            : t(locale, 'disabled')}
                    </button>
                  </div>

                  <p className="text-[13.5px] text-[#424245] leading-relaxed">
                    {tModuleDesc(locale, mod.id)}
                  </p>
                </div>

                <div className="pt-3.5 border-t border-[#f5f5f7] space-y-1 text-[11.5px] text-[#6e6e73]">
                  {lockedCloudOnly && (
                    <div className="text-[#424245] font-medium">
                      {isFa
                        ? 'این ماژول برای دامنه عمومی و فروشگاه اینترنتی نیاز به نسخه ابری (Pro Cloud) یا سازمانی دارد.'
                        : 'Requires Pro Cloud or Enterprise edition for public domain hosting and online storefront.'}
                    </div>
                  )}
                  {lockedProLan && (
                    <div className="text-[#424245] font-medium">
                      {isFa
                        ? 'این ماژول در نسخه تک‌کاربره رایگان قفل است. با فعال‌سازی لایسنس پرو شبکه داخلی (Pro LAN) یا نسخه ابری باز می‌شود.'
                        : 'Locked in Free Solo. Activate an annual Pro LAN license or upgrade to Pro Cloud to unlock.'}
                    </div>
                  )}
                  {lockedOn && (
                    <div className="text-amber-700 font-medium">
                      {t(locale, 'requiredBy')}:{' '}
                      {blockingDependents
                        .map((d) => tModuleName(locale, d.id))
                        .join(' · ')}
                    </div>
                  )}
                  {mod.emits.length > 0 && (
                    <div className="truncate">
                      <span className="text-[#86868b]">{t(locale, 'emits')}: </span>
                      <span className="font-mono text-[#1d1d1f]">
                        {mod.emits.join(', ')}
                      </span>
                    </div>
                  )}
                  {mod.subscribes.length > 0 && (
                    <div className="truncate">
                      <span className="text-[#86868b]">
                        {t(locale, 'subscribes')}:{' '}
                      </span>
                      <span className="font-mono text-[#1d1d1f]">
                        {mod.subscribes.join(', ')}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Country Packs — Binary Dark Active / Light Available Chapter */}
      <section className="space-y-5">
        <h2 className="font-display text-[24px] font-semibold text-[#1d1d1f] tracking-tight">
          {t(locale, 'countryPacksTitle')}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {COUNTRY_PACKS.map((pack) => {
            const isActive = countryPack === pack.id;
            return (
              <div
                key={pack.id}
                className={`rounded-[22px] p-6 flex flex-col justify-between gap-4 transition-colors ${
                  isActive
                    ? 'bg-[#1d1d1f] text-white border border-[#2a2a2c]'
                    : 'bg-white text-[#1d1d1f] border border-[#d2d2d7]/70'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h3
                        className={`font-display text-[19px] font-semibold ${
                          isActive ? 'text-white' : 'text-[#1d1d1f]'
                        }`}
                      >
                        {t(locale, pack.nameKey)}
                      </h3>
                      <div
                        className={`text-[12.5px] mt-1 ${
                          isActive ? 'text-[#2997ff]' : 'text-[#6e6e73]'
                        }`}
                      >
                        {t(locale, pack.metaKey)}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!canManageSettings || isActive}
                      onClick={() => canManageSettings && setCountryPack(pack.id)}
                      className={`px-4 py-1.5 text-[12.5px] font-medium rounded-full transition-all whitespace-nowrap shrink-0 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed ${
                        isActive
                          ? 'bg-[#2a2a2c] text-white'
                          : 'bg-[#0071e3] text-white hover:bg-[#0077ed]'
                      }`}
                    >
                      {isActive ? t(locale, 'activePack') : t(locale, 'activatePack')}
                    </button>
                  </div>
                  <p
                    className={`text-[13.5px] leading-relaxed ${
                      isActive ? 'text-[#d2d2d7]' : 'text-[#424245]'
                    }`}
                  >
                    {t(locale, pack.descKey)}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
