import crypto from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  catalogItems,
  invoiceESubmissions,
  invoicePayments,
  invoices,
  journalEntries,
  journalLines,
  parties,
  salesOrders,
  taxComplianceProfiles,
  treasuryAccounts,
  treasuryChecks,
  treasuryTransactions,
  workspaces,
} from '../db/schema.ts';
import type { CurrencyCode } from '../types/os.ts';
import type { AuthContext } from './auth.ts';
import {
  assertInvoiceAccess,
  assertPartyAccess,
  getAllowedOwnerUserIds,
  getOwnedPartyIds,
} from './dataScope.ts';
import {
  getWorkspaceFxRates,
  isSupportedCurrency,
  microsToRate,
  rateToMicros,
} from './fxService.ts';
import { recordAuditLog } from './platformService.ts';

export type TreasuryAccountKind = 'bank' | 'cash' | 'pos' | 'petty_cash';
export type TreasuryTxDirection = 'inflow' | 'outflow' | 'transfer';
export type CheckDirection = 'receivable' | 'payable';
export type CheckStatus =
  | 'registered'
  | 'in_bank'
  | 'cleared'
  | 'bounced'
  | 'endorsed'
  | 'cancelled';
export type EInvoiceStandard = 'ir_moadian' | 'global_ubl';
export type EInvoiceStatus =
  | 'draft'
  | 'ready'
  | 'submitted'
  | 'accepted'
  | 'rejected';

function uid(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function toCents(usd: number): number {
  if (!Number.isFinite(usd)) return 0;
  return Math.max(0, Math.round(usd * 100));
}

function fromCents(cents: number): number {
  return Number((cents / 100).toFixed(2));
}

// --- Official Verhoeff Check-Digit Algorithm for Iran Moadian 22-char TaxID ---
const VERHOEFF_D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];

const VERHOEFF_P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

const VERHOEFF_INV = [0, 4, 3, 2, 1, 5, 6, 7, 8, 9];

function computeVerhoeffDigit(numericString: string): string {
  let c = 0;
  const digits = numericString.replace(/\D/g, '').split('').reverse();
  for (let i = 0; i < digits.length; i++) {
    c = VERHOEFF_D[c][VERHOEFF_P[(i + 1) % 8][Number(digits[i])]];
  }
  return String(VERHOEFF_INV[c]);
}

function generateMoadianTaxId(
  memoryId: string,
  issuedAt: Date,
  invoiceSeed: string,
): string {
  const cleanMem = (memoryId || 'A11111')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .padEnd(6, '0')
    .slice(0, 6);
  const daysSinceEpoch = Math.floor(issuedAt.getTime() / (1000 * 60 * 60 * 24));
  const hexDays = daysSinceEpoch.toString(16).toUpperCase().padStart(5, '0').slice(-5);
  const hashNum = parseInt(
    crypto.createHash('sha256').update(invoiceSeed).digest('hex').slice(0, 12),
    16,
  );
  const hexSerial = (hashNum % 0xffffffffff)
    .toString(16)
    .toUpperCase()
    .padStart(10, '0')
    .slice(-10);

  // Convert memoryId chars to ASCII decimal for Verhoeff check digit per Iran Tax Admin spec
  const memDecimal = cleanMem
    .split('')
    .map((ch) => (/[0-9]/.test(ch) ? ch : String(ch.charCodeAt(0))))
    .join('');
  const decimalPayload = `${memDecimal}${String(daysSinceEpoch).padStart(6, '0')}${String(hashNum % 1000000000000).padStart(12, '0')}`;
  const checkDigit = computeVerhoeffDigit(decimalPayload);
  return `${cleanMem}${hexDays}${hexSerial}${checkDigit}`;
}

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function ensureDefaultTreasuryAccounts(workspaceId: string) {
  const existing = await db
    .select()
    .from(treasuryAccounts)
    .where(eq(treasuryAccounts.workspaceId, workspaceId));
  if (existing.length > 0) return existing;

  const [ws] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  const isFa = ws?.locale === 'fa' || ws?.countryPack === 'pack-ir-essentials';
  const currency = ws?.currency || (isFa ? 'IRT' : 'USD');

  const defaults = [
    {
      id: uid('tracc'),
      workspaceId,
      name: isFa ? 'حساب بانکی اصلی' : 'Primary Operating Bank',
      kind: 'bank',
      bankName: isFa ? 'بانک ملت' : 'Operating Bank',
      accountNumber: isFa ? '1400-8820-104' : '4401-8892-01',
      iban: isFa ? 'IR820120000000001400882010' : '',
      cardNumber: null,
      ledgerAccountCode: '1000',
      openingBalanceCents: 0,
      currentBalanceCents: 0,
      currency,
      isDefault: true,
      status: 'active',
      notes: isFa
        ? 'حساب بانکی پیش‌فرض برای واریزی‌ها، تسویه فاکتور و پاس کردن چک‌ها'
        : 'Default operating bank account for settlements and checks',
    },
    {
      id: uid('tracc'),
      workspaceId,
      name: isFa ? 'صندوق نقدی مرکزی' : 'Main Cash Box',
      kind: 'cash',
      bankName: null,
      accountNumber: null,
      iban: null,
      cardNumber: null,
      ledgerAccountCode: '1000',
      openingBalanceCents: 0,
      currentBalanceCents: 0,
      currency,
      isDefault: false,
      status: 'active',
      notes: isFa
        ? 'صندوق نقدی و تنخواه روزانه دفتر'
        : 'Central cash register and daily petty cash',
    },
  ];

  await db.insert(treasuryAccounts).values(defaults);
  return db
    .select()
    .from(treasuryAccounts)
    .where(eq(treasuryAccounts.workspaceId, workspaceId));
}

