import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  FileCode2,
  Loader2,
  Send,
  X,
} from 'lucide-react';
import {
  apiDownloadEInvoiceFile,
  apiGetTaxComplianceOverview,
  apiPrepareEInvoice,
  apiSaveTaxComplianceProfile,
  apiUpdateEInvoiceStatus,
  type EInvoiceStatus,
  type TaxComplianceOverview,
} from '../../../lib/api';
import { formatDate, formatMoney, formatNumber } from '../../../lib/format';
import { useWorkspace } from '../../../store/useWorkspaceStore';
import { ResponsiveDataView } from '../../ui/ResponsiveDataView';

const INPUT_CLASS =
  'w-full px-3.5 py-2 text-[13.5px] bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[12px] focus:outline-none focus:bg-white focus:border-[#0071e3] focus:ring-2 focus:ring-[#0071e3]/15 transition-colors dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]';

function complianceStatusLabel(status: EInvoiceStatus, isFa: boolean): string {
  switch (status) {
    case 'draft':
      return isFa ? 'آماده‌سازی نشده' : 'Not Prepared';
    case 'ready':
      return isFa ? 'آماده ارسال' : 'Ready to Submit';
    case 'submitted':
      return isFa ? 'ارسال شده' : 'Submitted';
    case 'accepted':
      return isFa ? 'تأیید نهایی' : 'Accepted';
    case 'rejected':
      return isFa ? 'رد شده' : 'Rejected';
  }
}

function complianceStatusColor(status: EInvoiceStatus): string {
  switch (status) {
    case 'accepted':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'submitted':
      return 'text-[#0071e3] dark:text-[#2997ff]';
    case 'ready':
      return 'text-amber-700 dark:text-amber-400';
    case 'rejected':
      return 'text-rose-700 dark:text-rose-400';
    default:
      return 'text-[#86868b] dark:text-[#8e8e93]';
  }
}

