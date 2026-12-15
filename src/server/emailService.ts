import { eq } from 'drizzle-orm';
import nodemailer from 'nodemailer';
import { db } from '../db/index.ts';
import { platformEmailSettings } from '../db/schema.ts';
import type { AuthContext } from './auth.ts';
import {
  decryptGatewaySecret,
  encryptGatewaySecret,
  maskCredentialPreview,
} from './paymentGateways.ts';
import { recordAuditLog } from './platformService.ts';

export type EmailProviderKind = 'sender' | 'resend' | 'brevo' | 'smtp';

export interface PlatformEmailSettingsView {
  enabled: boolean;
  provider: EmailProviderKind;
  fromName: string;
  fromEmail: string;
  replyToEmail: string;
  hasApiKey: boolean;
  apiKeyPreview: string | null;
  apiKeySource: 'database' | 'env' | 'none';
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  hasSmtpPass: boolean;
  smtpPassPreview: string | null;
  smtpPassSource: 'database' | 'env' | 'none';
  lastTestedAt: string | null;
  lastTestStatus: 'ok' | 'error' | null;
  lastTestMessage: string | null;
  updatedAt: string;
}

export interface UpdatePlatformEmailSettingsInput {
  enabled?: boolean;
  provider?: EmailProviderKind;
  fromName?: string;
  fromEmail?: string;
  replyToEmail?: string | null;
  apiKey?: string;
  clearApiKey?: boolean;
  smtpHost?: string | null;
  smtpPort?: number;
  smtpSecure?: boolean;
  smtpUser?: string | null;
  smtpPass?: string;
  clearSmtpPass?: boolean;
}

export interface SendEmailPayload {
  toEmail: string;
  toName?: string;
  subject: string;
  text: string;
  html: string;
}

export interface SendEmailResult {
  delivered: boolean;
  skipped?: boolean;
  provider: EmailProviderKind;
  messageId?: string;
  error?: string;
}

interface ResolvedEmailRuntimeConfig {
  enabled: boolean;
  provider: EmailProviderKind;
  fromName: string;
  fromEmail: string;
  replyToEmail: string | null;
  apiKey: string | null;
  smtpHost: string | null;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string | null;
  smtpPass: string | null;
}

const VALID_PROVIDERS: readonly EmailProviderKind[] = [
  'sender',
  'resend',
  'brevo',
  'smtp',
] as const;

function normalizeProvider(raw?: string | null): EmailProviderKind {
  const cleaned = (raw || '').trim().toLowerCase();
  if ((VALID_PROVIDERS as readonly string[]).includes(cleaned)) {
    return cleaned as EmailProviderKind;
  }
  return 'sender';
}

