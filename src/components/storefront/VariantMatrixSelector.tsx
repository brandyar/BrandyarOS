import { useMemo } from 'react';
import { formatMoney, formatNumber, pickText } from '../../lib/format';
import { t } from '../../lib/i18n';
import type {
  CurrencyCode,
  Locale,
  PublicStorefrontProduct,
} from '../../types/os';

interface StorefrontThemeTokens {
  surfaceBg: string;
  subtleSurfaceBg: string;
  textPrimary: string;
  textMuted: string;
  borderColor: string;
  cardRadiusClass: string;
}

interface VariantMatrixSelectorProps {
  product: PublicStorefrontProduct;
  selectedVariantId: string;
  onSelectVariant: (variantId: string) => void;
  locale: Locale;
  currency: CurrencyCode;
  accent: string;
  btnRadius: string;
  theme: StorefrontThemeTokens;
  compact?: boolean;
}

export function VariantMatrixSelector({
  product,
  selectedVariantId,
  onSelectVariant,
  locale,
  currency,
  accent,
  btnRadius,
  theme,
  compact = false,
}: VariantMatrixSelectorProps) {
  const isTracked = product.trackInventory && product.itemType !== 'SERVICE';

  const axes = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const v of product.variants) {
      for (const [rawKey, rawVal] of Object.entries(v.attributes ?? {})) {
        const k = rawKey.trim();
        const val = String(rawVal ?? '').trim();
        if (!k || !val) continue;
        if (!map.has(k)) map.set(k, new Set<string>());
        map.get(k)!.add(val);
      }
    }
    return Array.from(map.entries()).map(([name, set]) => ({
      name,
      values: Array.from(set),
    }));
  }, [product.variants]);

  const chosenVariant = useMemo(
    () =>
      product.variants.find((v) => v.id === selectedVariantId) ??
      product.variants.find((v) => !isTracked || v.availableStock > 0) ??
      product.variants[0],
    [product.variants, selectedVariantId, isTracked],
  );

  // Use structured attribute matrix selector whenever variants carry attributes
  const hasMatrixAttributes = axes.length > 0;

  if (!hasMatrixAttributes) {
    return (
      <div className="space-y-2">
        <div className="text-[12px] font-medium" style={{ color: theme.textMuted }}>
          {t(locale, 'storeChooseVariantPrompt')}
        </div>
        <div className={compact ? 'space-y-2 max-h-[260px] overflow-y-auto' : 'flex flex-wrap gap-2'}>
          {product.variants.map((v) => {
            const active = chosenVariant?.id === v.id;
            const disabled = isTracked && v.availableStock <= 0;
            if (compact) {
              return (
                <button
                  key={v.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => onSelectVariant(v.id)}
                  className={`w-full p-3 text-start border flex items-center justify-between gap-3 disabled:opacity-45 ${theme.cardRadiusClass}`}
                  style={{
                    borderColor: active ? accent : theme.borderColor,
                    backgroundColor: active ? `${accent}12` : theme.surfaceBg,
                    color: theme.textPrimary,
                  }}
                >
                  <div>
                    <div className="text-[13px] font-semibold">
                      {pickText(v.name, locale)}
                    </div>
                    <div className="text-[11px] font-mono mt-0.5" style={{ color: theme.textMuted }}>
                      {v.sku}
                      {isTracked
                        ? ` · ${
                            disabled
                              ? t(locale, 'storeOutOfStock')
                              : `${formatNumber(v.availableStock, locale)} ${t(locale, 'storeUnitsLeft')}`
                          }`
                        : ''}
                    </div>
                  </div>
                  <div className="text-[13.5px] font-semibold tabular-nums">
                    {formatMoney(v.priceUsd, currency, locale)}
                  </div>
                </button>
              );
            }
            return (
              <button
                key={v.id}
                type="button"
                disabled={disabled}
                onClick={() => onSelectVariant(v.id)}
                className={`h-10 px-4 text-[13px] font-medium border disabled:opacity-40 transition-colors ${btnRadius}`}
                style={{
                  borderColor: active ? accent : theme.borderColor,
                  backgroundColor: active ? `${accent}18` : theme.surfaceBg,
                  color: theme.textPrimary,
                }}
              >
                {pickText(v.name, locale)}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const currentAttrs = chosenVariant?.attributes ?? {};

  const pickBestVariantForAxisValue = (axisName: string, axisValue: string) => {
    const desired = { ...currentAttrs, [axisName]: axisValue };

    // 1. Exact combination match across all axes
    const exactMatch = product.variants.find((v) =>
      axes.every((ax) => {
        const want = desired[ax.name];
        if (!want) return true;
        return (v.attributes?.[ax.name] ?? '') === want;
      }),
    );
    if (exactMatch && (!isTracked || exactMatch.availableStock > 0)) {
      onSelectVariant(exactMatch.id);
      return;
    }

    // 2. Otherwise pick the best available variant with axisName === axisValue
    const candidates = product.variants.filter(
      (v) => (v.attributes?.[axisName] ?? '') === axisValue,
    );
    if (candidates.length === 0) return;

    const scoreVariant = (v: PublicStorefrontProduct['variants'][number]) => {
      let score = !isTracked || v.availableStock > 0 ? 100 : 0;
      for (const ax of axes) {
        if (ax.name === axisName) continue;
        if (v.attributes?.[ax.name] === currentAttrs[ax.name]) {
          score += 10;
        }
      }
      return score;
    };

    const best = [...candidates].sort((a, b) => scoreVariant(b) - scoreVariant(a))[0];
    if (best) {
      onSelectVariant(best.id);
    }
  };

  return (
    <div className="space-y-3.5">
      {axes.map((axis) => {
        const selectedVal = currentAttrs[axis.name] ?? '';
        return (
          <div key={axis.name} className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <span className="font-medium" style={{ color: theme.textMuted }}>
                {axis.name}:{' '}
                <strong style={{ color: theme.textPrimary }}>
                  {selectedVal || '—'}
                </strong>
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {axis.values.map((val) => {
                const isSelected = selectedVal === val;

                // Does exact combo with current other axis selections exist & have stock?
                const exactCombo = product.variants.find((v) =>
                  axes.every((ax) => {
                    const targetVal = ax.name === axis.name ? val : currentAttrs[ax.name];
                    if (!targetVal) return true;
                    return (v.attributes?.[ax.name] ?? '') === targetVal;
                  }),
                );
                const exactInStock = Boolean(
                  exactCombo && (!isTracked || exactCombo.availableStock > 0),
                );

                // Does ANY variant with this option value have stock?
                const anyInStock = product.variants.some(
                  (v) =>
                    (v.attributes?.[axis.name] ?? '') === val &&
                    (!isTracked || v.availableStock > 0),
                );

                const fullyDisabled = !anyInStock;

                return (
                  <button
                    key={val}
                    type="button"
                    disabled={fullyDisabled}
                    onClick={() => pickBestVariantForAxisValue(axis.name, val)}
                    className={`h-9.5 px-3.5 text-[12.5px] font-medium border transition-all disabled:opacity-35 disabled:line-through ${btnRadius}`}
                    style={{
                      borderColor: isSelected ? accent : theme.borderColor,
                      borderStyle: !isSelected && !exactInStock && !fullyDisabled ? 'dashed' : 'solid',
                      backgroundColor: isSelected
                        ? `${accent}18`
                        : theme.surfaceBg,
                      color: theme.textPrimary,
                      opacity: !isSelected && !exactInStock && !fullyDisabled ? 0.65 : undefined,
                    }}
                  >
                    {val}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}

      {/* Selected Combination Live Summary */}
      {chosenVariant && (
        <div
          className={`px-3.5 py-2.5 border flex flex-wrap items-center justify-between gap-2 text-[12px] ${theme.cardRadiusClass}`}
          style={{
            borderColor: theme.borderColor,
            backgroundColor: theme.subtleSurfaceBg,
          }}
        >
          <div className="min-w-0">
            <span className="font-semibold" style={{ color: theme.textPrimary }}>
              {pickText(chosenVariant.name, locale)}
            </span>
            <span
              className="mx-1.5 font-mono text-[11px]"
              dir="ltr"
              style={{ color: theme.textMuted }}
            >
              ({chosenVariant.sku})
            </span>
          </div>
          <div className="flex items-center gap-2.5 tabular-nums">
            <span className="font-semibold" style={{ color: theme.textPrimary }}>
              {formatMoney(chosenVariant.priceUsd, currency, locale)}
            </span>
            {isTracked && (
              <span
                className="text-[11.5px] font-medium"
                style={{
                  color: chosenVariant.availableStock > 0 ? '#15803d' : '#be123c',
                }}
              >
                {chosenVariant.availableStock > 0
                  ? `${formatNumber(chosenVariant.availableStock, locale)} ${t(locale, 'storeUnitsLeft')}`
                  : t(locale, 'storeOutOfStock')}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
