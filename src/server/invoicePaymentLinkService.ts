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
  platformPaymentGateways,
  storePaymentGateways,
  treasuryAccounts,
  treasuryTransactions,
  workspaces,
} from '../db/schema.ts';
import type { CurrencyCode } from '../types/os.ts';
import type { AuthContext } from './auth.ts';
import {
  computeRealizedFxGainLossCents,
  getWorkspaceFxRates,
  isSupportedCurrency,
  microsToRate,
} from './fxService.ts';
import { decryptGatewaySecret } from './paymentGateways.ts';
import { sendInvoiceIssuedEmail, sendPaymentReceiptEmail } from './emailService.ts';
import { recordAuditLog } from './platformService.ts';
import {
  getTaxTreatmentLegalNote,
  isInvoiceTaxTreatment,
  type InvoiceTaxTreatment,
} from '../lib/internationalTax.ts';

export type InvoicePayProvider = 'stripe' | 'paypal';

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

const PAYPAL_SUPPORTED_CURRENCIES = new Set<CurrencyCode>([
  'USD',
  'EUR',
  'GBP',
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
  if (provider === 'stripe') {
    return STRIPE_SUPPORTED_CURRENCIES.has(preferred) ? preferred : 'USD';
  }
  return PAYPAL_SUPPORTED_CURRENCIES.has(preferred) ? preferred : 'USD';
}

function estimateProcessingFeeCents(
  provider: InvoicePayProvider,
  grossUsdCents: number,
): number {
  if (grossUsdCents <= 100) return 0;
  // Standard international online card/PayPal processing fee: 2.9% + $0.30 (Stripe) / 3.49% + $0.49 (PayPal)
  const pct = provider === 'paypal' ? 0.0349 : 0.029;
  const fixed = provider === 'paypal' ? 49 : 30;
  const fee = Math.round(grossUsdCents * pct) + fixed;
  return Math.max(0, Math.min(grossUsdCents - 1, fee));
}

async function resolveStripeKeyForWorkspace(workspaceId: string): Promise<{
  secretKey: string | null;
  sandbox: boolean;
}> {
  const [wsGw] = await db
    .select()
    .from(storePaymentGateways)
    .where(
      and(
        eq(storePaymentGateways.workspaceId, workspaceId),
        eq(storePaymentGateways.provider, 'stripe'),
      ),
    )
    .limit(1);
  const wsKey = wsGw?.secretKeyEnc ? decryptGatewaySecret(wsGw.secretKeyEnc) : null;
  if (wsKey) {
    return { secretKey: wsKey, sandbox: Boolean(wsGw?.sandbox) };
  }

  const [platGw] = await db
    .select()
    .from(platformPaymentGateways)
    .where(eq(platformPaymentGateways.provider, 'stripe'))
    .limit(1);
  const platKey = platGw?.secretKeyEnc
    ? decryptGatewaySecret(platGw.secretKeyEnc)
    : null;
  const envKey = process.env.STRIPE_SECRET_KEY?.trim() || null;
  const resolved = platKey || envKey;
  return {
    secretKey: resolved,
    sandbox: Boolean(wsGw?.sandbox ?? platGw?.sandbox ?? !resolved),
  };
}

async function resolvePayPalCredsForWorkspace(): Promise<{
  clientId: string | null;
  clientSecret: string | null;
  sandbox: boolean;
}> {
  const [platGw] = await db
    .select()
    .from(platformPaymentGateways)
    .where(eq(platformPaymentGateways.provider, 'paypal'))
    .limit(1);
  const clientId =
    (platGw?.merchantIdEnc ? decryptGatewaySecret(platGw.merchantIdEnc) : null) ||
    process.env.PAYPAL_CLIENT_ID?.trim() ||
    null;
  const clientSecret =
    (platGw?.secretKeyEnc ? decryptGatewaySecret(platGw.secretKeyEnc) : null) ||
    process.env.PAYPAL_CLIENT_SECRET?.trim() ||
    null;
  return {
    clientId,
    clientSecret,
    sandbox: Boolean(platGw?.sandbox ?? (!clientId || !clientSecret)),
  };
}

async function getPayPalToken(
  clientId: string,
  clientSecret: string,
  sandbox: boolean,
): Promise<string> {
  const base = sandbox
    ? 'https://api-m.sandbox.paypal.com'
    : 'https://api-m.paypal.com';
  const basic = Buffer.from(`${clientId}:${clientSecret}`, 'utf8').toString('base64');
  const res = await fetch(`${base}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    error_description?: string;
  };
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || 'PayPal authentication failed.');
  }
  return data.access_token;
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

  const provider: InvoicePayProvider =
    options.provider === 'paypal' ? 'paypal' : 'stripe';
  const invCurrency: CurrencyCode = isSupportedCurrency(inv.currencyCode)
    ? inv.currencyCode
    : isSupportedCurrency(ws.currency)
      ? ws.currency
      : 'USD';
  const gatewayCurrency = resolveGatewayCurrency(provider, invCurrency);
  const fxSnap = await getWorkspaceFxRates(workspaceId);
  const lockedRate =
    inv.fxRateMicros && invCurrency === gatewayCurrency
      ? microsToRate(inv.fxRateMicros)
      : (fxSnap.rates[gatewayCurrency] ?? 1);
  const billedMinor = Math.max(50, Math.round(remainingCents * lockedRate));
  const cleanBase = appBaseUrl.replace(/\/$/, '');

  // Reuse existing active link for the same invoice if amount matches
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
      l.currencyCode === gatewayCurrency,
  );
  if (reusable) {
    return {
      id: reusable.id,
      invoiceId: inv.id,
      token: reusable.token,
      payUrl: `${cleanBase}/?payInvoice=${encodeURIComponent(reusable.token)}`,
      provider: reusable.provider === 'paypal' ? 'paypal' : 'stripe',
      currencyCode: gatewayCurrency,
      amountUsd: fromCents(reusable.amountCents),
      billedAmount: fromCents(reusable.billedAmountMinor),
      status: reusable.status,
      sandbox: reusable.sandbox,
      createdAt: reusable.createdAt.toISOString(),
    };
  }

  const stripeConf = await resolveStripeKeyForWorkspace(workspaceId);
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
    sandbox: stripeConf.sandbox,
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
    sandbox: stripeConf.sandbox,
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
      l.amountCents === remainingCents,
  );
  if (active) return active.token;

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
  const gatewayCurrency = resolveGatewayCurrency('stripe', invCurrency);
  const fxSnap = await getWorkspaceFxRates(workspaceId);
  const lockedRate =
    inv.fxRateMicros && invCurrency === gatewayCurrency
      ? microsToRate(inv.fxRateMicros)
      : (fxSnap.rates[gatewayCurrency] ?? 1);
  const billedMinor = Math.max(50, Math.round(remainingCents * lockedRate));
  const stripeConf = await resolveStripeKeyForWorkspace(workspaceId);
  const token = crypto.randomBytes(24).toString('base64url');

  await db.insert(invoicePaymentLinks).values({
    id: uid('ipl'),
    workspaceId,
    invoiceId,
    token,
    provider: 'stripe',
    currencyCode: gatewayCurrency,
    amountCents: remainingCents,
    billedAmountMinor: billedMinor,
    feeCents: 0,
    status: 'active',
    sandbox: stripeConf.sandbox,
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

  const [stripeConf, paypalConf] = await Promise.all([
    resolveStripeKeyForWorkspace(ws.id),
    resolvePayPalCredsForWorkspace(),
  ]);

  return {
    token: link.token,
    status: isSettled
      ? 'paid'
      : (link.status as PublicInvoicePayDetails['status']),
    sandbox: stripeConf.sandbox,
    provider: link.provider === 'paypal' ? 'paypal' : 'stripe',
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
    providers: [
      {
        id: 'stripe',
        labelEn: 'Credit / Debit Card (Stripe)',
        labelFa: 'کارت بین‌المللی (Stripe)',
        sandbox: stripeConf.sandbox,
      },
      {
        id: 'paypal',
        labelEn: 'PayPal Express',
        labelFa: 'پی‌پال (PayPal)',
        sandbox: paypalConf.sandbox,
      },
    ],
  };
}

/**
 * Initiates a hosted Stripe Checkout or PayPal Order (or local Sandbox checkout) for a public invoice link.
 */
export async function initiatePublicInvoiceCheckout(
  token: string,
  provider: InvoicePayProvider,
  appBaseUrl: string,
): Promise<{
  paymentUrl?: string;
  isLocalSandbox: boolean;
  sessionId: string;
}> {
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
    .select({ email: parties.email })
    .from(parties)
    .where(and(eq(parties.workspaceId, ws.id), eq(parties.id, inv.partyId)))
    .limit(1);

  const invCurrency: CurrencyCode = isSupportedCurrency(link.currencyCode)
    ? link.currencyCode
    : 'USD';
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

  if (provider === 'stripe') {
    const { secretKey, sandbox } = await resolveStripeKeyForWorkspace(ws.id);
    if (!secretKey) {
      if (!sandbox) {
        throw new Error('Stripe gateway is not configured for this workspace.');
      }
      const simId = `sim_inv_${crypto.randomBytes(10).toString('hex')}`;
      await db
        .update(invoicePaymentLinks)
        .set({
          provider: 'stripe',
          currencyCode: gatewayCurrency,
          amountCents: remainingCents,
          billedAmountMinor: billedMinor,
          gatewaySessionId: simId,
          status: 'pending',
          sandbox: true,
        })
        .where(eq(invoicePaymentLinks.id, link.id));
      return { isLocalSandbox: true, sessionId: simId };
    }

    const params = new URLSearchParams();
    params.set('mode', 'payment');
    params.set(
      'success_url',
      `${callbackUrl}&status=success&session_id={CHECKOUT_SESSION_ID}`,
    );
    params.set('cancel_url', `${cleanBase}/?payInvoice=${encodeURIComponent(link.token)}&cancelled=1`);
    params.set('line_items[0][price_data][currency]', gatewayCurrency.toLowerCase());
    params.set('line_items[0][price_data][unit_amount]', String(billedMinor));
    params.set(
      'line_items[0][price_data][product_data][name]',
      `${ws.businessLegalName || ws.nameEn || ws.nameFa} — Invoice ${inv.number}`,
    );
    params.set('line_items[0][quantity]', '1');
    params.set('client_reference_id', link.id);
    params.set('metadata[kind]', 'customer_invoice');
    params.set('metadata[invoicePaymentLinkId]', link.id);
    params.set('metadata[invoiceId]', inv.id);
    params.set('metadata[workspaceId]', ws.id);
    if (party?.email && party.email.includes('@')) {
      params.set('customer_email', party.email);
    }

    const resp = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
      signal: AbortSignal.timeout(10_000),
    });
    const json = (await resp.json().catch(() => ({}))) as {
      id?: string;
      url?: string;
      error?: { message?: string };
    };
    if (resp.ok && json.id && json.url) {
      await db
        .update(invoicePaymentLinks)
        .set({
          provider: 'stripe',
          currencyCode: gatewayCurrency,
          amountCents: remainingCents,
          billedAmountMinor: billedMinor,
          gatewaySessionId: json.id,
          gatewayPaymentUrl: json.url,
          status: 'pending',
          sandbox,
        })
        .where(eq(invoicePaymentLinks.id, link.id));
      return { paymentUrl: json.url, isLocalSandbox: false, sessionId: json.id };
    }
    if (sandbox) {
      const simId = `sim_inv_${crypto.randomBytes(10).toString('hex')}`;
      await db
        .update(invoicePaymentLinks)
        .set({
          provider: 'stripe',
          gatewaySessionId: simId,
          status: 'pending',
          sandbox: true,
        })
        .where(eq(invoicePaymentLinks.id, link.id));
      return { isLocalSandbox: true, sessionId: simId };
    }
    throw new Error(json.error?.message || 'Unable to start Stripe Checkout.');
  }

  // PayPal REST v2 Orders API
  const { clientId, clientSecret, sandbox } = await resolvePayPalCredsForWorkspace();
  if (!clientId || !clientSecret) {
    if (!sandbox) {
      throw new Error('PayPal credentials are not configured.');
    }
    const simId = `sim_pp_${crypto.randomBytes(10).toString('hex')}`;
    await db
      .update(invoicePaymentLinks)
      .set({
        provider: 'paypal',
        currencyCode: gatewayCurrency,
        amountCents: remainingCents,
        billedAmountMinor: billedMinor,
        gatewaySessionId: simId,
        status: 'pending',
        sandbox: true,
      })
      .where(eq(invoicePaymentLinks.id, link.id));
    return { isLocalSandbox: true, sessionId: simId };
  }

  const accessToken = await getPayPalToken(clientId, clientSecret, sandbox);
  const ppBase = sandbox
    ? 'https://api-m.sandbox.paypal.com'
    : 'https://api-m.paypal.com';
  const resp = await fetch(`${ppBase}/v2/checkout/orders`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      intent: 'CAPTURE',
      purchase_units: [
        {
          reference_id: link.id,
          description: `${ws.businessLegalName || ws.nameEn} — Invoice ${inv.number}`,
          amount: {
            currency_code: gatewayCurrency,
            value: (billedMinor / 100).toFixed(2),
          },
        },
      ],
      application_context: {
        brand_name: (ws.businessLegalName || ws.nameEn || 'Brandyar').slice(0, 120),
        user_action: 'PAY_NOW',
        return_url: `${callbackUrl}&status=success`,
        cancel_url: `${cleanBase}/?payInvoice=${encodeURIComponent(link.token)}&cancelled=1`,
      },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const json = (await resp.json().catch(() => ({}))) as {
    id?: string;
    links?: Array<{ rel?: string; href?: string }>;
    message?: string;
  };
  const approveLink = json.links?.find((l) => l.rel === 'approve')?.href;
  if (resp.ok && json.id && approveLink) {
    await db
      .update(invoicePaymentLinks)
      .set({
        provider: 'paypal',
        currencyCode: gatewayCurrency,
        amountCents: remainingCents,
        billedAmountMinor: billedMinor,
        gatewaySessionId: json.id,
        gatewayPaymentUrl: approveLink,
        status: 'pending',
        sandbox,
      })
      .where(eq(invoicePaymentLinks.id, link.id));
    return { paymentUrl: approveLink, isLocalSandbox: false, sessionId: json.id };
  }
  throw new Error(json.message || 'Unable to start PayPal Checkout.');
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
      note: `Online payment via ${input.provider === 'paypal' ? 'PayPal' : 'Stripe'} (${link.currencyCode})`,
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
      descriptionFa: `تسویه آنلاین فاکتور ${inv.number} از طریق ${input.provider === 'paypal' ? 'PayPal' : 'Stripe'}`,
      descriptionEn: `Online invoice ${inv.number} settlement via ${input.provider === 'paypal' ? 'PayPal' : 'Stripe'}`,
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
        description: `Online settlement for Invoice ${inv.number} (${input.provider === 'paypal' ? 'PayPal' : 'Stripe'})`,
        partyId: inv.partyId,
        invoiceId: inv.id,
        journalEntryId: entryId,
        reconciled: true,
        reconciledAt: now,
        txDate: now,
        createdByName: input.provider === 'paypal' ? 'PayPal Gateway' : 'Stripe Gateway',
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

  const provider: InvoicePayProvider =
    query.provider === 'paypal' || link.provider === 'paypal' ? 'paypal' : 'stripe';

  if (provider === 'stripe') {
    const sessionId = link.gatewaySessionId || query.session_id;
    if (!sessionId) return { paid: false, token };
    const { secretKey } = await resolveStripeKeyForWorkspace(link.workspaceId);
    if (!secretKey) return { paid: false, token };

    const resp = await fetch(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${secretKey}` },
        signal: AbortSignal.timeout(10_000),
      },
    );
    const json = (await resp.json().catch(() => ({}))) as {
      id?: string;
      payment_status?: string;
      payment_intent?: string;
      amount_subtotal?: number;
      amount_total?: number;
      metadata?: { invoicePaymentLinkId?: string; kind?: string };
    };
    const ownsSession =
      sessionId === link.gatewaySessionId ||
      json.metadata?.invoicePaymentLinkId === link.id;
    const paidEnough =
      json.amount_total === undefined ||
      Number(json.amount_subtotal ?? json.amount_total) >= link.billedAmountMinor ||
      Number(json.amount_total) >= link.billedAmountMinor;
    if (resp.ok && ownsSession && json.payment_status === 'paid' && paidEnough) {
      await settleInvoicePaymentLinkTransactional({
        linkId: link.id,
        refId: String(json.payment_intent || sessionId),
        provider: 'stripe',
        ipAddress,
      });
      return { paid: true, token };
    }
    return { paid: false, token };
  }

  // PayPal capture & verify
  const orderId = link.gatewaySessionId || query.token;
  if (!orderId) return { paid: false, token };
  const { clientId, clientSecret, sandbox } = await resolvePayPalCredsForWorkspace();
  if (!clientId || !clientSecret) return { paid: false, token };

  const accessToken = await getPayPalToken(clientId, clientSecret, sandbox);
  const ppBase = sandbox
    ? 'https://api-m.sandbox.paypal.com'
    : 'https://api-m.paypal.com';
  const capRes = await fetch(
    `${ppBase}/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(10_000),
    },
  );
  const capJson = (await capRes.json().catch(() => ({}))) as {
    status?: string;
    purchase_units?: Array<{
      reference_id?: string;
      payments?: { captures?: Array<{ id?: string; status?: string }> };
    }>;
  };
  const firstUnit = capJson.purchase_units?.[0];
  const capture = firstUnit?.payments?.captures?.[0];
  const ownsOrder =
    orderId === link.gatewaySessionId || firstUnit?.reference_id === link.id;
  if (
    capRes.ok &&
    ownsOrder &&
    (capJson.status === 'COMPLETED' || capture?.status === 'COMPLETED')
  ) {
    await settleInvoicePaymentLinkTransactional({
      linkId: link.id,
      refId: capture?.id || orderId,
      provider: 'paypal',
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
  await settleInvoicePaymentLinkTransactional({
    linkId: link.id,
    refId,
    provider: link.provider === 'paypal' ? 'paypal' : 'stripe',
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
        { provider: 'stripe' },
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
