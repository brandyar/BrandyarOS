import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  activities,
  contractMilestones,
  contracts,
  crmDeals,
  invoices,
  journalEntries,
  journalLines,
  parties,
  projects,
  workspaceFiles,
  workspaceModules,
  workspaces,
} from '../db/schema.ts';
import type {
  CascadeNotice,
  ContractBillingCycle,
  ContractStatus,
} from '../types/os.ts';
import type { WorkspaceState } from '../data/seed.ts';
import type { AuthContext } from './auth.ts';
import { computeTaxBreakdownCents } from '../lib/internationalTax.ts';
import { assertDealAccess, assertPartyAccess } from './dataScope.ts';
import { recordAuditLog } from './platformService.ts';
import { getWorkspaceState } from './workspaceService.ts';

function uid(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function toCents(usd: number): number {
  return Math.round(usd * 100);
}

function generateDocNumber(prefix: string): string {
  const num = crypto.randomInt(1000, 9999);
  return `${prefix}-2026-${num}`;
}

async function assertModuleEnabled(
  workspaceId: string,
  moduleId: string,
): Promise<void> {
  const [mod] = await db
    .select({ enabled: workspaceModules.enabled })
    .from(workspaceModules)
    .where(
      and(
        eq(workspaceModules.workspaceId, workspaceId),
        eq(workspaceModules.moduleId, moduleId),
      ),
    )
    .limit(1);
  if (mod && !mod.enabled) {
    throw new Error(`Module "${moduleId}" is disabled in this workspace.`);
  }
}

export async function createContractRecord(
  auth: AuthContext,
  input: {
    title: string;
    partyId: string;
    projectId?: string;
    dealId?: string;
    fileId?: string;
    status?: ContractStatus;
    billingCycle: ContractBillingCycle;
    totalUsd: number;
    startDate: string;
    endDate?: string;
    notes?: string;
    milestones?: Array<{
      title: string;
      amountUsd: number;
      dueDate: string;
    }>;
  },
  ipAddress: string,
): Promise<{ contractId: string; state: WorkspaceState }> {
  const workspaceId = auth.workspaceId;

  await assertPartyAccess(workspaceId, auth, input.partyId);

  const [party] = await db
    .select()
    .from(parties)
    .where(and(eq(parties.workspaceId, workspaceId), eq(parties.id, input.partyId)))
    .limit(1);
  if (!party) throw new Error('Selected party not found in this workspace.');

  if (input.projectId) {
    const [proj] = await db
      .select({ id: projects.id, partyId: projects.partyId })
      .from(projects)
      .where(
        and(eq(projects.workspaceId, workspaceId), eq(projects.id, input.projectId)),
      )
      .limit(1);
    if (!proj) throw new Error('Selected project not found in this workspace.');
    if (proj.partyId) await assertPartyAccess(workspaceId, auth, proj.partyId);
  }

  if (input.fileId) {
    const [file] = await db
      .select({ id: workspaceFiles.id })
      .from(workspaceFiles)
      .where(
        and(
          eq(workspaceFiles.workspaceId, workspaceId),
          eq(workspaceFiles.id, input.fileId),
        ),
      )
      .limit(1);
    if (!file) throw new Error('Selected file not found in this workspace.');
  }

  if (input.dealId) {
    await assertDealAccess(workspaceId, auth, input.dealId);
    const [deal] = await db
      .select({ id: crmDeals.id })
      .from(crmDeals)
      .where(
        and(eq(crmDeals.workspaceId, workspaceId), eq(crmDeals.id, input.dealId)),
      )
      .limit(1);
    if (!deal) throw new Error('Selected deal not found in this workspace.');
  }

  const contractId = uid('ctr');
  const number = generateDocNumber('CTR');
  const cleanMilestones = (input.milestones ?? []).filter(
    (m) => m.title.trim().length > 0 && Number.isFinite(m.amountUsd) && m.amountUsd >= 0,
  );
  const milestonesTotalCents = cleanMilestones.reduce(
    (sum, m) => sum + toCents(m.amountUsd),
    0,
  );
  const totalCents =
    cleanMilestones.length > 0 && milestonesTotalCents > 0
      ? milestonesTotalCents
      : toCents(Math.max(0, input.totalUsd));

  const startDate = new Date(input.startDate);
  const endDate = input.endDate ? new Date(input.endDate) : null;

  await db.transaction(async (tx) => {
    await tx.insert(contracts).values({
      id: contractId,
      workspaceId,
      number,
      title: input.title.trim(),
      partyId: input.partyId,
      projectId: input.projectId || null,
      dealId: input.dealId || null,
      fileId: input.fileId || null,
      status: input.status ?? 'draft',
      billingCycle: input.billingCycle,
      totalCents,
      startDate: Number.isNaN(startDate.getTime()) ? new Date() : startDate,
      endDate: endDate && !Number.isNaN(endDate.getTime()) ? endDate : null,
      notes: input.notes?.trim() || null,
      createdByName: auth.fullName,
    });

    if (cleanMilestones.length > 0) {
      await tx.insert(contractMilestones).values(
        cleanMilestones.map((m) => {
          const dt = new Date(m.dueDate);
          return {
            id: uid('cml'),
            workspaceId,
            contractId,
            title: m.title.trim(),
            amountCents: toCents(m.amountUsd),
            dueDate: Number.isNaN(dt.getTime()) ? new Date() : dt,
            status: 'pending',
          };
        }),
      );
    }

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'contract',
      entityId: contractId,
      actorType: 'USER',
      actorNameFa: auth.fullName,
      actorNameEn: auth.fullName,
      eventName: 'contracts.contract.created',
      summaryFa: `قرارداد ${number} (${input.title.trim()}) برای ${party.nameFa} ثبت شد.`,
      summaryEn: `Contract ${number} (${input.title.trim()}) created for ${party.nameEn}.`,
    });
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'contracts.contract.created',
    entityType: 'contract',
    entityId: contractId,
    afterJson: { number, title: input.title.trim(), partyId: input.partyId, totalCents },
    ipAddress,
  });

  const state = await getWorkspaceState(workspaceId);
  return { contractId, state };
}

