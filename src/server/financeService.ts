import crypto from 'node:crypto';
import { and, eq, inArray, lte, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  activities,
  contractMilestones,
  creditNotes,
  crmDeals,
  financeExpenses,
  financeQuotes,
  invoicePayments,
  invoices,
  journalEntries,
  journalLines,
  ledgerAccounts,
  parties,
  projects,
  recurringInvoices,
  salesOrders,
  warehouses,
  workspaceModules,
  workspaces,
} from '../db/schema.ts';
import { DEFAULT_LEDGER_ACCOUNTS, type WorkspaceState } from '../data/seed.ts';
import type {
  AccountType,
  CascadeNotice,
  CurrencyCode,
  ExpenseStatus,
  PaymentMethod,
  QuoteStatus,
  RecurringFrequency,
  RecurringScheduleStatus,
} from '../types/os.ts';
import type { AuthContext } from './auth.ts';
import {
  assertInvoiceAccess,
  assertPartyAccess,
  assertQuoteAccess,
  getAllowedOwnerUserIds,
  getOwnedPartyIds,
  resolveAssignedOwner,
} from './dataScope.ts';
import { sendQuoteSentEmail } from './emailService.ts';
import { recordAuditLog } from './platformService.ts';
import { hasEffectivePermission } from './rbac.ts';
import { getWorkspaceState } from './workspaceService.ts';
import {
  computeRealizedFxGainLossCents,
  getWorkspaceFxRates,
  isSupportedCurrency,
  microsToRate,
  rateToMicros,
} from './fxService.ts';
import {
  computeTaxBreakdownCents,
  resolveInternationalTax,
} from '../lib/internationalTax.ts';

function uid(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function toCents(usd: number): number {
  return Math.max(0, Math.round(usd * 100));
}

function resolveTaxRateBps(ws: {
  countryPack: string;
  defaultTaxRateBps?: number | null;
}): number {
  if (
    typeof ws.defaultTaxRateBps === 'number' &&
    ws.defaultTaxRateBps >= 0 &&
    ws.defaultTaxRateBps <= 5000
  ) {
    return Math.round(ws.defaultTaxRateBps);
  }
  return ws.countryPack === 'pack-ir-essentials' ? 1000 : 850;
}

export async function createLedgerAccountRecord(
  auth: AuthContext,
  input: {
    code: string;
    nameFa: string;
    nameEn: string;
    type: AccountType;
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;
  const normalizedCode = input.code.trim().toUpperCase();

  const [existing] = await db
    .select()
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.workspaceId, workspaceId),
        eq(ledgerAccounts.code, normalizedCode),
      ),
    )
    .limit(1);

  if (existing) {
    throw new Error('Account code already exists in this workspace.');
  }

  const accountId = uid('acc');
  await db.insert(ledgerAccounts).values({
    id: accountId,
    workspaceId,
    code: normalizedCode,
    nameFa: input.nameFa.trim(),
    nameEn: input.nameEn.trim(),
    accountType: input.type,
    isSystem: false,
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'finance.account.created',
    entityType: 'ledger_account',
    entityId: accountId,
    afterJson: {
      code: normalizedCode,
      type: input.type,
      nameEn: input.nameEn.trim(),
    },
    ipAddress,
  });

  return getWorkspaceState(workspaceId);
}

