import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  CreditCard,
  Crown,
  Edit3,
  Globe,
  KeyRound,
  Loader2,
  Plus,
  Receipt,
  Save,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  apiCreatePlatformPlan,
  apiDeletePlatformPlan,
  apiGetPlatformBilling,
  apiGetPlatformDesktopLicenses,
  apiIssuePlatformDesktopLicense,
  apiTestPlatformStripeGateway,
  apiUpdatePlatformGateway,
  apiUpdatePlatformPlan,
  type BillingCurrency,
  type IssuedDesktopLicenseItem,
  type PlatformBillingOverview,
  type PlatformPaymentGatewayItem,
  type PlatformPaymentProvider,
  type StripeGatewayTestResult,
  type SubscriptionPlan,
  type SubscriptionPlanItem,
} from '../../lib/api';
import { formatDate } from '../../lib/format';
import { translateError } from '../../lib/i18n';
import { useWorkspace } from '../../store/useWorkspaceStore';
import { ResponsiveDataView } from '../ui/ResponsiveDataView';

interface Props {
  view: 'plans' | 'gateways';
}

function formatBillingAmount(
  amountMinor: number,
  currency: BillingCurrency,
  isFa: boolean,
): string {
  if (currency === 'IRT') {
    if (amountMinor <= 0) return isFa ? 'رایگان' : 'Free';
    return `${amountMinor.toLocaleString(isFa ? 'fa-IR' : 'en-US')} ${isFa ? 'تومان' : 'IRT'}`;
  }
  const major = amountMinor / 100;
  if (major <= 0) return isFa ? 'رایگان' : 'Free';
  const symbol =
    currency === 'EUR'
      ? '€'
      : currency === 'GBP'
        ? '£'
        : currency === 'AED'
          ? 'AED '
          : '$';
  return `${symbol}${major.toLocaleString('en-US', {
    minimumFractionDigits: major % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function PlatformPlansGatewaysPanel({ view }: Props) {
  const { authToken, state } = useWorkspace();
  const { locale, calendar } = state.config;
  const isFa = locale === 'fa';

  const [billing, setBilling] = useState<PlatformBillingOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Plan Editor Modal State
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<SubscriptionPlanItem | null>(null);
  const [savingPlan, setSavingPlan] = useState(false);
  const [deletingPlanId, setDeletingPlanId] = useState<string | null>(null);

  const [pCode, setPCode] = useState('');
  const [pTier, setPTier] = useState<SubscriptionPlan>('pro');
  const [pNameFa, setPNameFa] = useState('');
  const [pNameEn, setPNameEn] = useState('');
  const [pDescFa, setPDescFa] = useState('');
  const [pDescEn, setPDescEn] = useState('');
  const [pBadgeFa, setPBadgeFa] = useState('');
  const [pBadgeEn, setPBadgeEn] = useState('');
  const [pMonthlyIrt, setPMonthlyIrt] = useState('750000');
  const [pAnnualIrt, setPAnnualIrt] = useState('7200000');
  const [pMonthlyUsd, setPMonthlyUsd] = useState('19');
  const [pAnnualUsd, setPAnnualUsd] = useState('180');
  const [pMonthlyEur, setPMonthlyEur] = useState('18');
  const [pAnnualEur, setPAnnualEur] = useState('170');
  const [pIncludedSeats, setPIncludedSeats] = useState('3');
  const [pExtraSeatMonthlyIrt, setPExtraSeatMonthlyIrt] = useState('200000');
  const [pExtraSeatAnnualIrt, setPExtraSeatAnnualIrt] = useState('1920000');
  const [pExtraSeatMonthlyUsd, setPExtraSeatMonthlyUsd] = useState('6');
  const [pExtraSeatAnnualUsd, setPExtraSeatAnnualUsd] = useState('58');
  const [pExtraSeatMonthlyEur, setPExtraSeatMonthlyEur] = useState('5.5');
  const [pExtraSeatAnnualEur, setPExtraSeatAnnualEur] = useState('53');
  const [pMaxSeats, setPMaxSeats] = useState('50');
  const [pTrialDays, setPTrialDays] = useState('30');
  const [pDesktopOnline, setPDesktopOnline] = useState(true);
  const [pCloudSync, setPCloudSync] = useState(true);
  const [pStorefront, setPStorefront] = useState(true);
  const [pIsActive, setPIsActive] = useState(true);
  const [pIsFeatured, setPIsFeatured] = useState(false);
  const [pSortOrder, setPSortOrder] = useState('25');
  const [pFeaturesFaText, setPFeaturesFaText] = useState('');
  const [pFeaturesEnText, setPFeaturesEnText] = useState('');

  // Gateway Inline Form Drafts
  const [gwDrafts, setGwDrafts] = useState<
    Record<
      PlatformPaymentProvider,
      {
        enabled: boolean;
        sandbox: boolean;
        labelFa: string;
        labelEn: string;
        merchantId: string;
        secretKey: string;
        webhookSecret: string;
      }
    >
  >({
    zibal: {
      enabled: true,
      sandbox: true,
      labelFa: 'درگاه پرداخت زیبال (تومان - شتاب)',
      labelEn: 'Zibal Gateway (Iran / IRT)',
      merchantId: '',
      secretKey: '',
      webhookSecret: '',
    },
    stripe: {
      enabled: true,
      sandbox: true,
      labelFa: 'استرایپ (پرداخت ارزی کارت بانکی)',
      labelEn: 'Stripe Checkout (Cards · USD / EUR)',
      merchantId: '',
      secretKey: '',
      webhookSecret: '',
    },
    paypal: {
      enabled: true,
      sandbox: true,
      labelFa: 'پی‌پال (پرداخت بین‌المللی)',
      labelEn: 'PayPal Checkout (USD / EUR)',
      merchantId: '',
      secretKey: '',
      webhookSecret: '',
    },
  });
  const [testingStripe, setTestingStripe] = useState(false);
  const [stripeTestResult, setStripeTestResult] =
    useState<StripeGatewayTestResult | null>(null);
  const [savingGw, setSavingGw] = useState<PlatformPaymentProvider | null>(null);

  // Offline Desktop License (Pro LAN) Issuer State
  const [issuedLicenses, setIssuedLicenses] = useState<IssuedDesktopLicenseItem[]>([]);
  const [persistentSigning, setPersistentSigning] = useState(true);
  const [licPlan, setLicPlan] = useState<'pro_lan' | 'enterprise_lan'>('pro_lan');
  const [licModel, setLicModel] = useState<'perpetual' | 'subscription'>('perpetual');
  const [licSeats, setLicSeats] = useState('5');
  const [licDays, setLicDays] = useState('365');
  const [licEmail, setLicEmail] = useState('');
  const [licOrg, setLicOrg] = useState('');
  const [licMachineId, setLicMachineId] = useState('');
  const [issuingLic, setIssuingLic] = useState(false);
  const [copiedLicId, setCopiedLicId] = useState<string | null>(null);

  const hydrateGatewayDrafts = (gateways: PlatformPaymentGatewayItem[]) => {
    setGwDrafts((prev) => {
      const next = { ...prev };
      for (const gw of gateways) {
        next[gw.provider] = {
          enabled: gw.enabled,
          sandbox: gw.sandbox,
          labelFa: gw.labelFa,
          labelEn: gw.labelEn,
          merchantId: '',
          secretKey: '',
          webhookSecret: '',
        };
      }
      return next;
    });
  };

  const loadBilling = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError(null);
    try {
      const [data, licRes] = await Promise.all([
        apiGetPlatformBilling(authToken),
        apiGetPlatformDesktopLicenses(authToken).catch(() => ({
          licenses: [] as IssuedDesktopLicenseItem[],
          persistentSigningConfigured: false,
        })),
      ]);
      setBilling(data);
      hydrateGatewayDrafts(data.gateways);
      setIssuedLicenses(licRes.licenses ?? []);
      setPersistentSigning(Boolean(licRes.persistentSigningConfigured));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to load platform plans & payment gateways.',
      );
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  const handleIssueOfflineLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !licEmail.trim() || !licOrg.trim()) return;
    setIssuingLic(true);
    setError(null);
    setSuccess(null);
    try {
      const maxCap = licPlan === 'enterprise_lan' ? 500 : 25;
      const clampedSeats = Math.max(
        licPlan === 'enterprise_lan' ? 10 : 5,
        Math.min(maxCap, Math.round(Number(licSeats) || 5)),
      );
      const res = await apiIssuePlatformDesktopLicense(authToken, {
        plan: licPlan,
        licenseModel: licModel,
        maxSeats: clampedSeats,
        durationDays: Math.max(1, Math.min(3650, Math.round(Number(licDays) || 365))),
        licenseeEmail: licEmail.trim(),
        orgName: licOrg.trim(),
        machineId: licMachineId.trim() || null,
      });
      setIssuedLicenses((prev) => [res.license, ...prev]);
      setPersistentSigning(Boolean(res.persistentSigningConfigured));
      setLicEmail('');
      setLicOrg('');
      setLicMachineId('');
      setSuccess(
        isFa
          ? `کلید لایسنس آفلاین برای «${res.license.orgName}» (${res.license.maxSeats} کاربر) صادر شد.`
          : `Issued offline license for "${res.license.orgName}" (${res.license.maxSeats} seats).`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to issue offline license.',
      );
    } finally {
      setIssuingLic(false);
    }
  };

  useEffect(() => {
    void loadBilling();
  }, [loadBilling]);

  const openCreatePlan = () => {
    setEditingPlan(null);
    setPCode('');
    setPTier('pro');
    setPNameFa('');
    setPNameEn('');
    setPDescFa('');
    setPDescEn('');
    setPBadgeFa('');
    setPBadgeEn('');
    setPMonthlyIrt('750000');
    setPAnnualIrt('7200000');
    setPMonthlyUsd('19');
    setPAnnualUsd('180');
    setPMonthlyEur('18');
    setPAnnualEur('170');
    setPIncludedSeats('3');
    setPExtraSeatMonthlyIrt('200000');
    setPExtraSeatAnnualIrt('1920000');
    setPExtraSeatMonthlyUsd('6');
    setPExtraSeatAnnualUsd('58');
    setPExtraSeatMonthlyEur('5.5');
    setPExtraSeatAnnualEur('53');
    setPMaxSeats('50');
    setPTrialDays('30');
    setPDesktopOnline(true);
    setPCloudSync(true);
    setPStorefront(true);
    setPIsActive(true);
    setPIsFeatured(false);
    setPSortOrder(String(((billing?.plans.length ?? 3) + 1) * 10));
    setPFeaturesFaText(
      'ذخیره‌سازی آنلاین ابری پیش‌فرض\nانتقال دیتا به دسکتاپ آفلاین\nفروشگاه اینترنتی و پورتال مشتری',
    );
    setPFeaturesEnText(
      'Cloud-first online storage by default\nCloud-to-Local desktop data migration\nOnline storefront & customer portal',
    );
    setError(null);
    setSuccess(null);
    setPlanModalOpen(true);
  };

  const openEditPlan = (plan: SubscriptionPlanItem) => {
    setEditingPlan(plan);
    setPCode(plan.code);
    setPTier(plan.tier);
    setPNameFa(plan.nameFa);
    setPNameEn(plan.nameEn);
    setPDescFa(plan.descriptionFa);
    setPDescEn(plan.descriptionEn);
    setPBadgeFa(plan.badgeFa ?? '');
    setPBadgeEn(plan.badgeEn ?? '');
    setPMonthlyIrt(String(plan.priceMonthlyIrt));
    setPAnnualIrt(String(plan.priceAnnualIrt));
    setPMonthlyUsd(String(plan.priceMonthlyUsdCents / 100));
    setPAnnualUsd(String(plan.priceAnnualUsdCents / 100));
    setPMonthlyEur(String(plan.priceMonthlyEurCents / 100));
    setPAnnualEur(String(plan.priceAnnualEurCents / 100));
    setPIncludedSeats(String(plan.includedSeats ?? 3));
    setPExtraSeatMonthlyIrt(String(plan.extraSeatMonthlyIrt ?? 0));
    setPExtraSeatAnnualIrt(String(plan.extraSeatAnnualIrt ?? 0));
    setPExtraSeatMonthlyUsd(String((plan.extraSeatMonthlyUsdCents ?? 0) / 100));
    setPExtraSeatAnnualUsd(String((plan.extraSeatAnnualUsdCents ?? 0) / 100));
    setPExtraSeatMonthlyEur(String((plan.extraSeatMonthlyEurCents ?? 0) / 100));
    setPExtraSeatAnnualEur(String((plan.extraSeatAnnualEurCents ?? 0) / 100));
    setPMaxSeats(String(plan.maxSeats));
    setPTrialDays(String(plan.trialDays));
    setPDesktopOnline(plan.allowsDesktopOnline);
    setPCloudSync(plan.allowsCloudSync);
    setPStorefront(plan.allowsStorefront);
    setPIsActive(plan.isActive);
    setPIsFeatured(plan.isFeatured);
    setPSortOrder(String(plan.sortOrder));
    setPFeaturesFaText(plan.featuresFa.join('\n'));
    setPFeaturesEnText(plan.featuresEn.join('\n'));
    setError(null);
    setSuccess(null);
    setPlanModalOpen(true);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setSavingPlan(true);
    setError(null);
    setSuccess(null);

    const parsedMaxSeats = Math.max(1, Math.round(Number(pMaxSeats) || 3));
    const parsedIncludedSeats = Math.max(
      1,
      Math.min(parsedMaxSeats, Math.round(Number(pIncludedSeats) || 1)),
    );

    const payload = {
      code: editingPlan ? undefined : pCode.trim() || undefined,
      tier: pTier,
      nameFa: pNameFa.trim(),
      nameEn: pNameEn.trim(),
      descriptionFa: pDescFa.trim(),
      descriptionEn: pDescEn.trim(),
      badgeFa: pBadgeFa.trim() || null,
      badgeEn: pBadgeEn.trim() || null,
      priceMonthlyIrt: Math.max(0, Math.round(Number(pMonthlyIrt) || 0)),
      priceAnnualIrt: Math.max(0, Math.round(Number(pAnnualIrt) || 0)),
      priceMonthlyUsdCents: Math.max(0, Math.round((Number(pMonthlyUsd) || 0) * 100)),
      priceAnnualUsdCents: Math.max(0, Math.round((Number(pAnnualUsd) || 0) * 100)),
      priceMonthlyEurCents: Math.max(0, Math.round((Number(pMonthlyEur) || 0) * 100)),
      priceAnnualEurCents: Math.max(0, Math.round((Number(pAnnualEur) || 0) * 100)),
      includedSeats: parsedIncludedSeats,
      extraSeatMonthlyIrt: Math.max(0, Math.round(Number(pExtraSeatMonthlyIrt) || 0)),
      extraSeatAnnualIrt: Math.max(0, Math.round(Number(pExtraSeatAnnualIrt) || 0)),
      extraSeatMonthlyUsdCents: Math.max(
        0,
        Math.round((Number(pExtraSeatMonthlyUsd) || 0) * 100),
      ),
      extraSeatAnnualUsdCents: Math.max(
        0,
        Math.round((Number(pExtraSeatAnnualUsd) || 0) * 100),
      ),
      extraSeatMonthlyEurCents: Math.max(
        0,
        Math.round((Number(pExtraSeatMonthlyEur) || 0) * 100),
      ),
      extraSeatAnnualEurCents: Math.max(
        0,
        Math.round((Number(pExtraSeatAnnualEur) || 0) * 100),
      ),
      maxSeats: parsedMaxSeats,
      trialDays: Math.max(0, Math.round(Number(pTrialDays) || 0)),
      allowsDesktopOnline: pDesktopOnline,
      allowsCloudSync: pCloudSync,
      allowsStorefront: pStorefront,
      isActive: pIsActive,
      isFeatured: pIsFeatured,
      sortOrder: Math.max(0, Math.round(Number(pSortOrder) || 0)),
      featuresFa: pFeaturesFaText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean),
      featuresEn: pFeaturesEnText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean),
    };

    try {
      const res = editingPlan
        ? await apiUpdatePlatformPlan(authToken, editingPlan.id, payload)
        : await apiCreatePlatformPlan(authToken, payload);
      setBilling((prev) => (prev ? { ...prev, plans: res.plans } : prev));
      setPlanModalOpen(false);
      setSuccess(
        editingPlan
          ? isFa
            ? 'پلن اشتراک با موفقیت به‌روزرسانی شد.'
            : 'Subscription plan updated.'
          : isFa
            ? 'پلن جدید با موفقیت تعریف شد.'
            : 'New subscription plan created.',
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save subscription plan.',
      );
    } finally {
      setSavingPlan(false);
    }
  };

  const handleDeletePlan = async (plan: SubscriptionPlanItem) => {
    if (!authToken || plan.isSystem) return;
    setDeletingPlanId(plan.id);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiDeletePlatformPlan(authToken, plan.id);
      setBilling((prev) => (prev ? { ...prev, plans: res.plans } : prev));
      setSuccess(isFa ? 'پلن حذف یا غیرفعال شد.' : 'Plan removed or deactivated.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to delete subscription plan.',
      );
    } finally {
      setDeletingPlanId(null);
    }
  };

  const handleSaveGateway = async (
    provider: PlatformPaymentProvider,
    clearCredentials = false,
  ) => {
    if (!authToken) return;
    const draft = gwDrafts[provider];
    setSavingGw(provider);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiUpdatePlatformGateway(authToken, provider, {
        enabled: draft.enabled,
        sandbox: draft.sandbox,
        labelFa: draft.labelFa.trim(),
        labelEn: draft.labelEn.trim(),
        merchantId: clearCredentials ? undefined : draft.merchantId.trim() || undefined,
        secretKey: clearCredentials ? undefined : draft.secretKey.trim() || undefined,
        webhookSecret: clearCredentials
          ? undefined
          : draft.webhookSecret.trim() || undefined,
        clearCredentials,
      });
      setBilling((prev) => (prev ? { ...prev, gateways: res.gateways } : prev));
      hydrateGatewayDrafts(res.gateways);
      setSuccess(
        isFa
          ? `تنظیمات درگاه ${provider.toUpperCase()} با موفقیت ذخیره و رمزنگاری شد.`
          : `${provider.toUpperCase()} gateway settings saved and encrypted.`,
      );
      if (provider === 'stripe') {
        setStripeTestResult(null);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save payment gateway.',
      );
    } finally {
      setSavingGw(null);
    }
  };

  const handleToggleGatewayEnabled = async (
    provider: PlatformPaymentProvider,
    nextEnabled: boolean,
  ) => {
    if (!authToken || savingGw) return;
    setSavingGw(provider);
    setError(null);
    setSuccess(null);
    setGwDrafts((prev) => ({
      ...prev,
      [provider]: {
        ...prev[provider],
        enabled: nextEnabled,
      },
    }));
    try {
      const res = await apiUpdatePlatformGateway(authToken, provider, {
        enabled: nextEnabled,
      });
      setBilling((prev) => (prev ? { ...prev, gateways: res.gateways } : prev));
      hydrateGatewayDrafts(res.gateways);
      setSuccess(
        isFa
          ? `درگاه ${provider.toUpperCase()} ${nextEnabled ? 'فعال' : 'غیرفعال'} شد.`
          : `${provider.toUpperCase()} gateway ${nextEnabled ? 'enabled' : 'disabled'}.`,
      );
    } catch (err) {
      setGwDrafts((prev) => ({
        ...prev,
        [provider]: {
          ...prev[provider],
          enabled: !nextEnabled,
        },
      }));
      setError(
        err instanceof Error ? err.message : 'Failed to update gateway status.',
      );
    } finally {
      setSavingGw(null);
    }
  };

  const handleTestStripe = async () => {
    if (!authToken || testingStripe) return;
    setTestingStripe(true);
    setStripeTestResult(null);
    try {
      const draftKey = gwDrafts.stripe?.secretKey?.trim() || undefined;
      const result = await apiTestPlatformStripeGateway(authToken, draftKey);
      setStripeTestResult(result);
    } catch (err) {
      setStripeTestResult({
        ok: false,
        mode: 'unknown',
        keyType: 'invalid',
        checkoutReadable: false,
        customersReadable: false,
        message:
          err instanceof Error
            ? err.message
            : isFa
              ? 'تست اتصال به Stripe ناموفق بود.'
              : 'Failed to test Stripe connection.',
      });
    } finally {
      setTestingStripe(false);
    }
  };

  if (loading && !billing) {
    return (
      <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-8 flex items-center gap-2 text-[13.5px] text-[#6e6e73] dark:bg-[#1c1c1e] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
        <Loader2 className="w-4 h-4 animate-spin text-[#0071e3] dark:text-[#2997ff]" />
        <span>
          {isFa
            ? 'در حال بارگذاری پلن‌ها و درگاه‌های پرداخت...'
            : 'Loading subscription plans & payment gateways...'}
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3.5 text-[13px] text-rose-700 bg-rose-50 border border-rose-200 rounded-[14px] dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30">
          {translateError(locale, error)}
        </div>
      )}
      {success && (
        <div className="p-3.5 text-[13px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-[14px] flex items-center justify-between gap-2 dark:text-emerald-300 dark:bg-emerald-500/15 dark:border-emerald-500/30">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{success}</span>
          </div>
          <button type="button" onClick={() => setSuccess(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* VIEW A: Subscription Plans & Dual-Market Pricing Studio */}
      {view === 'plans' && billing && (
        <div className="space-y-5">
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-5 flex flex-wrap items-center justify-between gap-4 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div>
              <h3 className="font-display text-[16px] font-semibold text-[#1d1d1f] flex items-center gap-2 dark:text-[#f5f5f7]">
                <Users className="w-4 h-4 text-[#0071e3] dark:text-[#2997ff]" />
                <span>
                  {isFa
                    ? 'پلن‌های اشتراک و قیمت‌گذاری کاربرمحور (بازار ایران و جهانی)'
                    : 'Seat-Based Subscription Plans & Dual-Market Pricing'}
                </span>
              </h3>
              <p className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                {isFa
                  ? 'تعداد کاربر پایه، قیمت هر کاربر اضافه و سقف کاربران را برای بازار فارسی (تومان) و جهانی (دلار/یورو) تنظیم کنید.'
                  : 'Configure base included seats, per-extra-seat rates, and seat ceilings in IRT (Zibal) and USD/EUR (Stripe & PayPal).'}
              </p>
            </div>
            <button
              type="button"
              onClick={openCreatePlan}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-[12.5px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isFa ? 'تعریف پلن جدید' : 'Add New Plan'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {billing.plans.map((plan) => (
              <div
                key={plan.id}
                className={`bg-white rounded-[20px] p-6 border flex flex-col justify-between gap-5 dark:bg-[#1c1c1e] ${
                  plan.isFeatured
                    ? 'border-[#0071e3] shadow-[0_8px_28px_rgba(0,113,227,0.08)]'
                    : 'border-[#d2d2d7]/70 dark:border-[#38383a]/70'
                } ${!plan.isActive ? 'opacity-65' : ''}`}
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-display text-[17px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {isFa ? plan.nameFa : plan.nameEn}
                        </span>
                        {(isFa ? plan.badgeFa : plan.badgeEn) && (
                          <span className="px-2 py-0.5 text-[10.5px] font-semibold rounded-full bg-[#0071e3]/10 text-[#0071e3] dark:text-[#2997ff]">
                            {isFa ? plan.badgeFa : plan.badgeEn}
                          </span>
                        )}
                      </div>
                      <div className="text-[11.5px] font-mono text-[#86868b] mt-0.5 dark:text-[#8e8e93]">
                        code: {plan.code} · tier: {plan.tier}
                        {!plan.isActive && ` · ${isFa ? 'غیرفعال' : 'inactive'}`}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditPlan(plan)}
                        title={isFa ? 'ویرایش پلن' : 'Edit plan'}
                        className="p-2 rounded-full text-[#424245] hover:bg-[#f5f5f7] hover:text-[#0071e3] dark:text-[#d1d1d6] dark:hover:bg-[#2c2c2e] dark:hover:text-[#2997ff]"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      {!plan.isSystem && (
                        <button
                          type="button"
                          disabled={deletingPlanId === plan.id}
                          onClick={() => void handleDeletePlan(plan)}
                          title={isFa ? 'حذف پلن' : 'Delete plan'}
                          className="p-2 rounded-full text-[#6e6e73] hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50 dark:text-[#a1a1a6] dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-[12.5px] text-[#6e6e73] leading-relaxed dark:text-[#a1a1a6]">
                    {isFa ? plan.descriptionFa : plan.descriptionEn}
                  </p>

                  {plan.tier === 'enterprise' && (
                    <div className="px-3.5 py-2.5 rounded-[12px] bg-[#0071e3]/8 border border-[#0071e3]/20 text-[12px] text-[#0071e3] font-medium dark:text-[#2997ff]">
                      {isFa
                        ? 'نمایش در صفحه اشتراک کاربران: قیمت توافقی + دکمه «تماس با ما»'
                        : 'Shown to customers as Custom pricing + “Contact Us” CTA'}
                    </div>
                  )}

                  {/* Dual-Market Price Summary */}
                  <div className="space-y-2.5">
                    <div className="p-3.5 rounded-[14px] bg-[#f5f5f7] border border-[#e5e5ea] space-y-1.5 dark:bg-[#2c2c2e] dark:border-[#2c2c2e]">
                      <div className="text-[11px] font-semibold text-[#6e6e73] flex items-center justify-between dark:text-[#a1a1a6]">
                        <span>{isFa ? 'بازار فارسی (تومان · زیبال)' : 'Persian Market (IRT · Zibal)'}</span>
                        <span className="font-mono text-[10.5px]">IRT</span>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[15px] font-semibold text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                          {formatBillingAmount(plan.priceMonthlyIrt, 'IRT', isFa)}
                          {plan.priceMonthlyIrt > 0 && (
                            <span className="text-[11.5px] font-normal text-[#6e6e73] dark:text-[#a1a1a6]">
                              /{isFa ? 'ماه' : 'mo'}
                            </span>
                          )}
                        </span>
                        {plan.priceAnnualIrt > 0 && (
                          <span className="text-[11.5px] text-[#0071e3] font-medium tabular-nums dark:text-[#2997ff]">
                            {formatBillingAmount(plan.priceAnnualIrt, 'IRT', isFa)}/{isFa ? 'سال' : 'yr'}
                          </span>
                        )}
                      </div>
                      {(plan.extraSeatMonthlyIrt > 0 || plan.extraSeatAnnualIrt > 0) && (
                        <div className="text-[11.5px] text-[#424245] pt-1 border-t border-[#d2d2d7]/50 tabular-nums dark:text-[#d1d1d6] dark:border-[#38383a]/50">
                          {isFa
                            ? `هر کاربر اضافه: +${formatBillingAmount(plan.extraSeatMonthlyIrt, 'IRT', true)}/ماه · +${formatBillingAmount(plan.extraSeatAnnualIrt, 'IRT', true)}/سال`
                            : `Extra seat: +${formatBillingAmount(plan.extraSeatMonthlyIrt, 'IRT', false)}/mo · +${formatBillingAmount(plan.extraSeatAnnualIrt, 'IRT', false)}/yr`}
                        </div>
                      )}
                    </div>

                    <div className="p-3.5 rounded-[14px] bg-[#f5f5f7] border border-[#e5e5ea] space-y-1.5 dark:bg-[#2c2c2e] dark:border-[#2c2c2e]">
                      <div className="text-[11px] font-semibold text-[#6e6e73] flex items-center justify-between dark:text-[#a1a1a6]">
                        <span className="flex items-center gap-1">
                          <Globe className="w-3 h-3" />
                          {isFa ? 'بازار جهانی (Stripe / PayPal)' : 'Global Market (Stripe / PayPal)'}
                        </span>
                        <span className="font-mono text-[10.5px]">USD / EUR</span>
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[15px] font-semibold text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                          {formatBillingAmount(plan.priceMonthlyUsdCents, 'USD', isFa)}
                          {plan.priceMonthlyUsdCents > 0 && (
                            <span className="text-[11.5px] font-normal text-[#6e6e73] dark:text-[#a1a1a6]">
                              /{isFa ? 'ماه' : 'mo'}
                            </span>
                          )}
                        </span>
                        {plan.priceAnnualUsdCents > 0 && (
                          <span className="text-[11.5px] text-[#0071e3] font-medium tabular-nums dark:text-[#2997ff]">
                            {formatBillingAmount(plan.priceAnnualUsdCents, 'USD', isFa)}/{isFa ? 'سال' : 'yr'}
                          </span>
                        )}
                      </div>
                      {(plan.extraSeatMonthlyUsdCents > 0 || plan.extraSeatAnnualUsdCents > 0) && (
                        <div className="text-[11.5px] text-[#424245] pt-1 border-t border-[#d2d2d7]/50 tabular-nums dark:text-[#d1d1d6] dark:border-[#38383a]/50">
                          {isFa ? 'کاربر اضافه USD: ' : 'Extra seat USD: '}+
                          {formatBillingAmount(plan.extraSeatMonthlyUsdCents, 'USD', isFa)}/mo · +
                          {formatBillingAmount(plan.extraSeatAnnualUsdCents, 'USD', isFa)}/yr
                        </div>
                      )}
                      {(plan.priceMonthlyEurCents > 0 || plan.priceAnnualEurCents > 0) && (
                        <div className="text-[11.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                          EUR: {formatBillingAmount(plan.priceMonthlyEurCents, 'EUR', isFa)}/mo ·{' '}
                          {formatBillingAmount(plan.priceAnnualEurCents, 'EUR', isFa)}/yr
                          {plan.extraSeatMonthlyEurCents > 0 &&
                            ` (+${formatBillingAmount(plan.extraSeatMonthlyEurCents, 'EUR', isFa)}/seat)`}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Quotas & Entitlements (Clean unboxed metadata) */}
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-[#424245] tabular-nums dark:text-[#d1d1d6]">
                    <span className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {isFa
                        ? `پایه ${plan.includedSeats} کاربر · سقف ${plan.maxSeats} کاربر`
                        : `${plan.includedSeats} base · up to ${plan.maxSeats} seats`}
                    </span>
                    {plan.allowsDesktopOnline && (
                      <>
                        <span className="text-[#d2d2d7]">·</span>
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                          <Cloud className="w-3 h-3" />
                          {isFa ? 'ابری' : 'Cloud'}
                        </span>
                      </>
                    )}
                    {plan.allowsStorefront && (
                      <>
                        <span className="text-[#d2d2d7]">·</span>
                        <span className="text-[#0071e3] dark:text-[#2997ff]">
                          {isFa ? 'فروشگاه آنلاین' : 'Storefront'}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Features */}
                  <ul className="space-y-1.5 pt-1">
                    {(isFa ? plan.featuresFa : plan.featuresEn).slice(0, 5).map((feat, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 text-[12px] text-[#424245] dark:text-[#d1d1d6]"
                      >
                        <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5 dark:text-emerald-400" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => openEditPlan(plan)}
                  className="w-full py-2 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                >
                  {isFa ? 'ویرایش پلن' : 'Edit Plan'}
                </button>
              </div>
            ))}
          </div>

          {/* Offline Desktop License (Pro LAN) Issuer */}
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 space-y-5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-[15.5px] font-semibold text-[#1d1d1f] flex items-center gap-2 dark:text-[#f5f5f7]">
                  <KeyRound className="w-4 h-4 text-[#0071e3] dark:text-[#2997ff]" />
                  <span>
                    {isFa
                      ? 'صدور لایسنس آفلاین (شبکه / استقرار اختصاصی)'
                      : 'Offline Desktop License Issuer (LAN / Self-Hosted)'}
                  </span>
                </h3>
                <p className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                  {isFa
                    ? 'برای پرداخت‌های کارت‌به‌کارت، فاکتور رسمی یا پشتیبانی، کلید امضاشده Ed25519 صادر و تحویل مشتری دهید.'
                    : 'Generate signed Ed25519 offline license keys (BYL1) for wire transfers, invoices, or support grants.'}
                </p>
              </div>
              {!persistentSigning && (
                <span className="px-3 py-1 text-[11px] font-medium rounded-full bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30">
                  {isFa
                    ? 'کلید امضای موقت فعال است (BRANDYAR_LICENSE_PRIVATE_KEY تنظیم نشده)'
                    : 'Ephemeral signing key (set BRANDYAR_LICENSE_PRIVATE_KEY in prod)'}
                </span>
              )}
            </div>

            <form
              onSubmit={(e) => void handleIssueOfflineLicense(e)}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
            >
              <div>
                <label className="block text-[11.5px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                  {isFa ? 'نوع لایسنس' : 'License Tier'}
                </label>
                <select
                  value={licPlan}
                  onChange={(e) => {
                    const next = e.target.value as 'pro_lan' | 'enterprise_lan';
                    setLicPlan(next);
                    if (next === 'enterprise_lan' && Number(licSeats) < 10) {
                      setLicSeats('10');
                    }
                  }}
                  className="w-full px-3 py-2 text-[12.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                >
                  <option value="pro_lan">{isFa ? 'شبکه (۵ تا ۲۵ کاربر)' : 'LAN (5–25)'}</option>
                  <option value="enterprise_lan">{isFa ? 'استقرار اختصاصی (۱۰ تا ۵۰۰ کاربر)' : 'Self-Hosted LAN (10–500)'}</option>
                </select>
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                  {isFa ? 'مدل لایسنس' : 'License Model'}
                </label>
                <select
                  value={licModel}
                  onChange={(e) =>
                    setLicModel(e.target.value as 'perpetual' | 'subscription')
                  }
                  className="w-full px-3 py-2 text-[12.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                >
                  <option value="perpetual">
                    {isFa ? 'دائمی (+ آپدیت)' : 'Perpetual (+ Updates)'}
                  </option>
                  <option value="subscription">
                    {isFa ? 'اشتراکی زمانی' : 'Subscription'}
                  </option>
                </select>
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                  {isFa ? 'تعداد کاربر' : 'Max Seats'}
                </label>
                <input
                  type="number"
                  min={licPlan === 'enterprise_lan' ? 10 : 5}
                  max={licPlan === 'enterprise_lan' ? 500 : 25}
                  value={licSeats}
                  onChange={(e) => setLicSeats(e.target.value)}
                  className="w-full px-3 py-2 text-[12.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] tabular-nums dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                  {licModel === 'perpetual'
                    ? isFa
                      ? 'آپدیت/پشتیبانی (روز)'
                      : 'Updates (days)'
                    : isFa
                      ? 'مدت (روز)'
                      : 'Duration (days)'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={licDays}
                  onChange={(e) => setLicDays(e.target.value)}
                  className="w-full px-3 py-2 text-[12.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] tabular-nums dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                  {isFa ? 'ایمیل خریدار' : 'Licensee Email'}
                </label>
                <input
                  type="email"
                  required
                  dir="ltr"
                  value={licEmail}
                  onChange={(e) => setLicEmail(e.target.value)}
                  placeholder="buyer@company.com"
                  className="w-full px-3 py-2 text-[12.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                  {isFa ? 'نام شرکت / سازمان' : 'Organization'}
                </label>
                <input
                  type="text"
                  required
                  value={licOrg}
                  onChange={(e) => setLicOrg(e.target.value)}
                  placeholder={isFa ? 'شرکت نمونه' : 'Acme Co.'}
                  className="w-full px-3 py-2 text-[12.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                  {isFa ? 'شناسه دستگاه (اختیاری)' : 'Machine ID (opt.)'}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={licMachineId}
                  onChange={(e) => setLicMachineId(e.target.value)}
                  placeholder="BYM-XXXX-XXXX-XXXX"
                  className="w-full px-3 py-2 text-[12.5px] font-mono bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-6 flex justify-end">
                <button
                  type="submit"
                  disabled={issuingLic}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-[12.5px] font-medium text-white bg-[#1d1d1f] rounded-full hover:bg-[#333336] disabled:opacity-60 dark:text-[#1d1d1f] dark:bg-[#f5f5f7] dark:hover:bg-white"
                >
                  {issuingLic ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <KeyRound className="w-3.5 h-3.5" />
                  )}
                  <span>{isFa ? 'صدور کلید لایسنس' : 'Issue License Key'}</span>
                </button>
              </div>
            </form>

            {issuedLicenses.length > 0 && (
              <div className="border-t border-[#f5f5f7] pt-4 dark:border-[#2c2c2e]">
                <ResponsiveDataView
                  items={issuedLicenses}
                  keyExtractor={(lic) => lic.licId}
                  mobileListClassName="space-y-2.5"
                  renderDesktopTable={() => (
                    <div className="overflow-x-auto">
                      <table className="w-full text-[12.5px]">
                        <thead>
                          <tr className="border-b border-[#d2d2d7]/60 text-[11.5px] text-[#6e6e73] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                            <th className="text-start font-medium py-2 pe-3">
                              {isFa ? 'سازمان / ایمیل' : 'Org / Email'}
                            </th>
                            <th className="text-start font-medium py-2 pe-3">
                              {isFa ? 'طرح / ظرفیت' : 'Plan / Seats'}
                            </th>
                            <th className="text-start font-medium py-2 pe-3">
                              {isFa ? 'آپدیت / انقضا' : 'Updates / Expiry'}
                            </th>
                            <th className="text-start font-medium py-2 pe-3">
                              {isFa ? 'کلید' : 'License Key'}
                            </th>
                            <th className="text-end font-medium py-2">
                              {isFa ? 'کپی' : 'Copy'}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                          {issuedLicenses.map((lic) => (
                            <tr key={lic.licId}>
                              <td className="py-2.5 pe-3">
                                <div className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                                  {lic.orgName}
                                </div>
                                <div className="text-[11px] font-mono text-[#6e6e73] dark:text-[#a1a1a6]">
                                  {lic.licenseeEmail}
                                </div>
                              </td>
                              <td className="py-2.5 pe-3 tabular-nums">
                                <span className="font-mono uppercase text-[11.5px]">
                                  {lic.plan}
                                </span>{' '}
                                · {lic.maxSeats} {isFa ? 'کاربر' : 'seats'} ·{' '}
                                <span
                                  className={
                                    lic.licenseModel === 'perpetual'
                                      ? 'text-emerald-700 font-medium dark:text-emerald-400'
                                      : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                                  }
                                >
                                  {lic.licenseModel === 'perpetual'
                                    ? isFa
                                      ? 'دائمی'
                                      : 'Perpetual'
                                    : isFa
                                      ? 'اشتراکی'
                                      : 'Sub'}
                                </span>
                                {lic.machineId && (
                                  <div className="text-[11px] font-mono text-[#6e6e73] dark:text-[#a1a1a6]">
                                    {lic.machineId}
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 pe-3 tabular-nums text-[#6e6e73] dark:text-[#a1a1a6]">
                                {lic.licenseModel === 'perpetual'
                                  ? `${isFa ? 'آپدیت تا' : 'Updates:'} ${formatDate(lic.updatesUntil || lic.expiresAt, calendar, locale)}`
                                  : formatDate(lic.expiresAt, calendar, locale)}
                              </td>
                              <td className="py-2.5 pe-3 max-w-[220px]">
                                <code className="block truncate font-mono text-[11px] text-[#424245] bg-[#f5f5f7] px-2.5 py-1 rounded-[8px] dir-ltr dark:text-[#d1d1d6] dark:bg-[#2c2c2e]">
                                  {lic.licenseKey}
                                </code>
                              </td>
                              <td className="py-2.5 text-end">
                                <button
                                  type="button"
                                  onClick={() => {
                                    void navigator.clipboard?.writeText(lic.licenseKey);
                                    setCopiedLicId(lic.licId);
                                    window.setTimeout(() => setCopiedLicId(null), 2000);
                                  }}
                                  className="inline-flex items-center gap-1 px-3 py-1 text-[11.5px] font-medium bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-[#86868b] dark:bg-[#2c2c2e] dark:border-[#38383a] dark:hover:border-[#636366]"
                                >
                                  {copiedLicId === lic.licId ? (
                                    <>
                                      <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                      <span>{isFa ? 'کپی شد' : 'Copied'}</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" />
                                      <span>{isFa ? 'کپی' : 'Copy'}</span>
                                    </>
                                  )}
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  renderMobileCard={(lic) => (
                    <div className="bg-[#f5f5f7]/60 border border-[#d2d2d7]/70 rounded-[14px] p-3.5 space-y-2.5 dark:bg-[#2c2c2e]/50 dark:border-[#38383a]/70">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-[13.5px] text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                            {lic.orgName}
                          </div>
                          <div className="text-[11px] font-mono text-[#6e6e73] truncate dark:text-[#a1a1a6]">
                            {lic.licenseeEmail}
                          </div>
                        </div>
                        <span className="text-[11px] font-mono uppercase text-[#1d1d1f] tabular-nums shrink-0 dark:text-[#f5f5f7]">
                          {lic.plan} · {lic.maxSeats} {isFa ? 'کاربر' : 'seats'} ·{' '}
                          {lic.licenseModel === 'perpetual'
                            ? isFa
                              ? 'دائمی'
                              : 'Perpetual'
                            : isFa
                              ? 'اشتراکی'
                              : 'Sub'}
                        </span>
                      </div>
                      <code
                        dir="ltr"
                        className="block truncate font-mono text-[11px] text-[#424245] bg-white px-2.5 py-1.5 rounded-[8px] border border-[#d2d2d7]/60 dark:text-[#d1d1d6] dark:bg-[#1c1c1e] dark:border-[#38383a]/60"
                      >
                        {lic.licenseKey}
                      </code>
                      <div className="flex items-center justify-between gap-2 text-[11.5px]">
                        <div className="text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                          {lic.licenseModel === 'perpetual'
                            ? `${isFa ? 'آپدیت تا' : 'Updates'}: ${formatDate(lic.updatesUntil || lic.expiresAt, calendar, locale)}`
                            : `${isFa ? 'انقضا' : 'Expires'}: ${formatDate(lic.expiresAt, calendar, locale)}`}
                          {lic.machineId && (
                            <span className="ms-1.5 font-mono">· {lic.machineId}</span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(lic.licenseKey);
                            setCopiedLicId(lic.licId);
                            window.setTimeout(() => setCopiedLicId(null), 2000);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1 text-[11.5px] font-medium bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] shrink-0 dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366]"
                        >
                          {copiedLicId === lic.licId ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                              <span>{isFa ? 'کپی شد' : 'Copied'}</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>{isFa ? 'کپی' : 'Copy'}</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* VIEW B: Platform Payment Gateways (Zibal, Stripe, PayPal) + Billing Ledger */}
      {view === 'gateways' && billing && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {billing.gateways.map((gw) => {
              const draft = gwDrafts[gw.provider];
              const isZibal = gw.provider === 'zibal';
              const isStripe = gw.provider === 'stripe';
              const isPayPal = gw.provider === 'paypal';
              const busy = savingGw === gw.provider;

              return (
                <div
                  key={gw.provider}
                  className={`bg-white border rounded-[20px] p-6 space-y-4 flex flex-col justify-between transition-opacity dark:bg-[#1c1c1e] ${
                    draft.enabled
                      ? 'border-[#d2d2d7]/70 dark:border-[#38383a]/70'
                      : 'border-[#d2d2d7]/50 opacity-80 dark:border-[#38383a]/50'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                            !draft.enabled
                              ? 'bg-[#f5f5f7] text-[#86868b] dark:bg-[#2c2c2e] dark:text-[#8e8e93]'
                              : isZibal
                                ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-400'
                                : isStripe
                                  ? 'bg-[#0071e3]/10 text-[#0071e3] dark:text-[#2997ff]'
                                  : 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400'
                          }`}
                        >
                          <CreditCard className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="font-display text-[15.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                            {isZibal
                              ? isFa
                                ? 'زیبال (Zibal)'
                                : 'Zibal'
                              : isStripe
                                ? 'Stripe'
                                : 'PayPal'}
                          </div>
                          <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                            {isZibal
                              ? isFa
                                ? 'بازار فارسی · تومان (IRT)'
                                : 'Persian Market · IRT (Toman)'
                              : isFa
                                ? 'بازار جهانی · USD / EUR'
                                : 'Global Market · USD / EUR'}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={draft.enabled}
                        disabled={busy}
                        onClick={() =>
                          void handleToggleGatewayEnabled(gw.provider, !draft.enabled)
                        }
                        title={
                          draft.enabled
                            ? isFa
                              ? 'خاموش کردن این درگاه در صفحه پرداخت'
                              : 'Disable this gateway on checkout'
                            : isFa
                              ? 'روشن کردن این درگاه در صفحه پرداخت'
                              : 'Enable this gateway on checkout'
                        }
                        className="inline-flex items-center gap-2 shrink-0 disabled:opacity-60"
                      >
                        <span
                          className={`text-[11.5px] font-medium ${
                            draft.enabled ? 'text-emerald-700 dark:text-emerald-400' : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                          }`}
                        >
                          {draft.enabled
                            ? isFa
                              ? 'روشن'
                              : 'On'
                            : isFa
                              ? 'خاموش'
                              : 'Off'}
                        </span>
                        <span
                          dir="ltr"
                          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                            draft.enabled ? 'bg-emerald-600' : 'bg-[#d2d2d7] dark:bg-[#38383a]'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform dark:bg-[#1c1c1e] ${
                              draft.enabled ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </span>
                      </button>
                    </div>

                    {/* Mode Switcher: Sandbox vs Live */}
                    <div className="inline-flex w-full p-1 bg-[#f5f5f7] rounded-full dark:bg-[#2c2c2e]">
                      <button
                        type="button"
                        onClick={() =>
                          setGwDrafts((prev) => ({
                            ...prev,
                            [gw.provider]: { ...prev[gw.provider], sandbox: true },
                          }))
                        }
                        className={`flex-1 py-1.5 text-[12px] font-medium rounded-full transition-all ${
                          draft.sandbox
                            ? 'bg-white text-[#1d1d1f] shadow-sm dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                            : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                        }`}
                      >
                        {isFa ? 'آزمایشی (Sandbox)' : 'Sandbox Test'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setGwDrafts((prev) => ({
                            ...prev,
                            [gw.provider]: { ...prev[gw.provider], sandbox: false },
                          }))
                        }
                        className={`flex-1 py-1.5 text-[12px] font-medium rounded-full transition-all ${
                          !draft.sandbox
                            ? 'bg-[#1d1d1f] text-white shadow-sm dark:bg-[#f5f5f7] dark:text-[#1d1d1f]'
                            : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                        }`}
                      >
                        {isFa ? 'عملیاتی (Live)' : 'Live Production'}
                      </button>
                    </div>

                    {/* Credential Status Chips */}
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      {gw.merchantIdPreview && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-mono dark:bg-emerald-500/15 dark:text-emerald-400">
                          <KeyRound className="w-3 h-3" />
                          {gw.merchantIdPreview}
                        </span>
                      )}
                      {gw.hasSecretKey && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                          <ShieldCheck className="w-3 h-3" />
                          {isFa ? 'کلید محرمانه رمزنگاری‌شده' : 'Secret Encrypted'}
                        </span>
                      )}
                      {isStripe && gw.hasWebhookSecret && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                          <ShieldCheck className="w-3 h-3" />
                          {isFa ? 'وب‌هوک تنظیم شده' : 'Webhook Set'}
                        </span>
                      )}
                      {gw.envConfigured && (
                        <span className="px-2.5 py-0.5 rounded-full bg-[#0071e3]/10 text-[#0071e3] font-medium dark:text-[#2997ff]">
                          ENV Active
                        </span>
                      )}
                      {!gw.hasMerchantId && !gw.hasSecretKey && !gw.envConfigured && (
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                          {isFa
                            ? 'شبیه‌ساز تست داخلی (Sandbox)'
                            : 'Local Sandbox Simulator'}
                        </span>
                      )}
                    </div>

                    {/* Gateway Credential Inputs */}
                    <div className="space-y-2.5 pt-1">
                      <div>
                        <label className="block text-[11.5px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                          {isZibal
                            ? isFa
                              ? 'کد پذیرنده زیبال (Merchant ID)'
                              : 'Zibal Merchant ID'
                            : isStripe
                              ? isFa
                                ? 'کلید عمومی استرایپ (اختیاری)'
                                : 'Stripe Publishable Key (Optional)'
                              : isFa
                                ? 'شناسه کلاینت پی‌پال (PayPal Client ID)'
                                : 'PayPal Client ID'}
                        </label>
                        <input
                          dir="ltr"
                          value={draft.merchantId}
                          onChange={(e) =>
                            setGwDrafts((prev) => ({
                              ...prev,
                              [gw.provider]: {
                                ...prev[gw.provider],
                                merchantId: e.target.value,
                              },
                            }))
                          }
                          placeholder={
                            gw.merchantIdPreview ||
                            (isZibal
                              ? 'zibal / merchant-key'
                              : isStripe
                                ? 'pk_live_...'
                                : 'AeA1QIZXiflr1...')
                          }
                          className="w-full px-3.5 py-2 text-[12.5px] font-mono bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                        />
                      </div>

                      {(isStripe || isPayPal) && (
                        <div>
                          <label className="block text-[11.5px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                            {isStripe
                              ? isFa
                                ? 'کلید محرمانه استرایپ (Secret یا Restricted Key)'
                                : 'Stripe Secret or Restricted Key'
                              : isFa
                                ? 'کلید محرمانه پی‌پال (PayPal Client Secret)'
                                : 'PayPal Client Secret'}
                          </label>
                          <input
                            type="password"
                            dir="ltr"
                            value={draft.secretKey}
                            onChange={(e) =>
                              setGwDrafts((prev) => ({
                                ...prev,
                                [gw.provider]: {
                                  ...prev[gw.provider],
                                  secretKey: e.target.value,
                                },
                              }))
                            }
                            placeholder={
                              gw.hasSecretKey
                                ? '•••••••••••••••• (stored)'
                                : isStripe
                                  ? 'sk_live_... or rk_live_...'
                                  : 'PayPal Secret'
                            }
                            className="w-full px-3.5 py-2 text-[12.5px] font-mono bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                          />
                          {isStripe && (
                            <p className="text-[11px] text-[#6e6e73] mt-1 leading-relaxed dark:text-[#a1a1a6]">
                              {isFa
                                ? 'برای کلید محدود (rk_live_...) حتماً دسترسی Write را برای Checkout Sessions، Customers، Invoices و Customer Portal فعال کنید.'
                                : 'If using a Restricted Key (rk_live_...), grant Write access to Checkout Sessions, Customers, Invoices, and Customer Portal.'}
                            </p>
                          )}
                        </div>
                      )}

                      {isStripe && (
                        <div>
                          <label className="block text-[11.5px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                            {isFa
                              ? 'کلید امضای وب‌هوک استرایپ (Webhook Secret · اختیاری)'
                              : 'Stripe Webhook Signing Secret (Optional)'}
                          </label>
                          <input
                            type="password"
                            dir="ltr"
                            value={draft.webhookSecret}
                            onChange={(e) =>
                              setGwDrafts((prev) => ({
                                ...prev,
                                [gw.provider]: {
                                  ...prev[gw.provider],
                                  webhookSecret: e.target.value,
                                },
                              }))
                            }
                            placeholder={
                              gw.hasWebhookSecret
                                ? '•••••••••••••••• (stored)'
                                : 'whsec_...'
                            }
                            className="w-full px-3.5 py-2 text-[12.5px] font-mono bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                          />
                        </div>
                      )}

                      {isStripe && stripeTestResult && (
                        <div
                          className={`p-3 rounded-[12px] text-[11.5px] leading-relaxed flex items-start gap-2 ${
                            stripeTestResult.ok
                              ? stripeTestResult.warning
                                ? 'bg-amber-50 border border-amber-200 text-amber-900 dark:bg-amber-500/15 dark:border-amber-500/30 dark:text-amber-300'
                                : 'bg-emerald-50 border border-emerald-200 text-emerald-900 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300'
                              : 'bg-rose-50 border border-rose-200 text-rose-800 dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-300'
                          }`}
                        >
                          {stripeTestResult.ok ? (
                            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                          ) : (
                            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                          )}
                          <div className="space-y-1 min-w-0">
                            <div className="font-medium break-words">
                              {stripeTestResult.message}
                            </div>
                            {stripeTestResult.warning && (
                              <div className="opacity-90 break-words">
                                {stripeTestResult.warning}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSaveGateway(gw.provider, false)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 text-[12.5px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60 whitespace-nowrap"
                    >
                      {busy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      <span>{isFa ? 'ذخیره درگاه' : 'Save Gateway'}</span>
                    </button>
                    {isStripe && (
                      <button
                        type="button"
                        disabled={busy || testingStripe}
                        onClick={() => void handleTestStripe()}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-[12px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-[#86868b] disabled:opacity-50 whitespace-nowrap dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a] dark:hover:border-[#636366]"
                      >
                        {testingStripe ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ShieldCheck className="w-3.5 h-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                        )}
                        <span>{isFa ? 'تست اتصال' : 'Test Key'}</span>
                      </button>
                    )}
                    {(gw.hasMerchantId || gw.hasSecretKey) && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSaveGateway(gw.provider, true)}
                        className="px-3 py-2 text-[12px] font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-full hover:bg-rose-100 disabled:opacity-50 whitespace-nowrap dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30 dark:hover:bg-rose-500/25"
                      >
                        {isFa ? 'پاک‌سازی کلید' : 'Clear'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Platform Subscription Payment Ledger */}
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="px-6 py-4 border-b border-[#f5f5f7] flex items-center justify-between dark:border-[#2c2c2e]">
              <h3 className="font-display text-[15.5px] font-semibold text-[#1d1d1f] flex items-center gap-2 dark:text-[#f5f5f7]">
                <Receipt className="w-4 h-4 text-[#0071e3] dark:text-[#2997ff]" />
                <span>
                  {isFa
                    ? 'تاریخچه پرداخت‌های اشتراک پلتفرم'
                    : 'Platform Subscription Payments Ledger'}
                </span>
              </h3>
              <span className="text-[12px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                {billing.payments.length} {isFa ? 'تراکنش' : 'records'}
              </span>
            </div>
            <ResponsiveDataView
              items={billing.payments}
              keyExtractor={(tx) => tx.id}
              emptyState={
                <div className="p-8 text-center text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  {isFa
                    ? 'هنوز هیچ تراکنش پرداخت اشتراکی ثبت نشده است.'
                    : 'No subscription payments recorded yet.'}
                </div>
              }
              mobileListClassName="p-3 space-y-2.5 bg-[#fbfbfd]/50 dark:bg-[#161618]"
              renderDesktopTable={() => (
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                        <th className="text-start font-medium px-6 py-3">
                          {isFa ? 'کاربر' : 'Subscriber'}
                        </th>
                        <th className="text-start font-medium px-4 py-3">
                          {isFa ? 'پلن و دوره' : 'Plan & Cycle'}
                        </th>
                        <th className="text-start font-medium px-4 py-3">
                          {isFa ? 'درگاه' : 'Gateway'}
                        </th>
                        <th className="text-end font-medium px-4 py-3">
                          {isFa ? 'مبلغ' : 'Amount'}
                        </th>
                        <th className="text-start font-medium px-4 py-3">
                          {isFa ? 'وضعیت' : 'Status'}
                        </th>
                        <th className="text-start font-medium px-6 py-3">
                          {isFa ? 'کد رهگیری / تاریخ' : 'Ref / Date'}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                      {billing.payments.map((tx) => (
                        <tr key={tx.id} className="hover:bg-[#f5f5f7]/60 dark:hover:bg-[#2c2c2e]/60">
                          <td className="px-6 py-3">
                            <div className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                              {tx.userName || tx.userId}
                            </div>
                            {tx.userEmail && (
                              <div className="text-[11.5px] font-mono text-[#6e6e73] dark:text-[#a1a1a6]">
                                {tx.userEmail}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span className="font-medium text-[#1d1d1f] uppercase dark:text-[#f5f5f7]">
                              {tx.planCode}
                            </span>
                            <span className="text-[11.5px] text-[#6e6e73] ms-1.5 tabular-nums dark:text-[#a1a1a6]">
                              · {tx.seatCount || 1} {isFa ? 'کاربر' : 'seats'} ·{' '}
                              {tx.checkoutMode === 'add_seats'
                                ? isFa
                                  ? 'افزایش کاربر (روزشمار)'
                                  : 'Seat top-up'
                                : tx.billingCycle === 'annual'
                                  ? isFa
                                    ? 'سالانه'
                                    : 'Annual'
                                  : isFa
                                    ? 'ماهانه'
                                    : 'Monthly'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className="px-2.5 py-0.5 text-[11.5px] font-medium rounded-full bg-[#f5f5f7] text-[#1d1d1f] uppercase dark:bg-[#2c2c2e] dark:text-[#f5f5f7]">
                              {tx.provider}
                            </span>
                            {tx.sandbox && (
                              <span className="text-[10.5px] text-amber-700 ms-1 dark:text-amber-400">
                                (test)
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-end font-semibold tabular-nums text-[#1d1d1f] dark:text-[#f5f5f7]">
                            {formatBillingAmount(tx.amountMinor, tx.currency, isFa)}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex px-2.5 py-0.5 text-[11.5px] font-medium rounded-full ${
                                tx.status === 'paid'
                                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                                  : tx.status === 'pending'
                                    ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400'
                                    : 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-400'
                              }`}
                            >
                              {tx.status === 'paid'
                                ? isFa
                                  ? 'موفق'
                                  : 'Paid'
                                : tx.status === 'pending'
                                  ? isFa
                                    ? 'در انتظار'
                                    : 'Pending'
                                  : tx.status === 'cancelled'
                                    ? isFa
                                      ? 'لغو شده'
                                      : 'Cancelled'
                                    : isFa
                                      ? 'ناموفق'
                                      : 'Failed'}
                            </span>
                          </td>
                          <td className="px-6 py-3 text-[12px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                            {tx.refId && <div className="font-mono">{tx.refId}</div>}
                            <div>{formatDate(tx.createdAt, calendar, locale)}</div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              renderMobileCard={(tx) => (
                <div className="bg-white border border-[#d2d2d7]/70 rounded-[16px] p-4 space-y-2.5 dark:bg-[#1c1c1e] dark:border-[#38383a]/70">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-[14px] text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                        {tx.userName || tx.userId}
                      </div>
                      {tx.userEmail && (
                        <div className="text-[11.5px] font-mono text-[#6e6e73] truncate dark:text-[#a1a1a6]">
                          {tx.userEmail}
                        </div>
                      )}
                    </div>
                    <div className="font-semibold tabular-nums text-[14px] text-[#1d1d1f] shrink-0 dark:text-[#f5f5f7]">
                      {formatBillingAmount(tx.amountMinor, tx.currency, isFa)}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] pt-2 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium text-[#1d1d1f] uppercase dark:text-[#f5f5f7]">
                        {tx.planCode}
                      </span>
                      <span className="text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                        · {tx.seatCount || 1} {isFa ? 'کاربر' : 'seats'} ·{' '}
                        {tx.checkoutMode === 'add_seats'
                          ? isFa
                            ? 'افزایش کاربر'
                            : 'Seat top-up'
                          : tx.billingCycle === 'annual'
                            ? isFa
                              ? 'سالانه'
                              : 'Annual'
                            : isFa
                              ? 'ماهانه'
                              : 'Monthly'}
                      </span>
                    </div>
                    <span
                      className={`inline-flex px-2.5 py-0.5 text-[11px] font-medium rounded-full ${
                        tx.status === 'paid'
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                          : tx.status === 'pending'
                            ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400'
                            : 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-400'
                      }`}
                    >
                      {tx.status === 'paid'
                        ? isFa
                          ? 'موفق'
                          : 'Paid'
                        : tx.status === 'pending'
                          ? isFa
                            ? 'در انتظار'
                            : 'Pending'
                          : tx.status === 'cancelled'
                            ? isFa
                              ? 'لغو شده'
                              : 'Cancelled'
                            : isFa
                              ? 'ناموفق'
                              : 'Failed'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#6e6e73] pt-1.5 border-t border-[#f5f5f7] dark:text-[#a1a1a6] dark:border-[#2c2c2e]">
                    <div className="flex items-center gap-1.5">
                      <span className="uppercase font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {tx.provider}
                      </span>
                      {tx.sandbox && (
                        <span className="text-amber-700 dark:text-amber-400">(test)</span>
                      )}
                      {tx.refId && (
                        <span className="font-mono truncate max-w-[140px]">
                          · {tx.refId}
                        </span>
                      )}
                    </div>
                    <span className="tabular-nums">
                      {formatDate(tx.createdAt, calendar, locale)}
                    </span>
                  </div>
                </div>
              )}
            />
          </div>
        </div>
      )}

      {/* Modal: Create / Edit Subscription Plan */}
      {planModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-[22px] max-w-2xl w-full p-6 sm:p-7 space-y-5 shadow-2xl my-8 max-h-[90vh] overflow-y-auto dark:bg-[#1c1c1e]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-[18px] font-semibold text-[#1d1d1f] flex items-center gap-2 dark:text-[#f5f5f7]">
                  <Crown className="w-5 h-5 text-[#0071e3] dark:text-[#2997ff]" />
                  <span>
                    {editingPlan
                      ? isFa
                        ? `ویرایش پلن (${editingPlan.nameFa})`
                        : `Edit Plan (${editingPlan.nameEn})`
                      : isFa
                        ? 'تعریف پلن اشتراک جدید'
                        : 'Create Subscription Plan'}
                  </span>
                </h3>
                <p className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                  {isFa
                    ? 'قیمت‌گذاری همزمان به تومان (زیبال) و ارز جهانی (Stripe / PayPal)'
                    : 'Dual-market pricing in Iranian Toman (Zibal) and Global USD / EUR (Stripe / PayPal)'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPlanModalOpen(false)}
                className="p-1.5 rounded-full hover:bg-[#f5f5f7] text-[#6e6e73] dark:hover:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSavePlan} className="space-y-5">
              {/* Identity */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'کد یکتا (Slug)' : 'Plan Code'}
                  </label>
                  <input
                    dir="ltr"
                    required
                    disabled={Boolean(editingPlan)}
                    value={pCode}
                    onChange={(e) => setPCode(e.target.value)}
                    placeholder="pro-plus"
                    className="w-full px-3.5 py-2 text-[13px] font-mono bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] disabled:opacity-60 dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'سطح دسترسی (Tier)' : 'Entitlement Tier'}
                  </label>
                  <select
                    value={pTier}
                    onChange={(e) => {
                      const next = e.target.value as SubscriptionPlan;
                      setPTier(next);
                      if (next !== 'free') {
                        setPDesktopOnline(true);
                        setPCloudSync(true);
                      }
                    }}
                    className="w-full px-3.5 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                  >
                    <option value="free">{isFa ? 'رایگان (Free)' : 'Free'}</option>
                    <option value="pro">{isFa ? 'پرو (Pro)' : 'Pro'}</option>
                    <option value="enterprise">
                      {isFa ? 'سازمانی (Enterprise)' : 'Enterprise'}
                    </option>
                  </select>
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'ترتیب نمایش' : 'Sort Order'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={pSortOrder}
                    onChange={(e) => setPSortOrder(e.target.value)}
                    className="w-full px-3.5 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'نام پلن (فارسی)' : 'Plan Name (Persian)'}
                  </label>
                  <input
                    required
                    value={pNameFa}
                    onChange={(e) => setPNameFa(e.target.value)}
                    placeholder="حرفه‌ای پلاس"
                    className="w-full px-3.5 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'نام پلن (انگلیسی / جهانی)' : 'Plan Name (Global EN)'}
                  </label>
                  <input
                    required
                    dir="ltr"
                    value={pNameEn}
                    onChange={(e) => setPNameEn(e.target.value)}
                    placeholder="Pro Plus"
                    className="w-full px-3.5 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'توضیح کوتاه (فارسی)' : 'Description (Persian)'}
                  </label>
                  <input
                    value={pDescFa}
                    onChange={(e) => setPDescFa(e.target.value)}
                    className="w-full px-3.5 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'توضیح کوتاه (انگلیسی)' : 'Description (English)'}
                  </label>
                  <input
                    dir="ltr"
                    value={pDescEn}
                    onChange={(e) => setPDescEn(e.target.value)}
                    className="w-full px-3.5 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'برچسب نمایشی فارسی (اختیاری)' : 'Badge (Persian, optional)'}
                  </label>
                  <input
                    value={pBadgeFa}
                    onChange={(e) => setPBadgeFa(e.target.value)}
                    placeholder="محبوب‌ترین"
                    className="w-full px-3.5 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'برچسب نمایشی انگلیسی (اختیاری)' : 'Badge (English, optional)'}
                  </label>
                  <input
                    dir="ltr"
                    value={pBadgeEn}
                    onChange={(e) => setPBadgeEn(e.target.value)}
                    placeholder="Most Popular"
                    className="w-full px-3.5 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                  />
                </div>
              </div>

              {/* Seat Capacity & Dual-Market Pricing Section */}
              <div className="p-4 rounded-[16px] bg-[#f5f5f7] border border-[#e5e5ea] space-y-4 dark:bg-[#2c2c2e] dark:border-[#2c2c2e]">
                <div>
                  <div className="text-[13px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {isFa ? 'ظرفیت کاربران (صندلی‌های فعال)' : 'Seat Capacity Rules'}
                  </div>
                  <p className="text-[11.5px] text-[#6e6e73] mt-0.5 leading-relaxed dark:text-[#a1a1a6]">
                    {isFa
                      ? 'برای مدل «پایه + کاربر اضافه» مثلاً ۳ کاربر پایه بگذارید. برای مدل خالص کاربرمحور (مثل Odoo)، کاربر پایه را ۱ و قیمت پایه و هر کاربر اضافه را برابر وارد کنید.'
                      : 'Set Included Seats to 3 for Base + Extra Seat pricing, or set Included Seats to 1 with equal base and extra-seat rates for pure per-user pricing.'}
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11.5px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                      {isFa ? 'کاربر پایه داخل پلن' : 'Included Base Seats'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      value={pIncludedSeats}
                      onChange={(e) => setPIncludedSeats(e.target.value)}
                      className="w-full px-3.5 py-2 text-[13px] bg-white border border-[#d2d2d7] rounded-[12px] tabular-nums dark:bg-[#1c1c1e] dark:border-[#38383a]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11.5px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                      {isFa ? 'سقف کاربران قابل خرید' : 'Max Purchasable Seats'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      value={pMaxSeats}
                      onChange={(e) => setPMaxSeats(e.target.value)}
                      className="w-full px-3.5 py-2 text-[13px] bg-white border border-[#d2d2d7] rounded-[12px] tabular-nums dark:bg-[#1c1c1e] dark:border-[#38383a]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11.5px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                      {isFa ? 'دوره آزمایشی رایگان (روز)' : 'Free Trial Days'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={365}
                      value={pTrialDays}
                      onChange={(e) => setPTrialDays(e.target.value)}
                      className="w-full px-3.5 py-2 text-[13px] bg-white border border-[#d2d2d7] rounded-[12px] tabular-nums dark:bg-[#1c1c1e] dark:border-[#38383a]"
                    />
                  </div>
                </div>

                {/* Persian Market (IRT) */}
                <div className="pt-3 border-t border-[#d2d2d7]/60 text-[13px] font-semibold text-[#1d1d1f] dark:border-[#38383a]/60 dark:text-[#f5f5f7]">
                  {isFa
                    ? 'قیمت‌گذاری بازار فارسی‌زبان (تومان · درگاه زیبال)'
                    : 'Persian Market Pricing (Toman / IRT · Zibal)'}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11.5px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      {isFa ? 'پایه ماهانه (تومان)' : 'Base Monthly (IRT)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      dir="ltr"
                      value={pMonthlyIrt}
                      onChange={(e) => setPMonthlyIrt(e.target.value)}
                      className="w-full px-3 py-2 text-[13px] bg-white border border-[#d2d2d7] rounded-[12px] tabular-nums dark:bg-[#1c1c1e] dark:border-[#38383a]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11.5px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      {isFa ? 'پایه سالانه (تومان)' : 'Base Annual (IRT)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      dir="ltr"
                      value={pAnnualIrt}
                      onChange={(e) => setPAnnualIrt(e.target.value)}
                      className="w-full px-3 py-2 text-[13px] bg-white border border-[#d2d2d7] rounded-[12px] tabular-nums dark:bg-[#1c1c1e] dark:border-[#38383a]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11.5px] font-medium text-[#0071e3] mb-1 dark:text-[#2997ff]">
                      {isFa ? 'هر کاربر اضافه ماهانه' : 'Extra Seat / mo (IRT)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      dir="ltr"
                      value={pExtraSeatMonthlyIrt}
                      onChange={(e) => setPExtraSeatMonthlyIrt(e.target.value)}
                      className="w-full px-3 py-2 text-[13px] bg-white border border-[#0071e3]/40 rounded-[12px] tabular-nums dark:bg-[#1c1c1e]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11.5px] font-medium text-[#0071e3] mb-1 dark:text-[#2997ff]">
                      {isFa ? 'هر کاربر اضافه سالانه' : 'Extra Seat / yr (IRT)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      dir="ltr"
                      value={pExtraSeatAnnualIrt}
                      onChange={(e) => setPExtraSeatAnnualIrt(e.target.value)}
                      className="w-full px-3 py-2 text-[13px] bg-white border border-[#0071e3]/40 rounded-[12px] tabular-nums dark:bg-[#1c1c1e]"
                    />
                  </div>
                </div>

                {/* Global Market (USD & EUR) */}
                <div className="pt-3 border-t border-[#d2d2d7]/60 text-[13px] font-semibold text-[#1d1d1f] dark:border-[#38383a]/60 dark:text-[#f5f5f7]">
                  {isFa
                    ? 'قیمت‌گذاری بازار جهانی (دلار و یورو · Stripe و PayPal)'
                    : 'Global Market Pricing (USD & EUR · Stripe & PayPal)'}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11.5px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      Base Monthly ($)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      dir="ltr"
                      value={pMonthlyUsd}
                      onChange={(e) => setPMonthlyUsd(e.target.value)}
                      className="w-full px-3 py-2 text-[13px] bg-white border border-[#d2d2d7] rounded-[12px] tabular-nums dark:bg-[#1c1c1e] dark:border-[#38383a]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11.5px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      Base Annual ($)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      dir="ltr"
                      value={pAnnualUsd}
                      onChange={(e) => setPAnnualUsd(e.target.value)}
                      className="w-full px-3 py-2 text-[13px] bg-white border border-[#d2d2d7] rounded-[12px] tabular-nums dark:bg-[#1c1c1e] dark:border-[#38383a]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11.5px] font-medium text-[#0071e3] mb-1 dark:text-[#2997ff]">
                      Extra Seat / mo ($)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      dir="ltr"
                      value={pExtraSeatMonthlyUsd}
                      onChange={(e) => setPExtraSeatMonthlyUsd(e.target.value)}
                      className="w-full px-3 py-2 text-[13px] bg-white border border-[#0071e3]/40 rounded-[12px] tabular-nums dark:bg-[#1c1c1e]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11.5px] font-medium text-[#0071e3] mb-1 dark:text-[#2997ff]">
                      Extra Seat / yr ($)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      dir="ltr"
                      value={pExtraSeatAnnualUsd}
                      onChange={(e) => setPExtraSeatAnnualUsd(e.target.value)}
                      className="w-full px-3 py-2 text-[13px] bg-white border border-[#0071e3]/40 rounded-[12px] tabular-nums dark:bg-[#1c1c1e]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11.5px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      Base Monthly (€)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      dir="ltr"
                      value={pMonthlyEur}
                      onChange={(e) => setPMonthlyEur(e.target.value)}
                      className="w-full px-3 py-2 text-[13px] bg-white border border-[#d2d2d7] rounded-[12px] tabular-nums dark:bg-[#1c1c1e] dark:border-[#38383a]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11.5px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      Base Annual (€)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      dir="ltr"
                      value={pAnnualEur}
                      onChange={(e) => setPAnnualEur(e.target.value)}
                      className="w-full px-3 py-2 text-[13px] bg-white border border-[#d2d2d7] rounded-[12px] tabular-nums dark:bg-[#1c1c1e] dark:border-[#38383a]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11.5px] font-medium text-[#0071e3] mb-1 dark:text-[#2997ff]">
                      Extra Seat / mo (€)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      dir="ltr"
                      value={pExtraSeatMonthlyEur}
                      onChange={(e) => setPExtraSeatMonthlyEur(e.target.value)}
                      className="w-full px-3 py-2 text-[13px] bg-white border border-[#0071e3]/40 rounded-[12px] tabular-nums dark:bg-[#1c1c1e]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11.5px] font-medium text-[#0071e3] mb-1 dark:text-[#2997ff]">
                      Extra Seat / yr (€)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      dir="ltr"
                      value={pExtraSeatAnnualEur}
                      onChange={(e) => setPExtraSeatAnnualEur(e.target.value)}
                      className="w-full px-3 py-2 text-[13px] bg-white border border-[#0071e3]/40 rounded-[12px] tabular-nums dark:bg-[#1c1c1e]"
                    />
                  </div>
                </div>

                {/* Live Calculation Preview */}
                {(() => {
                  const inc = Math.max(1, Math.round(Number(pIncludedSeats) || 1));
                  const sampleSeats = inc + 2;
                  const sampleIrt =
                    Math.max(0, Math.round(Number(pMonthlyIrt) || 0)) +
                    2 * Math.max(0, Math.round(Number(pExtraSeatMonthlyIrt) || 0));
                  const sampleUsd =
                    Math.max(0, Math.round((Number(pMonthlyUsd) || 0) * 100)) +
                    2 * Math.max(0, Math.round((Number(pExtraSeatMonthlyUsd) || 0) * 100));
                  return (
                    <div className="pt-2.5 border-t border-[#d2d2d7]/60 text-[12px] text-[#424245] flex flex-wrap items-center justify-between gap-2 tabular-nums dark:border-[#38383a]/60 dark:text-[#d1d1d6]">
                      <span>
                        {isFa
                          ? `پیش‌نمایش برای تیم ${sampleSeats} نفره (ماهانه):`
                          : `Live preview for ${sampleSeats} seats (monthly):`}
                      </span>
                      <span className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {formatBillingAmount(sampleIrt, 'IRT', isFa)} ·{' '}
                        {formatBillingAmount(sampleUsd, 'USD', isFa)}
                      </span>
                    </div>
                  );
                })()}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[12.5px]">
                <label className="flex items-center gap-2 p-2.5 rounded-[12px] bg-[#f5f5f7]/70 cursor-pointer dark:bg-[#2c2c2e]/70">
                  <input
                    type="checkbox"
                    checked={pDesktopOnline}
                    onChange={(e) => setPDesktopOnline(e.target.checked)}
                    className="rounded"
                  />
                  <span>
                    {isFa
                      ? 'دسترسی آنلاین ابری دسکتاپ (پیش‌فرض کلود)'
                      : 'Desktop Online Cloud Mode (Cloud-default)'}
                  </span>
                </label>
                <label className="flex items-center gap-2 p-2.5 rounded-[12px] bg-[#f5f5f7]/70 cursor-pointer dark:bg-[#2c2c2e]/70">
                  <input
                    type="checkbox"
                    checked={pCloudSync}
                    onChange={(e) => setPCloudSync(e.target.checked)}
                    className="rounded"
                  />
                  <span>
                    {isFa ? 'انتقال دیتا بین کلود و محلی' : 'Cloud-to-Local Data Migration'}
                  </span>
                </label>
                <label className="flex items-center gap-2 p-2.5 rounded-[12px] bg-[#f5f5f7]/70 cursor-pointer dark:bg-[#2c2c2e]/70">
                  <input
                    type="checkbox"
                    checked={pStorefront}
                    onChange={(e) => setPStorefront(e.target.checked)}
                    className="rounded"
                  />
                  <span>
                    {isFa ? 'فروشگاه اینترنتی و سایت‌ساز' : 'Online Storefront & Website'}
                  </span>
                </label>
                <label className="flex items-center gap-2 p-2.5 rounded-[12px] bg-[#f5f5f7]/70 cursor-pointer dark:bg-[#2c2c2e]/70">
                  <input
                    type="checkbox"
                    checked={pIsFeatured}
                    onChange={(e) => setPIsFeatured(e.target.checked)}
                    className="rounded"
                  />
                  <span>{isFa ? 'نمایش به‌عنوان پلن پیشنهادی' : 'Highlight as Featured'}</span>
                </label>
                <label className="flex items-center gap-2 p-2.5 rounded-[12px] bg-[#f5f5f7]/70 cursor-pointer dark:bg-[#2c2c2e]/70">
                  <input
                    type="checkbox"
                    checked={pIsActive}
                    onChange={(e) => setPIsActive(e.target.checked)}
                    className="rounded"
                  />
                  <span>{isFa ? 'فعال و قابل خرید توسط کاربران' : 'Active & Purchasable'}</span>
                </label>
              </div>

              {/* Feature lists */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'لیست امکانات فارسی (هر خط یک مورد)' : 'Features (Persian, 1 per line)'}
                  </label>
                  <textarea
                    rows={4}
                    value={pFeaturesFaText}
                    onChange={(e) => setPFeaturesFaText(e.target.value)}
                    className="w-full px-3.5 py-2 text-[12.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'لیست امکانات انگلیسی (هر خط یک مورد)' : 'Features (English, 1 per line)'}
                  </label>
                  <textarea
                    rows={4}
                    dir="ltr"
                    value={pFeaturesEnText}
                    onChange={(e) => setPFeaturesEnText(e.target.value)}
                    className="w-full px-3.5 py-2 text-[12.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                <button
                  type="button"
                  onClick={() => setPlanModalOpen(false)}
                  className="px-4 py-2 text-[13px] font-medium text-[#424245] bg-[#f5f5f7] rounded-full dark:text-[#d1d1d6] dark:bg-[#2c2c2e]"
                >
                  {isFa ? 'انصراف' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={savingPlan}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
                >
                  {savingPlan && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isFa ? 'ذخیره پلن' : 'Save Plan'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
