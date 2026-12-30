import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  ExternalLink,
  HardDrive,
  Languages,
  Laptop,
  Loader2,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { useWorkspace } from '../store/useWorkspaceStore';
import {
  apiExportCloudMigrationBundle,
  apiGetBillingCatalog,
  apiGetPublicDesktopDownloads,
  type DesktopDownloadLinks,
} from '../lib/api';
import {
  isTauriDesktop,
  stageCloudMigrationAndSwitchOfflineTauri,
} from '../lib/desktopBridge';
import { translateError } from '../lib/i18n';
import { BillingPlansPanel } from './BillingPlansPanel';

type GateView = 'overview' | 'upgrade' | 'desktop';

const FALLBACK_DOWNLOAD_LINKS: DesktopDownloadLinks = {
  version: '1.0.13',
  releasesUrl: 'https://dl.brandyar.com',
  windowsUrl: 'https://dl.brandyar.com/1.0.13/Brandyar_1.0.13_x64-setup.exe',
  macArmUrl: 'https://dl.brandyar.com/1.0.13/Brandyar_1.0.13_aarch64.dmg',
  macIntelUrl: 'https://dl.brandyar.com/1.0.13/Brandyar_1.0.13_x64.dmg',
  linuxUrl: 'https://dl.brandyar.com/1.0.13/Brandyar_1.0.13_amd64.AppImage',
};

interface CloudAccessGateProps {
  billingBanner?: { status: 'paid' | 'failed'; message: string } | null;
  onDismissBillingBanner?: () => void;
}

