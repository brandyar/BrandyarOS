import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { StorageDriverKind } from '../types/os.ts';

export interface StorageDriver {
  readonly kind: StorageDriverKind;
  save(workspaceId: string, buffer: Buffer): Promise<string>;
  read(storageKey: string): Promise<Buffer>;
  remove(storageKey: string): Promise<void>;
}

const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]{3,80}$/;
const SAFE_KEY_PATTERN = /^[a-zA-Z0-9_-]{3,80}\/[a-f0-9-]{36}\.bin$/;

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
    if (!SAFE_KEY_PATTERN.test(storageKey)) {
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

  async read(storageKey: string): Promise<Buffer> {
    const fullPath = this.resolveSafePath(storageKey);
    return fs.readFile(fullPath);
  }

  async remove(storageKey: string): Promise<void> {
    const fullPath = this.resolveSafePath(storageKey);
    await fs.unlink(fullPath).catch(() => undefined);
  }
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

  // Self-hosted Coolify default: confined local disk storage
  cachedDriver = new LocalDiskStorageDriver();
  return cachedDriver;
}
