import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Cloud,
  CreditCard,
  Crown,
  Globe,
  HardDrive,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  apiGetBillingCatalog,
  apiInitiateSubscriptionCheckout,
  type BillingCurrency,
  type BillingCycle,
  type PlatformPaymentProvider,
  type SubscriptionPlanItem,
  type UserBillingCatalog,
} from '../lib/api';
import { formatDate } from '../lib/format';
import { translateError } from '../lib/i18n';
import { useWorkspace } from '../store/useWorkspaceStore';

function formatPlanPrice(
  amountMinor: number,
  currency: BillingCurrency,
  isFa: boolean,
): string {
  if (amountMinor <= 0) {
    return isFa ? 'رایگان' : 'Free';
  }
  if (currency === 'IRT') {
    return isFa
      ? `${amountMinor.toLocaleString('fa-IR')} تومان`
      : `${amountMinor.toLocaleString('en-US')} IRT`;
  }
  const major = amountMinor / 100;
  const symbol = currency === 'EUR' ? '€' : '$';
  return `${symbol}${major % 1 === 0 ? major.toFixed(0) : major.toFixed(2)}`;
}

function getPlanPriceMinor(
  plan: SubscriptionPlanItem,
  currency: BillingCurrency,
  cycle: BillingCycle,
): number {
  if (currency === 'IRT') {
    return cycle === 'annual' ? plan.priceAnnualIrt : plan.priceMonthlyIrt;
  }
  if (currency === 'EUR') {
    return cycle === 'annual'
      ? plan.priceAnnualEurCents
      : plan.priceMonthlyEurCents;
  }
  return cycle === 'annual'
    ? plan.priceAnnualUsdCents
    : plan.priceMonthlyUsdCents;
}

function gatewayDisplayLabel(
  provider: PlatformPaymentProvider,
  labelFa: string,
  labelEn: string,
  isFa: boolean,
): string {
  if (isFa) return labelFa || provider;
  return labelEn || provider;
}

interface BillingPlansPanelProps {
  hideSummaryBanner?: boolean;
  localeOverride?: 'fa' | 'en';
  onChooseDesktopFree?: () => void;
}

