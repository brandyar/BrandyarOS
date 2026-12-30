import { useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Eye,
  Link2,
  Pencil,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { formatDate, formatMoney, formatNumber, pickText } from '../../lib/format';
import { t, tPartySource, type UiKey } from '../../lib/i18n';
import type { MarketingTab } from '../../lib/navigation';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type { Campaign, MarketingLeadForm, PartySource } from '../../types/os';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ResponsiveDataView } from '../ui/ResponsiveDataView';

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
    updateLeadForm,
    toggleLeadForm,
    deleteLeadForm,
  } = useWorkspace();
  const { locale, calendar, currency } = state.config;
  const isFa = locale === 'fa';
  const tab: MarketingTab = activeTab ?? 'campaigns';
  const canWriteCrm = hasPermission('crm:write');

  // Create / Edit Campaign Modal
  const [cmpModalOpen, setCmpModalOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<Campaign | null>(null);
  const [cmpName, setCmpName] = useState('');
  const [cmpChannel, setCmpChannel] = useState('');
  const [cmpAudience, setCmpAudience] = useState('');
  const [cmpSentCount, setCmpSentCount] = useState('0');
  const [cmpConvRate, setCmpConvRate] = useState('0');
  const [cmpStatus, setCmpStatus] =
    useState<'active' | 'scheduled' | 'completed'>('active');
  const [cmpBusy, setCmpBusy] = useState(false);

  // Create / Edit Lead Form Modal
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingForm, setEditingForm] = useState<MarketingLeadForm | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formSource, setFormSource] = useState<PartySource>('inbound');
  const [formCampaignId, setFormCampaignId] = useState('');
  const [formSlug, setFormSlug] = useState('');
  const [formBusy, setFormBusy] = useState(false);

  // Live Lead Form Preview Modal
  const [previewForm, setPreviewForm] = useState<MarketingLeadForm | null>(null);

  // Safe Delete Confirmation
  const [pendingDelete, setPendingDelete] = useState<
    | { kind: 'campaign'; id: string; label: string }
    | { kind: 'leadForm'; id: string; label: string }
    | null
  >(null);
  const [deleting, setDeleting] = useState(false);

  const [copiedSlugId, setCopiedSlugId] = useState<string | null>(null);

  const campaignMap = useMemo(
    () => new Map(state.campaigns.map((c) => [c.id, c])),
    [state.campaigns],
  );

  // Live CRM-linked marketing metrics
  const liveMarketingStats = useMemo(() => {
    const submissionsByCampaign = new Map<string, number>();
    let totalFormSubmissions = 0;
    for (const f of state.marketingLeadForms) {
      totalFormSubmissions += f.submissionsCount;
      if (f.campaignId) {
        submissionsByCampaign.set(
          f.campaignId,
          (submissionsByCampaign.get(f.campaignId) ?? 0) + f.submissionsCount,
        );
      }
    }

    const inboundParties = state.parties.filter(
      (p) => p.source === 'campaign' || p.source === 'inbound',
    );
    const convertedCustomers = inboundParties.filter((p) =>
      p.roles.includes('customer'),
    ).length;
    const inboundWonDeals = state.deals.filter(
      (d) =>
        d.stage === 'won' &&
        (d.source === 'campaign' || d.source === 'inbound'),
    );
    const inboundWonUsd = inboundWonDeals.reduce((sum, d) => sum + d.valueUsd, 0);
    const liveConversionPct =
      inboundParties.length > 0
        ? Math.round((convertedCustomers / inboundParties.length) * 100)
        : 0;

    return {
      submissionsByCampaign,
      totalFormSubmissions,
      inboundLeadsCount: inboundParties.length,
      convertedCustomers,
      inboundWonUsd,
      liveConversionPct,
    };
  }, [state.marketingLeadForms, state.parties, state.deals]);

  const openNewCampaignModal = () => {
    setEditingCampaign(null);
    setCmpName('');
    setCmpChannel('');
    setCmpAudience('');
    setCmpSentCount('0');
    setCmpConvRate('0');
    setCmpStatus('active');
    setCmpModalOpen(true);
  };

  const openEditCampaignModal = (cmp: Campaign) => {
    setEditingCampaign(cmp);
    setCmpName(pickText(cmp.name, locale));
    setCmpChannel(pickText(cmp.channel, locale));
    setCmpAudience(pickText(cmp.audience, locale));
    setCmpSentCount(String(cmp.sentCount));
    setCmpConvRate(String(cmp.conversionRate));
    setCmpStatus(cmp.status);
    setCmpModalOpen(true);
  };

  const openNewLeadFormModal = () => {
    setEditingForm(null);
    setFormTitle('');
    setFormDesc('');
    setFormSource('inbound');
    setFormCampaignId('');
    setFormSlug('');
    setFormModalOpen(true);
  };

  const openEditLeadFormModal = (form: MarketingLeadForm) => {
    setEditingForm(form);
    setFormTitle(pickText(form.title, locale));
    setFormDesc(form.description ?? '');
    setFormSource(form.defaultSource);
    setFormCampaignId(form.campaignId ?? '');
    setFormSlug(form.slug);
    setFormModalOpen(true);
  };

  const handleSaveCampaign = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = cmpName.trim();
    const trimmedChannel = cmpChannel.trim();
    const trimmedAudience = cmpAudience.trim();
    if (!trimmedName || !trimmedChannel || !trimmedAudience) return;

    setCmpBusy(true);
    let ok = false;
    if (editingCampaign) {
      ok = await updateCampaign(editingCampaign.id, {
        nameFa: isFa ? trimmedName : editingCampaign.name.fa,
        nameEn: !isFa ? trimmedName : editingCampaign.name.en,
        channelFa: isFa ? trimmedChannel : editingCampaign.channel.fa,
        channelEn: !isFa ? trimmedChannel : editingCampaign.channel.en,
        audienceFa: isFa ? trimmedAudience : editingCampaign.audience.fa,
        audienceEn: !isFa ? trimmedAudience : editingCampaign.audience.en,
        sentCount: Math.max(0, Math.round(Number(cmpSentCount) || 0)),
        conversionRate: Math.min(100, Math.max(0, Number(cmpConvRate) || 0)),
        status: cmpStatus,
      });
    } else {
      ok = await createCampaign({
        nameFa: trimmedName,
        nameEn: trimmedName,
        channelFa: trimmedChannel,
        channelEn: trimmedChannel,
        audienceFa: trimmedAudience,
        audienceEn: trimmedAudience,
        sentCount: Math.max(0, Math.round(Number(cmpSentCount) || 0)),
        conversionRate: Math.min(100, Math.max(0, Number(cmpConvRate) || 0)),
        status: cmpStatus,
      });
    }
    setCmpBusy(false);
    if (ok) {
      setEditingCampaign(null);
      setCmpName('');
      setCmpChannel('');
      setCmpAudience('');
      setCmpSentCount('0');
      setCmpConvRate('0');
      setCmpModalOpen(false);
    }
  };

  const handleSaveLeadForm = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedTitle = formTitle.trim();
    if (!trimmedTitle) return;
    setFormBusy(true);
    let ok = false;
    if (editingForm) {
      ok = await updateLeadForm(editingForm.id, {
        titleFa: isFa ? trimmedTitle : editingForm.title.fa,
        titleEn: !isFa ? trimmedTitle : editingForm.title.en,
        description: formDesc.trim(),
        defaultSource: formSource,
        campaignId: formCampaignId || null,
      });
    } else {
      ok = await createLeadForm({
        titleFa: trimmedTitle,
        titleEn: trimmedTitle,
        description: formDesc.trim() || undefined,
        defaultSource: formSource,
        campaignId: formCampaignId || undefined,
        slug: formSlug.trim() || undefined,
      });
    }
    setFormBusy(false);
    if (ok) {
      setEditingForm(null);
      setFormTitle('');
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
          <h2 className="font-display text-[20px] font-semibold text-[#1d1d1f] tracking-tight dark:text-[#f5f5f7]">
            {t(locale, tab === 'campaigns' ? 'mktTabCampaigns' : 'mktTabLeadForms')}
          </h2>
          <p className="text-[14px] text-[#6e6e73] dark:text-[#a1a1a6]">
            {t(locale, 'marketingSubtitle')}
          </p>
        </div>

        {canWriteCrm && (
          <div className="flex flex-wrap items-center gap-2">
            {tab === 'campaigns' ? (
              <button
                type="button"
                onClick={openNewCampaignModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] transition-all whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                <span>{t(locale, 'mktNewCampaignBtn')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={openNewLeadFormModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] transition-all whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                <span>{t(locale, 'mktNewLeadFormBtn')}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Live CRM-Linked Marketing Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-3.5 sm:p-5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="text-[11.5px] sm:text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
            {isFa ? 'ثبت‌نام از فرم‌های جذب' : 'Lead Form Submissions'}
          </div>
          <div className="font-display text-[18px] sm:text-[22px] font-semibold text-[#1d1d1f] tabular-nums mt-1 truncate dark:text-[#f5f5f7]">
            {formatNumber(liveMarketingStats.totalFormSubmissions, locale)}
          </div>
          <div className="text-[11px] sm:text-[11.5px] text-[#6e6e73] mt-1 dark:text-[#a1a1a6]">
            {isFa
              ? `${formatNumber(state.marketingLeadForms.length, locale)} فرم فعال/ثبت‌شده`
              : `${formatNumber(state.marketingLeadForms.length, locale)} lead forms`}
          </div>
        </div>

        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-3.5 sm:p-5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="text-[11.5px] sm:text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
            {isFa ? 'سرنخ‌های بازاریابی در CRM' : 'CRM Marketing Leads'}
          </div>
          <div className="font-display text-[18px] sm:text-[22px] font-semibold text-[#0066cc] tabular-nums mt-1 truncate dark:text-[#2997ff]">
            {formatNumber(liveMarketingStats.inboundLeadsCount, locale)}
          </div>
          <div className="text-[11px] sm:text-[11.5px] text-[#6e6e73] mt-1 dark:text-[#a1a1a6]">
            {isFa ? 'منبع کمپین و ورودی آنلاین' : 'Campaign & inbound sources'}
          </div>
        </div>

        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-3.5 sm:p-5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="text-[11.5px] sm:text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
            {isFa ? 'نرخ تبدیل واقعی به مشتری' : 'Live Lead → Customer'}
          </div>
          <div className="font-display text-[18px] sm:text-[22px] font-semibold text-emerald-700 tabular-nums mt-1 truncate dark:text-emerald-400">
            {liveMarketingStats.liveConversionPct}%
          </div>
          <div className="text-[11px] sm:text-[11.5px] text-[#6e6e73] mt-1 tabular-nums dark:text-[#a1a1a6]">
            {isFa
              ? `${formatNumber(liveMarketingStats.convertedCustomers, locale)} مشتری تبدیل‌شده`
              : `${formatNumber(liveMarketingStats.convertedCustomers, locale)} converted customers`}
          </div>
        </div>

        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-3.5 sm:p-5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="text-[11.5px] sm:text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
            {isFa ? 'فروش موفق از کمپین‌ها' : 'Won Revenue (Marketing)'}
          </div>
          <div className="font-display text-[18px] sm:text-[22px] font-semibold text-[#1d1d1f] tabular-nums mt-1 truncate dark:text-[#f5f5f7]">
            {formatMoney(liveMarketingStats.inboundWonUsd, currency, locale)}
          </div>
          <div className="text-[11px] sm:text-[11.5px] text-[#6e6e73] mt-1 dark:text-[#a1a1a6]">
            {isFa ? 'محاسبه‌شده مستقیم از CRM' : 'Live from closed-won CRM deals'}
          </div>
        </div>
      </div>

      {tab === 'campaigns' && (
        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <ResponsiveDataView
            items={state.campaigns}
            keyExtractor={(cmp) => cmp.id}
            emptyState={
              <div className="px-6 py-10 text-center text-[13px] text-[#86868b] dark:text-[#8e8e93]">
                {t(locale, 'marketingNoCampaigns')}
              </div>
            }
            mobileListClassName="p-3 space-y-2.5 bg-[#fbfbfd]/50 dark:bg-[#161618]"
            renderDesktopTable={() => (
              <div className="overflow-x-auto">
                <table className="w-full text-[14px]">
                  <thead>
                    <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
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
                        {isFa ? 'سرنخ‌های فرم' : 'Live Leads'}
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
                  <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                    {state.campaigns.map((cmp) => {
                      const linkedLeads =
                        liveMarketingStats.submissionsByCampaign.get(cmp.id) ?? 0;
                      return (
                        <tr key={cmp.id} className="hover:bg-[#f5f5f7]/60 dark:hover:bg-[#2c2c2e]/60">
                          <td className="px-6 py-4 font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                            {pickText(cmp.name, locale)}
                          </td>
                          <td className="px-4 py-4 text-[#424245] dark:text-[#d1d1d6]">
                            {pickText(cmp.channel, locale)}
                          </td>
                          <td className="px-4 py-4 text-[#6e6e73] dark:text-[#a1a1a6]">
                            {pickText(cmp.audience, locale)}
                          </td>
                          <td className="px-4 py-4">
                            {canWriteCrm ? (
                              <select
                                value={cmp.status}
                                onChange={(e) =>
                                  void updateCampaign(cmp.id, {
                                    status: e.target.value as
                                      | 'active'
                                      | 'scheduled'
                                      | 'completed',
                                  })
                                }
                                className="px-3 py-1 text-[12.5px] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e] dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
                              >
                                {CAMPAIGN_STATUSES.map((st) => (
                                  <option key={st} value={st}>
                                    {t(locale, `mktStatus_${st}` as UiKey)}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="text-[13px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                                {t(locale, `mktStatus_${cmp.status}` as UiKey)}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-4 text-end tabular-nums">
                            <span
                              className={`inline-flex items-center gap-1 text-[13px] font-semibold ${
                                linkedLeads > 0
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-[#86868b] dark:text-[#8e8e93]'
                              }`}
                            >
                              <Users className="w-3.5 h-3.5" />
                              {formatNumber(linkedLeads, locale)}
                            </span>
                          </td>
                          <td className="px-4 py-4 text-end tabular-nums text-[#1d1d1f] font-medium dark:text-[#f5f5f7]">
                            {formatNumber(cmp.sentCount, locale)}
                          </td>
                          <td className="px-4 py-4 text-end tabular-nums text-[#0066cc] font-semibold dark:text-[#2997ff]">
                            {cmp.conversionRate}%
                          </td>
                          <td className="px-4 py-4 text-end text-[13px] text-[#6e6e73] tabular-nums whitespace-nowrap dark:text-[#a1a1a6]">
                            {formatDate(cmp.launchedAt, calendar, locale)}
                          </td>
                          {canWriteCrm && (
                            <td className="px-6 py-4 text-end whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditCampaignModal(cmp)}
                                  aria-label={isFa ? 'ویرایش کمپین' : 'Edit campaign'}
                                  title={isFa ? 'ویرایش کمپین' : 'Edit campaign'}
                                  className="p-1.5 text-[#86868b] hover:text-[#1d1d1f] transition-colors dark:text-[#8e8e93] dark:hover:text-[#f5f5f7]"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPendingDelete({
                                      kind: 'campaign',
                                      id: cmp.id,
                                      label: pickText(cmp.name, locale),
                                    })
                                  }
                                  aria-label={t(locale, 'remove')}
                                  className="p-1.5 text-[#86868b] hover:text-rose-600 transition-colors dark:text-[#8e8e93] dark:hover:text-rose-300"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            renderMobileCard={(cmp) => {
              const linkedLeads =
                liveMarketingStats.submissionsByCampaign.get(cmp.id) ?? 0;
              return (
                <div className="bg-white border border-[#d2d2d7]/70 rounded-[16px] p-4 space-y-3 dark:bg-[#1c1c1e] dark:border-[#38383a]/70">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="font-semibold text-[14.5px] text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                        {pickText(cmp.name, locale)}
                      </div>
                      <div className="text-[12px] text-[#6e6e73] mt-0.5 truncate dark:text-[#a1a1a6]">
                        {pickText(cmp.channel, locale)} · {pickText(cmp.audience, locale)}
                      </div>
                    </div>
                    {canWriteCrm ? (
                      <select
                        value={cmp.status}
                        onChange={(e) =>
                          void updateCampaign(cmp.id, {
                            status: e.target.value as
                              | 'active'
                              | 'scheduled'
                              | 'completed',
                          })
                        }
                        className="px-2.5 py-1 text-[11.5px] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full text-[#1d1d1f] shrink-0 focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e] dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
                      >
                        {CAMPAIGN_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {t(locale, `mktStatus_${st}` as UiKey)}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-[12px] font-medium text-[#1d1d1f] shrink-0 dark:text-[#f5f5f7]">
                        {t(locale, `mktStatus_${cmp.status}` as UiKey)}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                    <div>
                      <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                        {isFa ? 'سرنخ‌های فرم' : 'Live Leads'}
                      </div>
                      <div
                        className={`inline-flex items-center gap-1 text-[13px] font-semibold tabular-nums mt-0.5 ${
                          linkedLeads > 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-[#86868b] dark:text-[#8e8e93]'
                        }`}
                      >
                        <Users className="w-3.5 h-3.5" />
                        {formatNumber(linkedLeads, locale)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                        {t(locale, 'sent')}
                      </div>
                      <div className="text-[13px] font-medium tabular-nums text-[#1d1d1f] mt-0.5 dark:text-[#f5f5f7]">
                        {formatNumber(cmp.sentCount, locale)}
                      </div>
                    </div>
                    <div className="text-end">
                      <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                        {t(locale, 'conversion')}
                      </div>
                      <div className="text-[13px] font-semibold tabular-nums text-[#0066cc] mt-0.5 dark:text-[#2997ff]">
                        {cmp.conversionRate}%
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                    <span className="text-[11.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                      {formatDate(cmp.launchedAt, calendar, locale)}
                    </span>
                    {canWriteCrm && (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditCampaignModal(cmp)}
                          aria-label={isFa ? 'ویرایش کمپین' : 'Edit campaign'}
                          className="p-2 text-[#6e6e73] hover:text-[#1d1d1f] transition-colors dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDelete({
                              kind: 'campaign',
                              id: cmp.id,
                              label: pickText(cmp.name, locale),
                            })
                          }
                          aria-label={t(locale, 'remove')}
                          className="p-2 text-[#6e6e73] hover:text-rose-600 transition-colors dark:text-[#a1a1a6] dark:hover:text-rose-300"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            }}
          />
        </div>
      )}

      {tab === 'leadForms' && (
        <div className="space-y-4">
          {state.marketingLeadForms.length === 0 ? (
            <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] px-6 py-12 text-center text-[13px] text-[#86868b] dark:bg-[#1c1c1e] dark:border-[#38383a]/60 dark:text-[#8e8e93]">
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
                    className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-5 space-y-4 flex flex-col justify-between dark:bg-[#1c1c1e] dark:border-[#38383a]/60"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="font-semibold text-[16px] text-[#1d1d1f] dark:text-[#f5f5f7]">
                            {pickText(form.title, locale)}
                          </div>
                          {form.description && (
                            <p className="text-[13px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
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
                                ? 'bg-[#1d1d1f] text-white dark:bg-[#f5f5f7] dark:text-[#1d1d1f]'
                                : 'bg-[#f5f5f7] text-[#6e6e73] border border-[#d2d2d7] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:border-[#38383a]'
                            }`}
                          >
                            {form.active ? t(locale, 'enabled') : t(locale, 'disabled')}
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        <span>{tPartySource(locale, form.defaultSource)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {formatNumber(form.submissionsCount, locale)}{' '}
                          {t(locale, 'mktSubmissionsCount')}
                        </span>
                        {linkedCmp && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#0066cc] dark:text-[#2997ff]">
                              {pickText(linkedCmp.name, locale)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2.5 pt-2 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <div className="w-full sm:w-auto sm:flex-1 min-w-0 flex items-center gap-1.5 px-3 py-1.5 bg-[#f5f5f7] border border-[#d2d2d7]/80 rounded-full dark:bg-[#2c2c2e] dark:border-[#38383a]/80">
                          <Link2 className="w-3.5 h-3.5 text-[#0071e3] shrink-0 dark:text-[#2997ff]" />
                          <span
                            dir="ltr"
                            className="text-[11.5px] font-mono text-[#424245] truncate dark:text-[#d1d1d6]"
                          >
                            {shareUrl}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPreviewForm(form)}
                          title={isFa ? 'پیش‌نمایش فرم' : 'Preview form'}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-[12px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] whitespace-nowrap dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366]"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">
                            {isFa ? 'پیش‌نمایش' : 'Preview'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void copyShareUrl(form.id, form.slug)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-[12px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] whitespace-nowrap dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366]"
                        >
                          {copiedSlugId === form.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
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
                          <>
                            <button
                              type="button"
                              onClick={() => openEditLeadFormModal(form)}
                              aria-label={isFa ? 'ویرایش فرم' : 'Edit form'}
                              title={isFa ? 'ویرایش فرم' : 'Edit form'}
                              className="p-1.5 text-[#86868b] hover:text-[#1d1d1f] transition-colors dark:text-[#8e8e93] dark:hover:text-[#f5f5f7]"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingDelete({
                                  kind: 'leadForm',
                                  id: form.id,
                                  label: pickText(form.title, locale),
                                })
                              }
                              aria-label={t(locale, 'remove')}
                              className="p-1.5 text-[#86868b] hover:text-rose-600 transition-colors dark:text-[#8e8e93] dark:hover:text-rose-300"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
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

      {/* Modal: Create / Edit Campaign */}
      {cmpModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setCmpModalOpen(false)}
        >
          <form
            onSubmit={handleSaveCampaign}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6 dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {editingCampaign
                  ? isFa
                    ? 'ویرایش کمپین'
                    : 'Edit Campaign'
                  : t(locale, 'mktNewCampaignBtn')}
              </h3>
              <button
                type="button"
                onClick={() => setCmpModalOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                {t(locale, 'name')}
              </label>
              <input
                required
                value={cmpName}
                onChange={(e) => setCmpName(e.target.value)}
                placeholder={t(locale, 'mktCampaignNamePh')}
                className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'channel')}
                </label>
                <input
                  required
                  value={cmpChannel}
                  onChange={(e) => setCmpChannel(e.target.value)}
                  placeholder={t(locale, 'mktChannelPh')}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'audience')}
                </label>
                <input
                  required
                  value={cmpAudience}
                  onChange={(e) => setCmpAudience(e.target.value)}
                  placeholder={t(locale, 'mktAudiencePh')}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'status')}
                </label>
                <select
                  value={cmpStatus}
                  onChange={(e) =>
                    setCmpStatus(
                      e.target.value as 'active' | 'scheduled' | 'completed',
                    )
                  }
                  className="w-full px-3 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                >
                  {CAMPAIGN_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {t(locale, `mktStatus_${st}` as UiKey)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'mktSentCountLabel')}
                </label>
                <input
                  type="number"
                  min={0}
                  dir="ltr"
                  value={cmpSentCount}
                  onChange={(e) => setCmpSentCount(e.target.value)}
                  className="w-full px-3.5 py-2 text-[13px] tabular-nums bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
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
                  className="w-full px-3.5 py-2 text-[13px] tabular-nums bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCmpModalOpen(false)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={cmpBusy}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
              >
                {cmpBusy
                  ? t(locale, 'savingEllipsis')
                  : editingCampaign
                    ? t(locale, 'save')
                    : t(locale, 'create')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Create / Edit Lead Capture Form */}
      {formModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setFormModalOpen(false)}
        >
          <form
            onSubmit={handleSaveLeadForm}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6 dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {editingForm
                  ? isFa
                    ? 'ویرایش فرم جذب سرنخ'
                    : 'Edit Lead Form'
                  : t(locale, 'mktNewLeadFormBtn')}
              </h3>
              <button
                type="button"
                onClick={() => setFormModalOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                {t(locale, 'mktFormTitleLabel')}
              </label>
              <input
                required
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder={t(locale, 'mktFormTitlePh')}
                className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                {t(locale, 'mktFormDescLabel')}
              </label>
              <textarea
                rows={2}
                value={formDesc}
                onChange={(e) => setFormDesc(e.target.value)}
                className="w-full px-4 py-2.5 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[18px] focus:bg-white focus:outline-none focus:border-[#0071e3] resize-none dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'mktFormDefaultSourceLabel')}
                </label>
                <select
                  value={formSource}
                  onChange={(e) => setFormSource(e.target.value as PartySource)}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                >
                  {LEAD_SOURCES.map((src) => (
                    <option key={src} value={src}>
                      {tPartySource(locale, src)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'mktFormLinkedCampaignLabel')}
                </label>
                <select
                  value={formCampaignId}
                  onChange={(e) => setFormCampaignId(e.target.value)}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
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

            {!editingForm && (
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'mktFormSlugOptionalLabel')}
                </label>
                <input
                  dir="ltr"
                  value={formSlug}
                  onChange={(e) => setFormSlug(e.target.value)}
                  placeholder="demo-request"
                  className="w-full px-4 py-2 text-[13.5px] font-mono bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setFormModalOpen(false)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={formBusy}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
              >
                {formBusy
                  ? t(locale, 'savingEllipsis')
                  : editingForm
                    ? t(locale, 'save')
                    : t(locale, 'create')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Live Lead Form Preview */}
      {previewForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setPreviewForm(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6 dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#f5f5f7] pb-3.5 dark:border-[#2c2c2e]">
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wider text-[#0071e3] dark:text-[#2997ff]">
                  {isFa ? 'پیش‌نمایش فرم عمومی' : 'Live Public Form Preview'}
                </div>
                <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f] mt-0.5 dark:text-[#f5f5f7]">
                  {pickText(previewForm.title, locale)}
                </h3>
                {previewForm.description && (
                  <p className="text-[13px] text-[#6e6e73] mt-1 dark:text-[#a1a1a6]">
                    {previewForm.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewForm(null)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] shrink-0 dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 pointer-events-none select-none opacity-90">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {isFa ? 'نام و نام خانوادگی *' : 'Full Name *'}
                </label>
                <input
                  readOnly
                  placeholder={isFa ? 'مثلاً: سارا محمدی' : 'e.g. Sarah Miller'}
                  className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e] dark:border-[#38383a]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {isFa ? 'نام شرکت / کسب‌وکار' : 'Company'}
                  </label>
                  <input
                    readOnly
                    placeholder={isFa ? 'اختیاری' : 'Optional'}
                    className="w-full px-3.5 py-2 text-[13px] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e] dark:border-[#38383a]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {isFa ? 'شماره تماس' : 'Phone'}
                  </label>
                  <input
                    readOnly
                    placeholder="0912..."
                    className="w-full px-3.5 py-2 text-[13px] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e] dark:border-[#38383a]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {isFa ? 'ایمیل' : 'Email'}
                </label>
                <input
                  readOnly
                  placeholder="name@company.com"
                  className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e] dark:border-[#38383a]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {isFa ? 'توضیحات یا نیاز شما' : 'Message / Notes'}
                </label>
                <textarea
                  readOnly
                  rows={2}
                  placeholder={
                    isFa ? 'چطور می‌توانیم کمکتان کنیم؟' : 'How can we help you?'
                  }
                  className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7] border border-[#d2d2d7] rounded-[16px] resize-none dark:bg-[#2c2c2e] dark:border-[#38383a]"
                />
              </div>
              <div className="w-full py-2.5 text-center text-[13.5px] font-medium text-white bg-[#0071e3] rounded-full">
                {isFa ? 'ارسال درخواست' : 'Submit Request'}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
              <span className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {isFa
                  ? 'ورودی‌های این فرم مستقیم به CRM اضافه می‌شوند.'
                  : 'Submissions automatically create CRM leads.'}
              </span>
              <button
                type="button"
                onClick={() => void copyShareUrl(previewForm.id, previewForm.slug)}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-[12.5px] font-medium text-white bg-[#1d1d1f] hover:bg-[#424245] rounded-full whitespace-nowrap dark:text-[#1d1d1f] dark:bg-[#f5f5f7] dark:hover:bg-white"
              >
                {copiedSlugId === previewForm.id ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>
                  {copiedSlugId === previewForm.id
                    ? t(locale, 'copied')
                    : t(locale, 'mktCopyPublicLink')}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Safe Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        locale={locale}
        busy={deleting}
        title={
          pendingDelete?.kind === 'campaign'
            ? isFa
              ? 'حذف کمپین؟'
              : 'Delete campaign?'
            : isFa
              ? 'حذف فرم جذب سرنخ؟'
              : 'Delete lead form?'
        }
        description={
          pendingDelete
            ? isFa
              ? `آیا از حذف «${pendingDelete.label}» مطمئن هستید؟`
              : `Are you sure you want to permanently remove "${pendingDelete.label}"?`
            : undefined
        }
        onCancel={() => {
          if (!deleting) setPendingDelete(null);
        }}
        onConfirm={async () => {
          if (!pendingDelete) return;
          setDeleting(true);
          try {
            if (pendingDelete.kind === 'campaign') {
              await deleteCampaign(pendingDelete.id);
            } else {
              await deleteLeadForm(pendingDelete.id);
            }
          } finally {
            setDeleting(false);
            setPendingDelete(null);
          }
        }}
      />
    </div>
  );
}