function stripHeaderBreaks(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeExternalSmtpHost(host: string): boolean {
  const cleaned = host.trim().toLowerCase();
  if (!cleaned || cleaned.length > 253) return false;
  if (!/^[a-z0-9.-]+$/.test(cleaned)) return false;

  // Block loopback, link-local metadata, and unspecified addresses (SSRF defense)
  if (
    cleaned === 'localhost' ||
    cleaned.endsWith('.localhost') ||
    cleaned === '0.0.0.0' ||
    cleaned === '127.0.0.1' ||
    cleaned.startsWith('127.') ||
    cleaned.startsWith('169.254.') ||
    cleaned === '::1' ||
    cleaned === 'metadata.google.internal'
  ) {
    return false;
  }
  return true;
}

function getEnvApiKeyForProvider(provider: EmailProviderKind): string | null {
  if (provider === 'sender') return process.env.SENDER_API_TOKEN?.trim() || null;
  if (provider === 'resend') return process.env.RESEND_API_KEY?.trim() || null;
  if (provider === 'brevo') return process.env.BREVO_API_KEY?.trim() || null;
  return null;
}

async function ensureSingletonRow() {
  const [existing] = await db
    .select()
    .from(platformEmailSettings)
    .where(eq(platformEmailSettings.id, 'default'))
    .limit(1);
  if (existing) return existing;

  const envProvider = normalizeProvider(process.env.EMAIL_PROVIDER);
  const envFromName = process.env.EMAIL_FROM_NAME?.trim() || 'Brandyar';
  const envFromEmail = process.env.EMAIL_FROM_EMAIL?.trim() || '';
  const envReplyTo = process.env.EMAIL_REPLY_TO?.trim() || null;
  const envSmtpHost = process.env.SMTP_HOST?.trim() || null;
  const envSmtpPort = Number(process.env.SMTP_PORT || 587) || 587;
  const envSmtpSecure = process.env.SMTP_SECURE === 'true';
  const envSmtpUser = process.env.SMTP_USER?.trim() || null;

  await db
    .insert(platformEmailSettings)
    .values({
      id: 'default',
      enabled: false,
      provider: envProvider,
      fromName: envFromName,
      fromEmail: envFromEmail,
      replyToEmail: envReplyTo,
      smtpHost: envSmtpHost,
      smtpPort: envSmtpPort,
      smtpSecure: envSmtpSecure,
      smtpUser: envSmtpUser,
    })
    .onConflictDoNothing();

  const [created] = await db
    .select()
    .from(platformEmailSettings)
    .where(eq(platformEmailSettings.id, 'default'))
    .limit(1);
  return created;
}

function toView(row: typeof platformEmailSettings.$inferSelect): PlatformEmailSettingsView {
  const provider = normalizeProvider(row.provider);
  const envApiKey = getEnvApiKeyForProvider(provider);
  const hasDbApiKey = Boolean(row.apiKeyEnc);
  const apiKeySource: 'database' | 'env' | 'none' = hasDbApiKey
    ? 'database'
    : envApiKey
      ? 'env'
      : 'none';

  const envSmtpPass = process.env.SMTP_PASS?.trim() || null;
  const hasDbSmtpPass = Boolean(row.smtpPassEnc);
  const smtpPassSource: 'database' | 'env' | 'none' = hasDbSmtpPass
    ? 'database'
    : envSmtpPass
      ? 'env'
      : 'none';

  return {
    enabled: row.enabled,
    provider,
    fromName: row.fromName || process.env.EMAIL_FROM_NAME?.trim() || 'Brandyar',
    fromEmail: row.fromEmail || process.env.EMAIL_FROM_EMAIL?.trim() || '',
    replyToEmail: row.replyToEmail || process.env.EMAIL_REPLY_TO?.trim() || '',
    hasApiKey: apiKeySource !== 'none',
    apiKeyPreview: hasDbApiKey
      ? row.apiKeyPreview || '••••••'
      : envApiKey
        ? maskCredentialPreview(envApiKey)
        : null,
    apiKeySource,
    smtpHost: row.smtpHost || process.env.SMTP_HOST?.trim() || '',
    smtpPort: row.smtpPort || Number(process.env.SMTP_PORT || 587) || 587,
    smtpSecure: row.smtpSecure,
    smtpUser: row.smtpUser || process.env.SMTP_USER?.trim() || '',
    hasSmtpPass: smtpPassSource !== 'none',
    smtpPassPreview: hasDbSmtpPass
      ? row.smtpPassPreview || '••••••'
      : envSmtpPass
        ? maskCredentialPreview(envSmtpPass)
        : null,
    smtpPassSource,
    lastTestedAt: row.lastTestedAt ? row.lastTestedAt.toISOString() : null,
    lastTestStatus:
      row.lastTestStatus === 'ok' || row.lastTestStatus === 'error'
        ? row.lastTestStatus
        : null,
    lastTestMessage: row.lastTestMessage ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function resolveRuntimeConfig(): Promise<ResolvedEmailRuntimeConfig> {
  const row = await ensureSingletonRow();
  const provider = normalizeProvider(row.provider);
  const dbApiKey = decryptGatewaySecret(row.apiKeyEnc);
  const envApiKey = getEnvApiKeyForProvider(provider);
  const dbSmtpPass = decryptGatewaySecret(row.smtpPassEnc);
  const envSmtpPass = process.env.SMTP_PASS?.trim() || null;

  return {
    enabled: row.enabled,
    provider,
    fromName: stripHeaderBreaks(
      row.fromName || process.env.EMAIL_FROM_NAME?.trim() || 'Brandyar',
    ),
    fromEmail: stripHeaderBreaks(
      row.fromEmail || process.env.EMAIL_FROM_EMAIL?.trim() || '',
    ),
    replyToEmail:
      stripHeaderBreaks(row.replyToEmail || process.env.EMAIL_REPLY_TO?.trim() || '') ||
      null,
    apiKey: dbApiKey || envApiKey || null,
    smtpHost:
      stripHeaderBreaks(row.smtpHost || process.env.SMTP_HOST?.trim() || '') || null,
    smtpPort: row.smtpPort || Number(process.env.SMTP_PORT || 587) || 587,
    smtpSecure: row.smtpSecure,
    smtpUser:
      stripHeaderBreaks(row.smtpUser || process.env.SMTP_USER?.trim() || '') || null,
    smtpPass: dbSmtpPass || envSmtpPass || null,
  };
}

export async function getPlatformEmailSettings(): Promise<PlatformEmailSettingsView> {
  const row = await ensureSingletonRow();
  return toView(row);
}

export async function isPlatformEmailEnabled(): Promise<boolean> {
  try {
    const cfg = await resolveRuntimeConfig();
    if (!cfg.enabled || !cfg.fromEmail) return false;
    if (cfg.provider === 'smtp') return Boolean(cfg.smtpHost);
    return Boolean(cfg.apiKey);
  } catch {
    return false;
  }
}

export async function updatePlatformEmailSettings(
  auth: AuthContext,
  input: UpdatePlatformEmailSettingsInput,
  ipAddress: string | null,
): Promise<PlatformEmailSettingsView> {
  const existing = await ensureSingletonRow();

  const nextProvider =
    input.provider !== undefined
      ? normalizeProvider(input.provider)
      : normalizeProvider(existing.provider);

  const nextSmtpHost =
    input.smtpHost !== undefined
      ? input.smtpHost?.trim() || null
      : existing.smtpHost;

  if (nextProvider === 'smtp' && nextSmtpHost && !isSafeExternalSmtpHost(nextSmtpHost)) {
    throw new Error(
      'Invalid SMTP host. Localhost, loopback, and metadata addresses are not allowed.',
    );
  }

  let nextApiKeyEnc = existing.apiKeyEnc;
  let nextApiKeyPreview = existing.apiKeyPreview;
  if (input.clearApiKey) {
    nextApiKeyEnc = null;
    nextApiKeyPreview = null;
  } else if (input.apiKey !== undefined && input.apiKey.trim().length > 0) {
    nextApiKeyEnc = encryptGatewaySecret(input.apiKey.trim());
    nextApiKeyPreview = maskCredentialPreview(input.apiKey.trim());
  }

  let nextSmtpPassEnc = existing.smtpPassEnc;
  let nextSmtpPassPreview = existing.smtpPassPreview;
  if (input.clearSmtpPass) {
    nextSmtpPassEnc = null;
    nextSmtpPassPreview = null;
  } else if (input.smtpPass !== undefined && input.smtpPass.trim().length > 0) {
    nextSmtpPassEnc = encryptGatewaySecret(input.smtpPass.trim());
    nextSmtpPassPreview = maskCredentialPreview(input.smtpPass.trim());
  }

  const nextFromName =
    input.fromName !== undefined
      ? stripHeaderBreaks(input.fromName).slice(0, 120) || 'Brandyar'
      : existing.fromName;

  const nextFromEmail =
    input.fromEmail !== undefined
      ? stripHeaderBreaks(input.fromEmail).toLowerCase().slice(0, 180)
      : existing.fromEmail;

  const nextReplyTo =
    input.replyToEmail !== undefined
      ? stripHeaderBreaks(input.replyToEmail || '').toLowerCase().slice(0, 180) || null
      : existing.replyToEmail;

  const nextPort =
    input.smtpPort !== undefined
      ? Math.max(1, Math.min(65535, Math.floor(input.smtpPort)))
      : existing.smtpPort;

  const nextEnabled =
    input.enabled !== undefined ? Boolean(input.enabled) : existing.enabled;

  const [updated] = await db
    .update(platformEmailSettings)
    .set({
      enabled: nextEnabled,
      provider: nextProvider,
      fromName: nextFromName,
      fromEmail: nextFromEmail,
      replyToEmail: nextReplyTo,
      apiKeyEnc: nextApiKeyEnc,
      apiKeyPreview: nextApiKeyPreview,
      smtpHost: nextSmtpHost,
      smtpPort: nextPort,
      smtpSecure:
        input.smtpSecure !== undefined
          ? Boolean(input.smtpSecure)
          : existing.smtpSecure,
      smtpUser:
        input.smtpUser !== undefined
          ? stripHeaderBreaks(input.smtpUser || '').slice(0, 180) || null
          : existing.smtpUser,
      smtpPassEnc: nextSmtpPassEnc,
      smtpPassPreview: nextSmtpPassPreview,
      updatedAt: new Date(),
    })
    .where(eq(platformEmailSettings.id, 'default'))
    .returning();

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'platform.email_settings.updated',
    entityType: 'platform_email_settings',
    entityId: 'default',
    afterJson: {
      enabled: nextEnabled,
      provider: nextProvider,
      fromName: nextFromName,
      fromEmail: nextFromEmail,
      smtpHost: nextSmtpHost,
      smtpPort: nextPort,
      hasApiKey: Boolean(nextApiKeyEnc),
      hasSmtpPass: Boolean(nextSmtpPassEnc),
    },
    ipAddress,
  });

  return toView(updated);
}

async function sendViaSenderNet(
  cfg: ResolvedEmailRuntimeConfig,
  payload: SendEmailPayload,
): Promise<SendEmailResult> {
  if (!cfg.apiKey) {
    return {
      delivered: false,
      provider: 'sender',
      error: 'Sender.net API token is not configured.',
    };
  }

  const body: Record<string, unknown> = {
    from: {
      email: cfg.fromEmail,
      name: cfg.fromName,
    },
    to: {
      email: stripHeaderBreaks(payload.toEmail),
      ...(payload.toName ? { name: stripHeaderBreaks(payload.toName) } : {}),
    },
    subject: stripHeaderBreaks(payload.subject),
    text: payload.text,
    html: payload.html,
  };
  if (cfg.replyToEmail) {
    body.reply_to = cfg.replyToEmail;
  }

  const resp = await fetch('https://api.sender.net/v2/message/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12_000),
  });

  const rawText = await resp.text();
  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    parsed = null;
  }

  if (!resp.ok) {
    const providerMsg =
      (typeof parsed?.message === 'string' && parsed.message) ||
      (typeof parsed?.error === 'string' && parsed.error) ||
      rawText.slice(0, 220) ||
      `HTTP ${resp.status}`;
    return {
      delivered: false,
      provider: 'sender',
      error: `Sender.net error (${resp.status}): ${providerMsg}`,
    };
  }

  const messageId =
    (typeof parsed?.id === 'string' && parsed.id) ||
    (parsed?.data &&
    typeof (parsed.data as Record<string, unknown>).id === 'string'
      ? String((parsed.data as Record<string, unknown>).id)
      : undefined) ||
    'sender_accepted';

  return {
    delivered: true,
    provider: 'sender',
    messageId,
  };
}

