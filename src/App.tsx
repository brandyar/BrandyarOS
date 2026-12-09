import { useEffect, useState } from 'react';
import { AuthScreen } from './components/AuthScreen';
import { CascadeBanner } from './components/CascadeBanner';
import { CommandPalette } from './components/CommandPalette';
import { Sidebar } from './components/Sidebar';
import { TopBar, type QuickCreateTarget } from './components/TopBar';
import { AutomationView } from './components/views/AutomationView';
import { ContractsView } from './components/views/ContractsView';
import { CrmView } from './components/views/CrmView';
import { FilesView } from './components/views/FilesView';
import { FinanceView } from './components/views/FinanceView';
import { HrView } from './components/views/HrView';
import { InventoryView } from './components/views/InventoryView';
import { MarketingView } from './components/views/MarketingView';
import { ModulesView } from './components/views/ModulesView';
import { OverviewView } from './components/views/OverviewView';
import { PlatformAdminView } from './components/views/PlatformAdminView';
import { ProjectsView } from './components/views/ProjectsView';
import { SalesView } from './components/views/SalesView';
import { SettingsView } from './components/views/SettingsView';
import { WebsiteView } from './components/views/WebsiteView';
import { PublicCustomerPortalScreen } from './components/PublicCustomerPortalScreen';
import { PublicLeadFormScreen } from './components/PublicLeadFormScreen';
import { PublicStorefrontScreen } from './components/PublicStorefrontScreen';
import { t, translateError } from './lib/i18n';
import {
  DEFAULT_SUB_TABS,
  hasSubTabSupport,
  type SubTabMap,
} from './lib/navigation';
import { WorkspaceProvider, useWorkspace } from './store/useWorkspaceStore';
import type { ModuleId, NavSection } from './types/os';

const SIDEBAR_COLLAPSED_STORAGE_KEY = 'brandyar_sidebar_collapsed';

