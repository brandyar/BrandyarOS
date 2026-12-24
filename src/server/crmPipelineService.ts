import crypto from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  activities,
  catalogItems,
  contractMilestones,
  contracts,
  crmDeals,
  financeQuotes,
  invoices,
  parties,
  partyNotes,
  projects,
  purchaseOrders,
  recurringInvoices,
  salesOrders,
  vendorBills,
  creditNotes,
  workspaceModules,
  workspaces,
  workspaceTasks,
} from '../db/schema.ts';
import {
  computeTaxBreakdownCents,
  resolveInternationalTax,
} from '../lib/internationalTax.ts';
import type { AuthContext } from './auth.ts';
import {
  assertDealAccess,
  assertPartyAccess,
  canManageRecordOwners,
  getAllowedOwnerUserIds,
  resolveAssignedOwner,
} from './dataScope.ts';
import { recordAuditLog } from './platformService.ts';
import { getWorkspaceState } from './workspaceService.ts';
import type { WorkspaceState } from '../data/seed.ts';
import type {
  CascadeNotice,
  DealStage,
  DuplicatePartyGroup,
  Party,
  PartyNoteKind,
  PartyRole,
  PartySource,
} from '../types/os.ts';

function uid(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function toCents(usd: number): number {
  return Math.max(0, Math.round(usd * 100));
}

function defaultProbabilityForStage(stage: DealStage): number {
  switch (stage) {
    case 'qualification':
      return 25;
    case 'discovery':
      return 45;
    case 'proposal':
      return 65;
    case 'negotiation':
      return 85;
    case 'won':
      return 100;
    case 'lost':
      return 0;
  }
}

const STAGE_LABELS: Record<DealStage, { fa: string; en: string }> = {
  qualification: { fa: 'ارزیابی اولیه', en: 'Qualification' },
  discovery: { fa: 'نیازسنجی', en: 'Discovery' },
  proposal: { fa: 'ارسال پیشنهاد', en: 'Proposal' },
  negotiation: { fa: 'مذاکره نهایی', en: 'Negotiation' },
  won: { fa: 'برنده شده (Won)', en: 'Closed Won' },
  lost: { fa: 'از دست رفته (Lost)', en: 'Closed Lost' },
};

export async function createDealRecord(
  auth: AuthContext,
  input: {
    partyId?: string;
    newParty?: {
      nameFa: string;
      nameEn: string;
      contactFa?: string;
      contactEn?: string;
      email?: string;
      phone?: string;
      cityFa?: string;
      cityEn?: string;
      roles?: PartyRole[];
      source?: PartySource;
    };
    titleFa: string;
    titleEn: string;
    stage: DealStage;
    valueUsd: number;
    probability?: number;
    expectedCloseAt?: string;
    source?: PartySource;
    notes?: string;
    ownerUserId?: string | null;
  },
  ipAddress?: string | null,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice | null }> {
  if (input.partyId && input.partyId.trim()) {
    await assertPartyAccess(auth.workspaceId, auth, input.partyId.trim());
  }
  const assignedOwner = await resolveAssignedOwner(
    auth.workspaceId,
    auth,
    input.ownerUserId,
  );

  let cascade: CascadeNotice | null = null;
  let createdDealId = '';
  let createdDealCode = '';

  await db.transaction(async (tx) => {
    let party: typeof parties.$inferSelect | undefined;
    let createdNewParty = false;

    if (input.partyId && input.partyId.trim()) {
      const [found] = await tx
        .select()
        .from(parties)
        .where(
          and(
            eq(parties.workspaceId, auth.workspaceId),
            eq(parties.id, input.partyId.trim()),
          ),
        )
        .limit(1);
      party = found;
      if (!party) {
        throw new Error('Party not found in this workspace.');
      }
    } else if (input.newParty) {
      const np = input.newParty;
      const nameFa = (np.nameFa || np.nameEn || '').trim();
      const nameEn = (np.nameEn || np.nameFa || '').trim();
      if (!nameFa && !nameEn) {
        throw new Error('Party name is required to create a new contact.');
      }

      const existingParties = await tx
        .select({ id: parties.id })
        .from(parties)
        .where(eq(parties.workspaceId, auth.workspaceId));
      const partyCode = `PTY-${1001 + existingParties.length}`;
      const newPartyId = uid('pty');
      const cleanPhone = np.phone?.trim() || '—';
      const cleanContactFa = np.contactFa?.trim() || '—';
      const cleanContactEn = np.contactEn?.trim() || cleanContactFa;
      const cleanEmail = np.email?.trim() || '—';
      const cleanCityFa = np.cityFa?.trim() || '—';
      const cleanCityEn = np.cityEn?.trim() || cleanCityFa;
      const initialRoles: PartyRole[] =
        input.stage === 'won'
          ? ['customer']
          : np.roles && np.roles.length > 0
            ? np.roles
            : ['lead'];
      const partySource: PartySource = np.source ?? input.source ?? 'inbound';
      const phonesList =
        cleanPhone !== '—'
          ? [
              {
                id: uid('pph'),
                number: cleanPhone,
                role: '',
                contactPerson: cleanContactFa !== '—' ? cleanContactFa : undefined,
              },
            ]
          : [];

      const [insertedParty] = await tx
        .insert(parties)
        .values({
          id: newPartyId,
          workspaceId: auth.workspaceId,
          code: partyCode,
          nameFa,
          nameEn,
          contactFa: cleanContactFa,
          contactEn: cleanContactEn,
          email: cleanEmail,
          phone: cleanPhone,
          phones: phonesList,
          cityFa: cleanCityFa,
          cityEn: cleanCityEn,
          roles: initialRoles,
          source: partySource,
          leadScore: input.stage === 'won' ? 85 : 60,
          lifetimeValueCents: 0,
          ownerUserId: assignedOwner.ownerUserId,
        })
        .returning();

      party = insertedParty;
      createdNewParty = true;

      await tx.insert(activities).values({
        id: uid('act'),
        workspaceId: auth.workspaceId,
        entityType: 'party',
        entityId: newPartyId,
        actorType: 'USER',
        actorNameFa: auth.fullName,
        actorNameEn: auth.fullName,
        eventName: 'crm.party.created',
        summaryFa: `مخاطب جدید «${nameFa}» (${partyCode}) همزمان با ثبت فرصت فروش ایجاد شد.`,
        summaryEn: `New contact "${nameEn}" (${partyCode}) created alongside deal.`,
      });
    } else {
      throw new Error('Select an existing party or provide new contact details.');
    }

    const existingDeals = await tx
      .select({ id: crmDeals.id })
      .from(crmDeals)
      .where(eq(crmDeals.workspaceId, auth.workspaceId));
    const code = `DEAL-${201 + existingDeals.length}`;
    const dealId = uid('deal');
    const now = new Date();
    const expectedClose = input.expectedCloseAt
      ? new Date(input.expectedCloseAt)
      : new Date(Date.now() + 14 * 86400000);
    const probability =
      typeof input.probability === 'number'
        ? Math.min(100, Math.max(0, Math.round(input.probability)))
        : defaultProbabilityForStage(input.stage);

    await tx.insert(crmDeals).values({
      id: dealId,
      workspaceId: auth.workspaceId,
      code,
      partyId: party.id,
      titleFa: input.titleFa,
      titleEn: input.titleEn,
      stage: input.stage,
      valueCents: toCents(input.valueUsd),
      probability,
      expectedCloseAt: Number.isNaN(expectedClose.getTime())
        ? new Date(Date.now() + 14 * 86400000)
        : expectedClose,
      ownerNameFa: assignedOwner.ownerName,
      ownerNameEn: assignedOwner.ownerName,
      ownerUserId: assignedOwner.ownerUserId,
      source: input.source ?? (party.source as PartySource) ?? 'direct',
      notes: input.notes?.trim() || null,
      createdAt: now,
      updatedAt: now,
    });

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId: auth.workspaceId,
      entityType: 'deal',
      entityId: dealId,
      actorType: 'USER',
      actorNameFa: auth.fullName,
      actorNameEn: auth.fullName,
      eventName: 'crm.deal.created',
      summaryFa: `فرصت فروش «${input.titleFa}» (${code}) برای «${party.nameFa}» ثبت شد.`,
      summaryEn: `Deal "${input.titleEn}" (${code}) created for "${party.nameEn}".`,
    });

    if (!createdNewParty && input.stage === 'won' && party.roles.includes('lead')) {
      const nextRoles = Array.from(
        new Set([...party.roles.filter((r) => r !== 'lead'), 'customer']),
      );
      await tx
        .update(parties)
        .set({ roles: nextRoles })
        .where(
          and(eq(parties.workspaceId, auth.workspaceId), eq(parties.id, party.id)),
        );
      cascade = {
        id: uid('csc'),
        title: {
          fa: `معامله ${code} برنده شد و مشتری به‌روزرسانی گردید`,
          en: `Deal ${code} closed won — lead promoted to customer`,
        },
        reactions: [
          {
            fa: `CRM: نقش «${party.nameFa}» به‌صورت خودکار از سرنخ به مشتری فعال تغییر کرد.`,
            en: `CRM: "${party.nameEn}" automatically promoted from Lead to Customer.`,
          },
        ],
      };
    } else if (createdNewParty) {
      cascade = {
        id: uid('csc'),
        title: {
          fa: `مخاطب جدید و فرصت فروش ${code} همزمان ثبت شدند`,
          en: `New contact and deal ${code} created together`,
        },
        reactions: [
          {
            fa: `مخاطب «${party.nameFa}» (${party.code}) در فهرست طرف‌های حساب ذخیره شد و فرصت «${input.titleFa}» وارد قیف فروش گردید.`,
            en: `Contact "${party.nameEn}" (${party.code}) saved in directory and "${input.titleEn}" added to pipeline.`,
          },
        ],
      };
    }

    createdDealId = dealId;
    createdDealCode = code;
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'crm.deal.created',
    entityType: 'deal',
    entityId: createdDealId,
    afterJson: {
      code: createdDealCode,
      stage: input.stage,
      valueUsd: input.valueUsd,
    },
    ipAddress,
  });

  return { state: await getWorkspaceState(auth.workspaceId), cascade };
}

