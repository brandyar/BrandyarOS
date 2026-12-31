import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Globe,
  Loader2,
  Lock,
  ReceiptText,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  apiCompleteSandboxInvoicePayment,
  apiGetPublicInvoicePayDetails,
  apiInitiatePublicInvoiceCheckout,
  type InvoicePayProvider,
  type PublicInvoicePayDetails,
} from '../lib/api';
import { formatDate } from '../lib/format';
import type { CalendarSystem, CurrencyCode, Locale } from '../types/os';

interface PublicInvoicePayScreenProps {
  token: string;
  onExit: () => void;
}

function formatBilledAmount(
  amount: number,
  currency: CurrencyCode,
  locale: Locale,
): string {
  if (currency === 'IRT') {
    return locale === 'fa'
      ? `${Math.round(amount).toLocaleString('fa-IR')} تومان`
      : `${Math.round(amount).toLocaleString('en-US')} IRT`;
  }
  const symbols: Partial<Record<CurrencyCode, string>> = {
    USD: '$',
    EUR: '€',
    GBP: '£',
    AED: 'AED ',
    SAR: 'SAR ',
    TRY: '₺',
    CAD: 'C$',
    AUD: 'A$',
  };
  const sym = symbols[currency] ?? `${currency} `;
  return `${sym}${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ${currency}`;
}

