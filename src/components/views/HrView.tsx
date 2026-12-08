import { useState, type FormEvent } from 'react';
import { CalendarPlus, Check, Plus, Trash2, X } from 'lucide-react';
import { formatDate, pickText } from '../../lib/format';
import { t, type UiKey } from '../../lib/i18n';
import type { HrTab } from '../../lib/navigation';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type { LeaveType } from '../../types/os';

interface HrViewProps {
  activeTab?: HrTab;
  onTabChange?: (tab: HrTab) => void;
}

const LEAVE_TYPES: LeaveType[] = ['annual', 'sick', 'remote', 'unpaid'];
const EMP_STATUSES = ['active', 'on_leave', 'inactive'] as const;

export function HrView({ activeTab }: HrViewProps) {
  const {
    state,
    hasPermission,
    createEmployee,
    updateEmployee,
    deleteEmployee,
    createLeaveRequest,
    reviewLeaveRequest,
  } = useWorkspace();
  const { locale, calendar } = state.config;
  const tab: HrTab = activeTab ?? 'employees';
  const canManageHr = hasPermission('members:manage');

  // New Employee modal state
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [nameFa, setNameFa] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [roleFa, setRoleFa] = useState('');
  const [roleEn, setRoleEn] = useState('');
  const [deptFa, setDeptFa] = useState('');
  const [deptEn, setDeptEn] = useState('');
  const [empEmail, setEmpEmail] = useState('');
  const [empBusy, setEmpBusy] = useState(false);

  // New Leave Request modal state
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [leaveEmployeeId, setLeaveEmployeeId] = useState(
    state.employees[0]?.id ?? '',
  );
  const [leaveType, setLeaveType] = useState<LeaveType>('annual');
  const [leaveStartDate, setLeaveStartDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [leaveEndDate, setLeaveEndDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [leaveReason, setLeaveReason] = useState('');
  const [leaveBusy, setLeaveBusy] = useState(false);

  const employeeMap = new Map(state.employees.map((e) => [e.id, e]));

  const handleCreateEmployee = async (e: FormEvent) => {
    e.preventDefault();
    const fName = nameFa.trim() || nameEn.trim();
    const eName = nameEn.trim() || nameFa.trim();
    const fRole = roleFa.trim() || roleEn.trim();
    const eRole = roleEn.trim() || roleFa.trim();
    const fDept = deptFa.trim() || deptEn.trim();
    const eDept = deptEn.trim() || deptFa.trim();
    if (!fName || !fRole || !fDept || !empEmail.trim()) return;

    setEmpBusy(true);
    const ok = await createEmployee({
      nameFa: fName,
      nameEn: eName,
      roleFa: fRole,
      roleEn: eRole,
      departmentFa: fDept,
      departmentEn: eDept,
      email: empEmail.trim(),
    });
    setEmpBusy(false);
    if (ok) {
      setNameFa('');
      setNameEn('');
      setRoleFa('');
      setRoleEn('');
      setDeptFa('');
      setDeptEn('');
      setEmpEmail('');
      setEmpModalOpen(false);
    }
  };

  const handleCreateLeave = async (e: FormEvent) => {
    e.preventDefault();
    const targetEmp = leaveEmployeeId || state.employees[0]?.id;
    if (!targetEmp || !leaveStartDate || !leaveEndDate || !leaveReason.trim()) return;
    setLeaveBusy(true);
    const ok = await createLeaveRequest({
      employeeId: targetEmp,
      leaveType,
      startDate: leaveStartDate,
      endDate: leaveEndDate,
      reason: leaveReason.trim(),
    });
    setLeaveBusy(false);
    if (ok) {
      setLeaveReason('');
      setLeaveModalOpen(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-[20px] font-semibold text-[#1d1d1f] tracking-tight">
            {t(locale, tab === 'employees' ? 'hrTabEmployees' : 'hrTabLeaves')}
          </h2>
          <p className="text-[14px] text-[#6e6e73]">{t(locale, 'hrSubtitle')}</p>
        </div>

        {canManageHr && (
          <div className="flex flex-wrap items-center gap-2">
            {tab === 'employees' ? (
              <button
                type="button"
                onClick={() => setEmpModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] transition-all whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                <span>{t(locale, 'hrNewEmployeeBtn')}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={state.employees.length === 0}
                onClick={() => {
                  if (!leaveEmployeeId && state.employees[0]) {
                    setLeaveEmployeeId(state.employees[0].id);
                  }
                  setLeaveModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] disabled:opacity-50 transition-all whitespace-nowrap"
              >
                <CalendarPlus className="h-4 w-4" />
                <span>{t(locale, 'hrNewLeaveBtn')}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {tab === 'employees' && (
        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-[14px]">
              <thead>
                <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73]">
                  <th className="text-start font-medium px-6 py-3.5">
                    {t(locale, 'name')}
                  </th>
                  <th className="text-start font-medium px-4 py-3.5">
                    {t(locale, 'roleTitle')}
                  </th>
                  <th className="text-start font-medium px-4 py-3.5">
                    {t(locale, 'department')}
                  </th>
                  <th className="text-start font-medium px-4 py-3.5">
                    {t(locale, 'status')}
                  </th>
                  <th className="text-end font-medium px-4 py-3.5">
                    {t(locale, 'created')}
                  </th>
                  {canManageHr && (
                    <th className="text-end font-medium px-6 py-3.5">
                      {t(locale, 'actions')}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f5f5f7]">
                {state.employees.length === 0 ? (
                  <tr>
                    <td
                      colSpan={canManageHr ? 6 : 5}
                      className="px-6 py-10 text-center text-[13px] text-[#86868b]"
                    >
                      {t(locale, 'hrNoEmployees')}
                    </td>
                  </tr>
                ) : (
                  state.employees.map((emp) => (
                    <tr key={emp.id} className="hover:bg-[#f5f5f7]/60">
                      <td className="px-6 py-4">
                        <div className="font-semibold text-[#1d1d1f]">
                          {pickText(emp.name, locale)}
                        </div>
                        <div className="text-[12px] text-[#6e6e73] font-mono">
                          {emp.email}
                        </div>
                      </td>
                      <td className="px-4 py-4 text-[#424245]">
                        {pickText(emp.role, locale)}
                      </td>
                      <td className="px-4 py-4 text-[#6e6e73]">
                        {pickText(emp.department, locale)}
                      </td>
                      <td className="px-4 py-4">
                        {canManageHr ? (
                          <select
                            value={emp.status}
                            onChange={(e) =>
                              void updateEmployee(emp.id, {
                                status: e.target.value as 'active' | 'on_leave' | 'inactive',
                              })
                            }
                            className="px-3 py-1 text-[12.5px] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3]"
                          >
                            {EMP_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {t(locale, `hrStatus_${st}` as UiKey)}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span
                            className={`text-[13px] font-medium ${
                              emp.status === 'active'
                                ? 'text-emerald-700'
                                : emp.status === 'on_leave'
                                  ? 'text-amber-700'
                                  : 'text-[#6e6e73]'
                            }`}
                          >
                            {t(locale, `hrStatus_${emp.status}` as UiKey)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-4 text-end text-[13px] text-[#6e6e73] tabular-nums whitespace-nowrap">
                        {formatDate(emp.joinedAt, calendar, locale)}
                      </td>
                      {canManageHr && (
                        <td className="px-6 py-4 text-end whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => void deleteEmployee(emp.id)}
                            aria-label={t(locale, 'remove')}
                            className="p-1.5 text-[#86868b] hover:text-rose-600 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'leaves' && (
        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-[14px]">
              <thead>
                <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73]">
                  <th className="text-start font-medium px-6 py-3.5">
                    {t(locale, 'hrEmployeeLabel')}
                  </th>
                  <th className="text-start font-medium px-4 py-3.5">
                    {t(locale, 'hrLeaveTypeLabel')}
                  </th>
                  <th className="text-start font-medium px-4 py-3.5">
                    {t(locale, 'hrStartDateLabel')}
                  </th>
                  <th className="text-start font-medium px-4 py-3.5">
                    {t(locale, 'hrLeaveReasonLabel')}
                  </th>
                  <th className="text-start font-medium px-4 py-3.5">
                    {t(locale, 'status')}
                  </th>
                  {canManageHr && (
                    <th className="text-end font-medium px-6 py-3.5">
                      {t(locale, 'actions')}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f5f5f7]">
                {state.hrLeaveRequests.length === 0 ? (
                  <tr>
                    <td
                      colSpan={canManageHr ? 6 : 5}
                      className="px-6 py-10 text-center text-[13px] text-[#86868b]"
                    >
                      {t(locale, 'hrNoLeaves')}
                    </td>
                  </tr>
                ) : (
                  state.hrLeaveRequests.map((lv) => {
                    const emp = employeeMap.get(lv.employeeId);
                    const statusColor =
                      lv.status === 'approved'
                        ? 'text-emerald-700'
                        : lv.status === 'rejected'
                          ? 'text-rose-700'
                          : 'text-amber-700';

                    return (
                      <tr key={lv.id} className="hover:bg-[#f5f5f7]/60">
                        <td className="px-6 py-4">
                          <div className="font-semibold text-[#1d1d1f]">
                            {emp ? pickText(emp.name, locale) : lv.employeeId}
                          </div>
                          {emp && (
                            <div className="text-[12px] text-[#6e6e73]">
                              {pickText(emp.department, locale)}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-4 text-[13px] text-[#424245]">
                          {t(locale, `leaveType_${lv.leaveType}` as UiKey)}
                        </td>
                        <td className="px-4 py-4 text-[13px] text-[#1d1d1f] tabular-nums whitespace-nowrap">
                          {formatDate(lv.startDate, calendar, locale)} →{' '}
                          {formatDate(lv.endDate, calendar, locale)}
                        </td>
                        <td className="px-4 py-4 text-[13px] text-[#424245] max-w-xs truncate">
                          {lv.reason}
                        </td>
                        <td className="px-4 py-4">
                          <div className={`text-[13px] font-medium ${statusColor}`}>
                            {t(locale, `leaveStatus_${lv.status}` as UiKey)}
                          </div>
                          {lv.reviewedByName && (
                            <div className="text-[11.5px] text-[#86868b]">
                              {lv.reviewedByName}
                            </div>
                          )}
                        </td>
                        {canManageHr && (
                          <td className="px-6 py-4 text-end whitespace-nowrap">
                            {lv.status === 'pending' ? (
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => void reviewLeaveRequest(lv.id, 'approved')}
                                  className="inline-flex items-center gap-1 px-3 py-1 text-[12px] font-medium text-white bg-emerald-600 rounded-full hover:bg-emerald-700"
                                >
                                  <Check className="w-3 h-3" />
                                  <span>{t(locale, 'hrApproveBtn')}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void reviewLeaveRequest(lv.id, 'rejected')}
                                  className="px-3 py-1 text-[12px] font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-full hover:bg-rose-100"
                                >
                                  {t(locale, 'hrRejectBtn')}
                                </button>
                              </div>
                            ) : (
                              <span className="text-[12px] text-[#86868b]">—</span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: New Employee */}
      {empModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setEmpModalOpen(false)}
        >
          <form
            onSubmit={handleCreateEmployee}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5">
              <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f]">
                {t(locale, 'hrNewEmployeeBtn')}
              </h3>
              <button
                type="button"
                onClick={() => setEmpModalOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'hrFullNameFaLabel')}
                </label>
                <input
                  required
                  value={nameFa}
                  onChange={(e) => setNameFa(e.target.value)}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'hrFullNameEnLabel')}
                </label>
                <input
                  required
                  dir="ltr"
                  value={nameEn}
                  onChange={(e) => setNameEn(e.target.value)}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'hrRoleFaLabel')}
                </label>
                <input
                  required
                  value={roleFa}
                  onChange={(e) => setRoleFa(e.target.value)}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'hrRoleEnLabel')}
                </label>
                <input
                  required
                  dir="ltr"
                  value={roleEn}
                  onChange={(e) => setRoleEn(e.target.value)}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'hrDeptFaLabel')}
                </label>
                <input
                  required
                  value={deptFa}
                  onChange={(e) => setDeptFa(e.target.value)}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'hrDeptEnLabel')}
                </label>
                <input
                  required
                  dir="ltr"
                  value={deptEn}
                  onChange={(e) => setDeptEn(e.target.value)}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                {t(locale, 'emailLabel')}
              </label>
              <input
                required
                type="email"
                dir="ltr"
                value={empEmail}
                onChange={(e) => setEmpEmail(e.target.value)}
                placeholder="member@company.com"
                className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEmpModalOpen(false)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={empBusy}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
              >
                {empBusy ? t(locale, 'savingEllipsis') : t(locale, 'create')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: New Leave Request */}
      {leaveModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setLeaveModalOpen(false)}
        >
          <form
            onSubmit={handleCreateLeave}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5">
              <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f]">
                {t(locale, 'hrNewLeaveBtn')}
              </h3>
              <button
                type="button"
                onClick={() => setLeaveModalOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                {t(locale, 'hrEmployeeLabel')}
              </label>
              <select
                value={leaveEmployeeId}
                onChange={(e) => setLeaveEmployeeId(e.target.value)}
                className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
              >
                {state.employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {pickText(emp.name, locale)} ({pickText(emp.department, locale)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                {t(locale, 'hrLeaveTypeLabel')}
              </label>
              <select
                value={leaveType}
                onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
              >
                {LEAVE_TYPES.map((lt) => (
                  <option key={lt} value={lt}>
                    {t(locale, `leaveType_${lt}` as UiKey)}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'hrStartDateLabel')}
                </label>
                <input
                  required
                  type="date"
                  dir="ltr"
                  value={leaveStartDate}
                  onChange={(e) => setLeaveStartDate(e.target.value)}
                  className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'hrEndDateLabel')}
                </label>
                <input
                  required
                  type="date"
                  dir="ltr"
                  value={leaveEndDate}
                  onChange={(e) => setLeaveEndDate(e.target.value)}
                  className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                {t(locale, 'hrLeaveReasonLabel')}
              </label>
              <textarea
                required
                rows={3}
                value={leaveReason}
                onChange={(e) => setLeaveReason(e.target.value)}
                className="w-full px-4 py-2.5 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[18px] focus:bg-white focus:outline-none focus:border-[#0071e3] resize-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setLeaveModalOpen(false)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={leaveBusy || !leaveReason.trim()}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
              >
                {leaveBusy ? t(locale, 'savingEllipsis') : t(locale, 'create')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
