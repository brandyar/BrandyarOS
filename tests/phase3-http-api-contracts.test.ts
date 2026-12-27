/**
 * Phase 3: HTTP / API & Middleware Contract Tests
 *
 * Runs against an isolated Express server on loopback port 0 backed by ephemeral PGlite
 * inside os.tmpdir(). Never touches port 3000 or live PostgreSQL.
 *
 * Covers docs/QA_TESTING_ROADMAP.md Phase 3:
 *  1. Auth & Sessions (register, login, wrong password, logout/revoke, expired/forged cookie, change password)
 *  2. RBAC & Permission Middleware (401 unauthenticated, 403 viewer on write endpoints)
 *  3. Rate Limiting (login & invite rate limiters trigger 429 + Retry-After)
 *  4. Input Validation (malformed JSON, missing fields, wrong types, negative amounts -> 400, never 500)
 *  5. Smoke Tests across all 10 key API domains (CRM/Sales, Finance, Tasks, Projects, Treasury, HR, Inventory, Website, Billing, Desktop)
 */

import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import {
  enforceIsolatedPgliteEnv,
  seedSecurityMatrixFixtures,
  teardownIsolatedTestDb,
  type SecurityTestFixtures,
} from './helpers/pgliteHarness.ts';

// Enforce isolated PGlite BEFORE importing server/db modules
enforceIsolatedPgliteEnv();

import { CookieClient, startIsolatedHttpServer, type IsolatedHttpServer } from './helpers/httpTestServer.ts';

