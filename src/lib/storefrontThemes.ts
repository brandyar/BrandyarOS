import type {
  StoreButtonStyle,
  StoreSectionBlock,
  StoreSectionType,
  StoreThemeId,
} from '../types/os';

export interface StoreThemePreset {
  id: StoreThemeId;
  nameFa: string;
  nameEn: string;
  descFa: string;
  descEn: string;
  defaultAccent: string;
  defaultButtonStyle: StoreButtonStyle;
  canvasBg: string;
  surfaceBg: string;
  subtleSurfaceBg: string;
  textPrimary: string;
  textMuted: string;
  borderColor: string;
  cardRadiusClass: string;
  heroLayout: 'split' | 'editorial' | 'compact';
  productCardLayout: 'minimal' | 'retail' | 'b2b';
  defaultHeroImageKey: 'minimal' | 'retail' | 'b2b' | 'atelier' | 'artisan';
  isDark?: boolean;
}

export const STORE_THEMES: Record<StoreThemeId, StoreThemePreset> = {
  minimal_apple: {
    id: 'minimal_apple',
    nameFa: 'مینیمال مدرن',
    nameEn: 'Minimal Studio',
    descFa: 'فضای سفید معماری، تایپوگرافی دقیق و تمرکز خالص روی محصول و تجربه خرید بی‌حاشیه.',
    descEn: 'Architectural whitespace, crisp typography, and calm product-first merchandising.',
    defaultAccent: '#0071e3',
    defaultButtonStyle: 'pill',
    canvasBg: '#ffffff',
    surfaceBg: '#f5f5f7',
    subtleSurfaceBg: '#fbfbfd',
    textPrimary: '#1d1d1f',
    textMuted: '#6e6e73',
    borderColor: '#e5e5ea',
    cardRadiusClass: 'rounded-[20px]',
    heroLayout: 'split',
    productCardLayout: 'minimal',
    defaultHeroImageKey: 'minimal',
  },
  modern_retail: {
    id: 'modern_retail',
    nameFa: 'فروشگاهی ادیتوریال',
    nameEn: 'Editorial Retail',
    descFa: 'ویترین گرم و لوک‌بوکی با تصاویر عریض و کنتراست بالا مناسب برندهای خرده‌فروشی و سبک زندگی.',
    descEn: 'Warm editorial lookbook storefront with bold showcase photography for D2C brands.',
    defaultAccent: '#1c1917',
    defaultButtonStyle: 'rounded',
    canvasBg: '#faf9f7',
    surfaceBg: '#ffffff',
    subtleSurfaceBg: '#f3f1ed',
    textPrimary: '#1c1917',
    textMuted: '#57534e',
    borderColor: '#e7e5e4',
    cardRadiusClass: 'rounded-[14px]',
    heroLayout: 'editorial',
    productCardLayout: 'retail',
    defaultHeroImageKey: 'retail',
  },
  b2b_catalog: {
    id: 'b2b_catalog',
    nameFa: 'کاتالوگ عمده‌فروشی (B2B)',
    nameEn: 'B2B Supply Catalog',
    descFa: 'چیدمان فنی و سریع با نمایش کد SKU، موجودی دقیق انبار و ثبت سفارش عمده در چند ثانیه.',
    descEn: 'High-density commercial supply catalog highlighting SKUs, live stock, and rapid bulk ordering.',
    defaultAccent: '#0f172a',
    defaultButtonStyle: 'sharp',
    canvasBg: '#f8fafc',
    surfaceBg: '#ffffff',
    subtleSurfaceBg: '#f1f5f9',
    textPrimary: '#0f172a',
    textMuted: '#475569',
    borderColor: '#e2e8f0',
    cardRadiusClass: 'rounded-[10px]',
    heroLayout: 'compact',
    productCardLayout: 'b2b',
    defaultHeroImageKey: 'b2b',
  },
  luxury_atelier: {
    id: 'luxury_atelier',
    nameFa: 'آتلیه و لوکس (تیره)',
    nameEn: 'Luxury Atelier',
    descFa: 'پس‌زمینه مشکی آبسیدین با اکسنت طلایی گرم برای برندهای فشن، چرم، جواهر، دکوراسیون و کالاهای لوکس.',
    descEn: 'Obsidian dark canvas with warm brass accents tailored for fashion, fine leather, jewelry, and design studios.',
    defaultAccent: '#c9a24b',
    defaultButtonStyle: 'sharp',
    canvasBg: '#0d0d0f',
    surfaceBg: '#16161a',
    subtleSurfaceBg: '#1d1d22',
    textPrimary: '#f5f5f7',
    textMuted: '#a1a1aa',
    borderColor: '#2a2a32',
    cardRadiusClass: 'rounded-[12px]',
    heroLayout: 'editorial',
    productCardLayout: 'retail',
    defaultHeroImageKey: 'atelier',
    isDark: true,
  },
  organic_artisan: {
    id: 'organic_artisan',
    nameFa: 'ارگانیک و دست‌ساز',
    nameEn: 'Artisan & Organic',
    descFa: 'پالت گرم کتان و سبز زیتونی با حس طبیعی و صمیمی مناسب قهوه تخصصی، سرامیک، سلامت و محصولات هنری.',
    descEn: 'Warm linen and botanical sage palette crafted for specialty coffee, ceramics, wellness, and artisan brands.',
    defaultAccent: '#2f6f4e',
    defaultButtonStyle: 'pill',
    canvasBg: '#f6f3ec',
    surfaceBg: '#ffffff',
    subtleSurfaceBg: '#ede8dc',
    textPrimary: '#24211c',
    textMuted: '#686054',
    borderColor: '#dfd8c8',
    cardRadiusClass: 'rounded-[22px]',
    heroLayout: 'split',
    productCardLayout: 'minimal',
    defaultHeroImageKey: 'artisan',
  },
};

