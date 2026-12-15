import { useEffect, useState } from 'react';
import { ArrowDownToLine, Loader2, RefreshCw, X } from 'lucide-react';
import {
  checkTauriUpdate,
  downloadAndInstallTauriUpdate,
  getDesktopInfo,
  isTauriDesktop,
  type TauriUpdateCheckResult,
  type TauriUpdateProgress,
} from '../lib/desktopBridge';
import { useWorkspace } from '../store/useWorkspaceStore';

export function DesktopUpdateBanner() {
  const { state } = useWorkspace();
  const isFa = state.config.locale === 'fa';

  const [updateInfo, setUpdateInfo] = useState<TauriUpdateCheckResult | null>(
    null,
  );
  const [dismissed, setDismissed] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState<TauriUpdateProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isTauriDesktop()) return;
    let cancelled = false;

    const timer = window.setTimeout(async () => {
      try {
        const info = await getDesktopInfo();
        if (!info.autoCheckUpdates || cancelled) return;
        const result = await checkTauriUpdate();
        if (!cancelled && result.available && result.version) {
          setUpdateInfo(result);
        }
      } catch {
        // Silent failure when offline in Desktop mode
      }
    }, 2500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  if (!updateInfo?.available || !updateInfo.version || dismissed) {
    return null;
  }

  const handleInstall = async () => {
    setInstalling(true);
    setError(null);
    setProgress({ downloaded: 0, total: null, percent: 0 });
    try {
      await downloadAndInstallTauriUpdate((p) => setProgress(p));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isFa
            ? 'نصب بروزرسانی با خطا مواجه شد.'
            : 'Failed to install update.',
      );
      setInstalling(false);
    }
  };

  return (
    <div className="mb-6 bg-[#1d1d1f] text-white rounded-[18px] px-5 py-4 border border-[#2a2a2c] shadow-[0_8px_24px_rgba(0,0,0,0.12)]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center shrink-0 mt-0.5">
            <RefreshCw className="w-4 h-4 text-[#2997ff]" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[14px] font-semibold">
                {isFa
                  ? `نسخه جدید برندیار دسکتاپ (${updateInfo.version}) آماده است`
                  : `Brandyar Desktop ${updateInfo.version} is available`}
              </span>
              <span className="text-[11.5px] font-mono text-[#a1a1a6]">
                v{updateInfo.currentVersion} → v{updateInfo.version}
              </span>
            </div>
            {updateInfo.notes && (
              <p className="text-[12.5px] text-[#d2d2d7] line-clamp-2 leading-relaxed">
                {updateInfo.notes}
              </p>
            )}
            {installing && progress && (
              <div className="pt-1.5 space-y-1 max-w-md">
                <div className="h-1.5 w-full bg-white/15 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#2997ff] transition-all duration-200"
                    style={{ width: `${Math.max(4, progress.percent)}%` }}
                  />
                </div>
                <div className="text-[11px] text-[#a1a1a6]">
                  {isFa
                    ? `در حال دانلود و بررسی امضای دیجیتال... ${progress.percent}%`
                    : `Downloading & verifying signature... ${progress.percent}%`}
                </div>
              </div>
            )}
            {error && (
              <div className="text-[12px] text-rose-300 pt-1">{error}</div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
          <button
            type="button"
            disabled={installing}
            onClick={() => void handleInstall()}
            className="inline-flex items-center gap-2 px-4 py-2 text-[12.5px] font-medium bg-[#0071e3] hover:bg-[#0077ed] text-white rounded-full transition-colors disabled:opacity-60"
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
                  ? 'دانلود و نصب آپدیت'
                  : 'Download & Install'}
            </span>
          </button>
          {!installing && (
            <button
              type="button"
              onClick={() => setDismissed(true)}
              aria-label={isFa ? 'بستن' : 'Dismiss'}
              className="p-2 text-[#a1a1a6] hover:text-white rounded-full hover:bg-white/10 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
