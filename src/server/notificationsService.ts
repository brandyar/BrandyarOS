import crypto from 'node:crypto';
import { and, count, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  memberships,
  notificationPreferences,
  notifications,
} from '../db/schema.ts';
import type {
  NavSection,
  NotificationCategory,
  NotificationPreferences,
  WorkspaceNotification,
} from '../types/os.ts';
import type { AuthContext } from './auth.ts';

const DEFAULT_PREFERENCES: NotificationPreferences = {
  inAppCrm: true,
  inAppSales: true,
  inAppProjects: true,
  inAppFinance: true,
  inAppFiles: true,
  inAppSystem: true,
  emailDigestEnabled: false,
};

function isCategoryEnabled(
  prefs: NotificationPreferences,
  category: NotificationCategory,
): boolean {
  switch (category) {
    case 'crm':
      return prefs.inAppCrm;
    case 'sales':
      return prefs.inAppSales;
    case 'projects':
      return prefs.inAppProjects;
    case 'finance':
      return prefs.inAppFinance;
    case 'files':
      return prefs.inAppFiles;
    case 'system':
      return prefs.inAppSystem;
  }
}

export interface NotifyWorkspaceInput {
  workspaceId: string;
  actorUserId?: string;
  actorName: string;
  category: NotificationCategory;
  titleFa: string;
  titleEn: string;
  bodyFa: string;
  bodyEn: string;
  linkSection?: NavSection;
  linkEntityId?: string;
}

export async function notifyWorkspaceMembers(
  input: NotifyWorkspaceInput,
): Promise<void> {
  const activeMembers = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(
      and(
        eq(memberships.workspaceId, input.workspaceId),
        eq(memberships.status, 'active'),
      ),
    );

  if (activeMembers.length === 0) return;

  // In multi-member workspaces notify teammates; in single-user workspaces include actor so alerts remain visible.
  let recipientIds = activeMembers.map((m) => m.userId);
  if (input.actorUserId && recipientIds.length > 1) {
    recipientIds = recipientIds.filter((id) => id !== input.actorUserId);
  }
  if (recipientIds.length === 0) return;

  const prefRows = await db
    .select()
    .from(notificationPreferences)
    .where(
      and(
        eq(notificationPreferences.workspaceId, input.workspaceId),
        inArray(notificationPreferences.userId, recipientIds),
      ),
    );

  const prefMap = new Map<string, NotificationPreferences>();
  for (const row of prefRows) {
    prefMap.set(row.userId, {
      inAppCrm: row.inAppCrm,
      inAppSales: row.inAppSales,
      inAppProjects: row.inAppProjects,
      inAppFinance: row.inAppFinance,
      inAppFiles: row.inAppFiles,
      inAppSystem: row.inAppSystem,
      emailDigestEnabled: row.emailDigestEnabled,
      updatedAt: row.updatedAt.toISOString(),
    });
  }

  const now = new Date();
  const rowsToInsert = recipientIds
    .filter((uid) => {
      const prefs = prefMap.get(uid) ?? DEFAULT_PREFERENCES;
      return isCategoryEnabled(prefs, input.category);
    })
    .map((uid) => ({
      id: `ntf_${crypto.randomBytes(6).toString('hex')}`,
      workspaceId: input.workspaceId,
      recipientUserId: uid,
      category: input.category,
      titleFa: input.titleFa,
      titleEn: input.titleEn,
      bodyFa: input.bodyFa,
      bodyEn: input.bodyEn,
      linkSection: input.linkSection ?? null,
      linkEntityId: input.linkEntityId ?? null,
      actorName: input.actorName,
      isRead: false,
      readAt: null,
      createdAt: now,
    }));

  if (rowsToInsert.length > 0) {
    await db.insert(notifications).values(rowsToInsert);
  }
}

export async function getUnreadNotificationCount(
  auth: AuthContext,
): Promise<number> {
  const [{ total }] = await db
    .select({ total: count() })
    .from(notifications)
    .where(
      and(
        eq(notifications.workspaceId, auth.workspaceId),
        eq(notifications.recipientUserId, auth.userId),
        eq(notifications.isRead, false),
      ),
    );
  return Number(total);
}