function BrandyarShell() {
  const {
    authenticated,
    user,
    state,
    isModuleEnabled,
    hasPermission,
    actionError,
    clearActionError,
  } = useWorkspace();
  const { locale } = state.config;

  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [subTabs, setSubTabs] = useState<SubTabMap>(DEFAULT_SUB_TABS);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [selectedPartyId, setSelectedPartyId] = useState<string | null>(null);
  const [newOrderModalOpen, setNewOrderModalOpen] = useState(false);
  const [newPartyModalOpen, setNewPartyModalOpen] = useState(false);
  const [newDealModalOpen, setNewDealModalOpen] = useState(false);
  const [newProjectModalOpen, setNewProjectModalOpen] = useState(false);
  const [newContractModalOpen, setNewContractModalOpen] = useState(false);
  const [newQuoteModalOpen, setNewQuoteModalOpen] = useState(false);
  const [uploadFileModalOpen, setUploadFileModalOpen] = useState(false);
  const [publicLeadSlug, setPublicLeadSlug] = useState<string | null>(() => {
    try {
      const val = new URLSearchParams(window.location.search).get('leadForm');
      return val && val.trim().length > 0 ? val.trim() : null;
    } catch {
      return null;
    }
  });
  const [publicStoreSlug, setPublicStoreSlug] = useState<string | null>(() => {
    try {
      const val = new URLSearchParams(window.location.search).get('store');
      return val && val.trim().length > 0 ? val.trim() : null;
    } catch {
      return null;
    }
  });
  const [publicPortalToken, setPublicPortalToken] = useState<string | null>(() => {
    try {
      const val = new URLSearchParams(window.location.search).get('portal');
      return val && val.trim().length > 0 ? val.trim() : null;
    } catch {
      return null;
    }
  });

  const navigateToStoreSlug = (slug: string) => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('portal');
      url.searchParams.delete('leadForm');
      url.searchParams.set('store', slug);
      window.history.replaceState(null, '', url.pathname + url.search);
    } catch {
      // ignore
    }
    setPublicPortalToken(null);
    setPublicLeadSlug(null);
    setPublicStoreSlug(slug);
  };

  const navigateToPortalToken = (tokenVal: string) => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('store');
      url.searchParams.delete('leadForm');
      url.searchParams.set('portal', tokenVal);
      window.history.replaceState(null, '', url.pathname + url.search);
    } catch {
      // ignore
    }
    setPublicStoreSlug(null);
    setPublicLeadSlug(null);
    setPublicPortalToken(tokenVal);
  };

  const exitPublicViews = () => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('store');
      url.searchParams.delete('portal');
      url.searchParams.delete('leadForm');
      window.history.replaceState(null, '', url.pathname + url.search);
    } catch {
      // ignore
    }
    setPublicStoreSlug(null);
    setPublicPortalToken(null);
    setPublicLeadSlug(null);
  };

  const toggleSidebarCollapse = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(
          SIDEBAR_COLLAPSED_STORAGE_KEY,
          next ? '1' : '0',
        );
      } catch {
        // Ignore storage quota / privacy mode errors
      }
      return next;
    });
  };

  const setSubTab = <K extends keyof SubTabMap>(
    section: K,
    tab: SubTabMap[K],
  ) => {
    setSubTabs((prev) => ({ ...prev, [section]: tab }));
  };

  const activeSubTab = hasSubTabSupport(activeSection)
    ? subTabs[activeSection]
    : undefined;

  const handleSelectSubTab = (section: NavSection, subTab: string) => {
    setActiveSection(section);
    if (hasSubTabSupport(section)) {
      setSubTabs((prev) => ({ ...prev, [section]: subTab }));
    }
  };

  // Global Cmd+K / Ctrl+K shortcut
  useEffect(() => {
    if (!authenticated) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authenticated]);

  useEffect(() => {
    const moduleSections: ModuleId[] = [
      'crm',
      'sales',
      'inventory',
      'projects',
      'finance',
      'automation',
      'hr',
      'marketing',
      'website',
    ];
    if (
      moduleSections.includes(activeSection as ModuleId) &&
      !isModuleEnabled(activeSection as ModuleId)
    ) {
      setActiveSection('overview');
    }
  }, [activeSection, state.modules, isModuleEnabled]);

  if (publicStoreSlug) {
    return (
      <PublicStorefrontScreen
        slug={publicStoreSlug}
        showBackToWorkspace={authenticated}
        onOpenPortalToken={navigateToPortalToken}
        onExitStorefront={exitPublicViews}
      />
    );
  }

  if (publicPortalToken) {
    return (
      <PublicCustomerPortalScreen
        portalToken={publicPortalToken}
        showBackToWorkspace={authenticated}
        onOpenStoreSlug={navigateToStoreSlug}
        onExitPortal={exitPublicViews}
      />
    );
  }

  if (publicLeadSlug) {
    return (
      <PublicLeadFormScreen
        slug={publicLeadSlug}
        onBackToLogin={exitPublicViews}
      />
    );
  }

  if (!authenticated) {
    return <AuthScreen />;
  }

  const handleNavigate = (section: NavSection, partyId?: string) => {
    setActiveSection(section);
    if (section === 'crm' && partyId) {
      setSubTab('crm', 'directory');
      setSelectedPartyId(partyId);
    }
  };

  const openHybridOrder = () => {
    if (isModuleEnabled('sales')) {
      setActiveSection('sales');
      setNewOrderModalOpen(true);
    }
  };

  const handleQuickCreate = (target: QuickCreateTarget) => {
    switch (target) {
      case 'party':
        setActiveSection('crm');
        setSubTab('crm', 'directory');
        setNewPartyModalOpen(true);
        break;
      case 'deal':
        setActiveSection('crm');
        setSubTab('crm', 'pipeline');
        setNewDealModalOpen(true);
        break;
      case 'project':
        setActiveSection('projects');
        setNewProjectModalOpen(true);
        break;
      case 'contract':
        setActiveSection('contracts');
        setNewContractModalOpen(true);
        break;
      case 'quote':
        setActiveSection('finance');
        setSubTab('finance', 'quotes');
        setNewQuoteModalOpen(true);
        break;
      case 'order':
        openHybridOrder();
        break;
      case 'file':
        setActiveSection('files');
        setUploadFileModalOpen(true);
        break;
    }
  };

  return (
    <div className="min-h-screen flex bg-[#f5f5f7] text-[#1d1d1f]">
      <Sidebar
        activeSection={activeSection}
        activeSubTab={activeSubTab}
        onSelect={setActiveSection}
        onSelectSubTab={handleSelectSubTab}
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapse}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeSection={activeSection}
          activeSubTab={activeSubTab}
          onNavigate={setActiveSection}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onOpenCommand={() => setCommandOpen(true)}
          onQuickCreate={handleQuickCreate}
        />

        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 py-8 lg:py-10">
          {actionError && (
            <div className="mb-6 bg-rose-50 border border-rose-200 text-rose-800 rounded-[14px] px-4 py-3 text-[13px] flex items-center justify-between gap-4">
              <span>{translateError(locale, actionError)}</span>
              <button
                type="button"
                onClick={clearActionError}
                className="text-xs font-medium underline shrink-0"
              >
                {t(locale, 'close')}
              </button>
            </div>
          )}
          <CascadeBanner />

          {activeSection === 'overview' && (
            <OverviewView
              onNavigate={setActiveSection}
              onOpenNewOrder={openHybridOrder}
            />
          )}
          {activeSection === 'crm' && (
            <CrmView
              activeTab={subTabs.crm}
              onTabChange={(next) => setSubTab('crm', next)}
              selectedPartyId={selectedPartyId}
              onSelectParty={setSelectedPartyId}
              newPartyModalOpen={newPartyModalOpen}
              onOpenNewPartyModal={() => setNewPartyModalOpen(true)}
              onCloseNewPartyModal={() => setNewPartyModalOpen(false)}
              newDealModalOpen={newDealModalOpen}
              onCloseNewDealModal={() => setNewDealModalOpen(false)}
            />
          )}
          {activeSection === 'sales' && (
            <SalesView
              newOrderModalOpen={newOrderModalOpen}
              onCloseNewOrderModal={() => setNewOrderModalOpen(false)}
            />
          )}
          {activeSection === 'inventory' && (
            <InventoryView
              activeTab={subTabs.inventory}
              onTabChange={(next) => setSubTab('inventory', next)}
            />
          )}
          {activeSection === 'projects' && (
            <ProjectsView
              activeTab={subTabs.projects}
              onTabChange={(next) => setSubTab('projects', next)}
              newProjectModalOpen={newProjectModalOpen}
              onCloseNewProjectModal={() => setNewProjectModalOpen(false)}
            />
          )}
          {activeSection === 'finance' && (
            <FinanceView
              activeTab={subTabs.finance}
              onTabChange={(next) => setSubTab('finance', next)}
              newQuoteModalOpen={newQuoteModalOpen}
              onCloseNewQuoteModal={() => setNewQuoteModalOpen(false)}
            />
          )}
          {activeSection === 'automation' && (
            <AutomationView
              activeTab={subTabs.automation}
              onTabChange={(next) => setSubTab('automation', next)}
            />
          )}
          {activeSection === 'hr' && (
            <HrView
              activeTab={subTabs.hr}
              onTabChange={(next) => setSubTab('hr', next)}
            />
          )}
          {activeSection === 'marketing' && (
            <MarketingView
              activeTab={subTabs.marketing}
              onTabChange={(next) => setSubTab('marketing', next)}
            />
          )}
          {activeSection === 'website' && (
            <WebsiteView
              activeTab={subTabs.website}
              onTabChange={(next) => setSubTab('website', next)}
              onOpenStoreSlug={navigateToStoreSlug}
              onOpenPortalToken={navigateToPortalToken}
            />
          )}
          {activeSection === 'contracts' && hasPermission('contracts:read') && (
            <ContractsView
              newContractModalOpen={newContractModalOpen}
              onCloseNewContractModal={() => setNewContractModalOpen(false)}
            />
          )}
          {activeSection === 'files' && hasPermission('files:read') && (
            <FilesView
              uploadModalOpen={uploadFileModalOpen}
              onOpenUploadModal={() => setUploadFileModalOpen(true)}
              onCloseUploadModal={() => setUploadFileModalOpen(false)}
            />
          )}
          {activeSection === 'modules' && <ModulesView />}
          {activeSection === 'settings' && (
            <SettingsView
              activeTab={subTabs.settings}
              onTabChange={(next) => setSubTab('settings', next)}
            />
          )}
          {activeSection === 'platform' && user?.isPlatformAdmin && (
            <PlatformAdminView
              activeTab={subTabs.platform}
              onTabChange={(next) => setSubTab('platform', next)}
            />
          )}
        </main>
      </div>

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        onNavigate={handleNavigate}
      />
    </div>
  );
}

export default function App() {
  return (
    <WorkspaceProvider>
      <BrandyarShell />
    </WorkspaceProvider>
  );
}
