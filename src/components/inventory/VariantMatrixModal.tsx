import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Boxes,
  Check,
  Grid2x2,
  Layers,
  Plus,
  Sparkles,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import {
  currencyInputToUsd,
  formatMoney,
  formatNumber,
  pickText,
} from '../../lib/format';
import { t, translateError } from '../../lib/i18n';

function usdToCurrencyDisplayNumber(usd: number, currency: string): string {
  const rate = currency === 'IRT' ? 68000 : currency === 'EUR' ? 0.92 : 1;
  const converted = usd * rate;
  if (currency === 'IRT') return String(Math.round(converted));
  return String(Number(converted.toFixed(2)));
}
import type {
  CatalogItem,
  CurrencyCode,
  Locale,
  ProductVariant,
  Warehouse,
} from '../../types/os';

interface MatrixAxis {
  id: string;
  name: string;
  values: string[];
  draftValue: string;
}

interface MatrixRow {
  key: string;
  id?: string;
  enabled: boolean;
  sku: string;
  barcode: string;
  name: string;
  attributes: Record<string, string>;
  finalPriceInput: string;
  costInput: string;
  stockInput: string;
}

interface VariantMatrixModalProps {
  item: CatalogItem;
  warehouses: Warehouse[];
  defaultWarehouseId: string;
  locale: Locale;
  currency: CurrencyCode;
  actionError: string | null;
  onClose: () => void;
  onSaveMatrix: (payload: {
    warehouseId?: string;
    deleteRemoved: boolean;
    variants: Array<{
      id?: string;
      sku: string;
      barcode?: string;
      nameFa: string;
      nameEn: string;
      attributes: Record<string, string>;
      priceDeltaUsd: number;
      costPriceUsd: number;
      stockOnHand?: number;
    }>;
  }) => Promise<boolean>;
  onAddSingleVariant: (payload: {
    sku: string;
    barcode?: string;
    nameFa: string;
    nameEn: string;
    attributes?: Record<string, string>;
    priceDeltaUsd?: number;
    costPriceUsd?: number;
    stockOnHand?: number;
    warehouseId?: string;
  }) => Promise<boolean>;
  onDeleteVariant: (variantId: string) => Promise<boolean>;
}

const PILL_INPUT =
  'w-full px-3.5 py-2 text-[13px] bg-[#f5f5f7] border border-transparent rounded-full focus:bg-white focus:border-[#0071e3] focus:outline-none transition-colors dark:bg-[#2c2c2e] dark:focus:bg-[#1c1c1e]';
const PILL_SELECT =
  'w-full px-3.5 py-2 text-[13px] bg-[#f5f5f7] border border-transparent rounded-full focus:bg-white focus:border-[#0071e3] focus:outline-none transition-colors dark:bg-[#2c2c2e] dark:focus:bg-[#1c1c1e]';
const COMPACT_INPUT =
  'w-full px-2.5 py-1.5 text-[12px] bg-[#f5f5f7] border border-transparent rounded-full focus:bg-white focus:border-[#0071e3] focus:outline-none transition-colors dark:bg-[#2c2c2e] dark:focus:bg-[#1c1c1e]';

function attrSignature(attrs: Record<string, string>): string {
  return Object.entries(attrs)
    .map(([k, v]) => `${k.trim().toLowerCase()}=${v.trim().toLowerCase()}`)
    .sort()
    .join('|');
}

function sanitizeSkuSegment(raw: string, fallbackIndex: number): string {
  const ascii = raw
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9]+/g, '')
    .toUpperCase()
    .slice(0, 6);
  return ascii.length >= 1 ? ascii : `V${fallbackIndex}`;
}

function extractAxesFromVariants(variants: ProductVariant[]): MatrixAxis[] {
  const axisMap = new Map<string, Set<string>>();
  for (const v of variants) {
    for (const [rawKey, rawVal] of Object.entries(v.attributes ?? {})) {
      const k = rawKey.trim();
      const val = String(rawVal ?? '').trim();
      if (!k || !val) continue;
      if (!axisMap.has(k)) axisMap.set(k, new Set<string>());
      axisMap.get(k)!.add(val);
    }
  }
  return Array.from(axisMap.entries())
    .slice(0, 3)
    .map(([name, set], idx) => ({
      id: `ax_${idx + 1}`,
      name,
      values: Array.from(set),
      draftValue: '',
    }));
}

function variantToMatrixRow(
  v: ProductVariant,
  item: CatalogItem,
  currency: CurrencyCode,
  locale: Locale,
): MatrixRow {
  const sig = attrSignature(v.attributes ?? {});
  return {
    key: sig || `id:${v.id}`,
    id: v.id,
    enabled: true,
    sku: v.sku,
    barcode: v.barcode ?? '',
    name: pickText(v.name, locale),
    attributes: { ...(v.attributes ?? {}) },
    finalPriceInput: usdToCurrencyDisplayNumber(
      Math.max(0, item.unitPriceUsd + v.priceDeltaUsd),
      currency,
    ),
    costInput: usdToCurrencyDisplayNumber(v.costPriceUsd ?? item.costPriceUsd ?? 0, currency),
    stockInput: String(v.stockOnHand ?? 0),
  };
}

function parseAttributesText(raw: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const segment of raw.split(/[,،\n]/)) {
    const [k, v] = segment.split(/[:=]/).map((s) => s.trim());
    if (k && v) result[k] = v;
  }
  return result;
}

