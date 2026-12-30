import React from 'react';
import {
  CheckSquare,
  FolderKanban,
  Landmark,
  LayoutDashboard,
  Menu,
  Package,
  ShoppingCart,
  Sparkles,
  Users,
} from 'lucide-react';
import { t, tModuleName } from '../lib/i18n';
import { canAccessNavSection } from '../lib/permissions';
import { useWorkspace } from '../store/useWorkspaceStore';
import type { ModuleId, NavSection } from '../types/os';

interface MobileBottomNavProps {
  activeSection: NavSection;
  mobileMenuOpen: boolean;
  onSelectSection: (section: NavSection) => void;
  onToggleMobileMenu: () => void;
}

const FALLBACK_PRIMARY_MODULES: Array<{
  id: ModuleId;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'crm', icon: Users },
  { id: 'sales', icon: ShoppingCart },
  { id: 'finance', icon: Landmark },
  { id: 'projects', icon: FolderKanban },
  { id: 'inventory', icon: Package },
];

/**
 * Fixed frosted-glass thumb-zone navigation bar for mobile & tablet (< lg).
 * Exposes 5 balanced destinations: Overview, Tasks, AI Assistant (center),
 * CRM (or first enabled primary module), and Menu (opens full Sidebar drawer).
 */
export function MobileBottomNav({
  activeSection,
  mobileMenuOpen,
  onSelectSection,
  onToggleMobileMenu,
}: MobileBottomNavProps) {
  const { state, user, hasPermission, isModuleEnabled } = useWorkspace();
  const { locale } = state.config;
  const isPlatformAdmin = Boolean(user?.isPlatformAdmin);

  const canOverview = canAccessNavSection(
    'overview',
    hasPermission,
    isModuleEnabled,
    isPlatformAdmin,
  );
  const canTasks = canAccessNavSection(
    'tasks',
    hasPermission,
    isModuleEnabled,
    isPlatformAdmin,
  );

  const primarySlot =
    FALLBACK_PRIMARY_MODULES.find((item) =>
      canAccessNavSection(item.id, hasPermission, isModuleEnabled, isPlatformAdmin),
    ) ?? null;

  const secondarySlot =
    !canTasks && primarySlot
      ? FALLBACK_PRIMARY_MODULES.find(
          (item) =>
            item.id !== primarySlot.id &&
            canAccessNavSection(item.id, hasPermission, isModuleEnabled, isPlatformAdmin),
        ) ?? null
      : null;

  const PrimaryIcon = primarySlot?.icon ?? Users;
  const SecondaryIcon = secondarySlot?.icon ?? CheckSquare;

  const handleNav = (section: NavSection) => {
    if (mobileMenuOpen) {
      onToggleMobileMenu();
    }
    onSelectSection(section);
  };

  const tabClass = (active: boolean) =>
    `min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-[12px] transition-colors select-none ${
      active
        ? 'text-[#0071e3] dark:text-[#2997ff]'
        : 'text-[#6e6e73] dark:text-[#a1a1a6] active:text-[#1d1d1f] dark:active:text-[#f5f5f7]'
    }`;

  return (
    <nav
      aria-label="Mobile navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/92 dark:bg-[#1c1c1e]/94 backdrop-blur-xl border-t border-[#d2d2d7]/75 dark:border-[#38383a]/80 pb-safe"
    >
      <div className="grid grid-cols-5 items-center h-[60px] px-1.5 max-w-xl mx-auto">
        {/* 1. Overview */}
        <button
          type="button"
          onClick={() => handleNav('overview')}
          disabled={!canOverview}
          aria-current={!mobileMenuOpen && activeSection === 'overview' ? 'page' : undefined}
          className={tabClass(!mobileMenuOpen && activeSection === 'overview')}
        >
          <LayoutDashboard className="h-[20px] w-[20px] shrink-0" />
          <span className="text-[10.5px] font-medium leading-none truncate max-w-full px-0.5">
            {t(locale, 'mobileNavHome')}
          </span>
        </button>

        {/* 2. Tasks (or fallback secondary module) */}
        {canTasks ? (
          <button
            type="button"
            onClick={() => handleNav('tasks')}
            aria-current={!mobileMenuOpen && activeSection === 'tasks' ? 'page' : undefined}
            className={tabClass(!mobileMenuOpen && activeSection === 'tasks')}
          >
            <CheckSquare className="h-[20px] w-[20px] shrink-0" />
            <span className="text-[10.5px] font-medium leading-none truncate max-w-full px-0.5">
              {t(locale, 'mobileNavTasks')}
            </span>
          </button>
        ) : secondarySlot ? (
          <button
            type="button"
            onClick={() => handleNav(secondarySlot.id)}
            aria-current={!mobileMenuOpen && activeSection === secondarySlot.id ? 'page' : undefined}
            className={tabClass(!mobileMenuOpen && activeSection === secondarySlot.id)}
          >
            <SecondaryIcon className="h-[20px] w-[20px] shrink-0" />
            <span className="text-[10.5px] font-medium leading-none truncate max-w-full px-0.5">
              {tModuleName(locale, secondarySlot.id)}
            </span>
          </button>
        ) : (
          <div />
        )}

        {/* 3. Center AI Workspace Anchor */}
        <button
          type="button"
          onClick={() => handleNav('ai')}
          aria-current={!mobileMenuOpen && activeSection === 'ai' ? 'page' : undefined}
          className="min-h-[48px] flex flex-col items-center justify-center gap-0.5 select-none"
        >
          <span
            className={`h-8 w-12 rounded-full flex items-center justify-center transition-all ${
              !mobileMenuOpen && activeSection === 'ai'
                ? 'bg-[#0071e3] dark:bg-[#2997ff] text-white dark:text-[#111113] shadow-xs'
                : 'bg-[#0071e3]/[0.10] dark:bg-[#2997ff]/[0.16] text-[#0066cc] dark:text-[#4aa8ff]'
            }`}
          >
            <Sparkles className="h-[17px] w-[17px] shrink-0" />
          </span>
          <span
            className={`text-[10.5px] font-semibold leading-none ${
              !mobileMenuOpen && activeSection === 'ai'
                ? 'text-[#0071e3] dark:text-[#2997ff]'
                : 'text-[#424245] dark:text-[#d1d1d6]'
            }`}
          >
            {t(locale, 'mobileNavAi')}
          </span>
        </button>

        {/* 4. CRM (or first enabled primary module) */}
        {primarySlot ? (
          <button
            type="button"
            onClick={() => handleNav(primarySlot.id)}
            aria-current={!mobileMenuOpen && activeSection === primarySlot.id ? 'page' : undefined}
            className={tabClass(!mobileMenuOpen && activeSection === primarySlot.id)}
          >
            <PrimaryIcon className="h-[20px] w-[20px] shrink-0" />
            <span className="text-[10.5px] font-medium leading-none truncate max-w-full px-0.5">
              {primarySlot.id === 'crm'
                ? t(locale, 'mobileNavCrm')
                : tModuleName(locale, primarySlot.id)}
            </span>
          </button>
        ) : (
          <div />
        )}

        {/* 5. Menu (Full Sidebar Drawer + Theme + Workspace Switcher) */}
        <button
          type="button"
          onClick={onToggleMobileMenu}
          aria-expanded={mobileMenuOpen}
          className={tabClass(mobileMenuOpen)}
        >
          <Menu className="h-[20px] w-[20px] shrink-0" />
          <span className="text-[10.5px] font-medium leading-none truncate max-w-full px-0.5">
            {t(locale, 'mobileNavMenu')}
          </span>
        </button>
      </div>
    </nav>
  );
}
