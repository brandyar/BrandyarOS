import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  FileText,
  Globe,
  Mail,
  MessageSquare,
  Shield,
} from 'lucide-react';
import { DEFAULT_PLATFORM_LANGUAGES, getLocaleDirection, t } from '../lib/i18n';
import type { Locale } from '../types/os';

export type LegalPageSlug = 'terms' | 'privacy' | 'dpa' | 'cookies' | 'contact';

export function resolveLegalSlugFromLocation(): LegalPageSlug | null {
  try {
    const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
    if (path === '/terms' || path === '/legal/terms') return 'terms';
    if (path === '/privacy' || path === '/legal/privacy') return 'privacy';
    if (path === '/dpa' || path === '/legal/dpa' || path === '/gdpr') return 'dpa';
    if (path === '/cookies' || path === '/legal/cookies') return 'cookies';
    if (path === '/contact' || path === '/support') return 'contact';

    const param = (
      new URLSearchParams(window.location.search).get('legal') || ''
    )
      .trim()
      .toLowerCase();
    if (
      param === 'terms' ||
      param === 'privacy' ||
      param === 'dpa' ||
      param === 'cookies' ||
      param === 'contact'
    ) {
      return param;
    }
    return null;
  } catch {
    return null;
  }
}

interface PublicLegalPageProps {
  slug: LegalPageSlug;
  initialLocale?: Locale;
  onNavigateSlug: (next: LegalPageSlug) => void;
  onBackToApp: () => void;
}

