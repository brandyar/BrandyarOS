import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  CreditCard,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Globe,
  KeyRound,
  LayoutTemplate,
  Link2,
  Loader2,
  MessageSquare,
  Monitor,
  Package,
  Palette,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  Star,
  Trash2,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import heroArtisanImg from '../../assets/images/store_hero_artisan_1796821882323.jpg';
import heroAtelierImg from '../../assets/images/store_hero_atelier_1796821871391.jpg';
import heroB2bImg from '../../assets/images/store_hero_b2b_1796811814377.jpg';
import heroMinimalImg from '../../assets/images/store_hero_minimal_1796811813965.jpg';
import heroRetailImg from '../../assets/images/store_hero_retail_1796811814252.jpg';
import {
  apiApplyStoreTheme,
  apiCreateStoreBlogPost,
  apiCreateStorePage,
  apiDeleteStoreBlogPost,
  apiDeleteStorePage,
  apiDeleteStoreReview,
  apiGetWebsiteOverview,
  apiIssueCustomerPortalToken,
  apiModerateStoreReview,
  apiRevokeCustomerPortalToken,
  apiSaveStorePage,
  apiSaveStorePaymentGateway,
  apiSaveStoreShippingMethods,
  apiUpdateStoreBlogPost,
  apiUpdateStoreCatalogItem,
  apiUpdateStoreConfig,
  apiVerifyStoreDomain,
} from '../../lib/api';
import { formatDate, formatMoney, pickText } from '../../lib/format';
import { t } from '../../lib/i18n';
import { ImageUploadField } from '../ImageUploadField';
import type { WebsiteTab } from '../../lib/navigation';
import {
  SECTION_BLOCK_LIST,
  SECTION_BLOCK_REGISTRY,
  STORE_THEME_LIST,
} from '../../lib/storefrontThemes';
import { useWorkspace } from '../../store/useWorkspaceStore';
import type {
  CatalogItem,
  Party,
  PaymentGatewayProvider,
  PublicPaymentMethod,
  PublicStorefrontProduct,
  StoreBlogPost,
  StoreButtonStyle,
  StoreConfig,
  StorePage,
  StoreSectionBlock,
  StoreSectionType,
  StoreShippingMethod,
  StoreThemeId,
  WebsiteStudioOverview,
} from '../../types/os';
import {
  getProductRouteKey,
  StorefrontRenderer,
} from '../storefront/StorefrontRenderer';
import { CollapsibleFilterBar } from '../ui/CollapsibleFilterBar';
import { ResponsiveDataView } from '../ui/ResponsiveDataView';
import { SearchableSelect } from '../ui/SearchableSelect';

const THEME_PREVIEW_IMG: Record<StoreThemeId, string> = {
  minimal_apple: heroMinimalImg,
  modern_retail: heroRetailImg,
  b2b_catalog: heroB2bImg,
  luxury_atelier: heroAtelierImg,
  organic_artisan: heroArtisanImg,
};

const ACCENT_SWATCHES = [
  '#0071e3',
  '#1c1917',
  '#0f172a',
  '#059669',
  '#7c3aed',
  '#b45309',
  '#be123c',
];

interface WebsiteViewProps {
  activeTab: WebsiteTab;
  onTabChange: (next: WebsiteTab) => void;
  onOpenStoreSlug: (slug: string) => void;
  onOpenPortalToken: (token: string) => void;
}