export function TaxCompliancePanel() {
  const { state, authToken, hasPermission } = useWorkspace();
  const { locale, calendar, currency, countryPack, countryCode } = state.config;
  const isFa = locale === 'fa';
  const isIran = countryCode === 'IR' || countryPack === 'pack-ir-essentials';
  const canPay = hasPermission('finance:pay');

  const [data, setData] = useState<TaxComplianceOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Profile form fields
  const [legalName, setLegalName] = useState('');
  const [economicCode, setEconomicCode] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [branchCode, setBranchCode] = useState('0000');
  const [postalCode, setPostalCode] = useState('');
  const [address, setAddress] = useState('');
  const [moadianMemoryId, setMoadianMemoryId] = useState('');
  const [moadianMode, setMoadianMode] = useState<'sandbox' | 'production'>('sandbox');
  const [globalScheme, setGlobalScheme] = useState<
    'UBL_2_1' | 'PEPPOL_BIS_3' | 'ZATCA_V2'
  >('UBL_2_1');
  const [peppolEndpointId, setPeppolEndpointId] = useState('');
  const [defaultInvoiceType, setDefaultInvoiceType] = useState<1 | 2>(1);
  const [savingProfile, setSavingProfile] = useState(false);

  // Per-invoice buyer tax ID quick override
  const [buyerTaxEdits, setBuyerTaxEdits] = useState<Record<string, string>>({});

  const hydrateProfile = (overview: TaxComplianceOverview) => {
    setLegalName(overview.profile.legalName);
    setEconomicCode(overview.profile.economicCode);
    setNationalId(overview.profile.nationalId);
    setBranchCode(overview.profile.branchCode || '0000');
    setPostalCode(overview.profile.postalCode);
    setAddress(overview.profile.address);
    setMoadianMemoryId(overview.profile.moadianMemoryId);
    setMoadianMode(overview.profile.moadianMode);
    setGlobalScheme(overview.profile.globalScheme);
    setPeppolEndpointId(overview.profile.peppolEndpointId);
    setDefaultInvoiceType(overview.profile.defaultInvoiceType === 2 ? 2 : 1);
  };

  const loadOverview = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError(null);
    try {
      const overview = await apiGetTaxComplianceOverview(authToken);
      setData(overview);
      hydrateProfile(overview);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isFa
            ? 'خطا در بارگذاری پرونده مالیاتی'
            : 'Failed to load tax compliance overview',
      );
    } finally {
      setLoading(false);
    }
  }, [authToken, isFa]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview, countryPack]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!authToken || !canPay) return;
    setSavingProfile(true);
    setError(null);
    setSavedNotice(false);
    try {
      const updated = await apiSaveTaxComplianceProfile(authToken, {
        legalName,
        economicCode,
        nationalId,
        branchCode,
        postalCode,
        address,
        moadianMemoryId,
        moadianMode,
        globalScheme,
        peppolEndpointId,
        defaultInvoiceType,
      });
      setData(updated);
      hydrateProfile(updated);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save tax profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePrepare = async (invoiceId: string, invoiceType: 1 | 2) => {
    if (!authToken || !canPay) return;
    setBusyId(invoiceId);
    setError(null);
    try {
      const updated = await apiPrepareEInvoice(authToken, invoiceId, {
        invoiceType,
        buyerTaxId: buyerTaxEdits[invoiceId],
      });
      setData(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to prepare e-invoice.');
    } finally {
      setBusyId(null);
    }
  };

  const handleStatusChange = async (
    invoiceId: string,
    status: EInvoiceStatus,
  ) => {
    if (!authToken || !canPay) return;
    setBusyId(invoiceId);
    setError(null);
    try {
      const updated = await apiUpdateEInvoiceStatus(authToken, invoiceId, {
        status,
      });
      setData(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDownload = async (invoiceId: string) => {
    if (!authToken) return;
    setBusyId(`dl_${invoiceId}`);
    setError(null);
    try {
      const { filename, blob } = await apiDownloadEInvoiceFile(
        authToken,
        invoiceId,
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setBusyId(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-12 flex items-center justify-center gap-2.5 text-[13.5px] text-[#6e6e73] dark:bg-[#1c1c1e] dark:border-[#38383a]/60 dark:text-[#a1a1a6]">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>
          {isFa ? 'در حال بارگذاری زیرساخت فاکتور الکترونیک...' : 'Loading e-invoicing...'}
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3.5 text-[13px] text-rose-700 bg-rose-50 border border-rose-200 rounded-[14px] flex items-center justify-between gap-3 dark:text-rose-400 dark:bg-rose-500/15 dark:border-rose-500/30">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-rose-700 hover:text-rose-900 dark:text-rose-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Standard Banner explaining active Country Pack behavior */}
      <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
        <div className="space-y-1">
          <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
            {isIran
              ? isFa
                ? 'پک کشوری فعال: ایران · استاندارد سامانه مودیان مالیاتی'
                : 'Active Country Pack: Iran · Moadian Tax Portal JSON v2'
              : isFa
                ? 'پک کشوری فعال: استاندارد جهانی · UBL 2.1 / Peppol BIS 3.0 XML'
                : 'Active Country Pack: Global · OASIS UBL 2.1 / Peppol BIS 3.0 XML'}
          </div>
          <h3 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
            {isIran
              ? isFa
                ? 'سامانه مودیان و صورتحساب الکترونیک ایران'
                : 'Iran Moadian Electronic Invoicing'
              : isFa
                ? 'فاکتور الکترونیک بین‌المللی (UBL 2.1 / Peppol)'
                : 'Global E-Invoicing (UBL 2.1 / Peppol BIS 3.0)'}
          </h3>
          <p className="text-[13px] text-[#424245] max-w-3xl leading-relaxed dark:text-[#d1d1d6]">
            {isIran
              ? isFa
                ? 'تولید خودکار شماره مالیاتی ۲۲ کاراکتری (با رقم کنترلی Verhoeff)، اعتبارسنجی صورتحساب نوع ۱ و ۲ و خروجی استاندارد JSON آماده ارسال مستقیم یا از طریق شرکت معتمد.'
                : 'Generates 22-character Verhoeff TaxIDs, validates B2B Type 1 & B2C Type 2 invoices, and exports standard Moadian JSON packets.'
              : isFa
                ? 'معادل بین‌المللی سامانه مودیان برای اروپا، امارات، عربستان و بازار جهانی؛ تولید و دانلود فایل استاندارد XML مطابق Peppol BIS 3.0 / EN 16931.'
                : 'International e-invoicing compliance for EU, UK, Australia, and GCC; generates downloadable OASIS UBL 2.1 / Peppol BIS 3.0 XML invoices.'}
          </p>
        </div>

        <div className="text-end shrink-0 tabular-nums">
          <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
            {isFa ? 'تأیید شده / کل فاکتورها' : 'Accepted / Total'}
          </div>
          <div className="font-display text-[22px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
            {formatNumber(data?.summary.acceptedCount ?? 0, locale)} /{' '}
            {formatNumber(data?.summary.totalInvoices ?? 0, locale)}
          </div>
        </div>
      </div>

      {/* Seller Tax Profile Form */}
      <form
        onSubmit={(e) => void handleSaveProfile(e)}
        className="bg-white border border-[#d2d2d7]/60 rounded-[18px] p-4 sm:p-6 space-y-5 dark:bg-[#1c1c1e] dark:border-[#38383a]/60"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              {isIran
                ? isFa
                  ? 'اطلاعات مودی و حافظه مالیاتی فروشنده'
                  : 'Seller Moadian Tax Profile'
                : isFa
                  ? 'اطلاعات مالیاتی فروشنده (VAT / Peppol)'
                  : 'Seller Tax & E-Invoicing Profile'}
            </h4>
            <p className="text-[12.5px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
              {data?.profileReady
                ? isFa
                  ? 'اطلاعات پایه پرونده مالیاتی کامل و آماده تولید فاکتور الکترونیک است.'
                  : 'Tax compliance profile is complete and ready for e-invoice generation.'
                : isFa
                  ? 'برای تولید شماره مالیاتی معتبر، فیلدهای الزامی زیر را تکمیل کنید.'
                  : 'Complete the required seller tax identifiers below.'}
            </p>
          </div>
          {savedNotice && (
            <span className="text-[12.5px] font-medium text-emerald-700 inline-flex items-center gap-1 dark:text-emerald-400">
              <Check className="w-3.5 h-3.5" />
              {isFa ? 'ذخیره شد' : 'Saved'}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
              {isFa ? 'نام قانونی شرکت / فروشگاه *' : 'Legal Entity Name *'}
            </label>
            <input
              value={legalName}
              onChange={(e) => setLegalName(e.target.value)}
              disabled={!canPay}
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
              {isIran
                ? isFa
                  ? 'شماره اقتصادی (۱۴ یا ۱۱ رقمی) *'
                  : 'Economic Code (TINS) *'
                : isFa
                  ? 'شماره مالیاتی / VAT Number *'
                  : 'VAT / TIN Number *'}
            </label>
            <input
              value={economicCode}
              onChange={(e) => setEconomicCode(e.target.value)}
              disabled={!canPay}
              placeholder={isIran ? '411111111111' : 'DE123456789'}
              className={`${INPUT_CLASS} font-mono`}
            />
          </div>

          <div>
            <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
              {isIran
                ? isFa
                  ? 'شناسه ملی / کد ملی *'
                  : 'National ID'
                : isFa
                  ? 'شماره ثبت شرکت'
                  : 'Company Registration ID'}
            </label>
            <input
              value={nationalId}
              onChange={(e) => setNationalId(e.target.value)}
              disabled={!canPay}
              className={`${INPUT_CLASS} font-mono`}
            />
          </div>

          {isIran ? (
            <>
              <div>
                <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa
                    ? 'شناسه یکتای حافظه مالیاتی (۶ کاراکتر) *'
                    : 'Moadian Memory ID (6 chars) *'}
                </label>
                <input
                  value={moadianMemoryId}
                  onChange={(e) => setMoadianMemoryId(e.target.value.toUpperCase())}
                  maxLength={6}
                  disabled={!canPay}
                  placeholder="A1B2C3"
                  className={`${INPUT_CLASS} font-mono uppercase`}
                />
              </div>

              <div>
                <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa ? 'کد شعبه' : 'Branch Code'}
                </label>
                <input
                  value={branchCode}
                  onChange={(e) => setBranchCode(e.target.value)}
                  maxLength={8}
                  disabled={!canPay}
                  placeholder="0000"
                  className={`${INPUT_CLASS} font-mono`}
                />
              </div>

              <div>
                <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa ? 'نوع پیش‌فرض صورتحساب' : 'Default Invoice Type'}
                </label>
                <select
                  value={defaultInvoiceType}
                  onChange={(e) =>
                    setDefaultInvoiceType(Number(e.target.value) === 2 ? 2 : 1)
                  }
                  disabled={!canPay}
                  className={INPUT_CLASS}
                >
                  <option value={1}>
                    {isFa
                      ? 'نوع ۱ — فروش به کسب‌وکار (نیازمند کد اقتصادی خریدار)'
                      : 'Type 1 — B2B (Buyer Tax ID required)'}
                  </option>
                  <option value={2}>
                    {isFa
                      ? 'نوع ۲ — فروش به مصرف‌کننده نهایی (بدون کد اقتصادی خریدار)'
                      : 'Type 2 — B2C (Retail / Consumer)'}
                  </option>
                </select>
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa ? 'استاندارد خروجی فاکتور الکترونیک' : 'E-Invoicing Standard'}
                </label>
                <select
                  value={globalScheme}
                  onChange={(e) =>
                    setGlobalScheme(
                      e.target.value as 'UBL_2_1' | 'PEPPOL_BIS_3' | 'ZATCA_V2',
                    )
                  }
                  disabled={!canPay}
                  className={INPUT_CLASS}
                >
                  <option value="UBL_2_1">OASIS UBL 2.1 (EN 16931)</option>
                  <option value="PEPPOL_BIS_3">Peppol BIS Billing 3.0</option>
                  <option value="ZATCA_V2">ZATCA Phase 2 (GCC UBL)</option>
                </select>
              </div>

              <div>
                <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa ? 'شناسه Peppol Endpoint (اختیاری)' : 'Peppol Endpoint ID'}
                </label>
                <input
                  value={peppolEndpointId}
                  onChange={(e) => setPeppolEndpointId(e.target.value)}
                  disabled={!canPay}
                  placeholder="0088:1234567890123"
                  className={`${INPUT_CLASS} font-mono`}
                />
              </div>

              <div>
                <label className="block text-[12px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {isFa ? 'کد پستی' : 'Postal Code'}
                </label>
                <input
                  value={postalCode}
                  onChange={(e) => setPostalCode(e.target.value)}
                  disabled={!canPay}
                  className={`${INPUT_CLASS} font-mono`}
                />
              </div>
            </>
          )}
        </div>

        {canPay && (
          <div className="flex items-center justify-end">
            <button
              type="submit"
              disabled={savingProfile}
              className="px-5 py-2 text-[12.5px] font-medium text-white bg-[#1d1d1f] hover:bg-[#424245] rounded-full disabled:opacity-60 transition-colors dark:text-[#1d1d1f] dark:bg-[#f5f5f7] dark:hover:bg-white"
            >
              {savingProfile
                ? isFa
                  ? 'در حال ذخیره...'
                  : 'Saving...'
                : isFa
                  ? 'ذخیره'
                  : 'Save'}
            </button>
          </div>
        )}
      </form>

      {/* Invoices E-Submission Queue */}
      <div className="bg-white border border-[#d2d2d7]/60 rounded-[18px] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#38383a]/60">
        <div className="px-5 py-4 border-b border-[#e5e5ea] bg-[#fbfbfd] dark:border-[#2c2c2e] dark:bg-[#161618]">
          <h4 className="text-[15px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
            {isIran
              ? isFa
                ? 'صف صورتحساب‌های الکترونیک (سامانه مودیان)'
                : 'Moadian E-Invoice Queue'
              : isFa
                ? 'صف فاکتورهای الکترونیک (UBL 2.1 XML)'
                : 'UBL 2.1 / Peppol E-Invoice Queue'}
          </h4>
        </div>

        <ResponsiveDataView
          items={data?.invoices ?? []}
          keyExtractor={(inv) => inv.invoiceId}
          mobileListClassName="p-3 space-y-2.5 bg-[#fbfbfd]/50 dark:bg-[#161618]"
          emptyState={
            <div className="p-10 text-center text-[13.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
              {isFa
                ? 'هنوز فاکتوری برای ارسال الکترونیک صادر نشده است.'
                : 'No invoices issued yet.'}
            </div>
          }
          renderMobileCard={(inv) => {
            const buyerVal =
              buyerTaxEdits[inv.invoiceId] ?? inv.buyerTaxId ?? '';
            const isBusy =
              busyId === inv.invoiceId || busyId === `dl_${inv.invoiceId}`;
            return (
              <div className="bg-white border border-[#d2d2d7]/70 rounded-[14px] p-3.5 space-y-2.5 dark:bg-[#1c1c1e] dark:border-[#38383a]/80">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-[13.5px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {inv.invoiceNumber}
                    </div>
                    <div className="text-[12px] text-[#6e6e73] truncate dark:text-[#a1a1a6]">
                      {inv.partyName} · {formatDate(inv.issuedAt, calendar, locale)}
                    </div>
                  </div>
                  <div className="text-end shrink-0 tabular-nums">
                    <div className="text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {formatMoney(inv.totalUsd, currency, locale)}
                    </div>
                    <div
                      className={`text-[11.5px] font-medium mt-0.5 ${complianceStatusColor(inv.complianceStatus)}`}
                    >
                      {complianceStatusLabel(inv.complianceStatus, isFa)}
                    </div>
                  </div>
                </div>

                {inv.taxId && (
                  <div className="text-[11.5px] font-mono text-[#424245] bg-[#f5f5f7]/70 px-2.5 py-1.5 rounded-[8px] break-all dark:text-[#d1d1d6] dark:bg-[#2c2c2e]/70">
                    {inv.taxId}
                    {inv.referenceNumber && (
                      <span className="block text-[11px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        {isFa ? 'کد پیگیری:' : 'Ref:'} {inv.referenceNumber}
                      </span>
                    )}
                  </div>
                )}

                {inv.warnings.length > 0 && inv.complianceStatus === 'draft' && (
                  <div className="text-[11.5px] text-amber-700 inline-flex items-center gap-1 dark:text-amber-400">
                    <AlertTriangle className="w-3 h-3" />
                    <span>
                      {isFa
                        ? `${formatNumber(inv.warnings.length, locale)} مورد تکمیل نشده`
                        : `${inv.warnings.length} warning(s)`}
                    </span>
                  </div>
                )}

                <div>
                  <input
                    type="text"
                    disabled={!canPay}
                    value={buyerVal}
                    onChange={(e) =>
                      setBuyerTaxEdits((prev) => ({
                        ...prev,
                        [inv.invoiceId]: e.target.value,
                      }))
                    }
                    placeholder={
                      isIran
                        ? inv.invoiceType === 2
                          ? isFa
                            ? 'کد اقتصادی خریدار — اختیاری (نوع ۲)'
                            : 'Buyer Tax ID — Optional (B2C)'
                          : isFa
                            ? 'کد اقتصادی خریدار'
                            : 'Buyer TINS'
                        : isFa
                          ? 'شماره VAT خریدار'
                          : 'Buyer VAT ID'
                    }
                    className="w-full px-3 py-1.5 text-[12px] font-mono bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[9px] focus:outline-none focus:bg-white focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                  {canPay && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handlePrepare(inv.invoiceId, defaultInvoiceType)
                      }
                      className="px-3 py-1.5 text-[11.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] rounded-full inline-flex items-center gap-1 dark:text-[#f5f5f7] dark:bg-[#2c2c2e]"
                    >
                      <FileCode2 className="w-3 h-3" />
                      <span>
                        {inv.taxId
                          ? isFa
                            ? 'بازتولید'
                            : 'Regenerate'
                          : isFa
                            ? 'تولید شناسه'
                            : 'Prepare'}
                      </span>
                    </button>
                  )}

                  {canPay && inv.complianceStatus === 'ready' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleStatusChange(inv.invoiceId, 'submitted')
                      }
                      className="px-3 py-1.5 text-[11.5px] font-medium text-white bg-[#0071e3] rounded-full inline-flex items-center gap-1"
                    >
                      <Send className="w-3 h-3" />
                      <span>{isFa ? 'ثبت ارسال' : 'Mark Sent'}</span>
                    </button>
                  )}

                  {canPay && inv.complianceStatus === 'submitted' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleStatusChange(inv.invoiceId, 'accepted')
                      }
                      className="px-3 py-1.5 text-[11.5px] font-medium text-white bg-emerald-700 rounded-full inline-flex items-center gap-1"
                    >
                      <Check className="w-3 h-3" />
                      <span>{isFa ? 'تأیید شد' : 'Accept'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleDownload(inv.invoiceId)}
                    className="ms-auto px-3 py-1.5 text-[11.5px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] rounded-full inline-flex items-center gap-1 dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                  >
                    <Download className="w-3 h-3" />
                    <span>{isIran ? 'JSON' : 'UBL XML'}</span>
                  </button>
                </div>
              </div>
            );
          }}
          renderDesktopTable={() => (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b border-[#e5e5ea] text-[#6e6e73] text-[12px] bg-[#fbfbfd] dark:border-[#2c2c2e] dark:text-[#a1a1a6] dark:bg-[#161618]">
                    <th className="py-2.5 px-4 text-start font-medium">
                      {isFa ? 'فاکتور / مشتری' : 'Invoice / Customer'}
                    </th>
                    <th className="py-2.5 px-4 text-start font-medium">
                      {isIran
                        ? isFa
                          ? 'کد اقتصادی خریدار'
                          : 'Buyer Tax ID'
                        : isFa
                          ? 'شماره VAT خریدار'
                          : 'Buyer VAT ID'}
                    </th>
                    <th className="py-2.5 px-4 text-start font-medium">
                      {isIran
                        ? isFa
                          ? 'شماره مالیاتی (TaxID)'
                          : 'Moadian TaxID'
                        : isFa
                          ? 'شناسه استاندارد'
                          : 'Document ID'}
                    </th>
                    <th className="py-2.5 px-4 text-end font-medium">
                      {isFa ? 'جمع کل' : 'Total'}
                    </th>
                    <th className="py-2.5 px-4 text-start font-medium">
                      {isFa ? 'وضعیت' : 'Status'}
                    </th>
                    <th className="py-2.5 px-4 text-end font-medium">
                      {isFa ? 'عملیات و خروجی' : 'Actions & Export'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f5f5f7] dark:divide-[#2c2c2e]">
                  {(data?.invoices ?? []).map((inv) => {
                    const buyerVal =
                      buyerTaxEdits[inv.invoiceId] ?? inv.buyerTaxId ?? '';
                    const isBusy =
                      busyId === inv.invoiceId || busyId === `dl_${inv.invoiceId}`;
                    return (
                      <tr key={inv.invoiceId} className="hover:bg-[#fbfbfd] dark:hover:bg-[#242426]">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-mono font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                            {inv.invoiceNumber}
                          </div>
                          <div className="text-[11.5px] text-[#6e6e73] dark:text-[#a1a1a6]">
                            {inv.partyName} · {formatDate(inv.issuedAt, calendar, locale)}
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <input
                            type="text"
                            disabled={!canPay}
                            value={buyerVal}
                            onChange={(e) =>
                              setBuyerTaxEdits((prev) => ({
                                ...prev,
                                [inv.invoiceId]: e.target.value,
                              }))
                            }
                            placeholder={
                              isIran
                                ? inv.invoiceType === 2
                                  ? isFa
                                    ? 'اختیاری (نوع ۲)'
                                    : 'Optional (B2C)'
                                  : isFa
                                    ? 'کد اقتصادی خریدار'
                                    : 'Buyer TINS'
                                : 'VAT ID'
                            }
                            className="w-36 px-2.5 py-1 text-[12px] font-mono bg-[#f5f5f7]/70 border border-[#d2d2d7] rounded-[8px] focus:outline-none focus:bg-white focus:border-[#0071e3] dark:bg-[#2c2c2e]/70 dark:border-[#38383a] dark:focus:bg-[#1c1c1e]"
                          />
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          {inv.taxId ? (
                            <div>
                              <div className="font-mono text-[12px] text-[#1d1d1f] dark:text-[#f5f5f7]">
                                {inv.taxId}
                              </div>
                              {inv.referenceNumber && (
                                <div className="text-[11px] font-mono text-[#6e6e73] dark:text-[#a1a1a6]">
                                  {isFa ? 'کد پیگیری:' : 'Ref:'} {inv.referenceNumber}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-[12px] text-[#86868b] dark:text-[#8e8e93]">—</span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-end whitespace-nowrap font-semibold text-[#1d1d1f] tabular-nums dark:text-[#f5f5f7]">
                          {formatMoney(inv.totalUsd, currency, locale)}
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          <div
                            className={`text-[12.5px] font-medium ${complianceStatusColor(inv.complianceStatus)}`}
                          >
                            {complianceStatusLabel(inv.complianceStatus, isFa)}
                          </div>
                          {inv.warnings.length > 0 && inv.complianceStatus === 'draft' && (
                            <div className="text-[11px] text-amber-700 inline-flex items-center gap-1 mt-0.5 dark:text-amber-400">
                              <AlertTriangle className="w-3 h-3" />
                              <span>
                                {isFa
                                  ? `${formatNumber(inv.warnings.length, locale)} مورد تکمیل نشده`
                                  : `${inv.warnings.length} warning(s)`}
                              </span>
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-4 text-end whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {canPay && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handlePrepare(
                                    inv.invoiceId,
                                    defaultInvoiceType,
                                  )
                                }
                                className="px-2.5 py-1 text-[11.5px] font-medium text-[#1d1d1f] bg-[#f5f5f7] hover:bg-[#e5e5ea] dark:hover:bg-[#3a3a3c] rounded-full inline-flex items-center gap-1 transition-colors dark:text-[#f5f5f7] dark:bg-[#2c2c2e]"
                              >
                                <FileCode2 className="w-3 h-3" />
                                <span>
                                  {inv.taxId
                                    ? isFa
                                      ? 'بازتولید'
                                      : 'Regenerate'
                                    : isFa
                                      ? 'تولید شناسه'
                                      : 'Prepare'}
                                </span>
                              </button>
                            )}

                            {canPay && inv.complianceStatus === 'ready' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleStatusChange(inv.invoiceId, 'submitted')
                                }
                                className="px-2.5 py-1 text-[11.5px] font-medium text-white bg-[#0071e3] hover:bg-[#0077ed] rounded-full inline-flex items-center gap-1 transition-colors"
                              >
                                <Send className="w-3 h-3" />
                                <span>{isFa ? 'ثبت ارسال' : 'Mark Sent'}</span>
                              </button>
                            )}

                            {canPay && inv.complianceStatus === 'submitted' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleStatusChange(inv.invoiceId, 'accepted')
                                }
                                className="px-2.5 py-1 text-[11.5px] font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-full inline-flex items-center gap-1 transition-colors"
                              >
                                <Check className="w-3 h-3" />
                                <span>{isFa ? 'تأیید شد' : 'Accept'}</span>
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDownload(inv.invoiceId)}
                              className="px-2.5 py-1 text-[11.5px] font-medium text-[#1d1d1f] bg-white border border-[#d2d2d7] hover:border-[#86868b] rounded-full inline-flex items-center gap-1 transition-colors dark:text-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:border-[#636366]"
                            >
                              <Download className="w-3 h-3" />
                              <span>{isIran ? 'JSON' : 'UBL XML'}</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        />
      </div>
    </div>
  );
}
