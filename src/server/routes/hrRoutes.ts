import type express from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../auth.ts';
import { requireAnyPermission, requirePermission } from '../rbac.ts';
import {
  createCompensationPlanRecord,
  createCustomRoleRecord,
  createDepartmentRecord,
  createEmployeeWithOptionalInvite,
  createLeaveRequestRecord,
  createPayslipRecord,
  createSalaryAdvanceRecord,
  deleteCompensationPlanRecord,
  deleteCustomRoleRecord,
  deleteDepartmentRecord,
  deleteEmployeeRecord,
  deletePayslipRecord,
  inviteEmployeeToWorkspace,
  payPayslipTransactional,
  paySalaryAdvanceTransactional,
  reviewLeaveRequestRecord,
  reviewSalaryAdvanceRecord,
  updateCompensationPlanRecord,
  updateCustomRoleRecord,
  updateDepartmentRecord,
  updateEmployeeRecord,
} from '../growthAndOpsService.ts';
import type {
  CommissionTier,
  CommissionTierMode,
  CompensationModelType,
  LeaveDurationUnit,
  LeaveStatus,
  LeaveType,
  PermissionKey,
  WorkspaceRole,
} from '../../types/os.ts';
import { getClientIp, getOriginUrl } from './shared.ts';

const commissionTierSchema = z.object({
  id: z.string().trim().min(1).max(60).optional(),
  minSalesUsd: z.number().min(0),
  maxSalesUsd: z.number().min(0).nullable().optional(),
  ratePercent: z.number().min(0).max(100),
});

