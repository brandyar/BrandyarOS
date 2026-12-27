import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  aiPendingActions,
  catalogItems,
  contracts,
  crmDeals,
  employees,
  financeExpenses,
  financeQuotes,
  invoices,
  parties,
  partyNotes,
  projects,
  salesOrders,
  warehouses,
  workspaceModules,
  workspaces,
  workspaceTasks,
} from '../db/schema.ts';
import type { ModuleId, NavSection, PermissionKey } from '../types/os.ts';
import { searchWorkspaceGlobal } from './accountAndSearchService.ts';
import {
  AGENT_MODEL,
  createWorkspaceAiMemory,
  ensureAgentThread,
  getAgentGeminiClient,
  getWorkspaceMemoryPromptBlock,
  isAgentConfigured,
  makeAiId,
  saveAgentMessage,
  type WorkspaceMemoryCategory,
} from './agentMemoryAndBriefing.ts';
import type { AuthContext } from './auth.ts';
import {
  assertPartyAccess,
  getAllowedOwnerUserIds,
  getOwnedPartyIds,
} from './dataScope.ts';
import {
  convertDealToDraftOrder,
  convertDealToQuote,
  createDealRecord,
  createPartyNoteRecord,
  updateDealRecord,
} from './crmPipelineService.ts';
import {
  convertQuoteToInvoiceTransactional,
  createExpenseRecord,
  createQuoteRecord,
} from './financeService.ts';
import { createReorderPurchaseOrder } from './procurementService.ts';
import { recordAuditLog } from './platformService.ts';
import { createProjectTaskRecord } from './projectsService.ts';
import { hasEffectivePermission } from './rbac.ts';
import {
  completeWorkspaceTaskRecord,
  updateWorkspaceTaskRecord,
} from './tasksService.ts';
import { getTreasuryOverview } from './treasuryService.ts';
import { createOrderRecord, createPartyRecord } from './workspaceService.ts';
import { DEFAULT_FX_RATES, getWorkspaceFxRates } from './fxService.ts';
import { getRuntimeEdition, type RuntimeEdition } from './edition.ts';

export { isAgentConfigured };

const MAX_TOOL_ROUNDS = 6;

const VALID_NAV_SECTIONS: NavSection[] = [
  'overview',
  'tasks',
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

export interface AgentAttachmentInput {
  name: string;
  mimeType: string;
  base64Data: string;
}

export interface AgentEntityContext {
  entityType: 'party' | 'deal' | 'project' | 'invoice' | 'order';
  entityId: string;
  label?: string;
}

export interface AgentChatMessage {
  role: 'user' | 'assistant';
  text: string;
}

export interface AgentToolTrace {
  id: string;
  name: string;
  labelFa: string;
  labelEn: string;
  status: 'ok' | 'error' | 'pending_approval';
  mutated?: boolean;
  summary?: string;
}

export interface AgentPendingActionItem {
  id: string;
  toolName: string;
  labelFa: string;
  labelEn: string;
  summaryFa: string;
  summaryEn: string;
  preview: Record<string, unknown>;
  status: 'pending' | 'executed' | 'rejected' | 'failed';
  errorMessage?: string;
  resultSummary?: string;
}

export interface AgentNavigationTarget {
  section: NavSection;
  subTab?: string;
  partyId?: string;
}

export interface AgentChatResponse {
  threadId?: string;
  messageId?: string;
  reply: string;
  toolTraces: AgentToolTrace[];
  pendingActions?: AgentPendingActionItem[];
  mutated: boolean;
  navigation?: AgentNavigationTarget;
  model: string;
}

export type AgentStreamEvent =
  | { type: 'status'; phase: 'thinking' | 'tooling' | 'writing'; labelFa: string; labelEn: string }
  | { type: 'tool_start'; id: string; name: string; labelFa: string; labelEn: string }
  | { type: 'tool_result'; trace: AgentToolTrace }
  | { type: 'pending_action'; action: AgentPendingActionItem }
  | { type: 'text_delta'; delta: string }
  | { type: 'done'; response: AgentChatResponse }
  | { type: 'error'; error: string; code?: string };

interface AgentToolSpec {
  name: string;
  labelFa: string;
  labelEn: string;
  description: string;
  requiredPermission?: PermissionKey;
  anyReadPermission?: boolean;
  requiredModule?: ModuleId;
  mutating?: boolean;
  requiresApproval?: boolean;
  parameters: Record<string, unknown>;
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
    requiresApproval: true,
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
    requiresApproval: true,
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
    name: 'update_deal_stage',
    labelFa: 'تغییر مرحله فرصت فروش',
    labelEn: 'Update CRM deal stage',
    description:
      'Move an existing CRM deal to a new pipeline stage (qualification, discovery, proposal, negotiation, won, lost) and optionally update probability or notes.',
    requiredPermission: 'crm:write',
    requiredModule: 'crm',
    mutating: true,
    requiresApproval: true,
    parameters: {
      type: 'object',
      properties: {
        dealId: { type: 'string', description: 'Target CRM deal ID.' },
        stage: {
          type: 'string',
          description: 'New stage: qualification, discovery, proposal, negotiation, won, or lost.',
        },
        probability: { type: 'integer', description: 'Optional win probability (0-100).' },
        notes: { type: 'string', description: 'Optional updated deal notes.' },
      },
      required: ['dealId', 'stage'],
    },
  },
  {
    name: 'convert_deal_to_quote',
    labelFa: 'تبدیل فرصت فروش به پیش‌فاکتور',
    labelEn: 'Convert deal to quote',
    description:
      'Convert an existing CRM deal into a draft finance quote.',
    requiredPermission: 'sales:write',
    requiredModule: 'finance',
    mutating: true,
    requiresApproval: true,
    parameters: {
      type: 'object',
      properties: {
        dealId: { type: 'string', description: 'CRM deal ID to convert.' },
      },
      required: ['dealId'],
    },
  },
  {
    name: 'convert_deal_to_order',
    labelFa: 'تبدیل فرصت فروش به پیش‌نویس سفارش',
    labelEn: 'Convert deal to draft order',
    description:
      'Convert an existing CRM deal into a draft sales order.',
    requiredPermission: 'sales:write',
    requiredModule: 'sales',
    mutating: true,
    requiresApproval: true,
    parameters: {
      type: 'object',
      properties: {
        dealId: { type: 'string', description: 'CRM deal ID to convert.' },
      },
      required: ['dealId'],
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
    requiresApproval: false,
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
    requiresApproval: true,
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
    name: 'update_task_status',
    labelFa: 'تغییر وضعیت وظیفه',
    labelEn: 'Update task status',
    description:
      'Update status of an existing workspace/project task (todo, in_progress, done) and optionally log an outcome note.',
    requiredPermission: 'projects:write',
    requiredModule: 'projects',
    mutating: true,
    requiresApproval: true,
    parameters: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'Target task ID.' },
        status: { type: 'string', description: 'New status: todo, in_progress, or done.' },
        outcomeNote: { type: 'string', description: 'Optional completion or progress note.' },
      },
      required: ['taskId', 'status'],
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
    requiresApproval: true,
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
    name: 'convert_quote_to_invoice',
    labelFa: 'تبدیل پیش‌فاکتور به فاکتور رسمی',
    labelEn: 'Convert quote to invoice',
    description:
      'Convert an existing finance quote into an official workspace invoice.',
    requiredPermission: 'sales:confirm',
    requiredModule: 'finance',
    mutating: true,
    requiresApproval: true,
    parameters: {
      type: 'object',
      properties: {
        quoteId: { type: 'string', description: 'Finance quote ID to convert.' },
      },
      required: ['quoteId'],
    },
  },
  {
    name: 'create_expense',
    labelFa: 'ثبت پیش‌نویس هزینه',
    labelEn: 'Record draft expense',
    description:
      'Record a new business expense in DRAFT status (approval stays with finance team). Amount is in the active workspace currency. Ideal when extracting fields from a receipt photo or vendor PDF.',
    requiredPermission: 'finance:pay',
    requiredModule: 'finance',
    mutating: true,
    requiresApproval: true,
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
    requiresApproval: true,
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
    name: 'create_reorder_po',
    labelFa: 'ساخت پیش‌نویس سفارش خرید کالاهای کم‌موجود',
    labelEn: 'Draft low-stock reorder PO',
    description:
      'Create a draft Purchase Order for low-stock tracked inventory items using a vendor partyId (lookup vendors with list_parties role="vendor" first).',
    requiredPermission: 'inventory:write',
    requiredModule: 'inventory',
    mutating: true,
    requiresApproval: true,
    parameters: {
      type: 'object',
      properties: {
        vendorId: { type: 'string', description: 'Vendor party ID.' },
        itemIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional specific low-stock catalog item IDs to reorder; omit to include all low-stock items.',
        },
        notes: { type: 'string', description: 'Optional purchase order note.' },
      },
      required: ['vendorId'],
    },
  },
  {
    name: 'get_entity_context',
    labelFa: 'دریافت جزئیات کامل رکورد',
    labelEn: 'Inspect entity 360° profile',
    description:
      'Fetch deep 360-degree details for a specific party (notes, deals, orders, invoices, projects), deal, project, or invoice.',
    anyReadPermission: true,
    parameters: {
      type: 'object',
      properties: {
        entityType: {
          type: 'string',
          description: 'Entity kind: party, deal, project, or invoice.',
        },
        entityId: { type: 'string', description: 'Record ID.' },
      },
      required: ['entityType', 'entityId'],
    },
  },
  {
    name: 'list_hr_overview',
    labelFa: 'بررسی تیم و منابع انسانی',
    labelEn: 'List HR team overview',
    description:
      'List active employees, roles, departments, and compensation models in the workspace.',
    requiredPermission: 'hr:read',
    requiredModule: 'hr',
    parameters: {
      type: 'object',
      properties: {
        limit: { type: 'integer', description: 'Max employees to return (1-40, default 20).' },
      },
    },
  },
  {
    name: 'save_workspace_memory',
    labelFa: 'ذخیره قاعده در حافظه هوشمند فضا',
    labelEn: 'Save workspace AI rule',
    description:
      'Persist a custom business policy, pricing guideline, brand voice rule, or SOP to Brandyar Workspace AI Memory when the user asks you to remember a rule for future conversations.',
    mutating: true,
    requiresApproval: false,
    parameters: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          description: 'Category: tone, pricing, sop, policy, or general.',
        },
        title: { type: 'string', description: 'Short rule title.' },
        content: { type: 'string', description: 'Detailed rule or instruction.' },
      },
      required: ['title', 'content'],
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
            'Section ID: overview, tasks, crm, sales, inventory, projects, finance, automation, hr, marketing, website, contracts, files, modules, settings.',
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

