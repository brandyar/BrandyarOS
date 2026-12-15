import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Cloud,
  CreditCard,
  Crown,
  ExternalLink,
  Globe,
  HardDrive,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  apiCreateBillingPortalSession,
  apiGetBillingCatalog,
  apiInitiateSubscriptionCheckout,
  type BillingCurrency,
  type BillingCycle,
  type CheckoutMode,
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
      ? `${Math.round(amountMinor).toLocaleString('fa-IR')} تومان`
      : `${Math.round(amountMinor).toLocaleString('en-US')} IRT`;
  }
  const major = amountMinor / 100;
  const symbol =
    currency === 'EUR'
      ? '€'
      : currency === 'GBP'
        ? '£'
        : currency === 'AED'
          ? 'AED '
          : '$';
  return `${symbol}${major % 1 === 0 ? major.toFixed(0) : major.toFixed(2)}`;
}

interface PlanSeatCalc {
  effectiveSeats: number;
  includedSeats: number;
  extraSeats: number;
  baseMinor: number;
  extraSeatUnitMinor: number;
  totalMinor: number;
  isPurePerUser: boolean;
}

function computeClientSeatPricing(
  plan: SubscriptionPlanItem,
  requestedSeats: number,
  currency: BillingCurrency,
  cycle: BillingCycle,
  fxRates?: { GBP?: number; AED?: number },
): PlanSeatCalc {
  const maxSeats = Math.max(1, plan.maxSeats || 3);
  const includedSeats = Math.max(1, Math.min(maxSeats, plan.includedSeats || 3));
  const effectiveSeats = Math.max(
    includedSeats,
    Math.min(maxSeats, Math.floor(requestedSeats)),
  );
  const extraSeats = Math.max(0, effectiveSeats - includedSeats);

  let baseMinor = 0;
  let extraSeatUnitMinor = 0;
  if (currency === 'IRT') {
    baseMinor = cycle === 'annual' ? plan.priceAnnualIrt : plan.priceMonthlyIrt;
    extraSeatUnitMinor =
      cycle === 'annual' ? plan.extraSeatAnnualIrt : plan.extraSeatMonthlyIrt;
  } else if (currency === 'EUR') {
    baseMinor =
      cycle === 'annual' ? plan.priceAnnualEurCents : plan.priceMonthlyEurCents;
    extraSeatUnitMinor =
      cycle === 'annual'
        ? plan.extraSeatAnnualEurCents
        : plan.extraSeatMonthlyEurCents;
  } else if (currency === 'GBP' || currency === 'AED') {
    const rate =
      currency === 'GBP'
        ? fxRates?.GBP ?? 0.79
        : fxRates?.AED ?? 3.6725;
    const usdBase =
      cycle === 'annual' ? plan.priceAnnualUsdCents : plan.priceMonthlyUsdCents;
    const usdExtra =
      cycle === 'annual'
        ? plan.extraSeatAnnualUsdCents
        : plan.extraSeatMonthlyUsdCents;
    baseMinor = Math.round(usdBase * rate);
    extraSeatUnitMinor = Math.round(usdExtra * rate);
  } else {
    baseMinor =
      cycle === 'annual' ? plan.priceAnnualUsdCents : plan.priceMonthlyUsdCents;
    extraSeatUnitMinor =
      cycle === 'annual'
        ? plan.extraSeatAnnualUsdCents
        : plan.extraSeatMonthlyUsdCents;
  }

  const totalMinor = Math.max(
    0,
    Math.round(baseMinor + extraSeats * extraSeatUnitMinor),
  );
  const isPurePerUser =
    includedSeats === 1 && baseMinor > 0 && baseMinor === extraSeatUnitMinor;

  return {
    effectiveSeats,
    includedSeats,
    extraSeats,
    baseMinor,
    extraSeatUnitMinor,
    totalMinor,
    isPurePerUser,
  };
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

const TEAM_PRESETS = [3, 5, 10, 20, 50] as const;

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
  const [selectedSeats, setSelectedSeats] = useState<number>(3);
  const [seatsInitialized, setSeatsInitialized] = useState(false);
  const [checkoutKey, setCheckoutKey] = useState<string | null>(null);
  const [portalBusy, setPortalBusy] = useState(false);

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
      if (!seatsInitialized) {
        const activeCount = Math.max(1, data.seatUsage?.activeMembers ?? 1);
        const purchased = Math.max(activeCount, data.seatUsage?.purchasedSeats ?? 3);
        // Default selector to current purchased seats (or at least 3)
        setSelectedSeats(Math.max(3, purchased));
        setSeatsInitialized(true);
      }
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
    seatsInitialized,
    updateCurrentUserSubscription,
    user?.subscription,
  ]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const seatUsage = catalog?.seatUsage;
  const activeMembers = Math.max(1, seatUsage?.activeMembers ?? 1);
  const purchasedSeats = Math.max(
    1,
    seatUsage?.purchasedSeats ?? catalog?.subscription?.maxSeats ?? user?.subscription?.maxSeats ?? 3,
  );

  const highestPlanSeats = useMemo(() => {
    const maxFound = (catalog?.plans ?? []).reduce(
      (acc, p) => Math.max(acc, p.maxSeats || 0),
      50,
    );
    return Math.min(500, Math.max(50, maxFound));
  }, [catalog?.plans]);

  const sliderMax = Math.min(100, highestPlanSeats);
  const minSelectableSeats = Math.max(1, activeMembers);

  const clampSeatInput = (val: number) => {
    if (!Number.isFinite(val)) return minSelectableSeats;
    return Math.max(minSelectableSeats, Math.min(highestPlanSeats, Math.floor(val)));
  };

  const handleCheckout = async (
    plan: SubscriptionPlanItem,
    provider: PlatformPaymentProvider,
    checkoutMode: CheckoutMode = 'plan',
    seatCountOverride?: number,
  ) => {
    if (!authToken) return;
    const targetSeats = seatCountOverride ?? selectedSeats;
    const key = `${plan.id}:${provider}:${checkoutMode}`;
    setCheckoutKey(key);
    setError(null);
    setNotice(null);
    try {
      const res = await apiInitiateSubscriptionCheckout(authToken, {
        planId: plan.id,
        billingCycle: cycle,
        provider,
        currency: effectiveCurrency,
        seatCount: targetSeats,
        checkoutMode,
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

  const handleOpenBillingPortal = async () => {
    if (!authToken || portalBusy) return;
    setPortalBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiCreateBillingPortalSession(authToken);
      if (res.url) {
        window.location.assign(res.url);
        return;
      }
      if (res.notice) {
        setNotice(res.notice);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? translateError(locale, err.message)
          : isFa
            ? 'باز کردن پورتال مدیریت اشتراک و رسیدها ناموفق بود.'
            : 'Unable to open Stripe Billing Portal.',
      );
    } finally {
      setPortalBusy(false);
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

  const statusText = (status?: string) => {
    if (status === 'trial') {
      return (
        <span className="text-[12px] font-medium text-[#0071e3]">
          {isFa ? 'دوره آزمایشی رایگان' : 'Free Trial'}
        </span>
      );
    }
    if (status === 'paid' || status === 'active') {
      return (
        <span className="inline-flex items-center gap-1 text-[12px] font-medium text-emerald-700">
          <CheckCircle2 className="w-3.5 h-3.5" />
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
        <span className="text-[12px] font-medium text-amber-700">
          {isFa ? 'در انتظار پرداخت' : 'Pending'}
        </span>
      );
    }
    if (status === 'expired') {
      return (
        <span className="text-[12px] font-medium text-rose-700">
          {isFa ? 'منقضی‌شده' : 'Expired'}
        </span>
      );
    }
    if (status === 'cancelled') {
      return (
        <span className="text-[12px] font-medium text-[#6e6e73]">
          {isFa ? 'لغوشده' : 'Cancelled'}
        </span>
      );
    }
    return (
      <span className="text-[12px] font-medium text-rose-700">
        {isFa ? 'ناموفق' : 'Failed'}
      </span>
    );
  };

  const seatFillPercent = Math.min(
    100,
    Math.round((activeMembers / Math.max(1, purchasedSeats)) * 100),
  );
  const freeSeatsRemaining = Math.max(0, purchasedSeats - activeMembers);

  const isActivePaidSub =
    currentSub?.plan !== 'free' &&
    currentSub?.status === 'active' &&
    !currentSub?.isExpired &&
    Boolean(seatUsage?.remainingDays && seatUsage.remainingDays > 0);

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Current Subscription & Seat Usage Summary */}
      {!hideSummaryBanner && (
        <div className="bg-white border border-[#d2d2d7]/70 rounded-[20px] p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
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
                  <h3 className="font-display text-[16px] font-semibold text-[#1d1d1f]">
                    {isFa ? 'اشتراک فعلی سازمان:' : 'Current Organization Plan:'}{' '}
                    <span>{planTierLabel(currentSub?.plan)}</span>
                  </h3>
                  <span className="text-[#d2d2d7]" aria-hidden="true">
                    ·
                  </span>
                  {statusText(currentSub?.status ?? 'active')}
                </div>
                <p className="text-[12.5px] text-[#6e6e73] mt-1 leading-relaxed max-w-2xl">
                  {currentSub?.canUseDesktopOnline
                    ? isFa
                      ? 'تمامی ماژول‌های ابری، فروشگاه آنلاین و دسترسی دسکتاپ/وب فعال هستند. با تغییر تعداد صندلی‌ها، ظرفیت تیم شما بلافاصله به‌روزرسانی می‌شود.'
                      : 'Cloud modules, online storefront, and Desktop/Web access are active. Adjust seat capacity anytime as your team grows.'
                    : isFa
                      ? 'نسخه رایگان دسکتاپ تا ۳ کاربر آفلاین/شبکه داخلی رایگان است. برای دسترسی ابری، وب‌سایت و تیم‌های بزرگ‌تر، تعداد نفرات تیم را پایین انتخاب کنید.'
                      : 'Offline Desktop is free for up to 3 local LAN users. Choose your team size below to unlock Cloud access, Storefront, and scalable seats.'}
                </p>
                {currentSub?.expiresAt && (
                  <div className="text-[12px] text-[#424245] mt-1.5 tabular-nums">
                    {isFa ? 'اعتبار تا: ' : 'Valid until: '}
                    <span className="font-semibold">
                      {formatDate(currentSub.expiresAt, calendar, locale)}
                    </span>
                    {seatUsage?.remainingDays ? (
                      <span className="text-[#6e6e73]">
                        {' '}
                        · {seatUsage.remainingDays}{' '}
                        {isFa ? 'روز باقیمانده' : 'days left'}
                      </span>
                    ) : null}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 self-start shrink-0">
              {!isFa && catalog?.billingPortal?.stripeEnabled && (
                <button
                  type="button"
                  disabled={portalBusy}
                  onClick={() => void handleOpenBillingPortal()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-[12.5px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] disabled:opacity-60 whitespace-nowrap"
                >
                  {portalBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ExternalLink className="w-3.5 h-3.5 text-[#0071e3]" />
                  )}
                  <span>Manage Billing & Receipts</span>
                </button>
              )}
              <button
                type="button"
                disabled={loading}
                onClick={() => void loadCatalog()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-[#86868b] disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>{isFa ? 'بروزرسانی وضعیت' : 'Refresh'}</span>
              </button>
            </div>
          </div>

          {/* Seat Meter */}
          <div className="pt-4 border-t border-[#f5f5f7] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
              <div className="flex items-center gap-2 text-[#1d1d1f] font-medium tabular-nums">
                <Users className="w-4 h-4 text-[#0071e3]" />
                <span>
                  {isFa
                    ? `${activeMembers} از ${purchasedSeats} صندلی فعال استفاده شده`
                    : `${activeMembers} of ${purchasedSeats} active seats used`}
                </span>
                <span className="text-[#d2d2d7]" aria-hidden="true">
                  ·
                </span>
                <span
                  className={
                    freeSeatsRemaining === 0 ? 'text-amber-700' : 'text-[#6e6e73] font-normal'
                  }
                >
                  {freeSeatsRemaining === 0
                    ? isFa
                      ? 'ظرفیت تکمیل است'
                      : 'Capacity full'
                    : isFa
                      ? `${freeSeatsRemaining} ظرفیت خالی`
                      : `${freeSeatsRemaining} available`}
                </span>
              </div>
              <span className="text-[11.5px] text-[#6e6e73]">
                {isFa
                  ? 'با غیرفعال‌کردن هر کارمند، صندلی او بلافاصله آزاد می‌شود.'
                  : 'Deactivating a member immediately frees their seat for reuse.'}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#f5f5f7] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  seatFillPercent >= 100
                    ? 'bg-amber-500'
                    : seatFillPercent >= 80
                      ? 'bg-[#0071e3]'
                      : 'bg-[#1d1d1f]'
                }`}
                style={{ width: `${seatFillPercent}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Interactive Team-Size Calculator & Billing Cycle Controls */}
      <div className="bg-white border border-[#d2d2d7]/70 rounded-[20px] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Team Size Counter */}
          <div className="space-y-1">
            <div className="text-[14px] font-semibold text-[#1d1d1f]">
              {isFa ? 'تعداد اعضای تیم شما چقدر است؟' : 'How many active team members?'}
            </div>
            <p className="text-[12px] text-[#6e6e73]">
              {isFa
                ? 'قیمت هر پلن به‌صورت زنده و شفاف بر اساس تعداد کاربران فعال محاسبه می‌شود.'
                : 'Plan totals update live and transparently based on your active team size.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Stepper + Numeric Input */}
            <div className="inline-flex items-center bg-[#f5f5f7] border border-[#d2d2d7] rounded-full p-1">
              <button
                type="button"
                aria-label={isFa ? 'کاهش تعداد کاربر' : 'Decrease seats'}
                disabled={selectedSeats <= minSelectableSeats}
                onClick={() => setSelectedSeats((s) => clampSeatInput(s - 1))}
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#1d1d1f] hover:bg-white disabled:opacity-35 transition-colors"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <div className="flex items-center gap-1 px-2">
                <input
                  type="number"
                  min={minSelectableSeats}
                  max={highestPlanSeats}
                  dir="ltr"
                  value={selectedSeats}
                  onChange={(e) => {
                    const n = Number.parseInt(e.target.value, 10);
                    if (Number.isFinite(n)) setSelectedSeats(clampSeatInput(n));
                  }}
                  className="w-12 text-center text-[15px] font-bold text-[#1d1d1f] bg-transparent focus:outline-none tabular-nums"
                />
                <span className="text-[12px] text-[#6e6e73] whitespace-nowrap">
                  {isFa ? 'کاربر' : 'seats'}
                </span>
              </div>
              <button
                type="button"
                aria-label={isFa ? 'افزایش تعداد کاربر' : 'Increase seats'}
                disabled={selectedSeats >= highestPlanSeats}
                onClick={() => setSelectedSeats((s) => clampSeatInput(s + 1))}
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#1d1d1f] hover:bg-white disabled:opacity-35 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Quick Presets */}
            <div className="inline-flex items-center gap-1 p-1 bg-[#f5f5f7] rounded-full">
              {TEAM_PRESETS.filter((n) => n >= minSelectableSeats && n <= highestPlanSeats).map(
                (preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setSelectedSeats(preset)}
                    className={`px-3 py-1.5 text-[12px] font-medium rounded-full transition-colors tabular-nums whitespace-nowrap ${
                      selectedSeats === preset
                        ? 'bg-white text-[#1d1d1f] shadow-sm'
                        : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                    }`}
                  >
                    {isFa ? `${preset.toLocaleString('fa-IR')} نفر` : `${preset}`}
                  </button>
                ),
              )}
            </div>
          </div>
        </div>

        {/* Smooth Range Slider */}
        <div className="space-y-1.5">
          <input
            type="range"
            min={minSelectableSeats}
            max={sliderMax}
            value={Math.min(sliderMax, selectedSeats)}
            onChange={(e) => setSelectedSeats(clampSeatInput(Number(e.target.value)))}
            aria-label={isFa ? 'انتخاب تعداد کاربران' : 'Select team seat count'}
            className="w-full h-1.5 bg-[#e5e5ea] rounded-full appearance-none cursor-pointer accent-[#0071e3]"
          />
          <div className="flex items-center justify-between text-[11px] text-[#86868b] tabular-nums">
            <span>
              {isFa
                ? `حداقل ${minSelectableSeats} کاربر (اعضای فعال فعلی)`
                : `Min ${minSelectableSeats} (current active members)`}
            </span>
            <span>
              {isFa
                ? `برای تیم‌های بالای ${sliderMax} نفر عدد را مستقیماً وارد کنید`
                : `Type directly for teams above ${sliderMax} seats`}
            </span>
          </div>
        </div>

        {/* Market / Currency & Cycle Row */}
        <div className="pt-4 border-t border-[#f5f5f7] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {isFa ? (
              <div className="flex items-center gap-2 text-[12.5px] text-[#424245]">
                <ShieldCheck className="w-4 h-4 text-[#0071e3] shrink-0" />
                <span>پرداخت ریالی با کارت‌های شتاب از طریق درگاه زیبال (تومان)</span>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[12px] font-medium text-[#6e6e73]">Currency:</span>
                  <div className="inline-flex flex-wrap p-1 bg-[#f5f5f7] rounded-full">
                    {(
                      [
                        ['USD', 'USD'],
                        ['EUR', 'EUR'],
                        ['GBP', 'GBP'],
                        ['AED', 'AED'],
                      ] as const
                    ).map(([cur, label]) => (
                      <button
                        key={cur}
                        type="button"
                        onClick={() => setCurrency(cur)}
                        className={`px-3.5 py-1.5 text-[12px] font-medium rounded-full transition-colors whitespace-nowrap ${
                          effectiveCurrency === cur
                            ? 'bg-white text-[#1d1d1f] shadow-sm'
                            : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 text-[11.5px] text-[#6e6e73]">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#0071e3] shrink-0" />
                  <span>
                    Stripe Checkout supports automatic VAT/GST calculation (Stripe Tax), Tax ID collection, and downloadable PDF invoices.
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="inline-flex p-1 bg-[#f5f5f7] rounded-full self-start">
            <button
              type="button"
              onClick={() => setCycle('monthly')}
              className={`px-4 py-1.5 text-[12px] font-medium rounded-full transition-colors whitespace-nowrap ${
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
              className={`px-4 py-1.5 text-[12px] font-medium rounded-full transition-colors whitespace-nowrap ${
                cycle === 'annual'
                  ? 'bg-[#1d1d1f] text-white shadow-sm'
                  : 'text-[#6e6e73] hover:text-[#1d1d1f]'
              }`}
            >
              {isFa ? 'سالانه · ۲۰٪ تخفیف' : 'Annual · Save 20%'}
            </button>
          </div>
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
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {(catalog?.plans ?? []).map((plan) => {
            const calc = computeClientSeatPricing(
              plan,
              selectedSeats,
              effectiveCurrency,
              cycle,
              catalog?.billingFxRates,
            );
            const monthlyEquivCalc = computeClientSeatPricing(
              plan,
              selectedSeats,
              effectiveCurrency,
              'monthly',
              catalog?.billingFxRates,
            );
            const isFree = calc.totalMinor <= 0 && plan.tier === 'free';
            const exceedsPlanCap = selectedSeats > plan.maxSeats;
            const isCurrentTier = currentSub?.plan === plan.tier;
            const features = isFa ? plan.featuresFa : plan.featuresEn;
            const kicker = isFa ? plan.badgeFa : plan.badgeEn;

            // Effective monthly price per user for easy comparison
            const monthlyEquivalentTotal =
              cycle === 'annual' ? Math.round(calc.totalMinor / 12) : calc.totalMinor;
            const perSeatMonthly =
              calc.effectiveSeats > 0
                ? Math.round(monthlyEquivalentTotal / calc.effectiveSeats)
                : 0;

            const annualSavingsPct =
              cycle === 'annual' &&
              monthlyEquivCalc.totalMinor > 0 &&
              calc.totalMinor < monthlyEquivCalc.totalMinor * 12
                ? Math.round(
                    ((monthlyEquivCalc.totalMinor * 12 - calc.totalMinor) /
                      (monthlyEquivCalc.totalMinor * 12)) *
                      100,
                  )
                : 0;

            // Check if mid-cycle prorated seat top-up applies to this plan
            const canProrateSeats =
              !isFree &&
              isCurrentTier &&
              isActivePaidSub &&
              !exceedsPlanCap &&
              calc.effectiveSeats > purchasedSeats &&
              Boolean(seatUsage?.remainingDays);

            let proratedMinor = 0;
            let proratedDays = 0;
            let addedSeatDelta = 0;
            if (canProrateSeats && seatUsage?.remainingDays) {
              const basisCycle: BillingCycle =
                seatUsage.currentBillingCycle ??
                (seatUsage.remainingDays > 35 ? 'annual' : 'monthly');
              const totalCycleDays = basisCycle === 'annual' ? 365 : 30;
              proratedDays = Math.min(totalCycleDays, seatUsage.remainingDays);
              addedSeatDelta = calc.effectiveSeats - purchasedSeats;
              const targetBasis = computeClientSeatPricing(
                plan,
                calc.effectiveSeats,
                effectiveCurrency,
                basisCycle,
                catalog?.billingFxRates,
              );
              const currentBasis = computeClientSeatPricing(
                plan,
                purchasedSeats,
                effectiveCurrency,
                basisCycle,
                catalog?.billingFxRates,
              );
              const deltaFull = Math.max(0, targetBasis.totalMinor - currentBasis.totalMinor);
              if (deltaFull > 0) {
                const minCharge = effectiveCurrency === 'IRT' ? 1_000 : 100;
                proratedMinor = Math.max(
                  minCharge,
                  Math.round((deltaFull * proratedDays) / totalCycleDays),
                );
              }
            }

            return (
              <div
                key={plan.id}
                className={`rounded-[22px] p-6 flex flex-col justify-between transition-colors ${
                  plan.isFeatured
                    ? 'bg-[#1d1d1f] text-white border border-[#1d1d1f]'
                    : 'bg-white text-[#1d1d1f] border border-[#d2d2d7]/70'
                }`}
              >
                <div className="space-y-4">
                  {/* Title & Quiet Kicker */}
                  <div>
                    {kicker && (
                      <div
                        className={`text-[11.5px] font-medium mb-1 ${
                          plan.isFeatured ? 'text-[#2997ff]' : 'text-[#0071e3]'
                        }`}
                      >
                        {kicker}
                      </div>
                    )}
                    <h4 className="font-display text-[19px] font-semibold tracking-tight">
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

                  {/* Dynamic Price Block */}
                  <div className="pt-3 pb-4 border-y border-current/10 space-y-1.5">
                    <div className="flex items-baseline gap-1.5 flex-wrap">
                      <span className="font-display text-[28px] font-bold tracking-tight tabular-nums">
                        {formatPlanPrice(calc.totalMinor, effectiveCurrency, isFa)}
                      </span>
                      {!isFree && (
                        <span
                          className={`text-[12.5px] ${
                            plan.isFeatured ? 'text-[#a1a1a6]' : 'text-[#6e6e73]'
                          }`}
                        >
                          {cycle === 'annual'
                            ? isFa
                              ? '/ سال'
                              : '/ year'
                            : isFa
                              ? '/ ماه'
                              : '/ mo'}
                        </span>
                      )}
                    </div>

                    {/* Transparent Formula Breakdown */}
                    {isFree ? (
                      <div
                        className={`text-[12px] tabular-nums ${
                          plan.isFeatured ? 'text-[#a1a1a6]' : 'text-[#6e6e73]'
                        }`}
                      >
                        {isFa
                          ? `رایگان برای همیشه · تا ${plan.maxSeats} کاربر آفلاین و شبکه داخلی`
                          : `Free forever · up to ${plan.maxSeats} offline / LAN seats`}
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <div
                          className={`text-[12px] leading-snug tabular-nums ${
                            plan.isFeatured ? 'text-[#d2d2d7]' : 'text-[#424245]'
                          }`}
                        >
                          {calc.isPurePerUser ? (
                            isFa ? (
                              `${calc.effectiveSeats} کاربر × ${formatPlanPrice(calc.baseMinor, effectiveCurrency, true)}`
                            ) : (
                              `${calc.effectiveSeats} seats × ${formatPlanPrice(calc.baseMinor, effectiveCurrency, false)}`
                            )
                          ) : calc.extraSeats > 0 ? (
                            isFa ? (
                              `پایه ${calc.includedSeats} کاربر (${formatPlanPrice(calc.baseMinor, effectiveCurrency, true)}) + ${calc.extraSeats} کاربر اضافه × ${formatPlanPrice(calc.extraSeatUnitMinor, effectiveCurrency, true)}`
                            ) : (
                              `Base ${calc.includedSeats} seats (${formatPlanPrice(calc.baseMinor, effectiveCurrency, false)}) + ${calc.extraSeats} extra × ${formatPlanPrice(calc.extraSeatUnitMinor, effectiveCurrency, false)}`
                            )
                          ) : isFa ? (
                            `شامل ${calc.includedSeats} کاربر پایه${
                              calc.extraSeatUnitMinor > 0
                                ? ` · هر کاربر اضافه ${formatPlanPrice(calc.extraSeatUnitMinor, effectiveCurrency, true)}`
                                : ''
                            }`
                          ) : (
                            `Includes ${calc.includedSeats} seats${
                              calc.extraSeatUnitMinor > 0
                                ? ` · +${formatPlanPrice(calc.extraSeatUnitMinor, effectiveCurrency, false)} per extra seat`
                                : ''
                            }`
                          )}
                        </div>

                        <div
                          className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] tabular-nums ${
                            plan.isFeatured ? 'text-[#a1a1a6]' : 'text-[#6e6e73]'
                          }`}
                        >
                          <span>
                            {isFa
                              ? `معادل ${formatPlanPrice(perSeatMonthly, effectiveCurrency, true)} به ازای هر کاربر / ماه`
                              : `≈ ${formatPlanPrice(perSeatMonthly, effectiveCurrency, false)} / user / mo`}
                          </span>
                          {annualSavingsPct > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                className={
                                  plan.isFeatured
                                    ? 'text-emerald-400 font-medium'
                                    : 'text-emerald-700 font-medium'
                                }
                              >
                                {isFa
                                  ? `${annualSavingsPct}٪ صرفه‌جویی سالانه`
                                  : `Save ${annualSavingsPct}% annually`}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Capacity Notice if selectedSeats exceeds plan maxSeats */}
                  {exceedsPlanCap && (
                    <div
                      className={`text-[12px] leading-relaxed p-3 rounded-[12px] ${
                        plan.isFeatured
                          ? 'bg-white/10 text-amber-300'
                          : 'bg-amber-50 text-amber-800 border border-amber-200/70'
                      }`}
                    >
                      {isFree
                        ? isFa
                          ? `نسخه رایگان دسکتاپ تا ${plan.maxSeats} کاربر پشتیبانی می‌کند. برای تیم ${selectedSeats} نفره پلن ابری مناسب‌تر است.`
                          : `Free Desktop supports up to ${plan.maxSeats} users. Choose a Cloud plan for ${selectedSeats} seats.`
                        : isFa
                          ? `حداکثر ظرفیت این پلن ${plan.maxSeats} کاربر است. برای ${selectedSeats} کاربر پلن سازمانی را انتخاب کنید.`
                          : `This tier supports up to ${plan.maxSeats} seats. Select Enterprise for ${selectedSeats} seats.`}
                    </div>
                  )}

                  {/* Key Technical Entitlements */}
                  <div
                    className={`space-y-2 text-[12px] ${
                      plan.isFeatured ? 'text-[#e5e5ea]' : 'text-[#424245]'
                    }`}
                  >
                    <div className="flex items-center gap-2 tabular-nums">
                      <Users className="w-3.5 h-3.5 shrink-0 opacity-75" />
                      <span>
                        {isFree
                          ? isFa
                            ? `حداکثر ${plan.maxSeats} کاربر همزمان`
                            : `Up to ${plan.maxSeats} seats`
                          : isFa
                            ? `مقیاس‌پذیر از ${calc.includedSeats} تا ${plan.maxSeats} کاربر فعال`
                            : `Scales from ${calc.includedSeats} to ${plan.maxSeats} active seats`}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {plan.allowsDesktopOnline ? (
                        <Cloud className="w-3.5 h-3.5 shrink-0 text-[#2997ff]" />
                      ) : (
                        <HardDrive className="w-3.5 h-3.5 shrink-0 opacity-75" />
                      )}
                      <span>
                        {plan.allowsDesktopOnline
                          ? isFa
                            ? 'ذخیره‌سازی آنلاین کلود + حالت آفلاین اختیاری'
                            : 'Cloud Online default + optional Offline Desktop'
                          : isFa
                            ? 'دسکتاپ آفلاین و شبکه داخلی دفتر'
                            : 'Offline Desktop & local office LAN'}
                      </span>
                    </div>
                    {plan.allowsStorefront && (
                      <div className="flex items-center gap-2">
                        <Globe className="w-3.5 h-3.5 shrink-0 opacity-75" />
                        <span>
                          {isFa
                            ? 'وب‌سایت، فروشگاه اینترنتی و پورتال مشتری'
                            : 'Website, Storefront & Customer Portal'}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Feature Bullets */}
                  {features.length > 0 && (
                    <ul className="space-y-2 pt-1">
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
                        className={`w-full py-2.5 px-4 rounded-full text-[13px] font-medium transition-colors ${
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
                            'plan',
                            plan.maxSeats,
                          )
                        }
                        className={`w-full py-2.5 px-4 rounded-full text-[13px] font-medium transition-colors disabled:opacity-50 ${
                          plan.isFeatured
                            ? 'bg-white text-[#1d1d1f] hover:bg-[#f5f5f7]'
                            : 'bg-[#f5f5f7] text-[#1d1d1f] border border-[#d2d2d7] hover:border-[#86868b]'
                        }`}
                      >
                        {isCurrentTier
                          ? isFa
                            ? 'طرح فعلی (دسکتاپ رایگان)'
                            : 'Current Plan (Free Desktop)'
                          : isFa
                            ? 'انتخاب طرح رایگان'
                            : 'Switch to Free'}
                      </button>
                    )
                  ) : exceedsPlanCap ? (
                    <button
                      type="button"
                      onClick={() => setSelectedSeats(plan.maxSeats)}
                      className={`w-full py-2.5 px-4 rounded-full text-[12.5px] font-medium transition-colors ${
                        plan.isFeatured
                          ? 'bg-white/15 text-white hover:bg-white/25'
                          : 'bg-[#f5f5f7] text-[#1d1d1f] border border-[#d2d2d7] hover:border-[#86868b]'
                      }`}
                    >
                      {isFa
                        ? `تنظیم روی سقف ${plan.maxSeats} کاربر`
                        : `Adjust to ${plan.maxSeats} seats`}
                    </button>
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
                    <div className="space-y-2">
                      {/* Mid-Cycle Prorated Seat Top-Up Option */}
                      {canProrateSeats && proratedMinor > 0 && (
                        <div className="space-y-1.5">
                          {activeGatewaysForCurrency.map((gw) => {
                            const busy =
                              checkoutKey === `${plan.id}:${gw.provider}:add_seats`;
                            return (
                              <button
                                key={`topup-${gw.provider}`}
                                type="button"
                                disabled={checkoutKey !== null}
                                onClick={() =>
                                  void handleCheckout(
                                    plan,
                                    gw.provider,
                                    'add_seats',
                                    calc.effectiveSeats,
                                  )
                                }
                                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-full text-[12.5px] font-medium bg-[#0071e3] text-white hover:bg-[#0077ed] transition-colors disabled:opacity-60 tabular-nums"
                              >
                                {busy ? (
                                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                                ) : (
                                  <Plus className="w-4 h-4 shrink-0" />
                                )}
                                <span className="truncate">
                                  {isFa
                                    ? `افزودن +${addedSeatDelta} کاربر (${proratedDays} روز · ${formatPlanPrice(proratedMinor, effectiveCurrency, true)})`
                                    : `Add +${addedSeatDelta} seats (${proratedDays}d · ${formatPlanPrice(proratedMinor, effectiveCurrency, false)})`}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Standard Full-Cycle Upgrade / Renew Buttons */}
                      {activeGatewaysForCurrency.map((gw) => {
                        const busy = checkoutKey === `${plan.id}:${gw.provider}:plan`;
                        const isActivePaidCurrent =
                          isCurrentTier &&
                          currentSub?.status === 'active' &&
                          !currentSub?.isExpired;
                        const isSecondaryBecauseTopUp = canProrateSeats && proratedMinor > 0;
                        return (
                          <button
                            key={gw.provider}
                            type="button"
                            disabled={checkoutKey !== null}
                            onClick={() =>
                              void handleCheckout(
                                plan,
                                gw.provider,
                                'plan',
                                calc.effectiveSeats,
                              )
                            }
                            className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-full text-[12.5px] font-medium transition-colors disabled:opacity-60 tabular-nums ${
                              isSecondaryBecauseTopUp
                                ? plan.isFeatured
                                  ? 'bg-white/10 text-white hover:bg-white/20'
                                  : 'bg-[#f5f5f7] text-[#1d1d1f] border border-[#d2d2d7] hover:border-[#86868b]'
                                : plan.isFeatured
                                  ? 'bg-[#0071e3] text-white hover:bg-[#0077ed]'
                                  : 'bg-[#1d1d1f] text-white hover:bg-[#333336]'
                            }`}
                          >
                            {busy ? (
                              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                            ) : (
                              <ShieldCheck className="w-4 h-4 shrink-0" />
                            )}
                            <span className="truncate">
                              {isActivePaidCurrent
                                ? isFa
                                  ? `تمدید ${calc.effectiveSeats} کاربر با ${gatewayDisplayLabel(gw.provider, gw.labelFa, gw.labelEn, true)}`
                                  : `Renew ${calc.effectiveSeats} seats · ${gatewayDisplayLabel(gw.provider, gw.labelFa, gw.labelEn, false)}`
                                : isFa
                                  ? `خرید برای ${calc.effectiveSeats} کاربر · ${gatewayDisplayLabel(gw.provider, gw.labelFa, gw.labelEn, true)}`
                                  : `Subscribe (${calc.effectiveSeats} seats) · ${gatewayDisplayLabel(gw.provider, gw.labelFa, gw.labelEn, false)}`}
                            </span>
                            {gw.sandbox && (
                              <span className="text-[10px] opacity-80 shrink-0">
                                ({isFa ? 'تست' : 'Test'})
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Personal Subscription Payment History */}
      {catalog && catalog.payments.length > 0 && (
        <div className="bg-white border border-[#d2d2d7]/70 rounded-[18px] overflow-hidden">
          <div className="px-6 py-4 border-b border-[#f5f5f7]">
            <h3 className="font-display text-[15px] font-semibold text-[#1d1d1f]">
              {isFa ? 'سوابق پرداخت اشتراک' : 'Subscription Payment History'}
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="bg-[#f5f5f7]/60 text-[#6e6e73] text-[12px]">
                <tr>
                  <th className="text-start font-medium px-6 py-3">
                    {isFa ? 'پلن / صندلی' : 'Plan / Seats'}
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
                    <td className="px-6 py-3 font-medium text-[#1d1d1f] tabular-nums">
                      <span className="uppercase">{p.planCode}</span>
                      <span className="text-[#6e6e73] text-[12px] font-normal ms-2">
                        · {p.seatCount || 1} {isFa ? 'کاربر' : 'seats'} ·{' '}
                        {p.checkoutMode === 'add_seats'
                          ? isFa
                            ? 'افزایش کاربر (روزشمار)'
                            : 'Seat top-up'
                          : p.billingCycle === 'annual'
                            ? isFa
                              ? 'سالانه'
                              : 'Annual'
                            : isFa
                              ? 'ماهانه'
                              : 'Monthly'}
                      </span>
                    </td>
                    <td className="px-4 py-3 uppercase text-[12px] text-[#424245]">
                      {p.provider}
                      {p.sandbox && (
                        <span className="ms-1.5 text-[11px] text-amber-700 normal-case">
                          · Sandbox
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-end font-medium tabular-nums">
                      {formatPlanPrice(p.amountMinor, p.currency, isFa)}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11.5px] text-[#6e6e73]">
                      {p.refId || '—'}
                    </td>
                    <td className="px-4 py-3">{statusText(p.status)}</td>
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