export async function updateDealRecord(
  auth: AuthContext,
  dealId: string,
  patch: {
    stage?: DealStage;
    valueUsd?: number;
    probability?: number;
    expectedCloseAt?: string;
    notes?: string;
    titleFa?: string;
    titleEn?: string;
    ownerUserId?: string | null;
  },
  ipAddress?: string | null,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice | null }> {
  await assertDealAccess(auth.workspaceId, auth, dealId);
  const reassignedOwner =
    patch.ownerUserId !== undefined && canManageRecordOwners(auth)
      ? await resolveAssignedOwner(auth.workspaceId, auth, patch.ownerUserId)
      : null;

  let cascade: CascadeNotice | null = null;
  let stageAudit: {
    action: string;
    beforeStage: string;
    afterStage: DealStage;
    probability: number;
  } | null = null;

  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(crmDeals)
      .where(
        and(eq(crmDeals.workspaceId, auth.workspaceId), eq(crmDeals.id, dealId)),
      )
      .limit(1);

    if (!existing) {
      throw new Error('Deal not found in workspace.');
    }

    const nextStage = patch.stage ?? (existing.stage as DealStage);
    const nextProbability =
      typeof patch.probability === 'number'
        ? Math.min(100, Math.max(0, Math.round(patch.probability)))
        : patch.stage && patch.stage !== existing.stage
          ? defaultProbabilityForStage(patch.stage)
          : existing.probability;

    const updates: Record<string, unknown> = {
      updatedAt: new Date(),
      stage: nextStage,
      probability: nextProbability,
    };

    if (typeof patch.valueUsd === 'number') {
      updates.valueCents = toCents(patch.valueUsd);
    }
    if (patch.titleFa !== undefined) updates.titleFa = patch.titleFa;
    if (patch.titleEn !== undefined) updates.titleEn = patch.titleEn;
    if (patch.notes !== undefined) updates.notes = patch.notes.trim() || null;
    if (patch.expectedCloseAt !== undefined) {
      const dt = new Date(patch.expectedCloseAt);
      if (!Number.isNaN(dt.getTime())) updates.expectedCloseAt = dt;
    }
    if (reassignedOwner) {
      updates.ownerUserId = reassignedOwner.ownerUserId;
      if (reassignedOwner.ownerUserId) {
        updates.ownerNameFa = reassignedOwner.ownerName;
        updates.ownerNameEn = reassignedOwner.ownerName;
      }
    }

    await tx
      .update(crmDeals)
      .set(updates)
      .where(
        and(eq(crmDeals.workspaceId, auth.workspaceId), eq(crmDeals.id, dealId)),
      );

    if (patch.stage && patch.stage !== existing.stage) {
      const [party] = await tx
        .select()
        .from(parties)
        .where(
          and(
            eq(parties.workspaceId, auth.workspaceId),
            eq(parties.id, existing.partyId),
          ),
        )
        .limit(1);

      const stageLbl = STAGE_LABELS[nextStage];
      const isWon = nextStage === 'won';

      await tx.insert(activities).values({
        id: uid('act'),
        workspaceId: auth.workspaceId,
        entityType: 'deal',
        entityId: dealId,
        actorType: isWon ? 'EVENT_BUS' : 'USER',
        actorNameFa: auth.fullName,
        actorNameEn: auth.fullName,
        eventName: isWon ? 'crm.deal.won' : 'crm.deal.stage_changed',
        summaryFa: `معامله ${existing.code} («${existing.titleFa}») به مرحله «${stageLbl.fa}» منتقل شد.`,
        summaryEn: `Deal ${existing.code} ("${existing.titleEn}") moved to ${stageLbl.en}.`,
      });

      if (isWon) {
        const reactions: Array<{ fa: string; en: string }> = [
          {
            fa: `قیف فروش: احتمال موفقیت ${existing.code} روی ۱۰۰٪ تثبیت شد.`,
            en: `Pipeline: ${existing.code} probability locked at 100%.`,
          },
        ];

        if (party && party.roles.includes('lead')) {
          const nextRoles = Array.from(
            new Set([...party.roles.filter((r) => r !== 'lead'), 'customer']),
          );
          await tx
            .update(parties)
            .set({ roles: nextRoles, leadScore: Math.max(party.leadScore, 90) })
            .where(
              and(
                eq(parties.workspaceId, auth.workspaceId),
                eq(parties.id, party.id),
              ),
            );
          reactions.push({
            fa: `CRM: سرنخ «${party.nameFa}» به‌صورت خودکار به مشتری رسمی تبدیل شد.`,
            en: `CRM: Lead "${party.nameEn}" automatically promoted to Customer.`,
          });
        }

        cascade = {
          id: uid('csc'),
          title: {
            fa: `رویداد crm.deal.won برای ${existing.code} ثبت شد`,
            en: `Event crm.deal.won committed for ${existing.code}`,
          },
          reactions,
        };
      }

      stageAudit = {
        action: isWon ? 'crm.deal.won' : 'crm.deal.stage_changed',
        beforeStage: existing.stage,
        afterStage: nextStage,
        probability: nextProbability,
      };
    }
  });

  if (stageAudit) {
    const audit = stageAudit as {
      action: string;
      beforeStage: string;
      afterStage: DealStage;
      probability: number;
    };
    await recordAuditLog({
      organizationId: auth.organizationId,
      workspaceId: auth.workspaceId,
      actorUserId: auth.userId,
      actorEmail: auth.email,
      actorName: auth.fullName,
      action: audit.action,
      entityType: 'deal',
      entityId: dealId,
      beforeJson: { stage: audit.beforeStage },
      afterJson: { stage: audit.afterStage, probability: audit.probability },
      ipAddress,
    });
  }

  return { state: await getWorkspaceState(auth.workspaceId), cascade };
}

