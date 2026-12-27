/**
 * Phase 7: Pure Frontend Logic Unit Tests (No Browser / No Database Required)
 *
 * Covers docs/QA_TESTING_ROADMAP.md Phase 7:
 *  1. Jalali & Gregorian Calendar Conversions, Leap Years, Month Boundaries & Date Formatting
 *  2. Multi-Currency Formatting (IRT/USD/EUR/GBP), International Tax Math, RTL/LTR & 5-Language i18n Parity (fa/en/de/it/es)
 *  3. Client Navigation Submenus, RBAC Permission Matrix, Country Profiles & Label Overrides
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  getCountryProfile,
  resolveOnboardingModules,
} from '../src/lib/countries.ts';
import {
  currencyInputToUsd,
  DEFAULT_EXCHANGE_RATES,
  formatDate,
  formatMoney,
  formatMoneyAtRate,
  formatNumber,
  getExchangeRate,
  pickText,
  setActiveExchangeRates,
  usdToCurrencyInput,
} from '../src/lib/format.ts';
import {
  getLocaleDirection,
  registerWorkspaceLabelOverrides,
  t,
  translateError,
  UI_STRINGS,
  type UiKey,
} from '../src/lib/i18n.ts';
import { DE_STRINGS } from '../src/lib/locales/de.ts';
import { ES_STRINGS } from '../src/lib/locales/es.ts';
import { IT_STRINGS } from '../src/lib/locales/it.ts';
import {
  computeTaxBreakdownCents,
  computeTaxBreakdownUsd,
  resolveInternationalTax,
  validateTaxIdFormat,
} from '../src/lib/internationalTax.ts';
import {
  getGregorianMonthLength,
  getGregorianMonthName,
  getJalaliMonthLength,
  getJalaliMonthName,
  gregorianToJalali,
  isJalaliLeapYear,
  jalaliToGregorian,
  parseIsoDateParts,
  toIsoDateString,
} from '../src/lib/jalali.ts';
import {
  DEFAULT_SUB_TABS,
  getSectionSubmenus,
  getSubmenuLabelKey,
  hasSubTabSupport,
} from '../src/lib/navigation.ts';
import {
  ALL_PERMISSIONS,
  canAccessNavSection,
  getPermissionsForWorkspaceRole,
} from '../src/lib/permissions.ts';
import type { Locale, ModuleId, NavSection, PermissionKey } from '../src/types/os.ts';

describe('Phase 7: Pure Frontend Logic Unit Tests', () => {
  // =========================================================================
  // 1. Jalali & Gregorian Calendar Logic
  // =========================================================================
  describe('1. Jalali & Gregorian Calendar Engine', () => {
    it('accurately converts landmark & leap-year dates round-trip between Jalali and Gregorian', () => {
      const knownPairs: Array<{ g: [number, number, number]; j: [number, number, number] }> = [
        // Jalali 1403 leap year Esfand 30 -> 2025-03-20
        { g: [2025, 3, 20], j: [1403, 12, 30] },
        // Nowruz 1404 -> 2025-03-21
        { g: [2025, 3, 21], j: [1404, 1, 1] },
        // Non-leap 1404 Esfand 29 -> 2026-03-20
        { g: [2026, 3, 20], j: [1404, 12, 29] },
        // Nowruz 1405 -> 2026-03-21
        { g: [2026, 3, 21], j: [1405, 1, 1] },
        // Gregorian leap day 2024-02-29 -> 1402/12/10
        { g: [2024, 2, 29], j: [1402, 12, 10] },
        // Mid-year 31-day Jalali month boundary (Shahrivar 31 -> Sep 22)
        { g: [2026, 9, 22], j: [1405, 6, 31] },
        // First day of Mehr (7th month)
        { g: [2026, 9, 23], j: [1405, 7, 1] },
      ];

      for (const { g, j } of knownPairs) {
        const toJ = gregorianToJalali(g[0], g[1], g[2]);
        assert.deepEqual(toJ, { jy: j[0], jm: j[1], jd: j[2] });

        const toG = jalaliToGregorian(j[0], j[1], j[2]);
        assert.deepEqual(toG, { gy: g[0], gm: g[1], gd: g[2] });
      }

      // Leap years & month lengths
      assert.equal(isJalaliLeapYear(1399), true);
      assert.equal(isJalaliLeapYear(1403), true);
      assert.equal(isJalaliLeapYear(1404), false);
      assert.equal(getJalaliMonthLength(1403, 1), 31);
      assert.equal(getJalaliMonthLength(1403, 6), 31);
      assert.equal(getJalaliMonthLength(1403, 7), 30);
      assert.equal(getJalaliMonthLength(1403, 12), 30);
      assert.equal(getJalaliMonthLength(1404, 12), 29);

      assert.equal(getGregorianMonthLength(2024, 2), 29);
      assert.equal(getGregorianMonthLength(2025, 2), 28);
      assert.equal(getGregorianMonthLength(2026, 12), 31);

      // Month names & ISO date parsing/formatting
      assert.equal(getJalaliMonthName(1, 'fa'), 'فروردین');
      assert.equal(getJalaliMonthName(12, 'en'), 'Esfand');
      assert.equal(getGregorianMonthName(1, 'en'), 'January');
      assert.equal(getGregorianMonthName(3, 'fa'), 'مارس');

      const parsed = parseIsoDateParts('2025-03-20T14:30:00Z');
      assert.deepEqual(parsed, { gy: 2025, gm: 3, gd: 20 });
      assert.equal(toIsoDateString(parsed!), '2025-03-20');
      assert.equal(parseIsoDateParts('not-a-date'), null);

      // formatDate handles Jalali, Gregorian, and invalid date strings safely
      const faJalali = formatDate('2025-03-21T12:00:00Z', 'jalali', 'fa');
      assert.ok(faJalali.length > 4);
      const deGreg = formatDate('2026-12-25T12:00:00Z', 'gregorian', 'de');
      assert.ok(deGreg.includes('2026'));
      assert.equal(formatDate('invalid-iso', 'gregorian', 'en'), 'invalid-iso');
    });
  });

  // =========================================================================
  // 2. Currency, International Tax, RTL/LTR & 5-Language i18n Parity
  // =========================================================================
  describe('2. Multi-Currency, International Tax & 5-Language i18n Parity (fa/en/de/it/es)', () => {
    it('formats currencies accurately, respects exchange rate overrides, and resolves EU/international tax rules', () => {
      try {
        setActiveExchangeRates({ IRT: 70000, EUR: 0.9, GBP: 0.8 });
        assert.equal(getExchangeRate('IRT'), 70000);
        assert.equal(getExchangeRate('EUR'), 0.9);
        assert.equal(getExchangeRate('USD'), 1);

        // Input conversion round-trip
        assert.equal(usdToCurrencyInput(100, 'EUR'), 90);
        assert.equal(currencyInputToUsd(90, 'EUR'), 100);
        assert.equal(usdToCurrencyInput(10, 'IRT'), 700000);

        // IRT formatting in fa (تومان) vs en (IRT)
        const irtFa = formatMoney(10, 'IRT', 'fa');
        assert.ok(irtFa.includes('تومان'));
        const irtEn = formatMoney(10, 'IRT', 'en');
        assert.ok(irtEn.includes('700,000 IRT'));

        // Explicit rate override formatting
        const eurOverride = formatMoneyAtRate(100, 'EUR', 'de', 0.95);
        assert.ok(eurOverride.includes('95'));

        // Number formatting & pickText fallback
        assert.ok(formatNumber(123456, 'en').includes('123,456'));
        assert.equal(pickText({ fa: 'سلام', en: 'Hello' }, 'fa'), 'سلام');
        assert.equal(pickText({ fa: 'سلام', en: 'Hello' }, 'de'), 'Hello');
      } finally {
        setActiveExchangeRates(DEFAULT_EXCHANGE_RATES);
      }

      // Tax-inclusive vs Tax-exclusive integer-cent and USD breakdown precision
      const inclCents = computeTaxBreakdownCents(110000, 1000, true);
      assert.deepEqual(inclCents, { subtotalCents: 100000, taxCents: 10000, totalCents: 110000 });
      const exclCents = computeTaxBreakdownCents(100000, 1000, false);
      assert.deepEqual(exclCents, { subtotalCents: 100000, taxCents: 10000, totalCents: 110000 });

      const inclUsd = computeTaxBreakdownUsd(110, 0.1, true);
      assert.deepEqual(inclUsd, { subtotalUsd: 100, taxUsd: 10, totalUsd: 110 });

      // EU Intra-Community B2B Reverse Charge (DE supplier -> FR customer with valid VAT ID)
      const euRev = resolveInternationalTax({
        workspaceCountryCode: 'DE',
        workspaceDefaultTaxRateBps: 1900,
        partyCountryCode: 'FR',
        partyTaxId: 'FR12345678901',
      });
      assert.equal(euRev.effectiveTaxRateBps, 0);
      assert.equal(euRev.treatment, 'reverse_charge');
      assert.equal(euRev.isReverseCharge, true);

      // Domestic DE -> DE keeps standard 19% VAT
      const domestic = resolveInternationalTax({
        workspaceCountryCode: 'DE',
        workspaceDefaultTaxRateBps: 1900,
        partyCountryCode: 'DE',
        partyTaxId: 'DE123456789',
      });
      assert.equal(domestic.effectiveTaxRateBps, 1900);
      assert.equal(domestic.treatment, 'standard');

      // Tax ID format validations across key markets
      assert.equal(validateTaxIdFormat('DE123456789', 'DE').valid, true);
      assert.equal(validateTaxIdFormat('DE123', 'DE').valid, false);
      assert.equal(validateTaxIdFormat('IT12345678901', 'IT').valid, true);
      assert.equal(validateTaxIdFormat('300123456700003', 'SA').valid, true);
      assert.equal(validateTaxIdFormat('1234567890', 'IR').valid, true);
    });

    it('verifies RTL/LTR direction and 100% translation key parity across fa, en, de, it, and es', () => {
      assert.equal(getLocaleDirection('fa'), 'rtl');
      assert.equal(getLocaleDirection('en'), 'ltr');
      assert.equal(getLocaleDirection('de'), 'ltr');
      assert.equal(getLocaleDirection('it'), 'ltr');
      assert.equal(getLocaleDirection('es'), 'ltr');

      const dicts: Record<'fa' | 'en' | 'de' | 'it' | 'es', Record<string, string | undefined>> = {
        fa: UI_STRINGS.fa,
        en: UI_STRINGS.en,
        de: DE_STRINGS,
        it: IT_STRINGS,
        es: ES_STRINGS,
      };
      const locales: Locale[] = ['fa', 'en', 'de', 'it', 'es'];
      const enKeys = Object.keys(UI_STRINGS.en) as UiKey[];
      assert.ok(enKeys.length > 500, `Expected > 500 i18n keys, found ${enKeys.length}`);

      for (const locale of locales) {
        const dict = dicts[locale as keyof typeof dicts];
        assert.ok(dict, `Missing dictionary for locale "${locale}"`);
        const missing: string[] = [];
        const empty: string[] = [];
        for (const key of enKeys) {
          const val = dict[key];
          if (val === undefined) missing.push(key);
          else if (val.trim().length === 0) empty.push(key);
        }
        assert.equal(
          missing.length,
          0,
          `Locale "${locale}" is missing ${missing.length} keys: ${missing.slice(0, 10).join(', ')}`,
        );
        assert.equal(
          empty.length,
          0,
          `Locale "${locale}" has ${empty.length} empty values: ${empty.slice(0, 10).join(', ')}`,
        );
      }

      // Spot-check concise translations & error translation across all 5 languages
      assert.notEqual(t('de', 'overview'), t('en', 'overview'));
      assert.notEqual(t('it', 'settings'), t('en', 'settings'));
      assert.notEqual(t('es', 'settings'), t('en', 'settings'));
      for (const locale of locales) {
        const errMsg = translateError(locale, 'Invalid email or password.');
        assert.ok(errMsg.trim().length > 3);
      }
    });
  });

  // =========================================================================
  // 3. Navigation, Client RBAC, Country Profiles & Label Overrides
  // =========================================================================
  describe('3. Navigation Submenus, RBAC Guards, Country Profiles & Label Overrides', () => {
    it('enforces nav section access by RBAC & module state and resolves every submenu label in all 5 locales', () => {
      const ownerPerms = new Set<PermissionKey>(getPermissionsForWorkspaceRole('owner'));
      const viewerPerms = new Set<PermissionKey>(getPermissionsForWorkspaceRole('viewer'));
      const memberPerms = new Set<PermissionKey>(getPermissionsForWorkspaceRole('member'));

      assert.equal(ownerPerms.size, ALL_PERMISSIONS.length);
      assert.equal(viewerPerms.has('crm:write'), false);
      assert.equal(memberPerms.has('finance:pay'), false);

      const allEnabled = (_m: ModuleId) => true;
      const crmOnly = (m: ModuleId) => m === 'crm';

      // Owner accesses modules & enabled sections; platform requires isPlatformAdmin=true
      assert.equal(canAccessNavSection('modules', (p) => ownerPerms.has(p), allEnabled, false), true);
      assert.equal(canAccessNavSection('platform', (p) => ownerPerms.has(p), allEnabled, false), false);
      assert.equal(canAccessNavSection('platform', (p) => ownerPerms.has(p), allEnabled, true), true);

      // Viewer cannot access modules management; disabled module hides section even for owner
      assert.equal(canAccessNavSection('modules', (p) => viewerPerms.has(p), allEnabled, false), false);
      assert.equal(canAccessNavSection('finance', (p) => ownerPerms.has(p), crmOnly, false), false);
      assert.equal(canAccessNavSection('crm', (p) => viewerPerms.has(p), crmOnly, false), true);

      // Settings submenus dynamically reflect permissions
      const fullSettingsTabs = getSectionSubmenus('settings', {
        canManageSettings: true,
        canReadMembers: true,
        canManageCustomRoles: true,
        canReadAudit: true,
      });
      const basicSettingsTabs = getSectionSubmenus('settings', {
        canManageSettings: false,
        canReadMembers: false,
        canManageCustomRoles: false,
        canReadAudit: false,
      });
      assert.ok(fullSettingsTabs.some((s) => s.id === 'billing'));
      assert.ok(fullSettingsTabs.some((s) => s.id === 'audit'));
      assert.ok(!basicSettingsTabs.some((s) => s.id === 'billing'));
      assert.ok(!basicSettingsTabs.some((s) => s.id === 'audit'));
      assert.ok(basicSettingsTabs.some((s) => s.id === 'general'));

      // Every single submenu labelKey across every NavSection resolves cleanly in fa/en/de/it/es
      const sectionsWithTabs = Object.keys(DEFAULT_SUB_TABS) as NavSection[];
      for (const section of sectionsWithTabs) {
        assert.equal(hasSubTabSupport(section), true);
        const items = getSectionSubmenus(section, {
          canManageSettings: true,
          canReadMembers: true,
          canManageCustomRoles: true,
          canReadAudit: true,
        });
        assert.ok(items.length >= 2, `Expected >= 2 submenus for ${section}`);
        for (const item of items) {
          const resolvedKey = getSubmenuLabelKey(section, item.id, {
            canManageSettings: true,
            canReadMembers: true,
            canManageCustomRoles: true,
            canReadAudit: true,
          });
          assert.equal(resolvedKey, item.labelKey);
          for (const loc of ['fa', 'en', 'de', 'it', 'es'] as Locale[]) {
            assert.ok(t(loc, item.labelKey).trim().length > 0);
          }
        }
      }

      // Country profiles & onboarding module resolver
      const ir = getCountryProfile('IR');
      assert.equal(ir.currency, 'IRT');
      assert.equal(ir.calendar, 'jalali');
      const de = getCountryProfile('DE');
      assert.equal(de.currency, 'EUR');
      assert.equal(de.calendar, 'gregorian');
      const resolvedOnboarding = resolveOnboardingModules('custom', ['crm', 'finance']);
      assert.ok(resolvedOnboarding.enabledModules.includes('crm'));
      assert.ok(resolvedOnboarding.enabledModules.includes('finance'));
      assert.equal(resolvedOnboarding.businessMode, 'service');

      // Workspace label overrides apply & reset cleanly
      try {
        registerWorkspaceLabelOverrides({ mod_crm: 'Patients' });
        assert.equal(t('en', 'mod_crm'), 'Patients');
        assert.equal(t('fa', 'mod_crm'), 'Patients');
      } finally {
        registerWorkspaceLabelOverrides({});
      }
      assert.notEqual(t('en', 'mod_crm'), 'Patients');
    });
  });
});
