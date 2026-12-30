import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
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
  apiGetUserDesktopLicenses,
  apiInitiateSubscriptionCheckout,
  type BillingCurrency,
  type BillingCycle,
  type CheckoutMode,
  type IssuedDesktopLicenseItem,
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
  const useAnnualColumn = cycle === 'annual' || cycle === 'one_time';
  if (currency === 'IRT') {
    baseMinor = useAnnualColumn ? plan.priceAnnualIrt : plan.priceMonthlyIrt;
    extraSeatUnitMinor = useAnnualColumn
      ? plan.extraSeatAnnualIrt
      : plan.extraSeatMonthlyIrt;
  } else if (currency === 'EUR') {
    baseMinor = useAnnualColumn
      ? plan.priceAnnualEurCents
      : plan.priceMonthlyEurCents;
    extraSeatUnitMinor = useAnnualColumn
      ? plan.extraSeatAnnualEurCents
      : plan.extraSeatMonthlyEurCents;
  } else if (currency === 'GBP' || currency === 'AED') {
    const rate =
      currency === 'GBP'
        ? fxRates?.GBP ?? 0.79
        : fxRates?.AED ?? 3.6725;
    const usdBase = useAnnualColumn
      ? plan.priceAnnualUsdCents
      : plan.priceMonthlyUsdCents;
    const usdExtra = useAnnualColumn
      ? plan.extraSeatAnnualUsdCents
      : plan.extraSeatMonthlyUsdCents;
    baseMinor = Math.round(usdBase * rate);
    extraSeatUnitMinor = Math.round(usdExtra * rate);
  } else {
    baseMinor = useAnnualColumn
      ? plan.priceAnnualUsdCents
      : plan.priceMonthlyUsdCents;
    extraSeatUnitMinor = useAnnualColumn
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

const PRO_ENTERPRISE_PRESETS = [10, 15, 20, 25] as const;
const CLOUD_ENTERPRISE_PRESETS = [10, 20, 35, 50, 100] as const;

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
  const isIranBilling =
    state.config.countryCode === 'IR' ||
    state.config.countryPack === 'pack-ir-essentials' ||
    state.config.currency === 'IRT' ||
    (isFa && localeOverride === 'fa');
  const defaultCurrency: BillingCurrency = isIranBilling ? 'IRT' : 'USD';

  const [catalog, setCatalog] = useState<UserBillingCatalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingCheckoutUrl, setPendingCheckoutUrl] = useState<{
    url: string;
    provider: PlatformPaymentProvider;
  } | null>(null);

  const errorRef = useRef<HTMLDivElement | null>(null);
  const pendingCheckoutRef = useRef<HTMLDivElement | null>(null);

  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [enterpriseMode, setEnterpriseMode] = useState<'pro_lan' | 'cloud'>('cloud');
  const [currency, setCurrency] = useState<BillingCurrency>(defaultCurrency);
  const [selectedSeats, setSelectedSeats] = useState<number>(10);
  const seatsInitializedRef = useRef(false);
  const userSubRef = useRef(user?.subscription);
  userSubRef.current = user?.subscription;
  const [checkoutKey, setCheckoutKey] = useState<string | null>(null);
  const [portalBusy, setPortalBusy] = useState(false);
  const [desktopLicenses, setDesktopLicenses] = useState<IssuedDesktopLicenseItem[]>([]);
  const [copiedLicenseId, setCopiedLicenseId] = useState<string | null>(null);

  useEffect(() => {
    if (error) {
      errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [error]);

  useEffect(() => {
    if (pendingCheckoutUrl) {
      pendingCheckoutRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [pendingCheckoutUrl]);

  useEffect(() => {
    if (isIranBilling) {
      setCurrency('IRT');
    } else {
      setCurrency((prev) => (prev === 'IRT' ? 'USD' : prev));
    }
  }, [isIranBilling]);

  const effectiveCurrency: BillingCurrency = isIranBilling
    ? 'IRT'
    : currency === 'IRT'
      ? 'USD'
      : currency;

  const loadCatalog = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError(null);
    try {
      const [data, licRes] = await Promise.all([
        apiGetBillingCatalog(authToken),
        apiGetUserDesktopLicenses(authToken).catch(() => ({ licenses: [] as IssuedDesktopLicenseItem[] })),
      ]);
      setCatalog(data);
      setDesktopLicenses(licRes.licenses ?? []);
      if (!seatsInitializedRef.current) {
        const activeCount = Math.max(10, data.seatUsage?.activeMembers ?? 1);
        const purchased = Math.max(activeCount, data.seatUsage?.purchasedSeats ?? 10);
        setSelectedSeats(Math.max(10, purchased));
        seatsInitializedRef.current = true;
      }
      if (data.subscription) {
        const prevSub = userSubRef.current;
        const wasLocked = prevSub && !prevSub.hasCloudPanelAccess;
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

  const freePlan = useMemo(
    () => (catalog?.plans ?? []).find((p) => p.code === 'free' || p.tier === 'free') ?? null,
    [catalog?.plans],
  );
  const proOfflinePlan = useMemo(
    () => (catalog?.plans ?? []).find((p) => p.code === 'pro_lan') ?? null,
    [catalog?.plans],
  );
  const cloudPlan = useMemo(
    () =>
      (catalog?.plans ?? []).find(
        (p) => p.code === 'pro' || (p.tier === 'pro' && p.allowsDesktopOnline),
      ) ?? null,
    [catalog?.plans],
  );

  // Strictly 3 side-by-side cards: Start, Pro (LAN), Cloud
  const coreThreePlans = useMemo(
    () => [freePlan, proOfflinePlan, cloudPlan].filter((p): p is SubscriptionPlanItem => Boolean(p)),
    [freePlan, proOfflinePlan, cloudPlan],
  );

  const enterpriseTargetPlan =
    enterpriseMode === 'pro_lan' ? proOfflinePlan ?? cloudPlan : cloudPlan ?? proOfflinePlan;

  const enterpriseMinSeats = useMemo(() => {
    const base = Math.max(10, enterpriseTargetPlan?.includedSeats ?? 10);
    return Math.max(base, activeMembers);
  }, [activeMembers, enterpriseTargetPlan?.includedSeats]);

  const enterpriseMaxSeats = useMemo(() => {
    if (enterpriseMode === 'pro_lan') {
      return Math.min(25, Math.max(10, enterpriseTargetPlan?.maxSeats ?? 25));
    }
    return Math.min(500, Math.max(50, enterpriseTargetPlan?.maxSeats ?? 500));
  }, [enterpriseMode, enterpriseTargetPlan?.maxSeats]);

  const effectiveEnterpriseMin = Math.min(enterpriseMinSeats, enterpriseMaxSeats);
  const enterpriseSliderMax = enterpriseMode === 'pro_lan' ? enterpriseMaxSeats : Math.min(100, enterpriseMaxSeats);

  const effectiveSelectedSeats = Math.max(
    effectiveEnterpriseMin,
    Math.min(enterpriseMaxSeats, selectedSeats),
  );

  const clampSeatInput = (val: number) => {
    if (!Number.isFinite(val)) return effectiveEnterpriseMin;
    return Math.max(effectiveEnterpriseMin, Math.min(enterpriseMaxSeats, Math.floor(val)));
  };

  const navigateToExternalCheckout = (
    url: string,
    provider: PlatformPaymentProvider,
  ) => {
    let isExternalOrigin = false;
    try {
      const parsed = new URL(url, window.location.origin);
      isExternalOrigin = parsed.origin !== window.location.origin;
    } catch {
      isExternalOrigin = /^https?:\/\//i.test(url);
    }

    let isEmbeddedIframe = false;
    try {
      isEmbeddedIframe = window.self !== window.top;
    } catch {
      isEmbeddedIframe = true;
    }

    setPendingCheckoutUrl({ url, provider });

    // External gateways like Stripe send X-Frame-Options: DENY / frame-ancestors 'none',
    // so navigating an embedded iframe directly fails silently. Show a direct new-tab link instead.
    if (isExternalOrigin && isEmbeddedIframe) {
      return;
    }

    window.location.assign(url);
  };

  const handleCheckout = async (
    plan: SubscriptionPlanItem,
    provider: PlatformPaymentProvider,
    checkoutMode: CheckoutMode = 'plan',
    seatCountOverride?: number,
  ) => {
    if (!authToken) {
      setError(
        isFa
          ? 'نشست کاربری شما یافت نشد. لطفاً یک‌بار صفحه را رفرش کرده و دوباره وارد شوید.'
          : 'Your session token is missing. Please refresh the page and sign in again.',
      );
      return;
    }
    const targetSeats = seatCountOverride ?? selectedSeats;
    const key = `${plan.id}:${provider}:${checkoutMode}`;
    setCheckoutKey(key);
    setError(null);
    setNotice(null);
    setPendingCheckoutUrl(null);
    const isPerpetualLan =
      plan.code === 'pro_lan' ||
      plan.code === 'enterprise_lan' ||
      plan.licenseModel === 'perpetual';
    const effectivePlanCycle: BillingCycle = isPerpetualLan
      ? checkoutMode === 'maintenance_renewal'
        ? 'annual'
        : 'one_time'
      : plan.tier !== 'free' &&
          plan.priceMonthlyIrt === 0 &&
          plan.priceAnnualIrt > 0 &&
          plan.priceMonthlyUsdCents === 0 &&
          plan.priceAnnualUsdCents > 0
        ? 'annual'
        : cycle;
    try {
      const res = await apiInitiateSubscriptionCheckout(authToken, {
        planId: plan.id,
        billingCycle: effectivePlanCycle,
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
        navigateToExternalCheckout(res.paymentUrl, provider);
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
    setPendingCheckoutUrl(null);
    try {
      const res = await apiCreateBillingPortalSession(authToken);
      if (res.url) {
        navigateToExternalCheckout(res.url, 'stripe');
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
    if (isIranBilling) {
      return gw.provider === 'zibal' && gw.supportedCurrencies.includes('IRT');
    }
    return (
      (gw.provider === 'stripe' || gw.provider === 'paypal') &&
      gw.supportedCurrencies.includes(effectiveCurrency)
    );
  });

  const planTierLabel = (tier?: string) => {
    if (tier === 'enterprise') return isFa ? 'استقرار اختصاصی' : 'Self-Hosted';
    if (tier === 'pro') return isFa ? 'ابری' : 'Cloud';
    return isFa ? 'انفرادی' : 'Start';
  };

  const statusText = (status?: string) => {
    if (status === 'trial') {
      return (
        <span className="text-[12px] font-medium text-[#0071e3] dark:text-[#2997ff]">
          {isFa ? 'دوره آزمایشی رایگان' : 'Free Trial'}
        </span>
      );
    }
    if (status === 'paid' || status === 'active') {
      return (
        <span className="inline-flex items-center gap-1 text-[12px] font-medium text-emerald-700 dark:text-emerald-400">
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
        <span className="text-[12px] font-medium text-amber-700 dark:text-amber-400">
          {isFa ? 'در انتظار پرداخت' : 'Pending'}
        </span>
      );
    }
    if (status === 'expired') {
      return (
        <span className="text-[12px] font-medium text-rose-700 dark:text-rose-400">
          {isFa ? 'منقضی‌شده' : 'Expired'}
        </span>
      );
    }
    if (status === 'cancelled') {
      return (
        <span className="text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
          {isFa ? 'لغوشده' : 'Cancelled'}
        </span>
      );
    }
    return (
      <span className="text-[12px] font-medium text-rose-700 dark:text-rose-400">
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
        <div className="bg-white border border-[#d2d2d7]/70 rounded-[20px] p-6 space-y-5 dark:bg-[#1c1c1e] dark:border-[#38383a]/70">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-2xl bg-[#1d1d1f] text-white flex items-center justify-center shrink-0 dark:bg-[#2c2c2e] dark:text-[#f5f5f7] dark:border dark:border-[#38383a]">
                {currentSub?.canUseDesktopOnline ? (
                  <Crown className="w-5 h-5 text-amber-400" />
                ) : (
                  <CreditCard className="w-5 h-5" />
                )}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {isFa ? 'اشتراک فعلی سازمان:' : 'Current Organization Plan:'}{' '}
                    <span>{planTierLabel(currentSub?.plan)}</span>
                  </h3>
                  <span className="text-[#d2d2d7]" aria-hidden="true">
                    ·
                  </span>
                  {statusText(currentSub?.status ?? 'active')}
                </div>
                <p className="text-[12.5px] text-[#6e6e73] mt-1 leading-relaxed max-w-2xl dark:text-[#a1a1a6]">
                  {currentSub?.canUseDesktopOnline
                    ? isFa
                      ? 'تمامی ماژول‌های ابری، فروشگاه آنلاین و دسترسی دسکتاپ/وب فعال هستند. با تغییر تعداد صندلی‌ها، ظرفیت تیم شما بلافاصله به‌روزرسانی می‌شود.'
                      : 'Cloud modules, online storefront, and Desktop/Web access are active. Adjust seat capacity anytime as your team grows.'
                    : isFa
                      ? 'نسخه انفرادی رایگان است. برای کار تیمی روی شبکه داخلی دفتر (شبکه) یا دسترسی آنلاین و فروشگاه اینترنتی (ابری)، پلن مناسب را انتخاب کنید.'
                      : 'Start is free forever on one computer. Choose LAN or Cloud below, or scale above 10 seats in the calculator.'}
                </p>
                {currentSub?.expiresAt && (
                  <div className="text-[12px] text-[#424245] mt-1.5 tabular-nums dark:text-[#d1d1d6]">
                    {isFa ? 'اعتبار تا: ' : 'Valid until: '}
                    <span className="font-semibold">
                      {formatDate(currentSub.expiresAt, calendar, locale)}
                    </span>
                    {seatUsage?.remainingDays ? (
                      <span className="text-[#6e6e73] dark:text-[#a1a1a6]">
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
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-[12.5px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] disabled:opacity-60 whitespace-nowrap dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366]"
                >
                  {portalBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ExternalLink className="w-3.5 h-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                  )}
                  <span>Manage Billing & Receipts</span>
                </button>
              )}
              <button
                type="button"
                disabled={loading}
                onClick={() => void loadCatalog()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-[#86868b] disabled:opacity-60 whitespace-nowrap dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a] dark:hover:border-[#636366]"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>{isFa ? 'بروزرسانی وضعیت' : 'Refresh'}</span>
              </button>
            </div>
          </div>

          {/* Seat Meter */}
          <div className="pt-4 border-t border-[#f5f5f7] space-y-2 dark:border-[#2c2c2e]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
              <div className="flex items-center gap-2 text-[#1d1d1f] font-medium tabular-nums dark:text-[#f5f5f7]">
                <Users className="w-4 h-4 text-[#0071e3] dark:text-[#2997ff]" />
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
                    freeSeatsRemaining === 0 ? 'text-amber-700 dark:text-amber-400' : 'text-[#6e6e73] font-normal dark:text-[#a1a1a6]'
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
              <span className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {isFa
                  ? 'با غیرفعال‌کردن هر کارمند، صندلی او بلافاصله آزاد می‌شود.'
                  : 'Deactivating a member immediately frees their seat for reuse.'}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#f5f5f7] overflow-hidden dark:bg-[#2c2c2e]">
              <div
                className={`h-full rounded-full transition-all ${
                  seatFillPercent >= 100
                    ? 'bg-amber-500'
                    : seatFillPercent >= 80
                      ? 'bg-[#0071e3]'
                      : 'bg-[#1d1d1f] dark:bg-[#f5f5f7]'
                }`}
                style={{ width: `${seatFillPercent}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Large Centered Monthly / Annual Billing Toggle + Subtle Currency Bar */}
      <div className="flex flex-col items-center gap-3.5 pt-2 pb-1">
        <div
          role="tablist"
          aria-label={isFa ? 'انتخاب دوره پرداخت' : 'Select billing cycle'}
          className="inline-flex items-center p-1.5 bg-[#f5f5f7] border border-[#d2d2d7]/80 rounded-full shadow-xs dark:bg-[#2c2c2e] dark:border-[#38383a]/80"
        >
          <button
            type="button"
            role="tab"
            aria-selected={cycle === 'monthly'}
            onClick={() => setCycle('monthly')}
            className={`px-8 sm:px-10 py-3 sm:py-3.5 text-[15px] sm:text-[16px] font-semibold rounded-full transition-all whitespace-nowrap ${
              cycle === 'monthly'
                ? 'bg-white text-[#1d1d1f] shadow-sm dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
            }`}
          >
            {isFa ? 'ماهانه' : 'Monthly'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={cycle === 'annual'}
            onClick={() => setCycle('annual')}
            className={`px-8 sm:px-10 py-3 sm:py-3.5 text-[15px] sm:text-[16px] font-semibold rounded-full transition-all whitespace-nowrap ${
              cycle === 'annual'
                ? 'bg-[#1d1d1f] text-white shadow-sm dark:bg-[#f5f5f7] dark:text-[#1d1d1f]'
                : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
            }`}
          >
            {isFa ? 'سالانه' : 'Annual'}
          </button>
        </div>

        {isFa ? (
          <div className="flex items-center gap-1.5 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#0071e3] shrink-0 dark:text-[#2997ff]" />
            <span>پرداخت ریالی با کارت‌های شتاب از طریق درگاه زیبال (تومان)</span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-center gap-3 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
            <div className="relative inline-flex items-center">
              <select
                aria-label="Select currency"
                value={effectiveCurrency}
                onChange={(e) => setCurrency(e.target.value as BillingCurrency)}
                className="appearance-none bg-[#f5f5f7] border border-[#d2d2d7]/80 hover:border-[#86868b] rounded-full ps-3.5 pe-8 py-1.5 text-[12px] font-medium text-[#1d1d1f] focus:outline-none focus:ring-2 focus:ring-[#0071e3]/25 cursor-pointer transition-colors dark:bg-[#2c2c2e] dark:border-[#38383a]/80 dark:hover:border-[#636366] dark:text-[#f5f5f7]"
              >
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
                <option value="AED">AED</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-[#6e6e73] pointer-events-none absolute end-2.5 dark:text-[#a1a1a6]" />
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11.5px]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#0071e3] shrink-0 dark:text-[#2997ff]" />
              Stripe Tax VAT/GST &amp; PDF invoices
            </span>
          </div>
        )}
      </div>

      {error && (
        <div
          ref={errorRef}
          role="alert"
          className="p-4 rounded-[14px] bg-rose-50 border border-rose-200 text-rose-800 text-[13px] flex items-start gap-2.5 leading-relaxed dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-300"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="break-words">{error}</span>
        </div>
      )}

      {pendingCheckoutUrl && (
        <div
          ref={pendingCheckoutRef}
          className="p-4 rounded-[16px] bg-[#0071e3]/6 border border-[#0071e3]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 text-[13px] text-[#1d1d1f] dark:text-[#f5f5f7]">
            <ShieldCheck className="w-4 h-4 text-[#0071e3] shrink-0 mt-0.5 dark:text-[#2997ff]" />
            <div>
              <div className="font-semibold">
                {isFa
                  ? 'صفحه پرداخت امن آماده است'
                  : 'Secure checkout page is ready'}
              </div>
              <div className="text-[12px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                {isFa
                  ? 'اگر به‌صورت خودکار به صفحه درگاه هدایت نشدید، روی دکمه زیر کلیک کنید تا در تب جدید باز شود.'
                  : 'If you were not redirected automatically (for example inside an embedded preview), click below to open checkout in a new tab.'}
              </div>
            </div>
          </div>
          <a
            href={pendingCheckoutUrl.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full text-[12.5px] font-medium bg-[#0071e3] text-white hover:bg-[#0077ed] shrink-0 whitespace-nowrap"
          >
            <span>
              {isFa
                ? `ورود به درگاه ${pendingCheckoutUrl.provider.toUpperCase()}`
                : `Open ${pendingCheckoutUrl.provider.toUpperCase()} Checkout`}
            </span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      )}

      {notice && (
        <div className="p-3.5 rounded-[14px] bg-emerald-50 border border-emerald-200 text-emerald-800 text-[13px] flex items-start gap-2 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {/* 3 Core Plans Side-by-Side: Free · Pro (Offline, 10 seats) · Cloud (10 seats) */}
      {loading && !catalog ? (
        <div className="py-16 flex items-center justify-center text-[#6e6e73] dark:text-[#a1a1a6]">
          <Loader2 className="w-6 h-6 animate-spin text-[#0071e3] dark:text-[#2997ff]" />
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
            {coreThreePlans.map((plan) => {
              const isProOffline =
                plan.code === 'pro_lan' ||
                plan.code === 'enterprise_lan' ||
                plan.licenseModel === 'perpetual';
              const isFree = plan.tier === 'free' || plan.code === 'free';
              const baseSeats = isFree ? 1 : Math.max(10, plan.includedSeats || 10);
              const cardCycle: BillingCycle = isProOffline ? 'one_time' : cycle;
              const calc = computeClientSeatPricing(
                plan,
                baseSeats,
                effectiveCurrency,
                cardCycle,
                catalog?.billingFxRates,
              );
              const renewalRatio = plan.maintenanceRenewalRatio || 0.25;
              const renewalAnnualMinor = isProOffline
                ? Math.max(
                    effectiveCurrency === 'IRT' ? 1_000 : 100,
                    Math.round(calc.totalMinor * renewalRatio),
                  )
                : 0;
              const monthlyEquivCalc = computeClientSeatPricing(
                plan,
                baseSeats,
                effectiveCurrency,
                'monthly',
                catalog?.billingFxRates,
              );
              const isCurrentTier =
                !isProOffline && currentSub?.plan === plan.tier;
              const features = isFa ? plan.featuresFa : plan.featuresEn;
              const kicker = isFa ? plan.badgeFa : plan.badgeEn;

              const monthlyEquivalentTotal =
                cycle === 'annual' ? Math.round(calc.totalMinor / 12) : calc.totalMinor;
              const perSeatMonthly =
                calc.effectiveSeats > 0
                  ? Math.round(monthlyEquivalentTotal / calc.effectiveSeats)
                  : 0;
              const annualSavingsPct =
                !isFree &&
                cycle === 'annual' &&
                monthlyEquivCalc.totalMinor > 0 &&
                calc.totalMinor < monthlyEquivCalc.totalMinor * 12
                  ? Math.round(
                      ((monthlyEquivCalc.totalMinor * 12 - calc.totalMinor) /
                        (monthlyEquivCalc.totalMinor * 12)) *
                        100,
                    )
                  : 0;

              return (
                <div
                  key={plan.id}
                  className={`rounded-[22px] p-6 flex flex-col justify-between transition-colors ${
                    plan.isFeatured
                      ? 'bg-[#1d1d1f] text-white border border-[#1d1d1f] dark:bg-[#16202e] dark:text-[#f5f5f7] dark:border-[#2997ff]/55'
                      : 'bg-white text-[#1d1d1f] border border-[#d2d2d7]/70 dark:bg-[#1c1c1e] dark:text-[#f5f5f7] dark:border-[#38383a]/70'
                  }`}
                >
                  <div className="space-y-4">
                    <div>
                      {kicker && (
                        <div
                          className={`text-[11.5px] font-medium mb-1 ${
                            plan.isFeatured ? 'text-[#5ac8fa] dark:text-[#5ac8fa]' : 'text-[#0071e3] dark:text-[#2997ff]'
                          }`}
                        >
                          {kicker}
                        </div>
                      )}
                      <h4 className="font-display text-[20px] font-semibold tracking-tight">
                        {isFa ? plan.nameFa : plan.nameEn}
                      </h4>
                      <p
                        className={`text-[12.5px] mt-1 leading-relaxed ${
                          plan.isFeatured ? 'text-[#c7c7cc]' : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                        }`}
                      >
                        {isFa ? plan.descriptionFa : plan.descriptionEn}
                      </p>
                    </div>

                    {/* Base Price Block */}
                    <div
                      className={`pt-3 pb-4 border-y space-y-1.5 ${
                        plan.isFeatured ? 'border-white/15' : 'border-current/10'
                      }`}
                    >
                      <div className="flex items-baseline gap-1.5 flex-wrap">
                        <span className="font-display text-[32px] font-bold tracking-tight tabular-nums">
                          {formatPlanPrice(calc.totalMinor, effectiveCurrency, isFa)}
                        </span>
                        {!isFree && (
                          <span
                            className={`text-[13px] ${
                              plan.isFeatured ? 'text-[#c7c7cc]' : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                            }`}
                          >
                            {isProOffline
                              ? isFa
                                ? 'یک‌بار پرداخت'
                                : 'one-time'
                              : cycle === 'annual'
                                ? isFa
                                  ? '/ سال'
                                  : '/ year'
                                : isFa
                                  ? '/ ماه'
                                  : '/ mo'}
                          </span>
                        )}
                      </div>

                      {isFree ? (
                        <div
                          className={`text-[12px] ${
                            plan.isFeatured ? 'text-[#c7c7cc]' : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                          }`}
                        >
                          {isFa
                            ? 'رایگان همیشگی · بدون نیاز به کارت بانکی'
                            : 'Free forever · No credit card required'}
                        </div>
                      ) : isProOffline ? (
                        <div className="space-y-1">
                          <div
                            className={`text-[12px] leading-snug tabular-nums ${
                              plan.isFeatured ? 'text-[#e5e5ea]' : 'text-[#424245] dark:text-[#d1d1d6]'
                            }`}
                          >
                            {isFa
                              ? `شامل ${calc.includedSeats} کاربر پایه · هر کاربر اضافه ${formatPlanPrice(calc.extraSeatUnitMinor, effectiveCurrency, true)}`
                              : `Includes ${calc.includedSeats} seats · +${formatPlanPrice(calc.extraSeatUnitMinor, effectiveCurrency, false)} per extra seat`}
                          </div>
                          <div
                            className={`text-[11.5px] tabular-nums ${
                              plan.isFeatured ? 'text-[#c7c7cc]' : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                            }`}
                          >
                            {isFa
                              ? `شامل ۱ سال آپدیت و پشتیبانی · تمدید اختیاری سالانه ${formatPlanPrice(renewalAnnualMinor, effectiveCurrency, true)} (${Math.round(renewalRatio * 100)}٪)`
                              : `1yr free updates & support · Optional renewal ${formatPlanPrice(renewalAnnualMinor, effectiveCurrency, false)}/yr (${Math.round(renewalRatio * 100)}%)`}
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <div
                            className={`text-[12px] leading-snug tabular-nums ${
                              plan.isFeatured ? 'text-[#e5e5ea]' : 'text-[#424245] dark:text-[#d1d1d6]'
                            }`}
                          >
                            {isFa
                              ? `شامل ${calc.includedSeats} کاربر پایه · هر کاربر اضافه ${formatPlanPrice(calc.extraSeatUnitMinor, effectiveCurrency, true)}`
                              : `Includes ${calc.includedSeats} seats · +${formatPlanPrice(calc.extraSeatUnitMinor, effectiveCurrency, false)} per extra seat`}
                          </div>
                          <div
                            className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] tabular-nums ${
                              plan.isFeatured ? 'text-[#c7c7cc]' : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                            }`}
                          >
                            <span>
                              {isFa
                                ? `معادل ${formatPlanPrice(perSeatMonthly, effectiveCurrency, true)} / کاربر / ماه`
                                : `≈ ${formatPlanPrice(perSeatMonthly, effectiveCurrency, false)} / seat / mo`}
                            </span>
                            {annualSavingsPct > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={
                                    plan.isFeatured
                                      ? 'text-emerald-400 font-medium'
                                      : 'text-emerald-700 font-medium dark:text-emerald-400'
                                  }
                                >
                                  {isFa ? '۲ ماه رایگان' : '2 months free'}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Key Specs */}
                    <div
                      className={`space-y-2 text-[12px] ${
                        plan.isFeatured ? 'text-[#e5e5ea]' : 'text-[#424245] dark:text-[#d1d1d6]'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <Users className="w-3.5 h-3.5 shrink-0 opacity-80" />
                        <span>
                          {isFree
                            ? isFa
                              ? '۱ کاربر فعال (بدون اشتراک شبکه داخلی)'
                              : '1 active user (no LAN sharing)'
                            : isProOffline
                              ? isFa
                                ? `۱۰ کاربر پایه · قابل افزایش تا ${plan.maxSeats} کاربر`
                                : `10 seats included · up to ${plan.maxSeats} seats`
                              : isFa
                                ? '۱۰ کاربر پایه · قابل افزایش تا ۵۰۰ کاربر'
                                : '10 seats included · scales up to 500 seats'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {plan.allowsDesktopOnline ? (
                          <Cloud className="w-3.5 h-3.5 shrink-0 text-[#5ac8fa]" />
                        ) : (
                          <HardDrive className="w-3.5 h-3.5 shrink-0 opacity-80" />
                        )}
                        <span>
                          {plan.allowsDesktopOnline
                            ? isFa
                              ? 'ذخیره‌سازی آنلاین کلود + دسکتاپ محلی اختیاری'
                              : 'Cloud Online + optional local Desktop'
                            : isProOffline
                              ? isFa
                                ? 'مالکیت دائمی شبکه داخلی (LAN) · بدون قفل‌شدن پس از انقضا'
                                : 'Perpetual Office LAN · never locks out'
                              : isFa
                                ? 'ذخیره‌سازی محلی روی کامپیوتر شما'
                                : 'Local storage on your computer'}
                        </span>
                      </div>
                      {plan.allowsStorefront && (
                        <div className="flex items-center gap-2">
                          <Globe className="w-3.5 h-3.5 shrink-0 opacity-80" />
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
                            className={`flex items-start gap-2 text-[12.5px] leading-snug ${
                              plan.isFeatured ? 'text-[#f2f2f7]' : ''
                            }`}
                          >
                            <Check
                              className={`w-4 h-4 shrink-0 mt-0.5 ${
                                plan.isFeatured ? 'text-emerald-400' : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {/* Card CTA */}
                  <div className="pt-6 space-y-2">
                    {isFree ? (
                      onChooseDesktopFree ? (
                        <button
                          type="button"
                          onClick={onChooseDesktopFree}
                          className="w-full py-2.5 px-4 rounded-full text-[13px] font-medium transition-colors bg-[#f5f5f7] text-[#1d1d1f] border border-[#d2d2d7] hover:border-[#86868b] dark:bg-[#2c2c2e] dark:text-[#f5f5f7] dark:border-[#38383a] dark:hover:border-[#636366]"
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
                              isIranBilling ? 'zibal' : 'stripe',
                              'plan',
                              1,
                            )
                          }
                          className="w-full py-2.5 px-4 rounded-full text-[13px] font-medium transition-colors disabled:opacity-50 bg-[#f5f5f7] text-[#1d1d1f] border border-[#d2d2d7] hover:border-[#86868b] dark:bg-[#2c2c2e] dark:text-[#f5f5f7] dark:border-[#38383a] dark:hover:border-[#636366]"
                        >
                          {isCurrentTier
                            ? isFa
                              ? 'طرح فعلی (انفرادی)'
                              : 'Current Plan (Start)'
                            : isFa
                              ? 'انتخاب طرح انفرادی'
                              : 'Switch to Start'}
                        </button>
                      )
                    ) : activeGatewaysForCurrency.length === 0 ? (
                      <div
                        className={`p-3 rounded-[12px] text-[12px] text-center ${
                          plan.isFeatured
                            ? 'bg-white/10 text-[#e5e5ea]'
                            : 'bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]'
                        }`}
                      >
                        {isFa
                          ? 'درگاه پرداختی برای این ارز در پنل پلتفرم فعال نشده است.'
                          : 'No payment gateway is enabled for this currency yet.'}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {activeGatewaysForCurrency.map((gw) => {
                          const busy = checkoutKey === `${plan.id}:${gw.provider}:plan`;
                          const renewBusy =
                            checkoutKey === `${plan.id}:${gw.provider}:maintenance_renewal`;
                          const isActivePaidCurrent =
                            isCurrentTier &&
                            currentSub?.status === 'active' &&
                            !currentSub?.isExpired;
                          const gwSuffix =
                            activeGatewaysForCurrency.length > 1
                              ? ` · ${gatewayDisplayLabel(gw.provider, gw.labelFa, gw.labelEn, isFa)}`
                              : '';
                          return (
                            <div key={gw.provider} className="space-y-1.5">
                              <button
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
                                className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-full text-[13px] font-medium transition-colors disabled:opacity-60 tabular-nums ${
                                  plan.isFeatured
                                    ? 'bg-[#0071e3] text-white hover:bg-[#0077ed]'
                                    : 'bg-[#1d1d1f] text-white hover:bg-[#333336] dark:bg-[#f5f5f7] dark:text-[#1d1d1f] dark:hover:bg-white'
                                }`}
                              >
                                {busy ? (
                                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                                ) : (
                                  <ShieldCheck className="w-4 h-4 shrink-0" />
                                )}
                                <span className="truncate">
                                  {isProOffline
                                    ? `${isFa ? 'خرید لایسنس' : 'Buy License'}${gwSuffix}`
                                    : isActivePaidCurrent
                                      ? `${isFa ? 'تمدید اشتراک' : 'Renew Plan'}${gwSuffix}`
                                      : `${isFa ? 'شروع اشتراک' : 'Subscribe'}${gwSuffix}`}
                                </span>
                                {gw.sandbox && (
                                  <span className="text-[10px] opacity-80 shrink-0">
                                    ({isFa ? 'تست' : 'Test'})
                                  </span>
                                )}
                              </button>
                              {isProOffline && (
                                <button
                                  type="button"
                                  disabled={checkoutKey !== null}
                                  onClick={() =>
                                    void handleCheckout(
                                      plan,
                                      gw.provider,
                                      'maintenance_renewal',
                                      calc.effectiveSeats,
                                    )
                                  }
                                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-full text-[11.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7]/80 hover:border-[#86868b] transition-colors disabled:opacity-60 tabular-nums dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a]"
                                >
                                  {renewBusy ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                                  ) : (
                                    <RefreshCw className="w-3.5 h-3.5 shrink-0 opacity-75" />
                                  )}
                                  <span className="truncate">
                                    {isFa
                                      ? `تمدید آپدیت (${formatPlanPrice(renewalAnnualMinor, effectiveCurrency, true)})`
                                      : `Renew Updates (${formatPlanPrice(renewalAnnualMinor, effectiveCurrency, false)})`}
                                  </span>
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Combined Horizontal Enterprise Card: 10+ Seat Live Calculator + Custom Self-Hosted */}
          {enterpriseTargetPlan && (() => {
            const isEntPerpetual = enterpriseMode === 'pro_lan';
            const entCycle: BillingCycle = isEntPerpetual ? 'one_time' : cycle;
            const entCalc = computeClientSeatPricing(
              enterpriseTargetPlan,
              effectiveSelectedSeats,
              effectiveCurrency,
              entCycle,
              catalog?.billingFxRates,
            );
            const entRenewalRatio = enterpriseTargetPlan.maintenanceRenewalRatio || 0.25;
            const entRenewalMinor = isEntPerpetual
              ? Math.max(
                  effectiveCurrency === 'IRT' ? 1_000 : 100,
                  Math.round(entCalc.totalMinor * entRenewalRatio),
                )
              : 0;
            const entMonthlyEquiv = computeClientSeatPricing(
              enterpriseTargetPlan,
              effectiveSelectedSeats,
              effectiveCurrency,
              'monthly',
              catalog?.billingFxRates,
            );
            const entPerSeatMonthly =
              entCalc.effectiveSeats > 0
                ? Math.round(
                    (cycle === 'annual' ? entCalc.totalMinor / 12 : entCalc.totalMinor) /
                      entCalc.effectiveSeats,
                  )
                : 0;
            const entAnnualSavingsPct =
              !isEntPerpetual &&
              cycle === 'annual' &&
              entMonthlyEquiv.totalMinor > 0 &&
              entCalc.totalMinor < entMonthlyEquiv.totalMinor * 12
                ? Math.round(
                    ((entMonthlyEquiv.totalMinor * 12 - entCalc.totalMinor) /
                      (entMonthlyEquiv.totalMinor * 12)) *
                      100,
                  )
                : 0;

            const isEntCurrentTier =
              enterpriseMode === 'cloud' && currentSub?.plan === enterpriseTargetPlan.tier;
            const canEntProrate =
              isEntCurrentTier &&
              isActivePaidSub &&
              entCalc.effectiveSeats > purchasedSeats &&
              Boolean(seatUsage?.remainingDays);

            let entProratedMinor = 0;
            let entProratedDays = 0;
            let entAddedSeats = 0;
            if (canEntProrate && seatUsage?.remainingDays) {
              const basisCycle: BillingCycle =
                seatUsage.currentBillingCycle ??
                (seatUsage.remainingDays > 35 ? 'annual' : 'monthly');
              const totalCycleDays = basisCycle === 'annual' ? 365 : 30;
              entProratedDays = Math.min(totalCycleDays, seatUsage.remainingDays);
              entAddedSeats = entCalc.effectiveSeats - purchasedSeats;
              const targetBasis = computeClientSeatPricing(
                enterpriseTargetPlan,
                entCalc.effectiveSeats,
                effectiveCurrency,
                basisCycle,
                catalog?.billingFxRates,
              );
              const currentBasis = computeClientSeatPricing(
                enterpriseTargetPlan,
                purchasedSeats,
                effectiveCurrency,
                basisCycle,
                catalog?.billingFxRates,
              );
              const deltaFull = Math.max(0, targetBasis.totalMinor - currentBasis.totalMinor);
              if (deltaFull > 0) {
                const minCharge = effectiveCurrency === 'IRT' ? 1_000 : 100;
                entProratedMinor = Math.max(
                  minCharge,
                  Math.round((deltaFull * entProratedDays) / totalCycleDays),
                );
              }
            }

            const presets =
              enterpriseMode === 'pro_lan'
                ? PRO_ENTERPRISE_PRESETS
                : CLOUD_ENTERPRISE_PRESETS;

            return (
              <div className="bg-white border border-[#d2d2d7]/70 rounded-[22px] p-6 sm:p-7 space-y-6 dark:bg-[#1c1c1e] dark:border-[#38383a]/70">
                {/* Horizontal Enterprise Pricing Row */}
                <div className="grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-6 items-start">
                  {/* Left: Calculator Controls */}
                  <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="text-[11.5px] font-medium text-[#0071e3] mb-1 dark:text-[#2997ff]">
                          {isFa
                            ? 'سازمانی (Enterprise · ۱۰ کاربر به بالا)'
                            : 'Enterprise (10+ Active Seats)'}
                        </div>
                        <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f] tracking-tight dark:text-[#f5f5f7]">
                          {isFa
                            ? 'تعداد اعضای فعال تیم شما چقدر است؟'
                            : 'How many active team members?'}
                        </h3>
                      </div>

                      {/* Mini Edition Selector (Pro LAN vs Cloud) */}
                      <div className="inline-flex p-1 bg-[#f5f5f7] border border-[#d2d2d7]/70 rounded-full self-start shrink-0 dark:bg-[#2c2c2e] dark:border-[#38383a]/70">
                        <button
                          type="button"
                          onClick={() => {
                            setEnterpriseMode('pro_lan');
                            setSelectedSeats((s) => Math.max(10, Math.min(25, s)));
                          }}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-medium rounded-full transition-colors whitespace-nowrap ${
                            enterpriseMode === 'pro_lan'
                              ? 'bg-[#1d1d1f] text-white shadow-xs dark:bg-[#f5f5f7] dark:text-[#1d1d1f]'
                              : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                          }`}
                        >
                          <HardDrive className="w-3.5 h-3.5" />
                          <span>{isFa ? 'شبکه' : 'LAN'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEnterpriseMode('cloud');
                            setSelectedSeats((s) => Math.max(10, s));
                          }}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-medium rounded-full transition-colors whitespace-nowrap ${
                            enterpriseMode === 'cloud'
                              ? 'bg-[#1d1d1f] text-white shadow-xs dark:bg-[#f5f5f7] dark:text-[#1d1d1f]'
                              : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                          }`}
                        >
                          <Cloud className="w-3.5 h-3.5" />
                          <span>{isFa ? 'ابری' : 'Cloud'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Stepper + Quick Presets */}
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="inline-flex items-center bg-[#f5f5f7] border border-[#d2d2d7] rounded-full p-1 dark:bg-[#2c2c2e] dark:border-[#38383a]">
                        <button
                          type="button"
                          aria-label={isFa ? 'کاهش تعداد کاربر' : 'Decrease seats'}
                          disabled={effectiveSelectedSeats <= effectiveEnterpriseMin}
                          onClick={() => setSelectedSeats((s) => clampSeatInput(s - 1))}
                          className="w-8 h-8 rounded-full flex items-center justify-center text-[#1d1d1f] hover:bg-white disabled:opacity-35 transition-colors dark:text-[#f5f5f7] dark:hover:bg-[#1c1c1e]"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <div className="flex items-center gap-1 px-2">
                          <input
                            type="number"
                            min={effectiveEnterpriseMin}
                            max={enterpriseMaxSeats}
                            dir="ltr"
                            value={effectiveSelectedSeats}
                            onChange={(e) => {
                              const n = Number.parseInt(e.target.value, 10);
                              if (Number.isFinite(n)) setSelectedSeats(clampSeatInput(n));
                            }}
                            className="w-12 text-center text-[15px] font-bold text-[#1d1d1f] bg-transparent focus:outline-none tabular-nums dark:text-[#f5f5f7]"
                          />
                          <span className="text-[12px] text-[#6e6e73] whitespace-nowrap dark:text-[#a1a1a6]">
                            {isFa ? 'کاربر' : 'seats'}
                          </span>
                        </div>
                        <button
                          type="button"
                          aria-label={isFa ? 'افزایش تعداد کاربر' : 'Increase seats'}
                          disabled={effectiveSelectedSeats >= enterpriseMaxSeats}
                          onClick={() => setSelectedSeats((s) => clampSeatInput(s + 1))}
                          className="w-8 h-8 rounded-full flex items-center justify-center text-[#1d1d1f] hover:bg-white disabled:opacity-35 transition-colors dark:text-[#f5f5f7] dark:hover:bg-[#1c1c1e]"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#f5f5f7] rounded-full dark:bg-[#2c2c2e]">
                        {presets
                          .filter((n) => n >= effectiveEnterpriseMin && n <= enterpriseMaxSeats)
                          .map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setSelectedSeats(preset)}
                              className={`px-3 py-1.5 text-[12px] font-medium rounded-full transition-colors tabular-nums whitespace-nowrap ${
                                effectiveSelectedSeats === preset
                                  ? 'bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                                  : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                              }`}
                            >
                              {isFa ? `${preset.toLocaleString('fa-IR')} نفر` : `${preset}`}
                            </button>
                          ))}
                      </div>
                    </div>

                    {/* Smooth Range Slider */}
                    <div className="space-y-1.5">
                      <input
                        type="range"
                        min={effectiveEnterpriseMin}
                        max={enterpriseSliderMax}
                        value={Math.min(enterpriseSliderMax, effectiveSelectedSeats)}
                        onChange={(e) => setSelectedSeats(clampSeatInput(Number(e.target.value)))}
                        aria-label={isFa ? 'انتخاب تعداد کاربران سازمانی' : 'Select enterprise seat count'}
                        className="w-full h-1.5 bg-[#e5e5ea] dark:bg-[#38383a] rounded-full appearance-none cursor-pointer accent-[#0071e3]"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                        <span>
                          {enterpriseMode === 'pro_lan'
                            ? isFa
                              ? 'محدوده بهینه شبکه داخلی دفتر: ۱۰ تا ۲۵ کاربر همزمان'
                              : 'Recommended local LAN range: 10–25 concurrent seats'
                            : isFa
                              ? `حداقل ${effectiveEnterpriseMin} کاربر · برای بالای ${enterpriseSliderMax} نفر عدد را تایپ کنید`
                              : `Min ${effectiveEnterpriseMin} seats · type directly up to ${enterpriseMaxSeats}`}
                        </span>
                        {enterpriseMode === 'pro_lan' && (
                          <button
                            type="button"
                            onClick={() => {
                              setEnterpriseMode('cloud');
                              setSelectedSeats((s) => Math.max(26, s));
                            }}
                            className="text-[#0071e3] font-medium hover:underline dark:text-[#2997ff]"
                          >
                            {isFa ? 'بیش از ۲۵ کاربر؟ کلود را ببینید' : 'Need >25 seats? Switch to Cloud'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: Live Price Summary + Direct Action */}
                  <div className="bg-[#f5f5f7] rounded-[18px] p-5 flex flex-col justify-between gap-4 h-full dark:bg-[#2c2c2e]">
                    <div className="space-y-1.5">
                      <div className="text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                        {enterpriseMode === 'pro_lan'
                          ? isFa
                            ? `جمع برآورد شبکه · ${entCalc.effectiveSeats} کاربر`
                            : `LAN total · ${entCalc.effectiveSeats} seats`
                          : isFa
                            ? `جمع برآورد ابری · ${entCalc.effectiveSeats} کاربر`
                            : `Cloud total · ${entCalc.effectiveSeats} seats`}
                      </div>
                      <div className="flex items-baseline gap-1.5 flex-wrap">
                        <span className="font-display text-[30px] font-bold tracking-tight text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                          {formatPlanPrice(entCalc.totalMinor, effectiveCurrency, isFa)}
                        </span>
                        <span className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          {isEntPerpetual
                            ? isFa
                              ? 'یک‌بار پرداخت'
                              : 'one-time'
                            : cycle === 'annual'
                              ? isFa
                                ? '/ سال'
                                : '/ year'
                              : isFa
                                ? '/ ماه'
                                : '/ mo'}
                        </span>
                      </div>
                      <div className="text-[12px] text-[#424245] tabular-nums dark:text-[#d1d1d6]">
                        {entCalc.extraSeats > 0
                          ? isFa
                            ? `پایه ${entCalc.includedSeats} کاربر (${formatPlanPrice(entCalc.baseMinor, effectiveCurrency, true)}) + ${entCalc.extraSeats} کاربر اضافه × ${formatPlanPrice(entCalc.extraSeatUnitMinor, effectiveCurrency, true)}`
                            : `Base ${entCalc.includedSeats} (${formatPlanPrice(entCalc.baseMinor, effectiveCurrency, false)}) + ${entCalc.extraSeats} extra × ${formatPlanPrice(entCalc.extraSeatUnitMinor, effectiveCurrency, false)}`
                          : isFa
                            ? `شامل ${entCalc.includedSeats} کاربر پایه · هر کاربر اضافه ${formatPlanPrice(entCalc.extraSeatUnitMinor, effectiveCurrency, true)}`
                            : `Includes ${entCalc.includedSeats} base seats · +${formatPlanPrice(entCalc.extraSeatUnitMinor, effectiveCurrency, false)} per extra seat`}
                      </div>
                      <div className="text-[11.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                        {isEntPerpetual
                          ? isFa
                            ? `شامل ۱ سال آپدیت و پشتیبانی · تمدید اختیاری سالانه ${formatPlanPrice(entRenewalMinor, effectiveCurrency, true)}`
                            : `Includes 1yr updates & support · Optional renewal ${formatPlanPrice(entRenewalMinor, effectiveCurrency, false)}/yr`
                          : isFa
                            ? `معادل ${formatPlanPrice(entPerSeatMonthly, effectiveCurrency, true)} / کاربر / ماه`
                            : `≈ ${formatPlanPrice(entPerSeatMonthly, effectiveCurrency, false)} / seat / mo`}
                        {entAnnualSavingsPct > 0 && (
                          <span className="text-emerald-700 font-medium dark:text-emerald-400">
                            {' '}
                            · {isFa ? '۲ ماه رایگان' : '2 months free'}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2">
                      {activeGatewaysForCurrency.length === 0 ? (
                        <div className="p-2.5 rounded-[12px] bg-white text-[12px] text-[#6e6e73] text-center dark:bg-[#1c1c1e] dark:text-[#a1a1a6]">
                          {isFa
                            ? 'درگاه پرداختی برای این ارز فعال نشده است.'
                            : 'No payment gateway enabled for this currency.'}
                        </div>
                      ) : (
                        <>
                          {canEntProrate &&
                            entProratedMinor > 0 &&
                            activeGatewaysForCurrency.map((gw) => {
                              const busy =
                                checkoutKey ===
                                `${enterpriseTargetPlan.id}:${gw.provider}:add_seats`;
                              return (
                                <button
                                  key={`ent-topup-${gw.provider}`}
                                  type="button"
                                  disabled={checkoutKey !== null}
                                  onClick={() =>
                                    void handleCheckout(
                                      enterpriseTargetPlan,
                                      gw.provider,
                                      'add_seats',
                                      entCalc.effectiveSeats,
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
                                      ? `افزودن +${entAddedSeats} کاربر (${formatPlanPrice(entProratedMinor, effectiveCurrency, true)})`
                                      : `Add +${entAddedSeats} seats (${formatPlanPrice(entProratedMinor, effectiveCurrency, false)})`}
                                  </span>
                                </button>
                              );
                            })}
                          {activeGatewaysForCurrency.map((gw) => {
                            const busy =
                              checkoutKey ===
                              `${enterpriseTargetPlan.id}:${gw.provider}:plan`;
                            const isSecondary = canEntProrate && entProratedMinor > 0;
                            const gwSuffix =
                              activeGatewaysForCurrency.length > 1
                                ? ` · ${gatewayDisplayLabel(gw.provider, gw.labelFa, gw.labelEn, isFa)}`
                                : '';
                            return (
                              <button
                                key={`ent-${gw.provider}`}
                                type="button"
                                disabled={checkoutKey !== null}
                                onClick={() =>
                                  void handleCheckout(
                                    enterpriseTargetPlan,
                                    gw.provider,
                                    'plan',
                                    entCalc.effectiveSeats,
                                  )
                                }
                                className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-full text-[13px] font-medium transition-colors disabled:opacity-60 tabular-nums ${
                                  isSecondary
                                    ? 'bg-white text-[#1d1d1f] border border-[#d2d2d7] hover:border-[#86868b] dark:bg-[#1c1c1e] dark:text-[#f5f5f7] dark:border-[#38383a] dark:hover:border-[#636366]'
                                    : 'bg-[#1d1d1f] text-white hover:bg-[#333336] dark:bg-[#f5f5f7] dark:text-[#1d1d1f] dark:hover:bg-white'
                                }`}
                              >
                                {busy ? (
                                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                                ) : (
                                  <ShieldCheck className="w-4 h-4 shrink-0" />
                                )}
                                <span className="truncate">
                                  {isEntPerpetual
                                    ? `${isFa ? 'خرید لایسنس' : 'Buy License'}${gwSuffix}`
                                    : `${isFa ? 'خرید اشتراک' : 'Buy Plan'}${gwSuffix}`}
                                </span>
                                {gw.sandbox && (
                                  <span className="text-[10px] opacity-80 shrink-0">
                                    ({isFa ? 'تست' : 'Test'})
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Unpriced Self-Hosted / Dedicated Deployment Strip */}
                <div className="pt-5 border-t border-[#f5f5f7] flex flex-col md:flex-row md:items-center justify-between gap-4 dark:border-[#2c2c2e]">
                  <div className="space-y-1">
                    <div className="text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {isFa
                        ? 'نیاز به استقرار اختصاصی (Self-Hosted) دارید؟'
                        : 'Need dedicated Self-Hosted deployment?'}
                    </div>
                    <p className="text-[12.5px] text-[#6e6e73] max-w-2xl leading-relaxed dark:text-[#a1a1a6]">
                      {isFa
                        ? 'برای سازمان‌های بزرگ، استقرار اختصاصی روی زیرساخت خودتان یا هر مدل متناسب با نیاز سازمان، با قرارداد و پشتیبانی ویژه ارائه می‌شود.'
                        : 'For larger organizations, dedicated self-hosted deployment on your own infrastructure or any model suited to your needs is available with tailored support.'}
                    </p>
                  </div>
                  <a
                    href="/contact"
                    onClick={(e) => {
                      e.preventDefault();
                      try {
                        window.history.pushState({}, '', '/contact');
                        window.dispatchEvent(new PopStateEvent('popstate'));
                      } catch {
                        window.location.href = '/contact';
                      }
                    }}
                    className="inline-flex items-center justify-center gap-2 py-2.5 px-6 rounded-full text-[13px] font-medium bg-[#f5f5f7] text-[#1d1d1f] border border-[#d2d2d7] hover:bg-[#1d1d1f] hover:text-white hover:border-[#1d1d1f] transition-colors whitespace-nowrap shrink-0 self-start md:self-center dark:bg-[#2c2c2e] dark:text-[#f5f5f7] dark:border-[#38383a]"
                  >
                    <span>{isFa ? 'تماس با ما' : 'Contact Us'}</span>
                    <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                  </a>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Issued Offline Desktop License Keys (Pro LAN) */}
      {desktopLicenses.length > 0 && (
        <div className="bg-white border border-[#d2d2d7]/70 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/70">
          <div className="px-6 py-4 border-b border-[#f5f5f7] dark:border-[#2c2c2e]">
            <h3 className="font-display text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {isFa
                ? 'کلیدهای لایسنس آفلاین (شبکه)'
                : 'Issued Offline Desktop License Keys (LAN)'}
            </h3>
            <p className="text-[12px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
              {isFa
                ? 'کلید را کپی کنید و در تنظیمات دسکتاپ ← بخش لایسنس آفلاین وارد نمایید.'
                : 'Copy your key and paste it into Desktop Settings → Offline License to unlock Office LAN.'}
            </p>
          </div>
          <div className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
            {desktopLicenses.map((lic) => (
              <div
                key={lic.licId}
                className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="text-[13px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {lic.orgName} · {lic.maxSeats}{' '}
                    {isFa ? 'کاربر' : 'seats'}
                  </div>
                  <div className="text-[12px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                    {lic.licenseModel === 'perpetual'
                      ? isFa
                        ? `لایسنس دائمی · آپدیت و پشتیبانی تا ${formatDate(lic.updatesUntil || lic.expiresAt, calendar, locale)}`
                        : `Perpetual · Updates until ${formatDate(lic.updatesUntil || lic.expiresAt, calendar, locale)}`
                      : isFa
                        ? `انقضا: ${formatDate(lic.expiresAt, calendar, locale)}`
                        : `Expires: ${formatDate(lic.expiresAt, calendar, locale)}`}
                    {lic.machineId ? ` · ${lic.machineId}` : ''}
                  </div>
                  <code className="block text-[11px] font-mono text-[#6e6e73] bg-[#f5f5f7] px-3 py-1.5 rounded-[8px] truncate max-w-xl dir-ltr dark:text-[#a1a1a6] dark:bg-[#2c2c2e]">
                    {lic.licenseKey}
                  </code>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(lic.licenseKey);
                    setCopiedLicenseId(lic.licId);
                    setTimeout(() => setCopiedLicenseId(null), 2000);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-[12px] font-medium rounded-full bg-[#1d1d1f] text-white hover:bg-[#333336] shrink-0 self-start sm:self-center dark:bg-[#f5f5f7] dark:text-[#1d1d1f] dark:hover:bg-white"
                >
                  {copiedLicenseId === lic.licId
                    ? isFa
                      ? 'کپی شد'
                      : 'Copied'
                    : isFa
                      ? 'کپی کلید لایسنس'
                      : 'Copy License Key'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Personal Subscription Payment History */}
      {catalog && catalog.payments.length > 0 && (
        <div className="bg-white border border-[#d2d2d7]/70 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/70">
          <div className="px-6 py-4 border-b border-[#f5f5f7] dark:border-[#2c2c2e]">
            <h3 className="font-display text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {isFa ? 'سوابق پرداخت اشتراک' : 'Subscription Payment History'}
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="bg-[#f5f5f7]/60 text-[#6e6e73] text-[12px] dark:bg-[#2c2c2e]/60 dark:text-[#a1a1a6]">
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
              <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                {catalog.payments.map((p) => (
                  <tr key={p.id} className="hover:bg-[#f5f5f7]/40 dark:hover:bg-[#2c2c2e]/40">
                    <td className="px-6 py-3 font-medium text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                      <span className="uppercase">{p.planCode}</span>
                      <span className="text-[#6e6e73] text-[12px] font-normal ms-2 dark:text-[#a1a1a6]">
                        · {p.seatCount || 1} {isFa ? 'کاربر' : 'seats'} ·{' '}
                        {p.checkoutMode === 'add_seats'
                          ? isFa
                            ? 'افزایش کاربر (روزشمار)'
                            : 'Seat top-up'
                          : p.checkoutMode === 'maintenance_renewal'
                            ? isFa
                              ? 'تمدید آپدیت و پشتیبانی ۱ ساله'
                              : 'Updates renewal (1yr)'
                            : p.billingCycle === 'one_time'
                              ? isFa
                                ? 'یک‌بار پرداخت (دائمی)'
                                : 'One-time (Perpetual)'
                              : p.billingCycle === 'annual'
                                ? isFa
                                  ? 'سالانه'
                                  : 'Annual'
                                : isFa
                                  ? 'ماهانه'
                                  : 'Monthly'}
                      </span>
                    </td>
                    <td className="px-4 py-3 uppercase text-[12px] text-[#424245] dark:text-[#d1d1d6]">
                      {p.provider}
                      {p.sandbox && (
                        <span className="ms-1.5 text-[11px] text-amber-700 normal-case dark:text-amber-400">
                          · Sandbox
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-end font-medium tabular-nums">
                      {formatPlanPrice(p.amountMinor, p.currency, isFa)}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      {p.refId || '—'}
                    </td>
                    <td className="px-4 py-3">{statusText(p.status)}</td>
                    <td className="px-6 py-3 text-end text-[12px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                      {formatDate(p.createdAt, calendar, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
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
              className="text-[#0071e3] hover:underline dark:text-[#2997ff]"
            >
              {isFa ? item.fa : item.en}
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
