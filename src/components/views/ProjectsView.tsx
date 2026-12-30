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
  GripVertical,
  ListChecks,
  MessageSquare,
  Pencil,
  Play,
  Plus,
  Printer,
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
  usdToCurrencyInput,
} from '../../lib/format';
import {
  GREGORIAN_WEEKDAYS_EN,
  GREGORIAN_WEEKDAYS_FA,
  JALALI_WEEKDAYS_EN,
  JALALI_WEEKDAYS_FA,
  getGregorianMonthLength,
  getGregorianMonthName,
  getJalaliMonthLength,
  getJalaliMonthName,
  getTodayIsoDate,
  gregorianToJalali,
  jalaliToGregorian,
  parseIsoDateParts,
  toIsoDateString,
} from '../../lib/jalali';
import { t, tTaskPriority } from '../../lib/i18n';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type {
  Party,
  Project,
  TaskPriority,
  TaskStatus,
  TimeEntry,
  WorkspaceTask,
  WorkspaceTaskType,
} from '../../types/os';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { DatePicker } from '../ui/DatePicker';
import { PaginationBar } from '../ui/PaginationBar';
import { PrintableReportModal } from '../ui/PrintableReportModal';
import { ResponsiveDataView } from '../ui/ResponsiveDataView';
import { SearchableSelect } from '../ui/SearchableSelect';
import { ViewModeSwitcher } from '../ui/ViewModeSwitcher';
import { TaskDetailDrawer } from './TaskDetailDrawer';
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
  'w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:outline-none focus:bg-white focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]';
const PILL_SELECT =
  'w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:outline-none focus:bg-white focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]';
