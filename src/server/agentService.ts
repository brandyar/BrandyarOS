import { GoogleGenAI } from '@google/genai';
import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  catalogItems,
  contracts,
  crmDeals,
  financeExpenses,
  financeQuotes,
  invoices,
  parties,
  projects,
  workspaceTasks,
  salesOrders,
  workspaceModules,
  workspaces,
} from '../db/schema.ts';
import type { ModuleId, NavSection, PermissionKey } from '../types/os.ts';
import { searchWorkspaceGlobal } from './accountAndSearchService.ts';
import type { AuthContext } from './auth.ts';
import {
  assertPartyAccess,
  getAllowedOwnerUserIds,
  getOwnedPartyIds,
} from './dataScope.ts';
import { createDealRecord, createPartyNoteRecord } from './crmPipelineService.ts';
import { createExpenseRecord, createQuoteRecord } from './financeService.ts';
import { recordAuditLog } from './platformService.ts';
import { createProjectTaskRecord } from './projectsService.ts';
import { hasEffectivePermission } from './rbac.ts';
import { getTreasuryOverview } from './treasuryService.ts';
import { createOrderRecord, createPartyRecord } from './workspaceService.ts';
import { DEFAULT_FX_RATES, getWorkspaceFxRates } from './fxService.ts';
import { getRuntimeEdition, type RuntimeEdition } from './edition.ts';

const AGENT_MODEL = 'gemini-4-hydrogen';
const MAX_TOOL_ROUNDS = 6;

const VALID_NAV_SECTIONS: NavSection[] = [
  'overview',
  'crm',
  'sales',
  'inventory',
  'projects',
  'finance',
  'automation',
  'hr',
  'marketing',
  'website',
  'contracts',
  'files',
  'modules',
  'settings',
];

export interface AgentChatMessage {
  role: 'user' | 'assistant';
  text: string;
}

export interface AgentToolTrace {
  id: string;
  name: string;
  labelFa: string;
  labelEn: string;
  status: 'ok' | 'error';
  mutated?: boolean;
  summary?: string;
}

export interface AgentNavigationTarget {
  section: NavSection;
  subTab?: string;
  partyId?: string;
}

export interface AgentChatResponse {
  reply: string;
  toolTraces: AgentToolTrace[];
  mutated: boolean;
  navigation?: AgentNavigationTarget;
  model: string;
}

interface AgentToolSpec {
  name: string;
  labelFa: string;
  labelEn: string;
  description: string;
  requiredPermission?: PermissionKey;
  anyReadPermission?: boolean;
  requiredModule?: ModuleId;
  mutating?: boolean;
  parameters: Record<string, unknown>;
}

let cachedClient: { key: string; client: GoogleGenAI } | null = null;

