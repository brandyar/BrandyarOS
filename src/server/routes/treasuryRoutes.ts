import type express from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../auth.ts';
import { requirePermission } from '../rbac.ts';
import {
  buildInvoiceEExportArtifact,
  createTreasuryAccountRecord,
  createTreasuryCheckRecord,
  getTaxComplianceOverview,
  getTreasuryOverview,
  prepareInvoiceESubmission,
  recordTreasuryTransactionTransactional,
  saveTaxComplianceProfileRecord,
  toggleTransactionReconciledRecord,
  transitionCheckStatusTransactional,
  updateInvoiceESubmissionStatus,
  updateTreasuryAccountRecord,
} from '../treasuryService.ts';
import { getClientIp } from './shared.ts';

const createTreasuryAccountSchema = z.object({
  name: z.string().trim().min(2).max(140),
  kind: z.enum(['bank', 'cash', 'pos', 'petty_cash']).default('bank'),
  bankName: z.string().trim().max(120).optional(),
  accountNumber: z.string().trim().max(64).optional(),
  iban: z.string().trim().max(40).optional(),
  cardNumber: z.string().trim().max(32).optional(),
  openingBalanceUsd: z.number().finite().min(0).max(1_000_000_000).optional(),
  currency: z.string().trim().max(12).optional(),
  notes: z.string().trim().max(500).optional(),
});

const updateTreasuryAccountSchema = z.object({
  name: z.string().trim().min(2).max(140).optional(),
  bankName: z.string().trim().max(120).optional(),
  accountNumber: z.string().trim().max(64).optional(),
  iban: z.string().trim().max(40).optional(),
  cardNumber: z.string().trim().max(32).optional(),
  currency: z.string().trim().max(12).optional(),
  status: z.enum(['active', 'archived']).optional(),
  notes: z.string().trim().max(500).optional(),
});

const recordTreasuryTxSchema = z.object({
  treasuryAccountId: z.string().trim().min(1).max(80),
  counterpartAccountId: z.string().trim().max(80).nullable().optional(),
  direction: z.enum(['inflow', 'outflow', 'transfer']),
  amountUsd: z.number().finite().positive().max(1_000_000_000),
  fxRate: z.number().finite().positive().max(10_000_000).optional(),
  reference: z.string().trim().max(100).optional(),
  description: z.string().trim().min(2).max(400),
  partyId: z.string().trim().max(80).nullable().optional(),
  txDate: z.string().max(64).optional(),
});

const createCheckSchema = z.object({
  direction: z.enum(['receivable', 'payable']),
  checkNumber: z.string().trim().min(2).max(64),
  sayadId: z.string().trim().max(32).optional(),
  bankName: z.string().trim().min(2).max(120),
  branchName: z.string().trim().max(120).optional(),
  issuerName: z.string().trim().min(2).max(160),
  partyId: z.string().trim().max(80).nullable().optional(),
  invoiceId: z.string().trim().max(80).nullable().optional(),
  treasuryAccountId: z.string().trim().max(80).nullable().optional(),
  amountUsd: z.number().finite().positive().max(1_000_000_000),
  issueDate: z.string().max(64).optional(),
  dueDate: z.string().min(4).max(64),
  notes: z.string().trim().max(500).optional(),
});

const transitionCheckSchema = z.object({
  status: z.enum([
    'registered',
    'in_bank',
    'cleared',
    'bounced',
    'endorsed',
    'cancelled',
  ]),
  treasuryAccountId: z.string().trim().max(80).nullable().optional(),
  note: z.string().trim().max(300).optional(),
});

const saveTaxProfileSchema = z.object({
  legalName: z.string().trim().max(200),
  economicCode: z.string().trim().max(64),
  nationalId: z.string().trim().max(64).optional(),
  branchCode: z.string().trim().max(16).optional(),
  postalCode: z.string().trim().max(32).optional(),
  address: z.string().trim().max(500).optional(),
  moadianMemoryId: z.string().trim().max(12).optional(),
  moadianMode: z.enum(['sandbox', 'production']).optional(),
  globalScheme: z.enum(['UBL_2_1', 'PEPPOL_BIS_3', 'ZATCA_V2']).optional(),
  peppolEndpointId: z.string().trim().max(120).optional(),
  defaultInvoiceType: z.union([z.literal(1), z.literal(2)]).optional(),
});

const prepareEInvoiceSchema = z.object({
  invoiceType: z.union([z.literal(1), z.literal(2)]).optional(),
  buyerTaxId: z.string().trim().max(64).optional(),
  buyerNationalId: z.string().trim().max(64).optional(),
  serviceTaxCode: z.string().trim().max(32).optional(),
});

const updateEInvoiceStatusSchema = z.object({
  status: z.enum(['draft', 'ready', 'submitted', 'accepted', 'rejected']),
  referenceNumber: z.string().trim().max(120).optional(),
  errorMessage: z.string().trim().max(500).optional(),
});

