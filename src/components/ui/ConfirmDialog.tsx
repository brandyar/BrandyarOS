import { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import type { Locale } from '../../types/os';

interface ConfirmDialogProps {
  open: boolean;
  locale: Locale;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  locale,
  title,
  description,
  confirmLabel,
  cancelLabel,
  tone = 'danger',
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const isFa = locale === 'fa';

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/35 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={() => {
        if (!busy) onCancel();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-[22px] w-full max-w-sm shadow-2xl border border-[#d2d2d7]/70 p-6 space-y-4 dark:bg-[#1c1c1e] dark:border-[#38383a]/70"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                tone === 'danger'
                  ? 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400'
                  : 'bg-[#0071e3]/10 text-[#0071e3] dark:text-[#2997ff]'
              }`}
            >
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0 pt-0.5">
              <h3
                id="confirm-dialog-title"
                className="text-[16px] font-semibold text-[#1d1d1f] leading-snug dark:text-[#f5f5f7]"
              >
                {title}
              </h3>
              {description && (
                <p className="text-[13px] text-[#6e6e73] mt-1 leading-relaxed dark:text-[#a1a1a6]">
                  {description}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label={isFa ? 'بستن' : 'Close'}
            className="w-7 h-7 rounded-full hover:bg-[#f5f5f7] text-[#86868b] hover:text-[#1d1d1f] flex items-center justify-center shrink-0 transition-colors dark:hover:bg-[#2c2c2e] dark:text-[#8e8e93] dark:hover:text-[#f5f5f7]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="pt-1 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="px-4 py-2 text-[13px] font-medium text-[#424245] bg-[#f5f5f7] hover:bg-[#e8e8ed] disabled:opacity-50 rounded-full transition-colors dark:text-[#d1d1d6] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
          >
            {cancelLabel ?? (isFa ? 'انصراف' : 'Cancel')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onConfirm()}
            className={`px-4 py-2 text-[13px] font-medium text-white disabled:opacity-60 rounded-full transition-colors ${
              tone === 'danger'
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-[#0071e3] hover:bg-[#0077ed]'
            }`}
          >
            {busy
              ? isFa
                ? 'در حال انجام...'
                : 'Working...'
              : (confirmLabel ?? (isFa ? 'تأیید حذف' : 'Delete'))}
          </button>
        </div>
      </div>
    </div>
  );
}
