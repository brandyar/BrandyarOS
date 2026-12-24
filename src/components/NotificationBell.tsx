import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Check,
  CheckCheck,
  FileText,
  FolderKanban,
  Loader2,
  Receipt,
  Settings,
  ShoppingCart,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { formatDate, pickText } from '../lib/format';
import { t, type UiKey } from '../lib/i18n';
import { useWorkspace } from '../store/useWorkspaceStore';
import type {
  NavSection,
  NotificationCategory,
  NotificationPreferences,
  WorkspaceNotification,
} from '../types/os';

interface NotificationBellProps {
  onNavigate: (section: NavSection) => void;
}

const CATEGORY_ICONS: Record<
  NotificationCategory,
  React.ComponentType<{ className?: string }>
> = {
  crm: Users,
  sales: ShoppingCart,
  projects: FolderKanban,
  finance: Receipt,
  files: FileText,
  system: Settings,
};

const PREF_ROWS: Array<{
  field: keyof Omit<NotificationPreferences, 'emailDigestEnabled' | 'updatedAt'>;
  labelKey: UiKey;
}> = [
  { field: 'inAppCrm', labelKey: 'notifCat_crm' },
  { field: 'inAppSales', labelKey: 'notifCat_sales' },
  { field: 'inAppProjects', labelKey: 'notifCat_projects' },
  { field: 'inAppFinance', labelKey: 'notifCat_finance' },
  { field: 'inAppFiles', labelKey: 'notifCat_files' },
  { field: 'inAppSystem', labelKey: 'notifCat_system' },
];

