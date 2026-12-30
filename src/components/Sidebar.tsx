import React, { useEffect, useRef, useState } from 'react';
import {
  Blocks,
  Briefcase,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronsUpDown,
  Cloud,
  FileSignature,
  FolderKanban,
  FolderOpen,
  Globe,
  HardDrive,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Moon,
  MoreHorizontal,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Receipt,
  Settings,
  Shield,
  ShoppingCart,
  Sparkles,
  Sun,
  Users,
  Workflow,
  X,
} from 'lucide-react';
import { pickText } from '../lib/format';
import { getTodayIsoDate } from '../lib/jalali';
import { t, tModuleName, tRoleName } from '../lib/i18n';
import {
  BUSINESS_TEMPLATES,
  type OnboardingBusinessTemplateId,
} from '../lib/countries';
import { OnboardingSetupFields } from './OnboardingSetupFields';
import { isTauriDesktop } from '../lib/desktopBridge';
import { canAccessNavSection } from '../lib/permissions';
import { useTheme } from '../lib/theme';
import { useWorkspace } from '../store/useWorkspaceStore';
import type { ModuleId, NavSection } from '../types/os';

const MODULE_ICONS: Record<ModuleId, React.ComponentType<{ className?: string }>> = {
  crm: Users,
  sales: ShoppingCart,
  inventory: Package,
  projects: FolderKanban,
  finance: Receipt,
  automation: Workflow,
  hr: Briefcase,
  marketing: Megaphone,
  website: Globe,
};

const PRIMARY_CORE_SECTIONS = new Set<NavSection>([
  'crm',
  'sales',
  'projects',
  'finance',
  'inventory',
]);

interface SidebarProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  agentOpen: boolean;
}

