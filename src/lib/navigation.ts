import type { UiKey } from './i18n';
import type { NavSection } from '../types/os';

export type TasksTab = 'list' | 'kanban' | 'calendar';
export type CrmTab = 'pipeline' | 'directory';
export type InventoryTab = 'catalog' | 'categories' | 'warehouses' | 'purchaseOrders';
export type ProjectsTab = 'kanban' | 'list' | 'timeline' | 'time';
export type HrTab =
  | 'employees'
  | 'departments'
  | 'compensation'
  | 'payslips'
  | 'leaves'
  | 'advances';
export type MarketingTab = 'campaigns' | 'leadForms';
export type WebsiteTab =
  | 'theme'
  | 'builder'
  | 'catalog'
  | 'blog'
  | 'reviews'
  | 'seo'
  | 'domains'
  | 'commerce'
  | 'portal';
export type AutomationTab = 'rules' | 'runs';
export type FinanceTab =
  | 'invoices'
  | 'treasury'
  | 'checks'
  | 'taxCompliance'
  | 'quotes'
  | 'creditNotes'
  | 'recurring'
  | 'expenses'
  | 'vendorBills'
  | 'accounts'
  | 'statements'
  | 'ledger';
export type SettingsTab =
  | 'general'
  | 'billing'
  | 'customization'
  | 'apiKeys'
  | 'team'
  | 'security'
  | 'rbac'
  | 'audit';
export type PlatformTab =
  | 'policies'
  | 'subscriptions'
  | 'email'
  | 'organizations'
  | 'users'
  | 'languages'
  | 'audit';

export type SubTabMap = {
  tasks: TasksTab;
  crm: CrmTab;
  inventory: InventoryTab;
  projects: ProjectsTab;
  finance: FinanceTab;
  automation: AutomationTab;
  hr: HrTab;
  marketing: MarketingTab;
  website: WebsiteTab;
  settings: SettingsTab;
  platform: PlatformTab;
};

export interface NavSubmenuItem {
  id: string;
  labelKey: UiKey;
}

export const DEFAULT_SUB_TABS: SubTabMap = {
  tasks: 'list',
  crm: 'pipeline',
  inventory: 'catalog',
  projects: 'kanban',
  finance: 'invoices',
  automation: 'rules',
  hr: 'employees',
  marketing: 'campaigns',
  website: 'theme',
  settings: 'general',
  platform: 'policies',
};

export function hasSubTabSupport(section: NavSection): section is keyof SubTabMap {
  return (
    section === 'tasks' ||
    section === 'crm' ||
    section === 'inventory' ||
    section === 'projects' ||
    section === 'finance' ||
    section === 'automation' ||
    section === 'hr' ||
    section === 'marketing' ||
    section === 'website' ||
    section === 'settings' ||
    section === 'platform'
  );
}

export interface SectionSubmenuOptions {
  canManageSettings?: boolean;
  canReadMembers?: boolean;
  canManageCustomRoles?: boolean;
  canReadAudit?: boolean;
}

