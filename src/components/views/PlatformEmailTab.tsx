import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  Save,
  Send,
  Server,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  apiGetPlatformEmailSettings,
  apiSendPlatformTestEmail,
  apiUpdatePlatformEmailSettings,
  type PlatformEmailProvider,
  type PlatformEmailSettingsView,
} from '../../lib/api';
import { formatDate } from '../../lib/format';
import { useWorkspace } from '../../store/useWorkspaceStore';

interface ProviderMeta {
  id: PlatformEmailProvider;
  nameFa: string;
  nameEn: string;
  badgeFa?: string;
  badgeEn?: string;
  descFa: string;
  descEn: string;
  hintFa: string;
  hintEn: string;
  keyLabelFa: string;
  keyLabelEn: string;
  keyPlaceholder: string;
}

const PROVIDERS: ProviderMeta[] = [
  {
    id: 'sender',
    nameFa: 'Sender.net',
    nameEn: 'Sender.net',
    badgeFa: 'پیشنهادی',
    badgeEn: 'Recommended',
    descFa: 'ارسال مستقیم از طریق API v2 سرویس Sender.net',
    descEn: 'Direct transactional API v2 via Sender.net',
    hintFa:
      'در پنل Sender.net به بخش Settings → API access tokens بروید و توکن را اینجا وارد کنید. دامنه ایمیل فرستنده (SPF/DKIM) باید در Sender تایید شده باشد.',
    hintEn:
      'Create an API access token in Sender.net under Settings → API access tokens, and verify your sending domain (SPF/DKIM).',
    keyLabelFa: 'توکن API سرویس Sender.net',
    keyLabelEn: 'Sender.net API Access Token',
    keyPlaceholder: 'eyJ0eXAiOiJKV1Qi...',
  },
  {
    id: 'resend',
    nameFa: 'Resend',
    nameEn: 'Resend',
    descFa: 'ارسال سریع ایمیل‌های تراکنشی از طریق Resend API',
    descEn: 'Modern transactional email delivery via Resend API',
    hintFa:
      'کلید API را از پنل Resend (بخش API Keys) ایجاد کرده و دامنه فرستنده را در بخش Domains تایید کنید.',
    hintEn:
      'Generate an API key from Resend → API Keys and verify your sending domain.',
    keyLabelFa: 'کلید API سرویس Resend',
    keyLabelEn: 'Resend API Key',
    keyPlaceholder: 're_...',
  },
  {
    id: 'brevo',
    nameFa: 'Brevo (Sendinblue)',
    nameEn: 'Brevo (Sendinblue)',
    descFa: 'ارسال ایمیل از طریق Brevo Transactional API v3',
    descEn: 'Transactional email delivery via Brevo API v3',
    hintFa:
      'در پنل Brevo از بخش SMTP & API یک کلید API v3 بسازید و ایمیل یا دامنه فرستنده را تایید کنید.',
    hintEn:
      'Create an API v3 key in Brevo under SMTP & API and verify your sender address.',
    keyLabelFa: 'کلید API سرویس Brevo',
    keyLabelEn: 'Brevo API v3 Key',
    keyPlaceholder: 'xkeysib-...',
  },
  {
    id: 'smtp',
    nameFa: 'SMTP اختصاصی',
    nameEn: 'Custom SMTP',
    descFa: 'اتصال به هر سرویس ایمیل (لیارا، Mailgun، Amazon SES، Zoho، Gmail و...)',
    descEn: 'Connect any SMTP provider (Mailgun, Amazon SES, Liara, Zoho, Postmark, etc.)',
    hintFa:
      'مشخصات سرور SMTP سرویس ایمیل دلخواه خود (مانند smtp.sender.net یا سرویس ایمیل لیارا) را وارد کنید. برای پورت ۵۸۷ معمولاً STARTTLS (غیرفعال بودن SSL مستقیم) و برای پورت ۴۶۵ گزینه SSL/TLS فعال است.',
    hintEn:
      'Enter credentials for any standard SMTP relay. Use port 587 with STARTTLS (SSL off) or port 465 with implicit TLS (SSL on).',
    keyLabelFa: 'رمز عبور SMTP',
    keyLabelEn: 'SMTP Password',
    keyPlaceholder: '••••••••',
  },
];

