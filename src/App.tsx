import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, CloudDownload, Loader2, Trash2, X } from 'lucide-react';
import { CascadeBanner } from './components/CascadeBanner';
import {
  CommandPalette,
  type CommandNavigateTarget,
  type CommandQuickAction,
} from './components/CommandPalette';
import { DesktopUpdateBanner } from './components/DesktopUpdateBanner';
import {
  PublicLegalPage,
  resolveLegalSlugFromLocation,
  type LegalPageSlug,
} from './components/PublicLegalPage';
import { AgentSidebar, type AgentPromptTrigger } from './components/AgentSidebar';
import { MobileBottomNav } from './components/MobileBottomNav';
import { SectionSubTabBar } from './components/SectionSubTabBar';
import { Sidebar } from './components/Sidebar';
import { TopBar, type QuickCreateTarget } from './components/TopBar';
import {
  apiApplyPendingCloudMigration,
  apiDiscardPendingCloudMigration,
  apiGetPendingCloudMigration,
  apiGetSystemRuntime,
  apiGetUserEntitlement,
  apiResolvePublicHost,
  type AgentEntityContextPayload,
  type PendingCloudMigrationInfo,
} from './lib/api';
import { isTauriDesktop } from './lib/desktopBridge';
import { pickText } from './lib/format';
import { t, translateError } from './lib/i18n';
import {
  DEFAULT_SUB_TABS,
  hasSubTabSupport,
  type SubTabMap,
} from './lib/navigation';
import { canAccessNavSection } from './lib/permissions';
import { WorkspaceProvider, useWorkspace } from './store/useWorkspaceStore';
import type { ModuleId, NavSection } from './types/os';

function triggerGuardedChunkReload() {
  try {
    const key = 'brandyar_vite_preload_reloaded';
    const last = Number(window.sessionStorage.getItem(key) ?? '0');
    if (Date.now() - last > 10_000) {
      window.sessionStorage.setItem(key, String(Date.now()));
      window.location.reload();
    }
  } catch {
    // ignore storage errors
  }
}

function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
) {
  const loadValidated = async (): Promise<{ default: T }> => {
    const mod = await factory();
    if (!mod || !mod.default) {
      throw new Error('Failed to load page module.');
    }
    return mod;
  };

  return lazy(async () => {
    try {
      return await loadValidated();
    } catch (firstError) {
      await new Promise((r) => setTimeout(r, 350));
      try {
        return await loadValidated();
      } catch (secondError) {
        triggerGuardedChunkReload();
        throw secondError instanceof Error ? secondError : firstError;
      }
    }
  });
}