function getGeminiClient(): GoogleGenAI | null {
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

function fromCents(cents: number): number {
  return Number((cents / 100).toFixed(2));
}

function convertUsdToDisplay(
  amountUsd: number,
  currency: string,
  fxRates?: Record<string, number>,
): number {
  const rate = fxRates?.[currency] ?? DEFAULT_FX_RATES[currency as keyof typeof DEFAULT_FX_RATES] ?? 1;
  if (currency === 'IRT') {
    return Math.round((amountUsd * rate) / 1000) * 1000;
  }
  return Number((amountUsd * rate).toFixed(2));
}

function convertDisplayToUsd(
  amountDisplay: number,
  currency: string,
  fxRates?: Record<string, number>,
): number {
  const rate = fxRates?.[currency] ?? DEFAULT_FX_RATES[currency as keyof typeof DEFAULT_FX_RATES] ?? 1;
  return Number((amountDisplay / rate).toFixed(2));
}

const ALL_AGENT_TOOLS: AgentToolSpec[] = [
  {
    name: 'get_workspace_overview',
    labelFa: 'دریافت وضعیت کلی فضای کاری',
    labelEn: 'Workspace overview',
    description:
      'Get high-level KPIs, active modules, currency, tax rate, and today priorities (unpaid invoices, open deals, active projects, low-stock count) scoped to the user permissions.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'search_workspace',
    labelFa: 'جستجو در فضای کاری',
    labelEn: 'Search workspace',
    description:
      'Search across permitted modules (parties, deals, orders, invoices, projects, catalog items) by keyword, code, name, or number.',
    anyReadPermission: true,
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Keyword, name, SKU, or code to search for.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'list_parties',
    labelFa: 'فهرست مشتریان و طرف‌حساب‌ها',
    labelEn: 'List CRM parties',
    description:
      'List CRM leads, customers, vendors, or partners in the workspace. Optionally filter by role or search string.',
    requiredPermission: 'crm:read',
    requiredModule: 'crm',
    parameters: {
      type: 'object',
      properties: {
        role: {
          type: 'string',
          description: 'Optional role filter: lead, customer, vendor, or partner.',
        },
        query: {
          type: 'string',
          description: 'Optional name, email, phone, or code filter.',
        },
        limit: {
          type: 'integer',
          description: 'Max records to return (1-30, default 15).',
        },
      },
    },
  },
  {
    name: 'list_deals',
    labelFa: 'فهرست فرصت‌های فروش',
    labelEn: 'List CRM deals',
    description:
      'List CRM pipeline opportunities/deals, optionally filtered by stage (qualification, discovery, proposal, negotiation, won, lost).',
    requiredPermission: 'crm:read',
    requiredModule: 'crm',
    parameters: {
      type: 'object',
      properties: {
        stage: {
          type: 'string',
          description:
            'Optional stage: qualification, discovery, proposal, negotiation, won, or lost.',
        },
        limit: {
          type: 'integer',
          description: 'Max deals to return (1-30, default 15).',
        },
      },
    },
  },
  {
    name: 'list_sales_orders',
    labelFa: 'فهرست سفارش‌های فروش',
    labelEn: 'List sales orders',
    description:
      'List recent sales orders in the workspace, optionally filtered by status (draft, confirmed, cancelled, returned).',
    requiredPermission: 'sales:read',
    requiredModule: 'sales',
    parameters: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          description: 'Optional status filter: draft, confirmed, cancelled, returned.',
        },
        limit: {
          type: 'integer',
          description: 'Max orders to return (1-30, default 15).',
        },
      },
    },
  },
  {
    name: 'list_inventory_items',
    labelFa: 'بررسی کالاها و موجودی انبار',
    labelEn: 'List inventory catalog',
    description:
      'List products and services from the catalog with SKU, price, stock on hand, reserved stock, and reorder point. Set lowStockOnly=true to see items needing restock.',
    requiredPermission: 'inventory:read',
    requiredModule: 'inventory',
    parameters: {
      type: 'object',
      properties: {
        lowStockOnly: {
          type: 'boolean',
          description: 'If true, return only tracked physical items at or below reorder point.',
        },
        query: {
          type: 'string',
          description: 'Optional keyword filter matching SKU or item name.',
        },
        limit: {
          type: 'integer',
          description: 'Max items to return (1-40, default 20).',
        },
      },
    },
  },
  {
    name: 'list_projects_and_tasks',
    labelFa: 'بررسی پروژه‌ها و وظایف',
    labelEn: 'List projects & tasks',
    description:
      'List active/completed projects and their delivery tasks, optionally filtered by projectId or task status (todo, in_progress, done).',
    requiredPermission: 'projects:read',
    requiredModule: 'projects',
    parameters: {
      type: 'object',
      properties: {
        projectId: {
          type: 'string',
          description: 'Optional specific project ID to inspect.',
        },
        taskStatus: {
          type: 'string',
          description: 'Optional task status filter: todo, in_progress, or done.',
        },
        limit: {
          type: 'integer',
          description: 'Max tasks to return (1-30, default 20).',
        },
      },
    },
  },
  {
    name: 'get_finance_summary',
    labelFa: 'دریافت خلاصه مالی و فاکتورها',
    labelEn: 'Finance summary',
    description:
      'Get workspace financial summary: total invoiced, collected, open receivables, unpaid/partial invoices list, open quotes, and approved expenses.',
    requiredPermission: 'finance:read',
    requiredModule: 'finance',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'get_treasury_overview',
    labelFa: 'بررسی خزانه‌داری، بانک و چک‌ها',
    labelEn: 'Treasury & checks overview',
    description:
      'Get bank/cash account balances and upcoming/overdue receivable & payable checks.',
    requiredPermission: 'finance:read',
    requiredModule: 'finance',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'list_contracts',
    labelFa: 'فهرست قراردادها',
    labelEn: 'List contracts',
    description:
      'List workspace contracts with client name, status, billing cycle, total value, and dates.',
    requiredPermission: 'contracts:read',
    parameters: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          description: 'Optional contract status: draft, active, completed, terminated.',
        },
        limit: {
          type: 'integer',
          description: 'Max contracts to return (1-25, default 15).',
        },
      },
    },
  },
  {
    name: 'create_party',
    labelFa: 'ثبت مشتری / سرنخ جدید',
    labelEn: 'Create CRM party',
    description:
      'Create a new CRM lead, customer, vendor, or partner record in Brandyar.',
    requiredPermission: 'crm:write',
    requiredModule: 'crm',
    mutating: true,
    parameters: {
      type: 'object',
      properties: {
        nameFa: { type: 'string', description: 'Persian or local display name.' },
        nameEn: { type: 'string', description: 'English or Latin display name.' },
        contactName: { type: 'string', description: 'Primary contact person name.' },
        email: { type: 'string', description: 'Contact email address.' },
        phone: { type: 'string', description: 'Contact phone number.' },
        city: { type: 'string', description: 'City name.' },
        roles: {
          type: 'array',
          items: { type: 'string' },
          description: 'Array of roles from: lead, customer, vendor, partner.',
        },
        source: {
          type: 'string',
          description: 'Lead source: direct, inbound, referral, campaign, partner.',
        },
      },
      required: ['nameEn'],
    },
  },
  {
    name: 'create_deal',
    labelFa: 'ایجاد فرصت فروش جدید',
    labelEn: 'Create CRM deal',
    description:
      'Create a new CRM sales opportunity/deal linked to an existing partyId. Pass value in the workspace display currency.',
    requiredPermission: 'crm:write',
    requiredModule: 'crm',
    mutating: true,
    parameters: {
      type: 'object',
      properties: {
        partyId: { type: 'string', description: 'Existing CRM party ID.' },
        titleFa: { type: 'string', description: 'Deal title (Persian or local).' },
        titleEn: { type: 'string', description: 'Deal title (English).' },
        stage: {
          type: 'string',
          description:
            'Pipeline stage: qualification, discovery, proposal, negotiation, won, lost.',
        },
        valueInWorkspaceCurrency: {
          type: 'number',
          description:
            'Estimated deal value in the active workspace currency (e.g. USD, EUR, or IRT).',
        },
        notes: { type: 'string', description: 'Optional context notes.' },
      },
      required: ['partyId', 'titleEn', 'valueInWorkspaceCurrency'],
    },
  },
  {
    name: 'add_party_note',
    labelFa: 'ثبت یادداشت / پیگیری مشتری',
    labelEn: 'Log CRM note',
    description:
      'Add a call log, meeting note, email summary, or follow-up reminder on a CRM party.',
    requiredPermission: 'crm:write',
    requiredModule: 'crm',
    mutating: true,
    parameters: {
      type: 'object',
      properties: {
        partyId: { type: 'string', description: 'Target CRM party ID.' },
        kind: {
          type: 'string',
          description: 'Note type: note, call, meeting, email, or followup.',
        },
        content: { type: 'string', description: 'Note content.' },
        followUpAt: {
          type: 'string',
          description: 'Optional ISO date string for follow-up reminder.',
        },
      },
      required: ['partyId', 'content'],
    },
  },
  {
    name: 'create_project_task',
    labelFa: 'ایجاد وظیفه پروژه',
    labelEn: 'Create project task',
    description:
      'Add a new delivery task to an existing project (lookup projectId first via list_projects_and_tasks).',
    requiredPermission: 'projects:write',
    requiredModule: 'projects',
    mutating: true,
    parameters: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Target project ID.' },
        titleFa: { type: 'string', description: 'Task title in Persian/local.' },
        titleEn: { type: 'string', description: 'Task title in English.' },
        priority: {
          type: 'string',
          description: 'Priority: low, medium, high, or urgent.',
        },
        assigneeName: { type: 'string', description: 'Optional assignee display name.' },
        estimatedMinutes: {
          type: 'integer',
          description: 'Estimated effort in minutes (default 120).',
        },
        dueDate: { type: 'string', description: 'Optional ISO due date.' },
      },
      required: ['projectId', 'titleEn'],
    },
  },
  {
    name: 'create_quote',
    labelFa: 'صدور پیش‌فاکتور جدید',
    labelEn: 'Create quote',
    description:
      'Create a draft finance quote for a customer with one or more line items. Unit prices are in the active workspace currency.',
    requiredPermission: 'sales:write',
    requiredModule: 'finance',
    mutating: true,
    parameters: {
      type: 'object',
      properties: {
        partyId: { type: 'string', description: 'Target customer party ID.' },
        lines: {
          type: 'array',
          description: 'Line items for the quote.',
          items: {
            type: 'object',
            properties: {
              description: { type: 'string', description: 'Line item description.' },
              quantity: { type: 'integer', description: 'Quantity (>= 1).' },
              unitPriceInWorkspaceCurrency: {
                type: 'number',
                description: 'Unit price in the active workspace currency.',
              },
            },
            required: ['description', 'quantity', 'unitPriceInWorkspaceCurrency'],
          },
        },
        notes: { type: 'string', description: 'Optional quote notes or terms.' },
      },
      required: ['partyId', 'lines'],
    },
  },
  {
    name: 'create_expense',
    labelFa: 'ثبت پیش‌نویس هزینه',
    labelEn: 'Record draft expense',
    description:
      'Record a new business expense in DRAFT status (approval stays with finance team). Amount is in the active workspace currency.',
    requiredPermission: 'finance:pay',
    requiredModule: 'finance',
    mutating: true,
    parameters: {
      type: 'object',
      properties: {
        vendorName: { type: 'string', description: 'Vendor or payee name.' },
        description: { type: 'string', description: 'What the expense was for.' },
        amountInWorkspaceCurrency: {
          type: 'number',
          description: 'Expense amount in active workspace currency.',
        },
        accountCode: {
          type: 'string',
          description: 'Ledger expense account code (default 5100).',
        },
        projectId: { type: 'string', description: 'Optional related project ID.' },
      },
      required: ['vendorName', 'description', 'amountInWorkspaceCurrency'],
    },
  },
  {
    name: 'create_sales_order',
    labelFa: 'ثبت پیش‌نویس سفارش فروش',
    labelEn: 'Create draft sales order',
    description:
      'Create a DRAFT sales order for an existing partyId and catalog itemIds. Always creates as draft unless user explicitly asks to confirm AND has sales:confirm permission.',
    requiredPermission: 'sales:write',
    requiredModule: 'sales',
    mutating: true,
    parameters: {
      type: 'object',
      properties: {
        partyId: { type: 'string', description: 'Target customer party ID.' },
        lines: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              itemId: { type: 'string', description: 'Catalog item ID.' },
              quantity: { type: 'integer', description: 'Quantity (>= 1).' },
            },
            required: ['itemId', 'quantity'],
          },
        },
        confirmImmediately: {
          type: 'boolean',
          description: 'Default false. Only set true if the user explicitly instructed to confirm immediately.',
        },
      },
      required: ['partyId', 'lines'],
    },
  },
  {
    name: 'navigate_workspace',
    labelFa: 'باز کردن صفحه در برنامه',
    labelEn: 'Open workspace page',
    description:
      'Navigate the user interface directly to a specific module/section and optional sub-tab (for example section="finance", subTab="invoices" or section="crm", subTab="pipeline").',
    parameters: {
      type: 'object',
      properties: {
        section: {
          type: 'string',
          description:
            'Section ID: overview, crm, sales, inventory, projects, finance, automation, hr, marketing, website, contracts, files, modules, settings.',
        },
        subTab: {
          type: 'string',
          description:
            'Optional sub-tab ID (e.g. directory/pipeline for crm; catalog/warehouses/purchases for inventory; kanban/list/timeline/time for projects; invoices/quotes/expenses/treasury/ledger/tax for finance).',
        },
        partyId: {
          type: 'string',
          description: 'Optional CRM party ID to open directly when section="crm".',
        },
      },
      required: ['section'],
    },
  },
];

