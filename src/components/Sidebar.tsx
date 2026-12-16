import React, { useEffect, useRef, useState } from 'react';
import {
  Blocks,
  Briefcase,
  Check,
  ChevronDown,
  ChevronsUpDown,
  FileSignature,
  FolderKanban,
  FolderOpen,
  Globe,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Receipt,
  Settings,
  Shield,
  ShoppingCart,
  Users,
  Workflow,
  X,
} from 'lucide-react';
import { pickText } from '../lib/format';
import { t, tModuleName, tRoleName } from '../lib/i18n';
import {
  BUSINESS_TEMPLATES,
  type OnboardingBusinessTemplateId,
} from '../lib/countries';
import { OnboardingSetupFields } from './OnboardingSetupFields';
import { isTauriDesktop } from '../lib/desktopBridge';
import { getSectionSubmenus, hasSubTabSupport } from '../lib/navigation';
import { canAccessNavSection } from '../lib/permissions';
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

interface SidebarProps {
  activeSection: NavSection;
  activeSubTab?: string;
  onSelect: (section: NavSection) => void;
  onSelectSubTab: (section: NavSection, subTab: string) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeSection,
  activeSubTab,
  onSelect,
  onSelectSubTab,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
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
  const effectiveIsPlatformAdmin =
    Boolean(user?.isPlatformAdmin) &&
    !isTauriDesktop() &&
    !publicPlatformConfig?.isDesktop;
  const { locale, uiConfig } = state.config;
  const submenuOpts = {
    canManageSettings: hasPermission('settings:manage'),
    canReadMembers: hasPermission('members:read'),
    canManageCustomRoles:
      hasPermission('members:manage') ||
      hasPermission('settings:manage') ||
      hasPermission('hr:write'),
    canReadAudit: hasPermission('audit:read'),
  };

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

  const workspaceNavItems = sortByOrder([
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
  ]);