export async function getTreasuryOverview(
  workspaceId: string,
  auth?: AuthContext,
) {
  const accounts = await ensureDefaultTreasuryAccounts(workspaceId);
  const [fxSnap, rawTxRows, rawCheckRows, partyRows, invRows] = await Promise.all([
    getWorkspaceFxRates(workspaceId),
    db
      .select()
      .from(treasuryTransactions)
      .where(eq(treasuryTransactions.workspaceId, workspaceId))
      .orderBy(desc(treasuryTransactions.txDate))
      .limit(200),
    db
      .select()
      .from(treasuryChecks)
      .where(eq(treasuryChecks.workspaceId, workspaceId))
      .orderBy(treasuryChecks.dueDate)
      .limit(200),
    db
      .select({ id: parties.id, nameFa: parties.nameFa, nameEn: parties.nameEn })
      .from(parties)
      .where(eq(parties.workspaceId, workspaceId)),
    db
      .select({
        id: invoices.id,
        number: invoices.number,
        partyId: invoices.partyId,
        ownerUserId: invoices.ownerUserId,
        totalCents: invoices.totalCents,
        paidCents: invoices.paidCents,
        status: invoices.status,
      })
      .from(invoices)
      .where(eq(invoices.workspaceId, workspaceId)),
  ]);

  const allowedOwnerIds = auth ? getAllowedOwnerUserIds(auth) : null;
  let txRows = rawTxRows;
  let checkRows = rawCheckRows;
  if (allowedOwnerIds !== null) {
    const ownedPartyIdSet = new Set(
      await getOwnedPartyIds(workspaceId, allowedOwnerIds),
    );
    const visibleInvoiceIdSet = new Set(
      invRows
        .filter(
          (i) =>
            (i.ownerUserId && allowedOwnerIds.includes(i.ownerUserId)) ||
            ownedPartyIdSet.has(i.partyId),
        )
        .map((i) => i.id),
    );
    txRows = rawTxRows.filter((t) => {
      if (!t.partyId && !t.invoiceId) return true;
      if (t.invoiceId && !visibleInvoiceIdSet.has(t.invoiceId)) return false;
      if (t.partyId && !ownedPartyIdSet.has(t.partyId)) return false;
      return true;
    });
    checkRows = rawCheckRows.filter((c) => {
      if (!c.partyId && !c.invoiceId) return true;
      if (c.invoiceId && !visibleInvoiceIdSet.has(c.invoiceId)) return false;
      if (c.partyId && !ownedPartyIdSet.has(c.partyId)) return false;
      return true;
    });
  }

  const partyMap = new Map(
    partyRows.map((p) => [p.id, p.nameFa || p.nameEn || '']),
  );
  const accountMap = new Map(accounts.map((a) => [a.id, a.name]));
  const invMap = new Map(invRows.map((i) => [i.id, i.number]));

  const toNativeBalance = (usdCents: number, currency: string): number => {
    const cur: CurrencyCode = isSupportedCurrency(currency) ? currency : 'USD';
    const rate = fxSnap.rates[cur] ?? 1;
    const raw = fromCents(usdCents) * rate;
    return cur === 'IRT' ? Math.round(raw) : Number(raw.toFixed(2));
  };

  const activeAccounts = accounts.filter((a) => a.status === 'active');
  const totalLiquidityCents = activeAccounts.reduce(
    (sum, a) => sum + a.currentBalanceCents,
    0,
  );
  const breakdownMap = new Map<
    string,
    { currency: string; accountCount: number; totalUsd: number; nativeBalance: number }
  >();
  for (const a of activeAccounts) {
    const cur = (a.currency || 'USD').toUpperCase();
    const entry = breakdownMap.get(cur) ?? {
      currency: cur,
      accountCount: 0,
      totalUsd: 0,
      nativeBalance: 0,
    };
    entry.accountCount += 1;
    entry.totalUsd = Number((entry.totalUsd + fromCents(a.currentBalanceCents)).toFixed(2));
    entry.nativeBalance = Number(
      (entry.nativeBalance + toNativeBalance(a.currentBalanceCents, cur)).toFixed(
        cur === 'IRT' ? 0 : 2,
      ),
    );
    breakdownMap.set(cur, entry);
  }

  const unreconciledCount = txRows.filter((t) => !t.reconciled).length;
  const totalInflowCents = txRows
    .filter((t) => t.direction === 'inflow')
    .reduce((sum, t) => sum + t.amountCents, 0);
  const totalOutflowCents = txRows
    .filter((t) => t.direction === 'outflow')
    .reduce((sum, t) => sum + t.amountCents, 0);

  const now = Date.now();
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  let receivablePendingCents = 0;
  let payablePendingCents = 0;
  let dueSoonCount = 0;
  let overdueCount = 0;
  let bouncedCount = 0;

  for (const ch of checkRows) {
    const isPending = ch.status === 'registered' || ch.status === 'in_bank';
    if (isPending) {
      if (ch.direction === 'receivable') receivablePendingCents += ch.amountCents;
      if (ch.direction === 'payable') payablePendingCents += ch.amountCents;
      const dueMs = ch.dueDate.getTime();
      if (dueMs < now) {
        overdueCount += 1;
      } else if (dueMs - now <= sevenDaysMs) {
        dueSoonCount += 1;
      }
    }
    if (ch.status === 'bounced') {
      bouncedCount += 1;
    }
  }

  return {
    summary: {
      totalLiquidityUsd: fromCents(totalLiquidityCents),
      activeAccountsCount: activeAccounts.length,
      unreconciledCount,
      totalInflowUsd: fromCents(totalInflowCents),
      totalOutflowUsd: fromCents(totalOutflowCents),
      receivablePendingUsd: fromCents(receivablePendingCents),
      payablePendingUsd: fromCents(payablePendingCents),
      dueSoonCount,
      overdueCount,
      bouncedCount,
      currencyBreakdown: Array.from(breakdownMap.values()),
    },
    accounts: accounts.map((a) => ({
      id: a.id,
      name: a.name,
      kind: a.kind as TreasuryAccountKind,
      bankName: a.bankName || '',
      accountNumber: a.accountNumber || '',
      iban: a.iban || '',
      cardNumber: a.cardNumber || '',
      ledgerAccountCode: a.ledgerAccountCode,
      openingBalanceUsd: fromCents(a.openingBalanceCents),
      currentBalanceUsd: fromCents(a.currentBalanceCents),
      nativeBalance: toNativeBalance(a.currentBalanceCents, a.currency),
      currency: a.currency,
      isDefault: a.isDefault,
      status: a.status as 'active' | 'archived',
      notes: a.notes || '',
      createdAt: a.createdAt.toISOString(),
    })),
    transactions: txRows.map((t) => ({
      id: t.id,
      treasuryAccountId: t.treasuryAccountId,
      treasuryAccountName: accountMap.get(t.treasuryAccountId) || '',
      counterpartAccountId: t.counterpartAccountId,
      counterpartAccountName: t.counterpartAccountId
        ? accountMap.get(t.counterpartAccountId) || ''
        : null,
      direction: t.direction as TreasuryTxDirection,
      amountUsd: fromCents(t.amountCents),
      sourceCurrency: t.sourceCurrency ?? null,
      targetCurrency: t.targetCurrency ?? null,
      fxRate: t.fxRateMicros ? microsToRate(t.fxRateMicros) : null,
      targetAmountUsd:
        t.targetAmountCents !== null && t.targetAmountCents !== undefined
          ? fromCents(t.targetAmountCents)
          : null,
      reference: t.reference,
      description: t.description,
      partyId: t.partyId,
      partyName: t.partyId ? partyMap.get(t.partyId) || null : null,
      invoiceId: t.invoiceId,
      invoiceNumber: t.invoiceId ? invMap.get(t.invoiceId) || null : null,
      checkId: t.checkId,
      reconciled: t.reconciled,
      reconciledAt: t.reconciledAt ? t.reconciledAt.toISOString() : null,
      txDate: t.txDate.toISOString(),
      createdByName: t.createdByName,
    })),
    checks: checkRows.map((c) => {
      const isPending = c.status === 'registered' || c.status === 'in_bank';
      const daysUntilDue = Math.ceil(
        (c.dueDate.getTime() - now) / (1000 * 60 * 60 * 24),
      );
      return {
        id: c.id,
        direction: c.direction as CheckDirection,
        checkNumber: c.checkNumber,
        sayadId: c.sayadId || '',
        bankName: c.bankName,
        branchName: c.branchName || '',
        issuerName: c.issuerName,
        partyId: c.partyId,
        partyName: c.partyId ? partyMap.get(c.partyId) || null : null,
        invoiceId: c.invoiceId,
        invoiceNumber: c.invoiceId ? invMap.get(c.invoiceId) || null : null,
        treasuryAccountId: c.treasuryAccountId,
        treasuryAccountName: c.treasuryAccountId
          ? accountMap.get(c.treasuryAccountId) || null
          : null,
        amountUsd: fromCents(c.amountCents),
        issueDate: c.issueDate.toISOString(),
        dueDate: c.dueDate.toISOString(),
        daysUntilDue,
        isOverdue: isPending && daysUntilDue < 0,
        isDueSoon: isPending && daysUntilDue >= 0 && daysUntilDue <= 7,
        status: c.status as CheckStatus,
        clearedAt: c.clearedAt ? c.clearedAt.toISOString() : null,
        notes: c.notes || '',
        createdByName: c.createdByName,
      };
    }),
  };
}

export async function createTreasuryAccountRecord(
  auth: AuthContext,
  input: {
    name: string;
    kind: TreasuryAccountKind;
    bankName?: string;
    accountNumber?: string;
    iban?: string;
    cardNumber?: string;
    openingBalanceUsd?: number;
    currency?: string;
    notes?: string;
  },
  ipAddress: string | null,
) {
  const id = uid('tracc');
  const openingCents = toCents(input.openingBalanceUsd ?? 0);

  await db.insert(treasuryAccounts).values({
    id,
    workspaceId: auth.workspaceId,
    name: input.name.trim(),
    kind: input.kind,
    bankName: input.bankName?.trim() || null,
    accountNumber: input.accountNumber?.trim() || null,
    iban: input.iban?.trim() || null,
    cardNumber: input.cardNumber?.trim() || null,
    ledgerAccountCode: '1000',
    openingBalanceCents: openingCents,
    currentBalanceCents: openingCents,
    currency: input.currency?.trim() || 'IRT',
    isDefault: false,
    status: 'active',
    notes: input.notes?.trim() || null,
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'finance.treasury.account_created',
    entityType: 'treasury_account',
    entityId: id,
    afterJson: { name: input.name.trim(), kind: input.kind },
    ipAddress,
  });

  return getTreasuryOverview(auth.workspaceId, auth);
}

