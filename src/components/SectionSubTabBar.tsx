import { useEffect, useRef } from 'react';
import { t } from '../lib/i18n';
import {
  getSectionSubmenus,
  hasSubTabSupport,
  type SectionSubmenuOptions,
} from '../lib/navigation';
import { useWorkspace } from '../store/useWorkspaceStore';
import type { NavSection } from '../types/os';

interface SectionSubTabBarProps {
  section: NavSection;
  activeSubTab?: string;
  onSelectSubTab: (subTab: string) => void;
}

export function SectionSubTabBar({
  section,
  activeSubTab,
  onSelectSubTab,
}: SectionSubTabBarProps) {
  const { state, hasPermission } = useWorkspace();
  const { locale } = state.config;
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    if (!activeSubTab) return;
    const activeEl = tabRefs.current[activeSubTab];
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({
        behavior: 'smooth',
        inline: 'nearest',
        block: 'nearest',
      });
    }
  }, [activeSubTab, section]);

  // WebsiteView already renders its own dedicated icon tab bar.
  if (section === 'website' || !hasSubTabSupport(section)) {
    return null;
  }

  const opts: SectionSubmenuOptions = {
    canManageSettings: hasPermission('settings:manage'),
    canReadMembers: hasPermission('members:read'),
    canManageCustomRoles:
      hasPermission('members:manage') ||
      hasPermission('settings:manage') ||
      hasPermission('hr:write'),
    canReadAudit: hasPermission('audit:read'),
  };

  const items = getSectionSubmenus(section, opts);
  if (items.length <= 1) {
    return null;
  }

  return (
    <div className="mb-5 sm:mb-6 flex items-center min-w-0">
      <div
        role="tablist"
        className="inline-flex max-w-full items-center gap-1 p-1 bg-[#e8e8ed]/80 rounded-full overflow-x-auto no-scrollbar scroll-smooth dark:bg-[#3a3a3c]/80"
      >
        {items.map((item) => {
          const isActive = activeSubTab === item.id;
          return (
            <button
              key={item.id}
              ref={(el) => {
                tabRefs.current[item.id] = el;
              }}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelectSubTab(item.id)}
              className={`min-h-[36px] sm:min-h-[32px] px-3.5 py-1.5 text-[12.5px] font-medium rounded-full transition-all whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                  : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
              }`}
            >
              {t(locale, item.labelKey)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
