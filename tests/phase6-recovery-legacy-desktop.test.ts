/**
 * Phase 6: Legacy Data, Backup/Recovery, Desktop/LAN Edition & Malformed CSV Tests
 *
 * Covers docs/QA_TESTING_ROADMAP.md Phase 6:
 *  1. Legacy Records (owner_user_id = NULL) across Owner, Admin, Manager, and Own-scoped users
 *  2. Full Workspace Backup Export & Restore (exportCloudMigrationBundle -> JSON -> importCloudMigrationBundle)
 *  3. Desktop Edition, Free Solo vs. Grandfathered Entitlements, LAN Guard & Cloud URL SSRF Protection
 *  4. CSV Export & Malformed CSV Import Resilience (corrupted quotes, missing headers, duplicates, bad numbers)
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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

describe('Phase 6: Legacy Data, Backup/Recovery, Desktop Edition & CSV Resilience (Isolated PGlite)', () => {
  let fixtures: SecurityTestFixtures;
  let ownerAuth: AuthContext;
  let adminAuth: AuthContext;
  let salesManagerAuth: AuthContext;
  let sales1Auth: AuthContext;
  let betaOwnerAuth: AuthContext;

  before(async () => {
    fixtures = await seedSecurityMatrixFixtures();
    ownerAuth = await buildResolvedAuthContext(
      fixtures.users.owner,
      fixtures.workspaces.alpha,
    );
    adminAuth = await buildResolvedAuthContext(
      fixtures.users.admin,
      fixtures.workspaces.alpha,
    );
    salesManagerAuth = await buildResolvedAuthContext(
      fixtures.users.salesMgr,
      fixtures.workspaces.alpha,
    );
    sales1Auth = await buildResolvedAuthContext(
      fixtures.users.salesRep1,
      fixtures.workspaces.alpha,
    );
    betaOwnerAuth = await buildResolvedAuthContext(
      fixtures.users.betaOwner,
      fixtures.workspaces.beta,
    );
  });

  after(async () => {
    await teardownIsolatedTestDb();
  });

  // =========================================================================
  // 1. Legacy Records (owner_user_id = NULL)
  // =========================================================================
  describe('1. Legacy Records (owner_user_id = NULL) Handling', () => {
    it('shows unassigned legacy records to Owner/Admin while hiding & blocking them from department/own scoped users', async () => {
      const { db } = await import('../src/db/index.ts');
      const { crmDeals, invoices, parties, salesOrders } = await import('../src/db/schema.ts');
      const { getWorkspaceState } = await import('../src/server/workspaceService.ts');
      const { redactWorkspaceStateForAuth } = await import('../src/server/rbac.ts');
      const {
        assertDealAccess,
        assertInvoiceAccess,
        assertOrderAccess,
        assertPartyAccess,
      } = await import('../src/server/dataScope.ts');

      const scopedView = (raw: Awaited<ReturnType<typeof getWorkspaceState>>, auth: AuthContext) =>
        redactWorkspaceStateForAuth(raw, auth.permissions, {
          userId: auth.userId,
          dataScope: auth.dataScope,
          departmentUserIds: auth.departmentUserIds,
        });

      const legacyPartyId = 'pty_legacy_null_owner';
      const legacyDealId = 'deal_legacy_null_owner';
      const legacyOrderId = 'ord_legacy_null_owner';
      const legacyInvoiceId = 'inv_legacy_null_owner';

      // Insert legacy rows with ownerUserId = NULL
      await db.insert(parties).values({
        id: legacyPartyId,
        workspaceId: fixtures.workspaces.alpha,
        code: 'PTY-LEG-01',
        nameFa: 'مشتری قدیمی بدون مالک',
        nameEn: 'Legacy Unassigned Customer',
        contactFa: 'مدیر قدیمی',
        contactEn: 'Legacy Contact',
        email: 'legacy.unassigned@alpha.test',
        phone: '+15559990000',
        cityFa: 'تهران',
        cityEn: 'Tehran',
        roles: ['customer'],
        source: 'direct',
        leadScore: 60,
        lifetimeValueCents: 100000,
        ownerUserId: null,
      });

      await db.insert(crmDeals).values({
        id: legacyDealId,
        workspaceId: fixtures.workspaces.alpha,
        code: 'DL-LEG-01',
        partyId: legacyPartyId,
        titleFa: 'معامله قدیمی بدون مالک',
        titleEn: 'Legacy Unassigned Deal',
        stage: 'proposal',
        valueCents: 80000,
        probability: 50,
        expectedCloseAt: new Date(Date.now() + 7 * 86400_000),
        ownerUserId: null,
        ownerNameFa: 'قدیمی',
        ownerNameEn: 'Legacy',
        source: 'direct',
      });

      await db.insert(salesOrders).values({
        id: legacyOrderId,
        workspaceId: fixtures.workspaces.alpha,
        number: 'ORD-LEG-0001',
        partyId: legacyPartyId,
        status: 'confirmed',
        lines: [{ description: 'Legacy Item', quantity: 1, unitPriceCents: 80000 }],
        subtotalCents: 80000,
        taxRateBps: 1000,
        taxCents: 8000,
        totalCents: 88000,
        ownerUserId: null,
      });

      await db.insert(invoices).values({
        id: legacyInvoiceId,
        workspaceId: fixtures.workspaces.alpha,
        number: 'INV-LEG-0001',
        partyId: legacyPartyId,
        orderId: legacyOrderId,
        status: 'unpaid',
        subtotalCents: 80000,
        taxRateBps: 1000,
        taxCents: 8000,
        totalCents: 88000,
        paidCents: 0,
        creditedCents: 0,
        countryPack: 'pack-global-standard',
        ownerUserId: null,
      });

      const rawState = await getWorkspaceState(fixtures.workspaces.alpha);

      // Owner & Admin must cleanly read all legacy records without crashes
      const ownerState = scopedView(rawState, ownerAuth);
      const adminState = scopedView(rawState, adminAuth);
      for (const state of [ownerState, adminState]) {
        assert.ok(state.parties.some((p) => p.id === legacyPartyId));
        assert.ok(state.deals.some((d) => d.id === legacyDealId));
        assert.ok(state.orders.some((o) => o.id === legacyOrderId));
        assert.ok(state.invoices.some((i) => i.id === legacyInvoiceId));
      }

      // Sales Manager (department scope) & Sales Rep 1 (own scope) must NOT see unassigned legacy records
      const mgrState = scopedView(rawState, salesManagerAuth);
      const repState = scopedView(rawState, sales1Auth);
      for (const restricted of [mgrState, repState]) {
        assert.ok(!restricted.parties.some((p) => p.id === legacyPartyId));
        assert.ok(!restricted.deals.some((d) => d.id === legacyDealId));
        assert.ok(!restricted.orders.some((o) => o.id === legacyOrderId));
        assert.ok(!restricted.invoices.some((i) => i.id === legacyInvoiceId));
      }

      // Direct ID access checks must reject department & own scoped users on NULL-owned records
      await assert.rejects(() => assertPartyAccess(fixtures.workspaces.alpha, sales1Auth, legacyPartyId));
      await assert.rejects(() => assertDealAccess(fixtures.workspaces.alpha, sales1Auth, legacyDealId));
      await assert.rejects(() => assertOrderAccess(fixtures.workspaces.alpha, salesManagerAuth, legacyOrderId));
      await assert.rejects(() => assertInvoiceAccess(fixtures.workspaces.alpha, salesManagerAuth, legacyInvoiceId));
    });
  });

  // =========================================================================
  // 2. Full Workspace Backup Export & Recovery Restore
  // =========================================================================
  describe('2. Workspace Backup & Recovery (exportCloudMigrationBundle -> importCloudMigrationBundle)', () => {
    it('exports a complete workspace bundle, rejects mismatched email & corrupted payloads, and restores with full FK integrity', async () => {
      const {
        exportCloudMigrationBundle,
        importCloudMigrationBundle,
        MIGRATION_BUNDLE_VERSION,
      } = await import('../src/server/desktopMigrationService.ts');
      const { db } = await import('../src/db/index.ts');
      const { crmDeals, invoices, parties } = await import('../src/db/schema.ts');

      // Export Alpha workspace and simulate real JSON download/upload round-trip
      const rawBundle = await exportCloudMigrationBundle(ownerAuth);
      assert.equal(rawBundle.schemaVersion, MIGRATION_BUNDLE_VERSION);
      assert.ok((rawBundle.counts.parties ?? 0) >= 3);
      const roundTrippedBundle = JSON.parse(JSON.stringify(rawBundle)) as typeof rawBundle;

      // Corrupted bundle payload must be rejected cleanly
      await assert.rejects(
        () => importCloudMigrationBundle(betaOwnerAuth, { schemaVersion: 'wrong-v99' }, '127.0.0.1'),
        /Unsupported|corrupted/i,
      );

      // Cross-email bundle import must be blocked unless explicitly allowed (allowDifferentEmail)
      await assert.rejects(
        () => importCloudMigrationBundle(betaOwnerAuth, roundTrippedBundle, '127.0.0.1'),
        /different account email/i,
      );

      // Simulate accidental loss inside Alpha workspace (delete an invoice and a deal)
      await db.delete(invoices).where(eq(invoices.workspaceId, fixtures.workspaces.alpha));
      await db.delete(crmDeals).where(eq(crmDeals.workspaceId, fixtures.workspaces.alpha));
      const wipedInvoices = await db
        .select()
        .from(invoices)
        .where(eq(invoices.workspaceId, fixtures.workspaces.alpha));
      assert.equal(wipedInvoices.length, 0, 'Precondition: invoices should be wiped before restore');

      // Restore Alpha snapshot from JSON backup bundle
      const restored = await importCloudMigrationBundle(
        ownerAuth,
        roundTrippedBundle,
        '127.0.0.1',
        { auditAction: 'qa.backup.restored' },
      );

      assert.ok(restored.importedRecords >= 5);
      assert.ok(restored.importedTables >= 3);

      // Verify all rows are restored inside Alpha workspace with intact FKs & exact counts
      const alphaParties = await db
        .select()
        .from(parties)
        .where(eq(parties.workspaceId, fixtures.workspaces.alpha));
      const alphaDeals = await db
        .select()
        .from(crmDeals)
        .where(eq(crmDeals.workspaceId, fixtures.workspaces.alpha));
      const alphaInvoices = await db
        .select()
        .from(invoices)
        .where(eq(invoices.workspaceId, fixtures.workspaces.alpha));

      assert.equal(alphaParties.length, rawBundle.counts.parties);
      assert.equal(alphaDeals.length, rawBundle.counts.crmDeals);
      assert.equal(alphaInvoices.length, rawBundle.counts.invoices);

      // Every restored invoice must still point to an existing restored party in Alpha
      const alphaPartyIds = new Set(alphaParties.map((p) => p.id));
      for (const inv of alphaInvoices) {
        assert.ok(alphaPartyIds.has(inv.partyId), `Restored invoice ${inv.id} lost party FK!`);
      }
    });
  });

  // =========================================================================
  // 3. Desktop Edition, Free Solo vs. Grandfathering, LAN Guard & SSRF Safety
  // =========================================================================
  describe('3. Desktop / Offline & LAN Edition Guards', () => {
    it('enforces Free Solo seat/LAN/module rules, supports grandfathering, validates Cloud URLs against SSRF, and reports v1.0.13', async () => {
      const {
        compareSemver,
        ensureDesktopGrandfathering,
        getAppVersion,
        getDesktopEntitlement,
        getDesktopMachineId,
        isModuleAllowedInEdition,
        toggleDesktopLanSharing,
        validateCloudServerUrl,
      } = await import('../src/server/edition.ts');

      const prevEdition = process.env.BRANDYAR_EDITION;
      const prevDataDir = process.env.BRANDYAR_DATA_DIR;
      const tmpDesktopDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brandyar-qa-desktop-'));

      process.env.BRANDYAR_EDITION = 'desktop';
      process.env.BRANDYAR_DATA_DIR = tmpDesktopDir;

      try {
        // Version & semver checks
        assert.equal(getAppVersion(), '1.0.13');
        assert.equal(compareSemver('1.0.13', '1.0.12'), 1);
        assert.equal(compareSemver('1.0.13', '1.0.13'), 0);
        assert.equal(compareSemver('1.0.9', '1.0.13'), -1);

        // Fresh desktop machine ID format
        const machineId = getDesktopMachineId();
        assert.match(machineId, /^BYM-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

        // Free Solo defaults: 1 seat, LAN blocked, cloud-only & Pro LAN modules gated
        const soloEnt = getDesktopEntitlement();
        assert.equal(soloEnt.maxSeats, 1);
        assert.equal(soloEnt.lanAllowed, false);
        assert.equal(isModuleAllowedInEdition('website', 'desktop', soloEnt), false);
        assert.equal(isModuleAllowedInEdition('crm', 'desktop', soloEnt), true);
        assert.equal(isModuleAllowedInEdition('hr', 'desktop', soloEnt), false);

        // Enabling LAN on Free Solo must throw
        await assert.rejects(
          () => toggleDesktopLanSharing(true, 38420),
          /LAN sharing requires|Pro/i,
        );

        // Grandfathering pre-existing 3-user office preserves 3 seats
        const grandfathered = ensureDesktopGrandfathering(3);
        assert.equal(grandfathered, 3);
        const gfEnt = getDesktopEntitlement();
        assert.equal(gfEnt.maxSeats, 3);

        // Cloud server URL validation (SSRF / credential leak protection)
        assert.equal(validateCloudServerUrl('https://my.brandyar.com/'), 'https://my.brandyar.com');
        assert.equal(validateCloudServerUrl('http://localhost:3000'), 'http://localhost:3000');
        assert.throws(() => validateCloudServerUrl('http://169.254.169.254/latest/meta-data'), /not allowed/i);
        assert.throws(() => validateCloudServerUrl('https://user:pass@my.brandyar.com'), /credentials/i);
        assert.throws(() => validateCloudServerUrl('http://evil.example.com'), /HTTPS/i);
      } finally {
        if (prevEdition === undefined) delete process.env.BRANDYAR_EDITION;
        else process.env.BRANDYAR_EDITION = prevEdition;
        if (prevDataDir === undefined) delete process.env.BRANDYAR_DATA_DIR;
        else process.env.BRANDYAR_DATA_DIR = prevDataDir;
        fs.rmSync(tmpDesktopDir, { recursive: true, force: true });
      }
    });
  });

  // =========================================================================
  // 4. CSV Export, Malformed CSV Import Resilience & Zero-SMTP Recovery
  // =========================================================================
  describe('4. CSV Export, Malformed CSV Import Resilience & Zero-SMTP Recovery', () => {
    it('exports valid CSV, gracefully handles corrupted/duplicate/invalid CSV rows without DB corruption, and issues Zero-SMTP reset links', async () => {
      const {
        exportWorkspaceCsv,
        importWorkspaceCsv,
        issuePasswordResetLinkForMember,
        parseCsvRows,
      } = await import('../src/server/csvAndRecoveryService.ts');
      const { db } = await import('../src/db/index.ts');
      const { catalogItems, memberships } = await import('../src/db/schema.ts');

      // Export parties CSV
      const exported = await exportWorkspaceCsv(ownerAuth, 'parties');
      assert.ok(exported.filename.endsWith('.csv'));
      assert.ok(exported.csv.includes('Sales Client One'));

      // Empty / header-only CSV must reject cleanly
      await assert.rejects(
        () => importWorkspaceCsv(ownerAuth, 'parties', 'name,email\n', '127.0.0.1'),
        /header row and at least one data row/i,
      );

      // Missing required column header must reject cleanly
      await assert.rejects(
        () => importWorkspaceCsv(ownerAuth, 'parties', 'foo,bar\n1,2', '127.0.0.1'),
        /must contain a "name" column/i,
      );

      // Mixed malformed parties CSV: valid row + missing name + duplicate email + quoted commas
      const malformedPartiesCsv = [
        '\uFEFFname,name_fa,email,phone,city,roles',
        '"Acme, Inc.",شرکت اکمی,acme.csv@alpha.test,+15550001111,Berlin,customer|partner',
        ',,missing.name@alpha.test,+15550002222,Paris,lead',
        'Duplicate Email Corp,تکراری,acme.csv@alpha.test,+15550003333,Rome,lead',
      ].join('\n');

      const partyRes = await importWorkspaceCsv(ownerAuth, 'parties', malformedPartiesCsv, '127.0.0.1');
      assert.equal(partyRes.importedCount, 1);
      assert.equal(partyRes.skippedCount, 2);
      assert.equal(partyRes.errors.length, 2);

      // Malformed catalog CSV: valid SKU + negative/NaN prices/stock + missing SKU + duplicate SKU
      const malformedCatalogCsv = [
        'sku,name,type,price,cost,stock,reorder',
        'CSV-SKU-01,Robust Widget,PHYSICAL_PRODUCT,not-a-number,-50,-10,2',
        ',Missing SKU Product,PHYSICAL_PRODUCT,100,50,5,1',
        'CSV-SKU-01,Duplicate SKU Product,PHYSICAL_PRODUCT,100,50,5,1',
      ].join('\n');

      const catRes = await importWorkspaceCsv(ownerAuth, 'catalog', malformedCatalogCsv, '127.0.0.1');
      assert.equal(catRes.importedCount, 1);
      assert.equal(catRes.skippedCount, 2);

      // Negative/NaN numbers must be safely clamped to 0 in DB
      const [importedSku] = await db
        .select()
        .from(catalogItems)
        .where(eq(catalogItems.sku, 'CSV-SKU-01'))
        .limit(1);
      assert.ok(importedSku);
      assert.equal(importedSku.unitPriceCents, 0);
      assert.equal(importedSku.costPriceCents, 0);
      assert.equal(importedSku.stockOnHand, 0);

      // Unclosed quote in raw CSV must not hang or crash parser
      const parsedUnclosed = parseCsvRows('name,note\n"Alice","unterminated note');
      assert.equal(parsedUnclosed.length, 2);
      assert.equal(parsedUnclosed[1][0], 'Alice');

      // Zero-SMTP password reset link issuance works offline without SMTP
      const alphaMembers = await db
        .select()
        .from(memberships)
        .where(eq(memberships.workspaceId, fixtures.workspaces.alpha));
      const repMembership = alphaMembers.find((m) => m.userId === fixtures.users.salesRep1);
      assert.ok(repMembership);

      const resetLink = await issuePasswordResetLinkForMember(
        ownerAuth,
        repMembership.id,
        'https://brandyar.test',
        '127.0.0.1',
      );
      assert.ok(resetLink.resetToken.length >= 16);
      assert.ok(resetLink.url.startsWith('https://brandyar.test/?reset='));
    });
  });
});