export function VariantMatrixModal({
  item,
  warehouses,
  defaultWarehouseId,
  locale,
  currency,
  actionError,
  onClose,
  onSaveMatrix,
  onAddSingleVariant,
  onDeleteVariant,
}: VariantMatrixModalProps) {
  const [mode, setMode] = useState<'matrix' | 'single'>('matrix');
  const [matrixDisplay, setMatrixDisplay] = useState<'grid2d' | 'table'>('grid2d');
  const [warehouseId, setWarehouseId] = useState(defaultWarehouseId);
  const [savingMatrix, setSavingMatrix] = useState(false);
  const [localNotice, setLocalNotice] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const [axes, setAxes] = useState<MatrixAxis[]>(() => {
    const existing = extractAxesFromVariants(item.variants ?? []);
    if (existing.length > 0) return existing;
    return [
      {
        id: 'ax_1',
        name: locale === 'fa' ? 'رنگ' : 'Color',
        values: [],
        draftValue: '',
      },
      {
        id: 'ax_2',
        name: locale === 'fa' ? 'سایز' : 'Size',
        values: [],
        draftValue: '',
      },
    ];
  });

  const [rows, setRows] = useState<MatrixRow[]>(() =>
    (item.variants ?? []).map((v) => variantToMatrixRow(v, item, currency, locale)),
  );

  // Keep rows synced if variants change externally (e.g., single-mode add/delete)
  useEffect(() => {
    setRows((prev) => {
      if (mode === 'single' || prev.length === 0) {
        return (item.variants ?? []).map((v) =>
          variantToMatrixRow(v, item, currency, locale),
        );
      }
      return prev;
    });
  }, [item.id, item.variants?.length, mode]);

  // Bulk quick-fill inputs
  const [bulkPriceInput, setBulkPriceInput] = useState(() =>
    usdToCurrencyDisplayNumber(item.unitPriceUsd, currency),
  );
  const [bulkStockInput, setBulkStockInput] = useState('10');

  // Single-variant form state
  const [varSku, setVarSku] = useState(
    `${item.sku}-V${(item.variants?.length ?? 0) + 1}`,
  );
  const [varBarcode, setVarBarcode] = useState('');
  const [varName, setVarName] = useState('');
  const [varAttrsText, setVarAttrsText] = useState('');
  const [varPriceDeltaInput, setVarPriceDeltaInput] = useState('0');
  const [varCostInput, setVarCostInput] = useState(() =>
    usdToCurrencyDisplayNumber(item.costPriceUsd ?? 0, currency),
  );
  const [varInitialStock, setVarInitialStock] = useState('0');
  const [singleBusy, setSingleBusy] = useState(false);

  const activeAxes = useMemo(
    () => axes.filter((a) => a.name.trim().length > 0 && a.values.length > 0),
    [axes],
  );

  const canShow2dGrid = activeAxes.length === 2 && rows.length > 0;

  useEffect(() => {
    if (!canShow2dGrid && matrixDisplay === 'grid2d') {
      setMatrixDisplay('table');
    }
  }, [canShow2dGrid, matrixDisplay]);

  const addAxisValue = (axisId: string) => {
    setAxes((prev) =>
      prev.map((ax) => {
        if (ax.id !== axisId) return ax;
        const incoming = ax.draftValue
          .split(/[,،]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        if (incoming.length === 0) return ax;
        const merged = [...ax.values];
        for (const val of incoming) {
          if (!merged.some((v) => v.toLowerCase() === val.toLowerCase())) {
            merged.push(val.slice(0, 60));
          }
        }
        return { ...ax, values: merged.slice(0, 20), draftValue: '' };
      }),
    );
  };

  const removeAxisValue = (axisId: string, valToRemove: string) => {
    setAxes((prev) =>
      prev.map((ax) =>
        ax.id === axisId
          ? { ...ax, values: ax.values.filter((v) => v !== valToRemove) }
          : ax,
      ),
    );
  };

  const addNewAxis = () => {
    if (axes.length >= 3) return;
    setAxes((prev) => [
      ...prev,
      {
        id: `ax_${Date.now()}`,
        name: '',
        values: [],
        draftValue: '',
      },
    ]);
  };

  const removeAxis = (axisId: string) => {
    if (axes.length <= 1) return;
    setAxes((prev) => prev.filter((a) => a.id !== axisId));
  };

  const applyQuickPreset = (preset: 'color_size' | 'capacity_color') => {
    setLocalError(null);
    if (preset === 'color_size') {
      setAxes([
        {
          id: 'ax_1',
          name: locale === 'fa' ? 'رنگ' : 'Color',
          values:
            locale === 'fa'
              ? ['مشکی', 'سفید', 'سرمه‌ای']
              : ['Black', 'White', 'Navy'],
          draftValue: '',
        },
        {
          id: 'ax_2',
          name: locale === 'fa' ? 'سایز' : 'Size',
          values: ['M', 'L', 'XL'],
          draftValue: '',
        },
      ]);
    } else {
      setAxes([
        {
          id: 'ax_1',
          name: locale === 'fa' ? 'ظرفیت' : 'Capacity',
          values: ['128GB', '256GB'],
          draftValue: '',
        },
        {
          id: 'ax_2',
          name: locale === 'fa' ? 'رنگ' : 'Color',
          values:
            locale === 'fa' ? ['مشکی', 'نقره‌ای'] : ['Black', 'Silver'],
          draftValue: '',
        },
      ]);
    }
  };

  const generateMatrixRows = () => {
    setLocalError(null);
    setLocalNotice(null);

    const validAxes = axes
      .map((a) => ({
        name: a.name.trim(),
        values: a.values.map((v) => v.trim()).filter(Boolean),
      }))
      .filter((a) => a.name.length > 0 && a.values.length > 0);

    if (validAxes.length === 0) {
      setLocalError(t(locale, 'invMatrixNeedAxisErr'));
      return;
    }

    const totalCombos = validAxes.reduce((acc, a) => acc * a.values.length, 1);
    if (totalCombos > 120) {
      setLocalError(t(locale, 'invMatrixTooManyErr'));
      return;
    }

    // Build Cartesian product
    let combos: Array<Record<string, string>> = [{}];
    for (const axis of validAxes) {
      const next: Array<Record<string, string>> = [];
      for (const prefix of combos) {
        for (const val of axis.values) {
          next.push({ ...prefix, [axis.name]: val });
        }
      }
      combos = next;
    }

    // Match existing rows or saved variants by attribute signature
    const existingRowMap = new Map<string, MatrixRow>();
    for (const r of rows) {
      const sig = attrSignature(r.attributes);
      if (sig) existingRowMap.set(sig, r);
    }
    const savedVarMap = new Map<string, ProductVariant>();
    for (const v of item.variants ?? []) {
      const sig = attrSignature(v.attributes ?? {});
      if (sig) savedVarMap.set(sig, v);
    }

    const usedSkus = new Set<string>();
    const baseSku = item.sku.replace(/[^A-Za-z0-9_-]/g, '').toUpperCase().slice(0, 22) || 'ITEM';
    const defaultPriceStr = usdToCurrencyDisplayNumber(item.unitPriceUsd, currency);
    const defaultCostStr = usdToCurrencyDisplayNumber(item.costPriceUsd ?? 0, currency);

    const generated: MatrixRow[] = combos.map((attrs, idx) => {
      const sig = attrSignature(attrs);
      const matchedRow = existingRowMap.get(sig);
      if (matchedRow) {
        usedSkus.add(matchedRow.sku.toUpperCase());
        return {
          ...matchedRow,
          key: sig,
          attributes: attrs,
          name: Object.values(attrs).join(' / '),
        };
      }
      const matchedSaved = savedVarMap.get(sig);
      if (matchedSaved) {
        usedSkus.add(matchedSaved.sku.toUpperCase());
        return variantToMatrixRow(matchedSaved, item, currency, locale);
      }

      const suffixParts = Object.values(attrs).map((val, i) =>
        sanitizeSkuSegment(val, idx + i + 1),
      );
      let candidateSku = `${baseSku}-${suffixParts.join('-')}`.slice(0, 36);
      let counter = idx + 1;
      while (usedSkus.has(candidateSku) || candidateSku.length < 2) {
        candidateSku = `${baseSku}-M${counter}`.slice(0, 36);
        counter += 1;
      }
      usedSkus.add(candidateSku);

      return {
        key: sig,
        enabled: true,
        sku: candidateSku,
        barcode: '',
        name: Object.values(attrs).join(' / '),
        attributes: attrs,
        finalPriceInput: defaultPriceStr,
        costInput: defaultCostStr,
        stockInput: '0',
      };
    });

    setRows(generated);
    if (validAxes.length === 2) {
      setMatrixDisplay('grid2d');
    } else {
      setMatrixDisplay('table');
    }
  };

  const updateRowField = (
    key: string,
    field: keyof Omit<MatrixRow, 'key' | 'id' | 'attributes'>,
    value: string | boolean,
  ) => {
    setRows((prev) =>
      prev.map((r) => (r.key === key ? { ...r, [field]: value } : r)),
    );
  };

  const applyBulkToAllEnabled = (kind: 'price' | 'stock') => {
    setRows((prev) =>
      prev.map((r) => {
        if (!r.enabled) return r;
        if (kind === 'price') return { ...r, finalPriceInput: bulkPriceInput };
        return { ...r, stockInput: bulkStockInput };
      }),
    );
  };

  const handleSaveMatrix = async () => {
    setLocalError(null);
    setLocalNotice(null);

    const enabledRows = rows.filter((r) => r.enabled);
    const seenSkus = new Set<string>();
    const payloadVariants = [];

    for (const r of enabledRows) {
      const cleanSku = r.sku.trim().toUpperCase();
      if (!/^[A-Za-z0-9_-]{2,40}$/.test(cleanSku)) {
        setLocalError(
          `${t(locale, 'invMatrixInvalidSkuErr')} (${r.name || cleanSku})`,
        );
        return;
      }
      if (seenSkus.has(cleanSku)) {
        setLocalError(`${t(locale, 'invMatrixDuplicateSkuErr')}: ${cleanSku}`);
        return;
      }
      seenSkus.add(cleanSku);

      const finalPriceUsd = currencyInputToUsd(
        Math.max(0, Number(r.finalPriceInput) || 0),
        currency,
      );
      const priceDeltaUsd = Number((finalPriceUsd - item.unitPriceUsd).toFixed(4));
      const costPriceUsd = currencyInputToUsd(
        Math.max(0, Number(r.costInput) || 0),
        currency,
      );
      const stockOnHand = item.trackInventory
        ? Math.max(0, Math.floor(Number(r.stockInput) || 0))
        : 0;

      const label =
        r.name.trim() || Object.values(r.attributes).join(' / ') || cleanSku;

      payloadVariants.push({
        id: r.id,
        sku: cleanSku,
        barcode: r.barcode.trim() || undefined,
        nameFa: label,
        nameEn: label,
        attributes: r.attributes,
        priceDeltaUsd,
        costPriceUsd,
        stockOnHand,
      });
    }

    setSavingMatrix(true);
    const ok = await onSaveMatrix({
      warehouseId: warehouseId || undefined,
      deleteRemoved: true,
      variants: payloadVariants,
    });
    setSavingMatrix(false);
    if (ok) {
      setLocalNotice(t(locale, 'invMatrixSavedNotice'));
    }
  };

  const handleAddSingle = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedVar = varName.trim();
    if (!varSku.trim() || !trimmedVar) return;
    setSingleBusy(true);
    const ok = await onAddSingleVariant({
      sku: varSku.trim().toUpperCase(),
      barcode: varBarcode.trim() || undefined,
      nameFa: trimmedVar,
      nameEn: trimmedVar,
      attributes: parseAttributesText(varAttrsText),
      priceDeltaUsd: currencyInputToUsd(Number(varPriceDeltaInput) || 0, currency),
      costPriceUsd: currencyInputToUsd(
        Math.max(0, Number(varCostInput) || 0),
        currency,
      ),
      stockOnHand: item.trackInventory
        ? Math.max(0, Math.floor(Number(varInitialStock) || 0))
        : 0,
      warehouseId: warehouseId || undefined,
    });
    setSingleBusy(false);
    if (ok) {
      setVarSku(`${item.sku}-V${(item.variants?.length ?? 0) + 2}`);
      setVarBarcode('');
      setVarName('');
      setVarAttrsText('');
      setVarPriceDeltaInput('0');
      setVarInitialStock('0');
    }
  };

  const enabledCount = rows.filter((r) => r.enabled).length;
  const totalMatrixStock = rows
    .filter((r) => r.enabled)
    .reduce((sum, r) => sum + Math.max(0, Math.floor(Number(r.stockInput) || 0)), 0);

  // Map lookup for 2D grid cells
  const grid2dLookup = useMemo(() => {
    if (activeAxes.length !== 2) return new Map<string, MatrixRow>();
    const map = new Map<string, MatrixRow>();
    const [axRow, axCol] = activeAxes;
    for (const r of rows) {
      const rv = r.attributes[axRow.name];
      const cv = r.attributes[axCol.name];
      if (rv && cv) {
        map.set(`${rv}__${cv}`, r);
      }
    }
    return map;
  }, [activeAxes, rows]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl bg-white border border-[#d2d2d7] rounded-[24px] p-5 sm:p-6 space-y-5 shadow-[0_24px_60px_rgba(0,0,0,0.22)] my-6 max-h-[92vh] flex flex-col dark:bg-[#1c1c1e] dark:border-[#38383a]"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#d2d2d7]/60 pb-3.5 shrink-0 dark:border-[#38383a]/60">
          <div>
            <h3 className="font-display text-[18px] font-semibold text-[#1d1d1f] flex items-center gap-2 dark:text-[#f5f5f7]">
              <Boxes className="w-4.5 h-4.5 text-[#0071e3] dark:text-[#2997ff]" />
              <span>{t(locale, 'invVariantsManagerTitle')}</span>
            </h3>
            <div className="text-[12px] text-[#6e6e73] mt-0.5 flex flex-wrap items-center gap-2 dark:text-[#a1a1a6]">
              <span className="font-mono" dir="ltr">
                {item.sku}
              </span>
              <span>·</span>
              <span>{pickText(item.name, locale)}</span>
              <span>·</span>
              <span className="tabular-nums">
                {t(locale, 'invBasePriceLabel')}:{' '}
                {formatMoney(item.unitPriceUsd, currency, locale)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Mode Switcher */}
            <div className="inline-flex items-center p-1 bg-[#f5f5f7] rounded-full border border-[#d2d2d7]/60 dark:bg-[#2c2c2e] dark:border-[#38383a]/60">
              <button
                type="button"
                onClick={() => setMode('matrix')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-[12px] font-medium rounded-full transition-colors ${
                  mode === 'matrix'
                    ? 'bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                    : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                }`}
              >
                <Grid2x2 className="w-3.5 h-3.5" />
                <span>{t(locale, 'invMatrixModeTab')}</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('single')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-[12px] font-medium rounded-full transition-colors ${
                  mode === 'single'
                    ? 'bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                    : 'text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{t(locale, 'invSingleModeTab')}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={t(locale, 'close')}
              className="h-8 w-8 flex items-center justify-center rounded-full bg-[#f5f5f7] text-[#6e6e73] hover:text-[#1d1d1f] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {(localError || actionError) && (
          <div className="px-4 py-2.5 text-[12.5px] text-rose-700 bg-rose-50 border border-rose-200 rounded-[14px] shrink-0 dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30">
            {localError ?? translateError(locale, actionError ?? '')}
          </div>
        )}

        {localNotice && (
          <div className="px-4 py-2.5 text-[12.5px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-[14px] flex items-center gap-2 shrink-0 dark:text-emerald-400 dark:bg-emerald-500/15 dark:border-emerald-500/30">
            <Check className="w-4 h-4 shrink-0" />
            <span>{localNotice}</span>
          </div>
        )}

        {/* Scrollable Body */}
        <div className="overflow-y-auto space-y-5 flex-1 pe-1">
          {mode === 'matrix' ? (
            <>
              {/* Step 1: Matrix Option Axes */}
              <div className="bg-[#fbfbfd] border border-[#d2d2d7]/70 rounded-[18px] p-4 space-y-3.5 dark:bg-[#161618] dark:border-[#38383a]/70">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[13.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {t(locale, 'invMatrixAxesTitle')}
                    </div>
                    <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      {t(locale, 'invMatrixAxesDesc')}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => applyQuickPreset('color_size')}
                      className="px-3 py-1 text-[11.5px] font-medium text-[#0071e3] bg-[#0071e3]/10 hover:bg-[#0071e3]/15 rounded-full dark:text-[#2997ff]"
                    >
                      {t(locale, 'invMatrixPresetColorSize')}
                    </button>
                    <button
                      type="button"
                      onClick={() => applyQuickPreset('capacity_color')}
                      className="px-3 py-1 text-[11.5px] font-medium text-[#0071e3] bg-[#0071e3]/10 hover:bg-[#0071e3]/15 rounded-full dark:text-[#2997ff]"
                    >
                      {t(locale, 'invMatrixPresetCapacityColor')}
                    </button>
                    {axes.length < 3 && (
                      <button
                        type="button"
                        onClick={addNewAxis}
                        className="inline-flex items-center gap-1 px-3 py-1 text-[11.5px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] hover:bg-[#f5f5f7] rounded-full dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:bg-[#2c2c2e]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{t(locale, 'invMatrixAddAxisBtn')}</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-3">
                  {axes.map((ax, axisIdx) => (
                    <div
                      key={ax.id}
                      className="bg-white border border-[#d2d2d7]/70 rounded-[16px] p-3.5 space-y-2.5 dark:bg-[#1c1c1e] dark:border-[#38383a]/70"
                    >
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="text-[11.5px] font-semibold text-[#6e6e73] min-w-[64px] dark:text-[#a1a1a6]">
                          {t(locale, 'invMatrixAxisLabel')} {formatNumber(axisIdx + 1, locale)}
                        </span>
                        <input
                          value={ax.name}
                          onChange={(e) =>
                            setAxes((prev) =>
                              prev.map((a) =>
                                a.id === ax.id ? { ...a, name: e.target.value } : a,
                              ),
                            )
                          }
                          placeholder={t(locale, 'invMatrixAxisNamePh')}
                          className="w-40 sm:w-48 px-3.5 py-1.5 text-[12.5px] font-medium bg-[#f5f5f7] border border-transparent rounded-full focus:bg-white focus:border-[#0071e3] focus:outline-none dark:bg-[#2c2c2e] dark:focus:bg-[#1c1c1e]"
                        />

                        <div className="flex-1 min-w-[200px] flex items-center gap-1.5">
                          <input
                            value={ax.draftValue}
                            onChange={(e) =>
                              setAxes((prev) =>
                                prev.map((a) =>
                                  a.id === ax.id
                                    ? { ...a, draftValue: e.target.value }
                                    : a,
                                ),
                              )
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                addAxisValue(ax.id);
                              }
                            }}
                            placeholder={t(locale, 'invMatrixAddValuePh')}
                            className="flex-1 px-3.5 py-1.5 text-[12.5px] bg-[#f5f5f7] border border-transparent rounded-full focus:bg-white focus:border-[#0071e3] focus:outline-none dark:bg-[#2c2c2e] dark:focus:bg-[#1c1c1e]"
                          />
                          <button
                            type="button"
                            onClick={() => addAxisValue(ax.id)}
                            className="px-3 py-1.5 text-[12px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full shrink-0 dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                          >
                            {t(locale, 'add')}
                          </button>
                        </div>

                        {axes.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeAxis(ax.id)}
                            aria-label={t(locale, 'remove')}
                            className="p-1.5 text-[#86868b] hover:text-rose-600 dark:text-[#8e8e93] dark:hover:text-rose-300"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {ax.values.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 ps-0 sm:ps-[74px]">
                          {ax.values.map((val) => (
                            <span
                              key={val}
                              className="inline-flex items-center gap-1.5 px-3 py-1 text-[12px] font-medium text-[#1d1d1f] bg-[#f5f5f7] border border-[#d2d2d7]/70 rounded-full dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:border-[#38383a]/70"
                            >
                              <span>{val}</span>
                              <button
                                type="button"
                                onClick={() => removeAxisValue(ax.id, val)}
                                className="text-[#86868b] hover:text-rose-600 dark:text-[#8e8e93] dark:hover:text-rose-300"
                                aria-label={t(locale, 'remove')}
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    {activeAxes.length > 0 ? (
                      <span className="tabular-nums">
                        {activeAxes.map((a) => `${a.name} (${formatNumber(a.values.length, locale)})`).join(' × ')}
                        {' = '}
                        <strong className="text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {formatNumber(
                            activeAxes.reduce((acc, a) => acc * a.values.length, 1),
                            locale,
                          )}
                        </strong>{' '}
                        {t(locale, 'invMatrixCombinationsLabel')}
                      </span>
                    ) : (
                      <span>{t(locale, 'invMatrixAxesHint')}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={generateMatrixRows}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-[12.5px] font-medium text-white bg-[#1d1d1f] hover:bg-[#323236] rounded-full dark:text-[#1d1d1f] dark:bg-[#f5f5f7]"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{t(locale, 'invMatrixGenerateBtn')}</span>
                  </button>
                </div>
              </div>

              {/* Step 2: Matrix Grid / Table Editor */}
              {rows.length === 0 ? (
                <div className="py-10 text-center border border-dashed border-[#d2d2d7] rounded-[18px] text-[13px] text-[#86868b] dark:border-[#38383a] dark:text-[#8e8e93]">
                  {t(locale, 'invMatrixEmptyPrompt')}
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Toolbar: Display Switch + Bulk Fill + Warehouse */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {canShow2dGrid && (
                        <div className="inline-flex items-center p-0.5 bg-[#f5f5f7] rounded-full border border-[#d2d2d7]/60 dark:bg-[#2c2c2e] dark:border-[#38383a]/60">
                          <button
                            type="button"
                            onClick={() => setMatrixDisplay('grid2d')}
                            className={`inline-flex items-center gap-1 px-3 py-1 text-[11.5px] font-medium rounded-full ${
                              matrixDisplay === 'grid2d'
                                ? 'bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                                : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                            }`}
                          >
                            <Grid2x2 className="w-3 h-3" />
                            <span>{t(locale, 'invMatrixGrid2dBtn')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setMatrixDisplay('table')}
                            className={`inline-flex items-center gap-1 px-3 py-1 text-[11.5px] font-medium rounded-full ${
                              matrixDisplay === 'table'
                                ? 'bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                                : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                            }`}
                          >
                            <Table2 className="w-3 h-3" />
                            <span>{t(locale, 'invMatrixTableBtn')}</span>
                          </button>
                        </div>
                      )}

                      <span className="text-[12px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                        {formatNumber(enabledCount, locale)} / {formatNumber(rows.length, locale)}{' '}
                        {t(locale, 'invMatrixActiveCellsLabel')}
                        {item.trackInventory && (
                          <>
                            {' · '}
                            {t(locale, 'invTotalStockLabel')}:{' '}
                            <strong className="text-[#1d1d1f] dark:text-[#f5f5f7]">
                              {formatNumber(totalMatrixStock, locale)}
                            </strong>
                          </>
                        )}
                      </span>
                    </div>

                    {/* Quick Bulk Fill & Warehouse */}
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1 bg-[#f5f5f7] rounded-full px-2 py-1 dark:bg-[#2c2c2e]">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={bulkPriceInput}
                          onChange={(e) => setBulkPriceInput(e.target.value)}
                          dir="ltr"
                          aria-label={t(locale, 'invMatrixFinalPriceCol')}
                          className="w-24 px-2 py-0.5 text-[11.5px] bg-white rounded-full tabular-nums focus:outline-none dark:bg-[#1c1c1e]"
                        />
                        <button
                          type="button"
                          onClick={() => applyBulkToAllEnabled('price')}
                          className="px-2 py-0.5 text-[11px] font-medium text-[#0071e3] hover:underline whitespace-nowrap dark:text-[#2997ff]"
                        >
                          {t(locale, 'invMatrixApplyPriceAll')}
                        </button>
                      </div>

                      {item.trackInventory && (
                        <>
                          <div className="flex items-center gap-1 bg-[#f5f5f7] rounded-full px-2 py-1 dark:bg-[#2c2c2e]">
                            <input
                              type="number"
                              min={0}
                              value={bulkStockInput}
                              onChange={(e) => setBulkStockInput(e.target.value)}
                              dir="ltr"
                              aria-label={t(locale, 'onHand')}
                              className="w-16 px-2 py-0.5 text-[11.5px] bg-white rounded-full tabular-nums focus:outline-none dark:bg-[#1c1c1e]"
                            />
                            <button
                              type="button"
                              onClick={() => applyBulkToAllEnabled('stock')}
                              className="px-2 py-0.5 text-[11px] font-medium text-[#0071e3] hover:underline whitespace-nowrap dark:text-[#2997ff]"
                            >
                              {t(locale, 'invMatrixApplyStockAll')}
                            </button>
                          </div>

                          <select
                            value={warehouseId}
                            onChange={(e) => setWarehouseId(e.target.value)}
                            className="px-3 py-1.5 text-[12px] bg-[#f5f5f7] rounded-full border border-transparent focus:bg-white focus:border-[#0071e3] focus:outline-none dark:bg-[#2c2c2e] dark:focus:bg-[#1c1c1e]"
                          >
                            {warehouses.map((wh) => (
                              <option key={wh.id} value={wh.id}>
                                {wh.code} · {pickText(wh.name, locale)}
                              </option>
                            ))}
                          </select>
                        </>
                      )}
                    </div>
                  </div>

                  {/* 2D Interactive Matrix Grid */}
                  {canShow2dGrid && matrixDisplay === 'grid2d' ? (
                    <div className="overflow-x-auto border border-[#d2d2d7]/70 rounded-[18px] dark:border-[#38383a]/70">
                      <table className="w-full border-collapse text-[12px]">
                        <thead>
                          <tr className="bg-[#f5f5f7] border-b border-[#d2d2d7]/60 dark:bg-[#2c2c2e] dark:border-[#38383a]/60">
                            <th className="p-3 text-start font-semibold text-[#1d1d1f] min-w-[120px] border-e border-[#d2d2d7]/50 dark:text-[#f5f5f7] dark:border-[#38383a]/50">
                              {activeAxes[0].name} \ {activeAxes[1].name}
                            </th>
                            {activeAxes[1].values.map((colVal) => (
                              <th
                                key={colVal}
                                className="p-3 text-center font-semibold text-[#1d1d1f] min-w-[150px] border-e last:border-e-0 border-[#d2d2d7]/40 dark:text-[#f5f5f7] dark:border-[#38383a]/40"
                              >
                                {colVal}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#e5e5ea] dark:divide-[#2c2c2e]">
                          {activeAxes[0].values.map((rowVal) => (
                            <tr key={rowVal}>
                              <th className="p-3 text-start font-semibold text-[#1d1d1f] bg-[#fbfbfd] border-e border-[#d2d2d7]/50 align-top dark:text-[#f5f5f7] dark:bg-[#161618] dark:border-[#38383a]/50">
                                {rowVal}
                              </th>
                              {activeAxes[1].values.map((colVal) => {
                                const cell = grid2dLookup.get(`${rowVal}__${colVal}`);
                                if (!cell) {
                                  return (
                                    <td
                                      key={colVal}
                                      className="p-2.5 text-center text-[#86868b] border-e last:border-e-0 border-[#f0f0f3] dark:text-[#8e8e93] dark:border-[#2c2c2e]"
                                    >
                                      —
                                    </td>
                                  );
                                }
                                return (
                                  <td
                                    key={colVal}
                                    className={`p-2.5 border-e last:border-e-0 border-[#f0f0f3] align-top transition-colors dark:border-[#2c2c2e] ${
                                      cell.enabled ? 'bg-white dark:bg-[#1c1c1e]' : 'bg-[#f5f5f7]/70 opacity-55 dark:bg-[#2c2c2e]/70'
                                    }`}
                                  >
                                    <div className="space-y-1.5">
                                      <div className="flex items-center justify-between gap-1">
                                        <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] font-mono text-[#6e6e73] truncate dark:text-[#a1a1a6]">
                                          <input
                                            type="checkbox"
                                            checked={cell.enabled}
                                            onChange={(e) =>
                                              updateRowField(
                                                cell.key,
                                                'enabled',
                                                e.target.checked,
                                              )
                                            }
                                            className="rounded accent-[#0071e3]"
                                          />
                                          <span className="truncate" dir="ltr">
                                            {cell.sku}
                                          </span>
                                        </label>
                                      </div>

                                      <div className="grid grid-cols-1 gap-1.5">
                                        <div>
                                          <span className="block text-[10px] text-[#86868b] mb-0.5 dark:text-[#8e8e93]">
                                            {t(locale, 'invMatrixFinalPriceCol')} ({currency})
                                          </span>
                                          <input
                                            type="number"
                                            min={0}
                                            step="any"
                                            disabled={!cell.enabled}
                                            value={cell.finalPriceInput}
                                            onChange={(e) =>
                                              updateRowField(
                                                cell.key,
                                                'finalPriceInput',
                                                e.target.value,
                                              )
                                            }
                                            dir="ltr"
                                            className={`${COMPACT_INPUT} tabular-nums`}
                                          />
                                        </div>
                                        {item.trackInventory && (
                                          <div>
                                            <span className="block text-[10px] text-[#86868b] mb-0.5 dark:text-[#8e8e93]">
                                              {t(locale, 'onHand')}
                                            </span>
                                            <input
                                              type="number"
                                              min={0}
                                              disabled={!cell.enabled}
                                              value={cell.stockInput}
                                              onChange={(e) =>
                                                updateRowField(
                                                  cell.key,
                                                  'stockInput',
                                                  e.target.value,
                                                )
                                              }
                                              dir="ltr"
                                              className={`${COMPACT_INPUT} tabular-nums`}
                                            />
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    /* Detailed Matrix Combinations Table (works for 1D, 2D, 3D, and custom variants) */
                    <div className="overflow-x-auto border border-[#d2d2d7]/70 rounded-[18px] dark:border-[#38383a]/70">
                      <table className="w-full text-[12px]">
                        <thead className="bg-[#f5f5f7] border-b border-[#d2d2d7]/60 text-[#6e6e73] dark:bg-[#2c2c2e] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
                          <tr>
                            <th className="p-2.5 text-center w-10">✓</th>
                            <th className="p-2.5 text-start min-w-[140px]">
                              {t(locale, 'invMatrixCombinationCol')}
                            </th>
                            <th className="p-2.5 text-start min-w-[140px]">
                              {t(locale, 'catalogSkuLabel')}
                            </th>
                            <th className="p-2.5 text-start min-w-[120px]">
                              {t(locale, 'invMatrixFinalPriceCol')} ({currency})
                            </th>
                            <th className="p-2.5 text-start min-w-[110px]">
                              {t(locale, 'invCostPriceLabel')} ({currency})
                            </th>
                            {item.trackInventory && (
                              <th className="p-2.5 text-start min-w-[90px]">
                                {t(locale, 'onHand')}
                              </th>
                            )}
                            <th className="p-2.5 text-start min-w-[120px]">
                              {t(locale, 'invBarcodeLabel')}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#f0f0f3] dark:divide-[#2c2c2e]">
                          {rows.map((r) => (
                            <tr
                              key={r.key}
                              className={r.enabled ? 'bg-white dark:bg-[#1c1c1e]' : 'bg-[#f5f5f7]/60 opacity-55 dark:bg-[#2c2c2e]/60'}
                            >
                              <td className="p-2 text-center">
                                <input
                                  type="checkbox"
                                  checked={r.enabled}
                                  onChange={(e) =>
                                    updateRowField(r.key, 'enabled', e.target.checked)
                                  }
                                  className="rounded accent-[#0071e3]"
                                />
                              </td>
                              <td className="p-2">
                                <div className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                                  {r.name}
                                </div>
                                {Object.keys(r.attributes).length > 0 && (
                                  <div className="text-[11px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                                    {Object.entries(r.attributes)
                                      .map(([k, v]) => `${k}: ${v}`)
                                      .join(' · ')}
                                  </div>
                                )}
                              </td>
                              <td className="p-2">
                                <input
                                  disabled={!r.enabled}
                                  value={r.sku}
                                  onChange={(e) =>
                                    updateRowField(r.key, 'sku', e.target.value)
                                  }
                                  dir="ltr"
                                  className={`${COMPACT_INPUT} font-mono`}
                                />
                              </td>
                              <td className="p-2">
                                <input
                                  type="number"
                                  min={0}
                                  step="any"
                                  disabled={!r.enabled}
                                  value={r.finalPriceInput}
                                  onChange={(e) =>
                                    updateRowField(
                                      r.key,
                                      'finalPriceInput',
                                      e.target.value,
                                    )
                                  }
                                  dir="ltr"
                                  className={`${COMPACT_INPUT} tabular-nums`}
                                />
                              </td>
                              <td className="p-2">
                                <input
                                  type="number"
                                  min={0}
                                  step="any"
                                  disabled={!r.enabled}
                                  value={r.costInput}
                                  onChange={(e) =>
                                    updateRowField(r.key, 'costInput', e.target.value)
                                  }
                                  dir="ltr"
                                  className={`${COMPACT_INPUT} tabular-nums`}
                                />
                              </td>
                              {item.trackInventory && (
                                <td className="p-2">
                                  <input
                                    type="number"
                                    min={0}
                                    disabled={!r.enabled}
                                    value={r.stockInput}
                                    onChange={(e) =>
                                      updateRowField(r.key, 'stockInput', e.target.value)
                                    }
                                    dir="ltr"
                                    className={`${COMPACT_INPUT} tabular-nums`}
                                  />
                                </td>
                              )}
                              <td className="p-2">
                                <input
                                  disabled={!r.enabled}
                                  value={r.barcode}
                                  onChange={(e) =>
                                    updateRowField(r.key, 'barcode', e.target.value)
                                  }
                                  dir="ltr"
                                  className={`${COMPACT_INPUT} font-mono`}
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            /* Single Variant Quick Mode */
            <div className="space-y-5">
              <div className="max-h-56 overflow-y-auto divide-y divide-[#f5f5f7] border border-[#e5e5ea] rounded-[16px] px-4 dark:divide-[#2c2c2e] dark:border-[#2c2c2e]">
                {(item.variants?.length ?? 0) === 0 ? (
                  <div className="py-6 text-center text-[13px] text-[#86868b] dark:text-[#8e8e93]">
                    {t(locale, 'invNoVariantsYet')}
                  </div>
                ) : (
                  item.variants?.map((v) => {
                    const attrText = Object.entries(v.attributes)
                      .map(([k, val]) => `${k}: ${val}`)
                      .join(' · ');
                    return (
                      <div
                        key={v.id}
                        className="py-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                            {pickText(v.name, locale)}
                          </div>
                          <div className="text-[11.5px] text-[#6e6e73] font-mono truncate dark:text-[#a1a1a6]">
                            {v.sku}
                            {v.barcode && ` · ${v.barcode}`}
                            {attrText && ` · ${attrText}`}
                          </div>
                        </div>
                        <div className="flex items-center gap-4 shrink-0">
                          <div className="text-end tabular-nums text-[12.5px]">
                            <div className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                              {formatMoney(
                                item.unitPriceUsd + v.priceDeltaUsd,
                                currency,
                                locale,
                              )}
                            </div>
                            {item.trackInventory && (
                              <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                                {t(locale, 'onHand')}:{' '}
                                {formatNumber(v.stockOnHand, locale)}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => void onDeleteVariant(v.id)}
                            aria-label={t(locale, 'remove')}
                            className="p-1.5 text-[#86868b] hover:text-rose-600 transition-colors dark:text-[#8e8e93] dark:hover:text-rose-300"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <form
                onSubmit={handleAddSingle}
                className="pt-4 border-t border-[#e5e5ea] space-y-3 dark:border-[#2c2c2e]"
              >
                <div className="text-[12.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'invAddVariantTitle')}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    required
                    minLength={2}
                    maxLength={40}
                    pattern="[A-Za-z0-9_-]+"
                    value={varSku}
                    onChange={(e) => setVarSku(e.target.value)}
                    placeholder={t(locale, 'catalogSkuLabel')}
                    dir="ltr"
                    className={`${PILL_INPUT} font-mono`}
                  />
                  <input
                    value={varBarcode}
                    onChange={(e) => setVarBarcode(e.target.value)}
                    placeholder={t(locale, 'invBarcodeLabel')}
                    dir="ltr"
                    className={`${PILL_INPUT} font-mono`}
                  />
                </div>
                <input
                  required
                  value={varName}
                  onChange={(e) => setVarName(e.target.value)}
                  placeholder={t(locale, 'invVariantNamePh')}
                  className={PILL_INPUT}
                />
                <input
                  value={varAttrsText}
                  onChange={(e) => setVarAttrsText(e.target.value)}
                  placeholder={t(locale, 'invVariantAttrsPh')}
                  className={PILL_INPUT}
                />
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      {t(locale, 'invCostPriceLabel')} ({currency})
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={varCostInput}
                      onChange={(e) => setVarCostInput(e.target.value)}
                      dir="ltr"
                      className={`${PILL_INPUT} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      {t(locale, 'invPriceDeltaLabel')} ({currency})
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={varPriceDeltaInput}
                      onChange={(e) => setVarPriceDeltaInput(e.target.value)}
                      dir="ltr"
                      className={`${PILL_INPUT} tabular-nums`}
                    />
                  </div>
                  {item.trackInventory && (
                    <>
                      <div>
                        <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                          {t(locale, 'catalogInitialStockLabel')}
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={varInitialStock}
                          onChange={(e) => setVarInitialStock(e.target.value)}
                          dir="ltr"
                          className={`${PILL_INPUT} tabular-nums`}
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                          {t(locale, 'invTargetWarehouseLabel')}
                        </label>
                        <select
                          value={warehouseId}
                          onChange={(e) => setWarehouseId(e.target.value)}
                          className={PILL_SELECT}
                        >
                          {warehouses.map((wh) => (
                            <option key={wh.id} value={wh.id}>
                              {wh.code}
                            </option>
                          ))}
                        </select>
                      </div>
                    </>
                  )}
                </div>
                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={singleBusy || !varSku.trim() || !varName.trim()}
                    className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-60 rounded-full"
                  >
                    {singleBusy
                      ? t(locale, 'savingEllipsis')
                      : t(locale, 'invAddVariantBtn')}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>

        {/* Footer for Matrix Save */}
        {mode === 'matrix' && (
          <div className="pt-3.5 border-t border-[#d2d2d7]/60 flex flex-wrap items-center justify-between gap-3 shrink-0 dark:border-[#38383a]/60">
            <p className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
              {t(locale, 'invMatrixStorefrontSyncHint')}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-[13px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e8e8ed] rounded-full dark:text-[#f5f5f7] dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
              >
                {t(locale, 'close')}
              </button>
              <button
                type="button"
                disabled={savingMatrix || rows.length === 0}
                onClick={() => void handleSaveMatrix()}
                className="px-5 py-2 text-[13px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] disabled:opacity-55 rounded-full"
              >
                {savingMatrix
                  ? t(locale, 'savingEllipsis')
                  : t(locale, 'invMatrixSaveBtn')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