export function WebsiteView({
  activeTab,
  onTabChange,
  onOpenStoreSlug,
  onOpenPortalToken,
}: WebsiteViewProps) {
  const { state, authToken, applyWorkspaceState, hasPermission } = useWorkspace();
  const { locale, currency, calendar, countryPack } = state.config;
  const isIranPack = countryPack === 'pack-ir-essentials';
  const canEdit =
    hasPermission('settings:manage') ||
    hasPermission('sales:write') ||
    hasPermission('inventory:write') ||
    hasPermission('crm:write');
  const canManageGateways = hasPermission('settings:manage');

  const [overview, setOverview] = useState<WebsiteStudioOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Theme & Settings draft state
  const [slug, setSlug] = useState('');
  const [customDomain, setCustomDomain] = useState('');
  const [verifyingDomain, setVerifyingDomain] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [brandNameFa, setBrandNameFa] = useState('');
  const [brandNameEn, setBrandNameEn] = useState('');
  const [taglineFa, setTaglineFa] = useState('');
  const [taglineEn, setTaglineEn] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [accentColor, setAccentColor] = useState('#0071e3');
  const [buttonStyle, setButtonStyle] = useState<StoreButtonStyle>('pill');
  const [announcementFa, setAnnouncementFa] = useState('');
  const [announcementEn, setAnnouncementEn] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactAddressFa, setContactAddressFa] = useState('');
  const [contactAddressEn, setContactAddressEn] = useState('');
  const [enableCod, setEnableCod] = useState(true);
  const [enableOnlineQuoteAccept, setEnableOnlineQuoteAccept] = useState(true);

  // Store-wide Technical SEO draft state
  const [seoTitleFa, setSeoTitleFa] = useState('');
  const [seoTitleEn, setSeoTitleEn] = useState('');
  const [seoDescriptionFa, setSeoDescriptionFa] = useState('');
  const [seoDescriptionEn, setSeoDescriptionEn] = useState('');
  const [seoOgImageUrl, setSeoOgImageUrl] = useState('');
  const [robotsDisallow, setRobotsDisallow] = useState(false);

  // Multi-Page Builder draft state
  const [activePageId, setActivePageId] = useState<string>('');
  const [pageTitleFa, setPageTitleFa] = useState('');
  const [pageTitleEn, setPageTitleEn] = useState('');
  const [pageSlug, setPageSlug] = useState('home');
  const [pageShowInNav, setPageShowInNav] = useState(true);
  const [pagePublished, setPagePublished] = useState(true);
  const [pageSeoOpen, setPageSeoOpen] = useState(false);
  const [pageSeoTitleFa, setPageSeoTitleFa] = useState('');
  const [pageSeoTitleEn, setPageSeoTitleEn] = useState('');
  const [pageSeoDescFa, setPageSeoDescFa] = useState('');
  const [pageSeoDescEn, setPageSeoDescEn] = useState('');
  const [draftSections, setDraftSections] = useState<StoreSectionBlock[]>([]);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [addBlockOpen, setAddBlockOpen] = useState(false);

  // Blog Articles modal state
  const [blogModalOpen, setBlogModalOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<StoreBlogPost | null>(null);
  const [postTitleFa, setPostTitleFa] = useState('');
  const [postTitleEn, setPostTitleEn] = useState('');
  const [postSlug, setPostSlug] = useState('');
  const [postCategoryFa, setPostCategoryFa] = useState('');
  const [postCategoryEn, setPostCategoryEn] = useState('');
  const [postExcerptFa, setPostExcerptFa] = useState('');
  const [postExcerptEn, setPostExcerptEn] = useState('');
  const [postBodyFa, setPostBodyFa] = useState('');
  const [postBodyEn, setPostBodyEn] = useState('');
  const [postCoverImageUrl, setPostCoverImageUrl] = useState('');
  const [postAuthorName, setPostAuthorName] = useState('');
  const [postPublished, setPostPublished] = useState(true);
  const [postSeoTitleFa, setPostSeoTitleFa] = useState('');
  const [postSeoTitleEn, setPostSeoTitleEn] = useState('');
  const [postSeoDescFa, setPostSeoDescFa] = useState('');
  const [postSeoDescEn, setPostSeoDescEn] = useState('');

  // Reviews moderation state
  const [reviewFilter, setReviewFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [reviewReplyDrafts, setReviewReplyDrafts] = useState<Record<string, string>>({});

  // Create Page modal state
  const [createPageOpen, setCreatePageOpen] = useState(false);
  const [newPageTitleFa, setNewPageTitleFa] = useState('');
  const [newPageTitleEn, setNewPageTitleEn] = useState('');
  const [newPageSlug, setNewPageSlug] = useState('');
  const [newPagePreset, setNewPagePreset] = useState<'about' | 'contact' | 'landing' | 'terms'>('about');
  const [newPageShowInNav, setNewPageShowInNav] = useState(true);

  // Shipping & Payment Gateways draft state
  const [draftShipping, setDraftShipping] = useState<StoreShippingMethod[]>([]);
  const [gatewayDrafts, setGatewayDrafts] = useState<
    Record<
      PaymentGatewayProvider,
      {
        enabled: boolean;
        sandbox: boolean;
        labelFa: string;
        labelEn: string;
        merchantId: string;
        secretKey: string;
      }
    >
  >({
    zarinpal: {
      enabled: false,
      sandbox: true,
      labelFa: 'پرداخت آنلاین زرین‌پال',
      labelEn: 'Zarinpal Online Payment',
      merchantId: '',
      secretKey: '',
    },
    zibal: {
      enabled: false,
      sandbox: true,
      labelFa: 'پرداخت آنلاین زیبال',
      labelEn: 'Zibal Online Payment',
      merchantId: '',
      secretKey: '',
    },
    stripe: {
      enabled: false,
      sandbox: true,
      labelFa: 'پرداخت بین‌المللی Stripe',
      labelEn: 'Stripe Card Checkout',
      merchantId: '',
      secretKey: '',
    },
  });
  const [savingGateway, setSavingGateway] = useState<PaymentGatewayProvider | null>(null);

  // Catalog tab state
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogFilter, setCatalogFilter] = useState<'all' | 'published' | 'draft'>('all');
  const [catalogCategoryFilter, setCatalogCategoryFilter] = useState<string>('all');
  const [editingItem, setEditingItem] = useState<CatalogItem | null>(null);
  const [itemCategoryId, setItemCategoryId] = useState('');
  const [itemComparePrice, setItemComparePrice] = useState('');
  const [itemDescFa, setItemDescFa] = useState('');
  const [itemDescEn, setItemDescEn] = useState('');
  const [itemImageUrl, setItemImageUrl] = useState('');
  const [itemStoreSlug, setItemStoreSlug] = useState('');
  const [itemSeoTitleFa, setItemSeoTitleFa] = useState('');
  const [itemSeoTitleEn, setItemSeoTitleEn] = useState('');
  const [itemSeoDescFa, setItemSeoDescFa] = useState('');
  const [itemSeoDescEn, setItemSeoDescEn] = useState('');

  // Quick Per-Page SEO modal state (from SEO tab)
  const [editingPageSeo, setEditingPageSeo] = useState<StorePage | null>(null);
  const [editPageSeoTitleFa, setEditPageSeoTitleFa] = useState('');
  const [editPageSeoTitleEn, setEditPageSeoTitleEn] = useState('');
  const [editPageSeoDescFa, setEditPageSeoDescFa] = useState('');
  const [editPageSeoDescEn, setEditPageSeoDescEn] = useState('');

  // Portal tab state
  const [portalPartyId, setPortalPartyId] = useState('');
  const [portalPartyLabel, setPortalPartyLabel] = useState('');
  const [portalLinkLabel, setPortalLinkLabel] = useState('');
  const [portalExpiryDays, setPortalExpiryDays] = useState<string>('90');
  const [newlyIssuedPortal, setNewlyIssuedPortal] = useState<{
    rawToken: string;
    fullUrl: string;
  } | null>(null);

  const loadPageDraft = (page: StorePage) => {
    setActivePageId(page.id);
    setPageTitleFa(page.title.fa);
    setPageTitleEn(page.title.en);
    setPageSlug(page.slug);
    setPageShowInNav(page.showInNav !== false);
    setPagePublished(page.published !== false);
    setPageSeoTitleFa(page.seoTitle?.fa ?? '');
    setPageSeoTitleEn(page.seoTitle?.en ?? '');
    setPageSeoDescFa(page.seoDescription?.fa ?? '');
    setPageSeoDescEn(page.seoDescription?.en ?? '');
    setDraftSections(page.sections);
    setSelectedSectionId(page.sections[0]?.id ?? null);
  };

  const hydrateFromOverview = (data: WebsiteStudioOverview, preferPageId?: string) => {
    setOverview(data);
    const c = data.storeConfig;
    setSlug(c.slug);
    setCustomDomain(c.customDomain ?? '');
    setEnabled(c.enabled);
    setBrandNameFa(c.brandName.fa);
    setBrandNameEn(c.brandName.en);
    setTaglineFa(c.tagline.fa);
    setTaglineEn(c.tagline.en);
    setLogoUrl(c.logoUrl ?? '');
    setAccentColor(c.accentColor);
    setButtonStyle(c.buttonStyle);
    setAnnouncementFa(c.announcement.fa);
    setAnnouncementEn(c.announcement.en);
    setContactPhone(c.contactPhone ?? '');
    setContactEmail(c.contactEmail ?? '');
    setContactAddressFa(c.contactAddress.fa);
    setContactAddressEn(c.contactAddress.en);
    setEnableCod(c.enableCod);
    setEnableOnlineQuoteAccept(c.enableOnlineQuoteAccept);
    setSeoTitleFa(c.seoTitle?.fa ?? '');
    setSeoTitleEn(c.seoTitle?.en ?? '');
    setSeoDescriptionFa(c.seoDescription?.fa ?? '');
    setSeoDescriptionEn(c.seoDescription?.en ?? '');
    setSeoOgImageUrl(c.seoOgImageUrl ?? '');
    setRobotsDisallow(Boolean(c.robotsDisallow));
    setDraftShipping(c.shippingMethods ?? []);

    setReviewReplyDrafts((prev) => {
      const next = { ...prev };
      for (const rev of data.reviews ?? []) {
        if (next[rev.id] === undefined) {
          next[rev.id] = rev.replyText ?? '';
        }
      }
      return next;
    });

    setGatewayDrafts((prev) => {
      const next = { ...prev };
      for (const gw of data.paymentGateways ?? []) {
        next[gw.provider] = {
          enabled: gw.enabled,
          sandbox: gw.sandbox,
          labelFa: gw.labelFa,
          labelEn: gw.labelEn,
          merchantId: '',
          secretKey: '',
        };
      }
      return next;
    });

    const targetPage =
      (preferPageId ? data.pages.find((p) => p.id === preferPageId) : undefined) ??
      (activePageId ? data.pages.find((p) => p.id === activePageId) : undefined) ??
      data.pages.find((p) => p.isHome) ??
      data.pages[0];
    if (targetPage) {
      setActivePageId(targetPage.id);
      setPageTitleFa(targetPage.title.fa);
      setPageTitleEn(targetPage.title.en);
      setPageSlug(targetPage.slug);
      setPageShowInNav(targetPage.showInNav !== false);
      setPagePublished(targetPage.published !== false);
      setPageSeoTitleFa(targetPage.seoTitle?.fa ?? '');
      setPageSeoTitleEn(targetPage.seoTitle?.en ?? '');
      setPageSeoDescFa(targetPage.seoDescription?.fa ?? '');
      setPageSeoDescEn(targetPage.seoDescription?.en ?? '');
      setDraftSections(targetPage.sections);
      setSelectedSectionId((prev) =>
        prev && targetPage.sections.some((s) => s.id === prev)
          ? prev
          : targetPage.sections[0]?.id ?? null,
      );
    }
  };

  useEffect(() => {
    if (!authToken) return;
    let mounted = true;
    setLoading(true);
    apiGetWebsiteOverview(authToken)
      .then((data) => {
        if (!mounted) return;
        hydrateFromOverview(data);
      })
      .catch((err) => {
        if (!mounted) return;
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load website studio.');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [authToken]);

  const showToast = (msg: string) => {
    setBannerMsg(msg);
    setErrorMsg(null);
    window.setTimeout(() => {
      setBannerMsg((curr) => (curr === msg ? null : curr));
    }, 3200);
  };

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1600);
  };

  const storePublicUrl = useMemo(() => {
    const s = overview?.storeConfig.slug || slug || 'store';
    try {
      const url = new URL(window.location.href);
      url.search = `?store=${encodeURIComponent(s)}`;
      return url.toString();
    } catch {
      return `/?store=${encodeURIComponent(s)}`;
    }
  }, [overview?.storeConfig.slug, slug]);

  // Live preview StoreConfig merging unsaved edits
  const previewStoreConfig: StoreConfig | null = useMemo(() => {
    if (!overview) return null;
    return {
      ...overview.storeConfig,
      slug: slug || overview.storeConfig.slug,
      enabled,
      brandName: { fa: brandNameFa || overview.storeConfig.brandName.fa, en: brandNameEn || overview.storeConfig.brandName.en },
      tagline: { fa: taglineFa, en: taglineEn },
      logoUrl: logoUrl || undefined,
      accentColor,
      buttonStyle,
      announcement: { fa: announcementFa, en: announcementEn },
      contactPhone: contactPhone || undefined,
      contactEmail: contactEmail || undefined,
      contactAddress: { fa: contactAddressFa, en: contactAddressEn },
      enableCod,
      enableOnlineQuoteAccept,
    };
  }, [
    overview,
    slug,
    enabled,
    brandNameFa,
    brandNameEn,
    taglineFa,
    taglineEn,
    logoUrl,
    accentColor,
    buttonStyle,
    announcementFa,
    announcementEn,
    contactPhone,
    contactEmail,
    contactAddressFa,
    contactAddressEn,
    enableCod,
    enableOnlineQuoteAccept,
  ]);

  // Preview products derived from live workspace catalog
  const previewProducts: PublicStorefrontProduct[] = useMemo(() => {
    const published = state.catalog.filter((c) => c.isPublished !== false);
    return published.map((item) => {
      const avail = Math.max(0, (item.stockOnHand ?? 0) - (item.stockReserved ?? 0));
      return {
        id: item.id,
        sku: item.sku,
        storeSlug: item.storeSlug,
        categoryId: item.categoryId,
        name: item.name,
        itemType: item.itemType,
        unitPriceUsd: item.unitPriceUsd,
        compareAtPriceUsd: item.compareAtPriceUsd,
        storeDescription: item.storeDescription,
        seoTitle: item.seoTitle,
        seoDescription: item.seoDescription,
        imageUrl: item.imageUrl,
        isFeatured: Boolean(item.isFeatured),
        trackInventory: Boolean(item.trackInventory),
        availableStock: avail,
        hasVariants: Boolean(item.variants && item.variants.length > 0),
        variants: (item.variants ?? []).map((v) => ({
          id: v.id,
          sku: v.sku,
          name: v.name,
          attributes: v.attributes ?? {},
          priceUsd: Math.max(0, item.unitPriceUsd + (v.priceDeltaUsd ?? 0)),
          availableStock: Math.max(0, (v.stockOnHand ?? 0) - (v.stockReserved ?? 0)),
        })),
      };
    });
  }, [state.catalog]);

  const previewCategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of previewProducts) {
      if (p.categoryId) {
        counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
      }
    }
    return (state.categories ?? [])
      .map((cat) => ({
        id: cat.id,
        name: cat.name,
        slug: cat.slug,
        productCount: counts.get(cat.id) ?? 0,
      }))
      .filter((c) => c.productCount > 0);
  }, [state.categories, previewProducts]);

  const websiteCategoryMap = useMemo(
    () => new Map((state.categories ?? []).map((c) => [c.id, c])),
    [state.categories],
  );

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return state.catalog.filter((item) => {
      const pub = item.isPublished !== false;
      if (catalogFilter === 'published' && !pub) return false;
      if (catalogFilter === 'draft' && pub) return false;
      if (catalogCategoryFilter === 'uncategorized' && item.categoryId) return false;
      if (
        catalogCategoryFilter !== 'all' &&
        catalogCategoryFilter !== 'uncategorized' &&
        item.categoryId !== catalogCategoryFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.sku.toLowerCase().includes(q) ||
        item.name.fa.toLowerCase().includes(q) ||
        item.name.en.toLowerCase().includes(q)
      );
    });
  }, [state.catalog, catalogSearch, catalogFilter, catalogCategoryFilter]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !canEdit) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const effectiveBrandEn = brandNameEn.trim() || brandNameFa.trim();
      const effectiveBrandFa = isIranPack ? brandNameFa : effectiveBrandEn;
      const fresh = await apiUpdateStoreConfig(authToken, {
        brandNameFa: effectiveBrandFa,
        brandNameEn: isIranPack ? brandNameEn : effectiveBrandEn,
        taglineFa: isIranPack ? taglineFa : taglineEn,
        taglineEn,
        logoUrl: logoUrl.trim() || null,
        accentColor,
        buttonStyle,
        announcementFa: isIranPack ? announcementFa : announcementEn,
        announcementEn,
        contactPhone: contactPhone.trim() || null,
        contactEmail: contactEmail.trim() || null,
        contactAddressFa: isIranPack ? contactAddressFa : contactAddressEn,
        contactAddressEn,
      });
      hydrateFromOverview(fresh);
      showToast(t(locale, 'webConfigSaved'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save storefront config.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveStoreAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !canEdit) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const fresh = await apiUpdateStoreConfig(authToken, {
        slug,
        enabled,
      });
      hydrateFromOverview(fresh);
      showToast(t(locale, 'webConfigSaved'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save store address.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCheckoutPrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !canEdit) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const fresh = await apiUpdateStoreConfig(authToken, {
        enableCod,
        enableOnlineQuoteAccept,
      });
      hydrateFromOverview(fresh);
      showToast(t(locale, 'webConfigSaved'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save checkout settings.');
    } finally {
      setSaving(false);
    }
  };

  const openEditPageSeoModal = (pg: StorePage) => {
    setEditingPageSeo(pg);
    setEditPageSeoTitleFa(pg.seoTitle?.fa ?? '');
    setEditPageSeoTitleEn(pg.seoTitle?.en ?? '');
    setEditPageSeoDescFa(pg.seoDescription?.fa ?? '');
    setEditPageSeoDescEn(pg.seoDescription?.en ?? '');
  };

  const handleSaveQuickPageSeo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !canEdit || !editingPageSeo) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const fresh = await apiSaveStorePage(authToken, editingPageSeo.id, {
        titleFa: editingPageSeo.title.fa,
        titleEn: editingPageSeo.title.en,
        slug: editingPageSeo.isHome ? undefined : editingPageSeo.slug,
        showInNav: editingPageSeo.showInNav,
        published: editingPageSeo.published,
        seoTitleFa: (isIranPack ? editPageSeoTitleFa : editPageSeoTitleEn).trim(),
        seoTitleEn: editPageSeoTitleEn.trim(),
        seoDescriptionFa: (isIranPack ? editPageSeoDescFa : editPageSeoDescEn).trim(),
        seoDescriptionEn: editPageSeoDescEn.trim(),
        sections: editingPageSeo.sections,
      });
      hydrateFromOverview(fresh);
      setEditingPageSeo(null);
      showToast(t(locale, 'webSeoSaved'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save page SEO.');
    } finally {
      setSaving(false);
    }
  };

  const handleApplyTheme = async (themeId: StoreThemeId) => {
    if (!authToken || !canEdit) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const fresh = await apiApplyStoreTheme(authToken, themeId);
      hydrateFromOverview(fresh);
      showToast(t(locale, 'webThemeApplied'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to switch theme.');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePageSections = async () => {
    if (!authToken || !canEdit || !overview) return;
    const currentPage =
      overview.pages.find((p) => p.id === activePageId) ??
      overview.pages.find((p) => p.isHome) ??
      overview.pages[0];
    if (!currentPage) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const nextTitleEn = pageTitleEn.trim() || currentPage.title.en;
      const nextTitleFa = isIranPack
        ? pageTitleFa.trim() || currentPage.title.fa
        : nextTitleEn;
      const fresh = await apiSaveStorePage(authToken, currentPage.id, {
        titleFa: nextTitleFa,
        titleEn: nextTitleEn,
        slug: currentPage.isHome ? undefined : pageSlug.trim() || currentPage.slug,
        showInNav: pageShowInNav,
        published: currentPage.isHome ? true : pagePublished,
        seoTitleFa: (isIranPack ? pageSeoTitleFa : pageSeoTitleEn).trim(),
        seoTitleEn: pageSeoTitleEn.trim(),
        seoDescriptionFa: (isIranPack ? pageSeoDescFa : pageSeoDescEn).trim(),
        seoDescriptionEn: pageSeoDescEn.trim(),
        sections: draftSections,
      });
      hydrateFromOverview(fresh, currentPage.id);
      showToast(t(locale, 'webPageSaved'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save page layout.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSeoSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !canEdit) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const fresh = await apiUpdateStoreConfig(authToken, {
        seoTitleFa: (isIranPack ? seoTitleFa : seoTitleEn).trim(),
        seoTitleEn: seoTitleEn.trim(),
        seoDescriptionFa: (isIranPack ? seoDescriptionFa : seoDescriptionEn).trim(),
        seoDescriptionEn: seoDescriptionEn.trim(),
        seoOgImageUrl: seoOgImageUrl.trim() || null,
        robotsDisallow,
      });
      hydrateFromOverview(fresh);
      showToast(t(locale, 'webSeoSaved'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save SEO settings.');
    } finally {
      setSaving(false);
    }
  };

  const openCreateBlogModal = () => {
    setEditingPost(null);
    setPostTitleFa('');
    setPostTitleEn('');
    setPostSlug('');
    setPostCategoryFa(isIranPack ? 'مجله فروشگاه' : 'Journal');
    setPostCategoryEn('Journal');
    setPostExcerptFa('');
    setPostExcerptEn('');
    setPostBodyFa('');
    setPostBodyEn('');
    setPostCoverImageUrl('');
    setPostAuthorName(
      isIranPack ? brandNameFa || brandNameEn || '' : brandNameEn || brandNameFa || '',
    );
    setPostPublished(true);
    setPostSeoTitleFa('');
    setPostSeoTitleEn('');
    setPostSeoDescFa('');
    setPostSeoDescEn('');
    setBlogModalOpen(true);
  };

  const openEditBlogModal = (post: StoreBlogPost) => {
    setEditingPost(post);
    setPostTitleFa(post.title.fa);
    setPostTitleEn(post.title.en);
    setPostSlug(post.slug);
    setPostCategoryFa(post.category.fa);
    setPostCategoryEn(post.category.en);
    setPostExcerptFa(post.excerpt.fa);
    setPostExcerptEn(post.excerpt.en);
    setPostBodyFa(post.body.fa);
    setPostBodyEn(post.body.en);
    setPostCoverImageUrl(post.coverImageUrl ?? '');
    setPostAuthorName(post.authorName);
    setPostPublished(post.published);
    setPostSeoTitleFa(post.seoTitle?.fa ?? '');
    setPostSeoTitleEn(post.seoTitle?.en ?? '');
    setPostSeoDescFa(post.seoDescription?.fa ?? '');
    setPostSeoDescEn(post.seoDescription?.en ?? '');
    setBlogModalOpen(true);
  };

  const handleSaveBlogPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !canEdit) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const payload = {
        titleFa: isIranPack
          ? postTitleFa.trim() || postTitleEn.trim()
          : postTitleEn.trim() || postTitleFa.trim(),
        titleEn: postTitleEn.trim() || postTitleFa.trim(),
        slug: postSlug.trim(),
        categoryFa: isIranPack
          ? postCategoryFa.trim() || 'مجله'
          : postCategoryEn.trim() || 'Journal',
        categoryEn: postCategoryEn.trim() || 'Journal',
        excerptFa: (isIranPack ? postExcerptFa : postExcerptEn).trim(),
        excerptEn: postExcerptEn.trim(),
        bodyFa: (isIranPack ? postBodyFa : postBodyEn).trim(),
        bodyEn: postBodyEn.trim(),
        coverImageUrl: postCoverImageUrl.trim() || null,
        authorName:
          postAuthorName.trim() ||
          (isIranPack ? brandNameFa || brandNameEn : brandNameEn || brandNameFa) ||
          'Admin',
        published: postPublished,
        seoTitleFa: (isIranPack ? postSeoTitleFa : postSeoTitleEn).trim(),
        seoTitleEn: postSeoTitleEn.trim(),
        seoDescriptionFa: (isIranPack ? postSeoDescFa : postSeoDescEn).trim(),
        seoDescriptionEn: postSeoDescEn.trim(),
      };
      const fresh = editingPost
        ? await apiUpdateStoreBlogPost(authToken, editingPost.id, payload)
        : await apiCreateStoreBlogPost(authToken, payload);
      hydrateFromOverview(fresh);
      setBlogModalOpen(false);
      showToast(t(locale, 'webPostSaved'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save article.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBlogPost = async (postId: string) => {
    if (!authToken || !canEdit) return;
    setErrorMsg(null);
    try {
      const fresh = await apiDeleteStoreBlogPost(authToken, postId);
      hydrateFromOverview(fresh);
      showToast(t(locale, 'webPostDeleted'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete article.');
    }
  };

  const handleModerateReview = async (
    reviewId: string,
    patch: { status?: 'pending' | 'approved' | 'rejected'; replyText?: string | null },
  ) => {
    if (!authToken || !canEdit) return;
    setErrorMsg(null);
    try {
      const fresh = await apiModerateStoreReview(authToken, reviewId, patch);
      hydrateFromOverview(fresh);
      showToast(t(locale, 'webReviewUpdated'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update review.');
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    if (!authToken || !canEdit) return;
    setErrorMsg(null);
    try {
      const fresh = await apiDeleteStoreReview(authToken, reviewId);
      hydrateFromOverview(fresh);
      showToast(t(locale, 'webReviewDeleted'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete review.');
    }
  };

  const handleCreatePage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !canEdit) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await apiCreateStorePage(authToken, {
        titleFa: isIranPack
          ? newPageTitleFa.trim() || newPageTitleEn.trim()
          : newPageTitleEn.trim() || newPageTitleFa.trim(),
        titleEn: newPageTitleEn.trim() || newPageTitleFa.trim(),
        slug: newPageSlug.trim(),
        preset: newPagePreset,
        showInNav: newPageShowInNav,
        published: true,
      });
      hydrateFromOverview(res.overview, res.pageId);
      setCreatePageOpen(false);
      setNewPageTitleFa('');
      setNewPageTitleEn('');
      setNewPageSlug('');
      setNewPagePreset('about');
      setNewPageShowInNav(true);
      showToast(t(locale, 'webPageCreated'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create page.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteActivePage = async () => {
    if (!authToken || !canEdit || !overview) return;
    const currentPage = overview.pages.find((p) => p.id === activePageId);
    if (!currentPage || currentPage.isHome) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const fresh = await apiDeleteStorePage(authToken, currentPage.id);
      const fallback = fresh.pages.find((p) => p.isHome) ?? fresh.pages[0];
      hydrateFromOverview(fresh, fallback?.id);
      showToast(t(locale, 'webPageDeleted'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete page.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCustomDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !canEdit) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const fresh = await apiUpdateStoreConfig(authToken, {
        customDomain: customDomain.trim() || null,
      });
      hydrateFromOverview(fresh);
      showToast(t(locale, 'webConfigSaved'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save custom domain.');
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyCustomDomain = async () => {
    if (!authToken || !canEdit) return;
    setVerifyingDomain(true);
    setErrorMsg(null);
    try {
      const res = await apiVerifyStoreDomain(authToken);
      hydrateFromOverview(res.overview);
      if (res.verified) {
        showToast(t(locale, 'webDomainVerifiedMsg'));
      } else {
        setErrorMsg(t(locale, 'webDomainNotVerifiedMsg'));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to verify custom domain.');
    } finally {
      setVerifyingDomain(false);
    }
  };

  const handleAddShippingMethod = () => {
    setDraftShipping((prev) => [
      ...prev,
      {
        id: `ship_${Date.now().toString(36)}`,
        nameFa: '',
        nameEn: '',
        descriptionFa: '',
        descriptionEn: '',
        feeUsd: 0,
        freeOverUsd: null,
        estimatedDays: '2-3',
        enabled: true,
      },
    ]);
  };

  const handleUpdateShippingField = (
    idx: number,
    patch: Partial<StoreShippingMethod>,
  ) => {
    setDraftShipping((prev) =>
      prev.map((m, i) => (i === idx ? { ...m, ...patch } : m)),
    );
  };

  const handleRemoveShippingMethod = (idx: number) => {
    setDraftShipping((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveShippingMethods = async () => {
    if (!authToken || !canEdit) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const sanitized = draftShipping
        .filter((m) => m.nameFa.trim() || m.nameEn.trim())
        .map((m) => ({
          id: m.id,
          nameFa: m.nameFa.trim() || m.nameEn.trim(),
          nameEn: m.nameEn.trim() || m.nameFa.trim(),
          descriptionFa: m.descriptionFa?.trim() || '',
          descriptionEn: m.descriptionEn?.trim() || '',
          feeUsd: Number.isFinite(Number(m.feeUsd)) ? Math.max(0, Number(m.feeUsd)) : 0,
          freeOverUsd:
            m.freeOverUsd !== undefined &&
            m.freeOverUsd !== null &&
            Number(m.freeOverUsd) > 0
              ? Number(m.freeOverUsd)
              : null,
          estimatedDays: m.estimatedDays?.trim() || '',
          enabled: m.enabled,
        }));
      const fresh = await apiSaveStoreShippingMethods(authToken, sanitized);
      hydrateFromOverview(fresh);
      showToast(t(locale, 'webShippingSaved'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save shipping methods.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveGateway = async (provider: PaymentGatewayProvider) => {
    if (!authToken || !canManageGateways) return;
    const draft = gatewayDrafts[provider];
    setSavingGateway(provider);
    setErrorMsg(null);
    try {
      const fresh = await apiSaveStorePaymentGateway(authToken, provider, {
        enabled: draft.enabled,
        sandbox: draft.sandbox,
        labelFa: isIranPack
          ? draft.labelFa.trim() || draft.labelEn.trim()
          : draft.labelEn.trim() || draft.labelFa.trim(),
        labelEn: draft.labelEn.trim() || draft.labelFa.trim(),
        merchantId: draft.merchantId.trim() ? draft.merchantId.trim() : undefined,
        secretKey: draft.secretKey.trim() ? draft.secretKey.trim() : undefined,
      });
      hydrateFromOverview(fresh);
      showToast(t(locale, 'webGatewaySaved'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save payment gateway.');
    } finally {
      setSavingGateway(null);
    }
  };

  const addSectionBlock = (type: StoreSectionType) => {
    const def = SECTION_BLOCK_REGISTRY[type];
    const id = `sec_${type}_${Date.now().toString(36)}`;
    const nextBlock: StoreSectionBlock = {
      id,
      type,
      visible: true,
      settings: def.createDefaultSettings(
        brandNameFa || state.config.name.fa,
        brandNameEn || state.config.name.en,
      ),
    };
    setDraftSections((prev) => [...prev, nextBlock]);
    setSelectedSectionId(id);
    setAddBlockOpen(false);
  };

  const moveSection = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= draftSections.length) return;
    setDraftSections((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const toggleSectionVisibility = (id: string) => {
    setDraftSections((prev) =>
      prev.map((sec) => (sec.id === id ? { ...sec, visible: !sec.visible } : sec)),
    );
  };

  const removeSection = (id: string) => {
    setDraftSections((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (selectedSectionId === id) {
        setSelectedSectionId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  const updateSectionSetting = (id: string, key: string, value: unknown) => {
    setDraftSections((prev) =>
      prev.map((sec) =>
        sec.id === id ? { ...sec, settings: { ...sec.settings, [key]: value } } : sec,
      ),
    );
  };

  const updateSectionSettings = (id: string, patch: Record<string, unknown>) => {
    setDraftSections((prev) =>
      prev.map((sec) =>
        sec.id === id ? { ...sec, settings: { ...sec.settings, ...patch } } : sec,
      ),
    );
  };

  const handleToggleItemPublished = async (item: CatalogItem) => {
    if (!authToken || !canEdit) return;
    setErrorMsg(null);
    try {
      const res = await apiUpdateStoreCatalogItem(authToken, item.id, {
        isPublished: !(item.isPublished !== false),
      });
      setOverview(res.overview);
      applyWorkspaceState(res.state);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update product.');
    }
  };

  const handleToggleItemFeatured = async (item: CatalogItem) => {
    if (!authToken || !canEdit) return;
    setErrorMsg(null);
    try {
      const res = await apiUpdateStoreCatalogItem(authToken, item.id, {
        isFeatured: !item.isFeatured,
      });
      setOverview(res.overview);
      applyWorkspaceState(res.state);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update product.');
    }
  };

  const openEditItemModal = (item: CatalogItem) => {
    setEditingItem(item);
    setItemCategoryId(item.categoryId ?? '');
    setItemComparePrice(
      item.compareAtPriceUsd && item.compareAtPriceUsd > 0
        ? String(item.compareAtPriceUsd)
        : '',
    );
    setItemDescFa(item.storeDescription?.fa ?? '');
    setItemDescEn(item.storeDescription?.en ?? '');
    setItemImageUrl(item.imageUrl ?? '');
    setItemStoreSlug(item.storeSlug ?? '');
    setItemSeoTitleFa(item.seoTitle?.fa ?? '');
    setItemSeoTitleEn(item.seoTitle?.en ?? '');
    setItemSeoDescFa(item.seoDescription?.fa ?? '');
    setItemSeoDescEn(item.seoDescription?.en ?? '');
  };

  const handleSaveItemDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !editingItem) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const parsedCompare = itemComparePrice.trim()
        ? Number(itemComparePrice)
        : null;
      const res = await apiUpdateStoreCatalogItem(authToken, editingItem.id, {
        categoryId: itemCategoryId || null,
        compareAtPriceUsd:
          parsedCompare !== null && Number.isFinite(parsedCompare) && parsedCompare > 0
            ? parsedCompare
            : null,
        storeDescriptionFa: (isIranPack ? itemDescFa : itemDescEn).trim() || null,
        storeDescriptionEn: itemDescEn.trim() || null,
        imageUrl: itemImageUrl.trim() || null,
        storeSlug: itemStoreSlug.trim() || null,
        seoTitleFa: (isIranPack ? itemSeoTitleFa : itemSeoTitleEn).trim() || null,
        seoTitleEn: itemSeoTitleEn.trim() || null,
        seoDescriptionFa: (isIranPack ? itemSeoDescFa : itemSeoDescEn).trim() || null,
        seoDescriptionEn: itemSeoDescEn.trim() || null,
      });
      setOverview(res.overview);
      applyWorkspaceState(res.state);
      setEditingItem(null);
      showToast(t(locale, 'webProductUpdated'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update product details.');
    } finally {
      setSaving(false);
    }
  };

  const handleIssuePortalToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !portalPartyId) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const expiryDays = portalExpiryDays === 'none' ? null : Number(portalExpiryDays);
      const res = await apiIssueCustomerPortalToken(authToken, {
        partyId: portalPartyId,
        label: portalLinkLabel.trim() || undefined,
        expiryDays,
      });
      setOverview(res.overview);
      const fullUrl = (() => {
        try {
          const u = new URL(window.location.href);
          u.search = `?portal=${encodeURIComponent(res.rawToken)}`;
          return u.toString();
        } catch {
          return res.portalPath;
        }
      })();
      setNewlyIssuedPortal({ rawToken: res.rawToken, fullUrl });
      setPortalLinkLabel('');
      showToast(t(locale, 'webPortalLinkCreated'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to issue portal link.');
    } finally {
      setSaving(false);
    }
  };

  const handleRevokePortalToken = async (tokenId: string) => {
    if (!authToken) return;
    setErrorMsg(null);
    try {
      const fresh = await apiRevokeCustomerPortalToken(authToken, tokenId);
      setOverview(fresh);
      showToast(t(locale, 'webPortalLinkRevoked'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to revoke portal link.');
    }
  };

  if (loading || !overview || !previewStoreConfig) {
    return (
      <div className="py-20 flex flex-col items-center justify-center gap-3 text-[#6e6e73] dark:text-[#a1a1a6]">
        <Loader2 className="w-6 h-6 animate-spin" />
        <span className="text-[13px]">{t(locale, 'loading')}</span>
      </div>
    );
  }

  const activePage =
    overview.pages.find((p) => p.id === activePageId) ??
    overview.pages.find((p) => p.isHome) ??
    overview.pages[0] ??
    null;

  const previewPages: StorePage[] = overview.pages.map((p) =>
    activePage && p.id === activePage.id
      ? {
          ...p,
          title: {
            fa: pageTitleFa || p.title.fa,
            en: pageTitleEn || p.title.en,
          },
          slug: p.isHome ? p.slug : pageSlug || p.slug,
          showInNav: pageShowInNav,
          published: p.isHome ? true : pagePublished,
          sections: draftSections,
        }
      : p,
  );

  const previewPaymentMethods: PublicPaymentMethod[] = [
    ...(enableCod
      ? [
          {
            id: 'cod',
            provider: 'cod' as const,
            labelFa: t('fa', 'storePayOnDelivery'),
            labelEn: t('en', 'storePayOnDelivery'),
          },
        ]
      : []),
    ...(overview.paymentGateways ?? [])
      .filter((g) => g.enabled)
      .map((g) => ({
        id: g.id,
        provider: g.provider,
        labelFa: g.labelFa,
        labelEn: g.labelEn,
        sandbox: g.sandbox,
      })),
  ];

  const selectedSection =
    draftSections.find((s) => s.id === selectedSectionId) ?? draftSections[0] ?? null;

  const subTabs: Array<{ id: WebsiteTab; label: string; icon: typeof Palette }> = [
    { id: 'theme', label: t(locale, 'webTabTheme'), icon: Palette },
    { id: 'builder', label: t(locale, 'webTabBuilder'), icon: LayoutTemplate },
    { id: 'catalog', label: t(locale, 'webTabCatalog'), icon: Package },
    { id: 'blog', label: t(locale, 'webTabBlog'), icon: BookOpen },
    { id: 'reviews', label: t(locale, 'webTabReviews'), icon: MessageSquare },
    { id: 'seo', label: t(locale, 'webTabSeo'), icon: Search },
    { id: 'domains', label: t(locale, 'webTabDomains'), icon: Globe },
    { id: 'commerce', label: t(locale, 'webTabCommerce'), icon: CreditCard },
    { id: 'portal', label: t(locale, 'webTabPortal'), icon: KeyRound },
  ];

  return (
    <div className="space-y-6">
      {/* Top Studio Header & Live Store Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-[#1d1d1f] dark:text-[#f5f5f7]">
            {t(locale, 'mod_website')}
          </h1>
          <p className="text-[13px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
            {t(locale, 'webStudioSubtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => copyToClipboard(storePublicUrl, 'store-url')}
            className="h-10 px-4 rounded-full bg-white border border-[#d2d2d7] text-[13px] font-medium text-[#1d1d1f] inline-flex items-center gap-2 hover:bg-[#f5f5f7] transition-colors dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7] dark:hover:bg-[#2c2c2e]"
          >
            {copiedKey === 'store-url' ? (
              <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Copy className="w-4 h-4 text-[#6e6e73] dark:text-[#a1a1a6]" />
            )}
            <span>
              {copiedKey === 'store-url'
                ? t(locale, 'copied')
                : t(locale, 'webCopyStoreLink')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenStoreSlug(overview.storeConfig.slug)}
            className="h-10 px-5 rounded-full bg-[#0071e3] text-white text-[13px] font-medium inline-flex items-center gap-2 hover:bg-[#0077ed] transition-colors"
          >
            <ExternalLink className="w-4 h-4" />
            <span>{t(locale, 'webOpenStorefront')}</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-[18px] border border-[#e5e5ea] p-4 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
          <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
            {t(locale, 'webKpiPublished')}
          </div>
          <div className="text-[24px] font-semibold tabular-nums mt-1">
            {overview.stats.publishedProducts}
          </div>
        </div>
        <div className="bg-white rounded-[18px] border border-[#e5e5ea] p-4 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
          <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
            {t(locale, 'webKpiFeatured')}
          </div>
          <div className="text-[24px] font-semibold tabular-nums mt-1">
            {overview.stats.featuredProducts}
          </div>
        </div>
        <div className="bg-white rounded-[18px] border border-[#e5e5ea] p-4 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
          <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
            {t(locale, 'webKpiWebOrders')}
          </div>
          <div className="text-[24px] font-semibold tabular-nums mt-1">
            {overview.stats.storefrontOrders}
          </div>
        </div>
        <div className="bg-white rounded-[18px] border border-[#e5e5ea] p-4 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
          <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
            {t(locale, 'webKpiPortalLinks')}
          </div>
          <div className="text-[24px] font-semibold tabular-nums mt-1">
            {overview.stats.activePortalLinks}
          </div>
        </div>
      </div>

      {/* Feedback Banners */}
      {bannerMsg && (
        <div className="px-4 py-3 rounded-[14px] bg-emerald-50 border border-emerald-200 text-emerald-800 text-[13px] flex items-center justify-between dark:bg-emerald-500/15 dark:border-emerald-500/30 dark:text-emerald-300">
          <span>{bannerMsg}</span>
          <button type="button" onClick={() => setBannerMsg(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="px-4 py-3 rounded-[14px] bg-rose-50 border border-rose-200 text-rose-700 text-[13px] flex items-center justify-between dark:bg-rose-500/15 dark:border-rose-500/30 dark:text-rose-400">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Segmented Navigation Bar */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {subTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`h-10 px-4 rounded-full text-[13px] font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-[#1d1d1f] text-white dark:bg-[#f5f5f7] dark:text-[#1d1d1f]'
                  : 'bg-white border border-[#e5e5ea] text-[#1d1d1f] hover:bg-[#f5f5f7] dark:bg-[#1c1c1e] dark:border-[#2c2c2e] dark:text-[#f5f5f7] dark:hover:bg-[#2c2c2e]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: THEME & STORE SETTINGS                                         */}
      {/* ===================================================================== */}
      {activeTab === 'theme' && (
        <div className="space-y-6">
          {/* Modular Theme Gallery */}
          <div className="bg-white rounded-[20px] border border-[#e5e5ea] p-6 space-y-4 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
            <div>
              <h2 className="text-[16px] font-semibold">
                {t(locale, 'webThemesTitle')}
              </h2>
              <p className="text-[12px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                {t(locale, 'webThemesDesc')}
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {STORE_THEME_LIST.map((preset) => {
                const isActive = overview.storeConfig.themeId === preset.id;
                return (
                  <div
                    key={preset.id}
                    className={`rounded-[18px] border overflow-hidden flex flex-col transition-all ${
                      isActive
                        ? 'border-[#0071e3] ring-2 ring-[#0071e3]/15'
                        : 'border-[#e5e5ea] dark:border-[#2c2c2e]'
                    }`}
                  >
                    <div className="aspect-[16/10] bg-[#f5f5f7] overflow-hidden relative dark:bg-[#2c2c2e]">
                      <img
                        src={THEME_PREVIEW_IMG[preset.id]}
                        alt={locale === 'fa' ? preset.nameFa : preset.nameEn}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-[14px] font-semibold">
                            {locale === 'fa' ? preset.nameFa : preset.nameEn}
                          </h3>
                          <span
                            className="w-4 h-4 rounded-full border border-black/10 shrink-0"
                            style={{ backgroundColor: preset.defaultAccent }}
                          />
                        </div>
                        <p className="text-[12px] text-[#6e6e73] mt-1 leading-relaxed dark:text-[#a1a1a6]">
                          {locale === 'fa' ? preset.descFa : preset.descEn}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={saving || isActive || !canEdit}
                        onClick={() => handleApplyTheme(preset.id)}
                        className={`w-full h-9 rounded-full text-[12px] font-medium transition-colors ${
                          isActive
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30'
                            : 'bg-[#1d1d1f] text-white hover:bg-black disabled:opacity-45 dark:bg-[#f5f5f7] dark:text-[#1d1d1f] dark:hover:bg-white'
                        }`}
                      >
                        {isActive
                          ? t(locale, 'webThemeActive')
                          : t(locale, 'webApplyTheme')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Brand Identity, Colors & Contact Details */}
          <form
            onSubmit={handleSaveConfig}
            className="bg-white rounded-[20px] border border-[#e5e5ea] p-6 space-y-6 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]"
          >
            <div className="border-b border-[#f0f0f3] pb-4 dark:border-[#2c2c2e]">
              <h2 className="text-[16px] font-semibold">
                {t(locale, 'webStoreIdentityTitle')}
              </h2>
              <p className="text-[12px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                {t(locale, 'webStoreIdentityDesc')}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <ImageUploadField
                  category="logos"
                  label={t(locale, 'webLogoUrlLabel')}
                  value={logoUrl}
                  onChange={setLogoUrl}
                  disabled={!canEdit}
                />
              </div>

              {isIranPack ? (
                <>
                  <div>
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                      {t(locale, 'webBrandNameFa')}
                    </label>
                    <input
                      type="text"
                      value={brandNameFa}
                      onChange={(e) => setBrandNameFa(e.target.value)}
                      disabled={!canEdit}
                      className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] outline-none focus:border-[#0071e3] dark:border-[#38383a]"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                      {t(locale, 'webBrandNameEn')}
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={brandNameEn}
                      onChange={(e) => setBrandNameEn(e.target.value)}
                      disabled={!canEdit}
                      className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] outline-none focus:border-[#0071e3] dark:border-[#38383a]"
                    />
                  </div>

                  <div>
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                      {t(locale, 'webTaglineFa')}
                    </label>
                    <input
                      type="text"
                      value={taglineFa}
                      onChange={(e) => setTaglineFa(e.target.value)}
                      disabled={!canEdit}
                      className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] outline-none focus:border-[#0071e3] dark:border-[#38383a]"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                      {t(locale, 'webTaglineEn')}
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={taglineEn}
                      onChange={(e) => setTaglineEn(e.target.value)}
                      disabled={!canEdit}
                      className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] outline-none focus:border-[#0071e3] dark:border-[#38383a]"
                    />
                  </div>

                  <div>
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                      {t(locale, 'webAnnouncementFa')}
                    </label>
                    <input
                      type="text"
                      value={announcementFa}
                      onChange={(e) => setAnnouncementFa(e.target.value)}
                      disabled={!canEdit}
                      className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] outline-none focus:border-[#0071e3] dark:border-[#38383a]"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                      {t(locale, 'webAnnouncementEn')}
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={announcementEn}
                      onChange={(e) => setAnnouncementEn(e.target.value)}
                      disabled={!canEdit}
                      className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] outline-none focus:border-[#0071e3] dark:border-[#38383a]"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                      {t(locale, 'webBrandName')}
                    </label>
                    <input
                      type="text"
                      value={brandNameEn}
                      onChange={(e) => {
                        setBrandNameEn(e.target.value);
                        setBrandNameFa(e.target.value);
                      }}
                      disabled={!canEdit}
                      className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] outline-none focus:border-[#0071e3] dark:border-[#38383a]"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                      {t(locale, 'webTagline')}
                    </label>
                    <input
                      type="text"
                      value={taglineEn}
                      onChange={(e) => {
                        setTaglineEn(e.target.value);
                        setTaglineFa(e.target.value);
                      }}
                      disabled={!canEdit}
                      className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] outline-none focus:border-[#0071e3] dark:border-[#38383a]"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                      {t(locale, 'webAnnouncement')}
                    </label>
                    <input
                      type="text"
                      value={announcementEn}
                      onChange={(e) => {
                        setAnnouncementEn(e.target.value);
                        setAnnouncementFa(e.target.value);
                      }}
                      disabled={!canEdit}
                      className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] outline-none focus:border-[#0071e3] dark:border-[#38383a]"
                    />
                  </div>
                </>
              )}
            </div>

            {/* Accent Color & Button Geometry */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#f0f0f3] dark:border-[#2c2c2e]">
              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-2 dark:text-[#a1a1a6]">
                  {t(locale, 'webAccentColorLabel')}
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {ACCENT_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => setAccentColor(hex)}
                      className={`w-8 h-8 rounded-full border-2 transition-transform ${
                        accentColor.toLowerCase() === hex
                          ? 'scale-110 border-[#1d1d1f]'
                          : 'border-transparent'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <input
                    type="color"
                    value={accentColor}
                    onChange={(e) => setAccentColor(e.target.value)}
                    disabled={!canEdit}
                    className="w-9 h-9 rounded-full cursor-pointer border border-[#d2d2d7] p-0.5 bg-white dark:border-[#38383a] dark:bg-[#1c1c1e]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-2 dark:text-[#a1a1a6]">
                  {t(locale, 'webButtonStyleLabel')}
                </label>
                <div className="flex items-center gap-2">
                  {(['pill', 'rounded', 'sharp'] as StoreButtonStyle[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => setButtonStyle(st)}
                      className={`h-9 px-4 text-[12px] font-medium border transition-colors ${
                        st === 'pill'
                          ? 'rounded-full'
                          : st === 'rounded'
                            ? 'rounded-[10px]'
                            : 'rounded-[6px]'
                      } ${
                        buttonStyle === st
                          ? 'bg-[#1d1d1f] text-white border-[#1d1d1f] dark:bg-[#f5f5f7] dark:text-[#1d1d1f] dark:border-[#f5f5f7]'
                          : 'bg-white text-[#1d1d1f] border-[#d2d2d7] dark:bg-[#1c1c1e] dark:text-[#f5f5f7] dark:border-[#38383a]'
                      }`}
                    >
                      {t(
                        locale,
                        st === 'pill'
                          ? 'webBtnStylePill'
                          : st === 'rounded'
                            ? 'webBtnStyleRounded'
                            : 'webBtnStyleSharp',
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Contact & Portal Features */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#f0f0f3] dark:border-[#2c2c2e]">
              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                  {t(locale, 'phone')}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  disabled={!canEdit}
                  className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] outline-none focus:border-[#0071e3] dark:border-[#38383a]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                  {t(locale, 'email')}
                </label>
                <input
                  type="email"
                  dir="ltr"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  disabled={!canEdit}
                  className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] outline-none focus:border-[#0071e3] dark:border-[#38383a]"
                />
              </div>
              {isIranPack ? (
                <>
                  <div>
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                      {t(locale, 'webAddressFa')}
                    </label>
                    <input
                      type="text"
                      value={contactAddressFa}
                      onChange={(e) => setContactAddressFa(e.target.value)}
                      disabled={!canEdit}
                      className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] outline-none focus:border-[#0071e3] dark:border-[#38383a]"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                      {t(locale, 'webAddressEn')}
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={contactAddressEn}
                      onChange={(e) => setContactAddressEn(e.target.value)}
                      disabled={!canEdit}
                      className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] outline-none focus:border-[#0071e3] dark:border-[#38383a]"
                    />
                  </div>
                </>
              ) : (
                <div className="md:col-span-2">
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {t(locale, 'webAddress')}
                  </label>
                  <input
                    type="text"
                    value={contactAddressEn}
                    onChange={(e) => {
                      setContactAddressEn(e.target.value);
                      setContactAddressFa(e.target.value);
                    }}
                    disabled={!canEdit}
                    className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] outline-none focus:border-[#0071e3] dark:border-[#38383a]"
                  />
                </div>
              )}
            </div>

            {canEdit && (
              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="h-10 px-6 rounded-full bg-[#0071e3] text-white text-[13px] font-medium inline-flex items-center gap-2 hover:bg-[#0077ed] disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? t(locale, 'saving') : t(locale, 'saveChanges')}</span>
                </button>
              </div>
            )}
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: MODULAR SECTION PAGE BUILDER + LIVE PREVIEW                    */}
      {/* ===================================================================== */}
      {activeTab === 'builder' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left Panel: Multi-Page Switcher + Section Tree + Inspector */}
          <div className="xl:col-span-4 space-y-4">
            {/* Multi-Page Manager Card */}
            <div className="bg-white rounded-[20px] border border-[#e5e5ea] p-4 space-y-3 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[14px] font-semibold inline-flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-[#6e6e73] dark:text-[#a1a1a6]" />
                  <span>{t(locale, 'webPagesTitle')}</span>
                </h2>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setCreatePageOpen(true)}
                    className="h-8 px-3 rounded-full bg-[#1d1d1f] text-white text-[12px] font-medium inline-flex items-center gap-1 hover:bg-black transition-colors dark:bg-[#f5f5f7] dark:text-[#1d1d1f] dark:hover:bg-white"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t(locale, 'webNewPageBtn')}</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {overview.pages.map((pg) => {
                  const isSelected = activePage?.id === pg.id;
                  return (
                    <button
                      key={pg.id}
                      type="button"
                      onClick={() => loadPageDraft(pg)}
                      className={`h-8 px-3 rounded-full text-[12px] font-medium inline-flex items-center gap-1.5 border transition-colors ${
                        isSelected
                          ? 'bg-[#0071e3] text-white border-[#0071e3]'
                          : 'bg-[#f5f5f7] text-[#1d1d1f] border-[#e5e5ea] hover:bg-[#ebebf0] dark:bg-[#2c2c2e] dark:text-[#f5f5f7] dark:border-[#2c2c2e]'
                      }`}
                    >
                      <span className="truncate max-w-[130px]">
                        {pickText(pg.title, locale)}
                      </span>
                      {pg.isHome && (
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                            isSelected ? 'bg-white/20 text-white dark:bg-[#1c1c1e]/20' : 'bg-white text-[#6e6e73] dark:bg-[#1c1c1e] dark:text-[#a1a1a6]'
                          }`}
                        >
                          {t(locale, 'webHomePageBadge')}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {activePage && (
                <div className="pt-2.5 border-t border-[#f0f0f3] space-y-2.5 dark:border-[#2c2c2e]">
                  {isIranPack ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                          {t(locale, 'webPageTitleFa')}
                        </label>
                        <input
                          type="text"
                          value={pageTitleFa}
                          onChange={(e) => setPageTitleFa(e.target.value)}
                          disabled={!canEdit}
                          className="w-full h-8 px-3 rounded-full border border-[#d2d2d7] text-[12px] dark:border-[#38383a]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                          {t(locale, 'webPageTitleEn')}
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          value={pageTitleEn}
                          onChange={(e) => setPageTitleEn(e.target.value)}
                          disabled={!canEdit}
                          className="w-full h-8 px-3 rounded-full border border-[#d2d2d7] text-[12px] dark:border-[#38383a]"
                        />
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                        {t(locale, 'webPageTitle')}
                      </label>
                      <input
                        type="text"
                        value={pageTitleEn}
                        onChange={(e) => {
                          setPageTitleEn(e.target.value);
                          setPageTitleFa(e.target.value);
                        }}
                        disabled={!canEdit}
                        className="w-full h-8 px-3 rounded-full border border-[#d2d2d7] text-[12px] dark:border-[#38383a]"
                      />
                    </div>
                  )}
                  {!activePage.isHome && (
                    <div>
                      <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                        {t(locale, 'webPageSlugLabel')}
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={pageSlug}
                        onChange={(e) => setPageSlug(e.target.value)}
                        disabled={!canEdit}
                        className="w-full h-8 px-3 rounded-full border border-[#d2d2d7] text-[12px] font-mono dark:border-[#38383a]"
                      />
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={pageShowInNav}
                          onChange={(e) => setPageShowInNav(e.target.checked)}
                          disabled={!canEdit}
                          className="accent-[#0071e3]"
                        />
                        <span>{t(locale, 'webPageShowInNav')}</span>
                      </label>
                      {!activePage.isHome && (
                        <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={pagePublished}
                            onChange={(e) => setPagePublished(e.target.checked)}
                            disabled={!canEdit}
                            className="accent-[#0071e3]"
                          />
                          <span>{t(locale, 'webPagePublished')}</span>
                        </label>
                      )}
                    </div>
                    {!activePage.isHome && canEdit && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={handleDeleteActivePage}
                        className="text-[11px] font-medium text-rose-600 hover:text-rose-700 inline-flex items-center gap-1 dark:text-rose-400 dark:hover:text-rose-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{t(locale, 'webDeletePageConfirm')}</span>
                      </button>
                    )}
                  </div>

                  {/* Collapsible Per-Page SEO Metadata */}
                  <div className="pt-2 border-t border-[#f0f0f3] dark:border-[#2c2c2e]">
                    <button
                      type="button"
                      onClick={() => setPageSeoOpen((v) => !v)}
                      className="w-full flex items-center justify-between text-[11px] font-medium text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-[#f5f5f7]"
                    >
                      <span>{t(locale, 'webPageSeoToggle')}</span>
                      {pageSeoOpen ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                    {pageSeoOpen && (
                      <div className="mt-2.5 space-y-2">
                        {isIranPack ? (
                          <>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[10px] text-[#6e6e73] mb-0.5 dark:text-[#a1a1a6]">
                                  {t(locale, 'webSeoTitleFa')}
                                </label>
                                <input
                                  type="text"
                                  value={pageSeoTitleFa}
                                  onChange={(e) => setPageSeoTitleFa(e.target.value)}
                                  disabled={!canEdit}
                                  className="w-full h-8 px-3 rounded-full border border-[#d2d2d7] text-[11px] dark:border-[#38383a]"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] text-[#6e6e73] mb-0.5 dark:text-[#a1a1a6]">
                                  {t(locale, 'webSeoTitleEn')}
                                </label>
                                <input
                                  type="text"
                                  dir="ltr"
                                  value={pageSeoTitleEn}
                                  onChange={(e) => setPageSeoTitleEn(e.target.value)}
                                  disabled={!canEdit}
                                  className="w-full h-8 px-3 rounded-full border border-[#d2d2d7] text-[11px] dark:border-[#38383a]"
                                />
                              </div>
                            </div>
                            <div>
                              <label className="block text-[10px] text-[#6e6e73] mb-0.5 dark:text-[#a1a1a6]">
                                {t(locale, 'webSeoDescFa')}
                              </label>
                              <textarea
                                rows={2}
                                value={pageSeoDescFa}
                                onChange={(e) => setPageSeoDescFa(e.target.value)}
                                disabled={!canEdit}
                                className="w-full p-2.5 rounded-[12px] border border-[#d2d2d7] text-[11px] resize-none dark:border-[#38383a]"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-[#6e6e73] mb-0.5 dark:text-[#a1a1a6]">
                                {t(locale, 'webSeoDescEn')}
                              </label>
                              <textarea
                                rows={2}
                                dir="ltr"
                                value={pageSeoDescEn}
                                onChange={(e) => setPageSeoDescEn(e.target.value)}
                                disabled={!canEdit}
                                className="w-full p-2.5 rounded-[12px] border border-[#d2d2d7] text-[11px] resize-none dark:border-[#38383a]"
                              />
                            </div>
                          </>
                        ) : (
                          <>
                            <div>
                              <label className="block text-[10px] text-[#6e6e73] mb-0.5 dark:text-[#a1a1a6]">
                                {t(locale, 'webSeoTitle')}
                              </label>
                              <input
                                type="text"
                                value={pageSeoTitleEn}
                                onChange={(e) => {
                                  setPageSeoTitleEn(e.target.value);
                                  setPageSeoTitleFa(e.target.value);
                                }}
                                disabled={!canEdit}
                                className="w-full h-8 px-3 rounded-full border border-[#d2d2d7] text-[11px] dark:border-[#38383a]"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-[#6e6e73] mb-0.5 dark:text-[#a1a1a6]">
                                {t(locale, 'webSeoDesc')}
                              </label>
                              <textarea
                                rows={2}
                                value={pageSeoDescEn}
                                onChange={(e) => {
                                  setPageSeoDescEn(e.target.value);
                                  setPageSeoDescFa(e.target.value);
                                }}
                                disabled={!canEdit}
                                className="w-full p-2.5 rounded-[12px] border border-[#d2d2d7] text-[11px] resize-none dark:border-[#38383a]"
                              />
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="bg-white rounded-[20px] border border-[#e5e5ea] p-4 space-y-3 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[14px] font-semibold">
                  {t(locale, 'webSectionsListTitle')}
                </h2>
                <div className="relative">
                  <button
                    type="button"
                    disabled={!canEdit}
                    onClick={() => setAddBlockOpen((v) => !v)}
                    className="h-8 px-3 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[12px] font-medium inline-flex items-center gap-1 dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t(locale, 'webAddSection')}</span>
                  </button>
                  {addBlockOpen && (
                    <div className="absolute end-0 mt-2 w-64 bg-white rounded-[16px] border border-[#e5e5ea] shadow-xl p-1.5 z-30 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
                      {SECTION_BLOCK_LIST.map((def) => (
                        <button
                          key={def.type}
                          type="button"
                          onClick={() => addSectionBlock(def.type)}
                          className="w-full px-3 py-2 rounded-[10px] text-start hover:bg-[#f5f5f7] transition-colors dark:hover:bg-[#2c2c2e]"
                        >
                          <div className="text-[12px] font-semibold">
                            {locale === 'fa' ? def.labelFa : def.labelEn}
                          </div>
                          <div className="text-[11px] text-[#6e6e73] line-clamp-1 dark:text-[#a1a1a6]">
                            {locale === 'fa' ? def.descFa : def.descEn}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                {draftSections.map((sec, idx) => {
                  const def = SECTION_BLOCK_REGISTRY[sec.type];
                  const active = selectedSection?.id === sec.id;
                  return (
                    <div
                      key={sec.id}
                      onClick={() => setSelectedSectionId(sec.id)}
                      className={`p-2.5 rounded-[12px] border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        active
                          ? 'border-[#0071e3] bg-[#0071e3]/5'
                          : 'border-[#ececf0] hover:bg-[#fafafa] dark:hover:bg-[#242426]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div
                          className={`text-[12px] font-semibold truncate ${
                            sec.visible ? 'text-[#1d1d1f] dark:text-[#f5f5f7]' : 'text-[#86868b] line-through dark:text-[#8e8e93]'
                          }`}
                        >
                          {locale === 'fa' ? def?.labelFa : def?.labelEn}
                        </div>
                      </div>
                      <div
                        className="flex items-center gap-0.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => moveSection(idx, -1)}
                          disabled={idx === 0 || !canEdit}
                          className="p-1 rounded-full hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveSection(idx, 1)}
                          disabled={idx === draftSections.length - 1 || !canEdit}
                          className="p-1 rounded-full hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleSectionVisibility(sec.id)}
                          disabled={!canEdit}
                          className="p-1 rounded-full hover:bg-black/5 dark:hover:bg-white/10"
                        >
                          {sec.visible ? (
                            <Eye className="w-3.5 h-3.5 text-[#1d1d1f] dark:text-[#f5f5f7]" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5 text-[#86868b] dark:text-[#8e8e93]" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => removeSection(sec.id)}
                          disabled={!canEdit || draftSections.length <= 1}
                          className="p-1 rounded-full hover:bg-rose-50 text-rose-600 disabled:opacity-30 dark:hover:bg-rose-500/15 dark:text-rose-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {canEdit && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSavePageSections}
                  className="w-full h-10 rounded-full bg-[#0071e3] text-white text-[13px] font-medium inline-flex items-center justify-center gap-2 hover:bg-[#0077ed] disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? t(locale, 'saving') : t(locale, 'webSaveLayout')}</span>
                </button>
              )}
            </div>

            {/* Selected Section Property Inspector */}
            {selectedSection && (
              <div className="bg-white rounded-[20px] border border-[#e5e5ea] p-4 space-y-3 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
                <h3 className="text-[13px] font-semibold">
                  {t(locale, 'webSectionInspector')}:{' '}
                  <span className="text-[#0071e3] dark:text-[#2997ff]">
                    {locale === 'fa'
                      ? SECTION_BLOCK_REGISTRY[selectedSection.type]?.labelFa
                      : SECTION_BLOCK_REGISTRY[selectedSection.type]?.labelEn}
                  </span>
                </h3>

                {selectedSection.type === 'hero' && (
                  <div className="space-y-3">
                    {isIranPack ? (
                      <>
                        <div>
                          <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                            {t(locale, 'webFieldHeadlineFa')}
                          </label>
                          <input
                            type="text"
                            value={String(selectedSection.settings.headlineFa ?? '')}
                            onChange={(e) =>
                              updateSectionSetting(
                                selectedSection.id,
                                'headlineFa',
                                e.target.value,
                              )
                            }
                            className="w-full h-9 px-3.5 rounded-full border border-[#d2d2d7] text-[12px] dark:border-[#38383a]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                            {t(locale, 'webFieldHeadlineEn')}
                          </label>
                          <input
                            type="text"
                            dir="ltr"
                            value={String(selectedSection.settings.headlineEn ?? '')}
                            onChange={(e) =>
                              updateSectionSetting(
                                selectedSection.id,
                                'headlineEn',
                                e.target.value,
                              )
                            }
                            className="w-full h-9 px-3.5 rounded-full border border-[#d2d2d7] text-[12px] dark:border-[#38383a]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                            {t(locale, 'webFieldSubtitleFa')}
                          </label>
                          <textarea
                            rows={2}
                            value={String(selectedSection.settings.subtitleFa ?? '')}
                            onChange={(e) =>
                              updateSectionSetting(
                                selectedSection.id,
                                'subtitleFa',
                                e.target.value,
                              )
                            }
                            className="w-full p-3 rounded-[14px] border border-[#d2d2d7] text-[12px] resize-none dark:border-[#38383a]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                            {t(locale, 'webFieldSubtitleEn')}
                          </label>
                          <textarea
                            rows={2}
                            dir="ltr"
                            value={String(selectedSection.settings.subtitleEn ?? '')}
                            onChange={(e) =>
                              updateSectionSetting(
                                selectedSection.id,
                                'subtitleEn',
                                e.target.value,
                              )
                            }
                            className="w-full p-3 rounded-[14px] border border-[#d2d2d7] text-[12px] resize-none dark:border-[#38383a]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                            {t(locale, 'webFieldCtaFa')}
                          </label>
                          <input
                            type="text"
                            value={String(selectedSection.settings.ctaLabelFa ?? '')}
                            onChange={(e) =>
                              updateSectionSetting(
                                selectedSection.id,
                                'ctaLabelFa',
                                e.target.value,
                              )
                            }
                            className="w-full h-9 px-3.5 rounded-full border border-[#d2d2d7] text-[12px] dark:border-[#38383a]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                            {t(locale, 'webFieldCtaEn')}
                          </label>
                          <input
                            type="text"
                            dir="ltr"
                            value={String(selectedSection.settings.ctaLabelEn ?? '')}
                            onChange={(e) =>
                              updateSectionSetting(
                                selectedSection.id,
                                'ctaLabelEn',
                                e.target.value,
                              )
                            }
                            className="w-full h-9 px-3.5 rounded-full border border-[#d2d2d7] text-[12px] dark:border-[#38383a]"
                          />
                        </div>
                      </>
                    ) : (
                      <>
                        <div>
                          <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                            {t(locale, 'webFieldHeadline')}
                          </label>
                          <input
                            type="text"
                            value={String(
                              selectedSection.settings.headlineEn ??
                                selectedSection.settings.headlineFa ??
                                '',
                            )}
                            onChange={(e) =>
                              updateSectionSettings(selectedSection.id, {
                                headlineEn: e.target.value,
                                headlineFa: e.target.value,
                              })
                            }
                            className="w-full h-9 px-3.5 rounded-full border border-[#d2d2d7] text-[12px] dark:border-[#38383a]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                            {t(locale, 'webFieldSubtitle')}
                          </label>
                          <textarea
                            rows={2}
                            value={String(
                              selectedSection.settings.subtitleEn ??
                                selectedSection.settings.subtitleFa ??
                                '',
                            )}
                            onChange={(e) =>
                              updateSectionSettings(selectedSection.id, {
                                subtitleEn: e.target.value,
                                subtitleFa: e.target.value,
                              })
                            }
                            className="w-full p-3 rounded-[14px] border border-[#d2d2d7] text-[12px] resize-none dark:border-[#38383a]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                            {t(locale, 'webFieldCta')}
                          </label>
                          <input
                            type="text"
                            value={String(
                              selectedSection.settings.ctaLabelEn ??
                                selectedSection.settings.ctaLabelFa ??
                                '',
                            )}
                            onChange={(e) =>
                              updateSectionSettings(selectedSection.id, {
                                ctaLabelEn: e.target.value,
                                ctaLabelFa: e.target.value,
                              })
                            }
                            className="w-full h-9 px-3.5 rounded-full border border-[#d2d2d7] text-[12px] dark:border-[#38383a]"
                          />
                        </div>
                      </>
                    )}
                    <div>
                      <ImageUploadField
                        category="sections"
                        compact
                        label={t(locale, 'webFieldCustomHeroImg')}
                        value={String(selectedSection.settings.imageUrl ?? '')}
                        onChange={(nextUrl) =>
                          updateSectionSetting(
                            selectedSection.id,
                            'imageUrl',
                            nextUrl,
                          )
                        }
                        disabled={!canEdit}
                      />
                    </div>
                  </div>
                )}

                {selectedSection.type !== 'hero' && (
                  <div className="space-y-3">
                    {isIranPack ? (
                      <>
                        <div>
                          <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                            {t(locale, 'webFieldTitleFa')}
                          </label>
                          <input
                            type="text"
                            value={String(selectedSection.settings.titleFa ?? '')}
                            onChange={(e) =>
                              updateSectionSetting(
                                selectedSection.id,
                                'titleFa',
                                e.target.value,
                              )
                            }
                            className="w-full h-9 px-3.5 rounded-full border border-[#d2d2d7] text-[12px] dark:border-[#38383a]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                            {t(locale, 'webFieldTitleEn')}
                          </label>
                          <input
                            type="text"
                            dir="ltr"
                            value={String(selectedSection.settings.titleEn ?? '')}
                            onChange={(e) =>
                              updateSectionSetting(
                                selectedSection.id,
                                'titleEn',
                                e.target.value,
                              )
                            }
                            className="w-full h-9 px-3.5 rounded-full border border-[#d2d2d7] text-[12px] dark:border-[#38383a]"
                          />
                        </div>
                      </>
                    ) : (
                      <div>
                        <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                          {t(locale, 'webFieldTitle')}
                        </label>
                        <input
                          type="text"
                          value={String(
                            selectedSection.settings.titleEn ??
                              selectedSection.settings.titleFa ??
                              '',
                          )}
                          onChange={(e) =>
                            updateSectionSettings(selectedSection.id, {
                              titleEn: e.target.value,
                              titleFa: e.target.value,
                            })
                          }
                          className="w-full h-9 px-3.5 rounded-full border border-[#d2d2d7] text-[12px] dark:border-[#38383a]"
                        />
                      </div>
                    )}

                    {(selectedSection.type === 'promo_strip' ||
                      selectedSection.type === 'rich_text') &&
                      (isIranPack ? (
                        <>
                          <div>
                            <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                              {t(locale, 'webFieldBodyFa')}
                            </label>
                            <textarea
                              rows={3}
                              value={String(selectedSection.settings.bodyFa ?? '')}
                              onChange={(e) =>
                                updateSectionSetting(
                                  selectedSection.id,
                                  'bodyFa',
                                  e.target.value,
                                )
                              }
                              className="w-full p-3 rounded-[14px] border border-[#d2d2d7] text-[12px] resize-none dark:border-[#38383a]"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                              {t(locale, 'webFieldBodyEn')}
                            </label>
                            <textarea
                              rows={2}
                              dir="ltr"
                              value={String(selectedSection.settings.bodyEn ?? '')}
                              onChange={(e) =>
                                updateSectionSetting(
                                  selectedSection.id,
                                  'bodyEn',
                                  e.target.value,
                                )
                              }
                              className="w-full p-3 rounded-[14px] border border-[#d2d2d7] text-[12px] resize-none dark:border-[#38383a]"
                            />
                          </div>
                        </>
                      ) : (
                        <div>
                          <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                            {t(locale, 'webFieldBody')}
                          </label>
                          <textarea
                            rows={3}
                            value={String(
                              selectedSection.settings.bodyEn ??
                                selectedSection.settings.bodyFa ??
                                '',
                            )}
                            onChange={(e) =>
                              updateSectionSettings(selectedSection.id, {
                                bodyEn: e.target.value,
                                bodyFa: e.target.value,
                              })
                            }
                            className="w-full p-3 rounded-[14px] border border-[#d2d2d7] text-[12px] resize-none dark:border-[#38383a]"
                          />
                        </div>
                      ))}

                    {selectedSection.type === 'featured_products' && (
                      <label className="inline-flex items-center gap-2 text-[12px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedSection.settings.showFeaturedFirst !== false}
                          onChange={(e) =>
                            updateSectionSetting(
                              selectedSection.id,
                              'showFeaturedFirst',
                              e.target.checked,
                            )
                          }
                          className="accent-[#0071e3]"
                        />
                        <span>{t(locale, 'webShowFeaturedFirst')}</span>
                      </label>
                    )}

                    {selectedSection.type === 'lead_form' && (
                      <div className="space-y-3 pt-1">
                        <div>
                          <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                            {t(locale, 'webLeadFormSelectLabel')}
                          </label>
                          <select
                            value={String(selectedSection.settings.formSlug ?? '')}
                            onChange={(e) =>
                              updateSectionSetting(
                                selectedSection.id,
                                'formSlug',
                                e.target.value,
                              )
                            }
                            className="w-full h-9 px-3 rounded-full border border-[#d2d2d7] bg-white text-[12px] dark:border-[#38383a] dark:bg-[#1c1c1e]"
                          >
                            <option value="">
                              {t(locale, 'webLeadFormDefaultOption')}
                            </option>
                            {(overview.leadForms ?? []).map((lf) => (
                              <option key={lf.slug} value={lf.slug}>
                                {pickText(lf.title, locale)} ({lf.slug})
                              </option>
                            ))}
                          </select>
                        </div>
                        {isIranPack ? (
                          <>
                            <div>
                              <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                                {t(locale, 'webFieldSubtitleFa')}
                              </label>
                              <textarea
                                rows={2}
                                value={String(selectedSection.settings.subtitleFa ?? '')}
                                onChange={(e) =>
                                  updateSectionSetting(
                                    selectedSection.id,
                                    'subtitleFa',
                                    e.target.value,
                                  )
                                }
                                className="w-full p-2.5 rounded-[14px] border border-[#d2d2d7] text-[12px] resize-none dark:border-[#38383a]"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                                {t(locale, 'webFieldSubtitleEn')}
                              </label>
                              <textarea
                                rows={2}
                                dir="ltr"
                                value={String(selectedSection.settings.subtitleEn ?? '')}
                                onChange={(e) =>
                                  updateSectionSetting(
                                    selectedSection.id,
                                    'subtitleEn',
                                    e.target.value,
                                  )
                                }
                                className="w-full p-2.5 rounded-[14px] border border-[#d2d2d7] text-[12px] resize-none dark:border-[#38383a]"
                              />
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                                  {t(locale, 'webLeadFormSubmitLabelFa')}
                                </label>
                                <input
                                  type="text"
                                  value={String(selectedSection.settings.submitLabelFa ?? '')}
                                  onChange={(e) =>
                                    updateSectionSetting(
                                      selectedSection.id,
                                      'submitLabelFa',
                                      e.target.value,
                                    )
                                  }
                                  className="w-full h-9 px-3 rounded-full border border-[#d2d2d7] text-[12px] dark:border-[#38383a]"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                                  {t(locale, 'webLeadFormSubmitLabelEn')}
                                </label>
                                <input
                                  type="text"
                                  dir="ltr"
                                  value={String(selectedSection.settings.submitLabelEn ?? '')}
                                  onChange={(e) =>
                                    updateSectionSetting(
                                      selectedSection.id,
                                      'submitLabelEn',
                                      e.target.value,
                                    )
                                  }
                                  className="w-full h-9 px-3 rounded-full border border-[#d2d2d7] text-[12px] dark:border-[#38383a]"
                                />
                              </div>
                            </div>
                          </>
                        ) : (
                          <>
                            <div>
                              <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                                {t(locale, 'webFieldSubtitle')}
                              </label>
                              <textarea
                                rows={2}
                                value={String(
                                  selectedSection.settings.subtitleEn ??
                                    selectedSection.settings.subtitleFa ??
                                    '',
                                )}
                                onChange={(e) =>
                                  updateSectionSettings(selectedSection.id, {
                                    subtitleEn: e.target.value,
                                    subtitleFa: e.target.value,
                                  })
                                }
                                className="w-full p-2.5 rounded-[14px] border border-[#d2d2d7] text-[12px] resize-none dark:border-[#38383a]"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                                {t(locale, 'webLeadFormSubmitLabel')}
                              </label>
                              <input
                                type="text"
                                value={String(
                                  selectedSection.settings.submitLabelEn ??
                                    selectedSection.settings.submitLabelFa ??
                                    '',
                                )}
                                onChange={(e) =>
                                  updateSectionSettings(selectedSection.id, {
                                    submitLabelEn: e.target.value,
                                    submitLabelFa: e.target.value,
                                  })
                                }
                                className="w-full h-9 px-3 rounded-full border border-[#d2d2d7] text-[12px] dark:border-[#38383a]"
                              />
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    {selectedSection.type === 'blog_posts' && (
                      <div className="space-y-3 pt-1">
                        {isIranPack ? (
                          <>
                            <div>
                              <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                                {t(locale, 'webFieldSubtitleFa')}
                              </label>
                              <input
                                type="text"
                                value={String(selectedSection.settings.subtitleFa ?? '')}
                                onChange={(e) =>
                                  updateSectionSetting(
                                    selectedSection.id,
                                    'subtitleFa',
                                    e.target.value,
                                  )
                                }
                                className="w-full h-9 px-3.5 rounded-full border border-[#d2d2d7] text-[12px] dark:border-[#38383a]"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                                {t(locale, 'webFieldSubtitleEn')}
                              </label>
                              <input
                                type="text"
                                dir="ltr"
                                value={String(selectedSection.settings.subtitleEn ?? '')}
                                onChange={(e) =>
                                  updateSectionSetting(
                                    selectedSection.id,
                                    'subtitleEn',
                                    e.target.value,
                                  )
                                }
                                className="w-full h-9 px-3.5 rounded-full border border-[#d2d2d7] text-[12px] dark:border-[#38383a]"
                              />
                            </div>
                          </>
                        ) : (
                          <div>
                            <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                              {t(locale, 'webFieldSubtitle')}
                            </label>
                            <input
                              type="text"
                              value={String(
                                selectedSection.settings.subtitleEn ??
                                  selectedSection.settings.subtitleFa ??
                                  '',
                              )}
                              onChange={(e) =>
                                updateSectionSettings(selectedSection.id, {
                                  subtitleEn: e.target.value,
                                  subtitleFa: e.target.value,
                                })
                              }
                              className="w-full h-9 px-3.5 rounded-full border border-[#d2d2d7] text-[12px] dark:border-[#38383a]"
                            />
                          </div>
                        )}
                        <div>
                          <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                            {t(locale, 'quantity')}
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={12}
                            dir="ltr"
                            value={Number(selectedSection.settings.maxItems ?? 3)}
                            onChange={(e) =>
                              updateSectionSetting(
                                selectedSection.id,
                                'maxItems',
                                Math.max(1, Math.min(12, Number(e.target.value) || 3)),
                              )
                            }
                            className="w-28 h-9 px-3.5 rounded-full border border-[#d2d2d7] text-[12px] tabular-nums dark:border-[#38383a]"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Panel: Live Interactive Storefront Preview */}
          <div className="xl:col-span-8 bg-white rounded-[20px] border border-[#e5e5ea] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
            <div className="px-4 py-3 border-b border-[#e5e5ea] bg-[#fbfbfd] flex items-center justify-between gap-3 dark:border-[#2c2c2e] dark:bg-[#161618]">
              <div className="flex items-center gap-2 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                <Globe className="w-4 h-4" />
                <span className="font-mono truncate max-w-[300px]" dir="ltr">
                  /?store={previewStoreConfig.slug}
                  {activePage && !activePage.isHome ? `&page=${pageSlug || activePage.slug}` : ''}
                </span>
              </div>
              <div className="flex items-center gap-1 bg-[#f0f0f3] p-1 rounded-full dark:bg-[#2c2c2e]">
                <button
                  type="button"
                  onClick={() => setPreviewViewport('desktop')}
                  className={`h-7 px-3 rounded-full text-[11px] font-medium inline-flex items-center gap-1 ${
                    previewViewport === 'desktop'
                      ? 'bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                      : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>{t(locale, 'webDesktopPreview')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewViewport('mobile')}
                  className={`h-7 px-3 rounded-full text-[11px] font-medium inline-flex items-center gap-1 ${
                    previewViewport === 'mobile'
                      ? 'bg-white text-[#1d1d1f] shadow-xs dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                      : 'text-[#6e6e73] dark:text-[#a1a1a6]'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>{t(locale, 'webMobilePreview')}</span>
                </button>
              </div>
            </div>

            <div className="bg-[#ececf0] dark:bg-[#161618] p-3 sm:p-5 overflow-x-hidden">
              <div
                className={`mx-auto bg-white shadow-lg border border-[#d2d2d7] transition-all overflow-y-auto overflow-x-hidden relative dark:bg-[#1c1c1e] dark:border-[#38383a] ${
                  previewViewport === 'mobile'
                    ? 'w-full max-w-[390px] h-[680px] rounded-[28px] ring-4 ring-[#1d1d1f]/10'
                    : 'w-full h-[680px] rounded-[16px]'
                }`}
              >
                <StorefrontRenderer
                  store={previewStoreConfig}
                  sections={draftSections}
                  pages={previewPages}
                  activePageSlug={activePage?.slug}
                  onSelectPage={(nextSlug) => {
                    const matched = overview.pages.find((pg) => pg.slug === nextSlug);
                    if (matched) loadPageDraft(matched);
                  }}
                  leadForms={overview.leadForms}
                  shippingMethods={draftShipping.filter((m) => m.enabled)}
                  paymentMethods={previewPaymentMethods}
                  blogPosts={(overview.blogPosts ?? []).filter((p) => p.published)}
                  reviews={(overview.reviews ?? []).filter((r) => r.status === 'approved')}
                  categories={previewCategories}
                  products={previewProducts}
                  locale={locale}
                  currency={currency}
                  previewMode
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: INVENTORY-CONNECTED STORE CATALOG                              */}
      {/* ===================================================================== */}
      {activeTab === 'catalog' && (
        <div className="bg-white rounded-[20px] border border-[#e5e5ea] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
          <div className="px-5 py-2.5 border-b border-[#f0f0f3] bg-[#0071e3]/[0.05] text-[12px] text-[#1d1d1f] flex items-center gap-2 dark:border-[#2c2c2e] dark:text-[#f5f5f7]">
            <Globe className="w-3.5 h-3.5 text-[#0071e3] shrink-0 dark:text-[#2997ff]" />
            <span>{t(locale, 'webCategoriesAutoSyncNote')}</span>
          </div>
          <div className="p-4 sm:p-5 border-b border-[#f0f0f3] dark:border-[#2c2c2e]">
            <CollapsibleFilterBar
              locale={locale}
              searchValue={catalogSearch}
              onSearchChange={setCatalogSearch}
              searchPlaceholder={t(locale, 'search')}
              activeFilterCount={
                (catalogCategoryFilter !== 'all' ? 1 : 0) +
                (catalogFilter !== 'all' ? 1 : 0)
              }
              onResetFilters={() => {
                setCatalogCategoryFilter('all');
                setCatalogFilter('all');
              }}
            >
              <select
                value={catalogCategoryFilter}
                onChange={(e) => setCatalogCategoryFilter(e.target.value)}
                className="h-9 rounded-full bg-white border border-[#d2d2d7] ps-3.5 pe-7 text-[12px] text-[#1d1d1f] focus:border-[#0071e3] focus:outline-none dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
              >
                <option value="all">{t(locale, 'invAllCategoriesOption')}</option>
                <option value="uncategorized">
                  {t(locale, 'invUncategorizedFilterOption')}
                </option>
                {(state.categories ?? []).map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {pickText(cat.name, locale)}
                  </option>
                ))}
              </select>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {(['all', 'published', 'draft'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setCatalogFilter(f)}
                    className={`h-9 px-3.5 rounded-full text-[12px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                      catalogFilter === f
                        ? 'bg-[#1d1d1f] text-white dark:bg-[#f5f5f7] dark:text-[#1d1d1f]'
                        : 'bg-[#f5f5f7] text-[#1d1d1f] hover:bg-[#e8e8ed] dark:bg-[#2c2c2e] dark:text-[#f5f5f7] dark:hover:bg-[#3a3a3c]'
                    }`}
                  >
                    {t(
                      locale,
                      f === 'all'
                        ? 'all'
                        : f === 'published'
                          ? 'webFilterPublished'
                          : 'webFilterHidden',
                    )}
                  </button>
                ))}
              </div>
            </CollapsibleFilterBar>
          </div>

          <ResponsiveDataView
            items={filteredCatalog}
            keyExtractor={(item) => item.id}
            mobileListClassName="p-3 space-y-2.5 bg-[#fbfbfd]/50 dark:bg-[#161618]"
            renderDesktopTable={() => (
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="border-b border-[#f0f0f3] text-[#6e6e73] text-[12px] dark:border-[#2c2c2e] dark:text-[#a1a1a6]">
                      <th className="py-3 px-4 text-start font-medium">
                        {t(locale, 'webColProduct')}
                      </th>
                      <th className="py-3 px-4 text-start font-medium">
                        {t(locale, 'invCategoryCol')}
                      </th>
                      <th className="py-3 px-4 text-start font-medium">
                        {t(locale, 'unitPrice')}
                      </th>
                      <th className="py-3 px-4 text-center font-medium">
                        {t(locale, 'webColStock')}
                      </th>
                      <th className="py-3 px-4 text-center font-medium">
                        {t(locale, 'webColPublished')}
                      </th>
                      <th className="py-3 px-4 text-center font-medium">
                        {t(locale, 'webColFeatured')}
                      </th>
                      <th className="py-3 px-4 text-end font-medium">
                        {t(locale, 'actions')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f0f0f3] dark:divide-[#2c2c2e]">
                    {filteredCatalog.map((item) => {
                      const isPub = item.isPublished !== false;
                      const cat = item.categoryId
                        ? websiteCategoryMap.get(item.categoryId)
                        : undefined;
                      const avail = Math.max(
                        0,
                        (item.stockOnHand ?? 0) - (item.stockReserved ?? 0),
                      );
                      return (
                        <tr key={item.id} className="hover:bg-[#fafafa] dark:hover:bg-[#242426]">
                          <td className="py-3.5 px-4">
                            <div className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                              {pickText(item.name, locale)}
                            </div>
                            <div className="text-[11px] font-mono text-[#6e6e73] dark:text-[#a1a1a6]">
                              {item.sku}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {cat ? (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-medium bg-[#f5f5f7] text-[#1d1d1f] border border-[#e5e5ea] dark:bg-[#2c2c2e] dark:text-[#f5f5f7] dark:border-[#2c2c2e]">
                                {pickText(cat.name, locale)}
                              </span>
                            ) : (
                              <span className="text-[12px] text-[#86868b] dark:text-[#8e8e93]">—</span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 tabular-nums">
                            <div className="font-medium">
                              {formatMoney(item.unitPriceUsd, currency, locale)}
                            </div>
                            {item.compareAtPriceUsd &&
                              item.compareAtPriceUsd > item.unitPriceUsd && (
                                <div className="text-[11px] line-through text-[#86868b] dark:text-[#8e8e93]">
                                  {formatMoney(item.compareAtPriceUsd, currency, locale)}
                                </div>
                              )}
                          </td>
                          <td className="py-3.5 px-4 text-center tabular-nums">
                            {item.trackInventory && item.itemType !== 'SERVICE'
                              ? avail
                              : '—'}
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <button
                              type="button"
                              disabled={!canEdit}
                              onClick={() => handleToggleItemPublished(item)}
                              className={`h-7 px-3 rounded-full text-[11px] font-medium transition-colors ${
                                isPub
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30'
                                  : 'bg-[#f5f5f7] text-[#6e6e73] border border-[#e5e5ea] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:border-[#2c2c2e]'
                              }`}
                            >
                              {isPub
                                ? t(locale, 'webPublishedYes')
                                : t(locale, 'webPublishedNo')}
                            </button>
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <button
                              type="button"
                              disabled={!canEdit}
                              onClick={() => handleToggleItemFeatured(item)}
                              className="p-1.5 rounded-full hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e]"
                              title={t(locale, 'webColFeatured')}
                            >
                              <Star
                                className={`w-4 h-4 ${
                                  item.isFeatured
                                    ? 'fill-amber-400 text-amber-500'
                                    : 'text-[#c7c7cc]'
                                }`}
                              />
                            </button>
                          </td>
                          <td className="py-3.5 px-4 text-end">
                            <div className="inline-flex items-center gap-1.5">
                              {isPub && (
                                <a
                                  href={`/?store=${encodeURIComponent(overview.storeConfig.slug)}&product=${encodeURIComponent(getProductRouteKey(item))}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  title={t(locale, 'storeViewProductPage')}
                                  className="h-8 w-8 rounded-full border border-[#d2d2d7] flex items-center justify-center text-[#1d1d1f] hover:bg-[#f5f5f7] dark:border-[#38383a] dark:text-[#f5f5f7] dark:hover:bg-[#2c2c2e]"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              )}
                              <button
                                type="button"
                                disabled={!canEdit}
                                onClick={() => openEditItemModal(item)}
                                title={t(locale, 'edit')}
                                aria-label={t(locale, 'edit')}
                                className="h-8 w-8 rounded-full border border-[#d2d2d7] flex items-center justify-center text-[#1d1d1f] hover:bg-[#f5f5f7] dark:border-[#38383a] dark:text-[#f5f5f7] dark:hover:bg-[#2c2c2e]"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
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
            renderMobileCard={(item) => {
              const isPub = item.isPublished !== false;
              const cat = item.categoryId
                ? websiteCategoryMap.get(item.categoryId)
                : undefined;
              const avail = Math.max(
                0,
                (item.stockOnHand ?? 0) - (item.stockReserved ?? 0),
              );
              return (
                <div className="bg-white border border-[#d2d2d7]/70 rounded-[16px] p-4 space-y-3 dark:bg-[#1c1c1e] dark:border-[#38383a]/70">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="font-semibold text-[14.5px] text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                        {pickText(item.name, locale)}
                      </div>
                      <div className="text-[11.5px] font-mono text-[#6e6e73] mt-0.5 flex flex-wrap items-center gap-1.5 dark:text-[#a1a1a6]">
                        <span>{item.sku}</span>
                        {cat && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-sans">
                              {pickText(cat.name, locale)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="text-end shrink-0 tabular-nums">
                      <div className="font-semibold text-[14px] text-[#1d1d1f] dark:text-[#f5f5f7]">
                        {formatMoney(item.unitPriceUsd, currency, locale)}
                      </div>
                      {item.compareAtPriceUsd &&
                        item.compareAtPriceUsd > item.unitPriceUsd && (
                          <div className="text-[11px] line-through text-[#86868b] dark:text-[#8e8e93]">
                            {formatMoney(item.compareAtPriceUsd, currency, locale)}
                          </div>
                        )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => handleToggleItemPublished(item)}
                        className={`h-7 px-3 rounded-full text-[11px] font-medium transition-colors ${
                          isPub
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30'
                            : 'bg-[#f5f5f7] text-[#6e6e73] border border-[#e5e5ea] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:border-[#2c2c2e]'
                        }`}
                      >
                        {isPub
                          ? t(locale, 'webPublishedYes')
                          : t(locale, 'webPublishedNo')}
                      </button>
                      {item.trackInventory && item.itemType !== 'SERVICE' && (
                        <span className="text-[11.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                          {t(locale, 'webColStock')}: {avail}
                        </span>
                      )}
                    </div>
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => handleToggleItemFeatured(item)}
                        className="h-8 w-8 rounded-full border border-[#d2d2d7] flex items-center justify-center hover:bg-[#f5f5f7] dark:border-[#38383a] dark:hover:bg-[#2c2c2e]"
                        title={t(locale, 'webColFeatured')}
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${
                            item.isFeatured
                              ? 'fill-amber-400 text-amber-500'
                              : 'text-[#c7c7cc]'
                          }`}
                        />
                      </button>
                      {isPub && (
                        <a
                          href={`/?store=${encodeURIComponent(overview.storeConfig.slug)}&product=${encodeURIComponent(getProductRouteKey(item))}`}
                          target="_blank"
                          rel="noreferrer"
                          title={t(locale, 'storeViewProductPage')}
                          className="h-8 w-8 rounded-full border border-[#d2d2d7] flex items-center justify-center text-[#1d1d1f] hover:bg-[#f5f5f7] dark:border-[#38383a] dark:text-[#f5f5f7] dark:hover:bg-[#2c2c2e]"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => openEditItemModal(item)}
                        title={t(locale, 'edit')}
                        aria-label={t(locale, 'edit')}
                        className="h-8 w-8 rounded-full border border-[#d2d2d7] flex items-center justify-center text-[#1d1d1f] hover:bg-[#f5f5f7] dark:border-[#38383a] dark:text-[#f5f5f7] dark:hover:bg-[#2c2c2e]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            }}
          />
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 6: TECHNICAL SEO, PAGE-BY-PAGE SEO & PRODUCT-BY-PRODUCT SEO       */}
      {/* ===================================================================== */}
      {activeTab === 'seo' && (
        <div className="space-y-6">
          {/* Card 1: Technical SEO & Search Indexing */}
          <form
            onSubmit={handleSaveSeoSettings}
            className="bg-white rounded-[20px] border border-[#e5e5ea] p-6 space-y-5 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]"
          >
            <div>
              <h2 className="text-[16px] font-semibold flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#0071e3] dark:text-[#2997ff]" />
                <span>{t(locale, 'webSeoSectionTitle')}</span>
              </h2>
              <p className="text-[12px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                {t(locale, 'webSeoSectionDesc')}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {isIranPack ? (
                <>
                  <div>
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                      {t(locale, 'webSeoTitleFa')}
                    </label>
                    <input
                      type="text"
                      value={seoTitleFa}
                      onChange={(e) => setSeoTitleFa(e.target.value)}
                      disabled={!canEdit}
                      placeholder={brandNameFa}
                      className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] outline-none focus:border-[#0071e3] dark:border-[#38383a]"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                      {t(locale, 'webSeoTitleEn')}
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={seoTitleEn}
                      onChange={(e) => setSeoTitleEn(e.target.value)}
                      disabled={!canEdit}
                      placeholder={brandNameEn}
                      className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] outline-none focus:border-[#0071e3] dark:border-[#38383a]"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                      <span>{t(locale, 'webSeoDescFa')}</span>
                      <span className="text-[11px] tabular-nums">{seoDescriptionFa.length}</span>
                    </div>
                    <textarea
                      rows={2}
                      value={seoDescriptionFa}
                      onChange={(e) => setSeoDescriptionFa(e.target.value)}
                      disabled={!canEdit}
                      placeholder={taglineFa}
                      className="w-full p-3.5 rounded-[16px] border border-[#d2d2d7] text-[13px] outline-none focus:border-[#0071e3] resize-none dark:border-[#38383a]"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                      <span>{t(locale, 'webSeoDescEn')}</span>
                      <span className="text-[11px] tabular-nums">{seoDescriptionEn.length}</span>
                    </div>
                    <textarea
                      rows={2}
                      dir="ltr"
                      value={seoDescriptionEn}
                      onChange={(e) => setSeoDescriptionEn(e.target.value)}
                      disabled={!canEdit}
                      placeholder={taglineEn}
                      className="w-full p-3.5 rounded-[16px] border border-[#d2d2d7] text-[13px] outline-none focus:border-[#0071e3] resize-none dark:border-[#38383a]"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="md:col-span-2">
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                      {t(locale, 'webSeoTitle')}
                    </label>
                    <input
                      type="text"
                      value={seoTitleEn}
                      onChange={(e) => {
                        setSeoTitleEn(e.target.value);
                        setSeoTitleFa(e.target.value);
                      }}
                      disabled={!canEdit}
                      placeholder={brandNameEn || brandNameFa}
                      className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] outline-none focus:border-[#0071e3] dark:border-[#38383a]"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <div className="flex items-center justify-between text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                      <span>{t(locale, 'webSeoDesc')}</span>
                      <span className="text-[11px] tabular-nums">{seoDescriptionEn.length}</span>
                    </div>
                    <textarea
                      rows={2}
                      value={seoDescriptionEn}
                      onChange={(e) => {
                        setSeoDescriptionEn(e.target.value);
                        setSeoDescriptionFa(e.target.value);
                      }}
                      disabled={!canEdit}
                      placeholder={taglineEn || taglineFa}
                      className="w-full p-3.5 rounded-[16px] border border-[#d2d2d7] text-[13px] outline-none focus:border-[#0071e3] resize-none dark:border-[#38383a]"
                    />
                  </div>
                </>
              )}
              <div className="md:col-span-2">
                <ImageUploadField
                  category="seo"
                  label={t(locale, 'webSeoOgImageLabel')}
                  value={seoOgImageUrl}
                  onChange={setSeoOgImageUrl}
                  disabled={!canEdit}
                />
              </div>
              <div className="flex items-center pt-5">
                <label className="inline-flex items-center gap-2.5 text-[13px] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={robotsDisallow}
                    onChange={(e) => setRobotsDisallow(e.target.checked)}
                    disabled={!canEdit}
                    className="w-4 h-4 accent-[#0071e3]"
                  />
                  <span>{t(locale, 'webSeoRobotsDisallowLabel')}</span>
                </label>
              </div>
            </div>

            {/* Live Google SERP Preview */}
            <div className="p-4 rounded-[16px] bg-[#fbfbfd] border border-[#e5e5ea] space-y-1.5 dark:bg-[#161618] dark:border-[#2c2c2e]">
              <div className="text-[11px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                {t(locale, 'webSeoSerpPreview')}
              </div>
              <div className="text-[12px] text-[#202124] font-mono truncate" dir="ltr">
                {overview.storeConfig.customDomainVerified && overview.storeConfig.customDomain
                  ? `https://${overview.storeConfig.customDomain}`
                  : overview.domainInfo.subdomainUrl || storePublicUrl}
              </div>
              <div className="text-[17px] font-medium text-[#1a0dab] truncate">
                {isIranPack
                  ? (locale === 'fa' ? seoTitleFa || brandNameFa : seoTitleEn || brandNameEn) ||
                    brandNameFa
                  : seoTitleEn || brandNameEn || brandNameFa}
              </div>
              <p className="text-[13px] text-[#4d5156] line-clamp-2 leading-relaxed">
                {isIranPack
                  ? (locale === 'fa'
                      ? seoDescriptionFa || taglineFa
                      : seoDescriptionEn || taglineEn) || taglineFa
                  : seoDescriptionEn || taglineEn || taglineFa}
              </p>
            </div>

            {/* Sitemap & Robots Endpoints */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-[14px] bg-[#f5f5f7] border border-[#e5e5ea] flex items-center justify-between gap-2 dark:bg-[#2c2c2e] dark:border-[#2c2c2e]">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                    {t(locale, 'webSeoSitemapLabel')}
                  </div>
                  <div className="text-[12px] font-mono truncate text-[#1d1d1f] dark:text-[#f5f5f7]" dir="ltr">
                    {overview.seoEndpoints.sitemapPath}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard(
                        `${window.location.origin}${overview.seoEndpoints.sitemapPath}`,
                        'seo-sitemap',
                      )
                    }
                    className="h-8 px-3 rounded-full bg-white border border-[#d2d2d7] text-[11px] font-medium inline-flex items-center gap-1 dark:bg-[#1c1c1e] dark:border-[#38383a]"
                  >
                    {copiedKey === 'seo-sitemap' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-[#6e6e73] dark:text-[#a1a1a6]" />
                    )}
                    <span>{copiedKey === 'seo-sitemap' ? t(locale, 'copied') : t(locale, 'copyLink')}</span>
                  </button>
                  <a
                    href={overview.seoEndpoints.sitemapPath}
                    target="_blank"
                    rel="noreferrer"
                    className="h-8 w-8 rounded-full bg-white border border-[#d2d2d7] flex items-center justify-center text-[#1d1d1f] hover:bg-[#fafafa] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7] dark:hover:bg-[#242426]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>

              <div className="p-3.5 rounded-[14px] bg-[#f5f5f7] border border-[#e5e5ea] flex items-center justify-between gap-2 dark:bg-[#2c2c2e] dark:border-[#2c2c2e]">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                    {t(locale, 'webSeoRobotsLabel')}
                  </div>
                  <div className="text-[12px] font-mono truncate text-[#1d1d1f] dark:text-[#f5f5f7]" dir="ltr">
                    {overview.seoEndpoints.robotsPath}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard(
                        `${window.location.origin}${overview.seoEndpoints.robotsPath}`,
                        'seo-robots',
                      )
                    }
                    className="h-8 px-3 rounded-full bg-white border border-[#d2d2d7] text-[11px] font-medium inline-flex items-center gap-1 dark:bg-[#1c1c1e] dark:border-[#38383a]"
                  >
                    {copiedKey === 'seo-robots' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-[#6e6e73] dark:text-[#a1a1a6]" />
                    )}
                    <span>{copiedKey === 'seo-robots' ? t(locale, 'copied') : t(locale, 'copyLink')}</span>
                  </button>
                  <a
                    href={overview.seoEndpoints.robotsPath}
                    target="_blank"
                    rel="noreferrer"
                    className="h-8 w-8 rounded-full bg-white border border-[#d2d2d7] flex items-center justify-center text-[#1d1d1f] hover:bg-[#fafafa] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7] dark:hover:bg-[#242426]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </div>

            {canEdit && (
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="h-10 px-6 rounded-full bg-[#0071e3] text-white text-[13px] font-medium inline-flex items-center gap-2 hover:bg-[#0077ed] disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? t(locale, 'saving') : t(locale, 'saveChanges')}</span>
                </button>
              </div>
            )}
          </form>

          {/* Card 2: Page-by-Page SEO */}
          <div className="bg-white rounded-[20px] border border-[#e5e5ea] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
            <div className="p-5 border-b border-[#f0f0f3] dark:border-[#2c2c2e]">
              <h2 className="text-[16px] font-semibold flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#0071e3] dark:text-[#2997ff]" />
                <span>{t(locale, 'webSeoPagesListTitle')}</span>
              </h2>
              <p className="text-[12px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                {t(locale, 'webSeoPagesListDesc')}
              </p>
            </div>
            <div className="divide-y divide-[#f0f0f3] dark:divide-[#2c2c2e]">
              {overview.pages.map((pg) => {
                const hasCustomSeo = Boolean(
                  pg.seoTitle?.fa?.trim() ||
                    pg.seoTitle?.en?.trim() ||
                    pg.seoDescription?.fa?.trim() ||
                    pg.seoDescription?.en?.trim(),
                );
                return (
                  <div
                    key={pg.id}
                    className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#fafafa] dark:hover:bg-[#242426]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {pickText(pg.title, locale)}
                        </span>
                        <span
                          className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${
                            hasCustomSeo
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30'
                              : 'bg-[#f5f5f7] text-[#6e6e73] border-[#e5e5ea] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:border-[#2c2c2e]'
                          }`}
                        >
                          {hasCustomSeo
                            ? t(locale, 'webSeoConfigured')
                            : t(locale, 'webSeoAutoFallback')}
                        </span>
                      </div>
                      <div className="text-[12px] text-[#6e6e73] mt-1 flex flex-wrap items-center gap-2 dark:text-[#a1a1a6]">
                        <span className="font-mono" dir="ltr">
                          {pg.isHome ? '/' : `?page=${pg.slug}`}
                        </span>
                        {pg.seoTitle && pickText(pg.seoTitle, locale) && (
                          <>
                            <span>·</span>
                            <span className="truncate max-w-md">
                              {pickText(pg.seoTitle, locale)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openEditPageSeoModal(pg)}
                        className="h-8 px-3.5 rounded-full border border-[#d2d2d7] text-[12px] font-medium inline-flex items-center gap-1.5 hover:bg-[#f5f5f7] shrink-0 self-start sm:self-center dark:border-[#38383a] dark:hover:bg-[#2c2c2e]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>{t(locale, 'edit')}</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Card 3: Product-by-Product SEO */}
          <div className="bg-white rounded-[20px] border border-[#e5e5ea] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
            <div className="p-5 border-b border-[#f0f0f3] dark:border-[#2c2c2e]">
              <h2 className="text-[16px] font-semibold flex items-center gap-2">
                <Package className="w-4 h-4 text-[#0071e3] dark:text-[#2997ff]" />
                <span>{t(locale, 'webSeoProductsListTitle')}</span>
              </h2>
              <p className="text-[12px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                {t(locale, 'webSeoProductsListDesc')}
              </p>
            </div>
            <div className="divide-y divide-[#f0f0f3] dark:divide-[#2c2c2e]">
              {state.catalog
                .filter((c) => c.isPublished !== false)
                .map((item) => {
                  const hasCustomSeo = Boolean(
                    item.storeSlug?.trim() ||
                      item.seoTitle?.fa?.trim() ||
                      item.seoTitle?.en?.trim() ||
                      item.seoDescription?.fa?.trim() ||
                      item.seoDescription?.en?.trim(),
                  );
                  const routeKey = getProductRouteKey(item);
                  return (
                    <div
                      key={item.id}
                      className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#fafafa] dark:hover:bg-[#242426]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                            {pickText(item.name, locale)}
                          </span>
                          <span
                            className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${
                              hasCustomSeo
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30'
                                : 'bg-[#f5f5f7] text-[#6e6e73] border-[#e5e5ea] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:border-[#2c2c2e]'
                            }`}
                          >
                            {hasCustomSeo
                              ? t(locale, 'webSeoConfigured')
                              : t(locale, 'webSeoAutoFallback')}
                          </span>
                        </div>
                        <div className="text-[12px] text-[#6e6e73] mt-1 flex flex-wrap items-center gap-2 dark:text-[#a1a1a6]">
                          <span className="font-mono" dir="ltr">
                            ?product={routeKey}
                          </span>
                          {item.seoTitle && pickText(item.seoTitle, locale) && (
                            <>
                              <span>·</span>
                              <span className="truncate max-w-md">
                                {pickText(item.seoTitle, locale)}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <a
                          href={`/?store=${encodeURIComponent(overview.storeConfig.slug)}&product=${encodeURIComponent(routeKey)}`}
                          target="_blank"
                          rel="noreferrer"
                          title={t(locale, 'storeViewProductPage')}
                          className="h-8 w-8 rounded-full border border-[#d2d2d7] flex items-center justify-center text-[#1d1d1f] hover:bg-[#f5f5f7] dark:border-[#38383a] dark:text-[#f5f5f7] dark:hover:bg-[#2c2c2e]"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEditItemModal(item)}
                            className="h-8 px-3.5 rounded-full border border-[#d2d2d7] text-[12px] font-medium inline-flex items-center gap-1.5 hover:bg-[#f5f5f7] dark:border-[#38383a] dark:hover:bg-[#2c2c2e]"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>{t(locale, 'edit')}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: STORE JOURNAL & BLOG ARTICLES                                  */}
      {/* ===================================================================== */}
      {activeTab === 'blog' && (
        <div className="space-y-6">
          <div className="bg-white rounded-[20px] border border-[#e5e5ea] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
            <div className="p-5 border-b border-[#f0f0f3] flex flex-wrap items-center justify-between gap-3 dark:border-[#2c2c2e]">
              <div>
                <h2 className="text-[16px] font-semibold flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-[#0071e3] dark:text-[#2997ff]" />
                  <span>{t(locale, 'webBlogSectionTitle')}</span>
                </h2>
                <p className="text-[12px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                  {t(locale, 'webBlogSectionDesc')}
                </p>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={openCreateBlogModal}
                  className="h-9 px-4 rounded-full bg-[#1d1d1f] text-white text-[12px] font-medium inline-flex items-center gap-1.5 hover:bg-black dark:bg-[#f5f5f7] dark:text-[#1d1d1f] dark:hover:bg-white"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t(locale, 'webNewPostBtn')}</span>
                </button>
              )}
            </div>

            {(overview.blogPosts ?? []).length === 0 ? (
              <div className="py-12 text-center text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                {t(locale, 'webNoPostsYet')}
              </div>
            ) : (
              <div className="divide-y divide-[#f0f0f3] dark:divide-[#2c2c2e]">
                {overview.blogPosts.map((post) => (
                  <div
                    key={post.id}
                    className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#fafafa] dark:hover:bg-[#242426]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {pickText(post.title, locale)}
                        </span>
                        <span
                          className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${
                            post.published
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30'
                              : 'bg-[#f5f5f7] text-[#6e6e73] border-[#e5e5ea] dark:bg-[#2c2c2e] dark:text-[#a1a1a6] dark:border-[#2c2c2e]'
                          }`}
                        >
                          {post.published
                            ? t(locale, 'webPublishedYes')
                            : t(locale, 'webPublishedNo')}
                        </span>
                      </div>
                      <div className="text-[12px] text-[#6e6e73] mt-1 flex flex-wrap items-center gap-2 dark:text-[#a1a1a6]">
                        <span>{pickText(post.category, locale)}</span>
                        <span>·</span>
                        <span className="font-mono" dir="ltr">
                          ?post={post.slug}
                        </span>
                        {post.publishedAt && (
                          <>
                            <span>·</span>
                            <span>{formatDate(post.publishedAt, calendar, locale)}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={`/?store=${encodeURIComponent(overview.storeConfig.slug)}&post=${encodeURIComponent(post.slug)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="h-8 px-3 rounded-full border border-[#d2d2d7] text-[12px] font-medium inline-flex items-center gap-1 hover:bg-[#f5f5f7] dark:border-[#38383a] dark:hover:bg-[#2c2c2e]"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditBlogModal(post)}
                            className="h-8 px-3 rounded-full border border-[#d2d2d7] text-[12px] font-medium inline-flex items-center gap-1 hover:bg-[#f5f5f7] dark:border-[#38383a] dark:hover:bg-[#2c2c2e]"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>{t(locale, 'edit')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteBlogPost(post.id)}
                            className="h-8 w-8 rounded-full border border-rose-200 text-rose-600 flex items-center justify-center hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-400 dark:hover:bg-rose-500/15"
                            title={t(locale, 'delete')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 5: CUSTOMER PRODUCT REVIEWS MODERATION                            */}
      {/* ===================================================================== */}
      {activeTab === 'reviews' && (
        <div className="space-y-6">
          <div className="bg-white rounded-[20px] border border-[#e5e5ea] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
            <div className="p-5 border-b border-[#f0f0f3] flex flex-col sm:flex-row sm:items-center justify-between gap-3 dark:border-[#2c2c2e]">
              <div>
                <h2 className="text-[16px] font-semibold flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-[#0071e3] dark:text-[#2997ff]" />
                  <span>{t(locale, 'webReviewsSectionTitle')}</span>
                </h2>
                <p className="text-[12px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                  {t(locale, 'webReviewsSectionDesc')}
                </p>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {(['all', 'pending', 'approved', 'rejected'] as const).map((statusKey) => (
                  <button
                    key={statusKey}
                    type="button"
                    onClick={() => setReviewFilter(statusKey)}
                    className={`h-8 px-3 rounded-full text-[12px] font-medium transition-colors ${
                      reviewFilter === statusKey
                        ? 'bg-[#1d1d1f] text-white dark:bg-[#f5f5f7] dark:text-[#1d1d1f]'
                        : 'bg-[#f5f5f7] text-[#1d1d1f] hover:bg-[#e8e8ed] dark:bg-[#2c2c2e] dark:text-[#f5f5f7] dark:hover:bg-[#3a3a3c]'
                    }`}
                  >
                    {statusKey === 'all'
                      ? t(locale, 'all')
                      : statusKey === 'pending'
                        ? t(locale, 'webReviewStatusPending')
                        : statusKey === 'approved'
                          ? t(locale, 'webReviewStatusApproved')
                          : t(locale, 'webReviewStatusRejected')}
                  </button>
                ))}
              </div>
            </div>

            {(() => {
              const filteredReviews = (overview.reviews ?? []).filter(
                (r) => reviewFilter === 'all' || r.status === reviewFilter,
              );
              if (filteredReviews.length === 0) {
                return (
                  <div className="py-12 text-center text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                    {t(locale, 'webNoReviewsYet')}
                  </div>
                );
              }
              return (
                <div className="divide-y divide-[#f0f0f3] dark:divide-[#2c2c2e]">
                  {filteredReviews.map((rev) => (
                    <div key={rev.id} className="p-5 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[14px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                              {rev.authorName}
                            </span>
                            {rev.verifiedPurchase && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>{t(locale, 'webReviewVerifiedBadge')}</span>
                              </span>
                            )}
                            <span
                              className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${
                                rev.status === 'approved'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30'
                                  : rev.status === 'rejected'
                                    ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-400 dark:border-rose-500/30'
                                    : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
                              }`}
                            >
                              {rev.status === 'approved'
                                ? t(locale, 'webReviewStatusApproved')
                                : rev.status === 'rejected'
                                  ? t(locale, 'webReviewStatusRejected')
                                  : t(locale, 'webReviewStatusPending')}
                            </span>
                          </div>
                          <div className="text-[12px] text-[#6e6e73] flex flex-wrap items-center gap-2 dark:text-[#a1a1a6]">
                            {rev.productName && (
                              <span className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                                {pickText(rev.productName, locale)}
                              </span>
                            )}
                            {rev.productSku && (
                              <span className="font-mono">{rev.productSku}</span>
                            )}
                            <span>·</span>
                            <span>{formatDate(rev.createdAt, calendar, locale)}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-0.5 text-amber-500">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <Star
                              key={star}
                              className={`w-4 h-4 ${
                                star <= rev.rating ? 'fill-current' : 'text-[#d2d2d7]'
                              }`}
                            />
                          ))}
                        </div>
                      </div>

                      {rev.title && (
                        <div className="text-[13px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                          {rev.title}
                        </div>
                      )}
                      <p className="text-[13px] text-[#424245] leading-relaxed whitespace-pre-line dark:text-[#d1d1d6]">
                        {rev.comment}
                      </p>

                      {canEdit && (
                        <div className="pt-2 flex flex-col lg:flex-row lg:items-center gap-2.5">
                          <div className="flex-1 flex items-center gap-2">
                            <input
                              type="text"
                              value={reviewReplyDrafts[rev.id] ?? rev.replyText ?? ''}
                              onChange={(e) =>
                                setReviewReplyDrafts((prev) => ({
                                  ...prev,
                                  [rev.id]: e.target.value,
                                }))
                              }
                              placeholder={t(locale, 'webReviewReplyPlaceholder')}
                              className="flex-1 h-9 px-3.5 rounded-full border border-[#d2d2d7] text-[12px] outline-none focus:border-[#0071e3] dark:border-[#38383a]"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                handleModerateReview(rev.id, {
                                  replyText:
                                    (reviewReplyDrafts[rev.id] ?? '').trim() || null,
                                })
                              }
                              className="h-9 px-3.5 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[12px] font-medium shrink-0 dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                            >
                              {t(locale, 'webReviewSaveReplyBtn')}
                            </button>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {rev.status !== 'approved' && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleModerateReview(rev.id, { status: 'approved' })
                                }
                                className="h-9 px-3.5 rounded-full bg-emerald-600 text-white text-[12px] font-medium inline-flex items-center gap-1 hover:bg-emerald-700"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>{t(locale, 'webReviewApproveBtn')}</span>
                              </button>
                            )}
                            {rev.status !== 'rejected' && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleModerateReview(rev.id, { status: 'rejected' })
                                }
                                className="h-9 px-3.5 rounded-full border border-[#d2d2d7] text-[12px] font-medium inline-flex items-center gap-1 hover:bg-[#f5f5f7] dark:border-[#38383a] dark:hover:bg-[#2c2c2e]"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>{t(locale, 'webReviewRejectBtn')}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteReview(rev.id)}
                              className="h-9 w-9 rounded-full border border-rose-200 text-rose-600 flex items-center justify-center hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-400 dark:hover:bg-rose-500/15"
                              title={t(locale, 'delete')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 7: STORE ADDRESS, SUBDOMAIN & WHITE-LABEL CUSTOM DOMAIN           */}
      {/* ===================================================================== */}
      {activeTab === 'domains' && (
        <div className="space-y-6">
          {/* Card 1: Store Status & Public URL Slug */}
          <form
            onSubmit={handleSaveStoreAddress}
            className="bg-white rounded-[20px] border border-[#e5e5ea] p-6 space-y-4 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[16px] font-semibold">
                  {t(locale, 'webStoreSlugLabel')}
                </h2>
                <p className="text-[12px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                  {t(locale, 'webDomainSectionDesc')}
                </p>
              </div>
              <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  disabled={!canEdit}
                  className="w-4 h-4 accent-[#0071e3]"
                />
                <span className="text-[13px] font-medium">
                  {t(locale, 'webStorePublishedToggle')}
                </span>
              </label>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="flex items-center gap-2 flex-1">
                <span className="text-[12px] font-mono text-[#6e6e73] dark:text-[#a1a1a6]" dir="ltr">
                  /?store=
                </span>
                <input
                  type="text"
                  dir="ltr"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  disabled={!canEdit}
                  className="flex-1 h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] font-mono outline-none focus:border-[#0071e3] dark:border-[#38383a]"
                />
              </div>
              {canEdit && (
                <button
                  type="submit"
                  disabled={saving}
                  className="h-10 px-5 rounded-full bg-[#0071e3] text-white text-[13px] font-medium inline-flex items-center justify-center gap-2 hover:bg-[#0077ed] disabled:opacity-50 shrink-0"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? t(locale, 'saving') : t(locale, 'saveChanges')}</span>
                </button>
              )}
            </div>
          </form>

          {/* Card 2: Subdomains & White-Label Custom Domain */}
          <div className="bg-white rounded-[20px] border border-[#e5e5ea] p-6 space-y-5 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[16px] font-semibold flex items-center gap-2">
                  <Globe className="w-4 h-4 text-[#0071e3] dark:text-[#2997ff]" />
                  <span>{t(locale, 'webDomainSectionTitle')}</span>
                </h2>
                <p className="text-[12px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                  {t(locale, 'webDomainSectionDesc')}
                </p>
              </div>
              {overview.storeConfig.customDomain && (
                <span
                  className={`text-[12px] font-medium inline-flex items-center gap-1.5 px-3 py-1 rounded-full border ${
                    overview.storeConfig.customDomainVerified
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30'
                      : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30'
                  }`}
                >
                  {overview.storeConfig.customDomainVerified && (
                    <ShieldCheck className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {overview.storeConfig.customDomainVerified
                      ? t(locale, 'webDomainVerified')
                      : t(locale, 'webDomainPending')}
                  </span>
                </span>
              )}
            </div>

            {/* Automatic Subdomain Block */}
            <div className="p-4 rounded-[16px] bg-[#f5f5f7] border border-[#e5e5ea] space-y-2 dark:bg-[#2c2c2e] dark:border-[#2c2c2e]">
              <div className="text-[12px] font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                {t(locale, 'webSubdomainAddressLabel')}
              </div>
              {overview.domainInfo.subdomainUrl ? (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    dir="ltr"
                    value={overview.domainInfo.subdomainUrl}
                    className="flex-1 h-9 px-3.5 rounded-full bg-white border border-[#d2d2d7] text-[12px] font-mono text-[#1d1d1f] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:text-[#f5f5f7]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard(overview.domainInfo.subdomainUrl!, 'subdomain-url')
                    }
                    className="h-9 px-4 rounded-full bg-white border border-[#d2d2d7] text-[12px] font-medium inline-flex items-center justify-center gap-1.5 hover:bg-[#fafafa] dark:bg-[#1c1c1e] dark:border-[#38383a] dark:hover:bg-[#242426]"
                  >
                    {copiedKey === 'subdomain-url' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-[#6e6e73] dark:text-[#a1a1a6]" />
                    )}
                    <span>
                      {copiedKey === 'subdomain-url'
                        ? t(locale, 'copied')
                        : t(locale, 'copyLink')}
                    </span>
                  </button>
                </div>
              ) : (
                <p className="text-[12px] text-[#6e6e73] leading-relaxed dark:text-[#a1a1a6]">
                  {t(locale, 'webSubdomainNotConfiguredHint')}
                </p>
              )}
            </div>

            {/* White-Label Custom Domain Form */}
            <form
              onSubmit={handleSaveCustomDomain}
              className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
            >
              <div className="md:col-span-7">
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                  {t(locale, 'webCustomDomainLabel')}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={customDomain}
                  onChange={(e) => setCustomDomain(e.target.value)}
                  disabled={!canEdit}
                  placeholder={t(locale, 'webCustomDomainPlaceholder')}
                  className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] font-mono outline-none focus:border-[#0071e3] dark:border-[#38383a]"
                />
              </div>
              <div className="md:col-span-5 flex flex-wrap items-center gap-2">
                {canEdit && (
                  <button
                    type="submit"
                    disabled={saving}
                    className="h-10 px-5 rounded-full bg-[#1d1d1f] text-white text-[13px] font-medium inline-flex items-center gap-2 hover:bg-black disabled:opacity-50 dark:bg-[#f5f5f7] dark:text-[#1d1d1f] dark:hover:bg-white"
                  >
                    <Save className="w-4 h-4" />
                    <span>{saving ? t(locale, 'saving') : t(locale, 'saveChanges')}</span>
                  </button>
                )}
                {overview.storeConfig.customDomain && canEdit && (
                  <button
                    type="button"
                    disabled={verifyingDomain}
                    onClick={handleVerifyCustomDomain}
                    className="h-10 px-4 rounded-full border border-[#d2d2d7] bg-white text-[13px] font-medium inline-flex items-center gap-1.5 hover:bg-[#f5f5f7] disabled:opacity-50 dark:border-[#38383a] dark:bg-[#1c1c1e] dark:hover:bg-[#2c2c2e]"
                  >
                    <RefreshCw
                      className={`w-4 h-4 ${verifyingDomain ? 'animate-spin' : ''}`}
                    />
                    <span>{t(locale, 'webVerifyDomainBtn')}</span>
                  </button>
                )}
              </div>
            </form>

            {/* DNS Verification Instructions */}
            {overview.storeConfig.customDomain && (
              <div className="p-4 rounded-[16px] bg-[#fbfbfd] border border-[#e5e5ea] space-y-3 dark:bg-[#161618] dark:border-[#2c2c2e]">
                <div className="text-[13px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'webDnsInstructionsTitle')}
                </div>
                <div className="space-y-2 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  <p>{t(locale, 'webDnsCnameInstruction')}</p>
                  <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-[12px] bg-white border border-[#e5e5ea] font-mono text-[12px] text-[#1d1d1f] dark:bg-[#1c1c1e] dark:border-[#2c2c2e] dark:text-[#f5f5f7]" dir="ltr">
                    <span className="truncate">
                      CNAME {overview.storeConfig.customDomain} →{' '}
                      {overview.domainInfo.customDomainTargetHost || window.location.hostname}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        copyToClipboard(
                          overview.domainInfo.customDomainTargetHost ||
                            window.location.hostname,
                          'dns-cname',
                        )
                      }
                      className="text-[#0071e3] shrink-0 dark:text-[#2997ff]"
                    >
                      {copiedKey === 'dns-cname' ? (
                        <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  {overview.storeConfig.domainVerificationToken && (
                    <>
                      <p className="pt-1">{t(locale, 'webDnsTxtInstruction')}</p>
                      <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-[12px] bg-white border border-[#e5e5ea] font-mono text-[12px] text-[#1d1d1f] dark:bg-[#1c1c1e] dark:border-[#2c2c2e] dark:text-[#f5f5f7]" dir="ltr">
                        <span className="truncate">
                          TXT _brandyar-verify.{overview.storeConfig.customDomain} ={' '}
                          {overview.storeConfig.domainVerificationToken}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            copyToClipboard(
                              overview.storeConfig.domainVerificationToken!,
                              'dns-txt',
                            )
                          }
                          className="text-[#0071e3] shrink-0 dark:text-[#2997ff]"
                        >
                          {copiedKey === 'dns-txt' ? (
                            <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 8: CHECKOUT PREFERENCES, SHIPPING RULES & PAYMENT GATEWAYS        */}
      {/* ===================================================================== */}
      {activeTab === 'commerce' && (
        <div className="space-y-6">
          {/* Card 1: Checkout & Online Quote Rules */}
          <form
            onSubmit={handleSaveCheckoutPrefs}
            className="bg-white rounded-[20px] border border-[#e5e5ea] p-6 space-y-4 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]"
          >
            <h2 className="text-[16px] font-semibold">
              {t(locale, 'webCheckoutPrefsTitle')}
            </h2>
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-4">
              <label className="inline-flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableCod}
                  onChange={(e) => setEnableCod(e.target.checked)}
                  disabled={!canEdit}
                  className="w-4 h-4 accent-[#0071e3]"
                />
                <span className="text-[13px]">{t(locale, 'webEnableCodToggle')}</span>
              </label>

              <label className="inline-flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableOnlineQuoteAccept}
                  onChange={(e) => setEnableOnlineQuoteAccept(e.target.checked)}
                  disabled={!canEdit}
                  className="w-4 h-4 accent-[#0071e3]"
                />
                <span className="text-[13px]">
                  {t(locale, 'webEnableQuoteAcceptToggle')}
                </span>
              </label>
            </div>
            {canEdit && (
              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={saving}
                  className="h-10 px-6 rounded-full bg-[#0071e3] text-white text-[13px] font-medium inline-flex items-center gap-2 hover:bg-[#0077ed] disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? t(locale, 'saving') : t(locale, 'saveChanges')}</span>
                </button>
              </div>
            )}
          </form>

          {/* Card 2: Shipping Methods & Delivery Rules */}
          <div className="bg-white rounded-[20px] border border-[#e5e5ea] p-6 space-y-4 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[16px] font-semibold flex items-center gap-2">
                  <Truck className="w-4 h-4 text-[#0071e3] dark:text-[#2997ff]" />
                  <span>{t(locale, 'webShippingSectionTitle')}</span>
                </h2>
                <p className="text-[12px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                  {t(locale, 'webShippingSectionDesc')}
                </p>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={handleAddShippingMethod}
                  className="h-9 px-4 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[12px] font-medium inline-flex items-center gap-1.5 dark:bg-[#2c2c2e] dark:hover:bg-[#3a3a3c]"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t(locale, 'webAddShippingBtn')}</span>
                </button>
              )}
            </div>

            <div className="space-y-3">
              {draftShipping.map((method, idx) => (
                <div
                  key={method.id || idx}
                  className="p-4 rounded-[16px] border border-[#e5e5ea] bg-[#fbfbfd] space-y-3 dark:border-[#2c2c2e] dark:bg-[#161618]"
                >
                  <div
                    className={`grid grid-cols-1 sm:grid-cols-2 ${
                      isIranPack ? 'lg:grid-cols-5' : 'lg:grid-cols-4'
                    } gap-3 items-end`}
                  >
                    {isIranPack ? (
                      <>
                        <div>
                          <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                            {t(locale, 'webShippingNameFa')}
                          </label>
                          <input
                            type="text"
                            value={method.nameFa}
                            disabled={!canEdit}
                            onChange={(e) =>
                              handleUpdateShippingField(idx, { nameFa: e.target.value })
                            }
                            className="w-full h-9 px-3.5 rounded-full bg-white border border-[#d2d2d7] text-[12px] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                            {t(locale, 'webShippingNameEn')}
                          </label>
                          <input
                            type="text"
                            dir="ltr"
                            value={method.nameEn}
                            disabled={!canEdit}
                            onChange={(e) =>
                              handleUpdateShippingField(idx, { nameEn: e.target.value })
                            }
                            className="w-full h-9 px-3.5 rounded-full bg-white border border-[#d2d2d7] text-[12px] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                          />
                        </div>
                      </>
                    ) : (
                      <div>
                        <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                          {t(locale, 'webShippingName')}
                        </label>
                        <input
                          type="text"
                          value={method.nameEn}
                          disabled={!canEdit}
                          onChange={(e) =>
                            handleUpdateShippingField(idx, {
                              nameEn: e.target.value,
                              nameFa: e.target.value,
                            })
                          }
                          className="w-full h-9 px-3.5 rounded-full bg-white border border-[#d2d2d7] text-[12px] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                        />
                      </div>
                    )}
                    <div>
                      <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                        {t(locale, 'webShippingFeeLabel')}
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        dir="ltr"
                        value={method.feeUsd}
                        disabled={!canEdit}
                        onChange={(e) =>
                          handleUpdateShippingField(idx, {
                            feeUsd: Number(e.target.value) || 0,
                          })
                        }
                        className="w-full h-9 px-3.5 rounded-full bg-white border border-[#d2d2d7] text-[12px] tabular-nums dark:bg-[#1c1c1e] dark:border-[#38383a]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                        {t(locale, 'webShippingFreeOverLabel')}
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        dir="ltr"
                        placeholder="—"
                        value={method.freeOverUsd ?? ''}
                        disabled={!canEdit}
                        onChange={(e) =>
                          handleUpdateShippingField(idx, {
                            freeOverUsd: e.target.value ? Number(e.target.value) : null,
                          })
                        }
                        className="w-full h-9 px-3.5 rounded-full bg-white border border-[#d2d2d7] text-[12px] tabular-nums dark:bg-[#1c1c1e] dark:border-[#38383a]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                        {t(locale, 'webShippingEtaLabel')}
                      </label>
                      <input
                        type="text"
                        value={method.estimatedDays}
                        disabled={!canEdit}
                        onChange={(e) =>
                          handleUpdateShippingField(idx, {
                            estimatedDays: e.target.value,
                          })
                        }
                        className="w-full h-9 px-3.5 rounded-full bg-white border border-[#d2d2d7] text-[12px] dark:bg-[#1c1c1e] dark:border-[#38383a]"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <label className="inline-flex items-center gap-2 text-[12px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={method.enabled}
                        disabled={!canEdit}
                        onChange={(e) =>
                          handleUpdateShippingField(idx, { enabled: e.target.checked })
                        }
                        className="accent-[#0071e3]"
                      />
                      <span>{t(locale, 'active')}</span>
                    </label>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => handleRemoveShippingMethod(idx)}
                        className="text-[12px] text-rose-600 hover:text-rose-700 inline-flex items-center gap-1 dark:text-rose-400 dark:hover:text-rose-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{t(locale, 'delete')}</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {canEdit && (
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveShippingMethods}
                  className="h-10 px-6 rounded-full bg-[#0071e3] text-white text-[13px] font-medium inline-flex items-center gap-2 hover:bg-[#0077ed] disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? t(locale, 'saving') : t(locale, 'saveChanges')}</span>
                </button>
              </div>
            )}
          </div>

          {/* Card 3: Pluggable Online Payment Gateways */}
          <div className="bg-white rounded-[20px] border border-[#e5e5ea] p-6 space-y-5 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
            <div>
              <h2 className="text-[16px] font-semibold flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-[#0071e3] dark:text-[#2997ff]" />
                <span>{t(locale, 'webGatewaysSectionTitle')}</span>
              </h2>
              <p className="text-[12px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                {t(locale, 'webGatewaysSectionDesc')}
              </p>
            </div>

            {(() => {
              const showIranGateways =
                locale === 'fa' ||
                state.config.countryCode === 'IR' ||
                isIranPack ||
                currency === 'IRT';
              const visibleProviders: PaymentGatewayProvider[] = showIranGateways
                ? ['zarinpal', 'zibal', 'stripe']
                : ['stripe'];
              return (
            <div
              className={
                showIranGateways
                  ? 'grid grid-cols-1 lg:grid-cols-3 gap-4'
                  : 'grid grid-cols-1 max-w-md gap-4'
              }
            >
              {visibleProviders.map(
                (provider) => {
                  const gwServer = overview.paymentGateways.find(
                    (g) => g.provider === provider,
                  );
                  const draft = gatewayDrafts[provider];
                  const isBusy = savingGateway === provider;
                  return (
                    <div
                      key={provider}
                      className={`p-4 rounded-[18px] border flex flex-col justify-between gap-4 ${
                        draft.enabled
                          ? 'border-[#0071e3]/50 bg-[#fbfdff] dark:bg-[#2997ff]/10'
                          : 'border-[#e5e5ea] bg-white dark:border-[#2c2c2e] dark:bg-[#1c1c1e]'
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[14px] font-semibold uppercase tracking-wide text-[#1d1d1f] dark:text-[#f5f5f7]">
                            {provider}
                          </span>
                          <label className="inline-flex items-center gap-1.5 text-[12px] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={draft.enabled}
                              disabled={!canManageGateways}
                              onChange={(e) =>
                                setGatewayDrafts((prev) => ({
                                  ...prev,
                                  [provider]: {
                                    ...prev[provider],
                                    enabled: e.target.checked,
                                  },
                                }))
                              }
                              className="accent-[#0071e3]"
                            />
                            <span>{t(locale, 'webGatewayEnabledToggle')}</span>
                          </label>
                        </div>

                        <label className="inline-flex items-center gap-2 text-[12px] text-[#6e6e73] cursor-pointer dark:text-[#a1a1a6]">
                          <input
                            type="checkbox"
                            checked={draft.sandbox}
                            disabled={!canManageGateways}
                            onChange={(e) =>
                              setGatewayDrafts((prev) => ({
                                ...prev,
                                [provider]: {
                                  ...prev[provider],
                                  sandbox: e.target.checked,
                                },
                              }))
                            }
                            className="accent-[#0071e3]"
                          />
                          <span>{t(locale, 'webGatewaySandboxToggle')}</span>
                        </label>

                        {isIranPack ? (
                          <>
                            <div>
                              <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                                {t(locale, 'webShippingNameFa')}
                              </label>
                              <input
                                type="text"
                                value={draft.labelFa}
                                disabled={!canManageGateways}
                                onChange={(e) =>
                                  setGatewayDrafts((prev) => ({
                                    ...prev,
                                    [provider]: {
                                      ...prev[provider],
                                      labelFa: e.target.value,
                                    },
                                  }))
                                }
                                className="w-full h-9 px-3.5 rounded-full border border-[#d2d2d7] bg-white text-[12px] dark:border-[#38383a] dark:bg-[#1c1c1e]"
                              />
                            </div>

                            <div>
                              <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                                {t(locale, 'webShippingNameEn')}
                              </label>
                              <input
                                type="text"
                                dir="ltr"
                                value={draft.labelEn}
                                disabled={!canManageGateways}
                                onChange={(e) =>
                                  setGatewayDrafts((prev) => ({
                                    ...prev,
                                    [provider]: {
                                      ...prev[provider],
                                      labelEn: e.target.value,
                                    },
                                  }))
                                }
                                className="w-full h-9 px-3.5 rounded-full border border-[#d2d2d7] bg-white text-[12px] dark:border-[#38383a] dark:bg-[#1c1c1e]"
                              />
                            </div>
                          </>
                        ) : (
                          <div>
                            <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                              {t(locale, 'webGatewayLabel')}
                            </label>
                            <input
                              type="text"
                              value={draft.labelEn}
                              disabled={!canManageGateways}
                              onChange={(e) =>
                                setGatewayDrafts((prev) => ({
                                  ...prev,
                                  [provider]: {
                                    ...prev[provider],
                                    labelEn: e.target.value,
                                    labelFa: e.target.value,
                                  },
                                }))
                              }
                              className="w-full h-9 px-3.5 rounded-full border border-[#d2d2d7] bg-white text-[12px] dark:border-[#38383a] dark:bg-[#1c1c1e]"
                            />
                          </div>
                        )}

                        <div>
                          <div className="flex items-center justify-between text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                            <span>{t(locale, 'webGatewayMerchantId')}</span>
                            {gwServer?.hasMerchantId && (
                              <span className="text-emerald-700 font-mono dark:text-emerald-400">
                                {gwServer.merchantIdPreview ||
                                  t(locale, 'webGatewayConfiguredMask')}
                              </span>
                            )}
                          </div>
                          <input
                            type="text"
                            dir="ltr"
                            value={draft.merchantId}
                            disabled={!canManageGateways}
                            placeholder={
                              gwServer?.hasMerchantId
                                ? t(locale, 'webGatewayConfiguredMask')
                                : provider === 'stripe'
                                  ? 'pk_live_...'
                                  : 'xxxxxxxx-xxxx-...'
                            }
                            onChange={(e) =>
                              setGatewayDrafts((prev) => ({
                                ...prev,
                                [provider]: {
                                  ...prev[provider],
                                  merchantId: e.target.value,
                                },
                              }))
                            }
                            className="w-full h-9 px-3.5 rounded-full border border-[#d2d2d7] bg-white text-[12px] font-mono dark:border-[#38383a] dark:bg-[#1c1c1e]"
                          />
                        </div>

                        {provider === 'stripe' && (
                          <div>
                            <div className="flex items-center justify-between text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                              <span>{t(locale, 'webGatewaySecretKey')}</span>
                              {gwServer?.hasSecretKey && (
                                <span className="text-emerald-700 dark:text-emerald-400">
                                  {t(locale, 'webGatewayConfiguredMask')}
                                </span>
                              )}
                            </div>
                            <input
                              type="password"
                              dir="ltr"
                              value={draft.secretKey}
                              disabled={!canManageGateways}
                              placeholder={
                                gwServer?.hasSecretKey
                                  ? '••••••••••••••••'
                                  : 'sk_live_...'
                              }
                              onChange={(e) =>
                                setGatewayDrafts((prev) => ({
                                  ...prev,
                                  [provider]: {
                                    ...prev[provider],
                                    secretKey: e.target.value,
                                  },
                                }))
                              }
                              className="w-full h-9 px-3.5 rounded-full border border-[#d2d2d7] bg-white text-[12px] font-mono dark:border-[#38383a] dark:bg-[#1c1c1e]"
                            />
                          </div>
                        )}
                      </div>

                      {canManageGateways && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSaveGateway(provider)}
                          className="w-full h-9 rounded-full bg-[#1d1d1f] text-white text-[12px] font-medium inline-flex items-center justify-center gap-1.5 hover:bg-black disabled:opacity-50 dark:bg-[#f5f5f7] dark:text-[#1d1d1f] dark:hover:bg-white"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>
                            {isBusy ? t(locale, 'saving') : t(locale, 'saveChanges')}
                          </span>
                        </button>
                      )}
                    </div>
                  );
                },
              )}
            </div>
              );
            })()}
          </div>

          {/* Card 4: Recent Online Payment Transactions */}
          <div className="bg-white rounded-[20px] border border-[#e5e5ea] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
            <div className="px-5 py-4 border-b border-[#f0f0f3] dark:border-[#2c2c2e]">
              <h3 className="text-[15px] font-semibold">
                {t(locale, 'webGatewayTransactionsTitle')}
              </h3>
            </div>
            <ResponsiveDataView
              items={overview.recentTransactions ?? []}
              keyExtractor={(tx) => tx.id}
              emptyState={
                <div className="py-10 text-center text-[#6e6e73] text-[13px] dark:text-[#a1a1a6]">
                  {t(locale, 'webGatewayNoTransactions')}
                </div>
              }
              mobileListClassName="p-3 space-y-2.5 bg-[#fbfbfd]/50 dark:bg-[#161618]"
              renderDesktopTable={() => (
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="border-b border-[#f0f0f3] text-[#6e6e73] text-[12px] dark:border-[#2c2c2e] dark:text-[#a1a1a6]">
                        <th className="py-3 px-4 text-start font-medium">
                          {t(locale, 'storePaymentMethodLabel')}
                        </th>
                        <th className="py-3 px-4 text-start font-medium">
                          {t(locale, 'projectsColAmount')}
                        </th>
                        <th className="py-3 px-4 text-start font-medium">
                          {t(locale, 'status')}
                        </th>
                        <th className="py-3 px-4 text-start font-medium">Ref ID</th>
                        <th className="py-3 px-4 text-end font-medium">
                          {t(locale, 'created')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f0f0f3] dark:divide-[#2c2c2e]">
                      {overview.recentTransactions.map((tx) => (
                        <tr key={tx.id}>
                          <td className="py-3 px-4 font-medium uppercase text-[12px]">
                            <span>{tx.provider}</span>
                            {tx.sandbox && (
                              <span className="ms-2 text-[10px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30">
                                SANDBOX
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 tabular-nums font-medium">
                            {formatMoney(tx.amountUsd, tx.currency, locale)}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`text-[12px] font-medium ${
                                tx.status === 'paid'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : tx.status === 'pending'
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-rose-700 dark:text-rose-400'
                              }`}
                            >
                              {tx.status === 'paid'
                                ? t(locale, 'webTxStatusPaid')
                                : tx.status === 'pending'
                                  ? t(locale, 'webTxStatusPending')
                                  : tx.status === 'cancelled'
                                    ? t(locale, 'webTxStatusCancelled')
                                    : t(locale, 'webTxStatusFailed')}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]" dir="ltr">
                            {tx.refId || '—'}
                          </td>
                          <td className="py-3 px-4 text-end text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                            {formatDate(tx.verifiedAt || tx.createdAt, calendar, locale)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              renderMobileCard={(tx) => (
                <div className="bg-white border border-[#d2d2d7]/70 rounded-[16px] p-3.5 space-y-2 dark:bg-[#1c1c1e] dark:border-[#38383a]/70">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-medium uppercase text-[12.5px] text-[#1d1d1f] dark:text-[#f5f5f7]">
                      <span>{tx.provider}</span>
                      {tx.sandbox && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30">
                          SANDBOX
                        </span>
                      )}
                    </div>
                    <div className="font-semibold tabular-nums text-[14px] text-[#1d1d1f] dark:text-[#f5f5f7]">
                      {formatMoney(tx.amountUsd, tx.currency, locale)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] pt-1.5 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                    <span
                      className={`font-medium ${
                        tx.status === 'paid'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : tx.status === 'pending'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {tx.status === 'paid'
                        ? t(locale, 'webTxStatusPaid')
                        : tx.status === 'pending'
                          ? t(locale, 'webTxStatusPending')
                          : tx.status === 'cancelled'
                            ? t(locale, 'webTxStatusCancelled')
                            : t(locale, 'webTxStatusFailed')}
                    </span>
                    <span className="text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                      {formatDate(tx.verifiedAt || tx.createdAt, calendar, locale)}
                    </span>
                  </div>
                  {tx.refId && (
                    <div
                      dir="ltr"
                      className="text-[11px] font-mono text-[#6e6e73] truncate dark:text-[#a1a1a6]"
                    >
                      Ref: {tx.refId}
                    </div>
                  )}
                </div>
              )}
            />
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 5: DEDICATED CUSTOMER PORTAL LINKS                                */}
      {/* ===================================================================== */}
      {activeTab === 'portal' && (
        <div className="space-y-6">
          {/* Issue New Portal Link Card */}
          <form
            onSubmit={handleIssuePortalToken}
            className="bg-white rounded-[20px] border border-[#e5e5ea] p-6 space-y-4 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]"
          >
            <div>
              <h2 className="text-[16px] font-semibold">
                {t(locale, 'webIssuePortalTitle')}
              </h2>
              <p className="text-[12px] text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                {t(locale, 'webIssuePortalDesc')}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                  {t(locale, 'party')} *
                </label>
                <SearchableSelect<Party>
                  resource="parties"
                  value={portalPartyId}
                  selectedLabel={portalPartyLabel}
                  onChange={(id, item) => {
                    setPortalPartyId(id);
                    if (item) setPortalPartyLabel(pickText(item.name, locale));
                  }}
                  getOptionId={(p) => p.id}
                  getOptionLabel={(p) => pickText(p.name, locale)}
                  getOptionSublabel={(p) => p.code || p.email}
                  placeholder={t(locale, 'webSelectCustomerPlaceholder')}
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                  {t(locale, 'webPortalLabelField')}
                </label>
                <input
                  type="text"
                  value={portalLinkLabel}
                  onChange={(e) => setPortalLinkLabel(e.target.value)}
                  placeholder={t(locale, 'webPortalLabelPlaceholder')}
                  className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] outline-none focus:border-[#0071e3] dark:border-[#38383a]"
                />
              </div>

              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1.5 dark:text-[#a1a1a6]">
                    {t(locale, 'webPortalExpiryField')}
                  </label>
                  <select
                    value={portalExpiryDays}
                    onChange={(e) => setPortalExpiryDays(e.target.value)}
                    className="w-full h-10 px-3.5 rounded-full border border-[#d2d2d7] text-[13px] bg-white outline-none focus:border-[#0071e3] dark:border-[#38383a] dark:bg-[#1c1c1e]"
                  >
                    <option value="30">30 {t(locale, 'daysUnit')}</option>
                    <option value="90">90 {t(locale, 'daysUnit')}</option>
                    <option value="365">365 {t(locale, 'daysUnit')}</option>
                    <option value="none">{t(locale, 'webPortalNoExpiry')}</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={saving || !portalPartyId || !canEdit}
                  className="h-10 px-5 rounded-full bg-[#0071e3] text-white text-[13px] font-medium inline-flex items-center gap-2 hover:bg-[#0077ed] disabled:opacity-45 shrink-0"
                >
                  <Link2 className="w-4 h-4" />
                  <span>{t(locale, 'webGenerateLinkBtn')}</span>
                </button>
              </div>
            </div>

            {newlyIssuedPortal && (
              <div className="p-4 rounded-[16px] bg-emerald-50 border border-emerald-200 space-y-2.5 dark:bg-emerald-500/15 dark:border-emerald-500/30">
                <div className="text-[12px] font-semibold text-emerald-900 dark:text-emerald-300">
                  {t(locale, 'webOneTimeLinkNotice')}
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    dir="ltr"
                    value={newlyIssuedPortal.fullUrl}
                    className="flex-1 h-9 px-3.5 rounded-full bg-white border border-emerald-300 text-[12px] font-mono text-[#1d1d1f] dark:bg-[#1c1c1e] dark:border-emerald-500/30 dark:text-[#f5f5f7]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard(newlyIssuedPortal.fullUrl, 'new-portal')
                    }
                    className="h-9 px-4 rounded-full bg-emerald-700 text-white text-[12px] font-medium inline-flex items-center justify-center gap-1.5"
                  >
                    {copiedKey === 'new-portal' ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedKey === 'new-portal'
                        ? t(locale, 'copied')
                        : t(locale, 'copyLink')}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPortalToken(newlyIssuedPortal.rawToken)}
                    className="h-9 px-4 rounded-full bg-white border border-emerald-300 text-emerald-900 text-[12px] font-medium inline-flex items-center justify-center gap-1.5 dark:bg-[#1c1c1e] dark:border-emerald-500/30 dark:text-emerald-300"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{t(locale, 'webOpenPortalPreview')}</span>
                  </button>
                </div>
              </div>
            )}
          </form>

          {/* Portal Links Table */}
          <div className="bg-white rounded-[20px] border border-[#e5e5ea] overflow-hidden dark:bg-[#1c1c1e] dark:border-[#2c2c2e]">
            <div className="px-5 py-4 border-b border-[#f0f0f3] dark:border-[#2c2c2e]">
              <h3 className="text-[15px] font-semibold">
                {t(locale, 'webPortalLinksListTitle')}
              </h3>
            </div>
            <ResponsiveDataView
              items={overview.portalTokens}
              keyExtractor={(tok) => tok.id}
              emptyState={
                <div className="py-10 text-center text-[#6e6e73] text-[13px] dark:text-[#a1a1a6]">
                  {t(locale, 'webNoPortalLinks')}
                </div>
              }
              mobileListClassName="p-3 space-y-2.5 bg-[#fbfbfd]/50 dark:bg-[#161618]"
              renderDesktopTable={() => (
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="border-b border-[#f0f0f3] text-[#6e6e73] text-[12px] dark:border-[#2c2c2e] dark:text-[#a1a1a6]">
                        <th className="py-3 px-4 text-start font-medium">
                          {t(locale, 'party')}
                        </th>
                        <th className="py-3 px-4 text-start font-medium">
                          {t(locale, 'webPortalLabelField')}
                        </th>
                        <th className="py-3 px-4 text-start font-medium">
                          {t(locale, 'status')}
                        </th>
                        <th className="py-3 px-4 text-start font-medium">
                          {t(locale, 'webLastAccessed')}
                        </th>
                        <th className="py-3 px-4 text-end font-medium">
                          {t(locale, 'actions')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f0f0f3] dark:divide-[#2c2c2e]">
                      {overview.portalTokens.map((tok) => (
                        <tr key={tok.id}>
                          <td className="py-3.5 px-4">
                            <div className="font-medium">
                              {pickText(tok.partyName, locale)}
                            </div>
                            <div className="text-[11px] font-mono text-[#6e6e73] dark:text-[#a1a1a6]">
                              {tok.partyCode} · {tok.tokenPrefix}…
                            </div>
                          </td>
                          <td className="py-3.5 px-4">{tok.label}</td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`text-[12px] font-medium ${
                                tok.status === 'active'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-[#86868b] dark:text-[#8e8e93]'
                              }`}
                            >
                              {tok.status === 'active'
                                ? t(locale, 'active')
                                : tok.status === 'revoked'
                                  ? t(locale, 'webStatusRevoked')
                                  : t(locale, 'webStatusExpired')}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-[#6e6e73] text-[12px] dark:text-[#a1a1a6]">
                            {tok.lastAccessedAt
                              ? formatDate(tok.lastAccessedAt, calendar, locale)
                              : '—'}
                          </td>
                          <td className="py-3.5 px-4 text-end">
                            {tok.status === 'active' && canEdit && (
                              <button
                                type="button"
                                onClick={() => handleRevokePortalToken(tok.id)}
                                className="h-8 px-3 rounded-full border border-rose-200 text-rose-700 text-[12px] font-medium inline-flex items-center gap-1 hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-400 dark:hover:bg-rose-500/15"
                              >
                                <ShieldOff className="w-3.5 h-3.5" />
                                <span>{t(locale, 'revoke')}</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              renderMobileCard={(tok) => (
                <div className="bg-white border border-[#d2d2d7]/70 rounded-[16px] p-4 space-y-2.5 dark:bg-[#1c1c1e] dark:border-[#38383a]/70">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-[14px] text-[#1d1d1f] truncate dark:text-[#f5f5f7]">
                        {pickText(tok.partyName, locale)}
                      </div>
                      <div className="text-[11.5px] font-mono text-[#6e6e73] mt-0.5 dark:text-[#a1a1a6]">
                        {tok.partyCode} · {tok.tokenPrefix}…
                      </div>
                    </div>
                    <span
                      className={`text-[12px] font-medium shrink-0 ${
                        tok.status === 'active'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-[#86868b] dark:text-[#8e8e93]'
                      }`}
                    >
                      {tok.status === 'active'
                        ? t(locale, 'active')
                        : tok.status === 'revoked'
                          ? t(locale, 'webStatusRevoked')
                          : t(locale, 'webStatusExpired')}
                    </span>
                  </div>
                  {tok.label && (
                    <div className="text-[12.5px] text-[#424245] dark:text-[#d1d1d6]">
                      {tok.label}
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#f5f5f7] dark:border-[#2c2c2e]">
                    <span className="text-[11.5px] text-[#6e6e73] tabular-nums dark:text-[#a1a1a6]">
                      {t(locale, 'webLastAccessed')}:{' '}
                      {tok.lastAccessedAt
                        ? formatDate(tok.lastAccessedAt, calendar, locale)
                        : '—'}
                    </span>
                    {tok.status === 'active' && canEdit && (
                      <button
                        type="button"
                        onClick={() => handleRevokePortalToken(tok.id)}
                        className="h-8 px-3 rounded-full border border-rose-200 text-rose-700 text-[12px] font-medium inline-flex items-center gap-1 hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-400 dark:hover:bg-rose-500/15"
                      >
                        <ShieldOff className="w-3.5 h-3.5" />
                        <span>{t(locale, 'revoke')}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            />
          </div>
        </div>
      )}

      {/* Edit Catalog Storefront Details & Per-Product SEO Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveItemDetails}
            className="w-full max-w-2xl max-h-[90vh] bg-white rounded-[24px] border border-[#e5e5ea] shadow-2xl flex flex-col overflow-hidden dark:bg-[#1c1c1e] dark:border-[#2c2c2e]"
          >
            <div className="px-6 py-4 border-b border-[#f0f0f3] flex items-start justify-between gap-3 shrink-0 dark:border-[#2c2c2e]">
              <div>
                <h3 className="text-[17px] font-semibold">
                  {pickText(editingItem.name, locale)}
                </h3>
                <p className="text-[12px] font-mono text-[#6e6e73] dark:text-[#a1a1a6]">
                  {editingItem.sku}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {t(locale, 'invCategoryCol')}
                </label>
                <select
                  value={itemCategoryId}
                  onChange={(e) => setItemCategoryId(e.target.value)}
                  className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] bg-white text-[13px] outline-none focus:border-[#0071e3] dark:border-[#38383a] dark:bg-[#1c1c1e]"
                >
                  <option value="">{t(locale, 'invNoCategoryOption')}</option>
                  {(state.categories ?? []).map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {pickText(cat.name, locale)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                    {t(locale, 'webCompareAtPriceLabel')}
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    dir="ltr"
                    value={itemComparePrice}
                    onChange={(e) => setItemComparePrice(e.target.value)}
                    className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] dark:border-[#38383a]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <ImageUploadField
                    category="products"
                    label={t(locale, 'webProductImageUrl')}
                    value={itemImageUrl}
                    onChange={setItemImageUrl}
                    disabled={!canEdit}
                  />
                </div>
              </div>

              {isIranPack ? (
                <>
                  <div>
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      {t(locale, 'webProductDescFa')}
                    </label>
                    <textarea
                      rows={3}
                      value={itemDescFa}
                      onChange={(e) => setItemDescFa(e.target.value)}
                      className="w-full p-3.5 rounded-[18px] border border-[#d2d2d7] text-[13px] resize-none dark:border-[#38383a]"
                    />
                  </div>

                  <div>
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      {t(locale, 'webProductDescEn')}
                    </label>
                    <textarea
                      rows={2}
                      dir="ltr"
                      value={itemDescEn}
                      onChange={(e) => setItemDescEn(e.target.value)}
                      className="w-full p-3.5 rounded-[18px] border border-[#d2d2d7] text-[13px] resize-none dark:border-[#38383a]"
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                    {t(locale, 'webProductDesc')}
                  </label>
                  <textarea
                    rows={3}
                    value={itemDescEn}
                    onChange={(e) => {
                      setItemDescEn(e.target.value);
                      setItemDescFa(e.target.value);
                    }}
                    className="w-full p-3.5 rounded-[18px] border border-[#d2d2d7] text-[13px] resize-none dark:border-[#38383a]"
                  />
                </div>
              )}

              {/* Per-Product URL Slug & SEO Section */}
              <div className="pt-4 border-t border-[#f0f0f3] space-y-3 dark:border-[#2c2c2e]">
                <div className="text-[13px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'webProductSeoTitle')}
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                    {t(locale, 'webProductSlugLabel')}
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono text-[#6e6e73] dark:text-[#a1a1a6]" dir="ltr">
                      ?product=
                    </span>
                    <input
                      type="text"
                      dir="ltr"
                      placeholder={getProductRouteKey({
                        id: editingItem.id,
                        sku: editingItem.sku,
                      })}
                      value={itemStoreSlug}
                      onChange={(e) => setItemStoreSlug(e.target.value)}
                      className="flex-1 h-9 px-3.5 rounded-full border border-[#d2d2d7] text-[12px] font-mono dark:border-[#38383a]"
                    />
                  </div>
                </div>

                {isIranPack ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                        {t(locale, 'webSeoTitleFa')}
                      </label>
                      <input
                        type="text"
                        placeholder={editingItem.name.fa}
                        value={itemSeoTitleFa}
                        onChange={(e) => setItemSeoTitleFa(e.target.value)}
                        className="w-full h-9 px-3.5 rounded-full border border-[#d2d2d7] text-[12px] dark:border-[#38383a]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                        {t(locale, 'webSeoTitleEn')}
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        placeholder={editingItem.name.en}
                        value={itemSeoTitleEn}
                        onChange={(e) => setItemSeoTitleEn(e.target.value)}
                        className="w-full h-9 px-3.5 rounded-full border border-[#d2d2d7] text-[12px] dark:border-[#38383a]"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                        <span>{t(locale, 'webSeoDescFa')}</span>
                        <span className="tabular-nums">{itemSeoDescFa.length}</span>
                      </div>
                      <textarea
                        rows={2}
                        value={itemSeoDescFa}
                        onChange={(e) => setItemSeoDescFa(e.target.value)}
                        className="w-full p-2.5 rounded-[12px] border border-[#d2d2d7] text-[12px] resize-none dark:border-[#38383a]"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                        <span>{t(locale, 'webSeoDescEn')}</span>
                        <span className="tabular-nums">{itemSeoDescEn.length}</span>
                      </div>
                      <textarea
                        rows={2}
                        dir="ltr"
                        value={itemSeoDescEn}
                        onChange={(e) => setItemSeoDescEn(e.target.value)}
                        className="w-full p-2.5 rounded-[12px] border border-[#d2d2d7] text-[12px] resize-none dark:border-[#38383a]"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                        {t(locale, 'webSeoTitle')}
                      </label>
                      <input
                        type="text"
                        placeholder={pickText(editingItem.name, locale)}
                        value={itemSeoTitleEn}
                        onChange={(e) => {
                          setItemSeoTitleEn(e.target.value);
                          setItemSeoTitleFa(e.target.value);
                        }}
                        className="w-full h-9 px-3.5 rounded-full border border-[#d2d2d7] text-[12px] dark:border-[#38383a]"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                        <span>{t(locale, 'webSeoDesc')}</span>
                        <span className="tabular-nums">{itemSeoDescEn.length}</span>
                      </div>
                      <textarea
                        rows={2}
                        value={itemSeoDescEn}
                        onChange={(e) => {
                          setItemSeoDescEn(e.target.value);
                          setItemSeoDescFa(e.target.value);
                        }}
                        className="w-full p-2.5 rounded-[12px] border border-[#d2d2d7] text-[12px] resize-none dark:border-[#38383a]"
                      />
                    </div>
                  </div>
                )}

                {/* Product Google SERP Preview */}
                <div className="p-3.5 rounded-[14px] bg-[#fbfbfd] border border-[#e5e5ea] space-y-1 dark:bg-[#161618] dark:border-[#2c2c2e]">
                  <div className="text-[10px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                    {t(locale, 'webSeoSerpPreview')}
                  </div>
                  <div className="text-[11px] text-[#202124] font-mono truncate" dir="ltr">
                    {overview.storeConfig.customDomainVerified &&
                    overview.storeConfig.customDomain
                      ? `https://${overview.storeConfig.customDomain}/?product=${itemStoreSlug.trim() || getProductRouteKey({ id: editingItem.id, sku: editingItem.sku })}`
                      : `${storePublicUrl}&product=${itemStoreSlug.trim() || getProductRouteKey({ id: editingItem.id, sku: editingItem.sku })}`}
                  </div>
                  <div className="text-[15px] font-medium text-[#1a0dab] truncate">
                    {isIranPack
                      ? (locale === 'fa'
                          ? itemSeoTitleFa || editingItem.name.fa
                          : itemSeoTitleEn || editingItem.name.en) || editingItem.name.fa
                      : itemSeoTitleEn || pickText(editingItem.name, locale)}{' '}
                    | {isIranPack ? brandNameFa || brandNameEn : brandNameEn || brandNameFa}
                  </div>
                  <p className="text-[12px] text-[#4d5156] line-clamp-2 leading-relaxed">
                    {isIranPack
                      ? (locale === 'fa'
                          ? itemSeoDescFa || itemDescFa
                          : itemSeoDescEn || itemDescEn) || taglineFa
                      : itemSeoDescEn || itemDescEn || taglineEn}
                  </p>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-[#f0f0f3] flex items-center justify-end gap-2 shrink-0 dark:border-[#2c2c2e]">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] dark:border-[#38383a]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-10 px-5 rounded-full bg-[#0071e3] text-white text-[13px] font-medium"
              >
                {saving ? t(locale, 'saving') : t(locale, 'saveChanges')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Per-Page SEO Modal */}
      {editingPageSeo && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveQuickPageSeo}
            className="w-full max-w-lg bg-white rounded-[24px] border border-[#e5e5ea] p-6 shadow-2xl space-y-4 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-[16px] font-semibold">
                  {t(locale, 'webPageSeoToggle')}: {pickText(editingPageSeo.title, locale)}
                </h3>
                <p className="text-[12px] font-mono text-[#6e6e73] dark:text-[#a1a1a6]" dir="ltr">
                  {editingPageSeo.isHome ? '/' : `?page=${editingPageSeo.slug}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingPageSeo(null)}
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              {isIranPack ? (
                <>
                  <div>
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      {t(locale, 'webSeoTitleFa')}
                    </label>
                    <input
                      type="text"
                      placeholder={editingPageSeo.title.fa}
                      value={editPageSeoTitleFa}
                      onChange={(e) => setEditPageSeoTitleFa(e.target.value)}
                      className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] dark:border-[#38383a]"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      {t(locale, 'webSeoTitleEn')}
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      placeholder={editingPageSeo.title.en}
                      value={editPageSeoTitleEn}
                      onChange={(e) => setEditPageSeoTitleEn(e.target.value)}
                      className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] dark:border-[#38383a]"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      <span>{t(locale, 'webSeoDescFa')}</span>
                      <span className="tabular-nums">{editPageSeoDescFa.length}</span>
                    </div>
                    <textarea
                      rows={2}
                      value={editPageSeoDescFa}
                      onChange={(e) => setEditPageSeoDescFa(e.target.value)}
                      className="w-full p-3 rounded-[14px] border border-[#d2d2d7] text-[13px] resize-none dark:border-[#38383a]"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      <span>{t(locale, 'webSeoDescEn')}</span>
                      <span className="tabular-nums">{editPageSeoDescEn.length}</span>
                    </div>
                    <textarea
                      rows={2}
                      dir="ltr"
                      value={editPageSeoDescEn}
                      onChange={(e) => setEditPageSeoDescEn(e.target.value)}
                      className="w-full p-3 rounded-[14px] border border-[#d2d2d7] text-[13px] resize-none dark:border-[#38383a]"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      {t(locale, 'webSeoTitle')}
                    </label>
                    <input
                      type="text"
                      placeholder={pickText(editingPageSeo.title, locale)}
                      value={editPageSeoTitleEn}
                      onChange={(e) => {
                        setEditPageSeoTitleEn(e.target.value);
                        setEditPageSeoTitleFa(e.target.value);
                      }}
                      className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] dark:border-[#38383a]"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      <span>{t(locale, 'webSeoDesc')}</span>
                      <span className="tabular-nums">{editPageSeoDescEn.length}</span>
                    </div>
                    <textarea
                      rows={2}
                      value={editPageSeoDescEn}
                      onChange={(e) => {
                        setEditPageSeoDescEn(e.target.value);
                        setEditPageSeoDescFa(e.target.value);
                      }}
                      className="w-full p-3 rounded-[14px] border border-[#d2d2d7] text-[13px] resize-none dark:border-[#38383a]"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingPageSeo(null)}
                className="h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] dark:border-[#38383a]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-10 px-5 rounded-full bg-[#0071e3] text-white text-[13px] font-medium"
              >
                {saving ? t(locale, 'saving') : t(locale, 'saveChanges')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create New Storefront Page Modal */}
      {createPageOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreatePage}
            className="w-full max-w-md bg-white rounded-[24px] border border-[#e5e5ea] p-6 shadow-2xl space-y-4 dark:bg-[#1c1c1e] dark:border-[#2c2c2e]"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[16px] font-semibold">
                {t(locale, 'webCreatePageTitle')}
              </h3>
              <button
                type="button"
                onClick={() => setCreatePageOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              {isIranPack ? (
                <>
                  <div>
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      {t(locale, 'webPageTitleFa')} *
                    </label>
                    <input
                      type="text"
                      required
                      value={newPageTitleFa}
                      onChange={(e) => setNewPageTitleFa(e.target.value)}
                      className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] dark:border-[#38383a]"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      {t(locale, 'webPageTitleEn')}
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={newPageTitleEn}
                      onChange={(e) => setNewPageTitleEn(e.target.value)}
                      className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] dark:border-[#38383a]"
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                    {t(locale, 'webPageTitle')} *
                  </label>
                  <input
                    type="text"
                    required
                    value={newPageTitleEn}
                    onChange={(e) => {
                      setNewPageTitleEn(e.target.value);
                      setNewPageTitleFa(e.target.value);
                    }}
                    className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] dark:border-[#38383a]"
                  />
                </div>
              )}
              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {t(locale, 'webPageSlugLabel')} *
                </label>
                <input
                  type="text"
                  required
                  dir="ltr"
                  placeholder="about-us"
                  value={newPageSlug}
                  onChange={(e) => setNewPageSlug(e.target.value)}
                  className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] font-mono dark:border-[#38383a]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                  {t(locale, 'webPagePresetLabel')}
                </label>
                <select
                  value={newPagePreset}
                  onChange={(e) =>
                    setNewPagePreset(
                      e.target.value as 'about' | 'contact' | 'landing' | 'terms',
                    )
                  }
                  className="w-full h-10 px-3.5 rounded-full border border-[#d2d2d7] bg-white text-[13px] dark:border-[#38383a] dark:bg-[#1c1c1e]"
                >
                  <option value="about">{t(locale, 'webPagePresetAbout')}</option>
                  <option value="contact">{t(locale, 'webPagePresetContact')}</option>
                  <option value="landing">{t(locale, 'webPagePresetLanding')}</option>
                  <option value="terms">{t(locale, 'webPagePresetTerms')}</option>
                </select>
              </div>
              <label className="inline-flex items-center gap-2 text-[13px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={newPageShowInNav}
                  onChange={(e) => setNewPageShowInNav(e.target.checked)}
                  className="accent-[#0071e3]"
                />
                <span>{t(locale, 'webPageShowInNav')}</span>
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreatePageOpen(false)}
                className="h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] dark:border-[#38383a]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-10 px-5 rounded-full bg-[#0071e3] text-white text-[13px] font-medium"
              >
                {saving ? t(locale, 'saving') : t(locale, 'webNewPageBtn')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create / Edit Blog Article Modal */}
      {blogModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveBlogPost}
            className="w-full max-w-2xl max-h-[90vh] bg-white rounded-[24px] border border-[#e5e5ea] shadow-2xl flex flex-col overflow-hidden dark:bg-[#1c1c1e] dark:border-[#2c2c2e]"
          >
            <div className="px-6 py-4 border-b border-[#f0f0f3] flex items-center justify-between gap-2 shrink-0 dark:border-[#2c2c2e]">
              <h3 className="text-[16px] font-semibold">
                {editingPost
                  ? t(locale, 'webEditPostTitle')
                  : t(locale, 'webCreatePostTitle')}
              </h3>
              <button
                type="button"
                onClick={() => setBlogModalOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {isIranPack ? (
                  <>
                    <div>
                      <label className="block text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                        {t(locale, 'webPostTitleFa')} *
                      </label>
                      <input
                        type="text"
                        required
                        value={postTitleFa}
                        onChange={(e) => setPostTitleFa(e.target.value)}
                        className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] dark:border-[#38383a]"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                        {t(locale, 'webPostTitleEn')}
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={postTitleEn}
                        onChange={(e) => setPostTitleEn(e.target.value)}
                        className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] dark:border-[#38383a]"
                      />
                    </div>
                  </>
                ) : (
                  <div className="sm:col-span-2">
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      {t(locale, 'webPostTitle')} *
                    </label>
                    <input
                      type="text"
                      required
                      value={postTitleEn}
                      onChange={(e) => {
                        setPostTitleEn(e.target.value);
                        setPostTitleFa(e.target.value);
                      }}
                      className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] dark:border-[#38383a]"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                    {t(locale, 'webPostSlugLabel')} *
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    placeholder="spring-buying-guide"
                    value={postSlug}
                    onChange={(e) => setPostSlug(e.target.value)}
                    className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] font-mono dark:border-[#38383a]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                    {t(locale, 'webPostAuthorLabel')}
                  </label>
                  <input
                    type="text"
                    value={postAuthorName}
                    onChange={(e) => setPostAuthorName(e.target.value)}
                    className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] dark:border-[#38383a]"
                  />
                </div>
                {isIranPack ? (
                  <>
                    <div>
                      <label className="block text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                        {t(locale, 'webPostCategoryFa')}
                      </label>
                      <input
                        type="text"
                        value={postCategoryFa}
                        onChange={(e) => setPostCategoryFa(e.target.value)}
                        className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] dark:border-[#38383a]"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                        {t(locale, 'webPostCategoryEn')}
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={postCategoryEn}
                        onChange={(e) => setPostCategoryEn(e.target.value)}
                        className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] dark:border-[#38383a]"
                      />
                    </div>
                  </>
                ) : (
                  <div className="sm:col-span-2">
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      {t(locale, 'webPostCategory')}
                    </label>
                    <input
                      type="text"
                      value={postCategoryEn}
                      onChange={(e) => {
                        setPostCategoryEn(e.target.value);
                        setPostCategoryFa(e.target.value);
                      }}
                      className="w-full h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] dark:border-[#38383a]"
                    />
                  </div>
                )}
              </div>

              <div>
                <ImageUploadField
                  category="blog"
                  label={t(locale, 'webPostCoverUrl')}
                  value={postCoverImageUrl}
                  onChange={setPostCoverImageUrl}
                  disabled={!canEdit}
                />
              </div>

              {isIranPack ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                        {t(locale, 'webPostExcerptFa')}
                      </label>
                      <textarea
                        rows={2}
                        value={postExcerptFa}
                        onChange={(e) => setPostExcerptFa(e.target.value)}
                        className="w-full p-3 rounded-[14px] border border-[#d2d2d7] text-[13px] resize-none dark:border-[#38383a]"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                        {t(locale, 'webPostExcerptEn')}
                      </label>
                      <textarea
                        rows={2}
                        dir="ltr"
                        value={postExcerptEn}
                        onChange={(e) => setPostExcerptEn(e.target.value)}
                        className="w-full p-3 rounded-[14px] border border-[#d2d2d7] text-[13px] resize-none dark:border-[#38383a]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      {t(locale, 'webPostBodyFa')}
                    </label>
                    <textarea
                      rows={5}
                      value={postBodyFa}
                      onChange={(e) => setPostBodyFa(e.target.value)}
                      className="w-full p-3.5 rounded-[16px] border border-[#d2d2d7] text-[13px] resize-y dark:border-[#38383a]"
                    />
                  </div>

                  <div>
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      {t(locale, 'webPostBodyEn')}
                    </label>
                    <textarea
                      rows={4}
                      dir="ltr"
                      value={postBodyEn}
                      onChange={(e) => setPostBodyEn(e.target.value)}
                      className="w-full p-3.5 rounded-[16px] border border-[#d2d2d7] text-[13px] resize-y dark:border-[#38383a]"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      {t(locale, 'webPostExcerpt')}
                    </label>
                    <textarea
                      rows={2}
                      value={postExcerptEn}
                      onChange={(e) => {
                        setPostExcerptEn(e.target.value);
                        setPostExcerptFa(e.target.value);
                      }}
                      className="w-full p-3 rounded-[14px] border border-[#d2d2d7] text-[13px] resize-none dark:border-[#38383a]"
                    />
                  </div>

                  <div>
                    <label className="block text-[12px] font-medium text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                      {t(locale, 'webPostBody')}
                    </label>
                    <textarea
                      rows={5}
                      value={postBodyEn}
                      onChange={(e) => {
                        setPostBodyEn(e.target.value);
                        setPostBodyFa(e.target.value);
                      }}
                      className="w-full p-3.5 rounded-[16px] border border-[#d2d2d7] text-[13px] resize-y dark:border-[#38383a]"
                    />
                  </div>
                </>
              )}

              {/* Per-Article SEO Overrides */}
              <div className="pt-3 border-t border-[#f0f0f3] space-y-3 dark:border-[#2c2c2e]">
                <div className="text-[12px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  {t(locale, 'webPageSeoToggle')}
                </div>
                {isIranPack ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                        {t(locale, 'webSeoTitleFa')}
                      </label>
                      <input
                        type="text"
                        value={postSeoTitleFa}
                        onChange={(e) => setPostSeoTitleFa(e.target.value)}
                        className="w-full h-9 px-3.5 rounded-full border border-[#d2d2d7] text-[12px] dark:border-[#38383a]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                        {t(locale, 'webSeoTitleEn')}
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={postSeoTitleEn}
                        onChange={(e) => setPostSeoTitleEn(e.target.value)}
                        className="w-full h-9 px-3.5 rounded-full border border-[#d2d2d7] text-[12px] dark:border-[#38383a]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                        {t(locale, 'webSeoDescFa')}
                      </label>
                      <textarea
                        rows={2}
                        value={postSeoDescFa}
                        onChange={(e) => setPostSeoDescFa(e.target.value)}
                        className="w-full p-2.5 rounded-[12px] border border-[#d2d2d7] text-[12px] resize-none dark:border-[#38383a]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                        {t(locale, 'webSeoDescEn')}
                      </label>
                      <textarea
                        rows={2}
                        dir="ltr"
                        value={postSeoDescEn}
                        onChange={(e) => setPostSeoDescEn(e.target.value)}
                        className="w-full p-2.5 rounded-[12px] border border-[#d2d2d7] text-[12px] resize-none dark:border-[#38383a]"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                        {t(locale, 'webSeoTitle')}
                      </label>
                      <input
                        type="text"
                        value={postSeoTitleEn}
                        onChange={(e) => {
                          setPostSeoTitleEn(e.target.value);
                          setPostSeoTitleFa(e.target.value);
                        }}
                        className="w-full h-9 px-3.5 rounded-full border border-[#d2d2d7] text-[12px] dark:border-[#38383a]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#6e6e73] mb-1 dark:text-[#a1a1a6]">
                        {t(locale, 'webSeoDesc')}
                      </label>
                      <textarea
                        rows={2}
                        value={postSeoDescEn}
                        onChange={(e) => {
                          setPostSeoDescEn(e.target.value);
                          setPostSeoDescFa(e.target.value);
                        }}
                        className="w-full p-2.5 rounded-[12px] border border-[#d2d2d7] text-[12px] resize-none dark:border-[#38383a]"
                      />
                    </div>
                  </div>
                )}
              </div>

              <label className="inline-flex items-center gap-2 text-[13px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={postPublished}
                  onChange={(e) => setPostPublished(e.target.checked)}
                  className="accent-[#0071e3]"
                />
                <span>{t(locale, 'webPostPublishedToggle')}</span>
              </label>
            </div>

            <div className="px-6 py-4 border-t border-[#f0f0f3] flex items-center justify-end gap-2 shrink-0 dark:border-[#2c2c2e]">
              <button
                type="button"
                onClick={() => setBlogModalOpen(false)}
                className="h-10 px-4 rounded-full border border-[#d2d2d7] text-[13px] dark:border-[#38383a]"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-10 px-5 rounded-full bg-[#0071e3] text-white text-[13px] font-medium"
              >
                {saving ? t(locale, 'saving') : t(locale, 'saveChanges')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
