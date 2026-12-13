import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { CascadeBanner } from './components/CascadeBanner';
import { CommandPalette } from './components/CommandPalette';
import { DesktopUpdateBanner } from './components/DesktopUpdateBanner';
import { Sidebar } from './components/Sidebar';
import { TopBar, type QuickCreateTarget } from './components/TopBar';
import { apiResolvePublicHost } from './lib/api';
import { t, translateError } from './lib/i18n';
import {
  DEFAULT_SUB_TABS,
  hasSubTabSupport,
  type SubTabMap,
} from './lib/navigation';
import { WorkspaceProvider, useWorkspace } from './store/useWorkspaceStore';
import type { ModuleId, NavSection } from './types/os';

function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
) {
  return lazy(async () => {
    try {
      return await factory();
    } catch (firstError) {
      await new Promise((r) => setTimeout(r, 350));
      try {
        return await factory();
      } catch {
        throw firstError;
      }
    }
  });
}

const AuthScreen = lazyWithRetry(() =>
  import('./components/AuthScreen').then((m) => ({ default: m.AuthScreen })),
);
const AutomationView = lazyWithRetry(() =>
  import('./components/views/AutomationView').then((m) => ({
    default: m.AutomationView,
  })),
);
const ContractsView = lazyWithRetry(() =>
  import('./components/views/ContractsView').then((m) => ({
    default: m.ContractsView,
  })),
);
const CrmView = lazyWithRetry(() =>
  import('./components/views/CrmView').then((m) => ({ default: m.CrmView })),
);
const FilesView = lazyWithRetry(() =>
  import('./components/views/FilesView').then((m) => ({ default: m.FilesView })),
);
const FinanceView = lazyWithRetry(() =>
  import('./components/views/FinanceView').then((m) => ({
    default: m.FinanceView,
  })),
);
const HrView = lazyWithRetry(() =>
  import('./components/views/HrView').then((m) => ({ default: m.HrView })),
);
const InventoryView = lazyWithRetry(() =>
  import('./components/views/InventoryView').then((m) => ({
    default: m.InventoryView,
  })),
);
const MarketingView = lazyWithRetry(() =>
  import('./components/views/MarketingView').then((m) => ({
    default: m.MarketingView,
  })),
);
const ModulesView = lazyWithRetry(() =>
  import('./components/views/ModulesView').then((m) => ({
    default: m.ModulesView,
  })),
);
const OverviewView = lazyWithRetry(() =>
  import('./components/views/OverviewView').then((m) => ({
    default: m.OverviewView,
  })),
);
const PlatformAdminView = lazyWithRetry(() =>
  import('./components/views/PlatformAdminView').then((m) => ({
    default: m.PlatformAdminView,
  })),
);
const ProjectsView = lazyWithRetry(() =>
  import('./components/views/ProjectsView').then((m) => ({
    default: m.ProjectsView,
  })),
);
const SalesView = lazyWithRetry(() =>
  import('./components/views/SalesView').then((m) => ({ default: m.SalesView })),
);
const SettingsView = lazyWithRetry(() =>
  import('./components/views/SettingsView').then((m) => ({
    default: m.SettingsView,
  })),
);
const WebsiteView = lazyWithRetry(() =>
  import('./components/views/WebsiteView').then((m) => ({
    default: m.WebsiteView,
  })),
);
const PublicCustomerPortalScreen = lazyWithRetry(() =>
  import('./components/PublicCustomerPortalScreen').then((m) => ({
    default: m.PublicCustomerPortalScreen,
  })),
);
const PublicLeadFormScreen = lazyWithRetry(() =>
  import('./components/PublicLeadFormScreen').then((m) => ({
    default: m.PublicLeadFormScreen,
  })),
);
const PublicStorefrontScreen = lazyWithRetry(() =>
  import('./components/PublicStorefrontScreen').then((m) => ({
    default: m.PublicStorefrontScreen,
  })),
);
const PublicSandboxPaymentScreen = lazyWithRetry(() =>
  import('./components/PublicSandboxPaymentScreen').then((m) => ({
    default: m.PublicSandboxPaymentScreen,
  })),
);

function ScreenLoadingFallback({ fullPage = false }: { fullPage?: boolean }) {
  return (
    <div
      className={
        fullPage
          ? 'min-h-screen bg-[#f5f5f7] flex items-center justify-center p-6 text-[#6e6e73]'
          : 'py-20 flex items-center justify-center text-[#6e6e73]'
      }
    >
      <Loader2 className="w-6 h-6 animate-spin text-[#0071e3]" />
    </div>
  );
}

const SIDEBAR_COLLAPSED_STORAGE_KEY = 'brandyar_sidebar_collapsed';