const ROUNDED_TEXTAREA =
  'w-full px-4 py-2.5 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[18px] focus:outline-none focus:bg-white focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors resize-none dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]';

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
      return 'text-rose-600 font-semibold dark:text-rose-400';
    case 'high':
      return 'text-amber-700 font-medium dark:text-amber-400';
    case 'medium':
      return 'text-[#0066cc] font-medium dark:text-[#2997ff]';
    case 'low':
    default:
      return 'text-[#6e6e73] dark:text-[#a1a1a6]';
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
    createProject,
    updateProject,
    startTimer,
    stopTimer,
    logManualTime,
    deleteTimeEntry,
    invoiceProjectTime,
    completeProject,
    createWorkspaceTask,
    updateWorkspaceTask,
    deleteWorkspaceTask,
    createTaskSubtask,
    toggleTaskSubtask,
    deleteTaskSubtask,
  } = useWorkspace();

  const { locale, calendar, currency } = state.config;
  const canWrite = hasPermission('projects:write');
  const canManageTasks =
    canWrite ||
    user?.role === 'owner' ||
    user?.role === 'admin' ||
    user?.role === 'manager' ||
    user?.role === 'member' ||
    hasPermission('crm:write') ||
    hasPermission('sales:write');
  const canInvoice =
    hasPermission('projects:write') && hasPermission('sales:confirm');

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
    currentStatus: TaskStatus;
  } | null>(null);
  const [dragOverCol, setDragOverCol] = useState<TaskStatus | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [timeReportOpen, setTimeReportOpen] = useState(false);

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

  // New / Edit Project modal state
  const defaultRateForCurrency =
    currency === 'IRT' ? '4500000' : currency === 'EUR' ? '80' : '85';
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [prjPartyId, setPrjPartyId] = useState(state.parties[0]?.id ?? '');
  const [prjTitle, setPrjTitle] = useState('');
  const [prjDesc, setPrjDesc] = useState('');
  const [prjStatus, setPrjStatus] = useState<'planning' | 'active' | 'completed'>('active');
  const [prjRateInput, setPrjRateInput] = useState(defaultRateForCurrency);
  const [prjSubmitting, setPrjSubmitting] = useState(false);

  const [pendingDelete, setPendingDelete] = useState<
    | { kind: 'task'; id: string; label: string }
    | { kind: 'timeEntry'; id: string; label: string }
    | null
  >(null);

  const isProjectModalOpen = newProjectModalOpen || Boolean(editingProject);

  const openEditProjectModal = (project: Project) => {
    setEditingProject(project);
    setPrjPartyId(project.partyId);
    setPrjTitle(pickText(project.title, locale));
    setPrjDesc(project.description ?? '');
    setPrjStatus(project.status);
    setPrjRateInput(
      project.hourlyRateUsd > 0
        ? String(usdToCurrencyInput(project.hourlyRateUsd, currency))
        : '0',
    );
  };

  const closeProjectModal = () => {
    setEditingProject(null);
    onCloseNewProjectModal();
  };

  useEffect(() => {
    if (newProjectModalOpen && !editingProject) {
      setPrjTitle('');
      setPrjDesc('');
      setPrjStatus('active');
      if (!prjPartyId && state.parties[0]) {
        setPrjPartyId(state.parties[0].id);
      }
      setPrjRateInput(
        currency === 'IRT' ? '4500000' : currency === 'EUR' ? '80' : '85',
      );
    }
  }, [newProjectModalOpen, editingProject, state.parties, prjPartyId, currency]);

  // Unified New / Edit Task modal state
  const [newTaskModalOpen, setNewTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<WorkspaceTask | null>(null);
  const [taskProjectId, setTaskProjectId] = useState(
    state.projects[0]?.id ?? '',
  );
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDescription, setTaskDescription] = useState('');
  const [taskType, setTaskType] = useState<WorkspaceTaskType>('todo');
  const [taskAssigneeUserId, setTaskAssigneeUserId] = useState(user?.id ?? '');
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

  // Calendar / Timeline & Task Comments state (supports both Jalali & Gregorian)
  const todayIso = useMemo(() => getTodayIsoDate(), []);
  const todayGreg = useMemo(
    () => parseIsoDateParts(todayIso) ?? { gy: 2026, gm: 12, gd: 20 },
    [todayIso],
  );
  const todayJalali = useMemo(
    () => gregorianToJalali(todayGreg.gy, todayGreg.gm, todayGreg.gd),
    [todayGreg],
  );
  const [calYear, setCalYear] = useState<number>(() =>
    calendar === 'jalali' ? todayJalali.jy : todayGreg.gy,
  );
  const [calMonth, setCalMonth] = useState<number>(() =>
    calendar === 'jalali' ? todayJalali.jm : todayGreg.gm,
  );

  useEffect(() => {
    if (calendar === 'jalali') {
      setCalYear(todayJalali.jy);
      setCalMonth(todayJalali.jm);
    } else {
      setCalYear(todayGreg.gy);
      setCalMonth(todayGreg.gm);
    }
  }, [calendar, todayJalali, todayGreg]);

  // Selected task for detail drawer (always reflects latest store state)
  const selectedTask = useMemo(
    () =>
      selectedTaskId
        ? (state.workspaceTasks ?? []).find((t) => t.id === selectedTaskId) ??
          null
        : null,
    [selectedTaskId, state.workspaceTasks],
  );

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

  // Single source of truth: all tasks linked to projects come from workspaceTasks
  const tasksByProject = useMemo(() => {
    const map = new Map<string, WorkspaceTask[]>();
    for (const wt of state.workspaceTasks ?? []) {
      if (wt.entityType !== 'project' || !wt.entityId) continue;
      const list = map.get(wt.entityId) ?? [];
      list.push(wt);
      map.set(wt.entityId, list);
    }
    return map;
  }, [state.workspaceTasks]);

  const taskById = useMemo(() => {
    const map = new Map<string, { task: WorkspaceTask; project: Project }>();
    for (const [projectId, tasks] of tasksByProject.entries()) {
      const project = projectById.get(projectId);
      if (!project) continue;
      for (const task of tasks) {
        map.set(task.id, { task, project });
      }
    }
    return map;
  }, [tasksByProject, projectById]);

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

  // KPI metrics (computed once from unified tasksByProject)
  const kpis = useMemo(() => {
    const activeProjectsCount = state.projects.filter(
      (p) => p.status === 'active',
    ).length;
    let totalTasks = 0;
    let doneTasks = 0;
    for (const p of filteredProjects) {
      const prjTasks = tasksByProject.get(p.id) ?? [];
      totalTasks += prjTasks.length;
      doneTasks += prjTasks.filter((tk) => tk.status === 'done').length;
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
  }, [
    state.projects,
    filteredProjects,
    filteredTimeEntries,
    tasksByProject,
  ]);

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

  // Unified flat tasks for Kanban board & Timeline
  interface ProjectBoardItem {
    id: string;
    project: Project;
    task: WorkspaceTask;
  }

  const kanbanTasks = useMemo<ProjectBoardItem[]>(() => {
    const list: ProjectBoardItem[] = [];
    for (const project of filteredProjects) {
      const prjTasks = tasksByProject.get(project.id) ?? [];
      for (const task of prjTasks) {
        list.push({ id: task.id, project, task });
      }
    }
    return list;
  }, [filteredProjects, tasksByProject]);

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
    setEditingTask(null);
    setTaskProjectId(targetProject);
    setTaskStatus(presetStatus);
    setTaskPriority('medium');
    setTaskType('todo');
    setTaskTitle('');
    setTaskDescription('');
    setTaskAssigneeUserId(user?.id ?? '');
    setTaskEstimateHours('2');
    setTaskDueDate('');
    setNewTaskModalOpen(true);
  };

  const openEditTaskModal = (task: WorkspaceTask) => {
    setEditingTask(task);
    setTaskProjectId(
      task.entityType === 'project' && task.entityId
        ? task.entityId
        : state.projects[0]?.id ?? '',
    );
    setTaskTitle(task.title);
    setTaskDescription(task.description ?? '');
    setTaskType(task.taskType);
    setTaskAssigneeUserId(task.assigneeUserId ?? '');
    setTaskStatus(task.status);
    setTaskPriority(task.priority);
    const estMins = task.estimatedMinutes ?? 120;
    setTaskEstimateHours(
      estMins > 0 ? String(Number((estMins / 60).toFixed(2))) : '0',
    );
    setTaskDueDate(task.dueAt ? task.dueAt.slice(0, 10) : '');
    setNewTaskModalOpen(true);
  };

  const handleCreateProject = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = prjTitle.trim();
    if (!trimmed || (!editingProject && !prjPartyId)) return;
    setPrjSubmitting(true);
    const rateNum = Number(prjRateInput);
    const hourlyRateUsd =
      Number.isFinite(rateNum) && rateNum >= 0
        ? currencyInputToUsd(rateNum, currency)
        : 85;
    let ok = false;
    if (editingProject) {
      ok = await updateProject(editingProject.id, {
        titleFa: locale === 'fa' ? trimmed : editingProject.title.fa,
        titleEn: locale === 'en' ? trimmed : editingProject.title.en,
        partyId: prjPartyId || null,
        status: prjStatus,
        hourlyRateUsd,
        description: prjDesc.trim(),
      });
    } else {
      ok = await createProject({
        partyId: prjPartyId,
        titleFa: trimmed,
        titleEn: trimmed,
        description: prjDesc.trim() || undefined,
        hourlyRateUsd,
      });
    }
    setPrjSubmitting(false);
    if (ok) {
      setPrjTitle('');
      setPrjDesc('');
      closeProjectModal();
    }
  };

  const handleSaveTask = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = taskTitle.trim();
    if (!trimmed || !taskProjectId) return;
    setTaskSubmitting(true);
    const estHours = Number(taskEstimateHours);
    const estimatedMinutes =
      Number.isFinite(estHours) && estHours >= 0
        ? Math.round(estHours * 60)
        : 120;
    let ok = false;
    if (editingTask) {
      ok = await updateWorkspaceTask(editingTask.id, {
        title: trimmed,
        description: taskDescription.trim(),
        taskType,
        status: taskStatus,
        priority: taskPriority,
        assigneeUserId: taskAssigneeUserId || null,
        dueAt: taskDueDate || null,
        estimatedMinutes,
        entityType: 'project',
        entityId: taskProjectId,
      });
    } else {
      ok = await createWorkspaceTask({
        title: trimmed,
        description: taskDescription.trim() || undefined,
        taskType,
        status: taskStatus,
        priority: taskPriority,
        assigneeUserId: taskAssigneeUserId || undefined,
        dueAt: taskDueDate || undefined,
        estimatedMinutes,
        entityType: 'project',
        entityId: taskProjectId,
      });
    }
    setTaskSubmitting(false);
    if (ok) {
      setNewTaskModalOpen(false);
      setEditingTask(null);
      setTaskTitle('');
      setTaskDescription('');
    }
  };

  const handleAddSubtask = async (e: FormEvent, taskId: string) => {
    e.preventDefault();
    const title = (subtaskDrafts[taskId] ?? '').trim();
    if (!title) return;
    const ok = await createTaskSubtask(taskId, title);
    if (ok) {
      setSubtaskDrafts((prev) => ({ ...prev, [taskId]: '' }));
    }
  };

  const handleQuickTaskTimer = async (project: Project, task: WorkspaceTask) => {
    if (!canWrite) return;
    if (activeTimer && activeTimer.taskId === task.id) {
      await stopTimer(activeTimer.id);
      return;
    }
    await startTimer({
      projectId: project.id,
      taskId: task.id,
      description: task.title,
      billable: true,
    });
  };

  const handleTrackerSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!trackerProjectId) return;
    const chosenTask = trackerTaskId ? taskById.get(trackerTaskId)?.task : null;
    const desc =
      trackerDesc.trim() ||
      (chosenTask ? chosenTask.title : '') ||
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

  const timelineCalendar = useMemo(() => {
    if (calendar === 'jalali') {
      const len = getJalaliMonthLength(calYear, calMonth);
      const firstGreg = jalaliToGregorian(calYear, calMonth, 1);
      const lastGreg = jalaliToGregorian(calYear, calMonth, len);
      const jsDow = new Date(
        firstGreg.gy,
        firstGreg.gm - 1,
        firstGreg.gd,
      ).getDay();
      const startOffset = (jsDow + 1) % 7; // Saturday = 0
      const cells: Array<{ iso: string | null; day: number | null }> =
        Array.from({ length: startOffset }, () => ({ iso: null, day: null }));
      for (let d = 1; d <= len; d += 1) {
        const g = jalaliToGregorian(calYear, calMonth, d);
        cells.push({ iso: toIsoDateString(g), day: d });
      }
      while (cells.length % 7 !== 0) cells.push({ iso: null, day: null });
      const startMs = new Date(
        firstGreg.gy,
        firstGreg.gm - 1,
        firstGreg.gd,
      ).getTime();
      const endMs =
        new Date(lastGreg.gy, lastGreg.gm - 1, lastGreg.gd).getTime() +
        86400000;
      return {
        monthTitle: `${getJalaliMonthName(calMonth, locale)} ${formatNumber(calYear, locale)}`,
        weekdays: locale === 'fa' ? JALALI_WEEKDAYS_FA : JALALI_WEEKDAYS_EN,
        cells,
        startMs,
        endMs,
        totalMs: Math.max(1, endMs - startMs),
      };
    }

    const len = getGregorianMonthLength(calYear, calMonth);
    const startOffset = new Date(calYear, calMonth - 1, 1).getDay();
    const cells: Array<{ iso: string | null; day: number | null }> =
      Array.from({ length: startOffset }, () => ({ iso: null, day: null }));
    for (let d = 1; d <= len; d += 1) {
      cells.push({
        iso: toIsoDateString({ gy: calYear, gm: calMonth, gd: d }),
        day: d,
      });
    }
    while (cells.length % 7 !== 0) cells.push({ iso: null, day: null });
    const startMs = new Date(calYear, calMonth - 1, 1).getTime();
    const endMs = new Date(calYear, calMonth - 1, len).getTime() + 86400000;
    return {
      monthTitle: `${getGregorianMonthName(calMonth, locale)} ${formatNumber(calYear, locale)}`,
      weekdays: locale === 'fa' ? GREGORIAN_WEEKDAYS_FA : GREGORIAN_WEEKDAYS_EN,
      cells,
      startMs,
      endMs,
      totalMs: Math.max(1, endMs - startMs),
    };
  }, [calendar, calYear, calMonth, locale]);

  const ganttWindow = {
    startMs: timelineCalendar.startMs,
    endMs: timelineCalendar.endMs,
    totalMs: timelineCalendar.totalMs,
  };

  const handlePrevCalMonth = () => {
    if (calMonth === 1) {
      setCalMonth(12);
      setCalYear((y) => y - 1);
    } else {
      setCalMonth((m) => m - 1);
    }
  };

  const handleNextCalMonth = () => {
    if (calMonth === 12) {
      setCalMonth(1);
      setCalYear((y) => y + 1);
    } else {
      setCalMonth((m) => m + 1);
    }
  };

  const handleJumpTodayCal = () => {
    if (calendar === 'jalali') {
      setCalYear(todayJalali.jy);
      setCalMonth(todayJalali.jm);
    } else {
      setCalYear(todayGreg.gy);
      setCalMonth(todayGreg.gm);
    }
  };

  const trackerProjectTasks = useMemo(() => {
    return tasksByProject.get(trackerProjectId) ?? [];
  }, [tasksByProject, trackerProjectId]);

  const activeTimerProject = activeTimer
    ? projectById.get(activeTimer.projectId)
    : null;

  const renderSubtaskPanel = (task: WorkspaceTask) => {
    const subtasks = task.subtasks ?? [];
    return (
      <div className="mt-3 pt-3 border-t border-[#f5f5f7] space-y-2 dark:border-[#2c2c2e]">
        {subtasks.map((sub) => (
          <div
            key={sub.id}
            className="flex items-center justify-between gap-2 text-[12.5px] group"
          >
            <button
              type="button"
              disabled={!canManageTasks}
              onClick={() => toggleTaskSubtask(sub.id, !sub.completed)}
              className="flex items-center gap-2 text-start flex-1 min-w-0 disabled:cursor-default"
            >
              <span
                className={`w-4 h-4 rounded-[5px] border flex items-center justify-center shrink-0 transition-colors ${
                  sub.completed
                    ? 'bg-[#0071e3] border-[#0071e3] text-white'
                    : 'border-[#d2d2d7] bg-white hover:border-[#0071e3] dark:border-[#38383a] dark:bg-[#1c1c1e]'
                }`}
              >
                {sub.completed && <Check className="w-2.5 h-2.5" />}
              </span>
              <span
                className={`truncate ${
                  sub.completed
                    ? 'line-through text-[#86868b] dark:text-[#8e8e93]'
                    : 'text-[#1d1d1f] dark:text-[#f5f5f7]'
                }`}
              >
                {sub.title}
              </span>
            </button>
            {canManageTasks && (
              <button
                type="button"
                onClick={() => deleteTaskSubtask(sub.id)}
                className="text-[#86868b] hover:text-rose-600 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity p-0.5 shrink-0 dark:text-[#8e8e93] dark:hover:text-rose-300"
                aria-label={t(locale, 'remove')}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ))}

        {canManageTasks && (
          <form
            onSubmit={(e) => handleAddSubtask(e, task.id)}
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
              className="flex-1 min-w-0 px-3 py-1.5 text-[12px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:outline-none focus:bg-white focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
            />
            <button
              type="submit"
              className="w-7 h-7 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#1d1d1f] flex items-center justify-center shrink-0 transition-colors dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:text-[#f5f5f7]"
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
      {/* KPI Summary Strip (2x2 on Mobile) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-[#d2d2d7]/60 rounded-[16px] sm:rounded-[18px] p-3.5 sm:p-5 min-w-0 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="text-[12px] font-medium text-[#6e6e73] truncate dark:text-[#a1a1a6]">
            {t(locale, 'projectsKpiActive')}
          </div>
          <div className="mt-1.5 sm:mt-2 flex flex-wrap items-baseline justify-between gap-1.5">
            <span className="text-[20px] sm:text-[26px] font-semibold tracking-tight text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
              {formatNumber(kpis.activeProjectsCount, locale)}
            </span>
            <span className="text-[11.5px] sm:text-[12.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
              {formatNumber(kpis.doneTasks, locale)}/{formatNumber(kpis.totalTasks, locale)}
            </span>
          </div>
        </div>

        <div className="bg-white border border-[#d2d2d7]/60 rounded-[16px] sm:rounded-[18px] p-3.5 sm:p-5 min-w-0 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="text-[12px] font-medium text-[#6e6e73] truncate dark:text-[#a1a1a6]">
            {t(locale, 'projectsKpiLoggedHours')}
          </div>
          <div className="mt-1.5 sm:mt-2 text-[20px] sm:text-[26px] font-semibold tracking-tight text-[#1d1d1f] tabular-nums truncate dark:text-[#f5f5f7]">
            {formatNumber(Number(kpis.totalLoggedHours.toFixed(1)), locale)}h
          </div>
        </div>

        <div className="bg-white border border-[#d2d2d7]/60 rounded-[16px] sm:rounded-[18px] p-3.5 sm:p-5 min-w-0 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="text-[12px] font-medium text-[#6e6e73] truncate dark:text-[#a1a1a6]">
            {t(locale, 'projectsKpiUnbilledValue')}
          </div>
          <div className="mt-1.5 sm:mt-2 text-[20px] sm:text-[26px] font-semibold tracking-tight text-[#0066cc] tabular-nums truncate dark:text-[#2997ff]">
            {formatMoney(kpis.unbilledUsd, currency, locale)}
          </div>
        </div>

        <div
          className={`border rounded-[16px] sm:rounded-[18px] p-3.5 sm:p-5 min-w-0 transition-colors ${
            activeTimer
              ? 'bg-[#1d1d1f] border-[#1d1d1f] text-white dark:bg-[#f5f5f7] dark:border-[#f5f5f7] dark:text-[#1d1d1f]'
              : 'bg-white border-[#d2d2d7]/60 text-[#1d1d1f] dark:bg-[#1c1c1e] dark:border-[#38383a]/60 dark:text-[#f5f5f7]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-[12px] font-medium ${
                activeTimer ? 'text-white/70' : 'text-[#6e6e73] dark:text-[#a1a1a6]'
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
              <span className="text-[14px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {t(locale, 'projectsTimerIdle')}
              </span>
              {canWrite && state.projects.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('time');
                    setTrackerMode('live');
                  }}
                  className="px-3 py-1 text-[12px] font-medium text-[#0066cc] hover:bg-[#f5f5f7] rounded-full inline-flex items-center gap-1 transition-colors dark:text-[#2997ff] dark:hover:bg-[#2c2c2e]"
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
        <h2 className="font-display text-[20px] font-semibold text-[#1d1d1f] tracking-tight dark:text-[#f5f5f7]">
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
            <div className="hidden md:block">
              <ViewModeSwitcher
                value={listDisplayMode}
                onChange={setListDisplayMode}
                locale={locale}
              />
            </div>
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
                    const prjTasks = tasksByProject.get(project.id) ?? [];
                    const doneCount = prjTasks.filter(
                      (tk) => tk.status === 'done',
                    ).length;
                    const unbilled = unbilledByProjectId.get(project.id);
                    return [
                      project.code,
                      pickText(project.title, locale),
                      party ? pickText(party.name, locale) : '',
                      t(locale, project.status),
                      doneCount,
                      prjTasks.length,
                      formatMoney(project.hourlyRateUsd, currency, locale),
                      formatMoney(unbilled?.amountUsd ?? 0, currency, locale),
                    ];
                  }),
                );
              }}
              className="px-3.5 py-2 text-[13px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] hover:bg-[#f5f5f7] rounded-full inline-flex items-center gap-1.5 transition-colors dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:bg-[#2c2c2e]"
            >
              <Download className="w-3.5 h-3.5 text-[#6e6e73] dark:text-[#a1a1a6]" />
              {locale === 'fa' ? 'خروجی CSV' : 'Export CSV'}
            </button>
          )}

          {canWrite && state.projects.length > 0 && (
            <button
              type="button"
              onClick={() => openNewTaskModal()}
              className="px-4 py-2 text-[13px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] hover:bg-[#f5f5f7] rounded-full inline-flex items-center gap-1.5 transition-colors dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:bg-[#2c2c2e]"
            >
              <Plus className="w-3.5 h-3.5" />
              {t(locale, 'newTask')}
            </button>
          )}
        </div>
      </div>

      {/* Empty state if zero projects */}
      {state.projects.length === 0 ? (
        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-12 text-center text-[14px] text-[#6e6e73] dark:bg-[#1c1c1e] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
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
                  if (!canManageTasks) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverCol !== colStatus) setDragOverCol(colStatus);
                }}
                onDragLeave={(e) => {
                  if (
                    dragOverCol === colStatus &&
                    !e.currentTarget.contains(e.relatedTarget as Node | null)
                  ) {
                    setDragOverCol(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverCol(null);
                  let payload = draggingTask;
                  if (!payload) {
                    const raw = e.dataTransfer.getData('text/plain');
                    if (raw) {
                      try {
                        payload = JSON.parse(raw) as typeof draggingTask;
                      } catch {
                        payload = null;
                      }
                    }
                  }
                  setDraggingTask(null);
                  if (!payload || payload.currentStatus === colStatus) return;
                  if (!canManageTasks) return;
                  void updateWorkspaceTask(payload.taskId, {
                    status: colStatus,
                  });
                }}
                className={`rounded-[18px] p-3.5 border-2 transition-all min-h-[340px] ${
                  isOver
                    ? 'bg-[#0071e3]/[0.07] dark:bg-[#2997ff]/12 border-[#0071e3] dark:border-[#2997ff] border-dashed'
                    : 'bg-[#e8e8ed]/50 border-transparent dark:bg-[#161618] dark:border-[#2c2c2e]/80'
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
                    <span className="text-[13.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {t(locale, colStatus)}
                    </span>
                    <span className="text-[12px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                      {formatNumber(colItems.length, locale)}
                    </span>
                  </div>
                  {canManageTasks && (
                    <button
                      type="button"
                      onClick={() => openNewTaskModal(undefined, colStatus)}
                      className="w-7 h-7 rounded-full hover:bg-white text-[#6e6e73] hover:text-[#1d1d1f] flex items-center justify-center transition-colors dark:hover:bg-[#1c1c1e] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                      aria-label={t(locale, 'newTask')}
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="space-y-3">
                  {colItems.length === 0 ? (
                    <div
                      className={`py-10 text-center text-[12.5px] rounded-[14px] transition-colors ${
                        isOver
                          ? 'text-[#0071e3] font-medium bg-white/60 dark:text-[#2997ff] dark:bg-[#1c1c1e]/60'
                          : 'text-[#86868b] dark:text-[#8e8e93]'
                      }`}
                    >
                      {isOver
                        ? locale === 'fa'
                          ? 'اینجا رها کنید'
                          : 'Drop here'
                        : t(locale, 'projectsNoTasksInCol')}
                    </div>
                  ) : (
                    colItems.map(({ project, task }) => {
                      const subtasks = task.subtasks ?? [];
                      const completedSubs = subtasks.filter(
                        (s) => s.completed,
                      ).length;
                      const isExpanded = Boolean(expandedTasks[task.id]);
                      const loggedMin = taskLoggedMinutes.get(task.id) ?? 0;
                      const estMin = task.estimatedMinutes ?? 0;
                      const isRunningThisTask = activeTimer?.taskId === task.id;

                      return (
                        <div
                          key={task.id}
                          draggable={canManageTasks}
                          onDragStart={(e) => {
                            const payload = {
                              projectId: project.id,
                              taskId: task.id,
                              currentStatus: task.status,
                            };
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData(
                              'text/plain',
                              JSON.stringify(payload),
                            );
                            setDraggingTask(payload);
                          }}
                          onDragEnd={() => {
                            setDraggingTask(null);
                            setDragOverCol(null);
                          }}
                          className={`bg-white border border-[#d2d2d7]/60 rounded-[14px] p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-all dark:bg-[#1c1c1e] dark:border-[#38383a]/60 ${
                            canManageTasks
                              ? 'cursor-grab active:cursor-grabbing'
                              : ''
                          } ${
                            draggingTask?.taskId === task.id
                              ? 'opacity-45 scale-[0.98]'
                              : 'hover:border-[#86868b]/60'
                          }`}
                        >
                          {/* Metadata line */}
                          <div className="flex items-center justify-between gap-2 text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              {canManageTasks && (
                                <GripVertical className="w-3.5 h-3.5 text-[#aeaeb2] shrink-0" />
                              )}
                              <span className="font-mono text-[#0066cc] font-medium dark:text-[#2997ff]">
                                {project.code}
                              </span>
                              <span>·</span>
                              <span className={priorityColorClass(task.priority)}>
                                {tTaskPriority(locale, task.priority)}
                              </span>
                              {task.dueAt && (
                                <>
                                  <span>·</span>
                                  <span className="tabular-nums">
                                    {formatDate(task.dueAt, calendar, locale)}
                                  </span>
                                </>
                              )}
                            </div>
                            {canManageTasks && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPendingDelete({
                                    kind: 'task',
                                    id: task.id,
                                    label: task.title,
                                  })
                                }
                                className="text-[#86868b] hover:text-rose-600 p-0.5 transition-colors shrink-0 dark:text-[#8e8e93] dark:hover:text-rose-300"
                                aria-label={t(locale, 'remove')}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          {/* Title & Assignee (click title to open unified Task Detail Drawer) */}
                          <button
                            type="button"
                            onClick={() => setSelectedTaskId(task.id)}
                            className="mt-2 text-start block w-full text-[14px] font-semibold text-[#1d1d1f] hover:text-[#0066cc] leading-snug transition-colors dark:text-[#f5f5f7] dark:hover:text-[#2997ff]"
                          >
                            {task.title}
                          </button>
                          {task.description && (
                            <p className="mt-1 text-[12px] text-[#6e6e73] line-clamp-2 dark:text-[#a1a1a6]">
                              {task.description}
                            </p>
                          )}
                          {task.assigneeName && (
                            <div className="mt-1 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                              {task.assigneeName}
                            </div>
                          )}

                          {/* Logged Time, Comments & Subtasks Toggle */}
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => toggleExpandTask(task.id)}
                                className="inline-flex items-center gap-1.5 hover:text-[#1d1d1f] transition-colors dark:hover:text-[#f5f5f7]"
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
                                onClick={() => setSelectedTaskId(task.id)}
                                className="inline-flex items-center gap-1 hover:text-[#0066cc] transition-colors tabular-nums dark:hover:text-[#2997ff]"
                                title={t(locale, 'projectsCommentsBtn')}
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                                <span>
                                  {formatNumber(task.comments?.length ?? 0, locale)}
                                </span>
                              </button>
                            </div>

                            {(loggedMin > 0 || estMin > 0) && (
                              <span className="inline-flex items-center gap-1 font-mono text-[11.5px] tabular-nums">
                                <Clock className="w-3 h-3" />
                                {formatDurationShort(loggedMin)}
                                {estMin > 0
                                  ? ` / ${formatDurationShort(estMin)}`
                                  : ''}
                              </span>
                            )}
                          </div>

                          {/* Expandable Subtasks */}
                          {isExpanded && renderSubtaskPanel(task)}

                          {/* Card Footer: Stage Select + Timer */}
                          <div className="mt-3.5 pt-3 border-t border-[#f5f5f7] flex items-center justify-between gap-2 dark:border-[#2c2c2e]">
                            {canManageTasks ? (
                              <select
                                value={task.status}
                                onChange={(e) =>
                                  void updateWorkspaceTask(task.id, {
                                    status: e.target.value as TaskStatus,
                                  })
                                }
                                className="px-3 py-1 text-[12px] bg-[#f5f5f7]/80 border border-[#d2d2d7] rounded-full text-[#1d1d1f] focus:outline-none focus:bg-white focus:border-[#0071e3] transition-colors dark:bg-[#2c2c2e]/80 dark:border-[#38383a] dark:text-[#f5f5f7] dark:focus:bg-[#1c1c1e]"
                              >
                                {KANBAN_COLUMNS.map((st) => (
                                  <option key={st} value={st}>
                                    {t(locale, st)}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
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
                                    : 'bg-[#f5f5f7] text-[#1d1d1f] hover:bg-[#e8e8ed] dark:bg-[#2c2c2e] dark:text-[#f5f5f7] dark:hover:bg-[#3a3a3c]'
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
              const prjTasks = tasksByProject.get(project.id) ?? [];
              const totalCount = prjTasks.length;
              const doneCount = prjTasks.filter(
                (tk) => tk.status === 'done',
              ).length;
              const progressPct =
                totalCount > 0
                  ? Math.round((doneCount / totalCount) * 100)
                  : 0;
              const unbilled = unbilledByProjectId.get(project.id);

              return (
                <div
                  key={project.id}
                  className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-5 flex flex-col justify-between gap-4 hover:border-[#0071e3]/40 transition-colors dark:bg-[#1c1c1e] dark:border-[#38383a]/60"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="font-mono font-semibold text-[#0066cc] dark:text-[#2997ff]">
                        {project.code}
                      </span>
                      <span
                        className={
                          project.status === 'completed'
                            ? 'text-emerald-700 font-medium dark:text-emerald-400'
                            : 'text-[#0066cc] font-medium dark:text-[#2997ff]'
                        }
                      >
                        {t(locale, project.status)}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-[16px] font-semibold text-[#1d1d1f] tracking-tight dark:text-[#f5f5f7]">
                        {pickText(project.title, locale)}
                      </h3>
                      {project.description && (
                        <p className="text-[12.5px] text-[#6e6e73] mt-1 line-clamp-2 dark:text-[#a1a1a6]">
                          {project.description}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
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
                        <span className="text-[#6e6e73] dark:text-[#a1a1a6]">
                          {locale === 'fa' ? 'پیشرفت وظایف' : 'Task progress'}
                        </span>
                        <span className="font-medium text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                          {formatNumber(doneCount, locale)}/
                          {formatNumber(totalCount, locale)} (
                          {formatNumber(progressPct, locale)}%)
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-[#f5f5f7] rounded-full overflow-hidden dark:bg-[#2c2c2e]">
                        <div
                          className="h-full bg-[#0071e3] rounded-full transition-all"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#f5f5f7] space-y-3 dark:border-[#2c2c2e]">
                    <div className="flex items-center justify-between text-[12.5px]">
                      <span className="text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                        {formatMoney(project.hourlyRateUsd, currency, locale)}
                        {t(locale, 'projectsPerHour')}
                      </span>
                      {unbilled && unbilled.amountUsd > 0 && (
                        <span className="font-semibold text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                          {formatMoney(unbilled.amountUsd, currency, locale)}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {canWrite && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditProjectModal(project)}
                            className="px-3 py-1.5 text-[12px] font-medium text-[#424245] bg-white border border-[#d2d2d7] hover:bg-[#f5f5f7] rounded-full inline-flex items-center gap-1 transition-colors dark:text-[#d1d1d6] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:bg-[#2c2c2e]"
                          >
                            <Pencil className="w-3 h-3" />
                            {locale === 'fa' ? 'ویرایش' : 'Edit'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openNewTaskModal(project.id)}
                            className="px-3 py-1.5 text-[12px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full inline-flex items-center gap-1 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            {t(locale, 'newTask')}
                          </button>
                        </>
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
                          className="px-3 py-1.5 text-[12px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] hover:bg-[#f5f5f7] rounded-full transition-colors dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:bg-[#2c2c2e]"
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
          <ResponsiveDataView
            items={filteredProjects}
            keyExtractor={(project) => project.id}
            renderMobileCard={(project) => {
              const party = partyById.get(project.partyId);
              const prjTasks = tasksByProject.get(project.id) ?? [];
              const totalCount = prjTasks.length;
              const doneCount = prjTasks.filter((tk) => tk.status === 'done').length;
              const unbilled = unbilledByProjectId.get(project.id);
              return (
                <div className="bg-white border border-[#d2d2d7]/70 rounded-[16px] p-4 space-y-2.5 dark:bg-[#1c1c1e] dark:border-[#38383a]/70">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-[11.5px] font-semibold text-[#0066cc] dark:text-[#2997ff]">
                        {project.code}
                      </div>
                      <div className="font-semibold text-[14.5px] text-[#1d1d1f] truncate mt-0.5 dark:text-[#f5f5f7]">
                        {pickText(project.title, locale)}
                      </div>
                    </div>
                    <span
                      className={`text-[12px] font-medium shrink-0 ${
                        project.status === 'completed'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-[#0066cc] dark:text-[#2997ff]'
                      }`}
                    >
                      {t(locale, project.status)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    <span className="truncate">{party ? pickText(party.name, locale) : '—'}</span>
                    <span className="tabular-nums shrink-0">
                      {formatNumber(doneCount, locale)}/{formatNumber(totalCount, locale)} {t(locale, 'tasks')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                    <span className="text-[12.5px] font-semibold text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                      {unbilled && unbilled.amountUsd > 0
                        ? formatMoney(unbilled.amountUsd, currency, locale)
                        : `${formatMoney(project.hourlyRateUsd, currency, locale)}${t(locale, 'projectsPerHour')}`}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {canWrite && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditProjectModal(project)}
                            className="p-2 text-[#6e6e73] hover:text-[#1d1d1f] bg-[#f5f5f7] rounded-full dark:text-[#a1a1a6] dark:bg-[#2c2c2e]"
                            aria-label={locale === 'fa' ? 'ویرایش پروژه' : 'Edit Project'}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openNewTaskModal(project.id)}
                            className="px-3 py-1.5 text-[11.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] rounded-full inline-flex items-center gap-1 dark:text-[#f5f5f7] dark:bg-[#2c2c2e]"
                          >
                            <Plus className="w-3 h-3" />
                            <span>{t(locale, 'newTask')}</span>
                          </button>
                        </>
                      )}
                      {canInvoice && unbilled && unbilled.count > 0 && (
                        <button
                          type="button"
                          disabled={invoicingProjectId === project.id}
                          onClick={() => handleGenerateInvoice(project.id)}
                          className="px-3 py-1.5 text-[11.5px] font-medium text-white bg-[#0071e3] rounded-full"
                        >
                          {t(locale, 'projectsGenerateInvoiceBtn')}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            }}
            renderDesktopTable={() => (
              <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
                <div className="overflow-x-auto">
                  <table className="w-full text-start border-collapse">
                    <thead>
                      <tr className="border-b border-[#f5f5f7] text-[11.5px] font-medium text-[#6e6e73] dark:border-[#2c2c2e] dark:text-[#a1a1a6]">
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
                    <tbody className="divide-y divide-[#f5f5f7] text-[12.5px] dark:divide-[#2c2c2e]">
                      {filteredProjects.map((project) => {
                        const party = partyById.get(project.partyId);
                        const prjTasks = tasksByProject.get(project.id) ?? [];
                        const totalCount = prjTasks.length;
                        const doneCount = prjTasks.filter(
                          (tk) => tk.status === 'done',
                        ).length;
                        const unbilled = unbilledByProjectId.get(project.id);
                        return (
                          <tr
                            key={project.id}
                            className="hover:bg-[#f5f5f7]/60 transition-colors dark:hover:bg-[#2c2c2e]/60"
                          >
                            <td className="py-2.5 ps-5 pe-3 font-mono font-semibold text-[#0066cc] whitespace-nowrap dark:text-[#2997ff]">
                              {project.code}
                            </td>
                            <td className="py-2.5 px-3 font-medium text-[#1d1d1f] max-w-[240px] truncate dark:text-[#f5f5f7]">
                              {pickText(project.title, locale)}
                            </td>
                            <td className="py-2.5 px-3 text-[#6e6e73] max-w-[180px] truncate dark:text-[#a1a1a6]">
                              {party ? pickText(party.name, locale) : '—'}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span
                                className={
                                  project.status === 'completed'
                                    ? 'text-emerald-700 font-medium dark:text-emerald-400'
                                    : 'text-[#0066cc] font-medium dark:text-[#2997ff]'
                                }
                              >
                                {t(locale, project.status)}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-end tabular-nums text-[#1d1d1f] whitespace-nowrap dark:text-[#f5f5f7]">
                              {formatNumber(doneCount, locale)}/
                              {formatNumber(totalCount, locale)}
                            </td>
                            <td className="py-2.5 px-3 text-end tabular-nums text-[#6e6e73] whitespace-nowrap dark:text-[#a1a1a6]">
                              {formatMoney(project.hourlyRateUsd, currency, locale)}
                            </td>
                            <td className="py-2.5 px-3 text-end tabular-nums font-medium text-[#1d1d1f] whitespace-nowrap dark:text-[#f5f5f7]">
                              {unbilled && unbilled.amountUsd > 0
                                ? formatMoney(unbilled.amountUsd, currency, locale)
                                : '—'}
                            </td>
                            <td className="py-2.5 ps-3 pe-5 text-end whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {canWrite && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => openEditProjectModal(project)}
                                      title={locale === 'fa' ? 'ویرایش پروژه' : 'Edit Project'}
                                      className="p-1.5 text-[#6e6e73] hover:text-[#1d1d1f] hover:bg-[#f5f5f7] rounded-full transition-colors dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7] dark:hover:bg-[#2c2c2e]"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openNewTaskModal(project.id)}
                                      className="px-2.5 py-1 text-[11.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full inline-flex items-center gap-1 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                                    >
                                      <Plus className="w-3 h-3" />
                                      {t(locale, 'newTask')}
                                    </button>
                                  </>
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
                                    className="px-2.5 py-1 text-[11.5px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] hover:bg-[#f5f5f7] rounded-full transition-colors dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:bg-[#2c2c2e]"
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
            )}
          />
        ) : (
        <div className="space-y-5">
          {filteredProjects.map((project) => {
            const party = partyById.get(project.partyId);
            const order = project.linkedOrderId
              ? state.orders.find((o) => o.id === project.linkedOrderId)
              : undefined;
            const prjTasks = tasksByProject.get(project.id) ?? [];
            const totalCount = prjTasks.length;
            const doneCount = prjTasks.filter(
              (tk) => tk.status === 'done',
            ).length;
            const unbilled = unbilledByProjectId.get(project.id);

            return (
              <div
                key={project.id}
                className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60"
              >
                <div className="px-6 py-5 border-b border-[#f5f5f7] flex flex-wrap items-start justify-between gap-4 dark:border-[#2c2c2e]">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      <span className="font-mono font-semibold text-[#0066cc] dark:text-[#2997ff]">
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
                            ? 'text-emerald-700 font-medium dark:text-emerald-400'
                            : 'text-[#0066cc] font-medium dark:text-[#2997ff]'
                        }
                      >
                        {t(locale, project.status)}
                      </span>
                    </div>

                    <h3 className="text-[18px] font-semibold tracking-tight text-[#1d1d1f] mt-1 dark:text-[#f5f5f7]">
                      {pickText(project.title, locale)}
                    </h3>
                    {project.description && (
                      <p className="text-[13px] text-[#6e6e73] mt-1 dark:text-[#a1a1a6]">
                        {project.description}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-[13px] text-[#6e6e73] tabular-nums me-1 dark:text-[#a1a1a6]">
                      {formatNumber(doneCount, locale)}/
                      {formatNumber(totalCount, locale)}{' '}
                      {t(locale, 'tasks')}
                    </span>

                    {canWrite && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditProjectModal(project)}
                          className="px-3 py-1.5 text-[12.5px] font-medium text-[#424245] bg-white border border-[#d2d2d7] hover:bg-[#f5f5f7] rounded-full inline-flex items-center gap-1 transition-colors dark:text-[#d1d1d6] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:bg-[#2c2c2e]"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          {locale === 'fa' ? 'ویرایش' : 'Edit'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openNewTaskModal(project.id)}
                          className="px-3.5 py-1.5 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full inline-flex items-center gap-1 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          {t(locale, 'newTask')}
                        </button>
                      </>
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
                        className="px-4 py-1.5 text-[12.5px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] hover:bg-[#f5f5f7] rounded-full transition-colors dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:bg-[#2c2c2e]"
                      >
                        {t(locale, 'completeProject')}
                      </button>
                    )}
                  </div>
                </div>

                {totalCount === 0 ? (
                  <div className="px-6 py-8 text-center text-[13px] text-[#86868b] dark:text-[#8e8e93]">
                    {t(locale, 'projectsNoTasksInCol')}
                  </div>
                ) : (
                  <div className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                    {prjTasks.map((task) => {
                      const subtasks = task.subtasks ?? [];
                      const completedSubs = subtasks.filter(
                        (s) => s.completed,
                      ).length;
                      const isExpanded = Boolean(expandedTasks[task.id]);
                      const loggedMin = taskLoggedMinutes.get(task.id) ?? 0;
                      const estMin = task.estimatedMinutes ?? 0;
                      const isRunningThisTask = activeTimer?.taskId === task.id;

                      return (
                        <div key={task.id} className="px-6 py-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              <button
                                type="button"
                                disabled={!canManageTasks}
                                onClick={() =>
                                  void updateWorkspaceTask(task.id, {
                                    status: nextTaskStatus(task.status),
                                  })
                                }
                                className="mt-0.5 text-[#86868b] hover:text-[#0071e3] transition-colors shrink-0 disabled:cursor-default dark:text-[#8e8e93] dark:hover:text-[#2997ff]"
                                aria-label={t(locale, task.status)}
                              >
                                {task.status === 'done' ? (
                                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                                ) : task.status === 'in_progress' ? (
                                  <Clock className="w-5 h-5 text-[#0071e3] dark:text-[#2997ff]" />
                                ) : (
                                  <Circle className="w-5 h-5" />
                                )}
                              </button>

                              <div className="min-w-0 flex-1">
                                <button
                                  type="button"
                                  onClick={() => setSelectedTaskId(task.id)}
                                  className={`text-start text-[14px] font-medium hover:text-[#0066cc] transition-colors dark:hover:text-[#2997ff] ${
                                    task.status === 'done'
                                      ? 'line-through text-[#86868b] dark:text-[#8e8e93]'
                                      : 'text-[#1d1d1f] dark:text-[#f5f5f7]'
                                  }`}
                                >
                                  {task.title}
                                </button>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                                  {task.assigneeName && (
                                    <>
                                      <span>{task.assigneeName}</span>
                                      <span>·</span>
                                    </>
                                  )}
                                  <span
                                    className={priorityColorClass(task.priority)}
                                  >
                                    {tTaskPriority(locale, task.priority)}
                                  </span>
                                  {task.dueAt && (
                                    <>
                                      <span>·</span>
                                      <span className="tabular-nums">
                                        {formatDate(
                                          task.dueAt,
                                          calendar,
                                          locale,
                                        )}
                                      </span>
                                    </>
                                  )}
                                  {(loggedMin > 0 || estMin > 0) && (
                                    <>
                                      <span>·</span>
                                      <span className="font-mono tabular-nums">
                                        {formatDurationShort(loggedMin)}
                                        {estMin > 0
                                          ? ` / ${formatDurationShort(estMin)}`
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
                                className="px-3 py-1 text-[12px] text-[#6e6e73] hover:text-[#1d1d1f] hover:bg-[#f5f5f7] rounded-full inline-flex items-center gap-1 transition-colors tabular-nums dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7] dark:hover:bg-[#2c2c2e]"
                              >
                                <ListChecks className="w-3.5 h-3.5" />
                                {formatNumber(completedSubs, locale)}/
                                {formatNumber(subtasks.length, locale)}
                              </button>

                              <button
                                type="button"
                                onClick={() => setSelectedTaskId(task.id)}
                                className="px-3 py-1 text-[12px] text-[#6e6e73] hover:text-[#0066cc] hover:bg-[#f5f5f7] rounded-full inline-flex items-center gap-1 transition-colors tabular-nums dark:text-[#a1a1a6] dark:hover:text-[#2997ff] dark:hover:bg-[#2c2c2e]"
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
                                      : 'bg-[#f5f5f7] text-[#1d1d1f] hover:bg-[#e8e8ed] dark:bg-[#2c2c2e] dark:text-[#f5f5f7] dark:hover:bg-[#3a3a3c]'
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
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : task.status === 'in_progress'
                                      ? 'text-[#0066cc] dark:text-[#2997ff]'
                                      : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                                }`}
                              >
                                {t(locale, task.status)}
                              </span>

                              {canManageTasks && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPendingDelete({
                                      kind: 'task',
                                      id: task.id,
                                      label: task.title,
                                    })
                                  }
                                  className="text-[#86868b] hover:text-rose-600 p-1 transition-colors dark:text-[#8e8e93] dark:hover:text-rose-300"
                                  aria-label={t(locale, 'remove')}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="ps-8">
                              {renderSubtaskPanel(task)}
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
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="px-6 py-4 border-b border-[#f5f5f7] flex flex-wrap items-center justify-between gap-3 dark:border-[#2c2c2e]">
              <div className="flex items-center gap-2 text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                <CalendarIcon className="w-4 h-4 text-[#0071e3] dark:text-[#2997ff]" />
                <span>{timelineCalendar.monthTitle}</span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrevCalMonth}
                  aria-label={t(locale, 'prevPage')}
                  className="h-8 w-8 rounded-full border border-[#d2d2d7] flex items-center justify-center text-[#1d1d1f] hover:bg-[#f5f5f7] dark:border-[#38383a] dark:text-[#f5f5f7] dark:hover:bg-[#2c2c2e]"
                >
                  {locale === 'fa' ? (
                    <ChevronRight className="w-4 h-4" />
                  ) : (
                    <ChevronLeft className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleJumpTodayCal}
                  className="px-3.5 py-1 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] rounded-full hover:bg-[#e8e8ed] dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                >
                  {t(locale, 'projectsTodayBtn')}
                </button>
                <button
                  type="button"
                  onClick={handleNextCalMonth}
                  aria-label={t(locale, 'nextPage')}
                  className="h-8 w-8 rounded-full border border-[#d2d2d7] flex items-center justify-center text-[#1d1d1f] hover:bg-[#f5f5f7] dark:border-[#38383a] dark:text-[#f5f5f7] dark:hover:bg-[#2c2c2e]"
                >
                  {locale === 'fa' ? (
                    <ChevronLeft className="w-4 h-4" />
                  ) : (
                    <ChevronRight className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Weekday Header Row */}
            <div className="grid grid-cols-7 border-b border-[#e5e5ea] bg-[#fbfbfd] dark:border-[#2c2c2e] dark:bg-[#161618]">
              {timelineCalendar.weekdays.map((wd) => (
                <div
                  key={wd}
                  className="py-2 px-2 text-center text-[11.5px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]"
                >
                  {wd}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-px bg-[#e5e5ea] dark:bg-[#38383a]">
              {timelineCalendar.cells.map((cell, idx) => {
                const isTodayCell = cell.iso === todayIso;
                const dayTasks = cell.iso
                  ? kanbanTasks.filter(
                      (boardItem) =>
                        boardItem.task.dueAt &&
                        boardItem.task.dueAt.slice(0, 10) === cell.iso,
                    )
                  : [];

                return (
                  <div
                    key={idx}
                    className={`min-h-[92px] p-2 flex flex-col gap-1 ${
                      !cell.day
                        ? 'bg-[#fbfbfd] dark:bg-[#161618]'
                        : isTodayCell
                          ? 'bg-[#0071e3]/[0.04]'
                          : 'bg-white dark:bg-[#1c1c1e]'
                    }`}
                  >
                    {cell.day && (
                      <div className="flex items-center justify-between">
                        <span
                          className={`text-[11.5px] font-medium tabular-nums inline-flex items-center justify-center ${
                            isTodayCell
                              ? 'w-6 h-6 rounded-full bg-[#0071e3] text-white'
                              : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                          }`}
                        >
                          {formatNumber(cell.day, locale)}
                        </span>
                      </div>
                    )}
                    {dayTasks.map(({ project, task }) => (
                      <button
                        key={task.id}
                        type="button"
                        onClick={() => setSelectedTaskId(task.id)}
                        className={`w-full text-start px-2 py-1 rounded-[8px] text-[11px] font-medium truncate transition-opacity hover:opacity-85 ${
                          task.status === 'done'
                            ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                            : task.status === 'in_progress'
                              ? 'bg-[#0071e3]/10 text-[#0066cc] dark:text-[#2997ff]'
                              : 'bg-[#f5f5f7] text-[#1d1d1f] dark:bg-[#2c2c2e] dark:text-[#f5f5f7]'
                        }`}
                      >
                        {project.code}: {task.title}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Gantt Timeline Bars */}
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 space-y-4 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <h3 className="font-display text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {t(locale, 'projectsGanttTitle')}
            </h3>

            {filteredProjects.map((project) => {
              const prjTasks = tasksByProject.get(project.id) ?? [];
              return (
                <div
                  key={project.id}
                  className="space-y-2.5 pt-2 border-t border-[#f5f5f7] first:border-t-0 first:pt-0 dark:border-[#2c2c2e]"
                >
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      <span className="font-mono text-[#0066cc] me-2 dark:text-[#2997ff]">
                        {project.code}
                      </span>
                      {pickText(project.title, locale)}
                    </span>
                    <span className="text-[12px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                      {formatNumber(prjTasks.length, locale)}{' '}
                      {t(locale, 'tasks')}
                    </span>
                  </div>

                  {prjTasks.length === 0 ? (
                    <div className="text-[12.5px] text-[#86868b] dark:text-[#8e8e93]">
                      {t(locale, 'projectsNoTasksInCol')}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {prjTasks.map((task) => {
                        const endMs = task.dueAt
                          ? new Date(task.dueAt).getTime()
                          : new Date(project.createdAt).getTime() +
                            7 * 86400000;
                        const startMs = Math.min(
                          endMs - 3 * 86400000,
                          new Date(project.createdAt).getTime(),
                        );
                        const clampedStart = Math.max(
                          ganttWindow.startMs,
                          startMs,
                        );
                        const clampedEnd = Math.min(
                          ganttWindow.endMs,
                          Math.max(clampedStart + 86400000, endMs),
                        );
                        const leftPct = Math.max(
                          0,
                          Math.min(
                            92,
                            ((clampedStart - ganttWindow.startMs) /
                              ganttWindow.totalMs) *
                              100,
                          ),
                        );
                        const widthPct = Math.max(
                          8,
                          Math.min(
                            100 - leftPct,
                            ((clampedEnd - clampedStart) /
                              ganttWindow.totalMs) *
                              100,
                          ),
                        );

                        return (
                          <div
                            key={task.id}
                            className="grid grid-cols-12 gap-3 items-center text-[12.5px]"
                          >
                            <button
                              type="button"
                              onClick={() => setSelectedTaskId(task.id)}
                              className="col-span-12 sm:col-span-4 text-start truncate font-medium text-[#1d1d1f] hover:text-[#0066cc] dark:text-[#f5f5f7] dark:hover:text-[#2997ff]"
                            >
                              {task.title}
                            </button>
                            <div className="col-span-9 sm:col-span-6 h-6 bg-[#f5f5f7] rounded-full relative overflow-hidden dark:bg-[#2c2c2e]">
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
                            <div className="col-span-3 sm:col-span-2 text-end text-[11.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                              {task.dueAt
                                ? formatDate(task.dueAt, calendar, locale)
                                : '—'}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* ==================== VIEW 4: TIME TRACKING & BILLING ==================== */
        <div className="space-y-6">
          {/* Dual-Mode Time Entry Card */}
          {canWrite && (
            <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 space-y-4 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex items-center gap-1 p-1 bg-[#e8e8ed]/80 rounded-full dark:bg-[#3a3a3c]/80">
                  <button
                    type="button"
                    onClick={() => setTrackerMode('live')}
                    className={`px-4 py-1.5 text-[12.5px] font-medium rounded-full transition-all ${
                      trackerMode === 'live'
                        ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                        : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                    }`}
                  >
                    {t(locale, 'projectsLiveTab')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTrackerMode('manual')}
                    className={`px-4 py-1.5 text-[12.5px] font-medium rounded-full transition-all ${
                      trackerMode === 'manual'
                        ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                        : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                    }`}
                  >
                    {t(locale, 'projectsManualTab')}
                  </button>
                </div>

                <label className="inline-flex items-center gap-2 text-[13px] text-[#1d1d1f] cursor-pointer select-none dark:text-[#f5f5f7]">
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
                        {tk.title}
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
              <div className="text-[13px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'projectsReadyToInvoiceTitle')}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {readyToInvoiceProjects.map(
                  ({ project, totalMinutes, amountUsd }) => {
                    const party = partyById.get(project.partyId);
                    return (
                      <div
                        key={project.id}
                        className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-5 flex flex-wrap items-center justify-between gap-4 dark:bg-[#1c1c1e] dark:border-[#38383a]/60"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                            <span className="font-mono font-semibold text-[#0066cc] dark:text-[#2997ff]">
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
                          <div className="text-[15px] font-semibold text-[#1d1d1f] mt-0.5 truncate dark:text-[#f5f5f7]">
                            {pickText(project.title, locale)}
                          </div>
                          <div className="mt-1 flex items-center gap-2 text-[12.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                            <span>{formatDurationShort(totalMinutes)}</span>
                            <span>·</span>
                            <span className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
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
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="px-4 py-3 border-b border-[#e5e5ea] bg-[#fbfbfd] flex flex-wrap items-center justify-between gap-3 dark:border-[#2c2c2e] dark:bg-[#161618]">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-[#86868b] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none dark:text-[#8e8e93]" />
                <input
                  type="text"
                  value={timeQuery}
                  onChange={(e) => {
                    setTimeQuery(e.target.value);
                    setTimePage(1);
                  }}
                  placeholder={t(locale, 'pagSearchRecordsPh')}
                  className="w-full h-9 rounded-full bg-white border border-[#d2d2d7] ps-9 pe-4 text-[13px] text-[#1d1d1f] placeholder:text-[#86868b] focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 focus:outline-none dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7] dark:placeholder:text-[#8e8e93]"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={state.timeEntries.length === 0}
                  onClick={() => {
                    const isFa = locale === 'fa';
                    downloadCsvRows(
                      'brandyar-project-time-entries',
                      isFa
                        ? ['تاریخ', 'پروژه', 'عضو تیم', 'شرح کار', 'مدت (دقیقه)', 'قابل فاکتور', 'ارزش']
                        : ['Date', 'Project', 'Member', 'Description', 'Duration (min)', 'Billable', 'Amount'],
                      state.timeEntries.map((te) => {
                        const prj = state.projects.find((p) => p.id === te.projectId);
                        const val = te.billable
                          ? Number(((te.durationMinutes / 60) * te.hourlyRateUsd).toFixed(2))
                          : 0;
                        return [
                          formatDate(te.startedAt, calendar, locale),
                          prj ? `${prj.code} · ${pickText(prj.title, locale)}` : te.projectId,
                          te.userName,
                          te.description,
                          String(te.durationMinutes),
                          te.billable ? (isFa ? 'بله' : 'Yes') : isFa ? 'خیر' : 'No',
                          formatMoney(val, currency, locale),
                        ];
                      }),
                    );
                  }}
                  title={locale === 'fa' ? 'خروجی اکسل ساعت‌کاری' : 'Export Time Entries CSV'}
                  className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-white border border-[#d2d2d7] hover:border-[#86868b] text-[#1d1d1f] disabled:opacity-40 transition-colors dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366] dark:text-[#f5f5f7]"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setTimeReportOpen(true)}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full bg-white border border-[#d2d2d7] hover:border-[#86868b] text-[12px] font-medium text-[#1d1d1f] transition-colors whitespace-nowrap dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366] dark:text-[#f5f5f7]"
                >
                  <Printer className="w-3.5 h-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                  <span>{locale === 'fa' ? 'گزارش ساعت‌کاری' : 'Time Report'}</span>
                </button>
              </div>
            </div>
            <ResponsiveDataView
              items={timeEntriesQuery.items}
              keyExtractor={(entry: TimeEntry) => entry.id}
              mobileListClassName="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]"
              emptyState={
                <div className="px-6 py-12 text-center text-[13.5px] text-[#86868b] dark:text-[#8e8e93]">
                  {timeQuery
                    ? t(locale, 'noResults')
                    : t(locale, 'projectsNoTimeEntries')}
                </div>
              }
              renderMobileCard={(entry: TimeEntry) => {
                const prj = projectById.get(entry.projectId);
                const tsk = entry.taskId ? taskById.get(entry.taskId)?.task : undefined;
                const linkedInv = entry.invoiceId ? invoiceById.get(entry.invoiceId) : undefined;
                const isRunning = !entry.endedAt;
                const amountUsd =
                  entry.billable && !isRunning
                    ? (entry.durationMinutes / 60) * entry.hourlyRateUsd
                    : 0;

                return (
                  <div className="px-4 py-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[11.5px]">
                          <span className="font-mono font-semibold text-[#0066cc] dark:text-[#2997ff]">
                            {prj?.code ?? '—'}
                          </span>
                          {tsk && (
                            <span className="text-[#6e6e73] truncate dark:text-[#a1a1a6]">
                              · {tsk.title}
                            </span>
                          )}
                        </div>
                        <div className="text-[13.5px] font-medium text-[#1d1d1f] mt-0.5 dark:text-[#f5f5f7]">
                          {entry.description}
                        </div>
                      </div>
                      <div className="text-end shrink-0">
                        <div className="font-mono text-[13px] font-semibold tabular-nums">
                          {isRunning ? (
                            <span className="text-rose-600 dark:text-rose-400">
                              {formatElapsedHms(entry.startedAt, nowMs)}
                            </span>
                          ) : (
                            <span className="text-[#1d1d1f] dark:text-[#f5f5f7]">
                              {formatDurationShort(entry.durationMinutes)}
                            </span>
                          )}
                        </div>
                        {entry.billable && !isRunning && (
                          <div className="font-mono text-[11.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                            {formatMoney(amountUsd, currency, locale)}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      <span className="truncate">
                        {entry.userName} · {formatDate(entry.startedAt, calendar, locale, true)}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        {isRunning ? (
                          <span className="text-rose-600 font-medium dark:text-rose-400">
                            {t(locale, 'projectsTimerRunning')}
                          </span>
                        ) : !entry.billable ? (
                          <span>{t(locale, 'projectsNonBillableLabel')}</span>
                        ) : entry.invoiceId ? (
                          <span className="text-emerald-700 font-mono font-medium dark:text-emerald-400">
                            {linkedInv?.number ?? t(locale, 'projectsInvoicedLabel')}
                          </span>
                        ) : (
                          <span className="text-amber-700 font-medium dark:text-amber-400">
                            {t(locale, 'projectsUnbilledLabel')}
                          </span>
                        )}
                        {isRunning && canWrite ? (
                          <button
                            type="button"
                            onClick={() => stopTimer(entry.id)}
                            className="px-2.5 py-1 text-[11px] font-medium bg-rose-500 text-white rounded-full inline-flex items-center gap-1"
                          >
                            <Square className="w-2.5 h-2.5 fill-current" />
                            {t(locale, 'projectsStopTimer')}
                          </button>
                        ) : canWrite && !entry.invoiceId ? (
                          <button
                            type="button"
                            onClick={() =>
                              setPendingDelete({
                                kind: 'timeEntry',
                                id: entry.id,
                                label: entry.description || entry.id,
                              })
                            }
                            className="p-1 text-[#86868b] hover:text-rose-600 dark:text-[#8e8e93]"
                            aria-label={t(locale, 'remove')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                );
              }}
              renderDesktopTable={() => (
                <div className="overflow-x-auto">
                  <table className="w-full text-[13.5px]">
                    <thead>
                      <tr className="border-b border-[#d2d2d7]/60 text-[12px] text-[#6e6e73] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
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
                    <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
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
                            className="hover:bg-[#f5f5f7]/60 transition-colors dark:hover:bg-[#2c2c2e]/60"
                          >
                            <td className="px-6 py-3.5">
                              <div className="font-mono text-[12px] text-[#0066cc] font-medium dark:text-[#2997ff]">
                                {prj?.code ?? '—'}
                              </div>
                              {tsk && (
                                <div className="text-[12.5px] text-[#6e6e73] truncate max-w-[200px] dark:text-[#a1a1a6]">
                                  {tsk.title}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-[#1d1d1f] dark:text-[#f5f5f7]">
                              <div className="font-medium">
                                {entry.description}
                              </div>
                              <div className="text-[11.5px] text-[#86868b] tabular-nums dark:text-[#8e8e93]">
                                {formatDate(
                                  entry.startedAt,
                                  calendar,
                                  locale,
                                  true,
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-[#424245] whitespace-nowrap dark:text-[#d1d1d6]">
                              {entry.userName}
                            </td>
                            <td className="px-4 py-3.5 text-end font-mono tabular-nums whitespace-nowrap">
                              {isRunning ? (
                                <span className="text-rose-600 font-semibold dark:text-rose-400">
                                  {formatElapsedHms(entry.startedAt, nowMs)}
                                </span>
                              ) : (
                                <span className="text-[#1d1d1f] font-medium dark:text-[#f5f5f7]">
                                  {formatDurationShort(entry.durationMinutes)}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-end font-mono tabular-nums whitespace-nowrap text-[#1d1d1f] font-medium dark:text-[#f5f5f7]">
                              {entry.billable && !isRunning
                                ? formatMoney(amountUsd, currency, locale)
                                : '—'}
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap text-[12.5px]">
                              {isRunning ? (
                                <span className="text-rose-600 font-medium dark:text-rose-400">
                                  {t(locale, 'projectsTimerRunning')}
                                </span>
                              ) : !entry.billable ? (
                                <span className="text-[#86868b] dark:text-[#8e8e93]">
                                  {t(locale, 'projectsNonBillableLabel')}
                                </span>
                              ) : entry.invoiceId ? (
                                <span className="text-emerald-700 font-medium font-mono text-[12px] dark:text-emerald-400">
                                  {linkedInv?.number ??
                                    t(locale, 'projectsInvoicedLabel')}
                                </span>
                              ) : (
                                <span className="text-amber-700 font-medium dark:text-amber-400">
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
                                  onClick={() =>
                                    setPendingDelete({
                                      kind: 'timeEntry',
                                      id: entry.id,
                                      label: entry.description || entry.id,
                                    })
                                  }
                                  className="text-[#86868b] hover:text-rose-600 p-1 transition-colors dark:text-[#8e8e93] dark:hover:text-rose-300"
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
            />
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

      {/* ==================== MODAL: NEW / EDIT PROJECT ==================== */}
      {isProjectModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
          onClick={closeProjectModal}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-[24px] w-full max-w-lg shadow-2xl border border-[#d2d2d7]/60 overflow-visible my-6 dark:bg-[#1c1c1e] dark:border-[#38383a]/60"
          >
            <div className="px-6 py-4 border-b border-[#f5f5f7] flex items-center justify-between dark:border-[#2c2c2e]">
              <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {editingProject
                  ? locale === 'fa'
                    ? `ویرایش پروژه ${editingProject.code}`
                    : `Edit Project ${editingProject.code}`
                  : t(locale, 'newProject')}
              </h2>
              <button
                type="button"
                onClick={closeProjectModal}
                className="w-8 h-8 rounded-full hover:bg-[#f5f5f7] flex items-center justify-center text-[#6e6e73] dark:hover:bg-[#2c2c2e] dark:text-[#a1a1a6]"
                aria-label={t(locale, 'close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateProject} className="p-6 space-y-4">
              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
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
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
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

              <div className={editingProject ? 'grid grid-cols-1 sm:grid-cols-2 gap-3.5' : ''}>
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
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

                {editingProject && (
                  <div>
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                      {t(locale, 'status')}
                    </label>
                    <select
                      value={prjStatus}
                      onChange={(e) =>
                        setPrjStatus(
                          e.target.value as 'planning' | 'active' | 'completed',
                        )
                      }
                      className={PILL_SELECT}
                    >
                      <option value="planning">
                        {locale === 'fa' ? 'برنامه‌ریزی' : 'Planning'}
                      </option>
                      <option value="active">{t(locale, 'active')}</option>
                      <option value="completed">{t(locale, 'completed')}</option>
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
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
                  onClick={closeProjectModal}
                  className="px-4 py-2 text-[13px] font-medium text-[#424245] hover:bg-[#f5f5f7] rounded-full transition-colors dark:text-[#d1d1d6] dark:hover:bg-[#2c2c2e]"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={
                    prjSubmitting ||
                    !prjTitle.trim() ||
                    (!editingProject && !prjPartyId)
                  }
                  className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-60 rounded-full transition-colors"
                >
                  {prjSubmitting
                    ? t(locale, 'savingEllipsis')
                    : editingProject
                      ? t(locale, 'save')
                      : t(locale, 'create')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: NEW / EDIT TASK ==================== */}
      {newTaskModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => {
            setNewTaskModalOpen(false);
            setEditingTask(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-[24px] w-full max-w-lg shadow-2xl border border-[#d2d2d7]/60 overflow-visible my-6 dark:bg-[#1c1c1e] dark:border-[#38383a]/60"
          >
            <div className="px-6 py-4 border-b border-[#f5f5f7] flex items-center justify-between dark:border-[#2c2c2e]">
              <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {editingTask
                  ? locale === 'fa'
                    ? 'ویرایش وظیفه'
                    : 'Edit Task'
                  : t(locale, 'newTask')}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setNewTaskModalOpen(false);
                  setEditingTask(null);
                }}
                className="w-8 h-8 rounded-full hover:bg-[#f5f5f7] flex items-center justify-center text-[#6e6e73] dark:hover:bg-[#2c2c2e] dark:text-[#a1a1a6]"
                aria-label={t(locale, 'close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTask} className="p-6 space-y-4">
              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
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
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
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

              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                  {locale === 'fa' ? 'توضیحات (اختیاری)' : 'Description (Optional)'}
                </label>
                <textarea
                  rows={2}
                  value={taskDescription}
                  onChange={(e) => setTaskDescription(e.target.value)}
                  placeholder={
                    locale === 'fa'
                      ? 'جزئیات یا خروجی مورد انتظار...'
                      : 'Details or expected outcome...'
                  }
                  className={ROUNDED_TEXTAREA}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {locale === 'fa' ? 'نوع' : 'Type'}
                  </label>
                  <select
                    value={taskType}
                    onChange={(e) =>
                      setTaskType(e.target.value as WorkspaceTaskType)
                    }
                    className={PILL_SELECT}
                  >
                    <option value="todo">{locale === 'fa' ? 'وظیفه' : 'Task'}</option>
                    <option value="followup">{locale === 'fa' ? 'پیگیری' : 'Follow-up'}</option>
                    <option value="call">{locale === 'fa' ? 'تماس' : 'Call'}</option>
                    <option value="meeting">{locale === 'fa' ? 'جلسه' : 'Meeting'}</option>
                    <option value="email">{locale === 'fa' ? 'ایمیل' : 'Email'}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {t(locale, 'projectsAssigneeLabel')}
                  </label>
                  <select
                    value={taskAssigneeUserId}
                    onChange={(e) => setTaskAssigneeUserId(e.target.value)}
                    className={PILL_SELECT}
                  >
                    <option value="">
                      {locale === 'fa' ? 'بدون مسئول' : 'Unassigned'}
                    </option>
                    {(state.teamOwners ?? []).map((owner) => (
                      <option key={owner.userId} value={owner.userId}>
                        {owner.fullName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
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
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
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
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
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
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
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
                  onClick={() => {
                    setNewTaskModalOpen(false);
                    setEditingTask(null);
                  }}
                  className="px-4 py-2 text-[13px] font-medium text-[#424245] hover:bg-[#f5f5f7] rounded-full transition-colors dark:text-[#d1d1d6] dark:hover:bg-[#2c2c2e]"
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
                    : editingTask
                      ? t(locale, 'save')
                      : t(locale, 'create')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== UNIFIED TASK DETAIL DRAWER ==================== */}
      {selectedTask && (
        <TaskDetailDrawer
          task={selectedTask}
          todayIso={todayIso}
          canWrite={canManageTasks}
          canDelete={canManageTasks}
          onClose={() => setSelectedTaskId(null)}
          onStatusChange={async (task, status) => {
            await updateWorkspaceTask(task.id, { status });
          }}
          onPriorityChange={async (task, priority) => {
            await updateWorkspaceTask(task.id, { priority });
          }}
          onEdit={(task) => {
            setSelectedTaskId(null);
            openEditTaskModal(task);
          }}
          onDelete={async (task) => {
            await deleteWorkspaceTask(task.id);
            setSelectedTaskId(null);
          }}
        />
      )}

      {/* Safe Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        locale={locale}
        title={
          pendingDelete?.kind === 'timeEntry'
            ? locale === 'fa'
              ? 'حذف رکورد زمان؟'
              : 'Delete time entry?'
            : locale === 'fa'
              ? 'حذف وظیفه؟'
              : 'Delete task?'
        }
        description={
          pendingDelete
            ? locale === 'fa'
              ? `آیا از حذف «${pendingDelete.label}» مطمئن هستید؟`
              : `Are you sure you want to permanently remove "${pendingDelete.label}"?`
            : locale === 'fa'
              ? 'این مورد به‌صورت دائمی حذف می‌شود.'
              : 'This item will be permanently removed.'
        }
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (!pendingDelete) return;
          if (pendingDelete.kind === 'task') {
            await deleteWorkspaceTask(pendingDelete.id);
          } else if (pendingDelete.kind === 'timeEntry') {
            deleteTimeEntry(pendingDelete.id);
          }
          setPendingDelete(null);
        }}
      />
      <PrintableReportModal
        open={timeReportOpen}
        onClose={() => setTimeReportOpen(false)}
        title={
          locale === 'fa'
            ? 'گزارش ساعت‌کاری و زمان‌های قابل فاکتور پروژه‌ها'
            : 'Project Time Tracking & Billable Hours Report'
        }
        subtitle={
          locale === 'fa'
            ? 'خلاصه زمان‌های ثبت‌شده تیم روی پروژه‌ها به تفکیک نرخ ساعتی و ارزش قابل فاکتور'
            : 'Logged team hours across projects with billable valuation'
        }
        filenameBase="brandyar-project-time-report"
        workspaceName={pickText(state.config.name, locale)}
        locale={locale}
        calendar={calendar}
        metrics={[
          {
            label: locale === 'fa' ? 'تعداد رکوردها' : 'Entries',
            value: formatNumber(state.timeEntries.length, locale),
          },
          {
            label: locale === 'fa' ? 'مجموع ساعات' : 'Total Hours',
            value: `${Number(
              (
                state.timeEntries.reduce((s, te) => s + te.durationMinutes, 0) /
                60
              ).toFixed(1),
            )}h`,
          },
          {
            label: locale === 'fa' ? 'ساعات قابل فاکتور' : 'Billable Hours',
            value: `${Number(
              (
                state.timeEntries
                  .filter((te) => te.billable)
                  .reduce((s, te) => s + te.durationMinutes, 0) / 60
              ).toFixed(1),
            )}h`,
            tone: 'emerald',
          },
          {
            label: locale === 'fa' ? 'ارزش قابل فاکتور' : 'Billable Value',
            value: formatMoney(
              state.timeEntries
                .filter((te) => te.billable)
                .reduce(
                  (s, te) => s + (te.durationMinutes / 60) * te.hourlyRateUsd,
                  0,
                ),
              currency,
              locale,
            ),
            tone: 'emerald',
          },
        ]}
        columns={
          locale === 'fa'
            ? [
                { header: 'تاریخ' },
                { header: 'پروژه' },
                { header: 'عضو تیم' },
                { header: 'شرح کار' },
                { header: 'مدت', align: 'end' },
                { header: 'ارزش', align: 'end' },
              ]
            : [
                { header: 'Date' },
                { header: 'Project' },
                { header: 'Member' },
                { header: 'Description' },
                { header: 'Duration', align: 'end' },
                { header: 'Value', align: 'end' },
              ]
        }
        rows={state.timeEntries.map((te) => {
          const prj = state.projects.find((p) => p.id === te.projectId);
          const val = te.billable
            ? Number(((te.durationMinutes / 60) * te.hourlyRateUsd).toFixed(2))
            : 0;
          return [
            formatDate(te.startedAt, calendar, locale),
            prj ? `${prj.code} · ${pickText(prj.title, locale)}` : te.projectId,
            te.userName,
            te.description,
            `${Number((te.durationMinutes / 60).toFixed(2))}h`,
            te.billable ? formatMoney(val, currency, locale) : '—',
          ];
        })}
      />
    </div>
  );
}
