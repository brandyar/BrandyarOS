import { useState, type FormEvent } from 'react';
import { Pencil, Play, Plus, Sparkles, Trash2, X } from 'lucide-react';
import {
  currencyInputToUsd,
  formatDate,
  formatMoney,
  formatNumber,
  pickText,
  usdToCurrencyInput,
} from '../../lib/format';
import { t, tModuleName, type UiKey } from '../../lib/i18n';
import type { AutomationTab } from '../../lib/navigation';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type {
  AutomationActionType,
  AutomationRule,
  ModuleId,
  TaskPriority,
  WorkspaceTaskType,
} from '../../types/os';
import { ConfirmDialog } from '../ui/ConfirmDialog';

interface AutomationViewProps {
  activeTab?: AutomationTab;
  onTabChange?: (tab: AutomationTab) => void;
}

type TriggerEventOption =
  | 'order.confirmed'
  | 'deal.won'
  | 'invoice.paid'
  | 'stock.low'
  | 'lead.captured';

type ConditionKind = 'always' | 'min_amount_usd' | 'text_contains';

const TRIGGER_EVENTS: TriggerEventOption[] = [
  'order.confirmed',
  'deal.won',
  'invoice.paid',
  'stock.low',
  'lead.captured',
];

const ACTION_TYPES: Array<Exclude<AutomationActionType, 'builtin'>> = [
  'create_notification',
  'create_task',
  'webhook',
  'ai_agent',
];

const TARGET_MODULES: ModuleId[] = [
  'automation',
  'crm',
  'sales',
  'inventory',
  'projects',
  'finance',
  'hr',
  'marketing',
];

