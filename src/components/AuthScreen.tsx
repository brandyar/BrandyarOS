import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  Globe,
  HardDrive,
  Loader2,
  Wifi,
} from 'lucide-react';
import type { InviteInspection, ResetTokenInspection } from '../lib/api';
import {
  getDesktopInfo,
  isTauriDesktop,
  probeLanHostTauri,
  setDesktopConnectionModeTauri,
  type DesktopConnectionMode,
} from '../lib/desktopBridge';
import { pickText } from '../lib/format';
import { t, tRoleName, translateError } from '../lib/i18n';
import {
  BUSINESS_TEMPLATES,
  type OnboardingBusinessTemplateId,
} from '../lib/countries';
import { OnboardingSetupFields } from './OnboardingSetupFields';
import { useWorkspace } from '../store/useWorkspaceStore';
import type { Locale, ModuleId } from '../types/os';

const HERO_IMAGE_PATH =
  '/assets/images/hero_brandyar_workspace_1796713790028.jpg';

export function AuthScreen() {
  const {
    authLocale,
    setAuthLocale,
    languages,
    publicPlatformConfig,
    register,
    login,
    inspectInvite,
    acceptInvite,
    requestPasswordReset,
    inspectResetToken,
    completePasswordReset,
    authError,
    clearAuthError,
    authBusy,
  } = useWorkspace();

  const [mode, setMode] = useState<'register' | 'login' | 'invite' | 'forgot' | 'reset'>('login');
  const [userTouchedMode, setUserTouchedMode] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [countryCode, setCountryCode] = useState<string>(
    authLocale === 'fa' ? 'IR' : 'US',
  );
  const [userTouchedCountry, setUserTouchedCountry] = useState(false);
  const [businessTemplate, setBusinessTemplate] =
    useState<OnboardingBusinessTemplateId>('service');
  const [selectedModules, setSelectedModules] = useState<ModuleId[]>([
    ...BUSINESS_TEMPLATES[0].modules,
  ]);
  const [includeDemoData, setIncludeDemoData] = useState(false);
  const [inviteCode, setInviteCode] = useState('');
  const [inviteDetails, setInviteDetails] = useState<InviteInspection | null>(null);
  const [inviteLookupError, setInviteLookupError] = useState<string | null>(null);
  const [checkingInvite, setCheckingInvite] = useState(false);
  const [resetToken, setResetToken] = useState('');
  const [resetDetails, setResetDetails] = useState<ResetTokenInspection | null>(null);
  const [resetLookupError, setResetLookupError] = useState<string | null>(null);
  const [checkingReset, setCheckingReset] = useState(false);
  const [forgotSent, setForgotSent] = useState(false);
  const [resetSuccess, setResetSuccess] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [cloudServerUrl, setCloudServerUrl] = useState('');
  const [showCloudUrlField, setShowCloudUrlField] = useState(false);
  const [switchingDesktopMode, setSwitchingDesktopMode] = useState(false);
  const [desktopConnMode, setDesktopConnMode] =
    useState<DesktopConnectionMode>('offline');
  const [showLanClientForm, setShowLanClientForm] = useState(false);
  const [lanHostInput, setLanHostInput] = useState('');
  const [lanHostUnreachableBanner, setLanHostUnreachableBanner] = useState(false);
  const [probingLan, setProbingLan] = useState(false);
  const [lanProbeStatus, setLanProbeStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const insideTauri = isTauriDesktop();
  const isLoopbackOrigin =
    typeof window !== 'undefined' &&
    ['127.0.0.1', 'localhost', '::1'].includes(
      window.location.hostname.toLowerCase(),
    );
  const isLanClientDesktop =
    insideTauri &&
    (desktopConnMode === 'lan_client' ||
      (Boolean(publicPlatformConfig?.isDesktop) && !isLoopbackOrigin));
  const isDesktopLocal =
    Boolean(publicPlatformConfig?.isDesktop) && !isLanClientDesktop;
  const isFa = authLocale === 'fa';

  useEffect(() => {
    if (publicPlatformConfig?.cloudServerUrl && !cloudServerUrl) {
      setCloudServerUrl(publicPlatformConfig.cloudServerUrl);
    }
  }, [publicPlatformConfig?.cloudServerUrl, cloudServerUrl]);

  useEffect(() => {
    if (!insideTauri) return;
    let active = true;
    const params = new URLSearchParams(window.location.search);
    if (params.get('lanHostUnreachable') === '1') {
      setLanHostUnreachableBanner(true);
      setShowLanClientForm(true);
    }
    getDesktopInfo()
      .then((info) => {
        if (!active) return;
        setDesktopConnMode(info.connectionMode);
        if (info.lanHostUrl) {
          setLanHostInput((prev) => prev || info.lanHostUrl || '');
        }
        if (info.cloudServerUrl) {
          setCloudServerUrl((prev) => prev || info.cloudServerUrl || '');
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [insideTauri]);

  const handleQuickSwitchDesktopMode = async (
    targetMode: 'offline' | 'online',
  ) => {
    if (!insideTauri) return;
    setSwitchingDesktopMode(true);
    setLocalError(null);
    try {
      await setDesktopConnectionModeTauri(
        targetMode,
        cloudServerUrl.trim() || publicPlatformConfig?.cloudServerUrl || undefined,
        targetMode === 'offline',
      );
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Failed to switch desktop mode.',
      );
      setSwitchingDesktopMode(false);
    }
  };

  const handleProbeLanHost = async () => {
    if (!insideTauri || !lanHostInput.trim()) return;
    setProbingLan(true);
    setLanProbeStatus(null);
    setLocalError(null);
    try {
      const res = await probeLanHostTauri(lanHostInput.trim());
      setLanHostInput(res.normalizedUrl);
      setLanProbeStatus({
        ok: res.reachable,
        message: res.reachable
          ? isFa
            ? `اتصال به سرور شبکه (${res.normalizedUrl}) برقرار شد.`
            : `LAN host reachable at ${res.normalizedUrl}.`
          : isFa
            ? `سرور شبکه در آدرس ${res.normalizedUrl} پاسخ نداد. مطمئن شوید برندیار روی سیستم میزبان باز است و «شبکه داخلی (LAN)» فعال شده.`
            : `Could not reach ${res.normalizedUrl}. Make sure Brandyar is open on the host computer with LAN sharing enabled.`,
      });
    } catch (err) {
      setLanProbeStatus({
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : isFa
              ? 'آدرس سرور شبکه نامعتبر است.'
              : 'Invalid LAN host address.',
      });
    } finally {
      setProbingLan(false);
    }
  };

  const handleConnectLanClient = async () => {
    if (!insideTauri || !lanHostInput.trim()) return;
    setSwitchingDesktopMode(true);
    setLanProbeStatus(null);
    setLocalError(null);
    try {
      const probe = await probeLanHostTauri(lanHostInput.trim());
      setLanHostInput(probe.normalizedUrl);
      if (!probe.reachable) {
        setLanProbeStatus({
          ok: false,
          message: isFa
            ? `سیستم میزبان در آدرس ${probe.normalizedUrl} در دسترس نیست. لطفاً باز بودن برنامه و روشن بودن شبکه داخلی روی سیستم میزبان را بررسی کنید.`
            : `Host at ${probe.normalizedUrl} is unreachable. Ensure Brandyar Desktop is running on the host with LAN sharing enabled.`,
        });
        setSwitchingDesktopMode(false);
        return;
      }
      await setDesktopConnectionModeTauri(
        'lan_client',
        undefined,
        true,
        probe.normalizedUrl,
      );
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : isFa
            ? 'اتصال به سرور شبکه داخلی ناموفق بود.'
            : 'Failed to connect to LAN host.',
      );
      setSwitchingDesktopMode(false);
    }
  };

  const registrationAllowed =
    publicPlatformConfig?.allowPublicRegistration ?? true;

  // Detect ?invite=<token> or ?reset=<token> in URL automatically
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const resetFromUrl = params.get('reset');
    if (resetFromUrl && resetFromUrl.trim().length >= 12) {
      const cleanedReset = resetFromUrl.trim();
      setUserTouchedMode(true);
      setResetToken(cleanedReset);
      setMode('reset');
      setCheckingReset(true);
      setResetLookupError(null);
      inspectResetToken(cleanedReset)
        .then((details) => setResetDetails(details))
        .catch((err) =>
          setResetLookupError(
            err instanceof Error ? err.message : 'Invalid or expired reset token.',
          ),
        )
        .finally(() => setCheckingReset(false));
      return;
    }

    const tokenFromUrl = params.get('invite');
    if (tokenFromUrl && tokenFromUrl.trim().length >= 12) {
      const cleaned = tokenFromUrl.trim();
      setUserTouchedMode(true);
      setInviteCode(cleaned);
      setMode('invite');
      setCheckingInvite(true);
      setInviteLookupError(null);
      inspectInvite(cleaned)
        .then((details) => setInviteDetails(details))
        .catch((err) =>
          setInviteLookupError(
            err instanceof Error ? err.message : 'Invalid invite link.',
          ),
        )
        .finally(() => setCheckingInvite(false));
    }
  }, [inspectInvite, inspectResetToken]);

  // Production landing defaults to Sign In; switch to Super Admin bootstrap only on an empty first-run database
  useEffect(() => {
    if (!publicPlatformConfig) return;
    if (publicPlatformConfig.isFirstRunBootstrap && !userTouchedMode) {
      setMode('register');
      return;
    }
    if (!publicPlatformConfig.allowPublicRegistration && mode === 'register') {
      setMode('login');
    }
  }, [publicPlatformConfig, mode, userTouchedMode]);

  useEffect(() => {
    if (!userTouchedCountry) {
      setCountryCode(authLocale === 'fa' ? 'IR' : 'US');
    }
  }, [authLocale, userTouchedCountry]);

  const handleLanguageSwitch = (loc: Locale) => {
    setAuthLocale(loc);
    if (!userTouchedCountry) {
      setCountryCode(loc === 'fa' ? 'IR' : 'US');
    }
  };

  const handleModeChange = (
    nextMode: 'register' | 'login' | 'invite' | 'forgot' | 'reset',
  ) => {
    setUserTouchedMode(true);
    clearAuthError();
    setInviteLookupError(null);
    setResetLookupError(null);
    setLocalError(null);
    if (nextMode !== 'forgot') setForgotSent(false);
    if (nextMode !== 'login') setResetSuccess(false);
    setMode(nextMode);
  };

  const handleVerifyInvite = async () => {
    const trimmed = inviteCode.trim();
    if (!trimmed) return;
    setCheckingInvite(true);
    setInviteLookupError(null);
    clearAuthError();
    try {
      const details = await inspectInvite(trimmed);
      setInviteDetails(details);
    } catch (err) {
      setInviteDetails(null);
      setInviteLookupError(
        err instanceof Error ? err.message : 'Invalid or expired invite code.',
      );
    } finally {
      setCheckingInvite(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (mode === 'register') {
      await register({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        organizationName: organizationName.trim() || workspaceName.trim(),
        workspaceName: workspaceName.trim(),
        preset: countryCode === 'IR' ? 'iran' : 'global',
        countryCode,
        locale: authLocale,
        businessTemplate,
        enabledModules: selectedModules,
        includeDemoData,
        cloudServerUrl:
          isDesktopLocal && cloudServerUrl.trim()
            ? cloudServerUrl.trim()
            : undefined,
      });
    } else if (mode === 'login') {
      await login({
        email: email.trim(),
        password,
      });
    } else if (mode === 'invite' && inviteDetails) {
      await acceptInvite({
        token: inviteCode.trim(),
        fullName: inviteDetails.accountExists ? undefined : fullName.trim(),
        password,
      });
    } else if (mode === 'forgot') {
      try {
        await requestPasswordReset(email.trim());
        setForgotSent(true);
      } catch {
        // Error surfaced in authError
      }
    } else if (mode === 'reset' && resetDetails) {
      if (password !== confirmPassword) {
        setLocalError(t(authLocale, 'authPasswordMismatch'));
        return;
      }
      try {
        await completePasswordReset(resetToken, password);
        try {
          const url = new URL(window.location.href);
          url.searchParams.delete('reset');
          window.history.replaceState(null, '', url.pathname + url.search);
        } catch {
          // ignore
        }
        setPassword('');
        setConfirmPassword('');
        setResetDetails(null);
        setResetSuccess(true);
        setMode('login');
      } catch {
        // Error surfaced in authError
      }
    }
  };

  const instanceBrand = publicPlatformConfig
    ? pickText(publicPlatformConfig.instanceName, authLocale)
    : t(authLocale, 'brand');

  const rawBannerError = localError || authError || inviteLookupError || resetLookupError;

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#f5f5f7] text-[#1d1d1f]">
      {/* Start Absolute Black Editorial Showcase */}
      <div className="lg:col-span-5 bg-black text-white p-8 sm:p-12 flex flex-col justify-between gap-10">
        <div className="flex items-center justify-between gap-4">
          <div className="font-display text-[20px] font-semibold tracking-tight">
            {instanceBrand}
          </div>
          <div className="inline-flex flex-wrap gap-0.5 p-1 bg-[#272729] rounded-full">
            {languages.map((lang) => (
              <button
                key={lang.code}
                type="button"
                onClick={() => handleLanguageSwitch(lang.code)}
                className={`px-3 py-1 text-[12px] font-medium rounded-full transition-colors whitespace-nowrap ${
                  authLocale === lang.code
                    ? 'bg-white text-[#1d1d1f]'
                    : 'text-[#a1a1a6] hover:text-white'
                }`}
              >
                {lang.nameNative}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-6">
          <div className="space-y-3">
            <div className="text-[13px] font-medium text-[#2997ff]">
              {t(authLocale, 'authTagline')}
            </div>
            <h1 className="font-display text-[32px] sm:text-[42px] font-semibold leading-[1.1] tracking-tight text-white">
              {t(authLocale, 'authHeroTitle')}
            </h1>
            <p className="text-[15px] text-[#a1a1a6] leading-relaxed max-w-md">
              {t(authLocale, 'authHeroDesc')}
            </p>
          </div>

          <div className="rounded-[20px] overflow-hidden bg-[#1d1d1f] aspect-[16/9]">
            {!heroImgFailed ? (
              <img
                src={HERO_IMAGE_PATH}
                alt="Brandyar workspace hardware showcase"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-[#6e6e73] font-display text-lg">
                {instanceBrand}
              </div>
            )}
          </div>
        </div>

        <div className="text-[12px] text-[#6e6e73]">
          {publicPlatformConfig?.deploymentMode === 'cloud'
            ? t(authLocale, 'authCloudFooter')
            : t(authLocale, 'authSelfHostedFooter')}
        </div>
      </div>

      {/* End Clean Pale Stage + White 24px Auth Card */}
      <div className="lg:col-span-7 flex flex-col items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md bg-white border border-[#d2d2d7]/80 rounded-[24px] p-7 sm:p-8 space-y-6 shadow-[0_12px_40px_rgba(0,0,0,0.06)]">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="font-display text-[17px] font-semibold tracking-tight text-[#1d1d1f] lg:invisible">
                {instanceBrand}
              </div>
              <div className="inline-flex items-center gap-1.5 ps-3 pe-2 py-1 bg-[#f5f5f7] border border-[#d2d2d7] rounded-full focus-within:bg-white focus-within:border-[#0071e3] focus-within:ring-2 focus-within:ring-[#0071e3]/15 transition-colors">
                <Globe className="w-3.5 h-3.5 text-[#6e6e73] shrink-0" />
                <select
                  aria-label={t(authLocale, 'languageLabel')}
                  value={authLocale}
                  onChange={(e) => handleLanguageSwitch(e.target.value as Locale)}
                  className="bg-transparent text-[12px] font-medium text-[#1d1d1f] focus:outline-none pe-1 cursor-pointer"
                >
                  {languages.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.nameNative}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div
              className={`grid gap-1 p-1 bg-[#f5f5f7] rounded-full ${
                registrationAllowed ? 'grid-cols-3' : 'grid-cols-2'
              }`}
            >
              <button
                type="button"
                onClick={() => handleModeChange('login')}
                className={`py-2 px-2 text-[12px] font-medium rounded-full transition-all whitespace-nowrap ${
                  mode === 'login'
                    ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)]'
                    : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                }`}
              >
                {t(authLocale, 'authTabLogin')}
              </button>
              {registrationAllowed && (
                <button
                  type="button"
                  onClick={() => handleModeChange('register')}
                  className={`py-2 px-2 text-[12px] font-medium rounded-full transition-all whitespace-nowrap ${
                    mode === 'register'
                      ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)]'
                      : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                  }`}
                >
                  {t(authLocale, 'authTabRegister')}
                </button>
              )}
              <button
                type="button"
                onClick={() => handleModeChange('invite')}
                className={`py-2 px-2 text-[12px] font-medium rounded-full transition-all whitespace-nowrap ${
                  mode === 'invite'
                    ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)]'
                    : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                }`}
              >
                {t(authLocale, 'authTabInvite')}
              </button>
            </div>

            <div>
              <h2 className="font-display text-[22px] font-semibold text-[#1d1d1f]">
                {mode === 'register'
                  ? publicPlatformConfig?.isFirstRunBootstrap
                    ? t(authLocale, 'authTitleBootstrap')
                    : t(authLocale, 'authTitleRegister')
                  : mode === 'login'
                    ? t(authLocale, 'authTitleLogin')
                    : mode === 'forgot'
                      ? t(authLocale, 'authTitleForgot')
                      : mode === 'reset'
                        ? t(authLocale, 'authTitleReset')
                        : t(authLocale, 'authTitleInvite')}
              </h2>
              <p className="text-[13px] text-[#6e6e73] mt-1">
                {mode === 'register'
                  ? publicPlatformConfig?.isFirstRunBootstrap
                    ? t(authLocale, 'authDescBootstrap')
                    : t(authLocale, 'authDescRegister')
                  : mode === 'login'
                    ? !registrationAllowed
                      ? t(authLocale, 'authDescLoginLocked')
                      : t(authLocale, 'authDescLogin')
                    : mode === 'forgot'
                      ? t(authLocale, 'authDescForgot')
                      : mode === 'reset'
                        ? t(authLocale, 'authDescReset')
                        : t(authLocale, 'authDescInvite')}
              </p>
            </div>
          </div>

          {insideTauri && (
            <div className="rounded-[16px] bg-[#f5f5f7] border border-[#d2d2d7]/70 p-3 space-y-2.5 text-[12px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[#1d1d1f] font-medium min-w-0">
                  {isLanClientDesktop ? (
                    <Wifi className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : isDesktopLocal ? (
                    <HardDrive className="w-3.5 h-3.5 text-[#1d1d1f] shrink-0" />
                  ) : (
                    <Cloud className="w-3.5 h-3.5 text-[#0071e3] shrink-0" />
                  )}
                  <span className="truncate">
                    {isLanClientDesktop
                      ? isFa
                        ? `دسکتاپ — کلاینت شبکه (${typeof window !== 'undefined' ? window.location.host : lanHostInput})`
                        : `Desktop — LAN Client (${typeof window !== 'undefined' ? window.location.host : lanHostInput})`
                      : isDesktopLocal
                        ? isFa
                          ? 'دسکتاپ — حالت آفلاین (میزبان محلی)'
                          : 'Desktop — Offline (Local Host)'
                        : isFa
                          ? 'دسکتاپ — حالت آنلاین ابری'
                          : 'Desktop — Online Cloud'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={switchingDesktopMode}
                    onClick={() => setShowLanClientForm((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#1d1d1f] hover:text-[#0071e3] disabled:opacity-50"
                  >
                    <Wifi className="w-3 h-3" />
                    <span>
                      {isLanClientDesktop
                        ? isFa
                          ? 'تغییر سرور شبکه'
                          : 'Change LAN Host'
                        : isFa
                          ? 'اتصال به شبکه دفتر (LAN)'
                          : 'Connect to Office LAN'}
                    </span>
                  </button>
                  <span className="text-[#d2d2d7]">·</span>
                  <button
                    type="button"
                    disabled={switchingDesktopMode}
                    onClick={() =>
                      void handleQuickSwitchDesktopMode(
                        isDesktopLocal ? 'online' : 'offline',
                      )
                    }
                    className="text-[11.5px] font-medium text-[#0071e3] hover:underline disabled:opacity-50"
                  >
                    {isDesktopLocal
                      ? isFa
                        ? 'نسخه آنلاین (پرو)'
                        : 'Online (Pro)'
                      : isFa
                        ? 'حالت آفلاین محلی'
                        : 'Local Offline'}
                  </button>
                </div>
              </div>

              {lanHostUnreachableBanner && (
                <div className="p-2.5 rounded-[12px] bg-amber-50 border border-amber-200 text-amber-900 text-[11.5px] flex items-start gap-2">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700" />
                  <span>
                    {isFa
                      ? 'کامپیوتر میزبان شبکه داخلی در دسترس نبود؛ فعلاً به‌صورت موقت روی سیستم محلی باز شده است. پس از روشن شدن سیستم میزبان، دوباره متصل شوید.'
                      : 'Your saved office LAN host was unreachable at startup, so the app opened locally. Retry below once the host computer is online.'}
                  </span>
                </div>
              )}

              {showLanClientForm && (
                <div className="pt-2 border-t border-[#d2d2d7]/60 space-y-2">
                  <p className="text-[11.5px] text-[#6e6e73] leading-relaxed">
                    {isFa
                      ? 'آدرس نمایش‌داده‌شده در بخش «تنظیمات ← دسکتاپ ← شبکه داخلی (LAN)» روی کامپیوتر میزبان را وارد کنید تا مستقیم به دیتابیس مشترک دفتر متصل شوید:'
                      : 'Enter the LAN address shown under Settings → Desktop → Local Office Network on the host computer:'}
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={lanHostInput}
                      onChange={(e) => {
                        setLanHostInput(e.target.value);
                        setLanProbeStatus(null);
                      }}
                      placeholder="192.168.1.42:38420"
                      className="flex-1 px-3.5 py-2 text-[12.5px] font-mono bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3]"
                    />
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={probingLan || switchingDesktopMode || !lanHostInput.trim()}
                        onClick={() => void handleProbeLanHost()}
                        className="px-3 py-2 text-[11.5px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] hover:border-[#86868b] rounded-full disabled:opacity-50"
                      >
                        {probingLan ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : isFa ? (
                          'تست'
                        ) : (
                          'Test'
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={switchingDesktopMode || probingLan || !lanHostInput.trim()}
                        onClick={() => void handleConnectLanClient()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[11.5px] font-medium bg-[#1d1d1f] hover:bg-[#333336] text-white rounded-full disabled:opacity-50"
                      >
                        {switchingDesktopMode && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        )}
                        <span>{isFa ? 'اتصال' : 'Connect'}</span>
                      </button>
                    </div>
                  </div>
                  {lanProbeStatus && (
                    <div
                      className={`p-2.5 rounded-[10px] text-[11.5px] flex items-start gap-1.5 ${
                        lanProbeStatus.ok
                          ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                          : 'bg-rose-50 border border-rose-200 text-rose-700'
                      }`}
                    >
                      {lanProbeStatus.ok ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      )}
                      <span>{lanProbeStatus.message}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {isDesktopLocal && mode === 'register' && (
            <div className="p-3.5 rounded-[14px] bg-[#0071e3]/5 border border-[#0071e3]/20 space-y-2 text-[12px] text-[#1d1d1f]">
              <div className="flex items-start gap-2">
                <Cloud className="w-4 h-4 text-[#0071e3] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="leading-relaxed text-[#424245]">
                    {isFa
                      ? 'ثبت‌نام در نسخه دسکتاپ آفلاین با سرور مرکزی برندیار همگام می‌شود تا حساب کاربری و اشتراک شما روی سرور ثبت گردد.'
                      : 'Sign-up in Brandyar Desktop syncs directly with the central Brandyar server so your account and subscription are registered.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowCloudUrlField((prev) => !prev)}
                    className="text-[11.5px] font-medium text-[#0071e3] hover:underline"
                  >
                    {showCloudUrlField
                      ? isFa
                        ? 'مخفی‌سازی آدرس سرور مرکزی'
                        : 'Hide central server URL'
                      : isFa
                        ? 'تغییر آدرس سرور مرکزی'
                        : 'Configure central server URL'}
                  </button>
                </div>
              </div>
              {showCloudUrlField && (
                <input
                  type="url"
                  dir="ltr"
                  value={cloudServerUrl}
                  onChange={(e) => setCloudServerUrl(e.target.value)}
                  placeholder="https://my.brandyar.com"
                  className="w-full px-3.5 py-2 text-[12.5px] font-mono bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3]"
                />
              )}
            </div>
          )}

          {resetSuccess && mode === 'login' && (
            <div className="p-3.5 text-[13px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-[12px]">
              {t(authLocale, 'authResetSuccessBanner')}
            </div>
          )}

          {rawBannerError && (
            <div className="p-3.5 text-[13px] text-rose-700 bg-rose-50 border border-rose-200 rounded-[12px]">
              {translateError(authLocale, rawBannerError)}
            </div>
          )}

          {mode === 'reset' && checkingReset && (
            <div className="py-6 text-center text-[13px] text-[#6e6e73]">
              {t(authLocale, 'authVerifyingResetToken')}
            </div>
          )}

          {mode === 'reset' && !checkingReset && !resetDetails && (
            <button
              type="button"
              onClick={() => handleModeChange('login')}
              className="w-full py-2.5 px-5 text-[14px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-[#86868b]"
            >
              {t(authLocale, 'authBackToLoginBtn')}
            </button>
          )}

          {mode === 'forgot' && forgotSent && (
            <div className="space-y-4">
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-[14px] space-y-1.5">
                <div className="text-[14px] font-semibold text-emerald-900">
                  {t(authLocale, 'authForgotSentTitle')}
                </div>
                <p className="text-[13px] text-emerald-800 leading-relaxed">
                  {t(authLocale, 'authForgotSentDesc')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleModeChange('login')}
                className="w-full py-2.5 px-5 text-[14px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-[#86868b]"
              >
                {t(authLocale, 'authBackToLoginBtn')}
              </button>
            </div>
          )}

          {mode === 'invite' && !inviteDetails && (
            <div className="space-y-4">
              <div>
                <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5">
                  {t(authLocale, 'authInviteCodeLabel')}
                </label>
                <input
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder={t(authLocale, 'authInviteCodePlaceholder')}
                  dir="ltr"
                  className="w-full px-4 py-2.5 text-[14px] font-mono text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors"
                />
              </div>
              <button
                type="button"
                disabled={checkingInvite || inviteCode.trim().length < 10}
                onClick={() => void handleVerifyInvite()}
                className="w-full py-2.5 px-5 text-[14px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-50 transition-all"
              >
                {checkingInvite
                  ? t(authLocale, 'authVerifyingInvite')
                  : t(authLocale, 'authVerifyInviteBtn')}
              </button>
            </div>
          )}

          {((mode !== 'invite' && mode !== 'forgot' && mode !== 'reset') ||
            (mode === 'invite' && inviteDetails) ||
            (mode === 'forgot' && !forgotSent) ||
            (mode === 'reset' && resetDetails)) && (
            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'reset' && resetDetails && (
                <div className="p-4 bg-[#f5f5f7] rounded-[14px] space-y-1 text-[13px]">
                  <div className="font-semibold text-[#1d1d1f]">
                    {resetDetails.fullName}
                  </div>
                  <div className="font-mono text-[12px] text-[#6e6e73]">
                    {resetDetails.emailMasked}
                  </div>
                </div>
              )}

              {mode === 'invite' && inviteDetails && (
                <div className="p-4 bg-[#f5f5f7] rounded-[14px] space-y-1.5 text-[13px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#6e6e73]">
                      {t(authLocale, 'authOrgWorkspaceLabel')}
                    </span>
                    <span className="font-semibold text-[#1d1d1f]">
                      {pickText(inviteDetails.organizationName, authLocale)} ·{' '}
                      {pickText(inviteDetails.workspaceName, authLocale)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#6e6e73]">
                      {t(authLocale, 'authInvitedEmailLabel')}
                    </span>
                    <span className="font-mono text-[#1d1d1f]">
                      {inviteDetails.email}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#6e6e73]">
                      {t(authLocale, 'authAssignedRoleLabel')}
                    </span>
                    <span className="font-medium text-[#0066cc]">
                      {tRoleName(authLocale, inviteDetails.role)}
                    </span>
                  </div>
                </div>
              )}

              {(mode === 'register' ||
                (mode === 'invite' && inviteDetails && !inviteDetails.accountExists)) && (
                <div>
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5">
                    {t(authLocale, 'authFullNameLabel')}
                  </label>
                  <input
                    required
                    minLength={2}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={t(authLocale, 'authFullNamePlaceholder')}
                    className="w-full px-4 py-2.5 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors"
                  />
                </div>
              )}

              {mode === 'register' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5">
                      {t(authLocale, 'authOrgNameLabel')}
                    </label>
                    <input
                      required
                      minLength={2}
                      value={organizationName}
                      onChange={(e) => setOrganizationName(e.target.value)}
                      placeholder={t(authLocale, 'authOrgNamePlaceholder')}
                      className="w-full px-4 py-2.5 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5">
                      {t(authLocale, 'authFirstWorkspaceLabel')}
                    </label>
                    <input
                      required
                      minLength={2}
                      value={workspaceName}
                      onChange={(e) => setWorkspaceName(e.target.value)}
                      placeholder={t(authLocale, 'authFirstWorkspacePlaceholder')}
                      className="w-full px-4 py-2.5 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors"
                    />
                  </div>
                </div>
              )}

              {mode !== 'invite' && mode !== 'reset' && (
                <div>
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5">
                    {t(authLocale, 'authWorkEmailLabel')}
                  </label>
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    dir="ltr"
                    className="w-full px-4 py-2.5 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors"
                  />
                </div>
              )}

              {mode !== 'forgot' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-[12.5px] font-medium text-[#1d1d1f]">
                      {mode === 'invite' && inviteDetails?.accountExists
                        ? t(authLocale, 'authExistingPasswordLabel')
                        : mode === 'reset'
                          ? t(authLocale, 'authNewPasswordLabel')
                          : t(authLocale, 'authPasswordLabel')}
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => handleModeChange('forgot')}
                        className="text-[12px] font-medium text-[#0066cc] hover:underline"
                      >
                        {t(authLocale, 'authForgotPasswordLink')}
                      </button>
                    )}
                  </div>
                  <input
                    required
                    type="password"
                    minLength={mode === 'login' || inviteDetails?.accountExists ? 1 : 8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    dir="ltr"
                    className="w-full px-4 py-2.5 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors"
                  />
                </div>
              )}

              {mode === 'reset' && (
                <div>
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5">
                    {t(authLocale, 'authConfirmPasswordLabel')}
                  </label>
                  <input
                    required
                    type="password"
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    dir="ltr"
                    className="w-full px-4 py-2.5 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors"
                  />
                </div>
              )}

              {mode === 'register' && (
                <div className="space-y-4">
                  <OnboardingSetupFields
                    locale={authLocale}
                    countryCode={countryCode}
                    onCountryCodeChange={(code) => {
                      setUserTouchedCountry(true);
                      setCountryCode(code);
                    }}
                    businessTemplate={businessTemplate}
                    onBusinessTemplateChange={setBusinessTemplate}
                    selectedModules={selectedModules}
                    onSelectedModulesChange={setSelectedModules}
                    compact
                  />

                  <div className="space-y-1.5">
                    <label className="block text-[12.5px] font-medium text-[#1d1d1f]">
                      {t(authLocale, 'authWorkspaceDataLabel')}
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setIncludeDemoData(false)}
                        className={`px-3 py-2 text-[12px] font-medium rounded-[14px] border text-start transition-colors ${
                          !includeDemoData
                            ? 'border-[#0071e3] bg-[#0071e3]/5 text-[#0066cc]'
                            : 'border-[#d2d2d7] text-[#6e6e73] hover:border-[#86868b]'
                        }`}
                      >
                        <div className="font-medium text-[#1d1d1f]">
                          {t(authLocale, 'authDataCleanOption')}
                        </div>
                        <div className="text-[11px] text-[#6e6e73] mt-0.5 leading-snug">
                          {t(authLocale, 'authDataCleanHint')}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIncludeDemoData(true)}
                        className={`px-3 py-2 text-[12px] font-medium rounded-[14px] border text-start transition-colors ${
                          includeDemoData
                            ? 'border-[#0071e3] bg-[#0071e3]/5 text-[#0066cc]'
                            : 'border-[#d2d2d7] text-[#6e6e73] hover:border-[#86868b]'
                        }`}
                      >
                        <div className="font-medium text-[#1d1d1f]">
                          {t(authLocale, 'authDataDemoOption')}
                        </div>
                        <div className="text-[11px] text-[#6e6e73] mt-0.5 leading-snug">
                          {t(authLocale, 'authDataDemoHint')}
                        </div>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                {mode === 'invite' && inviteDetails && (
                  <button
                    type="button"
                    onClick={() => {
                      setInviteDetails(null);
                      clearAuthError();
                    }}
                    className="px-4 py-2.5 text-[13px] font-medium text-[#424245] bg-[#f5f5f7] rounded-full hover:text-[#1d1d1f]"
                  >
                    {t(authLocale, 'authChangeCodeBtn')}
                  </button>
                )}
                {(mode === 'forgot' || mode === 'reset') && (
                  <button
                    type="button"
                    onClick={() => handleModeChange('login')}
                    className="px-4 py-2.5 text-[13px] font-medium text-[#424245] bg-[#f5f5f7] rounded-full hover:text-[#1d1d1f]"
                  >
                    {t(authLocale, 'authBackToLoginBtn')}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={authBusy}
                  className="flex-1 py-2.5 px-5 text-[14px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.99] disabled:opacity-60 transition-all"
                >
                  {authBusy
                    ? t(authLocale, 'authConnecting')
                    : mode === 'register'
                      ? t(authLocale, 'authSubmitRegister')
                      : mode === 'login'
                        ? t(authLocale, 'authSubmitLogin')
                        : mode === 'forgot'
                          ? t(authLocale, 'authSendResetRequestBtn')
                          : mode === 'reset'
                            ? t(authLocale, 'authSubmitResetBtn')
                            : t(authLocale, 'authSubmitInvite')}
                </button>
              </div>
            </form>
          )}
        </div>

        <footer className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[12px] text-[#6e6e73]">
          {(
            [
              { slug: 'terms', fa: 'قوانین و مقررات', en: 'Terms of Service' },
              { slug: 'privacy', fa: 'حریم خصوصی', en: 'Privacy Policy' },
              { slug: 'contact', fa: 'تماس با ما', en: 'Contact' },
            ] as const
          ).map((item) => (
            <a
              key={item.slug}
              href={`/${item.slug}`}
              onClick={(e) => {
                e.preventDefault();
                try {
                  window.history.pushState({}, '', `/${item.slug}`);
                  window.dispatchEvent(new PopStateEvent('popstate'));
                } catch {
                  window.location.href = `/${item.slug}`;
                }
              }}
              className="hover:text-[#0071e3] transition-colors"
            >
              {authLocale === 'fa' ? item.fa : item.en}
            </a>
          ))}
        </footer>
      </div>
    </div>
  );
}