export const STORE_THEME_LIST: StoreThemePreset[] = [
  STORE_THEMES.minimal_apple,
  STORE_THEMES.modern_retail,
  STORE_THEMES.b2b_catalog,
  STORE_THEMES.luxury_atelier,
  STORE_THEMES.organic_artisan,
];

export interface SectionBlockDefinition {
  type: StoreSectionType;
  labelFa: string;
  labelEn: string;
  descFa: string;
  descEn: string;
  createDefaultSettings: (brandFa: string, brandEn: string) => Record<string, unknown>;
}

export const SECTION_BLOCK_REGISTRY: Record<StoreSectionType, SectionBlockDefinition> = {
  hero: {
    type: 'hero',
    labelFa: 'بنر اصلی (Hero)',
    labelEn: 'Hero Showcase',
    descFa: 'تیتر اصلی، زیرعنوان، دکمه اقدام و تصویر شاخص بالای صفحه.',
    descEn: 'Primary headline, subcopy, CTA button, and editorial showcase image.',
    createDefaultSettings: (brandFa, brandEn) => ({
      headlineFa: `خرید مستقیم و مطمئن از ${brandFa}`,
      headlineEn: `Direct Commerce from ${brandEn}`,
      subtitleFa: 'موجودی به‌روز انبار، قیمت‌گذاری شفاف و پیگیری لحظه‌ای سفارش در پرتال اختصاصی مشتریان.',
      subtitleEn: 'Live warehouse availability, transparent pricing, and real-time tracking in your customer portal.',
      ctaLabelFa: 'مشاهده محصولات',
      ctaLabelEn: 'Browse Catalog',
      imageUrl: '',
    }),
  },
  categories: {
    type: 'categories',
    labelFa: 'دسته‌بندی کالاها',
    labelEn: 'Category Grid',
    descFa: 'نمایش دسته‌بندی‌های فعال انبار برای فیلتر سریع محصولات.',
    descEn: 'Displays active inventory categories for instant catalog filtering.',
    createDefaultSettings: () => ({
      titleFa: 'دسته‌بندی‌های فروشگاه',
      titleEn: 'Shop by Category',
    }),
  },
  featured_products: {
    type: 'featured_products',
    labelFa: 'ویترین محصولات',
    labelEn: 'Product Catalog',
    descFa: 'شبکه کامل محصولات منتشرشده با جستجو، انتخاب تنوع و افزودن به سبد خرید.',
    descEn: 'Interactive grid of published products with live search, variants, and add-to-cart.',
    createDefaultSettings: () => ({
      titleFa: 'محصولات و خدمات',
      titleEn: 'Catalog & Offerings',
      subtitleFa: 'موجودی و قیمت‌ها به‌صورت مستقیم از انبار و سیستم فروش به‌روزرسانی می‌شوند.',
      subtitleEn: 'Prices and stock levels sync live with inventory and sales orders.',
      showFeaturedFirst: true,
    }),
  },
  promo_strip: {
    type: 'promo_strip',
    labelFa: 'نوار اطلاع‌رسانی / پیشنهاد',
    labelEn: 'Promotional Highlight',
    descFa: 'بنر متنی متمرکز برای معرفی شرایط ارسال، تخفیف همکاری یا کمپین فصلی.',
    descEn: 'Focused editorial strip for shipping terms, wholesale offers, or seasonal highlights.',
    createDefaultSettings: () => ({
      titleFa: 'ارسال سریع سفارش‌های شرکتی و صدور فاکتور رسمی',
      titleEn: 'Fast Dispatch & Official Invoicing on Every Order',
      bodyFa: 'پس از ثبت سفارش، لینک پرتال اختصاصی برای پیگیری ارسال و دانلود فاکتور در اختیار شما قرار می‌گیرد.',
      bodyEn: 'Every order generates a dedicated customer portal link for live status tracking and official invoice downloads.',
      ctaLabelFa: 'ثبت سفارش آنلاین',
      ctaLabelEn: 'Start Shopping',
    }),
  },
  trust_badges: {
    type: 'trust_badges',
    labelFa: 'مزایا و اعتماد مشتری',
    labelEn: 'Trust & Guarantees',
    descFa: 'سه ستون کلیدی برای نمایش ضمانت اصالت، ارسال سریع و پشتیبانی.',
    descEn: 'Three concise pillars highlighting fulfillment speed, warranty, and direct support.',
    createDefaultSettings: () => ({
      titleFa: 'چرا خرید مستقیم از ما؟',
      titleEn: 'Why Order Direct',
      items: [
        {
          titleFa: 'موجودی واقعی انبار',
          titleEn: 'Live Warehouse Stock',
          descFa: 'تأیید آنی موجودی کالا و رزرو خودکار هنگام ثبت سفارش.',
          descEn: 'Real-time stock availability and immediate order reservation.',
        },
        {
          titleFa: 'پرتال اختصاصی مشتری',
          titleEn: 'Dedicated Customer Portal',
          descFa: 'دسترسی مستقیم به وضعیت سفارش، فاکتور رسمی و قراردادها.',
          descEn: 'Track order status, download invoices, and review quotes anytime.',
        },
        {
          titleFa: 'پشتیبانی مستقیم تیم فروش',
          titleEn: 'Direct Account Support',
          descFa: 'پاسخ‌گویی سریع برای سفارش‌های تکی و تأمین سازمانی.',
          descEn: 'Responsive assistance for both single orders and enterprise supply.',
        },
      ],
    }),
  },
  testimonials: {
    type: 'testimonials',
    labelFa: 'نظرات مشتریان',
    labelEn: 'Customer Stories',
    descFa: 'نقل‌قول‌های واقعی مشتریان سازمانی و خریداران برای افزایش اعتماد.',
    descEn: 'Attributable customer quotes that build purchasing confidence.',
    createDefaultSettings: () => ({
      titleFa: 'تجربه مشتریان ما',
      titleEn: 'Trusted by Our Clients',
      items: [
        {
          quoteFa: 'شفافیت موجودی و امکان پیگیری فاکتورها از پرتال مشتری باعث شد کل فرایند تأمین ما نصف زمان قبل انجام شود.',
          quoteEn: 'Live stock visibility and direct invoice access cut our procurement turnaround time in half.',
          authorFa: 'آرش کاظمی',
          authorEn: 'Arash Kazemi',
          roleFa: 'مدیر تأمین · فناوری سپهر نوین',
          roleEn: 'Head of Operations · Sepehr Novin Tech',
        },
        {
          quoteFa: 'ثبت سفارش آنلاین و هماهنگی خودکار با تیم انبار تجربه خرید بسیار دقیق و حرفه‌ای ایجاد کرده است.',
          quoteEn: 'Seamless online ordering synced straight to warehouse dispatch makes reordering effortless.',
          authorFa: 'نگین رضایی',
          authorEn: 'Negin Rezaei',
          roleFa: 'مدیر خرید · گروه تجاری پارس',
          roleEn: 'Procurement Lead · Pars Commerce Group',
        },
      ],
    }),
  },
  faq: {
    type: 'faq',
    labelFa: 'سوالات متداول',
    labelEn: 'FAQ Accordion',
    descFa: 'پاسخ به پرسش‌های پرتکرار درباره ارسال، فاکتور و تسویه.',
    descEn: 'Collapsible answers to common ordering, delivery, and invoicing questions.',
    createDefaultSettings: () => ({
      titleFa: 'پرسش‌های متداول',
      titleEn: 'Frequently Asked Questions',
      items: [
        {
          qFa: 'پس از ثبت سفارش چگونه وضعیت آن را پیگیری کنم؟',
          qEn: 'How do I track my order after checkout?',
          aFa: 'بلافاصله پس از ثبت سفارش، لینک اختصاصی پرتال مشتری نمایش داده می‌شود که وضعیت سفارش و فاکتورها در آن به‌روزرسانی می‌شود.',
          aEn: 'Immediately after checkout you receive a private Customer Portal link showing real-time order progress and invoices.',
        },
        {
          qFa: 'آیا امکان صدور فاکتور رسمی و پرداخت در محل یا حواله وجود دارد؟',
          qEn: 'Do you support official invoices and invoice/bank transfer settlement?',
          aFa: 'بله، تمامی سفارش‌ها با فاکتور استاندارد ثبت شده و امکان تسویه نقدی، حواله بانکی یا پرداخت در محل فراهم است.',
          aEn: 'Yes, every order generates an official invoice with flexible bank transfer or cash-on-delivery settlement.',
        },
      ],
    }),
  },
  rich_text: {
    type: 'rich_text',
    labelFa: 'معرفی و متن آزاد',
    labelEn: 'Brand Story / Text',
    descFa: 'بخش متنی تمیز برای معرفی برند، شرایط همکاری یا توضیحات تکمیلی.',
    descEn: 'Clean editorial text block for brand story, policies, or custom notes.',
    createDefaultSettings: (brandFa, brandEn) => ({
      titleFa: `درباره ${brandFa}`,
      titleEn: `About ${brandEn}`,
      bodyFa: 'ما با ترکیب مدیریت دقیق موجودی، کنترل کیفیت و خدمات پس از فروش شفاف، تجربه‌ای مطمئن برای خریدهای فردی و سازمانی فراهم می‌کنیم.',
      bodyEn: 'We combine disciplined inventory management, curated quality, and transparent after-sales service for both direct and commercial buyers.',
    }),
  },
  lead_form: {
    type: 'lead_form',
    labelFa: 'فرم جذب سرنخ CRM',
    labelEn: 'CRM Lead Capture Form',
    descFa: 'درج مستقیم فرم ثبت درخواست مشاوره، استعلام قیمت یا کمپین متصل به CRM.',
    descEn: 'Embed a live CRM lead capture or inquiry form directly on any store or campaign page.',
    createDefaultSettings: (brandFa, brandEn) => ({
      formSlug: '',
      titleFa: `درخواست مشاوره و استعلام از ${brandFa}`,
      titleEn: `Request a Consultation from ${brandEn}`,
      subtitleFa: 'اطلاعات خود را ثبت کنید تا تیم فروش در کوتاه‌ترین زمان با شما تماس بگیرد.',
      subtitleEn: 'Share your contact details and our sales team will reach out promptly.',
      submitLabelFa: 'ثبت درخواست',
      submitLabelEn: 'Submit Inquiry',
    }),
  },
  blog_posts: {
    type: 'blog_posts',
    labelFa: 'مقالات و مجله برند',
    labelEn: 'Journal & Articles',
    descFa: 'نمایش آخرین مقالات منتشرشده فروشگاه با خوانشگر اختصاصی و سئو کامل برای جذب ترافیک ارگانیک.',
    descEn: 'Showcase published brand articles with built-in reader view and structured BlogPosting SEO.',
    createDefaultSettings: (brandFa, brandEn) => ({
      titleFa: `مجله و راهنمای خرید ${brandFa}`,
      titleEn: `${brandEn} Journal & Guides`,
      subtitleFa: 'جدیدترین مقالات تخصصی، راهنمای انتخاب محصول و اخبار برند.',
      subtitleEn: 'Product guides, behind-the-scenes stories, and brand updates.',
      maxItems: 3,
    }),
  },
};

