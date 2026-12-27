import crypto from 'node:crypto';
import { and, asc, count, desc, eq, gt, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { sanitizeSafeUrl } from '../lib/storefrontThemes.ts';
import {
  getCountryProfile,
  resolveOnboardingModules,
  type OnboardingBusinessTemplateId,
} from '../lib/countries.ts';
import { isModuleAllowedInEdition } from './edition.ts';
import {
  computeRealizedFxGainLossCents,
  getWorkspaceFxRates,
  isSupportedCurrency,
  microsToRate,
  rateToMicros,
} from './fxService.ts';
import {
  isInvoiceTaxTreatment,
  isTaxExemptReason,
  computeTaxBreakdownCents,
  resolveInternationalTax,
} from '../lib/internationalTax.ts';
import {
  activities,
  automations,
  campaigns,
  catalogItems,
  contractMilestones,
  contracts,
  creditNotes,
  crmDeals,
  employees,
  financeExpenses,
  financeQuotes,
  hrCompensationPlans,
  hrCustomRoles,
  hrDepartments,
  hrLeaveRequests,
  hrPayslips,
  hrSalaryAdvances,
  invitations,
  invoicePaymentLinks,
  invoicePayments,
  invoices,
  journalEntries,
  journalLines,
  ledgerAccounts,
  marketingLeadForms,
  memberships,
  organizations,
  parties,
  partyNotes,
  productCategories,
  productVariants,
  projects,
  projectSubtasks,
  projectTaskComments,
  projectTasks,
  purchaseOrders,
  recurringInvoices,
  salesOrders,
  stockMovements,
  taxComplianceProfiles,
  timeEntries,
  treasuryAccounts,
  users,
  vendorBillPayments,
  vendorBills,
  warehouseStocks,
  warehouses,
  workflowRuns,
  workspaceModules,
  workspaces,
  workspaceTasks,
  workspaceUiConfig,
} from '../db/schema.ts';
import {
  createInitialWorkspaceState,
  DEFAULT_LEDGER_ACCOUNTS,
  DEFAULT_WORKSPACE_UI_CONFIG,
  type WorkspaceState,
} from '../data/seed.ts';
import type {
  AccountType,
  AutomationActionType,
  BilingualText,
  BusinessMode,
  CalendarSystem,
  CascadeNotice,
  CatalogItemType,
  CommissionTierMode,
  CompensationModelType,
  CountryPackId,
  CurrencyCode,
  DealConversionTarget,
  DealStage,
  EmployeeAccessSummary,
  ExpenseStatus,
  InvoiceStatus,
  LeaveDurationUnit,
  LeaveStatus,
  LeaveType,
  Locale,
  ModuleId,
  NavSection,
  OrderStatus,
  PartyNoteKind,
  PartyRole,
  PartySource,
  PaymentMethod,
  PayslipStatus,
  PermissionKey,
  PrimaryActionMode,
  PurchaseOrderStatus,
  QuoteStatus,
  RecurringFrequency,
  RecurringScheduleStatus,
  SalaryAdvanceStatus,
  StockMovementType,
  TaskPriority,
  TaskStatus,
  TeamOwnerSummary,
  VendorBillStatus,
  WorkspaceRole,
  WorkspaceTaskEntityType,
  WorkspaceTaskType,
  WorkspaceUiConfig,
} from '../types/os.ts';
import type { AuthContext } from './auth.ts';
import {
  assertInvoiceAccess,
  assertOrderAccess,
  assertPartyAccess,
  normalizeDataScope,
  resolveAssignedOwner,
} from './dataScope.ts';
import { recordAuditLog } from './platformService.ts';

function uid(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function toCents(usd: number): number {
  return Math.round(usd * 100);
}

function fromCents(cents: number): number {
  return Number((cents / 100).toFixed(2));
}

export function resolveWorkspaceTaxRateBps(
  ws?: { countryPack?: string | null; defaultTaxRateBps?: number | null } | null,
): number {
  if (
    typeof ws?.defaultTaxRateBps === 'number' &&
    Number.isFinite(ws.defaultTaxRateBps) &&
    ws.defaultTaxRateBps >= 0 &&
    ws.defaultTaxRateBps <= 5000
  ) {
    return Math.round(ws.defaultTaxRateBps);
  }
  return ws?.countryPack === 'pack-ir-essentials' ? 1000 : 850;
}

function taxRateBpsForPack(pack: string): number {
  return pack === 'pack-ir-essentials' ? 1000 : 850;
}

const MODULE_MANIFEST_DEFINITIONS = createInitialWorkspaceState().modules;

function parseIranTaxIdentifiers(rawTaxId?: string | null): {
  nationalId: string;
  economicCode: string;
} {
  const cleaned = (rawTaxId || '')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/\D/g, '');
  if (!cleaned) return { nationalId: '', economicCode: '' };
  if (cleaned.length >= 12) {
    return { nationalId: '', economicCode: cleaned.slice(0, 14) };
  }
  return { nationalId: cleaned.slice(0, 11), economicCode: '' };
}

export async function seedWorkspaceData(
  workspaceId: string,
  options: {
    nameFa: string;
    nameEn: string;
    preset: 'iran' | 'global';
    countryCode?: string;
    locale?: Locale;
    businessTemplate?: OnboardingBusinessTemplateId;
    enabledModules?: ModuleId[];
    businessTaxId?: string;
    teamSize?: string;
    organizationId?: string | null;
    ownerUserId?: string;
    skipWorkspaceInsert?: boolean;
    includeDemoData?: boolean;
  },
): Promise<void> {
  const seed = createInitialWorkspaceState();
  const includeDemo = options.includeDemoData ?? true;
  const resolvedCountryCode =
    options.countryCode?.trim().toUpperCase() ||
    (options.preset === 'iran' ? 'IR' : 'US');
  const countryProfile = getCountryProfile(resolvedCountryCode);
  const isIran = countryProfile.code === 'IR';
  const locale: Locale =
    options.locale?.trim().toLowerCase() || (isIran ? 'fa' : 'en');
  const calendar: CalendarSystem = countryProfile.calendar;
  const currency: CurrencyCode = countryProfile.currency;
  const countryPack: CountryPackId = countryProfile.countryPack;
  const taxBps = countryProfile.defaultTaxRateBps;
  const hasModulePreferences =
    Boolean(options.businessTemplate) ||
    Boolean(options.enabledModules && options.enabledModules.length > 0);
  const onboardingPlan = hasModulePreferences
    ? resolveOnboardingModules(options.businessTemplate, options.enabledModules)
    : null;
  const enabledModuleSet = onboardingPlan
    ? new Set<ModuleId>(onboardingPlan.enabledModules)
    : null;

  await db.transaction(async (tx) => {
    if (!options.skipWorkspaceInsert) {
      const slugBase = options.nameEn
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'workspace';
      await tx.insert(workspaces).values({
        id: workspaceId,
        organizationId: options.organizationId ?? null,
        slug: `${slugBase}-${crypto.randomBytes(3).toString('hex')}`,
        nameFa: options.nameFa,
        nameEn: options.nameEn,
        locale,
        calendar,
        currency,
        countryCode: countryProfile.code,
        countryPack,
        fiscalYearStartFa: countryProfile.fiscalYearStartFa,
        fiscalYearStartEn: countryProfile.fiscalYearStartEn,
        defaultTaxRateBps: taxBps,
        taxLabelFa: countryProfile.taxLabelFa,
        taxLabelEn: countryProfile.taxLabelEn,
        businessLegalName: (isIran ? options.nameFa : options.nameEn)?.trim() || null,
        businessTaxId: options.businessTaxId?.trim() || null,
        timezone: countryProfile.timezone,
        status: 'active',
      });

      if (isIran) {
        const { nationalId, economicCode } = parseIranTaxIdentifiers(
          options.businessTaxId,
        );
        await tx
          .insert(taxComplianceProfiles)
          .values({
            workspaceId,
            legalName: (options.nameFa || options.nameEn || '').trim(),
            economicCode,
            nationalId,
            branchCode: '0000',
            postalCode: '',
            address: '',
            moadianMemoryId: '',
            moadianMode: 'sandbox',
            globalScheme: 'UBL_2_1',
            peppolEndpointId: '',
            defaultInvoiceType: 1,
          })
          .onConflictDoNothing({ target: taxComplianceProfiles.workspaceId });

        await tx.insert(treasuryAccounts).values([
          {
            id: uid('tracc'),
            workspaceId,
            name: 'حساب بانکی اصلی',
            kind: 'bank',
            bankName: 'بانک ملت',
            accountNumber: '',
            iban: '',
            cardNumber: null,
            ledgerAccountCode: '1000',
            openingBalanceCents: 0,
            currentBalanceCents: 0,
            currency: 'IRT',
            isDefault: true,
            status: 'active',
            notes: 'حساب بانکی پیش‌فرض برای واریزی‌ها، تسویه فاکتور و چک‌های صیادی',
          },
          {
            id: uid('tracc'),
            workspaceId,
            name: 'صندوق نقدی مرکزی',
            kind: 'cash',
            bankName: null,
            accountNumber: null,
            iban: null,
            cardNumber: null,
            ledgerAccountCode: '1000',
            openingBalanceCents: 0,
            currentBalanceCents: 0,
            currency: 'IRT',
            isDefault: false,
            status: 'active',
            notes: 'صندوق نقدی و تنخواه روزانه دفتر',
          },
        ]);
      }

      if (onboardingPlan) {
        const primaryActionMode =
          onboardingPlan.businessMode === 'service'
            ? 'project'
            : onboardingPlan.businessMode === 'commerce'
              ? 'order'
              : 'quick_menu';
        const dealConversionTargets =
          onboardingPlan.businessMode === 'service'
            ? ['project', 'contract', 'quote']
            : onboardingPlan.businessMode === 'commerce'
              ? ['order', 'quote']
              : ['project', 'contract', 'quote', 'order'];
        await tx
          .insert(workspaceUiConfig)
          .values({
            id: uid('uic'),
            workspaceId,
            businessMode: onboardingPlan.businessMode,
            primaryActionMode,
            dealConversionTargets,
            hiddenNavSections: [],
            sidebarOrder: [],
            labelOverrides: {},
            updatedAt: new Date(),
          })
          .onConflictDoNothing({ target: workspaceUiConfig.workspaceId });
      }

      if (options.ownerUserId) {
        await tx.insert(memberships).values({
          id: uid('mem'),
          workspaceId,
          userId: options.ownerUserId,
          role: 'owner',
          status: 'active',
        });
      }
    } else {
      // Wipe workspace domain tables cleanly in FK-safe order before re-seeding or starting clean
      await tx.delete(projectTaskComments).where(eq(projectTaskComments.workspaceId, workspaceId));
      await tx.delete(projectSubtasks).where(eq(projectSubtasks.workspaceId, workspaceId));
      await tx.delete(timeEntries).where(eq(timeEntries.workspaceId, workspaceId));
      await tx.delete(workspaceTasks).where(eq(workspaceTasks.workspaceId, workspaceId));
      await tx.delete(contractMilestones).where(eq(contractMilestones.workspaceId, workspaceId));
      await tx.delete(contracts).where(eq(contracts.workspaceId, workspaceId));
      await tx.delete(vendorBillPayments).where(eq(vendorBillPayments.workspaceId, workspaceId));
      await tx.delete(vendorBills).where(eq(vendorBills.workspaceId, workspaceId));
      await tx.delete(purchaseOrders).where(eq(purchaseOrders.workspaceId, workspaceId));
      await tx.delete(stockMovements).where(eq(stockMovements.workspaceId, workspaceId));
      await tx.delete(warehouseStocks).where(eq(warehouseStocks.workspaceId, workspaceId));
      await tx.delete(warehouses).where(eq(warehouses.workspaceId, workspaceId));
      await tx.delete(productVariants).where(eq(productVariants.workspaceId, workspaceId));
      await tx.delete(journalLines).where(eq(journalLines.workspaceId, workspaceId));
      await tx.delete(journalEntries).where(eq(journalEntries.workspaceId, workspaceId));
      await tx.delete(invoicePayments).where(eq(invoicePayments.workspaceId, workspaceId));
      await tx.delete(creditNotes).where(eq(creditNotes.workspaceId, workspaceId));
      await tx.delete(recurringInvoices).where(eq(recurringInvoices.workspaceId, workspaceId));
      await tx.delete(financeExpenses).where(eq(financeExpenses.workspaceId, workspaceId));
      await tx.delete(invoices).where(eq(invoices.workspaceId, workspaceId));
      await tx.delete(financeQuotes).where(eq(financeQuotes.workspaceId, workspaceId));
      await tx.delete(ledgerAccounts).where(eq(ledgerAccounts.workspaceId, workspaceId));
      await tx.delete(projectTasks).where(eq(projectTasks.workspaceId, workspaceId));
      await tx.delete(projects).where(eq(projects.workspaceId, workspaceId));
      await tx.delete(salesOrders).where(eq(salesOrders.workspaceId, workspaceId));
      await tx.delete(partyNotes).where(eq(partyNotes.workspaceId, workspaceId));
      await tx.delete(crmDeals).where(eq(crmDeals.workspaceId, workspaceId));
      await tx.delete(catalogItems).where(eq(catalogItems.workspaceId, workspaceId));
      await tx.delete(productCategories).where(eq(productCategories.workspaceId, workspaceId));
      await tx.delete(parties).where(eq(parties.workspaceId, workspaceId));
      await tx.delete(activities).where(eq(activities.workspaceId, workspaceId));
      await tx.delete(automations).where(eq(automations.workspaceId, workspaceId));
      await tx.delete(hrPayslips).where(eq(hrPayslips.workspaceId, workspaceId));
      await tx.delete(hrSalaryAdvances).where(eq(hrSalaryAdvances.workspaceId, workspaceId));
      await tx.delete(hrLeaveRequests).where(eq(hrLeaveRequests.workspaceId, workspaceId));
      await tx.delete(hrDepartments).where(eq(hrDepartments.workspaceId, workspaceId));
      await tx.delete(hrCustomRoles).where(eq(hrCustomRoles.workspaceId, workspaceId));
      await tx.delete(hrCompensationPlans).where(eq(hrCompensationPlans.workspaceId, workspaceId));
      await tx.delete(employees).where(eq(employees.workspaceId, workspaceId));
      await tx.delete(campaigns).where(eq(campaigns.workspaceId, workspaceId));
      await tx
        .delete(workspaceModules)
        .where(eq(workspaceModules.workspaceId, workspaceId));
    }

    // 1. Modules (always initialized; respect onboarding selection when provided)
    await tx.insert(workspaceModules).values(
      seed.modules.map((m) => ({
        id: uid('wmod'),
        workspaceId,
        moduleId: m.id,
        enabled: enabledModuleSet ? enabledModuleSet.has(m.id) : m.enabled,
      })),
    );

    if (!includeDemo) {
      // Clean Production Workspace: initialize Chart of Accounts, Default Warehouse + Automation rules only
      await tx.insert(ledgerAccounts).values(
        seed.accounts.map((acc) => ({
          id: uid('acc'),
          workspaceId,
          code: acc.code,
          nameFa: acc.name.fa,
          nameEn: acc.name.en,
          accountType: acc.type,
          isSystem: acc.isSystem,
          createdAt: new Date(),
        })),
      );

      await tx.insert(warehouses).values({
        id: uid('wh'),
        workspaceId,
        code: 'WH-MAIN',
        nameFa: 'انبار مرکزی',
        nameEn: 'Main Warehouse',
        cityFa: countryProfile.defaultCityFa,
        cityEn: countryProfile.defaultCityEn,
        address: null,
        isDefault: true,
        status: 'active',
      });

      await tx.insert(automations).values(
        seed.automations.map((aut) => ({
          id: uid('aut'),
          workspaceId,
          ruleKey: aut.id,
          nameFa: aut.name.fa,
          nameEn: aut.name.en,
          triggerEvent: aut.triggerEvent,
          conditionFa: aut.conditionLabel.fa,
          conditionEn: aut.conditionLabel.en,
          actionFa: aut.actionLabel.fa,
          actionEn: aut.actionLabel.en,
          targetModule: aut.targetModule,
          enabled: aut.enabled,
          runsCount: 0,
        })),
      );
      return;
    }

    // 2. Parties (remap IDs per workspace for true multi-tenancy)
    const partyIdMap = new Map<string, string>();
    for (const p of seed.parties) {
      const newId = uid('pty');
      partyIdMap.set(p.id, newId);
      await tx.insert(parties).values({
        id: newId,
        workspaceId,
        code: p.code,
        nameFa: p.name.fa,
        nameEn: p.name.en,
        contactFa: p.contactName.fa,
        contactEn: p.contactName.en,
        email: p.email,
        phone: p.phone,
        phones: p.phones ?? [{ id: uid('pph'), number: p.phone, role: '' }],
        cityFa: p.city.fa,
        cityEn: p.city.en,
        roles: p.roles,
        source: p.source,
        leadScore: p.leadScore,
        nextFollowUpAt: p.nextFollowUpAt ? new Date(p.nextFollowUpAt) : null,
        lifetimeValueCents: toCents(p.lifetimeValueUsd),
        createdAt: new Date(p.createdAt),
      });
    }

    // 3. Product Categories, Catalog Items & Variants
    const categoryIdMap = new Map<string, string>();
    for (const cat of seed.categories) {
      const newCatId = uid('pcat');
      categoryIdMap.set(cat.id, newCatId);
      await tx.insert(productCategories).values({
        id: newCatId,
        workspaceId,
        nameFa: cat.name.fa,
        nameEn: cat.name.en,
        slug: cat.slug,
        parentId: null,
        createdAt: new Date(cat.createdAt),
      });
    }

    const catalogIdMap = new Map<string, string>();
    const variantIdMap = new Map<string, string>();
    for (const c of seed.catalog) {
      const newId = uid('cat');
      catalogIdMap.set(c.id, newId);
      await tx.insert(catalogItems).values({
        id: newId,
        workspaceId,
        sku: c.sku,
        barcode: c.barcode ?? null,
        categoryId: c.categoryId ? (categoryIdMap.get(c.categoryId) ?? null) : null,
        nameFa: c.name.fa,
        nameEn: c.name.en,
        itemType: c.itemType,
        unitPriceCents: toCents(c.unitPriceUsd),
        costPriceCents: toCents(c.costPriceUsd ?? 0),
        trackInventory: c.trackInventory,
        hasVariants: Boolean(c.hasVariants || (c.variants && c.variants.length > 0)),
        stockOnHand: c.stockOnHand,
        stockReserved: c.stockReserved,
        reorderPoint: c.reorderPoint,
        imageUrl: c.imageUrl ?? null,
        projectTemplateTasks: c.projectTemplateTasks ?? null,
      });

      if (c.variants && c.variants.length > 0) {
        for (const v of c.variants) {
          const newVarId = uid('var');
          variantIdMap.set(v.id, newVarId);
          await tx.insert(productVariants).values({
            id: newVarId,
            workspaceId,
            catalogItemId: newId,
            sku: v.sku,
            barcode: v.barcode ?? null,
            nameFa: v.name.fa,
            nameEn: v.name.en,
            attributes: v.attributes ?? {},
            priceDeltaCents: Math.round(v.priceDeltaUsd * 100),
            costPriceCents: toCents(v.costPriceUsd),
            stockOnHand: v.stockOnHand,
            stockReserved: v.stockReserved,
            createdAt: new Date(v.createdAt),
          });
        }
      }
    }

    // 3b. Warehouses, Warehouse Stocks, Purchase Orders, Vendor Bills & Stock Movements
    const warehouseIdMap = new Map<string, string>();
    for (const wh of seed.warehouses) {
      const newWhId = uid('wh');
      warehouseIdMap.set(wh.id, newWhId);
      await tx.insert(warehouses).values({
        id: newWhId,
        workspaceId,
        code: wh.code,
        nameFa: wh.name.fa,
        nameEn: wh.name.en,
        cityFa: wh.city.fa,
        cityEn: wh.city.en,
        address: wh.address ?? null,
        isDefault: wh.isDefault,
        status: wh.status,
        createdAt: new Date(wh.createdAt),
      });
    }

    for (const wsItem of seed.warehouseStocks) {
      const mappedWhId = warehouseIdMap.get(wsItem.warehouseId);
      const mappedItemId = catalogIdMap.get(wsItem.catalogItemId);
      if (!mappedWhId || !mappedItemId) continue;
      const mappedVariantId = wsItem.variantId
        ? (variantIdMap.get(wsItem.variantId) ?? null)
        : null;
      await tx.insert(warehouseStocks).values({
        id: uid('whs'),
        workspaceId,
        warehouseId: mappedWhId,
        catalogItemId: mappedItemId,
        variantId: mappedVariantId,
        variantKey: mappedVariantId ?? '',
        quantityOnHand: wsItem.quantityOnHand,
        quantityReserved: wsItem.quantityReserved,
        updatedAt: new Date(wsItem.updatedAt),
      });
    }

    const poIdMap = new Map<string, string>();
    const billIdMap = new Map<string, string>();
    for (const po of seed.purchaseOrders) poIdMap.set(po.id, uid('po'));
    for (const vb of seed.vendorBills) billIdMap.set(vb.id, uid('bill'));

    for (const po of seed.purchaseOrders) {
      const mappedPoId = poIdMap.get(po.id)!;
      const poSubCents = toCents(po.subtotalUsd);
      const poTaxCents = Math.round((poSubCents * taxBps) / 10000);
      await tx.insert(purchaseOrders).values({
        id: mappedPoId,
        workspaceId,
        number: po.number,
        vendorId: partyIdMap.get(po.vendorId)!,
        warehouseId: warehouseIdMap.get(po.warehouseId)!,
        status: po.status,
        lines: po.lines.map((l) => ({
          itemId: catalogIdMap.get(l.itemId)!,
          variantId: l.variantId ? variantIdMap.get(l.variantId) : undefined,
          description: l.description,
          orderedQty: l.orderedQty,
          receivedQty: l.receivedQty,
          unitCostCents: toCents(l.unitCostUsd),
        })),
        subtotalCents: poSubCents,
        taxRateBps: taxBps,
        taxCents: poTaxCents,
        totalCents: poSubCents + poTaxCents,
        expectedDate: po.expectedDate ? new Date(po.expectedDate) : null,
        notes: po.notes ?? null,
        linkedBillId: po.linkedBillId ? (billIdMap.get(po.linkedBillId) ?? null) : null,
        createdByName: po.createdByName,
        createdAt: new Date(po.createdAt),
        receivedAt: po.receivedAt ? new Date(po.receivedAt) : null,
      });
    }

    for (const vb of seed.vendorBills) {
      const mappedBillId = billIdMap.get(vb.id)!;
      const vbSubCents = toCents(vb.subtotalUsd);
      const vbTaxCents = Math.round((vbSubCents * taxBps) / 10000);
      const vbTotCents = vbSubCents + vbTaxCents;
      await tx.insert(vendorBills).values({
        id: mappedBillId,
        workspaceId,
        number: vb.number,
        vendorId: partyIdMap.get(vb.vendorId)!,
        purchaseOrderId: vb.purchaseOrderId
          ? (poIdMap.get(vb.purchaseOrderId) ?? null)
          : null,
        status: vb.status,
        subtotalCents: vbSubCents,
        taxRateBps: taxBps,
        taxCents: vbTaxCents,
        totalCents: vbTotCents,
        paidCents: toCents(vb.paidUsd),
        issuedAt: new Date(vb.issuedAt),
        dueDate: vb.dueDate ? new Date(vb.dueDate) : null,
        paidAt: vb.paidAt ? new Date(vb.paidAt) : null,
        notes: vb.notes ?? null,
        createdByName: vb.createdByName,
      });

      if (vb.payments.length > 0) {
        await tx.insert(vendorBillPayments).values(
          vb.payments.map((vp) => ({
            id: uid('vpay'),
            workspaceId,
            billId: mappedBillId,
            amountCents: toCents(vp.amountUsd),
            method: vp.method,
            reference: vp.reference,
            note: vp.note ?? null,
            paidAt: new Date(vp.paidAt),
          })),
        );
      }
    }

    if (seed.stockMovements.length > 0) {
      await tx.insert(stockMovements).values(
        seed.stockMovements.map((m) => ({
          id: uid('smv'),
          workspaceId,
          number: m.number,
          movementType: m.movementType,
          catalogItemId: catalogIdMap.get(m.catalogItemId)!,
          variantId: m.variantId ? (variantIdMap.get(m.variantId) ?? null) : null,
          fromWarehouseId: m.fromWarehouseId
            ? (warehouseIdMap.get(m.fromWarehouseId) ?? null)
            : null,
          toWarehouseId: m.toWarehouseId
            ? (warehouseIdMap.get(m.toWarehouseId) ?? null)
            : null,
          quantity: m.quantity,
          referenceType: m.referenceType ?? null,
          referenceId: m.referenceId
            ? (poIdMap.get(m.referenceId) ?? null)
            : null,
          note: m.note ?? null,
          createdByName: m.createdByName,
          createdAt: new Date(m.createdAt),
        })),
      );
    }

    // 4. Orders
    const orderIdMap = new Map<string, string>();
    const invoiceIdMap = new Map<string, string>();
    const projectIdMap = new Map<string, string>();

    for (const inv of seed.invoices) {
      invoiceIdMap.set(inv.id, uid('inv'));
    }
    for (const prj of seed.projects) {
      projectIdMap.set(prj.id, uid('prj'));
    }

    for (const o of seed.orders) {
      const newId = uid('ord');
      orderIdMap.set(o.id, newId);
      const subCents = toCents(o.subtotalUsd);
      const txCents = Math.round((subCents * taxBps) / 10000);
      await tx.insert(salesOrders).values({
        id: newId,
        workspaceId,
        number: o.number,
        partyId: partyIdMap.get(o.partyId)!,
        status: o.status,
        lines: o.lines.map((l) => ({
          itemId: l.itemId ? catalogIdMap.get(l.itemId) : undefined,
          description: l.description,
          quantity: l.quantity,
          unitPriceCents: toCents(l.unitPriceUsd),
        })),
        subtotalCents: subCents,
        taxRateBps: taxBps,
        taxCents: txCents,
        totalCents: subCents + txCents,
        linkedInvoiceId: o.linkedInvoiceId
          ? invoiceIdMap.get(o.linkedInvoiceId) ?? null
          : null,
        linkedProjectId: o.linkedProjectId
          ? projectIdMap.get(o.linkedProjectId) ?? null
          : null,
        createdAt: new Date(o.createdAt),
        confirmedAt: o.confirmedAt ? new Date(o.confirmedAt) : null,
      });
    }

    // 4b. CRM Deals & Party Notes
    const dealIdMap = new Map<string, string>();
    for (const d of seed.deals) {
      const newDealId = uid('deal');
      dealIdMap.set(d.id, newDealId);
      await tx.insert(crmDeals).values({
        id: newDealId,
        workspaceId,
        code: d.code,
        partyId: partyIdMap.get(d.partyId)!,
        titleFa: d.title.fa,
        titleEn: d.title.en,
        stage: d.stage,
        valueCents: toCents(d.valueUsd),
        probability: d.probability,
        expectedCloseAt: new Date(d.expectedCloseAt),
        ownerNameFa: d.ownerName.fa,
        ownerNameEn: d.ownerName.en,
        source: d.source,
        linkedOrderId: d.linkedOrderId ? orderIdMap.get(d.linkedOrderId) ?? null : null,
        notes: d.notes ?? null,
        createdAt: new Date(d.createdAt),
        updatedAt: new Date(d.updatedAt),
      });
    }

    for (const n of seed.partyNotes) {
      await tx.insert(partyNotes).values({
        id: uid('pnt'),
        workspaceId,
        partyId: partyIdMap.get(n.partyId)!,
        dealId: n.dealId ? dealIdMap.get(n.dealId) ?? null : null,
        kind: n.kind,
        authorName: n.authorName,
        content: n.content,
        phoneNumber: n.phoneNumber ?? null,
        phoneRole: n.phoneRole ?? null,
        followUpAt: n.followUpAt ? new Date(n.followUpAt) : null,
        createdAt: new Date(n.createdAt),
      });
    }

    // 5. Projects, Tasks, Subtasks & Time Entries
    const taskIdMap = new Map<string, string>();
    for (const prj of seed.projects) {
      const newPrjId = projectIdMap.get(prj.id)!;
      await tx.insert(projects).values({
        id: newPrjId,
        workspaceId,
        code: prj.code,
        titleFa: prj.title.fa,
        titleEn: prj.title.en,
        description: prj.description ?? null,
        partyId: partyIdMap.get(prj.partyId)!,
        linkedOrderId: prj.linkedOrderId
          ? orderIdMap.get(prj.linkedOrderId) ?? null
          : null,
        hourlyRateCents: toCents(prj.hourlyRateUsd || 85),
        status: prj.status,
        createdAt: new Date(prj.createdAt),
      });

      for (const tk of prj.tasks) {
        const newTaskId = uid('tsk');
        taskIdMap.set(tk.id, newTaskId);
        await tx.insert(workspaceTasks).values({
          id: newTaskId,
          workspaceId,
          title: options.locale === 'en' ? tk.title.en : tk.title.fa,
          description: null,
          taskType: 'todo',
          status: tk.status,
          priority: tk.priority || 'medium',
          entityType: 'project',
          entityId: newPrjId,
          assigneeUserId: options.ownerUserId ?? null,
          assigneeName: options.locale === 'en' ? tk.assignee.en : tk.assignee.fa,
          createdByUserId: options.ownerUserId ?? null,
          estimatedMinutes: tk.estimatedMinutes ?? 120,
          dueAt: new Date(tk.dueDate),
          completedAt: tk.status === 'done' ? new Date() : null,
        });

        if (tk.subtasks && tk.subtasks.length > 0) {
          await tx.insert(projectSubtasks).values(
            tk.subtasks.map((sub) => ({
              id: uid('sub'),
              workspaceId,
              projectId: newPrjId,
              taskId: newTaskId,
              title: sub.title,
              completed: sub.completed,
              createdAt: new Date(sub.createdAt),
            })),
          );
        }
      }
    }

    if (seed.timeEntries.length > 0) {
      await tx.insert(timeEntries).values(
        seed.timeEntries.map((te) => ({
          id: uid('tme'),
          workspaceId,
          projectId: projectIdMap.get(te.projectId)!,
          taskId: te.taskId ? taskIdMap.get(te.taskId) ?? null : null,
          userId: options.ownerUserId ?? null,
          userName: te.userName,
          description: te.description,
          startedAt: new Date(te.startedAt),
          endedAt: te.endedAt ? new Date(te.endedAt) : null,
          durationMinutes: te.durationMinutes,
          billable: te.billable,
          hourlyRateCents: toCents(te.hourlyRateUsd || 85),
          invoiceId: null,
          createdAt: new Date(te.createdAt),
        })),
      );
    }

    // 5b. Chart of Accounts
    await tx.insert(ledgerAccounts).values(
      seed.accounts.map((acc) => ({
        id: uid('acc'),
        workspaceId,
        code: acc.code,
        nameFa: acc.name.fa,
        nameEn: acc.name.en,
        accountType: acc.type,
        isSystem: acc.isSystem,
        createdAt: new Date(acc.createdAt),
      })),
    );

    // 5c. Quotes
    for (const qt of seed.quotes) {
      const subCents = toCents(qt.subtotalUsd);
      const txCents = Math.round((subCents * taxBps) / 10000);
      await tx.insert(financeQuotes).values({
        id: uid('qt'),
        workspaceId,
        number: qt.number,
        partyId: partyIdMap.get(qt.partyId)!,
        status: qt.status,
        lines: qt.lines.map((l) => ({
          description: l.description,
          quantity: l.quantity,
          unitPriceCents: toCents(l.unitPriceUsd),
          itemId: l.itemId ? catalogIdMap.get(l.itemId) : undefined,
        })),
        subtotalCents: subCents,
        taxRateBps: taxBps,
        taxCents: txCents,
        totalCents: subCents + txCents,
        validUntil: new Date(qt.validUntil),
        notes: qt.notes ?? null,
        createdAt: new Date(qt.createdAt),
      });
    }

    // 6. Invoices & Payments
    for (const inv of seed.invoices) {
      const subCents = toCents(inv.subtotalUsd);
      const txCents = Math.round((subCents * taxBps) / 10000);
      const totCents = subCents + txCents;
      const mappedInvId = invoiceIdMap.get(inv.id)!;
      await tx.insert(invoices).values({
        id: mappedInvId,
        workspaceId,
        number: inv.number,
        partyId: partyIdMap.get(inv.partyId)!,
        orderId: inv.orderId ? (orderIdMap.get(inv.orderId) ?? null) : null,
        projectId: inv.projectId
          ? (projectIdMap.get(inv.projectId) ?? null)
          : null,
        quoteId: null,
        status: inv.status,
        subtotalCents: subCents,
        taxRateBps: taxBps,
        taxCents: txCents,
        totalCents: totCents,
        paidCents: inv.status === 'paid' ? totCents : toCents(inv.paidUsd ?? 0),
        creditedCents: toCents(inv.creditedUsd ?? 0),
        countryPack,
        issuedAt: new Date(inv.issuedAt),
        dueDate: inv.dueDate ? new Date(inv.dueDate) : null,
        paidAt: inv.paidAt ? new Date(inv.paidAt) : null,
      });

      if (inv.payments && inv.payments.length > 0) {
        await tx.insert(invoicePayments).values(
          inv.payments.map((pay) => ({
            id: uid('pay'),
            workspaceId,
            invoiceId: mappedInvId,
            amountCents: inv.status === 'paid' ? totCents : toCents(pay.amountUsd),
            method: pay.method,
            reference: pay.reference,
            note: pay.note ?? null,
            paidAt: new Date(pay.paidAt),
          })),
        );
      }
    }

    // 6a. Recurring Invoice Schedules
    for (const rec of seed.recurringInvoices) {
      const subCents = toCents(rec.subtotalUsd);
      const txCents = Math.round((subCents * taxBps) / 10000);
      await tx.insert(recurringInvoices).values({
        id: uid('rec'),
        workspaceId,
        title: rec.title,
        partyId: partyIdMap.get(rec.partyId)!,
        frequency: rec.frequency,
        lines: rec.lines.map((l) => ({
          description: l.description,
          quantity: l.quantity,
          unitPriceCents: toCents(l.unitPriceUsd),
          itemId: l.itemId ? catalogIdMap.get(l.itemId) : undefined,
        })),
        subtotalCents: subCents,
        taxRateBps: taxBps,
        taxCents: txCents,
        totalCents: subCents + txCents,
        status: rec.status,
        nextRunDate: new Date(rec.nextRunDate),
        lastGeneratedAt: rec.lastGeneratedAt ? new Date(rec.lastGeneratedAt) : null,
        endDate: rec.endDate ? new Date(rec.endDate) : null,
        generatedCount: rec.generatedCount,
        notes: rec.notes ?? null,
        createdByName: rec.createdByName,
        createdAt: new Date(rec.createdAt),
      });
    }

    // 6b. Expenses
    if (seed.expenses.length > 0) {
      await tx.insert(financeExpenses).values(
        seed.expenses.map((exp) => ({
          id: uid('exp'),
          workspaceId,
          number: exp.number,
          vendorName: exp.vendorName,
          description: exp.description,
          accountCode: exp.accountCode,
          projectId: exp.projectId ? (projectIdMap.get(exp.projectId) ?? null) : null,
          amountCents: toCents(exp.amountUsd),
          status: exp.status,
          expenseDate: new Date(exp.expenseDate),
          receiptRef: exp.receiptRef ?? null,
          createdByName: exp.createdByName,
          approvedAt: exp.approvedAt ? new Date(exp.approvedAt) : null,
          createdAt: new Date(exp.createdAt),
        })),
      );
    }

    // 7. Double-Entry Ledger
    for (const entry of seed.ledger) {
      const entryId = uid('jrn');
      await tx.insert(journalEntries).values({
        id: entryId,
        workspaceId,
        reference: entry.reference,
        descriptionFa: entry.description.fa,
        descriptionEn: entry.description.en,
        createdAt: new Date(entry.createdAt),
      });
      await tx.insert(journalLines).values(
        entry.lines.map((ln) => ({
          id: uid('jln'),
          workspaceId,
          entryId,
          accountCode: ln.accountCode,
          accountNameFa: ln.accountName.fa,
          accountNameEn: ln.accountName.en,
          debitCents: toCents(ln.debitUsd),
          creditCents: toCents(ln.creditUsd),
        })),
      );
    }

    // 8. Activities
    await tx.insert(activities).values(
      seed.activities.map((a) => ({
        id: uid('act'),
        workspaceId,
        entityType: a.entityType,
        entityId:
          partyIdMap.get(a.entityId) ??
          orderIdMap.get(a.entityId) ??
          invoiceIdMap.get(a.entityId) ??
          poIdMap.get(a.entityId) ??
          billIdMap.get(a.entityId) ??
          warehouseIdMap.get(a.entityId) ??
          workspaceId,
        actorType: a.actorType,
        actorNameFa: a.actorName.fa,
        actorNameEn: a.actorName.en,
        eventName: a.eventName,
        summaryFa: a.summary.fa,
        summaryEn: a.summary.en,
        createdAt: new Date(a.createdAt),
      })),
    );

    // 9. Automations
    await tx.insert(automations).values(
      seed.automations.map((aut) => ({
        id: uid('aut'),
        workspaceId,
        ruleKey: aut.id,
        nameFa: aut.name.fa,
        nameEn: aut.name.en,
        triggerEvent: aut.triggerEvent,
        conditionFa: aut.conditionLabel.fa,
        conditionEn: aut.conditionLabel.en,
        actionFa: aut.actionLabel.fa,
        actionEn: aut.actionLabel.en,
        targetModule: aut.targetModule,
        enabled: aut.enabled,
        runsCount: aut.runsCount,
      })),
    );

    // 10. HR & Marketing seed records
    const customRoleIdMap = new Map<string, string>();
    for (const cr of seed.hrCustomRoles) {
      const newRoleId = uid('crole');
      customRoleIdMap.set(cr.id, newRoleId);
      await tx.insert(hrCustomRoles).values({
        id: newRoleId,
        workspaceId,
        nameFa: cr.name.fa,
        nameEn: cr.name.en,
        description: cr.description ?? null,
        permissions: cr.permissions,
        createdAt: new Date(cr.createdAt),
      });
    }

    const compPlanIdMap = new Map<string, string>();
    for (const cp of seed.hrCompensationPlans) {
      const newPlanId = uid('cplan');
      compPlanIdMap.set(cp.id, newPlanId);
      await tx.insert(hrCompensationPlans).values({
        id: newPlanId,
        workspaceId,
        nameFa: cp.name.fa,
        nameEn: cp.name.en,
        modelType: cp.modelType,
        tierMode: cp.tierMode,
        defaultBaseSalaryCents: toCents(cp.defaultBaseSalaryUsd),
        flatCommissionBps: Math.round(cp.flatCommissionPercent * 100),
        tiers: cp.tiers,
        createdAt: new Date(cp.createdAt),
      });
    }

    const deptIdMap = new Map<string, string>();
    for (const dept of seed.hrDepartments) {
      deptIdMap.set(dept.id, uid('dept'));
    }

    const empIdMap = new Map<string, string>();
    for (const e of seed.employees) {
      const newEmpId = uid('emp');
      empIdMap.set(e.id, newEmpId);
      await tx.insert(employees).values({
        id: newEmpId,
        workspaceId,
        employeeCode: e.employeeCode ?? null,
        nameFa: e.name.fa,
        nameEn: e.name.en,
        roleFa: e.role.fa,
        roleEn: e.role.en,
        departmentFa: e.department.fa,
        departmentEn: e.department.en,
        departmentId: e.departmentId ? (deptIdMap.get(e.departmentId) ?? null) : null,
        email: e.email,
        phone: e.phone ?? null,
        status: e.status,
        customRoleId: e.customRoleId ? (customRoleIdMap.get(e.customRoleId) ?? null) : null,
        customPermissions: e.customPermissions ?? [],
        compensationPlanId: e.compensationPlanId
          ? (compPlanIdMap.get(e.compensationPlanId) ?? null)
          : null,
        compensationType: e.compensationType,
        commissionTierMode: e.commissionTierMode,
        baseSalaryCents: toCents(e.baseSalaryUsd),
        flatCommissionBps: Math.round(e.flatCommissionPercent * 100),
        commissionTiers: e.commissionTiers ?? [],
        monthlySalesCents: toCents(e.monthlySalesVolumeUsd),
        annualLeaveQuotaDays: e.annualLeaveQuotaDays ?? 26,
        joinedAt: new Date(e.joinedAt),
      });
    }

    for (const dept of seed.hrDepartments) {
      await tx.insert(hrDepartments).values({
        id: deptIdMap.get(dept.id)!,
        workspaceId,
        code: dept.code,
        nameFa: dept.name.fa,
        nameEn: dept.name.en,
        managerEmployeeId: dept.managerEmployeeId
          ? (empIdMap.get(dept.managerEmployeeId) ?? null)
          : null,
        description: dept.description ?? null,
        createdAt: new Date(dept.createdAt),
      });
    }

    for (const lr of seed.hrLeaveRequests) {
      const mappedEmpId = empIdMap.get(lr.employeeId);
      if (!mappedEmpId) continue;
      await tx.insert(hrLeaveRequests).values({
        id: uid('lvr'),
        workspaceId,
        employeeId: mappedEmpId,
        leaveType: lr.leaveType,
        durationUnit: lr.durationUnit,
        startDate: new Date(lr.startDate),
        endDate: new Date(lr.endDate),
        startTime: lr.startTime ?? null,
        endTime: lr.endTime ?? null,
        hoursCount: lr.hoursCount ? Math.round(lr.hoursCount) : null,
        reason: lr.reason,
        status: lr.status,
        reviewedByName: lr.reviewedByName ?? null,
        reviewedAt: lr.reviewedAt ? new Date(lr.reviewedAt) : null,
        createdAt: new Date(lr.createdAt),
      });
    }

    for (const adv of seed.hrSalaryAdvances) {
      const mappedEmpId = empIdMap.get(adv.employeeId);
      if (!mappedEmpId) continue;
      await tx.insert(hrSalaryAdvances).values({
        id: uid('adv'),
        workspaceId,
        number: adv.number,
        employeeId: mappedEmpId,
        amountCents: toCents(adv.amountUsd),
        reason: adv.reason,
        repaymentMonth: adv.repaymentMonth ?? null,
        status: adv.status,
        reviewedByName: adv.reviewedByName ?? null,
        reviewedAt: adv.reviewedAt ? new Date(adv.reviewedAt) : null,
        paidAt: adv.paidAt ? new Date(adv.paidAt) : null,
        journalEntryId: null,
        createdAt: new Date(adv.createdAt),
      });
    }

    for (const ps of seed.hrPayslips) {
      const mappedEmpId = empIdMap.get(ps.employeeId);
      if (!mappedEmpId) continue;
      await tx.insert(hrPayslips).values({
        id: uid('pay_hr'),
        workspaceId,
        number: ps.number,
        employeeId: mappedEmpId,
        periodLabel: ps.periodLabel,
        baseSalaryCents: toCents(ps.baseSalaryUsd),
        salesVolumeCents: toCents(ps.salesVolumeUsd),
        commissionCents: toCents(ps.commissionUsd),
        bonusCents: toCents(ps.bonusUsd),
        advanceDeductionCents: toCents(ps.advanceDeductionUsd),
        otherDeductionCents: toCents(ps.otherDeductionUsd),
        netPayableCents: toCents(ps.netPayableUsd),
        status: ps.status,
        notes: ps.notes ?? null,
        journalEntryId: null,
        issuedByName: ps.issuedByName ?? null,
        issuedAt: new Date(ps.issuedAt),
        paidAt: ps.paidAt ? new Date(ps.paidAt) : null,
        createdAt: new Date(ps.createdAt),
      });
    }

    await tx.insert(campaigns).values(
      seed.campaigns.map((c) => ({
        id: uid('cmp'),
        workspaceId,
        nameFa: c.name.fa,
        nameEn: c.name.en,
        channelFa: c.channel.fa,
        channelEn: c.channel.en,
        audienceFa: c.audience.fa,
        audienceEn: c.audience.en,
        sentCount: c.sentCount,
        conversionRateBps: Math.round(c.conversionRate * 100),
        status: c.status,
        launchedAt: new Date(c.launchedAt),
      })),
    );
  });
}

export async function getWorkspaceState(
  workspaceId: string,
): Promise<WorkspaceState> {
  const [
    wsRows,
    uiConfigRows,
    modRows,
    partyRows,
    dealRows,
    noteRows,
    categoryRows,
    catInitialRows,
    catLowStockRows,
    catalogAggRows,
    variantCountRows,
    categoryCountRows,
    warehouseRows,
    warehouseAggRows,
    movementRows,
    poRows,
    billRows,
    billPaymentRows,
    orderRows,
    projectRows,
    subtaskRows,
    taskCommentRows,
    timeEntryRows,
    accountRowsInitial,
    quoteRows,
    invoiceRows,
    invoicePayLinkRows,
    creditNoteRows,
    recurringRows,
    paymentRows,
    expenseRows,
    entryRows,
    lineRows,
    activityRows,
    autoRows,
    workflowRunRows,
    empRowsInitial,
    deptRowsInitial,
    customRoleRowsInitial,
    compPlanRowsInitial,
    leaveRows,
    advanceRows,
    payslipRowsInitial,
    campRows,
    leadFormRows,
    wsMemberAccessRows,
    wsPendingInviteRows,
    wsTaskRows,
    wsContractLabelRows,
  ] = await Promise.all([
    db.select().from(workspaces).where(eq(workspaces.id, workspaceId)).limit(1),
    db
      .select()
      .from(workspaceUiConfig)
      .where(eq(workspaceUiConfig.workspaceId, workspaceId))
      .limit(1),
    db
      .select()
      .from(workspaceModules)
      .where(eq(workspaceModules.workspaceId, workspaceId)),
    db
      .select()
      .from(parties)
      .where(eq(parties.workspaceId, workspaceId))
      .orderBy(desc(parties.createdAt)),
    db
      .select()
      .from(crmDeals)
      .where(eq(crmDeals.workspaceId, workspaceId))
      .orderBy(desc(crmDeals.updatedAt)),
    db
      .select()
      .from(partyNotes)
      .where(eq(partyNotes.workspaceId, workspaceId))
      .orderBy(desc(partyNotes.createdAt))
      .limit(120),
    db
      .select()
      .from(productCategories)
      .where(eq(productCategories.workspaceId, workspaceId)),
    db
      .select()
      .from(catalogItems)
      .where(eq(catalogItems.workspaceId, workspaceId))
      .orderBy(asc(catalogItems.sku))
      .limit(100),
    db
      .select()
      .from(catalogItems)
      .where(
        and(
          eq(catalogItems.workspaceId, workspaceId),
          eq(catalogItems.trackInventory, true),
          sql`(${catalogItems.stockOnHand} - ${catalogItems.stockReserved}) <= ${catalogItems.reorderPoint}`,
        ),
      )
      .orderBy(asc(catalogItems.sku))
      .limit(50),
    db
      .select({
        totalCount: sql<number>`count(*)::int`,
        physicalCount: sql<number>`count(*) filter (where ${catalogItems.itemType} = 'PHYSICAL_PRODUCT')::int`,
        serviceCount: sql<number>`count(*) filter (where ${catalogItems.itemType} != 'PHYSICAL_PRODUCT')::int`,
        availableUnits: sql<number>`coalesce(sum(greatest(0, ${catalogItems.stockOnHand} - ${catalogItems.stockReserved})) filter (where ${catalogItems.itemType} = 'PHYSICAL_PRODUCT'), 0)::int`,
        reservedUnits: sql<number>`coalesce(sum(${catalogItems.stockReserved}) filter (where ${catalogItems.itemType} = 'PHYSICAL_PRODUCT'), 0)::int`,
        totalCostCents: sql<number>`coalesce(sum(${catalogItems.stockOnHand}::bigint * coalesce(${catalogItems.costPriceCents}, 0)::bigint) filter (where ${catalogItems.itemType} = 'PHYSICAL_PRODUCT'), 0)::bigint`,
        lowStockCount: sql<number>`count(*) filter (where ${catalogItems.trackInventory} = true and (${catalogItems.stockOnHand} - ${catalogItems.stockReserved}) <= ${catalogItems.reorderPoint})::int`,
      })
      .from(catalogItems)
      .where(eq(catalogItems.workspaceId, workspaceId)),
    db
      .select({ totalVariants: count() })
      .from(productVariants)
      .where(eq(productVariants.workspaceId, workspaceId)),
    db
      .select({
        categoryId: catalogItems.categoryId,
        itemCount: sql<number>`count(*)::int`,
      })
      .from(catalogItems)
      .where(eq(catalogItems.workspaceId, workspaceId))
      .groupBy(catalogItems.categoryId),
    db
      .select()
      .from(warehouses)
      .where(eq(warehouses.workspaceId, workspaceId)),
    db
      .select({
        warehouseId: warehouseStocks.warehouseId,
        skuCount: sql<number>`count(distinct case when ${warehouseStocks.quantityOnHand} > 0 then ${warehouseStocks.catalogItemId} else null end)::int`,
        totalUnits: sql<number>`coalesce(sum(${warehouseStocks.quantityOnHand}), 0)::int`,
        totalReserved: sql<number>`coalesce(sum(${warehouseStocks.quantityReserved}), 0)::int`,
        totalCostCents: sql<number>`coalesce(sum(${warehouseStocks.quantityOnHand}::bigint * coalesce(${catalogItems.costPriceCents}, 0)::bigint), 0)::bigint`,
      })
      .from(warehouseStocks)
      .leftJoin(catalogItems, eq(warehouseStocks.catalogItemId, catalogItems.id))
      .where(eq(warehouseStocks.workspaceId, workspaceId))
      .groupBy(warehouseStocks.warehouseId),
    db
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.workspaceId, workspaceId))
      .orderBy(desc(stockMovements.createdAt))
      .limit(200),
    db
      .select()
      .from(purchaseOrders)
      .where(eq(purchaseOrders.workspaceId, workspaceId))
      .orderBy(desc(purchaseOrders.createdAt)),
    db
      .select()
      .from(vendorBills)
      .where(eq(vendorBills.workspaceId, workspaceId))
      .orderBy(desc(vendorBills.issuedAt)),
    db
      .select()
      .from(vendorBillPayments)
      .where(eq(vendorBillPayments.workspaceId, workspaceId))
      .orderBy(desc(vendorBillPayments.paidAt)),
    db
      .select()
      .from(salesOrders)
      .where(eq(salesOrders.workspaceId, workspaceId))
      .orderBy(desc(salesOrders.createdAt)),
    db
      .select()
      .from(projects)
      .where(eq(projects.workspaceId, workspaceId))
      .orderBy(desc(projects.createdAt)),
    db
      .select()
      .from(projectSubtasks)
      .where(eq(projectSubtasks.workspaceId, workspaceId)),
    db
      .select()
      .from(projectTaskComments)
      .where(eq(projectTaskComments.workspaceId, workspaceId))
      .orderBy(desc(projectTaskComments.createdAt)),
    db
      .select()
      .from(timeEntries)
      .where(eq(timeEntries.workspaceId, workspaceId))
      .orderBy(desc(timeEntries.startedAt)),
    db
      .select()
      .from(ledgerAccounts)
      .where(eq(ledgerAccounts.workspaceId, workspaceId)),
    db
      .select()
      .from(financeQuotes)
      .where(eq(financeQuotes.workspaceId, workspaceId))
      .orderBy(desc(financeQuotes.createdAt)),
    db
      .select()
      .from(invoices)
      .where(eq(invoices.workspaceId, workspaceId))
      .orderBy(desc(invoices.issuedAt)),
    db
      .select()
      .from(invoicePaymentLinks)
      .where(eq(invoicePaymentLinks.workspaceId, workspaceId))
      .orderBy(desc(invoicePaymentLinks.createdAt)),
    db
      .select()
      .from(creditNotes)
      .where(eq(creditNotes.workspaceId, workspaceId))
      .orderBy(desc(creditNotes.issuedAt)),
    db
      .select()
      .from(recurringInvoices)
      .where(eq(recurringInvoices.workspaceId, workspaceId))
      .orderBy(recurringInvoices.nextRunDate),
    db
      .select()
      .from(invoicePayments)
      .where(eq(invoicePayments.workspaceId, workspaceId))
      .orderBy(desc(invoicePayments.paidAt)),
    db
      .select()
      .from(financeExpenses)
      .where(eq(financeExpenses.workspaceId, workspaceId))
      .orderBy(desc(financeExpenses.expenseDate)),
    db
      .select()
      .from(journalEntries)
      .where(eq(journalEntries.workspaceId, workspaceId))
      .orderBy(desc(journalEntries.createdAt)),
    db
      .select()
      .from(journalLines)
      .where(eq(journalLines.workspaceId, workspaceId)),
    db
      .select()
      .from(activities)
      .where(eq(activities.workspaceId, workspaceId))
      .orderBy(desc(activities.createdAt))
      .limit(40),
    db
      .select()
      .from(automations)
      .where(eq(automations.workspaceId, workspaceId)),
    db
      .select()
      .from(workflowRuns)
      .where(eq(workflowRuns.workspaceId, workspaceId))
      .orderBy(desc(workflowRuns.createdAt))
      .limit(80),
    db.select().from(employees).where(eq(employees.workspaceId, workspaceId)),
    db
      .select()
      .from(hrDepartments)
      .where(eq(hrDepartments.workspaceId, workspaceId))
      .orderBy(asc(hrDepartments.code)),
    db
      .select()
      .from(hrCustomRoles)
      .where(eq(hrCustomRoles.workspaceId, workspaceId))
      .orderBy(asc(hrCustomRoles.createdAt)),
    db
      .select()
      .from(hrCompensationPlans)
      .where(eq(hrCompensationPlans.workspaceId, workspaceId))
      .orderBy(asc(hrCompensationPlans.createdAt)),
    db
      .select()
      .from(hrLeaveRequests)
      .where(eq(hrLeaveRequests.workspaceId, workspaceId))
      .orderBy(desc(hrLeaveRequests.createdAt)),
    db
      .select()
      .from(hrSalaryAdvances)
      .where(eq(hrSalaryAdvances.workspaceId, workspaceId))
      .orderBy(desc(hrSalaryAdvances.createdAt)),
    db
      .select()
      .from(hrPayslips)
      .where(eq(hrPayslips.workspaceId, workspaceId))
      .orderBy(desc(hrPayslips.issuedAt)),
    db.select().from(campaigns).where(eq(campaigns.workspaceId, workspaceId)),
    db
      .select()
      .from(marketingLeadForms)
      .where(eq(marketingLeadForms.workspaceId, workspaceId))
      .orderBy(desc(marketingLeadForms.createdAt)),
    db
      .select({
        membershipId: memberships.id,
        userId: users.id,
        fullName: users.fullName,
        email: users.email,
        role: memberships.role,
        dataScope: memberships.dataScope,
        status: memberships.status,
        userStatus: users.status,
      })
      .from(memberships)
      .innerJoin(users, eq(memberships.userId, users.id))
      .where(eq(memberships.workspaceId, workspaceId)),
    db
      .select({
        id: invitations.id,
        email: invitations.email,
        role: invitations.role,
        expiresAt: invitations.expiresAt,
      })
      .from(invitations)
      .where(
        and(
          eq(invitations.workspaceId, workspaceId),
          eq(invitations.status, 'pending'),
          gt(invitations.expiresAt, new Date()),
        ),
      )
      .orderBy(desc(invitations.createdAt)),
    db
      .select()
      .from(workspaceTasks)
      .where(eq(workspaceTasks.workspaceId, workspaceId))
      .orderBy(asc(workspaceTasks.dueAt), desc(workspaceTasks.createdAt)),
    db
      .select({
        id: contracts.id,
        number: contracts.number,
        title: contracts.title,
      })
      .from(contracts)
      .where(eq(contracts.workspaceId, workspaceId)),
  ]);

  const ws = wsRows[0];
  if (!ws) {
    throw new Error('Workspace not found.');
  }

  // Merge initial 100 catalog rows + any low-stock rows beyond the first 100
  const catRowMap = new Map<string, (typeof catInitialRows)[number]>();
  for (const r of catInitialRows) catRowMap.set(r.id, r);
  for (const r of catLowStockRows) {
    if (!catRowMap.has(r.id)) catRowMap.set(r.id, r);
  }
  const catRows = Array.from(catRowMap.values());
  const hydratedCatIds = catRows.map((c) => c.id);

  // Scoped batch fetch of productVariants and warehouseStocks only for hydrated catalog items
  const [variantRows, whStockRows] =
    hydratedCatIds.length > 0
      ? await Promise.all([
          db
            .select()
            .from(productVariants)
            .where(
              and(
                eq(productVariants.workspaceId, workspaceId),
                inArray(productVariants.catalogItemId, hydratedCatIds),
              ),
            )
            .orderBy(asc(productVariants.sku)),
          db
            .select()
            .from(warehouseStocks)
            .where(
              and(
                eq(warehouseStocks.workspaceId, workspaceId),
                inArray(warehouseStocks.catalogItemId, hydratedCatIds),
              ),
            ),
        ])
      : [[], []];

  const categoryCountMap = new Map<string, number>();
  for (const row of categoryCountRows) {
    if (row.categoryId) {
      categoryCountMap.set(row.categoryId, Number(row.itemCount) || 0);
    }
  }

  const catAgg = catalogAggRows[0];
  const totalVariantsCount = Number(variantCountRows[0]?.totalVariants ?? 0);
  const whAggMap = new Map(
    warehouseAggRows.map((row) => [
      row.warehouseId,
      {
        warehouseId: row.warehouseId,
        skuCount: Number(row.skuCount) || 0,
        totalUnits: Number(row.totalUnits) || 0,
        totalReserved: Number(row.totalReserved) || 0,
        totalCostValueUsd: fromCents(Number(row.totalCostCents) || 0),
      },
    ]),
  );

  let accountRows = accountRowsInitial;
  const existingCodes = new Set(accountRows.map((a) => a.code));
  const missingAccounts = DEFAULT_LEDGER_ACCOUNTS.filter(
    (acc) => !existingCodes.has(acc.code),
  );
  if (missingAccounts.length > 0) {
    await db
      .insert(ledgerAccounts)
      .values(
        missingAccounts.map((acc) => ({
          id: uid('acc'),
          workspaceId,
          code: acc.code,
          nameFa: acc.name.fa,
          nameEn: acc.name.en,
          accountType: acc.type,
          isSystem: acc.isSystem,
        })),
      )
      .onConflictDoNothing();
    accountRows = await db
      .select()
      .from(ledgerAccounts)
      .where(eq(ledgerAccounts.workspaceId, workspaceId));
  }
  accountRows.sort((a, b) => a.code.localeCompare(b.code));

  let deptRows = deptRowsInitial;
  let customRoleRows = customRoleRowsInitial;
  let compPlanRows = compPlanRowsInitial;

  if (
    empRowsInitial.length > 0 &&
    deptRows.length === 0 &&
    customRoleRows.length === 0 &&
    compPlanRows.length === 0
  ) {
    const seedDefaults = createInitialWorkspaceState();
    await db
      .insert(hrDepartments)
      .values(
        seedDefaults.hrDepartments.map((d, idx) => ({
          id: uid('dept'),
          workspaceId,
          code: d.code,
          nameFa: d.name.fa,
          nameEn: d.name.en,
          managerEmployeeId: empRowsInitial[idx]?.id ?? null,
          description: d.description ?? null,
        })),
      )
      .onConflictDoNothing();
    await db
      .insert(hrCustomRoles)
      .values(
        seedDefaults.hrCustomRoles.map((cr) => ({
          id: uid('crole'),
          workspaceId,
          nameFa: cr.name.fa,
          nameEn: cr.name.en,
          description: cr.description ?? null,
          permissions: cr.permissions,
        })),
      )
      .onConflictDoNothing();
    await db
      .insert(hrCompensationPlans)
      .values(
        seedDefaults.hrCompensationPlans.map((cp) => ({
          id: uid('cplan'),
          workspaceId,
          nameFa: cp.name.fa,
          nameEn: cp.name.en,
          modelType: cp.modelType,
          tierMode: cp.tierMode,
          defaultBaseSalaryCents: toCents(cp.defaultBaseSalaryUsd),
          flatCommissionBps: Math.round(cp.flatCommissionPercent * 100),
          tiers: cp.tiers,
        })),
      )
      .onConflictDoNothing();

    [deptRows, customRoleRows, compPlanRows] = await Promise.all([
      db
        .select()
        .from(hrDepartments)
        .where(eq(hrDepartments.workspaceId, workspaceId))
        .orderBy(asc(hrDepartments.code)),
      db
        .select()
        .from(hrCustomRoles)
        .where(eq(hrCustomRoles.workspaceId, workspaceId))
        .orderBy(asc(hrCustomRoles.createdAt)),
      db
        .select()
        .from(hrCompensationPlans)
        .where(eq(hrCompensationPlans.workspaceId, workspaceId))
        .orderBy(asc(hrCompensationPlans.createdAt)),
    ]);
  }

  let payslipRows = payslipRowsInitial;
  if (empRowsInitial.length > 0 && payslipRows.length === 0) {
    const seedDefaults = createInitialWorkspaceState();
    const backfilledPayslips = seedDefaults.hrPayslips
      .map((ps, idx) => {
        const targetEmp = empRowsInitial[idx] ?? empRowsInitial[0];
        if (!targetEmp) return null;
        return {
          id: uid('pay_hr'),
          workspaceId,
          number: ps.number,
          employeeId: targetEmp.id,
          periodLabel: ps.periodLabel,
          baseSalaryCents: toCents(ps.baseSalaryUsd),
          salesVolumeCents: toCents(ps.salesVolumeUsd),
          commissionCents: toCents(ps.commissionUsd),
          bonusCents: toCents(ps.bonusUsd),
          advanceDeductionCents: toCents(ps.advanceDeductionUsd),
          otherDeductionCents: toCents(ps.otherDeductionUsd),
          netPayableCents: toCents(ps.netPayableUsd),
          status: ps.status,
          notes: ps.notes ?? null,
          journalEntryId: null,
          issuedByName: ps.issuedByName ?? null,
          issuedAt: new Date(ps.issuedAt),
          paidAt: ps.paidAt ? new Date(ps.paidAt) : null,
          createdAt: new Date(ps.createdAt),
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    if (backfilledPayslips.length > 0) {
      await db.insert(hrPayslips).values(backfilledPayslips).onConflictDoNothing();
      payslipRows = await db
        .select()
        .from(hrPayslips)
        .where(eq(hrPayslips.workspaceId, workspaceId))
        .orderBy(desc(hrPayslips.issuedAt));
    }
  }

  const enabledMap = new Map<string, boolean>(
    modRows.map((m) => [m.moduleId, m.enabled]),
  );

  const uiRow = uiConfigRows[0];
  const resolvedUiConfig: WorkspaceUiConfig = uiRow
    ? {
        businessMode: (uiRow.businessMode as BusinessMode) || 'hybrid',
        primaryActionMode: (uiRow.primaryActionMode as PrimaryActionMode) || 'quick_menu',
        dealConversionTargets: Array.isArray(uiRow.dealConversionTargets)
          ? (uiRow.dealConversionTargets as DealConversionTarget[])
          : [...DEFAULT_WORKSPACE_UI_CONFIG.dealConversionTargets],
        hiddenNavSections: Array.isArray(uiRow.hiddenNavSections)
          ? (uiRow.hiddenNavSections as NavSection[])
          : [],
        sidebarOrder: Array.isArray(uiRow.sidebarOrder)
          ? (uiRow.sidebarOrder as NavSection[])
          : [],
        labelOverrides:
          uiRow.labelOverrides && typeof uiRow.labelOverrides === 'object'
            ? uiRow.labelOverrides
            : {},
      }
    : {
        ...DEFAULT_WORKSPACE_UI_CONFIG,
        dealConversionTargets: [...DEFAULT_WORKSPACE_UI_CONFIG.dealConversionTargets],
        hiddenNavSections: [],
        sidebarOrder: [],
        labelOverrides: {},
      };

  const mappedWhStocks = whStockRows.map((s) => ({
    id: s.id,
    warehouseId: s.warehouseId,
    catalogItemId: s.catalogItemId,
    variantId: s.variantId ?? undefined,
    quantityOnHand: s.quantityOnHand,
    quantityReserved: s.quantityReserved,
    updatedAt: s.updatedAt.toISOString(),
  }));

  const effectiveTaxRateBps = resolveWorkspaceTaxRateBps(ws);
  const defaultTaxLabelFa =
    ws.countryPack === 'pack-ir-essentials'
      ? 'مالیات بر ارزش افزوده'
      : 'مالیات فروش';
  const defaultTaxLabelEn =
    ws.countryPack === 'pack-ir-essentials' ? 'VAT' : 'Sales Tax';

  const fxSnapshot = await getWorkspaceFxRates(workspaceId);

  const resolvedWsCountryCode =
    ws.countryCode?.trim().toUpperCase() ||
    (ws.countryPack === 'pack-ir-essentials' ? 'IR' : 'US');
  const wsCountryProfile = getCountryProfile(resolvedWsCountryCode);

  const deptById = new Map(
    deptRows.map((d) => [d.id, { fa: d.nameFa, en: d.nameEn }]),
  );
  const empDeptByEmail = new Map<string, string>();
  for (const emp of empRowsInitial) {
    if (emp.departmentId) {
      empDeptByEmail.set(emp.email.trim().toLowerCase(), emp.departmentId);
    }
  }

  const userNameById = new Map<string, string>();
  const teamOwners: TeamOwnerSummary[] = [];
  for (const m of wsMemberAccessRows) {
    userNameById.set(m.userId, m.fullName);
    if (m.status === 'active' && m.userStatus === 'active') {
      const deptId = empDeptByEmail.get(m.email.trim().toLowerCase());
      teamOwners.push({
        userId: m.userId,
        fullName: m.fullName,
        email: m.email,
        role: m.role as WorkspaceRole,
        dataScope:
          m.role === 'owner' || m.role === 'admin'
            ? 'all'
            : normalizeDataScope(m.dataScope),
        departmentId: deptId,
        departmentName: deptId ? deptById.get(deptId) : undefined,
      });
    }
  }

  return {
    config: {
      id: ws.id,
      slug: ws.slug,
      name: { fa: ws.nameFa, en: ws.nameEn },
      locale: ws.locale as Locale,
      calendar: ws.calendar as CalendarSystem,
      currency: ws.currency as CurrencyCode,
      countryCode: resolvedWsCountryCode,
      countryPack: ws.countryPack as CountryPackId,
      fiscalYearStart: { fa: ws.fiscalYearStartFa, en: ws.fiscalYearStartEn },
      defaultTaxRateBps: effectiveTaxRateBps,
      taxLabel: {
        fa: ws.taxLabelFa?.trim() || defaultTaxLabelFa,
        en: ws.taxLabelEn?.trim() || defaultTaxLabelEn,
      },
      taxInclusive: Boolean(ws.taxInclusive),
      timezone: ws.timezone || wsCountryProfile.timezone || 'UTC',
      invoicePrefix: ws.invoicePrefix || 'INV',
      defaultPaymentTermsDays:
        typeof ws.defaultPaymentTermsDays === 'number'
          ? ws.defaultPaymentTermsDays
          : 14,
      businessLegalName: ws.businessLegalName ?? '',
      businessTaxId: ws.businessTaxId ?? '',
      businessPhone: ws.businessPhone ?? '',
      businessEmail: ws.businessEmail ?? '',
      businessAddress: ws.businessAddress ?? '',
      invoiceFooterNote: ws.invoiceFooterNote ?? '',
      fxRates: fxSnapshot.rates,
      fxRateEntries: fxSnapshot.entries,
      uiConfig: resolvedUiConfig,
    },
    modules: MODULE_MANIFEST_DEFINITIONS.map((def) => ({
      ...def,
      enabled:
        isModuleAllowedInEdition(def.id) &&
        (enabledMap.has(def.id) ? enabledMap.get(def.id)! : def.enabled),
    })),
    parties: partyRows.map((p) => {
      const storedPhones = Array.isArray(p.phones) ? p.phones : [];
      const normalizedPhones =
        storedPhones.length > 0
          ? storedPhones
          : p.phone && p.phone !== '—'
            ? [{ id: `${p.id}_primary`, number: p.phone, role: '' }]
            : [];
      return {
        id: p.id,
        code: p.code,
        name: { fa: p.nameFa, en: p.nameEn },
        contactName: { fa: p.contactFa, en: p.contactEn },
        email: p.email,
        phone: normalizedPhones[0]?.number || p.phone,
        phones: normalizedPhones,
        city: { fa: p.cityFa, en: p.cityEn },
        roles: p.roles as PartyRole[],
        source: (p.source || 'direct') as PartySource,
        leadScore: p.leadScore ?? 50,
        nextFollowUpAt: p.nextFollowUpAt ? p.nextFollowUpAt.toISOString() : undefined,
        preferredCurrency: isSupportedCurrency(p.preferredCurrency)
          ? p.preferredCurrency
          : undefined,
        taxId: p.taxId ?? undefined,
        taxCountryCode: p.taxCountryCode ?? undefined,
        taxExemptReason: isTaxExemptReason(p.taxExemptReason)
          ? p.taxExemptReason
          : undefined,
        lifetimeValueUsd: fromCents(
          (p.lifetimeValueCents ?? 0) + (p.manualLifetimeValueCents ?? 0),
        ),
        manualLifetimeValueUsd: fromCents(p.manualLifetimeValueCents ?? 0),
        ownerUserId: p.ownerUserId ?? undefined,
        ownerDisplayName: p.ownerUserId ? userNameById.get(p.ownerUserId) : undefined,
        createdAt: p.createdAt.toISOString(),
      };
    }),
    deals: dealRows.map((d) => ({
      id: d.id,
      code: d.code,
      partyId: d.partyId,
      title: { fa: d.titleFa, en: d.titleEn },
      stage: d.stage as DealStage,
      valueUsd: fromCents(d.valueCents),
      probability: d.probability,
      expectedCloseAt: d.expectedCloseAt.toISOString(),
      ownerName: { fa: d.ownerNameFa, en: d.ownerNameEn },
      ownerUserId: d.ownerUserId ?? undefined,
      ownerDisplayName: d.ownerUserId
        ? userNameById.get(d.ownerUserId) ?? d.ownerNameFa
        : d.ownerNameFa,
      source: (d.source || 'direct') as PartySource,
      linkedOrderId: d.linkedOrderId ?? undefined,
      linkedProjectId: d.linkedProjectId ?? undefined,
      linkedQuoteId: d.linkedQuoteId ?? undefined,
      linkedContractId: d.linkedContractId ?? undefined,
      notes: d.notes ?? undefined,
      createdAt: d.createdAt.toISOString(),
      updatedAt: d.updatedAt.toISOString(),
    })),
    partyNotes: noteRows.map((n) => ({
      id: n.id,
      partyId: n.partyId,
      dealId: n.dealId ?? undefined,
      kind: n.kind as PartyNoteKind,
      authorName: n.authorName,
      content: n.content,
      phoneNumber: n.phoneNumber ?? undefined,
      phoneRole: n.phoneRole ?? undefined,
      followUpAt: n.followUpAt ? n.followUpAt.toISOString() : undefined,
      createdAt: n.createdAt.toISOString(),
    })),
    categories: categoryRows.map((cat) => ({
      id: cat.id,
      name: { fa: cat.nameFa, en: cat.nameEn },
      slug: cat.slug,
      parentId: cat.parentId ?? undefined,
      itemCount: categoryCountMap.get(cat.id) ?? 0,
      createdAt: cat.createdAt.toISOString(),
    })),
    warehouses: warehouseRows.map((w) => ({
      id: w.id,
      code: w.code,
      name: { fa: w.nameFa, en: w.nameEn },
      city: { fa: w.cityFa, en: w.cityEn },
      address: w.address ?? undefined,
      isDefault: w.isDefault,
      status: w.status as 'active' | 'inactive',
      createdAt: w.createdAt.toISOString(),
    })),
    warehouseStocks: mappedWhStocks,
    stockMovements: movementRows.map((m) => {
      const cat = catRowMap.get(m.catalogItemId);
      const variant = m.variantId
        ? variantRows.find((v) => v.id === m.variantId)
        : undefined;
      return {
        id: m.id,
        number: m.number,
        movementType: m.movementType as StockMovementType,
        catalogItemId: m.catalogItemId,
        itemSku: cat?.sku,
        itemName: cat ? { fa: cat.nameFa, en: cat.nameEn } : undefined,
        variantId: m.variantId ?? undefined,
        variantSku: variant?.sku,
        variantName: variant ? { fa: variant.nameFa, en: variant.nameEn } : undefined,
        fromWarehouseId: m.fromWarehouseId ?? undefined,
        toWarehouseId: m.toWarehouseId ?? undefined,
        quantity: m.quantity,
        referenceType: m.referenceType ?? undefined,
        referenceId: m.referenceId ?? undefined,
        note: m.note ?? undefined,
        createdByName: m.createdByName,
        createdAt: m.createdAt.toISOString(),
      };
    }),
    purchaseOrders: poRows.map((po) => ({
      id: po.id,
      number: po.number,
      vendorId: po.vendorId,
      warehouseId: po.warehouseId,
      status: po.status as PurchaseOrderStatus,
      lines: po.lines.map((l) => ({
        itemId: l.itemId,
        variantId: l.variantId,
        description: l.description,
        orderedQty: l.orderedQty,
        receivedQty: l.receivedQty,
        unitCostUsd: fromCents(l.unitCostCents),
      })),
      subtotalUsd: fromCents(po.subtotalCents),
      taxRate: po.taxRateBps / 10000,
      taxUsd: fromCents(po.taxCents),
      totalUsd: fromCents(po.totalCents),
      expectedDate: po.expectedDate ? po.expectedDate.toISOString() : undefined,
      notes: po.notes ?? undefined,
      linkedBillId: po.linkedBillId ?? undefined,
      createdByName: po.createdByName,
      createdAt: po.createdAt.toISOString(),
      receivedAt: po.receivedAt ? po.receivedAt.toISOString() : undefined,
    })),
    vendorBills: billRows.map((b) => ({
      id: b.id,
      number: b.number,
      vendorId: b.vendorId,
      purchaseOrderId: b.purchaseOrderId ?? undefined,
      status: b.status as VendorBillStatus,
      subtotalUsd: fromCents(b.subtotalCents),
      taxRate: b.taxRateBps / 10000,
      taxUsd: fromCents(b.taxCents),
      totalUsd: fromCents(b.totalCents),
      paidUsd: fromCents(b.paidCents),
      issuedAt: b.issuedAt.toISOString(),
      dueDate: b.dueDate ? b.dueDate.toISOString() : undefined,
      paidAt: b.paidAt ? b.paidAt.toISOString() : undefined,
      notes: b.notes ?? undefined,
      createdByName: b.createdByName,
      payments: billPaymentRows
        .filter((vp) => vp.billId === b.id)
        .map((vp) => ({
          id: vp.id,
          billId: vp.billId,
          amountUsd: fromCents(vp.amountCents),
          method: vp.method as PaymentMethod,
          reference: vp.reference,
          note: vp.note ?? undefined,
          paidAt: vp.paidAt.toISOString(),
        })),
    })),
    catalog: catRows.map((c) => {
      const itemVariants = variantRows
        .filter((v) => v.catalogItemId === c.id)
        .map((v) => ({
          id: v.id,
          catalogItemId: v.catalogItemId,
          sku: v.sku,
          barcode: v.barcode ?? undefined,
          name: { fa: v.nameFa, en: v.nameEn },
          attributes: v.attributes ?? {},
          priceDeltaUsd: fromCents(v.priceDeltaCents),
          costPriceUsd: fromCents(v.costPriceCents),
          stockOnHand: v.stockOnHand,
          stockReserved: v.stockReserved,
          createdAt: v.createdAt.toISOString(),
        }));
      const itemWarehouseStocks = mappedWhStocks.filter(
        (s) => s.catalogItemId === c.id,
      );
      return {
        id: c.id,
        sku: c.sku,
        barcode: c.barcode ?? undefined,
        categoryId: c.categoryId ?? undefined,
        name: { fa: c.nameFa, en: c.nameEn },
        itemType: c.itemType as CatalogItemType,
        unitPriceUsd: fromCents(c.unitPriceCents),
        costPriceUsd: fromCents(c.costPriceCents ?? 0),
        trackInventory: c.trackInventory,
        hasVariants: c.hasVariants || itemVariants.length > 0,
        stockOnHand: c.stockOnHand,
        stockReserved: c.stockReserved,
        reorderPoint: c.reorderPoint,
        imageUrl: c.imageUrl ?? undefined,
        isPublished: c.isPublished ?? true,
        isFeatured: c.isFeatured ?? false,
        compareAtPriceUsd: c.compareAtPriceCents
          ? fromCents(c.compareAtPriceCents)
          : undefined,
        storeDescription:
          c.storeDescriptionFa || c.storeDescriptionEn
            ? {
                fa: c.storeDescriptionFa ?? c.storeDescriptionEn ?? '',
                en: c.storeDescriptionEn ?? c.storeDescriptionFa ?? '',
              }
            : undefined,
        storeSlug: c.storeSlug ?? undefined,
        seoTitle:
          c.seoTitleFa || c.seoTitleEn
            ? {
                fa: c.seoTitleFa ?? c.seoTitleEn ?? '',
                en: c.seoTitleEn ?? c.seoTitleFa ?? '',
              }
            : undefined,
        seoDescription:
          c.seoDescriptionFa || c.seoDescriptionEn
            ? {
                fa: c.seoDescriptionFa ?? c.seoDescriptionEn ?? '',
                en: c.seoDescriptionEn ?? c.seoDescriptionFa ?? '',
              }
            : undefined,
        projectTemplateTasks: c.projectTemplateTasks ?? undefined,
        variants: itemVariants,
        warehouseStocks: itemWarehouseStocks,
      };
    }),
    catalogMetrics: {
      totalCatalogCount: Number(catAgg?.totalCount ?? 0),
      physicalItemsCount: Number(catAgg?.physicalCount ?? 0),
      serviceItemsCount: Number(catAgg?.serviceCount ?? 0),
      totalVariantsCount,
      availableUnits: Number(catAgg?.availableUnits ?? 0),
      reservedUnits: Number(catAgg?.reservedUnits ?? 0),
      totalCostValueUsd: fromCents(Number(catAgg?.totalCostCents ?? 0)),
      lowStockCount: Number(catAgg?.lowStockCount ?? 0),
      warehouses: warehouseRows.map(
        (w) =>
          whAggMap.get(w.id) ?? {
            warehouseId: w.id,
            skuCount: 0,
            totalUnits: 0,
            totalReserved: 0,
            totalCostValueUsd: 0,
          },
      ),
    },
    orders: (() => {
      const fulfilledAtByOrderId = new Map<string, string>();
      for (const m of movementRows) {
        if (
          m.movementType === 'sales_dispatch' &&
          m.referenceType === 'sales_order' &&
          m.referenceId &&
          !fulfilledAtByOrderId.has(m.referenceId)
        ) {
          fulfilledAtByOrderId.set(m.referenceId, m.createdAt.toISOString());
        }
      }
      for (const a of activityRows) {
        if (
          a.eventName === 'sales.order.fulfilled' &&
          a.entityType === 'order' &&
          a.entityId &&
          !fulfilledAtByOrderId.has(a.entityId)
        ) {
          fulfilledAtByOrderId.set(a.entityId, a.createdAt.toISOString());
        }
      }
      return orderRows.map((o) => ({
        id: o.id,
        number: o.number,
        partyId: o.partyId,
        warehouseId: o.warehouseId ?? undefined,
        status: o.status as OrderStatus,
        lines: o.lines.map((l) => ({
          itemId: l.itemId,
          description: l.description,
          quantity: l.quantity,
          unitPriceUsd: fromCents(l.unitPriceCents),
        })),
        subtotalUsd: fromCents(o.subtotalCents),
        taxRate: o.taxRateBps / 10000,
        taxUsd: fromCents(o.taxCents),
        totalUsd: fromCents(o.totalCents),
        createdAt: o.createdAt.toISOString(),
        confirmedAt: o.confirmedAt ? o.confirmedAt.toISOString() : undefined,
        fulfilledAt: fulfilledAtByOrderId.get(o.id),
        linkedInvoiceId: o.linkedInvoiceId ?? undefined,
        linkedProjectId: o.linkedProjectId ?? undefined,
        ownerUserId: o.ownerUserId ?? undefined,
        ownerDisplayName: o.ownerUserId ? userNameById.get(o.ownerUserId) : undefined,
      }));
    })(),
    projects: projectRows.map((p) => ({
      id: p.id,
      code: p.code,
      title: { fa: p.titleFa, en: p.titleEn },
      description: p.description ?? undefined,
      partyId: p.partyId,
      linkedOrderId: p.linkedOrderId ?? undefined,
      hourlyRateUsd: fromCents(p.hourlyRateCents ?? 8500),
      status: p.status as 'active' | 'completed',
      createdAt: p.createdAt.toISOString(),
      tasks: wsTaskRows
        .filter((wt) => wt.entityType === 'project' && wt.entityId === p.id)
        .map((wt) => {
          const resolvedAssignee =
            (wt.assigneeUserId ? userNameById.get(wt.assigneeUserId) : undefined) ??
            wt.assigneeName ??
            '';
          return {
            id: wt.id,
            title: { fa: wt.title, en: wt.title },
            description: wt.description ?? undefined,
            taskType: (wt.taskType || 'todo') as WorkspaceTaskType,
            assigneeUserId: wt.assigneeUserId ?? undefined,
            assignee: { fa: resolvedAssignee, en: resolvedAssignee },
            status: (wt.status || 'todo') as TaskStatus,
            priority: (wt.priority || 'medium') as TaskPriority,
            estimatedMinutes: wt.estimatedMinutes ?? 120,
            dueDate: (wt.dueAt ?? wt.createdAt).toISOString(),
            outcomeNote: wt.outcomeNote ?? undefined,
            subtasks: subtaskRows
              .filter((sub) => sub.taskId === wt.id)
              .map((sub) => ({
                id: sub.id,
                taskId: sub.taskId,
                title: sub.title,
                completed: sub.completed,
                createdAt: sub.createdAt.toISOString(),
              })),
            comments: taskCommentRows
              .filter((cmt) => cmt.taskId === wt.id)
              .map((cmt) => ({
                id: cmt.id,
                projectId: cmt.projectId ?? p.id,
                taskId: cmt.taskId,
                authorUserId: cmt.authorUserId ?? undefined,
                authorName: cmt.authorName,
                content: cmt.content,
                createdAt: cmt.createdAt.toISOString(),
              })),
          };
        }),
    })),
    timeEntries: timeEntryRows.map((te) => ({
      id: te.id,
      projectId: te.projectId,
      taskId: te.taskId ?? undefined,
      userId: te.userId ?? undefined,
      userName: te.userName,
      description: te.description,
      startedAt: te.startedAt.toISOString(),
      endedAt: te.endedAt ? te.endedAt.toISOString() : undefined,
      durationMinutes: te.durationMinutes,
      billable: te.billable,
      hourlyRateUsd: fromCents(te.hourlyRateCents ?? 8500),
      invoiceId: te.invoiceId ?? undefined,
      createdAt: te.createdAt.toISOString(),
    })),
    accounts: accountRows.map((acc) => ({
      id: acc.id,
      code: acc.code,
      name: { fa: acc.nameFa, en: acc.nameEn },
      type: acc.accountType as AccountType,
      isSystem: acc.isSystem,
      createdAt: acc.createdAt.toISOString(),
    })),
    quotes: quoteRows.map((qt) => ({
      id: qt.id,
      number: qt.number,
      partyId: qt.partyId,
      status: qt.status as QuoteStatus,
      lines: qt.lines.map((l) => ({
        description: l.description,
        quantity: l.quantity,
        unitPriceUsd: fromCents(l.unitPriceCents),
        itemId: l.itemId,
      })),
      subtotalUsd: fromCents(qt.subtotalCents),
      taxRate: qt.taxRateBps / 10000,
      taxUsd: fromCents(qt.taxCents),
      totalUsd: fromCents(qt.totalCents),
      taxTreatment: isInvoiceTaxTreatment(qt.taxTreatment)
        ? qt.taxTreatment
        : undefined,
      taxExemptNote: qt.taxExemptNote ?? undefined,
      customerTaxId: qt.customerTaxId ?? undefined,
      customerCountryCode: qt.customerCountryCode ?? undefined,
      validUntil: qt.validUntil.toISOString(),
      notes: qt.notes ?? undefined,
      linkedInvoiceId: qt.linkedInvoiceId ?? undefined,
      ownerUserId: qt.ownerUserId ?? undefined,
      ownerDisplayName: qt.ownerUserId ? userNameById.get(qt.ownerUserId) : undefined,
      createdAt: qt.createdAt.toISOString(),
    })),
    invoices: invoiceRows.map((inv) => {
      const effectivePaidCents =
        inv.status === 'paid' && inv.paidCents === 0
          ? inv.totalCents
          : inv.paidCents;
      const activePayLink = invoicePayLinkRows.find(
        (l) =>
          l.invoiceId === inv.id &&
          (l.status === 'active' || l.status === 'pending'),
      );
      return {
        id: inv.id,
        number: inv.number,
        partyId: inv.partyId,
        orderId: inv.orderId ?? undefined,
        projectId: inv.projectId ?? undefined,
        quoteId: inv.quoteId ?? undefined,
        status: inv.status as InvoiceStatus,
        subtotalUsd: fromCents(inv.subtotalCents),
        taxRate: inv.taxRateBps / 10000,
        taxUsd: fromCents(inv.taxCents),
        totalUsd: fromCents(inv.totalCents),
        paidUsd: fromCents(effectivePaidCents),
        creditedUsd: fromCents(inv.creditedCents ?? 0),
        countryPack: inv.countryPack as CountryPackId,
        currencyCode: isSupportedCurrency(inv.currencyCode)
          ? inv.currencyCode
          : (ws.currency as CurrencyCode),
        fxRateAtIssue: inv.fxRateMicros ? microsToRate(inv.fxRateMicros) : undefined,
        fxGainLossUsd: inv.fxGainLossCents ? fromCents(inv.fxGainLossCents) : 0,
        taxTreatment: isInvoiceTaxTreatment(inv.taxTreatment)
          ? inv.taxTreatment
          : undefined,
        taxExemptNote: inv.taxExemptNote ?? undefined,
        customerTaxId: inv.customerTaxId ?? undefined,
        customerCountryCode: inv.customerCountryCode ?? undefined,
        paymentLinkToken: activePayLink?.token,
        issuedAt: inv.issuedAt.toISOString(),
        dueDate: inv.dueDate ? inv.dueDate.toISOString() : undefined,
        paidAt: inv.paidAt ? inv.paidAt.toISOString() : undefined,
        lines: Array.isArray(inv.lines)
          ? inv.lines.map((l) => ({
              description: l.description,
              quantity: l.quantity,
              unitPriceUsd: fromCents(l.unitPriceCents),
              itemId: l.itemId,
            }))
          : undefined,
        notes: inv.notes ?? undefined,
        ownerUserId: inv.ownerUserId ?? undefined,
        ownerDisplayName: inv.ownerUserId ? userNameById.get(inv.ownerUserId) : undefined,
        payments: paymentRows
          .filter((pay) => pay.invoiceId === inv.id)
          .map((pay) => ({
            id: pay.id,
            invoiceId: pay.invoiceId,
            amountUsd: fromCents(pay.amountCents),
            method: pay.method as PaymentMethod,
            reference: pay.reference,
            note: pay.note ?? undefined,
            paidAt: pay.paidAt.toISOString(),
          })),
      };
    }),
    creditNotes: creditNoteRows.map((cn) => {
      const srcInv = invoiceRows.find((i) => i.id === cn.invoiceId);
      return {
        id: cn.id,
        number: cn.number,
        invoiceId: cn.invoiceId,
        invoiceNumber: srcInv?.number,
        partyId: cn.partyId,
        reason: cn.reason,
        subtotalUsd: fromCents(cn.subtotalCents),
        taxRate: cn.taxRateBps / 10000,
        taxUsd: fromCents(cn.taxCents),
        totalUsd: fromCents(cn.totalCents),
        refundUsd: fromCents(cn.refundCents),
        arReducedUsd: fromCents(cn.arReducedCents),
        createdByName: cn.createdByName,
        issuedAt: cn.issuedAt.toISOString(),
      };
    }),
    recurringInvoices: recurringRows.map((rec) => ({
      id: rec.id,
      title: rec.title,
      partyId: rec.partyId,
      frequency: rec.frequency as RecurringFrequency,
      lines: rec.lines.map((l) => ({
        description: l.description,
        quantity: l.quantity,
        unitPriceUsd: fromCents(l.unitPriceCents),
        itemId: l.itemId,
      })),
      subtotalUsd: fromCents(rec.subtotalCents),
      taxRate: rec.taxRateBps / 10000,
      taxUsd: fromCents(rec.taxCents),
      totalUsd: fromCents(rec.totalCents),
      status: rec.status as RecurringScheduleStatus,
      nextRunDate: rec.nextRunDate.toISOString(),
      lastGeneratedAt: rec.lastGeneratedAt ? rec.lastGeneratedAt.toISOString() : undefined,
      endDate: rec.endDate ? rec.endDate.toISOString() : undefined,
      generatedCount: rec.generatedCount,
      notes: rec.notes ?? undefined,
      createdByName: rec.createdByName,
      createdAt: rec.createdAt.toISOString(),
    })),
    expenses: expenseRows.map((exp) => ({
      id: exp.id,
      number: exp.number,
      vendorName: exp.vendorName,
      description: exp.description,
      accountCode: exp.accountCode,
      projectId: exp.projectId ?? undefined,
      amountUsd: fromCents(exp.amountCents),
      status: exp.status as ExpenseStatus,
      expenseDate: exp.expenseDate.toISOString(),
      receiptRef: exp.receiptRef ?? undefined,
      createdByName: exp.createdByName,
      approvedAt: exp.approvedAt ? exp.approvedAt.toISOString() : undefined,
      createdAt: exp.createdAt.toISOString(),
    })),
    ledger: entryRows.map((entry) => ({
      id: entry.id,
      reference: entry.reference,
      description: { fa: entry.descriptionFa, en: entry.descriptionEn },
      createdAt: entry.createdAt.toISOString(),
      lines: lineRows
        .filter((l) => l.entryId === entry.id)
        .map((l) => ({
          accountCode: l.accountCode,
          accountName: { fa: l.accountNameFa, en: l.accountNameEn },
          debitUsd: fromCents(l.debitCents),
          creditUsd: fromCents(l.creditCents),
        })),
    })),
    activities: activityRows.map((a) => ({
      id: a.id,
      entityType: a.entityType as WorkspaceState['activities'][number]['entityType'],
      entityId: a.entityId,
      actorType: a.actorType as WorkspaceState['activities'][number]['actorType'],
      actorName: { fa: a.actorNameFa, en: a.actorNameEn },
      eventName: a.eventName,
      summary: { fa: a.summaryFa, en: a.summaryEn },
      createdAt: a.createdAt.toISOString(),
    })),
    automations: autoRows.map((a) => ({
      id: a.id,
      name: { fa: a.nameFa, en: a.nameEn },
      triggerEvent: a.triggerEvent,
      conditionLabel: { fa: a.conditionFa, en: a.conditionEn },
      actionLabel: { fa: a.actionFa, en: a.actionEn },
      targetModule: a.targetModule as ModuleId,
      enabled: a.enabled,
      runsCount: a.runsCount,
      isCustom: a.isCustom ?? false,
      actionType: (a.actionType || 'builtin') as AutomationActionType,
      actionConfig: a.actionConfig ?? {},
    })),
    workflowRuns: workflowRunRows.map((wfr) => ({
      id: wfr.id,
      ruleId: wfr.ruleId ?? undefined,
      ruleName: { fa: wfr.ruleNameFa, en: wfr.ruleNameEn },
      triggerEvent: wfr.triggerEvent,
      actionType: (wfr.actionType || 'builtin') as AutomationActionType,
      status: wfr.status as 'success' | 'failed' | 'skipped',
      summary: { fa: wfr.summaryFa, en: wfr.summaryEn },
      errorMessage: wfr.errorMessage ?? undefined,
      durationMs: wfr.durationMs,
      createdAt: wfr.createdAt.toISOString(),
    })),
    employees: (() => {
      const memberByEmail = new Map<
        string,
        (typeof wsMemberAccessRows)[number]
      >();
      for (const m of wsMemberAccessRows) {
        memberByEmail.set(m.email.trim().toLowerCase(), m);
      }
      const inviteByEmail = new Map<
        string,
        (typeof wsPendingInviteRows)[number]
      >();
      for (const inv of wsPendingInviteRows) {
        const key = inv.email.trim().toLowerCase();
        if (!inviteByEmail.has(key)) {
          inviteByEmail.set(key, inv);
        }
      }
      return empRowsInitial.map((e, idx) => {
        const normalizedEmail = e.email.trim().toLowerCase();
        const mem = memberByEmail.get(normalizedEmail);
        const pendingInv = mem ? undefined : inviteByEmail.get(normalizedEmail);
        const access: EmployeeAccessSummary = mem
          ? {
              state:
                mem.status === 'active' && mem.userStatus === 'active'
                  ? 'active'
                  : 'suspended',
              workspaceRole: mem.role as WorkspaceRole,
              membershipId: mem.membershipId,
            }
          : pendingInv
            ? {
                state: 'invited',
                workspaceRole: pendingInv.role as WorkspaceRole,
                invitationId: pendingInv.id,
                inviteExpiresAt: pendingInv.expiresAt.toISOString(),
              }
            : {
                state: 'none',
              };
        return {
          id: e.id,
          employeeCode: e.employeeCode || `EMP-${101 + idx}`,
          name: { fa: e.nameFa, en: e.nameEn },
          role: { fa: e.roleFa, en: e.roleEn },
          department: { fa: e.departmentFa, en: e.departmentEn },
          departmentId: e.departmentId ?? undefined,
          email: e.email,
          phone: e.phone ?? undefined,
          status: e.status as 'active' | 'on_leave' | 'inactive',
          customRoleId: e.customRoleId ?? undefined,
          customPermissions: Array.isArray(e.customPermissions)
            ? (e.customPermissions as PermissionKey[])
            : [],
          compensationPlanId: e.compensationPlanId ?? undefined,
          compensationType: ((e.compensationType || 'fixed') as CompensationModelType),
          commissionTierMode: ((e.commissionTierMode || 'marginal') as CommissionTierMode),
          baseSalaryUsd:
            (e.baseSalaryCents ?? 0) > 0
              ? fromCents(e.baseSalaryCents)
              : e.compensationType === 'commission_only'
                ? 0
                : 2200,
          flatCommissionPercent: Number(((e.flatCommissionBps ?? 0) / 100).toFixed(2)),
          commissionTiers: Array.isArray(e.commissionTiers) ? e.commissionTiers : [],
          monthlySalesVolumeUsd: fromCents(e.monthlySalesCents ?? 0),
          annualLeaveQuotaDays: e.annualLeaveQuotaDays ?? 26,
          joinedAt: e.joinedAt.toISOString(),
          access,
        };
      });
    })(),
    hrDepartments: deptRows.map((d) => ({
      id: d.id,
      code: d.code,
      name: { fa: d.nameFa, en: d.nameEn },
      managerEmployeeId: d.managerEmployeeId ?? undefined,
      description: d.description ?? undefined,
      createdAt: d.createdAt.toISOString(),
    })),
    hrCustomRoles: customRoleRows.map((cr) => ({
      id: cr.id,
      name: { fa: cr.nameFa, en: cr.nameEn },
      description: cr.description ?? undefined,
      permissions: Array.isArray(cr.permissions)
        ? (cr.permissions as PermissionKey[])
        : [],
      dataScope: normalizeDataScope(cr.dataScope),
      createdAt: cr.createdAt.toISOString(),
    })),
    hrCompensationPlans: compPlanRows.map((cp) => ({
      id: cp.id,
      name: { fa: cp.nameFa, en: cp.nameEn },
      modelType: (cp.modelType || 'fixed_plus_commission') as CompensationModelType,
      tierMode: (cp.tierMode || 'marginal') as CommissionTierMode,
      defaultBaseSalaryUsd: fromCents(cp.defaultBaseSalaryCents ?? 0),
      flatCommissionPercent: Number(((cp.flatCommissionBps ?? 0) / 100).toFixed(2)),
      tiers: Array.isArray(cp.tiers) ? cp.tiers : [],
      createdAt: cp.createdAt.toISOString(),
    })),
    hrLeaveRequests: leaveRows.map((lr) => ({
      id: lr.id,
      employeeId: lr.employeeId,
      leaveType: lr.leaveType as LeaveType,
      durationUnit: ((lr.durationUnit || 'daily') as LeaveDurationUnit),
      startDate: lr.startDate.toISOString(),
      endDate: lr.endDate.toISOString(),
      startTime: lr.startTime ?? undefined,
      endTime: lr.endTime ?? undefined,
      hoursCount: lr.hoursCount ?? undefined,
      reason: lr.reason,
      status: lr.status as LeaveStatus,
      reviewedByName: lr.reviewedByName ?? undefined,
      reviewedAt: lr.reviewedAt ? lr.reviewedAt.toISOString() : undefined,
      createdAt: lr.createdAt.toISOString(),
    })),
    hrSalaryAdvances: advanceRows.map((adv) => ({
      id: adv.id,
      number: adv.number,
      employeeId: adv.employeeId,
      amountUsd: fromCents(adv.amountCents ?? 0),
      reason: adv.reason,
      repaymentMonth: adv.repaymentMonth ?? undefined,
      status: (adv.status || 'pending') as SalaryAdvanceStatus,
      reviewedByName: adv.reviewedByName ?? undefined,
      reviewedAt: adv.reviewedAt ? adv.reviewedAt.toISOString() : undefined,
      paidAt: adv.paidAt ? adv.paidAt.toISOString() : undefined,
      journalEntryId: adv.journalEntryId ?? undefined,
      createdAt: adv.createdAt.toISOString(),
    })),
    hrPayslips: payslipRows.map((ps) => ({
      id: ps.id,
      number: ps.number,
      employeeId: ps.employeeId,
      periodLabel: ps.periodLabel,
      baseSalaryUsd: fromCents(ps.baseSalaryCents ?? 0),
      salesVolumeUsd: fromCents(ps.salesVolumeCents ?? 0),
      commissionUsd: fromCents(ps.commissionCents ?? 0),
      bonusUsd: fromCents(ps.bonusCents ?? 0),
      advanceDeductionUsd: fromCents(ps.advanceDeductionCents ?? 0),
      otherDeductionUsd: fromCents(ps.otherDeductionCents ?? 0),
      netPayableUsd: fromCents(ps.netPayableCents ?? 0),
      status: (ps.status || 'issued') as PayslipStatus,
      notes: ps.notes ?? undefined,
      journalEntryId: ps.journalEntryId ?? undefined,
      issuedByName: ps.issuedByName ?? undefined,
      issuedAt: ps.issuedAt.toISOString(),
      paidAt: ps.paidAt ? ps.paidAt.toISOString() : undefined,
      createdAt: ps.createdAt.toISOString(),
    })),
    campaigns: campRows.map((c) => ({
      id: c.id,
      name: { fa: c.nameFa, en: c.nameEn },
      channel: { fa: c.channelFa, en: c.channelEn },
      audience: { fa: c.audienceFa, en: c.audienceEn },
      sentCount: c.sentCount,
      conversionRate: Number((c.conversionRateBps / 100).toFixed(1)),
      status: c.status as 'active' | 'scheduled' | 'completed',
      launchedAt: c.launchedAt.toISOString(),
    })),
    marketingLeadForms: leadFormRows.map((lf) => ({
      id: lf.id,
      slug: lf.slug,
      title: { fa: lf.titleFa, en: lf.titleEn },
      description: lf.description ?? undefined,
      defaultSource: (lf.defaultSource || 'inbound') as PartySource,
      campaignId: lf.campaignId ?? undefined,
      active: lf.active,
      submissionsCount: lf.submissionsCount,
      createdAt: lf.createdAt.toISOString(),
    })),
    workspaceTasks: (() => {
      const contractLabelMap = new Map(
        wsContractLabelRows.map((c) => [c.id, `${c.number} · ${c.title}`]),
      );
      const invoiceLabelMap = new Map(invoiceRows.map((i) => [i.id, i.number]));
      const orderLabelMap = new Map(orderRows.map((o) => [o.id, o.number]));
      const projectLabelMap = new Map(
        projectRows.map((p) => [
          p.id,
          `${p.code} · ${ws.locale === 'en' ? p.titleEn : p.titleFa}`,
        ]),
      );
      const subtasksByTask = new Map<string, typeof subtaskRows>();
      for (const sub of subtaskRows) {
        const list = subtasksByTask.get(sub.taskId) ?? [];
        list.push(sub);
        subtasksByTask.set(sub.taskId, list);
      }
      const commentsByTask = new Map<string, typeof taskCommentRows>();
      for (const cmt of taskCommentRows) {
        const list = commentsByTask.get(cmt.taskId) ?? [];
        list.push(cmt);
        commentsByTask.set(cmt.taskId, list);
      }
      return wsTaskRows.map((wt) => {
        let entityLabel: string | undefined;
        if (wt.entityType === 'contract' && wt.entityId) {
          entityLabel = contractLabelMap.get(wt.entityId);
        } else if (wt.entityType === 'invoice' && wt.entityId) {
          entityLabel = invoiceLabelMap.get(wt.entityId);
        } else if (wt.entityType === 'order' && wt.entityId) {
          entityLabel = orderLabelMap.get(wt.entityId);
        } else if (wt.entityType === 'project' && wt.entityId) {
          entityLabel = projectLabelMap.get(wt.entityId);
        }
        return {
          id: wt.id,
          title: wt.title,
          description: wt.description ?? undefined,
          taskType: (wt.taskType || 'todo') as WorkspaceTaskType,
          status: (wt.status || 'todo') as TaskStatus,
          priority: (wt.priority || 'medium') as TaskPriority,
          entityType: (wt.entityType || 'general') as WorkspaceTaskEntityType,
          entityId: wt.entityId ?? undefined,
          entityLabel,
          assigneeUserId: wt.assigneeUserId ?? undefined,
          assigneeName:
            (wt.assigneeUserId ? userNameById.get(wt.assigneeUserId) : undefined) ??
            wt.assigneeName ??
            undefined,
          createdByUserId: wt.createdByUserId ?? undefined,
          estimatedMinutes: wt.estimatedMinutes ?? 120,
          dueAt: wt.dueAt ? wt.dueAt.toISOString() : undefined,
          completedAt: wt.completedAt ? wt.completedAt.toISOString() : undefined,
          outcomeNote: wt.outcomeNote ?? undefined,
          subtasks: (subtasksByTask.get(wt.id) ?? []).map((sub) => ({
            id: sub.id,
            taskId: sub.taskId,
            title: sub.title,
            completed: sub.completed,
            createdAt: sub.createdAt.toISOString(),
          })),
          comments: (commentsByTask.get(wt.id) ?? []).map((cmt) => ({
            id: cmt.id,
            projectId: cmt.projectId ?? undefined,
            taskId: cmt.taskId,
            authorUserId: cmt.authorUserId ?? undefined,
            authorName: cmt.authorName,
            content: cmt.content,
            createdAt: cmt.createdAt.toISOString(),
          })),
          createdAt: wt.createdAt.toISOString(),
          updatedAt: wt.updatedAt.toISOString(),
        };
      });
    })(),
    teamOwners,
  };
}

export async function updateWorkspaceSettings(
  workspaceId: string,
  patch: Partial<{
    nameFa: string;
    nameEn: string;
    locale: Locale;
    calendar: CalendarSystem;
    currency: CurrencyCode;
    countryCode: string;
    countryPack: CountryPackId;
    fiscalYearStartFa: string;
    fiscalYearStartEn: string;
    defaultTaxRateBps: number | null;
    taxLabelFa: string | null;
    taxLabelEn: string | null;
    taxInclusive: boolean;
    timezone: string;
    invoicePrefix: string;
    defaultPaymentTermsDays: number;
    businessLegalName: string | null;
    businessTaxId: string | null;
    businessPhone: string | null;
    businessEmail: string | null;
    businessAddress: string | null;
    invoiceFooterNote: string | null;
  }>,
): Promise<WorkspaceState> {
  const cleanPatch: Record<string, unknown> = {};
  if (patch.nameFa !== undefined) cleanPatch.nameFa = patch.nameFa.trim();
  if (patch.nameEn !== undefined) cleanPatch.nameEn = patch.nameEn.trim();
  if (patch.locale !== undefined) cleanPatch.locale = patch.locale;
  if (patch.calendar !== undefined) cleanPatch.calendar = patch.calendar;
  if (patch.currency !== undefined) cleanPatch.currency = patch.currency;
  let resolvedCountryOnUpdate: ReturnType<typeof getCountryProfile> | null = null;
  if (patch.countryCode !== undefined) {
    const resolvedCountry = getCountryProfile(patch.countryCode);
    resolvedCountryOnUpdate = resolvedCountry;
    cleanPatch.countryCode = resolvedCountry.code;
    cleanPatch.countryPack = resolvedCountry.countryPack;
    if (resolvedCountry.code === 'IR') {
      if (patch.currency === undefined) cleanPatch.currency = resolvedCountry.currency;
      if (patch.calendar === undefined) cleanPatch.calendar = resolvedCountry.calendar;
      if (patch.timezone === undefined) cleanPatch.timezone = resolvedCountry.timezone;
      if (patch.fiscalYearStartFa === undefined) {
        cleanPatch.fiscalYearStartFa = resolvedCountry.fiscalYearStartFa;
      }
      if (patch.fiscalYearStartEn === undefined) {
        cleanPatch.fiscalYearStartEn = resolvedCountry.fiscalYearStartEn;
      }
      if (patch.defaultTaxRateBps === undefined) {
        cleanPatch.defaultTaxRateBps = resolvedCountry.defaultTaxRateBps;
      }
      if (patch.taxLabelFa === undefined) {
        cleanPatch.taxLabelFa = resolvedCountry.taxLabelFa;
      }
      if (patch.taxLabelEn === undefined) {
        cleanPatch.taxLabelEn = resolvedCountry.taxLabelEn;
      }
    }
  } else if (patch.countryPack !== undefined) {
    cleanPatch.countryPack = patch.countryPack;
  }
  if (patch.fiscalYearStartFa !== undefined)
    cleanPatch.fiscalYearStartFa = patch.fiscalYearStartFa.trim();
  if (patch.fiscalYearStartEn !== undefined)
    cleanPatch.fiscalYearStartEn = patch.fiscalYearStartEn.trim();
  if (patch.defaultTaxRateBps !== undefined)
    cleanPatch.defaultTaxRateBps = patch.defaultTaxRateBps;
  if (patch.taxLabelFa !== undefined)
    cleanPatch.taxLabelFa = patch.taxLabelFa?.trim() || null;
  if (patch.taxLabelEn !== undefined)
    cleanPatch.taxLabelEn = patch.taxLabelEn?.trim() || null;
  if (patch.taxInclusive !== undefined)
    cleanPatch.taxInclusive = Boolean(patch.taxInclusive);
  if (patch.timezone !== undefined) cleanPatch.timezone = patch.timezone.trim();
  if (patch.invoicePrefix !== undefined)
    cleanPatch.invoicePrefix = patch.invoicePrefix.trim().toUpperCase();
  if (patch.defaultPaymentTermsDays !== undefined)
    cleanPatch.defaultPaymentTermsDays = patch.defaultPaymentTermsDays;
  if (patch.businessLegalName !== undefined)
    cleanPatch.businessLegalName = patch.businessLegalName?.trim() || null;
  if (patch.businessTaxId !== undefined)
    cleanPatch.businessTaxId = patch.businessTaxId?.trim() || null;
  if (patch.businessPhone !== undefined)
    cleanPatch.businessPhone = patch.businessPhone?.trim() || null;
  if (patch.businessEmail !== undefined)
    cleanPatch.businessEmail = patch.businessEmail?.trim() || null;
  if (patch.businessAddress !== undefined)
    cleanPatch.businessAddress = patch.businessAddress?.trim() || null;
  if (patch.invoiceFooterNote !== undefined)
    cleanPatch.invoiceFooterNote = patch.invoiceFooterNote?.trim() || null;

  if (Object.keys(cleanPatch).length > 0) {
    const [updatedWs] = await db
      .update(workspaces)
      .set(cleanPatch)
      .where(eq(workspaces.id, workspaceId))
      .returning({
        organizationId: workspaces.organizationId,
        countryCode: workspaces.countryCode,
        nameFa: workspaces.nameFa,
        nameEn: workspaces.nameEn,
        businessLegalName: workspaces.businessLegalName,
        businessTaxId: workspaces.businessTaxId,
        businessAddress: workspaces.businessAddress,
      });

    if (
      typeof cleanPatch.countryCode === 'string' &&
      updatedWs?.organizationId
    ) {
      await db
        .update(organizations)
        .set({ country: cleanPatch.countryCode })
        .where(eq(organizations.id, updatedWs.organizationId));
    }

    if (
      updatedWs &&
      (resolvedCountryOnUpdate?.code === 'IR' ||
        updatedWs.countryCode === 'IR')
    ) {
      const { nationalId, economicCode } = parseIranTaxIdentifiers(
        updatedWs.businessTaxId,
      );
      const [existingTaxProfile] = await db
        .select()
        .from(taxComplianceProfiles)
        .where(eq(taxComplianceProfiles.workspaceId, workspaceId))
        .limit(1);
      if (!existingTaxProfile) {
        await db
          .insert(taxComplianceProfiles)
          .values({
            workspaceId,
            legalName:
              (updatedWs.businessLegalName || updatedWs.nameFa || updatedWs.nameEn || '').trim(),
            economicCode,
            nationalId,
            branchCode: '0000',
            postalCode: '',
            address: (updatedWs.businessAddress || '').trim(),
            moadianMemoryId: '',
            moadianMode: 'sandbox',
            globalScheme: 'UBL_2_1',
            peppolEndpointId: '',
            defaultInvoiceType: 1,
          })
          .onConflictDoNothing({ target: taxComplianceProfiles.workspaceId });
      } else {
        const taxProfilePatch: Record<string, unknown> = {};
        if (!existingTaxProfile.legalName && (updatedWs.businessLegalName || updatedWs.nameFa)) {
          taxProfilePatch.legalName = (
            updatedWs.businessLegalName ||
            updatedWs.nameFa ||
            ''
          ).trim();
        }
        if (!existingTaxProfile.nationalId && nationalId) {
          taxProfilePatch.nationalId = nationalId;
        }
        if (!existingTaxProfile.economicCode && economicCode) {
          taxProfilePatch.economicCode = economicCode;
        }
        if (!existingTaxProfile.address && updatedWs.businessAddress) {
          taxProfilePatch.address = updatedWs.businessAddress.trim();
        }
        if (Object.keys(taxProfilePatch).length > 0) {
          await db
            .update(taxComplianceProfiles)
            .set(taxProfilePatch)
            .where(eq(taxComplianceProfiles.workspaceId, workspaceId));
        }
      }
    }
  }
  return getWorkspaceState(workspaceId);
}

const PROTECTED_NAV_SECTIONS = new Set<NavSection>(['overview', 'settings', 'platform']);

export async function updateWorkspaceUiConfig(
  auth: AuthContext,
  patch: Partial<WorkspaceUiConfig>,
  ipAddress: string,
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;
  const [existing] = await db
    .select()
    .from(workspaceUiConfig)
    .where(eq(workspaceUiConfig.workspaceId, workspaceId))
    .limit(1);

  const current: WorkspaceUiConfig = existing
    ? {
        businessMode: (existing.businessMode as BusinessMode) || 'hybrid',
        primaryActionMode:
          (existing.primaryActionMode as PrimaryActionMode) || 'quick_menu',
        dealConversionTargets:
          (existing.dealConversionTargets as DealConversionTarget[]) ||
          DEFAULT_WORKSPACE_UI_CONFIG.dealConversionTargets,
        hiddenNavSections: (existing.hiddenNavSections as NavSection[]) || [],
        sidebarOrder: (existing.sidebarOrder as NavSection[]) || [],
        labelOverrides: existing.labelOverrides || {},
      }
    : { ...DEFAULT_WORKSPACE_UI_CONFIG };

  const sanitizedHidden = (
    patch.hiddenNavSections ?? current.hiddenNavSections
  ).filter((s) => !PROTECTED_NAV_SECTIONS.has(s));

  const rawOverrides = patch.labelOverrides ?? current.labelOverrides;
  const sanitizedOverrides: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawOverrides).slice(0, 60)) {
    const cleanKey = k.trim().slice(0, 60);
    const cleanVal = String(v ?? '').trim().slice(0, 80);
    if (cleanKey && cleanVal) {
      sanitizedOverrides[cleanKey] = cleanVal;
    }
  }

  const next: WorkspaceUiConfig = {
    businessMode: patch.businessMode ?? current.businessMode,
    primaryActionMode: patch.primaryActionMode ?? current.primaryActionMode,
    dealConversionTargets:
      patch.dealConversionTargets ?? current.dealConversionTargets,
    hiddenNavSections: Array.from(new Set(sanitizedHidden)),
    sidebarOrder: Array.from(new Set(patch.sidebarOrder ?? current.sidebarOrder)),
    labelOverrides: sanitizedOverrides,
  };

  if (existing) {
    await db
      .update(workspaceUiConfig)
      .set({
        businessMode: next.businessMode,
        primaryActionMode: next.primaryActionMode,
        dealConversionTargets: next.dealConversionTargets,
        hiddenNavSections: next.hiddenNavSections,
        sidebarOrder: next.sidebarOrder,
        labelOverrides: next.labelOverrides,
        updatedAt: new Date(),
      })
      .where(eq(workspaceUiConfig.workspaceId, workspaceId));
  } else {
    await db.insert(workspaceUiConfig).values({
      id: uid('uic'),
      workspaceId,
      businessMode: next.businessMode,
      primaryActionMode: next.primaryActionMode,
      dealConversionTargets: next.dealConversionTargets,
      hiddenNavSections: next.hiddenNavSections,
      sidebarOrder: next.sidebarOrder,
      labelOverrides: next.labelOverrides,
    });
  }

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'workspace.ui_config.updated',
    entityType: 'workspace',
    entityId: workspaceId,
    afterJson: {
      businessMode: next.businessMode,
      primaryActionMode: next.primaryActionMode,
      dealConversionTargets: next.dealConversionTargets,
      hiddenCount: next.hiddenNavSections.length,
      overrideCount: Object.keys(next.labelOverrides).length,
    },
    ipAddress,
  });

  return getWorkspaceState(workspaceId);
}