export async function updateTreasuryAccountRecord(
  auth: AuthContext,
  accountId: string,
  input: {
    name?: string;
    bankName?: string;
    accountNumber?: string;
    iban?: string;
    cardNumber?: string;
    currency?: string;
    status?: 'active' | 'archived';
    notes?: string;
  },
  ipAddress: string | null,
) {
  const [existing] = await db
    .select()
    .from(treasuryAccounts)
    .where(
      and(
        eq(treasuryAccounts.id, accountId),
        eq(treasuryAccounts.workspaceId, auth.workspaceId),
      ),
    )
    .limit(1);

  if (!existing) {
    throw new Error('Treasury account not found.');
  }

  const nextCurrency =
    input.currency && isSupportedCurrency(input.currency.trim().toUpperCase())
      ? input.currency.trim().toUpperCase()
      : existing.currency;

  await db
    .update(treasuryAccounts)
    .set({
      name: input.name?.trim() || existing.name,
      bankName: input.bankName !== undefined ? input.bankName.trim() || null : existing.bankName,
      accountNumber:
        input.accountNumber !== undefined
          ? input.accountNumber.trim() || null
          : existing.accountNumber,
      iban: input.iban !== undefined ? input.iban.trim() || null : existing.iban,
      cardNumber:
        input.cardNumber !== undefined
          ? input.cardNumber.trim() || null
          : existing.cardNumber,
      currency: nextCurrency,
      status: input.status ?? existing.status,
      notes: input.notes !== undefined ? input.notes.trim() || null : existing.notes,
    })
    .where(eq(treasuryAccounts.id, accountId));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'finance.treasury.account_updated',
    entityType: 'treasury_account',
    entityId: accountId,
    afterJson: input,
    ipAddress,
  });

  return getTreasuryOverview(auth.workspaceId, auth);
}

export async function recordTreasuryTransactionTransactional(
  auth: AuthContext,
  input: {
    treasuryAccountId: string;
    counterpartAccountId?: string | null;
    direction: TreasuryTxDirection;
    amountUsd: number;
    fxRate?: number;
    reference?: string;
    description: string;
    partyId?: string | null;
    txDate?: string;
  },
  ipAddress: string | null,
) {
  const amountCents = toCents(input.amountUsd);
  if (amountCents <= 0) {
    throw new Error('Transaction amount must be positive.');
  }

  if (input.partyId) {
    const [party] = await db
      .select({ id: parties.id })
      .from(parties)
      .where(
        and(eq(parties.id, input.partyId), eq(parties.workspaceId, auth.workspaceId)),
      )
      .limit(1);
    if (!party) {
      throw new Error('Selected party not found in workspace.');
    }
    await assertPartyAccess(auth.workspaceId, auth, input.partyId);
  }

  const [sourceAcc] = await db
    .select()
    .from(treasuryAccounts)
    .where(
      and(
        eq(treasuryAccounts.id, input.treasuryAccountId),
        eq(treasuryAccounts.workspaceId, auth.workspaceId),
      ),
    )
    .limit(1);

  if (!sourceAcc) {
    throw new Error('Source treasury account not found.');
  }

  let targetAcc: typeof sourceAcc | null = null;
  if (input.direction === 'transfer') {
    if (
      !input.counterpartAccountId ||
      input.counterpartAccountId === sourceAcc.id
    ) {
      throw new Error('Select a different destination account for transfer.');
    }
    const [dest] = await db
      .select()
      .from(treasuryAccounts)
      .where(
        and(
          eq(treasuryAccounts.id, input.counterpartAccountId),
          eq(treasuryAccounts.workspaceId, auth.workspaceId),
        ),
      )
      .limit(1);
    if (!dest) {
      throw new Error('Destination treasury account not found.');
    }
    targetAcc = dest;
  }

  const fxSnap = await getWorkspaceFxRates(auth.workspaceId);
  const sourceCurrency: CurrencyCode = isSupportedCurrency(sourceAcc.currency)
    ? sourceAcc.currency
    : 'USD';
  const targetCurrency: CurrencyCode | null = targetAcc
    ? isSupportedCurrency(targetAcc.currency)
      ? targetAcc.currency
      : 'USD'
    : null;

  let crossRate = 1;
  let targetAmountCents = amountCents;
  if (input.direction === 'transfer' && targetAcc && targetCurrency) {
    const sourceBookRate = fxSnap.rates[sourceCurrency] ?? 1;
    const targetBookRate = fxSnap.rates[targetCurrency] ?? 1;
    const bookCrossRate = sourceBookRate > 0 ? targetBookRate / sourceBookRate : 1;
    crossRate =
      input.fxRate && Number.isFinite(input.fxRate) && input.fxRate > 0
        ? input.fxRate
        : bookCrossRate;
    if (sourceCurrency !== targetCurrency) {
      // Source native amount = (amountCents / 100) * sourceBookRate
      // Target native amount = sourceNative * crossRate
      // Target USD equivalent = targetNative / targetBookRate
      const ratio = bookCrossRate > 0 ? crossRate / bookCrossRate : 1;
      targetAmountCents = Math.max(1, Math.round(amountCents * ratio));
    }
  }

  const txId = uid('trtx');
  const reference =
    input.reference?.trim() || `TR-${Date.now().toString().slice(-6)}`;
  const txDate = input.txDate ? new Date(input.txDate) : new Date();

  await db.transaction(async (tx) => {
    let journalEntryId: string | null = null;

    if (input.direction === 'inflow') {
      await tx
        .update(treasuryAccounts)
        .set({ currentBalanceCents: sourceAcc.currentBalanceCents + amountCents })
        .where(eq(treasuryAccounts.id, sourceAcc.id));

      journalEntryId = uid('je');
      await tx.insert(journalEntries).values({
        id: journalEntryId,
        workspaceId: auth.workspaceId,
        reference,
        descriptionFa: `واریز خزانه‌داری (${sourceAcc.name}): ${input.description}`,
        descriptionEn: `Treasury inflow (${sourceAcc.name}): ${input.description}`,
        createdAt: txDate,
      });
      await tx.insert(journalLines).values([
        {
          id: uid('jl'),
          workspaceId: auth.workspaceId,
          entryId: journalEntryId,
          accountCode: sourceAcc.ledgerAccountCode || '1000',
          accountNameFa: sourceAcc.name,
          accountNameEn: sourceAcc.name,
          debitCents: amountCents,
          creditCents: 0,
        },
        {
          id: uid('jl'),
          workspaceId: auth.workspaceId,
          entryId: journalEntryId,
          accountCode: '1100',
          accountNameFa: 'حساب‌های دریافتنی / درآمد خزانه',
          accountNameEn: 'Accounts Receivable / Treasury Inflow',
          debitCents: 0,
          creditCents: amountCents,
        },
      ]);
    } else if (input.direction === 'outflow') {
      await tx
        .update(treasuryAccounts)
        .set({ currentBalanceCents: sourceAcc.currentBalanceCents - amountCents })
        .where(eq(treasuryAccounts.id, sourceAcc.id));

      journalEntryId = uid('je');
      await tx.insert(journalEntries).values({
        id: journalEntryId,
        workspaceId: auth.workspaceId,
        reference,
        descriptionFa: `برداشت خزانه‌داری (${sourceAcc.name}): ${input.description}`,
        descriptionEn: `Treasury outflow (${sourceAcc.name}): ${input.description}`,
        createdAt: txDate,
      });
      await tx.insert(journalLines).values([
        {
          id: uid('jl'),
          workspaceId: auth.workspaceId,
          entryId: journalEntryId,
          accountCode: '5000',
          accountNameFa: 'هزینه‌ها و پرداخت‌های خزانه',
          accountNameEn: 'Operating Disbursements',
          debitCents: amountCents,
          creditCents: 0,
        },
        {
          id: uid('jl'),
          workspaceId: auth.workspaceId,
          entryId: journalEntryId,
          accountCode: sourceAcc.ledgerAccountCode || '1000',
          accountNameFa: sourceAcc.name,
          accountNameEn: sourceAcc.name,
          debitCents: 0,
          creditCents: amountCents,
        },
      ]);
    } else if (input.direction === 'transfer' && targetAcc) {
      await tx
        .update(treasuryAccounts)
        .set({ currentBalanceCents: sourceAcc.currentBalanceCents - amountCents })
        .where(eq(treasuryAccounts.id, sourceAcc.id));
      await tx
        .update(treasuryAccounts)
        .set({ currentBalanceCents: targetAcc.currentBalanceCents + targetAmountCents })
        .where(eq(treasuryAccounts.id, targetAcc.id));

      const fxDiffCents = targetAmountCents - amountCents;
      if (fxDiffCents !== 0) {
        journalEntryId = uid('je');
        await tx.insert(journalEntries).values({
          id: journalEntryId,
          workspaceId: auth.workspaceId,
          reference,
          descriptionFa: `تبدیل ارز خزانه (${sourceCurrency} → ${targetCurrency}): ${input.description}`,
          descriptionEn: `Treasury FX transfer (${sourceCurrency} → ${targetCurrency}): ${input.description}`,
          createdAt: txDate,
        });
        const lines: Array<typeof journalLines.$inferInsert> = [
          {
            id: uid('jl'),
            workspaceId: auth.workspaceId,
            entryId: journalEntryId,
            accountCode: targetAcc.ledgerAccountCode || '1000',
            accountNameFa: targetAcc.name,
            accountNameEn: targetAcc.name,
            debitCents: targetAmountCents,
            creditCents: 0,
          },
          {
            id: uid('jl'),
            workspaceId: auth.workspaceId,
            entryId: journalEntryId,
            accountCode: sourceAcc.ledgerAccountCode || '1000',
            accountNameFa: sourceAcc.name,
            accountNameEn: sourceAcc.name,
            debitCents: 0,
            creditCents: amountCents,
          },
          fxDiffCents > 0
            ? {
                id: uid('jl'),
                workspaceId: auth.workspaceId,
                entryId: journalEntryId,
                accountCode: '4200',
                accountNameFa: 'سود تسعیر ارز',
                accountNameEn: 'Foreign Exchange Gain',
                debitCents: 0,
                creditCents: fxDiffCents,
              }
            : {
                id: uid('jl'),
                workspaceId: auth.workspaceId,
                entryId: journalEntryId,
                accountCode: '5900',
                accountNameFa: 'زیان تسعیر ارز',
                accountNameEn: 'Foreign Exchange Loss',
                debitCents: Math.abs(fxDiffCents),
                creditCents: 0,
              },
        ];
        await tx.insert(journalLines).values(lines);
      }
    }

    await tx.insert(treasuryTransactions).values({
      id: txId,
      workspaceId: auth.workspaceId,
      treasuryAccountId: sourceAcc.id,
      counterpartAccountId: targetAcc?.id ?? null,
      direction: input.direction,
      amountCents,
      sourceCurrency,
      targetCurrency,
      fxRateMicros:
        input.direction === 'transfer' && targetAcc ? rateToMicros(crossRate) : null,
      targetAmountCents: input.direction === 'transfer' && targetAcc ? targetAmountCents : null,
      reference,
      description: input.description.trim(),
      partyId: input.partyId || null,
      invoiceId: null,
      checkId: null,
      journalEntryId,
      reconciled: false,
      txDate,
      createdByName: auth.fullName,
    });
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: `finance.treasury.${input.direction}`,
    entityType: 'treasury_transaction',
    entityId: txId,
    afterJson: {
      accountId: sourceAcc.id,
      amountUsd: input.amountUsd,
      reference,
    },
    ipAddress,
  });

  return getTreasuryOverview(auth.workspaceId, auth);
}

