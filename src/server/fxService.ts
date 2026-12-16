import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { workspaceFxRates } from '../db/schema.ts';
import type { CurrencyCode, FxRateEntry, FxRateSource } from '../types/os.ts';
import type { AuthContext } from './auth.ts';
import { recordAuditLog } from './platformService.ts';

export const ALL_SUPPORTED_CURRENCIES: CurrencyCode[] = [
  'USD',
  'EUR',
  'GBP',
  'AED',
  'SAR',
  'TRY',
  'CAD',
  'AUD',
  'IRT',
];

export const DEFAULT_FX_RATES: Record<CurrencyCode, number> = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
  AED: 3.67,
  SAR: 3.75,
  TRY: 34.5,
  CAD: 1.38,
  AUD: 1.52,
  IRT: 68000,
};

// Fixed trusted HTTPS allowlist endpoint (zero user-controlled URL / zero SSRF)
const LIVE_FX_API_URL = 'https://open.er-api.com/v6/latest/USD';

const LIVE_SYNC_CURRENCIES: CurrencyCode[] = [
  'EUR',
  'GBP',
  'AED',
  'SAR',
  'TRY',
  'CAD',
  'AUD',
];

const liveFxResponseSchema = z.object({
  result: z.string().optional(),
  rates: z.record(z.string(), z.number().finite().positive()),
});

export function rateToMicros(rate: number): number {
  return Math.max(1, Math.round(rate * 1_000_000));
}

export function microsToRate(micros: number): number {
  if (!Number.isFinite(micros) || micros <= 0) return 1;
  const val = micros / 1_000_000;
  return val >= 100 ? Number(val.toFixed(2)) : Number(val.toFixed(6));
}

export function isSupportedCurrency(value: unknown): value is CurrencyCode {
  return (
    typeof value === 'string' &&
    (ALL_SUPPORTED_CURRENCIES as string[]).includes(value)
  );
}

export async function getWorkspaceFxRates(
  workspaceId: string,
  txDb: Pick<typeof db, 'select'> = db,
): Promise<{
  rates: Record<CurrencyCode, number>;
  entries: FxRateEntry[];
}> {
  const rows = await txDb
    .select()
    .from(workspaceFxRates)
    .where(eq(workspaceFxRates.workspaceId, workspaceId));

  const byCode = new Map(rows.map((r) => [r.currencyCode, r]));
  const rates: Record<CurrencyCode, number> = { ...DEFAULT_FX_RATES };
  const entries: FxRateEntry[] = [];

  for (const code of ALL_SUPPORTED_CURRENCIES) {
    if (code === 'USD') {
      rates.USD = 1;
      entries.push({
        currency: 'USD',
        ratePerUsd: 1,
        source: 'default',
      });
      continue;
    }

    const row = byCode.get(code);
    if (row && row.ratePerUsdMicros > 0) {
      const rate = microsToRate(row.ratePerUsdMicros);
      rates[code] = rate;
      const src: FxRateSource =
        row.source === 'live' || row.source === 'manual' ? row.source : 'default';
      entries.push({
        currency: code,
        ratePerUsd: rate,
        source: src,
        updatedAt: row.updatedAt.toISOString(),
        updatedByName: row.updatedByName ?? undefined,
      });
    } else {
      entries.push({
        currency: code,
        ratePerUsd: DEFAULT_FX_RATES[code],
        source: 'default',
      });
    }
  }

  return { rates, entries };
}

export async function upsertWorkspaceFxRates(
  auth: AuthContext,
  updates: Partial<Record<CurrencyCode, number>>,
  ipAddress: string | null,
): Promise<{
  rates: Record<CurrencyCode, number>;
  entries: FxRateEntry[];
}> {
  const now = new Date();
  const applied: Record<string, number> = {};

  for (const [code, rawRate] of Object.entries(updates)) {
    if (!isSupportedCurrency(code) || code === 'USD') continue;
    if (typeof rawRate !== 'number' || !Number.isFinite(rawRate) || rawRate <= 0) {
      continue;
    }
    if (rawRate > 100_000_000) continue;

    const micros = rateToMicros(rawRate);
    applied[code] = microsToRate(micros);

    const [existing] = await db
      .select({ id: workspaceFxRates.id })
      .from(workspaceFxRates)
      .where(
        and(
          eq(workspaceFxRates.workspaceId, auth.workspaceId),
          eq(workspaceFxRates.currencyCode, code),
        ),
      )
      .limit(1);

    if (existing) {
      await db
        .update(workspaceFxRates)
        .set({
          ratePerUsdMicros: micros,
          source: 'manual',
          updatedByName: auth.fullName,
          updatedAt: now,
        })
        .where(eq(workspaceFxRates.id, existing.id));
    } else {
      await db.insert(workspaceFxRates).values({
        id: `fx_${crypto.randomBytes(6).toString('hex')}`,
        workspaceId: auth.workspaceId,
        currencyCode: code,
        ratePerUsdMicros: micros,
        source: 'manual',
        updatedByName: auth.fullName,
        updatedAt: now,
      });
    }
  }

  if (Object.keys(applied).length > 0) {
    await recordAuditLog({
      organizationId: auth.organizationId,
      workspaceId: auth.workspaceId,
      actorUserId: auth.userId,
      actorEmail: auth.email,
      actorName: auth.fullName,
      action: 'finance.fx_rates.updated',
      entityType: 'workspace_fx_rates',
      entityId: auth.workspaceId,
      afterJson: applied,
      ipAddress,
    });
  }

  return getWorkspaceFxRates(auth.workspaceId);
}

