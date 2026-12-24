import React, { useCallback, useEffect, useState } from 'react';
import {
  Bot,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Loader2,
  RefreshCw,
  Search,
  User,
} from 'lucide-react';
import {
  apiFetchPlatformAuditLogs,
  apiFetchWorkspaceAuditLogs,
  type AuditLogRecord,
} from '../lib/api';
import { formatDate } from '../lib/format';
import { t, translateError } from '../lib/i18n';
import type { CalendarSystem, Locale } from '../types/os';

interface AuditLogPanelProps {
  mode: 'workspace' | 'platform';
  authToken: string | null;
  locale: Locale;
  calendar: CalendarSystem;
  title?: string;
  subtitle?: string;
  workspaceOptions?: Array<{ id: string; label: string }>;
}

const ENTITY_FILTER_OPTIONS = [
  { value: 'all', labelFa: 'همه بخش‌ها', labelEn: 'All Entities' },
  { value: 'workspace', labelFa: 'فضای کاری و تنظیمات', labelEn: 'Workspace & Settings' },
  { value: 'user', labelFa: 'کاربران و ورود', labelEn: 'Users & Auth' },
  { value: 'membership', labelFa: 'اعضا و دسترسی‌ها', labelEn: 'Members & Roles' },
  { value: 'invitation', labelFa: 'دعوت‌نامه‌ها', labelEn: 'Invitations' },
  { value: 'organization', labelFa: 'سازمان و اشتراک', labelEn: 'Organization & Trial' },
  { value: 'subscription_payment', labelFa: 'پرداخت اشتراک', labelEn: 'Subscription Payments' },
  { value: 'party', labelFa: 'مشتریان (CRM)', labelEn: 'Parties (CRM)' },
  { value: 'order', labelFa: 'سفارش‌ها', labelEn: 'Orders' },
  { value: 'invoice', labelFa: 'فاکتورها', labelEn: 'Invoices' },
  { value: 'employee', labelFa: 'پرسنل (HR)', labelEn: 'Employees (HR)' },
  { value: 'api_key', labelFa: 'کلیدهای API', labelEn: 'API Keys' },
];

