import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FolderKanban,
  GripVertical,
  Mail,
  Pencil,
  Phone,
  Plus,
  Repeat,
  Search,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import { formatDate, formatNumber, pickText } from '../../lib/format';
import { t } from '../../lib/i18n';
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
import type { TasksTab } from '../../lib/navigation';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type {
  Contract,
  Invoice,
  NavSection,
  Party,
  Project,
  ProjectTask,
  SalesOrder,
  TaskPriority,
  TaskStatus,
  WorkspaceTask,
  WorkspaceTaskEntityType,
  WorkspaceTaskType,
} from '../../types/os';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { DatePicker } from '../ui/DatePicker';
import { LocalSearchableSelect } from '../ui/LocalSearchableSelect';
import { SearchableSelect } from '../ui/SearchableSelect';
import { TaskDetailDrawer } from './TaskDetailDrawer';

interface TasksViewProps {
  activeTab?: TasksTab;
  onTabChange?: (tab: TasksTab) => void;
  onNavigate?: (section: NavSection) => void;
  onNavigateSubTab?: (section: NavSection, subTab: string) => void;
  onOpenParty?: (partyId: string) => void;
  newTaskModalOpen?: boolean;
  onCloseNewTaskModal?: () => void;
  initialEntityId?: string | null;
  onClearInitialEntity?: () => void;
}

interface UnifiedTaskItem {
  id: string;
  title: string;
  description?: string;
  taskType: WorkspaceTaskType;
  status: TaskStatus;
  priority: TaskPriority;
  entityType: WorkspaceTaskEntityType;
  entityId?: string;
  entityLabel?: string;
  assigneeUserId?: string;
  assigneeName?: string;
  estimatedMinutes?: number;
  dueAt?: string;
  dueIsoDate?: string;
  outcomeNote?: string;
  raw: WorkspaceTask;
}

type TimeBucket = 'open' | 'overdue' | 'today' | 'upcoming' | 'done';

const PILL_INPUT =
  'w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:outline-none focus:bg-white focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]';

const ROUNDED_TEXTAREA =
  'w-full px-4 py-2.5 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[18px] focus:outline-none focus:bg-white focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors resize-none dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]';

function addDaysIso(baseIso: string, deltaDays: number): string {
  const parts = parseIsoDateParts(baseIso);
  const d = parts
    ? new Date(parts.gy, parts.gm - 1, parts.gd)
    : new Date();
  d.setDate(d.getDate() + deltaDays);
  return toIsoDateString({
    gy: d.getFullYear(),
    gm: d.getMonth() + 1,
    gd: d.getDate(),
  });
}

function extractIsoDate(iso?: string): string | undefined {
  if (!iso) return undefined;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(iso);
  if (match) return match[1];
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return undefined;
  return toIsoDateString({
    gy: d.getFullYear(),
    gm: d.getMonth() + 1,
    gd: d.getDate(),
  });
}

