import { useState, type FormEvent } from 'react';
import { Play, Plus, Trash2, X } from 'lucide-react';
import { formatDate, formatNumber, pickText } from '../../lib/format';
import { t, tModuleName, type UiKey } from '../../lib/i18n';
import type { AutomationTab } from '../../lib/navigation';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type { AutomationActionType, ModuleId } from '../../types/os';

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
    deleteAutomation,
    testRunAutomation,
  } = useWorkspace();
  const { locale, calendar } = state.config;
  const tab: AutomationTab = activeTab ?? 'rules';
  const canWrite = hasPermission('automation:write');

  // New Rule Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [nameFa, setNameFa] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [triggerEvent, setTriggerEvent] =
    useState<TriggerEventOption>('order.confirmed');
  const [actionType, setActionType] =
    useState<Exclude<AutomationActionType, 'builtin'>>('create_notification');
  const [targetModule, setTargetModule] = useState<ModuleId>('automation');
  const [conditionLabel, setConditionLabel] = useState('');
  const [actionLabel, setActionLabel] = useState('');
  const [notifTitle, setNotifTitle] = useState('');
  const [notifBody, setNotifBody] = useState('');
  const [taskProjectId, setTaskProjectId] = useState(state.projects[0]?.id ?? '');
  const [taskTitle, setTaskTitle] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [creating, setCreating] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);

  const handleCreateRule = async (e: FormEvent) => {
    e.preventDefault();
    const nFa = nameFa.trim() || nameEn.trim();
    const nEn = nameEn.trim() || nameFa.trim();
    if (!nFa) return;

    const actionConfig: Record<string, unknown> = {};
    if (actionType === 'create_notification') {
      actionConfig.title = notifTitle.trim() || nEn;
      actionConfig.body = notifBody.trim() || nFa;
    } else if (actionType === 'create_task') {
      actionConfig.projectId = taskProjectId || state.projects[0]?.id || '';
      actionConfig.title = taskTitle.trim() || nEn;
    } else if (actionType === 'webhook') {
      actionConfig.url = webhookUrl.trim();
    }

    setCreating(true);
    const ok = await createCustomAutomation({
      nameFa: nFa,
      nameEn: nEn,
      triggerEvent,
      actionType,
      targetModule,
      conditionLabelFa: conditionLabel.trim() || undefined,
      conditionLabelEn: conditionLabel.trim() || undefined,
      actionLabelFa: actionLabel.trim() || undefined,
      actionLabelEn: actionLabel.trim() || undefined,
      actionConfig,
    });
    setCreating(false);
    if (ok) {
      setNameFa('');
      setNameEn('');
      setConditionLabel('');
      setActionLabel('');
      setNotifTitle('');
      setNotifBody('');
      setTaskTitle('');
      setWebhookUrl('');
      setModalOpen(false);
    }
  };

  const handleTestRun = async (ruleId: string) => {
    setTestingId(ruleId);
    await testRunAutomation(ruleId);
    setTestingId(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-[20px] font-semibold text-[#1d1d1f] tracking-tight">
            {t(locale, tab === 'rules' ? 'autoTabRules' : 'autoTabRuns')}
          </h2>
          <p className="text-[14px] text-[#6e6e73] max-w-3xl leading-relaxed">
            {t(locale, 'automationSubtitle')}
          </p>
        </div>

        {canWrite && tab === 'rules' && (
          <button
            type="button"
            onClick={() => {
              if (!taskProjectId && state.projects[0]) {
                setTaskProjectId(state.projects[0].id);
              }
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] active:scale-[0.98] transition-all whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>{t(locale, 'autoNewRuleBtn')}</span>
          </button>
        )}
      </div>

      {tab === 'rules' && (
        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] divide-y divide-[#f5f5f7]">
          {state.automations.map((rule) => {
            const targetActive = isModuleEnabled(rule.targetModule);
            return (
              <div
                key={rule.id}
                className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-[#6e6e73]">
                    <span className="font-mono text-[#0066cc] font-medium">
                      {rule.triggerEvent}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{pickText(rule.conditionLabel, locale)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {formatNumber(rule.runsCount, locale)} {t(locale, 'runs')}
                    </span>
                    {rule.isCustom && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#0066cc] font-medium">
                          {t(locale, 'autoCustomBadge')}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="text-[16px] font-semibold text-[#1d1d1f]">
                    {pickText(rule.name, locale)}
                  </div>
                  <div className="text-[13.5px] text-[#424245]">
                    {pickText(rule.actionLabel, locale)}
                    {!targetActive && (
                      <span className="text-amber-700 ms-2 font-medium">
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
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-[#86868b] disabled:opacity-50 whitespace-nowrap"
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
                        ? 'bg-[#1d1d1f] text-white hover:bg-[#424245]'
                        : 'bg-[#f5f5f7] text-[#6e6e73] border border-[#d2d2d7] hover:text-[#1d1d1f]'
                    }`}
                  >
                    {rule.enabled ? t(locale, 'enabled') : t(locale, 'disabled')}
                  </button>
                  {canWrite && rule.isCustom && (
                    <button
                      type="button"
                      onClick={() => void deleteAutomation(rule.id)}
                      aria-label={t(locale, 'remove')}
                      className="p-1.5 text-[#86868b] hover:text-rose-600 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'runs' && (
        <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] divide-y divide-[#f5f5f7]">
          {state.workflowRuns.length === 0 ? (
            <div className="px-6 py-12 text-center text-[13px] text-[#86868b]">
              {t(locale, 'autoNoRuns')}
            </div>
          ) : (
            state.workflowRuns.map((run) => {
              const statusColor =
                run.status === 'success'
                  ? 'text-emerald-700'
                  : run.status === 'failed'
                    ? 'text-rose-700'
                    : 'text-[#6e6e73]';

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
                      <span aria-hidden="true" className="text-[#86868b]">
                        ·
                      </span>
                      <span className="font-mono text-[#0066cc]">
                        {run.triggerEvent}
                      </span>
                      <span aria-hidden="true" className="text-[#86868b]">
                        ·
                      </span>
                      <span className="font-mono text-[#6e6e73]">
                        {run.actionType}
                      </span>
                    </div>
                    <div className="text-[14.5px] font-semibold text-[#1d1d1f]">
                      {pickText(run.ruleName, locale)}
                    </div>
                    <div className="text-[13px] text-[#424245]">
                      {pickText(run.summary, locale)}
                    </div>
                    {run.errorMessage && (
                      <div className="text-[12px] text-rose-700 font-mono">
                        {run.errorMessage}
                      </div>
                    )}
                  </div>

                  <div className="text-end shrink-0 space-y-0.5 tabular-nums">
                    <div className="text-[12px] font-mono text-[#1d1d1f]">
                      {formatNumber(run.durationMs, locale)}{' '}
                      {t(locale, 'autoDurationMs')}
                    </div>
                    <div className="text-[11.5px] text-[#6e6e73]">
                      {formatDate(run.createdAt, calendar, locale, true)}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Modal: New Custom Automation Rule */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleCreateRule}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-[#d2d2d7] rounded-[24px] p-6 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6"
          >
            <div className="flex items-center justify-between border-b border-[#d2d2d7]/60 pb-3.5">
              <h3 className="font-display text-[19px] font-semibold text-[#1d1d1f]">
                {t(locale, 'autoNewRuleBtn')}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label={t(locale, 'close')}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'autoRuleNameFaLabel')}
                </label>
                <input
                  required
                  value={nameFa}
                  onChange={(e) => setNameFa(e.target.value)}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'autoRuleNameEnLabel')}
                </label>
                <input
                  required
                  dir="ltr"
                  value={nameEn}
                  onChange={(e) => setNameEn(e.target.value)}
                  className="w-full px-4 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'autoTriggerEventLabel')}
                </label>
                <select
                  value={triggerEvent}
                  onChange={(e) =>
                    setTriggerEvent(e.target.value as TriggerEventOption)
                  }
                  className="w-full px-3 py-2 text-[12.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                >
                  {TRIGGER_EVENTS.map((ev) => (
                    <option key={ev} value={ev}>
                      {t(locale, `autoTrigger_${ev.replace('.', '_')}` as UiKey)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'autoActionTypeLabel')}
                </label>
                <select
                  value={actionType}
                  onChange={(e) =>
                    setActionType(
                      e.target.value as Exclude<AutomationActionType, 'builtin'>,
                    )
                  }
                  className="w-full px-3 py-2 text-[12.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                >
                  {ACTION_TYPES.map((at) => (
                    <option key={at} value={at}>
                      {t(locale, `autoAction_${at}` as UiKey)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'autoTargetModuleLabel')}
                </label>
                <select
                  value={targetModule}
                  onChange={(e) => setTargetModule(e.target.value as ModuleId)}
                  className="w-full px-3 py-2 text-[12.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                >
                  {TARGET_MODULES.map((m) => (
                    <option key={m} value={m}>
                      {tModuleName(locale, m)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {actionType === 'create_notification' && (
              <div className="space-y-3 p-4 bg-[#f5f5f7]/70 rounded-[16px]">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                    {t(locale, 'autoNotifTitleLabel')}
                  </label>
                  <input
                    required
                    value={notifTitle}
                    onChange={(e) => setNotifTitle(e.target.value)}
                    className="w-full px-4 py-2 text-[13px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                    {t(locale, 'autoNotifBodyLabel')}
                  </label>
                  <input
                    value={notifBody}
                    onChange={(e) => setNotifBody(e.target.value)}
                    className="w-full px-4 py-2 text-[13px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3]"
                  />
                </div>
              </div>
            )}

            {actionType === 'create_task' && (
              <div className="space-y-3 p-4 bg-[#f5f5f7]/70 rounded-[16px]">
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                    {t(locale, 'projectsSourceProject')}
                  </label>
                  <select
                    value={taskProjectId}
                    onChange={(e) => setTaskProjectId(e.target.value)}
                    className="w-full px-4 py-2 text-[13px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3]"
                  >
                    {state.projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code} · {pickText(p.title, locale)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                    {t(locale, 'autoTaskTitleLabel')}
                  </label>
                  <input
                    required
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    className="w-full px-4 py-2 text-[13px] bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3]"
                  />
                </div>
              </div>
            )}

            {actionType === 'webhook' && (
              <div className="space-y-1.5 p-4 bg-[#f5f5f7]/70 rounded-[16px]">
                <label className="block text-[12px] font-medium text-[#1d1d1f]">
                  {t(locale, 'autoWebhookUrlLabel')}
                </label>
                <input
                  required
                  type="url"
                  dir="ltr"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder="https://hooks.example.com/events"
                  className="w-full px-4 py-2 text-[13px] font-mono bg-white border border-[#d2d2d7] rounded-full focus:outline-none focus:border-[#0071e3]"
                />
                <p className="text-[11.5px] text-[#6e6e73]">
                  {t(locale, 'autoWebhookUrlHint')}
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'autoConditionLabel')}
                </label>
                <input
                  value={conditionLabel}
                  onChange={(e) => setConditionLabel(e.target.value)}
                  className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#1d1d1f] mb-1">
                  {t(locale, 'autoActionDescLabel')}
                </label>
                <input
                  value={actionLabel}
                  onChange={(e) => setActionLabel(e.target.value)}
                  className="w-full px-4 py-2 text-[13px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={creating}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60"
              >
                {creating ? t(locale, 'savingEllipsis') : t(locale, 'create')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
