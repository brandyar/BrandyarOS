import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { after, before, describe, it } from 'node:test';
import {
  buildResolvedAuthContext,
  enforceIsolatedPgliteEnv,
  seedSecurityMatrixFixtures,
  teardownIsolatedTestDb,
  type SecurityTestFixtures,
} from './helpers/pgliteHarness.ts';

// Strictly enforce ephemeral PGlite BEFORE importing server/DB modules
const tempDir = enforceIsolatedPgliteEnv();

const { db } = await import('../src/db/index.ts');
const { sessions, subscriptionPlans, users } = await import('../src/db/schema.ts');
const { and, eq, gt } = await import('drizzle-orm');
const { createSession, getMaxConcurrentSessionsPerUser } = await import('../src/server/auth.ts');
const {
  issueSignedDesktopLicense,
  resolveDesktopEntitlementFromConfig,
  verifySignedDesktopLicense,
} = await import('../src/server/desktopLicenseService.ts');
const {
  applyDesktopLicenseKey,
  getDesktopConfigPath,
  getDesktopEntitlement,
  getDesktopMachineId,
  getDesktopMaxSeats,
  getProLanLockedModules,
  isModuleAllowedInEdition,
  removeDesktopLicenseKey,
  toggleDesktopLanSharing,
  writeDesktopConfigFile,
} = await import('../src/server/edition.ts');
const {
  completeSandboxSubscriptionPayment,
  computePlanSeatPricing,
  ensureDefaultSubscriptionPlans,
  initiateSubscriptionCheckout,
  issueAdminDesktopLicense,
  listAllDesktopLicensesForAdmin,
  listDesktopLicensesForUser,
  listSubscriptionPlans,
} = await import('../src/server/platformBillingService.ts');

let fixtures: SecurityTestFixtures;
let originalEdition: string | undefined;

before(async () => {
  originalEdition = process.env.BRANDYAR_EDITION;
  fixtures = await seedSecurityMatrixFixtures();
  // Reset any seeded subscription_plans to verify idempotent creation from scratch
  await ensureDefaultSubscriptionPlans();
});

after(async () => {
  if (originalEdition === undefined) {
    delete process.env.BRANDYAR_EDITION;
  } else {
    process.env.BRANDYAR_EDITION = originalEdition;
  }
  await teardownIsolatedTestDb();
});

