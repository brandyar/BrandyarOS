import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Laptop,
  Link2,
  LogOut,
  MailCheck,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  apiDeleteAccountGdpr,
  apiDownloadGdprExport,
  type ActiveSessionSummary,
  type WorkspaceGovernance,
  type WorkspaceMemberRecord,
} from '../../lib/api';
import { formatDate, formatNumber, pickText } from '../../lib/format';
import {
  CUSTOMIZABLE_LABEL_KEYS,
  t,
  tDefault,
  tModuleName,
  tRoleName,
  translateError,
} from '../../lib/i18n';
import type { SettingsTab } from '../../lib/navigation';
import {
  ALL_PERMISSIONS,
  PERMISSION_GROUPS,
  getPermissionsForWorkspaceRole,
} from '../../lib/permissions';
import { useWorkspace } from '../../store/useWorkspaceStore';
import { resolveShareableAppOrigin } from '../../lib/desktopBridge';
import { BillingPlansPanel } from '../BillingPlansPanel';
import { DesktopEditionPanel } from '../DesktopEditionPanel';
import { GeneralSettingsPanel } from '../GeneralSettingsPanel';
import { AuditLogPanel } from '../AuditLogPanel';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ResponsiveDataView } from '../ui/ResponsiveDataView';
import type {
  ApiKeySummary,
  BusinessMode,
  DataVisibilityScope,
  DealConversionTarget,
  HrCustomRole,
  NavSection,
  PermissionKey,
  PrimaryActionMode,
  WorkspaceRole,
} from '../../types/os';

const ALL_ROLES: WorkspaceRole[] = ['owner', 'admin', 'manager', 'member', 'viewer'];

const CONFIGURABLE_NAV_SECTIONS: NavSection[] = [
  'crm',
  'sales',
  'inventory',
  'projects',
  'finance',
  'automation',
  'hr',
  'marketing',
  'contracts',
  'files',
  'modules',
];

const PRIMARY_ACTION_MODES: PrimaryActionMode[] = [
  'quick_menu',
  'deal',
  'project',
  'contract',
  'quote',
  'order',
  'file',
];

const DEAL_CONVERSION_OPTIONS: DealConversionTarget[] = [
  'project',
  'contract',
  'quote',
  'order',
];

const BUSINESS_MODES: BusinessMode[] = ['service', 'commerce', 'hybrid'];

interface SettingsViewProps {
  activeTab?: SettingsTab;
  onTabChange?: (tab: SettingsTab) => void;
}