  const systemNavItems: Array<{
    id: NavSection;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
  }> = [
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
    {
      id: 'settings' as NavSection,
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

  const [expandedSection, setExpandedSection] = useState<NavSection | null>(() =>
    hasSubTabSupport(activeSection) ? activeSection : null,
  );
  const [flyoutSection, setFlyoutSection] = useState<NavSection | null>(null);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [newWsModalOpen, setNewWsModalOpen] = useState(false);
  const [newWsName, setNewWsName] = useState('');
  const [newWsCountryCode, setNewWsCountryCode] = useState<string>(
    state.config.countryCode || (locale === 'fa' ? 'IR' : 'US'),
  );
  const [newWsBusinessTemplate, setNewWsBusinessTemplate] =
    useState<OnboardingBusinessTemplateId>('service');
  const [newWsModules, setNewWsModules] = useState<ModuleId[]>([
    ...BUSINESS_TEMPLATES[0].modules,
  ]);
  const [newWsIncludeDemo, setNewWsIncludeDemo] = useState(false);
  const [creatingWs, setCreatingWs] = useState(false);

  const sidebarRef = useRef<HTMLDivElement | null>(null);

  // Keep active parent section expanded in accordion mode when navigating externally
  useEffect(() => {
    if (hasSubTabSupport(activeSection)) {
      setExpandedSection(activeSection);
    }
  }, [activeSection]);

  // Close collapsed flyouts & workspace switcher on outside click or Escape
  useEffect(() => {
    if (!flyoutSection && !switcherOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (sidebarRef.current && !sidebarRef.current.contains(e.target as Node)) {
        setFlyoutSection(null);
        setSwitcherOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFlyoutSection(null);
        setSwitcherOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [flyoutSection, switcherOpen]);

  const currentWsSummary = workspaces.find((w) => w.id === state.config.id);
  const workspaceDisplayName = pickText(state.config.name, locale);
  const workspaceMonogram = (workspaceDisplayName.trim().charAt(0) || 'B').toUpperCase();
  const userMonogram = (user?.fullName?.trim().charAt(0) || 'U').toUpperCase();

  const handleNavParent = (section: NavSection, isCompact: boolean) => {
    const submenus = getSectionSubmenus(section, submenuOpts);
    if (isCompact) {
      if (submenus.length > 0) {
        onSelect(section);
        setFlyoutSection((prev) => (prev === section ? null : section));
      } else {
        setFlyoutSection(null);
        onSelect(section);
        onCloseMobile();
      }
      return;
    }

    if (submenus.length > 0) {
      if (activeSection === section) {
        setExpandedSection((prev) => (prev === section ? null : section));
      } else {
        onSelect(section);
        setExpandedSection(section);
      }
    } else {
      onSelect(section);
      onCloseMobile();
    }
  };

  const handleSelectChild = (section: NavSection, subId: string) => {
    onSelectSubTab(section, subId);
    setFlyoutSection(null);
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
      ? `w-10 h-10 mx-auto flex items-center justify-center rounded-[10px] transition-all duration-150 active:scale-[0.97] ${
          active
            ? 'bg-[#1d1d1f] text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
            : 'text-[#424245] hover:bg-[#f5f5f7] hover:text-[#1d1d1f]'
        }`
      : `w-full flex items-center justify-between gap-2.5 px-3 py-2 text-[13.5px] rounded-[10px] transition-all duration-150 text-start whitespace-nowrap active:scale-[0.985] ${
          active
            ? 'bg-[#1d1d1f] text-white font-medium shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
            : 'text-[#424245] hover:bg-[#f5f5f7] hover:text-[#1d1d1f]'
        }`;

  const iconClass = (active: boolean) =>
    `h-4 w-4 shrink-0 transition-opacity ${active ? 'opacity-100' : 'opacity-75'}`;

  const renderNavRow = (
    item: {
      id: NavSection;
      label: string;
      Icon: React.ComponentType<{ className?: string }>;
    },
    isCompact: boolean,
  ) => {
    const { id, label, Icon } = item;
    const active = activeSection === id;
    const submenus = getSectionSubmenus(id, submenuOpts);
    const hasSubmenus = submenus.length > 0;
    const isExpanded = !isCompact && hasSubmenus && expandedSection === id;
    const isFlyoutOpen = isCompact && hasSubmenus && flyoutSection === id;

    return (
      <div key={id} className="relative">
        <button
          type="button"
          title={isCompact ? label : undefined}
          aria-label={label}
          aria-expanded={hasSubmenus ? (isCompact ? isFlyoutOpen : isExpanded) : undefined}
          onClick={() => handleNavParent(id, isCompact)}
          className={navItemClass(active, isCompact)}
        >
          {isCompact ? (
            <Icon className={iconClass(active)} />
          ) : (
            <>
              <span className="flex items-center gap-3 min-w-0">
                <Icon className={iconClass(active)} />
                <span className="truncate">{label}</span>
              </span>
              {hasSubmenus && (
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
                    isExpanded ? 'rotate-180' : ''
                  } ${active ? 'text-white/80' : 'text-[#86868b]'}`}
                />
              )}
            </>
          )}
        </button>

        {/* Inline Nested Submenu (Expanded Mode) */}
        {isExpanded && (
          <div className="ms-4 ps-2.5 mt-1 space-y-0.5 border-s border-[#d2d2d7]/80">
            {submenus.map((sub) => {
              const subActive = active && activeSubTab === sub.id;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => handleSelectChild(id, sub.id)}
                  className={`w-full text-start px-2.5 py-1.5 text-[12.5px] rounded-[8px] transition-colors truncate whitespace-nowrap ${
                    subActive
                      ? 'bg-[#eef4ff] text-[#0066cc] font-semibold'
                      : 'text-[#6e6e73] hover:text-[#1d1d1f] hover:bg-[#f5f5f7]'
                  }`}
                >
                  {t(locale, sub.labelKey)}
                </button>
              );
            })}
          </div>
        )}

        {/* Anchored Popover Submenu (Collapsed Mode) */}
        {isFlyoutOpen && (
          <div className="absolute start-full top-0 ms-2.5 w-56 bg-white border border-[#d2d2d7] rounded-[16px] shadow-[0_18px_48px_rgba(0,0,0,0.14)] p-1.5 z-50">
            <div className="px-2.5 py-1.5 text-[11.5px] font-semibold text-[#1d1d1f] border-b border-[#f5f5f7] mb-1 truncate">
              {label}
            </div>
            <div className="space-y-0.5 max-h-72 overflow-y-auto">
              {submenus.map((sub) => {
                const subActive = active && activeSubTab === sub.id;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => handleSelectChild(id, sub.id)}
                    className={`w-full text-start px-2.5 py-1.5 text-[12.5px] rounded-[9px] transition-colors truncate ${
                      subActive
                        ? 'bg-[#eef4ff] text-[#0066cc] font-semibold'
                        : 'text-[#424245] hover:text-[#1d1d1f] hover:bg-[#f5f5f7]'
                    }`}
                  >
                    {t(locale, sub.labelKey)}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderSidebarContent = (isCompact: boolean) => (
    <div className="flex h-full flex-col bg-white border-e border-[#d2d2d7]/70">
      {/* Organization & Workspace Switcher Header + Collapse Toggle (Matches TopBar h-[56px]) */}
      <div
        className={`relative h-[56px] shrink-0 border-b border-[#d2d2d7]/70 flex items-center ${
          isCompact ? 'px-2 justify-center' : 'px-3.5 justify-between'
        }`}
      >
        {isCompact ? (
          <button
            type="button"
            title={workspaceDisplayName}
            aria-label={workspaceDisplayName}
            onClick={() => {
              setFlyoutSection(null);
              setSwitcherOpen((prev) => !prev);
            }}
            className="w-9 h-9 rounded-[10px] bg-[#1d1d1f] text-white font-display text-[14px] font-semibold flex items-center justify-center hover:bg-[#3a3a3c] transition-colors"
          >
            {workspaceMonogram}
          </button>
        ) : (
          <div className="w-full flex items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={() => setSwitcherOpen((prev) => !prev)}
              className="flex-1 min-w-0 flex items-center justify-between gap-2 px-2 py-1 rounded-[10px] hover:bg-[#f5f5f7] transition-colors text-start"
            >
              <div className="min-w-0">
                <div className="font-display text-[14.5px] font-semibold tracking-tight text-[#1d1d1f] truncate leading-tight">
                  {workspaceDisplayName}
                </div>
                <div className="text-[11px] text-[#6e6e73] truncate leading-tight mt-0.5">
                  {currentWsSummary
                    ? pickText(currentWsSummary.organizationName, locale)
                    : t(locale, 'brand')}
                </div>
              </div>
              <ChevronsUpDown className="h-3.5 w-3.5 text-[#86868b] shrink-0" />
            </button>

            <button
              type="button"
              onClick={onToggleCollapse}
              title={t(locale, 'sidebarCollapse')}
              aria-label={t(locale, 'sidebarCollapse')}
              className="hidden lg:flex h-8 w-8 items-center justify-center rounded-[9px] text-[#6e6e73] hover:text-[#1d1d1f] hover:bg-[#f5f5f7] shrink-0 transition-colors"
            >
              <PanelLeftClose className="h-4 w-4 rtl:scale-x-[-1]" />
            </button>

            <button
              type="button"
              onClick={onCloseMobile}
              aria-label={t(locale, 'close')}
              className="lg:hidden h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] hover:text-[#1d1d1f] shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {switcherOpen && (
          <div
            className={
              isCompact
                ? 'absolute start-full top-2 ms-2.5 w-64 p-1.5 bg-white border border-[#d2d2d7] rounded-[14px] shadow-[0_18px_48px_rgba(0,0,0,0.14)] space-y-1 z-50'
                : 'absolute top-full start-2.5 end-2.5 mt-1.5 p-1.5 bg-white border border-[#d2d2d7] rounded-[14px] shadow-[0_18px_48px_rgba(0,0,0,0.14)] space-y-1 z-50'
            }
          >
            <div className="px-2.5 py-1 text-[11px] font-medium text-[#6e6e73]">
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
                        ? 'bg-[#f5f5f7] text-[#1d1d1f] font-medium'
                        : 'text-[#424245] hover:bg-[#f5f5f7]/70'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate">{pickText(ws.name, locale)}</div>
                      <div className="text-[11px] text-[#6e6e73] truncate">
                        {pickText(ws.organizationName, locale)} · {tRoleName(locale, ws.role)}
                      </div>
                    </div>
                    {isActive && <Check className="h-3.5 w-3.5 text-[#0071e3] shrink-0" />}
                  </button>
                );
              })}
            </div>

            {hasPermission('workspaces:create') && (
              <div className="pt-1 border-t border-[#f5f5f7]">
                <button
                  type="button"
                  onClick={() => {
                    setSwitcherOpen(false);
                    setNewWsModalOpen(true);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 text-[12.5px] font-medium text-[#0066cc] hover:bg-[#f5f5f7] rounded-[9px] transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t(locale, 'newWorkspace')}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Main Navigation */}
      <nav
        className={`flex-1 ${
          isCompact ? 'overflow-visible px-2 py-3 space-y-2.5' : 'overflow-y-auto px-3 py-4 space-y-5'
        }`}
      >
        {isCompact && (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={onToggleCollapse}
              title={t(locale, 'sidebarExpand')}
              aria-label={t(locale, 'sidebarExpand')}
              className="w-10 h-9 rounded-[10px] flex items-center justify-center text-[#6e6e73] hover:text-[#1d1d1f] hover:bg-[#f5f5f7] transition-colors"
            >
              <PanelLeftOpen className="h-4 w-4 rtl:scale-x-[-1]" />
            </button>
          </div>
        )}
        <div>
          <button
            type="button"
            title={isCompact ? t(locale, 'overview') : undefined}
            aria-label={t(locale, 'overview')}
            onClick={() => {
              setFlyoutSection(null);
              onSelect('overview');
              onCloseMobile();
            }}
            className={navItemClass(activeSection === 'overview', isCompact)}
          >
            {isCompact ? (
              <LayoutDashboard className={iconClass(activeSection === 'overview')} />
            ) : (
              <span className="flex items-center gap-3 min-w-0">
                <LayoutDashboard className={iconClass(activeSection === 'overview')} />
                <span className="truncate">{t(locale, 'overview')}</span>
              </span>
            )}
          </button>
        </div>

        {workspaceNavItems.length > 0 && (
          <div className="space-y-1">
            {!isCompact && (
              <div className="px-3 pb-1 text-[11px] font-medium text-[#86868b]">
                {t(locale, 'coreModulesGroup')}
              </div>
            )}
            {isCompact && <div className="mx-3 border-t border-[#d2d2d7]/50 my-1" />}
            {workspaceNavItems.map((item) => renderNavRow(item, isCompact))}
          </div>
        )}

        <div
          className={
            isCompact
              ? 'pt-2 border-t border-[#d2d2d7]/50 space-y-1'
              : 'pt-4 border-t border-[#d2d2d7]/50 space-y-1'
          }
        >
          {!isCompact && (
            <div className="px-3 pb-1 text-[11px] font-medium text-[#86868b]">
              {t(locale, 'systemGroup')}
            </div>
          )}
          {systemNavItems.map((item) => renderNavRow(item, isCompact))}
        </div>
      </nav>

      {/* Bottom User Bar */}
      {user && (
        <div className={`border-t border-[#d2d2d7]/60 ${isCompact ? 'p-2 flex flex-col items-center gap-2' : 'p-3.5'}`}>
          {isCompact ? (
            <>
              <div
                title={`${user.fullName} · ${tRoleName(locale, user.role)}`}
                className="w-8 h-8 rounded-full bg-[#f5f5f7] border border-[#d2d2d7]/70 flex items-center justify-center text-[12px] font-semibold text-[#1d1d1f]"
              >
                {userMonogram}
              </div>
              <button
                type="button"
                title={t(locale, 'signOut')}
                aria-label={t(locale, 'signOut')}
                onClick={() => void logout()}
                className="w-9 h-8 rounded-[9px] flex items-center justify-center text-[#6e6e73] hover:text-[#1d1d1f] hover:bg-[#f5f5f7] transition-colors"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </>
          ) : (
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="min-w-0">
                <div className="text-[12.5px] font-medium text-[#1d1d1f] truncate">
                  {user.fullName}
                </div>
                <div className="text-[11px] text-[#6e6e73] truncate">
                  {tRoleName(locale, user.role)}
                  {effectiveIsPlatformAdmin ? ` · ${t(locale, 'superAdminBadge')}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void logout()}
                className="px-2.5 py-1 text-[11.5px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] bg-[#f5f5f7] rounded-full shrink-0"
              >
                {t(locale, 'signOut')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div ref={sidebarRef} className="shrink-0">
      <aside
        className={`hidden lg:block shrink-0 h-screen sticky top-0 z-40 transition-[width] duration-150 ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {renderSidebarContent(collapsed)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 max-w-[85vw] h-full">{renderSidebarContent(false)}</div>
          <button
            type="button"
            aria-label={t(locale, 'close')}
            onClick={onCloseMobile}
            className="flex-1 bg-black/40 backdrop-blur-[2px]"
          />
        </div>
      )}

      {newWsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]">
          <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-white border border-[#d2d2d7] rounded-[22px] p-6 space-y-5 shadow-[0_20px_50px_rgba(0,0,0,0.18)]">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f]">
                {t(locale, 'createWorkspaceTitle')}
              </h3>
              <button
                type="button"
                onClick={() => setNewWsModalOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] hover:text-[#1d1d1f]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-[13px] text-[#6e6e73]">
              {t(locale, 'createWorkspaceDesc')}
            </p>
            <form onSubmit={handleCreateWorkspace} className="space-y-4">
              <div>
                <label className="block text-[12.5px] font-medium text-[#1d1d1f] mb-1.5">
                  {t(locale, 'workspaceBranchLabel')}
                </label>
                <input
                  required
                  minLength={2}
                  value={newWsName}
                  onChange={(e) => setNewWsName(e.target.value)}
                  placeholder={t(locale, 'workspaceBranchPlaceholder')}
                  className="w-full px-4 py-2.5 text-[14px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors"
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
                <label className="block text-[12px] font-medium text-[#1d1d1f]">
                  {t(locale, 'wsDataModeLabel')}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewWsIncludeDemo(false)}
                    className={`px-3 py-2 text-[12px] font-medium rounded-full border transition-colors ${
                      !newWsIncludeDemo
                        ? 'border-[#0071e3] bg-[#0071e3]/5 text-[#0066cc]'
                        : 'border-[#d2d2d7] text-[#6e6e73] hover:border-[#86868b]'
                    }`}
                  >
                    {t(locale, 'authDataCleanOption')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewWsIncludeDemo(true)}
                    className={`px-3 py-2 text-[12px] font-medium rounded-full border transition-colors ${
                      newWsIncludeDemo
                        ? 'border-[#0071e3] bg-[#0071e3]/5 text-[#0066cc]'
                        : 'border-[#d2d2d7] text-[#6e6e73] hover:border-[#86868b]'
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
                  className="px-4 py-2 text-[13px] font-medium text-[#424245] bg-[#f5f5f7] rounded-full"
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