export function PlatformEmailTab() {
  const { state, authToken, user } = useWorkspace();
  const { locale, calendar } = state.config;
  const isFa = locale === 'fa';

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [settings, setSettings] = useState<PlatformEmailSettingsView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Form fields
  const [enabled, setEnabled] = useState(false);
  const [provider, setProvider] = useState<PlatformEmailProvider>('sender');
  const [fromName, setFromName] = useState('Brandyar');
  const [fromEmail, setFromEmail] = useState('');
  const [replyToEmail, setReplyToEmail] = useState('');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('587');
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPassInput, setSmtpPassInput] = useState('');
  const [showSmtpPass, setShowSmtpPass] = useState(false);

  // Test email fields
  const [testToEmail, setTestToEmail] = useState(user?.email ?? '');
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const hydrate = useCallback((s: PlatformEmailSettingsView) => {
    setSettings(s);
    setEnabled(s.enabled);
    setProvider(s.provider);
    setFromName(s.fromName || 'Brandyar');
    setFromEmail(s.fromEmail || '');
    setReplyToEmail(s.replyToEmail || '');
    setSmtpHost(s.smtpHost || '');
    setSmtpPort(String(s.smtpPort || 587));
    setSmtpSecure(Boolean(s.smtpSecure));
    setSmtpUser(s.smtpUser || '');
    setApiKeyInput('');
    setSmtpPassInput('');
  }, []);

  const loadSettings = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiGetPlatformEmailSettings(authToken);
      hydrate(res.settings);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isFa
            ? 'خطا در بارگذاری تنظیمات سرویس ایمیل.'
            : 'Failed to load email service settings.',
      );
    } finally {
      setLoading(false);
    }
  }, [authToken, hydrate, isFa]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    if (!testToEmail && user?.email) {
      setTestToEmail(user.email);
    }
  }, [testToEmail, user?.email]);

  const activeProviderMeta =
    PROVIDERS.find((p) => p.id === provider) ?? PROVIDERS[0];

  const handleSave = async () => {
    if (!authToken) return;
    setError(null);
    setSuccessMsg(null);

    if (enabled && !fromEmail.trim()) {
      setError(
        isFa
          ? 'برای فعال‌سازی ارسال ایمیل، وارد کردن آدرس ایمیل فرستنده (From Email) الزامی است.'
          : 'A verified From Email address is required before enabling email delivery.',
      );
      return;
    }

    setSaving(true);
    try {
      const parsedPort = Math.max(1, Math.min(65535, Number(smtpPort) || 587));
      const res = await apiUpdatePlatformEmailSettings(authToken, {
        enabled,
        provider,
        fromName: fromName.trim() || 'Brandyar',
        fromEmail: fromEmail.trim(),
        replyToEmail: replyToEmail.trim() || null,
        ...(apiKeyInput.trim() ? { apiKey: apiKeyInput.trim() } : {}),
        smtpHost: smtpHost.trim() || null,
        smtpPort: parsedPort,
        smtpSecure,
        smtpUser: smtpUser.trim() || null,
        ...(smtpPassInput.trim() ? { smtpPass: smtpPassInput.trim() } : {}),
      });
      hydrate(res.settings);
      setSuccessMsg(
        isFa
          ? 'تنظیمات سرویس ایمیل با موفقیت ذخیره و رمزنگاری شد.'
          : 'Email delivery settings saved and encrypted.',
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isFa
            ? 'ذخیره تنظیمات ایمیل ناموفق بود.'
            : 'Failed to save email settings.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleClearSecret = async (kind: 'apiKey' | 'smtpPass') => {
    if (!authToken) return;
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await apiUpdatePlatformEmailSettings(
        authToken,
        kind === 'apiKey' ? { clearApiKey: true } : { clearSmtpPass: true },
      );
      hydrate(res.settings);
      setSuccessMsg(
        isFa ? 'کلید ذخیره‌شده حذف شد.' : 'Stored credential removed.',
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isFa
            ? 'خطا در حذف کلید.'
            : 'Failed to clear credential.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSendTest = async () => {
    if (!authToken || !testToEmail.trim()) return;
    setTesting(true);
    setError(null);
    setTestResult(null);
    try {
      // Persist any unsaved form edits first so the test uses the latest values shown on screen
      const parsedPort = Math.max(1, Math.min(65535, Number(smtpPort) || 587));
      await apiUpdatePlatformEmailSettings(authToken, {
        enabled,
        provider,
        fromName: fromName.trim() || 'Brandyar',
        fromEmail: fromEmail.trim(),
        replyToEmail: replyToEmail.trim() || null,
        ...(apiKeyInput.trim() ? { apiKey: apiKeyInput.trim() } : {}),
        smtpHost: smtpHost.trim() || null,
        smtpPort: parsedPort,
        smtpSecure,
        smtpUser: smtpUser.trim() || null,
        ...(smtpPassInput.trim() ? { smtpPass: smtpPassInput.trim() } : {}),
      });

      const res = await apiSendPlatformTestEmail(authToken, testToEmail.trim());
      hydrate(res.settings);
      if (res.ok) {
        setTestResult({
          ok: true,
          message: isFa
            ? `ایمیل آزمایشی با موفقیت از طریق ${res.provider.toUpperCase()} به ${testToEmail.trim()} ارسال شد.${res.messageId ? ` (${res.messageId})` : ''}`
            : `Test email sent successfully via ${res.provider.toUpperCase()} to ${testToEmail.trim()}.${res.messageId ? ` (${res.messageId})` : ''}`,
        });
      } else {
        setTestResult({
          ok: false,
          message:
            res.error ||
            (isFa
              ? 'ارسال ایمیل آزمایشی ناموفق بود.'
              : 'Test email delivery failed.'),
        });
      }
    } catch (err) {
      setTestResult({
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : isFa
              ? 'خطا در ارسال ایمیل آزمایشی.'
              : 'Failed to send test email.',
      });
    } finally {
      setTesting(false);
    }
  };

  if (loading && !settings) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-[#6e6e73] text-[13px] dark:text-[#a1a1a6]">
        <Loader2 className="w-4 h-4 animate-spin text-[#0071e3] dark:text-[#2997ff]" />
        <span>{isFa ? 'در حال بارگذاری تنظیمات ایمیل...' : 'Loading email settings...'}</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      {error && (
        <div className="flex items-start gap-2.5 p-4 rounded-[16px] bg-rose-50 border border-rose-200 text-rose-700 text-[13px] dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-400">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="flex items-start gap-2.5 p-4 rounded-[16px] bg-emerald-50 border border-emerald-200 text-emerald-700 text-[13px] dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-400">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Card 1: Master Switch & Provider Selection */}
      <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 space-y-6 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#f5f5f7] dark:border-[#2c2c2e]">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0071e3]/10 text-[#0071e3] flex items-center justify-center shrink-0 dark:text-[#2997ff]">
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {isFa
                    ? 'سرویس ارسال ایمیل‌های سیستمی'
                    : 'Transactional Email Delivery'}
                </h3>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium ${
                    enabled
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30'
                      : 'bg-slate-100 text-slate-600 border border-slate-200 dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:border-[#38383a]'
                  }`}
                >
                  {enabled
                    ? isFa
                      ? 'فعال'
                      : 'Active'
                    : isFa
                      ? 'غیرفعال'
                      : 'Disabled'}
                </span>
              </div>
              <p className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                {isFa
                  ? 'ارسال خودکار ایمیل بازیابی رمز عبور، دعوت اعضای تیم و ایجاد سازمان‌های جدید از طریق Sender.net یا سایر سرویس‌دهنده‌ها.'
                  : 'Automatically deliver password resets, team invitations, and new organization onboarding emails via Sender.net, Resend, Brevo, or Custom SMTP.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setEnabled((prev) => !prev)}
            className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
              enabled ? 'bg-emerald-500' : 'bg-[#d2d2d7] dark:bg-[#38383a]'
            }`}
            role="switch"
            aria-checked={enabled}
            aria-label={isFa ? 'فعال‌سازی ارسال ایمیل' : 'Enable email delivery'}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform dark:bg-[#1c1c1e] ${
                enabled
                  ? isFa
                    ? '-translate-x-6'
                    : 'translate-x-6'
                  : isFa
                    ? '-translate-x-1'
                    : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Provider Cards */}
        <div className="space-y-2.5">
          <label className="block text-[12.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
            {isFa ? 'انتخاب سرویس‌دهنده ایمیل' : 'Email Service Provider'}
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {PROVIDERS.map((p) => {
              const selected = provider === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setProvider(p.id)}
                  className={`text-start p-4 rounded-[14px] border transition-all ${
                    selected
                      ? 'border-[#0071e3] bg-[#0071e3]/[0.04] ring-2 ring-[#0071e3]/15'
                      : 'border-[#d2d2d7]/70 bg-white hover:border-[#86868b] dark:border-[#38383a]/70 dark:bg-[#1c1c1e] dark:hover:border-[#636366]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {isFa ? p.nameFa : p.nameEn}
                    </span>
                    {(p.badgeFa || p.badgeEn) && (
                      <span className="px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-[#0071e3]/10 text-[#0071e3] dark:text-[#2997ff]">
                        {isFa ? p.badgeFa : p.badgeEn}
                      </span>
                    )}
                  </div>
                  <p className="text-[12px] text-[#6e6e73] mt-1 leading-relaxed dark:text-[#a1a1a6]">
                    {isFa ? p.descFa : p.descEn}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Sender Identity */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          <div>
            <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
              {isFa ? 'نام فرستنده (From Name)' : 'From Name'}
            </label>
            <input
              type="text"
              value={fromName}
              onChange={(e) => setFromName(e.target.value)}
              placeholder="Brandyar"
              className="w-full h-10 px-3.5 rounded-xl border border-[#d2d2d7] text-[13px] outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 dark:border-[#38383a]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
              {isFa ? 'ایمیل فرستنده (From Email)' : 'From Email'}
            </label>
            <input
              type="email"
              dir="ltr"
              value={fromEmail}
              onChange={(e) => setFromEmail(e.target.value)}
              placeholder="noreply@yourdomain.com"
              className="w-full h-10 px-3.5 rounded-xl border border-[#d2d2d7] text-[13px] outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 dark:border-[#38383a]"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
              {isFa ? 'ایمیل پاسخ (Reply-To — اختیاری)' : 'Reply-To Email (Optional)'}
            </label>
            <input
              type="email"
              dir="ltr"
              value={replyToEmail}
              onChange={(e) => setReplyToEmail(e.target.value)}
              placeholder="support@yourdomain.com"
              className="w-full h-10 px-3.5 rounded-xl border border-[#d2d2d7] text-[13px] outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 dark:border-[#38383a]"
            />
          </div>
        </div>

        {/* Provider Credentials */}
        <div className="p-4 rounded-[14px] bg-[#f5f5f7]/70 border border-[#e5e5ea] space-y-4 dark:bg-[#2c2c2e]/70 dark:border-[#2c2c2e]">
          <div className="flex items-start gap-2.5 text-[12px] text-[#424245] leading-relaxed dark:text-[#d1d1d6]">
            {provider === 'smtp' ? (
              <Server className="w-4 h-4 text-[#0071e3] shrink-0 mt-0.5 dark:text-[#2997ff]" />
            ) : (
              <KeyRound className="w-4 h-4 text-[#0071e3] shrink-0 mt-0.5 dark:text-[#2997ff]" />
            )}
            <span>{isFa ? activeProviderMeta.hintFa : activeProviderMeta.hintEn}</span>
          </div>

          {provider !== 'smtp' ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[12px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {isFa ? activeProviderMeta.keyLabelFa : activeProviderMeta.keyLabelEn}
                </label>
                {settings?.hasApiKey && (
                  <div className="flex items-center gap-2">
                    <span
                      dir="ltr"
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30"
                    >
                      <ShieldCheck className="w-3 h-3" />
                      {settings.apiKeyPreview}
                      {settings.apiKeySource === 'env' ? ' (ENV)' : ''}
                    </span>
                    {settings.apiKeySource === 'database' && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleClearSecret('apiKey')}
                        className="inline-flex items-center gap-1 text-[11px] text-rose-600 hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-300"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{isFa ? 'حذف کلید' : 'Clear'}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="relative">
                <input
                  type={showApiKey ? 'text' : 'password'}
                  dir="ltr"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder={
                    settings?.hasApiKey
                      ? isFa
                        ? 'برای حفظ کلید فعلی خالی بگذارید، یا کلید جدید وارد کنید...'
                        : 'Leave blank to keep saved key, or paste a new key...'
                      : activeProviderMeta.keyPlaceholder
                  }
                  className="w-full h-10 ps-3.5 pe-10 rounded-xl border border-[#d2d2d7] bg-white text-[13px] font-mono outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 dark:border-[#38383a] dark:bg-[#1c1c1e]"
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey((prev) => !prev)}
                  className="absolute inset-y-0 end-0 px-3 text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                  aria-label={showApiKey ? 'Hide key' : 'Show key'}
                >
                  {showApiKey ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                  {isFa ? 'آدرس سرور SMTP (Host)' : 'SMTP Host'}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={smtpHost}
                  onChange={(e) => setSmtpHost(e.target.value)}
                  placeholder="smtp.sender.net"
                  className="w-full h-10 px-3.5 rounded-xl border border-[#d2d2d7] bg-white text-[13px] font-mono outline-none focus:border-[#0071e3] dark:border-[#38383a] dark:bg-[#1c1c1e]"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[12px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {isFa ? 'پورت (Port)' : 'SMTP Port'}
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSmtpPort('587');
                        setSmtpSecure(false);
                      }}
                      className="px-2 py-0.5 rounded bg-white border border-[#d2d2d7] text-[10.5px] text-[#424245] hover:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#d1d1d6]"
                    >
                      587
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSmtpPort('465');
                        setSmtpSecure(true);
                      }}
                      className="px-2 py-0.5 rounded bg-white border border-[#d2d2d7] text-[10.5px] text-[#424245] hover:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#d1d1d6]"
                    >
                      465 SSL
                    </button>
                  </div>
                </div>
                <input
                  type="number"
                  dir="ltr"
                  min={1}
                  max={65535}
                  value={smtpPort}
                  onChange={(e) => setSmtpPort(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl border border-[#d2d2d7] bg-white text-[13px] font-mono outline-none focus:border-[#0071e3] dark:border-[#38383a] dark:bg-[#1c1c1e]"
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                  {isFa ? 'نام کاربری SMTP (Username)' : 'SMTP Username'}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={smtpUser}
                  onChange={(e) => setSmtpUser(e.target.value)}
                  placeholder="user@yourdomain.com"
                  className="w-full h-10 px-3.5 rounded-xl border border-[#d2d2d7] bg-white text-[13px] font-mono outline-none focus:border-[#0071e3] dark:border-[#38383a] dark:bg-[#1c1c1e]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[12px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {isFa ? 'رمز عبور SMTP (Password)' : 'SMTP Password'}
                  </label>
                  {settings?.hasSmtpPass && (
                    <div className="flex items-center gap-1.5">
                      <span
                        dir="ltr"
                        className="text-[10.5px] font-mono text-emerald-700 dark:text-emerald-400"
                      >
                        {settings.smtpPassPreview}
                      </span>
                      {settings.smtpPassSource === 'database' && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleClearSecret('smtpPass')}
                          className="text-[10.5px] text-rose-600 hover:underline dark:text-rose-400"
                        >
                          {isFa ? 'حذف' : 'Clear'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showSmtpPass ? 'text' : 'password'}
                    dir="ltr"
                    value={smtpPassInput}
                    onChange={(e) => setSmtpPassInput(e.target.value)}
                    placeholder={
                      settings?.hasSmtpPass
                        ? isFa
                          ? 'خالی = حفظ رمز فعلی'
                          : 'Leave blank to keep saved password'
                        : '••••••••'
                    }
                    className="w-full h-10 ps-3.5 pe-10 rounded-xl border border-[#d2d2d7] bg-white text-[13px] font-mono outline-none focus:border-[#0071e3] dark:border-[#38383a] dark:bg-[#1c1c1e]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSmtpPass((prev) => !prev)}
                    className="absolute inset-y-0 end-0 px-3 text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                  >
                    {showSmtpPass ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="inline-flex items-center gap-2 text-[12.5px] text-[#1d1d1f] cursor-pointer select-none dark:text-[#f5f5f7]">
                  <input
                    type="checkbox"
                    checked={smtpSecure}
                    onChange={(e) => setSmtpSecure(e.target.checked)}
                    className="w-4 h-4 accent-[#0071e3] rounded"
                  />
                  <span>
                    {isFa
                      ? 'استفاده از اتصال رمزنگاری‌شده مستقیم SSL/TLS (معمولاً برای پورت ۴۶۵)'
                      : 'Use direct SSL/TLS encryption (typically port 465)'}
                  </span>
                </label>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <span className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
            {isFa
              ? 'کلیدهای API و رمزهای SMTP به‌صورت رمزنگاری‌شده (AES-256-GCM) روی سرور ذخیره می‌شوند.'
              : 'API tokens and SMTP passwords are encrypted at rest with AES-256-GCM.'}
          </span>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white text-[13px] font-medium disabled:opacity-60 transition-colors"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>
              {saving
                ? isFa
                  ? 'در حال ذخیره...'
                  : 'Saving...'
                : isFa
                  ? 'ذخیره تنظیمات'
                  : 'Save Settings'}
            </span>
          </button>
        </div>
      </div>

      {/* Card 2: Send Live Test Email */}
      <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 space-y-4 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
        <div>
          <h3 className="text-[15.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
            {isFa ? 'ارسال ایمیل آزمایشی و تست اتصال' : 'Test Email Delivery'}
          </h3>
          <p className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
            {isFa
              ? 'پیش از فعال‌سازی نهایی، یک ایمیل واقعی به آدرس دلخواه ارسال کنید تا صحت کلید API و تایید دامنه را بررسی نمایید.'
              : 'Send a live test email to verify your API key, domain verification, or SMTP credentials before enabling delivery.'}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <input
            type="email"
            dir="ltr"
            value={testToEmail}
            onChange={(e) => setTestToEmail(e.target.value)}
            placeholder="you@example.com"
            className="flex-1 h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 dark:border-[#38383a]"
          />
          <button
            type="button"
            disabled={testing || !testToEmail.trim()}
            onClick={() => void handleSendTest()}
            className="inline-flex items-center justify-center gap-2 px-5 h-10 rounded-full bg-[#1d1d1f] hover:bg-[#333336] text-white text-[13px] font-medium disabled:opacity-50 transition-colors shrink-0 dark:bg-[#f5f5f7] dark:hover:bg-white dark:text-[#1d1d1f]"
          >
            {testing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            <span>
              {testing
                ? isFa
                  ? 'در حال ارسال...'
                  : 'Sending...'
                : isFa
                  ? 'ایمیل تست'
                  : 'Send Test'}
            </span>
          </button>
        </div>

        {testResult && (
          <div
            className={`p-3.5 rounded-xl border text-[12.5px] flex items-start gap-2.5 ${
              testResult.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300'
                : 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-300'
            }`}
          >
            {testResult.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span className="break-words">{testResult.message}</span>
          </div>
        )}

        {settings?.lastTestedAt && (
          <div className="pt-2 border-t border-[#f5f5f7] flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#6e6e73] dark:border-[#2c2c2e] dark:text-[#a1a1a6]">
            <span>
              {isFa ? 'آخرین تست:' : 'Last test:'}{' '}
              {formatDate(settings.lastTestedAt, calendar, locale)}
            </span>
            <span
              dir="ltr"
              className={`font-mono ${
                settings.lastTestStatus === 'ok'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {settings.lastTestMessage}
            </span>
          </div>
        )}
      </div>

      {/* Card 3: Active Automated Email Flows */}
      <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 space-y-3 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
        <h4 className="text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
          {isFa
            ? 'ایمیل‌هایی که با فعال شدن این سرویس به‌صورت خودکار ارسال می‌شوند'
            : 'Automated emails powered by this connection'}
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12px]">
          <div className="p-3.5 rounded-xl bg-[#f5f5f7]/70 border border-[#e5e5ea]/80 dark:bg-[#2c2c2e]/70 dark:border-[#2c2c2e]/80">
            <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {isFa ? 'بازیابی رمز عبور' : 'Password Reset'}
            </div>
            <p className="text-[#6e6e73] mt-1 dark:text-[#a1a1a6]">
              {isFa
                ? 'ارسال لینک امن ۲ ساعته هنگام درخواست فراموشی رمز یا ریست توسط مدیر.'
                : 'Sends a 2-hour secure reset link on forgot-password or admin reset.'}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-[#f5f5f7]/70 border border-[#e5e5ea]/80 dark:bg-[#2c2c2e]/70 dark:border-[#2c2c2e]/80">
            <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {isFa ? 'دعوت اعضای تیم' : 'Workspace Invitations'}
            </div>
            <p className="text-[#6e6e73] mt-1 dark:text-[#a1a1a6]">
              {isFa
                ? 'ارسال ایمیل دعوت‌نامه با لینک مستقیم عضویت هنگام دعوت همکار جدید.'
                : 'Delivers branded invite links automatically when inviting teammates.'}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-[#f5f5f7]/70 border border-[#e5e5ea]/80 dark:bg-[#2c2c2e]/70 dark:border-[#2c2c2e]/80">
            <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {isFa ? 'راه‌اندازی سازمان جدید' : 'Organization Onboarding'}
            </div>
            <p className="text-[#6e6e73] mt-1 dark:text-[#a1a1a6]">
              {isFa
                ? 'ارسال خودکار لینک مالکیت به مدیر سازمان جدید هنگام ایجاد از پنل پلتفرم.'
                : 'Emails the owner setup invite when provisioning a new organization.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
