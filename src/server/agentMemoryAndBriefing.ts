import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import { and, asc, desc, eq, inArray, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  aiMessages,
  aiPendingActions,
  aiThreads,
  aiWorkspaceMemory,
  catalogItems,
  crmDeals,
  invoices,
  parties,
  workspaceModules,
  workspaces,
  workspaceTasks,
} from '../db/schema.ts';
import type { ModuleId } from '../types/os.ts';
import type { AuthContext } from './auth.ts';
import { getAllowedOwnerUserIds, getOwnedPartyIds } from './dataScope.ts';
import { getRuntimeEdition } from './edition.ts';
import { DEFAULT_FX_RATES, getWorkspaceFxRates } from './fxService.ts';
import { hasEffectivePermission } from './rbac.ts';
import { getTreasuryOverview } from './treasuryService.ts';

export const AGENT_MODEL = 'gemini-4-hydrogen';
export const FAST_AI_MODEL = 'gemini-helium';

let cachedClient: { key: string; client: GoogleGenAI } | null = null;

export function getAgentGeminiClient(): GoogleGenAI | null {
  if (getRuntimeEdition() === 'desktop') return null;
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (cachedClient && cachedClient.key === apiKey) {
    return cachedClient.client;
  }
  const client = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  cachedClient = { key: apiKey, client };
  return client;
}