export function SettingsView({ activeTab }: SettingsViewProps = {}) {
  const {
    state,
    user,
    authToken,
    publicPlatformConfig,
    hasPermission,
    fetchGovernance,
    createInvitation,
    createDirectMember,
    revokeInvitation,
    updateInvitation,
    updateMember,
    removeMember,
    syncMemberToHr,
    issueMemberResetLink,
    fetchActiveSessions,
    revokeSessionById,
    revokeOtherSessions,
    changePassword,
    fetchApiKeys,
    createApiKey,
    revokeApiKey,
    updateWorkspaceUiConfig,
    applyBusinessMode,
    createCustomRole,
    updateCustomRole,
    deleteCustomRole,
    logout,
  } = useWorkspace();

  const { locale, calendar, uiConfig } = state.config;

  const [localTab] = useState<SettingsTab>('general');
  const rawTab = activeTab ?? localTab;
  const isSettingsManager = hasPermission('settings:manage');
  const canReadMembers = hasPermission('members:read');
  const canReadAuditTab = hasPermission('audit:read');
  const canManageCustomRoles =
    hasPermission('members:manage') ||
    hasPermission('settings:manage') ||
    hasPermission('hr:write');
  const tab: SettingsTab =
    (!isSettingsManager &&
      (rawTab === 'billing' || rawTab === 'customization' || rawTab === 'apiKeys')) ||
    (!canReadMembers && rawTab === 'team') ||
    (!canReadMembers && !canManageCustomRoles && rawTab === 'rbac') ||
    (!canReadAuditTab && rawTab === 'audit')
      ? 'general'
      : rawTab;
  const [governance, setGovernance] = useState<WorkspaceGovernance | null>(null);
  const [govLoading, setGovLoading] = useState(false);
  const [govError, setGovError] = useState<string | null>(null);
  const [savingMemberId, setSavingMemberId] = useState<string | null>(null);
  const [savedMemberId, setSavedMemberId] = useState<string | null>(null);
  const [pendingRemoveMember, setPendingRemoveMember] =
    useState<WorkspaceMemberRecord | null>(null);

  // Edit Team Member Modal State
  const [editingMember, setEditingMember] = useState<WorkspaceMemberRecord | null>(
    null,
  );
  const [editMemberName, setEditMemberName] = useState('');
  const [editMemberRole, setEditMemberRole] = useState<WorkspaceRole>('member');
  const [editMemberDataScope, setEditMemberDataScope] =
    useState<DataVisibilityScope>('all');
  const [editMemberStatus, setEditMemberStatus] = useState<'active' | 'suspended'>(
    'active',
  );
  const [editMemberJobTitle, setEditMemberJobTitle] = useState('');
  const [editMemberDeptId, setEditMemberDeptId] = useState('');
  const [editMemberCustomRoleId, setEditMemberCustomRoleId] = useState('');
  const [savingEditMember, setSavingEditMember] = useState(false);

  // Custom Access Role Modal State (Unified in Settings → Roles & Access)
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [customRoleName, setCustomRoleName] = useState('');
  const [customRoleDesc, setCustomRoleDesc] = useState('');
  const [customRolePerms, setCustomRolePerms] = useState<PermissionKey[]>([
    'crm:read',
    'sales:read',
    'hr:read',
  ]);
  const [customRoleDataScope, setCustomRoleDataScope] =
    useState<DataVisibilityScope>('all');
  const [roleBusy, setRoleBusy] = useState(false);

  const openCreateRoleModal = () => {
    setEditingRoleId(null);
    setCustomRoleName('');
    setCustomRoleDesc('');
    setCustomRolePerms(['crm:read', 'sales:read', 'hr:read']);
    setCustomRoleDataScope('all');
    setRoleModalOpen(true);
  };

  const openEditRoleModal = (role: HrCustomRole) => {
    setEditingRoleId(role.id);
    setCustomRoleName(pickText(role.name, locale));
    setCustomRoleDesc(role.description ?? '');
    setCustomRolePerms(role.permissions);
    setCustomRoleDataScope(
      role.dataScope === 'own'
        ? 'own'
        : role.dataScope === 'department'
          ? 'department'
          : 'all',
    );
    setRoleModalOpen(true);
  };

  const toggleRolePermission = (perm: PermissionKey) => {
    setCustomRolePerms((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm],
    );
  };

  const handleSaveCustomRole = async (e: FormEvent) => {
    e.preventDefault();
    if (!customRoleName.trim() || customRolePerms.length === 0) return;
    setRoleBusy(true);
    const payload = {
      nameFa: customRoleName.trim(),
      nameEn: customRoleName.trim(),
      descriptionFa: customRoleDesc.trim(),
      descriptionEn: customRoleDesc.trim(),
      permissions: customRolePerms,
      dataScope: customRoleDataScope,
    };
    const ok = editingRoleId
      ? await updateCustomRole(editingRoleId, payload)
      : await createCustomRole(payload);
    setRoleBusy(false);
    if (ok) {
      setRoleModalOpen(false);
    }
  };

  // Workspace Customization Studio State
  const [custPrimaryAction, setCustPrimaryAction] = useState<PrimaryActionMode>(
    uiConfig?.primaryActionMode ?? 'quick_menu',
  );
  const [custDealTargets, setCustDealTargets] = useState<DealConversionTarget[]>(
    uiConfig?.dealConversionTargets ?? ['project', 'contract', 'quote', 'order'],
  );
  const [custHiddenSections, setCustHiddenSections] = useState<NavSection[]>(
    uiConfig?.hiddenNavSections ?? [],
  );
  const [custSidebarOrder, setCustSidebarOrder] = useState<NavSection[]>(() => {
    const existing = (uiConfig?.sidebarOrder ?? []).filter((s) =>
      CONFIGURABLE_NAV_SECTIONS.includes(s),
    );
    const missing = CONFIGURABLE_NAV_SECTIONS.filter(
      (s) => !existing.includes(s),
    );
    return [...existing, ...missing];
  });
  const [custLabels, setCustLabels] = useState<Record<string, string>>(
    uiConfig?.labelOverrides ?? {},
  );
  const [custSaving, setCustSaving] = useState(false);
  const [custSaved, setCustSaved] = useState(false);

  useEffect(() => {
    if (!uiConfig) return;
    setCustPrimaryAction(uiConfig.primaryActionMode ?? 'quick_menu');
    setCustDealTargets(
      uiConfig.dealConversionTargets ?? ['project', 'contract', 'quote', 'order'],
    );
    setCustHiddenSections(uiConfig.hiddenNavSections ?? []);
    const existing = (uiConfig.sidebarOrder ?? []).filter((s) =>
      CONFIGURABLE_NAV_SECTIONS.includes(s),
    );
    const missing = CONFIGURABLE_NAV_SECTIONS.filter(
      (s) => !existing.includes(s),
    );
    setCustSidebarOrder([...existing, ...missing]);
    setCustLabels(uiConfig.labelOverrides ?? {});
  }, [uiConfig]);

  const [activeSessions, setActiveSessions] = useState<ActiveSessionSummary[]>([]);
  const [sessionsPage, setSessionsPage] = useState(1);
  const [sessionsTotal, setSessionsTotal] = useState(0);
  const [sessionsTotalPages, setSessionsTotalPages] = useState(1);
  const SESSIONS_PAGE_SIZE = 6;
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [sessionBusyId, setSessionBusyId] = useState<string | null>(null);
  const [revokingOthers, setRevokingOthers] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [revokeOthersOnPwChange, setRevokeOthersOnPwChange] = useState(true);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);

  // GDPR Data Privacy & Self-Service Account Erasure
  const [gdprExporting, setGdprExporting] = useState(false);
  const [gdprNotice, setGdprNotice] = useState<string | null>(null);
  const [gdprError, setGdprError] = useState<string | null>(null);
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<WorkspaceRole>('member');
  const [inviteDataScope, setInviteDataScope] = useState<DataVisibilityScope>('all');
  const [inviteCreateEmployee, setInviteCreateEmployee] = useState(true);
  const [inviteEmpName, setInviteEmpName] = useState('');
  const [inviteEmpJobTitle, setInviteEmpJobTitle] = useState('');
  const [inviteEmpDeptId, setInviteEmpDeptId] = useState('');
  const [inviteEmpCustomRoleId, setInviteEmpCustomRoleId] = useState('');
  const [teamOnboardingMode, setTeamOnboardingMode] = useState<'invite' | 'direct'>(
    'invite',
  );
  const [directFullName, setDirectFullName] = useState('');
  const [directPassword, setDirectPassword] = useState('');
  const [showDirectPassword, setShowDirectPassword] = useState(false);
  const [creatingDirectMember, setCreatingDirectMember] = useState(false);
  const [createdDirectSummary, setCreatedDirectSummary] = useState<{
    email: string;
    fullName: string;
    role: WorkspaceRole;
    connectUrl: string;
    isDesktopLoopbackOnly: boolean;
  } | null>(null);
  const [syncingMemberId, setSyncingMemberId] = useState<string | null>(null);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [generatedInvite, setGeneratedInvite] = useState<{
    email: string;
    role: WorkspaceRole;
    token: string;
    url: string;
    emailDelivered?: boolean;
    isDesktopLoopbackOnly?: boolean;
  } | null>(null);
  const [generatedReset, setGeneratedReset] = useState<{
    email: string;
    fullName: string;
    url: string;
    expiresAt: string;
  } | null>(null);
  const [issuingResetId, setIssuingResetId] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<
    | 'url'
    | 'code'
    | 'directUrl'
    | 'resetUrl'
    | 'mcpEndpoint'
    | 'apiSecret'
    | 'mcpSnippet'
    | null
  >(null);

  // Scoped API Keys & MCP State
  const [apiKeys, setApiKeys] = useState<ApiKeySummary[]>([]);
  const [availableScopes, setAvailableScopes] = useState<PermissionKey[]>([]);
  const [apiKeysLoading, setApiKeysLoading] = useState(false);
  const [apiKeysError, setApiKeysError] = useState<string | null>(null);
  const [keyName, setKeyName] = useState('');
  const [keyScopes, setKeyScopes] = useState<PermissionKey[]>([
    'crm:read',
    'projects:read',
    'finance:read',
  ]);
  const [keyExpiryDays, setKeyExpiryDays] = useState<string>('90');
  const [keyRateLimit, setKeyRateLimit] = useState<string>('60');
  const [keyAllowSensitive, setKeyAllowSensitive] = useState(false);
  const [issuingKey, setIssuingKey] = useState(false);
  const [revealedKey, setRevealedKey] = useState<{
    name: string;
    rawSecret: string;
  } | null>(null);
  const [pendingRevokeKeyId, setPendingRevokeKeyId] = useState<string | null>(null);
  const [revokingKeyId, setRevokingKeyId] = useState<string | null>(null);

  const canManageSettings = hasPermission('settings:manage');
  const canManageMembers = hasPermission('members:manage');
  const canReadAudit = hasPermission('audit:read');
  const isHrEnabled =
    state.modules.find((m) => m.id === 'hr')?.enabled !== false;
  const canWriteHr = hasPermission('hr:write') && isHrEnabled;

  const [activityPage, setActivityPage] = useState(1);
  const ACTIVITIES_PAGE_SIZE = 10;

  useEffect(() => {
    setActivityPage(1);
  }, [state.config.id]);

  useEffect(() => {
    if (canReadMembers && (tab === 'team' || tab === 'rbac')) {
      setGovLoading(true);
      setGovError(null);
      fetchGovernance()
        .then((data) => setGovernance(data))
        .catch((err) =>
          setGovError(
            err instanceof Error ? err.message : 'Unable to load workspace governance.',
          ),
        )
        .finally(() => setGovLoading(false));
    }
    if (tab === 'security') {
      setSessionsLoading(true);
      setSessionsError(null);
      fetchActiveSessions(sessionsPage, SESSIONS_PAGE_SIZE)
        .then((res) => {
          setActiveSessions(res.sessions);
          setSessionsTotal(res.total);
          setSessionsPage(res.page);
          setSessionsTotalPages(res.totalPages);
        })
        .catch((err) =>
          setSessionsError(
            err instanceof Error ? err.message : 'Unable to load active sessions.',
          ),
        )
        .finally(() => setSessionsLoading(false));
    }
    if (tab === 'apiKeys' && canManageSettings) {
      setApiKeysLoading(true);
      setApiKeysError(null);
      fetchApiKeys()
        .then((res) => {
          setApiKeys(res.apiKeys);
          setAvailableScopes(res.availableScopes);
          setKeyScopes((prev) => {
            const valid = prev.filter((s) => res.availableScopes.includes(s));
            return valid.length > 0
              ? valid
              : res.availableScopes.slice(0, Math.min(3, res.availableScopes.length));
          });
        })
        .catch((err) =>
          setApiKeysError(
            err instanceof Error ? err.message : 'Failed to load workspace API keys.',
          ),
        )
        .finally(() => setApiKeysLoading(false));
    }
  }, [
    tab,
    sessionsPage,
    state.config.id,
    canManageSettings,
    canReadMembers,
    fetchGovernance,
    fetchActiveSessions,
    fetchApiKeys,
  ]);

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setCreatingInvite(true);
    setGovError(null);
    try {
      const res = await createInvitation({
        email: inviteEmail.trim(),
        role: inviteRole,
        dataScope:
          inviteRole === 'owner' || inviteRole === 'admin'
            ? 'all'
            : inviteDataScope,
        createEmployee: canWriteHr && inviteCreateEmployee,
        employeeName:
          canWriteHr && inviteCreateEmployee && inviteEmpName.trim()
            ? inviteEmpName.trim()
            : undefined,
        employeeRoleTitle:
          canWriteHr && inviteCreateEmployee && inviteEmpJobTitle.trim()
            ? inviteEmpJobTitle.trim()
            : undefined,
        departmentId:
          canWriteHr && inviteCreateEmployee && inviteEmpDeptId
            ? inviteEmpDeptId
            : null,
        customRoleId:
          canWriteHr && inviteCreateEmployee && inviteEmpCustomRoleId
            ? inviteEmpCustomRoleId
            : null,
      });
      setGovernance(res.governance);
      const { origin, isDesktopLoopbackOnly } = await resolveShareableAppOrigin();
      const url = `${origin}/?invite=${encodeURIComponent(res.inviteToken)}`;
      setGeneratedInvite({
        email: res.inviteEmail,
        role: res.inviteRole,
        token: res.inviteToken,
        url,
        emailDelivered: res.emailDelivered,
        isDesktopLoopbackOnly,
      });
      setCreatedDirectSummary(null);
      setInviteEmail('');
      setInviteDataScope('all');
      setInviteEmpName('');
      setInviteEmpJobTitle('');
      setInviteEmpDeptId('');
      setInviteEmpCustomRoleId('');
    } catch (err) {
      setGovError(err instanceof Error ? err.message : 'Failed to create invite.');
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleGenerateDirectPassword = () => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$';
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    const pw = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
    setDirectPassword(pw);
    setShowDirectPassword(true);
  };

  const handleCreateDirectMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim() || directFullName.trim().length < 2) return;
    if (directPassword.length < 8) {
      setGovError(
        locale === 'fa'
          ? 'رمز عبور اولیه باید حداقل ۸ کاراکتر باشد.'
          : 'Initial password must be at least 8 characters.',
      );
      return;
    }
    setCreatingDirectMember(true);
    setGovError(null);
    try {
      const res = await createDirectMember({
        fullName: directFullName.trim(),
        email: inviteEmail.trim(),
        password: directPassword,
        role: inviteRole,
        dataScope:
          inviteRole === 'owner' || inviteRole === 'admin'
            ? 'all'
            : inviteDataScope,
        createEmployee: canWriteHr && inviteCreateEmployee,
        employeeRoleTitle:
          canWriteHr && inviteCreateEmployee && inviteEmpJobTitle.trim()
            ? inviteEmpJobTitle.trim()
            : undefined,
        departmentId:
          canWriteHr && inviteCreateEmployee && inviteEmpDeptId
            ? inviteEmpDeptId
            : null,
        customRoleId:
          canWriteHr && inviteCreateEmployee && inviteEmpCustomRoleId
            ? inviteEmpCustomRoleId
            : null,
      });
      setGovernance(res.governance);
      const { origin, isDesktopLoopbackOnly } = await resolveShareableAppOrigin();
      setCreatedDirectSummary({
        email: res.member.email,
        fullName: res.member.fullName,
        role: res.member.role,
        connectUrl: origin,
        isDesktopLoopbackOnly,
      });
      setGeneratedInvite(null);
      setDirectFullName('');
      setInviteEmail('');
      setInviteDataScope('all');
      setDirectPassword('');
      setShowDirectPassword(false);
      setInviteEmpJobTitle('');
      setInviteEmpDeptId('');
      setInviteEmpCustomRoleId('');
    } catch (err) {
      setGovError(
        err instanceof Error ? err.message : 'Failed to create team member account.',
      );
    } finally {
      setCreatingDirectMember(false);
    }
  };

  const handleSyncMemberToHr = async (membershipId: string) => {
    setSyncingMemberId(membershipId);
    setGovError(null);
    try {
      const next = await syncMemberToHr(membershipId);
      setGovernance(next);
    } catch (err) {
      setGovError(
        err instanceof Error ? err.message : 'Failed to create HR profile.',
      );
    } finally {
      setSyncingMemberId(null);
    }
  };

  const handleCopy = async (
    value: string,
    field:
      | 'url'
      | 'code'
      | 'directUrl'
      | 'resetUrl'
      | 'mcpEndpoint'
      | 'apiSecret'
      | 'mcpSnippet',
  ) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleIssueApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyName.trim()) return;
    setApiKeysError(null);
    if (keyScopes.length === 0) {
      setApiKeysError('Select at least one permission scope for this API key.');
      return;
    }
    setIssuingKey(true);
    try {
      const rateNum = Math.max(1, Math.min(300, Number(keyRateLimit) || 60));
      const expiresNum =
        keyExpiryDays === 'never' ? null : Number(keyExpiryDays) || 90;
      const result = await createApiKey({
        name: keyName.trim(),
        scopes: keyScopes,
        expiresInDays: expiresNum,
        rateLimitPerMin: rateNum,
        allowSensitiveActions: keyAllowSensitive,
      });
      setApiKeys((prev) => [result.apiKey, ...prev]);
      setRevealedKey({
        name: result.apiKey.name,
        rawSecret: result.rawSecret,
      });
      setKeyName('');
      setKeyAllowSensitive(false);
    } catch (err) {
      setApiKeysError(
        err instanceof Error ? err.message : 'Failed to issue API key.',
      );
    } finally {
      setIssuingKey(false);
    }
  };

  const handleConfirmRevokeKey = async (keyId: string) => {
    setRevokingKeyId(keyId);
    setApiKeysError(null);
    try {
      const next = await revokeApiKey(keyId);
      setApiKeys(next);
      setPendingRevokeKeyId(null);
    } catch (err) {
      setApiKeysError(
        err instanceof Error ? err.message : 'Failed to revoke API key.',
      );
    } finally {
      setRevokingKeyId(null);
    }
  };

  const markMemberSaved = (membershipId: string) => {
    setSavedMemberId(membershipId);
    window.setTimeout(() => {
      setSavedMemberId((prev) => (prev === membershipId ? null : prev));
    }, 2000);
  };

  const openEditMemberModal = (member: WorkspaceMemberRecord) => {
    setGovError(null);
    setEditingMember(member);
    setEditMemberName(member.fullName);
    setEditMemberRole(member.role);
    setEditMemberDataScope(
      member.role === 'owner' || member.role === 'admin'
        ? 'all'
        : member.dataScope === 'own'
          ? 'own'
          : member.dataScope === 'department'
            ? 'department'
            : 'all',
    );
    setEditMemberStatus(member.status);
    setEditMemberJobTitle(
      member.hrEmployee ? pickText(member.hrEmployee.role, locale) : '',
    );
    setEditMemberDeptId(member.hrEmployee?.departmentId ?? '');
    setEditMemberCustomRoleId(member.hrEmployee?.customRoleId ?? '');
  };

  const handleSaveEditMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    setSavingEditMember(true);
    setGovError(null);
    try {
      const isSelfRow = editingMember.userId === user?.id;
      const isPrivileged =
        editMemberRole === 'owner' || editMemberRole === 'admin';
      const next = await updateMember(editingMember.membershipId, {
        fullName: editMemberName.trim() || undefined,
        role: editMemberRole,
        dataScope: isPrivileged ? 'all' : editMemberDataScope,
        status: isSelfRow ? editingMember.status : editMemberStatus,
        ...(canWriteHr
          ? {
              employeeRoleTitle: editMemberJobTitle.trim() || undefined,
              departmentId: editMemberDeptId || null,
              customRoleId: editMemberCustomRoleId || null,
            }
          : {}),
      });
      setGovernance(next);
      markMemberSaved(editingMember.membershipId);
      setEditingMember(null);
    } catch (err) {
      setGovError(
        err instanceof Error ? err.message : 'Failed to update team member.',
      );
    } finally {
      setSavingEditMember(false);
    }
  };

  const handleRoleChange = async (membershipId: string, role: WorkspaceRole) => {
    setGovError(null);
    setSavingMemberId(membershipId);
    try {
      const next = await updateMember(membershipId, { role });
      setGovernance(next);
      markMemberSaved(membershipId);
    } catch (err) {
      setGovError(err instanceof Error ? err.message : 'Failed to update role.');
    } finally {
      setSavingMemberId(null);
    }
  };

  const handleDataScopeChange = async (
    membershipId: string,
    dataScope: DataVisibilityScope,
  ) => {
    setGovError(null);
    setSavingMemberId(membershipId);
    try {
      const next = await updateMember(membershipId, { dataScope });
      setGovernance(next);
      markMemberSaved(membershipId);
    } catch (err) {
      setGovError(
        err instanceof Error ? err.message : 'Failed to update data scope.',
      );
    } finally {
      setSavingMemberId(null);
    }
  };

  const handleInvitationDataScopeChange = async (
    invitationId: string,
    dataScope: DataVisibilityScope,
  ) => {
    setGovError(null);
    try {
      const next = await updateInvitation(invitationId, { dataScope });
      setGovernance(next);
    } catch (err) {
      setGovError(
        err instanceof Error
          ? err.message
          : 'Failed to update invitation data scope.',
      );
    }
  };

  const handleStatusToggle = async (
    membershipId: string,
    currentStatus: 'active' | 'suspended',
  ) => {
    setGovError(null);
    setSavingMemberId(membershipId);
    try {
      const next = await updateMember(membershipId, {
        status: currentStatus === 'active' ? 'suspended' : 'active',
      });
      setGovernance(next);
      markMemberSaved(membershipId);
    } catch (err) {
      setGovError(err instanceof Error ? err.message : 'Failed to update status.');
    } finally {
      setSavingMemberId(null);
    }
  };

  const handleRemoveMember = async (membershipId: string) => {
    setGovError(null);
    try {
      const next = await removeMember(membershipId);
      setGovernance(next);
    } catch (err) {
      setGovError(err instanceof Error ? err.message : 'Failed to remove member.');
    } finally {
      setPendingRemoveMember(null);
    }
  };

  const handleRevokeInvite = async (invitationId: string) => {
    setGovError(null);
    try {
      const next = await revokeInvitation(invitationId);
      setGovernance(next);
    } catch (err) {
      setGovError(err instanceof Error ? err.message : 'Failed to revoke invite.');
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    setSessionBusyId(sessionId);
    setSessionsError(null);
    try {
      const res = await revokeSessionById(sessionId, sessionsPage, SESSIONS_PAGE_SIZE);
      setActiveSessions(res.sessions);
      setSessionsTotal(res.total);
      setSessionsPage(res.page);
      setSessionsTotalPages(res.totalPages);
    } catch (err) {
      setSessionsError(
        err instanceof Error ? err.message : 'Failed to revoke session.',
      );
    } finally {
      setSessionBusyId(null);
    }
  };

  const handleRevokeOtherSessions = async () => {
    setRevokingOthers(true);
    setSessionsError(null);
    try {
      const res = await revokeOtherSessions();
      setActiveSessions(res.sessions);
      setSessionsTotal(res.total);
      setSessionsPage(res.page);
      setSessionsTotalPages(res.totalPages);
    } catch (err) {
      setSessionsError(
        err instanceof Error ? err.message : 'Failed to revoke other sessions.',
      );
    } finally {
      setRevokingOthers(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwSuccess(null);

    if (newPassword.length < 8) {
      setPwError(t(locale, 'errPasswordTooShort'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError(t(locale, 'errPasswordMismatch'));
      return;
    }

    setPwBusy(true);
    try {
      const res = await changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: revokeOthersOnPwChange,
      });
      setActiveSessions(res.sessions);
      setSessionsTotal(res.total);
      setSessionsPage(res.page);
      setSessionsTotalPages(res.totalPages);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwSuccess(t(locale, 'noticePasswordUpdated'));
    } catch (err) {
      setPwError(
        err instanceof Error ? err.message : 'Failed to update password.',
      );
    } finally {
      setPwBusy(false);
    }
  };

  const handleGdprExport = async () => {
    if (!authToken) return;
    setGdprExporting(true);
    setGdprError(null);
    setGdprNotice(null);
    try {
      const payload = await apiDownloadGdprExport(authToken);
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `brandyar-gdpr-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
      setGdprNotice(
        locale === 'fa'
          ? 'آرشیو اطلاعات کاربری شما (مطابق GDPR) دانلود شد.'
          : 'Your personal GDPR data archive (JSON) has been downloaded.',
      );
    } catch (err) {
      setGdprError(
        err instanceof Error
          ? err.message
          : locale === 'fa'
            ? 'دریافت خروجی GDPR ناموفق بود.'
            : 'Failed to export GDPR personal data.',
      );
    } finally {
      setGdprExporting(false);
    }
  };

  const handleGdprDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setDeleteError(null);
    if (deleteConfirmation.trim().toUpperCase() !== 'DELETE') {
      setDeleteError(
        locale === 'fa'
          ? 'برای تایید حذف دائمی، عبارت DELETE را دقیقاً به انگلیسی وارد کنید.'
          : 'Type DELETE in uppercase to confirm permanent account deletion.',
      );
      return;
    }
    if (!deletePassword) {
      setDeleteError(
        locale === 'fa'
          ? 'وارد کردن رمز عبور فعلی الزامی است.'
          : 'Your current password is required.',
      );
      return;
    }
    setDeleteBusy(true);
    try {
      await apiDeleteAccountGdpr(authToken, deletePassword, 'DELETE');
      await logout();
    } catch (err) {
      setDeleteError(
        err instanceof Error
          ? err.message
          : locale === 'fa'
            ? 'حذف حساب کاربری ناموفق بود.'
            : 'Unable to delete account.',
      );
      setDeleteBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <h2 className="font-display text-[20px] font-semibold text-[#1d1d1f] tracking-tight dark:text-[#f5f5f7]">
        {t(
          locale,
          (
            {
              general: 'settingsGeneral',
              billing: 'settingsBilling',
              customization: 'settingsCustomization',
              apiKeys: 'settingsApiKeys',
              team: 'settingsTeam',
              security: 'settingsSecurity',
              rbac: 'settingsRbac',
              audit: 'settingsAudit',
            } as const
          )[tab],
        )}
      </h2>

      {govError && (
        <div className="p-3.5 text-[13px] text-rose-700 bg-rose-50 border border-rose-200 rounded-[14px] dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30">
          {translateError(locale, govError)}
        </div>
      )}

      {tab === 'billing' && <BillingPlansPanel />}

      {tab === 'general' && (
        <div className="space-y-6">
          <GeneralSettingsPanel />
          <DesktopEditionPanel />
        </div>
      )}

      {tab === 'team' && (
        <div className="space-y-6">
          {/* Zero-SMTP Invite Link & Direct Member Provisioning */}
          {canManageMembers && (
            <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 space-y-4 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="font-display text-[17px] font-semibold text-[#1d1d1f] flex items-center gap-2 dark:text-[#f5f5f7]">
                    <UserPlus className="h-4.5 w-4.5 text-[#0071e3] dark:text-[#2997ff]" />
                    <span>
                      {teamOnboardingMode === 'invite'
                        ? t(locale, 'inviteComposerTitle')
                        : locale === 'fa'
                          ? 'ساخت مستقیم حساب عضو با رمز عبور'
                          : 'Create Team Member Directly'}
                    </span>
                  </h3>
                  <p className="text-[13px] text-[#6e6e73] mt-1 dark:text-[#a1a1a6]">
                    {teamOnboardingMode === 'invite'
                      ? t(locale, 'inviteComposerDesc')
                      : locale === 'fa'
                        ? 'حساب همکار و رمز عبور اولیه را مستقیماً بسازید تا از سیستم خودش با اتصال به میزبان وارد شود.'
                        : 'Provision a teammate email and initial password immediately so they can sign in right away.'}
                  </p>
                </div>

                <div className="inline-flex p-1 bg-[#f5f5f7] rounded-full self-start shrink-0 dark:bg-[#2c2c2e]">
                  <button
                    type="button"
                    onClick={() => {
                      setTeamOnboardingMode('invite');
                      setGovError(null);
                    }}
                    className={`px-3.5 py-1.5 text-[12px] font-medium rounded-full transition-all whitespace-nowrap shrink-0 ${
                      teamOnboardingMode === 'invite'
                        ? 'bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                        : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                    }`}
                  >
                    {locale === 'fa' ? 'لینک دعوت' : 'Invite Link'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTeamOnboardingMode('direct');
                      setGovError(null);
                    }}
                    className={`px-3.5 py-1.5 text-[12px] font-medium rounded-full transition-all whitespace-nowrap shrink-0 ${
                      teamOnboardingMode === 'direct'
                        ? 'bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                        : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                    }`}
                  >
                    {locale === 'fa' ? 'ساخت مستقیم با رمز' : 'Direct Account'}
                  </button>
                </div>
              </div>

              <form
                onSubmit={
                  teamOnboardingMode === 'invite'
                    ? handleCreateInvite
                    : (e) => void handleCreateDirectMember(e)
                }
                className="space-y-3.5"
              >
                {teamOnboardingMode === 'invite' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <input
                      required
                      type="email"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      placeholder="teammate@company.com"
                      dir="ltr"
                      className="sm:col-span-4 px-4 py-2.5 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                    />
                    <select
                      value={inviteRole}
                      onChange={(e) => {
                        const nextRole = e.target.value as WorkspaceRole;
                        setInviteRole(nextRole);
                        if (nextRole === 'owner' || nextRole === 'admin') {
                          setInviteDataScope('all');
                        }
                      }}
                      className="sm:col-span-2 px-3.5 py-2.5 text-[13px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                    >
                      {ALL_ROLES.filter(
                        (r) => user?.role === 'owner' || r !== 'owner',
                      ).map((role) => (
                        <option key={role} value={role}>
                          {tRoleName(locale, role)}
                        </option>
                      ))}
                    </select>
                    <select
                      value={
                        inviteRole === 'owner' || inviteRole === 'admin'
                          ? 'all'
                          : inviteDataScope
                      }
                      disabled={inviteRole === 'owner' || inviteRole === 'admin'}
                      onChange={(e) =>
                        setInviteDataScope(e.target.value as DataVisibilityScope)
                      }
                      aria-label={
                        locale === 'fa' ? 'محدوده مشاهده داده' : 'Data visibility scope'
                      }
                      className="sm:col-span-3 px-3.5 py-2.5 text-[13px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors disabled:opacity-60 dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                    >
                      <option value="all">
                        {locale === 'fa' ? 'کل سازمان' : 'All workspace'}
                      </option>
                      <option value="department">
                        {locale === 'fa' ? 'دپارتمان خودش' : 'Own department'}
                      </option>
                      <option value="own">
                        {locale === 'fa' ? 'فقط اطلاعات خودش' : 'Own records only'}
                      </option>
                    </select>
                    <button
                      type="submit"
                      disabled={creatingInvite}
                      className="sm:col-span-3 px-4 py-2.5 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60 whitespace-nowrap"
                    >
                      {creatingInvite
                        ? t(locale, 'generatingInvite')
                        : t(locale, 'generateInviteBtn')}
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <input
                      required
                      type="text"
                      value={directFullName}
                      onChange={(e) => setDirectFullName(e.target.value)}
                      placeholder={
                        locale === 'fa' ? 'نام و نام خانوادگی' : 'Full name'
                      }
                      className="sm:col-span-3 px-4 py-2.5 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                    />
                    <input
                      required
                      type="email"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      placeholder="teammate@company.com"
                      dir="ltr"
                      className="sm:col-span-3 px-4 py-2.5 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                    />
                    <div className="sm:col-span-3 relative flex items-center">
                      <input
                        required
                        type={showDirectPassword ? 'text' : 'password'}
                        minLength={8}
                        value={directPassword}
                        onChange={(e) => setDirectPassword(e.target.value)}
                        placeholder={
                          locale === 'fa' ? 'رمز عبور (حداقل ۸)' : 'Password (min 8)'
                        }
                        dir="ltr"
                        className="w-full ps-4 pe-24 py-2.5 text-[13px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                      />
                      <div className="absolute right-2 flex items-center gap-1">
                        <button
                          type="button"
                          onClick={handleGenerateDirectPassword}
                          className="px-2 py-1 text-[11px] font-medium text-[#0066cc] hover:bg-[#0071e3]/10 rounded-full whitespace-nowrap dark:text-[#2997ff]"
                        >
                          {locale === 'fa' ? 'تولید' : 'Gen'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowDirectPassword((v) => !v)}
                          aria-label={
                            showDirectPassword ? 'Hide password' : 'Show password'
                          }
                          className="p-1 text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                        >
                          {showDirectPassword ? (
                            <EyeOff className="h-3.5 w-3.5" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                    <select
                      value={inviteRole}
                      onChange={(e) => {
                        const nextRole = e.target.value as WorkspaceRole;
                        setInviteRole(nextRole);
                        if (nextRole === 'owner' || nextRole === 'admin') {
                          setInviteDataScope('all');
                        }
                      }}
                      className="sm:col-span-3 px-4 py-2.5 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                    >
                      {ALL_ROLES.filter(
                        (r) => user?.role === 'owner' || r !== 'owner',
                      ).map((role) => (
                        <option key={role} value={role}>
                          {tRoleName(locale, role)}
                        </option>
                      ))}
                    </select>
                    <div className="sm:col-span-12 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span className="text-[12.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          {locale === 'fa' ? 'محدوده مشاهده داده:' : 'Data visibility:'}
                        </span>
                        <select
                          value={
                            inviteRole === 'owner' || inviteRole === 'admin'
                              ? 'all'
                              : inviteDataScope
                          }
                          disabled={inviteRole === 'owner' || inviteRole === 'admin'}
                          onChange={(e) =>
                            setInviteDataScope(e.target.value as DataVisibilityScope)
                          }
                          className="px-3.5 py-1.5 text-[12.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                        >
                          <option value="all">
                            {locale === 'fa' ? 'کل سازمان' : 'All workspace'}
                          </option>
                          <option value="department">
                            {locale === 'fa' ? 'دپارتمان خودش' : 'Own department'}
                          </option>
                          <option value="own">
                            {locale === 'fa' ? 'فقط اطلاعات خودش' : 'Own records only'}
                          </option>
                        </select>
                      </div>
                      <button
                        type="submit"
                        disabled={creatingDirectMember}
                        className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60 whitespace-nowrap"
                      >
                        {creatingDirectMember
                          ? locale === 'fa'
                            ? 'در حال ساخت...'
                            : 'Creating...'
                          : locale === 'fa'
                            ? 'ساخت و افزودن'
                            : 'Create & Add'}
                      </button>
                    </div>
                  </div>
                )}

                {canWriteHr && (
                  <div className="p-3.5 bg-[#f5f5f7]/70 border border-[#d2d2d7]/70 rounded-[16px] space-y-3 dark:bg-[#2c2c2e]/70 dark:border-[#38383a]/70">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={inviteCreateEmployee}
                        onChange={(e) => setInviteCreateEmployee(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded accent-[#0071e3]"
                      />
                      <div className="space-y-0.5">
                        <div className="text-[13px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {t(locale, 'teamInviteSyncHrLabel')}
                        </div>
                        <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          {t(locale, 'teamInviteSyncHrHint')}
                        </div>
                      </div>
                    </label>

                    {inviteCreateEmployee && (
                      <div
                        className={`grid grid-cols-1 sm:grid-cols-2 ${
                          teamOnboardingMode === 'invite'
                            ? 'lg:grid-cols-4'
                            : 'lg:grid-cols-3'
                        } gap-2.5 ps-6`}
                      >
                        {teamOnboardingMode === 'invite' && (
                          <input
                            type="text"
                            value={inviteEmpName}
                            onChange={(e) => setInviteEmpName(e.target.value)}
                            placeholder={t(locale, 'teamInviteFullNamePh')}
                            className="px-3.5 py-2 text-[12.5px] text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                          />
                        )}
                        <input
                          type="text"
                          value={inviteEmpJobTitle}
                          onChange={(e) => setInviteEmpJobTitle(e.target.value)}
                          placeholder={t(locale, 'teamInviteJobTitlePh')}
                          className="px-3.5 py-2 text-[12.5px] text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                        />
                        <select
                          value={inviteEmpDeptId}
                          onChange={(e) => setInviteEmpDeptId(e.target.value)}
                          className="px-3.5 py-2 text-[12.5px] text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                        >
                          <option value="">
                            {t(locale, 'hrSelectDepartmentLabel')}
                          </option>
                          {(state.hrDepartments ?? []).map((dept) => (
                            <option key={dept.id} value={dept.id}>
                              {pickText(dept.name, locale)} ({dept.code})
                            </option>
                          ))}
                        </select>
                        <select
                          value={inviteEmpCustomRoleId}
                          onChange={(e) => setInviteEmpCustomRoleId(e.target.value)}
                          className="px-3.5 py-2 text-[12.5px] text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                        >
                          <option value="">
                            {t(locale, 'hrNoCustomRoleOption')}
                          </option>
                          {(state.hrCustomRoles ?? []).map((cr) => (
                            <option key={cr.id} value={cr.id}>
                              {pickText(cr.name, locale)}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                )}
              </form>

              {createdDirectSummary && (
                <div className="p-4 bg-[#f5f5f7] border border-[#d2d2d7] rounded-[14px] space-y-2.5 dark:bg-[#2c2c2e] dark:border-[#38383a]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[13px] font-medium text-[#1d1d1f] flex flex-wrap items-center gap-2 dark:text-[#f5f5f7]">
                      <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      <span>
                        {locale === 'fa'
                          ? `حساب ${createdDirectSummary.fullName} (${createdDirectSummary.email}) آماده ورود است.`
                          : `Account ready for ${createdDirectSummary.fullName} (${createdDirectSummary.email}).`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCreatedDirectSummary(null)}
                      className="text-[12px] text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                    >
                      {t(locale, 'close')}
                    </button>
                  </div>
                  {publicPlatformConfig?.isDesktop && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <input
                        readOnly
                        value={createdDirectSummary.connectUrl}
                        dir="ltr"
                        className="flex-1 px-4 py-1.5 text-[12px] font-mono bg-white border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:outline-none dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(createdDirectSummary.connectUrl, 'directUrl')
                        }
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-1.5 text-[12px] font-medium text-white bg-[#1d1d1f] rounded-full hover:bg-black whitespace-nowrap dark:text-[#1d1d1f] dark:bg-[#f5f5f7] dark:hover:bg-white"
                      >
                        {copiedField === 'directUrl' ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {copiedField === 'directUrl'
                            ? t(locale, 'copied')
                            : locale === 'fa'
                              ? 'کپی آدرس اتصال میزبان'
                              : 'Copy Host URL'}
                        </span>
                      </button>
                    </div>
                  )}
                  {createdDirectSummary.isDesktopLoopbackOnly && (
                    <p className="text-[12px] text-amber-800 dark:text-amber-300">
                      {locale === 'fa'
                        ? 'برای ورود همکار از سیستم دیگر، حالت «شبکه داخلی (LAN)» را در تنظیمات عمومی ← نسخه دسکتاپ روشن کنید.'
                        : 'Enable Office Network (LAN) under General Settings → Desktop Edition so this teammate can connect from another computer.'}
                    </p>
                  )}
                </div>
              )}

              {generatedInvite && (
                <div className="p-4 bg-[#f5f5f7] border border-[#d2d2d7] rounded-[14px] space-y-3 dark:bg-[#2c2c2e] dark:border-[#38383a]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[13px] font-medium text-[#1d1d1f] flex flex-wrap items-center gap-2 dark:text-[#f5f5f7]">
                      <Link2 className="h-4 w-4 text-[#0071e3] dark:text-[#2997ff]" />
                      <span>
                        {t(locale, 'inviteReadyPrefix')} ({generatedInvite.email})
                      </span>
                      {generatedInvite.emailDelivered && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full dark:text-emerald-400 dark:bg-emerald-500/15 dark:border-emerald-500/30">
                          <MailCheck className="h-3 w-3" />
                          <span>{t(locale, 'hrInviteEmailSentTag')}</span>
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setGeneratedInvite(null)}
                      className="text-[12px] text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                    >
                      {t(locale, 'close')}
                    </button>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      readOnly
                      value={generatedInvite.url}
                      dir="ltr"
                      className="flex-1 px-4 py-2 text-[12px] font-mono bg-white border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopy(generatedInvite.url, 'url')}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-[12.5px] font-medium text-white bg-[#1d1d1f] rounded-full hover:bg-black whitespace-nowrap dark:text-[#1d1d1f] dark:bg-[#f5f5f7] dark:hover:bg-white"
                    >
                      {copiedField === 'url' ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {copiedField === 'url'
                          ? t(locale, 'copied')
                          : t(locale, 'copyFullLink')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopy(generatedInvite.token, 'code')}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-[12.5px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] whitespace-nowrap dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366]"
                    >
                      {copiedField === 'code'
                        ? t(locale, 'codeCopied')
                        : t(locale, 'copyCodeOnly')}
                    </button>
                  </div>

                  {generatedInvite.isDesktopLoopbackOnly && (
                    <p className="text-[12px] text-amber-800 dark:text-amber-300">
                      {locale === 'fa'
                        ? 'حالت شبکه داخلی (LAN) روی این دستگاه خاموش است و لینک با 127.0.0.1 ساخته شد. برای دعوت همکار از کامپیوتر دیگر، ابتدا شبکه داخلی را در تنظیمات عمومی ← نسخه دسکتاپ فعال کنید.'
                        : 'LAN sharing is currently off, so this link uses 127.0.0.1. Enable Office Network (LAN) in General Settings → Desktop Edition first to invite teammates on other PCs.'}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Issued One-Time Password Reset Link Banner */}
          {generatedReset && (
            <div className="p-4 bg-[#f5f5f7] border border-[#d2d2d7] rounded-[18px] space-y-2.5 dark:bg-[#2c2c2e] dark:border-[#38383a]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[13px] font-medium text-[#1d1d1f] flex items-center gap-2 dark:text-[#f5f5f7]">
                  <KeyRound className="h-4 w-4 text-[#0071e3] dark:text-[#2997ff]" />
                  <span>
                    {t(locale, 'resetLinkReadyPrefix')} ({generatedReset.fullName} · {generatedReset.email})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setGeneratedReset(null)}
                  className="text-[12px] text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                >
                  {t(locale, 'close')}
                </button>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  readOnly
                  value={generatedReset.url}
                  dir="ltr"
                  className="flex-1 px-4 py-2 text-[12px] font-mono bg-white border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
                />
                <button
                  type="button"
                  onClick={() => void handleCopy(generatedReset.url, 'resetUrl')}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-[12.5px] font-medium text-white bg-[#1d1d1f] rounded-full hover:bg-black whitespace-nowrap dark:text-[#1d1d1f] dark:bg-[#f5f5f7] dark:hover:bg-white"
                >
                  {copiedField === 'resetUrl' ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {copiedField === 'resetUrl' ? t(locale, 'copied') : t(locale, 'copyFullLink')}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Workspace Members Table */}
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="px-6 py-4 border-b border-[#f5f5f7] flex items-center justify-between dark:border-[#2c2c2e]">
              <div>
                <h3 className="font-display text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'workspaceMembersTitle')}
                </h3>
                {governance?.organization && (
                  <p className="text-[12px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                    {t(locale, 'organizationPrefix')}{' '}
                    {pickText(governance.organization.name, locale)}
                  </p>
                )}
              </div>
              <span className="text-[12px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                {governance?.members.length ?? 0}{' '}
                {t(locale, 'membersCountLabel')}
              </span>
            </div>

            {govLoading && !governance ? (
              <div className="p-6 text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {t(locale, 'loadingMembers')}
              </div>
            ) : (
              <ResponsiveDataView
                items={governance?.members ?? []}
                keyExtractor={(m) => m.membershipId}
                mobileListClassName="p-3 space-y-2.5 bg-[#fbfbfd]/50 dark:bg-[#161618]"
                renderDesktopTable={() => (
                  <div className="overflow-x-auto">
                    <table className="w-full text-[13px]">
                      <thead>
                        <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                          <th className="text-start font-medium px-6 py-3">
                            {t(locale, 'memberColHeader')}
                          </th>
                          <th className="text-start font-medium px-4 py-3">
                            {t(locale, 'rbacRoleColHeader')}
                          </th>
                          <th className="text-start font-medium px-4 py-3">
                            {locale === 'fa' ? 'محدوده داده' : 'Data Scope'}
                          </th>
                          <th className="text-start font-medium px-4 py-3">
                            {t(locale, 'teamHrProfileCol')}
                          </th>
                          <th className="text-start font-medium px-4 py-3">
                            {t(locale, 'status')}
                          </th>
                          <th className="text-start font-medium px-4 py-3">
                            {t(locale, 'joinedColHeader')}
                          </th>
                          {canManageMembers && (
                            <th className="text-end font-medium px-6 py-3">
                              {t(locale, 'actions')}
                            </th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                        {(governance?.members ?? []).map((m) => {
                          const isSelf = m.userId === user?.id;
                          const canEditRow =
                            canManageMembers &&
                            (user?.role === 'owner' || m.role !== 'owner');
                          const isPrivilegedRole =
                            m.role === 'owner' || m.role === 'admin';
                          const effectiveScope: DataVisibilityScope =
                            m.effectiveDataScope ??
                            (isPrivilegedRole
                              ? 'all'
                              : m.dataScope === 'own' ||
                                  m.hrEmployee?.customRoleDataScope === 'own'
                                ? 'own'
                                : m.dataScope === 'department' ||
                                    m.hrEmployee?.customRoleDataScope === 'department'
                                  ? 'department'
                                  : 'all');
                          const restrictedByCustomRole =
                            !isPrivilegedRole &&
                            ((m.dataScope !== 'own' &&
                              m.hrEmployee?.customRoleDataScope === 'own') ||
                              (m.dataScope === 'all' &&
                                m.hrEmployee?.customRoleDataScope === 'department'));
                          return (
                            <tr key={m.membershipId} className="hover:bg-[#f5f5f7]/60 dark:hover:bg-[#2c2c2e]/60">
                              <td className="px-6 py-3.5">
                                <div className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                                  {m.fullName}
                                  {isSelf && (
                                    <span className="text-[11.5px] text-[#0066cc] ms-2 dark:text-[#2997ff]">
                                      ({t(locale, 'youLabel')})
                                    </span>
                                  )}
                                </div>
                                <div className="text-[12px] text-[#6e6e73] font-mono dark:text-[#a1a1a6]">
                                  {m.email}
                                </div>
                              </td>
                              <td className="px-4 py-3.5">
                                {canEditRow ? (
                                  <select
                                    value={m.role}
                                    onChange={(e) =>
                                      void handleRoleChange(
                                        m.membershipId,
                                        e.target.value as WorkspaceRole,
                                      )
                                    }
                                    className="px-3 py-1 text-[12.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] transition-colors dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
                                  >
                                    {ALL_ROLES.filter(
                                      (r) => user?.role === 'owner' || r !== 'owner',
                                    ).map((r) => (
                                      <option key={r} value={r}>
                                        {tRoleName(locale, r)}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <span className="text-[#1d1d1f] dark:text-[#f5f5f7]">
                                    {tRoleName(locale, m.role)}
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3.5">
                                {isPrivilegedRole ? (
                                  <div className="space-y-0.5">
                                    <span className="text-[12px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                                      {locale === 'fa' ? 'کل سازمان' : 'All workspace'}
                                    </span>
                                    {canEditRow && (
                                      <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                                        {locale === 'fa'
                                          ? 'مدیر سیستم دسترسی کامل دارد'
                                          : 'Admins always have full access'}
                                      </div>
                                    )}
                                  </div>
                                ) : canEditRow ? (
                                  <div className="space-y-1">
                                    <div className="flex items-center gap-1.5">
                                      <select
                                        disabled={savingMemberId === m.membershipId}
                                        value={
                                          m.dataScope === 'own'
                                            ? 'own'
                                            : m.dataScope === 'department'
                                              ? 'department'
                                              : 'all'
                                        }
                                        onChange={(e) =>
                                          void handleDataScopeChange(
                                            m.membershipId,
                                            e.target.value as DataVisibilityScope,
                                          )
                                        }
                                        className="px-3 py-1 text-[12px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] transition-colors disabled:opacity-50 dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
                                      >
                                        <option value="all">
                                          {locale === 'fa'
                                            ? 'کل سازمان'
                                            : 'All workspace'}
                                        </option>
                                        <option value="department">
                                          {locale === 'fa'
                                            ? 'دپارتمان خودش'
                                            : 'Own department'}
                                        </option>
                                        <option value="own">
                                          {locale === 'fa'
                                            ? 'فقط اطلاعات خودش'
                                            : 'Own records only'}
                                        </option>
                                      </select>
                                      {savedMemberId === m.membershipId && (
                                        <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 dark:text-emerald-400" />
                                      )}
                                    </div>
                                    {restrictedByCustomRole && (
                                      <div className="text-[11px] text-amber-700 dark:text-amber-400">
                                        {m.hrEmployee?.customRoleDataScope === 'department'
                                          ? locale === 'fa'
                                            ? 'محدود به دپارتمان (از نقش سفارشی)'
                                            : 'Department-only via custom role'
                                          : locale === 'fa'
                                            ? 'محدود به خودش (از نقش سفارشی)'
                                            : 'Own-only via custom role'}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <span
                                    className={`text-[12px] ${
                                      effectiveScope === 'own'
                                        ? 'text-amber-700 font-medium dark:text-amber-400'
                                        : effectiveScope === 'department'
                                          ? 'text-[#0066cc] font-medium dark:text-[#2997ff]'
                                          : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                                    }`}
                                  >
                                    {effectiveScope === 'own'
                                      ? locale === 'fa'
                                        ? 'فقط اطلاعات خودش'
                                        : 'Own records only'
                                      : effectiveScope === 'department'
                                        ? locale === 'fa'
                                          ? 'دپارتمان خودش'
                                          : 'Own department'
                                        : locale === 'fa'
                                          ? 'کل سازمان'
                                          : 'All workspace'}
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3.5">
                                {m.hrEmployee ? (
                                  <div className="space-y-0.5">
                                    <div className="text-[12.5px] font-medium text-[#1d1d1f] flex items-center gap-1.5 dark:text-[#f5f5f7]">
                                      <span>{pickText(m.hrEmployee.role, locale)}</span>
                                      {m.hrEmployee.employeeCode && (
                                        <span className="text-[10.5px] font-mono text-[#6e6e73] bg-[#f5f5f7] px-1.5 py-0.5 rounded dark:text-[#a1a1a6] dark:bg-[#2c2c2e]">
                                          {m.hrEmployee.employeeCode}
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11.5px] text-[#6e6e73] flex flex-wrap items-center gap-1.5 dark:text-[#a1a1a6]">
                                      <span>
                                        {pickText(m.hrEmployee.department, locale)}
                                      </span>
                                      {m.hrEmployee.customRoleName ? (
                                        <span className="text-[#0071e3] font-medium dark:text-[#2997ff]">
                                          · {pickText(m.hrEmployee.customRoleName, locale)}
                                        </span>
                                      ) : m.hrEmployee.customPermissionsCount > 0 ? (
                                        <span className="text-indigo-700 font-medium dark:text-indigo-400">
                                          · {m.hrEmployee.customPermissionsCount}{' '}
                                          {t(locale, 'hrPermissionsCountSuffix')}
                                        </span>
                                      ) : null}
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-[12px] text-[#86868b] dark:text-[#8e8e93]">
                                      {t(locale, 'teamNoHrProfileLabel')}
                                    </span>
                                    {canWriteHr && (
                                      <button
                                        type="button"
                                        disabled={syncingMemberId === m.membershipId}
                                        onClick={() =>
                                          void handleSyncMemberToHr(m.membershipId)
                                        }
                                        className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11.5px] font-medium text-[#0071e3] bg-[#0071e3]/10 rounded-full hover:bg-[#0071e3]/15 disabled:opacity-50 dark:text-[#2997ff]"
                                      >
                                        <UserPlus className="w-3 h-3" />
                                        <span>
                                          {syncingMemberId === m.membershipId
                                            ? t(locale, 'teamSyncingToHrBtn')
                                            : t(locale, 'teamSyncToHrBtn')}
                                        </span>
                                      </button>
                                    )}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3.5">
                                <span
                                  className={
                                    m.status === 'active'
                                      ? 'text-emerald-700 font-medium dark:text-emerald-400'
                                      : 'text-rose-700 font-medium dark:text-rose-400'
                                  }
                                >
                                  {m.status === 'active'
                                    ? t(locale, 'active')
                                    : t(locale, 'suspended')}
                                </span>
                              </td>
                              <td className="px-4 py-3.5 text-[#6e6e73] tabular-nums whitespace-nowrap dark:text-[#a1a1a6]">
                                {formatDate(m.joinedAt, calendar, locale)}
                              </td>
                              {canManageMembers && (
                                <td className="px-6 py-3.5 text-end whitespace-nowrap">
                                  {canEditRow && (
                                    <div className="inline-flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => openEditMemberModal(m)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                                      >
                                        <Edit3 className="h-3 w-3" />
                                        <span>{locale === 'fa' ? 'ویرایش' : 'Edit'}</span>
                                      </button>
                                      {!isSelf && (
                                        <>
                                          <button
                                            type="button"
                                            disabled={issuingResetId === m.membershipId}
                                            onClick={async () => {
                                              setIssuingResetId(m.membershipId);
                                              setGovError(null);
                                              try {
                                                const res = await issueMemberResetLink(m.membershipId);
                                                const { origin } = await resolveShareableAppOrigin();
                                                setGeneratedReset({
                                                  email: res.email,
                                                  fullName: res.fullName,
                                                  url: `${origin}/?reset=${encodeURIComponent(res.resetToken)}`,
                                                  expiresAt: res.expiresAt,
                                                });
                                              } catch (err) {
                                                setGovError(
                                                  err instanceof Error
                                                    ? err.message
                                                    : 'Failed to issue password reset link.',
                                                );
                                              } finally {
                                                setIssuingResetId(null);
                                              }
                                            }}
                                            className="text-[12px] font-medium text-[#424245] hover:text-[#0066cc] hover:underline disabled:opacity-50 dark:text-[#d1d1d6] dark:hover:text-[#2997ff]"
                                          >
                                            {t(locale, 'resetLinkBtn')}
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              void handleStatusToggle(
                                                m.membershipId,
                                                m.status,
                                              )
                                            }
                                            className="text-[12px] font-medium text-[#0066cc] hover:underline dark:text-[#2997ff]"
                                          >
                                            {m.status === 'active'
                                              ? t(locale, 'suspendBtn')
                                              : t(locale, 'activateBtn')}
                                          </button>
                                          <button
                                            type="button"
                                            aria-label={t(locale, 'remove')}
                                            onClick={() => setPendingRemoveMember(m)}
                                            className="text-[#6e6e73] hover:text-rose-600 p-1 dark:text-[#a1a1a6] dark:hover:text-rose-300"
                                          >
                                            <Trash2 className="h-3.5 w-3.5" />
                                          </button>
                                        </>
                                      )}
                                    </div>
                                  )}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                renderMobileCard={(m) => {
                  const isSelf = m.userId === user?.id;
                  const canEditRow =
                    canManageMembers &&
                    (user?.role === 'owner' || m.role !== 'owner');
                  const isPrivilegedRole =
                    m.role === 'owner' || m.role === 'admin';
                  const effectiveScope: DataVisibilityScope =
                    m.effectiveDataScope ??
                    (isPrivilegedRole
                      ? 'all'
                      : m.dataScope === 'own' ||
                          m.hrEmployee?.customRoleDataScope === 'own'
                        ? 'own'
                        : m.dataScope === 'department' ||
                            m.hrEmployee?.customRoleDataScope === 'department'
                          ? 'department'
                          : 'all');
                  const restrictedByCustomRole =
                    !isPrivilegedRole &&
                    ((m.dataScope !== 'own' &&
                      m.hrEmployee?.customRoleDataScope === 'own') ||
                      (m.dataScope === 'all' &&
                        m.hrEmployee?.customRoleDataScope === 'department'));
                  return (
                    <div className="bg-white border border-[#d2d2d7]/70 rounded-[16px] p-4 space-y-3 dark:bg-[#1c1c1e] dark:border-[#38383a]/70">
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="min-w-0">
                          <div className="font-semibold text-[14.5px] text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                            {m.fullName}
                            {isSelf && (
                              <span className="text-[11.5px] font-normal text-[#0066cc] ms-1.5 dark:text-[#2997ff]">
                                ({t(locale, 'youLabel')})
                              </span>
                            )}
                          </div>
                          <div className="text-[12px] text-[#6e6e73] font-mono truncate mt-0.5 dark:text-[#a1a1a6]">
                            {m.email}
                          </div>
                        </div>
                        <span
                          className={`text-[12px] font-medium shrink-0 ${
                            m.status === 'active'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {m.status === 'active'
                            ? t(locale, 'active')
                            : t(locale, 'suspended')}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                        <div className="space-y-1">
                          <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                            {t(locale, 'rbacRoleColHeader')}
                          </div>
                          {canEditRow ? (
                            <select
                              value={m.role}
                              onChange={(e) =>
                                void handleRoleChange(
                                  m.membershipId,
                                  e.target.value as WorkspaceRole,
                                )
                              }
                              className="w-full px-2.5 py-1.5 text-[12px] bg-[#f5f5f7]/80 border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/80 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
                            >
                              {ALL_ROLES.filter(
                                (r) => user?.role === 'owner' || r !== 'owner',
                              ).map((r) => (
                                <option key={r} value={r}>
                                  {tRoleName(locale, r)}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <div className="text-[12.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                              {tRoleName(locale, m.role)}
                            </div>
                          )}
                        </div>

                        <div className="space-y-1">
                          <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                            {locale === 'fa' ? 'محدوده داده' : 'Data Scope'}
                          </div>
                          {isPrivilegedRole ? (
                            <div className="text-[12px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                              {locale === 'fa' ? 'کل سازمان' : 'All workspace'}
                            </div>
                          ) : canEditRow ? (
                            <div className="space-y-1">
                              <div className="flex items-center gap-1">
                                <select
                                  disabled={savingMemberId === m.membershipId}
                                  value={
                                    m.dataScope === 'own'
                                      ? 'own'
                                      : m.dataScope === 'department'
                                        ? 'department'
                                        : 'all'
                                  }
                                  onChange={(e) =>
                                    void handleDataScopeChange(
                                      m.membershipId,
                                      e.target.value as DataVisibilityScope,
                                    )
                                  }
                                  className="w-full px-2.5 py-1.5 text-[12px] bg-[#f5f5f7]/80 border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-50 dark:bg-[#2c2c2e]/80 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
                                >
                                  <option value="all">
                                    {locale === 'fa' ? 'کل سازمان' : 'All workspace'}
                                  </option>
                                  <option value="department">
                                    {locale === 'fa' ? 'دپارتمان خودش' : 'Own department'}
                                  </option>
                                  <option value="own">
                                    {locale === 'fa' ? 'فقط اطلاعات خودش' : 'Own records only'}
                                  </option>
                                </select>
                                {savedMemberId === m.membershipId && (
                                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 dark:text-emerald-400" />
                                )}
                              </div>
                              {restrictedByCustomRole && (
                                <div className="text-[10.5px] text-amber-700 dark:text-amber-400">
                                  {m.hrEmployee?.customRoleDataScope === 'department'
                                    ? locale === 'fa'
                                      ? 'محدود به دپارتمان (نقش سفارشی)'
                                      : 'Dept-only via custom role'
                                    : locale === 'fa'
                                      ? 'محدود به خودش (نقش سفارشی)'
                                      : 'Own-only via custom role'}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div
                              className={`text-[12px] ${
                                effectiveScope === 'own'
                                  ? 'text-amber-700 font-medium dark:text-amber-400'
                                  : effectiveScope === 'department'
                                    ? 'text-[#0066cc] font-medium dark:text-[#2997ff]'
                                    : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                              }`}
                            >
                              {effectiveScope === 'own'
                                ? locale === 'fa'
                                  ? 'فقط اطلاعات خودش'
                                  : 'Own records only'
                                : effectiveScope === 'department'
                                  ? locale === 'fa'
                                    ? 'دپارتمان خودش'
                                    : 'Own department'
                                  : locale === 'fa'
                                    ? 'کل سازمان'
                                    : 'All workspace'}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="pt-2 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                        {m.hrEmployee ? (
                          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[12px]">
                            <span className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                              {pickText(m.hrEmployee.role, locale)}
                              {m.hrEmployee.employeeCode && (
                                <span className="ms-1.5 text-[10.5px] font-mono text-[#6e6e73] bg-[#f5f5f7] px-1.5 py-0.5 rounded dark:text-[#a1a1a6] dark:bg-[#2c2c2e]">
                                  {m.hrEmployee.employeeCode}
                                </span>
                              )}
                            </span>
                            <span className="text-[#6e6e73] dark:text-[#a1a1a6]">
                              {pickText(m.hrEmployee.department, locale)}
                              {m.hrEmployee.customRoleName
                                ? ` · ${pickText(m.hrEmployee.customRoleName, locale)}`
                                : ''}
                            </span>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[12px] text-[#86868b] dark:text-[#8e8e93]">
                              {t(locale, 'teamNoHrProfileLabel')}
                            </span>
                            {canWriteHr && (
                              <button
                                type="button"
                                disabled={syncingMemberId === m.membershipId}
                                onClick={() =>
                                  void handleSyncMemberToHr(m.membershipId)
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11.5px] font-medium text-[#0071e3] bg-[#0071e3]/10 rounded-full hover:bg-[#0071e3]/15 disabled:opacity-50 dark:text-[#2997ff]"
                              >
                                <UserPlus className="w-3 h-3" />
                                <span>
                                  {syncingMemberId === m.membershipId
                                    ? t(locale, 'teamSyncingToHrBtn')
                                    : t(locale, 'teamSyncToHrBtn')}
                                </span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                        <span className="text-[11.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                          {formatDate(m.joinedAt, calendar, locale)}
                        </span>
                        {canManageMembers && canEditRow && (
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEditMemberModal(m)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                            >
                              <Edit3 className="h-3 w-3" />
                              <span>{locale === 'fa' ? 'ویرایش' : 'Edit'}</span>
                            </button>
                            {!isSelf && (
                              <>
                                <button
                                  type="button"
                                  disabled={issuingResetId === m.membershipId}
                                  onClick={async () => {
                                    setIssuingResetId(m.membershipId);
                                    setGovError(null);
                                    try {
                                      const res = await issueMemberResetLink(m.membershipId);
                                      const { origin } = await resolveShareableAppOrigin();
                                      setGeneratedReset({
                                        email: res.email,
                                        fullName: res.fullName,
                                        url: `${origin}/?reset=${encodeURIComponent(res.resetToken)}`,
                                        expiresAt: res.expiresAt,
                                      });
                                    } catch (err) {
                                      setGovError(
                                        err instanceof Error
                                          ? err.message
                                          : 'Failed to issue password reset link.',
                                      );
                                    } finally {
                                      setIssuingResetId(null);
                                    }
                                  }}
                                  className="text-[12px] font-medium text-[#424245] hover:text-[#0066cc] disabled:opacity-50 dark:text-[#d1d1d6] dark:hover:text-[#2997ff]"
                                >
                                  {t(locale, 'resetLinkBtn')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleStatusToggle(
                                      m.membershipId,
                                      m.status,
                                    )
                                  }
                                  className="text-[12px] font-medium text-[#0066cc] dark:text-[#2997ff]"
                                >
                                  {m.status === 'active'
                                    ? t(locale, 'suspendBtn')
                                    : t(locale, 'activateBtn')}
                                </button>
                                <button
                                  type="button"
                                  aria-label={t(locale, 'remove')}
                                  onClick={() => setPendingRemoveMember(m)}
                                  className="text-[#6e6e73] hover:text-rose-600 p-1 dark:text-[#a1a1a6] dark:hover:text-rose-300"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }}
              />
            )}
          </div>

          {/* Pending & Past Invitations */}
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="px-6 py-4 border-b border-[#f5f5f7] flex items-center justify-between dark:border-[#2c2c2e]">
              <h3 className="font-display text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'invitationsLogTitle')}
              </h3>
              <span className="text-[12px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                {governance?.invitations.length ?? 0}
              </span>
            </div>
            {(governance?.invitations.length ?? 0) === 0 ? (
              <div className="p-6 text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {t(locale, 'noInvitationsYet')}
              </div>
            ) : (
              <div className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                {governance!.invitations.map((inv) => (
                  <div
                    key={inv.id}
                    className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 text-[13px]"
                  >
                    <div className="space-y-0.5">
                      <div className="font-mono text-[#1d1d1f] flex items-center gap-2 dark:text-[#f5f5f7]">
                        <span>{inv.email}</span>
                        {inv.linkedEmployeeId && (
                          <span className="font-sans text-[11px] font-medium text-[#0071e3] bg-[#0071e3]/10 px-2 py-0.5 rounded-full dark:text-[#2997ff]">
                            {t(locale, 'teamLinkedToHrBadge')}
                          </span>
                        )}
                      </div>
                      <div className="text-[12px] text-[#6e6e73] flex flex-wrap items-center gap-2 dark:text-[#a1a1a6]">
                        <span>{tRoleName(locale, inv.role)}</span>
                        {(inv.dataScope === 'own' || inv.dataScope === 'department') && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              className={`font-medium ${
                                inv.dataScope === 'department'
                                  ? 'text-[#0066cc] dark:text-[#2997ff]'
                                  : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {inv.dataScope === 'department'
                                ? locale === 'fa'
                                  ? 'دپارتمان خودش'
                                  : 'Own department'
                                : locale === 'fa'
                                  ? 'فقط اطلاعات خودش'
                                  : 'Own records only'}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">
                          {inv.tokenHint}…
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {inv.status === 'pending'
                            ? t(locale, 'inviteStatusPending')
                            : inv.status === 'accepted'
                              ? t(locale, 'inviteStatusAccepted')
                              : t(locale, 'inviteStatusRevoked')}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      {canManageMembers &&
                        inv.status === 'pending' &&
                        inv.role !== 'owner' &&
                        inv.role !== 'admin' && (
                          <select
                            aria-label={
                              locale === 'fa' ? 'محدوده داده دعوت‌نامه' : 'Invitation data scope'
                            }
                            value={
                              inv.dataScope === 'own'
                                ? 'own'
                                : inv.dataScope === 'department'
                                  ? 'department'
                                  : 'all'
                            }
                            onChange={(e) =>
                              void handleInvitationDataScopeChange(
                                inv.id,
                                e.target.value as DataVisibilityScope,
                              )
                            }
                            className="px-3 py-1 text-[12px] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e] dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
                          >
                            <option value="all">
                              {locale === 'fa' ? 'کل سازمان' : 'All workspace'}
                            </option>
                            <option value="department">
                              {locale === 'fa' ? 'دپارتمان خودش' : 'Own department'}
                            </option>
                            <option value="own">
                              {locale === 'fa' ? 'فقط اطلاعات خودش' : 'Own records only'}
                            </option>
                          </select>
                        )}
                      <span className="text-[12px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                        {formatDate(inv.createdAt, calendar, locale)}
                      </span>
                      {canManageMembers && inv.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => void handleRevokeInvite(inv.id)}
                          className="px-3 py-1 text-[12px] font-medium text-rose-700 bg-[#f5f5f7] rounded-full hover:bg-rose-50 dark:text-rose-400 dark:bg-[#2c2c2e] dark:hover:bg-rose-500/15"
                        >
                          {t(locale, 'revokeLinkBtn')}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'rbac' && (
        <div className="space-y-6">
          {/* Custom Access Roles (Full CRUD Management) */}
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 space-y-4 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'rbacCustomHrRolesTitle')}
                </h3>
                <p className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                  {t(locale, 'rbacManageInHrNotice')}
                </p>
              </div>
              {canManageCustomRoles && (
                <button
                  type="button"
                  onClick={openCreateRoleModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] transition-all whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t(locale, 'hrNewCustomRoleBtn')}</span>
                </button>
              )}
            </div>

            {(state.hrCustomRoles ?? []).length === 0 ? (
              <div className="py-6 text-center text-[13px] text-[#86868b] dark:text-[#8e8e93]">
                {t(locale, 'hrNoCustomRolesYet')}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(state.hrCustomRoles ?? []).map((customRole) => {
                  const assignedCount = state.employees.filter(
                    (emp) => emp.customRoleId === customRole.id,
                  ).length;
                  return (
                    <div
                      key={customRole.id}
                      className="p-4 rounded-[16px] bg-[#f5f5f7]/40 border border-[#d2d2d7]/70 space-y-3 dark:bg-[#2c2c2e]/40 dark:border-[#38383a]/70"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold text-[15px] text-[#1d1d1f] dark:text-[#f5f5f7]">
                            {pickText(customRole.name, locale)}
                          </div>
                          {customRole.description && (
                            <div className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                              {customRole.description}
                            </div>
                          )}
                        </div>
                        {canManageCustomRoles && (
                          <div className="inline-flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditRoleModal(customRole)}
                              className="p-1.5 text-[#6e6e73] hover:text-[#0071e3] transition-colors dark:text-[#a1a1a6] dark:hover:text-[#2997ff]"
                              aria-label={t(locale, 'hrEditCustomRoleTitle')}
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteCustomRole(customRole.id)}
                              className="p-1.5 text-[#6e6e73] hover:text-rose-600 transition-colors dark:text-[#a1a1a6] dark:hover:text-rose-300"
                              aria-label={t(locale, 'remove')}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {customRole.permissions.map((perm) => (
                          <span
                            key={perm}
                            className="text-[11px] font-mono text-[#1d1d1f] bg-white border border-[#d2d2d7]/70 px-2 py-0.5 rounded-md dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a]/70"
                          >
                            {perm}
                          </span>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#6e6e73] pt-1 border-t border-[#d2d2d7]/40 dark:text-[#a1a1a6] dark:border-[#38383a]/40">
                        <div className="flex items-center gap-2">
                          <span className="tabular-nums">
                            {formatNumber(assignedCount, locale)}{' '}
                            {t(locale, 'hrDeptMemberCountSuffix')}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              customRole.dataScope === 'own'
                                ? 'text-amber-700 font-medium dark:text-amber-400'
                                : customRole.dataScope === 'department'
                                  ? 'text-[#0066cc] font-medium dark:text-[#2997ff]'
                                  : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                            }
                          >
                            {customRole.dataScope === 'own'
                              ? locale === 'fa'
                                ? 'فقط اطلاعات خودش'
                                : 'Own records only'
                              : customRole.dataScope === 'department'
                                ? locale === 'fa'
                                  ? 'دپارتمان خودش'
                                  : 'Own department'
                                : locale === 'fa'
                                  ? 'کل سازمان'
                                  : 'All workspace'}
                          </span>
                        </div>
                        <span className="text-[#0066cc] font-medium tabular-nums dark:text-[#2997ff]">
                          {formatNumber(customRole.permissions.length, locale)}{' '}
                          {t(locale, 'permissionKey')}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Core 5-Role System RBAC Matrix */}
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="px-6 py-4 border-b border-[#f5f5f7] flex flex-wrap items-center justify-between gap-2 dark:border-[#2c2c2e]">
              <div>
                <h3 className="font-display text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'rbacMatrixTitle')}
                </h3>
                <p className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                  {t(locale, 'activeRolePrefix')}{' '}
                  {user ? tRoleName(locale, user.role) : '—'}
                </p>
              </div>
            </div>

            {(() => {
              const rbacRows =
                governance?.rbacMatrix ??
                ALL_PERMISSIONS.map((perm) => ({
                  permission: perm,
                  roles: Object.fromEntries(
                    ALL_ROLES.map((r) => [
                      r,
                      getPermissionsForWorkspaceRole(r).includes(perm),
                    ]),
                  ) as Record<WorkspaceRole, boolean>,
                }));
              return (
                <ResponsiveDataView
                  items={rbacRows}
                  keyExtractor={(row) => row.permission}
                  mobileListClassName="p-3 space-y-2 bg-[#fbfbfd]/50 dark:bg-[#161618]"
                  renderDesktopTable={() => (
                    <div className="overflow-x-auto">
                      <table className="w-full text-[13px]">
                        <thead>
                          <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                            <th className="text-start font-medium px-6 py-3.5">
                              {t(locale, 'permissionKey')}
                            </th>
                            {ALL_ROLES.map((role) => (
                              <th
                                key={role}
                                className={`text-center font-medium px-3 py-3.5 whitespace-nowrap ${
                                  user?.role === role ? 'text-[#0066cc] dark:text-[#2997ff]' : ''
                                }`}
                              >
                                {tRoleName(locale, role)}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                          {rbacRows.map((row) => (
                            <tr key={row.permission} className="hover:bg-[#f5f5f7]/60 dark:hover:bg-[#2c2c2e]/60">
                              <td className="px-6 py-3 font-mono text-[#1d1d1f] dark:text-[#f5f5f7]">
                                {row.permission}
                              </td>
                              {ALL_ROLES.map((role) => (
                                <td key={role} className="px-3 py-3 text-center">
                                  {row.roles[role] ? (
                                    <span className="text-[#0066cc] font-semibold dark:text-[#2997ff]">
                                      {t(locale, 'allowLabel')}
                                    </span>
                                  ) : (
                                    <span className="text-[#86868b] dark:text-[#8e8e93]">—</span>
                                  )}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  renderMobileCard={(row) => (
                    <div className="bg-white border border-[#d2d2d7]/70 rounded-[14px] p-3.5 space-y-2.5 dark:bg-[#1c1c1e] dark:border-[#38383a]/70">
                      <div className="font-mono text-[12.5px] font-semibold text-[#1d1d1f] break-all dark:text-[#f5f5f7]">
                        {row.permission}
                      </div>
                      <div className="grid grid-cols-5 gap-1.5 pt-2 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                        {ALL_ROLES.map((role) => (
                          <div key={role} className="text-center">
                            <div
                              className={`text-[10px] truncate ${
                                user?.role === role
                                  ? 'text-[#0066cc] font-semibold dark:text-[#2997ff]'
                                  : 'text-[#86868b] dark:text-[#8e8e93]'
                              }`}
                            >
                              {tRoleName(locale, role)}
                            </div>
                            <div className="text-[11.5px] mt-0.5">
                              {row.roles[role] ? (
                                <span className="text-[#0066cc] font-semibold dark:text-[#2997ff]">
                                  ✓
                                </span>
                              ) : (
                                <span className="text-[#86868b] dark:text-[#8e8e93]">—</span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                />
              );
            })()}
          </div>
        </div>
      )}

      {tab === 'audit' && (() => {
        const totalActivities = state.activities.length;
        const totalActivityPages = Math.max(
          1,
          Math.ceil(totalActivities / ACTIVITIES_PAGE_SIZE),
        );
        const safeActivityPage = Math.min(activityPage, totalActivityPages);
        const activityStart = (safeActivityPage - 1) * ACTIVITIES_PAGE_SIZE;
        const pagedActivities = state.activities.slice(
          activityStart,
          activityStart + ACTIVITIES_PAGE_SIZE,
        );
        const isFaLocale = locale === 'fa';
        return (
          <div className="space-y-6">
            {!canReadAudit ? (
              <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 text-[13px] text-[#6e6e73] dark:bg-[#1c1c1e] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                {t(locale, 'noAuditPermission')}
              </div>
            ) : (
              <AuditLogPanel
                key={state.config.id}
                mode="workspace"
                authToken={authToken}
                locale={locale}
                calendar={calendar}
                title={t(locale, 'auditTrailTitle')}
                subtitle={t(locale, 'auditTrailDesc')}
              />
            )}

            <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
              <div className="px-6 py-4 border-b border-[#f5f5f7] flex items-center justify-between gap-3 dark:border-[#2c2c2e]">
                <h3 className="font-display text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'operationalEventStreamTitle')}
                </h3>
                <span className="text-[12px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                  {formatNumber(totalActivities, locale)}
                </span>
              </div>

              {pagedActivities.length === 0 ? (
                <div className="p-6 text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  {isFaLocale ? 'رویدادی ثبت نشده است.' : 'No operational events recorded yet.'}
                </div>
              ) : (
                <div className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                  {pagedActivities.map((act) => (
                    <div
                      key={act.id}
                      className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="space-y-1">
                        <div className="text-[12.5px] text-[#6e6e73] flex flex-wrap items-center gap-2 dark:text-[#a1a1a6]">
                          <span className="font-mono text-[#0066cc] font-medium dark:text-[#2997ff]">
                            {act.eventName}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{pickText(act.actorName, locale)}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-[#86868b] dark:text-[#8e8e93]">
                            {act.actorType}
                          </span>
                        </div>
                        <div className="text-[14px] text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {pickText(act.summary, locale)}
                        </div>
                      </div>
                      <div className="text-[12px] text-[#6e6e73] tabular-nums whitespace-nowrap shrink-0 dark:text-[#a1a1a6]">
                        {formatDate(act.createdAt, calendar, locale, true)}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {totalActivityPages > 1 && (
                <div className="px-6 py-3 border-t border-[#f5f5f7] bg-[#fafafa] flex flex-wrap items-center justify-between gap-3 dark:border-[#2c2c2e] dark:bg-[#161618]">
                  <span className="text-[12px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                    {isFaLocale
                      ? `نمایش ${formatNumber(activityStart + 1, locale)} تا ${formatNumber(Math.min(activityStart + ACTIVITIES_PAGE_SIZE, totalActivities), locale)} از ${formatNumber(totalActivities, locale)}`
                      : `Showing ${activityStart + 1}–${Math.min(activityStart + ACTIVITIES_PAGE_SIZE, totalActivities)} of ${totalActivities}`}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safeActivityPage <= 1}
                      onClick={() => setActivityPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-[12px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] disabled:opacity-40 dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366]"
                    >
                      {isFaLocale ? (
                        <ChevronRight className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronLeft className="h-3.5 w-3.5" />
                      )}
                      <span>{isFaLocale ? 'قبلی' : 'Prev'}</span>
                    </button>
                    <span className="text-[12px] text-[#6e6e73] tabular-nums px-2 dark:text-[#a1a1a6]">
                      {formatNumber(safeActivityPage, locale)} / {formatNumber(totalActivityPages, locale)}
                    </span>
                    <button
                      type="button"
                      disabled={safeActivityPage >= totalActivityPages}
                      onClick={() =>
                        setActivityPage((p) => Math.min(totalActivityPages, p + 1))
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-[12px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full hover:border-[#86868b] disabled:opacity-40 dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366]"
                    >
                      <span>{isFaLocale ? 'بعدی' : 'Next'}</span>
                      {isFaLocale ? (
                        <ChevronLeft className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {tab === 'security' && (
        <div className="space-y-6 max-w-3xl">
          {/* Change Password Card */}
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 space-y-4 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div>
              <h3 className="font-display text-[17px] font-semibold text-[#1d1d1f] flex items-center gap-2 dark:text-[#f5f5f7]">
                <KeyRound className="h-4.5 w-4.5 text-[#0071e3] dark:text-[#2997ff]" />
                <span>{t(locale, 'changePasswordTitle')}</span>
              </h3>
              <p className="text-[13px] text-[#6e6e73] mt-1 dark:text-[#a1a1a6]">
                {t(locale, 'changePasswordDesc')}
              </p>
            </div>

            {pwError && (
              <div className="p-3 text-[13px] text-rose-700 bg-rose-50 border border-rose-200 rounded-[12px] dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30">
                {translateError(locale, pwError)}
              </div>
            )}
            {pwSuccess && (
              <div className="p-3 text-[13px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-[12px] dark:text-emerald-400 dark:bg-emerald-500/15 dark:border-emerald-500/30">
                {pwSuccess}
              </div>
            )}

            <form onSubmit={handleChangePassword} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block space-y-1">
                  <span className="text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                    {t(locale, 'currentPasswordLabel')}
                  </span>
                  <input
                    required
                    type="password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    dir="ltr"
                    className="w-full px-4 py-2 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                    {t(locale, 'newPasswordLabel')}
                  </span>
                  <input
                    required
                    type="password"
                    minLength={8}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    dir="ltr"
                    className="w-full px-4 py-2 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                    {t(locale, 'confirmNewPasswordLabel')}
                  </span>
                  <input
                    required
                    type="password"
                    minLength={8}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    dir="ltr"
                    className="w-full px-4 py-2 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </label>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <label className="inline-flex items-center gap-2 text-[13px] text-[#1d1d1f] cursor-pointer select-none dark:text-[#f5f5f7]">
                  <input
                    type="checkbox"
                    checked={revokeOthersOnPwChange}
                    onChange={(e) => setRevokeOthersOnPwChange(e.target.checked)}
                    className="h-4 w-4 accent-[#0071e3] rounded"
                  />
                  <span>{t(locale, 'revokeOtherDevicesCheck')}</span>
                </label>

                <button
                  type="submit"
                  disabled={pwBusy}
                  className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60 whitespace-nowrap self-start sm:self-auto"
                >
                  {pwBusy
                    ? t(locale, 'updatingEllipsis')
                    : t(locale, 'updatePasswordBtn')}
                </button>
              </div>
            </form>
          </div>

          {/* Active Sessions & Devices Card */}
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="px-6 py-4 border-b border-[#f5f5f7] flex flex-wrap items-center justify-between gap-3 dark:border-[#2c2c2e]">
              <div>
                <h3 className="font-display text-[17px] font-semibold text-[#1d1d1f] flex items-center gap-2 dark:text-[#f5f5f7]">
                  <Laptop className="h-4.5 w-4.5 text-[#0071e3] dark:text-[#2997ff]" />
                  <span>{t(locale, 'activeSessionsTitle')}</span>
                </h3>
                <p className="text-[12.5px] text-[#6e6e73] mt-0.5 tabular-nums dark:text-[#a1a1a6]">
                  {formatNumber(sessionsTotal || activeSessions.length, locale)}{' '}
                  {t(locale, 'activeSessionsCountLabel')} ({user?.email ?? ''})
                </p>
              </div>

              {(sessionsTotal > 1 || activeSessions.length > 1) && (
                <button
                  type="button"
                  disabled={revokingOthers}
                  onClick={() => void handleRevokeOtherSessions()}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-[12.5px] font-medium text-rose-700 bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-rose-400 disabled:opacity-60 whitespace-nowrap dark:text-rose-400 dark:bg-[#2c2c2e] dark:border-[#38383a]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>
                    {revokingOthers
                      ? t(locale, 'signingOutEllipsis')
                      : t(locale, 'signOutOtherDevicesBtn')}
                  </span>
                </button>
              )}
            </div>

            {sessionsError && (
              <div className="mx-6 mt-4 p-3 text-[13px] text-rose-700 bg-rose-50 border border-rose-200 rounded-[12px] dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30">
                {translateError(locale, sessionsError)}
              </div>
            )}

            {sessionsLoading && activeSessions.length === 0 ? (
              <div className="p-6 text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {t(locale, 'loadingSessions')}
              </div>
            ) : activeSessions.length === 0 ? (
              <div className="p-6 text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {t(locale, 'noSessionsFound')}
              </div>
            ) : (
              <>
                <div className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                  {activeSessions.map((s) => (
                    <div
                      key={s.id}
                      className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="text-[14px] font-medium text-[#1d1d1f] flex flex-wrap items-center gap-2 dark:text-[#f5f5f7]">
                          <span>{s.deviceLabel}</span>
                          {s.isCurrent && (
                            <>
                              <span aria-hidden="true" className="text-[#86868b] dark:text-[#8e8e93]">
                                ·
                              </span>
                              <span className="text-[12.5px] font-semibold text-[#0066cc] dark:text-[#2997ff]">
                                {t(locale, 'currentDeviceLabel')}
                              </span>
                            </>
                          )}
                        </div>
                        <div className="text-[12px] text-[#6e6e73] flex flex-wrap items-center gap-2 tabular-nums dark:text-[#a1a1a6]">
                          <span className="font-mono" dir="ltr">
                            IP: {s.ipAddress}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {t(locale, 'lastSeenPrefix')}{' '}
                            {formatDate(s.lastSeenAt, calendar, locale, true)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {t(locale, 'expiresPrefix')}{' '}
                            {formatDate(s.expiresAt, calendar, locale)}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={sessionBusyId === s.id}
                        onClick={() => void handleRevokeSession(s.id)}
                        className="px-3.5 py-1.5 text-[12px] font-medium text-rose-700 bg-[#f5f5f7] rounded-full hover:bg-rose-50 disabled:opacity-60 whitespace-nowrap self-start sm:self-auto dark:text-rose-400 dark:bg-[#2c2c2e] dark:hover:bg-rose-500/15"
                      >
                        {sessionBusyId === s.id
                          ? t(locale, 'revokingEllipsis')
                          : s.isCurrent
                            ? t(locale, 'signOutThisDeviceBtn')
                            : t(locale, 'revokeSessionBtn')}
                      </button>
                    </div>
                  ))}
                </div>

                {sessionsTotalPages > 1 && (
                  <div className="px-6 py-3.5 border-t border-[#f5f5f7] bg-[#fbfbfd] flex flex-wrap items-center justify-between gap-3 text-[12.5px] text-[#6e6e73] dark:border-[#2c2c2e] dark:bg-[#161618] dark:text-[#a1a1a6]">
                    <span className="tabular-nums">
                      {t(locale, 'pageLabel')} {formatNumber(sessionsPage, locale)}{' '}
                      {t(locale, 'ofLabel')} {formatNumber(sessionsTotalPages, locale)} ·{' '}
                      {formatNumber(sessionsTotal, locale)}{' '}
                      {t(locale, 'activeSessionsCountLabel')}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={sessionsLoading || sessionsPage <= 1}
                        onClick={() => setSessionsPage((p) => Math.max(1, p - 1))}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-[#d2d2d7] bg-white text-[#1d1d1f] font-medium hover:bg-[#f5f5f7] disabled:opacity-45 dark:border-[#38383a] dark:bg-[#1c1c1e] dark:text-[#f5f5f7] dark:hover:bg-[#2c2c2e]"
                      >
                        <ChevronRight className="w-3.5 h-3.5 ltr:rotate-180" />
                        <span>{t(locale, 'prevPage')}</span>
                      </button>
                      <button
                        type="button"
                        disabled={sessionsLoading || sessionsPage >= sessionsTotalPages}
                        onClick={() =>
                          setSessionsPage((p) => Math.min(sessionsTotalPages, p + 1))
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-[#d2d2d7] bg-white text-[#1d1d1f] font-medium hover:bg-[#f5f5f7] disabled:opacity-45 dark:border-[#38383a] dark:bg-[#1c1c1e] dark:text-[#f5f5f7] dark:hover:bg-[#2c2c2e]"
                      >
                        <span>{t(locale, 'nextPage')}</span>
                        <ChevronLeft className="w-3.5 h-3.5 ltr:rotate-180" />
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* GDPR Data Privacy, Legal Documents & Self-Service Account Erasure */}
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 space-y-5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-[17px] font-semibold text-[#1d1d1f] flex items-center gap-2 dark:text-[#f5f5f7]">
                  <ShieldCheck className="h-4.5 w-4.5 text-[#0071e3] dark:text-[#2997ff]" />
                  <span>
                    {locale === 'fa'
                      ? 'حریم خصوصی GDPR و کنترل داده‌های شخصی'
                      : 'GDPR Data Privacy & Account Erasure'}
                  </span>
                </h3>
                <p className="text-[13px] text-[#6e6e73] mt-1 dark:text-[#a1a1a6]">
                  {locale === 'fa'
                    ? 'مطابق مقررات حفاظت از داده (GDPR)، می‌توانید یک نسخه کامل از داده‌های شخصی خود دریافت کنید یا حساب کاربری خود را برای همیشه حذف نمایید.'
                    : 'Download a portable JSON archive of your personal data or permanently erase your account under GDPR.'}
                </p>
              </div>
              <button
                type="button"
                disabled={gdprExporting}
                onClick={() => void handleGdprExport()}
                className="inline-flex items-center gap-2 px-4 py-2 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-[#86868b] disabled:opacity-60 whitespace-nowrap self-start dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a] dark:hover:border-[#636366]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>
                  {gdprExporting
                    ? locale === 'fa'
                      ? 'در حال آماده‌سازی...'
                      : 'Preparing...'
                    : locale === 'fa'
                      ? 'دانلود آرشیو'
                      : 'Download Archive'}
                </span>
              </button>
            </div>

            {gdprNotice && (
              <div className="p-3 text-[13px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-[12px] dark:text-emerald-400 dark:bg-emerald-500/15 dark:border-emerald-500/30">
                {gdprNotice}
              </div>
            )}
            {gdprError && (
              <div className="p-3 text-[13px] text-rose-700 bg-rose-50 border border-rose-200 rounded-[12px] dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30">
                {translateError(locale, gdprError)}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1 text-[12px]">
              <a
                href="/terms"
                className="px-3.5 py-1.5 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#424245] font-medium transition-colors dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:text-[#d1d1d6]"
              >
                {locale === 'fa' ? 'شرایط استفاده' : 'Terms'}
              </a>
              <a
                href="/privacy"
                className="px-3.5 py-1.5 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#424245] font-medium transition-colors dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:text-[#d1d1d6]"
              >
                {locale === 'fa' ? 'حریم خصوصی' : 'Privacy'}
              </a>
              <a
                href="/dpa"
                className="px-3.5 py-1.5 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#424245] font-medium transition-colors dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:text-[#d1d1d6]"
              >
                {locale === 'fa' ? 'قرارداد GDPR (DPA)' : 'GDPR DPA'}
              </a>
              <a
                href="/cookies"
                className="px-3.5 py-1.5 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#424245] font-medium transition-colors dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:text-[#d1d1d6]"
              >
                {locale === 'fa' ? 'سیاست کوکی‌ها' : 'Cookie Policy'}
              </a>
            </div>

            <div className="pt-4 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
              {!deleteAccountOpen ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-[13.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {locale === 'fa'
                        ? 'حذف دائمی حساب کاربری'
                        : 'Permanently Delete Account'}
                    </div>
                    <div className="text-[12px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                      {locale === 'fa'
                        ? 'تمامی نشست‌ها، دسترسی‌ها و اطلاعات حساب شما به صورت غیرقابل بازگشت پاک می‌شود.'
                        : 'Permanently erases your credentials, active sessions, and personal account record.'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteError(null);
                      setDeleteAccountOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-[12.5px] font-medium text-rose-700 bg-rose-50/70 border border-rose-200 rounded-full hover:bg-rose-100 whitespace-nowrap self-start sm:self-auto dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30 dark:hover:bg-rose-500/25"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>
                      {locale === 'fa' ? 'حذف حساب' : 'Delete Account'}
                    </span>
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={(e) => void handleGdprDeleteAccount(e)}
                  className="p-4 bg-rose-50/70 border border-rose-200 rounded-[16px] space-y-3 dark:bg-rose-500/15 dark:border-rose-500/30"
                >
                  <div className="flex items-start gap-2.5 text-rose-900 dark:text-rose-300">
                    <ShieldAlert className="h-4.5 w-4.5 text-rose-700 shrink-0 mt-0.5 dark:text-rose-400" />
                    <div className="text-[12.5px] leading-relaxed">
                      {locale === 'fa'
                        ? 'این عملیات غیرقابل بازگشت است. اگر مالک سازمانی هستید که اعضای فعال دیگری دارد، ابتدا مالکیت سازمان را به عضو دیگری منتقل یا اعضا را حذف کنید.'
                        : 'This action is irreversible. If you are the sole owner of an organization with active teammates, transfer ownership first.'}
                    </div>
                  </div>

                  {deleteError && (
                    <div className="p-2.5 text-[12.5px] text-rose-800 bg-white/80 border border-rose-300 rounded-[10px] dark:text-rose-300 dark:bg-[#1c1c1e]/80 dark:border-rose-500/30">
                      {translateError(locale, deleteError)}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block space-y-1">
                      <span className="text-[12px] font-medium text-rose-950 dark:text-rose-300">
                        {t(locale, 'currentPasswordLabel')}
                      </span>
                      <input
                        required
                        type="password"
                        autoComplete="current-password"
                        dir="ltr"
                        value={deletePassword}
                        onChange={(e) => setDeletePassword(e.target.value)}
                        className="w-full px-3.5 py-2 text-[13px] text-[#1d1d1f] bg-white border border-rose-300 rounded-full focus:outline-none focus:border-rose-600 dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-rose-500/30"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[12px] font-medium text-rose-950 dark:text-rose-300">
                        {locale === 'fa'
                          ? 'عبارت DELETE را تایپ کنید'
                          : 'Type DELETE to confirm'}
                      </span>
                      <input
                        required
                        type="text"
                        dir="ltr"
                        placeholder="DELETE"
                        value={deleteConfirmation}
                        onChange={(e) => setDeleteConfirmation(e.target.value)}
                        className="w-full px-3.5 py-2 text-[13px] font-mono text-[#1d1d1f] bg-white border border-rose-300 rounded-full focus:outline-none focus:border-rose-600 dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-rose-500/30"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      disabled={deleteBusy}
                      onClick={() => {
                        setDeleteAccountOpen(false);
                        setDeletePassword('');
                        setDeleteConfirmation('');
                        setDeleteError(null);
                      }}
                      className="px-4 py-1.5 text-[12.5px] font-medium text-[#424245] bg-white border border-[#d2d2d7] rounded-full dark:text-[#d1d1d6] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                    >
                      {t(locale, 'cancel')}
                    </button>
                    <button
                      type="submit"
                      disabled={deleteBusy}
                      className="px-4 py-1.5 text-[12.5px] font-medium text-white bg-rose-700 rounded-full hover:bg-rose-800 disabled:opacity-60"
                    >
                      {deleteBusy
                        ? locale === 'fa'
                          ? 'در حال حذف...'
                          : 'Deleting...'
                        : locale === 'fa'
                          ? 'حذف دائمی'
                          : 'Delete Forever'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'apiKeys' && canManageSettings && (
        <div className="space-y-6 max-w-4xl">
          {/* MCP Endpoint Banner */}
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 space-y-4 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-[17px] font-semibold text-[#1d1d1f] flex items-center gap-2 dark:text-[#f5f5f7]">
                  <Terminal className="h-4.5 w-4.5 text-[#0071e3] dark:text-[#2997ff]" />
                  <span>{t(locale, 'mcpEndpointTitle')}</span>
                </h3>
                <p className="text-[13px] text-[#6e6e73] mt-1 dark:text-[#a1a1a6]">
                  {t(locale, 'mcpEndpointDesc')}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                {t(locale, 'mcpEndpointUrlLabel')}
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  readOnly
                  dir="ltr"
                  value={`${typeof window !== 'undefined' ? window.location.origin : ''}/api/mcp`}
                  className="flex-1 px-4 py-2 text-[12.5px] font-mono bg-[#f5f5f7] border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:outline-none dark:bg-[#2c2c2e] dark:border-[#38383a] dark:text-[#f5f5f7]"
                />
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy(
                      `${window.location.origin}/api/mcp`,
                      'mcpEndpoint',
                    )
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-[#86868b] whitespace-nowrap dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a] dark:hover:border-[#636366]"
                >
                  {copiedField === 'mcpEndpoint' ? (
                    <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {copiedField === 'mcpEndpoint'
                      ? t(locale, 'copied')
                      : t(locale, 'mcpCopyEndpointBtn')}
                  </span>
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-[#f5f5f7] grid grid-cols-1 sm:grid-cols-2 gap-4 text-[12.5px] dark:border-[#2c2c2e]">
              <div>
                <div className="font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                  {t(locale, 'mcpToolsLabel')}
                </div>
                <div className="font-mono text-[12px] text-[#424245] space-y-1 dark:text-[#d1d1d6]" dir="ltr">
                  <div>crm_list_deals · crm_create_party</div>
                  <div>sales_create_order · projects_list_tasks</div>
                  <div>finance_summary · workspace_search</div>
                </div>
              </div>
              <div>
                <div className="font-medium text-[#1d1d1f] mb-1.5 dark:text-[#f5f5f7]">
                  {t(locale, 'mcpResourcesLabel')}
                </div>
                <div className="font-mono text-[12px] text-[#424245] space-y-1 dark:text-[#d1d1d6]" dir="ltr">
                  <div>brandyar://workspace/overview</div>
                  <div>brandyar://crm/pipeline</div>
                  <div>brandyar://finance/ledger</div>
                </div>
              </div>
            </div>
          </div>

          {apiKeysError && (
            <div className="p-3.5 text-[13px] text-rose-700 bg-rose-50 border border-rose-200 rounded-[14px] dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30">
              {translateError(locale, apiKeysError)}
            </div>
          )}

          {/* One-Time Revealed Secret + Copyable MCP Client Config */}
          {revealedKey && (
            <div className="bg-white border border-emerald-300 rounded-[18px] p-6 space-y-4 dark:bg-[#1c1c1e] dark:border-emerald-500/30">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h4 className="font-display text-[15.5px] font-semibold text-emerald-900 dark:text-emerald-300">
                    {t(locale, 'mcpSecretRevealTitle')} ({revealedKey.name})
                  </h4>
                  <p className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                    {t(locale, 'mcpSecretRevealDesc')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRevealedKey(null)}
                  className="text-[12px] text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                >
                  {t(locale, 'close')}
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  readOnly
                  dir="ltr"
                  value={revealedKey.rawSecret}
                  className="flex-1 px-4 py-2 text-[12.5px] font-mono bg-[#f5f5f7] border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:outline-none dark:bg-[#2c2c2e] dark:border-[#38383a] dark:text-[#f5f5f7]"
                />
                <button
                  type="button"
                  onClick={() => void handleCopy(revealedKey.rawSecret, 'apiSecret')}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-[12.5px] font-medium text-white bg-[#1d1d1f] rounded-full hover:bg-black whitespace-nowrap dark:text-[#1d1d1f] dark:bg-[#f5f5f7] dark:hover:bg-white"
                >
                  {copiedField === 'apiSecret' ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {copiedField === 'apiSecret'
                      ? t(locale, 'copied')
                      : t(locale, 'mcpCopySecretBtn')}
                  </span>
                </button>
              </div>

              <div className="space-y-2 pt-2 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                    {t(locale, 'mcpSnippetLabel')}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const snippet = JSON.stringify(
                        {
                          mcpServers: {
                            brandyar: {
                              type: 'http',
                              url: `${window.location.origin}/api/mcp`,
                              headers: {
                                Authorization: `Bearer ${revealedKey.rawSecret}`,
                              },
                            },
                          },
                        },
                        null,
                        2,
                      );
                      void handleCopy(snippet, 'mcpSnippet');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1 text-[12px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-[#86868b] dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a] dark:hover:border-[#636366]"
                  >
                    {copiedField === 'mcpSnippet' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {copiedField === 'mcpSnippet'
                        ? t(locale, 'copied')
                        : t(locale, 'mcpCopySnippetBtn')}
                    </span>
                  </button>
                </div>
                <pre
                  dir="ltr"
                  className="p-4 text-[11.5px] font-mono bg-[#f5f5f7] border border-[#d2d2d7]/70 rounded-[14px] text-[#1d1d1f] overflow-x-auto dark:bg-[#2c2c2e] dark:border-[#38383a]/70 dark:text-[#f5f5f7]"
                >
                  {JSON.stringify(
                    {
                      mcpServers: {
                        brandyar: {
                          type: 'http',
                          url: `${typeof window !== 'undefined' ? window.location.origin : ''}/api/mcp`,
                          headers: {
                            Authorization: `Bearer ${revealedKey.rawSecret}`,
                          },
                        },
                      },
                    },
                    null,
                    2,
                  )}
                </pre>
              </div>
            </div>
          )}

          {/* Create Scoped API Key Form */}
          <form
            onSubmit={handleIssueApiKey}
            className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 space-y-5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60"
          >
            <div>
              <h3 className="font-display text-[17px] font-semibold text-[#1d1d1f] flex items-center gap-2 dark:text-[#f5f5f7]">
                <KeyRound className="h-4.5 w-4.5 text-[#0071e3] dark:text-[#2997ff]" />
                <span>{t(locale, 'mcpCreateKeyTitle')}</span>
              </h3>
              <p className="text-[13px] text-[#6e6e73] mt-1 dark:text-[#a1a1a6]">
                {t(locale, 'mcpCreateKeyDesc')}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <label className="sm:col-span-6 block space-y-1">
                <span className="text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                  {t(locale, 'mcpKeyNameLabel')}
                </span>
                <input
                  required
                  minLength={2}
                  maxLength={120}
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                  placeholder={t(locale, 'mcpKeyNamePh')}
                  className="w-full px-4 py-2.5 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </label>

              <label className="sm:col-span-3 block space-y-1">
                <span className="text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                  {t(locale, 'mcpKeyExpiryLabel')}
                </span>
                <select
                  value={keyExpiryDays}
                  onChange={(e) => setKeyExpiryDays(e.target.value)}
                  className="w-full px-4 py-2.5 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                >
                  <option value="30">{t(locale, 'mcpExpiry30d')}</option>
                  <option value="90">{t(locale, 'mcpExpiry90d')}</option>
                  <option value="365">{t(locale, 'mcpExpiry365d')}</option>
                  <option value="never">{t(locale, 'mcpExpiryNever')}</option>
                </select>
              </label>

              <label className="sm:col-span-3 block space-y-1">
                <span className="text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                  {t(locale, 'mcpKeyRateLimitLabel')}
                </span>
                <input
                  type="number"
                  min={1}
                  max={300}
                  value={keyRateLimit}
                  onChange={(e) => setKeyRateLimit(e.target.value)}
                  dir="ltr"
                  className="w-full px-4 py-2.5 text-[13.5px] tabular-nums text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </label>
            </div>

            <div className="space-y-2">
              <div className="text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                {t(locale, 'mcpScopesLabel')}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {availableScopes.map((scope) => {
                  const checked = keyScopes.includes(scope);
                  return (
                    <label
                      key={scope}
                      className={`flex items-center gap-2 px-3.5 py-2 rounded-full border cursor-pointer transition-colors text-[12.5px] ${
                        checked
                          ? 'border-[#0071e3] bg-[#0071e3]/5 text-[#1d1d1f] dark:text-[#f5f5f7]'
                          : 'border-[#d2d2d7]/70 text-[#6e6e73] hover:border-[#86868b] dark:border-[#38383a]/70 dark:text-[#a1a1a6] dark:hover:border-[#636366]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setKeyScopes((prev) =>
                            prev.includes(scope)
                              ? prev.filter((s) => s !== scope)
                              : [...prev, scope],
                          )
                        }
                        className="accent-[#0071e3]"
                      />
                      <span className="font-mono" dir="ltr">
                        {scope}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="pt-2 border-t border-[#f5f5f7] flex flex-col sm:flex-row sm:items-center justify-between gap-4 dark:border-[#2c2c2e]">
              <label className="flex items-start gap-2.5 cursor-pointer select-none max-w-xl">
                <input
                  type="checkbox"
                  checked={keyAllowSensitive}
                  onChange={(e) => setKeyAllowSensitive(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#0071e3] rounded"
                />
                <span className="space-y-0.5">
                  <span className="block text-[13px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {t(locale, 'mcpSensitiveGuardrailLabel')}
                  </span>
                  <span className="block text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    {t(locale, 'mcpSensitiveGuardrailHint')}
                  </span>
                </span>
              </label>

              <button
                type="submit"
                disabled={issuingKey}
                className="px-5 py-2.5 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60 whitespace-nowrap self-start sm:self-auto"
              >
                {issuingKey
                  ? t(locale, 'mcpIssuingKeyBtn')
                  : t(locale, 'mcpIssueKeyBtn')}
              </button>
            </div>
          </form>

          {/* Issued API Keys List */}
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="px-6 py-4 border-b border-[#f5f5f7] flex items-center justify-between dark:border-[#2c2c2e]">
              <h3 className="font-display text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'mcpIssuedKeysTitle')}
              </h3>
              <span className="text-[12px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                {apiKeys.length}
              </span>
            </div>

            {apiKeysLoading && apiKeys.length === 0 ? (
              <div className="p-6 text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {t(locale, 'loadingMembers')}
              </div>
            ) : apiKeys.length === 0 ? (
              <div className="p-6 text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {t(locale, 'mcpNoKeysYet')}
              </div>
            ) : (
              <div className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                {apiKeys.map((k) => {
                  const isPendingRevoke = pendingRevokeKeyId === k.id;
                  return (
                    <div key={k.id} className="px-6 py-4 space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-[14px]">
                            <span className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                              {k.name}
                            </span>
                            <span aria-hidden="true" className="text-[#86868b] dark:text-[#8e8e93]">
                              ·
                            </span>
                            <span className="font-mono text-[12px] text-[#424245] dark:text-[#d1d1d6]" dir="ltr">
                              {k.keyPrefix}
                            </span>
                            <span aria-hidden="true" className="text-[#86868b] dark:text-[#8e8e93]">
                              ·
                            </span>
                            <span
                              className={
                                k.status === 'active'
                                  ? 'text-[12.5px] font-medium text-emerald-700 dark:text-emerald-400'
                                  : 'text-[12.5px] font-medium text-rose-700 dark:text-rose-400'
                              }
                            >
                              {k.status === 'active'
                                ? t(locale, 'mcpKeyStatusActive')
                                : t(locale, 'mcpKeyStatusRevoked')}
                            </span>
                          </div>

                          <div className="text-[12px] text-[#6e6e73] flex flex-wrap items-center gap-2 tabular-nums dark:text-[#a1a1a6]">
                            <span>
                              {k.scopes.length} {t(locale, 'mcpKeyScopesCountLabel')}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {k.rateLimitPerMin} {t(locale, 'mcpKeyRateUnit')}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1">
                              <ShieldAlert className="h-3.5 w-3.5" />
                              <span>
                                {k.allowSensitiveActions
                                  ? t(locale, 'mcpKeyGuardrailAuto')
                                  : t(locale, 'mcpKeyGuardrailStrict')}
                              </span>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {t(locale, 'lastSeenPrefix')}{' '}
                              {k.lastUsedAt
                                ? formatDate(k.lastUsedAt, calendar, locale, true)
                                : t(locale, 'mcpKeyLastUsedNever')}
                            </span>
                            {k.expiresAt && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {t(locale, 'expiresPrefix')}{' '}
                                  {formatDate(k.expiresAt, calendar, locale)}
                                </span>
                              </>
                            )}
                          </div>

                          <div className="text-[11.5px] font-mono text-[#86868b] dark:text-[#8e8e93]" dir="ltr">
                            {k.scopes.join(', ')}
                          </div>
                        </div>

                        {k.status === 'active' && !isPendingRevoke && (
                          <button
                            type="button"
                            onClick={() => setPendingRevokeKeyId(k.id)}
                            className="px-3.5 py-1.5 text-[12px] font-medium text-rose-700 bg-[#f5f5f7] rounded-full hover:bg-rose-50 whitespace-nowrap self-start sm:self-auto dark:text-rose-400 dark:bg-[#2c2c2e] dark:hover:bg-rose-500/15"
                          >
                            {t(locale, 'mcpRevokeKeyBtn')}
                          </button>
                        )}
                      </div>

                      {isPendingRevoke && (
                        <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-[14px] flex flex-col sm:flex-row sm:items-center justify-between gap-3 dark:bg-rose-500/15 dark:border-rose-500/30">
                          <span className="text-[12.5px] text-rose-800 dark:text-rose-300">
                            {t(locale, 'mcpConfirmRevokeMsg')}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={revokingKeyId === k.id}
                              onClick={() => setPendingRevokeKeyId(null)}
                              className="px-3 py-1 text-[12px] font-medium text-[#424245] bg-white border border-[#d2d2d7] rounded-full dark:text-[#d1d1d6] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                            >
                              {t(locale, 'cancel')}
                            </button>
                            <button
                              type="button"
                              disabled={revokingKeyId === k.id}
                              onClick={() => void handleConfirmRevokeKey(k.id)}
                              className="px-3.5 py-1 text-[12px] font-medium text-white bg-rose-700 rounded-full hover:bg-rose-800 disabled:opacity-60"
                            >
                              {revokingKeyId === k.id
                                ? t(locale, 'revokingEllipsis')
                                : t(locale, 'mcpConfirmRevokeBtn')}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'customization' && canManageSettings && (
        <div className="space-y-6 max-w-4xl">
          <div>
            <h2 className="font-display text-[20px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {t(locale, 'custTitle')}
            </h2>
            <p className="text-[13.5px] text-[#6e6e73] mt-1 dark:text-[#a1a1a6]">
              {t(locale, 'custSubtitle')}
            </p>
          </div>

          {custSaved && (
            <div className="p-3.5 text-[13px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-[14px] flex items-center gap-2 dark:text-emerald-300 dark:bg-emerald-500/15 dark:border-emerald-500/30">
              <Check className="h-4 w-4 shrink-0" />
              <span>{t(locale, 'custSavedNotice')}</span>
            </div>
          )}

          {/* 1. Business Mode Presets */}
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 space-y-4 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div>
              <div className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'custBusinessModeHeading')}
              </div>
              <div className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                {t(locale, 'custBusinessModeDesc')}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {BUSINESS_MODES.map((mode) => {
                const active = (uiConfig?.businessMode ?? 'hybrid') === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    disabled={custSaving}
                    onClick={async () => {
                      setCustSaving(true);
                      setCustSaved(false);
                      const ok = await applyBusinessMode(mode);
                      setCustSaving(false);
                      if (ok) setCustSaved(true);
                    }}
                    className={`p-4 rounded-[16px] border text-start transition-all ${
                      active
                        ? 'border-[#0071e3] bg-[#0071e3]/5'
                        : 'border-[#d2d2d7]/70 hover:border-[#86868b] bg-white dark:border-[#38383a]/70 dark:hover:border-[#636366] dark:bg-[#1c1c1e]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {t(locale, `bizMode_${mode}` as const)}
                      </span>
                      {active && (
                        <Check className="h-4 w-4 text-[#0071e3] shrink-0 dark:text-[#2997ff]" />
                      )}
                    </div>
                    <p className="text-[12px] text-[#6e6e73] mt-1.5 leading-relaxed dark:text-[#a1a1a6]">
                      {t(locale, `bizModeDesc_${mode}` as const)}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. TopBar Primary Action & CRM Deal Conversion Targets */}
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] divide-y divide-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a]/60 dark:divide-[#2c2c2e]">
            <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="max-w-md">
                <div className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'custPrimaryActionHeading')}
                </div>
                <div className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                  {t(locale, 'custPrimaryActionDesc')}
                </div>
              </div>
              <select
                value={custPrimaryAction}
                onChange={(e) =>
                  setCustPrimaryAction(e.target.value as PrimaryActionMode)
                }
                className="px-4 py-2 text-[13px] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e] dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
              >
                {PRIMARY_ACTION_MODES.map((m) => (
                  <option key={m} value={m}>
                    {t(locale, `quickAct_${m}` as const)}
                  </option>
                ))}
              </select>
            </div>

            <div className="p-6 space-y-3">
              <div>
                <div className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'custDealTargetsHeading')}
                </div>
                <div className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                  {t(locale, 'custDealTargetsDesc')}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                {DEAL_CONVERSION_OPTIONS.map((target) => {
                  const checked = custDealTargets.includes(target);
                  return (
                    <label
                      key={target}
                      className={`flex items-center gap-3 px-4 py-2.5 rounded-full border cursor-pointer transition-colors ${
                        checked
                          ? 'border-[#0071e3] bg-[#0071e3]/5 text-[#1d1d1f] dark:text-[#f5f5f7]'
                          : 'border-[#d2d2d7]/70 text-[#6e6e73] hover:border-[#86868b] dark:border-[#38383a]/70 dark:text-[#a1a1a6] dark:hover:border-[#636366]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setCustDealTargets((prev) =>
                            prev.includes(target)
                              ? prev.filter((x) => x !== target)
                              : [...prev, target],
                          )
                        }
                        className="accent-[#0071e3]"
                      />
                      <span className="text-[13px] font-medium">
                        {t(locale, `dealTarget_${target}` as const)}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 3. Sidebar Navigation Visibility & Order */}
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 space-y-4 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div>
              <div className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'custSidebarHeading')}
              </div>
              <div className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                {t(locale, 'custSidebarDesc')}
              </div>
            </div>

            <div className="divide-y divide-[#f5f5f7] border border-[#d2d2d7]/60 rounded-[16px] overflow-hidden dark:divide-[#2c2c2e] dark:border-[#38383a]/60">
              {custSidebarOrder.map((sec, idx) => {
                const isHidden = custHiddenSections.includes(sec);
                const label =
                  sec === 'contracts'
                    ? t(locale, 'contractsNav')
                    : sec === 'files'
                      ? t(locale, 'filesNav')
                      : sec === 'modules'
                        ? t(locale, 'modules')
                        : tModuleName(locale, sec as Parameters<typeof tModuleName>[1]);
                return (
                  <div
                    key={sec}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 bg-white dark:bg-[#1c1c1e]"
                  >
                    <span
                      className={`text-[13.5px] font-medium ${
                        isHidden ? 'text-[#86868b] line-through dark:text-[#8e8e93]' : 'text-[#1d1d1f] dark:text-[#f5f5f7]'
                      }`}
                    >
                      {label}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        aria-label={t(locale, 'custMoveUp')}
                        onClick={() =>
                          setCustSidebarOrder((prev) => {
                            if (idx === 0) return prev;
                            const next = [...prev];
                            [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                            return next;
                          })
                        }
                        className="h-7 w-7 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#424245] hover:bg-[#e8e8ed] disabled:opacity-35 dark:bg-[#2c2c2e] dark:text-[#d1d1d6] dark:hover:bg-[#3a3a3c]"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === custSidebarOrder.length - 1}
                        aria-label={t(locale, 'custMoveDown')}
                        onClick={() =>
                          setCustSidebarOrder((prev) => {
                            if (idx === prev.length - 1) return prev;
                            const next = [...prev];
                            [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                            return next;
                          })
                        }
                        className="h-7 w-7 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#424245] hover:bg-[#e8e8ed] disabled:opacity-35 dark:bg-[#2c2c2e] dark:text-[#d1d1d6] dark:hover:bg-[#3a3a3c]"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setCustHiddenSections((prev) =>
                            prev.includes(sec)
                              ? prev.filter((x) => x !== sec)
                              : [...prev, sec],
                          )
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1 text-[12px] font-medium rounded-full transition-colors ${
                          isHidden
                            ? 'bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]'
                            : 'bg-[#0071e3]/10 text-[#0066cc] dark:text-[#2997ff]'
                        }`}
                      >
                        {isHidden ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {isHidden
                            ? t(locale, 'custHidden')
                            : t(locale, 'custVisible')}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 4. Workspace Terminology & Label Overrides */}
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 space-y-4 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'custLabelsHeading')}
                </div>
                <div className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                  {t(locale, 'custLabelsDesc')}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCustLabels({})}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-medium text-[#424245] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full self-start sm:self-auto whitespace-nowrap dark:text-[#d1d1d6] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t(locale, 'custLabelsResetBtn')}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {CUSTOMIZABLE_LABEL_KEYS.map((key) => {
                const defaultText = tDefault(locale, key);
                return (
                  <div key={key} className="space-y-1">
                    <label className="block text-[11.5px] text-[#6e6e73] px-1 dark:text-[#a1a1a6]">
                      {t(locale, 'custDefaultLabelHint')} {defaultText}
                    </label>
                    <input
                      value={custLabels[key] ?? ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCustLabels((prev) => {
                          const next = { ...prev };
                          if (val.trim()) {
                            next[key] = val;
                          } else {
                            delete next[key];
                          }
                          return next;
                        });
                      }}
                      placeholder={defaultText}
                      className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full text-[#1d1d1f] placeholder:text-[#86868b] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:text-[#f5f5f7] dark:placeholder:text-[#8e8e93] dark:focus:bg-[#1c1c1e]"
                    />
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end">
            <button
              type="button"
              disabled={custSaving}
              onClick={async () => {
                setCustSaving(true);
                setCustSaved(false);
                const ok = await updateWorkspaceUiConfig({
                  primaryActionMode: custPrimaryAction,
                  dealConversionTargets: custDealTargets,
                  hiddenNavSections: custHiddenSections,
                  sidebarOrder: custSidebarOrder,
                  labelOverrides: custLabels,
                });
                setCustSaving(false);
                if (ok) setCustSaved(true);
              }}
              className="px-6 py-2.5 text-[13.5px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full transition-colors disabled:opacity-50"
            >
              {custSaving ? t(locale, 'contractSaving') : t(locale, 'custSaveBtn')}
            </button>
          </div>
        </div>
      )}

      {/* CREATE / EDIT CUSTOM ACCESS ROLE MODAL */}
      {roleModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setRoleModalOpen(false)}
        >
          <form
            onSubmit={handleSaveCustomRole}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6 max-h-[90vh] overflow-y-auto dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {editingRoleId
                  ? t(locale, 'hrEditCustomRoleTitle')
                  : t(locale, 'hrNewCustomRoleBtn')}
              </h3>
              <button
                type="button"
                onClick={() => setRoleModalOpen(false)}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] hover:text-[#1d1d1f] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                {t(locale, 'hrCustomRoleNameLabel')}
              </label>
              <input
                required
                value={customRoleName}
                onChange={(e) => setCustomRoleName(e.target.value)}
                placeholder={t(locale, 'hrCustomRoleNamePh')}
                className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                {t(locale, 'hrCustomRoleDescLabel')}
              </label>
              <input
                value={customRoleDesc}
                onChange={(e) => setCustomRoleDesc(e.target.value)}
                placeholder={t(locale, 'hrCustomRoleDescPh')}
                className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3.5 bg-[#f5f5f7]/60 border border-[#d2d2d7]/60 rounded-[16px] dark:bg-[#2c2c2e]/60 dark:border-[#38383a]/60">
              <div>
                <div className="text-[12.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {locale === 'fa' ? 'محدوده مشاهده داده' : 'Data Visibility Scope'}
                </div>
                <div className="text-[11.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                  {locale === 'fa'
                    ? 'مشخص کنید اعضای این نقش همه مشتریان و سفارش‌ها را ببینند یا فقط رکوردهای خودشان را.'
                    : 'Choose whether members with this role see all workspace records or only their own.'}
                </div>
              </div>
              <div className="inline-flex items-center gap-1 p-1 bg-[#e8e8ed]/80 rounded-full shrink-0 self-start sm:self-center dark:bg-[#3a3a3c]/80">
                <button
                  type="button"
                  onClick={() => setCustomRoleDataScope('all')}
                  className={`px-3 py-1.5 text-[12px] font-medium rounded-full transition-all whitespace-nowrap ${
                    customRoleDataScope === 'all'
                      ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                      : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                  }`}
                >
                  {locale === 'fa' ? 'کل سازمان' : 'All Workspace'}
                </button>
                <button
                  type="button"
                  onClick={() => setCustomRoleDataScope('department')}
                  className={`px-3 py-1.5 text-[12px] font-medium rounded-full transition-all whitespace-nowrap ${
                    customRoleDataScope === 'department'
                      ? 'bg-white text-[#0066cc] shadow-[0_1px_4px_rgba(0,0,0,0.08)] dark:bg-[#1c1c1e] dark:text-[#2997ff]'
                      : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                  }`}
                >
                  {locale === 'fa' ? 'دپارتمان خودش' : 'Own Department'}
                </button>
                <button
                  type="button"
                  onClick={() => setCustomRoleDataScope('own')}
                  className={`px-3 py-1.5 text-[12px] font-medium rounded-full transition-all whitespace-nowrap ${
                    customRoleDataScope === 'own'
                      ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                      : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                  }`}
                >
                  {locale === 'fa' ? 'فقط خودش' : 'Own Only'}
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-[12px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'hrSelectPermissionsLabel')} ({customRolePerms.length})
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#f5f5f7]/60 border border-[#d2d2d7]/60 rounded-[16px] p-4 dark:bg-[#2c2c2e]/60 dark:border-[#38383a]/60">
                {PERMISSION_GROUPS.map((group) => (
                  <div key={group.groupLabelEn} className="space-y-1.5">
                    <div className="text-[11.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {locale === 'fa' ? group.groupLabelFa : group.groupLabelEn}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {group.permissions.map((perm) => {
                        const checked = customRolePerms.includes(perm);
                        return (
                          <button
                            key={perm}
                            type="button"
                            onClick={() => toggleRolePermission(perm)}
                            className={`px-2.5 py-1 text-[11.5px] font-mono rounded-full border transition-all ${
                              checked
                                ? 'bg-[#0071e3] text-white border-[#0071e3]'
                                : 'bg-white text-[#424245] border-[#d2d2d7] hover:bg-[#f5f5f7] dark:bg-[#1c1c1e] dark:text-[#d1d1d6] dark:border-[#38383a] dark:hover:bg-[#2c2c2e]'
                            }`}
                          >
                            {perm}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRoleModalOpen(false)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={roleBusy || customRolePerms.length === 0}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
              >
                {roleBusy ? t(locale, 'savingEllipsis') : t(locale, 'save')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Team Member Modal */}
      {editingMember && (
        <div className="fixed inset-0 z-50 bg-black/35 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditMember}
            className="bg-white border border-[#d2d2d7]/70 rounded-[22px] max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-xl dark:bg-[#1c1c1e] dark:border-[#38383a]/70"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-[18px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {locale === 'fa' ? 'ویرایش عضو تیم' : 'Edit Team Member'}
                </h3>
                <p className="text-[12px] text-[#6e6e73] font-mono mt-0.5 dark:text-[#a1a1a6]">
                  {editingMember.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                aria-label={t(locale, 'close')}
                className="p-1.5 text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-[12px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {locale === 'fa' ? 'نام و نام خانوادگی' : 'Full Name'}
                </label>
                <input
                  required
                  minLength={2}
                  type="text"
                  value={editMemberName}
                  onChange={(e) => setEditMemberName(e.target.value)}
                  className="w-full px-4 py-2.5 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-[12px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {t(locale, 'rbacRoleColHeader')}
                  </label>
                  <select
                    value={editMemberRole}
                    onChange={(e) => {
                      const nextRole = e.target.value as WorkspaceRole;
                      setEditMemberRole(nextRole);
                      if (nextRole === 'owner' || nextRole === 'admin') {
                        setEditMemberDataScope('all');
                      }
                    }}
                    className="w-full px-4 py-2.5 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  >
                    {ALL_ROLES.filter(
                      (r) => user?.role === 'owner' || r !== 'owner',
                    ).map((r) => (
                      <option key={r} value={r}>
                        {tRoleName(locale, r)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[12px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {locale === 'fa' ? 'محدوده مشاهده داده' : 'Data Scope'}
                  </label>
                  <select
                    disabled={
                      editMemberRole === 'owner' || editMemberRole === 'admin'
                    }
                    value={
                      editMemberRole === 'owner' || editMemberRole === 'admin'
                        ? 'all'
                        : editMemberDataScope
                    }
                    onChange={(e) =>
                      setEditMemberDataScope(
                        e.target.value as DataVisibilityScope,
                      )
                    }
                    className="w-full px-4 py-2.5 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] disabled:opacity-60 dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  >
                    <option value="all">
                      {locale === 'fa' ? 'کل سازمان' : 'All workspace'}
                    </option>
                    <option value="department">
                      {locale === 'fa' ? 'دپارتمان خودش' : 'Own department'}
                    </option>
                    <option value="own">
                      {locale === 'fa' ? 'فقط اطلاعات خودش' : 'Own records only'}
                    </option>
                  </select>
                </div>
              </div>

              {(editMemberRole === 'owner' || editMemberRole === 'admin') && (
                <p className="text-[12px] text-[#6e6e73] bg-[#f5f5f7] px-3.5 py-2 rounded-[12px] dark:text-[#a1a1a6] dark:bg-[#2c2c2e]">
                  {locale === 'fa'
                    ? 'نقش‌های مالک و مدیر سیستم همیشه به کل داده‌های سازمان دسترسی دارند. برای محدودسازی به دپارتمان یا رکوردهای شخصی، نقش را به «مدیر بخش»، «عضو» یا «بیننده» تغییر دهید.'
                    : 'Owner and Admin roles always retain full workspace visibility. Switch role to Manager, Member, or Viewer to restrict data scope.'}
                </p>
              )}

              {editingMember.userId !== user?.id && (
                <div className="space-y-1.5">
                  <label className="block text-[12px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {t(locale, 'status')}
                  </label>
                  <select
                    value={editMemberStatus}
                    onChange={(e) =>
                      setEditMemberStatus(
                        e.target.value as 'active' | 'suspended',
                      )
                    }
                    className="w-full px-4 py-2.5 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  >
                    <option value="active">{t(locale, 'active')}</option>
                    <option value="suspended">{t(locale, 'suspended')}</option>
                  </select>
                </div>
              )}

              {canWriteHr && (
                <div className="p-4 rounded-[16px] bg-[#f5f5f7]/70 border border-[#d2d2d7]/70 space-y-3 dark:bg-[#2c2c2e]/70 dark:border-[#38383a]/70">
                  <div className="text-[12.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {locale === 'fa'
                      ? 'پروفایل سازمانی و نقش سفارشی'
                      : 'HR Profile & Custom Access Role'}
                  </div>
                  <div className="space-y-2.5">
                    <input
                      type="text"
                      value={editMemberJobTitle}
                      onChange={(e) => setEditMemberJobTitle(e.target.value)}
                      placeholder={t(locale, 'teamInviteJobTitlePh')}
                      className="w-full px-3.5 py-2 text-[12.5px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <select
                        value={editMemberDeptId}
                        onChange={(e) => setEditMemberDeptId(e.target.value)}
                        className="w-full px-3.5 py-2 text-[12.5px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                      >
                        <option value="">
                          {t(locale, 'hrSelectDepartmentLabel')}
                        </option>
                        {(state.hrDepartments ?? []).map((dept) => (
                          <option key={dept.id} value={dept.id}>
                            {pickText(dept.name, locale)} ({dept.code})
                          </option>
                        ))}
                      </select>
                      <select
                        value={editMemberCustomRoleId}
                        onChange={(e) =>
                          setEditMemberCustomRoleId(e.target.value)
                        }
                        className="w-full px-3.5 py-2 text-[12.5px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                      >
                        <option value="">
                          {t(locale, 'hrNoCustomRoleOption')}
                        </option>
                        {(state.hrCustomRoles ?? []).map((cr) => (
                          <option key={cr.id} value={cr.id}>
                            {pickText(cr.name, locale)}
                            {cr.dataScope === 'own'
                              ? locale === 'fa'
                                ? ' (فقط خودش)'
                                : ' (Own)'
                              : cr.dataScope === 'department'
                                ? locale === 'fa'
                                  ? ' (دپارتمان)'
                                  : ' (Dept)'
                                : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={savingEditMember || editMemberName.trim().length < 2}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
              >
                {savingEditMember ? t(locale, 'savingEllipsis') : t(locale, 'save')}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingRemoveMember)}
        locale={locale}
        title={locale === 'fa' ? 'حذف عضو از تیم' : 'Remove Team Member'}
        description={
          pendingRemoveMember
            ? locale === 'fa'
              ? `آیا از حذف «${pendingRemoveMember.fullName}» (${pendingRemoveMember.email}) از این فضای کاری اطمینان دارید؟`
              : `Remove "${pendingRemoveMember.fullName}" (${pendingRemoveMember.email}) from this workspace?`
            : ''
        }
        confirmLabel={t(locale, 'remove')}
        cancelLabel={t(locale, 'cancel')}
        tone="danger"
        onCancel={() => setPendingRemoveMember(null)}
        onConfirm={() => {
          if (pendingRemoveMember) {
            void handleRemoveMember(pendingRemoveMember.membershipId);
          }
        }}
      />
    </div>
  );
}