export async function applyBusinessModePreset(
  auth: AuthContext,
  mode: BusinessMode,
  ipAddress: string,
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;
  const presets: Record<
    BusinessMode,
    {
      primaryActionMode: PrimaryActionMode;
      dealConversionTargets: DealConversionTarget[];
      moduleFlags: Record<ModuleId, boolean>;
    }
  > = {
    service: {
      primaryActionMode: 'project',
      dealConversionTargets: ['project', 'contract', 'quote'],
      moduleFlags: {
        crm: true,
        projects: true,
        finance: true,
        sales: false,
        inventory: false,
        automation: true,
        hr: false,
        marketing: false,
        website: false,
      },
    },
    commerce: {
      primaryActionMode: 'order',
      dealConversionTargets: ['order', 'quote'],
      moduleFlags: {
        crm: true,
        sales: true,
        inventory: true,
        finance: true,
        projects: false,
        automation: true,
        hr: false,
        marketing: false,
        website: true,
      },
    },
    hybrid: {
      primaryActionMode: 'quick_menu',
      dealConversionTargets: ['project', 'contract', 'quote', 'order'],
      moduleFlags: {
        crm: true,
        sales: true,
        inventory: true,
        projects: true,
        finance: true,
        automation: true,
        hr: false,
        marketing: false,
        website: true,
      },
    },
  };

  const preset = presets[mode];
  await db.transaction(async (tx) => {
    for (const [modId, enabled] of Object.entries(preset.moduleFlags)) {
      await tx
        .insert(workspaceModules)
        .values({
          id: uid('mod'),
          workspaceId,
          moduleId: modId,
          enabled,
        })
        .onConflictDoUpdate({
          target: [workspaceModules.workspaceId, workspaceModules.moduleId],
          set: { enabled, updatedAt: new Date() },
        });
    }
  });

  return updateWorkspaceUiConfig(
    auth,
    {
      businessMode: mode,
      primaryActionMode: preset.primaryActionMode,
      dealConversionTargets: preset.dealConversionTargets,
    },
    ipAddress,
  );
}