export async function updateContractRecord(
  auth: AuthContext,
  contractId: string,
  patch: {
    title?: string;
    status?: ContractStatus;
    billingCycle?: ContractBillingCycle;
    projectId?: string | null;
    fileId?: string | null;
    endDate?: string | null;
    notes?: string | null;
  },
  ipAddress: string,
): Promise<{ state: WorkspaceState }> {
  const workspaceId = auth.workspaceId;
  const [existing] = await db
    .select()
    .from(contracts)
    .where(and(eq(contracts.workspaceId, workspaceId), eq(contracts.id, contractId)))
    .limit(1);
  if (!existing) throw new Error('Contract not found.');
  await assertPartyAccess(workspaceId, auth, existing.partyId);

  if (patch.projectId) {
    const [proj] = await db
      .select({ id: projects.id, partyId: projects.partyId })
      .from(projects)
      .where(
        and(eq(projects.workspaceId, workspaceId), eq(projects.id, patch.projectId)),
      )
      .limit(1);
    if (!proj) throw new Error('Selected project not found in this workspace.');
    if (proj.partyId) await assertPartyAccess(workspaceId, auth, proj.partyId);
  }

  if (patch.fileId) {
    const [file] = await db
      .select({ id: workspaceFiles.id })
      .from(workspaceFiles)
      .where(
        and(
          eq(workspaceFiles.workspaceId, workspaceId),
          eq(workspaceFiles.id, patch.fileId),
        ),
      )
      .limit(1);
    if (!file) throw new Error('Selected file not found in this workspace.');
  }

  const updateFields: Partial<typeof contracts.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (patch.title !== undefined) updateFields.title = patch.title.trim();
  if (patch.status !== undefined) updateFields.status = patch.status;
  if (patch.billingCycle !== undefined) updateFields.billingCycle = patch.billingCycle;
  if (patch.projectId !== undefined) updateFields.projectId = patch.projectId || null;
  if (patch.fileId !== undefined) updateFields.fileId = patch.fileId || null;
  if (patch.notes !== undefined) updateFields.notes = patch.notes?.trim() || null;
  if (patch.endDate !== undefined) {
    if (!patch.endDate) {
      updateFields.endDate = null;
    } else {
      const dt = new Date(patch.endDate);
      if (!Number.isNaN(dt.getTime())) updateFields.endDate = dt;
    }
  }

  await db
    .update(contracts)
    .set(updateFields)
    .where(and(eq(contracts.workspaceId, workspaceId), eq(contracts.id, contractId)));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'contracts.contract.updated',
    entityType: 'contract',
    entityId: contractId,
    beforeJson: { status: existing.status, title: existing.title },
    afterJson: {
      status: updateFields.status ?? existing.status,
      title: updateFields.title ?? existing.title,
    },
    ipAddress,
  });

  const state = await getWorkspaceState(workspaceId);
  return { state };
}

