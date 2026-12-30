import React from 'react';

interface ResponsiveDataViewProps<T> {
  items: T[];
  keyExtractor: (item: T, index: number) => string;
  /** Desktop tabular representation (rendered at md and above). */
  renderDesktopTable: () => React.ReactNode;
  /** Mobile stacked card representation (rendered below md). */
  renderMobileCard: (item: T, index: number) => React.ReactNode;
  loading?: boolean;
  skeletonCount?: number;
  emptyState?: React.ReactNode;
  /** Optional class for the mobile stacked card list container. */
  mobileListClassName?: string;
}

/**
 * Canonical Brandyar Table-to-Card responsive data view.
 * Renders stacked single-column touch-friendly cards on mobile (< md)
 * and crisp full-width data tables on tablet/desktop (>= md).
 */
export function ResponsiveDataView<T>({
  items,
  keyExtractor,
  renderDesktopTable,
  renderMobileCard,
  loading = false,
  skeletonCount = 4,
  emptyState,
  mobileListClassName = 'space-y-2.5',
}: ResponsiveDataViewProps<T>) {
  if (loading && items.length === 0) {
    return (
      <>
        <div className={`md:hidden ${mobileListClassName}`}>
          {Array.from({ length: skeletonCount }).map((_, idx) => (
            <div
              key={idx}
              className="bg-white dark:bg-[#1c1c1e] border border-[#d2d2d7]/70 dark:border-[#38383a]/80 rounded-[16px] p-4 space-y-2.5 animate-pulse"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="h-4 w-36 rounded-full bg-[#e8e8ed] dark:bg-[#2c2c2e]" />
                <div className="h-4 w-16 rounded-full bg-[#e8e8ed] dark:bg-[#2c2c2e]" />
              </div>
              <div className="h-3 w-48 rounded-full bg-[#f5f5f7] dark:bg-[#2c2c2e]/70" />
            </div>
          ))}
        </div>
        <div className="hidden md:block bg-white dark:bg-[#1c1c1e] border border-[#d2d2d7]/70 dark:border-[#38383a]/80 rounded-[18px] p-5 space-y-3 animate-pulse">
          {Array.from({ length: skeletonCount }).map((_, idx) => (
            <div
              key={idx}
              className="h-9 w-full rounded-[10px] bg-[#f5f5f7] dark:bg-[#2c2c2e]/70"
            />
          ))}
        </div>
      </>
    );
  }

  if (items.length === 0 && emptyState) {
    return <>{emptyState}</>;
  }

  return (
    <>
      <div className={`md:hidden ${mobileListClassName}`}>
        {items.map((item, idx) => (
          <React.Fragment key={keyExtractor(item, idx)}>
            {renderMobileCard(item, idx)}
          </React.Fragment>
        ))}
      </div>
      <div className="hidden md:block">{renderDesktopTable()}</div>
    </>
  );
}