export async function deleteDealRecord(
  auth: AuthContext,
  dealId: string,
  ipAddress?: string | null,
): Promise<WorkspaceState> {
  await assertDealAccess(auth.workspaceId, auth, dealId);
  let deletedCode = '';

  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: crmDeals.id, code: crmDeals.code })
      .from(crmDeals)
      .where(
        and(eq(crmDeals.workspaceId, auth.workspaceId), eq(crmDeals.id, dealId)),
      )
      .limit(1);

    if (!existing) {
      throw new Error('Deal not found in workspace.');
    }

    deletedCode = existing.code;

    await tx
      .delete(crmDeals)
      .where(
        and(eq(crmDeals.workspaceId, auth.workspaceId), eq(crmDeals.id, dealId)),
      );
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'crm.deal.deleted',
    entityType: 'deal',
    entityId: dealId,
    beforeJson: { code: deletedCode },
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

async function assertWorkspaceModuleEnabled(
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

export async function convertDealToProject(
  auth: AuthContext,
  dealId: string,
  ipAddress: string,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice }> {
  const workspaceId = auth.workspaceId;
  await assertDealAccess(workspaceId, auth, dealId);
  await assertWorkspaceModuleEnabled(workspaceId, 'projects');

  let cascade: CascadeNotice | null = null;
  let projectId = '';
  let projectCode = '';

  await db.transaction(async (tx) => {
    const [deal] = await tx
      .select()
      .from(crmDeals)
      .where(and(eq(crmDeals.workspaceId, workspaceId), eq(crmDeals.id, dealId)))
      .limit(1);
    if (!deal) throw new Error('Deal not found in workspace.');
    if (deal.linkedProjectId) {
      throw new Error('This deal is already linked to a project.');
    }

    const [party] = await tx
      .select()
      .from(parties)
      .where(and(eq(parties.workspaceId, workspaceId), eq(parties.id, deal.partyId)))
      .limit(1);

    projectId = uid('prj');
    projectCode = `PRJ-${crypto.randomInt(100, 999)}`;

    await tx.insert(projects).values({
      id: projectId,
      workspaceId,
      code: projectCode,
      titleFa: deal.titleFa,
      titleEn: deal.titleEn,
      description: deal.notes ?? null,
      partyId: deal.partyId,
      linkedOrderId: deal.linkedOrderId ?? null,
      hourlyRateCents: 12000,
      status: 'active',
    });

    await tx
      .update(crmDeals)
      .set({
        stage: 'won',
        probability: 100,
        linkedProjectId: projectId,
        updatedAt: new Date(),
      })
      .where(and(eq(crmDeals.workspaceId, workspaceId), eq(crmDeals.id, dealId)));

    if (party && !party.roles.includes('customer')) {
      const nextRoles = Array.from(
        new Set([...party.roles.filter((r) => r !== 'lead'), 'customer']),
      );
      await tx
        .update(parties)
        .set({ roles: nextRoles })
        .where(and(eq(parties.workspaceId, workspaceId), eq(parties.id, party.id)));
    }

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'deal',
      entityId: dealId,
      actorType: 'EVENT_BUS',
      actorNameFa: 'گذرگاه رویداد هسته',
      actorNameEn: 'Core Event Bus',
      eventName: 'crm.deal.converted_to_project',
      summaryFa: `معامله ${deal.code} به پروژه فعال ${projectCode} تبدیل شد.`,
      summaryEn: `Deal ${deal.code} converted into active project ${projectCode}.`,
    });

    cascade = {
      id: uid('csc'),
      title: {
        fa: `پروژه ${projectCode} از معامله ${deal.code} ایجاد شد`,
        en: `Project ${projectCode} created from deal ${deal.code}`,
      },
      reactions: [
        {
          fa: `پروژه‌ها: پروژه اجرایی «${deal.titleFa}» (${projectCode}) برای تیم ایجاد شد.`,
          en: `Projects: Active project "${deal.titleEn}" (${projectCode}) provisioned.`,
        },
        {
          fa: `CRM: معامله ${deal.code} در وضعیت «برنده‌شده» ثبت و به پروژه متصل گردید.`,
          en: `CRM: Deal ${deal.code} marked Won and linked to ${projectCode}.`,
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
    action: 'crm.deal.converted_to_project',
    entityType: 'deal',
    entityId: dealId,
    afterJson: { linkedProjectId: projectId, projectCode },
    ipAddress,
  });

  const state = await getWorkspaceState(workspaceId);
  return { state, cascade: cascade! };
}

export async function convertDealToQuote(
  auth: AuthContext,
  dealId: string,
  ipAddress: string,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice }> {
  const workspaceId = auth.workspaceId;
  await assertDealAccess(workspaceId, auth, dealId);

  let cascade: CascadeNotice | null = null;
  let quoteId = '';
  let quoteNumber = '';

  await db.transaction(async (tx) => {
    const [deal] = await tx
      .select()
      .from(crmDeals)
      .where(and(eq(crmDeals.workspaceId, workspaceId), eq(crmDeals.id, dealId)))
      .limit(1);
    if (!deal) throw new Error('Deal not found in workspace.');
    if (deal.linkedQuoteId) {
      throw new Error('This deal is already linked to a quote.');
    }

    const [ws] = await tx
      .select({
        countryCode: workspaces.countryCode,
        countryPack: workspaces.countryPack,
        defaultTaxRateBps: workspaces.defaultTaxRateBps,
        taxInclusive: workspaces.taxInclusive,
      })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);
    const [party] = await tx
      .select({
        taxId: parties.taxId,
        taxCountryCode: parties.taxCountryCode,
        taxExemptReason: parties.taxExemptReason,
      })
      .from(parties)
      .where(and(eq(parties.workspaceId, workspaceId), eq(parties.id, deal.partyId)))
      .limit(1);
    const baseTaxRateBps =
      typeof ws?.defaultTaxRateBps === 'number' &&
      ws.defaultTaxRateBps >= 0 &&
      ws.defaultTaxRateBps <= 5000
        ? Math.round(ws.defaultTaxRateBps)
        : (ws?.countryPack ?? 'pack-ir-essentials') === 'pack-ir-essentials'
          ? 1000
          : 0;
    const taxResolution = resolveInternationalTax({
      workspaceCountryCode: ws?.countryCode,
      workspaceDefaultTaxRateBps: baseTaxRateBps,
      partyTaxId: party?.taxId,
      partyCountryCode: party?.taxCountryCode,
      partyTaxExemptReason: party?.taxExemptReason,
    });
    const taxRateBps = taxResolution.effectiveTaxRateBps;
    const enteredCents = Math.max(0, deal.valueCents);
    const { subtotalCents, taxCents, totalCents } = computeTaxBreakdownCents(
      enteredCents,
      taxRateBps,
      Boolean(ws?.taxInclusive),
    );

    quoteId = uid('qt');
    quoteNumber = `QT-2026-${crypto.randomInt(1000, 9999)}`;
    const validUntil = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

    await tx.insert(financeQuotes).values({
      id: quoteId,
      workspaceId,
      number: quoteNumber,
      partyId: deal.partyId,
      status: 'draft',
      lines: [
        {
          description: deal.titleFa || deal.titleEn,
          quantity: 1,
          unitPriceCents: enteredCents,
        },
      ],
      subtotalCents,
      taxRateBps,
      taxCents,
      totalCents,
      taxTreatment: taxResolution.treatment,
      taxExemptNote: taxResolution.legalNoteEn,
      customerTaxId: party?.taxId ?? null,
      customerCountryCode: party?.taxCountryCode ?? null,
      validUntil,
      notes: deal.notes ?? null,
      ownerUserId: deal.ownerUserId ?? auth.userId,
    });

    await tx
      .update(crmDeals)
      .set({
        linkedQuoteId: quoteId,
        updatedAt: new Date(),
      })
      .where(and(eq(crmDeals.workspaceId, workspaceId), eq(crmDeals.id, dealId)));

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'deal',
      entityId: dealId,
      actorType: 'EVENT_BUS',
      actorNameFa: 'گذرگاه رویداد هسته',
      actorNameEn: 'Core Event Bus',
      eventName: 'crm.deal.converted_to_quote',
      summaryFa: `پیش‌فاکتور ${quoteNumber} از معامله ${deal.code} صادر شد.`,
      summaryEn: `Quote ${quoteNumber} drafted from deal ${deal.code}.`,
    });

    cascade = {
      id: uid('csc'),
      title: {
        fa: `پیش‌فاکتور ${quoteNumber} از معامله ${deal.code} ایجاد شد`,
        en: `Quote ${quoteNumber} drafted from deal ${deal.code}`,
      },
      reactions: [
        {
          fa: `مالی و پیش‌فاکتور: پیش‌فاکتور ${quoteNumber} با مبلغ معامله در وضعیت پیش‌نویس آماده ارسال است.`,
          en: `Finance & Quotes: Quote ${quoteNumber} created in draft status ready to send.`,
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
    action: 'crm.deal.converted_to_quote',
    entityType: 'deal',
    entityId: dealId,
    afterJson: { linkedQuoteId: quoteId, quoteNumber },
    ipAddress,
  });

  const state = await getWorkspaceState(workspaceId);
  return { state, cascade: cascade! };
}

export async function convertDealToContract(
  auth: AuthContext,
  dealId: string,
  ipAddress: string,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice }> {
  const workspaceId = auth.workspaceId;
  await assertDealAccess(workspaceId, auth, dealId);

  let cascade: CascadeNotice | null = null;
  let contractId = '';
  let contractNumber = '';

  await db.transaction(async (tx) => {
    const [deal] = await tx
      .select()
      .from(crmDeals)
      .where(and(eq(crmDeals.workspaceId, workspaceId), eq(crmDeals.id, dealId)))
      .limit(1);
    if (!deal) throw new Error('Deal not found in workspace.');
    if (deal.linkedContractId) {
      throw new Error('This deal is already linked to a contract.');
    }

    const [party] = await tx
      .select()
      .from(parties)
      .where(and(eq(parties.workspaceId, workspaceId), eq(parties.id, deal.partyId)))
      .limit(1);

    contractId = uid('ctr');
    contractNumber = `CTR-2026-${crypto.randomInt(1000, 9999)}`;
    const now = new Date();
    const endDate = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);

    await tx.insert(contracts).values({
      id: contractId,
      workspaceId,
      number: contractNumber,
      title: deal.titleFa || deal.titleEn,
      partyId: deal.partyId,
      projectId: deal.linkedProjectId ?? null,
      dealId: deal.id,
      status: 'draft',
      billingCycle: 'one_time',
      totalCents: Math.max(0, deal.valueCents),
      startDate: now,
      endDate,
      notes: deal.notes ?? null,
      createdByName: auth.fullName,
    });

    if (deal.valueCents > 0) {
      await tx.insert(contractMilestones).values({
        id: uid('cml'),
        workspaceId,
        contractId,
        title: 'Initial Contract Milestone',
        amountCents: deal.valueCents,
        dueDate: new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000),
        status: 'pending',
      });
    }

    await tx
      .update(crmDeals)
      .set({
        stage: 'won',
        probability: 100,
        linkedContractId: contractId,
        updatedAt: new Date(),
      })
      .where(and(eq(crmDeals.workspaceId, workspaceId), eq(crmDeals.id, dealId)));

    if (party && !party.roles.includes('customer')) {
      const nextRoles = Array.from(
        new Set([...party.roles.filter((r) => r !== 'lead'), 'customer']),
      );
      await tx
        .update(parties)
        .set({ roles: nextRoles })
        .where(and(eq(parties.workspaceId, workspaceId), eq(parties.id, party.id)));
    }

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId,
      entityType: 'deal',
      entityId: dealId,
      actorType: 'EVENT_BUS',
      actorNameFa: 'گذرگاه رویداد هسته',
      actorNameEn: 'Core Event Bus',
      eventName: 'crm.deal.converted_to_contract',
      summaryFa: `معامله ${deal.code} به پیش‌نویس قرارداد ${contractNumber} تبدیل شد.`,
      summaryEn: `Deal ${deal.code} converted into draft contract ${contractNumber}.`,
    });

    cascade = {
      id: uid('csc'),
      title: {
        fa: `قرارداد ${contractNumber} از معامله ${deal.code} ایجاد شد`,
        en: `Contract ${contractNumber} drafted from deal ${deal.code}`,
      },
      reactions: [
        {
          fa: `قراردادها: پیش‌نویس قرارداد ${contractNumber} به همراه مرحله پرداخت اولیه آماده تکمیل است.`,
          en: `Contracts: Draft contract ${contractNumber} created with an initial payment milestone.`,
        },
        {
          fa: `CRM: معامله ${deal.code} در وضعیت «برنده‌شده» ثبت و به قرارداد متصل گردید.`,
          en: `CRM: Deal ${deal.code} marked Won and linked to contract ${contractNumber}.`,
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
    action: 'crm.deal.converted_to_contract',
    entityType: 'deal',
    entityId: dealId,
    afterJson: { linkedContractId: contractId, contractNumber },
    ipAddress,
  });

  const state = await getWorkspaceState(workspaceId);
  return { state, cascade: cascade! };
}


export async function convertDealToDraftOrder(
  auth: AuthContext,
  dealId: string,
  ipAddress?: string | null,
): Promise<{ state: WorkspaceState; cascade: CascadeNotice | null }> {
  await assertDealAccess(auth.workspaceId, auth, dealId);
  let cascade: CascadeNotice | null = null;
  let convertedOrderId = '';
  let convertedOrderNumber = '';

  await db.transaction(async (tx) => {
    const [ws] = await tx
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, auth.workspaceId))
      .limit(1);

    const [deal] = await tx
      .select()
      .from(crmDeals)
      .where(
        and(eq(crmDeals.workspaceId, auth.workspaceId), eq(crmDeals.id, dealId)),
      )
      .limit(1);

    if (!ws || !deal) {
      throw new Error('Deal not found.');
    }
    if (deal.linkedOrderId) {
      throw new Error('This deal is already linked to a sales order.');
    }

    const [party] = await tx
      .select()
      .from(parties)
      .where(
        and(
          eq(parties.workspaceId, auth.workspaceId),
          eq(parties.id, deal.partyId),
        ),
      )
      .limit(1);

    if (!party) {
      throw new Error('Deal party not found.');
    }

    const enteredCents = Math.max(0, deal.valueCents);
    const baseTaxRateBps =
      typeof ws.defaultTaxRateBps === 'number' &&
      ws.defaultTaxRateBps >= 0 &&
      ws.defaultTaxRateBps <= 5000
        ? Math.round(ws.defaultTaxRateBps)
        : ws.countryPack === 'pack-ir-essentials'
          ? 1000
          : 850;
    const taxResolution = resolveInternationalTax({
      workspaceCountryCode: ws.countryCode,
      workspaceDefaultTaxRateBps: baseTaxRateBps,
      partyTaxId: party.taxId,
      partyCountryCode: party.taxCountryCode,
      partyTaxExemptReason: party.taxExemptReason,
    });
    const taxRateBps = taxResolution.effectiveTaxRateBps;
    const { subtotalCents, taxCents, totalCents } = computeTaxBreakdownCents(
      enteredCents,
      taxRateBps,
      Boolean(ws.taxInclusive),
    );

    const existingOrders = await tx
      .select({ id: salesOrders.id })
      .from(salesOrders)
      .where(eq(salesOrders.workspaceId, auth.workspaceId));
    const orderNumber = `ORD-2026-${String(101 + existingOrders.length).padStart(4, '0')}`;
    const orderId = uid('ord');

    await tx.insert(salesOrders).values({
      id: orderId,
      workspaceId: auth.workspaceId,
      number: orderNumber,
      partyId: party.id,
      status: 'draft',
      lines: [
        {
          description: deal.titleFa || deal.titleEn,
          quantity: 1,
          unitPriceCents: enteredCents,
        },
      ],
      subtotalCents,
      taxRateBps,
      taxCents,
      totalCents,
      ownerUserId: deal.ownerUserId ?? party.ownerUserId ?? auth.userId,
    });

    await tx
      .update(crmDeals)
      .set({
        stage: 'won',
        probability: 100,
        linkedOrderId: orderId,
        updatedAt: new Date(),
      })
      .where(
        and(eq(crmDeals.workspaceId, auth.workspaceId), eq(crmDeals.id, dealId)),
      );

    if (party.roles.includes('lead')) {
      const nextRoles = Array.from(
        new Set([...party.roles.filter((r) => r !== 'lead'), 'customer']),
      );
      await tx
        .update(parties)
        .set({ roles: nextRoles, leadScore: Math.max(party.leadScore, 92) })
        .where(
          and(
            eq(parties.workspaceId, auth.workspaceId),
            eq(parties.id, party.id),
          ),
        );
    }

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId: auth.workspaceId,
      entityType: 'deal',
      entityId: dealId,
      actorType: 'EVENT_BUS',
      actorNameFa: 'گذرگاه رویداد هسته',
      actorNameEn: 'Core Event Bus',
      eventName: 'crm.deal.converted_to_order',
      summaryFa: `معامله ${deal.code} برنده شد و پیش‌نویس سفارش ${orderNumber} در فروش ایجاد گردید.`,
      summaryEn: `Deal ${deal.code} closed won and converted to draft order ${orderNumber}.`,
    });

    convertedOrderId = orderId;
    convertedOrderNumber = orderNumber;

    cascade = {
      id: uid('csc'),
      title: {
        fa: `معامله ${deal.code} به سفارش ${orderNumber} تبدیل شد`,
        en: `Deal ${deal.code} converted into Sales Order ${orderNumber}`,
      },
      reactions: [
        {
          fa: `فروش (Sales): پیش‌نویس سفارش ${orderNumber} آماده تأیید و اجرای رویدادهای انبار/پروژه/مالی است.`,
          en: `Sales: Draft order ${orderNumber} created and ready for confirmation.`,
        },
        {
          fa: `CRM: وضعیت معامله به «برنده شده» تغییر کرد و مشتری به‌روزرسانی شد.`,
          en: `CRM: Deal marked Closed Won and party profile updated.`,
        },
      ],
    };
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'crm.deal.converted_to_order',
    entityType: 'deal',
    entityId: dealId,
    afterJson: {
      orderId: convertedOrderId,
      orderNumber: convertedOrderNumber,
    },
    ipAddress,
  });

  return { state: await getWorkspaceState(auth.workspaceId), cascade };
}