export function TasksView({
  activeTab,
  onNavigate,
  onNavigateSubTab,
  onOpenParty,
  newTaskModalOpen = false,
  onCloseNewTaskModal,
  initialEntityId,
  onClearInitialEntity,
}: TasksViewProps) {
  const {
    state,
    user,
    hasPermission,
    createWorkspaceTask,
    updateWorkspaceTask,
    completeWorkspaceTask,
    deleteWorkspaceTask,
  } = useWorkspace();

  const { locale, calendar: workspaceCalendar } = state.config;
  const isFa = locale === 'fa';
  const tab: TasksTab = activeTab ?? 'list';

  const canWriteProjects = hasPermission('projects:write');
  const canWriteTasks =
    user?.role === 'owner' ||
    user?.role === 'admin' ||
    user?.role === 'manager' ||
    user?.role === 'member' ||
    hasPermission('crm:write') ||
    canWriteProjects ||
    hasPermission('sales:write');

  const teamOwners = state.teamOwners ?? [];
  const teamOwnerById = useMemo(
    () => new Map(teamOwners.map((o) => [o.userId, o])),
    [teamOwners],
  );
  const assignableOwners = useMemo(() => {
    if (!user || user.dataScope === 'own') return [];
    if (user.dataScope === 'department') {
      const allowed = new Set(user.departmentUserIds ?? [user.id]);
      return teamOwners.filter((o) => allowed.has(o.userId));
    }
    return teamOwners;
  }, [teamOwners, user]);

  const canAssignOthers =
    user?.dataScope === 'department'
      ? assignableOwners.length > 0
      : user?.dataScope !== 'own' &&
        (user?.role === 'owner' ||
          user?.role === 'admin' ||
          user?.role === 'manager' ||
          hasPermission('members:manage')) &&
        assignableOwners.length > 0;

  const canSeeDepartmentScope = user?.dataScope === 'department';
  const canSeeAllScope =
    user?.dataScope !== 'own' && user?.dataScope !== 'department';

  const todayIso = useMemo(() => getTodayIsoDate(), []);
  const todayGreg = useMemo(
    () => parseIsoDateParts(todayIso) ?? { gy: 2026, gm: 12, gd: 19 },
    [todayIso],
  );
  const todayJalali = useMemo(
    () => gregorianToJalali(todayGreg.gy, todayGreg.gm, todayGreg.gd),
    [todayGreg],
  );

  // Filters
  const [bucket, setBucket] = useState<TimeBucket>('open');
  const [scopeFilter, setScopeFilter] = useState<
    'mine' | 'delegated' | 'department' | 'all'
  >(() =>
    user?.dataScope === 'own'
      ? 'mine'
      : user?.dataScope === 'department'
        ? 'department'
        : 'all',
  );
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [entityFilter, setEntityFilter] = useState<
    'all' | WorkspaceTaskEntityType
  >('all');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!user) return;
    if (user.dataScope === 'own') {
      if (scopeFilter === 'all' || scopeFilter === 'department') {
        setScopeFilter('mine');
      }
      setDeptFilter('all');
    } else if (user.dataScope === 'department') {
      if (scopeFilter === 'all') {
        setScopeFilter('department');
      }
      setDeptFilter('all');
    } else if (scopeFilter === 'department') {
      setScopeFilter('all');
    }
  }, [user, scopeFilter]);

  // Quick add bar state
  const [quickTitle, setQuickTitle] = useState('');
  const [quickType, setQuickType] = useState<WorkspaceTaskType>('todo');
  const [quickDue, setQuickDue] = useState(todayIso);
  const [quickBusy, setQuickBusy] = useState(false);

  // Calendar state (follows active workspace calendar system)
  const [calYear, setCalYear] = useState<number>(() =>
    workspaceCalendar === 'jalali' ? todayJalali.jy : todayGreg.gy,
  );
  const [calMonth, setCalMonth] = useState<number>(() =>
    workspaceCalendar === 'jalali' ? todayJalali.jm : todayGreg.gm,
  );
  const [selectedDayIso, setSelectedDayIso] = useState<string>(todayIso);
  const [selectedCalendarTaskId, setSelectedCalendarTaskId] = useState<
    string | null
  >(null);

  useEffect(() => {
    const selGreg = parseIsoDateParts(selectedDayIso) ?? todayGreg;
    if (workspaceCalendar === 'jalali') {
      const j = gregorianToJalali(selGreg.gy, selGreg.gm, selGreg.gd);
      setCalYear(j.jy);
      setCalMonth(j.jm);
    } else {
      setCalYear(selGreg.gy);
      setCalMonth(selGreg.gm);
    }
  }, [workspaceCalendar, todayGreg]);

  // Create / Edit Task Modal
  const [localModalOpen, setLocalModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<WorkspaceTask | null>(null);
  const modalOpen = newTaskModalOpen || localModalOpen;

  // Task Detail Slide-Over Drawer & Kanban Drag-and-Drop
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  useEffect(() => {
    if (!initialEntityId) return;
    setSelectedTaskId(initialEntityId);
    onClearInitialEntity?.();
  }, [initialEntityId]);
  const [pendingDeleteItem, setPendingDeleteItem] = useState<UnifiedTaskItem | null>(null);
  const [deletingTask, setDeletingTask] = useState(false);
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<TaskStatus | null>(null);

  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formType, setFormType] = useState<WorkspaceTaskType>('todo');
  const [formPriority, setFormPriority] = useState<TaskPriority>('medium');
  const [formEntityType, setFormEntityType] =
    useState<WorkspaceTaskEntityType>('general');
  const [formEntityId, setFormEntityId] = useState('');
  const [formAssigneeId, setFormAssigneeId] = useState('');
  const [formEstimatedHours, setFormEstimatedHours] = useState('2');
  const [formDueDate, setFormDueDate] = useState(todayIso);
  const [formBusy, setFormBusy] = useState(false);

  // Complete & Schedule Next Follow-up Modal
  const [completingTask, setCompletingTask] = useState<WorkspaceTask | null>(
    null,
  );
  const [completeOutcome, setCompleteOutcome] = useState('');
  const [scheduleNext, setScheduleNext] = useState(true);
  const [nextDueDate, setNextDueDate] = useState(() => addDaysIso(todayIso, 3));
  const [nextTitle, setNextTitle] = useState('');
  const [nextType, setNextType] = useState<WorkspaceTaskType>('followup');
  const [completeBusy, setCompleteBusy] = useState(false);

  const openCreateModal = (preset?: {
    dueDate?: string;
    entityType?: WorkspaceTaskEntityType;
    entityId?: string;
    taskType?: WorkspaceTaskType;
  }) => {
    setEditingTask(null);
    setFormTitle('');
    setFormDesc('');
    setFormType(preset?.taskType ?? 'todo');
    setFormPriority('medium');
    setFormEntityType(preset?.entityType ?? 'general');
    setFormEntityId(preset?.entityId ?? '');
    setFormAssigneeId(user?.id ?? '');
    setFormEstimatedHours('2');
    setFormDueDate(preset?.dueDate ?? todayIso);
    setLocalModalOpen(true);
  };

  const openEditModal = (task: WorkspaceTask) => {
    setEditingTask(task);
    setFormTitle(task.title);
    setFormDesc(task.description ?? '');
    setFormType(task.taskType);
    setFormPriority(task.priority);
    setFormEntityType(task.entityType);
    setFormEntityId(task.entityId ?? '');
    setFormAssigneeId(task.assigneeUserId ?? '');
    setFormEstimatedHours(
      String(Math.max(0.25, Number(((task.estimatedMinutes ?? 120) / 60).toFixed(2)))),
    );
    setFormDueDate(extractIsoDate(task.dueAt) ?? '');
    setLocalModalOpen(true);
  };

  const openEditUnifiedItem = (item: UnifiedTaskItem) => {
    openEditModal(item.raw);
  };

  const closeTaskModal = () => {
    setLocalModalOpen(false);
    setEditingTask(null);
    onCloseNewTaskModal?.();
  };

  const openCompleteModal = (task: WorkspaceTask) => {
    setCompletingTask(task);
    setCompleteOutcome('');
    const isCrmFollowUp =
      task.entityType === 'party' ||
      task.entityType === 'deal' ||
      task.taskType === 'followup' ||
      task.taskType === 'call' ||
      task.taskType === 'meeting';
    setScheduleNext(isCrmFollowUp);
    setNextDueDate(addDaysIso(todayIso, 3));
    setNextTitle(
      task.title.startsWith('پیگیری') ||
        task.title.toLowerCase().startsWith('follow')
        ? task.title
        : isFa
          ? `پیگیری: ${task.title}`
          : `Follow-up: ${task.title}`,
    );
    setNextType(task.taskType === 'todo' ? 'followup' : task.taskType);
  };

  // Lookup maps for entity labels
  const partyById = useMemo(
    () => new Map(state.parties.map((p) => [p.id, p])),
    [state.parties],
  );
  const dealById = useMemo(
    () => new Map(state.deals.map((d) => [d.id, d])),
    [state.deals],
  );
  const projectById = useMemo(
    () => new Map(state.projects.map((p) => [p.id, p])),
    [state.projects],
  );
  const invoiceById = useMemo(
    () => new Map(state.invoices.map((i) => [i.id, i])),
    [state.invoices],
  );
  const orderById = useMemo(
    () => new Map(state.orders.map((o) => [o.id, o])),
    [state.orders],
  );

  // Build unified list directly from the single workspaceTasks source of truth
  const unifiedTasks = useMemo<UnifiedTaskItem[]>(() => {
    const items: UnifiedTaskItem[] = [];

    for (const wt of state.workspaceTasks ?? []) {
      let entityLabel: string | undefined = wt.entityLabel;
      if (!entityLabel) {
        if (wt.entityType === 'party' && wt.entityId) {
          const p = partyById.get(wt.entityId);
          entityLabel = p ? pickText(p.name, locale) : undefined;
        } else if (wt.entityType === 'deal' && wt.entityId) {
          const d = dealById.get(wt.entityId);
          entityLabel = d ? pickText(d.title, locale) : undefined;
        } else if (wt.entityType === 'project' && wt.entityId) {
          const pr = projectById.get(wt.entityId);
          entityLabel = pr ? `${pr.code} · ${pickText(pr.title, locale)}` : undefined;
        } else if (wt.entityType === 'invoice' && wt.entityId) {
          const inv = invoiceById.get(wt.entityId);
          entityLabel = inv?.number;
        } else if (wt.entityType === 'order' && wt.entityId) {
          const ord = orderById.get(wt.entityId);
          entityLabel = ord?.number;
        }
      }

      items.push({
        id: wt.id,
        title: wt.title,
        description: wt.description,
        taskType: wt.taskType,
        status: wt.status,
        priority: wt.priority,
        entityType: wt.entityType,
        entityId: wt.entityId,
        entityLabel,
        assigneeUserId: wt.assigneeUserId,
        assigneeName: wt.assigneeName,
        estimatedMinutes: wt.estimatedMinutes,
        dueAt: wt.dueAt,
        dueIsoDate: extractIsoDate(wt.dueAt),
        outcomeNote: wt.outcomeNote,
        raw: wt,
      });
    }

    return items.sort((a, b) => {
      if (a.status === 'done' && b.status !== 'done') return 1;
      if (a.status !== 'done' && b.status === 'done') return -1;
      const da = a.dueIsoDate ?? '9999-12-31';
      const db = b.dueIsoDate ?? '9999-12-31';
      return da.localeCompare(db);
    });
  }, [
    state.workspaceTasks,
    partyById,
    dealById,
    projectById,
    invoiceById,
    orderById,
    locale,
  ]);

  const selectedTask = useMemo(
    () =>
      selectedTaskId
        ? unifiedTasks.find((item) => item.id === selectedTaskId) ?? null
        : null,
    [selectedTaskId, unifiedTasks],
  );

  const delegatedStats = useMemo(() => {
    if (!user) return { total: 0, open: 0 };
    let total = 0;
    let open = 0;
    for (const item of unifiedTasks) {
      if (
        item.raw.createdByUserId === user.id &&
        item.assigneeUserId &&
        item.assigneeUserId !== user.id
      ) {
        total += 1;
        if (item.status !== 'done') open += 1;
      }
    }
    return { total, open };
  }, [unifiedTasks, user]);

  const canDeleteItem = (item: UnifiedTaskItem): boolean => {
    if (!canWriteTasks || !user) {
      return false;
    }
    if (user.role === 'owner' || user.role === 'admin') return true;
    if (
      user.dataScope === 'all' &&
      (user.role === 'manager' || hasPermission('members:manage'))
    ) {
      return true;
    }
    if (item.raw.createdByUserId) {
      if (item.raw.createdByUserId === user.id) return true;
    } else if (item.raw.assigneeUserId === user.id) {
      return true;
    }
    if (
      user.isDepartmentManager &&
      item.raw.assigneeUserId &&
      (user.departmentUserIds ?? []).includes(item.raw.assigneeUserId)
    ) {
      return true;
    }
    return false;
  };

  // Base filtered (scope + department + entity + search)
  const scopedTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unifiedTasks.filter((item) => {
      if (scopeFilter === 'mine' && user) {
        const assignedToMe = item.assigneeUserId === user.id;
        const unassignedMine =
          !item.assigneeUserId && item.raw.createdByUserId === user.id;
        if (!assignedToMe && !unassignedMine) return false;
      } else if (scopeFilter === 'delegated' && user) {
        if (
          item.raw.createdByUserId !== user.id ||
          !item.assigneeUserId ||
          item.assigneeUserId === user.id
        ) {
          return false;
        }
      } else if (scopeFilter === 'all' && deptFilter !== 'all') {
        if (!item.assigneeUserId) return false;
        const ownerInfo = teamOwnerById.get(item.assigneeUserId);
        if (!ownerInfo || ownerInfo.departmentId !== deptFilter) return false;
      }

      if (entityFilter !== 'all') {
        if (entityFilter === 'invoice') {
          if (item.entityType !== 'invoice' && item.entityType !== 'order') {
            return false;
          }
        } else if (item.entityType !== entityFilter) {
          return false;
        }
      }
      if (q) {
        const hay = `${item.title} ${item.description ?? ''} ${item.entityLabel ?? ''} ${item.assigneeName ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    unifiedTasks,
    scopeFilter,
    deptFilter,
    teamOwnerById,
    entityFilter,
    searchQuery,
    user,
  ]);

  // Bucket counts
  const counts = useMemo(() => {
    let open = 0;
    let overdue = 0;
    let today = 0;
    let upcoming = 0;
    let done = 0;
    for (const item of scopedTasks) {
      if (item.status === 'done') {
        done += 1;
        continue;
      }
      open += 1;
      if (item.dueIsoDate) {
        if (item.dueIsoDate < todayIso) overdue += 1;
        else if (item.dueIsoDate === todayIso) today += 1;
        else upcoming += 1;
      } else {
        upcoming += 1;
      }
    }
    return { open, overdue, today, upcoming, done };
  }, [scopedTasks, todayIso]);

  const listTasks = useMemo(() => {
    return scopedTasks.filter((item) => {
      if (bucket === 'done') return item.status === 'done';
      if (item.status === 'done') return false;
      if (bucket === 'open') return true;
      if (bucket === 'overdue') {
        return Boolean(item.dueIsoDate && item.dueIsoDate < todayIso);
      }
      if (bucket === 'today') return item.dueIsoDate === todayIso;
      if (bucket === 'upcoming') {
        return !item.dueIsoDate || item.dueIsoDate > todayIso;
      }
      return true;
    });
  }, [scopedTasks, bucket, todayIso]);

  // Group tasks by ISO date for Calendar view
  const tasksByIsoDate = useMemo(() => {
    const map = new Map<string, UnifiedTaskItem[]>();
    for (const item of scopedTasks) {
      if (!item.dueIsoDate) continue;
      const list = map.get(item.dueIsoDate) ?? [];
      list.push(item);
      map.set(item.dueIsoDate, list);
    }
    return map;
  }, [scopedTasks]);

  // Calendar grid computation (uses active workspace calendar system)
  const calendarGrid = useMemo(() => {
    if (workspaceCalendar === 'jalali') {
      const len = getJalaliMonthLength(calYear, calMonth);
      const firstGreg = jalaliToGregorian(calYear, calMonth, 1);
      const jsDow = new Date(
        firstGreg.gy,
        firstGreg.gm - 1,
        firstGreg.gd,
      ).getDay();
      const startOffset = (jsDow + 1) % 7; // Saturday = 0
      const cells: Array<{
        dayNumber: number;
        isoDate: string;
      } | null> = Array.from({ length: startOffset }, () => null);
      for (let d = 1; d <= len; d++) {
        const g = jalaliToGregorian(calYear, calMonth, d);
        cells.push({
          dayNumber: d,
          isoDate: toIsoDateString(g),
        });
      }
      while (cells.length % 7 !== 0) cells.push(null);
      return {
        monthTitle: `${getJalaliMonthName(calMonth, locale)} ${formatNumber(calYear, locale)}`,
        weekdays: isFa ? JALALI_WEEKDAYS_FA : JALALI_WEEKDAYS_EN,
        cells,
      };
    }

    const len = getGregorianMonthLength(calYear, calMonth);
    const startOffset = new Date(calYear, calMonth - 1, 1).getDay(); // Sunday = 0
    const cells: Array<{
      dayNumber: number;
      isoDate: string;
    } | null> = Array.from({ length: startOffset }, () => null);
    for (let d = 1; d <= len; d++) {
      cells.push({
        dayNumber: d,
        isoDate: toIsoDateString({ gy: calYear, gm: calMonth, gd: d }),
      });
    }
    while (cells.length % 7 !== 0) cells.push(null);
    return {
      monthTitle: `${getGregorianMonthName(calMonth, locale)} ${formatNumber(calYear, locale)}`,
      weekdays: isFa ? GREGORIAN_WEEKDAYS_FA : GREGORIAN_WEEKDAYS_EN,
      cells,
    };
  }, [workspaceCalendar, calYear, calMonth, locale, isFa]);

  const selectedDayTasks = useMemo(
    () => tasksByIsoDate.get(selectedDayIso) ?? [],
    [tasksByIsoDate, selectedDayIso],
  );

  const selectedDayLabel = useMemo(() => {
    const g = parseIsoDateParts(selectedDayIso) ?? todayGreg;
    if (workspaceCalendar === 'jalali') {
      const j = gregorianToJalali(g.gy, g.gm, g.gd);
      return `${formatNumber(j.jd, locale)} ${getJalaliMonthName(j.jm, locale)} ${formatNumber(j.jy, locale)}`;
    }
    return `${g.gd} ${getGregorianMonthName(g.gm, locale)} ${g.gy}`;
  }, [selectedDayIso, todayGreg, workspaceCalendar, locale]);

  // Handlers
  const handleQuickAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!quickTitle.trim() || !canWriteTasks) return;
    setQuickBusy(true);
    const ok = await createWorkspaceTask({
      title: quickTitle.trim(),
      taskType: quickType,
      dueAt: quickDue || null,
      entityType: 'general',
    });
    setQuickBusy(false);
    if (ok) {
      setQuickTitle('');
    }
  };

  const handleSaveTaskModal = async (e: FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim() || !canWriteTasks) return;
    setFormBusy(true);
    const estHours = Number(formEstimatedHours);
    const estimatedMinutes =
      Number.isFinite(estHours) && estHours > 0
        ? Math.max(15, Math.round(estHours * 60))
        : 120;
    let ok = false;
    if (editingTask) {
      ok = await updateWorkspaceTask(editingTask.id, {
        title: formTitle.trim(),
        description: formDesc.trim() || null,
        taskType: formType,
        priority: formPriority,
        entityType: formEntityType,
        entityId:
          formEntityType !== 'general' && formEntityId ? formEntityId : null,
        assigneeUserId: canAssignOthers ? formAssigneeId || null : undefined,
        estimatedMinutes,
        dueAt: formDueDate || null,
      });
    } else {
      ok = await createWorkspaceTask({
        title: formTitle.trim(),
        description: formDesc.trim() || undefined,
        taskType: formType,
        priority: formPriority,
        entityType: formEntityType,
        entityId:
          formEntityType !== 'general' && formEntityId ? formEntityId : null,
        assigneeUserId: canAssignOthers ? formAssigneeId || null : undefined,
        estimatedMinutes,
        dueAt: formDueDate || null,
      });
    }
    setFormBusy(false);
    if (ok) closeTaskModal();
  };

  const handleConfirmComplete = async (e: FormEvent) => {
    e.preventDefault();
    if (!completingTask) return;
    setCompleteBusy(true);
    const ok = await completeWorkspaceTask(completingTask.id, {
      outcomeNote: completeOutcome.trim() || undefined,
      nextFollowUpDueAt: scheduleNext && nextDueDate ? nextDueDate : null,
      nextFollowUpTitle:
        scheduleNext && nextTitle.trim() ? nextTitle.trim() : undefined,
      nextFollowUpType: scheduleNext ? nextType : undefined,
    });
    setCompleteBusy(false);
    if (ok) setCompletingTask(null);
  };

  const handleMoveTaskStatus = async (
    item: UnifiedTaskItem | WorkspaceTask,
    nextStatus: TaskStatus,
  ) => {
    if (item.status === nextStatus || !canWriteTasks) return;
    if (nextStatus === 'done') {
      await completeWorkspaceTask(item.id, {});
    } else {
      await updateWorkspaceTask(item.id, { status: nextStatus });
    }
  };

  const handleUpdateTaskPriority = async (
    item: UnifiedTaskItem | WorkspaceTask,
    priority: TaskPriority,
  ) => {
    if (item.priority === priority || !canWriteTasks) return;
    await updateWorkspaceTask(item.id, { priority });
  };

  const handleDeleteTaskItem = async (item: UnifiedTaskItem) => {
    if (!canDeleteItem(item)) return;
    await deleteWorkspaceTask(item.id);
    if (selectedTaskId === item.id) setSelectedTaskId(null);
  };

  const handleToggleItemDone = async (item: UnifiedTaskItem) => {
    if (!canWriteTasks) return;
    if (item.status === 'done') {
      await updateWorkspaceTask(item.id, { status: 'todo' });
    } else if (
      item.entityType === 'party' ||
      item.entityType === 'deal' ||
      item.taskType === 'followup' ||
      item.taskType === 'call' ||
      item.taskType === 'meeting'
    ) {
      openCompleteModal(item.raw);
    } else {
      await completeWorkspaceTask(item.id, {});
    }
  };

  const handleJumpEntity = (item: UnifiedTaskItem) => {
    if (item.entityType === 'party' && item.entityId) {
      if (onOpenParty) {
        onOpenParty(item.entityId);
      } else {
        onNavigateSubTab?.('crm', 'directory');
      }
      return;
    }
    if (item.entityType === 'deal') {
      onNavigateSubTab?.('crm', 'pipeline');
      return;
    }
    if (item.entityType === 'project') {
      onNavigate?.('projects');
      return;
    }
    if (item.entityType === 'invoice') {
      onNavigateSubTab?.('finance', 'invoices');
      return;
    }
    if (item.entityType === 'contract') {
      onNavigate?.('contracts');
      return;
    }
    if (item.entityType === 'order') {
      onNavigate?.('sales');
    }
  };

  const taskTypeMeta = (type: WorkspaceTaskType) => {
    switch (type) {
      case 'call':
        return {
          label: isFa ? 'تماس' : 'Call',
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
          label: isFa ? 'ایمیل/پیام' : 'Message',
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
  };

  const calendarChipClass = (item: UnifiedTaskItem, isOverdue: boolean) => {
    if (item.status === 'done') {
      return 'bg-emerald-50 text-emerald-700 border border-emerald-200/70 line-through dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30';
    }
    if (isOverdue) {
      return 'bg-rose-50 text-rose-700 border border-rose-200/80 dark:bg-rose-500/15 dark:text-rose-400 dark:border-rose-500/30';
    }
    switch (item.taskType) {
      case 'call':
        return 'bg-sky-50 text-sky-700 border border-sky-200/70 dark:bg-sky-500/15 dark:text-sky-400 dark:border-sky-500/30';
      case 'meeting':
        return 'bg-violet-50 text-violet-700 border border-violet-200/70 dark:bg-violet-500/15 dark:text-violet-400 dark:border-violet-500/30';
      case 'followup':
        return 'bg-amber-50 text-amber-800 border border-amber-200/70 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30';
      case 'email':
        return 'bg-indigo-50 text-indigo-700 border border-indigo-200/70 dark:bg-indigo-500/15 dark:text-indigo-400 dark:border-indigo-500/30';
      default:
        return 'bg-[#0071e3]/10 text-[#0066cc] border border-[#0071e3]/20 dark:text-[#2997ff]';
    }
  };

  const calendarLegendItems = [
    { key: 'todo', label: isFa ? 'وظیفه' : 'Task', dot: 'bg-[#0071e3]' },
    { key: 'followup', label: isFa ? 'پیگیری' : 'Follow-up', dot: 'bg-amber-500' },
    { key: 'call', label: isFa ? 'تماس' : 'Call', dot: 'bg-sky-500' },
    { key: 'meeting', label: isFa ? 'جلسه' : 'Meeting', dot: 'bg-violet-500' },
    { key: 'email', label: isFa ? 'ایمیل/پیام' : 'Message', dot: 'bg-indigo-500' },
    { key: 'overdue', label: isFa ? 'معوق' : 'Overdue', dot: 'bg-rose-500' },
    { key: 'done', label: isFa ? 'انجام‌شده' : 'Done', dot: 'bg-emerald-500' },
  ];

  const priorityLabel = (p: TaskPriority) => {
    if (p === 'urgent') return isFa ? 'فوری' : 'Urgent';
    if (p === 'high') return isFa ? 'بالا' : 'High';
    if (p === 'medium') return isFa ? 'متوسط' : 'Medium';
    return isFa ? 'کم' : 'Low';
  };

  const statusLabel = (s: TaskStatus, isOverdue: boolean) => {
    if (s === 'done') {
      return {
        text: isFa ? 'انجام‌شده' : 'Done',
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30',
      };
    }
    if (isOverdue) {
      return {
        text: isFa ? 'معوق' : 'Overdue',
        cls: 'bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-500/15 dark:text-rose-400 dark:border-rose-500/30',
      };
    }
    if (s === 'in_progress') {
      return {
        text: isFa ? 'در حال انجام' : 'In Progress',
        cls: 'bg-[#0071e3]/10 text-[#0066cc] border-[#0071e3]/20 dark:text-[#2997ff]',
      };
    }
    return {
      text: isFa ? 'برای انجام' : 'To Do',
      cls: 'bg-[#f5f5f7] text-[#424245] border-[#d2d2d7]/70 dark:bg-[#2c2c2e] dark:text-[#d1d1d6] dark:border-[#38383a]/70',
    };
  };

  const entityTypeLabel = (et: WorkspaceTaskEntityType) => {
    switch (et) {
      case 'party':
        return isFa ? 'مشتری' : 'Customer';
      case 'deal':
        return isFa ? 'معامله' : 'Deal';
      case 'contract':
        return isFa ? 'قرارداد' : 'Contract';
      case 'project':
        return isFa ? 'پروژه' : 'Project';
      case 'invoice':
        return isFa ? 'فاکتور' : 'Invoice';
      case 'order':
        return isFa ? 'سفارش' : 'Order';
      default:
        return isFa ? 'عمومی' : 'General';
    }
  };

  const priorityDot = (p: TaskPriority) => {
    if (p === 'urgent') return 'bg-rose-500';
    if (p === 'high') return 'bg-amber-500';
    if (p === 'medium') return 'bg-[#0071e3]';
    return 'bg-[#a1a1a6]';
  };

  const handlePrevMonth = () => {
    if (calMonth === 1) {
      setCalMonth(12);
      setCalYear((y) => y - 1);
    } else {
      setCalMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (calMonth === 12) {
      setCalMonth(1);
      setCalYear((y) => y + 1);
    } else {
      setCalMonth((m) => m + 1);
    }
  };

  const handleJumpToday = () => {
    setSelectedDayIso(todayIso);
    if (workspaceCalendar === 'jalali') {
      setCalYear(todayJalali.jy);
      setCalMonth(todayJalali.jm);
    } else {
      setCalYear(todayGreg.gy);
      setCalMonth(todayGreg.gm);
    }
  };

  return (
    <div className="space-y-5">
      {/* Page Header — Title & Primary CTA cleanly aligned */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[24px] font-semibold text-[#1d1d1f] tracking-tight dark:text-[#f5f5f7]">
            {isFa ? 'وظایف، پیگیری‌ها و تقویم' : 'Tasks, Follow-ups & Calendar'}
          </h1>
          <p className="text-[13.5px] text-[#6e6e73] mt-1 dark:text-[#a1a1a6]">
            {isFa
              ? 'مدیریت یکپارچه کارهای روزمره، پیگیری مشتریان، معاملات و وظایف پروژه‌ها در یک کارتابل مرکزی'
              : 'Unified daily hub for standalone tasks, customer follow-ups, deals, and project deliverables'}
          </p>
        </div>

        {canWriteTasks && (
          <button
            type="button"
            onClick={() => openCreateModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] active:scale-[0.98] rounded-full transition-all self-start sm:self-auto whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{isFa ? 'وظیفه جدید' : 'New Task'}</span>
          </button>
        )}
      </div>

      {/* Dedicated Unified Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        {/* Scope segmented toggle */}
        <div className="inline-flex flex-wrap items-center p-0.5 bg-[#f5f5f7] border border-[#d2d2d7]/70 rounded-full self-start dark:bg-[#2c2c2e] dark:border-[#38383a]/70">
          <button
            type="button"
            onClick={() => setScopeFilter('mine')}
            className={`px-3 py-1.5 text-[12px] font-medium rounded-full transition-colors whitespace-nowrap ${
              scopeFilter === 'mine'
                ? 'bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
            }`}
          >
            {isFa ? 'کارهای من' : 'My Tasks'}
          </button>
          {(canAssignOthers || delegatedStats.total > 0) && (
            <button
              type="button"
              onClick={() => setScopeFilter('delegated')}
              className={`px-3 py-1.5 text-[12px] font-medium rounded-full transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                scopeFilter === 'delegated'
                  ? 'bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                  : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
              }`}
            >
              <span>{isFa ? 'سپرده‌شده توسط من' : 'Delegated'}</span>
              {delegatedStats.open > 0 && (
                <span
                  className={`px-1.5 py-0.2 text-[10.5px] rounded-full tabular-nums ${
                    scopeFilter === 'delegated'
                      ? 'bg-[#0071e3]/10 text-[#0071e3] dark:text-[#2997ff]'
                      : 'bg-[#e5e5ea] dark:bg-[#38383a] text-[#424245] dark:text-[#d1d1d6]'
                  }`}
                >
                  {formatNumber(delegatedStats.open, locale)}
                </span>
              )}
            </button>
          )}
          {canSeeDepartmentScope && (
            <button
              type="button"
              onClick={() => setScopeFilter('department')}
              className={`px-3 py-1.5 text-[12px] font-medium rounded-full transition-colors whitespace-nowrap ${
                scopeFilter === 'department'
                  ? 'bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                  : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
              }`}
            >
              {user?.departmentName
                ? isFa
                  ? `دپارتمان ${pickText(user.departmentName, locale)}`
                  : `${pickText(user.departmentName, locale)} Dept`
                : isFa
                  ? 'دپارتمان من'
                  : 'My Dept'}
            </button>
          )}
          {canSeeAllScope && (
            <button
              type="button"
              onClick={() => setScopeFilter('all')}
              className={`px-3 py-1.5 text-[12px] font-medium rounded-full transition-colors whitespace-nowrap ${
                scopeFilter === 'all'
                  ? 'bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                  : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
              }`}
            >
              {isFa ? 'کل سازمان' : 'All Org'}
            </button>
          )}
        </div>

        {/* Right-side secondary filters & search */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Department filter for full-organization managers */}
          {canSeeAllScope &&
            scopeFilter === 'all' &&
            (state.hrDepartments ?? []).length > 0 && (
              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                aria-label={isFa ? 'فیلتر دپارتمان' : 'Filter department'}
                className="h-9 px-3.5 text-[12.5px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7]/80 rounded-full focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a]/80"
              >
                <option value="all">
                  {isFa ? 'همه دپارتمان‌ها' : 'All Departments'}
                </option>
                {(state.hrDepartments ?? []).map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {pickText(dept.name, locale)}
                  </option>
                ))}
              </select>
            )}

          {/* Entity filter */}
          <select
            value={entityFilter}
            onChange={(e) =>
              setEntityFilter(e.target.value as 'all' | WorkspaceTaskEntityType)
            }
            aria-label={isFa ? 'فیلتر منبع' : 'Filter source'}
            className="h-9 px-3.5 text-[12.5px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7]/80 rounded-full focus:outline-none focus:border-[#0071e3] dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a]/80"
          >
            <option value="all">{isFa ? 'همه بخش‌ها' : 'All Sources'}</option>
            <option value="general">{isFa ? 'وظایف عمومی' : 'General'}</option>
            <option value="party">{isFa ? 'مشتریان (CRM)' : 'Customers'}</option>
            <option value="deal">{isFa ? 'معاملات' : 'Deals'}</option>
            <option value="contract">{isFa ? 'قراردادها' : 'Contracts'}</option>
            <option value="project">{isFa ? 'پروژه‌ها' : 'Projects'}</option>
            <option value="invoice">
              {isFa ? 'فاکتورها و سفارشات' : 'Invoices & Orders'}
            </option>
          </select>

          {/* Search */}
          <div className="relative flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 text-[#86868b] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none dark:text-[#8e8e93]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isFa ? 'جستجو در وظایف...' : 'Search tasks...'}
              className="h-9 ps-8 pe-3.5 text-[12.5px] bg-white border border-[#d2d2d7]/80 rounded-full w-full sm:w-48 focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]/80"
            />
          </div>
        </div>
      </div>

      {/* ==================== TAB 1: LIST VIEW ==================== */}
      {tab === 'list' && (
        <div className="space-y-4">
          {/* Time Bucket Pills */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'open', label: isFa ? 'همه باز' : 'All Open', count: counts.open },
                {
                  id: 'overdue',
                  label: isFa ? 'معوق' : 'Overdue',
                  count: counts.overdue,
                  danger: counts.overdue > 0,
                },
                { id: 'today', label: isFa ? 'امروز' : 'Today', count: counts.today },
                { id: 'upcoming', label: isFa ? 'آینده' : 'Upcoming', count: counts.upcoming },
                { id: 'done', label: isFa ? 'انجام‌شده' : 'Completed', count: counts.done },
              ] as Array<{
                id: TimeBucket;
                label: string;
                count: number;
                danger?: boolean;
              }>
            ).map((b) => {
              const active = bucket === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setBucket(b.id)}
                  className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded-full border transition-colors inline-flex items-center gap-1.5 ${
                    active
                      ? 'bg-[#1d1d1f] text-white border-[#1d1d1f] dark:bg-[#f5f5f7] dark:text-[#1d1d1f] dark:border-[#f5f5f7]'
                      : b.danger
                        ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100 dark:bg-rose-500/15 dark:text-rose-400 dark:border-rose-500/30 dark:hover:bg-rose-500/25'
                        : 'bg-white text-[#424245] border-[#d2d2d7]/80 hover:border-[#86868b] dark:bg-[#1c1c1e] dark:text-[#d1d1d6] dark:border-[#38383a]/80 dark:hover:border-[#636366]'
                  }`}
                >
                  <span>{b.label}</span>
                  <span
                    className={`text-[11px] tabular-nums px-1.5 py-0.5 rounded-full ${
                      active
                        ? 'bg-white/20 text-white dark:bg-[#1c1c1e]/20'
                        : b.danger
                          ? 'bg-rose-200/70 text-rose-800 dark:text-rose-300'
                          : 'bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]'
                    }`}
                  >
                    {formatNumber(b.count, locale)}
                  </span>
                </button>
              );
            })}
          </div>

          {/* 1-Line Quick Add Bar */}
          {canWriteTasks && (
            <form
              onSubmit={handleQuickAdd}
              className="bg-white border border-[#d2d2d7]/70 rounded-[18px] p-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 dark:bg-[#1c1c1e] dark:border-[#38383a]/70"
            >
              <input
                type="text"
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                placeholder={
                  isFa
                    ? 'افزودن سریع وظیفه یا یادآور... (مثلاً: تماس با مشتری، ارسال قرارداد)'
                    : 'Quick add a task or reminder... (Press Enter)'
                }
                className="flex-1 px-3.5 py-2 text-[13.5px] bg-[#f5f5f7]/60 rounded-full border border-transparent focus:bg-white focus:border-[#0071e3] focus:outline-none dark:bg-[#2c2c2e]/60 dark:focus:bg-[#1c1c1e]"
              />
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={quickType}
                  onChange={(e) =>
                    setQuickType(e.target.value as WorkspaceTaskType)
                  }
                  className="px-3 py-2 text-[12.5px] bg-[#f5f5f7] border border-[#d2d2d7]/70 rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e] dark:border-[#38383a]/70"
                >
                  <option value="todo">{isFa ? 'وظیفه' : 'Task'}</option>
                  <option value="followup">{isFa ? 'پیگیری' : 'Follow-up'}</option>
                  <option value="call">{isFa ? 'تماس' : 'Call'}</option>
                  <option value="meeting">{isFa ? 'جلسه' : 'Meeting'}</option>
                  <option value="email">{isFa ? 'ایمیل/پیام' : 'Message'}</option>
                </select>
                <div className="w-40">
                  <DatePicker
                    value={quickDue}
                    onChange={setQuickDue}
                    className="w-full px-3 py-1.5 text-[12.5px] bg-[#f5f5f7] border border-[#d2d2d7]/70 rounded-full tabular-nums dark:bg-[#2c2c2e] dark:border-[#38383a]/70"
                  />
                </div>
                <button
                  type="submit"
                  disabled={quickBusy || !quickTitle.trim()}
                  className="px-4 py-2 text-[12.5px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-50 rounded-full transition-colors whitespace-nowrap"
                >
                  {isFa ? 'ثبت سریع' : 'Add'}
                </button>
              </div>
            </form>
          )}

          {/* Task Rows */}
          <div className="bg-white border border-[#d2d2d7]/60 rounded-[20px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            {listTasks.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
                <div className="text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {isFa
                    ? 'وظیفه‌ای در این بخش وجود ندارد'
                    : 'No tasks in this view'}
                </div>
                <p className="text-[12.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  {isFa
                    ? 'می‌توانید از نوار بالا سریع کار جدید بسازید یا برای مشتریان پیگیری ثبت کنید.'
                    : 'Use the quick-add bar above to schedule a task or customer follow-up.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                {listTasks.map((item) => {
                  const meta = taskTypeMeta(item.taskType);
                  const TypeIcon = meta.Icon;
                  const isOverdue = Boolean(
                    item.status !== 'done' &&
                      item.dueIsoDate &&
                      item.dueIsoDate < todayIso,
                  );
                  const isToday = Boolean(
                    item.status !== 'done' && item.dueIsoDate === todayIso,
                  );

                  const canEditRow = canWriteTasks;
                  return (
                    <div
                      key={item.id}
                      onClick={() => setSelectedTaskId(item.id)}
                      className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer transition-colors ${
                        selectedTaskId === item.id
                          ? 'bg-[#0071e3]/[0.05]'
                          : 'hover:bg-[#fbfbfd] dark:hover:bg-[#242426]'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <button
                          type="button"
                          disabled={!canEditRow}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleToggleItemDone(item);
                          }}
                          title={
                            item.status === 'done'
                              ? isFa
                                ? 'بازگرداندن به انجام‌نشده'
                                : 'Reopen'
                              : isFa
                                ? 'تکمیل وظیفه'
                                : 'Mark complete'
                          }
                          className={`mt-0.5 w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                            item.status === 'done'
                              ? 'bg-emerald-500 border-emerald-500 text-white'
                              : 'border-[#c7c7cc] hover:border-[#0071e3] text-transparent hover:text-[#0071e3]/40'
                          }`}
                        >
                          <Check className="w-3 h-3" />
                        </button>

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${priorityDot(item.priority)}`}
                              title={item.priority}
                            />
                            <span
                              className={`text-[14px] font-medium ${
                                item.status === 'done'
                                  ? 'line-through text-[#86868b] dark:text-[#8e8e93]'
                                  : 'text-[#1d1d1f] dark:text-[#f5f5f7]'
                              }`}
                            >
                              {item.title}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-full border ${meta.cls}`}
                            >
                              <TypeIcon className="w-3 h-3" />
                              {meta.label}
                            </span>
                            {item.entityType === 'project' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-full bg-purple-50 text-purple-700 border border-purple-200/70 dark:bg-purple-500/15 dark:text-purple-400 dark:border-purple-500/30">
                                <FolderKanban className="w-3 h-3" />
                                {isFa ? 'پروژه' : 'Project'}
                              </span>
                            )}
                          </div>

                          {(item.description || item.outcomeNote) && (
                            <p className="text-[12.5px] text-[#6e6e73] line-clamp-1 dark:text-[#a1a1a6]">
                              {item.outcomeNote
                                ? `${isFa ? 'نتیجه:' : 'Outcome:'} ${item.outcomeNote}`
                                : item.description}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-3 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                            {item.entityLabel && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleJumpEntity(item);
                                }}
                                className="inline-flex items-center gap-1 text-[#0066cc] hover:underline font-medium dark:text-[#2997ff]"
                              >
                                <Users className="w-3 h-3" />
                                <span className="truncate max-w-[200px]">
                                  {item.entityLabel}
                                </span>
                                <ArrowUpRight className="w-3 h-3" />
                              </button>
                            )}
                            {item.dueAt && (
                              <span
                                className={`inline-flex items-center gap-1 tabular-nums ${
                                  isOverdue
                                    ? 'text-rose-600 font-medium dark:text-rose-400'
                                    : isToday
                                      ? 'text-[#0071e3] font-medium dark:text-[#2997ff]'
                                      : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                                }`}
                              >
                                <Clock className="w-3 h-3" />
                                {isOverdue
                                  ? `${isFa ? 'معوق · ' : 'Overdue · '}${formatDate(item.dueAt, workspaceCalendar, locale)}`
                                  : isToday
                                    ? isFa
                                      ? 'امروز'
                                      : 'Today'
                                    : formatDate(
                                        item.dueAt,
                                        workspaceCalendar,
                                        locale,
                                      )}
                              </span>
                            )}
                            {item.assigneeName && (
                              <span className="text-[#86868b] dark:text-[#8e8e93]">
                                {user &&
                                item.raw.createdByUserId === user.id &&
                                item.assigneeUserId &&
                                item.assigneeUserId !== user.id
                                  ? `${isFa ? 'سپرده‌شده به' : 'Assigned to'}: ${item.assigneeName}`
                                  : item.assigneeName}
                              </span>
                            )}
                            {user &&
                              item.raw.createdByUserId &&
                              item.raw.createdByUserId !== user.id &&
                              item.assigneeUserId === user.id &&
                              teamOwnerById.get(item.raw.createdByUserId) && (
                                <span className="text-[#86868b] dark:text-[#8e8e93]">
                                  {isFa ? 'از طرف' : 'From'}{' '}
                                  {teamOwnerById.get(item.raw.createdByUserId)?.fullName}
                                </span>
                              )}
                          </div>
                        </div>
                      </div>

                      {/* Row actions */}
                      <div
                        className="flex items-center gap-1.5 shrink-0 self-end sm:self-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {item.status !== 'done' && canWriteTasks && (
                          <button
                            type="button"
                            onClick={() => openCompleteModal(item.raw)}
                            className="px-3 py-1.5 text-[11.5px] font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 rounded-full inline-flex items-center gap-1 transition-colors whitespace-nowrap dark:text-emerald-400 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 dark:border-emerald-500/30"
                          >
                            <Repeat className="w-3 h-3" />
                            {isFa ? 'تکمیل و پیگیری بعدی' : 'Complete & Next'}
                          </button>
                        )}
                        {canEditRow && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditUnifiedItem(item)}
                              className="p-1.5 rounded-full text-[#86868b] hover:text-[#1d1d1f] hover:bg-[#f5f5f7] transition-colors dark:text-[#8e8e93] dark:hover:text-[#f5f5f7] dark:hover:bg-[#2c2c2e]"
                              title={isFa ? 'ویرایش' : 'Edit'}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {canDeleteItem(item) && (
                              <button
                                type="button"
                                onClick={() => setPendingDeleteItem(item)}
                                className="p-1.5 rounded-full text-[#86868b] hover:text-rose-600 hover:bg-rose-50 transition-colors dark:text-[#8e8e93] dark:hover:text-rose-300 dark:hover:bg-rose-500/15"
                                title={isFa ? 'حذف' : 'Delete'}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 2: KANBAN VIEW (WITH DRAG & DROP) ==================== */}
      {tab === 'kanban' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
          {(
            [
              {
                status: 'todo',
                label: isFa ? 'برای انجام' : 'To Do',
                dot: 'bg-[#86868b]',
              },
              {
                status: 'in_progress',
                label: isFa ? 'در حال انجام' : 'In Progress',
                dot: 'bg-[#0071e3]',
              },
              {
                status: 'done',
                label: isFa ? 'انجام‌شده' : 'Done',
                dot: 'bg-emerald-500',
              },
            ] as Array<{ status: TaskStatus; label: string; dot: string }>
          ).map((col) => {
            const colItems = scopedTasks.filter(
              (tItem) => tItem.status === col.status,
            );
            const isDropOver = dragOverStatus === col.status;
            return (
              <div
                key={col.status}
                onDragOver={(e) => {
                  if (!canWriteTasks && !canWriteProjects) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverStatus !== col.status) {
                    setDragOverStatus(col.status);
                  }
                }}
                onDragLeave={(e) => {
                  if (
                    dragOverStatus === col.status &&
                    !e.currentTarget.contains(e.relatedTarget as Node | null)
                  ) {
                    setDragOverStatus(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverStatus(null);
                  const droppedId =
                    draggingTaskId || e.dataTransfer.getData('text/plain');
                  setDraggingTaskId(null);
                  if (!droppedId) return;
                  const draggedItem = unifiedTasks.find(
                    (u) => u.id === droppedId,
                  );
                  if (!draggedItem || draggedItem.status === col.status) return;
                  void handleMoveTaskStatus(draggedItem, col.status);
                }}
                className={`rounded-[20px] p-3.5 space-y-3 border-2 min-h-[360px] transition-all ${
                  isDropOver
                    ? 'bg-[#0071e3]/[0.06] dark:bg-[#2997ff]/12 border-[#0071e3] dark:border-[#2997ff] border-dashed'
                    : 'bg-[#f5f5f7]/80 border-transparent dark:bg-[#161618] dark:border-[#2c2c2e]/80'
                }`}
              >
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${col.dot}`} />
                    <span className="text-[13.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {col.label}
                    </span>
                  </div>
                  <span className="text-[11.5px] font-medium text-[#6e6e73] bg-white px-2 py-0.5 rounded-full border border-[#d2d2d7]/60 tabular-nums dark:text-[#a1a1a6] dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
                    {formatNumber(colItems.length, locale)}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {colItems.length === 0 ? (
                    <div
                      className={`py-10 text-center text-[12px] rounded-[14px] transition-colors ${
                        isDropOver
                          ? 'text-[#0071e3] font-medium bg-white/70 dark:text-[#2997ff] dark:bg-[#1c1c1e]/70'
                          : 'text-[#86868b] dark:text-[#8e8e93]'
                      }`}
                    >
                      {isDropOver
                        ? isFa
                          ? 'کارت را اینجا رها کنید'
                          : 'Drop card here'
                        : isFa
                          ? 'موردی نیست'
                          : 'Empty'}
                    </div>
                  ) : (
                    colItems.map((item) => {
                      const meta = taskTypeMeta(item.taskType);
                      const isOverdue = Boolean(
                        item.status !== 'done' &&
                          item.dueIsoDate &&
                          item.dueIsoDate < todayIso,
                      );
                      const canEditCard = canWriteTasks;
                      const isDraggingThis = draggingTaskId === item.id;
                      return (
                        <div
                          key={item.id}
                          draggable={canEditCard}
                          onDragStart={(e) => {
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', item.id);
                            setDraggingTaskId(item.id);
                          }}
                          onDragEnd={() => {
                            setDraggingTaskId(null);
                            setDragOverStatus(null);
                          }}
                          onClick={() => setSelectedTaskId(item.id)}
                          className={`bg-white border rounded-[15px] p-3.5 space-y-2 shadow-2xs transition-all cursor-pointer dark:bg-[#1c1c1e] ${
                            canEditCard ? 'active:cursor-grabbing' : ''
                          } ${
                            isDraggingThis
                              ? 'opacity-45 scale-[0.98] border-[#0071e3]/50'
                              : selectedTaskId === item.id
                                ? 'border-[#0071e3] ring-1 ring-[#0071e3]/20'
                                : 'border-[#d2d2d7]/60 hover:border-[#86868b]/70 dark:border-[#38383a]/60'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-1.5 min-w-0">
                              {canEditCard && (
                                <GripVertical className="w-3.5 h-3.5 text-[#aeaeb2] shrink-0 mt-0.5 cursor-grab" />
                              )}
                              <span
                                className={`text-[13.5px] font-medium leading-snug break-words ${
                                  item.status === 'done'
                                    ? 'line-through text-[#86868b] dark:text-[#8e8e93]'
                                    : 'text-[#1d1d1f] dark:text-[#f5f5f7]'
                                }`}
                              >
                                {item.title}
                              </span>
                            </div>
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 mt-1.5 ${priorityDot(item.priority)}`}
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 text-[10.5px] font-medium rounded-full border ${meta.cls}`}
                            >
                              {meta.label}
                            </span>
                            {item.entityType === 'project' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-medium rounded-full bg-purple-50 text-purple-700 border border-purple-200/70 dark:bg-purple-500/15 dark:text-purple-400 dark:border-purple-500/30">
                                <FolderKanban className="w-2.5 h-2.5" />
                                {isFa ? 'پروژه' : 'Project'}
                              </span>
                            )}
                            {item.entityLabel && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleJumpEntity(item);
                                }}
                                className="text-[11px] font-medium text-[#0066cc] hover:underline truncate max-w-[160px] dark:text-[#2997ff]"
                              >
                                {item.entityLabel}
                              </button>
                            )}
                          </div>

                          {item.assigneeName && (
                            <div className="text-[11.5px] text-[#86868b] truncate dark:text-[#8e8e93]">
                              {item.assigneeName}
                            </div>
                          )}

                          <div
                            className="flex items-center justify-between pt-1.5 border-t border-[#f5f5f7] text-[11.5px] dark:border-[#2c2c2e]"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <span
                              className={`tabular-nums ${
                                isOverdue
                                  ? 'text-rose-600 font-medium dark:text-rose-400'
                                  : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                              }`}
                            >
                              {item.dueAt
                                ? formatDate(
                                    item.dueAt,
                                    workspaceCalendar,
                                    locale,
                                  )
                                : '—'}
                            </span>

                            {canEditCard && (
                              <div className="flex items-center gap-1">
                                {item.status === 'todo' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleMoveTaskStatus(
                                        item,
                                        'in_progress',
                                      )
                                    }
                                    className="px-2 py-0.5 text-[11px] font-medium text-[#0066cc] bg-[#0071e3]/10 hover:bg-[#0071e3]/15 rounded-full dark:text-[#2997ff]"
                                  >
                                    {isFa ? 'شروع' : 'Start'}
                                  </button>
                                )}
                                {item.status !== 'done' ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleToggleItemDone(item)
                                    }
                                    className="px-2 py-0.5 text-[11px] font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-full dark:text-emerald-400 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25"
                                  >
                                    {isFa ? 'تکمیل' : 'Done'}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleMoveTaskStatus(item, 'todo')
                                    }
                                    className="px-2 py-0.5 text-[11px] text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                                  >
                                    {isFa ? 'بازگشایی' : 'Reopen'}
                                  </button>
                                )}
                              </div>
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
      )}

      {/* ==================== TAB 3: ACTIVE CALENDAR VIEW ==================== */}
      {tab === 'calendar' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Month Grid */}
          <div className="xl:col-span-8 bg-white border border-[#d2d2d7]/60 rounded-[20px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            {/* Calendar Toolbar */}
            <div className="px-5 py-4 border-b border-[#e5e5ea] bg-[#fbfbfd] flex flex-wrap items-center justify-between gap-3 dark:border-[#2c2c2e] dark:bg-[#161618]">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  className="w-8 h-8 rounded-full border border-[#d2d2d7]/80 bg-white hover:bg-[#f5f5f7] flex items-center justify-center text-[#1d1d1f] dark:border-[#38383a]/80 dark:bg-[#1c1c1e] dark:hover:bg-[#2c2c2e] dark:text-[#f5f5f7]"
                  aria-label={isFa ? 'ماه قبل' : 'Previous month'}
                >
                  <ChevronRight className="w-4 h-4 ltr:rotate-180" />
                </button>
                <div className="min-w-[140px] text-center font-display text-[16px] font-semibold text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                  {calendarGrid.monthTitle}
                </div>
                <button
                  type="button"
                  onClick={handleNextMonth}
                  className="w-8 h-8 rounded-full border border-[#d2d2d7]/80 bg-white hover:bg-[#f5f5f7] flex items-center justify-center text-[#1d1d1f] dark:border-[#38383a]/80 dark:bg-[#1c1c1e] dark:hover:bg-[#2c2c2e] dark:text-[#f5f5f7]"
                  aria-label={isFa ? 'ماه بعد' : 'Next month'}
                >
                  <ChevronLeft className="w-4 h-4 ltr:rotate-180" />
                </button>
                <button
                  type="button"
                  onClick={handleJumpToday}
                  className="ms-1 px-3 py-1.5 text-[12px] font-medium text-[#1d1d1f] bg-white hover:bg-[#f5f5f7] border border-[#d2d2d7]/80 rounded-full dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:hover:bg-[#2c2c2e] dark:border-[#38383a]/80"
                >
                  {isFa ? 'امروز' : 'Today'}
                </button>
              </div>

              <span className="text-[11.5px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                {workspaceCalendar === 'jalali'
                  ? isFa
                    ? 'تقویم شمسی'
                    : 'Jalali Calendar'
                  : isFa
                    ? 'تقویم میلادی'
                    : 'Gregorian Calendar'}
              </span>
            </div>

            {/* Color Legend Strip */}
            <div className="px-5 py-2.5 border-b border-[#f0f0f5] bg-white flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px] text-[#6e6e73] dark:bg-[#1c1c1e] dark:text-[#a1a1a6]">
              <span className="font-medium text-[#424245] dark:text-[#d1d1d6]">
                {isFa ? 'راهنمای رنگ‌ها:' : 'Legend:'}
              </span>
              {calendarLegendItems.map((leg) => (
                <span key={leg.key} className="inline-flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${leg.dot}`} />
                  <span>{leg.label}</span>
                </span>
              ))}
            </div>

            {/* Weekday Header */}
            <div className="grid grid-cols-7 border-b border-[#e5e5ea] bg-[#fbfbfd]/60 dark:bg-[#161618] dark:border-[#2c2c2e]">
              {calendarGrid.weekdays.map((wd) => (
                <div
                  key={wd}
                  className="py-2 text-center text-[11.5px] font-semibold text-[#6e6e73] dark:text-[#a1a1a6]"
                >
                  {wd}
                </div>
              ))}
            </div>

            {/* Day Cells */}
            <div className="grid grid-cols-7 divide-x divide-y divide-[#f0f0f5] rtl:divide-x-reverse">
              {calendarGrid.cells.map((cell, idx) => {
                if (!cell) {
                  return (
                    <div
                      key={`empty_${idx}`}
                      className="min-h-[86px] bg-[#fbfbfd]/50 dark:bg-[#161618]"
                    />
                  );
                }
                const dayTasks = tasksByIsoDate.get(cell.isoDate) ?? [];
                const isTodayCell = cell.isoDate === todayIso;
                const isSelected = cell.isoDate === selectedDayIso;

                return (
                  <div
                    key={cell.isoDate}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setSelectedDayIso(cell.isoDate);
                      setSelectedCalendarTaskId(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedDayIso(cell.isoDate);
                        setSelectedCalendarTaskId(null);
                      }
                    }}
                    className={`min-h-[86px] p-2 text-start flex flex-col justify-between transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#0071e3]/[0.06] ring-1 ring-inset ring-[#0071e3]/40'
                        : 'hover:bg-[#f5f5f7]/60 dark:hover:bg-[#2c2c2e]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 w-full">
                      <span
                        className={`w-6 h-6 rounded-full text-[12px] font-semibold tabular-nums flex items-center justify-center ${
                          isTodayCell
                            ? 'bg-[#0071e3] text-white'
                            : 'text-[#1d1d1f] dark:text-[#f5f5f7]'
                        }`}
                      >
                        {formatNumber(cell.dayNumber, locale)}
                      </span>
                    </div>

                    <div className="mt-1 space-y-1 w-full">
                      {dayTasks.slice(0, 2).map((dt) => {
                        const overdue =
                          dt.status !== 'done' && cell.isoDate < todayIso;
                        const isFocusedTask = selectedCalendarTaskId === dt.id;
                        return (
                          <button
                            key={dt.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedDayIso(cell.isoDate);
                              setSelectedCalendarTaskId(dt.id);
                            }}
                            title={
                              dt.description
                                ? `${dt.title}\n${dt.description}`
                                : dt.title
                            }
                            className={`w-full text-start px-1.5 py-0.5 rounded-md text-[10.5px] truncate font-medium transition-all ${calendarChipClass(dt, overdue)} ${
                              isFocusedTask
                                ? 'ring-2 ring-[#0071e3] ring-offset-1'
                                : 'hover:opacity-90'
                            }`}
                          >
                            {dt.title}
                          </button>
                        );
                      })}
                      {dayTasks.length > 2 && (
                        <div className="text-[10px] font-medium text-[#6e6e73] ps-1 tabular-nums dark:text-[#a1a1a6]">
                          +{formatNumber(dayTasks.length - 2, locale)}{' '}
                          {isFa ? 'مورد دیگر' : 'more'}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Selected Day Agenda Side Panel */}
          <div className="xl:col-span-4 bg-white border border-[#d2d2d7]/60 rounded-[20px] p-5 space-y-4 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#f0f0f5]">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[#0066cc] dark:text-[#2997ff]">
                  <CalendarIcon className="w-3.5 h-3.5" />
                  <span>
                    {selectedDayIso === todayIso
                      ? isFa
                        ? 'برنامه امروز'
                        : "Today's Schedule"
                      : isFa
                        ? 'برنامه روز انتخاب‌شده'
                        : 'Selected Day'}
                  </span>
                </div>
                <h2 className="font-display text-[17px] font-semibold text-[#1d1d1f] mt-1 tabular-nums dark:text-[#f5f5f7]">
                  {selectedDayLabel}
                </h2>
              </div>
              {canWriteTasks && (
                <button
                  type="button"
                  onClick={() => openCreateModal({ dueDate: selectedDayIso })}
                  className="px-3 py-1.5 text-[12px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {isFa ? 'ثبت برای این روز' : 'Add'}
                </button>
              )}
            </div>

            {selectedDayTasks.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <div className="text-[13px] font-medium text-[#424245] dark:text-[#d1d1d6]">
                  {isFa
                    ? 'وظیفه یا پیگیری برای این روز ثبت نشده است'
                    : 'No tasks scheduled for this day'}
                </div>
                {canWriteTasks && (
                  <button
                    type="button"
                    onClick={() => openCreateModal({ dueDate: selectedDayIso })}
                    className="text-[12.5px] font-medium text-[#0066cc] hover:underline dark:text-[#2997ff]"
                  >
                    {isFa ? '+ ثبت پیگیری یا جلسه جدید' : '+ Schedule a follow-up or meeting'}
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {[...selectedDayTasks]
                  .sort((a, b) => {
                    if (a.id === selectedCalendarTaskId) return -1;
                    if (b.id === selectedCalendarTaskId) return 1;
                    return 0;
                  })
                  .map((item) => {
                    const meta = taskTypeMeta(item.taskType);
                    const TypeIcon = meta.Icon;
                    const isOverdue = Boolean(
                      item.status !== 'done' &&
                        item.dueIsoDate &&
                        item.dueIsoDate < todayIso,
                    );
                    const statusBadge = statusLabel(item.status, isOverdue);
                    const isFocused = selectedCalendarTaskId === item.id;
                    const assigneeInfo = item.assigneeUserId
                      ? teamOwnerById.get(item.assigneeUserId)
                      : undefined;
                    const creatorInfo = item.raw?.createdByUserId
                      ? teamOwnerById.get(item.raw.createdByUserId)
                      : undefined;

                    return (
                      <div
                        key={item.id}
                        onClick={() => {
                          setSelectedCalendarTaskId(item.id);
                          setSelectedTaskId(item.id);
                        }}
                        className={`p-3.5 rounded-[16px] border space-y-2.5 cursor-pointer transition-all ${
                          isFocused
                            ? 'bg-[#0071e3]/[0.03] border-[#0071e3]/50 ring-2 ring-[#0071e3]/15'
                            : 'bg-[#fbfbfd] border-[#e5e5ea] hover:border-[#d2d2d7] dark:bg-[#161618] dark:border-[#2c2c2e] dark:hover:border-[#48484a]'
                        }`}
                      >
                        {/* Title + Status */}
                        <div className="flex items-start gap-2.5">
                          <button
                            type="button"
                            disabled={!canWriteTasks}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleToggleItemDone(item);
                            }}
                            title={
                              item.status === 'done'
                                ? isFa
                                  ? 'بازگرداندن به انجام‌نشده'
                                  : 'Reopen'
                                : isFa
                                  ? 'تکمیل وظیفه'
                                  : 'Mark complete'
                            }
                            className={`mt-0.5 w-4.5 h-4.5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                              item.status === 'done'
                                ? 'bg-emerald-500 border-emerald-500 text-white'
                                : 'border-[#c7c7cc] hover:border-[#0071e3] text-transparent'
                            }`}
                          >
                            <Check className="w-2.5 h-2.5" />
                          </button>
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <div
                                className={`text-[13.5px] font-semibold leading-snug break-words ${
                                  item.status === 'done'
                                    ? 'line-through text-[#86868b] dark:text-[#8e8e93]'
                                    : 'text-[#1d1d1f] dark:text-[#f5f5f7]'
                                }`}
                              >
                                {item.title}
                              </div>
                              <span
                                className={`px-2 py-0.5 text-[10px] font-medium rounded-full border shrink-0 ${statusBadge.cls}`}
                              >
                                {statusBadge.text}
                              </span>
                            </div>

                            {/* Badges: Type + Priority + Project source */}
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-medium rounded-full border ${meta.cls}`}
                              >
                                <TypeIcon className="w-3 h-3" />
                                {meta.label}
                              </span>
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-medium rounded-full bg-white border border-[#e5e5ea] text-[#424245] dark:bg-[#1c1c1e] dark:border-[#2c2c2e] dark:text-[#d1d1d6]">
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${priorityDot(item.priority)}`}
                                />
                                {isFa ? 'اولویت:' : 'Priority:'}{' '}
                                {priorityLabel(item.priority)}
                              </span>
                              {item.entityType === 'project' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-medium rounded-full bg-purple-50 text-purple-700 border border-purple-200/70 dark:bg-purple-500/15 dark:text-purple-400 dark:border-purple-500/30">
                                  <FolderKanban className="w-3 h-3" />
                                  {isFa ? 'پروژه' : 'Project'}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Full Task Description / Body Text */}
                        {item.description && (
                          <div className="bg-white border border-[#ececf0] rounded-[11px] px-3 py-2 text-[12.5px] leading-relaxed text-[#424245] whitespace-pre-line break-words dark:bg-[#1c1c1e] dark:text-[#d1d1d6]">
                            {item.description}
                          </div>
                        )}

                        {/* Outcome Note (when completed with notes) */}
                        {item.outcomeNote && (
                          <div className="bg-emerald-50/70 border border-emerald-200/70 rounded-[11px] px-3 py-2 text-[12px] leading-relaxed text-emerald-900 whitespace-pre-line break-words dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300">
                            <span className="font-semibold">
                              {isFa ? 'نتیجه: ' : 'Outcome: '}
                            </span>
                            {item.outcomeNote}
                          </div>
                        )}

                        {/* Complete Metadata Details */}
                        <div className="pt-2 border-t border-[#f0f0f5] space-y-1.5 text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          {item.entityLabel && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[#86868b] shrink-0 dark:text-[#8e8e93]">
                                {entityTypeLabel(item.entityType)}:
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleJumpEntity(item);
                                }}
                                className="inline-flex items-center gap-1 text-[#0066cc] hover:underline font-medium min-w-0 dark:text-[#2997ff]"
                              >
                                <span className="truncate">{item.entityLabel}</span>
                                <ArrowUpRight className="w-3 h-3 shrink-0" />
                              </button>
                            </div>
                          )}

                          {item.assigneeName && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[#86868b] shrink-0 dark:text-[#8e8e93]">
                                {isFa ? 'مسئول انجام:' : 'Assignee:'}
                              </span>
                              <span className="text-[#1d1d1f] font-medium truncate dark:text-[#f5f5f7]">
                                {item.assigneeName}
                                {assigneeInfo?.departmentName
                                  ? ` · ${pickText(assigneeInfo.departmentName, locale)}`
                                  : ''}
                              </span>
                            </div>
                          )}

                          {creatorInfo &&
                            item.raw?.createdByUserId !== item.assigneeUserId && (
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[#86868b] shrink-0 dark:text-[#8e8e93]">
                                  {isFa ? 'سپرده‌شده توسط:' : 'Assigned by:'}
                                </span>
                                <span className="text-[#424245] truncate dark:text-[#d1d1d6]">
                                  {creatorInfo.fullName}
                                </span>
                              </div>
                            )}

                          {item.raw?.createdAt && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[#86868b] shrink-0 dark:text-[#8e8e93]">
                                {isFa ? 'تاریخ ثبت:' : 'Created:'}
                              </span>
                              <span className="tabular-nums text-[#424245] dark:text-[#d1d1d6]">
                                {formatDate(
                                  item.raw.createdAt,
                                  workspaceCalendar,
                                  locale,
                                )}
                              </span>
                            </div>
                          )}

                          {item.raw?.completedAt && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[#86868b] shrink-0 dark:text-[#8e8e93]">
                                {isFa ? 'تاریخ تکمیل:' : 'Completed:'}
                              </span>
                              <span className="tabular-nums text-emerald-700 font-medium dark:text-emerald-400">
                                {formatDate(
                                  item.raw.completedAt,
                                  workspaceCalendar,
                                  locale,
                                )}
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Actions Footer */}
                        {canWriteTasks && (
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#f0f0f5]">
                              <div className="flex items-center gap-1.5">
                                {item.status === 'todo' && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void updateWorkspaceTask(item.id, {
                                        status: 'in_progress',
                                      });
                                    }}
                                    className="px-2.5 py-1 text-[11px] font-medium text-[#0066cc] bg-[#0071e3]/10 hover:bg-[#0071e3]/15 rounded-full transition-colors dark:text-[#2997ff]"
                                  >
                                    {isFa ? 'شروع' : 'Start'}
                                  </button>
                                )}
                                {item.status !== 'done' && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openCompleteModal(item.raw!);
                                    }}
                                    className="px-2.5 py-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-full inline-flex items-center gap-1 transition-colors dark:text-emerald-400 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25"
                                  >
                                    <Repeat className="w-3 h-3" />
                                    {isFa ? 'تکمیل و پیگیری بعدی' : 'Complete & Next'}
                                  </button>
                                )}
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openEditModal(item.raw!);
                                  }}
                                  className="p-1.5 rounded-full text-[#86868b] hover:text-[#1d1d1f] hover:bg-white transition-colors dark:text-[#8e8e93] dark:hover:text-[#f5f5f7] dark:hover:bg-[#1c1c1e]"
                                  title={isFa ? 'ویرایش' : 'Edit'}
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                {canDeleteItem(item) && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setPendingDeleteItem(item);
                                    }}
                                    className="p-1.5 rounded-full text-[#86868b] hover:text-rose-600 hover:bg-rose-50 transition-colors dark:text-[#8e8e93] dark:hover:text-rose-300 dark:hover:bg-rose-500/15"
                                    title={isFa ? 'حذف' : 'Delete'}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== MODAL: NEW / EDIT WORKSPACE TASK ==================== */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-[24px] w-full max-w-lg shadow-2xl border border-[#d2d2d7]/60 overflow-visible my-6 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="px-6 py-4 border-b border-[#f5f5f7] flex items-center justify-between dark:border-[#2c2c2e]">
              <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {editingTask
                  ? isFa
                    ? 'ویرایش وظیفه'
                    : 'Edit Task'
                  : isFa
                    ? 'ثبت وظیفه یا پیگیری جدید'
                    : 'New Task or Follow-up'}
              </h2>
              <button
                type="button"
                onClick={closeTaskModal}
                className="w-8 h-8 rounded-full hover:bg-[#f5f5f7] flex items-center justify-center text-[#6e6e73] dark:hover:bg-[#2c2c2e] dark:text-[#a1a1a6]"
                aria-label={t(locale, 'close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTaskModal} className="p-6 space-y-4">
              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                  {isFa ? 'عنوان وظیفه / پیگیری' : 'Task Title'}
                </label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder={
                    isFa
                      ? 'مثلاً: تماس پیگیری تایید پیش‌فاکتور'
                      : 'e.g. Call customer to confirm quote'
                  }
                  className={PILL_INPUT}
                  autoFocus
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {isFa ? 'نوع اقدام' : 'Activity Type'}
                  </label>
                  <select
                    value={formType}
                    onChange={(e) =>
                      setFormType(e.target.value as WorkspaceTaskType)
                    }
                    className={PILL_INPUT}
                  >
                    <option value="todo">{isFa ? 'وظیفه عمومی' : 'General Task'}</option>
                    <option value="followup">{isFa ? 'پیگیری' : 'Follow-up'}</option>
                    <option value="call">{isFa ? 'تماس تلفنی' : 'Phone Call'}</option>
                    <option value="meeting">{isFa ? 'جلسه' : 'Meeting'}</option>
                    <option value="email">{isFa ? 'ایمیل / پیام' : 'Email / Message'}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {isFa ? 'اولویت' : 'Priority'}
                  </label>
                  <select
                    value={formPriority}
                    onChange={(e) =>
                      setFormPriority(e.target.value as TaskPriority)
                    }
                    className={PILL_INPUT}
                  >
                    <option value="low">{isFa ? 'کم' : 'Low'}</option>
                    <option value="medium">{isFa ? 'متوسط' : 'Medium'}</option>
                    <option value="high">{isFa ? 'بالا' : 'High'}</option>
                    <option value="urgent">{isFa ? 'فوری' : 'Urgent'}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {isFa ? 'برآورد زمان (ساعت)' : 'Est. Hours'}
                  </label>
                  <input
                    type="number"
                    min="0.25"
                    max="500"
                    step="0.25"
                    value={formEstimatedHours}
                    onChange={(e) => setFormEstimatedHours(e.target.value)}
                    className={`${PILL_INPUT} tabular-nums`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                  {isFa ? 'تاریخ سررسید / پیگیری' : 'Due / Follow-up Date'}
                </label>
                <DatePicker
                  value={formDueDate}
                  onChange={setFormDueDate}
                  className={`${PILL_INPUT} tabular-nums`}
                />
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  {[
                    { label: isFa ? 'امروز' : 'Today', days: 0 },
                    { label: isFa ? 'فردا' : 'Tomorrow', days: 1 },
                    { label: isFa ? '۳ روز دیگر' : '+3 days', days: 3 },
                    { label: isFa ? 'هفته آینده' : '+1 week', days: 7 },
                  ].map((chip) => (
                    <button
                      key={chip.days}
                      type="button"
                      onClick={() => setFormDueDate(addDaysIso(todayIso, chip.days))}
                      className="px-2.5 py-1 text-[11px] font-medium text-[#424245] bg-[#f5f5f7] hover:bg-[#e5e5ea] dark:hover:bg-[#3a3a3c] rounded-full transition-colors dark:text-[#d1d1d6] dark:bg-[#2c2c2e]"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {isFa ? 'متصل به بخش' : 'Linked To'}
                  </label>
                    <select
                      value={formEntityType}
                      onChange={(e) => {
                        setFormEntityType(
                          e.target.value as WorkspaceTaskEntityType,
                        );
                        setFormEntityId('');
                      }}
                      className={PILL_INPUT}
                    >
                      <option value="general">
                        {isFa ? 'عمومی (مستقل)' : 'General (Standalone)'}
                      </option>
                      <option value="party">{isFa ? 'مشتری / سرنخ' : 'Customer / Lead'}</option>
                      <option value="deal">{isFa ? 'معامله (قیف فروش)' : 'Deal'}</option>
                      <option value="contract">{isFa ? 'قرارداد' : 'Contract'}</option>
                      <option value="project">{isFa ? 'پروژه' : 'Project'}</option>
                      <option value="invoice">{isFa ? 'فاکتور' : 'Invoice'}</option>
                      <option value="order">{isFa ? 'سفارش فروش' : 'Sales Order'}</option>
                    </select>
                  </div>

                  {formEntityType !== 'general' && (
                    <div>
                      <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                        {isFa ? 'انتخاب رکورد (قابل جستجو)' : 'Select Record (Searchable)'}
                      </label>
                      {formEntityType === 'party' && (
                        <SearchableSelect<Party>
                          key="task-picker-party"
                          resource="parties"
                          value={formEntityId}
                          onChange={(id) => setFormEntityId(id)}
                          placeholder={isFa ? 'جستجو و انتخاب مشتری...' : 'Search customer...'}
                          getOptionId={(p) => p.id}
                          getOptionLabel={(p) => pickText(p.name, locale)}
                          getOptionSublabel={(p) =>
                            [p.code, p.phone].filter(Boolean).join(' · ')
                          }
                          clearable
                        />
                      )}
                      {formEntityType === 'deal' && (
                        <LocalSearchableSelect
                          key="task-picker-deal"
                          locale={locale}
                          value={formEntityId}
                          onChange={(id) => setFormEntityId(id)}
                          placeholder={isFa ? 'جستجو و انتخاب معامله...' : 'Search deal...'}
                          options={state.deals.map((d) => {
                            const p = partyById.get(d.partyId);
                            const partyLabel = p ? pickText(p.name, locale) : '';
                            return {
                              id: d.id,
                              label: pickText(d.title, locale),
                              sublabel: [d.code, partyLabel].filter(Boolean).join(' · '),
                              searchText: `${d.title.fa} ${d.title.en} ${d.code} ${partyLabel}`,
                            };
                          })}
                          clearable
                        />
                      )}
                      {formEntityType === 'contract' && (
                        <SearchableSelect<Contract>
                          key="task-picker-contract"
                          resource="contracts"
                          value={formEntityId}
                          onChange={(id) => setFormEntityId(id)}
                          placeholder={isFa ? 'جستجو و انتخاب قرارداد...' : 'Search contract...'}
                          getOptionId={(c) => c.id}
                          getOptionLabel={(c) => c.title}
                          getOptionSublabel={(c) =>
                            [
                              c.number,
                              c.partyName ? pickText(c.partyName, locale) : undefined,
                            ]
                              .filter(Boolean)
                              .join(' · ')
                          }
                          clearable
                        />
                      )}
                      {formEntityType === 'project' && (
                        <SearchableSelect<Project>
                          key="task-picker-project"
                          resource="projects"
                          value={formEntityId}
                          onChange={(id) => setFormEntityId(id)}
                          placeholder={isFa ? 'جستجو و انتخاب پروژه...' : 'Search project...'}
                          getOptionId={(pr) => pr.id}
                          getOptionLabel={(pr) => pickText(pr.title, locale)}
                          getOptionSublabel={(pr) => pr.code}
                          clearable
                        />
                      )}
                      {formEntityType === 'invoice' && (
                        <SearchableSelect<Invoice>
                          key="task-picker-invoice"
                          resource="invoices"
                          value={formEntityId}
                          onChange={(id) => setFormEntityId(id)}
                          placeholder={isFa ? 'جستجو و انتخاب فاکتور...' : 'Search invoice...'}
                          getOptionId={(inv) => inv.id}
                          getOptionLabel={(inv) => inv.number}
                          getOptionSublabel={(inv) => {
                            const p = partyById.get(inv.partyId);
                            return p ? pickText(p.name, locale) : undefined;
                          }}
                          clearable
                        />
                      )}
                      {formEntityType === 'order' && (
                        <SearchableSelect<SalesOrder>
                          key="task-picker-order"
                          resource="orders"
                          value={formEntityId}
                          onChange={(id) => setFormEntityId(id)}
                          placeholder={isFa ? 'جستجو و انتخاب سفارش...' : 'Search order...'}
                          getOptionId={(ord) => ord.id}
                          getOptionLabel={(ord) => ord.number}
                          getOptionSublabel={(ord) => {
                            const p = partyById.get(ord.partyId);
                            return p ? pickText(p.name, locale) : undefined;
                          }}
                          clearable
                        />
                      )}
                    </div>
                  )}
              </div>

              {canAssignOthers && (
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {isFa ? 'مسئول انجام' : 'Assignee'}
                  </label>
                  <select
                    value={formAssigneeId}
                    onChange={(e) => setFormAssigneeId(e.target.value)}
                    className={PILL_INPUT}
                  >
                    {assignableOwners.map((owner) => (
                      <option key={owner.userId} value={owner.userId}>
                        {owner.fullName}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                  {isFa ? 'توضیحات (اختیاری)' : 'Notes (Optional)'}
                </label>
                <textarea
                  rows={2}
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  className={ROUNDED_TEXTAREA}
                />
              </div>

              <div className="pt-1 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={closeTaskModal}
                  className="px-4 py-2 text-[13px] font-medium text-[#424245] hover:bg-[#f5f5f7] rounded-full dark:text-[#d1d1d6] dark:hover:bg-[#2c2c2e]"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={
                    formBusy ||
                    !formTitle.trim() ||
                    (formEntityType !== 'general' && !formEntityId)
                  }
                  className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-60 rounded-full"
                >
                  {formBusy
                    ? t(locale, 'savingEllipsis')
                    : editingTask
                      ? isFa
                        ? 'ذخیره تغییرات'
                        : 'Save Changes'
                      : isFa
                        ? 'ثبت وظیفه'
                        : 'Create Task'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL: COMPLETE & SCHEDULE NEXT FOLLOW-UP ==================== */}
      {completingTask && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-[24px] w-full max-w-md shadow-2xl border border-[#d2d2d7]/60 overflow-visible my-6 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            <div className="px-6 py-4 border-b border-[#f5f5f7] flex items-center justify-between dark:border-[#2c2c2e]">
              <div>
                <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {isFa ? 'تکمیل وظیفه و پیگیری بعدی' : 'Complete & Schedule Next'}
                </h2>
                <p className="text-[12px] text-[#6e6e73] mt-0.5 truncate max-w-[280px] dark:text-[#a1a1a6]">
                  {completingTask.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCompletingTask(null)}
                className="w-8 h-8 rounded-full hover:bg-[#f5f5f7] flex items-center justify-center text-[#6e6e73] dark:hover:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmComplete} className="p-6 space-y-4">
              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                  {isFa ? 'نتیجه تماس / اقدام (اختیاری)' : 'Outcome Note (Optional)'}
                </label>
                <textarea
                  rows={2}
                  value={completeOutcome}
                  onChange={(e) => setCompleteOutcome(e.target.value)}
                  placeholder={
                    isFa
                      ? 'مثلاً: مشتری درخواست ارسال پیش‌فاکتور اصلاح‌شده داشت...'
                      : 'e.g. Customer requested revised quote by Tuesday...'
                  }
                  className={ROUNDED_TEXTAREA}
                  autoFocus
                />
              </div>

              <label className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-[14px] bg-[#f5f5f7] text-[13px] font-medium text-[#1d1d1f] cursor-pointer dark:bg-[#2c2c2e] dark:text-[#f5f5f7]">
                <input
                  type="checkbox"
                  checked={scheduleNext}
                  onChange={(e) => setScheduleNext(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#0071e3]"
                />
                <span>
                  {isFa
                    ? 'برنامه‌ریزی خودکار پیگیری بعدی'
                    : 'Schedule next follow-up automatically'}
                </span>
              </label>

              {scheduleNext && (
                <div className="space-y-3 p-3.5 rounded-[16px] border border-[#d2d2d7]/70 bg-[#fbfbfd] dark:border-[#38383a]/70 dark:bg-[#161618]">
                  <div>
                    <label className="block text-[11.5px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      {isFa ? 'عنوان پیگیری بعدی' : 'Next Follow-up Title'}
                    </label>
                    <input
                      type="text"
                      value={nextTitle}
                      onChange={(e) => setNextTitle(e.target.value)}
                      className={PILL_INPUT}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11.5px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                        {isFa ? 'نوع اقدام بعدی' : 'Type'}
                      </label>
                      <select
                        value={nextType}
                        onChange={(e) =>
                          setNextType(e.target.value as WorkspaceTaskType)
                        }
                        className={PILL_INPUT}
                      >
                        <option value="followup">{isFa ? 'پیگیری' : 'Follow-up'}</option>
                        <option value="call">{isFa ? 'تماس' : 'Call'}</option>
                        <option value="meeting">{isFa ? 'جلسه' : 'Meeting'}</option>
                        <option value="email">{isFa ? 'ایمیل/پیام' : 'Message'}</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                        {isFa ? 'تاریخ پیگیری بعدی' : 'Next Date'}
                      </label>
                      <DatePicker
                        value={nextDueDate}
                        onChange={setNextDueDate}
                        className={`${PILL_INPUT} tabular-nums`}
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { label: isFa ? 'فردا' : 'Tomorrow', days: 1 },
                      { label: isFa ? '۳ روز دیگر' : '+3 days', days: 3 },
                      { label: isFa ? 'هفته آینده' : '+1 week', days: 7 },
                      { label: isFa ? '۲ هفته دیگر' : '+2 weeks', days: 14 },
                    ].map((chip) => (
                      <button
                        key={chip.days}
                        type="button"
                        onClick={() =>
                          setNextDueDate(addDaysIso(todayIso, chip.days))
                        }
                        className="px-2.5 py-1 text-[11px] font-medium text-[#424245] bg-white border border-[#d2d2d7]/70 hover:border-[#0071e3] rounded-full dark:text-[#d1d1d6] dark:bg-[#1c1c1e] dark:border-[#38383a]/70"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-1 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setCompletingTask(null)}
                  className="px-4 py-2 text-[13px] font-medium text-[#424245] hover:bg-[#f5f5f7] rounded-full dark:text-[#d1d1d6] dark:hover:bg-[#2c2c2e]"
                >
                  {t(locale, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={completeBusy}
                  className="px-5 py-2 text-[13px] font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-full"
                >
                  {completeBusy
                    ? t(locale, 'savingEllipsis')
                    : scheduleNext
                      ? isFa
                        ? 'تکمیل و ثبت بعدی'
                        : 'Complete & Schedule'
                      : isFa
                        ? 'تکمیل وظیفه'
                        : 'Mark Done'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== SLIDE-OVER TASK DETAIL DRAWER (OPPOSITE SIDEBAR) ==================== */}
      {selectedTask && (
        <TaskDetailDrawer
          task={selectedTask.raw}
          todayIso={todayIso}
          canWrite={canWriteTasks}
          canDelete={canDeleteItem(selectedTask)}
          onClose={() => setSelectedTaskId(null)}
          onStatusChange={handleMoveTaskStatus}
          onPriorityChange={handleUpdateTaskPriority}
          onEdit={(task) => openEditModal(task)}
          onCompleteWithFollowUp={(task) => openCompleteModal(task)}
          onDelete={async () => {
            await handleDeleteTaskItem(selectedTask);
          }}
          onJumpEntity={() => handleJumpEntity(selectedTask)}
        />
      )}
      {/* Safe Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(pendingDeleteItem)}
        locale={locale}
        busy={deletingTask}
        title={isFa ? 'حذف وظیفه؟' : 'Delete this task?'}
        description={
          pendingDeleteItem
            ? isFa
              ? `وظیفه «${pendingDeleteItem.title}» حذف خواهد شد.`
              : `"${pendingDeleteItem.title}" will be permanently removed.`
            : undefined
        }
        onCancel={() => {
          if (!deletingTask) setPendingDeleteItem(null);
        }}
        onConfirm={async () => {
          if (!pendingDeleteItem) return;
          setDeletingTask(true);
          try {
            await handleDeleteTaskItem(pendingDeleteItem);
          } finally {
            setDeletingTask(false);
            setPendingDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
