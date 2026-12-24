import { useEffect, useMemo, useState } from 'react';
import { Check, Globe, Plus, Search, Trash2 } from 'lucide-react';
import {
  ALL_UI_KEYS,
  BUILT_IN_LOCALE_CODES,
  t,
  tDefault,
  translateError,
  type UiCategory,
  type UiKey,
} from '../../lib/i18n';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type {
  CalendarSystem,
  PlatformLanguage,
  TextDirection,
} from '../../types/os';

const QUICK_LANGUAGE_PRESETS: Array<{
  code: string;
  nameNative: string;
  nameEn: string;
  direction: TextDirection;
  defaultCalendar: CalendarSystem;
}> = [
  {
    code: 'ar',
    nameNative: 'العربية',
    nameEn: 'Arabic',
    direction: 'rtl',
    defaultCalendar: 'gregorian',
  },
  {
    code: 'tr',
    nameNative: 'Türkçe',
    nameEn: 'Turkish',
    direction: 'ltr',
    defaultCalendar: 'gregorian',
  },
  {
    code: 'pt',
    nameNative: 'Português',
    nameEn: 'Portuguese',
    direction: 'ltr',
    defaultCalendar: 'gregorian',
  },
  {
    code: 'fr',
    nameNative: 'Français',
    nameEn: 'French',
    direction: 'ltr',
    defaultCalendar: 'gregorian',
  },
  {
    code: 'ku',
    nameNative: 'کوردی',
    nameEn: 'Kurdish',
    direction: 'rtl',
    defaultCalendar: 'jalali',
  },
];

const CATEGORIES: Array<'all' | UiCategory> = [
  'all',
  'navigation',
  'modules',
  'auth',
  'crm',
  'operations',
  'settings',
  'platform',
  'errors',
];

function categoryLabelKey(category: 'all' | UiCategory): UiKey {
  if (category === 'all') return 'langCatAll';
  return `langCat_${category}` as UiKey;
}

