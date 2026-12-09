import type { PermissionKey } from '../types/os';

export interface PermissionGroup {
  groupLabelFa: string;
  groupLabelEn: string;
  permissions: PermissionKey[];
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
