import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  ExternalLink,
  Globe,
  Mail,
  MapPin,
  Minus,
  Package,
  Phone,
  Plus,
  Search,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import heroB2bImg from '../../assets/images/store_hero_b2b_1796811814377.jpg';
import heroMinimalImg from '../../assets/images/store_hero_minimal_1796811813965.jpg';
import heroRetailImg from '../../assets/images/store_hero_retail_1796811814252.jpg';
import { formatMoney, pickText } from '../../lib/format';
import { t } from '../../lib/i18n';
import {
  getButtonRadiusClass,
  sanitizeSafeUrl,
  STORE_THEMES,
} from '../../lib/storefrontThemes';
import type {
  CurrencyCode,
  Locale,
  PaymentGatewayProvider,
  PublicPaymentMethod,
  PublicStoreCheckoutResult,
  PublicStorefrontProduct,
  PublicStoreLeadForm,
  StoreConfig,
  StorePage,
  StoreSectionBlock,
  StoreShippingMethod,
} from '../../types/os';

const HERO_IMAGE_BY_KEY: Record<'minimal' | 'retail' | 'b2b', string> = {
  minimal: heroMinimalImg,
  retail: heroRetailImg,
  b2b: heroB2bImg,
};

interface CartEntry {
  key: string;
  itemId: string;
  variantId?: string;
  nameFa: string;
  nameEn: string;
  variantNameFa?: string;
  variantNameEn?: string;
  sku: string;
  unitPriceUsd: number;
  maxStock: number;
  trackInventory: boolean;
  qty: number;
}

export interface StorefrontCheckoutPayload {
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  companyName?: string;
  shippingAddress?: string;
  note?: string;
  shippingMethodId?: string;
  paymentMethod?: 'cod' | PaymentGatewayProvider;
  items: Array<{ itemId: string; variantId?: string | null; qty: number }>;
}

export interface StorefrontInquiryPayload {
  formSlug?: string;
  name: string;
  company?: string;
  email?: string;
  phone: string;
  notes?: string;
}

interface StorefrontRendererProps {
  store: StoreConfig;
  sections: StoreSectionBlock[];
  pages?: StorePage[];
  activePageSlug?: string;
  onSelectPage?: (slug: string) => void;
  leadForms?: PublicStoreLeadForm[];
  shippingMethods?: StoreShippingMethod[];
  paymentMethods?: PublicPaymentMethod[];
  categories: Array<{
    id: string;
    name: { fa: string; en: string };
    slug: string;
    productCount: number;
  }>;
  products: PublicStorefrontProduct[];
  locale: Locale;
  currency: CurrencyCode;
  previewMode?: boolean;
  onLocaleChange?: (next: Locale) => void;
  onCheckout?: (payload: StorefrontCheckoutPayload) => Promise<PublicStoreCheckoutResult>;
  onSubmitLeadInquiry?: (payload: StorefrontInquiryPayload) => Promise<void>;
  onOpenPortalToken?: (token: string) => void;
  onOpenPaymentUrl?: (url: string) => void;
}

function getStr(settings: Record<string, unknown>, key: string, fallback = ''): string {
  const val = settings[key];
  return typeof val === 'string' ? val : fallback;
}

function pickSettingText(
  settings: Record<string, unknown>,
  baseKey: string,
  locale: Locale,
  fallback = '',
): string {
  const fa = getStr(settings, `${baseKey}Fa`);
  const en = getStr(settings, `${baseKey}En`);
  if (locale === 'fa') return fa || en || fallback;
  return en || fa || fallback;
}