const optionalEmailField = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z.string().trim().email().optional(),
);

const createPartyArgsSchema = z
  .object({
    nameFa: z.string().trim().min(1).max(160).optional(),
    nameEn: z.string().trim().min(1).max(160).optional(),
    contactName: z.string().trim().max(120).optional(),
    email: optionalEmailField,
    phone: z.string().trim().max(40).optional(),
    city: z.string().trim().max(80).optional(),
    roles: z
      .array(z.enum(['lead', 'customer', 'vendor', 'partner']))
      .min(1)
      .optional(),
    source: z
      .enum(['direct', 'inbound', 'referral', 'campaign', 'partner'])
      .optional(),
  })
  .refine((d) => Boolean(d.nameFa || d.nameEn), {
    message: 'Either nameFa or nameEn is required.',
  });

const createDealArgsSchema = z
  .object({
    partyId: z.string().trim().min(1).max(80),
    titleFa: z.string().trim().min(1).max(160).optional(),
    titleEn: z.string().trim().min(1).max(160).optional(),
    stage: z
      .enum(['qualification', 'discovery', 'proposal', 'negotiation', 'won', 'lost'])
      .default('qualification'),
    valueInWorkspaceCurrency: z.number().finite().min(0),
    notes: z.string().trim().max(1000).optional(),
  })
  .refine((d) => Boolean(d.titleFa || d.titleEn), {
    message: 'Either titleFa or titleEn is required.',
  });

const addPartyNoteArgsSchema = z.object({
  partyId: z.string().trim().min(1).max(80),
  kind: z.enum(['note', 'call', 'meeting', 'email', 'followup']).default('note'),
  content: z.string().trim().min(1).max(2000),
  followUpAt: z.string().trim().max(60).optional(),
});