describe('Subscription Strategy — 4-Tier Matrix & Pricing Math', () => {
  it('seeds all 4 approved plans with exact IRT / USD / EUR pricing and seat limits', async () => {
    const plans = await listSubscriptionPlans();
    const byId = new Map(plans.map((p) => [p.id, p]));

    const free = byId.get('plan_free');
    const proLan = byId.get('plan_pro_lan');
    const proCloud = byId.get('plan_pro');
    const enterprise = byId.get('plan_enterprise');

    assert.ok(free, 'plan_free must exist');
    assert.ok(proLan, 'plan_pro_lan must exist');
    assert.ok(proCloud, 'plan_pro must exist');
    assert.ok(enterprise, 'plan_enterprise must exist');

    // Free Solo
    assert.equal(free.code, 'free');
    assert.equal(free.includedSeats, 1);
    assert.equal(free.maxSeats, 1);
    assert.equal(free.priceMonthlyIrt, 0);
    assert.equal(free.priceMonthlyUsdCents, 0);
    assert.equal(free.priceMonthlyEurCents, 0);
    assert.equal(free.allowsDesktopOnline, false);

    // Pro (Offline LAN — Base 10 seats, Monthly & Annual)
    assert.equal(proLan.code, 'pro_lan');
    assert.equal(proLan.includedSeats, 10);
    assert.equal(proLan.maxSeats, 25);
    assert.equal(proLan.priceMonthlyIrt, 1_490_000);
    assert.equal(proLan.priceAnnualIrt, 14_900_000);
    assert.equal(proLan.extraSeatMonthlyIrt, 150_000);
    assert.equal(proLan.extraSeatAnnualIrt, 1_500_000);
    assert.equal(proLan.priceMonthlyUsdCents, 2_900);
    assert.equal(proLan.priceAnnualUsdCents, 29_000);
    assert.equal(proLan.extraSeatMonthlyUsdCents, 300);
    assert.equal(proLan.extraSeatAnnualUsdCents, 3_000);
    assert.equal(proLan.priceMonthlyEurCents, 2_700);
    assert.equal(proLan.priceAnnualEurCents, 27_000);
    assert.equal(proLan.extraSeatMonthlyEurCents, 280);
    assert.equal(proLan.extraSeatAnnualEurCents, 2_800);
    assert.equal(proLan.allowsDesktopOnline, false);
    assert.equal(proLan.allowsStorefront, false);

    // Cloud (Base 10 seats, scales up to 500 in Enterprise calculator)
    assert.equal(proCloud.code, 'pro');
    assert.equal(proCloud.includedSeats, 10);
    assert.equal(proCloud.maxSeats, 500);
    assert.equal(proCloud.priceMonthlyIrt, 2_490_000);
    assert.equal(proCloud.priceAnnualIrt, 24_900_000);
    assert.equal(proCloud.extraSeatMonthlyIrt, 250_000);
    assert.equal(proCloud.extraSeatAnnualIrt, 2_500_000);
    assert.equal(proCloud.priceMonthlyUsdCents, 4_900);
    assert.equal(proCloud.priceAnnualUsdCents, 49_000);
    assert.equal(proCloud.extraSeatMonthlyUsdCents, 500);
    assert.equal(proCloud.extraSeatAnnualUsdCents, 5_000);
    assert.equal(proCloud.priceMonthlyEurCents, 4_500);
    assert.equal(proCloud.priceAnnualEurCents, 45_000);
    assert.equal(proCloud.extraSeatMonthlyEurCents, 450);
    assert.equal(proCloud.extraSeatAnnualEurCents, 4_500);
    assert.equal(proCloud.allowsDesktopOnline, true);

    // Enterprise / Self-Hosted
    assert.equal(enterprise.code, 'enterprise');
    assert.equal(enterprise.includedSeats, 10);
    assert.equal(enterprise.maxSeats, 500);
    assert.equal(enterprise.priceMonthlyIrt, 5_900_000);
    assert.equal(enterprise.priceAnnualIrt, 59_000_000);
    assert.equal(enterprise.extraSeatMonthlyIrt, 200_000);
    assert.equal(enterprise.extraSeatAnnualIrt, 2_000_000);
    assert.equal(enterprise.priceMonthlyUsdCents, 11_900);
    assert.equal(enterprise.priceAnnualUsdCents, 119_000);
    assert.equal(enterprise.extraSeatMonthlyUsdCents, 400);
    assert.equal(enterprise.extraSeatAnnualUsdCents, 4_000);
    assert.equal(enterprise.priceMonthlyEurCents, 10_900);
    assert.equal(enterprise.priceAnnualEurCents, 109_000);
    assert.equal(enterprise.extraSeatMonthlyEurCents, 350);
    assert.equal(enterprise.extraSeatAnnualEurCents, 3_500);
  });

  it('computes exact seat pricing across IRT, USD, and EUR for base + extra seats', async () => {
    const [proLan] = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.id, 'plan_pro_lan'))
      .limit(1);
    const [proCloud] = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.id, 'plan_pro'))
      .limit(1);
    assert.ok(proLan && proCloud);

    // Pro (Offline): 13 seats = 10 base + 3 extra
    const lanIrt = computePlanSeatPricing(proLan, 13, 'IRT', 'annual');
    assert.equal(lanIrt.totalMinor, 14_900_000 + 3 * 1_500_000);
    const lanUsd = computePlanSeatPricing(proLan, 13, 'USD', 'annual');
    assert.equal(lanUsd.totalMinor, 29_000 + 3 * 3_000);
    const lanEur = computePlanSeatPricing(proLan, 13, 'EUR', 'annual');
    assert.equal(lanEur.totalMinor, 27_000 + 3 * 2_800);
    const lanUsdMonthly = computePlanSeatPricing(proLan, 13, 'USD', 'monthly');
    assert.equal(lanUsdMonthly.totalMinor, 2_900 + 3 * 300);

    // Cloud: 12 seats monthly = 10 base + 2 extra
    const cloudUsd = computePlanSeatPricing(proCloud, 12, 'USD', 'monthly');
    assert.equal(cloudUsd.totalMinor, 4_900 + 2 * 500);
    const cloudEur = computePlanSeatPricing(proCloud, 12, 'EUR', 'monthly');
    assert.equal(cloudEur.totalMinor, 4_500 + 2 * 450);
  });

  it('safely upgrades untouched legacy v1.0.x system plans without overwriting custom prices', async () => {
    // Simulate legacy Free (3 seats), legacy v1.1 Pro LAN (annual-only, 5 seats), untouched legacy Pro (890k IRT / $19 / 3 seats), plus customized Enterprise
    await db
      .update(subscriptionPlans)
      .set({ includedSeats: 3, maxSeats: 3 })
      .where(eq(subscriptionPlans.id, 'plan_free'));
    await db
      .update(subscriptionPlans)
      .set({ priceMonthlyIrt: 0, priceAnnualIrt: 9_900_000, includedSeats: 5 })
      .where(eq(subscriptionPlans.id, 'plan_pro_lan'));
    await db
      .update(subscriptionPlans)
      .set({
        priceMonthlyIrt: 890_000,
        priceAnnualIrt: 8_900_000,
        priceMonthlyUsdCents: 1900,
        includedSeats: 3,
      })
      .where(eq(subscriptionPlans.id, 'plan_pro'));
    await db
      .update(subscriptionPlans)
      .set({
        priceMonthlyIrt: 9_999_000,
        descriptionEn: 'Self-hosted Docker + PostgreSQL 17 deployment.',
      })
      .where(eq(subscriptionPlans.id, 'plan_enterprise'));

    await ensureDefaultSubscriptionPlans();

    const [free] = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.id, 'plan_free'));
    const [proLan] = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.id, 'plan_pro_lan'));
    const [pro] = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.id, 'plan_pro'));
    const [ent] = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.id, 'plan_enterprise'));

    assert.equal(free.maxSeats, 1, 'Legacy untouched Free plan upgrades to 1 seat');
    assert.equal(proLan.includedSeats, 10, 'Legacy v1.1 Pro LAN upgrades to 10 base seats');
    assert.equal(proLan.priceMonthlyIrt, 1_490_000, 'Legacy v1.1 Pro LAN upgrades to 1.49M IRT monthly');
    assert.equal(pro.includedSeats, 10, 'Legacy untouched Cloud plan upgrades to 10 base seats');
    assert.equal(pro.priceMonthlyIrt, 2_490_000, 'Legacy untouched Cloud plan upgrades to 2.49M IRT monthly');
    assert.equal(pro.priceMonthlyUsdCents, 4_900, 'Legacy untouched Cloud plan upgrades to $49 monthly');
    assert.equal(pro.priceAnnualUsdCents, 49_000, 'Legacy untouched Cloud plan upgrades to $490 annual');
    assert.equal(ent.priceMonthlyIrt, 9_999_000, 'Custom admin Enterprise price MUST be preserved');
    assert.equal(ent.badgeFa, 'توافقی', 'Enterprise badge refreshes to توافقی');
    assert.equal(ent.badgeEn, 'Custom', 'Enterprise badge refreshes to Custom');
    assert.ok(!/Docker|PostgreSQL/i.test(ent.descriptionFa), 'Enterprise FA description must omit tech stack names');
    assert.ok(!/Docker|PostgreSQL/i.test(ent.descriptionEn), 'Enterprise EN description must omit tech stack names');

    // Restore Enterprise default for cleanliness
    await db
      .update(subscriptionPlans)
      .set({ priceMonthlyIrt: 5_900_000 })
      .where(eq(subscriptionPlans.id, 'plan_enterprise'));
  });
});

