import fs from 'node:fs';
import { eq, getTableColumns } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { db } from '../db/index.ts';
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
  invoiceESubmissions,
  invoicePayments,
  invoices,
  journalEntries,
  journalLines,
  ledgerAccounts,
  marketingLeadForms,
  parties,
  partyNotes,
  productCategories,
  productVariants,
  projects,
  projectSubtasks,
  projectTasks,
  purchaseOrders,
  recurringInvoices,
  salesOrders,
  stockMovements,
  taxComplianceProfiles,
  timeEntries,
  treasuryAccounts,
  treasuryChecks,
  treasuryTransactions,
  users,
  vendorBillPayments,
  vendorBills,
  warehouses,
  warehouseStocks,
  workspaceModules,
  workspaces,
  workspaceTasks,
  workspaceUiConfig,
} from '../db/schema.ts';
import type { AuthContext } from './auth.ts';
import {
  getDesktopCloudServerUrl,
  getPendingCloudMigrationPath,
  validateCloudServerUrl,
} from './edition.ts';
import { recordAuditLog } from './platformService.ts';
import { getWorkspaceState } from './workspaceService.ts';

export const MIGRATION_BUNDLE_VERSION = 'brandyar-cloud-migration-v1';

interface TableSpec {
  key: string;
  table: PgTable;
  hasWorkspaceId: boolean;
  remapUserIdFields?: string[];
}

// Ordered strictly in foreign-key dependency order (parents before children).
// Deletions happen in exact reverse order inside a single transaction.
const WORKSPACE_TABLE_SPECS: TableSpec[] = [
  { key: 'workspaceModules', table: workspaceModules, hasWorkspaceId: true },
  { key: 'workspaceUiConfig', table: workspaceUiConfig, hasWorkspaceId: true },
  { key: 'productCategories', table: productCategories, hasWorkspaceId: true },
  { key: 'catalogItems', table: catalogItems, hasWorkspaceId: true },
  { key: 'productVariants', table: productVariants, hasWorkspaceId: true },
  { key: 'warehouses', table: warehouses, hasWorkspaceId: true },
  { key: 'warehouseStocks', table: warehouseStocks, hasWorkspaceId: true },
  {
    key: 'parties',
    table: parties,
    hasWorkspaceId: true,
    remapUserIdFields: ['ownerUserId'],
  },
  {
    key: 'crmDeals',
    table: crmDeals,
    hasWorkspaceId: true,
    remapUserIdFields: ['ownerUserId'],
  },
  { key: 'partyNotes', table: partyNotes, hasWorkspaceId: true },
  {
    key: 'salesOrders',
    table: salesOrders,
    hasWorkspaceId: true,
    remapUserIdFields: ['ownerUserId'],
  },
  { key: 'projects', table: projects, hasWorkspaceId: true },
  { key: 'projectTasks', table: projectTasks, hasWorkspaceId: true },
  { key: 'projectSubtasks', table: projectSubtasks, hasWorkspaceId: true },
  { key: 'ledgerAccounts', table: ledgerAccounts, hasWorkspaceId: true },
  {
    key: 'financeQuotes',
    table: financeQuotes,
    hasWorkspaceId: true,
    remapUserIdFields: ['ownerUserId'],
  },
  {
    key: 'invoices',
    table: invoices,
    hasWorkspaceId: true,
    remapUserIdFields: ['ownerUserId'],
  },
  { key: 'creditNotes', table: creditNotes, hasWorkspaceId: true },
  { key: 'recurringInvoices', table: recurringInvoices, hasWorkspaceId: true },
  { key: 'invoicePayments', table: invoicePayments, hasWorkspaceId: true },
  { key: 'financeExpenses', table: financeExpenses, hasWorkspaceId: true },
  {
    key: 'timeEntries',
    table: timeEntries,
    hasWorkspaceId: true,
    remapUserIdFields: ['userId'],
  },
  { key: 'purchaseOrders', table: purchaseOrders, hasWorkspaceId: true },
  { key: 'vendorBills', table: vendorBills, hasWorkspaceId: true },
  { key: 'vendorBillPayments', table: vendorBillPayments, hasWorkspaceId: true },
  { key: 'stockMovements', table: stockMovements, hasWorkspaceId: true },
  { key: 'journalEntries', table: journalEntries, hasWorkspaceId: true },
  { key: 'journalLines', table: journalLines, hasWorkspaceId: true },
  { key: 'hrDepartments', table: hrDepartments, hasWorkspaceId: true },
  { key: 'hrCustomRoles', table: hrCustomRoles, hasWorkspaceId: true },
  { key: 'hrCompensationPlans', table: hrCompensationPlans, hasWorkspaceId: true },
  { key: 'employees', table: employees, hasWorkspaceId: true },
  { key: 'hrLeaveRequests', table: hrLeaveRequests, hasWorkspaceId: true },
  { key: 'hrSalaryAdvances', table: hrSalaryAdvances, hasWorkspaceId: true },
  { key: 'hrPayslips', table: hrPayslips, hasWorkspaceId: true },
  { key: 'campaigns', table: campaigns, hasWorkspaceId: true },
  { key: 'marketingLeadForms', table: marketingLeadForms, hasWorkspaceId: true },
  { key: 'automations', table: automations, hasWorkspaceId: true },
  { key: 'contracts', table: contracts, hasWorkspaceId: true },
  { key: 'contractMilestones', table: contractMilestones, hasWorkspaceId: true },
  { key: 'treasuryAccounts', table: treasuryAccounts, hasWorkspaceId: true },
  { key: 'treasuryChecks', table: treasuryChecks, hasWorkspaceId: true },
  { key: 'treasuryTransactions', table: treasuryTransactions, hasWorkspaceId: true },
  { key: 'taxComplianceProfiles', table: taxComplianceProfiles, hasWorkspaceId: true },
  { key: 'invoiceESubmissions', table: invoiceESubmissions, hasWorkspaceId: true },
  {
    key: 'workspaceTasks',
    table: workspaceTasks,
    hasWorkspaceId: true,
    remapUserIdFields: ['assigneeUserId', 'createdByUserId'],
  },
  { key: 'activities', table: activities, hasWorkspaceId: true },
];