export async function toggleWorkspaceModule(
  workspaceId: string,
  moduleId: ModuleId,
  actorName: string,
): Promise<WorkspaceState> {
  const targetDef = MODULE_MANIFEST_DEFINITIONS.find((m) => m.id === moduleId);
  if (!targetDef) throw new Error('Unknown module.');

  await db.transaction(async (tx) => {
    const currentMods = await tx
      .select()
      .from(workspaceModules)
      .where(eq(workspaceModules.workspaceId, workspaceId));
    const enabledSet = new Set(
      currentMods.filter((m) => m.enabled).map((m) => m.moduleId),
    );
    const currentlyEnabled = enabledSet.has(moduleId);

    if (currentlyEnabled) {
      const blocking = MODULE_MANIFEST_DEFINITIONS.find(
        (m) => enabledSet.has(m.id) && m.dependencies.includes(moduleId),
      );
      if (blocking) {
        throw new Error(`Module is required by ${blocking.id}.`);
      }
    }

    const nextEnabled = !currentlyEnabled;
    const toUpdate = new Set<string>([moduleId]);
    if (nextEnabled) {
      for (const dep of targetDef.dependencies) {
        toUpdate.add(dep);
      }
    }

    for (const mid of toUpdate) {
      await tx
        .update(workspaceModules)
        .set({ enabled: mid === moduleId ? nextEnabled : true, updatedAt: new Date() })
        .where(
          and(
            eq(workspaceModules.workspaceId, workspaceId),
            eq(workspaceModules.moduleId, mid),
          ),
        );
    }

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'workspace',
      entityId: workspaceId,
      actorType: 'USER',
      actorNameFa: actorName,
      actorNameEn: actorName,
      eventName: 'core.module.toggled',
      summaryFa: `ماژول «${targetDef.name.fa}» ${nextEnabled ? 'فعال' : 'غیرفعال'} شد و ناوبری و دسترسی‌ها به‌روزرسانی گردید.`,
      summaryEn: `Module "${targetDef.name.en}" ${nextEnabled ? 'enabled' : 'disabled'}; navigation and RBAC updated.`,
    });
  });

  return getWorkspaceState(workspaceId);
}