export function AuditLogPanel({
  mode,
  authToken,
  locale,
  calendar,
  title,
  subtitle,
  workspaceOptions,
}: AuditLogPanelProps) {
  const isFa = locale === 'fa';
  const [items, setItems] = useState<AuditLogRecord[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(mode === 'platform' ? 25 : 20);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [actorType, setActorType] = useState<'all' | 'USER' | 'MCP_AGENT'>('all');
  const [entityType, setEntityType] = useState<string>('all');
  const [workspaceFilter, setWorkspaceFilter] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadLogs = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError(null);
    try {
      const params = {
        page,
        pageSize,
        q: debouncedSearch || undefined,
        actorType,
        entityType: entityType === 'all' ? undefined : entityType,
        workspaceId:
          mode === 'platform' && workspaceFilter ? workspaceFilter : undefined,
      };
      const res =
        mode === 'platform'
          ? await apiFetchPlatformAuditLogs(authToken, params)
          : await apiFetchWorkspaceAuditLogs(authToken, params);
      setItems(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
      if (res.page !== page) {
        setPage(res.page);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? translateError(locale, err.message)
          : isFa
            ? 'بارگذاری گزارش رویدادها ناموفق بود.'
            : 'Failed to load audit logs.',
      );
    } finally {
      setLoading(false);
    }
  }, [
    authToken,
    mode,
    page,
    pageSize,
    debouncedSearch,
    actorType,
    entityType,
    workspaceFilter,
    locale,
    isFa,
  ]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const rangeStart = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd = Math.min(total, page * pageSize);

  const pageNumbers: number[] = [];
  const startP = Math.max(1, page - 2);
  const endP = Math.min(totalPages, page + 2);
  for (let p = startP; p <= endP; p += 1) {
    pageNumbers.push(p);
  }

  return (
    <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
      {/* Header */}
      <div className="px-6 py-4 border-b border-[#f5f5f7] flex flex-col sm:flex-row sm:items-center justify-between gap-3 dark:border-[#2c2c2e]">
        <div>
          <h3 className="font-display text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
            {title ||
              (mode === 'platform'
                ? isFa
                  ? 'لاگ سراسری ممیزی پلتفرم'
                  : 'Global Platform Audit Trail'
                : t(locale, 'auditTrailTitle'))}
          </h3>
          {subtitle && (
            <p className="text-[12px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">{subtitle}</p>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span className="text-[12px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
            {isFa
              ? `${total.toLocaleString('fa-IR')} رویداد`
              : `${total.toLocaleString('en-US')} events`}
          </span>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadLogs()}
            className="h-8 px-3 rounded-lg bg-[#f5f5f7] hover:bg-[#e8e8ed] border border-[#d2d2d7] text-[12px] font-medium text-[#1d1d1f] inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:border-[#38383a] dark:text-[#f5f5f7]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{isFa ? 'بروزرسانی' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="px-6 py-3 bg-[#fbfbfd] border-b border-[#f5f5f7] flex flex-wrap items-center gap-2.5 dark:bg-[#161618] dark:border-[#2c2c2e]">
        <div className="relative flex-1 min-w-[200px]">
          <Search
            className={`w-3.5 h-3.5 text-[#86868b] absolute top-1/2 -translate-y-1/2 dark:text-[#8e8e93] ${
              isFa ? 'right-3' : 'left-3'
            }`}
          />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={
              isFa
                ? 'جستجو در اکشن، نام کاربر، ایمیل یا شناسه...'
                : 'Search action, actor, email, or entity ID...'
            }
            className={`w-full h-9 rounded-lg bg-white border border-[#d2d2d7] text-[12.5px] text-[#1d1d1f] placeholder:text-[#86868b] focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7] dark:placeholder:text-[#8e8e93] ${
              isFa ? 'pr-9 pl-3' : 'pl-9 pr-3'
            }`}
          />
        </div>

        <select
          aria-label={isFa ? 'فیلتر نوع عامل' : 'Filter actor type'}
          value={actorType}
          onChange={(e) => {
            setActorType(e.target.value as 'all' | 'USER' | 'MCP_AGENT');
            setPage(1);
          }}
          className="h-9 px-3 rounded-lg bg-white border border-[#d2d2d7] text-[12.5px] text-[#1d1d1f] focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
        >
          <option value="all">{isFa ? 'همه عامل‌ها' : 'All Actors'}</option>
          <option value="USER">{isFa ? 'کاربران انسانی' : 'Human Users'}</option>
          <option value="MCP_AGENT">{isFa ? 'ایجنت MCP' : 'MCP Agent'}</option>
        </select>

        <select
          aria-label={isFa ? 'فیلتر بخش' : 'Filter entity'}
          value={entityType}
          onChange={(e) => {
            setEntityType(e.target.value);
            setPage(1);
          }}
          className="h-9 px-3 rounded-lg bg-white border border-[#d2d2d7] text-[12.5px] text-[#1d1d1f] focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
        >
          {ENTITY_FILTER_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {isFa ? opt.labelFa : opt.labelEn}
            </option>
          ))}
        </select>

        {mode === 'platform' &&
          workspaceOptions &&
          workspaceOptions.length > 0 && (
            <select
              aria-label={isFa ? 'فیلتر فضای کاری' : 'Filter workspace'}
              value={workspaceFilter}
              onChange={(e) => {
                setWorkspaceFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 px-3 rounded-lg bg-white border border-[#d2d2d7] text-[12.5px] text-[#1d1d1f] max-w-[200px] focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
            >
              <option value="">
                {isFa ? 'همه فضاهای کاری' : 'All Workspaces'}
              </option>
              {workspaceOptions.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.label}
                </option>
              ))}
            </select>
          )}

        <select
          aria-label={isFa ? 'تعداد در هر صفحه' : 'Rows per page'}
          value={pageSize}
          onChange={(e) => {
            setPageSize(Number(e.target.value) || 20);
            setPage(1);
          }}
          className="h-9 px-2.5 rounded-lg bg-white border border-[#d2d2d7] text-[12.5px] text-[#1d1d1f] tabular-nums focus:outline-none focus:border-[#0071e3] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
        >
          {[15, 25, 50, 100].map((sz) => (
            <option key={sz} value={sz}>
              {isFa ? `${sz.toLocaleString('fa-IR')} در صفحه` : `${sz} / page`}
            </option>
          ))}
        </select>
      </div>

      {/* Error State */}
      {error && (
        <div className="px-6 py-3 bg-rose-50 border-b border-rose-200 text-rose-800 text-[12.5px] dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* List Content */}
      {loading && items.length === 0 ? (
        <div className="p-10 flex items-center justify-center gap-2 text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>{isFa ? 'در حال بارگذاری رویدادها...' : 'Loading audit logs...'}</span>
        </div>
      ) : items.length === 0 ? (
        <div className="p-8 text-center text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
          {mode === 'platform'
            ? t(locale, 'noPlatformAudit')
            : t(locale, 'noAuditEntries')}
        </div>
      ) : (
        <div className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
          {items.map((log) => {
            const isExpanded = expandedId === log.id;
            const hasDetails = Boolean(
              log.ipAddress || log.afterJson || log.beforeJson,
            );
            return (
              <div key={log.id} className="px-6 py-3.5 hover:bg-[#fbfbfd] transition-colors dark:hover:bg-[#242426]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-[13px] flex flex-wrap items-center gap-2">
                      <span className="font-mono font-medium text-[#0066cc] dark:text-[#2997ff]">
                        {log.action}
                      </span>
                      {log.actorType === 'MCP_AGENT' ? (
                        <span className="inline-flex items-center gap-1 font-mono text-[11.5px] font-semibold text-amber-700 dark:text-amber-400">
                          <Bot className="h-3.5 w-3.5" />
                          <span>{t(locale, 'auditActorMcpAgent')}</span>
                        </span>
                      ) : (
                        <User className="h-3.5 w-3.5 text-[#86868b] dark:text-[#8e8e93]" />
                      )}
                      <span className="text-[#1d1d1f] font-medium dark:text-[#f5f5f7]">
                        {log.actorName}
                      </span>
                      <span className="text-[12px] font-mono text-[#6e6e73] dark:text-[#a1a1a6]">
                        ({log.actorEmail})
                      </span>
                    </div>
                    <div className="text-[12px] text-[#6e6e73] font-mono flex flex-wrap items-center gap-x-2 gap-y-0.5 dark:text-[#a1a1a6]">
                      <span>
                        {log.entityType} / {log.entityId}
                      </span>
                      {mode === 'platform' && log.workspaceId && (
                        <span>· ws:{log.workspaceId}</span>
                      )}
                      {log.ipAddress && <span>· IP: {log.ipAddress}</span>}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 self-start sm:self-center">
                    <div className="text-[12px] text-[#6e6e73] tabular-nums whitespace-nowrap dark:text-[#a1a1a6]">
                      {formatDate(log.createdAt, calendar, locale, true)}
                    </div>
                    {hasDetails && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedId(isExpanded ? null : log.id)
                        }
                        className="p-1 rounded-md text-[#6e6e73] hover:text-[#1d1d1f] hover:bg-[#f5f5f7] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7] dark:hover:bg-[#2c2c2e]"
                        aria-label={isFa ? 'جزئیات رویداد' : 'Event details'}
                      >
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {isExpanded && hasDetails && (
                  <div className="mt-3 p-3 rounded-xl bg-[#f5f5f7] border border-[#d2d2d7]/60 text-[11.5px] font-mono text-[#424245] space-y-2 overflow-x-auto dark:bg-[#2c2c2e] dark:border-[#38383a]/60 dark:text-[#d1d1d6]">
                    {log.beforeJson && (
                      <div>
                        <div className="text-[10.5px] uppercase tracking-wider text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                          Before
                        </div>
                        <pre className="whitespace-pre-wrap break-all">
                          {JSON.stringify(log.beforeJson, null, 2)}
                        </pre>
                      </div>
                    )}
                    {log.afterJson && (
                      <div>
                        <div className="text-[10.5px] uppercase tracking-wider text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                          After
                        </div>
                        <pre className="whitespace-pre-wrap break-all">
                          {JSON.stringify(log.afterJson, null, 2)}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Server-Side Pagination Footer */}
      {total > 0 && (
        <div className="px-6 py-3.5 bg-[#fbfbfd] border-t border-[#f5f5f7] flex flex-col sm:flex-row sm:items-center justify-between gap-3 dark:bg-[#161618] dark:border-[#2c2c2e]">
          <div className="text-[12px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
            {isFa
              ? `نمایش ${rangeStart.toLocaleString('fa-IR')} تا ${rangeEnd.toLocaleString('fa-IR')} از ${total.toLocaleString('fa-IR')} رویداد (صفحه ${page.toLocaleString('fa-IR')} از ${totalPages.toLocaleString('fa-IR')})`
              : `Showing ${rangeStart}–${rangeEnd} of ${total} events (Page ${page} of ${totalPages})`}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="h-8 px-2.5 rounded-lg bg-white border border-[#d2d2d7] hover:border-[#86868b] text-[12px] font-medium text-[#1d1d1f] inline-flex items-center gap-1 disabled:opacity-45 dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366] dark:text-[#f5f5f7]"
            >
              {isFa ? (
                <ChevronRight className="w-3.5 h-3.5" />
              ) : (
                <ChevronLeft className="w-3.5 h-3.5" />
              )}
              <span>{isFa ? 'قبلی' : 'Prev'}</span>
            </button>

            {startP > 1 && (
              <>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => setPage(1)}
                  className="h-8 min-w-[32px] px-2 rounded-lg bg-white border border-[#d2d2d7] hover:border-[#86868b] text-[12px] font-medium text-[#1d1d1f] tabular-nums dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366] dark:text-[#f5f5f7]"
                >
                  {isFa ? (1).toLocaleString('fa-IR') : '1'}
                </button>
                {startP > 2 && (
                  <span className="px-1 text-[12px] text-[#86868b] dark:text-[#8e8e93]">…</span>
                )}
              </>
            )}

            {pageNumbers.map((p) => (
              <button
                key={p}
                type="button"
                disabled={loading}
                onClick={() => setPage(p)}
                className={`h-8 min-w-[32px] px-2 rounded-lg text-[12px] font-medium tabular-nums transition-colors ${
                  p === page
                    ? 'bg-[#1d1d1f] text-white border border-[#1d1d1f] dark:bg-[#f5f5f7] dark:text-[#1d1d1f] dark:border-[#f5f5f7]'
                    : 'bg-white text-[#1d1d1f] border border-[#d2d2d7] hover:border-[#86868b] dark:bg-[#1c1c1e] dark:text-[#f5f5f7] dark:border-[#38383a] dark:hover:border-[#636366]'
                }`}
              >
                {isFa ? p.toLocaleString('fa-IR') : p}
              </button>
            ))}

            {endP < totalPages && (
              <>
                {endP < totalPages - 1 && (
                  <span className="px-1 text-[12px] text-[#86868b] dark:text-[#8e8e93]">…</span>
                )}
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => setPage(totalPages)}
                  className="h-8 min-w-[32px] px-2 rounded-lg bg-white border border-[#d2d2d7] hover:border-[#86868b] text-[12px] font-medium text-[#1d1d1f] tabular-nums dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366] dark:text-[#f5f5f7]"
                >
                  {isFa ? totalPages.toLocaleString('fa-IR') : totalPages}
                </button>
              </>
            )}

            <button
              type="button"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="h-8 px-2.5 rounded-lg bg-white border border-[#d2d2d7] hover:border-[#86868b] text-[12px] font-medium text-[#1d1d1f] inline-flex items-center gap-1 disabled:opacity-45 dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366] dark:text-[#f5f5f7]"
            >
              <span>{isFa ? 'بعدی' : 'Next'}</span>
              {isFa ? (
                <ChevronLeft className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