export function PublicInvoicePayScreen({
  token,
  onExit,
}: PublicInvoicePayScreenProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<PublicInvoicePayDetails | null>(null);
  const [selectedProvider, setSelectedProvider] =
    useState<InvoicePayProvider>('stripe');
  const [paying, setPaying] = useState(false);
  const [sandboxSessionId, setSandboxSessionId] = useState<string | null>(null);
  const [submittingSandbox, setSubmittingSandbox] = useState<
    'success' | 'fail' | null
  >(null);

  const loadDetails = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const details = await apiGetPublicInvoicePayDetails(token);
      setData(details);
      const validIds = details.providers.map((p) => p.id);
      if (validIds.includes(details.provider)) {
        setSelectedProvider(details.provider);
      } else if (validIds.length > 0) {
        setSelectedProvider(validIds[0]);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load invoice payment link.',
      );
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadDetails();
  }, [loadDetails]);

  const locale: Locale =
    data?.workspace.locale === 'fa' ? 'fa' : 'en';
  const calendar: CalendarSystem =
    data?.workspace.calendar === 'jalali' ? 'jalali' : 'gregorian';
  const isFa = locale === 'fa';

  const handleStartPayment = async () => {
    if (!data || paying) return;
    setPaying(true);
    setError(null);
    try {
      const res = await apiInitiatePublicInvoiceCheckout(
        token,
        selectedProvider,
      );
      if (res.isLocalSandbox) {
        setSandboxSessionId(res.sessionId);
        return;
      }
      if (res.paymentUrl) {
        window.location.assign(res.paymentUrl);
        return;
      }
      setError(
        isFa
          ? 'آدرس پرداخت از درگاه دریافت نشد.'
          : 'No checkout redirect URL was returned by the payment gateway.',
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isFa
            ? 'شروع فرآیند پرداخت ناموفق بود.'
            : 'Unable to initiate payment checkout.',
      );
    } finally {
      setPaying(false);
    }
  };

  const handleSandboxOutcome = async (outcome: 'success' | 'fail') => {
    setSubmittingSandbox(outcome);
    setError(null);
    try {
      await apiCompleteSandboxInvoicePayment(token, outcome);
      setSandboxSessionId(null);
      await loadDetails();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isFa
            ? 'تکمیل پرداخت آزمایشی ناموفق بود.'
            : 'Unable to complete sandbox invoice payment.',
      );
    } finally {
      setSubmittingSandbox(null);
    }
  };

  return (
    <div
      dir={isFa ? 'rtl' : 'ltr'}
      className="min-h-screen bg-[#f5f5f7] text-[#1d1d1f] flex flex-col items-center justify-center p-4 sm:p-6 dark:bg-[#111113] dark:text-[#f5f5f7]"
    >
      <div className="w-full max-w-xl bg-white border border-[#d2d2d7]/70 rounded-[24px] shadow-sm overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/70">
        {/* Top Merchant Header */}
        <div className="px-6 py-5 border-b border-[#f0f0f5] flex items-center justify-between gap-4 bg-[#fbfbfd] dark:bg-[#161618]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#1d1d1f] text-white flex items-center justify-center shrink-0 dark:bg-[#f5f5f7] dark:text-[#1d1d1f]">
              <ReceiptText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#6e6e73] dark:text-[#a1a1a6]">
                {isFa ? 'درگاه پرداخت امن فاکتور' : 'Secure Invoice Checkout'}
              </div>
              <h1 className="font-display text-[17px] font-semibold truncate">
                {data?.workspace.legalName ||
                  (isFa ? data?.workspace.nameFa : data?.workspace.nameEn) ||
                  (isFa ? 'در حال بارگذاری...' : 'Loading...')}
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={onExit}
            className="text-[12px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] transition-colors shrink-0 dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
          >
            {isFa ? 'بستن' : 'Close'}
          </button>
        </div>

        <div className="p-6 sm:p-7 space-y-6">
          {loading && (
            <div className="py-12 flex items-center justify-center gap-2 text-[13.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
              <Loader2 className="w-5 h-5 animate-spin text-[#0071e3] dark:text-[#2997ff]" />
              <span>{isFa ? 'در حال دریافت جزئیات فاکتور...' : 'Loading invoice details...'}</span>
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-[14px] bg-rose-50 border border-rose-200 text-rose-800 text-[13px] flex items-start gap-2.5 dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {data && !loading && (
            <>
              {/* Paid Confirmation State */}
              {data.status === 'paid' ? (
                <div className="p-5 rounded-[18px] bg-emerald-50 border border-emerald-200 space-y-2 text-center dark:bg-emerald-500/15 dark:border-emerald-500/30">
                  <div className="w-11 h-11 rounded-full bg-emerald-600 text-white flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <h2 className="font-display text-[18px] font-semibold text-emerald-950 dark:text-emerald-300">
                    {isFa ? 'فاکتور با موفقیت تسویه شد' : 'Invoice Paid in Full'}
                  </h2>
                  <p className="text-[13px] text-emerald-900 dark:text-emerald-300">
                    {isFa
                      ? `فاکتور شماره ${data.invoice.number} تسویه شده و در دفتر کل ثبت گردیده است.`
                      : `Payment for invoice ${data.invoice.number} has been confirmed and reconciled.`}
                  </p>
                  {data.refId && (
                    <div className="text-[12px] font-mono text-emerald-800 pt-1 dark:text-emerald-300">
                      {isFa ? 'کد رهگیری:' : 'Reference:'} {data.refId}
                    </div>
                  )}
                </div>
              ) : null}

              {/* Invoice Summary Card */}
              <div className="rounded-[18px] bg-[#f5f5f7] p-5 space-y-3 text-[13px] dark:bg-[#2c2c2e]">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#d2d2d7]/70 dark:border-[#38383a]/70">
                  <div>
                    <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      {isFa ? 'شماره فاکتور' : 'Invoice Number'}
                    </div>
                    <div className="font-mono text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {data.invoice.number}
                    </div>
                  </div>
                  <div className="text-end tabular-nums">
                    <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      {isFa ? 'مبلغ قابل پرداخت' : 'Amount Due'}
                    </div>
                    <div className="font-display text-[22px] font-bold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {formatBilledAmount(
                        data.status === 'paid'
                          ? data.invoice.totalBilled
                          : data.invoice.remainingBilled,
                        data.invoice.currencyCode,
                        locale,
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-[12.5px]">
                  <div>
                    <span className="text-[#6e6e73] block dark:text-[#a1a1a6]">
                      {isFa ? 'خریدار' : 'Billed To'}
                    </span>
                    <span className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {data.invoice.customerName}
                    </span>
                    {data.invoice.customerTaxId && (
                      <span className="block font-mono text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        {data.invoice.customerTaxId}
                      </span>
                    )}
                  </div>
                  <div className="text-end tabular-nums">
                    <span className="text-[#6e6e73] block dark:text-[#a1a1a6]">
                      {isFa ? 'تاریخ سررسید' : 'Due Date'}
                    </span>
                    <span className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {data.invoice.dueDate
                        ? formatDate(data.invoice.dueDate, calendar, locale)
                        : formatDate(data.invoice.issuedAt, calendar, locale)}
                    </span>
                  </div>
                </div>

                <div className="pt-3 border-t border-[#d2d2d7]/70 space-y-1.5 text-[12.5px] tabular-nums dark:border-[#38383a]/70">
                  <div className="flex items-center justify-between text-[#424245] dark:text-[#d1d1d6]">
                    <span>{isFa ? 'جمع پایه' : 'Subtotal'}</span>
                    <span>
                      {formatBilledAmount(
                        data.invoice.subtotalBilled,
                        data.invoice.currencyCode,
                        locale,
                      )}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[#424245] dark:text-[#d1d1d6]">
                    <span>
                      {isFa
                        ? `مالیات (${data.invoice.taxRatePercent}%)`
                        : `Tax / VAT (${data.invoice.taxRatePercent}%)`}
                    </span>
                    <span>
                      {formatBilledAmount(
                        data.invoice.taxBilled,
                        data.invoice.currencyCode,
                        locale,
                      )}
                    </span>
                  </div>
                  {data.invoice.paidBilled > 0 && data.status !== 'paid' && (
                    <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400">
                      <span>{isFa ? 'پرداخت‌شده تاکنون' : 'Paid to Date'}</span>
                      <span>
                        -
                        {formatBilledAmount(
                          data.invoice.paidBilled,
                          data.invoice.currencyCode,
                          locale,
                        )}
                      </span>
                    </div>
                  )}
                </div>

                {(data.invoice.taxLegalNoteEn || data.invoice.taxLegalNoteFa) && (
                  <div className="p-3 rounded-[12px] bg-white border border-[#d2d2d7]/60 text-[12px] text-[#424245] dark:bg-[#1c1c1e] dark:border-[#38383a]/60 dark:text-[#d1d1d6]">
                    {isFa
                      ? data.invoice.taxLegalNoteFa || data.invoice.taxLegalNoteEn
                      : data.invoice.taxLegalNoteEn || data.invoice.taxLegalNoteFa}
                  </div>
                )}
              </div>

              {/* Payment Method & Action Section */}
              {data.status !== 'paid' && !sandboxSessionId && (
                data.providers.length === 0 ? (
                  <div className="p-4 rounded-[14px] bg-amber-50 border border-amber-200 text-[13px] text-amber-950 dark:bg-amber-500/15 dark:border-amber-500/30 dark:text-amber-200">
                    {isFa
                      ? 'در حال حاضر هیچ درگاه پرداخت آنلاینی برای این کسب‌وکار فعال نیست. لطفاً برای تسویه مستقیم با فروشنده تماس بگیرید.'
                      : 'No online payment gateway is currently enabled for this business. Please contact the seller to arrange payment.'}
                  </div>
                ) : (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="block text-[12.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {isFa ? 'روش پرداخت آنلاین' : 'Select Payment Method'}
                    </label>
                    <div className={`grid grid-cols-1 gap-2.5 ${data.providers.length > 1 ? 'sm:grid-cols-2' : ''}`}>
                      {data.providers.map((p) => {
                        const active = selectedProvider === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setSelectedProvider(p.id)}
                            className={`p-3.5 rounded-[14px] border text-start transition-colors flex items-center gap-3 ${
                              active
                                ? 'border-[#0071e3] bg-[#0071e3]/5'
                                : 'border-[#d2d2d7] bg-white hover:border-[#86868b] dark:border-[#38383a] dark:bg-[#1c1c1e] dark:hover:border-[#636366]'
                            }`}
                          >
                            {p.id === 'stripe' ? (
                              <CreditCard
                                className={`w-4 h-4 shrink-0 ${
                                  active ? 'text-[#0071e3] dark:text-[#2997ff]' : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                                }`}
                              />
                            ) : (
                              <Globe
                                className={`w-4 h-4 shrink-0 ${
                                  active ? 'text-[#0071e3] dark:text-[#2997ff]' : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                                }`}
                              />
                            )}
                            <div className="min-w-0">
                              <div className="text-[13px] font-semibold text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                                {isFa ? p.labelFa : p.labelEn}
                              </div>
                              {p.sandbox && (
                                <div className="text-[11px] text-amber-700 dark:text-amber-400">
                                  {isFa ? 'حالت آزمایشی' : 'Sandbox Mode'}
                                </div>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={paying}
                    onClick={() => void handleStartPayment()}
                    className="w-full py-3.5 px-5 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white text-[14px] font-medium inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 tabular-nums"
                  >
                    {paying ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Lock className="w-4 h-4" />
                    )}
                    <span>
                      {isFa
                        ? `پرداخت ${formatBilledAmount(
                            data.invoice.remainingBilled,
                            data.invoice.currencyCode,
                            locale,
                          )}`
                        : `Pay ${formatBilledAmount(
                            data.invoice.remainingBilled,
                            data.invoice.currencyCode,
                            locale,
                          )} Now`}
                    </span>
                  </button>
                </div>
                )
              )}

              {/* Local Sandbox Settlement Simulation Panel */}
              {data.status !== 'paid' && sandboxSessionId && (
                <div className="p-5 rounded-[18px] bg-amber-50/70 border border-amber-200 space-y-4 dark:bg-amber-500/15 dark:border-amber-500/30">
                  <div className="flex items-start gap-2.5 text-[12.5px] text-amber-950 dark:text-amber-300">
                    <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5 dark:text-amber-400" />
                    <div>
                      <div className="font-semibold">
                        {isFa
                          ? 'شبیه‌ساز تسویه فاکتور (Sandbox)'
                          : 'Invoice Sandbox Settlement Simulator'}
                      </div>
                      <p className="text-amber-900 mt-0.5 leading-relaxed dark:text-amber-300">
                        {isFa
                          ? 'درگاه در حالت آزمایشی قرار دارد. تأیید این پرداخت به‌طور خودکار فاکتور را تسویه کرده و سند حسابداری + کارمزد درگاه (۵۴۵۰) را ثبت می‌کند.'
                          : 'Gateway is in Sandbox mode. Approving marks the invoice Paid, credits your workspace Treasury account, and posts balanced Fee/FX journal entries.'}
                      </p>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={submittingSandbox !== null}
                      onClick={() => void handleSandboxOutcome('success')}
                      className="w-full py-3 px-4 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white text-[13.5px] font-medium inline-flex items-center justify-center gap-2 disabled:opacity-60"
                    >
                      {submittingSandbox === 'success' ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4" />
                      )}
                      <span>
                        {isFa
                          ? 'تأیید و تسویه موفق فاکتور (آزمایشی)'
                          : 'Approve Test Invoice Payment'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={submittingSandbox !== null}
                      onClick={() => void handleSandboxOutcome('fail')}
                      className="w-full py-2.5 px-4 rounded-full bg-white text-[#424245] border border-[#d2d2d7] text-[13px] font-medium inline-flex items-center justify-center gap-2 hover:border-[#86868b] disabled:opacity-60 dark:bg-[#1c1c1e] dark:text-[#d1d1d6] dark:border-[#38383a] dark:hover:border-[#636366]"
                    >
                      {submittingSandbox === 'fail' ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <XCircle className="w-4 h-4" />
                      )}
                      <span>
                        {isFa ? 'انصراف / پرداخت ناموفق' : 'Cancel / Simulate Failure'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-2 border-t border-[#f0f0f5] flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  {isFa
                    ? 'تطبیق خودکار با سیستم مالی برندیار'
                    : 'Encrypted & automatically reconciled'}
                </span>
                {data.workspace.taxId && (
                  <span className="font-mono">Tax ID: {data.workspace.taxId}</span>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
