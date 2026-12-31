import crypto from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  activities,
  invoicePaymentLinks,
  invoicePayments,
  invoices,
  journalEntries,
  journalLines,
  ledgerAccounts,
  parties,
  storePaymentGateways,
  treasuryAccounts,
  treasuryTransactions,
  workspaces,
} from '../db/schema.ts';
import type { CurrencyCode } from '../types/os.ts';
import type { AuthContext } from './auth.ts';
import { isDesktopEdition } from './edition.ts';
import {
  computeRealizedFxGainLossCents,
  getWorkspaceFxRates,
  isSupportedCurrency,
  microsToRate,
} from './fxService.ts';
import {
  decryptGatewaySecret,
  initiateGatewayPayment,
  verifyGatewayPayment,
} from './paymentGateways.ts';
import { sendInvoiceIssuedEmail, sendPaymentReceiptEmail } from './emailService.ts';
import { recordAuditLog } from './platformService.ts';
import {
  getTaxTreatmentLegalNote,
  isInvoiceTaxTreatment,
  type InvoiceTaxTreatment,
} from '../lib/internationalTax.ts';

export type InvoicePayProvider = 'stripe' | 'zarinpal' | 'zibal';

const SUPPORTED_INVOICE_PROVIDERS = new Set<InvoicePayProvider>([
  'stripe',
  'zarinpal',
  'zibal',
]);

function isInvoicePayProvider(value: string): value is InvoicePayProvider {
  return SUPPORTED_INVOICE_PROVIDERS.has(value as InvoicePayProvider);
}

function providerDisplayName(provider: InvoicePayProvider): string {
  if (provider === 'zarinpal') return 'Zarinpal';
  if (provider === 'zibal') return 'Zibal';
  return 'Stripe';
}

const STRIPE_SUPPORTED_CURRENCIES = new Set<CurrencyCode>([
  'USD',
  'EUR',
  'GBP',
  'AED',
  'SAR',
  'TRY',
  'CAD',
  'AUD',
]);

