import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AuthContext } from '../../src/server/auth.ts';
import type { WorkspaceRole } from '../../src/server/rbac.ts';

let tempRootDir: string | null = null;
let initialized = false;

/**
 * Configures process environment strictly for an isolated ephemeral PGlite database
 * BEFORE any database or server module is imported.
 */
export function enforceIsolatedPgliteEnv(): string {
  if (!tempRootDir) {
    tempRootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brandyar-qa-pglite-'));
  }
  process.env.BRANDYAR_DB_DRIVER = 'pglite';
  process.env.BRANDYAR_EDITION = 'cloud';
  process.env.BRANDYAR_DATA_DIR = tempRootDir;
  process.env.STORAGE_LOCAL_DIR = path.join(tempRootDir, 'uploads');
  // Set DATABASE_URL to empty string so dotenv/config cannot populate a production URL
  process.env.DATABASE_URL = '';
  return tempRootDir;
}

export async function initIsolatedTestDb(): Promise<string> {
  const dir = enforceIsolatedPgliteEnv();

  const { getDatabaseDriver, closePool } = await import('../../src/db/index.ts');
  const { getPgliteDataDir } = await import('../../src/server/edition.ts');
  const { ensureDatabaseSchema } = await import('../../src/db/ensureSchema.ts');

  // Hard safety guard: abort immediately if anything points outside ephemeral PGlite
  assert.equal(
    getDatabaseDriver(),
    'pglite',
    'SAFETY ABORT: Test suite must run exclusively on isolated PGlite driver.',
  );
  assert.equal(
    process.env.DATABASE_URL,
    '',
    'SAFETY ABORT: DATABASE_URL must remain empty during isolated tests.',
  );
  const pgDir = getPgliteDataDir();
  assert.ok(
    pgDir.startsWith(dir),
    `SAFETY ABORT: PGlite data dir (${pgDir}) must live inside temp dir (${dir}).`,
  );

  if (!initialized) {
    await ensureDatabaseSchema();
    initialized = true;
  }

  void closePool;
  return dir;
}

export async function teardownIsolatedTestDb(): Promise<void> {
  const { closePool } = await import('../../src/db/index.ts');
  await closePool();
  if (tempRootDir && fs.existsSync(tempRootDir)) {
    fs.rmSync(tempRootDir, { recursive: true, force: true });
  }
  tempRootDir = null;
  initialized = false;
}

export async function buildResolvedAuthContext(
  userId: string,
  workspaceId: string,
): Promise<AuthContext> {
  const { and, eq } = await import('drizzle-orm');
  const { db } = await import('../../src/db/index.ts');
  const { memberships, users, workspaces } = await import('../../src/db/schema.ts');
  const {
    resolveEffectiveWorkspaceDataScope,
    resolveEffectiveWorkspacePermissions,
    resolveWorkspaceDepartmentContext,
  } = await import('../../src/server/auth.ts');

  const [row] = await db
    .select({
      userId: users.id,
      email: users.email,
      fullName: users.fullName,
      isPlatformAdmin: users.isPlatformAdmin,
      role: memberships.role,
      dataScope: memberships.dataScope,
      organizationId: workspaces.organizationId,
    })
    .from(memberships)
    .innerJoin(users, eq(memberships.userId, users.id))
    .innerJoin(workspaces, eq(memberships.workspaceId, workspaces.id))
    .where(
      and(
        eq(memberships.userId, userId),
        eq(memberships.workspaceId, workspaceId),
      ),
    )
    .limit(1);

  if (!row) {
    throw new Error(`No membership found for user ${userId} in workspace ${workspaceId}`);
  }

  const role = row.role as WorkspaceRole;
  const [permissions, dataScope, deptCtx] = await Promise.all([
    resolveEffectiveWorkspacePermissions(workspaceId, row.email, role),
    resolveEffectiveWorkspaceDataScope(workspaceId, row.email, role, row.dataScope),
    resolveWorkspaceDepartmentContext(workspaceId, row.userId, row.email),
  ]);

  return {
    sessionId: `ses_test_${userId}_${workspaceId}`,
    userId: row.userId,
    email: row.email,
    fullName: row.fullName,
    isPlatformAdmin: row.isPlatformAdmin,
    organizationId: row.organizationId ?? null,
    workspaceId,
    role,
    permissions,
    dataScope,
    departmentId: deptCtx.departmentId,
    departmentName: deptCtx.departmentName,
    departmentUserIds: deptCtx.departmentUserIds,
    isDepartmentManager: deptCtx.isDepartmentManager,
    rawToken: `tok_test_${crypto.randomBytes(16).toString('hex')}`,
    deviceId: 'dev_test',
  };
}