async function getEnabledModules(workspaceId: string): Promise<Set<ModuleId>> {
  const rows = await db
    .select({
      moduleId: workspaceModules.moduleId,
      enabled: workspaceModules.enabled,
    })
    .from(workspaceModules)
    .where(eq(workspaceModules.workspaceId, workspaceId));

  return new Set(
    rows.filter((r) => r.enabled).map((r) => r.moduleId as ModuleId),
  );
}

function isAgentToolPermitted(
  tool: AgentToolSpec,
  auth: AuthContext,
  enabledModules: Set<ModuleId>,
): boolean {
  if (tool.requiredModule && !enabledModules.has(tool.requiredModule)) {
    return false;
  }
  if (
    tool.requiredPermission &&
    !hasEffectivePermission(auth, tool.requiredPermission)
  ) {
    return false;
  }
  if (tool.anyReadPermission) {
    return auth.permissions.some((p) => p.endsWith(':read'));
  }
  return true;
}

export async function getAgentCapabilitiesForUser(auth: AuthContext): Promise<{
  configured: boolean;
  edition: RuntimeEdition;
  model: string;
  enabledTools: Array<{
    name: string;
    labelFa: string;
    labelEn: string;
    mutating: boolean;
  }>;
}> {
  const enabledModules = await getEnabledModules(auth.workspaceId);
  const permitted = ALL_AGENT_TOOLS.filter((tool) =>
    isAgentToolPermitted(tool, auth, enabledModules),
  );
  return {
    configured: isAgentConfigured(),
    edition: getRuntimeEdition(),
    model: AGENT_MODEL,
    enabledTools: permitted.map((tool) => ({
      name: tool.name,
      labelFa: tool.labelFa,
      labelEn: tool.labelEn,
      mutating: Boolean(tool.mutating),
    })),
  };
}

const createPartyArgsSchema = z.object({
  nameFa: z.string().trim().min(1).max(160).optional(),
  nameEn: z.string().trim().min(1).max(160),
  contactName: z.string().trim().max(120).optional(),
  email: z.string().trim().email().optional(),
  phone: z.string().trim().max(40).optional(),
  city: z.string().trim().max(80).optional(),
  roles: z
    .array(z.enum(['lead', 'customer', 'vendor', 'partner']))
    .min(1)
    .optional(),
  source: z
    .enum(['direct', 'inbound', 'referral', 'campaign', 'partner'])
    .optional(),
});

const createDealArgsSchema = z.object({
  partyId: z.string().trim().min(1).max(80),
  titleFa: z.string().trim().min(1).max(160).optional(),
  titleEn: z.string().trim().min(1).max(160),
  stage: z
    .enum(['qualification', 'discovery', 'proposal', 'negotiation', 'won', 'lost'])
    .default('qualification'),
  valueInWorkspaceCurrency: z.number().finite().min(0),
  notes: z.string().trim().max(1000).optional(),
});

const addPartyNoteArgsSchema = z.object({
  partyId: z.string().trim().min(1).max(80),
  kind: z.enum(['note', 'call', 'meeting', 'email', 'followup']).default('note'),
  content: z.string().trim().min(1).max(2000),
  followUpAt: z.string().trim().max(60).optional(),
});

const createTaskArgsSchema = z.object({
  projectId: z.string().trim().min(1).max(80),
  titleFa: z.string().trim().min(1).max(160).optional(),
  titleEn: z.string().trim().min(1).max(160),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  assigneeName: z.string().trim().max(120).optional(),
  estimatedMinutes: z.number().int().min(15).max(10000).default(120),
  dueDate: z.string().trim().max(60).optional(),
});

const createQuoteArgsSchema = z.object({
  partyId: z.string().trim().min(1).max(80),
  lines: z
    .array(
      z.object({
        description: z.string().trim().min(1).max(240),
        quantity: z.number().int().min(1).max(10000),
        unitPriceInWorkspaceCurrency: z.number().finite().min(0),
      }),
    )
    .min(1)
    .max(30),
  notes: z.string().trim().max(1000).optional(),
});

const createExpenseArgsSchema = z.object({
  vendorName: z.string().trim().min(1).max(140),
  description: z.string().trim().min(1).max(300),
  amountInWorkspaceCurrency: z.number().finite().positive(),
  accountCode: z.string().trim().min(1).max(20).default('5100'),
  projectId: z.string().trim().max(80).optional(),
});

const createOrderArgsSchema = z.object({
  partyId: z.string().trim().min(1).max(80),
  lines: z
    .array(
      z.object({
        itemId: z.string().trim().min(1).max(80),
        quantity: z.number().int().min(1).max(10000),
      }),
    )
    .min(1)
    .max(30),
  confirmImmediately: z.boolean().default(false),
});

interface ToolExecutionContext {
  auth: AuthContext;
  enabledModules: Set<ModuleId>;
  currency: string;
  fxRates: Record<string, number>;
  locale: string;
  ipAddress: string | null;
  onNavigate: (target: AgentNavigationTarget) => void;
}

