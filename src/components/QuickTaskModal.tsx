import React, { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CalendarClock,
  Check,
  CheckCircle2,
  Circle,
  FileSignature,
  FolderKanban,
  Mail,
  Phone,
  Receipt,
  Repeat,
  ShoppingBag,
  Users,
  Video,
  X,
} from 'lucide-react';
import { formatDate } from '../lib/format';
import { t } from '../lib/i18n';
import { getTodayIsoDate } from '../lib/jalali';
import { useWorkspace } from '../store/useWorkspaceStore';
import type {
  TaskPriority,
  WorkspaceTaskEntityType,
  WorkspaceTaskType,
} from '../types/os';
import { DatePicker } from './ui/DatePicker';

export interface QuickTaskTarget {
  entityType: Exclude<WorkspaceTaskEntityType, 'general'>;
  entityId: string;
  entityLabel: string;
  defaultTitle?: string;
  defaultTaskType?: WorkspaceTaskType;
}

interface QuickTaskModalProps {
  target: QuickTaskTarget | null;
  onClose: () => void;
}

function addDaysIso(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
  return dt.toISOString().slice(0, 10);
}

const PILL_INPUT =
  'w-full px-3.5 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full text-[#1d1d1f] placeholder:text-[#86868b] focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-all dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:text-[#f5f5f7] dark:placeholder:text-[#8e8e93] dark:focus:bg-[#1c1c1e]';