export async function toggleTransactionReconciledRecord(
  auth: AuthContext,
  txId: string,
  ipAddress: string | null,
) {
  const [existing] = await db
    .select()
    .from(treasuryTransactions)
    .where(
      and(
        eq(treasuryTransactions.id, txId),
        eq(treasuryTransactions.workspaceId, auth.workspaceId),
      ),
    )
    .limit(1);

  if (!existing) {
    throw new Error('Treasury transaction not found.');
  }
  if (existing.partyId) {
    await assertPartyAccess(auth.workspaceId, auth, existing.partyId);
  }
  if (existing.invoiceId) {
    await assertInvoiceAccess(auth.workspaceId, auth, existing.invoiceId);
  }

  const nextReconciled = !existing.reconciled;
  await db
    .update(treasuryTransactions)
    .set({
      reconciled: nextReconciled,
      reconciledAt: nextReconciled ? new Date() : null,
    })
    .where(eq(treasuryTransactions.id, txId));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: nextReconciled
      ? 'finance.treasury.reconciled'
      : 'finance.treasury.unreconciled',
    entityType: 'treasury_transaction',
    entityId: txId,
    ipAddress,
  });

  return getTreasuryOverview(auth.workspaceId, auth);
}

export async function createTreasuryCheckRecord(
  auth: AuthContext,
  input: {
    direction: CheckDirection;
    checkNumber: string;
    sayadId?: string;
    bankName: string;
    branchName?: string;
    issuerName: string;
    partyId?: string | null;
    invoiceId?: string | null;
    treasuryAccountId?: string | null;
    amountUsd: number;
    issueDate?: string;
    dueDate: string;
    notes?: string;
  },
  ipAddress: string | null,
) {
  const amountCents = toCents(input.amountUsd);
  if (amountCents <= 0) {
    throw new Error('Check amount must be positive.');
  }

  if (input.partyId) {
    const [party] = await db
      .select({ id: parties.id })
      .from(parties)
      .where(
        and(eq(parties.id, input.partyId), eq(parties.workspaceId, auth.workspaceId)),
      )
      .limit(1);
    if (!party) {
      throw new Error('Selected party not found in workspace.');
    }
    await assertPartyAccess(auth.workspaceId, auth, input.partyId);
  }
  if (input.invoiceId) {
    const [inv] = await db
      .select({ id: invoices.id })
      .from(invoices)
      .where(
        and(
          eq(invoices.id, input.invoiceId),
          eq(invoices.workspaceId, auth.workspaceId),
        ),
      )
      .limit(1);
    if (!inv) {
      throw new Error('Selected invoice not found in workspace.');
    }
    await assertInvoiceAccess(auth.workspaceId, auth, input.invoiceId);
  }
  if (input.treasuryAccountId) {
    const [acc] = await db
      .select({ id: treasuryAccounts.id })
      .from(treasuryAccounts)
      .where(
        and(
          eq(treasuryAccounts.id, input.treasuryAccountId),
          eq(treasuryAccounts.workspaceId, auth.workspaceId),
        ),
      )
      .limit(1);
    if (!acc) {
      throw new Error('Selected treasury account not found in workspace.');
    }
  }

  const id = uid('chk');
  await db.insert(treasuryChecks).values({
    id,
    workspaceId: auth.workspaceId,
    direction: input.direction,
    checkNumber: input.checkNumber.trim(),
    sayadId: input.sayadId?.trim() || null,
    bankName: input.bankName.trim(),
    branchName: input.branchName?.trim() || null,
    issuerName: input.issuerName.trim(),
    partyId: input.partyId || null,
    invoiceId: input.invoiceId || null,
    treasuryAccountId: input.treasuryAccountId || null,
    amountCents,
    issueDate: input.issueDate ? new Date(input.issueDate) : new Date(),
    dueDate: new Date(input.dueDate),
    status: 'registered',
    notes: input.notes?.trim() || null,
    createdByName: auth.fullName,
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'finance.check.registered',
    entityType: 'treasury_check',
    entityId: id,
    afterJson: {
      direction: input.direction,
      checkNumber: input.checkNumber.trim(),
      sayadId: input.sayadId?.trim() || null,
      amountUsd: input.amountUsd,
      dueDate: input.dueDate,
    },
    ipAddress,
  });

  return getTreasuryOverview(auth.workspaceId, auth);
}