describe('Pro LAN Checkout, Ed25519 Offline License & Admin Issuance', () => {
  it('supports perpetual one-time pro_lan checkout, rejects monthly, and handles optional 25% annual maintenance renewal', async () => {
    const ownerAuth = await buildResolvedAuthContext(fixtures.users.owner, fixtures.workspaces.alpha);

    // Monthly checkout must be rejected for perpetual LAN
    await assert.rejects(
      () =>
        initiateSubscriptionCheckout(
          ownerAuth,
          {
            planId: 'plan_pro_lan',
            billingCycle: 'monthly',
            provider: 'zibal',
            currency: 'IRT',
            seatCount: 10,
          },
          'http://localhost:3000',
          '127.0.0.1',
        ),
      /perpetual/i,
      'pro_lan must reject monthly subscription checkout',
    );

    // One-time perpetual checkout (13 seats = 10 base + 3 extra, perpetual + 1yr updates)
    const perpetualCheckout = await initiateSubscriptionCheckout(
      ownerAuth,
      {
        planId: 'plan_pro_lan',
        billingCycle: 'one_time',
        provider: 'zibal',
        currency: 'IRT',
        seatCount: 13,
      },
      'http://localhost:3000',
      '127.0.0.1',
    );
    assert.ok(perpetualCheckout.paymentId);
    assert.equal(perpetualCheckout.amountMinor, 14_900_000 + 3 * 1_500_000);

    const perpetualSettled = await completeSandboxSubscriptionPayment(
      perpetualCheckout.paymentId,
      'success',
      '127.0.0.1',
    );
    assert.equal(perpetualSettled.status, 'paid');

    const [updatedOwner] = await db
      .select({ desktopOnlineAccess: users.desktopOnlineAccess })
      .from(users)
      .where(eq(users.id, fixtures.users.owner));
    assert.equal(
      updatedOwner.desktopOnlineAccess,
      false,
      'pro_lan must NOT grant desktop online cloud access',
    );

    const userLicenses = await listDesktopLicensesForUser(ownerAuth);
    const latestPerpetual = userLicenses.find((l) => l.maxSeats === 13) ?? userLicenses[0];
    assert.ok(latestPerpetual, 'Perpetual pro_lan checkout must emit a 13-seat offline license key');
    assert.equal(latestPerpetual.plan, 'pro_lan');
    assert.equal(latestPerpetual.licenseModel, 'perpetual');
    assert.equal(latestPerpetual.maxSeats, 13);
    assert.ok(latestPerpetual.licenseKey.startsWith('BYL1.'));

    const verifiedPerpetual = verifySignedDesktopLicense(latestPerpetual.licenseKey);
    assert.equal(verifiedPerpetual.valid, true);
    assert.equal(verifiedPerpetual.status, 'active');
    assert.equal(verifiedPerpetual.isPerpetual, true);
    assert.equal(verifiedPerpetual.maintenanceStatus, 'active');
    assert.equal(verifiedPerpetual.payload?.maxSeats, 13);
    const includedUpdateDays =
      (new Date(latestPerpetual.updatesUntil).getTime() - new Date(latestPerpetual.issuedAt).getTime()) /
      86400_000;
    assert.ok(
      includedUpdateDays >= 360 && includedUpdateDays <= 370,
      `Perpetual pro_lan license should include ~365 days of updates (got ${includedUpdateDays.toFixed(1)})`,
    );

    // Optional annual updates & support renewal (25% of perpetual total, extends updatesUntil by +365 days)
    const renewalCheckout = await initiateSubscriptionCheckout(
      ownerAuth,
      {
        planId: 'plan_pro_lan',
        billingCycle: 'annual',
        checkoutMode: 'maintenance_renewal',
        provider: 'zibal',
        currency: 'IRT',
        seatCount: 13,
      },
      'http://localhost:3000',
      '127.0.0.1',
    );
    const expectedRenewal = Math.round((14_900_000 + 3 * 1_500_000) * 0.25);
    assert.equal(renewalCheckout.amountMinor, expectedRenewal);

    const renewalSettled = await completeSandboxSubscriptionPayment(
      renewalCheckout.paymentId,
      'success',
      '127.0.0.1',
    );
    assert.equal(renewalSettled.status, 'paid');

    const afterRenewal = await listDesktopLicensesForUser(ownerAuth);
    const renewedLicense = afterRenewal[0];
    assert.equal(renewedLicense.licenseModel, 'perpetual');
    const extendedDays =
      (new Date(renewedLicense.updatesUntil).getTime() - new Date(latestPerpetual.updatesUntil).getTime()) /
      86400_000;
    assert.ok(
      extendedDays >= 364 && extendedDays <= 366,
      `Maintenance renewal should extend updatesUntil by ~365 days (got ${extendedDays.toFixed(1)})`,
    );
  });

  it('rejects tampered signatures, wrong machineId, keeps perpetual licenses unlocked forever, and handles legacy subscription expiry', () => {
    const now = new Date('2026-06-01T12:00:00Z');
    const exp = new Date(now.getTime() + 10 * 86400_000);
    const perpetual = issueSignedDesktopLicense({
      plan: 'pro_lan',
      licenseModel: 'perpetual',
      maxSeats: 12,
      updatesUntil: exp,
      graceDays: 14,
      licenseeEmail: 'office@acme.test',
      orgName: 'Acme Office',
      machineId: 'BYM-AAAA-BBBB-CCCC',
    });

    // Valid perpetual license on bound machine before maintenance ends
    const perpOk = verifySignedDesktopLicense(perpetual.licenseKey, {
      expectedMachineId: 'BYM-AAAA-BBBB-CCCC',
      now,
    });
    assert.equal(perpOk.valid, true);
    assert.equal(perpOk.status, 'active');
    assert.equal(perpOk.isPerpetual, true);
    assert.equal(perpOk.maintenanceStatus, 'active');

    // 400 days after maintenance ends -> perpetual app & LAN NEVER lock out
    const farFuture = new Date(exp.getTime() + 400 * 86400_000);
    const perpAfter = resolveDesktopEntitlementFromConfig(
      { licenseKey: perpetual.licenseKey },
      'BYM-AAAA-BBBB-CCCC',
      { now: farFuture },
    );
    assert.equal(perpAfter.licenseStatus, 'active');
    assert.equal(perpAfter.isPerpetual, true);
    assert.equal(perpAfter.maintenanceStatus, 'expired');
    assert.equal(perpAfter.tier, 'pro_lan');
    assert.equal(perpAfter.maxSeats, 12);
    assert.equal(perpAfter.lanAllowed, true);
    assert.equal(perpAfter.licenseError, null);

    // Legacy subscription token preserves exact historical grace + expiry fallback semantics
    const issued = issueSignedDesktopLicense({
      plan: 'pro_lan',
      licenseModel: 'subscription',
      maxSeats: 12,
      expiresAt: exp,
      graceDays: 14,
      licenseeEmail: 'office@acme.test',
      orgName: 'Acme Office',
      machineId: 'BYM-AAAA-BBBB-CCCC',
    });

    // Valid on bound machine before expiry
    const ok = verifySignedDesktopLicense(issued.licenseKey, {
      expectedMachineId: 'BYM-AAAA-BBBB-CCCC',
      now,
    });
    assert.equal(ok.valid, true);
    assert.equal(ok.status, 'active');

    // Wrong machineId rejected
    const wrongMachine = verifySignedDesktopLicense(issued.licenseKey, {
      expectedMachineId: 'BYM-9999-8888-7777',
      now,
    });
    assert.equal(wrongMachine.valid, false);
    assert.equal(wrongMachine.status, 'invalid');

    // Tampered payload rejected
    const parts = issued.licenseKey.split('.');
    const tamperedPayload = Buffer.from(
      JSON.stringify({ ...issued.payload, maxSeats: 500 }),
      'utf8',
    ).toString('base64url');
    const tampered = verifySignedDesktopLicense(`${parts[0]}.${tamperedPayload}.${parts[2]}`, {
      expectedMachineId: 'BYM-AAAA-BBBB-CCCC',
      now,
    });
    assert.equal(tampered.valid, false);
    assert.equal(tampered.status, 'invalid');

    // 5 days after expiry -> inside 14-day grace period (LAN still allowed!)
    const duringGrace = new Date(exp.getTime() + 5 * 86400_000);
    const graceCheck = verifySignedDesktopLicense(issued.licenseKey, {
      expectedMachineId: 'BYM-AAAA-BBBB-CCCC',
      now: duringGrace,
    });
    assert.equal(graceCheck.valid, true);
    assert.equal(graceCheck.status, 'grace');
    assert.equal(graceCheck.graceDaysRemaining, 9);

    const graceEnt = resolveDesktopEntitlementFromConfig(
      { licenseKey: issued.licenseKey },
      'BYM-AAAA-BBBB-CCCC',
      { now: duringGrace },
    );
    assert.equal(graceEnt.lanAllowed, true);
    assert.equal(graceEnt.maxSeats, 12);

    // 20 days after expiry -> post-grace expired, falls back to Free Solo (non-destructive)
    const afterGrace = new Date(exp.getTime() + 20 * 86400_000);
    const expiredEnt = resolveDesktopEntitlementFromConfig(
      { licenseKey: issued.licenseKey },
      'BYM-AAAA-BBBB-CCCC',
      { now: afterGrace },
    );
    assert.equal(expiredEnt.licenseStatus, 'expired');
    assert.equal(expiredEnt.tier, 'free_solo');
    assert.equal(expiredEnt.maxSeats, 1);
    assert.equal(expiredEnt.lanAllowed, false);

    // Grandfathered install after legacy Pro LAN license expires falls back to grandfathered seats, not 1
    const gfExpiredEnt = resolveDesktopEntitlementFromConfig(
      { licenseKey: issued.licenseKey, grandfatheredSeats: 3 },
      'BYM-AAAA-BBBB-CCCC',
      { now: afterGrace },
    );
    assert.equal(gfExpiredEnt.licenseStatus, 'expired');
    assert.equal(gfExpiredEnt.tier, 'grandfathered_lan');
    assert.equal(gfExpiredEnt.maxSeats, 3);
    assert.equal(gfExpiredEnt.lanAllowed, true);
  });

  it('supports Platform Admin manual issuance and listing of offline licenses', async () => {
    const adminAuth = await buildResolvedAuthContext(fixtures.users.admin, fixtures.workspaces.alpha);
    const issued = await issueAdminDesktopLicense(
      adminAuth,
      {
        plan: 'pro_lan',
        maxSeats: 15,
        durationDays: 365,
        licenseeEmail: 'wire-transfer@client.test',
        orgName: 'Pars Distribution',
      },
      '127.0.0.1',
    );
    assert.equal(issued.maxSeats, 15);
    assert.ok(issued.licenseKey.startsWith('BYL1.'));

    const all = await listAllDesktopLicensesForAdmin();
    assert.ok(all.some((l) => l.licId === issued.licId));
  });
});