export function getSectionSubmenus(
  section: NavSection,
  opts?: SectionSubmenuOptions,
): NavSubmenuItem[] {
  switch (section) {
    case 'tasks':
      return [
        { id: 'list', labelKey: 'tasksTabList' },
        { id: 'kanban', labelKey: 'tasksTabKanban' },
        { id: 'calendar', labelKey: 'tasksTabCalendar' },
      ];
    case 'crm':
      return [
        { id: 'pipeline', labelKey: 'crmPipelineTab' },
        { id: 'directory', labelKey: 'crmDirectoryTab' },
      ];
    case 'inventory':
      return [
        { id: 'catalog', labelKey: 'invTabCatalog' },
        { id: 'categories', labelKey: 'invTabCategories' },
        { id: 'warehouses', labelKey: 'invTabWarehouses' },
        { id: 'purchaseOrders', labelKey: 'invTabPurchaseOrders' },
      ];
    case 'projects':
      return [
        { id: 'kanban', labelKey: 'projectsViewKanban' },
        { id: 'list', labelKey: 'projectsViewList' },
        { id: 'timeline', labelKey: 'projectsViewTimeline' },
        { id: 'time', labelKey: 'projectsViewTime' },
      ];
    case 'automation':
      return [
        { id: 'rules', labelKey: 'autoTabRules' },
        { id: 'runs', labelKey: 'autoTabRuns' },
      ];
    case 'hr':
      return [
        { id: 'employees', labelKey: 'hrTabEmployees' },
        { id: 'departments', labelKey: 'hrTabDepartments' },
        { id: 'compensation', labelKey: 'hrTabCompensation' },
        { id: 'payslips', labelKey: 'hrTabPayslips' },
        { id: 'leaves', labelKey: 'hrTabLeaves' },
        { id: 'advances', labelKey: 'hrTabAdvances' },
      ];
    case 'marketing':
      return [
        { id: 'campaigns', labelKey: 'mktTabCampaigns' },
        { id: 'leadForms', labelKey: 'mktTabLeadForms' },
      ];
    case 'website':
      return [
        { id: 'theme', labelKey: 'webTabTheme' },
        { id: 'builder', labelKey: 'webTabBuilder' },
        { id: 'catalog', labelKey: 'webTabCatalog' },
        { id: 'blog', labelKey: 'webTabBlog' },
        { id: 'reviews', labelKey: 'webTabReviews' },
        { id: 'seo', labelKey: 'webTabSeo' },
        { id: 'domains', labelKey: 'webTabDomains' },
        { id: 'commerce', labelKey: 'webTabCommerce' },
        { id: 'portal', labelKey: 'webTabPortal' },
      ];
    case 'finance':
      return [
        { id: 'invoices', labelKey: 'invoicesTab' },
        { id: 'treasury', labelKey: 'treasuryTab' },
        { id: 'checks', labelKey: 'checksTab' },
        { id: 'taxCompliance', labelKey: 'taxComplianceTab' },
        { id: 'quotes', labelKey: 'quotesTab' },
        { id: 'creditNotes', labelKey: 'creditNotesTab' },
        { id: 'recurring', labelKey: 'recurringTab' },
        { id: 'expenses', labelKey: 'expensesTab' },
        { id: 'vendorBills', labelKey: 'vendorBillsTab' },
        { id: 'accounts', labelKey: 'accountsTab' },
        { id: 'statements', labelKey: 'statementsTab' },
        { id: 'ledger', labelKey: 'ledgerTab' },
      ];
    case 'settings':
      return [
        { id: 'general', labelKey: 'settingsGeneral' },
        ...(opts?.canManageSettings
          ? [
              { id: 'billing', labelKey: 'settingsBilling' as UiKey },
              { id: 'customization', labelKey: 'settingsCustomization' as UiKey },
              { id: 'apiKeys', labelKey: 'settingsApiKeys' as UiKey },
            ]
          : []),
        ...(opts?.canReadMembers
          ? [{ id: 'team', labelKey: 'settingsTeam' as UiKey }]
          : []),
        { id: 'security', labelKey: 'settingsSecurity' },
        ...(opts?.canReadMembers || opts?.canManageCustomRoles
          ? [{ id: 'rbac', labelKey: 'settingsRbac' as UiKey }]
          : []),
        ...(opts?.canReadAudit
          ? [{ id: 'audit', labelKey: 'settingsAudit' as UiKey }]
          : []),
      ];
    case 'platform':
      return [
        { id: 'policies', labelKey: 'platformTabPolicies' },
        { id: 'subscriptions', labelKey: 'platformTabSubscriptions' },
        { id: 'email', labelKey: 'platformTabEmail' },
        { id: 'organizations', labelKey: 'platformTabOrganizations' },
        { id: 'users', labelKey: 'platformTabUsers' },
        { id: 'languages', labelKey: 'platformTabLanguages' },
        { id: 'audit', labelKey: 'platformTabAudit' },
      ];
    default:
      return [];
  }
}

export function getSubmenuLabelKey(
  section: NavSection,
  subTab: string | undefined,
  opts?: SectionSubmenuOptions,
): UiKey | null {
  if (!subTab) return null;
  const item = getSectionSubmenus(section, opts).find((s) => s.id === subTab);
  return item ? item.labelKey : null;
}