async function executeAgentTool(
  toolName: string,
  rawArgs: unknown,
  ctx: ToolExecutionContext,
): Promise<{
  ok: boolean;
  mutated?: boolean;
  summary?: string;
  payload: unknown;
}> {
  const spec = ALL_AGENT_TOOLS.find((t) => t.name === toolName);
  if (!spec) {
    return { ok: false, payload: { error: `Unknown tool: ${toolName}` } };
  }
  if (!isAgentToolPermitted(spec, ctx.auth, ctx.enabledModules)) {
    return {
      ok: false,
      payload: {
        error: `Access denied: you do not have permission or the module is disabled for ${toolName}.`,
      },
    };
  }

  const args =
    rawArgs && typeof rawArgs === 'object'
      ? (rawArgs as Record<string, unknown>)
      : {};
  const wsId = ctx.auth.workspaceId;
  const allowedOwnerIds = getAllowedOwnerUserIds(ctx.auth);
  const isScoped = allowedOwnerIds !== null;
  let cachedVisiblePartyIds: string[] | null = null;
  const getVisiblePartyIds = async (): Promise<string[]> => {
    if (!isScoped) return [];
    if (cachedVisiblePartyIds === null) {
      cachedVisiblePartyIds = await getOwnedPartyIds(wsId, allowedOwnerIds);
    }
    return cachedVisiblePartyIds;
  };
  const ownerOrPartyCondition = (
    ownerCol: typeof crmDeals.ownerUserId | typeof salesOrders.ownerUserId | typeof invoices.ownerUserId | typeof financeQuotes.ownerUserId,
    partyCol: typeof crmDeals.partyId | typeof salesOrders.partyId | typeof invoices.partyId | typeof financeQuotes.partyId,
    visiblePartyIds: string[],
  ) =>
    visiblePartyIds.length > 0
      ? or(inArray(ownerCol, allowedOwnerIds!), inArray(partyCol, visiblePartyIds))
      : inArray(ownerCol, allowedOwnerIds!);

  const logAudit = async (entityType: string, entityId: string, meta?: Record<string, unknown>) => {
    try {
      await recordAuditLog({
        organizationId: ctx.auth.organizationId,
        workspaceId: wsId,
        actorUserId: ctx.auth.userId,
        actorEmail: ctx.auth.email,
        actorName: ctx.auth.fullName,
        action: `agent.tool.${toolName}`,
        entityType,
        entityId,
        afterJson: meta ?? null,
        ipAddress: ctx.ipAddress,
      });
    } catch {
      // Never break tool execution on audit failure
    }
  };

  if (toolName === 'get_workspace_overview') {
    const [ws] = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, wsId))
      .limit(1);

    const overview: Record<string, unknown> = {
      workspace: ws
        ? {
            nameFa: ws.nameFa,
            nameEn: ws.nameEn,
            currency: ws.currency,
            locale: ws.locale,
            countryCode: ws.countryCode,
            countryPack: ws.countryPack,
            defaultTaxRatePercent: Number(((ws.defaultTaxRateBps ?? 1000) / 100).toFixed(2)),
          }
        : null,
      enabledModules: Array.from(ctx.enabledModules),
    };

    const visiblePartyIds = isScoped ? await getVisiblePartyIds() : [];

    if (ctx.enabledModules.has('crm') && hasEffectivePermission(ctx.auth, 'crm:read')) {
      const [partyRows, dealRows] = await Promise.all([
        db
          .select({ id: parties.id, roles: parties.roles })
          .from(parties)
          .where(
            and(
              eq(parties.workspaceId, wsId),
              ...(isScoped ? [inArray(parties.ownerUserId, allowedOwnerIds)] : []),
            ),
          ),
        db
          .select()
          .from(crmDeals)
          .where(
            and(
              eq(crmDeals.workspaceId, wsId),
              ...(isScoped
                ? [ownerOrPartyCondition(crmDeals.ownerUserId, crmDeals.partyId, visiblePartyIds)]
                : []),
            ),
          ),
      ]);
      const openDeals = dealRows.filter((d) => d.stage !== 'won' && d.stage !== 'lost');
      overview.crm = {
        totalParties: partyRows.length,
        openDealsCount: openDeals.length,
        openPipelineAmount: convertUsdToDisplay(
          fromCents(openDeals.reduce((sum, d) => sum + d.valueCents, 0)),
          ctx.currency,
          ctx.fxRates,
        ),
        currency: ctx.currency,
      };
    }

    if (ctx.enabledModules.has('finance') && hasEffectivePermission(ctx.auth, 'finance:read')) {
      const invRows = await db
        .select()
        .from(invoices)
        .where(
          and(
            eq(invoices.workspaceId, wsId),
            ...(isScoped
              ? [ownerOrPartyCondition(invoices.ownerUserId, invoices.partyId, visiblePartyIds)]
              : []),
          ),
        );
      const unpaid = invRows.filter((i) => i.status === 'unpaid' || i.status === 'partial');
      const totalUnpaidUsd = fromCents(
        unpaid.reduce((sum, i) => {
          const net = Math.max(0, i.totalCents - (i.creditedCents ?? 0));
          return sum + Math.max(0, net - i.paidCents);
        }, 0),
      );
      overview.finance = {
        totalInvoices: invRows.length,
        unpaidOrPartialCount: unpaid.length,
        openReceivables: convertUsdToDisplay(totalUnpaidUsd, ctx.currency, ctx.fxRates),
        currency: ctx.currency,
      };
    }

    if (ctx.enabledModules.has('inventory') && hasEffectivePermission(ctx.auth, 'inventory:read')) {
      const items = await db
        .select()
        .from(catalogItems)
        .where(eq(catalogItems.workspaceId, wsId));
      const lowStock = items.filter(
        (i) => i.trackInventory && i.stockOnHand - i.stockReserved <= i.reorderPoint,
      );
      overview.inventory = {
        totalCatalogItems: items.length,
        lowStockCount: lowStock.length,
      };
    }

    if (ctx.enabledModules.has('projects') && hasEffectivePermission(ctx.auth, 'projects:read')) {
      const prjRows =
        isScoped && visiblePartyIds.length === 0
          ? []
          : await db
              .select({ id: projects.id, status: projects.status })
              .from(projects)
              .where(
                and(
                  eq(projects.workspaceId, wsId),
                  ...(isScoped ? [inArray(projects.partyId, visiblePartyIds)] : []),
                ),
              );
      const visibleProjectIds = prjRows.map((p) => p.id);
      const tskRows =
        isScoped && visibleProjectIds.length === 0
          ? []
          : await db
              .select({ id: workspaceTasks.id, status: workspaceTasks.status })
              .from(workspaceTasks)
              .where(
                and(
                  eq(workspaceTasks.workspaceId, wsId),
                  eq(workspaceTasks.entityType, 'project'),
                  ...(isScoped
                    ? [inArray(workspaceTasks.entityId, visibleProjectIds)]
                    : []),
                ),
              );
      overview.projects = {
        activeProjects: prjRows.filter((p) => p.status === 'active').length,
        openTasks: tskRows.filter((t) => t.status !== 'done').length,
      };
    }

    await logAudit('workspace', wsId);
    return { ok: true, payload: overview };
  }

  if (toolName === 'search_workspace') {
    const query = typeof args.query === 'string' ? args.query.trim().slice(0, 100) : '';
    if (!query) {
      return { ok: false, payload: { error: 'query is required.' } };
    }
    const results = await searchWorkspaceGlobal(
      ctx.auth,
      query,
      ctx.auth.permissions,
    );
    await logAudit('workspace', wsId, { query, count: results.length });
    return {
      ok: true,
      summary: `${results.length}`,
      payload: { query, count: results.length, results: results.slice(0, 20) },
    };
  }

  if (toolName === 'list_parties') {
    const roleFilter = typeof args.role === 'string' ? args.role.trim().toLowerCase() : '';
    const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
    const limit = Math.max(1, Math.min(30, Number(args.limit) || 15));

    const rows = await db
      .select()
      .from(parties)
      .where(
        and(
          eq(parties.workspaceId, wsId),
          ...(isScoped ? [inArray(parties.ownerUserId, allowedOwnerIds)] : []),
        ),
      )
      .orderBy(desc(parties.createdAt));

    const filtered = rows
      .filter((p) => {
        if (roleFilter && !(p.roles ?? []).includes(roleFilter)) return false;
        if (q) {
          const hay = `${p.code} ${p.nameFa} ${p.nameEn} ${p.contactFa} ${p.contactEn} ${p.email} ${p.phone}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .slice(0, limit)
      .map((p) => ({
        id: p.id,
        code: p.code,
        nameFa: p.nameFa,
        nameEn: p.nameEn,
        contactFa: p.contactFa,
        contactEn: p.contactEn,
        email: p.email,
        phone: p.phone,
        cityFa: p.cityFa,
        cityEn: p.cityEn,
        roles: p.roles,
        leadScore: p.leadScore,
        lifetimeValue: convertUsdToDisplay(fromCents(p.lifetimeValueCents), ctx.currency, ctx.fxRates),
        currency: ctx.currency,
      }));

    await logAudit('party', wsId, { count: filtered.length });
    return {
      ok: true,
      summary: `${filtered.length}`,
      payload: { count: filtered.length, parties: filtered },
    };
  }

  if (toolName === 'list_deals') {
    const stage = typeof args.stage === 'string' ? args.stage.trim().toLowerCase() : '';
    const limit = Math.max(1, Math.min(30, Number(args.limit) || 15));
    const visiblePartyIds = isScoped ? await getVisiblePartyIds() : [];
    const conditions = [eq(crmDeals.workspaceId, wsId)];
    if (isScoped) {
      conditions.push(
        ownerOrPartyCondition(crmDeals.ownerUserId, crmDeals.partyId, visiblePartyIds)!,
      );
    }
    if (
      stage &&
      ['qualification', 'discovery', 'proposal', 'negotiation', 'won', 'lost'].includes(stage)
    ) {
      conditions.push(eq(crmDeals.stage, stage));
    }

    const [dealRows, partyRows] = await Promise.all([
      db
        .select()
        .from(crmDeals)
        .where(and(...conditions))
        .orderBy(desc(crmDeals.updatedAt))
        .limit(limit),
      db
        .select({ id: parties.id, nameFa: parties.nameFa, nameEn: parties.nameEn, code: parties.code })
        .from(parties)
        .where(
          and(
            eq(parties.workspaceId, wsId),
            ...(isScoped ? [inArray(parties.ownerUserId, allowedOwnerIds)] : []),
          ),
        ),
    ]);
    const partyMap = new Map(partyRows.map((p) => [p.id, p]));

    const items = dealRows.map((d) => {
      const p = partyMap.get(d.partyId);
      return {
        id: d.id,
        code: d.code,
        titleFa: d.titleFa,
        titleEn: d.titleEn,
        stage: d.stage,
        value: convertUsdToDisplay(fromCents(d.valueCents), ctx.currency, ctx.fxRates),
        currency: ctx.currency,
        probability: d.probability,
        expectedCloseAt: d.expectedCloseAt.toISOString(),
        party: p ? { id: p.id, code: p.code, nameFa: p.nameFa, nameEn: p.nameEn } : { id: d.partyId },
      };
    });

    await logAudit('crm_deal', wsId, { count: items.length });
    return { ok: true, summary: `${items.length}`, payload: { count: items.length, deals: items } };
  }

  if (toolName === 'list_sales_orders') {
    const status = typeof args.status === 'string' ? args.status.trim().toLowerCase() : '';
    const limit = Math.max(1, Math.min(30, Number(args.limit) || 15));
    const visiblePartyIds = isScoped ? await getVisiblePartyIds() : [];
    const conditions = [eq(salesOrders.workspaceId, wsId)];
    if (isScoped) {
      conditions.push(
        ownerOrPartyCondition(salesOrders.ownerUserId, salesOrders.partyId, visiblePartyIds)!,
      );
    }
    if (status && ['draft', 'confirmed', 'cancelled', 'returned'].includes(status)) {
      conditions.push(eq(salesOrders.status, status));
    }

    const [orderRows, partyRows] = await Promise.all([
      db
        .select()
        .from(salesOrders)
        .where(and(...conditions))
        .orderBy(desc(salesOrders.createdAt))
        .limit(limit),
      db
        .select({ id: parties.id, nameFa: parties.nameFa, nameEn: parties.nameEn })
        .from(parties)
        .where(
          and(
            eq(parties.workspaceId, wsId),
            ...(isScoped ? [inArray(parties.ownerUserId, allowedOwnerIds)] : []),
          ),
        ),
    ]);
    const partyMap = new Map(partyRows.map((p) => [p.id, p]));

    const items = orderRows.map((o) => {
      const p = partyMap.get(o.partyId);
      return {
        id: o.id,
        number: o.number,
        status: o.status,
        customerFa: p?.nameFa ?? null,
        customerEn: p?.nameEn ?? null,
        total: convertUsdToDisplay(fromCents(o.totalCents), ctx.currency, ctx.fxRates),
        currency: ctx.currency,
        lineCount: Array.isArray(o.lines) ? o.lines.length : 0,
        createdAt: o.createdAt.toISOString(),
      };
    });

    await logAudit('sales_order', wsId, { count: items.length });
    return { ok: true, summary: `${items.length}`, payload: { count: items.length, orders: items } };
  }

  if (toolName === 'list_inventory_items') {
    const lowStockOnly = Boolean(args.lowStockOnly);
    const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
    const limit = Math.max(1, Math.min(40, Number(args.limit) || 20));

    const rows = await db
      .select()
      .from(catalogItems)
      .where(eq(catalogItems.workspaceId, wsId))
      .orderBy(desc(catalogItems.createdAt));

    const filtered = rows
      .filter((i) => {
        const available = i.stockOnHand - i.stockReserved;
        if (lowStockOnly && !(i.trackInventory && available <= i.reorderPoint)) {
          return false;
        }
        if (q) {
          const hay = `${i.sku} ${i.nameFa} ${i.nameEn}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .slice(0, limit)
      .map((i) => ({
        id: i.id,
        sku: i.sku,
        nameFa: i.nameFa,
        nameEn: i.nameEn,
        itemType: i.itemType,
        unitPrice: convertUsdToDisplay(fromCents(i.unitPriceCents), ctx.currency, ctx.fxRates),
        currency: ctx.currency,
        trackInventory: i.trackInventory,
        stockOnHand: i.stockOnHand,
        stockReserved: i.stockReserved,
        availableStock: i.stockOnHand - i.stockReserved,
        reorderPoint: i.reorderPoint,
      }));

    await logAudit('catalog_item', wsId, { count: filtered.length, lowStockOnly });
    return {
      ok: true,
      summary: `${filtered.length}`,
      payload: { count: filtered.length, items: filtered },
    };
  }

  if (toolName === 'list_projects_and_tasks') {
    const projectId = typeof args.projectId === 'string' ? args.projectId.trim() : '';
    const taskStatus = typeof args.taskStatus === 'string' ? args.taskStatus.trim() : '';
    const limit = Math.max(1, Math.min(30, Number(args.limit) || 20));
    const visiblePartyIds = isScoped ? await getVisiblePartyIds() : [];

    const prjRows =
      isScoped && visiblePartyIds.length === 0
        ? []
        : await db
            .select()
            .from(projects)
            .where(
              and(
                eq(projects.workspaceId, wsId),
                ...(isScoped ? [inArray(projects.partyId, visiblePartyIds)] : []),
              ),
            )
            .orderBy(desc(projects.createdAt));

    const visibleProjectIdSet = new Set(prjRows.map((p) => p.id));
    const requestedOutOfScopeProject =
      Boolean(projectId) && isScoped && !visibleProjectIdSet.has(projectId);

    const taskConditions = [
      eq(workspaceTasks.workspaceId, wsId),
      eq(workspaceTasks.entityType, 'project'),
    ];
    if (projectId) taskConditions.push(eq(workspaceTasks.entityId, projectId));
    if (isScoped && prjRows.length > 0) {
      taskConditions.push(inArray(workspaceTasks.entityId, Array.from(visibleProjectIdSet)));
    }
    if (taskStatus && ['todo', 'in_progress', 'done'].includes(taskStatus)) {
      taskConditions.push(eq(workspaceTasks.status, taskStatus));
    }

    const taskRows =
      requestedOutOfScopeProject || (isScoped && prjRows.length === 0)
        ? []
        : await db.select().from(workspaceTasks).where(and(...taskConditions)).limit(limit);

    const prjMap = new Map(prjRows.map((p) => [p.id, p]));
    await logAudit('project', wsId, { projects: prjRows.length, tasks: taskRows.length });

    return {
      ok: true,
      summary: `${prjRows.length} / ${taskRows.length}`,
      payload: {
        projects: prjRows.slice(0, 20).map((p) => ({
          id: p.id,
          code: p.code,
          titleFa: p.titleFa,
          titleEn: p.titleEn,
          status: p.status,
          hourlyRate: convertUsdToDisplay(fromCents(p.hourlyRateCents), ctx.currency, ctx.fxRates),
          currency: ctx.currency,
        })),
        tasks: taskRows.map((tk) => ({
          id: tk.id,
          projectId: tk.entityId,
          projectCode: tk.entityId ? prjMap.get(tk.entityId)?.code ?? null : null,
          titleFa: tk.title,
          titleEn: tk.title,
          assigneeFa: tk.assigneeName ?? '',
          assigneeEn: tk.assigneeName ?? '',
          status: tk.status,
          priority: tk.priority,
          dueDate: (tk.dueAt ?? tk.createdAt).toISOString(),
        })),
      },
    };
  }

  if (toolName === 'get_finance_summary') {
    const visiblePartyIds = isScoped ? await getVisiblePartyIds() : [];
    const [invRows, quoteRows, expRows, partyRows] = await Promise.all([
      db
        .select()
        .from(invoices)
        .where(
          and(
            eq(invoices.workspaceId, wsId),
            ...(isScoped
              ? [ownerOrPartyCondition(invoices.ownerUserId, invoices.partyId, visiblePartyIds)]
              : []),
          ),
        )
        .orderBy(desc(invoices.issuedAt)),
      db
        .select()
        .from(financeQuotes)
        .where(
          and(
            eq(financeQuotes.workspaceId, wsId),
            ...(isScoped
              ? [ownerOrPartyCondition(financeQuotes.ownerUserId, financeQuotes.partyId, visiblePartyIds)]
              : []),
          ),
        ),
      db.select().from(financeExpenses).where(eq(financeExpenses.workspaceId, wsId)),
      db
        .select({ id: parties.id, nameFa: parties.nameFa, nameEn: parties.nameEn })
        .from(parties)
        .where(
          and(
            eq(parties.workspaceId, wsId),
            ...(isScoped ? [inArray(parties.ownerUserId, allowedOwnerIds)] : []),
          ),
        ),
    ]);
    const partyMap = new Map(partyRows.map((p) => [p.id, p]));

    const totalInvoicedUsd = fromCents(
      invRows.reduce((s, r) => s + Math.max(0, r.totalCents - (r.creditedCents ?? 0)), 0),
    );
    const totalCollectedUsd = fromCents(
      invRows.reduce(
        (s, r) => s + (r.status === 'paid' && r.paidCents === 0 ? r.totalCents : r.paidCents),
        0,
      ),
    );
    const openReceivablesUsd = Math.max(0, totalInvoicedUsd - totalCollectedUsd);
    const approvedExpensesUsd = fromCents(
      expRows.filter((e) => e.status === 'approved').reduce((s, r) => s + r.amountCents, 0),
    );

    const unpaidList = invRows
      .filter((i) => i.status === 'unpaid' || i.status === 'partial')
      .slice(0, 12)
      .map((i) => {
        const netCents = Math.max(0, i.totalCents - (i.creditedCents ?? 0));
        const remUsd = fromCents(Math.max(0, netCents - i.paidCents));
        const p = partyMap.get(i.partyId);
        return {
          id: i.id,
          number: i.number,
          status: i.status,
          customerFa: p?.nameFa ?? null,
          customerEn: p?.nameEn ?? null,
          total: convertUsdToDisplay(fromCents(i.totalCents), ctx.currency, ctx.fxRates),
          remaining: convertUsdToDisplay(remUsd, ctx.currency, ctx.fxRates),
          issuedAt: i.issuedAt.toISOString(),
        };
      });

    await logAudit('finance', wsId, { invoiceCount: invRows.length });
    return {
      ok: true,
      payload: {
        currency: ctx.currency,
        totalInvoiced: convertUsdToDisplay(totalInvoicedUsd, ctx.currency, ctx.fxRates),
        totalCollected: convertUsdToDisplay(totalCollectedUsd, ctx.currency, ctx.fxRates),
        openReceivables: convertUsdToDisplay(openReceivablesUsd, ctx.currency, ctx.fxRates),
        unpaidOrPartialCount: unpaidList.length,
        unpaidInvoices: unpaidList,
        openQuotesCount: quoteRows.filter((q) => ['draft', 'sent', 'accepted'].includes(q.status)).length,
        approvedExpensesTotal: convertUsdToDisplay(approvedExpensesUsd, ctx.currency, ctx.fxRates),
      },
    };
  }

  if (toolName === 'get_treasury_overview') {
    const visiblePartySet = isScoped ? new Set(await getVisiblePartyIds()) : null;
    const overview = await getTreasuryOverview(wsId);
    const scopedChecks = visiblePartySet
      ? overview.checks.filter((c) => !c.partyId || visiblePartySet.has(c.partyId))
      : overview.checks;
    await logAudit('treasury', wsId);
    return {
      ok: true,
      payload: {
        currency: ctx.currency,
        accounts: overview.accounts.map((a) => ({
          id: a.id,
          name: a.name,
          bankName: a.bankName,
          kind: a.kind,
          balance: convertUsdToDisplay(a.currentBalanceUsd, ctx.currency, ctx.fxRates),
        })),
        checks: scopedChecks.slice(0, 15).map((c) => ({
          id: c.id,
          checkNumber: c.checkNumber,
          direction: c.direction,
          status: c.status,
          partyName: c.partyName,
          amount: convertUsdToDisplay(c.amountUsd, ctx.currency, ctx.fxRates),
          dueDate: c.dueDate,
        })),
      },
    };
  }

  if (toolName === 'list_contracts') {
    const status = typeof args.status === 'string' ? args.status.trim().toLowerCase() : '';
    const limit = Math.max(1, Math.min(25, Number(args.limit) || 15));
    const visiblePartyIds = isScoped ? await getVisiblePartyIds() : [];
    const conditions = [eq(contracts.workspaceId, wsId)];
    if (isScoped && visiblePartyIds.length > 0) {
      conditions.push(inArray(contracts.partyId, visiblePartyIds));
    }
    if (status && ['draft', 'active', 'completed', 'terminated'].includes(status)) {
      conditions.push(eq(contracts.status, status));
    }

    const [rows, partyRows] =
      isScoped && visiblePartyIds.length === 0
        ? [[], []]
        : await Promise.all([
            db
              .select()
              .from(contracts)
              .where(and(...conditions))
              .orderBy(desc(contracts.updatedAt))
              .limit(limit),
            db
              .select({ id: parties.id, nameFa: parties.nameFa, nameEn: parties.nameEn })
              .from(parties)
              .where(
                and(
                  eq(parties.workspaceId, wsId),
                  ...(isScoped ? [inArray(parties.ownerUserId, allowedOwnerIds)] : []),
                ),
              ),
          ]);
    const partyMap = new Map(partyRows.map((p) => [p.id, p]));

    const items = rows.map((c) => {
      const p = partyMap.get(c.partyId);
      return {
        id: c.id,
        number: c.number,
        title: c.title,
        status: c.status,
        billingCycle: c.billingCycle,
        customerFa: p?.nameFa ?? null,
        customerEn: p?.nameEn ?? null,
        total: convertUsdToDisplay(fromCents(c.totalCents), ctx.currency, ctx.fxRates),
        currency: ctx.currency,
        startDate: c.startDate.toISOString(),
        endDate: c.endDate ? c.endDate.toISOString() : null,
      };
    });

    await logAudit('contract', wsId, { count: items.length });
    return { ok: true, summary: `${items.length}`, payload: { count: items.length, contracts: items } };
  }

  if (toolName === 'create_party') {
    const parsed = createPartyArgsSchema.safeParse(args);
    if (!parsed.success) {
      return { ok: false, payload: { error: 'Invalid arguments for create_party.' } };
    }
    const d = parsed.data;
    const state = await createPartyRecord(
      wsId,
      ctx.auth.fullName,
      {
        nameFa: d.nameFa || d.nameEn,
        nameEn: d.nameEn,
        contactFa: d.contactName || '—',
        contactEn: d.contactName || '—',
        email: d.email || 'contact@company.com',
        phone: d.phone || '—',
        cityFa: d.city || '—',
        cityEn: d.city || '—',
        roles: d.roles ?? ['lead'],
        source: d.source ?? 'direct',
      },
      ctx.auth,
    );
    const created = state.parties[0];
    await logAudit('party', created?.id ?? wsId, { nameEn: d.nameEn, roles: d.roles ?? ['lead'] });
    return {
      ok: true,
      mutated: true,
      summary: d.nameFa || d.nameEn,
      payload: {
        created: created
          ? { id: created.id, code: created.code, name: created.name, roles: created.roles }
          : null,
      },
    };
  }

  if (toolName === 'create_deal') {
    const parsed = createDealArgsSchema.safeParse(args);
    if (!parsed.success) {
      return { ok: false, payload: { error: 'Invalid arguments for create_deal.' } };
    }
    const d = parsed.data;
    const valueUsd = convertDisplayToUsd(d.valueInWorkspaceCurrency, ctx.currency, ctx.fxRates);
    const result = await createDealRecord(
      ctx.auth,
      {
        partyId: d.partyId,
        titleFa: d.titleFa || d.titleEn,
        titleEn: d.titleEn,
        stage: d.stage,
        valueUsd,
        notes: d.notes,
      },
      ctx.ipAddress,
    );
    const created = result.state.deals[0];
    await logAudit('crm_deal', created?.id ?? wsId, { titleEn: d.titleEn, valueUsd });
    return {
      ok: true,
      mutated: true,
      summary: d.titleFa || d.titleEn,
      payload: {
        created: created
          ? { id: created.id, code: created.code, title: created.title, stage: created.stage }
          : null,
      },
    };
  }

  if (toolName === 'add_party_note') {
    const parsed = addPartyNoteArgsSchema.safeParse(args);
    if (!parsed.success) {
      return { ok: false, payload: { error: 'Invalid arguments for add_party_note.' } };
    }
    const d = parsed.data;
    await createPartyNoteRecord(ctx.auth, d.partyId, {
      kind: d.kind,
      content: d.content,
      followUpAt: d.followUpAt,
    });
    await logAudit('party_note', d.partyId, { kind: d.kind });
    return {
      ok: true,
      mutated: true,
      summary: d.kind,
      payload: { saved: true, partyId: d.partyId, kind: d.kind },
    };
  }

  if (toolName === 'create_project_task') {
    const parsed = createTaskArgsSchema.safeParse(args);
    if (!parsed.success) {
      return { ok: false, payload: { error: 'Invalid arguments for create_project_task.' } };
    }
    const d = parsed.data;
    if (isScoped) {
      const [prj] = await db
        .select({ id: projects.id, partyId: projects.partyId })
        .from(projects)
        .where(and(eq(projects.workspaceId, wsId), eq(projects.id, d.projectId)))
        .limit(1);
      if (!prj) {
        return { ok: false, payload: { error: 'Project not found.' } };
      }
      await assertPartyAccess(wsId, ctx.auth, prj.partyId);
    }
    await createProjectTaskRecord(
      ctx.auth,
      d.projectId,
      {
        titleFa: d.titleFa || d.titleEn,
        titleEn: d.titleEn,
        priority: d.priority,
        assigneeFa: d.assigneeName,
        assigneeEn: d.assigneeName,
        estimatedMinutes: d.estimatedMinutes,
        dueDate: d.dueDate,
      },
      ctx.ipAddress,
    );
    await logAudit('project_task', d.projectId, { titleEn: d.titleEn, priority: d.priority });
    return {
      ok: true,
      mutated: true,
      summary: d.titleFa || d.titleEn,
      payload: { saved: true, projectId: d.projectId, title: d.titleFa || d.titleEn },
    };
  }

  if (toolName === 'create_quote') {
    const parsed = createQuoteArgsSchema.safeParse(args);
    if (!parsed.success) {
      return { ok: false, payload: { error: 'Invalid arguments for create_quote.' } };
    }
    const d = parsed.data;
    const state = await createQuoteRecord(
      ctx.auth,
      {
        partyId: d.partyId,
        lines: d.lines.map((l) => ({
          description: l.description,
          quantity: l.quantity,
          unitPriceUsd: convertDisplayToUsd(l.unitPriceInWorkspaceCurrency, ctx.currency, ctx.fxRates),
        })),
        notes: d.notes,
      },
      ctx.ipAddress,
    );
    const created = state.quotes[0];
    await logAudit('quote', created?.id ?? wsId, { number: created?.number });
    return {
      ok: true,
      mutated: true,
      summary: created?.number,
      payload: {
        created: created ? { id: created.id, number: created.number, status: created.status } : null,
      },
    };
  }

  if (toolName === 'create_expense') {
    const parsed = createExpenseArgsSchema.safeParse(args);
    if (!parsed.success) {
      return { ok: false, payload: { error: 'Invalid arguments for create_expense.' } };
    }
    const d = parsed.data;
    const result = await createExpenseRecord(
      ctx.auth,
      {
        vendorName: d.vendorName,
        description: d.description,
        accountCode: d.accountCode,
        projectId: d.projectId || null,
        amountUsd: convertDisplayToUsd(d.amountInWorkspaceCurrency, ctx.currency, ctx.fxRates),
        approveImmediately: false, // Safety guardrail: expenses created by AI remain draft for review
      },
      ctx.ipAddress,
    );
    const created = result.state.expenses[0];
    await logAudit('expense', created?.id ?? wsId, { vendorName: d.vendorName });
    return {
      ok: true,
      mutated: true,
      summary: d.vendorName,
      payload: {
        created: created
          ? { id: created.id, number: created.number, status: created.status }
          : null,
      },
    };
  }

  if (toolName === 'create_sales_order') {
    const parsed = createOrderArgsSchema.safeParse(args);
    if (!parsed.success) {
      return { ok: false, payload: { error: 'Invalid arguments for create_sales_order.' } };
    }
    const d = parsed.data;
    const canConfirm =
      d.confirmImmediately && hasEffectivePermission(ctx.auth, 'sales:confirm');

    const result = await createOrderRecord(
      wsId,
      ctx.auth.fullName,
      {
        partyId: d.partyId,
        lines: d.lines,
        confirmImmediately: canConfirm,
      },
      ctx.auth,
    );
    const created = result.state.orders[0];
    await logAudit('sales_order', created?.id ?? wsId, {
      number: created?.number,
      confirmed: canConfirm,
    });
    return {
      ok: true,
      mutated: true,
      summary: created?.number,
      payload: {
        created: created
          ? {
              id: created.id,
              number: created.number,
              status: created.status,
              total: convertUsdToDisplay(created.totalUsd, ctx.currency, ctx.fxRates),
              currency: ctx.currency,
            }
          : null,
        note:
          d.confirmImmediately && !canConfirm
            ? 'Created as draft because sales:confirm permission is required to confirm immediately.'
            : undefined,
      },
    };
  }

  if (toolName === 'navigate_workspace') {
    const rawSection = typeof args.section === 'string' ? args.section.trim() : '';
    if (!VALID_NAV_SECTIONS.includes(rawSection as NavSection)) {
      return { ok: false, payload: { error: `Invalid section: ${rawSection}` } };
    }
    const target: AgentNavigationTarget = {
      section: rawSection as NavSection,
      subTab: typeof args.subTab === 'string' && args.subTab.trim() ? args.subTab.trim() : undefined,
      partyId: typeof args.partyId === 'string' && args.partyId.trim() ? args.partyId.trim() : undefined,
    };
    ctx.onNavigate(target);
    return {
      ok: true,
      summary: target.subTab ? `${target.section}/${target.subTab}` : target.section,
      payload: { navigated: true, ...target },
    };
  }

  return { ok: false, payload: { error: `Unhandled tool: ${toolName}` } };
}

export async function executeWorkspaceAgentTool(params: {
  auth: AuthContext;
  toolName: string;
  args?: Record<string, unknown>;
  ipAddress?: string | null;
}): Promise<{
  ok: boolean;
  mutated?: boolean;
  summary?: string;
  payload: unknown;
}> {
  const [wsRows, enabledModules, fxSnapshot] = await Promise.all([
    db
      .select({ currency: workspaces.currency, locale: workspaces.locale })
      .from(workspaces)
      .where(eq(workspaces.id, params.auth.workspaceId))
      .limit(1),
    getEnabledModules(params.auth.workspaceId),
    getWorkspaceFxRates(params.auth.workspaceId),
  ]);
  const ws = wsRows[0];
  try {
    return await executeAgentTool(params.toolName, params.args ?? {}, {
      auth: params.auth,
      enabledModules,
      currency: ws?.currency ?? 'USD',
      fxRates: fxSnapshot.rates,
      locale: ws?.locale ?? 'en',
      ipAddress: params.ipAddress ?? null,
      onNavigate: () => {},
    });
  } catch (err) {
    return {
      ok: false,
      payload: {
        error: err instanceof Error ? err.message : 'Tool execution failed.',
      },
    };
  }
}

export async function runWorkspaceAgentChat(params: {
  auth: AuthContext;
  messages: AgentChatMessage[];
  activeSection?: string;
  activeSubTab?: string;
  ipAddress: string | null;
}): Promise<AgentChatResponse> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_NOT_CONFIGURED');
  }

  const [wsRows, enabledModules, fxSnapshot] = await Promise.all([
    db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, params.auth.workspaceId))
      .limit(1),
    getEnabledModules(params.auth.workspaceId),
    getWorkspaceFxRates(params.auth.workspaceId),
  ]);
  const ws = wsRows[0];
  const currency = ws?.currency ?? 'USD';
  const locale = ws?.locale ?? 'en';

  const permittedTools = ALL_AGENT_TOOLS.filter((tool) =>
    isAgentToolPermitted(tool, params.auth, enabledModules),
  );

  const geminiTools = permittedTools.map((tool) => ({
    type: 'function' as const,
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters,
  }));

  const systemInstruction = [
    `You are Brandyar Copilot, an intelligent, action-oriented business agent embedded inside Brandyar Business OS.`,
    `Active workspace: "${ws?.nameEn ?? 'Workspace'}" (${ws?.nameFa ?? ''}).`,
    `Active user: ${params.auth.fullName} (role: ${params.auth.role}).`,
    `Workspace currency: ${currency}. Workspace UI locale: ${locale}.`,
    params.activeSection
      ? `The user is currently viewing section "${params.activeSection}"${params.activeSubTab ? ` (tab: "${params.activeSubTab}")` : ''}.`
      : '',
    `Rules:`,
    `1. Always reply in the SAME language the user writes in (Persian/Farsi if they write in Persian; English if they write in English; or any other language they use).`,
    `2. Always use the provided tools to read real live data from the workspace before answering questions about numbers, customers, deals, orders, inventory, invoices, checks, projects, or contracts. Never invent or guess records.`,
    `3. When creating a deal, quote, order, task, or note for an existing customer or project, first look up the exact partyId / projectId / itemId using list_parties, list_projects_and_tasks, list_inventory_items, or search_workspace.`,
    `4. Format monetary values clearly in ${currency}. Keep responses concise, structured, and executive-friendly (short bullet points or concise summaries).`,
    `5. For financial safety, orders and expenses are created as drafts unless explicitly confirmed with permission. Never claim to have deleted data or performed actions that failed.`,
    `6. If the user asks to open or go to a page, call navigate_workspace.`,
  ]
    .filter(Boolean)
    .join('\n');

  const toolTraces: AgentToolTrace[] = [];
  let mutated = false;
  let navigation: AgentNavigationTarget | undefined;

  // Build stateless multi-turn input steps (store: false guarantees zero server retention & full multi-user isolation)
  const trimmedMessages = params.messages.slice(-20);
  const conversationSteps: Array<Record<string, unknown>> = trimmedMessages.map((msg) =>
    msg.role === 'user'
      ? {
          type: 'user_input',
          content: [{ type: 'text', text: msg.text }],
        }
      : {
          type: 'model_output',
          content: [{ type: 'text', text: msg.text }],
        },
  );

  let finalReply = '';

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const interaction = await ai.interactions.create({
      model: AGENT_MODEL,
      input: conversationSteps as unknown as Parameters<typeof ai.interactions.create>[0]['input'],
      system_instruction: systemInstruction,
      tools: geminiTools as unknown as Parameters<typeof ai.interactions.create>[0]['tools'],
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    });

    const steps = interaction.steps ?? [];
    const functionCalls = steps.filter(
      (step): step is Extract<typeof step, { type: 'function_call' }> =>
        step.type === 'function_call',
    );

    if (functionCalls.length === 0) {
      finalReply = (interaction.output_text ?? '').trim();
      break;
    }

    // Append model's steps (preserving thought signatures & function_call steps)
    conversationSteps.push(...(steps as unknown as Array<Record<string, unknown>>));

    // Execute requested platform tools sequentially to keep mutations ordered and deterministic
    for (const call of functionCalls) {
      const spec = ALL_AGENT_TOOLS.find((t) => t.name === call.name);
      let execResult: {
        ok: boolean;
        mutated?: boolean;
        summary?: string;
        payload: unknown;
      };
      try {
        execResult = await executeAgentTool(call.name, call.arguments, {
          auth: params.auth,
          enabledModules,
          currency,
          fxRates: fxSnapshot.rates,
          locale,
          ipAddress: params.ipAddress,
          onNavigate: (target) => {
            navigation = target;
          },
        });
      } catch (err) {
        execResult = {
          ok: false,
          payload: {
            error: err instanceof Error ? err.message : 'Tool execution failed.',
          },
        };
      }

      if (execResult.mutated) {
        mutated = true;
      }

      toolTraces.push({
        id: call.id,
        name: call.name,
        labelFa: spec?.labelFa ?? call.name,
        labelEn: spec?.labelEn ?? call.name,
        status: execResult.ok ? 'ok' : 'error',
        mutated: execResult.mutated,
        summary: execResult.summary,
      });

      conversationSteps.push({
        type: 'function_result',
        call_id: call.id,
        name: call.name,
        result: JSON.stringify(execResult.payload),
      });
    }

    // Safety fallback if we hit MAX_TOOL_ROUNDS without a trailing text turn
    if (round === MAX_TOOL_ROUNDS - 1) {
      const closing = await ai.interactions.create({
        model: AGENT_MODEL,
        input: conversationSteps as unknown as Parameters<typeof ai.interactions.create>[0]['input'],
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
      });
      finalReply = (closing.output_text ?? '').trim();
    }
  }

  return {
    reply:
      finalReply ||
      (locale === 'fa'
        ? 'درخواست بررسی شد اما متنی برای نمایش تولید نشد.'
        : 'Request processed, but no text summary was returned.'),
    toolTraces,
    mutated,
    navigation,
    model: AGENT_MODEL,
  };
}
