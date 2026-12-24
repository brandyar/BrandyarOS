import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Compass,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {
  apiGetAgentStatus,
  apiSendAgentChat,
  type AgentNavigationTarget,
  type AgentStatusResponse,
  type AgentToolTraceItem,
} from '../lib/api';
import { isTauriDesktop } from '../lib/desktopBridge';
import { t, tModuleName } from '../lib/i18n';
import { useWorkspace } from '../store/useWorkspaceStore';
import type { NavSection } from '../types/os';

interface AgentSidebarProps {
  open: boolean;
  onClose: () => void;
  activeSection: NavSection;
  activeSubTab?: string;
  onNavigate: (section: NavSection, partyId?: string) => void;
  onNavigateSubTab: (section: NavSection, subTab: string) => void;
}

interface StoredChatEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  toolTraces?: AgentToolTraceItem[];
  mutated?: boolean;
  navigation?: AgentNavigationTarget;
  isError?: boolean;
}

function getStorageKey(workspaceId: string): string {
  return `brandyar_agent_chat_v1_${workspaceId}`;
}

function loadStoredMessages(workspaceId: string): StoredChatEntry[] {
  try {
    const raw = window.localStorage.getItem(getStorageKey(workspaceId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(-30).filter(
      (item): item is StoredChatEntry =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        (item.role === 'user' || item.role === 'assistant') &&
        typeof item.text === 'string',
    );
  } catch {
    return [];
  }
}

function saveStoredMessages(workspaceId: string, messages: StoredChatEntry[]): void {
  try {
    window.localStorage.setItem(
      getStorageKey(workspaceId),
      JSON.stringify(messages.slice(-30)),
    );
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Safe inline Markdown renderer (bold & inline code) using React elements only — no raw HTML injection.
 */
function renderInlineTokens(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-black/[0.06] dark:bg-white/10 font-mono text-[11.5px] text-[#1d1d1f] dark:text-[#f5f5f7]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function FormattedAgentText({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 text-[13px] leading-[1.65] text-[#1d1d1f] dark:text-[#f5f5f7] break-words">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={idx} className="h-1" />;
        }
        if (trimmed.startsWith('### ') || trimmed.startsWith('## ')) {
          const headingText = trimmed.replace(/^#{2,3}\s+/, '');
          return (
            <div key={idx} className="font-semibold text-[13.5px] text-[#1d1d1f] dark:text-[#f5f5f7] pt-1">
              {renderInlineTokens(headingText)}
            </div>
          );
        }
        if (/^[-*•]\s+/.test(trimmed)) {
          return (
            <div key={idx} className="flex items-start gap-2 ps-1">
              <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[#0071e3]/70 dark:bg-[#2997ff]/80 shrink-0" />
              <span className="flex-1">
                {renderInlineTokens(trimmed.replace(/^[-*•]\s+/, ''))}
              </span>
            </div>
          );
        }
        const numberedMatch = trimmed.match(/^(\d+[.)])\s+(.*)$/);
        if (numberedMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 ps-1">
              <span className="font-semibold text-[#0071e3] dark:text-[#2997ff] tabular-nums shrink-0">
                {numberedMatch[1]}
              </span>
              <span className="flex-1">{renderInlineTokens(numberedMatch[2])}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineTokens(line)}</p>;
      })}
    </div>
  );
}

function ToolTraceList({
  traces,
  isFa,
  mutated,
}: {
  traces: AgentToolTraceItem[];
  isFa: boolean;
  mutated?: boolean;
}) {
  const [expanded, setExpanded] = useState(traces.length <= 2);
  if (!traces.length) return null;

  return (
    <div className="mb-2 rounded-[12px] bg-white dark:bg-[#1c1c1e] border border-[#d2d2d7]/70 dark:border-[#38383a]/70 overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6] hover:bg-[#f5f5f7]/60 dark:hover:bg-[#2c2c2e]/60 transition-colors"
      >
        <span className="inline-flex items-center gap-1.5 font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
          <Wrench className="w-3 h-3 text-[#0071e3] dark:text-[#2997ff]" />
          {isFa
            ? `${traces.length.toLocaleString('fa-IR')} عملیات پلتفرم انجام شد`
            : `${traces.length} platform ${traces.length === 1 ? 'action' : 'actions'} executed`}
          {mutated && (
            <span className="text-[10.5px] font-medium text-emerald-700 dark:text-emerald-400 ms-1">
              · {isFa ? 'داده بروز شد' : 'Data updated'}
            </span>
          )}
        </span>
        {expanded ? (
          <ChevronUp className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5 shrink-0" />
        )}
      </button>
      {expanded && (
        <div className="border-t border-[#f5f5f7] dark:border-[#2c2c2e] px-3 py-1.5 space-y-1">
          {traces.map((tr) => (
            <div
              key={tr.id}
              className="flex items-center justify-between gap-2 text-[11.5px]"
            >
              <span className="inline-flex items-center gap-1.5 min-w-0 text-[#424245] dark:text-[#d1d1d6]">
                {tr.status === 'ok' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                )}
                <span className="truncate">{isFa ? tr.labelFa : tr.labelEn}</span>
              </span>
              {tr.summary && (
                <span className="text-[11px] font-mono text-[#6e6e73] dark:text-[#a1a1a6] truncate max-w-[110px]">
                  {tr.summary}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function AgentSidebar({
  open,
  onClose,
  activeSection,
  activeSubTab,
  onNavigate,
  onNavigateSubTab,
}: AgentSidebarProps) {
  const {
    authToken,
    state,
    publicPlatformConfig,
    hasPermission,
    isModuleEnabled,
    refreshWorkspaceSession,
  } = useWorkspace();
  const { locale, id: workspaceId } = state.config;
  const isFa = locale === 'fa';

  const [messages, setMessages] = useState<StoredChatEntry[]>(() =>
    loadStoredMessages(workspaceId),
  );
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<AgentStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const isDesktopLocalEdition =
    publicPlatformConfig?.isDesktop === true ||
    publicPlatformConfig?.edition === 'desktop' ||
    status?.edition === 'desktop';

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Switch conversation storage when workspace changes
  useEffect(() => {
    setMessages(loadStoredMessages(workspaceId));
  }, [workspaceId]);

  useEffect(() => {
    saveStoredMessages(workspaceId, messages);
  }, [workspaceId, messages]);

  // Fetch server agent capabilities when opened (skip unnecessary fetch in Desktop offline/LAN)
  useEffect(() => {
    if (!open || !authToken || isDesktopLocalEdition) return;
    let active = true;
    setStatusLoading(true);
    apiGetAgentStatus(authToken)
      .then((res) => {
        if (active) setStatus(res);
      })
      .catch(() => {
        // Keep silent; errors surface on send if server is unreachable
      })
      .finally(() => {
        if (active) setStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, authToken, workspaceId, isDesktopLocalEdition]);

  // Auto-scroll to latest message
  useEffect(() => {
    if (!open || isDesktopLocalEdition) return;
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [open, messages, sending, isDesktopLocalEdition]);

  // Focus input when opened
  useEffect(() => {
    if (open && !isDesktopLocalEdition) {
      window.setTimeout(() => textareaRef.current?.focus(), 120);
    }
  }, [open, isDesktopLocalEdition]);

  // Escape closes on mobile drawer
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && window.innerWidth < 1024) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const currentSectionLabel = useMemo(() => {
    if (activeSection === 'overview') return t(locale, 'overview');
    if (activeSection === 'contracts') return t(locale, 'contractsNav');
    if (activeSection === 'files') return t(locale, 'filesNav');
    if (activeSection === 'modules') return t(locale, 'modules');
    if (activeSection === 'settings') return t(locale, 'settings');
    if (activeSection === 'platform') return t(locale, 'platformAdmin');
    const mod = state.modules.find((m) => m.id === activeSection);
    return mod ? tModuleName(locale, mod.id) : activeSection;
  }, [activeSection, locale, state.modules]);

  const starterPrompts = useMemo(() => {
    const prompts: Array<{ label: string; prompt: string }> = [];

    prompts.push({
      label: isFa ? 'گزارش فوری وضعیت امروز' : "Today's executive brief",
      prompt: isFa
        ? 'یک گزارش سریع از وضعیت امروز کسب‌وکار، فاکتورهای در انتظار پرداخت، فرصت‌های باز فروش و اولویت‌های مهم بده.'
        : "Give me a concise executive brief of today's workspace status, open receivables, active deals, and top priorities.",
    });

    if (isModuleEnabled('finance') && hasPermission('finance:read')) {
      prompts.push({
        label: isFa ? 'بررسی فاکتورهای معوق و چک‌ها' : 'Unpaid invoices & checks',
        prompt: isFa
          ? 'لیست فاکتورهای پرداخت‌نشده و وضعیت چک‌ها و موجودی حساب‌های خزانه‌داری رو بررسی و خلاصه کن.'
          : 'Review unpaid or partial invoices along with treasury account balances and upcoming checks.',
      });
    }

    if (isModuleEnabled('inventory') && hasPermission('inventory:read')) {
      prompts.push({
        label: isFa ? 'کالاهای کم‌موجودی انبار' : 'Low-stock inventory alert',
        prompt: isFa
          ? 'کدام کالاهای انبار به نقطه سفارش مجدد رسیده‌اند یا موجودی کمی دارند؟'
          : 'Which inventory items are at or below their reorder point right now?',
      });
    }

    if (isModuleEnabled('crm') && hasPermission('crm:write')) {
      prompts.push({
        label: isFa ? 'ثبت سرنخ جدید در CRM' : 'Create a new CRM lead',
        prompt: isFa
          ? 'می‌خوام یک سرنخ جدید ثبت کنم: نام شرکت «آفاق دیجیتال»، مخاطب «سارا کریمی»، شهر تهران. لطفاً در CRM ثبتش کن.'
          : 'Create a new CRM lead for "Horizon Digital", contact "Sarah Miller" in London, source inbound.',
      });
    } else if (isModuleEnabled('projects') && hasPermission('projects:read')) {
      prompts.push({
        label: isFa ? 'وظایف باز پروژه‌ها' : 'Open project tasks',
        prompt: isFa
          ? 'لیست پروژه‌های فعال و وظایف انجام‌نشده با اولویت بالا را گزارش بده.'
          : 'Summarize active projects and open high-priority tasks.',
      });
    }

    return prompts.slice(0, 4);
  }, [isFa, isModuleEnabled, hasPermission]);

  const applyNavigation = (nav: AgentNavigationTarget) => {
    const section = nav.section as NavSection;
    if (nav.partyId && section === 'crm') {
      onNavigate('crm', nav.partyId);
    } else if (nav.subTab) {
      onNavigateSubTab(section, nav.subTab);
    } else {
      onNavigate(section);
    }
  };

  const handleSend = async (overrideText?: string) => {
    const trimmed = (overrideText ?? input).trim();
    if (!trimmed || sending || !authToken) return;

    const userMsg: StoredChatEntry = {
      id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      role: 'user',
      text: trimmed,
      createdAt: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!overrideText) setInput('');
    setSending(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const apiPayload = nextHistory
        .filter((m) => !m.isError)
        .slice(-20)
        .map((m) => ({ role: m.role, text: m.text }));

      const res = await apiSendAgentChat(
        authToken,
        {
          messages: apiPayload,
          activeSection,
          activeSubTab,
        },
        controller.signal,
      );

      const assistantMsg: StoredChatEntry = {
        id: `ast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        role: 'assistant',
        text: res.reply,
        createdAt: new Date().toISOString(),
        toolTraces: res.toolTraces,
        mutated: res.mutated,
        navigation: res.navigation,
      };

      setMessages((prev) => [...prev, assistantMsg]);

      if (res.mutated) {
        void refreshWorkspaceSession();
      }
      if (res.navigation) {
        applyNavigation(res.navigation);
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      const errMsg =
        err instanceof Error
          ? err.message
          : isFa
            ? 'در ارتباط با دستیار هوشمند خطایی رخ داد.'
            : 'Unable to reach the assistant right now.';

      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          text: errMsg,
          createdAt: new Date().toISOString(),
          isError: true,
        },
      ]);
    } finally {
      setSending(false);
      abortRef.current = null;
    }
  };

  const handleClearChat = () => {
    abortRef.current?.abort();
    setSending(false);
    setMessages([]);
  };

  if (!open) return null;

  const isDesktopOfflineProGate =
    isDesktopLocalEdition ||
    (status !== null && !status.configured && isTauriDesktop());

  const handleOpenCloudConnect = () => {
    onNavigateSubTab('settings', 'general');
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      onClose();
    }
  };

  const handleOpenBillingPlans = () => {
    onNavigateSubTab('settings', 'billing');
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      onClose();
    }
  };

  const proHighlights = isFa
    ? [
        'تحلیل لحظه‌ای فروش، فاکتورهای معوق، چک‌ها و موجودی انبار',
        'ثبت مستقیم سرنخ، فرصت فروش، پیش‌فاکتور، سفارش و تسک با زبان طبیعی',
        'همگام‌سازی ابری تیمی، دسترسی از وب و موبایل و بکاپ خودکار',
        'کنترل دسترسی کامل (RBAC) بدون افشای داده‌ها خارج از فضای کاری شما',
      ]
    : [
        'Live analytics across revenue, overdue invoices, checks & inventory',
        'Create leads, deals, quotes, orders & tasks with natural language',
        'Real-time cloud team sync across desktop, web & mobile devices',
        'Strict role-based permissions (RBAC) & full audit trail per workspace',
      ];

  const panelBody = (
    <>
      {/* Header */}
      <div className="h-[56px] px-4 border-b border-[#d2d2d7]/70 dark:border-[#38383a]/80 flex items-center justify-between gap-2 shrink-0 bg-white/90 dark:bg-[#1c1c1e]/90 backdrop-blur-xl">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-full bg-[#0071e3]/10 dark:bg-[#2997ff]/15 text-[#0071e3] dark:text-[#2997ff] flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] truncate leading-tight">
              {isFa ? 'دستیار هوشمند برندیار' : 'Brandyar Copilot'}
            </h2>
            <p className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6] truncate">
              {statusLoading
                ? isFa
                  ? 'در حال اتصال به ابزارها...'
                  : 'Connecting tools...'
                : isDesktopOfflineProGate
                  ? isFa
                    ? 'ویژگی انحصاری نسخه ابری / پرو'
                    : 'Included with Cloud Pro'
                  : status
                    ? isFa
                      ? `متصل به ${status.enabledTools.length.toLocaleString('fa-IR')} ابزار پلتفرم`
                      : `Connected to ${status.enabledTools.length} platform tools`
                    : isFa
                      ? 'متصل به فضای کاری'
                      : 'Workspace agent'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!isDesktopOfflineProGate && messages.length > 0 && (
            <button
              type="button"
              onClick={handleClearChat}
              title={isFa ? 'شروع مکالمه جدید' : 'New conversation'}
              className="h-8 w-8 rounded-full flex items-center justify-center text-[#6e6e73] dark:text-[#a1a1a6] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e] transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={t(locale, 'close')}
            className="h-8 w-8 rounded-full flex items-center justify-center text-[#6e6e73] dark:text-[#a1a1a6] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Desktop Offline: Cloud Pro Upgrade Experience */}
      {isDesktopOfflineProGate ? (
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-6 flex flex-col justify-between gap-6">
          <div className="space-y-5">
            <div className="p-5 rounded-[20px] bg-gradient-to-b from-[#f5f5f7] to-white dark:from-[#2c2c2e] dark:to-[#1c1c1e] border border-[#d2d2d7]/70 dark:border-[#38383a]/70 space-y-3.5">
              <div className="w-11 h-11 rounded-2xl bg-[#1d1d1f] dark:bg-[#0071e3] text-white flex items-center justify-center shadow-xs">
                <Cloud className="w-5 h-5" />
              </div>

              <div className="space-y-1.5">
                <div className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] tracking-tight leading-snug">
                  {isFa
                    ? 'دستیار هوشمند متصل به کسب‌وکار با نسخه ابری پرو'
                    : 'Unlock Agentic AI Copilot with Brandyar Cloud Pro'}
                </div>
                <p className="text-[12.5px] text-[#6e6e73] dark:text-[#a1a1a6] leading-relaxed">
                  {isFa
                    ? 'شما هم‌اکنون از نسخه دسکتاپ آفلاین رایگان استفاده می‌کنید. دستیار هوشمند برندیار روی سرورهای ابری امن اجرا می‌شود و به صورت زنده به تمام بخش‌های فروش، مالی، انبار و پروژه متصل است.'
                    : 'You are currently running Free Desktop Offline mode. Brandyar Copilot runs securely on Brandyar Cloud with live tool access across your CRM, Finance, Inventory, and Projects.'}
                </p>
              </div>

              <ul className="space-y-2.5 pt-1">
                {proHighlights.map((item, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 text-[12px] text-[#1d1d1f] dark:text-[#f5f5f7] leading-relaxed"
                  >
                    <CheckCircle2 className="w-4 h-4 text-[#0071e3] dark:text-[#2997ff] shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleOpenCloudConnect}
                className="w-full h-11 px-4 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <span>
                  {isFa
                    ? 'اتصال به نسخه ابری پرو (۳۰ روز رایگان)'
                    : 'Switch to Cloud Pro (30-Day Free Trial)'}
                </span>
                {isFa ? (
                  <ArrowLeft className="w-4 h-4 shrink-0" />
                ) : (
                  <ArrowRight className="w-4 h-4 shrink-0" />
                )}
              </button>

              <button
                type="button"
                onClick={handleOpenBillingPlans}
                className="w-full h-10 px-4 rounded-full bg-[#f5f5f7] dark:bg-[#2c2c2e] hover:bg-[#e8e8ed] dark:hover:bg-[#3a3a3c] text-[#1d1d1f] dark:text-[#f5f5f7] text-[12.5px] font-medium transition-colors"
              >
                {isFa ? 'مشاهده پلن‌ها' : 'Compare Plans'}
              </button>
            </div>
          </div>

          <div className="p-3.5 rounded-[14px] bg-[#f5f5f7]/80 dark:bg-[#2c2c2e]/80 border border-[#e5e5ea] dark:border-[#38383a] flex items-start gap-2.5 text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6] leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <span>
              {isFa
                ? 'تمامی امکانات نسخه دسکتاپ آفلاین (مشتریان، فروش، فاکتور، انبار و پروژه‌ها) همچنان رایگان و کاملاً روی سیستم خودتان در دسترس است و هنگام مهاجرت به ابر با یک کلیک منتقل می‌شود.'
                : 'All Desktop Offline modules remain 100% free on your machine, and your local workspace migrates seamlessly to Cloud Pro whenever you are ready.'}
            </span>
          </div>
        </div>
      ) : (
        <>
          {/* Unconfigured server notice (Self-Hosted / Cloud admin only, never shown on Desktop) */}
          {status && !status.configured && (
            <div className="mx-4 mt-3 p-3 rounded-[14px] bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-[12px] text-amber-900 dark:text-amber-300 leading-relaxed">
              {isFa
                ? 'کلید سرویس هوش مصنوعی روی سرور تنظیم نشده است. برای فعال‌سازی دستیار هوشمند، متغیر GEMINI_API_KEY را در تنظیمات سرور قرار دهید.'
                : 'AI assistant is not configured on this server. Set GEMINI_API_KEY in the server environment to activate Brandyar Copilot.'}
            </div>
          )}

          {/* Messages / Empty State */}
          <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-4">
            {messages.length === 0 ? (
              <div className="space-y-5 pt-2">
                <div className="space-y-1.5">
                  <div className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] tracking-tight">
                    {isFa
                      ? 'چطور می‌توانم کمکتان کنم؟'
                      : 'How can I help with your workspace?'}
                  </div>
                  <p className="text-[12.5px] text-[#6e6e73] dark:text-[#a1a1a6] leading-relaxed">
                    {isFa
                      ? 'می‌توانم گزارش‌های زنده بگیرم، مشتریان و فرصت‌های فروش، پیش‌فاکتور، سفارش یا وظایف پروژه را مطابق دسترسی شما ثبت کنم و مستقیم شما را به بخش مورد نظر ببرم.'
                      : 'I can query live workspace metrics, search records, create leads, deals, tasks, quotes, draft orders or expenses within your role permissions, and jump to any screen.'}
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="text-[11px] font-medium text-[#6e6e73] dark:text-[#a1a1a6] uppercase tracking-wider">
                    {isFa ? 'پیشنهادهای سریع' : 'Quick actions'}
                  </div>
                  <div className="space-y-2">
                    {starterPrompts.map((item, idx) => (
                      <button
                        key={idx}
                        type="button"
                        disabled={sending || (status !== null && !status.configured)}
                        onClick={() => void handleSend(item.prompt)}
                        className="w-full text-start p-3 rounded-[14px] bg-[#f5f5f7]/80 dark:bg-[#2c2c2e]/80 hover:bg-[#f5f5f7] dark:hover:bg-[#3a3a3c] border border-[#d2d2d7]/60 dark:border-[#38383a]/70 hover:border-[#0071e3]/40 transition-all disabled:opacity-50"
                      >
                        <div className="text-[12.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {item.label}
                        </div>
                        <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6] mt-0.5 line-clamp-2">
                          {item.prompt}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <div className="max-w-[88%] rounded-[18px] rounded-ee-[6px] bg-[#1d1d1f] dark:bg-[#0071e3] text-white px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap break-words">
                      {msg.text}
                    </div>
                  ) : (
                    <div className="w-full max-w-[96%]">
                      {msg.toolTraces && msg.toolTraces.length > 0 && (
                        <ToolTraceList
                          traces={msg.toolTraces}
                          isFa={isFa}
                          mutated={msg.mutated}
                        />
                      )}
                      <div
                        className={`rounded-[18px] rounded-es-[6px] px-3.5 py-3 ${
                          msg.isError
                            ? 'bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300 text-[12.5px]'
                            : 'bg-[#f5f5f7] dark:bg-[#2c2c2e] border border-[#d2d2d7]/40 dark:border-[#38383a]/60'
                        }`}
                      >
                        {msg.isError ? (
                          <div className="flex items-start gap-2">
                            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                            <span>{msg.text}</span>
                          </div>
                        ) : (
                          <FormattedAgentText text={msg.text} />
                        )}
                        {msg.navigation && (
                          <button
                            type="button"
                            onClick={() => applyNavigation(msg.navigation!)}
                            className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white dark:bg-[#1c1c1e] border border-[#d2d2d7] dark:border-[#38383a] hover:border-[#0071e3] text-[11.5px] font-medium text-[#0071e3] dark:text-[#2997ff] transition-colors"
                          >
                            <Compass className="w-3.5 h-3.5" />
                            <span>
                              {isFa
                                ? `باز کردن ${msg.navigation.section}`
                                : `Open ${msg.navigation.section}`}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}

            {sending && (
              <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-[16px] bg-[#f5f5f7] dark:bg-[#2c2c2e] border border-[#d2d2d7]/40 dark:border-[#38383a]/60 w-fit text-[12.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0071e3] dark:text-[#2997ff]" />
                <span>
                  {isFa
                    ? 'در حال بررسی و اجرای ابزارهای پلتفرم...'
                    : 'Thinking and querying workspace...'}
                </span>
              </div>
            )}
            <div ref={listEndRef} />
          </div>

          {/* Composer Footer */}
          <div className="p-3 border-t border-[#d2d2d7]/70 dark:border-[#38383a]/80 bg-white dark:bg-[#1c1c1e] shrink-0 space-y-2">
            <div className="flex items-center justify-between text-[11px] text-[#86868b] dark:text-[#8e8e93] px-1">
              <span className="truncate">
                {isFa
                  ? `صفحه فعلی: ${currentSectionLabel}`
                  : `Context: ${currentSectionLabel}`}
              </span>
              <span className="font-mono shrink-0">⌘J</span>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
              className="flex items-end gap-2 bg-[#f5f5f7] dark:bg-[#2c2c2e] border border-[#d2d2d7]/80 dark:border-[#38383a] focus-within:border-[#0071e3] rounded-[16px] p-2 transition-colors"
            >
              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                disabled={sending || (status !== null && !status.configured)}
                placeholder={
                  isFa
                    ? 'سوال یا دستور خود را بنویسید...'
                    : 'Ask or run an action...'
                }
                className="flex-1 bg-transparent resize-none max-h-28 text-[13px] text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] dark:placeholder:text-[#8e8e93] focus:outline-none px-1.5 py-1 leading-relaxed disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={
                  sending ||
                  !input.trim() ||
                  (status !== null && !status.configured)
                }
                aria-label={isFa ? 'ارسال' : 'Send'}
                className="h-8 w-8 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white flex items-center justify-center shrink-0 disabled:opacity-40 transition-colors"
              >
                {sending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ArrowUp className="w-4 h-4" />
                )}
              </button>
            </form>
          </div>
        </>
      )}
    </>
  );

  return (
    <>
      <aside className="hidden lg:flex flex-col w-[360px] xl:w-[380px] shrink-0 h-screen sticky top-0 z-30 bg-white dark:bg-[#1c1c1e] border-s border-[#d2d2d7]/70 dark:border-[#38383a]/80">
        {panelBody}
      </aside>

      <div className="fixed inset-0 z-50 lg:hidden flex justify-end">
        <button
          type="button"
          aria-label={t(locale, 'close')}
          onClick={onClose}
          className="flex-1 bg-black/45 backdrop-blur-[2px]"
        />
        <div className="w-[92vw] max-w-[380px] h-full bg-white dark:bg-[#1c1c1e] border-s border-[#d2d2d7]/70 dark:border-[#38383a]/80 flex flex-col shadow-2xl">
          {panelBody}
        </div>
      </div>
    </>
  );
}