function BrandyarShell() {
  const {
    authenticated,
    sessionRestoring,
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
  const [publicPaymentSimId, setPublicPaymentSimId] = useState<string | null>(() => {
    try {
      const val = new URLSearchParams(window.location.search).get('paymentSim');
      return val && val.trim().length > 0 ? val.trim() : null;
    } catch {
      return null;
    }
  });
  const [hostResolvedStore, setHostResolvedStore] = useState<boolean>(false);

  // Automatic Host-Header Tenant Subdomain & Custom Domain resolution
  useEffect(() => {
    if (publicStoreSlug || publicPortalToken || publicLeadSlug || publicPaymentSimId) {
      return;
    }
    let active = true;
    apiResolvePublicHost()
      .then((res) => {
        if (!active) return;
        if (res.matched && res.storeSlug) {
          setPublicStoreSlug(res.storeSlug);
          setHostResolvedStore(true);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const navigateToStoreSlug = (slug: string, paymentStatus?: 'paid' | 'failed') => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('portal');
      url.searchParams.delete('leadForm');
      url.searchParams.delete('paymentSim');
      if (!hostResolvedStore) {
        url.searchParams.set('store', slug);
      }
      if (paymentStatus) {
        url.searchParams.set('paymentStatus', paymentStatus);
      } else {
        url.searchParams.delete('paymentStatus');
      }
      window.history.replaceState(null, '', url.pathname + url.search);
    } catch {
      // ignore
    }
    setPublicPortalToken(null);
    setPublicLeadSlug(null);
    setPublicPaymentSimId(null);
    setPublicStoreSlug(slug);
  };

  const navigateToPortalToken = (tokenVal: string, paymentStatus?: 'paid' | 'failed') => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('store');
      url.searchParams.delete('leadForm');
      url.searchParams.delete('paymentSim');
      url.searchParams.set('portal', tokenVal);
      if (paymentStatus) {
        url.searchParams.set('paymentStatus', paymentStatus);
      }
      window.history.replaceState(null, '', url.pathname + url.search);
    } catch {
      // ignore
    }
    setPublicStoreSlug(null);
    setPublicLeadSlug(null);
    setPublicPaymentSimId(null);
    setPublicPortalToken(tokenVal);
  };

  const navigateToPaymentSim = (txId: string) => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('store');
      url.searchParams.delete('portal');
      url.searchParams.delete('leadForm');
      url.searchParams.set('paymentSim', txId);
      window.history.replaceState(null, '', url.pathname + url.search);
    } catch {
      // ignore
    }
    setPublicStoreSlug(null);
    setPublicPortalToken(null);
    setPublicLeadSlug(null);
    setPublicPaymentSimId(txId);
  };

  const exitPublicViews = () => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('store');
      url.searchParams.delete('portal');
      url.searchParams.delete('leadForm');
      url.searchParams.delete('paymentSim');
      url.searchParams.delete('page');
      url.searchParams.delete('paymentStatus');
      window.history.replaceState(null, '', url.pathname + url.search);
    } catch {
      // ignore
    }
    setHostResolvedStore(false);
    setPublicStoreSlug(null);
    setPublicPortalToken(null);
    setPublicLeadSlug(null);
    setPublicPaymentSimId(null);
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

  if (publicPaymentSimId) {
    return (
      <Suspense fallback={<ScreenLoadingFallback fullPage />}>
        <PublicSandboxPaymentScreen
          transactionId={publicPaymentSimId}
          onPaymentComplete={({ status, portalToken, storeSlug }) => {
            if (portalToken) {
              navigateToPortalToken(portalToken, status === 'paid' ? 'paid' : 'failed');
            } else {
              navigateToStoreSlug(storeSlug, status === 'paid' ? 'paid' : 'failed');
            }
          }}
          onExit={exitPublicViews}
        />
      </Suspense>
    );
  }

  if (publicStoreSlug) {
    return (
      <Suspense fallback={<ScreenLoadingFallback fullPage />}>
        <PublicStorefrontScreen
          slug={publicStoreSlug}
          showBackToWorkspace={authenticated && !hostResolvedStore}
          onOpenPortalToken={navigateToPortalToken}
          onOpenPaymentSim={navigateToPaymentSim}
          onExitStorefront={exitPublicViews}
        />
      </Suspense>
    );
  }

  if (publicPortalToken) {
    return (
      <Suspense fallback={<ScreenLoadingFallback fullPage />}>
        <PublicCustomerPortalScreen
          portalToken={publicPortalToken}
          showBackToWorkspace={authenticated}
          onOpenStoreSlug={navigateToStoreSlug}
          onExitPortal={exitPublicViews}
        />
      </Suspense>
    );
  }

  if (publicLeadSlug) {
    return (
      <Suspense fallback={<ScreenLoadingFallback fullPage />}>
        <PublicLeadFormScreen
          slug={publicLeadSlug}
          onBackToLogin={exitPublicViews}
        />
      </Suspense>
    );
  }

  if (!authenticated) {
    if (sessionRestoring) {
      return <ScreenLoadingFallback fullPage />;
    }
    return (
      <Suspense fallback={<ScreenLoadingFallback fullPage />}>
        <AuthScreen />
      </Suspense>
    );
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
          <DesktopUpdateBanner />
          <CascadeBanner />

          <Suspense fallback={<ScreenLoadingFallback />}>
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
          </Suspense>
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

interface DesktopBootStatusPayload {
  port: number;
  ready: boolean;
  url: string;
  dataDir: string;
  logTail: string;
}

function isTauriAssetOrigin(): boolean {
  try {
    const { protocol, hostname } = window.location;
    return protocol === 'tauri:' || hostname === 'tauri.localhost';
  } catch {
    return false;
  }
}

function DesktopBootScreen() {
  const [elapsedSec, setElapsedSec] = useState(0);
  const [status, setStatus] = useState<DesktopBootStatusPayload | null>(null);
  const [failed, setFailed] = useState(false);

  const invokeBootStatus = async (): Promise<DesktopBootStatusPayload | null> => {
    try {
      const tauri = (window as unknown as {
        __TAURI__?: {
          core?: {
            invoke?: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
          };
        };
      }).__TAURI__;
      if (!tauri?.core?.invoke) return null;
      return await tauri.core.invoke<DesktopBootStatusPayload>('get_desktop_boot_status');
    } catch {
      return null;
    }
  };

  useEffect(() => {
    let active = true;
    const startedAt = Date.now();

    const poll = async () => {
      const info = await invokeBootStatus();
      if (!active) return;
      if (info) {
        setStatus(info);
        if (info.ready && info.url) {
          window.location.replace(info.url);
          return;
        }
      }
      const secs = Math.floor((Date.now() - startedAt) / 1000);
      setElapsedSec(secs);
      if (secs >= 25) {
        setFailed(true);
      }
    };

    void poll();
    const timer = window.setInterval(() => {
      void poll();
    }, 600);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const handleRestart = async () => {
    try {
      const tauri = (window as unknown as {
        __TAURI__?: {
          core?: {
            invoke?: <T>(cmd: string) => Promise<T>;
          };
        };
      }).__TAURI__;
      if (tauri?.core?.invoke) {
        await tauri.core.invoke('restart_desktop_app');
        return;
      }
    } catch {
      // fallback to reload
    }
    window.location.reload();
  };

  return (
    <div
      dir="rtl"
      className="min-h-screen bg-[#f5f5f7] text-[#1d1d1f] flex items-center justify-center p-6"
    >
      <div className="max-w-lg w-full bg-white rounded-[22px] border border-[#e5e5ea] p-8 text-center space-y-5 shadow-sm">
        <div className="w-12 h-12 rounded-2xl bg-[#1d1d1f] text-white font-semibold text-xl flex items-center justify-center mx-auto">
          ب
        </div>
        {!failed ? (
          <>
            <div className="space-y-1.5">
              <h1 className="text-[18px] font-semibold">
                در حال راه‌اندازی نسخه دسکتاپ برندیار...
              </h1>
              <p className="text-[13px] text-[#6e6e73]">
                پایگاه داده محلی و سرویس داخلی در حال آماده‌سازی است.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2.5 text-[12px] text-[#6e6e73]">
              <Loader2 className="w-4 h-4 animate-spin text-[#0071e3]" />
              <span className="tabular-nums">
                {elapsedSec > 0 ? `${elapsedSec} ثانیه` : 'لطفاً چند لحظه صبر کنید'}
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="space-y-1.5">
              <h1 className="text-[17px] font-semibold text-rose-700">
                سرویس محلی برندیار پاسخ نداد
              </h1>
              <p className="text-[13px] text-[#6e6e73] leading-relaxed">
                لطفاً برنامه را مجدداً اجرا کنید. جزئیات خطا در زیر برای بررسی نمایش داده شده است:
              </p>
            </div>
            {status?.logTail && (
              <pre
                dir="ltr"
                className="text-left text-[11px] font-mono text-[#48484a] bg-[#f5f5f7] border border-[#e5e5ea] rounded-[12px] p-3 max-h-48 overflow-auto whitespace-pre-wrap break-all"
              >
                {status.logTail}
              </pre>
            )}
            <div className="flex items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleRestart}
                className="h-10 px-6 rounded-full bg-[#0071e3] text-white text-[13px] font-medium hover:bg-[#0077ed] transition-colors"
              >
                اجرای مجدد برنامه
              </button>
              {status?.url && (
                <button
                  type="button"
                  onClick={() => window.location.replace(status.url)}
                  className="h-10 px-5 rounded-full border border-[#d2d2d7] bg-white text-[#1d1d1f] text-[13px] font-medium hover:bg-[#f5f5f7] transition-colors"
                >
                  تلاش برای اتصال
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function App() {
  if (isTauriAssetOrigin()) {
    return <DesktopBootScreen />;
  }
  return (
    <WorkspaceProvider>
      <BrandyarShell />
    </WorkspaceProvider>
  );
}