export async function syncLiveWorkspaceFxRates(
  auth: AuthContext,
  ipAddress: string | null,
): Promise<{
  rates: Record<CurrencyCode, number>;
  entries: FxRateEntry[];
  syncedCurrencies: CurrencyCode[];
  syncedAt: string;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  let rawJson: unknown;
  try {
    const res = await fetch(LIVE_FX_API_URL, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`FX provider responded with HTTP ${res.status}`);
    }
    rawJson = await res.json();
  } finally {
    clearTimeout(timer);
  }

  const parsed = liveFxResponseSchema.safeParse(rawJson);
  if (!parsed.success) {
    throw new Error('FX provider returned an unexpected response format.');
  }

  const now = new Date();
  const syncedCurrencies: CurrencyCode[] = [];
  const applied: Record<string, number> = {};

  for (const code of LIVE_SYNC_CURRENCIES) {
    const marketRate = parsed.data.rates[code];
    if (typeof marketRate !== 'number' || !Number.isFinite(marketRate) || marketRate <= 0) {
      continue;
    }
    const micros = rateToMicros(marketRate);
    syncedCurrencies.push(code);
    applied[code] = microsToRate(micros);

    const [existing] = await db
      .select({ id: workspaceFxRates.id })
      .from(workspaceFxRates)
      .where(
        and(
          eq(workspaceFxRates.workspaceId, auth.workspaceId),
          eq(workspaceFxRates.currencyCode, code),
        ),
      )
      .limit(1);

    if (existing) {
      await db
        .update(workspaceFxRates)
        .set({
          ratePerUsdMicros: micros,
          source: 'live',
          updatedByName: auth.fullName,
          updatedAt: now,
        })
        .where(eq(workspaceFxRates.id, existing.id));
    } else {
      await db.insert(workspaceFxRates).values({
        id: `fx_${crypto.randomBytes(6).toString('hex')}`,
        workspaceId: auth.workspaceId,
        currencyCode: code,
        ratePerUsdMicros: micros,
        source: 'live',
        updatedByName: auth.fullName,
        updatedAt: now,
      });
    }
  }

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'finance.fx_rates.synced_live',
    entityType: 'workspace_fx_rates',
    entityId: auth.workspaceId,
    afterJson: applied,
    ipAddress,
  });

  const snapshot = await getWorkspaceFxRates(auth.workspaceId);
  return {
    ...snapshot,
    syncedCurrencies,
    syncedAt: now.toISOString(),
  };
}

/**
 * Computes realized FX Gain/Loss in USD cents when settling a foreign-currency invoice
 * whose FX rate locked at issue differs from the current settlement FX rate.
 * Positive = FX Gain (received more in base USD terms); Negative = FX Loss.
 */
export function computeRealizedFxGainLossCents(params: {
  settledAmountUsdCents: number;
  issueRatePerUsd: number;
  settlementRatePerUsd: number;
}): number {
  const { settledAmountUsdCents, issueRatePerUsd, settlementRatePerUsd } = params;
  if (
    settledAmountUsdCents <= 0 ||
    !Number.isFinite(issueRatePerUsd) ||
    !Number.isFinite(settlementRatePerUsd) ||
    issueRatePerUsd <= 0 ||
    settlementRatePerUsd <= 0
  ) {
    return 0;
  }
  // Foreign currency amount billed = settledAmountUsdCents * issueRatePerUsd
  // Value of that foreign cash at settlement in USD cents = foreignAmount / settlementRatePerUsd
  const valueAtSettlementUsdCents = Math.round(
    (settledAmountUsdCents * issueRatePerUsd) / settlementRatePerUsd,
  );
  return valueAtSettlementUsdCents - settledAmountUsdCents;
}
