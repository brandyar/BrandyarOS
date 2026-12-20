import assert from 'node:assert/strict';
import os from 'node:os';
import { after, before, describe, it } from 'node:test';
import {
  buildResolvedAuthContext,
  enforceIsolatedPgliteEnv,
  seedSecurityMatrixFixtures,
  teardownIsolatedTestDb,
  type SecurityTestFixtures,
} from './helpers/pgliteHarness.ts';
import type { AuthContext } from '../src/server/auth.ts';

// Lock ephemeral PGlite env BEFORE any server module is imported
const isolatedDir = enforceIsolatedPgliteEnv();

let fixtures: SecurityTestFixtures;
let authMap: Record<keyof SecurityTestFixtures['users'], AuthContext>;

describe('Phase 1 Security & Data-Access Isolation Suite (Isolated PGlite)', () => {
  before(async () => {
    fixtures = await seedSecurityMatrixFixtures();

    const { alpha, beta } = fixtures.workspaces;
    authMap = {
      owner: await buildResolvedAuthContext(fixtures.users.owner, alpha),
      admin: await buildResolvedAuthContext(fixtures.users.admin, alpha),
      salesMgr: await buildResolvedAuthContext(fixtures.users.salesMgr, alpha),
      salesRep1: await buildResolvedAuthContext(fixtures.users.salesRep1, alpha),
      salesRep2: await buildResolvedAuthContext(fixtures.users.salesRep2, alpha),
      supportMgr: await buildResolvedAuthContext(fixtures.users.supportMgr, alpha),
      customDeptUser: await buildResolvedAuthContext(fixtures.users.customDeptUser, alpha),
      customOwnUser: await buildResolvedAuthContext(fixtures.users.customOwnUser, alpha),
      viewer: await buildResolvedAuthContext(fixtures.users.viewer, alpha),
      betaOwner: await buildResolvedAuthContext(fixtures.users.betaOwner, beta),
      betaTeammate: await buildResolvedAuthContext(fixtures.users.betaTeammate, beta),
    };
  });

  after(async () => {
    await teardownIsolatedTestDb();
  });

  describe('0. Isolated Test Environment Guard', () => {
    it('runs strictly against ephemeral PGlite and never connects to production Postgres', async () => {
      const { getDatabaseDriver } = await import('../src/db/index.ts');
      const { getPgliteDataDir } = await import('../src/server/edition.ts');

      assert.equal(getDatabaseDriver(), 'pglite');
      assert.equal(process.env.DATABASE_URL, '');
      assert.ok(getPgliteDataDir().startsWith(isolatedDir));
      assert.ok(getPgliteDataDir().startsWith(os.tmpdir()));
    });
  });

  describe('1. Permission Matrix Resolution & Governance Reporting (Fix E)', () => {
    it('resolves exact dataScope and department context across Owner, Admin, Dept Manager, Regular Member, Custom HR Roles, and Viewer', () => {
      assert.equal(authMap.owner.dataScope, 'all');
      // Admin must always retain 'all' even when membership.dataScope is stored as 'own'
      assert.equal(authMap.admin.dataScope, 'all');

      assert.equal(authMap.salesMgr.dataScope, 'department');
      assert.equal(authMap.salesMgr.isDepartmentManager, true);
      assert.deepEqual(
        [...authMap.salesMgr.departmentUserIds].sort(),
        [fixtures.users.salesMgr, fixtures.users.salesRep1, fixtures.users.salesRep2].sort(),
      );

      assert.equal(authMap.salesRep1.dataScope, 'department');
      assert.equal(authMap.salesRep1.isDepartmentManager, false);
      assert.equal(authMap.salesRep2.dataScope, 'own');

      assert.equal(authMap.supportMgr.dataScope, 'department');
      assert.equal(authMap.supportMgr.isDepartmentManager, true);
      assert.deepEqual(
        [...authMap.supportMgr.departmentUserIds].sort(),
        [
          fixtures.users.supportMgr,
          fixtures.users.customDeptUser,
          fixtures.users.customOwnUser,
        ].sort(),
      );

      // Custom HR roles override default membership 'all' scope
      assert.equal(authMap.customDeptUser.dataScope, 'department');
      assert.equal(authMap.customOwnUser.dataScope, 'own');
      assert.equal(authMap.viewer.dataScope, 'own');
    });

    it('getWorkspaceGovernance reports effectiveDataScope accurately for all, department, and own (including Custom HR Roles)', async () => {
      const { getWorkspaceGovernance } = await import('../src/server/platformService.ts');
      const gov = await getWorkspaceGovernance(fixtures.workspaces.alpha);

      const byUserId = new Map(gov.members.map((m) => [m.userId, m]));

      assert.equal(byUserId.get(fixtures.users.owner)?.effectiveDataScope, 'all');
      assert.equal(byUserId.get(fixtures.users.admin)?.effectiveDataScope, 'all');
      assert.equal(byUserId.get(fixtures.users.salesMgr)?.effectiveDataScope, 'department');
      assert.equal(byUserId.get(fixtures.users.salesRep1)?.effectiveDataScope, 'department');
      assert.equal(byUserId.get(fixtures.users.salesRep2)?.effectiveDataScope, 'own');
      assert.equal(byUserId.get(fixtures.users.supportMgr)?.effectiveDataScope, 'department');
      // Custom HR role with dataScope: 'department' must report 'department' (not 'all')
      assert.equal(byUserId.get(fixtures.users.customDeptUser)?.effectiveDataScope, 'department');
      assert.equal(byUserId.get(fixtures.users.customOwnUser)?.effectiveDataScope, 'own');
      assert.equal(byUserId.get(fixtures.users.viewer)?.effectiveDataScope, 'own');

      // Governance reporting must match runtime auth resolution for every member
      for (const member of gov.members) {
        const resolved = await buildResolvedAuthContext(
          member.userId,
          fixtures.workspaces.alpha,
        );
        assert.equal(
          member.effectiveDataScope,
          resolved.dataScope,
          `Governance effectiveDataScope mismatch for ${member.email}`,
        );
      }
    });
  });

  describe('2. AI Copilot Data-Scope Isolation (Fix A)', () => {
    it('list_parties enforces all, department, and own scopes with zero cross-department or cross-workspace leaks', async () => {
      const { executeWorkspaceAgentTool } = await import('../src/server/agentService.ts');

      const getPartyIds = async (auth: AuthContext): Promise<string[]> => {
        const res = await executeWorkspaceAgentTool({
          auth,
          toolName: 'list_parties',
          args: { limit: 30 },
        });
        assert.equal(res.ok, true);
        const payload = res.payload as { parties: Array<{ id: string }> };
        return payload.parties.map((p) => p.id).sort();
      };

      const allAlphaParties = [
        fixtures.parties.sales1,
        fixtures.parties.sales2,
        fixtures.parties.support1,
        fixtures.parties.support2,
        fixtures.parties.support3,
        fixtures.parties.owner1,
      ].sort();

      // Owner & Admin see all Alpha parties, never Beta parties
      assert.deepEqual(await getPartyIds(authMap.owner), allAlphaParties);
      assert.deepEqual(await getPartyIds(authMap.admin), allAlphaParties);

      // Sales Manager & Sales Rep 1 (department) see only Sales dept parties
      const salesParties = [fixtures.parties.sales1, fixtures.parties.sales2].sort();
      assert.deepEqual(await getPartyIds(authMap.salesMgr), salesParties);
      assert.deepEqual(await getPartyIds(authMap.salesRep1), salesParties);

      // Sales Rep 2 (own) sees ONLY their own party
      assert.deepEqual(await getPartyIds(authMap.salesRep2), [fixtures.parties.sales2]);

      // Support Manager & Custom Dept Specialist (department) see only Support dept parties
      const supportParties = [
        fixtures.parties.support1,
        fixtures.parties.support2,
        fixtures.parties.support3,
      ].sort();
      assert.deepEqual(await getPartyIds(authMap.supportMgr), supportParties);
      assert.deepEqual(await getPartyIds(authMap.customDeptUser), supportParties);

      // Custom Own Specialist sees ONLY their own party
      assert.deepEqual(await getPartyIds(authMap.customOwnUser), [fixtures.parties.support2]);

      // Viewer with no owned parties sees 0 parties
      assert.deepEqual(await getPartyIds(authMap.viewer), []);
    });

    it('list_deals, list_sales_orders, list_contracts, get_finance_summary, and get_workspace_overview strictly enforce dataScope', async () => {
      const { executeWorkspaceAgentTool } = await import('../src/server/agentService.ts');

      // Deals
      const salesMgrDeals = await executeWorkspaceAgentTool({
        auth: authMap.salesMgr,
        toolName: 'list_deals',
      });
      assert.equal(salesMgrDeals.ok, true);
      assert.deepEqual(
        (salesMgrDeals.payload as { deals: Array<{ id: string }> }).deals
          .map((d) => d.id)
          .sort(),
        [fixtures.deals.sales1, fixtures.deals.sales2].sort(),
      );

      const customOwnDeals = await executeWorkspaceAgentTool({
        auth: authMap.customOwnUser,
        toolName: 'list_deals',
      });
      assert.equal(customOwnDeals.ok, true);
      assert.deepEqual(
        (customOwnDeals.payload as { deals: Array<{ id: string }> }).deals.map((d) => d.id),
        [fixtures.deals.support2],
      );

      // Sales Orders
      const salesMgrOrders = await executeWorkspaceAgentTool({
        auth: authMap.salesMgr,
        toolName: 'list_sales_orders',
      });
      assert.deepEqual(
        (salesMgrOrders.payload as { orders: Array<{ id: string }> }).orders.map((o) => o.id),
        [fixtures.orders.sales1],
      );

      const salesRep2Orders = await executeWorkspaceAgentTool({
        auth: authMap.salesRep2,
        toolName: 'list_sales_orders',
      });
      assert.deepEqual(
        (salesRep2Orders.payload as { orders: Array<{ id: string }> }).orders.map((o) => o.id),
        [],
      );

      // Contracts
      const salesMgrContracts = await executeWorkspaceAgentTool({
        auth: authMap.salesMgr,
        toolName: 'list_contracts',
      });
      assert.deepEqual(
        (salesMgrContracts.payload as { contracts: Array<{ id: string }> }).contracts.map(
          (c) => c.id,
        ),
        [fixtures.contracts.sales1],
      );

      const customDeptContracts = await executeWorkspaceAgentTool({
        auth: authMap.customDeptUser,
        toolName: 'list_contracts',
      });
      assert.deepEqual(
        (customDeptContracts.payload as { contracts: Array<{ id: string }> }).contracts.map(
          (c) => c.id,
        ),
        [fixtures.contracts.support1],
      );

      // Finance Summary
      const salesMgrFinance = await executeWorkspaceAgentTool({
        auth: authMap.salesMgr,
        toolName: 'get_finance_summary',
      });
      const finPayload = salesMgrFinance.payload as {
        unpaidInvoices: Array<{ id: string }>;
        openQuotesCount: number;
        totalInvoiced: number;
      };
      assert.deepEqual(
        finPayload.unpaidInvoices.map((i) => i.id),
        [fixtures.invoices.sales1],
      );
      assert.equal(finPayload.openQuotesCount, 1);
      assert.equal(finPayload.totalInvoiced, 1100);

      // Workspace Overview counts must NOT reveal other department totals
      const salesMgrOverview = await executeWorkspaceAgentTool({
        auth: authMap.salesMgr,
        toolName: 'get_workspace_overview',
      });
      const ov = salesMgrOverview.payload as {
        crm: { totalParties: number; openDealsCount: number };
        finance: { totalInvoices: number };
        projects: { activeProjects: number; openTasks: number };
      };
      assert.equal(ov.crm.totalParties, 2);
      assert.equal(ov.crm.openDealsCount, 2);
      assert.equal(ov.finance.totalInvoices, 1);
      assert.equal(ov.projects.activeProjects, 1);
      assert.equal(ov.projects.openTasks, 1);

      // Owner overview sees all Alpha records (6 parties, 4 deals, 2 invoices, 2 projects)
      const ownerOverview = await executeWorkspaceAgentTool({
        auth: authMap.owner,
        toolName: 'get_workspace_overview',
      });
      const ownerOv = ownerOverview.payload as typeof ov;
      assert.equal(ownerOv.crm.totalParties, 6);
      assert.equal(ownerOv.crm.openDealsCount, 4);
      assert.equal(ownerOv.finance.totalInvoices, 2);
      assert.equal(ownerOv.projects.activeProjects, 2);
    });

    it('list_projects_and_tasks and search_workspace block ID guessing and cross-department/workspace search leaks', async () => {
      const { executeWorkspaceAgentTool } = await import('../src/server/agentService.ts');

      // Guessing Support project ID from Sales department must leak zero tasks
      const guessedDeptProject = await executeWorkspaceAgentTool({
        auth: authMap.salesMgr,
        toolName: 'list_projects_and_tasks',
        args: { projectId: fixtures.projects.support1 },
      });
      assert.equal(guessedDeptProject.ok, true);
      const prjPayload = guessedDeptProject.payload as {
        projects: Array<{ id: string }>;
        tasks: Array<{ id: string }>;
      };
      assert.deepEqual(
        prjPayload.projects.map((p) => p.id),
        [fixtures.projects.sales1],
      );
      assert.deepEqual(prjPayload.tasks, []);

      // Guessing Beta workspace project ID as Alpha Owner leaks zero tasks
      const guessedBetaProject = await executeWorkspaceAgentTool({
        auth: authMap.owner,
        toolName: 'list_projects_and_tasks',
        args: { projectId: fixtures.projects.beta1 },
      });
      assert.equal(guessedBetaProject.ok, true);
      assert.deepEqual(
        (guessedBetaProject.payload as { tasks: Array<{ id: string }> }).tasks,
        [],
      );

      // search_workspace must pass full dataScope context (not leak Support or Beta records)
      const salesSearchSecret = await executeWorkspaceAgentTool({
        auth: authMap.salesMgr,
        toolName: 'search_workspace',
        args: { query: 'Secret' },
      });
      assert.equal(salesSearchSecret.ok, true);
      assert.equal(
        (salesSearchSecret.payload as { count: number }).count,
        0,
      );

      // Support Manager CAN find Support Secret records in their own department
      const supportSearchSecret = await executeWorkspaceAgentTool({
        auth: authMap.supportMgr,
        toolName: 'search_workspace',
        args: { query: 'Secret' },
      });
      assert.equal(supportSearchSecret.ok, true);
      assert.ok(
        (supportSearchSecret.payload as { count: number }).count >= 1,
      );
      const supportIds = (
        supportSearchSecret.payload as { results: Array<{ id: string }> }
      ).results.map((r) => r.id);
      assert.ok(!supportIds.includes(fixtures.parties.betaOwnerParty));
      assert.ok(!supportIds.includes(fixtures.deals.beta1));
    });

    it('Copilot write tools block unauthorized cross-department/cross-workspace mutations and preserve ownerUserId for authorized writes', async () => {
      const { executeWorkspaceAgentTool } = await import('../src/server/agentService.ts');

      // Unauthorized: Sales Manager cannot create sales order for Support or Beta customer
      const unauthOrderDept = await executeWorkspaceAgentTool({
        auth: authMap.salesMgr,
        toolName: 'create_sales_order',
        args: {
          partyId: fixtures.parties.support1,
          lines: [{ itemId: fixtures.catalog.alphaService, quantity: 1 }],
        },
      });
      assert.equal(unauthOrderDept.ok, false);
      assert.match(String((unauthOrderDept.payload as { error: string }).error), /Access denied/i);

      const unauthOrderWorkspace = await executeWorkspaceAgentTool({
        auth: authMap.salesMgr,
        toolName: 'create_sales_order',
        args: {
          partyId: fixtures.parties.betaOwnerParty,
          lines: [{ itemId: fixtures.catalog.alphaService, quantity: 1 }],
        },
      });
      assert.equal(unauthOrderWorkspace.ok, false);

      // Unauthorized: Sales Manager cannot create quote, deal, note, or project task on Support records
      const unauthQuote = await executeWorkspaceAgentTool({
        auth: authMap.salesMgr,
        toolName: 'create_quote',
        args: {
          partyId: fixtures.parties.support1,
          lines: [{ description: 'Probe', quantity: 1, unitPriceInWorkspaceCurrency: 100 }],
        },
      });
      assert.equal(unauthQuote.ok, false);

      const unauthDeal = await executeWorkspaceAgentTool({
        auth: authMap.salesMgr,
        toolName: 'create_deal',
        args: {
          partyId: fixtures.parties.support1,
          titleEn: 'Unauthorized Cross-Dept Deal',
          valueInWorkspaceCurrency: 500,
        },
      });
      assert.equal(unauthDeal.ok, false);

      const unauthTask = await executeWorkspaceAgentTool({
        auth: authMap.salesMgr,
        toolName: 'create_project_task',
        args: {
          projectId: fixtures.projects.support1,
          titleEn: 'Unauthorized Task Injection',
        },
      });
      assert.equal(unauthTask.ok, false);
      assert.match(String((unauthTask.payload as { error: string }).error), /Access denied/i);

      // Viewer cannot call write tools at all
      const viewerCreate = await executeWorkspaceAgentTool({
        auth: authMap.viewer,
        toolName: 'create_party',
        args: { nameEn: 'Viewer Should Fail' },
      });
      assert.equal(viewerCreate.ok, false);
      assert.match(String((viewerCreate.payload as { error: string }).error), /Access denied/i);

      // Authorized: Own-scoped Sales Rep 2 creates a party via Copilot and owns it
      const createdPartyRes = await executeWorkspaceAgentTool({
        auth: authMap.salesRep2,
        toolName: 'create_party',
        args: { nameEn: 'Copilot Owned Lead', email: 'copilot-lead@alpha.test' },
      });
      assert.equal(createdPartyRes.ok, true);
      const createdPartyId = (
        createdPartyRes.payload as { created: { id: string } | null }
      ).created?.id;
      assert.ok(createdPartyId);

      // Sales Rep 2 immediately sees their newly created party; Support Manager does NOT
      const rep2Parties = await executeWorkspaceAgentTool({
        auth: authMap.salesRep2,
        toolName: 'list_parties',
        args: { limit: 30 },
      });
      assert.ok(
        (rep2Parties.payload as { parties: Array<{ id: string }> }).parties.some(
          (p) => p.id === createdPartyId,
        ),
      );
      const supParties = await executeWorkspaceAgentTool({
        auth: authMap.supportMgr,
        toolName: 'list_parties',
        args: { limit: 30 },
      });
      assert.ok(
        !(supParties.payload as { parties: Array<{ id: string }> }).parties.some(
          (p) => p.id === createdPartyId,
        ),
      );

      // Authorized: Sales Manager can create an order & project task for in-department Sales records
      const authOrder = await executeWorkspaceAgentTool({
        auth: authMap.salesMgr,
        toolName: 'create_sales_order',
        args: {
          partyId: fixtures.parties.sales1,
          lines: [{ itemId: fixtures.catalog.alphaService, quantity: 1 }],
        },
      });
      assert.equal(authOrder.ok, true);

      const authTask = await executeWorkspaceAgentTool({
        auth: authMap.salesMgr,
        toolName: 'create_project_task',
        args: {
          projectId: fixtures.projects.sales1,
          titleEn: 'Authorized Sales Follow-Up Task',
        },
      });
      assert.equal(authTask.ok, true);
    });
  });

  describe('3. CRM Duplicate Party Detection & Merge Isolation (Fix B)', () => {
    it('findDuplicateParties strictly isolates department and own scopes without leaking cross-department matches', async () => {
      const { findDuplicateParties } = await import('../src/server/crmPipelineService.ts');

      // Owner & Admin see both duplicate groups across Alpha (3 parties in shared-dup, 2 in support-dup)
      const ownerGroups = await findDuplicateParties(fixtures.workspaces.alpha, authMap.owner);
      const ownerShared = ownerGroups.find((g) => g.matchValue === 'shared-dup@example.com');
      const ownerSupport = ownerGroups.find((g) => g.matchValue === 'support-dup@example.com');
      assert.ok(ownerShared);
      assert.deepEqual(
        ownerShared.parties.map((p) => p.id).sort(),
        [fixtures.parties.sales1, fixtures.parties.sales2, fixtures.parties.support1].sort(),
      );
      assert.ok(ownerSupport);
      assert.deepEqual(
        ownerSupport.parties.map((p) => p.id).sort(),
        [fixtures.parties.support2, fixtures.parties.support3].sort(),
      );

      // Sales Manager & Sales Rep 1 (department) MUST see ONLY [sales1, sales2] — NEVER support1 or support-dup!
      for (const salesAuth of [authMap.salesMgr, authMap.salesRep1]) {
        const salesGroups = await findDuplicateParties(fixtures.workspaces.alpha, salesAuth);
        assert.equal(salesGroups.length, 1);
        assert.equal(salesGroups[0].matchValue, 'shared-dup@example.com');
        assert.deepEqual(
          salesGroups[0].parties.map((p) => p.id).sort(),
          [fixtures.parties.sales1, fixtures.parties.sales2].sort(),
        );
      }

      // Support Manager & Custom Dept Specialist (department) MUST see ONLY [support2, support3] — NEVER sales1/sales2!
      for (const supAuth of [authMap.supportMgr, authMap.customDeptUser]) {
        const supGroups = await findDuplicateParties(fixtures.workspaces.alpha, supAuth);
        assert.equal(supGroups.length, 1);
        assert.equal(supGroups[0].matchValue, 'support-dup@example.com');
        assert.deepEqual(
          supGroups[0].parties.map((p) => p.id).sort(),
          [fixtures.parties.support2, fixtures.parties.support3].sort(),
        );
      }

      // Own-scoped users see ZERO duplicate groups (no single user owns 2 matching parties)
      assert.deepEqual(
        await findDuplicateParties(fixtures.workspaces.alpha, authMap.salesRep2),
        [],
      );
      assert.deepEqual(
        await findDuplicateParties(fixtures.workspaces.alpha, authMap.customOwnUser),
        [],
      );
    });

    it('mergeDuplicateParties blocks cross-department and cross-workspace merge attempts', async () => {
      const { mergeDuplicateParties } = await import('../src/server/crmPipelineService.ts');

      await assert.rejects(
        () =>
          mergeDuplicateParties(
            authMap.salesMgr,
            fixtures.parties.sales1,
            fixtures.parties.support1,
            null,
          ),
        /Access denied/i,
      );

      await assert.rejects(
        () =>
          mergeDuplicateParties(
            authMap.salesMgr,
            fixtures.parties.sales1,
            fixtures.parties.betaOwnerParty,
            null,
          ),
        /Access denied/i,
      );
    });
  });

  describe('4. Finance Quote, Invoice & Recurring Schedule Party-Access Validation (Fix C)', () => {
    it('createQuoteRecord and createManualInvoiceTransactional block out-of-scope and cross-workspace party IDs while allowing authorized access', async () => {
      const { createManualInvoiceTransactional, createQuoteRecord } = await import(
        '../src/server/financeService.ts'
      );

      const sampleLines = [{ description: 'Advisory Fee', quantity: 1, unitPriceUsd: 100 }];

      // Sales Manager (department): allowed for sales1, blocked for support1 and betaOwnerParty
      const okQuote = await createQuoteRecord(
        authMap.salesMgr,
        { partyId: fixtures.parties.sales1, lines: sampleLines },
        null,
      );
      assert.ok(okQuote.quotes.length >= 1);

      await assert.rejects(
        () =>
          createQuoteRecord(
            authMap.salesMgr,
            { partyId: fixtures.parties.support1, lines: sampleLines },
            null,
          ),
        /Access denied/i,
      );

      await assert.rejects(
        () =>
          createQuoteRecord(
            authMap.salesMgr,
            { partyId: fixtures.parties.betaOwnerParty, lines: sampleLines },
            null,
          ),
        /Access denied/i,
      );

      // Own-scoped Sales Rep 2: allowed for own sales2, blocked for same-department teammate sales1
      const okOwnInv = await createManualInvoiceTransactional(
        authMap.salesRep2,
        { partyId: fixtures.parties.sales2, lines: sampleLines },
        null,
      );
      assert.ok(okOwnInv.state.invoices.length >= 1);

      await assert.rejects(
        () =>
          createManualInvoiceTransactional(
            authMap.salesRep2,
            { partyId: fixtures.parties.sales1, lines: sampleLines },
            null,
          ),
        /Access denied/i,
      );

      // Custom HR role (department & own)
      const okCustomDeptInv = await createManualInvoiceTransactional(
        authMap.customDeptUser,
        { partyId: fixtures.parties.support1, lines: sampleLines },
        null,
      );
      assert.ok(okCustomDeptInv.state.invoices.length >= 1);

      await assert.rejects(
        () =>
          createManualInvoiceTransactional(
            authMap.customDeptUser,
            { partyId: fixtures.parties.sales1, lines: sampleLines },
            null,
          ),
        /Access denied/i,
      );

      await assert.rejects(
        () =>
          createManualInvoiceTransactional(
            authMap.customOwnUser,
            { partyId: fixtures.parties.support1, lines: sampleLines },
            null,
          ),
        /Access denied/i,
      );

      // Owner cannot forge an invoice against another workspace's party ID
      await assert.rejects(
        () =>
          createManualInvoiceTransactional(
            authMap.owner,
            { partyId: fixtures.parties.betaOwnerParty, lines: sampleLines },
            null,
          ),
        /Party not found/i,
      );
    });

    it('recurring invoice create/update/delete/run-now/run-due strictly enforce party visibility scope', async () => {
      const {
        createRecurringInvoiceRecord,
        deleteRecurringInvoiceRecord,
        runDueRecurringInvoicesTransactional,
        runRecurringInvoiceNowTransactional,
        updateRecurringInvoiceStatusRecord,
      } = await import('../src/server/financeService.ts');

      const sampleLines = [{ description: 'Monthly SLA', quantity: 1, unitPriceUsd: 200 }];
      const pastDueIso = new Date(Date.now() - 86400_000).toISOString();

      // Sales Manager cannot create a recurring schedule for Support party
      await assert.rejects(
        () =>
          createRecurringInvoiceRecord(
            authMap.salesMgr,
            {
              title: 'Cross-Dept Unauthorized Recurring',
              partyId: fixtures.parties.support1,
              frequency: 'monthly',
              lines: sampleLines,
              nextRunDate: pastDueIso,
            },
            null,
          ),
        /Access denied/i,
      );

      // Support Manager creates a valid recurring schedule for their own department party
      const createdState = await createRecurringInvoiceRecord(
        authMap.supportMgr,
        {
          title: 'Support Authorized SLA',
          partyId: fixtures.parties.support1,
          frequency: 'monthly',
          lines: sampleLines,
          nextRunDate: pastDueIso,
        },
        null,
      );
      const schedule = createdState.recurringInvoices.find(
        (r) => r.title === 'Support Authorized SLA',
      );
      assert.ok(schedule);

      // Sales Manager attempting to mutate, run, or delete Support's schedule by guessing its ID MUST fail
      await assert.rejects(
        () =>
          updateRecurringInvoiceStatusRecord(
            authMap.salesMgr,
            schedule.id,
            'paused',
            null,
          ),
        /Access denied/i,
      );
      await assert.rejects(
        () => runRecurringInvoiceNowTransactional(authMap.salesMgr, schedule.id, null),
        /Access denied/i,
      );
      await assert.rejects(
        () => deleteRecurringInvoiceRecord(authMap.salesMgr, schedule.id, null),
        /Access denied/i,
      );

      // Sales Manager running due recurring schedules must NOT execute Support's due schedule
      await assert.rejects(
        () => runDueRecurringInvoicesTransactional(authMap.salesMgr, null),
        /No recurring invoice schedules are currently due/i,
      );

      // Support Manager CAN run and clean up their own department's schedule, and generated invoice carries ownerUserId
      const runRes = await runRecurringInvoiceNowTransactional(
        authMap.supportMgr,
        schedule.id,
        null,
      );
      const generatedInv = runRes.state.invoices.find(
        (inv) => inv.partyId === fixtures.parties.support1 && inv.id !== fixtures.invoices.support1,
      );
      assert.ok(generatedInv);
      assert.equal(generatedInv.ownerUserId, fixtures.users.supportMgr);

      await deleteRecurringInvoiceRecord(authMap.supportMgr, schedule.id, null);
    });
  });

  describe('5. Workspace Switching & Invitation Acceptance Department Context (Fix D)', () => {
    it('switchUserActiveWorkspace resolves and preserves departmentUserIds during state redaction and rejects unauthorized workspaces', async () => {
      const { createSession } = await import('../src/server/auth.ts');
      const { switchUserActiveWorkspace } = await import('../src/server/platformService.ts');

      const sessionToken = await createSession(
        fixtures.users.salesMgr,
        fixtures.workspaces.alpha,
      );
      const salesMgrWithLiveToken: AuthContext = {
        ...authMap.salesMgr,
        rawToken: sessionToken,
      };

      // Switch Sales Manager from Alpha to Beta (where they are in dept_beta_ops with betaTeammate)
      const switched = await switchUserActiveWorkspace(
        salesMgrWithLiveToken,
        fixtures.workspaces.beta,
        null,
      );

      assert.equal(switched.user.dataScope, 'department');
      assert.equal(switched.user.departmentId, fixtures.departments.betaOps);
      assert.deepEqual(
        [...switched.user.departmentUserIds].sort(),
        [fixtures.users.salesMgr, fixtures.users.betaTeammate].sort(),
      );

      // Redacted state MUST preserve teammate's Beta party and strictly hide Beta Owner's party
      const visiblePartyIds = switched.state.parties.map((p) => p.id).sort();
      assert.deepEqual(
        visiblePartyIds,
        [fixtures.parties.betaOpsSalesMgrParty, fixtures.parties.betaOpsTeammateParty].sort(),
      );
      assert.ok(!visiblePartyIds.includes(fixtures.parties.betaOwnerParty));

      // Regular Alpha user without Beta membership cannot switch to Beta
      const rep2Token = await createSession(
        fixtures.users.salesRep2,
        fixtures.workspaces.alpha,
      );
      await assert.rejects(
        () =>
          switchUserActiveWorkspace(
            { ...authMap.salesRep2, rawToken: rep2Token },
            fixtures.workspaces.beta,
            null,
          ),
        /do not have active access|not an active member/i,
      );
    });

    it('acceptInviteToken resolves and preserves departmentUserIds for newly invited department-scoped members', async () => {
      const { acceptInviteToken, createWorkspaceInvitation } = await import(
        '../src/server/platformService.ts'
      );

      const inviteRes = await createWorkspaceInvitation(
        authMap.owner,
        {
          email: 'new.sales.hire@alpha.test',
          role: 'member',
          dataScope: 'department',
          createEmployee: true,
          employeeName: 'New Sales Hire',
          departmentId: fixtures.departments.sales,
        },
        null,
        'http://localhost:3000',
      );
      assert.ok(inviteRes.inviteToken, 'Invitation should return raw invite token');

      const accepted = await acceptInviteToken({
        token: inviteRes.inviteToken,
        fullName: 'New Sales Hire',
        password: 'NewHirePassword!2026',
        userAgent: 'QA-Test-Runner/1.0',
        ipAddress: '127.0.0.1',
        deviceId: 'dev_qa_invite',
      });

      assert.equal(accepted.user.dataScope, 'department');
      assert.equal(accepted.user.departmentId, fixtures.departments.sales);
      assert.ok(accepted.user.departmentUserIds.includes(accepted.user.id));
      assert.ok(accepted.user.departmentUserIds.includes(fixtures.users.salesMgr));
      assert.ok(accepted.user.departmentUserIds.includes(fixtures.users.salesRep1));
      assert.ok(accepted.user.departmentUserIds.includes(fixtures.users.salesRep2));
      assert.ok(!accepted.user.departmentUserIds.includes(fixtures.users.supportMgr));

      // Initial redacted state immediately includes Sales dept parties and excludes Support & Owner parties
      const visiblePartyIds = accepted.state.parties.map((p) => p.id);
      assert.ok(visiblePartyIds.includes(fixtures.parties.sales1));
      assert.ok(visiblePartyIds.includes(fixtures.parties.sales2));
      assert.ok(!visiblePartyIds.includes(fixtures.parties.support1));
      assert.ok(!visiblePartyIds.includes(fixtures.parties.support2));
      assert.ok(!visiblePartyIds.includes(fixtures.parties.support3));
      assert.ok(!visiblePartyIds.includes(fixtures.parties.owner1));
      assert.ok(!visiblePartyIds.includes(fixtures.parties.betaOwnerParty));
    });
  });
});
