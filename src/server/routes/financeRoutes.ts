import type express from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../auth.ts';
import { isDesktopEdition } from '../edition.ts';
import { assertInvoiceAccess } from '../dataScope.ts';
import { recordAuditLog } from '../platformService.ts';
import { requireAnyPermission, requirePermission } from '../rbac.ts';
import { getWorkspaceState, recordInvoicePaymentTransactional } from '../workspaceService.ts';
import {
  getWorkspaceFxRates,
  syncLiveWorkspaceFxRates,
  upsertWorkspaceFxRates,
} from '../fxService.ts';
import {
  generatePeppolUblXml,
  generateZatcaEInvoice,
  loadInvoiceForEInvoice,
  sanitizeFilenamePart,
} from '../eInvoiceService.ts';
import {
  completeSandboxInvoicePayment,
  createOrGetInvoicePaymentLink,
  getPublicInvoicePayDetails,
  initiatePublicInvoiceCheckout,
  sendInvoiceEmailToCustomer,
  verifyPublicInvoiceCallback,
} from '../invoicePaymentLinkService.ts';
import { createRateLimiter } from '../rateLimit.ts';
import {
  convertQuoteToInvoiceTransactional,
  convertQuoteToOrderTransactional,
  createExpenseRecord,
  createLedgerAccountRecord,
  createManualInvoiceTransactional,
  createQuoteRecord,
  createRecurringInvoiceRecord,
  deleteExpenseRecord,
  deleteRecurringInvoiceRecord,
  issueCreditNoteTransactional,
  recordPartialInvoicePaymentTransactional,
  runDueRecurringInvoicesTransactional,
  runRecurringInvoiceNowTransactional,
  updateExpenseStatusTransactional,
  updateQuoteDetailsRecord,
  updateQuoteStatusRecord,
  updateRecurringInvoiceStatusRecord,
} from '../financeService.ts';
import {
  createVendorBillRecord,
  recordVendorBillPaymentTransactional,
} from '../procurementService.ts';
import { notifyWorkspaceMembers } from '../notificationsService.ts';
import { dispatchWorkspaceWorkflowEvent } from '../growthAndOpsService.ts';
import type { CurrencyCode, PaymentMethod, RecurringFrequency } from '../../types/os.ts';
import { getClientIp, getOriginUrl } from './shared.ts';

const fxSyncRateLimit = createRateLimiter({
  bucket: 'workspace_fx_sync',
  windowMs: 10 * 60 * 1000,
  maxRequests: 15,
  message: 'Too many FX rate sync requests. Please wait a few minutes before syncing again.',
});

const fxRateNumberSchema = z.number().finite().positive().max(100_000_000);

const updateFxRatesSchema = z.object({
  rates: z
    .object({
      USD: fxRateNumberSchema.optional(),
      EUR: fxRateNumberSchema.optional(),
      GBP: fxRateNumberSchema.optional(),
      AED: fxRateNumberSchema.optional(),
      SAR: fxRateNumberSchema.optional(),
      TRY: fxRateNumberSchema.optional(),
      CAD: fxRateNumberSchema.optional(),
      AUD: fxRateNumberSchema.optional(),
      IRT: fxRateNumberSchema.optional(),
    })
    .strict(),
});

const createLedgerAccountSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(16)
    .regex(/^[A-Za-z0-9_-]+$/),
  nameFa: z.string().trim().min(2).max(140),
  nameEn: z.string().trim().min(2).max(140),
  type: z.enum(['asset', 'liability', 'equity', 'revenue', 'expense']),
});

const createQuoteSchema = z.object({
  partyId: z.string().trim().min(1).max(80),
  ownerUserId: z.string().trim().max(80).nullable().optional(),
  lines: z
    .array(
      z.object({
        description: z.string().trim().min(1).max(240),
        quantity: z.number().int().min(1).max(10000),
        unitPriceUsd: z.number().finite().min(0.01).max(100_000_000),
        itemId: z.string().trim().max(80).optional(),
      }),
    )
    .min(1),
  validUntil: z.string().max(64).optional(),
  notes: z.string().max(1500).optional(),
});

