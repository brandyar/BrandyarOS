import { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileCode2,
  Link2,
  Mail,
  Printer,
  QrCode,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  apiCreateInvoicePaymentLink,
  apiDownloadPeppolXml,
  apiDownloadZatcaXml,
  apiGetZatcaEInvoice,
  apiSendInvoiceEmail,
  type ZatcaEInvoiceResponse,
} from '../../lib/api';
import { getCountryProfile } from '../../lib/countries';
import {
  formatDate,
  formatMoneyAtRate,
  formatNumber,
  pickText,
} from '../../lib/format';
import { t, tPaymentMethod } from '../../lib/i18n';
import {
  getTaxTreatmentLabel,
  getTaxTreatmentLegalNote,
} from '../../lib/internationalTax';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type { CurrencyCode, FinanceQuote, Invoice } from '../../types/os';

interface InvoicePrintModalProps {
  invoice?: Invoice | null;
  quote?: FinanceQuote | null;
  onClose: () => void;
}

interface PrintableLine {
  description: string;
  quantity: number;
  unitPriceUsd: number;
  totalUsd: number;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function InvoicePrintModal({
  invoice,
  quote,
  onClose,
}: InvoicePrintModalProps) {
  const { state, authToken } = useWorkspace();
  const cfg = state.config;
  const { locale, calendar, currency } = cfg;
  const isFa = locale === 'fa';

  const [downloadingPeppol, setDownloadingPeppol] = useState(false);
  const [loadingZatca, setLoadingZatca] = useState(false);
  const [zatcaData, setZatcaData] = useState<ZatcaEInvoiceResponse | null>(null);
  const [zatcaOpen, setZatcaOpen] = useState(false);
  const [copiedTlv, setCopiedTlv] = useState(false);
  const [creatingPayLink, setCreatingPayLink] = useState(false);
  const [copiedPayLink, setCopiedPayLink] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailSentStatus, setEmailSentStatus] = useState<string | null>(null);
  const [eInvoiceError, setEInvoiceError] = useState<string | null>(null);

  if (!invoice && !quote) return null;

  const isQuote = Boolean(quote && !invoice);
  const partyId = invoice ? invoice.partyId : quote!.partyId;
  const party = state.parties.find((p) => p.id === partyId);

  const billedCurrency: CurrencyCode = invoice?.currencyCode ?? currency;
  const lockedFxRate = invoice?.fxRateAtIssue;
  const fmtBilled = (usd: number) =>
    formatMoneyAtRate(usd, billedCurrency, locale, lockedFxRate);

  const lines: PrintableLine[] = (() => {
    if (quote && isQuote) {
      return quote.lines.map((l) => ({
        description: l.description,
        quantity: l.quantity,
        unitPriceUsd: l.unitPriceUsd,
        totalUsd: Number((l.quantity * l.unitPriceUsd).toFixed(2)),
      }));
    }
    if (invoice) {
      if (invoice.lines && invoice.lines.length > 0) {
        return invoice.lines.map((l) => ({
          description: l.description,
          quantity: l.quantity,
          unitPriceUsd: l.unitPriceUsd,
          totalUsd: Number((l.quantity * l.unitPriceUsd).toFixed(2)),
        }));
      }
      if (invoice.quoteId) {
        const srcQuote = state.quotes.find((q) => q.id === invoice.quoteId);
        if (srcQuote) {
          return srcQuote.lines.map((l) => ({
            description: l.description,
            quantity: l.quantity,
            unitPriceUsd: l.unitPriceUsd,
            totalUsd: Number((l.quantity * l.unitPriceUsd).toFixed(2)),
          }));
        }
      }
      if (invoice.orderId) {
        const srcOrder = state.orders.find((o) => o.id === invoice.orderId);
        if (srcOrder) {
          return srcOrder.lines.map((l) => {
            const cat = l.itemId
              ? state.catalog.find((c) => c.id === l.itemId)
              : undefined;
            return {
              description:
                l.description ||
                (cat ? pickText(cat.name, locale) : l.itemId || (isFa ? 'ردیف فروش' : 'Sales Item')),
              quantity: l.quantity,
              unitPriceUsd: l.unitPriceUsd,
              totalUsd: Number((l.quantity * l.unitPriceUsd).toFixed(2)),
            };
          });
        }
      }
      if (invoice.projectId) {
        const billedTime = state.timeEntries.filter(
          (te) => te.invoiceId === invoice.id,
        );
        if (billedTime.length > 0) {
          return billedTime.map((te) => {
            const hours = Number((te.durationMinutes / 60).toFixed(2));
            return {
              description: te.description,
              quantity: hours,
              unitPriceUsd: te.hourlyRateUsd,
              totalUsd: Number((hours * te.hourlyRateUsd).toFixed(2)),
            };
          });
        }
      }
      return [
        {
          description: `${t(locale, 'invoiceNumber')} ${invoice.number}`,
          quantity: 1,
          unitPriceUsd: invoice.subtotalUsd,
          totalUsd: invoice.subtotalUsd,
        },
      ];
    }
    return [];
  })();