export function BillingPlansPanel({
  hideSummaryBanner = false,
  localeOverride,
  onChooseDesktopFree,
}: BillingPlansPanelProps = {}) {
  const {
    state,
    authToken,
    user,
    updateCurrentUserSubscription,
    refreshWorkspaceSession,
  } = useWorkspace();
  const locale = localeOverride ?? state.config.locale;
  const calendar = state.config.calendar;
  const isFa = locale === 'fa';
  const defaultCurrency: BillingCurrency = isFa ? 'IRT' : 'USD';

  const [catalog, setCatalog] = useState<UserBillingCatalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [currency, setCurrency] = useState<BillingCurrency>(defaultCurrency);
  const [checkoutKey, setCheckoutKey] = useState<string | null>(null);

  useEffect(() => {
    if (isFa) {
      setCurrency('IRT');
    } else {
      setCurrency((prev) => (prev === 'IRT' ? 'USD' : prev));
    }
  }, [isFa]);

  const effectiveCurrency: BillingCurrency = isFa
    ? 'IRT'
    : currency === 'IRT'
      ? 'USD'
      : currency;

  const loadCatalog = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiGetBillingCatalog(authToken);
      setCatalog(data);
      if (data.subscription) {
        const wasLocked =
          user?.subscription && !user.subscription.hasCloudPanelAccess;
        updateCurrentUserSubscription(data.subscription);
        if (wasLocked && data.subscription.hasCloudPanelAccess) {
          void refreshWorkspaceSession();
        }
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? translateError(locale, err.message)
          : isFa
            ? 'بارگذاری اطلاعات پلن‌ها و اشتراک ناموفق بود.'
            : 'Failed to load subscription plans.',
      );
    } finally {
      setLoading(false);
    }
  }, [
    authToken,
    isFa,
    locale,
    refreshWorkspaceSession,
    updateCurrentUserSubscription,
    user?.subscription,
  ]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const handleCheckout = async (
    plan: SubscriptionPlanItem,
    provider: PlatformPaymentProvider,
  ) => {
    if (!authToken) return;
    const key = `${plan.id}:${provider}`;
    setCheckoutKey(key);
    setError(null);
    setNotice(null);
    try {
      const res = await apiInitiateSubscriptionCheckout(authToken, {
        planId: plan.id,
        billingCycle: cycle,
        provider,
        currency: effectiveCurrency,
      });

      if (res.activatedImmediately) {
        if (res.subscription) {
          updateCurrentUserSubscription(res.subscription);
        }
        setNotice(
          isFa
            ? `پلن «${plan.nameFa}» بلافاصله برای حساب شما فعال شد.`
            : `Plan "${plan.nameEn}" is now active on your account.`,
        );
        await loadCatalog();
        return;
      }

      if (res.paymentUrl) {
        window.location.assign(res.paymentUrl);
        return;
      }

      setError(
        isFa
          ? 'لینک پرداخت از درگاه دریافت نشد.'
          : 'No checkout redirect URL returned by the gateway.',
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? translateError(locale, err.message)
          : isFa
            ? 'شروع فرآیند پرداخت ناموفق بود.'
            : 'Failed to start checkout.',
      );
    } finally {
      setCheckoutKey(null);
    }
  };

  const currentSub = catalog?.subscription ?? user?.subscription;
  const activeGatewaysForCurrency = (catalog?.gateways ?? []).filter((gw) => {
    if (isFa) {
      return gw.provider === 'zibal' && gw.supportedCurrencies.includes('IRT');
    }
    return (
      (gw.provider === 'stripe' || gw.provider === 'paypal') &&
      gw.supportedCurrencies.includes(effectiveCurrency)
    );
  });

  const planTierLabel = (tier?: string) => {
    if (tier === 'enterprise') return isFa ? 'سازمانی (Enterprise)' : 'Enterprise';
    if (tier === 'pro') return isFa ? 'پرو (Pro)' : 'Pro';
    return isFa ? 'رایگان (Free)' : 'Free';
  };

  const statusBadge = (status?: string) => {
    if (status === 'trial') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-semibold rounded-md bg-blue-50 text-[#0071e3] border border-blue-200/80">
          {isFa ? 'دوره آزمایشی رایگان' : 'Free Trial'}
        </span>
      );
    }
    if (status === 'paid' || status === 'active') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-semibold rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="w-3 h-3" />
          {status === 'paid'
            ? isFa
              ? 'پرداخت موفق'
              : 'Paid'
            : isFa
              ? 'فعال'
              : 'Active'}
        </span>
      );
    }
    if (status === 'pending') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 text-[11px] font-semibold rounded-md bg-amber-50 text-amber-800 border border-amber-200">
          {isFa ? 'در انتظار پرداخت' : 'Pending'}
        </span>
      );
    }
    if (status === 'expired') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 text-[11px] font-semibold rounded-md bg-rose-50 text-rose-700 border border-rose-200">
          {isFa ? 'منقضی‌شده' : 'Expired'}
        </span>
      );
    }
    if (status === 'cancelled') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 text-[11px] font-semibold rounded-md bg-[#f5f5f7] text-[#6e6e73] border border-[#d2d2d7]">
          {isFa ? 'لغوشده' : 'Cancelled'}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 text-[11px] font-semibold rounded-md bg-rose-50 text-rose-700 border border-rose-200">
        {isFa ? 'ناموفق' : 'Failed'}
      </span>
    );
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Current Subscription Summary Banner */}
      {!hideSummaryBanner && (
      <div className="bg-white border border-[#d2d2d7]/60 rounded-[20px] p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-[#1d1d1f] text-white flex items-center justify-center shrink-0">
            {currentSub?.canUseDesktopOnline ? (
              <Crown className="w-5 h-5 text-amber-400" />
            ) : (
              <CreditCard className="w-5 h-5" />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[16px] font-semibold text-[#1d1d1f]">
                {isFa ? 'وضعیت اشتراک فعلی شما:' : 'Your Current Subscription:'}{' '}
                <span>{planTierLabel(currentSub?.plan)}</span>
              </h3>
              {statusBadge(currentSub?.status ?? 'active')}
            </div>
            <p className="text-[12.5px] text-[#6e6e73] mt-1 leading-relaxed">
              {currentSub?.canUseDesktopOnline
                ? isFa
                  ? 'حساب شما دارای دسترسی کامل کلود است؛ اطلاعات به‌صورت پیش‌فرض و آنی روی سرور ابری ذخیره می‌شود و امکان انتقال اختیاری به دیتابیس محلی دسکتاپ نیز فعال است.'
                  : 'Your account has full Cloud Pro access — data is saved online in the cloud by default, with optional confirmed transfer to Desktop Offline mode.'
                : isFa
                  ? 'در طرح رایگان می‌توانید به‌صورت آفلاین روی دسکتاپ کار کنید. با ارتقا به پرو یا سازمانی، ذخیره‌سازی ابری آنی، همگام‌سازی تیمی و وب‌سایت فعال می‌شود.'
                  : 'On the Free plan you can work offline on Desktop. Upgrade to Pro or Enterprise for automatic cloud sync, multi-user access, and online storefront.'}
            </p>
            {currentSub?.expiresAt && (
              <div className="text-[12px] text-[#424245] mt-1.5">
                {isFa ? 'تاریخ اعتبار تا: ' : 'Valid until: '}
                <span className="font-semibold">
                  {formatDate(currentSub.expiresAt, calendar, locale)}
                </span>
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadCatalog()}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-[#86868b] disabled:opacity-60 self-start shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{isFa ? 'بروزرسانی وضعیت' : 'Refresh'}</span>
        </button>
      </div>
      )}

      {/* Market / Currency & Billing Cycle Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-[#d2d2d7]/60 rounded-[18px] p-4">
        <div className="flex flex-wrap items-center gap-2">
          {isFa ? (
            <div className="flex items-center gap-2 text-[12.5px] text-[#424245] px-1">
              <ShieldCheck className="w-4 h-4 text-[#0071e3] shrink-0" />
              <span>پرداخت ریالی با کارت‌های شتاب از طریق درگاه زیبال (تومان)</span>
            </div>
          ) : (
            <>
              <span className="text-[12px] font-medium text-[#6e6e73] px-1">
                Currency:
              </span>
              <div className="inline-flex p-1 bg-[#f5f5f7] rounded-full">
                {(
                  [
                    ['USD', 'Global · USD'],
                    ['EUR', 'Europe · EUR'],
                  ] as const
                ).map(([cur, label]) => (
                  <button
                    key={cur}
                    type="button"
                    onClick={() => setCurrency(cur)}
                    className={`px-3.5 py-1.5 text-[12px] font-medium rounded-full transition-all ${
                      effectiveCurrency === cur
                        ? 'bg-white text-[#1d1d1f] shadow-sm'
                        : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="inline-flex p-1 bg-[#f5f5f7] rounded-full self-start">
          <button
            type="button"
            onClick={() => setCycle('monthly')}
            className={`px-3.5 py-1.5 text-[12px] font-medium rounded-full transition-all ${
              cycle === 'monthly'
                ? 'bg-white text-[#1d1d1f] shadow-sm'
                : 'text-[#6e6e73] hover:text-[#1d1d1f]'
            }`}
          >
            {isFa ? 'ماهانه' : 'Monthly'}
          </button>
          <button
            type="button"
            onClick={() => setCycle('annual')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-medium rounded-full transition-all ${
              cycle === 'annual'
                ? 'bg-[#1d1d1f] text-white shadow-sm'
                : 'text-[#6e6e73] hover:text-[#1d1d1f]'
            }`}
          >
            <Sparkles className="w-3 h-3" />
            <span>{isFa ? 'سالانه (به‌صرفه)' : 'Annual (Save)'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-[14px] bg-rose-50 border border-rose-200 text-rose-800 text-[13px] flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="p-3.5 rounded-[14px] bg-emerald-50 border border-emerald-200 text-emerald-800 text-[13px] flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {/* Plans Grid */}
      {loading && !catalog ? (
        <div className="py-16 flex items-center justify-center text-[#6e6e73]">
          <Loader2 className="w-6 h-6 animate-spin text-[#0071e3]" />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(catalog?.plans ?? []).map((plan) => {
            const priceMinor = getPlanPriceMinor(plan, effectiveCurrency, cycle);
            const isFree = priceMinor <= 0;
            const isCurrentTier = currentSub?.plan === plan.tier;
            const features = isFa ? plan.featuresFa : plan.featuresEn;
            const badge = isFa ? plan.badgeFa : plan.badgeEn;

            return (
              <div
                key={plan.id}
                className={`rounded-[22px] p-6 flex flex-col justify-between transition-all ${
                  plan.isFeatured
                    ? 'bg-[#1d1d1f] text-white border border-[#1d1d1f] shadow-[0_12px_32px_rgba(0,0,0,0.14)]'
                    : 'bg-white text-[#1d1d1f] border border-[#d2d2d7]/70'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-[18px] font-semibold tracking-tight">
                        {isFa ? plan.nameFa : plan.nameEn}
                      </h4>
                      <p
                        className={`text-[12.5px] mt-1 leading-relaxed ${
                          plan.isFeatured ? 'text-[#a1a1a6]' : 'text-[#6e6e73]'
                        }`}
                      >
                        {isFa ? plan.descriptionFa : plan.descriptionEn}
                      </p>
                    </div>
                    {badge && (
                      <span
                        className={`px-2.5 py-1 text-[10.5px] font-semibold rounded-full shrink-0 ${
                          plan.isFeatured
                            ? 'bg-[#0071e3] text-white'
                            : 'bg-[#f5f5f7] text-[#1d1d1f] border border-[#d2d2d7]'
                        }`}
                      >
                        {badge}
                      </span>
                    )}
                  </div>

                  {/* Price */}
                  <div className="pt-2 pb-3 border-b border-current/10">
                    <div className="text-[28px] font-bold tracking-tight tabular-nums">
                      {formatPlanPrice(priceMinor, effectiveCurrency, isFa)}
                    </div>
                    {!isFree && (
                      <div
                        className={`text-[12px] mt-0.5 ${
                          plan.isFeatured ? 'text-[#a1a1a6]' : 'text-[#6e6e73]'
                        }`}
                      >
                        {cycle === 'annual'
                          ? isFa
                            ? 'پرداخت سالانه (۱۲ ماهه)'
                            : 'Billed annually (12 months)'
                          : isFa
                            ? 'پرداخت ماهانه (۳۰ روزه)'
                            : 'Billed monthly (30 days)'}
                      </div>
                    )}
                  </div>

                  {/* Key Technical Entitlements */}
                  <div
                    className={`grid grid-cols-1 gap-2 text-[12px] ${
                      plan.isFeatured ? 'text-[#e5e5ea]' : 'text-[#424245]'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <Users className="w-3.5 h-3.5 shrink-0 opacity-75" />
                      <span>
                        {isFa
                          ? `حداکثر ${plan.maxSeats} کاربر همزمان`
                          : `Up to ${plan.maxSeats} seats`}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {plan.allowsDesktopOnline ? (
                        <Cloud className="w-3.5 h-3.5 shrink-0 text-[#0071e3]" />
                      ) : (
                        <HardDrive className="w-3.5 h-3.5 shrink-0 opacity-75" />
                      )}
                      <span>
                        {plan.allowsDesktopOnline
                          ? isFa
                            ? 'ذخیره‌سازی آنلاین کلود (پیش‌فرض) + حالت آفلاین اختیاری'
                            : 'Cloud Online default + optional Offline Desktop mode'
                          : isFa
                            ? 'فقط نسخه دسکتاپ آفلاین و شبکه داخلی'
                            : 'Offline Desktop & local LAN only'}
                      </span>
                    </div>
                    {plan.allowsStorefront && (
                      <div className="flex items-center gap-2">
                        <Globe className="w-3.5 h-3.5 shrink-0 opacity-75" />
                        <span>
                          {isFa
                            ? 'فروشگاه اینترنتی و درگاه پرداخت اختصاصی'
                            : 'Public Storefront & customer portal'}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Feature Bullets */}
                  {features.length > 0 && (
                    <ul className="space-y-2 pt-2">
                      {features.map((feat, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2 text-[12.5px] leading-snug"
                        >
                          <Check
                            className={`w-4 h-4 shrink-0 mt-0.5 ${
                              plan.isFeatured ? 'text-emerald-400' : 'text-emerald-600'
                            }`}
                          />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Checkout / Action Buttons */}
                <div className="pt-6 space-y-2">
                  {isFree ? (
                    onChooseDesktopFree ? (
                      <button
                        type="button"
                        onClick={onChooseDesktopFree}
                        className={`w-full py-2.5 px-4 rounded-xl text-[13px] font-medium transition-colors ${
                          plan.isFeatured
                            ? 'bg-white text-[#1d1d1f] hover:bg-[#f5f5f7]'
                            : 'bg-[#f5f5f7] text-[#1d1d1f] border border-[#d2d2d7] hover:border-[#86868b]'
                        }`}
                      >
                        {isFa
                          ? 'دریافت نسخه رایگان دسکتاپ'
                          : 'Get Free Desktop Edition'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isCurrentTier || checkoutKey !== null}
                        onClick={() =>
                          void handleCheckout(
                            plan,
                            isFa ? 'zibal' : 'stripe',
                          )
                        }
                        className={`w-full py-2.5 px-4 rounded-xl text-[13px] font-medium transition-colors disabled:opacity-50 ${
                          plan.isFeatured
                            ? 'bg-white text-[#1d1d1f] hover:bg-[#f5f5f7]'
                            : 'bg-[#f5f5f7] text-[#1d1d1f] border border-[#d2d2d7] hover:border-[#86868b]'
                        }`}
                      >
                        {isCurrentTier
                          ? isFa
                            ? 'طرح رایگان (دسکتاپ)'
                            : 'Free Plan (Desktop)'
                          : isFa
                            ? 'انتخاب طرح رایگان'
                            : 'Switch to Free'}
                      </button>
                    )
                  ) : activeGatewaysForCurrency.length === 0 ? (
                    <div
                      className={`p-3 rounded-[12px] text-[12px] text-center ${
                        plan.isFeatured
                          ? 'bg-white/10 text-[#d2d2d7]'
                          : 'bg-[#f5f5f7] text-[#6e6e73]'
                      }`}
                    >
                      {isFa
                        ? 'درگاه پرداختی برای این ارز در پنل پلتفرم فعال نشده است.'
                        : 'No payment gateway is enabled for this currency yet.'}
                    </div>
                  ) : (
                    activeGatewaysForCurrency.map((gw) => {
                      const busy = checkoutKey === `${plan.id}:${gw.provider}`;
                      const isActivePaidCurrent =
                        isCurrentTier &&
                        currentSub?.status === 'active' &&
                        !currentSub?.isExpired;
                      return (
                        <button
                          key={gw.provider}
                          type="button"
                          disabled={checkoutKey !== null}
                          onClick={() => void handleCheckout(plan, gw.provider)}
                          className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-[13px] font-medium transition-colors disabled:opacity-60 ${
                            plan.isFeatured
                              ? 'bg-[#0071e3] text-white hover:bg-[#0077ed]'
                              : 'bg-[#1d1d1f] text-white hover:bg-[#333336]'
                          }`}
                        >
                          {busy ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <ShieldCheck className="w-4 h-4" />
                          )}
                          <span>
                            {isActivePaidCurrent
                              ? isFa
                                ? `تمدید با ${gatewayDisplayLabel(gw.provider, gw.labelFa, gw.labelEn, isFa)}`
                                : `Renew via ${gatewayDisplayLabel(gw.provider, gw.labelFa, gw.labelEn, isFa)}`
                              : isFa
                                ? `ارتقا با ${gatewayDisplayLabel(gw.provider, gw.labelFa, gw.labelEn, isFa)}`
                                : `Upgrade via ${gatewayDisplayLabel(gw.provider, gw.labelFa, gw.labelEn, isFa)}`}
                          </span>
                          {gw.sandbox && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/20">
                              {isFa ? 'تست' : 'Test'}
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Personal Subscription Payment History */}
      {catalog && catalog.payments.length > 0 && (
        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden">
          <div className="px-6 py-4 border-b border-[#f5f5f7]">
            <h3 className="text-[15px] font-semibold text-[#1d1d1f]">
              {isFa ? 'سوابق پرداخت اشتراک' : 'Subscription Payment History'}
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="bg-[#f5f5f7]/60 text-[#6e6e73] text-[12px]">
                <tr>
                  <th className="text-start font-medium px-6 py-3">
                    {isFa ? 'پلن / دوره' : 'Plan / Cycle'}
                  </th>
                  <th className="text-start font-medium px-4 py-3">
                    {isFa ? 'درگاه' : 'Gateway'}
                  </th>
                  <th className="text-end font-medium px-4 py-3">
                    {isFa ? 'مبلغ' : 'Amount'}
                  </th>
                  <th className="text-start font-medium px-4 py-3">
                    {isFa ? 'کد پیگیری' : 'Reference'}
                  </th>
                  <th className="text-start font-medium px-4 py-3">
                    {isFa ? 'وضعیت' : 'Status'}
                  </th>
                  <th className="text-end font-medium px-6 py-3">
                    {isFa ? 'تاریخ' : 'Date'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f5f5f7]">
                {catalog.payments.map((p) => (
                  <tr key={p.id} className="hover:bg-[#f5f5f7]/40">
                    <td className="px-6 py-3 font-medium text-[#1d1d1f]">
                      <span className="uppercase">{p.planCode}</span>
                      <span className="text-[#6e6e73] text-[12px] ms-2">
                        ({p.billingCycle === 'annual' ? (isFa ? 'سالانه' : 'Annual') : isFa ? 'ماهانه' : 'Monthly'})
                      </span>
                    </td>
                    <td className="px-4 py-3 uppercase text-[12px] text-[#424245]">
                      {p.provider}
                      {p.sandbox && (
                        <span className="ms-1.5 text-[10.5px] text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded-full">
                          Sandbox
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-end font-medium tabular-nums">
                      {formatPlanPrice(p.amountMinor, p.currency, isFa)}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11.5px] text-[#6e6e73]">
                      {p.refId || '—'}
                    </td>
                    <td className="px-4 py-3">{statusBadge(p.status)}</td>
                    <td className="px-6 py-3 text-end text-[12px] text-[#6e6e73] tabular-nums">
                      {formatDate(p.createdAt, calendar, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#6e6e73]">
        <span>
          {isFa
            ? 'پرداخت اشتراک به معنای پذیرش قوانین استفاده و سیاست حریم خصوصی برندیار است.'
            : 'By subscribing, you agree to Brandyar Terms of Service and Privacy Policy.'}
        </span>
        <div className="flex items-center gap-3.5">
          {(
            [
              { slug: 'terms', fa: 'قوانین و مقررات', en: 'Terms' },
              { slug: 'privacy', fa: 'حریم خصوصی', en: 'Privacy' },
              { slug: 'contact', fa: 'پشتیبانی', en: 'Contact' },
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
              className="text-[#0071e3] hover:underline"
            >
              {isFa ? item.fa : item.en}
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
