import type { NextFunction, Response } from 'express';
import type { WorkspaceState } from '../data/seed.ts';
import type { AuthenticatedRequest } from './auth.ts';

export type WorkspaceRole = 'owner' | 'admin' | 'manager' | 'member' | 'viewer';

export const WORKSPACE_ROLES: WorkspaceRole[] = [
  'owner',
  'admin',
  'manager',
  'member',
  'viewer',
];

export type PermissionKey =
  | 'crm:read'
  | 'crm:write'
  | 'sales:read'
  | 'sales:write'
  | 'sales:confirm'
  | 'inventory:read'
  | 'inventory:write'
  | 'projects:read'
  | 'projects:write'
  | 'finance:read'
  | 'finance:pay'
  | 'contracts:read'
  | 'contracts:write'
  | 'files:read'
  | 'files:write'
  | 'automation:read'
  | 'automation:write'
  | 'hr:read'
  | 'hr:write'
  | 'modules:manage'
  | 'members:read'
  | 'members:manage'
  | 'settings:manage'
  | 'audit:read'
  | 'workspaces:create';

export const ALL_PERMISSIONS: PermissionKey[] = [
  'crm:read',
  'crm:write',
  'sales:read',
  'sales:write',
  'sales:confirm',
  'inventory:read',
  'inventory:write',
  'projects:read',
  'projects:write',
  'finance:read',
  'finance:pay',
  'contracts:read',
  'contracts:write',
  'files:read',
  'files:write',
  'automation:read',
  'automation:write',
  'hr:read',
  'hr:write',
  'modules:manage',
  'members:read',
  'members:manage',
  'settings:manage',
  'audit:read',
  'workspaces:create',
];

const ROLE_PERMISSION_MATRIX: Record<WorkspaceRole, PermissionKey[]> = {
  owner: [...ALL_PERMISSIONS],
  admin: [
    'crm:read',
    'crm:write',
    'sales:read',
    'sales:write',
    'sales:confirm',
    'inventory:read',
    'inventory:write',
    'projects:read',
    'projects:write',
    'finance:read',
    'finance:pay',
    'contracts:read',
    'contracts:write',
    'files:read',
    'files:write',
    'automation:read',
    'automation:write',
    'hr:read',
    'hr:write',
    'modules:manage',
    'members:read',
    'members:manage',
    'settings:manage',
    'audit:read',
    'workspaces:create',
  ],
  manager: [
    'crm:read',
    'crm:write',
    'sales:read',
    'sales:write',
    'sales:confirm',
    'inventory:read',
    'inventory:write',
    'projects:read',
    'projects:write',
    'finance:read',
    'contracts:read',
    'contracts:write',
    'files:read',
    'files:write',
    'automation:read',
    'hr:read',
    'hr:write',
    'members:read',
    'audit:read',
  ],
  member: [
    'crm:read',
    'crm:write',
    'sales:read',
    'sales:write',
    'inventory:read',
    'projects:read',
    'projects:write',
    'contracts:read',
    'contracts:write',
    'files:read',
    'files:write',
    'automation:read',
    'hr:read',
    'members:read',
  ],
  viewer: [
    'crm:read',
    'sales:read',
    'inventory:read',
    'projects:read',
    'finance:read',
    'contracts:read',
    'files:read',
    'automation:read',
    'hr:read',
    'members:read',
  ],
};

export function isWorkspaceRole(value: string): value is WorkspaceRole {
  return WORKSPACE_ROLES.includes(value as WorkspaceRole);
}

export function getPermissionsForRole(role: string): PermissionKey[] {
  if (isWorkspaceRole(role)) {
    return ROLE_PERMISSION_MATRIX[role];
  }
  return ROLE_PERMISSION_MATRIX.viewer;
}

export function hasPermission(role: string, permission: PermissionKey): boolean {
  return getPermissionsForRole(role).includes(permission);
}

export function hasEffectivePermission(
  auth: { role: string; permissions?: PermissionKey[] | null },
  permission: PermissionKey,
): boolean {
  if (Array.isArray(auth.permissions)) {
    return auth.permissions.includes(permission);
  }
  return hasPermission(auth.role, permission);
}

export function hasAnyEffectivePermission(
  auth: { role: string; permissions?: PermissionKey[] | null },
  ...permissions: PermissionKey[]
): boolean {
  return permissions.some((permission) =>
    hasEffectivePermission(auth, permission),
  );
}

export function canAssignRole(
  actorRole: string,
  targetRole: WorkspaceRole,
): boolean {
  if (actorRole === 'owner') return true;
  if (actorRole === 'admin') return targetRole !== 'owner';
  return false;
}

export function requirePermission(permission: PermissionKey) {
  return (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ): void => {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!hasEffectivePermission(req.auth, permission)) {
      res.status(403).json({
        error: `Insufficient permissions: requires ${permission}.`,
      });
      return;
    }
    next();
  };
}

export function requireAnyPermission(...permissions: PermissionKey[]) {
  return (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ): void => {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!hasAnyEffectivePermission(req.auth, ...permissions)) {
      res.status(403).json({
        error: `Insufficient permissions: requires one of ${permissions.join(', ')}.`,
      });
      return;
    }
    next();
  };
}

