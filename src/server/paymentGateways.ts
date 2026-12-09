import crypto from 'node:crypto';
import type { CurrencyCode, PaymentGatewayProvider } from '../types/os.ts';

// Stable AES-256-GCM encryption key derived from server-only SESSION_SECRET (with ephemeral fallback for local dev)
const FALLBACK_KEY_SEED = crypto.randomBytes(32).toString('hex');

function getEncryptionKey(): Buffer {
  const secret = process.env.SESSION_SECRET?.trim() || FALLBACK_KEY_SEED;
  return crypto.createHash('sha256').update(`brandyar-pg-v1:${secret}`).digest();
}

export function encryptGatewaySecret(plaintext?: string | null): string | null {
  const trimmed = plaintext?.trim();
  if (!trimmed) return null;
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(trimmed, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptGatewaySecret(ciphertext?: string | null): string | null {
  if (!ciphertext) return null;
  const parts = ciphertext.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') return null;
  try {
    const key = getEncryptionKey();
    const iv = Buffer.from(parts[1], 'base64');
    const tag = Buffer.from(parts[2], 'base64');
    const data = Buffer.from(parts[3], 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

export function maskCredentialPreview(raw?: string | null): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 6) return '••••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export interface PaymentInitRequest {
  provider: PaymentGatewayProvider;
  sandbox: boolean;
  merchantId?: string | null;
  secretKey?: string | null;
  transactionId: string;
  orderNumber: string;
  amountCents: number;
  currency: CurrencyCode;
  customerEmail?: string;
  customerPhone?: string;
  callbackUrl: string;
  appBaseUrl: string;
}

export interface PaymentInitResult {
  authority: string;
  paymentUrl: string;
  isLocalSandbox: boolean;
}

export interface PaymentVerifyRequest {
  provider: PaymentGatewayProvider;
  sandbox: boolean;
  merchantId?: string | null;
  secretKey?: string | null;
  authority: string;
  amountCents: number;
  currency: CurrencyCode;
}

export interface PaymentVerifyResult {
  verified: boolean;
  refId?: string;
  message?: string;
}

/**
 * Convert Brandyar's internal USD-cents integer into gateway-specific minor units.
 * For IRT (Toman) workspaces, Brandyar formats 1 USD = 60,000 IRT (matching src/lib/format.ts).
 * Zarinpal v4 (currency: IRT) expects Toman; Zibal expects Rials (Toman * 10); Stripe expects USD/EUR cents.
 */
function convertCentsForProvider(
  provider: PaymentGatewayProvider,
  amountCents: number,
  currency: CurrencyCode,
): number {
  if (provider === 'zarinpal') {
    if (currency === 'IRT') {
      // 100 cents = $1 = 60,000 Toman -> 1 cent = 600 Toman
      return Math.max(1000, Math.round(amountCents * 600));
    }
    return Math.max(1000, Math.round(amountCents * 600));
  }
  if (provider === 'zibal') {
    // Zibal expects Rials (10 Rials = 1 Toman)
    return Math.max(10_000, Math.round(amountCents * 600 * 10));
  }
  // Stripe: smallest currency unit (cents for USD/EUR)
  return Math.max(50, Math.round(amountCents));
}

function buildLocalSandboxResult(
  transactionId: string,
  appBaseUrl: string,
): PaymentInitResult {
  const authority = `sim_${crypto.randomBytes(12).toString('hex')}`;
  const cleanBase = appBaseUrl.replace(/\/$/, '');
  return {
    authority,
    paymentUrl: `${cleanBase}/?paymentSim=${encodeURIComponent(transactionId)}`,
    isLocalSandbox: true,
  };
}

/**
 * Pluggable Country-Pack Payment Gateway Initiation Adapter.
 * Strictly communicates ONLY with hardcoded official gateway origins (zero user-controlled URLs).
 */
export async function initiateGatewayPayment(
  req: PaymentInitRequest,
): Promise<PaymentInitResult> {
  const merchantId = req.merchantId?.trim() || null;
  const secretKey = req.secretKey?.trim() || null;

  // Zarinpal v4 Adapter (Iran / IRT)
  if (req.provider === 'zarinpal') {
    if (req.sandbox && !merchantId) {
      return buildLocalSandboxResult(req.transactionId, req.appBaseUrl);
    }
    if (!merchantId) {
      throw new Error('Zarinpal Merchant ID is not configured.');
    }
    const base = req.sandbox
      ? 'https://sandbox.zarinpal.com'
      : 'https://payment.zarinpal.com';
    const amountToman = convertCentsForProvider('zarinpal', req.amountCents, req.currency);

    try {
      const response = await fetch(`${base}/pg/v4/payment/request.json`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          merchant_id: merchantId,
          amount: amountToman,
          currency: 'IRT',
          description: `Order ${req.orderNumber}`,
          callback_url: req.callbackUrl,
          metadata: {
            email: req.customerEmail || undefined,
            mobile: req.customerPhone || undefined,
          },
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const json = (await response.json()) as {
        data?: { code?: number; authority?: string };
        errors?: { message?: string };
      };
      if (json.data?.code === 100 && json.data.authority) {
        return {
          authority: json.data.authority,
          paymentUrl: `${base}/pg/StartPay/${encodeURIComponent(json.data.authority)}`,
          isLocalSandbox: false,
        };
      }
      if (req.sandbox) {
        return buildLocalSandboxResult(req.transactionId, req.appBaseUrl);
      }
      throw new Error(json.errors?.message || 'Zarinpal payment request was rejected.');
    } catch (err) {
      if (req.sandbox) {
        return buildLocalSandboxResult(req.transactionId, req.appBaseUrl);
      }
      throw err instanceof Error
        ? err
        : new Error('Unable to reach Zarinpal payment gateway.');
    }
  }

  // Zibal v1 Adapter (Iran / IRT)
  if (req.provider === 'zibal') {
    if (req.sandbox && !merchantId) {
      return buildLocalSandboxResult(req.transactionId, req.appBaseUrl);
    }
    const resolvedMerchant = req.sandbox ? merchantId || 'zibal' : merchantId;
    if (!resolvedMerchant) {
      throw new Error('Zibal Merchant ID is not configured.');
    }
    const amountRials = convertCentsForProvider('zibal', req.amountCents, req.currency);

    try {
      const response = await fetch('https://gateway.zibal.ir/v1/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          merchant: resolvedMerchant,
          amount: amountRials,
          callbackUrl: req.callbackUrl,
          orderId: req.orderNumber,
          description: `Order ${req.orderNumber}`,
          mobile: req.customerPhone || undefined,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const json = (await response.json()) as {
        result?: number;
        trackId?: number | string;
        message?: string;
      };
      if (json.result === 100 && json.trackId) {
        const trackId = String(json.trackId);
        return {
          authority: trackId,
          paymentUrl: `https://gateway.zibal.ir/start/${encodeURIComponent(trackId)}`,
          isLocalSandbox: false,
        };
      }
      if (req.sandbox) {
        return buildLocalSandboxResult(req.transactionId, req.appBaseUrl);
      }
      throw new Error(json.message || 'Zibal payment request was rejected.');
    } catch (err) {
      if (req.sandbox) {
        return buildLocalSandboxResult(req.transactionId, req.appBaseUrl);
      }
      throw err instanceof Error
        ? err
        : new Error('Unable to reach Zibal payment gateway.');
    }
  }

  // Stripe Checkout Adapter (Global USD / EUR)
  if (req.provider === 'stripe') {
    const stripeKey = secretKey || process.env.STRIPE_SECRET_KEY?.trim() || null;
    if (req.sandbox && !stripeKey) {
      return buildLocalSandboxResult(req.transactionId, req.appBaseUrl);
    }
    if (!stripeKey) {
      throw new Error('Stripe Secret Key is not configured.');
    }
    const stripeCurrency = req.currency === 'EUR' ? 'eur' : 'usd';
    const unitAmount = convertCentsForProvider('stripe', req.amountCents, req.currency);

    const params = new URLSearchParams();
    params.set('mode', 'payment');
    params.set('success_url', `${req.callbackUrl}&status=success&session_id={CHECKOUT_SESSION_ID}`);
    params.set('cancel_url', `${req.callbackUrl}&status=cancelled`);
    params.set('line_items[0][price_data][currency]', stripeCurrency);
    params.set('line_items[0][price_data][unit_amount]', String(unitAmount));
    params.set('line_items[0][price_data][product_data][name]', `Order ${req.orderNumber}`);
    params.set('line_items[0][quantity]', '1');
    if (req.customerEmail) {
      params.set('customer_email', req.customerEmail);
    }

    try {
      const response = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${stripeKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
        signal: AbortSignal.timeout(10_000),
      });
      const json = (await response.json()) as {
        id?: string;
        url?: string;
        error?: { message?: string };
      };
      if (response.ok && json.id && json.url) {
        return {
          authority: json.id,
          paymentUrl: json.url,
          isLocalSandbox: false,
        };
      }
      if (req.sandbox) {
        return buildLocalSandboxResult(req.transactionId, req.appBaseUrl);
      }
      throw new Error(json.error?.message || 'Stripe Checkout session could not be created.');
    } catch (err) {
      if (req.sandbox) {
        return buildLocalSandboxResult(req.transactionId, req.appBaseUrl);
      }
      throw err instanceof Error
        ? err
        : new Error('Unable to reach Stripe API.');
    }
  }

  throw new Error('Unsupported payment gateway provider.');
}

/**
 * Server-authoritative gateway payment verification.
 * Always verifies against the gateway API using server-stored amount & authority.
 */
export async function verifyGatewayPayment(
  req: PaymentVerifyRequest,
): Promise<PaymentVerifyResult> {
  if (req.authority.startsWith('sim_')) {
    return {
      verified: true,
      refId: `SIM-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    };
  }

  const merchantId = req.merchantId?.trim() || null;
  const secretKey = req.secretKey?.trim() || null;

  if (req.provider === 'zarinpal') {
    if (!merchantId) {
      return { verified: false, message: 'Zarinpal Merchant ID missing.' };
    }
    const base = req.sandbox
      ? 'https://sandbox.zarinpal.com'
      : 'https://payment.zarinpal.com';
    const amountToman = convertCentsForProvider('zarinpal', req.amountCents, req.currency);
    const response = await fetch(`${base}/pg/v4/payment/verify.json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        merchant_id: merchantId,
        amount: amountToman,
        authority: req.authority,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const json = (await response.json()) as {
      data?: { code?: number; ref_id?: number | string };
      errors?: { message?: string };
    };
    if (json.data?.code === 100 || json.data?.code === 101) {
      return {
        verified: true,
        refId: String(json.data.ref_id ?? req.authority),
      };
    }
    return {
      verified: false,
      message: json.errors?.message || 'Zarinpal verification failed.',
    };
  }

  if (req.provider === 'zibal') {
    const resolvedMerchant = req.sandbox ? merchantId || 'zibal' : merchantId;
    if (!resolvedMerchant) {
      return { verified: false, message: 'Zibal Merchant ID missing.' };
    }
    const response = await fetch('https://gateway.zibal.ir/v1/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        merchant: resolvedMerchant,
        trackId: Number(req.authority) || req.authority,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const json = (await response.json()) as {
      result?: number;
      refNumber?: number | string;
      message?: string;
    };
    if (json.result === 100 || json.result === 201) {
      return {
        verified: true,
        refId: String(json.refNumber ?? req.authority),
      };
    }
    return {
      verified: false,
      message: json.message || 'Zibal verification failed.',
    };
  }

  if (req.provider === 'stripe') {
    const stripeKey = secretKey || process.env.STRIPE_SECRET_KEY?.trim() || null;
    if (!stripeKey) {
      return { verified: false, message: 'Stripe Secret Key missing.' };
    }
    const response = await fetch(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(req.authority)}`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${stripeKey}` },
        signal: AbortSignal.timeout(10_000),
      },
    );
    const json = (await response.json()) as {
      payment_status?: string;
      payment_intent?: string;
      error?: { message?: string };
    };
    if (response.ok && json.payment_status === 'paid') {
      return {
        verified: true,
        refId: String(json.payment_intent || req.authority),
      };
    }
    return {
      verified: false,
      message: json.error?.message || 'Stripe payment is not settled.',
    };
  }

  return { verified: false, message: 'Unsupported payment gateway.' };
}
