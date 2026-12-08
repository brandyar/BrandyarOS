import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Link2,
  RefreshCw,
  Shield,
} from 'lucide-react';
import type {
  PlatformOverview,
  PlatformReadinessReport,
} from '../../lib/api';
import { formatDate, pickText } from '../../lib/format';
import { t, translateError } from '../../lib/i18n';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type { PlatformTab } from '../../lib/navigation';
import { PlatformLanguagesTab } from './PlatformLanguagesTab';

interface PlatformAdminViewProps {
  activeTab?: PlatformTab;
  onTabChange?: (tab: PlatformTab) => void;
}

export function PlatformAdminView({ activeTab }: PlatformAdminViewProps = {}) {
  const {
    state,
    user,
    fetchPlatformOverview,
    fetchPlatformReadiness,
    updatePlatformSettings,
    adminUpdateUser,
    adminProvisionOrganization,
    adminIssueResetLink,
  } = useWorkspace();

  const { locale, calendar } = state.config;

  const [localTab] = useState<PlatformTab>('policies');
  const tab = activeTab ?? localTab;
  const [overview, setOverview] = useState<PlatformOverview | null>(null);
  const [readiness, setReadiness] = useState<PlatformReadinessReport | null>(null);
  const [checkingReadiness, setCheckingReadiness] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingPolicy, setSavingPolicy] = useState(false);

  // Provision new client organization form
  const [orgName, setOrgName] = useState('');
  const [wsName, setWsName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [preset, setPreset] = useState<'iran' | 'global'>(
    locale === 'fa' ? 'iran' : 'global',
  );
  const [provisionIncludeDemo, setProvisionIncludeDemo] = useState(false);
  const [provisioning, setProvisioning] = useState(false);
  const [provisionedInvite, setProvisionedInvite] = useState<{
    email: string;
    url: string;
    token: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [userResetLink, setUserResetLink] = useState<{
    email: string;
    fullName: string;
    url: string;
  } | null>(null);
  const [issuingResetUserId, setIssuingResetUserId] = useState<string | null>(null);

  const loadReadiness = useCallback(() => {
    setCheckingReadiness(true);
    fetchPlatformReadiness()
      .then((rep) => setReadiness(rep))
      .catch(() => undefined)
      .finally(() => setCheckingReadiness(false));
  }, [fetchPlatformReadiness]);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetchPlatformOverview()
      .then((data) => setOverview(data))
      .catch((err) =>
        setError(
          err instanceof Error ? err.message : 'Unable to load Platform Admin.',
        ),
      )
      .finally(() => setLoading(false));
    loadReadiness();
  }, [fetchPlatformOverview, loadReadiness]);

  const handlePolicyPatch = async (
    patch: Partial<PlatformOverview['settings']>,
  ) => {
    setSavingPolicy(true);
    setError(null);
    try {
      const updated = await updatePlatformSettings(patch);
      setOverview(updated);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update instance policy.',
      );
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleUserAction = async (
    targetUserId: string,
    patch: { status?: 'active' | 'suspended'; isPlatformAdmin?: boolean },
  ) => {
    setError(null);
    try {
      const updated = await adminUpdateUser(targetUserId, patch);
      setOverview(updated);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update user account.',
      );
    }
  };

  const handleProvisionOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgName.trim() || !wsName.trim() || !ownerEmail.trim()) return;
    setProvisioning(true);
    setError(null);
    try {
      const res = await adminProvisionOrganization({
        organizationName: orgName.trim(),
        workspaceName: wsName.trim(),
        ownerEmail: ownerEmail.trim(),
        preset,
        includeDemoData: provisionIncludeDemo,
      });
      setOverview(res.overview);
      const url = `${window.location.origin}/?invite=${encodeURIComponent(res.inviteToken)}`;
      setProvisionedInvite({
        email: res.ownerEmail,
        token: res.inviteToken,
        url,
      });
      setOrgName('');
      setWsName('');
      setOwnerEmail('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to provision organization.',
      );
    } finally {
      setProvisioning(false);
    }
  };

  const copyLink = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  if (loading && !overview) {
    return (
      <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-8 text-[14px] text-[#6e6e73]">
        {t(locale, 'platformLoading')}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Apple-style Dark Editorial Super Admin Header */}
      <section className="bg-black text-white rounded-[24px] p-7 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="text-[12.5px] font-medium text-[#2997ff] flex items-center gap-1.5">
              <Shield className="h-3.5 w-3.5" />
              <span>{t(locale, 'platformControlBadge')}</span>
            </div>
            <h1 className="font-display text-[26px] sm:text-[32px] font-semibold tracking-tight leading-tight">
              {t(locale, 'platformHeroTitle')}
            </h1>
            <p className="text-[13.5px] text-[#a1a1a6] max-w-2xl">
              {t(locale, 'platformHeroDesc')}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-[#272729]">
          {[
            {
              label: t(locale, 'statOrganizations'),
              value: overview?.stats.organizations ?? 0,
            },
            {
              label: t(locale, 'statWorkspaces'),
              value: overview?.stats.workspaces ?? 0,
            },
            {
              label: t(locale, 'statTotalUsers'),
              value: overview?.stats.users ?? 0,
            },
            {
              label: t(locale, 'statPendingInvites'),
              value: overview?.stats.pendingInvitations ?? 0,
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="bg-[#1d1d1f] rounded-[14px] px-4 py-3.5"
            >
              <div className="text-[12px] text-[#a1a1a6]">{stat.label}</div>
              <div className="font-display text-[26px] font-semibold tabular-nums mt-1">
                {stat.value}
              </div>
            </div>
          ))}
        </div>
      </section>

      {error && (
        <div className="p-3.5 text-[13px] text-rose-700 bg-rose-50 border border-rose-200 rounded-[14px]">
          {translateError(locale, error)}
        </div>
      )}

      <h2 className="font-display text-[20px] font-semibold text-[#1d1d1f] tracking-tight">
        {t(
          locale,
          (
            {
              policies: 'platformTabPolicies',
              organizations: 'platformTabOrganizations',
              users: 'platformTabUsers',
              languages: 'platformTabLanguages',
              audit: 'platformTabAudit',
            } as const
          )[tab],
        )}
      </h2>

      {/* Tab 1: Policies + Live Coolify Production Readiness */}
      {tab === 'policies' && overview && (
        <div className="space-y-6 max-w-3xl">
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] divide-y divide-[#f5f5f7]">
            <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-[15px] font-semibold text-[#1d1d1f]">
                  {t(locale, 'policyDeploymentTitle')}
                </div>
                <div className="text-[12.5px] text-[#6e6e73] mt-0.5">
                  {t(locale, 'policyDeploymentDesc')}
                </div>
              </div>
              <div className="inline-flex p-1 bg-[#f5f5f7] rounded-full self-start">
                {(
                  [
                    ['self_hosted', 'Self-Hosted'],
                    ['cloud', 'Brandyar Cloud'],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    disabled={savingPolicy}
                    onClick={() =>
                      void handlePolicyPatch({ deploymentMode: mode })
                    }
                    className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded-full transition-all ${
                      overview.settings.deploymentMode === mode
                        ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)]'
                        : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-[15px] font-semibold text-[#1d1d1f]">
                  {t(locale, 'policyRegistrationTitle')}
                </div>
                <div className="text-[12.5px] text-[#6e6e73] mt-0.5">
                  {t(locale, 'policyRegistrationDesc')}
                </div>
              </div>
              <div className="inline-flex p-1 bg-[#f5f5f7] rounded-full self-start">
                <button
                  type="button"
                  disabled={savingPolicy}
                  onClick={() =>
                    void handlePolicyPatch({ allowPublicRegistration: true })
                  }
                  className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded-full transition-all ${
                    overview.settings.allowPublicRegistration
                      ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)]'
                      : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                  }`}
                >
                  {t(locale, 'policyOpenSignUp')}
                </button>
                <button
                  type="button"
                  disabled={savingPolicy}
                  onClick={() =>
                    void handlePolicyPatch({ allowPublicRegistration: false })
                  }
                  className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded-full transition-all ${
                    !overview.settings.allowPublicRegistration
                      ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)]'
                      : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                  }`}
                >
                  {t(locale, 'policyInviteOnly')}
                </button>
              </div>
            </div>

            <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-[15px] font-semibold text-[#1d1d1f]">
                  {t(locale, 'policyInviteDeliveryTitle')}
                </div>
                <div className="text-[12.5px] text-[#6e6e73] mt-0.5">
                  {t(locale, 'policyInviteDeliveryDesc')}
                </div>
              </div>
              <div className="inline-flex p-1 bg-[#f5f5f7] rounded-full self-start">
                <button
                  type="button"
                  disabled={savingPolicy}
                  onClick={() =>
                    void handlePolicyPatch({ inviteDeliveryMode: 'link_only' })
                  }
                  className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded-full transition-all ${
                    overview.settings.inviteDeliveryMode === 'link_only'
                      ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)]'
                      : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                  }`}
                >
                  {t(locale, 'policyLinkOnly')}
                </button>
                <button
                  type="button"
                  disabled={savingPolicy}
                  onClick={() =>
                    void handlePolicyPatch({ inviteDeliveryMode: 'smtp_optional' })
                  }
                  className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded-full transition-all ${
                    overview.settings.inviteDeliveryMode === 'smtp_optional'
                      ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)]'
                      : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                  }`}
                >
                  {t(locale, 'policyLinkAndSmtp')}
                </button>
              </div>
            </div>
          </div>

          {/* Coolify & PostgreSQL Live Production Readiness Card */}
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-[17px] font-semibold text-[#1d1d1f]">
                  {t(locale, 'readinessTitle')}
                </h3>
                <p className="text-[12.5px] text-[#6e6e73] mt-0.5">
                  {t(locale, 'readinessDesc')}
                </p>
              </div>
              <button
                type="button"
                disabled={checkingReadiness}
                onClick={loadReadiness}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-[#86868b] disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${checkingReadiness ? 'animate-spin' : ''}`}
                />
                <span>
                  {checkingReadiness
                    ? t(locale, 'readinessChecking')
                    : t(locale, 'readinessRefreshBtn')}
                </span>
              </button>
            </div>

            {readiness && (
              <div className="divide-y divide-[#f5f5f7] border border-[#f5f5f7] rounded-[14px]">
                {[
                  {
                    label: t(locale, 'readinessDbCheck'),
                    ok: readiness.database.connected,
                    warn: false,
                    detail:
                      readiness.database.latencyMs !== null
                        ? `${readiness.database.latencyMs} ${t(locale, 'readinessLatencySuffix')}`
                        : '—',
                  },
                  {
                    label: t(locale, 'readinessPgVectorCheck'),
                    ok: readiness.database.pgVectorInstalled,
                    warn: !readiness.database.pgVectorInstalled,
                    detail: readiness.database.pgVectorVersion
                      ? `v${readiness.database.pgVectorVersion}`
                      : 'optional',
                  },
                  {
                    label: t(locale, 'readinessSessionSecretCheck'),
                    ok:
                      readiness.security.sessionSecretConfigured &&
                      readiness.security.sessionSecretStrong,
                    warn:
                      !readiness.security.sessionSecretConfigured ||
                      !readiness.security.sessionSecretStrong,
                    detail: readiness.security.sessionSecretStrong
                      ? 'HMAC-SHA256'
                      : 'SESSION_SECRET',
                  },
                  {
                    label: t(locale, 'readinessHttpsCheck'),
                    ok: readiness.security.appUrlHttps,
                    warn: !readiness.security.appUrlHttps,
                    detail: readiness.security.appUrlConfigured
                      ? readiness.security.appUrlHttps
                        ? 'HTTPS'
                        : 'HTTP'
                      : 'APP_URL',
                  },
                  {
                    label: t(locale, 'readinessStorageCheck'),
                    ok:
                      readiness.storage.driver === 's3'
                        ? readiness.storage.s3Configured
                        : readiness.storage.localDirWritable,
                    warn: false,
                    detail: readiness.storage.driver.toUpperCase(),
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="px-4 py-3 flex items-center justify-between gap-3 text-[13px]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {item.ok ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                      ) : (
                        <AlertTriangle
                          className={`h-4 w-4 shrink-0 ${item.warn ? 'text-amber-600' : 'text-rose-600'}`}
                        />
                      )}
                      <span className="text-[#1d1d1f] font-medium truncate">
                        {item.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono text-[11.5px] text-[#6e6e73] tabular-nums">
                        {item.detail}
                      </span>
                      <span
                        className={`text-[12px] font-medium ${
                          item.ok
                            ? 'text-emerald-700'
                            : item.warn
                              ? 'text-amber-700'
                              : 'text-rose-700'
                        }`}
                      >
                        {item.ok
                          ? t(locale, 'readinessStatusOk')
                          : item.warn
                            ? t(locale, 'readinessStatusWarn')
                            : t(locale, 'readinessStatusFail')}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="p-4 bg-[#f5f5f7] rounded-[14px] space-y-2">
              <div className="text-[13px] font-semibold text-[#1d1d1f]">
                {t(locale, 'readinessBackupHintTitle')}
              </div>
              <p className="text-[12px] text-[#6e6e73]">
                {t(locale, 'readinessBackupHintDesc')}
              </p>
              <div className="text-[11px] font-medium text-[#6e6e73]">
                {t(locale, 'readinessBackupCmdLabel')}
              </div>
              <pre
                dir="ltr"
                className="p-3 bg-[#1d1d1f] text-[#f5f5f7] rounded-[10px] text-[11.5px] font-mono overflow-x-auto"
              >
                {`pg_dump "$DATABASE_URL" --format=custom --file="brandyar-$(date +%F).dump"\npg_restore --list "brandyar-$(date +%F).dump" | head`}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Organizations & Provisioning */}
      {tab === 'organizations' && overview && (
        <div className="space-y-6">
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 space-y-4">
            <div>
              <h3 className="font-display text-[17px] font-semibold text-[#1d1d1f] flex items-center gap-2">
                <Building2 className="h-4.5 w-4.5 text-[#0071e3]" />
                <span>{t(locale, 'provisionOrgTitle')}</span>
              </h3>
              <p className="text-[13px] text-[#6e6e73] mt-1">
                {t(locale, 'provisionOrgDesc')}
              </p>
            </div>

            <form
              onSubmit={handleProvisionOrg}
              className="grid grid-cols-1 sm:grid-cols-12 gap-3"
            >
              <input
                required
                minLength={2}
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                placeholder={t(locale, 'provisionOrgNamePh')}
                className="sm:col-span-3 px-4 py-2.5 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors"
              />
              <input
                required
                minLength={2}
                value={wsName}
                onChange={(e) => setWsName(e.target.value)}
                placeholder={t(locale, 'provisionWsNamePh')}
                className="sm:col-span-3 px-4 py-2.5 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors"
              />
              <input
                required
                type="email"
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                placeholder="owner@client.com"
                dir="ltr"
                className="sm:col-span-3 px-4 py-2.5 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors"
              />
              <select
                value={preset}
                onChange={(e) => setPreset(e.target.value as 'iran' | 'global')}
                className="sm:col-span-2 px-3 py-2.5 text-[13px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] transition-colors"
              >
                <option value="iran">IR</option>
                <option value="global">Global</option>
              </select>
              <select
                value={provisionIncludeDemo ? 'demo' : 'clean'}
                onChange={(e) => setProvisionIncludeDemo(e.target.value === 'demo')}
                className="sm:col-span-2 px-3 py-2.5 text-[13px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] transition-colors"
              >
                <option value="clean">{t(locale, 'authDataCleanOption')}</option>
                <option value="demo">{t(locale, 'authDataDemoOption')}</option>
              </select>
              <button
                type="submit"
                disabled={provisioning}
                className="sm:col-span-2 px-4 py-2.5 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60 whitespace-nowrap"
              >
                {provisioning ? '...' : t(locale, 'provisionBtn')}
              </button>
            </form>

            {provisionedInvite && (
              <div className="p-4 bg-[#f5f5f7] border border-[#d2d2d7] rounded-[14px] space-y-2.5">
                <div className="text-[13px] font-medium text-[#1d1d1f] flex items-center gap-2">
                  <Link2 className="h-4 w-4 text-[#0071e3]" />
                  <span>
                    {t(locale, 'ownerHandoverPrefix')} ({provisionedInvite.email})
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    readOnly
                    value={provisionedInvite.url}
                    dir="ltr"
                    className="flex-1 px-4 py-2 text-[12px] font-mono bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3]"
                  />
                  <button
                    type="button"
                    onClick={() => void copyLink(provisionedInvite.url)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-[12.5px] font-medium text-white bg-[#1d1d1f] rounded-full whitespace-nowrap"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {copied
                        ? t(locale, 'copied')
                        : t(locale, 'copyOwnerLinkBtn')}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73]">
                    <th className="text-start font-medium px-6 py-3.5">
                      {t(locale, 'colOrganization')}
                    </th>
                    <th className="text-start font-medium px-4 py-3.5">
                      {t(locale, 'colRegion')}
                    </th>
                    <th className="text-end font-medium px-4 py-3.5">
                      {t(locale, 'colWorkspaces')}
                    </th>
                    <th className="text-end font-medium px-4 py-3.5">
                      {t(locale, 'colMembers')}
                    </th>
                    <th className="text-end font-medium px-6 py-3.5">
                      {t(locale, 'created')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f5f5f7]">
                  {overview.organizations.map((org) => (
                    <tr key={org.id} className="hover:bg-[#f5f5f7]/60">
                      <td className="px-6 py-3.5">
                        <div className="font-medium text-[#1d1d1f]">
                          {pickText(org.name, locale)}
                        </div>
                        <div className="text-[11.5px] font-mono text-[#6e6e73]">
                          {org.slug}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-[#424245] font-mono">
                        {org.country}
                      </td>
                      <td className="px-4 py-3.5 text-end tabular-nums text-[#1d1d1f]">
                        {org.workspaceCount}
                      </td>
                      <td className="px-4 py-3.5 text-end tabular-nums text-[#1d1d1f]">
                        {org.memberCount}
                      </td>
                      <td className="px-6 py-3.5 text-end tabular-nums text-[#6e6e73]">
                        {formatDate(org.createdAt, calendar, locale)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Users */}
      {tab === 'users' && overview && (
        <div className="space-y-4">
          {userResetLink && (
            <div className="p-4 bg-white border border-[#d2d2d7] rounded-[18px] space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-[13px] font-medium text-[#1d1d1f]">
                <span>
                  {t(locale, 'resetLinkReadyPrefix')} ({userResetLink.fullName} · {userResetLink.email})
                </span>
                <button
                  type="button"
                  onClick={() => setUserResetLink(null)}
                  className="text-[12px] text-[#6e6e73] hover:text-[#1d1d1f]"
                >
                  {t(locale, 'close')}
                </button>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  readOnly
                  value={userResetLink.url}
                  dir="ltr"
                  className="flex-1 px-4 py-2 text-[12px] font-mono bg-[#f5f5f7] border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3]"
                />
                <button
                  type="button"
                  onClick={() => void copyLink(userResetLink.url)}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-[12.5px] font-medium text-white bg-[#1d1d1f] rounded-full whitespace-nowrap"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? t(locale, 'copied') : t(locale, 'copyFullLink')}</span>
                </button>
              </div>
            </div>
          )}

          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73]">
                  <th className="text-start font-medium px-6 py-3.5">
                    {t(locale, 'colUser')}
                  </th>
                  <th className="text-start font-medium px-4 py-3.5">
                    {t(locale, 'colPlatformRole')}
                  </th>
                  <th className="text-end font-medium px-4 py-3.5">
                    {t(locale, 'colWorkspaces')}
                  </th>
                  <th className="text-start font-medium px-4 py-3.5">
                    {t(locale, 'status')}
                  </th>
                  <th className="text-end font-medium px-6 py-3.5">
                    {t(locale, 'actions')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f5f5f7]">
                {overview.users.map((u) => {
                  const isSelf = u.id === user?.id;
                  return (
                    <tr key={u.id} className="hover:bg-[#f5f5f7]/60">
                      <td className="px-6 py-3.5">
                        <div className="font-medium text-[#1d1d1f]">
                          {u.fullName}
                          {isSelf && (
                            <span className="text-[11.5px] text-[#0066cc] ms-2">
                              ({t(locale, 'youLabel')})
                            </span>
                          )}
                        </div>
                        <div className="text-[12px] font-mono text-[#6e6e73]">
                          {u.email}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={
                            u.isPlatformAdmin
                              ? 'text-[#0066cc] font-medium'
                              : 'text-[#6e6e73]'
                          }
                        >
                          {u.isPlatformAdmin
                            ? t(locale, 'superAdminBadge')
                            : t(locale, 'standardUserLabel')}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-end tabular-nums text-[#1d1d1f]">
                        {u.workspaceCount}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={
                            u.status === 'active'
                              ? 'text-emerald-700 font-medium'
                              : 'text-rose-700 font-medium'
                          }
                        >
                          {u.status === 'active'
                            ? t(locale, 'active')
                            : t(locale, 'suspended')}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-end whitespace-nowrap">
                        <div className="inline-flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              void handleUserAction(u.id, {
                                isPlatformAdmin: !u.isPlatformAdmin,
                              })
                            }
                            className="text-[12px] font-medium text-[#0066cc] hover:underline"
                          >
                            {u.isPlatformAdmin
                              ? t(locale, 'revokeAdminBtn')
                              : t(locale, 'makeSuperAdminBtn')}
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              disabled={issuingResetUserId === u.id}
                              onClick={async () => {
                                setIssuingResetUserId(u.id);
                                setError(null);
                                try {
                                  const res = await adminIssueResetLink(u.id);
                                  setUserResetLink({
                                    email: res.email,
                                    fullName: res.fullName,
                                    url: `${window.location.origin}/?reset=${encodeURIComponent(res.resetToken)}`,
                                  });
                                } catch (err) {
                                  setError(
                                    err instanceof Error
                                      ? err.message
                                      : 'Failed to issue password reset link.',
                                  );
                                } finally {
                                  setIssuingResetUserId(null);
                                }
                              }}
                              className="text-[12px] font-medium text-[#424245] hover:text-[#0066cc] hover:underline disabled:opacity-50"
                            >
                              {t(locale, 'resetLinkBtn')}
                            </button>
                          )}
                          {!isSelf && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleUserAction(u.id, {
                                  status:
                                    u.status === 'active'
                                      ? 'suspended'
                                      : 'active',
                                })
                              }
                              className="text-[12px] font-medium text-rose-700 hover:underline"
                            >
                              {u.status === 'active'
                                ? t(locale, 'suspendAccountBtn')
                                : t(locale, 'reactivateAccountBtn')}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </div>
        </div>
      )}

      {/* Tab 4: Languages & Translation Studio */}
      {tab === 'languages' && <PlatformLanguagesTab />}

      {/* Tab 5: Global Audit */}
      {tab === 'audit' && overview && (
        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] divide-y divide-[#f5f5f7]">
          {overview.auditLogs.length === 0 ? (
            <div className="p-6 text-[13px] text-[#6e6e73]">
              {t(locale, 'noPlatformAudit')}
            </div>
          ) : (
            overview.auditLogs.map((log) => (
              <div
                key={log.id}
                className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <div className="text-[13px] flex flex-wrap items-center gap-2">
                    <span className="font-mono font-medium text-[#0066cc]">
                      {log.action}
                    </span>
                    {log.actorType === 'MCP_AGENT' && (
                      <>
                        <span aria-hidden="true" className="text-[#86868b]">
                          ·
                        </span>
                        <span className="font-mono text-[11.5px] font-semibold text-amber-700">
                          {t(locale, 'auditActorMcpAgent')}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true" className="text-[#86868b]">
                      ·
                    </span>
                    <span className="text-[#1d1d1f] font-medium">
                      {log.actorName}
                    </span>
                    <span className="text-[12px] font-mono text-[#6e6e73]">
                      ({log.actorEmail})
                    </span>
                  </div>
                  <div className="text-[12px] font-mono text-[#6e6e73]">
                    {log.entityType} / {log.entityId}
                    {log.workspaceId ? ` · ws:${log.workspaceId}` : ''}
                  </div>
                </div>
                <div className="text-[12px] text-[#6e6e73] tabular-nums whitespace-nowrap shrink-0">
                  {formatDate(log.createdAt, calendar, locale, true)}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