export async function deleteContractRecord(
  auth: AuthContext,
  contractId: string,
  ipAddress: string,
): Promise<{ state: WorkspaceState }> {
  const workspaceId = auth.workspaceId;
  const [existing] = await db
    .select()
    .from(contracts)
    .where(and(eq(contracts.workspaceId, workspaceId), eq(contracts.id, contractId)))
    .limit(1);
  if (!existing) throw new Error('Contract not found.');
  await assertPartyAccess(workspaceId, auth, existing.partyId);

  const msRows = await db
    .select()
    .from(contractMilestones)
    .where(
      and(
        eq(contractMilestones.workspaceId, workspaceId),
        eq(contractMilestones.contractId, contractId),
      ),
    );
  if (msRows.some((m) => m.invoiceId || m.status === 'invoiced' || m.status === 'paid')) {
    throw new Error(
      'Contract cannot be deleted because one or more milestones have already been invoiced.',
    );
  }

  await db
    .delete(contracts)
    .where(and(eq(contracts.workspaceId, workspaceId), eq(contracts.id, contractId)));

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'contracts.contract.deleted',
    entityType: 'contract',
    entityId: contractId,
    beforeJson: { number: existing.number, title: existing.title },
    ipAddress,
  });

  const state = await getWorkspaceState(workspaceId);
  return { state };
}

export async function addContractMilestoneRecord(
  auth: AuthContext,
  contractId: string,
  input: {
    title: string;
    amountUsd: number;
    dueDate: string;
  },
  ipAddress: string,
): Promise<{ milestoneId: string; state: WorkspaceState }> {
  const workspaceId = auth.workspaceId;
  const [existing] = await db
    .select()
    .from(contracts)
    .where(and(eq(contracts.workspaceId, workspaceId), eq(contracts.id, contractId)))
    .limit(1);
  if (!existing) throw new Error('Contract not found.');
  await assertPartyAccess(workspaceId, auth, existing.partyId);

  const milestoneId = uid('cml');
  const dueDate = new Date(input.dueDate);
  const amountCents = toCents(Math.max(0, input.amountUsd));

  await db.transaction(async (tx) => {
    await tx.insert(contractMilestones).values({
      id: milestoneId,
      workspaceId,
      contractId,
      title: input.title.trim(),
      amountCents,
      dueDate: Number.isNaN(dueDate.getTime()) ? new Date() : dueDate,
      status: 'pending',
    });

    const allMilestones = await tx
      .select({ amountCents: contractMilestones.amountCents })
      .from(contractMilestones)
      .where(
        and(
          eq(contractMilestones.workspaceId, workspaceId),
          eq(contractMilestones.contractId, contractId),
        ),
      );
    const totalCents = allMilestones.reduce((sum, m) => sum + m.amountCents, 0);

    await tx
      .update(contracts)
      .set({ totalCents, updatedAt: new Date() })
      .where(and(eq(contracts.workspaceId, workspaceId), eq(contracts.id, contractId)));
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'contracts.milestone.created',
    entityType: 'contract_milestone',
    entityId: milestoneId,
    afterJson: { contractId, title: input.title.trim(), amountCents },
    ipAddress,
  });

  const state = await getWorkspaceState(workspaceId);
  return { milestoneId, state };
}

