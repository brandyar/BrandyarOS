import { useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  Check,
  Copy,
  Database,
  Laptop,
  Loader2,
  RefreshCw,
  RotateCcw,
  Users,
  Wifi,
} from 'lucide-react';
import {
  apiCheckDesktopUpdate,
  apiGetSystemRuntime,
  type SystemRuntimeInfo,
} from '../lib/api';
import {
  checkTauriUpdate,
  downloadAndInstallTauriUpdate,
  getDesktopInfo,
  isTauriDesktop,
  restartDesktopApp,
  setAutoCheckUpdates,
  setLanSharing,
  type TauriDesktopInfo,
  type TauriUpdateProgress,
} from '../lib/desktopBridge';
import { useWorkspace } from '../store/useWorkspaceStore';

interface UpdateState {
  status: 'idle' | 'checking' | 'up_to_date' | 'available' | 'offline' | 'error';
  latestVersion?: string;
  notes?: string;
  message?: string;
}

export function DesktopEditionPanel() {
  const { state, authToken } = useWorkspace();
  const isFa = state.config.locale === 'fa';
  const insideTauri = isTauriDesktop();

  const [runtime, setRuntime] = useState<SystemRuntimeInfo | null>(null);
  const [desktopInfo, setDesktopInfo] = useState<TauriDesktopInfo | null>(null);
  const [updateState, setUpdateState] = useState<UpdateState>({
    status: 'idle',
  });
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState<TauriUpdateProgress | null>(null);
  const [savingLan, setSavingLan] = useState(false);
  const [restartNeeded, setRestartNeeded] = useState(false);
  const [savingAutoCheck, setSavingAutoCheck] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiGetSystemRuntime()
      .then((res) => {
        if (active) setRuntime(res);
      })
      .catch(() => {});

    if (insideTauri) {
      getDesktopInfo()
        .then((info) => {
          if (active) setDesktopInfo(info);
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

  const handleToggleLan = async () => {
    if (!insideTauri || !desktopInfo) return;
    setSavingLan(true);
    try {
      const next = await setLanSharing(!desktopInfo.lanEnabled);
      setDesktopInfo((prev) =>
        prev ? { ...prev, lanEnabled: next.lanEnabled } : prev,
      );
      setRestartNeeded(true);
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

  const handleCopyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      window.setTimeout(() => setCopiedUrl(null), 2000);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  const isDesktopMode = Boolean(runtime?.isDesktop || insideTauri);
  const currentVersion = desktopInfo?.version || runtime?.appVersion || '1.0.0';
  const dbLabel =
    runtime?.dbDriver === 'pglite'
      ? isFa
        ? 'PostgreSQL داخلی (PGlite آفلاین)'
        : 'Embedded PostgreSQL (PGlite Offline)'
      : isFa
        ? 'PostgreSQL سرور'
        : 'PostgreSQL Server';

  const editionLabel = isDesktopMode
    ? isFa
      ? 'نسخه دسکتاپ آفلاین'
      : 'Desktop Offline Edition'
    : runtime?.edition === 'cloud'
      ? isFa
        ? 'نسخه ابری (Cloud)'
        : 'Cloud Edition'
      : isFa
        ? 'نسخه سرور اختصاصی (Self-Hosted)'
        : 'Self-Hosted Server';

  const lanEnabled = desktopInfo?.lanEnabled ?? runtime?.lanEnabled ?? false;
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
          {isDesktopMode && (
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

      {/* 3-User LAN Office Sharing (Desktop Mode) */}
      {isDesktopMode && (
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

            {insideTauri ? (
              <button
                type="button"
                disabled={savingLan}
                onClick={() => void handleToggleLan()}
                className={`px-4 py-1.5 text-[12.5px] font-medium rounded-full transition-colors shrink-0 self-start ${
                  lanEnabled
                    ? 'bg-[#1d1d1f] text-white'
                    : 'bg-[#0071e3] text-white hover:bg-[#0077ed]'
                }`}
              >
                {lanEnabled
                  ? isFa
                    ? 'فعال روی شبکه'
                    : 'LAN Active'
                  : isFa
                    ? 'فعال‌سازی شبکه داخلی'
                    : 'Enable LAN'}
              </button>
            ) : (
              <span
                className={`px-3.5 py-1.5 text-[12px] font-medium rounded-full shrink-0 self-start ${
                  lanEnabled
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-[#f5f5f7] text-[#6e6e73]'
                }`}
              >
                {lanEnabled
                  ? isFa
                    ? 'شبکه داخلی فعال'
                    : 'LAN Enabled'
                  : isFa
                    ? 'فقط روی این دستگاه'
                    : 'Local Only'}
              </span>
            )}
          </div>

          {restartNeeded && insideTauri && (
            <div className="p-3.5 rounded-[14px] bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="text-[12.5px] text-amber-900">
                {isFa
                  ? 'برای اعمال تغییر شبکه داخلی، برنامه باید یک‌بار مجدد راه‌اندازی شود.'
                  : 'Restart Brandyar Desktop to apply the LAN network change.'}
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

          {runtime?.lanUrls && runtime.lanUrls.length > 0 && (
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