function uid(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function fromCents(cents: number): number {
  return Number((cents / 100).toFixed(2));
}

function resolveGatewayCurrency(
  provider: InvoicePayProvider,
  preferred: CurrencyCode,
): CurrencyCode {
  if (provider === 'zarinpal' || provider === 'zibal') {
    return 'IRT';
  }
  return STRIPE_SUPPORTED_CURRENCIES.has(preferred) ? preferred : 'USD';
}

function estimateProcessingFeeCents(
  provider: InvoicePayProvider,
  grossUsdCents: number,
): number {
  if (grossUsdCents <= 100) return 0;
  // Standard processing fees: 2.9% + $0.30 (Stripe), ~1% capped (Iranian Shaparak gateways)
  if (provider === 'zarinpal' || provider === 'zibal') {
    return Math.max(0, Math.min(grossUsdCents - 1, Math.round(grossUsdCents * 0.01)));
  }
  const fee = Math.round(grossUsdCents * 0.029) + 30;
  return Math.max(0, Math.min(grossUsdCents - 1, fee));
}

interface ResolvedWorkspaceGateway {
  provider: InvoicePayProvider;
  labelFa: string;
  labelEn: string;
  sandbox: boolean;
  merchantId: string | null;
  secretKey: string | null;
}

/**
 * Strictly resolves ONLY this workspace's own enabled storefront payment gateways.
 * Never falls back to platform subscription gateways or process.env keys.
 */
async function listEnabledWorkspaceGateways(
  workspaceId: string,
): Promise<ResolvedWorkspaceGateway[]> {
  const rows = await db
    .select()
    .from(storePaymentGateways)
    .where(
      and(
        eq(storePaymentGateways.workspaceId, workspaceId),
        eq(storePaymentGateways.enabled, true),
      ),
    );

  const result: ResolvedWorkspaceGateway[] = [];
  for (const row of rows) {
    if (!isInvoicePayProvider(row.provider)) continue;
    const merchantId = row.merchantIdEnc
      ? decryptGatewaySecret(row.merchantIdEnc)
      : null;
    const secretKey = row.secretKeyEnc
      ? decryptGatewaySecret(row.secretKeyEnc)
      : null;
    // Production (non-sandbox) gateways must have their own credentials configured.
    if (!row.sandbox) {
      if (row.provider === 'stripe' && !secretKey) continue;
      if ((row.provider === 'zarinpal' || row.provider === 'zibal') && !merchantId) {
        continue;
      }
    }
    result.push({
      provider: row.provider,
      labelFa: row.labelFa,
      labelEn: row.labelEn,
      sandbox: Boolean(row.sandbox),
      merchantId,
      secretKey,
    });
  }
  return result;
}

function pickPreferredGateway(
  gateways: ResolvedWorkspaceGateway[],
  preferredCurrency: CurrencyCode,
  requested?: InvoicePayProvider,
): ResolvedWorkspaceGateway | null {
  if (gateways.length === 0) return null;
  if (requested) {
    const match = gateways.find((g) => g.provider === requested);
    if (match) return match;
  }
  if (preferredCurrency === 'IRT') {
    const local = gateways.find(
      (g) => g.provider === 'zarinpal' || g.provider === 'zibal',
    );
    if (local) return local;
  } else {
    const stripe = gateways.find((g) => g.provider === 'stripe');
    if (stripe) return stripe;
  }
  return gateways[0];
}

export interface InvoicePaymentLinkSummary {
  id: string;
  invoiceId: string;
  token: string;
  payUrl: string;
  provider: InvoicePayProvider;
  currencyCode: CurrencyCode;
  amountUsd: number;
  billedAmount: number;
  status: string;
  sandbox: boolean;
  createdAt: string;
}

/**
 * Create (or reuse active) shareable payment link for an unpaid/partial invoice.
 */
export async function createOrGetInvoicePaymentLink(
  auth: AuthContext,
  invoiceId: string,
  options: { provider?: InvoicePayProvider },
  appBaseUrl: string,
  ipAddress: string | null,
): Promise<InvoicePaymentLinkSummary> {
  if (isDesktopEdition()) {
    throw new Error(
      'Online invoice payment links require Brandyar Cloud edition.',
    );
  }

  const workspaceId = auth.workspaceId;
  const [ws] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);
  if (!ws) throw new Error('Workspace not found.');

  const [inv] = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.workspaceId, workspaceId), eq(invoices.id, invoiceId)))
    .limit(1);
  if (!inv) throw new Error('Invoice not found.');

  const remainingCents = Math.max(
    0,
    inv.totalCents - (inv.creditedCents ?? 0) - inv.paidCents,
  );
  if (inv.status === 'paid' || remainingCents <= 0) {
    throw new Error('This invoice is already settled.');
  }

  const invCurrency: CurrencyCode = isSupportedCurrency(inv.currencyCode)
    ? inv.currencyCode
    : isSupportedCurrency(ws.currency)
      ? ws.currency
      : 'USD';

  const enabledGateways = await listEnabledWorkspaceGateways(workspaceId);
  if (enabledGateways.length === 0) {
    throw new Error(
      ws.locale === 'fa'
        ? 'هیچ درگاه پرداخت آنلاینی برای کسب‌وکار شما فعال نیست. ابتدا در بخش وب‌سایت ← پرداخت و درگاه، درگاه خود را فعال و ذخیره کنید.'
        : 'No online payment gateway is enabled for this business. Configure a store payment gateway in Website → Payments first.',
    );
  }
  if (
    options.provider &&
    !enabledGateways.some((g) => g.provider === options.provider)
  ) {
    throw new Error(
      ws.locale === 'fa'
        ? 'درگاه انتخاب‌شده در تنظیمات وب‌سایت این کسب‌وکار فعال نیست.'
        : 'The selected payment gateway is not enabled in your Website payment settings.',
    );
  }
  const chosenGw = pickPreferredGateway(
    enabledGateways,
    invCurrency,
    options.provider,
  )!;
  const provider = chosenGw.provider;
  const gatewayCurrency = resolveGatewayCurrency(provider, invCurrency);
  const fxSnap = await getWorkspaceFxRates(workspaceId);
  const lockedRate =
    inv.fxRateMicros && invCurrency === gatewayCurrency
      ? microsToRate(inv.fxRateMicros)
      : (fxSnap.rates[gatewayCurrency] ?? 1);
  const billedMinor = Math.max(50, Math.round(remainingCents * lockedRate));
  const cleanBase = appBaseUrl.replace(/\/$/, '');

  // Reuse existing active link for the same invoice if amount, currency, and provider match
  const existingLinks = await db
    .select()
    .from(invoicePaymentLinks)
    .where(
      and(
        eq(invoicePaymentLinks.workspaceId, workspaceId),
        eq(invoicePaymentLinks.invoiceId, inv.id),
      ),
    )
    .orderBy(desc(invoicePaymentLinks.createdAt))
    .limit(5);

  const reusable = existingLinks.find(
    (l) =>
      (l.status === 'active' || l.status === 'pending') &&
      l.amountCents === remainingCents &&
      l.currencyCode === gatewayCurrency &&
      l.provider === provider,
  );
  if (reusable) {
    return {
      id: reusable.id,
      invoiceId: inv.id,
      token: reusable.token,
      payUrl: `${cleanBase}/?payInvoice=${encodeURIComponent(reusable.token)}`,
      provider,
      currencyCode: gatewayCurrency,
      amountUsd: fromCents(reusable.amountCents),
      billedAmount: fromCents(reusable.billedAmountMinor),
      status: reusable.status,
      sandbox: chosenGw.sandbox,
      createdAt: reusable.createdAt.toISOString(),
    };
  }

  const id = uid('ipl');
  const token = crypto.randomBytes(24).toString('base64url');
  const expiresAt = new Date(Date.now() + 30 * 86400_000);

  await db.insert(invoicePaymentLinks).values({
    id,
    workspaceId,
    invoiceId: inv.id,
    token,
    provider,
    currencyCode: gatewayCurrency,
    amountCents: remainingCents,
    billedAmountMinor: billedMinor,
    feeCents: 0,
    status: 'active',
    sandbox: chosenGw.sandbox,
    expiresAt,
    createdByName: auth.fullName,
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'finance.invoice.payment_link_created',
    entityType: 'invoice',
    entityId: inv.id,
    afterJson: {
      invoiceNumber: inv.number,
      provider,
      currencyCode: gatewayCurrency,
      amountCents: remainingCents,
    },
    ipAddress,
  });

  return {
    id,
    invoiceId: inv.id,
    token,
    payUrl: `${cleanBase}/?payInvoice=${encodeURIComponent(token)}`,
    provider,
    currencyCode: gatewayCurrency,
    amountUsd: fromCents(remainingCents),
    billedAmount: fromCents(billedMinor),
    status: 'active',
    sandbox: chosenGw.sandbox,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Ensure an active payment link token exists for an unpaid invoice (used by Customer Portal).
 */
export async function ensurePaymentLinkTokenForPortalInvoice(
  workspaceId: string,
  invoiceId: string,
): Promise<string | null> {
  if (isDesktopEdition()) return null;

  const [inv] = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.workspaceId, workspaceId), eq(invoices.id, invoiceId)))
    .limit(1);
  if (!inv) return null;
  const remainingCents = Math.max(
    0,
    inv.totalCents - (inv.creditedCents ?? 0) - inv.paidCents,
  );
  if (inv.status === 'paid' || remainingCents <= 0) return null;

  const enabledGateways = await listEnabledWorkspaceGateways(workspaceId);
  if (enabledGateways.length === 0) return null;

  const [ws] = await db
    .select({ currency: workspaces.currency })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);
  const invCurrency: CurrencyCode = isSupportedCurrency(inv.currencyCode)
    ? inv.currencyCode
    : isSupportedCurrency(ws?.currency)
      ? ws.currency
      : 'USD';
  const chosenGw = pickPreferredGateway(enabledGateways, invCurrency)!;
  const provider = chosenGw.provider;
  const gatewayCurrency = resolveGatewayCurrency(provider, invCurrency);

  const existing = await db
    .select()
    .from(invoicePaymentLinks)
    .where(
      and(
        eq(invoicePaymentLinks.workspaceId, workspaceId),
        eq(invoicePaymentLinks.invoiceId, invoiceId),
      ),
    )
    .orderBy(desc(invoicePaymentLinks.createdAt))
    .limit(3);
  const active = existing.find(
    (l) =>
      (l.status === 'active' || l.status === 'pending') &&
      l.amountCents === remainingCents &&
      l.provider === provider,
  );
  if (active) return active.token;

  const fxSnap = await getWorkspaceFxRates(workspaceId);
  const lockedRate =
    inv.fxRateMicros && invCurrency === gatewayCurrency
      ? microsToRate(inv.fxRateMicros)
      : (fxSnap.rates[gatewayCurrency] ?? 1);
  const billedMinor = Math.max(50, Math.round(remainingCents * lockedRate));
  const token = crypto.randomBytes(24).toString('base64url');

  await db.insert(invoicePaymentLinks).values({
    id: uid('ipl'),
    workspaceId,
    invoiceId,
    token,
    provider,
    currencyCode: gatewayCurrency,
    amountCents: remainingCents,
    billedAmountMinor: billedMinor,
    feeCents: 0,
    status: 'active',
    sandbox: chosenGw.sandbox,
    expiresAt: new Date(Date.now() + 30 * 86400_000),
    createdByName: 'Customer Portal',
  });

  return token;
}

