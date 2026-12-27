/**
 * Phase 4: Business Logic, Finance & Inventory Domain Integrity Tests
 *
 * Covers docs/QA_TESTING_ROADMAP.md Phase 4:
 *  1. End-to-End Sales-to-Finance Lifecycle (Party -> Deal -> Quote -> Invoice -> Partial/Full Payment)
 *  2. Double-Entry Ledger Integrity (SUM(debitCents) === SUM(creditCents) on every journal entry)
 *  3. Inventory, Sales Order Stock Reservation/Fulfillment, Oversell Prevention & Warehouse Transfers
 *  4. Tax (Inclusive vs. Exclusive), Discount, Cent-Precision, Multi-Currency FX & E-Invoice XML/TLV
 *  5. HR Commissions (Tiered & Flat), Leave Requests, Department & Custom Role Linkage
 *  6. Public Invoice Payment Links (Zero Data Leak) & Replay Attack / Double-Settlement Prevention
 */

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { eq } from 'drizzle-orm';
import type { AuthContext } from '../src/server/auth.ts';
import {
  buildResolvedAuthContext,
  enforceIsolatedPgliteEnv,
  seedSecurityMatrixFixtures,
  teardownIsolatedTestDb,
  type SecurityTestFixtures,
} from './helpers/pgliteHarness.ts';

enforceIsolatedPgliteEnv();