export function isAgentConfigured(): boolean {
  if (getRuntimeEdition() === 'desktop') return false;
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function makeAiId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

export type WorkspaceMemoryCategory = 'tone' | 'pricing' | 'sop' | 'policy' | 'general';

export interface WorkspaceMemoryItem {
  id: string;
  category: WorkspaceMemoryCategory;
  title: string;
  content: string;
  enabled: boolean;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export async function listWorkspaceAiMemory(
  workspaceId: string,
): Promise<WorkspaceMemoryItem[]> {
  const rows = await db
    .select()
    .from(aiWorkspaceMemory)
    .where(eq(aiWorkspaceMemory.workspaceId, workspaceId))
    .orderBy(desc(aiWorkspaceMemory.updatedAt))
    .limit(40);

  return rows.map((r) => ({
    id: r.id,
    category: (r.category as WorkspaceMemoryCategory) || 'general',
    title: r.title,
    content: r.content,
    enabled: r.enabled,
    createdByName: r.createdByName,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));
}

export async function createWorkspaceAiMemory(
  auth: AuthContext,
  input: {
    category: WorkspaceMemoryCategory;
    title: string;
    content: string;
  },
): Promise<WorkspaceMemoryItem> {
  const id = makeAiId('aimem');
  const now = new Date();
  await db.insert(aiWorkspaceMemory).values({
    id,
    workspaceId: auth.workspaceId,
    category: input.category,
    title: input.title.trim().slice(0, 140),
    content: input.content.trim().slice(0, 2000),
    enabled: true,
    createdByName: auth.fullName,
    createdAt: now,
    updatedAt: now,
  });

  return {
    id,
    category: input.category,
    title: input.title.trim().slice(0, 140),
    content: input.content.trim().slice(0, 2000),
    enabled: true,
    createdByName: auth.fullName,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
}

export async function toggleWorkspaceAiMemory(
  workspaceId: string,
  memoryId: string,
  enabled: boolean,
): Promise<boolean> {
  const updated = await db
    .update(aiWorkspaceMemory)
    .set({ enabled, updatedAt: new Date() })
    .where(
      and(
        eq(aiWorkspaceMemory.workspaceId, workspaceId),
        eq(aiWorkspaceMemory.id, memoryId),
      ),
    )
    .returning({ id: aiWorkspaceMemory.id });
  return updated.length > 0;
}

export async function deleteWorkspaceAiMemory(
  workspaceId: string,
  memoryId: string,
): Promise<boolean> {
  const deleted = await db
    .delete(aiWorkspaceMemory)
    .where(
      and(
        eq(aiWorkspaceMemory.workspaceId, workspaceId),
        eq(aiWorkspaceMemory.id, memoryId),
      ),
    )
    .returning({ id: aiWorkspaceMemory.id });
  return deleted.length > 0;
}

export async function getWorkspaceMemoryPromptBlock(
  workspaceId: string,
): Promise<string> {
  const rows = await db
    .select()
    .from(aiWorkspaceMemory)
    .where(
      and(
        eq(aiWorkspaceMemory.workspaceId, workspaceId),
        eq(aiWorkspaceMemory.enabled, true),
      ),
    )
    .orderBy(desc(aiWorkspaceMemory.updatedAt))
    .limit(15);

  if (rows.length === 0) return '';
  const lines = rows.map(
    (r) => `- [${r.category.toUpperCase()}] ${r.title}: ${r.content}`,
  );
  return `Workspace Custom Knowledge & Business Rules (strictly follow these):\n${lines.join('\n')}`;
}

// --- Persistent Threads & Messages ---

export interface AgentThreadSummary {
  id: string;
  title: string;
  entityType: string | null;
  entityId: string | null;
  entityLabel: string | null;
  updatedAt: string;
  createdAt: string;
}

export interface AgentPersistedMessage {
  id: string;
  threadId: string;
  role: 'user' | 'assistant';
  text: string;
  attachments?: Array<{ name: string; mimeType: string; kind: 'image' | 'document' | 'audio' }>;
  toolTraces?: unknown[];
  pendingActions?: unknown[];
  cards?: unknown[];
  navigation?: Record<string, unknown> | null;
  mutated?: boolean;
  feedback?: 'up' | 'down' | null;
  model?: string | null;
  createdAt: string;
}

export async function listAgentThreads(
  auth: AuthContext,
  limit = 25,
): Promise<AgentThreadSummary[]> {
  const rows = await db
    .select()
    .from(aiThreads)
    .where(
      and(
        eq(aiThreads.workspaceId, auth.workspaceId),
        eq(aiThreads.userId, auth.userId),
      ),
    )
    .orderBy(desc(aiThreads.updatedAt))
    .limit(Math.max(1, Math.min(50, limit)));

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    entityType: r.entityType,
    entityId: r.entityId,
    entityLabel: r.entityLabel,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));
}

export async function getAgentThreadMessages(
  auth: AuthContext,
  threadId: string,
): Promise<{ thread: AgentThreadSummary; messages: AgentPersistedMessage[] } | null> {
  const [thread] = await db
    .select()
    .from(aiThreads)
    .where(
      and(
        eq(aiThreads.id, threadId),
        eq(aiThreads.workspaceId, auth.workspaceId),
        eq(aiThreads.userId, auth.userId),
      ),
    )
    .limit(1);

  if (!thread) return null;

  const msgRows = await db
    .select()
    .from(aiMessages)
    .where(
      and(
        eq(aiMessages.threadId, threadId),
        eq(aiMessages.workspaceId, auth.workspaceId),
      ),
    )
    .orderBy(asc(aiMessages.createdAt))
    .limit(100);

  // Hydrate latest pending action statuses from ai_pending_actions
  const actionRows = await db
    .select()
    .from(aiPendingActions)
    .where(
      and(
        eq(aiPendingActions.threadId, threadId),
        eq(aiPendingActions.workspaceId, auth.workspaceId),
        eq(aiPendingActions.userId, auth.userId),
      ),
    );
  const actionById = new Map(actionRows.map((a) => [a.id, a]));

  return {
    thread: {
      id: thread.id,
      title: thread.title,
      entityType: thread.entityType,
      entityId: thread.entityId,
      entityLabel: thread.entityLabel,
      createdAt: thread.createdAt.toISOString(),
      updatedAt: thread.updatedAt.toISOString(),
    },
    messages: msgRows.map((m) => {
      const rawPending = Array.isArray(m.pendingActionsJson)
        ? (m.pendingActionsJson as Array<Record<string, unknown>>)
        : undefined;
      const hydratedPending = rawPending?.map((pa) => {
        const live = typeof pa.id === 'string' ? actionById.get(pa.id) : undefined;
        if (!live) return pa;
        return {
          ...pa,
          status: live.status,
          errorMessage: live.errorMessage ?? undefined,
          resultSummary: live.resultJson ? (live.resultJson.summary as string | undefined) : undefined,
        };
      });

      return {
        id: m.id,
        threadId: m.threadId,
        role: m.role === 'user' ? 'user' : 'assistant',
        text: m.text,
        attachments: m.attachmentsJson ?? undefined,
        toolTraces: m.toolTracesJson ?? undefined,
        pendingActions: hydratedPending,
        cards: m.cardsJson ?? undefined,
        navigation: m.navigationJson ?? undefined,
        mutated: m.mutated,
        feedback: (m.feedback as 'up' | 'down' | null) ?? null,
        model: m.model,
        createdAt: m.createdAt.toISOString(),
      };
    }),
  };
}

export async function ensureAgentThread(
  auth: AuthContext,
  opts: {
    threadId?: string;
    firstPromptText: string;
    entityContext?: { entityType: string; entityId: string; label?: string } | null;
  },
): Promise<string> {
  if (opts.threadId) {
    const [existing] = await db
      .select({ id: aiThreads.id })
      .from(aiThreads)
      .where(
        and(
          eq(aiThreads.id, opts.threadId),
          eq(aiThreads.workspaceId, auth.workspaceId),
          eq(aiThreads.userId, auth.userId),
        ),
      )
      .limit(1);
    if (existing) {
      await db
        .update(aiThreads)
        .set({ updatedAt: new Date() })
        .where(eq(aiThreads.id, existing.id));
      return existing.id;
    }
  }

  const id = makeAiId('aith');
  const titleBase = opts.firstPromptText.replace(/\s+/g, ' ').trim();
  const title =
    titleBase.length > 64
      ? `${titleBase.slice(0, 61)}...`
      : titleBase || 'New conversation';

  const now = new Date();
  await db.insert(aiThreads).values({
    id,
    workspaceId: auth.workspaceId,
    userId: auth.userId,
    title,
    entityType: opts.entityContext?.entityType ?? null,
    entityId: opts.entityContext?.entityId ?? null,
    entityLabel: opts.entityContext?.label ?? null,
    createdAt: now,
    updatedAt: now,
  });
  return id;
}

export async function saveAgentMessage(params: {
  threadId: string;
  workspaceId: string;
  role: 'user' | 'assistant';
  text: string;
  attachments?: Array<{ name: string; mimeType: string; kind: 'image' | 'document' | 'audio' }>;
  toolTraces?: unknown[];
  pendingActions?: unknown[];
  cards?: unknown[];
  navigation?: Record<string, unknown> | null;
  mutated?: boolean;
  model?: string | null;
}): Promise<string> {
  const id = makeAiId('aimsg');
  await db.insert(aiMessages).values({
    id,
    threadId: params.threadId,
    workspaceId: params.workspaceId,
    role: params.role,
    text: params.text,
    attachmentsJson: params.attachments && params.attachments.length > 0 ? params.attachments : null,
    toolTracesJson: params.toolTraces && params.toolTraces.length > 0 ? params.toolTraces : null,
    pendingActionsJson:
      params.pendingActions && params.pendingActions.length > 0
        ? params.pendingActions
        : null,
    cardsJson: params.cards && params.cards.length > 0 ? params.cards : null,
    navigationJson: params.navigation ?? null,
    mutated: Boolean(params.mutated),
    model: params.model ?? null,
  });
  await db
    .update(aiThreads)
    .set({ updatedAt: new Date() })
    .where(eq(aiThreads.id, params.threadId));
  return id;
}

export async function deleteAgentThread(
  auth: AuthContext,
  threadId: string,
): Promise<boolean> {
  const deleted = await db
    .delete(aiThreads)
    .where(
      and(
        eq(aiThreads.id, threadId),
        eq(aiThreads.workspaceId, auth.workspaceId),
        eq(aiThreads.userId, auth.userId),
      ),
    )
    .returning({ id: aiThreads.id });
  return deleted.length > 0;
}

export async function setAgentMessageFeedback(
  auth: AuthContext,
  messageId: string,
  feedback: 'up' | 'down' | null,
): Promise<boolean> {
  const [msg] = await db
    .select({ id: aiMessages.id, threadId: aiMessages.threadId })
    .from(aiMessages)
    .where(
      and(
        eq(aiMessages.id, messageId),
        eq(aiMessages.workspaceId, auth.workspaceId),
      ),
    )
    .limit(1);
  if (!msg) return false;

  const [thread] = await db
    .select({ id: aiThreads.id })
    .from(aiThreads)
    .where(
      and(
        eq(aiThreads.id, msg.threadId),
        eq(aiThreads.userId, auth.userId),
      ),
    )
    .limit(1);
  if (!thread) return false;

  await db
    .update(aiMessages)
    .set({ feedback })
    .where(eq(aiMessages.id, messageId));
  return true;
}

// --- Proactive Daily Executive Briefing ---

function pickLoc(
  locale: string,
  map: { fa: string; en: string; de: string; it: string; es: string },
): string {
  if (locale === 'fa') return map.fa;
  if (locale === 'de') return map.de;
  if (locale === 'it') return map.it;
  if (locale === 'es') return map.es;
  return map.en;
}

export interface BriefingSignal {
  id: string;
  severity: 'high' | 'medium' | 'info';
  category: 'finance' | 'crm' | 'inventory' | 'tasks' | 'treasury';
  title?: string;
  titleFa: string;
  titleEn: string;
  metric: string;
  actionPrompt?: string;
  actionPromptFa: string;
  actionPromptEn: string;
  navSection?: string;
  navSubTab?: string;
}

export interface ExecutiveBriefingResponse {
  generatedAt: string;
  aiNarrative: string | null;
  aiPowered: boolean;
  currency: string;
  signals: BriefingSignal[];
  quickPrompts: Array<{
    label?: string;
    labelFa: string;
    labelEn: string;
    prompt?: string;
    promptFa: string;
    promptEn: string;
  }>;
}

const briefingCache = new Map<
  string,
  { expiresAt: number; data: ExecutiveBriefingResponse }
>();

function fromCents(cents: number): number {
  return Number((cents / 100).toFixed(2));
}

function toDisplayMoney(
  usd: number,
  currency: string,
  fxRates: Record<string, number>,
): string {
  const rate =
    fxRates[currency] ??
    DEFAULT_FX_RATES[currency as keyof typeof DEFAULT_FX_RATES] ??
    1;
  const val =
    currency === 'IRT'
      ? Math.round((usd * rate) / 1000) * 1000
      : Number((usd * rate).toFixed(0));
  return `${val.toLocaleString('en-US')} ${currency}`;
}

export async function getWorkspaceExecutiveBriefing(
  auth: AuthContext,
  options?: { locale?: string; forceRefresh?: boolean },
): Promise<ExecutiveBriefingResponse> {
  const wsId = auth.workspaceId;
  const requestedLocale = options?.locale ?? 'en';
  const cacheKey = `${wsId}:${auth.userId}:${requestedLocale}`;

  if (!options?.forceRefresh) {
    const cached = briefingCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
  }

  const [wsRows, modRows, fxSnapshot] = await Promise.all([
    db.select().from(workspaces).where(eq(workspaces.id, wsId)).limit(1),
    db
      .select({ moduleId: workspaceModules.moduleId, enabled: workspaceModules.enabled })
      .from(workspaceModules)
      .where(eq(workspaceModules.workspaceId, wsId)),
    getWorkspaceFxRates(wsId),
  ]);

  const ws = wsRows[0];
  const currency = ws?.currency ?? 'USD';
  const locale = options?.locale || ws?.locale || 'en';
  const enabledModules = new Set(
    modRows.filter((m) => m.enabled).map((m) => m.moduleId as ModuleId),
  );

  const allowedOwnerIds = getAllowedOwnerUserIds(auth);
  const isScoped = allowedOwnerIds !== null;
  const visiblePartyIds = isScoped
    ? await getOwnedPartyIds(wsId, allowedOwnerIds)
    : [];

  const signals: BriefingSignal[] = [];
  const summaryFacts: string[] = [];
  const now = Date.now();
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

  // 1. Overdue & unpaid invoices
  if (enabledModules.has('finance') && hasEffectivePermission(auth, 'finance:read')) {
    const invRows = await db
      .select()
      .from(invoices)
      .where(
        and(
          eq(invoices.workspaceId, wsId),
          ...(isScoped
            ? [
                visiblePartyIds.length > 0
                  ? or(
                      inArray(invoices.ownerUserId, allowedOwnerIds),
                      inArray(invoices.partyId, visiblePartyIds),
                    )
                  : inArray(invoices.ownerUserId, allowedOwnerIds),
              ]
            : []),
        ),
      );
    const unpaid = invRows.filter(
      (i) => i.status === 'unpaid' || i.status === 'partial',
    );
    const overdue = unpaid.filter(
      (i) => i.dueDate && i.dueDate.getTime() < now,
    );
    const unpaidUsd = fromCents(
      unpaid.reduce(
        (s, i) =>
          s + Math.max(0, i.totalCents - (i.creditedCents ?? 0) - i.paidCents),
        0,
      ),
    );
    if (unpaid.length > 0) {
      const displayAmt = toDisplayMoney(unpaidUsd, currency, fxSnapshot.rates);
      const titleFa =
        overdue.length > 0
          ? `${overdue.length} فاکتور سررسیدگذشته (${unpaid.length} باز)`
          : `${unpaid.length} فاکتور منتظر تسویه`;
      const titleEn =
        overdue.length > 0
          ? `${overdue.length} overdue invoices (${unpaid.length} open)`
          : `${unpaid.length} invoices awaiting payment`;
      const actionPromptFa =
        'فاکتورهای معوق و پرداخت‌نشده را تحلیل کن و اولویت پیگیری هر مشتری را پیشنهاد بده.';
      const actionPromptEn =
        'Analyze unpaid and overdue invoices and prioritize customer collection follow-ups.';
      signals.push({
        id: 'sig_overdue_invoices',
        severity: overdue.length > 0 ? 'high' : 'medium',
        category: 'finance',
        title: pickLoc(locale, {
          fa: titleFa,
          en: titleEn,
          de:
            overdue.length > 0
              ? `${overdue.length} überfällige Rechnungen (${unpaid.length} offen)`
              : `${unpaid.length} offene Rechnungen`,
          it:
            overdue.length > 0
              ? `${overdue.length} fatture scadute (${unpaid.length} aperte)`
              : `${unpaid.length} fatture in attesa di pagamento`,
          es:
            overdue.length > 0
              ? `${overdue.length} facturas vencidas (${unpaid.length} abiertas)`
              : `${unpaid.length} facturas pendientes de pago`,
        }),
        titleFa,
        titleEn,
        metric: displayAmt,
        actionPrompt: pickLoc(locale, {
          fa: actionPromptFa,
          en: actionPromptEn,
          de: 'Analysiere offene und überfällige Rechnungen und priorisiere das Mahnwesen je Kunde.',
          it: 'Analizza le fatture non pagate o scadute e definisci le priorità di sollecito clienti.',
          es: 'Analiza las facturas impagas o vencidas y prioriza el seguimiento de cobros por cliente.',
        }),
        actionPromptFa,
        actionPromptEn,
        navSection: 'finance',
        navSubTab: 'invoices',
      });
      summaryFacts.push(
        `Open receivables: ${displayAmt} across ${unpaid.length} invoices (${overdue.length} overdue).`,
      );
    }

    // 2. Urgent / bounced checks
    try {
      const treasury = await getTreasuryOverview(wsId);
      const visibleSet = isScoped ? new Set(visiblePartyIds) : null;
      const urgentChecks = treasury.checks.filter(
        (c) =>
          (!visibleSet || !c.partyId || visibleSet.has(c.partyId)) &&
          (c.status === 'bounced' ||
            ((c.status === 'registered' || c.status === 'in_bank') &&
              (c.isOverdue || c.isDueSoon))),
      );
      if (urgentChecks.length > 0) {
        const checksUsd = urgentChecks.reduce((s, c) => s + c.amountUsd, 0);
        const displayChk = toDisplayMoney(checksUsd, currency, fxSnapshot.rates);
        const titleFa = `${urgentChecks.length} چک فوری / نزدیک سررسید`;
        const titleEn = `${urgentChecks.length} urgent or due-soon checks`;
        const actionPromptFa =
          'وضعیت چک‌های در شرف سررسید و موجودی حساب‌های بانکی را مقایسه کن و ریسک نقدینگی را بگو.';
        const actionPromptEn =
          'Compare upcoming/overdue checks against bank balances and highlight any cashflow gap.';
        signals.push({
          id: 'sig_treasury_checks',
          severity: urgentChecks.some((c) => c.status === 'bounced' || c.isOverdue)
            ? 'high'
            : 'medium',
          category: 'treasury',
          title: pickLoc(locale, {
            fa: titleFa,
            en: titleEn,
            de: `${urgentChecks.length} dringende oder bald fällige Schecks`,
            it: `${urgentChecks.length} assegni urgenti o in scadenza`,
            es: `${urgentChecks.length} cheques urgentes o próximos a vencer`,
          }),
          titleFa,
          titleEn,
          metric: displayChk,
          actionPrompt: pickLoc(locale, {
            fa: actionPromptFa,
            en: actionPromptEn,
            de: 'Vergleiche fällige Schecks mit den Kontoständen und zeige Liquiditätsrisiken auf.',
            it: 'Confronta gli assegni in scadenza con i saldi bancari ed evidenzia eventuali rischi di cassa.',
            es: 'Compara los cheques próximos a vencer con los saldos bancarios y detecta riesgos de liquidez.',
          }),
          actionPromptFa,
          actionPromptEn,
          navSection: 'finance',
          navSubTab: 'checks',
        });
        summaryFacts.push(
          `Urgent checks: ${urgentChecks.length} totaling ${displayChk}.`,
        );
      }
    } catch {
      // Non-fatal
    }
  }

  // 3. Stalled CRM deals
  if (enabledModules.has('crm') && hasEffectivePermission(auth, 'crm:read')) {
    const dealRows = await db
      .select()
      .from(crmDeals)
      .where(
        and(
          eq(crmDeals.workspaceId, wsId),
          ...(isScoped
            ? [
                visiblePartyIds.length > 0
                  ? or(
                      inArray(crmDeals.ownerUserId, allowedOwnerIds),
                      inArray(crmDeals.partyId, visiblePartyIds),
                    )
                  : inArray(crmDeals.ownerUserId, allowedOwnerIds),
              ]
            : []),
        ),
      );
    const openDeals = dealRows.filter(
      (d) => d.stage !== 'won' && d.stage !== 'lost',
    );
    const stalledDeals = openDeals.filter(
      (d) => now - d.updatedAt.getTime() >= sevenDaysMs,
    );
    if (openDeals.length > 0) {
      const pipelineUsd = fromCents(
        openDeals.reduce((s, d) => s + d.valueCents, 0),
      );
      const displayPipe = toDisplayMoney(pipelineUsd, currency, fxSnapshot.rates);
      const titleFa =
        stalledDeals.length > 0
          ? `${stalledDeals.length} فرصت فروش بدون آپدیت (+۷ روز)`
          : `${openDeals.length} فرصت باز در قیف فروش`;
      const titleEn =
        stalledDeals.length > 0
          ? `${stalledDeals.length} stalled deals (7+ days idle)`
          : `${openDeals.length} active pipeline deals`;
      const actionPromptFa =
        'فرصت‌های باز و متوقف قیف فروش را بررسی کن و برای مهم‌ترین‌ها اقدام بعدی یا پیش‌فاکتور پیشنهاد بده.';
      const actionPromptEn =
        'Review open and stalled pipeline deals and suggest concrete next steps or quotes for the top ones.';
      signals.push({
        id: 'sig_crm_deals',
        severity: stalledDeals.length > 0 ? 'medium' : 'info',
        category: 'crm',
        title: pickLoc(locale, {
          fa: titleFa,
          en: titleEn,
          de:
            stalledDeals.length > 0
              ? `${stalledDeals.length} stagnierende Deals (7+ Tage)`
              : `${openDeals.length} aktive Deals in der Pipeline`,
          it:
            stalledDeals.length > 0
              ? `${stalledDeals.length} trattative ferme (7+ giorni)`
              : `${openDeals.length} trattative attive in pipeline`,
          es:
            stalledDeals.length > 0
              ? `${stalledDeals.length} negocios estancados (+7 días)`
              : `${openDeals.length} negocios activos en el embudo`,
        }),
        titleFa,
        titleEn,
        metric: displayPipe,
        actionPrompt: pickLoc(locale, {
          fa: actionPromptFa,
          en: actionPromptEn,
          de: 'Prüfe offene und stagnierende Deals und schlage konkrete nächste Schritte oder Angebote vor.',
          it: 'Esamina le trattative aperte o ferme e proponi prossimi passi concreti o preventivi.',
          es: 'Revisa los negocios abiertos y estancados y sugiere próximos pasos concretos o presupuestos.',
        }),
        actionPromptFa,
        actionPromptEn,
        navSection: 'crm',
        navSubTab: 'pipeline',
      });
      summaryFacts.push(
        `Open CRM pipeline: ${openDeals.length} deals worth ${displayPipe} (${stalledDeals.length} stalled >7d).`,
      );
    }
  }

  // 4. Low-stock inventory
  if (
    enabledModules.has('inventory') &&
    hasEffectivePermission(auth, 'inventory:read')
  ) {
    const items = await db
      .select()
      .from(catalogItems)
      .where(eq(catalogItems.workspaceId, wsId));
    const lowStock = items.filter(
      (i) => i.trackInventory && i.stockOnHand - i.stockReserved <= i.reorderPoint,
    );
    if (lowStock.length > 0) {
      const titleFa = `${lowStock.length} کالا در نقطه سفارش مجدد`;
      const titleEn = `${lowStock.length} items at or below reorder point`;
      const actionPromptFa =
        'کالاهای کم‌موجودی انبار را لیست کن و در صورت امکان پیش‌نویس سفارش خرید (PO) برای تأمین‌کننده آماده کن.';
      const actionPromptEn =
        'List low-stock inventory items and prepare a draft reorder purchase order if a vendor is available.';
      signals.push({
        id: 'sig_low_stock',
        severity: lowStock.some((i) => i.stockOnHand - i.stockReserved <= 0)
          ? 'high'
          : 'medium',
        category: 'inventory',
        title: pickLoc(locale, {
          fa: titleFa,
          en: titleEn,
          de: `${lowStock.length} Artikel am/unter Meldebestand`,
          it: `${lowStock.length} articoli sotto scorta minima`,
          es: `${lowStock.length} artículos en o bajo punto de reposición`,
        }),
        titleFa,
        titleEn,
        metric: lowStock
          .slice(0, 2)
          .map((i) => i.sku)
          .join(', '),
        actionPrompt: pickLoc(locale, {
          fa: actionPromptFa,
          en: actionPromptEn,
          de: 'Liste Artikel mit niedrigem Bestand auf und erstelle bei vorhandenem Lieferanten einen Bestellentwurf.',
          it: 'Elenca gli articoli sotto scorta e prepara una bozza di ordine di acquisto se esiste un fornitore.',
          es: 'Lista los artículos con poco stock y prepara un borrador de orden de compra si hay proveedor.',
        }),
        actionPromptFa,
        actionPromptEn,
        navSection: 'inventory',
        navSubTab: 'catalog',
      });
      summaryFacts.push(
        `Low stock alerts: ${lowStock.length} tracked SKUs (${lowStock
          .slice(0, 3)
          .map((i) => `${i.sku}:${i.stockOnHand - i.stockReserved}`)
          .join(', ')}).`,
      );
    }
  }

  // 5. Overdue tasks
  const openTasks = await db
    .select()
    .from(workspaceTasks)
    .where(
      and(
        eq(workspaceTasks.workspaceId, wsId),
        eq(workspaceTasks.assigneeUserId, auth.userId),
      ),
    );
  const overdueTasks = openTasks.filter(
    (t) => t.status !== 'done' && t.dueAt && t.dueAt.getTime() < now,
  );
  if (overdueTasks.length > 0) {
    const titleFa = `${overdueTasks.length} وظیفه عقب‌افتاده شما`;
    const titleEn = `${overdueTasks.length} overdue tasks assigned to you`;
    const actionPromptFa =
      'وظایف باز و عقب‌افتاده پروژه‌ها را اولویت‌بندی کن و یک برنامه اجرای امروزی بده.';
    const actionPromptEn =
      'Prioritize open and overdue tasks and suggest a focused action plan for today.';
    signals.push({
      id: 'sig_overdue_tasks',
      severity: 'medium',
      category: 'tasks',
      title: pickLoc(locale, {
        fa: titleFa,
        en: titleEn,
        de: `${overdueTasks.length} überfällige Aufgaben für Sie`,
        it: `${overdueTasks.length} attività scadute assegnate a te`,
        es: `${overdueTasks.length} tareas vencidas asignadas a ti`,
      }),
      titleFa,
      titleEn,
      metric: `${overdueTasks.length}`,
      actionPrompt: pickLoc(locale, {
        fa: actionPromptFa,
        en: actionPromptEn,
        de: 'Priorisiere offene und überfällige Aufgaben und schlage einen klaren Tagesplan vor.',
        it: 'Definisci le priorità delle attività aperte o scadute e proponi un piano operativo per oggi.',
        es: 'Prioriza las tareas abiertas y vencidas y propón un plan de acción enfocado para hoy.',
      }),
      actionPromptFa,
      actionPromptEn,
      navSection: 'tasks',
    });
    summaryFacts.push(`Overdue tasks for current user: ${overdueTasks.length}.`);
  }

  // Optional concise AI Executive Narrative via Gemini Helium (fast, low-cost)
  let aiNarrative: string | null = null;
  let aiPowered = false;
  const ai = getAgentGeminiClient();
  if (ai && summaryFacts.length > 0) {
    try {
      const langLabel =
        locale === 'fa'
          ? 'Persian (Farsi)'
          : locale === 'de'
            ? 'German'
            : locale === 'it'
              ? 'Italian'
              : locale === 'es'
                ? 'Spanish'
                : 'English';
      const memoryBlock = await getWorkspaceMemoryPromptBlock(wsId);
      const interaction = await ai.interactions.create({
        model: FAST_AI_MODEL,
        input: `Live workspace signals for ${ws?.nameEn ?? 'Workspace'} (${auth.fullName}):\n${summaryFacts.join('\n')}\n\nWrite a crisp 2-sentence executive daily briefing in ${langLabel} highlighting the #1 financial or operational priority right now. Plain text only, no markdown headers or bullet lists.`,
        system_instruction: [
          'You are Brandyar AI Executive Chief of Staff. Be direct, data-grounded, and concise (max 45 words).',
          memoryBlock,
        ]
          .filter(Boolean)
          .join('\n\n'),
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });
      const text = (interaction.output_text ?? '').trim();
      if (text) {
        aiNarrative = text;
        aiPowered = true;
      }
    } catch {
      // Graceful fallback to structured signals without failing the dashboard
    }
  }

  const quickPrompts = [
    {
      label: pickLoc(locale, {
        fa: 'تحلیل ریسک نقدینگی',
        en: 'Cashflow risk scan',
        de: 'Liquiditäts-Check',
        it: 'Analisi rischio cassa',
        es: 'Riesgo de liquidez',
      }),
      labelFa: 'تحلیل ریسک نقدینگی',
      labelEn: 'Cashflow risk scan',
      prompt: pickLoc(locale, {
        fa: 'فاکتورهای باز، چک‌های پیش‌رو و موجودی حساب‌های خزانه‌داری را بررسی کن و بگو وضعیت نقدینگی چطور است.',
        en: 'Analyze open invoices, upcoming checks, and treasury balances to assess near-term cashflow health.',
        de: 'Analysiere offene Rechnungen, fällige Schecks und Kontostände für eine Liquiditätsbewertung.',
        it: 'Analizza fatture aperte, assegni in scadenza e saldi di tesoreria per valutare la liquidità.',
        es: 'Analiza facturas abiertas, cheques próximos y saldos de tesorería para evaluar la liquidez.',
      }),
      promptFa:
        'فاکتورهای باز، چک‌های پیش‌رو و موجودی حساب‌های خزانه‌داری را بررسی کن و بگو وضعیت نقدینگی چطور است.',
      promptEn:
        'Analyze open invoices, upcoming checks, and treasury balances to assess near-term cashflow health.',
    },
    {
      label: pickLoc(locale, {
        fa: 'پیگیری معاملات متوقف',
        en: 'Revive stalled deals',
        de: 'Stagnierende Deals reaktivieren',
        it: 'Riprendi trattative ferme',
        es: 'Reactivar negocios estancados',
      }),
      labelFa: 'پیگیری معاملات متوقف',
      labelEn: 'Revive stalled deals',
      prompt: pickLoc(locale, {
        fa: 'معاملات باز در قیف فروش را بررسی کن و برای مهم‌ترین فرصت‌ها متن پیگیری کوتاه آماده کن.',
        en: 'Review active pipeline deals and draft concise follow-up messages for the top opportunities.',
        de: 'Prüfe aktive Pipeline-Deals und entwirf kurze Nachfassnachrichten für die wichtigsten Chancen.',
        it: 'Esamina le trattative attive e prepara brevi messaggi di follow-up per le migliori opportunità.',
        es: 'Revisa los negocios activos y redacta mensajes breves de seguimiento para las principales oportunidades.',
      }),
      promptFa:
        'معاملات باز در قیف فروش را بررسی کن و برای مهم‌ترین فرصت‌ها متن پیگیری کوتاه آماده کن.',
      promptEn:
        'Review active pipeline deals and draft concise follow-up messages for the top opportunities.',
    },
    {
      label: pickLoc(locale, {
        fa: 'پیشنهاد سفارش مجدد انبار',
        en: 'Draft low-stock reorder',
        de: 'Nachbestellung entwerfen',
        it: 'Bozza riordino scorte',
        es: 'Borrador de reposición',
      }),
      labelFa: 'پیشنهاد سفارش مجدد انبار',
      labelEn: 'Draft low-stock reorder',
      prompt: pickLoc(locale, {
        fa: 'کالاهای کم‌موجودی انبار را بررسی کن و در صورت وجود تأمین‌کننده پیش‌نویس سفارش خرید آماده کن.',
        en: 'Check low-stock inventory items and prepare a draft reorder purchase order if a vendor exists.',
        de: 'Prüfe Artikel mit niedrigem Bestand und erstelle bei vorhandenem Lieferanten einen Bestellentwurf.',
        it: 'Controlla gli articoli sotto scorta e prepara una bozza di ordine di acquisto se esiste un fornitore.',
        es: 'Revisa los artículos con bajo stock y prepara un borrador de orden de compra si hay proveedor.',
      }),
      promptFa:
        'کالاهای کم‌موجودی انبار را بررسی کن و در صورت وجود تأمین‌کننده پیش‌نویس سفارش خرید آماده کن.',
      promptEn:
        'Check low-stock inventory items and prepare a draft reorder purchase order if a vendor exists.',
    },
  ];

  const response: ExecutiveBriefingResponse = {
    generatedAt: new Date().toISOString(),
    aiNarrative,
    aiPowered,
    currency,
    signals: signals.slice(0, 4),
    quickPrompts,
  };

  briefingCache.set(cacheKey, {
    expiresAt: Date.now() + 10 * 60 * 1000,
    data: response,
  });

  return response;
}

// --- AI Action Node for Automation Engine ---

export async function runAutomationAiAction(params: {
  workspaceId: string;
  ruleNameFa: string;
  ruleNameEn: string;
  triggerEvent: string;
  prompt: string;
  payload: Record<string, unknown>;
}): Promise<{
  titleFa: string;
  titleEn: string;
  bodyFa: string;
  bodyEn: string;
  suggestedTaskTitle?: string;
  aiGenerated: boolean;
}> {
  const ai = getAgentGeminiClient();
  const [ws] = await db
    .select({ locale: workspaces.locale, nameEn: workspaces.nameEn, currency: workspaces.currency })
    .from(workspaces)
    .where(eq(workspaces.id, params.workspaceId))
    .limit(1);

  if (!ai) {
    return {
      titleFa: `تحلیل خودکار: ${params.ruleNameFa}`,
      titleEn: `AI Automation: ${params.ruleNameEn}`,
      bodyFa: `رویداد ${params.triggerEvent} ثبت شد (سرویس هوش مصنوعی سرور پیکربندی نشده است).`,
      bodyEn: `Event ${params.triggerEvent} triggered (server AI service is not configured).`,
      aiGenerated: false,
    };
  }

  const memoryBlock = await getWorkspaceMemoryPromptBlock(params.workspaceId);
  const instruction =
    params.prompt.trim() ||
    'Summarize this business event and recommend one concrete next action for the team.';

  const interaction = await ai.interactions.create({
    model: FAST_AI_MODEL,
    input: [
      `Trigger event: ${params.triggerEvent}`,
      `Rule: ${params.ruleNameEn} (${params.ruleNameFa})`,
      `Workspace: ${ws?.nameEn ?? 'Workspace'} (currency: ${ws?.currency ?? 'USD'})`,
      `Event payload JSON: ${JSON.stringify(params.payload).slice(0, 3000)}`,
      `User instruction: ${instruction}`,
    ].join('\n'),
    system_instruction: [
      'You are an autonomous workflow step inside Brandyar Business OS. Return a valid JSON object matching the schema with concise, actionable bilingual (Persian + English) output.',
      memoryBlock,
    ]
      .filter(Boolean)
      .join('\n\n'),
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          titleFa: { type: 'string', description: 'Short Persian headline (max 90 chars)' },
          titleEn: { type: 'string', description: 'Short English headline (max 90 chars)' },
          bodyFa: { type: 'string', description: 'Actionable Persian summary & next step (max 320 chars)' },
          bodyEn: { type: 'string', description: 'Actionable English summary & next step (max 320 chars)' },
          suggestedTaskTitle: {
            type: 'string',
            description: 'Short follow-up task title in the workspace primary language',
          },
        },
        required: ['titleFa', 'titleEn', 'bodyFa', 'bodyEn'],
      },
    },
    store: false,
  });

  const raw = (interaction.output_text ?? '').trim();
  const parsed = JSON.parse(raw) as {
    titleFa?: string;
    titleEn?: string;
    bodyFa?: string;
    bodyEn?: string;
    suggestedTaskTitle?: string;
  };

  return {
    titleFa: (parsed.titleFa || params.ruleNameFa).slice(0, 140),
    titleEn: (parsed.titleEn || params.ruleNameEn).slice(0, 140),
    bodyFa: (parsed.bodyFa || params.ruleNameFa).slice(0, 500),
    bodyEn: (parsed.bodyEn || params.ruleNameEn).slice(0, 500),
    suggestedTaskTitle: parsed.suggestedTaskTitle?.slice(0, 140),
    aiGenerated: true,
  };
}