export interface SecurityTestFixtures {
  workspaces: {
    alpha: string;
    beta: string;
  };
  orgs: {
    alpha: string;
    beta: string;
  };
  departments: {
    sales: string;
    support: string;
    betaOps: string;
  };
  customRoles: {
    deptSpecialist: string;
    ownSpecialist: string;
  };
  users: {
    owner: string;
    admin: string;
    salesMgr: string;
    salesRep1: string;
    salesRep2: string;
    supportMgr: string;
    customDeptUser: string;
    customOwnUser: string;
    viewer: string;
    betaOwner: string;
    betaTeammate: string;
  };
  parties: {
    sales1: string;
    sales2: string;
    support1: string;
    support2: string;
    support3: string;
    owner1: string;
    betaOwnerParty: string;
    betaOpsTeammateParty: string;
    betaOpsSalesMgrParty: string;
  };
  deals: {
    sales1: string;
    sales2: string;
    support1: string;
    support2: string;
    beta1: string;
  };
  orders: {
    sales1: string;
    support1: string;
    beta1: string;
  };
  quotes: {
    sales1: string;
    support1: string;
  };
  invoices: {
    sales1: string;
    support1: string;
    beta1: string;
  };
  projects: {
    sales1: string;
    support1: string;
    beta1: string;
  };
  contracts: {
    sales1: string;
    support1: string;
    beta1: string;
  };
  catalog: {
    alphaService: string;
    betaService: string;
  };
}

