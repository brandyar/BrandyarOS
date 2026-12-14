import type { AuthContext } from './auth.ts';
import { recordAuditLog } from './platformService.ts';
import {
  getStorageDriver,
  isMediaSubCategory,
  isSafeMediaFileName,
  isSafeStorageSegment,
  resolveOrgFolder,
  type MediaSubCategory,
  type StorageFileExtension,
} from './storageDriver.ts';

const MAX_IMAGE_BYTES = 6 * 1024 * 1024; // 6 MB per raster image

type RasterImageMime =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'image/gif'
  | 'image/avif';

type RasterExtension = Exclude<StorageFileExtension, 'bin'>;

const MIME_TO_EXTENSION: Record<RasterImageMime, RasterExtension> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
};

const EXTENSION_TO_MIME: Record<RasterExtension, RasterImageMime> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
};

export interface WorkspaceMediaItem {
  url: string;
  storageKey: string;
  category: MediaSubCategory;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  updatedAt: string;
}

export interface WorkspaceMediaListResponse {
  organizationFolder: string;
  items: WorkspaceMediaItem[];
}

function detectImageMimeFromMagicBytes(buffer: Buffer): RasterImageMime | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // GIF: GIF87a or GIF89a
  if (
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38 &&
    (buffer[4] === 0x37 || buffer[4] === 0x39) &&
    buffer[5] === 0x61
  ) {
    return 'image/gif';
  }

  // WebP: RIFF....WEBP
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return 'image/webp';
  }

  // AVIF: ISO BMFF ....ftypavif or ....ftypavis
  if (
    buffer[4] === 0x66 &&
    buffer[5] === 0x74 &&
    buffer[6] === 0x79 &&
    buffer[7] === 0x70
  ) {
    const brand = buffer.subarray(8, 12).toString('ascii');
    if (brand === 'avif' || brand === 'avis' || brand === 'mif1') {
      return 'image/avif';
    }
  }

  return null;
}

function buildPublicMediaUrl(
  orgFolder: string,
  workspaceId: string,
  category: MediaSubCategory,
  fileName: string,
): string {
  return `/api/public/media/${orgFolder}/${workspaceId}/${category}/${fileName}`;
}

function extensionToMime(fileName: string): RasterImageMime | null {
  const ext = fileName.split('.').pop()?.toLowerCase() as
    | RasterExtension
    | undefined;
  if (!ext || !(ext in EXTENSION_TO_MIME)) return null;
  return EXTENSION_TO_MIME[ext];
}

export async function uploadWorkspaceMedia(
  auth: AuthContext,
  input: {
    category?: string;
    fileName?: string;
    mimeType?: string;
    base64Content: string;
  },
  ipAddress?: string | null,
): Promise<WorkspaceMediaItem> {
  const requestedCategory = (input.category || 'general').trim().toLowerCase();
  const category: MediaSubCategory = isMediaSubCategory(requestedCategory)
    ? requestedCategory
    : 'general';

  const rawBase64 = (input.base64Content || '').trim();
  const cleanedBase64 = rawBase64.includes(',')
    ? rawBase64.slice(rawBase64.indexOf(',') + 1)
    : rawBase64;

  if (!cleanedBase64) {
    throw new Error('Image content is required.');
  }

  const buffer = Buffer.from(cleanedBase64, 'base64');
  if (buffer.length === 0) {
    throw new Error('Uploaded image file is empty.');
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new Error('Image exceeds the 6 MB upload size limit.');
  }

  const detectedMime = detectImageMimeFromMagicBytes(buffer);
  if (!detectedMime) {
    throw new Error(
      'Unsupported or invalid image format. Only JPEG, PNG, WebP, GIF, and AVIF images are allowed.',
    );
  }

  const claimedMime = (input.mimeType || '').trim().toLowerCase();
  if (
    claimedMime &&
    claimedMime !== 'image/jpg' &&
    claimedMime !== detectedMime
  ) {
    // Allow image/jpg alias for image/jpeg, otherwise require consistency with detected magic bytes
    if (!(claimedMime === 'image/jpg' && detectedMime === 'image/jpeg')) {
      throw new Error(
        'Uploaded file content does not match the declared image type.',
      );
    }
  }

  const extension = MIME_TO_EXTENSION[detectedMime];
  const driver = getStorageDriver();
  const storageKey = await driver.saveOrganized({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    category: `media/${category}`,
    extension,
    buffer,
  });

  const orgFolder = resolveOrgFolder(auth.organizationId);
  const fileName = storageKey.split('/').pop() || '';
  const url = buildPublicMediaUrl(orgFolder, auth.workspaceId, category, fileName);

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'media.uploaded',
    entityType: 'media',
    entityId: fileName,
    afterJson: {
      category,
      mimeType: detectedMime,
      sizeBytes: buffer.length,
      storageKey,
      originalName: input.fileName?.slice(0, 120) || null,
    },
    ipAddress,
  });

  return {
    url,
    storageKey,
    category,
    fileName,
    mimeType: detectedMime,
    sizeBytes: buffer.length,
    updatedAt: new Date().toISOString(),
  };
}

