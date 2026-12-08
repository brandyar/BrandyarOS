import { Printer, X } from 'lucide-react';
import { formatDate, formatMoney, formatNumber, pickText } from '../../lib/format';
import { t, tPaymentMethod } from '../../lib/i18n';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type { FinanceQuote, Invoice } from '../../types/os';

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

export function InvoicePrintModal({
  invoice,
  quote,
  onClose,
}: InvoicePrintModalProps) {
  const { state } = useWorkspace();
  const { locale, calendar, currency } = state.config;

  if (!invoice && !quote) return null;

  const isQuote = Boolean(quote && !invoice);
  const partyId = invoice ? invoice.partyId : quote!.partyId;
  const party = state.parties.find((p) => p.id === partyId);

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
            const cat = state.catalog.find((c) => c.id === l.itemId);
            return {
              description: cat ? pickText(cat.name, locale) : l.itemId,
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

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-start justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-3xl my-6 space-y-3">
        {/* Action Bar (hidden when printing) */}
        <div className="flex items-center justify-between gap-3 print:hidden">
          <div className="text-[13px] font-medium text-white">
            {docNumber}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1.5 shadow-sm transition-colors"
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

        {/* Printable Document Sheet */}
        <div className="brandyar-print-sheet bg-white rounded-[24px] border border-[#d2d2d7]/60 shadow-2xl p-8 sm:p-10 text-[#1d1d1f] space-y-8">
          {/* Header */}
          <div className="flex flex-wrap items-start justify-between gap-6 border-b border-[#d2d2d7]/60 pb-6">
            <div>
              <div className="text-[12px] font-semibold uppercase tracking-wider text-[#0066cc]">
                {isQuote
                  ? t(locale, 'finPrintDocQuote')
                  : t(locale, 'finPrintDocInvoice')}
              </div>
              <h1 className="text-[24px] font-semibold tracking-tight text-[#1d1d1f] mt-1">
                {pickText(state.config.name, locale)}
              </h1>
              <div className="text-[12.5px] text-[#6e6e73] mt-1">
                {t(locale, 'brand')} · {state.config.slug}
              </div>
            </div>

            <div className="text-end space-y-1">
              <div className="font-mono text-[18px] font-semibold text-[#1d1d1f]">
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
                </div>
              )}
            </div>
          </div>

          {/* Parties */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-[13px]">
            <div>
              <div className="text-[11.5px] font-medium text-[#86868b] mb-1">
                {t(locale, 'finPrintBilledTo')}
              </div>
              <div className="font-semibold text-[15px] text-[#1d1d1f]">
                {party ? pickText(party.name, locale) : '—'}
              </div>
              {party && (
                <div className="text-[#424245] space-y-0.5 mt-1">
                  <div>{pickText(party.contactName, locale)}</div>
                  <div>{pickText(party.city, locale)}</div>
                  <div className="font-mono text-[12px] text-[#6e6e73]">
                    {party.email} · {party.phone}
                  </div>
                </div>
              )}
            </div>

            <div className="sm:text-end">
              <div className="text-[11.5px] font-medium text-[#86868b] mb-1">
                {t(locale, 'finPrintIssuedBy')}
              </div>
              <div className="font-semibold text-[15px] text-[#1d1d1f]">
                {pickText(state.config.name, locale)}
              </div>
              <div className="text-[#6e6e73] text-[12px] mt-1">
                {state.config.countryPack === 'pack-ir-essentials'
                  ? t(locale, 'packIranName')
                  : t(locale, 'packGlobalName')}
              </div>
            </div>
          </div>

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
                      {formatMoney(line.unitPriceUsd, currency, locale)}
                    </td>
                    <td className="px-4 py-3 text-end tabular-nums font-semibold text-[#1d1d1f]">
                      {formatMoney(line.totalUsd, currency, locale)}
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
                  {formatMoney(subtotalUsd, currency, locale)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[#424245]">
                <span>
                  {t(locale, 'tax')} ({(taxRate * 100).toFixed(1)}%)
                </span>
                <span className="tabular-nums font-medium">
                  {formatMoney(taxUsd, currency, locale)}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2.5 border-t border-[#d2d2d7]/70 text-[16px] font-semibold text-[#1d1d1f]">
                <span>{t(locale, 'total')}</span>
                <span className="tabular-nums">
                  {formatMoney(totalUsd, currency, locale)}
                </span>
              </div>
              {invoice && (
                <>
                  {creditedUsd > 0 && (
                    <div className="flex items-center justify-between text-[13px] text-rose-700 pt-1">
                      <span>{t(locale, 'finCreditedAmount')}</span>
                      <span className="tabular-nums font-medium">
                        -{formatMoney(creditedUsd, currency, locale)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-[13px] text-emerald-700 pt-1">
                    <span>{t(locale, 'finPaidAmount')}</span>
                    <span className="tabular-nums font-medium">
                      {formatMoney(paidUsd, currency, locale)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[13.5px] font-semibold text-[#1d1d1f]">
                    <span>{t(locale, 'finRemainingBalance')}</span>
                    <span className="tabular-nums">
                      {formatMoney(remainingUsd, currency, locale)}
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
                      {formatMoney(pay.amountUsd, currency, locale)}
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

          <div className="pt-4 border-t border-[#f5f5f7] text-[11.5px] text-[#86868b]">
            {t(locale, 'finPrintPackNotice')}
          </div>
        </div>
      </div>
    </div>
  );
}
