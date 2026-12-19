import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  crmDeals,
  financeQuotes,
  invoices,
  memberships,
  parties,
  salesOrders,
  users,
} from '../db/schema.ts';
import type { DataVisibilityScope, PermissionKey, WorkspaceRole } from '../types/os.ts';
import type { AuthContext } from './auth.ts';

export function normalizeDataScope(raw: unknown): DataVisibilityScope {
  if (raw === 'own') return 'own';
  if (raw === 'department') return 'department';
  return 'all';
}

export function getAllowedOwnerUserIds(
  auth?: Pick<AuthContext, 'userId' | 'dataScope'> & {
    departmentUserIds?: string[];
  },
): string[] | null {
  if (!auth || auth.dataScope === 'all') return null;
  if (auth.dataScope === 'department') {
    const ids = new Set<string>([auth.userId, ...(auth.departmentUserIds ?? [])]);
    return Array.from(ids);
  }
  return [auth.userId];
}

export function isUserIdInScope(
  auth: Pick<AuthContext, 'userId' | 'dataScope'> & {
    departmentUserIds?: string[];
  },
  targetUserId?: string | null,
): boolean {
  const allowed = getAllowedOwnerUserIds(auth);
  if (allowed === null) return true;
  if (!targetUserId) return false;
  return allowed.includes(targetUserId);
}

export function canManageRecordOwners(auth: {
  role: WorkspaceRole;
  permissions?: PermissionKey[];
  dataScope?: DataVisibilityScope;
  isDepartmentManager?: boolean;
}): boolean {
  if (auth.dataScope === 'own') return false;
  if (auth.dataScope === 'department') {
    return true;
  }
  if (auth.role === 'owner' || auth.role === 'admin' || auth.role === 'manager') {
    return true;
  }
  const perms = auth.permissions ?? [];
  return perms.includes('members:manage') || perms.includes('settings:manage');
}

export async function resolveAssignedOwner(
  workspaceId: string,
  auth: Pick<
    AuthContext,
    'userId' | 'fullName' | 'role' | 'permissions' | 'dataScope'
  > & {
    departmentUserIds?: string[];
    isDepartmentManager?: boolean;
  },
  requestedOwnerUserId?: string | null,
): Promise<{ ownerUserId: string | null; ownerName: string }> {
  // Own-scoped users can never assign or reassign records to another teammate.
  if (auth.dataScope === 'own' || !canManageRecordOwners(auth)) {
    return { ownerUserId: auth.userId, ownerName: auth.fullName };
  }

  if (requestedOwnerUserId === null) {
    if (auth.dataScope === 'department') {
      return { ownerUserId: auth.userId, ownerName: auth.fullName };
    }
    return { ownerUserId: null, ownerName: auth.fullName };
  }

  const trimmed = requestedOwnerUserId?.trim();
  if (!trimmed || trimmed === auth.userId) {
    return { ownerUserId: auth.userId, ownerName: auth.fullName };
  }

  if (auth.dataScope === 'department' && !isUserIdInScope(auth, trimmed)) {
    throw new Error(
      'Access denied: you can only assign records to members of your own department.',
    );
  }

  const [member] = await db
    .select({
      userId: users.id,
      fullName: users.fullName,
    })
    .from(memberships)
    .innerJoin(users, eq(memberships.userId, users.id))
    .where(
      and(
        eq(memberships.workspaceId, workspaceId),
        eq(memberships.userId, trimmed),
        eq(memberships.status, 'active'),
        eq(users.status, 'active'),
      ),
    )
    .limit(1);

  if (!member) {
    throw new Error('Selected record owner is not an active member of this workspace.');
  }

  return { ownerUserId: member.userId, ownerName: member.fullName };
}

export async function getOwnedPartyIds(
  workspaceId: string,
  userIdOrIds: string | string[],
): Promise<string[]> {
  const ids = Array.isArray(userIdOrIds) ? userIdOrIds : [userIdOrIds];
  if (ids.length === 0) return [];
  const rows = await db
    .select({ id: parties.id })
    .from(parties)
    .where(
      and(
        eq(parties.workspaceId, workspaceId),
        ids.length === 1
          ? eq(parties.ownerUserId, ids[0])
          : inArray(parties.ownerUserId, ids),
      ),
    );
  return rows.map((r) => r.id);
}