export interface CloudMigrationBundle {
  schemaVersion: typeof MIGRATION_BUNDLE_VERSION;
  exportedAt: string;
  exportedBy: {
    email: string;
    fullName: string;
  };
  workspaceMeta: {
    id: string;
    nameFa: string;
    nameEn: string;
    locale: string;
    calendar: string;
    currency: string;
    countryPack: string;
    fiscalYearStartFa: string;
    fiscalYearStartEn: string;
  };
  counts: Record<string, number>;
  tables: Record<string, Record<string, unknown>[]>;
}

export async function exportCloudMigrationBundle(
  auth: AuthContext,
): Promise<CloudMigrationBundle> {
  const [ws] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, auth.workspaceId))
    .limit(1);
  if (!ws) {
    throw new Error('Active workspace not found.');
  }

  const tables: Record<string, Record<string, unknown>[]> = {};
  const counts: Record<string, number> = {};

  for (const spec of WORKSPACE_TABLE_SPECS) {
    const cols = getTableColumns(spec.table) as Record<string, unknown>;
    const wsCol = cols.workspaceId;
    if (!wsCol) continue;
    const rows = (await db
      .select()
      .from(spec.table)
      .where(eq(wsCol as Parameters<typeof eq>[0], auth.workspaceId))) as Record<
      string,
      unknown
    >[];
    tables[spec.key] = rows;
    counts[spec.key] = rows.length;
  }

  return {
    schemaVersion: MIGRATION_BUNDLE_VERSION,
    exportedAt: new Date().toISOString(),
    exportedBy: {
      email: auth.email.toLowerCase(),
      fullName: auth.fullName,
    },
    workspaceMeta: {
      id: ws.id,
      nameFa: ws.nameFa,
      nameEn: ws.nameEn,
      locale: ws.locale,
      calendar: ws.calendar,
      currency: ws.currency,
      countryPack: ws.countryPack,
      fiscalYearStartFa: ws.fiscalYearStartFa,
      fiscalYearStartEn: ws.fiscalYearStartEn,
    },
    counts,
    tables,
  };
}

