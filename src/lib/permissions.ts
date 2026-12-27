import type {
  ModuleId,
  NavSection,
  PermissionKey,
  WorkspaceRole,
} from '../types/os';

export interface PermissionGroup {
  groupLabelFa: string;
  groupLabelEn: string;
  permissions: PermissionKey[];
}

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

export const DEFAULT_ROLE_PERMISSION_MATRIX: Record<
  WorkspaceRole,
  PermissionKey[]
> = {
  owner: [...ALL_PERMISSIONS],
  admin: [...ALL_PERMISSIONS],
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

export function getPermissionsForWorkspaceRole(
  role?: WorkspaceRole | null,
): PermissionKey[] {
  if (!role) return DEFAULT_ROLE_PERMISSION_MATRIX.viewer;
  return DEFAULT_ROLE_PERMISSION_MATRIX[role] ?? DEFAULT_ROLE_PERMISSION_MATRIX.viewer;
}

export function canAccessNavSection(
  section: NavSection,
  hasPermission: (p: PermissionKey) => boolean,
  isModuleEnabled: (m: ModuleId) => boolean,
  isPlatformAdmin = false,
): boolean {
  switch (section) {
    case 'ai':
    case 'overview':
    case 'tasks':
    case 'settings':
      return true;
    case 'crm':
      return isModuleEnabled('crm') && hasPermission('crm:read');
    case 'sales':
      return isModuleEnabled('sales') && hasPermission('sales:read');
    case 'inventory':
      return isModuleEnabled('inventory') && hasPermission('inventory:read');
    case 'projects':
      return isModuleEnabled('projects') && hasPermission('projects:read');
    case 'finance':
      return isModuleEnabled('finance') && hasPermission('finance:read');
    case 'automation':
      return isModuleEnabled('automation') && hasPermission('automation:read');
    case 'hr':
      return isModuleEnabled('hr') && hasPermission('hr:read');
    case 'marketing':
      return isModuleEnabled('marketing') && hasPermission('crm:read');
    case 'website':
      return (
        isModuleEnabled('website') &&
        (hasPermission('settings:manage') ||
          hasPermission('sales:write') ||
          hasPermission('inventory:write') ||
          hasPermission('crm:write') ||
          hasPermission('sales:read') ||
          hasPermission('inventory:read') ||
          hasPermission('crm:read'))
      );
    case 'contracts':
      return hasPermission('contracts:read');
    case 'files':
      return hasPermission('files:read');
    case 'modules':
      return hasPermission('modules:manage') || hasPermission('settings:manage');
    case 'platform':
      return isPlatformAdmin;
    default:
      return false;
  }
}

export const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    groupLabelFa: 'منابع انسانی، تیم و فضای کاری',
    groupLabelEn: 'HR, Team & Workspace',
    permissions: [
      'hr:read',
      'hr:write',
      'members:read',
      'members:manage',
      'settings:manage',
      'modules:manage',
      'workspaces:create',
    ],
  },
  {
    groupLabelFa: 'مشتریان (CRM) و فروش',
    groupLabelEn: 'CRM & Sales Orders',
    permissions: ['crm:read', 'crm:write', 'sales:read', 'sales:write', 'sales:confirm'],
  },
  {
    groupLabelFa: 'انبار، پروژه‌ها و قراردادها',
    groupLabelEn: 'Inventory, Projects & Contracts',
    permissions: [
      'inventory:read',
      'inventory:write',
      'projects:read',
      'projects:write',
      'contracts:read',
      'contracts:write',
    ],
  },
  {
    groupLabelFa: 'مالی، حسابداری، اسناد و اتوماسیون',
    groupLabelEn: 'Finance, Files & Automation',
    permissions: [
      'finance:read',
      'finance:pay',
      'files:read',
      'files:write',
      'automation:read',
      'automation:write',
      'audit:read',
    ],
  },
];

