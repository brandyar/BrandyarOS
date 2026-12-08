import { useState, type FormEvent } from 'react';
import { Check, Copy, Link2, Plus, Trash2, X } from 'lucide-react';
import { formatDate, formatNumber, pickText } from '../../lib/format';
import { t, tPartySource, type UiKey } from '../../lib/i18n';
import type { MarketingTab } from '../../lib/navigation';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type { PartySource } from '../../types/os';

interface MarketingViewProps {
  activeTab?: MarketingTab;
  onTabChange?: (tab: MarketingTab) => void;
}

const CAMPAIGN_STATUSES = ['active', 'scheduled', 'completed'] as const;
const LEAD_SOURCES: PartySource[] = [
  'inbound',
  'campaign',
  'direct',
  'referral',
  'partner',
];

export function MarketingView({ activeTab }: MarketingViewProps) {
  const {
    state,
    hasPermission,
    createCampaign,
    updateCampaign,
    deleteCampaign,
    createLeadForm,
    toggleLeadForm,
    deleteLeadForm,
  } = useWorkspace();
  const { locale, calendar } = state.config;
  const tab: MarketingTab = activeTab ?? 'campaigns';
  const canWriteCrm = hasPermission('crm:write');

  // New Campaign Modal
  const [cmpModalOpen, setCmpModalOpen] = useState(false);
  const [cmpNameFa, setCmpNameFa] = useState('');
  const [cmpNameEn, setCmpNameEn] = useState('');
  const [cmpChannelFa, setCmpChannelFa] = useState('');
  const [cmpChannelEn, setCmpChannelEn] = useState('');
  const [cmpAudienceFa, setCmpAudienceFa] = useState('');
  const [cmpAudienceEn, setCmpAudienceEn] = useState('');
  const [cmpSentCount, setCmpSentCount] = useState('0');
  const [cmpConvRate, setCmpConvRate] = useState('0');
  const [cmpStatus, setCmpStatus] = useState<'active' | 'scheduled' | 'completed'>('active');
  const [cmpBusy, setCmpBusy] = useState(false);

  // New Lead Form Modal
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [formTitleFa, setFormTitleFa] = useState('');
  const [formTitleEn, setFormTitleEn] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formSource, setFormSource] = useState<PartySource>('inbound');
  const [formCampaignId, setFormCampaignId] = useState('');
  const [formSlug, setFormSlug] = useState('');
  const [formBusy, setFormBusy] = useState(false);

  const [copiedSlugId, setCopiedSlugId] = useState<string | null>(null);

  const campaignMap = new Map(state.campaigns.map((c) => [c.id, c]));

  const handleCreateCampaign = async (e: FormEvent) => {
    e.preventDefault();
    const nFa = cmpNameFa.trim() || cmpNameEn.trim();
    const nEn = cmpNameEn.trim() || cmpNameFa.trim();
    const cFa = cmpChannelFa.trim() || cmpChannelEn.trim();
    const cEn = cmpChannelEn.trim() || cmpChannelFa.trim();
    const aFa = cmpAudienceFa.trim() || cmpAudienceEn.trim();
    const aEn = cmpAudienceEn.trim() || cmpAudienceFa.trim();
    if (!nFa || !cFa || !aFa) return;

    setCmpBusy(true);
    const ok = await createCampaign({
      nameFa: nFa,
      nameEn: nEn,
      channelFa: cFa,
      channelEn: cEn,
      audienceFa: aFa,
      audienceEn: aEn,
      sentCount: Math.max(0, Math.round(Number(cmpSentCount) || 0)),
      conversionRate: Math.min(100, Math.max(0, Number(cmpConvRate) || 0)),
      status: cmpStatus,
    });
    setCmpBusy(false);
    if (ok) {
      setCmpNameFa('');
      setCmpNameEn('');
      setCmpChannelFa('');
      setCmpChannelEn('');
      setCmpAudienceFa('');
      setCmpAudienceEn('');
      setCmpSentCount('0');
      setCmpConvRate('0');
      setCmpModalOpen(false);
    }
  };

  const handleCreateLeadForm = async (e: FormEvent) => {
    e.preventDefault();
    const tFa = formTitleFa.trim() || formTitleEn.trim();
    const tEn = formTitleEn.trim() || formTitleFa.trim();
    if (!tFa) return;
    setFormBusy(true);
    const ok = await createLeadForm({
      titleFa: tFa,
      titleEn: tEn,
      description: formDesc.trim() || undefined,
      defaultSource: formSource,
      campaignId: formCampaignId || undefined,
      slug: formSlug.trim() || undefined,
    });
    setFormBusy(false);
    if (ok) {
      setFormTitleFa('');
      setFormTitleEn('');
      setFormDesc('');
      setFormSlug('');
      setFormCampaignId('');
      setFormModalOpen(false);
    }
  };

  const copyShareUrl = async (formId: string, slug: string) => {
    const shareUrl = `${window.location.origin}/?leadForm=${encodeURIComponent(slug)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedSlugId(formId);
      setTimeout(() => setCopiedSlugId(null), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-[20px] font-semibold text-[#1d1d1f] tracking-tight">
            {t(locale, tab === 'campaigns' ? 'mktTabCampaigns' : 'mktTabLeadForms')}
          </h2>
          <p className="text-[14px] text-[#6e6e73]">
            {t(locale, 'marketingSubtitle')}
          </p>
        </div>

        {canWriteCrm && (
          <div className="flex flex-wrap items-center gap-2">
            {tab === 'campaigns' ? (
              <button
                type="button"
                onClick={() => setCmpModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] transition-all whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                <span>{t(locale, 'mktNewCampaignBtn')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setFormModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] transition-all whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                <span>{t(locale, 'mktNewLeadFormBtn')}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {tab === 'campaigns' && (
        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-[14px]">
              <thead>
                <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73]">
                  <th className="text-start font-medium px-6 py-3.5">
                    {t(locale, 'name')}
                  </th>
                  <th className="text-start font-medium px-4 py-3.5">
                    {t(locale, 'channel')}
                  </th>
                  <th className="text-start font-medium px-4 py-3.5">
                    {t(locale, 'audience')}
                  </th>
                  <th className="text-start font-medium px-4 py-3.5">
                    {t(locale, 'status')}
                  </th>
                  <th className="text-end font-medium px-4 py-3.5">
                    {t(locale, 'sent')}
                  </th>
                  <th className="text-end font-medium px-4 py-3.5">
                    {t(locale, 'conversion')}
                  </th>
                  <th className="text-end font-medium px-4 py-3.5">
                    {t(locale, 'created')}
                  </th>
                  {canWriteCrm && (
                    <th className="text-end font-medium px-6 py-3.5">
                      {t(locale, 'actions')}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f5f5f7]">
                {state.campaigns.length === 0 ? (
                  <tr>
                    <td
                      colSpan={canWriteCrm ? 8 : 7}
                      className="px-6 py-10 text-center text-[13px] text-[#86868b]"
                    >
                      {t(locale, 'marketingNoCampaigns')}
                    </td>
                  </tr>
                ) : (
                  state.campaigns.map((cmp) => (
                    <tr key={cmp.id} className="hover:bg-[#f5f5f7]/60">
                      <td className="px-6 py-4 font-semibold text-[#1d1d1f]">
                        {pickText(cmp.name, locale)}
                      </td>
                      <td className="px-4 py-4 text-[#424245]">
                        {pickText(cmp.channel, locale)}
                      </td>
                      <td className="px-4 py-4 text-[#6e6e73]">
                        {pickText(cmp.audience, locale)}
                      </td>
                      <td className="px-4 py-4">
                        {canWriteCrm ? (
                          <select
                            value={cmp.status}
                            onChange={(e) =>
                              void updateCampaign(cmp.id, {
                                status: e.target.value as 'active' | 'scheduled' | 'completed',
                              })
                            }
                            className="px-3 py-1 text-[12.5px] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3]"
                          >
                            {CAMPAIGN_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {t(locale, `mktStatus_${st}` as UiKey)}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-[13px] font-medium text-[#1d1d1f]">
                            {t(locale, `mktStatus_${cmp.status}` as UiKey)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-4 text-end tabular-nums text-[#1d1d1f] font-medium">
                        {formatNumber(cmp.sentCount, locale)}
                      </td>
                      <td className="px-4 py-4 text-end tabular-nums text-[#0066cc] font-semibold">
                        {cmp.conversionRate}%
                      </td>
                      <td className="px-4 py-4 text-end text-[13px] text-[#6e6e73] tabular-nums whitespace-nowrap">
                        {formatDate(cmp.launchedAt, calendar, locale)}
                      </td>
                      {canWriteCrm && (
                        <td className="px-6 py-4 text-end whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => void deleteCampaign(cmp.id)}
                            aria-label={t(locale, 'remove')}
                            className="p-1.5 text-[#86868b] hover:text-rose-600 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'leadForms' && (
        <div className="space-y-4">
          {state.marketingLeadForms.length === 0 ? (
            <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] px-6 py-12 text-center text-[13px] text-[#86868b]">
              {t(locale, 'mktNoLeadForms')}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {state.marketingLeadForms.map((form) => {
                const shareUrl = `${window.location.origin}/?leadForm=${encodeURIComponent(form.slug)}`;
                const linkedCmp = form.campaignId
                  ? campaignMap.get(form.campaignId)
                  : undefined;

                return (
                  <div
                    key={form.id}
                    className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-5 space-y-4 flex flex-col justify-between"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="font-semibold text-[16px] text-[#1d1d1f]">
                            {pickText(form.title, locale)}
                          </div>
                          {form.description && (
                            <p className="text-[13px] text-[#6e6e73] mt-0.5">
                              {form.description}
                            </p>
                          )}
                        </div>
                        {canWriteCrm && (
                          <button
                            type="button"
                            onClick={() => void toggleLeadForm(form.id)}
                            className={`px-3 py-1 text-[12px] font-medium rounded-full transition-colors whitespace-nowrap ${
                              form.active
                                ? 'bg-[#1d1d1f] text-white'
                                : 'bg-[#f5f5f7] text-[#6e6e73] border border-[#d2d2d7]'
                            }`}
                          >
                            {form.active ? t(locale, 'enabled') : t(locale, 'disabled')}
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[12px] text-[#6e6e73]">
                        <span>{tPartySource(locale, form.defaultSource)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums font-medium text-[#1d1d1f]">
                          {formatNumber(form.submissionsCount, locale)}{' '}
                          {t(locale, 'mktSubmissionsCount')}
                        </span>
                        {linkedCmp && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#0066cc]">
                              {pickText(linkedCmp.name, locale)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2.5 pt-2 border-t border-[#f5f5f7]">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 min-w-0 flex items-center gap-1.5 px-3 py-1.5 bg-[#f5f5f7] border border-[#d2d2d7]/80 rounded-full">
                          <Link2 className="w-3.5 h-3.5 text-[#0071e3] shrink-0" />
                          <span
                            dir="ltr"
                            className="text-[11.5px] font-mono text-[#424245] truncate"
                          >
                            {shareUrl}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void copyShareUrl(form.id, form.slug)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-[12px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] whitespace-nowrap"
                        >
                          {copiedSlugId === form.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {copiedSlugId === form.id
                              ? t(locale, 'copied')
                              : t(locale, 'mktCopyPublicLink')}
                          </span>
                        </button>
                        {canWriteCrm && (
                          <button
                            type="button"
                            onClick={() => void deleteLeadForm(form.id)}
                            aria-label={t(locale, 'remove')}
                            className="p-1.5 text-[#86868b] hover:text-rose-600 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modal: New Campaign */}
      {cmpModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setCmpModalOpen(false)}
        >
          <form
            onSubmit={handleCreateCampaign}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5">
              <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f]">
                {t(locale, 'mktNewCampaignBtn')}
              </h3>
              <button
                type="button"
                onClick={() => setCmpModalOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'mktCampaignNameFaLabel')}
                </label>
                <input
                  required
                  value={cmpNameFa}
                  onChange={(e) => setCmpNameFa(e.target.value)}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'mktCampaignNameEnLabel')}
                </label>
                <input
                  required
                  dir="ltr"
                  value={cmpNameEn}
                  onChange={(e) => setCmpNameEn(e.target.value)}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'mktChannelFaLabel')}
                </label>
                <input
                  required
                  value={cmpChannelFa}
                  onChange={(e) => setCmpChannelFa(e.target.value)}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'mktChannelEnLabel')}
                </label>
                <input
                  required
                  dir="ltr"
                  value={cmpChannelEn}
                  onChange={(e) => setCmpChannelEn(e.target.value)}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'mktAudienceFaLabel')}
                </label>
                <input
                  required
                  value={cmpAudienceFa}
                  onChange={(e) => setCmpAudienceFa(e.target.value)}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'mktAudienceEnLabel')}
                </label>
                <input
                  required
                  dir="ltr"
                  value={cmpAudienceEn}
                  onChange={(e) => setCmpAudienceEn(e.target.value)}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'status')}
                </label>
                <select
                  value={cmpStatus}
                  onChange={(e) =>
                    setCmpStatus(e.target.value as 'active' | 'scheduled' | 'completed')
                  }
                  className="w-full px-3 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                >
                  {CAMPAIGN_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {t(locale, `mktStatus_${st}` as UiKey)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'mktSentCountLabel')}
                </label>
                <input
                  type="number"
                  min={0}
                  dir="ltr"
                  value={cmpSentCount}
                  onChange={(e) => setCmpSentCount(e.target.value)}
                  className="w-full px-3.5 py-2 text-[13px] tabular-nums bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'mktConversionRateLabel')}
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  dir="ltr"
                  value={cmpConvRate}
                  onChange={(e) => setCmpConvRate(e.target.value)}
                  className="w-full px-3.5 py-2 text-[13px] tabular-nums bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCmpModalOpen(false)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={cmpBusy}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
              >
                {cmpBusy ? t(locale, 'savingEllipsis') : t(locale, 'create')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: New Lead Capture Form */}
      {formModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setFormModalOpen(false)}
        >
          <form
            onSubmit={handleCreateLeadForm}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5">
              <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f]">
                {t(locale, 'mktNewLeadFormBtn')}
              </h3>
              <button
                type="button"
                onClick={() => setFormModalOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'mktFormTitleFaLabel')}
                </label>
                <input
                  required
                  value={formTitleFa}
                  onChange={(e) => setFormTitleFa(e.target.value)}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'mktFormTitleEnLabel')}
                </label>
                <input
                  required
                  dir="ltr"
                  value={formTitleEn}
                  onChange={(e) => setFormTitleEn(e.target.value)}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                {t(locale, 'mktFormDescLabel')}
              </label>
              <textarea
                rows={2}
                value={formDesc}
                onChange={(e) => setFormDesc(e.target.value)}
                className="w-full px-4 py-2.5 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[18px] focus:bg-white focus:outline-none focus:border-[#0071e3] resize-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'mktFormDefaultSourceLabel')}
                </label>
                <select
                  value={formSource}
                  onChange={(e) => setFormSource(e.target.value as PartySource)}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                >
                  {LEAD_SOURCES.map((src) => (
                    <option key={src} value={src}>
                      {tPartySource(locale, src)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'mktFormLinkedCampaignLabel')}
                </label>
                <select
                  value={formCampaignId}
                  onChange={(e) => setFormCampaignId(e.target.value)}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                >
                  <option value="">{t(locale, 'mktNoLinkedCampaign')}</option>
                  {state.campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {pickText(c.name, locale)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                {t(locale, 'mktFormSlugOptionalLabel')}
              </label>
              <input
                dir="ltr"
                value={formSlug}
                onChange={(e) => setFormSlug(e.target.value)}
                placeholder="demo-request"
                className="w-full px-4 py-2 text-[13.5px] font-mono bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setFormModalOpen(false)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={formBusy}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
              >
                {formBusy ? t(locale, 'savingEllipsis') : t(locale, 'create')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