function sanitizeAndReviveRow(
  rawRow: Record<string, unknown>,
  spec: TableSpec,
  targetWorkspaceId: string,
  targetUserId: string,
  existingUserIds: Set<string>,
): Record<string, unknown> {
  const cols = getTableColumns(spec.table) as Record<
    string,
    { columnType?: string; dataType?: string }
  >;
  const clean: Record<string, unknown> = {};

  for (const [colKey, colDef] of Object.entries(cols)) {
    if (colKey === 'workspaceId') {
      clean[colKey] = targetWorkspaceId;
      continue;
    }
    if (spec.remapUserIdFields?.includes(colKey)) {
      const rawUserId = typeof rawRow[colKey] === 'string' ? rawRow[colKey].trim() : '';
      if (!rawUserId) {
        clean[colKey] = null;
      } else if (existingUserIds.has(rawUserId)) {
        clean[colKey] = rawUserId;
      } else {
        clean[colKey] = targetUserId;
      }
      continue;
    }
    if (!(colKey in rawRow)) continue;
    const val = rawRow[colKey];
    if (val === undefined) continue;
    if (
      val !== null &&
      typeof val === 'string' &&
      (colDef?.dataType === 'date' ||
        colDef?.columnType === 'PgTimestamp' ||
        colDef?.columnType === 'PgTimestampString')
    ) {
      const parsed = new Date(val);
      clean[colKey] = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
    } else {
      clean[colKey] = val;
    }
  }

  return clean;
}

export interface ImportMigrationBundleOptions {
  allowDifferentEmail?: boolean;
  auditAction?: string;
}

export async function importCloudMigrationBundle(
  auth: AuthContext,
  bundle: unknown,
  ipAddress: string | null,
  options?: ImportMigrationBundleOptions,
): Promise<{
  importedRecords: number;
  importedTables: number;
  exportedAt: string;
  state: Awaited<ReturnType<typeof getWorkspaceState>>;
}> {
  if (!bundle || typeof bundle !== 'object') {
    throw new Error('Invalid cloud migration bundle payload.');
  }
  const typed = bundle as Partial<CloudMigrationBundle>;
  if (typed.schemaVersion !== MIGRATION_BUNDLE_VERSION || !typed.tables) {
    throw new Error('Unsupported or corrupted migration bundle format.');
  }

  if (
    !options?.allowDifferentEmail &&
    typed.exportedBy?.email &&
    typed.exportedBy.email.toLowerCase() !== auth.email.toLowerCase() &&
    !auth.isPlatformAdmin
  ) {
    throw new Error(
      'This migration bundle belongs to a different account email.',
    );
  }

  let importedRecords = 0;
  let importedTables = 0;

  await db.transaction(async (tx) => {
    // 1. Update workspace metadata cleanly
    if (typed.workspaceMeta) {
      const m = typed.workspaceMeta;
      await tx
        .update(workspaces)
        .set({
          nameFa: typeof m.nameFa === 'string' && m.nameFa.trim() ? m.nameFa.trim() : undefined,
          nameEn: typeof m.nameEn === 'string' && m.nameEn.trim() ? m.nameEn.trim() : undefined,
          locale: typeof m.locale === 'string' && m.locale.trim() ? m.locale.trim() : undefined,
          calendar: m.calendar === 'jalali' || m.calendar === 'gregorian' ? m.calendar : undefined,
          currency:
            m.currency === 'IRT' || m.currency === 'USD' || m.currency === 'EUR'
              ? m.currency
              : undefined,
          countryPack:
            m.countryPack === 'pack-ir-essentials' ||
            m.countryPack === 'pack-global-standard'
              ? m.countryPack
              : undefined,
          fiscalYearStartFa:
            typeof m.fiscalYearStartFa === 'string' ? m.fiscalYearStartFa : undefined,
          fiscalYearStartEn:
            typeof m.fiscalYearStartEn === 'string' ? m.fiscalYearStartEn : undefined,
        })
        .where(eq(workspaces.id, auth.workspaceId));
    }

    // 2. Clear existing workspace rows in reverse FK order
    for (let i = WORKSPACE_TABLE_SPECS.length - 1; i >= 0; i--) {
      const spec = WORKSPACE_TABLE_SPECS[i];
      const cols = getTableColumns(spec.table) as Record<string, unknown>;
      const wsCol = cols.workspaceId;
      if (!wsCol) continue;
      await tx
        .delete(spec.table)
        .where(eq(wsCol as Parameters<typeof eq>[0], auth.workspaceId));
    }

    const localUsers = await tx.select({ id: users.id }).from(users);
    const existingUserIds = new Set(localUsers.map((u) => u.id));

    // 3. Insert Cloud rows in forward FK order
    for (const spec of WORKSPACE_TABLE_SPECS) {
      const rawList = typed.tables?.[spec.key];
      if (!Array.isArray(rawList) || rawList.length === 0) continue;

      const sanitizedRows = rawList
        .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
        .map((r) =>
          sanitizeAndReviveRow(
            r,
            spec,
            auth.workspaceId,
            auth.userId,
            existingUserIds,
          ),
        );

      if (sanitizedRows.length === 0) continue;

      // Batch in chunks of 100 to stay well within parameter limits on PostgreSQL & PGlite
      for (let offset = 0; offset < sanitizedRows.length; offset += 100) {
        const chunk = sanitizedRows.slice(offset, offset + 100);
        await tx
          .insert(spec.table)
          .values(chunk as never[])
          .onConflictDoNothing();
      }
      importedRecords += sanitizedRows.length;
      importedTables += 1;
    }
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: options?.auditAction || 'desktop.cloud_migration.imported',
    entityType: 'workspace',
    entityId: auth.workspaceId,
    afterJson: {
      importedRecords,
      importedTables,
      exportedAt: typed.exportedAt,
    },
    ipAddress,
  });

  const state = await getWorkspaceState(auth.workspaceId);
  return {
    importedRecords,
    importedTables,
    exportedAt: typed.exportedAt || new Date().toISOString(),
    state,
  };
}