describe('Desktop LAN Lock, Grandfathering & Concurrent Session Limits', () => {
  it('locks LAN on fresh Free Solo (1 seat), preserves grandfathering (2-3 seats), and unlocks with Pro LAN key', async () => {
    process.env.BRANDYAR_EDITION = 'desktop';
    const cfgPath = getDesktopConfigPath();
    if (fs.existsSync(cfgPath)) fs.unlinkSync(cfgPath);

    // Fresh install (1 active user) => Free Solo, LAN locked
    const soloEnt = getDesktopEntitlement(1);
    assert.equal(soloEnt.tier, 'free_solo');
    assert.equal(soloEnt.maxSeats, 1);
    assert.equal(soloEnt.lanAllowed, false);
    assert.equal(getDesktopMaxSeats(1), 1);

    await assert.rejects(
      () => toggleDesktopLanSharing(true, 3000),
      (err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        const code = (err as { code?: string })?.code;
        return code === 'LAN_LICENSE_REQUIRED' || /Pro LAN|license/i.test(msg);
      },
      'Enabling LAN on Free Solo without license must throw LAN_LICENSE_REQUIRED',
    );

    // Activate valid Pro LAN license bound to this machine ID
    const machineId = getDesktopMachineId();
    const key = issueSignedDesktopLicense({
      plan: 'pro_lan',
      maxSeats: 10,
      durationDays: 365,
      licenseeEmail: 'lan@office.test',
      orgName: 'Office Team',
      machineId,
    });
    const activated = applyDesktopLicenseKey(key.licenseKey);
    assert.equal(activated.tier, 'pro_lan');
    assert.equal(activated.maxSeats, 10);
    assert.equal(activated.lanAllowed, true);
    assert.equal(getDesktopMaxSeats(1), 10);

    const enabledRes = await toggleDesktopLanSharing(true, 3000);
    assert.equal(enabledRes.lanEnabled, true);

    // Remove license -> reverts safely to Solo and disables LAN entitlement
    removeDesktopLicenseKey();
    assert.equal(getDesktopEntitlement(1).lanAllowed, false);

    // Simulate pre-existing v1.0.9 desktop install with 3 active users -> grandfathered
    if (fs.existsSync(cfgPath)) fs.unlinkSync(cfgPath);
    writeDesktopConfigFile({ lanEnabled: true, grandfatheredSeats: undefined });
    const gfEnt = getDesktopEntitlement(3);
    assert.equal(gfEnt.isGrandfathered, true);
    assert.equal(gfEnt.tier, 'grandfathered_lan');
    assert.equal(gfEnt.maxSeats, 3);
    assert.equal(gfEnt.lanAllowed, true);

    // Even after 1 user leaves (2 active), persisted grandfatheredSeats stays 3
    assert.equal(getDesktopMaxSeats(2), 3);

    // Clean up config file
    assert.ok(tempDir.length > 0);
    if (fs.existsSync(cfgPath)) fs.unlinkSync(cfgPath);
    process.env.BRANDYAR_EDITION = 'cloud';
  });

  it('enforces max 1 concurrent session/user on Desktop and 2 on Cloud while preserving same-device rotation', async () => {
    const userId = fixtures.users.salesRep1;
    const wsId = fixtures.workspaces.alpha;

    const countActive = async () => {
      const rows = await db
        .select({ id: sessions.id, deviceId: sessions.deviceId })
        .from(sessions)
        .where(and(eq(sessions.userId, userId), gt(sessions.expiresAt, new Date())));
      return rows;
    };

    // Desktop mode: max 1 active session per user
    await db.delete(sessions).where(eq(sessions.userId, userId));
    process.env.BRANDYAR_EDITION = 'desktop';
    assert.equal(getMaxConcurrentSessionsPerUser(), 1);

    await createSession(userId, wsId, { deviceId: 'dev_desktop_A', userAgent: 'UA-A' });
    assert.equal((await countActive()).length, 1);

    await createSession(userId, wsId, { deviceId: 'dev_desktop_B', userAgent: 'UA-B' });
    const deskRows = await countActive();
    assert.equal(deskRows.length, 1, 'Desktop must evict previous device session (max 1)');
    assert.equal(deskRows[0].deviceId, 'dev_desktop_B');

    // Cloud mode: max 2 active sessions per user
    await db.delete(sessions).where(eq(sessions.userId, userId));
    process.env.BRANDYAR_EDITION = 'cloud';
    assert.equal(getMaxConcurrentSessionsPerUser(), 2);

    await createSession(userId, wsId, { deviceId: 'dev_cloud_1', userAgent: 'UA-1' });
    await createSession(userId, wsId, { deviceId: 'dev_cloud_2', userAgent: 'UA-2' });
    assert.equal((await countActive()).length, 2);

    // Same-device rotation must NOT evict dev_cloud_1
    await createSession(userId, wsId, { deviceId: 'dev_cloud_2', userAgent: 'UA-2' });
    let cloudRows = await countActive();
    assert.equal(cloudRows.length, 2);
    assert.ok(cloudRows.some((r) => r.deviceId === 'dev_cloud_1'));
    assert.ok(cloudRows.some((r) => r.deviceId === 'dev_cloud_2'));

    // Third distinct device evicts oldest (dev_cloud_1)
    await createSession(userId, wsId, { deviceId: 'dev_cloud_3', userAgent: 'UA-3' });
    cloudRows = await countActive();
    assert.equal(cloudRows.length, 2, 'Cloud must cap active sessions at 2');
    assert.ok(
      cloudRows.some((r) => r.deviceId === 'dev_cloud_3'),
      'Newest session must remain active',
    );
    assert.ok(
      !cloudRows.some((r) => r.deviceId === 'dev_cloud_1'),
      'Oldest session must be evicted when 3rd device signs in',
    );

    // Quick sanity check on random crypto import usage
    assert.ok(crypto.randomBytes(4).length === 4);
  });

  it('enforces tier-based module gating (Free Solo vs Pro LAN / Grandfathered vs Cloud)', () => {
    const cfgPath = getDesktopConfigPath();
    if (fs.existsSync(cfgPath)) fs.unlinkSync(cfgPath);

    // Desktop Free Solo
    process.env.BRANDYAR_EDITION = 'desktop';
    const soloEnt = getDesktopEntitlement(1);
    assert.equal(soloEnt.tier, 'free_solo');
    assert.equal(isModuleAllowedInEdition('crm', 'desktop', soloEnt), true);
    assert.equal(isModuleAllowedInEdition('sales', 'desktop', soloEnt), true);
    assert.equal(isModuleAllowedInEdition('inventory', 'desktop', soloEnt), true);
    assert.equal(isModuleAllowedInEdition('finance', 'desktop', soloEnt), true);
    assert.equal(isModuleAllowedInEdition('projects', 'desktop', soloEnt), false);
    assert.equal(isModuleAllowedInEdition('hr', 'desktop', soloEnt), false);
    assert.equal(isModuleAllowedInEdition('automation', 'desktop', soloEnt), false);
    assert.equal(isModuleAllowedInEdition('marketing', 'desktop', soloEnt), false);
    assert.equal(isModuleAllowedInEdition('website', 'desktop', soloEnt), false);
    assert.deepEqual(getProLanLockedModules(soloEnt), [
      'projects',
      'hr',
      'automation',
      'marketing',
    ]);

    // Desktop Grandfathered (v1.0.9 with 3 active users) -> internal ERP unlocked, website still cloud-only
    const gfEnt = getDesktopEntitlement(3);
    assert.equal(gfEnt.tier, 'grandfathered_lan');
    assert.equal(isModuleAllowedInEdition('projects', 'desktop', gfEnt), true);
    assert.equal(isModuleAllowedInEdition('hr', 'desktop', gfEnt), true);
    assert.equal(isModuleAllowedInEdition('automation', 'desktop', gfEnt), true);
    assert.equal(isModuleAllowedInEdition('marketing', 'desktop', gfEnt), true);
    assert.equal(isModuleAllowedInEdition('website', 'desktop', gfEnt), false);
    assert.deepEqual(getProLanLockedModules(gfEnt), []);

    // Desktop Pro LAN -> internal ERP unlocked, website still cloud-only
    const machineId = getDesktopMachineId();
    const issued = issueSignedDesktopLicense({
      plan: 'pro_lan',
      maxSeats: 10,
      durationDays: 365,
      licenseeEmail: 'team@lan.test',
      orgName: 'LAN Corp',
      machineId,
    });
    const proLanEnt = resolveDesktopEntitlementFromConfig(
      { licenseKey: issued.licenseKey },
      machineId,
    );
    assert.equal(isModuleAllowedInEdition('projects', 'desktop', proLanEnt), true);
    assert.equal(isModuleAllowedInEdition('hr', 'desktop', proLanEnt), true);
    assert.equal(isModuleAllowedInEdition('automation', 'desktop', proLanEnt), true);
    assert.equal(isModuleAllowedInEdition('marketing', 'desktop', proLanEnt), true);
    assert.equal(isModuleAllowedInEdition('website', 'desktop', proLanEnt), false);

    // Cloud edition unlocks every module including website
    process.env.BRANDYAR_EDITION = 'cloud';
    assert.equal(isModuleAllowedInEdition('projects', 'cloud'), true);
    assert.equal(isModuleAllowedInEdition('website', 'cloud'), true);
    assert.deepEqual(getProLanLockedModules(), []);

    if (fs.existsSync(cfgPath)) fs.unlinkSync(cfgPath);
  });

  it('verifies BYL1 offline licenses using baked build-time public key fallback without private key', () => {
    const prevPriv = process.env.BRANDYAR_LICENSE_PRIVATE_KEY;
    const prevPub = process.env.BRANDYAR_LICENSE_PUBLIC_KEY;
    const g = globalThis as { __BRANDYAR_BAKED_LICENSE_PUBLIC_KEY__?: string };
    const prevBaked = g.__BRANDYAR_BAKED_LICENSE_PUBLIC_KEY__;

    try {
      const pairA = crypto.generateKeyPairSync('ed25519');
      const pairB = crypto.generateKeyPairSync('ed25519');
      const privAPem = pairA.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
      const pubAPem = pairA.publicKey.export({ type: 'spki', format: 'pem' }).toString();
      const privBPem = pairB.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

      // Issue license on server with pairA
      process.env.BRANDYAR_LICENSE_PRIVATE_KEY = privAPem;
      delete process.env.BRANDYAR_LICENSE_PUBLIC_KEY;
      const issuedA = issueSignedDesktopLicense({
        plan: 'pro_lan',
        maxSeats: 8,
        durationDays: 365,
        licenseeEmail: 'buyer@company.test',
        orgName: 'Buyer Co',
      });

      // Issue rogue license with pairB
      process.env.BRANDYAR_LICENSE_PRIVATE_KEY = privBPem;
      const issuedB = issueSignedDesktopLicense({
        plan: 'pro_lan',
        maxSeats: 8,
        durationDays: 365,
        licenseeEmail: 'rogue@company.test',
        orgName: 'Rogue Co',
      });

      // Simulate air-gapped Desktop sidecar: NO env vars, ONLY baked public key A
      delete process.env.BRANDYAR_LICENSE_PRIVATE_KEY;
      delete process.env.BRANDYAR_LICENSE_PUBLIC_KEY;
      g.__BRANDYAR_BAKED_LICENSE_PUBLIC_KEY__ = pubAPem;

      const checkValid = verifySignedDesktopLicense(issuedA.licenseKey);
      assert.equal(checkValid.valid, true);
      assert.equal(checkValid.payload?.maxSeats, 8);

      const checkForged = verifySignedDesktopLicense(issuedB.licenseKey);
      assert.equal(checkForged.valid, false);
      assert.equal(checkForged.status, 'invalid');
    } finally {
      if (prevPriv === undefined) delete process.env.BRANDYAR_LICENSE_PRIVATE_KEY;
      else process.env.BRANDYAR_LICENSE_PRIVATE_KEY = prevPriv;
      if (prevPub === undefined) delete process.env.BRANDYAR_LICENSE_PUBLIC_KEY;
      else process.env.BRANDYAR_LICENSE_PUBLIC_KEY = prevPub;
      if (prevBaked === undefined) delete g.__BRANDYAR_BAKED_LICENSE_PUBLIC_KEY__;
      else g.__BRANDYAR_BAKED_LICENSE_PUBLIC_KEY__ = prevBaked;
    }
  });
});