interface SidebarNavItem {
  id: NavSection;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

export function Sidebar({
  activeSection,
  onSelect,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  agentOpen,
}: SidebarProps) {
  const {
    state,
    user,
    publicPlatformConfig,
    workspaces,
    hasPermission,
    isModuleEnabled,
    switchWorkspace,
    createWorkspace,
    logout,
  } = useWorkspace();
  const { isDark, toggleLightDark } = useTheme();

  const insideTauri = isTauriDesktop();
  const isDesktopLocal = Boolean(publicPlatformConfig?.isDesktop);
  const showDesktopModeRow = insideTauri || isDesktopLocal;
  const effectiveIsPlatformAdmin =
    Boolean(user?.isPlatformAdmin) && !insideTauri && !isDesktopLocal;

  const { locale, uiConfig } = state.config;
  const isFa = locale === 'fa';

  const hiddenSet = new Set<NavSection>(uiConfig?.hiddenNavSections ?? []);
  const orderList = uiConfig?.sidebarOrder ?? [];
  const sortByOrder = <T extends { id: NavSection }>(items: T[]): T[] => {
    if (orderList.length === 0) return items;
    const rank = new Map<NavSection, number>(orderList.map((s, idx) => [s, idx]));
    return [...items].sort((a, b) => {
      const ra = rank.has(a.id) ? rank.get(a.id)! : 999;
      const rb = rank.has(b.id) ? rank.get(b.id)! : 999;
      return ra - rb;
    });
  };

  const allWorkspaceItems: SidebarNavItem[] = sortByOrder([
    ...state.modules
      .filter(
        (m) =>
          m.enabled &&
          !hiddenSet.has(m.id) &&
          canAccessNavSection(m.id, hasPermission, isModuleEnabled, user?.isPlatformAdmin),
      )
      .map((mod) => ({
        id: mod.id as NavSection,
        label: tModuleName(locale, mod.id),
        Icon: MODULE_ICONS[mod.id],
      })),
    ...(canAccessNavSection('contracts', hasPermission, isModuleEnabled, user?.isPlatformAdmin) &&
    !hiddenSet.has('contracts')
      ? [
          {
            id: 'contracts' as NavSection,
            label: t(locale, 'contractsNav'),
            Icon: FileSignature,
          },
        ]
      : []),
    ...(canAccessNavSection('files', hasPermission, isModuleEnabled, user?.isPlatformAdmin) &&
    !hiddenSet.has('files')
      ? [
          {
            id: 'files' as NavSection,
            label: t(locale, 'filesNav'),
            Icon: FolderOpen,
          },
        ]
      : []),
    ...(canAccessNavSection('modules', hasPermission, isModuleEnabled, user?.isPlatformAdmin) &&
    !hiddenSet.has('modules')
      ? [
          {
            id: 'modules' as NavSection,
            label: t(locale, 'modules'),
            Icon: Blocks,
          },
        ]
      : []),
  ]);

  const rawPrimaryItems = allWorkspaceItems.filter((item) =>
    PRIMARY_CORE_SECTIONS.has(item.id),
  );
  const rawSecondaryItems = allWorkspaceItems.filter(
    (item) => !PRIMARY_CORE_SECTIONS.has(item.id),
  );

  // If no primary modules are active, promote secondary items directly so the rail is never empty.
  const primaryItems = rawPrimaryItems.length > 0 ? rawPrimaryItems : rawSecondaryItems;
  const secondaryItems = rawPrimaryItems.length > 0 ? rawSecondaryItems : [];
  const activeInSecondary = secondaryItems.some((item) => item.id === activeSection);

  const footerNavItems: SidebarNavItem[] = [
    {
      id: 'settings',
      label: t(locale, 'settings'),
      Icon: Settings,
    },
    ...(canAccessNavSection('platform', hasPermission, isModuleEnabled, effectiveIsPlatformAdmin)
      ? [
          {
            id: 'platform' as NavSection,
            label: t(locale, 'platformAdmin'),
            Icon: Shield,
          },
        ]
      : []),
  ];

  const [moreOpen, setMoreOpen] = useState<boolean>(activeInSecondary);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [newWsModalOpen, setNewWsModalOpen] = useState(false);
  const [newWsName, setNewWsName] = useState('');
  const [newWsCountryCode, setNewWsCountryCode] = useState<string>(
    state.config.countryCode ||
      (locale === 'fa'
        ? 'IR'
        : locale === 'de'
          ? 'DE'
          : locale === 'it'
            ? 'IT'
            : locale === 'es'
              ? 'ES'
              : 'US'),
  );
  const [newWsBusinessTemplate, setNewWsBusinessTemplate] =
    useState<OnboardingBusinessTemplateId>('service');
  const [newWsModules, setNewWsModules] = useState<ModuleId[]>([
    ...BUSINESS_TEMPLATES[0].modules,
  ]);
  const [newWsIncludeDemo, setNewWsIncludeDemo] = useState(false);
  const [creatingWs, setCreatingWs] = useState(false);

  const sidebarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (activeInSecondary) {
      setMoreOpen(true);
    }
  }, [activeInSecondary]);

  useEffect(() => {
    if (!switcherOpen && !userMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (sidebarRef.current && !sidebarRef.current.contains(e.target as Node)) {
        setSwitcherOpen(false);
        setUserMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSwitcherOpen(false);
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [switcherOpen, userMenuOpen]);

  const currentWsSummary = workspaces.find((w) => w.id === state.config.id);
  const workspaceDisplayName = pickText(state.config.name, locale);
  const workspaceMonogram = (workspaceDisplayName.trim().charAt(0) || 'B').toUpperCase();
  const userMonogram = (user?.fullName?.trim().charAt(0) || 'U').toUpperCase();

  const handleSelectSection = (section: NavSection) => {
    setSwitcherOpen(false);
    setUserMenuOpen(false);
    onSelect(section);
    onCloseMobile();
  };

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWsName.trim()) return;
    setCreatingWs(true);
    const ok = await createWorkspace({
      nameFa: newWsName.trim(),
      nameEn: newWsName.trim(),
      preset: newWsCountryCode === 'IR' ? 'iran' : 'global',
      countryCode: newWsCountryCode,
      locale,
      businessTemplate: newWsBusinessTemplate,
      enabledModules: newWsModules,
      includeDemoData: newWsIncludeDemo,
    });
    setCreatingWs(false);
    if (ok) {
      setNewWsName('');
      setNewWsModalOpen(false);
      setSwitcherOpen(false);
      onSelect('overview');
    }
  };

  const navItemClass = (active: boolean, isCompact: boolean) =>
    isCompact
      ? `w-10 h-10 mx-auto flex items-center justify-center rounded-[10px] transition-colors duration-150 ${
          active
            ? 'bg-[#1d1d1f] dark:bg-[#0071e3] text-white'
            : 'text-[#424245] dark:text-[#d1d1d6] hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7]'
        }`
      : `w-full flex items-center gap-3 px-3 py-2 text-[13.5px] rounded-[10px] transition-colors duration-150 text-start whitespace-nowrap ${
          active
            ? 'bg-[#1d1d1f] dark:bg-[#0071e3] text-white font-medium'
            : 'text-[#424245] dark:text-[#d1d1d6] hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7]'
        }`;

  const iconClass = (active: boolean) =>
    `h-4 w-4 shrink-0 transition-opacity ${active ? 'opacity-100' : 'opacity-75'}`;

  const renderNavRow = (item: SidebarNavItem, isCompact: boolean) => {
    const { id, label, Icon, badge } = item;
    const active = activeSection === id;

    return (
      <button
        key={id}
        type="button"
        title={isCompact ? label : undefined}
        aria-label={label}
        aria-current={active ? 'page' : undefined}
        onClick={() => handleSelectSection(id)}
        className={navItemClass(active, isCompact)}
      >
        <Icon className={iconClass(active)} />
        {!isCompact && (
          <span className="flex-1 truncate flex items-center justify-between gap-2">
            <span className="truncate">{label}</span>
            {typeof badge === 'number' && badge > 0 && (
              <span
                className={`px-1.5 py-0.5 text-[10.5px] font-semibold rounded-full tabular-nums ${
                  active
                    ? 'bg-white/20 text-white'
                    : 'bg-[#0071e3]/10 dark:bg-[#2997ff]/15 text-[#0071e3] dark:text-[#2997ff]'
                }`}
              >
                {badge > 99 ? '99+' : badge}
              </span>
            )}
          </span>
        )}
      </button>
    );
  };

  const todayIso = getTodayIsoDate();
  const urgentTasksBadge = (state.workspaceTasks ?? []).filter((wt) => {
    if (wt.status === 'done' || !wt.dueAt) return false;
    if (user) {
      const assignedToMe = wt.assigneeUserId
        ? wt.assigneeUserId === user.id
        : wt.createdByUserId === user.id;
      if (!assignedToMe) return false;
    }
    return wt.dueAt.slice(0, 10) <= todayIso;
  }).length;

  const moreLabel = t(locale, 'moreNav');

  const renderSidebarContent = (isCompact: boolean) => (
    <div className="flex h-full flex-col bg-white dark:bg-[#1c1c1e] border-e border-[#d2d2d7]/70 dark:border-[#38383a]/80">
      {/* Workspace Switcher Header + Collapse Toggle */}
      <div
        className={`relative h-[56px] shrink-0 border-b border-[#d2d2d7]/70 dark:border-[#38383a]/80 flex items-center ${
          isCompact ? 'px-2 justify-center' : 'px-3 justify-between'
        }`}
      >
        {isCompact ? (
          <button
            type="button"
            title={workspaceDisplayName}
            aria-label={workspaceDisplayName}
            onClick={() => {
              setUserMenuOpen(false);
              setSwitcherOpen((prev) => !prev);
            }}
            className="w-9 h-9 rounded-[10px] bg-[#1d1d1f] dark:bg-[#2c2c2e] text-white font-display text-[14px] font-semibold flex items-center justify-center hover:bg-[#3a3a3c] transition-colors"
          >
            {workspaceMonogram}
          </button>
        ) : (
          <div className="w-full flex items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={() => {
                setUserMenuOpen(false);
                setSwitcherOpen((prev) => !prev);
              }}
              className="flex-1 min-w-0 flex items-center justify-between gap-2 px-2 py-1 rounded-[10px] hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e] transition-colors text-start"
            >
              <div className="min-w-0">
                <div className="font-display text-[14px] font-semibold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7] truncate leading-tight">
                  {workspaceDisplayName}
                </div>
                <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93] truncate leading-tight mt-0.5">
                  {currentWsSummary
                    ? pickText(currentWsSummary.organizationName, locale)
                    : t(locale, 'brand')}
                </div>
              </div>
              <ChevronsUpDown className="h-3.5 w-3.5 text-[#86868b] dark:text-[#8e8e93] shrink-0" />
            </button>

            <button
              type="button"
              onClick={onToggleCollapse}
              title={t(locale, 'sidebarCollapse')}
              aria-label={t(locale, 'sidebarCollapse')}
              className="hidden lg:flex h-8 w-8 items-center justify-center rounded-[9px] text-[#6e6e73] dark:text-[#a1a1a6] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e] shrink-0 transition-colors"
            >
              <PanelLeftClose className="h-4 w-4 rtl:scale-x-[-1]" />
            </button>

            <button
              type="button"
              onClick={onCloseMobile}
              aria-label={t(locale, 'close')}
              className="lg:hidden h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] dark:bg-[#2c2c2e] text-[#6e6e73] dark:text-[#a1a1a6] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {switcherOpen && (
          <div
            className={
              isCompact
                ? 'absolute start-full top-2 ms-2.5 w-64 p-1.5 bg-white dark:bg-[#1c1c1e] border border-[#d2d2d7] dark:border-[#38383a] rounded-[14px] shadow-[0_18px_48px_rgba(0,0,0,0.14)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.45)] space-y-1 z-50'
                : 'absolute top-full start-2.5 end-2.5 mt-1.5 p-1.5 bg-white dark:bg-[#1c1c1e] border border-[#d2d2d7] dark:border-[#38383a] rounded-[14px] shadow-[0_18px_48px_rgba(0,0,0,0.14)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.45)] space-y-1 z-50'
            }
          >
            <div className="px-2.5 py-1 text-[11px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
              {t(locale, 'yourWorkspaces')}
            </div>
            <div className="max-h-48 overflow-y-auto space-y-0.5">
              {workspaces.map((ws) => {
                const isActive = ws.id === state.config.id;
                return (
                  <button
                    key={ws.id}
                    type="button"
                    onClick={() => {
                      setSwitcherOpen(false);
                      void switchWorkspace(ws.id);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[9px] text-start text-[12.5px] transition-colors ${
                      isActive
                        ? 'bg-[#f5f5f7] dark:bg-[#2c2c2e] text-[#1d1d1f] dark:text-[#f5f5f7] font-medium'
                        : 'text-[#424245] dark:text-[#d1d1d6] hover:bg-[#f5f5f7]/70 dark:hover:bg-[#2c2c2e]/70'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate">{pickText(ws.name, locale)}</div>
                      <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6] truncate">
                        {pickText(ws.organizationName, locale)} · {tRoleName(locale, ws.role)}
                      </div>
                    </div>
                    {isActive && <Check className="h-3.5 w-3.5 text-[#0071e3] dark:text-[#2997ff] shrink-0" />}
                  </button>
                );
              })}
            </div>

            {hasPermission('workspaces:create') && (
              <div className="pt-1 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                <button
                  type="button"
                  onClick={() => {
                    setSwitcherOpen(false);
                    setNewWsModalOpen(true);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 text-[12.5px] font-medium text-[#0066cc] dark:text-[#2997ff] hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e] rounded-[9px] transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t(locale, 'newWorkspace')}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Main Flat Navigation */}
      <nav
        className={`flex-1 overflow-y-auto ${
          isCompact ? 'px-2 py-3 space-y-1.5' : 'px-3 py-3.5 space-y-1'
        }`}
      >
        {isCompact && (
          <div className="flex justify-center pb-1">
            <button
              type="button"
              onClick={onToggleCollapse}
              title={t(locale, 'sidebarExpand')}
              aria-label={t(locale, 'sidebarExpand')}
              className="w-10 h-9 rounded-[10px] flex items-center justify-center text-[#6e6e73] dark:text-[#a1a1a6] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e] transition-colors"
            >
              <PanelLeftOpen className="h-4 w-4 rtl:scale-x-[-1]" />
            </button>
          </div>
        )}

        {/* AI Assistant — Full-Screen AI Workspace Entry */}
        <div className={isCompact ? 'pb-1.5 mb-1 border-b border-[#d2d2d7]/50 dark:border-[#38383a]/70' : 'pb-2 mb-1.5 border-b border-[#d2d2d7]/50 dark:border-[#38383a]/70'}>
          <button
            type="button"
            title={isCompact ? t(locale, 'aiNavLabel') : undefined}
            aria-label={t(locale, 'aiNavLabel')}
            aria-current={activeSection === 'ai' ? 'page' : undefined}
            onClick={() => handleSelectSection('ai')}
            className={
              isCompact
                ? `w-10 h-10 mx-auto flex items-center justify-center rounded-[10px] transition-colors duration-150 ${
                    activeSection === 'ai'
                      ? 'bg-[#0071e3] text-white shadow-xs'
                      : 'bg-[#0071e3]/[0.08] dark:bg-[#2997ff]/[0.14] text-[#0066cc] dark:text-[#4aa8ff] hover:bg-[#0071e3]/[0.14] dark:hover:bg-[#2997ff]/[0.22]'
                  }`
                : `w-full flex items-center gap-3 px-3 py-2 text-[13.5px] font-medium rounded-[10px] transition-colors duration-150 text-start whitespace-nowrap ${
                    activeSection === 'ai'
                      ? 'bg-[#0071e3] text-white shadow-xs'
                      : 'bg-[#0071e3]/[0.07] dark:bg-[#2997ff]/[0.12] text-[#0066cc] dark:text-[#4aa8ff] hover:bg-[#0071e3]/[0.13] dark:hover:bg-[#2997ff]/[0.2]'
                  }`
            }
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            {!isCompact && (
              <span className="flex-1 truncate flex items-center justify-between gap-2">
                <span className="truncate">{t(locale, 'aiNavLabel')}</span>
                {agentOpen && activeSection !== 'ai' && (
                  <span className="text-[10.5px] font-medium opacity-75">
                    {t(locale, 'aiDockSidePanel')}
                  </span>
                )}
              </span>
            )}
          </button>
        </div>

        {/* Overview & Central Tasks */}
        {renderNavRow(
          {
            id: 'overview',
            label: t(locale, 'overview'),
            Icon: LayoutDashboard,
          },
          isCompact,
        )}
        {!hiddenSet.has('tasks') &&
          renderNavRow(
            {
              id: 'tasks',
              label: t(locale, 'tasksNav'),
              Icon: CheckSquare,
              badge: urgentTasksBadge,
            },
            isCompact,
          )}

        {/* Primary Core Modules */}
        {primaryItems.length > 0 && (
          <div className="pt-2 space-y-0.5">
            {primaryItems.map((item) => renderNavRow(item, isCompact))}
          </div>
        )}

        {/* Collapsible Secondary Modules ("More") */}
        {secondaryItems.length > 0 && (
          <div className="pt-2 mt-2 border-t border-[#d2d2d7]/50 dark:border-[#38383a]/70 space-y-0.5">
            <button
              type="button"
              onClick={() => setMoreOpen((prev) => !prev)}
              aria-expanded={moreOpen}
              title={isCompact ? moreLabel : undefined}
              className={
                isCompact
                  ? 'w-10 h-9 mx-auto flex items-center justify-center rounded-[10px] text-[#6e6e73] dark:text-[#a1a1a6] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e] transition-colors'
                  : 'w-full flex items-center justify-between gap-2 px-3 py-1.5 text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] rounded-[8px] transition-colors'
              }
            >
              {isCompact ? (
                <MoreHorizontal className="h-4 w-4" />
              ) : (
                <>
                  <span>{moreLabel}</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-[#86868b] dark:text-[#8e8e93] transition-transform duration-150 ${
                      moreOpen ? 'rotate-180' : ''
                    }`}
                  />
                </>
              )}
            </button>

            {moreOpen && (
              <div className="space-y-0.5 pt-0.5">
                {secondaryItems.map((item) => renderNavRow(item, isCompact))}
              </div>
            )}
          </div>
        )}
      </nav>

      {/* Bottom Utility + User Profile Menu */}
      <div
        className={`border-t border-[#d2d2d7]/60 dark:border-[#38383a]/80 ${
          isCompact
            ? 'p-2 space-y-1.5'
            : 'p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] lg:pb-3 space-y-1.5'
        }`}
      >
        <div className="space-y-0.5">
          {footerNavItems.map((item) => renderNavRow(item, isCompact))}
        </div>

        {user && (
          <div className="relative pt-1.5 border-t border-[#d2d2d7]/40 dark:border-[#38383a]/60">
            <button
              type="button"
              onClick={() => {
                setSwitcherOpen(false);
                setUserMenuOpen((prev) => !prev);
              }}
              aria-expanded={userMenuOpen}
              aria-haspopup="menu"
              title={isCompact ? `${user.fullName} · ${tRoleName(locale, user.role)}` : undefined}
              className={
                isCompact
                  ? 'w-10 h-10 mx-auto rounded-[10px] flex items-center justify-center hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e] transition-colors'
                  : 'w-full flex items-center justify-between gap-2.5 px-2 py-1.5 rounded-[10px] hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e] transition-colors text-start'
              }
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-full bg-[#f5f5f7] dark:bg-[#2c2c2e] border border-[#d2d2d7]/80 dark:border-[#38383a] flex items-center justify-center text-[11.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] shrink-0">
                  {userMonogram}
                </div>
                {!isCompact && (
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7] truncate leading-tight">
                      {user.fullName}
                    </div>
                    <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93] truncate leading-tight mt-0.5">
                      {tRoleName(locale, user.role)}
                      {effectiveIsPlatformAdmin ? ` · ${t(locale, 'superAdminBadge')}` : ''}
                    </div>
                  </div>
                )}
              </div>
              {!isCompact && (
                <ChevronsUpDown className="h-3.5 w-3.5 text-[#86868b] dark:text-[#8e8e93] shrink-0" />
              )}
            </button>

            {userMenuOpen && (
              <div
                role="menu"
                className={
                  isCompact
                    ? 'absolute start-full bottom-0 ms-2.5 w-56 p-1.5 bg-white dark:bg-[#1c1c1e] border border-[#d2d2d7] dark:border-[#38383a] rounded-[14px] shadow-[0_18px_48px_rgba(0,0,0,0.14)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.45)] z-50'
                    : 'absolute bottom-full start-0 end-0 mb-2 p-1.5 bg-white dark:bg-[#1c1c1e] border border-[#d2d2d7] dark:border-[#38383a] rounded-[14px] shadow-[0_18px_48px_rgba(0,0,0,0.14)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.45)] z-50'
                }
              >
                <div className="px-2.5 py-2 border-b border-[#f5f5f7] dark:border-[#2c2c2e] mb-1">
                  <div className="text-[12.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                    {user.fullName}
                  </div>
                  <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6] truncate">
                    {user.email || tRoleName(locale, user.role)}
                  </div>
                </div>

                <button
                  type="button"
                  role="menuitem"
                  onClick={toggleLightDark}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[9px] text-[12px] text-[#424245] dark:text-[#d1d1d6] hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e] transition-colors text-start mb-0.5"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    {isDark ? (
                      <Sun className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                    ) : (
                      <Moon className="h-3.5 w-3.5 text-[#6e6e73] shrink-0" />
                    )}
                    <span className="truncate">
                      {isDark
                        ? t(locale, 'lightModeLabel')
                        : t(locale, 'darkModeLabel')}
                    </span>
                  </span>
                </button>

                {showDesktopModeRow && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleSelectSection('settings')}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[9px] text-[12px] text-[#424245] dark:text-[#d1d1d6] hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e] transition-colors text-start mb-0.5"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {isDesktopLocal ? (
                        <HardDrive className="h-3.5 w-3.5 text-[#6e6e73] dark:text-[#a1a1a6] shrink-0" />
                      ) : (
                        <Cloud className="h-3.5 w-3.5 text-[#0071e3] dark:text-[#2997ff] shrink-0" />
                      )}
                      <span className="truncate">
                        {isDesktopLocal
                          ? t(locale, 'desktopOfflineLabel')
                          : t(locale, 'desktopOnlineProLabel')}
                      </span>
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setUserMenuOpen(false);
                    void logout();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-[9px] text-[12.5px] text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors text-start"
                >
                  <LogOut className="h-3.5 w-3.5 shrink-0" />
                  <span>{t(locale, 'signOut')}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div ref={sidebarRef} className="shrink-0">
      <aside
        className={`hidden lg:block shrink-0 h-screen sticky top-0 z-40 transition-[width] duration-150 ${
          collapsed ? 'w-[68px]' : 'w-60'
        }`}
      >
        {renderSidebarContent(collapsed)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 max-w-[85vw] h-full">{renderSidebarContent(false)}</div>
          <button
            type="button"
            aria-label={t(locale, 'close')}
            onClick={onCloseMobile}
            className="flex-1 bg-black/40 backdrop-blur-[2px]"
          />
        </div>
      )}

      {newWsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]">
          <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-white dark:bg-[#1c1c1e] border border-[#d2d2d7] dark:border-[#38383a] rounded-[22px] p-6 space-y-5 shadow-[0_20px_50px_rgba(0,0,0,0.18)] dark:shadow-[0_20px_50px_rgba(0,0,0,0.5)]">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'createWorkspaceTitle')}
              </h3>
              <button
                type="button"
                onClick={() => setNewWsModalOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] dark:bg-[#2c2c2e] text-[#6e6e73] dark:text-[#a1a1a6] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
              {t(locale, 'createWorkspaceDesc')}
            </p>
            <form onSubmit={handleCreateWorkspace} className="space-y-4">
              <div>
                <label className="block text-[12.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7] mb-1.5">
                  {t(locale, 'workspaceBranchLabel')}
                </label>
                <input
                  required
                  minLength={2}
                  value={newWsName}
                  onChange={(e) => setNewWsName(e.target.value)}
                  placeholder={t(locale, 'workspaceBranchPlaceholder')}
                  className="w-full px-4 py-2.5 text-[14px] text-[#1d1d1f] dark:text-[#f5f5f7] bg-[#f5f5f7]/70 dark:bg-[#2c2c2e]/80 border border-[#d2d2d7] dark:border-[#38383a] rounded-[12px] focus:bg-white dark:focus:bg-[#1c1c1e] focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors"
                />
              </div>
              <OnboardingSetupFields
                locale={locale}
                countryCode={newWsCountryCode}
                onCountryCodeChange={setNewWsCountryCode}
                businessTemplate={newWsBusinessTemplate}
                onBusinessTemplateChange={setNewWsBusinessTemplate}
                selectedModules={newWsModules}
                onSelectedModulesChange={setNewWsModules}
                compact
              />
              <div className="space-y-1.5">
                <label className="block text-[12px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'wsDataModeLabel')}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewWsIncludeDemo(false)}
                    className={`px-3 py-2 text-[12px] font-medium rounded-full border transition-colors ${
                      !newWsIncludeDemo
                        ? 'border-[#0071e3] bg-[#0071e3]/10 text-[#0066cc] dark:text-[#2997ff]'
                        : 'border-[#d2d2d7] dark:border-[#38383a] text-[#6e6e73] dark:text-[#a1a1a6] hover:border-[#86868b] dark:hover:border-[#636366]'
                    }`}
                  >
                    {t(locale, 'authDataCleanOption')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewWsIncludeDemo(true)}
                    className={`px-3 py-2 text-[12px] font-medium rounded-full border transition-colors ${
                      newWsIncludeDemo
                        ? 'border-[#0071e3] bg-[#0071e3]/10 text-[#0066cc] dark:text-[#2997ff]'
                        : 'border-[#d2d2d7] dark:border-[#38383a] text-[#6e6e73] dark:text-[#a1a1a6] hover:border-[#86868b] dark:hover:border-[#636366]'
                    }`}
                  >
                    {t(locale, 'authDataDemoOption')}
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setNewWsModalOpen(false)}
                  className="px-4 py-2 text-[13px] font-medium text-[#424245] dark:text-[#d1d1d6] bg-[#f5f5f7] dark:bg-[#2c2c2e] rounded-full hover:bg-[#e8e8ed] dark:hover:bg-[#3a3a3c] transition-colors"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={creatingWs}
                  className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
                >
                  {creatingWs
                    ? t(locale, 'creatingEllipsis')
                    : t(locale, 'create')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