export async function createPartyNoteRecord(
  auth: AuthContext,
  partyId: string,
  input: {
    kind: PartyNoteKind;
    content: string;
    phoneNumber?: string;
    phoneRole?: string;
    dealId?: string;
    followUpAt?: string;
  },
): Promise<WorkspaceState> {
  await assertPartyAccess(auth.workspaceId, auth, partyId);
  await db.transaction(async (tx) => {
    const [party] = await tx
      .select()
      .from(parties)
      .where(
        and(eq(parties.workspaceId, auth.workspaceId), eq(parties.id, partyId)),
      )
      .limit(1);

    if (!party) {
      throw new Error('Party not found in workspace.');
    }

    let validDealId: string | null = null;
    if (input.dealId) {
      const [deal] = await tx
        .select({ id: crmDeals.id })
        .from(crmDeals)
        .where(
          and(
            eq(crmDeals.workspaceId, auth.workspaceId),
            eq(crmDeals.id, input.dealId),
          ),
        )
        .limit(1);
      if (deal) validDealId = deal.id;
    }

    const followUpDate = input.followUpAt ? new Date(input.followUpAt) : null;
    const validFollowUp =
      followUpDate && !Number.isNaN(followUpDate.getTime())
        ? followUpDate
        : null;

    const cleanPhoneNumber = input.phoneNumber?.trim() || null;
    const cleanPhoneRole = input.phoneRole?.trim() || null;

    await tx.insert(partyNotes).values({
      id: uid('pnt'),
      workspaceId: auth.workspaceId,
      partyId: party.id,
      dealId: validDealId,
      kind: input.kind,
      authorName: auth.fullName,
      content: input.content.trim(),
      phoneNumber: cleanPhoneNumber,
      phoneRole: cleanPhoneRole,
      followUpAt: validFollowUp,
    });

    if (validFollowUp) {
      await tx
        .update(parties)
        .set({ nextFollowUpAt: validFollowUp })
        .where(
          and(eq(parties.workspaceId, auth.workspaceId), eq(parties.id, partyId)),
        );
    }

    const phoneTagFa = cleanPhoneNumber
      ? ` (شماره تماس: ${cleanPhoneNumber}${cleanPhoneRole ? ` · ${cleanPhoneRole}` : ''})`
      : '';
    const phoneTagEn = cleanPhoneNumber
      ? ` (Phone: ${cleanPhoneNumber}${cleanPhoneRole ? ` · ${cleanPhoneRole}` : ''})`
      : '';

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId: auth.workspaceId,
      entityType: 'party',
      entityId: party.id,
      actorType: 'USER',
      actorNameFa: auth.fullName,
      actorNameEn: auth.fullName,
      eventName: 'crm.interaction.logged',
      summaryFa: `تعامل جدید (${input.kind}) برای «${party.nameFa}» ثبت شد${phoneTagFa}.`,
      summaryEn: `Logged ${input.kind} interaction for "${party.nameEn}"${phoneTagEn}.`,
    });
  });

  return getWorkspaceState(auth.workspaceId);
}