export async function seedSecurityMatrixFixtures(): Promise<SecurityTestFixtures> {
  await initIsolatedTestDb();

  const { db } = await import('../../src/db/index.ts');
  const {
    catalogItems,
    contracts,
    crmDeals,
    employees,
    financeQuotes,
    hrCustomRoles,
    hrDepartments,
    invoices,
    ledgerAccounts,
    memberships,
    organizations,
    parties,
    projects,
    workspaceTasks,
    salesOrders,
    users,
    workspaceModules,
    workspaces,
  } = await import('../../src/db/schema.ts');
  const { hashPassword } = await import('../../src/server/auth.ts');
  const { DEFAULT_LEDGER_ACCOUNTS } = await import('../../src/data/seed.ts');

  const pwHash = hashPassword('TestPass!2026');
  const now = new Date();
  const futureDate = new Date(now.getTime() + 14 * 86400_000);

  const f: SecurityTestFixtures = {
    orgs: {
      alpha: 'org_qa_alpha',
      beta: 'org_qa_beta',
    },
    workspaces: {
      alpha: 'ws_qa_alpha',
      beta: 'ws_qa_beta',
    },
    departments: {
      sales: 'dept_qa_sales',
      support: 'dept_qa_support',
      betaOps: 'dept_qa_beta_ops',
    },
    customRoles: {
      deptSpecialist: 'hrole_qa_dept_spec',
      ownSpecialist: 'hrole_qa_own_spec',
    },
    users: {
      owner: 'usr_qa_owner',
      admin: 'usr_qa_admin',
      salesMgr: 'usr_qa_sales_mgr',
      salesRep1: 'usr_qa_sales_rep1',
      salesRep2: 'usr_qa_sales_rep2',
      supportMgr: 'usr_qa_support_mgr',
      customDeptUser: 'usr_qa_custom_dept',
      customOwnUser: 'usr_qa_custom_own',
      viewer: 'usr_qa_viewer',
      betaOwner: 'usr_qa_beta_owner',
      betaTeammate: 'usr_qa_beta_mate',
    },
    parties: {
      sales1: 'pty_qa_sales_1',
      sales2: 'pty_qa_sales_2',
      support1: 'pty_qa_support_1',
      support2: 'pty_qa_support_2',
      support3: 'pty_qa_support_3',
      owner1: 'pty_qa_owner_1',
      betaOwnerParty: 'pty_qa_beta_owner',
      betaOpsTeammateParty: 'pty_qa_beta_ops_mate',
      betaOpsSalesMgrParty: 'pty_qa_beta_ops_mgr',
    },
    deals: {
      sales1: 'deal_qa_sales_1',
      sales2: 'deal_qa_sales_2',
      support1: 'deal_qa_support_1',
      support2: 'deal_qa_support_2',
      beta1: 'deal_qa_beta_1',
    },
    orders: {
      sales1: 'ord_qa_sales_1',
      support1: 'ord_qa_support_1',
      beta1: 'ord_qa_beta_1',
    },
    quotes: {
      sales1: 'qt_qa_sales_1',
      support1: 'qt_qa_support_1',
    },
    invoices: {
      sales1: 'inv_qa_sales_1',
      support1: 'inv_qa_support_1',
      beta1: 'inv_qa_beta_1',
    },
    projects: {
      sales1: 'prj_qa_sales_1',
      support1: 'prj_qa_support_1',
      beta1: 'prj_qa_beta_1',
    },
    contracts: {
      sales1: 'ctr_qa_sales_1',
      support1: 'ctr_qa_support_1',
      beta1: 'ctr_qa_beta_1',
    },
    catalog: {
      alphaService: 'cat_qa_alpha_svc',
      betaService: 'cat_qa_beta_svc',
    },
  };

  // 1. Users (all with active pro subscription so billing entitlement gate never interferes)
  const userList = [
    { id: f.users.owner, email: 'owner@alpha.test', fullName: 'Alpha Owner', isPlatformAdmin: false },
    { id: f.users.admin, email: 'admin@alpha.test', fullName: 'Alpha Admin', isPlatformAdmin: false },
    { id: f.users.salesMgr, email: 'sales.mgr@alpha.test', fullName: 'Sales Manager', isPlatformAdmin: false },
    { id: f.users.salesRep1, email: 'sales.rep1@alpha.test', fullName: 'Sales Rep One', isPlatformAdmin: false },
    { id: f.users.salesRep2, email: 'sales.rep2@alpha.test', fullName: 'Sales Rep Two', isPlatformAdmin: false },
    { id: f.users.supportMgr, email: 'support.mgr@alpha.test', fullName: 'Support Manager', isPlatformAdmin: false },
    { id: f.users.customDeptUser, email: 'custom.dept@alpha.test', fullName: 'Custom Dept Specialist', isPlatformAdmin: false },
    { id: f.users.customOwnUser, email: 'custom.own@alpha.test', fullName: 'Custom Own Specialist', isPlatformAdmin: false },
    { id: f.users.viewer, email: 'viewer@alpha.test', fullName: 'Restricted Viewer', isPlatformAdmin: false },
    { id: f.users.betaOwner, email: 'owner@beta.test', fullName: 'Beta Owner', isPlatformAdmin: false },
    { id: f.users.betaTeammate, email: 'teammate@beta.test', fullName: 'Beta Ops Teammate', isPlatformAdmin: false },
  ];

  for (const u of userList) {
    await db.insert(users).values({
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      passwordHash: pwHash,
      isPlatformAdmin: u.isPlatformAdmin,
      status: 'active',
      subscriptionPlan: 'pro',
      subscriptionStatus: 'active',
      subscriptionExpiresAt: new Date(now.getTime() + 365 * 86400_000),
    });
  }

  // 2. Organizations & Workspaces
  await db.insert(organizations).values([
    {
      id: f.orgs.alpha,
      slug: 'org-qa-alpha',
      nameFa: 'سازمان آلفا',
      nameEn: 'Alpha Org',
      country: 'US',
      ownerUserId: f.users.owner,
      subscriptionPlan: 'pro',
      subscriptionStatus: 'active',
      maxSeats: 50,
    },
    {
      id: f.orgs.beta,
      slug: 'org-qa-beta',
      nameFa: 'سازمان بتا',
      nameEn: 'Beta Org',
      country: 'US',
      ownerUserId: f.users.betaOwner,
      subscriptionPlan: 'pro',
      subscriptionStatus: 'active',
      maxSeats: 50,
    },
  ]);

  await db.insert(workspaces).values([
    {
      id: f.workspaces.alpha,
      organizationId: f.orgs.alpha,
      slug: 'ws-qa-alpha',
      nameFa: 'فضای کاری آلفا',
      nameEn: 'Alpha Workspace',
      locale: 'en',
      calendar: 'gregorian',
      currency: 'USD',
      countryCode: 'US',
      countryPack: 'pack-global-standard',
      fiscalYearStartFa: 'فروردین',
      fiscalYearStartEn: 'January',
      defaultTaxRateBps: 1000,
    },
    {
      id: f.workspaces.beta,
      organizationId: f.orgs.beta,
      slug: 'ws-qa-beta',
      nameFa: 'فضای کاری بتا',
      nameEn: 'Beta Workspace',
      locale: 'en',
      calendar: 'gregorian',
      currency: 'USD',
      countryCode: 'US',
      countryPack: 'pack-global-standard',
      fiscalYearStartFa: 'فروردین',
      fiscalYearStartEn: 'January',
      defaultTaxRateBps: 1000,
    },
  ]);

  // Enable all core modules in both workspaces
  const allModuleIds = [
    'crm',
    'sales',
    'inventory',
    'projects',
    'finance',
    'automation',
    'hr',
    'marketing',
    'website',
  ];
  for (const wsId of [f.workspaces.alpha, f.workspaces.beta]) {
    for (const modId of allModuleIds) {
      await db.insert(workspaceModules).values({
        id: `wm_${wsId}_${modId}`,
        workspaceId: wsId,
        moduleId: modId,
        enabled: true,
      });
    }
    for (const acc of DEFAULT_LEDGER_ACCOUNTS) {
      await db.insert(ledgerAccounts).values({
        id: `acc_${wsId}_${acc.code}`,
        workspaceId: wsId,
        code: acc.code,
        nameFa: acc.name.fa,
        nameEn: acc.name.en,
        accountType: acc.type,
        isSystem: true,
      });
    }
  }

  // 3. Memberships
  await db.insert(memberships).values([
    { id: 'mem_a_owner', workspaceId: f.workspaces.alpha, userId: f.users.owner, role: 'owner', dataScope: 'all', status: 'active' },
    // Intentionally store 'own' on admin membership to verify admin always enforces 'all'
    { id: 'mem_a_admin', workspaceId: f.workspaces.alpha, userId: f.users.admin, role: 'admin', dataScope: 'own', status: 'active' },
    { id: 'mem_a_sales_mgr', workspaceId: f.workspaces.alpha, userId: f.users.salesMgr, role: 'manager', dataScope: 'department', status: 'active' },
    { id: 'mem_a_sales_rep1', workspaceId: f.workspaces.alpha, userId: f.users.salesRep1, role: 'member', dataScope: 'department', status: 'active' },
    { id: 'mem_a_sales_rep2', workspaceId: f.workspaces.alpha, userId: f.users.salesRep2, role: 'member', dataScope: 'own', status: 'active' },
    { id: 'mem_a_support_mgr', workspaceId: f.workspaces.alpha, userId: f.users.supportMgr, role: 'manager', dataScope: 'department', status: 'active' },
    // Custom HR role users have membership.dataScope = 'all' so their effective scope comes from their HR Custom Role
    { id: 'mem_a_custom_dept', workspaceId: f.workspaces.alpha, userId: f.users.customDeptUser, role: 'member', dataScope: 'all', status: 'active' },
    { id: 'mem_a_custom_own', workspaceId: f.workspaces.alpha, userId: f.users.customOwnUser, role: 'member', dataScope: 'all', status: 'active' },
    { id: 'mem_a_viewer', workspaceId: f.workspaces.alpha, userId: f.users.viewer, role: 'viewer', dataScope: 'own', status: 'active' },
    // Beta workspace memberships (salesMgr also belongs to Beta in dept_beta_ops for workspace switch testing!)
    { id: 'mem_b_owner', workspaceId: f.workspaces.beta, userId: f.users.betaOwner, role: 'owner', dataScope: 'all', status: 'active' },
    { id: 'mem_b_mate', workspaceId: f.workspaces.beta, userId: f.users.betaTeammate, role: 'member', dataScope: 'department', status: 'active' },
    { id: 'mem_b_sales_mgr', workspaceId: f.workspaces.beta, userId: f.users.salesMgr, role: 'member', dataScope: 'department', status: 'active' },
  ]);

  // 4. HR Custom Roles & Departments
  const specialistPerms = [
    'crm:read',
    'crm:write',
    'sales:read',
    'sales:write',
    'sales:confirm',
    'inventory:read',
    'projects:read',
    'projects:write',
    'finance:read',
    'finance:pay',
    'contracts:read',
    'contracts:write',
    'members:read',
  ];

  await db.insert(hrCustomRoles).values([
    {
      id: f.customRoles.deptSpecialist,
      workspaceId: f.workspaces.alpha,
      nameFa: 'کارشناس دپارتمان',
      nameEn: 'Department Specialist',
      permissions: specialistPerms,
      dataScope: 'department',
    },
    {
      id: f.customRoles.ownSpecialist,
      workspaceId: f.workspaces.alpha,
      nameFa: 'کارشناس شخصی',
      nameEn: 'Own-Scope Specialist',
      permissions: specialistPerms,
      dataScope: 'own',
    },
  ]);

  await db.insert(hrDepartments).values([
    {
      id: f.departments.sales,
      workspaceId: f.workspaces.alpha,
      nameFa: 'فروش',
      nameEn: 'Sales Department',
      code: 'DEPT-SALES',
      managerEmployeeId: 'emp_a_sales_mgr',
    },
    {
      id: f.departments.support,
      workspaceId: f.workspaces.alpha,
      nameFa: 'پشتیبانی',
      nameEn: 'Support Department',
      code: 'DEPT-SUP',
      managerEmployeeId: 'emp_a_support_mgr',
    },
    {
      id: f.departments.betaOps,
      workspaceId: f.workspaces.beta,
      nameFa: 'عملیات بتا',
      nameEn: 'Beta Operations',
      code: 'DEPT-BOPS',
      managerEmployeeId: 'emp_b_sales_mgr',
    },
  ]);

  // 5. HR Employees (linking emails to departments & custom roles)
  await db.insert(employees).values([
    {
      id: 'emp_a_sales_mgr',
      workspaceId: f.workspaces.alpha,
      nameFa: 'مدیر فروش',
      nameEn: 'Sales Manager',
      roleFa: 'مدیر فروش',
      roleEn: 'Sales Manager',
      departmentFa: 'فروش',
      departmentEn: 'Sales Department',
      departmentId: f.departments.sales,
      email: 'sales.mgr@alpha.test',
      customPermissions: specialistPerms,
      status: 'active',
    },
    {
      id: 'emp_a_sales_rep1',
      workspaceId: f.workspaces.alpha,
      nameFa: 'کارشناس فروش ۱',
      nameEn: 'Sales Rep One',
      roleFa: 'کارشناس فروش',
      roleEn: 'Sales Rep',
      departmentFa: 'فروش',
      departmentEn: 'Sales Department',
      departmentId: f.departments.sales,
      email: 'sales.rep1@alpha.test',
      customPermissions: specialistPerms,
      status: 'active',
    },
    {
      id: 'emp_a_sales_rep2',
      workspaceId: f.workspaces.alpha,
      nameFa: 'کارشناس فروش ۲',
      nameEn: 'Sales Rep Two',
      roleFa: 'کارشناس فروش',
      roleEn: 'Sales Rep',
      departmentFa: 'فروش',
      departmentEn: 'Sales Department',
      departmentId: f.departments.sales,
      email: 'sales.rep2@alpha.test',
      customPermissions: specialistPerms,
      status: 'active',
    },
    {
      id: 'emp_a_support_mgr',
      workspaceId: f.workspaces.alpha,
      nameFa: 'مدیر پشتیبانی',
      nameEn: 'Support Manager',
      roleFa: 'مدیر پشتیبانی',
      roleEn: 'Support Manager',
      departmentFa: 'پشتیبانی',
      departmentEn: 'Support Department',
      departmentId: f.departments.support,
      email: 'support.mgr@alpha.test',
      customPermissions: specialistPerms,
      status: 'active',
    },
    {
      id: 'emp_a_custom_dept',
      workspaceId: f.workspaces.alpha,
      nameFa: 'کارشناس دپارتمان',
      nameEn: 'Custom Dept Specialist',
      roleFa: 'کارشناس',
      roleEn: 'Specialist',
      departmentFa: 'پشتیبانی',
      departmentEn: 'Support Department',
      departmentId: f.departments.support,
      customRoleId: f.customRoles.deptSpecialist,
      email: 'custom.dept@alpha.test',
      status: 'active',
    },
    {
      id: 'emp_a_custom_own',
      workspaceId: f.workspaces.alpha,
      nameFa: 'کارشناس شخصی',
      nameEn: 'Custom Own Specialist',
      roleFa: 'کارشناس',
      roleEn: 'Specialist',
      departmentFa: 'پشتیبانی',
      departmentEn: 'Support Department',
      departmentId: f.departments.support,
      customRoleId: f.customRoles.ownSpecialist,
      email: 'custom.own@alpha.test',
      status: 'active',
    },
    {
      id: 'emp_b_sales_mgr',
      workspaceId: f.workspaces.beta,
      nameFa: 'مدیر عملیات بتا',
      nameEn: 'Sales Manager',
      roleFa: 'عضو عملیات',
      roleEn: 'Ops Lead',
      departmentFa: 'عملیات بتا',
      departmentEn: 'Beta Operations',
      departmentId: f.departments.betaOps,
      email: 'sales.mgr@alpha.test',
      customPermissions: specialistPerms,
      status: 'active',
    },
    {
      id: 'emp_b_mate',
      workspaceId: f.workspaces.beta,
      nameFa: 'همکار عملیات بتا',
      nameEn: 'Beta Ops Teammate',
      roleFa: 'عضو عملیات',
      roleEn: 'Ops Member',
      departmentFa: 'عملیات بتا',
      departmentEn: 'Beta Operations',
      departmentId: f.departments.betaOps,
      email: 'teammate@beta.test',
      customPermissions: specialistPerms,
      status: 'active',
    },
  ]);

  // 6. Catalog items (service items so orders don't need warehouse stock)
  await db.insert(catalogItems).values([
    {
      id: f.catalog.alphaService,
      workspaceId: f.workspaces.alpha,
      sku: 'SVC-A-100',
      nameFa: 'مشاوره آلفا',
      nameEn: 'Alpha Consulting',
      itemType: 'SERVICE_PRODUCT',
      unitPriceCents: 25000,
      trackInventory: false,
      stockOnHand: 0,
      stockReserved: 0,
      reorderPoint: 0,
    },
    {
      id: f.catalog.betaService,
      workspaceId: f.workspaces.beta,
      sku: 'SVC-B-100',
      nameFa: 'مشاوره بتا',
      nameEn: 'Beta Consulting',
      itemType: 'SERVICE_PRODUCT',
      unitPriceCents: 30000,
      trackInventory: false,
      stockOnHand: 0,
      stockReserved: 0,
      reorderPoint: 0,
    },
  ]);

  // 7. Parties (with intentional duplicate emails across and within departments!)
  await db.insert(parties).values([
    {
      id: f.parties.sales1,
      workspaceId: f.workspaces.alpha,
      code: 'PTY-1001',
      nameFa: 'مشتری فروش ۱',
      nameEn: 'Sales Client One',
      contactFa: 'علی',
      contactEn: 'Ali',
      email: 'shared-dup@example.com',
      phone: '+15550001001',
      cityFa: 'تهران',
      cityEn: 'Tehran',
      roles: ['customer'],
      ownerUserId: f.users.salesRep1,
      lifetimeValueCents: 100000,
    },
    {
      id: f.parties.sales2,
      workspaceId: f.workspaces.alpha,
      code: 'PTY-1002',
      nameFa: 'مشتری فروش ۲',
      nameEn: 'Sales Client Two',
      contactFa: 'رضا',
      contactEn: 'Reza',
      email: 'shared-dup@example.com',
      phone: '+15550001002',
      cityFa: 'تهران',
      cityEn: 'Tehran',
      roles: ['customer'],
      ownerUserId: f.users.salesRep2,
      lifetimeValueCents: 200000,
    },
    {
      id: f.parties.support1,
      workspaceId: f.workspaces.alpha,
      code: 'PTY-1003',
      nameFa: 'مشتری پشتیبانی ۱',
      nameEn: 'Support Secret Client One',
      contactFa: 'سارا',
      contactEn: 'Sara',
      email: 'shared-dup@example.com',
      phone: '+15550001003',
      cityFa: 'اصفهان',
      cityEn: 'Isfahan',
      roles: ['customer'],
      ownerUserId: f.users.supportMgr,
      lifetimeValueCents: 999000,
    },
    {
      id: f.parties.support2,
      workspaceId: f.workspaces.alpha,
      code: 'PTY-1004',
      nameFa: 'مشتری پشتیبانی ۲',
      nameEn: 'Support Own Client Two',
      contactFa: 'مریم',
      contactEn: 'Maryam',
      email: 'support-dup@example.com',
      phone: '+15550001004',
      cityFa: 'شیراز',
      cityEn: 'Shiraz',
      roles: ['customer'],
      ownerUserId: f.users.customOwnUser,
      lifetimeValueCents: 50000,
    },
    {
      id: f.parties.support3,
      workspaceId: f.workspaces.alpha,
      code: 'PTY-1005',
      nameFa: 'مشتری پشتیبانی ۳',
      nameEn: 'Support Dept Client Three',
      contactFa: 'نیما',
      contactEn: 'Nima',
      email: 'support-dup@example.com',
      phone: '+15550001005',
      cityFa: 'مشهد',
      cityEn: 'Mashhad',
      roles: ['customer'],
      ownerUserId: f.users.customDeptUser,
      lifetimeValueCents: 75000,
    },
    {
      id: f.parties.owner1,
      workspaceId: f.workspaces.alpha,
      code: 'PTY-1006',
      nameFa: 'مشتری ویژه مالک',
      nameEn: 'Executive VIP Client',
      contactFa: 'مدیر',
      contactEn: 'CEO',
      email: 'vip-owner@example.com',
      phone: '+15550001006',
      cityFa: 'تهران',
      cityEn: 'Tehran',
      roles: ['customer'],
      ownerUserId: f.users.owner,
      lifetimeValueCents: 5000000,
    },
    // Beta Workspace Parties
    {
      id: f.parties.betaOwnerParty,
      workspaceId: f.workspaces.beta,
      code: 'PTY-2001',
      nameFa: 'مشتری بتا مالک',
      nameEn: 'Beta Confidential Client',
      contactFa: 'بتا',
      contactEn: 'Beta Lead',
      email: 'beta-secret@beta.test',
      phone: '+15550002001',
      cityFa: 'لندن',
      cityEn: 'London',
      roles: ['customer'],
      ownerUserId: f.users.betaOwner,
      lifetimeValueCents: 800000,
    },
    {
      id: f.parties.betaOpsTeammateParty,
      workspaceId: f.workspaces.beta,
      code: 'PTY-2002',
      nameFa: 'مشتری همکار بتا',
      nameEn: 'Beta Ops Teammate Client',
      contactFa: 'همکار',
      contactEn: 'Ops Mate',
      email: 'beta-ops-mate@beta.test',
      phone: '+15550002002',
      cityFa: 'لندن',
      cityEn: 'London',
      roles: ['customer'],
      ownerUserId: f.users.betaTeammate,
      lifetimeValueCents: 120000,
    },
    {
      id: f.parties.betaOpsSalesMgrParty,
      workspaceId: f.workspaces.beta,
      code: 'PTY-2003',
      nameFa: 'مشتری مدیر فروش در بتا',
      nameEn: 'Beta Ops SalesMgr Client',
      contactFa: 'مدیر',
      contactEn: 'Ops Mgr',
      email: 'beta-ops-mgr@beta.test',
      phone: '+15550002003',
      cityFa: 'لندن',
      cityEn: 'London',
      roles: ['customer'],
      ownerUserId: f.users.salesMgr,
      lifetimeValueCents: 150000,
    },
  ]);

  // 8. Deals
  await db.insert(crmDeals).values([
    {
      id: f.deals.sales1,
      workspaceId: f.workspaces.alpha,
      code: 'DL-101',
      partyId: f.parties.sales1,
      titleFa: 'معامله فروش ۱',
      titleEn: 'Sales Deal Alpha One',
      stage: 'proposal',
      valueCents: 100000,
      probability: 60,
      expectedCloseAt: futureDate,
      ownerNameFa: 'کارشناس فروش ۱',
      ownerNameEn: 'Sales Rep One',
      ownerUserId: f.users.salesRep1,
    },
    {
      id: f.deals.sales2,
      workspaceId: f.workspaces.alpha,
      code: 'DL-102',
      partyId: f.parties.sales2,
      titleFa: 'معامله فروش ۲',
      titleEn: 'Sales Deal Alpha Two',
      stage: 'negotiation',
      valueCents: 200000,
      probability: 75,
      expectedCloseAt: futureDate,
      ownerNameFa: 'کارشناس فروش ۲',
      ownerNameEn: 'Sales Rep Two',
      ownerUserId: f.users.salesRep2,
    },
    {
      id: f.deals.support1,
      workspaceId: f.workspaces.alpha,
      code: 'DL-103',
      partyId: f.parties.support1,
      titleFa: 'معامله محرمانه پشتیبانی',
      titleEn: 'Support Secret Deal',
      stage: 'proposal',
      valueCents: 900000,
      probability: 80,
      expectedCloseAt: futureDate,
      ownerNameFa: 'مدیر پشتیبانی',
      ownerNameEn: 'Support Manager',
      ownerUserId: f.users.supportMgr,
    },
    {
      id: f.deals.support2,
      workspaceId: f.workspaces.alpha,
      code: 'DL-104',
      partyId: f.parties.support2,
      titleFa: 'معامله کارشناس شخصی',
      titleEn: 'Custom Own Deal',
      stage: 'qualification',
      valueCents: 50000,
      probability: 40,
      expectedCloseAt: futureDate,
      ownerNameFa: 'کارشناس شخصی',
      ownerNameEn: 'Custom Own Specialist',
      ownerUserId: f.users.customOwnUser,
    },
    {
      id: f.deals.beta1,
      workspaceId: f.workspaces.beta,
      code: 'DL-201',
      partyId: f.parties.betaOwnerParty,
      titleFa: 'معامله بتا',
      titleEn: 'Beta Confidential Deal',
      stage: 'negotiation',
      valueCents: 777000,
      probability: 70,
      expectedCloseAt: futureDate,
      ownerNameFa: 'مالک بتا',
      ownerNameEn: 'Beta Owner',
      ownerUserId: f.users.betaOwner,
    },
  ]);

  // 9. Sales Orders
  await db.insert(salesOrders).values([
    {
      id: f.orders.sales1,
      workspaceId: f.workspaces.alpha,
      number: 'SO-2026-0101',
      partyId: f.parties.sales1,
      ownerUserId: f.users.salesRep1,
      status: 'confirmed',
      lines: [{ itemId: f.catalog.alphaService, description: 'Alpha Consulting', quantity: 1, unitPriceCents: 25000 }],
      subtotalCents: 25000,
      taxRateBps: 0,
      taxCents: 0,
      totalCents: 25000,
    },
    {
      id: f.orders.support1,
      workspaceId: f.workspaces.alpha,
      number: 'SO-2026-0102',
      partyId: f.parties.support1,
      ownerUserId: f.users.supportMgr,
      status: 'confirmed',
      lines: [{ itemId: f.catalog.alphaService, description: 'Alpha Consulting', quantity: 4, unitPriceCents: 25000 }],
      subtotalCents: 100000,
      taxRateBps: 0,
      taxCents: 0,
      totalCents: 100000,
    },
    {
      id: f.orders.beta1,
      workspaceId: f.workspaces.beta,
      number: 'SO-2026-0201',
      partyId: f.parties.betaOwnerParty,
      ownerUserId: f.users.betaOwner,
      status: 'confirmed',
      lines: [{ itemId: f.catalog.betaService, description: 'Beta Consulting', quantity: 2, unitPriceCents: 30000 }],
      subtotalCents: 60000,
      taxRateBps: 0,
      taxCents: 0,
      totalCents: 60000,
    },
  ]);

  // 10. Quotes & Invoices
  await db.insert(financeQuotes).values([
    {
      id: f.quotes.sales1,
      workspaceId: f.workspaces.alpha,
      number: 'QT-2026-0101',
      partyId: f.parties.sales1,
      ownerUserId: f.users.salesRep1,
      status: 'sent',
      lines: [{ description: 'Sales Retainer', quantity: 1, unitPriceCents: 100000 }],
      subtotalCents: 100000,
      taxRateBps: 1000,
      taxCents: 10000,
      totalCents: 110000,
      validUntil: futureDate,
    },
    {
      id: f.quotes.support1,
      workspaceId: f.workspaces.alpha,
      number: 'QT-2026-0102',
      partyId: f.parties.support1,
      ownerUserId: f.users.supportMgr,
      status: 'sent',
      lines: [{ description: 'Support Enterprise SLA', quantity: 1, unitPriceCents: 500000 }],
      subtotalCents: 500000,
      taxRateBps: 1000,
      taxCents: 50000,
      totalCents: 550000,
      validUntil: futureDate,
    },
  ]);

  await db.insert(invoices).values([
    {
      id: f.invoices.sales1,
      workspaceId: f.workspaces.alpha,
      number: 'INV-2026-0101',
      partyId: f.parties.sales1,
      ownerUserId: f.users.salesRep1,
      status: 'unpaid',
      countryPack: 'pack-global-standard',
      subtotalCents: 100000,
      taxRateBps: 1000,
      taxCents: 10000,
      totalCents: 110000,
      paidCents: 0,
      dueDate: futureDate,
    },
    {
      id: f.invoices.support1,
      workspaceId: f.workspaces.alpha,
      number: 'INV-2026-0102',
      partyId: f.parties.support1,
      ownerUserId: f.users.supportMgr,
      status: 'unpaid',
      countryPack: 'pack-global-standard',
      subtotalCents: 800000,
      taxRateBps: 1000,
      taxCents: 80000,
      totalCents: 880000,
      paidCents: 0,
      dueDate: futureDate,
    },
    {
      id: f.invoices.beta1,
      workspaceId: f.workspaces.beta,
      number: 'INV-2026-0201',
      partyId: f.parties.betaOwnerParty,
      ownerUserId: f.users.betaOwner,
      status: 'unpaid',
      countryPack: 'pack-global-standard',
      subtotalCents: 600000,
      taxRateBps: 1000,
      taxCents: 60000,
      totalCents: 660000,
      paidCents: 0,
      dueDate: futureDate,
    },
  ]);

  // 11. Projects & Project Tasks
  await db.insert(projects).values([
    {
      id: f.projects.sales1,
      workspaceId: f.workspaces.alpha,
      code: 'PRJ-101',
      partyId: f.parties.sales1,
      titleFa: 'پروژه فروش ۱',
      titleEn: 'Sales Onboarding Project',
      status: 'active',
      hourlyRateCents: 10000,
    },
    {
      id: f.projects.support1,
      workspaceId: f.workspaces.alpha,
      code: 'PRJ-102',
      partyId: f.parties.support1,
      titleFa: 'پروژه محرمانه پشتیبانی',
      titleEn: 'Support Escalation Project',
      status: 'active',
      hourlyRateCents: 15000,
    },
    {
      id: f.projects.beta1,
      workspaceId: f.workspaces.beta,
      code: 'PRJ-201',
      partyId: f.parties.betaOwnerParty,
      titleFa: 'پروژه بتا',
      titleEn: 'Beta Secret Project',
      status: 'active',
      hourlyRateCents: 12000,
    },
  ]);

  await db.insert(workspaceTasks).values([
    {
      id: 'tsk_qa_sales_1',
      workspaceId: f.workspaces.alpha,
      title: 'Sales Kickoff Task',
      taskType: 'todo',
      status: 'todo',
      priority: 'medium',
      entityType: 'project',
      entityId: f.projects.sales1,
      assigneeUserId: f.users.salesRep1,
      assigneeName: 'Sales Rep One',
      createdByUserId: f.users.salesRep1,
      estimatedMinutes: 60,
      dueAt: futureDate,
    },
    {
      id: 'tsk_qa_support_1',
      workspaceId: f.workspaces.alpha,
      title: 'Support Confidential Task',
      taskType: 'todo',
      status: 'todo',
      priority: 'high',
      entityType: 'project',
      entityId: f.projects.support1,
      assigneeUserId: f.users.supportMgr,
      assigneeName: 'Support Manager',
      createdByUserId: f.users.supportMgr,
      estimatedMinutes: 90,
      dueAt: futureDate,
    },
  ]);

  // 12. Contracts
  await db.insert(contracts).values([
    {
      id: f.contracts.sales1,
      workspaceId: f.workspaces.alpha,
      number: 'CTR-2026-0101',
      title: 'Sales Master Agreement',
      partyId: f.parties.sales1,
      status: 'active',
      billingCycle: 'monthly',
      totalCents: 120000,
      startDate: now,
      createdByName: 'Sales Rep One',
    },
    {
      id: f.contracts.support1,
      workspaceId: f.workspaces.alpha,
      number: 'CTR-2026-0102',
      title: 'Support Confidential SLA',
      partyId: f.parties.support1,
      status: 'active',
      billingCycle: 'annual',
      totalCents: 950000,
      startDate: now,
      createdByName: 'Support Manager',
    },
    {
      id: f.contracts.beta1,
      workspaceId: f.workspaces.beta,
      number: 'CTR-2026-0201',
      title: 'Beta Exclusive Contract',
      partyId: f.parties.betaOwnerParty,
      status: 'active',
      billingCycle: 'annual',
      totalCents: 750000,
      startDate: now,
      createdByName: 'Beta Owner',
    },
  ]);

  return f;
}
