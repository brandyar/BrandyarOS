import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ResponsiveSheetProps {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  headerActions?: React.ReactNode;
  footer?: React.ReactNode;
  /** Desktop presentation style: 'drawer' (side panel) or 'modal' (centered dialog). Mobile always renders as a Bottom Sheet. */
  desktopVariant?: 'drawer' | 'modal';
  /** Desktop max-width class (e.g. 'md:max-w-[540px]' or 'md:max-w-2xl'). */
  maxWidthClass?: string;
  children: React.ReactNode;
  closeLabel?: string;
}

/**
 * Canonical Brandyar responsive sheet container.
 * Presents as a slide-up Bottom Sheet with drag handle on mobile (< md),
 * and as a crisp side drawer or centered modal on tablet/desktop (>= md).
 */
export function ResponsiveSheet({
  open,
  onClose,
  title,
  subtitle,
  headerActions,
  footer,
  desktopVariant = 'drawer',
  maxWidthClass = 'md:max-w-[560px]',
  children,
  closeLabel = 'Close',
}: ResponsiveSheetProps) {
  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  if (!open) return null;

  const isModal = desktopVariant === 'modal';

  return (
    <div
      className={`fixed inset-0 z-50 flex items-end ${
        isModal ? 'md:items-center md:justify-center md:p-4' : 'md:items-stretch md:justify-end'
      }`}
    >
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        className={`relative z-10 w-full ${maxWidthClass} bg-white dark:bg-[#1c1c1e] border-t md:border border-[#d2d2d7]/80 dark:border-[#38383a]/80 rounded-t-[24px] ${
          isModal
            ? 'md:rounded-[22px] max-h-[92dvh] md:max-h-[88vh]'
            : 'md:rounded-none md:border-t-0 md:border-s max-h-[92dvh] md:max-h-screen md:h-full'
        } shadow-[0_-16px_48px_rgba(0,0,0,0.16)] md:shadow-[0_24px_64px_rgba(0,0,0,0.22)] flex flex-col overflow-hidden`}
      >
        {/* Mobile Bottom Sheet drag handle affordance */}
        <div className="md:hidden pt-2.5 pb-1 flex justify-center shrink-0">
          <span
            aria-hidden="true"
            className="w-10 h-1 rounded-full bg-[#d2d2d7] dark:bg-[#48484a]"
          />
        </div>

        {(title || headerActions) && (
          <div className="px-4 sm:px-6 py-3.5 border-b border-[#e8e8ed] dark:border-[#2c2c2e] flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              {title && (
                <div className="text-[15.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                  {title}
                </div>
              )}
              {subtitle && (
                <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6] truncate mt-0.5">
                  {subtitle}
                </div>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {headerActions}
              <button
                type="button"
                onClick={onClose}
                aria-label={closeLabel}
                className="h-9 w-9 rounded-full flex items-center justify-center text-[#6e6e73] dark:text-[#a1a1a6] hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] transition-colors shrink-0"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4">
          {children}
        </div>

        {footer && (
          <div className="px-4 sm:px-6 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] md:pb-3.5 border-t border-[#e8e8ed] dark:border-[#2c2c2e] bg-white/95 dark:bg-[#1c1c1e]/95 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