export interface PublicInvoicePayDetails {
  token: string;
  status: 'active' | 'pending' | 'paid' | 'expired' | 'cancelled';
  sandbox: boolean;
  provider: InvoicePayProvider;
  refId?: string | null;
  paidAt?: string | null;
  workspace: {
    nameFa: string;
    nameEn: string;
    legalName: string;
    taxId: string;
    email: string;
    locale: string;
    calendar: string;
  };
  invoice: {
    number: string;
    issuedAt: string;
    dueDate?: string | null;
    currencyCode: CurrencyCode;
    subtotalBilled: number;
    taxRatePercent: number;
    taxBilled: number;
    totalBilled: number;
    paidBilled: number;
    remainingBilled: number;
    taxTreatment: InvoiceTaxTreatment;
    taxLegalNoteEn: string | null;
    taxLegalNoteFa: string | null;
    customerName: string;
    customerTaxId: string;
  };
  providers: Array<{
    id: InvoicePayProvider;
    labelEn: string;
    labelFa: string;
    sandbox: boolean;
  }>;
}

export async function getPublicInvoicePayDetails(
  token: string,
): Promise<PublicInvoicePayDetails> {
  const cleanToken = token.trim();
  if (!cleanToken || cleanToken.length < 16 || cleanToken.length > 120) {
    throw new Error('Invalid invoice payment link.');
  }

  const [link] = await db
    .select()
    .from(invoicePaymentLinks)
    .where(eq(invoicePaymentLinks.token, cleanToken))
    .limit(1);
  if (!link) throw new Error('Invoice payment link not found.');

  const [[ws], [inv]] = await Promise.all([
    db.select().from(workspaces).where(eq(workspaces.id, link.workspaceId)).limit(1),
    db
      .select()
      .from(invoices)
      .where(
        and(eq(invoices.workspaceId, link.workspaceId), eq(invoices.id, link.invoiceId)),
      )
      .limit(1),
  ]);
  if (!ws || !inv) throw new Error('Invoice not found.');

  const [party] = await db
    .select({
      nameEn: parties.nameEn,
      nameFa: parties.nameFa,
      taxId: parties.taxId,
    })
    .from(parties)
    .where(and(eq(parties.workspaceId, ws.id), eq(parties.id, inv.partyId)))
    .limit(1);

  const currencyCode: CurrencyCode = isSupportedCurrency(link.currencyCode)
    ? link.currencyCode
    : 'USD';
  const fxSnap = await getWorkspaceFxRates(ws.id);
  const invCur = isSupportedCurrency(inv.currencyCode) ? inv.currencyCode : 'USD';
  const rate =
    inv.fxRateMicros && invCur === currencyCode
      ? microsToRate(inv.fxRateMicros)
      : (fxSnap.rates[currencyCode] ?? 1);

  const toBilled = (cents: number) =>
    Number(((cents / 100) * rate).toFixed(2));
  const remainingCents = Math.max(
    0,
    inv.totalCents - (inv.creditedCents ?? 0) - inv.paidCents,
  );
  const isSettled = inv.status === 'paid' || remainingCents <= 0 || link.status === 'paid';
  const treatment: InvoiceTaxTreatment = isInvoiceTaxTreatment(inv.taxTreatment)
    ? inv.taxTreatment
    : 'standard';

  const enabledGateways = await listEnabledWorkspaceGateways(ws.id);
  const linkProvider: InvoicePayProvider = isInvoicePayProvider(link.provider)
    ? link.provider
    : (pickPreferredGateway(enabledGateways, currencyCode)?.provider ?? 'stripe');
  const activeGw =
    enabledGateways.find((g) => g.provider === linkProvider) ?? enabledGateways[0];

  return {
    token: link.token,
    status: isSettled
      ? 'paid'
      : (link.status as PublicInvoicePayDetails['status']),
    sandbox: activeGw ? activeGw.sandbox : Boolean(link.sandbox),
    provider: activeGw ? activeGw.provider : linkProvider,
    refId: link.refId,
    paidAt: link.paidAt ? link.paidAt.toISOString() : inv.paidAt?.toISOString() ?? null,
    workspace: {
      nameFa: ws.nameFa,
      nameEn: ws.nameEn,
      legalName: ws.businessLegalName?.trim() || ws.nameEn || ws.nameFa,
      taxId: ws.businessTaxId?.trim() || '',
      email: ws.businessEmail?.trim() || '',
      locale: ws.locale,
      calendar: ws.calendar,
    },
    invoice: {
      number: inv.number,
      issuedAt: inv.issuedAt.toISOString(),
      dueDate: inv.dueDate ? inv.dueDate.toISOString() : null,
      currencyCode,
      subtotalBilled: toBilled(inv.subtotalCents),
      taxRatePercent: Number((inv.taxRateBps / 100).toFixed(2)),
      taxBilled: toBilled(inv.taxCents),
      totalBilled: toBilled(inv.totalCents),
      paidBilled: toBilled(inv.paidCents),
      remainingBilled: toBilled(remainingCents),
      taxTreatment: treatment,
      taxLegalNoteEn: getTaxTreatmentLegalNote(
        treatment,
        inv.taxExemptNote ?? undefined,
        'en',
      ),
      taxLegalNoteFa: getTaxTreatmentLegalNote(
        treatment,
        inv.taxExemptNote ?? undefined,
        'fa',
      ),
      customerName: party?.nameEn || party?.nameFa || 'Customer',
      customerTaxId: inv.customerTaxId || party?.taxId || '',
    },
    providers: enabledGateways.map((g) => ({
      id: g.provider,
      labelEn: g.labelEn,
      labelFa: g.labelFa,
      sandbox: g.sandbox,
    })),
  };
}

