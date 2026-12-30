import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Banknote,
  Building2,
  Calculator,
  CalendarPlus,
  Check,
  Clock,
  Copy,
  Download,
  Edit3,
  FileText,
  Link2,
  MailCheck,
  Plus,
  Printer,
  Trash2,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { resolveShareableAppOrigin } from '../../lib/desktopBridge';
import { downloadCsvRows } from '../../lib/exportCsv';
import { formatDate, formatMoney, formatNumber, pickText } from '../../lib/format';
import { t, tRoleName, type UiKey } from '../../lib/i18n';
import type { HrTab } from '../../lib/navigation';
import {
  PERMISSION_GROUPS,
  getPermissionsForWorkspaceRole,
} from '../../lib/permissions';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type {
  CommissionTier,
  CommissionTierMode,
  CompensationModelType,
  Employee,
  HrCompensationPlan,
  HrDepartment,
  HrPayslip,
  LeaveDurationUnit,
  LeaveType,
  PermissionKey,
  WorkspaceRole,
} from '../../types/os';
import { CollapsibleFilterBar } from '../ui/CollapsibleFilterBar';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { DatePicker } from '../ui/DatePicker';
import { PrintableReportModal } from '../ui/PrintableReportModal';
import { ResponsiveDataView } from '../ui/ResponsiveDataView';
import { EmployeeDetailDrawer } from './EmployeeDetailDrawer';
import { PayslipPrintModal } from './PayslipPrintModal';

interface HrViewProps {
  activeTab?: HrTab;
  onTabChange?: (tab: HrTab) => void;
  initialEntityId?: string | null;
  onClearInitialEntity?: () => void;
}

const LEAVE_TYPES: LeaveType[] = ['annual', 'sick', 'remote', 'unpaid'];
const EMP_STATUSES = ['active', 'on_leave', 'inactive'] as const;
const COMP_TYPES: CompensationModelType[] = [
  'fixed',
  'fixed_plus_commission',
  'commission_only',
];
const COMM_MODES: CommissionTierMode[] = ['marginal', 'non_marginal', 'flat'];

export interface TierBreakdownRow {
  tier: CommissionTier;
  eligibleSalesUsd: number;
  commissionUsd: number;
  isReached: boolean;
}

export interface CompensationCalculationResult {
  baseSalaryUsd: number;
  commissionUsd: number;
  grossPayUsd: number;
  breakdown: TierBreakdownRow[];
}

export function calculateCompensationPayout(params: {
  compensationType: CompensationModelType;
  commissionTierMode: CommissionTierMode;
  baseSalaryUsd: number;
  flatCommissionPercent: number;
  tiers: CommissionTier[];
  salesVolumeUsd: number;
}): CompensationCalculationResult {
  const sales = Math.max(0, Number(params.salesVolumeUsd) || 0);
  const baseSalaryUsd =
    params.compensationType === 'commission_only'
      ? 0
      : Math.max(0, Number(params.baseSalaryUsd) || 0);

  if (params.compensationType === 'fixed') {
    return {
      baseSalaryUsd,
      commissionUsd: 0,
      grossPayUsd: baseSalaryUsd,
      breakdown: [],
    };
  }

  const sortedTiers = [...(params.tiers || [])].sort(
    (a, b) => a.minSalesUsd - b.minSalesUsd,
  );

  if (params.commissionTierMode === 'flat' || sortedTiers.length === 0) {
    const rate = Math.max(0, Number(params.flatCommissionPercent) || 0);
    const commissionUsd = Number(((sales * rate) / 100).toFixed(2));
    return {
      baseSalaryUsd,
      commissionUsd,
      grossPayUsd: Number((baseSalaryUsd + commissionUsd).toFixed(2)),
      breakdown: [
        {
          tier: {
            id: 'flat-tier',
            minSalesUsd: 0,
            maxSalesUsd: null,
            ratePercent: rate,
          },
          eligibleSalesUsd: sales,
          commissionUsd,
          isReached: sales > 0,
        },
      ],
    };
  }

  if (params.commissionTierMode === 'non_marginal') {
    // Whole-volume slab: highest tier whose minSalesUsd <= sales applies its rate to total sales
    let reachedIndex = -1;
    for (let i = 0; i < sortedTiers.length; i++) {
      if (sales >= sortedTiers[i].minSalesUsd && sales > 0) {
        reachedIndex = i;
      }
    }
    const breakdown: TierBreakdownRow[] = sortedTiers.map((tier, idx) => {
      const isReached = idx === reachedIndex;
      const eligibleSalesUsd = isReached ? sales : 0;
      const commissionUsd = isReached
        ? Number(((sales * tier.ratePercent) / 100).toFixed(2))
        : 0;
      return {
        tier,
        eligibleSalesUsd,
        commissionUsd,
        isReached,
      };
    });
    const totalComm = breakdown.reduce((sum, r) => sum + r.commissionUsd, 0);
    return {
      baseSalaryUsd,
      commissionUsd: Number(totalComm.toFixed(2)),
      grossPayUsd: Number((baseSalaryUsd + totalComm).toFixed(2)),
      breakdown,
    };
  }

  // Marginal / Progressive brackets: each tier applies only to the portion of sales inside [minSalesUsd, maxSalesUsd]
  const breakdown: TierBreakdownRow[] = sortedTiers.map((tier) => {
    if (sales <= tier.minSalesUsd) {
      return {
        tier,
        eligibleSalesUsd: 0,
        commissionUsd: 0,
        isReached: false,
      };
    }
    const upperCap =
      tier.maxSalesUsd !== null && tier.maxSalesUsd !== undefined
        ? Math.min(sales, tier.maxSalesUsd)
        : sales;
    const eligibleSalesUsd = Math.max(0, Number((upperCap - tier.minSalesUsd).toFixed(2)));
    const commissionUsd = Number(((eligibleSalesUsd * tier.ratePercent) / 100).toFixed(2));
    return {
      tier,
      eligibleSalesUsd,
      commissionUsd,
      isReached: eligibleSalesUsd > 0,
    };
  });

  const totalComm = breakdown.reduce((sum, r) => sum + r.commissionUsd, 0);
  return {
    baseSalaryUsd,
    commissionUsd: Number(totalComm.toFixed(2)),
    grossPayUsd: Number((baseSalaryUsd + totalComm).toFixed(2)),
    breakdown,
  };
}

function createDefaultTiers(): CommissionTier[] {
  return [
    { id: 'tier-1', minSalesUsd: 0, maxSalesUsd: 10000, ratePercent: 3 },
    { id: 'tier-2', minSalesUsd: 10000, maxSalesUsd: 30000, ratePercent: 6 },
    { id: 'tier-3', minSalesUsd: 30000, maxSalesUsd: null, ratePercent: 10 },
  ];
}

const INVITABLE_WORKSPACE_ROLES: WorkspaceRole[] = [
  'owner',
  'admin',
  'manager',
  'member',
  'viewer',
];

