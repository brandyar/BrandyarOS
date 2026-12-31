import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  ArrowDownToLine,
  Check,
  CheckCircle2,
  Cloud,
  CloudDownload,
  Copy,
  Crown,
  Database,
  Download,
  ExternalLink,
  HardDrive,
  KeyRound,
  Laptop,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import {
  apiActivateDesktopLicense,
  apiApplyPendingCloudMigration,
  apiCheckDesktopUpdate,
  apiDiscardPendingCloudMigration,
  apiExportCloudMigrationBundle,
  apiExportDesktopBackup,
  apiGetPendingCloudMigration,
  apiGetPublicDesktopDownloads,
  apiGetSystemRuntime,
  apiPullCloudDataToLocal,
  apiRemoveDesktopLicense,
  apiRestoreDesktopBackup,
  apiSetDesktopLan,
  apiSyncDesktopEntitlement,
  apiUpdateDesktopCloudConfig,
  type DesktopDownloadLinks,
  type PendingCloudMigrationInfo,
  type SystemRuntimeInfo,
} from '../lib/api';
import {
  checkTauriUpdate,
  downloadAndInstallTauriUpdate,
  getDesktopInfo,
  isTauriDesktop,
  parseInviteOrHostInput,
  probeLanHostTauri,
  restartDesktopApp,
  setAutoCheckUpdates,
  setDesktopConnectionModeTauri,
  setLanSharing,
  stageCloudMigrationAndSwitchOfflineTauri,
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
  fallbackOnly?: boolean;
}

function extractUpdaterError(err: unknown): string {
  if (typeof err === 'string' && err.trim()) return err.trim();
  if (err instanceof Error && err.message.trim()) return err.message.trim();
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = String((err as { message?: unknown }).message || '').trim();
    if (msg) return msg;
  }
  return '';
}

