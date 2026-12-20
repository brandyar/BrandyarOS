import crypto from 'node:crypto';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  activities,
  fileFolders,
  fileVersions,
  invoices,
  parties,
  projects,
  salesOrders,
  workspaceFiles,
} from '../db/schema.ts';
import type {
  BilingualText,
  FileFolder,
  LinkedEntityType,
  StorageDriverKind,
  WorkspaceFile,
} from '../types/os.ts';
import type { AuthContext } from './auth.ts';
import {
  assertInvoiceAccess,
  assertOrderAccess,
  assertPartyAccess,
  isUserIdInScope,
} from './dataScope.ts';
import { notifyWorkspaceMembers } from './notificationsService.ts';
import { recordAuditLog } from './platformService.ts';
import { getStorageDriver } from './storageDriver.ts';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

const BLOCKED_MIME_TYPES = new Set([
  'text/html',
  'application/xhtml+xml',
  'image/svg+xml',
  'application/javascript',
  'text/javascript',
  'application/x-javascript',
  'application/x-msdownload',
  'application/x-dosexec',
  'application/x-sh',
  'application/x-csh',
  'application/x-executable',
]);

const BLOCKED_EXTENSIONS = new Set([
  '.html',
  '.htm',
  '.svg',
  '.js',
  '.mjs',
  '.cjs',
  '.exe',
  '.bat',
  '.cmd',
  '.sh',
  '.ps1',
  '.msi',
  '.dll',
  '.php',
]);

const INLINE_PREVIEW_SAFE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/csv',
  'text/markdown',
  'application/json',
]);

function sanitizeDisplayFileName(raw: string): string {
  const cleaned = raw
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/[\\/]/g, '_')
    .replace(/\.\.+/g, '.')
    .trim();
  const base = cleaned.slice(0, 180) || 'document.bin';
  return base;
}

function validateFilePayload(
  rawName: string,
  rawMime: string,
  base64Content: string,
): { safeName: string; safeMime: string; buffer: Buffer } {
  const safeName = sanitizeDisplayFileName(rawName);
  const lowerName = safeName.toLowerCase();
  for (const ext of BLOCKED_EXTENSIONS) {
    if (lowerName.endsWith(ext)) {
      throw new Error('This file type is blocked for security reasons.');
    }
  }

  const normalizedMime = (rawMime || 'application/octet-stream')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (BLOCKED_MIME_TYPES.has(normalizedMime)) {
    throw new Error('This file type is blocked for security reasons.');
  }

  const stripped = base64Content.includes(',')
    ? base64Content.slice(base64Content.indexOf(',') + 1)
    : base64Content;
  const buffer = Buffer.from(stripped, 'base64');
  if (buffer.length === 0) {
    throw new Error('Uploaded file cannot be empty.');
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('File exceeds the 10 MB maximum upload size.');
  }

  return {
    safeName,
    safeMime: normalizedMime || 'application/octet-stream',
    buffer,
  };
}

async function verifyLinkedEntity(
  workspaceId: string,
  auth: AuthContext,
  entityType?: LinkedEntityType | null,
  entityId?: string | null,
): Promise<{
  linkedEntityType: LinkedEntityType | null;
  linkedEntityId: string | null;
  label?: BilingualText;
}> {
  if (!entityType || !entityId) {
    return { linkedEntityType: null, linkedEntityId: null };
  }

  switch (entityType) {
    case 'party': {
      await assertPartyAccess(workspaceId, auth, entityId);
      const [row] = await db
        .select({ id: parties.id, nameFa: parties.nameFa, nameEn: parties.nameEn })
        .from(parties)
        .where(and(eq(parties.id, entityId), eq(parties.workspaceId, workspaceId)))
        .limit(1);
      if (!row) throw new Error('Linked customer or party was not found.');
      return {
        linkedEntityType: 'party',
        linkedEntityId: row.id,
        label: { fa: row.nameFa, en: row.nameEn },
      };
    }
    case 'project': {
      const [row] = await db
        .select({
          id: projects.id,
          partyId: projects.partyId,
          code: projects.code,
          titleFa: projects.titleFa,
          titleEn: projects.titleEn,
        })
        .from(projects)
        .where(and(eq(projects.id, entityId), eq(projects.workspaceId, workspaceId)))
        .limit(1);
      if (!row) throw new Error('Linked project was not found.');
      if (row.partyId) await assertPartyAccess(workspaceId, auth, row.partyId);
      return {
        linkedEntityType: 'project',
        linkedEntityId: row.id,
        label: { fa: `${row.code} · ${row.titleFa}`, en: `${row.code} · ${row.titleEn}` },
      };
    }
    case 'order': {
      await assertOrderAccess(workspaceId, auth, entityId);
      const [row] = await db
        .select({ id: salesOrders.id, number: salesOrders.number })
        .from(salesOrders)
        .where(
          and(eq(salesOrders.id, entityId), eq(salesOrders.workspaceId, workspaceId)),
        )
        .limit(1);
      if (!row) throw new Error('Linked sales order was not found.');
      return {
        linkedEntityType: 'order',
        linkedEntityId: row.id,
        label: { fa: row.number, en: row.number },
      };
    }
    case 'invoice': {
      await assertInvoiceAccess(workspaceId, auth, entityId);
      const [row] = await db
        .select({ id: invoices.id, number: invoices.number })
        .from(invoices)
        .where(and(eq(invoices.id, entityId), eq(invoices.workspaceId, workspaceId)))
        .limit(1);
      if (!row) throw new Error('Linked invoice was not found.');
      return {
        linkedEntityType: 'invoice',
        linkedEntityId: row.id,
        label: { fa: row.number, en: row.number },
      };
    }
  }
}

