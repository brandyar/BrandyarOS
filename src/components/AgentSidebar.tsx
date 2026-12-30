import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  Compass,
  FileText,
  History,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  MessageSquare,
  Mic,
  Minimize2,
  Paperclip,
  Plus,
  ShieldCheck,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  apiApproveAgentAction,
  apiCreateAgentMemory,
  apiDeleteAgentMemory,
  apiDeleteAgentThread,
  apiGetAgentStatus,
  apiGetAgentThread,
  apiListAgentMemory,
  apiListAgentThreads,
  apiRejectAgentAction,
  apiSetAgentMessageFeedback,
  apiStreamAgentChat,
  apiToggleAgentMemory,
  type AgentAttachmentPayload,
  type AgentEntityContextPayload,
  type AgentNavigationTarget,
  type AgentPendingActionItem,
  type AgentStatusResponse,
  type AgentThreadSummary,
  type AgentToolTraceItem,
  type WorkspaceAiMemoryCategory,
  type WorkspaceAiMemoryItem,
} from '../lib/api';
import { isTauriDesktop } from '../lib/desktopBridge';
import { formatNumber } from '../lib/format';
import { t, tModuleName, UI_STRINGS, type UiKey } from '../lib/i18n';
import { useWorkspace } from '../store/useWorkspaceStore';
import type { NavSection, Locale } from '../types/os';

function resolveAiToolLabel(
  locale: Locale,
  toolName: string,
  fallbackFa: string,
  fallbackEn: string,
): string {
  const key = `aiTool_${toolName}`;
  if (Object.prototype.hasOwnProperty.call(UI_STRINGS.en, key)) {
    return t(locale, key as UiKey);
  }
  return locale === 'fa' ? fallbackFa : fallbackEn;
}

function resolveSectionLabel(
  locale: Locale,
  section: string,
  modules: Array<{ id: string }>,
): string {
  if (section === 'ai') return t(locale, 'aiNavLabel');
  if (section === 'overview') return t(locale, 'overview');
  if (section === 'contracts') return t(locale, 'contractsNav');
  if (section === 'files') return t(locale, 'filesNav');
  if (section === 'modules') return t(locale, 'modules');
  if (section === 'settings') return t(locale, 'settings');
  if (section === 'platform') return t(locale, 'platformAdmin');
  const mod = modules.find((m) => m.id === section);
  return mod ? tModuleName(locale, mod.id as Parameters<typeof tModuleName>[1]) : section;
}

export interface AgentPromptTrigger {
  id: string;
  prompt: string;
  entityContext?: AgentEntityContextPayload | null;
}

interface AgentSidebarProps {
  open: boolean;
  mode?: 'sidebar' | 'fullscreen';
  onClose: () => void;
  onExpandFullscreen?: () => void;
  onDockSidebar?: () => void;
  activeSection: NavSection;
  activeSubTab?: string;
  entityContext?: AgentEntityContextPayload | null;
  pendingTrigger?: AgentPromptTrigger | null;
  onConsumePendingTrigger?: () => void;
  onNavigate: (section: NavSection, partyId?: string) => void;
  onNavigateSubTab: (section: NavSection, subTab: string) => void;
}

interface ChatEntry {
  id: string;
  serverMessageId?: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  attachments?: Array<{ name: string; mimeType: string; kind: 'image' | 'document' | 'audio' }>;
  toolTraces?: AgentToolTraceItem[];
  pendingActions?: AgentPendingActionItem[];
  mutated?: boolean;
  navigation?: AgentNavigationTarget;
  feedback?: 'up' | 'down' | null;
  isError?: boolean;
  isStreaming?: boolean;
}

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