export async function updatePartyProfileRecord(
  auth: AuthContext,
  partyId: string,
  patch: {
    nameFa?: string;
    nameEn?: string;
    contactFa?: string;
    contactEn?: string;
    cityFa?: string;
    cityEn?: string;
    source?: PartySource;
    leadScore?: number;
    nextFollowUpAt?: string | null;
    roles?: PartyRole[];
    phone?: string;
    phones?: Array<{
      id?: string;
      number: string;
      role: string;
      contactPerson?: string;
    }>;
    email?: string;
    preferredCurrency?: string | null;
    taxId?: string | null;
    taxCountryCode?: string | null;
    taxExemptReason?: string | null;
    ownerUserId?: string | null;
  },
): Promise<WorkspaceState> {
  await assertPartyAccess(auth.workspaceId, auth, partyId);

  const [party] = await db
    .select()
    .from(parties)
    .where(
      and(eq(parties.workspaceId, auth.workspaceId), eq(parties.id, partyId)),
    )
    .limit(1);

  if (!party) {
    throw new Error('Party not found in workspace.');
  }

  const updates: Record<string, unknown> = {};
  if (patch.nameFa !== undefined && patch.nameFa.trim()) {
    updates.nameFa = patch.nameFa.trim();
  }
  if (patch.nameEn !== undefined && patch.nameEn.trim()) {
    updates.nameEn = patch.nameEn.trim();
  }
  if (patch.contactFa !== undefined) {
    updates.contactFa = patch.contactFa.trim() || '—';
  }
  if (patch.contactEn !== undefined) {
    updates.contactEn = patch.contactEn.trim() || '—';
  }
  if (patch.cityFa !== undefined) {
    updates.cityFa = patch.cityFa.trim() || '—';
  }
  if (patch.cityEn !== undefined) {
    updates.cityEn = patch.cityEn.trim() || '—';
  }
  if (patch.source !== undefined) updates.source = patch.source;
  if (typeof patch.leadScore === 'number') {
    updates.leadScore = Math.min(100, Math.max(0, Math.round(patch.leadScore)));
  }
  if (patch.nextFollowUpAt === null || patch.nextFollowUpAt === '') {
    updates.nextFollowUpAt = null;
  } else if (patch.nextFollowUpAt !== undefined) {
    const dt = new Date(patch.nextFollowUpAt);
    if (!Number.isNaN(dt.getTime())) updates.nextFollowUpAt = dt;
  }
  if (patch.roles && patch.roles.length > 0) updates.roles = patch.roles;
  if (patch.phone !== undefined) updates.phone = patch.phone;
  if (patch.phones !== undefined) {
    const cleanedPhones = patch.phones
      .map((ph) => ({
        id: ph.id?.trim() || uid('pph'),
        number: ph.number.trim(),
        role: ph.role.trim(),
        contactPerson: ph.contactPerson?.trim() || undefined,
      }))
      .filter((ph) => ph.number.length > 0 && ph.number !== '—');
    updates.phones = cleanedPhones;
    updates.phone = cleanedPhones[0]?.number ?? (patch.phone?.trim() || '—');
  }
  if (patch.email !== undefined) updates.email = patch.email.trim() || '—';
  if (patch.preferredCurrency === null || patch.preferredCurrency === '') {
    updates.preferredCurrency = null;
  } else if (patch.preferredCurrency !== undefined) {
    updates.preferredCurrency = patch.preferredCurrency;
  }
  if (patch.taxId === null || patch.taxId === '') {
    updates.taxId = null;
  } else if (patch.taxId !== undefined) {
    updates.taxId = patch.taxId.trim().toUpperCase();
  }
  if (patch.taxCountryCode === null || patch.taxCountryCode === '') {
    updates.taxCountryCode = null;
  } else if (patch.taxCountryCode !== undefined) {
    updates.taxCountryCode = patch.taxCountryCode.trim().toUpperCase();
  }
  if (patch.taxExemptReason === null || patch.taxExemptReason === '') {
    updates.taxExemptReason = null;
  } else if (patch.taxExemptReason !== undefined) {
    updates.taxExemptReason = patch.taxExemptReason;
  }
  if (patch.ownerUserId !== undefined && canManageRecordOwners(auth)) {
    const reassigned = await resolveAssignedOwner(
      auth.workspaceId,
      auth,
      patch.ownerUserId,
    );
    updates.ownerUserId = reassigned.ownerUserId;
  }
  if (Object.keys(updates).length > 0) {
    await db
      .update(parties)
      .set(updates)
      .where(
        and(eq(parties.workspaceId, auth.workspaceId), eq(parties.id, partyId)),
      );
  }

  return getWorkspaceState(auth.workspaceId);
}