async function assertFileAccess(
  auth: AuthContext,
  file: {
    linkedEntityType: string | null;
    linkedEntityId: string | null;
    uploadedByUserId: string | null;
  },
  mode: 'read' | 'write',
): Promise<void> {
  if (auth.dataScope === 'all') return;

  if (file.linkedEntityType && file.linkedEntityId) {
    await verifyLinkedEntity(
      auth.workspaceId,
      auth,
      file.linkedEntityType as LinkedEntityType,
      file.linkedEntityId,
    );
    return;
  }

  if (mode === 'write') {
    const canManageUnlinked =
      auth.role === 'owner' ||
      auth.role === 'admin' ||
      auth.role === 'manager' ||
      Boolean(auth.isDepartmentManager) ||
      isUserIdInScope(auth, file.uploadedByUserId);
    if (!canManageUnlinked) {
      throw new Error('Access denied: you do not have permission to modify this file.');
    }
  }
}

export async function listWorkspaceFolders(
  workspaceId: string,
): Promise<FileFolder[]> {
  const [folders, counts] = await Promise.all([
    db
      .select()
      .from(fileFolders)
      .where(eq(fileFolders.workspaceId, workspaceId))
      .orderBy(asc(fileFolders.name)),
    db
      .select({
        folderId: workspaceFiles.folderId,
        cnt: sql<number>`count(*)::int`,
      })
      .from(workspaceFiles)
      .where(eq(workspaceFiles.workspaceId, workspaceId))
      .groupBy(workspaceFiles.folderId),
  ]);

  const countMap = new Map<string, number>();
  for (const c of counts) {
    if (c.folderId) countMap.set(c.folderId, Number(c.cnt));
  }

  return folders.map((f) => ({
    id: f.id,
    parentId: f.parentId ?? undefined,
    name: f.name,
    createdByName: f.createdByName,
    fileCount: countMap.get(f.id) ?? 0,
    createdAt: f.createdAt.toISOString(),
  }));
}

export async function createFolderRecord(
  auth: AuthContext,
  input: { name: string; parentId?: string | null },
  ipAddress?: string | null,
): Promise<FileFolder[]> {
  const cleanName = input.name.trim().slice(0, 100);
  if (!cleanName) throw new Error('Folder name is required.');

  let validParentId: string | null = null;
  if (input.parentId) {
    const [parent] = await db
      .select({ id: fileFolders.id })
      .from(fileFolders)
      .where(
        and(
          eq(fileFolders.id, input.parentId),
          eq(fileFolders.workspaceId, auth.workspaceId),
        ),
      )
      .limit(1);
    if (!parent) throw new Error('Parent folder was not found.');
    validParentId = parent.id;
  }

  const folderId = `fld_${crypto.randomBytes(6).toString('hex')}`;
  await db.insert(fileFolders).values({
    id: folderId,
    workspaceId: auth.workspaceId,
    parentId: validParentId,
    name: cleanName,
    createdByUserId: auth.userId,
    createdByName: auth.fullName,
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'files.folder.created',
    entityType: 'folder',
    entityId: folderId,
    afterJson: { name: cleanName, parentId: validParentId },
    ipAddress,
  });

  return listWorkspaceFolders(auth.workspaceId);
}