const AuthScreen = lazyWithRetry(() =>
  import('./components/AuthScreen').then((m) => ({ default: m.AuthScreen })),
);
const CloudAccessGate = lazyWithRetry(() =>
  import('./components/CloudAccessGate').then((m) => ({
    default: m.CloudAccessGate,
  })),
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
const TasksView = lazyWithRetry(() =>
  import('./components/views/TasksView').then((m) => ({
    default: m.TasksView,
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
const PublicSubPaymentSimScreen = lazyWithRetry(() =>
  import('./components/PublicSubPaymentSimScreen').then((m) => ({
    default: m.PublicSubPaymentSimScreen,
  })),
);
const PublicInvoicePayScreen = lazyWithRetry(() =>
  import('./components/PublicInvoicePayScreen').then((m) => ({
    default: m.PublicInvoicePayScreen,
  })),
);

function ScreenLoadingFallback({ fullPage = false }: { fullPage?: boolean }) {
  return (
    <div
      className={
        fullPage
          ? 'min-h-screen bg-[#f5f5f7] dark:bg-[#111113] flex items-center justify-center p-6 text-[#6e6e73] dark:text-[#a1a1a6]'
          : 'py-20 flex items-center justify-center text-[#6e6e73] dark:text-[#a1a1a6]'
      }
    >
      <Loader2 className="w-6 h-6 animate-spin text-[#0071e3] dark:text-[#2997ff]" />
    </div>
  );
}

const SIDEBAR_COLLAPSED_STORAGE_KEY = 'brandyar_sidebar_collapsed';
const AGENT_SIDEBAR_OPEN_STORAGE_KEY = 'brandyar_agent_sidebar_open';

function BrandyarShell() {
  const {
    authenticated,
    sessionRestoring,
    authToken,
    user,
    publicPlatformConfig,
    state,
    authLocale,
    isModuleEnabled,
    hasPermission,
    actionError,
    clearActionError,
    updateCurrentUserSubscription,
    refreshWorkspaceSession,
  } = useWorkspace();
  const { locale } = state.config;
  const activeUiLocale = authenticated ? locale : authLocale;
  const isFa = activeUiLocale === 'fa';

  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [deepLinkEntity, setDeepLinkEntity] = useState<{
    section: NavSection;
    entityId: string;
  } | null>(null);
  const [subTabs, setSubTabs] = useState<SubTabMap>(DEFAULT_SUB_TABS);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [agentSidebarOpen, setAgentSidebarOpen] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(AGENT_SIDEBAR_OPEN_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [agentPromptTrigger, setAgentPromptTrigger] =
    useState<AgentPromptTrigger | null>(null);
  const [selectedPartyId, setSelectedPartyId] = useState<string | null>(null);
  const [prefillPartyId, setPrefillPartyId] = useState<string | null>(null);
  const [newOrderModalOpen, setNewOrderModalOpen] = useState(false);
  const [newTaskModalOpen, setNewTaskModalOpen] = useState(false);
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
  const [subPaySimId, setSubPaySimId] = useState<string | null>(() => {
    try {
      const val = new URLSearchParams(window.location.search).get('subPaySim');
      return val && val.trim().length > 0 ? val.trim() : null;
    } catch {
      return null;
    }
  });
  const [payInvoiceToken, setPayInvoiceToken] = useState<string | null>(() => {
    try {
      const val = new URLSearchParams(window.location.search).get('payInvoice');
      return val && val.trim().length > 0 ? val.trim() : null;
    } catch {
      return null;
    }
  });
  const [publicLegalSlug, setPublicLegalSlug] = useState<LegalPageSlug | null>(
    () => resolveLegalSlugFromLocation(),
  );

  useEffect(() => {
    const syncLegalFromLocation = () => {
      setPublicLegalSlug(resolveLegalSlugFromLocation());
    };
    window.addEventListener('popstate', syncLegalFromLocation);
    return () => window.removeEventListener('popstate', syncLegalFromLocation);
  }, []);
  const [billingBanner, setBillingBanner] = useState<{
    status: 'paid' | 'failed';
    plan?: string;
    isSandbox?: boolean;
  } | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const res = params.get('billingResult');
      if (res === 'paid' || res === 'failed') {
        const plan = params.get('plan') || undefined;
        return {
          status: res,
          plan,
        };
      }
      return null;
    } catch {
      return null;
    }
  });
  const [pendingCloudMigration, setPendingCloudMigration] =
    useState<PendingCloudMigrationInfo | null>(null);
  const [applyingCloudMigration, setApplyingCloudMigration] = useState(false);
  const [cloudMigrationMsg, setCloudMigrationMsg] = useState<string | null>(null);
  const [hostResolvedStore, setHostResolvedStore] = useState<boolean>(false);

  // Automatic Host-Header Tenant Subdomain & Custom Domain resolution
  useEffect(() => {
    if (
      publicStoreSlug ||
      publicPortalToken ||
      publicLeadSlug ||
      publicPaymentSimId ||
      subPaySimId ||
      payInvoiceToken ||
      publicLegalSlug
    ) {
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
      url.searchParams.delete('payInvoice');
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
    setPayInvoiceToken(null);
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

  const lastNonAiSectionRef = useRef<NavSection>('overview');
  useEffect(() => {
    if (activeSection !== 'ai') {
      lastNonAiSectionRef.current = activeSection;
    }
  }, [activeSection]);

  const setAgentSidebarPersisted = (next: boolean) => {
    setAgentSidebarOpen(next);
    try {
      window.localStorage.setItem(
        AGENT_SIDEBAR_OPEN_STORAGE_KEY,
        next ? '1' : '0',
      );
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  };

  const openAiFullscreen = () => {
    setActiveSection('ai');
    setAgentSidebarPersisted(false);
  };

  const dockAiToSidebar = () => {
    const target =
      lastNonAiSectionRef.current !== 'ai'
        ? lastNonAiSectionRef.current
        : 'overview';
    setActiveSection(target);
    setAgentSidebarPersisted(true);
  };

  const toggleAgentSidebar = () => {
    if (activeSection === 'ai') {
      dockAiToSidebar();
      return;
    }
    setAgentSidebarPersisted(!agentSidebarOpen);
  };

  const activeEntityContext = useMemo<AgentEntityContextPayload | null>(() => {
    if (activeSection === 'crm' && selectedPartyId) {
      const party = state.parties.find((p) => p.id === selectedPartyId);
      if (party) {
        return {
          entityType: 'party',
          entityId: party.id,
          label: pickText(party.name, locale),
        };
      }
    }
    return null;
  }, [activeSection, selectedPartyId, state.parties, locale]);

  const handleAskAgent = (
    prompt: string,
    entityContext?: AgentEntityContextPayload | null,
  ) => {
    const clean = prompt.trim();
    if (!clean) return;
    if (activeSection !== 'ai') {
      setAgentSidebarPersisted(true);
    }
    setAgentPromptTrigger({
      id: `ai_trig_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      prompt: clean,
      entityContext: entityContext ?? activeEntityContext,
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

  const effectiveIsPlatformAdmin =
    Boolean(user?.isPlatformAdmin) &&
    !isTauriDesktop() &&
    !publicPlatformConfig?.isDesktop;

  const handleSelectSubTab = (section: NavSection, subTab: string) => {
    if (
      !canAccessNavSection(
        section,
        hasPermission,
        isModuleEnabled,
        effectiveIsPlatformAdmin,
      )
    ) {
      return;
    }
    setActiveSection(section);
    if (hasSubTabSupport(section)) {
      setSubTabs((prev) => ({ ...prev, [section]: subTab }));
    }
  };

  // Handle post-payment callback query params (refresh entitlement + open Settings > Billing)
  useEffect(() => {
    if (!authenticated || !authToken || !billingBanner) return;
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('billingResult')) {
        url.searchParams.delete('billingResult');
        url.searchParams.delete('plan');
        url.searchParams.delete('reason');
        window.history.replaceState(null, '', url.pathname + url.search);
      }
    } catch {
      // ignore
    }
    setActiveSection('settings');
    setSubTabs((prev) => ({ ...prev, settings: 'billing' }));
    if (billingBanner.status === 'paid') {
      apiGetUserEntitlement(authToken)
        .then((res) => {
          updateCurrentUserSubscription(res.subscription);
          return refreshWorkspaceSession();
        })
        .catch(() => {});
    }
  }, [
    authenticated,
    authToken,
    billingBanner,
    updateCurrentUserSubscription,
    refreshWorkspaceSession,
  ]);

  // Pending Cloud-to-Local Migration Inspection on Desktop Sidecar (never auto-redirects away from local/LAN)
  useEffect(() => {
    if (!authenticated || !authToken) return;
    let active = true;

    const importParam = (() => {
      try {
        return new URLSearchParams(window.location.search).get('importCloudMigration') === '1';
      } catch {
        return false;
      }
    })();

    apiGetSystemRuntime()
      .then(async (rt) => {
        if (!active || !rt.isDesktop) return;

        if (rt.hasPendingMigration || importParam) {
          try {
            const pending = await apiGetPendingCloudMigration(authToken);
            if (active && pending.hasPending) {
              setPendingCloudMigration(pending);
            }
          } catch {
            // ignore
          }
          if (importParam) {
            try {
              const url = new URL(window.location.href);
              url.searchParams.delete('importCloudMigration');
              window.history.replaceState(null, '', url.pathname + url.search);
            } catch {
              // ignore
            }
          }
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [authenticated, authToken]);

  const isCloudPanelLocked = Boolean(
    authenticated &&
      user &&
      !user.isPlatformAdmin &&
      !publicPlatformConfig?.isDesktop &&
      user.subscription &&
      !user.subscription.hasCloudPanelAccess,
  );

  // Global Cmd+K / Ctrl+K (Command Palette) and Cmd+J / Ctrl+J (Agentic Copilot Sidebar) shortcuts
  useEffect(() => {
    if (!authenticated || isCloudPanelLocked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        if (activeSection === 'ai') {
          const target =
            lastNonAiSectionRef.current !== 'ai'
              ? lastNonAiSectionRef.current
              : 'overview';
          setActiveSection(target);
          setAgentSidebarPersisted(true);
        } else {
          setAgentSidebarOpen((prev) => {
            const next = !prev;
            try {
              window.localStorage.setItem(
                AGENT_SIDEBAR_OPEN_STORAGE_KEY,
                next ? '1' : '0',
              );
            } catch {
              // ignore
            }
            return next;
          });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authenticated, isCloudPanelLocked, activeSection]);

  useEffect(() => {
    if (
      activeSection !== 'overview' &&
      !canAccessNavSection(
        activeSection,
        hasPermission,
        isModuleEnabled,
        effectiveIsPlatformAdmin,
      )
    ) {
      setActiveSection('overview');
    }
  }, [
    activeSection,
    state.modules,
    isModuleEnabled,
    hasPermission,
    effectiveIsPlatformAdmin,
  ]);

  if (payInvoiceToken) {
    return (
      <Suspense fallback={<ScreenLoadingFallback fullPage />}>
        <PublicInvoicePayScreen
          token={payInvoiceToken}
          onExit={() => {
            try {
              const url = new URL(window.location.href);
              url.searchParams.delete('payInvoice');
              url.searchParams.delete('status');
              window.history.replaceState(null, '', url.pathname + url.search);
            } catch {
              // ignore
            }
            setPayInvoiceToken(null);
          }}
        />
      </Suspense>
    );
  }

  if (subPaySimId) {
    return (
      <Suspense fallback={<ScreenLoadingFallback fullPage />}>
        <PublicSubPaymentSimScreen
          paymentId={subPaySimId}
          onDone={(result, planCode) => {
            try {
              const url = new URL(window.location.href);
              url.searchParams.delete('subPaySim');
              window.history.replaceState(null, '', url.pathname + url.search);
            } catch {
              // ignore
            }
            setSubPaySimId(null);
            setBillingBanner({
              status: result,
              plan: planCode || undefined,
              isSandbox: true,
            });
          }}
        />
      </Suspense>
    );
  }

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

  if (publicLegalSlug) {
    return (
      <PublicLegalPage
        slug={publicLegalSlug}
        initialLocale={authenticated ? locale : authLocale}
        onNavigateSlug={(next) => setPublicLegalSlug(next)}
        onBackToApp={() => setPublicLegalSlug(null)}
      />
    );
  }

  if (!authenticated) {
    if (sessionRestoring) {
      return <ScreenLoadingFallback fullPage />;
    }
    return (
      <>
        <DesktopUpdateBanner />
        <Suspense fallback={<ScreenLoadingFallback fullPage />}>
          <AuthScreen />
        </Suspense>
      </>
    );
  }

  const resolvedBillingBanner = billingBanner
    ? {
        status: billingBanner.status,
        message:
          billingBanner.status === 'paid'
            ? billingBanner.isSandbox
              ? isFa
                ? `پرداخت آزمایشی اشتراک با موفقیت تأیید شد${billingBanner.plan ? ` (پلن ${billingBanner.plan.toUpperCase()})` : ''}.`
                : `Sandbox subscription payment confirmed${billingBanner.plan ? ` (${billingBanner.plan.toUpperCase()})` : ''}.`
              : billingBanner.plan
                ? isFa
                  ? `پرداخت اشتراک با موفقیت انجام شد و پلن ${billingBanner.plan.toUpperCase()} فعال گردید.`
                  : `Subscription payment succeeded and the ${billingBanner.plan.toUpperCase()} plan is now active.`
                : isFa
                  ? 'پرداخت اشتراک با موفقیت انجام شد و اشتراک شما فعال گردید.'
                  : 'Subscription payment succeeded and your plan is now active.'
            : billingBanner.isSandbox
              ? isFa
                ? 'پرداخت آزمایشی اشتراک لغو شد.'
                : 'Sandbox subscription payment was cancelled.'
              : isFa
                ? 'پرداخت اشتراک تکمیل نشد یا توسط کاربر لغو گردید.'
                : 'Subscription payment was not completed or was cancelled.',
      }
    : null;

  if (isCloudPanelLocked) {
    return (
      <>
        <DesktopUpdateBanner />
        <Suspense fallback={<ScreenLoadingFallback fullPage />}>
          <CloudAccessGate
            billingBanner={resolvedBillingBanner}
            onDismissBillingBanner={() => setBillingBanner(null)}
          />
        </Suspense>
      </>
    );
  }

  const handleNavigate = (section: NavSection, partyId?: string) => {
    if (
      !canAccessNavSection(
        section,
        hasPermission,
        isModuleEnabled,
        effectiveIsPlatformAdmin,
      )
    ) {
      return;
    }
    if (section === 'ai') {
      setAgentSidebarPersisted(false);
    }
    setActiveSection(section);
    if (section === 'crm' && partyId) {
      setSubTab('crm', 'directory');
      setSelectedPartyId(partyId);
    }
  };

  const handleCommandNavigate = (target: CommandNavigateTarget) => {
    if (
      !canAccessNavSection(
        target.section,
        hasPermission,
        isModuleEnabled,
        effectiveIsPlatformAdmin,
      )
    ) {
      return;
    }
    setActiveSection(target.section);
    if (target.kind === 'party' && (target.entityId || target.partyId)) {
      setSubTab('crm', 'directory');
      setSelectedPartyId(target.entityId ?? target.partyId ?? null);
      return;
    }
    if (target.kind === 'deal' && target.entityId) {
      setSubTab('crm', 'pipeline');
      setDeepLinkEntity({ section: 'crm', entityId: target.entityId });
      return;
    }
    if (target.kind === 'order' && target.entityId) {
      setDeepLinkEntity({ section: 'sales', entityId: target.entityId });
      return;
    }
    if (target.kind === 'invoice' && target.entityId) {
      setSubTab('finance', 'invoices');
      setDeepLinkEntity({ section: 'finance', entityId: target.entityId });
      return;
    }
    if (target.kind === 'catalog' && target.entityId) {
      setSubTab('inventory', 'catalog');
      setDeepLinkEntity({ section: 'inventory', entityId: target.entityId });
      return;
    }
    if (target.kind === 'employee' && target.entityId) {
      setSubTab('hr', 'employees');
      setDeepLinkEntity({ section: 'hr', entityId: target.entityId });
      return;
    }
    if (target.kind === 'task' && target.entityId) {
      setSubTab('tasks', 'list');
      setDeepLinkEntity({ section: 'tasks', entityId: target.entityId });
      return;
    }
    if (target.kind === 'contract' && target.entityId) {
      setDeepLinkEntity({ section: 'contracts', entityId: target.entityId });
      return;
    }
    if (target.section === 'crm' && target.partyId) {
      setSubTab('crm', 'directory');
      setSelectedPartyId(target.partyId);
    }
  };

  const openHybridOrder = () => {
    if (isModuleEnabled('sales') && hasPermission('sales:write')) {
      setActiveSection('sales');
      setNewOrderModalOpen(true);
    }
  };

  const handleQuickCreate = (target: QuickCreateTarget) => {
    switch (target) {
      case 'task':
        setActiveSection('tasks');
        setNewTaskModalOpen(true);
        break;
      case 'party':
        if (!isModuleEnabled('crm') || !hasPermission('crm:write')) return;
        setActiveSection('crm');
        setSubTab('crm', 'directory');
        setNewPartyModalOpen(true);
        break;
      case 'deal':
        if (!isModuleEnabled('crm') || !hasPermission('crm:write')) return;
        setActiveSection('crm');
        setSubTab('crm', 'pipeline');
        setNewDealModalOpen(true);
        break;
      case 'project':
        if (!isModuleEnabled('projects') || !hasPermission('projects:write')) return;
        setActiveSection('projects');
        setNewProjectModalOpen(true);
        break;
      case 'contract':
        if (!hasPermission('contracts:write')) return;
        setActiveSection('contracts');
        setNewContractModalOpen(true);
        break;
      case 'quote':
        if (!isModuleEnabled('finance') || !hasPermission('sales:write')) return;
        setActiveSection('finance');
        setSubTab('finance', 'quotes');
        setNewQuoteModalOpen(true);
        break;
      case 'order':
        openHybridOrder();
        break;
      case 'file':
        if (!hasPermission('files:write')) return;
        setActiveSection('files');
        setUploadFileModalOpen(true);
        break;
    }
  };

  const handleCommandQuickAction = (action: CommandQuickAction) => {
    switch (action) {
      case 'new_party':
        handleQuickCreate('party');
        break;
      case 'new_deal':
        handleQuickCreate('deal');
        break;
      case 'new_order':
        handleQuickCreate('order');
        break;
      case 'new_quote':
        handleQuickCreate('quote');
        break;
      case 'new_project':
        handleQuickCreate('project');
        break;
      case 'new_task':
        handleQuickCreate('task');
        break;
      case 'open_desktop_settings':
        handleSelectSubTab('settings', 'desktop');
        break;
    }
  };

  return (
    <div className="min-h-screen flex bg-[#f5f5f7] dark:bg-[#111113] text-[#1d1d1f] dark:text-[#f5f5f7]">
      <Sidebar
        activeSection={activeSection}
        onSelect={(next) => handleNavigate(next)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapse}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        agentOpen={agentSidebarOpen}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeSection={activeSection}
          activeSubTab={activeSubTab}
          onNavigate={(next) => handleNavigate(next)}
          onOpenCommand={() => setCommandOpen(true)}
          onQuickCreate={handleQuickCreate}
          agentOpen={agentSidebarOpen}
          onToggleAgent={toggleAgentSidebar}
        />

        <div className="flex-1 min-h-0 flex relative">
        {activeSection !== 'ai' && (
        <main className="flex-1 min-w-0 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 pt-5 pb-[88px] sm:pt-6 lg:py-8">
          {!publicPlatformConfig?.isDesktop &&
            !user?.isPlatformAdmin &&
            user?.subscription?.status === 'trial' &&
            typeof user.subscription.trialDaysRemaining === 'number' && (
              <div className="mb-6 bg-white border border-[#d2d2d7]/70 rounded-[14px] px-4 py-3 text-[13px] flex flex-col sm:flex-row sm:items-center justify-between gap-3 dark:bg-[#1c1c1e] dark:border-[#38383a]/70">
                <div className="flex items-center gap-2.5 text-[#1d1d1f] dark:text-[#f5f5f7]">
                  <Clock className="w-4 h-4 text-[#0071e3] shrink-0 dark:text-[#2997ff]" />
                  <span>
                    {isFa ? (
                      <>
                        دوره آزمایشی رایگان نسخه ابری فعال است —{' '}
                        <strong className="font-semibold tabular-nums">
                          {user.subscription.trialDaysRemaining.toLocaleString('fa-IR')} روز
                        </strong>{' '}
                        باقی‌مانده.
                      </>
                    ) : (
                      <>
                        Free cloud trial active —{' '}
                        <strong className="font-semibold tabular-nums">
                          {user.subscription.trialDaysRemaining}{' '}
                          {user.subscription.trialDaysRemaining === 1 ? 'day' : 'days'}
                        </strong>{' '}
                        remaining.
                      </>
                    )}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {hasPermission('settings:manage') && (
                    <button
                      type="button"
                      onClick={() => handleSelectSubTab('settings', 'billing')}
                      className="h-8 px-3.5 rounded-lg bg-[#0071e3] hover:bg-[#0077ed] text-white text-[12px] font-medium transition-colors"
                    >
                      {isFa ? 'ارتقا به ابری' : 'Upgrade to Cloud'}
                    </button>
                  )}
                  {hasPermission('settings:manage') && (
                    <button
                      type="button"
                      onClick={() => handleSelectSubTab('settings', 'desktop')}
                      className="h-8 px-3 rounded-lg bg-[#f5f5f7] hover:bg-[#e8e8ed] border border-[#d2d2d7] text-[#1d1d1f] text-[12px] font-medium transition-colors dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:border-[#38383a] dark:text-[#f5f5f7]"
                    >
                      {isFa ? 'نسخه رایگان دسکتاپ' : 'Free Desktop'}
                    </button>
                  )}
                </div>
              </div>
            )}
          {resolvedBillingBanner && (
            <div
              className={`mb-6 rounded-[14px] px-4 py-3 text-[13px] flex items-center justify-between gap-4 border ${
                resolvedBillingBanner.status === 'paid'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300'
                  : 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-300'
              }`}
            >
              <div className="flex items-center gap-2">
                {resolvedBillingBanner.status === 'paid' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{resolvedBillingBanner.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setBillingBanner(null)}
                className="p-1 rounded-full hover:bg-black/5 shrink-0 dark:hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          {pendingCloudMigration?.hasPending && authToken && (
            <div className="mb-6 bg-emerald-50 border border-emerald-200 text-emerald-950 rounded-[16px] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300">
              <div className="flex items-start gap-3">
                <CloudDownload className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5 dark:text-emerald-400" />
                <div className="text-[13px] leading-relaxed">
                  <div className="font-semibold">
                    {isFa
                      ? 'بسته اطلاعات ابری شما آماده انتقال به دیتابیس محلی است'
                      : 'Your Cloud workspace backup is ready to import locally'}
                  </div>
                  <div className="text-emerald-800 text-[12.5px] dark:text-emerald-300">
                    {cloudMigrationMsg ||
                      (isFa
                        ? `فضای کاری «${pendingCloudMigration.workspaceNameFa || pendingCloudMigration.workspaceNameEn || ''}» (${(pendingCloudMigration.totalRecords ?? 0).toLocaleString('fa-IR')} رکورد). برای جایگزینی در دیتابیس محلی دکمه زیر را بزنید.`
                        : `Workspace "${pendingCloudMigration.workspaceNameEn || pendingCloudMigration.workspaceNameFa || ''}" (${pendingCloudMigration.totalRecords ?? 0} records). Click below to load it into your local database.`)}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={applyingCloudMigration}
                  onClick={async () => {
                    setApplyingCloudMigration(true);
                    try {
                      const res = await apiApplyPendingCloudMigration(authToken);
                      setCloudMigrationMsg(
                        isFa
                          ? `${res.importedRecords.toLocaleString('fa-IR')} رکورد منتقل شد. در حال بارگذاری مجدد...`
                          : `Imported ${res.importedRecords} records. Reloading...`,
                      );
                      window.setTimeout(() => window.location.reload(), 800);
                    } catch (err) {
                      setCloudMigrationMsg(
                        err instanceof Error
                          ? translateError(locale, err.message)
                          : isFa
                            ? 'انتقال با خطا مواجه شد.'
                            : 'Migration failed.',
                      );
                      setApplyingCloudMigration(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-[12.5px] font-medium bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {applyingCloudMigration ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isFa ? 'وارد کردن دیتای کلود' : 'Import Cloud Data'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={applyingCloudMigration}
                  onClick={async () => {
                    try {
                      await apiDiscardPendingCloudMigration(authToken);
                    } catch {
                      // ignore
                    }
                    setPendingCloudMigration(null);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-full text-[12.5px] font-medium text-emerald-900 bg-white border border-emerald-300 hover:bg-emerald-100/50 dark:text-emerald-300 dark:bg-[#1c1c1e] dark:border-emerald-500/30 dark:hover:bg-emerald-500/25"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isFa ? 'انصراف' : 'Discard'}</span>
                </button>
              </div>
            </div>
          )}
          {actionError && (
            <div className="mb-6 bg-rose-50 border border-rose-200 text-rose-800 rounded-[14px] px-4 py-3 text-[13px] flex items-center justify-between gap-4 dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-300">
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
          <SectionSubTabBar
            section={activeSection}
            activeSubTab={activeSubTab}
            onSelectSubTab={(next) => handleSelectSubTab(activeSection, next)}
          />

          <Suspense fallback={<ScreenLoadingFallback />}>
            {activeSection === 'overview' && (
              <OverviewView
                onNavigate={(next) => handleNavigate(next)}
                onNavigateSubTab={(section, subTab) =>
                  handleSelectSubTab(section, subTab)
                }
                onOpenNewOrder={openHybridOrder}
                onAskAgent={(prompt) => handleAskAgent(prompt)}
              />
            )}
            {activeSection === 'tasks' && (
              <TasksView
                activeTab={subTabs.tasks}
                onTabChange={(next) => setSubTab('tasks', next)}
                onNavigate={(next) => handleNavigate(next)}
                onNavigateSubTab={(section, subTab) =>
                  handleSelectSubTab(section, subTab)
                }
                onOpenParty={(partyId) => {
                  setSelectedPartyId(partyId);
                  handleSelectSubTab('crm', 'directory');
                }}
                newTaskModalOpen={newTaskModalOpen}
                onCloseNewTaskModal={() => setNewTaskModalOpen(false)}
                initialEntityId={
                  deepLinkEntity?.section === 'tasks'
                    ? deepLinkEntity.entityId
                    : null
                }
                onClearInitialEntity={() => setDeepLinkEntity(null)}
              />
            )}
            {activeSection === 'crm' &&
              canAccessNavSection('crm', hasPermission, isModuleEnabled, user?.isPlatformAdmin) && (
              <CrmView
                activeTab={subTabs.crm}
                onTabChange={(next) => setSubTab('crm', next)}
                onNavigate={(next) => handleNavigate(next)}
                onNavigateSubTab={(section, subTab) =>
                  handleSelectSubTab(section, subTab)
                }
                selectedPartyId={selectedPartyId}
                onSelectParty={setSelectedPartyId}
                newPartyModalOpen={newPartyModalOpen}
                onOpenNewPartyModal={() => setNewPartyModalOpen(true)}
                onCloseNewPartyModal={() => setNewPartyModalOpen(false)}
                newDealModalOpen={newDealModalOpen}
                onCloseNewDealModal={() => setNewDealModalOpen(false)}
                initialDealId={
                  deepLinkEntity?.section === 'crm'
                    ? deepLinkEntity.entityId
                    : null
                }
                onClearInitialDeal={() => setDeepLinkEntity(null)}
                onQuickCreateForParty={(kind, pid) => {
                  setPrefillPartyId(pid);
                  if (kind === 'order') {
                    handleNavigate('sales');
                    setNewOrderModalOpen(true);
                  } else if (kind === 'quote') {
                    handleSelectSubTab('finance', 'quotes');
                    setNewQuoteModalOpen(true);
                  } else if (kind === 'contract') {
                    handleNavigate('contracts');
                    setNewContractModalOpen(true);
                  }
                }}
                onOpenRecord={(section, entityId, subTab) => {
                  if (subTab) {
                    handleSelectSubTab(section, subTab);
                  } else {
                    handleNavigate(section);
                  }
                  setDeepLinkEntity({ section, entityId });
                }}
              />
            )}
            {activeSection === 'sales' &&
              canAccessNavSection('sales', hasPermission, isModuleEnabled, user?.isPlatformAdmin) && (
              <SalesView
                newOrderModalOpen={newOrderModalOpen}
                onOpenNewOrderModal={() => setNewOrderModalOpen(true)}
                onCloseNewOrderModal={() => setNewOrderModalOpen(false)}
                initialEntityId={
                  deepLinkEntity?.section === 'sales'
                    ? deepLinkEntity.entityId
                    : null
                }
                onClearInitialEntity={() => setDeepLinkEntity(null)}
                initialPartyId={prefillPartyId}
                onClearInitialParty={() => setPrefillPartyId(null)}
                onOpenInvoice={(invoiceId) => {
                  handleSelectSubTab('finance', 'invoices');
                  setDeepLinkEntity({ section: 'finance', entityId: invoiceId });
                }}
                onOpenProject={(projectId) => {
                  handleNavigate('projects');
                  setDeepLinkEntity({ section: 'projects', entityId: projectId });
                }}
                onOpenParty={(partyId) => {
                  setSelectedPartyId(partyId);
                  handleSelectSubTab('crm', 'directory');
                }}
              />
            )}
            {activeSection === 'inventory' &&
              canAccessNavSection('inventory', hasPermission, isModuleEnabled, user?.isPlatformAdmin) && (
              <InventoryView
                activeTab={subTabs.inventory}
                onTabChange={(next) => setSubTab('inventory', next)}
                initialEntityId={
                  deepLinkEntity?.section === 'inventory'
                    ? deepLinkEntity.entityId
                    : null
                }
                onClearInitialEntity={() => setDeepLinkEntity(null)}
              />
            )}
            {activeSection === 'projects' &&
              canAccessNavSection('projects', hasPermission, isModuleEnabled, user?.isPlatformAdmin) && (
              <ProjectsView
                activeTab={subTabs.projects}
                onTabChange={(next) => setSubTab('projects', next)}
                newProjectModalOpen={newProjectModalOpen}
                onCloseNewProjectModal={() => setNewProjectModalOpen(false)}
              />
            )}
            {activeSection === 'finance' &&
              canAccessNavSection('finance', hasPermission, isModuleEnabled, user?.isPlatformAdmin) && (
              <FinanceView
                activeTab={subTabs.finance}
                onTabChange={(next) => setSubTab('finance', next)}
                newQuoteModalOpen={newQuoteModalOpen}
                onCloseNewQuoteModal={() => setNewQuoteModalOpen(false)}
                initialEntityId={
                  deepLinkEntity?.section === 'finance'
                    ? deepLinkEntity.entityId
                    : null
                }
                onClearInitialEntity={() => setDeepLinkEntity(null)}
                initialPartyId={prefillPartyId}
                onClearInitialParty={() => setPrefillPartyId(null)}
                onOpenParty={(partyId) => {
                  setSelectedPartyId(partyId);
                  handleSelectSubTab('crm', 'directory');
                }}
              />
            )}
            {activeSection === 'automation' &&
              canAccessNavSection('automation', hasPermission, isModuleEnabled, user?.isPlatformAdmin) && (
              <AutomationView
                activeTab={subTabs.automation}
                onTabChange={(next) => setSubTab('automation', next)}
              />
            )}
            {activeSection === 'hr' &&
              canAccessNavSection('hr', hasPermission, isModuleEnabled, user?.isPlatformAdmin) && (
              <HrView
                activeTab={subTabs.hr}
                onTabChange={(next) => setSubTab('hr', next)}
                initialEntityId={
                  deepLinkEntity?.section === 'hr'
                    ? deepLinkEntity.entityId
                    : null
                }
                onClearInitialEntity={() => setDeepLinkEntity(null)}
              />
            )}
            {activeSection === 'marketing' &&
              canAccessNavSection('marketing', hasPermission, isModuleEnabled, user?.isPlatformAdmin) && (
              <MarketingView
                activeTab={subTabs.marketing}
                onTabChange={(next) => setSubTab('marketing', next)}
              />
            )}
            {activeSection === 'website' &&
              canAccessNavSection('website', hasPermission, isModuleEnabled, user?.isPlatformAdmin) && (
              <WebsiteView
                activeTab={subTabs.website}
                onTabChange={(next) => setSubTab('website', next)}
                onOpenStoreSlug={navigateToStoreSlug}
                onOpenPortalToken={navigateToPortalToken}
              />
            )}
            {activeSection === 'contracts' &&
              canAccessNavSection('contracts', hasPermission, isModuleEnabled, user?.isPlatformAdmin) && (
              <ContractsView
                newContractModalOpen={newContractModalOpen}
                onCloseNewContractModal={() => setNewContractModalOpen(false)}
                initialEntityId={
                  deepLinkEntity?.section === 'contracts'
                    ? deepLinkEntity.entityId
                    : null
                }
                onClearInitialEntity={() => setDeepLinkEntity(null)}
                initialPartyId={prefillPartyId}
                onClearInitialParty={() => setPrefillPartyId(null)}
              />
            )}
            {activeSection === 'files' &&
              canAccessNavSection('files', hasPermission, isModuleEnabled, user?.isPlatformAdmin) && (
              <FilesView
                uploadModalOpen={uploadFileModalOpen}
                onOpenUploadModal={() => setUploadFileModalOpen(true)}
                onCloseUploadModal={() => setUploadFileModalOpen(false)}
              />
            )}
            {activeSection === 'modules' &&
              canAccessNavSection('modules', hasPermission, isModuleEnabled, user?.isPlatformAdmin) && (
              <ModulesView />
            )}
            {activeSection === 'settings' && (
              <SettingsView
                activeTab={subTabs.settings}
                onTabChange={(next) => setSubTab('settings', next)}
              />
            )}
            {activeSection === 'platform' &&
              canAccessNavSection('platform', hasPermission, isModuleEnabled, effectiveIsPlatformAdmin) && (
              <PlatformAdminView
                activeTab={subTabs.platform}
                onTabChange={(next) => setSubTab('platform', next)}
              />
            )}
          </Suspense>
        </main>
        )}

        <AgentSidebar
          mode={activeSection === 'ai' ? 'fullscreen' : 'sidebar'}
          open={activeSection === 'ai' || agentSidebarOpen}
          onClose={() => setAgentSidebarPersisted(false)}
          onExpandFullscreen={openAiFullscreen}
          onDockSidebar={dockAiToSidebar}
          activeSection={activeSection}
          activeSubTab={activeSubTab}
          entityContext={activeEntityContext}
          pendingTrigger={agentPromptTrigger}
          onConsumePendingTrigger={() => setAgentPromptTrigger(null)}
          onNavigate={(section, partyId) => {
            if (activeSection === 'ai' && section !== 'ai') {
              setAgentSidebarPersisted(true);
            }
            handleNavigate(section, partyId);
          }}
          onNavigateSubTab={(section, subTab) => {
            if (activeSection === 'ai' && section !== 'ai') {
              setAgentSidebarPersisted(true);
            }
            handleSelectSubTab(section, subTab);
          }}
        />
        </div>
      </div>

      <MobileBottomNav
        activeSection={activeSection}
        mobileMenuOpen={mobileNavOpen}
        onSelectSection={(next) => handleNavigate(next)}
        onToggleMobileMenu={() => setMobileNavOpen((prev) => !prev)}
      />

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        onNavigate={handleCommandNavigate}
        onQuickAction={handleCommandQuickAction}
        onAskAgent={(prompt) => handleAskAgent(prompt)}
      />
    </div>
  );
}

interface DesktopBootStatusPayload {
  port: number;
  ready: boolean;
  url: string;
  connectionMode?: 'offline' | 'online' | 'lan_client';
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
  const isFa = (() => {
    try {
      const saved = window.localStorage
        .getItem('brandyar_auth_locale')
        ?.trim()
        .toLowerCase();
      if (saved === 'fa') return true;
      if (saved === 'en') return false;
      const lang = (navigator.language || '').toLowerCase();
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      return lang.startsWith('fa') || tz === 'Asia/Tehran';
    } catch {
      return false;
    }
  })();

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
      dir={isFa ? 'rtl' : 'ltr'}
      className="min-h-screen bg-[#f5f5f7] text-[#1d1d1f] flex items-center justify-center p-6 dark:bg-[#111113] dark:text-[#f5f5f7]"
    >
      <div className="max-w-lg w-full bg-white rounded-[22px] border border-[#e5e5ea] p-8 text-center space-y-5 shadow-sm dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
        <div className="w-12 h-12 rounded-2xl bg-[#1d1d1f] text-white font-semibold text-xl flex items-center justify-center mx-auto dark:bg-[#f5f5f7] dark:text-[#1d1d1f]">
          {isFa ? 'ب' : 'B'}
        </div>
        {!failed ? (
          <>
            <div className="space-y-1.5">
              <h1 className="text-[18px] font-semibold">
                {isFa
                  ? 'در حال راه‌اندازی نسخه دسکتاپ برندیار...'
                  : 'Starting Brandyar Desktop...'}
              </h1>
              <p className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {status?.connectionMode === 'lan_client'
                  ? isFa
                    ? 'در حال اتصال به سرور شبکه داخلی (Office LAN)...'
                    : 'Connecting to your Office LAN host...'
                  : status?.connectionMode === 'online'
                    ? isFa
                      ? 'در حال اتصال به سرور ابری برندیار...'
                      : 'Connecting to Brandyar Cloud...'
                    : isFa
                      ? 'پایگاه داده محلی و سرویس داخلی در حال آماده‌سازی است.'
                      : 'Preparing your local database and application engine.'}
              </p>
            </div>
            <div className="flex items-center justify-center gap-2.5 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
              <Loader2 className="w-4 h-4 animate-spin text-[#0071e3] dark:text-[#2997ff]" />
              <span className="tabular-nums">
                {elapsedSec > 0
                  ? isFa
                    ? `${elapsedSec} ثانیه`
                    : `${elapsedSec}s`
                  : isFa
                    ? 'لطفاً چند لحظه صبر کنید'
                    : 'Please wait a moment'}
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="space-y-1.5">
              <h1 className="text-[17px] font-semibold text-rose-700 dark:text-rose-400">
                {isFa
                  ? 'سرویس محلی برندیار پاسخ نداد'
                  : 'Local Brandyar service did not respond'}
              </h1>
              <p className="text-[13px] text-[#6e6e73] leading-relaxed dark:text-[#a1a1a6]">
                {isFa
                  ? 'لطفاً برنامه را مجدداً اجرا کنید. جزئیات خطا در زیر برای بررسی نمایش داده شده است:'
                  : 'Please restart the application. Diagnostic details are shown below:'}
              </p>
            </div>
            {status?.logTail && (
              <pre
                dir="ltr"
                className="text-left text-[11px] font-mono text-[#48484a] bg-[#f5f5f7] border border-[#e5e5ea] rounded-[12px] p-3 max-h-48 overflow-auto whitespace-pre-wrap break-all dark:bg-[#2c2c2e] dark:border-[#2c2c2e]"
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
                {isFa ? 'اجرای مجدد برنامه' : 'Restart Application'}
              </button>
              {status?.url && (
                <button
                  type="button"
                  onClick={() => window.location.replace(status.url)}
                  className="h-10 px-5 rounded-full border border-[#d2d2d7] bg-white text-[#1d1d1f] text-[13px] font-medium hover:bg-[#f5f5f7] transition-colors dark:border-[#38383a] dark:bg-[#1c1c1e] dark:text-[#f5f5f7] dark:hover:bg-[#2c2c2e]"
                >
                  {isFa ? 'تلاش برای اتصال' : 'Retry Connection'}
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