export function PublicLegalPage({
  slug,
  initialLocale = 'fa',
  onNavigateSlug,
  onBackToApp,
}: PublicLegalPageProps) {
  const [locale, setLocale] = useState<Locale>(initialLocale);
  const isFa = locale === 'fa';

  useEffect(() => {
    document.documentElement.dir = getLocaleDirection(locale);
    document.documentElement.lang = locale;
  }, [locale]);

  const tabs: Array<{ id: LegalPageSlug; labelFa: string; labelEn: string }> = [
    { id: 'terms', labelFa: 'قوانین و مقررات', labelEn: 'Terms of Service' },
    { id: 'privacy', labelFa: 'حریم خصوصی', labelEn: 'Privacy Policy' },
    { id: 'dpa', labelFa: 'توافق‌نامه GDPR / DPA', labelEn: 'GDPR & DPA' },
    { id: 'cookies', labelFa: 'سیاست کوکی‌ها', labelEn: 'Cookie Policy' },
    { id: 'contact', labelFa: 'تماس با ما', labelEn: 'Contact & Support' },
  ];

  const handleTabClick = (next: LegalPageSlug) => {
    try {
      window.history.pushState({}, '', `/${next}`);
    } catch {
      // Ignore history errors in restricted sandboxes
    }
    onNavigateSlug(next);
  };

  const handleBack = () => {
    try {
      window.history.pushState({}, '', '/');
    } catch {
      // Ignore
    }
    onBackToApp();
  };

  return (
    <div
      dir={isFa ? 'rtl' : 'ltr'}
      className="min-h-screen bg-[#f5f5f7] text-[#1d1d1f] flex flex-col dark:bg-[#111113] dark:text-[#f5f5f7]"
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-20 bg-white/85 backdrop-blur-md border-b border-[#d2d2d7]/60 dark:bg-[#1c1c1e]/85 dark:border-[#38383a]/60">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleBack}
            className="flex items-center gap-2.5 group"
          >
            <img
              src="/assets/aistudio/brandyar-logo_677f3a6b.png"
              alt="Brandyar"
              className="w-8 h-8 rounded-lg object-contain"
            />
            <div className="text-start">
              <div className="font-display text-[15px] font-semibold text-[#1d1d1f] leading-tight dark:text-[#f5f5f7]">
                {isFa ? 'برندیار' : 'Brandyar'}
              </div>
              <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {isFa ? 'سیستم یکپارچه کسب‌وکار' : 'Business Operating System'}
              </div>
            </div>
          </button>

          <div className="flex items-center gap-2">
            <div className="relative inline-flex items-center">
              <Globe className="w-3.5 h-3.5 text-[#0071e3] dark:text-[#2997ff] pointer-events-none absolute start-2.5" />
              <select
                value={locale}
                onChange={(e) => setLocale(e.target.value as Locale)}
                aria-label={t(locale, 'languageLabel')}
                className="h-8 ps-7 pe-5 rounded-full bg-[#f5f5f7] border border-[#d2d2d7]/80 text-[12px] font-medium text-[#1d1d1f] hover:bg-[#e8e8ed] transition-colors appearance-none cursor-pointer dark:bg-[#2c2c2e] dark:border-[#38383a]/80 dark:text-[#f5f5f7] dark:hover:bg-[#3a3a3c]"
              >
                {DEFAULT_PLATFORM_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.nameNative}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={handleBack}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white text-[12px] font-medium transition-colors"
            >
              {isFa ? (
                <ArrowRight className="w-3.5 h-3.5" />
              ) : (
                <ArrowLeft className="w-3.5 h-3.5" />
              )}
              <span>{isFa ? 'بازگشت به برنامه' : 'Back to App'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
        {/* Legal Navigation Pills */}
        <nav className="inline-flex flex-wrap gap-1.5 p-1.5 bg-white border border-[#d2d2d7]/60 rounded-2xl dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          {tabs.map((item) => {
            const active = slug === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTabClick(item.id)}
                className={`px-4 py-2 rounded-xl text-[13px] font-medium transition-colors ${
                  active
                    ? 'bg-[#0071e3] text-white'
                    : 'text-[#424245] hover:bg-[#f5f5f7] dark:text-[#d1d1d6] dark:hover:bg-[#2c2c2e]'
                }`}
              >
                {isFa ? item.labelFa : item.labelEn}
              </button>
            );
          })}
        </nav>

        {/* TERMS OF SERVICE */}
        {slug === 'terms' && (
          <article className="bg-white border border-[#d2d2d7]/60 rounded-[22px] p-6 sm:p-8 space-y-6 shadow-[0_8px_30px_rgba(0,0,0,0.03)] dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="flex items-start gap-3 pb-5 border-b border-[#f5f5f7] dark:border-[#2c2c2e]">
              <div className="w-10 h-10 rounded-xl bg-[#0071e3]/10 text-[#0071e3] flex items-center justify-center shrink-0 dark:text-[#2997ff]">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <h1 className="font-display text-[22px] font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {isFa
                    ? 'قوانین و مقررات استفاده از برندیار'
                    : 'Terms of Service'}
                </h1>
                <p className="text-[12.5px] text-[#6e6e73] mt-1 dark:text-[#a1a1a6]">
                  {isFa
                    ? 'آخرین بروزرسانی: ۱۴۰۵ · استفاده از نسخه ابری، میزبانی اختصاصی و دسکتاپ برندیار'
                    : 'Last updated: 2026 · Applies to Brandyar Cloud, Self-Hosted, and Desktop Editions'}
                </p>
              </div>
            </div>

            {isFa ? (
              <div className="space-y-5 text-[14px] leading-8 text-[#334155]">
                <section className="space-y-1.5">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    ۱. پذیرش قوانین و دامنه خدمات
                  </h2>
                  <p>
                    با ایجاد حساب کاربری یا استفاده از نرم‌افزار یکپارچه مدیریت کسب‌وکار
                    برندیار (شامل ماژول‌های CRM، فروش، انبارداری، مالی، منابع انسانی،
                    فروشگاه آنلاین و نسخه دسکتاپ)، شما به‌عنوان نماینده قانونی کسب‌وکار خود
                    موافقت خود را با این قوانین اعلام می‌کنید.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    ۲. مسئولیت حساب کاربری و امنیت سازمان
                  </h2>
                  <p>
                    مالک سازمان (Owner) مسئول مدیریت سطح دسترسی اعضای تیم، نگهداری محرمانه
                    رمز عبور و کلیدهای API و صحت اطلاعات ثبت‌شده در فضای کاری است. هرگونه
                    فعالیت انجام‌شده از طریق حساب‌های احراز هویت‌شده سازمان بر عهده صاحب
                    حساب خواهد بود.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    ۳. اشتراک‌ها، پرداخت و سیاست بازگشت وجه
                  </h2>
                  <p>
                    اشتراک‌های پولی برندیار به‌صورت ماهانه یا سالانه از طریق درگاه‌های
                    رسمی پرداخت (زیبال برای پرداخت ریالی/تومانی و Stripe / PayPal برای
                    پرداخت‌های بین‌المللی) فعال می‌شوند. پس از تایید موفق تراکنش، دسترسی
                    امکانات پلن انتخابی بلافاصله فعال می‌گردد. در صورت بروز خطای فنی در
                    فعال‌سازی یا عدم رضایت ظرف ۷ روز نخست خرید اولیه، می‌توانید درخواست
                    بررسی و استرداد وجه را از طریق بخش پشتیبانی ثبت کنید.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    ۴. مالکیت داده‌ها و پشتیبان‌گیری
                  </h2>
                  <p>
                    تمامی داده‌های تجاری، فاکتورها، فهرست کالاها، مشتریان و فایل‌های
                    بارگذاری‌شده متعلق به سازمان شماست. شما در هر زمان می‌توانید از
                    اطلاعات فضای کاری خود خروجی و نسخه پشتیبان تهیه کنید. در نسخه دسکتاپ
                    آفلاین، مسئولیت نگهداری و پشتیبان‌گیری از فایل‌های محلی بر عهده کاربر
                    است.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    ۵. استفاده مجاز و محدودیت‌ها
                  </h2>
                  <p>
                    استفاده از سامانه و فروشگاه‌ساز برای فروش کالاها یا خدمات غیرقانونی،
                    ارسال هرزنامه، تلاش برای نفوذ یا اختلال در عملکرد سرورها ممنوع است و
                    منجر به تعلیق حساب کاربری خواهد شد.
                  </p>
                </section>
              </div>
            ) : (
              <div className="space-y-5 text-[14px] leading-7 text-[#334155]">
                <section className="space-y-1.5">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    1. Acceptance of Terms
                  </h2>
                  <p>
                    By registering an account or using Brandyar (Cloud, Self-Hosted, or
                    Desktop editions including CRM, Sales, Inventory, Finance, HR, and
                    Storefront modules), you agree to be bound by these Terms of Service on
                    behalf of yourself and your organization.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    2. Account & Workspace Responsibility
                  </h2>
                  <p>
                    Organization owners are responsible for configuring member permissions,
                    safeguarding passwords and API credentials, and ensuring the accuracy
                    and legality of all business data and storefront listings published
                    through their workspace.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    3. Subscriptions, Billing & Refunds
                  </h2>
                  <p>
                    Paid plans are billed monthly or annually via authorized payment
                    processors (Stripe and PayPal for international currencies, and Zibal
                    for Iranian Toman). Plan entitlements activate immediately upon verified
                    payment. You may cancel renewal at any time; first-time subscription
                    refund requests submitted within 7 days of purchase are reviewed promptly
                    by our support team.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    4. Data Ownership & Portability
                  </h2>
                  <p>
                    You retain 100% ownership of all workspace records, customer data,
                    financial ledgers, and uploaded media. Brandyar provides built-in
                    workspace backup export tools so you can port your data between Cloud
                    and Desktop editions at any time.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    5. Acceptable Use
                  </h2>
                  <p>
                    You agree not to misuse the platform for unlawful commerce, spam,
                    unauthorized access attempts, or abuse of shared infrastructure. Accounts
                    violating acceptable use policies may be suspended.
                  </p>
                </section>
              </div>
            )}
          </article>
        )}

        {/* PRIVACY POLICY */}
        {slug === 'privacy' && (
          <article className="bg-white border border-[#d2d2d7]/60 rounded-[22px] p-6 sm:p-8 space-y-6 shadow-[0_8px_30px_rgba(0,0,0,0.03)] dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="flex items-start gap-3 pb-5 border-b border-[#f5f5f7] dark:border-[#2c2c2e]">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0 dark:bg-emerald-500/15 dark:text-emerald-400">
                <Shield className="w-5 h-5" />
              </div>
              <div>
                <h1 className="font-display text-[22px] font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {isFa ? 'سیاست حریم خصوصی برندیار' : 'Privacy Policy'}
                </h1>
                <p className="text-[12.5px] text-[#6e6e73] mt-1 dark:text-[#a1a1a6]">
                  {isFa
                    ? 'چگونگی جمع‌آوری، محافظت و نگهداری اطلاعات کاربران و سازمان‌ها'
                    : 'How Brandyar collects, protects, and stores user and organization data'}
                </p>
              </div>
            </div>

            {isFa ? (
              <div className="space-y-5 text-[14px] leading-8 text-[#334155]">
                <section className="space-y-1.5">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    ۱. اطلاعاتی که ذخیره می‌کنیم
                  </h2>
                  <p>
                    برای ارائه سرویس، اطلاعات حساب کاربری (نام، ایمیل، رمز عبور به‌صورت
                    هش‌شده)، اطلاعات فضای کاری ثبت‌شده توسط شما (کالاها، فاکتورها، مشتریان،
                    اسناد و تصاویر آپلودشده) و لاگ‌های امنیتی و ممیزی جهت محافظت از حساب
                    نگهداری می‌شود.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    ۲. جداسازی و رمزنگاری داده‌ها
                  </h2>
                  <p>
                    داده‌ها و فایل‌های هر سازمان به‌صورت کاملاً مجزا و تفکیک‌شده ذخیره
                    می‌شوند. رمزهای عبور با الگوریتم استاندارد scrypt هش می‌شوند و کلیدهای
                    حساس (درگاه‌های پرداخت و سرویس ایمیل) با رمزنگاری AES-256-GCM روی سرور
                    نگهداری می‌گردند. ما هرگز اطلاعات کارت بانکی شما را ذخیره نمی‌کنیم.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    ۳. نسخه ابری در برابر نسخه دسکتاپ آفلاین
                  </h2>
                  <p>
                    در نسخه ابری، داده‌های سازمان شما روی سرورهای امن ذخیره می‌شود. در نسخه
                    دسکتاپ آفلاین، اطلاعات تجاری به‌صورت محلی روی دستگاه خود شما باقی می‌ماند
                    و تنها ثبت‌نام حساب و بررسی وضعیت اشتراک با سرور مرکزی همگام‌سازی می‌شود.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    ۴. سرویس‌های واسط و حقوق کاربر
                  </h2>
                  <p>
                    داده‌های شما هرگز به اشخاص ثالث فروخته نمی‌شود و صرفاً در حد نیاز فنی به
                    درگاه‌های پرداخت (زیبال، Stripe، PayPal) یا سرویس‌دهنده ارسال ایمیل منتقل
                    می‌گردد. شما حق دریافت خروجی کامل داده‌ها و درخواست حذف حساب کاربری خود
                    را دارید.
                  </p>
                </section>
              </div>
            ) : (
              <div className="space-y-5 text-[14px] leading-7 text-[#334155]">
                <section className="space-y-1.5">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    1. Information We Collect
                  </h2>
                  <p>
                    We collect account registration details (name, email, salted password
                    hash), business records and uploaded media you choose to store in your
                    workspace, and security audit logs required to protect your account.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    2. Data Isolation & Security
                  </h2>
                  <p>
                    Every organization&apos;s records and uploaded media folders are strictly
                    isolated. Passwords are hashed using scrypt, and sensitive integration
                    keys (payment gateways and email API tokens) are encrypted at rest with
                    AES-256-GCM. We never store raw credit card numbers.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    3. Cloud vs. Offline Desktop Storage
                  </h2>
                  <p>
                    In Cloud mode, workspace data is stored on hosted PostgreSQL servers. In
                    Desktop Offline mode, operational records stay on your local computer,
                    while account registration and subscription entitlement sync with the
                    central server.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    4. Sub-Processors & Your Rights
                  </h2>
                  <p>
                    We never sell your personal or business data. Limited operational data is
                    shared only with payment processors (Stripe, PayPal, Zibal) and your
                    configured transactional email provider. You may export a full backup or
                    request account deletion at any time.
                  </p>
                </section>
              </div>
            )}
          </article>
        )}

        {/* CONTACT & SUPPORT */}
        {slug === 'contact' && (
          <article className="bg-white border border-[#d2d2d7]/60 rounded-[22px] p-6 sm:p-8 space-y-6 shadow-[0_8px_30px_rgba(0,0,0,0.03)] dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="flex items-start gap-3 pb-5 border-b border-[#f5f5f7] dark:border-[#2c2c2e]">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 dark:bg-indigo-500/15 dark:text-indigo-400">
                <MessageSquare className="w-5 h-5" />
              </div>
              <div>
                <h1 className="font-display text-[22px] font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {isFa ? 'تماس با ما و پشتیبانی' : 'Contact & Support'}
                </h1>
                <p className="text-[12.5px] text-[#6e6e73] mt-1 dark:text-[#a1a1a6]">
                  {isFa
                    ? 'پاسخگویی به سوالات فروش، اشتراک، پشتیبانی فنی و گزارش‌های امنیتی'
                    : 'Sales inquiries, subscription billing support, technical help, and security reports'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-5 rounded-2xl bg-[#f5f5f7]/70 border border-[#e5e5ea] space-y-2 dark:bg-[#2c2c2e]/70 dark:border-[#2c2c2e]">
                <div className="flex items-center gap-2 text-[#1d1d1f] font-semibold text-[14.5px] dark:text-[#f5f5f7]">
                  <Mail className="w-4 h-4 text-[#0071e3] dark:text-[#2997ff]" />
                  <span>{isFa ? 'پشتیبانی و امور اشتراک' : 'General & Billing Support'}</span>
                </div>
                <p className="text-[13px] text-[#6e6e73] leading-relaxed dark:text-[#a1a1a6]">
                  {isFa
                    ? 'برای پیگیری تراکنش‌ها، فعال‌سازی اشتراک، انتقال دیتا و راهنمایی فنی از طریق ایمیل پشتیبانی با ما در ارتباط باشید.'
                    : 'Reach out for subscription billing, invoices, data migration, or technical troubleshooting.'}
                </p>
                <a
                  href="mailto:support@brandyar.com"
                  dir="ltr"
                  className="inline-block text-[13.5px] font-mono font-medium text-[#0071e3] hover:underline pt-1 dark:text-[#2997ff]"
                >
                  support@brandyar.com
                </a>
              </div>

              <div className="p-5 rounded-2xl bg-[#f5f5f7]/70 border border-[#e5e5ea] space-y-2 dark:bg-[#2c2c2e]/70 dark:border-[#2c2c2e]">
                <div className="flex items-center gap-2 text-[#1d1d1f] font-semibold text-[14.5px] dark:text-[#f5f5f7]">
                  <Shield className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>{isFa ? 'گزارش‌های امنیتی و حریم خصوصی' : 'Security & Privacy Requests'}</span>
                </div>
                <p className="text-[13px] text-[#6e6e73] leading-relaxed dark:text-[#a1a1a6]">
                  {isFa
                    ? 'برای گزارش آسیب‌پذیری‌های احتمالی یا درخواست‌های مربوط به حریم خصوصی و حذف اطلاعات.'
                    : 'For responsible security disclosures, privacy inquiries, or data deletion requests.'}
                </p>
                <a
                  href="mailto:security@brandyar.com"
                  dir="ltr"
                  className="inline-block text-[13.5px] font-mono font-medium text-[#0071e3] hover:underline pt-1 dark:text-[#2997ff]"
                >
                  security@brandyar.com
                </a>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center gap-3 text-[13px] text-[#424245] dark:bg-[#2c2c2e]/70 dark:text-[#d1d1d6]">
              <Clock className="w-4 h-4 text-[#0071e3] shrink-0 dark:text-[#2997ff]" />
              <span>
                {isFa
                  ? 'ساعات پاسخگویی پشتیبانی: شنبه تا چهارشنبه ۹ تا ۱۸ (پنج‌شنبه‌ها ۹ تا ۱۳) — میانگین زمان پاسخگویی زیر ۲۴ ساعت کاری.'
                  : 'Support hours: Monday–Friday, 09:00–18:00 UTC · Typical response time under 24 business hours.'}
              </span>
            </div>
          </article>
        )}

        {/* GDPR DATA PROCESSING ADDENDUM */}
        {slug === 'dpa' && (
          <article className="bg-white border border-[#d2d2d7]/60 rounded-[22px] p-6 sm:p-8 space-y-6 shadow-[0_8px_30px_rgba(0,0,0,0.03)] dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="flex items-start justify-between gap-4 border-b border-[#f0f0f3] pb-5 dark:border-[#2c2c2e]">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#0071e3] mb-1.5 dark:text-[#2997ff]">
                  <Shield className="w-3.5 h-3.5" />
                  <span>{isFa ? 'مقررات حفاظت از داده' : 'GDPR & Data Processing'}</span>
                </div>
                <h1 className="font-display text-[24px] sm:text-[28px] font-semibold tracking-tight">
                  {isFa
                    ? 'توافق‌نامه پردازش داده (DPA) و حقوق GDPR'
                    : 'Data Processing Addendum (GDPR DPA)'}
                </h1>
              </div>
              <span className="text-[12px] text-[#6e6e73] whitespace-nowrap dark:text-[#a1a1a6]">
                {isFa ? 'نسخه ۱.۴' : 'v1.4 · GDPR Ready'}
              </span>
            </div>

            {isFa ? (
              <div className="space-y-5 text-[14px] leading-7 text-[#424245] dark:text-[#d1d1d6]">
                <section className="space-y-2">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    ۱. نقش کنترل‌کننده و پردازشگر داده
                  </h2>
                  <p>
                    سازمان شما به‌عنوان «کنترل‌کننده داده» (Data Controller) مالکیت کامل اطلاعات مشتریان، سفارش‌ها، اسناد مالی و پرونده کارکنان ثبت‌شده در فضای کاری خود را بر عهده دارد و برندیار صرفاً به‌عنوان «پردازشگر داده» (Data Processor) طبق دستورات شما عمل می‌کند.
                  </p>
                </section>
                <section className="space-y-2">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    ۲. حقوق انتقال‌پذیری (Export) و فراموش‌شدن (Erasure)
                  </h2>
                  <p>
                    هر کاربر در بخش تنظیمات حساب (امنیت و حریم خصوصی یا پشتیبان‌گیری و داده) می‌تواند در هر لحظه بدون نیاز به تیکت پشتیبانی، نسخه کامل JSON داده‌های شخصی خود را خروجی بگیرد یا فرآیند حذف دائمی حساب کاربری را انجام دهد.
                  </p>
                </section>
                <section className="space-y-2">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    ۳. زیرپردازشگرها و کنترل امنیتی
                  </h2>
                  <p>
                    درخواست‌ها با رمزنگاری TLS، کلیدهای درگاه پرداخت با الگوریتم AES-256-GCM و گذرواژه‌ها با Scrypt ذخیره می‌شوند. گزارش رویدادهای حساس (Audit Log) برای ممیزی انطباق نگهداری می‌شود و نسخه دسکتاپ آفلاین تمام داده‌ها را صرفاً در دستگاه خود کاربر ذخیره می‌کند.
                  </p>
                </section>
              </div>
            ) : (
              <div className="space-y-5 text-[14px] leading-7 text-[#424245] dark:text-[#d1d1d6]">
                <section className="space-y-2">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    1. Controller & Processor Roles
                  </h2>
                  <p>
                    Your organization acts as the Data Controller for all customer, employee, invoicing, and operational records stored inside your workspaces. Brandyar acts strictly as the Data Processor under your configured workspace permissions and access rules.
                  </p>
                </section>
                <section className="space-y-2">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    2. Self-Service GDPR Rights (Articles 17 & 20)
                  </h2>
                  <p>
                    Signed-in users can exercise their Right of Data Portability by exporting a machine-readable JSON archive of their personal account and workspace records, or exercise their Right to Erasure via self-service permanent account deletion from Account Settings.
                  </p>
                </section>
                <section className="space-y-2">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    3. Technical Safeguards & Sub-Processors
                  </h2>
                  <p>
                    Traffic is encrypted in transit via HTTPS/TLS. Integration credentials (Stripe, PayPal, Email, Google/Microsoft OAuth) are encrypted at rest with AES-256-GCM, and Desktop Offline editions keep customer records locally on the user&apos;s own machine.
                  </p>
                </section>
              </div>
            )}
          </article>
        )}

        {/* COOKIE & LOCAL STORAGE POLICY */}
        {slug === 'cookies' && (
          <article className="bg-white border border-[#d2d2d7]/60 rounded-[22px] p-6 sm:p-8 space-y-6 shadow-[0_8px_30px_rgba(0,0,0,0.03)] dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="flex items-start justify-between gap-4 border-b border-[#f0f0f3] pb-5 dark:border-[#2c2c2e]">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#0071e3] mb-1.5 dark:text-[#2997ff]">
                  <FileText className="w-3.5 h-3.5" />
                  <span>{isFa ? 'شفافیت نشست و حافظه محلی' : 'Cookies & Storage Policy'}</span>
                </div>
                <h1 className="font-display text-[24px] sm:text-[28px] font-semibold tracking-tight">
                  {isFa ? 'سیاست کوکی‌ها و حافظه محلی' : 'Cookie & Local Storage Policy'}
                </h1>
              </div>
              <span className="text-[12px] text-[#6e6e73] whitespace-nowrap dark:text-[#a1a1a6]">
                {isFa ? 'بدون ردیاب تبلیغاتی' : 'Zero Ad Trackers'}
              </span>
            </div>

            {isFa ? (
              <div className="space-y-5 text-[14px] leading-7 text-[#424245] dark:text-[#d1d1d6]">
                <section className="space-y-2">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    ۱. کوکی‌های ضروری احراز هویت
                  </h2>
                  <p>
                    برندیار تنها از کوکی امن و HttpOnly برای نگهداری نشست ورود شما و کوکی شناسه دستگاه جهت مدیریت نشست‌های فعال استفاده می‌کند. توکن دسترسی هرگز در localStorage ذخیره نمی‌شود.
                  </p>
                </section>
                <section className="space-y-2">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    ۲. ترجیحات رابط کاربری
                  </h2>
                  <p>
                    مواردی مانند زبان صفحه ورود، وضعیت باز/بسته بودن منوی کناری و نادیده‌گرفتن بنر راه‌اندازی اولیه در حافظه محلی مرورگر (localStorage) فقط برای بهبود تجربه کاربری نگهداری می‌شوند.
                  </p>
                </section>
                <section className="space-y-2">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    ۳. عدم استفاده از ردیاب‌های تبلیغاتی
                  </h2>
                  <p>
                    در برنامه برندیار هیچ پیکسل تبلیغاتی یا کوکی ردیابی شخص ثالث برای تبلیغات هدفمند قرار داده نمی‌شود.
                  </p>
                </section>
              </div>
            ) : (
              <div className="space-y-5 text-[14px] leading-7 text-[#424245] dark:text-[#d1d1d6]">
                <section className="space-y-2">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    1. Strictly Necessary Session Cookies
                  </h2>
                  <p>
                    Brandyar uses essential HttpOnly session cookies and a device identifier solely to authenticate your workspace session and enable active-session revocation. Session secrets are never stored in browser localStorage.
                  </p>
                </section>
                <section className="space-y-2">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    2. Functional UI Preferences
                  </h2>
                  <p>
                    Local browser storage is used strictly for functional preferences such as selected pre-login language, sidebar collapsed state, and dismissed onboarding banners.
                  </p>
                </section>
                <section className="space-y-2">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    3. No Third-Party Ad Tracking
                  </h2>
                  <p>
                    Brandyar does not embed third-party behavioral advertising cookies or cross-site ad trackers inside the application or customer payment portals.
                  </p>
                </section>
              </div>
            )}
          </article>
        )}
      </main>

      {/* Footer */}
      <footer className="py-6 border-t border-[#d2d2d7]/60 bg-white/70 dark:border-[#38383a]/60 dark:bg-[#1c1c1e]/70">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-between gap-3 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
          <span>
            © {new Date().getFullYear()} {isFa ? 'برندیار' : 'Brandyar'}
          </span>
          <div className="flex items-center gap-4">
            {tabs.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTabClick(item.id)}
                className="hover:text-[#0071e3] transition-colors dark:hover:text-[#2997ff]"
              >
                {isFa ? item.labelFa : item.labelEn}
              </button>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
}
