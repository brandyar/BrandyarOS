import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  Clock,
  FolderKanban,
  ListChecks,
  Mail,
  MessageSquare,
  Pencil,
  Phone,
  Play,
  Plus,
  Repeat,
  Send,
  Square,
  Trash2,
  User,
  Video,
  X,
} from 'lucide-react';
import { formatDate, formatNumber, pickText } from '../../lib/format';
import { t } from '../../lib/i18n';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type {
  TaskPriority,
  TaskStatus,
  WorkspaceTask,
  WorkspaceTaskEntityType,
} from '../../types/os';

interface TaskDetailDrawerProps {
  task: WorkspaceTask;
  todayIso: string;
  canWrite: boolean;
  canDelete: boolean;
  onClose: () => void;
  onStatusChange: (task: WorkspaceTask, status: TaskStatus) => Promise<void>;
  onPriorityChange: (
    task: WorkspaceTask,
    priority: TaskPriority,
  ) => Promise<void>;
  onEdit?: (task: WorkspaceTask) => void;
  onCompleteWithFollowUp?: (task: WorkspaceTask) => void;
  onDelete: (task: WorkspaceTask) => Promise<void>;
  onJumpEntity?: (task: WorkspaceTask) => void;
}

function formatDurationShort(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function extractIsoDate(iso?: string): string | undefined {
  if (!iso) return undefined;
  if (/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso.slice(0, 10);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return undefined;
  return d.toISOString().slice(0, 10);
}

export function TaskDetailDrawer({
  task,
  todayIso,
  canWrite,
  canDelete,
  onClose,
  onStatusChange,
  onPriorityChange,
  onEdit,
  onCompleteWithFollowUp,
  onDelete,
  onJumpEntity,
}: TaskDetailDrawerProps) {
  const {
    state,
    user,
    hasPermission,
    createTaskSubtask,
    toggleTaskSubtask,
    deleteTaskSubtask,
    createWorkspaceTaskComment,
    deleteWorkspaceTaskComment,
    startTimer,
    stopTimer,
  } = useWorkspace();

  const { locale, calendar: workspaceCalendar } = state.config;
  const isFa = locale === 'fa';
  const canWriteProjects = hasPermission('projects:write');

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [subtaskDraft, setSubtaskDraft] = useState('');
  const [addingSubtask, setAddingSubtask] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');
  const [addingComment, setAddingComment] = useState(false);
  const [timerBusy, setTimerBusy] = useState(false);

  // Reset transient state when switching selected task
  useEffect(() => {
    setConfirmDelete(false);
    setSubtaskDraft('');
    setCommentDraft('');
  }, [task.id]);

  // Close on Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const teamOwnerById = new Map(
    (state.teamOwners ?? []).map((o) => [o.userId, o]),
  );

  const linkedProject =
    task.entityType === 'project' && task.entityId
      ? state.projects.find((p) => p.id === task.entityId)
      : undefined;

  const resolvedEntityLabel = (() => {
    if (task.entityLabel) return task.entityLabel;
    if (!task.entityId) return undefined;
    if (task.entityType === 'project' && linkedProject) {
      return `${linkedProject.code} · ${pickText(linkedProject.title, locale)}`;
    }
    if (task.entityType === 'party') {
      const p = state.parties.find((x) => x.id === task.entityId);
      return p ? pickText(p.name, locale) : undefined;
    }
    if (task.entityType === 'deal') {
      const d = state.deals.find((x) => x.id === task.entityId);
      return d ? pickText(d.title, locale) : undefined;
    }
    if (task.entityType === 'invoice') {
      return state.invoices.find((x) => x.id === task.entityId)?.number;
    }
    if (task.entityType === 'order') {
      return state.orders.find((x) => x.id === task.entityId)?.number;
    }
    return undefined;
  })();

  const dueIsoDate = extractIsoDate(task.dueAt);
  const isOverdue = Boolean(
    task.status !== 'done' && dueIsoDate && dueIsoDate < todayIso,
  );
  const isToday = Boolean(task.status !== 'done' && dueIsoDate === todayIso);

  const typeMeta = (() => {
    switch (task.taskType) {
      case 'call':
        return {
          label: isFa ? 'تماس تلفنی' : 'Phone Call',
          Icon: Phone,
          cls: 'bg-sky-50 text-sky-700 border-sky-200/70 dark:bg-sky-500/15 dark:text-sky-400 dark:border-sky-500/30',
        };
      case 'meeting':
        return {
          label: isFa ? 'جلسه' : 'Meeting',
          Icon: Video,
          cls: 'bg-violet-50 text-violet-700 border-violet-200/70 dark:bg-violet-500/15 dark:text-violet-400 dark:border-violet-500/30',
        };
      case 'followup':
        return {
          label: isFa ? 'پیگیری' : 'Follow-up',
          Icon: Repeat,
          cls: 'bg-amber-50 text-amber-800 border-amber-200/70 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
        };
      case 'email':
        return {
          label: isFa ? 'ایمیل / پیام' : 'Email / Message',
          Icon: Mail,
          cls: 'bg-indigo-50 text-indigo-700 border-indigo-200/70 dark:bg-indigo-500/15 dark:text-indigo-400 dark:border-indigo-500/30',
        };
      default:
        return {
          label: isFa ? 'وظیفه' : 'Task',
          Icon: CheckCircle2,
          cls: 'bg-[#f5f5f7] text-[#424245] border-[#d2d2d7]/70 dark:bg-[#2c2c2e] dark:text-[#d1d1d6] dark:border-[#38383a]/70',
        };
    }
  })();
  const TypeIcon = typeMeta.Icon;

  const entityTypeLabel = (et: WorkspaceTaskEntityType) => {
    switch (et) {
      case 'party':
        return isFa ? 'مشتری / سرنخ' : 'Customer / Lead';
      case 'deal':
        return isFa ? 'معامله' : 'Deal';
      case 'project':
        return isFa ? 'پروژه' : 'Project';
      case 'contract':
        return isFa ? 'قرارداد' : 'Contract';
      case 'invoice':
        return isFa ? 'فاکتور' : 'Invoice';
      case 'order':
        return isFa ? 'سفارش فروش' : 'Sales Order';
      default:
        return isFa ? 'عمومی' : 'General';
    }
  };

  const loggedMinutes = state.timeEntries
    .filter((te) => te.taskId === task.id)
    .reduce((sum, te) => sum + te.durationMinutes, 0);

  const runningTimerForThisTask = state.timeEntries.find(
    (te) =>
      te.taskId === task.id &&
      !te.endedAt &&
      (!user || !te.userId || te.userId === user.id),
  );

  const creatorName =
    task.createdByUserId && teamOwnerById.get(task.createdByUserId)?.fullName;

  const handleToggleTimer = async () => {
    if (!linkedProject || !canWriteProjects) return;
    setTimerBusy(true);
    try {
      if (runningTimerForThisTask) {
        await stopTimer(runningTimerForThisTask.id);
      } else {
        await startTimer({
          projectId: linkedProject.id,
          taskId: task.id,
          description: task.title,
          billable: true,
        });
      }
    } finally {
      setTimerBusy(false);
    }
  };

  const handleAddSubtask = async (e: FormEvent) => {
    e.preventDefault();
    const title = subtaskDraft.trim();
    if (!title || !canWrite) return;
    setAddingSubtask(true);
    const ok = await createTaskSubtask(task.id, title);
    setAddingSubtask(false);
    if (ok) setSubtaskDraft('');
  };

  const handleAddComment = async (e: FormEvent) => {
    e.preventDefault();
    const content = commentDraft.trim();
    if (!content || !canWrite) return;
    setAddingComment(true);
    const ok = await createWorkspaceTaskComment(task.id, content);
    setAddingComment(false);
    if (ok) setCommentDraft('');
  };

  const handleConfirmDelete = async () => {
    setDeleting(true);
    await onDelete(task);
    setDeleting(false);
    onClose();
  };

  const subtasks = task.subtasks ?? [];
  const completedSubtasks = subtasks.filter((s) => s.completed).length;
  const comments = task.comments ?? [];
  const estimatedMinutes = task.estimatedMinutes ?? 0;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/30 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={isFa ? 'جزئیات وظیفه' : 'Task Details'}
        className="w-full max-w-[460px] bg-white h-full border-s border-[#d2d2d7] shadow-2xl flex flex-col dark:bg-[#1c1c1e] dark:border-[#38383a]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-5 border-b border-[#e5e5ea] flex items-start justify-between gap-3 shrink-0 dark:border-[#2c2c2e]">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-medium rounded-full border ${typeMeta.cls}`}
              >
                <TypeIcon className="w-3 h-3" />
                {typeMeta.label}
              </span>
              {linkedProject && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-medium rounded-full bg-purple-50 text-purple-700 border border-purple-200/70 dark:bg-purple-500/15 dark:text-purple-400 dark:border-purple-500/30">
                  <FolderKanban className="w-3 h-3" />
                  <span className="font-mono">{linkedProject.code}</span>
                </span>
              )}
              {isOverdue && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-medium rounded-full bg-rose-50 text-rose-700 border border-rose-200/80 dark:bg-rose-500/15 dark:text-rose-400 dark:border-rose-500/30">
                  {isFa ? 'معوق' : 'Overdue'}
                </span>
              )}
            </div>
            <h2
              className={`font-display text-[19px] font-semibold tracking-tight leading-snug break-words ${
                task.status === 'done'
                  ? 'line-through text-[#86868b] dark:text-[#8e8e93]'
                  : 'text-[#1d1d1f] dark:text-[#f5f5f7]'
              }`}
            >
              {task.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t(locale, 'close')}
            className="w-8 h-8 rounded-full bg-[#f5f5f7] hover:bg-[#e5e5ea] dark:hover:bg-[#3a3a3c] text-[#6e6e73] hover:text-[#1d1d1f] flex items-center justify-center shrink-0 transition-colors dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Interactive Status Selector */}
          <div className="space-y-1.5">
            <div className="text-[11.5px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
              {isFa ? 'وضعیت وظیفه' : 'Status'}
            </div>
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#f5f5f7] rounded-[14px] dark:bg-[#2c2c2e]">
              {(
                [
                  { key: 'todo', label: isFa ? 'برای انجام' : 'To Do' },
                  {
                    key: 'in_progress',
                    label: isFa ? 'در حال انجام' : 'In Progress',
                  },
                  { key: 'done', label: isFa ? 'انجام‌شده' : 'Done' },
                ] as Array<{ key: TaskStatus; label: string }>
              ).map((st) => {
                const active = task.status === st.key;
                return (
                  <button
                    key={st.key}
                    type="button"
                    disabled={!canWrite}
                    onClick={() => void onStatusChange(task, st.key)}
                    className={`py-2 px-2.5 text-[12px] font-medium rounded-[10px] transition-all disabled:cursor-default ${
                      active
                        ? st.key === 'done'
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : st.key === 'in_progress'
                            ? 'bg-[#0071e3] text-white shadow-xs'
                            : 'bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                        : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                    }`}
                  >
                    {st.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interactive Priority Selector */}
          <div className="space-y-1.5">
            <div className="text-[11.5px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
              {isFa ? 'اولویت' : 'Priority'}
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  {
                    key: 'low',
                    label: isFa ? 'کم' : 'Low',
                    dot: 'bg-[#86868b]',
                  },
                  {
                    key: 'medium',
                    label: isFa ? 'متوسط' : 'Medium',
                    dot: 'bg-[#0071e3]',
                  },
                  {
                    key: 'high',
                    label: isFa ? 'بالا' : 'High',
                    dot: 'bg-amber-500',
                  },
                  {
                    key: 'urgent',
                    label: isFa ? 'فوری' : 'Urgent',
                    dot: 'bg-rose-500',
                  },
                ] as Array<{ key: TaskPriority; label: string; dot: string }>
              ).map((prio) => {
                const active = task.priority === prio.key;
                return (
                  <button
                    key={prio.key}
                    type="button"
                    disabled={!canWrite}
                    onClick={() => void onPriorityChange(task, prio.key)}
                    className={`py-1.5 px-2 text-[12px] font-medium rounded-full border inline-flex items-center justify-center gap-1.5 transition-colors disabled:cursor-default ${
                      active
                        ? 'bg-[#1d1d1f] text-white border-[#1d1d1f] dark:bg-[#f5f5f7] dark:text-[#1d1d1f] dark:border-[#f5f5f7]'
                        : 'bg-white text-[#424245] border-[#d2d2d7]/80 hover:border-[#86868b] dark:bg-[#1c1c1e] dark:text-[#d1d1d6] dark:border-[#38383a]/80 dark:hover:border-[#636366]'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-white dark:bg-[#1c1c1e]' : prio.dot}`}
                    />
                    {prio.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Structured Metadata Card */}
          <div className="bg-[#f5f5f7]/70 border border-[#e5e5ea] rounded-[16px] p-4 space-y-3 text-[13px] dark:bg-[#2c2c2e]/70 dark:border-[#2c2c2e]">
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 text-[#6e6e73] dark:text-[#a1a1a6]">
                <CalendarIcon className="w-3.5 h-3.5" />
                {isFa ? 'تاریخ سررسید' : 'Due Date'}
              </span>
              <span
                className={`font-medium tabular-nums ${
                  isOverdue
                    ? 'text-rose-600 dark:text-rose-400'
                    : isToday
                      ? 'text-[#0071e3] dark:text-[#2997ff]'
                      : 'text-[#1d1d1f] dark:text-[#f5f5f7]'
                }`}
              >
                {task.dueAt
                  ? `${isToday ? (isFa ? 'امروز · ' : 'Today · ') : ''}${formatDate(task.dueAt, workspaceCalendar, locale)}`
                  : isFa
                    ? 'تعیین نشده'
                    : 'No due date'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 text-[#6e6e73] dark:text-[#a1a1a6]">
                <User className="w-3.5 h-3.5" />
                {isFa ? 'مسئول انجام' : 'Assignee'}
              </span>
              <span className="font-medium text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                {task.assigneeName || (isFa ? 'تعیین نشده' : 'Unassigned')}
              </span>
            </div>

            {creatorName && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-[#6e6e73] dark:text-[#a1a1a6]">
                  {isFa ? 'ایجادکننده' : 'Created By'}
                </span>
                <span className="text-[#424245] truncate dark:text-[#d1d1d6]">{creatorName}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-3">
              <span className="text-[#6e6e73] dark:text-[#a1a1a6]">
                {isFa ? 'بخش مرتبط' : 'Linked Section'}
              </span>
              {resolvedEntityLabel && onJumpEntity ? (
                <button
                  type="button"
                  onClick={() => {
                    onJumpEntity(task);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1 text-[#0066cc] hover:underline font-medium truncate max-w-[230px] dark:text-[#2997ff]"
                >
                  <span className="truncate">{resolvedEntityLabel}</span>
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                </button>
              ) : (
                <span className="text-[#424245] truncate max-w-[230px] dark:text-[#d1d1d6]">
                  {resolvedEntityLabel || entityTypeLabel(task.entityType)}
                </span>
              )}
            </div>

            {(linkedProject || loggedMinutes > 0 || estimatedMinutes > 0) && (
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#e5e5ea] dark:border-[#2c2c2e]">
                <span className="inline-flex items-center gap-1.5 text-[#6e6e73] dark:text-[#a1a1a6]">
                  <Clock className="w-3.5 h-3.5" />
                  {isFa ? 'زمان ثبت‌شده / برآورد' : 'Logged / Estimated'}
                </span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[12.5px] font-medium text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                    {formatDurationShort(loggedMinutes)}
                    {estimatedMinutes > 0
                      ? ` / ${formatDurationShort(estimatedMinutes)}`
                      : ''}
                  </span>
                  {linkedProject && canWriteProjects && (
                    <button
                      type="button"
                      disabled={timerBusy}
                      onClick={() => void handleToggleTimer()}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-full transition-colors disabled:opacity-50 ${
                        runningTimerForThisTask
                          ? 'bg-rose-600 text-white hover:bg-rose-700'
                          : 'bg-[#0071e3]/10 text-[#0066cc] hover:bg-[#0071e3]/20 dark:text-[#2997ff]'
                      }`}
                    >
                      {runningTimerForThisTask ? (
                        <>
                          <Square className="w-2.5 h-2.5 fill-current" />
                          {isFa ? 'توقف' : 'Stop'}
                        </>
                      ) : (
                        <>
                          <Play className="w-2.5 h-2.5 fill-current" />
                          {isFa ? 'تایمر' : 'Timer'}
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            )}

            {task.createdAt && (
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#e5e5ea] text-[12px] dark:border-[#2c2c2e]">
                <span className="text-[#86868b] dark:text-[#8e8e93]">
                  {isFa ? 'تاریخ ثبت' : 'Created'}
                </span>
                <span className="tabular-nums text-[#6e6e73] dark:text-[#a1a1a6]">
                  {formatDate(task.createdAt, workspaceCalendar, locale)}
                </span>
              </div>
            )}

            {task.completedAt && (
              <div className="flex items-center justify-between gap-3 text-[12px]">
                <span className="text-[#86868b] dark:text-[#8e8e93]">
                  {isFa ? 'تاریخ تکمیل' : 'Completed'}
                </span>
                <span className="tabular-nums text-emerald-700 font-medium dark:text-emerald-400">
                  {formatDate(task.completedAt, workspaceCalendar, locale)}
                </span>
              </div>
            )}
          </div>

          {/* Description */}
          {task.description && (
            <div className="space-y-1.5">
              <div className="text-[11.5px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                {isFa ? 'توضیحات' : 'Description'}
              </div>
              <div className="p-3.5 rounded-[14px] bg-[#fbfbfd] border border-[#e5e5ea] text-[13px] text-[#1d1d1f] leading-relaxed whitespace-pre-wrap dark:bg-[#161618] dark:border-[#2c2c2e] dark:text-[#f5f5f7]">
                {task.description}
              </div>
            </div>
          )}

          {/* Outcome Note */}
          {task.outcomeNote && (
            <div className="space-y-1.5">
              <div className="text-[11.5px] font-medium text-emerald-700 dark:text-emerald-400">
                {isFa ? 'نتیجه اقدام' : 'Outcome Note'}
              </div>
              <div className="p-3.5 rounded-[14px] bg-emerald-50/70 border border-emerald-200/70 text-[13px] text-emerald-950 leading-relaxed whitespace-pre-wrap dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300">
                {task.outcomeNote}
              </div>
            </div>
          )}

          {/* Unified Subtasks (Available on EVERY Task) */}
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                <ListChecks className="w-4 h-4 text-[#0071e3] dark:text-[#2997ff]" />
                {isFa ? 'زیرمجموعه وظایف (چک‌لیست)' : 'Subtasks'}
              </span>
              <span className="text-[11.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                {formatNumber(completedSubtasks, locale)}/
                {formatNumber(subtasks.length, locale)}
              </span>
            </div>

            {subtasks.length > 0 && (
              <div className="space-y-1.5">
                {subtasks.map((sub) => (
                  <div
                    key={sub.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-[12px] bg-[#f5f5f7]/70 border border-[#e5e5ea]/80 dark:bg-[#2c2c2e]/70 dark:border-[#2c2c2e]/80"
                  >
                    <button
                      type="button"
                      disabled={!canWrite}
                      onClick={() => void toggleTaskSubtask(sub.id, !sub.completed)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-start"
                    >
                      <span
                        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                          sub.completed
                            ? 'bg-emerald-500 border-emerald-500 text-white'
                            : 'border-[#c7c7cc] bg-white dark:bg-[#1c1c1e]'
                        }`}
                      >
                        {sub.completed && <Check className="w-2.5 h-2.5" />}
                      </span>
                      <span
                        className={`text-[13px] truncate ${
                          sub.completed
                            ? 'line-through text-[#86868b] dark:text-[#8e8e93]'
                            : 'text-[#1d1d1f] dark:text-[#f5f5f7]'
                        }`}
                      >
                        {sub.title}
                      </span>
                    </button>
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => void deleteTaskSubtask(sub.id)}
                        className="p-1 text-[#86868b] hover:text-rose-600 transition-colors shrink-0 dark:text-[#8e8e93] dark:hover:text-rose-300"
                        aria-label={t(locale, 'remove')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {canWrite && (
              <form
                onSubmit={handleAddSubtask}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={subtaskDraft}
                  onChange={(e) => setSubtaskDraft(e.target.value)}
                  placeholder={
                    isFa ? 'افزودن زیرمجموعه جدید...' : 'Add subtask...'
                  }
                  className="flex-1 px-3.5 py-2 text-[12.5px] bg-[#f5f5f7]/80 border border-[#d2d2d7] rounded-full focus:outline-none focus:bg-white focus:border-[#0071e3] dark:bg-[#2c2c2e]/80 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
                <button
                  type="submit"
                  disabled={addingSubtask || !subtaskDraft.trim()}
                  className="w-8 h-8 rounded-full bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-50 text-white flex items-center justify-center shrink-0 transition-colors"
                  aria-label={isFa ? 'افزودن' : 'Add'}
                >
                  <Plus className="w-4 h-4" />
                </button>
              </form>
            )}
          </div>

          {/* Unified Comments (Available on EVERY Task) */}
          <div className="space-y-2.5 pt-2 border-t border-[#f0f0f5]">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                <MessageSquare className="w-4 h-4 text-[#0071e3] dark:text-[#2997ff]" />
                {isFa ? 'یادداشت‌ها و نظرات' : 'Comments'}
              </span>
              <span className="text-[11.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                {formatNumber(comments.length, locale)}
              </span>
            </div>

            {comments.length === 0 ? (
              <p className="text-[12px] text-[#86868b] dark:text-[#8e8e93]">
                {isFa ? 'هنوز نظری ثبت نشده است.' : 'No comments yet.'}
              </p>
            ) : (
              <div className="space-y-2">
                {comments.map((cm) => (
                  <div
                    key={cm.id}
                    className="p-3 rounded-[14px] bg-[#f5f5f7]/70 border border-[#e5e5ea]/70 space-y-1 dark:bg-[#2c2c2e]/70 dark:border-[#2c2c2e]/70"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      <span className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {cm.authorName}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="tabular-nums">
                          {formatDate(
                            cm.createdAt,
                            workspaceCalendar,
                            locale,
                            true,
                          )}
                        </span>
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() =>
                              void deleteWorkspaceTaskComment(task.id, cm.id)
                            }
                            className="text-[#86868b] hover:text-rose-600 p-0.5 dark:text-[#8e8e93] dark:hover:text-rose-300"
                            aria-label={t(locale, 'remove')}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-[12.5px] text-[#1d1d1f] leading-relaxed whitespace-pre-wrap dark:text-[#f5f5f7]">
                      {cm.content}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {canWrite && (
              <form
                onSubmit={handleAddComment}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={commentDraft}
                  onChange={(e) => setCommentDraft(e.target.value)}
                  placeholder={
                    isFa ? 'نوشتن نظر جدید...' : 'Write a comment...'
                  }
                  className="flex-1 px-3.5 py-2 text-[12.5px] bg-[#f5f5f7]/80 border border-[#d2d2d7] rounded-full focus:outline-none focus:bg-white focus:border-[#0071e3] dark:bg-[#2c2c2e]/80 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
                <button
                  type="submit"
                  disabled={addingComment || !commentDraft.trim()}
                  className="w-8 h-8 rounded-full bg-[#1d1d1f] hover:bg-[#3a3a3c] disabled:opacity-50 text-white flex items-center justify-center shrink-0 transition-colors dark:bg-[#f5f5f7] dark:hover:bg-white dark:text-[#1d1d1f]"
                  aria-label={isFa ? 'ارسال' : 'Send'}
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Sticky Footer Actions */}
        {(canWrite || canDelete) && (
          <div className="px-6 py-4 border-t border-[#e5e5ea] bg-[#fbfbfd] flex flex-wrap items-center justify-between gap-2 shrink-0 dark:border-[#2c2c2e] dark:bg-[#161618]">
            <div className="flex flex-wrap items-center gap-2">
              {onCompleteWithFollowUp && task.status !== 'done' && canWrite && (
                <button
                  type="button"
                  onClick={() => onCompleteWithFollowUp(task)}
                  className="px-3.5 py-2 text-[12px] font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-full inline-flex items-center gap-1.5 transition-colors"
                >
                  <Repeat className="w-3.5 h-3.5" />
                  {isFa ? 'تکمیل و پیگیری بعدی' : 'Complete & Next'}
                </button>
              )}
              {onEdit && canWrite && (
                <button
                  type="button"
                  onClick={() => onEdit(task)}
                  className="px-3.5 py-2 text-[12px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] hover:bg-[#f5f5f7] rounded-full inline-flex items-center gap-1.5 transition-colors dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:bg-[#2c2c2e]"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  {isFa ? 'ویرایش' : 'Edit'}
                </button>
              )}
            </div>

            {canDelete &&
              (confirmDelete ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => void handleConfirmDelete()}
                    className="px-3 py-1.5 text-[12px] font-medium text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 rounded-full transition-colors"
                  >
                    {isFa ? 'تأیید حذف' : 'Confirm Delete'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-2.5 py-1.5 text-[12px] text-[#6e6e73] hover:text-[#1d1d1f] rounded-full dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                  >
                    {t(locale, 'cancel')}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="px-3 py-2 text-[12px] font-medium text-rose-600 hover:bg-rose-50 rounded-full inline-flex items-center gap-1 transition-colors dark:text-rose-400 dark:hover:bg-rose-500/15"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {isFa ? 'حذف' : 'Delete'}
                </button>
              ))}
          </div>
        )}
      </aside>
    </div>
  );
}