export async function transitionCheckStatusTransactional(
  auth: AuthContext,
  checkId: string,
  input: {
    status: CheckStatus;
    treasuryAccountId?: string | null;
    note?: string;
  },
  ipAddress: string | null,
) {
  const [check] = await db
    .select()
    .from(treasuryChecks)
    .where(
      and(
        eq(treasuryChecks.id, checkId),
        eq(treasuryChecks.workspaceId, auth.workspaceId),
      ),
    )
    .limit(1);

  if (!check) {
    throw new Error('Check not found.');
  }
  if (check.partyId) {
    await assertPartyAccess(auth.workspaceId, auth, check.partyId);
  }
  if (check.invoiceId) {
    await assertInvoiceAccess(auth.workspaceId, auth, check.invoiceId);
  }
  if (check.status === 'cleared' || check.status === 'cancelled') {
    throw new Error('Cleared or cancelled checks cannot change status.');
  }

  const accounts = await ensureDefaultTreasuryAccounts(auth.workspaceId);
  const targetAccountId =
    input.treasuryAccountId ||
    check.treasuryAccountId ||
    accounts.find((a) => a.isDefault && a.status === 'active')?.id ||
    accounts[0]?.id ||
    null;

  await db.transaction(async (tx) => {
    let journalEntryId: string | null = check.journalEntryId;

    if (input.status === 'cleared') {
      const targetAcc = targetAccountId
        ? (
            await tx
              .select()
              .from(treasuryAccounts)
              .where(
                and(
                  eq(treasuryAccounts.id, targetAccountId),
                  eq(treasuryAccounts.workspaceId, auth.workspaceId),
                ),
              )
              .limit(1)
          )[0] ?? null
        : null;

      const isReceivable = check.direction === 'receivable';
      const now = new Date();
      journalEntryId = uid('je');

      await tx.insert(journalEntries).values({
        id: journalEntryId,
        workspaceId: auth.workspaceId,
        reference: `CHK-${check.checkNumber}`,
        descriptionFa: isReceivable
          ? `پاس شدن چک دریافتنی شماره ${check.checkNumber} (${check.bankName})`
          : `پاس شدن چک پرداختنی شماره ${check.checkNumber} (${check.bankName})`,
        descriptionEn: isReceivable
          ? `Cleared receivable check #${check.checkNumber} (${check.bankName})`
          : `Cleared payable check #${check.checkNumber} (${check.bankName})`,
        createdAt: now,
      });

      await tx.insert(journalLines).values(
        isReceivable
          ? [
              {
                id: uid('jl'),
                workspaceId: auth.workspaceId,
                entryId: journalEntryId,
                accountCode: targetAcc?.ledgerAccountCode || '1000',
                accountNameFa: targetAcc?.name || 'بانک و نقد',
                accountNameEn: targetAcc?.name || 'Cash & Bank',
                debitCents: check.amountCents,
                creditCents: 0,
              },
              {
                id: uid('jl'),
                workspaceId: auth.workspaceId,
                entryId: journalEntryId,
                accountCode: '1100',
                accountNameFa: 'حساب‌ها و اسناد دریافتنی',
                accountNameEn: 'Accounts & Checks Receivable',
                debitCents: 0,
                creditCents: check.amountCents,
              },
            ]
          : [
              {
                id: uid('jl'),
                workspaceId: auth.workspaceId,
                entryId: journalEntryId,
                accountCode: '2000',
                accountNameFa: 'حساب‌ها و اسناد پرداختنی',
                accountNameEn: 'Accounts & Checks Payable',
                debitCents: check.amountCents,
                creditCents: 0,
              },
              {
                id: uid('jl'),
                workspaceId: auth.workspaceId,
                entryId: journalEntryId,
                accountCode: targetAcc?.ledgerAccountCode || '1000',
                accountNameFa: targetAcc?.name || 'بانک و نقد',
                accountNameEn: targetAcc?.name || 'Cash & Bank',
                debitCents: 0,
                creditCents: check.amountCents,
              },
            ],
      );

      if (targetAcc) {
        const nextBalance = isReceivable
          ? targetAcc.currentBalanceCents + check.amountCents
          : targetAcc.currentBalanceCents - check.amountCents;
        await tx
          .update(treasuryAccounts)
          .set({ currentBalanceCents: nextBalance })
          .where(eq(treasuryAccounts.id, targetAcc.id));

        await tx.insert(treasuryTransactions).values({
          id: uid('trtx'),
          workspaceId: auth.workspaceId,
          treasuryAccountId: targetAcc.id,
          counterpartAccountId: null,
          direction: isReceivable ? 'inflow' : 'outflow',
          amountCents: check.amountCents,
          reference: `CHK-${check.checkNumber}`,
          description: isReceivable
            ? `وصول چک دریافتنی ${check.checkNumber} (${check.issuerName})`
            : `پرداخت چک ${check.checkNumber} (${check.issuerName})`,
          partyId: check.partyId,
          invoiceId: check.invoiceId,
          checkId: check.id,
          journalEntryId,
          reconciled: true,
          reconciledAt: now,
          txDate: now,
          createdByName: auth.fullName,
        });
      }

      // If receivable check is linked to an invoice, settle invoice balance automatically
      if (isReceivable && check.invoiceId) {
        const [inv] = await tx
          .select()
          .from(invoices)
          .where(
            and(
              eq(invoices.id, check.invoiceId),
              eq(invoices.workspaceId, auth.workspaceId),
            ),
          )
          .limit(1);

        if (inv && inv.status !== 'paid' && inv.status !== 'credited') {
          const remaining = Math.max(
            0,
            inv.totalCents - inv.creditedCents - inv.paidCents,
          );
          const applied = Math.min(remaining, check.amountCents);
          if (applied > 0) {
            const newPaid = inv.paidCents + applied;
            const fullyPaid = newPaid + inv.creditedCents >= inv.totalCents;
            await tx.insert(invoicePayments).values({
              id: uid('pay'),
              workspaceId: auth.workspaceId,
              invoiceId: inv.id,
              amountCents: applied,
              method: 'check',
              reference: `CHK-${check.checkNumber}`,
              note: check.sayadId ? `Sayad ${check.sayadId}` : check.bankName,
              paidAt: now,
            });
            await tx
              .update(invoices)
              .set({
                paidCents: newPaid,
                status: fullyPaid ? 'paid' : 'partial',
                paidAt: fullyPaid ? now : inv.paidAt,
              })
              .where(eq(invoices.id, inv.id));
          }
        }
      }
    }

    await tx
      .update(treasuryChecks)
      .set({
        status: input.status,
        treasuryAccountId: targetAccountId,
        clearedAt: input.status === 'cleared' ? new Date() : check.clearedAt,
        journalEntryId,
        notes: input.note?.trim()
          ? `${check.notes ? `${check.notes} | ` : ''}${input.note.trim()}`
          : check.notes,
      })
      .where(eq(treasuryChecks.id, check.id));
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: `finance.check.${input.status}`,
    entityType: 'treasury_check',
    entityId: check.id,
    afterJson: {
      checkNumber: check.checkNumber,
      status: input.status,
      treasuryAccountId: targetAccountId,
    },
    ipAddress,
  });

  return getTreasuryOverview(auth.workspaceId, auth);
}

// =============================================================================
// Dual-Standard E-Invoicing Engine (Iran Moadian + Global UBL 2.1 / Peppol)
// =============================================================================

async function getOrCreateTaxProfile(workspaceId: string) {
  const [existing] = await db
    .select()
    .from(taxComplianceProfiles)
    .where(eq(taxComplianceProfiles.workspaceId, workspaceId))
    .limit(1);
  if (existing) return existing;

  const [ws] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  const rawTaxDigits = (ws?.businessTaxId || '')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/\D/g, '');
  const initialEconomicCode = rawTaxDigits.length >= 12 ? rawTaxDigits.slice(0, 14) : '';
  const initialNationalId =
    rawTaxDigits.length > 0 && rawTaxDigits.length < 12 ? rawTaxDigits.slice(0, 11) : '';

  const initial = {
    workspaceId,
    legalName:
      ws?.businessLegalName?.trim() ||
      (ws?.locale === 'fa' || ws?.countryCode === 'IR'
        ? ws?.nameFa || ''
        : ws?.nameEn || ''),
    economicCode: initialEconomicCode,
    nationalId: initialNationalId,
    branchCode: '0000',
    postalCode: '',
    address: ws?.businessAddress?.trim() || '',
    moadianMemoryId: '',
    moadianMode: 'sandbox',
    globalScheme: 'UBL_2_1',
    peppolEndpointId: '',
    defaultInvoiceType: 1,
  };

  await db.insert(taxComplianceProfiles).values(initial);
  const [created] = await db
    .select()
    .from(taxComplianceProfiles)
    .where(eq(taxComplianceProfiles.workspaceId, workspaceId))
    .limit(1);
  return created;
}

