import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  FileSignature,
  FileText,
  FolderOpen,
  Globe,
  Loader2,
  Printer,
  Receipt,
  ShoppingBag,
  Store,
} from 'lucide-react';
import {
  apiAcceptPublicPortalQuote,
  apiGetPublicCustomerPortal,
} from '../lib/api';
import { formatDate, formatMoney, pickText } from '../lib/format';
import { DEFAULT_PLATFORM_LANGUAGES, getLocaleDirection, t } from '../lib/i18n';
import type { Locale, PublicCustomerPortalPayload } from '../types/os';

interface PublicCustomerPortalScreenProps {
  portalToken: string;
  showBackToWorkspace?: boolean;
  onOpenStoreSlug: (slug: string) => void;
  onExitPortal: () => void;
}

type PortalTab = 'orders' | 'invoices' | 'quotes' | 'contracts' | 'files';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function PublicCustomerPortalScreen({
  portalToken,
  showBackToWorkspace = false,
  onOpenStoreSlug,
  onExitPortal,
}: PublicCustomerPortalScreenProps) {
  const [data, setData] = useState<PublicCustomerPortalPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [locale, setLocale] = useState<Locale>('fa');
  const [activeTab, setActiveTab] = useState<PortalTab>('orders');
  const [acceptingQuoteId, setAcceptingQuoteId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [printingInvoiceId, setPrintingInvoiceId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    apiGetPublicCustomerPortal(portalToken)
      .then((payload) => {
        if (!active) return;
        setData(payload);
        setLocale(payload.workspace.locale || 'fa');
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Customer portal link is invalid or expired.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [portalToken]);

  useEffect(() => {
    document.documentElement.dir = getLocaleDirection(locale);
    document.documentElement.lang = locale;
  }, [locale]);

  const handleAcceptQuote = async (quoteId: string) => {
    setAcceptingQuoteId(quoteId);
    setActionMsg(null);
    try {
      const updated = await apiAcceptPublicPortalQuote(portalToken, quoteId);
      setData(updated);
      setActionMsg(t(locale, 'portalQuoteAcceptedSuccess'));
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : t(locale, 'portalQuoteAcceptFailed'));
    } finally {
      setAcceptingQuoteId(null);
    }
  };

  const handlePrintInvoice = (invoiceId: string) => {
    setPrintingInvoiceId(invoiceId);
    window.setTimeout(() => {
      window.print();
      window.setTimeout(() => setPrintingInvoiceId(null), 400);
    }, 80);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f5f5f7] flex items-center justify-center p-6 dark:bg-[#111113]">
        <div className="flex flex-col items-center gap-3 text-[#6e6e73] dark:text-[#a1a1a6]">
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
        className="min-h-screen bg-[#f5f5f7] flex items-center justify-center p-6 dark:bg-[#111113]"
      >
        <div className="max-w-md w-full bg-white rounded-[22px] border border-[#e5e5ea] p-8 text-center space-y-4 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
          <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 mx-auto flex items-center justify-center dark:bg-rose-500/15 dark:text-rose-400">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h1 className="text-[18px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
            {t(locale, 'portalUnavailableTitle')}
          </h1>
          <p className="text-[13px] text-[#6e6e73] leading-relaxed dark:text-[#a1a1a6]">
            {error || t(locale, 'portalUnavailableDesc')}
          </p>
          <button
            type="button"
            onClick={onExitPortal}
            className="h-10 px-5 rounded-full bg-[#1d1d1f] text-white text-[13px] font-medium inline-flex items-center gap-2 dark:bg-[#f5f5f7] dark:text-[#1d1d1f]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t(locale, 'back')}</span>
          </button>
        </div>
      </div>
    );
  }

  const accent = data.accentColor || '#0071e3';
  const currency = data.workspace.currency;
  const calendar = data.workspace.calendar;
  const brandTitle = data.storeBrandName
    ? pickText(data.storeBrandName, locale)
    : pickText(data.workspace.name, locale);

  const openBalanceUsd = data.invoices.reduce(
    (sum, inv) => sum + Math.max(0, inv.totalUsd - inv.paidUsd),
    0,
  );
  const pendingQuotesCount = data.quotes.filter(
    (q) => q.status === 'draft' || q.status === 'sent',
  ).length;
  const activeContractsCount = data.contracts.filter(
    (c) => c.status === 'active' || c.status === 'expiring',
  ).length;

  const printingInvoice = printingInvoiceId
    ? data.invoices.find((i) => i.id === printingInvoiceId)
    : null;

  const tabs: Array<{ id: PortalTab; label: string; count: number; icon: typeof ShoppingBag }> = [
    { id: 'orders', label: t(locale, 'portalTabOrders'), count: data.orders.length, icon: ShoppingBag },
    { id: 'invoices', label: t(locale, 'portalTabInvoices'), count: data.invoices.length, icon: Receipt },
    { id: 'quotes', label: t(locale, 'portalTabQuotes'), count: data.quotes.length, icon: FileText },
    { id: 'contracts', label: t(locale, 'portalTabContracts'), count: data.contracts.length, icon: FileSignature },
    { id: 'files', label: t(locale, 'portalTabFiles'), count: data.files.length, icon: FolderOpen },
  ];

  return (
    <div
      dir={locale === 'fa' ? 'rtl' : 'ltr'}
      className="min-h-screen bg-[#f5f5f7] text-[#1d1d1f] dark:bg-[#111113] dark:text-[#f5f5f7]"
    >
      {/* Print-Only Official Invoice View */}
      {printingInvoice && (
        <div className="hidden print:block p-8 bg-white text-[#1d1d1f] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]">
          <div className="flex items-start justify-between border-b border-[#d2d2d7] pb-5 mb-6 dark:border-[#38383a]">
            <div>
              <h1 className="text-2xl font-bold">{brandTitle}</h1>
              <p className="text-sm text-[#6e6e73] mt-1 dark:text-[#a1a1a6]">
                {t(locale, 'portalOfficialInvoice')}
              </p>
            </div>
            <div className="text-end text-sm">
              <div className="font-mono font-semibold text-base">
                {printingInvoice.number}
              </div>
              <div className="text-[#6e6e73] dark:text-[#a1a1a6]">
                {formatDate(printingInvoice.issuedAt, calendar, locale)}
              </div>
            </div>
          </div>

          <div className="mb-6 text-sm space-y-1">
            <div className="font-semibold">{pickText(data.party.name, locale)}</div>
            {data.party.phone && <div dir="ltr">{data.party.phone}</div>}
            {data.party.email && <div dir="ltr">{data.party.email}</div>}
          </div>

          <table className="w-full text-sm border-collapse mb-6">
            <thead>
              <tr className="border-b border-[#d2d2d7] text-[#6e6e73] dark:border-[#38383a] dark:text-[#a1a1a6]">
                <th className="py-2 text-start">{t(locale, 'description')}</th>
                <th className="py-2 text-center">{t(locale, 'quantity')}</th>
                <th className="py-2 text-end">{t(locale, 'unitPrice')}</th>
                <th className="py-2 text-end">{t(locale, 'total')}</th>
              </tr>
            </thead>
            <tbody>
              {printingInvoice.lines.map((line, i) => (
                <tr key={i} className="border-b border-[#ececf0]">
                  <td className="py-2.5">{line.description}</td>
                  <td className="py-2.5 text-center tabular-nums">{line.quantity}</td>
                  <td className="py-2.5 text-end tabular-nums">
                    {formatMoney(line.unitPriceUsd, currency, locale)}
                  </td>
                  <td className="py-2.5 text-end tabular-nums font-medium">
                    {formatMoney(line.quantity * line.unitPriceUsd, currency, locale)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="ms-auto max-w-xs space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span className="text-[#6e6e73] dark:text-[#a1a1a6]">{t(locale, 'storeSubtotal')}</span>
              <span className="tabular-nums">
                {formatMoney(printingInvoice.subtotalUsd, currency, locale)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#6e6e73] dark:text-[#a1a1a6]">{t(locale, 'tax')}</span>
              <span className="tabular-nums">
                {formatMoney(printingInvoice.taxUsd, currency, locale)}
              </span>
            </div>
            <div className="flex justify-between font-bold text-base pt-2 border-t border-[#d2d2d7] dark:border-[#38383a]">
              <span>{t(locale, 'total')}</span>
              <span className="tabular-nums">
                {formatMoney(printingInvoice.totalUsd, currency, locale)}
              </span>
            </div>
            <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
              <span>{t(locale, 'paid')}</span>
              <span className="tabular-nums">
                {formatMoney(printingInvoice.paidUsd, currency, locale)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Main Interactive Screen (hidden while printing invoice) */}
      <div className={printingInvoice ? 'print:hidden' : ''}>
        {showBackToWorkspace && (
          <button
            type="button"
            onClick={onExitPortal}
            className="fixed bottom-5 start-5 z-40 h-10 px-4 rounded-full bg-[#1d1d1f]/90 hover:bg-[#1d1d1f] text-white text-[12px] font-medium shadow-lg backdrop-blur-md inline-flex items-center gap-2 print:hidden"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t(locale, 'back')}</span>
          </button>
        )}
        <header className="sticky top-0 z-20 h-[68px] bg-white/90 backdrop-blur-md border-b border-[#e5e5ea] dark:bg-[#1c1c1e]/90 dark:border-[#2c2c2e]">
          <div className="max-w-[1160px] h-full mx-auto px-4 sm:px-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-9 h-9 rounded-[11px] text-white font-semibold text-[15px] flex items-center justify-center shrink-0"
                style={{ backgroundColor: accent }}
              >
                {brandTitle.slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="text-[15px] font-semibold truncate">{brandTitle}</div>
                <div className="text-[11px] text-[#6e6e73] truncate dark:text-[#a1a1a6]">
                  {t(locale, 'portalHeaderSubtitle')}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {data.storeSlug && (
                <button
                  type="button"
                  onClick={() => onOpenStoreSlug(data.storeSlug!)}
                  className="h-9 px-3.5 rounded-full border border-[#d2d2d7] bg-white text-[12px] font-medium text-[#1d1d1f] inline-flex items-center gap-1.5 hover:bg-[#f5f5f7] dark:border-[#38383a] dark:bg-[#1c1c1e] dark:text-[#f5f5f7] dark:hover:bg-[#2c2c2e]"
                >
                  <Store className="w-3.5 h-3.5" />
                  <span>{t(locale, 'portalVisitStore')}</span>
                </button>
              )}
              <div className="relative inline-flex items-center">
                <Globe className="w-3.5 h-3.5 pointer-events-none absolute start-3 text-[#6e6e73] dark:text-[#a1a1a6]" />
                <select
                  value={locale}
                  onChange={(e) => setLocale(e.target.value as Locale)}
                  aria-label={t(locale, 'languageLabel')}
                  className="h-9 ps-8 pe-6 rounded-full border border-[#d2d2d7] bg-white text-[12px] font-medium hover:bg-[#f5f5f7] appearance-none cursor-pointer dark:border-[#38383a] dark:bg-[#1c1c1e] dark:hover:bg-[#2c2c2e]"
                >
                  {DEFAULT_PLATFORM_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.nameNative}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </header>

        <main className="max-w-[1160px] mx-auto px-4 sm:px-6 py-8 space-y-6">
          {/* Customer Welcome & KPI Strip */}
          <div className="bg-white rounded-[20px] border border-[#e5e5ea] p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
            <div>
              <p className="text-[11px] font-mono text-[#6e6e73] dark:text-[#a1a1a6]">
                {data.party.code}
              </p>
              <h1 className="text-[22px] sm:text-[26px] font-semibold tracking-tight mt-0.5">
                {pickText(data.party.name, locale)}
              </h1>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[#6e6e73] mt-1.5 dark:text-[#a1a1a6]">
                {pickText(data.party.contactName, locale) && (
                  <span>{pickText(data.party.contactName, locale)}</span>
                )}
                {data.party.phone && <span dir="ltr">{data.party.phone}</span>}
                {data.party.email && <span dir="ltr">{data.party.email}</span>}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 shrink-0">
              <div className="px-4 py-3 rounded-[14px] bg-[#f5f5f7] dark:bg-[#2c2c2e]">
                <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  {t(locale, 'portalTabOrders')}
                </div>
                <div className="text-[18px] font-semibold tabular-nums mt-0.5">
                  {data.orders.length}
                </div>
              </div>
              <div className="px-4 py-3 rounded-[14px] bg-[#f5f5f7] dark:bg-[#2c2c2e]">
                <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  {t(locale, 'portalOpenBalance')}
                </div>
                <div className="text-[18px] font-semibold tabular-nums mt-0.5">
                  {formatMoney(openBalanceUsd, currency, locale)}
                </div>
              </div>
              <div className="px-4 py-3 rounded-[14px] bg-[#f5f5f7] dark:bg-[#2c2c2e]">
                <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  {t(locale, 'portalPendingQuotes')}
                </div>
                <div className="text-[18px] font-semibold tabular-nums mt-0.5">
                  {pendingQuotesCount}
                </div>
              </div>
              <div className="px-4 py-3 rounded-[14px] bg-[#f5f5f7] dark:bg-[#2c2c2e]">
                <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  {t(locale, 'portalActiveContracts')}
                </div>
                <div className="text-[18px] font-semibold tabular-nums mt-0.5">
                  {activeContractsCount}
                </div>
              </div>
            </div>
          </div>

          {actionMsg && (
            <div className="px-4 py-3 rounded-[14px] bg-emerald-50 border border-emerald-200 text-emerald-800 text-[13px] flex items-center gap-2 dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{actionMsg}</span>
            </div>
          )}

          {/* Section Tabs */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className="h-10 px-4 rounded-full text-[13px] font-medium inline-flex items-center gap-2 whitespace-nowrap border transition-colors"
                  style={{
                    backgroundColor: active ? accent : '#ffffff',
                    borderColor: active ? accent : '#e5e5ea',
                    color: active ? '#ffffff' : '#1d1d1f',
                  }}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                  <span className="text-[11px] opacity-75 tabular-nums">
                    ({tab.count})
                  </span>
                </button>
              );
            })}
          </div>

          {/* ORDERS TAB */}
          {activeTab === 'orders' && (
            <div className="space-y-4">
              {data.orders.length === 0 ? (
                <div className="bg-white rounded-[18px] border border-[#e5e5ea] p-10 text-center text-[13px] text-[#6e6e73] dark:bg-[#1c1c1e] dark:border-[#2c2c2e] dark:text-[#a1a1a6]">
                  {t(locale, 'portalNoOrders')}
                </div>
              ) : (
                data.orders.map((order) => {
                  const steps = ['draft', 'confirmed', 'paid'] as const;
                  const currentStepIdx = Math.max(
                    0,
                    steps.indexOf(order.status as (typeof steps)[number]),
                  );
                  return (
                    <div
                      key={order.id}
                      className="bg-white rounded-[18px] border border-[#e5e5ea] p-5 space-y-4 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="font-mono text-[14px] font-semibold">
                            {order.number}
                          </div>
                          <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                            {formatDate(order.createdAt, calendar, locale)}
                          </div>
                        </div>
                        <div className="text-end">
                          <div className="text-[16px] font-semibold tabular-nums">
                            {formatMoney(order.totalUsd, currency, locale)}
                          </div>
                          <div className="text-[12px] font-medium" style={{ color: accent }}>
                            {t(
                              locale,
                              order.status === 'paid'
                                ? 'paid'
                                : order.status === 'confirmed'
                                  ? 'statusConfirmed'
                                  : 'statusDraft',
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Order Progress Stepper */}
                      <div className="grid grid-cols-3 gap-2">
                        {steps.map((step, idx) => {
                          const reached = idx <= currentStepIdx;
                          return (
                            <div key={step} className="space-y-1">
                              <div
                                className="h-1.5 rounded-full"
                                style={{
                                  backgroundColor: reached ? accent : '#e5e5ea',
                                }}
                              />
                              <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                                {t(
                                  locale,
                                  step === 'paid'
                                    ? 'paid'
                                    : step === 'confirmed'
                                      ? 'statusConfirmed'
                                      : 'statusDraft',
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="border-t border-[#f0f0f3] pt-3 space-y-1.5 text-[13px] dark:border-[#2c2c2e]">
                        {order.lines.map((line, i) => (
                          <div key={i} className="flex items-center justify-between gap-3">
                            <span>
                              {pickText(line.itemName, locale)} × {line.quantity}
                            </span>
                            <span className="tabular-nums text-[#6e6e73] dark:text-[#a1a1a6]">
                              {formatMoney(
                                line.quantity * line.unitPriceUsd,
                                currency,
                                locale,
                              )}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* INVOICES TAB */}
          {activeTab === 'invoices' && (
            <div className="space-y-4">
              {data.invoices.length === 0 ? (
                <div className="bg-white rounded-[18px] border border-[#e5e5ea] p-10 text-center text-[13px] text-[#6e6e73] dark:bg-[#1c1c1e] dark:border-[#2c2c2e] dark:text-[#a1a1a6]">
                  {t(locale, 'portalNoInvoices')}
                </div>
              ) : (
                data.invoices.map((inv) => {
                  const remaining = Math.max(0, inv.totalUsd - inv.paidUsd);
                  const pct =
                    inv.totalUsd > 0
                      ? Math.min(100, Math.round((inv.paidUsd / inv.totalUsd) * 100))
                      : 100;
                  return (
                    <div
                      key={inv.id}
                      className="bg-white rounded-[18px] border border-[#e5e5ea] p-5 space-y-4 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="font-mono text-[14px] font-semibold">
                            {inv.number}
                          </div>
                          <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                            {t(locale, 'issuedAt')}: {formatDate(inv.issuedAt, calendar, locale)} ·{' '}
                            {t(locale, 'dueDate')}: {formatDate(inv.dueDate, calendar, locale)}
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="text-end">
                            <div className="text-[16px] font-semibold tabular-nums">
                              {formatMoney(inv.totalUsd, currency, locale)}
                            </div>
                            <div className="text-[11px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                              {remaining > 0
                                ? `${t(locale, 'portalRemainingBalance')}: ${formatMoney(remaining, currency, locale)}`
                                : t(locale, 'paid')}
                            </div>
                          </div>
                          {remaining > 0 && inv.paymentUrl && (
                            <a
                              href={inv.paymentUrl}
                              className="h-9 px-4 rounded-full text-white text-[12px] font-medium inline-flex items-center gap-1.5 transition-opacity hover:opacity-90"
                              style={{ backgroundColor: accent }}
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              <span>{locale === 'fa' ? 'پرداخت آنلاین' : 'Pay Now'}</span>
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => handlePrintInvoice(inv.id)}
                            className="h-9 px-3.5 rounded-full border border-[#d2d2d7] text-[12px] font-medium inline-flex items-center gap-1.5 hover:bg-[#f5f5f7] dark:border-[#38383a] dark:hover:bg-[#2c2c2e]"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>{t(locale, 'print')}</span>
                          </button>
                        </div>
                      </div>

                      <div className="h-1.5 rounded-full bg-[#ececf0] dark:bg-[#38383a] overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: remaining === 0 ? '#16a34a' : accent,
                          }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* QUOTES TAB */}
          {activeTab === 'quotes' && (
            <div className="space-y-4">
              {data.quotes.length === 0 ? (
                <div className="bg-white rounded-[18px] border border-[#e5e5ea] p-10 text-center text-[13px] text-[#6e6e73] dark:bg-[#1c1c1e] dark:border-[#2c2c2e] dark:text-[#a1a1a6]">
                  {t(locale, 'portalNoQuotes')}
                </div>
              ) : (
                data.quotes.map((q) => {
                  const canAccept =
                    data.enableOnlineQuoteAccept &&
                    (q.status === 'draft' || q.status === 'sent');
                  return (
                    <div
                      key={q.id}
                      className="bg-white rounded-[18px] border border-[#e5e5ea] p-5 space-y-4 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="font-mono text-[14px] font-semibold">
                            {q.number}
                          </div>
                          <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                            {t(locale, 'validUntil')}: {formatDate(q.validUntil, calendar, locale)}
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="text-end">
                            <div className="text-[16px] font-semibold tabular-nums">
                              {formatMoney(q.totalUsd, currency, locale)}
                            </div>
                            <div className="text-[11px] font-medium text-[#6e6e73] uppercase dark:text-[#a1a1a6]">
                              {q.status}
                            </div>
                          </div>
                          {canAccept && (
                            <button
                              type="button"
                              disabled={acceptingQuoteId === q.id}
                              onClick={() => handleAcceptQuote(q.id)}
                              className="h-9 px-4 rounded-full text-white text-[12px] font-medium disabled:opacity-50"
                              style={{ backgroundColor: accent }}
                            >
                              {acceptingQuoteId === q.id
                                ? t(locale, 'saving')
                                : t(locale, 'portalAcceptQuoteBtn')}
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="border-t border-[#f0f0f3] pt-3 space-y-1.5 text-[13px] dark:border-[#2c2c2e]">
                        {q.lines.map((line, i) => (
                          <div key={i} className="flex items-center justify-between gap-3">
                            <span>
                              {line.description} × {line.quantity}
                            </span>
                            <span className="tabular-nums text-[#6e6e73] dark:text-[#a1a1a6]">
                              {formatMoney(
                                line.quantity * line.unitPriceUsd,
                                currency,
                                locale,
                              )}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* CONTRACTS TAB */}
          {activeTab === 'contracts' && (
            <div className="space-y-4">
              {data.contracts.length === 0 ? (
                <div className="bg-white rounded-[18px] border border-[#e5e5ea] p-10 text-center text-[13px] text-[#6e6e73] dark:bg-[#1c1c1e] dark:border-[#2c2c2e] dark:text-[#a1a1a6]">
                  {t(locale, 'portalNoContracts')}
                </div>
              ) : (
                data.contracts.map((c) => (
                  <div
                    key={c.id}
                    className="bg-white rounded-[18px] border border-[#e5e5ea] p-5 space-y-4 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-[15px] font-semibold">{c.title}</div>
                        <div className="text-[12px] text-[#6e6e73] font-mono dark:text-[#a1a1a6]">
                          {c.number} · {formatDate(c.startDate, calendar, locale)}
                          {c.endDate ? ` → ${formatDate(c.endDate, calendar, locale)}` : ''}
                        </div>
                      </div>
                      <div className="text-end">
                        <div className="text-[16px] font-semibold tabular-nums">
                          {formatMoney(c.totalUsd, currency, locale)}
                        </div>
                        <div className="text-[11px] uppercase text-[#6e6e73] dark:text-[#a1a1a6]">
                          {c.status}
                        </div>
                      </div>
                    </div>

                    {c.milestones.length > 0 && (
                      <div className="border-t border-[#f0f0f3] pt-3 space-y-2 dark:border-[#2c2c2e]">
                        {c.milestones.map((m) => (
                          <div
                            key={m.id}
                            className="flex items-center justify-between gap-3 text-[13px]"
                          >
                            <div>
                              <span className="font-medium">{m.title}</span>
                              <span className="text-[11px] text-[#6e6e73] ms-2 dark:text-[#a1a1a6]">
                                ({formatDate(m.dueDate, calendar, locale)})
                              </span>
                            </div>
                            <div className="flex items-center gap-3 tabular-nums">
                              <span>{formatMoney(m.amountUsd, currency, locale)}</span>
                              <span className="text-[11px] uppercase text-[#6e6e73] dark:text-[#a1a1a6]">
                                {m.status}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* FILES TAB */}
          {activeTab === 'files' && (
            <div className="bg-white rounded-[18px] border border-[#e5e5ea] divide-y divide-[#f0f0f3] dark:bg-[#1c1c1e] dark:border-[#2c2c2e] dark:divide-[#2c2c2e]">
              {data.files.length === 0 ? (
                <div className="p-10 text-center text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  {t(locale, 'portalNoFiles')}
                </div>
              ) : (
                data.files.map((file) => (
                  <div
                    key={file.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 text-[13px]"
                  >
                    <div className="min-w-0">
                      <div className="font-medium truncate">{file.name}</div>
                      <div className="text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        {formatBytes(file.sizeBytes)} ·{' '}
                        {formatDate(file.createdAt, calendar, locale)}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