function FormattedAgentText({
  text,
  spacious = false,
}: {
  text: string;
  spacious?: boolean;
}) {
  const lines = text.split('\n');
  return (
    <div
      className={`${
        spacious
          ? 'space-y-2 text-[14.5px] leading-[1.75]'
          : 'space-y-1.5 text-[13px] leading-[1.65]'
      } text-[#1d1d1f] dark:text-[#f5f5f7] break-words`}
    >
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;
        if (trimmed.startsWith('### ') || trimmed.startsWith('## ')) {
          const headingText = trimmed.replace(/^#{2,3}\s+/, '');
          return (
            <div
              key={idx}
              className={`font-semibold ${
                spacious ? 'text-[15.5px] pt-1.5' : 'text-[13.5px] pt-1'
              } text-[#1d1d1f] dark:text-[#f5f5f7]`}
            >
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
  locale,
  mutated,
}: {
  traces: AgentToolTraceItem[];
  locale: Locale;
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
          {formatNumber(traces.length, locale)}{' '}
          {t(locale, traces.length === 1 ? 'aiStepsSingular' : 'aiStepsPlural')}
          {mutated && (
            <span className="text-[10.5px] font-medium text-emerald-700 dark:text-emerald-400 ms-1">
              · {t(locale, 'aiDataUpdated')}
            </span>
          )}
        </span>
        {expanded ? <ChevronUp className="w-3.5 h-3.5 shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 shrink-0" />}
      </button>
      {expanded && (
        <div className="border-t border-[#f5f5f7] dark:border-[#2c2c2e] px-3 py-1.5 space-y-1">
          {traces.map((tr) => (
            <div key={tr.id} className="flex items-center justify-between gap-2 text-[11.5px]">
              <span className="inline-flex items-center gap-1.5 min-w-0 text-[#424245] dark:text-[#d1d1d6]">
                {tr.status === 'ok' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : tr.status === 'pending_approval' ? (
                  <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                )}
                <span className="truncate">
                  {resolveAiToolLabel(locale, tr.name, tr.labelFa, tr.labelEn)}
                </span>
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

function PendingActionCard({
  action,
  locale,
  busy,
  onApprove,
  onReject,
}: {
  action: AgentPendingActionItem;
  locale: Locale;
  busy: boolean;
  onApprove: () => void;
  onReject: () => void;
}) {
  const previewEntries = Object.entries(action.preview ?? {})
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .slice(0, 5);

  return (
    <div className="mt-2 rounded-[14px] bg-white dark:bg-[#1c1c1e] border border-[#0071e3]/30 dark:border-[#2997ff]/35 p-3 space-y-2 shadow-2xs">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#0071e3] dark:text-[#2997ff]">
            {resolveAiToolLabel(locale, action.toolName, action.labelFa, action.labelEn)}
          </div>
          <div className="text-[12.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7] mt-0.5">
            {locale === 'fa' ? action.summaryFa : action.summaryEn}
          </div>
        </div>
        {action.status === 'executed' && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400 shrink-0">
            <Check className="w-3 h-3" />
            {t(locale, 'aiActionExecuted')}
          </span>
        )}
        {action.status === 'rejected' && (
          <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] shrink-0">
            {t(locale, 'aiActionCancelled')}
          </span>
        )}
        {action.status === 'failed' && (
          <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-400 shrink-0">
            {t(locale, 'aiActionFailed')}
          </span>
        )}
      </div>

      {previewEntries.length > 0 && (
        <div className="rounded-[10px] bg-[#f5f5f7]/80 dark:bg-[#2c2c2e]/70 px-2.5 py-2 space-y-1 text-[11.5px]">
          {previewEntries.map(([k, v]) => (
            <div key={k} className="flex items-start justify-between gap-2">
              <span className="text-[#6e6e73] dark:text-[#a1a1a6] font-mono text-[10.5px] shrink-0">
                {k}
              </span>
              <span className="text-[#1d1d1f] dark:text-[#f5f5f7] text-end break-all line-clamp-2">
                {typeof v === 'object' ? JSON.stringify(v) : String(v)}
              </span>
            </div>
          ))}
        </div>
      )}

      {action.errorMessage && (
        <div className="text-[11.5px] text-rose-600 dark:text-rose-400">
          {action.errorMessage}
        </div>
      )}

      {action.status === 'pending' && (
        <div className="flex items-center gap-2 pt-0.5">
          <button
            type="button"
            disabled={busy}
            onClick={onApprove}
            className="flex-1 h-8 px-3 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white text-[12px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
            <span>{t(locale, 'aiApproveRunBtn')}</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onReject}
            className="h-8 px-3 rounded-full bg-[#f5f5f7] dark:bg-[#2c2c2e] hover:bg-[#e8e8ed] dark:hover:bg-[#3a3a3c] text-[#424245] dark:text-[#d1d1d6] text-[12px] font-medium transition-colors disabled:opacity-50"
          >
            {t(locale, 'cancel')}
          </button>
        </div>
      )}
    </div>
  );
}

function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export function AgentSidebar({
  open,
  mode = 'sidebar',
  onClose,
  onExpandFullscreen,
  onDockSidebar,
  activeSection,
  activeSubTab,
  entityContext,
  pendingTrigger,
  onConsumePendingTrigger,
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
  const isFullscreen = mode === 'fullscreen';

  const [panelMode, setPanelMode] = useState<'chat' | 'threads' | 'memory'>('chat');
  const [threadId, setThreadId] = useState<string | undefined>(undefined);
  const [threads, setThreads] = useState<AgentThreadSummary[]>([]);
  const [threadsLoading, setThreadsLoading] = useState(false);

  const [memoryItems, setMemoryItems] = useState<WorkspaceAiMemoryItem[]>([]);
  const [memoryLoading, setMemoryLoading] = useState(false);
  const [newMemCategory, setNewMemCategory] = useState<WorkspaceAiMemoryCategory>('policy');
  const [newMemTitle, setNewMemTitle] = useState('');
  const [newMemContent, setNewMemContent] = useState('');
  const [savingMem, setSavingMem] = useState(false);

  const [messages, setMessages] = useState<ChatEntry[]>([]);
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<AgentAttachmentPayload[]>([]);
  const [sending, setSending] = useState(false);
  const [liveStatus, setLiveStatus] = useState<string | null>(null);
  const [runningTools, setRunningTools] = useState<Array<{ id: string; label: string }>>([]);
  const [confirmBeforeMutate, setConfirmBeforeMutate] = useState(true);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  const [recording, setRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const [status, setStatus] = useState<AgentStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);

  const isDesktopLocalEdition =
    publicPlatformConfig?.isDesktop === true ||
    publicPlatformConfig?.edition === 'desktop' ||
    status?.edition === 'desktop';

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const consumedTriggerRef = useRef<string | null>(null);

  // Reset active thread when workspace switches
  useEffect(() => {
    setThreadId(undefined);
    setMessages([]);
    setAttachments([]);
    setPanelMode('chat');
  }, [workspaceId]);

  // Fetch server agent capabilities & latest threads when opened
  useEffect(() => {
    if (!open || !authToken || isDesktopLocalEdition) return;
    let active = true;
    setStatusLoading(true);
    apiGetAgentStatus(authToken)
      .then((res) => {
        if (active) setStatus(res);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setStatusLoading(false);
      });

    apiListAgentThreads(authToken)
      .then((res) => {
        if (active) setThreads(res.threads ?? []);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [open, authToken, workspaceId, isDesktopLocalEdition]);

  // Auto-scroll
  useEffect(() => {
    if (!open || isDesktopLocalEdition || panelMode !== 'chat') return;
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [open, messages, sending, runningTools, isDesktopLocalEdition, panelMode]);

  useEffect(() => {
    if (open && !isDesktopLocalEdition && panelMode === 'chat') {
      window.setTimeout(() => textareaRef.current?.focus(), 120);
    }
  }, [open, isDesktopLocalEdition, panelMode]);

  useEffect(() => {
    if (!open || isFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && window.innerWidth < 1024) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isFullscreen, onClose]);

  // When entering fullscreen on desktop, return from mobile-only threads pane to chat since left rail shows threads
  useEffect(() => {
    if (isFullscreen && panelMode === 'threads' && typeof window !== 'undefined' && window.innerWidth >= 1024) {
      setPanelMode('chat');
    }
  }, [isFullscreen, panelMode]);

  const currentSectionLabel = useMemo(
    () => resolveSectionLabel(locale, activeSection, state.modules),
    [activeSection, locale, state.modules],
  );

  const starterPrompts = useMemo(() => {
    const prompts: Array<{ label: string; prompt: string }> = [];

    if (entityContext?.entityType === 'party' && entityContext.label) {
      prompts.push({
        label: t(locale, 'aiStarterPartyLabel').replace('{label}', entityContext.label),
        prompt: t(locale, 'aiStarterPartyPrompt'),
      });
    }

    prompts.push({
      label: t(locale, 'aiStarterBriefLabel'),
      prompt: t(locale, 'aiStarterBriefPrompt'),
    });

    if (isModuleEnabled('finance') && hasPermission('finance:read')) {
      prompts.push({
        label: t(locale, 'aiStarterFinanceLabel'),
        prompt: t(locale, 'aiStarterFinancePrompt'),
      });
    }

    if (isModuleEnabled('inventory') && hasPermission('inventory:read')) {
      prompts.push({
        label: t(locale, 'aiStarterInventoryLabel'),
        prompt: t(locale, 'aiStarterInventoryPrompt'),
      });
    }

    if (isModuleEnabled('crm') && hasPermission('crm:write')) {
      prompts.push({
        label: t(locale, 'aiStarterLeadLabel'),
        prompt: t(locale, 'aiStarterLeadPrompt'),
      });
    }

    return prompts.slice(0, 4);
  }, [locale, isModuleEnabled, hasPermission, entityContext]);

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

  const handleLoadThread = async (targetThreadId: string) => {
    if (!authToken) return;
    setThreadsLoading(true);
    try {
      const data = await apiGetAgentThread(authToken, targetThreadId);
      setThreadId(data.thread.id);
      setMessages(
        data.messages.map((m) => ({
          id: m.id,
          serverMessageId: m.id,
          role: m.role,
          text: m.text,
          createdAt: m.createdAt,
          attachments: m.attachments,
          toolTraces: m.toolTraces,
          pendingActions: m.pendingActions,
          mutated: m.mutated,
          navigation: m.navigation ?? undefined,
          feedback: m.feedback ?? null,
        })),
      );
      setPanelMode('chat');
    } catch {
      // ignore
    } finally {
      setThreadsLoading(false);
    }
  };

  const handleDeleteThread = async (targetThreadId: string) => {
    if (!authToken) return;
    try {
      await apiDeleteAgentThread(authToken, targetThreadId);
      setThreads((prev) => prev.filter((item) => item.id !== targetThreadId));
      if (threadId === targetThreadId) {
        setThreadId(undefined);
        setMessages([]);
      }
    } catch {
      // ignore
    }
  };

  const openMemoryPanel = async () => {
    setPanelMode('memory');
    if (!authToken) return;
    setMemoryLoading(true);
    try {
      const res = await apiListAgentMemory(authToken);
      setMemoryItems(res.items ?? []);
    } catch {
      // ignore
    } finally {
      setMemoryLoading(false);
    }
  };

  const openThreadsPanel = async () => {
    setPanelMode('threads');
    if (!authToken) return;
    setThreadsLoading(true);
    try {
      const res = await apiListAgentThreads(authToken);
      setThreads(res.threads ?? []);
    } catch {
      // ignore
    } finally {
      setThreadsLoading(false);
    }
  };

  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !newMemTitle.trim() || !newMemContent.trim()) return;
    setSavingMem(true);
    try {
      const res = await apiCreateAgentMemory(authToken, {
        category: newMemCategory,
        title: newMemTitle.trim(),
        content: newMemContent.trim(),
      });
      setMemoryItems((prev) => [res.item, ...prev]);
      setNewMemTitle('');
      setNewMemContent('');
    } catch {
      // ignore
    } finally {
      setSavingMem(false);
    }
  };

  const handleFilePick = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const next: AgentAttachmentPayload[] = [];
    for (const file of Array.from(files).slice(0, 3 - attachments.length)) {
      if (file.size > 6 * 1024 * 1024) continue;
      const mime = file.type || 'application/octet-stream';
      if (
        !mime.startsWith('image/') &&
        mime !== 'application/pdf' &&
        !mime.startsWith('audio/')
      ) {
        continue;
      }
      const base64Data = await fileToBase64(file);
      next.push({ name: file.name, mimeType: mime, base64Data });
    }
    if (next.length > 0) {
      setAttachments((prev) => [...prev, ...next].slice(0, 3));
    }
  };

  const toggleVoiceRecording = async () => {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        if (blob.size > 100) {
          const base64Data = await fileToBase64(blob);
          const cleanMime = (recorder.mimeType || 'audio/webm').split(';')[0];
          setAttachments((prev) =>
            [
              ...prev,
              {
                name: t(locale, 'aiVoiceFileName'),
                mimeType: cleanMime,
                base64Data,
              },
            ].slice(0, 3),
          );
          if (!input.trim()) {
            setInput(t(locale, 'aiVoiceDefaultPrompt'));
          }
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setRecording(false);
    }
  };

  const handleSend = async (
    overrideText?: string,
    overrideEntityCtx?: AgentEntityContextPayload | null,
  ) => {
    const trimmed = (overrideText ?? input).trim();
    const outgoingAttachments = overrideText ? [] : attachments;
    if ((!trimmed && outgoingAttachments.length === 0) || sending || !authToken) return;

    const effectiveText = trimmed || t(locale, 'aiAttachmentDefaultPrompt');

    const userMsg: ChatEntry = {
      id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      role: 'user',
      text: effectiveText,
      createdAt: new Date().toISOString(),
      attachments: outgoingAttachments.map((a) => ({
        name: a.name,
        mimeType: a.mimeType,
        kind: a.mimeType.startsWith('image/')
          ? 'image'
          : a.mimeType.startsWith('audio/')
            ? 'audio'
            : 'document',
      })),
    };

    const streamingId = `ast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const nextHistory = [...messages, userMsg];
    setPanelMode('chat');
    setMessages([
      ...nextHistory,
      {
        id: streamingId,
        role: 'assistant',
        text: '',
        createdAt: new Date().toISOString(),
        toolTraces: [],
        pendingActions: [],
        isStreaming: true,
      },
    ]);
    if (!overrideText) {
      setInput('');
      setAttachments([]);
    }
    setSending(true);
    setLiveStatus(t(locale, 'aiAnalyzing'));
    setRunningTools([]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const apiPayload = nextHistory
        .filter((m) => !m.isError)
        .slice(-20)
        .map((m) => ({ role: m.role, text: m.text }));

      await apiStreamAgentChat(
        authToken,
        {
          messages: apiPayload,
          attachments: outgoingAttachments.length > 0 ? outgoingAttachments : undefined,
          threadId,
          activeSection,
          activeSubTab,
          entityContext: overrideEntityCtx !== undefined ? overrideEntityCtx : entityContext,
          confirmBeforeMutate,
        },
        (ev) => {
          if (ev.type === 'status') {
            setLiveStatus(isFa ? ev.labelFa : ev.labelEn);
          } else if (ev.type === 'tool_start') {
            setRunningTools((prev) => [
              ...prev,
              { id: ev.id, label: resolveAiToolLabel(locale, ev.name, ev.labelFa, ev.labelEn) },
            ]);
          } else if (ev.type === 'tool_result') {
            setRunningTools((prev) => prev.filter((item) => item.id !== ev.trace.id));
            setMessages((prev) =>
              prev.map((m) =>
                m.id === streamingId
                  ? { ...m, toolTraces: [...(m.toolTraces ?? []), ev.trace] }
                  : m,
              ),
            );
          } else if (ev.type === 'pending_action') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === streamingId
                  ? { ...m, pendingActions: [...(m.pendingActions ?? []), ev.action] }
                  : m,
              ),
            );
          } else if (ev.type === 'text_delta') {
            setLiveStatus(null);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === streamingId ? { ...m, text: `${m.text}${ev.delta}` } : m,
              ),
            );
          } else if (ev.type === 'done') {
            const res = ev.response;
            if (res.threadId) setThreadId(res.threadId);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === streamingId
                  ? {
                      ...m,
                      serverMessageId: res.messageId,
                      text: res.reply,
                      toolTraces: res.toolTraces,
                      pendingActions: res.pendingActions,
                      mutated: res.mutated,
                      navigation: res.navigation,
                      isStreaming: false,
                    }
                  : m,
              ),
            );
            if (res.mutated) {
              void refreshWorkspaceSession();
            }
            if (res.navigation) {
              applyNavigation(res.navigation);
            }
          }
        },
        controller.signal,
      );
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      const errMsg =
        err instanceof Error ? err.message : t(locale, 'aiConnectionError');

      setMessages((prev) =>
        prev.map((m) =>
          m.id === streamingId
            ? { ...m, text: errMsg, isError: true, isStreaming: false }
            : m,
        ),
      );
    } finally {
      setSending(false);
      setLiveStatus(null);
      setRunningTools([]);
      abortRef.current = null;
    }
  };

  // Consume external AI prompts (from Overview Briefing, Command Bar ⌘K, CRM Party actions)
  useEffect(() => {
    if (!open || !pendingTrigger || isDesktopLocalEdition) return;
    if (consumedTriggerRef.current === pendingTrigger.id) return;
    consumedTriggerRef.current = pendingTrigger.id;
    onConsumePendingTrigger?.();
    void handleSend(pendingTrigger.prompt, pendingTrigger.entityContext ?? undefined);
  }, [open, pendingTrigger, isDesktopLocalEdition]);

  const handleApproveAction = async (msgId: string, actionId: string) => {
    if (!authToken || busyActionId) return;
    setBusyActionId(actionId);
    try {
      const res = await apiApproveAgentAction(authToken, actionId);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                mutated: m.mutated || res.mutated,
                pendingActions: (m.pendingActions ?? []).map((a) =>
                  a.id === actionId ? res.action : a,
                ),
              }
            : m,
        ),
      );
      if (res.mutated) {
        void refreshWorkspaceSession();
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Execution failed.';
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                pendingActions: (m.pendingActions ?? []).map((a) =>
                  a.id === actionId ? { ...a, status: 'failed', errorMessage: errMsg } : a,
                ),
              }
            : m,
        ),
      );
    } finally {
      setBusyActionId(null);
    }
  };

  const handleRejectAction = async (msgId: string, actionId: string) => {
    if (!authToken || busyActionId) return;
    setBusyActionId(actionId);
    try {
      const res = await apiRejectAgentAction(authToken, actionId);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                pendingActions: (m.pendingActions ?? []).map((a) =>
                  a.id === actionId ? res.action : a,
                ),
              }
            : m,
        ),
      );
    } catch {
      // ignore
    } finally {
      setBusyActionId(null);
    }
  };

  const handleFeedback = async (msg: ChatEntry, next: 'up' | 'down') => {
    if (!authToken || !msg.serverMessageId) return;
    const finalVal = msg.feedback === next ? null : next;
    setMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, feedback: finalVal } : m)),
    );
    try {
      await apiSetAgentMessageFeedback(authToken, msg.serverMessageId, finalVal);
    } catch {
      // ignore
    }
  };

  const handleNewChat = () => {
    abortRef.current?.abort();
    setSending(false);
    setThreadId(undefined);
    setMessages([]);
    setAttachments([]);
    setPanelMode('chat');
  };

  if (!open) return null;

  const isDesktopOfflineProGate =
    isDesktopLocalEdition ||
    (status !== null && !status.configured && isTauriDesktop());

  const handleOpenCloudConnect = () => {
    onNavigateSubTab('settings', 'general');
    if (typeof window !== 'undefined' && window.innerWidth < 1024) onClose();
  };

  const handleOpenBillingPlans = () => {
    onNavigateSubTab('settings', 'billing');
    if (typeof window !== 'undefined' && window.innerWidth < 1024) onClose();
  };

  const proHighlights = [
    t(locale, 'aiProHighlight1'),
    t(locale, 'aiProHighlight2'),
    t(locale, 'aiProHighlight3'),
    t(locale, 'aiProHighlight4'),
  ];

  const panelBody = (
    <>
      {/* Header (Sidebar mode or Fullscreen top bar) */}
      <div
        className={`${
          isFullscreen
            ? 'h-[52px] px-4 sm:px-6 border-b border-[#f0f0f3] dark:border-[#2c2c2e] bg-white dark:bg-[#161618]'
            : 'h-[56px] px-3.5 border-b border-[#d2d2d7]/70 dark:border-[#38383a]/80 bg-white/90 dark:bg-[#1c1c1e]/90 backdrop-blur-xl'
        } flex items-center justify-between gap-2 shrink-0`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {!isFullscreen && (
            <div className="w-8 h-8 rounded-full bg-[#0071e3]/10 dark:bg-[#2997ff]/15 text-[#0071e3] dark:text-[#2997ff] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0">
            {isFullscreen ? (
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                  {t(locale, 'aiBrandTitle')}
                </h2>
                {!statusLoading && !isDesktopOfflineProGate && status && (
                  <>
                    <span className="text-[#d2d2d7] dark:text-[#48484a]" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6] truncate tabular-nums">
                      {`${formatNumber(status.enabledTools.length, locale)} ${t(locale, 'aiLiveToolsCount')}`}
                    </span>
                  </>
                )}
              </div>
            ) : (
              <>
                <h2 className="text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] truncate leading-tight">
                  {t(locale, 'aiBrandTitle')}
                </h2>
                <p className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6] truncate">
                  {statusLoading
                    ? t(locale, 'aiConnecting')
                    : isDesktopOfflineProGate
                      ? t(locale, 'aiCloudProTag')
                      : status
                        ? `${formatNumber(status.enabledTools.length, locale)} ${t(locale, 'aiLiveToolsCount')}`
                        : t(locale, 'aiOperatorSubtitle')}
                </p>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!isDesktopOfflineProGate && (
            <>
              <button
                type="button"
                onClick={() => (panelMode === 'threads' ? setPanelMode('chat') : void openThreadsPanel())}
                title={t(locale, 'aiThreadsTitle')}
                className={`${isFullscreen ? 'lg:hidden' : ''} h-8 w-8 rounded-full flex items-center justify-center transition-colors ${
                  panelMode === 'threads'
                    ? 'bg-[#0071e3]/12 text-[#0071e3] dark:text-[#2997ff]'
                    : 'text-[#6e6e73] dark:text-[#a1a1a6] hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e]'
                }`}
              >
                <History className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => (panelMode === 'memory' ? setPanelMode('chat') : void openMemoryPanel())}
                title={t(locale, 'aiMemoryTitle')}
                className={`${isFullscreen ? 'lg:hidden' : ''} h-8 w-8 rounded-full flex items-center justify-center transition-colors ${
                  panelMode === 'memory'
                    ? 'bg-[#0071e3]/12 text-[#0071e3] dark:text-[#2997ff]'
                    : 'text-[#6e6e73] dark:text-[#a1a1a6] hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e]'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
              </button>
              {isFullscreen && panelMode !== 'chat' && (
                <button
                  type="button"
                  onClick={() => setPanelMode('chat')}
                  className="h-8 px-3 rounded-full bg-[#f5f5f7] dark:bg-[#2c2c2e] hover:bg-[#e8e8ed] dark:hover:bg-[#3a3a3c] text-[12px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7] transition-colors whitespace-nowrap"
                >
                  {t(locale, 'aiBackToChat')}
                </button>
              )}
              <button
                type="button"
                onClick={handleNewChat}
                title={t(locale, 'aiNewChat')}
                className={`${isFullscreen ? 'lg:hidden' : ''} h-8 w-8 rounded-full flex items-center justify-center text-[#6e6e73] dark:text-[#a1a1a6] hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e] transition-colors`}
              >
                <Plus className="w-4 h-4" />
              </button>
            </>
          )}
          {!isFullscreen && onExpandFullscreen && (
            <button
              type="button"
              onClick={onExpandFullscreen}
              title={t(locale, 'aiExpandFullscreen')}
              aria-label={t(locale, 'aiExpandFullscreen')}
              className="h-8 w-8 rounded-full flex items-center justify-center text-[#6e6e73] dark:text-[#a1a1a6] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e] transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          )}
          {isFullscreen && onDockSidebar && (
            <button
              type="button"
              onClick={onDockSidebar}
              title={t(locale, 'aiDockSidePanel')}
              className="h-8 px-3 rounded-full bg-[#f5f5f7] dark:bg-[#2c2c2e] hover:bg-[#e8e8ed] dark:hover:bg-[#3a3a3c] text-[12px] font-medium text-[#424245] dark:text-[#d1d1d6] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Minimize2 className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">{t(locale, 'aiDockSidePanel')}</span>
            </button>
          )}
          {!isFullscreen && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t(locale, 'close')}
              className="h-8 w-8 rounded-full flex items-center justify-center text-[#6e6e73] dark:text-[#a1a1a6] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Desktop Offline: Cloud Pro Upgrade Experience */}
      {isDesktopOfflineProGate ? (
        <div
          className={`flex-1 min-h-0 overflow-y-auto px-5 py-6 flex flex-col justify-between gap-6 ${
            isFullscreen ? 'max-w-[540px] w-full mx-auto justify-center' : ''
          }`}
        >
          <div className="space-y-5">
            <div className="p-5 rounded-[20px] bg-gradient-to-b from-[#f5f5f7] to-white dark:from-[#2c2c2e] dark:to-[#1c1c1e] border border-[#d2d2d7]/70 dark:border-[#38383a]/70 space-y-3.5">
              <div className="w-11 h-11 rounded-2xl bg-[#1d1d1f] dark:bg-[#0071e3] text-white flex items-center justify-center shadow-xs">
                <Cloud className="w-5 h-5" />
              </div>

              <div className="space-y-1.5">
                <div className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] tracking-tight leading-snug">
                  {t(locale, 'aiProGateTitle')}
                </div>
                <p className="text-[12.5px] text-[#6e6e73] dark:text-[#a1a1a6] leading-relaxed">
                  {t(locale, 'aiProGateDesc')}
                </p>
              </div>

              <ul className="space-y-2.5 pt-1">
                {proHighlights.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-[12px] text-[#1d1d1f] dark:text-[#f5f5f7] leading-relaxed">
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
                <span>{t(locale, 'aiSwitchCloudProBtn')}</span>
                {isFa ? <ArrowLeft className="w-4 h-4 shrink-0" /> : <ArrowRight className="w-4 h-4 shrink-0" />}
              </button>

              <button
                type="button"
                onClick={handleOpenBillingPlans}
                className="w-full h-10 px-4 rounded-full bg-[#f5f5f7] dark:bg-[#2c2c2e] hover:bg-[#e8e8ed] dark:hover:bg-[#3a3a3c] text-[#1d1d1f] dark:text-[#f5f5f7] text-[12.5px] font-medium transition-colors"
              >
                {t(locale, 'aiComparePlansBtn')}
              </button>
            </div>
          </div>

          <div className="p-3.5 rounded-[14px] bg-[#f5f5f7]/80 dark:bg-[#2c2c2e]/80 border border-[#e5e5ea] dark:border-[#38383a] flex items-start gap-2.5 text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6] leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <span>{t(locale, 'aiOfflineFreeNote')}</span>
          </div>
        </div>
      ) : panelMode === 'threads' ? (
        /* Persistent Thread History Panel */
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-[13px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {t(locale, 'aiThreadsTitle')}
            </div>
            <button
              type="button"
              onClick={handleNewChat}
              className="text-[12px] font-medium text-[#0071e3] dark:text-[#2997ff] hover:underline"
            >
              + {t(locale, 'aiNewShort')}
            </button>
          </div>
          {threadsLoading ? (
            <div className="py-8 flex justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-[#0071e3]" />
            </div>
          ) : threads.length === 0 ? (
            <div className="py-10 text-center text-[12.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
              {t(locale, 'aiNoThreads')}
            </div>
          ) : (
            <div className="space-y-2">
              {threads.map((th) => (
                <div
                  key={th.id}
                  className={`group flex items-center justify-between gap-2 p-2.5 rounded-[12px] border transition-colors ${
                    th.id === threadId
                      ? 'bg-[#0071e3]/8 border-[#0071e3]/40'
                      : 'bg-[#f5f5f7]/70 dark:bg-[#2c2c2e]/70 border-transparent hover:border-[#d2d2d7] dark:hover:border-[#48484a]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void handleLoadThread(th.id)}
                    className="flex-1 min-w-0 text-start"
                  >
                    <div className="text-[12.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                      {th.title}
                    </div>
                    {th.entityLabel && (
                      <div className="text-[11px] text-[#0071e3] dark:text-[#2997ff] truncate mt-0.5">
                        {th.entityLabel}
                      </div>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteThread(th.id)}
                    aria-label={t(locale, 'delete')}
                    className="h-7 w-7 rounded-full flex items-center justify-center text-[#86868b] hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-colors shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : panelMode === 'memory' ? (
        /* Workspace AI Memory & SOP Rules Panel */
        <div
          className={`flex-1 min-h-0 overflow-y-auto ${
            isFullscreen ? 'max-w-[740px] w-full mx-auto px-4 sm:px-8 py-6' : 'p-4'
          } space-y-4`}
        >
          <div className="space-y-1">
            <div className="text-[13.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {t(locale, 'aiMemoryTitle')}
            </div>
            <p className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6] leading-relaxed">
              {t(locale, 'aiMemoryDesc')}
            </p>
          </div>

          <form onSubmit={handleAddMemory} className="p-3 rounded-[14px] bg-[#f5f5f7]/80 dark:bg-[#2c2c2e]/80 space-y-2">
            <div className="flex items-center gap-2">
              <select
                value={newMemCategory}
                onChange={(e) => setNewMemCategory(e.target.value as WorkspaceAiMemoryCategory)}
                className="h-8 px-2.5 rounded-[10px] bg-white dark:bg-[#1c1c1e] border border-[#d2d2d7] dark:border-[#38383a] text-[12px] text-[#1d1d1f] dark:text-[#f5f5f7]"
              >
                <option value="policy">{t(locale, 'aiMemCatPolicy')}</option>
                <option value="pricing">{t(locale, 'aiMemCatPricing')}</option>
                <option value="tone">{t(locale, 'aiMemCatTone')}</option>
                <option value="sop">{t(locale, 'aiMemCatSop')}</option>
                <option value="general">{t(locale, 'aiMemCatGeneral')}</option>
              </select>
              <input
                value={newMemTitle}
                onChange={(e) => setNewMemTitle(e.target.value)}
                placeholder={t(locale, 'aiMemTitlePh')}
                className="flex-1 h-8 px-2.5 rounded-[10px] bg-white dark:bg-[#1c1c1e] border border-[#d2d2d7] dark:border-[#38383a] text-[12px] text-[#1d1d1f] dark:text-[#f5f5f7]"
              />
            </div>
            <textarea
              rows={2}
              value={newMemContent}
              onChange={(e) => setNewMemContent(e.target.value)}
              placeholder={t(locale, 'aiMemContentPh')}
              className="w-full p-2.5 rounded-[10px] bg-white dark:bg-[#1c1c1e] border border-[#d2d2d7] dark:border-[#38383a] text-[12px] text-[#1d1d1f] dark:text-[#f5f5f7] resize-none"
            />
            <button
              type="submit"
              disabled={savingMem || !newMemTitle.trim() || !newMemContent.trim()}
              className="w-full h-8 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white text-[12px] font-medium disabled:opacity-40 transition-colors"
            >
              {savingMem ? '...' : t(locale, 'aiMemSaveBtn')}
            </button>
          </form>

          {memoryLoading ? (
            <div className="py-6 flex justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-[#0071e3]" />
            </div>
          ) : memoryItems.length === 0 ? (
            <div className="py-6 text-center text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
              {t(locale, 'aiMemEmpty')}
            </div>
          ) : (
            <div className="space-y-2">
              {memoryItems.map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-[12px] bg-white dark:bg-[#2c2c2e] border border-[#d2d2d7]/70 dark:border-[#38383a] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                      {item.title}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          if (!authToken) return;
                          const next = !item.enabled;
                          setMemoryItems((prev) =>
                            prev.map((m) => (m.id === item.id ? { ...m, enabled: next } : m)),
                          );
                          await apiToggleAgentMemory(authToken, item.id, next).catch(() => {});
                        }}
                        className={`px-2 py-0.5 rounded-full text-[10.5px] font-medium ${
                          item.enabled
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                            : 'bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#1c1c1e] dark:text-[#a1a1a6]'
                        }`}
                      >
                        {item.enabled ? t(locale, 'aiStatusOn') : t(locale, 'aiStatusOff')}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!authToken) return;
                          setMemoryItems((prev) => prev.filter((m) => m.id !== item.id));
                          await apiDeleteAgentMemory(authToken, item.id).catch(() => {});
                        }}
                        aria-label={t(locale, 'delete')}
                        className="h-6 w-6 rounded-full flex items-center justify-center text-[#86868b] hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-[12px] text-[#424245] dark:text-[#d1d1d6] leading-relaxed">
                    {item.content}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Main Streaming Chat View */
        <>
          {status && !status.configured && (
            <div className="mx-4 mt-3 p-3 rounded-[14px] bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-[12px] text-amber-900 dark:text-amber-300 leading-relaxed">
              {t(locale, 'aiNotConfigured')}
            </div>
          )}

          {/* Entity Context Banner */}
          {entityContext?.label && (
            <div className="mx-3.5 mt-2.5 px-3 py-1.5 rounded-[10px] bg-[#0071e3]/8 dark:bg-[#2997ff]/12 border border-[#0071e3]/20 flex items-center justify-between gap-2 text-[11.5px]">
              <span className="text-[#0071e3] dark:text-[#2997ff] font-medium truncate">
                {`${t(locale, 'aiFocusedRecord')}: ${entityContext.label}`}
              </span>
              <button
                type="button"
                disabled={sending}
                onClick={() =>
                  void handleSend(
                    t(locale, 'aiQuickBriefPrompt').replace('{label}', entityContext.label ?? ''),
                  )
                }
                className="text-[11px] font-semibold text-[#0071e3] dark:text-[#2997ff] hover:underline shrink-0"
              >
                {t(locale, 'aiQuickBriefBtn')}
              </button>
            </div>
          )}

          {/* Messages / Empty State */}
          <div
            className={`flex-1 min-h-0 overflow-y-auto ${
              isFullscreen ? 'px-4 sm:px-8 py-6' : 'px-3.5 py-4'
            }`}
          >
            <div
              className={
                isFullscreen
                  ? messages.length === 0
                    ? 'min-h-full max-w-[760px] mx-auto w-full flex flex-col justify-center py-6'
                    : 'max-w-[780px] mx-auto w-full space-y-6'
                  : 'space-y-4'
              }
            >
            {messages.length === 0 ? (
              isFullscreen ? (
                <div className="space-y-7">
                  <div className="space-y-2.5">
                    <div className="w-11 h-11 rounded-2xl bg-[#0071e3]/10 dark:bg-[#2997ff]/15 text-[#0071e3] dark:text-[#2997ff] flex items-center justify-center">
                      <Sparkles className="w-5 h-5" />
                    </div>
                    <h1 className="font-display text-[26px] sm:text-[32px] font-semibold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7] leading-tight text-balance">
                      {t(locale, 'aiWelcomeTitle')}
                    </h1>
                    <p className="text-[14.5px] text-[#6e6e73] dark:text-[#a1a1a6] max-w-[58ch] leading-relaxed">
                      {t(locale, 'aiWelcomeDesc')}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {starterPrompts.map((item, idx) => (
                      <button
                        key={idx}
                        type="button"
                        disabled={sending || (status !== null && !status.configured)}
                        onClick={() => void handleSend(item.prompt)}
                        className="w-full text-start p-4 rounded-[16px] bg-[#f5f5f7]/65 dark:bg-[#1c1c1e] hover:bg-white dark:hover:bg-[#242426] border border-[#e5e5ea] dark:border-[#2c2c2e] hover:border-[#0071e3]/45 transition-all disabled:opacity-50"
                      >
                        <div className="text-[13.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {item.label}
                        </div>
                        <div className="text-[12.5px] text-[#6e6e73] dark:text-[#a1a1a6] mt-1 line-clamp-2 leading-relaxed">
                          {item.prompt}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-4 pt-1">
                  <div className="space-y-1.5">
                    <div className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] tracking-tight">
                      {t(locale, 'aiWelcomeTitle')}
                    </div>
                    <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6] leading-relaxed">
                      {t(locale, 'aiWelcomeDesc')}
                    </p>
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
              )
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  {msg.role === 'user' ? (
                    <div className={`${isFullscreen ? 'max-w-[78%]' : 'max-w-[88%]'} space-y-1.5`}>
                      {msg.attachments && msg.attachments.length > 0 && (
                        <div className="flex flex-wrap justify-end gap-1">
                          {msg.attachments.map((att, i) => (
                            <span
                              key={i}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#f5f5f7] dark:bg-[#2c2c2e] text-[11px] text-[#424245] dark:text-[#d1d1d6]"
                            >
                              {att.kind === 'image' ? (
                                <ImageIcon className="w-3 h-3" />
                              ) : att.kind === 'audio' ? (
                                <Mic className="w-3 h-3" />
                              ) : (
                                <FileText className="w-3 h-3" />
                              )}
                              <span className="truncate max-w-[140px]">{att.name}</span>
                            </span>
                          ))}
                        </div>
                      )}
                      <div
                        className={`rounded-[20px] rounded-ee-[6px] bg-[#1d1d1f] dark:bg-[#0071e3] text-white ${
                          isFullscreen ? 'px-4 py-3 text-[14px]' : 'px-3.5 py-2.5 text-[13px]'
                        } leading-relaxed whitespace-pre-wrap break-words`}
                      >
                        {msg.text}
                      </div>
                    </div>
                  ) : (
                    <div className={`w-full ${isFullscreen ? 'max-w-full' : 'max-w-[97%]'}`}>
                      {msg.toolTraces && msg.toolTraces.length > 0 && (
                        <ToolTraceList
                          traces={msg.toolTraces}
                          locale={locale}
                          mutated={msg.mutated}
                        />
                      )}

                      {(msg.text || msg.isError) && (
                        <div
                          className={`${
                            isFullscreen ? 'rounded-[20px] px-5 py-4' : 'rounded-[18px] rounded-es-[6px] px-3.5 py-3'
                          } ${
                            msg.isError
                              ? 'bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-300 text-[13px]'
                              : isFullscreen
                                ? 'bg-[#f9f9fb] dark:bg-[#1c1c1e] border border-[#e5e5ea]/80 dark:border-[#2c2c2e]'
                                : 'bg-[#f5f5f7] dark:bg-[#2c2c2e] border border-[#d2d2d7]/40 dark:border-[#38383a]/60'
                          }`}
                        >
                          {msg.isError ? (
                            <div className="flex items-start gap-2">
                              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                              <span>{msg.text}</span>
                            </div>
                          ) : (
                            <FormattedAgentText text={msg.text} spacious={isFullscreen} />
                          )}
                          {msg.navigation && (
                            <button
                              type="button"
                              onClick={() => applyNavigation(msg.navigation!)}
                              className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-[#1c1c1e] border border-[#d2d2d7] dark:border-[#38383a] hover:border-[#0071e3] text-[12px] font-medium text-[#0071e3] dark:text-[#2997ff] transition-colors"
                            >
                              <Compass className="w-3.5 h-3.5" />
                              <span>
                                {`${t(locale, 'aiOpenSection')} ${resolveSectionLabel(locale, msg.navigation.section, state.modules)}`}
                              </span>
                            </button>
                          )}
                        </div>
                      )}

                      {/* Human-in-the-Loop Interactive Approval Cards */}
                      {msg.pendingActions && msg.pendingActions.length > 0 && (
                        <div className="space-y-2">
                          {msg.pendingActions.map((act) => (
                            <PendingActionCard
                              key={act.id}
                              action={act}
                              locale={locale}
                              busy={busyActionId === act.id}
                              onApprove={() => void handleApproveAction(msg.id, act.id)}
                              onReject={() => void handleRejectAction(msg.id, act.id)}
                            />
                          ))}
                        </div>
                      )}

                      {/* Feedback controls */}
                      {!msg.isStreaming && !msg.isError && msg.serverMessageId && (
                        <div className="mt-1.5 px-1 flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleFeedback(msg, 'up')}
                            aria-label={t(locale, 'aiHelpfulLabel')}
                            className={`h-6 w-6 rounded-full flex items-center justify-center transition-colors ${
                              msg.feedback === 'up'
                                ? 'text-emerald-600 bg-emerald-50 dark:bg-emerald-500/15'
                                : 'text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7]'
                            }`}
                          >
                            <ThumbsUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleFeedback(msg, 'down')}
                            aria-label={t(locale, 'aiNeedsImprovementLabel')}
                            className={`h-6 w-6 rounded-full flex items-center justify-center transition-colors ${
                              msg.feedback === 'down'
                                ? 'text-rose-600 bg-rose-50 dark:bg-rose-500/15'
                                : 'text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7]'
                            }`}
                          >
                            <ThumbsDown className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}

            {/* Live Streaming Progress Indicator */}
            {sending && (liveStatus || runningTools.length > 0) && (
              <div className="space-y-1.5">
                {runningTools.map((rt) => (
                  <div
                    key={rt.id}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-[12px] bg-[#0071e3]/8 dark:bg-[#2997ff]/12 text-[11.5px] text-[#0071e3] dark:text-[#2997ff] w-fit"
                  >
                    <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                    <span>{rt.label}...</span>
                  </div>
                ))}
                {liveStatus && runningTools.length === 0 && (
                  <div className="flex items-center gap-2 px-3 py-2 rounded-[14px] bg-[#f5f5f7] dark:bg-[#2c2c2e] w-fit text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0071e3] dark:text-[#2997ff]" />
                    <span>{liveStatus}</span>
                  </div>
                )}
              </div>
            )}
            <div ref={listEndRef} />
            </div>
          </div>

          {/* Composer Footer */}
          <div
            className={
              isFullscreen
                ? 'px-4 sm:px-8 pb-5 pt-2 bg-white dark:bg-[#161618] shrink-0'
                : 'p-3 border-t border-[#d2d2d7]/70 dark:border-[#38383a]/80 bg-white dark:bg-[#1c1c1e] shrink-0'
            }
          >
            <div className={isFullscreen ? 'max-w-[780px] mx-auto w-full space-y-2' : 'space-y-2'}>
              {!isFullscreen && (
                <div className="flex items-center justify-between gap-2 text-[11px] text-[#86868b] dark:text-[#8e8e93] px-1">
                  <span className="truncate">
                    {`${t(locale, 'aiSectionPrefix')}: ${currentSectionLabel}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setConfirmBeforeMutate((prev) => !prev)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium transition-colors shrink-0 ${
                      confirmBeforeMutate
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                        : 'bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]'
                    }`}
                    title={t(locale, 'aiConfirmActionsTitle')}
                  >
                    <ShieldCheck className="w-3 h-3" />
                    <span>{t(locale, 'aiConfirmActionsBtn')}</span>
                  </button>
                </div>
              )}

              {attachments.length > 0 && (
                <div className="flex flex-wrap gap-1.5 px-1">
                  {attachments.map((att, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#f5f5f7] dark:bg-[#2c2c2e] border border-[#d2d2d7]/70 dark:border-[#38383a] text-[11px] text-[#1d1d1f] dark:text-[#f5f5f7]"
                    >
                      {att.mimeType.startsWith('image/') ? (
                        <ImageIcon className="w-3 h-3 text-[#0071e3]" />
                      ) : att.mimeType.startsWith('audio/') ? (
                        <Mic className="w-3 h-3 text-rose-500" />
                      ) : (
                        <FileText className="w-3 h-3 text-amber-600" />
                      )}
                      <span className="truncate max-w-[130px]">{att.name}</span>
                      <button
                        type="button"
                        onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7]"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf,audio/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  void handleFilePick(e.target.files);
                  e.target.value = '';
                }}
              />

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSend();
                }}
                className={
                  isFullscreen
                    ? 'flex flex-col gap-2 bg-[#f5f5f7]/80 dark:bg-[#1c1c1e] border border-[#d2d2d7]/80 dark:border-[#38383a] focus-within:border-[#0071e3] focus-within:bg-white dark:focus-within:bg-[#1c1c1e] shadow-[0_6px_28px_rgba(0,0,0,0.04)] rounded-[22px] p-3 transition-all'
                    : 'flex items-end gap-1.5 bg-[#f5f5f7] dark:bg-[#2c2c2e] border border-[#d2d2d7]/80 dark:border-[#38383a] focus-within:border-[#0071e3] rounded-[16px] p-1.5 transition-colors'
                }
              >
                {isFullscreen ? (
                  <>
                    <textarea
                      ref={textareaRef}
                      rows={2}
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleSend();
                        }
                      }}
                      disabled={sending || (status !== null && !status.configured)}
                      placeholder={t(locale, 'aiInputPlaceholder')}
                      className="w-full bg-transparent resize-none max-h-40 text-[14.5px] text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] dark:placeholder:text-[#8e8e93] focus:outline-none px-1.5 py-0.5 leading-relaxed disabled:opacity-50"
                    />
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={sending || attachments.length >= 3}
                          onClick={() => fileInputRef.current?.click()}
                          title={t(locale, 'aiAttachTitle')}
                          className="h-8 w-8 rounded-full flex items-center justify-center text-[#6e6e73] dark:text-[#a1a1a6] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] hover:bg-black/5 dark:hover:bg-white/10 shrink-0 disabled:opacity-40 transition-colors"
                        >
                          <Paperclip className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={sending}
                          onClick={() => void toggleVoiceRecording()}
                          title={
                            recording
                              ? t(locale, 'aiStopRecordingTitle')
                              : t(locale, 'aiVoiceNoteTitle')
                          }
                          className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 transition-colors disabled:opacity-40 ${
                            recording
                              ? 'bg-rose-600 text-white animate-pulse'
                              : 'text-[#6e6e73] dark:text-[#a1a1a6] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] hover:bg-black/5 dark:hover:bg-white/10'
                          }`}
                        >
                          {recording ? <Square className="w-3 h-3 fill-current" /> : <Mic className="w-4 h-4" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmBeforeMutate((prev) => !prev)}
                          className={`ms-1 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-medium transition-colors shrink-0 ${
                            confirmBeforeMutate
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                              : 'bg-black/[0.04] text-[#6e6e73] dark:bg-white/[0.06] dark:text-[#a1a1a6]'
                          }`}
                          title={t(locale, 'aiConfirmActionsTitle')}
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>{t(locale, 'aiConfirmActionsBtn')}</span>
                        </button>
                      </div>
                      <button
                        type="submit"
                        disabled={
                          sending ||
                          (!input.trim() && attachments.length === 0) ||
                          (status !== null && !status.configured)
                        }
                        aria-label={t(locale, 'aiSendLabel')}
                        className="h-9 w-9 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white flex items-center justify-center shrink-0 disabled:opacity-40 transition-colors"
                      >
                        {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUp className="w-4 h-4" />}
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={sending || attachments.length >= 3}
                      onClick={() => fileInputRef.current?.click()}
                      title={t(locale, 'aiAttachTitle')}
                      className="h-8 w-8 rounded-full flex items-center justify-center text-[#6e6e73] dark:text-[#a1a1a6] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] hover:bg-black/5 dark:hover:bg-white/10 shrink-0 disabled:opacity-40 transition-colors"
                    >
                      <Paperclip className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={sending}
                      onClick={() => void toggleVoiceRecording()}
                      title={
                        recording
                          ? t(locale, 'aiStopRecordingTitle')
                          : t(locale, 'aiVoiceNoteTitle')
                      }
                      className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 transition-colors disabled:opacity-40 ${
                        recording
                          ? 'bg-rose-600 text-white animate-pulse'
                          : 'text-[#6e6e73] dark:text-[#a1a1a6] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] hover:bg-black/5 dark:hover:bg-white/10'
                      }`}
                    >
                      {recording ? <Square className="w-3 h-3 fill-current" /> : <Mic className="w-4 h-4" />}
                    </button>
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
                      placeholder={t(locale, 'aiInputPlaceholder')}
                      className="flex-1 bg-transparent resize-none max-h-28 text-[13px] text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] dark:placeholder:text-[#8e8e93] focus:outline-none px-1 py-1 leading-relaxed disabled:opacity-50"
                    />
                    <button
                      type="submit"
                      disabled={
                        sending ||
                        (!input.trim() && attachments.length === 0) ||
                        (status !== null && !status.configured)
                      }
                      aria-label={t(locale, 'aiSendLabel')}
                      className="h-8 w-8 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white flex items-center justify-center shrink-0 disabled:opacity-40 transition-colors"
                    >
                      {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowUp className="w-4 h-4" />}
                    </button>
                  </>
                )}
              </form>
            </div>
          </div>
        </>
      )}
    </>
  );

  if (isFullscreen) {
    return (
      <section className="flex-1 min-w-0 h-[calc(100dvh-116px-env(safe-area-inset-bottom,0px))] lg:h-[calc(100vh-56px)] flex bg-white dark:bg-[#161618] overflow-hidden">
        {/* Desktop Persistent Thread History Rail (ChatGPT / Gemini style) */}
        {!isDesktopOfflineProGate && (
          <aside className="hidden lg:flex flex-col w-[264px] xl:w-[280px] shrink-0 bg-[#f9f9fb] dark:bg-[#1c1c1e] border-e border-[#e5e5ea] dark:border-[#2c2c2e]">
            <div className="p-3 border-b border-[#e5e5ea]/80 dark:border-[#2c2c2e]">
              <button
                type="button"
                onClick={handleNewChat}
                className="w-full h-9 px-3 rounded-[10px] bg-white dark:bg-[#2c2c2e] border border-[#d2d2d7]/80 dark:border-[#38383a] hover:border-[#86868b] dark:hover:border-[#636366] text-[13px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7] inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>{t(locale, 'aiNewChat')}</span>
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-2.5 py-3 space-y-1">
              <div className="px-2 pb-1 text-[11px] font-medium text-[#86868b] dark:text-[#8e8e93]">
                {t(locale, 'aiThreadsTitle')}
              </div>
              {threadsLoading && threads.length === 0 ? (
                <div className="py-8 flex justify-center">
                  <Loader2 className="w-4 h-4 animate-spin text-[#0071e3]" />
                </div>
              ) : threads.length === 0 ? (
                <div className="px-2 py-6 text-[12px] text-[#86868b] dark:text-[#8e8e93] leading-relaxed">
                  {t(locale, 'aiNoThreads')}
                </div>
              ) : (
                threads.map((th) => {
                  const isActiveThread = th.id === threadId && panelMode === 'chat';
                  return (
                    <div
                      key={th.id}
                      className={`group flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-[10px] border transition-colors ${
                        isActiveThread
                          ? 'bg-white dark:bg-[#2c2c2e] border-[#d2d2d7]/80 dark:border-[#48484a] shadow-2xs'
                          : 'border-transparent hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void handleLoadThread(th.id)}
                        className="flex-1 min-w-0 flex items-center gap-2 text-start"
                      >
                        <MessageSquare className="w-3.5 h-3.5 text-[#86868b] dark:text-[#8e8e93] shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="text-[12.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                            {th.title}
                          </div>
                          {th.entityLabel && (
                            <div className="text-[11px] text-[#0071e3] dark:text-[#2997ff] truncate">
                              {th.entityLabel}
                            </div>
                          )}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteThread(th.id)}
                        aria-label={t(locale, 'delete')}
                        className="h-6 w-6 rounded-full opacity-0 group-hover:opacity-100 focus:opacity-100 flex items-center justify-center text-[#86868b] hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition-all shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <div className="p-2.5 border-t border-[#e5e5ea]/80 dark:border-[#2c2c2e]">
              <button
                type="button"
                onClick={() =>
                  panelMode === 'memory' ? setPanelMode('chat') : void openMemoryPanel()
                }
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-[10px] text-[12.5px] font-medium transition-colors ${
                  panelMode === 'memory'
                    ? 'bg-[#0071e3]/10 dark:bg-[#2997ff]/15 text-[#0071e3] dark:text-[#2997ff]'
                    : 'text-[#424245] dark:text-[#d1d1d6] hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                }`}
              >
                <BookOpen className="w-4 h-4 shrink-0" />
                <span className="truncate">{t(locale, 'aiMemoryTitle')}</span>
              </button>
            </div>
          </aside>
        )}

        {/* Main Centered Conversational Column */}
        <div className="flex-1 min-w-0 flex flex-col bg-white dark:bg-[#161618]">
          {panelBody}
        </div>
      </section>
    );
  }

  return (
    <>
      <aside className="hidden lg:flex flex-col w-[360px] xl:w-[390px] shrink-0 h-[calc(100vh-56px)] sticky top-[56px] z-30 bg-white dark:bg-[#1c1c1e] border-s border-[#d2d2d7]/70 dark:border-[#38383a]/80">
        {panelBody}
      </aside>

      <div className="fixed inset-0 z-50 lg:hidden flex justify-end">
        <button
          type="button"
          aria-label={t(locale, 'close')}
          onClick={onClose}
          className="flex-1 bg-black/45 backdrop-blur-[2px]"
        />
        <div className="w-[92vw] max-w-[390px] h-full bg-white dark:bg-[#1c1c1e] border-s border-[#d2d2d7]/70 dark:border-[#38383a]/80 flex flex-col shadow-2xl pb-safe">
          {panelBody}
        </div>
      </div>
    </>
  );
}