export async function renameFolderRecord(
  auth: AuthContext,
  folderId: string,
  name: string,
  ipAddress?: string | null,
): Promise<FileFolder[]> {
  const cleanName = name.trim().slice(0, 100);
  if (!cleanName) throw new Error('Folder name is required.');

  const [existing] = await db
    .select()
    .from(fileFolders)
    .where(
      and(
        eq(fileFolders.id, folderId),
        eq(fileFolders.workspaceId, auth.workspaceId),
      ),
    )
    .limit(1);
  if (!existing) throw new Error('Folder not found.');

  await db
    .update(fileFolders)
    .set({ name: cleanName })
    .where(eq(fileFolders.id, folderId));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'files.folder.renamed',
    entityType: 'folder',
    entityId: folderId,
    beforeJson: { name: existing.name },
    afterJson: { name: cleanName },
    ipAddress,
  });

  return listWorkspaceFolders(auth.workspaceId);
}

export async function deleteFolderRecord(
  auth: AuthContext,
  folderId: string,
  ipAddress?: string | null,
): Promise<FileFolder[]> {
  const [existing] = await db
    .select()
    .from(fileFolders)
    .where(
      and(
        eq(fileFolders.id, folderId),
        eq(fileFolders.workspaceId, auth.workspaceId),
      ),
    )
    .limit(1);
  if (!existing) throw new Error('Folder not found.');

  // Reparent child folders to parent of deleted folder so nothing is orphaned
  await db
    .update(fileFolders)
    .set({ parentId: existing.parentId ?? null })
    .where(
      and(
        eq(fileFolders.workspaceId, auth.workspaceId),
        eq(fileFolders.parentId, folderId),
      ),
    );

  // Files inside the folder have folder_id set to null via FK ON DELETE SET NULL
  await db
    .delete(fileFolders)
    .where(
      and(
        eq(fileFolders.id, folderId),
        eq(fileFolders.workspaceId, auth.workspaceId),
      ),
    );

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'files.folder.deleted',
    entityType: 'folder',
    entityId: folderId,
    beforeJson: { name: existing.name },
    ipAddress,
  });

  return listWorkspaceFolders(auth.workspaceId);
}

