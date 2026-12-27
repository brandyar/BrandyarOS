/**
 * Phase 5: Concurrency, Race-Condition & Edge-Case Tests
 *
 * Covers docs/QA_TESTING_ROADMAP.md Phase 5:
 *  1. Concurrent Document Numbering (Quotes, Invoices, Sales Orders created in parallel)
 *  2. Concurrent Payments on One Invoice (No overpayment, exact paidCents, balanced ledger)
 *  3. Concurrent Stock Deduction on Last SKU Unit (At most 1 succeeds, no negative stock)
 *  4. Edge-Case Data & Persian Text (whitespace trimming, SQLi/XSS literal safety, long Unicode, leap-year Jalali/Gregorian dates)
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

describe('Phase 5: Concurrency, Race Conditions & Edge Cases (Isolated PGlite)', () => {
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

  // =========================================================================
  // 1. Concurrent Document Numbering
  // =========================================================================
  describe('1. Concurrent Document Numbering (Quotes, Invoices, Orders)', () => {
    it('assigns strictly unique sequential document numbers when 5 quotes, 5 invoices, and 5 orders are created concurrently', async () => {
      const { createManualInvoiceTransactional, createQuoteRecord } = await import(
        '../src/server/financeService.ts'
      );
      const { createOrderRecord } = await import('../src/server/workspaceService.ts');
      const { db } = await import('../src/db/index.ts');
      const { financeQuotes, invoices, salesOrders } = await import('../src/db/schema.ts');

      // Launch 5 parallel quotes
      await Promise.all(
        Array.from({ length: 5 }, (_, idx) =>
          createQuoteRecord(
            ownerAuth,
            {
              partyId: fixtures.parties.sales1,
              lines: [{ description: `Parallel Quote ${idx + 1}`, quantity: 1, unitPriceUsd: 100 + idx }],
            },
            '127.0.0.1',
          ),
        ),
      );

      const allQuotes = await db
        .select({ number: financeQuotes.number })
        .from(financeQuotes)
        .where(eq(financeQuotes.workspaceId, fixtures.workspaces.alpha));
      const uniqueQuoteNumbers = new Set(allQuotes.map((q) => q.number));
      assert.equal(
        uniqueQuoteNumbers.size,
        allQuotes.length,
        `Duplicate quote numbers detected under concurrency: ${allQuotes.map((q) => q.number).join(', ')}`,
      );

      // Launch 5 parallel invoices
      await Promise.all(
        Array.from({ length: 5 }, (_, idx) =>
          createManualInvoiceTransactional(
            ownerAuth,
            {
              partyId: fixtures.parties.sales1,
              lines: [{ description: `Parallel Inv ${idx + 1}`, quantity: 1, unitPriceUsd: 200 + idx }],
            },
            '127.0.0.1',
          ),
        ),
      );

      const allInvoices = await db
        .select({ number: invoices.number })
        .from(invoices)
        .where(eq(invoices.workspaceId, fixtures.workspaces.alpha));
      const uniqueInvoiceNumbers = new Set(allInvoices.map((i) => i.number));
      assert.equal(
        uniqueInvoiceNumbers.size,
        allInvoices.length,
        `Duplicate invoice numbers detected under concurrency: ${allInvoices.map((i) => i.number).join(', ')}`,
      );

      // Launch 5 parallel sales orders
      await Promise.all(
        Array.from({ length: 5 }, (_, idx) =>
          createOrderRecord(
            fixtures.workspaces.alpha,
            ownerAuth.fullName,
            {
              partyId: fixtures.parties.sales1,
              lines: [{ description: `Parallel Order ${idx + 1}`, quantity: 1, unitPriceUsd: 50 + idx }],
              confirmImmediately: false,
            },
            ownerAuth,
          ),
        ),
      );

      const allOrders = await db
        .select({ number: salesOrders.number })
        .from(salesOrders)
        .where(eq(salesOrders.workspaceId, fixtures.workspaces.alpha));
      const uniqueOrderNumbers = new Set(allOrders.map((o) => o.number));
      assert.equal(
        uniqueOrderNumbers.size,
        allOrders.length,
        `Duplicate order numbers detected under concurrency: ${allOrders.map((o) => o.number).join(', ')}`,
      );
    });
  });

  // =========================================================================
  // 2. Concurrent Payments on One Invoice
  // =========================================================================
  describe('2. Concurrent Payments on a Single Invoice', () => {
    it('prevents overpayment and keeps double-entry ledger balanced when parallel payments exceed remaining balance', async () => {
      const {
        createManualInvoiceTransactional,
        recordPartialInvoicePaymentTransactional,
      } = await import('../src/server/financeService.ts');
      const { db } = await import('../src/db/index.ts');
      const { invoicePayments, invoices, journalEntries, journalLines } = await import(
        '../src/db/schema.ts'
      );

      // Create an invoice: $500 subtotal + 10% tax = $550 total
      const { state } = await createManualInvoiceTransactional(
        ownerAuth,
        {
          partyId: fixtures.parties.sales1,
          lines: [{ description: 'Race Payment Invoice', quantity: 1, unitPriceUsd: 500 }],
        },
        '127.0.0.1',
      );
      const inv = state.invoices[0];
      assert.ok(inv);
      assert.equal(inv.totalUsd, 550);

      // Fire 4 concurrent $275 payments (total $1,100 > $550 invoice total)
      // Exactly 2 must succeed ($550 total), and 2 must be rejected!
      const outcomes = await Promise.allSettled([
        recordPartialInvoicePaymentTransactional(
          ownerAuth,
          inv.id,
          { amountUsd: 275, method: 'bank_transfer', reference: 'CONC-1' },
          '127.0.0.1',
        ),
        recordPartialInvoicePaymentTransactional(
          ownerAuth,
          inv.id,
          { amountUsd: 275, method: 'bank_transfer', reference: 'CONC-2' },
          '127.0.0.1',
        ),
        recordPartialInvoicePaymentTransactional(
          ownerAuth,
          inv.id,
          { amountUsd: 275, method: 'bank_transfer', reference: 'CONC-3' },
          '127.0.0.1',
        ),
        recordPartialInvoicePaymentTransactional(
          ownerAuth,
          inv.id,
          { amountUsd: 275, method: 'bank_transfer', reference: 'CONC-4' },
          '127.0.0.1',
        ),
      ]);

      const fulfilled = outcomes.filter((o) => o.status === 'fulfilled');
      const rejected = outcomes.filter((o) => o.status === 'rejected');
      assert.equal(fulfilled.length, 2, `Expected exactly 2 payments to succeed, got ${fulfilled.length}`);
      assert.equal(rejected.length, 2, `Expected exactly 2 payments to fail, got ${rejected.length}`);

      const [invRow] = await db
        .select()
        .from(invoices)
        .where(eq(invoices.id, inv.id))
        .limit(1);
      assert.equal(invRow?.status, 'paid');
      assert.equal(invRow?.paidCents, 55000);

      const payRows = await db
        .select()
        .from(invoicePayments)
        .where(eq(invoicePayments.invoiceId, inv.id));
      assert.equal(payRows.length, 2);
      assert.equal(
        payRows.reduce((s, p) => s + p.amountCents, 0),
        55000,
      );

      // Confirm all journal entries in the workspace still strictly balance
      const entries = await db
        .select()
        .from(journalEntries)
        .where(eq(journalEntries.workspaceId, fixtures.workspaces.alpha));
      for (const entry of entries) {
        const lines = await db
          .select()
          .from(journalLines)
          .where(eq(journalLines.entryId, entry.id));
        const debit = lines.reduce((s, l) => s + l.debitCents, 0);
        const credit = lines.reduce((s, l) => s + l.creditCents, 0);
        assert.equal(debit, credit, `Imbalanced journal entry ${entry.id}`);
      }
    });
  });

  // =========================================================================
  // 3. Concurrent Stock Deduction on Last Unit
  // =========================================================================
  describe('3. Concurrent Stock Reservation on Last Unit', () => {
    it('allows at most 1 of 3 parallel sales order confirmations to claim the final stock unit without negative available stock', async () => {
      const {
        confirmOrderTransactional,
        createCatalogItemRecord,
        createOrderRecord,
      } = await import('../src/server/workspaceService.ts');
      const { db } = await import('../src/db/index.ts');
      const { catalogItems } = await import('../src/db/schema.ts');

      // Create tracked physical item with ONLY 1 unit on hand
      const wsItem = await createCatalogItemRecord(
        fixtures.workspaces.alpha,
        ownerAuth.fullName,
        {
          sku: 'LAST-UNIT-SKU',
          nameFa: 'آخرین عدد موجود',
          nameEn: 'Last Unit Limited Edition',
          itemType: 'PHYSICAL_PRODUCT',
          unitPriceUsd: 99,
          costPriceUsd: 40,
          trackInventory: true,
          stockOnHand: 1,
          reorderPoint: 1,
        },
      );
      const sku = wsItem.catalog.find((c) => c.sku === 'LAST-UNIT-SKU');
      assert.ok(sku);
      assert.equal(sku.stockOnHand, 1);

      // Create 3 draft orders, each requesting 1 unit of LAST-UNIT-SKU
      const orderIds: string[] = [];
      for (let i = 0; i < 3; i++) {
        const { state } = await createOrderRecord(
          fixtures.workspaces.alpha,
          ownerAuth.fullName,
          {
            partyId: fixtures.parties.sales1,
            lines: [{ itemId: sku.id, quantity: 1, unitPriceUsd: 99 }],
            confirmImmediately: false,
          },
          ownerAuth,
        );
        const newlyCreated = state.orders.find(
          (o) => !orderIds.includes(o.id) && o.lines.some((l) => l.itemId === sku.id),
        );
        assert.ok(newlyCreated);
        orderIds.push(newlyCreated.id);
      }

      // Attempt to confirm all 3 draft orders concurrently!
      const results = await Promise.allSettled(
        orderIds.map((id) => confirmOrderTransactional(fixtures.workspaces.alpha, id, ownerAuth)),
      );

      const succeeded = results.filter((r) => r.status === 'fulfilled');
      const failed = results.filter((r) => r.status === 'rejected');
      assert.equal(succeeded.length, 1, `Expected strictly 1 order confirmation to win last unit, got ${succeeded.length}`);
      assert.equal(failed.length, 2, `Expected 2 competing confirmations to fail, got ${failed.length}`);

      const [skuRow] = await db
        .select()
        .from(catalogItems)
        .where(eq(catalogItems.id, sku.id))
        .limit(1);
      assert.ok(skuRow);
      assert.equal(skuRow.stockOnHand, 1);
      assert.equal(skuRow.stockReserved, 1);
      assert.ok(skuRow.stockOnHand - skuRow.stockReserved >= 0, 'Available stock went negative!');
    });
  });

  // =========================================================================
  // 4. Edge-Case Data, Injection Safety, Persian/Unicode & Leap-Year Dates
  // =========================================================================
  describe('4. Edge-Case Data, Injection Safety & Persian/Unicode Text', () => {
    it('safely stores SQL-injection and XSS strings literally via parameterized queries, trims whitespace, and preserves long Persian/Arabic/Latin strings', async () => {
      const { createPartyRecord, getWorkspaceState } = await import(
        '../src/server/workspaceService.ts'
      );
      const { escapeXml } = await import('../src/server/eInvoiceService.ts');
      const {
        getJalaliMonthLength,
        gregorianToJalali,
        isJalaliLeapYear,
        jalaliToGregorian,
      } = await import('../src/lib/jalali.ts');

      const sqliPayload = `'; DROP TABLE parties; --`;
      const xssPayload = `<script>alert("xss")</script> & "quoted"`;
      const longPersianName =
        '   شرکت بین‌المللی فناوری اطلاعات و تجارت الکترونیک «آفتاب درخشان پارس» — شعبه مرکزی تهران (کد ۱۴۰۰/۱۲/۳۰)   ';

      const wsState = await createPartyRecord(
        fixtures.workspaces.alpha,
        ownerAuth.fullName,
        {
          nameFa: longPersianName,
          nameEn: `  ${sqliPayload}  `,
          contactFa: xssPayload,
          contactEn: xssPayload,
          email: 'edge.unicode@alpha.test',
          phone: '۰۹۱۲۳۴۵۶۷۸۹',
          cityFa: 'تهران',
          cityEn: 'Tehran',
          roles: ['lead'],
        },
      );

      // Verify parties table is completely intact and stored values are trimmed + literal
      const fresh = await getWorkspaceState(fixtures.workspaces.alpha);
      assert.ok(fresh.parties.length >= 2, 'Parties table must remain intact after SQLi payload');
      const edgeParty = wsState.parties.find((p) => p.email === 'edge.unicode@alpha.test');
      assert.ok(edgeParty);
      assert.equal(edgeParty.name.fa, longPersianName.trim());
      assert.equal(edgeParty.name.en, sqliPayload);
      assert.equal(edgeParty.contactName.en, xssPayload);

      // XML output serializer must escape XSS characters cleanly
      const escaped = escapeXml(xssPayload);
      assert.ok(!escaped.includes('<script>'));
      assert.ok(escaped.includes('&lt;script&gt;'));

      // Leap-year Jalali boundary: 1403 is a Jalali leap year -> 1403/12/30 === 2025-03-20
      const leapGreg = jalaliToGregorian(1403, 12, 30);
      assert.deepEqual(leapGreg, { gy: 2025, gm: 3, gd: 20 });
      const backToJalali = gregorianToJalali(2025, 3, 20);
      assert.deepEqual(backToJalali, { jy: 1403, jm: 12, jd: 30 });

      // Non-leap year boundary: 1404/12/29 === 2026-03-20; next day is Nowruz 1405/01/01 === 2026-03-21
      assert.deepEqual(gregorianToJalali(2026, 3, 20), { jy: 1404, jm: 12, jd: 29 });
      assert.deepEqual(gregorianToJalali(2026, 3, 21), { jy: 1405, jm: 1, jd: 1 });
      assert.equal(isJalaliLeapYear(1403), true);
      assert.equal(getJalaliMonthLength(1403, 12), 30);
      assert.equal(isJalaliLeapYear(1404), false);
      assert.equal(getJalaliMonthLength(1404, 12), 29);
    });
  });
});