/**
 * Initiates checkout strictly via the business workspace's own enabled storefront payment gateway.
 */
export async function initiatePublicInvoiceCheckout(
  token: string,
  requestedProvider: InvoicePayProvider | undefined,
  appBaseUrl: string,
): Promise<{
  paymentUrl?: string;
  isLocalSandbox: boolean;
  sessionId: string;
}> {
  if (isDesktopEdition()) {
    throw new Error('Online invoice payment requires Brandyar Cloud edition.');
  }

  const [link] = await db
    .select()
    .from(invoicePaymentLinks)
    .where(eq(invoicePaymentLinks.token, token.trim()))
    .limit(1);
  if (!link) throw new Error('Invoice payment link not found.');
  if (link.status === 'paid') {
    throw new Error('This invoice has already been paid.');
  }

  const [[ws], [inv]] = await Promise.all([
    db.select().from(workspaces).where(eq(workspaces.id, link.workspaceId)).limit(1),
    db
      .select()
      .from(invoices)
      .where(
        and(eq(invoices.workspaceId, link.workspaceId), eq(invoices.id, link.invoiceId)),
      )
      .limit(1),
  ]);
  if (!ws || !inv) throw new Error('Invoice not found.');

  const remainingCents = Math.max(
    0,
    inv.totalCents - (inv.creditedCents ?? 0) - inv.paidCents,
  );
  if (remainingCents <= 0) {
    throw new Error('This invoice has no remaining balance.');
  }

  const [party] = await db
    .select({ email: parties.email, phone: parties.phone })
    .from(parties)
    .where(and(eq(parties.workspaceId, ws.id), eq(parties.id, inv.partyId)))
    .limit(1);

  const invCurrency: CurrencyCode = isSupportedCurrency(inv.currencyCode)
    ? inv.currencyCode
    : isSupportedCurrency(link.currencyCode)
      ? link.currencyCode
      : 'USD';

  const enabledGateways = await listEnabledWorkspaceGateways(ws.id);
  const chosenGw = pickPreferredGateway(
    enabledGateways,
    invCurrency,
    requestedProvider ?? (isInvoicePayProvider(link.provider) ? link.provider : undefined),
  );
  if (!chosenGw) {
    throw new Error(
      ws.locale === 'fa'
        ? 'درگاه پرداختی برای این کسب‌وکار فعال نیست.'
        : 'No online payment gateway is currently enabled for this business.',
    );
  }
  const provider = chosenGw.provider;
  const gatewayCurrency = resolveGatewayCurrency(provider, invCurrency);
  const fxSnap = await getWorkspaceFxRates(ws.id);
  const invOriginalCur = isSupportedCurrency(inv.currencyCode) ? inv.currencyCode : 'USD';
  const rate =
    inv.fxRateMicros && invOriginalCur === gatewayCurrency
      ? microsToRate(inv.fxRateMicros)
      : (fxSnap.rates[gatewayCurrency] ?? 1);
  const billedMinor = Math.max(50, Math.round(remainingCents * rate));
  const cleanBase = appBaseUrl.replace(/\/$/, '');
  const callbackUrl = `${cleanBase}/api/public/invoice-pay/${encodeURIComponent(link.token)}/callback?provider=${provider}`;

  const init = await initiateGatewayPayment({
    provider,
    sandbox: chosenGw.sandbox,
    merchantId: chosenGw.merchantId,
    secretKey: chosenGw.secretKey,
    transactionId: link.id,
    orderNumber: inv.number,
    amountCents:
      provider === 'stripe' ? billedMinor : remainingCents,
    currency: gatewayCurrency,
    customerEmail: party?.email || undefined,
    customerPhone: party?.phone || undefined,
    callbackUrl,
    appBaseUrl: cleanBase,
  });

  await db
    .update(invoicePaymentLinks)
    .set({
      provider,
      currencyCode: gatewayCurrency,
      amountCents: remainingCents,
      billedAmountMinor: billedMinor,
      gatewaySessionId: init.authority,
      gatewayPaymentUrl: init.isLocalSandbox ? null : init.paymentUrl,
      status: 'pending',
      sandbox: init.isLocalSandbox,
    })
    .where(eq(invoicePaymentLinks.id, link.id));

  return {
    paymentUrl: init.isLocalSandbox ? undefined : init.paymentUrl,
    isLocalSandbox: init.isLocalSandbox,
    sessionId: init.authority,
  };
}