export async function listWorkspaceMedia(
  auth: AuthContext,
  category?: string,
): Promise<WorkspaceMediaListResponse> {
  const validCategory =
    category && isMediaSubCategory(category.trim().toLowerCase())
      ? (category.trim().toLowerCase() as MediaSubCategory)
      : undefined;

  const driver = getStorageDriver();
  const orgFolder = resolveOrgFolder(auth.organizationId);
  const entries = await driver.listOrganizationMedia(
    auth.organizationId,
    auth.workspaceId,
    validCategory,
  );

  return {
    organizationFolder: `orgs/${orgFolder}/${auth.workspaceId}/media`,
    items: entries.map((entry) => ({
      url: buildPublicMediaUrl(
        entry.orgFolder,
        entry.workspaceId,
        entry.category,
        entry.fileName,
      ),
      storageKey: entry.storageKey,
      category: entry.category,
      fileName: entry.fileName,
      mimeType: extensionToMime(entry.fileName) ?? 'application/octet-stream',
      sizeBytes: entry.sizeBytes,
      updatedAt: entry.updatedAt,
    })),
  };
}

export async function deleteWorkspaceMedia(
  auth: AuthContext,
  storageKey: string,
  ipAddress?: string | null,
): Promise<void> {
  const orgFolder = resolveOrgFolder(auth.organizationId);
  const requiredPrefix = `orgs/${orgFolder}/${auth.workspaceId}/media/`;
  if (!storageKey || !storageKey.startsWith(requiredPrefix)) {
    throw new Error('Cannot delete media outside your organization workspace.');
  }

  const driver = getStorageDriver();
  await driver.remove(storageKey);

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'media.deleted',
    entityType: 'media',
    entityId: storageKey.split('/').pop() || storageKey,
    beforeJson: { storageKey },
    ipAddress,
  });
}

export async function readPublicMediaAsset(params: {
  orgId: string;
  workspaceId: string;
  category: string;
  fileName: string;
}): Promise<{ buffer: Buffer; mimeType: RasterImageMime } | null> {
  const { orgId, workspaceId, category, fileName } = params;
  if (
    !isSafeStorageSegment(orgId) ||
    !isSafeStorageSegment(workspaceId) ||
    !isMediaSubCategory(category) ||
    !isSafeMediaFileName(fileName)
  ) {
    return null;
  }

  const mimeType = extensionToMime(fileName);
  if (!mimeType) return null;

  const storageKey = `orgs/${orgId}/${workspaceId}/media/${category}/${fileName}`;
  const driver = getStorageDriver();
  try {
    const buffer = await driver.read(storageKey);
    return { buffer, mimeType };
  } catch {
    return null;
  }
}
