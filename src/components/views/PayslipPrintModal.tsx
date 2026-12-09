import { useRef } from 'react';
import { Download, Printer, X } from 'lucide-react';
import { formatDate, formatMoney, pickText } from '../../lib/format';
import { t, type UiKey } from '../../lib/i18n';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type { Employee, HrPayslip } from '../../types/os';

interface PayslipPrintModalProps {
  payslip: HrPayslip | null;
  employee?: Employee;
  onClose: () => void;
}

export function PayslipPrintModal({
  payslip,
  employee,
  onClose,
}: PayslipPrintModalProps) {
  const { state } = useWorkspace();
  const { locale, calendar, currency } = state.config;
  const sheetRef = useRef<HTMLDivElement | null>(null);

  if (!payslip) return null;

  const isRtl = locale === 'fa';
  const companyName = pickText(state.config.name, locale);
  const empName = employee ? pickText(employee.name, locale) : payslip.employeeId;
  const empDept = employee ? pickText(employee.department, locale) : '—';
  const empRole = employee ? pickText(employee.role, locale) : '—';
  const empCode = employee?.employeeCode || '—';
  const compTypeLabel = employee
    ? t(locale, `hrCompType_${employee.compensationType ?? 'fixed'}` as UiKey)
    : '—';

  const grossTotalUsd = Number(
    (
      (payslip.baseSalaryUsd || 0) +
      (payslip.commissionUsd || 0) +
      (payslip.bonusUsd || 0)
    ).toFixed(2),
  );
  const totalDeductionsUsd = Number(
    (
      (payslip.advanceDeductionUsd || 0) +
      (payslip.otherDeductionUsd || 0)
    ).toFixed(2),
  );

  const buildStandaloneHtml = () => {
    const dir = isRtl ? 'rtl' : 'ltr';
    const fontFamily = isRtl
      ? '"Vazirmatn", Tahoma, -apple-system, sans-serif'
      : '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const fontImport = isRtl
      ? '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;600;700&display=swap" />'
      : '';

    const escapeHtml = (val: string) =>
      val
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    return `<!DOCTYPE html>
<html lang="${locale}" dir="${dir}">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(t(locale, 'hrPayslipVoucherTitle'))} - ${escapeHtml(payslip.number)}</title>
  ${fontImport}
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      font-family: ${fontFamily};
      color: #1d1d1f;
      background: #ffffff;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet {
      max-width: 780px;
      margin: 0 auto;
      border: 1.5px solid #1d1d1f;
      border-radius: 10px;
      padding: 24px 28px;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #1d1d1f;
      padding-bottom: 14px;
      margin-bottom: 16px;
      gap: 16px;
    }
    .company { font-size: 19px; font-weight: 700; margin: 0 0 4px; }
    .doc-title { font-size: 13px; font-weight: 600; color: #0066cc; margin: 0; }
    .meta { text-align: ${isRtl ? 'left' : 'right'}; font-size: 12px; line-height: 1.7; color: #424245; }
    .meta .doc-no { font-family: monospace; font-size: 15px; font-weight: 700; color: #1d1d1f; }
    .info-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px 16px;
      background: #f5f5f7;
      border: 1px solid #d2d2d7;
      border-radius: 8px;
      padding: 12px 14px;
      margin-bottom: 18px;
      font-size: 12.5px;
    }
    .info-label { font-size: 11px; color: #6e6e73; margin-bottom: 2px; }
    .info-val { font-weight: 600; color: #1d1d1f; }
    .columns {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
      margin-bottom: 18px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      border: 1px solid #d2d2d7;
      font-size: 12.5px;
    }
    th {
      background: #f5f5f7;
      padding: 8px 10px;
      text-align: ${isRtl ? 'right' : 'left'};
      border-bottom: 1px solid #d2d2d7;
      font-weight: 700;
      font-size: 12px;
    }
    td {
      padding: 8px 10px;
      border-bottom: 1px solid #ececef;
    }
    td.num, th.num {
      text-align: ${isRtl ? 'left' : 'right'};
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    tr.subtotal td {
      background: #fafafa;
      font-weight: 700;
      border-top: 1.5px solid #d2d2d7;
      border-bottom: none;
    }
    .net-box {
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: #f5f5f7;
      border: 1.5px solid #1d1d1f;
      border-radius: 8px;
      padding: 14px 18px;
      margin-bottom: 18px;
    }
    .net-label { font-size: 14px; font-weight: 700; }
    .net-amount { font-size: 20px; font-weight: 700; color: #0066cc; font-variant-numeric: tabular-nums; }
    .notes { font-size: 12px; color: #424245; margin-bottom: 20px; }
    .ledger { font-size: 11px; color: #047857; margin-bottom: 16px; font-weight: 600; }
    .sigs {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 20px;
      margin-top: 28px;
      padding-top: 12px;
      border-top: 1px dashed #c7c7cc;
      text-align: center;
      font-size: 11.5px;
      color: #6e6e73;
    }
    .sig-line {
      height: 44px;
      border-bottom: 1px solid #d2d2d7;
      margin-bottom: 6px;
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <div class="doc-title">${escapeHtml(t(locale, 'hrPayslipVoucherTitle'))}</div>
        <h1 class="company">${escapeHtml(companyName)}</h1>
      </div>
      <div class="meta">
        <div class="doc-no">${escapeHtml(payslip.number)}</div>
        <div>${escapeHtml(t(locale, 'hrPayslipPeriodLabel'))}: <strong>${escapeHtml(payslip.periodLabel)}</strong></div>
        <div>${escapeHtml(t(locale, 'issuedAt'))}: ${escapeHtml(formatDate(payslip.issuedAt, calendar, locale))}</div>
        ${
          payslip.paidAt
            ? `<div>${escapeHtml(t(locale, 'hrPayslipPaidDateLabel'))}: ${escapeHtml(formatDate(payslip.paidAt, calendar, locale))}</div>`
            : ''
        }
      </div>
    </div>

    <div class="info-grid">
      <div><div class="info-label">${escapeHtml(t(locale, 'hrEmployeeLabel'))}</div><div class="info-val">${escapeHtml(empName)}</div></div>
      <div><div class="info-label">${escapeHtml(t(locale, 'hrEmployeeCodeLabel'))}</div><div class="info-val" style="font-family:monospace">${escapeHtml(empCode)}</div></div>
      <div><div class="info-label">${escapeHtml(t(locale, 'department'))}</div><div class="info-val">${escapeHtml(empDept)}</div></div>
      <div><div class="info-label">${escapeHtml(t(locale, 'roleTitle'))}</div><div class="info-val">${escapeHtml(empRole)}</div></div>
      <div><div class="info-label">${escapeHtml(t(locale, 'hrCompModelTypeLabel'))}</div><div class="info-val">${escapeHtml(compTypeLabel)}</div></div>
      <div><div class="info-label">${escapeHtml(t(locale, 'status'))}</div><div class="info-val">${escapeHtml(t(locale, `hrPayslipStatus_${payslip.status}` as UiKey))}</div></div>
    </div>

    <div class="columns">
      <table>
        <thead>
          <tr>
            <th>${escapeHtml(t(locale, 'hrPayslipEarningsSection'))}</th>
            <th class="num">${escapeHtml(t(locale, 'hrAdvanceAmountLabel'))}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>${escapeHtml(t(locale, 'hrPayrollColBaseSalary'))}</td>
            <td class="num">${escapeHtml(formatMoney(payslip.baseSalaryUsd, currency, locale))}</td>
          </tr>
          <tr>
            <td>${escapeHtml(t(locale, 'hrPayrollColCommission'))}</td>
            <td class="num">${escapeHtml(formatMoney(payslip.commissionUsd, currency, locale))}</td>
          </tr>
          <tr>
            <td>${escapeHtml(t(locale, 'hrPayslipBonusLabel'))}</td>
            <td class="num">${escapeHtml(formatMoney(payslip.bonusUsd, currency, locale))}</td>
          </tr>
          <tr class="subtotal">
            <td>${escapeHtml(t(locale, 'hrPayslipGrossTotal'))}</td>
            <td class="num">${escapeHtml(formatMoney(grossTotalUsd, currency, locale))}</td>
          </tr>
        </tbody>
      </table>

      <table>
        <thead>
          <tr>
            <th>${escapeHtml(t(locale, 'hrPayslipDeductionsSection'))}</th>
            <th class="num">${escapeHtml(t(locale, 'hrAdvanceAmountLabel'))}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>${escapeHtml(t(locale, 'hrPayrollColAdvanceDeduction'))}</td>
            <td class="num">${escapeHtml(formatMoney(payslip.advanceDeductionUsd, currency, locale))}</td>
          </tr>
          <tr>
            <td>${escapeHtml(t(locale, 'hrPayslipOtherDeductionLabel'))}</td>
            <td class="num">${escapeHtml(formatMoney(payslip.otherDeductionUsd, currency, locale))}</td>
          </tr>
          <tr>
            <td>&nbsp;</td>
            <td class="num">&nbsp;</td>
          </tr>
          <tr class="subtotal">
            <td>${escapeHtml(t(locale, 'hrPayslipTotalDeductions'))}</td>
            <td class="num">${escapeHtml(formatMoney(totalDeductionsUsd, currency, locale))}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="net-box">
      <div class="net-label">${escapeHtml(t(locale, 'hrPayrollColNetPayable'))}</div>
      <div class="net-amount">${escapeHtml(formatMoney(payslip.netPayableUsd, currency, locale))}</div>
    </div>

    ${
      payslip.status === 'paid'
        ? `<div class="ledger">${escapeHtml(t(locale, 'hrPayslipLedgerPostedBadge'))}</div>`
        : ''
    }
    ${payslip.notes ? `<div class="notes">${escapeHtml(payslip.notes)}</div>` : ''}

    <div class="sigs">
      <div><div class="sig-line"></div>${escapeHtml(t(locale, 'hrPayslipSigFinance'))}</div>
      <div><div class="sig-line"></div>${escapeHtml(t(locale, 'hrPayslipSigHr'))}</div>
      <div><div class="sig-line"></div>${escapeHtml(t(locale, 'hrPayslipSigEmployee'))}</div>
    </div>
  </div>
</body>
</html>`;
  };

  const handlePrint = () => {
    try {
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.setAttribute('aria-hidden', 'true');
      document.body.appendChild(iframe);

      const doc = iframe.contentWindow?.document;
      if (!doc || !iframe.contentWindow) {
        document.body.removeChild(iframe);
        window.print();
        return;
      }

      doc.open();
      doc.write(buildStandaloneHtml());
      doc.close();

      const triggerPrint = () => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } catch {
          window.print();
        } finally {
          window.setTimeout(() => {
            if (iframe.parentNode) {
              iframe.parentNode.removeChild(iframe);
            }
          }, 1500);
        }
      };

      window.setTimeout(triggerPrint, 250);
    } catch {
      window.print();
    }
  };

  const handleDownloadPrintable = () => {
    const html = buildStandaloneHtml();
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${payslip.number}-${payslip.periodLabel}.html`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-start justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl my-6 space-y-3"
      >
        {/* Action Bar (hidden when printing) */}
        <div className="flex items-center justify-between gap-3 print:hidden">
          <div className="text-[13px] font-mono font-medium text-white">
            {payslip.number} · {payslip.periodLabel}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPrintable}
              className="px-3.5 py-2 text-[13px] font-medium text-[#1d1d1f] bg-white hover:bg-[#f5f5f7] rounded-full inline-flex items-center gap-1.5 shadow-sm transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>{t(locale, 'hrPayslipDownloadBtn')}</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1.5 shadow-sm transition-colors"
            >
              <Printer className="w-4 h-4" />
              <span>{t(locale, 'hrPayslipPrintBtn')}</span>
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

        {/* Official Printable Payslip Document */}
        <div
          ref={sheetRef}
          className="brandyar-print-sheet bg-white rounded-[24px] border border-[#d2d2d7]/80 shadow-2xl p-7 sm:p-9 text-[#1d1d1f] space-y-6"
        >
          {/* Official Header */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#1d1d1f] pb-5">
            <div>
              <div className="text-[12px] font-semibold uppercase tracking-wider text-[#0066cc]">
                {t(locale, 'hrPayslipVoucherTitle')}
              </div>
              <h2 className="font-display text-[22px] font-semibold tracking-tight text-[#1d1d1f] mt-1">
                {companyName}
              </h2>
              <div className="text-[12px] text-[#6e6e73] mt-0.5">
                {t(locale, 'brand')} · {state.config.slug}
              </div>
            </div>

            <div className="text-end space-y-1">
              <div className="font-mono text-[17px] font-semibold text-[#1d1d1f]">
                {payslip.number}
              </div>
              <div className="text-[12.5px] text-[#424245]">
                {t(locale, 'hrPayslipPeriodLabel')}:{' '}
                <span className="font-mono font-semibold text-[#1d1d1f]">
                  {payslip.periodLabel}
                </span>
              </div>
              <div className="text-[12px] text-[#6e6e73] tabular-nums">
                {t(locale, 'issuedAt')}: {formatDate(payslip.issuedAt, calendar, locale)}
              </div>
              {payslip.paidAt && (
                <div className="text-[12px] text-emerald-700 font-medium tabular-nums">
                  {t(locale, 'hrPayslipPaidDateLabel')}:{' '}
                  {formatDate(payslip.paidAt, calendar, locale)}
                </div>
              )}
            </div>
          </div>

          {/* Employee Information Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-3.5 p-4 rounded-[14px] bg-[#f5f5f7]/80 border border-[#d2d2d7]/70 text-[13px]">
            <div>
              <div className="text-[11px] text-[#6e6e73]">
                {t(locale, 'hrEmployeeLabel')}
              </div>
              <div className="font-semibold text-[#1d1d1f] mt-0.5">{empName}</div>
            </div>
            <div>
              <div className="text-[11px] text-[#6e6e73]">
                {t(locale, 'hrEmployeeCodeLabel')}
              </div>
              <div className="font-mono font-semibold text-[#1d1d1f] mt-0.5">
                {empCode}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#6e6e73]">
                {t(locale, 'department')}
              </div>
              <div className="font-medium text-[#1d1d1f] mt-0.5">{empDept}</div>
            </div>
            <div>
              <div className="text-[11px] text-[#6e6e73]">
                {t(locale, 'roleTitle')}
              </div>
              <div className="font-medium text-[#1d1d1f] mt-0.5">{empRole}</div>
            </div>
            <div>
              <div className="text-[11px] text-[#6e6e73]">
                {t(locale, 'hrCompModelTypeLabel')}
              </div>
              <div className="font-medium text-[#1d1d1f] mt-0.5">
                {compTypeLabel}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#6e6e73]">
                {t(locale, 'status')}
              </div>
              <div
                className={`font-semibold mt-0.5 ${
                  payslip.status === 'paid' ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {t(locale, `hrPayslipStatus_${payslip.status}` as UiKey)}
              </div>
            </div>
          </div>

          {/* Standard Two-Column Earnings vs Deductions Breakdown */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Earnings Table */}
            <div className="border border-[#d2d2d7]/80 rounded-[14px] overflow-hidden flex flex-col justify-between">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="bg-[#f5f5f7] border-b border-[#d2d2d7]/70 text-[12px] text-[#1d1d1f]">
                    <th className="text-start font-semibold px-4 py-2.5">
                      {t(locale, 'hrPayslipEarningsSection')}
                    </th>
                    <th className="text-end font-semibold px-4 py-2.5">
                      {t(locale, 'hrAdvanceAmountLabel')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0f0f3]">
                  <tr>
                    <td className="px-4 py-2.5 text-[#424245]">
                      {t(locale, 'hrPayrollColBaseSalary')}
                    </td>
                    <td className="px-4 py-2.5 text-end font-medium tabular-nums whitespace-nowrap">
                      {formatMoney(payslip.baseSalaryUsd, currency, locale)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 text-[#424245]">
                      {t(locale, 'hrPayrollColCommission')}
                    </td>
                    <td className="px-4 py-2.5 text-end font-medium text-emerald-700 tabular-nums whitespace-nowrap">
                      {formatMoney(payslip.commissionUsd, currency, locale)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 text-[#424245]">
                      {t(locale, 'hrPayslipBonusLabel')}
                    </td>
                    <td className="px-4 py-2.5 text-end font-medium text-emerald-700 tabular-nums whitespace-nowrap">
                      {formatMoney(payslip.bonusUsd, currency, locale)}
                    </td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr className="bg-[#f5f5f7]/60 border-t border-[#d2d2d7]/80 font-semibold text-[#1d1d1f]">
                    <td className="px-4 py-2.5">
                      {t(locale, 'hrPayslipGrossTotal')}
                    </td>
                    <td className="px-4 py-2.5 text-end tabular-nums whitespace-nowrap">
                      {formatMoney(grossTotalUsd, currency, locale)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Deductions Table */}
            <div className="border border-[#d2d2d7]/80 rounded-[14px] overflow-hidden flex flex-col justify-between">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="bg-[#f5f5f7] border-b border-[#d2d2d7]/70 text-[12px] text-[#1d1d1f]">
                    <th className="text-start font-semibold px-4 py-2.5">
                      {t(locale, 'hrPayslipDeductionsSection')}
                    </th>
                    <th className="text-end font-semibold px-4 py-2.5">
                      {t(locale, 'hrAdvanceAmountLabel')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0f0f3]">
                  <tr>
                    <td className="px-4 py-2.5 text-[#424245]">
                      {t(locale, 'hrPayrollColAdvanceDeduction')}
                    </td>
                    <td className="px-4 py-2.5 text-end font-medium text-rose-700 tabular-nums whitespace-nowrap">
                      {formatMoney(payslip.advanceDeductionUsd, currency, locale)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 text-[#424245]">
                      {t(locale, 'hrPayslipOtherDeductionLabel')}
                    </td>
                    <td className="px-4 py-2.5 text-end font-medium text-rose-700 tabular-nums whitespace-nowrap">
                      {formatMoney(payslip.otherDeductionUsd, currency, locale)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 text-transparent select-none">—</td>
                    <td className="px-4 py-2.5 text-transparent select-none">—</td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr className="bg-[#f5f5f7]/60 border-t border-[#d2d2d7]/80 font-semibold text-[#1d1d1f]">
                    <td className="px-4 py-2.5">
                      {t(locale, 'hrPayslipTotalDeductions')}
                    </td>
                    <td className="px-4 py-2.5 text-end text-rose-700 tabular-nums whitespace-nowrap">
                      {formatMoney(totalDeductionsUsd, currency, locale)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Net Payable Summary Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 p-4 sm:px-6 rounded-[14px] bg-[#f5f5f7] border-2 border-[#1d1d1f]">
            <div>
              <div className="text-[14.5px] font-semibold text-[#1d1d1f]">
                {t(locale, 'hrPayrollColNetPayable')}
              </div>
              {payslip.status === 'paid' && (
                <div className="text-[11.5px] font-medium text-emerald-700 mt-0.5">
                  {t(locale, 'hrPayslipLedgerPostedBadge')}
                </div>
              )}
            </div>
            <div className="font-display text-[22px] font-semibold text-[#0066cc] tabular-nums">
              {formatMoney(payslip.netPayableUsd, currency, locale)}
            </div>
          </div>

          {payslip.notes && (
            <div className="text-[12.5px] text-[#424245] border-t border-[#f0f0f3] pt-3">
              <span className="font-semibold text-[#6e6e73] me-1.5">
                {t(locale, 'hrPayslipNotesLabel')}:
              </span>
              {payslip.notes}
            </div>
          )}

          {/* Official Signature Blocks */}
          <div className="grid grid-cols-3 gap-6 pt-6 border-t border-dashed border-[#d2d2d7] text-center text-[11.5px] text-[#6e6e73]">
            <div>
              <div className="h-12 border-b border-[#d2d2d7] mb-2" />
              <span>{t(locale, 'hrPayslipSigFinance')}</span>
            </div>
            <div>
              <div className="h-12 border-b border-[#d2d2d7] mb-2" />
              <span>{t(locale, 'hrPayslipSigHr')}</span>
            </div>
            <div>
              <div className="h-12 border-b border-[#d2d2d7] mb-2" />
              <span>{t(locale, 'hrPayslipSigEmployee')}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
