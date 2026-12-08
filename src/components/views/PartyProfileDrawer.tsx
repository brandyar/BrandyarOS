import { useMemo, useState } from 'react';
import { Calendar, Mail, MessageSquare, Phone, Plus, X } from 'lucide-react';
import { formatDate, formatMoney, pickText } from '../../lib/format';
import { t, tNoteKind, tPartySource } from '../../lib/i18n';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type {
  DealStage,
  Party,
  PartyNoteKind,
  PartyRole,
  PartySource,
} from '../../types/os';

interface PartyProfileDrawerProps {
  party: Party;
  onClose: () => void;
  onCreateDealForParty: (partyId: string) => void;
}

const PARTY_SOURCES: PartySource[] = [
  'direct',
  'inbound',
  'referral',
  'campaign',
  'partner',
];

const NOTE_KINDS: PartyNoteKind[] = [
  'note',
  'call',
  'meeting',
  'email',
  'followup',
];

const STAGE_LABEL_KEYS: Record<
  DealStage,
  | 'stageQualification'
  | 'stageDiscovery'
  | 'stageProposal'
  | 'stageNegotiation'
  | 'stageWon'
  | 'stageLost'
> = {
  qualification: 'stageQualification',
  discovery: 'stageDiscovery',
  proposal: 'stageProposal',
  negotiation: 'stageNegotiation',
  won: 'stageWon',
  lost: 'stageLost',
};