async function sendViaResend(
  cfg: ResolvedEmailRuntimeConfig,
  payload: SendEmailPayload,
): Promise<SendEmailResult> {
  if (!cfg.apiKey) {
    return {
      delivered: false,
      provider: 'resend',
      error: 'Resend API key is not configured.',
    };
  }

  const fromHeader = cfg.fromName
    ? `${cfg.fromName} <${cfg.fromEmail}>`
    : cfg.fromEmail;

  const body: Record<string, unknown> = {
    from: fromHeader,
    to: [stripHeaderBreaks(payload.toEmail)],
    subject: stripHeaderBreaks(payload.subject),
    text: payload.text,
    html: payload.html,
  };
  if (cfg.replyToEmail) {
    body.reply_to = cfg.replyToEmail;
  }

  const resp = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12_000),
  });

  const rawText = await resp.text();
  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    parsed = null;
  }

  if (!resp.ok) {
    const providerMsg =
      (typeof parsed?.message === 'string' && parsed.message) ||
      (typeof parsed?.error === 'string' && parsed.error) ||
      rawText.slice(0, 220) ||
      `HTTP ${resp.status}`;
    return {
      delivered: false,
      provider: 'resend',
      error: `Resend error (${resp.status}): ${providerMsg}`,
    };
  }

  return {
    delivered: true,
    provider: 'resend',
    messageId: typeof parsed?.id === 'string' ? parsed.id : 'resend_accepted',
  };
}