export async function createPartyRecord(
  workspaceId: string,
  actorName: string,
  input: {
    nameFa: string;
    nameEn: string;
    contactFa: string;
    contactEn: string;
    email: string;
    phone: string;
    phones?: Array<{
      id?: string;
      number: string;
      role: string;
      contactPerson?: string;
    }>;
    cityFa: string;
    cityEn: string;
    roles: PartyRole[];
    source?: PartySource;
    leadScore?: number;
    ownerUserId?: string | null;
    initialDeal?: {
      titleFa: string;
      titleEn: string;
      stage?: DealStage;
      valueUsd?: number;
      probability?: number;
      expectedCloseAt?: string;
      notes?: string;
    };
  },
  auth?: AuthContext,
): Promise<WorkspaceState> {
  const assignedOwner = auth
    ? await resolveAssignedOwner(workspaceId, auth, input.ownerUserId)
    : { ownerUserId: null as string | null, ownerName: actorName };

  await db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: parties.id })
      .from(parties)
      .where(eq(parties.workspaceId, workspaceId));
    const code = `PTY-${1001 + existing.length}`;
    const partyId = uid('pty');

    const cleanedPhones = (input.phones ?? [])
      .map((ph) => ({
        id: ph.id?.trim() || uid('pph'),
        number: ph.number.trim(),
        role: ph.role.trim(),
        contactPerson: ph.contactPerson?.trim() || undefined,
      }))
      .filter((ph) => ph.number.length > 0 && ph.number !== '—');

    const primaryPhone =
      cleanedPhones[0]?.number || (input.phone.trim() ? input.phone.trim() : '—');
    if (cleanedPhones.length === 0 && primaryPhone !== '—') {
      cleanedPhones.push({
        id: uid('pph'),
        number: primaryPhone,
        role: '',
        contactPerson:
          input.contactFa && input.contactFa !== '—' ? input.contactFa : undefined,
      });
    }

    const resolvedRoles: PartyRole[] =
      input.initialDeal?.stage === 'won'
        ? Array.from(
            new Set([
              ...(input.roles.length ? input.roles.filter((r) => r !== 'lead') : []),
              'customer',
            ]),
          )
        : input.roles.length
          ? input.roles
          : ['lead'];

    const cleanNameFa = input.nameFa.trim();
    const cleanNameEn = input.nameEn.trim();
    const cleanContactFa = input.contactFa.trim();
    const cleanContactEn = input.contactEn.trim();
    const cleanCityFa = input.cityFa.trim();
    const cleanCityEn = input.cityEn.trim();

    await tx.insert(parties).values({
      id: partyId,
      workspaceId,
      code,
      nameFa: cleanNameFa,
      nameEn: cleanNameEn,
      contactFa: cleanContactFa,
      contactEn: cleanContactEn,
      email: input.email?.trim() || '—',
      phone: primaryPhone,
      phones: cleanedPhones,
      cityFa: cleanCityFa,
      cityEn: cleanCityEn,
      roles: resolvedRoles,
      source: input.source ?? 'direct',
      leadScore: typeof input.leadScore === 'number' ? input.leadScore : 50,
      lifetimeValueCents: 0,
      ownerUserId: assignedOwner.ownerUserId,
    });

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'party',
      entityId: partyId,
      actorType: 'USER',
      actorNameFa: actorName,
      actorNameEn: actorName,
      eventName: 'crm.party.created',
      summaryFa: `طرف حساب جدید «${input.nameFa}» (${code}) ثبت شد.`,
      summaryEn: `New party "${input.nameEn}" (${code}) created.`,
    });

    if (
      input.initialDeal &&
      (input.initialDeal.titleFa.trim() || input.initialDeal.titleEn.trim())
    ) {
      const existingDeals = await tx
        .select({ id: crmDeals.id })
        .from(crmDeals)
        .where(eq(crmDeals.workspaceId, workspaceId));
      const dealCode = `DEAL-${201 + existingDeals.length}`;
      const dealId = uid('deal');
      const now = new Date();
      const dealStage: DealStage = input.initialDeal.stage ?? 'qualification';
      const stageProbMap: Record<DealStage, number> = {
        qualification: 25,
        discovery: 45,
        proposal: 65,
        negotiation: 85,
        won: 100,
        lost: 0,
      };
      const probability =
        typeof input.initialDeal.probability === 'number'
          ? Math.min(100, Math.max(0, Math.round(input.initialDeal.probability)))
          : stageProbMap[dealStage];
      const expectedClose = input.initialDeal.expectedCloseAt
        ? new Date(input.initialDeal.expectedCloseAt)
        : new Date(Date.now() + 14 * 86400000);
      const titleFa =
        input.initialDeal.titleFa.trim() || input.initialDeal.titleEn.trim();
      const titleEn =
        input.initialDeal.titleEn.trim() || input.initialDeal.titleFa.trim();

      await tx.insert(crmDeals).values({
        id: dealId,
        workspaceId,
        code: dealCode,
        partyId,
        titleFa,
        titleEn,
        stage: dealStage,
        valueCents: toCents(Math.max(0, Number(input.initialDeal.valueUsd || 0))),
        probability,
        expectedCloseAt: Number.isNaN(expectedClose.getTime())
          ? new Date(Date.now() + 14 * 86400000)
          : expectedClose,
        ownerNameFa: assignedOwner.ownerName,
        ownerNameEn: assignedOwner.ownerName,
        ownerUserId: assignedOwner.ownerUserId,
        source: input.source ?? 'inbound',
        notes: input.initialDeal.notes?.trim() || null,
        createdAt: now,
        updatedAt: now,
      });

      await tx.insert(activities).values({
        id: uid('act'),
        workspaceId,
        entityType: 'deal',
        entityId: dealId,
        actorType: 'USER',
        actorNameFa: actorName,
        actorNameEn: actorName,
        eventName: 'crm.deal.created',
        summaryFa: `فرصت فروش «${titleFa}» (${dealCode}) برای «${input.nameFa}» ثبت شد.`,
        summaryEn: `Deal "${titleEn}" (${dealCode}) created for "${input.nameEn}".`,
      });
    }
  });

  return getWorkspaceState(workspaceId);
}