/**
 * Atomically marks a customer invoice payment link settled, posts balanced Double-Entry Journal
 * (Dr 1000 Cash + Dr 5450 Payment Processing Fees + FX Gain/Loss = Cr 1100 Accounts Receivable),
 * and credits the matching-currency workspace Treasury account.
 */
export async function settleInvoicePaymentLinkTransactional(input: {
  linkId: string;
  refId: string;
  provider: InvoicePayProvider;
  feeUsdCentsOverride?: number;
  ipAddress: string | null;
}): Promise<{ settled: boolean; invoiceNumber?: string }> {
  const resultState: {
    settled: boolean;
    invoiceNumber?: string;
    receiptInfo: {
      workspaceId: string;
      partyId: string;
      invoiceNumber: string;
      billedAmount: number;
      currencyCode: CurrencyCode;
      refId: string;
    } | null;
  } = {
    settled: false,
    receiptInfo: null,
  };

  await db.transaction(async (tx) => {
    const [link] = await tx
      .select()
      .from(invoicePaymentLinks)
      .where(eq(invoicePaymentLinks.id, input.linkId))
      .limit(1);
    if (!link || link.status === 'paid') {
      return;
    }

    const [inv] = await tx
      .select()
      .from(invoices)
      .where(
        and(
          eq(invoices.workspaceId, link.workspaceId),
          eq(invoices.id, link.invoiceId),
        ),
      )
      .limit(1);
    if (!inv) return;

    const remainingCents = Math.max(
      0,
      inv.totalCents - (inv.creditedCents ?? 0) - inv.paidCents,
    );
    const paidAmountCents = Math.min(remainingCents, link.amountCents);
    if (paidAmountCents <= 0) {
      await tx
        .update(invoicePaymentLinks)
        .set({ status: 'paid', refId: input.refId, paidAt: new Date() })
        .where(eq(invoicePaymentLinks.id, link.id));
      return;
    }

    const now = new Date();
    const fxSnap = await getWorkspaceFxRates(link.workspaceId, tx);
    const invCur: CurrencyCode = isSupportedCurrency(inv.currencyCode)
      ? inv.currencyCode
      : isSupportedCurrency(link.currencyCode)
        ? link.currencyCode
        : 'USD';
    const issueFxRate = inv.fxRateMicros
      ? microsToRate(inv.fxRateMicros)
      : (fxSnap.rates[invCur] ?? 1);
    const settleFxRate = fxSnap.rates[invCur] ?? issueFxRate;
    const fxGainLossCents = computeRealizedFxGainLossCents({
      settledAmountUsdCents: paidAmountCents,
      issueRatePerUsd: issueFxRate,
      settlementRatePerUsd: settleFxRate,
    });

    const feeCents =
      typeof input.feeUsdCentsOverride === 'number' && input.feeUsdCentsOverride >= 0
        ? Math.min(paidAmountCents - 1, Math.round(input.feeUsdCentsOverride))
        : estimateProcessingFeeCents(input.provider, paidAmountCents);

    const netCashCents = Math.max(1, paidAmountCents - feeCents + fxGainLossCents);
    const nextPaidCents = inv.paidCents + paidAmountCents;
    const nextStatus =
      nextPaidCents + (inv.creditedCents ?? 0) >= inv.totalCents
        ? 'paid'
        : 'partial';

    await tx.insert(invoicePayments).values({
      id: uid('pay'),
      workspaceId: link.workspaceId,
      invoiceId: inv.id,
      amountCents: paidAmountCents,
      method: 'card',
      reference: input.refId,
      note: `Online payment via ${providerDisplayName(input.provider)} (${link.currencyCode})`,
      paidAt: now,
    });

    await tx
      .update(invoices)
      .set({
        paidCents: nextPaidCents,
        status: nextStatus,
        paidAt: nextStatus === 'paid' ? now : inv.paidAt,
        fxGainLossCents: (inv.fxGainLossCents ?? 0) + fxGainLossCents,
      })
      .where(
        and(eq(invoices.workspaceId, link.workspaceId), eq(invoices.id, inv.id)),
      );

    await tx
      .update(invoicePaymentLinks)
      .set({
        status: 'paid',
        feeCents,
        refId: input.refId,
        paidAt: now,
      })
      .where(eq(invoicePaymentLinks.id, link.id));

    // Ensure 5450 Payment Processing Fees ledger account exists for this workspace
    if (feeCents > 0) {
      const [feeAcc] = await tx
        .select({ id: ledgerAccounts.id })
        .from(ledgerAccounts)
        .where(
          and(
            eq(ledgerAccounts.workspaceId, link.workspaceId),
            eq(ledgerAccounts.code, '5450'),
          ),
        )
        .limit(1);
      if (!feeAcc) {
        await tx.insert(ledgerAccounts).values({
          id: uid('acc'),
          workspaceId: link.workspaceId,
          code: '5450',
          nameFa: 'کارمزد درگاه و پردازش پرداخت',
          nameEn: 'Payment Processing Fees',
          accountType: 'expense',
          isSystem: true,
        });
      }
    }

    // Balanced Double-Entry Journal:
    // Dr 1000 Cash (net) + Dr 5450 Processing Fee (+ Dr 5900 FX Loss) = Cr 1100 AR (+ Cr 4200 FX Gain)
    const entryId = uid('jrn');
    await tx.insert(journalEntries).values({
      id: entryId,
      workspaceId: link.workspaceId,
      reference: input.refId,
      descriptionFa: `تسویه آنلاین فاکتور ${inv.number} از طریق ${providerDisplayName(input.provider)}`,
      descriptionEn: `Online invoice ${inv.number} settlement via ${providerDisplayName(input.provider)}`,
    });

    const jLines: Array<typeof journalLines.$inferInsert> = [
      {
        id: uid('jln'),
        workspaceId: link.workspaceId,
        entryId,
        accountCode: '1000',
        accountNameFa: 'نقد و بانک (خزانه)',
        accountNameEn: 'Cash & Bank',
        debitCents: netCashCents,
        creditCents: 0,
      },
      {
        id: uid('jln'),
        workspaceId: link.workspaceId,
        entryId,
        accountCode: '1100',
        accountNameFa: 'حساب‌های دریافتنی تجاری',
        accountNameEn: 'Accounts Receivable',
        debitCents: 0,
        creditCents: paidAmountCents,
      },
    ];
    if (feeCents > 0) {
      jLines.push({
        id: uid('jln'),
        workspaceId: link.workspaceId,
        entryId,
        accountCode: '5450',
        accountNameFa: 'کارمزد درگاه و پردازش پرداخت',
        accountNameEn: 'Payment Processing Fees',
        debitCents: feeCents,
        creditCents: 0,
      });
    }
    if (fxGainLossCents > 0) {
      jLines.push({
        id: uid('jln'),
        workspaceId: link.workspaceId,
        entryId,
        accountCode: '4200',
        accountNameFa: 'سود تسعیر ارز',
        accountNameEn: 'Realized Foreign Exchange Gain',
        debitCents: 0,
        creditCents: fxGainLossCents,
      });
    } else if (fxGainLossCents < 0) {
      jLines.push({
        id: uid('jln'),
        workspaceId: link.workspaceId,
        entryId,
        accountCode: '5900',
        accountNameFa: 'زیان تسعیر ارز',
        accountNameEn: 'Realized Foreign Exchange Loss',
        debitCents: Math.abs(fxGainLossCents),
        creditCents: 0,
      });
    }
    await tx.insert(journalLines).values(jLines);

    // Credit matching-currency (or default) active treasury account automatically
    const wsTreasuryAccounts = await tx
      .select()
      .from(treasuryAccounts)
      .where(
        and(
          eq(treasuryAccounts.workspaceId, link.workspaceId),
          eq(treasuryAccounts.status, 'active'),
        ),
      );
    const targetTreasury =
      wsTreasuryAccounts.find(
        (a) => a.currency.toUpperCase() === link.currencyCode.toUpperCase(),
      ) ??
      wsTreasuryAccounts.find((a) => a.isDefault) ??
      wsTreasuryAccounts[0];

    if (targetTreasury) {
      await tx
        .update(treasuryAccounts)
        .set({
          currentBalanceCents: targetTreasury.currentBalanceCents + netCashCents,
        })
        .where(eq(treasuryAccounts.id, targetTreasury.id));

      await tx.insert(treasuryTransactions).values({
        id: uid('trtx'),
        workspaceId: link.workspaceId,
        treasuryAccountId: targetTreasury.id,
        direction: 'inflow',
        amountCents: netCashCents,
        sourceCurrency: link.currencyCode,
        targetCurrency: targetTreasury.currency,
        reference: input.refId,
        description: `Online settlement for Invoice ${inv.number} (${providerDisplayName(input.provider)})`,
        partyId: inv.partyId,
        invoiceId: inv.id,
        journalEntryId: entryId,
        reconciled: true,
        reconciledAt: now,
        txDate: now,
        createdByName: `${providerDisplayName(input.provider)} Gateway`,
      });
    }

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId: link.workspaceId,
      entityType: 'invoice',
      entityId: inv.id,
      actorType: 'AUTOMATION',
      actorNameFa: 'درگاه پرداخت آنلاین',
      actorNameEn: 'Online Payment Gateway',
      eventName: 'finance.invoice.online_paid',
      summaryFa: `فاکتور ${inv.number} از طریق لینک پرداخت آنلاین تسویه و در دفتر کل و خزانه ثبت شد.`,
      summaryEn: `Invoice ${inv.number} settled via online payment link and reconciled to ledger & treasury.`,
    });

    resultState.settled = true;
    resultState.invoiceNumber = inv.number;
    resultState.receiptInfo = {
      workspaceId: link.workspaceId,
      partyId: inv.partyId,
      invoiceNumber: inv.number,
      billedAmount: (paidAmountCents / 100) * settleFxRate,
      currencyCode: invCur,
      refId: input.refId,
    };
  });

  if (resultState.settled && resultState.receiptInfo) {
    const info = resultState.receiptInfo;
    void (async () => {
      try {
        const [[ws], [party]] = await Promise.all([
          db
            .select({
              nameFa: workspaces.nameFa,
              nameEn: workspaces.nameEn,
              businessLegalName: workspaces.businessLegalName,
              locale: workspaces.locale,
            })
            .from(workspaces)
            .where(eq(workspaces.id, info.workspaceId))
            .limit(1),
          db
            .select({
              email: parties.email,
              nameFa: parties.nameFa,
              nameEn: parties.nameEn,
            })
            .from(parties)
            .where(
              and(
                eq(parties.workspaceId, info.workspaceId),
                eq(parties.id, info.partyId),
              ),
            )
            .limit(1),
        ]);
        if (!ws || !party?.email || !party.email.includes('@')) return;
        const wsLocale = ws.locale || 'en';
        const isFa = wsLocale === 'fa';
        const wsName =
          ws.businessLegalName?.trim() ||
          (isFa ? ws.nameFa || ws.nameEn : ws.nameEn || ws.nameFa);
        const paidFormatted = `${info.billedAmount.toLocaleString(isFa ? 'fa-IR' : 'en-US', {
          minimumFractionDigits: info.currencyCode === 'IRT' ? 0 : 2,
          maximumFractionDigits: info.currencyCode === 'IRT' ? 0 : 2,
        })} ${info.currencyCode}`;
        await sendPaymentReceiptEmail({
          toEmail: party.email,
          customerName: isFa ? party.nameFa || party.nameEn : party.nameEn || party.nameFa,
          invoiceNumber: info.invoiceNumber,
          paidFormatted,
          reference: info.refId,
          workspaceName: wsName,
          locale: wsLocale,
        });
      } catch {
        // Non-blocking email dispatch
      }
    })();
  }

  return {
    settled: resultState.settled,
    invoiceNumber: resultState.invoiceNumber,
  };
}

