import { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  FileText,
  Link2,
  Printer,
  X,
} from 'lucide-react';
import { apiCreateInvoicePaymentLink } from '../../lib/api';
import {
  formatDate,
  formatMoneyAtRate,
  formatNumber,
  pickText,
} from '../../lib/format';
import { t, tPaymentMethod } from '../../lib/i18n';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type { CurrencyCode, Invoice } from '../../types/os';

interface InvoiceDetailDrawerProps {
  invoice: Invoice | null;
  canWrite: boolean;
  onClose: () => void;
  onPrint: (invoice: Invoice) => void;
  onRecordPayment: (invoice: Invoice) => void;
  onMarkPaid: (invoiceId: string) => void;
  onOpenParty?: (partyId: string) => void;
}

export function InvoiceDetailDrawer({
  invoice,
  canWrite,
  onClose,
  onPrint,
  onRecordPayment,
  onMarkPaid,
  onOpenParty,
}: InvoiceDetailDrawerProps) {
  const { state, authToken } = useWorkspace();
  const { locale, calendar, currency } = state.config;
  const isFa = locale === 'fa';
  const [copyingLink, setCopyingLink] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  if (!invoice) return null;

  const party = state.parties.find((p) => p.id === invoice.partyId);
  const linkedOrder = invoice.orderId
    ? state.orders.find((o) => o.id === invoice.orderId)
    : undefined;
  const linkedProject = invoice.projectId
    ? state.projects.find((p) => p.id === invoice.projectId)
    : undefined;
  const linkedQuote = invoice.quoteId
    ? state.quotes.find((q) => q.id === invoice.quoteId)
    : undefined;
  const creditNotes = state.creditNotes.filter((cn) => cn.invoiceId === invoice.id);

  const billedCurrency: CurrencyCode = invoice.currencyCode ?? currency;
  const lockedFx = invoice.fxRateAtIssue;
  const fmt = (usd: number) =>
    formatMoneyAtRate(usd, billedCurrency, locale, lockedFx);

  const balanceUsd = Math.max(
    0,
    Number((invoice.totalUsd - invoice.paidUsd - invoice.creditedUsd).toFixed(2)),
  );
  const paidPct =
    invoice.totalUsd > 0
      ? Math.min(100, Math.round(((invoice.paidUsd + invoice.creditedUsd) / invoice.totalUsd) * 100))
      : 0;

  const isOverdue =
    balanceUsd > 0 &&
    invoice.dueDate &&
    invoice.status !== 'paid' &&
    invoice.status !== 'credited' &&
    new Date(invoice.dueDate).getTime() < Date.now();

  const lines = (() => {
    if (invoice.lines && invoice.lines.length > 0) {
      return invoice.lines.map((l) => ({
        description: l.description,
        quantity: l.quantity,
        unitPriceUsd: l.unitPriceUsd,
        totalUsd: Number((l.quantity * l.unitPriceUsd).toFixed(2)),
      }));
    }
    if (linkedQuote) {
      return linkedQuote.lines.map((l) => ({
        description: l.description,
        quantity: l.quantity,
        unitPriceUsd: l.unitPriceUsd,
        totalUsd: Number((l.quantity * l.unitPriceUsd).toFixed(2)),
      }));
    }
    if (linkedOrder) {
      return linkedOrder.lines.map((l) => {
        const cat = l.itemId ? state.catalog.find((c) => c.id === l.itemId) : undefined;
        return {
          description:
            l.description ||
            (cat ? pickText(cat.name, locale) : isFa ? 'ردیف سفارش' : 'Order Item'),
          quantity: l.quantity,
          unitPriceUsd: l.unitPriceUsd,
          totalUsd: Number((l.quantity * l.unitPriceUsd).toFixed(2)),
        };
      });
    }
    return [
      {
        description: isFa ? `مبلغ کل فاکتور ${invoice.number}` : `Invoice ${invoice.number}`,
        quantity: 1,
        unitPriceUsd: invoice.subtotalUsd,
        totalUsd: invoice.subtotalUsd,
      },
    ];
  })();

  const statusTone =
    invoice.status === 'paid'
      ? 'text-emerald-700 dark:text-emerald-400'
      : invoice.status === 'credited'
        ? 'text-[#6e6e73] dark:text-[#a1a1a6]'
        : isOverdue
          ? 'text-rose-700 dark:text-rose-400'
          : invoice.status === 'partial'
            ? 'text-amber-700 dark:text-amber-400'
            : 'text-[#0066cc] dark:text-[#2997ff]';

  const statusLabel = (() => {
    if (invoice.status === 'paid') return isFa ? 'تسویه‌شده' : 'Paid';
    if (invoice.status === 'credited') return isFa ? 'بستانکار شده' : 'Credited';
    if (invoice.status === 'partial') return isFa ? 'پرداخت جزئی' : 'Partially Paid';
    if (isOverdue) return isFa ? 'سررسید گذشته' : 'Overdue';
    return isFa ? 'در انتظار پرداخت' : 'Unpaid';
  })();

  const handleCopyPayLink = async () => {
    if (!authToken) return;
    setCopyingLink(true);
    try {
      const res = await apiCreateInvoicePaymentLink(authToken, invoice.id);
      const fullUrl = res.payUrl.startsWith('http')
        ? res.payUrl
        : `${window.location.origin}${res.payUrl}`;
      await navigator.clipboard.writeText(fullUrl);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2500);
    } finally {
      setCopyingLink(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white h-full overflow-y-auto border-s border-[#d2d2d7] p-6 sm:p-7 space-y-6 dark:bg-[#1c1c1e] dark:border-[#38383a]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#f5f5f7] pb-4 dark:border-[#2c2c2e]">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
              <span className="font-mono font-semibold text-[#1d1d1f] text-[15px] dark:text-[#f5f5f7]">
                {invoice.number}
              </span>
              <span aria-hidden="true">·</span>
              <span className={`font-semibold ${statusTone}`}>{statusLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{billedCurrency}</span>
            </div>
            <div className="text-[13px] text-[#6e6e73] flex flex-wrap items-center gap-2 tabular-nums dark:text-[#a1a1a6]">
              <span>
                {t(locale, 'issuedAt')}: {formatDate(invoice.issuedAt, calendar, locale)}
              </span>
              {invoice.dueDate && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className={isOverdue ? 'text-rose-600 font-medium dark:text-rose-400' : ''}>
                    {isFa ? 'سررسید:' : 'Due:'}{' '}
                    {formatDate(invoice.dueDate, calendar, locale)}
                  </span>
                </>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] flex items-center justify-center text-[#1d1d1f] shrink-0 dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:text-[#f5f5f7]"
            aria-label={t(locale, 'close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Quick Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onPrint(invoice)}
            className="px-3.5 py-2 text-[12.5px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{isFa ? 'چاپ / PDF' : 'Print / PDF'}</span>
          </button>
          {canWrite && balanceUsd > 0 && invoice.status !== 'credited' && (
            <>
              <button
                type="button"
                onClick={() => onRecordPayment(invoice)}
                className="px-3.5 py-2 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
              >
                <CreditCard className="w-3.5 h-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                <span>{isFa ? 'ثبت پرداخت' : 'Record Payment'}</span>
              </button>
              <button
                type="button"
                onClick={() => onMarkPaid(invoice.id)}
                className="px-3.5 py-2 text-[12.5px] font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-full inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 dark:text-emerald-400 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{t(locale, 'markPaid')}</span>
              </button>
            </>
          )}
          {authToken && balanceUsd > 0 && invoice.status !== 'credited' && (
            <button
              type="button"
              disabled={copyingLink}
              onClick={() => void handleCopyPayLink()}
              className="px-3.5 py-2 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60 dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
            >
              {linkCopied ? (
                <Copy className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Link2 className="w-3.5 h-3.5 text-[#0071e3] dark:text-[#2997ff]" />
              )}
              <span>
                {linkCopied
                  ? isFa
                    ? 'لینک کپی شد'
                    : 'Link Copied'
                  : isFa
                    ? 'لینک پرداخت'
                    : 'Pay Link'}
              </span>
            </button>
          )}
        </div>

        {/* Financial Summary */}
        <div className="rounded-[16px] bg-[#f5f5f7] p-4 space-y-3 dark:bg-[#2c2c2e]">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {isFa ? 'جمع کل فاکتور' : 'Total'}
              </div>
              <div className="text-[15px] font-semibold text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                {fmt(invoice.totalUsd)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {isFa ? 'دریافت‌شده' : 'Paid'}
              </div>
              <div className="text-[15px] font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                {fmt(invoice.paidUsd)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {isFa ? 'مانده قابل دریافت' : 'Balance Due'}
              </div>
              <div
                className={`text-[15px] font-semibold tabular-nums ${
                  balanceUsd > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {fmt(balanceUsd)}
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
              <span>{isFa ? 'پیشرفت تسویه' : 'Collection Progress'}</span>
              <span>{paidPct}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-white overflow-hidden dark:bg-[#1c1c1e]">
              <div
                className="h-full bg-emerald-600 rounded-full transition-all"
                style={{ width: `${paidPct}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[#6e6e73] tabular-nums pt-1 border-t border-[#d2d2d7]/40 dark:text-[#a1a1a6] dark:border-[#38383a]/40">
            <span>
              {isFa ? 'جمع جزء:' : 'Subtotal:'} {fmt(invoice.subtotalUsd)}
            </span>
            <span>
              {isFa ? 'مالیات' : 'Tax'} ({invoice.taxRate}%): {fmt(invoice.taxUsd)}
            </span>
            {invoice.creditedUsd > 0 && (
              <span>
                {isFa ? 'اعلامیه بستانکار:' : 'Credited:'} {fmt(invoice.creditedUsd)}
              </span>
            )}
          </div>
        </div>

        {/* Customer & Linked Docs */}
        <div className="rounded-[16px] border border-[#d2d2d7]/60 p-4 space-y-2.5 dark:border-[#38383a]/60">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold text-[#6e6e73] dark:text-[#a1a1a6]">
              {isFa ? 'مشتری و سوابق مرتبط' : 'Customer & Linked Records'}
            </span>
            {party && onOpenParty && (
              <button
                type="button"
                onClick={() => onOpenParty(party.id)}
                className="text-[12px] font-medium text-[#0066cc] hover:underline inline-flex items-center gap-1 whitespace-nowrap dark:text-[#2997ff]"
              >
                <span>{isFa ? 'پروفایل مشتری' : 'Open Profile'}</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            )}
          </div>
          <div className="text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
            {party ? pickText(party.name, locale) : invoice.partyId}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
            {party?.code && <span className="font-mono">{party.code}</span>}
            {linkedOrder && (
              <span>
                {isFa ? 'سفارش:' : 'Order:'}{' '}
                <span className="font-mono text-[#1d1d1f] dark:text-[#f5f5f7]">{linkedOrder.number}</span>
              </span>
            )}
            {linkedQuote && (
              <span>
                {isFa ? 'پیش‌فاکتور:' : 'Quote:'}{' '}
                <span className="font-mono text-[#1d1d1f] dark:text-[#f5f5f7]">{linkedQuote.number}</span>
              </span>
            )}
            {linkedProject && (
              <span>
                {isFa ? 'پروژه:' : 'Project:'}{' '}
                <span className="font-mono text-[#1d1d1f] dark:text-[#f5f5f7]">{linkedProject.code}</span>
              </span>
            )}
          </div>
        </div>

        {/* Line Items */}
        <div className="space-y-2.5">
          <h3 className="text-[13px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
            {isFa ? 'اقلام فاکتور' : 'Line Items'} ({lines.length})
          </h3>
          <div className="border border-[#d2d2d7]/60 rounded-[14px] overflow-hidden dark:border-[#38383a]/60">
            <table className="w-full text-[12.5px]">
              <thead className="bg-[#f5f5f7] text-[#6e6e73] border-b border-[#d2d2d7]/50 dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:border-[#38383a]/50">
                <tr>
                  <th className="py-2 px-3 text-start font-medium">
                    {isFa ? 'شرح' : 'Description'}
                  </th>
                  <th className="py-2 px-3 text-end font-medium">
                    {isFa ? 'تعداد' : 'Qty'}
                  </th>
                  <th className="py-2 px-3 text-end font-medium">
                    {isFa ? 'جمع' : 'Total'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                {lines.map((line, idx) => (
                  <tr key={idx}>
                    <td className="py-2.5 px-3 text-[#1d1d1f] dark:text-[#f5f5f7]">{line.description}</td>
                    <td className="py-2.5 px-3 text-end tabular-nums text-[#6e6e73] dark:text-[#a1a1a6]">
                      {formatNumber(line.quantity, locale)}
                    </td>
                    <td className="py-2.5 px-3 text-end tabular-nums font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {fmt(line.totalUsd)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Payments History */}
        <div className="space-y-2.5">
          <h3 className="text-[13px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
            {isFa ? 'تاریخچه پرداخت‌ها و چک‌ها' : 'Payments & Cheques'} (
            {invoice.payments.length})
          </h3>
          {invoice.payments.length === 0 ? (
            <div className="rounded-[14px] border border-[#d2d2d7]/60 px-4 py-4 text-[12.5px] text-[#6e6e73] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
              {isFa
                ? 'هنوز پرداختی برای این فاکتور ثبت نشده است.'
                : 'No payments recorded for this invoice yet.'}
            </div>
          ) : (
            <div className="divide-y divide-[#f5f5f7] border border-[#d2d2d7]/60 rounded-[14px] dark:divide-[#2c2c2e] dark:border-[#38383a]/60">
              {invoice.payments.map((pm) => (
                <div
                  key={pm.id}
                  className="px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {tPaymentMethod(locale, pm.method)}
                      {pm.reference && (
                        <span className="ms-2 font-mono text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          #{pm.reference}
                        </span>
                      )}
                    </div>
                    <div className="text-[11.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                      {formatDate(pm.paidAt, calendar, locale)}
                      {pm.note ? ` · ${pm.note}` : ''}
                    </div>
                  </div>
                  <div className="text-[13px] font-semibold text-emerald-700 tabular-nums shrink-0 dark:text-emerald-400">
                    +{fmt(pm.amountUsd)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Credit Notes */}
        {creditNotes.length > 0 && (
          <div className="space-y-2.5">
            <h3 className="text-[13px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {isFa ? 'اعلامیه‌های بستانکار' : 'Credit Notes'} ({creditNotes.length})
            </h3>
            <div className="divide-y divide-[#f5f5f7] border border-[#d2d2d7]/60 rounded-[14px] dark:divide-[#2c2c2e] dark:border-[#38383a]/60">
              {creditNotes.map((cn) => (
                <div
                  key={cn.id}
                  className="px-4 py-3 flex items-center justify-between gap-3 text-[12.5px]"
                >
                  <div>
                    <div className="font-mono font-medium text-[#1d1d1f] flex items-center gap-1.5 dark:text-[#f5f5f7]">
                      <FileText className="w-3.5 h-3.5 text-[#6e6e73] dark:text-[#a1a1a6]" />
                      {cn.number}
                    </div>
                    <div className="text-[#6e6e73] text-[11.5px] dark:text-[#a1a1a6]">{cn.reason}</div>
                  </div>
                  <div className="font-semibold text-amber-700 tabular-nums dark:text-amber-400">
                    -{fmt(cn.totalUsd)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {invoice.notes && (
          <div className="rounded-[14px] bg-[#f5f5f7] px-4 py-3 text-[12.5px] text-[#424245] dark:bg-[#2c2c2e] dark:text-[#d1d1d6]">
            <div className="text-[11px] font-semibold text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
              {isFa ? 'یادداشت' : 'Notes'}
            </div>
            {invoice.notes}
          </div>
        )}
      </div>
    </div>
  );
}
