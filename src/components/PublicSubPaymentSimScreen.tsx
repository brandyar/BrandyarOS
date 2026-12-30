import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Loader2,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  apiCompleteSandboxSubscriptionPayment,
  apiInspectSandboxSubscriptionPayment,
  type BillingCurrency,
  type CheckoutMode,
  type PlatformPaymentProvider,
} from '../lib/api';

interface Props {
  paymentId: string;
  onDone: (result: 'paid' | 'failed', planCode?: string) => void;
}

function formatAmount(amountMinor: number, currency: BillingCurrency): string {
  if (currency === 'IRT') {
    return `${amountMinor.toLocaleString('fa-IR')} تومان`;
  }
  const major = amountMinor / 100;
  const sym =
    currency === 'EUR'
      ? '€'
      : currency === 'GBP'
        ? '£'
        : currency === 'AED'
          ? 'AED '
          : '$';
  return `${sym}${major.toFixed(2)} ${currency === 'AED' ? '' : currency}`.trim();
}

export function PublicSubPaymentSimScreen({ paymentId, onDone }: Props) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<'success' | 'fail' | null>(null);
  const [info, setInfo] = useState<{
    id: string;
    planCode: string;
    planNameFa: string;
    planNameEn: string;
    billingCycle: string;
    seatCount?: number;
    checkoutMode?: CheckoutMode;
    provider: PlatformPaymentProvider;
    currency: BillingCurrency;
    amountMinor: number;
    status: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    apiInspectSandboxSubscriptionPayment(paymentId)
      .then((res) => {
        if (!active) return;
        setInfo(res);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Sandbox transaction not found or expired.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [paymentId]);

  const handleAction = async (outcome: 'success' | 'fail') => {
    setSubmitting(outcome);
    setError(null);
    try {
      const res = await apiCompleteSandboxSubscriptionPayment(
        paymentId,
        outcome,
      );
      onDone(res.status, res.planCode);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to complete sandbox transaction.',
      );
      setSubmitting(null);
    }
  };

  const isIr = info?.currency === 'IRT' || info?.provider === 'zibal';

  return (
    <div
      dir={isIr ? 'rtl' : 'ltr'}
      className="min-h-screen bg-[#f5f5f7] flex items-center justify-center p-4 dark:bg-[#111113]"
    >
      <div className="w-full max-w-md bg-white border border-[#d2d2d7]/70 rounded-[24px] p-7 shadow-sm space-y-6 dark:bg-[#1c1c1e] dark:border-[#38383a]/70">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#1d1d1f] text-white flex items-center justify-center shrink-0 dark:bg-[#f5f5f7] dark:text-[#1d1d1f]">
            <CreditCard className="w-5 h-5" />
          </div>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
              {isIr ? 'شبیه‌ساز درگاه آزمایشی (Sandbox)' : 'Sandbox Checkout Simulator'}
            </div>
            <h1 className="text-[18px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {info
                ? info.provider === 'zibal'
                  ? 'درگاه پرداخت زیبال (تست)'
                  : info.provider === 'stripe'
                    ? 'Stripe Checkout (Test Mode)'
                    : 'PayPal Checkout (Sandbox)'
                : isIr
                  ? 'درگاه پرداخت اشتراک'
                  : 'Subscription Checkout'}
            </h1>
          </div>
        </div>

        {loading && (
          <div className="py-10 flex items-center justify-center text-[#6e6e73] dark:text-[#a1a1a6]">
            <Loader2 className="w-6 h-6 animate-spin text-[#0071e3] dark:text-[#2997ff]" />
          </div>
        )}

        {error && (
          <div className="p-3.5 rounded-[14px] bg-rose-50 border border-rose-200 text-rose-800 text-[13px] flex items-start gap-2 dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {info && !loading && (
          <>
            <div className="p-4 rounded-[16px] bg-[#f5f5f7] space-y-2.5 text-[13px] dark:bg-[#2c2c2e]">
              <div className="flex items-center justify-between">
                <span className="text-[#6e6e73] dark:text-[#a1a1a6]">
                  {isIr ? 'پلن انتخابی:' : 'Selected Plan:'}
                </span>
                <span className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {isIr ? info.planNameFa : info.planNameEn}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#6e6e73] dark:text-[#a1a1a6]">
                  {isIr ? 'تعداد کاربران فعال (صندلی):' : 'Active Seats:'}
                </span>
                <span className="font-medium text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                  {info.seatCount ?? 3} {isIr ? 'کاربر' : 'seats'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#6e6e73] dark:text-[#a1a1a6]">
                  {isIr ? 'دوره / نوع پرداخت:' : 'Cycle / Type:'}
                </span>
                <span className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {info.checkoutMode === 'add_seats'
                    ? isIr
                      ? 'افزایش ظرفیت کاربر (روزشمار)'
                      : 'Mid-cycle seat top-up (prorated)'
                    : info.checkoutMode === 'maintenance_renewal'
                      ? isIr
                        ? 'تمدید اختیاری آپدیت و پشتیبانی (۱ ساله)'
                        : 'Annual updates & support renewal'
                      : info.billingCycle === 'one_time'
                        ? isIr
                          ? 'یک‌بار پرداخت (لایسنس دائمی + ۱ سال آپدیت)'
                          : 'One-time (Perpetual + 1yr updates)'
                        : info.billingCycle === 'annual'
                          ? isIr
                            ? 'سالانه'
                            : 'Annual'
                          : isIr
                            ? 'ماهانه'
                            : 'Monthly'}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-[#d2d2d7]/70 dark:border-[#38383a]/70">
                <span className="text-[#6e6e73] dark:text-[#a1a1a6]">
                  {isIr ? 'مبلغ قابل پرداخت:' : 'Amount Due:'}
                </span>
                <span className="text-[17px] font-bold text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                  {formatAmount(info.amountMinor, info.currency)}
                </span>
              </div>
            </div>

            <div className="flex items-start gap-2 text-[12px] text-[#6e6e73] leading-relaxed dark:text-[#a1a1a6]">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5 dark:text-emerald-400" />
              <span>
                {isIr
                  ? 'این صفحه صرفاً برای تست درگاه در حالت Sandbox نمایش داده شده و هیچ مبلغ واقعی از حساب شما کسر نمی‌شود.'
                  : 'This checkout runs in Sandbox test mode. No real charge will be processed.'}
              </span>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={submitting !== null}
                onClick={() => void handleAction('success')}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-full bg-[#0071e3] text-white text-[13.5px] font-medium hover:bg-[#0077ed] disabled:opacity-60"
              >
                {submitting === 'success' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>
                  {isIr
                    ? 'تأیید و تکمیل پرداخت موفق (آزمایشی)'
                    : 'Approve Test Payment'}
                </span>
              </button>

              <button
                type="button"
                disabled={submitting !== null}
                onClick={() => void handleAction('fail')}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-full bg-white text-[#424245] border border-[#d2d2d7] text-[13px] font-medium hover:border-[#86868b] disabled:opacity-60 dark:bg-[#1c1c1e] dark:text-[#d1d1d6] dark:border-[#38383a] dark:hover:border-[#636366]"
              >
                {submitting === 'fail' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <XCircle className="w-4 h-4" />
                )}
                <span>
                  {isIr ? 'انصراف / شبیه‌سازی پرداخت ناموفق' : 'Cancel / Simulate Failure'}
                </span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
