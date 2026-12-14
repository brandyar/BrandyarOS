import { useEffect, useState } from 'react';
import { Cloud, Globe, HardDrive } from 'lucide-react';
import type { InviteInspection, ResetTokenInspection } from '../lib/api';
import {
  isTauriDesktop,
  setDesktopConnectionModeTauri,
} from '../lib/desktopBridge';
import { pickText } from '../lib/format';
import { t, tRoleName, translateError } from '../lib/i18n';
import { useWorkspace } from '../store/useWorkspaceStore';
import type { Locale } from '../types/os';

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
  const [preset, setPreset] = useState<'iran' | 'global'>(
    authLocale === 'fa' ? 'iran' : 'global',
  );
  const [userTouchedPreset, setUserTouchedPreset] = useState(false);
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

  const insideTauri = isTauriDesktop();
  const isDesktopLocal = Boolean(publicPlatformConfig?.isDesktop);
  const isFa = authLocale === 'fa';

  useEffect(() => {
    if (publicPlatformConfig?.cloudServerUrl && !cloudServerUrl) {
      setCloudServerUrl(publicPlatformConfig.cloudServerUrl);
    }
  }, [publicPlatformConfig?.cloudServerUrl, cloudServerUrl]);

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
      );
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Failed to switch desktop mode.',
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
    if (!userTouchedPreset) {
      setPreset(authLocale === 'fa' ? 'iran' : 'global');
    }
  }, [authLocale, userTouchedPreset]);

  const handleLanguageSwitch = (loc: Locale) => {
    setAuthLocale(loc);
    setUserTouchedPreset(false);
    setPreset(loc === 'fa' ? 'iran' : 'global');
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
        preset,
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
      <div className="lg:col-span-7 flex items-center justify-center p-6 sm:p-12">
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
            <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-[14px] bg-[#f5f5f7] border border-[#d2d2d7]/70 text-[12px]">
              <div className="flex items-center gap-1.5 text-[#424245] font-medium">
                {isDesktopLocal ? (
                  <HardDrive className="w-3.5 h-3.5 text-[#1d1d1f]" />
                ) : (
                  <Cloud className="w-3.5 h-3.5 text-[#0071e3]" />
                )}
                <span>
                  {isDesktopLocal
                    ? isFa
                      ? 'دسکتاپ — حالت آفلاین'
                      : 'Desktop — Offline Mode'
                    : isFa
                      ? 'دسکتاپ — حالت آنلاین ابری'
                      : 'Desktop — Online Cloud'}
                </span>
              </div>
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
                    ? 'ورود به نسخه آنلاین (پرو)'
                    : 'Switch to Online (Pro)'
                  : isFa
                    ? 'بازگشت به حالت آفلاین'
                    : 'Switch to Offline'}
              </button>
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
                  placeholder="https://app.brandyar.ir"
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
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="block text-[12.5px] font-medium text-[#1d1d1f]">
                      {t(authLocale, 'authStartingPresetLabel')}
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setUserTouchedPreset(true);
                          setPreset('iran');
                        }}
                        className={`px-3.5 py-2 text-[12.5px] font-medium rounded-full border transition-colors ${
                          preset === 'iran'
                            ? 'border-[#0071e3] bg-[#0071e3]/5 text-[#0066cc]'
                            : 'border-[#d2d2d7] text-[#6e6e73] hover:border-[#86868b]'
                        }`}
                      >
                        {t(authLocale, 'iranPresetShort')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setUserTouchedPreset(true);
                          setPreset('global');
                        }}
                        className={`px-3.5 py-2 text-[12.5px] font-medium rounded-full border transition-colors ${
                          preset === 'global'
                            ? 'border-[#0071e3] bg-[#0071e3]/5 text-[#0066cc]'
                            : 'border-[#d2d2d7] text-[#6e6e73] hover:border-[#86868b]'
                        }`}
                      >
                        {t(authLocale, 'globalPresetShort')}
                      </button>
                    </div>
                  </div>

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