async function sendViaBrevo(
  cfg: ResolvedEmailRuntimeConfig,
  payload: SendEmailPayload,
): Promise<SendEmailResult> {
  if (!cfg.apiKey) {
    return {
      delivered: false,
      provider: 'brevo',
      error: 'Brevo API key is not configured.',
    };
  }

  const body: Record<string, unknown> = {
    sender: {
      name: cfg.fromName,
      email: cfg.fromEmail,
    },
    to: [
      {
        email: stripHeaderBreaks(payload.toEmail),
        ...(payload.toName ? { name: stripHeaderBreaks(payload.toName) } : {}),
      },
    ],
    subject: stripHeaderBreaks(payload.subject),
    textContent: payload.text,
    htmlContent: payload.html,
  };
  if (cfg.replyToEmail) {
    body.replyTo = { email: cfg.replyToEmail };
  }

  const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': cfg.apiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12_000),
  });

  const rawText = await resp.text();
  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    parsed = null;
  }

  if (!resp.ok) {
    const providerMsg =
      (typeof parsed?.message === 'string' && parsed.message) ||
      rawText.slice(0, 220) ||
      `HTTP ${resp.status}`;
    return {
      delivered: false,
      provider: 'brevo',
      error: `Brevo error (${resp.status}): ${providerMsg}`,
    };
  }

  return {
    delivered: true,
    provider: 'brevo',
    messageId:
      typeof parsed?.messageId === 'string' ? parsed.messageId : 'brevo_accepted',
  };
}

async function sendViaSmtp(
  cfg: ResolvedEmailRuntimeConfig,
  payload: SendEmailPayload,
): Promise<SendEmailResult> {
  if (!cfg.smtpHost) {
    return {
      delivered: false,
      provider: 'smtp',
      error: 'SMTP host is not configured.',
    };
  }
  if (!isSafeExternalSmtpHost(cfg.smtpHost)) {
    return {
      delivered: false,
      provider: 'smtp',
      error: 'Blocked unsafe SMTP host address.',
    };
  }

  const transporter = nodemailer.createTransport({
    host: cfg.smtpHost,
    port: cfg.smtpPort,
    secure: cfg.smtpSecure,
    auth:
      cfg.smtpUser && cfg.smtpPass
        ? { user: cfg.smtpUser, pass: cfg.smtpPass }
        : cfg.smtpUser
          ? { user: cfg.smtpUser, pass: '' }
          : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 12_000,
  });

  const info = await transporter.sendMail({
    from: cfg.fromName ? `"${cfg.fromName}" <${cfg.fromEmail}>` : cfg.fromEmail,
    to: payload.toName
      ? `"${stripHeaderBreaks(payload.toName)}" <${stripHeaderBreaks(payload.toEmail)}>`
      : stripHeaderBreaks(payload.toEmail),
    replyTo: cfg.replyToEmail || undefined,
    subject: stripHeaderBreaks(payload.subject),
    text: payload.text,
    html: payload.html,
  });

  return {
    delivered: true,
    provider: 'smtp',
    messageId: info.messageId || 'smtp_sent',
  };
}

async function dispatchEmail(
  cfg: ResolvedEmailRuntimeConfig,
  payload: SendEmailPayload,
): Promise<SendEmailResult> {
  if (!cfg.fromEmail) {
    return {
      delivered: false,
      provider: cfg.provider,
      error: 'Sender From Email address is not configured.',
    };
  }

  try {
    switch (cfg.provider) {
      case 'sender':
        return await sendViaSenderNet(cfg, payload);
      case 'resend':
        return await sendViaResend(cfg, payload);
      case 'brevo':
        return await sendViaBrevo(cfg, payload);
      case 'smtp':
        return await sendViaSmtp(cfg, payload);
    }
  } catch (err) {
    return {
      delivered: false,
      provider: cfg.provider,
      error:
        err instanceof Error
          ? err.message.slice(0, 260)
          : 'Unexpected email transport failure.',
    };
  }
}

