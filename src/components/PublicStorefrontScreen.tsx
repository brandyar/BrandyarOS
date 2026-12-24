import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2, X } from 'lucide-react';
import {
  apiCheckoutPublicStorefront,
  apiGetPublicStorefront,
  apiSubmitPublicProductReview,
  apiSubmitPublicStoreInquiry,
} from '../lib/api';
import { pickText } from '../lib/format';
import { getLocaleDirection, t } from '../lib/i18n';
import type { Locale, PublicStorefrontPayload } from '../types/os';
import {
  getProductRouteKey,
  StorefrontRenderer,
  type StorefrontCheckoutPayload,
  type StorefrontInquiryPayload,
  type StorefrontReviewPayload,
} from './storefront/StorefrontRenderer';

interface PublicStorefrontScreenProps {
  slug: string;
  showBackToWorkspace?: boolean;
  onOpenPortalToken: (token: string) => void;
  onOpenPaymentSim?: (txId: string) => void;
  onExitStorefront: () => void;
}

export function PublicStorefrontScreen({
  slug,
  showBackToWorkspace = false,
  onOpenPortalToken,
  onOpenPaymentSim,
  onExitStorefront,
}: PublicStorefrontScreenProps) {
  const [data, setData] = useState<PublicStorefrontPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [locale, setLocale] = useState<Locale>('fa');
  const [activePageSlug, setActivePageSlug] = useState<string>(() => {
    try {
      return new URLSearchParams(window.location.search).get('page')?.trim() || 'home';
    } catch {
      return 'home';
    }
  });
  const [activePostSlug, setActivePostSlug] = useState<string | null>(() => {
    try {
      return new URLSearchParams(window.location.search).get('post')?.trim() || null;
    } catch {
      return null;
    }
  });
  const [activeProductSlug, setActiveProductSlug] = useState<string | null>(() => {
    try {
      return new URLSearchParams(window.location.search).get('product')?.trim() || null;
    } catch {
      return null;
    }
  });
  const [activeCategorySlug, setActiveCategorySlug] = useState<string | null>(() => {
    try {
      return new URLSearchParams(window.location.search).get('category')?.trim() || null;
    } catch {
      return null;
    }
  });
  const [paymentBanner, setPaymentBanner] = useState<'paid' | 'failed' | null>(() => {
    try {
      const s = new URLSearchParams(window.location.search).get('paymentStatus');
      return s === 'paid' || s === 'failed' ? s : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    apiGetPublicStorefront(slug)
      .then((payload) => {
        if (!active) return;
        setData(payload);
        const defaultLoc: Locale = payload.workspace.locale || 'fa';
        setLocale(defaultLoc);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Storefront could not be loaded.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    document.documentElement.dir = getLocaleDirection(locale);
    document.documentElement.lang = locale;
  }, [locale]);

  const activePage = useMemo(() => {
    if (!data) return null;
    const matched = data.pages.find((p) => p.slug === activePageSlug);
    return matched ?? data.homePage;
  }, [data, activePageSlug]);

  // Keep browser tab title synchronized with active product / article / page / store
  useEffect(() => {
    if (!data) return;
    const brandName = pickText(data.store.brandName, locale);
    const brandTitle =
      (data.store.seoTitle ? pickText(data.store.seoTitle, locale) : '') || brandName;
    if (activeProductSlug) {
      const normalized = activeProductSlug.trim().toLowerCase();
      const prod = data.products.find(
        (p) =>
          (p.storeSlug && p.storeSlug.trim().toLowerCase() === normalized) ||
          getProductRouteKey(p).toLowerCase() === normalized ||
          p.sku.trim().toLowerCase() === normalized ||
          p.id === activeProductSlug,
      );
      if (prod) {
        const prodTitle =
          (prod.seoTitle ? pickText(prod.seoTitle, locale) : '') ||
          pickText(prod.name, locale);
        document.title = `${prodTitle} | ${brandName}`;
        return;
      }
    }
    if (activePostSlug) {
      const post = data.blogPosts.find((p) => p.slug === activePostSlug);
      if (post) {
        const postTitle =
          (post.seoTitle ? pickText(post.seoTitle, locale) : '') ||
          pickText(post.title, locale);
        document.title = `${postTitle} | ${brandName}`;
        return;
      }
    }
    if (activePage && !activePage.isHome) {
      const pageTitle =
        (activePage.seoTitle ? pickText(activePage.seoTitle, locale) : '') ||
        pickText(activePage.title, locale);
      document.title = `${pageTitle} | ${brandName}`;
      return;
    }
    document.title = brandTitle;
  }, [data, activePage, activePostSlug, activeProductSlug, locale]);

  const handleSelectPage = (nextSlug: string) => {
    setActivePageSlug(nextSlug);
    setActivePostSlug(null);
    setActiveProductSlug(null);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('post');
      url.searchParams.delete('product');
      if (nextSlug === 'home') {
        url.searchParams.delete('page');
      } else {
        url.searchParams.set('page', nextSlug);
      }
      window.history.replaceState(null, '', url.pathname + url.search);
    } catch {
      // ignore
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectPost = (nextPostSlug: string | null) => {
    setActivePostSlug(nextPostSlug);
    if (nextPostSlug) setActiveProductSlug(null);
    try {
      const url = new URL(window.location.href);
      if (nextPostSlug) {
        url.searchParams.delete('product');
        url.searchParams.set('post', nextPostSlug);
      } else {
        url.searchParams.delete('post');
      }
      window.history.replaceState(null, '', url.pathname + url.search);
    } catch {
      // ignore
    }
  };

  const handleSelectProduct = (nextProductSlug: string | null) => {
    setActiveProductSlug(nextProductSlug);
    if (nextProductSlug) setActivePostSlug(null);
    try {
      const url = new URL(window.location.href);
      if (nextProductSlug) {
        url.searchParams.delete('post');
        url.searchParams.set('product', nextProductSlug);
      } else {
        url.searchParams.delete('product');
      }
      window.history.replaceState(null, '', url.pathname + url.search);
    } catch {
      // ignore
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectCategory = (nextCategorySlug: string | null) => {
    setActiveCategorySlug(nextCategorySlug);
    try {
      const url = new URL(window.location.href);
      if (nextCategorySlug) {
        url.searchParams.set('category', nextCategorySlug);
      } else {
        url.searchParams.delete('category');
      }
      window.history.replaceState(null, '', url.pathname + url.search);
    } catch {
      // ignore
    }
  };

  const handleCheckout = async (payload: StorefrontCheckoutPayload) => {
    const result = await apiCheckoutPublicStorefront(slug, payload);
    apiGetPublicStorefront(slug)
      .then((fresh) => setData(fresh))
      .catch(() => {});
    return result;
  };

  const handleLeadInquiry = async (payload: StorefrontInquiryPayload) => {
    await apiSubmitPublicStoreInquiry(slug, payload);
  };

  const handleSubmitProductReview = async (payload: StorefrontReviewPayload) => {
    await apiSubmitPublicProductReview(slug, payload);
  };

  const handleOpenPaymentUrl = (url: string) => {
    try {
      const parsed = new URL(url, window.location.origin);
      const simId = parsed.searchParams.get('paymentSim');
      if (simId && onOpenPaymentSim) {
        onOpenPaymentSim(simId);
        return;
      }
    } catch {
      // fall through
    }
    window.location.href = url;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f5f5f7] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-[#6e6e73]">
          <Loader2 className="w-6 h-6 animate-spin" />
          <span className="text-[13px]">{t(locale, 'loading')}</span>
        </div>
      </div>
    );
  }

  if (error || !data || !activePage) {
    return (
      <div
        dir={locale === 'fa' ? 'rtl' : 'ltr'}
        className="min-h-screen bg-[#f5f5f7] flex items-center justify-center p-6"
      >
        <div className="max-w-md w-full bg-white rounded-[22px] border border-[#e5e5ea] p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 mx-auto flex items-center justify-center">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h1 className="text-[18px] font-semibold text-[#1d1d1f]">
            {t(locale, 'storeUnavailableTitle')}
          </h1>
          <p className="text-[13px] text-[#6e6e73] leading-relaxed">
            {error || t(locale, 'storeUnavailableDesc')}
          </p>
          <button
            type="button"
            onClick={onExitStorefront}
            className="h-10 px-5 rounded-full bg-[#1d1d1f] text-white text-[13px] font-medium inline-flex items-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t(locale, 'back')}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen relative">
      {paymentBanner && (
        <div
          dir={locale === 'fa' ? 'rtl' : 'ltr'}
          className={`px-4 py-3 text-[13px] flex items-center justify-between gap-3 ${
            paymentBanner === 'paid'
              ? 'bg-emerald-600 text-white'
              : 'bg-rose-600 text-white'
          }`}
        >
          <div className="flex items-center gap-2">
            {paymentBanner === 'paid' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>
              {paymentBanner === 'paid'
                ? t(locale, 'storePaymentSuccessBanner')
                : t(locale, 'storePaymentFailedBanner')}
            </span>
          </div>
          <button type="button" onClick={() => setPaymentBanner(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {showBackToWorkspace && (
        <button
          type="button"
          onClick={onExitStorefront}
          className="fixed bottom-5 start-5 z-40 h-10 px-4 rounded-full bg-[#1d1d1f]/90 hover:bg-[#1d1d1f] text-white text-[12px] font-medium shadow-lg backdrop-blur-md inline-flex items-center gap-2"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{t(locale, 'back')}</span>
        </button>
      )}
      <StorefrontRenderer
        store={data.store}
        sections={activePage.sections}
        pages={data.pages}
        activePageSlug={activePage.slug}
        onSelectPage={handleSelectPage}
        leadForms={data.leadForms}
        shippingMethods={data.shippingMethods}
        paymentMethods={data.paymentMethods}
        blogPosts={data.blogPosts}
        reviews={data.reviews}
        activePostSlug={activePostSlug}
        onSelectPost={handleSelectPost}
        activeProductSlug={activeProductSlug}
        onSelectProduct={handleSelectProduct}
        activeCategorySlug={activeCategorySlug}
        onSelectCategory={handleSelectCategory}
        categories={data.categories}
        products={data.products}
        locale={locale}
        currency={data.workspace.currency}
        onLocaleChange={setLocale}
        onCheckout={handleCheckout}
        onSubmitLeadInquiry={handleLeadInquiry}
        onSubmitProductReview={handleSubmitProductReview}
        onOpenPortalToken={onOpenPortalToken}
        onOpenPaymentUrl={handleOpenPaymentUrl}
      />
    </div>
  );
}
