import { LayoutGrid, List, Rows3 } from 'lucide-react';
import type { ListViewMode } from '../../hooks/usePersistedViewMode';
import type { Locale } from '../../types/os';

interface ViewModeSwitcherProps {
  value: ListViewMode;
  onChange: (next: ListViewMode) => void;
  locale: Locale;
}

export function ViewModeSwitcher({
  value,
  onChange,
  locale,
}: ViewModeSwitcherProps) {
  const isFa = locale === 'fa';

  const options: {
    id: ListViewMode;
    label: string;
    icon: typeof List;
  }[] = [
    {
      id: 'table',
      label: isFa ? 'نمای جدولی' : 'Table view',
      icon: List,
    },
    {
      id: 'compact',
      label: isFa ? 'نمای فشرده (کامپکت)' : 'Compact view',
      icon: Rows3,
    },
    {
      id: 'cards',
      label: isFa ? 'نمای کارتی' : 'Card view',
      icon: LayoutGrid,
    },
  ];

  return (
    <div
      role="group"
      aria-label={isFa ? 'نحوه نمایش فهرست' : 'List display mode'}
      className="inline-flex items-center h-9 p-1 bg-[#e8e8ed]/85 rounded-full shrink-0 dark:bg-[#3a3a3c]/85"
    >
      {options.map((opt) => {
        const Icon = opt.icon;
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            title={opt.label}
            aria-label={opt.label}
            aria-pressed={active}
            onClick={() => onChange(opt.id)}
            className={`inline-flex items-center justify-center h-7 w-8 rounded-full transition-all ${
              active
                ? 'bg-white text-[#1d1d1f] shadow-[0_1px_3px_rgba(0,0,0,0.10)] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
          </button>
        );
      })}
    </div>
  );
}