const createTaskArgsSchema = z
  .object({
    projectId: z.string().trim().min(1).max(80),
    titleFa: z.string().trim().min(1).max(160).optional(),
    titleEn: z.string().trim().min(1).max(160).optional(),
    priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
    assigneeName: z.string().trim().max(120).optional(),
    estimatedMinutes: z.number().int().min(15).max(10000).default(120),
    dueDate: z.string().trim().max(60).optional(),
  })
  .refine((d) => Boolean(d.titleFa || d.titleEn), {
    message: 'Either titleFa or titleEn is required.',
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

const updateDealStageArgsSchema = z.object({
  dealId: z.string().trim().min(1).max(80),
  stage: z.enum(['qualification', 'discovery', 'proposal', 'negotiation', 'won', 'lost']),
  probability: z.number().int().min(0).max(100).optional(),
  notes: z.string().trim().max(1000).optional(),
});

const updateTaskStatusArgsSchema = z.object({
  taskId: z.string().trim().min(1).max(80),
  status: z.enum(['todo', 'in_progress', 'done']),
  outcomeNote: z.string().trim().max(1000).optional(),
});

const createReorderPoArgsSchema = z.object({
  vendorId: z.string().trim().min(1).max(80),
  itemIds: z.array(z.string().trim().min(1).max(80)).max(50).optional(),
  notes: z.string().trim().max(800).optional(),
});

const saveMemoryArgsSchema = z.object({
  category: z.enum(['tone', 'pricing', 'sop', 'policy', 'general']).default('general'),
  title: z.string().trim().min(2).max(140),
  content: z.string().trim().min(4).max(2000),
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
    const resolvedNameFa = d.nameFa || d.nameEn || 'مشتری جدید';
    const resolvedNameEn = d.nameEn || d.nameFa || 'New Customer';
    const state = await createPartyRecord(
      wsId,
      ctx.auth.fullName,
      {
        nameFa: resolvedNameFa,
        nameEn: resolvedNameEn,
        contactFa: d.contactName || '—',
        contactEn: d.contactName || '—',
        email: d.email || 'contact@company.com',
        phone: d.phone || '—',
        cityFa: d.city || '—',
        cityEn: d.city || '—',
        roles: d.roles ?? ['customer'],
        source: d.source ?? 'direct',
      },
      ctx.auth,
    );
    const created = state.parties[0];
    await logAudit('party', created?.id ?? wsId, {
      nameEn: resolvedNameEn,
      roles: d.roles ?? ['customer'],
    });
    return {
      ok: true,
      mutated: true,
      summary: resolvedNameFa,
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
    const resolvedTitleFa = d.titleFa || d.titleEn || 'فرصت جدید';
    const resolvedTitleEn = d.titleEn || d.titleFa || 'New Deal';
    const valueUsd = convertDisplayToUsd(d.valueInWorkspaceCurrency, ctx.currency, ctx.fxRates);
    const result = await createDealRecord(
      ctx.auth,
      {
        partyId: d.partyId,
        titleFa: resolvedTitleFa,
        titleEn: resolvedTitleEn,
        stage: d.stage,
        valueUsd,
        notes: d.notes,
      },
      ctx.ipAddress,
    );
    const created = result.state.deals[0];
    await logAudit('crm_deal', created?.id ?? wsId, { titleEn: resolvedTitleEn, valueUsd });
    return {
      ok: true,
      mutated: true,
      summary: resolvedTitleFa,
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
    const resolvedTaskFa = d.titleFa || d.titleEn || 'وظیفه جدید';
    const resolvedTaskEn = d.titleEn || d.titleFa || 'New Task';
    await createProjectTaskRecord(
      ctx.auth,
      d.projectId,
      {
        titleFa: resolvedTaskFa,
        titleEn: resolvedTaskEn,
        priority: d.priority,
        assigneeFa: d.assigneeName,
        assigneeEn: d.assigneeName,
        estimatedMinutes: d.estimatedMinutes,
        dueDate: d.dueDate,
      },
      ctx.ipAddress,
    );
    await logAudit('project_task', d.projectId, { titleEn: resolvedTaskEn, priority: d.priority });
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

  if (toolName === 'update_deal_stage') {
    const parsed = updateDealStageArgsSchema.safeParse(args);
    if (!parsed.success) {
      return { ok: false, payload: { error: 'Invalid arguments for update_deal_stage.' } };
    }
    const d = parsed.data;
    const result = await updateDealRecord(
      ctx.auth,
      d.dealId,
      {
        stage: d.stage,
        probability: d.probability,
        notes: d.notes,
      },
      ctx.ipAddress,
    );
    await logAudit('crm_deal', d.dealId, { stage: d.stage, probability: d.probability });
    return {
      ok: true,
      mutated: true,
      summary: d.stage,
      payload: {
        updated: true,
        dealId: d.dealId,
        stage: d.stage,
        cascade: result.cascade?.title.en ?? null,
      },
    };
  }

  if (toolName === 'convert_deal_to_quote') {
    const dealId = typeof args.dealId === 'string' ? args.dealId.trim() : '';
    if (!dealId) return { ok: false, payload: { error: 'dealId is required.' } };
    const result = await convertDealToQuote(ctx.auth, dealId, ctx.ipAddress ?? '');
    const latestQuote = result.state.quotes[0];
    await logAudit('quote', latestQuote?.id ?? dealId, { dealId });
    return {
      ok: true,
      mutated: true,
      summary: latestQuote?.number ?? dealId,
      payload: {
        converted: true,
        quote: latestQuote ? { id: latestQuote.id, number: latestQuote.number, status: latestQuote.status } : null,
      },
    };
  }

  if (toolName === 'convert_deal_to_order') {
    const dealId = typeof args.dealId === 'string' ? args.dealId.trim() : '';
    if (!dealId) return { ok: false, payload: { error: 'dealId is required.' } };
    const result = await convertDealToDraftOrder(ctx.auth, dealId, ctx.ipAddress);
    const latestOrder = result.state.orders[0];
    await logAudit('sales_order', latestOrder?.id ?? dealId, { dealId });
    return {
      ok: true,
      mutated: true,
      summary: latestOrder?.number ?? dealId,
      payload: {
        converted: true,
        order: latestOrder ? { id: latestOrder.id, number: latestOrder.number, status: latestOrder.status } : null,
      },
    };
  }

  if (toolName === 'convert_quote_to_invoice') {
    const quoteId = typeof args.quoteId === 'string' ? args.quoteId.trim() : '';
    if (!quoteId) return { ok: false, payload: { error: 'quoteId is required.' } };
    const result = await convertQuoteToInvoiceTransactional(ctx.auth, quoteId, ctx.ipAddress);
    const latestInv = result.state.invoices[0];
    await logAudit('invoice', latestInv?.id ?? quoteId, { quoteId });
    return {
      ok: true,
      mutated: true,
      summary: latestInv?.number ?? quoteId,
      payload: {
        converted: true,
        invoice: latestInv ? { id: latestInv.id, number: latestInv.number, status: latestInv.status } : null,
      },
    };
  }

  if (toolName === 'update_task_status') {
    const parsed = updateTaskStatusArgsSchema.safeParse(args);
    if (!parsed.success) {
      return { ok: false, payload: { error: 'Invalid arguments for update_task_status.' } };
    }
    const d = parsed.data;
    if (d.status === 'done') {
      await completeWorkspaceTaskRecord(ctx.auth, d.taskId, {
        outcomeNote: d.outcomeNote,
      });
    } else {
      await updateWorkspaceTaskRecord(ctx.auth, d.taskId, {
        status: d.status,
        outcomeNote: d.outcomeNote,
      });
    }
    await logAudit('workspace_task', d.taskId, { status: d.status });
    return {
      ok: true,
      mutated: true,
      summary: d.status,
      payload: { updated: true, taskId: d.taskId, status: d.status },
    };
  }

  if (toolName === 'create_reorder_po') {
    const parsed = createReorderPoArgsSchema.safeParse(args);
    if (!parsed.success) {
      return { ok: false, payload: { error: 'Invalid arguments for create_reorder_po.' } };
    }
    const d = parsed.data;
    const [wh] = await db
      .select({ id: warehouses.id })
      .from(warehouses)
      .where(eq(warehouses.workspaceId, wsId))
      .limit(1);
    if (!wh) {
      return { ok: false, payload: { error: 'No warehouse found in workspace.' } };
    }
    const state = await createReorderPurchaseOrder(
      ctx.auth,
      {
        vendorId: d.vendorId,
        warehouseId: wh.id,
        itemIds: d.itemIds,
        notes: d.notes,
      },
      ctx.ipAddress,
    );
    const latestPo = state.purchaseOrders?.[0];
    await logAudit('purchase_order', latestPo?.id ?? wsId, { vendorId: d.vendorId });
    return {
      ok: true,
      mutated: true,
      summary: latestPo?.number ?? 'PO Draft',
      payload: {
        created: latestPo
          ? { id: latestPo.id, number: latestPo.number, status: latestPo.status }
          : { created: true },
      },
    };
  }

  if (toolName === 'get_entity_context') {
    const entityType = typeof args.entityType === 'string' ? args.entityType.trim().toLowerCase() : '';
    const entityId = typeof args.entityId === 'string' ? args.entityId.trim() : '';
    if (!entityType || !entityId) {
      return { ok: false, payload: { error: 'entityType and entityId are required.' } };
    }
    const snapshot = await loadEntitySnapshot(ctx.auth, entityType, entityId, ctx.currency, ctx.fxRates);
    if (!snapshot) {
      return { ok: false, payload: { error: 'Record not found or access denied.' } };
    }
    await logAudit(entityType, entityId);
    return { ok: true, summary: entityType, payload: snapshot };
  }

  if (toolName === 'list_hr_overview') {
    const limit = Math.max(1, Math.min(40, Number(args.limit) || 20));
    const empRows = await db
      .select()
      .from(employees)
      .where(eq(employees.workspaceId, wsId))
      .orderBy(desc(employees.joinedAt))
      .limit(limit);
    await logAudit('employee', wsId, { count: empRows.length });
    return {
      ok: true,
      summary: `${empRows.length}`,
      payload: {
        count: empRows.length,
        employees: empRows.map((e) => ({
          id: e.id,
          code: e.employeeCode,
          nameFa: e.nameFa,
          nameEn: e.nameEn,
          roleFa: e.roleFa,
          roleEn: e.roleEn,
          departmentFa: e.departmentFa,
          departmentEn: e.departmentEn,
          status: e.status,
          compensationType: e.compensationType,
        })),
      },
    };
  }

  if (toolName === 'save_workspace_memory') {
    const parsed = saveMemoryArgsSchema.safeParse(args);
    if (!parsed.success) {
      return { ok: false, payload: { error: 'Invalid arguments for save_workspace_memory.' } };
    }
    const item = await createWorkspaceAiMemory(ctx.auth, {
      category: parsed.data.category as WorkspaceMemoryCategory,
      title: parsed.data.title,
      content: parsed.data.content,
    });
    await logAudit('ai_workspace_memory', item.id, { category: item.category, title: item.title });
    return {
      ok: true,
      mutated: true,
      summary: item.title,
      payload: { saved: true, memory: item },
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

async function loadEntitySnapshot(
  auth: AuthContext,
  entityType: string,
  entityId: string,
  currency: string,
  fxRates: Record<string, number>,
): Promise<Record<string, unknown> | null> {
  const wsId = auth.workspaceId;
  try {
    if (entityType === 'party' && hasEffectivePermission(auth, 'crm:read')) {
      await assertPartyAccess(wsId, auth, entityId);
      const [party] = await db
        .select()
        .from(parties)
        .where(and(eq(parties.workspaceId, wsId), eq(parties.id, entityId)))
        .limit(1);
      if (!party) return null;
      const [notes, deals, invs] = await Promise.all([
        db
          .select()
          .from(partyNotes)
          .where(and(eq(partyNotes.workspaceId, wsId), eq(partyNotes.partyId, entityId)))
          .orderBy(desc(partyNotes.createdAt))
          .limit(6),
        db
          .select()
          .from(crmDeals)
          .where(and(eq(crmDeals.workspaceId, wsId), eq(crmDeals.partyId, entityId)))
          .orderBy(desc(crmDeals.updatedAt))
          .limit(6),
        hasEffectivePermission(auth, 'finance:read')
          ? db
              .select()
              .from(invoices)
              .where(and(eq(invoices.workspaceId, wsId), eq(invoices.partyId, entityId)))
              .orderBy(desc(invoices.issuedAt))
              .limit(6)
          : Promise.resolve([]),
      ]);
      return {
        entityType: 'party',
        party: {
          id: party.id,
          code: party.code,
          nameFa: party.nameFa,
          nameEn: party.nameEn,
          contactFa: party.contactFa,
          contactEn: party.contactEn,
          email: party.email,
          phone: party.phone,
          cityFa: party.cityFa,
          cityEn: party.cityEn,
          roles: party.roles,
          leadScore: party.leadScore,
          lifetimeValue: convertUsdToDisplay(fromCents(party.lifetimeValueCents), currency, fxRates),
          currency,
        },
        recentNotes: notes.map((n) => ({
          kind: n.kind,
          content: n.content,
          createdAt: n.createdAt.toISOString(),
        })),
        deals: deals.map((d) => ({
          id: d.id,
          code: d.code,
          titleFa: d.titleFa,
          titleEn: d.titleEn,
          stage: d.stage,
          value: convertUsdToDisplay(fromCents(d.valueCents), currency, fxRates),
          currency,
        })),
        invoices: invs.map((i) => ({
          id: i.id,
          number: i.number,
          status: i.status,
          total: convertUsdToDisplay(fromCents(i.totalCents), currency, fxRates),
          paid: convertUsdToDisplay(fromCents(i.paidCents), currency, fxRates),
          currency,
        })),
      };
    }

    if (entityType === 'deal' && hasEffectivePermission(auth, 'crm:read')) {
      const [deal] = await db
        .select()
        .from(crmDeals)
        .where(and(eq(crmDeals.workspaceId, wsId), eq(crmDeals.id, entityId)))
        .limit(1);
      if (!deal) return null;
      return {
        entityType: 'deal',
        deal: {
          id: deal.id,
          code: deal.code,
          partyId: deal.partyId,
          titleFa: deal.titleFa,
          titleEn: deal.titleEn,
          stage: deal.stage,
          probability: deal.probability,
          value: convertUsdToDisplay(fromCents(deal.valueCents), currency, fxRates),
          currency,
          notes: deal.notes,
        },
      };
    }

    if (entityType === 'project' && hasEffectivePermission(auth, 'projects:read')) {
      const [prj] = await db
        .select()
        .from(projects)
        .where(and(eq(projects.workspaceId, wsId), eq(projects.id, entityId)))
        .limit(1);
      if (!prj) return null;
      const tasks = await db
        .select()
        .from(workspaceTasks)
        .where(
          and(
            eq(workspaceTasks.workspaceId, wsId),
            eq(workspaceTasks.entityType, 'project'),
            eq(workspaceTasks.entityId, entityId),
          ),
        )
        .limit(15);
      return {
        entityType: 'project',
        project: {
          id: prj.id,
          code: prj.code,
          titleFa: prj.titleFa,
          titleEn: prj.titleEn,
          status: prj.status,
        },
        tasks: tasks.map((t) => ({
          id: t.id,
          title: t.title,
          status: t.status,
          priority: t.priority,
        })),
      };
    }

    if (entityType === 'invoice' && hasEffectivePermission(auth, 'finance:read')) {
      const [inv] = await db
        .select()
        .from(invoices)
        .where(and(eq(invoices.workspaceId, wsId), eq(invoices.id, entityId)))
        .limit(1);
      if (!inv) return null;
      return {
        entityType: 'invoice',
        invoice: {
          id: inv.id,
          number: inv.number,
          partyId: inv.partyId,
          status: inv.status,
          total: convertUsdToDisplay(fromCents(inv.totalCents), currency, fxRates),
          paid: convertUsdToDisplay(fromCents(inv.paidCents), currency, fxRates),
          currency,
          dueDate: inv.dueDate?.toISOString() ?? null,
        },
      };
    }
  } catch {
    return null;
  }
  return null;
}

function pickAgentLocale(
  locale: string,
  map: { fa: string; en: string; de: string; it: string; es: string },
): string {
  if (locale === 'fa') return map.fa;
  if (locale === 'de') return map.de;
  if (locale === 'it') return map.it;
  if (locale === 'es') return map.es;
  return map.en;
}

function getLocaleNumberTag(locale: string): string {
  if (locale === 'fa') return 'fa-IR';
  if (locale === 'de') return 'de-DE';
  if (locale === 'it') return 'it-IT';
  if (locale === 'es') return 'es-ES';
  return 'en-US';
}

function buildPendingActionPreview(
  spec: AgentToolSpec,
  rawArgs: unknown,
  currency: string,
  locale = 'en',
): {
  summaryFa: string;
  summaryEn: string;
  preview: Record<string, unknown>;
} {
  const args =
    rawArgs && typeof rawArgs === 'object' ? (rawArgs as Record<string, unknown>) : {};
  const preview: Record<string, unknown> = { ...args };
  const nonFaLocale = locale === 'fa' ? 'en' : locale;
  const numTag = getLocaleNumberTag(nonFaLocale);

  if (spec.name === 'create_party') {
    const name = String(args.nameFa || args.nameEn || '—');
    const displayName = String(args.nameEn || name);
    return {
      summaryFa: `ثبت طرف‌حساب «${name}»`,
      summaryEn: pickAgentLocale(nonFaLocale, {
        fa: `ثبت طرف‌حساب «${name}»`,
        en: `Create party "${displayName}"`,
        de: `Kontakt „${displayName}“ anlegen`,
        it: `Crea contatto "${displayName}"`,
        es: `Crear contacto "${displayName}"`,
      }),
      preview,
    };
  }
  if (spec.name === 'create_deal') {
    const title = String(args.titleFa || args.titleEn || '—');
    const displayTitle = String(args.titleEn || title);
    const val = Number(args.valueInWorkspaceCurrency ?? 0);
    const fmtVal = val.toLocaleString(numTag);
    return {
      summaryFa: `فرصت «${title}» به مبلغ ${val.toLocaleString('fa-IR')} ${currency}`,
      summaryEn: pickAgentLocale(nonFaLocale, {
        fa: `فرصت «${title}» به مبلغ ${val.toLocaleString('fa-IR')} ${currency}`,
        en: `Deal "${displayTitle}" (${fmtVal} ${currency})`,
        de: `Verkaufschance „${displayTitle}“ (${fmtVal} ${currency})`,
        it: `Trattativa "${displayTitle}" (${fmtVal} ${currency})`,
        es: `Oportunidad "${displayTitle}" (${fmtVal} ${currency})`,
      }),
      preview,
    };
  }
  if (spec.name === 'update_deal_stage') {
    const stage = String(args.stage ?? '');
    return {
      summaryFa: `انتقال فرصت به مرحله «${stage}»`,
      summaryEn: pickAgentLocale(nonFaLocale, {
        fa: `انتقال فرصت به مرحله «${stage}»`,
        en: `Move deal to stage "${stage}"`,
        de: `Deal in Phase „${stage}“ verschieben`,
        it: `Sposta trattativa nella fase "${stage}"`,
        es: `Mover negocio a la etapa "${stage}"`,
      }),
      preview,
    };
  }
  if (spec.name === 'create_expense') {
    const vendor = String(args.vendorName ?? '—');
    const amt = Number(args.amountInWorkspaceCurrency ?? 0);
    const fmtAmt = amt.toLocaleString(numTag);
    return {
      summaryFa: `هزینه پیش‌نویس برای «${vendor}» (${amt.toLocaleString('fa-IR')} ${currency})`,
      summaryEn: pickAgentLocale(nonFaLocale, {
        fa: `هزینه پیش‌نویس برای «${vendor}» (${amt.toLocaleString('fa-IR')} ${currency})`,
        en: `Draft expense for "${vendor}" (${fmtAmt} ${currency})`,
        de: `Ausgabenentwurf für „${vendor}“ (${fmtAmt} ${currency})`,
        it: `Bozza spesa per "${vendor}" (${fmtAmt} ${currency})`,
        es: `Borrador de gasto para "${vendor}" (${fmtAmt} ${currency})`,
      }),
      preview,
    };
  }
  if (spec.name === 'create_quote') {
    const lines = Array.isArray(args.lines) ? args.lines.length : 0;
    return {
      summaryFa: `صدور پیش‌فاکتور پیش‌نویس با ${lines} ردیف`,
      summaryEn: pickAgentLocale(nonFaLocale, {
        fa: `صدور پیش‌فاکتور پیش‌نویس با ${lines} ردیف`,
        en: `Create draft quote with ${lines} line item(s)`,
        de: `Angebotsentwurf mit ${lines} Position(en) erstellen`,
        it: `Crea bozza preventivo con ${lines} riga/e`,
        es: `Crear borrador de presupuesto con ${lines} línea(s)`,
      }),
      preview,
    };
  }
  if (spec.name === 'create_sales_order') {
    const lines = Array.isArray(args.lines) ? args.lines.length : 0;
    return {
      summaryFa: `ثبت سفارش فروش با ${lines} قلم کالا/خدمت`,
      summaryEn: pickAgentLocale(nonFaLocale, {
        fa: `ثبت سفارش فروش با ${lines} قلم کالا/خدمت`,
        en: `Create sales order with ${lines} line(s)`,
        de: `Verkaufsauftrag mit ${lines} Position(en) erstellen`,
        it: `Crea ordine di vendita con ${lines} riga/e`,
        es: `Crear pedido de venta con ${lines} línea(s)`,
      }),
      preview,
    };
  }
  if (spec.name === 'create_project_task') {
    const title = String(args.titleFa || args.titleEn || '—');
    const displayTitle = String(args.titleEn || title);
    return {
      summaryFa: `ایجاد وظیفه «${title}»`,
      summaryEn: pickAgentLocale(nonFaLocale, {
        fa: `ایجاد وظیفه «${title}»`,
        en: `Create task "${displayTitle}"`,
        de: `Aufgabe „${displayTitle}“ erstellen`,
        it: `Crea attività "${displayTitle}"`,
        es: `Crear tarea "${displayTitle}"`,
      }),
      preview,
    };
  }
  if (spec.name === 'update_task_status') {
    const status = String(args.status ?? '');
    return {
      summaryFa: `تغییر وضعیت وظیفه به «${status}»`,
      summaryEn: pickAgentLocale(nonFaLocale, {
        fa: `تغییر وضعیت وظیفه به «${status}»`,
        en: `Set task status to "${status}"`,
        de: `Aufgabenstatus auf „${status}“ setzen`,
        it: `Imposta stato attività su "${status}"`,
        es: `Cambiar estado de tarea a "${status}"`,
      }),
      preview,
    };
  }
  if (spec.name === 'convert_deal_to_quote') {
    return {
      summaryFa: 'تبدیل فرصت فروش به پیش‌فاکتور',
      summaryEn: pickAgentLocale(nonFaLocale, {
        fa: 'تبدیل فرصت فروش به پیش‌فاکتور',
        en: 'Convert deal to quote',
        de: 'Verkaufschance in Angebot umwandeln',
        it: 'Converti trattativa in preventivo',
        es: 'Convertir oportunidad en presupuesto',
      }),
      preview,
    };
  }
  if (spec.name === 'convert_deal_to_order') {
    return {
      summaryFa: 'تبدیل فرصت فروش به سفارش فروش',
      summaryEn: pickAgentLocale(nonFaLocale, {
        fa: 'تبدیل فرصت فروش به سفارش فروش',
        en: 'Convert deal to sales order',
        de: 'Verkaufschance in Auftrag umwandeln',
        it: 'Converti trattativa in ordine di vendita',
        es: 'Convertir oportunidad en pedido de venta',
      }),
      preview,
    };
  }
  if (spec.name === 'convert_quote_to_invoice') {
    return {
      summaryFa: 'تبدیل پیش‌فاکتور به فاکتور رسمی',
      summaryEn: pickAgentLocale(nonFaLocale, {
        fa: 'تبدیل پیش‌فاکتور به فاکتور رسمی',
        en: 'Convert quote to invoice',
        de: 'Angebot in Rechnung umwandeln',
        it: 'Converti preventivo in fattura',
        es: 'Convertir presupuesto en factura',
      }),
      preview,
    };
  }
  if (spec.name === 'create_reorder_po') {
    return {
      summaryFa: 'صدور پیش‌نویس سفارش خرید تأمین مجدد',
      summaryEn: pickAgentLocale(nonFaLocale, {
        fa: 'صدور پیش‌نویس سفارش خرید تأمین مجدد',
        en: 'Create draft reorder purchase order',
        de: 'Nachbestellung als Entwurf erstellen',
        it: 'Crea bozza ordine di riordino',
        es: 'Crear borrador de orden de reposición',
      }),
      preview,
    };
  }
  return {
    summaryFa: spec.labelFa,
    summaryEn: spec.labelEn,
    preview,
  };
}

export async function approvePendingAgentAction(params: {
  auth: AuthContext;
  actionId: string;
  ipAddress: string | null;
}): Promise<{
  action: AgentPendingActionItem;
  mutated: boolean;
}> {
  const [row] = await db
    .select()
    .from(aiPendingActions)
    .where(
      and(
        eq(aiPendingActions.id, params.actionId),
        eq(aiPendingActions.workspaceId, params.auth.workspaceId),
        eq(aiPendingActions.userId, params.auth.userId),
      ),
    )
    .limit(1);

  if (!row) {
    throw new Error('Pending AI action not found.');
  }
  if (row.status !== 'pending') {
    return {
      action: {
        id: row.id,
        toolName: row.toolName,
        labelFa: row.labelFa,
        labelEn: row.labelEn,
        summaryFa: row.summaryFa,
        summaryEn: row.summaryEn,
        preview: row.previewJson ?? row.argsJson,
        status: row.status as AgentPendingActionItem['status'],
        errorMessage: row.errorMessage ?? undefined,
        resultSummary: row.resultJson ? String(row.resultJson.summary ?? '') : undefined,
      },
      mutated: false,
    };
  }

  const exec = await executeWorkspaceAgentTool({
    auth: params.auth,
    toolName: row.toolName,
    args: row.argsJson,
    ipAddress: params.ipAddress,
  });

  const nextStatus = exec.ok ? 'executed' : 'failed';
  const errMsg = !exec.ok
    ? String((exec.payload as { error?: string })?.error ?? 'Action execution failed.')
    : null;

  await db
    .update(aiPendingActions)
    .set({
      status: nextStatus,
      resultJson: { summary: exec.summary ?? null, payload: exec.payload },
      errorMessage: errMsg,
      resolvedAt: new Date(),
    })
    .where(eq(aiPendingActions.id, row.id));

  return {
    action: {
      id: row.id,
      toolName: row.toolName,
      labelFa: row.labelFa,
      labelEn: row.labelEn,
      summaryFa: row.summaryFa,
      summaryEn: row.summaryEn,
      preview: row.previewJson ?? row.argsJson,
      status: nextStatus,
      errorMessage: errMsg ?? undefined,
      resultSummary: exec.summary,
    },
    mutated: Boolean(exec.ok && exec.mutated),
  };
}

export async function rejectPendingAgentAction(params: {
  auth: AuthContext;
  actionId: string;
}): Promise<AgentPendingActionItem> {
  const [row] = await db
    .select()
    .from(aiPendingActions)
    .where(
      and(
        eq(aiPendingActions.id, params.actionId),
        eq(aiPendingActions.workspaceId, params.auth.workspaceId),
        eq(aiPendingActions.userId, params.auth.userId),
      ),
    )
    .limit(1);

  if (!row) {
    throw new Error('Pending AI action not found.');
  }

  if (row.status === 'pending') {
    await db
      .update(aiPendingActions)
      .set({ status: 'rejected', resolvedAt: new Date() })
      .where(eq(aiPendingActions.id, row.id));
  }

  return {
    id: row.id,
    toolName: row.toolName,
    labelFa: row.labelFa,
    labelEn: row.labelEn,
    summaryFa: row.summaryFa,
    summaryEn: row.summaryEn,
    preview: row.previewJson ?? row.argsJson,
    status: row.status === 'pending' ? 'rejected' : (row.status as AgentPendingActionItem['status']),
  };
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

function mapAttachmentToGeminiBlock(
  att: AgentAttachmentInput,
): { type: 'image' | 'document' | 'audio'; mime_type: string; data: string } | null {
  const mime = att.mimeType.toLowerCase();
  if (mime.startsWith('image/')) {
    return { type: 'image', mime_type: att.mimeType, data: att.base64Data };
  }
  if (mime === 'application/pdf') {
    return { type: 'document', mime_type: att.mimeType, data: att.base64Data };
  }
  if (mime.startsWith('audio/')) {
    return { type: 'audio', mime_type: att.mimeType, data: att.base64Data };
  }
  return null;
}

export interface RunAgentChatParams {
  auth: AuthContext;
  messages: AgentChatMessage[];
  attachments?: AgentAttachmentInput[];
  threadId?: string;
  activeSection?: string;
  activeSubTab?: string;
  entityContext?: AgentEntityContext | null;
  confirmBeforeMutate?: boolean;
  ipAddress: string | null;
  onEvent?: (event: AgentStreamEvent) => void;
}

export async function runWorkspaceAgentChat(
  params: RunAgentChatParams,
): Promise<AgentChatResponse> {
  const ai = getAgentGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_NOT_CONFIGURED');
  }

  const emit = params.onEvent ?? (() => {});

  const [wsRows, enabledModules, fxSnapshot, memoryBlock] = await Promise.all([
    db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, params.auth.workspaceId))
      .limit(1),
    getEnabledModules(params.auth.workspaceId),
    getWorkspaceFxRates(params.auth.workspaceId),
    getWorkspaceMemoryPromptBlock(params.auth.workspaceId),
  ]);
  const ws = wsRows[0];
  const currency = ws?.currency ?? 'USD';
  const locale = ws?.locale ?? 'en';

  // Load focused entity snapshot if the user is viewing a specific record
  let entityContextBlock = '';
  if (params.entityContext?.entityType && params.entityContext?.entityId) {
    const snap = await loadEntitySnapshot(
      params.auth,
      params.entityContext.entityType,
      params.entityContext.entityId,
      currency,
      fxSnapshot.rates,
    );
    if (snap) {
      entityContextBlock = `Currently open record in UI (${params.entityContext.entityType} #${params.entityContext.entityId}):\n${JSON.stringify(snap).slice(0, 2600)}`;
    }
  }

  const permittedTools = ALL_AGENT_TOOLS.filter((tool) =>
    isAgentToolPermitted(tool, params.auth, enabledModules),
  );

  const geminiTools = permittedTools.map((tool) => ({
    type: 'function' as const,
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters,
  }));

  const confirmBeforeMutate = Boolean(params.confirmBeforeMutate);

  const systemInstruction = [
    `You are Brandyar AI, an AI-first autonomous business chief of staff & operator embedded inside Brandyar Business OS.`,
    `Active workspace: "${ws?.nameEn ?? 'Workspace'}" (${ws?.nameFa ?? ''}).`,
    `Active user: ${params.auth.fullName} (role: ${params.auth.role}).`,
    `Workspace currency: ${currency}. Workspace UI locale: ${locale}.`,
    params.activeSection
      ? `Current UI view: section="${params.activeSection}"${params.activeSubTab ? `, tab="${params.activeSubTab}"` : ''}.`
      : '',
    entityContextBlock,
    memoryBlock,
    `Rules:`,
    `1. Always reply in the SAME language the user writes or speaks in (Persian/Farsi, English, German, Italian, Spanish, etc.).`,
    `2. Always use the provided tools to read real live workspace data before answering questions about numbers, parties, deals, orders, inventory, invoices, checks, projects, HR, or contracts. Never invent records.`,
    `3. When creating or updating deals, quotes, orders, tasks, POs, or notes, look up exact IDs first (or use the currently open record context above).`,
    `4. When the user attaches an image/PDF (receipt, vendor invoice, business card) or voice note: accurately extract every relevant detail (vendor, date, amount, contact, line items, action items) and immediately prepare the appropriate tool call (e.g. create_expense, create_party, create_deal, add_party_note, create_project_task).`,
    confirmBeforeMutate
      ? `5. IMPORTANT: Human-in-the-Loop approval mode is ACTIVE. When you call a write/financial tool and receive { status: "awaiting_user_approval" }, do NOT retry it — clearly summarize the prepared draft and tell the user to click Approve on the action card below to execute it.`
      : `5. For financial safety, orders and expenses are created as drafts unless explicitly confirmed with permission. Never claim actions succeeded if they failed.`,
    `6. Format monetary values clearly in ${currency}. Keep responses crisp, structured, and executive-friendly.`,
    `7. If the user asks to open or jump to a page, call navigate_workspace.`,
  ]
    .filter(Boolean)
    .join('\n\n');

  // Ensure persistent server thread & save user message
  const latestUserMsg = params.messages[params.messages.length - 1];
  const attachmentMeta = (params.attachments ?? [])
    .map((a) => {
      const mime = a.mimeType.toLowerCase();
      const kind: 'image' | 'document' | 'audio' = mime.startsWith('image/')
        ? 'image'
        : mime.startsWith('audio/')
          ? 'audio'
          : 'document';
      return { name: a.name, mimeType: a.mimeType, kind };
    });

  let threadId: string | undefined;
  try {
    threadId = await ensureAgentThread(params.auth, {
      threadId: params.threadId,
      firstPromptText:
        latestUserMsg?.text ||
        (attachmentMeta.length > 0 ? attachmentMeta[0].name : 'New conversation'),
      entityContext: params.entityContext ?? null,
    });
    if (latestUserMsg) {
      await saveAgentMessage({
        threadId,
        workspaceId: params.auth.workspaceId,
        role: 'user',
        text: latestUserMsg.text,
        attachments: attachmentMeta,
      });
    }
  } catch (err) {
    console.error('[agent] thread persistence skipped:', err);
  }

  const toolTraces: AgentToolTrace[] = [];
  const pendingActions: AgentPendingActionItem[] = [];
  let mutated = false;
  let navigation: AgentNavigationTarget | undefined;

  const trimmedMessages = params.messages.slice(-20);
  const conversationSteps: Array<Record<string, unknown>> = trimmedMessages.map((msg, idx) => {
    const isLastUser = idx === trimmedMessages.length - 1 && msg.role === 'user';
    if (msg.role === 'user') {
      const blocks: Array<Record<string, unknown>> = [];
      if (isLastUser && params.attachments && params.attachments.length > 0) {
        for (const att of params.attachments.slice(0, 3)) {
          const mapped = mapAttachmentToGeminiBlock(att);
          if (mapped) blocks.push(mapped);
        }
      }
      blocks.push({ type: 'text', text: msg.text });
      return {
        type: 'user_input',
        content: blocks,
      };
    }
    return {
      type: 'model_output',
      content: [{ type: 'text', text: msg.text }],
    };
  });

  let finalReply = '';
  const useStreaming = Boolean(params.onEvent);

  emit({
    type: 'status',
    phase: 'thinking',
    labelFa: 'در حال تحلیل درخواست و بررسی فضای کاری...',
    labelEn: pickAgentLocale(locale === 'fa' ? 'en' : locale, {
      fa: 'در حال تحلیل درخواست و بررسی فضای کاری...',
      en: 'Analyzing request and workspace context...',
      de: 'Anfrage und Workspace-Kontext werden analysiert...',
      it: 'Analisi della richiesta e del workspace...',
      es: 'Analizando solicitud y contexto del espacio...',
    }),
  });

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    let steps: Array<Record<string, unknown>> = [];
    let roundText = '';

    if (useStreaming) {
      const stream = await ai.interactions.create({
        model: AGENT_MODEL,
        input: conversationSteps as unknown as Parameters<typeof ai.interactions.create>[0]['input'],
        system_instruction: systemInstruction,
        tools: geminiTools as unknown as Parameters<typeof ai.interactions.create>[0]['tools'],
        generation_config: { thinking_level: 'low' },
        stream: true,
        store: false,
      });

      let completedInteraction: { steps?: unknown[]; output_text?: string } | null = null;
      const stepMap = new Map<number, Record<string, unknown>>();
      const argBuffers = new Map<number, string>();
      const textBuffers = new Map<number, string>();

      for await (const event of stream) {
        const ev = event as unknown as {
          event_type?: string;
          index?: number;
          step?: Record<string, unknown>;
          delta?: {
            type?: string;
            text?: string;
            signature?: string;
            arguments?: string;
            content?: unknown;
          };
          error?: { message?: string };
          interaction?: { steps?: unknown[]; output_text?: string };
        };

        if (ev.event_type === 'error') {
          throw new Error(ev.error?.message || 'Gemini stream error.');
        }

        if (ev.event_type === 'step.start' && typeof ev.index === 'number' && ev.step) {
          stepMap.set(ev.index, { ...ev.step });
        } else if (ev.event_type === 'step.delta' && typeof ev.index === 'number' && ev.delta) {
          let entry = stepMap.get(ev.index);
          if (!entry) {
            entry = {};
            stepMap.set(ev.index, entry);
          }

          if (ev.delta.type === 'text' && typeof ev.delta.text === 'string' && ev.delta.text) {
            roundText += ev.delta.text;
            textBuffers.set(ev.index, (textBuffers.get(ev.index) ?? '') + ev.delta.text);
            emit({ type: 'text_delta', delta: ev.delta.text });
          } else if (ev.delta.type === 'thought_signature' && typeof ev.delta.signature === 'string') {
            entry.signature =
              (typeof entry.signature === 'string' ? entry.signature : '') + ev.delta.signature;
          } else if (ev.delta.type === 'thought_summary' && ev.delta.content !== undefined) {
            if (!Array.isArray(entry.summary)) entry.summary = [];
            (entry.summary as unknown[]).push(ev.delta.content);
          } else if (ev.delta.type === 'arguments_delta' && typeof ev.delta.arguments === 'string') {
            argBuffers.set(ev.index, (argBuffers.get(ev.index) ?? '') + ev.delta.arguments);
          }
        } else if (ev.event_type === 'interaction.completed' && ev.interaction) {
          completedInteraction = ev.interaction;
        }
      }

      if (completedInteraction?.steps && completedInteraction.steps.length > 0) {
        steps = completedInteraction.steps as Array<Record<string, unknown>>;
      } else {
        const sortedIndexes = Array.from(stepMap.keys()).sort((a, b) => a - b);
        steps = sortedIndexes.map((idx) => {
          const entry = { ...(stepMap.get(idx) ?? {}) };
          if (entry.type === 'function_call' && argBuffers.has(idx)) {
            const rawArgs = (argBuffers.get(idx) ?? '').trim();
            if (rawArgs) {
              try {
                entry.arguments = JSON.parse(rawArgs);
              } catch {
                // Keep whatever arguments object was already set
              }
            }
          } else if (entry.type === 'model_output' && textBuffers.has(idx)) {
            entry.content = [{ type: 'text', text: textBuffers.get(idx) ?? '' }];
          }
          return entry;
        });
      }

      if (!roundText && completedInteraction?.output_text) {
        roundText = completedInteraction.output_text;
      }
    } else {
      const interaction = await ai.interactions.create({
        model: AGENT_MODEL,
        input: conversationSteps as unknown as Parameters<typeof ai.interactions.create>[0]['input'],
        system_instruction: systemInstruction,
        tools: geminiTools as unknown as Parameters<typeof ai.interactions.create>[0]['tools'],
        generation_config: { thinking_level: 'low' },
        store: false,
      });
      steps = (interaction.steps ?? []) as unknown as Array<Record<string, unknown>>;
      roundText = (interaction.output_text ?? '').trim();
    }

    const functionCalls = steps.filter(
      (step): step is { type: 'function_call'; id: string; name: string; arguments?: unknown } =>
        step.type === 'function_call' && typeof step.name === 'string',
    );

    if (functionCalls.length === 0) {
      finalReply = roundText.trim();
      break;
    }

    // Append model's steps (preserving thought signatures & function_call steps)
    conversationSteps.push(...steps);

    const roundStagedItems: AgentPendingActionItem[] = [];

    for (const call of functionCalls) {
      const spec = ALL_AGENT_TOOLS.find((t) => t.name === call.name);
      emit({
        type: 'tool_start',
        id: call.id,
        name: call.name,
        labelFa: spec?.labelFa ?? call.name,
        labelEn: spec?.labelEn ?? call.name,
      });

      // Human-in-the-Loop Gate: queue sensitive mutating actions for 1-click user confirmation
      if (confirmBeforeMutate && spec?.requiresApproval && isAgentToolPermitted(spec, params.auth, enabledModules)) {
        const actionId = makeAiId('aiact');
        const previewInfo = buildPendingActionPreview(spec, call.arguments, currency, locale);
        const argsObj =
          call.arguments && typeof call.arguments === 'object'
            ? (call.arguments as Record<string, unknown>)
            : {};

        await db.insert(aiPendingActions).values({
          id: actionId,
          workspaceId: params.auth.workspaceId,
          userId: params.auth.userId,
          threadId: threadId ?? null,
          toolName: spec.name,
          labelFa: spec.labelFa,
          labelEn: spec.labelEn,
          summaryFa: previewInfo.summaryFa,
          summaryEn: previewInfo.summaryEn,
          argsJson: argsObj,
          previewJson: previewInfo.preview,
          status: 'pending',
        });

        const pendingItem: AgentPendingActionItem = {
          id: actionId,
          toolName: spec.name,
          labelFa: spec.labelFa,
          labelEn: spec.labelEn,
          summaryFa: previewInfo.summaryFa,
          summaryEn: previewInfo.summaryEn,
          preview: previewInfo.preview,
          status: 'pending',
        };
        pendingActions.push(pendingItem);
        roundStagedItems.push(pendingItem);
        emit({ type: 'pending_action', action: pendingItem });

        const trace: AgentToolTrace = {
          id: call.id,
          name: call.name,
          labelFa: spec.labelFa,
          labelEn: spec.labelEn,
          status: 'pending_approval',
          summary: pickAgentLocale(locale, {
            fa: 'در انتظار تأیید',
            en: 'Awaiting approval',
            de: 'Freigabe offen',
            it: 'In attesa',
            es: 'Pendiente',
          }),
        };
        toolTraces.push(trace);
        emit({ type: 'tool_result', trace });

        conversationSteps.push({
          type: 'function_result',
          call_id: call.id,
          name: call.name,
          result: JSON.stringify({
            status: 'awaiting_user_approval',
            actionId,
            summaryEn: previewInfo.summaryEn,
            summaryFa: previewInfo.summaryFa,
            instruction:
              'Action has been staged for user confirmation. Summarize the preview and invite the user to click Approve.',
          }),
        });
        continue;
      }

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

      const trace: AgentToolTrace = {
        id: call.id,
        name: call.name,
        labelFa: spec?.labelFa ?? call.name,
        labelEn: spec?.labelEn ?? call.name,
        status: execResult.ok ? 'ok' : 'error',
        mutated: execResult.mutated,
        summary: execResult.summary,
      };
      toolTraces.push(trace);
      emit({ type: 'tool_result', trace });

      conversationSteps.push({
        type: 'function_result',
        call_id: call.id,
        name: call.name,
        result: JSON.stringify(execResult.payload),
      });
    }

    if (roundStagedItems.length > 0 && roundStagedItems.length === functionCalls.length) {
      const summaryLines = roundStagedItems
        .map((item) => `• ${locale === 'fa' ? item.summaryFa : item.summaryEn}`)
        .join('\n');
      const promptText = pickAgentLocale(locale, {
        fa: `پیش‌نمایش عملیات زیر آماده شد. برای ثبت نهایی روی «تأیید و اجرا» کلیک کنید:\n${summaryLines}`,
        en: `Action preview is ready. Click Approve & Run to execute:\n${summaryLines}`,
        de: `Aktionsvorschau bereit. Klicken Sie auf „Freigeben & ausführen“:\n${summaryLines}`,
        it: `Anteprima pronta. Fai clic su «Approva ed esegui» per confermare:\n${summaryLines}`,
        es: `Vista previa lista. Haz clic en «Aprobar y ejecutar» para confirmar:\n${summaryLines}`,
      });
      const trimmedIntro = roundText.trim();
      finalReply = trimmedIntro ? `${trimmedIntro}\n\n${promptText}` : promptText;
      if (useStreaming) {
        emit({
          type: 'text_delta',
          delta: trimmedIntro ? `\n\n${promptText}` : promptText,
        });
      }
      break;
    }

    if (round === MAX_TOOL_ROUNDS - 1) {
      const closing = await ai.interactions.create({
        model: AGENT_MODEL,
        input: conversationSteps as unknown as Parameters<typeof ai.interactions.create>[0]['input'],
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
      });
      finalReply = (closing.output_text ?? '').trim();
      if (finalReply && useStreaming) {
        emit({ type: 'text_delta', delta: finalReply });
      }
    }
  }

  const fallbackFromActions =
    pendingActions.length > 0
      ? pickAgentLocale(locale, {
          fa: 'پیش‌نمایش اقدام آماده شد. لطفاً برای اجرا روی دکمه «تأیید و اجرا» کلیک کنید.',
          en: 'Action preview is ready. Click Approve & Run to execute.',
          de: 'Aktionsvorschau bereit. Klicken Sie zum Ausführen auf „Freigeben & ausführen“.',
          it: 'Anteprima pronta. Fai clic su «Approva ed esegui» per eseguire.',
          es: 'Vista previa lista. Haz clic en «Aprobar y ejecutar» para ejecutar.',
        })
      : toolTraces.length > 0
        ? pickAgentLocale(locale, {
            fa: 'عملیات درخواستی با موفقیت انجام شد.',
            en: 'Your requested action has been completed.',
            de: 'Die angeforderte Aktion wurde erfolgreich ausgeführt.',
            it: 'L’operazione richiesta è stata completata.',
            es: 'La acción solicitada se completó correctamente.',
          })
        : pickAgentLocale(locale, {
            fa: 'درخواست بررسی شد اما متنی برای نمایش تولید نشد.',
            en: 'Request processed, but no text summary was returned.',
            de: 'Anfrage verarbeitet, aber keine Textzusammenfassung erhalten.',
            it: 'Richiesta elaborata, ma nessun riepilogo testuale generato.',
            es: 'Solicitud procesada, pero no se generó un resumen de texto.',
          });

  const resolvedReply = finalReply || fallbackFromActions;

  let assistantMessageId: string | undefined;
  if (threadId) {
    try {
      assistantMessageId = await saveAgentMessage({
        threadId,
        workspaceId: params.auth.workspaceId,
        role: 'assistant',
        text: resolvedReply,
        toolTraces,
        pendingActions,
        navigation: navigation ? (navigation as unknown as Record<string, unknown>) : null,
        mutated,
        model: AGENT_MODEL,
      });
      if (pendingActions.length > 0 && assistantMessageId) {
        await db
          .update(aiPendingActions)
          .set({ messageId: assistantMessageId })
          .where(
            inArray(
              aiPendingActions.id,
              pendingActions.map((a) => a.id),
            ),
          );
      }
    } catch (err) {
      console.error('[agent] assistant message save skipped:', err);
    }
  }

  const response: AgentChatResponse = {
    threadId,
    messageId: assistantMessageId,
    reply: resolvedReply,
    toolTraces,
    pendingActions: pendingActions.length > 0 ? pendingActions : undefined,
    mutated,
    navigation,
    model: AGENT_MODEL,
  };

  emit({ type: 'done', response });
  return response;
}