export async function createQuoteRecord(
  auth: AuthContext,
  input: {
    partyId: string;
    ownerUserId?: string | null;
    lines: Array<{
      description: string;
      quantity: number;
      unitPriceUsd: number;
      itemId?: string;
    }>;
    validUntil?: string;
    notes?: string;
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;
  await assertPartyAccess(workspaceId, auth, input.partyId);

  const [ws] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);
  if (!ws) throw new Error('Workspace not found.');

  const [party] = await db
    .select()
    .from(parties)
    .where(
      and(eq(parties.workspaceId, workspaceId), eq(parties.id, input.partyId)),
    )
    .limit(1);
  if (!party) throw new Error('Party not found.');

  const explicitOwner =
    input.ownerUserId !== undefined
      ? await resolveAssignedOwner(workspaceId, auth, input.ownerUserId)
      : null;
  const resolvedOwnerUserId = explicitOwner
    ? explicitOwner.ownerUserId
    : auth.dataScope === 'own'
      ? auth.userId
      : (party.ownerUserId ?? auth.userId);

  const storedLines = input.lines.map((l) => ({
    description: l.description.trim(),
    quantity: Math.max(1, Math.round(l.quantity)),
    unitPriceCents: toCents(l.unitPriceUsd),
    itemId: l.itemId,
  }));

  const enteredCents = storedLines.reduce(
    (sum, l) => sum + l.quantity * l.unitPriceCents,
    0,
  );
  if (enteredCents <= 0) {
    throw new Error('Quote total must be greater than zero.');
  }

  const taxResolution = resolveInternationalTax({
    workspaceCountryCode: ws.countryCode,
    workspaceDefaultTaxRateBps: resolveTaxRateBps(ws),
    partyTaxId: party.taxId,
    partyCountryCode: party.taxCountryCode,
    partyTaxExemptReason: party.taxExemptReason,
  });
  const taxRateBps = taxResolution.effectiveTaxRateBps;
  const { subtotalCents, taxCents, totalCents } = computeTaxBreakdownCents(
    enteredCents,
    taxRateBps,
    Boolean(ws.taxInclusive),
  );

  const validUntilDate = input.validUntil
    ? new Date(input.validUntil)
    : new Date(Date.now() + 14 * 86400_000);
  const quoteId = uid('qt');
  let number = '';

  await db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext(${`${workspaceId}:quote_num`}))`,
    );
    const existingQuotes = await tx
      .select({ id: financeQuotes.id })
      .from(financeQuotes)
      .where(eq(financeQuotes.workspaceId, workspaceId));
    const seq = String(101 + existingQuotes.length).padStart(4, '0');
    const year = new Date().getFullYear();
    number = `QT-${year}-${seq}`;

    await tx.insert(financeQuotes).values({
      id: quoteId,
      workspaceId,
      number,
      partyId: party.id,
      status: 'draft',
      lines: storedLines,
      subtotalCents,
      taxRateBps,
      taxCents,
      totalCents,
      taxTreatment: taxResolution.treatment,
      taxExemptNote: taxResolution.legalNoteEn,
      customerTaxId: party.taxId ?? null,
      customerCountryCode: party.taxCountryCode ?? null,
      ownerUserId: resolvedOwnerUserId,
      validUntil: Number.isNaN(validUntilDate.getTime())
        ? new Date(Date.now() + 14 * 86400_000)
        : validUntilDate,
      notes: input.notes?.trim() || null,
    });

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'quote',
      entityId: quoteId,
      actorType: 'USER',
      actorNameFa: auth.fullName,
      actorNameEn: auth.fullName,
      eventName: 'finance.quote.created',
      summaryFa: `پیش‌فاکتور ${number} برای «${party.nameFa}» صادر شد.`,
      summaryEn: `Quote ${number} created for ${party.nameEn}.`,
    });
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'finance.quote.created',
    entityType: 'quote',
    entityId: quoteId,
    afterJson: { number, partyId: party.id, totalCents },
    ipAddress,
  });

  return getWorkspaceState(workspaceId);
}

export async function updateQuoteStatusRecord(
  auth: AuthContext,
  quoteId: string,
  status: Exclude<QuoteStatus, 'converted'>,
  ipAddress: string | null,
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;
  await assertQuoteAccess(workspaceId, auth, quoteId);
  const [quote] = await db
    .select()
    .from(financeQuotes)
    .where(
      and(
        eq(financeQuotes.workspaceId, workspaceId),
        eq(financeQuotes.id, quoteId),
      ),
    )
    .limit(1);

  if (!quote) throw new Error('Quote not found.');
  if (quote.status === 'converted') {
    throw new Error('Converted quotes cannot be modified.');
  }

  await db
    .update(financeQuotes)
    .set({ status })
    .where(
      and(
        eq(financeQuotes.workspaceId, workspaceId),
        eq(financeQuotes.id, quoteId),
      ),
    );

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'finance.quote.status_updated',
    entityType: 'quote',
    entityId: quoteId,
    beforeJson: { status: quote.status },
    afterJson: { status },
    ipAddress,
  });

  if (status === 'sent' && quote.status !== 'sent') {
    void (async () => {
      try {
        const [[ws], [party]] = await Promise.all([
          db
            .select({
              nameFa: workspaces.nameFa,
              nameEn: workspaces.nameEn,
              businessLegalName: workspaces.businessLegalName,
              locale: workspaces.locale,
              currency: workspaces.currency,
            })
            .from(workspaces)
            .where(eq(workspaces.id, workspaceId))
            .limit(1),
          db
            .select({
              email: parties.email,
              nameFa: parties.nameFa,
              nameEn: parties.nameEn,
            })
            .from(parties)
            .where(
              and(eq(parties.workspaceId, workspaceId), eq(parties.id, quote.partyId)),
            )
            .limit(1),
        ]);
        if (!ws || !party?.email || !party.email.includes('@')) return;
        const wsLocale = ws.locale || 'en';
        const isFa = wsLocale === 'fa';
        const fxSnap = await getWorkspaceFxRates(workspaceId);
        const cur: CurrencyCode = isSupportedCurrency(ws.currency) ? ws.currency : 'USD';
        const rate = fxSnap.rates[cur] ?? 1;
        const billedAmt = (quote.totalCents / 100) * rate;
        const totalFormatted = `${billedAmt.toLocaleString(isFa ? 'fa-IR' : 'en-US', {
          minimumFractionDigits: cur === 'IRT' ? 0 : 2,
          maximumFractionDigits: cur === 'IRT' ? 0 : 2,
        })} ${cur}`;
        const wsName =
          ws.businessLegalName?.trim() ||
          (isFa ? ws.nameFa || ws.nameEn : ws.nameEn || ws.nameFa);
        await sendQuoteSentEmail({
          toEmail: party.email,
          customerName: isFa ? party.nameFa || party.nameEn : party.nameEn || party.nameFa,
          quoteNumber: quote.number,
          totalFormatted,
          validUntilText: quote.validUntil
            ? quote.validUntil.toISOString().slice(0, 10)
            : null,
          workspaceName: wsName,
          locale: wsLocale,
        });
      } catch {
        // Never block quote status updates on email errors
      }
    })();
  }

  return getWorkspaceState(workspaceId);
}

export async function updateQuoteDetailsRecord(
  auth: AuthContext,
  quoteId: string,
  input: {
    partyId?: string;
    status?: Exclude<QuoteStatus, 'converted'>;
    lines?: Array<{
      description: string;
      quantity: number;
      unitPriceUsd: number;
      itemId?: string;
    }>;
    validUntil?: string;
    notes?: string;
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;
  await assertQuoteAccess(workspaceId, auth, quoteId);
  if (input.partyId) {
    await assertPartyAccess(workspaceId, auth, input.partyId);
  }

  await db.transaction(async (tx) => {
    const [ws] = await tx
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);
    const [quote] = await tx
      .select()
      .from(financeQuotes)
      .where(and(eq(financeQuotes.workspaceId, workspaceId), eq(financeQuotes.id, quoteId)))
      .limit(1);
    if (!ws || !quote) throw new Error('Quote not found.');
    if (quote.status === 'converted') {
      throw new Error('Converted quotes cannot be edited.');
    }

    const targetPartyId = input.partyId?.trim() || quote.partyId;
    const [party] = await tx
      .select()
      .from(parties)
      .where(and(eq(parties.workspaceId, workspaceId), eq(parties.id, targetPartyId)))
      .limit(1);
    if (!party) throw new Error('Selected customer not found.');

    const updates: Record<string, unknown> = {
      partyId: party.id,
    };

    if (input.status) {
      updates.status = input.status;
    }
    if (input.notes !== undefined) {
      updates.notes = input.notes.trim() || null;
    }
    if (input.validUntil !== undefined && input.validUntil.trim()) {
      const parsedDate = new Date(input.validUntil);
      if (!Number.isNaN(parsedDate.getTime())) {
        updates.validUntil = parsedDate;
      }
    }

    if (input.lines && input.lines.length > 0) {
      const normalizedLines = input.lines.map((l) => ({
        description: l.description.trim(),
        quantity: Math.max(1, Math.round(l.quantity)),
        unitPriceCents: toCents(l.unitPriceUsd),
        itemId: l.itemId?.trim() || undefined,
      }));
      const linesTotalCents = normalizedLines.reduce(
        (sum, l) => sum + l.quantity * l.unitPriceCents,
        0,
      );
      const baseTaxBps =
        typeof ws.defaultTaxRateBps === 'number' &&
        ws.defaultTaxRateBps >= 0 &&
        ws.defaultTaxRateBps <= 5000
          ? Math.round(ws.defaultTaxRateBps)
          : ws.countryPack === 'pack-ir-essentials'
            ? 1000
            : 850;
      const taxRes = resolveInternationalTax({
        workspaceCountryCode: ws.countryCode,
        workspaceDefaultTaxRateBps: baseTaxBps,
        partyTaxId: party.taxId,
        partyCountryCode: party.taxCountryCode,
        partyTaxExemptReason: party.taxExemptReason,
      });
      const { subtotalCents, taxCents, totalCents } = computeTaxBreakdownCents(
        linesTotalCents,
        taxRes.effectiveTaxRateBps,
        Boolean(ws.taxInclusive),
      );
      updates.lines = normalizedLines;
      updates.subtotalCents = subtotalCents;
      updates.taxRateBps = taxRes.effectiveTaxRateBps;
      updates.taxCents = taxCents;
      updates.totalCents = totalCents;
      updates.taxTreatment = taxRes.treatment;
      updates.taxExemptNote = taxRes.legalNoteEn;
      updates.customerTaxId = party.taxId ?? null;
      updates.customerCountryCode = party.taxCountryCode ?? null;
    }

    await tx
      .update(financeQuotes)
      .set(updates)
      .where(and(eq(financeQuotes.workspaceId, workspaceId), eq(financeQuotes.id, quoteId)));

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'quote',
      entityId: quoteId,
      actorType: 'USER',
      actorNameFa: auth.fullName,
      actorNameEn: auth.fullName,
      eventName: 'finance.quote.updated',
      summaryFa: `پیش‌فاکتور ${quote.number} ویرایش و به‌روزرسانی شد.`,
      summaryEn: `Quote ${quote.number} updated.`,
    });
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'finance.quote.updated',
    entityType: 'quote',
    entityId: quoteId,
    ipAddress,
  });

  return getWorkspaceState(workspaceId);
}

export async function convertQuoteToOrderTransactional(
  auth: AuthContext,
  quoteId: string,
  ipAddress: string | null,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice; orderId: string }> {
  const workspaceId = auth.workspaceId;
  await assertQuoteAccess(workspaceId, auth, quoteId);
  let cascade: CascadeNotice | null = null;
  let createdOrderId = '';
  let createdOrderNumber = '';

  await db.transaction(async (tx) => {
    const [quote] = await tx
      .select()
      .from(financeQuotes)
      .where(and(eq(financeQuotes.workspaceId, workspaceId), eq(financeQuotes.id, quoteId)))
      .limit(1);
    if (!quote) throw new Error('Quote not found.');
    if (quote.status === 'converted') {
      throw new Error('Quote has already been converted.');
    }

    const [party] = await tx
      .select()
      .from(parties)
      .where(and(eq(parties.workspaceId, workspaceId), eq(parties.id, quote.partyId)))
      .limit(1);
    if (!party) throw new Error('Quote customer not found.');

    const whRows = await tx
      .select({ id: warehouses.id, isDefault: warehouses.isDefault })
      .from(warehouses)
      .where(eq(warehouses.workspaceId, workspaceId));
    const defaultWh = whRows.find((w) => w.isDefault)?.id ?? whRows[0]?.id ?? null;

    const existingOrders = await tx
      .select({ id: salesOrders.id })
      .from(salesOrders)
      .where(eq(salesOrders.workspaceId, workspaceId));
    const orderNumber = `ORD-${new Date().getFullYear()}-${String(101 + existingOrders.length).padStart(4, '0')}`;
    const orderId = uid('ord');

    await tx.insert(salesOrders).values({
      id: orderId,
      workspaceId,
      number: orderNumber,
      partyId: party.id,
      warehouseId: defaultWh,
      status: 'draft',
      lines: quote.lines.map((l) => ({
        itemId: l.itemId,
        description: l.description,
        quantity: l.quantity,
        unitPriceCents: l.unitPriceCents,
      })),
      subtotalCents: quote.subtotalCents,
      taxRateBps: quote.taxRateBps,
      taxCents: quote.taxCents,
      totalCents: quote.totalCents,
      ownerUserId: quote.ownerUserId ?? party.ownerUserId ?? auth.userId,
    });

    await tx
      .update(financeQuotes)
      .set({
        status: 'converted',
        notes: quote.notes
          ? `${quote.notes}\n[${orderNumber}]`
          : `[${orderNumber}]`,
      })
      .where(and(eq(financeQuotes.workspaceId, workspaceId), eq(financeQuotes.id, quote.id)));

    const linkedDeals = await tx
      .select({ id: crmDeals.id, linkedOrderId: crmDeals.linkedOrderId })
      .from(crmDeals)
      .where(
        and(
          eq(crmDeals.workspaceId, workspaceId),
          eq(crmDeals.linkedQuoteId, quote.id),
        ),
      );
    for (const d of linkedDeals) {
      if (!d.linkedOrderId) {
        await tx
          .update(crmDeals)
          .set({
            stage: 'won',
            probability: 100,
            linkedOrderId: orderId,
            updatedAt: new Date(),
          })
          .where(and(eq(crmDeals.workspaceId, workspaceId), eq(crmDeals.id, d.id)));
      }
    }

    if (party.roles.includes('lead')) {
      const nextRoles = Array.from(
        new Set([...party.roles.filter((r) => r !== 'lead'), 'customer']),
      );
      await tx
        .update(parties)
        .set({ roles: nextRoles, leadScore: Math.max(party.leadScore, 90) })
        .where(and(eq(parties.workspaceId, workspaceId), eq(parties.id, party.id)));
    }

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'quote',
      entityId: quote.id,
      actorType: 'EVENT_BUS',
      actorNameFa: 'گذرگاه رویداد هسته',
      actorNameEn: 'Core Event Bus',
      eventName: 'finance.quote.converted_to_order',
      summaryFa: `پیش‌فاکتور ${quote.number} به پیش‌نویس سفارش فروش ${orderNumber} تبدیل شد.`,
      summaryEn: `Quote ${quote.number} converted into draft sales order ${orderNumber}.`,
    });

    createdOrderId = orderId;
    createdOrderNumber = orderNumber;
    cascade = {
      id: uid('csc'),
      title: {
        fa: `پیش‌فاکتور ${quote.number} به سفارش ${orderNumber} تبدیل شد`,
        en: `Quote ${quote.number} converted to Order ${orderNumber}`,
      },
      reactions: [
        {
          fa: `فروش (Sales): پیش‌نویس سفارش ${orderNumber} با تمام اقلام آماده بررسی، ویرایش و تأیید است.`,
          en: `Sales: Draft order ${orderNumber} created with all line items ready for review & confirmation.`,
        },
      ],
    };
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'finance.quote.converted_to_order',
    entityType: 'quote',
    entityId: quoteId,
    afterJson: { orderId: createdOrderId, orderNumber: createdOrderNumber },
    ipAddress,
  });

  return {
    state: await getWorkspaceState(workspaceId),
    cascade: cascade!,
    orderId: createdOrderId,
  };
}

export async function convertQuoteToInvoiceTransactional(
  auth: AuthContext,
  quoteId: string,
  ipAddress: string | null,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice }> {
  const workspaceId = auth.workspaceId;
  await assertQuoteAccess(workspaceId, auth, quoteId);
  let cascade: CascadeNotice | null = null;
  let createdInvoiceId = '';
  let createdInvoiceNumber = '';

  await db.transaction(async (tx) => {
    const [ws] = await tx
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);
    if (!ws) throw new Error('Workspace not found.');

    const [finMod] = await tx
      .select()
      .from(workspaceModules)
      .where(
        and(
          eq(workspaceModules.workspaceId, workspaceId),
          eq(workspaceModules.moduleId, 'finance'),
        ),
      )
      .limit(1);
    const financeEnabled = !finMod || finMod.enabled;

    const [quote] = await tx
      .select()
      .from(financeQuotes)
      .where(
        and(
          eq(financeQuotes.workspaceId, workspaceId),
          eq(financeQuotes.id, quoteId),
        ),
      )
      .limit(1);
    if (!quote) throw new Error('Quote not found.');
    if (quote.status === 'converted') {
      throw new Error('Quote has already been converted to an invoice.');
    }

    const existingInvoices = await tx
      .select({ id: invoices.id })
      .from(invoices)
      .where(eq(invoices.workspaceId, workspaceId));
    const seq = String(101 + existingInvoices.length).padStart(4, '0');
    const year = new Date().getFullYear();
    const invPrefix = ws.invoicePrefix?.trim() || 'INV';
    const invoiceNumber = `${invPrefix}-${year}-${seq}`;
    const invoiceId = uid('inv');
    const now = new Date();
    const paymentTermsDays =
      typeof ws.defaultPaymentTermsDays === 'number' && ws.defaultPaymentTermsDays >= 0
        ? ws.defaultPaymentTermsDays
        : 15;
    const dueDate = new Date(now.getTime() + paymentTermsDays * 86400_000);

    const [quoteParty] = await tx
      .select({
        preferredCurrency: parties.preferredCurrency,
        taxId: parties.taxId,
        taxCountryCode: parties.taxCountryCode,
        taxExemptReason: parties.taxExemptReason,
        ownerUserId: parties.ownerUserId,
      })
      .from(parties)
      .where(
        and(eq(parties.workspaceId, workspaceId), eq(parties.id, quote.partyId)),
      )
      .limit(1);
    const fxSnap = await getWorkspaceFxRates(workspaceId, tx);
    const invCurrency = isSupportedCurrency(quoteParty?.preferredCurrency)
      ? quoteParty.preferredCurrency
      : isSupportedCurrency(ws.currency)
        ? ws.currency
        : 'USD';

    const fallbackTaxRes = resolveInternationalTax({
      workspaceCountryCode: ws.countryCode,
      workspaceDefaultTaxRateBps: quote.taxRateBps,
      partyTaxId: quoteParty?.taxId,
      partyCountryCode: quoteParty?.taxCountryCode,
      partyTaxExemptReason: quoteParty?.taxExemptReason,
    });

    await tx.insert(invoices).values({
      id: invoiceId,
      workspaceId,
      number: invoiceNumber,
      partyId: quote.partyId,
      orderId: null,
      projectId: null,
      quoteId: quote.id,
      status: 'unpaid',
      subtotalCents: quote.subtotalCents,
      taxRateBps: quote.taxRateBps,
      taxCents: quote.taxCents,
      totalCents: quote.totalCents,
      paidCents: 0,
      countryPack: ws.countryPack,
      currencyCode: invCurrency,
      fxRateMicros: rateToMicros(fxSnap.rates[invCurrency] ?? 1),
      fxGainLossCents: 0,
      taxTreatment: quote.taxTreatment ?? fallbackTaxRes.treatment,
      taxExemptNote: quote.taxExemptNote ?? fallbackTaxRes.legalNoteEn,
      customerTaxId: quote.customerTaxId ?? quoteParty?.taxId ?? null,
      customerCountryCode:
        quote.customerCountryCode ?? quoteParty?.taxCountryCode ?? null,
      ownerUserId: quote.ownerUserId ?? quoteParty?.ownerUserId ?? auth.userId,
      issuedAt: now,
      dueDate,
      paidAt: null,
    });

    await tx
      .update(financeQuotes)
      .set({ status: 'converted', linkedInvoiceId: invoiceId })
      .where(
        and(
          eq(financeQuotes.workspaceId, workspaceId),
          eq(financeQuotes.id, quote.id),
        ),
      );

    // Optional Double-Entry Journal: only when Finance/Accounting module is enabled
    if (financeEnabled) {
      const entryId = uid('jrn');
      await tx.insert(journalEntries).values({
        id: entryId,
        workspaceId,
        reference: invoiceNumber,
        descriptionFa: `صدور فاکتور ${invoiceNumber} از پیش‌فاکتور ${quote.number}`,
        descriptionEn: `Invoice ${invoiceNumber} converted from quote ${quote.number}`,
      });

      const linesToInsert: Array<typeof journalLines.$inferInsert> = [
        {
          id: uid('jln'),
          workspaceId,
          entryId,
          accountCode: '1100',
          accountNameFa: 'حساب‌های دریافتنی تجاری',
          accountNameEn: 'Accounts Receivable',
          debitCents: quote.totalCents,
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
          creditCents: quote.subtotalCents,
        },
      ];
      if (quote.taxCents > 0) {
        linesToInsert.push({
          id: uid('jln'),
          workspaceId,
          entryId,
          accountCode: '2150',
          accountNameFa: 'مالیات بر ارزش افزوده پرداختنی',
          accountNameEn: 'VAT / Tax Payable',
          debitCents: 0,
          creditCents: quote.taxCents,
        });
      }
      await tx.insert(journalLines).values(linesToInsert);
    }

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'invoice',
      entityId: invoiceId,
      actorType: 'EVENT_BUS',
      actorNameFa: 'گذرگاه رویداد هسته',
      actorNameEn: 'Core Event Bus',
      eventName: 'finance.quote.converted',
      summaryFa: financeEnabled
        ? `پیش‌فاکتور ${quote.number} به فاکتور ${invoiceNumber} تبدیل و سند دوبل ثبت شد.`
        : `پیش‌فاکتور ${quote.number} به فاکتور تجاری ${invoiceNumber} تبدیل شد.`,
      summaryEn: financeEnabled
        ? `Quote ${quote.number} converted to ${invoiceNumber} with balanced ledger entry.`
        : `Quote ${quote.number} converted to commercial invoice ${invoiceNumber}.`,
    });

    createdInvoiceId = invoiceId;
    createdInvoiceNumber = invoiceNumber;
    cascade = {
      id: uid('csc'),
      title: {
        fa: `تبدیل پیش‌فاکتور ${quote.number} ← فاکتور ${invoiceNumber}`,
        en: `Quote ${quote.number} converted -> Invoice ${invoiceNumber}`,
      },
      reactions: [
        {
          fa: `فاکتور ${invoiceNumber} با نرخ مالیات ${(quote.taxRateBps / 100).toFixed(1)}% ایجاد شد.`,
          en: `Invoice ${invoiceNumber} issued with ${(quote.taxRateBps / 100).toFixed(1)}% tax.`,
        },
        {
          fa: 'سند حسابداری دوبل متوازن در دفتر کل ثبت گردید (۱۱۰‌۰ / ۴۰۰۰ / ۲۱۵۰).',
          en: 'Balanced Double-Entry Journal posted (1100 AR / 4000 Revenue / 2150 Tax).',
        },
      ],
    };
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'finance.quote.converted',
    entityType: 'invoice',
    entityId: createdInvoiceId,
    afterJson: { quoteId, invoiceNumber: createdInvoiceNumber },
    ipAddress,
  });

  return { state: await getWorkspaceState(workspaceId), cascade: cascade! };
}

export async function createManualInvoiceTransactional(
  auth: AuthContext,
  input: {
    partyId: string;
    ownerUserId?: string | null;
    lines: Array<{
      description: string;
      quantity: number;
      unitPriceUsd: number;
      itemId?: string;
    }>;
    dueDate?: string;
    notes?: string;
    markPaidImmediately?: boolean;
  },
  ipAddress: string | null,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice }> {
  const workspaceId = auth.workspaceId;
  await assertPartyAccess(workspaceId, auth, input.partyId);

  let cascade: CascadeNotice | null = null;
  let createdInvoiceId = '';
  let createdInvoiceNumber = '';

  await db.transaction(async (tx) => {
    const [ws] = await tx
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);
    if (!ws) throw new Error('Workspace not found.');

    const [party] = await tx
      .select()
      .from(parties)
      .where(
        and(eq(parties.workspaceId, workspaceId), eq(parties.id, input.partyId)),
      )
      .limit(1);
    if (!party) throw new Error('Party not found.');

    const explicitOwner =
      input.ownerUserId !== undefined
        ? await resolveAssignedOwner(workspaceId, auth, input.ownerUserId)
        : null;
    const resolvedOwnerUserId = explicitOwner
      ? explicitOwner.ownerUserId
      : auth.dataScope === 'own'
        ? auth.userId
        : (party.ownerUserId ?? auth.userId);

    const storedLines = input.lines.map((l) => ({
      description: l.description.trim(),
      quantity: Math.max(1, Math.round(l.quantity)),
      unitPriceCents: toCents(l.unitPriceUsd),
      itemId: l.itemId?.trim() || undefined,
    }));

    const enteredCents = storedLines.reduce(
      (sum, l) => sum + l.quantity * l.unitPriceCents,
      0,
    );
    if (enteredCents <= 0) {
      throw new Error('Invoice total must be greater than zero.');
    }

    const taxResolution = resolveInternationalTax({
      workspaceCountryCode: ws.countryCode,
      workspaceDefaultTaxRateBps: resolveTaxRateBps(ws),
      partyTaxId: party.taxId,
      partyCountryCode: party.taxCountryCode,
      partyTaxExemptReason: party.taxExemptReason,
    });
    const taxRateBps = taxResolution.effectiveTaxRateBps;
    const { subtotalCents, taxCents, totalCents } = computeTaxBreakdownCents(
      enteredCents,
      taxRateBps,
      Boolean(ws.taxInclusive),
    );

    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext(${`${workspaceId}:invoice_num`}))`,
    );
    const existingInvoices = await tx
      .select({ id: invoices.id })
      .from(invoices)
      .where(eq(invoices.workspaceId, workspaceId));
    const seq = String(101 + existingInvoices.length).padStart(4, '0');
    const year = new Date().getFullYear();
    const invPrefix = ws.invoicePrefix?.trim() || 'INV';
    const invoiceNumber = `${invPrefix}-${year}-${seq}`;
    const invoiceId = uid('inv');
    const now = new Date();
    const paymentTermsDays =
      typeof ws.defaultPaymentTermsDays === 'number' &&
      ws.defaultPaymentTermsDays >= 0
        ? ws.defaultPaymentTermsDays
        : 15;
    const parsedDue = input.dueDate ? new Date(input.dueDate) : null;
    const dueDate =
      parsedDue && !Number.isNaN(parsedDue.getTime())
        ? parsedDue
        : new Date(now.getTime() + paymentTermsDays * 86400_000);

    const fxSnap = await getWorkspaceFxRates(workspaceId, tx);
    const invCurrency = isSupportedCurrency(party.preferredCurrency)
      ? party.preferredCurrency
      : isSupportedCurrency(ws.currency)
        ? ws.currency
        : 'USD';

    const markPaid = Boolean(input.markPaidImmediately);

    await tx.insert(invoices).values({
      id: invoiceId,
      workspaceId,
      number: invoiceNumber,
      partyId: party.id,
      orderId: null,
      projectId: null,
      quoteId: null,
      status: markPaid ? 'paid' : 'unpaid',
      subtotalCents,
      taxRateBps,
      taxCents,
      totalCents,
      paidCents: markPaid ? totalCents : 0,
      countryPack: ws.countryPack,
      currencyCode: invCurrency,
      fxRateMicros: rateToMicros(fxSnap.rates[invCurrency] ?? 1),
      fxGainLossCents: 0,
      taxTreatment: taxResolution.treatment,
      taxExemptNote: taxResolution.legalNoteEn,
      customerTaxId: party.taxId ?? null,
      customerCountryCode: party.taxCountryCode ?? null,
      lines: storedLines,
      notes: input.notes?.trim() || null,
      ownerUserId: resolvedOwnerUserId,
      issuedAt: now,
      dueDate,
      paidAt: markPaid ? now : null,
    });

    // Balanced Double-Entry Journal: Dr 1100 AR / Cr 4000 Revenue [+ Cr 2150 Tax]
    const entryId = uid('jrn');
    await tx.insert(journalEntries).values({
      id: entryId,
      workspaceId,
      reference: invoiceNumber,
      descriptionFa: `صدور فاکتور مستقیم ${invoiceNumber} برای «${party.nameFa}»`,
      descriptionEn: `Standalone invoice ${invoiceNumber} issued for ${party.nameEn}`,
    });

    const linesToInsert: Array<typeof journalLines.$inferInsert> = [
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
      linesToInsert.push({
        id: uid('jln'),
        workspaceId,
        entryId,
        accountCode: '2150',
        accountNameFa: 'مالیات بر ارزش افزوده پرداختنی',
        accountNameEn: 'VAT / Tax Payable',
        debitCents: 0,
        creditCents: taxCents,
      });
    }
    await tx.insert(journalLines).values(linesToInsert);

    if (markPaid) {
      await tx.insert(invoicePayments).values({
        id: uid('pay'),
        workspaceId,
        invoiceId,
        amountCents: totalCents,
        method: 'bank_transfer',
        reference: `PAY-${invoiceNumber}`,
        note: 'Paid on invoice issuance',
        paidAt: now,
      });

      const payEntryId = uid('jrn');
      await tx.insert(journalEntries).values({
        id: payEntryId,
        workspaceId,
        reference: `PAY-${invoiceNumber}`,
        descriptionFa: `تسویه فوری فاکتور ${invoiceNumber}`,
        descriptionEn: `Immediate settlement for invoice ${invoiceNumber}`,
      });
      await tx.insert(journalLines).values([
        {
          id: uid('jln'),
          workspaceId,
          entryId: payEntryId,
          accountCode: '1010',
          accountNameFa: 'موجودی نقد و بانک',
          accountNameEn: 'Cash & Bank',
          debitCents: totalCents,
          creditCents: 0,
        },
        {
          id: uid('jln'),
          workspaceId,
          entryId: payEntryId,
          accountCode: '1100',
          accountNameFa: 'حساب‌های دریافتنی تجاری',
          accountNameEn: 'Accounts Receivable',
          debitCents: 0,
          creditCents: totalCents,
        },
      ]);

      await tx
        .update(parties)
        .set({ lifetimeValueCents: party.lifetimeValueCents + totalCents })
        .where(
          and(eq(parties.workspaceId, workspaceId), eq(parties.id, party.id)),
        );
    }

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'invoice',
      entityId: invoiceId,
      actorType: 'USER',
      actorNameFa: auth.fullName,
      actorNameEn: auth.fullName,
      eventName: 'finance.invoice.created_manual',
      summaryFa: `فاکتور مستقیم ${invoiceNumber} برای «${party.nameFa}» صادر و سند دوبل ثبت شد.`,
      summaryEn: `Standalone invoice ${invoiceNumber} issued for ${party.nameEn} with balanced journal.`,
    });

    createdInvoiceId = invoiceId;
    createdInvoiceNumber = invoiceNumber;
    cascade = {
      id: uid('csc'),
      title: {
        fa: `فاکتور ${invoiceNumber} با موفقیت صادر شد`,
        en: `Invoice ${invoiceNumber} issued successfully`,
      },
      reactions: [
        {
          fa: `فاکتور مستقیم ${invoiceNumber} با ${storedLines.length} ردیف ثبت شد.`,
          en: `Standalone invoice ${invoiceNumber} created with ${storedLines.length} line item(s).`,
        },
        {
          fa: markPaid
            ? 'سند فروش و تسویه در دفتر کل ثبت و ارزش کل مشتری به‌روزرسانی شد.'
            : 'سند حسابداری دوبل (دریافتنی / درآمد) در دفتر کل ثبت شد.',
          en: markPaid
            ? 'Double-entry revenue & settlement posted; customer LTV updated.'
            : 'Balanced double-entry journal (AR / Revenue) posted to General Ledger.',
        },
      ],
    };
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'finance.invoice.manual_created',
    entityType: 'invoice',
    entityId: createdInvoiceId,
    afterJson: { invoiceNumber: createdInvoiceNumber },
    ipAddress,
  });

  return { state: await getWorkspaceState(workspaceId), cascade: cascade! };
}

