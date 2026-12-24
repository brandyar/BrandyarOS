import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  ExternalLink,
  Globe,
  Mail,
  MapPin,
  MessageSquare,
  Minus,
  Package,
  Phone,
  Plus,
  Search,
  Send,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Trash2,
  Truck,
  User,
  X,
} from 'lucide-react';
import heroArtisanImg from '../../assets/images/store_hero_artisan_1796821882323.jpg';
import heroAtelierImg from '../../assets/images/store_hero_atelier_1796821871391.jpg';
import heroB2bImg from '../../assets/images/store_hero_b2b_1796811814377.jpg';
import heroMinimalImg from '../../assets/images/store_hero_minimal_1796811813965.jpg';
import heroRetailImg from '../../assets/images/store_hero_retail_1796811814252.jpg';
import { formatMoney, pickText } from '../../lib/format';
import { DEFAULT_PLATFORM_LANGUAGES, t } from '../../lib/i18n';
import {
  getButtonRadiusClass,
  sanitizeSafeUrl,
  STORE_THEMES,
} from '../../lib/storefrontThemes';
import { VariantMatrixSelector } from './VariantMatrixSelector';
import type {
  CurrencyCode,
  Locale,
  PaymentGatewayProvider,
  PublicPaymentMethod,
  PublicStoreCheckoutResult,
  PublicStorefrontProduct,
  PublicStoreLeadForm,
  StoreBlogPost,
  StoreConfig,
  StorePage,
  StoreProductReview,
  StoreSectionBlock,
  StoreShippingMethod,
} from '../../types/os';

const HERO_IMAGE_BY_KEY: Record<
  'minimal' | 'retail' | 'b2b' | 'atelier' | 'artisan',
  string