export async function findDuplicateParties(
  workspaceId: string,
  auth?: Pick<AuthContext, 'userId' | 'dataScope'> & {
    departmentUserIds?: string[];
  },
): Promise<DuplicatePartyGroup[]> {
  const allowedOwnerIds = getAllowedOwnerUserIds(auth);
  const rows = await db
    .select()
    .from(parties)
    .where(
      allowedOwnerIds !== null
        ? and(
            eq(parties.workspaceId, workspaceId),
            inArray(parties.ownerUserId, allowedOwnerIds),
          )
        : eq(parties.workspaceId, workspaceId),
    );

  const mapRow = (p: typeof rows[number]): Party => ({
    id: p.id,
    code: p.code,
    name: { fa: p.nameFa, en: p.nameEn },
    contactName: { fa: p.contactFa, en: p.contactEn },
    email: p.email,
    phone: p.phone,
    city: { fa: p.cityFa, en: p.cityEn },
    roles: p.roles as PartyRole[],
    source: (p.source || 'direct') as PartySource,
    leadScore: p.leadScore ?? 50,
    nextFollowUpAt: p.nextFollowUpAt ? p.nextFollowUpAt.toISOString() : undefined,
    lifetimeValueUsd: Number((p.lifetimeValueCents / 100).toFixed(2)),
    createdAt: p.createdAt.toISOString(),
  });

  const groups: DuplicatePartyGroup[] = [];
  const seenPairs = new Set<string>();

  const addGroup = (
    reason: 'email' | 'phone' | 'name',
    matchValue: string,
    bucket: typeof rows,
  ) => {
    if (bucket.length < 2) return;
    const signature = bucket
      .map((b) => b.id)
      .sort()
      .join('|');
    if (seenPairs.has(signature)) return;
    seenPairs.add(signature);
    groups.push({
      reason,
      matchValue,
      parties: bucket.map(mapRow),
    });
  };

  const byEmail = new Map<string, typeof rows>();
  const byPhone = new Map<string, typeof rows>();
  const byName = new Map<string, typeof rows>();

  for (const row of rows) {
    const email = row.email.trim().toLowerCase();
    if (email && !email.endsWith('@company.local') && email !== 'contact@company.com') {
      const list = byEmail.get(email) ?? [];
      list.push(row);
      byEmail.set(email, list);
    }
    const digits = row.phone.replace(/\D+/g, '');
    if (digits.length >= 7) {
      const key = digits.slice(-9);
      const list = byPhone.get(key) ?? [];
      list.push(row);
      byPhone.set(key, list);
    }
    const nameKey = row.nameEn.trim().toLowerCase().replace(/\s+/g, ' ');
    if (nameKey.length >= 3) {
      const list = byName.get(nameKey) ?? [];
      list.push(row);
      byName.set(nameKey, list);
    }
  }

  for (const [k, list] of byEmail.entries()) addGroup('email', k, list);
  for (const [k, list] of byPhone.entries()) addGroup('phone', k, list);
  for (const [k, list] of byName.entries()) addGroup('name', k, list);

  return groups;
}