describe('Phase 4: Business Logic, Finance & Inventory Domain Integrity (Isolated PGlite)', () => {
  let fixtures: SecurityTestFixtures;
  let ownerAuth: AuthContext;

  before(async () => {
    fixtures = await seedSecurityMatrixFixtures();
    ownerAuth = await buildResolvedAuthContext(
      fixtures.users.owner,
      fixtures.workspaces.alpha,
    );
  });

  after(async () => {
    await teardownIsolatedTestDb();
  });

  // Helper: asserts every single journal entry in a workspace strictly balances (debit === credit)
  async function assertAllJournalEntriesBalanced(workspaceId: string): Promise<number> {
    const { db } = await import('../src/db/index.ts');
    const { journalEntries, journalLines } = await import('../src/db/schema.ts');

    const entries = await db
      .select()
      .from(journalEntries)
      .where(eq(journalEntries.workspaceId, workspaceId));

    assert.ok(entries.length > 0, 'Expected at least one double-entry journal entry');

    for (const entry of entries) {
      const lines = await db
        .select()
        .from(journalLines)
        .where(eq(journalLines.entryId, entry.id));

      assert.ok(
        lines.length >= 2,
        `Journal entry ${entry.id} (${entry.descriptionEn}) must have at least 2 lines`,
      );

      const totalDebit = lines.reduce((sum, l) => sum + l.debitCents, 0);
      const totalCredit = lines.reduce((sum, l) => sum + l.creditCents, 0);

      assert.ok(totalDebit > 0, `Journal entry ${entry.id} must have positive debit total`);
      assert.equal(
        totalDebit,
        totalCredit,
        `Double-entry imbalance on ${entry.id} (${entry.descriptionEn}): debit=${totalDebit} !== credit=${totalCredit}`,
      );
    }

    return entries.length;
  }

  // =========================================================================
  // 1. End-to-End Sales-to-Finance Lifecycle
  // =========================================================================
  describe('1. Sales-to-Finance Lifecycle (Party -> Deal -> Quote -> Invoice -> Partial/Paid)', () => {
    it('executes full lifecycle and transitions invoice status cleanly from unpaid -> partial -> paid', async () => {
      const { createPartyRecord } = await import('../src/server/workspaceService.ts');
      const { createDealRecord, convertDealToQuote } = await import(
        '../src/server/crmPipelineService.ts'
      );
      const {
        convertQuoteToInvoiceTransactional,
        recordPartialInvoicePaymentTransactional,
      } = await import('../src/server/financeService.ts');

      // Step 1: Create Party
      const wsAfterParty = await createPartyRecord(
        fixtures.workspaces.alpha,
        ownerAuth.fullName,
        {
          nameFa: 'شرکت چرخه کامل',
          nameEn: 'Lifecycle Corp',
          contactFa: 'امیر',
          contactEn: 'Amir',
          email: 'lifecycle@corp.test',
          phone: '+15551112233',
          cityFa: 'تهران',
          cityEn: 'Tehran',
          roles: ['lead'],
        },
      );
      const party = wsAfterParty.parties.find((p) => p.email === 'lifecycle@corp.test');
      assert.ok(party, 'Created party should be present in workspace state');

      // Step 2: Create Deal ($1,000)
      const { state: wsAfterDeal } = await createDealRecord(
        ownerAuth,
        {
          partyId: party.id,
          titleFa: 'قرارداد سالانه',
          titleEn: 'Annual Retainer Deal',
          valueUsd: 1000,
          stage: 'proposal',
          probability: 70,
        },
        '127.0.0.1',
      );
      const deal = wsAfterDeal.deals.find((d) => d.title.en === 'Annual Retainer Deal');
      assert.ok(deal, 'Created deal should exist');

      // Step 3: Convert Deal -> Quote
      const { state: wsAfterQuote } = await convertDealToQuote(ownerAuth, deal.id, '127.0.0.1');
      const quote = wsAfterQuote.quotes.find((q) => q.partyId === party.id);
      assert.ok(quote, 'Converted quote should exist');
      assert.equal(quote.subtotalUsd, 1000);
      assert.equal(quote.totalUsd, 1100); // 10% workspace default tax

      // Step 4: Convert Quote -> Invoice
      const { state: wsAfterInv } = await convertQuoteToInvoiceTransactional(
        ownerAuth,
        quote.id,
        '127.0.0.1',
      );
      const inv = wsAfterInv.invoices.find((i) => i.partyId === party.id);
      assert.ok(inv, 'Converted invoice should exist');
      assert.equal(inv.status, 'unpaid');
      assert.equal(inv.totalUsd, 1100);
      assert.equal(inv.paidUsd, 0);

      // Step 5: Partial Payment ($400)
      const { state: wsPartial } = await recordPartialInvoicePaymentTransactional(
        ownerAuth,
        inv.id,
        { amountUsd: 400, method: 'bank_transfer', reference: 'WIRE-001' },
        '127.0.0.1',
      );
      const invPartial = wsPartial.invoices.find((i) => i.id === inv.id);
      assert.equal(invPartial?.status, 'partial');
      assert.equal(invPartial?.paidUsd, 400);

      // Overpayment must be rejected
      await assert.rejects(
        () =>
          recordPartialInvoicePaymentTransactional(
            ownerAuth,
            inv.id,
            { amountUsd: 701, method: 'bank_transfer' },
            '127.0.0.1',
          ),
        /exceeds|remaining|balance|paid/i,
      );

      // Step 6: Final Remaining Payment ($700) -> status 'paid'
      const { state: wsPaid } = await recordPartialInvoicePaymentTransactional(
        ownerAuth,
        inv.id,
        { amountUsd: 700, method: 'card', reference: 'CARD-002' },
        '127.0.0.1',
      );
      const invPaid = wsPaid.invoices.find((i) => i.id === inv.id);
      assert.equal(invPaid?.status, 'paid');
      assert.equal(invPaid?.paidUsd, 1100);
    });
  });

  // =========================================================================
  // 2. Double-Entry Ledger Integrity
  // =========================================================================
  describe('2. Double-Entry Accounting Ledger Integrity', () => {
    it('maintains SUM(debit) === SUM(credit) across invoices, payments, expenses, credit notes, and treasury transactions', async () => {
      const {
        createExpenseRecord,
        createManualInvoiceTransactional,
        issueCreditNoteTransactional,
        recordPartialInvoicePaymentTransactional,
        updateExpenseStatusTransactional,
      } = await import('../src/server/financeService.ts');
      const {
        createTreasuryAccountRecord,
        recordTreasuryTransactionTransactional,
      } = await import('../src/server/treasuryService.ts');

      // Manual invoice + partial payment + credit note
      const { state: s1 } = await createManualInvoiceTransactional(
        ownerAuth,
        {
          partyId: fixtures.parties.sales1,
          lines: [{ description: 'Advisory Package', quantity: 2, unitPriceUsd: 250 }],
        },
        '127.0.0.1',
      );
      const latestInv = s1.invoices[0];
      assert.ok(latestInv);

      await recordPartialInvoicePaymentTransactional(
        ownerAuth,
        latestInv.id,
        { amountUsd: 200, method: 'cash' },
        '127.0.0.1',
      );

      await issueCreditNoteTransactional(
        ownerAuth,
        latestInv.id,
        { amountUsd: 50, reason: 'Goodwill discount' },
        '127.0.0.1',
      );

      // Expense -> pending -> approved (posts balanced Dr 5100 / Cr 1010 journal entry)
      const { state: wsExp } = await createExpenseRecord(
        ownerAuth,
        {
          vendorName: 'Hetzner',
          description: 'Cloud Server Hosting',
          accountCode: '5100',
          amountUsd: 185.5,
        },
        '127.0.0.1',
      );
      const exp = wsExp.expenses.find((e) => e.vendorName === 'Hetzner');
      assert.ok(exp, 'Created expense should exist');
      await updateExpenseStatusTransactional(ownerAuth, exp.id, 'approved', '127.0.0.1');

      // Treasury account + cash outflow
      const trView1 = await createTreasuryAccountRecord(
        ownerAuth,
        {
          name: 'Main Operating Bank',
          kind: 'bank',
          currency: 'USD',
          openingBalanceUsd: 5000,
        },
        '127.0.0.1',
      );
      const bankAcc = trView1.accounts.find((a) => a.name === 'Main Operating Bank');
      assert.ok(bankAcc, 'Created treasury bank account should exist');

      await recordTreasuryTransactionTransactional(
        ownerAuth,
        {
          treasuryAccountId: bankAcc.id,
          direction: 'outflow',
          amountUsd: 320.75,
          description: 'Office supplies wire',
        },
        '127.0.0.1',
      );

      const balancedCount = await assertAllJournalEntriesBalanced(fixtures.workspaces.alpha);
      assert.ok(balancedCount >= 5, `Expected >= 5 balanced journal entries, got ${balancedCount}`);
    });
  });

  // =========================================================================
  // 3. Inventory, Sales Order Stock Control & Warehouse Transfers
  // =========================================================================
  describe('3. Inventory & Sales Order Stock Control', () => {
    it('deducts stock accurately on order confirmation, blocks overselling, and transfers stock cleanly across warehouses', async () => {
      const {
        confirmOrderTransactional,
        createCatalogItemRecord,
        createOrderRecord,
        fulfillOrderTransactional,
      } = await import('../src/server/workspaceService.ts');
      const { createWarehouseRecord, recordStockMovementTransactional } = await import(
        '../src/server/procurementService.ts'
      );

      // Create two warehouses
      const wsWh1 = await createWarehouseRecord(
        ownerAuth,
        {
          code: 'WH-MAIN',
          nameFa: 'انبار مرکزی',
          nameEn: 'Main Warehouse',
          cityFa: 'تهران',
          cityEn: 'Tehran',
          isDefault: true,
        },
        '127.0.0.1',
      );
      const wsWh2 = await createWarehouseRecord(
        ownerAuth,
        {
          code: 'WH-EAST',
          nameFa: 'انبار شرق',
          nameEn: 'East Warehouse',
          cityFa: 'اصفهان',
          cityEn: 'Isfahan',
          isDefault: false,
        },
        '127.0.0.1',
      );
      const mainWh = wsWh2.warehouses.find((w) => w.code === 'WH-MAIN');
      const eastWh = wsWh2.warehouses.find((w) => w.code === 'WH-EAST');
      assert.ok(mainWh && eastWh && wsWh1);

      // Create physical SKU with 10 units in WH-MAIN
      const wsItem = await createCatalogItemRecord(
        fixtures.workspaces.alpha,
        ownerAuth.fullName,
        {
          sku: 'PHYS-WIDGET-10',
          nameFa: 'گجت هوشمند',
          nameEn: 'Smart Widget',
          itemType: 'PHYSICAL_PRODUCT',
          unitPriceUsd: 50,
          costPriceUsd: 20,
          trackInventory: true,
          stockOnHand: 10,
          reorderPoint: 2,
          warehouseId: mainWh.id,
        },
      );
      const sku = wsItem.catalog.find((c) => c.sku === 'PHYS-WIDGET-10');
      assert.ok(sku);
      assert.equal(sku.stockOnHand, 10);

      // Transfer 3 units from WH-MAIN -> WH-EAST (total stock stays 10)
      const { state: wsTransfer } = await recordStockMovementTransactional(
        ownerAuth,
        {
          movementType: 'transfer',
          catalogItemId: sku.id,
          fromWarehouseId: mainWh.id,
          toWarehouseId: eastWh.id,
          quantity: 3,
          note: 'Rebalance east branch',
        },
        '127.0.0.1',
      );
      const skuAfterTransfer = wsTransfer.catalog.find((c) => c.id === sku.id);
      assert.equal(skuAfterTransfer?.stockOnHand, 10);

      // Order for 6 units -> confirm -> reserve/deduct
      const { state: wsOrder } = await createOrderRecord(
        fixtures.workspaces.alpha,
        ownerAuth.fullName,
        {
          partyId: fixtures.parties.sales1,
          lines: [{ itemId: sku.id, quantity: 6, unitPriceUsd: 50 }],
          confirmImmediately: false,
        },
        ownerAuth,
      );
      const draftOrder = wsOrder.orders.find((o) =>
        o.lines.some((l) => l.itemId === sku.id && l.quantity === 6),
      );
      assert.ok(draftOrder);

      const { state: wsConfirmed } = await confirmOrderTransactional(
        fixtures.workspaces.alpha,
        draftOrder.id,
        ownerAuth,
      );
      const skuAfterConfirm = wsConfirmed.catalog.find((c) => c.id === sku.id);
      assert.ok(skuAfterConfirm);
      assert.equal(skuAfterConfirm.stockReserved, 6);

      // Attempt oversell: only 4 available (10 onHand - 6 reserved); ordering 5 must fail on confirm!
      const { state: wsOversell } = await createOrderRecord(
        fixtures.workspaces.alpha,
        ownerAuth.fullName,
        {
          partyId: fixtures.parties.sales1,
          lines: [{ itemId: sku.id, quantity: 5, unitPriceUsd: 50 }],
          confirmImmediately: false,
        },
        ownerAuth,
      );
      const oversellOrder = wsOversell.orders.find(
        (o) => o.id !== draftOrder.id && o.lines.some((l) => l.itemId === sku.id && l.quantity === 5),
      );
      assert.ok(oversellOrder);

      await assert.rejects(
        () => confirmOrderTransactional(fixtures.workspaces.alpha, oversellOrder.id, ownerAuth),
        /insufficient|stock|available/i,
      );

      // Fulfill the 6-unit confirmed order -> onHand becomes 4, reserved becomes 0
      const { state: wsFulfilled } = await fulfillOrderTransactional(
        ownerAuth,
        draftOrder.id,
        'TRK-PHASE4-01',
        '127.0.0.1',
      );
      const skuAfterFulfill = wsFulfilled.catalog.find((c) => c.id === sku.id);
      assert.equal(skuAfterFulfill?.stockOnHand, 4);
      assert.equal(skuAfterFulfill?.stockReserved, 0);
    });
  });

  // =========================================================================
  // 4. Tax-Inclusive vs Exclusive, Cent Precision, FX & E-Invoice
  // =========================================================================
  describe('4. Tax-Inclusive Pricing, Cent Precision, FX & E-Invoicing', () => {
    it('does NOT double-add tax when converting a deal to draft order under tax-inclusive pricing', async () => {
      const { db } = await import('../src/db/index.ts');
      const { workspaces } = await import('../src/db/schema.ts');
      const { createDealRecord, convertDealToDraftOrder } = await import(
        '../src/server/crmPipelineService.ts'
      );

      // Enable tax-inclusive pricing at 10% (1000 bps)
      await db
        .update(workspaces)
        .set({ taxInclusive: true, defaultTaxRateBps: 1000 })
        .where(eq(workspaces.id, fixtures.workspaces.alpha));

      try {
        const { state: wsDeal } = await createDealRecord(
          ownerAuth,
          {
            partyId: fixtures.parties.sales1,
            titleFa: 'معامله با مالیات لحاظ‌شده',
            titleEn: 'Tax Inclusive Deal',
            valueUsd: 1100,
            stage: 'negotiation',
          },
          '127.0.0.1',
        );
        const deal = wsDeal.deals.find((d) => d.title.en === 'Tax Inclusive Deal');
        assert.ok(deal);

        const { state: wsOrder } = await convertDealToDraftOrder(ownerAuth, deal.id, '127.0.0.1');
        const updatedDeal = wsOrder.deals.find((d) => d.id === deal.id);
        assert.ok(updatedDeal?.linkedOrderId, 'Expected deal to link to created draft order');
        const createdOrder = wsOrder.orders.find((o) => o.id === updatedDeal.linkedOrderId);
        assert.ok(createdOrder, 'Expected draft order created from deal');

        // Total must remain $1,100 (NOT $1,210!), with $1,000 net subtotal + $100 embedded tax
        assert.equal(createdOrder.totalUsd, 1100);
        assert.equal(createdOrder.subtotalUsd, 1000);
        assert.equal(createdOrder.taxUsd, 100);
      } finally {
        await db
          .update(workspaces)
          .set({ taxInclusive: false, defaultTaxRateBps: 1000 })
          .where(eq(workspaces.id, fixtures.workspaces.alpha));
      }
    });

    it('preserves cent-level accuracy for floating-point edge prices, FX gain/loss, and Peppol/ZATCA exports', async () => {
      const { db } = await import('../src/db/index.ts');
      const { workspaces } = await import('../src/db/schema.ts');
      const {
        computeRealizedFxGainLossCents,
        microsToRate,
        rateToMicros,
        upsertWorkspaceFxRates,
      } = await import('../src/server/fxService.ts');
      const {
        escapeXml,
        generatePeppolUblXml,
        generateZatcaEInvoice,
        loadInvoiceForEInvoice,
      } = await import('../src/server/eInvoiceService.ts');
      const { createManualInvoiceTransactional } = await import('../src/server/financeService.ts');

      // Set workspace tax rate to 9% (900 bps) to test awkward decimal rounding:
      // $19.99 * 3 = $59.97, 9% tax = $5.40 -> $65.37
      await db
        .update(workspaces)
        .set({ defaultTaxRateBps: 900, taxInclusive: false })
        .where(eq(workspaces.id, fixtures.workspaces.alpha));

      let invId = '';
      let invNumber = '';
      try {
        const { state } = await createManualInvoiceTransactional(
          ownerAuth,
          {
            partyId: fixtures.parties.sales1,
            lines: [{ description: 'Precision Item', quantity: 3, unitPriceUsd: 19.99 }],
          },
          '127.0.0.1',
        );
        const inv = state.invoices[0];
        assert.equal(inv.subtotalUsd, 59.97);
        assert.equal(inv.taxUsd, 5.4);
        assert.equal(inv.totalUsd, 65.37);
        invId = inv.id;
        invNumber = inv.number;
      } finally {
        await db
          .update(workspaces)
          .set({ defaultTaxRateBps: 1000, taxInclusive: false })
          .where(eq(workspaces.id, fixtures.workspaces.alpha));
      }

      // FX rate micros round-trip & realized FX gain/loss math
      assert.equal(microsToRate(rateToMicros(0.923456)), 0.923456);
      await upsertWorkspaceFxRates(ownerAuth, { EUR: 0.92, IRT: 70000 }, '127.0.0.1');
      // Billed $1,000 at 0.92 EUR/USD (920 EUR). Settled when EUR strengthens to 0.80 EUR/USD -> worth $1,150 -> +$150 gain (15000 cents)
      const gainCents = computeRealizedFxGainLossCents({
        settledAmountUsdCents: 100000,
        issueRatePerUsd: 0.92,
        settlementRatePerUsd: 0.8,
      });
      assert.equal(gainCents, 15000);

      // E-Invoice XML escaping & UBL/ZATCA generation
      assert.equal(escapeXml('<Tag & "Quote">'), '&lt;Tag &amp; &quot;Quote&quot;&gt;');
      const eCtx = await loadInvoiceForEInvoice(fixtures.workspaces.alpha, invId);
      const ublXml = generatePeppolUblXml(eCtx);
      assert.ok(ublXml.includes('<Invoice') && ublXml.includes(invNumber));
      const zatca = generateZatcaEInvoice(eCtx);
      assert.ok(zatca.tlvBase64.length > 20);
      assert.ok(zatca.xml.includes('<Invoice') && zatca.xml.includes(invNumber));
    });
  });

  // =========================================================================
  // 5. HR Commissions, Leaves, Department & Custom Role Linkage
  // =========================================================================
  describe('5. HR Commissions, Leaves & Department/Role Linkage', () => {
    it('calculates marginal tiered commission accurately on payslips and manages leave approval workflow', async () => {
      const {
        createCompensationPlanRecord,
        createEmployeeRecord,
        createLeaveRequestRecord,
        createPayslipRecord,
        reviewLeaveRequestRecord,
      } = await import('../src/server/growthAndOpsService.ts');

      // Marginal tiered plan: base $2,000 + 5% on first $10,000 + 10% on sales above $10,000
      const wsPlan = await createCompensationPlanRecord(
        ownerAuth,
        {
          nameFa: 'پلن پورسانت پلکانی',
          nameEn: 'Marginal Sales Plan',
          modelType: 'fixed_plus_commission',
          tierMode: 'marginal',
          defaultBaseSalaryUsd: 2000,
          tiers: [
            { id: 'tier-1', minSalesUsd: 0, maxSalesUsd: 10000, ratePercent: 5, bonusUsd: 0 },
            { id: 'tier-2', minSalesUsd: 10000, maxSalesUsd: null, ratePercent: 10, bonusUsd: 250 },
          ],
        },
        '127.0.0.1',
      );
      const plan = wsPlan.hrCompensationPlans.find((p) => p.name.en === 'Marginal Sales Plan');
      assert.ok(plan);

      // Assign employee to Sales department + Custom Dept Role + Marginal Plan
      const wsEmp = await createEmployeeRecord(
        ownerAuth,
        {
          nameFa: 'آرش فروشنده',
          nameEn: 'Arash Closer',
          roleFa: 'کارشناس ارشد فروش',
          roleEn: 'Senior AE',
          departmentFa: 'فروش',
          departmentEn: 'Sales Department',
          departmentId: fixtures.departments.sales,
          customRoleId: fixtures.customRoles.deptSpecialist,
          compensationPlanId: plan.id,
          email: 'arash.closer@alpha.test',
        },
        '127.0.0.1',
      );
      const emp = wsEmp.employees.find((e) => e.email === 'arash.closer@alpha.test');
      assert.ok(emp);
      assert.equal(emp.departmentId, fixtures.departments.sales);
      assert.equal(emp.customRoleId, fixtures.customRoles.deptSpecialist);

      // Issue payslip for $15,000 sales:
      // Marginal commission = (10,000 * 5% = $500) + (5,000 * 10% = $500) = $1,000 + $250 tier bonus + $2,000 base = $3,250 net
      const wsSlip = await createPayslipRecord(
        ownerAuth,
        {
          employeeId: emp.id,
          periodLabel: '2026-12',
          salesVolumeUsd: 15000,
        },
        '127.0.0.1',
      );
      const slip = wsSlip.hrPayslips.find(
        (ps) => ps.employeeId === emp.id && ps.periodLabel === '2026-12',
      );
      assert.ok(slip, 'Payslip should be created');
      assert.equal(slip.baseSalaryUsd, 2000);
      assert.equal(slip.commissionUsd, 1000);
      assert.equal(slip.bonusUsd, 250);
      assert.equal(slip.netPayableUsd, 3250);

      // Leave request creation & approval
      const wsLeave = await createLeaveRequestRecord(
        ownerAuth,
        {
          employeeId: emp.id,
          leaveType: 'annual',
          startDate: '2026-12-28',
          endDate: '2026-12-30',
          reason: 'Winter holiday',
        },
        '127.0.0.1',
      );
      const leave = wsLeave.hrLeaveRequests.find((lr) => lr.employeeId === emp.id);
      assert.ok(leave);
      assert.equal(leave.status, 'pending');

      const wsApproved = await reviewLeaveRequestRecord(
        ownerAuth,
        leave.id,
        'approved',
        '127.0.0.1',
      );
      const approvedLeave = wsApproved.hrLeaveRequests.find((lr) => lr.id === leave.id);
      assert.equal(approvedLeave?.status, 'approved');
    });
  });

  // =========================================================================
  // 6. Invoice Payment Links & Replay Attack Prevention
  // =========================================================================
  describe('6. Invoice Payment Links — Zero Leak & Replay Prevention', () => {
    it('exposes only invoice-scoped public details and blocks duplicate replay settlement', async () => {
      const { createManualInvoiceTransactional } = await import('../src/server/financeService.ts');
      const {
        completeSandboxInvoicePayment,
        createOrGetInvoicePaymentLink,
        getPublicInvoicePayDetails,
        initiatePublicInvoiceCheckout,
      } = await import('../src/server/invoicePaymentLinkService.ts');
      const { db } = await import('../src/db/index.ts');
      const { invoicePayments, invoices } = await import('../src/db/schema.ts');

      const { state } = await createManualInvoiceTransactional(
        ownerAuth,
        {
          partyId: fixtures.parties.sales1,
          lines: [{ description: 'Online Payable Milestone', quantity: 1, unitPriceUsd: 300 }],
        },
        '127.0.0.1',
      );
      const inv = state.invoices[0];
      assert.ok(inv);
      const expectedTotalUsd = inv.totalUsd; // $300 + 10% workspace tax = $330
      const expectedTotalCents = Math.round(expectedTotalUsd * 100);

      const link = await createOrGetInvoicePaymentLink(
        ownerAuth,
        inv.id,
        { provider: 'stripe' },
        'https://brandyar.test',
        '127.0.0.1',
      );
      assert.ok(link.token.length >= 16);

      // Public payload must not leak unrelated workspace parties, secrets, or internal deals
      const pubDetails = await getPublicInvoicePayDetails(link.token);
      assert.equal(pubDetails.invoice.number, inv.number);
      assert.equal(pubDetails.invoice.totalBilled, expectedTotalUsd);
      const serialized = JSON.stringify(pubDetails);
      assert.ok(!serialized.includes('Support Secret Client One'), 'Public link leaked unrelated party');
      assert.ok(!serialized.includes('passwordHash'), 'Public link leaked sensitive fields');

      // Initiate sandbox checkout & complete payment once
      const checkout = await initiatePublicInvoiceCheckout(
        link.token,
        'stripe',
        'https://brandyar.test',
      );
      assert.equal(checkout.isLocalSandbox, true);

      const firstSettle = await completeSandboxInvoicePayment(link.token, 'success', '127.0.0.1');
      assert.equal(firstSettle.paid, true);

      const [invAfterFirst] = await db
        .select()
        .from(invoices)
        .where(eq(invoices.id, inv.id))
        .limit(1);
      assert.equal(invAfterFirst?.status, 'paid');
      assert.equal(invAfterFirst?.paidCents, expectedTotalCents);

      const paymentsAfterFirst = await db
        .select()
        .from(invoicePayments)
        .where(eq(invoicePayments.invoiceId, inv.id));
      assert.equal(paymentsAfterFirst.length, 1);

      // Replay Attack: calling completeSandboxInvoicePayment a second time must NOT duplicate payment or overpay!
      await completeSandboxInvoicePayment(link.token, 'success', '127.0.0.1').catch(() => undefined);

      const [invAfterReplay] = await db
        .select()
        .from(invoices)
        .where(eq(invoices.id, inv.id))
        .limit(1);
      assert.equal(invAfterReplay?.paidCents, expectedTotalCents, 'Replay attack caused overpayment!');

      const paymentsAfterReplay = await db
        .select()
        .from(invoicePayments)
        .where(eq(invoicePayments.invoiceId, inv.id));
      assert.equal(paymentsAfterReplay.length, 1, 'Replay attack created duplicate payment record!');

      // Verify entire workspace double-entry ledger remains 100% balanced after online settlement
      await assertAllJournalEntriesBalanced(fixtures.workspaces.alpha);
    });
  });
});
