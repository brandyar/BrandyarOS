import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2, X } from 'lucide-react';
import {
  apiCheckoutPublicStorefront,
  apiGetPublicStorefront,
  apiSubmitPublicStoreInquiry,
} from '../lib/api';
import { t } from '../lib/i18n';
import type { Locale, PublicStorefrontPayload } from '../types/os';
import {
  StorefrontRenderer,
  type StorefrontCheckoutPayload,
  type StorefrontInquiryPayload,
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
        const defaultLoc: Locale = payload.workspace.locale === 'en' ? 'en' : 'fa';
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
    document.documentElement.dir = locale === 'fa' ? 'rtl' : 'ltr';
    document.documentElement.lang = locale;
  }, [locale]);

  const activePage = useMemo(() => {
    if (!data) return null;
    const matched = data.pages.find((p) => p.slug === activePageSlug);
    return matched ?? data.homePage;
  }, [data, activePageSlug]);

  const handleSelectPage = (nextSlug: string) => {
    setActivePageSlug(nextSlug);
    try {
      const url = new URL(window.location.href);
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
        categories={data.categories}
        products={data.products}
        locale={locale}
        currency={data.workspace.currency}
        onLocaleChange={setLocale}
        onCheckout={handleCheckout}
        onSubmitLeadInquiry={handleLeadInquiry}
        onOpenPortalToken={onOpenPortalToken}
        onOpenPaymentUrl={handleOpenPaymentUrl}
      />
    </div>
  );
}
