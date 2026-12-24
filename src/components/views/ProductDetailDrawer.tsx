import {
  AlertTriangle,
  ArrowDownUp,
  Layers,
  Package,
  Pencil,
  Trash2,
  Warehouse as WarehouseIcon,
  X,
} from 'lucide-react';
import { formatDate, formatMoney, formatNumber, pickText } from '../../lib/format';
import { t } from '../../lib/i18n';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type { CatalogItem } from '../../types/os';

interface ProductDetailDrawerProps {
  item: CatalogItem | null;
  canWrite: boolean;
  onClose: () => void;
  onEdit: (item: CatalogItem) => void;
  onAdjustStock: (item: CatalogItem) => void;
  onDelete: (item: CatalogItem) => void;
}

export function ProductDetailDrawer({
  item,
  canWrite,
  onClose,
  onEdit,
  onAdjustStock,
  onDelete,
}: ProductDetailDrawerProps) {
  const { state } = useWorkspace();
  const { locale, calendar, currency } = state.config;
  const isFa = locale === 'fa';

  if (!item) return null;

  const category = item.categoryId
    ? state.categories.find((c) => c.id === item.categoryId)
    : undefined;

  const available = Math.max(0, item.stockOnHand - item.stockReserved);
  const isOutOfStock = item.trackInventory && item.stockOnHand <= 0;
  const isLowStock =
    item.trackInventory && !isOutOfStock && item.stockOnHand <= item.reorderPoint;

  const costUsd = item.costPriceUsd ?? 0;
  const profitUsd = item.unitPriceUsd - costUsd;
  const marginPct =
    item.unitPriceUsd > 0 && costUsd > 0
      ? Math.round((profitUsd / item.unitPriceUsd) * 100)
      : null;
  const valuationUsd = item.trackInventory
    ? Number((item.stockOnHand * (costUsd > 0 ? costUsd : item.unitPriceUsd)).toFixed(2))
    : 0;

  const movements = state.stockMovements
    .filter((m) => m.catalogItemId === item.id)
    .slice(0, 12);

  const warehouseRows = (item.warehouseStocks ?? []).map((ws) => {
    const wh = state.warehouses.find((w) => w.id === ws.warehouseId);
    return {
      ...ws,
      warehouseName: wh ? pickText(wh.name, locale) : ws.warehouseId,
      warehouseCode: wh?.code,
    };
  });

  const itemTypeLabel = (() => {
    if (item.itemType === 'PHYSICAL_PRODUCT') return isFa ? 'کالای فیزیکی' : 'Physical Product';
    if (item.itemType === 'SERVICE') return isFa ? 'خدمت' : 'Service';
    return item.itemType;
  })();

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white h-full overflow-y-auto border-s border-[#d2d2d7] p-6 sm:p-7 space-y-6 dark:bg-[#1c1c1e] dark:border-[#38383a]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#f5f5f7] pb-4 dark:border-[#2c2c2e]">
          <div className="flex items-start gap-3 min-w-0">
            {item.imageUrl ? (
              <img
                src={item.imageUrl}
                alt={pickText(item.name, locale)}
                className="w-12 h-12 rounded-[12px] object-cover border border-[#d2d2d7]/60 shrink-0 dark:border-[#38383a]/60"
              />
            ) : (
              <div className="w-12 h-12 rounded-[12px] bg-[#f5f5f7] flex items-center justify-center text-[#6e6e73] shrink-0 dark:bg-[#2c2c2e] dark:text-[#a1a1a6]">
                <Package className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0 space-y-1">
              <h2 className="text-[17px] font-semibold text-[#1d1d1f] leading-snug dark:text-[#f5f5f7]">
                {pickText(item.name, locale)}
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                <span className="font-mono text-[#1d1d1f] dark:text-[#f5f5f7]">{item.sku}</span>
                {item.barcode && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{item.barcode}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>{itemTypeLabel}</span>
                {category && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{pickText(category.name, locale)}</span>
                  </>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] flex items-center justify-center text-[#1d1d1f] shrink-0 dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c] dark:text-[#f5f5f7]"
            aria-label={t(locale, 'close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Actions */}
        {canWrite && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onEdit(item)}
              className="px-3.5 py-2 text-[12.5px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>{isFa ? 'ویرایش کالا' : 'Edit Item'}</span>
            </button>
            {item.trackInventory && (
              <button
                type="button"
                onClick={() => onAdjustStock(item)}
                className="px-3.5 py-2 text-[12.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
              >
                <ArrowDownUp className="w-3.5 h-3.5 text-[#0071e3] dark:text-[#2997ff]" />
                <span>{isFa ? 'تعدیل موجودی' : 'Adjust Stock'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onDelete(item)}
              className="px-3.5 py-2 text-[12.5px] font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-full inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 dark:text-rose-400 dark:bg-rose-500/15 dark:hover:bg-rose-500/25"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t(locale, 'delete')}</span>
            </button>
          </div>
        )}

        {/* Alert banner if low/out of stock */}
        {(isOutOfStock || isLowStock) && (
          <div
            className={`rounded-[14px] px-4 py-3 text-[12.5px] flex items-center gap-2 ${
              isOutOfStock
                ? 'bg-rose-50 text-rose-800 border border-rose-200/70 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30'
                : 'bg-amber-50 text-amber-800 border border-amber-200/70 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
            }`}
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              {isOutOfStock
                ? isFa
                  ? 'موجودی این کالا به اتمام رسیده است.'
                  : 'This item is currently out of stock.'
                : isFa
                  ? `موجودی این کالا (${formatNumber(item.stockOnHand, locale)}) به نقطه سفارش (${formatNumber(item.reorderPoint, locale)}) رسیده است.`
                  : `Stock on hand (${formatNumber(item.stockOnHand, locale)}) is at or below reorder point (${formatNumber(item.reorderPoint, locale)}).`}
            </span>
          </div>
        )}

        {/* Pricing & Valuation */}
        <div className="rounded-[16px] bg-[#f5f5f7] p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 dark:bg-[#2c2c2e]">
          <div>
            <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
              {isFa ? 'قیمت فروش' : 'Selling Price'}
            </div>
            <div className="text-[14.5px] font-semibold text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
              {formatMoney(item.unitPriceUsd, currency, locale)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
              {isFa ? 'قیمت تمام‌شده' : 'Cost Price'}
            </div>
            <div className="text-[14.5px] font-semibold text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
              {costUsd > 0 ? formatMoney(costUsd, currency, locale) : '—'}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
              {isFa ? 'حاشیه سود' : 'Margin'}
            </div>
            <div
              className={`text-[14.5px] font-semibold tabular-nums ${
                marginPct !== null && marginPct > 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-[#1d1d1f] dark:text-[#f5f5f7]'
              }`}
            >
              {marginPct !== null ? `${marginPct}%` : '—'}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
              {isFa ? 'ارزش موجودی' : 'Stock Value'}
            </div>
            <div className="text-[14.5px] font-semibold text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
              {item.trackInventory ? formatMoney(valuationUsd, currency, locale) : '—'}
            </div>
          </div>
        </div>

        {/* Stock Metrics */}
        {item.trackInventory && (
          <div className="rounded-[16px] border border-[#d2d2d7]/60 p-4 space-y-4 dark:border-[#38383a]/60">
            <div className="grid grid-cols-4 gap-3 text-center">
              <div>
                <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  {isFa ? 'موجودی کل' : 'On Hand'}
                </div>
                <div className="text-[17px] font-semibold text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                  {formatNumber(item.stockOnHand, locale)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  {isFa ? 'رزرو شده' : 'Reserved'}
                </div>
                <div className="text-[17px] font-semibold text-amber-700 tabular-nums dark:text-amber-400">
                  {formatNumber(item.stockReserved, locale)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  {isFa ? 'قابل فروش' : 'Available'}
                </div>
                <div className="text-[17px] font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                  {formatNumber(available, locale)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  {isFa ? 'نقطه سفارش' : 'Reorder Pt.'}
                </div>
                <div className="text-[17px] font-semibold text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                  {formatNumber(item.reorderPoint, locale)}
                </div>
              </div>
            </div>

            {warehouseRows.length > 0 && (
              <div className="pt-3 border-t border-[#f5f5f7] space-y-2 dark:border-[#2c2c2e]">
                <div className="text-[12px] font-semibold text-[#6e6e73] flex items-center gap-1.5 dark:text-[#a1a1a6]">
                  <WarehouseIcon className="w-3.5 h-3.5" />
                  <span>{isFa ? 'تفکیک موجودی انبارها' : 'Warehouse Breakdown'}</span>
                </div>
                <div className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                  {warehouseRows.map((ws) => (
                    <div
                      key={ws.warehouseId}
                      className="py-2 flex items-center justify-between text-[12.5px]"
                    >
                      <span className="text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {ws.warehouseName}
                        {ws.warehouseCode && (
                          <span className="ms-1.5 font-mono text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                            {ws.warehouseCode}
                          </span>
                        )}
                      </span>
                      <span className="tabular-nums font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {formatNumber(ws.quantityOnHand, locale)}
                        {ws.quantityReserved > 0 && (
                          <span className="ms-1.5 text-[11px] text-amber-700 dark:text-amber-400">
                            ({isFa ? 'رزرو' : 'res'}: {formatNumber(ws.quantityReserved, locale)})
                          </span>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Variants */}
        {item.hasVariants && item.variants && item.variants.length > 0 && (
          <div className="space-y-2.5">
            <h3 className="text-[13px] font-semibold text-[#1d1d1f] flex items-center gap-1.5 dark:text-[#f5f5f7]">
              <Layers className="w-3.5 h-3.5 text-[#0071e3] dark:text-[#2997ff]" />
              <span>
                {isFa ? 'تنوع‌های محصول' : 'Product Variants'} ({item.variants.length})
              </span>
            </h3>
            <div className="divide-y divide-[#f5f5f7] border border-[#d2d2d7]/60 rounded-[14px] dark:divide-[#2c2c2e] dark:border-[#38383a]/60">
              {item.variants.map((v) => (
                <div
                  key={v.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-2 text-[12.5px]"
                >
                  <div>
                    <div className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">{pickText(v.name, locale)}</div>
                    <div className="font-mono text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">{v.sku}</div>
                  </div>
                  <div className="text-end tabular-nums">
                    <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {formatMoney(item.unitPriceUsd + v.priceDeltaUsd, currency, locale)}
                    </div>
                    <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      {isFa ? 'موجودی:' : 'Stock:'} {formatNumber(v.stockOnHand, locale)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Stock Movements History */}
        {item.trackInventory && (
          <div className="space-y-2.5">
            <h3 className="text-[13px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {isFa ? 'گردش‌های اخیر انبار' : 'Recent Stock Movements'} (
              {movements.length})
            </h3>
            {movements.length === 0 ? (
              <div className="rounded-[14px] border border-[#d2d2d7]/60 px-4 py-4 text-[12.5px] text-[#6e6e73] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                {isFa
                  ? 'گردشی برای این کالا ثبت نشده است.'
                  : 'No stock movements logged yet.'}
              </div>
            ) : (
              <div className="divide-y divide-[#f5f5f7] border border-[#d2d2d7]/60 rounded-[14px] dark:divide-[#2c2c2e] dark:border-[#38383a]/60">
                {movements.map((mv) => {
                  const isOutbound =
                    mv.movementType === 'issue' || mv.movementType === 'sales_reserve';
                  return (
                    <div
                      key={mv.id}
                      className="px-4 py-2.5 flex items-center justify-between gap-3 text-[12.5px]"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                          {mv.note || mv.movementType}
                        </div>
                        <div className="text-[11.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                          {formatDate(mv.createdAt, calendar, locale)}
                          {mv.number ? ` · ${mv.number}` : ''}
                        </div>
                      </div>
                      <div
                        className={`font-semibold tabular-nums shrink-0 ${
                          isOutbound ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {isOutbound ? '-' : '+'}
                        {formatNumber(Math.abs(mv.quantity), locale)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