export async function uploadWorkspaceFile(
  auth: AuthContext,
  input: {
    name: string;
    mimeType: string;
    base64Content: string;
    folderId?: string | null;
    linkedEntityType?: LinkedEntityType | null;
    linkedEntityId?: string | null;
    changeNote?: string;
  },
  ipAddress?: string | null,
): Promise<WorkspaceFile> {
  const { safeName, safeMime, buffer } = validateFilePayload(
    input.name,
    input.mimeType,
    input.base64Content,
  );

  let validFolderId: string | null = null;
  if (input.folderId) {
    const [folder] = await db
      .select({ id: fileFolders.id })
      .from(fileFolders)
      .where(
        and(
          eq(fileFolders.id, input.folderId),
          eq(fileFolders.workspaceId, auth.workspaceId),
        ),
      )
      .limit(1);
    if (!folder) throw new Error('Target folder was not found.');
    validFolderId = folder.id;
  }

  const linked = await verifyLinkedEntity(
    auth.workspaceId,
    auth,
    input.linkedEntityType,
    input.linkedEntityId,
  );

  const driver = getStorageDriver();
  const storageKey = await driver.saveOrganized({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    category: 'documents',
    extension: 'bin',
    buffer,
  });

  const fileId = `fil_${crypto.randomBytes(6).toString('hex')}`;
  const versionId = `fvr_${crypto.randomBytes(6).toString('hex')}`;
  const now = new Date();
  const changeNote = input.changeNote?.trim().slice(0, 300) || null;

  await db.insert(workspaceFiles).values({
    id: fileId,
    workspaceId: auth.workspaceId,
    folderId: validFolderId,
    name: safeName,
    mimeType: safeMime,
    sizeBytes: buffer.length,
    currentVersion: 1,
    storageDriver: driver.kind,
    storageKey,
    linkedEntityType: linked.linkedEntityType,
    linkedEntityId: linked.linkedEntityId,
    uploadedByUserId: auth.userId,
    uploadedByName: auth.fullName,
    createdAt: now,
    updatedAt: now,
  });

  await db.insert(fileVersions).values({
    id: versionId,
    workspaceId: auth.workspaceId,
    fileId,
    versionNumber: 1,
    sizeBytes: buffer.length,
    mimeType: safeMime,
    storageDriver: driver.kind,
    storageKey,
    changeNote,
    uploadedByUserId: auth.userId,
    uploadedByName: auth.fullName,
    createdAt: now,
  });

  await db.insert(activities).values({
    id: `act_${crypto.randomBytes(6).toString('hex')}`,
    workspaceId: auth.workspaceId,
    entityType: 'file',
    entityId: fileId,
    actorType: 'USER',
    actorNameFa: auth.fullName,
    actorNameEn: auth.fullName,
    eventName: 'files.uploaded',
    summaryFa: `فایل «${safeName}» (نسخه ۱) بارگذاری شد`,
    summaryEn: `Uploaded file "${safeName}" (v1)`,
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'files.uploaded',
    entityType: 'file',
    entityId: fileId,
    afterJson: {
      name: safeName,
      sizeBytes: buffer.length,
      mimeType: safeMime,
      linkedEntityType: linked.linkedEntityType,
      linkedEntityId: linked.linkedEntityId,
    },
    ipAddress,
  });

  await notifyWorkspaceMembers({
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorName: auth.fullName,
    category: 'files',
    titleFa: 'سند جدید بارگذاری شد',
    titleEn: 'New document uploaded',
    bodyFa: `${auth.fullName} فایل «${safeName}» را بارگذاری کرد.`,
    bodyEn: `${auth.fullName} uploaded "${safeName}".`,
    linkSection: 'files',
    linkEntityId: fileId,
  }).catch(() => undefined);

  return {
    id: fileId,
    folderId: validFolderId ?? undefined,
    name: safeName,
    mimeType: safeMime,
    sizeBytes: buffer.length,
    currentVersion: 1,
    storageDriver: driver.kind as StorageDriverKind,
    linkedEntityType: linked.linkedEntityType ?? undefined,
    linkedEntityId: linked.linkedEntityId ?? undefined,
    linkedEntityLabel: linked.label,
    uploadedByName: auth.fullName,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    versions: [
      {
        id: versionId,
        fileId,
        versionNumber: 1,
        sizeBytes: buffer.length,
        mimeType: safeMime,
        changeNote: changeNote ?? undefined,
        uploadedByName: auth.fullName,
        createdAt: now.toISOString(),
      },
    ],
  };
}