export async function sendTransactionalEmail(
  payload: SendEmailPayload,
): Promise<SendEmailResult> {
  const cfg = await resolveRuntimeConfig();
  if (!cfg.enabled) {
    return {
      delivered: false,
      skipped: true,
      provider: cfg.provider,
    };
  }
  return dispatchEmail(cfg, payload);
}

function buildBrandedEmailHtml(opts: {
  dir: 'rtl' | 'ltr';
  brandName: string;
  heading: string;
  bodyLines: string[];
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote: string;
}): string {
  const safeBrand = escapeHtml(opts.brandName);
  const safeHeading = escapeHtml(opts.heading);
  const safeFooter = escapeHtml(opts.footerNote);
  const safeBody = opts.bodyLines
    .map(
      (line) =>
        `<p style="margin:0 0 14px;color:#334155;font-size:15px;line-height:1.7;">${escapeHtml(line)}</p>`,
    )
    .join('');

  const ctaBlock =
    opts.ctaLabel && opts.ctaUrl
      ? `<div style="margin:24px 0;">
           <a href="${escapeHtml(opts.ctaUrl)}" style="display:inline-block;background:#0071e3;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 24px;border-radius:9999px;">
             ${escapeHtml(opts.ctaLabel)}
           </a>
         </div>
         <p style="margin:0 0 14px;color:#64748b;font-size:12px;word-break:break-all;direction:ltr;text-align:left;">
           ${escapeHtml(opts.ctaUrl)}
         </p>`
      : '';

  return `<!doctype html>
<html dir="${opts.dir}">
  <body style="margin:0;padding:24px;background:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Tahoma,sans-serif;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:18px;overflow:hidden;">
      <div style="padding:20px 28px;border-bottom:1px solid #f1f5f9;background:#fafafa;">
        <span style="font-size:16px;font-weight:700;color:#0f172a;">${safeBrand}</span>
      </div>
      <div style="padding:28px;">
        <h1 style="margin:0 0 16px;font-size:20px;font-weight:700;color:#0f172a;">${safeHeading}</h1>
        ${safeBody}
        ${ctaBlock}
      </div>
      <div style="padding:16px 28px;border-top:1px solid #f1f5f9;background:#fafafa;color:#94a3b8;font-size:12px;line-height:1.6;">
        ${safeFooter}
      </div>
    </div>
  </body>
</html>`;
}

function resolveIsFa(locale?: string | null): boolean {
  return (locale || '').trim().toLowerCase() === 'fa';
}

export async function sendPasswordResetEmail(opts: {
  toEmail: string;
  toName?: string;
  resetUrl: string;
  brandName?: string;
  locale?: string;
}): Promise<SendEmailResult> {
  const isFa = resolveIsFa(opts.locale);
  const brand = stripHeaderBreaks(
    opts.brandName?.trim() || (isFa ? 'برندیار' : 'Brandyar'),
  );
  const greetingName = opts.toName?.trim() || opts.toEmail;

  const html = buildBrandedEmailHtml({
    dir: isFa ? 'rtl' : 'ltr',
    brandName: brand,
    heading: isFa ? 'بازیابی رمز عبور' : 'Reset Your Password',
    bodyLines: isFa
      ? [
          `سلام ${greetingName}، درخواست بازیابی رمز عبور برای حساب شما ثبت شده است.`,
          'برای تنظیم رمز عبور جدید، روی دکمه زیر کلیک کنید (این لینک تا ۲ ساعت معتبر است).',
        ]
      : [
          `Hi ${greetingName}, we received a request to reset your password.`,
          'Click the button below to choose a new password. This link expires in 2 hours.',
        ],
    ctaLabel: isFa ? 'تنظیم رمز عبور جدید' : 'Reset Password',
    ctaUrl: opts.resetUrl,
    footerNote: isFa
      ? 'اگر این درخواست توسط شما ثبت نشده است، این ایمیل را نادیده بگیرید.'
      : 'If you did not request a password reset, you can safely ignore this email.',
  });

  const text = isFa
    ? [
        `${brand} — بازیابی رمز عبور`,
        '',
        'برای تنظیم رمز عبور جدید وارد لینک زیر شوید (معتبر تا ۲ ساعت):',
        opts.resetUrl,
        '',
        'اگر این درخواست توسط شما ثبت نشده است، این پیام را نادیده بگیرید.',
      ].join('\n')
    : [
        `${brand} — Reset Your Password`,
        '',
        'Open the link below to set a new password (expires in 2 hours):',
        opts.resetUrl,
        '',
        'If you did not request this password reset, please ignore this email.',
      ].join('\n');

  return sendTransactionalEmail({
    toEmail: opts.toEmail,
    toName: opts.toName,
    subject: isFa ? `${brand} — بازیابی رمز عبور` : `${brand} — Reset Your Password`,
    text,
    html,
  });
}

