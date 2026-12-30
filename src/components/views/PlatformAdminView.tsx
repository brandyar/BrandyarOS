import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Crown,
  Download,
  Edit3,
  ExternalLink,
  Laptop,
  Link2,
  Plus,
  RefreshCw,
  Save,
  Shield,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  apiSeedOrganizationShowcase,
  type PlatformOverview,
  type PlatformReadinessReport,
  type RegisteredVia,
  type ShowcaseLocale,
  type SubscriptionPlan,
  type SubscriptionStatus,
} from '../../lib/api';
import { formatDate, pickText } from '../../lib/format';
import { resolveShareableAppOrigin } from '../../lib/desktopBridge';
import { t, translateError } from '../../lib/i18n';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type { PlatformTab } from '../../lib/navigation';
import { PlatformLanguagesTab } from './PlatformLanguagesTab';
import { PlatformPlansGatewaysPanel } from './PlatformPlansGatewaysPanel';
import { PlatformEmailTab } from './PlatformEmailTab';
import { AuditLogPanel } from '../AuditLogPanel';
import { CollapsibleFilterBar } from '../ui/CollapsibleFilterBar';
import { ResponsiveDataView } from '../ui/ResponsiveDataView';

interface PlatformAdminViewProps {
  activeTab?: PlatformTab;
  onTabChange?: (tab: PlatformTab) => void;
}

type PlatformUserRow = PlatformOverview['users'][number];
type PlatformOrgRow = PlatformOverview['organizations'][number];

function toDateInputValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function addDaysIsoDate(days: number): string {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export function PlatformAdminView({ activeTab }: PlatformAdminViewProps = {}) {
  const {
    state,
    user,
    authToken,
    fetchPlatformOverview,
    fetchPlatformReadiness,
    updatePlatformSettings,
    adminUpdateUser,
    adminCreateUser,
    adminUpdateOrganizationSubscription,
    adminProvisionOrganization,
    adminIssueResetLink,
  } = useWorkspace();

  const { locale, calendar } = state.config;
  const isFa = locale === 'fa';

  const [localTab] = useState<PlatformTab>('policies');
  const tab = activeTab ?? localTab;
  const [overview, setOverview] = useState<PlatformOverview | null>(null);
  const [readiness, setReadiness] = useState<PlatformReadinessReport | null>(null);
  const [checkingReadiness, setCheckingReadiness] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [savingPolicy, setSavingPolicy] = useState(false);

  // Desktop installer download links form state (Platform -> Policies)
  const [dlVersion, setDlVersion] = useState('');
  const [dlReleasesUrl, setDlReleasesUrl] = useState('');
  const [dlWindowsUrl, setDlWindowsUrl] = useState('');
  const [dlMacArmUrl, setDlMacArmUrl] = useState('');
  const [dlMacIntelUrl, setDlMacIntelUrl] = useState('');
  const [dlLinuxUrl, setDlLinuxUrl] = useState('');
  const [savingDownloads, setSavingDownloads] = useState(false);

  // Filters for Users & Subscriptions
  const [subSection, setSubSection] = useState<'plans' | 'gateways' | 'subscribers'>('plans');
  const [userSearch, setUserSearch] = useState('');
  const [planFilter, setPlanFilter] = useState<'all' | SubscriptionPlan>('all');
  const [originFilter, setOriginFilter] = useState<'all' | RegisteredVia>('all');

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

  // Edit User & Subscription Modal state
  const [editingUser, setEditingUser] = useState<PlatformUserRow | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editStatus, setEditStatus] = useState<'active' | 'suspended'>('active');
  const [editIsAdmin, setEditIsAdmin] = useState(false);
  const [editPlan, setEditPlan] = useState<SubscriptionPlan>('free');
  const [editSubStatus, setEditSubStatus] = useState<SubscriptionStatus>('active');
  const [editExpiresDate, setEditExpiresDate] = useState('');
  const [editDesktopOnline, setEditDesktopOnline] = useState(false);
  const [editMaxSeats, setEditMaxSeats] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingUserEdit, setSavingUserEdit] = useState(false);

  // Create User Modal state
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [newFullName, setNewFullName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newOrgName, setNewOrgName] = useState('');
  const [newWsName, setNewWsName] = useState('');
  const [newPreset, setNewPreset] = useState<'iran' | 'global'>(
    locale === 'fa' ? 'iran' : 'global',
  );
  const [newPlan, setNewPlan] = useState<SubscriptionPlan>('free');
  const [newSubStatus, setNewSubStatus] = useState<SubscriptionStatus>('active');
  const [newExpiresDate, setNewExpiresDate] = useState('');
  const [newDesktopOnline, setNewDesktopOnline] = useState(false);
  const [newIsAdmin, setNewIsAdmin] = useState(false);
  const [newNotes, setNewNotes] = useState('');
  const [creatingUser, setCreatingUser] = useState(false);

  // Edit Organization Subscription Modal state
  const [editingOrg, setEditingOrg] = useState<PlatformOrgRow | null>(null);
  const [orgEditStatus, setOrgEditStatus] = useState<'active' | 'suspended'>('active');
  const [orgEditPlan, setOrgEditPlan] = useState<SubscriptionPlan>('free');
  const [orgEditSubStatus, setOrgEditSubStatus] = useState<SubscriptionStatus>('active');
  const [orgEditExpiresDate, setOrgEditExpiresDate] = useState('');
  const [orgEditMaxSeats, setOrgEditMaxSeats] = useState('3');
  const [orgApplyToMembers, setOrgApplyToMembers] = useState(true);
  const [savingOrgEdit, setSavingOrgEdit] = useState(false);

  // Showcase Demo Data Modal state
  const [showcaseOrg, setShowcaseOrg] = useState<PlatformOrgRow | null>(null);
  const [showcaseLocale, setShowcaseLocale] = useState<ShowcaseLocale>(
    locale === 'fa' ? 'fa' : locale === 'it' ? 'it' : 'en',
  );
  const [seedingShowcase, setSeedingShowcase] = useState(false);

  const loadReadiness = useCallback(() => {
    setCheckingReadiness(true);
    fetchPlatformReadiness()
      .then((rep) => setReadiness(rep))
      .catch(() => undefined)
      .finally(() => setCheckingReadiness(false));
  }, [fetchPlatformReadiness]);

  const syncDesktopDownloadForm = useCallback((data: PlatformOverview) => {
    const dl = data.settings.desktopDownloads;
    setDlVersion(dl?.version ?? '');
    setDlReleasesUrl(dl?.releasesUrl ?? '');
    setDlWindowsUrl(dl?.windowsUrl ?? '');
    setDlMacArmUrl(dl?.macArmUrl ?? '');
    setDlMacIntelUrl(dl?.macIntelUrl ?? '');
    setDlLinuxUrl(dl?.linuxUrl ?? '');
  }, []);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetchPlatformOverview()
      .then((data) => {
        setOverview(data);
        syncDesktopDownloadForm(data);
      })
      .catch((err) =>
        setError(
          err instanceof Error ? err.message : 'Unable to load Platform Admin.',
        ),
      )
      .finally(() => setLoading(false));
    loadReadiness();
  }, [fetchPlatformOverview, loadReadiness, syncDesktopDownloadForm]);

  const openEditUserModal = (u: PlatformUserRow) => {
    setEditingUser(u);
    setEditFullName(u.fullName);
    setEditStatus(u.status);
    setEditIsAdmin(u.isPlatformAdmin);
    setEditPlan(u.subscriptionPlan);
    setEditSubStatus(u.subscriptionStatus);
    setEditExpiresDate(toDateInputValue(u.subscriptionExpiresAt));
    setEditDesktopOnline(u.desktopOnlineAccess || u.canUseDesktopOnline);
    setEditMaxSeats(u.maxSeatsOverride ? String(u.maxSeatsOverride) : '');
    setEditNotes(u.subscriptionNotes ?? '');
    setError(null);
    setSuccessMsg(null);
  };

  const openEditOrgModal = (org: PlatformOrgRow) => {
    setEditingOrg(org);
    setOrgEditStatus(org.status);
    setOrgEditPlan(org.subscriptionPlan);
    setOrgEditSubStatus(org.subscriptionStatus);
    setOrgEditExpiresDate(toDateInputValue(org.subscriptionExpiresAt));
    setOrgEditMaxSeats(String(org.maxSeats || 3));
    setOrgApplyToMembers(true);
    setError(null);
    setSuccessMsg(null);
  };

  const openShowcaseModal = (org: PlatformOrgRow) => {
    setShowcaseOrg(org);
    setShowcaseLocale(
      org.country === 'IR' ? 'fa' : org.country === 'IT' ? 'it' : 'en',
    );
    setError(null);
    setSuccessMsg(null);
  };

  const handleSeedShowcase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showcaseOrg || !authToken) return;
    setSeedingShowcase(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const { summary, overview: updatedOverview } = await apiSeedOrganizationShowcase(
        authToken,
        showcaseOrg.id,
        showcaseLocale,
      );
      setOverview(updatedOverview);
      setShowcaseOrg(null);
      const totalInvoices = summary.counts.invoices ?? 0;
      const totalProducts = summary.counts.products ?? 0;
      const totalDeals = summary.counts.deals ?? 0;
      const localeLabel =
        showcaseLocale === 'fa'
          ? isFa
            ? 'فارسی'
            : 'Persian'
          : showcaseLocale === 'it'
            ? isFa
              ? 'ایتالیایی'
              : 'Italian'
            : isFa
              ? 'انگلیسی'
              : 'English';
      setSuccessMsg(
        isFa
          ? `دیتای دمو (${localeLabel}) برای «${summary.brandName}» بارگذاری شد: ${totalProducts} محصول، ${totalDeals} معامله، ${totalInvoices} فاکتور · فروشگاه: /s/${summary.storeSlug}`
          : `Showcase demo (${localeLabel}) loaded for "${summary.brandName}": ${totalProducts} products, ${totalDeals} deals, ${totalInvoices} invoices · Storefront: /s/${summary.storeSlug}`,
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load showcase demo data.',
      );
    } finally {
      setSeedingShowcase(false);
    }
  };

  const handleSaveUserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setSavingUserEdit(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const parsedSeats = editMaxSeats.trim()
        ? Number.parseInt(editMaxSeats.trim(), 10)
        : null;
      const updated = await adminUpdateUser(editingUser.id, {
        fullName: editFullName.trim(),
        status: editStatus,
        isPlatformAdmin: editIsAdmin,
        subscriptionPlan: editPlan,
        subscriptionStatus: editSubStatus,
        subscriptionExpiresAt: editExpiresDate
          ? new Date(`${editExpiresDate}T23:59:59.000Z`).toISOString()
          : null,
        desktopOnlineAccess: editDesktopOnline,
        maxSeatsOverride:
          parsedSeats && Number.isFinite(parsedSeats) && parsedSeats > 0
            ? parsedSeats
            : null,
        subscriptionNotes: editNotes.trim() || null,
      });
      setOverview(updated);
      setEditingUser(null);
      setSuccessMsg(
        isFa
          ? 'تنظیمات کاربر و اشتراک با موفقیت ذخیره شد.'
          : 'User account and subscription updated.',
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update user account.',
      );
    } finally {
      setSavingUserEdit(false);
    }
  };

  const handleCreateUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingUser(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const updated = await adminCreateUser({
        fullName: newFullName.trim(),
        email: newEmail.trim(),
        password: newPassword,
        organizationName: newOrgName.trim() || undefined,
        workspaceName: newWsName.trim() || undefined,
        preset: newPreset,
        includeDemoData: false,
        isPlatformAdmin: newIsAdmin,
        subscriptionPlan: newPlan,
        subscriptionStatus: newSubStatus,
        subscriptionExpiresAt: newExpiresDate
          ? new Date(`${newExpiresDate}T23:59:59.000Z`).toISOString()
          : null,
        desktopOnlineAccess: newDesktopOnline,
        subscriptionNotes: newNotes.trim() || null,
      });
      setOverview(updated);
      setShowCreateUser(false);
      setNewFullName('');
      setNewEmail('');
      setNewPassword('');
      setNewOrgName('');
      setNewWsName('');
      setNewPlan('free');
      setNewSubStatus('active');
      setNewExpiresDate('');
      setNewDesktopOnline(false);
      setNewIsAdmin(false);
      setNewNotes('');
      setSuccessMsg(
        isFa ? 'کاربر جدید با موفقیت ساخته شد.' : 'User account created successfully.',
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to create user account.',
      );
    } finally {
      setCreatingUser(false);
    }
  };

  const handleSaveOrgEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOrg) return;
    setSavingOrgEdit(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const seats = Math.max(1, Number.parseInt(orgEditMaxSeats, 10) || 3);
      const updated = await adminUpdateOrganizationSubscription(editingOrg.id, {
        status: orgEditStatus,
        subscriptionPlan: orgEditPlan,
        subscriptionStatus: orgEditSubStatus,
        subscriptionExpiresAt: orgEditExpiresDate
          ? new Date(`${orgEditExpiresDate}T23:59:59.000Z`).toISOString()
          : null,
        maxSeats: seats,
        applyToMembers: orgApplyToMembers,
      });
      setOverview(updated);
      setEditingOrg(null);
      setSuccessMsg(
        isFa
          ? 'اشتراک سازمان با موفقیت به‌روزرسانی شد.'
          : 'Organization subscription updated.',
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to update organization subscription.',
      );
    } finally {
      setSavingOrgEdit(false);
    }
  };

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

  const handleSaveDesktopDownloads = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingDownloads(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const updated = await updatePlatformSettings({
        desktopDownloads: {
          version: dlVersion.trim(),
          releasesUrl: dlReleasesUrl.trim(),
          windowsUrl: dlWindowsUrl.trim(),
          macArmUrl: dlMacArmUrl.trim(),
          macIntelUrl: dlMacIntelUrl.trim(),
          linuxUrl: dlLinuxUrl.trim(),
        },
      });
      setOverview(updated);
      syncDesktopDownloadForm(updated);
      setSuccessMsg(
        isFa
          ? 'لینک‌های دانلود نسخه دسکتاپ با موفقیت ذخیره و فعال شدند.'
          : 'Desktop installer download links saved and published.',
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isFa
            ? 'ذخیره لینک‌های دانلود با خطا مواجه شد. آدرس‌ها باید با https:// یا http:// شروع شوند.'
            : 'Failed to save desktop download links. URLs must start with https:// or http://.',
      );
    } finally {
      setSavingDownloads(false);
    }
  };

  const handleResetDesktopDownloads = async () => {
    setSavingDownloads(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const updated = await updatePlatformSettings({
        desktopDownloads: {
          version: '',
          releasesUrl: '',
          windowsUrl: '',
          macArmUrl: '',
          macIntelUrl: '',
          linuxUrl: '',
        },
      });
      setOverview(updated);
      syncDesktopDownloadForm(updated);
      setSuccessMsg(
        isFa
          ? 'لینک‌های دانلود به حالت پیش‌فرض بازنشانی شدند.'
          : 'Desktop download links reset to defaults.',
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to reset desktop download links.',
      );
    } finally {
      setSavingDownloads(false);
    }
  };

  const handleUserAction = async (
    targetUserId: string,
    patch: Parameters<typeof adminUpdateUser>[1],
  ) => {
    setError(null);
    setSuccessMsg(null);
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
      const { origin } = await resolveShareableAppOrigin();
      const url = `${origin}/?invite=${encodeURIComponent(res.inviteToken)}`;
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

  const filteredUsers = useMemo(() => {
    if (!overview) return [];
    const q = userSearch.trim().toLowerCase();
    return overview.users.filter((u) => {
      if (planFilter !== 'all' && u.effectivePlan !== planFilter) return false;
      if (originFilter !== 'all' && u.registeredVia !== originFilter) return false;
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.subscriptionNotes ?? '').toLowerCase().includes(q)
      );
    });
  }, [overview, userSearch, planFilter, originFilter]);

  const planBadge = (plan: SubscriptionPlan) => {
    if (plan === 'enterprise') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11.5px] font-semibold rounded-full bg-purple-50 text-purple-700 border border-purple-200 dark:bg-purple-500/15 dark:text-purple-400 dark:border-purple-500/30">
          <Crown className="w-3 h-3" />
          {isFa ? 'سازمانی' : 'Enterprise'}
        </span>
      );
    }
    if (plan === 'pro') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11.5px] font-semibold rounded-full bg-[#0071e3]/10 text-[#0071e3] border border-[#0071e3]/25 dark:text-[#2997ff]">
          <Crown className="w-3 h-3" />
          {isFa ? 'پرو (Pro)' : 'Pro'}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 text-[11.5px] font-medium rounded-full bg-[#f5f5f7] text-[#6e6e73] border border-[#d2d2d7]/70 dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:border-[#38383a]/70">
        {isFa ? 'رایگان' : 'Free'}
      </span>
    );
  };

  const originBadge = (via: RegisteredVia) => {
    if (via === 'desktop_offline') {
      return (
        <span className="inline-flex items-center gap-1 text-[11.5px] text-[#424245] dark:text-[#d1d1d6]">
          <Laptop className="w-3 h-3 text-[#6e6e73] dark:text-[#a1a1a6]" />
          {isFa ? 'دسکتاپ آفلاین' : 'Desktop Offline'}
        </span>
      );
    }
    if (via === 'desktop_online') {
      return (
        <span className="inline-flex items-center gap-1 text-[11.5px] text-[#0071e3] dark:text-[#2997ff]">
          <Cloud className="w-3 h-3" />
          {isFa ? 'دسکتاپ آنلاین' : 'Desktop Online'}
        </span>
      );
    }
    if (via === 'admin') {
      return (
        <span className="inline-flex items-center gap-1 text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
          <Shield className="w-3 h-3" />
          {isFa ? 'پنل مدیریت' : 'Admin'}
        </span>
      );
    }
    return (
      <span className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
        {isFa ? 'وب' : 'Web'}
      </span>
    );
  };

  const subStatusLabel = (status: SubscriptionStatus) => {
    if (status === 'trial') return isFa ? 'آزمایشی' : 'Trial';
    if (status === 'expired') return isFa ? 'منقضی' : 'Expired';
    if (status === 'cancelled') return isFa ? 'لغوشده' : 'Cancelled';
    return isFa ? 'فعال' : 'Active';
  };

  if (loading && !overview) {
    return (
      <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-8 text-[14px] text-[#6e6e73] dark:bg-[#1c1c1e] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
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
            <p className="text-[13.5px] text-[#a1a1a6] max-w-2xl dark:text-[#8e8e93]">
              {t(locale, 'platformHeroDesc')}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 pt-2 border-t border-[#272729]">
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
              label: t(locale, 'statProUsers'),
              value: overview?.stats.proUsers ?? 0,
            },
            {
              label: t(locale, 'statDesktopUsers'),
              value: overview?.stats.desktopUsers ?? 0,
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
              <div className="text-[11.5px] text-[#a1a1a6] truncate dark:text-[#8e8e93]">{stat.label}</div>
              <div className="font-display text-[24px] font-semibold tabular-nums mt-1">
                {stat.value}
              </div>
            </div>
          ))}
        </div>
      </section>

      {error && (
        <div className="p-3.5 text-[13px] text-rose-700 bg-rose-50 border border-rose-200 rounded-[14px] dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30">
          {translateError(locale, error)}
        </div>
      )}

      {successMsg && (
        <div className="p-3.5 text-[13px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-[14px] flex items-center justify-between gap-2 dark:text-emerald-300 dark:bg-emerald-500/15 dark:border-emerald-500/30">
          <span>{successMsg}</span>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="text-emerald-700 hover:text-emerald-900 dark:text-emerald-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <h2 className="font-display text-[20px] font-semibold text-[#1d1d1f] tracking-tight dark:text-[#f5f5f7]">
        {t(
          locale,
          (
            {
              policies: 'platformTabPolicies',
              subscriptions: 'platformTabSubscriptions',
              email: 'platformTabEmail',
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
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] divide-y divide-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a]/60 dark:divide-[#2c2c2e]">
            <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'policyDeploymentTitle')}
                </div>
                <div className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                  {t(locale, 'policyDeploymentDesc')}
                </div>
              </div>
              <div className="inline-flex p-1 bg-[#f5f5f7] rounded-full self-start dark:bg-[#2c2c2e]">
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
                        ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                        : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'policyRegistrationTitle')}
                </div>
                <div className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                  {t(locale, 'policyRegistrationDesc')}
                </div>
              </div>
              <div className="inline-flex p-1 bg-[#f5f5f7] rounded-full self-start dark:bg-[#2c2c2e]">
                <button
                  type="button"
                  disabled={savingPolicy}
                  onClick={() =>
                    void handlePolicyPatch({ allowPublicRegistration: true })
                  }
                  className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded-full transition-all ${
                    overview.settings.allowPublicRegistration
                      ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                      : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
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
                      ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                      : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                  }`}
                >
                  {t(locale, 'policyInviteOnly')}
                </button>
              </div>
            </div>

            <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'policyInviteDeliveryTitle')}
                </div>
                <div className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                  {t(locale, 'policyInviteDeliveryDesc')}
                </div>
              </div>
              <div className="inline-flex p-1 bg-[#f5f5f7] rounded-full self-start dark:bg-[#2c2c2e]">
                <button
                  type="button"
                  disabled={savingPolicy}
                  onClick={() =>
                    void handlePolicyPatch({ inviteDeliveryMode: 'link_only' })
                  }
                  className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded-full transition-all ${
                    overview.settings.inviteDeliveryMode === 'link_only'
                      ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                      : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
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
                      ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                      : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                  }`}
                >
                  {t(locale, 'policyLinkAndSmtp')}
                </button>
              </div>
            </div>
          </div>

          {/* Desktop Installer Download Links Configuration Card */}
          <form
            onSubmit={handleSaveDesktopDownloads}
            className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 space-y-5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#f5f5f7] border border-[#d2d2d7]/70 flex items-center justify-center shrink-0 dark:bg-[#2c2c2e] dark:border-[#38383a]/70">
                  <Download className="w-5 h-5 text-[#1d1d1f] dark:text-[#f5f5f7]" />
                </div>
                <div>
                  <h3 className="font-display text-[17px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {isFa
                      ? 'لینک دانلود فایل‌های نصبی نسخه دسکتاپ'
                      : 'Desktop Installer Download Links'}
                  </h3>
                  <p className="text-[12.5px] text-[#6e6e73] mt-0.5 leading-relaxed dark:text-[#a1a1a6]">
                    {isFa
                      ? 'لینک‌های زیر در صفحه دانلود نسخه دسکتاپ (برای کاربران رایگان و تنظیمات) نمایش داده می‌شوند. می‌توانید لینک مستقیم فایل‌ها روی سرور خودتان، S3 یا ریلیز گیت‌هاب را وارد کنید.'
                      : 'Configured URLs appear across the Free Desktop download gate and Settings. Paste direct installer URLs (self-hosted, S3, CDN, or GitHub Releases).'}
                  </p>
                </div>
              </div>
              {overview.settings.resolvedDesktopDownloads?.releasesUrl && (
                <a
                  href={overview.settings.resolvedDesktopDownloads.releasesUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium text-[#0071e3] bg-[#0071e3]/10 rounded-full hover:bg-[#0071e3]/15 shrink-0 dark:text-[#2997ff]"
                >
                  <span>{isFa ? 'مشاهده صفحه انتشارها' : 'Open Releases Page'}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-[12px] font-medium text-[#424245] mb-1.5 dark:text-[#d1d1d6]">
                  {isFa ? 'نسخه نمایشی دسکتاپ' : 'Desktop Version'}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={dlVersion}
                  onChange={(e) => setDlVersion(e.target.value)}
                  placeholder={
                    overview.settings.resolvedDesktopDownloads?.version || '1.0.0'
                  }
                  className="w-full px-3.5 py-2 text-[13px] font-mono bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[12px] font-medium text-[#424245] mb-1.5 dark:text-[#d1d1d6]">
                  {isFa
                    ? 'لینک صفحه انتشارها / دانلود کلی (GitHub Releases یا صفحه دانلود)'
                    : 'Releases / Download Page URL'}
                </label>
                <input
                  type="url"
                  dir="ltr"
                  value={dlReleasesUrl}
                  onChange={(e) => setDlReleasesUrl(e.target.value)}
                  placeholder="https://github.com/your-org/your-repo/releases/latest"
                  className="w-full px-3.5 py-2 text-[13px] font-mono bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[
                {
                  id: 'windowsUrl',
                  label: isFa ? 'فایل نصبی ویندوز (Windows .exe / .msi)' : 'Windows Installer (.exe / .msi)',
                  value: dlWindowsUrl,
                  onChange: setDlWindowsUrl,
                  resolved: overview.settings.resolvedDesktopDownloads?.windowsUrl,
                  placeholder: 'https://.../Brandyar_1.0.0_x64-setup.exe',
                },
                {
                  id: 'macArmUrl',
                  label: isFa ? 'فایل نصبی مک اپل سیلیکون (macOS M1–M4 .dmg)' : 'macOS Apple Silicon (.dmg)',
                  value: dlMacArmUrl,
                  onChange: setDlMacArmUrl,
                  resolved: overview.settings.resolvedDesktopDownloads?.macArmUrl,
                  placeholder: 'https://.../Brandyar_1.0.0_aarch64.dmg',
                },
                {
                  id: 'macIntelUrl',
                  label: isFa ? 'فایل نصبی مک اینتل (macOS Intel .dmg)' : 'macOS Intel (.dmg)',
                  value: dlMacIntelUrl,
                  onChange: setDlMacIntelUrl,
                  resolved: overview.settings.resolvedDesktopDownloads?.macIntelUrl,
                  placeholder: 'https://.../Brandyar_1.0.0_x64.dmg',
                },
                {
                  id: 'linuxUrl',
                  label: isFa ? 'فایل نصبی لینوکس (Linux .AppImage / .deb)' : 'Linux Installer (.AppImage / .deb)',
                  value: dlLinuxUrl,
                  onChange: setDlLinuxUrl,
                  resolved: overview.settings.resolvedDesktopDownloads?.linuxUrl,
                  placeholder: 'https://.../Brandyar_1.0.0_amd64.AppImage',
                },
              ].map((field) => (
                <div key={field.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[12px] font-medium text-[#424245] dark:text-[#d1d1d6]">
                      {field.label}
                    </label>
                    {field.resolved && (
                      <a
                        href={field.resolved}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={field.resolved}
                        className="inline-flex items-center gap-1 text-[11px] text-[#0071e3] hover:underline shrink-0 dark:text-[#2997ff]"
                      >
                        <span>{isFa ? 'تست لینک' : 'Test'}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  <input
                    type="url"
                    dir="ltr"
                    value={field.value}
                    onChange={(e) => field.onChange(e.target.value)}
                    placeholder={field.placeholder}
                    className="w-full px-3.5 py-2 text-[12.5px] font-mono bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                  {!field.value && field.resolved && (
                    <div
                      dir="ltr"
                      className="text-[11px] font-mono text-[#86868b] truncate px-1 dark:text-[#8e8e93]"
                    >
                      {isFa ? 'لینک فعال فعلی: ' : 'Active fallback: '}
                      {field.resolved}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
              <p className="text-[11.5px] text-[#6e6e73] max-w-md dark:text-[#a1a1a6]">
                {isFa
                  ? 'نکته: اگر فقط لینک صفحه انتشارهای گیت‌هاب را وارد کنید و لینک هر سیستم‌عامل را خالی بگذارید، لینک فایل‌های ویندوز، مک و لینوکس به‌صورت خودکار از همان آدرس ساخته می‌شوند.'
                  : 'Tip: If you only set a GitHub Releases URL and leave OS fields blank, direct installer URLs are automatically derived from it.'}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={savingDownloads}
                  onClick={() => void handleResetDesktopDownloads()}
                  className="px-3.5 py-2 text-[12.5px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] bg-[#f5f5f7] rounded-full transition-colors disabled:opacity-50 dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7] dark:bg-[#2c2c2e]"
                >
                  {isFa ? 'بازنشانی پیش‌فرض' : 'Reset Defaults'}
                </button>
                <button
                  type="submit"
                  disabled={savingDownloads}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-[12.5px] font-medium bg-[#0071e3] hover:bg-[#0077ed] text-white rounded-full transition-colors disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>
                    {savingDownloads
                      ? isFa
                        ? 'در حال ذخیره...'
                        : 'Saving...'
                      : isFa
                        ? 'ذخیره لینک‌های دانلود'
                        : 'Save Download Links'}
                  </span>
                </button>
              </div>
            </div>
          </form>

          {/* Coolify & PostgreSQL Live Production Readiness Card */}
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 space-y-5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-[17px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'readinessTitle')}
                </h3>
                <p className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                  {t(locale, 'readinessDesc')}
                </p>
              </div>
              <button
                type="button"
                disabled={checkingReadiness}
                onClick={loadReadiness}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-[#86868b] disabled:opacity-60 dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a] dark:hover:border-[#636366]"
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
              <div className="divide-y divide-[#f5f5f7] border border-[#f5f5f7] rounded-[14px] dark:divide-[#2c2c2e] dark:border-[#2c2c2e]">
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
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 dark:text-emerald-400" />
                      ) : (
                        <AlertTriangle
                          className={`h-4 w-4 shrink-0 ${item.warn ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400'}`}
                        />
                      )}
                      <span className="text-[#1d1d1f] font-medium truncate dark:text-[#f5f5f7]">
                        {item.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono text-[11.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                        {item.detail}
                      </span>
                      <span
                        className={`text-[12px] font-medium ${
                          item.ok
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : item.warn
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-rose-700 dark:text-rose-400'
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

            <div className="p-4 bg-[#f5f5f7] rounded-[14px] space-y-2 dark:bg-[#2c2c2e]">
              <div className="text-[13px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'readinessBackupHintTitle')}
              </div>
              <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {t(locale, 'readinessBackupHintDesc')}
              </p>
              <div className="text-[11px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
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

      {/* Tab 2: Subscriptions, Plans & Payment Gateways Management */}
      {tab === 'subscriptions' && overview && (
        <div className="space-y-6">
          {/* Sub-section Switcher: Plans & Pricing / Payment Gateways / Subscribers */}
          <div className="inline-flex max-w-full overflow-x-auto no-scrollbar p-1 bg-white border border-[#d2d2d7]/70 rounded-full gap-1 dark:bg-[#1c1c1e] dark:border-[#38383a]/70">
            {(
              [
                ['plans', isFa ? 'پلن‌ها و قیمت‌گذاری (تومان / جهانی)' : 'Plans & Dual Pricing'],
                ['gateways', isFa ? 'درگاه‌های پرداخت (زیبال، Stripe، PayPal)' : 'Gateways (Zibal · Stripe · PayPal)'],
                ['subscribers', isFa ? 'اشتراک کاربران و سازمان‌ها' : 'Subscribers & Orgs'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSubSection(key)}
                className={`px-4 py-1.5 text-[12.5px] font-medium rounded-full whitespace-nowrap shrink-0 transition-all ${
                  subSection === key
                    ? 'bg-[#1d1d1f] text-white shadow-sm dark:bg-[#f5f5f7] dark:text-[#1d1d1f]'
                    : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {subSection === 'plans' && <PlatformPlansGatewaysPanel view="plans" />}
          {subSection === 'gateways' && <PlatformPlansGatewaysPanel view="gateways" />}

          {subSection === 'subscribers' && (
            <div className="space-y-6">
          {/* Subscription Tier Breakdown */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {[
              {
                label: isFa ? 'کاربران رایگان (آفلاین)' : 'Free (Offline Only)',
                count: overview.users.filter((u) => u.effectivePlan === 'free').length,
                tone: 'text-[#1d1d1f] dark:text-[#f5f5f7]',
              },
              {
                label: isFa ? 'اشتراک پرو (Pro)' : 'Pro Subscribers',
                count: overview.users.filter((u) => u.effectivePlan === 'pro').length,
                tone: 'text-[#0071e3] dark:text-[#2997ff]',
              },
              {
                label: isFa ? 'اشتراک سازمانی' : 'Enterprise',
                count: overview.users.filter((u) => u.effectivePlan === 'enterprise')
                  .length,
                tone: 'text-purple-700 dark:text-purple-400',
              },
              {
                label: isFa ? 'دسترسی آنلاین دسکتاپ' : 'Desktop Online Enabled',
                count: overview.users.filter((u) => u.canUseDesktopOnline).length,
                tone: 'text-emerald-700 dark:text-emerald-400',
              },
            ].map((card) => (
              <div
                key={card.label}
                className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-3.5 sm:p-5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60"
              >
                <div className="text-[11.5px] sm:text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  {card.label}
                </div>
                <div
                  className={`font-display text-[22px] sm:text-[28px] font-semibold tabular-nums mt-1 ${card.tone}`}
                >
                  {card.count}
                </div>
              </div>
            ))}
          </div>

          {/* Search & Filter Toolbar */}
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-3.5 sm:p-4 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <CollapsibleFilterBar
              locale={locale}
              searchValue={userSearch}
              onSearchChange={setUserSearch}
              searchPlaceholder={
                isFa
                  ? 'جستجو بر اساس نام، ایمیل یا یادداشت...'
                  : 'Search by name, email, or notes...'
              }
              activeFilterCount={
                (planFilter !== 'all' ? 1 : 0) + (originFilter !== 'all' ? 1 : 0)
              }
              onResetFilters={() => {
                setPlanFilter('all');
                setOriginFilter('all');
              }}
            >
              <select
                value={planFilter}
                onChange={(e) =>
                  setPlanFilter(e.target.value as 'all' | SubscriptionPlan)
                }
                className="px-3.5 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
              >
                <option value="all">{isFa ? 'همه پلن‌ها' : 'All Plans'}</option>
                <option value="free">{isFa ? 'رایگان (Free)' : 'Free'}</option>
                <option value="pro">{isFa ? 'پرو (Pro)' : 'Pro'}</option>
                <option value="enterprise">
                  {isFa ? 'سازمانی (Enterprise)' : 'Enterprise'}
                </option>
              </select>
              <select
                value={originFilter}
                onChange={(e) =>
                  setOriginFilter(e.target.value as 'all' | RegisteredVia)
                }
                className="px-3.5 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
              >
                <option value="all">{isFa ? 'همه مبادی ثبت‌نام' : 'All Sources'}</option>
                <option value="web">{isFa ? 'وب' : 'Web'}</option>
                <option value="desktop_offline">
                  {isFa ? 'دسکتاپ آفلاین' : 'Desktop Offline'}
                </option>
                <option value="desktop_online">
                  {isFa ? 'دسکتاپ آنلاین' : 'Desktop Online'}
                </option>
                <option value="admin">{isFa ? 'پنل مدیریت' : 'Admin'}</option>
              </select>
            </CollapsibleFilterBar>
          </div>

          {/* User Subscriptions Table */}
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="px-5 sm:px-6 py-4 border-b border-[#f5f5f7] flex items-center justify-between dark:border-[#2c2c2e]">
              <h3 className="font-display text-[15.5px] font-semibold text-[#1d1d1f] flex items-center gap-2 dark:text-[#f5f5f7]">
                <Crown className="w-4 h-4 text-[#0071e3] dark:text-[#2997ff]" />
                <span>{isFa ? 'اشتراک کاربران' : 'User Subscriptions'}</span>
              </h3>
              <span className="text-[12px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                {filteredUsers.length} {isFa ? 'کاربر' : 'users'}
              </span>
            </div>
            <ResponsiveDataView
              items={filteredUsers}
              keyExtractor={(u) => u.id}
              mobileListClassName="p-3 space-y-2.5 bg-[#fbfbfd]/50 dark:bg-[#161618]"
              renderDesktopTable={() => (
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                        <th className="text-start font-medium px-6 py-3">
                          {t(locale, 'colUser')}
                        </th>
                        <th className="text-start font-medium px-4 py-3">
                          {isFa ? 'طرح اشتراک' : 'Plan'}
                        </th>
                        <th className="text-start font-medium px-4 py-3">
                          {isFa ? 'دسکتاپ آنلاین' : 'Desktop Online'}
                        </th>
                        <th className="text-start font-medium px-4 py-3">
                          {isFa ? 'انقضا' : 'Expires'}
                        </th>
                        <th className="text-start font-medium px-4 py-3">
                          {isFa ? 'مبدا ثبت‌نام' : 'Source'}
                        </th>
                        <th className="text-end font-medium px-6 py-3">
                          {t(locale, 'actions')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                      {filteredUsers.map((u) => (
                        <tr key={u.id} className="hover:bg-[#f5f5f7]/60 dark:hover:bg-[#2c2c2e]/60">
                          <td className="px-6 py-3.5">
                            <div className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">{u.fullName}</div>
                            <div className="text-[12px] font-mono text-[#6e6e73] dark:text-[#a1a1a6]">
                              {u.email}
                            </div>
                            {u.subscriptionNotes && (
                              <div className="text-[11.5px] text-[#6e6e73] mt-0.5 truncate max-w-[240px] dark:text-[#a1a1a6]">
                                {u.subscriptionNotes}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex flex-col items-start gap-1">
                              {planBadge(u.effectivePlan)}
                              <span className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                                {subStatusLabel(u.subscriptionStatus)}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            {u.canUseDesktopOnline ? (
                              <span className="inline-flex items-center gap-1 text-[12px] font-medium text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {isFa ? 'مجاز (آنلاین + آفلاین)' : 'Allowed'}
                              </span>
                            ) : (
                              <span className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                                {isFa ? 'فقط آفلاین' : 'Offline Only'}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 tabular-nums text-[12.5px] text-[#424245] dark:text-[#d1d1d6]">
                            {u.subscriptionExpiresAt
                              ? formatDate(u.subscriptionExpiresAt, calendar, locale)
                              : isFa
                                ? 'نامحدود'
                                : 'No expiry'}
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="space-y-0.5">
                              {originBadge(u.registeredVia)}
                              {u.lastDesktopSyncAt && (
                                <div className="text-[11px] text-[#86868b] tabular-nums dark:text-[#8e8e93]">
                                  {isFa ? 'همگام‌سازی: ' : 'Sync: '}
                                  {formatDate(u.lastDesktopSyncAt, calendar, locale)}
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="px-6 py-3.5 text-end whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              {u.effectivePlan === 'free' ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleUserAction(u.id, {
                                      subscriptionPlan: 'pro',
                                      subscriptionStatus: 'active',
                                      desktopOnlineAccess: true,
                                    })
                                  }
                                  className="px-3 py-1 text-[12px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed]"
                                >
                                  {isFa ? 'ارتقا به پرو' : 'Upgrade Pro'}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleUserAction(u.id, {
                                      subscriptionPlan: 'free',
                                      desktopOnlineAccess: false,
                                    })
                                  }
                                  className="px-3 py-1 text-[12px] font-medium text-[#424245] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-[#86868b] dark:text-[#d1d1d6] dark:bg-[#2c2c2e] dark:border-[#38383a] dark:hover:border-[#636366]"
                                >
                                  {isFa ? 'بازگشت به رایگان' : 'Set Free'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditUserModal(u)}
                                className="inline-flex items-center gap-1 px-3 py-1 text-[12px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366]"
                              >
                                <Edit3 className="w-3 h-3" />
                                <span>{isFa ? 'تنظیمات' : 'Configure'}</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              renderMobileCard={(u) => (
                <div className="bg-white border border-[#d2d2d7]/70 rounded-[16px] p-4 space-y-3 dark:bg-[#1c1c1e] dark:border-[#38383a]/70">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="font-semibold text-[14.5px] text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                        {u.fullName}
                      </div>
                      <div className="text-[12px] font-mono text-[#6e6e73] truncate mt-0.5 dark:text-[#a1a1a6]">
                        {u.email}
                      </div>
                      {u.subscriptionNotes && (
                        <div className="text-[11.5px] text-[#6e6e73] mt-0.5 line-clamp-1 dark:text-[#a1a1a6]">
                          {u.subscriptionNotes}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      {planBadge(u.effectivePlan)}
                      <span className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        {subStatusLabel(u.subscriptionStatus)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] pt-2 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                    <div className="flex items-center gap-2">
                      {u.canUseDesktopOnline ? (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {isFa ? 'مجاز (آنلاین + آفلاین)' : 'Allowed'}
                        </span>
                      ) : (
                        <span className="text-[#6e6e73] dark:text-[#a1a1a6]">
                          {isFa ? 'فقط آفلاین' : 'Offline Only'}
                        </span>
                      )}
                      {originBadge(u.registeredVia)}
                    </div>
                    <span className="tabular-nums text-[#6e6e73] dark:text-[#a1a1a6]">
                      {u.subscriptionExpiresAt
                        ? formatDate(u.subscriptionExpiresAt, calendar, locale)
                        : isFa
                          ? 'نامحدود'
                          : 'No expiry'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                    {u.effectivePlan === 'free' ? (
                      <button
                        type="button"
                        onClick={() =>
                          void handleUserAction(u.id, {
                            subscriptionPlan: 'pro',
                            subscriptionStatus: 'active',
                            desktopOnlineAccess: true,
                          })
                        }
                        className="px-3 py-1.5 text-[12px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed]"
                      >
                        {isFa ? 'ارتقا به پرو' : 'Upgrade Pro'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          void handleUserAction(u.id, {
                            subscriptionPlan: 'free',
                            desktopOnlineAccess: false,
                          })
                        }
                        className="px-3 py-1.5 text-[12px] font-medium text-[#424245] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-[#86868b] dark:text-[#d1d1d6] dark:bg-[#2c2c2e] dark:border-[#38383a] dark:hover:border-[#636366]"
                      >
                        {isFa ? 'بازگشت به رایگان' : 'Set Free'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditUserModal(u)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-[12px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366]"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>{isFa ? 'تنظیمات' : 'Configure'}</span>
                    </button>
                  </div>
                </div>
              )}
            />
          </div>

          {/* Organization Subscriptions Table */}
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="px-5 sm:px-6 py-4 border-b border-[#f5f5f7] flex items-center justify-between dark:border-[#2c2c2e]">
              <h3 className="font-display text-[15.5px] font-semibold text-[#1d1d1f] flex items-center gap-2 dark:text-[#f5f5f7]">
                <Building2 className="w-4 h-4 text-[#0071e3] dark:text-[#2997ff]" />
                <span>
                  {isFa ? 'اشتراک سازمان‌ها و سقف کاربر' : 'Organization Subscriptions & Seats'}
                </span>
              </h3>
            </div>
            <ResponsiveDataView
              items={overview.organizations}
              keyExtractor={(org) => org.id}
              mobileListClassName="p-3 space-y-2.5 bg-[#fbfbfd]/50 dark:bg-[#161618]"
              renderDesktopTable={() => (
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                        <th className="text-start font-medium px-6 py-3">
                          {t(locale, 'colOrganization')}
                        </th>
                        <th className="text-start font-medium px-4 py-3">
                          {isFa ? 'طرح' : 'Plan'}
                        </th>
                        <th className="text-end font-medium px-4 py-3">
                          {isFa ? 'اعضا / سقف مجاز' : 'Seats Used'}
                        </th>
                        <th className="text-start font-medium px-4 py-3">
                          {isFa ? 'انقضا' : 'Expires'}
                        </th>
                        <th className="text-end font-medium px-6 py-3">
                          {t(locale, 'actions')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                      {overview.organizations.map((org) => (
                        <tr key={org.id} className="hover:bg-[#f5f5f7]/60 dark:hover:bg-[#2c2c2e]/60">
                          <td className="px-6 py-3.5">
                            <div className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                              {pickText(org.name, locale)}
                            </div>
                            <div className="text-[11.5px] font-mono text-[#6e6e73] dark:text-[#a1a1a6]">
                              {org.slug}
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-2">
                              {planBadge(org.subscriptionPlan)}
                              <span className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                                {subStatusLabel(org.subscriptionStatus)}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-end tabular-nums text-[#1d1d1f] dark:text-[#f5f5f7]">
                            {org.memberCount} / {org.maxSeats}
                          </td>
                          <td className="px-4 py-3.5 tabular-nums text-[12.5px] text-[#424245] dark:text-[#d1d1d6]">
                            {org.subscriptionExpiresAt
                              ? formatDate(org.subscriptionExpiresAt, calendar, locale)
                              : isFa
                                ? 'نامحدود'
                                : 'No expiry'}
                          </td>
                          <td className="px-6 py-3.5 text-end whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openEditOrgModal(org)}
                              className="inline-flex items-center gap-1 px-3 py-1 text-[12px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366]"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>{isFa ? 'مدیریت اشتراک' : 'Manage Plan'}</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              renderMobileCard={(org) => (
                <div className="bg-white border border-[#d2d2d7]/70 rounded-[16px] p-4 space-y-2.5 dark:bg-[#1c1c1e] dark:border-[#38383a]/70">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-[14.5px] text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                        {pickText(org.name, locale)}
                      </div>
                      <div className="text-[11.5px] font-mono text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                        {org.slug}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      {planBadge(org.subscriptionPlan)}
                      <span className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        {subStatusLabel(org.subscriptionStatus)}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[12px] pt-2 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                    <div className="tabular-nums text-[#424245] dark:text-[#d1d1d6]">
                      {isFa ? 'اعضا' : 'Seats'}:{' '}
                      <span className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {org.memberCount} / {org.maxSeats}
                      </span>
                      <span className="mx-1.5 text-[#c7c7cc]" aria-hidden="true">·</span>
                      {org.subscriptionExpiresAt
                        ? formatDate(org.subscriptionExpiresAt, calendar, locale)
                        : isFa
                          ? 'نامحدود'
                          : 'No expiry'}
                    </div>
                    <button
                      type="button"
                      onClick={() => openEditOrgModal(org)}
                      className="inline-flex items-center gap-1 px-3 py-1 text-[12px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] shrink-0 dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366]"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>{isFa ? 'مدیریت اشتراک' : 'Manage Plan'}</span>
                    </button>
                  </div>
                </div>
              )}
            />
          </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Organizations & Provisioning */}
      {tab === 'organizations' && overview && (
        <div className="space-y-6">
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 space-y-4 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div>
              <h3 className="font-display text-[17px] font-semibold text-[#1d1d1f] flex items-center gap-2 dark:text-[#f5f5f7]">
                <Building2 className="h-4.5 w-4.5 text-[#0071e3] dark:text-[#2997ff]" />
                <span>{t(locale, 'provisionOrgTitle')}</span>
              </h3>
              <p className="text-[13px] text-[#6e6e73] mt-1 dark:text-[#a1a1a6]">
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
                className="sm:col-span-3 px-4 py-2.5 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
              />
              <input
                required
                minLength={2}
                value={wsName}
                onChange={(e) => setWsName(e.target.value)}
                placeholder={t(locale, 'provisionWsNamePh')}
                className="sm:col-span-3 px-4 py-2.5 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
              />
              <input
                required
                type="email"
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                placeholder="owner@client.com"
                dir="ltr"
                className="sm:col-span-3 px-4 py-2.5 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
              />
              <select
                value={preset}
                onChange={(e) => setPreset(e.target.value as 'iran' | 'global')}
                className="sm:col-span-2 px-3 py-2.5 text-[13px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
              >
                <option value="iran">IR</option>
                <option value="global">Global</option>
              </select>
              <select
                value={provisionIncludeDemo ? 'demo' : 'clean'}
                onChange={(e) => setProvisionIncludeDemo(e.target.value === 'demo')}
                className="sm:col-span-2 px-3 py-2.5 text-[13px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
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
              <div className="p-4 bg-[#f5f5f7] border border-[#d2d2d7] rounded-[14px] space-y-2.5 dark:bg-[#2c2c2e] dark:border-[#38383a]">
                <div className="text-[13px] font-medium text-[#1d1d1f] flex items-center gap-2 dark:text-[#f5f5f7]">
                  <Link2 className="h-4 w-4 text-[#0071e3] dark:text-[#2997ff]" />
                  <span>
                    {t(locale, 'ownerHandoverPrefix')} ({provisionedInvite.email})
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    readOnly
                    value={provisionedInvite.url}
                    dir="ltr"
                    className="flex-1 px-4 py-2 text-[12px] font-mono bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                  />
                  <button
                    type="button"
                    onClick={() => void copyLink(provisionedInvite.url)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-[12.5px] font-medium text-white bg-[#1d1d1f] rounded-full whitespace-nowrap dark:text-[#1d1d1f] dark:bg-[#f5f5f7]"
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

          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <ResponsiveDataView
              items={overview.organizations}
              keyExtractor={(org) => org.id}
              mobileListClassName="p-3 space-y-2.5 bg-[#fbfbfd]/50 dark:bg-[#161618]"
              renderDesktopTable={() => (
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                        <th className="text-start font-medium px-6 py-3.5">
                          {t(locale, 'colOrganization')}
                        </th>
                        <th className="text-start font-medium px-4 py-3.5">
                          {isFa ? 'اشتراک' : 'Plan'}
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
                          {t(locale, 'actions')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                      {overview.organizations.map((org) => (
                        <tr key={org.id} className="hover:bg-[#f5f5f7]/60 dark:hover:bg-[#2c2c2e]/60">
                          <td className="px-6 py-3.5">
                            <div className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                              {pickText(org.name, locale)}
                            </div>
                            <div className="text-[11.5px] font-mono text-[#6e6e73] dark:text-[#a1a1a6]">
                              {org.slug} · {formatDate(org.createdAt, calendar, locale)}
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            {planBadge(org.subscriptionPlan)}
                          </td>
                          <td className="px-4 py-3.5 text-[#424245] font-mono dark:text-[#d1d1d6]">
                            {org.country}
                          </td>
                          <td className="px-4 py-3.5 text-end tabular-nums text-[#1d1d1f] dark:text-[#f5f5f7]">
                            {org.workspaceCount}
                          </td>
                          <td className="px-4 py-3.5 text-end tabular-nums text-[#1d1d1f] dark:text-[#f5f5f7]">
                            {org.memberCount} / {org.maxSeats}
                          </td>
                          <td className="px-6 py-3.5 text-end whitespace-nowrap">
                            <div className="inline-flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => openShowcaseModal(org)}
                                className="inline-flex items-center gap-1 text-[12px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] px-2.5 py-1 rounded-full transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                              >
                                <Sparkles className="w-3.5 h-3.5 text-[#0066cc] dark:text-[#2997ff]" />
                                {isFa ? 'دیتای دمو' : 'Demo Data'}
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditOrgModal(org)}
                                className="text-[12px] font-medium text-[#0066cc] hover:underline dark:text-[#2997ff]"
                              >
                                {isFa ? 'تنظیم اشتراک' : 'Configure Plan'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              renderMobileCard={(org) => (
                <div className="bg-white border border-[#d2d2d7]/70 rounded-[16px] p-4 space-y-2.5 dark:bg-[#1c1c1e] dark:border-[#38383a]/70">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-[14.5px] text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                        {pickText(org.name, locale)}
                      </div>
                      <div className="text-[11.5px] font-mono text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                        {org.slug} · {org.country}
                      </div>
                    </div>
                    <div className="shrink-0">{planBadge(org.subscriptionPlan)}</div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] pt-2 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                    <div className="tabular-nums text-[#6e6e73] dark:text-[#a1a1a6]">
                      {t(locale, 'colWorkspaces')}:{' '}
                      <span className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {org.workspaceCount}
                      </span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      {t(locale, 'colMembers')}:{' '}
                      <span className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {org.memberCount}/{org.maxSeats}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => openShowcaseModal(org)}
                        className="inline-flex items-center gap-1 text-[12px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] px-2.5 py-1 rounded-full dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[#0066cc] dark:text-[#2997ff]" />
                        {isFa ? 'دیتای دمو' : 'Demo Data'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditOrgModal(org)}
                        className="text-[12px] font-medium text-[#0066cc] hover:underline dark:text-[#2997ff]"
                      >
                        {isFa ? 'تنظیم اشتراک' : 'Configure Plan'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            />
          </div>
        </div>
      )}

      {/* Tab 4: Users */}
      {tab === 'users' && overview && (
        <div className="space-y-4">
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-3.5 sm:p-4 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <CollapsibleFilterBar
              locale={locale}
              searchValue={userSearch}
              onSearchChange={setUserSearch}
              searchPlaceholder={
                isFa ? 'جستجوی کاربر (نام یا ایمیل)...' : 'Search users...'
              }
              activeFilterCount={
                (planFilter !== 'all' ? 1 : 0) + (originFilter !== 'all' ? 1 : 0)
              }
              onResetFilters={() => {
                setPlanFilter('all');
                setOriginFilter('all');
              }}
              endActions={
                <button
                  type="button"
                  onClick={() => setShowCreateUser(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>{isFa ? 'افزودن کاربر جدید' : 'Add User'}</span>
                </button>
              }
            >
              <select
                value={planFilter}
                onChange={(e) =>
                  setPlanFilter(e.target.value as 'all' | SubscriptionPlan)
                }
                className="px-3.5 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
              >
                <option value="all">{isFa ? 'همه اشتراک‌ها' : 'All Plans'}</option>
                <option value="free">{isFa ? 'رایگان' : 'Free'}</option>
                <option value="pro">{isFa ? 'پرو' : 'Pro'}</option>
                <option value="enterprise">{isFa ? 'سازمانی' : 'Enterprise'}</option>
              </select>
              <select
                value={originFilter}
                onChange={(e) =>
                  setOriginFilter(e.target.value as 'all' | RegisteredVia)
                }
                className="px-3.5 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
              >
                <option value="all">{isFa ? 'همه مبادی' : 'All Sources'}</option>
                <option value="web">{isFa ? 'وب' : 'Web'}</option>
                <option value="desktop_offline">
                  {isFa ? 'دسکتاپ آفلاین' : 'Desktop Offline'}
                </option>
                <option value="desktop_online">
                  {isFa ? 'دسکتاپ آنلاین' : 'Desktop Online'}
                </option>
                <option value="admin">{isFa ? 'پنل مدیریت' : 'Admin'}</option>
              </select>
            </CollapsibleFilterBar>
          </div>

          {userResetLink && (
            <div className="p-4 bg-white border border-[#d2d2d7] rounded-[18px] space-y-2.5 dark:bg-[#1c1c1e] dark:border-[#38383a]">
              <div className="flex items-center justify-between gap-2 text-[13px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                <span>
                  {t(locale, 'resetLinkReadyPrefix')} ({userResetLink.fullName} ·{' '}
                  {userResetLink.email})
                </span>
                <button
                  type="button"
                  onClick={() => setUserResetLink(null)}
                  className="text-[12px] text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                >
                  {t(locale, 'close')}
                </button>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  readOnly
                  value={userResetLink.url}
                  dir="ltr"
                  className="flex-1 px-4 py-2 text-[12px] font-mono bg-[#f5f5f7] border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e] dark:border-[#38383a]"
                />
                <button
                  type="button"
                  onClick={() => void copyLink(userResetLink.url)}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-[12.5px] font-medium text-white bg-[#1d1d1f] rounded-full whitespace-nowrap dark:text-[#1d1d1f] dark:bg-[#f5f5f7]"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {copied ? t(locale, 'copied') : t(locale, 'copyFullLink')}
                  </span>
                </button>
              </div>
            </div>
          )}

          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <ResponsiveDataView
              items={filteredUsers}
              keyExtractor={(u) => u.id}
              mobileListClassName="p-3 space-y-2.5 bg-[#fbfbfd]/50 dark:bg-[#161618]"
              renderDesktopTable={() => (
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                        <th className="text-start font-medium px-6 py-3.5">
                          {t(locale, 'colUser')}
                        </th>
                        <th className="text-start font-medium px-4 py-3.5">
                          {isFa ? 'اشتراک / مبدا' : 'Plan / Source'}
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
                    <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                      {filteredUsers.map((u) => {
                        const isSelf = u.id === user?.id;
                        return (
                          <tr key={u.id} className="hover:bg-[#f5f5f7]/60 dark:hover:bg-[#2c2c2e]/60">
                            <td className="px-6 py-3.5">
                              <div className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                                {u.fullName}
                                {isSelf && (
                                  <span className="text-[11.5px] text-[#0066cc] ms-2 dark:text-[#2997ff]">
                                    ({t(locale, 'youLabel')})
                                  </span>
                                )}
                              </div>
                              <div className="text-[12px] font-mono text-[#6e6e73] dark:text-[#a1a1a6]">
                                {u.email}
                              </div>
                            </td>
                            <td className="px-4 py-3.5">
                              <div className="flex flex-col items-start gap-1">
                                {planBadge(u.effectivePlan)}
                                {originBadge(u.registeredVia)}
                              </div>
                            </td>
                            <td className="px-4 py-3.5">
                              <span
                                className={
                                  u.isPlatformAdmin
                                    ? 'text-[#0066cc] font-medium dark:text-[#2997ff]'
                                    : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                                }
                              >
                                {u.isPlatformAdmin
                                  ? t(locale, 'superAdminBadge')
                                  : t(locale, 'standardUserLabel')}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-end tabular-nums text-[#1d1d1f] dark:text-[#f5f5f7]">
                              {u.workspaceCount}
                            </td>
                            <td className="px-4 py-3.5">
                              <span
                                className={
                                  u.status === 'active'
                                    ? 'text-emerald-700 font-medium dark:text-emerald-400'
                                    : 'text-rose-700 font-medium dark:text-rose-400'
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
                                  onClick={() => openEditUserModal(u)}
                                  className="inline-flex items-center gap-1 px-3 py-1 text-[12px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-[#86868b] dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a] dark:hover:border-[#636366]"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  <span>{isFa ? 'ویرایش / اشتراک' : 'Edit / Plan'}</span>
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
                                        const { origin } = await resolveShareableAppOrigin();
                                        setUserResetLink({
                                          email: res.email,
                                          fullName: res.fullName,
                                          url: `${origin}/?reset=${encodeURIComponent(res.resetToken)}`,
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
                                    className="text-[12px] font-medium text-[#424245] hover:text-[#0066cc] hover:underline disabled:opacity-50 dark:text-[#d1d1d6] dark:hover:text-[#2997ff]"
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
                                    className="text-[12px] font-medium text-rose-700 hover:underline dark:text-rose-400"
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
              )}
              renderMobileCard={(u) => {
                const isSelf = u.id === user?.id;
                return (
                  <div className="bg-white border border-[#d2d2d7]/70 rounded-[16px] p-4 space-y-3 dark:bg-[#1c1c1e] dark:border-[#38383a]/70">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-[14.5px] text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                          {u.fullName}
                          {isSelf && (
                            <span className="text-[11.5px] font-normal text-[#0066cc] ms-1.5 dark:text-[#2997ff]">
                              ({t(locale, 'youLabel')})
                            </span>
                          )}
                        </div>
                        <div className="text-[12px] font-mono text-[#6e6e73] truncate mt-0.5 dark:text-[#a1a1a6]">
                          {u.email}
                        </div>
                      </div>
                      <span
                        className={`text-[12px] font-medium shrink-0 ${
                          u.status === 'active'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {u.status === 'active'
                          ? t(locale, 'active')
                          : t(locale, 'suspended')}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] pt-2 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {planBadge(u.effectivePlan)}
                        {originBadge(u.registeredVia)}
                      </div>
                      <div className="flex items-center gap-2 text-[11.5px] tabular-nums">
                        <span
                          className={
                            u.isPlatformAdmin
                              ? 'text-[#0066cc] font-medium dark:text-[#2997ff]'
                              : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                          }
                        >
                          {u.isPlatformAdmin
                            ? t(locale, 'superAdminBadge')
                            : t(locale, 'standardUserLabel')}
                        </span>
                        <span aria-hidden="true" className="text-[#c7c7cc]">·</span>
                        <span className="text-[#6e6e73] dark:text-[#a1a1a6]">
                          {t(locale, 'colWorkspaces')}: {u.workspaceCount}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                      <button
                        type="button"
                        onClick={() => openEditUserModal(u)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-[12px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-[#86868b] dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a] dark:hover:border-[#636366]"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>{isFa ? 'ویرایش / اشتراک' : 'Edit / Plan'}</span>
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
                              const { origin } = await resolveShareableAppOrigin();
                              setUserResetLink({
                                email: res.email,
                                fullName: res.fullName,
                                url: `${origin}/?reset=${encodeURIComponent(res.resetToken)}`,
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
                          className="text-[12px] font-medium text-[#424245] hover:text-[#0066cc] disabled:opacity-50 dark:text-[#d1d1d6] dark:hover:text-[#2997ff]"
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
                          className="text-[12px] font-medium text-rose-700 dark:text-rose-400"
                        >
                          {u.status === 'active'
                            ? t(locale, 'suspendAccountBtn')
                            : t(locale, 'reactivateAccountBtn')}
                        </button>
                      )}
                    </div>
                  </div>
                );
              }}
            />
          </div>
        </div>
      )}

      {/* Tab 5: Languages & Translation Studio */}
      {tab === 'email' && <PlatformEmailTab />}

      {tab === 'languages' && <PlatformLanguagesTab />}

      {/* Tab 6: Global Audit */}
      {tab === 'audit' && (
        <AuditLogPanel
          mode="platform"
          authToken={authToken}
          locale={locale}
          calendar={calendar}
          title={isFa ? 'لاگ ممیزی سراسری پلتفرم' : 'Global Platform Audit Log'}
          subtitle={
            isFa
              ? 'جستجو، فیلتر و صفحه‌بندی تمام رویدادهای امنیتی و عملیاتی در همه سازمان‌ها و فضاهای کاری.'
              : 'Search, filter, and paginate security and operational events across all organizations and workspaces.'
          }
        />
      )}

      {/* Modal: Edit User & Subscription */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-[22px] border border-[#d2d2d7] w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl dark:bg-[#1c1c1e] dark:border-[#38383a]">
            <div className="px-6 py-4 border-b border-[#f5f5f7] flex items-center justify-between dark:border-[#2c2c2e]">
              <div>
                <h3 className="font-display text-[17px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {isFa ? 'ویرایش کاربر و تنظیم اشتراک' : 'Edit User & Subscription'}
                </h3>
                <p className="text-[12px] font-mono text-[#6e6e73] dark:text-[#a1a1a6]">
                  {editingUser.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1.5 rounded-full text-[#6e6e73] hover:bg-[#f5f5f7] dark:text-[#a1a1a6] dark:hover:bg-[#2c2c2e]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveUserEdit} className="p-6 space-y-4">
              <div>
                <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                  {isFa ? 'نام و نام خانوادگی' : 'Full Name'}
                </label>
                <input
                  required
                  minLength={2}
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'طرح اشتراک' : 'Subscription Plan'}
                  </label>
                  <select
                    value={editPlan}
                    onChange={(e) => {
                      const next = e.target.value as SubscriptionPlan;
                      setEditPlan(next);
                      setEditDesktopOnline(next === 'pro' || next === 'enterprise');
                    }}
                    className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  >
                    <option value="free">{isFa ? 'رایگان (Free — فقط آفلاین)' : 'Free (Offline Only)'}</option>
                    <option value="pro">{isFa ? 'پرو (Pro — آفلاین + آنلاین)' : 'Pro (Offline + Online)'}</option>
                    <option value="enterprise">
                      {isFa ? 'سازمانی (Enterprise)' : 'Enterprise'}
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'وضعیت اشتراک' : 'Subscription Status'}
                  </label>
                  <select
                    value={editSubStatus}
                    onChange={(e) =>
                      setEditSubStatus(e.target.value as SubscriptionStatus)
                    }
                    className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  >
                    <option value="active">{isFa ? 'فعال' : 'Active'}</option>
                    <option value="trial">{isFa ? 'آزمایشی (Trial)' : 'Trial'}</option>
                    <option value="expired">{isFa ? 'منقضی‌شده' : 'Expired'}</option>
                    <option value="cancelled">{isFa ? 'لغوشده' : 'Cancelled'}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'تاریخ انقضای اشتراک (اختیاری)' : 'Expiration Date (Optional)'}
                  </label>
                  <input
                    type="date"
                    dir="ltr"
                    value={editExpiresDate}
                    onChange={(e) => setEditExpiresDate(e.target.value)}
                    className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    <button
                      type="button"
                      onClick={() => setEditExpiresDate(addDaysIsoDate(30))}
                      className="px-2 py-0.5 text-[11px] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full text-[#424245] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:text-[#d1d1d6]"
                    >
                      +30 {isFa ? 'روز' : 'd'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditExpiresDate(addDaysIsoDate(365))}
                      className="px-2 py-0.5 text-[11px] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full text-[#424245] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:text-[#d1d1d6]"
                    >
                      +1 {isFa ? 'سال' : 'yr'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditExpiresDate('')}
                      className="px-2 py-0.5 text-[11px] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full text-[#424245] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:text-[#d1d1d6]"
                    >
                      {isFa ? 'نامحدود' : 'Unlimited'}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'سقف کاربر اختصاصی (اختیاری)' : 'Custom Max Seats'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    dir="ltr"
                    value={editMaxSeats}
                    onChange={(e) => setEditMaxSeats(e.target.value)}
                    placeholder={isFa ? 'پیش‌فرض طرح' : 'Plan default'}
                    className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
              </div>

              <div className="space-y-2.5 p-3.5 rounded-[14px] bg-[#f5f5f7]/70 dark:bg-[#2c2c2e]/70">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-[13px] text-[#1d1d1f] font-medium dark:text-[#f5f5f7]">
                    {isFa
                      ? 'اجازه اتصال آنلاین در نسخه دسکتاپ (Pro Online)'
                      : 'Allow Desktop Online Cloud Mode'}
                  </span>
                  <input
                    type="checkbox"
                    checked={editDesktopOnline}
                    onChange={(e) => setEditDesktopOnline(e.target.checked)}
                    className="w-4 h-4 accent-[#0071e3]"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-[13px] text-[#1d1d1f] font-medium dark:text-[#f5f5f7]">
                    {isFa ? 'دسترسی مدیر کل پلتفرم (Super Admin)' : 'Platform Super Admin'}
                  </span>
                  <input
                    type="checkbox"
                    checked={editIsAdmin}
                    onChange={(e) => setEditIsAdmin(e.target.checked)}
                    className="w-4 h-4 accent-[#0071e3]"
                  />
                </label>

                {editingUser.id !== user?.id && (
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <span className="text-[13px] text-[#1d1d1f] font-medium dark:text-[#f5f5f7]">
                      {isFa ? 'وضعیت حساب کاربری' : 'Account Status'}
                    </span>
                    <select
                      value={editStatus}
                      onChange={(e) =>
                        setEditStatus(e.target.value as 'active' | 'suspended')
                      }
                      className="px-3 py-1 text-[12.5px] bg-white border border-[#d2d2d7] rounded-full dark:bg-[#1c1c1e] dark:border-[#38383a]"
                    >
                      <option value="active">{t(locale, 'active')}</option>
                      <option value="suspended">{t(locale, 'suspended')}</option>
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                  {isFa ? 'یادداشت مدیریتی اشتراک (اختیاری)' : 'Admin Subscription Notes'}
                </label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder={
                    isFa ? 'مثلاً شماره فاکتور یا قرارداد...' : 'Invoice ref or notes...'
                  }
                  className="w-full px-3.5 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[14px] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 text-[13px] font-medium text-[#424245] bg-[#f5f5f7] rounded-full hover:bg-[#e8e8ed] dark:text-[#d1d1d6] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={savingUserEdit}
                  className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
                >
                  {savingUserEdit
                    ? '...'
                    : isFa
                      ? 'ذخیره تغییرات'
                      : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Create New User */}
      {showCreateUser && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-[22px] border border-[#d2d2d7] w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl dark:bg-[#1c1c1e] dark:border-[#38383a]">
            <div className="px-6 py-4 border-b border-[#f5f5f7] flex items-center justify-between dark:border-[#2c2c2e]">
              <h3 className="font-display text-[17px] font-semibold text-[#1d1d1f] flex items-center gap-2 dark:text-[#f5f5f7]">
                <Users className="w-4.5 h-4.5 text-[#0071e3] dark:text-[#2997ff]" />
                <span>{isFa ? 'ایجاد کاربر و اشتراک جدید' : 'Create New User'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateUser(false)}
                className="p-1.5 rounded-full text-[#6e6e73] hover:bg-[#f5f5f7] dark:text-[#a1a1a6] dark:hover:bg-[#2c2c2e]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateUserSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'نام و نام خانوادگی' : 'Full Name'}
                  </label>
                  <input
                    required
                    minLength={2}
                    value={newFullName}
                    onChange={(e) => setNewFullName(e.target.value)}
                    className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'ایمیل' : 'Email'}
                  </label>
                  <input
                    required
                    type="email"
                    dir="ltr"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'رمز عبور (حداقل ۸ کاراکتر)' : 'Password (min 8 chars)'}
                  </label>
                  <input
                    required
                    minLength={8}
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'بسته منطقه‌ای' : 'Region Preset'}
                  </label>
                  <select
                    value={newPreset}
                    onChange={(e) =>
                      setNewPreset(e.target.value as 'iran' | 'global')
                    }
                    className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                  >
                    <option value="iran">{isFa ? 'ایران (ریال/تومان + جلالی)' : 'Iran'}</option>
                    <option value="global">{isFa ? 'جهانی (USD + میلادی)' : 'Global'}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'نام سازمان (اختیاری)' : 'Organization Name'}
                  </label>
                  <input
                    value={newOrgName}
                    onChange={(e) => setNewOrgName(e.target.value)}
                    className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'نام فضای کاری (اختیاری)' : 'Workspace Name'}
                  </label>
                  <input
                    value={newWsName}
                    onChange={(e) => setNewWsName(e.target.value)}
                    className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'طرح اشتراک' : 'Plan'}
                  </label>
                  <select
                    value={newPlan}
                    onChange={(e) => {
                      const next = e.target.value as SubscriptionPlan;
                      setNewPlan(next);
                      setNewDesktopOnline(next === 'pro' || next === 'enterprise');
                    }}
                    className="w-full px-3 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                  >
                    <option value="free">{isFa ? 'رایگان' : 'Free'}</option>
                    <option value="pro">{isFa ? 'پرو (Pro)' : 'Pro'}</option>
                    <option value="enterprise">{isFa ? 'سازمانی' : 'Enterprise'}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'وضعیت' : 'Status'}
                  </label>
                  <select
                    value={newSubStatus}
                    onChange={(e) =>
                      setNewSubStatus(e.target.value as SubscriptionStatus)
                    }
                    className="w-full px-3 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                  >
                    <option value="active">{isFa ? 'فعال' : 'Active'}</option>
                    <option value="trial">{isFa ? 'آزمایشی' : 'Trial'}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'انقضا' : 'Expires'}
                  </label>
                  <input
                    type="date"
                    dir="ltr"
                    value={newExpiresDate}
                    onChange={(e) => setNewExpiresDate(e.target.value)}
                    className="w-full px-3 py-2 text-[12.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                  />
                </div>
              </div>

              <div className="space-y-2 p-3.5 rounded-[14px] bg-[#f5f5f7]/70 dark:bg-[#2c2c2e]/70">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-[13px] text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {isFa
                      ? 'اجازه حالت آنلاین دسکتاپ (Pro Online)'
                      : 'Enable Desktop Online Mode'}
                  </span>
                  <input
                    type="checkbox"
                    checked={newDesktopOnline}
                    onChange={(e) => setNewDesktopOnline(e.target.checked)}
                    className="w-4 h-4 accent-[#0071e3]"
                  />
                </label>
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-[13px] text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {isFa ? 'مدیر کل پلتفرم (Super Admin)' : 'Platform Super Admin'}
                  </span>
                  <input
                    type="checkbox"
                    checked={newIsAdmin}
                    onChange={(e) => setNewIsAdmin(e.target.checked)}
                    className="w-4 h-4 accent-[#0071e3]"
                  />
                </label>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                  {isFa ? 'یادداشت (اختیاری)' : 'Notes'}
                </label>
                <input
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateUser(false)}
                  className="px-4 py-2 text-[13px] font-medium text-[#424245] bg-[#f5f5f7] rounded-full dark:text-[#d1d1d6] dark:bg-[#2c2c2e]"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={creatingUser}
                  className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
                >
                  {creatingUser ? '...' : isFa ? 'ایجاد کاربر' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit Organization Subscription */}
      {editingOrg && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-[22px] border border-[#d2d2d7] w-full max-w-md shadow-2xl dark:bg-[#1c1c1e] dark:border-[#38383a]">
            <div className="px-6 py-4 border-b border-[#f5f5f7] flex items-center justify-between dark:border-[#2c2c2e]">
              <div>
                <h3 className="font-display text-[17px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {isFa ? 'تنظیم اشتراک سازمان' : 'Organization Subscription'}
                </h3>
                <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  {pickText(editingOrg.name, locale)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingOrg(null)}
                className="p-1.5 rounded-full text-[#6e6e73] hover:bg-[#f5f5f7] dark:text-[#a1a1a6] dark:hover:bg-[#2c2c2e]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveOrgEdit} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'طرح سازمان' : 'Plan'}
                  </label>
                  <select
                    value={orgEditPlan}
                    onChange={(e) => {
                      const p = e.target.value as SubscriptionPlan;
                      setOrgEditPlan(p);
                      if (p === 'enterprise' && Number(orgEditMaxSeats) < 50) {
                        setOrgEditMaxSeats('50');
                      } else if (p === 'pro' && Number(orgEditMaxSeats) < 15) {
                        setOrgEditMaxSeats('15');
                      }
                    }}
                    className="w-full px-3.5 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                  >
                    <option value="free">{isFa ? 'رایگان (Free)' : 'Free'}</option>
                    <option value="pro">{isFa ? 'پرو (Pro)' : 'Pro'}</option>
                    <option value="enterprise">
                      {isFa ? 'سازمانی (Enterprise)' : 'Enterprise'}
                    </option>
                  </select>
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'وضعیت اشتراک' : 'Status'}
                  </label>
                  <select
                    value={orgEditSubStatus}
                    onChange={(e) =>
                      setOrgEditSubStatus(e.target.value as SubscriptionStatus)
                    }
                    className="w-full px-3.5 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                  >
                    <option value="active">{isFa ? 'فعال' : 'Active'}</option>
                    <option value="trial">{isFa ? 'آزمایشی' : 'Trial'}</option>
                    <option value="expired">{isFa ? 'منقضی' : 'Expired'}</option>
                    <option value="cancelled">{isFa ? 'لغوشده' : 'Cancelled'}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'سقف کاربران مجاز' : 'Max Seats'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    dir="ltr"
                    value={orgEditMaxSeats}
                    onChange={(e) => setOrgEditMaxSeats(e.target.value)}
                    className="w-full px-3.5 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#424245] mb-1 dark:text-[#d1d1d6]">
                    {isFa ? 'تاریخ انقضا' : 'Expires'}
                  </label>
                  <input
                    type="date"
                    dir="ltr"
                    value={orgEditExpiresDate}
                    onChange={(e) => setOrgEditExpiresDate(e.target.value)}
                    className="w-full px-3.5 py-2 text-[12.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e]/70 dark:border-[#38383a]"
                  />
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 p-3.5 rounded-[14px] bg-[#f5f5f7]/70 cursor-pointer dark:bg-[#2c2c2e]/70">
                <span className="text-[12.5px] text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {isFa
                    ? 'اعمال خودکار این اشتراک و دسترسی آنلاین روی تمام اعضای سازمان'
                    : 'Propagate plan & Desktop Online access to all org members'}
                </span>
                <input
                  type="checkbox"
                  checked={orgApplyToMembers}
                  onChange={(e) => setOrgApplyToMembers(e.target.checked)}
                  className="w-4 h-4 accent-[#0071e3] shrink-0"
                />
              </label>

              <div className="flex items-center justify-between gap-2 pt-1">
                <select
                  value={orgEditStatus}
                  onChange={(e) =>
                    setOrgEditStatus(e.target.value as 'active' | 'suspended')
                  }
                  className="px-3 py-1.5 text-[12.5px] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full dark:bg-[#2c2c2e] dark:border-[#38383a]"
                >
                  <option value="active">{t(locale, 'active')}</option>
                  <option value="suspended">{t(locale, 'suspended')}</option>
                </select>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingOrg(null)}
                    className="px-4 py-2 text-[13px] font-medium text-[#424245] bg-[#f5f5f7] rounded-full dark:text-[#d1d1d6] dark:bg-[#2c2c2e]"
                  >
                    {t(locale, 'cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={savingOrgEdit}
                    className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
                  >
                    {savingOrgEdit ? '...' : isFa ? 'ذخیره' : 'Save'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Load Showcase Demo Data */}
      {showcaseOrg && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-[22px] border border-[#d2d2d7] w-full max-w-md shadow-2xl dark:bg-[#1c1c1e] dark:border-[#38383a]">
            <div className="px-6 py-4 border-b border-[#f5f5f7] flex items-center justify-between dark:border-[#2c2c2e]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#0071e3]/10 text-[#0066cc] flex items-center justify-center dark:bg-[#2997ff]/15 dark:text-[#2997ff]">
                  <Sparkles className="w-4.5 h-4.5" />
                </div>
                <div>
                  <h3 className="font-display text-[17px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {isFa ? 'بارگذاری دیتای دمو (Showcase)' : 'Load Showcase Demo Data'}
                  </h3>
                  <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    {pickText(showcaseOrg.name, locale)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!seedingShowcase) setShowcaseOrg(null);
                }}
                className="p-1.5 rounded-full text-[#6e6e73] hover:bg-[#f5f5f7] dark:text-[#a1a1a6] dark:hover:bg-[#2c2c2e]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSeedShowcase} className="p-6 space-y-4">
              <div className="flex items-start gap-2.5 rounded-[14px] border border-amber-300/80 bg-amber-50 p-3.5 text-[12.5px] leading-relaxed text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <p>
                  {isFa
                    ? 'تمام داده‌های تجاری فضای کار اول این سازمان (مشتریان، محصولات، سفارش‌ها، فاکتورها، خزانه‌داری، پروژه‌ها، منابع انسانی و فروشگاه) با داده‌های کامل دمو جایگزین می‌شود. حساب‌های کاربری و عضویت‌ها حفظ می‌شوند.'
                    : 'All business records in this organization’s primary workspace (CRM, products, orders, invoices, treasury, projects, HR, and storefront) will be replaced with rich showcase data. User logins and memberships are preserved.'}
                </p>
              </div>

              <div className="space-y-2">
                <label className="block text-[12px] font-medium text-[#424245] dark:text-[#d1d1d6]">
                  {isFa ? 'زبان و پک کشوری دمو را انتخاب کنید' : 'Select demo language & country pack'}
                </label>
                {(
                  [
                    {
                      id: 'fa' as ShowcaseLocale,
                      title: 'فارسی (ایران)',
                      meta: isFa
                        ? 'آریا سیستم هوشمند · تومان · جلالی · مالیات ۱۰٪ و چک صیادی'
                        : 'Aria Smart Systems · IRT · Jalali · 10% VAT & Sayadi checks',
                    },
                    {
                      id: 'en' as ShowcaseLocale,
                      title: 'English (Global)',
                      meta: isFa
                        ? 'Northstar Smart Gear · دلار (USD) · میلادی · مالیات ۸.۵٪'
                        : 'Northstar Smart Gear · USD · Gregorian · 8.5% tax',
                    },
                    {
                      id: 'it' as ShowcaseLocale,
                      title: 'Italiano (Italia / EU)',
                      meta: isFa
                        ? 'Officina Digitale Milano · یورو (EUR) · IVA ۲۲٪ · Peppol/UBL'
                        : 'Officina Digitale Milano · EUR · 22% IVA · Peppol / UBL 2.1',
                    },
                  ] as const
                ).map((opt) => {
                  const selected = showcaseLocale === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setShowcaseLocale(opt.id)}
                      className={`w-full text-start p-3.5 rounded-[14px] border transition-colors ${
                        selected
                          ? 'border-[#0071e3] bg-[#0071e3]/8 dark:border-[#2997ff] dark:bg-[#2997ff]/15'
                          : 'border-[#d2d2d7]/80 bg-[#f5f5f7]/60 hover:bg-[#f5f5f7] dark:border-[#38383a] dark:bg-[#2c2c2e]/60 dark:hover:bg-[#2c2c2e]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {opt.title}
                        </span>
                        <span
                          className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                            selected
                              ? 'border-[#0071e3] bg-[#0071e3] dark:border-[#2997ff] dark:bg-[#2997ff]'
                              : 'border-[#86868b] dark:border-[#6e6e73]'
                          }`}
                        >
                          {selected && <Check className="w-2.5 h-2.5 text-white" />}
                        </span>
                      </div>
                      <p className="text-[11.5px] text-[#6e6e73] mt-1 dark:text-[#a1a1a6]">
                        {opt.meta}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={seedingShowcase}
                  onClick={() => setShowcaseOrg(null)}
                  className="px-4 py-2 text-[13px] font-medium text-[#424245] bg-[#f5f5f7] rounded-full hover:bg-[#e8e8ed] disabled:opacity-60 dark:text-[#d1d1d6] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={seedingShowcase}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
                >
                  {seedingShowcase ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      {isFa ? 'در حال بارگذاری...' : 'Loading...'}
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      {isFa ? 'جایگزینی و بارگذاری دمو' : 'Replace & Load Demo'}
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
