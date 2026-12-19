import crypto from 'node:crypto';
import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  activities,
  catalogItems,
  financeExpenses,
  invoices,
  journalEntries,
  journalLines,
  memberships,
  parties,
  passwordResetTokens,
  salesOrders,
  sessions,
  users,
  vendorBills,
  warehouseStocks,
  warehouses,
  workspaces,
} from '../db/schema.ts';
import { getCountryProfile } from '../lib/countries.ts';
import type { CsvImportResult } from '../types/os.ts';
import { hashPassword, hashToken, type AuthContext } from './auth.ts';
import { getAllowedOwnerUserIds, getOwnedPartyIds } from './dataScope.ts';
import { sendPasswordResetEmail } from './emailService.ts';
import { recordAuditLog } from './platformService.ts';
import { hasEffectivePermission } from './rbac.ts';

function uid(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function fromCents(cents: number): string {
  return (cents / 100).toFixed(2);
}

// ============================================================
// Zero-SMTP Password Recovery & Token Reset
// ============================================================

const RESET_TOKEN_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${'*'.repeat(Math.max(2, local.length - visible.length))}@${domain}`;
}

async function createResetTokenForUserId(
  userId: string,
  issuedByUserId: string | null,
): Promise<{ rawToken: string; expiresAt: Date }> {
  const rawToken = crypto.randomBytes(24).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

  await db.insert(passwordResetTokens).values({
    id: uid('pwr'),
    userId,
    tokenHash,
    issuedByUserId,
    expiresAt,
  });

  return { rawToken, expiresAt };
}

export async function issuePasswordResetLinkForMember(
  auth: AuthContext,
  membershipId: string,
  originUrl: string,
  ipAddress: string | null,
) {
  const [row] = await db
    .select({
      membershipId: memberships.id,
      role: memberships.role,
      userId: users.id,
      email: users.email,
      fullName: users.fullName,
    })
    .from(memberships)
    .innerJoin(users, eq(memberships.userId, users.id))
    .where(
      and(
        eq(memberships.workspaceId, auth.workspaceId),
        eq(memberships.id, membershipId),
      ),
    )
    .limit(1);

  if (!row) {
    throw new Error('Workspace member not found.');
  }
  if (row.role === 'owner' && auth.role !== 'owner') {
    throw new Error('Only a workspace owner can issue a reset link for an owner.');
  }

  const { rawToken, expiresAt } = await createResetTokenForUserId(row.userId, auth.userId);

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'auth.password_reset_link.issued',
    entityType: 'user',
    entityId: row.userId,
    afterJson: { targetEmail: row.email },
    ipAddress,
  });

  const [wsLoc] = await db
    .select({ locale: workspaces.locale })
    .from(workspaces)
    .where(eq(workspaces.id, auth.workspaceId))
    .limit(1);
  const wsLocale = wsLoc?.locale || 'en';

  const base = originUrl.replace(/\/$/, '');
  const url = `${base}/?reset=${encodeURIComponent(rawToken)}&lang=${encodeURIComponent(wsLocale)}`;
  const mailResult = await sendPasswordResetEmail({
    toEmail: row.email,
    toName: row.fullName,
    resetUrl: url,
    locale: wsLocale,
  }).catch(() => ({ delivered: false }));

  return {
    email: row.email,
    fullName: row.fullName,
    resetToken: rawToken,
    url,
    emailDelivered: mailResult.delivered,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function issuePasswordResetLinkAdmin(
  auth: AuthContext,
  targetUserId: string,
  originUrl: string,
  ipAddress: string | null,
) {
  const [targetUser] = await db
    .select({
      id: users.id,
      email: users.email,
      fullName: users.fullName,
    })
    .from(users)
    .where(eq(users.id, targetUserId))
    .limit(1);

  if (!targetUser) {
    throw new Error('User account not found.');
  }

  const { rawToken, expiresAt } = await createResetTokenForUserId(targetUser.id, auth.userId);

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'platform.password_reset_link.issued',
    entityType: 'user',
    entityId: targetUser.id,
    afterJson: { targetEmail: targetUser.email },
    ipAddress,
  });

  const base = originUrl.replace(/\/$/, '');
  const url = `${base}/?reset=${encodeURIComponent(rawToken)}`;
  const mailResult = await sendPasswordResetEmail({
    toEmail: targetUser.email,
    toName: targetUser.fullName,
    resetUrl: url,
  }).catch(() => ({ delivered: false }));

  return {
    email: targetUser.email,
    fullName: targetUser.fullName,
    resetToken: rawToken,
    url,
    emailDelivered: mailResult.delivered,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function requestPublicPasswordReset(
  email: string,
  ipAddress: string | null,
  originUrl?: string,
): Promise<{ ok: true }> {
  const normalized = email.trim().toLowerCase();
  const [target] = await db
    .select({
      id: users.id,
      email: users.email,
      fullName: users.fullName,
      status: users.status,
    })
    .from(users)
    .where(eq(users.email, normalized))
    .limit(1);

  if (target && target.status === 'active') {
    const [memWs] = await db
      .select({ locale: workspaces.locale })
      .from(memberships)
      .innerJoin(workspaces, eq(memberships.workspaceId, workspaces.id))
      .where(eq(memberships.userId, target.id))
      .limit(1);
    const targetLocale = memWs?.locale || 'en';

    const { rawToken } = await createResetTokenForUserId(target.id, null);
    const base = (originUrl || process.env.APP_URL || '').trim().replace(/\/$/, '');
    let emailDelivered = false;
    if (base) {
      const resetUrl = `${base}/?reset=${encodeURIComponent(rawToken)}&lang=${encodeURIComponent(targetLocale)}`;
      const mailResult = await sendPasswordResetEmail({
        toEmail: target.email,
        toName: target.fullName,
        resetUrl,
        locale: targetLocale,
      }).catch(() => ({ delivered: false }));
      emailDelivered = mailResult.delivered;
    }
    await recordAuditLog({
      actorUserId: target.id,
      actorEmail: target.email,
      actorName: target.email,
      action: 'auth.password_reset.requested',
      entityType: 'user',
      entityId: target.id,
      afterJson: { emailDelivered },
      ipAddress,
    });
  }

  // Always return neutral confirmation to prevent email enumeration or unauthenticated token leakage.
  return { ok: true };
}

export async function inspectPasswordResetToken(rawToken: string) {
  const tokenHash = hashToken(rawToken.trim());
  const [row] = await db
    .select({
      id: passwordResetTokens.id,
      expiresAt: passwordResetTokens.expiresAt,
      usedAt: passwordResetTokens.usedAt,
      email: users.email,
      fullName: users.fullName,
      userStatus: users.status,
    })
    .from(passwordResetTokens)
    .innerJoin(users, eq(passwordResetTokens.userId, users.id))
    .where(eq(passwordResetTokens.tokenHash, tokenHash))
    .limit(1);

  if (!row || row.usedAt || row.expiresAt.getTime() < Date.now() || row.userStatus !== 'active') {
    throw new Error('Password reset link is invalid or has expired.');
  }

  return {
    valid: true,
    emailMasked: maskEmail(row.email),
    fullName: row.fullName,
    expiresAt: row.expiresAt.toISOString(),
  };
}

export async function completePasswordReset(
  rawToken: string,
  newPassword: string,
  ipAddress: string | null,
): Promise<{ ok: true }> {
  if (newPassword.length < 8) {
    throw new Error('Password must be at least 8 characters long.');
  }

  const tokenHash = hashToken(rawToken.trim());
  const [row] = await db
    .select({
      id: passwordResetTokens.id,
      userId: passwordResetTokens.userId,
      expiresAt: passwordResetTokens.expiresAt,
      usedAt: passwordResetTokens.usedAt,
      email: users.email,
      fullName: users.fullName,
      userStatus: users.status,
    })
    .from(passwordResetTokens)
    .innerJoin(users, eq(passwordResetTokens.userId, users.id))
    .where(eq(passwordResetTokens.tokenHash, tokenHash))
    .limit(1);

  if (!row || row.usedAt || row.expiresAt.getTime() < Date.now() || row.userStatus !== 'active') {
    throw new Error('Password reset link is invalid or has expired.');
  }

  const nextHash = hashPassword(newPassword);

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ passwordHash: nextHash })
      .where(eq(users.id, row.userId));

    await tx
      .update(passwordResetTokens)
      .set({ usedAt: new Date() })
      .where(eq(passwordResetTokens.id, row.id));

    await tx.delete(sessions).where(eq(sessions.userId, row.userId));
  });

  await recordAuditLog({
    actorUserId: row.userId,
    actorEmail: row.email,
    actorName: row.fullName,
    action: 'auth.password_reset.completed',
    entityType: 'user',
    entityId: row.userId,
    ipAddress,
  });

  return { ok: true };
}

// ============================================================
// CSV Formula-Safe Export & Bounded Bulk Import
// ============================================================

export type CsvExportResource =
  | 'parties'
  | 'catalog'
  | 'orders'
  | 'invoices'
  | 'vendor_bills'
  | 'expenses'
  | 'ledger';

export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  const escaped = str.replace(/"/g, '""');
  return /[",\n\r]/.test(escaped) ? `"${escaped}"` : escaped;
}

function buildCsvDocument(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map(sanitizeCsvCell).join(',');
  const bodyLines = rows.map((row) => row.map(sanitizeCsvCell).join(','));
  return `\uFEFF${[headerLine, ...bodyLines].join('\r\n')}`;
}

export async function exportWorkspaceCsv(
  auth: AuthContext,
  resource: CsvExportResource,
): Promise<{ filename: string; csv: string }> {
  const wsId = auth.workspaceId;
  const dateStamp = new Date().toISOString().slice(0, 10);

  if (resource === 'parties') {
    if (!hasEffectivePermission(auth, 'crm:read')) {
      throw new Error('Insufficient permissions: requires crm:read.');
    }
    const allowedOwnerIds = getAllowedOwnerUserIds(auth);
    const rows = await db
      .select()
      .from(parties)
      .where(
        allowedOwnerIds !== null
          ? and(
              eq(parties.workspaceId, wsId),
              inArray(parties.ownerUserId, allowedOwnerIds),
            )
          : eq(parties.workspaceId, wsId),
      )
      .orderBy(desc(parties.createdAt));
    return {
      filename: `parties-${dateStamp}.csv`,
      csv: buildCsvDocument(
        ['Code', 'Name (FA)', 'Name (EN)', 'Contact (FA)', 'Contact (EN)', 'Email', 'Phone', 'City (FA)', 'City (EN)', 'Roles', 'Source', 'Lead Score', 'LTV (USD)'],
        rows.map((p) => [
          p.code,
          p.nameFa,
          p.nameEn,
          p.contactFa,
          p.contactEn,
          p.email,
          p.phone,
          p.cityFa,
          p.cityEn,
          p.roles.join('|'),
          p.source,
          p.leadScore,
          fromCents(p.lifetimeValueCents),
        ]),
      ),
    };
  }

  if (resource === 'catalog') {
    if (!hasEffectivePermission(auth, 'inventory:read')) {
      throw new Error('Insufficient permissions: requires inventory:read.');
    }
    const rows = await db
      .select()
      .from(catalogItems)
      .where(eq(catalogItems.workspaceId, wsId));
    return {
      filename: `catalog-${dateStamp}.csv`,
      csv: buildCsvDocument(
        ['SKU', 'Barcode', 'Name (FA)', 'Name (EN)', 'Type', 'Unit Price (USD)', 'Cost Price (USD)', 'Stock On Hand', 'Reserved', 'Reorder Point'],
        rows.map((c) => [
          c.sku,
          c.barcode ?? '',
          c.nameFa,
          c.nameEn,
          c.itemType,
          fromCents(c.unitPriceCents),
          fromCents(c.costPriceCents),
          c.stockOnHand,
          c.stockReserved,
          c.reorderPoint,
        ]),
      ),
    };
  }

  if (resource === 'orders') {
    if (!hasEffectivePermission(auth, 'sales:read')) {
      throw new Error('Insufficient permissions: requires sales:read.');
    }
    const allowedOwnerIds = getAllowedOwnerUserIds(auth);
    const ownedPartyIds =
      allowedOwnerIds !== null
        ? await getOwnedPartyIds(wsId, allowedOwnerIds)
        : [];
    const orderWhere =
      allowedOwnerIds !== null
        ? and(
            eq(salesOrders.workspaceId, wsId),
            ownedPartyIds.length > 0
              ? or(
                  inArray(salesOrders.ownerUserId, allowedOwnerIds),
                  inArray(salesOrders.partyId, ownedPartyIds),
                )
              : inArray(salesOrders.ownerUserId, allowedOwnerIds),
          )
        : eq(salesOrders.workspaceId, wsId);
    const [orderRows, partyRows] = await Promise.all([
      db.select().from(salesOrders).where(orderWhere).orderBy(desc(salesOrders.createdAt)),
      db.select({ id: parties.id, nameEn: parties.nameEn }).from(parties).where(eq(parties.workspaceId, wsId)),
    ]);
    const partyMap = new Map(partyRows.map((p) => [p.id, p.nameEn]));
    return {
      filename: `orders-${dateStamp}.csv`,
      csv: buildCsvDocument(
        ['Order Number', 'Customer', 'Status', 'Line Items', 'Subtotal (USD)', 'Tax (USD)', 'Total (USD)', 'Created At'],
        orderRows.map((o) => [
          o.number,
          partyMap.get(o.partyId) ?? o.partyId,
          o.status,
          o.lines.length,
          fromCents(o.subtotalCents),
          fromCents(o.taxCents),
          fromCents(o.totalCents),
          o.createdAt.toISOString(),
        ]),
      ),
    };
  }

  if (resource === 'invoices') {
    if (!hasEffectivePermission(auth, 'finance:read')) {
      throw new Error('Insufficient permissions: requires finance:read.');
    }
    const allowedOwnerIds = getAllowedOwnerUserIds(auth);
    const ownedPartyIds =
      allowedOwnerIds !== null
        ? await getOwnedPartyIds(wsId, allowedOwnerIds)
        : [];
    const invWhere =
      allowedOwnerIds !== null
        ? and(
            eq(invoices.workspaceId, wsId),
            ownedPartyIds.length > 0
              ? or(
                  inArray(invoices.ownerUserId, allowedOwnerIds),
                  inArray(invoices.partyId, ownedPartyIds),
                )
              : inArray(invoices.ownerUserId, allowedOwnerIds),
          )
        : eq(invoices.workspaceId, wsId);
    const [invRows, partyRows] = await Promise.all([
      db.select().from(invoices).where(invWhere).orderBy(desc(invoices.issuedAt)),
      db.select({ id: parties.id, nameEn: parties.nameEn }).from(parties).where(eq(parties.workspaceId, wsId)),
    ]);
    const partyMap = new Map(partyRows.map((p) => [p.id, p.nameEn]));
    return {
      filename: `invoices-${dateStamp}.csv`,
      csv: buildCsvDocument(
        ['Invoice Number', 'Customer', 'Status', 'Subtotal (USD)', 'Tax (USD)', 'Total (USD)', 'Paid (USD)', 'Credited (USD)', 'Issued At'],
        invRows.map((i) => [
          i.number,
          partyMap.get(i.partyId) ?? i.partyId,
          i.status,
          fromCents(i.subtotalCents),
          fromCents(i.taxCents),
          fromCents(i.totalCents),
          fromCents(i.paidCents),
          fromCents(i.creditedCents),
          i.issuedAt.toISOString(),
        ]),
      ),
    };
  }

  if (resource === 'vendor_bills') {
    if (!hasEffectivePermission(auth, 'finance:read')) {
      throw new Error('Insufficient permissions: requires finance:read.');
    }
    const [billRows, partyRows] = await Promise.all([
      db.select().from(vendorBills).where(eq(vendorBills.workspaceId, wsId)).orderBy(desc(vendorBills.issuedAt)),
      db.select({ id: parties.id, nameEn: parties.nameEn }).from(parties).where(eq(parties.workspaceId, wsId)),
    ]);
    const partyMap = new Map(partyRows.map((p) => [p.id, p.nameEn]));
    return {
      filename: `vendor-bills-${dateStamp}.csv`,
      csv: buildCsvDocument(
        ['Bill Number', 'Vendor', 'Status', 'Total (USD)', 'Paid (USD)', 'Issued At', 'Due Date'],
        billRows.map((b) => [
          b.number,
          partyMap.get(b.vendorId) ?? b.vendorId,
          b.status,
          fromCents(b.totalCents),
          fromCents(b.paidCents),
          b.issuedAt.toISOString(),
          b.dueDate ? b.dueDate.toISOString() : '',
        ]),
      ),
    };
  }

  if (resource === 'expenses') {
    if (!hasEffectivePermission(auth, 'finance:read')) {
      throw new Error('Insufficient permissions: requires finance:read.');
    }
    const expRows = await db
      .select()
      .from(financeExpenses)
      .where(eq(financeExpenses.workspaceId, wsId))
      .orderBy(desc(financeExpenses.expenseDate));
    return {
      filename: `expenses-${dateStamp}.csv`,
      csv: buildCsvDocument(
        ['Number', 'Vendor', 'Description', 'Account Code', 'Amount (USD)', 'Status', 'Expense Date'],
        expRows.map((e) => [
          e.number,
          e.vendorName,
          e.description,
          e.accountCode,
          fromCents(e.amountCents),
          e.status,
          e.expenseDate.toISOString(),
        ]),
      ),
    };
  }

  // ledger
  if (!hasEffectivePermission(auth, 'finance:read')) {
    throw new Error('Insufficient permissions: requires finance:read.');
  }
  const [entries, lines] = await Promise.all([
    db.select().from(journalEntries).where(eq(journalEntries.workspaceId, wsId)).orderBy(desc(journalEntries.createdAt)),
    db.select().from(journalLines).where(eq(journalLines.workspaceId, wsId)),
  ]);
  const entryMap = new Map(entries.map((e) => [e.id, e]));
  return {
    filename: `ledger-${dateStamp}.csv`,
    csv: buildCsvDocument(
      ['Reference', 'Entry Description', 'Account Code', 'Account Name', 'Debit (USD)', 'Credit (USD)', 'Date'],
      lines.map((ln) => {
        const entry = entryMap.get(ln.entryId);
        return [
          entry?.reference ?? '',
          entry?.descriptionEn ?? '',
          ln.accountCode,
          ln.accountNameEn,
          fromCents(ln.debitCents),
          fromCents(ln.creditCents),
          entry ? entry.createdAt.toISOString() : '',
        ];
      }),
    ),
  };
}

export function parseCsvRows(rawCsv: string): string[][] {
  const cleaned = rawCsv.replace(/^\uFEFF/, '');
  if (cleaned.length > 1_000_000) {
    throw new Error('CSV payload exceeds 1 MB maximum size.');
  }

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && cleaned[i + 1] === '\n') i++;
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
      if (rows.length > 2001) {
        throw new Error('CSV import is limited to 2,000 rows per upload.');
      }
    } else {
      currentField += ch;
    }
  }
  currentRow.push(currentField.trim());
  if (currentRow.some((cell) => cell.length > 0)) {
    rows.push(currentRow);
  }
  return rows;
}

export async function importWorkspaceCsv(
  auth: AuthContext,
  resource: 'parties' | 'catalog',
  csvText: string,
  ipAddress: string | null,
): Promise<CsvImportResult> {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    throw new Error('CSV must include a header row and at least one data row.');
  }

  const headers = rows[0].map((h) => h.toLowerCase().replace(/[^a-z0-9_]/g, ''));
  const colIndex = (aliases: string[]) =>
    headers.findIndex((h) => aliases.includes(h));

  let importedCount = 0;
  let skippedCount = 0;
  const errors: Array<{ row: number; message: string }> = [];

  if (resource === 'parties') {
    const existing = await db
      .select({ email: parties.email, phone: parties.phone })
      .from(parties)
      .where(eq(parties.workspaceId, auth.workspaceId));
    const existingEmails = new Set(existing.map((p) => p.email.toLowerCase()));
    let nextNum = 101 + existing.length;

    const iName = colIndex(['name', 'nameen', 'company', 'fullname']);
    const iNameFa = colIndex(['namefa', 'persianname']);
    const iContact = colIndex(['contact', 'contacten', 'contactfa', 'contactname']);
    const iEmail = colIndex(['email', 'mail']);
    const iPhone = colIndex(['phone', 'mobile', 'tel']);
    const iCity = colIndex(['city', 'cityen', 'cityfa']);
    const iRoles = colIndex(['role', 'roles']);

    if (iName === -1 && iNameFa === -1) {
      throw new Error('CSV header must contain a "name" column.');
    }

    const [wsRow] = await db
      .select({ countryCode: workspaces.countryCode })
      .from(workspaces)
      .where(eq(workspaces.id, auth.workspaceId))
      .limit(1);
    const cp = getCountryProfile(wsRow?.countryCode);

    for (let r = 1; r < rows.length; r++) {
      const cells = rows[r];
      const nameEn = (iName >= 0 ? cells[iName] : cells[iNameFa])?.trim() || '';
      const nameFa = (iNameFa >= 0 ? cells[iNameFa] : nameEn)?.trim() || nameEn;
      const email = (iEmail >= 0 ? cells[iEmail] : '')?.trim().toLowerCase();
      const phone = (iPhone >= 0 ? cells[iPhone] : '')?.trim() || '—';
      const contact = (iContact >= 0 ? cells[iContact] : nameEn)?.trim() || nameEn;
      const rawCity = (iCity >= 0 ? cells[iCity] : '')?.trim() || '';
      const cityFa = rawCity || cp.defaultCityFa;
      const cityEn = rawCity || cp.defaultCityEn;
      const rawRoles = (iRoles >= 0 ? cells[iRoles] : 'lead')
        .split(/[|;,]/)
        .map((s) => s.trim().toLowerCase())
        .filter((s) => ['lead', 'customer', 'vendor', 'partner'].includes(s));

      if (!nameEn) {
        errors.push({ row: r + 1, message: 'Missing party name.' });
        skippedCount++;
        continue;
      }
      if (email && existingEmails.has(email)) {
        errors.push({ row: r + 1, message: `Duplicate email: ${email}` });
        skippedCount++;
        continue;
      }

      const resolvedEmail = email || `imported-${nextNum}@company.local`;
      existingEmails.add(resolvedEmail);

      await db.insert(parties).values({
        id: uid('pty'),
        workspaceId: auth.workspaceId,
        code: `PTY-${nextNum++}`,
        nameFa,
        nameEn,
        contactFa: contact,
        contactEn: contact,
        email: resolvedEmail,
        phone,
        cityFa,
        cityEn,
        roles: rawRoles.length > 0 ? rawRoles : ['lead'],
        source: 'inbound',
        leadScore: 50,
        lifetimeValueCents: 0,
        ownerUserId: auth.userId,
      });
      importedCount++;
    }
  } else {
    // catalog
    const existing = await db
      .select({ sku: catalogItems.sku })
      .from(catalogItems)
      .where(eq(catalogItems.workspaceId, auth.workspaceId));
    const existingSkus = new Set(existing.map((c) => c.sku.toUpperCase()));

    const [defaultWh] = await db
      .select({ id: warehouses.id })
      .from(warehouses)
      .where(eq(warehouses.workspaceId, auth.workspaceId))
      .limit(1);

    const iSku = colIndex(['sku', 'code', 'itemcode']);
    const iName = colIndex(['name', 'nameen', 'title']);
    const iNameFa = colIndex(['namefa', 'persianname']);
    const iType = colIndex(['type', 'itemtype']);
    const iPrice = colIndex(['price', 'unitprice', 'unitpriceusd']);
    const iCost = colIndex(['cost', 'costprice', 'costpriceusd']);
    const iStock = colIndex(['stock', 'stockonhand', 'qty', 'quantity']);
    const iReorder = colIndex(['reorder', 'reorderpoint']);

    if (iSku === -1 || (iName === -1 && iNameFa === -1)) {
      throw new Error('Catalog CSV header must include "sku" and "name" columns.');
    }

    for (let r = 1; r < rows.length; r++) {
      const cells = rows[r];
      const sku = (cells[iSku] ?? '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      const nameEn = (iName >= 0 ? cells[iName] : cells[iNameFa])?.trim() || '';
      const nameFa = (iNameFa >= 0 ? cells[iNameFa] : nameEn)?.trim() || nameEn;
      const rawType = (iType >= 0 ? cells[iType] : 'PHYSICAL_PRODUCT').trim().toUpperCase();
      const itemType = rawType === 'SERVICE' ? 'SERVICE' : 'PHYSICAL_PRODUCT';
      const priceUsd = Math.max(0, Number(iPrice >= 0 ? cells[iPrice] : 0) || 0);
      const costUsd = Math.max(0, Number(iCost >= 0 ? cells[iCost] : 0) || 0);
      const stock = itemType === 'PHYSICAL_PRODUCT' ? Math.max(0, Math.floor(Number(iStock >= 0 ? cells[iStock] : 0) || 0)) : 0;
      const reorder = itemType === 'PHYSICAL_PRODUCT' ? Math.max(0, Math.floor(Number(iReorder >= 0 ? cells[iReorder] : 3) || 0)) : 0;

      if (!sku || !nameEn) {
        errors.push({ row: r + 1, message: 'Missing SKU or name.' });
        skippedCount++;
        continue;
      }
      if (existingSkus.has(sku)) {
        errors.push({ row: r + 1, message: `Duplicate SKU: ${sku}` });
        skippedCount++;
        continue;
      }
      existingSkus.add(sku);
      const itemId = uid('cat');

      await db.insert(catalogItems).values({
        id: itemId,
        workspaceId: auth.workspaceId,
        sku,
        nameFa,
        nameEn,
        itemType,
        unitPriceCents: Math.round(priceUsd * 100),
        costPriceCents: Math.round(costUsd * 100),
        trackInventory: itemType === 'PHYSICAL_PRODUCT',
        stockOnHand: stock,
        stockReserved: 0,
        reorderPoint: reorder,
      });

      if (itemType === 'PHYSICAL_PRODUCT' && stock > 0 && defaultWh) {
        await db.insert(warehouseStocks).values({
          id: uid('whs'),
          workspaceId: auth.workspaceId,
          warehouseId: defaultWh.id,
          catalogItemId: itemId,
          variantId: null,
          variantKey: '',
          quantityOnHand: stock,
          quantityReserved: 0,
        });
      }
      importedCount++;
    }
  }

  await db.insert(activities).values({
    id: uid('act'),
    workspaceId: auth.workspaceId,
    entityType: resource === 'parties' ? 'party' : 'inventory',
    entityId: auth.workspaceId,
    actorType: 'USER',
    actorNameFa: auth.fullName,
    actorNameEn: auth.fullName,
    eventName: `csv.import.${resource}`,
    summaryFa: `ورود دسته‌ای CSV (${resource}): ${importedCount} رکورد ثبت و ${skippedCount} رکورد رد شد.`,
    summaryEn: `CSV import (${resource}): imported ${importedCount}, skipped ${skippedCount}.`,
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: `csv.import.${resource}`,
    entityType: resource,
    entityId: auth.workspaceId,
    afterJson: { importedCount, skippedCount },
    ipAddress,
  });

  return { resource, importedCount, skippedCount, errors: errors.slice(0, 25) };
}
