import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  crmDeals,
  financeExpenses,
  financeQuotes,
  invoices,
  journalEntries,
  parties,
  projects,
  workspaceModules,
  workspaces,
  workspaceTasks,
} from '../db/schema.ts';
import { getCountryProfile } from '../lib/countries.ts';
import { searchWorkspaceGlobal } from './accountAndSearchService.ts';
import type { McpApiKeyContext } from './apiKeyService.ts';
import { recordAuditLog } from './platformService.ts';
import { createOrderRecord, createPartyRecord } from './workspaceService.ts';
import type { ModuleId, PermissionKey } from '../types/os.ts';

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

interface McpToolDefinition {
  name: string;
  description: string;
  requiredPermission?: PermissionKey;
  anyReadPermission?: boolean;
  requiredModule?: ModuleId;
  inputSchema: Record<string, unknown>;
}

interface McpResourceDefinition {
  uri: string;
  name: string;
  description: string;
  mimeType: string;
  requiredPermission?: PermissionKey;
  requiredModule?: ModuleId;
}

const MCP_PROTOCOL_VERSION = '2025-03-26';

const ALL_MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'crm_list_deals',
    description:
      'List CRM pipeline deals in the active workspace, optionally filtered by deal stage.',
    requiredPermission: 'crm:read',
    requiredModule: 'crm',
    inputSchema: {
      type: 'object',
      properties: {
        stage: {
          type: 'string',
          enum: [
            'qualification',
            'discovery',
            'proposal',
            'negotiation',
            'won',
            'lost',
          ],
          description: 'Optional pipeline stage filter',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 50,
          default: 20,
          description: 'Maximum number of deals to return (1-50)',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'crm_create_party',
    description:
      'Create a new CRM lead, customer, vendor, or partner record in the workspace.',
    requiredPermission: 'crm:write',
    requiredModule: 'crm',
    inputSchema: {
      type: 'object',
      required: ['nameEn'],
      properties: {
        nameFa: { type: 'string', description: 'Persian/display name' },
        nameEn: { type: 'string', description: 'English/display name' },
        contactFa: { type: 'string' },
        contactEn: { type: 'string' },
        email: { type: 'string' },
        phone: { type: 'string' },
        cityFa: { type: 'string' },
        cityEn: { type: 'string' },
        roles: {
          type: 'array',
          items: {
            type: 'string',
            enum: ['lead', 'customer', 'vendor', 'partner'],
          },
        },
        source: {
          type: 'string',
          enum: ['direct', 'inbound', 'referral', 'campaign', 'partner'],
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'sales_create_order',
    description:
      'Create a hybrid sales order for a workspace party. Confirming immediately requires both sales:confirm scope and sensitive-action approval on the API key.',
    requiredPermission: 'sales:write',
    requiredModule: 'sales',
    inputSchema: {
      type: 'object',
      required: ['partyId', 'lines'],
      properties: {
        partyId: { type: 'string', description: 'Target CRM party ID' },
        lines: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            required: ['itemId', 'quantity'],
            properties: {
              itemId: { type: 'string' },
              quantity: { type: 'integer', minimum: 1, maximum: 10000 },
            },
            additionalProperties: false,
          },
        },
        confirmImmediately: {
          type: 'boolean',
          default: false,
          description:
            'If true, reserves inventory, scaffolds service tasks, and posts an invoice (requires sales:confirm & key sensitive approval).',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'projects_list_tasks',
    description:
      'List delivery tasks across workspace projects, optionally filtered by projectId or task status.',
    requiredPermission: 'projects:read',
    requiredModule: 'projects',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Optional project ID' },
        status: {
          type: 'string',
          enum: ['todo', 'in_progress', 'done'],
        },
        limit: { type: 'integer', minimum: 1, maximum: 50, default: 25 },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'finance_summary',
    description:
      'Summarize workspace invoices, receivables, quotes, approved expenses, and recent ledger activity.',
    requiredPermission: 'finance:read',
    requiredModule: 'finance',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'workspace_search',
    description:
      'Search records across enabled modules permitted by this API key scopes.',
    anyReadPermission: true,
    inputSchema: {
      type: 'object',
      required: ['query'],
      properties: {
        query: {
          type: 'string',
          minLength: 1,
          maxLength: 100,
          description: 'Search query string',
        },
      },
      additionalProperties: false,
    },
  },
];

const ALL_MCP_RESOURCES: McpResourceDefinition[] = [
  {
    uri: 'brandyar://workspace/overview',
    name: 'Workspace Overview',
    description:
      'Workspace metadata, active module configuration, and granted API key capabilities.',
    mimeType: 'application/json',
  },
  {
    uri: 'brandyar://crm/pipeline',
    name: 'CRM Pipeline Snapshot',
    description: 'Open and closed deals across CRM pipeline stages.',
    mimeType: 'application/json',
    requiredPermission: 'crm:read',
    requiredModule: 'crm',
  },
  {
    uri: 'brandyar://finance/ledger',
    name: 'Finance Ledger & Receivables',
    description: 'Recent invoices, receivables balance, and journal entries.',
    mimeType: 'application/json',
    requiredPermission: 'finance:read',
    requiredModule: 'finance',
  },
];

const listDealsInputSchema = z.object({
  stage: z
    .enum(['qualification', 'discovery', 'proposal', 'negotiation', 'won', 'lost'])
    .optional(),
  limit: z.number().int().min(1).max(50).default(20),
});

const createPartyInputSchema = z.object({
  nameFa: z.string().trim().min(1).max(160).optional(),
  nameEn: z.string().trim().min(1).max(160),
  contactFa: z.string().trim().max(120).optional(),
  contactEn: z.string().trim().max(120).optional(),
  email: z.string().trim().email().default('contact@company.com'),
  phone: z.string().trim().max(40).default('—'),
  cityFa: z.string().trim().max(80).optional(),
  cityEn: z.string().trim().max(80).optional(),
  roles: z
    .array(z.enum(['lead', 'customer', 'vendor', 'partner']))
    .min(1)
    .default(['lead']),
  source: z
    .enum(['direct', 'inbound', 'referral', 'campaign', 'partner'])
    .default('direct'),
});

const createOrderInputSchema = z.object({
  partyId: z.string().trim().min(1).max(80),
  lines: z
    .array(
      z.object({
        itemId: z.string().trim().min(1).max(80),
        quantity: z.number().int().min(1).max(10000),
      }),
    )
    .min(1),
  confirmImmediately: z.boolean().default(false),
});

const listTasksInputSchema = z.object({
  projectId: z.string().trim().min(1).max(80).optional(),
  status: z.enum(['todo', 'in_progress', 'done']).optional(),
  limit: z.number().int().min(1).max(50).default(25),
});

const searchInputSchema = z.object({
  query: z.string().trim().min(1).max(100),
});

function fromCents(cents: number): number {
  return Number((cents / 100).toFixed(2));
}

async function getEnabledModuleSet(workspaceId: string): Promise<Set<ModuleId>> {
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

function isToolPermitted(
  tool: McpToolDefinition,
  ctx: McpApiKeyContext,
  enabledModules: Set<ModuleId>,
): { ok: true } | { ok: false; reason: string } {
  if (tool.requiredModule && !enabledModules.has(tool.requiredModule)) {
    return {
      ok: false,
      reason: `Module "${tool.requiredModule}" is disabled in this workspace.`,
    };
  }
  if (tool.requiredPermission && !ctx.scopes.includes(tool.requiredPermission)) {
    return {
      ok: false,
      reason: `API key lacks required scope "${tool.requiredPermission}".`,
    };
  }
  if (tool.anyReadPermission) {
    const hasRead = ctx.scopes.some((s) => s.endsWith(':read'));
    if (!hasRead) {
      return {
        ok: false,
        reason: 'API key requires at least one *:read scope to run workspace search.',
      };
    }
  }
  return { ok: true };
}

function isResourcePermitted(
  resource: McpResourceDefinition,
  ctx: McpApiKeyContext,
  enabledModules: Set<ModuleId>,
): { ok: true } | { ok: false; reason: string } {
  if (resource.requiredModule && !enabledModules.has(resource.requiredModule)) {
    return {
      ok: false,
      reason: `Module "${resource.requiredModule}" is disabled in this workspace.`,
    };
  }
  if (
    resource.requiredPermission &&
    !ctx.scopes.includes(resource.requiredPermission)
  ) {
    return {
      ok: false,
      reason: `API key lacks required scope "${resource.requiredPermission}".`,
    };
  }
  return { ok: true };
}

async function recordMcpAudit(
  ctx: McpApiKeyContext,
  input: {
    action: string;
    entityType: string;
    entityId: string;
    afterJson?: Record<string, unknown> | null;
  },
) {
  await recordAuditLog({
    organizationId: ctx.organizationId,
    workspaceId: ctx.workspaceId,
    actorUserId: null,
    actorType: 'MCP_AGENT',
    apiKeyId: ctx.keyId,
    actorEmail: `apiKey:${ctx.keyPrefix}`,
    actorName: ctx.keyName,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    afterJson: input.afterJson ?? null,
    ipAddress: ctx.ipAddress,
  });
}

async function executeMcpTool(
  ctx: McpApiKeyContext,
  toolName: string,
  rawArgs: unknown,
  enabledModules: Set<ModuleId>,
): Promise<{ content: Array<{ type: 'text'; text: string }>; isError?: boolean }> {
  const toolDef = ALL_MCP_TOOLS.find((t) => t.name === toolName);
  if (!toolDef) {
    return {
      isError: true,
      content: [{ type: 'text', text: `Unknown tool: ${toolName}` }],
    };
  }

  const gate = isToolPermitted(toolDef, ctx, enabledModules);
  if (!gate.ok) {
    await recordMcpAudit(ctx, {
      action: `mcp.tool.${toolName}.denied`,
      entityType: 'mcp_tool',
      entityId: toolName,
      afterJson: { reason: gate.reason },
    });
    return {
      isError: true,
      content: [{ type: 'text', text: gate.reason }],
    };
  }

  const args = rawArgs && typeof rawArgs === 'object' ? rawArgs : {};

  if (toolName === 'crm_list_deals') {
    const parsed = listDealsInputSchema.safeParse(args);
    if (!parsed.success) {
      return {
        isError: true,
        content: [{ type: 'text', text: 'Invalid arguments for crm_list_deals.' }],
      };
    }

    const conditions = [eq(crmDeals.workspaceId, ctx.workspaceId)];
    if (parsed.data.stage) {
      conditions.push(eq(crmDeals.stage, parsed.data.stage));
    }

    const [dealRows, partyRows] = await Promise.all([
      db
        .select()
        .from(crmDeals)
        .where(and(...conditions))
        .orderBy(desc(crmDeals.updatedAt))
        .limit(parsed.data.limit),
      db
        .select({
          id: parties.id,
          code: parties.code,
          nameFa: parties.nameFa,
          nameEn: parties.nameEn,
        })
        .from(parties)
        .where(eq(parties.workspaceId, ctx.workspaceId)),
    ]);

    const partyMap = new Map(partyRows.map((p) => [p.id, p]));
    const items = dealRows.map((d) => {
      const p = partyMap.get(d.partyId);
      return {
        id: d.id,
        code: d.code,
        title: { fa: d.titleFa, en: d.titleEn },
        stage: d.stage,
        valueUsd: fromCents(d.valueCents),
        probability: d.probability,
        expectedCloseAt: d.expectedCloseAt.toISOString(),
        party: p
          ? { id: p.id, code: p.code, name: { fa: p.nameFa, en: p.nameEn } }
          : { id: d.partyId },
        linkedOrderId: d.linkedOrderId ?? undefined,
        linkedProjectId: d.linkedProjectId ?? undefined,
        linkedContractId: d.linkedContractId ?? undefined,
      };
    });

    await recordMcpAudit(ctx, {
      action: 'mcp.tool.crm_list_deals',
      entityType: 'crm_deal',
      entityId: ctx.workspaceId,
      afterJson: { stage: parsed.data.stage ?? null, count: items.length },
    });

    return {
      content: [{ type: 'text', text: JSON.stringify({ count: items.length, deals: items }, null, 2) }],
    };
  }

  if (toolName === 'crm_create_party') {
    const parsed = createPartyInputSchema.safeParse(args);
    if (!parsed.success) {
      return {
        isError: true,
        content: [{ type: 'text', text: 'Invalid arguments for crm_create_party.' }],
      };
    }

    const d = parsed.data;
    const [wsRow] = await db
      .select({ countryCode: workspaces.countryCode })
      .from(workspaces)
      .where(eq(workspaces.id, ctx.workspaceId))
      .limit(1);
    const cp = getCountryProfile(wsRow?.countryCode);
    const resolvedCityEn = d.cityEn?.trim() || cp.defaultCityEn;
    const resolvedCityFa = d.cityFa?.trim() || d.cityEn?.trim() || cp.defaultCityFa;

    const beforeState = await createPartyRecord(
      ctx.workspaceId,
      `MCP · ${ctx.keyName}`,
      {
        nameFa: d.nameFa || d.nameEn,
        nameEn: d.nameEn,
        contactFa: d.contactFa || d.contactEn || '—',
        contactEn: d.contactEn || d.contactFa || '—',
        email: d.email,
        phone: d.phone,
        cityFa: resolvedCityFa,
        cityEn: resolvedCityEn,
        roles: d.roles,
        source: d.source,
      },
    );

    const created = beforeState.parties[0];
    await recordMcpAudit(ctx, {
      action: 'mcp.tool.crm_create_party',
      entityType: 'party',
      entityId: created?.id ?? ctx.workspaceId,
      afterJson: {
        code: created?.code,
        nameEn: d.nameEn,
        roles: d.roles,
      },
    });

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({ createdParty: created ?? null }, null, 2),
        },
      ],
    };
  }

  if (toolName === 'sales_create_order') {
    const parsed = createOrderInputSchema.safeParse(args);
    if (!parsed.success) {
      return {
        isError: true,
        content: [{ type: 'text', text: 'Invalid arguments for sales_create_order.' }],
      };
    }

    if (parsed.data.confirmImmediately) {
      if (!ctx.scopes.includes('sales:confirm')) {
        const msg =
          'Guardrail blocked: confirming an order immediately requires the "sales:confirm" scope.';
        await recordMcpAudit(ctx, {
          action: 'mcp.guardrail.blocked',
          entityType: 'sales_order',
          entityId: parsed.data.partyId,
          afterJson: { tool: toolName, reason: msg },
        });
        return { isError: true, content: [{ type: 'text', text: msg }] };
      }
      if (!ctx.allowSensitiveActions) {
        const msg =
          'Human-approval guardrail active: immediate order confirmation is disabled on this API key. Create a draft order (confirmImmediately: false) or enable sensitive actions in Settings.';
        await recordMcpAudit(ctx, {
          action: 'mcp.guardrail.blocked',
          entityType: 'sales_order',
          entityId: parsed.data.partyId,
          afterJson: { tool: toolName, reason: msg },
        });
        return { isError: true, content: [{ type: 'text', text: msg }] };
      }
    }

    const result = await createOrderRecord(
      ctx.workspaceId,
      `MCP · ${ctx.keyName}`,
      parsed.data,
    );
    const createdOrder = result.state.orders[0];

    await recordMcpAudit(ctx, {
      action: 'mcp.tool.sales_create_order',
      entityType: 'sales_order',
      entityId: createdOrder?.id ?? ctx.workspaceId,
      afterJson: {
        number: createdOrder?.number,
        status: createdOrder?.status,
        totalUsd: createdOrder?.totalUsd,
        confirmImmediately: parsed.data.confirmImmediately,
      },
    });

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              order: createdOrder ?? null,
              cascade: result.cascade ?? null,
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  if (toolName === 'projects_list_tasks') {
    const parsed = listTasksInputSchema.safeParse(args);
    if (!parsed.success) {
      return {
        isError: true,
        content: [{ type: 'text', text: 'Invalid arguments for projects_list_tasks.' }],
      };
    }

    const conditions = [
      eq(workspaceTasks.workspaceId, ctx.workspaceId),
      eq(workspaceTasks.entityType, 'project'),
    ];
    if (parsed.data.projectId) {
      conditions.push(eq(workspaceTasks.entityId, parsed.data.projectId));
    }
    if (parsed.data.status) {
      conditions.push(eq(workspaceTasks.status, parsed.data.status));
    }

    const [taskRows, prjRows] = await Promise.all([
      db
        .select()
        .from(workspaceTasks)
        .where(and(...conditions))
        .limit(parsed.data.limit),
      db
        .select({
          id: projects.id,
          code: projects.code,
          titleFa: projects.titleFa,
          titleEn: projects.titleEn,
        })
        .from(projects)
        .where(eq(projects.workspaceId, ctx.workspaceId)),
    ]);

    const prjMap = new Map(prjRows.map((p) => [p.id, p]));
    const tasks = taskRows.map((tk) => {
      const prj = tk.entityId ? prjMap.get(tk.entityId) : undefined;
      return {
        id: tk.id,
        projectId: tk.entityId,
        projectCode: prj?.code ?? null,
        title: { fa: tk.title, en: tk.title },
        assignee: { fa: tk.assigneeName ?? '', en: tk.assigneeName ?? '' },
        status: tk.status,
        priority: tk.priority,
        estimatedMinutes: tk.estimatedMinutes,
        dueDate: (tk.dueAt ?? tk.createdAt).toISOString(),
      };
    });

    await recordMcpAudit(ctx, {
      action: 'mcp.tool.projects_list_tasks',
      entityType: 'project_task',
      entityId: parsed.data.projectId ?? ctx.workspaceId,
      afterJson: { count: tasks.length, status: parsed.data.status ?? null },
    });

    return {
      content: [
        { type: 'text', text: JSON.stringify({ count: tasks.length, tasks }, null, 2) },
      ],
    };
  }

  if (toolName === 'finance_summary') {
    const [invRows, quoteRows, expRows] = await Promise.all([
      db
        .select()
        .from(invoices)
        .where(eq(invoices.workspaceId, ctx.workspaceId))
        .orderBy(desc(invoices.issuedAt)),
      db
        .select()
        .from(financeQuotes)
        .where(eq(financeQuotes.workspaceId, ctx.workspaceId)),
      db
        .select()
        .from(financeExpenses)
        .where(eq(financeExpenses.workspaceId, ctx.workspaceId)),
    ]);

    const totalInvoicedUsd = fromCents(
      invRows.reduce((s, r) => s + Math.max(0, r.totalCents - (r.creditedCents ?? 0)), 0),
    );
    const totalCollectedUsd = fromCents(
      invRows.reduce(
        (s, r) => s + (r.status === 'paid' && r.paidCents === 0 ? r.totalCents : r.paidCents),
        0,
      ),
    );
    const openReceivablesUsd = Number(
      Math.max(0, totalInvoicedUsd - totalCollectedUsd).toFixed(2),
    );
    const approvedExpensesUsd = fromCents(
      expRows
        .filter((e) => e.status === 'approved')
        .reduce((s, r) => s + r.amountCents, 0),
    );

    const summary = {
      currency: ctx.currency,
      invoices: {
        count: invRows.length,
        unpaidOrPartialCount: invRows.filter(
          (i) => i.status === 'unpaid' || i.status === 'partial',
        ).length,
        totalInvoicedUsd,
        totalCollectedUsd,
        openReceivablesUsd,
        recent: invRows.slice(0, 10).map((i) => ({
          id: i.id,
          number: i.number,
          status: i.status,
          totalUsd: fromCents(i.totalCents),
          creditedUsd: fromCents(i.creditedCents ?? 0),
          paidUsd: fromCents(
            i.status === 'paid' && i.paidCents === 0 ? i.totalCents : i.paidCents,
          ),
          issuedAt: i.issuedAt.toISOString(),
        })),
      },
      quotes: {
        count: quoteRows.length,
        openTotalUsd: fromCents(
          quoteRows
            .filter((q) => q.status === 'draft' || q.status === 'sent' || q.status === 'accepted')
            .reduce((s, q) => s + q.totalCents, 0),
        ),
      },
      expenses: {
        approvedCount: expRows.filter((e) => e.status === 'approved').length,
        approvedTotalUsd: approvedExpensesUsd,
      },
    };

    await recordMcpAudit(ctx, {
      action: 'mcp.tool.finance_summary',
      entityType: 'finance',
      entityId: ctx.workspaceId,
      afterJson: {
        invoiceCount: invRows.length,
        openReceivablesUsd,
      },
    });

    return {
      content: [{ type: 'text', text: JSON.stringify(summary, null, 2) }],
    };
  }

  if (toolName === 'workspace_search') {
    const parsed = searchInputSchema.safeParse(args);
    if (!parsed.success) {
      return {
        isError: true,
        content: [{ type: 'text', text: 'Invalid query for workspace_search.' }],
      };
    }

    const results = await searchWorkspaceGlobal(
      { workspaceId: ctx.workspaceId, role: 'viewer' },
      parsed.data.query,
      ctx.scopes,
    );

    await recordMcpAudit(ctx, {
      action: 'mcp.tool.workspace_search',
      entityType: 'workspace',
      entityId: ctx.workspaceId,
      afterJson: { query: parsed.data.query, count: results.length },
    });

    return {
      content: [
        { type: 'text', text: JSON.stringify({ count: results.length, results }, null, 2) },
      ],
    };
  }

  return {
    isError: true,
    content: [{ type: 'text', text: `Unhandled tool: ${toolName}` }],
  };
}

async function readMcpResource(
  ctx: McpApiKeyContext,
  uri: string,
  enabledModules: Set<ModuleId>,
): Promise<
  | {
      ok: true;
      contents: Array<{ uri: string; mimeType: string; text: string }>;
    }
  | { ok: false; code: number; message: string }
> {
  const def = ALL_MCP_RESOURCES.find((r) => r.uri === uri);
  if (!def) {
    return { ok: false, code: -32602, message: `Unknown resource URI: ${uri}` };
  }

  const gate = isResourcePermitted(def, ctx, enabledModules);
  if (!gate.ok) {
    return { ok: false, code: -32003, message: gate.reason };
  }

  let payload: unknown;

  if (uri === 'brandyar://workspace/overview') {
    payload = {
      workspaceId: ctx.workspaceId,
      name: { fa: ctx.workspaceNameFa, en: ctx.workspaceNameEn },
      currency: ctx.currency,
      locale: ctx.locale,
      enabledModules: Array.from(enabledModules),
      apiKey: {
        name: ctx.keyName,
        prefix: ctx.keyPrefix,
        scopes: ctx.scopes,
        allowSensitiveActions: ctx.allowSensitiveActions,
      },
    };
  } else if (uri === 'brandyar://crm/pipeline') {
    const deals = await db
      .select()
      .from(crmDeals)
      .where(eq(crmDeals.workspaceId, ctx.workspaceId))
      .orderBy(desc(crmDeals.updatedAt))
      .limit(50);

    payload = {
      workspaceId: ctx.workspaceId,
      count: deals.length,
      deals: deals.map((d) => ({
        id: d.id,
        code: d.code,
        title: { fa: d.titleFa, en: d.titleEn },
        stage: d.stage,
        valueUsd: fromCents(d.valueCents),
        probability: d.probability,
        expectedCloseAt: d.expectedCloseAt.toISOString(),
      })),
    };
  } else {
    const [invRows, entryRows] = await Promise.all([
      db
        .select()
        .from(invoices)
        .where(eq(invoices.workspaceId, ctx.workspaceId))
        .orderBy(desc(invoices.issuedAt))
        .limit(25),
      db
        .select()
        .from(journalEntries)
        .where(eq(journalEntries.workspaceId, ctx.workspaceId))
        .orderBy(desc(journalEntries.createdAt))
        .limit(20),
    ]);

    payload = {
      workspaceId: ctx.workspaceId,
      currency: ctx.currency,
      recentInvoices: invRows.map((i) => ({
        id: i.id,
        number: i.number,
        status: i.status,
        totalUsd: fromCents(i.totalCents),
        creditedUsd: fromCents(i.creditedCents ?? 0),
        paidUsd: fromCents(
          i.status === 'paid' && i.paidCents === 0 ? i.totalCents : i.paidCents,
        ),
        issuedAt: i.issuedAt.toISOString(),
      })),
      recentJournalEntries: entryRows.map((j) => ({
        id: j.id,
        reference: j.reference,
        description: { fa: j.descriptionFa, en: j.descriptionEn },
        createdAt: j.createdAt.toISOString(),
      })),
    };
  }

  await recordMcpAudit(ctx, {
    action: 'mcp.resource.read',
    entityType: 'mcp_resource',
    entityId: uri,
  });

  return {
    ok: true,
    contents: [
      {
        uri: def.uri,
        mimeType: def.mimeType,
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

export async function handleMcpJsonRpc(
  ctx: McpApiKeyContext,
  rpc: JsonRpcRequest,
): Promise<JsonRpcResponse | null> {
  const id = rpc.id ?? null;
  const isNotification = rpc.id === undefined;

  if (rpc.method === 'notifications/initialized' || rpc.method.startsWith('notifications/')) {
    return null;
  }

  if (rpc.method === 'ping') {
    return { jsonrpc: '2.0', id, result: {} };
  }

  if (rpc.method === 'initialize') {
    const clientProtocol =
      typeof rpc.params?.protocolVersion === 'string' &&
      rpc.params.protocolVersion.trim()
        ? rpc.params.protocolVersion.trim()
        : MCP_PROTOCOL_VERSION;

    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion:
          clientProtocol === '2024-11-05' || clientProtocol === '2025-03-26'
            ? clientProtocol
            : MCP_PROTOCOL_VERSION,
        capabilities: {
          tools: { listChanged: false },
          resources: { subscribe: false, listChanged: false },
        },
        serverInfo: {
          name: 'brandyar-mcp',
          version: '1.0.0',
        },
        instructions: `Connected to Brandyar workspace "${ctx.workspaceNameEn}" (${ctx.workspaceId}) with key "${ctx.keyName}". All tools & resources enforce RBAC scopes and active workspace modules.`,
      },
    };
  }

  const enabledModules = await getEnabledModuleSet(ctx.workspaceId);

  if (rpc.method === 'tools/list') {
    const visibleTools = ALL_MCP_TOOLS.filter(
      (tool) => isToolPermitted(tool, ctx, enabledModules).ok,
    ).map(({ name, description, inputSchema }) => ({
      name,
      description,
      inputSchema,
    }));

    return {
      jsonrpc: '2.0',
      id,
      result: { tools: visibleTools },
    };
  }

  if (rpc.method === 'tools/call') {
    const toolName =
      typeof rpc.params?.name === 'string' ? rpc.params.name : '';
    if (!toolName) {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32602, message: 'Missing required parameter: name.' },
      };
    }
    try {
      const result = await executeMcpTool(
        ctx,
        toolName,
        rpc.params?.arguments,
        enabledModules,
      );
      if (isNotification) return null;
      return { jsonrpc: '2.0', id, result };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'MCP tool execution failed.';
      return {
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{ type: 'text', text: message }],
        },
      };
    }
  }

  if (rpc.method === 'resources/list') {
    const visibleResources = ALL_MCP_RESOURCES.filter(
      (r) => isResourcePermitted(r, ctx, enabledModules).ok,
    ).map(({ uri, name, description, mimeType }) => ({
      uri,
      name,
      description,
      mimeType,
    }));

    return {
      jsonrpc: '2.0',
      id,
      result: { resources: visibleResources },
    };
  }

  if (rpc.method === 'resources/read') {
    const uri = typeof rpc.params?.uri === 'string' ? rpc.params.uri : '';
    if (!uri) {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32602, message: 'Missing required parameter: uri.' },
      };
    }
    const readRes = await readMcpResource(ctx, uri, enabledModules);
    if (!readRes.ok) {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: readRes.code, message: readRes.message },
      };
    }
    return {
      jsonrpc: '2.0',
      id,
      result: { contents: readRes.contents },
    };
  }

  if (isNotification) return null;

  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${rpc.method}` },
  };
}