export function registerTreasuryRoutes(app: express.Express): void {
  // --- Treasury & Checks Overview ---
  app.get(
    '/api/workspace/finance/treasury',
    requireAuth,
    requirePermission('finance:read'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const overview = await getTreasuryOverview(req.auth!.workspaceId, req.auth!);
        res.json(overview);
      } catch (err) {
        console.error('Treasury overview error:', err);
        res.status(500).json({ error: 'Failed to load treasury overview.' });
      }
    },
  );

  // --- Treasury Accounts ---
  app.post(
    '/api/workspace/finance/treasury/accounts',
    requireAuth,
    requirePermission('finance:pay'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createTreasuryAccountSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid treasury account fields.' });
        return;
      }
      try {
        const overview = await createTreasuryAccountRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json(overview);
      } catch (err) {
        res
          .status(400)
          .json({ error: err instanceof Error ? err.message : 'Failed to create account.' });
      }
    },
  );

  app.patch(
    '/api/workspace/finance/treasury/accounts/:accountId',
    requireAuth,
    requirePermission('finance:pay'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = updateTreasuryAccountSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid treasury account update.' });
        return;
      }
      try {
        const overview = await updateTreasuryAccountRecord(
          req.auth!,
          String(req.params.accountId),
          parsed.data,
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        res
          .status(400)
          .json({ error: err instanceof Error ? err.message : 'Failed to update account.' });
      }
    },
  );

  // --- Treasury Transactions & Bank Reconciliation ---
  app.post(
    '/api/workspace/finance/treasury/transactions',
    requireAuth,
    requirePermission('finance:pay'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = recordTreasuryTxSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid treasury transaction fields.' });
        return;
      }
      try {
        const overview = await recordTreasuryTransactionTransactional(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json(overview);
      } catch (err) {
        res
          .status(400)
          .json({ error: err instanceof Error ? err.message : 'Failed to record transaction.' });
      }
    },
  );

  app.post(
    '/api/workspace/finance/treasury/transactions/:txId/reconcile',
    requireAuth,
    requirePermission('finance:pay'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const overview = await toggleTransactionReconciledRecord(
          req.auth!,
          String(req.params.txId),
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        res
          .status(400)
          .json({ error: err instanceof Error ? err.message : 'Failed to toggle reconciliation.' });
      }
    },
  );

  // --- Receivable & Payable Checks ---
  app.post(
    '/api/workspace/finance/treasury/checks',
    requireAuth,
    requirePermission('finance:pay'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = createCheckSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid check fields.' });
        return;
      }
      try {
        const overview = await createTreasuryCheckRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.status(201).json(overview);
      } catch (err) {
        res
          .status(400)
          .json({ error: err instanceof Error ? err.message : 'Failed to register check.' });
      }
    },
  );

  app.patch(
    '/api/workspace/finance/treasury/checks/:checkId/status',
    requireAuth,
    requirePermission('finance:pay'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = transitionCheckSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid check status transition.' });
        return;
      }
      try {
        const overview = await transitionCheckStatusTransactional(
          req.auth!,
          String(req.params.checkId),
          parsed.data,
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        res
          .status(400)
          .json({ error: err instanceof Error ? err.message : 'Failed to update check status.' });
      }
    },
  );

  // --- Dual-Standard E-Invoicing (Iran Moadian / Global UBL 2.1 Peppol) ---
  app.get(
    '/api/workspace/finance/tax-compliance',
    requireAuth,
    requirePermission('finance:read'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const overview = await getTaxComplianceOverview(req.auth!.workspaceId, req.auth!);
        res.json(overview);
      } catch (err) {
        console.error('Tax compliance overview error:', err);
        res.status(500).json({ error: 'Failed to load tax compliance overview.' });
      }
    },
  );

  app.put(
    '/api/workspace/finance/tax-compliance/profile',
    requireAuth,
    requirePermission('finance:pay'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = saveTaxProfileSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid tax compliance profile.' });
        return;
      }
      try {
        const overview = await saveTaxComplianceProfileRecord(
          req.auth!,
          parsed.data,
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        res
          .status(400)
          .json({ error: err instanceof Error ? err.message : 'Failed to save tax profile.' });
      }
    },
  );

  app.post(
    '/api/workspace/finance/tax-compliance/invoices/:invoiceId/prepare',
    requireAuth,
    requirePermission('finance:pay'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = prepareEInvoiceSchema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid e-invoice parameters.' });
        return;
      }
      try {
        const overview = await prepareInvoiceESubmission(
          req.auth!,
          String(req.params.invoiceId),
          parsed.data,
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        res
          .status(400)
          .json({ error: err instanceof Error ? err.message : 'Failed to prepare e-invoice.' });
      }
    },
  );

  app.patch(
    '/api/workspace/finance/tax-compliance/invoices/:invoiceId/status',
    requireAuth,
    requirePermission('finance:pay'),
    async (req: AuthenticatedRequest, res) => {
      const parsed = updateEInvoiceStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid e-invoice status payload.' });
        return;
      }
      try {
        const overview = await updateInvoiceESubmissionStatus(
          req.auth!,
          String(req.params.invoiceId),
          parsed.data,
          getClientIp(req),
        );
        res.json(overview);
      } catch (err) {
        res
          .status(400)
          .json({ error: err instanceof Error ? err.message : 'Failed to update e-invoice status.' });
      }
    },
  );

  app.get(
    '/api/workspace/finance/tax-compliance/invoices/:invoiceId/export',
    requireAuth,
    requirePermission('finance:read'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const artifact = await buildInvoiceEExportArtifact(
          req.auth!,
          String(req.params.invoiceId),
          getClientIp(req),
        );
        res.setHeader('Content-Type', artifact.contentType);
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${artifact.filename}"`,
        );
        res.send(artifact.content);
      } catch (err) {
        res
          .status(400)
          .json({ error: err instanceof Error ? err.message : 'Failed to export e-invoice.' });
      }
    },
  );
}