export function CloudAccessGate({
  billingBanner,
  onDismissBillingBanner,
}: CloudAccessGateProps) {
  const {
    user,
    state,
    workspaces,
    authToken,
    hasPermission,
    activateCloudTrial,
    switchWorkspace,
    exportWorkspaceBackup,
    logout,
    authLocale,
    setAuthLocale,
    actionError,
    clearActionError,
  } = useWorkspace();

  const subscription = user?.subscription;
  const canStartTrial = Boolean(subscription?.canStartTrial);
  const trialDays = subscription?.trialDays ?? 30;
  const canManageBilling = hasPermission('settings:manage');

  const [localLocale, setLocalLocale] = useState<'fa' | 'en'>(
    state.config.locale === 'en' ? 'en' : authLocale === 'en' ? 'en' : 'fa',
  );
  const isFa = localLocale === 'fa';

  const [activeView, setActiveView] = useState<GateView>(
    canStartTrial ? 'overview' : 'upgrade',
  );
  const [startingTrial, setStartingTrial] = useState(false);
  const [trialError, setTrialError] = useState<string | null>(null);
  const [switchingWsId, setSwitchingWsId] = useState<string | null>(null);

  const [downloadLinks, setDownloadLinks] = useState<DesktopDownloadLinks>(
    FALLBACK_DOWNLOAD_LINKS,
  );
  const [exportingMigration, setExportingMigration] = useState(false);
  const [exportingBackup, setExportingBackup] = useState(false);
  const [switchingOffline, setSwitchingOffline] = useState(false);
  const [desktopNotice, setDesktopNotice] = useState<string | null>(null);
  const [desktopError, setDesktopError] = useState<string | null>(null);

  useEffect(() => {
    setActiveView(canStartTrial ? 'overview' : 'upgrade');
    setTrialError(null);
  }, [canStartTrial, state.config.id]);

  useEffect(() => {
    let active = true;
    const loadPublicFallback = () => {
      apiGetPublicDesktopDownloads()
        .then((links) => {
          if (active && links) {
            setDownloadLinks(links);
          }
        })
        .catch(() => {
          // Keep safe fallback links
        });
    };

    if (!authToken) {
      loadPublicFallback();
      return () => {
        active = false;
      };
    }

    apiGetBillingCatalog(authToken)
      .then((catalog) => {
        if (active && catalog.desktopDownloadLinks) {
          setDownloadLinks(catalog.desktopDownloadLinks);
        } else if (active) {
          loadPublicFallback();
        }
      })
      .catch(() => {
        if (active) loadPublicFallback();
      });
    return () => {
      active = false;
    };
  }, [authToken]);

  const toggleLocale = () => {
    const next = isFa ? 'en' : 'fa';
    setLocalLocale(next);
    setAuthLocale(next);
  };

  const handleActivateTrial = async () => {
    setStartingTrial(true);
    setTrialError(null);
    clearActionError();
    const ok = await activateCloudTrial();
    setStartingTrial(false);
    if (!ok) {
      setTrialError(
        isFa
          ? 'فعال‌سازی دوره آزمایشی انجام نشد. لطفاً مجدداً تلاش کنید یا با پشتیبانی تماس بگیرید.'
          : `Could not activate the ${trialDays}-day free trial. Please try again.`,
      );
    }
  };

  const handleDownloadMigrationBundle = async () => {
    if (!authToken) return;
    setExportingMigration(true);
    setDesktopError(null);
    setDesktopNotice(null);
    try {
      const bundle = await apiExportCloudMigrationBundle(authToken);
      const blob = new Blob([JSON.stringify(bundle, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      anchor.href = url;
      anchor.download = `brandyar-desktop-migration-${dateStr}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setDesktopNotice(
        isFa
          ? 'فایل انتقال اطلاعات به نسخه دسکتاپ با موفقیت دانلود شد. پس از نصب اپلیکیشن دسکتاپ، این فایل را در بخش «نسخه دسکتاپ» وارد کنید.'
          : 'Desktop migration file downloaded. Install Brandyar Desktop and import this file in Desktop Edition settings.',
      );
    } catch (err) {
      setDesktopError(
        err instanceof Error
          ? translateError(localLocale, err.message)
          : isFa
            ? 'دریافت فایل انتقال اطلاعات ناموفق بود.'
            : 'Failed to export cloud migration bundle.',
      );
    } finally {
      setExportingMigration(false);
    }
  };

  const handleDownloadFullBackup = async () => {
    setExportingBackup(true);
    setDesktopError(null);
    setDesktopNotice(null);
    try {
      const backup = await exportWorkspaceBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      anchor.href = url;
      anchor.download = `brandyar-workspace-backup-${dateStr}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setDesktopNotice(
        isFa
          ? 'فایل پشتیبان کامل سازمان دانلود شد.'
          : 'Full workspace backup downloaded.',
      );
    } catch (err) {
      setDesktopError(
        err instanceof Error
          ? translateError(localLocale, err.message)
          : isFa
            ? 'دریافت فایل پشتیبان ناموفق بود.'
            : 'Failed to download backup.',
      );
    } finally {
      setExportingBackup(false);
    }
  };

  const handleSwitchTauriOffline = async () => {
    if (!authToken || !isTauriDesktop()) return;
    setSwitchingOffline(true);
    setDesktopError(null);
    setDesktopNotice(null);
    try {
      const bundle = await apiExportCloudMigrationBundle(authToken);
      await stageCloudMigrationAndSwitchOfflineTauri(JSON.stringify(bundle));
    } catch (err) {
      setDesktopError(
        err instanceof Error
          ? translateError(localLocale, err.message)
          : isFa
            ? 'انتقال به حالت آفلاین دسکتاپ ناموفق بود.'
            : 'Failed to switch to Desktop Offline mode.',
      );
      setSwitchingOffline(false);
    }
  };

  const handleWorkspaceSwitch = async (workspaceId: string) => {
    setSwitchingWsId(workspaceId);
    try {
      await switchWorkspace(workspaceId);
    } finally {
      setSwitchingWsId(null);
    }
  };

  const activeWorkspace = workspaces.find((w) => w.id === state.config.id);
  const orgTitle = activeWorkspace
    ? isFa
      ? activeWorkspace.organizationName.fa || activeWorkspace.name.fa
      : activeWorkspace.organizationName.en || activeWorkspace.name.en
    : isFa
      ? state.config.name.fa
      : state.config.name.en;

  const isExpiredState = !canStartTrial;
  const ArrowNext = isFa ? ArrowLeft : ArrowRight;
  const ArrowBack = isFa ? ArrowRight : ArrowLeft;
  const trialDaysDisplay = isFa
    ? trialDays.toLocaleString('fa-IR')
    : String(trialDays);

  return (
    <div
      dir={isFa ? 'rtl' : 'ltr'}
      className="min-h-screen bg-[#f5f5f7] text-[#1d1d1f] flex flex-col dark:bg-[#111113] dark:text-[#f5f5f7]"
    >
      {/* Minimal 3-Zone Top Bar matching Brandyar System */}
      <header className="sticky top-0 z-20 bg-white/85 backdrop-blur-md border-b border-[#d2d2d7]/60 dark:bg-[#1c1c1e]/85 dark:border-[#38383a]/60">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
          {/* Zone 1: Brand Wordmark */}
          <div className="flex items-center gap-2.5 shrink-0">
            <img
              src="/assets/aistudio/brandyar-logo_677f3a6b.png"
              alt={isFa ? 'برندیار' : 'Brandyar'}
              className="w-7 h-7 rounded-lg object-contain shrink-0"
            />
            <span className="font-display text-[17px] font-semibold tracking-tight text-[#1d1d1f] whitespace-nowrap dark:text-[#f5f5f7]">
              {isFa ? 'برندیار' : 'Brandyar'}
            </span>
          </div>

          {/* Zone 2: Organization Context / Workspace Switcher */}
          <div className="hidden md:flex items-center justify-center min-w-0">
            {workspaces.length > 1 ? (
              <select
                aria-label={isFa ? 'تغییر فضای کاری' : 'Switch workspace'}
                value={state.config.id}
                disabled={switchingWsId !== null}
                onChange={(e) => void handleWorkspaceSwitch(e.target.value)}
                className="h-9 px-4 rounded-full bg-[#f5f5f7] border border-[#d2d2d7] text-[12.5px] font-medium text-[#1d1d1f] focus:outline-none focus:border-[#0071e3] max-w-[260px] truncate dark:bg-[#2c2c2e] dark:border-[#38383a] dark:text-[#f5f5f7]"
              >
                {workspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {isFa ? ws.name.fa : ws.name.en}
                  </option>
                ))}
              </select>
            ) : orgTitle ? (
              <span className="text-[13px] text-[#6e6e73] truncate max-w-[280px] dark:text-[#a1a1a6]">
                {orgTitle}
              </span>
            ) : null}
          </div>

          {/* Zone 3: Language & Sign Out */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleLocale}
              className="h-9 px-3.5 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[12px] font-medium text-[#1d1d1f] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:text-[#f5f5f7]"
            >
              <Languages className="w-3.5 h-3.5 text-[#6e6e73] dark:text-[#a1a1a6]" />
              <span>{isFa ? 'EN' : 'فارسی'}</span>
            </button>

            <button
              type="button"
              onClick={() => void logout()}
              className="h-9 px-3.5 rounded-full border border-[#d2d2d7] hover:border-[#86868b] bg-white text-[12px] font-medium text-[#1d1d1f] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 dark:border-[#38383a] dark:hover:border-[#636366] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]"
            >
              <LogOut className="w-3.5 h-3.5 text-[#6e6e73] dark:text-[#a1a1a6]" />
              <span className="hidden sm:inline">{isFa ? 'خروج' : 'Sign Out'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
        {/* Mobile Workspace Switcher when >1 workspaces */}
        {workspaces.length > 1 && (
          <div className="md:hidden">
            <select
              aria-label={isFa ? 'تغییر فضای کاری' : 'Switch workspace'}
              value={state.config.id}
              disabled={switchingWsId !== null}
              onChange={(e) => void handleWorkspaceSwitch(e.target.value)}
              className="w-full h-10 px-4 rounded-full bg-white border border-[#d2d2d7] text-[13px] font-medium text-[#1d1d1f] focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
            >
              {workspaces.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {isFa ? ws.name.fa : ws.name.en}
                </option>
              ))}
            </select>
          </div>
        )}

        {billingBanner && (
          <div
            className={`px-4 py-3.5 rounded-[16px] border text-[13px] flex items-center justify-between gap-3 ${
              billingBanner.status === 'paid'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300'
                : 'bg-rose-50 border-rose-200 text-rose-900 dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-300'
            }`}
          >
            <div className="flex items-center gap-2">
              {billingBanner.status === 'paid' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{billingBanner.message}</span>
            </div>
            {onDismissBillingBanner && (
              <button
                type="button"
                onClick={onDismissBillingBanner}
                className="text-[12px] font-medium underline shrink-0"
              >
                {isFa ? 'بستن' : 'Dismiss'}
              </button>
            )}
          </div>
        )}

        {(trialError || actionError) && (
          <div className="px-4 py-3.5 rounded-[16px] bg-rose-50 border border-rose-200 text-rose-800 text-[13px] flex items-center gap-2 dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              {translateError(localLocale, trialError || actionError || '')}
            </span>
          </div>
        )}

        {/* STATE 1: NEW ORGANIZATION — ACTIVATE 30-DAY FREE CLOUD TRIAL */}
        {canStartTrial && activeView === 'overview' && (
          <div className="space-y-6">
            {/* Brandyar Signature Dark Editorial Hero */}
            <section className="bg-black text-white rounded-[24px] p-7 sm:p-10">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
                <div className="lg:col-span-8 space-y-5">
                  <div className="text-[13px] font-medium text-[#2997ff]">
                    {isFa
                      ? `برندیار کلود · ${trialDaysDisplay} روز دوره آزمایشی رایگان`
                      : `Brandyar Cloud · ${trialDaysDisplay}-Day Free Trial`}
                  </div>

                  <h1 className="font-display text-[26px] sm:text-[34px] font-semibold tracking-tight leading-[1.2] text-white">
                    {isFa
                      ? `برای ورود به پنل ابری، دوره آزمایشی ${trialDaysDisplay} روزه رایگان را فعال کنید`
                      : `Activate your ${trialDaysDisplay}-day free trial to enter the cloud panel`}
                  </h1>

                  <p className="text-[14.5px] text-[#a1a1a6] leading-relaxed max-w-2xl dark:text-[#8e8e93]">
                    {isFa
                      ? `فضای کاری سازمان «${orgTitle}» آماده است. بدون نیاز به پرداخت یا کارت بانکی، به مدت ${trialDaysDisplay} روز به تمام امکانات نسخه ابری دسترسی کامل خواهید داشت و پس از پایان دوره می‌توانید به پرو ارتقا دهید یا رایگان روی نسخه دسکتاپ ادامه دهید.`
                      : `Your workspace for "${orgTitle}" is ready. Start a ${trialDaysDisplay}-day full cloud trial with no credit card required. When the trial ends, upgrade to Pro or export everything to continue free on Brandyar Desktop.`}
                  </p>

                  {canManageBilling ? (
                    <div className="pt-2 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={startingTrial}
                        onClick={() => void handleActivateTrial()}
                        className="h-12 px-7 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white text-[14px] font-medium inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 whitespace-nowrap"
                      >
                        {startingTrial && (
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        )}
                        <span>
                          {startingTrial
                            ? isFa
                              ? 'در حال فعال‌سازی...'
                              : 'Activating...'
                            : isFa
                              ? `فعال‌سازی ${trialDaysDisplay} روز رایگان و ورود به پنل`
                              : `Start ${trialDaysDisplay}-Day Free Trial`}
                        </span>
                        {!startingTrial && (
                          <ArrowNext className="w-4 h-4 shrink-0" />
                        )}
                      </button>
                    </div>
                  ) : (
                    <div className="p-4 rounded-[14px] bg-[#1d1d1f] border border-amber-500/30 text-amber-200 text-[13px] leading-relaxed">
                      {isFa
                        ? `فقط مالک یا مدیر سازمان می‌تواند دوره آزمایشی ${trialDaysDisplay} روزه را فعال یا اشتراک را ارتقا دهد. لطفاً از مدیر سازمان بخواهید وارد حساب خود شده و دسترسی را فعال کند.`
                        : `Only an organization owner or administrator can activate the ${trialDaysDisplay}-day free trial or upgrade the plan. Please ask your admin to activate access.`}
                    </div>
                  )}
                </div>

                {/* Structured Summary Column */}
                <div className="lg:col-span-4 bg-[#1d1d1f] rounded-[18px] p-5 divide-y divide-[#2c2c2e]">
                  <div className="pb-4 flex items-baseline justify-between gap-3">
                    <span className="text-[12.5px] text-[#a1a1a6] dark:text-[#8e8e93]">
                      {isFa ? 'مدت دوره آزمایشی' : 'Trial duration'}
                    </span>
                    <span className="font-display text-[17px] font-semibold text-white tabular-nums">
                      {isFa ? `${trialDaysDisplay} روز کامل` : `${trialDaysDisplay} full days`}
                    </span>
                  </div>
                  <div className="py-4 flex items-baseline justify-between gap-3">
                    <span className="text-[12.5px] text-[#a1a1a6] dark:text-[#8e8e93]">
                      {isFa ? 'هزینه شروع' : 'Upfront cost'}
                    </span>
                    <span className="font-display text-[15px] font-semibold text-white tabular-nums">
                      {isFa ? 'رایگان · بدون کارت بانکی' : '$0 · No card required'}
                    </span>
                  </div>
                  <div className="pt-4 flex items-baseline justify-between gap-3">
                    <span className="text-[12.5px] text-[#a1a1a6] dark:text-[#8e8e93]">
                      {isFa ? 'پس از پایان دوره' : 'After trial'}
                    </span>
                    <span className="text-[13.5px] font-medium text-[#2997ff] text-end">
                      {isFa ? 'ارتقا به پرو یا دسکتاپ رایگان' : 'Upgrade or Free Desktop'}
                    </span>
                  </div>
                </div>
              </div>
            </section>

            {/* Secondary Two-Column Alternatives */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="bg-white border border-[#d2d2d7]/60 rounded-[20px] p-6 sm:p-7 flex flex-col justify-between gap-6 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
                <div className="space-y-3">
                  <div className="text-[12px] font-medium text-[#0071e3] dark:text-[#2997ff]">
                    {isFa ? 'اشتراک ابری تیمی' : 'Cloud Team Subscription'}
                  </div>
                  <h2 className="font-display text-[19px] font-semibold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {isFa ? 'ارتقا مستقیم به نسخه پرو (Pro)' : 'Upgrade Directly to Pro'}
                  </h2>
                  <p className="text-[13.5px] text-[#6e6e73] leading-relaxed dark:text-[#a1a1a6]">
                    {isFa
                      ? 'دسترسی دائم ابری، همکاری همزمان تیمی، وب‌سایت و فروشگاه آنلاین با همگام‌سازی آنی روی تمام دستگاه‌ها.'
                      : 'Always-on cloud workspace, real-time team collaboration, online storefront, and seamless sync across devices.'}
                  </p>
                  <div className="pt-2 border-t border-[#f5f5f7] text-[12px] text-[#6e6e73] dark:border-[#2c2c2e] dark:text-[#a1a1a6]">
                    {isFa
                      ? 'تا ۱۵ کاربر همزمان · وب‌سایت و فروشگاه · پشتیبان‌گیری ابری'
                      : 'Up to 15 seats · Online storefront · Cloud backup'}
                  </div>
                </div>
                <div>
                  <button
                    type="button"
                    disabled={!canManageBilling}
                    onClick={() => setActiveView('upgrade')}
                    className="h-10 px-5 rounded-full bg-[#1d1d1f] hover:bg-[#333336] text-white text-[13px] font-medium inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 whitespace-nowrap dark:bg-[#f5f5f7] dark:hover:bg-white dark:text-[#1d1d1f]"
                  >
                    <span>{isFa ? 'مشاهده پلن‌های پرو و ارتقا' : 'View Pro Plans'}</span>
                    <ArrowNext className="w-3.5 h-3.5 shrink-0" />
                  </button>
                </div>
              </div>

              <div className="bg-white border border-[#d2d2d7]/60 rounded-[20px] p-6 sm:p-7 flex flex-col justify-between gap-6 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
                <div className="space-y-3">
                  <div className="text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                    {isFa ? 'رایگان همیشگی · آفلاین' : 'Free Forever · Offline'}
                  </div>
                  <h2 className="font-display text-[19px] font-semibold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {isFa ? 'استفاده از نسخه رایگان دسکتاپ' : 'Use Free Desktop Edition'}
                  </h2>
                  <p className="text-[13.5px] text-[#6e6e73] leading-relaxed dark:text-[#a1a1a6]">
                    {isFa
                      ? 'اپلیکیشن بومی با دیتابیس امن روی سیستم خودتان، رایگان برای ۱ کاربر فعال — و در صورت رشد تیم، قابل ارتقا به پلن شبکه (تا ۲۵ کاربر) یا ابری.'
                      : 'Native desktop app with an embedded local database free forever for 1 user—scalable to LAN (up to 25 seats) or Cloud anytime.'}
                  </p>
                  <div className="pt-2 border-t border-[#f5f5f7] text-[12px] text-[#6e6e73] dark:border-[#2c2c2e] dark:text-[#a1a1a6]">
                    {isFa
                      ? 'ویندوز، مک و لینوکس · پلن انفرادی رایگان · ارتقا به پلن شبکه تا ۲۵ کاربر'
                      : 'Windows, macOS & Linux · Start (1 user, free) · Optional LAN (up to 25 seats)'}
                  </div>
                </div>
                <div>
                  <button
                    type="button"
                    onClick={() => setActiveView('desktop')}
                    className="h-10 px-5 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] border border-[#d2d2d7] text-[#1d1d1f] text-[13px] font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:border-[#38383a] dark:text-[#f5f5f7]"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    <span>{isFa ? 'دانلود نسخه رایگان دسکتاپ' : 'Download Free Desktop'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STATE 2: TRIAL EXPIRED OR VIEWING UPGRADE / DESKTOP OPTIONS */}
        {(isExpiredState || activeView !== 'overview') && (
          <div className="space-y-6">
            {/* Dark Editorial Header matching PlatformAdminView */}
            <section className="bg-black text-white rounded-[24px] p-7 sm:p-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
              <div className="space-y-2.5 max-w-2xl">
                {canStartTrial && (
                  <button
                    type="button"
                    onClick={() => setActiveView('overview')}
                    className="text-[12.5px] font-medium text-[#2997ff] hover:underline inline-flex items-center gap-1.5 mb-1"
                  >
                    <ArrowBack className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {isFa
                        ? `بازگشت به فعال‌سازی ${trialDaysDisplay} روز رایگان`
                        : `Back to ${trialDaysDisplay}-day free trial`}
                    </span>
                  </button>
                )}

                <div
                  className={`text-[12.5px] font-medium ${
                    isExpiredState ? 'text-amber-400' : 'text-[#2997ff]'
                  }`}
                >
                  {isExpiredState
                    ? isFa
                      ? `پایان دوره آزمایشی ${trialDaysDisplay} روزه · ${orgTitle}`
                      : `${trialDaysDisplay}-Day Cloud Trial Ended · ${orgTitle}`
                    : activeView === 'upgrade'
                      ? isFa
                        ? 'برندیار کلود · پلن‌های اشتراک'
                        : 'Brandyar Cloud · Subscription Plans'
                      : isFa
                        ? `برندیار دسکتاپ · نسخه ${downloadLinks.version}`
                        : `Brandyar Desktop · v${downloadLinks.version}`}
                </div>

                <h1 className="font-display text-[24px] sm:text-[30px] font-semibold tracking-tight leading-snug text-white">
                  {isExpiredState
                    ? isFa
                      ? 'برای ادامه کار، به پرو ارتقا دهید یا نسخه رایگان دسکتاپ را دریافت کنید'
                      : 'Upgrade to Pro or continue free on Brandyar Desktop'
                    : activeView === 'upgrade'
                      ? isFa
                        ? 'طرح ابری مناسب سازمان خود را انتخاب کنید'
                        : 'Choose the right cloud plan for your organization'
                      : isFa
                        ? 'دانلود نسخه رایگان دسکتاپ و انتقال اطلاعات'
                        : 'Download Free Desktop & Export Your Data'}
                </h1>

                <p className="text-[13.5px] text-[#a1a1a6] leading-relaxed dark:text-[#8e8e93]">
                  {isExpiredState
                    ? isFa
                      ? 'تمام اطلاعات، مشتریان، فاکتورها و فایل‌های سازمان شما کاملاً محفوظ است. با ارتقا به پرو بلافاصله وارد پنل می‌شوید، یا می‌توانید فایل دیتای سازمان را دانلود کرده و رایگان در دسکتاپ ادامه دهید.'
                      : 'All of your organization data is safely preserved. Upgrade to Pro to restore instant cloud access, or export your data and continue free on Brandyar Desktop.'
                    : activeView === 'desktop'
                      ? isFa
                        ? 'نسخه دسکتاپ بدون نیاز به اشتراک ماهانه و به‌صورت آفلاین روی ویندوز، مک و لینوکس اجرا می‌شود.'
                        : 'Run Brandyar locally on Windows, macOS, or Linux with zero monthly subscription.'
                      : isFa
                        ? 'با پرداخت آنلاین، اشتراک ابری سازمان شما بلافاصله فعال شده و دسترسی کامل پنل باز می‌شود.'
                        : 'Complete checkout to immediately unlock full cloud workspace access for your team.'}
                </p>
              </div>

              {/* Signature Rounded-Full Dark Segmented Switcher */}
              <div className="inline-flex p-1 rounded-full bg-[#1d1d1f] border border-[#2c2c2e] self-start lg:self-end shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveView('upgrade')}
                  className={`px-4 py-2 rounded-full text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                    activeView === 'upgrade'
                      ? 'bg-white text-[#1d1d1f] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                      : 'text-[#a1a1a6] hover:text-white dark:text-[#8e8e93]'
                  }`}
                >
                  {isFa ? 'ارتقا به پرو' : 'Upgrade to Pro'}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView('desktop')}
                  className={`px-4 py-2 rounded-full text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                    activeView === 'desktop'
                      ? 'bg-white text-[#1d1d1f] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                      : 'text-[#a1a1a6] hover:text-white dark:text-[#8e8e93]'
                  }`}
                >
                  {isFa ? 'نسخه رایگان دسکتاپ' : 'Free Desktop'}
                </button>
              </div>
            </section>

            {/* VIEW A: EMBEDDED PRO BILLING & CHECKOUT */}
            {activeView === 'upgrade' && (
              <div className="space-y-4">
                {!canManageBilling && (
                  <div className="p-4 rounded-[16px] bg-amber-50 border border-amber-200 text-amber-900 text-[13px] leading-relaxed dark:bg-amber-500/15 dark:border-amber-500/30 dark:text-amber-300">
                    {isFa
                      ? 'شما با نقش غیرمدیر وارد شده‌اید و امکان پرداخت اشتراک سازمان را ندارید. لطفاً از مالک یا مدیر سازمان بخواهید اشتراک پرو را فعال کند، یا از بخش «نسخه رایگان دسکتاپ» استفاده کنید.'
                      : 'Your role does not include billing permissions. Please ask an organization owner or admin to upgrade to Pro, or switch to the Free Desktop tab.'}
                  </div>
                )}

                <BillingPlansPanel
                  hideSummaryBanner
                  localeOverride={localLocale}
                  onChooseDesktopFree={() => setActiveView('desktop')}
                />
              </div>
            )}

            {/* VIEW B: FREE DESKTOP DOWNLOAD + DATA EXPORT/MIGRATION */}
            {activeView === 'desktop' && (
              <div className="space-y-5">
                {desktopNotice && (
                  <div className="px-4 py-3.5 rounded-[16px] bg-emerald-50 border border-emerald-200 text-emerald-900 text-[13px] flex items-center gap-2 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{desktopNotice}</span>
                  </div>
                )}

                {desktopError && (
                  <div className="px-4 py-3.5 rounded-[16px] bg-rose-50 border border-rose-200 text-rose-800 text-[13px] flex items-center gap-2 dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-300">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{desktopError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                  {/* Installer Downloads Card */}
                  <div className="lg:col-span-7 bg-white border border-[#d2d2d7]/60 rounded-[20px] p-6 sm:p-7 flex flex-col justify-between gap-6 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <h2 className="font-display text-[18px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                            {isFa
                              ? '۱. دانلود اپلیکیشن رایگان دسکتاپ'
                              : '1. Download Free Desktop App'}
                          </h2>
                          <p className="text-[13px] text-[#6e6e73] mt-1 dark:text-[#a1a1a6]">
                            {isFa
                              ? `نسخه ${downloadLinks.version} · طرح انفرادی رایگان همیشگی برای ۱ کاربر، قابل ارتقا به شبکه (۵ تا ۲۵ کاربر)`
                              : `Version ${downloadLinks.version} · Free forever Start edition for 1 user, upgradeable to LAN (5–25 seats)`}
                          </p>
                        </div>
                        <a
                          href={downloadLinks.releasesUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[12.5px] font-medium text-[#0071e3] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0 dark:text-[#2997ff]"
                        >
                          <span>{isFa ? 'همه نسخه‌ها' : 'All releases'}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>

                      <div className="divide-y divide-[#f5f5f7] border-t border-b border-[#f5f5f7] dark:divide-[#2c2c2e] dark:border-[#2c2c2e]">
                        {[
                          {
                            title: 'Windows (64-bit)',
                            subtitle: isFa
                              ? 'فایل نصبی ویندوز ۱۰ و ۱۱ (.exe)'
                              : 'Windows 10 & 11 installer (.exe)',
                            href: downloadLinks.windowsUrl,
                          },
                          {
                            title: 'macOS (Apple Silicon)',
                            subtitle: isFa
                              ? 'تراشه‌های M1 / M2 / M3 / M4 (.dmg)'
                              : 'M1 / M2 / M3 / M4 chips (.dmg)',
                            href: downloadLinks.macArmUrl,
                          },
                          {
                            title: 'macOS (Intel)',
                            subtitle: isFa
                              ? 'مک‌های پردازنده اینتل (.dmg)'
                              : 'Intel Mac (.dmg)',
                            href: downloadLinks.macIntelUrl,
                          },
                          {
                            title: 'Linux (AppImage)',
                            subtitle: isFa
                              ? 'اجرای مستقیم ۶۴ بیتی (.AppImage)'
                              : 'Portable x64 (.AppImage)',
                            href: downloadLinks.linuxUrl,
                          },
                        ].map((item) => (
                          <a
                            key={item.title}
                            href={item.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="py-3.5 flex items-center justify-between gap-4 group"
                          >
                            <div className="min-w-0">
                              <div className="text-[14px] font-semibold text-[#1d1d1f] group-hover:text-[#0071e3] transition-colors dark:text-[#f5f5f7]">
                                {item.title}
                              </div>
                              <div className="text-[12px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                                {item.subtitle}
                              </div>
                            </div>
                            <span className="h-8 px-3.5 rounded-full bg-[#f5f5f7] group-hover:bg-[#0071e3] text-[#1d1d1f] group-hover:text-white text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 dark:bg-[#2c2c2e] dark:text-[#f5f5f7]">
                              <Download className="w-3.5 h-3.5" />
                              <span>{isFa ? 'دانلود' : 'Download'}</span>
                            </span>
                          </a>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-[12.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 dark:text-emerald-400" />
                      <span>
                        {isFa
                          ? 'بدون محدودیت زمانی و بدون نیاز به اینترنت برای استفاده روزانه'
                          : 'No time limit — works completely offline day-to-day'}
                      </span>
                    </div>
                  </div>

                  {/* Cloud Data Migration Card */}
                  <div className="lg:col-span-5 bg-white border border-[#d2d2d7]/60 rounded-[20px] p-6 sm:p-7 flex flex-col justify-between gap-6 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
                    <div className="space-y-2.5">
                      <h2 className="font-display text-[18px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {isFa
                          ? '۲. انتقال اطلاعات به دسکتاپ'
                          : '2. Export Your Cloud Data'}
                      </h2>
                      <p className="text-[13px] text-[#6e6e73] leading-relaxed dark:text-[#a1a1a6]">
                        {isFa
                          ? 'اگر در طول دوره آزمایشی اطلاعاتی ثبت کرده‌اید، فایل انتقال را دریافت کنید تا بدون از دست دادن هیچ رکوردی در نسخه رایگان دسکتاپ ادامه دهید.'
                          : 'Download a migration bundle of your cloud workspace so you can continue on Free Desktop without losing a single record.'}
                      </p>
                    </div>

                    <div className="space-y-2.5">
                      {isTauriDesktop() && (
                        <button
                          type="button"
                          disabled={switchingOffline || !canManageBilling}
                          onClick={() => void handleSwitchTauriOffline()}
                          className="w-full h-11 px-5 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white text-[13px] font-medium inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                        >
                          {switchingOffline ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Laptop className="w-4 h-4" />
                          )}
                          <span>
                            {isFa
                              ? 'انتقال خودکار و ورود به دسکتاپ آفلاین'
                              : 'Transfer & Switch to Offline Mode'}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={exportingMigration || !canManageBilling}
                        onClick={() => void handleDownloadMigrationBundle()}
                        className="w-full h-11 px-5 rounded-full bg-[#1d1d1f] hover:bg-[#333336] text-white text-[13px] font-medium inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 dark:bg-[#f5f5f7] dark:hover:bg-white dark:text-[#1d1d1f]"
                      >
                        {exportingMigration ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Download className="w-4 h-4" />
                        )}
                        <span>
                          {isFa
                            ? 'دانلود فایل انتقال به دسکتاپ'
                            : 'Download Desktop Migration File'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={exportingBackup || !canManageBilling}
                        onClick={() => void handleDownloadFullBackup()}
                        className="w-full h-10 px-5 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] border border-[#d2d2d7] text-[#1d1d1f] text-[12.5px] font-medium inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:border-[#38383a] dark:text-[#f5f5f7]"
                      >
                        {exportingBackup ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <HardDrive className="w-4 h-4" />
                        )}
                        <span>
                          {isFa ? 'دانلود پشتیبان کامل (JSON)' : 'Download Full Backup (JSON)'}
                        </span>
                      </button>

                      {!canManageBilling && (
                        <p className="text-[11.5px] text-[#6e6e73] pt-1 dark:text-[#a1a1a6]">
                          {isFa
                            ? 'خروجی گرفتن از دیتای سازمان نیازمند دسترسی مدیر یا مالک است.'
                            : 'Exporting organization data requires Owner or Admin permissions.'}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