export async function recordPartialInvoicePaymentTransactional(
  auth: AuthContext,
  invoiceId: string,
  input: {
    amountUsd: number;
    method: PaymentMethod;
    reference?: string;
    note?: string;
  },
  ipAddress: string | null,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice }> {
  const workspaceId = auth.workspaceId;
  await assertInvoiceAccess(workspaceId, auth, invoiceId);
  const amountCents = toCents(input.amountUsd);
  if (amountCents <= 0) {
    throw new Error('Payment amount must be greater than zero.');
  }

  let cascade: CascadeNotice | null = null;
  let paymentRef = '';

  await db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext(${`${workspaceId}:invoice_pay:${invoiceId}`}))`,
    );
    const [inv] = await tx
      .select()
      .from(invoices)
      .where(
        and(eq(invoices.workspaceId, workspaceId), eq(invoices.id, invoiceId)),
      )
      .limit(1);
    if (!inv) throw new Error('Invoice not found.');

    const currentPaidCents =
      inv.status === 'paid' && inv.paidCents === 0
        ? inv.totalCents
        : inv.paidCents;
    const creditedCents = inv.creditedCents ?? 0;
    const netTargetCents = Math.max(0, inv.totalCents - creditedCents);
    const remainingCents = Math.max(0, netTargetCents - currentPaidCents);
    if (inv.status === 'credited' || remainingCents <= 0) {
      throw new Error('Invoice is already fully paid.');
    }
    if (amountCents > remainingCents) {
      throw new Error('Payment amount exceeds remaining invoice balance.');
    }

    const now = new Date();
    const existingPayments = await tx
      .select({ id: invoicePayments.id })
      .from(invoicePayments)
      .where(
        and(
          eq(invoicePayments.workspaceId, workspaceId),
          eq(invoicePayments.invoiceId, invoiceId),
        ),
      );
    paymentRef =
      input.reference?.trim() ||
      `${inv.number.replace('INV-', 'PAY-')}-${existingPayments.length + 1}`;

    await tx.insert(invoicePayments).values({
      id: uid('pay'),
      workspaceId,
      invoiceId,
      amountCents,
      method: input.method,
      reference: paymentRef,
      note: input.note?.trim() || null,
      paidAt: now,
    });

    const nextPaidCents = currentPaidCents + amountCents;
    const isFullyPaid = nextPaidCents >= netTargetCents;
    const nextStatus = isFullyPaid ? 'paid' : 'partial';

    const fxSnap = await getWorkspaceFxRates(workspaceId, tx);
    const invCurrency = isSupportedCurrency(inv.currencyCode)
      ? inv.currencyCode
      : null;
    const fxGainLossCents =
      invCurrency && invCurrency !== 'USD' && inv.fxRateMicros
        ? computeRealizedFxGainLossCents({
            settledAmountUsdCents: amountCents,
            issueRatePerUsd: microsToRate(inv.fxRateMicros),
            settlementRatePerUsd: fxSnap.rates[invCurrency] ?? 1,
          })
        : 0;

    const updatedInvoiceRows = await tx
      .update(invoices)
      .set({
        paidCents: nextPaidCents,
        status: nextStatus,
        fxGainLossCents: (inv.fxGainLossCents ?? 0) + fxGainLossCents,
        paidAt: isFullyPaid ? now : inv.paidAt,
      })
      .where(
        and(
          eq(invoices.workspaceId, workspaceId),
          eq(invoices.id, invoiceId),
          sql`${invoices.status} <> 'credited'`,
          sql`GREATEST(0, ${invoices.totalCents} - COALESCE(${invoices.creditedCents}, 0) - ${invoices.paidCents}) >= ${amountCents}`,
        ),
      )
      .returning({ id: invoices.id });
    if (updatedInvoiceRows.length === 0) {
      throw new Error('Payment amount exceeds remaining invoice balance.');
    }

    if (isFullyPaid && inv.orderId) {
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

    if (isFullyPaid) {
      await tx
        .update(contractMilestones)
        .set({ status: 'paid' })
        .where(
          and(
            eq(contractMilestones.workspaceId, workspaceId),
            eq(contractMilestones.invoiceId, inv.id),
          ),
        );
    }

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
          lifetimeValueCents: party.lifetimeValueCents + amountCents,
        })
        .where(
          and(eq(parties.workspaceId, workspaceId), eq(parties.id, party.id)),
        );
    }

    const [finModPay] = await tx
      .select({ enabled: workspaceModules.enabled })
      .from(workspaceModules)
      .where(
        and(
          eq(workspaceModules.workspaceId, workspaceId),
          eq(workspaceModules.moduleId, 'finance'),
        ),
      )
      .limit(1);
    const financeEnabledPay = !finModPay || finModPay.enabled;

    if (financeEnabledPay) {
      // Balanced Double-Entry Journal: Dr 1010 Cash / Cr 1100 AR (+ 4200 FX Gain / 5900 FX Loss if applicable)
      const entryId = uid('jrn');
      await tx.insert(journalEntries).values({
        id: entryId,
        workspaceId,
        reference: paymentRef,
        descriptionFa: isFullyPaid
          ? `تسویه کامل فاکتور ${inv.number} (${paymentRef})`
          : `دریافت علی‌الحساب فاکتور ${inv.number} (${paymentRef})`,
        descriptionEn: isFullyPaid
          ? `Full settlement for ${inv.number} (${paymentRef})`
          : `Partial payment received for ${inv.number} (${paymentRef})`,
      });

      const cashDebitCents = Math.max(0, amountCents + fxGainLossCents);
      const paymentJournalLines: Array<typeof journalLines.$inferInsert> = [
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
          creditCents: amountCents,
        },
      ];
      if (fxGainLossCents > 0) {
        paymentJournalLines.push({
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
        const fxLossCents = amountCents - cashDebitCents;
        if (fxLossCents > 0) {
          paymentJournalLines.push({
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
      await tx.insert(journalLines).values(paymentJournalLines);
    }

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'invoice',
      entityId: invoiceId,
      actorType: 'EVENT_BUS',
      actorNameFa: 'گذرگاه رویداد هسته',
      actorNameEn: 'Core Event Bus',
      eventName: isFullyPaid
        ? 'finance.invoice.paid'
        : 'finance.invoice.partial_payment',
      summaryFa: isFullyPaid
        ? `فاکتور ${inv.number} با پرداخت ${paymentRef} به طور کامل تسویه شد.`
        : `پرداخت جزئی ${paymentRef} برای فاکتور ${inv.number} ثبت و سند بانکی صادر شد.`,
      summaryEn: isFullyPaid
        ? `Invoice ${inv.number} fully settled via ${paymentRef}.`
        : `Partial payment ${paymentRef} recorded for ${inv.number} and posted to cash ledger.`,
    });

    cascade = {
      id: uid('csc'),
      title: {
        fa: isFullyPaid
          ? `تسویه کامل فاکتور ${inv.number}`
          : `ثبت پرداخت جزئی برای ${inv.number}`,
        en: isFullyPaid
          ? `Invoice ${inv.number} settled in full`
          : `Partial payment recorded for ${inv.number}`,
      },
      reactions: [
        {
          fa: `سند بانکی ${paymentRef} در دفتر کل ثبت شد (بدهکار ۱۰۱۰ بانک / بستانکار ۱۱۰۰ دریافتنی).`,
          en: `Cash journal ${paymentRef} posted (Dr 1010 Cash / Cr 1100 AR).`,
        },
        {
          fa: 'ارزش چرخه عمر مشتری (LTV) در CRM به صورت خودکار به‌روزرسانی شد.',
          en: 'Customer Lifetime Value (LTV) automatically incremented in CRM.',
        },
      ],
    };
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'finance.payment.recorded',
    entityType: 'invoice',
    entityId: invoiceId,
    afterJson: { amountCents, method: input.method, reference: paymentRef },
    ipAddress,
  });

  return { state: await getWorkspaceState(workspaceId), cascade: cascade! };
}

async function resolveAccountInfo(
  workspaceId: string,
  code: string,
  txDb: Pick<typeof db, 'select'> = db,
) {
  const [found] = await txDb
    .select()
    .from(ledgerAccounts)
    .where(
      and(
        eq(ledgerAccounts.workspaceId, workspaceId),
        eq(ledgerAccounts.code, code),
      ),
    )
    .limit(1);
  if (found) {
    return {
      code: found.code,
      nameFa: found.nameFa,
      nameEn: found.nameEn,
    };
  }
  const fallback = DEFAULT_LEDGER_ACCOUNTS.find((a) => a.code === code);
  return {
    code,
    nameFa: fallback?.name.fa ?? 'هزینه‌های عملیاتی',
    nameEn: fallback?.name.en ?? 'Operating Expense',
  };
}

export async function createExpenseRecord(
  auth: AuthContext,
  input: {
    vendorName: string;
    description: string;
    accountCode: string;
    projectId?: string | null;
    amountUsd: number;
    expenseDate?: string;
    receiptRef?: string;
    approveImmediately?: boolean;
  },
  ipAddress: string | null,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice | null }> {
  const workspaceId = auth.workspaceId;
  const amountCents = toCents(input.amountUsd);
  if (amountCents <= 0) {
    throw new Error('Expense amount must be greater than zero.');
  }

  let validProjectId: string | null = null;
  if (input.projectId) {
    const [prj] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(
        and(
          eq(projects.workspaceId, workspaceId),
          eq(projects.id, input.projectId),
        ),
      )
      .limit(1);
    if (!prj) throw new Error('Project not found.');
    validProjectId = prj.id;
  }

  const account = await resolveAccountInfo(workspaceId, input.accountCode);
  const existing = await db
    .select({ id: financeExpenses.id })
    .from(financeExpenses)
    .where(eq(financeExpenses.workspaceId, workspaceId));
  const seq = String(101 + existing.length).padStart(4, '0');
  const year = new Date().getFullYear();
  const number = `EXP-${year}-${seq}`;
  const expenseId = uid('exp');

  const parsedDate = input.expenseDate ? new Date(input.expenseDate) : new Date();
  const safeDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
  const shouldApprove =
    Boolean(input.approveImmediately) &&
    hasEffectivePermission(auth, 'finance:pay');
  let cascade: CascadeNotice | null = null;

  await db.transaction(async (tx) => {
    await tx.insert(financeExpenses).values({
      id: expenseId,
      workspaceId,
      number,
      vendorName: input.vendorName.trim(),
      description: input.description.trim(),
      accountCode: account.code,
      projectId: validProjectId,
      amountCents,
      status: shouldApprove ? 'approved' : 'pending',
      expenseDate: safeDate,
      receiptRef: input.receiptRef?.trim() || null,
      createdByName: auth.fullName,
      approvedAt: shouldApprove ? new Date() : null,
    });

    if (shouldApprove) {
      const entryId = uid('jrn');
      await tx.insert(journalEntries).values({
        id: entryId,
        workspaceId,
        reference: number,
        descriptionFa: `تأیید و ثبت هزینه ${number} — ${input.vendorName.trim()}`,
        descriptionEn: `Approved expense ${number} — ${input.vendorName.trim()}`,
      });
      await tx.insert(journalLines).values([
        {
          id: uid('jln'),
          workspaceId,
          entryId,
          accountCode: account.code,
          accountNameFa: account.nameFa,
          accountNameEn: account.nameEn,
          debitCents: amountCents,
          creditCents: 0,
        },
        {
          id: uid('jln'),
          workspaceId,
          entryId,
          accountCode: '1010',
          accountNameFa: 'نقد و بانک عملیاتی',
          accountNameEn: 'Operating Cash & Bank',
          debitCents: 0,
          creditCents: amountCents,
        },
      ]);

      cascade = {
        id: uid('csc'),
        title: {
          fa: `ثبت و تأیید هزینه ${number} در دفتر کل`,
          en: `Expense ${number} approved & posted to ledger`,
        },
        reactions: [
          {
            fa: `سند هزینه ${number} ثبت شد (بدهکار ${account.code} / بستانکار ۱۰۱۰ بانک).`,
            en: `Balanced journal posted (Dr ${account.code} / Cr 1010 Cash).`,
          },
        ],
      };
    }

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'expense',
      entityId: expenseId,
      actorType: 'USER',
      actorNameFa: auth.fullName,
      actorNameEn: auth.fullName,
      eventName: shouldApprove
        ? 'finance.expense.approved'
        : 'finance.expense.created',
      summaryFa: shouldApprove
        ? `هزینه ${number} (${input.vendorName.trim()}) تأیید و در دفتر کل ثبت شد.`
        : `درخواست هزینه ${number} (${input.vendorName.trim()}) ثبت و در انتظار تأیید است.`,
      summaryEn: shouldApprove
        ? `Expense ${number} (${input.vendorName.trim()}) approved and posted.`
        : `Expense ${number} (${input.vendorName.trim()}) submitted for approval.`,
    });
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: shouldApprove ? 'finance.expense.approved' : 'finance.expense.created',
    entityType: 'expense',
    entityId: expenseId,
    afterJson: { number, accountCode: account.code, amountCents, status: shouldApprove ? 'approved' : 'pending' },
    ipAddress,
  });

  return { state: await getWorkspaceState(workspaceId), cascade };
}

export async function updateExpenseStatusTransactional(
  auth: AuthContext,
  expenseId: string,
  decision: Exclude<ExpenseStatus, 'pending'>,
  ipAddress: string | null,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice | null }> {
  const workspaceId = auth.workspaceId;
  let cascade: CascadeNotice | null = null;

  await db.transaction(async (tx) => {
    const [exp] = await tx
      .select()
      .from(financeExpenses)
      .where(
        and(
          eq(financeExpenses.workspaceId, workspaceId),
          eq(financeExpenses.id, expenseId),
        ),
      )
      .limit(1);

    if (!exp) throw new Error('Expense not found.');
    if (exp.status !== 'pending') {
      throw new Error('Only pending expenses can be approved or rejected.');
    }

    const now = new Date();
    await tx
      .update(financeExpenses)
      .set({
        status: decision,
        approvedAt: decision === 'approved' ? now : null,
      })
      .where(
        and(
          eq(financeExpenses.workspaceId, workspaceId),
          eq(financeExpenses.id, expenseId),
        ),
      );

    if (decision === 'approved') {
      const account = await resolveAccountInfo(workspaceId, exp.accountCode, tx);
      const entryId = uid('jrn');
      await tx.insert(journalEntries).values({
        id: entryId,
        workspaceId,
        reference: exp.number,
        descriptionFa: `تأیید و ثبت هزینه ${exp.number} — ${exp.vendorName}`,
        descriptionEn: `Approved expense ${exp.number} — ${exp.vendorName}`,
      });
      await tx.insert(journalLines).values([
        {
          id: uid('jln'),
          workspaceId,
          entryId,
          accountCode: account.code,
          accountNameFa: account.nameFa,
          accountNameEn: account.nameEn,
          debitCents: exp.amountCents,
          creditCents: 0,
        },
        {
          id: uid('jln'),
          workspaceId,
          entryId,
          accountCode: '1010',
          accountNameFa: 'نقد و بانک عملیاتی',
          accountNameEn: 'Operating Cash & Bank',
          debitCents: 0,
          creditCents: exp.amountCents,
        },
      ]);

      await tx.insert(activities).values({
        id: uid('act'),
        workspaceId,
        entityType: 'expense',
        entityId: expenseId,
        actorType: 'EVENT_BUS',
        actorNameFa: 'گذرگاه رویداد هسته',
        actorNameEn: 'Core Event Bus',
        eventName: 'finance.expense.approved',
        summaryFa: `هزینه ${exp.number} تأیید شد ← سند هزینه در دفتر کل و صورت سود و زیان ثبت گردید.`,
        summaryEn: `Expense ${exp.number} approved -> double-entry expense journal posted.`,
      });

      cascade = {
        id: uid('csc'),
        title: {
          fa: `تأیید هزینه ${exp.number} و ثبت در دفتر کل`,
          en: `Expense ${exp.number} approved & posted`,
        },
        reactions: [
          {
            fa: `سند هزینه ثبت شد (بدهکار ${account.code} / بستانکار ۱۰۱۰ نقد و بانک).`,
            en: `Balanced journal posted (Dr ${account.code} / Cr 1010 Operating Cash).`,
          },
        ],
      };
    }
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: `finance.expense.${decision}`,
    entityType: 'expense',
    entityId: expenseId,
    afterJson: { decision },
    ipAddress,
  });

  return { state: await getWorkspaceState(workspaceId), cascade };
}

export async function deleteExpenseRecord(
  auth: AuthContext,
  expenseId: string,
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;
  const [exp] = await db
    .select()
    .from(financeExpenses)
    .where(
      and(
        eq(financeExpenses.workspaceId, workspaceId),
        eq(financeExpenses.id, expenseId),
      ),
    )
    .limit(1);

  if (!exp) throw new Error('Expense not found.');
  if (exp.status === 'approved') {
    throw new Error('Approved expenses posted to the ledger cannot be deleted.');
  }

  await db
    .delete(financeExpenses)
    .where(
      and(
        eq(financeExpenses.workspaceId, workspaceId),
        eq(financeExpenses.id, expenseId),
      ),
    );

  return getWorkspaceState(workspaceId);
}

export async function issueCreditNoteTransactional(
  auth: AuthContext,
  invoiceId: string,
  input: {
    amountUsd?: number;
    fullCredit?: boolean;
    reason: string;
  },
  ipAddress: string | null,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice }> {
  const workspaceId = auth.workspaceId;
  await assertInvoiceAccess(workspaceId, auth, invoiceId);
  const reason = input.reason.trim();
  if (!reason) {
    throw new Error('A credit note reason is required.');
  }

  let cascade: CascadeNotice | null = null;
  let createdCreditNoteId = '';
  let createdNumber = '';
  let totalCreditCents = 0;

  await db.transaction(async (tx) => {
    const [finMod] = await tx
      .select({ enabled: workspaceModules.enabled })
      .from(workspaceModules)
      .where(
        and(
          eq(workspaceModules.workspaceId, workspaceId),
          eq(workspaceModules.moduleId, 'finance'),
        ),
      )
      .limit(1);
    if (finMod && !finMod.enabled) {
      throw new Error('Finance module is disabled in this workspace.');
    }

    const [inv] = await tx
      .select()
      .from(invoices)
      .where(
        and(eq(invoices.workspaceId, workspaceId), eq(invoices.id, invoiceId)),
      )
      .limit(1);
    if (!inv) throw new Error('Invoice not found.');

    const prevCreditedCents = inv.creditedCents ?? 0;
    const maxCreditableCents = Math.max(0, inv.totalCents - prevCreditedCents);
    if (maxCreditableCents <= 0) {
      throw new Error('Invoice has already been fully credited.');
    }

    const currentPaidCents =
      inv.status === 'paid' && inv.paidCents === 0
        ? inv.totalCents
        : inv.paidCents;

    let creditTotalCents = input.fullCredit
      ? maxCreditableCents
      : toCents(input.amountUsd ?? 0);

    if (creditTotalCents <= 0) {
      throw new Error('Credit amount must be greater than zero.');
    }
    if (creditTotalCents > maxCreditableCents) {
      throw new Error('Credit amount exceeds remaining uncredited invoice balance.');
    }
    // Snap near-full credit to exact remaining cents to prevent 1-cent rounding dust
    if (maxCreditableCents - creditTotalCents <= 1 && input.fullCredit) {
      creditTotalCents = maxCreditableCents;
    }

    let creditSubtotalCents: number;
    let creditTaxCents: number;
    if (prevCreditedCents === 0 && creditTotalCents === inv.totalCents) {
      creditSubtotalCents = inv.subtotalCents;
      creditTaxCents = inv.taxCents;
    } else if (inv.totalCents > 0) {
      creditSubtotalCents = Math.round(
        (creditTotalCents * inv.subtotalCents) / inv.totalCents,
      );
      creditTaxCents = creditTotalCents - creditSubtotalCents;
    } else {
      creditSubtotalCents = creditTotalCents;
      creditTaxCents = 0;
    }

    // Determine how much reduces unpaid AR (1100) vs refunds cash already collected (1010)
    const arBeforeCents = Math.max(0, maxCreditableCents - currentPaidCents);
    const arReducedCents = Math.min(creditTotalCents, arBeforeCents);
    const refundCents = Math.max(0, creditTotalCents - arReducedCents);

    const existingNotes = await tx
      .select({ id: creditNotes.id })
      .from(creditNotes)
      .where(eq(creditNotes.workspaceId, workspaceId));
    const seq = String(101 + existingNotes.length).padStart(4, '0');
    const year = new Date().getFullYear();
    const number = `CN-${year}-${seq}`;
    const creditNoteId = uid('cn');
    const now = new Date();

    await tx.insert(creditNotes).values({
      id: creditNoteId,
      workspaceId,
      number,
      invoiceId: inv.id,
      partyId: inv.partyId,
      reason,
      subtotalCents: creditSubtotalCents,
      taxRateBps: inv.taxRateBps,
      taxCents: creditTaxCents,
      totalCents: creditTotalCents,
      refundCents,
      arReducedCents,
      createdByName: auth.fullName,
      issuedAt: now,
    });

    const nextCreditedCents = prevCreditedCents + creditTotalCents;
    const nextPaidCents = Math.max(0, currentPaidCents - refundCents);
    const netRemainingDueCents = Math.max(
      0,
      inv.totalCents - nextCreditedCents - nextPaidCents,
    );

    const nextStatus =
      nextCreditedCents >= inv.totalCents
        ? 'credited'
        : netRemainingDueCents === 0 && nextPaidCents > 0
          ? 'paid'
          : nextPaidCents > 0
            ? 'partial'
            : 'unpaid';

    await tx
      .update(invoices)
      .set({
        creditedCents: nextCreditedCents,
        paidCents: nextPaidCents,
        status: nextStatus,
        paidAt: nextStatus === 'paid' ? inv.paidAt ?? now : null,
      })
      .where(
        and(eq(invoices.workspaceId, workspaceId), eq(invoices.id, inv.id)),
      );

    if (refundCents > 0) {
      const [party] = await tx
        .select()
        .from(parties)
        .where(
          and(eq(parties.workspaceId, workspaceId), eq(parties.id, inv.partyId)),
        )
        .limit(1);
      if (party) {
        await tx
          .update(parties)
          .set({
            lifetimeValueCents: Math.max(
              0,
              party.lifetimeValueCents - refundCents,
            ),
          })
          .where(
            and(eq(parties.workspaceId, workspaceId), eq(parties.id, party.id)),
          );
      }
    }

    // Balanced Double-Entry Reversing Journal:
    // Dr 4000 Revenue (subtotal) + Dr 2150 Tax Payable (tax)
    // Cr 1100 Accounts Receivable (arReducedCents) + Cr 1010 Cash (refundCents)
    const entryId = uid('jrn');
    await tx.insert(journalEntries).values({
      id: entryId,
      workspaceId,
      reference: number,
      descriptionFa: `اعلامیه بستانکار ${number} بابت فاکتور ${inv.number} — ${reason}`,
      descriptionEn: `Credit note ${number} for invoice ${inv.number} — ${reason}`,
    });

    const jLines: Array<typeof journalLines.$inferInsert> = [
      {
        id: uid('jln'),
        workspaceId,
        entryId,
        accountCode: '4000',
        accountNameFa: 'درآمد فروش کالا و خدمات',
        accountNameEn: 'Sales & Service Revenue',
        debitCents: creditSubtotalCents,
        creditCents: 0,
      },
    ];
    if (creditTaxCents > 0) {
      jLines.push({
        id: uid('jln'),
        workspaceId,
        entryId,
        accountCode: '2150',
        accountNameFa: 'مالیات بر ارزش افزوده پرداختنی',
        accountNameEn: 'VAT / Tax Payable',
        debitCents: creditTaxCents,
        creditCents: 0,
      });
    }
    if (arReducedCents > 0) {
      jLines.push({
        id: uid('jln'),
        workspaceId,
        entryId,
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
        entryId,
        accountCode: '1010',
        accountNameFa: 'نقد و بانک عملیاتی',
        accountNameEn: 'Operating Cash & Bank',
        debitCents: 0,
        creditCents: refundCents,
      });
    }
    await tx.insert(journalLines).values(jLines);

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'credit_note',
      entityId: creditNoteId,
      actorType: 'USER',
      actorNameFa: auth.fullName,
      actorNameEn: auth.fullName,
      eventName: 'finance.credit_note.issued',
      summaryFa: `اعلامیه بستانکار ${number} برای فاکتور ${inv.number} صادر و سند برگشتی متوازن در دفتر کل ثبت شد.`,
      summaryEn: `Credit note ${number} issued for ${inv.number} with balanced reversing journal entry.`,
    });

    createdCreditNoteId = creditNoteId;
    createdNumber = number;
    totalCreditCents = creditTotalCents;
    cascade = {
      id: uid('csc'),
      title: {
        fa: `صدور اعلامیه بستانکار ${number} ← ${inv.number}`,
        en: `Credit note ${number} issued -> ${inv.number}`,
      },
      reactions: [
        {
          fa:
            refundCents > 0
              ? 'سند معکوس درآمد و مالیات ثبت و مبلغ مازاد از حساب نقد و بانک (۱۰۱۰) مسترد شد.'
              : 'سند معکوس درآمد و مالیات ثبت و از مانده حساب‌های دریافتنی (۱۱۰۰) کسر گردید.',
          en:
            refundCents > 0
              ? 'Reversing revenue/tax journal posted and paid cash balance refunded from 1010 Operating Cash.'
              : 'Reversing revenue/tax journal posted and Accounts Receivable (1100) reduced.',
        },
      ],
    };
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'finance.credit_note.issued',
    entityType: 'credit_note',
    entityId: createdCreditNoteId,
    afterJson: { number: createdNumber, invoiceId, totalCreditCents, reason },
    ipAddress,
  });

  return { state: await getWorkspaceState(workspaceId), cascade: cascade! };
}

function advanceRecurringDate(from: Date, frequency: RecurringFrequency): Date {
  const next = new Date(from.getTime());
  if (frequency === 'weekly') {
    next.setDate(next.getDate() + 7);
  } else if (frequency === 'monthly') {
    next.setMonth(next.getMonth() + 1);
  } else if (frequency === 'quarterly') {
    next.setMonth(next.getMonth() + 3);
  } else {
    next.setFullYear(next.getFullYear() + 1);
  }
  return next;
}

export async function createRecurringInvoiceRecord(
  auth: AuthContext,
  input: {
    title: string;
    partyId: string;
    frequency: RecurringFrequency;
    lines: Array<{
      description: string;
      quantity: number;
      unitPriceUsd: number;
      itemId?: string;
    }>;
    nextRunDate?: string;
    endDate?: string;
    notes?: string;
  },
  ipAddress: string | null,
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;
  await assertPartyAccess(workspaceId, auth, input.partyId);

  const [finMod] = await db
    .select({ enabled: workspaceModules.enabled })
    .from(workspaceModules)
    .where(
      and(
        eq(workspaceModules.workspaceId, workspaceId),
        eq(workspaceModules.moduleId, 'finance'),
      ),
    )
    .limit(1);
  if (finMod && !finMod.enabled) {
    throw new Error('Finance module is disabled in this workspace.');
  }

  const [ws] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);
  if (!ws) throw new Error('Workspace not found.');

  const [party] = await db
    .select()
    .from(parties)
    .where(
      and(eq(parties.workspaceId, workspaceId), eq(parties.id, input.partyId)),
    )
    .limit(1);
  if (!party) throw new Error('Party not found.');

  const storedLines = input.lines.map((l) => ({
    description: l.description.trim(),
    quantity: Math.max(1, Math.round(l.quantity)),
    unitPriceCents: toCents(l.unitPriceUsd),
    itemId: l.itemId,
  }));

  const enteredCents = storedLines.reduce(
    (sum, l) => sum + l.quantity * l.unitPriceCents,
    0,
  );
  if (enteredCents <= 0) {
    throw new Error('Recurring schedule total must be greater than zero.');
  }

  const taxRateBps = resolveTaxRateBps(ws);
  const { subtotalCents, taxCents, totalCents } = computeTaxBreakdownCents(
    enteredCents,
    taxRateBps,
    Boolean(ws.taxInclusive),
  );

  const parsedNext = input.nextRunDate ? new Date(input.nextRunDate) : new Date();
  const nextRunDate = Number.isNaN(parsedNext.getTime()) ? new Date() : parsedNext;
  const parsedEnd = input.endDate ? new Date(input.endDate) : null;
  const endDate =
    parsedEnd && !Number.isNaN(parsedEnd.getTime()) ? parsedEnd : null;

  const scheduleId = uid('rec');
  await db.transaction(async (tx) => {
    await tx.insert(recurringInvoices).values({
      id: scheduleId,
      workspaceId,
      title: input.title.trim(),
      partyId: party.id,
      frequency: input.frequency,
      lines: storedLines,
      subtotalCents,
      taxRateBps,
      taxCents,
      totalCents,
      status: 'active',
      nextRunDate,
      endDate,
      generatedCount: 0,
      notes: input.notes?.trim() || null,
      createdByName: auth.fullName,
    });

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'recurring_invoice',
      entityId: scheduleId,
      actorType: 'USER',
      actorNameFa: auth.fullName,
      actorNameEn: auth.fullName,
      eventName: 'finance.recurring.created',
      summaryFa: `برنامه فاکتور دوره‌ای «${input.title.trim()}» برای «${party.nameFa}» ثبت شد.`,
      summaryEn: `Recurring invoice schedule "${input.title.trim()}" created for ${party.nameEn}.`,
    });
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'finance.recurring.created',
    entityType: 'recurring_invoice',
    entityId: scheduleId,
    afterJson: {
      title: input.title.trim(),
      partyId: party.id,
      frequency: input.frequency,
      totalCents,
    },
    ipAddress,
  });

  return getWorkspaceState(workspaceId);
}

export async function updateRecurringInvoiceStatusRecord(
  auth: AuthContext,
  scheduleId: string,
  status: Extract<RecurringScheduleStatus, 'active' | 'paused'>,
  ipAddress: string | null,
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;
  const [finMod] = await db
    .select({ enabled: workspaceModules.enabled })
    .from(workspaceModules)
    .where(
      and(
        eq(workspaceModules.workspaceId, workspaceId),
        eq(workspaceModules.moduleId, 'finance'),
      ),
    )
    .limit(1);
  if (finMod && !finMod.enabled) {
    throw new Error('Finance module is disabled in this workspace.');
  }
  const [rec] = await db
    .select()
    .from(recurringInvoices)
    .where(
      and(
        eq(recurringInvoices.workspaceId, workspaceId),
        eq(recurringInvoices.id, scheduleId),
      ),
    )
    .limit(1);
  if (!rec) throw new Error('Recurring invoice schedule not found.');
  await assertPartyAccess(workspaceId, auth, rec.partyId);
  if (rec.status === 'completed') {
    throw new Error('Completed recurring schedules cannot be resumed.');
  }

  await db
    .update(recurringInvoices)
    .set({ status })
    .where(
      and(
        eq(recurringInvoices.workspaceId, workspaceId),
        eq(recurringInvoices.id, scheduleId),
      ),
    );

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'finance.recurring.status_updated',
    entityType: 'recurring_invoice',
    entityId: scheduleId,
    beforeJson: { status: rec.status },
    afterJson: { status },
    ipAddress,
  });

  return getWorkspaceState(workspaceId);
}

export async function deleteRecurringInvoiceRecord(
  auth: AuthContext,
  scheduleId: string,
  ipAddress: string | null,
): Promise<WorkspaceState> {
  const workspaceId = auth.workspaceId;
  const [finMod] = await db
    .select({ enabled: workspaceModules.enabled })
    .from(workspaceModules)
    .where(
      and(
        eq(workspaceModules.workspaceId, workspaceId),
        eq(workspaceModules.moduleId, 'finance'),
      ),
    )
    .limit(1);
  if (finMod && !finMod.enabled) {
    throw new Error('Finance module is disabled in this workspace.');
  }
  const [rec] = await db
    .select()
    .from(recurringInvoices)
    .where(
      and(
        eq(recurringInvoices.workspaceId, workspaceId),
        eq(recurringInvoices.id, scheduleId),
      ),
    )
    .limit(1);
  if (!rec) throw new Error('Recurring invoice schedule not found.');
  await assertPartyAccess(workspaceId, auth, rec.partyId);

  await db
    .delete(recurringInvoices)
    .where(
      and(
        eq(recurringInvoices.workspaceId, workspaceId),
        eq(recurringInvoices.id, scheduleId),
      ),
    );

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'finance.recurring.deleted',
    entityType: 'recurring_invoice',
    entityId: scheduleId,
    beforeJson: { title: rec.title, partyId: rec.partyId },
    ipAddress,
  });

  return getWorkspaceState(workspaceId);
}

async function generateInvoiceFromRecurringTx(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  workspaceId: string,
  countryPack: string,
  rec: typeof recurringInvoices.$inferSelect,
  actorName: string,
  seqOffset: number,
): Promise<{ invoiceId: string; invoiceNumber: string }> {
  const existingInvoices = await tx
    .select({ id: invoices.id })
    .from(invoices)
    .where(eq(invoices.workspaceId, workspaceId));
  const seq = String(101 + existingInvoices.length + seqOffset).padStart(4, '0');
  const year = new Date().getFullYear();
  const [[recParty], [wsRow], fxSnap] = await Promise.all([
    tx
      .select({
        ownerUserId: parties.ownerUserId,
        preferredCurrency: parties.preferredCurrency,
        taxId: parties.taxId,
        taxCountryCode: parties.taxCountryCode,
        taxExemptReason: parties.taxExemptReason,
      })
      .from(parties)
      .where(and(eq(parties.workspaceId, workspaceId), eq(parties.id, rec.partyId)))
      .limit(1),
    tx
      .select({
        currency: workspaces.currency,
        countryCode: workspaces.countryCode,
        invoicePrefix: workspaces.invoicePrefix,
        defaultPaymentTermsDays: workspaces.defaultPaymentTermsDays,
      })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1),
    getWorkspaceFxRates(workspaceId),
  ]);
  const invPrefix = wsRow?.invoicePrefix?.trim() || 'INV';
  const invoiceNumber = `${invPrefix}-${year}-${seq}`;
  const invoiceId = uid('inv');
  const now = new Date();
  const paymentTermsDays =
    typeof wsRow?.defaultPaymentTermsDays === 'number' &&
    wsRow.defaultPaymentTermsDays >= 0
      ? wsRow.defaultPaymentTermsDays
      : 15;
  const dueDate = new Date(now.getTime() + paymentTermsDays * 86400_000);
  const invCurrency = isSupportedCurrency(recParty?.preferredCurrency)
    ? recParty.preferredCurrency
    : isSupportedCurrency(wsRow?.currency)
      ? wsRow.currency
      : 'USD';

  const recTaxRes = resolveInternationalTax({
    workspaceCountryCode: wsRow?.countryCode,
    workspaceDefaultTaxRateBps: rec.taxRateBps,
    partyTaxId: recParty?.taxId,
    partyCountryCode: recParty?.taxCountryCode,
    partyTaxExemptReason: recParty?.taxExemptReason,
  });
  const effTaxRateBps = recTaxRes.effectiveTaxRateBps;
  const effTaxCents = Math.round((rec.subtotalCents * effTaxRateBps) / 10000);
  const effTotalCents = rec.subtotalCents + effTaxCents;

  await tx.insert(invoices).values({
    id: invoiceId,
    workspaceId,
    number: invoiceNumber,
    partyId: rec.partyId,
    ownerUserId: recParty?.ownerUserId ?? null,
    orderId: null,
    projectId: null,
    quoteId: null,
    status: 'unpaid',
    subtotalCents: rec.subtotalCents,
    taxRateBps: effTaxRateBps,
    taxCents: effTaxCents,
    totalCents: effTotalCents,
    paidCents: 0,
    creditedCents: 0,
    countryPack,
    currencyCode: invCurrency,
    fxRateMicros: rateToMicros(fxSnap.rates[invCurrency] ?? 1),
    fxGainLossCents: 0,
    taxTreatment: recTaxRes.treatment,
    taxExemptNote: recTaxRes.legalNoteEn,
    customerTaxId: recParty?.taxId ?? null,
    customerCountryCode: recParty?.taxCountryCode ?? null,
    issuedAt: now,
    dueDate,
    paidAt: null,
  });

  const entryId = uid('jrn');
  await tx.insert(journalEntries).values({
    id: entryId,
    workspaceId,
    reference: invoiceNumber,
    descriptionFa: `صدور فاکتور دوره‌ای ${invoiceNumber} — ${rec.title}`,
    descriptionEn: `Recurring invoice ${invoiceNumber} — ${rec.title}`,
  });

  const jLines: Array<typeof journalLines.$inferInsert> = [
    {
      id: uid('jln'),
      workspaceId,
      entryId,
      accountCode: '1100',
      accountNameFa: 'حساب‌های دریافتنی تجاری',
      accountNameEn: 'Accounts Receivable',
      debitCents: effTotalCents,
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
      creditCents: rec.subtotalCents,
    },
  ];
  if (effTaxCents > 0) {
    jLines.push({
      id: uid('jln'),
      workspaceId,
      entryId,
      accountCode: '2150',
      accountNameFa: 'مالیات بر ارزش افزوده پرداختنی',
      accountNameEn: 'VAT / Tax Payable',
      debitCents: 0,
      creditCents: effTaxCents,
    });
  }
  await tx.insert(journalLines).values(jLines);

  const nextDate = advanceRecurringDate(
    rec.nextRunDate > now ? now : rec.nextRunDate,
    rec.frequency as RecurringFrequency,
  );
  const completed = Boolean(rec.endDate && nextDate > rec.endDate);

  await tx
    .update(recurringInvoices)
    .set({
      nextRunDate: nextDate,
      lastGeneratedAt: now,
      generatedCount: rec.generatedCount + 1,
      status: completed ? 'completed' : rec.status,
    })
    .where(
      and(
        eq(recurringInvoices.workspaceId, workspaceId),
        eq(recurringInvoices.id, rec.id),
      ),
    );

  await tx.insert(activities).values({
    id: uid('act'),
    workspaceId,
    entityType: 'invoice',
    entityId: invoiceId,
    actorType: 'AUTOMATION',
    actorNameFa: actorName,
    actorNameEn: actorName,
    eventName: 'finance.recurring.generated',
    summaryFa: `فاکتور دوره‌ای ${invoiceNumber} از برنامه «${rec.title}» صادر و در دفتر کل ثبت شد.`,
    summaryEn: `Recurring invoice ${invoiceNumber} generated from "${rec.title}" and posted to ledger.`,
  });

  return { invoiceId, invoiceNumber };
}

export async function runRecurringInvoiceNowTransactional(
  auth: AuthContext,
  scheduleId: string,
  ipAddress: string | null,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice }> {
  const workspaceId = auth.workspaceId;
  let generatedNumber = '';
  let generatedInvoiceId = '';

  await db.transaction(async (tx) => {
    const [finMod] = await tx
      .select({ enabled: workspaceModules.enabled })
      .from(workspaceModules)
      .where(
        and(
          eq(workspaceModules.workspaceId, workspaceId),
          eq(workspaceModules.moduleId, 'finance'),
        ),
      )
      .limit(1);
    if (finMod && !finMod.enabled) {
      throw new Error('Finance module is disabled in this workspace.');
    }

    const [ws] = await tx
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);
    if (!ws) throw new Error('Workspace not found.');

    const [rec] = await tx
      .select()
      .from(recurringInvoices)
      .where(
        and(
          eq(recurringInvoices.workspaceId, workspaceId),
          eq(recurringInvoices.id, scheduleId),
        ),
      )
      .limit(1);
    if (!rec) throw new Error('Recurring invoice schedule not found.');
    await assertPartyAccess(workspaceId, auth, rec.partyId);
    if (rec.status === 'completed') {
      throw new Error('Recurring invoice schedule has already completed.');
    }

    const res = await generateInvoiceFromRecurringTx(
      tx,
      workspaceId,
      ws.countryPack,
      rec,
      auth.fullName,
      0,
    );
    generatedInvoiceId = res.invoiceId;
    generatedNumber = res.invoiceNumber;
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'finance.recurring.generated',
    entityType: 'invoice',
    entityId: generatedInvoiceId,
    afterJson: { scheduleId, invoiceNumber: generatedNumber },
    ipAddress,
  });

  const cascade: CascadeNotice = {
    id: uid('csc'),
    title: {
      fa: `صدور فاکتور دوره‌ای ${generatedNumber}`,
      en: `Recurring invoice ${generatedNumber} generated`,
    },
    reactions: [
      {
        fa: 'فاکتور جدید با تاریخ سررسید ۱۵ روزه ایجاد و سند دوبل متوازن (۱۱۰۰ / ۴۰۰۰ / ۲۱۵۰) ثبت شد.',
        en: 'Invoice issued with 15-day due date and balanced journal entry (1100 AR / 4000 Revenue / 2150 Tax).',
      },
    ],
  };

  return { state: await getWorkspaceState(workspaceId), cascade };
}

export async function runDueRecurringInvoicesTransactional(
  auth: AuthContext,
  ipAddress: string | null,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice; generatedCount: number }> {
  const workspaceId = auth.workspaceId;
  const generatedNumbers: string[] = [];

  await db.transaction(async (tx) => {
    const [finMod] = await tx
      .select({ enabled: workspaceModules.enabled })
      .from(workspaceModules)
      .where(
        and(
          eq(workspaceModules.workspaceId, workspaceId),
          eq(workspaceModules.moduleId, 'finance'),
        ),
      )
      .limit(1);
    if (finMod && !finMod.enabled) {
      throw new Error('Finance module is disabled in this workspace.');
    }

    const [ws] = await tx
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);
    if (!ws) throw new Error('Workspace not found.');

    const now = new Date();
    const allowedOwnerIds = getAllowedOwnerUserIds(auth);
    const ownedPartyIds =
      allowedOwnerIds !== null
        ? await getOwnedPartyIds(workspaceId, allowedOwnerIds)
        : null;
    if (ownedPartyIds !== null && ownedPartyIds.length === 0) {
      throw new Error('No recurring invoice schedules are currently due.');
    }
    const dueRows = await tx
      .select()
      .from(recurringInvoices)
      .where(
        and(
          eq(recurringInvoices.workspaceId, workspaceId),
          eq(recurringInvoices.status, 'active'),
          lte(recurringInvoices.nextRunDate, now),
          ...(ownedPartyIds !== null
            ? [inArray(recurringInvoices.partyId, ownedPartyIds)]
            : []),
        ),
      );

    if (dueRows.length === 0) {
      throw new Error('No recurring invoice schedules are currently due.');
    }

    for (const rec of dueRows) {
      const res = await generateInvoiceFromRecurringTx(
        tx,
        workspaceId,
        ws.countryPack,
        rec,
        auth.fullName,
        0,
      );
      generatedNumbers.push(res.invoiceNumber);
    }
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'finance.recurring.run_due',
    entityType: 'recurring_invoice',
    entityId: workspaceId,
    afterJson: { generatedNumbers },
    ipAddress,
  });

  const cascade: CascadeNotice = {
    id: uid('csc'),
    title: {
      fa: `${generatedNumbers.length} فاکتور دوره‌ای سررسیدشده صادر شد`,
      en: `Generated ${generatedNumbers.length} due recurring invoice(s)`,
    },
    reactions: [
      {
        fa: `شماره فاکتورها: ${generatedNumbers.join('، ')}`,
        en: `Issued invoices: ${generatedNumbers.join(', ')}`,
      },
    ],
  };

  return {
    state: await getWorkspaceState(workspaceId),
    cascade,
    generatedCount: generatedNumbers.length,
  };
}