export async function sendWorkspaceInviteEmail(opts: {
  toEmail: string;
  inviterName: string;
  workspaceName: string;
  roleLabel: string;
  inviteUrl: string;
  brandName?: string;
  locale?: string;
}): Promise<SendEmailResult> {
  const isFa = resolveIsFa(opts.locale);
  const brand = stripHeaderBreaks(
    opts.brandName?.trim() || (isFa ? 'برندیار' : 'Brandyar'),
  );
  const cleanWorkspace = stripHeaderBreaks(opts.workspaceName);

  const html = buildBrandedEmailHtml({
    dir: isFa ? 'rtl' : 'ltr',
    brandName: brand,
    heading: isFa
      ? `دعوت به فضای کاری ${opts.workspaceName}`
      : `You're invited to ${opts.workspaceName}`,
    bodyLines: isFa
      ? [
          `${opts.inviterName} شما را با نقش «${opts.roleLabel}» به فضای کاری «${opts.workspaceName}» دعوت کرده است.`,
          'برای پذیرش دعوت‌نامه و ورود به حساب خود، روی دکمه زیر کلیک کنید (این دعوت‌نامه تا ۷ روز معتبر است).',
        ]
      : [
          `${opts.inviterName} invited you to join "${opts.workspaceName}" as ${opts.roleLabel}.`,
          'Click the button below to accept your invitation and set up access. This link expires in 7 days.',
        ],
    ctaLabel: isFa ? 'پذیرش دعوت‌نامه' : 'Accept Invitation',
    ctaUrl: opts.inviteUrl,
    footerNote: isFa
      ? 'این ایمیل به‌صورت خودکار ارسال شده است.'
      : 'This invitation was sent automatically and expires in 7 days.',
  });

  const text = isFa
    ? [
        `${brand} — دعوت به فضای کاری ${cleanWorkspace}`,
        '',
        `${opts.inviterName} شما را با نقش ${opts.roleLabel} به فضای کاری ${cleanWorkspace} دعوت کرده است.`,
        `لینک پذیرش دعوت‌نامه: ${opts.inviteUrl}`,
      ].join('\n')
    : [
        `${brand} — Invitation to ${cleanWorkspace}`,
        '',
        `${opts.inviterName} invited you to join "${cleanWorkspace}" as ${opts.roleLabel}.`,
        `Accept invitation: ${opts.inviteUrl}`,
      ].join('\n');

  return sendTransactionalEmail({
    toEmail: opts.toEmail,
    subject: isFa
      ? `${brand} — دعوت به فضای کاری ${cleanWorkspace}`
      : `${brand} — You are invited to ${cleanWorkspace}`,
    text,
    html,
  });
}

