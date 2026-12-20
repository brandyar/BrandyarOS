/**
 * Phase 2 Security & Access-Control Regression Suite
 *
 * Covers the remaining server modules audited in Phase 2 of docs/QA_TESTING_ROADMAP.md:
 *  1. Workspace Tasks (tasksService.ts)
 *  2. Projects, Subtasks, Time Tracking & Comments (projectsService.ts)
 *  3. Contracts & Milestones (contractsService.ts)
 *  4. Treasury, Checks & E-Invoicing / Tax Compliance (treasuryService.ts)
 *  5. Files, Paginated File Query & Media Storage (filesService.ts, recordsQueryService.ts, mediaService.ts)
 *  6. Procurement Cross-Workspace Isolation (procurementService.ts)
 *  7. API Keys & MCP Server Access Controls (apiKeyService.ts, mcpService.ts)
 *
 * Strictly isolated: runs ONLY against an ephemeral PGlite database + temporary
 * STORAGE_LOCAL_DIR inside os.tmpdir() and NEVER touches production PostgreSQL
 * or repository storage directories.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, before, describe, it } from 'node:test';
import type { AuthContext } from '../src/server/auth.ts';
import {
  buildResolvedAuthContext,
  enforceIsolatedPgliteEnv,
  seedSecurityMatrixFixtures,
  teardownIsolatedTestDb,
  type SecurityTestFixtures,
} from './helpers/pgliteHarness.ts';

// Enforce isolated PGlite + temp STORAGE_LOCAL_DIR BEFORE importing any server module
const tempRoot = enforceIsolatedPgliteEnv();

// Minimal valid 1x1 PNG (67 bytes) for media upload & magic-byte checks
const VALID_1X1_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

describe('Phase 2: Server Modules Access Controls & Cross-Tenant Isolation (Isolated PGlite)', () => {
  let fixtures: SecurityTestFixtures;
  let ownerAuth: AuthContext;
  let adminAuth: AuthContext;
  let salesMgrAuth: AuthContext;
  let salesRep1Auth: AuthContext;
  let salesRep2Auth: AuthContext;
  let supportMgrAuth: AuthContext;
  let customDeptAuth: AuthContext;
  let customOwnAuth: AuthContext;
  let betaOwnerAuth: AuthContext;

  before(async () => {
    fixtures = await seedSecurityMatrixFixtures();
    [
      ownerAuth,
      adminAuth,
      salesMgrAuth,
      salesRep1Auth,
      salesRep2Auth,
      supportMgrAuth,
      customDeptAuth,
      customOwnAuth,
      betaOwnerAuth,
    ] = await Promise.all([
      buildResolvedAuthContext(fixtures.users.owner, fixtures.workspaces.alpha),
      buildResolvedAuthContext(fixtures.users.admin, fixtures.workspaces.alpha),
      buildResolvedAuthContext(fixtures.users.salesMgr, fixtures.workspaces.alpha),
      buildResolvedAuthContext(fixtures.users.salesRep1, fixtures.workspaces.alpha),
      buildResolvedAuthContext(fixtures.users.salesRep2, fixtures.workspaces.alpha),
      buildResolvedAuthContext(fixtures.users.supportMgr, fixtures.workspaces.alpha),
      buildResolvedAuthContext(fixtures.users.customDeptUser, fixtures.workspaces.alpha),
      buildResolvedAuthContext(fixtures.users.customOwnUser, fixtures.workspaces.alpha),
      buildResolvedAuthContext(fixtures.users.betaOwner, fixtures.workspaces.beta),
    ]);

    assert.ok(
      process.env.STORAGE_LOCAL_DIR?.startsWith(tempRoot),
      'SAFETY ABORT: STORAGE_LOCAL_DIR must remain inside ephemeral temp directory.',
    );
  });

  after(async () => {
    await teardownIsolatedTestDb();
  });

  // =========================================================================
  // 1. Workspace Tasks (tasksService.ts)
  // =========================================================================
  describe('1. Workspace Tasks — Entity Linking & Creator/Assignee Access', () => {
    it('blocks linking a task to an out-of-scope project, party, deal, invoice, contract, or order', async () => {
      const { createWorkspaceTaskRecord } = await import('../src/server/tasksService.ts');

      // Sales Rep 1 (sales department) tries to link to Support department entities
      await assert.rejects(
        () =>
          createWorkspaceTaskRecord(salesRep1Auth, {
            title: 'Sneaky Support Project Task',
            entityType: 'project',
            entityId: fixtures.projects.support1,
          }),
        /access denied|not found/i,
      );

      await assert.rejects(
        () =>
          createWorkspaceTaskRecord(salesRep1Auth, {
            title: 'Sneaky Beta Project Task',
            entityType: 'project',
            entityId: fixtures.projects.beta1,
          }),
        /not found|access denied/i,
      );

      await assert.rejects(
        () =>
          createWorkspaceTaskRecord(salesRep1Auth, {
            title: 'Sneaky Support Party Task',
            entityType: 'party',
            entityId: fixtures.parties.support1,
          }),
        /access denied|not found/i,
      );

      await assert.rejects(
        () =>
          createWorkspaceTaskRecord(salesRep1Auth, {
            title: 'Sneaky Support Contract Task',
            entityType: 'contract',
            entityId: fixtures.contracts.support1,
          }),
        /access denied|not found/i,
      );

      // Own-scope Sales Rep 2 cannot link to Sales Rep 1's project
      await assert.rejects(
        () =>
          createWorkspaceTaskRecord(salesRep2Auth, {
            title: 'Own-Scope Cross-Rep Project Link',
            entityType: 'project',
            entityId: fixtures.projects.sales1,
          }),
        /access denied|not found/i,
      );

      // Cross-department assignment is rejected
      await assert.rejects(
        () =>
          createWorkspaceTaskRecord(salesRep1Auth, {
            title: 'Cross-Department Assignment Attempt',
            assigneeUserId: fixtures.users.supportMgr,
          }),
        /own department|outside your data visibility scope/i,
      );
    });

    it('preserves creator visibility/edit/delete for delegated tasks while blocking non-creator delete and cross-dept mutation', async () => {
      const {
        createWorkspaceTaskRecord,
        updateWorkspaceTaskRecord,
        completeWorkspaceTaskRecord,
        deleteWorkspaceTaskRecord,
      } = await import('../src/server/tasksService.ts');

      // Sales Rep 1 creates a task linked to authorized Sales project & assigns to Sales Rep 2 (same department)
      const createdState = await createWorkspaceTaskRecord(salesRep1Auth, {
        title: 'Follow up on Sales Onboarding',
        description: 'Review milestones and kickoff deck',
        taskType: 'call',
        priority: 'high',
        entityType: 'project',
        entityId: fixtures.projects.sales1,
        assigneeUserId: fixtures.users.salesRep2,
        dueAt: new Date(Date.now() + 86400_000).toISOString(),
      });

      const createdTask = createdState.workspaceTasks?.find(
        (t) => t.title === 'Follow up on Sales Onboarding',
      );
      assert.ok(createdTask, 'Creator must see delegated task in returned state');
      assert.equal(createdTask.assigneeUserId, fixtures.users.salesRep2);
      assert.equal(createdTask.createdByUserId, fixtures.users.salesRep1);

      // Support Manager (different department) cannot update, complete, or delete Sales task
      await assert.rejects(
        () =>
          updateWorkspaceTaskRecord(supportMgrAuth, createdTask.id, {
            title: 'Hijacked Title',
          }),
        /access denied/i,
      );
      await assert.rejects(
        () =>
          completeWorkspaceTaskRecord(supportMgrAuth, createdTask.id, {
            outcomeNote: 'Unauthorized close',
          }),
        /access denied/i,
      );
      await assert.rejects(
        () => deleteWorkspaceTaskRecord(supportMgrAuth, createdTask.id),
        /access denied|creator/i,
      );

      // Non-creator assignee (Sales Rep 2, member) can update/complete, but CANNOT delete
      await assert.rejects(
        () => deleteWorkspaceTaskRecord(salesRep2Auth, createdTask.id),
        /only the task creator|manager|admin/i,
      );

      const completedState = await completeWorkspaceTaskRecord(salesRep2Auth, createdTask.id, {
        outcomeNote: 'Client confirmed onboarding date',
        nextFollowUpDueAt: new Date(Date.now() + 3 * 86400_000).toISOString(),
        nextFollowUpTitle: 'Send kickoff recap',
      });
      const doneTask = completedState.workspaceTasks?.find((t) => t.id === createdTask.id);
      assert.equal(doneTask?.status, 'done');

      // Creator (Sales Rep 1) CAN delete the task they created
      const afterDelete = await deleteWorkspaceTaskRecord(salesRep1Auth, createdTask.id);
      assert.ok(
        !(afterDelete.workspaceTasks ?? []).some((t) => t.id === createdTask.id),
        'Creator should be able to delete task',
      );
    });
  });

  // =========================================================================
  // 2. Projects, Subtasks, Time Tracking & Comments (projectsService.ts)
  // =========================================================================
  describe('2. Projects — Party Scope, Subtasks, Time Entries & Comments', () => {
    it('blocks cross-department and cross-workspace mutations across projects, tasks, subtasks, time entries, billing, and comments', async () => {
      const {
        createProjectRecord,
        createProjectTaskRecord,
        updateProjectTaskRecord,
        deleteProjectTaskRecord,
        createSubtaskRecord,
        toggleSubtaskRecord,
        deleteSubtaskRecord,
        startTimeEntryRecord,
        stopTimeEntryRecord,
        createManualTimeEntryRecord,
        deleteTimeEntryRecord,
        generateInvoiceFromBillableTime,
        createTaskCommentRecord,
        deleteTaskCommentRecord,
      } = await import('../src/server/projectsService.ts');

      // 1) Cannot create a project for an out-of-scope or cross-workspace party
      await assert.rejects(
        () =>
          createProjectRecord(
            salesRep1Auth,
            {
              partyId: fixtures.parties.support1,
              titleFa: 'پروژه غیرمجاز',
              titleEn: 'Unauthorized Support Project',
              hourlyRateUsd: 100,
            },
            null,
          ),
        /access denied/i,
      );
      await assert.rejects(
        () =>
          createProjectRecord(
            ownerAuth,
            {
              partyId: fixtures.parties.betaOwnerParty,
              titleFa: 'پروژه بتا',
              titleEn: 'Cross-Tenant Project',
              hourlyRateUsd: 100,
            },
            null,
          ),
        /not found/i,
      );

      // 2) Sales Rep 1 cannot create/update/delete tasks or subtasks on Support project
      await assert.rejects(
        () =>
          createProjectTaskRecord(
            salesRep1Auth,
            fixtures.projects.support1,
            { titleFa: 'تسک', titleEn: 'Unauthorized Task' },
            null,
          ),
        /access denied/i,
      );
      await assert.rejects(
        () =>
          updateProjectTaskRecord(
            salesRep1Auth,
            fixtures.projects.support1,
            'tsk_qa_support_1',
            { status: 'done' },
          ),
        /access denied/i,
      );
      await assert.rejects(
        () =>
          deleteProjectTaskRecord(
            salesRep1Auth,
            fixtures.projects.support1,
            'tsk_qa_support_1',
          ),
        /access denied/i,
      );

      // Seed a subtask, time entry, and comment on Support project by Support Manager
      const subState = await createSubtaskRecord(
        supportMgrAuth,
        fixtures.projects.support1,
        'tsk_qa_support_1',
        'Support Internal Subtask',
      );
      const supportSubtask = subState.projects
        .find((p) => p.id === fixtures.projects.support1)
        ?.tasks.find((t) => t.id === 'tsk_qa_support_1')
        ?.subtasks?.find((s) => s.title === 'Support Internal Subtask');
      assert.ok(supportSubtask, 'Support Manager should create subtask on own project');

      // Sales Rep 1 cannot toggle or delete Support's subtask
      await assert.rejects(
        () => toggleSubtaskRecord(salesRep1Auth, supportSubtask.id, true),
        /access denied/i,
      );
      await assert.rejects(
        () => deleteSubtaskRecord(salesRep1Auth, supportSubtask.id),
        /access denied/i,
      );

      // Time tracking: Sales Rep 1 cannot log, start, or invoice time on Support project
      await assert.rejects(
        () =>
          startTimeEntryRecord(salesRep1Auth, {
            projectId: fixtures.projects.support1,
            description: 'Unauthorized timer',
          }),
        /access denied/i,
      );
      await assert.rejects(
        () =>
          createManualTimeEntryRecord(salesRep1Auth, {
            projectId: fixtures.projects.support1,
            description: 'Unauthorized manual log',
            durationMinutes: 60,
          }),
        /access denied/i,
      );

      const startedSupport = await startTimeEntryRecord(supportMgrAuth, {
        projectId: fixtures.projects.support1,
        description: 'Support incident triage',
      });
      const supportTimer = startedSupport.timeEntries.find(
        (te) => te.projectId === fixtures.projects.support1 && te.description === 'Support incident triage',
      );
      assert.ok(supportTimer);

      // Sales Rep 1 cannot stop or delete Support Manager's timer
      await assert.rejects(
        () => stopTimeEntryRecord(salesRep1Auth, supportTimer.id),
        /access denied/i,
      );
      await assert.rejects(
        () => deleteTimeEntryRecord(salesRep1Auth, supportTimer.id),
        /access denied/i,
      );
      await stopTimeEntryRecord(supportMgrAuth, supportTimer.id);

      // Own-scope Sales Rep 2 cannot delete Sales Rep 1's manual time entry on Sales project
      const salesTimeState = await createManualTimeEntryRecord(salesRep1Auth, {
        projectId: fixtures.projects.sales1,
        description: 'Sales discovery workshop',
        durationMinutes: 120,
        billable: true,
      });
      const salesTimeEntry = salesTimeState.timeEntries.find(
        (te) => te.description === 'Sales discovery workshop',
      );
      assert.ok(salesTimeEntry);

      await assert.rejects(
        () => deleteTimeEntryRecord(salesRep2Auth, salesTimeEntry.id),
        /access denied/i,
      );

      // Billable time -> Invoice generation:
      // Support Manager cannot bill Sales project
      await assert.rejects(
        () =>
          generateInvoiceFromBillableTime(
            supportMgrAuth,
            fixtures.projects.sales1,
            [salesTimeEntry.id],
            null,
          ),
        /access denied/i,
      );

      // Authorized Sales Rep 1 generates invoice and ownerUserId propagates from party
      const billed = await generateInvoiceFromBillableTime(
        salesRep1Auth,
        fixtures.projects.sales1,
        [salesTimeEntry.id],
        null,
      );
      assert.ok(billed.cascade, 'Billable invoice generation must succeed for authorized user');
      const { db } = await import('../src/db/index.ts');
      const { invoices } = await import('../src/db/schema.ts');
      const { eq } = await import('drizzle-orm');
      const allSalesInvs = await db
        .select({ id: invoices.id, ownerUserId: invoices.ownerUserId, totalCents: invoices.totalCents })
        .from(invoices)
        .where(eq(invoices.partyId, fixtures.parties.sales1));
      const timeInv = allSalesInvs.find((inv) => inv.id !== fixtures.invoices.sales1);
      assert.ok(timeInv, 'Generated time invoice must exist in DB');
      assert.equal(
        timeInv.ownerUserId,
        fixtures.users.salesRep1,
        'Generated invoice must propagate party ownerUserId for data-scope isolation',
      );

      // Comments: Sales Rep 1 cannot comment on Support project task
      await assert.rejects(
        () =>
          createTaskCommentRecord(
            salesRep1Auth,
            fixtures.projects.support1,
            'tsk_qa_support_1',
            'Unauthorized comment',
            null,
          ),
        /access denied/i,
      );

      // Sales Rep 1 comments on Sales project task; another non-manager member (customDeptAuth) cannot delete it
      const commentedState = await createTaskCommentRecord(
        salesRep1Auth,
        fixtures.projects.sales1,
        'tsk_qa_sales_1',
        'Kickoff deck approved by client',
        null,
      );
      const createdComment = commentedState.projects
        .find((p) => p.id === fixtures.projects.sales1)
        ?.tasks.find((t) => t.id === 'tsk_qa_sales_1')
        ?.comments?.find((c) => c.content === 'Kickoff deck approved by client');
      assert.ok(createdComment);

      // Support Manager (different dept) cannot delete Sales comment
      await assert.rejects(
        () =>
          deleteTaskCommentRecord(
            supportMgrAuth,
            fixtures.projects.sales1,
            'tsk_qa_sales_1',
            createdComment.id,
            null,
          ),
        /access denied/i,
      );

      // Sales Manager (same dept manager) CAN moderate/delete Sales comment
      await deleteTaskCommentRecord(
        salesMgrAuth,
        fixtures.projects.sales1,
        'tsk_qa_sales_1',
        createdComment.id,
        null,
      );
    });
  });

  // =========================================================================
  // 3. Contracts & Milestones (contractsService.ts)
  // =========================================================================
  describe('3. Contracts & Milestones — Project/Party Link & Billing Isolation', () => {
    it('blocks linking contracts to out-of-scope projects/parties and blocks cross-dept milestone billing', async () => {
      const {
        createContractRecord,
        updateContractRecord,
        deleteContractRecord,
        addContractMilestoneRecord,
        convertMilestoneToInvoiceTransactional,
      } = await import('../src/server/contractsService.ts');

      const todayIso = new Date().toISOString();
      const dueIso = new Date(Date.now() + 10 * 86400_000).toISOString();

      // Sales Rep 1 cannot create a contract for Support party
      await assert.rejects(
        () =>
          createContractRecord(
            salesRep1Auth,
            {
              title: 'Unauthorized Support Contract',
              partyId: fixtures.parties.support1,
              billingCycle: 'monthly',
              totalUsd: 1000,
              startDate: todayIso,
            },
            '127.0.0.1',
          ),
        /access denied/i,
      );

      // Sales Rep 1 cannot link their own Sales party contract to Support's project (Phase 2 fix!)
      await assert.rejects(
        () =>
          createContractRecord(
            salesRep1Auth,
            {
              title: 'Sales Contract With Support Project',
              partyId: fixtures.parties.sales1,
              projectId: fixtures.projects.support1,
              billingCycle: 'monthly',
              totalUsd: 1500,
              startDate: todayIso,
            },
            '127.0.0.1',
          ),
        /access denied/i,
      );

      // Sales Rep 1 cannot update existing Sales contract to point to Support's project (Phase 2 fix!)
      await assert.rejects(
        () =>
          updateContractRecord(
            salesRep1Auth,
            fixtures.contracts.sales1,
            { projectId: fixtures.projects.support1 },
            '127.0.0.1',
          ),
        /access denied/i,
      );

      // Sales Rep 1 cannot mutate, add milestones, or delete Support's or Beta's contract
      await assert.rejects(
        () =>
          addContractMilestoneRecord(
            salesRep1Auth,
            fixtures.contracts.support1,
            { title: 'Sneaky Milestone', amountUsd: 500, dueDate: dueIso },
            '127.0.0.1',
          ),
        /access denied/i,
      );
      await assert.rejects(
        () => deleteContractRecord(salesRep1Auth, fixtures.contracts.support1, '127.0.0.1'),
        /access denied/i,
      );
      await assert.rejects(
        () => deleteContractRecord(ownerAuth, fixtures.contracts.beta1, '127.0.0.1'),
        /not found/i,
      );

      // Authorized contract creation + milestone + conversion to invoice
      const created = await createContractRecord(
        salesRep1Auth,
        {
          title: 'Authorized Sales Implementation Contract',
          partyId: fixtures.parties.sales1,
          projectId: fixtures.projects.sales1,
          billingCycle: 'one_time',
          totalUsd: 2000,
          startDate: todayIso,
        },
        '127.0.0.1',
      );
      assert.ok(created.contractId);

      const { milestoneId } = await addContractMilestoneRecord(
        salesRep1Auth,
        created.contractId,
        { title: 'Phase 1 Delivery', amountUsd: 1000, dueDate: dueIso },
        '127.0.0.1',
      );

      // Support Manager cannot convert Sales milestone to invoice
      await assert.rejects(
        () =>
          convertMilestoneToInvoiceTransactional(
            supportMgrAuth,
            created.contractId,
            milestoneId,
            '127.0.0.1',
          ),
        /access denied/i,
      );

      // Authorized Sales Rep 1 converts milestone to invoice
      const converted = await convertMilestoneToInvoiceTransactional(
        salesRep1Auth,
        created.contractId,
        milestoneId,
        '127.0.0.1',
      );
      assert.ok(converted.invoiceId, 'Authorized milestone conversion must produce invoiceId');
    });
  });

  // =========================================================================
  // 4. Treasury, Checks & Tax Compliance / E-Invoicing (treasuryService.ts)
  // =========================================================================
  describe('4. Treasury, Checks & E-Invoicing — Scope Filtering & Access Enforcement', () => {
    it('blocks cross-dept/cross-workspace party & invoice links and filters treasury/tax overviews by dataScope', async () => {
      const {
        createTreasuryAccountRecord,
        recordTreasuryTransactionTransactional,
        toggleTransactionReconciledRecord,
        createTreasuryCheckRecord,
        transitionCheckStatusTransactional,
        getTreasuryOverview,
        getTaxComplianceOverview,
        prepareInvoiceESubmission,
        updateInvoiceESubmissionStatus,
        buildInvoiceEExportArtifact,
      } = await import('../src/server/treasuryService.ts');

      // Owner creates a workspace treasury bank account
      const accOverview = await createTreasuryAccountRecord(
        ownerAuth,
        {
          name: 'Alpha Operating Bank',
          kind: 'bank',
          bankName: 'Test National Bank',
          openingBalanceUsd: 10000,
        },
        null,
      );
      const account = accOverview.accounts.find((a) => a.name === 'Alpha Operating Bank');
      assert.ok(account?.id);

      // Sales Rep 1 CANNOT record a treasury transaction linked to Support party or Beta party
      await assert.rejects(
        () =>
          recordTreasuryTransactionTransactional(
            salesRep1Auth,
            {
              treasuryAccountId: account.id,
              direction: 'inflow',
              amountUsd: 500,
              description: 'Unauthorized Support Receipt',
              partyId: fixtures.parties.support1,
            },
            null,
          ),
        /access denied/i,
      );
      await assert.rejects(
        () =>
          recordTreasuryTransactionTransactional(
            ownerAuth,
            {
              treasuryAccountId: account.id,
              direction: 'inflow',
              amountUsd: 500,
              description: 'Cross-Tenant Beta Party Receipt',
              partyId: fixtures.parties.betaOwnerParty,
            },
            null,
          ),
        /not found/i,
      );

      // Record one Support-linked transaction (by Support Manager) and one Sales-linked transaction (by Sales Rep 1)
      const supportTxOverview = await recordTreasuryTransactionTransactional(
        supportMgrAuth,
        {
          treasuryAccountId: account.id,
          direction: 'inflow',
          amountUsd: 750,
          description: 'Support SLA Wire',
          partyId: fixtures.parties.support1,
        },
        null,
      );
      const supportTx = supportTxOverview.transactions.find(
        (t) => t.description === 'Support SLA Wire',
      );
      assert.ok(supportTx?.id);

      const salesTxOverview = await recordTreasuryTransactionTransactional(
        salesRep1Auth,
        {
          treasuryAccountId: account.id,
          direction: 'inflow',
          amountUsd: 250,
          description: 'Sales Retainer Wire',
          partyId: fixtures.parties.sales1,
        },
        null,
      );
      const salesTx = salesTxOverview.transactions.find(
        (t) => t.description === 'Sales Retainer Wire',
      );
      assert.ok(salesTx?.id);

      // Sales Rep 1 cannot reconcile Support's party-linked transaction
      await assert.rejects(
        () => toggleTransactionReconciledRecord(salesRep1Auth, supportTx.id, null),
        /access denied/i,
      );
      // Sales Rep 1 CAN reconcile their own Sales transaction
      await toggleTransactionReconciledRecord(salesRep1Auth, salesTx.id, null);

      const dueIso = new Date(Date.now() + 7 * 86400_000).toISOString();

      // Checks: Sales Rep 1 cannot create a check linked to Support party or Support invoice
      await assert.rejects(
        () =>
          createTreasuryCheckRecord(
            salesRep1Auth,
            {
              direction: 'receivable',
              checkNumber: 'CHK-UNAUTH-01',
              bankName: 'Test Bank',
              issuerName: 'Support Secret Client',
              partyId: fixtures.parties.support1,
              amountUsd: 300,
              dueDate: dueIso,
            },
            null,
          ),
        /access denied/i,
      );
      await assert.rejects(
        () =>
          createTreasuryCheckRecord(
            salesRep1Auth,
            {
              direction: 'receivable',
              checkNumber: 'CHK-UNAUTH-02',
              bankName: 'Test Bank',
              issuerName: 'Support Secret Client',
              invoiceId: fixtures.invoices.support1,
              amountUsd: 300,
              dueDate: dueIso,
            },
            null,
          ),
        /access denied/i,
      );

      // Support Manager creates a Support check; Sales Rep 1 creates a Sales check
      const supportCheckOverview = await createTreasuryCheckRecord(
        supportMgrAuth,
        {
          direction: 'receivable',
          checkNumber: 'CHK-SUP-100',
          bankName: 'Test Bank',
          issuerName: 'Support Secret Client One',
          partyId: fixtures.parties.support1,
          invoiceId: fixtures.invoices.support1,
          amountUsd: 400,
          dueDate: dueIso,
        },
        null,
      );
      const supportCheck = supportCheckOverview.checks.find(
        (c) => c.checkNumber === 'CHK-SUP-100',
      );
      assert.ok(supportCheck?.id);

      const salesCheckOverview = await createTreasuryCheckRecord(
        salesRep1Auth,
        {
          direction: 'receivable',
          checkNumber: 'CHK-SLS-100',
          bankName: 'Test Bank',
          issuerName: 'Sales Client One',
          partyId: fixtures.parties.sales1,
          invoiceId: fixtures.invoices.sales1,
          amountUsd: 150,
          dueDate: dueIso,
        },
        null,
      );
      const salesCheck = salesCheckOverview.checks.find(
        (c) => c.checkNumber === 'CHK-SLS-100',
      );
      assert.ok(salesCheck?.id);

      // Sales Rep 1 cannot transition Support's check status
      await assert.rejects(
        () =>
          transitionCheckStatusTransactional(
            salesRep1Auth,
            supportCheck.id,
            { status: 'in_bank', treasuryAccountId: account.id },
            null,
          ),
        /access denied/i,
      );

      // Overview scoping: Sales Rep 1 sees Sales tx/check, NOT Support tx/check
      const salesOverview = await getTreasuryOverview(fixtures.workspaces.alpha, salesRep1Auth);
      assert.ok(
        salesOverview.transactions.some((t) => t.id === salesTx.id),
        'Sales Rep 1 must see Sales transaction',
      );
      assert.ok(
        !salesOverview.transactions.some((t) => t.id === supportTx.id),
        'Sales Rep 1 must NOT see Support transaction',
      );
      assert.ok(
        salesOverview.checks.some((c) => c.id === salesCheck.id),
        'Sales Rep 1 must see Sales check',
      );
      assert.ok(
        !salesOverview.checks.some((c) => c.id === supportCheck.id),
        'Sales Rep 1 must NOT see Support check',
      );

      // Owner (scope = 'all') sees BOTH
      const ownerOverview = await getTreasuryOverview(fixtures.workspaces.alpha, ownerAuth);
      assert.ok(ownerOverview.transactions.some((t) => t.id === supportTx.id));
      assert.ok(ownerOverview.checks.some((c) => c.id === supportCheck.id));

      // E-Invoicing / Tax Compliance:
      // Sales Rep 1 cannot prepare, update, or export Support's invoice
      await assert.rejects(
        () => prepareInvoiceESubmission(salesRep1Auth, fixtures.invoices.support1, {}, null),
        /access denied/i,
      );
      await assert.rejects(
        () =>
          updateInvoiceESubmissionStatus(
            salesRep1Auth,
            fixtures.invoices.support1,
            { status: 'submitted' },
            null,
          ),
        /access denied/i,
      );
      await assert.rejects(
        () => buildInvoiceEExportArtifact(salesRep1Auth, fixtures.invoices.support1, null),
        /access denied/i,
      );

      // Sales Rep 1 CAN prepare and export their authorized Sales invoice
      const prepOverview = await prepareInvoiceESubmission(
        salesRep1Auth,
        fixtures.invoices.sales1,
        {},
        null,
      );
      assert.ok(
        prepOverview.invoices.some((i) => i.invoiceId === fixtures.invoices.sales1),
        'Prepared invoice must appear in returned tax compliance overview',
      );
      const artifact = await buildInvoiceEExportArtifact(salesRep1Auth, fixtures.invoices.sales1, null);
      assert.ok(artifact.filename.length > 0 && artifact.content.length > 0);

      // Tax Compliance overview hides Support invoice from Sales Rep 1
      const salesTaxOverview = await getTaxComplianceOverview(
        fixtures.workspaces.alpha,
        salesRep1Auth,
      );
      assert.ok(
        salesTaxOverview.invoices.some((i) => i.invoiceId === fixtures.invoices.sales1),
        'Sales Rep 1 must see authorized invoice in tax overview',
      );
      assert.ok(
        !salesTaxOverview.invoices.some((i) => i.invoiceId === fixtures.invoices.support1),
        'Sales Rep 1 must NOT see Support invoice in tax overview',
      );
    });
  });

  // =========================================================================
  // 5. Files, Paginated File Query & Media Storage
  // =========================================================================
  describe('5. Files & Media — Linked Entity Scope, Dangerous MIME & Storage Isolation', () => {
    it('enforces entity scope on upload/download/version/update/delete/listing and blocks dangerous file types', async () => {
      const {
        uploadWorkspaceFile,
        readFileForDownload,
        uploadFileNewVersion,
        updateFileMetadata,
        deleteWorkspaceFile,
      } = await import('../src/server/filesService.ts');
      const { queryPaginatedRecords } = await import('../src/server/recordsQueryService.ts');

      const safeTextBase64 = Buffer.from('Quarterly commercial proposal', 'utf8').toString('base64');

      // 1) Block dangerous executable / XSS MIME types and extensions
      await assert.rejects(
        () =>
          uploadWorkspaceFile(salesRep1Auth, {
            name: 'payload.svg',
            mimeType: 'image/svg+xml',
            base64Content: Buffer.from('<svg onload="alert(1)"></svg>').toString('base64'),
          }),
        /not allowed|security|blocked/i,
      );
      await assert.rejects(
        () =>
          uploadWorkspaceFile(salesRep1Auth, {
            name: 'phish.html',
            mimeType: 'text/html',
            base64Content: Buffer.from('<html><script>alert(1)</script></html>').toString('base64'),
          }),
        /not allowed|security|blocked/i,
      );

      // 2) Sales Rep 1 cannot attach a file to Support's party, project, order, or invoice
      await assert.rejects(
        () =>
          uploadWorkspaceFile(salesRep1Auth, {
            name: 'sneaky.txt',
            mimeType: 'text/plain',
            base64Content: safeTextBase64,
            linkedEntityType: 'party',
            linkedEntityId: fixtures.parties.support1,
          }),
        /access denied/i,
      );
      await assert.rejects(
        () =>
          uploadWorkspaceFile(salesRep1Auth, {
            name: 'sneaky-prj.txt',
            mimeType: 'text/plain',
            base64Content: safeTextBase64,
            linkedEntityType: 'project',
            linkedEntityId: fixtures.projects.support1,
          }),
        /access denied/i,
      );
      await assert.rejects(
        () =>
          uploadWorkspaceFile(salesRep1Auth, {
            name: 'sneaky-inv.txt',
            mimeType: 'text/plain',
            base64Content: safeTextBase64,
            linkedEntityType: 'invoice',
            linkedEntityId: fixtures.invoices.support1,
          }),
        /access denied/i,
      );

      // 3) Support Manager uploads a confidential file linked to Support party
      const supportFile = await uploadWorkspaceFile(supportMgrAuth, {
        name: 'support-secret.txt',
        mimeType: 'text/plain',
        base64Content: Buffer.from('TOP SECRET SUPPORT DATA', 'utf8').toString('base64'),
        linkedEntityType: 'party',
        linkedEntityId: fixtures.parties.support1,
      });

      // Sales Rep 1 uploads a Sales-linked file and Owner uploads a shared unlinked file
      const salesFile = await uploadWorkspaceFile(salesRep1Auth, {
        name: 'sales-proposal.txt',
        mimeType: 'text/plain',
        base64Content: safeTextBase64,
        linkedEntityType: 'party',
        linkedEntityId: fixtures.parties.sales1,
      });
      const sharedFile = await uploadWorkspaceFile(ownerAuth, {
        name: 'company-handbook.txt',
        mimeType: 'text/plain',
        base64Content: Buffer.from('Company wide handbook', 'utf8').toString('base64'),
      });

      // 4) Sales Rep 1 CANNOT download, upload new version, update metadata, or delete Support's file
      await assert.rejects(
        () => readFileForDownload(salesRep1Auth, supportFile.id),
        /access denied/i,
      );
      await assert.rejects(
        () =>
          uploadFileNewVersion(salesRep1Auth, supportFile.id, {
            mimeType: 'text/plain',
            base64Content: safeTextBase64,
          }),
        /access denied/i,
      );
      await assert.rejects(
        () =>
          updateFileMetadata(salesRep1Auth, supportFile.id, {
            name: 'tampered.txt',
          }),
        /access denied/i,
      );
      await assert.rejects(
        () => deleteWorkspaceFile(salesRep1Auth, supportFile.id),
        /access denied/i,
      );

      // Beta Owner cannot access Alpha's file even by exact ID
      await assert.rejects(
        () => readFileForDownload(betaOwnerAuth, salesFile.id),
        /not found/i,
      );

      // Shared unlinked file: Sales Rep 1 CAN read/download it, but CANNOT delete Owner's unlinked file
      const sharedDownload = await readFileForDownload(salesRep1Auth, sharedFile.id);
      assert.equal(sharedDownload.buffer.toString('utf8'), 'Company wide handbook');
      await assert.rejects(
        () => deleteWorkspaceFile(salesRep1Auth, sharedFile.id),
        /access denied/i,
      );

      // Paginated files listing hides Support's file from Sales Rep 1 while showing Sales + Shared files
      const salesRep1WithFilesRead: AuthContext = {
        ...salesRep1Auth,
        permissions: [...salesRep1Auth.permissions, 'files:read'],
      };
      const salesList = await queryPaginatedRecords(salesRep1WithFilesRead, 'files', {
        page: 1,
        pageSize: 50,
      });
      const visibleIds = (salesList.items as Array<{ id: string }>).map((f) => f.id);
      assert.ok(visibleIds.includes(salesFile.id), 'Sales Rep 1 must see own dept linked file');
      assert.ok(visibleIds.includes(sharedFile.id), 'Sales Rep 1 must see shared unlinked file');
      assert.ok(
        !visibleIds.includes(supportFile.id),
        'Sales Rep 1 must NOT see Support dept linked file in paginated query',
      );
    });

    it('enforces magic-byte validation, traversal protection, and cross-workspace isolation on media storage', async () => {
      const {
        uploadWorkspaceMedia,
        deleteWorkspaceMedia,
        readPublicMediaAsset,
      } = await import('../src/server/mediaService.ts');

      // Forged PNG magic bytes rejected
      await assert.rejects(
        () =>
          uploadWorkspaceMedia(ownerAuth, {
            category: 'products',
            fileName: 'fake.png',
            mimeType: 'image/png',
            base64Content: Buffer.from('<script>alert(1)</script>').toString('base64'),
          }),
        /valid raster image|magic|png|jpeg|webp/i,
      );

      // Valid PNG uploads cleanly strictly inside ephemeral STORAGE_LOCAL_DIR
      const uploaded = await uploadWorkspaceMedia(ownerAuth, {
        category: 'products',
        fileName: 'pixel.png',
        mimeType: 'image/png',
        base64Content: VALID_1X1_PNG_BASE64,
      });
      assert.ok(uploaded.storageKey.includes(fixtures.workspaces.alpha));

      // Verify file landed inside our ephemeral temp directory, NOT the repository root
      const expectedDiskPath = `${process.env.STORAGE_LOCAL_DIR}/${uploaded.storageKey}`;
      assert.ok(fs.existsSync(expectedDiskPath), 'Uploaded test media must reside in temp dir');

      // Beta Owner cannot delete Alpha's media key
      await assert.rejects(
        () => deleteWorkspaceMedia(betaOwnerAuth, uploaded.storageKey),
        /denied|outside|invalid|workspace/i,
      );

      // Path traversal segments rejected in public media reader
      const traversalResult = await readPublicMediaAsset({
        orgId: '../etc',
        workspaceId: fixtures.workspaces.alpha,
        category: 'products',
        fileName: 'passwd',
      });
      assert.equal(traversalResult, null, 'Path traversal attempt must return null');

      // Authorized Owner can delete their own workspace media
      await deleteWorkspaceMedia(ownerAuth, uploaded.storageKey);
      assert.ok(!fs.existsSync(expectedDiskPath), 'Deleted media must be removed from disk');
    });
  });

  // =========================================================================
  // 6. Procurement Cross-Workspace Isolation (procurementService.ts)
  // =========================================================================
  describe('6. Procurement — Cross-Workspace PO & Vendor Bill Isolation', () => {
    it('blocks cross-workspace vendor, warehouse, catalog item, PO, and bill access while allowing authorized flow', async () => {
      const {
        createWarehouseRecord,
        createPurchaseOrderRecord,
        updatePurchaseOrderStatusRecord,
        receivePurchaseOrderTransactional,
        createVendorBillRecord,
        recordVendorBillPaymentTransactional,
      } = await import('../src/server/procurementService.ts');
      const { db } = await import('../src/db/index.ts');
      const { catalogItems, parties, warehouses } = await import('../src/db/schema.ts');
      const { eq } = await import('drizzle-orm');

      // Create tracked inventory item + vendor role in both workspaces
      await db
        .update(parties)
        .set({ roles: ['customer', 'supplier'] })
        .where(eq(parties.id, fixtures.parties.owner1));
      await db
        .update(parties)
        .set({ roles: ['customer', 'supplier'] })
        .where(eq(parties.id, fixtures.parties.betaOwnerParty));

      const alphaItemId = 'cat_qa_alpha_phys';
      const betaItemId = 'cat_qa_beta_phys';
      await db.insert(catalogItems).values([
        {
          id: alphaItemId,
          workspaceId: fixtures.workspaces.alpha,
          sku: 'PHYS-A-01',
          nameFa: 'کالای آلفا',
          nameEn: 'Alpha Hardware Unit',
          itemType: 'PHYSICAL_GOOD',
          unitPriceCents: 10000,
          costPriceCents: 6000,
          trackInventory: true,
          stockOnHand: 0,
          stockReserved: 0,
          reorderPoint: 5,
        },
        {
          id: betaItemId,
          workspaceId: fixtures.workspaces.beta,
          sku: 'PHYS-B-01',
          nameFa: 'کالای بتا',
          nameEn: 'Beta Hardware Unit',
          itemType: 'PHYSICAL_GOOD',
          unitPriceCents: 12000,
          costPriceCents: 7000,
          trackInventory: true,
          stockOnHand: 0,
          stockReserved: 0,
          reorderPoint: 5,
        },
      ]);

      await createWarehouseRecord(
        ownerAuth,
        { code: 'WH-A1', nameFa: 'انبار آلفا', nameEn: 'Alpha Main WH', cityFa: 'تهران', cityEn: 'Tehran', isDefault: true },
        null,
      );
      await createWarehouseRecord(
        betaOwnerAuth,
        { code: 'WH-B1', nameFa: 'انبار بتا', nameEn: 'Beta Main WH', cityFa: 'لندن', cityEn: 'London', isDefault: true },
        null,
      );

      const [alphaWh] = await db
        .select()
        .from(warehouses)
        .where(eq(warehouses.workspaceId, fixtures.workspaces.alpha));
      const [betaWh] = await db
        .select()
        .from(warehouses)
        .where(eq(warehouses.workspaceId, fixtures.workspaces.beta));
      assert.ok(alphaWh && betaWh);

      // Alpha Owner CANNOT create PO using Beta vendor, Beta warehouse, or Beta catalog item
      await assert.rejects(
        () =>
          createPurchaseOrderRecord(
            ownerAuth,
            {
              vendorId: fixtures.parties.betaOwnerParty,
              warehouseId: alphaWh.id,
              lines: [{ itemId: alphaItemId, orderedQty: 5, unitCostUsd: 60 }],
            },
            null,
          ),
        /not found/i,
      );
      await assert.rejects(
        () =>
          createPurchaseOrderRecord(
            ownerAuth,
            {
              vendorId: fixtures.parties.owner1,
              warehouseId: betaWh.id,
              lines: [{ itemId: alphaItemId, orderedQty: 5, unitCostUsd: 60 }],
            },
            null,
          ),
        /not found/i,
      );
      await assert.rejects(
        () =>
          createPurchaseOrderRecord(
            ownerAuth,
            {
              vendorId: fixtures.parties.owner1,
              warehouseId: alphaWh.id,
              lines: [{ itemId: betaItemId, orderedQty: 5, unitCostUsd: 60 }],
            },
            null,
          ),
        /not found/i,
      );

      // Beta Owner creates a legitimate Beta PO
      const betaPoState = await createPurchaseOrderRecord(
        betaOwnerAuth,
        {
          vendorId: fixtures.parties.betaOwnerParty,
          warehouseId: betaWh.id,
          lines: [{ itemId: betaItemId, orderedQty: 3, unitCostUsd: 70 }],
          markOrdered: true,
        },
        null,
      );
      const betaPo = betaPoState.purchaseOrders[0];
      assert.ok(betaPo);

      // Alpha Owner CANNOT update status, receive, or bill Beta's PO
      await assert.rejects(
        () => updatePurchaseOrderStatusRecord(ownerAuth, betaPo.id, 'cancelled', null),
        /not found/i,
      );
      await assert.rejects(
        () => receivePurchaseOrderTransactional(ownerAuth, betaPo.id, {}, null),
        /not found/i,
      );
      await assert.rejects(
        () => createVendorBillRecord(ownerAuth, { purchaseOrderId: betaPo.id }, null),
        /not found/i,
      );

      // Authorized Alpha end-to-end procurement cycle succeeds cleanly
      const alphaPoState = await createPurchaseOrderRecord(
        ownerAuth,
        {
          vendorId: fixtures.parties.owner1,
          warehouseId: alphaWh.id,
          lines: [{ itemId: alphaItemId, orderedQty: 10, unitCostUsd: 60 }],
          markOrdered: true,
        },
        null,
      );
      const alphaPo = alphaPoState.purchaseOrders[0];
      assert.ok(alphaPo);

      const received = await receivePurchaseOrderTransactional(ownerAuth, alphaPo.id, {}, null);
      assert.equal(
        received.state.purchaseOrders.find((p) => p.id === alphaPo.id)?.status,
        'received',
      );

      const billed = await createVendorBillRecord(
        ownerAuth,
        { purchaseOrderId: alphaPo.id },
        null,
      );
      const alphaBill = billed.state.vendorBills[0];
      assert.ok(alphaBill);

      // Beta Owner CANNOT pay Alpha's vendor bill
      await assert.rejects(
        () =>
          recordVendorBillPaymentTransactional(
            betaOwnerAuth,
            alphaBill.id,
            { amountUsd: 100, method: 'bank_transfer' },
            null,
          ),
        /not found/i,
      );

      // Authorized Alpha Owner pays full tax-inclusive vendor bill total
      const paid = await recordVendorBillPaymentTransactional(
        ownerAuth,
        alphaBill.id,
        { amountUsd: alphaBill.totalUsd, method: 'bank_transfer', reference: 'WIRE-001' },
        null,
      );
      assert.equal(
        paid.state.vendorBills.find((b) => b.id === alphaBill.id)?.status,
        'paid',
      );
    });
  });

  // =========================================================================
  // 7. API Keys & MCP Server Access Controls (apiKeyService.ts, mcpService.ts)
  // =========================================================================
  describe('7. API Keys & MCP — Privilege Escalation, Revocation & Guardrails', () => {
    it('blocks restricted-scope users from minting workspace-wide API keys and enforces scope delegation rules', async () => {
      const {
        createWorkspaceApiKey,
        authenticateApiKeyToken,
        revokeWorkspaceApiKey,
      } = await import('../src/server/apiKeyService.ts');

      // Department-scoped manager MUST NOT be able to mint workspace-wide API keys (Phase 2 fix!)
      await assert.rejects(
        () =>
          createWorkspaceApiKey(salesMgrAuth, {
            name: 'Escalation Attempt Key',
            scopes: ['crm:read'],
          }),
        /privilege escalation|full workspace data visibility/i,
      );

      // Own-scoped member & custom-role users MUST NOT be able to mint workspace-wide API keys
      await assert.rejects(
        () =>
          createWorkspaceApiKey(salesRep2Auth, {
            name: 'Own Scope Key Attempt',
            scopes: ['crm:read'],
          }),
        /privilege escalation|full workspace data visibility/i,
      );
      await assert.rejects(
        () =>
          createWorkspaceApiKey(customDeptAuth, {
            name: 'Custom Dept Key Attempt',
            scopes: ['crm:read'],
          }),
        /privilege escalation|full workspace data visibility/i,
      );

      // Even Owner cannot mint non-delegatable governance scopes
      await assert.rejects(
        () =>
          createWorkspaceApiKey(ownerAuth, {
            name: 'Forbidden Governance Scope Key',
            scopes: ['members:manage'],
          }),
        /cannot be delegated|cannot be granted/i,
      );

      // Admin / Owner (dataScope = 'all') CAN create a scoped API key
      const created = await createWorkspaceApiKey(adminAuth, {
        name: 'CRM Read-Only Key',
        scopes: ['crm:read', 'sales:read'],
        allowSensitiveActions: false,
      });
      assert.ok(created.rawSecret.startsWith('byk_'));

      // Active token authenticates cleanly to Alpha workspace
      const authOk = await authenticateApiKeyToken(created.rawSecret);
      assert.equal(authOk.ok, true);
      if (authOk.ok) {
        assert.equal(authOk.context.workspaceId, fixtures.workspaces.alpha);
      }

      // Malformed token rejected
      const badFmt = await authenticateApiKeyToken('invalid_token_format');
      assert.equal(badFmt.ok, false);

      // Beta Owner cannot revoke Alpha's API key
      await assert.rejects(
        () => revokeWorkspaceApiKey(betaOwnerAuth, created.apiKey.id),
        /not found/i,
      );

      // Alpha Owner revokes key -> subsequent authentication immediately fails
      await revokeWorkspaceApiKey(ownerAuth, created.apiKey.id);
      const afterRevoke = await authenticateApiKeyToken(created.rawSecret);
      assert.equal(afterRevoke.ok, false);
    });

    it('enforces MCP workspace isolation, scope gating, and allowSensitiveActions guardrails', async () => {
      const { createWorkspaceApiKey, authenticateApiKeyToken } = await import(
        '../src/server/apiKeyService.ts'
      );
      const { handleMcpJsonRpc } = await import('../src/server/mcpService.ts');

      // Create an Alpha API key with crm:read + sales:write, allowSensitiveActions = false
      const created = await createWorkspaceApiKey(ownerAuth, {
        name: 'Alpha Scoped MCP Agent',
        scopes: ['crm:read', 'sales:read', 'sales:write'],
        allowSensitiveActions: false,
      });
      const authResult = await authenticateApiKeyToken(created.rawSecret);
      assert.equal(authResult.ok, true);
      if (!authResult.ok) throw new Error('Expected valid API key');
      const mcpCtx = authResult.context;

      // 1) tools/list only exposes tools matching granted scopes (never finance or projects tools)
      const listRes = await handleMcpJsonRpc(mcpCtx, {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/list',
      });
      assert.ok(listRes && !listRes.error);
      const listedTools = ((listRes.result as { tools: Array<{ name: string }> }).tools).map(
        (t) => t.name,
      );
      assert.ok(listedTools.includes('crm_list_deals'));
      assert.ok(!listedTools.includes('finance_summary'), 'Must not expose finance tools without finance:read');
      assert.ok(!listedTools.includes('projects_list_tasks'), 'Must not expose project tools without projects:read');

      // 2) Workspace isolation: crm_list_deals returns ONLY Alpha deals, NEVER Beta deals
      const dealsRes = await handleMcpJsonRpc(mcpCtx, {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'crm_list_deals', arguments: { limit: 50 } },
      });
      assert.ok(dealsRes && !dealsRes.error);
      const dealsText = JSON.stringify(dealsRes.result);
      assert.ok(dealsText.includes('Sales Deal Alpha One'), 'Alpha MCP key should see Alpha deals');
      assert.ok(
        !dealsText.includes('Beta Confidential Deal'),
        'Alpha MCP key must NEVER leak Beta workspace deals',
      );

      // 3) Scope gating: calling an ungranted tool (finance_summary) returns MCP isError=true
      const deniedToolRes = await handleMcpJsonRpc(mcpCtx, {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'finance_summary', arguments: {} },
      });
      const deniedToolResult = deniedToolRes?.result as
        | { isError?: boolean; content?: Array<{ text?: string }> }
        | undefined;
      assert.equal(deniedToolResult?.isError, true, 'Ungranted MCP tool call must return isError=true');
      assert.match(
        deniedToolResult?.content?.[0]?.text ?? '',
        /finance:read|scope|permission|denied/i,
      );

      // 3b) Resource scope gating: reading finance resource without finance:read is rejected
      const deniedResourceRes = await handleMcpJsonRpc(mcpCtx, {
        jsonrpc: '2.0',
        id: 31,
        method: 'resources/read',
        params: { uri: 'brandyar://finance/summary' },
      });
      assert.ok(deniedResourceRes?.error, 'Ungranted MCP resource read must return JSON-RPC error');

      // 4) Guardrail: sales_create_order with confirmImmediately: true is blocked when allowSensitiveActions = false
      const sensitiveBlocked = await handleMcpJsonRpc(mcpCtx, {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'sales_create_order',
          arguments: {
            partyId: fixtures.parties.sales1,
            confirmImmediately: true,
            lines: [{ itemId: fixtures.catalog.alphaService, quantity: 1 }],
          },
        },
      });
      assert.ok(sensitiveBlocked);
      const sensitivePayload = JSON.stringify(sensitiveBlocked);
      assert.match(
        sensitivePayload,
        /allowSensitiveActions|sensitive|denied|forbidden|not permitted|isError/i,
        'Confirming order immediately must be blocked when allowSensitiveActions is false',
      );
    });
  });
});