export function PlatformLanguagesTab() {
  const {
    state,
    fetchAdminLanguages,
    createPlatformLanguage,
    updatePlatformLanguage,
    deletePlatformLanguage,
    setLocale,
  } = useWorkspace();

  const { locale } = state.config;

  const [allLanguages, setAllLanguages] = useState<PlatformLanguage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [noticeKey, setNoticeKey] = useState<UiKey | null>(null);

  // Add new language form
  const [newCode, setNewCode] = useState('');
  const [newNative, setNewNative] = useState('');
  const [newEn, setNewEn] = useState('');
  const [newDirection, setNewDirection] = useState<TextDirection>('rtl');
  const [newCalendar, setNewCalendar] = useState<CalendarSystem>('gregorian');
  const [creating, setCreating] = useState(false);

  // Active language editor state
  const [selectedCode, setSelectedCode] = useState<string>('fa');
  const [draftTranslations, setDraftTranslations] = useState<Record<string, string>>(
    {},
  );
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | UiCategory>('all');
  const [filterMode, setFilterMode] = useState<'all' | 'translated' | 'untranslated'>(
    'all',
  );

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetchAdminLanguages()
      .then((langs) => {
        setAllLanguages(langs);
        if (langs.length > 0) {
          const initial = langs.find((l) => l.code === selectedCode) ?? langs[0];
          setSelectedCode(initial.code);
          setDraftTranslations({ ...initial.translations });
          setDirty(false);
        }
      })
      .catch((err) =>
        setError(
          err instanceof Error ? err.message : 'Unable to load platform languages.',
        ),
      )
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchAdminLanguages]);

  const selectedLang = useMemo(
    () => allLanguages.find((l) => l.code === selectedCode) ?? allLanguages[0] ?? null,
    [allLanguages, selectedCode],
  );

  const selectLanguage = (lang: PlatformLanguage) => {
    setSelectedCode(lang.code);
    setDraftTranslations({ ...lang.translations });
    setDirty(false);
    setNoticeKey(null);
    setError(null);
  };

  const applyQuickPreset = (preset: (typeof QUICK_LANGUAGE_PRESETS)[number]) => {
    setNewCode(preset.code);
    setNewNative(preset.nameNative);
    setNewEn(preset.nameEn);
    setNewDirection(preset.direction);
    setNewCalendar(preset.defaultCalendar);
  };

  const handleCreateLanguage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCode.trim() || !newNative.trim() || !newEn.trim()) return;
    setCreating(true);
    setError(null);
    setNoticeKey(null);
    try {
      const updated = await createPlatformLanguage({
        code: newCode.trim().toLowerCase(),
        nameNative: newNative.trim(),
        nameEn: newEn.trim(),
        direction: newDirection,
        defaultCalendar: newCalendar,
        enabled: true,
        translations: {},
      });
      setAllLanguages(updated);
      const created = updated.find((l) => l.code === newCode.trim().toLowerCase());
      if (created) {
        selectLanguage(created);
      }
      setNewCode('');
      setNewNative('');
      setNewEn('');
      setNoticeKey('noticeLanguageCreated');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to create language.',
      );
    } finally {
      setCreating(false);
    }
  };

  const handleMetadataPatch = async (
    code: string,
    patch: {
      direction?: TextDirection;
      defaultCalendar?: CalendarSystem;
      enabled?: boolean;
    },
  ) => {
    setSaving(true);
    setError(null);
    setNoticeKey(null);
    try {
      const updated = await updatePlatformLanguage(code, patch);
      setAllLanguages(updated);
      setNoticeKey('noticeLanguageUpdated');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update language settings.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTranslations = async () => {
    if (!selectedLang) return;
    setSaving(true);
    setError(null);
    setNoticeKey(null);
    try {
      const cleaned: Record<string, string> = {};
      for (const [k, v] of Object.entries(draftTranslations)) {
        const trimmed = v.trim();
        if (trimmed.length > 0) {
          cleaned[k] = trimmed;
        }
      }
      const updated = await updatePlatformLanguage(selectedLang.code, {
        translations: cleaned,
      });
      setAllLanguages(updated);
      const refreshed = updated.find((l) => l.code === selectedLang.code);
      if (refreshed) {
        setDraftTranslations({ ...refreshed.translations });
      }
      setDirty(false);
      setNoticeKey('noticeTranslationsSaved');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save translations.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLanguage = async (code: string) => {
    setSaving(true);
    setError(null);
    setNoticeKey(null);
    try {
      const updated = await deletePlatformLanguage(code);
      setAllLanguages(updated);
      if (updated.length > 0) {
        selectLanguage(updated[0]);
      }
      setNoticeKey('noticeLanguageDeleted');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to delete language.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleTranslationChange = (key: UiKey, value: string) => {
    setDraftTranslations((prev) => ({
      ...prev,
      [key]: value,
    }));
    setDirty(true);
  };

  const categoryCounts = useMemo(() => {
    const counts: Record<'all' | UiCategory, number> = {
      all: ALL_UI_KEYS.length,
      navigation: 0,
      modules: 0,
      auth: 0,
      crm: 0,
      operations: 0,
      settings: 0,
      platform: 0,
      errors: 0,
    };
    for (const item of ALL_UI_KEYS) {
      counts[item.category] += 1;
    }
    return counts;
  }, []);

  const filteredKeys = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return ALL_UI_KEYS.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) {
        return false;
      }
      const currentVal = (draftTranslations[item.key] ?? '').trim();
      if (filterMode === 'translated' && !currentVal) return false;
      if (filterMode === 'untranslated' && currentVal) return false;
      if (!q) return true;
      return (
        item.key.toLowerCase().includes(q) ||
        item.en.toLowerCase().includes(q) ||
        item.fa.toLowerCase().includes(q) ||
        currentVal.toLowerCase().includes(q)
      );
    });
  }, [searchTerm, categoryFilter, filterMode, draftTranslations]);

  const translatedCount = useMemo(() => {
    return ALL_UI_KEYS.filter(
      (item) => (draftTranslations[item.key] ?? '').trim().length > 0,
    ).length;
  }, [draftTranslations]);

  if (loading) {
    return (
      <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-8 text-[14px] text-[#6e6e73] dark:bg-[#1c1c1e] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
        {t(locale, 'langLoading')}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3.5 text-[13px] text-rose-700 bg-rose-50 border border-rose-200 rounded-[14px] dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30">
          {translateError(locale, error)}
        </div>
      )}
      {noticeKey && (
        <div className="p-3.5 text-[13px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-[14px] flex items-center gap-2 dark:text-emerald-300 dark:bg-emerald-500/15 dark:border-emerald-500/30">
          <Check className="h-4 w-4 shrink-0" />
          <span>{t(locale, noticeKey)}</span>
        </div>
      )}

      {/* Add New Language Card */}
      <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-6 space-y-4 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-[17px] font-semibold text-[#1d1d1f] flex items-center gap-2 dark:text-[#f5f5f7]">
              <Globe className="h-4.5 w-4.5 text-[#0071e3] dark:text-[#2997ff]" />
              <span>{t(locale, 'langAddTitle')}</span>
            </h3>
            <p className="text-[13px] text-[#6e6e73] mt-1 dark:text-[#a1a1a6]">
              {t(locale, 'langAddDesc')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_LANGUAGE_PRESETS.filter(
              (p) => !allLanguages.some((l) => l.code === p.code),
            ).map((preset) => (
              <button
                key={preset.code}
                type="button"
                onClick={() => applyQuickPreset(preset)}
                className="px-3 py-1 text-[12px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-[#0071e3] transition-colors whitespace-nowrap dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a]"
              >
                + {preset.nameNative} ({preset.direction.toUpperCase()})
              </button>
            ))}
          </div>
        </div>

        <form
          onSubmit={handleCreateLanguage}
          className="grid grid-cols-1 sm:grid-cols-12 gap-3"
        >
          <input
            required
            value={newCode}
            onChange={(e) => setNewCode(e.target.value)}
            placeholder={t(locale, 'langCodePh')}
            dir="ltr"
            className="sm:col-span-2 px-4 py-2.5 text-[13.5px] font-mono text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
          />
          <input
            required
            value={newNative}
            onChange={(e) => setNewNative(e.target.value)}
            placeholder={t(locale, 'langNativePh')}
            className="sm:col-span-3 px-4 py-2.5 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
          />
          <input
            required
            value={newEn}
            onChange={(e) => setNewEn(e.target.value)}
            placeholder={t(locale, 'langEnPh')}
            dir="ltr"
            className="sm:col-span-2 px-4 py-2.5 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
          />
          <select
            aria-label={t(locale, 'langDirRtl')}
            value={newDirection}
            onChange={(e) => setNewDirection(e.target.value as TextDirection)}
            className="sm:col-span-2 px-3.5 py-2.5 text-[13px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
          >
            <option value="rtl">{t(locale, 'langDirRtl')}</option>
            <option value="ltr">{t(locale, 'langDirLtr')}</option>
          </select>
          <select
            aria-label={t(locale, 'calendarLabel')}
            value={newCalendar}
            onChange={(e) => setNewCalendar(e.target.value as CalendarSystem)}
            className="sm:col-span-1 px-3 py-2.5 text-[12.5px] text-[#1d1d1f] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
          >
            <option value="gregorian">{t(locale, 'langCalGreg')}</option>
            <option value="jalali">{t(locale, 'langCalJalali')}</option>
          </select>
          <button
            type="submit"
            disabled={creating}
            className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-[13px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-60 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>{creating ? '...' : t(locale, 'langAddBtn')}</span>
          </button>
        </form>
      </div>

      {/* Language List + Translation Studio Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Registered Languages Sidebar */}
        <div className="lg:col-span-4 bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
          <div className="px-5 py-4 border-b border-[#f5f5f7] flex items-center justify-between dark:border-[#2c2c2e]">
            <h4 className="font-display text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {t(locale, 'langRegisteredTitle')}
            </h4>
            <span className="text-[12px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
              {allLanguages.length}
            </span>
          </div>
          <div className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
            {allLanguages.map((lang) => {
              const isSelected = lang.code === selectedLang?.code;
              const customCount = Object.keys(lang.translations || {}).length;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => selectLanguage(lang)}
                  className={`w-full text-start px-5 py-3.5 transition-colors flex items-center justify-between gap-3 ${
                    isSelected
                      ? 'bg-[#0071e3]/8 border-s-2 border-[#0071e3]'
                      : 'hover:bg-[#f5f5f7]/70 dark:hover:bg-[#2c2c2e]/70'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-[14px] text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                        {lang.nameNative}
                      </span>
                      <span className="text-[11.5px] font-mono text-[#6e6e73] dark:text-[#a1a1a6]">
                        {lang.code}
                      </span>
                    </div>
                    <div className="text-[12px] text-[#6e6e73] mt-0.5 flex items-center gap-2 dark:text-[#a1a1a6]">
                      <span>{lang.direction.toUpperCase()}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {lang.enabled
                          ? t(locale, 'enabled')
                          : t(locale, 'disabled')}
                      </span>
                      {lang.isSystem && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{t(locale, 'langSystemTag')}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="text-end shrink-0">
                    <div className="text-[12px] font-medium text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                      {lang.isSystem
                        ? customCount > 0
                          ? `+${customCount}`
                          : `${ALL_UI_KEYS.length}/${ALL_UI_KEYS.length}`
                        : `${customCount}/${ALL_UI_KEYS.length}`}
                    </div>
                    <div className="text-[11px] text-[#86868b] dark:text-[#8e8e93]">
                      {lang.isSystem
                        ? t(locale, 'langOverridesLabel')
                        : t(locale, 'langTranslatedLabel')}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Translation Studio Panel */}
        {selectedLang && (
          <div className="lg:col-span-8 bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
            {/* Selected Language Toolbar */}
            <div className="p-5 sm:p-6 border-b border-[#f5f5f7] space-y-4 dark:border-[#2c2c2e]">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="font-display text-[19px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {selectedLang.nameNative}
                    </h4>
                    <span className="text-[12px] font-mono text-[#6e6e73] dark:text-[#a1a1a6]">
                      ({selectedLang.code} · {selectedLang.nameEn})
                    </span>
                  </div>
                  <p className="text-[12.5px] text-[#6e6e73] mt-0.5 tabular-nums dark:text-[#a1a1a6]">
                    {selectedLang.isSystem
                      ? `${t(locale, 'langSystemHelp')} (${translatedCount} ${t(locale, 'langOverridesLabel')})`
                      : `${translatedCount}/${ALL_UI_KEYS.length} · ${t(locale, 'langCustomHelp')}`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {selectedLang.enabled && locale !== selectedLang.code && (
                    <button
                      type="button"
                      onClick={() => setLocale(selectedLang.code)}
                      className="px-3.5 py-1.5 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7] rounded-full hover:border-[#0071e3] whitespace-nowrap dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a]"
                    >
                      {t(locale, 'langPreviewBtn')}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={saving || !dirty}
                    onClick={() => void handleSaveTranslations()}
                    className="px-4 py-1.5 text-[12.5px] font-medium text-white bg-[#0071e3] rounded-full hover:bg-[#0077ed] disabled:opacity-50 whitespace-nowrap"
                  >
                    {saving ? '...' : t(locale, 'langSaveBtn')}
                  </button>
                </div>
              </div>

              {/* Direction, Enable, Delete controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex p-0.5 bg-[#f5f5f7] rounded-full dark:bg-[#2c2c2e]">
                    {(['rtl', 'ltr'] as const).map((dir) => (
                      <button
                        key={dir}
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          void handleMetadataPatch(selectedLang.code, {
                            direction: dir,
                          })
                        }
                        className={`px-3 py-1 text-[12px] font-medium rounded-full transition-all whitespace-nowrap ${
                          selectedLang.direction === dir
                            ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                            : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                        }`}
                      >
                        {dir === 'rtl'
                          ? t(locale, 'langDirRtl')
                          : t(locale, 'langDirLtr')}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      void handleMetadataPatch(selectedLang.code, {
                        enabled: !selectedLang.enabled,
                      })
                    }
                    className={`px-3 py-1 text-[12px] font-medium rounded-full border transition-colors whitespace-nowrap ${
                      selectedLang.enabled
                        ? 'text-emerald-700 border-emerald-200 bg-emerald-50/60 dark:text-emerald-400 dark:border-emerald-500/30 dark:bg-emerald-500/15'
                        : 'text-[#6e6e73] border-[#d2d2d7] bg-[#f5f5f7] dark:text-[#a1a1a6] dark:border-[#38383a] dark:bg-[#2c2c2e]'
                    }`}
                  >
                    {selectedLang.enabled
                      ? t(locale, 'langEnabledForUsers')
                      : t(locale, 'langDisabledDraft')}
                  </button>
                </div>

                {!selectedLang.isSystem && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleDeleteLanguage(selectedLang.code)}
                    className="inline-flex items-center gap-1 text-[12px] font-medium text-rose-700 hover:underline whitespace-nowrap dark:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{t(locale, 'langDeleteBtn')}</span>
                  </button>
                )}
              </div>

              {/* Section / Category Filter Strip */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {CATEGORIES.map((cat) => {
                  const active = categoryFilter === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={`px-3 py-1.5 text-[12px] font-medium rounded-full transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                        active
                          ? 'bg-[#1d1d1f] text-white dark:bg-[#f5f5f7] dark:text-[#1d1d1f]'
                          : 'bg-[#f5f5f7] text-[#6e6e73] hover:text-[#1d1d1f] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                      }`}
                    >
                      <span>{t(locale, categoryLabelKey(cat))}</span>
                      <span
                        className={`text-[11px] tabular-nums ${
                          active ? 'text-white/75' : 'text-[#86868b] dark:text-[#8e8e93]'
                        }`}
                      >
                        {categoryCounts[cat]}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Search & Status Filter */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="relative flex-1">
                  <Search className="h-3.5 w-3.5 text-[#86868b] absolute top-1/2 -translate-y-1/2 start-3.5 dark:text-[#8e8e93]" />
                  <input
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder={t(locale, 'langSearchPh')}
                    className="w-full ps-9 pe-3.5 py-2 text-[13px] bg-[#f5f5f7] border border-transparent focus:border-[#0071e3] focus:bg-white rounded-full focus:outline-none dark:bg-[#2c2c2e] dark:focus:bg-[#1c1c1e]"
                  />
                </div>
                <div className="inline-flex p-0.5 bg-[#f5f5f7] rounded-full self-start dark:bg-[#2c2c2e]">
                  {(
                    [
                      ['all', t(locale, 'langFilterAll')],
                      ['untranslated', t(locale, 'langFilterMissing')],
                      ['translated', t(locale, 'langFilterTranslated')],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setFilterMode(mode)}
                      className={`px-3 py-1 text-[12px] font-medium rounded-full transition-all whitespace-nowrap ${
                        filterMode === mode
                          ? 'bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                          : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Translation Rows */}
            <div className="max-h-[540px] overflow-y-auto divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
              {filteredKeys.length === 0 ? (
                <div className="p-8 text-center text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  {t(locale, 'langNoKeysMatch')}
                </div>
              ) : (
                filteredKeys.map((item) => {
                  const value = draftTranslations[item.key] ?? '';
                  const placeholderText = (
                    BUILT_IN_LOCALE_CODES as readonly string[]
                  ).includes(selectedLang.code)
                    ? tDefault(selectedLang.code, item.key)
                    : item.en;
                  return (
                    <div
                      key={item.key}
                      className="px-5 py-3.5 grid grid-cols-1 md:grid-cols-12 gap-3 items-center hover:bg-[#f5f5f7]/40 dark:hover:bg-[#2c2c2e]/40"
                    >
                      <div className="md:col-span-5 min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 min-w-0 text-[11px]">
                          <span className="font-mono text-[#0066cc] truncate dark:text-[#2997ff]">
                            {item.key}
                          </span>
                          <span className="text-[#d2d2d7]" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-[#6e6e73] shrink-0 dark:text-[#a1a1a6]">
                            {t(locale, categoryLabelKey(item.category))}
                          </span>
                        </div>
                        <div className="text-[12.5px] text-[#1d1d1f] leading-snug dark:text-[#f5f5f7]">
                          {item.en}
                        </div>
                        <div
                          className="text-[12px] text-[#6e6e73] leading-snug dark:text-[#a1a1a6]"
                          dir="rtl"
                        >
                          {item.fa}
                        </div>
                      </div>
                      <div className="md:col-span-7">
                        <input
                          type="text"
                          value={value}
                          dir={selectedLang.direction}
                          onChange={(e) =>
                            handleTranslationChange(item.key, e.target.value)
                          }
                          placeholder={placeholderText}
                          className="w-full px-4 py-2 text-[13.5px] text-[#1d1d1f] bg-[#f5f5f7]/60 border border-[#d2d2d7] rounded-full focus:bg-white focus:outline-none focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]/60 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
