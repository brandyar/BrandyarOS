import { CheckCircle2, X } from 'lucide-react';
import { pickText } from '../lib/format';
import { t } from '../lib/i18n';
import { useWorkspace } from '../store/useWorkspaceStore';

export function CascadeBanner() {
  const { state, lastCascade, clearCascade } = useWorkspace();
  const { locale } = state.config;

  if (!lastCascade) return null;

  return (
    <div className="mb-8 bg-[#1d1d1f] text-white border border-[#2a2a2c] rounded-[20px] p-5 shadow-[0_12px_32px_rgba(0,0,0,0.14)] dark:bg-[#2c2c2e] dark:border-[#48484a] dark:text-[#f5f5f7]">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <CheckCircle2 className="h-5 w-5 text-[#2997ff] shrink-0 mt-0.5" />
          <div className="space-y-2 min-w-0">
            <div className="text-[15px] font-semibold text-white tracking-tight dark:text-[#f5f5f7]">
              {pickText(lastCascade.title, locale)}
            </div>
            <ul className="space-y-1 text-[13px] text-[#e5e5ea] dark:text-[#d1d1d6]">
              {lastCascade.reactions.map((r, i) => (
                <li key={i} className="leading-relaxed">
                  {pickText(r, locale)}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <button
          type="button"
          onClick={clearCascade}
          aria-label={t(locale, 'close')}
          className="h-8 w-8 flex items-center justify-center rounded-full bg-[#2a2a2c] text-[#e5e5ea] hover:bg-[#424245] hover:text-white transition-colors shrink-0 dark:bg-[#3a3a3c] dark:text-[#e5e5ea] dark:hover:bg-[#48484a]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