describe('Phase 3: HTTP / API & Middleware Contract Tests (Isolated Express + PGlite)', () => {
  let fixtures: SecurityTestFixtures;
  let httpSrv: IsolatedHttpServer;
  let ownerClient: CookieClient;
  let viewerClient: CookieClient;

  before(async () => {
    fixtures = await seedSecurityMatrixFixtures();
    httpSrv = await startIsolatedHttpServer();

    ownerClient = new CookieClient(httpSrv.baseUrl, '10.30.0.1');
    const ownerLogin = await ownerClient.request('POST', '/api/auth/login', {
      body: { email: 'owner@alpha.test', password: 'TestPass!2026' },
    });
    assert.equal(ownerLogin.status, 200, `Owner login failed: ${JSON.stringify(ownerLogin.data)}`);

    viewerClient = new CookieClient(httpSrv.baseUrl, '10.30.0.2');
    const viewerLogin = await viewerClient.request('POST', '/api/auth/login', {
      body: { email: 'viewer@alpha.test', password: 'TestPass!2026' },
    });
    assert.equal(viewerLogin.status, 200, `Viewer login failed: ${JSON.stringify(viewerLogin.data)}`);
  });

  after(async () => {
    await httpSrv.close();
    await teardownIsolatedTestDb();
  });

  // =========================================================================
  // 1. Auth & Session Lifecycle
  // =========================================================================
  describe('1. Auth & Session Lifecycle (authRoutes.ts)', () => {
    it('supports registration, login, wrong-password rejection, password change, logout revocation, and blocks forged/expired cookies', async () => {
      const client = new CookieClient(httpSrv.baseUrl, '10.30.1.1');

      // 1a. Register a new account with German locale
      const reg = await client.request<{ user?: { email: string }; workspace?: { config?: { locale: string } } }>(
        'POST',
        '/api/auth/register',
        {
          body: {
            fullName: 'Phase3 Tester',
            email: 'phase3.new@brandyar.test',
            password: 'InitialPass!2026',
            organizationName: 'Phase3 GmbH',
            workspaceName: 'Berlin HQ',
            countryCode: 'DE',
            locale: 'de',
            includeDemoData: false,
          },
        },
      );
      assert.equal(reg.status, 201, `Register failed: ${JSON.stringify(reg.data)}`);
      assert.equal(reg.data.user?.email, 'phase3.new@brandyar.test');

      // Verify security headers are set on API responses
      assert.equal(reg.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(reg.headers.get('cache-control'), 'no-store');

      // 1b. Session check succeeds with active cookie
      const sessOk = await client.request<{ authenticated?: boolean; user?: { email: string } }>(
        'GET',
        '/api/auth/session',
      );
      assert.equal(sessOk.status, 200);
      assert.equal(sessOk.data.user?.email, 'phase3.new@brandyar.test');

      // 1c. Change password
      const changePw = await client.request('POST', '/api/account/change-password', {
        body: {
          currentPassword: 'InitialPass!2026',
          newPassword: 'UpdatedPass!2026',
          revokeOtherSessions: true,
        },
      });
      assert.equal(changePw.status, 200, `Change password failed: ${JSON.stringify(changePw.data)}`);

      // 1d. Logout revokes session server-side
      const savedCookie = client.getCookieHeader();
      const logout = await client.request('POST', '/api/auth/logout');
      assert.equal(logout.status, 200);

      // Replaying the revoked session cookie must fail with 401
      const replayClient = new CookieClient(httpSrv.baseUrl, '10.30.1.2');
      const replayRes = await replayClient.request('GET', '/api/auth/session', {
        headers: { Cookie: savedCookie },
      });
      assert.equal(replayRes.status, 401);

      // 1e. Old password must fail with 401
      const wrongPw = await client.request('POST', '/api/auth/login', {
        body: { email: 'phase3.new@brandyar.test', password: 'InitialPass!2026' },
      });
      assert.equal(wrongPw.status, 401);

      // 1f. New password must succeed
      const goodLogin = await client.request('POST', '/api/auth/login', {
        body: { email: 'phase3.new@brandyar.test', password: 'UpdatedPass!2026' },
      });
      assert.equal(goodLogin.status, 200);

      // 1g. Forged / garbage cookie is rejected with 401
      const forgedClient = new CookieClient(httpSrv.baseUrl, '10.30.1.3');
      forgedClient.setCookie('brandyar_session', 'forged_invalid_token_1234567890');
      const forgedRes = await forgedClient.request('GET', '/api/auth/session');
      assert.equal(forgedRes.status, 401);

      // 1h. Expired session in DB is rejected with 401
      const { db } = await import('../src/db/index.ts');
      const { sessions } = await import('../src/db/schema.ts');
      const { eq } = await import('drizzle-orm');
      const { createSession } = await import('../src/server/auth.ts');
      const expiredRaw = await createSession(
        fixtures.users.owner,
        fixtures.workspaces.alpha,
        { ipAddress: '10.30.1.4', userAgent: 'qa-test', deviceId: 'dev_expired' },
      );
      await db
        .update(sessions)
        .set({ expiresAt: new Date(Date.now() - 60_000) })
        .where(eq(sessions.deviceId, 'dev_expired'));

      const expiredClient = new CookieClient(httpSrv.baseUrl, '10.30.1.4');
      expiredClient.setCookie('brandyar_session', expiredRaw);
      const expiredRes = await expiredClient.request('GET', '/api/auth/session');
      assert.equal(expiredRes.status, 401);
    });
  });

  // =========================================================================
  // 2. RBAC & Permission Middleware (401 & 403)
  // =========================================================================
  describe('2. RBAC & Permission Middleware', () => {
    it('returns 401 for unauthenticated requests to protected workspace endpoints', async () => {
      const anon = new CookieClient(httpSrv.baseUrl, '10.30.2.1');
      const endpoints: Array<[string, string]> = [
        ['GET', '/api/workspace'],
        ['GET', '/api/workspace/search?q=test'],
        ['POST', '/api/workspace/parties'],
        ['POST', '/api/workspace/tasks'],
        ['POST', '/api/workspace/finance/invoices'],
        ['GET', '/api/workspace/finance/treasury'],
        ['GET', '/api/account/sessions'],
      ];

      for (const [method, endpoint] of endpoints) {
        const res = await anon.request(method, endpoint, {
          body: method === 'POST' ? {} : undefined,
        });
        assert.equal(res.status, 401, `Expected 401 for unauthenticated ${method} ${endpoint}, got ${res.status}`);
      }
    });

    it('returns 403 when a viewer attempts write mutations across protected modules', async () => {
      const writeAttempts: Array<[string, string, Record<string, unknown>]> = [
        [
          'POST',
          '/api/workspace/parties',
          { nameFa: 'مشتری', nameEn: 'Forbidden Client', roles: ['customer'] },
        ],
        [
          'POST',
          '/api/workspace/tasks',
          { title: 'Viewer Forbidden Task' },
        ],
        [
          'POST',
          '/api/workspace/catalog',
          { sku: 'FORB-1', nameFa: 'کالا', nameEn: 'Forbidden SKU', unitPriceUsd: 10 },
        ],
        [
          'POST',
          '/api/workspace/finance/invoices',
          { partyId: fixtures.parties.sales1, lines: [{ description: 'Item', quantity: 1, unitPriceUsd: 10 }] },
        ],
        [
          'POST',
          '/api/workspace/hr/employees',
          { nameFa: 'کارمند', nameEn: 'Forbidden Employee', roleFa: 'کارمند', roleEn: 'Staff' },
        ],
        [
          'PATCH',
          '/api/workspace/settings',
          { nameEn: 'Hacked Name' },
        ],
      ];

      for (const [method, endpoint, body] of writeAttempts) {
        const res = await viewerClient.request(method, endpoint, { body });
        assert.equal(
          res.status,
          403,
          `Expected 403 for viewer ${method} ${endpoint}, got ${res.status}: ${JSON.stringify(res.data)}`,
        );
      }

      // Cross-site CSRF Origin must also be rejected with 403 even for an authenticated Owner
      const csrfAttempt = await ownerClient.request('POST', '/api/workspace/tasks', {
        headers: { Origin: 'https://evil-attacker.example' },
        body: { title: 'CSRF Attack Task' },
      });
      assert.equal(csrfAttempt.status, 403, 'Expected 403 for cross-site Origin header');
    });
  });

  // =========================================================================
  // 3. Rate Limiting (rateLimit.ts)
  // =========================================================================
  describe('3. Rate Limiting on Sensitive Auth Endpoints', () => {
    it('enforces loginRateLimit (429 + Retry-After) after threshold on /api/auth/login', async () => {
      const attacker = new CookieClient(httpSrv.baseUrl, '10.30.3.99');
      let hit429 = false;
      let retryAfterHeader: string | null = null;

      // loginRateLimit maxRequests is 15 per IP
      for (let i = 0; i < 18; i++) {
        const res = await attacker.request('POST', '/api/auth/login', {
          body: { email: 'nobody@alpha.test', password: 'wrong' },
        });
        if (res.status === 429) {
          hit429 = true;
          retryAfterHeader = res.headers.get('retry-after');
          break;
        }
        assert.equal(res.status, 401);
      }

      assert.equal(hit429, true, 'Expected /api/auth/login to trigger 429 rate limit');
      assert.ok(retryAfterHeader && Number(retryAfterHeader) >= 1, 'Expected valid Retry-After header');
    });

    it('enforces inviteRateLimit (429 + Retry-After) on /api/auth/invite/:token', async () => {
      const prober = new CookieClient(httpSrv.baseUrl, '10.30.3.100');
      let hit429 = false;

      // inviteRateLimit maxRequests is 25 per IP
      for (let i = 0; i < 28; i++) {
        const res = await prober.request('GET', '/api/auth/invite/nonexistenttoken123456');
        if (res.status === 429) {
          hit429 = true;
          assert.ok(Number(res.headers.get('retry-after')) >= 1);
          break;
        }
        assert.ok(res.status === 400 || res.status === 404);
      }

      assert.equal(hit429, true, 'Expected /api/auth/invite/:token to trigger 429 rate limit');
    });
  });

  // =========================================================================
  // 4. Input Validation (400 instead of 500)
  // =========================================================================
  describe('4. Input Validation & Malformed Payload Handling', () => {
    it('returns clean 400 (never 500) on invalid JSON, missing fields, wrong types, and negative amounts/quantities', async () => {
      // Malformed JSON syntax
      const badJson = await ownerClient.request('POST', '/api/workspace/parties', {
        rawBody: '{"nameEn": "broken json',
      });
      assert.equal(badJson.status, 400);

      // Unknown API endpoint returns clean 404 JSON
      const notFound = await ownerClient.request('GET', '/api/workspace/does-not-exist-xyz');
      assert.equal(notFound.status, 404);

      const invalidCases: Array<[string, string, Record<string, unknown>]> = [
        // Missing required party name
        ['POST', '/api/workspace/parties', { email: 'not-an-email', roles: ['customer'] }],
        // Negative deal value
        ['POST', '/api/workspace/deals', { partyId: fixtures.parties.sales1, titleEn: 'Bad Deal', valueUsd: -500 }],
        // Negative quantity & unit price on quote
        [
          'POST',
          '/api/workspace/finance/quotes',
          {
            partyId: fixtures.parties.sales1,
            lines: [{ description: 'Bad line', quantity: -2, unitPriceUsd: -100 }],
          },
        ],
        // Empty lines on manual invoice
        [
          'POST',
          '/api/workspace/finance/invoices',
          { partyId: fixtures.parties.sales1, lines: [] },
        ],
        // Negative payment amount
        [
          'POST',
          `/api/workspace/invoices/${fixtures.invoices.sales1}/payments`,
          { amountUsd: -50, method: 'bank_transfer' },
        ],
        // Negative expense amount
        [
          'POST',
          '/api/workspace/finance/expenses',
          { titleEn: 'Bad Expense', amountUsd: -10, category: 'ops' },
        ],
        // Negative unit price in catalog
        [
          'POST',
          '/api/workspace/catalog',
          {
            sku: 'BAD-NEG',
            nameFa: 'کالا',
            nameEn: 'Bad Item',
            itemType: 'PHYSICAL_PRODUCT',
            unitPriceUsd: -25,
          },
        ],
        // Wrong type for task title
        [
          'POST',
          '/api/workspace/tasks',
          { title: 12345 as unknown as string },
        ],
        // Invalid registration email / short password
        [
          'POST',
          '/api/auth/register',
          { fullName: 'A', email: 'bad', password: '123', workspaceName: 'X' },
        ],
      ];

      for (const [method, endpoint, body] of invalidCases) {
        const res = await ownerClient.request(method, endpoint, { body });
        assert.equal(
          res.status,
          400,
          `Expected 400 for invalid payload on ${method} ${endpoint}, got ${res.status}: ${JSON.stringify(res.data)}`,
        );
      }
    });
  });

  // =========================================================================
  // 5. Key Route Domain Smoke Tests
  // =========================================================================
  describe('5. Smoke Tests Across All Key Route Modules', () => {
    it('serves healthy responses across public, workspace, CRM/Sales, Finance, Tasks, Projects, Treasury, HR, Inventory, Website, Billing, and Desktop endpoints', async () => {
      // Health & i18n public endpoints (verify all 5 built-in languages exist!)
      const health = await ownerClient.request<{ ok?: boolean; dbDriver?: string }>('GET', '/api/health');
      assert.equal(health.status, 200);
      assert.equal(health.data.ok, true);
      assert.equal(health.data.dbDriver, 'pglite');

      const langs = await ownerClient.request<{ languages?: Array<{ code: string }> }>('GET', '/api/i18n/languages');
      assert.equal(langs.status, 200);
      const codes = new Set((langs.data.languages ?? []).map((l) => l.code));
      for (const expected of ['fa', 'en', 'de', 'it', 'es']) {
        assert.ok(codes.has(expected), `Expected built-in language "${expected}" in /api/i18n/languages`);
      }

      // 1. CRM / Sales / Core Workspace
      const ws = await ownerClient.request('GET', '/api/workspace');
      assert.equal(ws.status, 200);
      const search = await ownerClient.request('GET', '/api/workspace/search?q=Sales');
      assert.equal(search.status, 200);

      // 2. Tasks
      const taskCreate = await ownerClient.request<{ workspaceTask?: { id: string } }>('POST', '/api/workspace/tasks', {
        body: { title: 'Phase 3 Smoke Task', priority: 'medium' },
      });
      assert.equal(taskCreate.status, 201, `Task create failed: ${JSON.stringify(taskCreate.data)}`);

      // 3. Projects
      const projCreate = await ownerClient.request('POST', '/api/workspace/projects', {
        body: {
          titleFa: 'پروژه تست',
          titleEn: 'Phase 3 Smoke Project',
          partyId: fixtures.parties.sales1,
          hourlyRateUsd: 100,
        },
      });
      assert.equal(projCreate.status, 201, `Project create failed: ${JSON.stringify(projCreate.data)}`);

      // 4. Inventory
      const skuCreate = await ownerClient.request('POST', '/api/workspace/catalog', {
        body: {
          sku: 'SMK-SKU-01',
          nameFa: 'کالای تست',
          nameEn: 'Smoke SKU',
          itemType: 'PHYSICAL_PRODUCT',
          unitPriceUsd: 49.99,
          trackInventory: true,
          stockOnHand: 15,
        },
      });
      assert.equal(skuCreate.status, 201, `Catalog create failed: ${JSON.stringify(skuCreate.data)}`);

      // 5. Finance
      const quoteCreate = await ownerClient.request('POST', '/api/workspace/finance/quotes', {
        body: {
          partyId: fixtures.parties.sales1,
          lines: [{ description: 'Smoke Retainer', quantity: 1, unitPriceUsd: 120 }],
        },
      });
      assert.equal(quoteCreate.status, 201, `Quote create failed: ${JSON.stringify(quoteCreate.data)}`);

      // 6. Treasury & Tax Compliance
      const treasury = await ownerClient.request('GET', '/api/workspace/finance/treasury');
      assert.equal(treasury.status, 200);
      const taxCompliance = await ownerClient.request('GET', '/api/workspace/finance/tax-compliance');
      assert.equal(taxCompliance.status, 200);

      // 7. HR
      const deptCreate = await ownerClient.request('POST', '/api/workspace/hr/departments', {
        body: { nameFa: 'فنی', nameEn: 'Engineering Smoke', code: 'ENG-SMK' },
      });
      assert.equal(deptCreate.status, 201, `HR department create failed: ${JSON.stringify(deptCreate.data)}`);

      // 8. Website
      const webOverview = await ownerClient.request('GET', '/api/workspace/website/overview');
      assert.equal(webOverview.status, 200);

      // 9. Billing
      const plans = await ownerClient.request('GET', '/api/billing/plans');
      assert.equal(plans.status, 200);
      const publicPlans = await ownerClient.request('GET', '/api/public/billing/plans');
      assert.equal(publicPlans.status, 200);

      // 10. Desktop / Runtime
      const runtime = await ownerClient.request<{ edition?: string; dbDriver?: string }>('GET', '/api/system/runtime');
      assert.equal(runtime.status, 200);
      assert.equal(runtime.data.dbDriver, 'pglite');
    });
  });
});