export function DesktopEditionPanel() {
  const {
    state,
    authToken,
    user,
    publicPlatformConfig,
    updateCurrentUserSubscription,
  } = useWorkspace();
  const isFa = state.config.locale === 'fa';
  const locale = state.config.locale;
  const calendar = state.config.calendar;
  const insideTauri = isTauriDesktop();

  const [runtime, setRuntime] = useState<SystemRuntimeInfo | null>(null);
  const [desktopInfo, setDesktopInfo] = useState<TauriDesktopInfo | null>(null);
  const [downloadLinks, setDownloadLinks] = useState<DesktopDownloadLinks | null>(
    null,
  );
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

  // Offline license (Pro LAN) state
  const [licenseInput, setLicenseInput] = useState('');
  const [activatingLicense, setActivatingLicense] = useState(false);
  const [removingLicense, setRemovingLicense] = useState(false);
  const [licenseError, setLicenseError] = useState<string | null>(null);
  const [licenseSuccess, setLicenseSuccess] = useState<string | null>(null);
  const [copiedMachineId, setCopiedMachineId] = useState(false);

  // Auto-update check state
  const [savingAutoCheck, setSavingAutoCheck] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  // Offline / Online Pro / LAN Client Mode & Cloud Sync state
  const [cloudUrlInput, setCloudUrlInput] = useState('');
  const [savingCloudUrl, setSavingCloudUrl] = useState(false);
  const [lanHostInput, setLanHostInput] = useState('');
  const [showLanClientBox, setShowLanClientBox] = useState(false);
  const [probingLanHost, setProbingLanHost] = useState(false);
  const [lanProbeMsg, setLanProbeMsg] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [switchingMode, setSwitchingMode] = useState<DesktopConnectionMode | null>(
    null,
  );
  const [modeError, setModeError] = useState<string | null>(null);
  const [modeSuccess, setModeSuccess] = useState<string | null>(null);
  const [showSyncForm, setShowSyncForm] = useState(false);
  const [syncPassword, setSyncPassword] = useState('');
  const [syncingSub, setSyncingSub] = useState(false);

  // Offline Switch Confirmation Modal (Pro Online -> Offline + optional Cloud-to-Local Transfer)
  const [offlineConfirmOpen, setOfflineConfirmOpen] = useState(false);
  const [transferCloudData, setTransferCloudData] = useState(true);
  const [migratingOffline, setMigratingOffline] = useState(false);

  // Pending Staged Cloud Migration (on Local Sidecar)
  const [pendingMigration, setPendingMigration] =
    useState<PendingCloudMigrationInfo | null>(null);
  const [applyingMigration, setApplyingMigration] = useState(false);

  // Direct Cloud-to-Local Pull (for Pro users already in Offline mode)
  const [showPullForm, setShowPullForm] = useState(false);
  const [pullPassword, setPullPassword] = useState('');
  const [pullConfirmOverwrite, setPullConfirmOverwrite] = useState(false);
  const [pullingCloud, setPullingCloud] = useState(false);

  // Local Offline Database Backup & Restore
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);
  const [exportingBackup, setExportingBackup] = useState(false);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [backupSuccess, setBackupSuccess] = useState<string | null>(null);
  const [stagedBackup, setStagedBackup] = useState<{
    fileName: string;
    bundle: Record<string, unknown>;
    workspaceName: string;
    exportedAt: string | null;
    totalRecords: number;
    tableCount: number;
  } | null>(null);
  const [restoreConfirmOverwrite, setRestoreConfirmOverwrite] = useState(false);

  const loadPendingMigration = useCallback(async () => {
    if (!authToken) return;
    try {
      const info = await apiGetPendingCloudMigration(authToken);
      setPendingMigration(info);
    } catch {
      setPendingMigration(null);
    }
  }, [authToken]);

  useEffect(() => {
    let active = true;
    let retryTimer: number | null = null;

    const loadRuntime = (attempt = 0) => {
      apiGetSystemRuntime()
        .then((res) => {
          if (!active) return;
          setRuntime(res);
          if (res.cloudServerUrl) {
            setCloudUrlInput((prev) => prev || res.cloudServerUrl || '');
          }
          if (res.isDesktop && res.hasPendingMigration && authToken) {
            void loadPendingMigration();
          }
        })
        .catch(() => {
          if (active && attempt < 3) {
            retryTimer = window.setTimeout(() => {
              loadRuntime(attempt + 1);
            }, 1200);
          }
        });
    };

    loadRuntime(0);

    if (insideTauri) {
      getDesktopInfo()
        .then((info) => {
          if (!active) return;
          setDesktopInfo(info);
          if (info.cloudServerUrl) {
            setCloudUrlInput(info.cloudServerUrl);
          }
          if (info.lanHostUrl) {
            setLanHostInput(info.lanHostUrl);
          }
          if (info.connectionMode === 'lan_client') {
            setShowLanClientBox(true);
          }
        })
        .catch(() => {});
    }

    apiGetPublicDesktopDownloads()
      .then((links) => {
        if (active) setDownloadLinks(links);
      })
      .catch(() => {});

    return () => {
      active = false;
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
      }
    };
  }, [insideTauri, authToken, loadPendingMigration]);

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
        return;
      } catch (err) {
        const nativeError = extractUpdaterError(err);
        // Fallback to local sidecar check when authenticated so users still see available updates
        if (authToken) {
          try {
            const fallback = await apiCheckDesktopUpdate(
              authToken,
              desktopInfo?.version || runtime?.appVersion,
            );
            if (!fallback.offline) {
              if (fallback.updateAvailable) {
                setUpdateState({
                  status: 'available',
                  latestVersion: fallback.latestVersion,
                  notes: fallback.notes,
                  message: nativeError || undefined,
                  fallbackOnly: true,
                });
              } else {
                setUpdateState({
                  status: 'up_to_date',
                  latestVersion: fallback.latestVersion,
                });
              }
              return;
            }
          } catch {
            // Fall through to offline state with native diagnostic detail
          }
        }
        setUpdateState({
          status: 'offline',
          message:
            nativeError ||
            (isFa
              ? 'امکان اتصال به سرور بروزرسانی وجود ندارد.'
              : 'Could not reach update server.'),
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
          extractUpdaterError(err) ||
          (isFa ? 'خطا در بررسی نسخه جدید.' : 'Update check failed.'),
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
          extractUpdaterError(err) ||
          (isFa
            ? 'نصب بروزرسانی با خطا مواجه شد.'
            : 'Update installation failed.'),
      });
      setInstalling(false);
    }
  };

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
      const errMsg = err instanceof Error ? err.message : '';
      const isLicenseBlock =
        nextEnabled &&
        /LAN_LICENSE_REQUIRED|license|لایسنس|Pro LAN|pro_lan|403/i.test(errMsg);
      if (insideTauri && !isLicenseBlock && !nextEnabled) {
        // Only fall back to direct Tauri toggle when safely disabling LAN
        try {
          const cfg = await setLanSharing(false);
          setDesktopInfo((prev) =>
            prev ? { ...prev, lanEnabled: cfg.lanEnabled } : prev,
          );
          setRuntime((prev) =>
            prev ? { ...prev, lanEnabled: cfg.lanEnabled } : prev,
          );
          setRestartNeeded(true);
          setLanSuccess(
            isFa
              ? 'حالت شبکه داخلی غیرفعال شد. لطفاً برای اعمال کامل، برنامه را یک‌بار مجدد راه‌اندازی کنید.'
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

  const refreshRuntime = useCallback(async () => {
    try {
      const res = await apiGetSystemRuntime();
      setRuntime(res);
    } catch {
      // ignore transient error
    }
  }, []);

  const handleActivateLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !licenseInput.trim()) return;
    setActivatingLicense(true);
    setLicenseError(null);
    setLicenseSuccess(null);
    setLanError(null);
    try {
      const res = await apiActivateDesktopLicense(authToken, licenseInput.trim());
      setRuntime((prev) =>
        prev
          ? {
              ...prev,
              maxSeats: res.entitlement.maxSeats,
              desktopEntitlement: res.entitlement,
            }
          : prev,
      );
      setLicenseInput('');
      setLicenseSuccess(
        isFa
          ? `لایسنس آفلاین با موفقیت فعال شد (${res.entitlement.maxSeats.toLocaleString('fa-IR')} کاربر · اشتراک شبکه داخلی آزاد است).`
          : `Offline license activated (${res.entitlement.maxSeats} seats · Office LAN sharing unlocked).`,
      );
      await refreshRuntime();
    } catch (err) {
      setLicenseError(
        err instanceof Error
          ? translateError(locale, err.message)
          : isFa
            ? 'کلید لایسنس نامعتبر است.'
            : 'Invalid offline license key.',
      );
    } finally {
      setActivatingLicense(false);
    }
  };

  const handleRemoveLicense = async () => {
    if (!authToken) return;
    setRemovingLicense(true);
    setLicenseError(null);
    setLicenseSuccess(null);
    try {
      const res = await apiRemoveDesktopLicense(authToken);
      setRuntime((prev) =>
        prev
          ? {
              ...prev,
              maxSeats: res.entitlement.maxSeats,
              desktopEntitlement: res.entitlement,
            }
          : prev,
      );
      setLicenseSuccess(
        isFa
          ? 'کلید لایسنس حذف شد. اطلاعات شما محفوظ است و ظرفیت به حالت قبلی بازگشت.'
          : 'License key removed. Your data remains safe and seat limits reverted.',
      );
      await refreshRuntime();
    } catch (err) {
      setLicenseError(
        err instanceof Error
          ? translateError(locale, err.message)
          : isFa
            ? 'حذف کلید لایسنس با خطا مواجه شد.'
            : 'Failed to remove license key.',
      );
    } finally {
      setRemovingLicense(false);
    }
  };

  const handleCopyMachineId = async (machineId: string) => {
    try {
      await navigator.clipboard.writeText(machineId);
      setCopiedMachineId(true);
      window.setTimeout(() => setCopiedMachineId(false), 2000);
    } catch {
      // ignore clipboard errors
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

  const isLoopbackOrigin =
    typeof window !== 'undefined' &&
    ['127.0.0.1', 'localhost', '::1'].includes(
      window.location.hostname.toLowerCase(),
    );
  const effectiveIsDesktop = Boolean(
    runtime?.isDesktop ?? publicPlatformConfig?.isDesktop,
  );
  const isLanClientActive =
    insideTauri &&
    (desktopInfo?.connectionMode === 'lan_client' ||
      (effectiveIsDesktop && !isLoopbackOrigin));
  const isLocalDesktopSidecar =
    !isLanClientActive &&
    (effectiveIsDesktop ||
      (insideTauri &&
        isLoopbackOrigin &&
        desktopInfo?.connectionMode !== 'online'));
  const currentConnectionMode: DesktopConnectionMode = isLanClientActive
    ? 'lan_client'
    : isLocalDesktopSidecar
      ? 'offline'
      : runtime === null && insideTauri && desktopInfo?.connectionMode === 'offline'
        ? 'offline'
        : 'online';

  const handleProbeLanHost = async () => {
    if (!insideTauri || !lanHostInput.trim()) return;
    const parsedInput = parseInviteOrHostInput(lanHostInput);
    const target = parsedInput.hostOrigin || lanHostInput.trim();
    setProbingLanHost(true);
    setLanProbeMsg(null);
    setModeError(null);
    try {
      const res = await probeLanHostTauri(target);
      setLanHostInput(res.normalizedUrl);
      setLanProbeMsg({
        ok: res.reachable,
        text: res.reachable
          ? isFa
            ? `اتصال به سرور شبکه (${res.normalizedUrl}) با موفقیت تأیید شد.`
            : `LAN host verified at ${res.normalizedUrl}.`
          : isFa
            ? `سیستم میزبان در ${res.normalizedUrl} پاسخ نداد. مطمئن شوید برندیار روی سیستم میزبان باز و شبکه داخلی فعال است.`
            : `Host at ${res.normalizedUrl} did not respond. Verify Brandyar Desktop is running with LAN sharing enabled.`,
      });
    } catch (err) {
      setLanProbeMsg({
        ok: false,
        text:
          err instanceof Error
            ? err.message
            : isFa
              ? 'آدرس واردشده نامعتبر است.'
              : 'Invalid LAN address.',
      });
    } finally {
      setProbingLanHost(false);
    }
  };

  const handleConnectLanClient = async () => {
    if (!insideTauri) return;
    const raw = lanHostInput.trim();
    if (!raw) {
      setModeError(
        isFa
          ? 'لطفاً آدرس IP سیستم میزبان را وارد کنید (مثلاً 192.168.1.42:38420).'
          : 'Please enter the LAN host IP address (e.g. 192.168.1.42:38420).',
      );
      return;
    }
    const parsedInput = parseInviteOrHostInput(raw);
    const target = parsedInput.hostOrigin || raw;
    setSwitchingMode('lan_client');
    setModeError(null);
    setModeSuccess(null);
    setLanProbeMsg(null);
    try {
      const probe = await probeLanHostTauri(target);
      setLanHostInput(probe.normalizedUrl);
      if (!probe.reachable) {
        setLanProbeMsg({
          ok: false,
          text: isFa
            ? `سیستم میزبان در آدرس ${probe.normalizedUrl} در دسترس نیست. لطفاً اتصال شبکه و فعال بودن گزینه شبکه داخلی روی سیستم میزبان را بررسی کنید.`
            : `Host at ${probe.normalizedUrl} is unreachable. Check your office Wi-Fi/LAN and host settings.`,
        });
        setSwitchingMode(null);
        return;
      }
      await setDesktopConnectionModeTauri(
        'lan_client',
        undefined,
        true,
        probe.normalizedUrl,
        parsedInput.initialPath || undefined,
      );
    } catch (err) {
      setModeError(
        err instanceof Error
          ? err.message
          : isFa
            ? 'اتصال به سرور شبکه داخلی ناموفق بود.'
            : 'Failed to connect to LAN host.',
      );
      setSwitchingMode(null);
    }
  };

  const handleSwitchConnectionMode = async (
    targetMode: DesktopConnectionMode,
  ) => {
    setModeError(null);
    setModeSuccess(null);

    if (targetMode === 'lan_client') {
      setShowLanClientBox(true);
      return;
    }

    const canUseOnline = Boolean(user?.subscription?.canUseDesktopOnline);
    if (targetMode === 'online' && !canUseOnline) {
      setModeError(
        isFa
          ? 'حالت آنلاین (سرور ابری) در نسخه دسکتاپ فقط برای کاربران دارای اشتراک پرو یا سازمانی فعال است. می‌توانید از بخش «اشتراک و پرداخت» پلن خود را ارتقا دهید یا اشتراک خود را همگام‌سازی کنید.'
          : 'Online Cloud mode in Desktop requires an active Pro or Enterprise subscription. Upgrade in Billing & Plans or click Sync Subscription.',
      );
      return;
    }

    // Pro user switching from Online Cloud -> Offline Local requires explicit confirmation & offers Cloud-to-Local transfer
    if (targetMode === 'offline' && currentConnectionMode === 'online') {
      setTransferCloudData(true);
      setOfflineConfirmOpen(true);
      return;
    }

    if (targetMode === 'offline' && currentConnectionMode === 'lan_client') {
      if (!insideTauri) return;
      setSwitchingMode('offline');
      try {
        await setDesktopConnectionModeTauri('offline', undefined, true);
      } catch (err) {
        setModeError(
          err instanceof Error
            ? err.message
            : isFa
              ? 'بازگشت به حالت آفلاین محلی ناموفق بود.'
              : 'Failed to switch back to Local Offline mode.',
        );
        setSwitchingMode(null);
      }
      return;
    }

    if (targetMode === 'offline' && currentConnectionMode === 'offline') {
      setModeSuccess(
        isFa
          ? 'هم‌اکنون در حالت آفلاین (دیتابیس محلی) هستید.'
          : 'Offline local mode is already active.',
      );
      return;
    }

    const targetUrl =
      cloudUrlInput.trim() ||
      desktopInfo?.cloudServerUrl ||
      runtime?.cloudServerUrl ||
      'https://my.brandyar.com';

    setSwitchingMode('online');
    try {
      if (authToken && isLocalDesktopSidecar) {
        await apiUpdateDesktopCloudConfig(authToken, {
          cloudServerUrl: targetUrl,
          connectionMode: 'online',
          offlineOptIn: false,
        });
      }

      if (insideTauri) {
        await setDesktopConnectionModeTauri('online', targetUrl, false);
        return;
      }

      window.location.assign(targetUrl);
    } catch (err) {
      setModeError(
        err instanceof Error
          ? translateError(locale, err.message)
          : isFa
            ? 'تغییر حالت اتصال به سرور ابری با خطا مواجه شد.'
            : 'Failed to switch to Online Cloud mode.',
      );
    } finally {
      setSwitchingMode(null);
    }
  };

  const handleConfirmSwitchToOffline = async () => {
    setMigratingOffline(true);
    setModeError(null);
    setModeSuccess(null);

    const targetUrl =
      cloudUrlInput.trim() ||
      desktopInfo?.cloudServerUrl ||
      runtime?.cloudServerUrl ||
      'https://my.brandyar.com';

    try {
      if (transferCloudData && authToken) {
        const bundle = await apiExportCloudMigrationBundle(authToken);
        if (insideTauri) {
          await stageCloudMigrationAndSwitchOfflineTauri(JSON.stringify(bundle));
          return;
        }
        // Fallback outside Tauri: download portable migration JSON file
        const blob = new Blob([JSON.stringify(bundle, null, 2)], {
          type: 'application/json',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `brandyar-cloud-migration-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        setOfflineConfirmOpen(false);
        setModeSuccess(
          isFa
            ? 'بسته انتقال دیتای کلود با موفقیت دانلود شد. در نسخه دسکتاپ آفلاین می‌توانید آن را وارد کنید.'
            : 'Cloud workspace migration bundle downloaded. You can import it inside Desktop Offline mode.',
        );
        return;
      }

      if (insideTauri) {
        await setDesktopConnectionModeTauri('offline', targetUrl, true);
        return;
      }

      setOfflineConfirmOpen(false);
      setModeSuccess(
        isFa
          ? 'برای کار آفلاین، نسخه دسکتاپ برندیار را روی سیستم خود باز کنید.'
          : 'Open Brandyar Desktop on your computer to work offline.',
      );
    } catch (err) {
      setModeError(
        err instanceof Error
          ? translateError(locale, err.message)
          : isFa
            ? 'انتقال به حالت آفلاین با خطا مواجه شد.'
            : 'Failed to switch to Offline mode.',
      );
      setOfflineConfirmOpen(false);
    } finally {
      setMigratingOffline(false);
    }
  };

  const handleApplyPendingMigration = async () => {
    if (!authToken) return;
    setApplyingMigration(true);
    setModeError(null);
    setModeSuccess(null);
    try {
      const res = await apiApplyPendingCloudMigration(authToken);
      setPendingMigration({ hasPending: false });
      setRuntime((prev) =>
        prev ? { ...prev, hasPendingMigration: false } : prev,
      );
      setModeSuccess(
        isFa
          ? `${res.importedRecords.toLocaleString('fa-IR')} رکورد از فضای ابری با موفقیت به دیتابیس محلی منتقل شد. صفحه در حال بروزرسانی است...`
          : `Imported ${res.importedRecords} records from Cloud into your local database. Reloading...`,
      );
      window.setTimeout(() => {
        window.location.reload();
      }, 900);
    } catch (err) {
      setModeError(
        err instanceof Error
          ? translateError(locale, err.message)
          : isFa
            ? 'واردسازی دیتای کلود با خطا مواجه شد.'
            : 'Failed to import Cloud workspace data.',
      );
    } finally {
      setApplyingMigration(false);
    }
  };

  const handleDiscardPendingMigration = async () => {
    if (!authToken) return;
    setApplyingMigration(true);
    try {
      await apiDiscardPendingCloudMigration(authToken);
      setPendingMigration({ hasPending: false });
      setRuntime((prev) =>
        prev ? { ...prev, hasPendingMigration: false } : prev,
      );
    } catch {
      // ignore
    } finally {
      setApplyingMigration(false);
    }
  };

  const handlePullCloudData = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !pullPassword || !pullConfirmOverwrite) return;
    setPullingCloud(true);
    setModeError(null);
    setModeSuccess(null);
    try {
      const res = await apiPullCloudDataToLocal(authToken, {
        password: pullPassword,
        cloudServerUrl: cloudUrlInput.trim() || undefined,
      });
      setPullPassword('');
      setPullConfirmOverwrite(false);
      setShowPullForm(false);
      setModeSuccess(
        isFa
          ? `${res.importedRecords.toLocaleString('fa-IR')} رکورد جدید از سرور ابری دریافت و در دیتابیس محلی ذخیره شد. در حال بارگذاری مجدد...`
          : `Pulled ${res.importedRecords} records from Cloud into local database. Reloading...`,
      );
      window.setTimeout(() => {
        window.location.reload();
      }, 900);
    } catch (err) {
      setModeError(
        err instanceof Error
          ? translateError(locale, err.message)
          : isFa
            ? 'دریافت دیتا از سرور ابری ناموفق بود.'
            : 'Failed to pull data from Cloud server.',
      );
    } finally {
      setPullingCloud(false);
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

  const handleExportLocalBackup = async () => {
    if (!authToken) return;
    setExportingBackup(true);
    setBackupError(null);
    setBackupSuccess(null);
    try {
      const res = await apiExportDesktopBackup(authToken);
      const blob = new Blob([JSON.stringify(res.bundle, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename || `brandyar-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setBackupSuccess(
        isFa
          ? `فایل پشتیبان با موفقیت ذخیره شد (${res.totalRecords.toLocaleString('fa-IR')} رکورد).`
          : `Backup file downloaded (${res.totalRecords.toLocaleString('en-US')} records).`,
      );
    } catch (err) {
      setBackupError(
        err instanceof Error
          ? translateError(locale, err.message)
          : isFa
            ? 'تهیه فایل پشتیبان با خطا مواجه شد.'
            : 'Failed to export local backup.',
      );
    } finally {
      setExportingBackup(false);
    }
  };

  const handleSelectBackupFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBackupError(null);
    setBackupSuccess(null);
    setStagedBackup(null);
    setRestoreConfirmOverwrite(false);

    if (file.size > 15 * 1024 * 1024) {
      setBackupError(
        isFa
          ? 'حجم فایل پشتیبان بیش از حد مجاز (۱۵ مگابایت) است.'
          : 'Backup file exceeds the 15 MB size limit.',
      );
      return;
    }

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        parsed.schemaVersion !== 'brandyar-cloud-migration-v1' ||
        !parsed.tables ||
        typeof parsed.tables !== 'object' ||
        Array.isArray(parsed.tables)
      ) {
        setBackupError(
          isFa
            ? 'ساختار فایل انتخاب‌شده معتبر نیست. لطفاً فایل بکاپ JSON ساخته‌شده توسط برندیار را انتخاب کنید.'
            : 'Invalid backup file format. Please choose a valid Brandyar JSON backup file.',
        );
        return;
      }

      const tablesObj = parsed.tables as Record<string, unknown>;
      let totalRecords = 0;
      let tableCount = 0;
      for (const rows of Object.values(tablesObj)) {
        if (Array.isArray(rows) && rows.length > 0) {
          totalRecords += rows.length;
          tableCount += 1;
        }
      }

      const meta =
        parsed.workspaceMeta && typeof parsed.workspaceMeta === 'object'
          ? (parsed.workspaceMeta as Record<string, unknown>)
          : null;
      const workspaceName =
        (isFa
          ? String(meta?.nameFa || meta?.nameEn || '')
          : String(meta?.nameEn || meta?.nameFa || '')
        ).trim() || (isFa ? 'فضای کاری برندیار' : 'Brandyar Workspace');

      setStagedBackup({
        fileName: file.name,
        bundle: parsed,
        workspaceName,
        exportedAt:
          typeof parsed.exportedAt === 'string' ? parsed.exportedAt : null,
        totalRecords,
        tableCount,
      });
    } catch {
      setBackupError(
        isFa
          ? 'خواندن فایل JSON ممکن نشد. مطمئن شوید فایل سالم و بدون خطا است.'
          : 'Could not read JSON file. Please verify the backup file is not corrupted.',
      );
    }
  };

  const handleConfirmRestoreBackup = async () => {
    if (!authToken || !stagedBackup || !restoreConfirmOverwrite) return;
    setRestoringBackup(true);
    setBackupError(null);
    setBackupSuccess(null);
    try {
      const res = await apiRestoreDesktopBackup(
        authToken,
        stagedBackup.bundle,
        true,
      );
      setStagedBackup(null);
      setRestoreConfirmOverwrite(false);
      setBackupSuccess(
        isFa
          ? `بازیابی دیتابیس با موفقیت انجام شد (${res.importedRecords.toLocaleString('fa-IR')} رکورد). صفحه در حال بارگذاری مجدد است...`
          : `Database restored successfully (${res.importedRecords.toLocaleString('en-US')} records). Reloading...`,
      );
      window.setTimeout(() => {
        window.location.reload();
      }, 900);
    } catch (err) {
      setBackupError(
        err instanceof Error
          ? translateError(locale, err.message)
          : isFa
            ? 'بازیابی دیتابیس از فایل پشتیبان ناموفق بود.'
            : 'Failed to restore local backup.',
      );
    } finally {
      setRestoringBackup(false);
    }
  };

  const showDesktopControls = Boolean(isLocalDesktopSidecar || insideTauri);
  const currentVersion = desktopInfo?.version || runtime?.appVersion || '1.0.14';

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
        ? 'PostgreSQL سرور ابری (آنلاین)'
        : 'Cloud PostgreSQL Server (Online)';

  const editionLabel = isLanClientActive
    ? isFa
      ? `نسخه دسکتاپ (کلاینت شبکه داخلی · ${typeof window !== 'undefined' ? window.location.host : ''})`
      : `Desktop Edition (LAN Client · ${typeof window !== 'undefined' ? window.location.host : ''})`
    : isLocalDesktopSidecar
      ? isFa
        ? 'نسخه دسکتاپ (حالت آفلاین · میزبان محلی)'
        : 'Desktop Edition (Offline Local Host)'
      : insideTauri
        ? isFa
          ? 'نسخه دسکتاپ (حالت آنلاین ابری · پیش‌فرض پرو)'
          : 'Desktop Edition (Online Cloud Mode · Pro Default)'
        : runtime?.edition === 'cloud'
          ? isFa
            ? 'نسخه ابری (Cloud Online)'
            : 'Cloud Edition'
          : isFa
            ? 'نسخه سرور اختصاصی (Self-Hosted)'
            : 'Self-Hosted Server';

  const desktopEntitlement = runtime?.desktopEntitlement ?? null;
  const lanEnabled = runtime?.lanEnabled ?? desktopInfo?.lanEnabled ?? false;
  const maxSeats =
    desktopEntitlement?.maxSeats ??
    runtime?.maxSeats ??
    desktopInfo?.maxSeats ??
    1;
  const lanAllowed = desktopEntitlement
    ? desktopEntitlement.lanAllowed
    : maxSeats > 1;
  const lanToggleLocked = !lanAllowed && !lanEnabled;

  return (
    <>
      <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] divide-y divide-[#f5f5f7] max-w-3xl dark:bg-[#1c1c1e] dark:border-[#38383a]/60 dark:divide-[#2c2c2e]">
        {/* Runtime & Version Header */}
        <div className="p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#f5f5f7] flex items-center justify-center shrink-0 dark:bg-[#2c2c2e]">
                <Laptop className="w-5 h-5 text-[#1d1d1f] dark:text-[#f5f5f7]" />
              </div>
              <div>
                <div className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {isFa ? 'نسخه برنامه و بروزرسانی خودکار' : 'App Edition & Auto-Updates'}
                </div>
                <div className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                  {editionLabel} · <span className="font-mono">v{currentVersion}</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={updateState.status === 'checking' || installing}
              onClick={() => void handleCheckUpdate()}
              className="inline-flex items-center gap-2 px-4 py-2 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-[#86868b] disabled:opacity-60 shrink-0 self-start dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a] dark:hover:border-[#636366]"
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
            <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-[12px] bg-[#f5f5f7]/70 text-[#424245] dark:bg-[#2c2c2e]/70 dark:text-[#d1d1d6]">
              <Database className="w-4 h-4 text-[#6e6e73] shrink-0 dark:text-[#a1a1a6]" />
              <span className="truncate">{dbLabel}</span>
            </div>
            {isLocalDesktopSidecar && (
              <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-[12px] bg-[#f5f5f7]/70 text-[#424245] dark:bg-[#2c2c2e]/70 dark:text-[#d1d1d6]">
                <Users className="w-4 h-4 text-[#6e6e73] shrink-0 dark:text-[#a1a1a6]" />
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
            <div className="p-3.5 rounded-[14px] bg-emerald-50 border border-emerald-200 text-emerald-800 text-[12.5px] flex items-center gap-2 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300">
              <Check className="w-4 h-4 shrink-0" />
              <span>
                {isFa
                  ? `برنامه شما کاملاً به‌روز است (نسخه ${updateState.latestVersion || currentVersion}).`
                  : `Your app is up to date (v${updateState.latestVersion || currentVersion}).`}
              </span>
            </div>
          )}

          {updateState.status === 'available' && (
            <div className="p-4 rounded-[14px] bg-[#f5f5f7] border border-[#d2d2d7] space-y-3 dark:bg-[#2c2c2e] dark:border-[#38383a]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-[13.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {isFa
                      ? `نسخه جدید v${updateState.latestVersion} منتشر شده است`
                      : `Version v${updateState.latestVersion} is available`}
                  </div>
                  {updateState.notes && (
                    <p className="text-[12.5px] text-[#424245] mt-1 leading-relaxed dark:text-[#d1d1d6]">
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
                  <div className="h-1.5 w-full bg-[#d2d2d7] dark:bg-[#38383a] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#0071e3] transition-all duration-200"
                      style={{ width: `${Math.max(4, progress.percent)}%` }}
                    />
                  </div>
                  <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    {isFa
                      ? `در حال دانلود و تأیید امضای دیجیتال: ${progress.percent}%`
                      : `Downloading & verifying signature: ${progress.percent}%`}
                  </div>
                </div>
              )}
              {updateState.fallbackOnly && updateState.latestVersion && (
                <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[12px] text-amber-900 bg-amber-50 border border-amber-200 rounded-[12px] px-3 py-2 dark:text-amber-300 dark:bg-amber-500/15 dark:border-amber-500/30">
                  <span>
                    {isFa
                      ? 'نسخه جدید شناسایی شد. در صورت بروز خطا در نصب خودکار، می‌توانید فایل نصبی را مستقیم دانلود کنید.'
                      : 'Update detected via fallback check. If automatic install fails, download directly.'}
                  </span>
                  <a
                    href={`https://dl.brandyar.com/${updateState.latestVersion}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-[#0071e3] hover:underline shrink-0 dark:text-[#2997ff]"
                  >
                    <span>{isFa ? 'دانلود مستقیم' : 'Direct Download'}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}
            </div>
          )}

          {(updateState.status === 'offline' || updateState.status === 'error') && (
            <div className="p-3.5 rounded-[14px] bg-amber-50 border border-amber-200 text-amber-900 text-[12.5px] space-y-1.5 dark:bg-amber-500/15 dark:border-amber-500/30 dark:text-amber-300">
              <div>
                {updateState.status === 'error'
                  ? isFa
                    ? 'بررسی یا نصب بروزرسانی با خطا مواجه شد.'
                    : 'Update check or installation failed.'
                  : isFa
                    ? 'امکان اتصال به سرور بروزرسانی وجود ندارد. در حالت آفلاین مشکلی برای کار با برنامه پیش نمی‌آید.'
                    : 'Unable to reach update server. Offline operation is unaffected.'}
              </div>
              {updateState.message && (
                <div className="font-mono text-[11px] text-amber-800/85 dir-ltr break-all">
                  {updateState.message}
                </div>
              )}
            </div>
          )}

          {insideTauri && desktopInfo && (
            <div className="pt-2 flex items-center justify-between gap-4">
              <div>
                <div className="text-[13.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {isFa
                    ? 'بررسی خودکار آپدیت هنگام اجرا'
                    : 'Check for updates automatically on launch'}
                </div>
                <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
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
                    ? 'bg-[#1d1d1f] text-white dark:bg-[#f5f5f7] dark:text-[#1d1d1f]'
                    : 'bg-[#f5f5f7] text-[#6e6e73] border border-[#d2d2d7] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:border-[#38383a]'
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

        {/* Desktop Offline / Online Cloud Mode Switch (Pro Cloud-First Default) */}
        {(showDesktopControls || canUseOnline) && (
          <div className="p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#f5f5f7] flex items-center justify-center shrink-0 dark:bg-[#2c2c2e]">
                  <Cloud className="w-5 h-5 text-[#0071e3] dark:text-[#2997ff]" />
                </div>
                <div>
                  <div className="text-[15px] font-semibold text-[#1d1d1f] flex flex-wrap items-center gap-2 dark:text-[#f5f5f7]">
                    <span>
                      {isFa
                        ? 'حالت ذخیره‌سازی و اتصال (کلود آنلاین / آفلاین محلی)'
                        : 'Storage & Connection Mode (Cloud Online / Local Offline)'}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 text-[11px] font-semibold rounded-full ${
                        canUseOnline
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30'
                          : 'bg-[#f5f5f7] text-[#6e6e73] border border-[#d2d2d7] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:border-[#38383a]'
                      }`}
                    >
                      {planLabel}
                    </span>
                  </div>
                  <div className="text-[12.5px] text-[#6e6e73] mt-0.5 leading-relaxed dark:text-[#a1a1a6]">
                    {canUseOnline
                      ? isFa
                        ? 'اشتراک پرو برای شما فعال است. برنامه در حالت انتخابی شما (آفلاین/شبکه داخلی یا کلود آنلاین) باقی می‌ماند و هر زمان بخواهید می‌توانید بین آن‌ها جابه‌جا شوید.'
                        : 'Your Pro subscription is active. Desktop stays in your selected mode (Local/LAN or Online Cloud) and you can switch anytime.'
                      : isFa
                        ? 'در طرح رایگان می‌توانید به‌صورت آفلاین و روی شبکه دفتر کار کنید. با ارتقا به اشتراک پرو، اتصال به سرور ابری نیز فعال می‌شود.'
                        : 'On the Free plan you work locally offline and on your office LAN. Upgrading to Pro also unlocks Online Cloud mode.'}
                  </div>
                  {subscription?.expiresAt && (
                    <div className="text-[11.5px] text-[#6e6e73] mt-1 dark:text-[#a1a1a6]">
                      {isFa ? 'اعتبار اشتراک تا: ' : 'Subscription valid until: '}
                      <span className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {formatDate(subscription.expiresAt, calendar, locale)}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Pro user manually in Offline Mode notice */}
            {isLocalDesktopSidecar && canUseOnline && (
              <div className="p-4 rounded-[14px] bg-[#0071e3]/8 border border-[#0071e3]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-[12.5px] text-[#1d1d1f] leading-relaxed dark:text-[#f5f5f7]">
                  <span className="font-semibold">
                    {isFa
                      ? 'دسترسی به کلود آنلاین پرو فعال است.'
                      : 'Online Cloud access is unlocked.'}
                  </span>{' '}
                  {isFa
                    ? 'در حال حاضر روی سرور محلی هستید و اطلاعات روی همین سیستم ذخیره می‌شود.'
                    : 'You are currently working on your local server; edits remain on this computer.'}
                </div>
                <button
                  type="button"
                  disabled={switchingMode !== null}
                  onClick={() => void handleSwitchConnectionMode('online')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-[12px] font-medium bg-[#0071e3] text-white rounded-full hover:bg-[#0077ed] shrink-0 self-start"
                >
                  <Cloud className="w-3.5 h-3.5" />
                  <span>
                    {isFa ? 'بازگشت به کلود آنلاین' : 'Return to Online Cloud'}
                  </span>
                </button>
              </div>
            )}

            {/* Pending Staged Cloud Migration Banner inside Panel */}
            {isLocalDesktopSidecar && pendingMigration?.hasPending && (
              <div className="p-4 rounded-[16px] bg-emerald-50 border border-emerald-200 space-y-3 dark:bg-emerald-500/15 dark:border-emerald-500/30">
                <div className="flex items-start gap-2.5">
                  <CloudDownload className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5 dark:text-emerald-400" />
                  <div className="text-[12.5px] text-emerald-950 leading-relaxed dark:text-emerald-300">
                    <div className="font-semibold">
                      {isFa
                        ? 'بسته اطلاعات ابری شما آماده انتقال به دیتابیس محلی است'
                        : 'Your Cloud workspace data is ready to import locally'}
                    </div>
                    <div className="mt-0.5 text-emerald-800 dark:text-emerald-300">
                      {isFa
                        ? `فضای کاری «${pendingMigration.workspaceNameFa || pendingMigration.workspaceNameEn || ''}» شامل ${(pendingMigration.totalRecords ?? 0).toLocaleString('fa-IR')} رکورد.`
                        : `Workspace "${pendingMigration.workspaceNameEn || pendingMigration.workspaceNameFa || ''}" (${pendingMigration.totalRecords ?? 0} records).`}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={applyingMigration}
                    onClick={() => void handleApplyPendingMigration()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-[12px] font-medium bg-emerald-700 text-white rounded-full hover:bg-emerald-800 disabled:opacity-60"
                  >
                    {applyingMigration ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isFa
                        ? 'وارد کردن دیتای کلود به دیتابیس محلی'
                        : 'Import Cloud Data Now'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={applyingMigration}
                    onClick={() => void handleDiscardPendingMigration()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[12px] font-medium text-emerald-900 bg-white border border-emerald-300 rounded-full hover:bg-emerald-100/50 dark:text-emerald-300 dark:bg-[#1c1c1e] dark:border-emerald-500/30 dark:hover:bg-emerald-500/25"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isFa ? 'انصراف و حذف بسته' : 'Discard'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Three Mode Cards: Online Cloud / Offline Local Host / Office LAN Client */}
            <div
              className={`grid grid-cols-1 gap-3 ${insideTauri ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}
            >
              <button
                type="button"
                disabled={switchingMode !== null}
                onClick={() => void handleSwitchConnectionMode('online')}
                className={`text-start p-4 rounded-[14px] border transition-all ${
                  currentConnectionMode === 'online'
                    ? 'bg-[#0071e3] text-white border-[#0071e3]'
                    : canUseOnline
                      ? 'bg-[#f5f5f7]/60 text-[#1d1d1f] border-[#d2d2d7] hover:border-[#0071e3] dark:bg-[#2c2c2e]/60 dark:text-[#f5f5f7] dark:border-[#38383a]'
                      : 'bg-[#f5f5f7]/40 text-[#6e6e73] border-[#d2d2d7]/70 dark:bg-[#2c2c2e]/40 dark:text-[#a1a1a6] dark:border-[#38383a]/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-[13px]">
                    {canUseOnline ? (
                      <Crown className="w-4 h-4 text-amber-400 shrink-0" />
                    ) : (
                      <Lock className="w-4 h-4 shrink-0" />
                    )}
                    <span>
                      {isFa ? 'کلود آنلاین (پرو)' : 'Online Cloud (Pro)'}
                    </span>
                  </div>
                  {currentConnectionMode === 'online' && (
                    <Check className="w-4 h-4 text-white shrink-0" />
                  )}
                  {switchingMode === 'online' && (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  )}
                </div>
                <p
                  className={`text-[11.5px] mt-1.5 leading-relaxed ${
                    currentConnectionMode === 'online'
                      ? 'text-white/85'
                      : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                  }`}
                >
                  {canUseOnline
                    ? isFa
                      ? 'سرور ابری آنی، همگام‌سازی تیمی و وب‌سایت.'
                      : 'Real-time cloud sync across devices & storefront.'
                    : isFa
                      ? 'نیازمند اشتراک فعال پرو یا سازمانی.'
                      : 'Requires an active Pro or Enterprise plan.'}
                </p>
              </button>

              <button
                type="button"
                disabled={switchingMode !== null}
                onClick={() => void handleSwitchConnectionMode('offline')}
                className={`text-start p-4 rounded-[14px] border transition-all ${
                  currentConnectionMode === 'offline'
                    ? 'bg-[#1d1d1f] text-white border-[#1d1d1f] dark:bg-[#f5f5f7] dark:text-[#1d1d1f] dark:border-[#f5f5f7]'
                    : 'bg-[#f5f5f7]/60 text-[#1d1d1f] border-[#d2d2d7] hover:border-[#86868b] dark:bg-[#2c2c2e]/60 dark:text-[#f5f5f7] dark:border-[#38383a] dark:hover:border-[#636366]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-[13px]">
                    <HardDrive className="w-4 h-4 shrink-0" />
                    <span>
                      {isFa ? 'آفلاین محلی (میزبان)' : 'Offline (Local Host)'}
                    </span>
                  </div>
                  {currentConnectionMode === 'offline' && (
                    <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  )}
                  {switchingMode === 'offline' && (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  )}
                </div>
                <p
                  className={`text-[11.5px] mt-1.5 leading-relaxed ${
                    currentConnectionMode === 'offline'
                      ? 'text-[#a1a1a6] dark:text-[#8e8e93]'
                      : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                  }`}
                >
                  {isFa
                    ? 'دیتابیس محلی روی همین سیستم و قابلیت اشتراک روی شبکه دفتر.'
                    : 'Local PGlite DB on this computer, optional office LAN host.'}
                </p>
              </button>

              {insideTauri && (
                <button
                  type="button"
                  disabled={switchingMode !== null}
                  onClick={() => void handleSwitchConnectionMode('lan_client')}
                  className={`text-start p-4 rounded-[14px] border transition-all ${
                    currentConnectionMode === 'lan_client'
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-[#f5f5f7]/60 text-[#1d1d1f] border-[#d2d2d7] hover:border-emerald-600 dark:bg-[#2c2c2e]/60 dark:text-[#f5f5f7] dark:border-[#38383a]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold text-[13px]">
                      <Wifi className="w-4 h-4 shrink-0" />
                      <span>
                        {isFa ? 'کلاینت شبکه دفتر (LAN)' : 'Office LAN Client'}
                      </span>
                    </div>
                    {currentConnectionMode === 'lan_client' && (
                      <Check className="w-4 h-4 text-white shrink-0" />
                    )}
                    {switchingMode === 'lan_client' && (
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    )}
                  </div>
                  <p
                    className={`text-[11.5px] mt-1.5 leading-relaxed ${
                      currentConnectionMode === 'lan_client'
                        ? 'text-white/85'
                        : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                    }`}
                  >
                    {isFa
                      ? 'اتصال مستقیم این اپلیکیشن به کامپیوتر میزبان دفتر بدون نیاز به مرورگر.'
                      : 'Connect this desktop app directly to your office host PC without a browser.'}
                  </p>
                </button>
              )}
            </div>

            {/* Office LAN Client Host Address Form */}
            {insideTauri && (showLanClientBox || isLanClientActive) && (
              <div className="p-4 rounded-[14px] bg-emerald-50/60 border border-emerald-200/80 space-y-3 dark:bg-emerald-500/15 dark:border-emerald-500/30">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[12.5px] font-semibold text-emerald-950 flex items-center gap-1.5 dark:text-emerald-300">
                    <Wifi className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                    <span>
                      {isLanClientActive
                        ? isFa
                          ? 'متصل به کامپیوتر میزبان شبکه داخلی'
                          : 'Connected to Office LAN Host'
                        : isFa
                          ? 'اتصال به کامپیوتر میزبان در شبکه داخلی'
                          : 'Connect to an Office LAN Host Computer'}
                    </span>
                  </div>
                  {!isLanClientActive && (
                    <button
                      type="button"
                      onClick={() => setShowLanClientBox(false)}
                      className="text-[11.5px] text-emerald-800 hover:underline dark:text-emerald-300"
                    >
                      {isFa ? 'بستن' : 'Close'}
                    </button>
                  )}
                </div>

                <p className="text-[12px] text-emerald-900/80 leading-relaxed">
                  {isFa
                    ? 'آدرس شبکه داخلی نمایش‌داده‌شده روی سیستم میزبان (مثلاً 192.168.1.42:38420) را وارد کنید. در حالت کلاینت، دیتابیس محلی بی‌مورد روی این سیستم اجرا نمی‌شود و مستقیم به میزبان وصل می‌شوید.'
                    : 'Enter the LAN URL shown on the host computer (e.g. 192.168.1.42:38420). In LAN Client mode, this app skips spawning a local database and connects directly to the host.'}
                </p>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    dir="ltr"
                    value={lanHostInput}
                    onChange={(e) => {
                      setLanHostInput(e.target.value);
                      setLanProbeMsg(null);
                    }}
                    placeholder="http://192.168.1.42:38420"
                    className="flex-1 px-3.5 py-2 text-[12.5px] font-mono bg-white border border-emerald-300 rounded-full focus:outline-none focus:border-emerald-700 dark:bg-[#1c1c1e] dark:border-emerald-500/30"
                  />
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={probingLanHost || switchingMode !== null || !lanHostInput.trim()}
                      onClick={() => void handleProbeLanHost()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[12px] font-medium bg-white text-emerald-900 border border-emerald-300 rounded-full hover:bg-emerald-50 disabled:opacity-50 dark:bg-[#1c1c1e] dark:text-emerald-300 dark:border-emerald-500/30 dark:hover:bg-emerald-500/15"
                    >
                      {probingLanHost && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      )}
                      <span>{isFa ? 'تست اتصال' : 'Test Host'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={switchingMode !== null || probingLanHost || !lanHostInput.trim()}
                      onClick={() => void handleConnectLanClient()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-[12px] font-medium bg-emerald-700 hover:bg-emerald-800 text-white rounded-full disabled:opacity-50"
                    >
                      {switchingMode === 'lan_client' && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      )}
                      <span>
                        {isLanClientActive
                          ? isFa
                            ? 'اتصال به آدرس جدید'
                            : 'Reconnect Host'
                          : isFa
                            ? 'اتصال به سرور شبکه'
                            : 'Connect to LAN Host'}
                      </span>
                    </button>
                  </div>
                </div>

                {lanProbeMsg && (
                  <div
                    className={`p-2.5 rounded-[12px] text-[12px] flex items-start gap-2 ${
                      lanProbeMsg.ok
                        ? 'bg-emerald-100/80 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-300'
                        : 'bg-rose-50 border border-rose-200 text-rose-800 dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-300'
                    }`}
                  >
                    {lanProbeMsg.ok ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700 dark:text-emerald-400" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                    )}
                    <span>{lanProbeMsg.text}</span>
                  </div>
                )}
              </div>
            )}

            {/* Central Cloud Server URL + Sync Entitlement + Pull Cloud Data (Local Sidecar) */}
            {isLocalDesktopSidecar && (
              <div className="p-4 rounded-[14px] bg-[#f5f5f7]/70 border border-[#d2d2d7]/60 space-y-3 dark:bg-[#2c2c2e]/70 dark:border-[#38383a]/60">
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <label className="text-[12px] font-medium text-[#424245] shrink-0 dark:text-[#d1d1d6]">
                    {isFa ? 'آدرس سرور مرکزی:' : 'Central Server URL:'}
                  </label>
                  <div className="flex-1 flex items-center gap-2">
                    <input
                      type="url"
                      dir="ltr"
                      value={cloudUrlInput}
                      onChange={(e) => setCloudUrlInput(e.target.value)}
                      placeholder="https://my.brandyar.com"
                      className="flex-1 px-3.5 py-1.5 text-[12.5px] font-mono bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                    />
                    <button
                      type="button"
                      disabled={savingCloudUrl}
                      onClick={() => void handleSaveCloudUrl()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-medium bg-white text-[#1d1d1f] border border-[#d2d2d7] rounded-full hover:border-[#86868b] disabled:opacity-60 shrink-0 dark:bg-[#1c1c1e] dark:text-[#f5f5f7] dark:border-[#38383a] dark:hover:border-[#636366]"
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

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#d2d2d7]/50 dark:border-[#38383a]/50">
                  <span className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    {isFa
                      ? 'اگر اشتراک شما ارتقا یافته، وضعیت را با سرور همگام‌سازی کنید:'
                      : 'Upgraded to Pro? Refresh your entitlement from the central server:'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowSyncForm((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-3 py-1 text-[12px] font-medium text-[#0071e3] hover:underline dark:text-[#2997ff]"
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
                      className="flex-1 px-3.5 py-1.5 text-[12.5px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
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

                {/* Direct Cloud -> Local Pull for Pro users already on Local Sidecar */}
                {canUseOnline && (
                  <div className="pt-2 border-t border-[#d2d2d7]/50 space-y-2.5 dark:border-[#38383a]/50">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        {isFa
                          ? 'دریافت آخرین نسخه اطلاعات فضای کاری از سرور ابری به دیتابیس محلی:'
                          : 'Pull the latest snapshot of your Cloud workspace into local storage:'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowPullForm((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 px-3 py-1 text-[12px] font-medium text-[#1d1d1f] hover:underline dark:text-[#f5f5f7]"
                      >
                        <CloudDownload className="w-3.5 h-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                        <span>
                          {isFa ? 'دریافت دیتا از کلود' : 'Pull Data from Cloud'}
                        </span>
                      </button>
                    </div>

                    {showPullForm && (
                      <form onSubmit={handlePullCloudData} className="space-y-2.5 pt-1">
                        <input
                          type="password"
                          required
                          value={pullPassword}
                          onChange={(e) => setPullPassword(e.target.value)}
                          placeholder={
                            isFa
                              ? 'رمز عبور حساب ابری شما برای احراز هویت'
                              : 'Your Cloud account password to authorize transfer'
                          }
                          className="w-full px-3.5 py-2 text-[12.5px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                        />
                        <label className="flex items-start gap-2 text-[12px] text-[#424245] cursor-pointer dark:text-[#d1d1d6]">
                          <input
                            type="checkbox"
                            checked={pullConfirmOverwrite}
                            onChange={(e) =>
                              setPullConfirmOverwrite(e.target.checked)
                            }
                            className="mt-0.5 rounded border-[#d2d2d7] dark:border-[#38383a]"
                          />
                          <span>
                            {isFa
                              ? 'تأیید می‌کنم که اطلاعات فعلی دیتابیس محلی با آخرین نسخه کلود جایگزین شود.'
                              : 'I confirm replacing my current local workspace data with the latest Cloud snapshot.'}
                          </span>
                        </label>
                        <button
                          type="submit"
                          disabled={pullingCloud || !pullConfirmOverwrite}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-[12px] font-medium bg-[#1d1d1f] text-white rounded-full hover:bg-[#333336] disabled:opacity-50 dark:bg-[#f5f5f7] dark:text-[#1d1d1f] dark:hover:bg-white"
                        >
                          {pullingCloud ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CloudDownload className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {isFa
                              ? 'شروع انتقال از کلود به دیتابیس محلی'
                              : 'Transfer Cloud Data to Local DB'}
                          </span>
                        </button>
                      </form>
                    )}
                  </div>
                )}
              </div>
            )}

            {modeError && (
              <div className="p-3.5 rounded-[14px] bg-rose-50 border border-rose-200 text-rose-800 text-[12.5px] flex items-start gap-2 dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{modeError}</span>
              </div>
            )}

            {modeSuccess && (
              <div className="p-3.5 rounded-[14px] bg-emerald-50 border border-emerald-200 text-emerald-800 text-[12.5px] flex items-start gap-2 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300">
                <Check className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{modeSuccess}</span>
              </div>
            )}
          </div>
        )}

        {/* Offline Desktop License & Machine ID (Pro LAN) */}
        {isLocalDesktopSidecar && isLoopbackOrigin && desktopEntitlement && (
          <div className="p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#f5f5f7] flex items-center justify-center shrink-0 dark:bg-[#2c2c2e]">
                  <KeyRound className="w-5 h-5 text-[#1d1d1f] dark:text-[#f5f5f7]" />
                </div>
                <div>
                  <div className="text-[15px] font-semibold text-[#1d1d1f] flex flex-wrap items-center gap-2 dark:text-[#f5f5f7]">
                    <span>
                      {isFa
                        ? 'لایسنس آفلاین و اشتراک شبکه داخلی (شبکه)'
                        : 'Offline License & Office LAN (LAN)'}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 text-[11px] font-semibold rounded-full ${
                        desktopEntitlement.licenseStatus === 'active'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30'
                          : desktopEntitlement.licenseStatus === 'grace'
                            ? 'bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
                            : desktopEntitlement.isGrandfathered
                              ? 'bg-[#0071e3]/10 text-[#0071e3] border border-[#0071e3]/20 dark:text-[#2997ff]'
                              : desktopEntitlement.licenseStatus === 'expired' ||
                                  desktopEntitlement.licenseStatus === 'invalid'
                                ? 'bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-500/15 dark:text-rose-400 dark:border-rose-500/30'
                                : 'bg-[#f5f5f7] text-[#6e6e73] border border-[#d2d2d7] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:border-[#38383a]'
                      }`}
                    >
                      {desktopEntitlement.licenseStatus === 'active'
                        ? desktopEntitlement.isPerpetual
                          ? isFa
                            ? `لایسنس دائمی فعال (${desktopEntitlement.maxSeats} کاربر)`
                            : `Perpetual Active (${desktopEntitlement.maxSeats} seats)`
                          : isFa
                            ? `لایسنس فعال (${desktopEntitlement.maxSeats} کاربر)`
                            : `Active (${desktopEntitlement.maxSeats} seats)`
                        : desktopEntitlement.licenseStatus === 'grace'
                          ? isFa
                            ? `دوره تنفس (${desktopEntitlement.graceDaysRemaining ?? 0} روز باقی‌مانده)`
                            : `Grace Period (${desktopEntitlement.graceDaysRemaining ?? 0}d left)`
                          : desktopEntitlement.isGrandfathered
                            ? isFa
                              ? `حفظ‌شده برای نصب قبلی (${desktopEntitlement.maxSeats} کاربر)`
                              : `Grandfathered (${desktopEntitlement.maxSeats} seats)`
                            : desktopEntitlement.licenseStatus === 'expired'
                              ? isFa
                                ? 'منقضی شده (اطلاعات محفوظ)'
                                : 'Expired (Data Safe)'
                              : desktopEntitlement.licenseStatus === 'invalid'
                                ? isFa
                                  ? 'کلید نامعتبر'
                                  : 'Invalid Key'
                                : isFa
                                  ? 'انفرادی (۱ کاربر)'
                                  : 'Start (1 seat)'}
                    </span>
                  </div>
                  <div className="text-[12.5px] text-[#6e6e73] mt-0.5 leading-relaxed dark:text-[#a1a1a6]">
                    {desktopEntitlement.licenseStatus === 'active' &&
                    desktopEntitlement.isPerpetual
                      ? desktopEntitlement.maintenanceStatus === 'active' &&
                        desktopEntitlement.updatesUntil
                        ? isFa
                          ? `مالکیت دائمی روی شبکه داخلی دفتر فعال است (هرگز قفل نمی‌شود) · آپدیت و پشتیبانی رایگان تا ${formatDate(desktopEntitlement.updatesUntil, calendar, locale)}.`
                          : `Perpetual Office LAN license active (never locks out) · Free updates & support until ${formatDate(desktopEntitlement.updatesUntil, calendar, locale)}.`
                        : desktopEntitlement.maintenanceStatus === 'grace'
                          ? isFa
                            ? `مالکیت دائمی شما کاملاً فعال است و نرم‌افزار قفل نمی‌شود. مهلت آپدیت و پشتیبانی رایگان به پایان رسیده (${desktopEntitlement.graceDaysRemaining ?? 0} روز دوره تنفس).`
                            : `Your perpetual license remains fully active. Included updates & support ended (${desktopEntitlement.graceDaysRemaining ?? 0}d grace period).`
                          : isFa
                            ? 'مالکیت دائمی شما روی همین نسخه برای همیشه فعال است و شبکه داخلی قفل نمی‌شود. تمدید سالانه صرفاً برای دریافت آپدیت‌های جدید و پشتیبانی اختیاری است.'
                            : 'Your perpetual license keeps running on this version forever without locking out. Annual renewal is optional for new updates & support.'
                      : desktopEntitlement.licenseStatus === 'active' &&
                          desktopEntitlement.expiresAt
                        ? isFa
                          ? `اعتبار لایسنس تا ${formatDate(desktopEntitlement.expiresAt, calendar, locale)} · حداکثر ${desktopEntitlement.maxSeats} کاربر همزمان روی شبکه داخلی دفتر.`
                          : `Valid until ${formatDate(desktopEntitlement.expiresAt, calendar, locale)} · Up to ${desktopEntitlement.maxSeats} concurrent Office LAN seats.`
                        : desktopEntitlement.licenseStatus === 'grace'
                          ? isFa
                            ? 'مدت لایسنس به پایان رسیده اما تا ۱۴ روز آینده (دوره تنفس) همه قابلیت‌ها بدون وقفه فعال هستند. لطفاً برای تمدید اقدام کنید.'
                            : 'Your license expired and is in the 14-day grace period. Renew to avoid disabling LAN sharing.'
                          : desktopEntitlement.isGrandfathered
                            ? isFa
                              ? `این نصب پیش از تغییر پلن‌ها دارای ${desktopEntitlement.grandfatheredSeats ?? desktopEntitlement.maxSeats} کاربر فعال بوده و دسترسی شبکه داخلی آن حفظ شده است.`
                              : `Existing install preserved with ${desktopEntitlement.grandfatheredSeats ?? desktopEntitlement.maxSeats} grandfathered LAN seats.`
                            : isFa
                              ? 'طرح انفرادی روی همین سیستم رایگان است. برای شبکه داخلی دفتر (تا ۲۵ کاربر) لایسنس دائمی شبکه را با یک‌بار پرداخت و ۱ سال آپدیت رایگان فعال کنید.'
                              : 'Start covers 1 user on this PC. Activate a one-time perpetual LAN license (with 1yr free updates) to unlock Office LAN.'}
                  </div>
                </div>
              </div>
            </div>

            {/* Machine ID box */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 rounded-[12px] bg-[#f5f5f7] border border-[#d2d2d7]/70 dark:bg-[#2c2c2e] dark:border-[#38383a]/70">
              <div className="flex items-center gap-2 min-w-0 text-[12px]">
                <ShieldCheck className="w-4 h-4 text-[#6e6e73] shrink-0 dark:text-[#a1a1a6]" />
                <span className="text-[#6e6e73] shrink-0 dark:text-[#a1a1a6]">
                  {isFa ? 'شناسه دستگاه (Machine ID):' : 'Machine ID:'}
                </span>
                <code className="font-mono font-semibold text-[#1d1d1f] dir-ltr truncate select-all dark:text-[#f5f5f7]">
                  {desktopEntitlement.machineId}
                </code>
              </div>
              <button
                type="button"
                onClick={() =>
                  void handleCopyMachineId(desktopEntitlement.machineId)
                }
                className="inline-flex items-center gap-1.5 px-3 py-1 text-[11.5px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] shrink-0 self-start sm:self-center dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366]"
              >
                {copiedMachineId ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>{isFa ? 'کپی شد' : 'Copied'}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>{isFa ? 'کپی شناسه' : 'Copy ID'}</span>
                  </>
                )}
              </button>
            </div>

            {/* Active license details */}
            {desktopEntitlement.license && (
              <div className="p-3.5 rounded-[12px] bg-[#f5f5f7]/60 border border-[#e5e5ea] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[12px] dark:bg-[#2c2c2e]/60 dark:border-[#2c2c2e]">
                <div className="space-y-0.5 min-w-0">
                  <div className="font-semibold text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                    {desktopEntitlement.license.orgName} ·{' '}
                    {desktopEntitlement.license.licenseeEmail}
                  </div>
                  <div className="text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                    {isFa ? 'طرح:' : 'Plan:'}{' '}
                    <span className="uppercase font-mono">
                      {desktopEntitlement.license.plan}
                    </span>{' '}
                    · {desktopEntitlement.license.maxSeats}{' '}
                    {isFa ? 'کاربر' : 'seats'} ·{' '}
                    {desktopEntitlement.license.licenseModel === 'perpetual'
                      ? isFa
                        ? `لایسنس دائمی · آپدیت تا ${formatDate(desktopEntitlement.license.updatesUntil || desktopEntitlement.license.expiresAt, calendar, locale)}`
                        : `Perpetual · Updates until ${formatDate(desktopEntitlement.license.updatesUntil || desktopEntitlement.license.expiresAt, calendar, locale)}`
                      : `${isFa ? 'انقضا:' : 'Expires:'} ${formatDate(desktopEntitlement.license.expiresAt, calendar, locale)}`}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={removingLicense}
                  onClick={() => void handleRemoveLicense()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-full hover:bg-rose-100 disabled:opacity-60 shrink-0 self-start sm:self-center dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30 dark:hover:bg-rose-500/25"
                >
                  {removingLicense ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Trash2 className="w-3 h-3" />
                  )}
                  <span>{isFa ? 'حذف کلید' : 'Remove Key'}</span>
                </button>
              </div>
            )}

            {/* Activate / Replace License Form */}
            <form
              onSubmit={(e) => void handleActivateLicense(e)}
              className="flex flex-col sm:flex-row gap-2"
            >
              <input
                type="text"
                dir="ltr"
                value={licenseInput}
                onChange={(e) => {
                  setLicenseInput(e.target.value);
                  setLicenseError(null);
                }}
                placeholder="BYL1.xxxxxxxx..."
                className="flex-1 px-3.5 py-2 text-[12.5px] font-mono bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
              />
              <button
                type="submit"
                disabled={activatingLicense || !licenseInput.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-[12.5px] font-medium bg-[#1d1d1f] text-white rounded-full hover:bg-[#333336] disabled:opacity-50 shrink-0 dark:bg-[#f5f5f7] dark:text-[#1d1d1f] dark:hover:bg-white"
              >
                {activatingLicense ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <KeyRound className="w-3.5 h-3.5" />
                )}
                <span>
                  {isFa ? 'فعال‌سازی کلید لایسنس' : 'Activate License'}
                </span>
              </button>
            </form>

            {desktopEntitlement.licenseError && !licenseError && (
              <div className="p-3 rounded-[12px] bg-amber-50 border border-amber-200 text-amber-900 text-[12px] flex items-start gap-2 dark:bg-amber-500/15 dark:border-amber-500/30 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{desktopEntitlement.licenseError}</span>
              </div>
            )}

            {licenseError && (
              <div className="p-3 rounded-[12px] bg-rose-50 border border-rose-200 text-rose-800 text-[12px] flex items-start gap-2 dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{licenseError}</span>
              </div>
            )}

            {licenseSuccess && (
              <div className="p-3 rounded-[12px] bg-emerald-50 border border-emerald-200 text-emerald-800 text-[12px] flex items-start gap-2 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{licenseSuccess}</span>
              </div>
            )}
          </div>
        )}

        {/* LAN Office Sharing (Desktop Offline Mode - Host only) */}
        {isLocalDesktopSidecar && isLoopbackOrigin && (
          <div className="p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#f5f5f7] flex items-center justify-center shrink-0 dark:bg-[#2c2c2e]">
                  <Wifi className="w-5 h-5 text-[#1d1d1f] dark:text-[#f5f5f7]" />
                </div>
                <div>
                  <div className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {lanAllowed
                      ? isFa
                        ? `حالت تحت شبکه داخلی (تا ${maxSeats} کاربر)`
                        : `Local Office Network Mode (Up to ${maxSeats} Users)`
                      : isFa
                        ? 'حالت تحت شبکه داخلی (نیازمند لایسنس شبکه)'
                        : 'Local Office Network Mode (Requires LAN License)'}
                  </div>
                  <div className="text-[12.5px] text-[#6e6e73] mt-0.5 leading-relaxed dark:text-[#a1a1a6]">
                    {lanAllowed
                      ? isFa
                        ? 'با فعال‌سازی این گزینه، همکاران شما روی همان مودم یا شبکه شرکت می‌توانند بدون اینترنت از مرورگر یا کلاینت دسکتاپ متصل شوند.'
                        : 'Allow teammates on the same office Wi-Fi/LAN to connect via browser or Desktop client without internet.'
                      : isFa
                        ? 'طرح انفرادی محدود به ۱ کاربر روی همین سیستم است. برای اشتراک‌گذاری روی شبکه دفتر (۵ تا ۲۵ کاربر همزمان) کلید لایسنس شبکه را در بخش بالا وارد کنید یا به طرح ابری ارتقا دهید.'
                        : 'Start is limited to 1 local user. Activate a LAN license key above (5–25 seats) or upgrade to Cloud to enable multi-user sharing.'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={savingLan || lanToggleLocked}
                onClick={() => void handleToggleLan()}
                className={`inline-flex items-center gap-2 px-4 py-2 text-[12.5px] font-medium rounded-full transition-colors shrink-0 self-start disabled:opacity-50 ${
                  lanEnabled
                    ? 'bg-[#1d1d1f] text-white hover:bg-[#333336] dark:bg-[#f5f5f7] dark:text-[#1d1d1f] dark:hover:bg-white'
                    : lanToggleLocked
                      ? 'bg-[#f5f5f7] text-[#6e6e73] border border-[#d2d2d7] cursor-not-allowed dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:border-[#38383a]'
                      : 'bg-[#0071e3] text-white hover:bg-[#0077ed]'
                }`}
              >
                {savingLan ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : lanToggleLocked ? (
                  <Lock className="w-3.5 h-3.5" />
                ) : null}
                <span>
                  {lanEnabled
                    ? isFa
                      ? 'فعال روی شبکه (غیرفعال‌سازی)'
                      : 'LAN Active (Disable)'
                    : lanToggleLocked
                      ? isFa
                        ? 'قفل (نیازمند لایسنس شبکه)'
                        : 'Locked (LAN)'
                      : isFa
                        ? 'فعال‌سازی شبکه داخلی'
                        : 'Enable LAN'}
                </span>
              </button>
            </div>

            {lanError && (
              <div className="p-3.5 rounded-[14px] bg-rose-50 border border-rose-200 text-rose-800 text-[12.5px] flex items-start gap-2 dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{lanError}</span>
              </div>
            )}

            {lanSuccess && (
              <div className="p-3.5 rounded-[14px] bg-emerald-50 border border-emerald-200 text-emerald-800 text-[12.5px] flex items-start gap-2 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300">
                <Check className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{lanSuccess}</span>
              </div>
            )}

            {restartNeeded && insideTauri && (
              <div className="p-3.5 rounded-[14px] bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 dark:bg-amber-500/15 dark:border-amber-500/30">
                <span className="text-[12.5px] text-amber-900 dark:text-amber-300">
                  {isFa
                    ? 'برای اعمال تغییر شبکه داخلی روی تمام کارت‌های شبکه، برنامه را یک‌بار مجدد راه‌اندازی کنید.'
                    : 'Restart Brandyar Desktop to apply the LAN network binding.'}
                </span>
                <button
                  type="button"
                  onClick={() => void restartDesktopApp()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-medium bg-[#1d1d1f] text-white rounded-full shrink-0 self-start dark:bg-[#f5f5f7] dark:text-[#1d1d1f]"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{isFa ? 'راه‌اندازی مجدد' : 'Restart Now'}</span>
                </button>
              </div>
            )}

            {lanEnabled && runtime?.lanUrls && runtime.lanUrls.length > 0 && (
              <div className="space-y-2">
                <div className="text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                  {isFa
                    ? 'آدرس اتصال سایر سیستم‌ها در شبکه شرکت (از طریق اپلیکیشن دسکتاپ برندیار در حالت کلاینت شبکه یا مرورگر):'
                    : 'Office LAN URLs for teammates (enter in Brandyar Desktop LAN Client mode or open in browser):'}
                </div>
                <div className="space-y-2">
                  {runtime.lanUrls.map((url, idx) => (
                    <div
                      key={url}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[12px] bg-[#f5f5f7] border border-[#d2d2d7]/70 dark:bg-[#2c2c2e] dark:border-[#38383a]/70"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <code className="text-[13px] font-mono text-[#1d1d1f] dir-ltr select-all truncate dark:text-[#f5f5f7]">
                          {url}
                        </code>
                        {idx === 0 && (
                          <span className="text-[11px] font-medium text-[#0071e3] shrink-0 dark:text-[#2997ff]">
                            · {isFa ? 'اصلی' : 'Primary'}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopyUrl(url)}
                        className="inline-flex items-center gap-1.5 px-3 py-1 text-[12px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] shrink-0 dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366]"
                      >
                        {copiedUrl === url ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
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
              <div className="text-[11.5px] text-[#86868b] font-mono truncate dark:text-[#8e8e93]">
                {isFa ? 'مسیر دیتابیس محلی: ' : 'Local data folder: '}
                {desktopInfo?.dataDir || runtime?.dataDir}
              </div>
            )}
          </div>
        )}

        {/* Local Offline Database Backup & Restore (Desktop Offline Host only) */}
        {isLocalDesktopSidecar && isLoopbackOrigin && (
          <div className="p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#f5f5f7] flex items-center justify-center shrink-0 dark:bg-[#2c2c2e]">
                  <Archive className="w-5 h-5 text-[#1d1d1f] dark:text-[#f5f5f7]" />
                </div>
                <div>
                  <div className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {isFa
                      ? 'پشتیبان‌گیری و بازیابی دیتابیس محلی'
                      : 'Local Database Backup & Restore'}
                  </div>
                  <div className="text-[12.5px] text-[#6e6e73] mt-0.5 leading-relaxed dark:text-[#a1a1a6]">
                    {isFa
                      ? 'با یک کلیک از کل اطلاعات فضای کاری (مشتریان، فاکتورها، انبار، خزانه‌داری و پروژه‌ها) فایل بکاپ JSON تهیه کنید یا نسخه قبلی را بازیابی نمایید.'
                      : 'Create a complete JSON backup of your local workspace (customers, invoices, inventory, treasury, projects) or restore a previous snapshot.'}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={exportingBackup || restoringBackup}
                onClick={() => void handleExportLocalBackup()}
                className="inline-flex items-center gap-2 px-4 py-2 text-[12.5px] font-medium bg-[#0071e3] text-white rounded-full hover:bg-[#0077ed] disabled:opacity-60 transition-colors"
              >
                {exportingBackup ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>
                  {exportingBackup
                    ? isFa
                      ? 'در حال تهیه بکاپ...'
                      : 'Exporting...'
                    : isFa
                      ? 'دانلود فایل بکاپ (JSON)'
                      : 'Download Backup (.json)'}
                </span>
              </button>

              <input
                ref={backupFileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleSelectBackupFile(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={exportingBackup || restoringBackup}
                onClick={() => backupFileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-[#86868b] disabled:opacity-60 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a] dark:hover:border-[#636366]"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {isFa
                    ? 'بازیابی از فایل بکاپ'
                    : 'Restore from Backup File'}
                </span>
              </button>
            </div>

            {stagedBackup && (
              <div className="p-4 rounded-[14px] bg-[#f5f5f7] border border-[#d2d2d7] space-y-3 dark:bg-[#2c2c2e] dark:border-[#38383a]">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="text-[13px] font-semibold text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                      {stagedBackup.workspaceName}
                    </div>
                    <div className="text-[12px] text-[#6e6e73] flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums dark:text-[#a1a1a6]">
                      <span className="font-mono text-[#424245] dark:text-[#d1d1d6]">
                        {stagedBackup.fileName}
                      </span>
                      <span>
                        {isFa
                          ? `${stagedBackup.totalRecords.toLocaleString('fa-IR')} رکورد در ${stagedBackup.tableCount.toLocaleString('fa-IR')} جدول`
                          : `${stagedBackup.totalRecords.toLocaleString('en-US')} records across ${stagedBackup.tableCount} tables`}
                      </span>
                      {stagedBackup.exportedAt && (
                        <span>
                          {isFa ? 'تاریخ بکاپ: ' : 'Exported: '}
                          {formatDate(stagedBackup.exportedAt, calendar, locale)}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={restoringBackup}
                    onClick={() => {
                      setStagedBackup(null);
                      setRestoreConfirmOverwrite(false);
                    }}
                    className="p-1 rounded-full text-[#6e6e73] hover:bg-white dark:text-[#a1a1a6] dark:hover:bg-[#1c1c1e]"
                    aria-label={isFa ? 'بستن' : 'Dismiss'}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <label className="flex items-start gap-2.5 text-[12px] text-[#424245] cursor-pointer dark:text-[#d1d1d6]">
                  <input
                    type="checkbox"
                    checked={restoreConfirmOverwrite}
                    onChange={(e) =>
                      setRestoreConfirmOverwrite(e.target.checked)
                    }
                    className="mt-0.5 rounded border-[#86868b]"
                  />
                  <span>
                    {isFa
                      ? 'تأیید می‌کنم تمام اطلاعات فعلی این فضای کاری در دیتابیس محلی با داده‌های این فایل بکاپ جایگزین شود.'
                      : 'I confirm replacing all current local workspace records with the contents of this backup file.'}
                  </span>
                </label>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={restoringBackup || !restoreConfirmOverwrite}
                    onClick={() => void handleConfirmRestoreBackup()}
                    className="inline-flex items-center gap-2 px-4 py-2 text-[12px] font-medium bg-[#1d1d1f] text-white rounded-full hover:bg-[#333336] disabled:opacity-50 transition-colors dark:bg-[#f5f5f7] dark:text-[#1d1d1f] dark:hover:bg-white"
                  >
                    {restoringBackup ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RotateCcw className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {restoringBackup
                        ? isFa
                          ? 'در حال بازیابی...'
                          : 'Restoring...'
                        : isFa
                          ? 'تأیید و شروع بازیابی'
                          : 'Confirm & Restore Now'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={restoringBackup}
                    onClick={() => {
                      setStagedBackup(null);
                      setRestoreConfirmOverwrite(false);
                    }}
                    className="px-3.5 py-2 text-[12px] font-medium text-[#424245] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] dark:text-[#d1d1d6] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366]"
                  >
                    {isFa ? 'انصراف' : 'Cancel'}
                  </button>
                </div>
              </div>
            )}

            {backupError && (
              <div className="p-3.5 rounded-[14px] bg-rose-50 border border-rose-200 text-rose-800 text-[12.5px] flex items-start gap-2 dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{backupError}</span>
              </div>
            )}

            {backupSuccess && (
              <div className="p-3.5 rounded-[14px] bg-emerald-50 border border-emerald-200 text-emerald-800 text-[12.5px] flex items-start gap-2 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300">
                <Check className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{backupSuccess}</span>
              </div>
            )}
          </div>
        )}

        {/* Desktop Installer Downloads (shown when using Web / Cloud) */}
        {!insideTauri && !isLocalDesktopSidecar && downloadLinks && (
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 space-y-4 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#f5f5f7] flex items-center justify-center shrink-0 dark:bg-[#2c2c2e]">
                  <Download className="w-5 h-5 text-[#1d1d1f] dark:text-[#f5f5f7]" />
                </div>
                <div>
                  <div className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {isFa
                      ? `دانلود نسخه دسکتاپ برندیار (نسخه ${downloadLinks.version})`
                      : `Download Brandyar Desktop (v${downloadLinks.version})`}
                  </div>
                  <div className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                    {isFa
                      ? 'نسخه نصب‌شونده با دیتابیس آفلاین داخلی و امکان کار در حالت کلود یا آفلاین.'
                      : 'Native desktop app with embedded offline database and seamless Cloud/Offline switching.'}
                  </div>
                </div>
              </div>
              {downloadLinks.releasesUrl && (
                <a
                  href={downloadLinks.releasesUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#0071e3] hover:underline shrink-0 dark:text-[#2997ff]"
                >
                  <span>{isFa ? 'همه نسخه‌ها' : 'All releases'}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                {
                  label: 'Windows (64-bit)',
                  sub: isFa ? 'فایل نصبی (.exe)' : 'Installer (.exe)',
                  href: downloadLinks.windowsUrl,
                },
                {
                  label: 'macOS (Apple Silicon)',
                  sub: 'M1 / M2 / M3 / M4 (.dmg)',
                  href: downloadLinks.macArmUrl,
                },
                {
                  label: 'macOS (Intel)',
                  sub: isFa ? 'پردازنده اینتل (.dmg)' : 'Intel Mac (.dmg)',
                  href: downloadLinks.macIntelUrl,
                },
                {
                  label: 'Linux (x64)',
                  sub: 'AppImage',
                  href: downloadLinks.linuxUrl,
                },
              ].map((item) => (
                <a
                  key={item.label}
                  href={item.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-3.5 rounded-[14px] border border-[#d2d2d7]/80 hover:border-[#0071e3] bg-[#f5f5f7]/60 hover:bg-white transition-colors flex items-center justify-between gap-2.5 dark:border-[#38383a]/80 dark:bg-[#2c2c2e]/60 dark:hover:bg-[#1c1c1e]"
                >
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-semibold text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                      {item.label}
                    </div>
                    <div className="text-[11.5px] text-[#6e6e73] truncate mt-0.5 dark:text-[#a1a1a6]">
                      {item.sub}
                    </div>
                  </div>
                  <Download className="w-4 h-4 text-[#0071e3] shrink-0 dark:text-[#2997ff]" />
                </a>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Confirmation Modal: Pro Cloud -> Offline Mode + Optional Cloud-to-Local Data Transfer */}
      {offlineConfirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white rounded-[22px] border border-[#d2d2d7] shadow-2xl overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]">
            <div className="px-6 py-5 border-b border-[#f5f5f7] flex items-center justify-between gap-3 dark:border-[#2c2c2e]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0 dark:bg-amber-500/15 dark:text-amber-400">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <h3 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {isFa
                    ? 'تأیید انتقال به حالت آفلاین (دیتابیس محلی)'
                    : 'Confirm Switch to Offline Mode'}
                </h3>
              </div>
              <button
                type="button"
                disabled={migratingOffline}
                onClick={() => setOfflineConfirmOpen(false)}
                className="p-1.5 rounded-full text-[#6e6e73] hover:bg-[#f5f5f7] dark:text-[#a1a1a6] dark:hover:bg-[#2c2c2e]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-[13px] text-[#424245] leading-relaxed dark:text-[#d1d1d6]">
                {isFa
                  ? 'حساب کاربری شما دارای اشتراک پرو است و به‌صورت پیش‌فرض تمام اطلاعات به‌طور مستقیم روی سرور ابری ذخیره می‌شود. با ورود به حالت آفلاین، تغییرات جدید فقط روی دیتابیس محلی همین کامپیوتر ذخیره می‌شوند و به‌صورت خودکار به سرور کلود ارسال نخواهند شد.'
                  : 'Your Pro account saves all changes directly to the Cloud by default. If you switch to Offline mode, new changes stay on this computer’s local database and will not auto-sync back to the Cloud.'}
              </p>

              <label className="flex items-start gap-3 p-4 rounded-[16px] bg-[#f5f5f7] border border-[#d2d2d7]/70 cursor-pointer dark:bg-[#2c2c2e] dark:border-[#38383a]/70">
                <input
                  type="checkbox"
                  checked={transferCloudData}
                  onChange={(e) => setTransferCloudData(e.target.checked)}
                  className="mt-1 rounded border-[#86868b]"
                />
                <div className="space-y-1">
                  <div className="text-[13.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {isFa
                      ? 'انتقال و کپی اطلاعات فعلی کلود به دیتابیس محلی (پیشنهادی)'
                      : 'Transfer & copy my current Cloud data to local database (Recommended)'}
                  </div>
                  <div className="text-[12px] text-[#6e6e73] leading-relaxed dark:text-[#a1a1a6]">
                    {insideTauri
                      ? isFa
                        ? 'یک نسخه کامل از مشتریان، محصولات، فاکتورها، پروژه‌ها، خزانه‌داری و تنظیمات شما به‌صورت خودکار به دیتابیس محلی دسکتاپ منتقل می‌شود.'
                        : 'A complete copy of your customers, products, invoices, projects, treasury, and settings will be transferred into Desktop local storage.'
                      : isFa
                        ? 'بسته انتقال فضای کاری شما به‌صورت فایل استاندارد دانلود می‌شود تا در نسخه دسکتاپ آفلاین وارد کنید.'
                        : 'Downloads a portable workspace migration bundle you can import inside Brandyar Desktop.'}
                  </div>
                </div>
              </label>

              <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={migratingOffline}
                  onClick={() => setOfflineConfirmOpen(false)}
                  className="px-4 py-2.5 rounded-full text-[13px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e5e5ea] dark:hover:bg-[#3a3a3c] transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]"
                >
                  {isFa ? 'ماندن در حالت کلود آنلاین' : 'Stay in Online Cloud'}
                </button>
                <button
                  type="button"
                  disabled={migratingOffline}
                  onClick={() => void handleConfirmSwitchToOffline()}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-[13px] font-medium bg-[#1d1d1f] text-white hover:bg-[#333336] disabled:opacity-60 transition-colors dark:bg-[#f5f5f7] dark:text-[#1d1d1f] dark:hover:bg-white"
                >
                  {migratingOffline ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <HardDrive className="w-4 h-4" />
                  )}
                  <span>
                    {migratingOffline
                      ? isFa
                        ? 'در حال آماده‌سازی و انتقال دیتا...'
                        : 'Exporting & switching...'
                      : transferCloudData
                        ? isFa
                          ? 'تأیید، انتقال دیتا و ورود به آفلاین'
                          : 'Confirm, Transfer Data & Go Offline'
                        : isFa
                          ? 'تأیید و ورود به آفلاین (بدون انتقال)'
                          : 'Confirm & Go Offline (No Transfer)'}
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