export async function getTaxComplianceOverview(
  workspaceId: string,
  auth?: AuthContext,
) {
  const [ws] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  const countryPack = ws?.countryPack || 'pack-ir-essentials';
  const standard: EInvoiceStandard =
    countryPack === 'pack-ir-essentials' ? 'ir_moadian' : 'global_ubl';

  const [profile, rawInvRows, subRows, partyRows] = await Promise.all([
    getOrCreateTaxProfile(workspaceId),
    db
      .select()
      .from(invoices)
      .where(eq(invoices.workspaceId, workspaceId))
      .orderBy(desc(invoices.issuedAt))
      .limit(100),
    db
      .select()
      .from(invoiceESubmissions)
      .where(eq(invoiceESubmissions.workspaceId, workspaceId)),
    db
      .select({
        id: parties.id,
        nameFa: parties.nameFa,
        nameEn: parties.nameEn,
        email: parties.email,
        phone: parties.phone,
      })
      .from(parties)
      .where(eq(parties.workspaceId, workspaceId)),
  ]);

  const allowedOwnerIds = auth ? getAllowedOwnerUserIds(auth) : null;
  let invRows = rawInvRows;
  if (allowedOwnerIds !== null) {
    const ownedPartyIdSet = new Set(
      await getOwnedPartyIds(workspaceId, allowedOwnerIds),
    );
    invRows = rawInvRows.filter(
      (inv) =>
        (inv.ownerUserId && allowedOwnerIds.includes(inv.ownerUserId)) ||
        ownedPartyIdSet.has(inv.partyId),
    );
  }

  const subMap = new Map(subRows.map((s) => [s.invoiceId, s]));
  const partyMap = new Map(partyRows.map((p) => [p.id, p]));

  const profileWarnings: string[] = [];
  if (!profile.legalName.trim()) profileWarnings.push('legal_name_missing');
  if (!profile.economicCode.trim()) profileWarnings.push('economic_code_missing');
  if (standard === 'ir_moadian') {
    if (profile.moadianMemoryId.trim().length !== 6) {
      profileWarnings.push('moadian_memory_id_invalid');
    }
    if (!profile.nationalId.trim()) {
      profileWarnings.push('national_id_missing');
    }
  }

  const items = invRows.map((inv) => {
    const party = partyMap.get(inv.partyId);
    const sub = subMap.get(inv.id);
    const buyerTaxId = sub?.buyerTaxId ?? '';
    const invoiceType = sub?.invoiceType ?? profile.defaultInvoiceType ?? 1;
    const warnings: string[] = [...profileWarnings];
    if (invoiceType === 1 && !buyerTaxId.trim()) {
      warnings.push('buyer_tax_id_missing_for_b2b');
    }
    const partyDisplayName =
      ws?.locale === 'fa'
        ? party?.nameFa || party?.nameEn || ''
        : party?.nameEn || party?.nameFa || '';
    return {
      invoiceId: inv.id,
      invoiceNumber: inv.number,
      issuedAt: inv.issuedAt.toISOString(),
      partyName: partyDisplayName,
      buyerTaxId,
      buyerNationalId: sub?.buyerNationalId || '',
      subtotalUsd: fromCents(inv.subtotalCents),
      taxUsd: fromCents(inv.taxCents),
      totalUsd: fromCents(inv.totalCents),
      taxRatePct: Number((inv.taxRateBps / 100).toFixed(2)),
      invoiceStatus: inv.status,
      submissionId: sub?.id || null,
      standard: (sub?.standard as EInvoiceStandard) || standard,
      taxId: sub?.taxId || null,
      invoiceType,
      complianceStatus: (sub?.status as EInvoiceStatus) || 'draft',
      referenceNumber: sub?.referenceNumber || null,
      errorMessage: sub?.errorMessage || null,
      submittedAt: sub?.submittedAt ? sub.submittedAt.toISOString() : null,
      warnings,
    };
  });

  return {
    countryPack,
    standard,
    profile: {
      legalName: profile.legalName,
      economicCode: profile.economicCode,
      nationalId: profile.nationalId,
      branchCode: profile.branchCode,
      postalCode: profile.postalCode,
      address: profile.address,
      moadianMemoryId: profile.moadianMemoryId,
      moadianMode: profile.moadianMode as 'sandbox' | 'production',
      globalScheme: profile.globalScheme as 'UBL_2_1' | 'PEPPOL_BIS_3' | 'ZATCA_V2',
      peppolEndpointId: profile.peppolEndpointId,
      defaultInvoiceType: profile.defaultInvoiceType,
    },
    profileReady: profileWarnings.length === 0,
    profileWarnings,
    summary: {
      totalInvoices: items.length,
      readyCount: items.filter((i) => i.complianceStatus === 'ready').length,
      submittedCount: items.filter((i) => i.complianceStatus === 'submitted').length,
      acceptedCount: items.filter((i) => i.complianceStatus === 'accepted').length,
      rejectedCount: items.filter((i) => i.complianceStatus === 'rejected').length,
    },
    invoices: items,
  };
}

export async function saveTaxComplianceProfileRecord(
  auth: AuthContext,
  input: {
    legalName: string;
    economicCode: string;
    nationalId?: string;
    branchCode?: string;
    postalCode?: string;
    address?: string;
    moadianMemoryId?: string;
    moadianMode?: 'sandbox' | 'production';
    globalScheme?: 'UBL_2_1' | 'PEPPOL_BIS_3' | 'ZATCA_V2';
    peppolEndpointId?: string;
    defaultInvoiceType?: 1 | 2;
  },
  ipAddress: string | null,
) {
  await getOrCreateTaxProfile(auth.workspaceId);

  await db
    .update(taxComplianceProfiles)
    .set({
      legalName: input.legalName.trim(),
      economicCode: input.economicCode.trim(),
      nationalId: input.nationalId?.trim() || '',
      branchCode: input.branchCode?.trim() || '0000',
      postalCode: input.postalCode?.trim() || '',
      address: input.address?.trim() || '',
      moadianMemoryId: (input.moadianMemoryId || '').trim().toUpperCase(),
      moadianMode: input.moadianMode || 'sandbox',
      globalScheme: input.globalScheme || 'UBL_2_1',
      peppolEndpointId: input.peppolEndpointId?.trim() || '',
      defaultInvoiceType: input.defaultInvoiceType ?? 1,
      updatedAt: new Date(),
    })
    .where(eq(taxComplianceProfiles.workspaceId, auth.workspaceId));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'finance.tax_profile.updated',
    entityType: 'tax_compliance_profile',
    entityId: auth.workspaceId,
    ipAddress,
  });

  return getTaxComplianceOverview(auth.workspaceId, auth);
}