export function inspectPendingCloudMigration(): {
  hasPending: boolean;
  exportedAt?: string;
  exportedByEmail?: string;
  workspaceNameFa?: string;
  workspaceNameEn?: string;
  totalRecords?: number;
} {
  const filePath = getPendingCloudMigrationPath();
  if (!fs.existsSync(filePath)) {
    return { hasPending: false };
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<CloudMigrationBundle>;
    if (parsed.schemaVersion !== MIGRATION_BUNDLE_VERSION) {
      return { hasPending: false };
    }
    const totalRecords = Object.values(parsed.counts || {}).reduce(
      (sum, n) => sum + (Number(n) || 0),
      0,
    );
    return {
      hasPending: true,
      exportedAt: parsed.exportedAt,
      exportedByEmail: parsed.exportedBy?.email,
      workspaceNameFa: parsed.workspaceMeta?.nameFa,
      workspaceNameEn: parsed.workspaceMeta?.nameEn,
      totalRecords,
    };
  } catch {
    return { hasPending: false };
  }
}

export async function applyPendingCloudMigration(
  auth: AuthContext,
  ipAddress: string | null,
) {
  const filePath = getPendingCloudMigrationPath();
  if (!fs.existsSync(filePath)) {
    throw new Error('No pending cloud migration file found on this device.');
  }
  const raw = fs.readFileSync(filePath, 'utf-8');
  const parsed = JSON.parse(raw) as unknown;
  const result = await importCloudMigrationBundle(auth, parsed, ipAddress);
  try {
    fs.unlinkSync(filePath);
  } catch {
    // ignore cleanup error
  }
  return result;
}

export function discardPendingCloudMigration(): void {
  const filePath = getPendingCloudMigrationPath();
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // ignore
  }
}

export async function pullCloudDataDirectlyToLocal(
  auth: AuthContext,
  password: string,
  cloudServerUrlOverride: string | undefined,
  ipAddress: string | null,
) {
  const cloudUrl = cloudServerUrlOverride
    ? validateCloudServerUrl(cloudServerUrlOverride)
    : validateCloudServerUrl(getDesktopCloudServerUrl());

  // 1. Authenticate transiently against the central Cloud server
  const loginRes = await fetch(`${cloudUrl}/api/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      email: auth.email,
      password,
    }),
    signal: AbortSignal.timeout(12_000),
  });

  const loginData = (await loginRes.json().catch(() => ({}))) as {
    token?: string;
    error?: string;
  };
  if (!loginRes.ok || !loginData.token) {
    throw new Error(
      loginData.error ||
        'Could not authenticate with the central Brandyar Cloud server.',
    );
  }

  const remoteToken = loginData.token;
  try {
    // 2. Download workspace migration bundle from Cloud
    const bundleRes = await fetch(
      `${cloudUrl}/api/workspace/desktop/migration-bundle`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${remoteToken}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(25_000),
      },
    );
    const bundleJson = (await bundleRes.json().catch(() => null)) as
      | CloudMigrationBundle
      | { error?: string }
      | null;
    if (!bundleRes.ok || !bundleJson || !('schemaVersion' in bundleJson)) {
      throw new Error(
        (bundleJson && 'error' in bundleJson && bundleJson.error) ||
          'Failed to export cloud workspace data.',
      );
    }

    // 3. Import into local PGlite workspace transactionally
    return await importCloudMigrationBundle(auth, bundleJson, ipAddress);
  } finally {
    // Always revoke transient remote session token
    void fetch(`${cloudUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${remoteToken}` },
      signal: AbortSignal.timeout(4_000),
    }).catch(() => {});
  }
}