export const SECTION_BLOCK_LIST: SectionBlockDefinition[] = [
  SECTION_BLOCK_REGISTRY.hero,
  SECTION_BLOCK_REGISTRY.categories,
  SECTION_BLOCK_REGISTRY.featured_products,
  SECTION_BLOCK_REGISTRY.blog_posts,
  SECTION_BLOCK_REGISTRY.trust_badges,
  SECTION_BLOCK_REGISTRY.promo_strip,
  SECTION_BLOCK_REGISTRY.testimonials,
  SECTION_BLOCK_REGISTRY.faq,
  SECTION_BLOCK_REGISTRY.rich_text,
  SECTION_BLOCK_REGISTRY.lead_form,
];

export function createDefaultHomeSections(
  brandFa: string,
  brandEn: string,
): StoreSectionBlock[] {
  return [
    {
      id: 'sec_hero',
      type: 'hero',
      visible: true,
      settings: SECTION_BLOCK_REGISTRY.hero.createDefaultSettings(brandFa, brandEn),
    },
    {
      id: 'sec_categories',
      type: 'categories',
      visible: true,
      settings: SECTION_BLOCK_REGISTRY.categories.createDefaultSettings(brandFa, brandEn),
    },
    {
      id: 'sec_products',
      type: 'featured_products',
      visible: true,
      settings: SECTION_BLOCK_REGISTRY.featured_products.createDefaultSettings(brandFa, brandEn),
    },
    {
      id: 'sec_trust',
      type: 'trust_badges',
      visible: true,
      settings: SECTION_BLOCK_REGISTRY.trust_badges.createDefaultSettings(brandFa, brandEn),
    },
    {
      id: 'sec_faq',
      type: 'faq',
      visible: true,
      settings: SECTION_BLOCK_REGISTRY.faq.createDefaultSettings(brandFa, brandEn),
    },
  ];
}

