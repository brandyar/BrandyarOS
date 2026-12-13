import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDownToLine,
  Check,
  Cloud,
  Copy,
  Crown,
  Database,
  HardDrive,
  Laptop,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  Save,
  Users,
  Wifi,
} from 'lucide-react';
import {
  apiCheckDesktopUpdate,
  apiGetSystemRuntime,
  apiSetDesktopLan,
  apiSyncDesktopEntitlement,
  apiUpdateDesktopCloudConfig,
  type SystemRuntimeInfo,
} from '../lib/api';
import {
  checkTauriUpdate,
  downloadAndInstallTauriUpdate,
  getDesktopInfo,
  isTauriDesktop,
  restartDesktopApp,
  setAutoCheckUpdates,
  setDesktopConnectionModeTauri,
  setLanSharing,
  type DesktopConnectionMode,
  type TauriDesktopInfo,
  type TauriUpdateProgress,
} from '../lib/desktopBridge';
import { formatDate } from '../lib/format';
import { translateError } from '../lib/i18n';
import { useWorkspace } from '../store/useWorkspaceStore';

interface UpdateState {
  status: 'idle' | 'checking' | 'up_to_date' | 'available' | 'offline' | 'error';
  latestVersion?: string;
  notes?: string;
  message?: string;
}

export function DesktopEditionPanel() {
  const { state, authToken, user, updateCurrentUserSubscription } = useWorkspace();
  const isFa = state.config.locale === 'fa';
  const locale = state.config.locale;
  const calendar = state.config.calendar;
  const insideTauri = isTauriDesktop();

  const [runtime, setRuntime] = useState<SystemRuntimeInfo | null>(null);
  const [desktopInfo, setDesktopInfo] = useState<TauriDesktopInfo | null>(null);
  const [updateState, setUpdateState] = useState<UpdateState>({
    status: 'idle',
  });
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState<TauriUpdateProgress | null>(null);

  // LAN state
  const [savingLan, setSavingLan] = useState(false);
  const [lanError, setLanError] = useState<string | null>(null);
  const [lanSuccess, setLanSuccess] = useState<string | null>(null);
  const [restartNeeded, setRestartNeeded] = useState(false);

  // Auto-update check state
  const [savingAutoCheck, setSavingAutoCheck] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  // Offline / Online Pro Mode & Cloud Sync state
  const [cloudUrlInput, setCloudUrlInput] = useState('');
  const [savingCloudUrl, setSavingCloudUrl] = useState(false);
  const [switchingMode, setSwitchingMode] = useState<DesktopConnectionMode | null>(
    null,
  );
  const [modeError, setModeError] = useState<string | null>(null);
  const [modeSuccess, setModeSuccess] = useState<string | null>(null);
  const [showSyncForm, setShowSyncForm] = useState(false);
  const [syncPassword, setSyncPassword] = useState('');
  const [syncingSub, setSyncingSub] = useState(false);

  useEffect(() => {
    let active = true;
    apiGetSystemRuntime()
      .then((res) => {
        if (!active) return;
        setRuntime(res);
        if (res.cloudServerUrl) {
          setCloudUrlInput((prev) => prev || res.cloudServerUrl || '');
        }
      })
      .catch(() => {});

    if (insideTauri) {
      getDesktopInfo()
        .then((info) => {
          if (!active) return;
          setDesktopInfo(info);
          if (info.cloudServerUrl) {
            setCloudUrlInput(info.cloudServerUrl);
          }
        })
        .catch(() => {});
    }

    return () => {
      active = false;
    };
  }, [insideTauri]);

  const handleCheckUpdate = async () => {
    setUpdateState({ status: 'checking' });

    if (insideTauri) {
      try {
        const res = await checkTauriUpdate();
        if (res.available && res.version) {
          setUpdateState({
            status: 'available',
            latestVersion: res.version,
            notes: res.notes ?? undefined,
          });
        } else {
          setUpdateState({
            status: 'up_to_date',
            latestVersion: res.currentVersion,
          });
        }
      } catch (err) {
        setUpdateState({
          status: 'offline',
          message:
            err instanceof Error
              ? err.message
              : isFa
                ? 'امکان اتصال به سرور بروزرسانی وجود ندارد.'
                : 'Could not reach update server.',
        });
      }
      return;
    }

    if (!authToken) return;
    try {
      const res = await apiCheckDesktopUpdate(authToken, runtime?.appVersion);
      if (res.offline) {
        setUpdateState({
          status: 'offline',
          message: res.message,
        });
      } else if (res.updateAvailable) {
        setUpdateState({
          status: 'available',
          latestVersion: res.latestVersion,
          notes: res.notes,
        });
      } else {
        setUpdateState({
          status: 'up_to_date',
          latestVersion: res.latestVersion,
        });
      }
    } catch (err) {
      setUpdateState({
        status: 'error',
        message:
          err instanceof Error
            ? err.message
            : isFa
              ? 'خطا در بررسی نسخه جدید.'
              : 'Update check failed.',
      });
    }
  };

  const handleInstallUpdate = async () => {
    if (!insideTauri) return;
    setInstalling(true);
    setProgress({ downloaded: 0, total: null, percent: 0 });
    try {
      await downloadAndInstallTauriUpdate((p) => setProgress(p));
    } catch (err) {
      setUpdateState({
        status: 'error',
        message:
          err instanceof Error
            ? err.message
            : isFa
              ? 'نصب بروزرسانی با خطا مواجه شد.'
              : 'Update installation failed.',
      });
      setInstalling(false);
    }
  };

  // Fixed LAN sharing toggle: works live via desktop sidecar API AND syncs Tauri config (never silently fails when desktopInfo is null)
  const handleToggleLan = async () => {
    if (!authToken) {
      setLanError(
        isFa ? 'ابتدا وارد حساب کاربری خود شوید.' : 'Please sign in first.',
      );
      return;
    }
    const currentLan = runtime?.lanEnabled ?? desktopInfo?.lanEnabled ?? false;
    const nextEnabled = !currentLan;

    setSavingLan(true);
    setLanError(null);
    setLanSuccess(null);

    try {
      const res = await apiSetDesktopLan(authToken, nextEnabled);
      setRuntime((prev) =>
        prev
          ? { ...prev, lanEnabled: res.lanEnabled, lanUrls: res.lanUrls }
          : prev,
      );

      // Keep Tauri in-memory state & desktop-config.json in sync when inside Tauri
      if (insideTauri) {
        try {
          const cfg = await setLanSharing(res.lanEnabled);
          setDesktopInfo((prev) =>
            prev ? { ...prev, lanEnabled: cfg.lanEnabled } : prev,
          );
        } catch {
          // Server already persisted desktop-config.json and applied LAN live
        }
      }

      setRestartNeeded(Boolean(res.restartRequired));
      setLanSuccess(
        res.lanEnabled
          ? res.liveApplied
            ? isFa
              ? 'حالت شبکه داخلی بلافاصله فعال شد. همکاران شما روی همین شبکه می‌توانند از آدرس زیر متصل شوند.'
              : 'Local office network sharing is now live. Teammates on the same network can connect immediately.'
            : isFa
              ? 'تنظیم شبکه داخلی ذخیره شد. برای اعمال کامل، برنامه را یک‌بار مجدد راه‌اندازی کنید.'
              : 'LAN setting saved. Restart Brandyar Desktop to apply.'
          : isFa
            ? 'حالت شبکه داخلی غیرفعال شد و دسترسی فقط به همین دستگاه محدود گردید.'
            : 'Local network sharing disabled. Access is now restricted to this device only.',
      );
    } catch (err) {
      // Fallback: if API failed and we are inside Tauri, still try Tauri config update
      if (insideTauri) {
        try {
          const cfg = await setLanSharing(nextEnabled);
          setDesktopInfo((prev) =>
            prev ? { ...prev, lanEnabled: cfg.lanEnabled } : prev,
          );
          setRuntime((prev) =>
            prev ? { ...prev, lanEnabled: cfg.lanEnabled } : prev,
          );
          setRestartNeeded(true);
          setLanSuccess(
            isFa
              ? 'تنظیم شبکه داخلی ذخیره شد. لطفاً برای اعمال، دکمه راه‌اندازی مجدد را بزنید.'
              : 'LAN setting saved. Please restart to apply.',
          );
          return;
        } catch {
          // fall through to error banner
        }
      }
      setLanError(
        err instanceof Error
          ? translateError(locale, err.message)
          : isFa
            ? 'تغییر وضعیت شبکه داخلی با خطا مواجه شد.'
            : 'Failed to toggle local network sharing.',
      );
    } finally {
      setSavingLan(false);
    }
  };

  const handleToggleAutoCheck = async () => {
    if (!insideTauri || !desktopInfo) return;
    setSavingAutoCheck(true);
    try {
      const next = await setAutoCheckUpdates(!desktopInfo.autoCheckUpdates);
      setDesktopInfo((prev) =>
        prev ? { ...prev, autoCheckUpdates: next.autoCheckUpdates } : prev,
      );
    } finally {
      setSavingAutoCheck(false);
    }
  };

  const handleSaveCloudUrl = async () => {
    if (!authToken || !cloudUrlInput.trim()) return;
    setSavingCloudUrl(true);
    setModeError(null);
    setModeSuccess(null);
    try {
      const res = await apiUpdateDesktopCloudConfig(authToken, {
        cloudServerUrl: cloudUrlInput.trim(),
      });
      setCloudUrlInput(res.cloudServerUrl);
      setRuntime((prev) =>
        prev ? { ...prev, cloudServerUrl: res.cloudServerUrl } : prev,
      );
      setModeSuccess(
        isFa
          ? 'آدرس سرور مرکزی با موفقیت ذخیره شد.'
          : 'Central cloud server URL saved.',
      );
    } catch (err) {
      setModeError(
        err instanceof Error
          ? translateError(locale, err.message)
          : isFa
            ? 'آدرس سرور مرکزی نامعتبر است.'
            : 'Invalid cloud server URL.',
      );
    } finally {
      setSavingCloudUrl(false);
    }
  };

  const handleSwitchConnectionMode = async (
    targetMode: DesktopConnectionMode,
  ) => {
    setModeError(null);
    setModeSuccess(null);

    const canUseOnline = Boolean(user?.subscription?.canUseDesktopOnline);
    if (targetMode === 'online' && !canUseOnline) {
      setModeError(
        isFa
          ? 'حالت آنلاین (سرور ابری) در نسخه دسکتاپ فقط برای کاربران دارای اشتراک پرو یا سازمانی فعال است. پس از ارتقای اشتراک توسط مدیر، روی «همگام‌سازی اشتراک» کلیک کنید.'
          : 'Online Cloud mode in Desktop requires an active Pro or Enterprise subscription. Once upgraded by Platform Admin, click Sync Subscription.',
      );
      return;
    }

    const targetUrl =
      cloudUrlInput.trim() ||
      desktopInfo?.cloudServerUrl ||
      runtime?.cloudServerUrl ||
      'https://app.brandyar.ir';

    setSwitchingMode(targetMode);
    try {
      if (authToken && runtime?.isDesktop) {
        await apiUpdateDesktopCloudConfig(authToken, {
          cloudServerUrl: targetUrl,
          connectionMode: targetMode,
        });
      }

      if (insideTauri) {
        await setDesktopConnectionModeTauri(targetMode, targetUrl);
        return;
      }

      // If opened via local browser on desktop sidecar
      if (targetMode === 'online') {
        window.location.assign(targetUrl);
      } else {
        setModeSuccess(
          isFa
            ? 'حالت آفلاین فعال است.'
            : 'Offline local mode is active.',
        );
      }
    } catch (err) {
      setModeError(
        err instanceof Error
          ? translateError(locale, err.message)
          : isFa
            ? 'تغییر حالت اتصال با خطا مواجه شد.'
            : 'Failed to switch connection mode.',
      );
    } finally {
      setSwitchingMode(null);
    }
  };

  const handleSyncEntitlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !syncPassword) return;
    setSyncingSub(true);
    setModeError(null);
    setModeSuccess(null);
    try {
      const res = await apiSyncDesktopEntitlement(authToken, {
        password: syncPassword,
        cloudServerUrl: cloudUrlInput.trim() || undefined,
      });
      updateCurrentUserSubscription(res.subscription);
      setSyncPassword('');
      setShowSyncForm(false);
      setModeSuccess(
        res.subscription.canUseDesktopOnline
          ? isFa
            ? `اشتراک شما با سرور مرکزی همگام شد (طرح ${res.subscription.plan.toUpperCase()} — حالت آنلاین پرو فعال است).`
            : `Subscription synced (${res.subscription.plan.toUpperCase()} — Pro Online mode unlocked).`
          : isFa
            ? 'اطلاعات اشتراک شما از سرور مرکزی دریافت شد (طرح فعلی: رایگان — فقط حالت آفلاین).'
            : 'Subscription synced from central server (Current plan: Free — Offline mode only).',
      );
    } catch (err) {
      setModeError(
        err instanceof Error
          ? translateError(locale, err.message)
          : isFa
            ? 'همگام‌سازی اشتراک با سرور مرکزی ناموفق بود.'
            : 'Failed to sync subscription with central server.',
      );
    } finally {
      setSyncingSub(false);
    }
  };

  const handleCopyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      window.setTimeout(() => setCopiedUrl(null), 2000);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  const isLocalDesktopSidecar = Boolean(runtime?.isDesktop);
  const showDesktopControls = Boolean(isLocalDesktopSidecar || insideTauri);
  const currentVersion = desktopInfo?.version || runtime?.appVersion || '1.0.0';

  const currentConnectionMode: DesktopConnectionMode = isLocalDesktopSidecar
    ? 'offline'
    : 'online';

  const subscription = user?.subscription;
  const plan = subscription?.plan ?? 'free';
  const canUseOnline = Boolean(subscription?.canUseDesktopOnline);
  const planLabel =
    plan === 'enterprise'
      ? isFa
        ? 'سازمانی (Enterprise)'
        : 'Enterprise'
      : plan === 'pro'
        ? isFa
          ? 'پرو (Pro)'
          : 'Pro'
        : isFa
          ? 'رایگان (Free)'
          : 'Free';

  const dbLabel =
    runtime?.dbDriver === 'pglite'
      ? isFa
        ? 'PostgreSQL داخلی (PGlite آفلاین)'
        : 'Embedded PostgreSQL (PGlite Offline)'
      : isFa
        ? 'PostgreSQL سرور'
        : 'PostgreSQL Server';

  const editionLabel = isLocalDesktopSidecar
    ? isFa
      ? 'نسخه دسکتاپ (حالت آفلاین)'
      : 'Desktop Edition (Offline Mode)'
    : insideTauri
      ? isFa
        ? 'نسخه دسکتاپ (حالت آنلاین ابری)'
        : 'Desktop Edition (Online Cloud Mode)'
      : runtime?.edition === 'cloud'
        ? isFa
          ? 'نسخه ابری (Cloud)'
          : 'Cloud Edition'
        : isFa
          ? 'نسخه سرور اختصاصی (Self-Hosted)'
          : 'Self-Hosted Server';

  const lanEnabled = runtime?.lanEnabled ?? desktopInfo?.lanEnabled ?? false;
  const maxSeats = desktopInfo?.maxSeats ?? runtime?.maxSeats ?? 3;

  return (
    <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] divide-y divide-[#f5f5f7] max-w-3xl">
      {/* Runtime & Version Header */}
      <div className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#f5f5f7] flex items-center justify-center shrink-0">
              <Laptop className="w-5 h-5 text-[#1d1d1f]" />
            </div>
            <div>
              <div className="text-[15px] font-semibold text-[#1d1d1f]">
                {isFa ? 'نسخه برنامه و بروزرسانی خودکار' : 'App Edition & Auto-Updates'}
              </div>
              <div className="text-[12.5px] text-[#6e6e73] mt-0.5">
                {editionLabel} · <span className="font-mono">v{currentVersion}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={updateState.status === 'checking' || installing}
            onClick={() => void handleCheckUpdate()}
            className="inline-flex items-center gap-2 px-4 py-2 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-[#86868b] disabled:opacity-60 shrink-0 self-start"
          >
            {updateState.status === 'checking' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>
              {updateState.status === 'checking'
                ? isFa
                  ? 'در حال بررسی...'
                  : 'Checking...'
                : isFa
                  ? 'بررسی بروزرسانی'
                  : 'Check for Updates'}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12.5px]">
          <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-[12px] bg-[#f5f5f7]/70 text-[#424245]">
            <Database className="w-4 h-4 text-[#6e6e73] shrink-0" />
            <span className="truncate">{dbLabel}</span>
          </div>
          {isLocalDesktopSidecar && (
            <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-[12px] bg-[#f5f5f7]/70 text-[#424245]">
              <Users className="w-4 h-4 text-[#6e6e73] shrink-0" />
              <span>
                {isFa
                  ? `ظرفیت کاربران فعال: ${runtime?.activeUsers ?? 1} از ${maxSeats} کاربر`
                  : `Active seats: ${runtime?.activeUsers ?? 1} of ${maxSeats}`}
              </span>
            </div>
          )}
        </div>

        {/* Update check feedback */}
        {updateState.status === 'up_to_date' && (
          <div className="p-3.5 rounded-[14px] bg-emerald-50 border border-emerald-200 text-emerald-800 text-[12.5px] flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>
              {isFa
                ? `برنامه شما کاملاً به‌روز است (نسخه ${updateState.latestVersion || currentVersion}).`
                : `Your app is up to date (v${updateState.latestVersion || currentVersion}).`}
            </span>
          </div>
        )}

        {updateState.status === 'available' && (
          <div className="p-4 rounded-[14px] bg-[#f5f5f7] border border-[#d2d2d7] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-[13.5px] font-semibold text-[#1d1d1f]">
                  {isFa
                    ? `نسخه جدید v${updateState.latestVersion} منتشر شده است`
                    : `Version v${updateState.latestVersion} is available`}
                </div>
                {updateState.notes && (
                  <p className="text-[12.5px] text-[#424245] mt-1 leading-relaxed">
                    {updateState.notes}
                  </p>
                )}
              </div>
              {insideTauri && (
                <button
                  type="button"
                  disabled={installing}
                  onClick={() => void handleInstallUpdate()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-[12.5px] font-medium bg-[#0071e3] text-white rounded-full hover:bg-[#0077ed] disabled:opacity-60 shrink-0 self-start"
                >
                  {installing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ArrowDownToLine className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {installing
                      ? isFa
                        ? 'در حال نصب...'
                        : 'Installing...'
                      : isFa
                        ? 'دانلود و نصب خودکار'
                        : 'Download & Install'}
                  </span>
                </button>
              )}
            </div>

            {installing && progress && (
              <div className="space-y-1">
                <div className="h-1.5 w-full bg-[#d2d2d7] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0071e3] transition-all duration-200"
                    style={{ width: `${Math.max(4, progress.percent)}%` }}
                  />
                </div>
                <div className="text-[11.5px] text-[#6e6e73]">
                  {isFa
                    ? `در حال دانلود و تأیید امضای دیجیتال: ${progress.percent}%`
                    : `Downloading & verifying signature: ${progress.percent}%`}
                </div>
              </div>
            )}
          </div>
        )}

        {(updateState.status === 'offline' || updateState.status === 'error') && (
          <div className="p-3.5 rounded-[14px] bg-amber-50 border border-amber-200 text-amber-900 text-[12.5px]">
            {isFa
              ? 'امکان اتصال به سرور بروزرسانی وجود ندارد. در حالت آفلاین مشکلی برای کار با برنامه پیش نمی‌آید.'
              : updateState.message ||
                'Unable to reach update server. Offline operation is unaffected.'}
          </div>
        )}

        {insideTauri && desktopInfo && (
          <div className="pt-2 flex items-center justify-between gap-4">
            <div>
              <div className="text-[13.5px] font-medium text-[#1d1d1f]">
                {isFa
                  ? 'بررسی خودکار آپدیت هنگام اجرا'
                  : 'Check for updates automatically on launch'}
              </div>
              <div className="text-[12px] text-[#6e6e73]">
                {isFa
                  ? 'فقط زمانی که به اینترنت متصل باشید و با امضای دیجیتال امن بررسی می‌شود.'
                  : 'Checks signed release manifests silently when internet is available.'}
              </div>
            </div>
            <button
              type="button"
              disabled={savingAutoCheck}
              onClick={() => void handleToggleAutoCheck()}
              className={`px-3.5 py-1.5 text-[12px] font-medium rounded-full transition-colors shrink-0 ${
                desktopInfo.autoCheckUpdates
                  ? 'bg-[#1d1d1f] text-white'
                  : 'bg-[#f5f5f7] text-[#6e6e73] border border-[#d2d2d7]'
              }`}
            >
              {desktopInfo.autoCheckUpdates
                ? isFa
                  ? 'فعال'
                  : 'On'
                : isFa
                  ? 'غیرفعال'
                  : 'Off'}
            </button>
          </div>
        )}
      </div>

      {/* Desktop Offline / Online Cloud Mode Switch (Pro Gated) */}
      {showDesktopControls && (
        <div className="p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#f5f5f7] flex items-center justify-center shrink-0">
                <Cloud className="w-5 h-5 text-[#0071e3]" />
              </div>
              <div>
                <div className="text-[15px] font-semibold text-[#1d1d1f] flex flex-wrap items-center gap-2">
                  <span>
                    {isFa
                      ? 'حالت کار دسکتاپ (آفلاین / آنلاین ابری)'
                      : 'Desktop Mode (Offline / Online Cloud)'}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 text-[11px] font-semibold rounded-full ${
                      canUseOnline
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-[#f5f5f7] text-[#6e6e73] border border-[#d2d2d7]'
                    }`}
                  >
                    {planLabel}
                  </span>
                </div>
                <div className="text-[12.5px] text-[#6e6e73] mt-0.5 leading-relaxed">
                  {isFa
                    ? 'همه کاربران می‌توانند به‌صورت آفلاین روی سیستم خود کار کنند. کاربران دارای اشتراک پرو می‌توانند به سرور آنلاین ابری متصل شوند.'
                    : 'All users can work locally offline. Pro & Enterprise subscribers can switch seamlessly to Online Cloud mode.'}
                </div>
                {subscription?.expiresAt && (
                  <div className="text-[11.5px] text-[#6e6e73] mt-1">
                    {isFa ? 'اعتبار اشتراک تا: ' : 'Subscription valid until: '}
                    <span className="font-medium text-[#1d1d1f]">
                      {formatDate(subscription.expiresAt, calendar, locale)}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Two Mode Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={switchingMode !== null}
              onClick={() => void handleSwitchConnectionMode('offline')}
              className={`text-start p-4 rounded-[14px] border transition-all ${
                currentConnectionMode === 'offline'
                  ? 'bg-[#1d1d1f] text-white border-[#1d1d1f]'
                  : 'bg-[#f5f5f7]/60 text-[#1d1d1f] border-[#d2d2d7] hover:border-[#86868b]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-[13.5px]">
                  <HardDrive className="w-4 h-4 shrink-0" />
                  <span>{isFa ? 'حالت آفلاین (دیتابیس محلی)' : 'Offline Mode (Local DB)'}</span>
                </div>
                {currentConnectionMode === 'offline' && (
                  <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                )}
                {switchingMode === 'offline' && (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                )}
              </div>
              <p
                className={`text-[12px] mt-1.5 leading-relaxed ${
                  currentConnectionMode === 'offline'
                    ? 'text-[#a1a1a6]'
                    : 'text-[#6e6e73]'
                }`}
              >
                {isFa
                  ? 'ذخیره‌سازی محلی بدون نیاز به اینترنت + شبکه داخلی شرکت.'
                  : 'Local PGlite storage without internet + office LAN sharing.'}
              </p>
            </button>

            <button
              type="button"
              disabled={switchingMode !== null}
              onClick={() => void handleSwitchConnectionMode('online')}
              className={`text-start p-4 rounded-[14px] border transition-all ${
                currentConnectionMode === 'online'
                  ? 'bg-[#0071e3] text-white border-[#0071e3]'
                  : canUseOnline
                    ? 'bg-[#f5f5f7]/60 text-[#1d1d1f] border-[#d2d2d7] hover:border-[#0071e3]'
                    : 'bg-[#f5f5f7]/40 text-[#6e6e73] border-[#d2d2d7]/70'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-[13.5px]">
                  {canUseOnline ? (
                    <Crown className="w-4 h-4 text-amber-500 shrink-0" />
                  ) : (
                    <Lock className="w-4 h-4 shrink-0" />
                  )}
                  <span>{isFa ? 'حالت آنلاین (سرور ابری پرو)' : 'Online Mode (Cloud Pro)'}</span>
                </div>
                {currentConnectionMode === 'online' && (
                  <Check className="w-4 h-4 text-white shrink-0" />
                )}
                {switchingMode === 'online' && (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                )}
              </div>
              <p
                className={`text-[12px] mt-1.5 leading-relaxed ${
                  currentConnectionMode === 'online'
                    ? 'text-white/85'
                    : 'text-[#6e6e73]'
                }`}
              >
                {canUseOnline
                  ? isFa
                    ? 'اتصال مستقیم به سرور مرکزی ابری، همگام‌سازی تیمی و وب‌سایت.'
                    : 'Direct connection to central Cloud server, team sync & storefront.'
                  : isFa
                    ? 'نیازمند اشتراک فعال پرو یا سازمانی از پنل مدیریت.'
                    : 'Requires an active Pro or Enterprise subscription.'}
              </p>
            </button>
          </div>

          {/* Central Cloud Server URL + Sync Entitlement */}
          {isLocalDesktopSidecar && (
            <div className="p-4 rounded-[14px] bg-[#f5f5f7]/70 border border-[#d2d2d7]/60 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <label className="text-[12px] font-medium text-[#424245] shrink-0">
                  {isFa ? 'آدرس سرور مرکزی:' : 'Central Server URL:'}
                </label>
                <div className="flex-1 flex items-center gap-2">
                  <input
                    type="url"
                    dir="ltr"
                    value={cloudUrlInput}
                    onChange={(e) => setCloudUrlInput(e.target.value)}
                    placeholder="https://app.brandyar.ir"
                    className="flex-1 px-3.5 py-1.5 text-[12.5px] font-mono bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3]"
                  />
                  <button
                    type="button"
                    disabled={savingCloudUrl}
                    onClick={() => void handleSaveCloudUrl()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-medium bg-white text-[#1d1d1f] border border-[#d2d2d7] rounded-full hover:border-[#86868b] disabled:opacity-60 shrink-0"
                  >
                    {savingCloudUrl ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    <span>{isFa ? 'ذخیره' : 'Save'}</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#d2d2d7]/50">
                <span className="text-[12px] text-[#6e6e73]">
                  {isFa
                    ? 'اگر اشتراک شما در پنل مدیریت به پرو ارتقا یافته، وضعیت را همگام‌سازی کنید:'
                    : 'Upgraded to Pro by Platform Admin? Refresh your entitlement from the central server:'}
                </span>
                <button
                  type="button"
                  onClick={() => setShowSyncForm((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 text-[12px] font-medium text-[#0071e3] hover:underline"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>
                    {isFa ? 'همگام‌سازی اشتراک با سرور' : 'Sync Subscription'}
                  </span>
                </button>
              </div>

              {showSyncForm && (
                <form
                  onSubmit={handleSyncEntitlement}
                  className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1"
                >
                  <input
                    type="password"
                    required
                    value={syncPassword}
                    onChange={(e) => setSyncPassword(e.target.value)}
                    placeholder={
                      isFa
                        ? 'رمز عبور حساب کاربری جهت تأیید با سرور'
                        : 'Enter account password to verify with server'
                    }
                    className="flex-1 px-3.5 py-1.5 text-[12.5px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3]"
                  />
                  <button
                    type="submit"
                    disabled={syncingSub}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-1.5 text-[12px] font-medium bg-[#0071e3] text-white rounded-full hover:bg-[#0077ed] disabled:opacity-60 shrink-0"
                  >
                    {syncingSub ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    <span>{isFa ? 'بررسی و همگام‌سازی' : 'Verify & Sync'}</span>
                  </button>
                </form>
              )}
            </div>
          )}

          {modeError && (
            <div className="p-3.5 rounded-[14px] bg-rose-50 border border-rose-200 text-rose-800 text-[12.5px] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{modeError}</span>
            </div>
          )}

          {modeSuccess && (
            <div className="p-3.5 rounded-[14px] bg-emerald-50 border border-emerald-200 text-emerald-800 text-[12.5px] flex items-start gap-2">
              <Check className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{modeSuccess}</span>
            </div>
          )}
        </div>
      )}

      {/* 3-User LAN Office Sharing (Desktop Offline Mode) */}
      {isLocalDesktopSidecar && (
        <div className="p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#f5f5f7] flex items-center justify-center shrink-0">
                <Wifi className="w-5 h-5 text-[#1d1d1f]" />
              </div>
              <div>
                <div className="text-[15px] font-semibold text-[#1d1d1f]">
                  {isFa
                    ? `حالت تحت شبکه داخلی (تا ${maxSeats} کاربر)`
                    : `Local Office Network Mode (Up to ${maxSeats} Users)`}
                </div>
                <div className="text-[12.5px] text-[#6e6e73] mt-0.5 leading-relaxed">
                  {isFa
                    ? 'با فعال‌سازی این گزینه، همکاران شما روی همان مودم یا شبکه شرکت می‌توانند بدون اینترنت از مرورگر متصل شوند.'
                    : 'Allow teammates on the same office Wi-Fi/LAN to connect via browser without internet.'}
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={savingLan}
              onClick={() => void handleToggleLan()}
              className={`inline-flex items-center gap-2 px-4 py-2 text-[12.5px] font-medium rounded-full transition-colors shrink-0 self-start disabled:opacity-60 ${
                lanEnabled
                  ? 'bg-[#1d1d1f] text-white hover:bg-[#333336]'
                  : 'bg-[#0071e3] text-white hover:bg-[#0077ed]'
              }`}
            >
              {savingLan && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>
                {lanEnabled
                  ? isFa
                    ? 'فعال روی شبکه (غیرفعال‌سازی)'
                    : 'LAN Active (Disable)'
                  : isFa
                    ? 'فعال‌سازی شبکه داخلی'
                    : 'Enable LAN'}
              </span>
            </button>
          </div>

          {lanError && (
            <div className="p-3.5 rounded-[14px] bg-rose-50 border border-rose-200 text-rose-800 text-[12.5px] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{lanError}</span>
            </div>
          )}

          {lanSuccess && (
            <div className="p-3.5 rounded-[14px] bg-emerald-50 border border-emerald-200 text-emerald-800 text-[12.5px] flex items-start gap-2">
              <Check className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{lanSuccess}</span>
            </div>
          )}

          {restartNeeded && insideTauri && (
            <div className="p-3.5 rounded-[14px] bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="text-[12.5px] text-amber-900">
                {isFa
                  ? 'برای اعمال تغییر شبکه داخلی روی تمام کارت‌های شبکه، برنامه را یک‌بار مجدد راه‌اندازی کنید.'
                  : 'Restart Brandyar Desktop to apply the LAN network binding.'}
              </span>
              <button
                type="button"
                onClick={() => void restartDesktopApp()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-medium bg-[#1d1d1f] text-white rounded-full shrink-0 self-start"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isFa ? 'راه‌اندازی مجدد' : 'Restart Now'}</span>
              </button>
            </div>
          )}

          {lanEnabled && runtime?.lanUrls && runtime.lanUrls.length > 0 && (
            <div className="space-y-2">
              <div className="text-[12px] font-medium text-[#6e6e73]">
                {isFa
                  ? 'آدرس اتصال سایر سیستم‌ها در شبکه شرکت:'
                  : 'Office LAN URLs for teammates:'}
              </div>
              <div className="space-y-2">
                {runtime.lanUrls.map((url) => (
                  <div
                    key={url}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[12px] bg-[#f5f5f7] border border-[#d2d2d7]/70"
                  >
                    <code className="text-[13px] font-mono text-[#1d1d1f] dir-ltr select-all truncate">
                      {url}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopyUrl(url)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 text-[12px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] shrink-0"
                    >
                      {copiedUrl === url ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span>{isFa ? 'کپی شد' : 'Copied'}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>{isFa ? 'کپی' : 'Copy'}</span>
                        </>
                      )}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(desktopInfo?.dataDir || runtime?.dataDir) && (
            <div className="text-[11.5px] text-[#86868b] font-mono truncate">
              {isFa ? 'مسیر دیتابیس محلی: ' : 'Local data folder: '}
              {desktopInfo?.dataDir || runtime?.dataDir}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