export async function convertLeadRecord(
  workspaceId: string,
  partyId: string,
  actorName: string,
  auth?: AuthContext,
): Promise<WorkspaceState> {
  if (auth) {
    await assertPartyAccess(workspaceId, auth, partyId);
  }
  await db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(parties)
      .where(and(eq(parties.workspaceId, workspaceId), eq(parties.id, partyId)))
      .limit(1);
    const party = rows[0];
    if (!party) throw new Error('Party not found.');

    const nextRoles = Array.from(
      new Set([...party.roles.filter((r) => r !== 'lead'), 'customer']),
    );
    await tx
      .update(parties)
      .set({ roles: nextRoles })
      .where(and(eq(parties.workspaceId, workspaceId), eq(parties.id, partyId)));

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'party',
      entityId: partyId,
      actorType: 'USER',
      actorNameFa: actorName,
      actorNameEn: actorName,
      eventName: 'crm.deal.won',
      summaryFa: `سرنخ «${party.nameFa}» به مشتری رسمی تبدیل شد.`,
      summaryEn: `Lead "${party.nameEn}" converted to active customer.`,
    });
  });

  return getWorkspaceState(workspaceId);
}

export async function confirmOrderTransactional(
  workspaceId: string,
  orderId: string,
  auth?: AuthContext,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice | null }> {
  if (auth) {
    await assertOrderAccess(workspaceId, auth, orderId);
  }
  let cascade: CascadeNotice | null = null;

  await db.transaction(async (tx) => {
    const [ws] = await tx
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);
    const [order] = await tx
      .select()
      .from(salesOrders)
      .where(
        and(eq(salesOrders.workspaceId, workspaceId), eq(salesOrders.id, orderId)),
      )
      .limit(1);

    if (!ws || !order || order.status !== 'draft') {
      return;
    }

    const [party] = await tx
      .select()
      .from(parties)
      .where(
        and(eq(parties.workspaceId, workspaceId), eq(parties.id, order.partyId)),
      )
      .limit(1);

    const modRows = await tx
      .select()
      .from(workspaceModules)
      .where(eq(workspaceModules.workspaceId, workspaceId));
    const autoRows = await tx
      .select()
      .from(automations)
      .where(eq(automations.workspaceId, workspaceId));
    const catRows = await tx
      .select()
      .from(catalogItems)
      .where(eq(catalogItems.workspaceId, workspaceId));

    const modEnabled = (id: ModuleId) =>
      modRows.some((m) => m.moduleId === id && m.enabled);
    const autoByKey = new Map(autoRows.map((a) => [a.ruleKey, a]));
    const autoEnabled = (ruleKey: string) =>
      modEnabled('automation')
        ? (autoByKey.get(ruleKey)?.enabled ?? true)
        : true;

    const bumpRule = async (ruleKey: string, runSummaryFa: string, runSummaryEn: string) => {
      const rule = autoByKey.get(ruleKey);
      if (!rule) return;
      await tx
        .update(automations)
        .set({ runsCount: rule.runsCount + 1 })
        .where(eq(automations.id, rule.id));
      await tx.insert(workflowRuns).values({
        id: uid('wfr'),
        workspaceId,
        ruleId: rule.id,
        ruleNameFa: rule.nameFa,
        ruleNameEn: rule.nameEn,
        triggerEvent: rule.triggerEvent,
        actionType: 'builtin',
        status: 'success',
        summaryFa: runSummaryFa,
        summaryEn: runSummaryEn,
        durationMs: 12,
      });
    };

    const [orderParty] = await tx
      .select({
        preferredCurrency: parties.preferredCurrency,
        taxId: parties.taxId,
        taxCountryCode: parties.taxCountryCode,
        taxExemptReason: parties.taxExemptReason,
      })
      .from(parties)
      .where(
        and(eq(parties.workspaceId, workspaceId), eq(parties.id, order.partyId)),
      )
      .limit(1);

    const taxResolution = resolveInternationalTax({
      workspaceCountryCode: ws.countryCode,
      workspaceDefaultTaxRateBps: resolveWorkspaceTaxRateBps(ws),
      partyTaxId: orderParty?.taxId,
      partyCountryCode: orderParty?.taxCountryCode,
      partyTaxExemptReason: orderParty?.taxExemptReason,
    });
    const taxRateBps = taxResolution.effectiveTaxRateBps;
    const linesEnteredCents = order.lines.reduce(
      (sum, l) => sum + l.quantity * l.unitPriceCents,
      0,
    );
    const baseAmountCents =
      linesEnteredCents > 0 ? linesEnteredCents : order.subtotalCents;
    const { subtotalCents, taxCents, totalCents } = computeTaxBreakdownCents(
      baseAmountCents,
      taxRateBps,
      Boolean(ws.taxInclusive),
    );
    const reactions: BilingualText[] = [];

    // Resolve dispatch warehouse for order physical lines
    let dispatchWarehouseId = order.warehouseId;
    if (!dispatchWarehouseId) {
      const whRows = await tx
        .select()
        .from(warehouses)
        .where(eq(warehouses.workspaceId, workspaceId));
      dispatchWarehouseId = whRows.find((w) => w.isDefault)?.id ?? whRows[0]?.id ?? null;
    }

    // 1. Inventory reservation + warehouse stock + movement log (Optional Coupling)
    const physicalLines = order.lines.filter((line) => {
      if (!line.itemId) return false;
      const item = catRows.find((c) => c.id === line.itemId);
      return item?.itemType === 'PHYSICAL_PRODUCT';
    });

    if (physicalLines.length > 0) {
      if (modEnabled('inventory') && autoEnabled('aut_1')) {
        let totalUnits = 0;
        const lowStockItems: Array<{ id: string; fa: string; en: string }> = [];
        const [{ movCount }] = await tx
          .select({ movCount: sql<number>`count(*)::int` })
          .from(stockMovements)
          .where(eq(stockMovements.workspaceId, workspaceId));
        let movSeq = 101 + Number(movCount);

        for (const line of physicalLines) {
          const item = catRows.find((c) => c.id === line.itemId);
          if (!item) continue;
          totalUnits += line.quantity;

          let nextReserved = item.stockReserved + line.quantity;
          if (item.trackInventory) {
            const updatedRows = await tx
              .update(catalogItems)
              .set({
                stockReserved: sql`${catalogItems.stockReserved} + ${line.quantity}`,
              })
              .where(
                and(
                  eq(catalogItems.workspaceId, workspaceId),
                  eq(catalogItems.id, item.id),
                  sql`(${catalogItems.stockOnHand} - ${catalogItems.stockReserved}) >= ${line.quantity}`,
                ),
              )
              .returning({
                stockOnHand: catalogItems.stockOnHand,
                stockReserved: catalogItems.stockReserved,
              });
            if (updatedRows.length === 0) {
              const availableNow = Math.max(0, item.stockOnHand - item.stockReserved);
              throw new Error(
                `Insufficient available stock for ${item.sku} (${item.nameEn}): requested ${line.quantity}, available ${availableNow}.`,
              );
            }
            nextReserved = updatedRows[0].stockReserved;
            item.stockOnHand = updatedRows[0].stockOnHand;
            item.stockReserved = nextReserved;
          } else {
            await tx
              .update(catalogItems)
              .set({
                stockReserved: sql`${catalogItems.stockReserved} + ${line.quantity}`,
              })
              .where(
                and(
                  eq(catalogItems.workspaceId, workspaceId),
                  eq(catalogItems.id, item.id),
                ),
              );
            item.stockReserved = nextReserved;
          }

          if (dispatchWarehouseId) {
            const [whStock] = await tx
              .select()
              .from(warehouseStocks)
              .where(
                and(
                  eq(warehouseStocks.workspaceId, workspaceId),
                  eq(warehouseStocks.warehouseId, dispatchWarehouseId),
                  eq(warehouseStocks.catalogItemId, item.id),
                  eq(warehouseStocks.variantKey, ''),
                ),
              )
              .limit(1);

            if (whStock) {
              await tx
                .update(warehouseStocks)
                .set({
                  quantityReserved: whStock.quantityReserved + line.quantity,
                  updatedAt: new Date(),
                })
                .where(eq(warehouseStocks.id, whStock.id));
            } else {
              await tx.insert(warehouseStocks).values({
                id: uid('whs'),
                workspaceId,
                warehouseId: dispatchWarehouseId,
                catalogItemId: item.id,
                variantId: null,
                variantKey: '',
                quantityOnHand: item.stockOnHand,
                quantityReserved: line.quantity,
              });
            }

            await tx.insert(stockMovements).values({
              id: uid('smv'),
              workspaceId,
              number: `MOV-${new Date().getFullYear()}-${String(movSeq++).padStart(4, '0')}`,
              movementType: 'sales_reserve',
              catalogItemId: item.id,
              variantId: null,
              fromWarehouseId: dispatchWarehouseId,
              toWarehouseId: null,
              quantity: line.quantity,
              referenceType: 'sales_order',
              referenceId: order.id,
              note: `Reserved for ${order.number}`,
              createdByName: 'Automation Engine',
            });
          }

          if (item.stockOnHand - nextReserved <= item.reorderPoint) {
            lowStockItems.push({
              id: item.id,
              fa: item.nameFa,
              en: item.nameEn,
            });
          }
        }

        await bumpRule(
          'aut_1',
          `رزرو ${totalUnits} عدد کالا برای سفارش ${order.number}`,
          `Reserved ${totalUnits} unit(s) for ${order.number}`,
        );
        reactions.push({
          fa: `انبار (Inventory): ${totalUnits} عدد کالای فیزیکی در انبار انتخاب‌شده رزرو و حواله ثبت شد.`,
          en: `Inventory: Reserved ${totalUnits} physical SKU unit(s) in warehouse stock & logged movement.`,
        });

        if (lowStockItems.length > 0 && autoEnabled('aut_4')) {
          await bumpRule(
            'aut_4',
            `هشدار نقطه سفارش برای «${lowStockItems[0].fa}»`,
            `Low-stock alert for "${lowStockItems[0].en}"`,
          );
          await tx.insert(activities).values({
            id: uid('act'),
            workspaceId,
            entityType: 'inventory',
            entityId: lowStockItems[0].id,
            actorType: 'AUTOMATION',
            actorNameFa: 'موتور اتوماسیون',
            actorNameEn: 'Automation Engine',
            eventName: 'inventory.stock.low',
            summaryFa: `هشدار موجودی: «${lowStockItems[0].fa}» به نقطه سفارش مجدد رسید.`,
            summaryEn: `Low-stock alert: "${lowStockItems[0].en}" reached reorder threshold.`,
          });
          reactions.push({
            fa: `هشدار انبار: رویداد inventory.stock.low برای «${lowStockItems[0].fa}» ثبت شد.`,
            en: `Stock Alert: Emitted inventory.stock.low for "${lowStockItems[0].en}".`,
          });
        }
      } else {
        reactions.push({
          fa: 'انبار غیرفعال است ← رزرواسیون کالا بدون خطا رد شد (Optional Coupling).',
          en: 'Inventory disabled -> physical reservation safely skipped (Optional Coupling).',
        });
      }
    }

    // 2. Projects & delivery tasks scaffolding (Optional Coupling)
    let linkedProjectId: string | null = null;
    const serviceLines = order.lines.filter((line) => {
      if (!line.itemId) return false;
      const item = catRows.find((c) => c.id === line.itemId);
      return item?.itemType === 'SERVICE';
    });

    if (serviceLines.length > 0) {
      if (modEnabled('projects') && autoEnabled('aut_2')) {
        const firstService = catRows.find((c) => c.id === serviceLines[0].itemId);
        const existingProjects = await tx
          .select({ id: projects.id })
          .from(projects)
          .where(eq(projects.workspaceId, workspaceId));
        const prjCode = `PRJ-${401 + existingProjects.length}`;
        const prjId = uid('prj');
        linkedProjectId = prjId;

        await tx.insert(projects).values({
          id: prjId,
          workspaceId,
          code: prjCode,
          titleFa: `${firstService?.nameFa ?? 'پروژه اجرایی'} — ${party?.nameFa ?? ''}`,
          titleEn: `${firstService?.nameEn ?? 'Delivery Project'} — ${party?.nameEn ?? ''}`,
          partyId: order.partyId,
          linkedOrderId: order.id,
          status: 'active',
        });

        const templateTasks = firstService?.projectTemplateTasks ?? [
          { fa: 'شروع اجرای خدمت و تحویل به مشتری', en: 'Kickoff service delivery' },
        ];
        await tx.insert(workspaceTasks).values(
          templateTasks.map((tk, idx) => ({
            id: uid('tsk'),
            workspaceId,
            title: ws.locale === 'en' ? tk.en : tk.fa,
            description: null,
            taskType: 'todo',
            status: 'todo',
            priority: 'medium',
            entityType: 'project',
            entityId: prjId,
            assigneeUserId: order.ownerUserId ?? null,
            assigneeName:
              ws.locale === 'en'
                ? idx % 2 === 0
                  ? 'Amir Hosseini'
                  : 'Niloofar Sharifi'
                : idx % 2 === 0
                  ? 'امیر حسینی'
                  : 'نیلوفر شریفی',
            estimatedMinutes: 120,
            dueAt: new Date(Date.now() + (idx + 3) * 86400000),
          })),
        );

        await bumpRule(
          'aut_2',
          `پروژه ${prjCode} برای ${order.number} ساخته شد`,
          `Scaffolded project ${prjCode} for ${order.number}`,
        );
        reactions.push({
          fa: `پروژه‌ها (Projects): پروژه ${prjCode} با ${templateTasks.length} وظیفه اجرایی ساخته شد.`,
          en: `Projects: Created ${prjCode} with ${templateTasks.length} delivery tasks.`,
        });
      } else {
        reactions.push({
          fa: 'ماژول پروژه‌ها غیرفعال است ← ایجاد تسک خدماتی بدون خطا رد شد.',
          en: 'Projects module disabled -> service task scaffolding skipped cleanly.',
        });
      }
    }

    // 3. Commercial Invoice (always available for Sales) + Optional Double-Entry Journal (only when Accounting/Finance module is enabled)
    let linkedInvoiceId: string | null = null;
    if (autoEnabled('aut_3')) {
      const existingInvoices = await tx
        .select({ id: invoices.id })
        .from(invoices)
        .where(eq(invoices.workspaceId, workspaceId));
      const invPrefix = ws.invoicePrefix?.trim() || 'INV';
      const invYear = new Date().getFullYear();
      const invNumber = `${invPrefix}-${invYear}-${String(101 + existingInvoices.length).padStart(4, '0')}`;
      const invId = uid('inv');
      linkedInvoiceId = invId;

      const fxSnap = await getWorkspaceFxRates(workspaceId, tx);
      const invCurrency: CurrencyCode = isSupportedCurrency(orderParty?.preferredCurrency)
        ? orderParty.preferredCurrency
        : isSupportedCurrency(ws.currency)
          ? ws.currency
          : 'USD';
      const invFxRateMicros = rateToMicros(fxSnap.rates[invCurrency] ?? 1);
      const nowInv = new Date();
      const paymentTermsDays =
        typeof ws.defaultPaymentTermsDays === 'number' && ws.defaultPaymentTermsDays >= 0
          ? ws.defaultPaymentTermsDays
          : 15;
      const dueDate = new Date(nowInv.getTime() + paymentTermsDays * 86400_000);

      await tx.insert(invoices).values({
        id: invId,
        workspaceId,
        number: invNumber,
        partyId: order.partyId,
        orderId: order.id,
        status: 'unpaid',
        subtotalCents,
        taxRateBps,
        taxCents,
        totalCents,
        countryPack: ws.countryPack,
        currencyCode: invCurrency,
        fxRateMicros: invFxRateMicros,
        fxGainLossCents: 0,
        taxTreatment: taxResolution.treatment,
        taxExemptNote: taxResolution.legalNoteEn,
        customerTaxId: orderParty?.taxId ?? null,
        customerCountryCode: orderParty?.taxCountryCode ?? null,
        ownerUserId: order.ownerUserId ?? party?.ownerUserId ?? null,
        issuedAt: nowInv,
        dueDate,
      });

      if (modEnabled('finance')) {
        const entryId = uid('jrn');
        await tx.insert(journalEntries).values({
          id: entryId,
          workspaceId,
          reference: invNumber,
          descriptionFa: `شناسایی درآمد و مالیات سفارش ${order.number}`,
          descriptionEn: `Revenue & tax recognition for ${order.number}`,
        });

        const orderJournalLines: Array<typeof journalLines.$inferInsert> = [
          {
            id: uid('jln'),
            workspaceId,
            entryId,
            accountCode: '1100',
            accountNameFa: 'حساب‌های دریافتنی تجاری',
            accountNameEn: 'Accounts Receivable',
            debitCents: totalCents,
            creditCents: 0,
          },
          {
            id: uid('jln'),
            workspaceId,
            entryId,
            accountCode: '4000',
            accountNameFa: 'درآمد فروش کالا و خدمات',
            accountNameEn: 'Sales & Service Revenue',
            debitCents: 0,
            creditCents: subtotalCents,
          },
        ];
        if (taxCents > 0) {
          orderJournalLines.push({
            id: uid('jln'),
            workspaceId,
            entryId,
            accountCode: '2150',
            accountNameFa: 'مالیات پرداختنی (Country Pack)',
            accountNameEn: 'Tax / VAT Payable',
            debitCents: 0,
            creditCents: taxCents,
          });
        }
        await tx.insert(journalLines).values(orderJournalLines);

        await bumpRule(
          'aut_3',
          `صدور فاکتور ${invNumber} و سند دوطرفه برای ${order.number}`,
          `Issued ${invNumber} & balanced ledger entry for ${order.number}`,
        );
        reactions.push({
          fa: `مالی (Finance): فاکتور ${invNumber} با مالیات ${(taxRateBps / 100).toFixed(1)}٪ صادر و سند دوطرفه در دفتر کل ثبت شد.`,
          en: `Finance: Issued ${invNumber} (${(taxRateBps / 100).toFixed(1)}% tax) and posted balanced Double-Entry Ledger lines.`,
        });
      } else {
        await bumpRule(
          'aut_3',
          `صدور فاکتور تجاری ${invNumber} برای ${order.number}`,
          `Issued commercial invoice ${invNumber} for ${order.number}`,
        );
        reactions.push({
          fa: `فروش (Sales): فاکتور تجاری ${invNumber} صادر شد (سند دفتر کل به‌دلیل غیرفعال بودن ماژول حسابداری رد شد).`,
          en: `Sales: Issued commercial invoice ${invNumber} (GL accounting entry skipped because Finance module is off).`,
        });
      }
    }

    await tx
      .update(salesOrders)
      .set({
        status: 'confirmed',
        warehouseId: dispatchWarehouseId ?? order.warehouseId,
        subtotalCents,
        taxRateBps,
        taxCents,
        totalCents,
        confirmedAt: new Date(),
        linkedInvoiceId,
        linkedProjectId,
      })
      .where(
        and(eq(salesOrders.workspaceId, workspaceId), eq(salesOrders.id, orderId)),
      );

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'order',
      entityId: order.id,
      actorType: 'EVENT_BUS',
      actorNameFa: 'گذرگاه رویداد هسته',
      actorNameEn: 'Core Event Bus',
      eventName: 'sales.order.confirmed',
      summaryFa: `سفارش ${order.number} برای «${party?.nameFa ?? ''}» تأیید شد (${reactions.length} واکنش تراکنشی).`,
      summaryEn: `Order ${order.number} for "${party?.nameEn ?? ''}" confirmed (${reactions.length} transactional reactions).`,
    });

    cascade = {
      id: uid('csc'),
      title: {
        fa: `رویداد sales.order.confirmed برای ${order.number} در دیتابیس ثبت شد`,
        en: `Event sales.order.confirmed committed for ${order.number}`,
      },
      reactions,
    };
  });

  const state = await getWorkspaceState(workspaceId);
  return { state, cascade };
}