export async function assertPartyAccess(
  workspaceId: string,
  auth: Pick<AuthContext, 'userId' | 'dataScope'> & {
    departmentUserIds?: string[];
  },
  partyId: string,
): Promise<void> {
  const allowed = getAllowedOwnerUserIds(auth);
  if (allowed === null) return;
  const [party] = await db
    .select({ id: parties.id, ownerUserId: parties.ownerUserId })
    .from(parties)
    .where(and(eq(parties.workspaceId, workspaceId), eq(parties.id, partyId)))
    .limit(1);
  if (!party || !party.ownerUserId || !allowed.includes(party.ownerUserId)) {
    throw new Error('Access denied: this customer belongs to another team member.');
  }
}

export async function assertDealAccess(
  workspaceId: string,
  auth: Pick<AuthContext, 'userId' | 'dataScope'> & {
    departmentUserIds?: string[];
  },
  dealId: string,
): Promise<void> {
  const allowed = getAllowedOwnerUserIds(auth);
  if (allowed === null) return;
  const [deal] = await db
    .select({
      id: crmDeals.id,
      ownerUserId: crmDeals.ownerUserId,
      partyId: crmDeals.partyId,
    })
    .from(crmDeals)
    .where(and(eq(crmDeals.workspaceId, workspaceId), eq(crmDeals.id, dealId)))
    .limit(1);
  if (!deal) {
    throw new Error('Deal not found.');
  }
  if (deal.ownerUserId && allowed.includes(deal.ownerUserId)) return;
  await assertPartyAccess(workspaceId, auth, deal.partyId);
}

export async function assertOrderAccess(
  workspaceId: string,
  auth: Pick<AuthContext, 'userId' | 'dataScope'> & {
    departmentUserIds?: string[];
  },
  orderId: string,
): Promise<void> {
  const allowed = getAllowedOwnerUserIds(auth);
  if (allowed === null) return;
  const [order] = await db
    .select({
      id: salesOrders.id,
      ownerUserId: salesOrders.ownerUserId,
      partyId: salesOrders.partyId,
    })
    .from(salesOrders)
    .where(
      and(eq(salesOrders.workspaceId, workspaceId), eq(salesOrders.id, orderId)),
    )
    .limit(1);
  if (!order) {
    throw new Error('Order not found.');
  }
  if (order.ownerUserId && allowed.includes(order.ownerUserId)) return;
  await assertPartyAccess(workspaceId, auth, order.partyId);
}

export async function assertQuoteAccess(
  workspaceId: string,
  auth: Pick<AuthContext, 'userId' | 'dataScope'> & {
    departmentUserIds?: string[];
  },
  quoteId: string,
): Promise<void> {
  const allowed = getAllowedOwnerUserIds(auth);
  if (allowed === null) return;
  const [quote] = await db
    .select({
      id: financeQuotes.id,
      ownerUserId: financeQuotes.ownerUserId,
      partyId: financeQuotes.partyId,
    })
    .from(financeQuotes)
    .where(
      and(eq(financeQuotes.workspaceId, workspaceId), eq(financeQuotes.id, quoteId)),
    )
    .limit(1);
  if (!quote) {
    throw new Error('Quote not found.');
  }
  if (quote.ownerUserId && allowed.includes(quote.ownerUserId)) return;
  await assertPartyAccess(workspaceId, auth, quote.partyId);
}

export async function assertInvoiceAccess(
  workspaceId: string,
  auth: Pick<AuthContext, 'userId' | 'dataScope'> & {
    departmentUserIds?: string[];
  },
  invoiceId: string,
): Promise<void> {
  const allowed = getAllowedOwnerUserIds(auth);
  if (allowed === null) return;
  const [inv] = await db
    .select({
      id: invoices.id,
      ownerUserId: invoices.ownerUserId,
      partyId: invoices.partyId,
    })
    .from(invoices)
    .where(and(eq(invoices.workspaceId, workspaceId), eq(invoices.id, invoiceId)))
    .limit(1);
  if (!inv) {
    throw new Error('Invoice not found.');
  }
  if (inv.ownerUserId && allowed.includes(inv.ownerUserId)) return;
  await assertPartyAccess(workspaceId, auth, inv.partyId);
}