export async function prepareInvoiceESubmission(
  auth: AuthContext,
  invoiceId: string,
  input: {
    invoiceType?: 1 | 2;
    buyerTaxId?: string;
    buyerNationalId?: string;
    serviceTaxCode?: string;
  },
  ipAddress: string | null,
) {
  await assertInvoiceAccess(auth.workspaceId, auth, invoiceId);
  const [ws] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, auth.workspaceId))
    .limit(1);
  const [inv] = await db
    .select()
    .from(invoices)
    .where(
      and(eq(invoices.id, invoiceId), eq(invoices.workspaceId, auth.workspaceId)),
    )
    .limit(1);
  if (!inv) {
    throw new Error('Invoice not found.');
  }

  const [party] = await db
    .select()
    .from(parties)
    .where(eq(parties.id, inv.partyId))
    .limit(1);
  const profile = await getOrCreateTaxProfile(auth.workspaceId);
  const orderRow = inv.orderId
    ? (
        await db
          .select()
          .from(salesOrders)
          .where(eq(salesOrders.id, inv.orderId))
          .limit(1)
      )[0] ?? null
    : null;
  const catalogRows = orderRow?.lines?.length
    ? await db
        .select({
          id: catalogItems.id,
          nameFa: catalogItems.nameFa,
          nameEn: catalogItems.nameEn,
        })
        .from(catalogItems)
        .where(eq(catalogItems.workspaceId, auth.workspaceId))
    : [];
  const catalogNameMap = new Map(
    catalogRows.map((c) => [c.id, { fa: c.nameFa, en: c.nameEn }]),
  );
  const lines = orderRow?.lines ?? [];

  const isIran = (ws?.countryPack || 'pack-ir-essentials') === 'pack-ir-essentials';
  const standard: EInvoiceStandard = isIran ? 'ir_moadian' : 'global_ubl';
  const invoiceType = input.invoiceType ?? profile.defaultInvoiceType ?? 1;
  const buyerTaxId = (input.buyerTaxId ?? '').trim();
  const buyerNationalId = (input.buyerNationalId ?? '').trim();
  const taxRatePct = Number((inv.taxRateBps / 100).toFixed(2));

  // Scale to Iranian Rials (1 USD = 68,000 IRT = 680,000 IRR) when Iran pack is active
  const rialMultiplier = ws?.currency === 'IRT' ? 680000 : 1;

  const taxId = isIran
    ? generateMoadianTaxId(
        profile.moadianMemoryId || 'A11111',
        inv.issuedAt,
        `${auth.workspaceId}:${inv.id}:${inv.number}`,
      )
    : `UBL-${inv.number.replace(/[^A-Za-z0-9-]/g, '')}-${inv.issuedAt.toISOString().slice(0, 10).replace(/-/g, '')}`;

  const bodyItems =
    lines.length > 0
      ? lines.map((line, idx) => {
          const itemNames = line.itemId
            ? catalogNameMap.get(line.itemId)
            : undefined;
          const itemLabel = isIran
            ? itemNames?.fa ||
              itemNames?.en ||
              line.description ||
              `کالا ${idx + 1}`
            : itemNames?.en ||
              itemNames?.fa ||
              line.description ||
              `Item ${idx + 1}`;
          const unitUsd = fromCents(line.unitPriceCents);
          const preDis = Math.round(unitUsd * line.quantity * rialMultiplier);
          const taxAmt = Math.round((preDis * inv.taxRateBps) / 10000);
          return {
            lineNo: idx + 1,
            sstid: input.serviceTaxCode?.trim() || '2720000114547',
            sstt: itemLabel,
            am: line.quantity,
            mu: '1627',
            fee: Math.round(unitUsd * rialMultiplier),
            prdis: preDis,
            dis: 0,
            adis: preDis,
            vra: taxRatePct,
            vam: taxAmt,
            tsstam: preDis + taxAmt,
            unitUsd,
            lineTotalUsd: Number((unitUsd * line.quantity).toFixed(2)),
          };
        })
      : [
          {
            lineNo: 1,
            sstid: input.serviceTaxCode?.trim() || '2720000114547',
            sstt: `Invoice ${inv.number}`,
            am: 1,
            mu: '1627',
            fee: Math.round(fromCents(inv.subtotalCents) * rialMultiplier),
            prdis: Math.round(fromCents(inv.subtotalCents) * rialMultiplier),
            dis: 0,
            adis: Math.round(fromCents(inv.subtotalCents) * rialMultiplier),
            vra: taxRatePct,
            vam: Math.round(fromCents(inv.taxCents) * rialMultiplier),
            tsstam: Math.round(fromCents(inv.totalCents) * rialMultiplier),
            unitUsd: fromCents(inv.subtotalCents),
            lineTotalUsd: fromCents(inv.subtotalCents),
          },
        ];

  const payloadJson: Record<string, unknown> = isIran
    ? {
        standard: 'IRAN_MOADIAN_V2',
        mode: profile.moadianMode,
        header: {
          taxid: taxId,
          indatim: inv.issuedAt.getTime(),
          inty: invoiceType,
          inno: inv.number.replace(/[^0-9A-Fa-f]/g, '').padStart(10, '0').slice(-10),
          inp: 1,
          ins: 1,
          tins: profile.economicCode || '',
          sbc: profile.branchCode || '0000',
          tob: invoiceType === 1 ? 2 : 1,
          tinb: invoiceType === 1 ? buyerTaxId : undefined,
          bid: invoiceType === 1 ? buyerNationalId || buyerTaxId : undefined,
          tprdis: Math.round(fromCents(inv.subtotalCents) * rialMultiplier),
          tdis: 0,
          tadis: Math.round(fromCents(inv.subtotalCents) * rialMultiplier),
          tvam: Math.round(fromCents(inv.taxCents) * rialMultiplier),
          tbill: Math.round(fromCents(inv.totalCents) * rialMultiplier),
          setm: inv.status === 'paid' ? 1 : 2,
          cap: inv.status === 'paid' ? Math.round(fromCents(inv.totalCents) * rialMultiplier) : 0,
        },
        body: bodyItems.map(({ unitUsd: _u, lineTotalUsd: _t, lineNo: _n, ...rest }) => rest),
      }
    : {
        standard: profile.globalScheme || 'UBL_2_1',
        customizationId:
          'urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0',
        profileId: 'urn:fdc:peppol.eu:2017:poacc:billing:01:1.0',
        invoiceId: inv.number,
        taxId,
        issueDate: inv.issuedAt.toISOString().slice(0, 10),
        dueDate: (inv.dueDate || inv.issuedAt).toISOString().slice(0, 10),
        currencyCode: ws?.currency === 'IRT' ? 'USD' : ws?.currency || 'USD',
        supplier: {
          legalName: profile.legalName || ws?.nameEn || 'Brandyar Workspace',
          vatNumber: profile.economicCode || '',
          companyId: profile.nationalId || '',
          peppolEndpointId: profile.peppolEndpointId || '',
          address: profile.address || '',
          postalCode: profile.postalCode || '',
        },
        customer: {
          name: party?.nameEn || party?.nameFa || 'Customer',
          vatNumber: buyerTaxId || '',
          email: party?.email || '',
        },
        totals: {
          taxExclusiveAmount: fromCents(inv.subtotalCents),
          taxAmount: fromCents(inv.taxCents),
          taxRatePct,
          payableAmount: fromCents(inv.totalCents),
        },
        lines: bodyItems.map((l) => ({
          id: l.lineNo,
          description: l.sstt,
          quantity: l.am,
          unitPrice: l.unitUsd,
          lineExtensionAmount: l.lineTotalUsd,
          taxPercent: taxRatePct,
        })),
      };

  const [existing] = await db
    .select()
    .from(invoiceESubmissions)
    .where(
      and(
        eq(invoiceESubmissions.workspaceId, auth.workspaceId),
        eq(invoiceESubmissions.invoiceId, inv.id),
      ),
    )
    .limit(1);

  if (existing) {
    await db
      .update(invoiceESubmissions)
      .set({
        standard,
        taxId,
        invoiceType,
        buyerTaxId: buyerTaxId || null,
        buyerNationalId: buyerNationalId || null,
        status: existing.status === 'accepted' ? 'accepted' : 'ready',
        payloadJson,
        errorMessage: null,
        updatedAt: new Date(),
      })
      .where(eq(invoiceESubmissions.id, existing.id));
  } else {
    await db.insert(invoiceESubmissions).values({
      id: uid('esub'),
      workspaceId: auth.workspaceId,
      invoiceId: inv.id,
      standard,
      taxId,
      invoiceType,
      buyerTaxId: buyerTaxId || null,
      buyerNationalId: buyerNationalId || null,
      status: 'ready',
      payloadJson,
    });
  }

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'finance.einvoice.prepared',
    entityType: 'invoice_e_submission',
    entityId: inv.id,
    afterJson: { standard, taxId, invoiceType },
    ipAddress,
  });

  return getTaxComplianceOverview(auth.workspaceId, auth);
}