const createManualInvoiceSchema = z.object({
  partyId: z.string().trim().min(1).max(80),
  ownerUserId: z.string().trim().max(80).nullable().optional(),
  lines: z
    .array(
      z.object({
        description: z.string().trim().min(1).max(240),
        quantity: z.number().int().min(1).max(10000),
        unitPriceUsd: z.number().finite().min(0.01).max(100_000_000),
        itemId: z.string().trim().max(80).optional(),
      }),
    )
    .min(1),
  dueDate: z.string().max(64).optional(),
  notes: z.string().max(1500).optional(),
  markPaidImmediately: z.boolean().optional(),
});

const updateQuoteSchema = z.object({
  status: z.enum(['draft', 'sent', 'accepted', 'declined']).optional(),
  partyId: z.string().trim().min(1).max(80).optional(),
  lines: z
    .array(
      z.object({
        description: z.string().trim().min(1).max(240),
        quantity: z.number().int().min(1).max(10000),
        unitPriceUsd: z.number().finite().min(0.01).max(100_000_000),
        itemId: z.string().trim().max(80).optional(),
      }),
    )
    .min(1)
    .optional(),
  validUntil: z.string().max(64).optional(),
  notes: z.string().max(1500).optional(),
});

const recordPartialPaymentSchema = z.object({
  amountUsd: z.number().finite().positive().max(100_000_000),
  method: z.enum(['bank_transfer', 'card', 'cash', 'check']).default('bank_transfer'),
  reference: z.string().trim().max(120).optional(),
  note: z.string().trim().max(500).optional(),
});

const createExpenseSchema = z.object({
  vendorName: z.string().trim().min(2).max(140),
  description: z.string().trim().min(2).max(500),
  accountCode: z.string().trim().min(2).max(16),
  projectId: z.string().trim().max(80).nullable().optional(),
  amountUsd: z.number().finite().positive().max(100_000_000),
  expenseDate: z.string().max(64).optional(),
  receiptRef: z.string().trim().max(120).optional(),
  approveImmediately: z.boolean().optional(),
});

const expenseDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
});

const issueCreditNoteSchema = z
  .object({
    fullCredit: z.boolean().optional(),
    amountUsd: z.number().finite().positive().max(100_000_000).optional(),
    reason: z.string().trim().min(2).max(500),
  })
  .refine((v) => v.fullCredit || (typeof v.amountUsd === 'number' && v.amountUsd > 0), {
    message: 'Credit amount or full credit selection is required.',
  });

const createRecurringInvoiceSchema = z.object({
  title: z.string().trim().min(2).max(160),
  partyId: z.string().trim().min(1).max(80),
  frequency: z.enum(['weekly', 'monthly', 'quarterly', 'annual']),
  lines: z
    .array(
      z.object({
        description: z.string().trim().min(1).max(240),
        quantity: z.number().int().min(1).max(10000),
        unitPriceUsd: z.number().finite().min(0.01).max(100_000_000),
        itemId: z.string().trim().max(80).optional(),
      }),
    )
    .min(1),
  nextRunDate: z.string().max(64).optional(),
  endDate: z.string().max(64).optional(),
  notes: z.string().max(1500).optional(),
});

const updateRecurringStatusSchema = z.object({
  status: z.enum(['active', 'paused']),
});

const createVendorBillSchema = z.object({
  vendorId: z.string().trim().max(80).optional(),
  purchaseOrderId: z.string().trim().max(80).optional(),
  subtotalUsd: z.number().finite().min(0).max(100_000_000).optional(),
  dueDate: z.string().max(64).optional(),
  notes: z.string().max(1500).optional(),
});

