import {
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  Clock,
  Download,
  FileText,
  ListChecks,
  MessageSquare,
  Play,
  Plus,
  Search,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { usePaginatedQuery } from '../../hooks/usePaginatedQuery';
import { usePersistedViewMode } from '../../hooks/usePersistedViewMode';
import { downloadCsvRows } from '../../lib/exportCsv';
import {
  currencyInputToUsd,
  formatDate,
  formatMoney,
  formatNumber,
  pickText,
} from '../../lib/format';
import { t, tTaskPriority } from '../../lib/i18n';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type {
  Party,
  Project,
  ProjectTask,
  TaskPriority,
  TaskStatus,
  TimeEntry,
} from '../../types/os';
import { DatePicker } from '../ui/DatePicker';
import { PaginationBar } from '../ui/PaginationBar';
import { SearchableSelect } from '../ui/SearchableSelect';
import { ViewModeSwitcher } from '../ui/ViewModeSwitcher';
import type { ProjectsTab } from '../../lib/navigation';

interface ProjectsViewProps {
  activeTab?: ProjectsTab;
  onTabChange?: (tab: ProjectsTab) => void;
  newProjectModalOpen: boolean;
  onCloseNewProjectModal: () => void;
}

type TrackerMode = 'live' | 'manual';

const KANBAN_COLUMNS: TaskStatus[] = ['todo', 'in_progress', 'done'];
const PRIORITIES: TaskPriority[] = ['low', 'medium', 'high', 'urgent'];

const PILL_INPUT =
  'w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:outline-none focus:bg-white focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors';
const PILL_SELECT =
  'w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:outline-none focus:bg-white focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors';
const ROUNDED_TEXTAREA =
  'w-full px-4 py-2.5 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[18px] focus:outline-none focus:bg-white focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors resize-none';

function formatElapsedHms(startedAtIso: string, nowMs: number): string {
  const diffSec = Math.max(
    0,
    Math.floor((nowMs - new Date(startedAtIso).getTime()) / 1000),
  );
  const h = Math.floor(diffSec / 3600);
  const m = Math.floor((diffSec % 3600) / 60);
  const s = diffSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatDurationShort(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function priorityColorClass(priority: TaskPriority): string {
  switch (priority) {
    case 'urgent':
      return 'text-rose-600 font-semibold';
    case 'high':
      return 'text-amber-700 font-medium';
    case 'medium':
      return 'text-[#0066cc] font-medium';
    case 'low':
    default:
      return 'text-[#6e6e73]';
  }
}

function nextTaskStatus(status: TaskStatus): TaskStatus {
  if (status === 'todo') return 'in_progress';
  if (status === 'in_progress') return 'done';
  return 'todo';
}

export function ProjectsView({
  activeTab: controlledTab,
  onTabChange,
  newProjectModalOpen,
  onCloseNewProjectModal,
}: ProjectsViewProps) {
  const {
    state,
    user,
    hasPermission,
    isModuleEnabled,
    createProject,
    createTask,
    updateTask,
    deleteTask,
    createSubtask,
    toggleSubtask,
    deleteSubtask,
    startTimer,
    stopTimer,
    logManualTime,
    deleteTimeEntry,
    invoiceProjectTime,
    completeProject,
    addTaskComment,
    deleteTaskComment,
  } = useWorkspace();

  const { locale, calendar, currency } = state.config;
  const canWrite = hasPermission('projects:write');
  const canInvoice =
    hasPermission('projects:write') &&
    hasPermission('sales:confirm') &&
    isModuleEnabled('finance');

  const [localTab, setLocalTab] = useState<ProjectsTab>('kanban');
  const activeTab = controlledTab ?? localTab;
  const setActiveTab = (next: ProjectsTab) => {
    setLocalTab(next);
    onTabChange?.(next);
  };
  const [selectedProjectFilter, setSelectedProjectFilter] =
    useState<string>('all');
  const [listDisplayMode, setListDisplayMode] = usePersistedViewMode(
    'projects_list',
    'table',
  );
  const [timePage, setTimePage] = useState(1);
  const [timePageSize, setTimePageSize] = useState(10);
  const [timeQuery, setTimeQuery] = useState('');

  const timeEntriesQuery = usePaginatedQuery<TimeEntry>({
    resource: 'time_entries',
    page: timePage,
    pageSize: timePageSize,
    q: timeQuery,
    filters: { projectId: selectedProjectFilter },
    enabled: activeTab === 'time',
    initialItems: state.timeEntries,
  });

  const [expandedTasks, setExpandedTasks] = useState<Record<string, boolean>>(
    {},
  );
  const [subtaskDrafts, setSubtaskDrafts] = useState<Record<string, string>>(
    {},
  );
  const [draggingTask, setDraggingTask] = useState<{
    projectId: string;
    taskId: string;
  } | null>(null);
  const [dragOverCol, setDragOverCol] = useState<TaskStatus | null>(null);

  // Live ticking clock only while a timer is running
  const activeTimer = useMemo(
    () => state.timeEntries.find((te) => !te.endedAt) ?? null,
    [state.timeEntries],
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!activeTimer) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [activeTimer]);

  // New Project modal state
  const defaultRateForCurrency =
    currency === 'IRT' ? '4500000' : currency === 'EUR' ? '80' : '85';
  const [prjPartyId, setPrjPartyId] = useState(state.parties[0]?.id ?? '');
  const [prjTitle, setPrjTitle] = useState('');
  const [prjDesc, setPrjDesc] = useState('');
  const [prjRateInput, setPrjRateInput] = useState(defaultRateForCurrency);
  const [prjSubmitting, setPrjSubmitting] = useState(false);

  useEffect(() => {
    if (newProjectModalOpen) {
      if (!prjPartyId && state.parties[0]) {
        setPrjPartyId(state.parties[0].id);
      }
      setPrjRateInput(
        currency === 'IRT' ? '4500000' : currency === 'EUR' ? '80' : '85',
      );
    }
  }, [newProjectModalOpen, state.parties, prjPartyId, currency]);

  // New Task modal state
  const [newTaskModalOpen, setNewTaskModalOpen] = useState(false);
  const [taskProjectId, setTaskProjectId] = useState(
    state.projects[0]?.id ?? '',
  );
  const [taskTitle, setTaskTitle] = useState('');
  const [taskAssignee, setTaskAssignee] = useState(user?.fullName ?? '');
  const [taskStatus, setTaskStatus] = useState<TaskStatus>('todo');
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('medium');
  const [taskEstimateHours, setTaskEstimateHours] = useState('2');
  const [taskDueDate, setTaskDueDate] = useState('');
  const [taskSubmitting, setTaskSubmitting] = useState(false);

  // Time Tracking panel state
  const [trackerMode, setTrackerMode] = useState<TrackerMode>('live');
  const [trackerProjectId, setTrackerProjectId] = useState(
    state.projects[0]?.id ?? '',
  );
  const [trackerTaskId, setTrackerTaskId] = useState('');
  const [trackerDesc, setTrackerDesc] = useState('');
  const [trackerDurationMin, setTrackerDurationMin] = useState('60');
  const [trackerBillable, setTrackerBillable] = useState(true);
  const [trackerBusy, setTrackerBusy] = useState(false);
  const [invoicingProjectId, setInvoicingProjectId] = useState<string | null>(
    null,
  );

  // Calendar / Timeline & Task Comments state
  const [calendarCursor, setCalendarCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [commentTarget, setCommentTarget] = useState<{
    projectId: string;
    taskId: string;
  } | null>(null);
  const [commentInput, setCommentInput] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);

  // Keep tracker/task default project synced if projects list changes
  useEffect(() => {
    if (
      state.projects.length > 0 &&
      !state.projects.some((p) => p.id === trackerProjectId)
    ) {
      setTrackerProjectId(state.projects[0].id);
    }
    if (
      state.projects.length > 0 &&
      !state.projects.some((p) => p.id === taskProjectId)
    ) {
      setTaskProjectId(state.projects[0].id);
    }
  }, [state.projects, trackerProjectId, taskProjectId]);

  const filteredProjects = useMemo(() => {
    if (selectedProjectFilter === 'all') return state.projects;
    return state.projects.filter((p) => p.id === selectedProjectFilter);
  }, [state.projects, selectedProjectFilter]);

  const filteredTimeEntries = useMemo(() => {
    if (selectedProjectFilter === 'all') return state.timeEntries;
    return state.timeEntries.filter(
      (te) => te.projectId === selectedProjectFilter,
    );
  }, [state.timeEntries, selectedProjectFilter]);

  const projectById = useMemo(() => {
    const map = new Map<string, Project>();
    for (const p of state.projects) map.set(p.id, p);
    return map;
  }, [state.projects]);

  const taskById = useMemo(() => {
    const map = new Map<string, { task: ProjectTask; project: Project }>();
    for (const p of state.projects) {
      for (const task of p.tasks) {
        map.set(task.id, { task, project: p });
      }
    }
    return map;
  }, [state.projects]);

  const partyById = useMemo(() => {
    const map = new Map(state.parties.map((p) => [p.id, p]));
    return map;
  }, [state.parties]);

  const invoiceById = useMemo(() => {
    const map = new Map(state.invoices.map((inv) => [inv.id, inv]));
    return map;
  }, [state.invoices]);

  // Logged minutes per task
  const taskLoggedMinutes = useMemo(() => {
    const map = new Map<string, number>();
    for (const te of state.timeEntries) {
      if (!te.taskId) continue;
      map.set(te.taskId, (map.get(te.taskId) ?? 0) + te.durationMinutes);
    }
    return map;
  }, [state.timeEntries]);

  // KPI metrics
  const kpis = useMemo(() => {
    const activeProjectsCount = state.projects.filter(
      (p) => p.status === 'active',
    ).length;
    let totalTasks = 0;
    let doneTasks = 0;
    for (const p of filteredProjects) {
      totalTasks += p.tasks.length;
      doneTasks += p.tasks.filter((tk) => tk.status === 'done').length;
    }
    let totalLoggedMin = 0;
    let unbilledUsd = 0;
    for (const te of filteredTimeEntries) {
      totalLoggedMin += te.durationMinutes;
      if (te.billable && te.endedAt && !te.invoiceId) {
        unbilledUsd += (te.durationMinutes / 60) * te.hourlyRateUsd;
      }
    }
    return {
      activeProjectsCount,
      totalTasks,
      doneTasks,
      totalLoggedHours: totalLoggedMin / 60,
      unbilledUsd: Number(unbilledUsd.toFixed(2)),
    };
  }, [state.projects, filteredProjects, filteredTimeEntries]);

  // Projects ready to invoice (completed unbilled billable entries)
  const readyToInvoiceProjects = useMemo(() => {
    const groups = new Map<
      string,
      { project: Project; totalMinutes: number; amountUsd: number; count: number }
    >();
    for (const te of filteredTimeEntries) {
      if (!te.billable || !te.endedAt || te.invoiceId) continue;
      const project = projectById.get(te.projectId);
      if (!project) continue;
      const existing = groups.get(project.id) ?? {
        project,
        totalMinutes: 0,
        amountUsd: 0,
        count: 0,
      };
      existing.totalMinutes += te.durationMinutes;
      existing.amountUsd += (te.durationMinutes / 60) * te.hourlyRateUsd;
      existing.count += 1;
      groups.set(project.id, existing);
    }
    return Array.from(groups.values());
  }, [filteredTimeEntries, projectById]);

  const unbilledByProjectId = useMemo(() => {
    const map = new Map<
      string,
      { totalMinutes: number; amountUsd: number; count: number }
    >();
    for (const te of state.timeEntries) {
      if (!te.billable || !te.endedAt || te.invoiceId) continue;
      const cur = map.get(te.projectId) ?? {
        totalMinutes: 0,
        amountUsd: 0,
        count: 0,
      };
      cur.totalMinutes += te.durationMinutes;
      cur.amountUsd += (te.durationMinutes / 60) * te.hourlyRateUsd;
      cur.count += 1;
      map.set(te.projectId, cur);
    }
    return map;
  }, [state.timeEntries]);

  // Flat tasks for Kanban board
  const kanbanTasks = useMemo(() => {
    const list: Array<{ project: Project; task: ProjectTask }> = [];
    for (const project of filteredProjects) {
      for (const task of project.tasks) {
        list.push({ project, task });
      }
    }
    return list;
  }, [filteredProjects]);

  const toggleExpandTask = (taskId: string) => {
    setExpandedTasks((prev) => ({ ...prev, [taskId]: !prev[taskId] }));
  };

  const openNewTaskModal = (
    presetProjectId?: string,
    presetStatus: TaskStatus = 'todo',
  ) => {
    const targetProject =
      presetProjectId ??
      (selectedProjectFilter !== 'all'
        ? selectedProjectFilter
        : state.projects[0]?.id ?? '');
    setTaskProjectId(targetProject);
    setTaskStatus(presetStatus);
    setTaskPriority('medium');
    setTaskTitle('');
    setTaskAssignee(user?.fullName ?? '');
    setTaskEstimateHours('2');
    setTaskDueDate('');
    setNewTaskModalOpen(true);
  };

  const handleCreateProject = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = prjTitle.trim();
    if (!trimmed || !prjPartyId) return;
    setPrjSubmitting(true);
    const rateNum = Number(prjRateInput);
    const hourlyRateUsd =
      Number.isFinite(rateNum) && rateNum >= 0
        ? currencyInputToUsd(rateNum, currency)
        : 85;
    const ok = await createProject({
      partyId: prjPartyId,
      titleFa: trimmed,
      titleEn: trimmed,
      description: prjDesc.trim() || undefined,
      hourlyRateUsd,
    });
    setPrjSubmitting(false);
    if (ok) {
      setPrjTitle('');
      setPrjDesc('');
      onCloseNewProjectModal();
    }
  };

  const handleCreateTask = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = taskTitle.trim();
    if (!trimmed || !taskProjectId) return;
    setTaskSubmitting(true);
    const estHours = Number(taskEstimateHours);
    const estimatedMinutes =
      Number.isFinite(estHours) && estHours > 0
        ? Math.round(estHours * 60)
        : 0;
    const assignee = taskAssignee.trim();
    const ok = await createTask(taskProjectId, {
      titleFa: trimmed,
      titleEn: trimmed,
      assigneeFa: assignee || undefined,
      assigneeEn: assignee || undefined,
      status: taskStatus,
      priority: taskPriority,
      estimatedMinutes,
      dueDate: taskDueDate || undefined,
    });
    setTaskSubmitting(false);
    if (ok) {
      setNewTaskModalOpen(false);
      setTaskTitle('');
    }
  };

  const handleAddSubtask = async (
    e: FormEvent,
    projectId: string,
    taskId: string,
  ) => {
    e.preventDefault();
    const title = (subtaskDrafts[taskId] ?? '').trim();
    if (!title) return;
    const ok = await createSubtask(projectId, taskId, title);
    if (ok) {
      setSubtaskDrafts((prev) => ({ ...prev, [taskId]: '' }));
    }
  };

  const handleQuickTaskTimer = async (project: Project, task: ProjectTask) => {
    if (!canWrite) return;
    if (activeTimer && activeTimer.taskId === task.id) {
      await stopTimer(activeTimer.id);
      return;
    }
    await startTimer({
      projectId: project.id,
      taskId: task.id,
      description: pickText(task.title, locale),
      billable: true,
    });
  };

  const handleTrackerSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!trackerProjectId) return;
    const chosenTask = trackerTaskId ? taskById.get(trackerTaskId)?.task : null;
    const desc =
      trackerDesc.trim() ||
      (chosenTask ? pickText(chosenTask.title, locale) : '') ||
      pickText(
        projectById.get(trackerProjectId)?.title ?? { fa: '', en: '' },
        locale,
      );
    if (!desc) return;
    setTrackerBusy(true);
    if (trackerMode === 'live') {
      const ok = await startTimer({
        projectId: trackerProjectId,
        taskId: trackerTaskId || null,
        description: desc,
        billable: trackerBillable,
      });
      if (ok) setTrackerDesc('');
    } else {
      const minutes = Math.max(1, Math.round(Number(trackerDurationMin) || 0));
      const ok = await logManualTime({
        projectId: trackerProjectId,
        taskId: trackerTaskId || null,
        description: desc,
        durationMinutes: minutes,
        billable: trackerBillable,
      });
      if (ok) {
        setTrackerDesc('');
        setTrackerDurationMin('60');
      }
    }
    setTrackerBusy(false);
  };

  const handleGenerateInvoice = async (projectId: string) => {
    setInvoicingProjectId(projectId);
    await invoiceProjectTime(projectId);
    setInvoicingProjectId(null);
  };

  const handleAddComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!commentTarget || !commentInput.trim()) return;
    setCommentBusy(true);
    const ok = await addTaskComment(
      commentTarget.projectId,
      commentTarget.taskId,
      commentInput.trim(),
    );
    setCommentBusy(false);
    if (ok) {
      setCommentInput('');
    }
  };

  const calendarDays = useMemo(() => {
    const year = calendarCursor.getFullYear();
    const month = calendarCursor.getMonth();
    const firstDow = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ iso: string | null; day: number | null }> = [];
    for (let i = 0; i < firstDow; i += 1) {
      cells.push({ iso: null, day: null });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const mm = String(month + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      cells.push({ iso: `${year}-${mm}-${dd}`, day: d });
    }
    return cells;
  }, [calendarCursor]);

  const ganttWindow = useMemo(() => {
    const startMs = calendarCursor.getTime();
    const daysInMonth = new Date(
      calendarCursor.getFullYear(),
      calendarCursor.getMonth() + 1,
      0,
    ).getDate();
    const endMs = startMs + daysInMonth * 86400000;
    return { startMs, endMs, totalMs: Math.max(1, endMs - startMs) };
  }, [calendarCursor]);

  const trackerProjectTasks = useMemo(() => {
    return projectById.get(trackerProjectId)?.tasks ?? [];
  }, [projectById, trackerProjectId]);

  const activeTimerProject = activeTimer
    ? projectById.get(activeTimer.projectId)
    : null;

  const renderSubtaskPanel = (project: Project, task: ProjectTask) => {
    const subtasks = task.subtasks ?? [];
    return (
      <div className="mt-3 pt-3 border-t border-[#f5f5f7] space-y-2">
        {subtasks.map((sub) => (
          <div
            key={sub.id}
            className="flex items-center justify-between gap-2 text-[12.5px] group"
          >
            <button
              type="button"
              disabled={!canWrite}
              onClick={() => toggleSubtask(sub.id, !sub.completed)}
              className="flex items-center gap-2 text-start flex-1 min-w-0 disabled:cursor-default"
            >
              <span
                className={`w-4 h-4 rounded-[5px] border flex items-center justify-center shrink-0 transition-colors ${
                  sub.completed
                    ? 'bg-[#0071e3] border-[#0071e3] text-white'
                    : 'border-[#d2d2d7] bg-white hover:border-[#0071e3]'
                }`}
              >
                {sub.completed && <Check className="w-2.5 h-2.5" />}
              </span>
              <span
                className={`truncate ${
                  sub.completed
                    ? 'line-through text-[#86868b]'
                    : 'text-[#1d1d1f]'
                }`}
              >
                {sub.title}
              </span>
            </button>
            {canWrite && (
              <button
                type="button"
                onClick={() => deleteSubtask(sub.id)}
                className="text-[#86868b] hover:text-rose-600 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity p-0.5 shrink-0"
                aria-label={t(locale, 'remove')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ))}

        {canWrite && (
          <form
            onSubmit={(e) => handleAddSubtask(e, project.id, task.id)}
            className="flex items-center gap-1.5 pt-1"
          >
            <input
              type="text"
              value={subtaskDrafts[task.id] ?? ''}
              onChange={(e) =>
                setSubtaskDrafts((prev) => ({
                  ...prev,
                  [task.id]: e.target.value,
                }))
              }
              placeholder={t(locale, 'projectsAddSubtaskPh')}
              className="flex-1 min-w-0 px-3 py-1.5 text-[12px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:outline-none focus:bg-white focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors"
            />
            <button
              type="submit"
              className="w-7 h-7 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#1d1d1f] flex items-center justify-center shrink-0 transition-colors"
              aria-label={t(locale, 'create')}
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </form>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-5">
          <div className="text-[12px] font-medium text-[#6e6e73]">
            {t(locale, 'projectsKpiActive')}
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-[26px] font-semibold tracking-tight text-[#1d1d1f] tabular-nums">
              {formatNumber(kpis.activeProjectsCount, locale)}
            </span>
            <span className="text-[12.5px] text-[#6e6e73] tabular-nums">
              {t(locale, 'projectsKpiTasksDone')}: {formatNumber(kpis.doneTasks, locale)}/
              {formatNumber(kpis.totalTasks, locale)}
            </span>
          </div>
        </div>

        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-5">
          <div className="text-[12px] font-medium text-[#6e6e73]">
            {t(locale, 'projectsKpiLoggedHours')}
          </div>
          <div className="mt-2 text-[26px] font-semibold tracking-tight text-[#1d1d1f] tabular-nums">
            {formatNumber(Number(kpis.totalLoggedHours.toFixed(1)), locale)}h
          </div>
        </div>

        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-5">
          <div className="text-[12px] font-medium text-[#6e6e73]">
            {t(locale, 'projectsKpiUnbilledValue')}
          </div>
          <div className="mt-2 text-[26px] font-semibold tracking-tight text-[#0066cc] tabular-nums">
            {formatMoney(kpis.unbilledUsd, currency, locale)}
          </div>
        </div>

        <div
          className={`border rounded-[18px] p-5 transition-colors ${
            activeTimer
              ? 'bg-[#1d1d1f] border-[#1d1d1f] text-white'
              : 'bg-white border-[#d2d2d7]/60 text-[#1d1d1f]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-[12px] font-medium ${
                activeTimer ? 'text-white/70' : 'text-[#6e6e73]'
              }`}
            >
              {t(locale, 'projectsKpiLiveTimer')}
            </span>
            {activeTimer && (
              <span className="text-[11px] font-medium text-emerald-400">
                {t(locale, 'projectsTimerRunning')}
              </span>
            )}
          </div>

          {activeTimer ? (
            <div className="mt-2 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-mono text-[22px] font-semibold tracking-tight tabular-nums leading-none">
                  {formatElapsedHms(activeTimer.startedAt, nowMs)}
                </div>
                <div className="text-[11.5px] text-white/70 truncate mt-1">
                  {activeTimerProject ? `${activeTimerProject.code} · ` : ''}
                  {activeTimer.description}
                </div>
              </div>
              {canWrite && (
                <button
                  type="button"
                  onClick={() => stopTimer(activeTimer.id)}
                  className="px-3.5 py-1.5 text-[12px] font-medium bg-rose-500 hover:bg-rose-600 text-white rounded-full inline-flex items-center gap-1.5 shrink-0 transition-colors"
                >
                  <Square className="w-3 h-3 fill-current" />
                  {t(locale, 'projectsStopTimer')}
                </button>
              )}
            </div>
          ) : (
            <div className="mt-2.5 flex items-center justify-between gap-2">
              <span className="text-[14px] text-[#6e6e73]">
                {t(locale, 'projectsTimerIdle')}
              </span>
              {canWrite && state.projects.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('time');
                    setTrackerMode('live');
                  }}
                  className="px-3 py-1 text-[12px] font-medium text-[#0066cc] hover:bg-[#f5f5f7] rounded-full inline-flex items-center gap-1 transition-colors"
                >
                  <Play className="w-3 h-3 fill-current" />
                  {t(locale, 'projectsStartTimer')}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Sub-section Heading & Project Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-[20px] font-semibold text-[#1d1d1f] tracking-tight">
          {t(
            locale,
            activeTab === 'kanban'
              ? 'projectsViewKanban'
              : activeTab === 'list'
                ? 'projectsViewList'
                : activeTab === 'timeline'
                  ? 'projectsViewTimeline'
                  : 'projectsViewTime',
          )}
        </h2>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="w-56">
            <SearchableSelect<{
              id: string;
              code: string;
              title: { fa: string; en: string };
            }>
              resource="projects"
              size="sm"
              clearable
              clearLabel={t(locale, 'allProjectsFilter')}
              value={selectedProjectFilter === 'all' ? '' : selectedProjectFilter}
              onChange={(id) => {
                setSelectedProjectFilter(id || 'all');
                setTimePage(1);
              }}
              selectedLabel={(() => {
                const prj = projectById.get(selectedProjectFilter);
                return prj ? pickText(prj.title, locale) : undefined;
              })()}
              selectedSublabel={projectById.get(selectedProjectFilter)?.code}
              placeholder={t(locale, 'allProjectsFilter')}
              getOptionId={(p) => p.id}
              getOptionLabel={(p) => pickText(p.title, locale)}
              getOptionSublabel={(p) => p.code}
            />
          </div>

          {activeTab === 'list' && state.projects.length > 0 && (
            <ViewModeSwitcher
              value={listDisplayMode}
              onChange={setListDisplayMode}
              locale={locale}
            />
          )}

          {filteredProjects.length > 0 && (
            <button
              type="button"
              onClick={() => {
                downloadCsvRows(
                  'brandyar-projects',
                  [
                    locale === 'fa' ? 'کد پروژه' : 'Code',
                    locale === 'fa' ? 'عنوان پروژه' : 'Title',
                    locale === 'fa' ? 'مشتری' : 'Customer',
                    locale === 'fa' ? 'وضعیت' : 'Status',
                    locale === 'fa' ? 'وظایف انجام‌شده' : 'Tasks Done',
                    locale === 'fa' ? 'کل وظایف' : 'Total Tasks',
                    locale === 'fa' ? 'نرخ ساعتی' : 'Hourly Rate',
                    locale === 'fa' ? 'مبلغ فاکتورنشده' : 'Unbilled Amount',
                  ],
                  filteredProjects.map((project) => {
                    const party = partyById.get(project.partyId);
                    const doneCount = project.tasks.filter(
                      (tk) => tk.status === 'done',
                    ).length;
                    const unbilled = unbilledByProjectId.get(project.id);
                    return [
                      project.code,
                      pickText(project.title, locale),
                      party ? pickText(party.name, locale) : '',
                      t(locale, project.status),
                      doneCount,
                      project.tasks.length,
                      formatMoney(project.hourlyRateUsd, currency, locale),
                      formatMoney(unbilled?.amountUsd ?? 0, currency, locale),
                    ];
                  }),
                );
              }}
              className="px-3.5 py-2 text-[13px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] hover:bg-[#f5f5f7] rounded-full inline-flex items-center gap-1.5 transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-[#6e6e73]" />
              {locale === 'fa' ? 'خروجی CSV' : 'Export CSV'}
            </button>
          )}

          {canWrite && state.projects.length > 0 && (
            <button
              type="button"
              onClick={() => openNewTaskModal()}
              className="px-4 py-2 text-[13px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] hover:bg-[#f5f5f7] rounded-full inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              {t(locale, 'newTask')}
            </button>
          )}
        </div>
      </div>

      {/* Empty state if zero projects */}
      {state.projects.length === 0 ? (
        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-12 text-center text-[14px] text-[#6e6e73]">
          {t(locale, 'projectsNoProjectsYet')}
        </div>
      ) : activeTab === 'kanban' ? (
        /* ==================== VIEW 1: KANBAN BOARD ==================== */
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          {KANBAN_COLUMNS.map((colStatus) => {
            const colItems = kanbanTasks.filter(
              (item) => item.task.status === colStatus,
            );
            const isOver = dragOverCol === colStatus;
            return (
              <div
                key={colStatus}
                onDragOver={(e) => {
                  if (!canWrite) return;
                  e.preventDefault();
                  if (dragOverCol !== colStatus) setDragOverCol(colStatus);
                }}
                onDragLeave={() => {
                  if (dragOverCol === colStatus) setDragOverCol(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverCol(null);
                  if (!canWrite || !draggingTask) return;
                  updateTask(draggingTask.projectId, draggingTask.taskId, {
                    status: colStatus,
                  });
                  setDraggingTask(null);
                }}
                className={`rounded-[18px] p-3.5 border transition-colors min-h-[320px] ${
                  isOver
                    ? 'bg-[#0071e3]/[0.05] border-[#0071e3]/50'
                    : 'bg-[#e8e8ed]/50 border-[#d2d2d7]/50'
                }`}
              >
                <div className="flex items-center justify-between px-1.5 pb-3">
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        colStatus === 'done'
                          ? 'bg-emerald-500'
                          : colStatus === 'in_progress'
                            ? 'bg-[#0071e3]'
                            : 'bg-[#86868b]'
                      }`}
                    />
                    <span className="text-[13.5px] font-semibold text-[#1d1d1f]">
                      {t(locale, colStatus)}
                    </span>
                    <span className="text-[12px] text-[#6e6e73] tabular-nums">
                      {formatNumber(colItems.length, locale)}
                    </span>
                  </div>
                  {canWrite && (
                    <button
                      type="button"
                      onClick={() => openNewTaskModal(undefined, colStatus)}
                      className="w-7 h-7 rounded-full hover:bg-white text-[#6e6e73] hover:text-[#1d1d1f] flex items-center justify-center transition-colors"
                      aria-label={t(locale, 'newTask')}
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="space-y-3">
                  {colItems.length === 0 ? (
                    <div className="py-10 text-center text-[12.5px] text-[#86868b]">
                      {t(locale, 'projectsNoTasksInCol')}
                    </div>
                  ) : (
                    colItems.map(({ project, task }) => {
                      const subtasks = task.subtasks ?? [];
                      const completedSubs = subtasks.filter(
                        (s) => s.completed,
                      ).length;
                      const isExpanded = Boolean(expandedTasks[task.id]);
                      const loggedMin = taskLoggedMinutes.get(task.id) ?? 0;
                      const isRunningThisTask = activeTimer?.taskId === task.id;

                      return (
                        <div
                          key={task.id}
                          draggable={canWrite}
                          onDragStart={() =>
                            setDraggingTask({
                              projectId: project.id,
                              taskId: task.id,
                            })
                          }
                          onDragEnd={() => {
                            setDraggingTask(null);
                            setDragOverCol(null);
                          }}
                          className={`bg-white border border-[#d2d2d7]/60 rounded-[14px] p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-all ${
                            canWrite ? 'cursor-grab active:cursor-grabbing' : ''
                          } ${
                            draggingTask?.taskId === task.id
                              ? 'opacity-50'
                              : 'hover:border-[#86868b]/60'
                          }`}
                        >
                          {/* Metadata line */}
                          <div className="flex items-center justify-between gap-2 text-[11.5px] text-[#6e6e73]">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              <span className="font-mono text-[#0066cc] font-medium">
                                {project.code}
                              </span>
                              <span>·</span>
                              <span className={priorityColorClass(task.priority)}>
                                {tTaskPriority(locale, task.priority)}
                              </span>
                              {task.dueDate && (
                                <>
                                  <span>·</span>
                                  <span className="tabular-nums">
                                    {formatDate(task.dueDate, calendar, locale)}
                                  </span>
                                </>
                              )}
                            </div>
                            {canWrite && (
                              <button
                                type="button"
                                onClick={() => deleteTask(project.id, task.id)}
                                className="text-[#86868b] hover:text-rose-600 p-0.5 transition-colors shrink-0"
                                aria-label={t(locale, 'remove')}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          {/* Title & Assignee */}
                          <div className="mt-2 text-[14px] font-semibold text-[#1d1d1f] leading-snug">
                            {pickText(task.title, locale)}
                          </div>
                          <div className="mt-1 text-[12px] text-[#6e6e73]">
                            {pickText(task.assignee, locale)}
                          </div>

                          {/* Logged Time & Subtasks Toggle */}
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#6e6e73]">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => toggleExpandTask(task.id)}
                                className="inline-flex items-center gap-1.5 hover:text-[#1d1d1f] transition-colors"
                              >
                                <ListChecks className="w-3.5 h-3.5" />
                                <span className="tabular-nums">
                                  {formatNumber(completedSubs, locale)}/
                                  {formatNumber(subtasks.length, locale)}{' '}
                                  {t(locale, 'projectsSubtasksLabel')}
                                </span>
                                {isExpanded ? (
                                  <ChevronUp className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  setCommentTarget({
                                    projectId: project.id,
                                    taskId: task.id,
                                  })
                                }
                                className="inline-flex items-center gap-1 hover:text-[#0066cc] transition-colors tabular-nums"
                                title={t(locale, 'projectsCommentsBtn')}
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                                <span>{formatNumber(task.comments?.length ?? 0, locale)}</span>
                              </button>
                            </div>

                            {(loggedMin > 0 || task.estimatedMinutes > 0) && (
                              <span className="inline-flex items-center gap-1 font-mono text-[11.5px] tabular-nums">
                                <Clock className="w-3 h-3" />
                                {formatDurationShort(loggedMin)}
                                {task.estimatedMinutes > 0
                                  ? ` / ${formatDurationShort(task.estimatedMinutes)}`
                                  : ''}
                              </span>
                            )}
                          </div>

                          {/* Expandable Subtasks */}
                          {isExpanded && renderSubtaskPanel(project, task)}

                          {/* Card Footer: Stage Select + Timer */}
                          <div className="mt-3.5 pt-3 border-t border-[#f5f5f7] flex items-center justify-between gap-2">
                            {canWrite ? (
                              <select
                                value={task.status}
                                onChange={(e) =>
                                  updateTask(project.id, task.id, {
                                    status: e.target.value as TaskStatus,
                                  })
                                }
                                className="px-3 py-1 text-[12px] bg-[#f5f5f7]/80 border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:outline-none focus:bg-white focus:border-[#0071e3] transition-colors"
                              >
                                {KANBAN_COLUMNS.map((st) => (
                                  <option key={st} value={st}>
                                    {t(locale, st)}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="text-[12px] text-[#6e6e73]">
                                {t(locale, task.status)}
                              </span>
                            )}

                            {canWrite && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleQuickTaskTimer(project, task)
                                }
                                className={`px-3 py-1 text-[12px] font-medium rounded-full inline-flex items-center gap-1.5 transition-colors tabular-nums ${
                                  isRunningThisTask
                                    ? 'bg-rose-500 text-white hover:bg-rose-600'
                                    : 'bg-[#f5f5f7] text-[#1d1d1f] hover:bg-[#e8e8ed]'
                                }`}
                              >
                                {isRunningThisTask ? (
                                  <>
                                    <Square className="w-2.5 h-2.5 fill-current" />
                                    {formatElapsedHms(
                                      activeTimer.startedAt,
                                      nowMs,
                                    )}
                                  </>
                                ) : (
                                  <>
                                    <Play className="w-2.5 h-2.5 fill-current" />
                                    {t(locale, 'projectsStartTimer')}
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : activeTab === 'list' ? (
        /* ==================== VIEW 2: LIST & CHECKLISTS ==================== */
        listDisplayMode === 'cards' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredProjects.map((project) => {
              const party = partyById.get(project.partyId);
              const order = project.linkedOrderId
                ? state.orders.find((o) => o.id === project.linkedOrderId)
                : undefined;
              const doneCount = project.tasks.filter(
                (tk) => tk.status === 'done',
              ).length;
              const progressPct =
                project.tasks.length > 0
                  ? Math.round((doneCount / project.tasks.length) * 100)
                  : 0;
              const unbilled = unbilledByProjectId.get(project.id);

              return (
                <div
                  key={project.id}
                  className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-5 flex flex-col justify-between gap-4 hover:border-[#0071e3]/40 transition-colors"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="font-mono font-semibold text-[#0066cc]">
                        {project.code}
                      </span>
                      <span
                        className={
                          project.status === 'completed'
                            ? 'text-emerald-700 font-medium'
                            : 'text-[#0066cc] font-medium'
                        }
                      >
                        {t(locale, project.status)}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-[16px] font-semibold text-[#1d1d1f] tracking-tight">
                        {pickText(project.title, locale)}
                      </h3>
                      {project.description && (
                        <p className="text-[12.5px] text-[#6e6e73] mt-1 line-clamp-2">
                          {project.description}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[#6e6e73]">
                      {party && <span>{pickText(party.name, locale)}</span>}
                      {order && (
                        <>
                          {party && <span>·</span>}
                          <span className="font-mono">{order.number}</span>
                        </>
                      )}
                    </div>

                    <div className="pt-1 space-y-1.5">
                      <div className="flex items-center justify-between text-[12px]">
                        <span className="text-[#6e6e73]">
                          {locale === 'fa' ? 'پیشرفت وظایف' : 'Task progress'}
                        </span>
                        <span className="font-medium text-[#1d1d1f] tabular-nums">
                          {formatNumber(doneCount, locale)}/
                          {formatNumber(project.tasks.length, locale)} (
                          {formatNumber(progressPct, locale)}%)
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-[#f5f5f7] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#0071e3] rounded-full transition-all"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#f5f5f7] space-y-3">
                    <div className="flex items-center justify-between text-[12.5px]">
                      <span className="text-[#6e6e73] tabular-nums">
                        {formatMoney(project.hourlyRateUsd, currency, locale)}
                        {t(locale, 'projectsPerHour')}
                      </span>
                      {unbilled && unbilled.amountUsd > 0 && (
                        <span className="font-semibold text-[#1d1d1f] tabular-nums">
                          {formatMoney(unbilled.amountUsd, currency, locale)}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => openNewTaskModal(project.id)}
                          className="px-3 py-1.5 text-[12px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full inline-flex items-center gap-1 transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          {t(locale, 'newTask')}
                        </button>
                      )}
                      {canInvoice && unbilled && unbilled.count > 0 && (
                        <button
                          type="button"
                          disabled={invoicingProjectId === project.id}
                          onClick={() => handleGenerateInvoice(project.id)}
                          className="px-3 py-1.5 text-[12px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-60 rounded-full inline-flex items-center gap-1 transition-colors"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          {t(locale, 'projectsGenerateInvoiceBtn')}
                        </button>
                      )}
                      {canWrite && project.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => completeProject(project.id)}
                          className="px-3 py-1.5 text-[12px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] hover:bg-[#f5f5f7] rounded-full transition-colors"
                        >
                          {t(locale, 'completeProject')}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : listDisplayMode === 'compact' ? (
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-start border-collapse">
                <thead>
                  <tr className="border-b border-[#f5f5f7] text-[11.5px] font-medium text-[#6e6e73]">
                    <th className="py-2.5 ps-5 pe-3 text-start">
                      {locale === 'fa' ? 'کد' : 'Code'}
                    </th>
                    <th className="py-2.5 px-3 text-start">
                      {locale === 'fa' ? 'پروژه' : 'Project'}
                    </th>
                    <th className="py-2.5 px-3 text-start">
                      {locale === 'fa' ? 'مشتری' : 'Customer'}
                    </th>
                    <th className="py-2.5 px-3 text-start">
                      {locale === 'fa' ? 'وضعیت' : 'Status'}
                    </th>
                    <th className="py-2.5 px-3 text-end">
                      {t(locale, 'tasks')}
                    </th>
                    <th className="py-2.5 px-3 text-end">
                      {locale === 'fa' ? 'نرخ ساعتی' : 'Rate'}
                    </th>
                    <th className="py-2.5 px-3 text-end">
                      {locale === 'fa' ? 'فاکتورنشده' : 'Unbilled'}
                    </th>
                    <th className="py-2.5 ps-3 pe-5 text-end">
                      {locale === 'fa' ? 'عملیات' : 'Actions'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f5f5f7] text-[12.5px]">
                  {filteredProjects.map((project) => {
                    const party = partyById.get(project.partyId);
                    const doneCount = project.tasks.filter(
                      (tk) => tk.status === 'done',
                    ).length;
                    const unbilled = unbilledByProjectId.get(project.id);
                    return (
                      <tr
                        key={project.id}
                        className="hover:bg-[#f5f5f7]/60 transition-colors"
                      >
                        <td className="py-2.5 ps-5 pe-3 font-mono font-semibold text-[#0066cc] whitespace-nowrap">
                          {project.code}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-[#1d1d1f] max-w-[240px] truncate">
                          {pickText(project.title, locale)}
                        </td>
                        <td className="py-2.5 px-3 text-[#6e6e73] max-w-[180px] truncate">
                          {party ? pickText(party.name, locale) : '—'}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={
                              project.status === 'completed'
                                ? 'text-emerald-700 font-medium'
                                : 'text-[#0066cc] font-medium'
                            }
                          >
                            {t(locale, project.status)}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-end tabular-nums text-[#1d1d1f] whitespace-nowrap">
                          {formatNumber(doneCount, locale)}/
                          {formatNumber(project.tasks.length, locale)}
                        </td>
                        <td className="py-2.5 px-3 text-end tabular-nums text-[#6e6e73] whitespace-nowrap">
                          {formatMoney(project.hourlyRateUsd, currency, locale)}
                        </td>
                        <td className="py-2.5 px-3 text-end tabular-nums font-medium text-[#1d1d1f] whitespace-nowrap">
                          {unbilled && unbilled.amountUsd > 0
                            ? formatMoney(unbilled.amountUsd, currency, locale)
                            : '—'}
                        </td>
                        <td className="py-2.5 ps-3 pe-5 text-end whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {canWrite && (
                              <button
                                type="button"
                                onClick={() => openNewTaskModal(project.id)}
                                className="px-2.5 py-1 text-[11.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full inline-flex items-center gap-1 transition-colors"
                              >
                                <Plus className="w-3 h-3" />
                                {t(locale, 'newTask')}
                              </button>
                            )}
                            {canInvoice && unbilled && unbilled.count > 0 && (
                              <button
                                type="button"
                                disabled={invoicingProjectId === project.id}
                                onClick={() => handleGenerateInvoice(project.id)}
                                className="px-2.5 py-1 text-[11.5px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-60 rounded-full transition-colors"
                              >
                                {t(locale, 'projectsGenerateInvoiceBtn')}
                              </button>
                            )}
                            {canWrite && project.status === 'active' && (
                              <button
                                type="button"
                                onClick={() => completeProject(project.id)}
                                className="px-2.5 py-1 text-[11.5px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] hover:bg-[#f5f5f7] rounded-full transition-colors"
                              >
                                {t(locale, 'completeProject')}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
        <div className="space-y-5">
          {filteredProjects.map((project) => {
            const party = partyById.get(project.partyId);
            const order = project.linkedOrderId
              ? state.orders.find((o) => o.id === project.linkedOrderId)
              : undefined;
            const doneCount = project.tasks.filter(
              (tk) => tk.status === 'done',
            ).length;
            const unbilled = unbilledByProjectId.get(project.id);

            return (
              <div
                key={project.id}
                className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden"
              >
                <div className="px-6 py-5 border-b border-[#f5f5f7] flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#6e6e73]">
                      <span className="font-mono font-semibold text-[#0066cc]">
                        {project.code}
                      </span>
                      {party && (
                        <>
                          <span>·</span>
                          <span>{pickText(party.name, locale)}</span>
                        </>
                      )}
                      {order && (
                        <>
                          <span>·</span>
                          <span>
                            {t(locale, 'linkedOrder')}: {order.number}
                          </span>
                        </>
                      )}
                      <span>·</span>
                      <span className="tabular-nums">
                        {formatMoney(project.hourlyRateUsd, currency, locale)}
                        {t(locale, 'projectsPerHour')}
                      </span>
                      <span>·</span>
                      <span
                        className={
                          project.status === 'completed'
                            ? 'text-emerald-700 font-medium'
                            : 'text-[#0066cc] font-medium'
                        }
                      >
                        {t(locale, project.status)}
                      </span>
                    </div>

                    <h3 className="text-[18px] font-semibold tracking-tight text-[#1d1d1f] mt-1">
                      {pickText(project.title, locale)}
                    </h3>
                    {project.description && (
                      <p className="text-[13px] text-[#6e6e73] mt-1">
                        {project.description}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-[13px] text-[#6e6e73] tabular-nums me-1">
                      {formatNumber(doneCount, locale)}/
                      {formatNumber(project.tasks.length, locale)}{' '}
                      {t(locale, 'tasks')}
                    </span>

                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => openNewTaskModal(project.id)}
                        className="px-3.5 py-1.5 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full inline-flex items-center gap-1 transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {t(locale, 'newTask')}
                      </button>
                    )}

                    {canInvoice && unbilled && unbilled.count > 0 && (
                      <button
                        type="button"
                        disabled={invoicingProjectId === project.id}
                        onClick={() => handleGenerateInvoice(project.id)}
                        className="px-4 py-1.5 text-[12.5px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-60 rounded-full inline-flex items-center gap-1.5 transition-colors"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        {t(locale, 'projectsGenerateInvoiceBtn')} (
                        {formatMoney(unbilled.amountUsd, currency, locale)})
                      </button>
                    )}

                    {canWrite && project.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => completeProject(project.id)}
                        className="px-4 py-1.5 text-[12.5px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] hover:bg-[#f5f5f7] rounded-full transition-colors"
                      >
                        {t(locale, 'completeProject')}
                      </button>
                    )}
                  </div>
                </div>

                {project.tasks.length === 0 ? (
                  <div className="px-6 py-8 text-center text-[13px] text-[#86868b]">
                    {t(locale, 'projectsNoTasksInCol')}
                  </div>
                ) : (
                  <div className="divide-y divide-[#f5f5f7]">
                    {project.tasks.map((task) => {
                      const subtasks = task.subtasks ?? [];
                      const completedSubs = subtasks.filter(
                        (s) => s.completed,
                      ).length;
                      const isExpanded = Boolean(expandedTasks[task.id]);
                      const loggedMin = taskLoggedMinutes.get(task.id) ?? 0;
                      const isRunningThisTask = activeTimer?.taskId === task.id;

                      return (
                        <div key={task.id} className="px-6 py-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              <button
                                type="button"
                                disabled={!canWrite}
                                onClick={() =>
                                  updateTask(project.id, task.id, {
                                    status: nextTaskStatus(task.status),
                                  })
                                }
                                className="mt-0.5 text-[#86868b] hover:text-[#0071e3] transition-colors shrink-0 disabled:cursor-default"
                                aria-label={t(locale, task.status)}
                              >
                                {task.status === 'done' ? (
                                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                                ) : task.status === 'in_progress' ? (
                                  <Clock className="w-5 h-5 text-[#0071e3]" />
                                ) : (
                                  <Circle className="w-5 h-5" />
                                )}
                              </button>

                              <div className="min-w-0 flex-1">
                                <div
                                  className={`text-[14px] font-medium ${
                                    task.status === 'done'
                                      ? 'line-through text-[#86868b]'
                                      : 'text-[#1d1d1f]'
                                  }`}
                                >
                                  {pickText(task.title, locale)}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-[#6e6e73]">
                                  <span>{pickText(task.assignee, locale)}</span>
                                  <span>·</span>
                                  <span
                                    className={priorityColorClass(task.priority)}
                                  >
                                    {tTaskPriority(locale, task.priority)}
                                  </span>
                                  {task.dueDate && (
                                    <>
                                      <span>·</span>
                                      <span className="tabular-nums">
                                        {formatDate(
                                          task.dueDate,
                                          calendar,
                                          locale,
                                        )}
                                      </span>
                                    </>
                                  )}
                                  {(loggedMin > 0 ||
                                    task.estimatedMinutes > 0) && (
                                    <>
                                      <span>·</span>
                                      <span className="font-mono tabular-nums">
                                        {formatDurationShort(loggedMin)}
                                        {task.estimatedMinutes > 0
                                          ? ` / ${formatDurationShort(task.estimatedMinutes)}`
                                          : ''}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => toggleExpandTask(task.id)}
                                className="px-3 py-1 text-[12px] text-[#6e6e73] hover:text-[#1d1d1f] hover:bg-[#f5f5f7] rounded-full inline-flex items-center gap-1 transition-colors tabular-nums"
                              >
                                <ListChecks className="w-3.5 h-3.5" />
                                {formatNumber(completedSubs, locale)}/
                                {formatNumber(subtasks.length, locale)}
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  setCommentTarget({
                                    projectId: project.id,
                                    taskId: task.id,
                                  })
                                }
                                className="px-3 py-1 text-[12px] text-[#6e6e73] hover:text-[#0066cc] hover:bg-[#f5f5f7] rounded-full inline-flex items-center gap-1 transition-colors tabular-nums"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                                {formatNumber(task.comments?.length ?? 0, locale)}
                              </button>

                              {canWrite && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleQuickTaskTimer(project, task)
                                  }
                                  className={`px-3 py-1 text-[12px] font-medium rounded-full inline-flex items-center gap-1.5 transition-colors tabular-nums ${
                                    isRunningThisTask
                                      ? 'bg-rose-500 text-white hover:bg-rose-600'
                                      : 'bg-[#f5f5f7] text-[#1d1d1f] hover:bg-[#e8e8ed]'
                                  }`}
                                >
                                  {isRunningThisTask ? (
                                    <>
                                      <Square className="w-2.5 h-2.5 fill-current" />
                                      {formatElapsedHms(
                                        activeTimer.startedAt,
                                        nowMs,
                                      )}
                                    </>
                                  ) : (
                                    <>
                                      <Play className="w-2.5 h-2.5 fill-current" />
                                      {t(locale, 'projectsStartTimer')}
                                    </>
                                  )}
                                </button>
                              )}

                              <span
                                className={`text-[12.5px] font-medium min-w-[72px] text-end ${
                                  task.status === 'done'
                                    ? 'text-emerald-700'
                                    : task.status === 'in_progress'
                                      ? 'text-[#0066cc]'
                                      : 'text-[#6e6e73]'
                                }`}
                              >
                                {t(locale, task.status)}
                              </span>

                              {canWrite && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    deleteTask(project.id, task.id)
                                  }
                                  className="text-[#86868b] hover:text-rose-600 p-1 transition-colors"
                                  aria-label={t(locale, 'remove')}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="ps-8">
                              {renderSubtaskPanel(project, task)}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        )
      ) : activeTab === 'timeline' ? (
        /* ==================== VIEW 3: CALENDAR & GANTT TIMELINE ==================== */
        <div className="space-y-6">
          {/* Month Switcher + Calendar Grid */}
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#f5f5f7] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-[15px] font-semibold text-[#1d1d1f]">
                <CalendarIcon className="w-4 h-4 text-[#0071e3]" />
                <span>
                  {calendarCursor.toLocaleDateString(
                    locale === 'fa' ? 'fa-IR-u-ca-persian' : 'en-US',
                    { month: 'long', year: 'numeric' },
                  )}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setCalendarCursor(
                      (prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1),
                    )
                  }
                  aria-label={t(locale, 'prevPage')}
                  className="h-8 w-8 rounded-full border border-[#d2d2d7] flex items-center justify-center text-[#1d1d1f] hover:bg-[#f5f5f7]"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    setCalendarCursor(new Date(now.getFullYear(), now.getMonth(), 1));
                  }}
                  className="px-3.5 py-1 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] rounded-full hover:bg-[#e8e8ed]"
                >
                  {t(locale, 'projectsTodayBtn')}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCalendarCursor(
                      (prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1),
                    )
                  }
                  aria-label={t(locale, 'nextPage')}
                  className="h-8 w-8 rounded-full border border-[#d2d2d7] flex items-center justify-center text-[#1d1d1f] hover:bg-[#f5f5f7]"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-px bg-[#e5e5ea]">
              {calendarDays.map((cell, idx) => {
                const dayTasks = cell.iso
                  ? kanbanTasks.filter(
                      ({ task }) =>
                        task.dueDate && task.dueDate.slice(0, 10) === cell.iso,
                    )
                  : [];

                return (
                  <div
                    key={idx}
                    className={`min-h-[92px] p-2 bg-white flex flex-col gap-1 ${
                      !cell.day ? 'bg-[#fbfbfd]' : ''
                    }`}
                  >
                    {cell.day && (
                      <div className="text-[11.5px] font-medium text-[#6e6e73] tabular-nums">
                        {formatNumber(cell.day, locale)}
                      </div>
                    )}
                    {dayTasks.map(({ project, task }) => (
                      <button
                        key={task.id}
                        type="button"
                        onClick={() =>
                          setCommentTarget({ projectId: project.id, taskId: task.id })
                        }
                        className={`w-full text-start px-2 py-1 rounded-[8px] text-[11px] font-medium truncate transition-opacity hover:opacity-85 ${
                          task.status === 'done'
                            ? 'bg-emerald-50 text-emerald-800'
                            : task.status === 'in_progress'
                              ? 'bg-[#0071e3]/10 text-[#0066cc]'
                              : 'bg-[#f5f5f7] text-[#1d1d1f]'
                        }`}
                      >
                        {project.code}: {pickText(task.title, locale)}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Gantt Timeline Bars */}
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 space-y-4">
            <h3 className="font-display text-[16px] font-semibold text-[#1d1d1f]">
              {t(locale, 'projectsGanttTitle')}
            </h3>

            {filteredProjects.map((project) => (
              <div key={project.id} className="space-y-2.5 pt-2 border-t border-[#f5f5f7] first:border-t-0 first:pt-0">
                <div className="flex items-center justify-between text-[13px]">
                  <span className="font-semibold text-[#1d1d1f]">
                    <span className="font-mono text-[#0066cc] me-2">
                      {project.code}
                    </span>
                    {pickText(project.title, locale)}
                  </span>
                  <span className="text-[12px] text-[#6e6e73] tabular-nums">
                    {formatNumber(project.tasks.length, locale)} {t(locale, 'tasks')}
                  </span>
                </div>

                {project.tasks.length === 0 ? (
                  <div className="text-[12.5px] text-[#86868b]">
                    {t(locale, 'projectsNoTasksInCol')}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {project.tasks.map((task) => {
                      const endMs = task.dueDate
                        ? new Date(task.dueDate).getTime()
                        : new Date(project.createdAt).getTime() + 7 * 86400000;
                      const startMs = Math.min(
                        endMs - 3 * 86400000,
                        new Date(project.createdAt).getTime(),
                      );
                      const clampedStart = Math.max(ganttWindow.startMs, startMs);
                      const clampedEnd = Math.min(ganttWindow.endMs, Math.max(clampedStart + 86400000, endMs));
                      const leftPct = Math.max(
                        0,
                        Math.min(92, ((clampedStart - ganttWindow.startMs) / ganttWindow.totalMs) * 100),
                      );
                      const widthPct = Math.max(
                        8,
                        Math.min(100 - leftPct, ((clampedEnd - clampedStart) / ganttWindow.totalMs) * 100),
                      );

                      return (
                        <div
                          key={task.id}
                          className="grid grid-cols-12 gap-3 items-center text-[12.5px]"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setCommentTarget({
                                projectId: project.id,
                                taskId: task.id,
                              })
                            }
                            className="col-span-12 sm:col-span-4 text-start truncate font-medium text-[#1d1d1f] hover:text-[#0066cc]"
                          >
                            {pickText(task.title, locale)}
                          </button>
                          <div className="col-span-9 sm:col-span-6 h-6 bg-[#f5f5f7] rounded-full relative overflow-hidden">
                            <div
                              style={{
                                left: `${leftPct}%`,
                                width: `${widthPct}%`,
                              }}
                              className={`absolute top-1 bottom-1 rounded-full ${
                                task.status === 'done'
                                  ? 'bg-emerald-500'
                                  : task.status === 'in_progress'
                                    ? 'bg-[#0071e3]'
                                    : 'bg-[#86868b]'
                              }`}
                            />
                          </div>
                          <div className="col-span-3 sm:col-span-2 text-end text-[11.5px] text-[#6e6e73] tabular-nums">
                            {task.dueDate
                              ? formatDate(task.dueDate, calendar, locale)
                              : '—'}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : (
        /* ==================== VIEW 4: TIME TRACKING & BILLING ==================== */
        <div className="space-y-6">
          {/* Dual-Mode Time Entry Card */}
          {canWrite && (
            <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex items-center gap-1 p-1 bg-[#e8e8ed]/80 rounded-full">
                  <button
                    type="button"
                    onClick={() => setTrackerMode('live')}
                    className={`px-4 py-1.5 text-[12.5px] font-medium rounded-full transition-all ${
                      trackerMode === 'live'
                        ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)]'
                        : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                    }`}
                  >
                    {t(locale, 'projectsLiveTab')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTrackerMode('manual')}
                    className={`px-4 py-1.5 text-[12.5px] font-medium rounded-full transition-all ${
                      trackerMode === 'manual'
                        ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)]'
                        : 'text-[#6e6e73] hover:text-[#1d1d1f]'
                    }`}
                  >
                    {t(locale, 'projectsManualTab')}
                  </button>
                </div>

                <label className="inline-flex items-center gap-2 text-[13px] text-[#1d1d1f] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={trackerBillable}
                    onChange={(e) => setTrackerBillable(e.target.checked)}
                    className="w-4 h-4 rounded accent-[#0071e3]"
                  />
                  {t(locale, 'projectsBillableLabel')}
                </label>
              </div>

              <form
                onSubmit={handleTrackerSubmit}
                className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
              >
                <div className="md:col-span-3">
                  <SearchableSelect<{
                    id: string;
                    code: string;
                    title: { fa: string; en: string };
                  }>
                    resource="projects"
                    value={trackerProjectId}
                    onChange={(id) => {
                      setTrackerProjectId(id);
                      setTrackerTaskId('');
                    }}
                    selectedLabel={(() => {
                      const prj = projectById.get(trackerProjectId);
                      return prj ? pickText(prj.title, locale) : undefined;
                    })()}
                    selectedSublabel={projectById.get(trackerProjectId)?.code}
                    placeholder={t(locale, 'projectsSourceProject')}
                    getOptionId={(p) => p.id}
                    getOptionLabel={(p) => pickText(p.title, locale)}
                    getOptionSublabel={(p) => p.code}
                  />
                </div>

                <div className="md:col-span-3">
                  <select
                    value={trackerTaskId}
                    onChange={(e) => setTrackerTaskId(e.target.value)}
                    className={PILL_SELECT}
                  >
                    <option value="">
                      {t(locale, 'projectsSelectTaskOptional')}
                    </option>
                    {trackerProjectTasks.map((tk) => (
                      <option key={tk.id} value={tk.id}>
                        {pickText(tk.title, locale)}
                      </option>
                    ))}
                  </select>
                </div>

                <div
                  className={
                    trackerMode === 'manual' ? 'md:col-span-3' : 'md:col-span-4'
                  }
                >
                  <input
                    type="text"
                    value={trackerDesc}
                    onChange={(e) => setTrackerDesc(e.target.value)}
                    placeholder={t(locale, 'projectsWorkDescPh')}
                    className={PILL_INPUT}
                  />
                </div>

                {trackerMode === 'manual' && (
                  <div className="md:col-span-1">
                    <input
                      type="number"
                      min={1}
                      max={1440}
                      value={trackerDurationMin}
                      onChange={(e) => setTrackerDurationMin(e.target.value)}
                      placeholder={t(locale, 'projectsDurationMinPh')}
                      className={`${PILL_INPUT} tabular-nums text-center`}
                    />
                  </div>
                )}

                <div className="md:col-span-2">
                  <button
                    type="submit"
                    disabled={trackerBusy || !trackerProjectId}
                    className="w-full px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-60 rounded-full inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    {trackerMode === 'live' ? (
                      <>
                        <Play className="w-3.5 h-3.5 fill-current" />
                        {t(locale, 'projectsStartTimer')}
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" />
                        {t(locale, 'projectsLogManual')}
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Ready to Invoice Cards */}
          {readyToInvoiceProjects.length > 0 && (
            <div className="space-y-3">
              <div className="text-[13px] font-semibold text-[#1d1d1f]">
                {t(locale, 'projectsReadyToInvoiceTitle')}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {readyToInvoiceProjects.map(
                  ({ project, totalMinutes, amountUsd }) => {
                    const party = partyById.get(project.partyId);
                    return (
                      <div
                        key={project.id}
                        className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-5 flex flex-wrap items-center justify-between gap-4"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-[12px] text-[#6e6e73]">
                            <span className="font-mono font-semibold text-[#0066cc]">
                              {project.code}
                            </span>
                            {party && (
                              <>
                                <span>·</span>
                                <span className="truncate">
                                  {pickText(party.name, locale)}
                                </span>
                              </>
                            )}
                          </div>
                          <div className="text-[15px] font-semibold text-[#1d1d1f] mt-0.5 truncate">
                            {pickText(project.title, locale)}
                          </div>
                          <div className="mt-1 flex items-center gap-2 text-[12.5px] text-[#6e6e73] tabular-nums">
                            <span>{formatDurationShort(totalMinutes)}</span>
                            <span>·</span>
                            <span className="font-semibold text-[#1d1d1f]">
                              {formatMoney(amountUsd, currency, locale)}
                            </span>
                          </div>
                        </div>

                        {canInvoice && (
                          <button
                            type="button"
                            disabled={invoicingProjectId === project.id}
                            onClick={() => handleGenerateInvoice(project.id)}
                            className="px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-60 rounded-full inline-flex items-center gap-1.5 transition-colors shrink-0"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            {t(locale, 'projectsGenerateInvoiceBtn')}
                          </button>
                        )}
                      </div>
                    );
                  },
                )}
              </div>
            </div>
          )}

          {/* Time Entries Table */}
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#e5e5ea] bg-[#fbfbfd] flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-[#86868b] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={timeQuery}
                  onChange={(e) => {
                    setTimeQuery(e.target.value);
                    setTimePage(1);
                  }}
                  placeholder={t(locale, 'pagSearchRecordsPh')}
                  className="w-full h-9 rounded-full bg-white border border-[#d2d2d7] ps-9 pe-4 text-[13px] text-[#1d1d1f] placeholder:text-[#86868b] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none"
                />
              </div>
            </div>
            {timeEntriesQuery.items.length === 0 ? (
              <div className="px-6 py-12 text-center text-[13.5px] text-[#86868b]">
                {timeQuery
                  ? t(locale, 'noResults')
                  : t(locale, 'projectsNoTimeEntries')}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[13.5px]">
                  <thead>
                    <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73]">
                      <th className="text-start font-medium px-6 py-3.5">
                        {t(locale, 'projectsColProjectTask')}
                      </th>
                      <th className="text-start font-medium px-4 py-3.5">
                        {t(locale, 'projectsColWorkDesc')}
                      </th>
                      <th className="text-start font-medium px-4 py-3.5">
                        {t(locale, 'projectsColMember')}
                      </th>
                      <th className="text-end font-medium px-4 py-3.5">
                        {t(locale, 'projectsColDuration')}
                      </th>
                      <th className="text-end font-medium px-4 py-3.5">
                        {t(locale, 'projectsColAmount')}
                      </th>
                      <th className="text-start font-medium px-4 py-3.5">
                        {t(locale, 'projectsColBilling')}
                      </th>
                      <th className="text-end font-medium px-6 py-3.5">
                        {t(locale, 'actions')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f5f5f7]">
                    {timeEntriesQuery.items.map((entry: TimeEntry) => {
                      const prj = projectById.get(entry.projectId);
                      const tsk = entry.taskId
                        ? taskById.get(entry.taskId)?.task
                        : undefined;
                      const linkedInv = entry.invoiceId
                        ? invoiceById.get(entry.invoiceId)
                        : undefined;
                      const isRunning = !entry.endedAt;
                      const amountUsd =
                        entry.billable && !isRunning
                          ? (entry.durationMinutes / 60) * entry.hourlyRateUsd
                          : 0;

                      return (
                        <tr
                          key={entry.id}
                          className="hover:bg-[#f5f5f7]/60 transition-colors"
                        >
                          <td className="px-6 py-3.5">
                            <div className="font-mono text-[12px] text-[#0066cc] font-medium">
                              {prj?.code ?? '—'}
                            </div>
                            {tsk && (
                              <div className="text-[12.5px] text-[#6e6e73] truncate max-w-[200px]">
                                {pickText(tsk.title, locale)}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-[#1d1d1f]">
                            <div className="font-medium">
                              {entry.description}
                            </div>
                            <div className="text-[11.5px] text-[#86868b] tabular-nums">
                              {formatDate(
                                entry.startedAt,
                                calendar,
                                locale,
                                true,
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-[#424245] whitespace-nowrap">
                            {entry.userName}
                          </td>
                          <td className="px-4 py-3.5 text-end font-mono tabular-nums whitespace-nowrap">
                            {isRunning ? (
                              <span className="text-rose-600 font-semibold">
                                {formatElapsedHms(entry.startedAt, nowMs)}
                              </span>
                            ) : (
                              <span className="text-[#1d1d1f] font-medium">
                                {formatDurationShort(entry.durationMinutes)}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-end font-mono tabular-nums whitespace-nowrap text-[#1d1d1f] font-medium">
                            {entry.billable && !isRunning
                              ? formatMoney(amountUsd, currency, locale)
                              : '—'}
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap text-[12.5px]">
                            {isRunning ? (
                              <span className="text-rose-600 font-medium">
                                {t(locale, 'projectsTimerRunning')}
                              </span>
                            ) : !entry.billable ? (
                              <span className="text-[#86868b]">
                                {t(locale, 'projectsNonBillableLabel')}
                              </span>
                            ) : entry.invoiceId ? (
                              <span className="text-emerald-700 font-medium font-mono text-[12px]">
                                {linkedInv?.number ??
                                  t(locale, 'projectsInvoicedLabel')}
                              </span>
                            ) : (
                              <span className="text-amber-700 font-medium">
                                {t(locale, 'projectsUnbilledLabel')}
                              </span>
                            )}
                          </td>
                          <td className="px-6 py-3.5 text-end whitespace-nowrap">
                            {isRunning && canWrite ? (
                              <button
                                type="button"
                                onClick={() => stopTimer(entry.id)}
                                className="px-3 py-1 text-[12px] font-medium bg-rose-500 hover:bg-rose-600 text-white rounded-full inline-flex items-center gap-1 transition-colors"
                              >
                                <Square className="w-2.5 h-2.5 fill-current" />
                                {t(locale, 'projectsStopTimer')}
                              </button>
                            ) : canWrite && !entry.invoiceId ? (
                              <button
                                type="button"
                                onClick={() => deleteTimeEntry(entry.id)}
                                className="text-[#86868b] hover:text-rose-600 p-1 transition-colors"
                                aria-label={t(locale, 'remove')}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            ) : (
                              <span className="text-[#d2d2d7]">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <PaginationBar
              page={timeEntriesQuery.page}
              pageSize={timeEntriesQuery.pageSize}
              total={timeEntriesQuery.total}
              totalPages={timeEntriesQuery.totalPages}
              loading={timeEntriesQuery.loading}
              onPageChange={setTimePage}
              onPageSizeChange={setTimePageSize}
            />
          </div>
        </div>
      )}

      {/* ==================== MODAL: NEW PROJECT ==================== */}
      {newProjectModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-[24px] w-full max-w-lg shadow-2xl border border-[#d2d2d7]/60 overflow-visible my-6">
            <div className="px-6 py-4 border-b border-[#f5f5f7] flex items-center justify-between">
              <h2 className="text-[16px] font-semibold text-[#1d1d1f]">
                {t(locale, 'newProject')}
              </h2>
              <button
                type="button"
                onClick={onCloseNewProjectModal}
                className="w-8 h-8 rounded-full hover:bg-[#f5f5f7] flex items-center justify-center text-[#6e6e73]"
                aria-label={t(locale, 'close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateProject} className="p-6 space-y-4">
              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5">
                  {t(locale, 'selectParty')}
                </label>
                <SearchableSelect<Party>
                  resource="parties"
                  value={prjPartyId}
                  onChange={(id) => setPrjPartyId(id)}
                  selectedLabel={(() => {
                    const p = partyById.get(prjPartyId);
                    return p ? pickText(p.name, locale) : undefined;
                  })()}
                  selectedSublabel={partyById.get(prjPartyId)?.code}
                  placeholder={t(locale, 'selectParty')}
                  getOptionId={(p) => p.id}
                  getOptionLabel={(p) => pickText(p.name, locale)}
                  getOptionSublabel={(p) => `${p.code} · ${p.email}`}
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5">
                  {t(locale, 'projectsProjectTitleLabel')}
                </label>
                <input
                  type="text"
                  required
                  value={prjTitle}
                  onChange={(e) => setPrjTitle(e.target.value)}
                  placeholder={t(locale, 'projectsProjectTitlePh')}
                  className={PILL_INPUT}
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5">
                  {t(locale, 'projectsHourlyRate')} ({currency})
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  required
                  value={prjRateInput}
                  onChange={(e) => setPrjRateInput(e.target.value)}
                  className={`${PILL_INPUT} tabular-nums`}
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5">
                  {t(locale, 'projectsProjectDescLabel')}
                </label>
                <textarea
                  rows={3}
                  value={prjDesc}
                  onChange={(e) => setPrjDesc(e.target.value)}
                  placeholder={t(locale, 'projectsProjectDescPh')}
                  className={ROUNDED_TEXTAREA}
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={onCloseNewProjectModal}
                  className="px-4 py-2 text-[13px] font-medium text-[#424245] hover:bg-[#f5f5f7] rounded-full transition-colors"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={prjSubmitting || !prjTitle.trim() || !prjPartyId}
                  className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-60 rounded-full transition-colors"
                >
                  {prjSubmitting
                    ? t(locale, 'savingEllipsis')
                    : t(locale, 'create')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: NEW TASK ==================== */}
      {newTaskModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-[24px] w-full max-w-lg shadow-2xl border border-[#d2d2d7]/60 overflow-visible my-6">
            <div className="px-6 py-4 border-b border-[#f5f5f7] flex items-center justify-between">
              <h2 className="text-[16px] font-semibold text-[#1d1d1f]">
                {t(locale, 'newTask')}
              </h2>
              <button
                type="button"
                onClick={() => setNewTaskModalOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-[#f5f5f7] flex items-center justify-center text-[#6e6e73]"
                aria-label={t(locale, 'close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateTask} className="p-6 space-y-4">
              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5">
                  {t(locale, 'projectsSourceProject')}
                </label>
                <SearchableSelect<{
                  id: string;
                  code: string;
                  title: { fa: string; en: string };
                }>
                  resource="projects"
                  value={taskProjectId}
                  onChange={(id) => setTaskProjectId(id)}
                  selectedLabel={(() => {
                    const prj = projectById.get(taskProjectId);
                    return prj ? pickText(prj.title, locale) : undefined;
                  })()}
                  selectedSublabel={projectById.get(taskProjectId)?.code}
                  placeholder={t(locale, 'projectsSourceProject')}
                  getOptionId={(p) => p.id}
                  getOptionLabel={(p) => pickText(p.title, locale)}
                  getOptionSublabel={(p) => p.code}
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5">
                  {t(locale, 'projectsTaskTitleLabel')}
                </label>
                <input
                  type="text"
                  required
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder={t(locale, 'projectsTaskTitlePh')}
                  className={PILL_INPUT}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5">
                    {t(locale, 'projectsAssigneeLabel')}
                  </label>
                  <input
                    type="text"
                    value={taskAssignee}
                    onChange={(e) => setTaskAssignee(e.target.value)}
                    placeholder={t(locale, 'projectsAssigneePh')}
                    className={PILL_INPUT}
                  />
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5">
                    {t(locale, 'projectsPriorityLabel')}
                  </label>
                  <select
                    value={taskPriority}
                    onChange={(e) =>
                      setTaskPriority(e.target.value as TaskPriority)
                    }
                    className={PILL_SELECT}
                  >
                    {PRIORITIES.map((prio) => (
                      <option key={prio} value={prio}>
                        {tTaskPriority(locale, prio)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5">
                    {t(locale, 'status')}
                  </label>
                  <select
                    value={taskStatus}
                    onChange={(e) =>
                      setTaskStatus(e.target.value as TaskStatus)
                    }
                    className={PILL_SELECT}
                  >
                    {KANBAN_COLUMNS.map((st) => (
                      <option key={st} value={st}>
                        {t(locale, st)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5">
                    {t(locale, 'projectsEstimateHoursLabel')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={taskEstimateHours}
                    onChange={(e) => setTaskEstimateHours(e.target.value)}
                    className={`${PILL_INPUT} tabular-nums`}
                  />
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5">
                    {t(locale, 'projectsDueDateLabel')}
                  </label>
                  <DatePicker
                    value={taskDueDate}
                    onChange={setTaskDueDate}
                    className={`${PILL_INPUT} tabular-nums`}
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setNewTaskModalOpen(false)}
                  className="px-4 py-2 text-[13px] font-medium text-[#424245] hover:bg-[#f5f5f7] rounded-full transition-colors"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={taskSubmitting || !taskTitle.trim()}
                  className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-60 rounded-full transition-colors"
                >
                  {taskSubmitting
                    ? t(locale, 'savingEllipsis')
                    : t(locale, 'create')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: TASK COMMENTS ==================== */}
      {commentTarget && (() => {
        const entry = taskById.get(commentTarget.taskId);
        if (!entry) return null;
        const comments = entry.task.comments ?? [];
        return (
          <div
            className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
            onClick={() => setCommentTarget(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-[24px] w-full max-w-lg shadow-2xl border border-[#d2d2d7]/60 p-6 space-y-4 my-6"
            >
              <div className="flex items-start justify-between gap-3 border-b border-[#f5f5f7] pb-3.5">
                <div>
                  <div className="text-[11.5px] font-mono text-[#0066cc]">
                    {entry.project.code}
                  </div>
                  <h3 className="text-[17px] font-semibold text-[#1d1d1f]">
                    {pickText(entry.task.title, locale)}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setCommentTarget(null)}
                  aria-label={t(locale, 'close')}
                  className="w-8 h-8 rounded-full hover:bg-[#f5f5f7] flex items-center justify-center text-[#6e6e73]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2.5 max-h-64 overflow-y-auto">
                {comments.length === 0 ? (
                  <div className="py-6 text-center text-[13px] text-[#86868b]">
                    {t(locale, 'projectsNoComments')}
                  </div>
                ) : (
                  comments.map((cm) => (
                    <div
                      key={cm.id}
                      className="p-3 bg-[#f5f5f7]/70 rounded-[14px] space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11.5px] text-[#6e6e73]">
                        <span className="font-semibold text-[#1d1d1f]">
                          {cm.authorName}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="tabular-nums">
                            {formatDate(cm.createdAt, calendar, locale, true)}
                          </span>
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() =>
                                void deleteTaskComment(
                                  entry.project.id,
                                  entry.task.id,
                                  cm.id,
                                )
                              }
                              aria-label={t(locale, 'remove')}
                              className="text-[#86868b] hover:text-rose-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-[13px] text-[#1d1d1f] whitespace-pre-wrap">
                        {cm.content}
                      </p>
                    </div>
                  ))
                )}
              </div>

              {canWrite && (
                <form onSubmit={handleAddComment} className="space-y-2.5 pt-2 border-t border-[#f5f5f7]">
                  <textarea
                    rows={2}
                    required
                    value={commentInput}
                    onChange={(e) => setCommentInput(e.target.value)}
                    placeholder={t(locale, 'projectsCommentPh')}
                    className={ROUNDED_TEXTAREA}
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={commentBusy || !commentInput.trim()}
                      className="px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
                    >
                      {commentBusy
                        ? t(locale, 'savingEllipsis')
                        : t(locale, 'projectsPostCommentBtn')}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
}
