import { Download, Printer, X } from 'lucide-react';
import { usePaginatedQuery } from '../../hooks/usePaginatedQuery';
import { downloadCsvRows } from '../../lib/exportCsv';
import { formatDate, formatMoney, pickText } from '../../lib/format';
import { tPaymentMethod } from '../../lib/i18n';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type { Contract, Party } from '../../types/os';

interface CustomerStatementModalProps {
  party: Party | null;
  onClose: () => void;
}

interface StatementLedgerRow {
  id: string;
  date: string;
  type: 'invoice' | 'payment' | 'credit_note';
  reference: string;
  description: string;
  debitUsd: number;
  creditUsd: number;
  runningBalanceUsd: number;
}

export function CustomerStatementModal({
  party,
  onClose,
}: CustomerStatementModalProps) {
  const { state, hasPermission } = useWorkspace();
  const { locale, calendar, currency } = state.config;
  const isFa = locale === 'fa';

  const contractsQuery = usePaginatedQuery<Contract>({
    resource: 'contracts',
    page: 1,
    pageSize: 100,
    enabled: Boolean(party) && hasPermission('contracts:read'),
  });

  if (!party) return null;

  const partyInvoices = state.invoices.filter((inv) => inv.partyId === party.id);
  const partyCreditNotes = state.creditNotes.filter((cn) => cn.partyId === party.id);
  const partyOrders = state.orders.filter((o) => o.partyId === party.id);
  const partyContracts = contractsQuery.items.filter((c) => c.partyId === party.id);
  const partyProjects = state.projects.filter((p) => p.partyId === party.id);

  const rawEntries: Array<Omit<StatementLedgerRow, 'runningBalanceUsd'>> = [];

  for (const inv of partyInvoices) {
    rawEntries.push({
      id: `inv_${inv.id}`,
      date: inv.issuedAt,
      type: 'invoice',
      reference: inv.number,
      description: isFa
        ? `صدور فاکتور فروش (${inv.status === 'paid' ? 'تسویه‌شده' : inv.status === 'partial' ? 'پرداخت جزئی' : 'باز'})`
        : `Sales Invoice (${inv.status})`,
      debitUsd: inv.totalUsd,
      creditUsd: 0,
    });

    for (const pm of inv.payments) {
      rawEntries.push({
        id: `pm_${pm.id}`,
        date: pm.paidAt,
        type: 'payment',
        reference: pm.reference || inv.number,
        description: isFa
          ? `دریافت بابت ${inv.number} · ${tPaymentMethod(locale, pm.method)}${pm.note ? ` (${pm.note})` : ''}`
          : `Payment for ${inv.number} · ${tPaymentMethod(locale, pm.method)}${pm.note ? ` (${pm.note})` : ''}`,
        debitUsd: 0,
        creditUsd: pm.amountUsd,
      });
    }
  }

  for (const cn of partyCreditNotes) {
    rawEntries.push({
      id: `cn_${cn.id}`,
      date: cn.issuedAt,
      type: 'credit_note',
      reference: cn.number,
      description: isFa
        ? `اعلامیه بستانکار · ${cn.reason}`
        : `Credit Note · ${cn.reason}`,
      debitUsd: 0,
      creditUsd: cn.totalUsd,
    });
  }

  rawEntries.sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
  );

  let running = 0;
  const ledgerRows: StatementLedgerRow[] = rawEntries.map((entry) => {
    running = Number((running + entry.debitUsd - entry.creditUsd).toFixed(2));
    return {
      ...entry,
      runningBalanceUsd: running,
    };
  });

  const totalBilledUsd = partyInvoices.reduce((acc, inv) => acc + inv.totalUsd, 0);
  const totalPaidUsd = partyInvoices.reduce((acc, inv) => acc + inv.paidUsd, 0);
  const totalCreditedUsd = partyCreditNotes.reduce((acc, cn) => acc + cn.totalUsd, 0);
  const netBalanceUsd = Number(
    (totalBilledUsd - totalPaidUsd - totalCreditedUsd).toFixed(2),
  );

  const checkPayments = partyInvoices.flatMap((inv) =>
    inv.payments
      .filter((pm) => pm.method === 'check')
      .map((pm) => ({ ...pm, invoiceNumber: inv.number })),
  );

  const supplierName = pickText(state.config.name, locale);

  const handleExportCsv = () => {
    downloadCsvRows(
      `statement-${party.code || party.id}`,
      isFa
        ? ['تاریخ', 'سند / مرجع', 'شرح', 'بدهکار', 'بستانکار', 'مانده']
        : ['Date', 'Reference', 'Description', 'Debit', 'Credit', 'Balance'],
      ledgerRows.map((row) => [
        formatDate(row.date, calendar, locale),
        row.reference,
        row.description,
        row.debitUsd > 0 ? formatMoney(row.debitUsd, currency, locale) : '0',
        row.creditUsd > 0 ? formatMoney(row.creditUsd, currency, locale) : '0',
        formatMoney(row.runningBalanceUsd, currency, locale),
      ]),
    );
  };

  return (
    <div
      className="fixed inset-0 z-60 bg-black/45 backdrop-blur-[2px] flex items-start justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl my-6 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="text-[13px] font-medium text-white">
            {isFa ? 'صورت‌حساب مشتری' : 'Customer Statement'} ·{' '}
            {pickText(party.name, locale)}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3.5 py-2 text-[12.5px] font-medium text-[#1d1d1f] bg-white hover:bg-[#f5f5f7] rounded-full inline-flex items-center gap-1.5 shadow-sm whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-[#0071e3]" />
              <span>{isFa ? 'خروجی اکسل / CSV' : 'Export Excel / CSV'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 text-[12.5px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1.5 shadow-sm whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isFa ? 'چاپ / ذخیره PDF' : 'Print / Save PDF'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-white text-[#1d1d1f] hover:bg-[#f5f5f7] flex items-center justify-center shadow-sm shrink-0"
              aria-label={isFa ? 'بستن' : 'Close'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Statement Sheet */}
        <div className="brandyar-print-sheet bg-white rounded-[24px] border border-[#d2d2d7]/60 shadow-2xl p-7 sm:p-10 text-[#1d1d1f] space-y-6">
          {/* Header */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#d2d2d7]/60 pb-5">
            <div className="space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#0066cc]">
                {isFa ? 'صورت‌حساب گردش مالی مشتری' : 'CUSTOMER ACCOUNT STATEMENT'}
              </div>
              <h1 className="text-[22px] font-semibold tracking-tight text-[#1d1d1f]">
                {supplierName}
              </h1>
              {state.config.businessTaxId && (
                <div className="text-[12px] text-[#6e6e73] font-mono">
                  {isFa ? 'شناسه مالیاتی:' : 'Tax ID:'} {state.config.businessTaxId}
                </div>
              )}
            </div>
            <div className="text-end text-[12px] text-[#6e6e73] tabular-nums space-y-0.5">
              <div className="text-[14px] font-semibold text-[#1d1d1f]">
                {pickText(party.name, locale)}
              </div>
              <div className="font-mono">
                {party.code}
                {party.taxId ? ` · ${party.taxId}` : ''}
              </div>
              <div>
                {isFa ? 'تاریخ گزارش:' : 'Statement Date:'}{' '}
                {formatDate(new Date().toISOString(), calendar, locale)}
              </div>
            </div>
          </div>

          {/* KPI Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-[14px] bg-[#f5f5f7] px-4 py-3">
              <div className="text-[11px] text-[#6e6e73]">
                {isFa ? 'جمع فاکتورها (بدهکار)' : 'Total Billed'}
              </div>
              <div className="text-[15.5px] font-semibold text-[#1d1d1f] tabular-nums mt-0.5">
                {formatMoney(totalBilledUsd, currency, locale)}
              </div>
            </div>
            <div className="rounded-[14px] bg-[#f5f5f7] px-4 py-3">
              <div className="text-[11px] text-[#6e6e73]">
                {isFa ? 'جمع دریافتی‌ها (بستانکار)' : 'Total Received'}
              </div>
              <div className="text-[15.5px] font-semibold text-emerald-700 tabular-nums mt-0.5">
                {formatMoney(totalPaidUsd, currency, locale)}
              </div>
            </div>
            <div className="rounded-[14px] bg-[#f5f5f7] px-4 py-3">
              <div className="text-[11px] text-[#6e6e73]">
                {isFa ? 'برگشتی / بستانکار' : 'Credit Notes'}
              </div>
              <div className="text-[15.5px] font-semibold text-amber-700 tabular-nums mt-0.5">
                {formatMoney(totalCreditedUsd, currency, locale)}
              </div>
            </div>
            <div className="rounded-[14px] bg-[#f5f5f7] px-4 py-3">
              <div className="text-[11px] text-[#6e6e73]">
                {isFa ? 'مانده نهایی حساب' : 'Net Balance'}
              </div>
              <div
                className={`text-[15.5px] font-semibold tabular-nums mt-0.5 ${
                  netBalanceUsd > 0 ? 'text-rose-700' : 'text-emerald-700'
                }`}
              >
                {formatMoney(netBalanceUsd, currency, locale)}
              </div>
            </div>
          </div>

          {/* Chronological Ledger */}
          <div className="overflow-x-auto border border-[#d2d2d7]/60 rounded-[16px]">
            <table className="w-full text-[12.5px] border-collapse">
              <thead>
                <tr className="bg-[#f5f5f7] border-b border-[#d2d2d7]/60 text-[#6e6e73]">
                  <th className="py-2.5 px-3 text-start font-semibold whitespace-nowrap">
                    {isFa ? 'تاریخ' : 'Date'}
                  </th>
                  <th className="py-2.5 px-3 text-start font-semibold whitespace-nowrap">
                    {isFa ? 'شماره سند' : 'Ref'}
                  </th>
                  <th className="py-2.5 px-3 text-start font-semibold">
                    {isFa ? 'شرح گردش' : 'Description'}
                  </th>
                  <th className="py-2.5 px-3 text-end font-semibold whitespace-nowrap">
                    {isFa ? 'بدهکار' : 'Debit'}
                  </th>
                  <th className="py-2.5 px-3 text-end font-semibold whitespace-nowrap">
                    {isFa ? 'بستانکار' : 'Credit'}
                  </th>
                  <th className="py-2.5 px-3 text-end font-semibold whitespace-nowrap">
                    {isFa ? 'مانده' : 'Balance'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f5f5f7]">
                {ledgerRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-8 text-center text-[#6e6e73]"
                    >
                      {isFa
                        ? 'هیچ گردش مالی برای این مشتری ثبت نشده است.'
                        : 'No financial transactions recorded for this customer.'}
                    </td>
                  </tr>
                ) : (
                  ledgerRows.map((row) => (
                    <tr key={row.id}>
                      <td className="py-2.5 px-3 whitespace-nowrap tabular-nums text-[#6e6e73]">
                        {formatDate(row.date, calendar, locale)}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[12px] text-[#1d1d1f]">
                        {row.reference}
                      </td>
                      <td className="py-2.5 px-3 text-[#1d1d1f]">
                        {row.description}
                      </td>
                      <td className="py-2.5 px-3 text-end tabular-nums whitespace-nowrap text-[#1d1d1f]">
                        {row.debitUsd > 0
                          ? formatMoney(row.debitUsd, currency, locale)
                          : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-end tabular-nums whitespace-nowrap text-emerald-700">
                        {row.creditUsd > 0
                          ? formatMoney(row.creditUsd, currency, locale)
                          : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-end tabular-nums whitespace-nowrap font-semibold text-[#1d1d1f]">
                        {formatMoney(row.runningBalanceUsd, currency, locale)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Check Payments Section if any */}
          {checkPayments.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-[12.5px] font-semibold text-[#1d1d1f]">
                {isFa ? 'چک‌های دریافتی ثبت‌شده' : 'Recorded Check Payments'} (
                {checkPayments.length})
              </h3>
              <div className="divide-y divide-[#f5f5f7] border border-[#d2d2d7]/60 rounded-[14px]">
                {checkPayments.map((chk) => (
                  <div
                    key={chk.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-[12px]"
                  >
                    <div>
                      <span className="font-mono font-medium text-[#1d1d1f]">
                        #{chk.reference || chk.invoiceNumber}
                      </span>
                      <span className="mx-2 text-[#6e6e73]">·</span>
                      <span className="text-[#6e6e73]">
                        {formatDate(chk.paidAt, calendar, locale)}
                      </span>
                      {chk.note && (
                        <span className="ms-2 text-[#6e6e73]">({chk.note})</span>
                      )}
                    </div>
                    <span className="font-semibold text-emerald-700 tabular-nums">
                      {formatMoney(chk.amountUsd, currency, locale)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Operational Summary Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#6e6e73] border-t border-[#f5f5f7] pt-4 tabular-nums">
            <div>
              {isFa
                ? `سوابق عملیاتی: ${partyOrders.length} سفارش · ${partyContracts.length} قرارداد · ${partyProjects.length} پروژه · ${partyInvoices.length} فاکتور`
                : `Operations Summary: ${partyOrders.length} Orders · ${partyContracts.length} Contracts · ${partyProjects.length} Projects · ${partyInvoices.length} Invoices`}
            </div>
            <div>
              {isFa ? 'تهیه‌شده با سیستم برندیار' : 'Generated by Brandyar'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