export function AutomationView({ activeTab }: AutomationViewProps) {
  const {
    state,
    hasPermission,
    isModuleEnabled,
    toggleAutomation,
    createCustomAutomation,
    updateCustomAutomation,
    deleteAutomation,
    testRunAutomation,
  } = useWorkspace();
  const { locale, calendar, currency } = state.config;
  const isFa = locale === 'fa';
  const tab: AutomationTab = activeTab ?? 'rules';
  const canWrite = hasPermission('automation:write');
  const teamOwners = state.teamOwners ?? [];

  // Create / Edit Rule Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<AutomationRule | null>(null);
  const [ruleName, setRuleName] = useState('');
  const [triggerEvent, setTriggerEvent] =
    useState<TriggerEventOption>('order.confirmed');
  const [actionType, setActionType] =
    useState<Exclude<AutomationActionType, 'builtin'>>('create_notification');
  const [targetModule, setTargetModule] = useState<ModuleId>('automation');

  // Structured Condition Builder state
  const [conditionKind, setConditionKind] = useState<ConditionKind>('always');
  const [conditionAmountInput, setConditionAmountInput] = useState('');
  const [conditionKeyword, setConditionKeyword] = useState('');
  const [conditionLabel, setConditionLabel] = useState('');
  const [actionLabel, setActionLabel] = useState('');

  // Action config state
  const [notifTitle, setNotifTitle] = useState('');
  const [notifBody, setNotifBody] = useState('');
  const [taskProjectId, setTaskProjectId] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskType, setTaskType] = useState<WorkspaceTaskType>('followup');
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('medium');
  const [taskAssigneeUserId, setTaskAssigneeUserId] = useState('');
  const [taskDueInDays, setTaskDueInDays] = useState('2');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiOutputMode, setAiOutputMode] = useState<'notify' | 'create_task' | 'both'>('notify');

  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [pendingDeleteRule, setPendingDeleteRule] = useState<AutomationRule | null>(
    null,
  );
  const [deletingRule, setDeletingRule] = useState(false);

  const resetModalForm = () => {
    setEditingRule(null);
    setRuleName('');
    setTriggerEvent('order.confirmed');
    setActionType('create_notification');
    setTargetModule('automation');
    setConditionKind('always');
    setConditionAmountInput('');
    setConditionKeyword('');
    setConditionLabel('');
    setActionLabel('');
    setNotifTitle('');
    setNotifBody('');
    setTaskProjectId('');
    setTaskTitle('');
    setTaskType('followup');
    setTaskPriority('medium');
    setTaskAssigneeUserId('');
    setTaskDueInDays('2');
    setWebhookUrl('');
    setAiPrompt('');
    setAiOutputMode('notify');
  };

  const openNewRuleModal = () => {
    resetModalForm();
    setModalOpen(true);
  };

  const openEditRuleModal = (rule: AutomationRule) => {
    resetModalForm();
    setEditingRule(rule);
    setRuleName(pickText(rule.name, locale));
    setTriggerEvent(
      TRIGGER_EVENTS.includes(rule.triggerEvent as TriggerEventOption)
        ? (rule.triggerEvent as TriggerEventOption)
        : 'order.confirmed',
    );
    setActionType(
      !rule.actionType || rule.actionType === 'builtin'
        ? 'create_notification'
        : rule.actionType,
    );
    setTargetModule(rule.targetModule);
    setConditionLabel(pickText(rule.conditionLabel, locale));
    setActionLabel(pickText(rule.actionLabel, locale));

    const cfg = (rule.actionConfig ?? {}) as Record<string, unknown>;
    const cond = cfg.condition as
      | { kind?: ConditionKind; value?: number | string }
      | undefined;
    if (cond?.kind === 'min_amount_usd') {
      setConditionKind('min_amount_usd');
      const usdVal = Number(cond.value ?? 0);
      setConditionAmountInput(
        usdVal > 0 ? String(usdToCurrencyInput(usdVal, currency)) : '',
      );
    } else if (cond?.kind === 'text_contains') {
      setConditionKind('text_contains');
      setConditionKeyword(String(cond.value ?? ''));
    } else {
      setConditionKind('always');
    }

    if (rule.actionType === 'create_notification') {
      setNotifTitle(String(cfg.title ?? cfg.message ?? ''));
      setNotifBody(String(cfg.body ?? ''));
    } else if (rule.actionType === 'create_task') {
      const linkedProjectId =
        cfg.projectId
          ? String(cfg.projectId)
          : cfg.taskTarget === 'project'
            ? (state.projects[0]?.id ?? '')
            : '';
      setTaskProjectId(linkedProjectId);
      setTaskTitle(String(cfg.title ?? cfg.taskTitle ?? ''));
      setTaskType((cfg.taskType as WorkspaceTaskType) ?? 'followup');
      setTaskPriority((cfg.priority as TaskPriority) ?? 'medium');
      setTaskAssigneeUserId(String(cfg.assigneeUserId ?? ''));
      setTaskDueInDays(
        cfg.dueInDays !== undefined ? String(cfg.dueInDays) : '2',
      );
    } else if (rule.actionType === 'webhook') {
      setWebhookUrl(String(cfg.url ?? ''));
    } else if (rule.actionType === 'ai_agent') {
      setAiPrompt(String(cfg.prompt ?? ''));
      const mode = String(cfg.outputMode ?? 'notify');
      setAiOutputMode(
        mode === 'create_task' || mode === 'both' ? mode : 'notify',
      );
    }

    setModalOpen(true);
  };

  const handleSaveRule = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = ruleName.trim();
    if (!trimmedName) return;

    const actionConfig: Record<string, unknown> = {};

    // Structured condition persisted inside actionConfig.condition
    let autoCondFa = 'همیشه اجرا شود';
    let autoCondEn = 'Always run';
    if (conditionKind === 'min_amount_usd') {
      const rawAmt = Number(conditionAmountInput.replace(/,/g, ''));
      const minUsd =
        Number.isFinite(rawAmt) && rawAmt > 0
          ? currencyInputToUsd(rawAmt, currency)
          : 0;
      actionConfig.condition = { kind: 'min_amount_usd', value: minUsd };
      autoCondFa = `مبلغ حداقل ${formatMoney(minUsd, currency, 'fa')}`;
      autoCondEn = `Amount >= ${formatMoney(minUsd, currency, 'en')}`;
    } else if (conditionKind === 'text_contains' && conditionKeyword.trim()) {
      const kw = conditionKeyword.trim();
      actionConfig.condition = { kind: 'text_contains', value: kw };
      autoCondFa = `شامل عبارت «${kw}»`;
      autoCondEn = `Contains "${kw}"`;
    } else {
      actionConfig.condition = { kind: 'always' };
    }

    let autoActionFa = trimmedName;
    let autoActionEn = trimmedName;

    if (actionType === 'create_notification') {
      actionConfig.title = notifTitle.trim() || trimmedName;
      actionConfig.body = notifBody.trim() || trimmedName;
      autoActionFa = `ارسال اعلان: ${actionConfig.title}`;
      autoActionEn = `Send notification: ${actionConfig.title}`;
    } else if (actionType === 'create_task') {
      actionConfig.title = taskTitle.trim() || trimmedName;
      actionConfig.priority = taskPriority;
      actionConfig.taskType = taskType;
      if (taskAssigneeUserId) actionConfig.assigneeUserId = taskAssigneeUserId;
      const days = Math.max(0, Math.min(365, Math.round(Number(taskDueInDays) || 0)));
      actionConfig.dueInDays = days;
      if (taskProjectId) {
        actionConfig.taskTarget = 'project';
        actionConfig.projectId = taskProjectId;
        autoActionFa = `ساخت وظیفه در پروژه: ${actionConfig.title}`;
        autoActionEn = `Create task in project: ${actionConfig.title}`;
      } else {
        actionConfig.taskTarget = 'workspace';
        autoActionFa = `ساخت وظیفه: ${actionConfig.title}`;
        autoActionEn = `Create task: ${actionConfig.title}`;
      }
    } else if (actionType === 'webhook') {
      actionConfig.url = webhookUrl.trim();
      autoActionFa = `ارسال وب‌هوک به ${actionConfig.url}`;
      autoActionEn = `Send webhook to ${actionConfig.url}`;
    } else if (actionType === 'ai_agent') {
      actionConfig.prompt = aiPrompt.trim();
      actionConfig.outputMode = aiOutputMode;
      const summaryKey: UiKey =
        aiOutputMode === 'both'
          ? 'aiAutoSummaryBoth'
          : aiOutputMode === 'create_task'
            ? 'aiAutoSummaryTask'
            : 'aiAutoSummaryNotify';
      autoActionFa = t('fa', summaryKey);
      autoActionEn = t(locale === 'fa' ? 'en' : locale, summaryKey);
    }

    const finalCondFa = conditionLabel.trim() || autoCondFa;
    const finalCondEn = conditionLabel.trim() || autoCondEn;
    const finalActFa = actionLabel.trim() || autoActionFa;
    const finalActEn = actionLabel.trim() || autoActionEn;

    setSaving(true);
    let ok = false;
    if (editingRule) {
      ok = await updateCustomAutomation(editingRule.id, {
        nameFa: isFa ? trimmedName : editingRule.name.fa,
        nameEn: !isFa ? trimmedName : editingRule.name.en,
        triggerEvent,
        actionType,
        targetModule,
        conditionLabelFa: finalCondFa,
        conditionLabelEn: finalCondEn,
        actionLabelFa: finalActFa,
        actionLabelEn: finalActEn,
        actionConfig,
      });
    } else {
      ok = await createCustomAutomation({
        nameFa: trimmedName,
        nameEn: trimmedName,
        triggerEvent,
        actionType,
        targetModule,
        conditionLabelFa: finalCondFa,
        conditionLabelEn: finalCondEn,
        actionLabelFa: finalActFa,
        actionLabelEn: finalActEn,
        actionConfig,
      });
    }
    setSaving(false);
    if (ok) {
      resetModalForm();
      setModalOpen(false);
    }
  };

  const handleTestRun = async (ruleId: string) => {
    setTestingId(ruleId);
    await testRunAutomation(ruleId);
    setTestingId(null);
  };

  const supportsAmountCondition =
    triggerEvent === 'order.confirmed' ||
    triggerEvent === 'deal.won' ||
    triggerEvent === 'invoice.paid';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-[20px] font-semibold text-[#1d1d1f] tracking-tight dark:text-[#f5f5f7]">
            {t(locale, tab === 'rules' ? 'autoTabRules' : 'autoTabRuns')}
          </h2>
          <p className="text-[14px] text-[#6e6e73] max-w-3xl leading-relaxed dark:text-[#a1a1a6]">
            {t(locale, 'automationSubtitle')}
          </p>
        </div>

        {canWrite && tab === 'rules' && (
          <button
            type="button"
            onClick={openNewRuleModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] transition-all whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>{t(locale, 'autoNewRuleBtn')}</span>
          </button>
        )}
      </div>

      {tab === 'rules' && (
        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] divide-y divide-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a]/60 dark:divide-[#2c2c2e]">
          {state.automations.map((rule) => {
            const targetActive = isModuleEnabled(rule.targetModule);
            return (
              <div
                key={rule.id}
                className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    <span className="font-mono text-[#0066cc] font-medium dark:text-[#2997ff]">
                      {rule.triggerEvent}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{pickText(rule.conditionLabel, locale)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {formatNumber(rule.runsCount, locale)} {t(locale, 'runs')}
                    </span>
                    {rule.actionType === 'ai_agent' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-[#0071e3] font-medium dark:text-[#2997ff]">
                          <Sparkles className="w-3 h-3" />
                          AI
                        </span>
                      </>
                    )}
                    {rule.isCustom && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#0066cc] font-medium dark:text-[#2997ff]">
                          {t(locale, 'autoCustomBadge')}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    {pickText(rule.name, locale)}
                  </div>
                  <div className="text-[13.5px] text-[#424245] dark:text-[#d1d1d6]">
                    {pickText(rule.actionLabel, locale)}
                    {!targetActive && (
                      <span className="text-amber-700 ms-2 font-medium dark:text-amber-400">
                        ({t(locale, 'disabledModuleNotice')})
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
                  {canWrite && (
                    <button
                      type="button"
                      disabled={testingId === rule.id}
                      onClick={() => void handleTestRun(rule.id)}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-[#86868b] disabled:opacity-50 whitespace-nowrap dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a] dark:hover:border-[#636366]"
                    >
                      <Play className="w-3 h-3" />
                      <span>{t(locale, 'autoTestRunBtn')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!canWrite}
                    onClick={() => toggleAutomation(rule.id)}
                    className={`px-4 py-1.5 text-[12.5px] font-medium rounded-full transition-all whitespace-nowrap active:scale-[0.98] disabled:opacity-60 ${
                      rule.enabled
                        ? 'bg-[#1d1d1f] text-white hover:bg-[#424245] dark:bg-[#f5f5f7] dark:text-[#1d1d1f] dark:hover:bg-white'
                        : 'bg-[#f5f5f7] text-[#6e6e73] border border-[#d2d2d7] hover:text-[#1d1d1f] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:border-[#38383a] dark:hover:text-[#f5f5f7]'
                    }`}
                  >
                    {rule.enabled ? t(locale, 'enabled') : t(locale, 'disabled')}
                  </button>
                  {canWrite && rule.isCustom && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditRuleModal(rule)}
                        aria-label={isFa ? 'ویرایش قانون' : 'Edit rule'}
                        title={isFa ? 'ویرایش قانون' : 'Edit rule'}
                        className="p-1.5 text-[#86868b] hover:text-[#1d1d1f] transition-colors dark:text-[#8e8e93] dark:hover:text-[#f5f5f7]"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteRule(rule)}
                        aria-label={t(locale, 'remove')}
                        className="p-1.5 text-[#86868b] hover:text-rose-600 transition-colors dark:text-[#8e8e93] dark:hover:text-rose-300"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'runs' && (
        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] divide-y divide-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a]/60 dark:divide-[#2c2c2e]">
          {state.workflowRuns.length === 0 ? (
            <div className="px-6 py-12 text-center text-[13px] text-[#86868b] dark:text-[#8e8e93]">
              {t(locale, 'autoNoRuns')}
            </div>
          ) : (
            state.workflowRuns.map((run) => {
              const statusColor =
                run.status === 'success'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : run.status === 'failed'
                    ? 'text-rose-700 dark:text-rose-400'
                    : 'text-[#6e6e73] dark:text-[#a1a1a6]';

              return (
                <div
                  key={run.id}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[12px]">
                      <span className={`font-semibold ${statusColor}`}>
                        {t(locale, `autoRunStatus_${run.status}` as UiKey)}
                      </span>
                      <span aria-hidden="true" className="text-[#86868b] dark:text-[#8e8e93]">
                        ·
                      </span>
                      <span className="font-mono text-[#0066cc] dark:text-[#2997ff]">
                        {run.triggerEvent}
                      </span>
                      <span aria-hidden="true" className="text-[#86868b] dark:text-[#8e8e93]">
                        ·
                      </span>
                      <span className="font-mono text-[#6e6e73] dark:text-[#a1a1a6]">
                        {run.actionType}
                      </span>
                    </div>
                    <div className="text-[14.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {pickText(run.ruleName, locale)}
                    </div>
                    <div className="text-[13px] text-[#424245] dark:text-[#d1d1d6]">
                      {pickText(run.summary, locale)}
                    </div>
                    {run.errorMessage && (
                      <div className="text-[12px] text-rose-700 font-mono dark:text-rose-400">
                        {run.errorMessage}
                      </div>
                    )}
                  </div>

                  <div className="text-end shrink-0 space-y-0.5 tabular-nums">
                    <div className="text-[12px] font-mono text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {formatNumber(run.durationMs, locale)}{' '}
                      {t(locale, 'autoDurationMs')}
                    </div>
                    <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      {formatDate(run.createdAt, calendar, locale, true)}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Modal: Create / Edit Custom Automation Rule */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSaveRule}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6 dark:bg-[#1c1c1e] dark:border-[#38383a]"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5 dark:border-[#38383a]/60">
              <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {editingRule
                  ? isFa
                    ? 'ویرایش قانون اتوماسیون'
                    : 'Edit Automation Rule'
                  : t(locale, 'autoNewRuleBtn')}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                {t(locale, 'autoRuleNameLabel')}
              </label>
              <input
                required
                value={ruleName}
                onChange={(e) => setRuleName(e.target.value)}
                placeholder={t(locale, 'autoRuleNamePh')}
                className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'autoTriggerEventLabel')}
                </label>
                <select
                  value={triggerEvent}
                  onChange={(e) => {
                    const nextEv = e.target.value as TriggerEventOption;
                    setTriggerEvent(nextEv);
                    if (
                      conditionKind === 'min_amount_usd' &&
                      nextEv !== 'order.confirmed' &&
                      nextEv !== 'deal.won' &&
                      nextEv !== 'invoice.paid'
                    ) {
                      setConditionKind('always');
                    }
                  }}
                  className="w-full px-3 py-2 text-[12.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                >
                  {TRIGGER_EVENTS.map((ev) => (
                    <option key={ev} value={ev}>
                      {t(locale, `autoTrigger_${ev.replace('.', '_')}` as UiKey)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'autoActionTypeLabel')}
                </label>
                <select
                  value={actionType}
                  onChange={(e) =>
                    setActionType(
                      e.target.value as Exclude<AutomationActionType, 'builtin'>,
                    )
                  }
                  className="w-full px-3 py-2 text-[12.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                >
                  {ACTION_TYPES.map((at) => (
                    <option key={at} value={at}>
                      {t(locale, `autoAction_${at}` as UiKey)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'autoTargetModuleLabel')}
                </label>
                <select
                  value={targetModule}
                  onChange={(e) => setTargetModule(e.target.value as ModuleId)}
                  className="w-full px-3 py-2 text-[12.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                >
                  {TARGET_MODULES.map((m) => (
                    <option key={m} value={m}>
                      {tModuleName(locale, m)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Real Structured Condition Builder */}
            <div className="p-4 bg-[#f5f5f7]/70 rounded-[16px] space-y-3 dark:bg-[#2c2c2e]/70">
              <div className="text-[12px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                {isFa ? 'شرط اجرا (Condition)' : 'Execution Condition'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={conditionKind}
                  onChange={(e) =>
                    setConditionKind(e.target.value as ConditionKind)
                  }
                  className="w-full px-3.5 py-2 text-[13px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                >
                  <option value="always">
                    {isFa ? 'همیشه اجرا شود' : 'Always run'}
                  </option>
                  {supportsAmountCondition && (
                    <option value="min_amount_usd">
                      {isFa
                        ? `مبلغ بیشتر یا مساوی (${currency})`
                        : `Amount >= threshold (${currency})`}
                    </option>
                  )}
                  <option value="text_contains">
                    {isFa ? 'متن رویداد شامل عبارت باشد' : 'Payload contains keyword'}
                  </option>
                </select>

                {conditionKind === 'min_amount_usd' && (
                  <input
                    type="number"
                    min={0}
                    step="any"
                    required
                    value={conditionAmountInput}
                    onChange={(e) => setConditionAmountInput(e.target.value)}
                    placeholder={
                      isFa ? `حداقل مبلغ (${currency})` : `Min amount (${currency})`
                    }
                    className="w-full px-3.5 py-2 text-[13px] bg-white border border-[#d2d2d7] rounded-full tabular-nums focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                  />
                )}

                {conditionKind === 'text_contains' && (
                  <input
                    type="text"
                    required
                    value={conditionKeyword}
                    onChange={(e) => setConditionKeyword(e.target.value)}
                    placeholder={
                      isFa ? 'مثلاً: VIP یا سازمانی' : 'e.g. VIP or Enterprise'
                    }
                    className="w-full px-3.5 py-2 text-[13px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                  />
                )}
              </div>
            </div>

            {actionType === 'create_notification' && (
              <div className="space-y-3 p-4 bg-[#f5f5f7]/70 rounded-[16px] dark:bg-[#2c2c2e]/70">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {t(locale, 'autoNotifTitleLabel')}
                  </label>
                  <input
                    required
                    value={notifTitle}
                    onChange={(e) => setNotifTitle(e.target.value)}
                    className="w-full px-4 py-2 text-[13px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {t(locale, 'autoNotifBodyLabel')}
                  </label>
                  <input
                    value={notifBody}
                    onChange={(e) => setNotifBody(e.target.value)}
                    className="w-full px-4 py-2 text-[13px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                  />
                </div>
              </div>
            )}

            {actionType === 'create_task' && (
              <div className="space-y-3 p-4 bg-[#f5f5f7]/70 rounded-[16px] dark:bg-[#2c2c2e]/70">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {t(locale, 'autoTaskTitleLabel')}
                  </label>
                  <input
                    required
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    placeholder={
                      isFa
                        ? 'مثلاً: تماس پیگیری با مشتری جدید'
                        : 'e.g. Follow up with new lead'
                    }
                    className="w-full px-4 py-2 text-[13px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                  />
                </div>

                <div>
                  <label className="block text-[11.5px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                    {isFa ? 'اتصال به پروژه (اختیاری)' : 'Link to Project (Optional)'}
                  </label>
                  <select
                    value={taskProjectId}
                    onChange={(e) => setTaskProjectId(e.target.value)}
                    className="w-full px-3.5 py-2 text-[12.5px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                  >
                    <option value="">
                      {isFa ? 'بدون پروژه (وظیفه عمومی)' : 'No project (General task)'}
                    </option>
                    {state.projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code} · {pickText(p.title, locale)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11.5px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      {isFa ? 'نوع وظیفه' : 'Task Type'}
                    </label>
                    <select
                      value={taskType}
                      onChange={(e) =>
                        setTaskType(e.target.value as WorkspaceTaskType)
                      }
                      className="w-full px-3.5 py-2 text-[12.5px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                    >
                      <option value="followup">{isFa ? 'پیگیری' : 'Follow-up'}</option>
                      <option value="call">{isFa ? 'تماس' : 'Call'}</option>
                      <option value="meeting">{isFa ? 'جلسه' : 'Meeting'}</option>
                      <option value="todo">{isFa ? 'وظیفه' : 'Task'}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11.5px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      {isFa ? 'اولویت' : 'Priority'}
                    </label>
                    <select
                      value={taskPriority}
                      onChange={(e) =>
                        setTaskPriority(e.target.value as TaskPriority)
                      }
                      className="w-full px-3.5 py-2 text-[12.5px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                    >
                      <option value="low">{isFa ? 'کم' : 'Low'}</option>
                      <option value="medium">{isFa ? 'متوسط' : 'Medium'}</option>
                      <option value="high">{isFa ? 'بالا' : 'High'}</option>
                      <option value="urgent">{isFa ? 'فوری' : 'Urgent'}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11.5px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      {isFa ? 'مسئول انجام' : 'Assignee'}
                    </label>
                    <select
                      value={taskAssigneeUserId}
                      onChange={(e) => setTaskAssigneeUserId(e.target.value)}
                      className="w-full px-3.5 py-2 text-[12.5px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                    >
                      <option value="">
                        {isFa ? 'بدون تعیین (عمومی)' : 'Unassigned'}
                      </option>
                      {teamOwners.map((o) => (
                        <option key={o.userId} value={o.userId}>
                          {o.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11.5px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      {isFa ? 'سررسید (تعداد روز بعد)' : 'Due in (days)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={365}
                      value={taskDueInDays}
                      onChange={(e) => setTaskDueInDays(e.target.value)}
                      className="w-full px-3.5 py-2 text-[12.5px] bg-white border border-[#d2d2d7] rounded-full tabular-nums focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                    />
                  </div>
                </div>
              </div>
            )}

            {actionType === 'webhook' && (
              <div className="space-y-1.5 p-4 bg-[#f5f5f7]/70 rounded-[16px] dark:bg-[#2c2c2e]/70">
                <label className="block text-[12px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'autoWebhookUrlLabel')}
                </label>
                <input
                  required
                  type="url"
                  dir="ltr"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder="https://hooks.example.com/events"
                  className="w-full px-4 py-2 text-[13px] font-mono bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                />
                <p className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  {t(locale, 'autoWebhookUrlHint')}
                </p>
              </div>
            )}

            {actionType === 'ai_agent' && (
              <div className="space-y-3 p-4 bg-[#f5f5f7]/70 rounded-[16px] dark:bg-[#2c2c2e]/70">
                <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#0071e3] dark:text-[#2997ff]">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{t(locale, 'aiAutoInstructionTitle')}</span>
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                    {t(locale, 'aiAutoPromptLabel')}
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    placeholder={t(locale, 'aiAutoPromptPh')}
                    className="w-full px-3.5 py-2.5 text-[13px] bg-white border border-[#d2d2d7] rounded-[14px] focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                  />
                </div>
                <div>
                  <label className="block text-[11.5px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                    {t(locale, 'aiAutoOutputLabel')}
                  </label>
                  <select
                    value={aiOutputMode}
                    onChange={(e) =>
                      setAiOutputMode(e.target.value as 'notify' | 'create_task' | 'both')
                    }
                    className="w-full px-3.5 py-2 text-[12.5px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                  >
                    <option value="notify">
                      {t(locale, 'aiAutoOutputNotify')}
                    </option>
                    <option value="create_task">
                      {t(locale, 'aiAutoOutputTask')}
                    </option>
                    <option value="both">
                      {t(locale, 'aiAutoOutputBoth')}
                    </option>
                  </select>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'autoConditionLabel')}
                </label>
                <input
                  value={conditionLabel}
                  onChange={(e) => setConditionLabel(e.target.value)}
                  placeholder={isFa ? 'خودکار از شرط بالا' : 'Auto from condition'}
                  className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1 dark:text-[#f5f5f7]">
                  {t(locale, 'autoActionDescLabel')}
                </label>
                <input
                  value={actionLabel}
                  onChange={(e) => setActionLabel(e.target.value)}
                  placeholder={isFa ? 'خودکار از عملیات بالا' : 'Auto from action'}
                  className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
              >
                {saving
                  ? t(locale, 'savingEllipsis')
                  : editingRule
                    ? t(locale, 'save')
                    : t(locale, 'create')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Safe Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(pendingDeleteRule)}
        locale={locale}
        busy={deletingRule}
        title={isFa ? 'حذف قانون اتوماسیون؟' : 'Delete automation rule?'}
        description={
          pendingDeleteRule
            ? isFa
              ? `قانون «${pickText(pendingDeleteRule.name, locale)}» به‌صورت دائمی حذف خواهد شد.`
              : `"${pickText(pendingDeleteRule.name, locale)}" will be permanently removed.`
            : undefined
        }
        onCancel={() => {
          if (!deletingRule) setPendingDeleteRule(null);
        }}
        onConfirm={async () => {
          if (!pendingDeleteRule) return;
          setDeletingRule(true);
          try {
            await deleteAutomation(pendingDeleteRule.id);
          } finally {
            setDeletingRule(false);
            setPendingDeleteRule(null);
          }
        }}
      />
    </div>
  );
}