export async function listNotifications(
  auth: AuthContext,
  options: { page?: number; pageSize?: number; unreadOnly?: boolean } = {},
): Promise<{
  items: WorkspaceNotification[];
  unreadCount: number;
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}> {
  const page = Math.max(1, Math.floor(options.page || 1));
  const pageSize = Math.min(50, Math.max(1, Math.floor(options.pageSize || 15)));

  const baseCond = and(
    eq(notifications.workspaceId, auth.workspaceId),
    eq(notifications.recipientUserId, auth.userId),
  );
  const whereClause = options.unreadOnly
    ? and(baseCond, eq(notifications.isRead, false))
    : baseCond;

  const [[{ total }], unreadCount] = await Promise.all([
    db.select({ total: count() }).from(notifications).where(whereClause),
    getUnreadNotificationCount(auth),
  ]);

  const totalNum = Number(total);
  const totalPages = Math.max(1, Math.ceil(totalNum / pageSize));
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * pageSize;

  const rows = await db
    .select()
    .from(notifications)
    .where(whereClause)
    .orderBy(desc(notifications.createdAt))
    .limit(pageSize)
    .offset(offset);

  const items: WorkspaceNotification[] = rows.map((r) => ({
    id: r.id,
    category: r.category as NotificationCategory,
    title: { fa: r.titleFa, en: r.titleEn },
    body: { fa: r.bodyFa, en: r.bodyEn },
    linkSection: (r.linkSection as NavSection | null) ?? undefined,
    linkEntityId: r.linkEntityId ?? undefined,
    actorName: r.actorName,
    isRead: r.isRead,
    readAt: r.readAt ? r.readAt.toISOString() : undefined,
    createdAt: r.createdAt.toISOString(),
  }));

  return {
    items,
    unreadCount,
    page: safePage,
    pageSize,
    total: totalNum,
    totalPages,
  };
}

export async function markNotificationRead(
  auth: AuthContext,
  notificationId: string,
): Promise<{ unreadCount: number }> {
  await db
    .update(notifications)
    .set({ isRead: true, readAt: new Date() })
    .where(
      and(
        eq(notifications.id, notificationId),
        eq(notifications.workspaceId, auth.workspaceId),
        eq(notifications.recipientUserId, auth.userId),
      ),
    );
  const unreadCount = await getUnreadNotificationCount(auth);
  return { unreadCount };
}

export async function markAllNotificationsRead(
  auth: AuthContext,
): Promise<{ unreadCount: number }> {
  await db
    .update(notifications)
    .set({ isRead: true, readAt: new Date() })
    .where(
      and(
        eq(notifications.workspaceId, auth.workspaceId),
        eq(notifications.recipientUserId, auth.userId),
        eq(notifications.isRead, false),
      ),
    );
  return { unreadCount: 0 };
}

export async function getNotificationPreferences(
  auth: AuthContext,
): Promise<NotificationPreferences> {
  const [row] = await db
    .select()
    .from(notificationPreferences)
    .where(
      and(
        eq(notificationPreferences.workspaceId, auth.workspaceId),
        eq(notificationPreferences.userId, auth.userId),
      ),
    )
    .limit(1);

  if (!row) {
    return { ...DEFAULT_PREFERENCES };
  }
  return {
    inAppCrm: row.inAppCrm,
    inAppSales: row.inAppSales,
    inAppProjects: row.inAppProjects,
    inAppFinance: row.inAppFinance,
    inAppFiles: row.inAppFiles,
    inAppSystem: row.inAppSystem,
    emailDigestEnabled: row.emailDigestEnabled,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function updateNotificationPreferences(
  auth: AuthContext,
  patch: Partial<NotificationPreferences>,
): Promise<NotificationPreferences> {
  const current = await getNotificationPreferences(auth);
  const next: NotificationPreferences = {
    inAppCrm: patch.inAppCrm ?? current.inAppCrm,
    inAppSales: patch.inAppSales ?? current.inAppSales,
    inAppProjects: patch.inAppProjects ?? current.inAppProjects,
    inAppFinance: patch.inAppFinance ?? current.inAppFinance,
    inAppFiles: patch.inAppFiles ?? current.inAppFiles,
    inAppSystem: patch.inAppSystem ?? current.inAppSystem,
    emailDigestEnabled: patch.emailDigestEnabled ?? current.emailDigestEnabled,
  };

  const now = new Date();
  const [existing] = await db
    .select({ id: notificationPreferences.id })
    .from(notificationPreferences)
    .where(
      and(
        eq(notificationPreferences.workspaceId, auth.workspaceId),
        eq(notificationPreferences.userId, auth.userId),
      ),
    )
    .limit(1);

  if (existing) {
    await db
      .update(notificationPreferences)
      .set({ ...next, updatedAt: now })
      .where(eq(notificationPreferences.id, existing.id));
  } else {
    await db.insert(notificationPreferences).values({
      id: `npr_${crypto.randomBytes(6).toString('hex')}`,
      workspaceId: auth.workspaceId,
      userId: auth.userId,
      ...next,
      updatedAt: now,
    });
  }

  return { ...next, updatedAt: now.toISOString() };
}