export async function verifyPublicInvoiceCallback(
  token: string,
  query: Record<string, string | undefined>,
  ipAddress: string | null,
): Promise<{ paid: boolean; token: string }> {
  const [link] = await db
    .select()
    .from(invoicePaymentLinks)
    .where(eq(invoicePaymentLinks.token, token.trim()))
    .limit(1);
  if (!link) return { paid: false, token };
  if (link.status === 'paid') return { paid: true, token };

  const rawProvider =
    (typeof query.provider === 'string' && isInvoicePayProvider(query.provider)
      ? query.provider
      : undefined) ||
    (isInvoicePayProvider(link.provider) ? link.provider : undefined);
  if (!rawProvider) return { paid: false, token };

  const enabledGateways = await listEnabledWorkspaceGateways(link.workspaceId);
  const gw = enabledGateways.find((g) => g.provider === rawProvider);
  if (!gw) return { paid: false, token };

  const authority =
    link.gatewaySessionId ||
    query.session_id ||
    query.Authority ||
    query.trackId ||
    '';
  if (!authority) return { paid: false, token };

  if (query.Status === 'NOK' || query.status === 'cancelled' || query.success === '0') {
    await db
      .update(invoicePaymentLinks)
      .set({ status: 'active' })
      .where(eq(invoicePaymentLinks.id, link.id));
    return { paid: false, token };
  }

  const currencyCode: CurrencyCode = isSupportedCurrency(link.currencyCode)
    ? link.currencyCode
    : 'USD';

  const verify = await verifyGatewayPayment({
    provider: gw.provider,
    sandbox: gw.sandbox || Boolean(link.sandbox),
    merchantId: gw.merchantId,
    secretKey: gw.secretKey,
    authority,
    amountCents: gw.provider === 'stripe' ? link.billedAmountMinor : link.amountCents,
    currency: currencyCode,
  });

  if (verify.verified) {
    await settleInvoicePaymentLinkTransactional({
      linkId: link.id,
      refId: verify.refId || authority,
      provider: gw.provider,
      ipAddress,
    });
    return { paid: true, token };
  }
  return { paid: false, token };
}

