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
  apiCompletePublicSandboxPayment,
  apiGetPublicSandboxPayment,
} from '../lib/api';
import { formatMoney, pickText } from '../lib/format';
import { DEFAULT_PLATFORM_LANGUAGES, getLocaleDirection, t } from '../lib/i18n';
import type { CurrencyCode, Locale, PaymentGatewayProvider } from '../types/os';

interface PublicSandboxPaymentScreenProps {
  transactionId: string;
  onPaymentComplete: (opts: {
    status: 'paid' | 'cancelled';
    portalToken?: string;
    storeSlug: string;
  }) => void;
  onExit: () => void;
}

export function PublicSandboxPaymentScreen({
  transactionId,
  onPaymentComplete,
  onExit,
}: PublicSandboxPaymentScreenProps) {
  const [locale, setLocale] = useState<Locale>('fa');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tx, setTx] = useState<{
    id: string;
    provider: PaymentGatewayProvider;
    status: string;
    amountUsd: number;
    currency: CurrencyCode;
    orderNumber: string;
    storeSlug: string;
    brandName: { fa: string; en: string };
    accentColor: string;
    portalToken?: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    apiGetPublicSandboxPayment(transactionId)
      .then((data) => {
        if (!active) return;
        setTx(data);
        setLocale(data.currency === 'IRT' ? 'fa' : 'en');
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Payment session not found.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [transactionId]);

  useEffect(() => {
    document.documentElement.dir = getLocaleDirection(locale);
    document.documentElement.lang = locale;
  }, [locale]);

  const handleAction = async (action: 'approve' | 'cancel') => {
    if (!tx) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiCompletePublicSandboxPayment(tx.id, action);
      onPaymentComplete({
        status: res.status,
        portalToken: res.portalToken,
        storeSlug: res.storeSlug,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process sandbox payment.');
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f5f5f7] flex items-center justify-center p-6 dark:bg-[#111113]">
        <Loader2 className="w-6 h-6 animate-spin text-[#0071e3] dark:text-[#2997ff]" />
      </div>
    );
  }

  if (error || !tx) {
    return (
      <div
        dir={locale === 'fa' ? 'rtl' : 'ltr'}
        className="min-h-screen bg-[#f5f5f7] flex items-center justify-center p-6 dark:bg-[#111113]"
      >
        <div className="max-w-md w-full bg-white rounded-[24px] border border-[#e5e5ea] p-8 text-center space-y-4 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
          <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
          <p className="text-[14px] text-[#1d1d1f] font-medium dark:text-[#f5f5f7]">{error}</p>
          <button
            type="button"
            onClick={onExit}
            className="h-10 px-5 rounded-full bg-[#1d1d1f] text-white text-[13px] font-medium dark:bg-[#f5f5f7] dark:text-[#1d1d1f]"
          >
            {t(locale, 'back')}
          </button>
        </div>
      </div>
    );
  }

  const providerTitle =
    tx.provider === 'zarinpal'
      ? locale === 'fa'
        ? 'زرین‌پال (Sandbox)'
        : 'Zarinpal (Sandbox)'
      : tx.provider === 'zibal'
        ? locale === 'fa'
          ? 'زیبال (Sandbox)'
          : 'Zibal (Sandbox)'
        : 'Stripe Checkout (Test Mode)';

  return (
    <div
      dir={locale === 'fa' ? 'rtl' : 'ltr'}
      className="min-h-screen bg-[#f5f5f7] flex items-center justify-center p-4 sm:p-6 dark:bg-[#111113]"
    >
      <div className="max-w-md w-full bg-white rounded-[24px] border border-[#e5e5ea] shadow-sm overflow-hidden dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
        <div
          className="px-6 py-5 text-white flex items-center justify-between gap-3"
          style={{ backgroundColor: tx.accentColor || '#0071e3' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <CreditCard className="w-5 h-5 shrink-0" />
            <div className="min-w-0">
              <div className="text-[15px] font-semibold truncate">
                {pickText(tx.brandName, locale)}
              </div>
              <div className="text-[11px] text-white/80">{providerTitle}</div>
            </div>
          </div>
          <select
            value={locale}
            onChange={(e) => setLocale(e.target.value as Locale)}
            aria-label={t(locale, 'languageLabel')}
            className="h-7 px-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-[11px] font-medium shrink-0 cursor-pointer focus:outline-none"
          >
            {DEFAULT_PLATFORM_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code} className="bg-[#1c1c1e] text-white">
                {lang.nameNative}
              </option>
            ))}
          </select>
        </div>

        <div className="p-6 space-y-5">
          <div>
            <h1 className="text-[17px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {t(locale, 'storeSandboxPayTitle')}
            </h1>
            <p className="text-[12px] text-[#6e6e73] mt-1 leading-relaxed dark:text-[#a1a1a6]">
              {t(locale, 'storeSandboxPayDesc')}
            </p>
          </div>

          <div className="rounded-[16px] bg-[#f5f5f7] border border-[#e5e5ea] p-4 space-y-2.5 text-[13px] dark:bg-[#2c2c2e] dark:border-[#2c2c2e]">
            <div className="flex items-center justify-between">
              <span className="text-[#6e6e73] dark:text-[#a1a1a6]">{t(locale, 'storeOrderNumberLabel')}</span>
              <span className="font-mono font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">{tx.orderNumber}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#6e6e73] dark:text-[#a1a1a6]">{t(locale, 'storeGrandTotalRow')}</span>
              <span className="text-[16px] font-semibold tabular-nums text-[#1d1d1f] dark:text-[#f5f5f7]">
                {formatMoney(tx.amountUsd, tx.currency, locale)}
              </span>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-[12px] bg-rose-50 border border-rose-200 text-rose-700 text-[12px] dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-400">
              {error}
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleAction('approve')}
              className="w-full h-11 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] font-medium inline-flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              <span>{t(locale, 'storeSandboxApproveBtn')}</span>
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => handleAction('cancel')}
              className="w-full h-10 rounded-full border border-[#d2d2d7] hover:bg-[#f5f5f7] text-[#1d1d1f] text-[13px] font-medium inline-flex items-center justify-center gap-2 disabled:opacity-50 transition-colors dark:border-[#38383a] dark:hover:bg-[#2c2c2e] dark:text-[#f5f5f7]"
            >
              <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              <span>{t(locale, 'storeSandboxCancelBtn')}</span>
            </button>
          </div>

          <div className="flex items-center justify-center gap-1.5 text-[11px] text-[#86868b] pt-1 dark:text-[#8e8e93]">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Sandbox Mode · Automatic Invoice & Double-Entry Settlement</span>
          </div>
        </div>
      </div>
    </div>
  );
}
