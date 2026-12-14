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
import type { Locale } from '../types/os';

export type LegalPageSlug = 'terms' | 'privacy' | 'contact';

export function resolveLegalSlugFromLocation(): LegalPageSlug | null {
  try {
    const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
    if (path === '/terms' || path === '/legal/terms') return 'terms';
    if (path === '/privacy' || path === '/legal/privacy') return 'privacy';
    if (path === '/contact' || path === '/support') return 'contact';

    const param = (
      new URLSearchParams(window.location.search).get('legal') || ''
    )
      .trim()
      .toLowerCase();
    if (param === 'terms' || param === 'privacy' || param === 'contact') {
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
    document.documentElement.dir = isFa ? 'rtl' : 'ltr';
    document.documentElement.lang = isFa ? 'fa' : 'en';
  }, [isFa]);

  const tabs: Array<{ id: LegalPageSlug; labelFa: string; labelEn: string }> = [
    { id: 'terms', labelFa: 'قوانین و مقررات', labelEn: 'Terms of Service' },
    { id: 'privacy', labelFa: 'حریم خصوصی', labelEn: 'Privacy Policy' },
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
      className="min-h-screen bg-[#f5f5f7] text-[#1d1d1f] flex flex-col"
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-20 bg-white/85 backdrop-blur-md border-b border-[#d2d2d7]/60">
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
              <div className="font-display text-[15px] font-semibold text-[#1d1d1f] leading-tight">
                {isFa ? 'برندیار' : 'Brandyar'}
              </div>
              <div className="text-[11px] text-[#6e6e73]">
                {isFa ? 'سیستم یکپارچه کسب‌وکار' : 'Business Operating System'}
              </div>
            </div>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLocale(isFa ? 'en' : 'fa')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#f5f5f7] border border-[#d2d2d7]/80 text-[12px] font-medium text-[#1d1d1f] hover:bg-[#e8e8ed] transition-colors"
            >
              <Globe className="w-3.5 h-3.5 text-[#0071e3]" />
              <span>{isFa ? 'English' : 'فارسی'}</span>
            </button>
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
        <nav className="inline-flex flex-wrap gap-1.5 p-1.5 bg-white border border-[#d2d2d7]/60 rounded-2xl">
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
                    : 'text-[#424245] hover:bg-[#f5f5f7]'
                }`}
              >
                {isFa ? item.labelFa : item.labelEn}
              </button>
            );
          })}
        </nav>

        {/* TERMS OF SERVICE */}
        {slug === 'terms' && (
          <article className="bg-white border border-[#d2d2d7]/60 rounded-[22px] p-6 sm:p-8 space-y-6 shadow-[0_8px_30px_rgba(0,0,0,0.03)]">
            <div className="flex items-start gap-3 pb-5 border-b border-[#f5f5f7]">
              <div className="w-10 h-10 rounded-xl bg-[#0071e3]/10 text-[#0071e3] flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <h1 className="font-display text-[22px] font-bold text-[#1d1d1f]">
                  {isFa
                    ? 'قوانین و مقررات استفاده از برندیار'
                    : 'Terms of Service'}
                </h1>
                <p className="text-[12.5px] text-[#6e6e73] mt-1">
                  {isFa
                    ? 'آخرین بروزرسانی: ۱۴۰۵ · استفاده از نسخه ابری، میزبانی اختصاصی و دسکتاپ برندیار'
                    : 'Last updated: 2026 · Applies to Brandyar Cloud, Self-Hosted, and Desktop Editions'}
                </p>
              </div>
            </div>

            {isFa ? (
              <div className="space-y-5 text-[14px] leading-8 text-[#334155]">
                <section className="space-y-1.5">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f]">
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
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f]">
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
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f]">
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
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f]">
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
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f]">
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
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f]">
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
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f]">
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
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f]">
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
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f]">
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
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f]">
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
          <article className="bg-white border border-[#d2d2d7]/60 rounded-[22px] p-6 sm:p-8 space-y-6 shadow-[0_8px_30px_rgba(0,0,0,0.03)]">
            <div className="flex items-start gap-3 pb-5 border-b border-[#f5f5f7]">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <Shield className="w-5 h-5" />
              </div>
              <div>
                <h1 className="font-display text-[22px] font-bold text-[#1d1d1f]">
                  {isFa ? 'سیاست حریم خصوصی برندیار' : 'Privacy Policy'}
                </h1>
                <p className="text-[12.5px] text-[#6e6e73] mt-1">
                  {isFa
                    ? 'چگونگی جمع‌آوری، محافظت و نگهداری اطلاعات کاربران و سازمان‌ها'
                    : 'How Brandyar collects, protects, and stores user and organization data'}
                </p>
              </div>
            </div>

            {isFa ? (
              <div className="space-y-5 text-[14px] leading-8 text-[#334155]">
                <section className="space-y-1.5">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f]">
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
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f]">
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
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f]">
                    ۳. نسخه ابری در برابر نسخه دسکتاپ آفلاین
                  </h2>
                  <p>
                    در نسخه ابری، داده‌های سازمان شما روی سرورهای امن ذخیره می‌شود. در نسخه
                    دسکتاپ آفلاین، اطلاعات تجاری به‌صورت محلی روی دستگاه خود شما باقی می‌ماند
                    و تنها ثبت‌نام حساب و بررسی وضعیت اشتراک با سرور مرکزی همگام‌سازی می‌شود.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f]">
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
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f]">
                    1. Information We Collect
                  </h2>
                  <p>
                    We collect account registration details (name, email, salted password
                    hash), business records and uploaded media you choose to store in your
                    workspace, and security audit logs required to protect your account.
                  </p>
                </section>

                <section className="space-y-1.5">
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f]">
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
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f]">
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
                  <h2 className="text-[16px] font-semibold text-[#1d1d1f]">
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
          <article className="bg-white border border-[#d2d2d7]/60 rounded-[22px] p-6 sm:p-8 space-y-6 shadow-[0_8px_30px_rgba(0,0,0,0.03)]">
            <div className="flex items-start gap-3 pb-5 border-b border-[#f5f5f7]">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <MessageSquare className="w-5 h-5" />
              </div>
              <div>
                <h1 className="font-display text-[22px] font-bold text-[#1d1d1f]">
                  {isFa ? 'تماس با ما و پشتیبانی' : 'Contact & Support'}
                </h1>
                <p className="text-[12.5px] text-[#6e6e73] mt-1">
                  {isFa
                    ? 'پاسخگویی به سوالات فروش، اشتراک، پشتیبانی فنی و گزارش‌های امنیتی'
                    : 'Sales inquiries, subscription billing support, technical help, and security reports'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-5 rounded-2xl bg-[#f5f5f7]/70 border border-[#e5e5ea] space-y-2">
                <div className="flex items-center gap-2 text-[#1d1d1f] font-semibold text-[14.5px]">
                  <Mail className="w-4 h-4 text-[#0071e3]" />
                  <span>{isFa ? 'پشتیبانی و امور اشتراک' : 'General & Billing Support'}</span>
                </div>
                <p className="text-[13px] text-[#6e6e73] leading-relaxed">
                  {isFa
                    ? 'برای پیگیری تراکنش‌ها، فعال‌سازی اشتراک، انتقال دیتا و راهنمایی فنی از طریق ایمیل پشتیبانی با ما در ارتباط باشید.'
                    : 'Reach out for subscription billing, invoices, data migration, or technical troubleshooting.'}
                </p>
                <a
                  href="mailto:support@brandyar.com"
                  dir="ltr"
                  className="inline-block text-[13.5px] font-mono font-medium text-[#0071e3] hover:underline pt-1"
                >
                  support@brandyar.com
                </a>
              </div>

              <div className="p-5 rounded-2xl bg-[#f5f5f7]/70 border border-[#e5e5ea] space-y-2">
                <div className="flex items-center gap-2 text-[#1d1d1f] font-semibold text-[14.5px]">
                  <Shield className="w-4 h-4 text-emerald-600" />
                  <span>{isFa ? 'گزارش‌های امنیتی و حریم خصوصی' : 'Security & Privacy Requests'}</span>
                </div>
                <p className="text-[13px] text-[#6e6e73] leading-relaxed">
                  {isFa
                    ? 'برای گزارش آسیب‌پذیری‌های احتمالی یا درخواست‌های مربوط به حریم خصوصی و حذف اطلاعات.'
                    : 'For responsible security disclosures, privacy inquiries, or data deletion requests.'}
                </p>
                <a
                  href="mailto:security@brandyar.com"
                  dir="ltr"
                  className="inline-block text-[13.5px] font-mono font-medium text-[#0071e3] hover:underline pt-1"
                >
                  security@brandyar.com
                </a>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center gap-3 text-[13px] text-[#424245]">
              <Clock className="w-4 h-4 text-[#0071e3] shrink-0" />
              <span>
                {isFa
                  ? 'ساعات پاسخگویی پشتیبانی: شنبه تا چهارشنبه ۹ تا ۱۸ (پنج‌شنبه‌ها ۹ تا ۱۳) — میانگین زمان پاسخگویی زیر ۲۴ ساعت کاری.'
                  : 'Support hours: Monday–Friday, 09:00–18:00 UTC · Typical response time under 24 business hours.'}
              </span>
            </div>
          </article>
        )}
      </main>

      {/* Footer */}
      <footer className="py-6 border-t border-[#d2d2d7]/60 bg-white/70">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-between gap-3 text-[12px] text-[#6e6e73]">
          <span>
            © {new Date().getFullYear()} {isFa ? 'برندیار' : 'Brandyar'}
          </span>
          <div className="flex items-center gap-4">
            {tabs.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTabClick(item.id)}
                className="hover:text-[#0071e3] transition-colors"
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