export async function createOrderRecord(
  workspaceId: string,
  actorName: string,
  input: {
    partyId: string;
    warehouseId?: string;
    ownerUserId?: string | null;
    lines: Array<{
      itemId?: string;
      description?: string;
      quantity: number;
      unitPriceUsd?: number;
    }>;
    confirmImmediately: boolean;
  },
  auth?: AuthContext,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice | null }> {
  if (auth) {
    await assertPartyAccess(workspaceId, auth, input.partyId);
  }
  const explicitOwner =
    auth && input.ownerUserId !== undefined
      ? await resolveAssignedOwner(workspaceId, auth, input.ownerUserId)
      : null;

  let createdOrderId = '';

  await db.transaction(async (tx) => {
    const [ws] = await tx
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);
    const [party] = await tx
      .select()
      .from(parties)
      .where(
        and(
          eq(parties.workspaceId, workspaceId),
          eq(parties.id, input.partyId),
        ),
      )
      .limit(1);
    if (!ws || !party) throw new Error('Invalid workspace or party.');

    const resolvedOwnerUserId = explicitOwner
      ? explicitOwner.ownerUserId
      : auth?.dataScope === 'own'
        ? auth.userId
        : (party.ownerUserId ?? auth?.userId ?? null);

    let resolvedWarehouseId: string | null = null;
    const whRows = await tx
      .select()
      .from(warehouses)
      .where(eq(warehouses.workspaceId, workspaceId));
    if (input.warehouseId?.trim()) {
      const matchedWh = whRows.find((w) => w.id === input.warehouseId!.trim());
      if (!matchedWh) throw new Error('Selected dispatch warehouse not found.');
      resolvedWarehouseId = matchedWh.id;
    } else {
      resolvedWarehouseId = whRows.find((w) => w.isDefault)?.id ?? whRows[0]?.id ?? null;
    }

    const catRows = await tx
      .select()
      .from(catalogItems)
      .where(eq(catalogItems.workspaceId, workspaceId));

    const resolvedLines = input.lines.map((l) => {
      const qty = Math.max(1, Math.round(l.quantity));
      if (l.itemId && l.itemId.trim().length > 0) {
        const cat = catRows.find((c) => c.id === l.itemId);
        if (!cat) throw new Error('Catalog item not found in workspace.');
        const unitPriceCents =
          typeof l.unitPriceUsd === 'number' && Number.isFinite(l.unitPriceUsd) && l.unitPriceUsd >= 0
            ? toCents(l.unitPriceUsd)
            : cat.unitPriceCents;
        return {
          itemId: cat.id,
          description: l.description?.trim() || cat.nameFa || cat.nameEn,
          quantity: qty,
          unitPriceCents,
        };
      }
      const desc = l.description?.trim() ?? '';
      if (!desc) {
        throw new Error('Each custom order line requires a description.');
      }
      const unitPriceCents = toCents(l.unitPriceUsd ?? 0);
      return {
        description: desc,
        quantity: qty,
        unitPriceCents,
      };
    });

    const linesTotalCents = resolvedLines.reduce(
      (sum, l) => sum + l.quantity * l.unitPriceCents,
      0,
    );
    const taxResolution = resolveInternationalTax({
      workspaceCountryCode: ws.countryCode,
      workspaceDefaultTaxRateBps: resolveWorkspaceTaxRateBps(ws),
      partyTaxId: party.taxId,
      partyCountryCode: party.taxCountryCode,
      partyTaxExemptReason: party.taxExemptReason,
    });
    const taxRateBps = taxResolution.effectiveTaxRateBps;
    const { subtotalCents, taxCents, totalCents } = computeTaxBreakdownCents(
      linesTotalCents,
      taxRateBps,
      Boolean(ws.taxInclusive),
    );

    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext(${`${workspaceId}:order_num`}))`,
    );
    const existingOrders = await tx
      .select({ id: salesOrders.id })
      .from(salesOrders)
      .where(eq(salesOrders.workspaceId, workspaceId));
    const number = `ORD-2026-${String(101 + existingOrders.length).padStart(4, '0')}`;
    createdOrderId = uid('ord');

    await tx.insert(salesOrders).values({
      id: createdOrderId,
      workspaceId,
      number,
      partyId: party.id,
      warehouseId: resolvedWarehouseId,
      status: 'draft',
      lines: resolvedLines,
      subtotalCents,
      taxRateBps,
      taxCents,
      totalCents,
      ownerUserId: resolvedOwnerUserId,
    });

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'order',
      entityId: createdOrderId,
      actorType: 'USER',
      actorNameFa: actorName,
      actorNameEn: actorName,
      eventName: 'sales.order.created',
      summaryFa: `پیش‌نویس سفارش ترکیبی ${number} در دیتابیس ثبت شد.`,
      summaryEn: `Draft hybrid order ${number} persisted.`,
    });
  });

  if (input.confirmImmediately && createdOrderId) {
    return confirmOrderTransactional(workspaceId, createdOrderId, auth);
  }

  return { state: await getWorkspaceState(workspaceId), cascade: null };
}

export async function updateDraftOrderRecord(
  auth: AuthContext,
  orderId: string,
  input: {
    partyId?: string;
    warehouseId?: string | null;
    ownerUserId?: string | null;
    lines: Array<{
      itemId?: string;
      description?: string;
      quantity: number;
      unitPriceUsd?: number;
    }>;
  },
  ipAddress: string | null,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice | null }> {
  const workspaceId = auth.workspaceId;
  await assertOrderAccess(workspaceId, auth, orderId);
  if (input.partyId) {
    await assertPartyAccess(workspaceId, auth, input.partyId);
  }
  const explicitOwner =
    input.ownerUserId !== undefined
      ? await resolveAssignedOwner(workspaceId, auth, input.ownerUserId)
      : null;

  let orderNumber = '';
  let updatedTotalCents = 0;

  await db.transaction(async (tx) => {
    const [ws] = await tx
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);
    const [order] = await tx
      .select()
      .from(salesOrders)
      .where(and(eq(salesOrders.workspaceId, workspaceId), eq(salesOrders.id, orderId)))
      .limit(1);
    if (!ws || !order) throw new Error('Sales order not found.');
    if (order.status !== 'draft') {
      throw new Error('Only draft sales orders can be edited.');
    }

    const targetPartyId = input.partyId?.trim() || order.partyId;
    const [party] = await tx
      .select()
      .from(parties)
      .where(and(eq(parties.workspaceId, workspaceId), eq(parties.id, targetPartyId)))
      .limit(1);
    if (!party) throw new Error('Selected customer not found.');

    let resolvedWarehouseId: string | null = order.warehouseId;
    if (input.warehouseId !== undefined) {
      if (!input.warehouseId || !input.warehouseId.trim()) {
        resolvedWarehouseId = null;
      } else {
        const [matchedWh] = await tx
          .select({ id: warehouses.id })
          .from(warehouses)
          .where(
            and(
              eq(warehouses.workspaceId, workspaceId),
              eq(warehouses.id, input.warehouseId.trim()),
            ),
          )
          .limit(1);
        if (!matchedWh) throw new Error('Selected dispatch warehouse not found.');
        resolvedWarehouseId = matchedWh.id;
      }
    }

    const catRows = await tx
      .select()
      .from(catalogItems)
      .where(eq(catalogItems.workspaceId, workspaceId));

    const resolvedLines = input.lines.map((l) => {
      const qty = Math.max(1, Math.round(l.quantity));
      if (l.itemId && l.itemId.trim().length > 0) {
        const cat = catRows.find((c) => c.id === l.itemId);
        if (!cat) throw new Error('Catalog item not found in workspace.');
        const unitPriceCents =
          typeof l.unitPriceUsd === 'number' && Number.isFinite(l.unitPriceUsd) && l.unitPriceUsd >= 0
            ? toCents(l.unitPriceUsd)
            : cat.unitPriceCents;
        return {
          itemId: cat.id,
          description: l.description?.trim() || cat.nameFa || cat.nameEn,
          quantity: qty,
          unitPriceCents,
        };
      }
      const desc = l.description?.trim() ?? '';
      if (!desc) {
        throw new Error('Each custom order line requires a description.');
      }
      return {
        description: desc,
        quantity: qty,
        unitPriceCents: toCents(l.unitPriceUsd ?? 0),
      };
    });

    const linesTotalCents = resolvedLines.reduce(
      (sum, l) => sum + l.quantity * l.unitPriceCents,
      0,
    );
    const taxResolution = resolveInternationalTax({
      workspaceCountryCode: ws.countryCode,
      workspaceDefaultTaxRateBps: resolveWorkspaceTaxRateBps(ws),
      partyTaxId: party.taxId,
      partyCountryCode: party.taxCountryCode,
      partyTaxExemptReason: party.taxExemptReason,
    });
    const taxRateBps = taxResolution.effectiveTaxRateBps;
    const { subtotalCents, taxCents, totalCents } = computeTaxBreakdownCents(
      linesTotalCents,
      taxRateBps,
      Boolean(ws.taxInclusive),
    );

    orderNumber = order.number;
    updatedTotalCents = totalCents;

    await tx
      .update(salesOrders)
      .set({
        partyId: party.id,
        warehouseId: resolvedWarehouseId,
        lines: resolvedLines,
        subtotalCents,
        taxRateBps,
        taxCents,
        totalCents,
        ...(explicitOwner ? { ownerUserId: explicitOwner.ownerUserId } : {}),
      })
      .where(and(eq(salesOrders.workspaceId, workspaceId), eq(salesOrders.id, orderId)));

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'order',
      entityId: orderId,
      actorType: 'USER',
      actorNameFa: auth.fullName,
      actorNameEn: auth.fullName,
      eventName: 'sales.order.updated',
      summaryFa: `پیش‌نویس سفارش ${order.number} ویرایش و مبالغ آن به‌روزرسانی شد.`,
      summaryEn: `Draft order ${order.number} updated.`,
    });
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'sales.order.updated',
    entityType: 'sales_order',
    entityId: orderId,
    afterJson: { number: orderNumber, totalCents: updatedTotalCents },
    ipAddress,
  });

  return { state: await getWorkspaceState(workspaceId), cascade: null };
}

export async function fulfillOrderTransactional(
  auth: AuthContext,
  orderId: string,
  trackingNote: string | undefined,
  ipAddress: string | null,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice | null }> {
  const workspaceId = auth.workspaceId;
  await assertOrderAccess(workspaceId, auth, orderId);
  let cascade: CascadeNotice | null = null;
  let dispatchedUnits = 0;

  await db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(salesOrders)
      .where(and(eq(salesOrders.workspaceId, workspaceId), eq(salesOrders.id, orderId)))
      .limit(1);
    if (!order) throw new Error('Sales order not found.');
    if (order.status !== 'confirmed' && order.status !== 'paid') {
      throw new Error('Only confirmed or paid orders can be dispatched.');
    }

    const [existingDispatch] = await tx
      .select({ id: stockMovements.id })
      .from(stockMovements)
      .where(
        and(
          eq(stockMovements.workspaceId, workspaceId),
          eq(stockMovements.movementType, 'sales_dispatch'),
          eq(stockMovements.referenceType, 'sales_order'),
          eq(stockMovements.referenceId, order.id),
        ),
      )
      .limit(1);
    const [existingFulfillAct] = await tx
      .select({ id: activities.id })
      .from(activities)
      .where(
        and(
          eq(activities.workspaceId, workspaceId),
          eq(activities.entityType, 'order'),
          eq(activities.entityId, order.id),
          eq(activities.eventName, 'sales.order.fulfilled'),
        ),
      )
      .limit(1);

    if (existingDispatch || existingFulfillAct) {
      throw new Error('This order has already been dispatched.');
    }

    const reactions: BilingualText[] = [];
    const cleanNote = trackingNote?.trim() || '';

    const catRows = await tx
      .select()
      .from(catalogItems)
      .where(eq(catalogItems.workspaceId, workspaceId));
    const whRows = await tx
      .select()
      .from(warehouses)
      .where(eq(warehouses.workspaceId, workspaceId));
    const dispatchWh =
      order.warehouseId ?? whRows.find((w) => w.isDefault)?.id ?? whRows[0]?.id ?? null;

    const [{ movCount }] = await tx
      .select({ movCount: sql<number>`count(*)::int` })
      .from(stockMovements)
      .where(eq(stockMovements.workspaceId, workspaceId));
    let movSeq = 101 + Number(movCount);

    for (const line of order.lines) {
      const item = catRows.find((c) => c.id === line.itemId);
      if (!item || item.itemType !== 'PHYSICAL_PRODUCT') continue;
      dispatchedUnits += line.quantity;

      const nextOnHand = Math.max(0, item.stockOnHand - line.quantity);
      const nextReserved = Math.max(0, item.stockReserved - line.quantity);
      await tx
        .update(catalogItems)
        .set({
          stockOnHand: nextOnHand,
          stockReserved: nextReserved,
        })
        .where(and(eq(catalogItems.workspaceId, workspaceId), eq(catalogItems.id, item.id)));

      if (dispatchWh) {
        const [whStock] = await tx
          .select()
          .from(warehouseStocks)
          .where(
            and(
              eq(warehouseStocks.workspaceId, workspaceId),
              eq(warehouseStocks.warehouseId, dispatchWh),
              eq(warehouseStocks.catalogItemId, item.id),
              eq(warehouseStocks.variantKey, ''),
            ),
          )
          .limit(1);
        if (whStock) {
          await tx
            .update(warehouseStocks)
            .set({
              quantityOnHand: Math.max(0, whStock.quantityOnHand - line.quantity),
              quantityReserved: Math.max(0, whStock.quantityReserved - line.quantity),
              updatedAt: new Date(),
            })
            .where(eq(warehouseStocks.id, whStock.id));
        }

        await tx.insert(stockMovements).values({
          id: uid('smv'),
          workspaceId,
          number: `MOV-${new Date().getFullYear()}-${String(movSeq++).padStart(4, '0')}`,
          movementType: 'sales_dispatch',
          catalogItemId: item.id,
          variantId: null,
          fromWarehouseId: dispatchWh,
          toWarehouseId: null,
          quantity: line.quantity,
          referenceType: 'sales_order',
          referenceId: order.id,
          note: cleanNote
            ? `Dispatched ${order.number} · ${cleanNote}`
            : `Dispatched for ${order.number}`,
          createdByName: auth.fullName,
        });
      }
    }

    if (dispatchedUnits > 0) {
      reactions.push({
        fa: `انبار: ${dispatchedUnits} عدد کالا به‌صورت قطعی از موجودی انبار خارج و رزرو آن آزاد شد.`,
        en: `Inventory: Dispatched ${dispatchedUnits} unit(s) from warehouse stock & cleared reservation.`,
      });
    } else {
      reactions.push({
        fa: `تحویل سفارش ${order.number} ثبت شد.`,
        en: `Delivery recorded for order ${order.number}.`,
      });
    }

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'order',
      entityId: order.id,
      actorType: 'USER',
      actorNameFa: auth.fullName,
      actorNameEn: auth.fullName,
      eventName: 'sales.order.fulfilled',
      summaryFa: cleanNote
        ? `ارسال و تحویل سفارش ${order.number} ثبت شد (${cleanNote}).`
        : `ارسال و تحویل سفارش ${order.number} ثبت شد.`,
      summaryEn: cleanNote
        ? `Dispatched & fulfilled order ${order.number} (${cleanNote}).`
        : `Dispatched & fulfilled order ${order.number}.`,
    });

    cascade = {
      id: uid('csc'),
      title: {
        fa: `سفارش ${order.number} ارسال و تحویل ثبت شد`,
        en: `Order ${order.number} marked dispatched`,
      },
      reactions,
    };
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'sales.order.fulfilled',
    entityType: 'sales_order',
    entityId: orderId,
    afterJson: { dispatchedUnits, trackingNote: trackingNote?.trim() || null },
    ipAddress,
  });

  return { state: await getWorkspaceState(workspaceId), cascade };
}

export async function cancelOrderTransactional(
  auth: AuthContext,
  orderId: string,
  ipAddress: string | null,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice | null }> {
  const workspaceId = auth.workspaceId;
  await assertOrderAccess(workspaceId, auth, orderId);
  let cascade: CascadeNotice | null = null;

  await db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(salesOrders)
      .where(and(eq(salesOrders.workspaceId, workspaceId), eq(salesOrders.id, orderId)))
      .limit(1);
    if (!order) throw new Error('Sales order not found.');
    if (order.status === 'cancelled' || order.status === 'returned') {
      throw new Error('Order is already cancelled or returned.');
    }
    if (order.status === 'paid') {
      throw new Error('Paid orders must be returned rather than cancelled.');
    }

    const [alreadyDispatched] = await tx
      .select({ id: stockMovements.id })
      .from(stockMovements)
      .where(
        and(
          eq(stockMovements.workspaceId, workspaceId),
          eq(stockMovements.movementType, 'sales_dispatch'),
          eq(stockMovements.referenceType, 'sales_order'),
          eq(stockMovements.referenceId, order.id),
        ),
      )
      .limit(1);
    if (alreadyDispatched) {
      throw new Error('Dispatched orders must be returned rather than cancelled.');
    }

    const reactions: BilingualText[] = [];

    if (order.linkedInvoiceId) {
      const [inv] = await tx
        .select()
        .from(invoices)
        .where(and(eq(invoices.workspaceId, workspaceId), eq(invoices.id, order.linkedInvoiceId)))
        .limit(1);
      if (inv && inv.paidCents > 0) {
        throw new Error('Order has invoice payments and must be returned rather than cancelled.');
      }
      if (inv && inv.creditedCents < inv.totalCents) {
        const remaining = inv.totalCents - inv.creditedCents;
        const [{ cnCount }] = await tx
          .select({ cnCount: sql<number>`count(*)::int` })
          .from(creditNotes)
          .where(eq(creditNotes.workspaceId, workspaceId));
        const cnNumber = `CN-${new Date().getFullYear()}-${String(101 + Number(cnCount)).padStart(4, '0')}`;
        await tx.insert(creditNotes).values({
          id: uid('crn'),
          workspaceId,
          number: cnNumber,
          invoiceId: inv.id,
          partyId: inv.partyId,
          reason: `Order ${order.number} cancelled`,
          subtotalCents: inv.subtotalCents,
          taxRateBps: inv.taxRateBps,
          taxCents: inv.taxCents,
          totalCents: remaining,
          refundCents: 0,
          arReducedCents: remaining,
          createdByName: auth.fullName,
        });
        await tx
          .update(invoices)
          .set({ creditedCents: inv.totalCents, status: 'credited' })
          .where(eq(invoices.id, inv.id));

        const [finModRow] = await tx
          .select({ enabled: workspaceModules.enabled })
          .from(workspaceModules)
          .where(
            and(
              eq(workspaceModules.workspaceId, workspaceId),
              eq(workspaceModules.moduleId, 'finance'),
            ),
          )
          .limit(1);
        const financeEnabled = !finModRow || finModRow.enabled;

        if (financeEnabled) {
          const jrnId = uid('jrn');
          await tx.insert(journalEntries).values({
            id: jrnId,
            workspaceId,
            reference: cnNumber,
            descriptionFa: `ابطال و برگشت سند فاکتور ${inv.number} بابت لغو سفارش ${order.number}`,
            descriptionEn: `Reversal credit note ${cnNumber} for cancelled order ${order.number}`,
          });
          await tx.insert(journalLines).values([
            {
              id: uid('jln'),
              workspaceId,
              entryId: jrnId,
              accountCode: '4000',
              accountNameFa: 'درآمد فروش کالا و خدمات',
              accountNameEn: 'Sales & Service Revenue',
              debitCents: inv.subtotalCents,
              creditCents: 0,
            },
            {
              id: uid('jln'),
              workspaceId,
              entryId: jrnId,
              accountCode: '2150',
              accountNameFa: 'مالیات پرداختنی (Country Pack)',
              accountNameEn: 'Tax / VAT Payable',
              debitCents: inv.taxCents,
              creditCents: 0,
            },
            {
              id: uid('jln'),
              workspaceId,
              entryId: jrnId,
              accountCode: '1100',
              accountNameFa: 'حساب‌های دریافتنی تجاری',
              accountNameEn: 'Accounts Receivable',
              debitCents: 0,
              creditCents: inv.totalCents,
            },
          ]);
          reactions.push({
            fa: `مالی: برگشت فروش ${cnNumber} صادر و سند فاکتور ${inv.number} خنثی شد.`,
            en: `Finance: Issued ${cnNumber} and posted balanced GL reversal for ${inv.number}.`,
          });
        } else {
          reactions.push({
            fa: `فروش: فاکتور ${inv.number} با برگشت ${cnNumber} ابطال شد.`,
            en: `Sales: Credited ${inv.number} via ${cnNumber}.`,
          });
        }
      }
    }

    if (order.status === 'confirmed') {
      const catRows = await tx
        .select()
        .from(catalogItems)
        .where(eq(catalogItems.workspaceId, workspaceId));
      const whRows = await tx
        .select()
        .from(warehouses)
        .where(eq(warehouses.workspaceId, workspaceId));
      const fallbackWh =
        order.warehouseId ?? whRows.find((w) => w.isDefault)?.id ?? whRows[0]?.id ?? null;

      const [{ movCount }] = await tx
        .select({ movCount: sql<number>`count(*)::int` })
        .from(stockMovements)
        .where(eq(stockMovements.workspaceId, workspaceId));
      let movSeq = 101 + Number(movCount);
      let releasedUnits = 0;

      for (const line of order.lines) {
        const item = catRows.find((c) => c.id === line.itemId);
        if (!item || item.itemType !== 'PHYSICAL_PRODUCT') continue;
        releasedUnits += line.quantity;
        await tx
          .update(catalogItems)
          .set({ stockReserved: Math.max(0, item.stockReserved - line.quantity) })
          .where(and(eq(catalogItems.workspaceId, workspaceId), eq(catalogItems.id, item.id)));

        if (fallbackWh) {
          const [whStock] = await tx
            .select()
            .from(warehouseStocks)
            .where(
              and(
                eq(warehouseStocks.workspaceId, workspaceId),
                eq(warehouseStocks.warehouseId, fallbackWh),
                eq(warehouseStocks.catalogItemId, item.id),
                eq(warehouseStocks.variantKey, ''),
              ),
            )
            .limit(1);
          if (whStock) {
            await tx
              .update(warehouseStocks)
              .set({
                quantityReserved: Math.max(0, whStock.quantityReserved - line.quantity),
                updatedAt: new Date(),
              })
              .where(eq(warehouseStocks.id, whStock.id));
          }

          await tx.insert(stockMovements).values({
            id: uid('smv'),
            workspaceId,
            number: `MOV-${new Date().getFullYear()}-${String(movSeq++).padStart(4, '0')}`,
            movementType: 'sales_release',
            catalogItemId: item.id,
            variantId: null,
            toWarehouseId: fallbackWh,
            quantity: line.quantity,
            referenceType: 'order_cancel',
            referenceId: order.id,
            note: `Released reservation for cancelled ${order.number}`,
            createdByName: auth.fullName,
          });
        }
      }
      if (releasedUnits > 0) {
        reactions.push({
          fa: `انبار: ${releasedUnits} عدد کالای رزروشده آزاد شد.`,
          en: `Inventory: Released ${releasedUnits} reserved SKU unit(s).`,
        });
      }
    }

    await tx
      .update(salesOrders)
      .set({ status: 'cancelled' })
      .where(and(eq(salesOrders.workspaceId, workspaceId), eq(salesOrders.id, order.id)));

    const unlinkedDeals = await tx
      .select({ id: crmDeals.id, code: crmDeals.code })
      .from(crmDeals)
      .where(
        and(
          eq(crmDeals.workspaceId, workspaceId),
          eq(crmDeals.linkedOrderId, order.id),
        ),
      );
    if (unlinkedDeals.length > 0) {
      await tx
        .update(crmDeals)
        .set({ linkedOrderId: null, updatedAt: new Date() })
        .where(
          and(
            eq(crmDeals.workspaceId, workspaceId),
            eq(crmDeals.linkedOrderId, order.id),
          ),
        );
      reactions.push({
        fa: `CRM: اتصال فرصت ${unlinkedDeals[0].code} به این سفارش آزاد شد و امکان ثبت سفارش جایگزین وجود دارد.`,
        en: `CRM: Unlinked deal ${unlinkedDeals[0].code} so a replacement order can be created.`,
      });
    }

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'order',
      entityId: order.id,
      actorType: 'USER',
      actorNameFa: auth.fullName,
      actorNameEn: auth.fullName,
      eventName: 'sales.order.cancelled',
      summaryFa: `سفارش ${order.number} لغو شد و آثار مالی/انبار آن بازگشت خورد.`,
      summaryEn: `Cancelled sales order ${order.number} and reversed inventory/invoice entries.`,
    });

    cascade = {
      id: uid('csc'),
      title: {
        fa: `سفارش ${order.number} لغو شد`,
        en: `Order ${order.number} cancelled`,
      },
      reactions,
    };
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'sales.order.cancelled',
    entityType: 'sales_order',
    entityId: orderId,
    ipAddress,
  });

  return { state: await getWorkspaceState(workspaceId), cascade };
}

export async function returnOrderTransactional(
  auth: AuthContext,
  orderId: string,
  reason: string,
  ipAddress: string | null,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice | null }> {
  const workspaceId = auth.workspaceId;
  await assertOrderAccess(workspaceId, auth, orderId);
  let cascade: CascadeNotice | null = null;

  await db.transaction(async (tx) => {
    const [order] = await tx
      .select()
      .from(salesOrders)
      .where(and(eq(salesOrders.workspaceId, workspaceId), eq(salesOrders.id, orderId)))
      .limit(1);
    if (!order) throw new Error('Sales order not found.');
    if (order.status !== 'confirmed' && order.status !== 'paid') {
      throw new Error('Only confirmed or paid orders can be returned.');
    }

    const reactions: BilingualText[] = [];
    const cleanReason = reason.trim() || 'Customer return';

    const catRows = await tx
      .select()
      .from(catalogItems)
      .where(eq(catalogItems.workspaceId, workspaceId));
    const whRows = await tx
      .select()
      .from(warehouses)
      .where(eq(warehouses.workspaceId, workspaceId));
    const targetWh =
      order.warehouseId ?? whRows.find((w) => w.isDefault)?.id ?? whRows[0]?.id ?? null;

    const [{ movCount }] = await tx
      .select({ movCount: sql<number>`count(*)::int` })
      .from(stockMovements)
      .where(eq(stockMovements.workspaceId, workspaceId));
    let movSeq = 101 + Number(movCount);
    let returnedUnits = 0;

    const [dispatchMov] = await tx
      .select({ id: stockMovements.id })
      .from(stockMovements)
      .where(
        and(
          eq(stockMovements.workspaceId, workspaceId),
          eq(stockMovements.movementType, 'sales_dispatch'),
          eq(stockMovements.referenceType, 'sales_order'),
          eq(stockMovements.referenceId, order.id),
        ),
      )
      .limit(1);
    const wasDispatched = Boolean(dispatchMov);

    for (const line of order.lines) {
      const item = catRows.find((c) => c.id === line.itemId);
      if (!item || item.itemType !== 'PHYSICAL_PRODUCT') continue;
      returnedUnits += line.quantity;

      const releaseReserved = !wasDispatched ? Math.min(item.stockReserved, line.quantity) : 0;
      const addBackOnHand = wasDispatched ? line.quantity : 0;

      await tx
        .update(catalogItems)
        .set({
          stockReserved: Math.max(0, item.stockReserved - releaseReserved),
          stockOnHand: item.stockOnHand + addBackOnHand,
        })
        .where(and(eq(catalogItems.workspaceId, workspaceId), eq(catalogItems.id, item.id)));

      if (targetWh) {
        const [whStock] = await tx
          .select()
          .from(warehouseStocks)
          .where(
            and(
              eq(warehouseStocks.workspaceId, workspaceId),
              eq(warehouseStocks.warehouseId, targetWh),
              eq(warehouseStocks.catalogItemId, item.id),
              eq(warehouseStocks.variantKey, ''),
            ),
          )
          .limit(1);

        if (whStock) {
          await tx
            .update(warehouseStocks)
            .set({
              quantityReserved: Math.max(0, whStock.quantityReserved - releaseReserved),
              quantityOnHand: whStock.quantityOnHand + addBackOnHand,
              updatedAt: new Date(),
            })
            .where(eq(warehouseStocks.id, whStock.id));
        } else {
          await tx.insert(warehouseStocks).values({
            id: uid('whs'),
            workspaceId,
            warehouseId: targetWh,
            catalogItemId: item.id,
            variantId: null,
            variantKey: '',
            quantityOnHand: item.stockOnHand + addBackOnHand,
            quantityReserved: 0,
          });
        }

        await tx.insert(stockMovements).values({
          id: uid('smv'),
          workspaceId,
          number: `MOV-${new Date().getFullYear()}-${String(movSeq++).padStart(4, '0')}`,
          movementType: 'sales_return',
          catalogItemId: item.id,
          variantId: null,
          toWarehouseId: targetWh,
          quantity: line.quantity,
          referenceType: 'order_return',
          referenceId: order.id,
          note: `${cleanReason} (${order.number})`,
          createdByName: auth.fullName,
        });
      }
    }

    if (returnedUnits > 0) {
      reactions.push({
        fa: `انبار: ${returnedUnits} عدد کالا به موجودی انبار برگشت داده شد.`,
        en: `Inventory: Returned ${returnedUnits} unit(s) back to warehouse stock.`,
      });
    }

    let ltvDeductionCents = 0;
    if (order.linkedInvoiceId) {
      const [inv] = await tx
        .select()
        .from(invoices)
        .where(and(eq(invoices.workspaceId, workspaceId), eq(invoices.id, order.linkedInvoiceId)))
        .limit(1);
      if (inv && inv.creditedCents < inv.totalCents) {
        const remainingToCredit = inv.totalCents - inv.creditedCents;
        const refundCents = Math.min(inv.paidCents, remainingToCredit);
        const arReducedCents = remainingToCredit - refundCents;
        ltvDeductionCents = refundCents;

        const ratio = inv.totalCents > 0 ? remainingToCredit / inv.totalCents : 1;
        const subCents = Math.round(inv.subtotalCents * ratio);
        const taxCents = remainingToCredit - subCents;

        const [{ cnCount }] = await tx
          .select({ cnCount: sql<number>`count(*)::int` })
          .from(creditNotes)
          .where(eq(creditNotes.workspaceId, workspaceId));
        const cnNumber = `CN-${new Date().getFullYear()}-${String(101 + Number(cnCount)).padStart(4, '0')}`;

        await tx.insert(creditNotes).values({
          id: uid('crn'),
          workspaceId,
          number: cnNumber,
          invoiceId: inv.id,
          partyId: inv.partyId,
          reason: `${cleanReason} (${order.number})`,
          subtotalCents: subCents,
          taxRateBps: inv.taxRateBps,
          taxCents,
          totalCents: remainingToCredit,
          refundCents,
          arReducedCents,
          createdByName: auth.fullName,
        });

        await tx
          .update(invoices)
          .set({ creditedCents: inv.totalCents, status: 'credited' })
          .where(eq(invoices.id, inv.id));

        const [finModRow] = await tx
          .select({ enabled: workspaceModules.enabled })
          .from(workspaceModules)
          .where(
            and(
              eq(workspaceModules.workspaceId, workspaceId),
              eq(workspaceModules.moduleId, 'finance'),
            ),
          )
          .limit(1);
        const financeEnabled = !finModRow || finModRow.enabled;

        if (financeEnabled) {
          const jrnId = uid('jrn');
          await tx.insert(journalEntries).values({
            id: jrnId,
            workspaceId,
            reference: cnNumber,
            descriptionFa: `برگشت از فروش ${cnNumber} بابت مرجوعی سفارش ${order.number}`,
            descriptionEn: `Sales return credit note ${cnNumber} for order ${order.number}`,
          });

          const jLines = [
            {
              id: uid('jln'),
              workspaceId,
              entryId: jrnId,
              accountCode: '4000',
              accountNameFa: 'درآمد فروش کالا و خدمات',
              accountNameEn: 'Sales & Service Revenue',
              debitCents: subCents,
              creditCents: 0,
            },
            {
              id: uid('jln'),
              workspaceId,
              entryId: jrnId,
              accountCode: '2150',
              accountNameFa: 'مالیات پرداختنی (Country Pack)',
              accountNameEn: 'Tax / VAT Payable',
              debitCents: taxCents,
              creditCents: 0,
            },
          ];
          if (arReducedCents > 0) {
            jLines.push({
              id: uid('jln'),
              workspaceId,
              entryId: jrnId,
              accountCode: '1100',
              accountNameFa: 'حساب‌های دریافتنی تجاری',
              accountNameEn: 'Accounts Receivable',
              debitCents: 0,
              creditCents: arReducedCents,
            });
          }
          if (refundCents > 0) {
            jLines.push({
              id: uid('jln'),
              workspaceId,
              entryId: jrnId,
              accountCode: '1010',
              accountNameFa: 'نقد و بانک عملیاتی',
              accountNameEn: 'Operating Cash & Bank',
              debitCents: 0,
              creditCents: refundCents,
            });
          }
          await tx.insert(journalLines).values(jLines);

          reactions.push({
            fa: `مالی: سند برگشت فروش ${cnNumber} صادر و دفتر کل متوازن شد.`,
            en: `Finance: Issued ${cnNumber} and posted reversing Double-Entry Ledger lines.`,
          });
        } else {
          reactions.push({
            fa: `فروش: برگشت فروش ${cnNumber} ثبت و فاکتور ابطال شد.`,
            en: `Sales: Recorded return credit ${cnNumber}.`,
          });
        }
      }
    } else if (order.status === 'paid') {
      ltvDeductionCents = order.totalCents;
    }

    if (ltvDeductionCents > 0) {
      const [party] = await tx
        .select({ id: parties.id, lifetimeValueCents: parties.lifetimeValueCents })
        .from(parties)
        .where(and(eq(parties.workspaceId, workspaceId), eq(parties.id, order.partyId)))
        .limit(1);
      if (party) {
        await tx
          .update(parties)
          .set({
            lifetimeValueCents: Math.max(0, party.lifetimeValueCents - ltvDeductionCents),
          })
          .where(and(eq(parties.workspaceId, workspaceId), eq(parties.id, party.id)));
        reactions.push({
          fa: 'CRM: مبلغ مرجوعی از ارزش کل خرید مشتری (LTV) کسر شد.',
          en: 'CRM: Refunded return amount deducted from customer Lifetime Value.',
        });
      }
    }

    await tx
      .update(salesOrders)
      .set({ status: 'returned' })
      .where(and(eq(salesOrders.workspaceId, workspaceId), eq(salesOrders.id, order.id)));

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'order',
      entityId: order.id,
      actorType: 'USER',
      actorNameFa: auth.fullName,
      actorNameEn: auth.fullName,
      eventName: 'sales.order.returned',
      summaryFa: `مرجوعی سفارش ${order.number} ثبت شد (${cleanReason}).`,
      summaryEn: `Sales order ${order.number} returned (${cleanReason}).`,
    });

    cascade = {
      id: uid('csc'),
      title: {
        fa: `مرجوعی سفارش ${order.number} ثبت شد`,
        en: `Sales return processed for ${order.number}`,
      },
      reactions,
    };
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'sales.order.returned',
    entityType: 'sales_order',
    entityId: orderId,
    afterJson: { reason: reason.trim() },
    ipAddress,
  });

  return { state: await getWorkspaceState(workspaceId), cascade };
}

export async function restockCatalogItem(
  workspaceId: string,
  itemId: string,
  amount: number,
  actorName: string,
): Promise<WorkspaceState> {
  await db.transaction(async (tx) => {
    const [item] = await tx
      .select()
      .from(catalogItems)
      .where(
        and(
          eq(catalogItems.workspaceId, workspaceId),
          eq(catalogItems.id, itemId),
        ),
      )
      .limit(1);
    if (!item || !item.trackInventory) throw new Error('SKU not found.');

    const nextStockOnHand = item.stockOnHand + amount;
    await tx
      .update(catalogItems)
      .set({ stockOnHand: nextStockOnHand })
      .where(
        and(
          eq(catalogItems.workspaceId, workspaceId),
          eq(catalogItems.id, itemId),
        ),
      );

    // Sync default warehouse stock + log stock movement receipt
    const whList = await tx
      .select()
      .from(warehouses)
      .where(eq(warehouses.workspaceId, workspaceId));
    let targetWhId = whList.find((w) => w.isDefault)?.id ?? whList[0]?.id;
    if (!targetWhId) {
      const [wsLoc] = await tx
        .select({ countryCode: workspaces.countryCode })
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId))
        .limit(1);
      const cp = getCountryProfile(wsLoc?.countryCode);
      targetWhId = uid('wh');
      await tx.insert(warehouses).values({
        id: targetWhId,
        workspaceId,
        code: 'WH-MAIN',
        nameFa: 'انبار مرکزی',
        nameEn: 'Main Warehouse',
        cityFa: cp.defaultCityFa,
        cityEn: cp.defaultCityEn,
        address: null,
        isDefault: true,
        status: 'active',
      });
    }

    const [whStock] = await tx
      .select()
      .from(warehouseStocks)
      .where(
        and(
          eq(warehouseStocks.workspaceId, workspaceId),
          eq(warehouseStocks.warehouseId, targetWhId),
          eq(warehouseStocks.catalogItemId, itemId),
          eq(warehouseStocks.variantKey, ''),
        ),
      )
      .limit(1);

    if (whStock) {
      await tx
        .update(warehouseStocks)
        .set({
          quantityOnHand: whStock.quantityOnHand + amount,
          updatedAt: new Date(),
        })
        .where(eq(warehouseStocks.id, whStock.id));
    } else {
      await tx.insert(warehouseStocks).values({
        id: uid('whs'),
        workspaceId,
        warehouseId: targetWhId,
        catalogItemId: itemId,
        variantId: null,
        variantKey: '',
        quantityOnHand: nextStockOnHand,
        quantityReserved: item.stockReserved,
      });
    }

    const existingMovs = await tx
      .select({ id: stockMovements.id })
      .from(stockMovements)
      .where(eq(stockMovements.workspaceId, workspaceId));
    await tx.insert(stockMovements).values({
      id: uid('smv'),
      workspaceId,
      number: `MOV-${new Date().getFullYear()}-${String(101 + existingMovs.length).padStart(4, '0')}`,
      movementType: 'receipt',
      catalogItemId: itemId,
      variantId: null,
      toWarehouseId: targetWhId,
      quantity: amount,
      referenceType: 'restock',
      referenceId: itemId,
      note: `Quick restock +${amount} (${item.sku})`,
      createdByName: actorName,
    });

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'inventory',
      entityId: itemId,
      actorType: 'USER',
      actorNameFa: actorName,
      actorNameEn: actorName,
      eventName: 'inventory.stock.adjusted',
      summaryFa: `موجودی کالای «${item.nameFa}» به میزان +${amount} عدد شارژ شد.`,
      summaryEn: `Restocked "${item.nameEn}" by +${amount} units.`,
    });
  });

  return getWorkspaceState(workspaceId);
}

export async function updateProjectTaskStatus(
  workspaceId: string,
  projectId: string,
  taskId: string,
  status: TaskStatus,
): Promise<WorkspaceState> {
  await db
    .update(workspaceTasks)
    .set({
      status,
      completedAt: status === 'done' ? new Date() : null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(workspaceTasks.workspaceId, workspaceId),
        eq(workspaceTasks.entityType, 'project'),
        eq(workspaceTasks.entityId, projectId),
        eq(workspaceTasks.id, taskId),
      ),
    );
  return getWorkspaceState(workspaceId);
}

export async function completeProjectRecord(
  workspaceId: string,
  projectId: string,
): Promise<WorkspaceState> {
  await db.transaction(async (tx) => {
    const [prj] = await tx
      .select()
      .from(projects)
      .where(
        and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId)),
      )
      .limit(1);
    if (!prj || prj.status === 'completed') return;

    await tx
      .update(projects)
      .set({ status: 'completed' })
      .where(
        and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId)),
      );

    await tx
      .update(workspaceTasks)
      .set({ status: 'done', completedAt: new Date(), updatedAt: new Date() })
      .where(
        and(
          eq(workspaceTasks.workspaceId, workspaceId),
          eq(workspaceTasks.entityType, 'project'),
          eq(workspaceTasks.entityId, projectId),
        ),
      );

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'project',
      entityId: projectId,
      actorType: 'EVENT_BUS',
      actorNameFa: 'گذرگاه رویداد هسته',
      actorNameEn: 'Core Event Bus',
      eventName: 'projects.project.completed',
      summaryFa: `پروژه ${prj.code} با تمام وظایف تکمیل شد.`,
      summaryEn: `Project ${prj.code} marked completed.`,
    });
  });

  return getWorkspaceState(workspaceId);
}

export async function recordInvoicePaymentTransactional(
  workspaceId: string,
  invoiceId: string,
  auth?: AuthContext,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice | null }> {
  if (auth) {
    await assertInvoiceAccess(workspaceId, auth, invoiceId);
  }
  let cascade: CascadeNotice | null = null;

  await db.transaction(async (tx) => {
    const [inv] = await tx
      .select()
      .from(invoices)
      .where(
        and(eq(invoices.workspaceId, workspaceId), eq(invoices.id, invoiceId)),
      )
      .limit(1);
    if (!inv || inv.status === 'paid' || inv.status === 'credited') return;

    const now = new Date();
    const currentPaidCents = inv.paidCents ?? 0;
    const creditedCents = inv.creditedCents ?? 0;
    const netTargetCents = Math.max(0, inv.totalCents - creditedCents);
    const remainingCents = Math.max(0, netTargetCents - currentPaidCents);
    if (remainingCents <= 0) return;
    const payRef = inv.number.replace('INV-', 'PAY-');

    await tx.insert(invoicePayments).values({
      id: uid('pay'),
      workspaceId,
      invoiceId,
      amountCents: remainingCents,
      method: 'bank_transfer',
      reference: payRef,
      note: null,
      paidAt: now,
    });

    const fxSnap = await getWorkspaceFxRates(workspaceId, tx);
    const invCurrency = isSupportedCurrency(inv.currencyCode)
      ? inv.currencyCode
      : null;
    const fxGainLossCents =
      invCurrency && invCurrency !== 'USD' && inv.fxRateMicros
        ? computeRealizedFxGainLossCents({
            settledAmountUsdCents: remainingCents,
            issueRatePerUsd: microsToRate(inv.fxRateMicros),
            settlementRatePerUsd: fxSnap.rates[invCurrency] ?? 1,
          })
        : 0;

    await tx
      .update(invoices)
      .set({
        status: 'paid',
        paidCents: currentPaidCents + remainingCents,
        fxGainLossCents: (inv.fxGainLossCents ?? 0) + fxGainLossCents,
        paidAt: now,
      })
      .where(
        and(eq(invoices.workspaceId, workspaceId), eq(invoices.id, invoiceId)),
      );

    if (inv.orderId) {
      await tx
        .update(salesOrders)
        .set({ status: 'paid' })
        .where(
          and(
            eq(salesOrders.workspaceId, workspaceId),
            eq(salesOrders.id, inv.orderId),
          ),
        );
    }

    await tx
      .update(contractMilestones)
      .set({ status: 'paid' })
      .where(
        and(
          eq(contractMilestones.workspaceId, workspaceId),
          eq(contractMilestones.invoiceId, invoiceId),
        ),
      );

    const [party] = await tx
      .select()
      .from(parties)
      .where(
        and(eq(parties.workspaceId, workspaceId), eq(parties.id, inv.partyId)),
      )
      .limit(1);

    if (party) {
      const nextRoles = Array.from(
        new Set([...party.roles.filter((r) => r !== 'lead'), 'customer']),
      );
      await tx
        .update(parties)
        .set({
          roles: nextRoles,
          lifetimeValueCents: party.lifetimeValueCents + remainingCents,
        })
        .where(
          and(eq(parties.workspaceId, workspaceId), eq(parties.id, party.id)),
        );
    }

    const [finModRow] = await tx
      .select({ enabled: workspaceModules.enabled })
      .from(workspaceModules)
      .where(
        and(
          eq(workspaceModules.workspaceId, workspaceId),
          eq(workspaceModules.moduleId, 'finance'),
        ),
      )
      .limit(1);
    const financeEnabled = !finModRow || finModRow.enabled;

    if (financeEnabled) {
      const entryId = uid('jrn');
      await tx.insert(journalEntries).values({
        id: entryId,
        workspaceId,
        reference: payRef,
        descriptionFa: `تسویه فاکتور ${inv.number} به حساب بانکی`,
        descriptionEn: `Payment settlement for ${inv.number}`,
      });

      const cashDebitCents = Math.max(0, remainingCents + fxGainLossCents);
      const settlementLines: Array<typeof journalLines.$inferInsert> = [
        {
          id: uid('jln'),
          workspaceId,
          entryId,
          accountCode: '1010',
          accountNameFa: 'نقد و بانک عملیاتی',
          accountNameEn: 'Operating Cash & Bank',
          debitCents: cashDebitCents,
          creditCents: 0,
        },
        {
          id: uid('jln'),
          workspaceId,
          entryId,
          accountCode: '1100',
          accountNameFa: 'حساب‌های دریافتنی تجاری',
          accountNameEn: 'Accounts Receivable',
          debitCents: 0,
          creditCents: remainingCents,
        },
      ];
      if (fxGainLossCents > 0) {
        settlementLines.push({
          id: uid('jln'),
          workspaceId,
          entryId,
          accountCode: '4200',
          accountNameFa: 'سود تسعیر ارز',
          accountNameEn: 'Realized Foreign Exchange Gain',
          debitCents: 0,
          creditCents: fxGainLossCents,
        });
      } else if (fxGainLossCents < 0) {
        const fxLossCents = remainingCents - cashDebitCents;
        if (fxLossCents > 0) {
          settlementLines.push({
            id: uid('jln'),
            workspaceId,
            entryId,
            accountCode: '5900',
            accountNameFa: 'زیان تسعیر ارز',
            accountNameEn: 'Realized Foreign Exchange Loss',
            debitCents: fxLossCents,
            creditCents: 0,
          });
        }
      }
      await tx.insert(journalLines).values(settlementLines);
    }

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'invoice',
      entityId: invoiceId,
      actorType: 'EVENT_BUS',
      actorNameFa: 'گذرگاه رویداد هسته',
      actorNameEn: 'Core Event Bus',
      eventName: 'finance.invoice.paid',
      summaryFa: financeEnabled
        ? `فاکتور ${inv.number} تسویه شد ← سند بانکی ثبت، سفارش پرداخت‌شده و ارزش مشتری به‌روزرسانی گردید.`
        : `فاکتور ${inv.number} تسویه شد ← سفارش پرداخت‌شده و ارزش مشتری به‌روزرسانی گردید.`,
      summaryEn: financeEnabled
        ? `Invoice ${inv.number} paid -> cash journal posted, order marked paid, party LTV updated.`
        : `Invoice ${inv.number} paid -> order marked paid, party LTV updated.`,
    });

    cascade = {
      id: uid('csc'),
      title: {
        fa: `رویداد finance.invoice.paid برای ${inv.number} در دیتابیس ثبت شد`,
        en: `Event finance.invoice.paid committed for ${inv.number}`,
      },
      reactions: [
        ...(financeEnabled
          ? [
              {
                fa: `دفتر کل دوطرفه: سند ${payRef} (بدهکار نقد و بانک / بستانکار دریافتنی) ثبت شد.`,
                en: `Double-Entry Ledger: Posted ${payRef} (Dr Cash / Cr AR).`,
              },
            ]
          : []),
        {
          fa: 'فروش و CRM: وضعیت سفارش به تسویه‌شده تغییر کرد و ارزش کل مشتری (LTV) افزایش یافت.',
          en: 'Sales & CRM: Order marked Paid and customer Lifetime Value updated.',
        },
      ],
    };
  });

  const state = await getWorkspaceState(workspaceId);
  return { state, cascade };
}

export async function markOrderPaidTransactional(
  workspaceId: string,
  orderId: string,
  auth?: AuthContext,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice | null }> {
  if (auth) {
    await assertOrderAccess(workspaceId, auth, orderId);
  }

  const [order] = await db
    .select()
    .from(salesOrders)
    .where(
      and(eq(salesOrders.workspaceId, workspaceId), eq(salesOrders.id, orderId)),
    )
    .limit(1);

  if (!order) {
    throw new Error('Sales order not found.');
  }
  if (order.status === 'paid') {
    const state = await getWorkspaceState(workspaceId);
    return { state, cascade: null };
  }
  if (order.status !== 'confirmed') {
    throw new Error('Only confirmed sales orders can be marked as paid.');
  }

  const [linkedInv] = order.linkedInvoiceId
    ? await db
        .select()
        .from(invoices)
        .where(
          and(
            eq(invoices.workspaceId, workspaceId),
            eq(invoices.id, order.linkedInvoiceId),
          ),
        )
        .limit(1)
    : await db
        .select()
        .from(invoices)
        .where(
          and(
            eq(invoices.workspaceId, workspaceId),
            eq(invoices.orderId, order.id),
          ),
        )
        .limit(1);

  if (linkedInv && linkedInv.status !== 'paid' && linkedInv.status !== 'credited') {
    return recordInvoicePaymentTransactional(workspaceId, linkedInv.id);
  }

  let cascade: CascadeNotice | null = null;

  await db.transaction(async (tx) => {
    const [freshOrder] = await tx
      .select()
      .from(salesOrders)
      .where(
        and(eq(salesOrders.workspaceId, workspaceId), eq(salesOrders.id, orderId)),
      )
      .limit(1);
    if (!freshOrder || freshOrder.status !== 'confirmed') return;

    await tx
      .update(salesOrders)
      .set({ status: 'paid' })
      .where(
        and(eq(salesOrders.workspaceId, workspaceId), eq(salesOrders.id, orderId)),
      );

    if (!linkedInv) {
      const [party] = await tx
        .select()
        .from(parties)
        .where(
          and(
            eq(parties.workspaceId, workspaceId),
            eq(parties.id, freshOrder.partyId),
          ),
        )
        .limit(1);

      if (party) {
        const nextRoles = Array.from(
          new Set([...party.roles.filter((r) => r !== 'lead'), 'customer']),
        );
        await tx
          .update(parties)
          .set({
            roles: nextRoles,
            lifetimeValueCents: party.lifetimeValueCents + freshOrder.totalCents,
          })
          .where(
            and(eq(parties.workspaceId, workspaceId), eq(parties.id, party.id)),
          );
      }
    }

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'order',
      entityId: orderId,
      actorType: 'EVENT_BUS',
      actorNameFa: 'گذرگاه رویداد هسته',
      actorNameEn: 'Core Event Bus',
      eventName: 'sales.order.paid',
      summaryFa: `پرداخت سفارش ${freshOrder.number} ثبت شد ← وضعیت سفارش به پرداخت‌شده تغییر کرد و ارزش کل مشتری به‌روزرسانی گردید.`,
      summaryEn: `Order ${freshOrder.number} marked paid -> customer Lifetime Value updated.`,
    });

    cascade = {
      id: uid('csc'),
      title: {
        fa: `پرداخت سفارش ${freshOrder.number} ثبت شد`,
        en: `Payment recorded for order ${freshOrder.number}`,
      },
      reactions: [
        {
          fa: 'فروش و CRM: وضعیت سفارش به پرداخت‌شده تغییر یافت و ارزش کل مشتری (LTV) به‌روزرسانی شد.',
          en: 'Sales & CRM: Order marked Paid and customer Lifetime Value updated.',
        },
      ],
    };
  });

  const state = await getWorkspaceState(workspaceId);
  return { state, cascade };
}

export async function toggleAutomationRecord(
  workspaceId: string,
  ruleId: string,
): Promise<WorkspaceState> {
  const [rule] = await db
    .select()
    .from(automations)
    .where(
      and(eq(automations.workspaceId, workspaceId), eq(automations.id, ruleId)),
    )
    .limit(1);
  if (!rule) throw new Error('Automation rule not found.');

  await db
    .update(automations)
    .set({ enabled: !rule.enabled })
    .where(
      and(eq(automations.workspaceId, workspaceId), eq(automations.id, ruleId)),
    );

  return getWorkspaceState(workspaceId);
}

export async function createCatalogItemRecord(
  workspaceId: string,
  actorName: string,
  input: {
    sku: string;
    barcode?: string;
    categoryId?: string;
    nameFa: string;
    nameEn: string;
    itemType: CatalogItemType;
    unitPriceUsd: number;
    costPriceUsd?: number;
    trackInventory?: boolean;
    stockOnHand?: number;
    reorderPoint?: number;
    warehouseId?: string;
    imageUrl?: string | null;
  },
): Promise<WorkspaceState> {
  const cleanSku = input.sku.trim().toUpperCase();
  const isPhysical = input.itemType === 'PHYSICAL_PRODUCT';
  const trackInv = isPhysical ? (input.trackInventory ?? true) : false;
  const initialStock = trackInv ? Math.max(0, Math.floor(input.stockOnHand ?? 0)) : 0;

  await db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: catalogItems.id })
      .from(catalogItems)
      .where(
        and(
          eq(catalogItems.workspaceId, workspaceId),
          eq(catalogItems.sku, cleanSku),
        ),
      )
      .limit(1);

    if (existing.length > 0) {
      throw new Error('A catalog item with this SKU already exists.');
    }

    let resolvedCategoryId: string | null = null;
    if (input.categoryId?.trim()) {
      const [cat] = await tx
        .select({ id: productCategories.id })
        .from(productCategories)
        .where(
          and(
            eq(productCategories.workspaceId, workspaceId),
            eq(productCategories.id, input.categoryId.trim()),
          ),
        )
        .limit(1);
      if (!cat) throw new Error('Product category not found.');
      resolvedCategoryId = cat.id;
    }

    const itemId = uid('cat');
    await tx.insert(catalogItems).values({
      id: itemId,
      workspaceId,
      sku: cleanSku,
      barcode: input.barcode?.trim() || null,
      categoryId: resolvedCategoryId,
      nameFa: input.nameFa.trim(),
      nameEn: input.nameEn.trim(),
      itemType: input.itemType,
      unitPriceCents: toCents(input.unitPriceUsd),
      costPriceCents: toCents(input.costPriceUsd ?? 0),
      trackInventory: trackInv,
      hasVariants: false,
      stockOnHand: initialStock,
      stockReserved: 0,
      reorderPoint: trackInv ? Math.max(0, Math.floor(input.reorderPoint ?? 5)) : 0,
      imageUrl: sanitizeSafeUrl(input.imageUrl) ?? null,
      projectTemplateTasks: null,
    });

    if (trackInv && initialStock > 0) {
      let targetWhId = input.warehouseId?.trim();
      if (targetWhId) {
        const [wh] = await tx
          .select({ id: warehouses.id })
          .from(warehouses)
          .where(
            and(
              eq(warehouses.workspaceId, workspaceId),
              eq(warehouses.id, targetWhId),
            ),
          )
          .limit(1);
        if (!wh) throw new Error('Warehouse not found.');
      } else {
        const whList = await tx
          .select()
          .from(warehouses)
          .where(eq(warehouses.workspaceId, workspaceId));
        targetWhId = whList.find((w) => w.isDefault)?.id ?? whList[0]?.id;
        if (!targetWhId) {
          const [wsLoc] = await tx
            .select({ countryCode: workspaces.countryCode })
            .from(workspaces)
            .where(eq(workspaces.id, workspaceId))
            .limit(1);
          const cp = getCountryProfile(wsLoc?.countryCode);
          targetWhId = uid('wh');
          await tx.insert(warehouses).values({
            id: targetWhId,
            workspaceId,
            code: 'WH-MAIN',
            nameFa: 'انبار مرکزی',
            nameEn: 'Main Warehouse',
            cityFa: cp.defaultCityFa,
            cityEn: cp.defaultCityEn,
            address: null,
            isDefault: true,
            status: 'active',
          });
        }
      }

      await tx.insert(warehouseStocks).values({
        id: uid('whs'),
        workspaceId,
        warehouseId: targetWhId,
        catalogItemId: itemId,
        variantId: null,
        variantKey: '',
        quantityOnHand: initialStock,
        quantityReserved: 0,
      });

      const existingMovs = await tx
        .select({ id: stockMovements.id })
        .from(stockMovements)
        .where(eq(stockMovements.workspaceId, workspaceId));
      await tx.insert(stockMovements).values({
        id: uid('smv'),
        workspaceId,
        number: `MOV-${new Date().getFullYear()}-${String(101 + existingMovs.length).padStart(4, '0')}`,
        movementType: 'receipt',
        catalogItemId: itemId,
        variantId: null,
        toWarehouseId: targetWhId,
        quantity: initialStock,
        referenceType: 'initial_stock',
        referenceId: itemId,
        note: `Initial stock for ${cleanSku}`,
        createdByName: actorName,
      });
    }

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'inventory',
      entityId: itemId,
      actorType: 'USER',
      actorNameFa: actorName,
      actorNameEn: actorName,
      eventName: 'catalog.item.created',
      summaryFa: `آیتم جدید «${input.nameFa.trim()}» (${cleanSku}) در کاتالوگ ثبت شد.`,
      summaryEn: `Added catalog item "${input.nameEn.trim()}" (${cleanSku}).`,
    });
  });

  return getWorkspaceState(workspaceId);
}

export async function exportWorkspaceBackupSnapshot(auth: AuthContext) {
  const [state, contractRows, milestoneRows] = await Promise.all([
    getWorkspaceState(auth.workspaceId),
    db
      .select()
      .from(contracts)
      .where(eq(contracts.workspaceId, auth.workspaceId)),
    db
      .select()
      .from(contractMilestones)
      .where(eq(contractMilestones.workspaceId, auth.workspaceId)),
  ]);

  return {
    schemaVersion: 'brandyar-backup-v1',
    exportedAt: new Date().toISOString(),
    exportedBy: {
      id: auth.userId,
      email: auth.email,
      fullName: auth.fullName,
    },
    workspace: state,
    contracts: contractRows.map((c) => ({
      ...c,
      startDate: c.startDate.toISOString(),
      endDate: c.endDate ? c.endDate.toISOString() : null,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    })),
    contractMilestones: milestoneRows.map((m) => ({
      ...m,
      dueDate: m.dueDate.toISOString(),
      createdAt: m.createdAt.toISOString(),
    })),
  };
}