> = {
  minimal: heroMinimalImg,
  retail: heroRetailImg,
  b2b: heroB2bImg,
  atelier: heroAtelierImg,
  artisan: heroArtisanImg,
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

export interface StorefrontReviewPayload {
  catalogItemId: string;
  authorName: string;
  authorEmail?: string;
  rating: number;
  title?: string;
  comment: string;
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
  blogPosts?: StoreBlogPost[];
  reviews?: StoreProductReview[];
  activePostSlug?: string | null;
  onSelectPost?: (slug: string | null) => void;
  activeProductSlug?: string | null;
  onSelectProduct?: (slug: string | null) => void;
  activeCategorySlug?: string | null;
  onSelectCategory?: (slug: string | null) => void;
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
  onSubmitProductReview?: (payload: StorefrontReviewPayload) => Promise<void>;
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

export function getProductRouteKey(product: {
  id: string;
  sku: string;
  storeSlug?: string | null;
}): string {
  const custom = product.storeSlug?.trim().toLowerCase();
  if (custom) return custom;
  const fromSku = product.sku
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return fromSku || product.id;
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
  blogPosts = [],
  reviews = [],
  activePostSlug,
  onSelectPost,
  activeProductSlug,
  onSelectProduct,
  activeCategorySlug,
  onSelectCategory,
  categories,
  products,
  locale,
  currency,
  previewMode = false,
  onLocaleChange,
  onCheckout,
  onSubmitLeadInquiry,
  onSubmitProductReview,
  onOpenPortalToken,
  onOpenPaymentUrl,
}: StorefrontRendererProps) {
  const theme = STORE_THEMES[store.themeId] ?? STORE_THEMES.minimal_apple;
  const accent = store.accentColor || theme.defaultAccent;
  const btnRadius = getButtonRadiusClass(store.buttonStyle || theme.defaultButtonStyle);
  const isRtl = locale === 'fa';
  const ForwardArrow = isRtl ? ArrowLeft : ArrowRight;

  const [searchQuery, setSearchQuery] = useState('');
  const [localCategoryId, setLocalCategoryId] = useState<string>('all');

  const categoryById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );

  const selectedCategoryId = useMemo(() => {
    if (activeCategorySlug !== undefined) {
      if (!activeCategorySlug) return 'all';
      const normalized = activeCategorySlug.trim().toLowerCase();
      const matched = categories.find(
        (c) => c.slug.toLowerCase() === normalized || c.id === activeCategorySlug,
      );
      return matched ? matched.id : 'all';
    }
    return localCategoryId;
  }, [activeCategorySlug, categories, localCategoryId]);

  const setSelectedCategoryId = (nextId: string) => {
    if (onSelectCategory) {
      if (nextId === 'all') {
        onSelectCategory(null);
      } else {
        const cat = categoryById.get(nextId);
        onSelectCategory(cat ? cat.slug : nextId);
      }
    } else {
      setLocalCategoryId(nextId);
    }
  };
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [variantModalProduct, setVariantModalProduct] =
    useState<PublicStorefrontProduct | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [openFaqIndex, setOpenFaqIndex] = useState<Record<string, number | null>>({});

  // Dedicated Product Detail Page + Reviews state
  const [localProductSlug, setLocalProductSlug] = useState<string | null>(null);
  const effectiveProductSlug =
    activeProductSlug !== undefined ? activeProductSlug : localProductSlug;
  const activeProduct = useMemo(() => {
    if (!effectiveProductSlug) return null;
    const normalized = effectiveProductSlug.trim().toLowerCase();
    return (
      products.find(
        (p) =>
          (p.storeSlug && p.storeSlug.trim().toLowerCase() === normalized) ||
          getProductRouteKey(p).toLowerCase() === normalized ||
          p.sku.trim().toLowerCase() === normalized ||
          p.id === effectiveProductSlug,
      ) ?? null
    );
  }, [products, effectiveProductSlug]);

  const handleSelectProduct = (slug: string | null) => {
    if (onSelectProduct) {
      onSelectProduct(slug);
    } else {
      setLocalProductSlug(slug);
    }
  };

  const [detailVariantId, setDetailVariantId] = useState<string>('');
  const [detailQty, setDetailQty] = useState<number>(1);
  const [copiedProductLink, setCopiedProductLink] = useState(false);
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewAuthorName, setReviewAuthorName] = useState('');
  const [reviewAuthorEmail, setReviewAuthorEmail] = useState('');
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewSubmitted, setReviewSubmitted] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  // Sync product page controls whenever active product changes
  useEffect(() => {
    if (!activeProduct) return;
    if (activeProduct.hasVariants && activeProduct.variants.length > 0) {
      const firstAvail =
        activeProduct.variants.find(
          (v) => !activeProduct.trackInventory || v.availableStock > 0,
        ) ?? activeProduct.variants[0];
      setDetailVariantId(firstAvail?.id ?? '');
    } else {
      setDetailVariantId('');
    }
    setDetailQty(1);
    setCopiedProductLink(false);
    setReviewRating(5);
    setReviewTitle('');
    setReviewComment('');
    setReviewSubmitted(false);
    setReviewError(null);
  }, [activeProduct?.id]);

  // Blog Article Reader state
  const [localPostSlug, setLocalPostSlug] = useState<string | null>(null);
  const effectivePostSlug =
    activePostSlug !== undefined ? activePostSlug : localPostSlug;
  const activePost = useMemo(
    () =>
      effectivePostSlug
        ? blogPosts.find((p) => p.slug === effectivePostSlug) ?? null
        : null,
    [blogPosts, effectivePostSlug],
  );
  const handleSelectPost = (slug: string | null) => {
    if (onSelectPost) {
      onSelectPost(slug);
    } else {
      setLocalPostSlug(slug);
    }
  };

  const openProductPage = (product: PublicStorefrontProduct) => {
    handleSelectProduct(getProductRouteKey(product));
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProduct) return;
    if (!reviewAuthorName.trim() || !reviewComment.trim()) return;
    setReviewError(null);

    if (previewMode || !onSubmitProductReview) {
      setReviewSubmitted(true);
      setReviewTitle('');
      setReviewComment('');
      return;
    }

    setReviewSubmitting(true);
    try {
      await onSubmitProductReview({
        catalogItemId: activeProduct.id,
        authorName: reviewAuthorName.trim(),
        authorEmail: reviewAuthorEmail.trim() || undefined,
        rating: reviewRating,
        title: reviewTitle.trim() || undefined,
        comment: reviewComment.trim(),
      });
      setReviewSubmitted(true);
      setReviewTitle('');
      setReviewComment('');
    } catch (err) {
      setReviewError(
        err instanceof Error ? err.message : t(locale, 'storeCheckoutError'),
      );
    } finally {
      setReviewSubmitting(false);
    }
  };

  const activeProductReviews = useMemo(() => {
    if (!activeProduct) return [];
    return reviews.filter((r) => r.catalogItemId === activeProduct.id);
  }, [activeProduct, reviews]);

  const relatedProducts = useMemo(() => {
    if (!activeProduct) return [];
    const others = products.filter((p) => p.id !== activeProduct.id);
    const sameCat = others.filter(
      (p) => activeProduct.categoryId && p.categoryId === activeProduct.categoryId,
    );
    const rest = others.filter(
      (p) => !activeProduct.categoryId || p.categoryId !== activeProduct.categoryId,
    );
    return [...sameCat, ...rest].slice(0, 3);
  }, [activeProduct, products]);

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
    qty = 1,
  ) => {
    const safeQty = Math.max(1, Math.floor(qty));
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
        const nextQty = Math.min(current.qty + safeQty, maxStock);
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
          qty: Math.min(safeQty, maxStock),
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
          <button
            type="button"
            onClick={() => {
              handleSelectProduct(null);
              if (onSelectPage) onSelectPage('home');
            }}
            className="flex items-center gap-2.5 @xl:gap-3 min-w-0 flex-1 @3xl:flex-initial text-start hover:opacity-90 transition-opacity"
          >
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
          </button>

          {/* Zone 2: Multi-Page Nav Links OR Focused Search Input */}
          {navPages.length > 1 && onSelectPage ? (
            <nav className="hidden @2xl:flex items-center gap-6 overflow-x-auto">
              {navPages.map((pg) => {
                const isCurrent =
                  !activeProduct &&
                  (pg.slug === activePageSlug || (pg.isHome && activePageSlug === 'home'));
                return (
                  <button
                    key={pg.id}
                    type="button"
                    onClick={() => {
                      handleSelectProduct(null);
                      onSelectPage(pg.slug);
                    }}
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
              <div className="relative inline-flex items-center">
                <Globe
                  className="w-3.5 h-3.5 pointer-events-none absolute start-2.5"
                  style={{ color: theme.textPrimary }}
                />
                <select
                  value={locale}
                  onChange={(e) => onLocaleChange(e.target.value as Locale)}
                  aria-label={t(locale, 'languageLabel')}
                  className={`h-9 @xl:h-10 ps-7 pe-6 text-[12px] font-medium border appearance-none cursor-pointer transition-colors hover:opacity-80 ${btnRadius}`}
                  style={{
                    borderColor: theme.borderColor,
                    color: theme.textPrimary,
                    backgroundColor: theme.surfaceBg,
                  }}
                >
                  {DEFAULT_PLATFORM_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.nameNative}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="w-3 h-3 pointer-events-none absolute end-2 opacity-70"
                  style={{ color: theme.textPrimary }}
                />
              </div>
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
            const isCurrent =
              !activeProduct &&
              (pg.slug === activePageSlug || (pg.isHome && activePageSlug === 'home'));
            return (
              <button
                key={pg.id}
                type="button"
                onClick={() => {
                  handleSelectProduct(null);
                  onSelectPage(pg.slug);
                }}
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

      {/* Auto-Synced Storefront Category Strip (always powered by Inventory Categories) */}
      {categories.length > 0 && (
        <div
          className="border-b"
          style={{
            backgroundColor: theme.subtleSurfaceBg,
            borderColor: theme.borderColor,
          }}
        >
          <div className="max-w-[1280px] mx-auto px-3.5 @xl:px-6 @4xl:px-10 py-2 flex items-center gap-1.5 overflow-x-auto">
            <button
              type="button"
              onClick={() => {
                setSelectedCategoryId('all');
                handleSelectProduct(null);
                handleSelectPost(null);
                if (onSelectPage && activePageSlug !== 'home') {
                  onSelectPage('home');
                } else {
                  scrollToCatalog();
                }
              }}
              className={`h-7 px-3 text-[12px] font-medium whitespace-nowrap shrink-0 border transition-colors ${btnRadius}`}
              style={{
                backgroundColor:
                  selectedCategoryId === 'all' && !activeProduct
                    ? accent
                    : theme.surfaceBg,
                borderColor:
                  selectedCategoryId === 'all' && !activeProduct
                    ? accent
                    : theme.borderColor,
                color:
                  selectedCategoryId === 'all' && !activeProduct
                    ? '#ffffff'
                    : theme.textPrimary,
              }}
            >
              {t(locale, 'storeAllCategories')}
            </button>
            {categories.map((cat) => {
              const isSelected = selectedCategoryId === cat.id && !activeProduct;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setSelectedCategoryId(cat.id);
                    handleSelectProduct(null);
                    handleSelectPost(null);
                    if (onSelectPage && activePageSlug !== 'home') {
                      onSelectPage('home');
                    } else {
                      scrollToCatalog();
                    }
                  }}
                  className={`h-7 px-3 text-[12px] font-medium whitespace-nowrap shrink-0 border inline-flex items-center gap-1.5 transition-colors ${btnRadius}`}
                  style={{
                    backgroundColor: isSelected ? accent : theme.surfaceBg,
                    borderColor: isSelected ? accent : theme.borderColor,
                    color: isSelected ? '#ffffff' : theme.textPrimary,
                  }}
                >
                  <span>{pickText(cat.name, locale)}</span>
                  <span className="text-[10.5px] opacity-70 tabular-nums">
                    ({cat.productCount})
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Dedicated Product Detail Page OR Modular Section Blocks */}
      <main className="flex-1">
        {activeProduct ? (
          (() => {
            const BackArrow = isRtl ? ArrowRight : ArrowLeft;
            const activeCategory = activeProduct.categoryId
              ? categories.find((c) => c.id === activeProduct.categoryId) ?? null
              : null;
            const chosenVariant =
              activeProduct.hasVariants && activeProduct.variants.length > 0
                ? activeProduct.variants.find((v) => v.id === detailVariantId) ??
                  activeProduct.variants[0]
                : undefined;
            const displayPriceUsd = chosenVariant
              ? chosenVariant.priceUsd
              : activeProduct.unitPriceUsd;
            const displaySku = chosenVariant?.sku || activeProduct.sku;
            const isTracked =
              activeProduct.trackInventory && activeProduct.itemType !== 'SERVICE';
            const availableStock = isTracked
              ? chosenVariant
                ? chosenVariant.availableStock
                : activeProduct.availableStock
              : 9999;
            const outOfStock = isTracked && availableStock <= 0;
            const safeImg = sanitizeSafeUrl(activeProduct.imageUrl);
            const hasDiscount =
              Boolean(activeProduct.compareAtPriceUsd) &&
              (activeProduct.compareAtPriceUsd ?? 0) > displayPriceUsd;
            const discountPct = hasDiscount
              ? Math.round(
                  (((activeProduct.compareAtPriceUsd ?? 0) - displayPriceUsd) /
                    (activeProduct.compareAtPriceUsd ?? 1)) *
                    100,
                )
              : 0;
            const productCartKey = chosenVariant
              ? `${activeProduct.id}::${chosenVariant.id}`
              : activeProduct.id;
            const added = justAddedKey === productCartKey;
            const descText = activeProduct.storeDescription
              ? pickText(activeProduct.storeDescription, locale)
              : '';

            return (
              <div className="max-w-[1280px] mx-auto px-4 @xl:px-6 @4xl:px-10 py-6 @2xl:py-10 space-y-10 @2xl:space-y-12">
                {/* Breadcrumb & Back Navigation */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => handleSelectProduct(null)}
                    className={`h-9 px-3.5 text-[12px] font-medium border inline-flex items-center gap-1.5 transition-opacity hover:opacity-80 ${btnRadius}`}
                    style={{
                      borderColor: theme.borderColor,
                      backgroundColor: theme.surfaceBg,
                      color: theme.textPrimary,
                    }}
                  >
                    <BackArrow className="w-3.5 h-3.5" />
                    <span>{t(locale, 'storeBackToCatalog')}</span>
                  </button>

                  <nav
                    className="flex flex-wrap items-center gap-1.5 text-[12px]"
                    style={{ color: theme.textMuted }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        handleSelectProduct(null);
                        if (onSelectPage) onSelectPage('home');
                      }}
                      className="hover:underline"
                    >
                      {brandName}
                    </button>
                    <span>/</span>
                    {activeCategory && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCategoryId(activeCategory.id);
                            handleSelectProduct(null);
                          }}
                          className="hover:underline"
                        >
                          {pickText(activeCategory.name, locale)}
                        </button>
                        <span>/</span>
                      </>
                    )}
                    <span style={{ color: theme.textPrimary }} className="font-medium">
                      {pickText(activeProduct.name, locale)}
                    </span>
                  </nav>
                </div>

                {/* Top 2-Column Product Showcase */}
                <div className="grid grid-cols-1 @3xl:grid-cols-12 gap-6 @3xl:gap-10 items-start">
                  {/* Product Gallery Frame */}
                  <div className="@3xl:col-span-6">
                    <div
                      className={`aspect-[4/3] w-full overflow-hidden border relative flex items-center justify-center ${theme.cardRadiusClass}`}
                      style={{
                        backgroundColor: theme.subtleSurfaceBg,
                        borderColor: theme.borderColor,
                      }}
                    >
                      {safeImg ? (
                        <img
                          src={safeImg}
                          alt={pickText(activeProduct.name, locale)}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="flex flex-col items-center justify-center gap-3 p-10 text-center">
                          <div
                            className="w-16 h-16 rounded-2xl flex items-center justify-center"
                            style={{
                              backgroundColor: `${accent}18`,
                              color: accent,
                            }}
                          >
                            <Package className="w-8 h-8" />
                          </div>
                          <span
                            className="text-[12px] font-mono"
                            style={{ color: theme.textMuted }}
                          >
                            {displaySku}
                          </span>
                        </div>
                      )}
                      {activeProduct.isFeatured && (
                        <span
                          className="absolute top-3.5 start-3.5 px-3 py-1 rounded-full text-[11px] font-semibold text-white shadow-xs"
                          style={{ backgroundColor: accent }}
                        >
                          {t(locale, 'storeFeaturedLabel')}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Product Info & Purchase Controls */}
                  <div className="@3xl:col-span-6 space-y-5">
                    <div className="space-y-2">
                      <div
                        className="flex flex-wrap items-center gap-2.5 text-[12px]"
                        style={{ color: theme.textMuted }}
                      >
                        <span className="font-mono">{displaySku}</span>
                        {activeCategory && (
                          <>
                            <span>·</span>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedCategoryId(activeCategory.id);
                                handleSelectProduct(null);
                              }}
                              className="hover:underline font-medium"
                              style={{ color: accent }}
                            >
                              {pickText(activeCategory.name, locale)}
                            </button>
                          </>
                        )}
                      </div>

                      <h1 className="text-[22px] @xl:text-[30px] @4xl:text-[34px] font-semibold tracking-tight leading-[1.2]">
                        {pickText(activeProduct.name, locale)}
                      </h1>

                      {activeProduct.reviewCount && activeProduct.reviewCount > 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            const el = document.getElementById('product-reviews-section');
                            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                          }}
                          className="inline-flex items-center gap-1.5 text-[13px] font-medium tabular-nums hover:underline"
                          style={{ color: '#f59e0b' }}
                        >
                          <Star className="w-4 h-4 fill-current" />
                          <span>{(activeProduct.averageRating ?? 0).toFixed(1)}</span>
                          <span style={{ color: theme.textMuted }}>
                            ({activeProduct.reviewCount}{' '}
                            {t(locale, 'storeReviewsCountLabel')})
                          </span>
                        </button>
                      ) : null}
                    </div>

                    {/* Price & Stock Box */}
                    <div
                      className={`p-4 @xl:p-5 border space-y-2 ${theme.cardRadiusClass}`}
                      style={{
                        backgroundColor: theme.surfaceBg,
                        borderColor: theme.borderColor,
                      }}
                    >
                      <div className="flex flex-wrap items-baseline gap-3">
                        <span className="text-[24px] @xl:text-[28px] font-semibold tabular-nums">
                          {formatMoney(displayPriceUsd, currency, locale)}
                        </span>
                        {hasDiscount && activeProduct.compareAtPriceUsd && (
                          <>
                            <span
                              className="text-[14px] line-through tabular-nums"
                              style={{ color: theme.textMuted }}
                            >
                              {formatMoney(
                                activeProduct.compareAtPriceUsd,
                                currency,
                                locale,
                              )}
                            </span>
                            {discountPct > 0 && (
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-500/15 text-rose-500 tabular-nums">
                                -{discountPct}%
                              </span>
                            )}
                          </>
                        )}
                      </div>
                      <div
                        className="text-[12px] font-medium tabular-nums"
                        style={{
                          color: outOfStock ? '#dc2626' : '#059669',
                        }}
                      >
                        {isTracked
                          ? outOfStock
                            ? t(locale, 'storeOutOfStock')
                            : `${t(locale, 'storeInStockCount')}: ${availableStock}`
                          : t(locale, 'storeServiceAvailable')}
                      </div>
                    </div>

                    {/* Variant Matrix Selector */}
                    {activeProduct.hasVariants && activeProduct.variants.length > 0 && (
                      <VariantMatrixSelector
                        product={activeProduct}
                        selectedVariantId={chosenVariant?.id ?? ''}
                        onSelectVariant={(variantId) => {
                          setDetailVariantId(variantId);
                          setDetailQty(1);
                        }}
                        locale={locale}
                        currency={currency}
                        accent={accent}
                        btnRadius={btnRadius}
                        theme={theme}
                      />
                    )}

                    {/* Quantity Stepper + Add to Cart + Share Link */}
                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <div
                        className={`h-11 flex items-center border shrink-0 ${btnRadius}`}
                        style={{
                          borderColor: theme.borderColor,
                          backgroundColor: theme.surfaceBg,
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => setDetailQty((q) => Math.max(1, q - 1))}
                          disabled={outOfStock || detailQty <= 1}
                          className="w-10 h-full flex items-center justify-center disabled:opacity-35"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-9 text-center text-[13px] font-semibold tabular-nums">
                          {detailQty}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setDetailQty((q) => Math.min(availableStock, q + 1))
                          }
                          disabled={outOfStock || detailQty >= availableStock}
                          className="w-10 h-full flex items-center justify-center disabled:opacity-35"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={outOfStock}
                        onClick={() => {
                          addToCart(activeProduct, chosenVariant, detailQty);
                        }}
                        className={`flex-1 min-w-[180px] h-11 px-6 text-[14px] font-medium text-white inline-flex items-center justify-center gap-2 disabled:opacity-40 transition-opacity hover:opacity-90 ${btnRadius}`}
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
                            <span>{t(locale, 'storeAddToCart')}</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (!previewMode && navigator.clipboard) {
                            navigator.clipboard
                              .writeText(window.location.href)
                              .catch(() => {});
                          }
                          setCopiedProductLink(true);
                          window.setTimeout(() => setCopiedProductLink(false), 1800);
                        }}
                        className={`h-11 px-3.5 border inline-flex items-center gap-1.5 text-[12px] font-medium transition-opacity hover:opacity-80 shrink-0 ${btnRadius}`}
                        style={{
                          borderColor: theme.borderColor,
                          backgroundColor: theme.surfaceBg,
                          color: theme.textPrimary,
                        }}
                        title={t(locale, 'storeCopyProductLink')}
                      >
                        {copiedProductLink ? (
                          <Check className="w-4 h-4 text-emerald-500" />
                        ) : (
                          <Share2 className="w-4 h-4" />
                        )}
                        <span className="hidden @xl:inline">
                          {copiedProductLink
                            ? t(locale, 'copied')
                            : t(locale, 'storeCopyProductLink')}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Full Product Overview & Description */}
                {descText && (
                  <section
                    className={`p-5 @2xl:p-7 border space-y-3 ${theme.cardRadiusClass}`}
                    style={{
                      backgroundColor: theme.surfaceBg,
                      borderColor: theme.borderColor,
                    }}
                  >
                    <h2 className="text-[17px] @xl:text-[19px] font-semibold tracking-tight">
                      {t(locale, 'storeProductDescriptionHeading')}
                    </h2>
                    <p
                      className="text-[14px] @xl:text-[15px] leading-8 whitespace-pre-line"
                      style={{ color: theme.textMuted }}
                    >
                      {descText}
                    </p>
                  </section>
                )}

                {/* Customer Reviews & Ratings Section */}
                <section
                  id="product-reviews-section"
                  className="pt-8 border-t space-y-6"
                  style={{ borderColor: theme.borderColor }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-[19px] @xl:text-[22px] font-semibold tracking-tight">
                      {t(locale, 'storeReviewsHeading')} ({activeProductReviews.length})
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 @3xl:grid-cols-12 gap-6 items-start">
                    {/* Approved Reviews List */}
                    <div className="@3xl:col-span-7 space-y-3">
                      {activeProductReviews.length === 0 ? (
                        <div
                          className={`p-6 border text-[13px] ${theme.cardRadiusClass}`}
                          style={{
                            backgroundColor: theme.surfaceBg,
                            borderColor: theme.borderColor,
                            color: theme.textMuted,
                          }}
                        >
                          {t(locale, 'storeReviewNoReviews')}
                        </div>
                      ) : (
                        activeProductReviews.map((rev) => (
                          <div
                            key={rev.id}
                            className={`p-4 @xl:p-5 border space-y-2 ${theme.cardRadiusClass}`}
                            style={{
                              backgroundColor: theme.surfaceBg,
                              borderColor: theme.borderColor,
                            }}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="text-[13px] font-semibold">
                                  {rev.authorName}
                                </span>
                                {rev.verifiedPurchase && (
                                  <span
                                    className="inline-flex items-center gap-1 text-[11px] font-medium"
                                    style={{ color: '#059669' }}
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>{t(locale, 'webReviewVerifiedBadge')}</span>
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-0.5 text-amber-500">
                                {[1, 2, 3, 4, 5].map((star) => (
                                  <Star
                                    key={star}
                                    className={`w-3.5 h-3.5 ${
                                      star <= rev.rating ? 'fill-current' : 'opacity-25'
                                    }`}
                                  />
                                ))}
                              </div>
                            </div>
                            {rev.title && (
                              <div className="text-[13px] font-semibold">{rev.title}</div>
                            )}
                            <p
                              className="text-[13px] leading-relaxed whitespace-pre-line"
                              style={{ color: theme.textMuted }}
                            >
                              {rev.comment}
                            </p>
                            {rev.replyText && (
                              <div
                                className="mt-2 p-3 rounded-[12px] border text-[12px]"
                                style={{
                                  backgroundColor: theme.subtleSurfaceBg,
                                  borderColor: theme.borderColor,
                                }}
                              >
                                <div
                                  className="font-semibold mb-1"
                                  style={{ color: accent }}
                                >
                                  {t(locale, 'storeReviewOwnerReply')}
                                </div>
                                <div style={{ color: theme.textMuted }}>
                                  {rev.replyText}
                                </div>
                              </div>
                            )}
                          </div>
                        ))
                      )}
                    </div>

                    {/* Write a Review Form */}
                    <div
                      className={`@3xl:col-span-5 p-5 border ${theme.cardRadiusClass}`}
                      style={{
                        backgroundColor: theme.surfaceBg,
                        borderColor: theme.borderColor,
                      }}
                    >
                      <h3 className="text-[15px] font-semibold mb-3.5">
                        {t(locale, 'storeWriteReviewBtn')}
                      </h3>
                      {reviewSubmitted ? (
                        <div className="p-4 rounded-[14px] bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 text-[13px] flex items-start gap-2.5">
                          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>{t(locale, 'storeReviewSubmittedNotice')}</span>
                        </div>
                      ) : (
                        <form onSubmit={handleReviewSubmit} className="space-y-3">
                          {reviewError && (
                            <div className="p-3 rounded-[12px] bg-rose-500/10 border border-rose-500/30 text-rose-500 text-[12px]">
                              {reviewError}
                            </div>
                          )}

                          <div>
                            <label className="block text-[12px] font-medium mb-1.5">
                              {t(locale, 'storeReviewRatingLabel')}
                            </label>
                            <div className="flex items-center gap-1.5">
                              {[1, 2, 3, 4, 5].map((star) => (
                                <button
                                  key={star}
                                  type="button"
                                  onClick={() => setReviewRating(star)}
                                  className="p-1 transition-transform hover:scale-110"
                                  style={{
                                    color:
                                      star <= reviewRating ? '#f59e0b' : theme.textMuted,
                                  }}
                                >
                                  <Star
                                    className={`w-5 h-5 ${
                                      star <= reviewRating ? 'fill-current' : ''
                                    }`}
                                  />
                                </button>
                              ))}
                            </div>
                          </div>

                          <div>
                            <label className="block text-[12px] font-medium mb-1">
                              {t(locale, 'storeCustomerName')} *
                            </label>
                            <input
                              type="text"
                              required
                              value={reviewAuthorName}
                              onChange={(e) => setReviewAuthorName(e.target.value)}
                              className={`w-full h-10 px-3.5 text-[13px] border outline-none ${btnRadius}`}
                              style={{
                                backgroundColor: theme.canvasBg,
                                borderColor: theme.borderColor,
                                color: theme.textPrimary,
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
                              value={reviewAuthorEmail}
                              onChange={(e) => setReviewAuthorEmail(e.target.value)}
                              className={`w-full h-10 px-3.5 text-[13px] border outline-none ${btnRadius}`}
                              style={{
                                backgroundColor: theme.canvasBg,
                                borderColor: theme.borderColor,
                                color: theme.textPrimary,
                              }}
                            />
                          </div>

                          <div>
                            <label className="block text-[12px] font-medium mb-1">
                              {t(locale, 'storeReviewTitleLabel')}
                            </label>
                            <input
                              type="text"
                              value={reviewTitle}
                              onChange={(e) => setReviewTitle(e.target.value)}
                              className={`w-full h-10 px-3.5 text-[13px] border outline-none ${btnRadius}`}
                              style={{
                                backgroundColor: theme.canvasBg,
                                borderColor: theme.borderColor,
                                color: theme.textPrimary,
                              }}
                            />
                          </div>

                          <div>
                            <label className="block text-[12px] font-medium mb-1">
                              {t(locale, 'storeReviewCommentLabel')} *
                            </label>
                            <textarea
                              rows={3}
                              required
                              value={reviewComment}
                              onChange={(e) => setReviewComment(e.target.value)}
                              className="w-full p-3 text-[13px] rounded-[14px] border outline-none resize-none"
                              style={{
                                backgroundColor: theme.canvasBg,
                                borderColor: theme.borderColor,
                                color: theme.textPrimary,
                              }}
                            />
                          </div>

                          <button
                            type="submit"
                            disabled={reviewSubmitting}
                            className={`h-10 px-5 text-[13px] font-medium text-white inline-flex items-center gap-2 disabled:opacity-50 ${btnRadius}`}
                            style={{ backgroundColor: accent }}
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>
                              {reviewSubmitting
                                ? t(locale, 'saving')
                                : t(locale, 'storeReviewSubmitBtn')}
                            </span>
                          </button>
                        </form>
                      )}
                    </div>
                  </div>
                </section>

                {/* Related Products Strip */}
                {relatedProducts.length > 0 && (
                  <section
                    className="pt-8 border-t space-y-5"
                    style={{ borderColor: theme.borderColor }}
                  >
                    <h2 className="text-[19px] @xl:text-[22px] font-semibold tracking-tight">
                      {t(locale, 'storeRelatedProducts')}
                    </h2>
                    <div className="grid grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-3 gap-5">
                      {relatedProducts.map((rel) => {
                        const relImg = sanitizeSafeUrl(rel.imageUrl);
                        return (
                          <article
                            key={rel.id}
                            className={`group border overflow-hidden flex flex-col transition-all ${theme.cardRadiusClass}`}
                            style={{
                              backgroundColor: theme.surfaceBg,
                              borderColor: theme.borderColor,
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => openProductPage(rel)}
                              className="aspect-[4/3] w-full overflow-hidden flex items-center justify-center"
                              style={{ backgroundColor: theme.subtleSurfaceBg }}
                            >
                              {relImg ? (
                                <img
                                  src={relImg}
                                  alt={pickText(rel.name, locale)}
                                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                                />
                              ) : (
                                <Package
                                  className="w-8 h-8 opacity-35"
                                  style={{ color: theme.textMuted }}
                                />
                              )}
                            </button>
                            <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                              <div>
                                <div
                                  className="text-[11px] font-mono"
                                  style={{ color: theme.textMuted }}
                                >
                                  {rel.sku}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => openProductPage(rel)}
                                  className="text-start hover:underline block w-full"
                                >
                                  <h3 className="text-[15px] font-semibold mt-1 leading-snug">
                                    {pickText(rel.name, locale)}
                                  </h3>
                                </button>
                              </div>
                              <div className="flex items-center justify-between gap-2 pt-1">
                                <span className="text-[15px] font-semibold tabular-nums">
                                  {formatMoney(rel.unitPriceUsd, currency, locale)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => openProductPage(rel)}
                                  className="text-[12px] font-medium inline-flex items-center gap-1 hover:opacity-80"
                                  style={{ color: accent }}
                                >
                                  <span>{t(locale, 'storeProductDetailsBtn')}</span>
                                  <ForwardArrow className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </section>
                )}
              </div>
            );
          })()
        ) : (
          visibleSections.map((section) => {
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
                              <button
                                type="button"
                                onClick={() => openProductPage(product)}
                                className="w-16 h-16 @xl:w-20 @xl:h-20 rounded-[8px] overflow-hidden shrink-0 border flex items-center justify-center text-start"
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
                              </button>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <div
                                    className="text-[11px] font-mono tracking-tight truncate flex items-center gap-1.5"
                                    style={{ color: theme.textMuted }}
                                  >
                                    <span>{product.sku}</span>
                                    {product.categoryId && categoryById.get(product.categoryId) && (
                                      <>
                                        <span>·</span>
                                        <button
                                          type="button"
                                          onClick={() => setSelectedCategoryId(product.categoryId!)}
                                          className="font-sans font-medium hover:underline truncate"
                                          style={{ color: accent }}
                                        >
                                          {pickText(categoryById.get(product.categoryId)!.name, locale)}
                                        </button>
                                      </>
                                    )}
                                    {product.isFeatured ? ` · ${t(locale, 'storeFeaturedLabel')}` : ''}
                                  </div>
                                  {product.reviewCount && product.reviewCount > 0 ? (
                                    <button
                                      type="button"
                                      onClick={() => openProductPage(product)}
                                      className="inline-flex items-center gap-1 text-[11px] font-medium tabular-nums shrink-0"
                                      style={{ color: '#f59e0b' }}
                                    >
                                      <Star className="w-3 h-3 fill-current" />
                                      <span>{(product.averageRating ?? 0).toFixed(1)}</span>
                                      <span style={{ color: theme.textMuted }}>
                                        ({product.reviewCount})
                                      </span>
                                    </button>
                                  ) : null}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => openProductPage(product)}
                                  className="text-start hover:underline"
                                >
                                  <h3 className="text-[14px] @xl:text-[15px] font-semibold mt-0.5 leading-snug break-words">
                                    {pickText(product.name, locale)}
                                  </h3>
                                </button>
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
                            <button
                              type="button"
                              onClick={() => openProductPage(product)}
                              className="aspect-[4/3] w-full overflow-hidden relative flex items-center justify-center text-start"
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
                            </button>

                            <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                              <div>
                                <div className="flex items-center justify-between gap-2 text-[11px]">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span
                                      className="font-mono shrink-0"
                                      style={{ color: theme.textMuted }}
                                    >
                                      {product.sku}
                                    </span>
                                    {product.categoryId && categoryById.get(product.categoryId) && (
                                      <>
                                        <span style={{ color: theme.textMuted }}>·</span>
                                        <button
                                          type="button"
                                          onClick={() => setSelectedCategoryId(product.categoryId!)}
                                          className="font-medium hover:underline truncate"
                                          style={{ color: accent }}
                                        >
                                          {pickText(categoryById.get(product.categoryId)!.name, locale)}
                                        </button>
                                      </>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2">
                                    {product.reviewCount && product.reviewCount > 0 ? (
                                      <button
                                        type="button"
                                        onClick={() => openProductPage(product)}
                                        className="inline-flex items-center gap-1 font-medium tabular-nums"
                                        style={{ color: '#f59e0b' }}
                                      >
                                        <Star className="w-3 h-3 fill-current" />
                                        <span>{(product.averageRating ?? 0).toFixed(1)}</span>
                                        <span style={{ color: theme.textMuted }}>
                                          ({product.reviewCount})
                                        </span>
                                      </button>
                                    ) : null}
                                    {product.isFeatured && (
                                      <span
                                        className="font-medium"
                                        style={{ color: accent }}
                                      >
                                        {t(locale, 'storeFeaturedLabel')}
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => openProductPage(product)}
                                  className="text-start hover:underline block w-full"
                                >
                                  <h3 className="text-[16px] font-semibold mt-1.5 leading-snug">
                                    {pickText(product.name, locale)}
                                  </h3>
                                </button>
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

                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={outOfStock}
                                    onClick={() => handleProductPrimaryAction(product)}
                                    className={`flex-1 h-10 px-4 text-[13px] font-medium text-white flex items-center justify-center gap-2 disabled:opacity-40 transition-opacity hover:opacity-90 ${btnRadius}`}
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
                                  <button
                                    type="button"
                                    onClick={() => openProductPage(product)}
                                    className={`h-10 px-3 border flex items-center justify-center transition-colors hover:opacity-80 shrink-0 ${btnRadius}`}
                                    style={{
                                      borderColor: theme.borderColor,
                                      backgroundColor: theme.subtleSurfaceBg,
                                      color: theme.textPrimary,
                                    }}
                                    title={t(locale, 'storeProductDetailsBtn')}
                                  >
                                    <MessageSquare className="w-4 h-4" />
                                  </button>
                                </div>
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

          // 10. BLOG / JOURNAL ARTICLES
          if (section.type === 'blog_posts') {
            const title = pickSettingText(
              s,
              'title',
              locale,
              t(locale, 'webBlogSectionTitle'),
            );
            const subtitle = pickSettingText(s, 'subtitle', locale, '');
            const maxItems =
              typeof s.maxItems === 'number' && s.maxItems > 0 ? s.maxItems : 3;
            const visiblePosts = blogPosts.slice(0, maxItems);
            if (visiblePosts.length === 0 && !previewMode) return null;

            return (
              <section key={section.id} className="py-10 @2xl:py-14">
                <div className="max-w-[1280px] mx-auto px-4 @xl:px-6 @4xl:px-10">
                  <div className="mb-6 @2xl:mb-8">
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

                  {visiblePosts.length === 0 ? (
                    <div
                      className={`p-10 text-center border ${theme.cardRadiusClass}`}
                      style={{
                        backgroundColor: theme.surfaceBg,
                        borderColor: theme.borderColor,
                      }}
                    >
                      <BookOpen
                        className="w-7 h-7 mx-auto mb-2.5 opacity-40"
                        style={{ color: theme.textMuted }}
                      />
                      <p className="text-[13px]" style={{ color: theme.textMuted }}>
                        {t(locale, 'storeBlogEmpty')}
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-3 gap-5 @2xl:gap-6">
                      {visiblePosts.map((post) => {
                        const cover = sanitizeSafeUrl(post.coverImageUrl);
                        const postTitle = pickText(post.title, locale);
                        const postCategory = pickText(post.category, locale);
                        const postExcerpt = pickText(post.excerpt, locale);
                        const dateStr = post.publishedAt
                          ? new Date(post.publishedAt).toLocaleDateString(
                              locale === 'fa' ? 'fa-IR' : 'en-US',
                              { year: 'numeric', month: 'short', day: 'numeric' },
                            )
                          : '';

                        return (
                          <article
                            key={post.id}
                            className={`group border overflow-hidden flex flex-col transition-all ${theme.cardRadiusClass}`}
                            style={{
                              backgroundColor: theme.surfaceBg,
                              borderColor: theme.borderColor,
                            }}
                          >
                            {cover && (
                              <button
                                type="button"
                                onClick={() => handleSelectPost(post.slug)}
                                className="aspect-[16/10] w-full overflow-hidden block"
                                style={{ backgroundColor: theme.subtleSurfaceBg }}
                              >
                                <img
                                  src={cover}
                                  alt={postTitle}
                                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                                />
                              </button>
                            )}
                            <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                              <div>
                                <div
                                  className="flex items-center justify-between gap-2 text-[11px]"
                                  style={{ color: theme.textMuted }}
                                >
                                  <span
                                    className="font-medium truncate"
                                    style={{ color: accent }}
                                  >
                                    {postCategory}
                                  </span>
                                  {dateStr && (
                                    <span className="shrink-0 tabular-nums">{dateStr}</span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleSelectPost(post.slug)}
                                  className="text-start hover:underline block w-full"
                                >
                                  <h3 className="text-[16px] font-semibold mt-1.5 leading-snug">
                                    {postTitle}
                                  </h3>
                                </button>
                                {postExcerpt && (
                                  <p
                                    className="text-[13px] mt-2 leading-relaxed line-clamp-3"
                                    style={{ color: theme.textMuted }}
                                  >
                                    {postExcerpt}
                                  </p>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => handleSelectPost(post.slug)}
                                className="inline-flex items-center gap-1.5 text-[13px] font-medium self-start transition-opacity hover:opacity-80"
                                style={{ color: accent }}
                              >
                                <span>{t(locale, 'storeBlogReadMore')}</span>
                                <ForwardArrow className="w-3.5 h-3.5" />
                              </button>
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

          return null;
        })
        )}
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

            <div className="max-h-[340px] overflow-y-auto pe-0.5">
              <VariantMatrixSelector
                product={variantModalProduct}
                selectedVariantId={selectedVariantId}
                onSelectVariant={setSelectedVariantId}
                locale={locale}
                currency={currency}
                accent={accent}
                btnRadius={btnRadius}
                theme={theme}
                compact
              />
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
                disabled={(() => {
                  const chosen = variantModalProduct.variants.find(
                    (v) => v.id === selectedVariantId,
                  );
                  if (!chosen) return true;
                  const tracked =
                    variantModalProduct.trackInventory &&
                    variantModalProduct.itemType !== 'SERVICE';
                  return tracked && chosen.availableStock <= 0;
                })()}
                onClick={() => {
                  const chosen = variantModalProduct.variants.find(
                    (v) => v.id === selectedVariantId,
                  );
                  if (chosen) {
                    addToCart(variantModalProduct, chosen);
                    setVariantModalProduct(null);
                  }
                }}
                className={`h-10 px-5 text-[13px] font-medium text-white disabled:opacity-40 ${btnRadius}`}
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

      {/* Blog Article Reader Modal */}
      {activePost && (
        <div
          className={`${
            previewMode ? 'absolute' : 'fixed'
          } inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 @xl:p-6`}
        >
          <article
            className="w-full max-w-3xl max-h-[90vh] rounded-[22px] border shadow-2xl flex flex-col overflow-hidden"
            style={{
              backgroundColor: theme.canvasBg,
              borderColor: theme.borderColor,
              color: theme.textPrimary,
            }}
          >
            <div
              className="px-5 @xl:px-6 py-4 border-b flex items-center justify-between gap-3 shrink-0"
              style={{ borderColor: theme.borderColor }}
            >
              <div className="flex items-center gap-2 min-w-0 text-[12px]">
                <BookOpen className="w-4 h-4 shrink-0" style={{ color: accent }} />
                <span className="font-medium truncate" style={{ color: accent }}>
                  {pickText(activePost.category, locale)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleSelectPost(null)}
                className={`h-8 px-3 rounded-full text-[12px] font-medium inline-flex items-center gap-1.5 border ${
                  theme.isDark ? 'hover:bg-white/10' : 'hover:bg-black/5'
                }`}
                style={{ borderColor: theme.borderColor }}
              >
                <X className="w-3.5 h-3.5" />
                <span>{t(locale, 'storeBlogBackToStore')}</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 @xl:p-8 space-y-5">
              {sanitizeSafeUrl(activePost.coverImageUrl) && (
                <div
                  className={`aspect-[16/9] w-full overflow-hidden border ${theme.cardRadiusClass}`}
                  style={{ borderColor: theme.borderColor }}
                >
                  <img
                    src={sanitizeSafeUrl(activePost.coverImageUrl)}
                    alt={pickText(activePost.title, locale)}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <div>
                <h1 className="text-[22px] @xl:text-[28px] font-semibold tracking-tight leading-snug">
                  {pickText(activePost.title, locale)}
                </h1>
                <div
                  className="mt-2.5 flex flex-wrap items-center gap-4 text-[12px]"
                  style={{ color: theme.textMuted }}
                >
                  {activePost.authorName && (
                    <span className="inline-flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5" />
                      <span>{activePost.authorName}</span>
                    </span>
                  )}
                  {activePost.publishedAt && (
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>
                        {new Date(activePost.publishedAt).toLocaleDateString(
                          locale === 'fa' ? 'fa-IR' : 'en-US',
                          { year: 'numeric', month: 'long', day: 'numeric' },
                        )}
                      </span>
                    </span>
                  )}
                </div>
              </div>

              {pickText(activePost.excerpt, locale) && (
                <p
                  className="text-[15px] leading-relaxed font-medium"
                  style={{ color: theme.textMuted }}
                >
                  {pickText(activePost.excerpt, locale)}
                </p>
              )}

              <div
                className="pt-4 border-t text-[14px] @xl:text-[15px] leading-8 whitespace-pre-line"
                style={{ borderColor: theme.borderColor }}
              >
                {pickText(activePost.body, locale)}
              </div>
            </div>
          </article>
        </div>
      )}
    </div>
  );
}