export async function sendWelcomeEmail(opts: {
  toEmail: string;
  fullName: string;
  workspaceName: string;
  appUrl?: string;
  locale?: string;
  brandName?: string;
}): Promise<SendEmailResult> {
  const isFa = resolveIsFa(opts.locale);
  const brand = stripHeaderBreaks(
    opts.brandName?.trim() || (isFa ? 'برندیار' : 'Brandyar'),
  );
  const cleanWorkspace = stripHeaderBreaks(opts.workspaceName);

  const html = buildBrandedEmailHtml({
    dir: isFa ? 'rtl' : 'ltr',
    brandName: brand,
    heading: isFa
      ? `به ${opts.workspaceName} خوش آمدید`
      : `Welcome to ${opts.workspaceName}`,
    bodyLines: isFa
      ? [
          `سلام ${opts.fullName}، حساب کاربری و فضای کاری «${opts.workspaceName}» با موفقیت آماده شد.`,
          'اکنون می‌توانید مشتریان، سفارش‌ها، پروژه‌ها، موجودی و فاکتورهای چندارزی خود را از یک پنل یکپارچه مدیریت کنید.',
        ]
      : [
          `Hi ${opts.fullName}, your workspace "${opts.workspaceName}" is ready.`,
          'You can now manage customers, orders, projects, inventory, and multi-currency invoicing from one unified workspace.',
        ],
    ctaLabel: opts.appUrl ? (isFa ? 'ورود به فضای کاری' : 'Open Workspace') : undefined,
    ctaUrl: opts.appUrl,
    footerNote: isFa
      ? 'خوشحالیم که برندیار را انتخاب کردید.'
      : 'Thank you for choosing Brandyar for your business operations.',
  });

  const text = isFa
    ? [
        `${brand} — خوش‌آمدگویی`,
        `سلام ${opts.fullName}، فضای کاری «${cleanWorkspace}» آماده است.`,
        opts.appUrl ? `ورود به برنامه: ${opts.appUrl}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    : [
        `${brand} — Welcome`,
        `Hi ${opts.fullName}, your workspace "${cleanWorkspace}" is ready.`,
        opts.appUrl ? `Open workspace: ${opts.appUrl}` : '',
      ]
        .filter(Boolean)
        .join('\n');

  return sendTransactionalEmail({
    toEmail: opts.toEmail,
    toName: opts.fullName,
    subject: isFa
      ? `خوش آمدید — ${cleanWorkspace}`
      : `Welcome to ${cleanWorkspace} on ${brand}`,
    text,
    html,
  });
}

export async function sendInvoiceIssuedEmail(opts: {
  toEmail: string;
  customerName: string;
  invoiceNumber: string;
  totalFormatted: string;
  dueDateText?: string | null;
  payUrl?: string | null;
  workspaceName: string;
  locale?: string;
}): Promise<SendEmailResult> {
  const isFa = resolveIsFa(opts.locale);
  const brand = stripHeaderBreaks(opts.workspaceName);
  const cleanNum = stripHeaderBreaks(opts.invoiceNumber);

  const bodyLines = isFa
    ? [
        `سلام ${opts.customerName}، فاکتور شماره ${cleanNum} به مبلغ ${opts.totalFormatted} از طرف «${opts.workspaceName}» صادر شد.`,
        ...(opts.dueDateText ? [`سررسید پرداخت: ${opts.dueDateText}`] : []),
        ...(opts.payUrl
          ? ['برای مشاهده جزئیات و پرداخت آنلاین، روی دکمه زیر کلیک کنید:']
          : ['برای هماهنگی پرداخت با تیم مالی ما در ارتباط باشید.']),
      ]
    : [
        `Hello ${opts.customerName}, invoice ${cleanNum} for ${opts.totalFormatted} has been issued by ${opts.workspaceName}.`,
        ...(opts.dueDateText ? [`Due date: ${opts.dueDateText}`] : []),
        ...(opts.payUrl
          ? ['You can review and pay this invoice online using the secure link below:']
          : ['Please refer to the billing details in your customer portal or contact our team.']),
      ];

  const html = buildBrandedEmailHtml({
    dir: isFa ? 'rtl' : 'ltr',
    brandName: brand,
    heading: isFa ? `فاکتور ${cleanNum}` : `Invoice ${cleanNum}`,
    bodyLines,
    ctaLabel: opts.payUrl
      ? isFa
        ? 'مشاهده و پرداخت آنلاین فاکتور'
        : 'View & Pay Invoice'
      : undefined,
    ctaUrl: opts.payUrl || undefined,
    footerNote: isFa
      ? `ارسال‌شده از طرف ${opts.workspaceName}`
      : `Issued by ${opts.workspaceName}`,
  });

  const text = isFa
    ? [
        `${brand} — فاکتور ${cleanNum}`,
        `مبلغ: ${opts.totalFormatted}`,
        opts.dueDateText ? `سررسید: ${opts.dueDateText}` : '',
        opts.payUrl ? `لینک پرداخت آنلاین: ${opts.payUrl}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    : [
        `${brand} — Invoice ${cleanNum}`,
        `Amount: ${opts.totalFormatted}`,
        opts.dueDateText ? `Due date: ${opts.dueDateText}` : '',
        opts.payUrl ? `Pay online: ${opts.payUrl}` : '',
      ]
        .filter(Boolean)
        .join('\n');

  return sendTransactionalEmail({
    toEmail: opts.toEmail,
    toName: opts.customerName,
    subject: isFa
      ? `${brand} — فاکتور ${cleanNum} (${opts.totalFormatted})`
      : `Invoice ${cleanNum} from ${brand} (${opts.totalFormatted})`,
    text,
    html,
  });
}

export async function sendPaymentReceiptEmail(opts: {
  toEmail: string;
  customerName: string;
  invoiceNumber: string;
  paidFormatted: string;
  reference: string;
  workspaceName: string;
  locale?: string;
}): Promise<SendEmailResult> {
  const isFa = resolveIsFa(opts.locale);
  const brand = stripHeaderBreaks(opts.workspaceName);
  const cleanNum = stripHeaderBreaks(opts.invoiceNumber);

  const html = buildBrandedEmailHtml({
    dir: isFa ? 'rtl' : 'ltr',
    brandName: brand,
    heading: isFa ? `رسید پرداخت فاکتور ${cleanNum}` : `Payment Receipt · ${cleanNum}`,
    bodyLines: isFa
      ? [
          `سلام ${opts.customerName}، پرداخت شما به مبلغ ${opts.paidFormatted} بابت فاکتور ${cleanNum} با موفقیت ثبت شد.`,
          `کد پیگیری تراکنش: ${opts.reference}`,
        ]
      : [
          `Hello ${opts.customerName}, we have received your payment of ${opts.paidFormatted} for invoice ${cleanNum}.`,
          `Transaction reference: ${opts.reference}`,
        ],
    footerNote: isFa
      ? `با سپاس از همکاری شما · ${opts.workspaceName}`
      : `Thank you for your payment · ${opts.workspaceName}`,
  });

  const text = isFa
    ? [
        `${brand} — رسید پرداخت فاکتور ${cleanNum}`,
        `مبلغ دریافتی: ${opts.paidFormatted}`,
        `کد پیگیری: ${opts.reference}`,
      ].join('\n')
    : [
        `${brand} — Payment Receipt for ${cleanNum}`,
        `Amount paid: ${opts.paidFormatted}`,
        `Reference: ${opts.reference}`,
      ].join('\n');

  return sendTransactionalEmail({
    toEmail: opts.toEmail,
    toName: opts.customerName,
    subject: isFa
      ? `رسید پرداخت فاکتور ${cleanNum} — ${brand}`
      : `Payment Receipt for Invoice ${cleanNum} — ${brand}`,
    text,
    html,
  });
}

export async function sendQuoteSentEmail(opts: {
  toEmail: string;
  customerName: string;
  quoteNumber: string;
  totalFormatted: string;
  validUntilText?: string | null;
  workspaceName: string;
  locale?: string;
}): Promise<SendEmailResult> {
  const isFa = resolveIsFa(opts.locale);
  const brand = stripHeaderBreaks(opts.workspaceName);
  const cleanNum = stripHeaderBreaks(opts.quoteNumber);

  const html = buildBrandedEmailHtml({
    dir: isFa ? 'rtl' : 'ltr',
    brandName: brand,
    heading: isFa ? `پیش‌فاکتور ${cleanNum}` : `Proposal & Quote ${cleanNum}`,
    bodyLines: isFa
      ? [
          `سلام ${opts.customerName}، پیش‌فاکتور شماره ${cleanNum} به مبلغ ${opts.totalFormatted} از طرف «${opts.workspaceName}» برای شما ارسال شد.`,
          ...(opts.validUntilText ? [`اعتبار پیش‌فاکتور تا: ${opts.validUntilText}`] : []),
        ]
      : [
          `Hello ${opts.customerName}, quote ${cleanNum} totaling ${opts.totalFormatted} has been shared with you by ${opts.workspaceName}.`,
          ...(opts.validUntilText ? [`Valid until: ${opts.validUntilText}`] : []),
        ],
    footerNote: isFa
      ? `برای تأیید یا پرسش، پاسخ همین ایمیل را ارسال کنید · ${opts.workspaceName}`
      : `Reply to this email with any questions · ${opts.workspaceName}`,
  });

  const text = isFa
    ? [
        `${brand} — پیش‌فاکتور ${cleanNum}`,
        `مبلغ کل: ${opts.totalFormatted}`,
        opts.validUntilText ? `تاریخ اعتبار: ${opts.validUntilText}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    : [
        `${brand} — Quote ${cleanNum}`,
        `Total: ${opts.totalFormatted}`,
        opts.validUntilText ? `Valid until: ${opts.validUntilText}` : '',
      ]
        .filter(Boolean)
        .join('\n');

  return sendTransactionalEmail({
    toEmail: opts.toEmail,
    toName: opts.customerName,
    subject: isFa
      ? `${brand} — پیش‌فاکتور ${cleanNum} (${opts.totalFormatted})`
      : `Quote ${cleanNum} from ${brand} (${opts.totalFormatted})`,
    text,
    html,
  });
}

export async function sendPlatformTestEmail(
  auth: AuthContext,
  toEmail: string,
  ipAddress: string | null,
): Promise<{
  ok: boolean;
  provider: EmailProviderKind;
  messageId?: string;
  error?: string;
  settings: PlatformEmailSettingsView;
}> {
  const cfg = await resolveRuntimeConfig();
  const cleanTarget = stripHeaderBreaks(toEmail).toLowerCase();

  const html = buildBrandedEmailHtml({
    dir: 'rtl',
    brandName: cfg.fromName || 'Brandyar',
    heading: 'اتصال سرویس ایمیل با موفقیت انجام شد ✓',
    bodyLines: [
      `این یک ایمیل آزمایشی از پنل مدیریت پلتفرم (${cfg.fromName}) است.`,
      `سرویس فعال: ${cfg.provider.toUpperCase()} — ارسال‌شده توسط ${auth.fullName} (${auth.email}).`,
      'Your transactional email provider is connected and ready to deliver password resets and workspace invitations.',
    ],
    footerNote: `Sent via ${cfg.provider.toUpperCase()} at ${new Date().toISOString()}`,
  });

  const text = [
    `${cfg.fromName} — Test Email`,
    `Provider: ${cfg.provider.toUpperCase()}`,
    `Triggered by: ${auth.fullName} (${auth.email})`,
    'Your transactional email delivery is working properly.',
  ].join('\n');

  // Allow testing even before toggling "enabled = true" so Super Admin can verify credentials safely first!
  const result = await dispatchEmail(cfg, {
    toEmail: cleanTarget,
    toName: auth.fullName,
    subject: `${cfg.fromName} — ایمیل آزمایشی اتصال سرویس | Test Email`,
    text,
    html,
  });

  const statusText = result.delivered ? 'ok' : 'error';
  const summaryMessage = result.delivered
    ? `Sent to ${cleanTarget} (${result.messageId || 'ok'})`
    : (result.error || 'Email test failed.').slice(0, 260);

  const [updated] = await db
    .update(platformEmailSettings)
    .set({
      lastTestedAt: new Date(),
      lastTestStatus: statusText,
      lastTestMessage: summaryMessage,
      updatedAt: new Date(),
    })
    .where(eq(platformEmailSettings.id, 'default'))
    .returning();

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'platform.email_settings.tested',
    entityType: 'platform_email_settings',
    entityId: 'default',
    afterJson: {
      provider: cfg.provider,
      toEmail: cleanTarget,
      delivered: result.delivered,
      error: result.error || null,
    },
    ipAddress,
  });

  return {
    ok: result.delivered,
    provider: cfg.provider,
    messageId: result.messageId,
    error: result.error,
    settings: toView(updated),
  };
}
