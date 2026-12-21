import {
  Briefcase,
  Calendar,
  CheckSquare,
  Mail,
  Pencil,
  Phone,
  Printer,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { formatDate, formatMoney, pickText } from '../../lib/format';
import { t } from '../../lib/i18n';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type { Employee, HrPayslip } from '../../types/os';

interface EmployeeDetailDrawerProps {
  employee: Employee | null;
  canWrite: boolean;
  onClose: () => void;
  onEdit: (employee: Employee) => void;
  onDelete: (employee: Employee) => void;
  onPrintPayslip: (payslip: HrPayslip) => void;
}

export function EmployeeDetailDrawer({
  employee,
  canWrite,
  onClose,
  onEdit,
  onDelete,
  onPrintPayslip,
}: EmployeeDetailDrawerProps) {
  const { state } = useWorkspace();
  const { locale, calendar, currency } = state.config;
  const isFa = locale === 'fa';

  if (!employee) return null;

  const payslips = state.hrPayslips
    .filter((p) => p.employeeId === employee.id)
    .slice(0, 8);
  const leaves = state.hrLeaveRequests
    .filter((l) => l.employeeId === employee.id)
    .slice(0, 8);

  const empNameFa = employee.name.fa.toLowerCase();
  const empNameEn = employee.name.en.toLowerCase();
  const assignedTasks = (state.workspaceTasks ?? []).filter((tk) => {
    const assignee = (tk.assigneeName ?? '').toLowerCase();
    return (
      (empNameFa && assignee.includes(empNameFa)) ||
      (empNameEn && assignee.includes(empNameEn))
    );
  });
  const openTasksCount = assignedTasks.filter((tk) => tk.status !== 'done').length;

  const statusTone =
    employee.status === 'active'
      ? 'text-emerald-700'
      : employee.status === 'on_leave'
        ? 'text-amber-700'
        : 'text-[#6e6e73]';

  const statusLabel =
    employee.status === 'active'
      ? isFa
        ? 'فعال'
        : 'Active'
      : employee.status === 'on_leave'
        ? isFa
          ? 'در مرخصی'
          : 'On Leave'
        : isFa
          ? 'غیرفعال'
          : 'Inactive';

  const compLabel =
    employee.compensationType === 'fixed'
      ? isFa
        ? 'حقوق ثابت'
        : 'Fixed Salary'
      : employee.compensationType === 'fixed_plus_commission'
        ? isFa
          ? 'ثابت + پورسانت'
          : 'Base + Commission'
        : isFa
          ? 'فقط پورسانت'
          : 'Commission Only';

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white h-full overflow-y-auto border-s border-[#d2d2d7] p-6 sm:p-7 space-y-6"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#f5f5f7] pb-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-12 h-12 rounded-full bg-[#f5f5f7] flex items-center justify-center text-[#1d1d1f] shrink-0">
              <User className="w-5 h-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <h2 className="text-[17px] font-semibold text-[#1d1d1f] leading-snug">
                {pickText(employee.name, locale)}
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#6e6e73]">
                {employee.employeeCode && (
                  <>
                    <span className="font-mono text-[#1d1d1f]">
                      {employee.employeeCode}
                    </span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <span>{pickText(employee.role, locale)}</span>
                <span aria-hidden="true">·</span>
                <span>{pickText(employee.department, locale)}</span>
                <span aria-hidden="true">·</span>
                <span className={`font-semibold ${statusTone}`}>{statusLabel}</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] flex items-center justify-center text-[#1d1d1f] shrink-0"
            aria-label={t(locale, 'close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Actions */}
        {canWrite && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onEdit(employee)}
              className="px-3.5 py-2 text-[12.5px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>{isFa ? 'ویرایش پرونده' : 'Edit Employee'}</span>
            </button>
            <button
              type="button"
              onClick={() => onDelete(employee)}
              className="px-3.5 py-2 text-[12.5px] font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-full inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t(locale, 'delete')}</span>
            </button>
          </div>
        )}

        {/* Contact & Employment Info */}
        <div className="rounded-[16px] border border-[#d2d2d7]/60 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12.5px]">
          <div className="flex items-center gap-2 text-[#1d1d1f]">
            <Mail className="w-3.5 h-3.5 text-[#6e6e73] shrink-0" />
            <span className="truncate font-mono text-[12px]" dir="ltr">
              {employee.email || '—'}
            </span>
          </div>
          <div className="flex items-center gap-2 text-[#1d1d1f]">
            <Phone className="w-3.5 h-3.5 text-[#6e6e73] shrink-0" />
            <span className="font-mono text-[12px]" dir="ltr">
              {employee.phone || '—'}
            </span>
          </div>
          <div className="flex items-center gap-2 text-[#6e6e73] tabular-nums">
            <Calendar className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isFa ? 'تاریخ استخدام:' : 'Joined:'}{' '}
              <span className="text-[#1d1d1f]">
                {formatDate(employee.joinedAt, calendar, locale)}
              </span>
            </span>
          </div>
          <div className="flex items-center gap-2 text-[#6e6e73] tabular-nums">
            <Briefcase className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isFa ? 'سقف مرخصی سالانه:' : 'Annual Leave Quota:'}{' '}
              <span className="text-[#1d1d1f]">
                {employee.annualLeaveQuotaDays} {isFa ? 'روز' : 'days'}
              </span>
            </span>
          </div>
        </div>

        {/* Compensation Summary */}
        <div className="rounded-[16px] bg-[#f5f5f7] p-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div>
            <div className="text-[11px] text-[#6e6e73]">
              {isFa ? 'الگوی پرداخت' : 'Compensation'}
            </div>
            <div className="text-[13.5px] font-semibold text-[#1d1d1f]">
              {compLabel}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#6e6e73]">
              {isFa ? 'حقوق پایه ماهانه' : 'Base Salary'}
            </div>
            <div className="text-[14.5px] font-semibold text-[#1d1d1f] tabular-nums">
              {formatMoney(employee.baseSalaryUsd, currency, locale)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#6e6e73]">
              {isFa ? 'فروش ماهانه' : 'Monthly Sales'}
            </div>
            <div className="text-[14.5px] font-semibold text-[#0066cc] tabular-nums">
              {formatMoney(employee.monthlySalesVolumeUsd, currency, locale)}
            </div>
          </div>
        </div>

        {/* Payslips History */}
        <div className="space-y-2.5">
          <h3 className="text-[13px] font-semibold text-[#1d1d1f]">
            {isFa ? 'فیش‌های حقوقی اخیر' : 'Recent Payslips'} ({payslips.length})
          </h3>
          {payslips.length === 0 ? (
            <div className="rounded-[14px] border border-[#d2d2d7]/60 px-4 py-4 text-[12.5px] text-[#6e6e73]">
              {isFa
                ? 'فیش حقوقی برای این کارمند صادر نشده است.'
                : 'No payslips issued yet.'}
            </div>
          ) : (
            <div className="divide-y divide-[#f5f5f7] border border-[#d2d2d7]/60 rounded-[14px]">
              {payslips.map((ps) => (
                <div
                  key={ps.id}
                  className="px-4 py-3 flex items-center justify-between gap-3 text-[12.5px]"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-[#1d1d1f] flex items-center gap-2">
                      <span className="font-mono">{ps.number}</span>
                      <span aria-hidden="true">·</span>
                      <span>{ps.periodLabel}</span>
                    </div>
                    <div className="text-[11.5px] text-[#6e6e73] tabular-nums">
                      {ps.status === 'paid'
                        ? isFa
                          ? 'پرداخت‌شده'
                          : 'Paid'
                        : isFa
                          ? 'صادرشده'
                          : 'Issued'}{' '}
                      · {formatDate(ps.issuedAt, calendar, locale)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-semibold text-[#1d1d1f] tabular-nums">
                      {formatMoney(ps.netPayableUsd, currency, locale)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onPrintPayslip(ps)}
                      className="p-1.5 rounded-full hover:bg-[#f5f5f7] text-[#6e6e73] hover:text-[#1d1d1f]"
                      title={isFa ? 'چاپ فیش حقوقی' : 'Print Payslip'}
                    >
                      <Printer className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Leave Requests */}
        <div className="space-y-2.5">
          <h3 className="text-[13px] font-semibold text-[#1d1d1f]">
            {isFa ? 'درخواست‌های مرخصی' : 'Leave Requests'} ({leaves.length})
          </h3>
          {leaves.length === 0 ? (
            <div className="rounded-[14px] border border-[#d2d2d7]/60 px-4 py-4 text-[12.5px] text-[#6e6e73]">
              {isFa ? 'درخواست مرخصی ثبت نشده است.' : 'No leave requests found.'}
            </div>
          ) : (
            <div className="divide-y divide-[#f5f5f7] border border-[#d2d2d7]/60 rounded-[14px]">
              {leaves.map((lv) => (
                <div
                  key={lv.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 text-[12.5px]"
                >
                  <div>
                    <div className="font-medium text-[#1d1d1f]">
                      {lv.reason || lv.leaveType}
                    </div>
                    <div className="text-[11.5px] text-[#6e6e73] tabular-nums">
                      {formatDate(lv.startDate, calendar, locale)} →{' '}
                      {formatDate(lv.endDate, calendar, locale)}
                    </div>
                  </div>
                  <span
                    className={`text-[12px] font-medium shrink-0 ${
                      lv.status === 'approved'
                        ? 'text-emerald-700'
                        : lv.status === 'rejected'
                          ? 'text-rose-700'
                          : 'text-amber-700'
                    }`}
                  >
                    {lv.status === 'approved'
                      ? isFa
                        ? 'تایید شده'
                        : 'Approved'
                      : lv.status === 'rejected'
                        ? isFa
                          ? 'رد شده'
                          : 'Rejected'
                        : isFa
                          ? 'در انتظار'
                          : 'Pending'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Assigned Tasks Summary */}
        <div className="space-y-2.5">
          <h3 className="text-[13px] font-semibold text-[#1d1d1f] flex items-center gap-1.5">
            <CheckSquare className="w-3.5 h-3.5 text-[#0071e3]" />
            <span>
              {isFa ? 'وظایف محول‌شده' : 'Assigned Tasks'} ({openTasksCount}{' '}
              {isFa ? 'باز' : 'open'})
            </span>
          </h3>
          {assignedTasks.length === 0 ? (
            <div className="rounded-[14px] border border-[#d2d2d7]/60 px-4 py-4 text-[12.5px] text-[#6e6e73]">
              {isFa ? 'وظیفه‌ای به این کارمند واگذار نشده است.' : 'No assigned tasks.'}
            </div>
          ) : (
            <div className="divide-y divide-[#f5f5f7] border border-[#d2d2d7]/60 rounded-[14px]">
              {assignedTasks.slice(0, 6).map((tk) => (
                <div
                  key={tk.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 text-[12.5px]"
                >
                  <span
                    className={`truncate ${
                      tk.status === 'done'
                        ? 'line-through text-[#86868b]'
                        : 'text-[#1d1d1f]'
                    }`}
                  >
                    {tk.title}
                  </span>
                  {tk.dueAt && (
                    <span className="text-[11.5px] text-[#6e6e73] tabular-nums shrink-0">
                      {formatDate(tk.dueAt, calendar, locale)}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
