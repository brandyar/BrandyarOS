import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  Download,
  ExternalLink,
  HardDrive,
  Languages,
  Laptop,
  Loader2,
  LogOut,
  ShieldCheck,
  Sparkles,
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
  version: '1.0.0',
  releasesUrl: 'https://github.com/brandyar/brandyar-desktop/releases/latest',
  windowsUrl:
    'https://github.com/brandyar/brandyar-desktop/releases/latest/download/Brandyar_1.0.0_x64-setup.exe',
  macArmUrl:
    'https://github.com/brandyar/brandyar-desktop/releases/latest/download/Brandyar_1.0.0_aarch64.dmg',
  macIntelUrl:
    'https://github.com/brandyar/brandyar-desktop/releases/latest/download/Brandyar_1.0.0_x64.dmg',
  linuxUrl:
    'https://github.com/brandyar/brandyar-desktop/releases/latest/download/Brandyar_1.0.0_amd64.AppImage',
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

  // Prefer user's explicit UI toggle or workspace locale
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

  // Sync view when switching between an organization that can start trial vs an expired one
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

  return (
    <div
      dir={isFa ? 'rtl' : 'ltr'}
      className="min-h-screen bg-[#f5f5f7] text-[#1d1d1f] flex flex-col"
    >
      {/* Clean Minimal Top Bar */}
      <header className="sticky top-0 z-20 bg-white/85 backdrop-blur-md border-b border-[#d2d2d7]/60">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/assets/aistudio/brandyar-logo_677f3a6b.png"
              alt="Brandyar"
              className="w-8 h-8 rounded-lg object-contain shrink-0"
            />
            <div className="min-w-0">
              <div className="text-[14px] font-semibold tracking-tight text-[#1d1d1f] truncate">
                {isFa ? 'برندیار' : 'Brandyar'}
              </div>
              {orgTitle && (
                <div className="text-[11.5px] text-[#6e6e73] truncate flex items-center gap-1">
                  <Building2 className="w-3 h-3 shrink-0" />
                  <span className="truncate">{orgTitle}</span>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {workspaces.length > 1 && (
              <div className="relative">
                <select
                  aria-label={isFa ? 'تغییر فضای کاری' : 'Switch workspace'}
                  value={state.config.id}
                  disabled={switchingWsId !== null}
                  onChange={(e) => void handleWorkspaceSwitch(e.target.value)}
                  className="h-9 px-3 rounded-lg bg-[#f5f5f7] border border-[#d2d2d7] text-[12.5px] text-[#1d1d1f] focus:outline-none focus:border-[#0071e3]"
                >
                  {workspaces.map((ws) => (
                    <option key={ws.id} value={ws.id}>
                      {isFa ? ws.name.fa : ws.name.en}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={toggleLocale}
              className="h-9 px-3 rounded-lg bg-white border border-[#d2d2d7] hover:border-[#86868b] text-[12px] font-medium text-[#1d1d1f] inline-flex items-center gap-1.5 transition-colors"
            >
              <Languages className="w-3.5 h-3.5 text-[#6e6e73]" />
              <span>{isFa ? 'EN' : 'فارسی'}</span>
            </button>

            <button
              type="button"
              onClick={() => void logout()}
              className="h-9 px-3 rounded-lg bg-white border border-[#d2d2d7] hover:border-[#86868b] text-[12px] font-medium text-[#1d1d1f] inline-flex items-center gap-1.5 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5 text-[#6e6e73]" />
              <span className="hidden sm:inline">{isFa ? 'خروج' : 'Sign Out'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
        {billingBanner && (
          <div
            className={`px-4 py-3 rounded-xl border text-[13px] flex items-center justify-between gap-3 ${
              billingBanner.status === 'paid'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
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
          <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[13px] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              {translateError(localLocale, trialError || actionError || '')}
            </span>
          </div>
        )}

        {/* STATE 1: NEW ORGANIZATION — MUST ACTIVATE 14-DAY FREE TRIAL TO ENTER PANEL */}
        {canStartTrial && activeView === 'overview' && (
          <div className="space-y-6">
            {/* Primary Focal Card: 14-Day Free Cloud Trial */}
            <section className="bg-white border border-[#d2d2d7]/70 rounded-[24px] p-6 sm:p-10">
              <div className="max-w-2xl space-y-5">
                <div className="inline-flex items-center gap-2 text-[12.5px] font-medium text-[#0071e3]">
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {isFa
                      ? `نسخه ابری برندیار • ${trialDays} روز استفاده رایگان`
                      : `Brandyar Cloud • ${trialDays}-Day Free Trial`}
                  </span>
                </div>

                <h1 className="text-[24px] sm:text-[30px] font-semibold tracking-tight text-[#1d1d1f] leading-snug">
                  {isFa
                    ? `برای ورود به پنل ابری، دوره آزمایشی ${trialDays} روزه رایگان را فعال کنید`
                    : `Activate your ${trialDays}-day free trial to enter the cloud panel`}
                </h1>

                <p className="text-[14.5px] text-[#6e6e73] leading-relaxed">
                  {isFa
                    ? `سازمان «${orgTitle}» آماده است. با فعال‌سازی تست ${trialDays} روزه رایگان بدون نیاز به پرداخت، به تمام امکانات پنل ابری دسترسی خواهید داشت. پس از پایان این دوره می‌توانید به اشتراک پرو ارتقا دهید یا اطلاعاتتان را به نسخه رایگان دسکتاپ منتقل کنید.`
                    : `Your organization "${orgTitle}" is ready. Start your ${trialDays}-day free trial with no credit card required to unlock the full cloud workspace. When the trial ends, you can upgrade to Pro or continue for free on Brandyar Desktop.`}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  {[
                    isFa
                      ? `${trialDays} روز دسترسی کامل ابری`
                      : `${trialDays} days full cloud access`,
                    isFa
                      ? 'بدون نیاز به کارت بانکی'
                      : 'No credit card required',
                    isFa
                      ? 'انتقال آزاد دیتا به نسخه دسکتاپ'
                      : 'Export data to Desktop anytime',
                  ].map((item, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-2 text-[13px] text-[#1d1d1f] bg-[#f5f5f7] px-3.5 py-2.5 rounded-xl"
                    >
                      <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>

                {canManageBilling ? (
                  <div className="pt-2 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={startingTrial}
                      onClick={() => void handleActivateTrial()}
                      className="h-12 px-6 rounded-xl bg-[#0071e3] hover:bg-[#0077ed] text-white text-[14.5px] font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                    >
                      {startingTrial ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Sparkles className="w-4 h-4" />
                      )}
                      <span>
                        {startingTrial
                          ? isFa
                            ? 'در حال فعال‌سازی...'
                            : 'Activating...'
                          : isFa
                            ? `فعال‌سازی تست ${trialDays} روزه رایگان و ورود به پنل`
                            : `Start ${trialDays}-Day Free Trial & Enter Panel`}
                      </span>
                      {!startingTrial && <ArrowNext className="w-4 h-4" />}
                    </button>
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[13px] leading-relaxed">
                    {isFa
                      ? `فقط مالک یا مدیر سازمان می‌تواند دوره آزمایشی ${trialDays} روزه را فعال یا اشتراک را ارتقا دهد. لطفاً از مدیر سازمان بخواهید وارد حساب خود شده و دوره آزمایشی را فعال کند.`
                      : `Only an organization owner or administrator can activate the ${trialDays}-day free trial or upgrade the plan. Please ask your organization admin to activate access.`}
                  </div>
                )}
              </div>
            </section>

            {/* Secondary Two-Column Alternatives: Upgrade to Pro OR Free Desktop */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-white border border-[#d2d2d7]/70 rounded-[20px] p-6 flex flex-col justify-between gap-5">
                <div className="space-y-2">
                  <div className="w-10 h-10 rounded-xl bg-[#1d1d1f] text-white flex items-center justify-center">
                    <Crown className="w-5 h-5 text-amber-400" />
                  </div>
                  <h2 className="text-[17px] font-semibold text-[#1d1d1f]">
                    {isFa ? 'ارتقا مستقیم به نسخه پرو (Pro)' : 'Upgrade Directly to Pro'}
                  </h2>
                  <p className="text-[13px] text-[#6e6e73] leading-relaxed">
                    {isFa
                      ? 'دسترسی دائم ابری، همکاری همزمان تا ۱۵ کاربر، وب‌سایت و فروشگاه آنلاین و پشتیبانی کامل تیمی.'
                      : 'Always-on cloud workspace, real-time collaboration for up to 15 seats, storefront, and priority sync.'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!canManageBilling}
                  onClick={() => setActiveView('upgrade')}
                  className="h-10 px-4 rounded-xl bg-[#1d1d1f] hover:bg-[#333336] text-white text-[13px] font-medium inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                >
                  <span>{isFa ? 'مشاهده پلن‌های پرو و ارتقا' : 'View Pro Plans & Upgrade'}</span>
                  <ArrowNext className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-white border border-[#d2d2d7]/70 rounded-[20px] p-6 flex flex-col justify-between gap-5">
                <div className="space-y-2">
                  <div className="w-10 h-10 rounded-xl bg-[#f5f5f7] border border-[#d2d2d7] text-[#1d1d1f] flex items-center justify-center">
                    <Laptop className="w-5 h-5" />
                  </div>
                  <h2 className="text-[17px] font-semibold text-[#1d1d1f]">
                    {isFa
                      ? 'استفاده از نسخه رایگان دسکتاپ'
                      : 'Use Free Desktop Edition'}
                  </h2>
                  <p className="text-[13px] text-[#6e6e73] leading-relaxed">
                    {isFa
                      ? 'نسخه دسکتاپ آفلاین برای همیشه رایگان است؛ با دیتابیس محلی امن روی سیستم خودتان و اشتراک در شبکه دفتر تا ۳ کاربر.'
                      : 'Brandyar Desktop is free forever offline — runs locally with an embedded database and office LAN sharing for up to 3 users.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveView('desktop')}
                  className="h-10 px-4 rounded-xl bg-[#f5f5f7] hover:bg-[#e8e8ed] border border-[#d2d2d7] text-[#1d1d1f] text-[13px] font-medium inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>{isFa ? 'دانلود نسخه رایگان دسکتاپ' : 'Download Free Desktop'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* STATE 2: TRIAL EXPIRED OR VIEWING UPGRADE / DESKTOP OPTIONS */}
        {(isExpiredState || activeView !== 'overview') && (
          <div className="space-y-6">
            {/* Header Section */}
            <section className="bg-white border border-[#d2d2d7]/70 rounded-[24px] p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-5">
              <div className="space-y-2 max-w-2xl">
                {canStartTrial && (
                  <button
                    type="button"
                    onClick={() => setActiveView('overview')}
                    className="text-[12.5px] font-medium text-[#0071e3] hover:underline inline-flex items-center gap-1 mb-1"
                  >
                    <span>
                      {isFa
                        ? `بازگشت به فعال‌سازی تست ${trialDays} روزه رایگان`
                        : `Back to ${trialDays}-day free trial activation`}
                    </span>
                  </button>
                )}

                <div className="flex items-center gap-2 text-[12.5px] font-medium text-[#6e6e73]">
                  <Clock className="w-4 h-4 text-amber-600" />
                  <span>
                    {isExpiredState
                      ? isFa
                        ? `دوره آزمایشی ${trialDays} روزه به پایان رسید`
                        : `${trialDays}-Day Cloud Trial Ended`
                      : activeView === 'upgrade'
                        ? isFa
                          ? 'ارتقا به نسخه ابری پرو'
                          : 'Upgrade to Cloud Pro'
                        : isFa
                          ? 'نسخه رایگان دسکتاپ آفلاین'
                          : 'Free Desktop Offline Edition'}
                  </span>
                </div>

                <h1 className="text-[22px] sm:text-[26px] font-semibold tracking-tight text-[#1d1d1f]">
                  {isExpiredState
                    ? isFa
                      ? 'برای ادامه کار، به پرو ارتقا دهید یا نسخه رایگان دسکتاپ را دریافت کنید'
                      : 'Upgrade to Pro or continue free on Brandyar Desktop'
                    : activeView === 'upgrade'
                      ? isFa
                        ? 'طرح ابری مناسب سازمان خود را انتخاب کنید'
                        : 'Choose the right cloud plan for your organization'
                      : isFa
                        ? 'نسخه رایگان دسکتاپ برندیار'
                        : 'Brandyar Free Desktop Edition'}
                </h1>

                <p className="text-[13.5px] text-[#6e6e73] leading-relaxed">
                  {isExpiredState
                    ? isFa
                      ? 'تمام اطلاعات، مشتریان، فاکتورها و فایل‌های سازمان شما کاملاً محفوظ است. با ارتقا به نسخه پرو بلافاصله وارد پنل ابری می‌شوید، یا می‌توانید فایل دیتای سازمان را دانلود کرده و رایگان در نسخه دسکتاپ ادامه دهید.'
                      : 'All of your organization data is safely preserved. Upgrade to Pro to restore instant cloud panel access, or export your data and continue for free on Brandyar Desktop.'
                    : activeView === 'desktop'
                      ? isFa
                        ? 'نسخه دسکتاپ بدون نیاز به اشتراک ماهانه و به‌صورت آفلاین روی ویندوز، مک و لینوکس اجرا می‌شود.'
                        : 'Run Brandyar locally on Windows, macOS, or Linux with zero monthly subscription.'
                      : isFa
                        ? 'با پرداخت آنلاین، اشتراک ابری سازمان شما بلافاصله فعال شده و دسترسی کامل پنل باز می‌شود.'
                        : 'Complete checkout to immediately unlock full cloud workspace access for your team.'}
                </p>
              </div>

              {/* Clean Segmented Switcher */}
              <div className="inline-flex p-1 rounded-xl bg-[#f5f5f7] border border-[#d2d2d7]/70 self-start md:self-center shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveView('upgrade')}
                  className={`px-4 py-2 rounded-lg text-[13px] font-medium transition-colors inline-flex items-center gap-1.5 ${
                    activeView === 'upgrade'
                      ? 'bg-white text-[#1d1d1f] shadow-xs'
                      : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                  }`}
                >
                  <Crown className="w-3.5 h-3.5 text-amber-500" />
                  <span>{isFa ? 'ارتقا به پرو' : 'Upgrade to Pro'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView('desktop')}
                  className={`px-4 py-2 rounded-lg text-[13px] font-medium transition-colors inline-flex items-center gap-1.5 ${
                    activeView === 'desktop'
                      ? 'bg-white text-[#1d1d1f] shadow-xs'
                      : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                  }`}
                >
                  <Laptop className="w-3.5 h-3.5" />
                  <span>{isFa ? 'نسخه رایگان دسکتاپ' : 'Free Desktop'}</span>
                </button>
              </div>
            </section>

            {/* VIEW A: EMBEDDED PRO BILLING & CHECKOUT */}
            {activeView === 'upgrade' && (
              <div className="space-y-4">
                {!canManageBilling && (
                  <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[13px] leading-relaxed">
                    {isFa
                      ? 'شما با نقش غیرمدیر وارد شده‌اید و امکان پرداخت اشتراک سازمان را ندارید. لطفاً از مالک یا مدیر سازمان بخواهید اشتراک پرو را فعال کند، یا از تب «نسخه رایگان دسکتاپ» استفاده کنید.'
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
                  <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-[13px] flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{desktopNotice}</span>
                  </div>
                )}

                {desktopError && (
                  <div className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[13px] flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{desktopError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                  {/* Installer Downloads Card */}
                  <div className="lg:col-span-2 bg-white border border-[#d2d2d7]/70 rounded-[20px] p-6 space-y-5">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h2 className="text-[17px] font-semibold text-[#1d1d1f]">
                          {isFa
                            ? '۱. دانلود اپلیکیشن رایگان دسکتاپ'
                            : '1. Download Free Desktop App'}
                        </h2>
                        <p className="text-[13px] text-[#6e6e73] mt-1">
                          {isFa
                            ? `نسخه ${downloadLinks.version} • رایگان همیشگی، دیتابیس محلی امن و اشتراک در شبکه داخلی تا ۳ کاربر`
                            : `Version ${downloadLinks.version} • Free forever offline, embedded local database, up to 3 LAN users`}
                        </p>
                      </div>
                      <Laptop className="w-6 h-6 text-[#6e6e73] shrink-0" />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <a
                        href={downloadLinks.windowsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-4 rounded-xl border border-[#d2d2d7] hover:border-[#0071e3] bg-[#f5f5f7]/60 hover:bg-white transition-colors flex items-center justify-between gap-3"
                      >
                        <div>
                          <div className="text-[14px] font-semibold text-[#1d1d1f]">
                            Windows (64-bit)
                          </div>
                          <div className="text-[12px] text-[#6e6e73] mt-0.5">
                            {isFa ? 'نصاب استاندارد (.exe)' : 'Standard installer (.exe)'}
                          </div>
                        </div>
                        <Download className="w-4 h-4 text-[#0071e3] shrink-0" />
                      </a>

                      <a
                        href={downloadLinks.macArmUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-4 rounded-xl border border-[#d2d2d7] hover:border-[#0071e3] bg-[#f5f5f7]/60 hover:bg-white transition-colors flex items-center justify-between gap-3"
                      >
                        <div>
                          <div className="text-[14px] font-semibold text-[#1d1d1f]">
                            macOS (Apple Silicon)
                          </div>
                          <div className="text-[12px] text-[#6e6e73] mt-0.5">
                            {isFa ? 'تراشه‌های M1 / M2 / M3 / M4 (.dmg)' : 'M1 / M2 / M3 / M4 (.dmg)'}
                          </div>
                        </div>
                        <Download className="w-4 h-4 text-[#0071e3] shrink-0" />
                      </a>

                      <a
                        href={downloadLinks.macIntelUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-4 rounded-xl border border-[#d2d2d7] hover:border-[#0071e3] bg-[#f5f5f7]/60 hover:bg-white transition-colors flex items-center justify-between gap-3"
                      >
                        <div>
                          <div className="text-[14px] font-semibold text-[#1d1d1f]">
                            macOS (Intel)
                          </div>
                          <div className="text-[12px] text-[#6e6e73] mt-0.5">
                            {isFa ? 'مک‌های پردازنده اینتل (.dmg)' : 'Intel Mac (.dmg)'}
                          </div>
                        </div>
                        <Download className="w-4 h-4 text-[#0071e3] shrink-0" />
                      </a>

                      <a
                        href={downloadLinks.linuxUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-4 rounded-xl border border-[#d2d2d7] hover:border-[#0071e3] bg-[#f5f5f7]/60 hover:bg-white transition-colors flex items-center justify-between gap-3"
                      >
                        <div>
                          <div className="text-[14px] font-semibold text-[#1d1d1f]">
                            Linux (AppImage)
                          </div>
                          <div className="text-[12px] text-[#6e6e73] mt-0.5">
                            {isFa ? 'اجرای مستقیم x64 (.AppImage)' : 'Portable x64 (.AppImage)'}
                          </div>
                        </div>
                        <Download className="w-4 h-4 text-[#0071e3] shrink-0" />
                      </a>
                    </div>

                    <div className="pt-1 flex items-center justify-between flex-wrap gap-2 text-[12.5px] text-[#6e6e73]">
                      <div className="flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-emerald-600" />
                        <span>
                          {isFa
                            ? 'بدون محدودیت زمانی و بدون نیاز به اینترنت برای استفاده روزانه'
                            : 'No time limit — works completely offline day-to-day'}
                        </span>
                      </div>
                      <a
                        href={downloadLinks.releasesUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#0071e3] hover:underline inline-flex items-center gap-1 font-medium"
                      >
                        <span>{isFa ? 'همه نسخه‌های منتشرشده' : 'All releases'}</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>

                  {/* Cloud Data Migration Card */}
                  <div className="bg-white border border-[#d2d2d7]/70 rounded-[20px] p-6 flex flex-col justify-between gap-5">
                    <div className="space-y-3">
                      <div className="w-10 h-10 rounded-xl bg-[#f5f5f7] border border-[#d2d2d7] text-[#1d1d1f] flex items-center justify-center">
                        <HardDrive className="w-5 h-5" />
                      </div>
                      <h2 className="text-[16px] font-semibold text-[#1d1d1f]">
                        {isFa
                          ? '۲. انتقال اطلاعات به دسکتاپ'
                          : '2. Export Your Cloud Data'}
                      </h2>
                      <p className="text-[13px] text-[#6e6e73] leading-relaxed">
                        {isFa
                          ? 'اگر در طول دوره آزمایشی اطلاعاتی ثبت کرده‌اید، همین حالا فایل انتقال را دریافت کنید تا بدون از دست دادن هیچ رکوردی در نسخه رایگان دسکتاپ ادامه دهید.'
                          : 'Download a migration bundle of your cloud workspace so you can continue on Free Desktop without losing a single record.'}
                      </p>
                    </div>

                    <div className="space-y-2.5">
                      {isTauriDesktop() && (
                        <button
                          type="button"
                          disabled={switchingOffline || !canManageBilling}
                          onClick={() => void handleSwitchTauriOffline()}
                          className="w-full h-10 px-4 rounded-xl bg-[#0071e3] hover:bg-[#0077ed] text-white text-[13px] font-medium inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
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
                        className="w-full h-10 px-4 rounded-xl bg-[#1d1d1f] hover:bg-[#333336] text-white text-[13px] font-medium inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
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
                        className="w-full h-10 px-4 rounded-xl bg-[#f5f5f7] hover:bg-[#e8e8ed] border border-[#d2d2d7] text-[#1d1d1f] text-[12.5px] font-medium inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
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
                        <p className="text-[11.5px] text-[#6e6e73]">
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
