import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDownToLine,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { apiCheckDesktopUpdate } from '../lib/api';
import {
  checkTauriUpdate,
  downloadAndInstallTauriUpdate,
  getDesktopInfo,
  isTauriDesktop,
  type TauriUpdateProgress,
} from '../lib/desktopBridge';
import { useWorkspace } from '../store/useWorkspaceStore';

interface DetectedDesktopUpdate {
  currentVersion: string;
  version: string;
  notes: string | null;
  nativeReady: boolean;
  nativeCheckError?: string;
}

function extractBridgeError(err: unknown): string {
  if (typeof err === 'string' && err.trim()) return err.trim();
  if (err instanceof Error && err.message.trim()) return err.message.trim();
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = String((err as { message?: unknown }).message || '').trim();
    if (msg) return msg;
  }
  return '';
}

function getDismissedSessionKey(version: string): string {
  return `brandyar_desktop_update_dismissed_${version}`;
}

export function DesktopUpdateBanner() {
  const { authenticated, authToken, authLocale, state } = useWorkspace();
  const isFa = (authenticated ? state.config.locale : authLocale) === 'fa';
  const insideTauri = isTauriDesktop();

  const [updateInfo, setUpdateInfo] = useState<DetectedDesktopUpdate | null>(
    null,
  );
  const [modalOpen, setModalOpen] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState<TauriUpdateProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const checkingRef = useRef(false);

  const runAutoCheck = useCallback(async () => {
    if (!insideTauri || checkingRef.current) return;
    checkingRef.current = true;
    try {
      let currentVersionHint = '';
      try {
        const info = await getDesktopInfo();
        if (!info.autoCheckUpdates) return;
        currentVersionHint = info.version || '';
      } catch {
        // Do not abort update check if getDesktopInfo fails (e.g. transient bridge error)
      }

      try {
        const result = await checkTauriUpdate();
        if (result.available && result.version) {
          const next: DetectedDesktopUpdate = {
            currentVersion: result.currentVersion || currentVersionHint || '1.0.13',
            version: result.version,
            notes: result.notes,
            nativeReady: true,
          };
          setUpdateInfo(next);
          try {
            if (!sessionStorage.getItem(getDismissedSessionKey(next.version))) {
              setModalOpen(true);
            }
          } catch {
            setModalOpen(true);
          }
        }
        return;
      } catch (nativeErr) {
        const nativeCheckError = extractBridgeError(nativeErr);
        // Fallback: check via local sidecar if authenticated so users still get notified
        if (authToken) {
          try {
            const fallback = await apiCheckDesktopUpdate(
              authToken,
              currentVersionHint || undefined,
            );
            if (!fallback.offline && fallback.updateAvailable && fallback.latestVersion) {
              const next: DetectedDesktopUpdate = {
                currentVersion:
                  fallback.currentVersion || currentVersionHint || '1.0.13',
                version: fallback.latestVersion,
                notes: fallback.notes || null,
                nativeReady: false,
                nativeCheckError,
              };
              setUpdateInfo(next);
              try {
                if (!sessionStorage.getItem(getDismissedSessionKey(next.version))) {
                  setModalOpen(true);
                }
              } catch {
                setModalOpen(true);
              }
            }
          } catch {
            // Silent when truly offline
          }
        }
      }
    } catch {
      // Silent failure when offline in Desktop mode
    } finally {
      checkingRef.current = false;
    }
  }, [insideTauri, authToken]);

  useEffect(() => {
    if (!insideTauri) return;
    const timer = window.setTimeout(() => {
      void runAutoCheck();
    }, 1800);

    const interval = window.setInterval(() => {
      void runAutoCheck();
    }, 6 * 60 * 60 * 1000);

    const handleOnline = () => {
      void runAutoCheck();
    };
    window.addEventListener('online', handleOnline);

    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
      window.removeEventListener('online', handleOnline);
    };
  }, [insideTauri, runAutoCheck]);

  if (!updateInfo) {
    return null;
  }

  const handleDismissModal = () => {
    if (installing) return;
    setModalOpen(false);
    try {
      sessionStorage.setItem(getDismissedSessionKey(updateInfo.version), '1');
    } catch {
      // ignore storage errors
    }
  };

  const handleInstall = async () => {
    setInstalling(true);
    setError(null);
    setProgress({ downloaded: 0, total: null, percent: 0 });
    try {
      await downloadAndInstallTauriUpdate((p) => setProgress(p));
    } catch (err) {
      const detail = extractBridgeError(err);
      setError(
        detail ||
          (isFa
            ? 'نصب بروزرسانی با خطا مواجه شد.'
            : 'Failed to install update.'),
      );
      setInstalling(false);
    }
  };

  return (
    <>
      {/* Subtle reminder bar when popup was snoozed inside workspace */}
      {!modalOpen && authenticated && (
        <div className="mb-6 bg-[#1d1d1f] text-white rounded-[16px] px-4 py-3 border border-[#2a2a2c] flex flex-wrap items-center justify-between gap-3 dark:bg-[#2c2c2e] dark:border-[#48484a] dark:text-[#f5f5f7]">
          <div className="flex items-center gap-2.5 min-w-0">
            <RefreshCw className="w-4 h-4 text-[#2997ff] shrink-0" />
            <span className="text-[13px] font-medium truncate">
              {isFa
                ? `نسخه جدید برندیار دسکتاپ (v${updateInfo.version}) آماده نصب است`
                : `Brandyar Desktop v${updateInfo.version} is ready to install`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-medium bg-[#0071e3] hover:bg-[#0077ed] text-white rounded-full transition-colors shrink-0"
          >
            <ArrowDownToLine className="w-3.5 h-3.5" />
            <span>{isFa ? 'مشاهده و نصب' : 'View & Install'}</span>
          </button>
        </div>
      )}

      {/* Automatic Desktop Update Popup Modal */}
      {modalOpen && (
        <div
          dir={isFa ? 'rtl' : 'ltr'}
          className="fixed inset-0 z-[90] bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-white rounded-[22px] border border-[#d2d2d7] shadow-2xl overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]">
            {/* Header */}
            <div className="px-6 pt-6 pb-4 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-[14px] bg-[#f5f5f7] border border-[#d2d2d7]/70 flex items-center justify-center shrink-0 dark:bg-[#2c2c2e] dark:border-[#38383a]/70">
                  <RefreshCw className="w-5 h-5 text-[#0071e3] dark:text-[#2997ff]" />
                </div>
                <div>
                  <h3 className="text-[16px] font-semibold text-[#1d1d1f] leading-snug dark:text-[#f5f5f7]">
                    {isFa
                      ? 'بروزرسانی جدید برندیار آماده است'
                      : 'A new Brandyar update is available'}
                  </h3>
                  <div className="text-[12.5px] text-[#6e6e73] mt-0.5 font-mono tabular-nums dark:text-[#a1a1a6]">
                    v{updateInfo.currentVersion} → v{updateInfo.version}
                  </div>
                </div>
              </div>
              {!installing && (
                <button
                  type="button"
                  onClick={handleDismissModal}
                  aria-label={isFa ? 'بستن' : 'Close'}
                  className="p-1.5 rounded-full text-[#6e6e73] hover:bg-[#f5f5f7] transition-colors dark:text-[#a1a1a6] dark:hover:bg-[#2c2c2e]"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Body */}
            <div className="px-6 pb-6 space-y-4">
              {updateInfo.notes && (
                <div className="p-3.5 rounded-[14px] bg-[#f5f5f7] border border-[#d2d2d7]/60 text-[12.5px] text-[#424245] leading-relaxed max-h-36 overflow-y-auto whitespace-pre-wrap dark:bg-[#2c2c2e] dark:border-[#38383a]/60 dark:text-[#d1d1d6]">
                  {updateInfo.notes}
                </div>
              )}

              <div className="flex items-center gap-2 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 dark:text-emerald-400" />
                <span>
                  {isFa
                    ? 'بسته بروزرسانی دارای امضای دیجیتال معتبر است و داده‌های محلی شما کاملاً حفظ می‌شوند.'
                    : 'Cryptographically signed package — your local database and settings remain untouched.'}
                </span>
              </div>

              {installing && progress && (
                <div className="p-3.5 rounded-[14px] bg-[#f5f5f7] space-y-2 dark:bg-[#2c2c2e]">
                  <div className="flex items-center justify-between text-[12px] text-[#1d1d1f] font-medium tabular-nums dark:text-[#f5f5f7]">
                    <span>
                      {isFa
                        ? 'در حال دانلود و تأیید امضای دیجیتال...'
                        : 'Downloading & verifying signature...'}
                    </span>
                    <span>{progress.percent}%</span>
                  </div>
                  <div className="h-1.5 w-full bg-[#d2d2d7] dark:bg-[#38383a] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#0071e3] transition-all duration-200"
                      style={{ width: `${Math.max(4, progress.percent)}%` }}
                    />
                  </div>
                </div>
              )}

              {error && (
                <div className="p-3.5 rounded-[14px] bg-rose-50 border border-rose-200 text-rose-800 text-[12px] space-y-1 dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-300">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      {isFa
                        ? 'دانلود یا نصب خودکار با خطا مواجه شد. می‌توانید دوباره تلاش کنید یا فایل نصبی را مستقیم دانلود نمایید.'
                        : 'Automatic install encountered an error. You can retry or download the installer directly.'}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-rose-700/90 dir-ltr break-all pt-0.5">
                    {error}
                  </div>
                </div>
              )}

              {!updateInfo.nativeReady && updateInfo.nativeCheckError && !error && (
                <div className="p-3 rounded-[12px] bg-amber-50 border border-amber-200 text-amber-900 text-[11.5px] leading-relaxed dark:bg-amber-500/15 dark:border-amber-500/30 dark:text-amber-300">
                  {isFa
                    ? 'نسخه جدید شناسایی شد، اما اتصال مستقیم موتور آپدیت با خطای شبکه/پروکسی مواجه شد. می‌توانید نصب خودکار را امتحان کنید یا نسخه جدید را مستقیم از dl.brandyar.com دانلود نمایید.'
                    : 'New version detected, though the native updater hit a network/proxy error. You can retry auto-install or download directly.'}
                </div>
              )}

              {/* Actions */}
              <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 pt-1">
                {!installing && (
                  <button
                    type="button"
                    onClick={handleDismissModal}
                    className="px-4 py-2.5 rounded-full text-[13px] font-medium text-[#424245] bg-[#f5f5f7] hover:bg-[#e5e5ea] dark:hover:bg-[#3a3a3c] transition-colors dark:text-[#d1d1d6] dark:bg-[#2c2c2e]"
                  >
                    {isFa ? 'بعداً یادآوری کن' : 'Remind Me Later'}
                  </button>
                )}

                {(!updateInfo.nativeReady || error) && !installing && (
                  <a
                    href={`https://dl.brandyar.com/${updateInfo.version}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full text-[13px] font-medium text-[#0071e3] bg-[#0071e3]/10 hover:bg-[#0071e3]/15 transition-colors dark:text-[#2997ff]"
                  >
                    <span>{isFa ? 'دانلود مستقیم' : 'Direct Download'}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}

                <button
                  type="button"
                  disabled={installing}
                  onClick={() => void handleInstall()}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-[13px] font-medium bg-[#0071e3] hover:bg-[#0077ed] text-white disabled:opacity-60 transition-colors"
                >
                  {installing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ArrowDownToLine className="w-4 h-4" />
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
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