export function registerHrRoutes(app: express.Express) {
  app.post(
    '/api/workspace/hr/employees',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          nameFa: z.string().trim().min(2).max(140),
          nameEn: z.string().trim().min(2).max(140),
          employeeCode: z.string().trim().max(40).optional(),
          roleFa: z.string().trim().min(2).max(120),
          roleEn: z.string().trim().min(2).max(120),
          departmentFa: z.string().trim().max(120).optional(),
          departmentEn: z.string().trim().max(120).optional(),
          departmentId: z.string().trim().max(80).nullable().optional(),
          email: z.string().trim().email().max(180),
          phone: z.string().trim().max(40).optional(),
          status: z.enum(['active', 'on_leave', 'inactive']).optional(),
          customRoleId: z.string().trim().max(80).nullable().optional(),
          customPermissions: z.array(z.string().trim().max(80)).optional(),
          compensationPlanId: z.string().trim().max(80).nullable().optional(),
          compensationType: z
            .enum(['fixed', 'fixed_plus_commission', 'commission_only'])
            .optional(),
          commissionTierMode: z
            .enum(['marginal', 'non_marginal', 'flat'])
            .optional(),
          baseSalaryUsd: z.number().min(0).optional(),
          flatCommissionPercent: z.number().min(0).max(100).optional(),
          commissionTiers: z.array(commissionTierSchema).optional(),
          monthlySalesVolumeUsd: z.number().min(0).optional(),
          annualLeaveQuotaDays: z.number().min(0).max(365).optional(),
          sendInvite: z.boolean().optional(),
          inviteRole: z
            .enum(['owner', 'admin', 'manager', 'member', 'viewer'])
            .optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid employee details.' });
        return;
      }
      if (parsed.data.sendInvite && !req.auth!.permissions.includes('members:manage')) {
        res.status(403).json({
          error: 'Insufficient permissions: requires members:manage.',
        });
        return;
      }
      try {
        const result = await createEmployeeWithOptionalInvite(
          req.auth!,
          {
            ...parsed.data,
            departmentId: parsed.data.departmentId ?? undefined,
            customRoleId: parsed.data.customRoleId ?? undefined,
            compensationPlanId: parsed.data.compensationPlanId ?? undefined,
            customPermissions: parsed.data.customPermissions as PermissionKey[] | undefined,
            compensationType: parsed.data.compensationType as CompensationModelType | undefined,
            commissionTierMode: parsed.data.commissionTierMode as CommissionTierMode | undefined,
            commissionTiers: parsed.data.commissionTiers?.map((t, i) => ({
              id: t.id || `tier-${i + 1}`,
              minSalesUsd: t.minSalesUsd,
              maxSalesUsd: t.maxSalesUsd ?? null,
              ratePercent: t.ratePercent,
            })) as CommissionTier[] | undefined,
            sendInvite: parsed.data.sendInvite,
            inviteRole: parsed.data.inviteRole as WorkspaceRole | undefined,
          },
          getClientIp(req),
          getOriginUrl(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to add employee.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/hr/employees/:employeeId/invite',
    requireAuth,
    requirePermission('members:manage'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          role: z
            .enum(['owner', 'admin', 'manager', 'member', 'viewer'])
            .default('member'),
        })
        .safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid workspace role.' });
        return;
      }
      try {
        const result = await inviteEmployeeToWorkspace(
          req.auth!,
          String(req.params.employeeId),
          parsed.data.role as WorkspaceRole,
          getClientIp(req),
          getOriginUrl(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to invite employee.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/hr/employees/:employeeId',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          nameFa: z.string().trim().min(2).max(140).optional(),
          nameEn: z.string().trim().min(2).max(140).optional(),
          employeeCode: z.string().trim().max(40).optional(),
          roleFa: z.string().trim().min(2).max(120).optional(),
          roleEn: z.string().trim().min(2).max(120).optional(),
          departmentFa: z.string().trim().max(120).optional(),
          departmentEn: z.string().trim().max(120).optional(),
          departmentId: z.string().trim().max(80).nullable().optional(),
          email: z.string().trim().email().max(180).optional(),
          phone: z.string().trim().max(40).optional(),
          status: z.enum(['active', 'on_leave', 'inactive']).optional(),
          customRoleId: z.string().trim().max(80).nullable().optional(),
          customPermissions: z.array(z.string().trim().max(80)).optional(),
          compensationPlanId: z.string().trim().max(80).nullable().optional(),
          compensationType: z
            .enum(['fixed', 'fixed_plus_commission', 'commission_only'])
            .optional(),
          commissionTierMode: z
            .enum(['marginal', 'non_marginal', 'flat'])
            .optional(),
          baseSalaryUsd: z.number().min(0).optional(),
          flatCommissionPercent: z.number().min(0).max(100).optional(),
          commissionTiers: z.array(commissionTierSchema).optional(),
          monthlySalesVolumeUsd: z.number().min(0).optional(),
          annualLeaveQuotaDays: z.number().min(0).max(365).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid employee update payload.' });
        return;
      }
      try {
        const state = await updateEmployeeRecord(
          req.auth!,
          String(req.params.employeeId),
          {
            ...parsed.data,
            customPermissions: parsed.data.customPermissions as PermissionKey[] | undefined,
            compensationType: parsed.data.compensationType as CompensationModelType | undefined,
            commissionTierMode: parsed.data.commissionTierMode as CommissionTierMode | undefined,
            commissionTiers: parsed.data.commissionTiers?.map((t, i) => ({
              id: t.id || `tier-${i + 1}`,
              minSalesUsd: t.minSalesUsd,
              maxSalesUsd: t.maxSalesUsd ?? null,
              ratePercent: t.ratePercent,
            })) as CommissionTier[] | undefined,
          },
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to update employee.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/hr/employees/:employeeId',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteEmployeeRecord(
          req.auth!,
          String(req.params.employeeId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to remove employee.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/hr/departments',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          code: z.string().trim().min(1).max(32),
          nameFa: z.string().trim().min(2).max(140),
          nameEn: z.string().trim().min(2).max(140),
          managerEmployeeId: z.string().trim().max(80).nullable().optional(),
          descriptionFa: z.string().trim().max(400).optional(),
          descriptionEn: z.string().trim().max(400).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid department payload.' });
        return;
      }
      try {
        const state = await createDepartmentRecord(
          req.auth!,
          {
            code: parsed.data.code,
            nameFa: parsed.data.nameFa,
            nameEn: parsed.data.nameEn,
            managerEmployeeId: parsed.data.managerEmployeeId ?? undefined,
            description:
              parsed.data.descriptionFa || parsed.data.descriptionEn || undefined,
          },
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to create department.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/hr/departments/:departmentId',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          code: z.string().trim().min(1).max(32).optional(),
          nameFa: z.string().trim().min(2).max(140).optional(),
          nameEn: z.string().trim().min(2).max(140).optional(),
          managerEmployeeId: z.string().trim().max(80).nullable().optional(),
          descriptionFa: z.string().trim().max(400).optional(),
          descriptionEn: z.string().trim().max(400).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid department update payload.' });
        return;
      }
      try {
        const state = await updateDepartmentRecord(
          req.auth!,
          String(req.params.departmentId),
          {
            code: parsed.data.code,
            nameFa: parsed.data.nameFa,
            nameEn: parsed.data.nameEn,
            managerEmployeeId: parsed.data.managerEmployeeId,
            description:
              parsed.data.descriptionFa ?? parsed.data.descriptionEn,
          },
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to update department.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/hr/departments/:departmentId',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteDepartmentRecord(
          req.auth!,
          String(req.params.departmentId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete department.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/hr/custom-roles',
    requireAuth,
    requireAnyPermission('members:manage', 'settings:manage', 'hr:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          nameFa: z.string().trim().min(2).max(140),
          nameEn: z.string().trim().min(2).max(140),
          descriptionFa: z.string().trim().max(400).optional(),
          descriptionEn: z.string().trim().max(400).optional(),
          permissions: z.array(z.string().trim().max(80)).min(1),
          dataScope: z.enum(['all', 'department', 'own']).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid custom role payload.' });
        return;
      }
      try {
        const state = await createCustomRoleRecord(
          req.auth!,
          {
            nameFa: parsed.data.nameFa,
            nameEn: parsed.data.nameEn,
            description:
              parsed.data.descriptionFa || parsed.data.descriptionEn || undefined,
            permissions: parsed.data.permissions as PermissionKey[],
            dataScope: parsed.data.dataScope,
          },
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to create custom role.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/hr/custom-roles/:roleId',
    requireAuth,
    requireAnyPermission('members:manage', 'settings:manage', 'hr:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          nameFa: z.string().trim().min(2).max(140).optional(),
          nameEn: z.string().trim().min(2).max(140).optional(),
          descriptionFa: z.string().trim().max(400).optional(),
          descriptionEn: z.string().trim().max(400).optional(),
          permissions: z.array(z.string().trim().max(80)).min(1).optional(),
          dataScope: z.enum(['all', 'department', 'own']).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid custom role update payload.' });
        return;
      }
      try {
        const state = await updateCustomRoleRecord(
          req.auth!,
          String(req.params.roleId),
          {
            nameFa: parsed.data.nameFa,
            nameEn: parsed.data.nameEn,
            description:
              parsed.data.descriptionFa ?? parsed.data.descriptionEn,
            permissions: parsed.data.permissions as PermissionKey[] | undefined,
            dataScope: parsed.data.dataScope,
          },
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to update custom role.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/hr/custom-roles/:roleId',
    requireAuth,
    requireAnyPermission('members:manage', 'settings:manage', 'hr:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteCustomRoleRecord(
          req.auth!,
          String(req.params.roleId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete custom role.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/hr/compensation-plans',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          nameFa: z.string().trim().min(2).max(160),
          nameEn: z.string().trim().min(2).max(160),
          compensationType: z.enum(['fixed', 'fixed_plus_commission', 'commission_only']),
          commissionTierMode: z.enum(['marginal', 'non_marginal', 'flat']),
          baseSalaryUsd: z.number().min(0),
          flatCommissionPercent: z.number().min(0).max(100).optional(),
          tiers: z.array(commissionTierSchema).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid compensation plan payload.' });
        return;
      }
      try {
        const state = await createCompensationPlanRecord(
          req.auth!,
          {
            nameFa: parsed.data.nameFa,
            nameEn: parsed.data.nameEn,
            modelType: parsed.data.compensationType as CompensationModelType,
            tierMode: parsed.data.commissionTierMode as CommissionTierMode,
            defaultBaseSalaryUsd: parsed.data.baseSalaryUsd,
            flatCommissionPercent: parsed.data.flatCommissionPercent,
            tiers: parsed.data.tiers?.map((t, i) => ({
              id: t.id || `tier-${i + 1}`,
              minSalesUsd: t.minSalesUsd,
              maxSalesUsd: t.maxSalesUsd ?? null,
              ratePercent: t.ratePercent,
            })),
          },
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to create compensation plan.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/hr/compensation-plans/:planId',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          nameFa: z.string().trim().min(2).max(160).optional(),
          nameEn: z.string().trim().min(2).max(160).optional(),
          compensationType: z
            .enum(['fixed', 'fixed_plus_commission', 'commission_only'])
            .optional(),
          commissionTierMode: z.enum(['marginal', 'non_marginal', 'flat']).optional(),
          baseSalaryUsd: z.number().min(0).optional(),
          flatCommissionPercent: z.number().min(0).max(100).optional(),
          tiers: z.array(commissionTierSchema).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid compensation plan update payload.' });
        return;
      }
      try {
        const state = await updateCompensationPlanRecord(
          req.auth!,
          String(req.params.planId),
          {
            nameFa: parsed.data.nameFa,
            nameEn: parsed.data.nameEn,
            modelType: parsed.data.compensationType as CompensationModelType | undefined,
            tierMode: parsed.data.commissionTierMode as CommissionTierMode | undefined,
            defaultBaseSalaryUsd: parsed.data.baseSalaryUsd,
            flatCommissionPercent: parsed.data.flatCommissionPercent,
            tiers: parsed.data.tiers?.map((t, i) => ({
              id: t.id || `tier-${i + 1}`,
              minSalesUsd: t.minSalesUsd,
              maxSalesUsd: t.maxSalesUsd ?? null,
              ratePercent: t.ratePercent,
            })),
          },
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to update compensation plan.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/hr/compensation-plans/:planId',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteCompensationPlanRecord(
          req.auth!,
          String(req.params.planId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete compensation plan.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/hr/leaves',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          employeeId: z.string().trim().min(1).max(80),
          leaveType: z.enum(['annual', 'sick', 'remote', 'unpaid']).default('annual'),
          durationUnit: z.enum(['daily', 'hourly']).optional(),
          startDate: z.string().trim().min(4).max(40),
          endDate: z.string().trim().max(40).optional(),
          startTime: z.string().trim().max(10).optional(),
          endTime: z.string().trim().max(10).optional(),
          hoursCount: z.number().min(0.5).max(24).optional(),
          reason: z.string().trim().min(2).max(500),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid leave request payload.' });
        return;
      }
      try {
        const state = await createLeaveRequestRecord(
          req.auth!,
          {
            ...parsed.data,
            leaveType: parsed.data.leaveType as LeaveType,
            durationUnit: parsed.data.durationUnit as LeaveDurationUnit | undefined,
          },
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to create leave request.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/hr/leaves/:leaveId/review',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({ status: z.enum(['approved', 'rejected']) })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid leave review decision.' });
        return;
      }
      try {
        const state = await reviewLeaveRequestRecord(
          req.auth!,
          String(req.params.leaveId),
          parsed.data.status as Extract<LeaveStatus, 'approved' | 'rejected'>,
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to review leave request.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/hr/advances',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          employeeId: z.string().trim().min(1).max(80),
          amountUsd: z.number().positive(),
          reason: z.string().trim().min(2).max(500),
          repaymentMonth: z.string().trim().min(2).max(32),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid salary advance payload.' });
        return;
      }
      try {
        const state = await createSalaryAdvanceRecord(req.auth!, parsed.data, getClientIp(req));
        res.status(201).json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to submit salary advance.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/hr/advances/:advanceId/review',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({ status: z.enum(['approved', 'rejected']) })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid advance review payload.' });
        return;
      }
      try {
        const state = await reviewSalaryAdvanceRecord(
          req.auth!,
          String(req.params.advanceId),
          parsed.data.status,
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to review salary advance.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/hr/advances/:advanceId/pay',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await paySalaryAdvanceTransactional(
          req.auth!,
          String(req.params.advanceId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to disburse salary advance.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/hr/payslips',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = z
        .object({
          employeeId: z.string().trim().max(80).optional(),
          batchAllActive: z.boolean().optional(),
          periodLabel: z.string().trim().min(2).max(64),
          baseSalaryUsd: z.number().min(0).optional(),
          salesVolumeUsd: z.number().min(0).optional(),
          commissionUsd: z.number().min(0).optional(),
          bonusUsd: z.number().min(0).optional(),
          advanceDeductionUsd: z.number().min(0).optional(),
          otherDeductionUsd: z.number().min(0).optional(),
          notes: z.string().trim().max(500).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid payslip issuance payload.' });
        return;
      }
      try {
        const state = await createPayslipRecord(req.auth!, parsed.data, getClientIp(req));
        res.status(201).json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to issue payslip.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/hr/payslips/:payslipId/pay',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await payPayslipTransactional(
          req.auth!,
          String(req.params.payslipId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to settle payslip.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/hr/payslips/:payslipId',
    requireAuth,
    requirePermission('hr:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deletePayslipRecord(
          req.auth!,
          String(req.params.payslipId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete payslip.';
        res.status(400).json({ error: msg });
      }
    },
  );
}