  const docNumber = invoice ? invoice.number : quote!.number;
  const issuedAt = invoice ? invoice.issuedAt : quote!.createdAt;
  const secondaryDate = invoice ? invoice.dueDate : quote!.validUntil;
  const subtotalUsd = invoice ? invoice.subtotalUsd : quote!.subtotalUsd;
  const taxRate = invoice ? invoice.taxRate : quote!.taxRate;
  const taxUsd = invoice ? invoice.taxUsd : quote!.taxUsd;
  const totalUsd = invoice ? invoice.totalUsd : quote!.totalUsd;
  const creditedUsd = invoice ? (invoice.creditedUsd ?? 0) : 0;
  const paidUsd = invoice ? invoice.paidUsd : 0;
  const remainingUsd = Math.max(
    0,
    Number((totalUsd - creditedUsd - paidUsd).toFixed(2)),
  );

  const taxTreatment = invoice?.taxTreatment ?? quote?.taxTreatment ?? 'standard';
  const taxLegalNote = getTaxTreatmentLegalNote(
    taxTreatment,
    invoice?.taxExemptNote ?? quote?.taxExemptNote,
    locale,
  );
  const customerTaxId =
    invoice?.customerTaxId ?? quote?.customerTaxId ?? party?.taxId;
  const customerCountryCode =
    invoice?.customerCountryCode ??
    quote?.customerCountryCode ??
    party?.taxCountryCode;

  const supplierProfile = getCountryProfile(cfg.countryCode);
  const customerProfile = customerCountryCode
    ? getCountryProfile(customerCountryCode)
    : null;
  const supplierLegalName =
    cfg.businessLegalName?.trim() || pickText(cfg.name, locale);
  const supplierTaxIdLabel = isFa
    ? supplierProfile.taxIdLabelFa
    : supplierProfile.taxIdLabelEn;
  const customerTaxIdLabel = customerProfile
    ? isFa
      ? customerProfile.taxIdLabelFa
      : customerProfile.taxIdLabelEn
    : isFa
      ? 'شناسه مالیاتی / VAT'
      : 'Tax / VAT ID';
  const taxLabelText =
    (cfg.taxLabel ? pickText(cfg.taxLabel, locale) : '') || t(locale, 'tax');

  const handleDownloadPeppol = async () => {
    if (!invoice || !authToken || downloadingPeppol) return;
    setDownloadingPeppol(true);
    setEInvoiceError(null);
    try {
      const { blob, filename } = await apiDownloadPeppolXml(
        authToken,
        invoice.id,
      );
      triggerBlobDownload(blob, filename || `peppol-${invoice.number}.xml`);
    } catch (err) {
      setEInvoiceError(
        err instanceof Error
          ? err.message
          : isFa
            ? 'خروجی Peppol XML ناموفق بود.'
            : 'Peppol XML export failed.',
      );
    } finally {
      setDownloadingPeppol(false);
    }
  };

