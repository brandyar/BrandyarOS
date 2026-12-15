import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Cloud,
  FileSignature,
  FolderKanban,
  Handshake,
  HardDrive,
  Menu,
  Plus,
  Receipt,
  Search,
  ShoppingCart,
  Sparkles,
  Upload,
  UserPlus,
} from 'lucide-react';
import { isTauriDesktop } from '../lib/desktopBridge';
import { t, tModuleName } from '../lib/i18n';
import { getSubmenuLabelKey } from '../lib/navigation';
import { useWorkspace } from '../store/useWorkspaceStore';
import type { NavSection } from '../types/os';
import { NotificationBell } from './NotificationBell';

export type QuickCreateTarget =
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
  const { state, hasPermission, isModuleEnabled, publicPlatformConfig } = useWorkspace();
  const { locale, uiConfig } = state.config;
  const insideTauri = isTauriDesktop();
  const isDesktopLocal = Boolean(publicPlatformConfig?.isDesktop);
  const showDesktopChip = insideTauri || isDesktopLocal;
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
    if (activeSection === 'overview') return t(locale, 'overview');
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

  return (
    <header className="sticky top-0 z-30 h-[56px] bg-white/80 backdrop-blur-xl border-b border-[#d2d2d7]/70 px-4 lg:px-8 flex items-center justify-between gap-6">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Menu"
          className="lg:hidden h-9 w-9 -ms-1.5 flex items-center justify-center rounded-full text-[#424245] hover:bg-[#f5f5f7] hover:text-[#1d1d1f]"
        >
          <Menu className="h-4.5 w-4.5" />
        </button>

        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-2 text-[14px] min-w-0"
        >
          <span className="text-[#6e6e73] whitespace-nowrap shrink-0">
            {t(locale, 'brand')}
          </span>
          <span className="text-[#d2d2d7] shrink-0" aria-hidden="true">
            /
          </span>
          <span
            className={`whitespace-nowrap shrink-0 ${
              subLabel ? 'text-[#6e6e73]' : 'font-semibold text-[#1d1d1f] truncate'
            }`}
          >
            {sectionLabel}
          </span>
          {subLabel && (
            <>
              <span className="text-[#d2d2d7] shrink-0" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-[#1d1d1f] truncate">
                {subLabel}
              </span>
            </>
          )}
        </nav>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        {showDesktopChip && (
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            title={
              locale === 'fa'
                ? 'تنظیم حالت آفلاین / آنلاین دسکتاپ'
                : 'Desktop Offline / Online Mode'
            }
            className={`hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium rounded-full border transition-colors whitespace-nowrap shrink-0 ${
              isDesktopLocal
                ? 'bg-[#f5f5f7] text-[#1d1d1f] border-[#d2d2d7] hover:border-[#86868b]'
                : 'bg-[#0071e3]/10 text-[#0071e3] border-[#0071e3]/25 hover:bg-[#0071e3]/15'
            }`}
          >
            {isDesktopLocal ? (
              <HardDrive className="h-3.5 w-3.5 text-[#6e6e73]" />
            ) : (
              <Cloud className="h-3.5 w-3.5 text-[#0071e3]" />
            )}
            <span>
              {isDesktopLocal
                ? locale === 'fa'
                  ? 'دسکتاپ آفلاین'
                  : 'Desktop Offline'
                : locale === 'fa'
                  ? 'دسکتاپ آنلاین (پرو)'
                  : 'Desktop Online (Pro)'}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenCommand}
          className="flex items-center gap-2 px-3.5 py-1.5 text-[12.5px] text-[#6e6e73] bg-[#f5f5f7] border border-[#d2d2d7]/80 rounded-full hover:border-[#86868b] hover:text-[#1d1d1f] transition-colors whitespace-nowrap shrink-0"
        >
          <Search className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{t(locale, 'searchPlaceholder')}</span>
          <kbd className="font-mono text-[11px] text-[#86868b] ms-1">
            {t(locale, 'searchShortcut')}
          </kbd>
        </button>

        <NotificationBell onNavigate={onNavigate} />

        <button
          type="button"
          onClick={onToggleAgent}
          aria-pressed={agentOpen}
          title={
            locale === 'fa'
              ? 'دستیار هوشمند برندیار (⌘J)'
              : 'Brandyar Copilot (⌘J)'
          }
          className={`flex items-center gap-1.5 px-3.5 py-1.5 text-[12.5px] font-medium rounded-full border transition-all whitespace-nowrap shrink-0 ${
            agentOpen
              ? 'bg-[#0071e3]/10 text-[#0071e3] border-[#0071e3]/35'
              : 'bg-[#f5f5f7] text-[#1d1d1f] border-[#d2d2d7]/80 hover:border-[#86868b] hover:bg-white'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5 text-[#0071e3]" />
          <span className="hidden md:inline">
            {locale === 'fa' ? 'دستیار هوشمند' : 'Copilot'}
          </span>
        </button>

        {availableActions.length > 0 && directAction ? (
          <button
            type="button"
            onClick={() => onQuickCreate(directAction.target)}
            className="flex items-center gap-1.5 px-4 py-1.5 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{directAction.label}</span>
          </button>
        ) : availableActions.length > 0 ? (
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="flex items-center gap-1.5 px-4 py-1.5 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t(locale, 'quickCreateBtn')}</span>
              <ChevronDown className="h-3.5 w-3.5 opacity-85" />
            </button>

            {menuOpen && (
              <div className="absolute end-0 mt-2 w-60 bg-white border border-[#d2d2d7] rounded-[18px] shadow-[0_18px_48px_rgba(0,0,0,0.14)] p-1.5 z-50">
                <div className="px-3 py-1.5 text-[11px] font-medium text-[#6e6e73]">
                  {t(locale, 'quickCreateTitle')}
                </div>
                <div className="space-y-0.5">
                  {availableActions.map((act) => {
                    const Icon = act.icon;
                    return (
                      <button
                        key={act.target}
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onQuickCreate(act.target);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-[#1d1d1f] hover:bg-[#f5f5f7] rounded-[12px] transition-colors text-start"
                      >
                        <Icon className="h-4 w-4 text-[#0071e3] shrink-0" />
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