export async function mergeDuplicateParties(
  auth: AuthContext,
  primaryPartyId: string,
  duplicatePartyId: string,
  ipAddress: string | null,
): Promise<WorkspaceState> {
  if (primaryPartyId === duplicatePartyId) {
    throw new Error('Cannot merge a party into itself.');
  }
  await assertPartyAccess(auth.workspaceId, auth, primaryPartyId);
  await assertPartyAccess(auth.workspaceId, auth, duplicatePartyId);

  await db.transaction(async (tx) => {
    const [primary] = await tx
      .select()
      .from(parties)
      .where(and(eq(parties.workspaceId, auth.workspaceId), eq(parties.id, primaryPartyId)))
      .limit(1);
    const [duplicate] = await tx
      .select()
      .from(parties)
      .where(and(eq(parties.workspaceId, auth.workspaceId), eq(parties.id, duplicatePartyId)))
      .limit(1);

    if (!primary || !duplicate) {
      throw new Error('One or both selected parties were not found.');
    }

    const wsCond = (col: any) => eq(col, auth.workspaceId);

    await tx.update(crmDeals).set({ partyId: primary.id }).where(and(wsCond(crmDeals.workspaceId), eq(crmDeals.partyId, duplicate.id)));
    await tx.update(partyNotes).set({ partyId: primary.id }).where(and(wsCond(partyNotes.workspaceId), eq(partyNotes.partyId, duplicate.id)));
    await tx.update(salesOrders).set({ partyId: primary.id }).where(and(wsCond(salesOrders.workspaceId), eq(salesOrders.partyId, duplicate.id)));
    await tx.update(invoices).set({ partyId: primary.id }).where(and(wsCond(invoices.workspaceId), eq(invoices.partyId, duplicate.id)));
    await tx.update(financeQuotes).set({ partyId: primary.id }).where(and(wsCond(financeQuotes.workspaceId), eq(financeQuotes.partyId, duplicate.id)));
    await tx.update(creditNotes).set({ partyId: primary.id }).where(and(wsCond(creditNotes.workspaceId), eq(creditNotes.partyId, duplicate.id)));
    await tx.update(recurringInvoices).set({ partyId: primary.id }).where(and(wsCond(recurringInvoices.workspaceId), eq(recurringInvoices.partyId, duplicate.id)));
    await tx.update(contracts).set({ partyId: primary.id }).where(and(wsCond(contracts.workspaceId), eq(contracts.partyId, duplicate.id)));
    await tx.update(projects).set({ partyId: primary.id }).where(and(wsCond(projects.workspaceId), eq(projects.partyId, duplicate.id)));
    await tx.update(purchaseOrders).set({ vendorId: primary.id }).where(and(wsCond(purchaseOrders.workspaceId), eq(purchaseOrders.vendorId, duplicate.id)));
    await tx.update(vendorBills).set({ vendorId: primary.id }).where(and(wsCond(vendorBills.workspaceId), eq(vendorBills.vendorId, duplicate.id)));
    await tx
      .update(workspaceTasks)
      .set({ entityId: primary.id })
      .where(
        and(
          wsCond(workspaceTasks.workspaceId),
          eq(workspaceTasks.entityType, 'party'),
          eq(workspaceTasks.entityId, duplicate.id),
        ),
      );

    const mergedRoles = Array.from(new Set([...primary.roles, ...duplicate.roles]));
    const primaryPhones = Array.isArray(primary.phones) ? primary.phones : [];
    const dupPhones = Array.isArray(duplicate.phones) ? duplicate.phones : [];
    const seenNumbers = new Set(primaryPhones.map((ph) => ph.number.replace(/\s+/g, '')));
    const combinedPhones = [...primaryPhones];
    for (const ph of dupPhones) {
      const key = ph.number.replace(/\s+/g, '');
      if (key && !seenNumbers.has(key)) {
        seenNumbers.add(key);
        combinedPhones.push(ph);
      }
    }
    await tx
      .update(parties)
      .set({
        roles: mergedRoles,
        leadScore: Math.max(primary.leadScore, duplicate.leadScore),
        lifetimeValueCents: primary.lifetimeValueCents + duplicate.lifetimeValueCents,
        manualLifetimeValueCents:
          (primary.manualLifetimeValueCents ?? 0) +
          (duplicate.manualLifetimeValueCents ?? 0),
        phone: primary.phone === '—' && duplicate.phone !== '—' ? duplicate.phone : primary.phone,
        phones: combinedPhones,
        email:
          primary.email.endsWith('@company.local') && !duplicate.email.endsWith('@company.local')
            ? duplicate.email
            : primary.email,
      })
      .where(eq(parties.id, primary.id));

    await tx.delete(parties).where(and(eq(parties.workspaceId, auth.workspaceId), eq(parties.id, duplicate.id)));

    await tx.insert(activities).values({
      id: uid('act'),
      workspaceId: auth.workspaceId,
      entityType: 'party',
      entityId: primary.id,
      actorType: 'USER',
      actorNameFa: auth.fullName,
      actorNameEn: auth.fullName,
      eventName: 'crm.party.merged',
      summaryFa: `پرونده تکراری «${duplicate.nameFa}» با «${primary.nameFa}» ادغام شد.`,
      summaryEn: `Merged duplicate party "${duplicate.nameEn}" into "${primary.nameEn}".`,
    });
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    workspaceId: auth.workspaceId,
    actorUserId: auth.userId,
    actorEmail: auth.email,
    actorName: auth.fullName,
    action: 'crm.party.merged',
    entityType: 'party',
    entityId: primaryPartyId,
    afterJson: { mergedDuplicateId: duplicatePartyId },
    ipAddress,
  });

  return getWorkspaceState(auth.workspaceId);
}

