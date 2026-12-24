import { asc, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { platformLanguages, workspaces } from '../db/schema.ts';
import type { AuthContext } from './auth.ts';
import { recordAuditLog } from './platformService.ts';
import type {
  CalendarSystem,
  PlatformLanguage,
  TextDirection,
} from '../types/os.ts';

const CODE_REGEX = /^[a-z]{2,8}(-[a-z0-9]{2,4})?$/;

function toPlatformLanguage(
  row: typeof platformLanguages.$inferSelect,
): PlatformLanguage {
  return {
    code: row.code,
    nameNative: row.nameNative,
    nameEn: row.nameEn,
    direction: row.direction === 'rtl' ? 'rtl' : 'ltr',
    defaultCalendar: row.defaultCalendar === 'jalali' ? 'jalali' : 'gregorian',
    enabled: row.enabled,
    isSystem: row.isSystem,
    translations:
      row.translations && typeof row.translations === 'object'
        ? row.translations
        : {},
    updatedAt: row.updatedAt.toISOString(),
  };
}

function sanitizeTranslations(
  input: Record<string, string> | undefined,
): Record<string, string> {
  if (!input) return {};
  const clean: Record<string, string> = {};
  let count = 0;
  for (const [k, v] of Object.entries(input)) {
    if (count >= 2000) break;
    const key = k.trim();
    if (!key || key.length > 80 || !/^[a-zA-Z0-9_]+$/.test(key)) continue;
    const val = typeof v === 'string' ? v.trim() : '';
    if (val.length === 0) continue;
    clean[key] = val.slice(0, 500);
    count += 1;
  }
  return clean;
}

export async function listPublicLanguages(): Promise<PlatformLanguage[]> {
  const rows = await db
    .select()
    .from(platformLanguages)
    .where(eq(platformLanguages.enabled, true))
    .orderBy(desc(platformLanguages.isSystem), asc(platformLanguages.code));
  return rows.map(toPlatformLanguage);
}

export async function listAllPlatformLanguages(): Promise<PlatformLanguage[]> {
  const rows = await db
    .select()
    .from(platformLanguages)
    .orderBy(desc(platformLanguages.isSystem), asc(platformLanguages.code));
  return rows.map(toPlatformLanguage);
}

export async function isLanguageEnabled(code: string): Promise<boolean> {
  const normalized = code.trim().toLowerCase();
  const rows = await db
    .select({ code: platformLanguages.code, enabled: platformLanguages.enabled })
    .from(platformLanguages)
    .where(eq(platformLanguages.code, normalized))
    .limit(1);
  return Boolean(rows[0]?.enabled);
}

export async function createPlatformLanguage(
  auth: AuthContext,
  input: {
    code: string;
    nameNative: string;
    nameEn: string;
    direction: TextDirection;
    defaultCalendar: CalendarSystem;
    enabled?: boolean;
    translations?: Record<string, string>;
  },
  ipAddress: string,
): Promise<PlatformLanguage[]> {
  const normalizedCode = input.code.trim().toLowerCase();
  if (!CODE_REGEX.test(normalizedCode)) {
    throw new Error(
      'Language code must be 2-8 lowercase letters (e.g. ar, tr, de, pt-br).',
    );
  }

  const existing = await db
    .select({ code: platformLanguages.code })
    .from(platformLanguages)
    .where(eq(platformLanguages.code, normalizedCode))
    .limit(1);
  if (existing.length > 0) {
    throw new Error(`Language "${normalizedCode}" already exists.`);
  }

  const cleanTranslations = sanitizeTranslations(input.translations);
  const now = new Date();

  await db.insert(platformLanguages).values({
    code: normalizedCode,
    nameNative: input.nameNative.trim(),
    nameEn: input.nameEn.trim(),
    direction: input.direction,
    defaultCalendar: input.defaultCalendar,
    enabled: input.enabled ?? true,
    isSystem: false,
    translations: cleanTranslations,
    createdAt: now,
    updatedAt: now,
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: null,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'platform.language.created',
    entityType: 'platform_language',
    entityId: normalizedCode,
    afterJson: {
      code: normalizedCode,
      nameNative: input.nameNative.trim(),
      nameEn: input.nameEn.trim(),
      direction: input.direction,
      defaultCalendar: input.defaultCalendar,
      enabled: input.enabled ?? true,
      translatedKeys: Object.keys(cleanTranslations).length,
    },
    ipAddress,
  });

  return listAllPlatformLanguages();
}

export async function updatePlatformLanguage(
  auth: AuthContext,
  codeParam: string,
  patch: {
    nameNative?: string;
    nameEn?: string;
    direction?: TextDirection;
    defaultCalendar?: CalendarSystem;
    enabled?: boolean;
    translations?: Record<string, string>;
  },
  ipAddress: string,
): Promise<PlatformLanguage[]> {
  const code = codeParam.trim().toLowerCase();
  const rows = await db
    .select()
    .from(platformLanguages)
    .where(eq(platformLanguages.code, code))
    .limit(1);
  const target = rows[0];
  if (!target) {
    throw new Error('Language not found.');
  }

  if (patch.enabled === false && target.enabled) {
    const enabledRows = await db
      .select({ code: platformLanguages.code })
      .from(platformLanguages)
      .where(eq(platformLanguages.enabled, true));
    if (enabledRows.length <= 1) {
      throw new Error('At least one language must remain enabled.');
    }
  }

  const nextValues: Partial<typeof platformLanguages.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (patch.nameNative !== undefined) nextValues.nameNative = patch.nameNative.trim();
  if (patch.nameEn !== undefined) nextValues.nameEn = patch.nameEn.trim();
  if (patch.direction !== undefined) nextValues.direction = patch.direction;
  if (patch.defaultCalendar !== undefined) {
    nextValues.defaultCalendar = patch.defaultCalendar;
  }
  if (patch.enabled !== undefined) nextValues.enabled = patch.enabled;
  if (patch.translations !== undefined) {
    nextValues.translations = sanitizeTranslations(patch.translations);
  }

  await db
    .update(platformLanguages)
    .set(nextValues)
    .where(eq(platformLanguages.code, code));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: null,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'platform.language.updated',
    entityType: 'platform_language',
    entityId: code,
    beforeJson: {
      nameNative: target.nameNative,
      direction: target.direction,
      enabled: target.enabled,
      translatedKeys: Object.keys(target.translations || {}).length,
    },
    afterJson: {
      nameNative: nextValues.nameNative ?? target.nameNative,
      direction: nextValues.direction ?? target.direction,
      enabled: nextValues.enabled ?? target.enabled,
      translatedKeys:
        nextValues.translations !== undefined
          ? Object.keys(nextValues.translations).length
          : Object.keys(target.translations || {}).length,
    },
    ipAddress,
  });

  return listAllPlatformLanguages();
}

export async function deletePlatformLanguage(
  auth: AuthContext,
  codeParam: string,
  ipAddress: string,
): Promise<PlatformLanguage[]> {
  const code = codeParam.trim().toLowerCase();
  const rows = await db
    .select()
    .from(platformLanguages)
    .where(eq(platformLanguages.code, code))
    .limit(1);
  const target = rows[0];
  if (!target) {
    throw new Error('Language not found.');
  }
  if (target.isSystem) {
    throw new Error('Built-in system languages (fa, en, de, it, es) cannot be deleted.');
  }

  // Safely reset any workspace using this language back to English
  await db
    .update(workspaces)
    .set({ locale: 'en' })
    .where(eq(workspaces.locale, code));

  await db.delete(platformLanguages).where(eq(platformLanguages.code, code));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: null,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'platform.language.deleted',
    entityType: 'platform_language',
    entityId: code,
    beforeJson: {
      code: target.code,
      nameNative: target.nameNative,
      direction: target.direction,
    },
    ipAddress,
  });

  return listAllPlatformLanguages();
}