  const handleToggleZatca = async () => {
    if (!invoice || !authToken) return;
    if (zatcaOpen && zatcaData) {
      setZatcaOpen(false);
      return;
    }
    setZatcaOpen(true);
    if (zatcaData) return;
    setLoadingZatca(true);
    setEInvoiceError(null);
    try {
      const data = await apiGetZatcaEInvoice(authToken, invoice.id);
      setZatcaData(data);
    } catch (err) {
      setEInvoiceError(
        err instanceof Error
          ? err.message
          : isFa
            ? 'تولید ZATCA TLV ناموفق بود.'
            : 'ZATCA TLV generation failed.',
      );
    } finally {
      setLoadingZatca(false);
    }
  };

  const handleDownloadZatcaXml = async () => {
    if (!invoice || !authToken) return;
    setEInvoiceError(null);
    try {
      const { blob, filename } = await apiDownloadZatcaXml(
        authToken,
        invoice.id,
      );
      triggerBlobDownload(blob, filename || `zatca-${invoice.number}.xml`);
    } catch (err) {
      setEInvoiceError(
        err instanceof Error
          ? err.message
          : isFa
            ? 'دانلود فایل ZATCA XML ناموفق بود.'
            : 'ZATCA XML download failed.',
      );
    }
  };

  const handleCopyTlv = async () => {
    if (!zatcaData?.tlvBase64) return;
    try {
      await navigator.clipboard.writeText(zatcaData.tlvBase64);
      setCopiedTlv(true);
      window.setTimeout(() => setCopiedTlv(false), 1800);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  const handleCopyPayLink = async () => {
    if (!invoice || !authToken) return;
    setCreatingPayLink(true);
    setEInvoiceError(null);
    try {
      const link = await apiCreateInvoicePaymentLink(authToken, invoice.id, 'stripe');
      const fullUrl =
        link.payUrl.startsWith('http://') || link.payUrl.startsWith('https://')
          ? link.payUrl
          : `${window.location.origin}/?payInvoice=${encodeURIComponent(link.token)}`;
      await navigator.clipboard.writeText(fullUrl).catch(() => {});
      setCopiedPayLink(true);
      window.setTimeout(() => setCopiedPayLink(false), 2400);
    } catch (err) {
      setEInvoiceError(
        err instanceof Error
          ? err.message
          : isFa
            ? 'ساخت لینک پرداخت فاکتور ناموفق بود.'
            : 'Unable to create invoice payment link.',
      );
    } finally {
      setCreatingPayLink(false);
    }
  };

  const handleSendEmail = async () => {
    if (!invoice || !authToken || sendingEmail) return;
    setSendingEmail(true);
    setEInvoiceError(null);
    setEmailSentStatus(null);
    try {
      const res = await apiSendInvoiceEmail(authToken, invoice.id);
      if (res.delivered) {
        setEmailSentStatus(
          isFa
            ? `فاکتور به ${res.toEmail} ارسال شد.`
            : `Invoice emailed to ${res.toEmail}.`,
        );
      } else if (res.skipped) {
        setEInvoiceError(
          isFa
            ? 'سرویس ایمیل پلتفرم فعال نیست؛ ابتدا آن را در بخش پلتفرم تنظیم کنید.'
            : 'Transactional email provider is not enabled yet.',
        );
      } else {
        setEInvoiceError(
          res.error ||
            (isFa ? 'ارسال ایمیل با خطا مواجه شد.' : 'Unable to deliver invoice email.'),
        );
      }
    } catch (err) {
      setEInvoiceError(
        err instanceof Error
          ? err.message
          : isFa
            ? 'ارسال ایمیل فاکتور ناموفق بود.'
            : 'Failed to send invoice email.',
      );
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-start justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-3xl my-6 space-y-3">
        {/* Action Bar (hidden when printing) */}
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="text-[13px] font-medium text-white font-mono">
            {docNumber}
            {invoice && (
              <span className="ms-2 text-white/75 text-[12px]">
                · {billedCurrency}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {invoice && authToken && (
              <>
                <button
                  type="button"
                  onClick={handleDownloadPeppol}
                  disabled={downloadingPeppol}
                  className="px-3.5 py-2 text-[12.5px] font-medium text-[#1d1d1f] bg-white hover:bg-[#f5f5f7] rounded-full inline-flex items-center gap-1.5 shadow-sm transition-colors disabled:opacity-60 whitespace-nowrap"
                >
                  <FileCode2 className="w-3.5 h-3.5 text-[#0071e3]" />
                  {downloadingPeppol
                    ? isFa
                      ? 'در حال تولید...'
                      : 'Exporting...'
                    : 'Peppol XML'}
                </button>
                <button
                  type="button"
                  onClick={handleToggleZatca}
                  className={`px-3.5 py-2 text-[12.5px] font-medium rounded-full inline-flex items-center gap-1.5 shadow-sm transition-colors whitespace-nowrap ${
                    zatcaOpen
                      ? 'bg-[#1d1d1f] text-white'
                      : 'text-[#1d1d1f] bg-white hover:bg-[#f5f5f7]'
                  }`}
                >
                  <QrCode className="w-3.5 h-3.5" />
                  ZATCA TLV
                </button>
                {invoice.status !== 'paid' && invoice.status !== 'credited' && (
                  <button
                    type="button"
                    disabled={creatingPayLink}
                    onClick={() => void handleCopyPayLink()}
                    className="px-3.5 py-2 text-[12.5px] font-medium text-[#1d1d1f] bg-white hover:bg-[#f5f5f7] rounded-full inline-flex items-center gap-1.5 shadow-sm transition-colors disabled:opacity-60 whitespace-nowrap"
                  >
                    {copiedPayLink ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Link2 className="w-3.5 h-3.5 text-[#0071e3]" />
                    )}
                    {copiedPayLink
                      ? isFa
                        ? 'لینک کپی شد!'
                        : 'Link Copied!'
                      : isFa
                        ? 'لینک پرداخت آنلاین'
                        : 'Copy Pay Link'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={sendingEmail}
                  onClick={() => void handleSendEmail()}
                  className="px-3.5 py-2 text-[12.5px] font-medium text-[#1d1d1f] bg-white hover:bg-[#f5f5f7] rounded-full inline-flex items-center gap-1.5 shadow-sm transition-colors disabled:opacity-60 whitespace-nowrap"
                >
                  <Mail className="w-3.5 h-3.5 text-[#0071e3]" />
                  {sendingEmail
                    ? isFa
                      ? 'در حال ارسال...'
                      : 'Sending...'
                    : isFa
                      ? 'ارسال ایمیل به مشتری'
                      : 'Email Customer'}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1.5 shadow-sm transition-colors whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              {t(locale, 'finPrintActionBtn')}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-white text-[#1d1d1f] hover:bg-[#f5f5f7] flex items-center justify-center shadow-sm transition-colors"
              aria-label={t(locale, 'close')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {emailSentStatus && (
          <div className="print:hidden rounded-[14px] bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-[12.5px] text-emerald-800">
            {emailSentStatus}
          </div>
        )}

        {/* E-Invoice Error Banner (hidden on print) */}
        {eInvoiceError && (
          <div className="print:hidden rounded-[14px] bg-rose-50 border border-rose-200 px-4 py-2.5 text-[12.5px] text-rose-700">
            {eInvoiceError}
          </div>
        )}

        {/* ZATCA Compliance Panel (hidden on print) */}
        {zatcaOpen && invoice && (
          <div className="print:hidden bg-white rounded-[18px] border border-[#d2d2d7]/70 shadow-lg p-5 space-y-3 text-[#1d1d1f]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[13.5px] font-semibold">
                  {isFa
                    ? 'خروجی الکترونیکی ZATCA (فاز ۱ و ۲ — TLV Base64 + UBL XML)'
                    : 'ZATCA E-Invoicing (Phase 1/2 — TLV Base64 & UBL XML)'}
                </div>
                <div className="text-[12px] text-[#6e6e73]">
                  {isFa
                    ? 'کد QR با استاندارد TLV (تگ‌های ۱ تا ۵) آماده استفاده در فاکتور عربستان و GCC.'
                    : 'Binary Tag-Length-Value (Tags 1–5) Base64 QR payload & UBL 2.1 XML.'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyTlv}
                  disabled={!zatcaData}
                  className="px-3 py-1.5 text-[12px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  {copiedTlv ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedTlv
                    ? isFa
                      ? 'کپی شد'
                      : 'Copied'
                    : isFa
                      ? 'کپی TLV Base64'
                      : 'Copy TLV Base64'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadZatcaXml}
                  className="px-3 py-1.5 text-[12px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  {isFa ? 'دانلود ZATCA XML' : 'Download ZATCA XML'}
                </button>
              </div>
            </div>

            {loadingZatca ? (
              <div className="text-[12.5px] text-[#6e6e73] py-2">
                {isFa ? 'در حال تولید داده ZATCA...' : 'Generating ZATCA payload...'}
              </div>
            ) : zatcaData ? (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11.5px] bg-[#f5f5f7] rounded-[12px] p-3">
                  <div>
                    <div className="text-[#6e6e73]">VAT ID</div>
                    <div className="font-mono font-medium text-[#1d1d1f] truncate">
                      {zatcaData.fields.vatNumber}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#6e6e73]">Timestamp (UTC)</div>
                    <div className="font-mono font-medium text-[#1d1d1f] truncate">
                      {zatcaData.fields.timestampIso}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#6e6e73]">Total</div>
                    <div className="font-mono font-semibold text-[#1d1d1f] tabular-nums">
                      {zatcaData.fields.totalWithVat} {zatcaData.fields.currencyCode}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#6e6e73]">VAT</div>
                    <div className="font-mono font-semibold text-[#1d1d1f] tabular-nums">
                      {zatcaData.fields.vatTotal} {zatcaData.fields.currencyCode}
                    </div>
                  </div>
                </div>
                <div className="rounded-[12px] bg-[#f5f5f7] border border-[#d2d2d7]/60 p-3">
                  <div className="text-[11px] font-medium text-[#6e6e73] mb-1">
                    TLV Base64 QR Payload
                  </div>
                  <div
                    dir="ltr"
                    className="font-mono text-[11.5px] text-[#1d1d1f] break-all select-all"
                  >
                    {zatcaData.tlvBase64}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        )}

        {/* Printable Document Sheet */}
        <div className="brandyar-print-sheet bg-white rounded-[24px] border border-[#d2d2d7]/60 shadow-2xl p-8 sm:p-10 text-[#1d1d1f] space-y-7">
          {/* Header */}
          <div className="flex flex-wrap items-start justify-between gap-6 border-b border-[#d2d2d7]/60 pb-6">
            <div className="space-y-1">
              <div className="text-[11.5px] font-semibold uppercase tracking-wider text-[#0066cc]">
                {isQuote
                  ? t(locale, 'finPrintDocQuote')
                  : isFa
                    ? 'فاکتور رسمی / مالیاتی'
                    : 'TAX INVOICE'}
              </div>
              <h1 className="text-[24px] font-semibold tracking-tight text-[#1d1d1f]">
                {supplierLegalName}
              </h1>
              {cfg.businessTaxId?.trim() && (
                <div className="text-[12px] text-[#424245]">
                  <span className="text-[#6e6e73]">{supplierTaxIdLabel}: </span>
                  <span className="font-mono font-medium" dir="ltr">
                    {cfg.businessTaxId}
                  </span>
                </div>
              )}
              <div className="text-[12px] text-[#6e6e73]">
                {isFa ? supplierProfile.nameFa : supplierProfile.nameEn} ·{' '}
                {state.config.slug}
              </div>
            </div>

            <div className="text-end space-y-1">
              <div className="font-mono text-[19px] font-semibold text-[#1d1d1f]">
                {docNumber}
              </div>
              <div className="text-[12.5px] text-[#6e6e73] tabular-nums">
                {t(locale, 'issuedAt')}: {formatDate(issuedAt, calendar, locale)}
              </div>
              {secondaryDate && (
                <div className="text-[12.5px] text-[#6e6e73] tabular-nums">
                  {isQuote
                    ? t(locale, 'finValidUntil')
                    : t(locale, 'finPrintDueDate')}
                  : {formatDate(secondaryDate, calendar, locale)}
                  {!isQuote && typeof cfg.defaultPaymentTermsDays === 'number' && (
                    <span className="ms-1.5 text-[#86868b]">
                      (Net {cfg.defaultPaymentTermsDays})
                    </span>
                  )}
                </div>
              )}
              {invoice && (
                <div className="text-[12px] text-[#6e6e73] font-mono tabular-nums pt-0.5">
                  {isFa ? 'ارز صورت‌حساب' : 'Currency'}: {billedCurrency}
                  {lockedFxRate && billedCurrency !== 'USD' && (
                    <span className="ms-1.5 text-[#86868b]" dir="ltr">
                      (1 USD = {lockedFxRate.toLocaleString('en-US', { maximumFractionDigits: 4 })}{' '}
                      {billedCurrency})
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Parties */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-[13px]">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#86868b] mb-1.5">
                {t(locale, 'finPrintBilledTo')}
              </div>
              <div className="font-semibold text-[15px] text-[#1d1d1f]">
                {party ? pickText(party.name, locale) : '—'}
              </div>
              {party && (
                <div className="text-[#424245] space-y-0.5 mt-1">
                  {pickText(party.contactName, locale) !== '—' && (
                    <div>{pickText(party.contactName, locale)}</div>
                  )}
                  <div>
                    {pickText(party.city, locale)}
                    {customerProfile && (
                      <span className="text-[#6e6e73]">
                        {' '}
                        · {isFa ? customerProfile.nameFa : customerProfile.nameEn}
                      </span>
                    )}
                  </div>
                  {customerTaxId && (
                    <div className="text-[12px] text-[#1d1d1f] pt-0.5">
                      <span className="text-[#6e6e73]">{customerTaxIdLabel}: </span>
                      <span className="font-mono font-medium" dir="ltr">
                        {customerTaxId}
                      </span>
                    </div>
                  )}
                  <div className="font-mono text-[12px] text-[#6e6e73]" dir="ltr">
                    {[party.email, party.phone]
                      .filter((v) => v && v !== '—')
                      .join(' · ')}
                  </div>
                </div>
              )}
            </div>

            <div className="sm:text-end">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#86868b] mb-1.5">
                {t(locale, 'finPrintIssuedBy')}
              </div>
              <div className="font-semibold text-[15px] text-[#1d1d1f]">
                {supplierLegalName}
              </div>
              <div className="text-[#424245] text-[12.5px] space-y-0.5 mt-1">
                {cfg.businessAddress?.trim() && (
                  <div>{cfg.businessAddress}</div>
                )}
                {(cfg.businessEmail?.trim() || cfg.businessPhone?.trim()) && (
                  <div className="font-mono text-[12px] text-[#6e6e73]" dir="ltr">
                    {[cfg.businessEmail?.trim(), cfg.businessPhone?.trim()]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
                <div className="text-[#6e6e73] text-[11.5px]">
                  {cfg.countryPack === 'pack-ir-essentials'
                    ? t(locale, 'packIranName')
                    : t(locale, 'packGlobalName')}
                </div>
              </div>
            </div>
          </div>

          {/* International Tax Treatment Legal Callout (Reverse Charge / Export / Exempt) */}
          {taxTreatment !== 'standard' && taxLegalNote && (
            <div className="rounded-[14px] bg-[#f5f5f7] border border-[#d2d2d7]/70 px-4 py-3 flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-[#0071e3] shrink-0 mt-0.5" />
              <div className="space-y-0.5 text-[12.5px]">
                <div className="font-semibold text-[#1d1d1f]">
                  {getTaxTreatmentLabel(taxTreatment, locale)}
                </div>
                <div className="text-[#424245] leading-relaxed">{taxLegalNote}</div>
              </div>
            </div>
          )}

          {/* Line Items */}
          <div className="border border-[#d2d2d7]/60 rounded-[14px] overflow-hidden">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="bg-[#f5f5f7] border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73]">
                  <th className="text-start font-medium px-4 py-3">
                    {t(locale, 'itemsSummary')}
                  </th>
                  <th className="text-end font-medium px-3 py-3">
                    {t(locale, 'quantity')}
                  </th>
                  <th className="text-end font-medium px-3 py-3">
                    {t(locale, 'unitPrice')}
                  </th>
                  <th className="text-end font-medium px-4 py-3">
                    {t(locale, 'total')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f5f5f7]">
                {lines.map((line, idx) => (
                  <tr key={idx}>
                    <td className="px-4 py-3 text-[#1d1d1f] font-medium">
                      {line.description}
                    </td>
                    <td className="px-3 py-3 text-end tabular-nums text-[#424245]">
                      {formatNumber(line.quantity, locale)}
                    </td>
                    <td className="px-3 py-3 text-end tabular-nums text-[#424245]">
                      {fmtBilled(line.unitPriceUsd)}
                    </td>
                    <td className="px-4 py-3 text-end tabular-nums font-semibold text-[#1d1d1f]">
                      {fmtBilled(line.totalUsd)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Totals */}
          <div className="flex justify-end">
            <div className="w-full sm:w-80 space-y-2 text-[13.5px]">
              <div className="flex items-center justify-between text-[#424245]">
                <span>{t(locale, 'subtotal')}</span>
                <span className="tabular-nums font-medium">
                  {fmtBilled(subtotalUsd)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[#424245]">
                <span>
                  {taxLabelText} ({(taxRate * 100).toFixed(1)}%)
                </span>
                <span className="tabular-nums font-medium">
                  {fmtBilled(taxUsd)}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2.5 border-t border-[#d2d2d7]/70 text-[16px] font-semibold text-[#1d1d1f]">
                <span>{t(locale, 'total')}</span>
                <span className="tabular-nums">{fmtBilled(totalUsd)}</span>
              </div>
              {invoice && (
                <>
                  {creditedUsd > 0 && (
                    <div className="flex items-center justify-between text-[13px] text-rose-700 pt-1">
                      <span>{t(locale, 'finCreditedAmount')}</span>
                      <span className="tabular-nums font-medium">
                        -{fmtBilled(creditedUsd)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-[13px] text-emerald-700 pt-1">
                    <span>{t(locale, 'finPaidAmount')}</span>
                    <span className="tabular-nums font-medium">
                      {fmtBilled(paidUsd)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[13.5px] font-semibold text-[#1d1d1f]">
                    <span>{t(locale, 'finRemainingBalance')}</span>
                    <span className="tabular-nums">
                      {fmtBilled(remainingUsd)}
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Payment History on Invoice */}
          {invoice && invoice.payments.length > 0 && (
            <div className="pt-4 border-t border-[#f5f5f7] space-y-2">
              <div className="text-[12px] font-semibold text-[#6e6e73]">
                {t(locale, 'finPaymentHistoryTitle')}
              </div>
              <div className="space-y-1.5 text-[12.5px]">
                {invoice.payments.map((pay) => (
                  <div
                    key={pay.id}
                    className="flex flex-wrap items-center justify-between gap-2 text-[#424245]"
                  >
                    <div>
                      <span className="font-mono text-[#1d1d1f] font-medium me-2">
                        {pay.reference}
                      </span>
                      <span>{tPaymentMethod(locale, pay.method)}</span>
                      <span className="mx-1.5">·</span>
                      <span className="tabular-nums text-[#6e6e73]">
                        {formatDate(pay.paidAt, calendar, locale)}
                      </span>
                    </div>
                    <span className="font-mono tabular-nums font-semibold text-emerald-700">
                      {fmtBilled(pay.amountUsd)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Notes */}
          {quote?.notes && (
            <div className="pt-4 border-t border-[#f5f5f7] text-[12.5px] text-[#424245]">
              <div className="font-semibold text-[#6e6e73] mb-1">
                {t(locale, 'notesLabel')}
              </div>
              <p>{quote.notes}</p>
            </div>
          )}

          {/* Bank Wire / IBAN / Invoice Footer Note */}
          {cfg.invoiceFooterNote?.trim() && (
            <div className="pt-4 border-t border-[#d2d2d7]/60 text-[12px] text-[#424245] space-y-1">
              <div className="font-semibold text-[#6e6e73]">
                {isFa ? 'اطلاعات پرداخت و تسویه بانکی' : 'Payment Instructions & Banking Details'}
              </div>
              <p className="whitespace-pre-line leading-relaxed">
                {cfg.invoiceFooterNote}
              </p>
            </div>
          )}

          <div className="pt-3 border-t border-[#f5f5f7] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#86868b]">
            <span>{t(locale, 'finPrintPackNotice')}</span>
            <span className="font-mono">
              {billedCurrency} · {supplierProfile.code}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
