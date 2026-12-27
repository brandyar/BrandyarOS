import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  Cloud,
  Eye,
  EyeOff,
  Globe,
  HardDrive,
  Loader2,
  Settings2,
  Wifi,
} from 'lucide-react';
import type { InviteInspection, ResetTokenInspection } from '../lib/api';
import {
  getDesktopInfo,
  isTauriDesktop,
  parseInviteOrHostInput,
  probeLanHostTauri,
  setDesktopConnectionModeTauri,
  type DesktopConnectionMode,
} from '../lib/desktopBridge';
import { pickText } from '../lib/format';
import { t, tRoleName, translateError } from '../lib/i18n';
import {
  BUSINESS_TEMPLATES,
  detectBrowserRegionAndLocale,
  type OnboardingBusinessTemplateId,
} from '../lib/countries';
import { OnboardingSetupFields } from './OnboardingSetupFields';
import { useWorkspace } from '../store/useWorkspaceStore';
import type { Locale, ModuleId } from '../types/os';

const HERO_IMAGE_PATH =
  '/assets/images/hero_brandyar_workspace_1796713790028.jpg';
const BRAND_ICON_PATH = '/assets/aistudio/brandyar-icon_0e82e893.png';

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
  const [registerStep, setRegisterStep] = useState<1 | 2>(1);
  const [userTouchedMode, setUserTouchedMode] = useState(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [organizationName, setOrganizationName] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [showCustomWorkspaceName, setShowCustomWorkspaceName] = useState(false);

  const [detectedRegion] = useState(() => detectBrowserRegionAndLocale());
  const [countryCode, setCountryCode] = useState<string>(detectedRegion.countryCode);
  const [userTouchedCountry, setUserTouchedCountry] = useState(false);
  const [userTouchedLocale, setUserTouchedLocale] = useState(false);
  const [businessTemplate, setBusinessTemplate] =
    useState<OnboardingBusinessTemplateId>('service');
  const [selectedModules, setSelectedModules] = useState<ModuleId[]>([
    ...BUSINESS_TEMPLATES[0].modules,
  ]);
  const [teamSize, setTeamSize] = useState<string>('1-5');
  const [businessTaxId, setBusinessTaxId] = useState<string>('');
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
  const [brandIconFailed, setBrandIconFailed] = useState(false);

  // Desktop connection mode state
  const [cloudServerUrl, setCloudServerUrl] = useState('');
  const [showAdvancedServer, setShowAdvancedServer] = useState(false);
  const [switchingDesktopMode, setSwitchingDesktopMode] = useState(false);
  const [desktopConnMode, setDesktopConnMode] =
    useState<DesktopConnectionMode>('offline');
  const [showLanClientForm, setShowLanClientForm] = useState(false);
  const [lanHostInput, setLanHostInput] = useState('');
  const [lanHostUnreachableBanner, setLanHostUnreachableBanner] = useState(false);
  const [lanProbeStatus, setLanProbeStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const [confirmSwitchToCloud, setConfirmSwitchToCloud] = useState(false);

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
    !isLanClientDesktop &&
    (Boolean(publicPlatformConfig?.isDesktop) ||
      (insideTauri && isLoopbackOrigin && desktopConnMode !== 'online'));
  const isFa = authLocale === 'fa';

  const activeDesktopTab: DesktopConnectionMode = showLanClientForm
    ? 'lan_client'
    : isLanClientDesktop
      ? 'lan_client'
      : isDesktopLocal
        ? 'offline'
        : 'online';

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

  const handleSelectDesktopTab = async (
    target: DesktopConnectionMode,
    confirmedCloudSwitch = false,
  ) => {
    if (!insideTauri || switchingDesktopMode) return;
    setLocalError(null);

    if (target === 'lan_client') {
      setConfirmSwitchToCloud(false);
      setShowLanClientForm(true);
      return;
    }

    setShowLanClientForm(false);

    if (
      (target === 'offline' && isDesktopLocal && !isLanClientDesktop) ||
      (target === 'online' && !isDesktopLocal && !isLanClientDesktop)
    ) {
      setConfirmSwitchToCloud(false);
      return;
    }

    if (
      target === 'online' &&
      isDesktopLocal &&
      publicPlatformConfig?.isFirstRunBootstrap === false &&
      !confirmedCloudSwitch
    ) {
      setConfirmSwitchToCloud(true);
      return;
    }

    setConfirmSwitchToCloud(false);
    setSwitchingDesktopMode(true);
    try {
      await setDesktopConnectionModeTauri(
        target,
        cloudServerUrl.trim() || publicPlatformConfig?.cloudServerUrl || undefined,
        target === 'offline',
      );
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Failed to switch desktop mode.',
      );
      setSwitchingDesktopMode(false);
    }
  };

  const handleConnectLanClient = async () => {
    if (!insideTauri || !lanHostInput.trim()) return;
    const parsed = parseInviteOrHostInput(lanHostInput);
    const target = parsed.hostOrigin || lanHostInput.trim();

    setSwitchingDesktopMode(true);
    setLanProbeStatus(null);
    setLocalError(null);
    try {
      const probe = await probeLanHostTauri(target);
      if (!parsed.initialPath) {
        setLanHostInput(probe.normalizedUrl);
      }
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
      setLanProbeStatus({
        ok: true,
        message: isFa
          ? `اتصال به ${probe.normalizedUrl} برقرار شد. در حال انتقال...`
          : `Connected to ${probe.normalizedUrl}. Opening workspace...`,
      });
      await setDesktopConnectionModeTauri(
        'lan_client',
        undefined,
        true,
        probe.normalizedUrl,
        parsed.initialPath || undefined,
      );
    } catch (err) {
      setLanProbeStatus({
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : isFa
              ? 'اتصال به سرور شبکه داخلی ناموفق بود.'
              : 'Failed to connect to LAN host.',
      });
      setSwitchingDesktopMode(false);
    }
  };

  const registrationAllowed =
    publicPlatformConfig?.allowPublicRegistration ?? true;

  // Detect ?invite=<token>, ?reset=<token>, or ?mode=register in URL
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
      return;
    }

    if (params.get('mode') === 'register') {
      setUserTouchedMode(true);
      setMode('register');
      setRegisterStep(1);
    }
  }, [inspectInvite, inspectResetToken]);

  // Switch to Super Admin bootstrap on an empty first-run database
  useEffect(() => {
    if (!publicPlatformConfig) return;
    if (publicPlatformConfig.isFirstRunBootstrap && !userTouchedMode) {
      setMode('register');
      setRegisterStep(1);
      return;
    }
    if (!publicPlatformConfig.allowPublicRegistration && mode === 'register') {
      setMode('login');
    }
  }, [publicPlatformConfig, mode, userTouchedMode]);

  const resolveCountryForLocale = (loc: Locale): string => {
    const base = loc.toLowerCase().split('-')[0];
    if (base === 'fa') return 'IR';
    if (base === 'de') return 'DE';
    if (base === 'it') return 'IT';
    if (base === 'es') return 'ES';
    return detectedRegion.countryCode && detectedRegion.countryCode !== 'IR'
      ? detectedRegion.countryCode
      : 'US';
  };

  useEffect(() => {
    if (!userTouchedCountry) {
      setCountryCode(resolveCountryForLocale(authLocale));
    }
  }, [authLocale, userTouchedCountry, detectedRegion.countryCode]);

  const handleLanguageSwitch = (loc: Locale) => {
    setUserTouchedLocale(true);
    setAuthLocale(loc);
    if (!userTouchedCountry) {
      setCountryCode(resolveCountryForLocale(loc));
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
    setShowPassword(false);
    if (nextMode === 'register') setRegisterStep(1);
    if (nextMode !== 'forgot') setForgotSent(false);
    if (nextMode !== 'login') setResetSuccess(false);
    setMode(nextMode);
  };

  const handleAdvanceRegisterStep = () => {
    setLocalError(null);
    clearAuthError();
    if (fullName.trim().length < 2) {
      setLocalError(
        isFa
          ? 'لطفاً نام و نام خانوادگی خود را وارد کنید.'
          : 'Please enter your full name.',
      );
      return;
    }
    if (organizationName.trim().length < 2) {
      setLocalError(
        isFa
          ? 'لطفاً نام شرکت یا کسب‌وکار خود را وارد کنید.'
          : 'Please enter your company or business name.',
      );
      return;
    }
    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setLocalError(
        isFa
          ? 'لطفاً یک آدرس ایمیل معتبر وارد کنید.'
          : 'Please enter a valid email address.',
      );
      return;
    }
    if (password.length < 8) {
      setLocalError(
        isFa
          ? 'رمز عبور باید حداقل ۸ کاراکتر باشد.'
          : 'Password must be at least 8 characters.',
      );
      return;
    }
    setRegisterStep(2);
  };

  const handleVerifyInvite = async () => {
    const raw = inviteCode.trim();
    if (!raw) return;

    const parsed = parseInviteOrHostInput(raw);
    const token = parsed.token?.trim() || '';
    if (token.length < 10) {
      setInviteDetails(null);
      setInviteLookupError(
        isFa
          ? 'کد یا لینک دعوت معتبر نیست.'
          : 'Invalid invite code or link.',
      );
      return;
    }

    setCheckingInvite(true);
    setInviteLookupError(null);
    clearAuthError();
    try {
      if (
        insideTauri &&
        parsed.hostOrigin &&
        typeof window !== 'undefined' &&
        parsed.hostOrigin.toLowerCase() !== window.location.origin.toLowerCase()
      ) {
        const nextInitialPath =
          parsed.initialPath || `/?invite=${encodeURIComponent(token)}`;
        if (parsed.hostOrigin.toLowerCase().startsWith('https://')) {
          await setDesktopConnectionModeTauri(
            'online',
            parsed.hostOrigin,
            false,
            undefined,
            nextInitialPath,
          );
          return;
        }
        const probe = await probeLanHostTauri(parsed.hostOrigin);
        if (!probe.reachable) {
          setInviteDetails(null);
          setInviteLookupError(
            isFa
              ? `سیستم میزبان لینک دعوت (${probe.normalizedUrl}) در دسترس نیست. مطمئن شوید برندیار روی میزبان باز است و «شبکه داخلی (LAN)» فعال شده.`
              : `Invite host (${probe.normalizedUrl}) is unreachable. Make sure Brandyar is open on the host with LAN sharing enabled.`,
          );
          return;
        }
        await setDesktopConnectionModeTauri(
          'lan_client',
          undefined,
          true,
          probe.normalizedUrl,
          nextInitialPath,
        );
        return;
      }

      setInviteCode(token);
      const details = await inspectInvite(token);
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
      if (registerStep === 1) {
        handleAdvanceRegisterStep();
        return;
      }
      const effectiveOrg = organizationName.trim();
      const effectiveWs =
        showCustomWorkspaceName && workspaceName.trim().length >= 2
          ? workspaceName.trim()
          : effectiveOrg;

      await register({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        organizationName: effectiveOrg,
        workspaceName: effectiveWs,
        preset: countryCode === 'IR' ? 'iran' : 'global',
        countryCode,
        locale: authLocale,
        businessTemplate,
        enabledModules: selectedModules,
        teamSize,
        businessTaxId: businessTaxId.trim() || undefined,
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
      const normalizedToken =
        parseInviteOrHostInput(inviteCode).token || inviteCode.trim();
      await acceptInvite({
        token: normalizedToken,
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

  const rawBannerError =
    localError || authError || inviteLookupError || resetLookupError;

  const NextArrow = isFa ? ArrowLeft : ArrowRight;
  const PrevArrow = isFa ? ArrowRight : ArrowLeft;
  const showDesktopBootstrapChoice =
    insideTauri &&
    isDesktopLocal &&
    Boolean(publicPlatformConfig?.isFirstRunBootstrap) &&
    !userTouchedMode &&
    !showLanClientForm;

  const desktopModeDescription =
    activeDesktopTab === 'lan_client'
      ? isFa
        ? isLanClientDesktop
          ? `متصل به کامپیوتر میزبان شبکه دفتر (${typeof window !== 'undefined' ? window.location.host : lanHostInput}).`
          : 'برای اتصال به دیتابیس مشترک دفتر، آدرس شبکه کامپیوتر میزبان را وارد کنید.'
        : isLanClientDesktop
          ? `Connected to office LAN host (${typeof window !== 'undefined' ? window.location.host : lanHostInput}).`
          : 'Enter the LAN address of your office host computer to join your shared team database.'
      : activeDesktopTab === 'online'
        ? isFa
          ? 'اتصال مستقیم به سرور ابری برندیار با همگام‌سازی لحظه‌ای بین تمام دستگاه‌ها.'
          : 'Direct connection to Brandyar Cloud with real-time sync across every device.'
        : isFa
          ? 'اطلاعات روی همین کامپیوتر ذخیره می‌شود (رایگان تا ۳ کاربر در شبکه دفتر).'
          : 'Data stays on this computer (free for up to 3 users on your local office network).';

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#f5f5f7] text-[#1d1d1f] dark:bg-[#111113] dark:text-[#f5f5f7]">
      {/* Start Absolute Black Editorial Showcase */}
      <div className="lg:col-span-5 bg-black text-white p-8 sm:p-11 flex flex-col justify-between gap-8">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {!brandIconFailed && (
              <img
                src={BRAND_ICON_PATH}
                alt={instanceBrand}
                referrerPolicy="no-referrer"
                onError={() => setBrandIconFailed(true)}
                className="w-8 h-8 rounded-[9px] object-contain shrink-0"
              />
            )}
            <span className="font-display text-[20px] font-semibold tracking-tight whitespace-nowrap truncate">
              {instanceBrand}
            </span>
          </div>

          <div className="relative inline-flex items-center shrink-0">
            <Globe className="w-3.5 h-3.5 text-[#a1a1a6] pointer-events-none absolute start-3" />
            <select
              value={authLocale}
              onChange={(e) => handleLanguageSwitch(e.target.value as Locale)}
              aria-label={t(authLocale, 'languageLabel')}
              className="h-8 ps-8 pe-7 bg-[#272729] hover:bg-[#323236] text-white text-[12px] font-medium rounded-full border border-white/10 focus:outline-none focus:border-[#2997ff] appearance-none cursor-pointer transition-colors"
            >
              {[...languages]
                .sort((a, b) => (a.code === 'fa' ? 1 : b.code === 'fa' ? -1 : 0))
                .map((lang) => (
                  <option
                    key={lang.code}
                    value={lang.code}
                    className="bg-[#1c1c1e] text-white"
                  >
                    {lang.nameNative}
                  </option>
                ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-[#a1a1a6] pointer-events-none absolute end-2.5" />
          </div>
        </div>

        <div className="space-y-6">
          <div className="space-y-3">
            <div className="text-[13px] font-medium text-[#2997ff]">
              {insideTauri
                ? isFa
                  ? 'نسخه دسکتاپ برندیار'
                  : 'Brandyar Desktop'
                : t(authLocale, 'authTagline')}
            </div>
            <h1 className="font-display text-[30px] sm:text-[40px] font-semibold leading-[1.12] tracking-tight text-white">
              {t(authLocale, 'authHeroTitle')}
            </h1>
            <p className="text-[14.5px] text-[#a1a1a6] leading-relaxed max-w-md dark:text-[#8e8e93]">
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
              <div className="w-full h-full flex items-center justify-center text-[#6e6e73] font-display text-lg dark:text-[#a1a1a6]">
                {instanceBrand}
              </div>
            )}
          </div>

          {insideTauri && (
            <div className="grid grid-cols-3 gap-3 pt-1 border-t border-white/10 text-[12px]">
              <div className="space-y-1">
                <div className="font-medium text-white">
                  {isFa ? 'آفلاین و سریع' : 'Offline-First'}
                </div>
                <div className="text-[#86868b] leading-snug dark:text-[#8e8e93]">
                  {isFa ? 'دیتابیس امن روی سیستم شما' : 'Local database on your device'}
                </div>
              </div>
              <div className="space-y-1">
                <div className="font-medium text-white">
                  {isFa ? 'شبکه داخلی دفتر' : 'Office LAN'}
                </div>
                <div className="text-[#86868b] leading-snug dark:text-[#8e8e93]">
                  {isFa ? 'اتصال تیمی بدون اینترنت' : 'Multi-user office sync'}
                </div>
              </div>
              <div className="space-y-1">
                <div className="font-medium text-white">
                  {isFa ? 'ارتقا به کلود' : 'Cloud Ready'}
                </div>
                <div className="text-[#86868b] leading-snug dark:text-[#8e8e93]">
                  {isFa ? 'دسترسی از هر مکان و دستگاه' : 'Sync anywhere anytime'}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
          {publicPlatformConfig?.deploymentMode === 'cloud'
            ? t(authLocale, 'authCloudFooter')
            : t(authLocale, 'authSelfHostedFooter')}
        </div>
      </div>

      {/* End Clean Pale Stage + White 24px Auth Card */}
      <div className="lg:col-span-7 flex flex-col items-center justify-center p-5 sm:p-10">
        <div
          className={`w-full bg-white border border-[#d2d2d7]/80 rounded-[24px] p-6 sm:p-8 space-y-5 shadow-[0_12px_40px_rgba(0,0,0,0.06)] transition-all dark:bg-[#1c1c1e] dark:border-[#38383a]/80 ${
            mode === 'register' && !showDesktopBootstrapChoice
              ? 'max-w-[500px]'
              : 'max-w-[440px]'
          }`}
        >
          {/* Mobile-only compact header (hidden on lg+ to avoid duplicate language switcher) */}
          <div className="flex lg:hidden items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-display text-[17px] font-semibold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7]">
              {!brandIconFailed && (
                <img
                  src={BRAND_ICON_PATH}
                  alt={instanceBrand}
                  referrerPolicy="no-referrer"
                  className="w-6 h-6 rounded-[6px] object-contain"
                />
              )}
              <span>{instanceBrand}</span>
            </div>
            <div className="inline-flex items-center gap-1.5 ps-3 pe-2 py-1 bg-[#f5f5f7] border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e] dark:border-[#38383a]">
              <Globe className="w-3.5 h-3.5 text-[#6e6e73] shrink-0 dark:text-[#a1a1a6]" />
              <select
                aria-label={t(authLocale, 'languageLabel')}
                value={authLocale}
                onChange={(e) => handleLanguageSwitch(e.target.value as Locale)}
                className="bg-transparent text-[12px] font-medium text-[#1d1d1f] focus:outline-none pe-1 cursor-pointer dark:text-[#f5f5f7]"
              >
                {languages.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.nameNative}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Desktop 3-Mode Connection Selector (clean segmented control, only inside Tauri Desktop) */}
          {insideTauri && (
            <div className="rounded-[18px] bg-[#f5f5f7] p-3 space-y-2.5 dark:bg-[#2c2c2e]">
              <div className="grid grid-cols-3 gap-1 p-1 bg-[#e8e8ed]/90 rounded-full dark:bg-[#3a3a3c]/90">
                {(
                  [
                    {
                      id: 'offline' as const,
                      label: isFa ? 'آفلاین محلی' : 'Local',
                      Icon: HardDrive,
                    },
                    {
                      id: 'lan_client' as const,
                      label: isFa ? 'شبکه دفتر' : 'Office LAN',
                      Icon: Wifi,
                    },
                    {
                      id: 'online' as const,
                      label: isFa ? 'آنلاین ابری' : 'Cloud',
                      Icon: Cloud,
                    },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const active = activeDesktopTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      disabled={switchingDesktopMode}
                      onClick={() => void handleSelectDesktopTab(id)}
                      className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-[12px] font-medium rounded-full transition-all whitespace-nowrap disabled:opacity-50 ${
                        active
                          ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                          : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                      }`}
                    >
                      {switchingDesktopMode && active ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0071e3] shrink-0 dark:text-[#2997ff]" />
                      ) : (
                        <Icon
                          className={`w-3.5 h-3.5 shrink-0 ${
                            active
                              ? id === 'online'
                                ? 'text-[#0071e3] dark:text-[#2997ff]'
                                : id === 'lan_client'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-[#1d1d1f] dark:text-[#f5f5f7]'
                              : ''
                          }`}
                        />
                      )}
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <p className="text-[11.5px] text-[#6e6e73] leading-relaxed dark:text-[#a1a1a6]">
                  {desktopModeDescription}
                </p>
                {isLanClientDesktop && !showLanClientForm && (
                  <button
                    type="button"
                    onClick={() => setShowLanClientForm(true)}
                    className="text-[11.5px] font-medium text-[#0066cc] hover:underline whitespace-nowrap shrink-0 dark:text-[#2997ff]"
                  >
                    {isFa ? 'تغییر آدرس میزبان' : 'Change host'}
                  </button>
                )}
              </div>

              {confirmSwitchToCloud && (
                <div className="p-3 rounded-[12px] bg-amber-50 border border-amber-200 text-amber-950 text-[11.5px] space-y-2 dark:bg-amber-500/15 dark:border-amber-500/30 dark:text-amber-300">
                  <div className="leading-relaxed">
                    {isFa
                      ? 'با انتقال به کلود آنلاین، سرور محلی و دسترسی همکاران روی شبکه داخلی متوقف می‌شود. ادامه می‌دهید؟'
                      : 'Switching to Online Cloud stops the local server and disconnects any LAN teammates. Continue?'}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={switchingDesktopMode}
                      onClick={() => void handleSelectDesktopTab('online', true)}
                      className="px-3 py-1 rounded-full text-[11.5px] font-medium bg-[#0071e3] text-white hover:bg-[#0077ed] disabled:opacity-50"
                    >
                      {isFa ? 'بله، برو به کلود' : 'Switch to Cloud'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmSwitchToCloud(false)}
                      className="px-3 py-1 rounded-full text-[11.5px] font-medium bg-white border border-amber-300 text-amber-900 hover:bg-amber-100/50 dark:bg-[#1c1c1e] dark:border-amber-500/30 dark:text-amber-300 dark:hover:bg-amber-500/25"
                    >
                      {isFa ? 'ماندن در سرور محلی' : 'Stay Local'}
                    </button>
                  </div>
                </div>
              )}

              {lanHostUnreachableBanner && (
                <div className="p-2.5 rounded-[12px] bg-amber-50 border border-amber-200 text-amber-900 text-[11.5px] flex items-start gap-2 dark:bg-amber-500/15 dark:border-amber-500/30 dark:text-amber-300">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
                  <span>
                    {isFa
                      ? 'کامپیوتر میزبان شبکه داخلی در دسترس نبود؛ فعلاً روی سیستم محلی باز شده است. پس از روشن شدن میزبان، دوباره متصل شوید.'
                      : 'Your saved office LAN host was unreachable at startup, so the app opened locally. Retry once the host is online.'}
                  </span>
                </div>
              )}

              {showLanClientForm && (
                <div className="pt-2.5 border-t border-[#d2d2d7]/70 space-y-2 dark:border-[#38383a]/70">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={lanHostInput}
                      onChange={(e) => {
                        setLanHostInput(e.target.value);
                        setLanProbeStatus(null);
                      }}
                      onKeyDown={(e) => {
                        if (
                          e.key === 'Enter' &&
                          lanHostInput.trim() &&
                          !switchingDesktopMode
                        ) {
                          e.preventDefault();
                          void handleConnectLanClient();
                        }
                      }}
                      placeholder={
                        isFa
                          ? '192.168.1.42:38420 یا لینک کامل دعوت'
                          : '192.168.1.42:38420 or full invite link'
                      }
                      className="flex-1 min-w-0 px-3.5 py-2 text-[12.5px] font-mono bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                    />
                    <button
                      type="button"
                      disabled={switchingDesktopMode || !lanHostInput.trim()}
                      onClick={() => void handleConnectLanClient()}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-[12px] font-medium bg-[#1d1d1f] hover:bg-[#333336] text-white rounded-full whitespace-nowrap shrink-0 disabled:opacity-50 transition-colors dark:bg-[#f5f5f7] dark:hover:bg-white dark:text-[#1d1d1f]"
                    >
                      {switchingDesktopMode && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      )}
                      <span>{isFa ? 'بررسی و اتصال' : 'Verify & Connect'}</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-[#6e6e73] px-1 leading-relaxed dark:text-[#a1a1a6]">
                    {isFa
                      ? 'آدرس IP سیستم میزبان یا لینک کامل دعوت را وارد کنید تا بلافاصله به دیتابیس دفتر متصل شوید.'
                      : 'Enter the host IP:port or paste a full invite URL from your host to connect right away.'}
                  </p>
                  {lanProbeStatus && (
                    <div
                      className={`p-2.5 rounded-[10px] text-[11.5px] flex items-start gap-1.5 ${
                        lanProbeStatus.ok
                          ? 'bg-emerald-50 border border-emerald-200 text-emerald-800 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300'
                          : 'bg-rose-50 border border-rose-200 text-rose-700 dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-400'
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

          {/* First-run Desktop role selection so teammates aren't pushed into creating a new org */}
          {showDesktopBootstrapChoice ? (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-[22px] font-semibold text-[#1d1d1f] leading-snug dark:text-[#f5f5f7]">
                  {isFa
                    ? 'به برندیار دسکتاپ خوش آمدید'
                    : 'Welcome to Brandyar Desktop'}
                </h2>
                <p className="text-[13px] text-[#6e6e73] mt-1 leading-relaxed dark:text-[#a1a1a6]">
                  {isFa
                    ? 'نحوه استفاده از برنامه روی این سیستم را انتخاب کنید.'
                    : 'Choose how you want to set up Brandyar on this computer.'}
                </p>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setUserTouchedMode(true);
                    setMode('register');
                    setRegisterStep(1);
                  }}
                  className="w-full flex items-center gap-3.5 p-4 text-start rounded-[16px] border border-[#d2d2d7] bg-white hover:border-[#0071e3] hover:bg-[#0071e3]/[0.03] transition-all group dark:border-[#38383a] dark:bg-[#1c1c1e]"
                >
                  <div className="w-10 h-10 rounded-[12px] bg-[#f5f5f7] group-hover:bg-[#0071e3]/10 flex items-center justify-center shrink-0 transition-colors dark:bg-[#2c2c2e]">
                    <Building2 className="w-5 h-5 text-[#1d1d1f] group-hover:text-[#0071e3] dark:text-[#f5f5f7]" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {isFa
                        ? 'راه‌اندازی سازمان جدید (سیستم میزبان)'
                        : 'Set up a new organization (Host)'}
                    </div>
                    <div className="text-[12px] text-[#6e6e73] mt-0.5 leading-snug dark:text-[#a1a1a6]">
                      {isFa
                        ? 'ایجاد فضای کاری و حساب مدیر اصلی روی همین سیستم'
                        : 'Create the first owner account and local database here.'}
                    </div>
                  </div>
                  <NextArrow className="w-4 h-4 text-[#86868b] group-hover:text-[#0071e3] shrink-0 dark:text-[#8e8e93]" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setUserTouchedMode(true);
                    setShowLanClientForm(true);
                    setMode('login');
                  }}
                  className="w-full flex items-center gap-3.5 p-4 text-start rounded-[16px] border border-[#d2d2d7] bg-white hover:border-[#0071e3] hover:bg-[#0071e3]/[0.03] transition-all group dark:border-[#38383a] dark:bg-[#1c1c1e]"
                >
                  <div className="w-10 h-10 rounded-[12px] bg-[#f5f5f7] group-hover:bg-[#0071e3]/10 flex items-center justify-center shrink-0 transition-colors dark:bg-[#2c2c2e]">
                    <Wifi className="w-5 h-5 text-[#1d1d1f] group-hover:text-[#0071e3] dark:text-[#f5f5f7]" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {isFa
                        ? 'پیوستن به همکاران در شبکه دفتر'
                        : 'Join an office team on LAN'}
                    </div>
                    <div className="text-[12px] text-[#6e6e73] mt-0.5 leading-snug dark:text-[#a1a1a6]">
                      {isFa
                        ? 'اتصال به کامپیوتر میزبان و ورود با حساب یا لینک دعوت'
                        : 'Connect to the host computer with an account or invite link.'}
                    </div>
                  </div>
                  <NextArrow className="w-4 h-4 text-[#86868b] group-hover:text-[#0071e3] shrink-0 dark:text-[#8e8e93]" />
                </button>
              </div>

              <div className="pt-1 flex items-center justify-between gap-3 text-[12px]">
                <button
                  type="button"
                  onClick={() => handleModeChange('invite')}
                  className="font-medium text-[#0066cc] hover:underline dark:text-[#2997ff]"
                >
                  {isFa ? 'لینک یا کد دعوت دارم' : 'I have an invite link'}
                </button>
                <button
                  type="button"
                  onClick={() => handleModeChange('login')}
                  className="text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                >
                  {isFa ? 'ورود با حساب موجود' : 'Sign in instead'}
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Auth Mode Tabs (Login / Register / Invite) */}
          <div className="space-y-4">
            <div
              className={`grid gap-1 p-1 bg-[#f5f5f7] rounded-full dark:bg-[#2c2c2e] ${
                registrationAllowed ? 'grid-cols-3' : 'grid-cols-2'
              }`}
            >
              <button
                type="button"
                onClick={() => handleModeChange('login')}
                className={`py-2 px-2 text-[12.5px] font-medium rounded-full transition-all whitespace-nowrap ${
                  mode === 'login'
                    ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                    : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                }`}
              >
                {t(authLocale, 'authTabLogin')}
              </button>
              {registrationAllowed && (
                <button
                  type="button"
                  onClick={() => handleModeChange('register')}
                  className={`py-2 px-2 text-[12.5px] font-medium rounded-full transition-all whitespace-nowrap ${
                    mode === 'register'
                      ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                      : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                  }`}
                >
                  {t(authLocale, 'authTabRegister')}
                </button>
              )}
              <button
                type="button"
                onClick={() => handleModeChange('invite')}
                className={`py-2 px-2 text-[12.5px] font-medium rounded-full transition-all whitespace-nowrap ${
                  mode === 'invite'
                    ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                    : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                }`}
              >
                {t(authLocale, 'authTabInvite')}
              </button>
            </div>

            <div>
              <h2 className="font-display text-[22px] font-semibold text-[#1d1d1f] leading-snug dark:text-[#f5f5f7]">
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
              <p className="text-[13px] text-[#6e6e73] mt-1 leading-relaxed dark:text-[#a1a1a6]">
                {mode === 'register'
                  ? registerStep === 1
                    ? isFa
                      ? 'مشخصات حساب و نام کسب‌وکار خود را وارد کنید.'
                      : 'Enter your account details and business name to get started.'
                    : isFa
                      ? 'کشور، واحد پول و نوع کسب‌وکار را برای شخصی‌سازی فضای کاری انتخاب کنید.'
                      : 'Choose your region and business focus to tailor your initial workspace.'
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

            {/* Clean 2-Step Registration Progress Indicator */}
            {mode === 'register' && (
              <div className="space-y-2 pt-0.5">
                <div className="flex items-center justify-between text-[12px]">
                  <button
                    type="button"
                    onClick={() => setRegisterStep(1)}
                    className={`inline-flex items-center gap-1.5 font-medium transition-colors ${
                      registerStep === 1
                        ? 'text-[#1d1d1f] dark:text-[#f5f5f7]'
                        : 'text-[#0066cc] hover:underline dark:text-[#2997ff]'
                    }`}
                  >
                    {registerStep === 2 ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <span className="tabular-nums text-[#0071e3] dark:text-[#2997ff]">1.</span>
                    )}
                    <span>{isFa ? 'اطلاعات حساب' : 'Account Details'}</span>
                  </button>
                  <span className="text-[#d2d2d7]" aria-hidden="true">
                    ·
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 font-medium ${
                      registerStep === 2 ? 'text-[#1d1d1f] dark:text-[#f5f5f7]' : 'text-[#86868b] dark:text-[#8e8e93]'
                    }`}
                  >
                    <span
                      className={`tabular-nums ${
                        registerStep === 2 ? 'text-[#0071e3] dark:text-[#2997ff]' : 'text-[#86868b] dark:text-[#8e8e93]'
                      }`}
                    >
                      2.
                    </span>
                    <span>{isFa ? 'تنظیم فضای کاری' : 'Workspace Setup'}</span>
                  </span>
                </div>
                <div className="h-1 w-full bg-[#ebebef] dark:bg-[#38383a] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0071e3] rounded-full transition-all duration-200"
                    style={{ width: registerStep === 1 ? '50%' : '100%' }}
                  />
                </div>
              </div>
            )}
          </div>

          {resetSuccess && mode === 'login' && (
            <div className="p-3.5 text-[13px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-[14px] dark:text-emerald-300 dark:bg-emerald-500/15 dark:border-emerald-500/30">
              {t(authLocale, 'authResetSuccessBanner')}
            </div>
          )}

          {rawBannerError && (
            <div className="p-3.5 text-[13px] text-rose-700 bg-rose-50 border border-rose-200 rounded-[14px] flex items-start gap-2 dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
              <span>{translateError(authLocale, rawBannerError)}</span>
            </div>
          )}

          {mode === 'reset' && checkingReset && (
            <div className="py-6 text-center text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
              {t(authLocale, 'authVerifyingResetToken')}
            </div>
          )}

          {mode === 'reset' && !checkingReset && !resetDetails && (
            <button
              type="button"
              onClick={() => handleModeChange('login')}
              className="w-full py-2.5 px-5 text-[14px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-[#86868b] dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a] dark:hover:border-[#636366]"
            >
              {t(authLocale, 'authBackToLoginBtn')}
            </button>
          )}

          {mode === 'forgot' && forgotSent && (
            <div className="space-y-4">
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-[14px] space-y-1.5 dark:bg-emerald-500/15 dark:border-emerald-500/30">
                <div className="text-[14px] font-semibold text-emerald-900 dark:text-emerald-300">
                  {t(authLocale, 'authForgotSentTitle')}
                </div>
                <p className="text-[13px] text-emerald-800 leading-relaxed dark:text-emerald-300">
                  {t(authLocale, 'authForgotSentDesc')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleModeChange('login')}
                className="w-full py-2.5 px-5 text-[14px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-[#86868b] dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a] dark:hover:border-[#636366]"
              >
                {t(authLocale, 'authBackToLoginBtn')}
              </button>
            </div>
          )}

          {mode === 'invite' && !inviteDetails && (
            <div className="space-y-4">
              {insideTauri && (
                <p className="text-[11.5px] text-[#6e6e73] leading-relaxed dark:text-[#a1a1a6]">
                  {isLanClientDesktop
                    ? isFa
                      ? `دعوت‌نامه روی میزبان دفتر (${typeof window !== 'undefined' ? window.location.host : ''}) بررسی می‌شود.`
                      : `Invitations are verified against your office host (${typeof window !== 'undefined' ? window.location.host : ''}).`
                    : isDesktopLocal
                      ? isFa
                        ? 'در حال حاضر روی سیستم محلی هستید. برای پیوستن به شبکه دفتر، کل لینک دعوت (شامل آدرس IP میزبان) را وارد کنید تا خودکار متصل شوید.'
                        : 'Currently on your local device. To join an office LAN team, paste the full invite link (including host IP) to connect automatically.'
                      : isFa
                        ? 'کد دعوت یا لینک کامل دعوت را جای‌گذاری کنید.'
                        : 'Paste your invitation code or full invite link.'}
                </p>
              )}
              <div>
                <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                  {t(authLocale, 'authInviteCodeLabel')}
                </label>
                <input
                  value={inviteCode}
                  onChange={(e) => {
                    setInviteCode(e.target.value);
                    setInviteLookupError(null);
                  }}
                  onKeyDown={(e) => {
                    if (
                      e.key === 'Enter' &&
                      !checkingInvite &&
                      inviteCode.trim().length >= 10
                    ) {
                      e.preventDefault();
                      void handleVerifyInvite();
                    }
                  }}
                  placeholder={
                    isFa
                      ? 'کد دعوت یا لینک کامل دعوت (http://192.168...) را وارد کنید'
                      : 'Paste invite code or full link (http://192.168...)'
                  }
                  dir="ltr"
                  className="w-full px-4 py-2.5 text-[14px] font-mono text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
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
                <div className="p-4 bg-[#f5f5f7] rounded-[14px] space-y-1 text-[13px] dark:bg-[#2c2c2e]">
                  <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {resetDetails.fullName}
                  </div>
                  <div className="font-mono text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    {resetDetails.emailMasked}
                  </div>
                </div>
              )}

              {mode === 'invite' && inviteDetails && (
                <div className="p-4 bg-[#f5f5f7] rounded-[14px] space-y-1.5 text-[13px] dark:bg-[#2c2c2e]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#6e6e73] dark:text-[#a1a1a6]">
                      {t(authLocale, 'authOrgWorkspaceLabel')}
                    </span>
                    <span className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {pickText(inviteDetails.organizationName, authLocale)} ·{' '}
                      {pickText(inviteDetails.workspaceName, authLocale)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#6e6e73] dark:text-[#a1a1a6]">
                      {t(authLocale, 'authInvitedEmailLabel')}
                    </span>
                    <span className="font-mono text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {inviteDetails.email}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#6e6e73] dark:text-[#a1a1a6]">
                      {t(authLocale, 'authAssignedRoleLabel')}
                    </span>
                    <span className="font-medium text-[#0066cc] dark:text-[#2997ff]">
                      {tRoleName(authLocale, inviteDetails.role)}
                    </span>
                  </div>
                </div>
              )}

              {/* REGISTER STEP 1 — Calm 4-field Account Setup */}
              {mode === 'register' && registerStep === 1 && (
                <div className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                        {t(authLocale, 'authFullNameLabel')}
                      </label>
                      <input
                        required
                        minLength={2}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder={t(authLocale, 'authFullNamePlaceholder')}
                        className="w-full px-4 py-2.5 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                      />
                    </div>
                    <div>
                      <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                        {t(authLocale, 'authOrgNameLabel')}
                      </label>
                      <input
                        required
                        minLength={2}
                        value={organizationName}
                        onChange={(e) => setOrganizationName(e.target.value)}
                        placeholder={t(authLocale, 'authOrgNamePlaceholder')}
                        className="w-full px-4 py-2.5 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                      {t(authLocale, 'authWorkEmailLabel')}
                    </label>
                    <input
                      required
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@company.com"
                      dir="ltr"
                      className="w-full px-4 py-2.5 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-[12.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {t(authLocale, 'authPasswordLabel')}
                      </label>
                      <span className="text-[11.5px] text-[#86868b] dark:text-[#8e8e93]">
                        {isFa ? 'حداقل ۸ کاراکتر' : 'Min. 8 characters'}
                      </span>
                    </div>
                    <div className="relative">
                      <input
                        required
                        type={showPassword ? 'text' : 'password'}
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        dir="ltr"
                        className="w-full ps-4 pe-10 py-2.5 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute end-3 top-1/2 -translate-y-1/2 p-1 text-[#86868b] hover:text-[#1d1d1f] dark:text-[#8e8e93] dark:hover:text-[#f5f5f7]"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* REGISTER STEP 2 — Business Setup & Data Preference */}
              {mode === 'register' && registerStep === 2 && (
                <div className="space-y-4">
                  {/* Compact Step 1 Summary Strip */}
                  <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-[14px] bg-[#f5f5f7] text-[12px] dark:bg-[#2c2c2e]">
                    <div className="min-w-0 truncate text-[#424245] dark:text-[#d1d1d6]">
                      <span className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {organizationName.trim()}
                      </span>
                      <span className="mx-1.5 text-[#86868b] dark:text-[#8e8e93]">·</span>
                      <span dir="ltr" className="font-mono text-[11.5px]">
                        {email.trim()}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setRegisterStep(1)}
                      className="text-[11.5px] font-medium text-[#0066cc] hover:underline shrink-0 dark:text-[#2997ff]"
                    >
                      {isFa ? 'ویرایش' : 'Edit'}
                    </button>
                  </div>

                  <OnboardingSetupFields
                    locale={authLocale}
                    countryCode={countryCode}
                    onCountryCodeChange={(code) => {
                      setUserTouchedCountry(true);
                      setCountryCode(code);
                      if (code === 'IR' && !userTouchedLocale) {
                        setAuthLocale('fa');
                      }
                    }}
                    businessTemplate={businessTemplate}
                    onBusinessTemplateChange={setBusinessTemplate}
                    selectedModules={selectedModules}
                    onSelectedModulesChange={setSelectedModules}
                    teamSize={teamSize}
                    onTeamSizeChange={setTeamSize}
                    businessTaxId={businessTaxId}
                    onBusinessTaxIdChange={setBusinessTaxId}
                    compact
                  />

                  <div className="space-y-1.5">
                    <label className="block text-[12.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {t(authLocale, 'authWorkspaceDataLabel')}
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setIncludeDemoData(false)}
                        className={`px-3 py-2 text-[12px] font-medium rounded-[14px] border text-start transition-colors ${
                          !includeDemoData
                            ? 'border-[#0071e3] bg-[#0071e3]/5 text-[#0066cc] dark:text-[#2997ff]'
                            : 'border-[#d2d2d7] text-[#6e6e73] hover:border-[#86868b] dark:border-[#38383a] dark:text-[#a1a1a6] dark:hover:border-[#636366]'
                        }`}
                      >
                        <div className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {t(authLocale, 'authDataCleanOption')}
                        </div>
                        <div className="text-[11px] text-[#6e6e73] mt-0.5 leading-snug dark:text-[#a1a1a6]">
                          {t(authLocale, 'authDataCleanHint')}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIncludeDemoData(true)}
                        className={`px-3 py-2 text-[12px] font-medium rounded-[14px] border text-start transition-colors ${
                          includeDemoData
                            ? 'border-[#0071e3] bg-[#0071e3]/5 text-[#0066cc] dark:text-[#2997ff]'
                            : 'border-[#d2d2d7] text-[#6e6e73] hover:border-[#86868b] dark:border-[#38383a] dark:text-[#a1a1a6] dark:hover:border-[#636366]'
                        }`}
                      >
                        <div className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {t(authLocale, 'authDataDemoOption')}
                        </div>
                        <div className="text-[11px] text-[#6e6e73] mt-0.5 leading-snug dark:text-[#a1a1a6]">
                          {t(authLocale, 'authDataDemoHint')}
                        </div>
                      </button>
                    </div>
                  </div>

                  {/* Optional separate Workspace Name (hidden by default to reduce clutter) */}
                  <div>
                    <button
                      type="button"
                      onClick={() => setShowCustomWorkspaceName((v) => !v)}
                      className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                    >
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform ${
                          showCustomWorkspaceName ? 'rotate-180' : ''
                        }`}
                      />
                      <span>
                        {isFa
                          ? 'تعیین نام جداگانه برای اولین فضای کاری (اختیاری)'
                          : 'Set a separate name for your first workspace (optional)'}
                      </span>
                    </button>
                    {showCustomWorkspaceName && (
                      <input
                        minLength={2}
                        value={workspaceName}
                        onChange={(e) => setWorkspaceName(e.target.value)}
                        placeholder={
                          organizationName.trim() ||
                          t(authLocale, 'authFirstWorkspacePlaceholder')
                        }
                        className="mt-2 w-full px-4 py-2 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                      />
                    )}
                  </div>
                </div>
              )}

              {/* NON-REGISTER FIELDS (Login / Invite / Forgot / Reset) */}
              {mode === 'invite' && inviteDetails && !inviteDetails.accountExists && (
                <div>
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(authLocale, 'authFullNameLabel')}
                  </label>
                  <input
                    required
                    minLength={2}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={t(authLocale, 'authFullNamePlaceholder')}
                    className="w-full px-4 py-2.5 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
              )}

              {(mode === 'login' || mode === 'forgot') && (
                <div>
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(authLocale, 'authWorkEmailLabel')}
                  </label>
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    dir="ltr"
                    className="w-full px-4 py-2.5 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
              )}

              {(mode === 'login' || mode === 'invite' || mode === 'reset') && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-[12.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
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
                        className="text-[12px] font-medium text-[#0066cc] hover:underline dark:text-[#2997ff]"
                      >
                        {t(authLocale, 'authForgotPasswordLink')}
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      required
                      type={showPassword ? 'text' : 'password'}
                      minLength={
                        mode === 'login' || inviteDetails?.accountExists ? 1 : 8
                      }
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      dir="ltr"
                      className="w-full ps-4 pe-10 py-2.5 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute end-3 top-1/2 -translate-y-1/2 p-1 text-[#86868b] hover:text-[#1d1d1f] dark:text-[#8e8e93] dark:hover:text-[#f5f5f7]"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              {mode === 'reset' && (
                <div>
                  <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                    {t(authLocale, 'authConfirmPasswordLabel')}
                  </label>
                  <input
                    required
                    type={showPassword ? 'text' : 'password'}
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    dir="ltr"
                    className="w-full px-4 py-2.5 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
              )}

              {/* Form Actions */}
              <div className="flex items-center gap-2 pt-1">
                {mode === 'register' && registerStep === 2 && (
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => setRegisterStep(1)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-[13px] font-medium text-[#424245] bg-[#f5f5f7] rounded-full hover:text-[#1d1d1f] whitespace-nowrap dark:text-[#d1d1d6] dark:bg-[#2c2c2e] dark:hover:text-[#f5f5f7]"
                  >
                    <PrevArrow className="w-3.5 h-3.5" />
                    <span>{isFa ? 'قبلی' : 'Back'}</span>
                  </button>
                )}
                {mode === 'invite' && inviteDetails && (
                  <button
                    type="button"
                    onClick={() => {
                      setInviteDetails(null);
                      clearAuthError();
                    }}
                    className="px-4 py-2.5 text-[13px] font-medium text-[#424245] bg-[#f5f5f7] rounded-full hover:text-[#1d1d1f] dark:text-[#d1d1d6] dark:bg-[#2c2c2e] dark:hover:text-[#f5f5f7]"
                  >
                    {t(authLocale, 'authChangeCodeBtn')}
                  </button>
                )}
                {(mode === 'forgot' || mode === 'reset') && (
                  <button
                    type="button"
                    onClick={() => handleModeChange('login')}
                    className="px-4 py-2.5 text-[13px] font-medium text-[#424245] bg-[#f5f5f7] rounded-full hover:text-[#1d1d1f] dark:text-[#d1d1d6] dark:bg-[#2c2c2e] dark:hover:text-[#f5f5f7]"
                  >
                    {t(authLocale, 'authBackToLoginBtn')}
                  </button>
                )}

                <button
                  type="submit"
                  disabled={authBusy}
                  className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-5 text-[14px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.99] disabled:opacity-60 transition-all"
                >
                  {authBusy ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{t(authLocale, 'authConnecting')}</span>
                    </>
                  ) : mode === 'register' && registerStep === 1 ? (
                    <>
                      <span>
                        {isFa ? 'ادامه و تنظیم فضای کاری' : 'Continue to Setup'}
                      </span>
                      <NextArrow className="w-4 h-4" />
                    </>
                  ) : mode === 'register' ? (
                    <span>{t(authLocale, 'authSubmitRegister')}</span>
                  ) : mode === 'login' ? (
                    <span>{t(authLocale, 'authSubmitLogin')}</span>
                  ) : mode === 'forgot' ? (
                    <span>{t(authLocale, 'authSendResetRequestBtn')}</span>
                  ) : mode === 'reset' ? (
                    <span>{t(authLocale, 'authSubmitResetBtn')}</span>
                  ) : (
                    <span>{t(authLocale, 'authSubmitInvite')}</span>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* Quiet collapsible Advanced Server URL override (only in Desktop Local mode, tucked cleanly out of the way) */}
          {isDesktopLocal && mode === 'register' && (
            <div className="pt-2 border-t border-[#f0f0f3] dark:border-[#2c2c2e]">
              <button
                type="button"
                onClick={() => setShowAdvancedServer((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-[11.5px] text-[#6e6e73] hover:text-[#1d1d1f] transition-colors dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span>
                  {isFa
                    ? 'تنظیمات پیشرفته سرور همگام‌سازی'
                    : 'Advanced sync server settings'}
                </span>
              </button>

              {showAdvancedServer && (
                <div className="mt-2.5 space-y-1.5">
                  <p className="text-[11.5px] text-[#6e6e73] leading-relaxed dark:text-[#a1a1a6]">
                    {isFa
                      ? 'به‌صورت پیش‌فرض حساب شما با سرور مرکزی برندیار همگام می‌شود. در صورت استفاده از سرور اختصاصی، آدرس آن را وارد کنید:'
                      : 'Accounts sync with the central Brandyar server by default. Override only if using a custom self-hosted server:'}
                  </p>
                  <input
                    type="url"
                    dir="ltr"
                    value={cloudServerUrl}
                    onChange={(e) => setCloudServerUrl(e.target.value)}
                    placeholder="https://my.brandyar.com"
                    className="w-full px-3.5 py-2 text-[12.5px] font-mono bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
              )}
            </div>
          )}
            </>
          )}
        </div>

        <footer className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
          {(
            [
              { slug: 'terms', fa: 'قوانین و مقررات', en: 'Terms of Service' },
              { slug: 'privacy', fa: 'حریم خصوصی', en: 'Privacy Policy' },
              { slug: 'dpa', fa: 'توافق‌نامه پردازش داده (GDPR)', en: 'GDPR & DPA' },
              { slug: 'cookies', fa: 'سیاست کوکی‌ها', en: 'Cookie Policy' },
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
              className="hover:text-[#0071e3] transition-colors dark:hover:text-[#2997ff]"
            >
              {authLocale === 'fa' ? item.fa : item.en}
            </a>
          ))}
        </footer>
      </div>
    </div>
  );
}