export async function updateInvoiceESubmissionStatus(
  auth: AuthContext,
  invoiceId: string,
  input: {
    status: EInvoiceStatus;
    referenceNumber?: string;
    errorMessage?: string;
  },
  ipAddress: string | null,
) {
  await assertInvoiceAccess(auth.workspaceId, auth, invoiceId);
  let [existing] = await db
    .select()
    .from(invoiceESubmissions)
    .where(
      and(
        eq(invoiceESubmissions.workspaceId, auth.workspaceId),
        eq(invoiceESubmissions.invoiceId, invoiceId),
      ),
    )
    .limit(1);

  if (!existing) {
    await prepareInvoiceESubmission(auth, invoiceId, {}, ipAddress);
    [existing] = await db
      .select()
      .from(invoiceESubmissions)
      .where(
        and(
          eq(invoiceESubmissions.workspaceId, auth.workspaceId),
          eq(invoiceESubmissions.invoiceId, invoiceId),
        ),
      )
      .limit(1);
  }
  if (!existing) {
    throw new Error('E-invoice submission record not found.');
  }

  const refNum =
    input.referenceNumber?.trim() ||
    existing.referenceNumber ||
    (input.status === 'submitted' || input.status === 'accepted'
      ? `REF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`
      : null);

  await db
    .update(invoiceESubmissions)
    .set({
      status: input.status,
      referenceNumber: refNum,
      errorMessage:
        input.status === 'rejected'
          ? input.errorMessage?.trim() || 'Rejected by tax authority'
          : null,
      submittedAt:
        input.status === 'submitted' || input.status === 'accepted'
          ? existing.submittedAt || new Date()
          : existing.submittedAt,
      updatedAt: new Date(),
    })
    .where(eq(invoiceESubmissions.id, existing.id));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: `finance.einvoice.${input.status}`,
    entityType: 'invoice_e_submission',
    entityId: existing.id,
    afterJson: { status: input.status, referenceNumber: refNum },
    ipAddress,
  });

  return getTaxComplianceOverview(auth.workspaceId, auth);
}

export async function buildInvoiceEExportArtifact(
  auth: AuthContext,
  invoiceId: string,
  ipAddress: string | null,
): Promise<{ filename: string; contentType: string; content: string }> {
  await assertInvoiceAccess(auth.workspaceId, auth, invoiceId);
  let [sub] = await db
    .select()
    .from(invoiceESubmissions)
    .where(
      and(
        eq(invoiceESubmissions.workspaceId, auth.workspaceId),
        eq(invoiceESubmissions.invoiceId, invoiceId),
      ),
    )
    .limit(1);

  if (!sub) {
    await prepareInvoiceESubmission(auth, invoiceId, {}, ipAddress);
    [sub] = await db
      .select()
      .from(invoiceESubmissions)
      .where(
        and(
          eq(invoiceESubmissions.workspaceId, auth.workspaceId),
          eq(invoiceESubmissions.invoiceId, invoiceId),
        ),
      )
      .limit(1);
  }
  if (!sub) {
    throw new Error('Invoice submission not found.');
  }

  if (sub.standard === 'ir_moadian') {
    return {
      filename: `moadian-${sub.taxId}.json`,
      contentType: 'application/json; charset=utf-8',
      content: JSON.stringify(sub.payloadJson, null, 2),
    };
  }

  // Generate OASIS UBL 2.1 / Peppol BIS 3.0 compliant XML
  const p = sub.payloadJson as Record<string, any>;
  const cur = xmlEscape(String(p.currencyCode || 'USD'));
  const supplier = p.supplier || {};
  const customer = p.customer || {};
  const totals = p.totals || {};
  const lines = Array.isArray(p.lines) ? p.lines : [];

  const lineXml = lines
    .map(
      (l: any, idx: number) => `  <cac:InvoiceLine>
    <cbc:ID>${xmlEscape(String(l.id ?? idx + 1))}</cbc:ID>
    <cbc:InvoicedQuantity unitCode="EA">${Number(l.quantity ?? 1)}</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount currencyID="${cur}">${Number(l.lineExtensionAmount ?? 0).toFixed(2)}</cbc:LineExtensionAmount>
    <cac:Item>
      <cbc:Name>${xmlEscape(String(l.description || 'Line Item'))}</cbc:Name>
      <cac:ClassifiedTaxCategory>
        <cbc:ID>S</cbc:ID>
        <cbc:Percent>${Number(l.taxPercent ?? 0).toFixed(2)}</cbc:Percent>
        <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>
      </cac:ClassifiedTaxCategory>
    </cac:Item>
    <cac:Price>
      <cbc:PriceAmount currencyID="${cur}">${Number(l.unitPrice ?? 0).toFixed(2)}</cbc:PriceAmount>
    </cac:Price>
  </cac:InvoiceLine>`,
    )
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"
         xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
         xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:CustomizationID>${xmlEscape(String(p.customizationId || 'urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0'))}</cbc:CustomizationID>
  <cbc:ProfileID>${xmlEscape(String(p.profileId || 'urn:fdc:peppol.eu:2017:poacc:billing:01:1.0'))}</cbc:ProfileID>
  <cbc:ID>${xmlEscape(String(p.invoiceId || sub.taxId))}</cbc:ID>
  <cbc:IssueDate>${xmlEscape(String(p.issueDate || new Date().toISOString().slice(0, 10)))}</cbc:IssueDate>
  <cbc:DueDate>${xmlEscape(String(p.dueDate || new Date().toISOString().slice(0, 10)))}</cbc:DueDate>
  <cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>
  <cbc:DocumentCurrencyCode>${cur}</cbc:DocumentCurrencyCode>
  <cac:AccountingSupplierParty>
    <cac:Party>
      <cac:PartyName><cbc:Name>${xmlEscape(String(supplier.legalName || 'Brandyar'))}</cbc:Name></cac:PartyName>
      <cac:PartyTaxScheme>
        <cbc:CompanyID>${xmlEscape(String(supplier.vatNumber || ''))}</cbc:CompanyID>
        <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>
      </cac:PartyTaxScheme>
      <cac:PartyLegalEntity>
        <cbc:RegistrationName>${xmlEscape(String(supplier.legalName || 'Brandyar'))}</cbc:RegistrationName>
      </cac:PartyLegalEntity>
    </cac:Party>
  </cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty>
    <cac:Party>
      <cac:PartyName><cbc:Name>${xmlEscape(String(customer.name || 'Customer'))}</cbc:Name></cac:PartyName>
      <cac:PartyTaxScheme>
        <cbc:CompanyID>${xmlEscape(String(customer.vatNumber || ''))}</cbc:CompanyID>
        <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>
      </cac:PartyTaxScheme>
    </cac:Party>
  </cac:AccountingCustomerParty>
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="${cur}">${Number(totals.taxAmount ?? 0).toFixed(2)}</cbc:TaxAmount>
    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="${cur}">${Number(totals.taxExclusiveAmount ?? 0).toFixed(2)}</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="${cur}">${Number(totals.taxAmount ?? 0).toFixed(2)}</cbc:TaxAmount>
      <cac:TaxCategory>
        <cbc:ID>S</cbc:ID>
        <cbc:Percent>${Number(totals.taxRatePct ?? 0).toFixed(2)}</cbc:Percent>
        <cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>
      </cac:TaxCategory>
    </cac:TaxSubtotal>
  </cac:TaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="${cur}">${Number(totals.taxExclusiveAmount ?? 0).toFixed(2)}</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="${cur}">${Number(totals.taxExclusiveAmount ?? 0).toFixed(2)}</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="${cur}">${Number(totals.payableAmount ?? 0).toFixed(2)}</cbc:TaxInclusiveAmount>
    <cbc:PayableAmount currencyID="${cur}">${Number(totals.payableAmount ?? 0).toFixed(2)}</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
${lineXml}
</Invoice>
`;

  return {
    filename: `einvoice-${sub.taxId}.xml`,
    contentType: 'application/xml; charset=utf-8',
    content: xml,
  };
}