export function QuickTaskModal({ target, onClose }: QuickTaskModalProps) {
  const {
    state,
    user,
    hasPermission,
    createWorkspaceTask,
    completeWorkspaceTask,
  } = useWorkspace();

  const { locale, calendar } = state.config;
  const isFa = locale === 'fa';
  const todayIso = useMemo(() => getTodayIsoDate(), []);

  const canWriteTasks =
    user?.role === 'owner' ||
    user?.role === 'admin' ||
    user?.role === 'manager' ||
    user?.role === 'member' ||
    hasPermission('crm:write') ||
    hasPermission('projects:write') ||
    hasPermission('sales:write') ||
    hasPermission('finance:pay') ||
    hasPermission('contracts:write');

  const teamOwners = state.teamOwners ?? [];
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

  const [title, setTitle] = useState('');
  const [taskType, setTaskType] = useState<WorkspaceTaskType>('followup');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [dueDate, setDueDate] = useState(() => addDaysIso(todayIso, 2));
  const [assigneeId, setAssigneeId] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    setTitle(target.defaultTitle ?? '');
    setTaskType(target.defaultTaskType ?? 'followup');
    setPriority('medium');
    setDueDate(addDaysIso(todayIso, 2));
    setAssigneeId(user?.id ?? '');
    setDescription('');
  }, [target, todayIso, user?.id]);

  const linkedTasks = useMemo(() => {
    if (!target) return [];
    return (state.workspaceTasks ?? [])
      .filter(
        (wt) =>
          wt.entityType === target.entityType &&
          wt.entityId === target.entityId,
      )
      .sort((a, b) => {
        if (a.status === 'done' && b.status !== 'done') return 1;
        if (a.status !== 'done' && b.status === 'done') return -1;
        return (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999');
      });
  }, [state.workspaceTasks, target]);

  if (!target) return null;

  const entityBadge = (() => {
    switch (target.entityType) {
      case 'contract':
        return {
          Icon: FileSignature,
          prefix: isFa ? 'قرارداد' : 'Contract',
          cls: 'bg-indigo-50 text-indigo-700 border-indigo-200/70 dark:bg-indigo-500/15 dark:text-indigo-400 dark:border-indigo-500/30',
        };
      case 'invoice':
        return {
          Icon: Receipt,
          prefix: isFa ? 'فاکتور' : 'Invoice',
          cls: 'bg-emerald-50 text-emerald-700 border-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30',
        };
      case 'order':
        return {
          Icon: ShoppingBag,
          prefix: isFa ? 'سفارش' : 'Order',
          cls: 'bg-amber-50 text-amber-800 border-amber-200/70 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
        };
      case 'project':
        return {
          Icon: FolderKanban,
          prefix: isFa ? 'پروژه' : 'Project',
          cls: 'bg-sky-50 text-sky-700 border-sky-200/70 dark:bg-sky-500/15 dark:text-sky-400 dark:border-sky-500/30',
        };
      case 'party':
        return {
          Icon: Users,
          prefix: isFa ? 'مشتری' : 'Customer',
          cls: 'bg-[#f5f5f7] text-[#1d1d1f] border-[#d2d2d7] dark:bg-[#2c2c2e] dark:text-[#f5f5f7] dark:border-[#38383a]',
        };
      case 'deal':
        return {
          Icon: CalendarClock,
          prefix: isFa ? 'معامله' : 'Deal',
          cls: 'bg-violet-50 text-violet-700 border-violet-200/70 dark:bg-violet-500/15 dark:text-violet-400 dark:border-violet-500/30',
        };
    }
  })();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !canWriteTasks) return;
    setSaving(true);
    const ok = await createWorkspaceTask({
      title: title.trim(),
      description: description.trim() || undefined,
      taskType,
      priority,
      entityType: target.entityType,
      entityId: target.entityId,
      assigneeUserId: canAssignOthers ? assigneeId || null : undefined,
      dueAt: dueDate || null,
    });
    setSaving(false);
    if (ok) {
      setTitle('');
      setDescription('');
      onClose();
    }
  };

  const handleMarkDone = async (taskId: string) => {
    if (!canWriteTasks) return;
    setTogglingId(taskId);
    await completeWorkspaceTask(taskId, {});
    setTogglingId(null);
  };

  const EntityIcon = entityBadge.Icon;
  const openLinkedTasks = linkedTasks.filter((tItem) => tItem.status !== 'done');

  return (
    <div
      className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-[22px] w-full max-w-lg shadow-2xl border border-[#d2d2d7]/70 overflow-visible my-6 dark:bg-[#1c1c1e] dark:border-[#38383a]/70"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#f5f5f7] flex items-start justify-between gap-3 dark:border-[#2c2c2e]">
          <div className="min-w-0">
            <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {isFa ? 'ثبت وظیفه / پیگیری مرتبط' : 'Schedule Linked Task / Follow-up'}
            </h2>
            <div className="mt-1.5 flex items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11.5px] font-medium rounded-full border max-w-full ${entityBadge.cls}`}
              >
                <EntityIcon className="w-3.5 h-3.5 shrink-0" />
                <span className="shrink-0">{entityBadge.prefix}:</span>
                <span className="truncate">{target.entityLabel}</span>
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t(locale, 'close')}
            className="w-8 h-8 rounded-full bg-[#f5f5f7] hover:bg-[#e5e5ea] dark:hover:bg-[#3a3a3c] flex items-center justify-center text-[#6e6e73] shrink-0 dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
              {isFa ? 'عنوان وظیفه یا پیگیری' : 'Task / Follow-up Title'}
            </label>
            <input
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                isFa
                  ? 'مثلاً: تماس برای تایید پرداخت یا تحویل مرحله اول'
                  : 'e.g. Call regarding payment or milestone delivery'
              }
              className={PILL_INPUT}
            />
          </div>

          {/* Quick Activity Type selector */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'followup', label: isFa ? 'پیگیری' : 'Follow-up', Icon: Repeat },
                { id: 'call', label: isFa ? 'تماس' : 'Call', Icon: Phone },
                { id: 'meeting', label: isFa ? 'جلسه' : 'Meeting', Icon: Video },
                { id: 'email', label: isFa ? 'پیام/ایمیل' : 'Message', Icon: Mail },
                { id: 'todo', label: isFa ? 'وظیفه' : 'Task', Icon: CheckCircle2 },
              ] as Array<{ id: WorkspaceTaskType; label: string; Icon: typeof Repeat }>
            ).map((opt) => {
              const Icon = opt.Icon;
              const active = taskType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTaskType(opt.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium rounded-full border transition-colors ${
                    active
                      ? 'bg-[#1d1d1f] text-white border-[#1d1d1f] dark:bg-[#f5f5f7] dark:text-[#1d1d1f] dark:border-[#f5f5f7]'
                      : 'bg-[#f5f5f7] text-[#424245] border-transparent hover:bg-[#e8e8ed] dark:bg-[#2c2c2e] dark:text-[#d1d1d6] dark:hover:bg-[#3a3a3c]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                {isFa ? 'تاریخ سررسید / پیگیری' : 'Due Date'}
              </label>
              <DatePicker
                value={dueDate}
                onChange={setDueDate}
                className={`${PILL_INPUT} tabular-nums`}
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                {isFa ? 'اولویت' : 'Priority'}
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className={PILL_INPUT}
              >
                <option value="low">{isFa ? 'کم' : 'Low'}</option>
                <option value="medium">{isFa ? 'متوسط' : 'Medium'}</option>
                <option value="high">{isFa ? 'بالا' : 'High'}</option>
                <option value="urgent">{isFa ? 'فوری' : 'Urgent'}</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { label: isFa ? 'امروز' : 'Today', days: 0 },
              { label: isFa ? 'فردا' : 'Tomorrow', days: 1 },
              { label: isFa ? '۳ روز بعد' : '+3 days', days: 3 },
              { label: isFa ? 'هفته آینده' : '+1 week', days: 7 },
            ].map((chip) => (
              <button
                key={chip.days}
                type="button"
                onClick={() => setDueDate(addDaysIso(todayIso, chip.days))}
                className="px-2.5 py-1 text-[11px] font-medium text-[#424245] bg-[#f5f5f7] hover:bg-[#e5e5ea] dark:hover:bg-[#3a3a3c] rounded-full transition-colors dark:text-[#d1d1d6] dark:bg-[#2c2c2e]"
              >
                {chip.label}
              </button>
            ))}
          </div>

          {canAssignOthers && (
            <div>
              <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                {isFa ? 'مسئول انجام' : 'Assignee'}
              </label>
              <select
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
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
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3.5 py-2.5 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[16px] text-[#1d1d1f] placeholder:text-[#86868b] focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-all dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:text-[#f5f5f7] dark:placeholder:text-[#8e8e93] dark:focus:bg-[#1c1c1e]"
            />
          </div>

          {openLinkedTasks.length > 0 && (
            <div className="pt-2 border-t border-[#f2f2f5] space-y-2 dark:border-[#2c2c2e]">
              <div className="text-[11.5px] font-semibold text-[#6e6e73] dark:text-[#a1a1a6]">
                {isFa
                  ? `وظایف باز این مورد (${openLinkedTasks.length})`
                  : `Open tasks for this record (${openLinkedTasks.length})`}
              </div>
              <div className="space-y-1.5 max-h-32 overflow-y-auto">
                {openLinkedTasks.map((wt) => {
                  const isOverdue = Boolean(wt.dueAt && wt.dueAt.slice(0, 10) < todayIso);
                  return (
                    <div
                      key={wt.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-[12px] bg-[#fbfbfd] border border-[#e5e5ea] dark:bg-[#161618] dark:border-[#2c2c2e]"
                    >
                      <button
                        type="button"
                        disabled={!canWriteTasks || togglingId === wt.id}
                        onClick={() => void handleMarkDone(wt.id)}
                        title={isFa ? 'تکمیل وظیفه' : 'Mark done'}
                        className="text-[#86868b] hover:text-emerald-600 transition-colors shrink-0 dark:text-[#8e8e93] dark:hover:text-emerald-300"
                      >
                        {togglingId === wt.id ? (
                          <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Circle className="w-4 h-4" />
                        )}
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="text-[12.5px] font-medium text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                          {wt.title}
                        </div>
                        {wt.dueAt && (
                          <div
                            className={`text-[11px] tabular-nums ${
                              isOverdue ? 'text-rose-600 font-medium dark:text-rose-400' : 'text-[#86868b] dark:text-[#8e8e93]'
                            }`}
                          >
                            {formatDate(wt.dueAt, calendar, locale)}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="pt-1 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-[13px] font-medium text-[#424245] hover:bg-[#f5f5f7] rounded-full dark:text-[#d1d1d6] dark:hover:bg-[#2c2c2e]"
            >
              {t(locale, 'cancel')}
            </button>
            <button
              type="submit"
              disabled={saving || !title.trim() || !canWriteTasks}
              className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-50 rounded-full transition-colors"
            >
              {saving
                ? t(locale, 'savingEllipsis')
                : isFa
                  ? 'ثبت وظیفه'
                  : 'Create Task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