export async function uploadFileNewVersion(
  auth: AuthContext,
  fileId: string,
  input: {
    name?: string;
    mimeType: string;
    base64Content: string;
    changeNote?: string;
  },
  ipAddress?: string | null,
): Promise<WorkspaceFile> {
  const [existing] = await db
    .select()
    .from(workspaceFiles)
    .where(
      and(
        eq(workspaceFiles.id, fileId),
        eq(workspaceFiles.workspaceId, auth.workspaceId),
      ),
    )
    .limit(1);
  if (!existing) throw new Error('File not found.');
  await assertFileAccess(auth, existing, 'write');

  const { safeName, safeMime, buffer } = validateFilePayload(
    input.name?.trim() || existing.name,
    input.mimeType,
    input.base64Content,
  );

  const driver = getStorageDriver();
  const storageKey = await driver.saveOrganized({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    category: 'documents',
    extension: 'bin',
    buffer,
  });
  const nextVersion = existing.currentVersion + 1;
  const versionId = `fvr_${crypto.randomBytes(6).toString('hex')}`;
  const now = new Date();
  const changeNote = input.changeNote?.trim().slice(0, 300) || null;

  await db.insert(fileVersions).values({
    id: versionId,
    workspaceId: auth.workspaceId,
    fileId: existing.id,
    versionNumber: nextVersion,
    sizeBytes: buffer.length,
    mimeType: safeMime,
    storageDriver: driver.kind,
    storageKey,
    changeNote,
    uploadedByUserId: auth.userId,
    uploadedByName: auth.fullName,
    createdAt: now,
  });

  await db
    .update(workspaceFiles)
    .set({
      name: safeName,
      mimeType: safeMime,
      sizeBytes: buffer.length,
      currentVersion: nextVersion,
      storageDriver: driver.kind,
      storageKey,
      updatedAt: now,
    })
    .where(eq(workspaceFiles.id, existing.id));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'files.version.uploaded',
    entityType: 'file',
    entityId: existing.id,
    afterJson: { versionNumber: nextVersion, sizeBytes: buffer.length, changeNote },
    ipAddress,
  });

  await notifyWorkspaceMembers({
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorName: auth.fullName,
    category: 'files',
    titleFa: `نسخه ${nextVersion} سند ثبت شد`,
    titleEn: `Document updated to v${nextVersion}`,
    bodyFa: `${auth.fullName} نسخه ${nextVersion} فایل «${safeName}» را بارگذاری کرد.`,
    bodyEn: `${auth.fullName} uploaded v${nextVersion} of "${safeName}".`,
    linkSection: 'files',
    linkEntityId: existing.id,
  }).catch(() => undefined);

  const allVersions = await db
    .select()
    .from(fileVersions)
    .where(
      and(
        eq(fileVersions.workspaceId, auth.workspaceId),
        eq(fileVersions.fileId, existing.id),
      ),
    )
    .orderBy(desc(fileVersions.versionNumber));

  return {
    id: existing.id,
    folderId: existing.folderId ?? undefined,
    name: safeName,
    mimeType: safeMime,
    sizeBytes: buffer.length,
    currentVersion: nextVersion,
    storageDriver: driver.kind as StorageDriverKind,
    linkedEntityType: (existing.linkedEntityType as LinkedEntityType | null) ?? undefined,
    linkedEntityId: existing.linkedEntityId ?? undefined,
    uploadedByName: existing.uploadedByName,
    createdAt: existing.createdAt.toISOString(),
    updatedAt: now.toISOString(),
    versions: allVersions.map((v) => ({
      id: v.id,
      fileId: v.fileId,
      versionNumber: v.versionNumber,
      sizeBytes: v.sizeBytes,
      mimeType: v.mimeType,
      changeNote: v.changeNote ?? undefined,
      uploadedByName: v.uploadedByName,
      createdAt: v.createdAt.toISOString(),
    })),
  };
}

export async function updateFileMetadata(
  auth: AuthContext,
  fileId: string,
  patch: {
    name?: string;
    folderId?: string | null;
    linkedEntityType?: LinkedEntityType | null;
    linkedEntityId?: string | null;
  },
  ipAddress?: string | null,
): Promise<WorkspaceFile> {
  const [existing] = await db
    .select()
    .from(workspaceFiles)
    .where(
      and(
        eq(workspaceFiles.id, fileId),
        eq(workspaceFiles.workspaceId, auth.workspaceId),
      ),
    )
    .limit(1);
  if (!existing) throw new Error('File not found.');
  await assertFileAccess(auth, existing, 'write');

  const nextName =
    patch.name !== undefined
      ? sanitizeDisplayFileName(patch.name)
      : existing.name;

  let nextFolderId = existing.folderId;
  if (patch.folderId !== undefined) {
    if (patch.folderId === null || patch.folderId === '') {
      nextFolderId = null;
    } else {
      const [folder] = await db
        .select({ id: fileFolders.id })
        .from(fileFolders)
        .where(
          and(
            eq(fileFolders.id, patch.folderId),
            eq(fileFolders.workspaceId, auth.workspaceId),
          ),
        )
        .limit(1);
      if (!folder) throw new Error('Target folder was not found.');
      nextFolderId = folder.id;
    }
  }

  let nextEntityType = existing.linkedEntityType as LinkedEntityType | null;
  let nextEntityId = existing.linkedEntityId;
  let linkedLabel: BilingualText | undefined;
  if (patch.linkedEntityType !== undefined || patch.linkedEntityId !== undefined) {
    const verified = await verifyLinkedEntity(
      auth.workspaceId,
      auth,
      patch.linkedEntityType ?? null,
      patch.linkedEntityId ?? null,
    );
    nextEntityType = verified.linkedEntityType;
    nextEntityId = verified.linkedEntityId;
    linkedLabel = verified.label;
  }

  const now = new Date();
  await db
    .update(workspaceFiles)
    .set({
      name: nextName,
      folderId: nextFolderId,
      linkedEntityType: nextEntityType,
      linkedEntityId: nextEntityId,
      updatedAt: now,
    })
    .where(eq(workspaceFiles.id, existing.id));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'files.metadata.updated',
    entityType: 'file',
    entityId: existing.id,
    afterJson: {
      name: nextName,
      folderId: nextFolderId,
      linkedEntityType: nextEntityType,
      linkedEntityId: nextEntityId,
    },
    ipAddress,
  });

  const allVersions = await db
    .select()
    .from(fileVersions)
    .where(
      and(
        eq(fileVersions.workspaceId, auth.workspaceId),
        eq(fileVersions.fileId, existing.id),
      ),
    )
    .orderBy(desc(fileVersions.versionNumber));

  return {
    id: existing.id,
    folderId: nextFolderId ?? undefined,
    name: nextName,
    mimeType: existing.mimeType,
    sizeBytes: existing.sizeBytes,
    currentVersion: existing.currentVersion,
    storageDriver: existing.storageDriver as StorageDriverKind,
    linkedEntityType: nextEntityType ?? undefined,
    linkedEntityId: nextEntityId ?? undefined,
    linkedEntityLabel: linkedLabel,
    uploadedByName: existing.uploadedByName,
    createdAt: existing.createdAt.toISOString(),
    updatedAt: now.toISOString(),
    versions: allVersions.map((v) => ({
      id: v.id,
      fileId: v.fileId,
      versionNumber: v.versionNumber,
      sizeBytes: v.sizeBytes,
      mimeType: v.mimeType,
      changeNote: v.changeNote ?? undefined,
      uploadedByName: v.uploadedByName,
      createdAt: v.createdAt.toISOString(),
    })),
  };
}