export function HrView({
  activeTab,
  onTabChange,
  initialEntityId,
  onClearInitialEntity,
}: HrViewProps) {
  const {
    state,
    user,
    hasPermission,
    createEmployeeWithInvite,
    inviteEmployee,
    updateEmployee,
    deleteEmployee,
    createDepartment,
    updateDepartment,
    deleteDepartment,
    createCompensationPlan,
    updateCompensationPlan,
    deleteCompensationPlan,
    createLeaveRequest,
    reviewLeaveRequest,
    createSalaryAdvance,
    reviewSalaryAdvance,
    paySalaryAdvance,
    createPayslip,
    payPayslip,
    deletePayslip,
  } = useWorkspace();

  const { locale, calendar, currency } = state.config;
  const [internalTab, setInternalTab] = useState<HrTab>('employees');
  const tab: HrTab = activeTab ?? internalTab;
  const handleSelectTab = (nextTab: HrTab) => {
    setInternalTab(nextTab);
    onTabChange?.(nextTab);
  };

  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{
    kind: 'employee' | 'department' | 'plan' | 'payslip';
    id: string;
    label: string;
  } | null>(null);
  const [empSearch, setEmpSearch] = useState('');
  const [empDeptFilter, setEmpDeptFilter] = useState<string>('all');
  const [empStatusFilter, setEmpStatusFilter] = useState<
    'all' | 'active' | 'on_leave' | 'inactive'
  >('all');
  const [hrReportModal, setHrReportModal] = useState<'employees' | 'payslips' | null>(
    null,
  );

  useEffect(() => {
    if (!initialEntityId) return;
    handleSelectTab('employees');
    setSelectedEmployeeId(initialEntityId);
    onClearInitialEntity?.();
  }, [initialEntityId]);

  const selectedEmployee = useMemo(
    () =>
      selectedEmployeeId
        ? state.employees.find((e) => e.id === selectedEmployeeId) ?? null
        : null,
    [selectedEmployeeId, state.employees],
  );

  const filteredEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return state.employees.filter((emp) => {
      if (empStatusFilter !== 'all' && emp.status !== empStatusFilter) return false;
      if (empDeptFilter !== 'all' && emp.departmentId !== empDeptFilter) return false;
      if (!q) return true;
      return (
        emp.name.fa.toLowerCase().includes(q) ||
        emp.name.en.toLowerCase().includes(q) ||
        (emp.employeeCode ?? '').toLowerCase().includes(q) ||
        emp.email.toLowerCase().includes(q) ||
        emp.role.fa.toLowerCase().includes(q) ||
        emp.role.en.toLowerCase().includes(q)
      );
    });
  }, [state.employees, empSearch, empDeptFilter, empStatusFilter]);

  const canManageHr = hasPermission('hr:write');
  const canInviteMembers = hasPermission('members:manage');
  const assignableRoles = INVITABLE_WORKSPACE_ROLES.filter(
    (r) => user?.role === 'owner' || r !== 'owner',
  );

  const departments = state.hrDepartments ?? [];
  const customRoles = state.hrCustomRoles ?? [];
  const compensationPlans = state.hrCompensationPlans ?? [];
  const salaryAdvances = state.hrSalaryAdvances ?? [];
  const payslips = state.hrPayslips ?? [];

  const employeeMap = useMemo(
    () => new Map(state.employees.map((e) => [e.id, e])),
    [state.employees],
  );
  const departmentMap = useMemo(
    () => new Map(departments.map((d) => [d.id, d])),
    [departments],
  );
  const customRoleMap = useMemo(
    () => new Map(customRoles.map((r) => [r.id, r])),
    [customRoles],
  );

  // Compute leave usage (days) per employee for approved leaves
  const leaveUsageByEmployee = useMemo(() => {
    const usage = new Map<string, number>();
    for (const lv of state.hrLeaveRequests) {
      if (lv.status !== 'approved') continue;
      const prev = usage.get(lv.employeeId) ?? 0;
      if (lv.durationUnit === 'hourly') {
        const hrs = Math.max(0.5, Number(lv.hoursCount) || 2);
        usage.set(lv.employeeId, Number((prev + hrs / 8).toFixed(2)));
      } else {
        const startMs = new Date(lv.startDate).getTime();
        const endMs = new Date(lv.endDate || lv.startDate).getTime();
        const diffDays =
          !Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs >= startMs
            ? Math.round((endMs - startMs) / 86400000) + 1
            : 1;
        usage.set(lv.employeeId, Number((prev + diffDays).toFixed(2)));
      }
    }
    return usage;
  }, [state.hrLeaveRequests]);

  // Compute paid salary advances per employee
  const paidAdvancesByEmployee = useMemo(() => {
    const map = new Map<string, number>();
    for (const adv of salaryAdvances) {
      if (adv.status !== 'paid') continue;
      map.set(
        adv.employeeId,
        Number(((map.get(adv.employeeId) ?? 0) + adv.amountUsd).toFixed(2)),
      );
    }
    return map;
  }, [salaryAdvances]);

  // Compute compensation payout per employee
  const employeePayouts = useMemo(() => {
    const map = new Map<
      string,
      CompensationCalculationResult & {
        paidAdvanceUsd: number;
        netPayableUsd: number;
      }
    >();
    for (const emp of state.employees) {
      const calc = calculateCompensationPayout({
        compensationType: emp.compensationType ?? 'fixed',
        commissionTierMode: emp.commissionTierMode ?? 'marginal',
        baseSalaryUsd: emp.baseSalaryUsd ?? 0,
        flatCommissionPercent: emp.flatCommissionPercent ?? 0,
        tiers: emp.commissionTiers ?? [],
        salesVolumeUsd: emp.monthlySalesVolumeUsd ?? 0,
      });
      const paidAdvanceUsd = paidAdvancesByEmployee.get(emp.id) ?? 0;
      const netPayableUsd = Math.max(
        0,
        Number((calc.grossPayUsd - paidAdvanceUsd).toFixed(2)),
      );
      map.set(emp.id, {
        ...calc,
        paidAdvanceUsd,
        netPayableUsd,
      });
    }
    return map;
  }, [state.employees, paidAdvancesByEmployee]);

  // Executive KPIs
  const kpiMetrics = useMemo(() => {
    const activeCount = state.employees.filter((e) => e.status === 'active').length;
    let totalGrossPayrollUsd = 0;
    let totalCommissionUsd = 0;
    let totalRemainingQuotaDays = 0;

    for (const emp of state.employees) {
      const p = employeePayouts.get(emp.id);
      if (p && emp.status !== 'inactive') {
        totalGrossPayrollUsd += p.grossPayUsd;
        totalCommissionUsd += p.commissionUsd;
      }
      const quota = emp.annualLeaveQuotaDays ?? 26;
      const used = leaveUsageByEmployee.get(emp.id) ?? 0;
      totalRemainingQuotaDays += Math.max(0, quota - used);
    }

    const avgRemainingQuota =
      state.employees.length > 0
        ? Number((totalRemainingQuotaDays / state.employees.length).toFixed(1))
        : 26;
    const pendingLeavesCount = state.hrLeaveRequests.filter(
      (l) => l.status === 'pending',
    ).length;
    const pendingAdvancesCount = salaryAdvances.filter(
      (a) => a.status === 'pending' || a.status === 'approved',
    ).length;
    const totalDisbursedAdvancesUsd = salaryAdvances
      .filter((a) => a.status === 'paid')
      .reduce((s, a) => s + a.amountUsd, 0);

    return {
      activeCount,
      deptCount: departments.length,
      totalGrossPayrollUsd,
      totalCommissionUsd,
      pendingLeavesCount,
      avgRemainingQuota,
      pendingAdvancesCount,
      totalDisbursedAdvancesUsd,
    };
  }, [
    state.employees,
    departments.length,
    employeePayouts,
    leaveUsageByEmployee,
    state.hrLeaveRequests,
    salaryAdvances,
  ]);

  // --- Employee Create / Full Edit Modal State ---
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmployeeId, setEditingEmployeeId] = useState<string | null>(null);
  const [empName, setEmpName] = useState('');
  const [empCode, setEmpCode] = useState('');
  const [empRole, setEmpRole] = useState('');
  const [empDepartmentId, setEmpDepartmentId] = useState<string>('');
  const [empDeptManual, setEmpDeptManual] = useState('');
  const [empEmail, setEmpEmail] = useState('');
  const [empPhone, setEmpPhone] = useState('');
  const [empStatus, setEmpStatus] = useState<'active' | 'on_leave' | 'inactive'>('active');
  const [empLeaveQuota, setEmpLeaveQuota] = useState(26);
  const [empCustomRoleId, setEmpCustomRoleId] = useState<string>('');
  const [empCustomPermissions, setEmpCustomPermissions] = useState<PermissionKey[]>([]);
  const [empCompPlanId, setEmpCompPlanId] = useState<string>('');
  const [empCompType, setEmpCompType] = useState<CompensationModelType>('fixed');
  const [empCommMode, setEmpCommMode] = useState<CommissionTierMode>('marginal');
  const [empBaseSalaryUsd, setEmpBaseSalaryUsd] = useState(1800);
  const [empFlatCommPercent, setEmpFlatCommPercent] = useState(5);
  const [empCommTiers, setEmpCommTiers] = useState<CommissionTier[]>(createDefaultTiers);
  const [empMonthlySalesUsd, setEmpMonthlySalesUsd] = useState(0);
  const [empSendInvite, setEmpSendInvite] = useState(false);
  const [empInviteRole, setEmpInviteRole] = useState<WorkspaceRole>('member');
  const [empBusy, setEmpBusy] = useState(false);

  // Unified HR -> Workspace Invite Link Banner & Quick Invite Modal
  const [generatedHrInvite, setGeneratedHrInvite] = useState<{
    email: string;
    role: WorkspaceRole;
    token: string;
    url: string;
    emailDelivered: boolean;
  } | null>(null);
  const [copiedInviteField, setCopiedInviteField] = useState<'url' | 'code' | null>(
    null,
  );
  const [inviteModalEmp, setInviteModalEmp] = useState<Employee | null>(null);
  const [inviteModalRole, setInviteModalRole] = useState<WorkspaceRole>('member');
  const [inviteModalBusy, setInviteModalBusy] = useState(false);

  const handleCopyInvite = async (value: string, field: 'url' | 'code') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedInviteField(field);
      setTimeout(() => setCopiedInviteField(null), 1800);
    } catch {
      // Clipboard blocked in restricted iframe
    }
  };

  const openInviteEmployeeModal = (emp: Employee) => {
    setInviteModalEmp(emp);
    setInviteModalRole(
      emp.access?.workspaceRole && assignableRoles.includes(emp.access.workspaceRole)
        ? emp.access.workspaceRole
        : 'member',
    );
  };

  const handleSubmitInviteEmployeeModal = async (e: FormEvent) => {
    e.preventDefault();
    if (!inviteModalEmp) return;
    setInviteModalBusy(true);
    const inv = await inviteEmployee(inviteModalEmp.id, inviteModalRole);
    setInviteModalBusy(false);
    if (inv) {
      const { origin } = await resolveShareableAppOrigin();
      setGeneratedHrInvite({
        email: inv.inviteEmail,
        role: inv.inviteRole,
        token: inv.inviteToken,
        url: `${origin}/?invite=${encodeURIComponent(inv.inviteToken)}`,
        emailDelivered: inv.emailDelivered,
      });
      setInviteModalEmp(null);
    }
  };

  const openCreateEmployeeModal = () => {
    setEditingEmployeeId(null);
    setEmpName('');
    setEmpCode(`EMP-${101 + state.employees.length}`);
    setEmpRole('');
    setEmpDepartmentId(departments[0]?.id ?? '');
    setEmpDeptManual('');
    setEmpEmail('');
    setEmpPhone('');
    setEmpStatus('active');
    setEmpLeaveQuota(26);
    setEmpCustomRoleId('');
    setEmpCustomPermissions([]);
    setEmpCompPlanId(compensationPlans[0]?.id ?? '');
    if (compensationPlans[0]) {
      const plan = compensationPlans[0];
      setEmpCompType(plan.modelType);
      setEmpCommMode(plan.tierMode);
      setEmpBaseSalaryUsd(plan.defaultBaseSalaryUsd);
      setEmpFlatCommPercent(plan.flatCommissionPercent);
      setEmpCommTiers(plan.tiers.length > 0 ? plan.tiers : createDefaultTiers());
    } else {
      setEmpCompType('fixed');
      setEmpCommMode('marginal');
      setEmpBaseSalaryUsd(1800);
      setEmpFlatCommPercent(5);
      setEmpCommTiers(createDefaultTiers());
    }
    setEmpMonthlySalesUsd(0);
    setEmpSendInvite(false);
    setEmpInviteRole('member');
    setEmpModalOpen(true);
  };

  const openEditEmployeeModal = (emp: Employee) => {
    setEditingEmployeeId(emp.id);
    setEmpName(pickText(emp.name, locale));
    setEmpCode(emp.employeeCode || '');
    setEmpRole(pickText(emp.role, locale));
    setEmpDepartmentId(emp.departmentId ?? '');
    setEmpDeptManual(pickText(emp.department, locale));
    setEmpEmail(emp.email);
    setEmpPhone(emp.phone || '');
    setEmpStatus(emp.status);
    setEmpLeaveQuota(emp.annualLeaveQuotaDays ?? 26);
    setEmpCustomRoleId(emp.customRoleId ?? '');
    setEmpCustomPermissions(emp.customPermissions ?? []);
    setEmpCompPlanId(emp.compensationPlanId ?? '');
    setEmpCompType(emp.compensationType ?? 'fixed');
    setEmpCommMode(emp.commissionTierMode ?? 'marginal');
    setEmpBaseSalaryUsd(emp.baseSalaryUsd ?? 0);
    setEmpFlatCommPercent(emp.flatCommissionPercent ?? 0);
    setEmpCommTiers(
      emp.commissionTiers && emp.commissionTiers.length > 0
        ? emp.commissionTiers
        : createDefaultTiers(),
    );
    setEmpMonthlySalesUsd(emp.monthlySalesVolumeUsd ?? 0);
    setEmpSendInvite(false);
    setEmpInviteRole('member');
    setEmpModalOpen(true);
  };

  const handleApplyCompPlanToEmployeeForm = (planId: string) => {
    setEmpCompPlanId(planId);
    const plan = compensationPlans.find((p) => p.id === planId);
    if (!plan) return;
    setEmpCompType(plan.modelType);
    setEmpCommMode(plan.tierMode);
    setEmpBaseSalaryUsd(plan.defaultBaseSalaryUsd);
    setEmpFlatCommPercent(plan.flatCommissionPercent);
    if (plan.tiers.length > 0) {
      setEmpCommTiers(plan.tiers.map((tItem) => ({ ...tItem })));
    }
  };

  const toggleEmployeePermission = (perm: PermissionKey) => {
    setEmpCustomPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm],
    );
  };

  const handleSaveEmployee = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = empName.trim();
    const trimmedRole = empRole.trim();
    const selectedDept = empDepartmentId ? departmentMap.get(empDepartmentId) : undefined;
    const deptFa = selectedDept ? selectedDept.name.fa : empDeptManual.trim() || trimmedRole;
    const deptEn = selectedDept ? selectedDept.name.en : empDeptManual.trim() || trimmedRole;
    if (!trimmedName || !trimmedRole || !empEmail.trim()) return;

    setEmpBusy(true);
    const payload = {
      nameFa: trimmedName,
      nameEn: trimmedName,
      employeeCode: empCode.trim() || undefined,
      roleFa: trimmedRole,
      roleEn: trimmedRole,
      departmentFa: deptFa,
      departmentEn: deptEn,
      departmentId: empDepartmentId || null,
      email: empEmail.trim(),
      phone: empPhone.trim(),
      status: empStatus,
      customRoleId: empCustomRoleId || null,
      customPermissions: empCustomPermissions,
      compensationPlanId: empCompPlanId || null,
      compensationType: empCompType,
      commissionTierMode: empCommMode,
      baseSalaryUsd: Number(empBaseSalaryUsd) || 0,
      flatCommissionPercent: Number(empFlatCommPercent) || 0,
      commissionTiers: empCommTiers,
      monthlySalesVolumeUsd: Number(empMonthlySalesUsd) || 0,
      annualLeaveQuotaDays: Number(empLeaveQuota) || 26,
    };

    if (editingEmployeeId) {
      const ok = await updateEmployee(editingEmployeeId, payload);
      setEmpBusy(false);
      if (ok) {
        setEmpModalOpen(false);
      }
      return;
    }

    const res = await createEmployeeWithInvite({
      ...payload,
      sendInvite: canInviteMembers && empSendInvite,
      inviteRole: empInviteRole,
    });
    setEmpBusy(false);
    if (res.ok) {
      setEmpModalOpen(false);
      if (res.invite) {
        const { origin } = await resolveShareableAppOrigin();
        setGeneratedHrInvite({
          email: res.invite.inviteEmail,
          role: res.invite.inviteRole,
          token: res.invite.inviteToken,
          url: `${origin}/?invite=${encodeURIComponent(res.invite.inviteToken)}`,
          emailDelivered: res.invite.emailDelivered,
        });
      }
    }
  };

  // --- Department Modal State ---
  const [deptModalOpen, setDeptModalOpen] = useState(false);
  const [editingDeptId, setEditingDeptId] = useState<string | null>(null);
  const [deptCode, setDeptCode] = useState('');
  const [deptName, setDeptName] = useState('');
  const [deptManagerId, setDeptManagerId] = useState<string>('');
  const [deptDesc, setDeptDesc] = useState('');
  const [deptBusy, setDeptBusy] = useState(false);

  const openCreateDeptModal = () => {
    setEditingDeptId(null);
    setDeptCode('');
    setDeptName('');
    setDeptManagerId('');
    setDeptDesc('');
    setDeptModalOpen(true);
  };

  const openEditDeptModal = (dept: HrDepartment) => {
    setEditingDeptId(dept.id);
    setDeptCode(dept.code);
    setDeptName(pickText(dept.name, locale));
    setDeptManagerId(dept.managerEmployeeId ?? '');
    setDeptDesc(dept.description ?? '');
    setDeptModalOpen(true);
  };

  const handleSaveDepartment = async (e: FormEvent) => {
    e.preventDefault();
    if (!deptCode.trim() || !deptName.trim()) return;
    setDeptBusy(true);
    const payload = {
      code: deptCode.trim().toUpperCase(),
      nameFa: deptName.trim(),
      nameEn: deptName.trim(),
      managerEmployeeId: deptManagerId || null,
      descriptionFa: deptDesc.trim(),
      descriptionEn: deptDesc.trim(),
    };
    const ok = editingDeptId
      ? await updateDepartment(editingDeptId, payload)
      : await createDepartment(payload);
    setDeptBusy(false);
    if (ok) {
      setDeptModalOpen(false);
    }
  };

  // --- Compensation Plan Modal & Interactive Simulator State ---
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [planName, setPlanName] = useState('');
  const [planCompType, setPlanCompType] =
    useState<CompensationModelType>('fixed_plus_commission');
  const [planCommMode, setPlanCommMode] = useState<CommissionTierMode>('marginal');
  const [planBaseSalaryUsd, setPlanBaseSalaryUsd] = useState(1400);
  const [planFlatCommPercent, setPlanFlatCommPercent] = useState(5);
  const [planTiers, setPlanTiers] = useState<CommissionTier[]>(createDefaultTiers);
  const [planBusy, setPlanBusy] = useState(false);

  const [simTargetId, setSimTargetId] = useState<string>('');
  const [simSalesVolumeUsd, setSimSalesVolumeUsd] = useState<number>(28000);

  const openCreatePlanModal = () => {
    setEditingPlanId(null);
    setPlanName('');
    setPlanCompType('fixed_plus_commission');
    setPlanCommMode('marginal');
    setPlanBaseSalaryUsd(1400);
    setPlanFlatCommPercent(5);
    setPlanTiers(createDefaultTiers());
    setPlanModalOpen(true);
  };

  const openEditPlanModal = (plan: HrCompensationPlan) => {
    setEditingPlanId(plan.id);
    setPlanName(pickText(plan.name, locale));
    setPlanCompType(plan.modelType);
    setPlanCommMode(plan.tierMode);
    setPlanBaseSalaryUsd(plan.defaultBaseSalaryUsd);
    setPlanFlatCommPercent(plan.flatCommissionPercent);
    setPlanTiers(plan.tiers.length > 0 ? plan.tiers : createDefaultTiers());
    setPlanModalOpen(true);
  };

  const handleSaveCompPlan = async (e: FormEvent) => {
    e.preventDefault();
    if (!planName.trim()) return;
    setPlanBusy(true);
    const payload = {
      nameFa: planName.trim(),
      nameEn: planName.trim(),
      compensationType: planCompType,
      commissionTierMode: planCommMode,
      baseSalaryUsd: Number(planBaseSalaryUsd) || 0,
      flatCommissionPercent: Number(planFlatCommPercent) || 0,
      tiers: planTiers,
    };
    const ok = editingPlanId
      ? await updateCompensationPlan(editingPlanId, payload)
      : await createCompensationPlan(payload);
    setPlanBusy(false);
    if (ok) {
      setPlanModalOpen(false);
    }
  };

  // Live Simulator Calculation (compares active formula & marginal vs non-marginal)
  const activeSimConfig = useMemo(() => {
    if (simTargetId.startsWith('emp:')) {
      const emp = employeeMap.get(simTargetId.slice(4));
      if (emp) {
        return {
          label: pickText(emp.name, locale),
          compensationType: emp.compensationType ?? 'fixed',
          commissionTierMode: emp.commissionTierMode ?? 'marginal',
          baseSalaryUsd: emp.baseSalaryUsd ?? 0,
          flatCommissionPercent: emp.flatCommissionPercent ?? 0,
          tiers:
            emp.commissionTiers && emp.commissionTiers.length > 0
              ? emp.commissionTiers
              : createDefaultTiers(),
        };
      }
    }
    const plan =
      compensationPlans.find((p) => `plan:${p.id}` === simTargetId) ??
      compensationPlans.find((p) => p.modelType !== 'fixed') ??
      compensationPlans[0];

    if (plan) {
      return {
        label: pickText(plan.name, locale),
        compensationType: plan.modelType,
        commissionTierMode: plan.tierMode,
        baseSalaryUsd: plan.defaultBaseSalaryUsd,
        flatCommissionPercent: plan.flatCommissionPercent,
        tiers: plan.tiers.length > 0 ? plan.tiers : createDefaultTiers(),
      };
    }

    return {
      label: t(locale, 'hrCompType_fixed_plus_commission'),
      compensationType: 'fixed_plus_commission' as CompensationModelType,
      commissionTierMode: 'marginal' as CommissionTierMode,
      baseSalaryUsd: 1400,
      flatCommissionPercent: 5,
      tiers: createDefaultTiers(),
    };
  }, [simTargetId, employeeMap, compensationPlans, locale]);

  const simulatedResult = useMemo(
    () =>
      calculateCompensationPayout({
        ...activeSimConfig,
        salesVolumeUsd: simSalesVolumeUsd,
      }),
    [activeSimConfig, simSalesVolumeUsd],
  );

  // --- Leave Request Modal State (Daily & Hourly) ---
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [leaveEmployeeId, setLeaveEmployeeId] = useState(
    state.employees[0]?.id ?? '',
  );
  const [leaveType, setLeaveType] = useState<LeaveType>('annual');
  const [leaveDurationUnit, setLeaveDurationUnit] =
    useState<LeaveDurationUnit>('daily');
  const [leaveStartDate, setLeaveStartDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [leaveEndDate, setLeaveEndDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [leaveStartTime, setLeaveStartTime] = useState('09:00');
  const [leaveEndTime, setLeaveEndTime] = useState('12:00');
  const [leaveHoursCount, setLeaveHoursCount] = useState(3);
  const [leaveReason, setLeaveReason] = useState('');
  const [leaveBusy, setLeaveBusy] = useState(false);

  const handleTimeChange = (nextStart: string, nextEnd: string) => {
    setLeaveStartTime(nextStart);
    setLeaveEndTime(nextEnd);
    const [sh, sm] = nextStart.split(':').map(Number);
    const [eh, em] = nextEnd.split(':').map(Number);
    if (!Number.isNaN(sh) && !Number.isNaN(eh)) {
      const diff = (eh * 60 + (em || 0) - (sh * 60 + (sm || 0))) / 60;
      if (diff > 0) {
        setLeaveHoursCount(Number(diff.toFixed(1)));
      }
    }
  };

  const handleCreateLeave = async (e: FormEvent) => {
    e.preventDefault();
    const targetEmp = leaveEmployeeId || state.employees[0]?.id;
    if (!targetEmp || !leaveStartDate || !leaveReason.trim()) return;
    setLeaveBusy(true);
    const ok = await createLeaveRequest({
      employeeId: targetEmp,
      leaveType,
      durationUnit: leaveDurationUnit,
      startDate: leaveStartDate,
      endDate: leaveDurationUnit === 'hourly' ? leaveStartDate : leaveEndDate,
      startTime: leaveDurationUnit === 'hourly' ? leaveStartTime : undefined,
      endTime: leaveDurationUnit === 'hourly' ? leaveEndTime : undefined,
      hoursCount: leaveDurationUnit === 'hourly' ? Number(leaveHoursCount) || 2 : undefined,
      reason: leaveReason.trim(),
    });
    setLeaveBusy(false);
    if (ok) {
      setLeaveReason('');
      setLeaveModalOpen(false);
    }
  };

  // --- Salary Advance Modal State ---
  const [advModalOpen, setAdvModalOpen] = useState(false);
  const [advEmployeeId, setAdvEmployeeId] = useState(state.employees[0]?.id ?? '');
  const [advAmountUsd, setAdvAmountUsd] = useState(400);
  const [advRepaymentMonth, setAdvRepaymentMonth] = useState(() =>
    new Date().toISOString().slice(0, 7),
  );
  const [advReason, setAdvReason] = useState('');
  const [advBusy, setAdvBusy] = useState(false);

  const handleCreateSalaryAdvance = async (e: FormEvent) => {
    e.preventDefault();
    const targetEmp = advEmployeeId || state.employees[0]?.id;
    if (!targetEmp || advAmountUsd <= 0 || !advReason.trim() || !advRepaymentMonth.trim()) {
      return;
    }
    setAdvBusy(true);
    const ok = await createSalaryAdvance({
      employeeId: targetEmp,
      amountUsd: Number(advAmountUsd),
      repaymentMonth: advRepaymentMonth.trim(),
      reason: advReason.trim(),
    });
    setAdvBusy(false);
    if (ok) {
      setAdvReason('');
      setAdvModalOpen(false);
    }
  };

  // --- Payslip Issuance & Voucher Modal State ---
  const [payslipModalOpen, setPayslipModalOpen] = useState(false);
  const [psEmployeeId, setPsEmployeeId] = useState(state.employees[0]?.id ?? '');
  const [psPeriodLabel, setPsPeriodLabel] = useState(() =>
    new Date().toISOString().slice(0, 7),
  );
  const [psBaseSalaryUsd, setPsBaseSalaryUsd] = useState(1800);
  const [psSalesVolumeUsd, setPsSalesVolumeUsd] = useState(0);
  const [psCommissionUsd, setPsCommissionUsd] = useState(0);
  const [psBonusUsd, setPsBonusUsd] = useState(0);
  const [psAdvanceDeductionUsd, setPsAdvanceDeductionUsd] = useState(0);
  const [psOtherDeductionUsd, setPsOtherDeductionUsd] = useState(0);
  const [psNotes, setPsNotes] = useState('');
  const [psBusy, setPsBusy] = useState(false);
  const [batchBusy, setBatchBusy] = useState(false);
  const [viewingPayslip, setViewingPayslip] = useState<HrPayslip | null>(null);

  const syncPayslipDraftForEmployee = (empId: string) => {
    setPsEmployeeId(empId);
    const emp = employeeMap.get(empId);
    const payout = employeePayouts.get(empId);
    if (emp && payout) {
      setPsBaseSalaryUsd(payout.baseSalaryUsd);
      setPsSalesVolumeUsd(emp.monthlySalesVolumeUsd ?? 0);
      setPsCommissionUsd(payout.commissionUsd);
      setPsBonusUsd(0);
      setPsAdvanceDeductionUsd(payout.paidAdvanceUsd);
      setPsOtherDeductionUsd(Number((payout.grossPayUsd * 0.07).toFixed(2)));
    }
  };

  const openSinglePayslipModal = (preselectedEmpId?: string) => {
    const targetId = preselectedEmpId || state.employees[0]?.id || '';
    syncPayslipDraftForEmployee(targetId);
    setPsNotes('');
    setPayslipModalOpen(true);
  };

  const handleIssueSinglePayslip = async (e: FormEvent) => {
    e.preventDefault();
    if (!psEmployeeId || !psPeriodLabel.trim()) return;
    setPsBusy(true);
    const ok = await createPayslip({
      employeeId: psEmployeeId,
      periodLabel: psPeriodLabel.trim(),
      baseSalaryUsd: Number(psBaseSalaryUsd) || 0,
      salesVolumeUsd: Number(psSalesVolumeUsd) || 0,
      commissionUsd: Number(psCommissionUsd) || 0,
      bonusUsd: Number(psBonusUsd) || 0,
      advanceDeductionUsd: Number(psAdvanceDeductionUsd) || 0,
      otherDeductionUsd: Number(psOtherDeductionUsd) || 0,
      notes: psNotes.trim() || undefined,
    });
    setPsBusy(false);
    if (ok) {
      setPayslipModalOpen(false);
    }
  };

  const handleBatchIssuePayslips = async () => {
    if (batchBusy || state.employees.length === 0) return;
    setBatchBusy(true);
    await createPayslip({
      periodLabel: psPeriodLabel.trim() || new Date().toISOString().slice(0, 7),
      batchAllActive: true,
    });
    setBatchBusy(false);
  };

  return (
    <div className="space-y-6">
      {/* Header & Primary Action */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-[20px] font-semibold text-[#1d1d1f] tracking-tight dark:text-[#f5f5f7]">
            {t(locale, 'hrTitle')}
          </h2>
          <p className="text-[14px] text-[#6e6e73] dark:text-[#a1a1a6]">{t(locale, 'hrSubtitle')}</p>
        </div>

        {canManageHr && (
          <div className="flex flex-wrap items-center gap-2">
            {tab === 'employees' && (
              <button
                type="button"
                onClick={openCreateEmployeeModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] transition-all whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                <span>{t(locale, 'hrNewEmployeeBtn')}</span>
              </button>
            )}
            {tab === 'departments' && (
              <button
                type="button"
                onClick={openCreateDeptModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] transition-all whitespace-nowrap"
              >
                <Building2 className="h-4 w-4" />
                <span>{t(locale, 'hrNewDepartmentBtn')}</span>
              </button>
            )}
            {tab === 'compensation' && (
              <button
                type="button"
                onClick={openCreatePlanModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] transition-all whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                <span>{t(locale, 'hrNewCompPlanBtn')}</span>
              </button>
            )}
            {tab === 'payslips' && (
              <>
                <button
                  type="button"
                  disabled={state.employees.length === 0}
                  onClick={() => openSinglePayslipModal()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] disabled:opacity-50 transition-all whitespace-nowrap"
                >
                  <FileText className="h-4 w-4" />
                  <span>{t(locale, 'hrIssueSinglePayslipBtn')}</span>
                </button>
                <button
                  type="button"
                  disabled={batchBusy || state.employees.length === 0}
                  onClick={() => void handleBatchIssuePayslips()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:bg-[#f5f5f7] active:scale-[0.98] disabled:opacity-50 transition-all whitespace-nowrap dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:bg-[#2c2c2e]"
                >
                  <Calculator className="h-4 w-4 text-[#0071e3] dark:text-[#2997ff]" />
                  <span>
                    {batchBusy
                      ? t(locale, 'savingEllipsis')
                      : t(locale, 'hrIssueBatchPayslipsBtn')}
                  </span>
                </button>
              </>
            )}
            {tab === 'leaves' && (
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
            {tab === 'advances' && (
              <button
                type="button"
                disabled={state.employees.length === 0}
                onClick={() => {
                  if (!advEmployeeId && state.employees[0]) {
                    setAdvEmployeeId(state.employees[0].id);
                  }
                  setAdvModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] disabled:opacity-50 transition-all whitespace-nowrap"
              >
                <Wallet className="h-4 w-4" />
                <span>{t(locale, 'hrNewAdvanceBtn')}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* 4-Card Executive HR KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-3.5 sm:p-5 space-y-1.5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="flex items-center justify-between text-[11.5px] sm:text-[12px] text-[#6e6e73] font-medium dark:text-[#a1a1a6]">
            <span className="truncate">{t(locale, 'hrKpiHeadcount')}</span>
            <Users className="w-4 h-4 text-[#0071e3] shrink-0 dark:text-[#2997ff]" />
          </div>
          <div className="font-display text-[18px] sm:text-[22px] font-semibold text-[#1d1d1f] tabular-nums truncate dark:text-[#f5f5f7]">
            {formatNumber(kpiMetrics.activeCount, locale)} /{' '}
            {formatNumber(kpiMetrics.deptCount, locale)}
          </div>
          <div className="text-[11px] sm:text-[12px] text-[#86868b] truncate dark:text-[#8e8e93]">
            {t(locale, 'hrKpiHeadcountSub')}
          </div>
        </div>

        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-3.5 sm:p-5 space-y-1.5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="flex items-center justify-between text-[11.5px] sm:text-[12px] text-[#6e6e73] font-medium dark:text-[#a1a1a6]">
            <span className="truncate">{t(locale, 'hrKpiMonthlyPayroll')}</span>
            <Calculator className="w-4 h-4 text-emerald-600 shrink-0 dark:text-emerald-400" />
          </div>
          <div className="font-display text-[18px] sm:text-[22px] font-semibold text-[#1d1d1f] tabular-nums truncate dark:text-[#f5f5f7]">
            {formatMoney(kpiMetrics.totalGrossPayrollUsd, currency, locale)}
          </div>
          <div className="text-[11px] sm:text-[12px] text-emerald-700 font-medium tabular-nums truncate dark:text-emerald-400">
            +{formatMoney(kpiMetrics.totalCommissionUsd, currency, locale)}{' '}
            {t(locale, 'hrPayrollColCommission')}
          </div>
        </div>

        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-3.5 sm:p-5 space-y-1.5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="flex items-center justify-between text-[11.5px] sm:text-[12px] text-[#6e6e73] font-medium dark:text-[#a1a1a6]">
            <span className="truncate">{t(locale, 'hrKpiLeaveOverview')}</span>
            <Clock className="w-4 h-4 text-amber-600 shrink-0 dark:text-amber-400" />
          </div>
          <div className="font-display text-[18px] sm:text-[22px] font-semibold text-[#1d1d1f] tabular-nums truncate dark:text-[#f5f5f7]">
            {formatNumber(kpiMetrics.pendingLeavesCount, locale)} ·{' '}
            {formatNumber(kpiMetrics.avgRemainingQuota, locale)}{' '}
            <span className="text-[12px] sm:text-[13px] font-normal text-[#6e6e73] dark:text-[#a1a1a6]">
              {t(locale, 'hrDaysUnit')}
            </span>
          </div>
          <div className="text-[11px] sm:text-[12px] text-[#86868b] truncate dark:text-[#8e8e93]">
            {t(locale, 'hrKpiLeaveOverviewSub')}
          </div>
        </div>

        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-3.5 sm:p-5 space-y-1.5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="flex items-center justify-between text-[11.5px] sm:text-[12px] text-[#6e6e73] font-medium dark:text-[#a1a1a6]">
            <span className="truncate">{t(locale, 'hrKpiSalaryAdvances')}</span>
            <Banknote className="w-4 h-4 text-indigo-600 shrink-0 dark:text-indigo-400" />
          </div>
          <div className="font-display text-[18px] sm:text-[22px] font-semibold text-[#1d1d1f] tabular-nums truncate dark:text-[#f5f5f7]">
            {formatNumber(kpiMetrics.pendingAdvancesCount, locale)} ·{' '}
            {formatMoney(kpiMetrics.totalDisbursedAdvancesUsd, currency, locale)}
          </div>
          <div className="text-[11px] sm:text-[12px] text-[#86868b] truncate dark:text-[#8e8e93]">
            {t(locale, 'hrKpiSalaryAdvancesSub')}
          </div>
        </div>
      </div>

      {/* Submenu Switcher Pills */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar border-b border-[#d2d2d7]/60 pb-3 dark:border-[#38383a]/60">
        {(
          [
            { id: 'employees', labelKey: 'hrTabEmployees' },
            { id: 'departments', labelKey: 'hrTabDepartments' },
            { id: 'compensation', labelKey: 'hrTabCompensation' },
            { id: 'payslips', labelKey: 'hrTabPayslips' },
            { id: 'leaves', labelKey: 'hrTabLeaves' },
            { id: 'advances', labelKey: 'hrTabAdvances' },
          ] as Array<{ id: HrTab; labelKey: UiKey }>
        ).map((item) => {
          const isActive = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectTab(item.id)}
              className={`px-4 py-1.5 text-[13px] font-medium rounded-full transition-all whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-[#1d1d1f] text-white dark:bg-[#f5f5f7] dark:text-[#1d1d1f]'
                  : 'bg-white border border-[#d2d2d7]/80 text-[#424245] hover:bg-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a]/80 dark:text-[#d1d1d6] dark:hover:bg-[#2c2c2e]'
              }`}
            >
              {t(locale, item.labelKey)}
            </button>
          );
        })}
      </div>

      {/* TAB 1: EMPLOYEES */}
      {tab === 'employees' && (
        <div className="space-y-4">
          {generatedHrInvite && (
            <div className="p-4 bg-[#f5f5f7] border border-[#d2d2d7] rounded-[18px] space-y-3 dark:bg-[#2c2c2e] dark:border-[#38383a]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[13px] font-medium text-[#1d1d1f] flex flex-wrap items-center gap-2 dark:text-[#f5f5f7]">
                  <Link2 className="h-4 w-4 text-[#0071e3] dark:text-[#2997ff]" />
                  <span>
                    {t(locale, 'inviteReadyPrefix')} ({generatedHrInvite.email} ·{' '}
                    {tRoleName(locale, generatedHrInvite.role)})
                  </span>
                  {generatedHrInvite.emailDelivered && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full dark:text-emerald-400 dark:bg-emerald-500/15 dark:border-emerald-500/30">
                      <MailCheck className="h-3 w-3" />
                      <span>{t(locale, 'hrInviteEmailSentTag')}</span>
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setGeneratedHrInvite(null)}
                  className="text-[12px] text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                >
                  {t(locale, 'close')}
                </button>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  readOnly
                  value={generatedHrInvite.url}
                  dir="ltr"
                  className="flex-1 px-4 py-2 text-[12px] font-mono bg-white border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
                />
                <button
                  type="button"
                  onClick={() => void handleCopyInvite(generatedHrInvite.url, 'url')}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-[12.5px] font-medium text-white bg-[#1d1d1f] rounded-full hover:bg-black whitespace-nowrap dark:text-[#1d1d1f] dark:bg-[#f5f5f7] dark:hover:bg-white"
                >
                  {copiedInviteField === 'url' ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {copiedInviteField === 'url'
                      ? t(locale, 'copied')
                      : t(locale, 'copyFullLink')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyInvite(generatedHrInvite.token, 'code')}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-[12.5px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] whitespace-nowrap dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366]"
                >
                  {copiedInviteField === 'code'
                    ? t(locale, 'codeCopied')
                    : t(locale, 'copyCodeOnly')}
                </button>
              </div>
            </div>
          )}

          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            {/* Quick Filters & Reports Bar */}
            <CollapsibleFilterBar
              locale={locale}
              className="px-4 py-3 border-b border-[#e5e5ea] bg-[#fbfbfd] dark:border-[#2c2c2e] dark:bg-[#161618]"
              searchValue={empSearch}
              onSearchChange={setEmpSearch}
              searchPlaceholder={
                locale === 'fa'
                  ? 'جستجوی نام، کد پرسنلی یا ایمیل...'
                  : 'Search employee, code, email...'
              }
              activeFilterCount={
                (empDeptFilter !== 'all' ? 1 : 0) + (empStatusFilter !== 'all' ? 1 : 0)
              }
              onResetFilters={() => {
                setEmpDeptFilter('all');
                setEmpStatusFilter('all');
              }}
              endActions={
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const isFa = locale === 'fa';
                      downloadCsvRows(
                        'brandyar-employees',
                        isFa
                          ? ['کد پرسنلی', 'نام', 'سمت', 'دپارتمان', 'ایمیل', 'حقوق پایه', 'وضعیت']
                          : ['Code', 'Name', 'Role', 'Department', 'Email', 'Base Salary', 'Status'],
                        filteredEmployees.map((emp) => [
                          emp.employeeCode ?? '',
                          pickText(emp.name, locale),
                          pickText(emp.role, locale),
                          pickText(emp.department, locale),
                          emp.email,
                          formatMoney(emp.baseSalaryUsd, currency, locale),
                          t(locale, `hrStatus_${emp.status}` as UiKey),
                        ]),
                      );
                    }}
                    title={locale === 'fa' ? 'خروجی اکسل پرسنل' : 'Export Employees CSV'}
                    className="inline-flex items-center justify-center w-10 h-10 md:w-9 md:h-9 rounded-full bg-white border border-[#d2d2d7] hover:border-[#86868b] text-[#1d1d1f] transition-colors dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366] dark:text-[#f5f5f7]"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setHrReportModal('employees')}
                    className="inline-flex items-center gap-1.5 h-10 md:h-9 px-3 rounded-full bg-white border border-[#d2d2d7] hover:border-[#86868b] text-[12px] font-medium text-[#1d1d1f] transition-colors whitespace-nowrap dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366] dark:text-[#f5f5f7]"
                  >
                    <Printer className="w-3.5 h-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                    <span className="hidden sm:inline">
                      {locale === 'fa' ? 'گزارش پرسنل' : 'Directory Report'}
                    </span>
                  </button>
                </>
              }
            >
              {departments.length > 0 && (
                <select
                  value={empDeptFilter}
                  onChange={(e) => setEmpDeptFilter(e.target.value)}
                  className="h-9 rounded-full bg-white border border-[#d2d2d7] ps-3.5 pe-7 text-[12.5px] text-[#1d1d1f] focus:border-[#0071e3] focus:outline-none dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
                >
                  <option value="all">
                    {locale === 'fa' ? 'همه دپارتمان‌ها' : 'All Departments'}
                  </option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {pickText(d.name, locale)}
                    </option>
                  ))}
                </select>
              )}

              <div className="inline-flex items-center p-0.5 bg-[#f5f5f7] rounded-full border border-[#d2d2d7]/60 dark:bg-[#2c2c2e] dark:border-[#38383a]/60">
                {(['all', 'active', 'on_leave', 'inactive'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setEmpStatusFilter(st)}
                    className={`px-2.5 py-1 text-[11.5px] font-medium rounded-full transition-colors whitespace-nowrap ${
                      empStatusFilter === st
                        ? 'bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                        : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                    }`}
                  >
                    {st === 'all'
                      ? t(locale, 'all')
                      : t(locale, `hrStatus_${st}` as UiKey)}
                  </button>
                ))}
              </div>
            </CollapsibleFilterBar>

            <ResponsiveDataView
              items={filteredEmployees}
              keyExtractor={(emp) => emp.id}
              mobileListClassName="p-3 space-y-2.5 bg-[#fbfbfd]/50 dark:bg-[#161618]"
              emptyState={
                <div className="px-6 py-10 text-center text-[13px] text-[#86868b] dark:text-[#8e8e93]">
                  {t(locale, 'hrNoEmployees')}
                </div>
              }
              renderMobileCard={(emp) => {
                const dept = emp.departmentId ? departmentMap.get(emp.departmentId) : undefined;
                const payout = employeePayouts.get(emp.id);
                const usedDays = leaveUsageByEmployee.get(emp.id) ?? 0;
                const quotaDays = emp.annualLeaveQuotaDays ?? 26;
                const remainingDays = Math.max(0, Number((quotaDays - usedDays).toFixed(1)));
                const accessState = emp.access?.state ?? 'none';

                return (
                  <div className="rounded-[16px] border border-[#e5e5ea] bg-white p-3.5 space-y-2.5 dark:border-[#2c2c2e] dark:bg-[#1c1c1e]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedEmployeeId(emp.id)}
                            className="font-semibold text-[14px] text-[#1d1d1f] hover:text-[#0066cc] truncate text-start dark:text-[#f5f5f7] dark:hover:text-[#2997ff]"
                          >
                            {pickText(emp.name, locale)}
                          </button>
                          {emp.employeeCode && (
                            <span className="text-[11px] font-mono text-[#86868b] shrink-0 dark:text-[#8e8e93]">
                              {emp.employeeCode}
                            </span>
                          )}
                        </div>
                        <div className="text-[12px] text-[#424245] truncate mt-0.5 dark:text-[#d1d1d6]">
                          {pickText(emp.role, locale)} ·{' '}
                          {dept ? pickText(dept.name, locale) : pickText(emp.department, locale)}
                        </div>
                        <div className="text-[11.5px] font-mono text-[#86868b] truncate mt-0.5 dark:text-[#8e8e93]">
                          {emp.email}
                        </div>
                      </div>
                      <span
                        className={`text-[11.5px] font-semibold shrink-0 ${
                          emp.status === 'active'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : emp.status === 'on_leave'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                        }`}
                      >
                        {t(locale, `hrStatus_${emp.status}` as UiKey)}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#f2f2f5] text-[12px] tabular-nums dark:border-[#2c2c2e]">
                      <div>
                        <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                          {t(locale, 'hrCompModelTypeLabel')}
                        </div>
                        <div className="font-semibold text-emerald-700 mt-0.5 dark:text-emerald-400">
                          {payout
                            ? formatMoney(payout.netPayableUsd, currency, locale)
                            : formatMoney(emp.baseSalaryUsd, currency, locale)}
                        </div>
                      </div>
                      <div className="text-end">
                        <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                          {t(locale, 'hrLeaveBalanceLabel')}
                        </div>
                        <div className="font-medium text-[#1d1d1f] mt-0.5 dark:text-[#f5f5f7]">
                          {formatNumber(remainingDays, locale)} / {formatNumber(quotaDays, locale)}{' '}
                          {t(locale, 'hrDaysUnit')}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#f2f2f5] dark:border-[#2c2c2e]">
                      <div className="text-[11.5px]">
                        {accessState === 'active' ? (
                          <span className="font-medium text-emerald-700 dark:text-emerald-400">
                            {t(locale, 'hrAccessActiveBadge')}
                          </span>
                        ) : accessState === 'suspended' ? (
                          <span className="font-medium text-rose-700 dark:text-rose-400">
                            {t(locale, 'hrAccessSuspendedBadge')}
                          </span>
                        ) : accessState === 'invited' ? (
                          <span className="font-medium text-amber-700 dark:text-amber-400">
                            {t(locale, 'hrAccessInvitedBadge')}
                          </span>
                        ) : (
                          <span className="text-[#86868b] dark:text-[#8e8e93]">
                            {t(locale, 'hrAccessNoneBadge')}
                          </span>
                        )}
                      </div>

                      {canManageHr && (
                        <div className="inline-flex items-center gap-1.5">
                          {canInviteMembers && (accessState === 'none' || accessState === 'invited') && (
                            <button
                              type="button"
                              onClick={() => openInviteEmployeeModal(emp)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11.5px] font-medium text-[#0071e3] bg-[#0071e3]/10 rounded-full hover:bg-[#0071e3]/15 dark:text-[#2997ff]"
                            >
                              <UserPlus className="w-3 h-3" />
                              <span>
                                {accessState === 'invited'
                                  ? t(locale, 'hrResendInviteBtn')
                                  : t(locale, 'hrInviteToSystemBtn')}
                              </span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditEmployeeModal(emp)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7]/80 rounded-full hover:bg-[#e8e8ed] dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a]/80"
                          >
                            <Edit3 className="w-3 h-3 text-[#0071e3] dark:text-[#2997ff]" />
                            <span>{t(locale, 'hrEditEmployeeBtn')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingDelete({
                                kind: 'employee',
                                id: emp.id,
                                label: pickText(emp.name, locale),
                              })
                            }
                            aria-label={t(locale, 'remove')}
                            className="p-1.5 text-[#86868b] hover:text-rose-600 dark:text-[#8e8e93] dark:hover:text-rose-300"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              }}
              renderDesktopTable={() => (
                <div className="overflow-x-auto">
                  <table className="w-full text-[13.5px]">
                    <thead>
                      <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73] whitespace-nowrap dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                        <th className="text-start font-medium px-6 py-3.5">
                          {t(locale, 'name')}
                        </th>
                        <th className="text-start font-medium px-4 py-3.5">
                          {t(locale, 'department')}
                        </th>
                        <th className="text-start font-medium px-4 py-3.5">
                          {t(locale, 'hrSystemAccessCol')}
                        </th>
                        <th className="text-start font-medium px-4 py-3.5">
                          {t(locale, 'hrAssignedCustomRoleLabel')}
                        </th>
                        <th className="text-start font-medium px-4 py-3.5">
                          {t(locale, 'hrCompModelTypeLabel')}
                        </th>
                        <th className="text-start font-medium px-4 py-3.5">
                          {t(locale, 'hrLeaveBalanceLabel')}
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
                    <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                      {filteredEmployees.map((emp) => {
                        const dept = emp.departmentId
                          ? departmentMap.get(emp.departmentId)
                          : undefined;
                        const customRole = emp.customRoleId
                          ? customRoleMap.get(emp.customRoleId)
                          : undefined;
                        const payout = employeePayouts.get(emp.id);
                        const usedDays = leaveUsageByEmployee.get(emp.id) ?? 0;
                        const quotaDays = emp.annualLeaveQuotaDays ?? 26;
                        const remainingDays = Math.max(
                          0,
                          Number((quotaDays - usedDays).toFixed(1)),
                        );
                        const linkedWorkspaceRole = emp.access?.workspaceRole;
                        const isAdminOrOwnerRole =
                          linkedWorkspaceRole === 'owner' ||
                          linkedWorkspaceRole === 'admin';
                        const effectivePerms = isAdminOrOwnerRole
                          ? getPermissionsForWorkspaceRole(linkedWorkspaceRole)
                          : emp.customPermissions && emp.customPermissions.length > 0
                            ? emp.customPermissions
                            : customRole
                              ? customRole.permissions
                              : linkedWorkspaceRole
                                ? getPermissionsForWorkspaceRole(linkedWorkspaceRole)
                                : [];
                        const effectivePermCount = effectivePerms.length;
                        const accessState = emp.access?.state ?? 'none';

                        return (
                          <tr key={emp.id} className="hover:bg-[#f5f5f7]/60 dark:hover:bg-[#2c2c2e]/60">
                            <td className="px-6 py-3.5 whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setSelectedEmployeeId(emp.id)}
                                  className="font-semibold text-[#1d1d1f] hover:text-[#0066cc] transition-colors text-start dark:text-[#f5f5f7] dark:hover:text-[#2997ff]"
                                >
                                  {pickText(emp.name, locale)}
                                </button>
                                {emp.employeeCode && (
                                  <span className="text-[11px] font-mono text-[#6e6e73] dark:text-[#a1a1a6]">
                                    {emp.employeeCode}
                                  </span>
                                )}
                              </div>
                              <div className="text-[12px] text-[#6e6e73] font-mono dark:text-[#a1a1a6]">
                                {emp.email}
                                {emp.phone ? ` · ${emp.phone}` : ''}
                              </div>
                            </td>

                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <div className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                                {pickText(emp.role, locale)}
                              </div>
                              <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                                {dept
                                  ? `${pickText(dept.name, locale)} (${dept.code})`
                                  : pickText(emp.department, locale)}
                              </div>
                            </td>

                            <td className="px-4 py-3.5 whitespace-nowrap">
                              {accessState === 'active' ? (
                                <div className="space-y-0.5">
                                  <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full dark:text-emerald-400 dark:bg-emerald-500/15 dark:border-emerald-500/30">
                                    {t(locale, 'hrAccessActiveBadge')}
                                  </span>
                                  {emp.access?.workspaceRole && (
                                    <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                                      {tRoleName(locale, emp.access.workspaceRole)}
                                    </div>
                                  )}
                                </div>
                              ) : accessState === 'suspended' ? (
                                <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-0.5 rounded-full dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30">
                                  {t(locale, 'hrAccessSuspendedBadge')}
                                </span>
                              ) : accessState === 'invited' ? (
                                <div className="space-y-1">
                                  <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full dark:text-amber-300 dark:bg-amber-500/15 dark:border-amber-500/30">
                                    {t(locale, 'hrAccessInvitedBadge')}
                                  </span>
                                  {canInviteMembers && (
                                    <div>
                                      <button
                                        type="button"
                                        onClick={() => openInviteEmployeeModal(emp)}
                                        className="text-[11.5px] font-medium text-[#0071e3] hover:underline dark:text-[#2997ff]"
                                      >
                                        {t(locale, 'hrResendInviteBtn')}
                                      </button>
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <div className="space-y-1">
                                  <span className="inline-flex items-center text-[11.5px] text-[#6e6e73] bg-[#f5f5f7] px-2.5 py-0.5 rounded-full dark:text-[#a1a1a6] dark:bg-[#2c2c2e]">
                                    {t(locale, 'hrAccessNoneBadge')}
                                  </span>
                                  {canInviteMembers && (
                                    <div>
                                      <button
                                        type="button"
                                        onClick={() => openInviteEmployeeModal(emp)}
                                        className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#0071e3] hover:underline dark:text-[#2997ff]"
                                      >
                                        <UserPlus className="w-3 h-3" />
                                        <span>{t(locale, 'hrInviteToSystemBtn')}</span>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              )}
                            </td>

                            <td className="px-4 py-3.5 whitespace-nowrap">
                              {isAdminOrOwnerRole ? (
                                <div className="text-[12.5px] font-medium text-amber-700 dark:text-amber-400">
                                  {t(locale, 'hrEffectiveSourceAdmin')}
                                </div>
                              ) : emp.customPermissions &&
                                emp.customPermissions.length > 0 ? (
                                <div className="text-[12.5px] font-medium text-indigo-700 dark:text-indigo-400">
                                  {t(locale, 'hrCustomOverrideBadge')}
                                </div>
                              ) : customRole ? (
                                <div className="text-[12.5px] font-medium text-[#0071e3] dark:text-[#2997ff]">
                                  {pickText(customRole.name, locale)}
                                </div>
                              ) : linkedWorkspaceRole ? (
                                <div className="text-[12.5px] text-[#424245] dark:text-[#d1d1d6]">
                                  {tRoleName(locale, linkedWorkspaceRole)}
                                </div>
                              ) : (
                                <div className="text-[12px] text-[#86868b] dark:text-[#8e8e93]">
                                  {t(locale, 'hrNoCustomRoleOption')}
                                </div>
                              )}
                              {effectivePermCount > 0 && (
                                <div className="text-[11.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                                  {formatNumber(effectivePermCount, locale)}{' '}
                                  {t(locale, 'hrPermissionsCountSuffix')}
                                </div>
                              )}
                            </td>

                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <div className="text-[12.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                                {t(
                                  locale,
                                  `hrCompType_${emp.compensationType ?? 'fixed'}` as UiKey,
                                )}
                              </div>
                              {emp.compensationType !== 'fixed' && (
                                <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                                  {t(
                                    locale,
                                    `hrCommMode_${emp.commissionTierMode ?? 'marginal'}` as UiKey,
                                  )}
                                </div>
                              )}
                              {payout && (
                                <div className="text-[12.5px] font-semibold text-emerald-700 tabular-nums mt-0.5 dark:text-emerald-400">
                                  {formatMoney(payout.netPayableUsd, currency, locale)}
                                </div>
                              )}
                            </td>

                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <div className="text-[12.5px] font-medium text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                                {t(locale, 'hrLeaveRemainingPrefix')}{' '}
                                {formatNumber(remainingDays, locale)} /{' '}
                                {formatNumber(quotaDays, locale)} {t(locale, 'hrDaysUnit')}
                              </div>
                              <div className="text-[11.5px] text-[#86868b] tabular-nums dark:text-[#8e8e93]">
                                {t(locale, 'hrLeaveUsedPrefix')}{' '}
                                {formatNumber(usedDays, locale)} {t(locale, 'hrDaysUnit')}
                              </div>
                            </td>

                            <td className="px-4 py-3.5 whitespace-nowrap">
                              {canManageHr ? (
                                <select
                                  value={emp.status}
                                  onChange={(e) =>
                                    void updateEmployee(emp.id, {
                                      status: e.target.value as
                                        | 'active'
                                        | 'on_leave'
                                        | 'inactive',
                                    })
                                  }
                                  className="px-3 py-1 text-[12.5px] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e] dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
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
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : emp.status === 'on_leave'
                                        ? 'text-amber-700 dark:text-amber-400'
                                        : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                                  }`}
                                >
                                  {t(locale, `hrStatus_${emp.status}` as UiKey)}
                                </span>
                              )}
                            </td>

                            {canManageHr && (
                              <td className="px-6 py-4 text-end whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {canInviteMembers && accessState === 'none' && (
                                    <button
                                      type="button"
                                      onClick={() => openInviteEmployeeModal(emp)}
                                      className="inline-flex items-center gap-1 px-3 py-1.5 text-[12px] font-medium text-[#0071e3] bg-[#0071e3]/10 rounded-full hover:bg-[#0071e3]/15 transition-colors dark:text-[#2997ff]"
                                    >
                                      <UserPlus className="w-3.5 h-3.5" />
                                      <span>{t(locale, 'hrInviteToSystemBtn')}</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => openEditEmployeeModal(emp)}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 text-[12px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7]/80 rounded-full hover:bg-[#e8e8ed] transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a]/80 dark:hover:bg-[#3a3a3c]"
                                  >
                                    <Edit3 className="w-3.5 h-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                                    <span>{t(locale, 'hrEditEmployeeBtn')}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPendingDelete({
                                        kind: 'employee',
                                        id: emp.id,
                                        label: pickText(emp.name, locale),
                                      })
                                    }
                                    aria-label={t(locale, 'remove')}
                                    className="p-1.5 text-[#86868b] hover:text-rose-600 transition-colors dark:text-[#8e8e93] dark:hover:text-rose-300"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            />
          </div>
        </div>
      )}

      {/* TAB 2: DEPARTMENTS & CUSTOM RBAC ROLES */}
      {tab === 'departments' && (
        <div className="space-y-6">
          {/* Departments Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {departments.length === 0 ? (
              <div className="col-span-full bg-white border border-[#d2d2d7]/60 rounded-[18px] p-8 text-center text-[13px] text-[#86868b] dark:bg-[#1c1c1e] dark:border-[#38383a]/60 dark:text-[#8e8e93]">
                {t(locale, 'hrNoDepartmentsYet')}
              </div>
            ) : (
              departments.map((dept) => {
                const manager = dept.managerEmployeeId
                  ? employeeMap.get(dept.managerEmployeeId)
                  : undefined;
                const memberCount = state.employees.filter(
                  (e) =>
                    e.departmentId === dept.id ||
                    pickText(e.department, locale) === pickText(dept.name, locale),
                ).length;

                return (
                  <div
                    key={dept.id}
                    className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-5 flex flex-col justify-between space-y-4 dark:bg-[#1c1c1e] dark:border-[#38383a]/60"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[11px] font-mono text-[#0071e3] font-semibold dark:text-[#2997ff]">
                            {dept.code}
                          </span>
                          <h3 className="font-display text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                            {pickText(dept.name, locale)}
                          </h3>
                        </div>
                        <span className="text-[12px] font-medium text-[#424245] tabular-nums dark:text-[#d1d1d6]">
                          {formatNumber(memberCount, locale)}{' '}
                          {t(locale, 'hrDeptMemberCountSuffix')}
                        </span>
                      </div>

                      <p className="text-[13px] text-[#6e6e73] leading-relaxed dark:text-[#a1a1a6]">
                        {dept.description || ''}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-[#f5f5f7] flex items-center justify-between text-[12.5px] dark:border-[#2c2c2e]">
                      <div className="text-[#6e6e73] dark:text-[#a1a1a6]">
                        {t(locale, 'hrDeptManagerLabel')}:{' '}
                        <span className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {manager
                            ? pickText(manager.name, locale)
                            : t(locale, 'hrNoManagerOption')}
                        </span>
                      </div>
                      {canManageHr && (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditDeptModal(dept)}
                            className="p-1.5 text-[#6e6e73] hover:text-[#0071e3] dark:text-[#a1a1a6] dark:hover:text-[#2997ff]"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingDelete({
                                kind: 'department',
                                id: dept.id,
                                label: pickText(dept.name, locale),
                              })
                            }
                            className="p-1.5 text-[#6e6e73] hover:text-rose-600 dark:text-[#a1a1a6] dark:hover:text-rose-300"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 3: COMPENSATION MODELS, MARGINAL/NON-MARGINAL TIERS & PAYROLL SIMULATOR */}
      {tab === 'compensation' && (
        <div className="space-y-6">
          {/* Compensation Plans Cards */}
          <div className="space-y-3">
            <div>
              <h3 className="font-display text-[17px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'hrCompPlansHeading')}
              </h3>
              <p className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {t(locale, 'hrCompPlansSubtitle')}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {compensationPlans.map((plan) => (
                <div
                  key={plan.id}
                  className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-5 flex flex-col justify-between space-y-4 dark:bg-[#1c1c1e] dark:border-[#38383a]/60"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="font-display text-[15.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {pickText(plan.name, locale)}
                      </h4>
                      {canManageHr && (
                        <div className="inline-flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditPlanModal(plan)}
                            className="p-1 text-[#6e6e73] hover:text-[#0071e3] dark:text-[#a1a1a6] dark:hover:text-[#2997ff]"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingDelete({
                                kind: 'plan',
                                id: plan.id,
                                label: pickText(plan.name, locale),
                              })
                            }
                            className="p-1 text-[#6e6e73] hover:text-rose-600 dark:text-[#a1a1a6] dark:hover:text-rose-300"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="text-[12.5px] text-[#0071e3] font-medium dark:text-[#2997ff]">
                      {t(locale, `hrCompType_${plan.modelType}` as UiKey)}
                    </div>

                    {plan.modelType !== 'commission_only' && (
                      <div className="text-[13px] text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                        {t(locale, 'hrBaseSalaryLabel')}:{' '}
                        <span className="font-semibold">
                          {formatMoney(plan.defaultBaseSalaryUsd, currency, locale)}
                        </span>
                      </div>
                    )}

                    {plan.modelType !== 'fixed' && (
                      <div className="space-y-1.5 pt-1">
                        <div className="text-[12px] font-medium text-[#424245] dark:text-[#d1d1d6]">
                          {t(locale, `hrCommMode_${plan.tierMode}` as UiKey)}
                        </div>
                        {plan.tierMode === 'flat' ? (
                          <div className="text-[12.5px] text-emerald-700 font-semibold dark:text-emerald-400">
                            {formatNumber(plan.flatCommissionPercent, locale)}%
                          </div>
                        ) : (
                          <div className="space-y-1 bg-[#f5f5f7]/70 rounded-[12px] p-2.5 text-[12px] tabular-nums dark:bg-[#2c2c2e]/70">
                            {plan.tiers.map((tier) => (
                              <div
                                key={tier.id}
                                className="flex items-center justify-between text-[#1d1d1f] dark:text-[#f5f5f7]"
                              >
                                <span>
                                  {formatMoney(tier.minSalesUsd, currency, locale)} →{' '}
                                  {tier.maxSalesUsd !== null &&
                                  tier.maxSalesUsd !== undefined
                                    ? formatMoney(tier.maxSalesUsd, currency, locale)
                                    : '∞'}
                                </span>
                                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                  {formatNumber(tier.ratePercent, locale)}%
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setSimTargetId(`plan:${plan.id}`)}
                    className="w-full py-2 text-[12.5px] font-medium text-[#0071e3] bg-[#0071e3]/10 rounded-full hover:bg-[#0071e3]/15 transition-colors dark:text-[#2997ff]"
                  >
                    {t(locale, 'hrSimBracketBreakdownTitle')}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Interactive Commission & Payroll Simulator */}
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 space-y-5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#d2d2d7]/60 pb-4 dark:border-[#38383a]/60">
              <div>
                <h3 className="font-display text-[17px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'hrPayrollSimulatorHeading')}
                </h3>
                <p className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  {t(locale, 'hrPayrollSimulatorSubtitle')}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'hrSimSelectPlanOrEmpLabel')}
                </label>
                <select
                  value={simTargetId}
                  onChange={(e) => setSimTargetId(e.target.value)}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                >
                  {compensationPlans.map((p) => (
                    <option key={`plan:${p.id}`} value={`plan:${p.id}`}>
                      {pickText(p.name, locale)} (
                      {t(locale, `hrCommMode_${p.tierMode}` as UiKey)})
                    </option>
                  ))}
                  {state.employees.map((e) => (
                    <option key={`emp:${e.id}`} value={`emp:${e.id}`}>
                      {pickText(e.name, locale)} —{' '}
                      {t(
                        locale,
                        `hrCompType_${e.compensationType ?? 'fixed'}` as UiKey,
                      )}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'hrSimTestSalesLabel')} (USD)
                </label>
                <input
                  type="number"
                  min={0}
                  step={500}
                  dir="ltr"
                  value={simSalesVolumeUsd}
                  onChange={(e) =>
                    setSimSalesVolumeUsd(Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] tabular-nums dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </div>
            </div>

            {activeSimConfig.compensationType !== 'fixed' && (
              <div className="bg-[#f5f5f7]/60 border border-[#d2d2d7]/60 rounded-[16px] p-4 space-y-3 dark:bg-[#2c2c2e]/60 dark:border-[#38383a]/60">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[13px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {t(locale, 'hrSimBracketBreakdownTitle')} — {activeSimConfig.label}
                  </div>
                  <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    {activeSimConfig.commissionTierMode === 'marginal'
                      ? t(locale, 'hrCommModeMarginalDesc')
                      : t(locale, 'hrCommModeNonMarginalDesc')}
                  </div>
                </div>

                <ResponsiveDataView
                  items={simulatedResult.breakdown}
                  keyExtractor={(row) => row.tier.id}
                  mobileListClassName="space-y-2"
                  renderMobileCard={(row) => (
                    <div
                      className={`rounded-[12px] border border-[#d2d2d7]/70 bg-white p-3 space-y-1.5 text-[12px] tabular-nums dark:border-[#38383a]/70 dark:bg-[#1c1c1e] ${
                        row.isReached ? 'text-[#1d1d1f] dark:text-[#f5f5f7]' : 'text-[#86868b] dark:text-[#8e8e93]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">
                          {formatMoney(row.tier.minSalesUsd, currency, locale)} →{' '}
                          {row.tier.maxSalesUsd !== null && row.tier.maxSalesUsd !== undefined
                            ? formatMoney(row.tier.maxSalesUsd, currency, locale)
                            : '∞'}
                        </span>
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                          {formatNumber(row.tier.ratePercent, locale)}%
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        <span>
                          {t(locale, 'hrSimEligibleSalesCol')}:{' '}
                          {formatMoney(row.eligibleSalesUsd, currency, locale)}
                        </span>
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                          {formatMoney(row.commissionUsd, currency, locale)}
                        </span>
                      </div>
                    </div>
                  )}
                  renderDesktopTable={() => (
                    <div className="overflow-x-auto">
                      <table className="w-full text-[13px] tabular-nums">
                        <thead>
                          <tr className="border-b border-[#d2d2d7]/60 text-[11.5px] text-[#6e6e73] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                            <th className="text-start font-medium py-2">
                              {t(locale, 'hrSimBracketRangeCol')}
                            </th>
                            <th className="text-start font-medium py-2">
                              {t(locale, 'hrSimEligibleSalesCol')}
                            </th>
                            <th className="text-start font-medium py-2">
                              {t(locale, 'hrSimTierRateCol')}
                            </th>
                            <th className="text-end font-medium py-2">
                              {t(locale, 'hrSimTierPayoutCol')}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#e8e8ed] dark:divide-[#2c2c2e]">
                          {simulatedResult.breakdown.map((row) => (
                            <tr
                              key={row.tier.id}
                              className={
                                row.isReached ? 'text-[#1d1d1f] font-medium dark:text-[#f5f5f7]' : 'text-[#86868b] dark:text-[#8e8e93]'
                              }
                            >
                              <td className="py-2">
                                {formatMoney(row.tier.minSalesUsd, currency, locale)} →{' '}
                                {row.tier.maxSalesUsd !== null &&
                                row.tier.maxSalesUsd !== undefined
                                  ? formatMoney(row.tier.maxSalesUsd, currency, locale)
                                  : '∞'}
                              </td>
                              <td className="py-2">
                                {formatMoney(row.eligibleSalesUsd, currency, locale)}
                              </td>
                              <td className="py-2">
                                {formatNumber(row.tier.ratePercent, locale)}%
                              </td>
                              <td className="py-2 text-end text-emerald-700 font-semibold dark:text-emerald-400">
                                {formatMoney(row.commissionUsd, currency, locale)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                />

                <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[#d2d2d7]/60 text-[13.5px] dark:border-[#38383a]/60">
                  <div>
                    {t(locale, 'hrBaseSalaryLabel')}:{' '}
                    <span className="font-semibold text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                      {formatMoney(simulatedResult.baseSalaryUsd, currency, locale)}
                    </span>
                  </div>
                  <div>
                    {t(locale, 'hrPayrollColCommission')}:{' '}
                    <span className="font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                      +{formatMoney(simulatedResult.commissionUsd, currency, locale)}
                    </span>
                  </div>
                  <div>
                    {t(locale, 'total')}:{' '}
                    <span className="font-display text-[16px] font-semibold text-[#0071e3] tabular-nums dark:text-[#2997ff]">
                      {formatMoney(simulatedResult.grossPayUsd, currency, locale)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Employee Monthly Payroll & Commission Payout Table */}
            <ResponsiveDataView
              items={state.employees.filter((e) => employeePayouts.has(e.id))}
              keyExtractor={(emp) => emp.id}
              mobileListClassName="space-y-2.5 pt-2"
              renderMobileCard={(emp) => {
                const payout = employeePayouts.get(emp.id)!;
                return (
                  <div className="rounded-[16px] border border-[#e5e5ea] bg-[#fbfbfd] p-3.5 space-y-2.5 dark:border-[#2c2c2e] dark:bg-[#161618]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-[13.5px] text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                          {pickText(emp.name, locale)}
                        </div>
                        <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          {t(locale, `hrCompType_${emp.compensationType ?? 'fixed'}` as UiKey)}
                        </div>
                      </div>
                      <div className="text-end tabular-nums shrink-0">
                        <div className="text-[10.5px] text-[#86868b] dark:text-[#8e8e93]">
                          {t(locale, 'hrPayrollColNetPayable')}
                        </div>
                        <div className="font-semibold text-[14px] text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {formatMoney(payout.netPayableUsd, currency, locale)}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#e5e5ea]/70 text-[11.5px] tabular-nums dark:border-[#2c2c2e]">
                      <div>
                        <div className="text-[#86868b] dark:text-[#8e8e93]">{t(locale, 'hrPayrollColBaseSalary')}</div>
                        <div className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {formatMoney(payout.baseSalaryUsd, currency, locale)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#86868b] dark:text-[#8e8e93]">{t(locale, 'hrPayrollColCommission')}</div>
                        <div className="font-medium text-emerald-700 dark:text-emerald-400">
                          +{formatMoney(payout.commissionUsd, currency, locale)}
                        </div>
                      </div>
                      <div className="text-end">
                        <div className="text-[#86868b] dark:text-[#8e8e93]">{t(locale, 'hrPayrollColAdvanceDeduction')}</div>
                        <div className="font-medium text-rose-700 dark:text-rose-400">
                          {payout.paidAdvanceUsd > 0
                            ? `-${formatMoney(payout.paidAdvanceUsd, currency, locale)}`
                            : '—'}
                        </div>
                      </div>
                    </div>

                    {canManageHr && emp.compensationType !== 'fixed' && (
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#e5e5ea]/70 dark:border-[#2c2c2e]">
                        <span className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          {t(locale, 'hrPayrollColMonthlySales')}
                        </span>
                        <input
                          type="number"
                          min={0}
                          step={500}
                          dir="ltr"
                          defaultValue={emp.monthlySalesVolumeUsd ?? 0}
                          onBlur={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            if (val !== (emp.monthlySalesVolumeUsd ?? 0)) {
                              void updateEmployee(emp.id, { monthlySalesVolumeUsd: val });
                            }
                          }}
                          className="w-28 px-3 py-1 text-[12px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] tabular-nums dark:bg-[#1c1c1e] dark:border-[#38383a]"
                        />
                      </div>
                    )}
                  </div>
                );
              }}
              renderDesktopTable={() => (
                <div className="overflow-x-auto pt-2">
                  <table className="w-full text-[13.5px]">
                    <thead>
                      <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73] whitespace-nowrap dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                        <th className="text-start font-medium py-3 pe-4">
                          {t(locale, 'hrPayrollColEmployee')}
                        </th>
                        <th className="text-start font-medium py-3 px-3">
                          {t(locale, 'hrPayrollColBaseSalary')}
                        </th>
                        <th className="text-start font-medium py-3 px-3">
                          {t(locale, 'hrPayrollColMonthlySales')}
                        </th>
                        <th className="text-start font-medium py-3 px-3">
                          {t(locale, 'hrPayrollColCommission')}
                        </th>
                        <th className="text-start font-medium py-3 px-3">
                          {t(locale, 'hrPayrollColAdvanceDeduction')}
                        </th>
                        <th className="text-end font-medium py-3 ps-4">
                          {t(locale, 'hrPayrollColNetPayable')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                      {state.employees.map((emp) => {
                        const payout = employeePayouts.get(emp.id);
                        if (!payout) return null;
                        return (
                          <tr key={emp.id} className="hover:bg-[#f5f5f7]/60 dark:hover:bg-[#2c2c2e]/60">
                            <td className="py-3.5 pe-4 whitespace-nowrap">
                              <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                                {pickText(emp.name, locale)}
                              </div>
                              <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                                {t(
                                  locale,
                                  `hrCompType_${emp.compensationType ?? 'fixed'}` as UiKey,
                                )}
                                {emp.compensationType !== 'fixed'
                                  ? ` · ${t(
                                      locale,
                                      `hrCommMode_${emp.commissionTierMode ?? 'marginal'}` as UiKey,
                                    )}`
                                  : ''}
                              </div>
                            </td>
                            <td className="py-3.5 px-3 tabular-nums text-[#1d1d1f] whitespace-nowrap dark:text-[#f5f5f7]">
                              {formatMoney(payout.baseSalaryUsd, currency, locale)}
                            </td>
                            <td className="py-3.5 px-3 tabular-nums whitespace-nowrap">
                              {canManageHr && emp.compensationType !== 'fixed' ? (
                                <input
                                  type="number"
                                  min={0}
                                  step={500}
                                  dir="ltr"
                                  defaultValue={emp.monthlySalesVolumeUsd ?? 0}
                                  onBlur={(e) => {
                                    const val = Math.max(0, Number(e.target.value) || 0);
                                    if (val !== (emp.monthlySalesVolumeUsd ?? 0)) {
                                      void updateEmployee(emp.id, {
                                        monthlySalesVolumeUsd: val,
                                      });
                                    }
                                  }}
                                  className="w-32 px-3 py-1 text-[12.5px] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] tabular-nums dark:bg-[#2c2c2e] dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                                />
                              ) : (
                                <span className="text-[#6e6e73] dark:text-[#a1a1a6]">
                                  {formatMoney(
                                    emp.monthlySalesVolumeUsd ?? 0,
                                    currency,
                                    locale,
                                  )}
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-3 tabular-nums font-medium text-emerald-700 whitespace-nowrap dark:text-emerald-400">
                              +{formatMoney(payout.commissionUsd, currency, locale)}
                            </td>
                            <td className="py-3.5 px-3 tabular-nums text-rose-700 whitespace-nowrap dark:text-rose-400">
                              {payout.paidAdvanceUsd > 0
                                ? `-${formatMoney(payout.paidAdvanceUsd, currency, locale)}`
                                : '—'}
                            </td>
                            <td className="py-3.5 ps-4 text-end tabular-nums font-semibold text-[#1d1d1f] whitespace-nowrap dark:text-[#f5f5f7]">
                              {formatMoney(payout.netPayableUsd, currency, locale)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            />
          </div>
        </div>
      )}

      {/* TAB 5: PAYSLIPS ISSUANCE & LEDGER SETTLEMENT */}
      {tab === 'payslips' && (
        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="px-6 py-4 border-b border-[#d2d2d7]/60 flex flex-wrap items-center justify-between gap-3 dark:border-[#38383a]/60">
            <div>
              <h3 className="font-display text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'hrPayslipsHeading')}
              </h3>
              <p className="text-[12.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {t(locale, 'hrPayslipsSubtitle')}
              </p>
            </div>
          </div>

          <ResponsiveDataView
            items={payslips}
            keyExtractor={(ps) => ps.id}
            mobileListClassName="p-3 space-y-2.5 bg-[#fbfbfd]/50 dark:bg-[#161618]"
            emptyState={
              <div className="px-6 py-10 text-center text-[13px] text-[#86868b] dark:text-[#8e8e93]">
                {t(locale, 'hrNoPayslipsYet')}
              </div>
            }
            renderMobileCard={(ps) => {
              const emp = employeeMap.get(ps.employeeId);
              return (
                <div className="rounded-[16px] border border-[#e5e5ea] bg-white p-3.5 space-y-2.5 dark:border-[#2c2c2e] dark:bg-[#1c1c1e]">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-[13.5px] text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                        {emp ? pickText(emp.name, locale) : ps.employeeId}
                      </div>
                      <div className="text-[11.5px] font-mono text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                        {ps.number} · {ps.periodLabel}
                      </div>
                    </div>
                    <div className="text-end shrink-0">
                      <span
                        className={`text-[12px] font-semibold ${
                          ps.status === 'paid'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {t(locale, `hrPayslipStatus_${ps.status}` as UiKey)}
                      </span>
                      {ps.paidAt && (
                        <div className="text-[10.5px] text-[#86868b] tabular-nums dark:text-[#8e8e93]">
                          {formatDate(ps.paidAt, calendar, locale)}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#f2f2f5] dark:border-[#2c2c2e]">
                    <div className="font-mono text-[14px] font-semibold text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                      {formatMoney(ps.netPayableUsd, currency, locale)}
                    </div>
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setViewingPayslip(ps)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7]/80 rounded-full hover:bg-[#e8e8ed] dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a]/80"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>{t(locale, 'hrPayslipViewBtn')}</span>
                      </button>
                      {canManageHr && ps.status === 'issued' && (
                        <>
                          <button
                            type="button"
                            onClick={() => void payPayslip(ps.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11.5px] font-medium text-white bg-emerald-600 rounded-full hover:bg-emerald-700"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{t(locale, 'hrPayslipPayBtn')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingDelete({
                                kind: 'payslip',
                                id: ps.id,
                                label: `${ps.number} · ${ps.periodLabel}`,
                              })
                            }
                            className="p-1.5 text-[#6e6e73] hover:text-rose-600 dark:text-[#a1a1a6] dark:hover:text-rose-300"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            }}
            renderDesktopTable={() => (
              <div className="overflow-x-auto">
                <table className="w-full text-[13.5px]">
                  <thead>
                    <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73] whitespace-nowrap dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                      <th className="text-start font-medium px-6 py-3.5">
                        {t(locale, 'hrPayslipNumberCol')}
                      </th>
                      <th className="text-start font-medium px-4 py-3.5">
                        {t(locale, 'hrEmployeeLabel')}
                      </th>
                      <th className="text-start font-medium px-4 py-3.5">
                        {t(locale, 'hrPayslipPeriodCol')}
                      </th>
                      <th className="text-start font-medium px-4 py-3.5">
                        {t(locale, 'hrPayrollColNetPayable')}
                      </th>
                      <th className="text-start font-medium px-4 py-3.5">
                        {t(locale, 'status')}
                      </th>
                      <th className="text-end font-medium px-6 py-3.5">
                        {t(locale, 'actions')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                    {payslips.map((ps) => {
                      const emp = employeeMap.get(ps.employeeId);

                      return (
                        <tr key={ps.id} className="hover:bg-[#f5f5f7]/60 dark:hover:bg-[#2c2c2e]/60">
                          <td className="px-6 py-3.5 font-mono text-[12.5px] font-semibold text-[#1d1d1f] whitespace-nowrap dark:text-[#f5f5f7]">
                            {ps.number}
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                              {emp ? pickText(emp.name, locale) : ps.employeeId}
                            </div>
                            {emp && (
                              <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                                {pickText(emp.department, locale)}
                                {emp.employeeCode ? ` · ${emp.employeeCode}` : ''}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-[12.5px] text-[#424245] whitespace-nowrap dark:text-[#d1d1d6]">
                            {ps.periodLabel}
                          </td>
                          <td className="px-4 py-3.5 tabular-nums font-semibold text-[#1d1d1f] whitespace-nowrap dark:text-[#f5f5f7]">
                            {formatMoney(ps.netPayableUsd, currency, locale)}
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <span
                              className={`text-[12.5px] font-semibold ${
                                ps.status === 'paid'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {t(locale, `hrPayslipStatus_${ps.status}` as UiKey)}
                            </span>
                            {ps.paidAt && (
                              <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                                {formatDate(ps.paidAt, calendar, locale)}
                              </div>
                            )}
                          </td>
                          <td className="px-6 py-3.5 text-end whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setViewingPayslip(ps)}
                                className="inline-flex items-center gap-1 px-3 py-1 text-[12px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7]/80 rounded-full hover:bg-[#e8e8ed] dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a]/80 dark:hover:bg-[#3a3a3c]"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>{t(locale, 'hrPayslipViewBtn')}</span>
                              </button>
                              {canManageHr && ps.status === 'issued' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void payPayslip(ps.id)}
                                    className="inline-flex items-center gap-1 px-3 py-1 text-[12px] font-medium text-white bg-emerald-600 rounded-full hover:bg-emerald-700"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    <span>{t(locale, 'hrPayslipPayBtn')}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPendingDelete({
                                        kind: 'payslip',
                                        id: ps.id,
                                        label: `${ps.number} · ${ps.periodLabel}`,
                                      })
                                    }
                                    className="p-1.5 text-[#6e6e73] hover:text-rose-600 dark:text-[#a1a1a6] dark:hover:text-rose-300"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          />
        </div>
      )}

      {/* TAB 6: DAILY & HOURLY LEAVE REQUESTS */}
      {tab === 'leaves' && (
        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <ResponsiveDataView
            items={state.hrLeaveRequests}
            keyExtractor={(lv) => lv.id}
            mobileListClassName="p-3 space-y-2.5 bg-[#fbfbfd]/50 dark:bg-[#161618]"
            emptyState={
              <div className="px-6 py-10 text-center text-[13px] text-[#86868b] dark:text-[#8e8e93]">
                {t(locale, 'hrNoLeaves')}
              </div>
            }
            renderMobileCard={(lv) => {
              const emp = employeeMap.get(lv.employeeId);
              const statusColor =
                lv.status === 'approved'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : lv.status === 'rejected'
                    ? 'text-rose-700 dark:text-rose-400'
                    : 'text-amber-700 dark:text-amber-400';

              return (
                <div className="rounded-[16px] border border-[#e5e5ea] bg-white p-3.5 space-y-2.5 dark:border-[#2c2c2e] dark:bg-[#1c1c1e]">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-[13.5px] text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                        {emp ? pickText(emp.name, locale) : lv.employeeId}
                      </div>
                      <div className="text-[12px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                        {t(locale, `leaveType_${lv.leaveType}` as UiKey)} ·{' '}
                        {lv.durationUnit === 'hourly'
                          ? `${t(locale, 'hrLeaveUnit_hourly')} (${formatNumber(lv.hoursCount ?? 2, locale)} ${t(locale, 'hrHoursUnit')})`
                          : t(locale, 'hrLeaveUnit_daily')}
                      </div>
                    </div>
                    <span className={`text-[12px] font-semibold shrink-0 ${statusColor}`}>
                      {t(locale, `leaveStatus_${lv.status}` as UiKey)}
                    </span>
                  </div>

                  <div className="text-[12px] text-[#424245] tabular-nums dark:text-[#d1d1d6]">
                    {lv.durationUnit === 'hourly' ? (
                      <>
                        {formatDate(lv.startDate, calendar, locale)} ·{' '}
                        <span className="font-mono">
                          {lv.startTime || '09:00'} → {lv.endTime || '11:00'}
                        </span>
                      </>
                    ) : (
                      <>
                        {formatDate(lv.startDate, calendar, locale)} →{' '}
                        {formatDate(lv.endDate, calendar, locale)}
                      </>
                    )}
                  </div>

                  {lv.reason && (
                    <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">{lv.reason}</p>
                  )}

                  {canManageHr && lv.status === 'pending' && (
                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#f2f2f5] dark:border-[#2c2c2e]">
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
                        className="px-3 py-1 text-[12px] font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-full hover:bg-rose-100 dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30"
                      >
                        {t(locale, 'hrRejectBtn')}
                      </button>
                    </div>
                  )}
                </div>
              );
            }}
            renderDesktopTable={() => (
              <div className="overflow-x-auto">
                <table className="w-full text-[13.5px]">
                  <thead>
                    <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73] whitespace-nowrap dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                      <th className="text-start font-medium px-6 py-3.5">
                        {t(locale, 'hrEmployeeLabel')}
                      </th>
                      <th className="text-start font-medium px-4 py-3.5">
                        {t(locale, 'hrLeaveTypeLabel')}
                      </th>
                      <th className="text-start font-medium px-4 py-3.5">
                        {t(locale, 'hrLeaveDurationUnitLabel')}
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
                  <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                    {state.hrLeaveRequests.map((lv) => {
                      const emp = employeeMap.get(lv.employeeId);
                      const statusColor =
                        lv.status === 'approved'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : lv.status === 'rejected'
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-amber-700 dark:text-amber-400';

                      return (
                        <tr key={lv.id} className="hover:bg-[#f5f5f7]/60 dark:hover:bg-[#2c2c2e]/60">
                          <td className="px-6 py-3.5 whitespace-nowrap">
                            <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                              {emp ? pickText(emp.name, locale) : lv.employeeId}
                            </div>
                            {emp && (
                              <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                                {pickText(emp.department, locale)}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-[13px] text-[#424245] whitespace-nowrap dark:text-[#d1d1d6]">
                            {t(locale, `leaveType_${lv.leaveType}` as UiKey)}
                          </td>
                          <td className="px-4 py-3.5 text-[13px] text-[#1d1d1f] whitespace-nowrap dark:text-[#f5f5f7]">
                            {lv.durationUnit === 'hourly' ? (
                              <span className="font-medium text-[#0071e3] dark:text-[#2997ff]">
                                {t(locale, 'hrLeaveUnit_hourly')} (
                                {formatNumber(lv.hoursCount ?? 2, locale)}{' '}
                                {t(locale, 'hrHoursUnit')})
                              </span>
                            ) : (
                              <span>{t(locale, 'hrLeaveUnit_daily')}</span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-[13px] text-[#1d1d1f] tabular-nums whitespace-nowrap dark:text-[#f5f5f7]">
                            {lv.durationUnit === 'hourly' ? (
                              <div>
                                <div>{formatDate(lv.startDate, calendar, locale)}</div>
                                <div className="text-[12px] text-[#6e6e73] font-mono dark:text-[#a1a1a6]">
                                  {lv.startTime || '09:00'} → {lv.endTime || '11:00'}
                                </div>
                              </div>
                            ) : (
                              <span>
                                {formatDate(lv.startDate, calendar, locale)} →{' '}
                                {formatDate(lv.endDate, calendar, locale)}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-[13px] text-[#424245] max-w-xs truncate dark:text-[#d1d1d6]">
                            {lv.reason}
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <div className={`text-[13px] font-medium ${statusColor}`}>
                              {t(locale, `leaveStatus_${lv.status}` as UiKey)}
                            </div>
                            {lv.reviewedByName && (
                              <div className="text-[11.5px] text-[#86868b] dark:text-[#8e8e93]">
                                {lv.reviewedByName}
                              </div>
                            )}
                          </td>
                          {canManageHr && (
                            <td className="px-6 py-3.5 text-end whitespace-nowrap">
                              {lv.status === 'pending' ? (
                                <div className="inline-flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void reviewLeaveRequest(lv.id, 'approved')
                                    }
                                    className="inline-flex items-center gap-1 px-3 py-1 text-[12px] font-medium text-white bg-emerald-600 rounded-full hover:bg-emerald-700"
                                  >
                                    <Check className="w-3 h-3" />
                                    <span>{t(locale, 'hrApproveBtn')}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void reviewLeaveRequest(lv.id, 'rejected')
                                    }
                                    className="px-3 py-1 text-[12px] font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-full hover:bg-rose-100 dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30 dark:hover:bg-rose-500/25"
                                  >
                                    {t(locale, 'hrRejectBtn')}
                                  </button>
                                </div>
                              ) : (
                                <span className="text-[12px] text-[#86868b] dark:text-[#8e8e93]">—</span>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          />
        </div>
      )}

      {/* TAB 7: SALARY ADVANCES (WITH DOUBLE-ENTRY GENERAL LEDGER INTEGRATION) */}
      {tab === 'advances' && (
        <div className="space-y-4">
          <div className="bg-[#f5f5f7] border border-[#d2d2d7]/70 rounded-[16px] px-4 py-3 text-[12.5px] text-[#424245] dark:bg-[#2c2c2e] dark:border-[#38383a]/70 dark:text-[#d1d1d6]">
            {t(locale, 'hrAdvanceLedgerHint')}
          </div>

          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <ResponsiveDataView
              items={salaryAdvances}
              keyExtractor={(adv) => adv.id}
              mobileListClassName="p-3 space-y-2.5 bg-[#fbfbfd]/50 dark:bg-[#161618]"
              emptyState={
                <div className="px-6 py-10 text-center text-[13px] text-[#86868b] dark:text-[#8e8e93]">
                  {t(locale, 'hrNoAdvancesYet')}
                </div>
              }
              renderMobileCard={(adv) => {
                const emp = employeeMap.get(adv.employeeId);
                const statusColor =
                  adv.status === 'paid'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : adv.status === 'approved'
                      ? 'text-[#0071e3] dark:text-[#2997ff]'
                      : adv.status === 'rejected'
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-amber-700 dark:text-amber-400';

                return (
                  <div className="rounded-[16px] border border-[#e5e5ea] bg-white p-3.5 space-y-2.5 dark:border-[#2c2c2e] dark:bg-[#1c1c1e]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-[13.5px] text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                          {emp ? pickText(emp.name, locale) : adv.employeeId}
                        </div>
                        <div className="text-[11.5px] font-mono text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                          {t(locale, 'hrAdvanceRepaymentMonthLabel')}: {adv.repaymentMonth}
                        </div>
                      </div>
                      <span className={`text-[12px] font-semibold shrink-0 ${statusColor}`}>
                        {t(locale, `hrAdvanceStatus_${adv.status}` as UiKey)}
                      </span>
                    </div>

                    {adv.reason && (
                      <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">{adv.reason}</p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#f2f2f5] dark:border-[#2c2c2e]">
                      <div className="font-mono text-[14px] font-semibold text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                        {formatMoney(adv.amountUsd, currency, locale)}
                      </div>
                      {canManageHr && (
                        <div className="inline-flex flex-wrap items-center gap-1.5">
                          {adv.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                onClick={() => void reviewSalaryAdvance(adv.id, 'approved')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11.5px] font-medium text-white bg-emerald-600 rounded-full hover:bg-emerald-700"
                              >
                                <Check className="w-3 h-3" />
                                <span>{t(locale, 'hrApproveBtn')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void reviewSalaryAdvance(adv.id, 'rejected')}
                                className="px-2.5 py-1 text-[11.5px] font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-full dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30"
                              >
                                {t(locale, 'hrRejectBtn')}
                              </button>
                            </>
                          )}
                          {(adv.status === 'pending' || adv.status === 'approved') && (
                            <button
                              type="button"
                              onClick={() => void paySalaryAdvance(adv.id)}
                              className="inline-flex items-center gap-1 px-3 py-1 text-[11.5px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed]"
                            >
                              <Banknote className="w-3.5 h-3.5" />
                              <span>{t(locale, 'hrAdvanceDisburseBtn')}</span>
                            </button>
                          )}
                          {adv.status === 'paid' && (
                            <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                              Dr 1150 / Cr 1010
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              }}
              renderDesktopTable={() => (
                <div className="overflow-x-auto">
                  <table className="w-full text-[13.5px]">
                    <thead>
                      <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73] whitespace-nowrap dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                        <th className="text-start font-medium px-6 py-3.5">
                          {t(locale, 'hrEmployeeLabel')}
                        </th>
                        <th className="text-start font-medium px-4 py-3.5">
                          {t(locale, 'hrAdvanceAmountLabel')}
                        </th>
                        <th className="text-start font-medium px-4 py-3.5">
                          {t(locale, 'hrAdvanceRepaymentMonthLabel')}
                        </th>
                        <th className="text-start font-medium px-4 py-3.5">
                          {t(locale, 'hrAdvanceReasonLabel')}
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
                    <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                      {salaryAdvances.map((adv) => {
                        const emp = employeeMap.get(adv.employeeId);
                        const statusColor =
                          adv.status === 'paid'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : adv.status === 'approved'
                              ? 'text-[#0071e3] dark:text-[#2997ff]'
                              : adv.status === 'rejected'
                                ? 'text-rose-700 dark:text-rose-400'
                                : 'text-amber-700 dark:text-amber-400';

                        return (
                          <tr key={adv.id} className="hover:bg-[#f5f5f7]/60 dark:hover:bg-[#2c2c2e]/60">
                            <td className="px-6 py-3.5 whitespace-nowrap">
                              <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                                {emp ? pickText(emp.name, locale) : adv.employeeId}
                              </div>
                              {emp && (
                                <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                                  {pickText(emp.department, locale)}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3.5 font-semibold text-[#1d1d1f] tabular-nums whitespace-nowrap dark:text-[#f5f5f7]">
                              {formatMoney(adv.amountUsd, currency, locale)}
                            </td>
                            <td className="px-4 py-3.5 text-[13px] text-[#424245] font-mono whitespace-nowrap dark:text-[#d1d1d6]">
                              {adv.repaymentMonth}
                            </td>
                            <td className="px-4 py-3.5 text-[13px] text-[#424245] max-w-xs truncate dark:text-[#d1d1d6]">
                              {adv.reason}
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <div className={`text-[13px] font-medium ${statusColor}`}>
                                {t(locale, `hrAdvanceStatus_${adv.status}` as UiKey)}
                              </div>
                              {adv.reviewedByName && (
                                <div className="text-[11.5px] text-[#86868b] dark:text-[#8e8e93]">
                                  {adv.reviewedByName}
                                </div>
                              )}
                            </td>
                            {canManageHr && (
                              <td className="px-6 py-4 text-end whitespace-nowrap">
                                <div className="inline-flex items-center gap-2">
                                  {adv.status === 'pending' && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void reviewSalaryAdvance(adv.id, 'approved')
                                        }
                                        className="inline-flex items-center gap-1 px-3 py-1 text-[12px] font-medium text-white bg-emerald-600 rounded-full hover:bg-emerald-700"
                                      >
                                        <Check className="w-3 h-3" />
                                        <span>{t(locale, 'hrApproveBtn')}</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void reviewSalaryAdvance(adv.id, 'rejected')
                                        }
                                        className="px-3 py-1 text-[12px] font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-full hover:bg-rose-100 dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30 dark:hover:bg-rose-500/25"
                                      >
                                        {t(locale, 'hrRejectBtn')}
                                      </button>
                                    </>
                                  )}
                                  {(adv.status === 'pending' ||
                                    adv.status === 'approved') && (
                                    <button
                                      type="button"
                                      onClick={() => void paySalaryAdvance(adv.id)}
                                      className="inline-flex items-center gap-1 px-3.5 py-1 text-[12px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed]"
                                    >
                                      <Banknote className="w-3.5 h-3.5" />
                                      <span>{t(locale, 'hrAdvanceDisburseBtn')}</span>
                                    </button>
                                  )}
                                  {adv.status === 'paid' && (
                                    <span className="text-[12px] font-mono text-emerald-700 dark:text-emerald-400">
                                      Dr 1150 / Cr 1010
                                    </span>
                                  )}
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            />
          </div>
        </div>
      )}

      {/* MODAL 1: CREATE / FULL EDIT EMPLOYEE */}
      {empModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setEmpModalOpen(false)}
        >
          <form
            onSubmit={handleSaveEmployee}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-6 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6 max-h-[90vh] overflow-y-auto dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {editingEmployeeId
                  ? t(locale, 'hrEditEmployeeTitle')
                  : t(locale, 'hrNewEmployeeBtn')}
              </h3>
              <button
                type="button"
                onClick={() => setEmpModalOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Section 1: Personal Profile, Department & Leave Quota */}
            <div className="space-y-4">
              <h4 className="text-[13.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'hrSectionProfile')}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {t(locale, 'authFullNameLabel')}
                  </label>
                  <input
                    required
                    value={empName}
                    onChange={(e) => setEmpName(e.target.value)}
                    placeholder={t(locale, 'hrFullNamePh')}
                    className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {t(locale, 'hrEmployeeCodeLabel')}
                  </label>
                  <input
                    dir="ltr"
                    value={empCode}
                    onChange={(e) => setEmpCode(e.target.value)}
                    placeholder={t(locale, 'hrEmployeeCodePh')}
                    className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] font-mono dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {t(locale, 'roleTitle')}
                  </label>
                  <input
                    required
                    value={empRole}
                    onChange={(e) => setEmpRole(e.target.value)}
                    placeholder={t(locale, 'hrRolePh')}
                    className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {t(locale, 'hrSelectDepartmentLabel')}
                  </label>
                  <select
                    value={empDepartmentId}
                    onChange={(e) => setEmpDepartmentId(e.target.value)}
                    className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  >
                    <option value="">{t(locale, 'hrCustomDepartmentOption')}</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {pickText(d.name, locale)} ({d.code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {!empDepartmentId && (
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {t(locale, 'department')}
                  </label>
                  <input
                    value={empDeptManual}
                    onChange={(e) => setEmpDeptManual(e.target.value)}
                    placeholder={t(locale, 'hrDeptPh')}
                    className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {t(locale, 'emailLabel')}
                  </label>
                  <input
                    required
                    type="email"
                    dir="ltr"
                    value={empEmail}
                    onChange={(e) => setEmpEmail(e.target.value)}
                    placeholder="member@company.com"
                    className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {t(locale, 'hrPhoneLabel')}
                  </label>
                  <input
                    dir="ltr"
                    value={empPhone}
                    onChange={(e) => setEmpPhone(e.target.value)}
                    placeholder={t(locale, 'hrPhonePh')}
                    className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {t(locale, 'hrAnnualLeaveQuotaLabel')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={365}
                    dir="ltr"
                    value={empLeaveQuota}
                    onChange={(e) =>
                      setEmpLeaveQuota(Math.max(0, Number(e.target.value) || 0))
                    }
                    className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
              </div>
            </div>

            {/* Section 2: System Access, Custom RBAC Role & Granular Permissions */}
            {(() => {
              const editingEmp = editingEmployeeId
                ? employeeMap.get(editingEmployeeId)
                : undefined;
              const editingRole = editingEmp?.access?.workspaceRole;
              const isEditingAdminOrOwner =
                editingRole === 'owner' || editingRole === 'admin';
              const selectedCustomRole = empCustomRoleId
                ? customRoleMap.get(empCustomRoleId)
                : undefined;
              const effectiveSourceLabel = isEditingAdminOrOwner
                ? t(locale, 'hrEffectiveSourceAdmin')
                : empCustomPermissions.length > 0
                  ? t(locale, 'hrEffectiveSourceDirect')
                  : selectedCustomRole
                    ? t(locale, 'hrEffectiveSourceRole')
                    : t(locale, 'hrEffectiveSourceBase');
              const effectivePreviewCount = isEditingAdminOrOwner
                ? getPermissionsForWorkspaceRole(editingRole).length
                : empCustomPermissions.length > 0
                  ? empCustomPermissions.length
                  : selectedCustomRole
                    ? selectedCustomRole.permissions.length
                    : getPermissionsForWorkspaceRole(
                        editingRole ?? (empSendInvite ? empInviteRole : 'member'),
                      ).length;

              return (
            <div className="space-y-3 border-t border-[#d2d2d7]/60 pt-4 dark:border-[#38383a]/60">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-[13.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'hrSectionPermissions')}
                </h4>
                <span className="text-[11.5px] font-medium px-2.5 py-0.5 rounded-full bg-[#f5f5f7] border border-[#d2d2d7]/70 text-[#1d1d1f] tabular-nums dark:bg-[#2c2c2e] dark:border-[#38383a]/70 dark:text-[#f5f5f7]">
                  {effectiveSourceLabel} · {formatNumber(effectivePreviewCount, locale)}{' '}
                  {t(locale, 'hrPermissionsCountSuffix')}
                </span>
              </div>

              {isEditingAdminOrOwner && (
                <div className="p-3 rounded-[14px] bg-amber-50 border border-amber-200 text-[12px] text-amber-900 leading-relaxed dark:bg-amber-500/15 dark:border-amber-500/30 dark:text-amber-300">
                  {t(locale, 'hrAdminOverrideWarning')}
                </div>
              )}

              {!editingEmployeeId && canInviteMembers && (
                <div className="p-3.5 rounded-[16px] bg-[#f5f5f7]/70 border border-[#d2d2d7]/70 space-y-3 dark:bg-[#2c2c2e]/70 dark:border-[#38383a]/70">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={empSendInvite}
                      onChange={(e) => setEmpSendInvite(e.target.checked)}
                      className="mt-1 h-4 w-4 rounded accent-[#0071e3]"
                    />
                    <div className="space-y-0.5">
                      <div className="text-[13px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {t(locale, 'hrSendInviteOnCreateLabel')}
                      </div>
                      <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        {t(locale, 'hrSendInviteOnCreateHint')}
                      </div>
                    </div>
                  </label>

                  {empSendInvite && (
                    <div className="max-w-xs ps-6">
                      <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                        {t(locale, 'hrInviteWorkspaceRoleLabel')}
                      </label>
                      <select
                        value={empInviteRole}
                        onChange={(e) =>
                          setEmpInviteRole(e.target.value as WorkspaceRole)
                        }
                        className="w-full px-4 py-2 text-[13px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                      >
                        {assignableRoles.map((role) => (
                          <option key={role} value={role}>
                            {tRoleName(locale, role)}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {t(locale, 'hrAssignedCustomRoleLabel')}
                  </label>
                  <select
                    value={empCustomRoleId}
                    onChange={(e) => setEmpCustomRoleId(e.target.value)}
                    className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  >
                    <option value="">{t(locale, 'hrNoCustomRoleOption')}</option>
                    {customRoles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {pickText(r.name, locale)} ({r.permissions.length}{' '}
                        {t(locale, 'hrPermissionsCountSuffix')})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap gap-2">
                  {empCustomRoleId && empCustomPermissions.length === 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const r = customRoleMap.get(empCustomRoleId);
                        if (r) setEmpCustomPermissions([...r.permissions]);
                      }}
                      className="px-3.5 py-2 text-[12px] font-medium text-[#0071e3] bg-[#0071e3]/10 rounded-full hover:bg-[#0071e3]/15 dark:text-[#2997ff]"
                    >
                      {t(locale, 'hrUseRolePermissionsBtn')}
                    </button>
                  )}
                  {empCustomPermissions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setEmpCustomPermissions([])}
                      className="px-3.5 py-2 text-[12px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7]/70 rounded-full hover:bg-[#e8e8ed] dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a]/70 dark:hover:bg-[#3a3a3c]"
                    >
                      {empCustomRoleId
                        ? t(locale, 'hrFollowRoleLiveBtn')
                        : t(locale, 'hrClearCustomPermissionsBtn')}
                    </button>
                  )}
                </div>
              </div>

              <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {t(locale, 'hrGranularPermissionsHint')}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#f5f5f7]/60 border border-[#d2d2d7]/60 rounded-[16px] p-3.5 dark:bg-[#2c2c2e]/60 dark:border-[#38383a]/60">
                {PERMISSION_GROUPS.map((group) => (
                  <div key={group.groupLabelEn} className="space-y-1.5">
                    <div className="text-[11.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {locale === 'fa' ? group.groupLabelFa : group.groupLabelEn}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {group.permissions.map((perm) => {
                        const checked = empCustomPermissions.includes(perm);
                        return (
                          <button
                            key={perm}
                            type="button"
                            onClick={() => toggleEmployeePermission(perm)}
                            className={`px-2.5 py-1 text-[11.5px] font-mono rounded-full border transition-all ${
                              checked
                                ? 'bg-[#0071e3] text-white border-[#0071e3]'
                                : 'bg-white text-[#424245] border-[#d2d2d7] hover:bg-[#f5f5f7] dark:bg-[#1c1c1e] dark:text-[#d1d1d6] dark:border-[#38383a] dark:hover:bg-[#2c2c2e]'
                            }`}
                          >
                            {perm}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
              );
            })()}

            {/* Section 3: Compensation Model & Marginal / Non-Marginal Tiers */}
            <div className="space-y-4 border-t border-[#d2d2d7]/60 pt-4 dark:border-[#38383a]/60">
              <h4 className="text-[13.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'hrSectionCompensation')}
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {t(locale, 'hrSelectCompPlanLabel')}
                  </label>
                  <select
                    value={empCompPlanId}
                    onChange={(e) =>
                      handleApplyCompPlanToEmployeeForm(e.target.value)
                    }
                    className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  >
                    <option value="">{t(locale, 'hrCustomCompPlanOption')}</option>
                    {compensationPlans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {pickText(p.name, locale)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {t(locale, 'hrCompModelTypeLabel')}
                  </label>
                  <select
                    value={empCompType}
                    onChange={(e) =>
                      setEmpCompType(e.target.value as CompensationModelType)
                    }
                    className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  >
                    {COMP_TYPES.map((ct) => (
                      <option key={ct} value={ct}>
                        {t(locale, `hrCompType_${ct}` as UiKey)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                {empCompType !== 'commission_only' && (
                  <div>
                    <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                      {t(locale, 'hrBaseSalaryLabel')} (USD)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={50}
                      dir="ltr"
                      value={empBaseSalaryUsd}
                      onChange={(e) =>
                        setEmpBaseSalaryUsd(Math.max(0, Number(e.target.value) || 0))
                      }
                      className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                    />
                  </div>
                )}

                {empCompType !== 'fixed' && (
                  <>
                    <div>
                      <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                        {t(locale, 'hrCommissionModeLabel')}
                      </label>
                      <select
                        value={empCommMode}
                        onChange={(e) =>
                          setEmpCommMode(e.target.value as CommissionTierMode)
                        }
                        className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                      >
                        {COMM_MODES.map((cm) => (
                          <option key={cm} value={cm}>
                            {t(locale, `hrCommMode_${cm}` as UiKey)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                        {t(locale, 'hrMonthlySalesVolumeLabel')} (USD)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={500}
                        dir="ltr"
                        value={empMonthlySalesUsd}
                        onChange={(e) =>
                          setEmpMonthlySalesUsd(
                            Math.max(0, Number(e.target.value) || 0),
                          )
                        }
                        className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                      />
                    </div>
                  </>
                )}
              </div>

              {empCompType !== 'fixed' && empCommMode === 'flat' && (
                <div className="max-w-xs">
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {t(locale, 'hrFlatCommissionLabel')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    dir="ltr"
                    value={empFlatCommPercent}
                    onChange={(e) =>
                      setEmpFlatCommPercent(
                        Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                      )
                    }
                    className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
              )}

              {empCompType !== 'fixed' && empCommMode !== 'flat' && (
                <div className="space-y-2.5 bg-[#f5f5f7]/60 border border-[#d2d2d7]/60 rounded-[16px] p-4 dark:bg-[#2c2c2e]/60 dark:border-[#38383a]/60">
                  <div className="flex items-center justify-between">
                    <span className="text-[12.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {t(locale, 'hrCommissionTiersTitle')}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setEmpCommTiers((prev) => {
                          const last = prev[prev.length - 1];
                          const nextMin = last?.maxSalesUsd ?? (last?.minSalesUsd ?? 0) + 10000;
                          return [
                            ...prev,
                            {
                              id: `tier-${Date.now()}`,
                              minSalesUsd: nextMin,
                              maxSalesUsd: null,
                              ratePercent: (last?.ratePercent ?? 5) + 3,
                            },
                          ];
                        })
                      }
                      className="inline-flex items-center gap-1 px-3 py-1 text-[12px] font-medium text-[#0071e3] bg-white border border-[#d2d2d7] rounded-full hover:bg-[#f5f5f7] dark:text-[#2997ff] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:bg-[#2c2c2e]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t(locale, 'hrAddTierBtn')}</span>
                    </button>
                  </div>

                  <div className="space-y-2">
                    {empCommTiers.map((tier, idx) => (
                      <div
                        key={tier.id}
                        className="grid grid-cols-12 gap-2 items-center"
                      >
                        <div className="col-span-4">
                          <label className="block text-[11px] text-[#6e6e73] mb-0.5 dark:text-[#a1a1a6]">
                            {t(locale, 'hrTierMinSalesLabel')}
                          </label>
                          <input
                            type="number"
                            min={0}
                            dir="ltr"
                            value={tier.minSalesUsd}
                            onChange={(e) => {
                              const val = Math.max(0, Number(e.target.value) || 0);
                              setEmpCommTiers((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, minSalesUsd: val } : item,
                                ),
                              );
                            }}
                            className="w-full px-3 py-1.5 text-[12.5px] bg-white border border-[#d2d2d7] rounded-full dark:bg-[#1c1c1e] dark:border-[#38383a]"
                          />
                        </div>
                        <div className="col-span-4">
                          <label className="block text-[11px] text-[#6e6e73] mb-0.5 dark:text-[#a1a1a6]">
                            {t(locale, 'hrTierMaxSalesLabel')}
                          </label>
                          <input
                            type="number"
                            min={0}
                            dir="ltr"
                            placeholder={t(locale, 'hrTierUnlimitedPlaceholder')}
                            value={tier.maxSalesUsd ?? ''}
                            onChange={(e) => {
                              const raw = e.target.value.trim();
                              setEmpCommTiers((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? {
                                        ...item,
                                        maxSalesUsd:
                                          raw === ''
                                            ? null
                                            : Math.max(0, Number(raw) || 0),
                                      }
                                    : item,
                                ),
                              );
                            }}
                            className="w-full px-3 py-1.5 text-[12.5px] bg-white border border-[#d2d2d7] rounded-full dark:bg-[#1c1c1e] dark:border-[#38383a]"
                          />
                        </div>
                        <div className="col-span-3">
                          <label className="block text-[11px] text-[#6e6e73] mb-0.5 dark:text-[#a1a1a6]">
                            {t(locale, 'hrTierRatePercentLabel')}
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step={0.5}
                            dir="ltr"
                            value={tier.ratePercent}
                            onChange={(e) => {
                              const val = Math.max(
                                0,
                                Math.min(100, Number(e.target.value) || 0),
                              );
                              setEmpCommTiers((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, ratePercent: val } : item,
                                ),
                              );
                            }}
                            className="w-full px-3 py-1.5 text-[12.5px] bg-white border border-[#d2d2d7] rounded-full dark:bg-[#1c1c1e] dark:border-[#38383a]"
                          />
                        </div>
                        <div className="col-span-1 pt-4 text-end">
                          {empCommTiers.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setEmpCommTiers((prev) =>
                                  prev.filter((_, i) => i !== idx),
                                )
                              }
                              className="p-1 text-[#86868b] hover:text-rose-600 dark:text-[#8e8e93] dark:hover:text-rose-300"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#d2d2d7]/60 dark:border-[#38383a]/60">
              <button
                type="button"
                onClick={() => setEmpModalOpen(false)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={empBusy}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
              >
                {empBusy
                  ? t(locale, 'savingEllipsis')
                  : editingEmployeeId
                    ? t(locale, 'saveChanges')
                    : t(locale, 'create')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: INVITE HR EMPLOYEE TO WORKSPACE */}
      {inviteModalEmp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setInviteModalEmp(null)}
        >
          <form
            onSubmit={handleSubmitInviteEmployeeModal}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6 dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <h3 className="font-display text-[18px] font-semibold text-[#1d1d1f] flex items-center gap-2 dark:text-[#f5f5f7]">
                <UserPlus className="h-4.5 w-4.5 text-[#0071e3] dark:text-[#2997ff]" />
                <span>{t(locale, 'hrInviteModalTitle')}</span>
              </h3>
              <button
                type="button"
                onClick={() => setInviteModalEmp(null)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-3.5 bg-[#f5f5f7]/70 rounded-[14px] space-y-1 dark:bg-[#2c2c2e]/70">
              <div className="text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {pickText(inviteModalEmp.name, locale)}
              </div>
              <div className="text-[12.5px] font-mono text-[#6e6e73] dark:text-[#a1a1a6]">
                {inviteModalEmp.email}
              </div>
              <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {pickText(inviteModalEmp.role, locale)}
              </div>
            </div>

            <p className="text-[12.5px] text-[#6e6e73] leading-relaxed dark:text-[#a1a1a6]">
              {t(locale, 'hrInviteModalDesc')}
            </p>

            <div>
              <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                {t(locale, 'hrInviteWorkspaceRoleLabel')}
              </label>
              <select
                value={inviteModalRole}
                onChange={(e) =>
                  setInviteModalRole(e.target.value as WorkspaceRole)
                }
                className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
              >
                {assignableRoles.map((role) => (
                  <option key={role} value={role}>
                    {tRoleName(locale, role)}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#d2d2d7]/60 dark:border-[#38383a]/60">
              <button
                type="button"
                onClick={() => setInviteModalEmp(null)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={inviteModalBusy}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
              >
                {inviteModalBusy
                  ? t(locale, 'generatingInvite')
                  : t(locale, 'hrInviteSubmitBtn')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 2: CREATE / EDIT DEPARTMENT */}
      {deptModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setDeptModalOpen(false)}
        >
          <form
            onSubmit={handleSaveDepartment}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6 dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {editingDeptId
                  ? t(locale, 'hrEditDepartmentTitle')
                  : t(locale, 'hrNewDepartmentBtn')}
              </h3>
              <button
                type="button"
                onClick={() => setDeptModalOpen(false)}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'hrDeptCodeLabel')}
                </label>
                <input
                  required
                  dir="ltr"
                  value={deptCode}
                  onChange={(e) => setDeptCode(e.target.value)}
                  placeholder={t(locale, 'hrDeptCodePh')}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full font-mono uppercase dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'hrDeptNameLabel')}
                </label>
                <input
                  required
                  value={deptName}
                  onChange={(e) => setDeptName(e.target.value)}
                  placeholder={t(locale, 'hrDeptPh')}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                {t(locale, 'hrDeptManagerLabel')}
              </label>
              <select
                value={deptManagerId}
                onChange={(e) => setDeptManagerId(e.target.value)}
                className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
              >
                <option value="">{t(locale, 'hrNoManagerOption')}</option>
                {state.employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {pickText(emp.name, locale)} ({pickText(emp.role, locale)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                {t(locale, 'hrDeptDescLabel')}
              </label>
              <textarea
                rows={3}
                value={deptDesc}
                onChange={(e) => setDeptDesc(e.target.value)}
                placeholder={t(locale, 'hrDeptDescPh')}
                className="w-full px-4 py-2.5 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[18px] resize-none dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeptModalOpen(false)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={deptBusy}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed]"
              >
                {deptBusy ? t(locale, 'savingEllipsis') : t(locale, 'save')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 3: CREATE / EDIT COMPENSATION PLAN */}
      {planModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setPlanModalOpen(false)}
        >
          <form
            onSubmit={handleSaveCompPlan}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6 max-h-[90vh] overflow-y-auto dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {editingPlanId
                  ? t(locale, 'hrEditCompPlanTitle')
                  : t(locale, 'hrNewCompPlanBtn')}
              </h3>
              <button
                type="button"
                onClick={() => setPlanModalOpen(false)}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                {t(locale, 'hrCompPlanNameLabel')}
              </label>
              <input
                required
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
                placeholder={t(locale, 'hrCompPlanNamePh')}
                className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'hrCompModelTypeLabel')}
                </label>
                <select
                  value={planCompType}
                  onChange={(e) =>
                    setPlanCompType(e.target.value as CompensationModelType)
                  }
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                >
                  {COMP_TYPES.map((ct) => (
                    <option key={ct} value={ct}>
                      {t(locale, `hrCompType_${ct}` as UiKey)}
                    </option>
                  ))}
                </select>
              </div>

              {planCompType !== 'commission_only' && (
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {t(locale, 'hrBaseSalaryLabel')} (USD)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={50}
                    dir="ltr"
                    value={planBaseSalaryUsd}
                    onChange={(e) =>
                      setPlanBaseSalaryUsd(Math.max(0, Number(e.target.value) || 0))
                    }
                    className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                  />
                </div>
              )}
            </div>

            {planCompType !== 'fixed' && (
              <>
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {t(locale, 'hrCommissionModeLabel')}
                  </label>
                  <select
                    value={planCommMode}
                    onChange={(e) =>
                      setPlanCommMode(e.target.value as CommissionTierMode)
                    }
                    className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                  >
                    {COMM_MODES.map((cm) => (
                      <option key={cm} value={cm}>
                        {t(locale, `hrCommMode_${cm}` as UiKey)}
                      </option>
                    ))}
                  </select>
                </div>

                {planCommMode === 'flat' ? (
                  <div className="max-w-xs">
                    <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                      {t(locale, 'hrFlatCommissionLabel')}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.5}
                      dir="ltr"
                      value={planFlatCommPercent}
                      onChange={(e) =>
                        setPlanFlatCommPercent(
                          Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                        )
                      }
                      className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                    />
                  </div>
                ) : (
                  <div className="space-y-2.5 bg-[#f5f5f7]/60 border border-[#d2d2d7]/60 rounded-[16px] p-4 dark:bg-[#2c2c2e]/60 dark:border-[#38383a]/60">
                    <div className="flex items-center justify-between">
                      <span className="text-[12.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {t(locale, 'hrCommissionTiersTitle')}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPlanTiers((prev) => {
                            const last = prev[prev.length - 1];
                            const nextMin =
                              last?.maxSalesUsd ?? (last?.minSalesUsd ?? 0) + 10000;
                            return [
                              ...prev,
                              {
                                id: `tier-${Date.now()}`,
                                minSalesUsd: nextMin,
                                maxSalesUsd: null,
                                ratePercent: (last?.ratePercent ?? 5) + 3,
                              },
                            ];
                          })
                        }
                        className="inline-flex items-center gap-1 px-3 py-1 text-[12px] font-medium text-[#0071e3] bg-white border border-[#d2d2d7] rounded-full hover:bg-[#f5f5f7] dark:text-[#2997ff] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:bg-[#2c2c2e]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{t(locale, 'hrAddTierBtn')}</span>
                      </button>
                    </div>

                    <div className="space-y-2">
                      {planTiers.map((tier, idx) => (
                        <div
                          key={tier.id}
                          className="grid grid-cols-12 gap-2 items-center"
                        >
                          <div className="col-span-4">
                            <label className="block text-[11px] text-[#6e6e73] mb-0.5 dark:text-[#a1a1a6]">
                              {t(locale, 'hrTierMinSalesLabel')}
                            </label>
                            <input
                              type="number"
                              min={0}
                              dir="ltr"
                              value={tier.minSalesUsd}
                              onChange={(e) => {
                                const val = Math.max(0, Number(e.target.value) || 0);
                                setPlanTiers((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, minSalesUsd: val } : item,
                                  ),
                                );
                              }}
                              className="w-full px-3 py-1.5 text-[12.5px] bg-white border border-[#d2d2d7] rounded-full dark:bg-[#1c1c1e] dark:border-[#38383a]"
                            />
                          </div>
                          <div className="col-span-4">
                            <label className="block text-[11px] text-[#6e6e73] mb-0.5 dark:text-[#a1a1a6]">
                              {t(locale, 'hrTierMaxSalesLabel')}
                            </label>
                            <input
                              type="number"
                              min={0}
                              dir="ltr"
                              placeholder={t(locale, 'hrTierUnlimitedPlaceholder')}
                              value={tier.maxSalesUsd ?? ''}
                              onChange={(e) => {
                                const raw = e.target.value.trim();
                                setPlanTiers((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? {
                                          ...item,
                                          maxSalesUsd:
                                            raw === ''
                                              ? null
                                              : Math.max(0, Number(raw) || 0),
                                        }
                                      : item,
                                  ),
                                );
                              }}
                              className="w-full px-3 py-1.5 text-[12.5px] bg-white border border-[#d2d2d7] rounded-full dark:bg-[#1c1c1e] dark:border-[#38383a]"
                            />
                          </div>
                          <div className="col-span-3">
                            <label className="block text-[11px] text-[#6e6e73] mb-0.5 dark:text-[#a1a1a6]">
                              {t(locale, 'hrTierRatePercentLabel')}
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step={0.5}
                              dir="ltr"
                              value={tier.ratePercent}
                              onChange={(e) => {
                                const val = Math.max(
                                  0,
                                  Math.min(100, Number(e.target.value) || 0),
                                );
                                setPlanTiers((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, ratePercent: val } : item,
                                  ),
                                );
                              }}
                              className="w-full px-3 py-1.5 text-[12.5px] bg-white border border-[#d2d2d7] rounded-full dark:bg-[#1c1c1e] dark:border-[#38383a]"
                            />
                          </div>
                          <div className="col-span-1 pt-4 text-end">
                            {planTiers.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPlanTiers((prev) =>
                                    prev.filter((_, i) => i !== idx),
                                  )
                                }
                                className="p-1 text-[#86868b] hover:text-rose-600 dark:text-[#8e8e93] dark:hover:text-rose-300"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPlanModalOpen(false)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={planBusy}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed]"
              >
                {planBusy ? t(locale, 'savingEllipsis') : t(locale, 'save')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 5: DAILY & HOURLY LEAVE REQUEST */}
      {leaveModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setLeaveModalOpen(false)}
        >
          <form
            onSubmit={handleCreateLeave}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6 dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'hrNewLeaveBtn')}
              </h3>
              <button
                type="button"
                onClick={() => setLeaveModalOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                {t(locale, 'hrEmployeeLabel')}
              </label>
              <select
                value={leaveEmployeeId}
                onChange={(e) => setLeaveEmployeeId(e.target.value)}
                className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
              >
                {state.employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {pickText(emp.name, locale)} ({pickText(emp.department, locale)})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'hrLeaveTypeLabel')}
                </label>
                <select
                  value={leaveType}
                  onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                >
                  {LEAVE_TYPES.map((lt) => (
                    <option key={lt} value={lt}>
                      {t(locale, `leaveType_${lt}` as UiKey)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'hrLeaveDurationUnitLabel')}
                </label>
                <select
                  value={leaveDurationUnit}
                  onChange={(e) =>
                    setLeaveDurationUnit(e.target.value as LeaveDurationUnit)
                  }
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                >
                  <option value="daily">{t(locale, 'hrLeaveUnit_daily')}</option>
                  <option value="hourly">{t(locale, 'hrLeaveUnit_hourly')}</option>
                </select>
              </div>
            </div>

            {leaveDurationUnit === 'daily' ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {t(locale, 'hrStartDateLabel')}
                  </label>
                  <DatePicker
                    required
                    value={leaveStartDate}
                    onChange={setLeaveStartDate}
                    className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {t(locale, 'hrEndDateLabel')}
                  </label>
                  <DatePicker
                    required
                    value={leaveEndDate}
                    onChange={setLeaveEndDate}
                    className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {t(locale, 'hrStartDateLabel')}
                  </label>
                  <DatePicker
                    required
                    value={leaveStartDate}
                    onChange={setLeaveStartDate}
                    className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                      {t(locale, 'hrStartTimeLabel')}
                    </label>
                    <input
                      type="time"
                      dir="ltr"
                      value={leaveStartTime}
                      onChange={(e) =>
                        handleTimeChange(e.target.value, leaveEndTime)
                      }
                      className="w-full px-3 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                      {t(locale, 'hrEndTimeLabel')}
                    </label>
                    <input
                      type="time"
                      dir="ltr"
                      value={leaveEndTime}
                      onChange={(e) =>
                        handleTimeChange(leaveStartTime, e.target.value)
                      }
                      className="w-full px-3 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                      {t(locale, 'hrHoursCountLabel')}
                    </label>
                    <input
                      type="number"
                      min={0.5}
                      max={24}
                      step={0.5}
                      dir="ltr"
                      value={leaveHoursCount}
                      onChange={(e) =>
                        setLeaveHoursCount(
                          Math.max(0.5, Number(e.target.value) || 1),
                        )
                      }
                      className="w-full px-3 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                    />
                  </div>
                </div>
              </div>
            )}

            <div>
              <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                {t(locale, 'hrLeaveReasonLabel')}
              </label>
              <textarea
                required
                rows={3}
                value={leaveReason}
                onChange={(e) => setLeaveReason(e.target.value)}
                className="w-full px-4 py-2.5 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[18px] focus:bg-white focus:outline-none focus:border-[#0071e3] resize-none dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setLeaveModalOpen(false)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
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

      {/* MODAL 6: NEW SALARY ADVANCE REQUEST */}
      {advModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setAdvModalOpen(false)}
        >
          <form
            onSubmit={handleCreateSalaryAdvance}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6 dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'hrNewAdvanceBtn')}
              </h3>
              <button
                type="button"
                onClick={() => setAdvModalOpen(false)}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                {t(locale, 'hrEmployeeLabel')}
              </label>
              <select
                value={advEmployeeId}
                onChange={(e) => setAdvEmployeeId(e.target.value)}
                className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
              >
                {state.employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {pickText(emp.name, locale)} ({pickText(emp.department, locale)})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'hrAdvanceAmountLabel')} (USD)
                </label>
                <input
                  required
                  type="number"
                  min={1}
                  step={50}
                  dir="ltr"
                  value={advAmountUsd}
                  onChange={(e) =>
                    setAdvAmountUsd(Math.max(1, Number(e.target.value) || 0))
                  }
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'hrAdvanceRepaymentMonthLabel')}
                </label>
                <input
                  required
                  value={advRepaymentMonth}
                  onChange={(e) => setAdvRepaymentMonth(e.target.value)}
                  placeholder={t(locale, 'hrAdvanceRepaymentMonthPh')}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                {t(locale, 'hrAdvanceReasonLabel')}
              </label>
              <textarea
                required
                rows={3}
                value={advReason}
                onChange={(e) => setAdvReason(e.target.value)}
                placeholder={t(locale, 'hrAdvanceReasonPh')}
                className="w-full px-4 py-2.5 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[18px] resize-none dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAdvModalOpen(false)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={advBusy || !advReason.trim()}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
              >
                {advBusy ? t(locale, 'savingEllipsis') : t(locale, 'create')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 7: ISSUE SINGLE PAYSLIP */}
      {payslipModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setPayslipModalOpen(false)}
        >
          <form
            onSubmit={handleIssueSinglePayslip}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6 dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <h3 className="font-display text-[18px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'hrIssueSinglePayslipBtn')}
              </h3>
              <button
                type="button"
                onClick={() => setPayslipModalOpen(false)}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'hrEmployeeLabel')}
                </label>
                <select
                  value={psEmployeeId}
                  onChange={(e) => syncPayslipDraftForEmployee(e.target.value)}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                >
                  {state.employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {pickText(emp.name, locale)} ({emp.employeeCode})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'hrPayslipPeriodLabel')}
                </label>
                <input
                  required
                  value={psPeriodLabel}
                  onChange={(e) => setPsPeriodLabel(e.target.value)}
                  placeholder="2026-12 / 1405-09"
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'hrPayrollColBaseSalary')}
                </label>
                <input
                  type="number"
                  min={0}
                  step={50}
                  dir="ltr"
                  value={psBaseSalaryUsd}
                  onChange={(e) =>
                    setPsBaseSalaryUsd(Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full tabular-nums dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'hrPayrollColCommission')}
                </label>
                <input
                  type="number"
                  min={0}
                  step={25}
                  dir="ltr"
                  value={psCommissionUsd}
                  onChange={(e) =>
                    setPsCommissionUsd(Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full tabular-nums dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'hrPayslipBonusLabel')}
                </label>
                <input
                  type="number"
                  min={0}
                  step={25}
                  dir="ltr"
                  value={psBonusUsd}
                  onChange={(e) =>
                    setPsBonusUsd(Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full tabular-nums dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'hrPayrollColAdvanceDeduction')}
                </label>
                <input
                  type="number"
                  min={0}
                  step={25}
                  dir="ltr"
                  value={psAdvanceDeductionUsd}
                  onChange={(e) =>
                    setPsAdvanceDeductionUsd(
                      Math.max(0, Number(e.target.value) || 0),
                    )
                  }
                  className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full tabular-nums dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'hrPayslipOtherDeductionLabel')}
                </label>
                <input
                  type="number"
                  min={0}
                  step={10}
                  dir="ltr"
                  value={psOtherDeductionUsd}
                  onChange={(e) =>
                    setPsOtherDeductionUsd(
                      Math.max(0, Number(e.target.value) || 0),
                    )
                  }
                  className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full tabular-nums dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                />
              </div>

              <div className="flex flex-col justify-end">
                <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  {t(locale, 'hrPayrollColNetPayable')}
                </div>
                <div className="font-display text-[17px] font-semibold text-[#0071e3] tabular-nums dark:text-[#2997ff]">
                  {formatMoney(
                    Math.max(
                      0,
                      psBaseSalaryUsd +
                        psCommissionUsd +
                        psBonusUsd -
                        psAdvanceDeductionUsd -
                        psOtherDeductionUsd,
                    ),
                    currency,
                    locale,
                  )}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                {t(locale, 'hrPayslipNotesLabel')}
              </label>
              <input
                value={psNotes}
                onChange={(e) => setPsNotes(e.target.value)}
                className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayslipModalOpen(false)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={psBusy || !psEmployeeId || !psPeriodLabel.trim()}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
              >
                {psBusy
                  ? t(locale, 'savingEllipsis')
                  : t(locale, 'hrIssueSinglePayslipBtn')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 8: OFFICIAL PRINTABLE PAYSLIP VOUCHER */}
      <PayslipPrintModal
        payslip={viewingPayslip}
        employee={
          viewingPayslip ? employeeMap.get(viewingPayslip.employeeId) : undefined
        }
        onClose={() => setViewingPayslip(null)}
      />

      <EmployeeDetailDrawer
        employee={selectedEmployee}
        canWrite={canManageHr}
        onClose={() => setSelectedEmployeeId(null)}
        onEdit={(emp) => {
          setSelectedEmployeeId(null);
          openEditEmployeeModal(emp);
        }}
        onDelete={(emp) => {
          setSelectedEmployeeId(null);
          setPendingDelete({
            kind: 'employee',
            id: emp.id,
            label: pickText(emp.name, locale),
          });
        }}
        onPrintPayslip={(ps) => setViewingPayslip(ps)}
      />

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        locale={locale}
        title={
          pendingDelete?.kind === 'employee'
            ? locale === 'fa'
              ? 'حذف پرونده کارمند؟'
              : 'Delete employee record?'
            : pendingDelete?.kind === 'department'
              ? locale === 'fa'
                ? 'حذف دپارتمان؟'
                : 'Delete department?'
              : pendingDelete?.kind === 'plan'
                ? locale === 'fa'
                  ? 'حذف الگوی حقوق و پورسانت؟'
                  : 'Delete compensation plan?'
                : locale === 'fa'
                  ? 'حذف فیش حقوقی؟'
                  : 'Delete payslip?'
        }
        description={
          pendingDelete
            ? locale === 'fa'
              ? `آیا از حذف «${pendingDelete.label}» مطمئن هستید؟ این عملیات قابل بازگشت نیست.`
              : `Are you sure you want to delete "${pendingDelete.label}"? This action cannot be undone.`
            : undefined
        }
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (!pendingDelete) return;
          if (pendingDelete.kind === 'employee') {
            await deleteEmployee(pendingDelete.id);
          } else if (pendingDelete.kind === 'department') {
            await deleteDepartment(pendingDelete.id);
          } else if (pendingDelete.kind === 'plan') {
            await deleteCompensationPlan(pendingDelete.id);
          } else {
            await deletePayslip(pendingDelete.id);
          }
          setPendingDelete(null);
        }}
      />

      <PrintableReportModal
        open={hrReportModal === 'employees'}
        onClose={() => setHrReportModal(null)}
        title={
          locale === 'fa'
            ? 'گزارش فهرست پرسنل و حقوق پایه'
            : 'Employee Directory & Payroll Summary'
        }
        subtitle={
          locale === 'fa'
            ? 'لیست پرسنل فعال، سمت، دپارتمان و حقوق پایه ماهانه'
            : 'Employees directory with department, role, status, and monthly base salary'
        }
        filenameBase="brandyar-employees-report"
        workspaceName={pickText(state.config.name, locale)}
        locale={locale}
        calendar={calendar}
        metrics={[
          {
            label: locale === 'fa' ? 'تعداد کل پرسنل' : 'Total Staff',
            value: formatNumber(filteredEmployees.length, locale),
          },
          {
            label: locale === 'fa' ? 'فعال' : 'Active',
            value: formatNumber(
              filteredEmployees.filter((e) => e.status === 'active').length,
              locale,
            ),
            tone: 'emerald',
          },
          {
            label: locale === 'fa' ? 'دپارتمان‌ها' : 'Departments',
            value: formatNumber(departments.length, locale),
          },
          {
            label: locale === 'fa' ? 'مجموع حقوق پایه ماهانه' : 'Monthly Base Payroll',
            value: formatMoney(
              filteredEmployees
                .filter((e) => e.status !== 'inactive')
                .reduce((s, e) => s + e.baseSalaryUsd, 0),
              currency,
              locale,
            ),
          },
        ]}
        columns={
          locale === 'fa'
            ? [
                { header: 'کد', mono: true },
                { header: 'نام و نام خانوادگی' },
                { header: 'سمت' },
                { header: 'دپارتمان' },
                { header: 'وضعیت' },
                { header: 'حقوق پایه', align: 'end' },
              ]
            : [
                { header: 'Code', mono: true },
                { header: 'Full Name' },
                { header: 'Role' },
                { header: 'Department' },
                { header: 'Status' },
                { header: 'Base Salary', align: 'end' },
              ]
        }
        rows={filteredEmployees.map((emp) => [
          emp.employeeCode ?? '—',
          pickText(emp.name, locale),
          pickText(emp.role, locale),
          pickText(emp.department, locale),
          t(locale, `hrStatus_${emp.status}` as UiKey),
          formatMoney(emp.baseSalaryUsd, currency, locale),
        ])}
      />
    </div>
  );
}