const redactedStateSet = new WeakSet<WorkspaceState>();

export function isWorkspaceStateRedacted(state: WorkspaceState): boolean {
  return redactedStateSet.has(state);
}

export function redactWorkspaceStateForAuth(
  state: WorkspaceState,
  permissions: PermissionKey[],
): WorkspaceState {
  const permSet = new Set<PermissionKey>(permissions);
  const hasAny = (...keys: PermissionKey[]) =>
    keys.some((k) => permSet.has(k));

  const canReadCrm = hasAny('crm:read', 'crm:write');
  const canReadSales = hasAny('sales:read', 'sales:write');
  const canReadInventory = hasAny('inventory:read', 'inventory:write');
  const canReadProjects = hasAny('projects:read', 'projects:write');
  const canReadFinance = hasAny('finance:read', 'finance:pay');
  const canReadAutomation = hasAny('automation:read', 'automation:write');
  const canReadHr = hasAny('hr:read', 'hr:write');

  const canReadParties = hasAny(
    'crm:read',
    'crm:write',
    'sales:read',
    'sales:write',
    'projects:read',
    'projects:write',
    'finance:read',
    'finance:pay',
    'contracts:read',
    'contracts:write',
    'inventory:read',
  );
  const canReadCatalog = hasAny(
    'inventory:read',
    'inventory:write',
    'sales:read',
    'sales:write',
    'finance:read',
  );
  const canReadCustomRoles = hasAny(
    'hr:read',
    'hr:write',
    'members:read',
    'members:manage',
    'settings:manage',
  );

  const filteredActivities = (state.activities ?? []).filter((act) => {
    if (act.entityType === 'party') return canReadCrm;
    if (act.entityType === 'order') return canReadSales;
    if (act.entityType === 'project') return canReadProjects;
    if (act.entityType === 'invoice' || act.entityType === 'expense') {
      return canReadFinance;
    }
    return true;
  });

  const redacted: WorkspaceState = {
    ...state,
    parties: canReadParties ? state.parties : [],
    deals: canReadCrm ? state.deals : [],
    partyNotes: canReadCrm ? state.partyNotes : [],
    campaigns: canReadCrm ? state.campaigns : [],
    marketingLeadForms: canReadCrm ? state.marketingLeadForms : [],
    orders: canReadSales ? state.orders : [],
    categories: canReadInventory ? state.categories : [],
    warehouses: canReadCatalog ? state.warehouses : [],
    warehouseStocks: canReadInventory ? state.warehouseStocks : [],
    stockMovements: canReadInventory ? state.stockMovements : [],
    purchaseOrders: canReadInventory ? state.purchaseOrders : [],
    catalog: canReadCatalog ? state.catalog : [],
    catalogMetrics: canReadInventory
      ? state.catalogMetrics
      : {
          totalCatalogCount: 0,
          physicalItemsCount: 0,
          serviceItemsCount: 0,
          totalVariantsCount: 0,
          availableUnits: 0,
          reservedUnits: 0,
          totalCostValueUsd: 0,
          lowStockCount: 0,
          warehouses: [],
        },
    projects: canReadProjects ? state.projects : [],
    timeEntries: canReadProjects ? state.timeEntries : [],
    accounts: canReadFinance ? state.accounts : [],
    quotes: canReadFinance ? state.quotes : [],
    invoices: canReadFinance ? state.invoices : [],
    creditNotes: canReadFinance ? state.creditNotes : [],
    recurringInvoices: canReadFinance ? state.recurringInvoices : [],
    expenses: canReadFinance ? state.expenses : [],
    ledger: canReadFinance ? state.ledger : [],
    vendorBills: canReadFinance ? state.vendorBills : [],
    activities: filteredActivities,
    automations: canReadAutomation ? state.automations : [],
    workflowRuns: canReadAutomation ? state.workflowRuns : [],
    employees: canReadHr ? state.employees : [],
    hrDepartments: canReadHr ? state.hrDepartments : [],
    hrCompensationPlans: canReadHr ? state.hrCompensationPlans : [],
    hrLeaveRequests: canReadHr ? state.hrLeaveRequests : [],
    hrSalaryAdvances: canReadHr ? state.hrSalaryAdvances : [],
    hrPayslips: canReadHr ? state.hrPayslips : [],
    hrCustomRoles: canReadCustomRoles ? state.hrCustomRoles : [],
  };

  redactedStateSet.add(redacted);
  return redacted;
}

export function getRbacMatrixSummary(): Array<{
  permission: PermissionKey;
  roles: Record<WorkspaceRole, boolean>;
}> {
  return ALL_PERMISSIONS.map((permission) => ({
    permission,
    roles: {
      owner: hasPermission('owner', permission),
      admin: hasPermission('admin', permission),
      manager: hasPermission('manager', permission),
      member: hasPermission('member', permission),
      viewer: hasPermission('viewer', permission),
    },
  }));
}