const recordVendorBillPaymentSchema = z.object({
  amountUsd: z.number().finite().positive().max(100_000_000),
  method: z.enum(['bank_transfer', 'card', 'cash', 'check']).default('bank_transfer'),
  reference: z.string().trim().max(120).optional(),
  note: z.string().trim().max(400).optional(),
});

export function registerFinanceRoutes(app: express.Express) {
  app.post(
    '/api/workspace/invoices/:invoiceId/pay',
    requireAuth,
    requirePermission('finance:pay'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await recordInvoicePaymentTransactional(
          req.auth!.workspaceId,
          String(req.params.invoiceId),
          req.auth!,
        );
        await recordAuditLog({
          organizationId: req.auth!.organizationId,
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorEmail: req.auth!.email,
          actorName: req.auth!.fullName,
          action: 'finance.invoice.paid',
          entityType: 'invoice',
          entityId: String(req.params.invoiceId),
          ipAddress: getClientIp(req),
        });
        void notifyWorkspaceMembers({
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorName: req.auth!.fullName,
          category: 'finance',
          titleFa: 'فاکتور تسویه شد',
          titleEn: 'Invoice settled',
          bodyFa: `${req.auth!.fullName} پرداخت کامل فاکتور را در دفتر مالی ثبت کرد.`,
          bodyEn: `${req.auth!.fullName} recorded full settlement for an invoice.`,
          linkSection: 'finance',
        }).catch(() => undefined);
        void dispatchWorkspaceWorkflowEvent(
          req.auth!.workspaceId,
          'invoice.paid',
          { invoiceId: String(req.params.invoiceId) },
          req.auth!.fullName,
        ).catch(() => undefined);
        res.json(result);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to record invoice payment.';
        if (msg.startsWith('Access denied:')) {
          res.status(403).json({ error: msg });
          return;
        }
        console.error('Invoice payment error:', err);
        res.status(500).json({ error: 'Failed to record invoice payment.' });
      }
    },
  );

  // --- Standalone Manual Invoice Creation ---
  app.post(
    '/api/workspace/finance/invoices',
    requireAuth,
    requireAnyPermission('finance:pay', 'sales:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createManualInvoiceSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid invoice fields.' });
        return;
      }
      if (
        parsed.data.markPaidImmediately &&
        !req.auth!.permissions.includes('finance:pay')
      ) {
        res.status(403).json({
          error: 'Insufficient permissions: requires finance:pay to mark paid immediately.',
        });
        return;
      }
      try {
        const result = await createManualInvoiceTransactional(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        if (parsed.data.markPaidImmediately) {
          void dispatchWorkspaceWorkflowEvent(
            req.auth!.workspaceId,
            'invoice.paid',
            { partyId: parsed.data.partyId },
            req.auth!.fullName,
          ).catch(() => undefined);
        }
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to issue invoice.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  // --- Partial Payments, Quotes, Expenses, Chart of Accounts ---
  app.post(
    '/api/workspace/invoices/:invoiceId/payments',
    requireAuth,
    requirePermission('finance:pay'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = recordPartialPaymentSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid payment payload.' });
        return;
      }
      try {
        const result = await recordPartialInvoicePaymentTransactional(
          req.auth!,
          String(req.params.invoiceId),
          parsed.data,
          getClientIp(req),
        );
        void dispatchWorkspaceWorkflowEvent(
          req.auth!.workspaceId,
          'invoice.paid',
          { invoiceId: String(req.params.invoiceId), amountUsd: parsed.data.amountUsd },
          req.auth!.fullName,
        ).catch(() => undefined);
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to record payment.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/finance/accounts',
    requireAuth,
    requirePermission('finance:pay'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createLedgerAccountSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid account fields.' });
        return;
      }
      try {
        const state = await createLedgerAccountRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create account.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/finance/quotes',
    requireAuth,
    requirePermission('sales:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createQuoteSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid quote fields.' });
        return;
      }
      try {
        const state = await createQuoteRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create quote.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/finance/quotes/:quoteId',
    requireAuth,
    requirePermission('sales:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = updateQuoteSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid quote update payload.' });
        return;
      }
      try {
        const isStatusOnly =
          Boolean(parsed.data.status) &&
          !parsed.data.lines &&
          parsed.data.partyId === undefined &&
          parsed.data.validUntil === undefined &&
          parsed.data.notes === undefined;
        const state = isStatusOnly
          ? await updateQuoteStatusRecord(
              req.auth!,
              String(req.params.quoteId),
              parsed.data.status!,
              getClientIp(req),
            )
          : await updateQuoteDetailsRecord(
              req.auth!,
              String(req.params.quoteId),
              parsed.data,
              getClientIp(req),
            );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update quote.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/finance/quotes/:quoteId/convert-order',
    requireAuth,
    requirePermission('sales:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await convertQuoteToOrderTransactional(
          req.auth!,
          String(req.params.quoteId),
          getClientIp(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to convert quote to order.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/finance/quotes/:quoteId/convert',
    requireAuth,
    requirePermission('sales:confirm'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await convertQuoteToInvoiceTransactional(
          req.auth!,
          String(req.params.quoteId),
          getClientIp(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to convert quote.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/finance/expenses',
    requireAuth,
    requireAnyPermission('finance:pay', 'sales:confirm'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createExpenseSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid expense fields.' });
        return;
      }
      try {
        const result = await createExpenseRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to record expense.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/finance/expenses/:expenseId/decision',
    requireAuth,
    requirePermission('finance:pay'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = expenseDecisionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid expense decision.' });
        return;
      }
      try {
        const result = await updateExpenseStatusTransactional(
          req.auth!,
          String(req.params.expenseId),
          parsed.data.decision,
          getClientIp(req),
        );
        void notifyWorkspaceMembers({
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorName: req.auth!.fullName,
          category: 'finance',
          titleFa:
            parsed.data.decision === 'approved'
              ? 'هزینه مالی تأیید شد'
              : 'هزینه مالی رد شد',
          titleEn:
            parsed.data.decision === 'approved'
              ? 'Expense approved'
              : 'Expense rejected',
          bodyFa: `${req.auth!.fullName} وضعیت درخواست هزینه را به «${parsed.data.decision === 'approved' ? 'تأیید شده' : 'رد شده'}» تغییر داد.`,
          bodyEn: `${req.auth!.fullName} marked an expense as ${parsed.data.decision}.`,
          linkSection: 'finance',
        }).catch(() => undefined);
        res.json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update expense.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/finance/expenses/:expenseId',
    requireAuth,
    requirePermission('finance:pay'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteExpenseRecord(
          req.auth!,
          String(req.params.expenseId),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to delete expense.';
        res.status(400).json({ error: msg });
      }
    },
  );

  // --- Credit Notes & Refunds, Recurring Invoices ---
  app.post(
    '/api/workspace/invoices/:invoiceId/credit-notes',
    requireAuth,
    requirePermission('finance:pay'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = issueCreditNoteSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid credit note payload.' });
        return;
      }
      try {
        const result = await issueCreditNoteTransactional(
          req.auth!,
          String(req.params.invoiceId),
          parsed.data,
          getClientIp(req),
        );
        void notifyWorkspaceMembers({
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorName: req.auth!.fullName,
          category: 'finance',
          titleFa: 'اعلامیه بستانکار / بازپرداخت ثبت شد',
          titleEn: 'Credit note issued',
          bodyFa: `${req.auth!.fullName} اعلامیه بستانکار و سند برگشتی فاکتور را در دفتر کل ثبت کرد.`,
          bodyEn: `${req.auth!.fullName} issued a credit note with a reversing ledger entry.`,
          linkSection: 'finance',
        }).catch(() => undefined);
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to issue credit note.';
        res.status(msg.startsWith('Access denied:') ? 403 : 400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/finance/recurring',
    requireAuth,
    requirePermission('sales:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createRecurringInvoiceSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid recurring invoice fields.' });
        return;
      }
      try {
        const state = await createRecurringInvoiceRecord(
          req.auth!,
          {
            ...parsed.data,
            frequency: parsed.data.frequency as RecurringFrequency,
          },
          getClientIp(req),
        );
        res.status(201).json({ state });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to create recurring invoice schedule.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.patch(
    '/api/workspace/finance/recurring/:scheduleId',
    requireAuth,
    requirePermission('sales:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = updateRecurringStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid recurring status.' });
        return;
      }
      try {
        const state = await updateRecurringInvoiceStatusRecord(
          req.auth!,
          String(req.params.scheduleId),
          parsed.data.status,
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to update recurring schedule.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.delete(
    '/api/workspace/finance/recurring/:scheduleId',
    requireAuth,
    requirePermission('sales:write'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await deleteRecurringInvoiceRecord(
          req.auth!,
          String(req.params.scheduleId),
          getClientIp(req),
        );
        res.json({ state });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to delete recurring schedule.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/finance/recurring/run-due',
    requireAuth,
    requirePermission('sales:confirm'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await runDueRecurringInvoicesTransactional(
          req.auth!,
          getClientIp(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to run due recurring invoices.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/finance/recurring/:scheduleId/run',
    requireAuth,
    requirePermission('sales:confirm'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await runRecurringInvoiceNowTransactional(
          req.auth!,
          String(req.params.scheduleId),
          getClientIp(req),
        );
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to generate recurring invoice.';
        res.status(400).json({ error: msg });
      }
    },
  );

  // --- Vendor Bills & Accounts Payable ---
  app.post(
    '/api/workspace/finance/vendor-bills',
    requireAuth,
    requireAnyPermission('finance:pay', 'inventory:write'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createVendorBillSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid vendor bill payload.' });
        return;
      }
      try {
        const result = await createVendorBillRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        void notifyWorkspaceMembers({
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorName: req.auth!.fullName,
          category: 'finance',
          titleFa: 'فاکتور خرید تأمین‌کننده ثبت شد',
          titleEn: 'Vendor bill recorded',
          bodyFa: `${req.auth!.fullName} یک فاکتور خرید و سند بدهی حساب‌های پرداختنی ثبت کرد.`,
          bodyEn: `${req.auth!.fullName} recorded a vendor bill with an AP ledger posting.`,
          linkSection: 'finance',
        }).catch(() => undefined);
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to create vendor bill.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/finance/vendor-bills/:billId/payments',
    requireAuth,
    requirePermission('finance:pay'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = recordVendorBillPaymentSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid vendor bill payment payload.' });
        return;
      }
      try {
        const result = await recordVendorBillPaymentTransactional(
          req.auth!,
          String(req.params.billId),
          {
            ...parsed.data,
            method: parsed.data.method as PaymentMethod,
          },
          getClientIp(req),
        );
        void notifyWorkspaceMembers({
          workspaceId: req.auth!.workspaceId,
          actorUserId: req.auth!.userId,
          actorName: req.auth!.fullName,
          category: 'finance',
          titleFa: 'پرداخت بابت فاکتور خرید ثبت شد',
          titleEn: 'Vendor bill payment recorded',
          bodyFa: `${req.auth!.fullName} پرداخت حساب‌های پرداختنی را در دفتر کل ثبت کرد.`,
          bodyEn: `${req.auth!.fullName} recorded a vendor bill AP payment.`,
          linkSection: 'finance',
        }).catch(() => undefined);
        res.status(201).json(result);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Failed to record vendor bill payment.';
        res.status(400).json({ error: msg });
      }
    },
  );

  // ── Multi-Currency & Live FX Rates ──────────────────────────────────────────
  app.get(
    '/api/workspace/fx-rates',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const snapshot = await getWorkspaceFxRates(req.auth!.workspaceId);
        res.json(snapshot);
      } catch (err) {
        console.error('[fx] load failed:', err);
        res.status(500).json({ error: 'Unable to load workspace FX rates.' });
      }
    },
  );

  app.put(
    '/api/workspace/fx-rates',
    requireAuth,
    requireAnyPermission('settings:manage', 'finance:pay'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = updateFxRatesSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid exchange rates payload.' });
        return;
      }
      try {
        const snapshot = await upsertWorkspaceFxRates(
          req.auth!,
          parsed.data.rates as Partial<Record<CurrencyCode, number>>,
          getClientIp(req),
        );
        const state = await getWorkspaceState(req.auth!.workspaceId);
        res.json({ ...snapshot, state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to update FX rates.';
        res.status(400).json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/fx-rates/sync',
    requireAuth,
    requireAnyPermission('settings:manage', 'finance:pay'),
    fxSyncRateLimit,
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await syncLiveWorkspaceFxRates(
          req.auth!,
          getClientIp(req),
        );
        const state = await getWorkspaceState(req.auth!.workspaceId);
        res.json({ ...result, state });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Live FX rate sync failed.';
        res.status(502).json({ error: msg });
      }
    },
  );

  // ── Global E-Invoicing Exporters (Peppol BIS 3.0 UBL 2.1 & ZATCA TLV/XML) ──
  app.get(
    '/api/workspace/finance/invoices/:invoiceId/einvoice/peppol',
    requireAuth,
    requirePermission('finance:read'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const invoiceId = String(req.params.invoiceId);
        await assertInvoiceAccess(req.auth!.workspaceId, req.auth!, invoiceId);
        const ctx = await loadInvoiceForEInvoice(
          req.auth!.workspaceId,
          invoiceId,
        );
        const xml = generatePeppolUblXml(ctx);
        const safeNum = sanitizeFilenamePart(ctx.invoiceNumber);
        res.setHeader('Content-Type', 'application/xml; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="peppol-${safeNum}.xml"`,
        );
        res.send(xml);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to export Peppol XML.';
        res
          .status(
            msg.startsWith('Access denied:')
              ? 403
              : msg.includes('not found')
                ? 404
                : 400,
          )
          .json({ error: msg });
      }
    },
  );

  app.get(
    '/api/workspace/finance/invoices/:invoiceId/einvoice/zatca',
    requireAuth,
    requirePermission('finance:read'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const invoiceId = String(req.params.invoiceId);
        await assertInvoiceAccess(req.auth!.workspaceId, req.auth!, invoiceId);
        const ctx = await loadInvoiceForEInvoice(
          req.auth!.workspaceId,
          invoiceId,
        );
        const payload = generateZatcaEInvoice(ctx);
        if (String(req.query.download || '') === '1') {
          const safeNum = sanitizeFilenamePart(ctx.invoiceNumber);
          res.setHeader('Content-Type', 'application/xml; charset=utf-8');
          res.setHeader(
            'Content-Disposition',
            `attachment; filename="zatca-${safeNum}.xml"`,
          );
          res.send(payload.xml);
          return;
        }
        res.json(payload);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to generate ZATCA e-invoice.';
        res
          .status(
            msg.startsWith('Access denied:')
              ? 403
              : msg.includes('not found')
                ? 404
                : 400,
          )
          .json({ error: msg });
      }
    },
  );

  // ── Customer Invoice Direct Payment Links (Cloud-only, Business Store Gateways) ──
  app.post(
    '/api/workspace/finance/invoices/:invoiceId/payment-link',
    requireAuth,
    requirePermission('finance:read'),
    async (req: AuthenticatedRequest, res) => {
      if (isDesktopEdition()) {
        res.status(403).json({
          error:
            'Online invoice payment links require Brandyar Cloud edition.',
          code: 'CLOUD_EDITION_REQUIRED',
        });
        return;
      }
      const parsed = z
        .object({
          provider: z.enum(['stripe', 'zarinpal', 'zibal']).optional(),
        })
        .safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid payment link parameters.' });
        return;
      }
      try {
        const invoiceId = String(req.params.invoiceId);
        await assertInvoiceAccess(req.auth!.workspaceId, req.auth!, invoiceId);
        const link = await createOrGetInvoicePaymentLink(
          req.auth!,
          invoiceId,
          parsed.data,
          getOriginUrl(req),
          getClientIp(req),
        );
        res.status(201).json(link);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to create invoice payment link.';
        res
          .status(
            msg.startsWith('Access denied:') || msg.includes('Brandyar Cloud')
              ? 403
              : msg.includes('not found')
                ? 404
                : 400,
          )
          .json({ error: msg });
      }
    },
  );

  app.post(
    '/api/workspace/finance/invoices/:invoiceId/send-email',
    requireAuth,
    requirePermission('finance:read'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const invoiceId = String(req.params.invoiceId);
        await assertInvoiceAccess(req.auth!.workspaceId, req.auth!, invoiceId);
        const result = await sendInvoiceEmailToCustomer(
          req.auth!,
          invoiceId,
          getOriginUrl(req),
          getClientIp(req),
        );
        res.json(result);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to send invoice email.';
        res
          .status(
            msg.startsWith('Access denied:')
              ? 403
              : msg.includes('not found')
                ? 404
                : 400,
          )
          .json({ error: msg });
      }
    },
  );

  app.get('/api/public/invoice-pay/:token', async (req, res) => {
    try {
      const details = await getPublicInvoicePayDetails(String(req.params.token));
      res.json(details);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Invoice payment link not found.';
      res.status(404).json({ error: msg });
    }
  });

  app.post('/api/public/invoice-pay/:token/checkout', async (req, res) => {
    if (isDesktopEdition()) {
      res.status(403).json({
        error: 'Online invoice payment requires Brandyar Cloud edition.',
        code: 'CLOUD_EDITION_REQUIRED',
      });
      return;
    }
    const parsed = z
      .object({
        provider: z.enum(['stripe', 'zarinpal', 'zibal']).optional(),
      })
      .safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payment provider.' });
      return;
    }
    try {
      const result = await initiatePublicInvoiceCheckout(
        String(req.params.token),
        parsed.data.provider,
        getOriginUrl(req),
      );
      res.json(result);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to start invoice checkout.';
      res.status(400).json({ error: msg });
    }
  });

  app.get('/api/public/invoice-pay/:token/callback', async (req, res) => {
    const token = String(req.params.token);
    const origin = getOriginUrl(req);
    const queryMap: Record<string, string | undefined> = {};
    for (const [k, v] of Object.entries(req.query)) {
      if (typeof v === 'string') queryMap[k] = v;
    }
    try {
      const result = await verifyPublicInvoiceCallback(
        token,
        queryMap,
        getClientIp(req),
      );
      const statusParam = result.paid ? 'paid' : 'failed';
      res.redirect(
        `${origin}/?payInvoice=${encodeURIComponent(token)}&payStatus=${statusParam}`,
      );
    } catch (err) {
      console.error('[invoice-pay] callback failed:', err);
      res.redirect(
        `${origin}/?payInvoice=${encodeURIComponent(token)}&payStatus=failed`,
      );
    }
  });

  app.post('/api/public/invoice-pay/:token/sandbox-complete', async (req, res) => {
    const parsed = z
      .object({ outcome: z.enum(['success', 'fail']) })
      .safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid sandbox outcome.' });
      return;
    }
    try {
      const result = await completeSandboxInvoicePayment(
        String(req.params.token),
        parsed.data.outcome,
        getClientIp(req),
      );
      res.json(result);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Sandbox payment completion failed.';
      res.status(400).json({ error: msg });
    }
  });
}