export function NotificationBell({ onNavigate }: NotificationBellProps) {
  const {
    state,
    unreadNotificationCount,
    fetchNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    fetchNotificationPreferences,
    updateNotificationPreferences,
  } = useWorkspace();
  const { locale, calendar } = state.config;

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'inbox' | 'prefs'>('inbox');
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [items, setItems] = useState<WorkspaceNotification[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [prefsLoading, setPrefsLoading] = useState(false);
  const [prefsSaved, setPrefsSaved] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open || tab !== 'inbox') return;
    let active = true;
    setLoading(true);
    fetchNotifications({
      page: 1,
      pageSize: 12,
      unreadOnly: filter === 'unread',
    })
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setPage(res.page);
        setTotalPages(res.totalPages);
      })
      .catch(() => {
        if (active) setItems([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, tab, filter, fetchNotifications]);

  useEffect(() => {
    if (!open || tab !== 'prefs') return;
    let active = true;
    setPrefsLoading(true);
    setPrefsSaved(false);
    fetchNotificationPreferences()
      .then((p) => {
        if (active) setPrefs(p);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setPrefsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, tab, fetchNotificationPreferences]);

  const handleLoadMore = async () => {
    if (loadingMore || page >= totalPages) return;
    setLoadingMore(true);
    try {
      const next = await fetchNotifications({
        page: page + 1,
        pageSize: 12,
        unreadOnly: filter === 'unread',
      });
      setItems((prev) => [...prev, ...next.items]);
      setPage(next.page);
      setTotalPages(next.totalPages);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleItemClick = async (item: WorkspaceNotification) => {
    if (!item.isRead) {
      setItems((prev) =>
        filter === 'unread'
          ? prev.filter((n) => n.id !== item.id)
          : prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)),
      );
      await markNotificationRead(item.id);
    }
    if (item.linkSection) {
      onNavigate(item.linkSection);
      setOpen(false);
    }
  };

  const handleMarkAllRead = async () => {
    await markAllNotificationsRead();
    if (filter === 'unread') {
      setItems([]);
    } else {
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    }
  };

  const handleTogglePref = async (
    field: keyof Omit<NotificationPreferences, 'updatedAt'>,
    nextValue: boolean,
  ) => {
    if (!prefs) return;
    const optimistic = { ...prefs, [field]: nextValue };
    setPrefs(optimistic);
    setPrefsSaved(false);
    try {
      const updated = await updateNotificationPreferences({ [field]: nextValue });
      setPrefs(updated);
      setPrefsSaved(true);
      window.setTimeout(() => setPrefsSaved(false), 2000);
    } catch {
      setPrefs(prefs);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={t(locale, 'notifBellLabel')}
        title={t(locale, 'notifTitle')}
        className={`relative h-9 flex items-center justify-center gap-1.5 rounded-full border transition-colors shrink-0 ${
          unreadNotificationCount > 0 ? 'px-2.5' : 'w-9'
        } ${
          open
            ? 'bg-[#1d1d1f] text-white border-[#1d1d1f] dark:bg-[#f5f5f7] dark:text-[#1d1d1f] dark:border-[#f5f5f7]'
            : 'bg-[#f5f5f7] text-[#424245] border-[#d2d2d7]/80 hover:border-[#86868b] hover:text-[#1d1d1f] dark:bg-[#2c2c2e] dark:text-[#d1d1d6] dark:border-[#38383a]/80 dark:hover:border-[#636366] dark:hover:text-[#f5f5f7]'
        }`}
      >
        <Bell className="h-4 w-4" />
        {unreadNotificationCount > 0 && (
          <span
            className={`text-[11px] font-semibold tabular-nums leading-none ${
              open ? 'text-white' : 'text-[#0071e3] dark:text-[#2997ff]'
            }`}
          >
            {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute end-0 mt-2 w-[360px] max-w-[calc(100vw-2rem)] bg-white border border-[#d2d2d7] rounded-[18px] shadow-[0_20px_50px_rgba(0,0,0,0.16)] z-50 overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]">
          {/* Header */}
          <div className="px-4 py-3 border-b border-[#e5e5ea] flex items-center justify-between gap-2 bg-[#fbfbfd] dark:border-[#2c2c2e] dark:bg-[#161618]">
            <h3 className="text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {t(locale, 'notifTitle')}
            </h3>
            <div className="flex items-center gap-1 p-0.5 bg-[#f5f5f7] rounded-full dark:bg-[#2c2c2e]">
              <button
                type="button"
                onClick={() => setTab('inbox')}
                className={`px-2.5 py-1 text-[11.5px] font-medium rounded-full transition-colors ${
                  tab === 'inbox'
                    ? 'bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                    : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                }`}
              >
                {t(locale, 'notifTabInbox')}
              </button>
              <button
                type="button"
                onClick={() => setTab('prefs')}
                className={`px-2.5 py-1 text-[11.5px] font-medium rounded-full transition-colors flex items-center gap-1 ${
                  tab === 'prefs'
                    ? 'bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                    : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                }`}
              >
                <SlidersHorizontal className="h-3 w-3" />
                <span>{t(locale, 'notifTabPrefs')}</span>
              </button>
            </div>
          </div>

          {tab === 'inbox' ? (
            <>
              {/* Filter + Mark all read */}
              <div className="px-4 py-2 border-b border-[#f5f5f7] flex items-center justify-between gap-2 dark:border-[#2c2c2e]">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setFilter('all')}
                    className={`px-2.5 py-1 text-[12px] rounded-full transition-colors ${
                      filter === 'all'
                        ? 'bg-[#1d1d1f] text-white font-medium dark:bg-[#f5f5f7] dark:text-[#1d1d1f]'
                        : 'text-[#6e6e73] hover:bg-[#f5f5f7] dark:text-[#a1a1a6] dark:hover:bg-[#2c2c2e]'
                    }`}
                  >
                    {t(locale, 'notifFilterAll')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilter('unread')}
                    className={`px-2.5 py-1 text-[12px] rounded-full transition-colors ${
                      filter === 'unread'
                        ? 'bg-[#1d1d1f] text-white font-medium dark:bg-[#f5f5f7] dark:text-[#1d1d1f]'
                        : 'text-[#6e6e73] hover:bg-[#f5f5f7] dark:text-[#a1a1a6] dark:hover:bg-[#2c2c2e]'
                    }`}
                  >
                    {t(locale, 'notifFilterUnread')}
                  </button>
                </div>

                {unreadNotificationCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleMarkAllRead()}
                    className="flex items-center gap-1 text-[12px] font-medium text-[#0066cc] hover:underline dark:text-[#2997ff]"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    <span>{t(locale, 'notifMarkAllRead')}</span>
                  </button>
                )}
              </div>

              {/* List */}
              <div className="max-h-[380px] overflow-y-auto divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                {loading ? (
                  <div className="py-10 flex items-center justify-center text-[#6e6e73] dark:text-[#a1a1a6]">
                    <Loader2 className="h-4 w-4 animate-spin text-[#0071e3] dark:text-[#2997ff]" />
                  </div>
                ) : items.length === 0 ? (
                  <div className="py-10 px-6 text-center text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    {filter === 'unread'
                      ? t(locale, 'notifEmptyUnread')
                      : t(locale, 'notifEmptyAll')}
                  </div>
                ) : (
                  <>
                    {items.map((item) => {
                      const Icon = CATEGORY_ICONS[item.category] ?? Bell;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => void handleItemClick(item)}
                          className={`w-full px-4 py-3 text-start flex items-start gap-3 transition-colors hover:bg-[#f5f5f7]/70 dark:hover:bg-[#2c2c2e]/70 ${
                            item.isRead ? 'bg-white dark:bg-[#1c1c1e]' : 'bg-[#0071e3]/[0.03]'
                          }`}
                        >
                          <div
                            className={`mt-0.5 h-8 w-8 rounded-full flex items-center justify-center shrink-0 ${
                              item.isRead
                                ? 'bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]'
                                : 'bg-[#0071e3]/10 text-[#0071e3] dark:text-[#2997ff]'
                            }`}
                          >
                            <Icon className="h-4 w-4" />
                          </div>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`text-[13px] truncate ${
                                  item.isRead
                                    ? 'font-medium text-[#424245] dark:text-[#d1d1d6]'
                                    : 'font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]'
                                }`}
                              >
                                {pickText(item.title, locale)}
                              </span>
                              {!item.isRead && (
                                <span className="h-2 w-2 rounded-full bg-[#0071e3] shrink-0" />
                              )}
                            </div>
                            <p className="text-[12px] text-[#6e6e73] leading-snug line-clamp-2 dark:text-[#a1a1a6]">
                              {pickText(item.body, locale)}
                            </p>
                            <div className="text-[11px] text-[#86868b] tabular-nums pt-0.5 dark:text-[#8e8e93]">
                              {formatDate(item.createdAt, calendar, locale)}
                            </div>
                          </div>
                        </button>
                      );
                    })}

                    {page < totalPages && (
                      <div className="p-2.5 text-center">
                        <button
                          type="button"
                          disabled={loadingMore}
                          onClick={() => void handleLoadMore()}
                          className="px-4 py-1.5 text-[12px] font-medium text-[#0066cc] hover:bg-[#f5f5f7] rounded-full transition-colors disabled:opacity-50 dark:text-[#2997ff] dark:hover:bg-[#2c2c2e]"
                        >
                          {loadingMore
                            ? t(locale, 'pagLoading')
                            : t(locale, 'notifLoadMore')}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </>
          ) : (
            <div className="p-4 space-y-3">
              <p className="text-[12px] text-[#6e6e73] leading-relaxed dark:text-[#a1a1a6]">
                {t(locale, 'notifPrefsDesc')}
              </p>

              {prefsLoading || !prefs ? (
                <div className="py-8 flex items-center justify-center">
                  <Loader2 className="h-4 w-4 animate-spin text-[#0071e3] dark:text-[#2997ff]" />
                </div>
              ) : (
                <div className="space-y-2">
                  {PREF_ROWS.map((row) => {
                    const checked = prefs[row.field];
                    return (
                      <label
                        key={row.field}
                        className="flex items-center justify-between gap-3 px-3 py-2 rounded-[12px] hover:bg-[#f5f5f7]/70 cursor-pointer dark:hover:bg-[#2c2c2e]/70"
                      >
                        <span className="text-[13px] text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {t(locale, row.labelKey)}
                        </span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            void handleTogglePref(row.field, e.target.checked)
                          }
                          className="h-4 w-4 accent-[#0071e3] rounded"
                        />
                      </label>
                    );
                  })}

                  <div className="pt-2 border-t border-[#e5e5ea] dark:border-[#2c2c2e]">
                    <label className="flex items-center justify-between gap-3 px-3 py-2 rounded-[12px] hover:bg-[#f5f5f7]/70 cursor-pointer dark:hover:bg-[#2c2c2e]/70">
                      <span className="text-[12.5px] text-[#424245] dark:text-[#d1d1d6]">
                        {t(locale, 'notifEmailDigestLabel')}
                      </span>
                      <input
                        type="checkbox"
                        checked={prefs.emailDigestEnabled}
                        onChange={(e) =>
                          void handleTogglePref(
                            'emailDigestEnabled',
                            e.target.checked,
                          )
                        }
                        className="h-4 w-4 accent-[#0071e3] rounded shrink-0"
                      />
                    </label>
                  </div>

                  {prefsSaved && (
                    <div className="flex items-center gap-1.5 text-[12px] text-emerald-700 px-3 pt-1 dark:text-emerald-400">
                      <Check className="h-3.5 w-3.5" />
                      <span>{t(locale, 'notifPrefsSaved')}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
