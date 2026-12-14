import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { StorageDriverKind } from '../types/os.ts';

export type MediaSubCategory =
  | 'logos'
  | 'products'
  | 'blog'
  | 'sections'
  | 'seo'
  | 'general';

export const MEDIA_SUB_CATEGORIES: readonly MediaSubCategory[] = [
  'logos',
  'products',
  'blog',
  'sections',
  'seo',
  'general',
] as const;

export type StorageCategory = 'documents' | `media/${MediaSubCategory}`;

export type StorageFileExtension =
  | 'bin'
  | 'jpg'
  | 'png'
  | 'webp'
  | 'gif'
  | 'avif';

export interface SaveOrganizedInput {
  organizationId?: string | null;
  workspaceId: string;
  category: StorageCategory;
  extension: StorageFileExtension;
  buffer: Buffer;
}

export interface StorageMediaEntry {
  storageKey: string;
  orgFolder: string;
  workspaceId: string;
  category: MediaSubCategory;
  fileName: string;
  sizeBytes: number;
  updatedAt: string;
}

export interface StorageDriver {
  readonly kind: StorageDriverKind;
  save(workspaceId: string, buffer: Buffer): Promise<string>;
  saveOrganized(input: SaveOrganizedInput): Promise<string>;
  read(storageKey: string): Promise<Buffer>;
  remove(storageKey: string): Promise<void>;
  listOrganizationMedia(
    organizationId: string | null | undefined,
    workspaceId: string,
    category?: MediaSubCategory,
  ): Promise<StorageMediaEntry[]>;
}

const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]{3,80}$/;
const SAFE_LEGACY_KEY_PATTERN = /^[a-zA-Z0-9_-]{3,80}\/[a-f0-9-]{36}\.bin$/;
const SAFE_ORGANIZED_KEY_PATTERN =
  /^orgs\/[a-zA-Z0-9_-]{3,80}\/[a-zA-Z0-9_-]{3,80}\/(?:documents|media\/(?:logos|products|blog|sections|seo|general))\/[a-f0-9-]{36}\.(?:bin|jpg|png|webp|gif|avif)$/;
const SAFE_MEDIA_FILENAME_PATTERN =
  /^[a-f0-9-]{36}\.(?:jpg|png|webp|gif|avif)$/;

export function isMediaSubCategory(value: string): value is MediaSubCategory {
  return (MEDIA_SUB_CATEGORIES as readonly string[]).includes(value);
}

export function isSafeStorageSegment(value: string): boolean {
  return SAFE_ID_PATTERN.test(value);
}

export function isSafeMediaFileName(value: string): boolean {
  return SAFE_MEDIA_FILENAME_PATTERN.test(value);
}

/**
 * Normalizes an organization ID into a deterministic, path-safe folder name.
 * All files and media for an organization live under:
 *   storage/uploads/orgs/<orgFolder>/<workspaceId>/{documents|media/<category>}/<uuid>.<ext>
 */
export function resolveOrgFolder(organizationId?: string | null): string {
  const cleaned = (organizationId ?? '').trim();
  if (cleaned && SAFE_ID_PATTERN.test(cleaned)) {
    return cleaned;
  }
  return 'org_default';
}

function resolveStorageBaseDir(): string {
  const configured = process.env.STORAGE_LOCAL_DIR?.trim();
  const base = configured
    ? path.resolve(process.cwd(), configured)
    : path.resolve(process.cwd(), 'storage', 'uploads');
  return base;
}

class LocalDiskStorageDriver implements StorageDriver {
  readonly kind: StorageDriverKind = 'local';
  private readonly baseDir: string;

  constructor() {
    this.baseDir = resolveStorageBaseDir();
  }

  private resolveSafePath(storageKey: string): string {
    const isValidKey =
      SAFE_LEGACY_KEY_PATTERN.test(storageKey) ||
      SAFE_ORGANIZED_KEY_PATTERN.test(storageKey);
    if (!isValidKey) {
      throw new Error('Invalid storage key.');
    }
    const baseResolved = path.resolve(this.baseDir);
    const fullPath = path.resolve(baseResolved, storageKey);
    if (!fullPath.startsWith(baseResolved + path.sep)) {
      throw new Error('Storage path traversal blocked.');
    }
    return fullPath;
  }