export async function convertMilestoneToInvoiceTransactional(
  auth: AuthContext,
  contractId: string,
  milestoneId: string,
  ipAddress: string,
): Promise<{ state: WorkspaceState; invoiceId: string; cascade: CascadeNotice }> {
  const workspaceId = auth.workspaceId;

  let invoiceId = '';
  let cascade: CascadeNotice | null = null;

  await db.transaction(async (tx) => {
    const [contract] = await tx
      .select()
      .from(contracts)
      .where(and(eq(contracts.workspaceId, workspaceId), eq(contracts.id, contractId)))
      .limit(1);
    if (!contract) throw new Error('Contract not found.');
    await assertPartyAccess(workspaceId, auth, contract.partyId);

    const [partyRow] = await tx
      .select({ ownerUserId: parties.ownerUserId })
      .from(parties)
      .where(
        and(eq(parties.workspaceId, workspaceId), eq(parties.id, contract.partyId)),
      )
      .limit(1);

    const [milestone] = await tx
      .select()
      .from(contractMilestones)
      .where(
        and(
          eq(contractMilestones.workspaceId, workspaceId),
          eq(contractMilestones.contractId, contractId),
          eq(contractMilestones.id, milestoneId),
        ),
      )
      .limit(1);
    if (!milestone) throw new Error('Contract milestone not found.');
    if (milestone.invoiceId || milestone.status !== 'pending') {
      throw new Error('This contract milestone has already been invoiced.');
    }

    const [ws] = await tx
      .select({
        countryPack: workspaces.countryPack,
        defaultTaxRateBps: workspaces.defaultTaxRateBps,
        taxInclusive: workspaces.taxInclusive,
        invoicePrefix: workspaces.invoicePrefix,
      })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);
    const [finMod] = await tx
      .select({ enabled: workspaceModules.enabled })
      .from(workspaceModules)
      .where(
        and(
          eq(workspaceModules.workspaceId, workspaceId),
          eq(workspaceModules.moduleId, 'finance'),
        ),
      )
      .limit(1);
    const financeEnabled = !finMod || finMod.enabled;
    const countryPack = ws?.countryPack ?? 'pack-ir-essentials';
    const taxRateBps =
      typeof ws?.defaultTaxRateBps === 'number' &&
      ws.defaultTaxRateBps >= 0 &&
      ws.defaultTaxRateBps <= 5000
        ? Math.round(ws.defaultTaxRateBps)
        : countryPack === 'pack-ir-essentials'
          ? 1000
          : 0;
    const { subtotalCents, taxCents, totalCents } = computeTaxBreakdownCents(
      milestone.amountCents,
      taxRateBps,
      Boolean(ws?.taxInclusive),
    );

    invoiceId = uid('inv');
    const invNumber = generateDocNumber(ws?.invoicePrefix || 'INV');

    await tx.insert(invoices).values({
      id: invoiceId,
      workspaceId,
      number: invNumber,
      partyId: contract.partyId,
      projectId: contract.projectId ?? null,
      ownerUserId: partyRow?.ownerUserId ?? auth.userId,
      status: 'unpaid',
      subtotalCents,
      taxRateBps,
      taxCents,
      totalCents,
      paidCents: 0,
      countryPack,
      dueDate: milestone.dueDate,
    });

    let jrnRef: string | null = null;
    if (financeEnabled) {
      const entryId = uid('jrn');
      jrnRef = generateDocNumber('JRN');
      await tx.insert(journalEntries).values({
        id: entryId,
        workspaceId,
        reference: jrnRef,
        descriptionFa: `صدور فاکتور ${invNumber} از مرحله پرداخت قرارداد ${contract.number} (${milestone.title})`,
        descriptionEn: `Invoice ${invNumber} issued from contract ${contract.number} milestone (${milestone.title})`,
      });

      const linesToInsert = [
        {
          id: uid('jln'),
          workspaceId,
          entryId,
          accountCode: '1100',
          accountNameFa: 'حساب‌های دریافتنی تجاری',
          accountNameEn: 'Accounts Receivable',
          debitCents: totalCents,
          creditCents: 0,
        },
        {
          id: uid('jln'),
          workspaceId,
          entryId,
          accountCode: '4000',
          accountNameFa: 'درآمد فروش و خدمات',
          accountNameEn: 'Sales & Service Revenue',
          debitCents: 0,
          creditCents: subtotalCents,
        },
      ];
      if (taxCents > 0) {
        linesToInsert.push({
          id: uid('jln'),
          workspaceId,
          entryId,
          accountCode: '2150',
          accountNameFa: 'مالیات بر ارزش افزوده پرداختنی',
          accountNameEn: 'VAT / Tax Payable',
          debitCents: 0,
          creditCents: taxCents,
        });
      }
      await tx.insert(journalLines).values(linesToInsert);
    }

    await tx
      .update(contractMilestones)
      .set({ status: 'invoiced', invoiceId })
      .where(
        and(
          eq(contractMilestones.workspaceId, workspaceId),
          eq(contractMilestones.id, milestoneId),
        ),
      );

    await tx
      .update(contracts)
      .set({ updatedAt: new Date() })
      .where(and(eq(contracts.workspaceId, workspaceId), eq(contracts.id, contractId)));

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'contract',
      entityId: contractId,
      actorType: 'EVENT_BUS',
      actorNameFa: 'گذرگاه رویداد هسته',
      actorNameEn: 'Core Event Bus',
      eventName: 'contracts.milestone.invoiced',
      summaryFa: jrnRef
        ? `مرحله «${milestone.title}» از قرارداد ${contract.number} به فاکتور ${invNumber} و سند ${jrnRef} تبدیل شد.`
        : `مرحله «${milestone.title}» از قرارداد ${contract.number} به فاکتور ${invNumber} تبدیل شد.`,
      summaryEn: jrnRef
        ? `Milestone "${milestone.title}" on contract ${contract.number} converted to invoice ${invNumber} & journal ${jrnRef}.`
        : `Milestone "${milestone.title}" on contract ${contract.number} converted to invoice ${invNumber}.`,
    });

    cascade = {
      id: uid('csc'),
      title: {
        fa: `فاکتور ${invNumber} از قرارداد ${contract.number} صادر شد`,
        en: `Invoice ${invNumber} issued from contract ${contract.number}`,
      },
      reactions: [
        {
          fa: jrnRef
            ? `مالی و دفتر کل: فاکتور ${invNumber} ایجاد و سند دوطرفه ${jrnRef} (بدهکار دریافتنی / بستانکار درآمد) ثبت شد.`
            : `صورتحساب: فاکتور ${invNumber} صادر شد.`,
          en: jrnRef
            ? `Finance & Ledger: Created invoice ${invNumber} and posted balanced journal ${jrnRef}.`
            : `Billing: Created invoice ${invNumber}.`,
        },
        {
          fa: `قراردادها: وضعیت مرحله «${milestone.title}» به «فاکتورشده» به‌روزرسانی گردید.`,
          en: `Contracts: Milestone "${milestone.title}" marked as invoiced.`,
        },
      ],
    };
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'contracts.milestone.invoiced',
    entityType: 'contract_milestone',
    entityId: milestoneId,
    afterJson: { contractId, invoiceId },
    ipAddress,
  });

  const state = await getWorkspaceState(workspaceId);
  return { state, invoiceId, cascade: cascade! };
}
