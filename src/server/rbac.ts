import type { NextFunction, Response } from 'express';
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
    const allowed = Array.isArray(req.auth.permissions)
      ? req.auth.permissions.includes(permission)
      : hasPermission(req.auth.role, permission);
    if (!allowed) {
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
    const allowed = permissions.some((permission) =>
      Array.isArray(req.auth!.permissions)
        ? req.auth!.permissions.includes(permission)
        : hasPermission(req.auth!.role, permission),
    );
    if (!allowed) {
      res.status(403).json({
        error: `Insufficient permissions: requires one of ${permissions.join(', ')}.`,
      });
      return;
    }
    next();
  };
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
