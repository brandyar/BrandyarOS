import { useEffect, useState } from 'react';
import { AlertCircle, ArrowLeft, Loader2 } from 'lucide-react';
import {
  apiCheckoutPublicStorefront,
  apiGetPublicStorefront,
} from '../lib/api';
import { t } from '../lib/i18n';
import type { Locale, PublicStorefrontPayload } from '../types/os';
import {
  StorefrontRenderer,
  type StorefrontCheckoutPayload,
} from './storefront/StorefrontRenderer';

interface PublicStorefrontScreenProps {
  slug: string;
  showBackToWorkspace?: boolean;
  onOpenPortalToken: (token: string) => void;
  onExitStorefront: () => void;
}

export function PublicStorefrontScreen({
  slug,
  showBackToWorkspace = false,
  onOpenPortalToken,
  onExitStorefront,
}: PublicStorefrontScreenProps) {
  const [data, setData] = useState<PublicStorefrontPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [locale, setLocale] = useState<Locale>('fa');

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

  const handleCheckout = async (payload: StorefrontCheckoutPayload) => {
    const result = await apiCheckoutPublicStorefront(slug, payload);
    // Refresh stock counts in background
    apiGetPublicStorefront(slug)
      .then((fresh) => setData(fresh))
      .catch(() => {});
    return result;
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

  if (error || !data) {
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
        sections={data.homePage.sections}
        categories={data.categories}
        products={data.products}
        locale={locale}
        currency={data.workspace.currency}
        onLocaleChange={setLocale}
        onCheckout={handleCheckout}
        onOpenPortalToken={onOpenPortalToken}
      />
    </div>
  );
}