export function PartyProfileDrawer({
  party,
  onClose,
  onCreateDealForParty,
}: PartyProfileDrawerProps) {
  const {
    state,
    hasPermission,
    convertLeadToCustomer,
    updatePartyProfile,
    addPartyNote,
  } = useWorkspace();
  const { locale, calendar, currency } = state.config;
  const canWrite = hasPermission('crm:write');

  const [drawerTab, setDrawerTab] = useState<'timeline' | 'deals' | 'ops'>(
    'timeline',
  );
  const [noteKind, setNoteKind] = useState<PartyNoteKind>('note');
  const [noteContent, setNoteContent] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const roleLabel = (r: PartyRole) => {
    if (r === 'lead') return t(locale, 'roleLead');
    if (r === 'customer') return t(locale, 'roleCustomer');
    if (r === 'vendor') return t(locale, 'roleVendor');
    return t(locale, 'rolePartner');
  };

  const linkedDeals = useMemo(
    () => state.deals.filter((d) => d.partyId === party.id),
    [state.deals, party.id],
  );
  const linkedOrders = useMemo(
    () => state.orders.filter((o) => o.partyId === party.id),
    [state.orders, party.id],
  );
  const linkedInvoices = useMemo(
    () => state.invoices.filter((inv) => inv.partyId === party.id),
    [state.invoices, party.id],
  );
  const linkedProjects = useMemo(
    () => state.projects.filter((p) => p.partyId === party.id),
    [state.projects, party.id],
  );

  const unifiedTimeline = useMemo(() => {
    const notes = state.partyNotes
      .filter((n) => n.partyId === party.id)
      .map((n) => ({
        id: n.id,
        type: 'note' as const,
        createdAt: n.createdAt,
        kind: n.kind,
        author: n.authorName,
        content: n.content,
        followUpAt: n.followUpAt,
      }));

    const events = state.activities
      .filter(
        (a) =>
          a.entityId === party.id ||
          linkedDeals.some((d) => d.id === a.entityId) ||
          linkedOrders.some(
            (o) =>
              o.id === a.entityId ||
              o.linkedInvoiceId === a.entityId ||
              o.linkedProjectId === a.entityId,
          ),
      )
      .slice(0, 12)
      .map((a) => ({
        id: a.id,
        type: 'event' as const,
        createdAt: a.createdAt,
        eventName: a.eventName,
        actor: pickText(a.actorName, locale),
        summary: pickText(a.summary, locale),
      }));

    return [...notes, ...events].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [state.partyNotes, state.activities, party.id, linkedDeals, linkedOrders, locale]);

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteContent.trim() || !canWrite) return;
    setSavingNote(true);
    try {
      const ok = await addPartyNote(party.id, {
        kind: noteKind,
        content: noteContent.trim(),
        followUpAt: followUpDate ? new Date(followUpDate).toISOString() : undefined,
      });
      if (ok) {
        setNoteContent('');
        setFollowUpDate('');
      }
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white h-full overflow-y-auto border-s border-[#d2d2d7] p-6 sm:p-7 space-y-6"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#d2d2d7]/60 pb-5">
          <div className="min-w-0">
            <div className="text-[12px] text-[#6e6e73] font-mono">
              {party.code} · {party.roles.map(roleLabel).join(' / ')} ·{' '}
              {tPartySource(locale, party.source)}
            </div>
            <h2 className="font-display text-[22px] font-semibold text-[#1d1d1f] mt-1 leading-snug">
              {pickText(party.name, locale)}
            </h2>
            <div className="text-[13px] text-[#6e6e73] mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>{pickText(party.contactName, locale)}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1" dir="ltr">
                <Mail className="h-3.5 w-3.5 text-[#86868b]" />
                {party.email}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono" dir="ltr">
                <Phone className="h-3.5 w-3.5 text-[#86868b]" />
                {party.phone}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t(locale, 'close')}
            className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] hover:text-[#1d1d1f] shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Quick Actions */}
        {canWrite && (
          <div className="flex flex-wrap items-center gap-2.5">
            {party.roles.includes('lead') && (
              <button
                type="button"
                onClick={() => convertLeadToCustomer(party.id)}
                className="px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] whitespace-nowrap"
              >
                {t(locale, 'convertToCustomer')}
              </button>
            )}
            <button
              type="button"
              onClick={() => onCreateDealForParty(party.id)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-[#86868b] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t(locale, 'newDeal')}</span>
            </button>
          </div>
        )}

        {/* 360 Key Metrics + Editable Lead Score & Source */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 bg-[#f5f5f7] rounded-[14px]">
          <div>
            <div className="text-[11.5px] text-[#6e6e73]">{t(locale, 'ltv')}</div>
            <div className="font-display text-[17px] font-semibold text-[#1d1d1f] tabular-nums mt-0.5">
              {formatMoney(party.lifetimeValueUsd, currency, locale)}
            </div>
          </div>

          <div>
            <div className="text-[11.5px] text-[#6e6e73]">
              {t(locale, 'leadScore')}
            </div>
            {canWrite ? (
              <select
                aria-label={t(locale, 'leadScore')}
                value={party.leadScore}
                onChange={(e) =>
                  updatePartyProfile(party.id, {
                    leadScore: Number(e.target.value),
                  })
                }
                className="mt-0.5 text-[14px] font-semibold text-[#1d1d1f] bg-transparent border-b border-[#d2d2d7] focus:outline-none focus:border-[#0071e3] tabular-nums"
              >
                {[20, 35, 50, 65, 75, 85, 92, 100].map((sc) => (
                  <option key={sc} value={sc}>
                    {sc} / 100
                  </option>
                ))}
                {![20, 35, 50, 65, 75, 85, 92, 100].includes(party.leadScore) && (
                  <option value={party.leadScore}>{party.leadScore} / 100</option>
                )}
              </select>
            ) : (
              <div className="text-[15px] font-semibold text-[#1d1d1f] tabular-nums mt-0.5">
                {party.leadScore} / 100
              </div>
            )}
          </div>

          <div>
            <div className="text-[11.5px] text-[#6e6e73]">
              {t(locale, 'acquisitionSource')}
            </div>
            {canWrite ? (
              <select
                aria-label={t(locale, 'acquisitionSource')}
                value={party.source}
                onChange={(e) =>
                  updatePartyProfile(party.id, {
                    source: e.target.value as PartySource,
                  })
                }
                className="mt-0.5 text-[13px] font-medium text-[#1d1d1f] bg-transparent border-b border-[#d2d2d7] focus:outline-none focus:border-[#0071e3]"
              >
                {PARTY_SOURCES.map((src) => (
                  <option key={src} value={src}>
                    {tPartySource(locale, src)}
                  </option>
                ))}
              </select>
            ) : (
              <div className="text-[13.5px] font-medium text-[#1d1d1f] mt-0.5">
                {tPartySource(locale, party.source)}
              </div>
            )}
          </div>

          <div>
            <div className="text-[11.5px] text-[#6e6e73]">
              {t(locale, 'nextFollowUp')}
            </div>
            <div className="text-[13px] font-medium text-[#1d1d1f] tabular-nums mt-0.5">
              {party.nextFollowUpAt
                ? formatDate(party.nextFollowUpAt, calendar, locale)
                : '—'}
            </div>
          </div>
        </div>

        {/* Drawer Segmented Tabs */}
        <div className="inline-flex items-center gap-1 p-1 bg-[#e8e8ed]/80 rounded-full">
          {(
            [
              ['timeline', `${t(locale, 'drawerTabTimeline')} (${unifiedTimeline.length})`],
              ['deals', `${t(locale, 'drawerTabDeals')} (${linkedDeals.length})`],
              [
                'ops',
                `${t(locale, 'drawerTabOps')} (${linkedOrders.length + linkedInvoices.length + linkedProjects.length})`,
              ],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setDrawerTab(key)}
              className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded-full transition-all whitespace-nowrap ${
                drawerTab === key
                  ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)]'
                  : 'text-[#6e6e73] hover:text-[#1d1d1f]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Tab 1: Interaction Notes Composer + Unified Timeline */}
        {drawerTab === 'timeline' && (
          <div className="space-y-5">
            {canWrite && (
              <form
                onSubmit={handleAddNote}
                className="p-4 bg-[#f5f5f7] rounded-[14px] space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[12.5px] font-semibold text-[#1d1d1f] flex items-center gap-1.5">
                    <MessageSquare className="h-3.5 w-3.5 text-[#0071e3]" />
                    <span>{t(locale, 'logInteraction')}</span>
                  </div>
                  <select
                    value={noteKind}
                    onChange={(e) => setNoteKind(e.target.value as PartyNoteKind)}
                    className="px-3 py-1 text-[12px] bg-white border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:outline-none focus:border-[#0071e3] transition-colors"
                  >
                    {NOTE_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {tNoteKind(locale, k)}
                      </option>
                    ))}
                  </select>
                </div>

                <textarea
                  required
                  rows={2}
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  placeholder={t(locale, 'notePlaceholder')}
                  className="w-full px-4 py-2.5 text-[13px] bg-white text-[#1d1d1f] border border-[#d2d2d7] rounded-[18px] focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors"
                />

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-1.5 text-[12px] text-[#6e6e73]">
                    <Calendar className="h-3.5 w-3.5" />
                    <span>{t(locale, 'nextFollowUp')}:</span>
                    <input
                      type="date"
                      value={followUpDate}
                      onChange={(e) => setFollowUpDate(e.target.value)}
                      dir="ltr"
                      className="px-3 py-1 text-[12px] bg-white border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:outline-none focus:border-[#0071e3] transition-colors"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={savingNote}
                    className="px-4 py-1.5 text-[12.5px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60 whitespace-nowrap"
                  >
                    {savingNote
                      ? t(locale, 'savingEllipsis')
                      : t(locale, 'save')}
                  </button>
                </div>
              </form>
            )}

            <div className="divide-y divide-[#f5f5f7]">
              {unifiedTimeline.length === 0 ? (
                <div className="py-6 text-[13px] text-[#6e6e73]">
                  {t(locale, 'noResults')}
                </div>
              ) : (
                unifiedTimeline.map((item) => (
                  <div key={item.id} className="py-3.5 space-y-1">
                    {item.type === 'note' ? (
                      <>
                        <div className="flex items-center justify-between gap-2 text-[12px] text-[#6e6e73]">
                          <span>
                            <span className="font-semibold text-[#1d1d1f]">
                              {tNoteKind(locale, item.kind)}
                            </span>
                            <span aria-hidden="true"> · </span>
                            <span>{item.author}</span>
                          </span>
                          <span className="tabular-nums whitespace-nowrap">
                            {formatDate(item.createdAt, calendar, locale, true)}
                          </span>
                        </div>
                        <p className="text-[13.5px] text-[#1d1d1f] leading-relaxed">
                          {item.content}
                        </p>
                        {item.followUpAt && (
                          <div className="text-[11.5px] text-[#0066cc] tabular-nums">
                            {t(locale, 'nextFollowUp')}:{' '}
                            {formatDate(item.followUpAt, calendar, locale)}
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        <div className="flex items-center justify-between gap-2 text-[12px] text-[#6e6e73]">
                          <span className="font-mono text-[#0066cc]">
                            {item.eventName}
                          </span>
                          <span className="tabular-nums whitespace-nowrap">
                            {formatDate(item.createdAt, calendar, locale, true)}
                          </span>
                        </div>
                        <p className="text-[13px] text-[#424245]">
                          {item.summary}
                        </p>
                      </>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Tab 2: Linked Deals */}
        {drawerTab === 'deals' && (
          <div className="space-y-3">
            {linkedDeals.length === 0 ? (
              <div className="p-6 text-center bg-[#f5f5f7] rounded-[14px] space-y-2.5">
                <p className="text-[13px] text-[#6e6e73]">
                  {t(locale, 'noDealsForParty')}
                </p>
                {canWrite && (
                  <button
                    type="button"
                    onClick={() => onCreateDealForParty(party.id)}
                    className="px-4 py-1.5 text-[12.5px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed]"
                  >
                    {t(locale, 'newDeal')}
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-[#f5f5f7] border border-[#d2d2d7]/70 rounded-[14px]">
                {linkedDeals.map((d) => (
                  <div key={d.id} className="px-4 py-3.5 space-y-1">
                    <div className="flex items-start justify-between gap-3">
                      <div className="font-medium text-[13.5px] text-[#1d1d1f]">
                        {pickText(d.title, locale)}
                      </div>
                      <div className="text-[13.5px] font-semibold text-[#1d1d1f] tabular-nums whitespace-nowrap">
                        {formatMoney(d.valueUsd, currency, locale)}
                      </div>
                    </div>
                    <div className="text-[12px] text-[#6e6e73] flex flex-wrap items-center gap-2 tabular-nums">
                      <span className="font-mono">{d.code}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          d.stage === 'won'
                            ? 'text-emerald-700 font-medium'
                            : d.stage === 'lost'
                              ? 'text-rose-700 font-medium'
                              : 'text-[#0066cc] font-medium'
                        }
                      >
                        {t(locale, STAGE_LABEL_KEYS[d.stage])}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{d.probability}%</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {formatDate(d.expectedCloseAt, calendar, locale)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Linked Orders, Invoices, and Projects */}
        {drawerTab === 'ops' && (
          <div className="space-y-5">
            <div className="space-y-2.5">
              <h3 className="text-[13px] font-semibold text-[#1d1d1f]">
                {t(locale, 'linkedOrders')} ({linkedOrders.length})
              </h3>
              <div className="divide-y divide-[#f5f5f7] border border-[#d2d2d7]/70 rounded-[14px]">
                {linkedOrders.map((o) => (
                  <div
                    key={o.id}
                    className="px-4 py-3 flex items-center justify-between text-[13px]"
                  >
                    <span className="font-mono font-medium text-[#1d1d1f]">
                      {o.number}
                    </span>
                    <span className="text-[#6e6e73]">
                      {t(locale, o.status)} ·{' '}
                      <span className="tabular-nums text-[#1d1d1f] font-semibold">
                        {formatMoney(o.totalUsd, currency, locale)}
                      </span>
                    </span>
                  </div>
                ))}
                {linkedOrders.length === 0 && (
                  <div className="px-4 py-4 text-[13px] text-[#6e6e73]">
                    {t(locale, 'noResults')}
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-[13px] font-semibold text-[#1d1d1f]">
                {t(locale, 'linkedInvoices')} ({linkedInvoices.length})
              </h3>
              <div className="divide-y divide-[#f5f5f7] border border-[#d2d2d7]/70 rounded-[14px]">
                {linkedInvoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="px-4 py-3 flex items-center justify-between text-[13px]"
                  >
                    <span className="font-mono font-medium text-[#1d1d1f]">
                      {inv.number}
                    </span>
                    <span className="text-[#6e6e73]">
                      <span
                        className={
                          inv.status === 'paid'
                            ? 'text-emerald-700 font-medium'
                            : 'text-amber-700 font-medium'
                        }
                      >
                        {t(locale, inv.status === 'paid' ? 'markPaid' : 'unpaid')}
                      </span>{' '}
                      ·{' '}
                      <span className="tabular-nums text-[#1d1d1f] font-semibold">
                        {formatMoney(inv.totalUsd, currency, locale)}
                      </span>
                    </span>
                  </div>
                ))}
                {linkedInvoices.length === 0 && (
                  <div className="px-4 py-4 text-[13px] text-[#6e6e73]">
                    {t(locale, 'noResults')}
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-[13px] font-semibold text-[#1d1d1f]">
                {t(locale, 'linkedProjects')} ({linkedProjects.length})
              </h3>
              <div className="divide-y divide-[#f5f5f7] border border-[#d2d2d7]/70 rounded-[14px]">
                {linkedProjects.map((p) => (
                  <div
                    key={p.id}
                    className="px-4 py-3 flex items-center justify-between text-[13px] gap-3"
                  >
                    <span className="text-[#1d1d1f] truncate">
                      {p.code} · {pickText(p.title, locale)}
                    </span>
                    <span className="text-[#6e6e73] shrink-0">
                      {t(locale, p.status)}
                    </span>
                  </div>
                ))}
                {linkedProjects.length === 0 && (
                  <div className="px-4 py-4 text-[13px] text-[#6e6e73]">
                    {t(locale, 'noResults')}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