  async save(workspaceId: string, buffer: Buffer): Promise<string> {
    if (!SAFE_ID_PATTERN.test(workspaceId)) {
      throw new Error('Invalid workspace identifier for storage.');
    }
    const key = `${workspaceId}/${crypto.randomUUID()}.bin`;
    const fullPath = this.resolveSafePath(key);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, buffer);
    return key;
  }

  async saveOrganized(input: SaveOrganizedInput): Promise<string> {
    if (!SAFE_ID_PATTERN.test(input.workspaceId)) {
      throw new Error('Invalid workspace identifier for storage.');
    }
    const orgFolder = resolveOrgFolder(input.organizationId);
    const fileName = `${crypto.randomUUID()}.${input.extension}`;
    const key = `orgs/${orgFolder}/${input.workspaceId}/${input.category}/${fileName}`;
    const fullPath = this.resolveSafePath(key);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, bufferFrom(input.buffer));
    return key;
  }

  async read(storageKey: string): Promise<Buffer> {
    const fullPath = this.resolveSafePath(storageKey);
    return fs.readFile(fullPath);
  }

  async remove(storageKey: string): Promise<void> {
    const fullPath = this.resolveSafePath(storageKey);
    await fs.unlink(fullPath).catch(() => undefined);
  }

  async listOrganizationMedia(
    organizationId: string | null | undefined,
    workspaceId: string,
    category?: MediaSubCategory,
  ): Promise<StorageMediaEntry[]> {
    if (!SAFE_ID_PATTERN.test(workspaceId)) {
      return [];
    }
    const orgFolder = resolveOrgFolder(organizationId);
    const categoriesToScan: MediaSubCategory[] = category
      ? [category]
      : [...MEDIA_SUB_CATEGORIES];

    const baseResolved = path.resolve(this.baseDir);
    const results: StorageMediaEntry[] = [];

    for (const cat of categoriesToScan) {
      const dirRelative = `orgs/${orgFolder}/${workspaceId}/media/${cat}`;
      const dirFullPath = path.resolve(baseResolved, dirRelative);
      if (!dirFullPath.startsWith(baseResolved + path.sep)) {
        continue;
      }

      let entries: string[];
      try {
        entries = await fs.readdir(dirFullPath);
      } catch {
        continue;
      }

      for (const fileName of entries) {
        if (!SAFE_MEDIA_FILENAME_PATTERN.test(fileName)) continue;
        const filePath = path.resolve(dirFullPath, fileName);
        if (!filePath.startsWith(dirFullPath + path.sep)) continue;
        try {
          const stat = await fs.stat(filePath);
          if (!stat.isFile()) continue;
          results.push({
            storageKey: `${dirRelative}/${fileName}`,
            orgFolder,
            workspaceId,
            category: cat,
            fileName,
            sizeBytes: stat.size,
            updatedAt: stat.mtime.toISOString(),
          });
        } catch {
          // Ignore files concurrently removed
        }
      }
    }

    results.sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    );
    return results;
  }
}

function bufferFrom(buf: Buffer): Buffer {
  return Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
}

let cachedDriver: StorageDriver | null = null;

export function getStorageDriver(): StorageDriver {
  if (cachedDriver) return cachedDriver;

  const requested = (process.env.STORAGE_DRIVER || 'local').toLowerCase().trim();
  if (requested === 's3') {
    const hasS3Config = Boolean(
      process.env.S3_BUCKET &&
        process.env.S3_ACCESS_KEY_ID &&
        process.env.S3_SECRET_ACCESS_KEY,
    );
    if (!hasS3Config) {
      console.warn(
        '[storageDriver] STORAGE_DRIVER=s3 requested without S3 credentials; falling back to local disk driver.',
      );
    }
  }

  // Self-hosted Coolify / Desktop default: confined per-organization local disk storage
  cachedDriver = new LocalDiskStorageDriver();
  return cachedDriver;
}