export async function deleteWorkspaceFile(
  auth: AuthContext,
  fileId: string,
  ipAddress?: string | null,
): Promise<void> {
  const [existing] = await db
    .select()
    .from(workspaceFiles)
    .where(
      and(
        eq(workspaceFiles.id, fileId),
        eq(workspaceFiles.workspaceId, auth.workspaceId),
      ),
    )
    .limit(1);
  if (!existing) throw new Error('File not found.');
  await assertFileAccess(auth, existing, 'write');

  const versions = await db
    .select({ storageKey: fileVersions.storageKey })
    .from(fileVersions)
    .where(
      and(
        eq(fileVersions.workspaceId, auth.workspaceId),
        eq(fileVersions.fileId, existing.id),
      ),
    );

  const driver = getStorageDriver();
  const keysToRemove = new Set<string>([
    existing.storageKey,
    ...versions.map((v) => v.storageKey),
  ]);
  for (const key of keysToRemove) {
    await driver.remove(key);
  }

  await db
    .delete(workspaceFiles)
    .where(
      and(
        eq(workspaceFiles.id, existing.id),
        eq(workspaceFiles.workspaceId, auth.workspaceId),
      ),
    );

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'files.deleted',
    entityType: 'file',
    entityId: existing.id,
    beforeJson: { name: existing.name, versionCount: versions.length },
    ipAddress,
  });
}

export async function readFileForDownload(
  auth: AuthContext,
  fileId: string,
  versionNumber?: number,
): Promise<{
  buffer: Buffer;
  fileName: string;
  mimeType: string;
  inlineSafe: boolean;
}> {
  const [file] = await db
    .select()
    .from(workspaceFiles)
    .where(
      and(
        eq(workspaceFiles.id, fileId),
        eq(workspaceFiles.workspaceId, auth.workspaceId),
      ),
    )
    .limit(1);
  if (!file) throw new Error('File not found.');
  await assertFileAccess(auth, file, 'read');

  let storageKey = file.storageKey;
  let mimeType = file.mimeType;

  if (versionNumber && Number.isInteger(versionNumber)) {
    const [ver] = await db
      .select()
      .from(fileVersions)
      .where(
        and(
          eq(fileVersions.workspaceId, auth.workspaceId),
          eq(fileVersions.fileId, file.id),
          eq(fileVersions.versionNumber, versionNumber),
        ),
      )
      .limit(1);
    if (!ver) throw new Error('Requested file version not found.');
    storageKey = ver.storageKey;
    mimeType = ver.mimeType;
  }

  const driver = getStorageDriver();
  const buffer = await driver.read(storageKey);
  const inlineSafe = INLINE_PREVIEW_SAFE_MIMES.has(mimeType.toLowerCase());

  return {
    buffer,
    fileName: file.name,
    mimeType: inlineSafe ? mimeType : 'application/octet-stream',
    inlineSafe,
  };
}