export function StorefrontRenderer({
  store,
  sections,
  pages = [],
  activePageSlug = 'home',
  onSelectPage,
  leadForms = [],
  shippingMethods = [],
  paymentMethods = [],
  categories,
  products,
  locale,
  currency,
  previewMode = false,
  onLocaleChange,
  onCheckout,
  onSubmitLeadInquiry,
  onOpenPortalToken,
  onOpenPaymentUrl,
}: StorefrontRendererProps) {
  const theme = STORE_THEMES[store.themeId] ?? STORE_THEMES.minimal_apple;
  const accent = store.accentColor || theme.defaultAccent;
  const btnRadius = getButtonRadiusClass(store.buttonStyle || theme.defaultButtonStyle);
  const isRtl = locale === 'fa';
  const ForwardArrow = isRtl ? ArrowLeft : ArrowRight;

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [variantModalProduct, setVariantModalProduct] =
    useState<PublicStorefrontProduct | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [openFaqIndex, setOpenFaqIndex] = useState<Record<string, number | null>>({});

  // Embedded LeadFormBlock state per section ID
  const [leadDrafts, setLeadDrafts] = useState<
    Record<
      string,
      {
        name: string;
        phone: string;
        email: string;
        company: string;
        notes: string;
        submitting?: boolean;
        submitted?: boolean;
        error?: string | null;
      }
    >
  >({});

  // Checkout state
  const [checkoutStep, setCheckoutStep] = useState<'cart' | 'form' | 'done'>('cart');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [orderNote, setOrderNote] = useState('');
  const [selectedShippingId, setSelectedShippingId] = useState<string>('');
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<
    'cod' | PaymentGatewayProvider
  >('cod');
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [checkoutResult, setCheckoutResult] = useState<PublicStoreCheckoutResult | null>(
    null,
  );
  const [justAddedKey, setJustAddedKey] = useState<string | null>(null);

  const navPages = useMemo(
    () => pages.filter((p) => p.published && p.showInNav).slice(0, 5),
    [pages],
  );

  const effectiveShippingMethods = useMemo(
    () => shippingMethods.filter((m) => m.enabled),
    [shippingMethods],
  );

  const effectivePaymentMethods = useMemo<PublicPaymentMethod[]>(() => {
    if (paymentMethods.length > 0) return paymentMethods;
    return [
      {
        id: 'cod',
        provider: 'cod',
        labelFa: 'پرداخت در محل / حواله بانکی',
        labelEn: 'Pay on Delivery / Bank Transfer',
      },
    ];
  }, [paymentMethods]);

  useEffect(() => {
    if (
      effectiveShippingMethods.length > 0 &&
      !effectiveShippingMethods.some((m) => m.id === selectedShippingId)
    ) {
      setSelectedShippingId(effectiveShippingMethods[0].id);
    }
  }, [effectiveShippingMethods, selectedShippingId]);

  useEffect(() => {
    if (
      effectivePaymentMethods.length > 0 &&
      !effectivePaymentMethods.some((m) => m.provider === selectedPaymentMethod)
    ) {
      setSelectedPaymentMethod(effectivePaymentMethods[0].provider);
    }
  }, [effectivePaymentMethods, selectedPaymentMethod]);

  const visibleSections = useMemo(
    () => sections.filter((s) => s.visible),
    [sections],
  );

  const cartCount = useMemo(
    () => cart.reduce((sum, entry) => sum + entry.qty, 0),
    [cart],
  );

  const cartSubtotalUsd = useMemo(
    () => cart.reduce((sum, entry) => sum + entry.unitPriceUsd * entry.qty, 0),
    [cart],
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((prod) => {
      if (selectedCategoryId !== 'all' && prod.categoryId !== selectedCategoryId) {
        return false;
      }
      if (!q) return true;
      return (
        prod.name.fa.toLowerCase().includes(q) ||
        prod.name.en.toLowerCase().includes(q) ||
        prod.sku.toLowerCase().includes(q) ||
        (prod.storeDescription?.fa ?? '').toLowerCase().includes(q) ||
        (prod.storeDescription?.en ?? '').toLowerCase().includes(q)
      );
    });
  }, [products, searchQuery, selectedCategoryId]);

  const addToCart = (
    product: PublicStorefrontProduct,
    variant?: PublicStorefrontProduct['variants'][number],
  ) => {
    const isTracked = product.trackInventory && product.itemType !== 'SERVICE';
    const maxStock = isTracked
      ? variant
        ? variant.availableStock
        : product.availableStock
      : 9999;
    if (isTracked && maxStock <= 0) return;

    const key = variant ? `${product.id}::${variant.id}` : product.id;
    setCart((prev) => {
      const idx = prev.findIndex((e) => e.key === key);
      if (idx >= 0) {
        const current = prev[idx];
        const nextQty = Math.min(current.qty + 1, maxStock);
        return prev.map((e, i) => (i === idx ? { ...e, qty: nextQty } : e));
      }
      return [
        ...prev,
        {
          key,
          itemId: product.id,
          variantId: variant?.id,
          nameFa: product.name.fa,
          nameEn: product.name.en,
          variantNameFa: variant?.name.fa,
          variantNameEn: variant?.name.en,
          sku: variant?.sku ?? product.sku,
          unitPriceUsd: variant ? variant.priceUsd : product.unitPriceUsd,
          maxStock,
          trackInventory: isTracked,
          qty: 1,
        },
      ];
    });
    setJustAddedKey(key);
    window.setTimeout(() => {
      setJustAddedKey((curr) => (curr === key ? null : curr));
    }, 1100);
  };

  const handleProductPrimaryAction = (product: PublicStorefrontProduct) => {
    if (product.hasVariants && product.variants.length > 0) {
      setVariantModalProduct(product);
      const firstAvail =
        product.variants.find((v) => !product.trackInventory || v.availableStock > 0) ??
        product.variants[0];
      setSelectedVariantId(firstAvail?.id ?? '');
      return;
    }
    addToCart(product);
  };

  const updateCartQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.key !== key) return item;
          const next = item.qty + delta;
          if (next <= 0) return null;
          return { ...item, qty: Math.min(next, item.maxStock) };
        })
        .filter((x): x is CartEntry => Boolean(x)),
    );
  };

  const removeCartItem = (key: string) => {
    setCart((prev) => prev.filter((i) => i.key !== key));
  };

  const activeShippingMethod = useMemo(
    () =>
      effectiveShippingMethods.find((m) => m.id === selectedShippingId) ??
      effectiveShippingMethods[0] ??
      null,
    [effectiveShippingMethods, selectedShippingId],
  );

  const estimatedShippingUsd = useMemo(() => {
    if (!activeShippingMethod) return 0;
    if (
      activeShippingMethod.freeOverUsd &&
      activeShippingMethod.freeOverUsd > 0 &&
      cartSubtotalUsd >= activeShippingMethod.freeOverUsd
    ) {
      return 0;
    }
    return activeShippingMethod.feeUsd;
  }, [activeShippingMethod, cartSubtotalUsd]);

  const handleSubmitCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError(null);
    if (cart.length === 0) return;

    if (previewMode || !onCheckout) {
      setCheckoutResult({
        orderNumber: 'SO-WEB-PREVIEW',
        orderId: 'preview',
        subtotalUsd: cartSubtotalUsd,
        shippingUsd: estimatedShippingUsd,
        taxUsd: 0,
        totalUsd: cartSubtotalUsd + estimatedShippingUsd,
        portalToken: 'preview',
        portalUrl: '',
        customerName:
          customerName.trim() || (locale === 'fa' ? 'مشتری آزمایشی' : 'Demo Customer'),
        paymentRequired: selectedPaymentMethod !== 'cod',
        paymentProvider: selectedPaymentMethod,
      });
      setCheckoutStep('done');
      setCart([]);
      return;
    }

    setSubmitting(true);
    try {
      const res = await onCheckout({
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim() || undefined,
        companyName: companyName.trim() || undefined,
        shippingAddress: shippingAddress.trim() || undefined,
        note: orderNote.trim() || undefined,
        shippingMethodId: activeShippingMethod?.id,
        paymentMethod: selectedPaymentMethod,
        items: cart.map((entry) => ({
          itemId: entry.itemId,
          variantId: entry.variantId ?? null,
          qty: entry.qty,
        })),
      });
      setCheckoutResult(res);
      setCheckoutStep('done');
      setCart([]);
    } catch (err) {
      setCheckoutError(
        err instanceof Error ? err.message : t(locale, 'storeCheckoutError'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const scrollToCatalog = () => {
    const el = document.getElementById('storefront-catalog-section');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const brandName = pickText(store.brandName, locale);
  const tagline = pickText(store.tagline, locale);
  const announcementText = pickText(store.announcement, locale).trim();
  const safeLogoUrl = sanitizeSafeUrl(store.logoUrl);

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="@container relative min-h-full w-full max-w-full overflow-x-clip flex flex-col"
      style={{
        backgroundColor: theme.canvasBg,
        color: theme.textPrimary,
      }}
    >
      {/* Slim Optional Announcement Bar (<=36px) */}
      {announcementText && (
        <div
          className="min-h-[36px] px-3 py-1.5 flex items-center justify-center text-[11px] @xl:text-[12px] font-medium tracking-tight text-white text-center"
          style={{ backgroundColor: accent }}
        >
          <span className="truncate max-w-full">{announcementText}</span>
        </div>
      )}

      {/* 3-Zone Top Bar Contract (<=72px) */}
      <header
        className="sticky top-0 z-30 h-[64px] @2xl:h-[68px] border-b backdrop-blur-md"
        style={{
          backgroundColor: `${theme.canvasBg}eb`,
          borderColor: theme.borderColor,
        }}
      >
        <div className="max-w-[1280px] h-full mx-auto px-3.5 @xl:px-6 @4xl:px-10 flex items-center justify-between gap-2.5 @2xl:gap-4">
          {/* Zone 1: Brand Identity */}
          <div className="flex items-center gap-2.5 @xl:gap-3 min-w-0 flex-1 @3xl:flex-initial">
            {safeLogoUrl ? (
              <img
                src={safeLogoUrl}
                alt={brandName}
                className="w-8 h-8 @xl:w-9 @xl:h-9 rounded-[10px] object-cover border shrink-0"
                style={{ borderColor: theme.borderColor }}
              />
            ) : (
              <div
                className="w-8 h-8 @xl:w-9 @xl:h-9 rounded-[10px] flex items-center justify-center text-white text-[14px] @xl:text-[15px] font-semibold shrink-0"
                style={{ backgroundColor: accent }}
              >
                {brandName.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-[14px] @xl:text-[15px] font-semibold tracking-tight truncate">
                {brandName}
              </div>
              {tagline && (
                <div
                  className="text-[11px] truncate hidden @2xl:block max-w-[220px]"
                  style={{ color: theme.textMuted }}
                >
                  {tagline}
                </div>
              )}
            </div>
          </div>

          {/* Zone 2: Multi-Page Nav Links OR Focused Search Input */}
          {navPages.length > 1 && onSelectPage ? (
            <nav className="hidden @2xl:flex items-center gap-6 overflow-x-auto">
              {navPages.map((pg) => {
                const isCurrent = pg.slug === activePageSlug || (pg.isHome && activePageSlug === 'home');
                return (
                  <button
                    key={pg.id}
                    type="button"
                    onClick={() => onSelectPage(pg.slug)}
                    className={`text-[13px] font-medium whitespace-nowrap shrink-0 pb-0.5 transition-colors border-b-2 ${
                      isCurrent ? 'opacity-100' : 'opacity-70 hover:opacity-100 border-transparent'
                    }`}
                    style={{
                      color: isCurrent ? theme.textPrimary : theme.textMuted,
                      borderColor: isCurrent ? accent : 'transparent',
                    }}
                  >
                    {pickText(pg.title, locale)}
                  </button>
                );
              })}
            </nav>
          ) : (
            <div className="hidden @3xl:flex items-center flex-1 max-w-[420px]">
              <div className="relative w-full">
                <Search
                  className={`w-4 h-4 absolute top-1/2 -translate-y-1/2 ${
                    isRtl ? 'right-3.5' : 'left-3.5'
                  }`}
                  style={{ color: theme.textMuted }}
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onFocus={() => {
                    if (searchQuery) scrollToCatalog();
                  }}
                  placeholder={t(locale, 'storeSearchPlaceholder')}
                  className={`w-full h-10 text-[13px] border outline-none transition-colors ${btnRadius} ${
                    isRtl ? 'pr-10 pl-4' : 'pl-10 pr-4'
                  }`}
                  style={{
                    backgroundColor: theme.subtleSurfaceBg,
                    borderColor: theme.borderColor,
                    color: theme.textPrimary,
                  }}
                />
              </div>
            </div>
          )}

          {/* Zone 3: Primary Utilities (Language + Cart) */}
          <div className="flex items-center gap-1.5 @xl:gap-2 shrink-0">
            {onLocaleChange && (
              <button
                type="button"
                onClick={() => onLocaleChange(locale === 'fa' ? 'en' : 'fa')}
                className={`h-9 @xl:h-10 px-2.5 @xl:px-3 text-[12px] font-medium border flex items-center gap-1.5 transition-colors hover:opacity-80 ${btnRadius}`}
                style={{
                  borderColor: theme.borderColor,
                  color: theme.textPrimary,
                  backgroundColor: theme.surfaceBg,
                }}
                title={locale === 'fa' ? 'English' : 'فارسی'}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>{locale === 'fa' ? 'EN' : 'فا'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setCheckoutStep('cart');
                setCartOpen(true);
              }}
              className={`h-9 @xl:h-10 px-3 @xl:px-4 text-[12px] @xl:text-[13px] font-medium text-white flex items-center gap-1.5 @xl:gap-2 transition-opacity hover:opacity-90 ${btnRadius}`}
              style={{ backgroundColor: accent }}
            >
              <ShoppingBag className="w-4 h-4 shrink-0" />
              <span className="hidden @lg:inline">{t(locale, 'storeCart')}</span>
              {cartCount > 0 && (
                <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-white/20 text-[11px] font-semibold flex items-center justify-center tabular-nums">
                  {cartCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Multi-Page Navigation Strip */}
      {navPages.length > 1 && onSelectPage && (
        <nav
          className="@2xl:hidden border-b px-3.5 py-2 flex items-center gap-4 overflow-x-auto"
          style={{
            backgroundColor: theme.canvasBg,
            borderColor: theme.borderColor,
          }}
        >
          {navPages.map((pg) => {
            const isCurrent = pg.slug === activePageSlug || (pg.isHome && activePageSlug === 'home');
            return (
              <button
                key={pg.id}
                type="button"
                onClick={() => onSelectPage(pg.slug)}
                className="text-[12px] font-medium whitespace-nowrap shrink-0 pb-0.5 border-b-2 transition-colors"
                style={{
                  color: isCurrent ? theme.textPrimary : theme.textMuted,
                  borderColor: isCurrent ? accent : 'transparent',
                }}
              >
                {pickText(pg.title, locale)}
              </button>
            );
          })}
        </nav>
      )}

      {/* Modular Section Blocks */}
      <main className="flex-1">
        {visibleSections.map((section) => {
          const s = section.settings ?? {};

          // 1. HERO SECTION
          if (section.type === 'hero') {
            const headline = pickSettingText(s, 'headline', locale, brandName);
            const subtitle = pickSettingText(s, 'subtitle', locale, tagline);
            const ctaLabel = pickSettingText(
              s,
              'ctaLabel',
              locale,
              t(locale, 'storeBrowseProducts'),
            );
            const customImg = sanitizeSafeUrl(getStr(s, 'imageUrl'));
            const heroImg = customImg || HERO_IMAGE_BY_KEY[theme.defaultHeroImageKey];

            if (theme.heroLayout === 'editorial') {
              return (
                <section key={section.id} className="relative overflow-hidden">
                  <div className="relative min-h-[320px] @2xl:min-h-[440px] @4xl:min-h-[500px] flex items-end">
                    <img
                      src={heroImg}
                      alt={headline}
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-black/15" />
                    <div className="relative z-10 max-w-[1280px] w-full mx-auto px-4 @xl:px-6 @4xl:px-10 py-10 @2xl:py-16 @4xl:py-20 text-white">
                      <p className="text-[11px] uppercase tracking-[0.18em] text-white/75 mb-2.5">
                        {brandName}
                      </p>
                      <h1 className="text-[24px] @xl:text-[34px] @4xl:text-[46px] font-semibold tracking-tight leading-[1.16] max-w-2xl">
                        {headline}
                      </h1>
                      {subtitle && (
                        <p className="mt-3 text-[13px] @xl:text-[15px] @4xl:text-[17px] text-white/85 max-w-xl leading-relaxed">
                          {subtitle}
                        </p>
                      )}
                      <div className="mt-6 flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={scrollToCatalog}
                          className={`h-10 @xl:h-11 px-5 @xl:px-6 text-[13px] @xl:text-[14px] font-medium bg-white text-[#1c1917] inline-flex items-center gap-2 transition-transform hover:scale-[1.01] ${btnRadius}`}
                        >
                          <span>{ctaLabel}</span>
                          <ForwardArrow className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </section>
              );
            }

            if (theme.heroLayout === 'compact') {
              return (
                <section
                  key={section.id}
                  className="border-b"
                  style={{
                    backgroundColor: theme.surfaceBg,
                    borderColor: theme.borderColor,
                  }}
                >
                  <div className="max-w-[1280px] mx-auto px-4 @xl:px-6 @4xl:px-10 py-8 @3xl:py-12 grid grid-cols-1 @3xl:grid-cols-12 gap-6 @3xl:gap-8 items-center">
                    <div className="@3xl:col-span-7">
                      <p
                        className="text-[11px] font-semibold uppercase tracking-[0.14em] mb-2"
                        style={{ color: accent }}
                      >
                        {t(locale, 'storeDirectSupplyLabel')}
                      </p>
                      <h1 className="text-[22px] @xl:text-[30px] @4xl:text-[38px] font-semibold tracking-tight leading-[1.2]">
                        {headline}
                      </h1>
                      {subtitle && (
                        <p
                          className="mt-3 text-[13px] @xl:text-[15px] leading-relaxed max-w-xl"
                          style={{ color: theme.textMuted }}
                        >
                          {subtitle}
                        </p>
                      )}
                      <div className="mt-5 flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={scrollToCatalog}
                          className={`h-10 px-5 text-[13px] font-medium text-white inline-flex items-center gap-2 ${btnRadius}`}
                          style={{ backgroundColor: accent }}
                        >
                          <span>{ctaLabel}</span>
                          <ForwardArrow className="w-4 h-4" />
                        </button>
                        <span
                          className="text-[12px] tabular-nums"
                          style={{ color: theme.textMuted }}
                        >
                          {products.length} {t(locale, 'storeAvailableSkus')}
                        </span>
                      </div>
                    </div>
                    <div className="@3xl:col-span-5">
                      <div
                        className={`overflow-hidden border aspect-[16/10] ${theme.cardRadiusClass}`}
                        style={{ borderColor: theme.borderColor }}
                      >
                        <img
                          src={heroImg}
                          alt={headline}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    </div>
                  </div>
                </section>
              );
            }

            // Minimal Apple split hero
            return (
              <section key={section.id} className="py-8 @2xl:py-14 @4xl:py-20">
                <div className="max-w-[1280px] mx-auto px-4 @xl:px-6 @4xl:px-10 grid grid-cols-1 @3xl:grid-cols-12 gap-7 @3xl:gap-10 items-center">
                  <div className="@3xl:col-span-6 space-y-4">
                    <p
                      className="text-[12px] font-medium tracking-wide"
                      style={{ color: accent }}
                    >
                      {brandName}
                    </p>
                    <h1 className="text-[24px] @xl:text-[34px] @4xl:text-[44px] font-semibold tracking-tight leading-[1.16]">
                      {headline}
                    </h1>
                    {subtitle && (
                      <p
                        className="text-[14px] @xl:text-[16px] leading-relaxed max-w-lg"
                        style={{ color: theme.textMuted }}
                      >
                        {subtitle}
                      </p>
                    )}
                    <div className="pt-1 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={scrollToCatalog}
                        className={`h-10 @xl:h-11 px-5 @xl:px-6 text-[13px] @xl:text-[14px] font-medium text-white inline-flex items-center gap-2 transition-opacity hover:opacity-90 ${btnRadius}`}
                        style={{ backgroundColor: accent }}
                      >
                        <span>{ctaLabel}</span>
                        <ForwardArrow className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="@3xl:col-span-6">
                    <div
                      className={`overflow-hidden aspect-[4/3] border ${theme.cardRadiusClass}`}
                      style={{
                        borderColor: theme.borderColor,
                        backgroundColor: theme.surfaceBg,
                      }}
                    >
                      <img
                        src={heroImg}
                        alt={headline}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </div>
                </div>
              </section>
            );
          }

          // 2. CATEGORIES SECTION
          if (section.type === 'categories') {
            if (categories.length === 0) return null;
            const title = pickSettingText(
              s,
              'title',
              locale,
              t(locale, 'storeCategoriesTitle'),
            );
            return (
              <section key={section.id} className="py-8 @2xl:py-10">
                <div className="max-w-[1280px] mx-auto px-4 @xl:px-6 @4xl:px-10">
                  <div className="flex items-end justify-between mb-5">
                    <h2 className="text-[19px] @xl:text-[22px] font-semibold tracking-tight">
                      {title}
                    </h2>
                  </div>
                  <div className="grid grid-cols-2 @xl:grid-cols-3 @4xl:grid-cols-5 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCategoryId('all');
                        scrollToCatalog();
                      }}
                      className={`p-4 text-start border transition-colors ${theme.cardRadiusClass}`}
                      style={{
                        backgroundColor:
                          selectedCategoryId === 'all' ? accent : theme.surfaceBg,
                        borderColor:
                          selectedCategoryId === 'all' ? accent : theme.borderColor,
                        color:
                          selectedCategoryId === 'all' ? '#ffffff' : theme.textPrimary,
                      }}
                    >
                      <div className="text-[14px] font-semibold">
                        {t(locale, 'storeAllCategories')}
                      </div>
                      <div className="text-[12px] opacity-75 mt-1 tabular-nums">
                        {products.length} {t(locale, 'storeProductsCountUnit')}
                      </div>
                    </button>
                    {categories.map((cat) => {
                      const active = selectedCategoryId === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => {
                            setSelectedCategoryId(cat.id);
                            scrollToCatalog();
                          }}
                          className={`p-4 text-start border transition-colors ${theme.cardRadiusClass}`}
                          style={{
                            backgroundColor: active ? accent : theme.surfaceBg,
                            borderColor: active ? accent : theme.borderColor,
                            color: active ? '#ffffff' : theme.textPrimary,
                          }}
                        >
                          <div className="text-[14px] font-semibold truncate">
                            {pickText(cat.name, locale)}
                          </div>
                          <div className="text-[12px] opacity-75 mt-1 tabular-nums">
                            {cat.productCount} {t(locale, 'storeProductsCountUnit')}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>
            );
          }

          // 3. FEATURED / CATALOG PRODUCTS SECTION
          if (section.type === 'featured_products') {
            const title = pickSettingText(
              s,
              'title',
              locale,
              t(locale, 'storeCatalogTitle'),
            );
            const subtitle = pickSettingText(s, 'subtitle', locale, '');
            const showFeaturedFirst = s.showFeaturedFirst !== false;
            const orderedProducts = showFeaturedFirst
              ? [...filteredProducts].sort(
                  (a, b) => Number(b.isFeatured) - Number(a.isFeatured),
                )
              : filteredProducts;

            return (
              <section
                id="storefront-catalog-section"
                key={section.id}
                className="py-10 @2xl:py-14"
              >
                <div className="max-w-[1280px] mx-auto px-4 @xl:px-6 @4xl:px-10">
                  <div className="flex flex-col @3xl:flex-row @3xl:items-end justify-between gap-4 mb-6 @2xl:mb-8">
                    <div className="min-w-0">
                      <h2 className="text-[20px] @xl:text-[26px] font-semibold tracking-tight">
                        {title}
                      </h2>
                      {subtitle && (
                        <p
                          className="text-[13px] @xl:text-[14px] mt-1.5 max-w-2xl"
                          style={{ color: theme.textMuted }}
                        >
                          {subtitle}
                        </p>
                      )}
                    </div>

                    {/* Mobile Search + Category Selector */}
                    <div className="flex flex-col @xl:flex-row @xl:items-center gap-2.5 w-full @3xl:w-auto min-w-0">
                      <div className="relative @3xl:hidden w-full">
                        <Search
                          className={`w-4 h-4 absolute top-1/2 -translate-y-1/2 ${
                            isRtl ? 'right-3' : 'left-3'
                          }`}
                          style={{ color: theme.textMuted }}
                        />
                        <input
                          type="search"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder={t(locale, 'storeSearchPlaceholder')}
                          className={`w-full h-9 text-[13px] border outline-none ${btnRadius} ${
                            isRtl ? 'pr-9 pl-3' : 'pl-9 pr-3'
                          }`}
                          style={{
                            backgroundColor: theme.surfaceBg,
                            borderColor: theme.borderColor,
                          }}
                        />
                      </div>

                      {categories.length > 0 && (
                        <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-1">
                          <button
                            type="button"
                            onClick={() => setSelectedCategoryId('all')}
                            className={`h-8 px-3 text-[12px] font-medium border whitespace-nowrap transition-colors ${btnRadius}`}
                            style={{
                              backgroundColor:
                                selectedCategoryId === 'all' ? accent : 'transparent',
                              borderColor:
                                selectedCategoryId === 'all' ? accent : theme.borderColor,
                              color:
                                selectedCategoryId === 'all'
                                  ? '#ffffff'
                                  : theme.textPrimary,
                            }}
                          >
                            {t(locale, 'storeAllCategories')}
                          </button>
                          {categories.map((cat) => {
                            const active = selectedCategoryId === cat.id;
                            return (
                              <button
                                key={cat.id}
                                type="button"
                                onClick={() => setSelectedCategoryId(cat.id)}
                                className={`h-8 px-3 text-[12px] font-medium border whitespace-nowrap transition-colors ${btnRadius}`}
                                style={{
                                  backgroundColor: active ? accent : 'transparent',
                                  borderColor: active ? accent : theme.borderColor,
                                  color: active ? '#ffffff' : theme.textPrimary,
                                }}
                              >
                                {pickText(cat.name, locale)}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  {orderedProducts.length === 0 ? (
                    <div
                      className={`p-12 text-center border ${theme.cardRadiusClass}`}
                      style={{
                        backgroundColor: theme.surfaceBg,
                        borderColor: theme.borderColor,
                      }}
                    >
                      <Package
                        className="w-8 h-8 mx-auto mb-3 opacity-40"
                        style={{ color: theme.textMuted }}
                      />
                      <div className="text-[15px] font-medium">
                        {t(locale, 'storeNoProductsFound')}
                      </div>
                      <p
                        className="text-[13px] mt-1"
                        style={{ color: theme.textMuted }}
                      >
                        {t(locale, 'storeNoProductsHint')}
                      </p>
                    </div>
                  ) : theme.productCardLayout === 'b2b' ? (
                    /* B2B Supply Commercial Grid */
                    <div className="grid grid-cols-1 @2xl:grid-cols-2 @5xl:grid-cols-3 gap-4">
                      {orderedProducts.map((product) => {
                        const isTracked =
                          product.trackInventory && product.itemType !== 'SERVICE';
                        const outOfStock = isTracked && product.availableStock <= 0;
                        const safeImg = sanitizeSafeUrl(product.imageUrl);
                        const added = justAddedKey === product.id;

                        return (
                          <div
                            key={product.id}
                            className={`border p-4 flex flex-col justify-between gap-4 transition-colors min-w-0 ${theme.cardRadiusClass}`}
                            style={{
                              backgroundColor: theme.surfaceBg,
                              borderColor: theme.borderColor,
                            }}
                          >
                            <div className="flex gap-3">
                              <div
                                className="w-16 h-16 @xl:w-20 @xl:h-20 rounded-[8px] overflow-hidden shrink-0 border flex items-center justify-center"
                                style={{
                                  backgroundColor: theme.subtleSurfaceBg,
                                  borderColor: theme.borderColor,
                                }}
                              >
                                {safeImg ? (
                                  <img
                                    src={safeImg}
                                    alt={pickText(product.name, locale)}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <Package
                                    className="w-6 h-6 opacity-35"
                                    style={{ color: theme.textMuted }}
                                  />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div
                                  className="text-[11px] font-mono tracking-tight truncate"
                                  style={{ color: theme.textMuted }}
                                >
                                  {product.sku}
                                  {product.isFeatured ? ` · ${t(locale, 'storeFeaturedLabel')}` : ''}
                                </div>
                                <h3 className="text-[14px] @xl:text-[15px] font-semibold mt-0.5 leading-snug break-words">
                                  {pickText(product.name, locale)}
                                </h3>
                                {product.storeDescription && (
                                  <p
                                    className="text-[12px] mt-1 line-clamp-2"
                                    style={{ color: theme.textMuted }}
                                  >
                                    {pickText(product.storeDescription, locale)}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div
                              className="pt-3 border-t flex flex-wrap items-center justify-between gap-2.5"
                              style={{ borderColor: theme.borderColor }}
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-baseline gap-1.5">
                                  <span className="text-[15px] @xl:text-[16px] font-semibold tabular-nums">
                                    {formatMoney(product.unitPriceUsd, currency, locale)}
                                  </span>
                                  {product.compareAtPriceUsd &&
                                    product.compareAtPriceUsd > product.unitPriceUsd && (
                                      <span
                                        className="text-[12px] line-through tabular-nums"
                                        style={{ color: theme.textMuted }}
                                      >
                                        {formatMoney(
                                          product.compareAtPriceUsd,
                                          currency,
                                          locale,
                                        )}
                                      </span>
                                    )}
                                </div>
                                <div
                                  className="text-[11px] mt-0.5 tabular-nums"
                                  style={{
                                    color: outOfStock ? '#dc2626' : theme.textMuted,
                                  }}
                                >
                                  {isTracked
                                    ? outOfStock
                                      ? t(locale, 'storeOutOfStock')
                                      : `${t(locale, 'storeInStockCount')}: ${product.availableStock}`
                                    : t(locale, 'storeServiceAvailable')}
                                </div>
                              </div>

                              <button
                                type="button"
                                disabled={outOfStock}
                                onClick={() => handleProductPrimaryAction(product)}
                                className={`h-9 px-3.5 text-[12px] font-medium text-white inline-flex items-center gap-1.5 disabled:opacity-40 transition-opacity hover:opacity-90 shrink-0 ${btnRadius}`}
                                style={{ backgroundColor: accent }}
                              >
                                {added ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" />
                                    <span>{t(locale, 'storeAddedToCart')}</span>
                                  </>
                                ) : (
                                  <>
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>
                                      {product.hasVariants && product.variants.length > 0
                                        ? t(locale, 'storeSelectOptions')
                                        : t(locale, 'storeAddToCart')}
                                    </span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    /* Minimal Studio & Editorial Retail Product Gallery */
                    <div className="grid grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-3 gap-5 @2xl:gap-6">
                      {orderedProducts.map((product) => {
                        const isTracked =
                          product.trackInventory && product.itemType !== 'SERVICE';
                        const outOfStock = isTracked && product.availableStock <= 0;
                        const safeImg = sanitizeSafeUrl(product.imageUrl);
                        const added = justAddedKey === product.id;

                        return (
                          <article
                            key={product.id}
                            className={`group border overflow-hidden flex flex-col transition-all ${theme.cardRadiusClass}`}
                            style={{
                              backgroundColor: theme.surfaceBg,
                              borderColor: theme.borderColor,
                            }}
                          >
                            <div
                              className="aspect-[4/3] w-full overflow-hidden relative flex items-center justify-center"
                              style={{ backgroundColor: theme.subtleSurfaceBg }}
                            >
                              {safeImg ? (
                                <img
                                  src={safeImg}
                                  alt={pickText(product.name, locale)}
                                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                                />
                              ) : (
                                <div className="flex flex-col items-center justify-center gap-2 p-6 text-center">
                                  <div
                                    className="w-14 h-14 rounded-2xl flex items-center justify-center"
                                    style={{
                                      backgroundColor: `${accent}14`,
                                      color: accent,
                                    }}
                                  >
                                    <Package className="w-6 h-6" />
                                  </div>
                                  <span
                                    className="text-[11px] font-mono tracking-tight"
                                    style={{ color: theme.textMuted }}
                                  >
                                    {product.sku}
                                  </span>
                                </div>
                              )}
                            </div>

                            <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                              <div>
                                <div className="flex items-center justify-between gap-2 text-[11px]">
                                  <span
                                    className="font-mono"
                                    style={{ color: theme.textMuted }}
                                  >
                                    {product.sku}
                                  </span>
                                  {product.isFeatured && (
                                    <span
                                      className="font-medium"
                                      style={{ color: accent }}
                                    >
                                      {t(locale, 'storeFeaturedLabel')}
                                    </span>
                                  )}
                                </div>
                                <h3 className="text-[16px] font-semibold mt-1.5 leading-snug">
                                  {pickText(product.name, locale)}
                                </h3>
                                {product.storeDescription && (
                                  <p
                                    className="text-[13px] mt-1.5 leading-relaxed line-clamp-2"
                                    style={{ color: theme.textMuted }}
                                  >
                                    {pickText(product.storeDescription, locale)}
                                  </p>
                                )}
                              </div>

                              <div className="space-y-3 pt-2">
                                <div className="flex items-baseline justify-between gap-2">
                                  <div className="flex items-baseline gap-2">
                                    <span className="text-[17px] font-semibold tabular-nums">
                                      {formatMoney(product.unitPriceUsd, currency, locale)}
                                    </span>
                                    {product.compareAtPriceUsd &&
                                      product.compareAtPriceUsd > product.unitPriceUsd && (
                                        <span
                                          className="text-[12px] line-through tabular-nums"
                                          style={{ color: theme.textMuted }}
                                        >
                                          {formatMoney(
                                            product.compareAtPriceUsd,
                                            currency,
                                            locale,
                                          )}
                                        </span>
                                      )}
                                  </div>
                                  <span
                                    className="text-[11px] tabular-nums"
                                    style={{
                                      color: outOfStock ? '#dc2626' : theme.textMuted,
                                    }}
                                  >
                                    {isTracked
                                      ? outOfStock
                                        ? t(locale, 'storeOutOfStock')
                                        : `${product.availableStock} ${t(locale, 'storeUnitsLeft')}`
                                      : t(locale, 'storeServiceAvailable')}
                                  </span>
                                </div>

                                <button
                                  type="button"
                                  disabled={outOfStock}
                                  onClick={() => handleProductPrimaryAction(product)}
                                  className={`w-full h-10 px-4 text-[13px] font-medium text-white flex items-center justify-center gap-2 disabled:opacity-40 transition-opacity hover:opacity-90 ${btnRadius}`}
                                  style={{ backgroundColor: accent }}
                                >
                                  {added ? (
                                    <>
                                      <Check className="w-4 h-4" />
                                      <span>{t(locale, 'storeAddedToCart')}</span>
                                    </>
                                  ) : (
                                    <>
                                      <ShoppingBag className="w-4 h-4" />
                                      <span>
                                        {product.hasVariants &&
                                        product.variants.length > 0
                                          ? t(locale, 'storeSelectOptions')
                                          : t(locale, 'storeAddToCart')}
                                      </span>
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>
            );
          }

          // 4. PROMO STRIP
          if (section.type === 'promo_strip') {
            const title = pickSettingText(s, 'title', locale);
            const body = pickSettingText(s, 'body', locale);
            const ctaLabel = pickSettingText(s, 'ctaLabel', locale);
            return (
              <section key={section.id} className="py-8 @2xl:py-10">
                <div className="max-w-[1280px] mx-auto px-4 @xl:px-6 @4xl:px-10">
                  <div
                    className={`p-6 @2xl:p-10 flex flex-col @3xl:flex-row @3xl:items-center justify-between gap-5 text-white ${theme.cardRadiusClass}`}
                    style={{ backgroundColor: accent }}
                  >
                    <div className="max-w-2xl">
                      <h2 className="text-[19px] @xl:text-[24px] font-semibold tracking-tight">
                        {title}
                      </h2>
                      {body && (
                        <p className="mt-2 text-[13px] @xl:text-[14px] text-white/85 leading-relaxed">
                          {body}
                        </p>
                      )}
                    </div>
                    {ctaLabel && (
                      <button
                        type="button"
                        onClick={scrollToCatalog}
                        className={`h-10 @xl:h-11 px-5 @xl:px-6 text-[13px] font-semibold bg-white shrink-0 inline-flex items-center justify-center gap-2 self-start @3xl:self-center ${btnRadius}`}
                        style={{ color: accent }}
                      >
                        <span>{ctaLabel}</span>
                        <ForwardArrow className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </section>
            );
          }

          // 5. TRUST BADGES
          if (section.type === 'trust_badges') {
            const title = pickSettingText(s, 'title', locale);
            const rawItems = Array.isArray(s.items)
              ? (s.items as Array<Record<string, unknown>>)
              : [];
            const icons = [Truck, ShieldCheck, Sparkles];
            return (
              <section
                key={section.id}
                className="py-10 @2xl:py-12 border-y"
                style={{
                  backgroundColor: theme.subtleSurfaceBg,
                  borderColor: theme.borderColor,
                }}
              >
                <div className="max-w-[1280px] mx-auto px-4 @xl:px-6 @4xl:px-10">
                  {title && (
                    <h2 className="text-[19px] @xl:text-[22px] font-semibold tracking-tight mb-6 @2xl:mb-8">
                      {title}
                    </h2>
                  )}
                  <div className="grid grid-cols-1 @3xl:grid-cols-3 gap-4 @2xl:gap-6">
                    {rawItems.map((item, idx) => {
                      const Icon = icons[idx % icons.length];
                      return (
                        <div
                          key={idx}
                          className={`p-5 @2xl:p-6 border ${theme.cardRadiusClass}`}
                          style={{
                            backgroundColor: theme.surfaceBg,
                            borderColor: theme.borderColor,
                          }}
                        >
                          <div
                            className="w-10 h-10 rounded-[12px] flex items-center justify-center mb-3.5"
                            style={{
                              backgroundColor: `${accent}14`,
                              color: accent,
                            }}
                          >
                            <Icon className="w-5 h-5" />
                          </div>
                          <h3 className="text-[15px] font-semibold">
                            {pickSettingText(item, 'title', locale)}
                          </h3>
                          <p
                            className="text-[13px] mt-1.5 leading-relaxed"
                            style={{ color: theme.textMuted }}
                          >
                            {pickSettingText(item, 'desc', locale)}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>
            );
          }

          // 6. TESTIMONIALS
          if (section.type === 'testimonials') {
            const title = pickSettingText(s, 'title', locale);
            const rawItems = Array.isArray(s.items)
              ? (s.items as Array<Record<string, unknown>>)
              : [];
            return (
              <section key={section.id} className="py-10 @2xl:py-14">
                <div className="max-w-[1280px] mx-auto px-4 @xl:px-6 @4xl:px-10">
                  {title && (
                    <h2 className="text-[20px] @xl:text-[24px] font-semibold tracking-tight mb-6 @2xl:mb-8">
                      {title}
                    </h2>
                  )}
                  <div className="grid grid-cols-1 @2xl:grid-cols-2 gap-4 @2xl:gap-6">
                    {rawItems.map((item, idx) => (
                      <blockquote
                        key={idx}
                        className={`p-5 @2xl:p-6 border flex flex-col justify-between gap-4 ${theme.cardRadiusClass}`}
                        style={{
                          backgroundColor: theme.surfaceBg,
                          borderColor: theme.borderColor,
                        }}
                      >
                        <p className="text-[14px] @xl:text-[15px] leading-relaxed">
                          “{pickSettingText(item, 'quote', locale)}”
                        </p>
                        <div>
                          <div className="text-[14px] font-semibold">
                            {pickSettingText(item, 'author', locale)}
                          </div>
                          <div
                            className="text-[12px]"
                            style={{ color: theme.textMuted }}
                          >
                            {pickSettingText(item, 'role', locale)}
                          </div>
                        </div>
                      </blockquote>
                    ))}
                  </div>
                </div>
              </section>
            );
          }

          // 7. FAQ ACCORDION
          if (section.type === 'faq') {
            const title = pickSettingText(s, 'title', locale);
            const rawItems = Array.isArray(s.items)
              ? (s.items as Array<Record<string, unknown>>)
              : [];
            const activeIdx = openFaqIndex[section.id] ?? 0;
            return (
              <section key={section.id} className="py-10 @2xl:py-14">
                <div className="max-w-[840px] mx-auto px-4 @xl:px-6">
                  {title && (
                    <h2 className="text-[20px] @xl:text-[24px] font-semibold tracking-tight mb-5 @2xl:mb-6">
                      {title}
                    </h2>
                  )}
                  <div
                    className={`border divide-y overflow-hidden ${theme.cardRadiusClass}`}
                    style={{
                      backgroundColor: theme.surfaceBg,
                      borderColor: theme.borderColor,
                    }}
                  >
                    {rawItems.map((item, idx) => {
                      const isOpen = activeIdx === idx;
                      return (
                        <div key={idx} style={{ borderColor: theme.borderColor }}>
                          <button
                            type="button"
                            onClick={() =>
                              setOpenFaqIndex((prev) => ({
                                ...prev,
                                [section.id]: isOpen ? null : idx,
                              }))
                            }
                            className="w-full px-4 @xl:px-5 py-4 flex items-center justify-between gap-3 text-start"
                          >
                            <span className="text-[13px] @xl:text-[14px] font-semibold leading-snug">
                              {pickSettingText(item, 'q', locale)}
                            </span>
                            {isOpen ? (
                              <ChevronUp
                                className="w-4 h-4 shrink-0"
                                style={{ color: theme.textMuted }}
                              />
                            ) : (
                              <ChevronDown
                                className="w-4 h-4 shrink-0"
                                style={{ color: theme.textMuted }}
                              />
                            )}
                          </button>
                          {isOpen && (
                            <div
                              className="px-4 @xl:px-5 pb-4 text-[13px] leading-relaxed"
                              style={{ color: theme.textMuted }}
                            >
                              {pickSettingText(item, 'a', locale)}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>
            );
          }

          // 8. RICH TEXT
          if (section.type === 'rich_text') {
            const title = pickSettingText(s, 'title', locale);
            const body = pickSettingText(s, 'body', locale);
            return (
              <section key={section.id} className="py-10 @2xl:py-12">
                <div className="max-w-[840px] mx-auto px-4 @xl:px-6">
                  {title && (
                    <h2 className="text-[20px] @xl:text-[24px] font-semibold tracking-tight mb-4">
                      {title}
                    </h2>
                  )}
                  {body && (
                    <p
                      className="text-[14px] @xl:text-[15px] leading-8 whitespace-pre-line"
                      style={{ color: theme.textMuted }}
                    >
                      {body}
                    </p>
                  )}
                </div>
              </section>
            );
          }

          // 9. EMBEDDED CRM LEAD CAPTURE FORM
          if (section.type === 'lead_form') {
            const formSlug = getStr(s, 'formSlug', '').trim();
            const linkedForm = formSlug
              ? leadForms.find((lf) => lf.slug === formSlug)
              : undefined;
            const title =
              pickSettingText(s, 'title', locale) ||
              (linkedForm ? pickText(linkedForm.title, locale) : '');
            const subtitle =
              pickSettingText(s, 'subtitle', locale) || linkedForm?.description || '';
            const submitLabel = pickSettingText(
              s,
              'submitLabel',
              locale,
              t(locale, 'pubLeadFormSubmitBtn'),
            );
            const draft = leadDrafts[section.id] ?? {
              name: '',
              phone: '',
              email: '',
              company: '',
              notes: '',
            };

            const setLeadField = (
              field: 'name' | 'phone' | 'email' | 'company' | 'notes',
              val: string,
            ) => {
              setLeadDrafts((prev) => ({
                ...prev,
                [section.id]: {
                  ...(prev[section.id] ?? {
                    name: '',
                    phone: '',
                    email: '',
                    company: '',
                    notes: '',
                  }),
                  [field]: val,
                  error: null,
                },
              }));
            };

            const handleLeadSubmit = async (e: React.FormEvent) => {
              e.preventDefault();
              if (!draft.name.trim() || !draft.phone.trim()) return;
              if (previewMode || !onSubmitLeadInquiry) {
                setLeadDrafts((prev) => ({
                  ...prev,
                  [section.id]: {
                    ...draft,
                    submitted: true,
                    submitting: false,
                    error: null,
                  },
                }));
                return;
              }
              setLeadDrafts((prev) => ({
                ...prev,
                [section.id]: { ...draft, submitting: true, error: null },
              }));
              try {
                await onSubmitLeadInquiry({
                  formSlug: formSlug || undefined,
                  name: draft.name.trim(),
                  phone: draft.phone.trim(),
                  email: draft.email.trim() || undefined,
                  company: draft.company.trim() || undefined,
                  notes: draft.notes.trim() || undefined,
                });
                setLeadDrafts((prev) => ({
                  ...prev,
                  [section.id]: {
                    name: '',
                    phone: '',
                    email: '',
                    company: '',
                    notes: '',
                    submitting: false,
                    submitted: true,
                    error: null,
                  },
                }));
              } catch (err) {
                setLeadDrafts((prev) => ({
                  ...prev,
                  [section.id]: {
                    ...draft,
                    submitting: false,
                    error:
                      err instanceof Error
                        ? err.message
                        : t(locale, 'storeLeadSubmitError'),
                  },
                }));
              }
            };

            return (
              <section key={section.id} className="py-10 @2xl:py-14">
                <div className="max-w-[780px] mx-auto px-4 @xl:px-6">
                  <div
                    className={`p-6 @2xl:p-8 border ${theme.cardRadiusClass}`}
                    style={{
                      backgroundColor: theme.surfaceBg,
                      borderColor: theme.borderColor,
                    }}
                  >
                    {title && (
                      <h2 className="text-[20px] @xl:text-[24px] font-semibold tracking-tight">
                        {title}
                      </h2>
                    )}
                    {subtitle && (
                      <p
                        className="text-[13px] @xl:text-[14px] mt-1.5 leading-relaxed"
                        style={{ color: theme.textMuted }}
                      >
                        {subtitle}
                      </p>
                    )}

                    {draft.submitted ? (
                      <div className="mt-6 p-5 rounded-[16px] bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-start gap-3">
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                        <div className="text-[13px] leading-relaxed">
                          {t(locale, 'storeLeadSubmitSuccess')}
                        </div>
                      </div>
                    ) : (
                      <form onSubmit={handleLeadSubmit} className="mt-6 space-y-3.5">
                        {draft.error && (
                          <div className="p-3 rounded-[12px] bg-rose-50 border border-rose-200 text-rose-700 text-[12px]">
                            {draft.error}
                          </div>
                        )}
                        <div className="grid grid-cols-1 @xl:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[12px] font-medium mb-1">
                              {t(locale, 'storeCustomerName')} *
                            </label>
                            <input
                              type="text"
                              required
                              value={draft.name}
                              onChange={(e) => setLeadField('name', e.target.value)}
                              className={`w-full h-10 px-3.5 text-[13px] border outline-none ${btnRadius}`}
                              style={{
                                backgroundColor: theme.canvasBg,
                                borderColor: theme.borderColor,
                              }}
                            />
                          </div>
                          <div>
                            <label className="block text-[12px] font-medium mb-1">
                              {t(locale, 'storeCustomerPhone')} *
                            </label>
                            <input
                              type="tel"
                              required
                              dir="ltr"
                              value={draft.phone}
                              onChange={(e) => setLeadField('phone', e.target.value)}
                              className={`w-full h-10 px-3.5 text-[13px] border outline-none ${btnRadius}`}
                              style={{
                                backgroundColor: theme.canvasBg,
                                borderColor: theme.borderColor,
                              }}
                            />
                          </div>
                          <div>
                            <label className="block text-[12px] font-medium mb-1">
                              {t(locale, 'storeCustomerEmail')}
                            </label>
                            <input
                              type="email"
                              dir="ltr"
                              value={draft.email}
                              onChange={(e) => setLeadField('email', e.target.value)}
                              className={`w-full h-10 px-3.5 text-[13px] border outline-none ${btnRadius}`}
                              style={{
                                backgroundColor: theme.canvasBg,
                                borderColor: theme.borderColor,
                              }}
                            />
                          </div>
                          <div>
                            <label className="block text-[12px] font-medium mb-1">
                              {t(locale, 'storeCompanyName')}
                            </label>
                            <input
                              type="text"
                              value={draft.company}
                              onChange={(e) => setLeadField('company', e.target.value)}
                              className={`w-full h-10 px-3.5 text-[13px] border outline-none ${btnRadius}`}
                              style={{
                                backgroundColor: theme.canvasBg,
                                borderColor: theme.borderColor,
                              }}
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[12px] font-medium mb-1">
                            {t(locale, 'storeOrderNote')}
                          </label>
                          <textarea
                            rows={3}
                            value={draft.notes}
                            onChange={(e) => setLeadField('notes', e.target.value)}
                            className="w-full p-3 text-[13px] rounded-[16px] border outline-none resize-none"
                            style={{
                              backgroundColor: theme.canvasBg,
                              borderColor: theme.borderColor,
                            }}
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={draft.submitting}
                          className={`h-11 px-6 text-[13px] font-medium text-white inline-flex items-center gap-2 transition-opacity hover:opacity-90 disabled:opacity-50 ${btnRadius}`}
                          style={{ backgroundColor: accent }}
                        >
                          <Send className="w-4 h-4" />
                          <span>
                            {draft.submitting ? t(locale, 'saving') : submitLabel}
                          </span>
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              </section>
            );
          }

          return null;
        })}
      </main>

      {/* Clean Minimal Footer */}
      <footer
        className="border-t mt-10"
        style={{
          backgroundColor: theme.surfaceBg,
          borderColor: theme.borderColor,
        }}
      >
        <div className="max-w-[1280px] mx-auto px-4 @xl:px-6 @4xl:px-10 py-8 @2xl:py-10 grid grid-cols-1 @3xl:grid-cols-3 gap-6 @2xl:gap-8">
          <div className="min-w-0">
            <div className="text-[16px] font-semibold">{brandName}</div>
            {tagline && (
              <p
                className="text-[13px] mt-2 leading-relaxed max-w-sm"
                style={{ color: theme.textMuted }}
              >
                {tagline}
              </p>
            )}
          </div>
          <div className="space-y-2 text-[13px] min-w-0" style={{ color: theme.textMuted }}>
            {store.contactPhone && (
              <div className="flex items-center gap-2">
                <Phone className="w-4 h-4 shrink-0" />
                <span dir="ltr" className="break-all">{store.contactPhone}</span>
              </div>
            )}
            {store.contactEmail && (
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 shrink-0" />
                <span dir="ltr" className="break-all">{store.contactEmail}</span>
              </div>
            )}
            {pickText(store.contactAddress, locale) && (
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="break-words">{pickText(store.contactAddress, locale)}</span>
              </div>
            )}
          </div>
          <div
            className="text-[12px] @3xl:text-end self-end"
            style={{ color: theme.textMuted }}
          >
            © {new Date().getFullYear()} {brandName}
          </div>
        </div>
      </footer>

      {/* Variant Selector Modal */}
      {variantModalProduct && (
        <div
          className={`${
            previewMode ? 'absolute' : 'fixed'
          } inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4`}
        >
          <div
            className="w-full max-w-md rounded-[22px] border p-6 shadow-2xl"
            style={{
              backgroundColor: theme.canvasBg,
              borderColor: theme.borderColor,
            }}
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h3 className="text-[17px] font-semibold">
                  {pickText(variantModalProduct.name, locale)}
                </h3>
                <p className="text-[12px] mt-0.5" style={{ color: theme.textMuted }}>
                  {t(locale, 'storeChooseVariantPrompt')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVariantModalProduct(null)}
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-black/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 max-h-[280px] overflow-y-auto">
              {variantModalProduct.variants.map((variant) => {
                const tracked =
                  variantModalProduct.trackInventory &&
                  variantModalProduct.itemType !== 'SERVICE';
                const disabled = tracked && variant.availableStock <= 0;
                const active = selectedVariantId === variant.id;
                return (
                  <button
                    key={variant.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => setSelectedVariantId(variant.id)}
                    className={`w-full p-3.5 text-start border flex items-center justify-between gap-3 disabled:opacity-45 ${theme.cardRadiusClass}`}
                    style={{
                      borderColor: active ? accent : theme.borderColor,
                      backgroundColor: active ? `${accent}0f` : theme.surfaceBg,
                    }}
                  >
                    <div>
                      <div className="text-[13px] font-semibold">
                        {pickText(variant.name, locale)}
                      </div>
                      <div
                        className="text-[11px] font-mono mt-0.5"
                        style={{ color: theme.textMuted }}
                      >
                        {variant.sku}
                        {tracked
                          ? ` · ${
                              disabled
                                ? t(locale, 'storeOutOfStock')
                                : `${variant.availableStock} ${t(locale, 'storeUnitsLeft')}`
                            }`
                          : ''}
                      </div>
                    </div>
                    <div className="text-[14px] font-semibold tabular-nums">
                      {formatMoney(variant.priceUsd, currency, locale)}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setVariantModalProduct(null)}
                className={`h-10 px-4 text-[13px] border ${btnRadius}`}
                style={{ borderColor: theme.borderColor }}
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const chosen = variantModalProduct.variants.find(
                    (v) => v.id === selectedVariantId,
                  );
                  if (chosen) {
                    addToCart(variantModalProduct, chosen);
                    setVariantModalProduct(null);
                  }
                }}
                className={`h-10 px-5 text-[13px] font-medium text-white ${btnRadius}`}
                style={{ backgroundColor: accent }}
              >
                {t(locale, 'storeAddToCart')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Slide-Over Cart & Checkout Drawer */}
      {cartOpen && (
        <div
          className={`${
            previewMode ? 'absolute' : 'fixed'
          } inset-0 z-50 bg-black/40 backdrop-blur-xs flex justify-end`}
        >
          <div
            className="w-full max-w-md h-full flex flex-col shadow-2xl border-s"
            style={{
              backgroundColor: theme.canvasBg,
              borderColor: theme.borderColor,
            }}
          >
            <div
              className="px-6 py-4 border-b flex items-center justify-between"
              style={{ borderColor: theme.borderColor }}
            >
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-5 h-5" style={{ color: accent }} />
                <h2 className="text-[16px] font-semibold">
                  {checkoutStep === 'done'
                    ? t(locale, 'storeOrderConfirmedTitle')
                    : checkoutStep === 'form'
                      ? t(locale, 'storeCheckoutTitle')
                      : t(locale, 'storeCart')}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-black/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {checkoutStep === 'done' && checkoutResult ? (
                <div className="py-6 text-center space-y-5">
                  <div className="w-14 h-14 rounded-full bg-emerald-500/15 text-emerald-600 mx-auto flex items-center justify-center">
                    <CheckCircle2 className="w-8 h-8" />
                  </div>
                  <div>
                    <h3 className="text-[20px] font-semibold">
                      {t(locale, 'storeOrderConfirmedTitle')}
                    </h3>
                    <p
                      className="text-[13px] mt-1.5 leading-relaxed"
                      style={{ color: theme.textMuted }}
                    >
                      {t(locale, 'storeOrderConfirmedDesc')}
                    </p>
                  </div>
                  <div
                    className={`p-4 border text-start space-y-2 text-[13px] ${theme.cardRadiusClass}`}
                    style={{
                      backgroundColor: theme.surfaceBg,
                      borderColor: theme.borderColor,
                    }}
                  >
                    <div className="flex justify-between">
                      <span style={{ color: theme.textMuted }}>
                        {t(locale, 'storeOrderNumberLabel')}
                      </span>
                      <span className="font-mono font-semibold">
                        {checkoutResult.orderNumber}
                      </span>
                    </div>
                    {checkoutResult.shippingUsd > 0 && (
                      <div className="flex justify-between">
                        <span style={{ color: theme.textMuted }}>
                          {t(locale, 'storeShippingFeeRow')}
                        </span>
                        <span className="tabular-nums">
                          {formatMoney(checkoutResult.shippingUsd, currency, locale)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span style={{ color: theme.textMuted }}>
                        {t(locale, 'total')}
                      </span>
                      <span className="font-semibold tabular-nums">
                        {formatMoney(checkoutResult.totalUsd, currency, locale)}
                      </span>
                    </div>
                  </div>
                  {!previewMode &&
                    checkoutResult.paymentRequired &&
                    checkoutResult.paymentUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setCartOpen(false);
                          if (onOpenPaymentUrl && checkoutResult.paymentUrl) {
                            onOpenPaymentUrl(checkoutResult.paymentUrl);
                          } else if (checkoutResult.paymentUrl) {
                            window.location.href = checkoutResult.paymentUrl;
                          }
                        }}
                        className={`w-full h-11 px-5 text-[14px] font-medium text-white inline-flex items-center justify-center gap-2 ${btnRadius}`}
                        style={{ backgroundColor: '#059669' }}
                      >
                        <CreditCard className="w-4 h-4" />
                        <span>{t(locale, 'storeProceedToPayBtn')}</span>
                      </button>
                    )}
                  {!previewMode && checkoutResult.portalToken && (
                    <button
                      type="button"
                      onClick={() => {
                        setCartOpen(false);
                        if (onOpenPortalToken) {
                          onOpenPortalToken(checkoutResult.portalToken);
                        } else if (checkoutResult.portalUrl) {
                          window.location.href = checkoutResult.portalUrl;
                        }
                      }}
                      className={`w-full h-11 px-5 text-[14px] font-medium text-white inline-flex items-center justify-center gap-2 ${btnRadius}`}
                      style={{ backgroundColor: accent }}
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>{t(locale, 'storeOpenCustomerPortal')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setCheckoutStep('cart');
                      setCartOpen(false);
                    }}
                    className={`w-full h-10 px-4 text-[13px] border ${btnRadius}`}
                    style={{ borderColor: theme.borderColor }}
                  >
                    {t(locale, 'storeContinueShopping')}
                  </button>
                </div>
              ) : checkoutStep === 'form' ? (
                <form id="storefront-checkout-form" onSubmit={handleSubmitCheckout} className="space-y-4">
                  {previewMode && (
                    <div className="p-3 rounded-[12px] bg-amber-50 border border-amber-200 text-amber-800 text-[12px]">
                      {t(locale, 'storePreviewCheckoutNotice')}
                    </div>
                  )}
                  {checkoutError && (
                    <div className="p-3 rounded-[12px] bg-rose-50 border border-rose-200 text-rose-700 text-[12px]">
                      {checkoutError}
                    </div>
                  )}
                  <div>
                    <label className="block text-[12px] font-medium mb-1">
                      {t(locale, 'storeCustomerName')} *
                    </label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className={`w-full h-10 px-3.5 text-[13px] border outline-none ${btnRadius}`}
                      style={{
                        backgroundColor: theme.surfaceBg,
                        borderColor: theme.borderColor,
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium mb-1">
                      {t(locale, 'storeCustomerPhone')} *
                    </label>
                    <input
                      type="tel"
                      required
                      dir="ltr"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      className={`w-full h-10 px-3.5 text-[13px] border outline-none ${btnRadius}`}
                      style={{
                        backgroundColor: theme.surfaceBg,
                        borderColor: theme.borderColor,
                      }}
                    />
                  </div>
                  <div className="grid grid-cols-1 @xl:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[12px] font-medium mb-1">
                        {t(locale, 'storeCustomerEmail')}
                      </label>
                      <input
                        type="email"
                        dir="ltr"
                        value={customerEmail}
                        onChange={(e) => setCustomerEmail(e.target.value)}
                        className={`w-full h-10 px-3.5 text-[13px] border outline-none ${btnRadius}`}
                        style={{
                          backgroundColor: theme.surfaceBg,
                          borderColor: theme.borderColor,
                        }}
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-medium mb-1">
                        {t(locale, 'storeCompanyName')}
                      </label>
                      <input
                        type="text"
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                        className={`w-full h-10 px-3.5 text-[13px] border outline-none ${btnRadius}`}
                        style={{
                          backgroundColor: theme.surfaceBg,
                          borderColor: theme.borderColor,
                        }}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium mb-1">
                      {t(locale, 'storeShippingAddress')}
                    </label>
                    <textarea
                      rows={2}
                      value={shippingAddress}
                      onChange={(e) => setShippingAddress(e.target.value)}
                      className="w-full p-3 text-[13px] rounded-[14px] border outline-none resize-none"
                      style={{
                        backgroundColor: theme.surfaceBg,
                        borderColor: theme.borderColor,
                      }}
                    />
                  </div>

                  {/* Shipping Method Selector */}
                  {effectiveShippingMethods.length > 0 && (
                    <div className="space-y-2">
                      <label className="block text-[12px] font-medium">
                        {t(locale, 'storeShippingMethodLabel')}
                      </label>
                      <div className="space-y-2">
                        {effectiveShippingMethods.map((method) => {
                          const isSelected = activeShippingMethod?.id === method.id;
                          const qualifiesFree =
                            Boolean(method.freeOverUsd && method.freeOverUsd > 0) &&
                            cartSubtotalUsd >= (method.freeOverUsd ?? 0);
                          const fee = qualifiesFree ? 0 : method.feeUsd;
                          return (
                            <button
                              key={method.id}
                              type="button"
                              onClick={() => setSelectedShippingId(method.id)}
                              className={`w-full p-3 text-start border flex items-center justify-between gap-3 transition-colors ${theme.cardRadiusClass}`}
                              style={{
                                borderColor: isSelected ? accent : theme.borderColor,
                                backgroundColor: isSelected
                                  ? `${accent}0f`
                                  : theme.surfaceBg,
                              }}
                            >
                              <div className="min-w-0">
                                <div className="text-[13px] font-medium">
                                  {locale === 'fa' ? method.nameFa : method.nameEn}
                                </div>
                                <div
                                  className="text-[11px] mt-0.5"
                                  style={{ color: theme.textMuted }}
                                >
                                  {method.estimatedDays}{' '}
                                  {t(locale, 'daysUnit')}
                                  {method.freeOverUsd && method.freeOverUsd > 0 && !qualifiesFree
                                    ? ` · ${t(locale, 'webFreeShippingOverHint')} ${formatMoney(
                                        method.freeOverUsd,
                                        currency,
                                        locale,
                                      )}`
                                    : ''}
                                </div>
                              </div>
                              <span className="text-[12px] font-semibold tabular-nums shrink-0">
                                {fee === 0
                                  ? t(locale, 'webFreeShippingLabel')
                                  : formatMoney(fee, currency, locale)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Payment Method Selector */}
                  <div className="space-y-2">
                    <label className="block text-[12px] font-medium">
                      {t(locale, 'storePaymentMethodLabel')}
                    </label>
                    <div className="space-y-2">
                      {effectivePaymentMethods.map((pm) => {
                        const isSelected = selectedPaymentMethod === pm.provider;
                        return (
                          <button
                            key={pm.id}
                            type="button"
                            onClick={() => setSelectedPaymentMethod(pm.provider)}
                            className={`w-full p-3 text-start border flex items-center justify-between gap-3 transition-colors ${theme.cardRadiusClass}`}
                            style={{
                              borderColor: isSelected ? accent : theme.borderColor,
                              backgroundColor: isSelected
                                ? `${accent}0f`
                                : theme.surfaceBg,
                            }}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <CreditCard className="w-4 h-4 shrink-0" style={{ color: accent }} />
                              <span className="text-[13px] font-medium truncate">
                                {locale === 'fa' ? pm.labelFa : pm.labelEn}
                              </span>
                            </div>
                            {pm.sandbox && (
                              <span
                                className="text-[11px] font-mono shrink-0"
                                style={{ color: theme.textMuted }}
                              >
                                Sandbox
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[12px] font-medium mb-1">
                      {t(locale, 'storeOrderNote')}
                    </label>
                    <textarea
                      rows={2}
                      value={orderNote}
                      onChange={(e) => setOrderNote(e.target.value)}
                      className="w-full p-3 text-[13px] rounded-[14px] border outline-none resize-none"
                      style={{
                        backgroundColor: theme.surfaceBg,
                        borderColor: theme.borderColor,
                      }}
                    />
                  </div>
                  <div
                    className="p-3 rounded-[12px] border text-[12px]"
                    style={{
                      backgroundColor: theme.subtleSurfaceBg,
                      borderColor: theme.borderColor,
                      color: theme.textMuted,
                    }}
                  >
                    {selectedPaymentMethod === 'cod'
                      ? t(locale, 'storeCodNotice')
                      : t(locale, 'storeOnlinePayRedirectNotice')}
                  </div>
                </form>
              ) : cart.length === 0 ? (
                <div className="py-16 text-center">
                  <ShoppingBag
                    className="w-9 h-9 mx-auto mb-3 opacity-30"
                    style={{ color: theme.textMuted }}
                  />
                  <div className="text-[14px] font-medium">
                    {t(locale, 'storeCartEmpty')}
                  </div>
                  <p
                    className="text-[12px] mt-1"
                    style={{ color: theme.textMuted }}
                  >
                    {t(locale, 'storeCartEmptyHint')}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {cart.map((entry) => (
                    <div
                      key={entry.key}
                      className={`p-3.5 border flex items-start justify-between gap-3 ${theme.cardRadiusClass}`}
                      style={{
                        backgroundColor: theme.surfaceBg,
                        borderColor: theme.borderColor,
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-[14px] font-semibold truncate">
                          {locale === 'fa' ? entry.nameFa : entry.nameEn}
                        </div>
                        {entry.variantNameFa && (
                          <div
                            className="text-[12px] mt-0.5"
                            style={{ color: theme.textMuted }}
                          >
                            {locale === 'fa'
                              ? entry.variantNameFa
                              : entry.variantNameEn}
                          </div>
                        )}
                        <div className="text-[13px] font-medium mt-1.5 tabular-nums">
                          {formatMoney(entry.unitPriceUsd, currency, locale)}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-2">
                        <button
                          type="button"
                          onClick={() => removeCartItem(entry.key)}
                          className="p-1 opacity-50 hover:opacity-100"
                          title={t(locale, 'delete')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                        <div
                          className={`flex items-center border ${btnRadius}`}
                          style={{ borderColor: theme.borderColor }}
                        >
                          <button
                            type="button"
                            onClick={() => updateCartQty(entry.key, -1)}
                            className="w-7 h-7 flex items-center justify-center"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-7 text-center text-[12px] font-semibold tabular-nums">
                            {entry.qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartQty(entry.key, 1)}
                            disabled={entry.trackInventory && entry.qty >= entry.maxStock}
                            className="w-7 h-7 flex items-center justify-center disabled:opacity-35"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {checkoutStep !== 'done' && cart.length > 0 && (
              <div
                className="p-6 border-t space-y-3"
                style={{ borderColor: theme.borderColor }}
              >
                <div className="space-y-1.5 text-[13px]">
                  <div className="flex items-center justify-between">
                    <span style={{ color: theme.textMuted }}>
                      {t(locale, 'storeSubtotal')}
                    </span>
                    <span className="font-medium tabular-nums">
                      {formatMoney(cartSubtotalUsd, currency, locale)}
                    </span>
                  </div>
                  {checkoutStep === 'form' && activeShippingMethod && (
                    <div className="flex items-center justify-between">
                      <span style={{ color: theme.textMuted }}>
                        {t(locale, 'storeShippingFeeRow')}
                      </span>
                      <span className="font-medium tabular-nums">
                        {estimatedShippingUsd === 0
                          ? t(locale, 'webFreeShippingLabel')
                          : formatMoney(estimatedShippingUsd, currency, locale)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-[15px] pt-1">
                    <span className="font-medium">{t(locale, 'storeGrandTotalRow')}</span>
                    <span className="font-semibold tabular-nums">
                      {formatMoney(
                        cartSubtotalUsd + (checkoutStep === 'form' ? estimatedShippingUsd : 0),
                        currency,
                        locale,
                      )}
                    </span>
                  </div>
                </div>

                {checkoutStep === 'cart' ? (
                  <button
                    type="button"
                    onClick={() => setCheckoutStep('form')}
                    className={`w-full h-11 text-[14px] font-medium text-white flex items-center justify-center gap-2 ${btnRadius}`}
                    style={{ backgroundColor: accent }}
                  >
                    <span>{t(locale, 'storeProceedCheckout')}</span>
                    <ForwardArrow className="w-4 h-4" />
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCheckoutStep('cart')}
                      className={`h-11 px-4 text-[13px] border ${btnRadius}`}
                      style={{ borderColor: theme.borderColor }}
                    >
                      {t(locale, 'back')}
                    </button>
                    <button
                      type="submit"
                      form="storefront-checkout-form"
                      disabled={submitting}
                      className={`flex-1 h-11 text-[14px] font-medium text-white disabled:opacity-50 ${btnRadius}`}
                      style={{ backgroundColor: accent }}
                    >
                      {submitting
                        ? t(locale, 'saving')
                        : t(locale, 'storePlaceOrder')}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
