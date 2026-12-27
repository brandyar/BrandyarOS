import React, { useEffect, useRef, useState } from 'react';
import {
  CheckSquare,
  FileSignature,
  FolderKanban,
  Handshake,
  Menu,
  Moon,
  Plus,
  Receipt,
  Search,
  ShoppingCart,
  Sparkles,
  Sun,
  Upload,
  UserPlus,
} from 'lucide-react';
import { t, tModuleName } from '../lib/i18n';
import { getSubmenuLabelKey } from '../lib/navigation';
import { useTheme } from '../lib/theme';
import { useWorkspace } from '../store/useWorkspaceStore';
import type { NavSection } from '../types/os';
import { NotificationBell } from './NotificationBell';

export type QuickCreateTarget =
  | 'task'
  | 'party'
  | 'deal'
  | 'project'
  | 'contract'
  | 'quote'
  | 'order'
  | 'file';

interface TopBarProps {
  activeSection: NavSection;
  activeSubTab?: string;
  onNavigate: (section: NavSection) => void;
  onOpenMobileNav: () => void;
  onOpenCommand: () => void;
  onQuickCreate: (target: QuickCreateTarget) => void;
  agentOpen: boolean;
  onToggleAgent: () => void;
}

export function TopBar({
  activeSection,
  activeSubTab,
  onNavigate,
  onOpenMobileNav,
  onOpenCommand,
  onQuickCreate,
  agentOpen,
  onToggleAgent,
}: TopBarProps) {
  const { state, hasPermission, isModuleEnabled } = useWorkspace();
  const { isDark, toggleLightDark } = useTheme();
  const { locale, uiConfig } = state.config;
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [menuOpen]);

  const sectionLabel = (() => {
    if (activeSection === 'ai') return t(locale, 'aiNavLabel');
    if (activeSection === 'overview') return t(locale, 'overview');
    if (activeSection === 'tasks') return t(locale, 'tasksNav');
    if (activeSection === 'contracts') return t(locale, 'contractsNav');
    if (activeSection === 'files') return t(locale, 'filesNav');
    if (activeSection === 'modules') return t(locale, 'modules');
    if (activeSection === 'settings') return t(locale, 'settings');
    if (activeSection === 'platform') return t(locale, 'platformAdmin');
    const mod = state.modules.find((m) => m.id === activeSection);
    return mod ? tModuleName(locale, mod.id) : activeSection;
  })();

  const subLabelKey = getSubmenuLabelKey(activeSection, activeSubTab, {
    canManageSettings: hasPermission('settings:manage'),
    canReadMembers: hasPermission('members:read'),
    canManageCustomRoles:
      hasPermission('members:manage') ||
      hasPermission('settings:manage') ||
      hasPermission('hr:write'),
    canReadAudit: hasPermission('audit:read'),
  });
  const subLabel = subLabelKey ? t(locale, subLabelKey) : null;

  const availableActions: Array<{
    target: QuickCreateTarget;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [];

  if (
    hasPermission('crm:write') ||
    hasPermission('projects:write') ||
    hasPermission('sales:write')
  ) {
    availableActions.push({
      target: 'task',
      label: t(locale, 'newTask'),
      icon: CheckSquare,
    });
  }

  if (isModuleEnabled('crm') && hasPermission('crm:write')) {
    availableActions.push({
      target: 'party',
      label: t(locale, 'quickCreateParty'),
      icon: UserPlus,
    });
    availableActions.push({
      target: 'deal',
      label: t(locale, 'newDeal'),
      icon: Handshake,
    });
  }
  if (isModuleEnabled('projects') && hasPermission('projects:write')) {
    availableActions.push({
      target: 'project',
      label: t(locale, 'newProject'),
      icon: FolderKanban,
    });
  }
  if (hasPermission('contracts:write')) {
    availableActions.push({
      target: 'contract',
      label: t(locale, 'newContract'),
      icon: FileSignature,
    });
  }
  if (isModuleEnabled('finance') && hasPermission('sales:write')) {
    availableActions.push({
      target: 'quote',
      label: t(locale, 'finNewQuoteBtn'),
      icon: Receipt,
    });
  }
  if (isModuleEnabled('sales') && hasPermission('sales:write')) {
    availableActions.push({
      target: 'order',
      label: t(locale, 'newOrder'),
      icon: ShoppingCart,
    });
  }
  if (hasPermission('files:write')) {
    availableActions.push({
      target: 'file',
      label: t(locale, 'filesUploadBtn'),
      icon: Upload,
    });
  }

  const mode = uiConfig?.primaryActionMode ?? 'quick_menu';
  const directAction =
    mode !== 'quick_menu'
      ? availableActions.find((a) => a.target === mode)
      : undefined;

  const copilotTooltip = t(locale, 'copilotTooltip');
  const themeTooltip = isDark
    ? t(locale, 'lightModeLabel')
    : t(locale, 'darkModeLabel');
  const shortCreateLabel = t(locale, 'quickNewShort');

  return (
    <header className="sticky top-0 z-30 h-[56px] bg-white/85 dark:bg-[#1c1c1e]/85 backdrop-blur-xl border-b border-[#d2d2d7]/70 dark:border-[#38383a]/80 px-4 lg:px-8 flex items-center justify-between gap-4">
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Menu"
          className="lg:hidden h-9 w-9 -ms-1.5 flex items-center justify-center rounded-full text-[#424245] dark:text-[#d1d1d6] hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] transition-colors shrink-0"
        >
          <Menu className="h-4.5 w-4.5" />
        </button>

        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-2 text-[14px] min-w-0"
        >
          <span
            className={`whitespace-nowrap shrink-0 ${
              subLabel
                ? 'text-[#6e6e73] dark:text-[#a1a1a6]'
                : 'font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] truncate'
            }`}
          >
            {sectionLabel}
          </span>
          {subLabel && (
            <>
              <span className="text-[#d2d2d7] dark:text-[#48484a] shrink-0" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                {subLabel}
              </span>
            </>
          )}
        </nav>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenCommand}
          title={`${t(locale, 'topBarSearchAiPlaceholder')} (${t(locale, 'searchShortcut')})`}
          aria-label={t(locale, 'topBarSearchAiPlaceholder')}
          className="h-9 w-9 sm:w-auto sm:px-3 md:min-w-[215px] lg:min-w-[250px] flex items-center justify-center md:justify-between gap-2 text-[12.5px] text-[#6e6e73] dark:text-[#a1a1a6] bg-[#f5f5f7] dark:bg-[#2c2c2e] border border-[#d2d2d7]/80 dark:border-[#38383a] rounded-full hover:border-[#86868b] dark:hover:border-[#636366] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] transition-colors whitespace-nowrap shrink-0"
        >
          <span className="flex items-center gap-2 min-w-0">
            <Search className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden md:inline truncate">
              {t(locale, 'topBarSearchAiPlaceholder')}
            </span>
          </span>
          <kbd className="hidden sm:inline font-mono text-[10.5px] text-[#86868b] dark:text-[#8e8e93] shrink-0">
            {t(locale, 'searchShortcut')}
          </kbd>
        </button>

        <button
          type="button"
          onClick={toggleLightDark}
          title={themeTooltip}
          aria-label={themeTooltip}
          aria-pressed={isDark}
          className="h-9 w-9 flex items-center justify-center rounded-full bg-[#f5f5f7] dark:bg-[#2c2c2e] text-[#424245] dark:text-[#d1d1d6] border border-[#d2d2d7]/80 dark:border-[#38383a] hover:border-[#86868b] dark:hover:border-[#636366] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] transition-colors shrink-0"
        >
          {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
        </button>

        <NotificationBell onNavigate={onNavigate} />

        <button
          type="button"
          onClick={onToggleAgent}
          aria-pressed={agentOpen || activeSection === 'ai'}
          aria-label={copilotTooltip}
          title={activeSection === 'ai' ? t(locale, 'aiDockSidePanel') : copilotTooltip}
          className={`h-9 px-3 sm:px-3.5 inline-flex items-center justify-center gap-1.5 rounded-full border text-[13px] font-medium transition-all active:scale-[0.98] whitespace-nowrap shrink-0 ${
            agentOpen || activeSection === 'ai'
              ? 'bg-[#1d1d1f] dark:bg-[#f5f5f7] text-white dark:text-[#1d1d1f] border-[#1d1d1f] dark:border-[#f5f5f7] shadow-xs'
              : 'bg-[#0071e3]/[0.08] dark:bg-[#2997ff]/[0.14] text-[#0066cc] dark:text-[#4aa8ff] border-[#0071e3]/25 dark:border-[#2997ff]/30 hover:bg-[#0071e3]/[0.14] dark:hover:bg-[#2997ff]/[0.22] hover:border-[#0071e3]/45 dark:hover:border-[#2997ff]/50'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0" />
          <span className="font-semibold tracking-tight">{t(locale, 'aiButtonShort')}</span>
          <kbd
            className={`hidden md:inline-flex items-center font-mono text-[10.5px] leading-none px-1.5 py-0.5 rounded-md ${
              agentOpen || activeSection === 'ai'
                ? 'bg-white/15 dark:bg-black/10 text-white/85 dark:text-[#1d1d1f]/80'
                : 'bg-[#0071e3]/10 dark:bg-[#2997ff]/20 text-[#0066cc]/85 dark:text-[#7cc0ff]'
            }`}
          >
            {t(locale, 'aiShortcut')}
          </kbd>
        </button>

        {availableActions.length > 0 && directAction ? (
          <button
            type="button"
            onClick={() => onQuickCreate(directAction.target)}
            className="h-9 flex items-center gap-1.5 px-3.5 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span>{directAction.label}</span>
          </button>
        ) : availableActions.length > 0 ? (
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              title={t(locale, 'quickCreateTitle')}
              className="h-9 flex items-center gap-1.5 px-3.5 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">{shortCreateLabel}</span>
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute end-0 mt-2 w-52 bg-white dark:bg-[#1c1c1e] border border-[#d2d2d7] dark:border-[#38383a] rounded-[16px] shadow-[0_18px_48px_rgba(0,0,0,0.14)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.45)] p-1.5 z-50"
              >
                <div className="px-3 py-1.5 text-[11px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                  {t(locale, 'quickCreateTitle')}
                </div>
                <div className="space-y-0.5">
                  {availableActions.map((act) => {
                    const Icon = act.icon;
                    return (
                      <button
                        key={act.target}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          onQuickCreate(act.target);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-[#1d1d1f] dark:text-[#f5f5f7] hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e] rounded-[10px] transition-colors text-start"
                      >
                        <Icon className="h-4 w-4 text-[#0071e3] dark:text-[#2997ff] shrink-0" />
                        <span className="truncate">{act.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </header>
  );
}