export function createStarterPageSections(
  preset: 'about' | 'contact' | 'landing' | 'terms',
  brandFa: string,
  brandEn: string,
): StoreSectionBlock[] {
  if (preset === 'contact') {
    return [
      {
        id: 'sec_lead_contact',
        type: 'lead_form',
        visible: true,
        settings: SECTION_BLOCK_REGISTRY.lead_form.createDefaultSettings(brandFa, brandEn),
      },
      {
        id: 'sec_faq_contact',
        type: 'faq',
        visible: true,
        settings: SECTION_BLOCK_REGISTRY.faq.createDefaultSettings(brandFa, brandEn),
      },
    ];
  }
  if (preset === 'landing') {
    return [
      {
        id: 'sec_hero_landing',
        type: 'hero',
        visible: true,
        settings: SECTION_BLOCK_REGISTRY.hero.createDefaultSettings(brandFa, brandEn),
      },
      {
        id: 'sec_trust_landing',
        type: 'trust_badges',
        visible: true,
        settings: SECTION_BLOCK_REGISTRY.trust_badges.createDefaultSettings(brandFa, brandEn),
      },
      {
        id: 'sec_lead_landing',
        type: 'lead_form',
        visible: true,
        settings: SECTION_BLOCK_REGISTRY.lead_form.createDefaultSettings(brandFa, brandEn),
      },
    ];
  }
  if (preset === 'terms') {
    return [
      {
        id: 'sec_terms_text',
        type: 'rich_text',
        visible: true,
        settings: {
          titleFa: 'قوانین ارسال، مرجوعی و صدور فاکتور',
          titleEn: 'Shipping, Returns & Invoicing Terms',
          bodyFa:
            'تمامی سفارش‌های ثبت‌شده پس از تأیید موجودی انبار و تسویه فاکتور آماده ارسال می‌شوند. امکان پیگیری لحظه‌ای وضعیت سفارش و دریافت فاکتور رسمی در پرتال اختصاصی مشتری فراهم است.',
          bodyEn:
            'All confirmed orders are fulfilled directly from warehouse inventory. Live order tracking and official invoices remain accessible anytime inside your dedicated Customer Portal.',
        },
      },
    ];
  }
  return [
    {
      id: 'sec_about_story',
      type: 'rich_text',
      visible: true,
      settings: SECTION_BLOCK_REGISTRY.rich_text.createDefaultSettings(brandFa, brandEn),
    },
    {
      id: 'sec_about_trust',
      type: 'trust_badges',
      visible: true,
      settings: SECTION_BLOCK_REGISTRY.trust_badges.createDefaultSettings(brandFa, brandEn),
    },
    {
      id: 'sec_about_testimonials',
      type: 'testimonials',
      visible: true,
      settings: SECTION_BLOCK_REGISTRY.testimonials.createDefaultSettings(brandFa, brandEn),
    },
  ];
}

export function getButtonRadiusClass(style: StoreButtonStyle): string {
  if (style === 'sharp') return 'rounded-[8px]';
  if (style === 'rounded') return 'rounded-[12px]';
  return 'rounded-full';
}

export function sanitizeSafeUrl(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/')) {
    return trimmed.startsWith('//') ? undefined : trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}