export async function completeSandboxInvoicePayment(
  token: string,
  outcome: 'success' | 'fail',
  ipAddress: string | null,
): Promise<{ paid: boolean; refId?: string }> {
  const [link] = await db
    .select()
    .from(invoicePaymentLinks)
    .where(eq(invoicePaymentLinks.token, token.trim()))
    .limit(1);
  if (!link) throw new Error('Invoice payment link not found.');
  if (!link.sandbox || !link.gatewaySessionId?.startsWith('sim_')) {
    throw new Error('Sandbox completion is only allowed for local sandbox sessions.');
  }
  if (outcome === 'fail') {
    await db
      .update(invoicePaymentLinks)
      .set({ status: 'active' })
      .where(eq(invoicePaymentLinks.id, link.id));
    return { paid: false };
  }
  const refId = `SIM-INV-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const provider: InvoicePayProvider = isInvoicePayProvider(link.provider)
    ? link.provider
    : 'stripe';
  await settleInvoicePaymentLinkTransactional({
    linkId: link.id,
    refId,
    provider,
    ipAddress,
  });
  return { paid: true, refId };
}

/**
 * Called by verified Stripe Webhook handler when metadata.kind === 'customer_invoice'.
 */
export async function reconcileStripeInvoiceWebhookSession(
  session: {
    id?: string;
    payment_status?: string;
    payment_intent?: string;
    metadata?: { invoicePaymentLinkId?: string; kind?: string };
  },
  ipAddress: string | null,
): Promise<boolean> {
  if (session.payment_status !== 'paid') return false;
  const linkId = session.metadata?.invoicePaymentLinkId;
  let link: typeof invoicePaymentLinks.$inferSelect | undefined;
  if (linkId) {
    const [row] = await db
      .select()
      .from(invoicePaymentLinks)
      .where(eq(invoicePaymentLinks.id, linkId))
      .limit(1);
    link = row;
  } else if (session.id) {
    const [row] = await db
      .select()
      .from(invoicePaymentLinks)
      .where(eq(invoicePaymentLinks.gatewaySessionId, session.id))
      .limit(1);
    link = row;
  }
  if (!link || link.status === 'paid') return false;
  const res = await settleInvoicePaymentLinkTransactional({
    linkId: link.id,
    refId: String(session.payment_intent || session.id || link.id),
    provider: 'stripe',
    ipAddress,
  });
  return res.settled;
}

export async function sendInvoiceEmailToCustomer(
  auth: AuthContext,
  invoiceId: string,
  originUrl: string,
  ipAddress: string | null,
): Promise<{
  delivered: boolean;
  skipped?: boolean;
  toEmail: string;
  error?: string;
}> {
  const [inv] = await db
    .select()
    .from(invoices)
    .where(
      and(
        eq(invoices.workspaceId, auth.workspaceId),
        eq(invoices.id, invoiceId),
      ),
    )
    .limit(1);
  if (!inv) {
    throw new Error('Invoice not found.');
  }

  const [[ws], [party]] = await Promise.all([
    db
      .select({
        nameFa: workspaces.nameFa,
        nameEn: workspaces.nameEn,
        businessLegalName: workspaces.businessLegalName,
        locale: workspaces.locale,
      })
      .from(workspaces)
      .where(eq(workspaces.id, auth.workspaceId))
      .limit(1),
    db
      .select({
        email: parties.email,
        nameFa: parties.nameFa,
        nameEn: parties.nameEn,
      })
      .from(parties)
      .where(
        and(eq(parties.workspaceId, auth.workspaceId), eq(parties.id, inv.partyId)),
      )
      .limit(1),
  ]);

  if (!ws) throw new Error('Workspace not found.');
  const toEmail = party?.email?.trim().toLowerCase() || '';
  if (!toEmail || !toEmail.includes('@') || toEmail.endsWith('.local')) {
    throw new Error('Customer does not have a valid email address.');
  }

  const wsLocale = ws.locale || 'en';
  const isFa = wsLocale === 'fa';
  const fxSnap = await getWorkspaceFxRates(auth.workspaceId);
  const invCur: CurrencyCode = isSupportedCurrency(inv.currencyCode)
    ? inv.currencyCode
    : 'USD';
  const rate = inv.fxRateMicros
    ? microsToRate(inv.fxRateMicros)
    : (fxSnap.rates[invCur] ?? 1);
  const totalBilled = (inv.totalCents / 100) * rate;
  const totalFormatted = `${totalBilled.toLocaleString(isFa ? 'fa-IR' : 'en-US', {
    minimumFractionDigits: invCur === 'IRT' ? 0 : 2,
    maximumFractionDigits: invCur === 'IRT' ? 0 : 2,
  })} ${invCur}`;

  let payUrl: string | null = null;
  if (inv.status !== 'paid' && inv.status !== 'credited') {
    try {
      const link = await createOrGetInvoicePaymentLink(
        auth,
        inv.id,
        {},
        originUrl,
        ipAddress,
      );
      payUrl = link.payUrl;
    } catch {
      payUrl = null;
    }
  }

  const wsName =
    ws.businessLegalName?.trim() ||
    (isFa ? ws.nameFa || ws.nameEn : ws.nameEn || ws.nameFa);
  const mailRes = await sendInvoiceIssuedEmail({
    toEmail,
    customerName: isFa
      ? party?.nameFa || party?.nameEn || toEmail
      : party?.nameEn || party?.nameFa || toEmail,
    invoiceNumber: inv.number,
    totalFormatted,
    dueDateText: inv.dueDate ? inv.dueDate.toISOString().slice(0, 10) : null,
    payUrl,
    workspaceName: wsName,
    locale: wsLocale,
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'finance.invoice.emailed',
    entityType: 'invoice',
    entityId: inv.id,
    afterJson: {
      toEmail,
      delivered: mailRes.delivered,
      skipped: Boolean(mailRes.skipped),
    },
    ipAddress,
  });

  return {
    delivered: mailRes.delivered,
    skipped: mailRes.skipped,
    toEmail,
    error: mailRes.error,
  };
}
