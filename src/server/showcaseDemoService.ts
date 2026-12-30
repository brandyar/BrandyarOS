import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  activities,
  automations,
  campaigns,
  catalogItems,
  contractMilestones,
  contracts,
  creditNotes,
  crmDeals,
  customerPortalTokens,
  employees,
  fileFolders,
  financeExpenses,
  financeQuotes,
  hrCompensationPlans,
  hrCustomRoles,
  hrDepartments,
  hrLeaveRequests,
  hrPayslips,
  hrSalaryAdvances,
  invoicePayments,
  invoices,
  journalEntries,
  journalLines,
  ledgerAccounts,
  marketingLeadForms,
  organizations,
  parties,
  partyNotes,
  productCategories,
  productVariants,
  projects,
  projectSubtasks,
  projectTaskComments,
  projectTasks,
  purchaseOrders,
  recurringInvoices,
  salesOrders,
  stockMovements,
  storeBlogPosts,
  storeConfigs,
  storePages,
  storeProductReviews,
  taxComplianceProfiles,
  timeEntries,
  treasuryAccounts,
  treasuryChecks,
  treasuryTransactions,
  vendorBillPayments,
  vendorBills,
  warehouseStocks,
  warehouses,
  workflowRuns,
  workspaceFiles,
  workspaceModules,
  workspaces,
  workspaceTasks,
  type StoredSectionBlock,
  type StoredShippingMethod,
} from '../db/schema.ts';
import { createInitialWorkspaceState, DEFAULT_LEDGER_ACCOUNTS } from '../data/seed.ts';
import { getCountryProfile } from '../lib/countries.ts';

export type ShowcaseLocale = 'fa' | 'en' | 'it';

export interface ShowcaseSeedSummary {
  organizationId: string;
  workspaceId: string;
  locale: ShowcaseLocale;
  brandName: string;
  storeSlug: string;
  counts: {
    parties: number;
    deals: number;
    products: number;
    variants: number;
    warehouses: number;
    purchaseOrders: number;
    orders: number;
    quotes: number;
    invoices: number;
    expenses: number;
    treasuryAccounts: number;
    treasuryChecks: number;
    projects: number;
    tasks: number;
    contracts: number;
    employees: number;
    payslips: number;
    campaigns: number;
    blogPosts: number;
    reviews: number;
    activities: number;
  };
}

function uid(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 86_400_000);
}

function daysFromNow(days: number): Date {
  return new Date(Date.now() + days * 86_400_000);
}

function toCents(usd: number): number {
  return Math.round(usd * 100);
}

interface LocalizedPack {
  locale: ShowcaseLocale;
  countryCode: 'IR' | 'US' | 'IT';
  brandFa: string;
  brandEn: string;
  taglineFa: string;
  taglineEn: string;
  announcementFa: string;
  announcementEn: string;
  addressFa: string;
  addressEn: string;
  phone: string;
  email: string;
  taxId: string;
  banks: { main: string; pos: string; cash: string; mainLabel: string; posLabel: string; cashLabel: string };
  parties: Array<{
    nameFa: string;
    nameEn: string;
    contactFa: string;
    contactEn: string;
    email: string;
    phone: string;
    cityFa: string;
    cityEn: string;
    roles: string[];
    source: string;
    leadScore: number;
    taxId: string;
  }>;
  categories: Array<{ nameFa: string; nameEn: string; slug: string }>;
  catalog: Array<{
    sku: string;
    categoryIdx: number;
    nameFa: string;
    nameEn: string;
    itemType: 'physical' | 'service';
    priceUsd: number;
    costUsd: number;
    trackInventory: boolean;
    reorderPoint: number;
    stockBase: number;
    isFeatured: boolean;
    descFa: string;
    descEn: string;
    variants?: Array<{
      skuSuffix: string;
      nameFa: string;
      nameEn: string;
      attrs: Record<string, string>;
      priceDeltaUsd: number;
      costUsd: number;
      stock: number;
    }>;
  }>;
  warehouses: Array<{ code: string; nameFa: string; nameEn: string; cityFa: string; cityEn: string; address: string }>;
  deals: Array<{ titleFa: string; titleEn: string; stage: string; valueUsd: number; probability: number; closeInDays: number; partyIdx: number; ownerIdx: number }>;
  projects: Array<{ titleFa: string; titleEn: string; description: string; status: string; partyIdx: number; hourlyUsd: number }>;
  contracts: Array<{ title: string; status: string; billingCycle: string; totalUsd: number; partyIdx: number; projectIdx: number; startDaysAgo: number; endDaysAhead: number }>;
  departments: Array<{ code: string; nameFa: string; nameEn: string }>;
  employees: Array<{ nameFa: string; nameEn: string; roleFa: string; roleEn: string; deptIdx: number; email: string; phone: string; compType: 'fixed' | 'fixed_plus_commission'; baseUsd: number; salesUsd: number }>;
  campaigns: Array<{ nameFa: string; nameEn: string; channelFa: string; channelEn: string; audienceFa: string; audienceEn: string; sent: number; convBps: number; status: string }>;
  expenses: Array<{ vendor: string; desc: string; accountCode: string; usd: number; status: string; daysAgo: number }>;
  blogPosts: Array<{ slug: string; titleFa: string; titleEn: string; excerptFa: string; excerptEn: string; bodyFa: string; bodyEn: string; catFa: string; catEn: string; author: string }>;
  reviews: Array<{ itemIdx: number; author: string; rating: number; title: string; comment: string; status: 'approved' | 'pending' }>;
  noteLines: string[];
  taskTitles: string[];
  subtaskTitles: string[];
  timeDescs: string[];
  milestoneTitles: string[];
  folderNames: string[];
  fileNames: string[];
  periodLabels: [string, string];
  shipping: StoredShippingMethod[];
  leadFormTitles: Array<{ titleFa: string; titleEn: string; desc: string }>;
  heroHeadlineFa: string;
  heroHeadlineEn: string;
  heroSubtitleFa: string;
  heroSubtitleEn: string;
  heroCtaFa: string;
  heroCtaEn: string;
  testimonials: Array<{ name: string; role: string; quote: string }>;
  faqs: Array<{ q: string; a: string }>;
  activitiesSeed: Array<{ event: string; entityType: string; summaryFa: string; summaryEn: string; actorFa: string; actorEn: string; daysAgo: number }>;
}

function getShowcasePack(locale: ShowcaseLocale): LocalizedPack {
  if (locale === 'fa') {
    return {
      locale: 'fa',
      countryCode: 'IR',
      brandFa: 'آریا سیستم هوشمند',
      brandEn: 'Aria Smart Systems',
      taglineFa: 'تأمین، فروش و اجرای تخصصی سیستم‌های شبکه، دوربین مداربسته و هوشمندسازی',
      taglineEn: 'Smart security, networking hardware & turnkey installation',
      announcementFa: 'ارسال رایگان سفارش‌های بالای ۵ میلیون تومان · امکان صدور فاکتور رسمی و تسویه چکی',
      announcementEn: 'Fast nationwide dispatch & official B2B invoicing',
      addressFa: 'تهران، خیابان مطهری، پلاک ۱۴۲، طبقه ۴',
      addressEn: 'Tehran, Motahhari St, No. 142',
      phone: '021-88442210',
      email: 'sales@ariasystems.ir',
      taxId: '14008912345',
      banks: {
        main: 'بانک ملت',
        pos: 'بانک سامان',
        cash: 'صندوق مرکزی',
        mainLabel: 'حساب جاری اصلی (ملت)',
        posLabel: 'حساب درگاه و کارتخوان (سامان)',
        cashLabel: 'صندوق نقدی و تنخواه دفتر',
      },
      parties: [
        { nameFa: 'گروه ساختمانی سپهر سازان', nameEn: 'Sepehr Construction Group', contactFa: 'مهندس رضا کریمی', contactEn: 'Reza Karimi', email: 'procurement@sepehrsazan.ir', phone: '09121104421', cityFa: 'تهران', cityEn: 'Tehran', roles: ['customer'], source: 'referral', leadScore: 92, taxId: '14001234561' },
        { nameFa: 'فروشگاه‌های زنجیره‌ای افق طلایی', nameEn: 'Golden Horizon Retail', contactFa: 'خانم مریم احمدی', contactEn: 'Maryam Ahmadi', email: 'it@ofoghtalaei.ir', phone: '09123348902', cityFa: 'اصفهان', cityEn: 'Isfahan', roles: ['customer'], source: 'inbound', leadScore: 88, taxId: '14002234562' },
        { nameFa: 'کلینیک تخصصی پارسیان', nameEn: 'Parsian Medical Clinic', contactFa: 'دکتر حمید نوری', contactEn: 'Hamid Nouri', email: 'ops@parsianclinic.ir', phone: '09171189032', cityFa: 'شیراز', cityEn: 'Shiraz', roles: ['customer'], source: 'website', leadScore: 84, taxId: '14003334563' },
        { nameFa: 'شرکت بازرگانی نوین تک', nameEn: 'Novin Tech Trading', contactFa: 'آقای امیرحسین مرادی', contactEn: 'Amir Moradi', email: 'orders@novintech.ir', phone: '09125567890', cityFa: 'تهران', cityEn: 'Tehran', roles: ['customer', 'vendor'], source: 'partner', leadScore: 95, taxId: '14004434564' },
        { nameFa: 'هتل بوتیک کاروانسرا', nameEn: 'Caravanserai Boutique Hotel', contactFa: 'آقای سعید جعفری', contactEn: 'Saeed Jafari', email: 'manager@caravanseraihotel.ir', phone: '09131145566', cityFa: 'یزد', cityEn: 'Yazd', roles: ['customer'], source: 'campaign', leadScore: 79, taxId: '14005534565' },
        { nameFa: 'مجتمع صنعتی کاسپین', nameEn: 'Caspian Industrial Complex', contactFa: 'مهندس مهدی طاهری', contactEn: 'Mehdi Taheri', email: 'eng@caspianind.ir', phone: '09112203344', cityFa: 'رشت', cityEn: 'Rasht', roles: ['customer'], source: 'outbound', leadScore: 86, taxId: '14006634566' },
        { nameFa: 'آکادمی زبان رادین', nameEn: 'Radin Language Academy', contactFa: 'خانم نگار شریفی', contactEn: 'Negar Sharifi', email: 'admin@radinacademy.ir', phone: '09127789012', cityFa: 'کرج', cityEn: 'Karaj', roles: ['customer'], source: 'inbound', leadScore: 74, taxId: '14007734567' },
        { nameFa: 'کافه‌رستوران باغ فردوس', nameEn: 'Bagh Ferdows Bistro', contactFa: 'آقای پویا حسینی', contactEn: 'Pouya Hosseini', email: 'info@baghferdows.ir', phone: '09129012345', cityFa: 'تهران', cityEn: 'Tehran', roles: ['lead'], source: 'instagram', leadScore: 66, taxId: '' },
        { nameFa: 'دفتر معماری خط سفید', nameEn: 'White Line Architecture', contactFa: 'مهندس سارا رضایی', contactEn: 'Sara Rezaei', email: 'studio@whitelinestudio.ir', phone: '09124455667', cityFa: 'مشهد', cityEn: 'Mashhad', roles: ['lead'], source: 'website', leadScore: 81, taxId: '' },
        { nameFa: 'شرکت حمل‌ونقل فرابر شرق', nameEn: 'Farabar East Logistics', contactFa: 'آقای کیوان صادقی', contactEn: 'Keyvan Sadeghi', email: 'it@farabareast.ir', phone: '09151123456', cityFa: 'مشهد', cityEn: 'Mashhad', roles: ['lead'], source: 'referral', leadScore: 71, taxId: '' },
        { nameFa: 'تأمین‌کننده پارس کابل', nameEn: 'Pars Cable Supply', contactFa: 'آقای فرهاد بهرامی', contactEn: 'Farhad Bahrami', email: 'sales@parscable.ir', phone: '02166701122', cityFa: 'تهران', cityEn: 'Tehran', roles: ['vendor'], source: 'direct', leadScore: 90, taxId: '14008834568' },
        { nameFa: 'واردکنندگان آلتون اپتیک', nameEn: 'Alton Optics Importers', contactFa: 'خانم زهرا کاظمی', contactEn: 'Zahra Kazemi', email: 'supply@altonoptics.ir', phone: '02188990011', cityFa: 'تهران', cityEn: 'Tehran', roles: ['vendor'], source: 'direct', leadScore: 93, taxId: '14009934569' },
        { nameFa: 'پخش تجهیزات تبریز نت', nameEn: 'TabrizNet Distribution', contactFa: 'آقای بابک علیزاده', contactEn: 'Babak Alizadeh', email: 'b2b@tabriznet.ir', phone: '09143312244', cityFa: 'تبریز', cityEn: 'Tabriz', roles: ['customer', 'vendor'], source: 'partner', leadScore: 83, taxId: '14001034570' },
        { nameFa: 'برج اداری ونک پلاس', nameEn: 'Vanak Plus Tower', contactFa: 'آقای نیما یوسفی', contactEn: 'Nima Yousefi', email: 'facility@vanakplus.ir', phone: '09128891122', cityFa: 'تهران', cityEn: 'Tehran', roles: ['customer'], source: 'referral', leadScore: 89, taxId: '14001134571' },
      ],
      categories: [
        { nameFa: 'دوربین و نظارت تصویری', nameEn: 'Security Cameras', slug: 'cameras' },
        { nameFa: 'تجهیزات شبکه و وای‌فای', nameEn: 'Networking & Wi-Fi', slug: 'networking' },
        { nameFa: 'خانه هوشمند و کنترل تردد', nameEn: 'Smart Home & Access', slug: 'smart-home' },
        { nameFa: 'خدمات نصب و پشتیبانی', nameEn: 'Installation & Support', slug: 'services' },
      ],
      catalog: [
        {
          sku: 'CAM-4K-PRO',
          categoryIdx: 0,
          nameFa: 'دوربین تحت شبکه 4K هوشمند پرو',
          nameEn: '4K Smart IP Camera Pro',
          itemType: 'physical',
          priceUsd: 165,
          costUsd: 102,
          trackInventory: true,
          reorderPoint: 12,
          stockBase: 48,
          isFeatured: true,
          descFa: 'مجهز به دید در شب رنگی، تشخیص حرکت هوشمند و بدنه ضدآب IP67.',
          descEn: 'Color night vision, AI motion detection, IP67 weatherproof housing.',
          variants: [
            { skuSuffix: 'WHT-28', nameFa: 'سفید · لنز ۲.۸ میلی‌متر', nameEn: 'White · 2.8mm', attrs: { رنگ: 'سفید', لنز: '2.8mm' }, priceDeltaUsd: 0, costUsd: 102, stock: 24 },
            { skuSuffix: 'BLK-28', nameFa: 'مشکی · لنز ۲.۸ میلی‌متر', nameEn: 'Black · 2.8mm', attrs: { رنگ: 'مشکی', لنز: '2.8mm' }, priceDeltaUsd: 10, costUsd: 106, stock: 16 },
            { skuSuffix: 'BLK-40', nameFa: 'مشکی · لنز ۴ میلی‌متر', nameEn: 'Black · 4.0mm', attrs: { رنگ: 'مشکی', لنز: '4.0mm' }, priceDeltaUsd: 18, costUsd: 112, stock: 8 },
          ],
        },
        {
          sku: 'NVR-16CH',
          categoryIdx: 0,
          nameFa: 'دستگاه ضبط NVR شانزده کانال PoE',
          nameEn: '16-Ch PoE NVR Recorder',
          itemType: 'physical',
          priceUsd: 340,
          costUsd: 215,
          trackInventory: true,
          reorderPoint: 6,
          stockBase: 19,
          isFeatured: true,
          descFa: 'پشتیبانی از ۲ هارد تا ۱۶ ترابایت و خروجی تصویر 4K همزمان.',
          descEn: 'Dual HDD bays up to 16TB with 4K HDMI output.',
        },
        {
          sku: 'SW-24POE',
          categoryIdx: 1,
          nameFa: 'سوییچ مدیریتی ۲۴ پورت PoE+ گیگابیت',
          nameEn: '24-Port Gigabit PoE+ Switch',
          itemType: 'physical',
          priceUsd: 290,
          costUsd: 185,
          trackInventory: true,
          reorderPoint: 8,
          stockBase: 14,
          isFeatured: true,
          descFa: 'توان خروجی ۳۷۰ وات مناسب پروژه‌های دوربین و اکسس‌پوینت سازمانی.',
          descEn: '370W PoE budget built for enterprise cameras and APs.',
        },
        {
          sku: 'AP-WIFI6',
          categoryIdx: 1,
          nameFa: 'اکسس‌پوینت سقفی Wi-Fi 6 سازمانی',
          nameEn: 'Enterprise Ceiling Wi-Fi 6 AP',
          itemType: 'physical',
          priceUsd: 138,
          costUsd: 88,
          trackInventory: true,
          reorderPoint: 15,
          stockBase: 9,
          isFeatured: true,
          descFa: 'پشتیبانی از ۱۵۰ کاربر همزمان با مدیریت مرکزی ابری.',
          descEn: 'Up to 150 concurrent clients with cloud management.',
          variants: [
            { skuSuffix: 'STD', nameFa: 'استاندارد AX3000', nameEn: 'AX3000 Standard', attrs: { مدل: 'AX3000' }, priceDeltaUsd: 0, costUsd: 88, stock: 6 },
            { skuSuffix: 'PRO', nameFa: 'پرو AX5400', nameEn: 'AX5400 Pro', attrs: { مدل: 'AX5400' }, priceDeltaUsd: 42, costUsd: 112, stock: 3 },
          ],
        },
        {
          sku: 'LOCK-BIO',
          categoryIdx: 2,
          nameFa: 'قفل هوشمند اثر انگشت و کارتی اداری',
          nameEn: 'Smart Biometric Door Lock',
          itemType: 'physical',
          priceUsd: 210,
          costUsd: 128,
          trackInventory: true,
          reorderPoint: 10,
          stockBase: 26,
          isFeatured: true,
          descFa: 'بازگشایی با اثر انگشت، کارت RFID، رمز و اپلیکیشن موبایل.',
          descEn: 'Fingerprint, RFID, PIN & mobile app unlock.',
          variants: [
            { skuSuffix: 'SLV', nameFa: 'نقره‌ای مات', nameEn: 'Matte Silver', attrs: { رنگ: 'نقره‌ای' }, priceDeltaUsd: 0, costUsd: 128, stock: 12 },
            { skuSuffix: 'OBS', nameFa: 'مشکی آبسیدین', nameEn: 'Obsidian Black', attrs: { رنگ: 'مشکی' }, priceDeltaUsd: 12, costUsd: 134, stock: 14 },
          ],
        },
        {
          sku: 'HUB-ZIG',
          categoryIdx: 2,
          nameFa: 'هاب مرکزی هوشمندسازی Zigbee و Matter',
          nameEn: 'Smart Home Hub (Zigbee / Matter)',
          itemType: 'physical',
          priceUsd: 92,
          costUsd: 54,
          trackInventory: true,
          reorderPoint: 10,
          stockBase: 32,
          isFeatured: false,
          descFa: 'کنترل یکپارچه روشنایی، سنسورها و دما حتی در زمان قطع اینترنت.',
          descEn: 'Local-first lighting, sensor & climate automation.',
        },
        {
          sku: 'RACK-12U',
          categoryIdx: 1,
          nameFa: 'رک دیواری ۱۲ یونیت درب شیشه‌ای',
          nameEn: '12U Glass-Door Wall Rack',
          itemType: 'physical',
          priceUsd: 125,
          costUsd: 78,
          trackInventory: true,
          reorderPoint: 5,
          stockBase: 4,
          isFeatured: false,
          descFa: 'همراه با فن خنک‌کننده و پاور ماژول ۸ پورت.',
          descEn: 'Includes cooling fan and 8-port PDU strip.',
        },
        {
          sku: 'CBL-CAT6',
          categoryIdx: 1,
          nameFa: 'کابل شبکه تمام مس Cat6 (حلقه ۳۰۵ متر)',
          nameEn: 'Pure Copper Cat6 Box (305m)',
          itemType: 'physical',
          priceUsd: 148,
          costUsd: 104,
          trackInventory: true,
          reorderPoint: 10,
          stockBase: 22,
          isFeatured: false,
          descFa: 'مناسب کابل‌کشی زیرساخت اداری و مسیرهای طولانی PoE.',
          descEn: 'Certified pure copper cabling for PoE deployments.',
        },
        {
          sku: 'SRV-INST-CAM',
          categoryIdx: 3,
          nameFa: 'پکیج نصب و راه‌اندازی کامل (هر نود)',
          nameEn: 'Turnkey Node Installation Service',
          itemType: 'service',
          priceUsd: 65,
          costUsd: 20,
          trackInventory: false,
          reorderPoint: 0,
          stockBase: 0,
          isFeatured: true,
          descFa: 'شامل داکت‌کشی، سوکت‌زنی، تست فلوک و تنظیم دسترسی موبایل.',
          descEn: 'Cabling, termination, testing & mobile app setup.',
        },
        {
          sku: 'SRV-AUDIT',
          categoryIdx: 3,
          nameFa: 'طراحی و مشاوره زیرساخت شبکه و امنیت',
          nameEn: 'Infrastructure Audit & Blueprint',
          itemType: 'service',
          priceUsd: 280,
          costUsd: 80,
          trackInventory: false,
          reorderPoint: 0,
          stockBase: 0,
          isFeatured: false,
          descFa: 'بازدید حضوری، جانمایی دوربین‌ها و ارائه نقشه فنی اجرا.',
          descEn: 'On-site survey, camera placement & topology plan.',
        },
        {
          sku: 'SRV-SLA-M',
          categoryIdx: 3,
          nameFa: 'قرارداد پشتیبانی و نگهداری ماهانه (SLA)',
          nameEn: 'Monthly SLA Maintenance Retainer',
          itemType: 'service',
          priceUsd: 195,
          costUsd: 55,
          trackInventory: false,
          reorderPoint: 0,
          stockBase: 0,
          isFeatured: false,
          descFa: 'پایش ۲۴ ساعته تجهیزات، سرویس دوره‌ای و اعزام کارشناس.',
          descEn: '24/7 health monitoring, firmware updates & dispatch.',
        },
        {
          sku: 'SRV-TRAIN',
          categoryIdx: 3,
          nameFa: 'آموزش کار با سامانه برای تیم حراست و IT',
          nameEn: 'Admin & Security Team Training',
          itemType: 'service',
          priceUsd: 150,
          costUsd: 40,
          trackInventory: false,
          reorderPoint: 0,
          stockBase: 0,
          isFeatured: false,
          descFa: 'یک جلسه ۴ ساعته حضوری یا آنلاین همراه با مستندات.',
          descEn: '4-hour hands-on workshop with quick reference docs.',
        },
      ],
      warehouses: [
        { code: 'WH-THR', nameFa: 'انبار مرکزی تهران', nameEn: 'Tehran Central Hub', cityFa: 'تهران', cityEn: 'Tehran', address: 'بزرگراه فتح، انبار شماره ۱۲' },
        { code: 'WH-SHW', nameFa: 'شوروم و فروشگاه مطهری', nameEn: 'Motahhari Showroom', cityFa: 'تهران', cityEn: 'Tehran', address: 'خیابان مطهری، پلاک ۱۴۲' },
        { code: 'WH-ISF', nameFa: 'انبار شعبه اصفهان', nameEn: 'Isfahan Regional Depot', cityFa: 'اصفهان', cityEn: 'Isfahan', address: 'شهرک صنعتی جی، بلوک ۴' },
      ],
      deals: [
        { titleFa: 'تجهیز ۱۶ دوربین برج ونک پلاس', titleEn: 'Vanak Plus 16-Cam Upgrade', stage: 'negotiation', valueUsd: 4850, probability: 80, closeInDays: 7, partyIdx: 13, ownerIdx: 0 },
        { titleFa: 'زیرساخت شبکه و Wi-Fi فروشگاه‌های افق', titleEn: 'Horizon Retail Wi-Fi Rollout', stage: 'proposal', valueUsd: 6200, probability: 60, closeInDays: 14, partyIdx: 1, ownerIdx: 1 },
        { titleFa: 'هوشمندسازی ۱۲ اتاق هتل کاروانسرا', titleEn: 'Caravanserai Smart Rooms', stage: 'won', valueUsd: 7900, probability: 100, closeInDays: -12, partyIdx: 4, ownerIdx: 0 },
        { titleFa: 'کنترل تردد و قفل هوشمند کلینیک پارسیان', titleEn: 'Parsian Clinic Access Control', stage: 'won', valueUsd: 3450, probability: 100, closeInDays: -25, partyIdx: 2, ownerIdx: 1 },
        { titleFa: 'پایش تصویری سوله صنعتی کاسپین', titleEn: 'Caspian Factory Surveillance', stage: 'discovery', valueUsd: 9100, probability: 40, closeInDays: 22, partyIdx: 5, ownerIdx: 0 },
        { titleFa: 'تأمین عمده سوییچ و کابل نوین تک', titleEn: 'Novin Tech Bulk Switching', stage: 'won', valueUsd: 5400, probability: 100, closeInDays: -8, partyIdx: 3, ownerIdx: 2 },
        { titleFa: 'نصب شبکه داخلی آکادمی رادین', titleEn: 'Radin Academy LAN Setup', stage: 'proposal', valueUsd: 2650, probability: 65, closeInDays: 11, partyIdx: 6, ownerIdx: 1 },
        { titleFa: 'سیستم صوت و دوربین باغ فردوس', titleEn: 'Bagh Ferdows Audio & CCTV', stage: 'qualification', valueUsd: 1980, probability: 30, closeInDays: 30, partyIdx: 7, ownerIdx: 2 },
        { titleFa: 'اتاق جلسه هوشمند دفتر خط سفید', titleEn: 'White Line Smart Studio', stage: 'discovery', valueUsd: 3100, probability: 45, closeInDays: 18, partyIdx: 8, ownerIdx: 0 },
        { titleFa: 'دوربین پلاک‌خوان انبار فرابر شرق', titleEn: 'Farabar East LPR Gates', stage: 'negotiation', valueUsd: 6800, probability: 75, closeInDays: 9, partyIdx: 9, ownerIdx: 1 },
        { titleFa: 'پکیج نگهداری سالانه گروه سپهر', titleEn: 'Sepehr Annual SLA Renewal', stage: 'won', valueUsd: 2340, probability: 100, closeInDays: -5, partyIdx: 0, ownerIdx: 0 },
        { titleFa: 'فروش همکاری تجهیزات تبریز نت', titleEn: 'TabrizNet Partner Stocking', stage: 'proposal', valueUsd: 4300, probability: 55, closeInDays: 16, partyIdx: 12, ownerIdx: 2 },
        { titleFa: 'بازسازی رک سرور کلینیک پارسیان', titleEn: 'Parsian Server Rack Refresh', stage: 'qualification', valueUsd: 1750, probability: 25, closeInDays: 28, partyIdx: 2, ownerIdx: 2 },
        { titleFa: 'طرح امنیتی شعبه غرب سپهر سازان', titleEn: 'Sepehr West Branch Security', stage: 'lost', valueUsd: 3800, probability: 0, closeInDays: -18, partyIdx: 0, ownerIdx: 1 },
      ],
      projects: [
        { titleFa: 'هوشمندسازی و Wi-Fi هتل کاروانسرا', titleEn: 'Caravanserai Smart Hotel Rollout', description: 'اجرای کامل شبکه وای‌فای ۶ و کنترل تردد ۱۲ اتاق VIP', status: 'active', partyIdx: 4, hourlyUsd: 35 },
        { titleFa: 'نصب سیستم نظارت تصویری گروه سپهر', titleEn: 'Sepehr CCTV & NVR Deployment', description: 'نصب ۲۴ دوربین 4K، رک ۱۲ یونیت و آموزش تیم حراست', status: 'active', partyIdx: 0, hourlyUsd: 40 },
        { titleFa: 'ارتقای شبکه کلینیک تخصصی پارسیان', titleEn: 'Parsian Clinic Network Upgrade', description: 'تعویض سوییچ‌های مرکزی و جداسازی VLAN تجهیزات پزشکی', status: 'completed', partyIdx: 2, hourlyUsd: 42 },
        { titleFa: 'بازدید و طراحی مجتمع صنعتی کاسپین', titleEn: 'Caspian Industrial Survey', description: 'نقشه‌برداری نقاط کور سوله‌ها و برآورد متراژ کابل‌کشی', status: 'planning', partyIdx: 5, hourlyUsd: 38 },
      ],
      contracts: [
        { title: 'قرارداد اجرای هوشمندسازی هتل کاروانسرا', status: 'active', billingCycle: 'milestone', totalUsd: 7900, partyIdx: 4, projectIdx: 0, startDaysAgo: 35, endDaysAhead: 55 },
        { title: 'قرارداد پشتیبانی و SLA سالانه گروه سپهر', status: 'active', billingCycle: 'monthly', totalUsd: 2340, partyIdx: 0, projectIdx: 1, startDaysAgo: 90, endDaysAhead: 275 },
        { title: 'تأمین تجهیزات و نصب کنترل تردد کلینیک پارسیان', status: 'completed', billingCycle: 'one_time', totalUsd: 3450, partyIdx: 2, projectIdx: 2, startDaysAgo: 60, endDaysAhead: -10 },
        { title: 'پیش‌نویس قرارداد نظارت تصویری برج ونک پلاس', status: 'draft', billingCycle: 'milestone', totalUsd: 4850, partyIdx: 13, projectIdx: 3, startDaysAgo: 2, endDaysAhead: 90 },
      ],
      departments: [
        { code: 'SLS', nameFa: 'فروش و بازرگانی', nameEn: 'Sales & Commercial' },
        { code: 'ENG', nameFa: 'فنی و اجرا', nameEn: 'Engineering & Field' },
        { code: 'FIN', nameFa: 'مالی و اداری', nameEn: 'Finance & Admin' },
        { code: 'SUP', nameFa: 'پشتیبانی و انبار', nameEn: 'Support & Logistics' },
      ],
      employees: [
        { nameFa: 'پارسا نیک‌نام', nameEn: 'Parsa Niknam', roleFa: 'مدیر فروش B2B', roleEn: 'B2B Sales Lead', deptIdx: 0, email: 'parsa@ariasystems.ir', phone: '09121011001', compType: 'fixed_plus_commission', baseUsd: 850, salesUsd: 16400 },
        { nameFa: 'هلنا رستگار', nameEn: 'Helena Rastegar', roleFa: 'کارشناس فروش سازمانی', roleEn: 'Account Executive', deptIdx: 0, email: 'helena@ariasystems.ir', phone: '09121011002', compType: 'fixed_plus_commission', baseUsd: 680, salesUsd: 11200 },
        { nameFa: 'کیانوش فرهادی', nameEn: 'Kianoush Farhadi', roleFa: 'سرپرست تیم فنی و نصب', roleEn: 'Field Lead Engineer', deptIdx: 1, email: 'kianoush@ariasystems.ir', phone: '09121011003', compType: 'fixed', baseUsd: 980, salesUsd: 0 },
        { nameFa: 'آرمین شاپوری', nameEn: 'Armin Shapouri', roleFa: 'تکنسین ارشد شبکه', roleEn: 'Network Technician', deptIdx: 1, email: 'armin@ariasystems.ir', phone: '09121011004', compType: 'fixed', baseUsd: 720, salesUsd: 0 },
        { nameFa: 'شیوا معینی', nameEn: 'Shiva Moeini', roleFa: 'مدیر مالی و حسابداری', roleEn: 'Finance Manager', deptIdx: 2, email: 'shiva@ariasystems.ir', phone: '09121011005', compType: 'fixed', baseUsd: 1050, salesUsd: 0 },
        { nameFa: 'نازنین قاسمی', nameEn: 'Nazanin Ghasemi', roleFa: 'کارشناس خزانه و چک', roleEn: 'Treasury Specialist', deptIdx: 2, email: 'nazanin@ariasystems.ir', phone: '09121011006', compType: 'fixed', baseUsd: 640, salesUsd: 0 },
        { nameFa: 'میلاد توسلی', nameEn: 'Milad Tavassoli', roleFa: 'مسئول انبار مرکزی', roleEn: 'Warehouse Manager', deptIdx: 3, email: 'milad@ariasystems.ir', phone: '09121011007', compType: 'fixed', baseUsd: 690, salesUsd: 0 },
        { nameFa: 'ترانه صابری', nameEn: 'Taraneh Saberi', roleFa: 'کارشناس پشتیبانی مشتریان', roleEn: 'Customer Success', deptIdx: 3, email: 'taraneh@ariasystems.ir', phone: '09121011008', compType: 'fixed_plus_commission', baseUsd: 590, salesUsd: 4800 },
      ],
      campaigns: [
        { nameFa: 'پیشنهاد ویژه پکیج دوربین مغازه‌داران', nameEn: 'Retail Security Spring Bundle', channelFa: 'اینستاگرام و پیامک', channelEn: 'Instagram & SMS', audienceFa: 'فروشگاه‌ها و پاساژها', audienceEn: 'Retail Stores', sent: 4200, convBps: 480, status: 'active' },
        { nameFa: 'معرفی لایسنس شبکه و پشتیبانی SLA', nameEn: 'Enterprise SLA Outreach', channelFa: 'لینکدین و ایمیل', channelEn: 'LinkedIn & Email', audienceFa: 'مدیران IT و ساختمان', audienceEn: 'IT & Facility Managers', sent: 1180, convBps: 620, status: 'active' },
        { nameFa: 'تخفیف تعویض سیستم آنالوگ به 4K', nameEn: 'Analog-to-4K Trade-in', channelFa: 'تماس مستقیم', channelEn: 'Outbound Calls', audienceFa: 'مشتریان قدیمی', audienceEn: 'Past Customers', sent: 640, convBps: 890, status: 'completed' },
        { nameFa: 'کمپین نمایشگاه هوشمندسازی تهران', nameEn: 'Smart Building Expo Leads', channelFa: 'فرم آنلاین / QR', channelEn: 'QR Lead Form', audienceFa: 'بازدیدکنندگان نمایشگاه', audienceEn: 'Expo Visitors', sent: 950, convBps: 540, status: 'active' },
      ],
      expenses: [
        { vendor: 'مجموعه اداری مطهری', desc: 'اجاره دفتر مرکزی و شوروم', accountCode: '5100', usd: 1450, status: 'approved', daysAgo: 4 },
        { vendor: 'تیپاکس و باربری تهران', desc: 'هزینه ارسال سفارش‌های شهرستان', accountCode: '5200', usd: 210, status: 'approved', daysAgo: 9 },
        { vendor: 'آژانس تبلیغاتی رشد', desc: 'مدیریت کمپین اینستاگرام و گوگل ادز', accountCode: '5300', usd: 620, status: 'approved', daysAgo: 15 },
        { vendor: 'ابر آروان', desc: 'میزبانی سرورها و سرویس بکاپ ابری', accountCode: '5200', usd: 145, status: 'approved', daysAgo: 20 },
        { vendor: 'ابزارآلات فنی رضا', desc: 'خرید دریل شارژی و تستر شبکه فلوک', accountCode: '5100', usd: 390, status: 'pending', daysAgo: 3 },
        { vendor: 'اداره برق و اینترنت فیبر', desc: 'قبض برق شوروم و فیبر نوری شرکت', accountCode: '5100', usd: 185, status: 'approved', daysAgo: 28 },
        { vendor: 'پشتیبانی حقوقی و مالیاتی', desc: 'مشاوره فصلی سامانه مودیان و قراردادها', accountCode: '5200', usd: 310, status: 'approved', daysAgo: 38 },
        { vendor: 'بسته‌بندی چاپ نوین', desc: 'کارتن و لیبل بارکد محصولات انبار', accountCode: '5200', usd: 165, status: 'approved', daysAgo: 47 },
        { vendor: 'شرکت اسنپ‌باکس', desc: 'پیک درون‌شهری پروژه‌های فوری', accountCode: '5200', usd: 92, status: 'pending', daysAgo: 1 },
        { vendor: 'مجموعه اداری مطهری', desc: 'اجاره ماه گذشته دفتر و شوروم', accountCode: '5100', usd: 1450, status: 'approved', daysAgo: 34 },
        { vendor: 'مجموعه اداری مطهری', desc: 'اجاره دو ماه پیش دفتر و شوروم', accountCode: '5100', usd: 1450, status: 'approved', daysAgo: 64 },
        { vendor: 'آژانس تبلیغاتی رشد', desc: 'طراحی کاتالوگ و ویدیوی معرفی محصول', accountCode: '5300', usd: 540, status: 'approved', daysAgo: 52 },
      ],
      blogPosts: [
        { slug: 'choose-4k-ip-camera', titleFa: 'راهنمای انتخاب دوربین مداربسته 4K برای فروشگاه و دفتر', titleEn: 'Choosing the Right 4K IP Camera for Your Store', excerptFa: 'بررسی تفاوت لنز ۲.۸ و ۴ میلی‌متر، دید در شب رنگی و استاندارد PoE.', excerptEn: 'Comparing 2.8mm vs 4mm lenses, color night vision and PoE.', bodyFa: 'در پروژه‌های فروشگاهی، انتخاب زاویه دید مناسب و بودجه PoE اهمیت بالایی دارد. با استفاده از دوربین‌های 4K سری پرو می‌توانید جزئیات چهره و صندوق را با وضوح کامل ثبت کنید و همه تصاویر را روی دستگاه NVR شانزده کانال مدیریت نمایید.', bodyEn: 'Selecting the right viewing angle and PoE power budget keeps retail installations reliable.', catFa: 'راهنمای خرید', catEn: 'Buying Guides', author: 'کیانوش فرهادی' },
        { slug: 'wifi6-office-guide', titleFa: 'چرا شبکه وای‌فای ۶ برای شرکت‌های در حال رشد ضروری است؟', titleEn: 'Why Wi-Fi 6 Matters for Growing Offices', excerptFa: 'خداحافظی با قطعی جلسات آنلاین و مدیریت یکپارچه کاربران مهمان.', excerptEn: 'Smooth video calls and guest VLANs for modern teams.', bodyFa: 'اکسس‌پوینت‌های سقفی Wi-Fi 6 امکان اتصال همزمان تا ۱۵۰ کاربر را بدون افت سرعت فراهم می‌کنند. با جداسازی شبکه مهمان از شبکه داخلی، امنیت داده‌های مالی و دوربین‌های شرکت کاملاً حفظ می‌شود.', bodyEn: 'Modern ceiling APs handle dense teams with isolated guest VLANs.', catFa: 'شبکه و زیرساخت', catEn: 'Networking', author: 'آرمین شاپوری' },
        { slug: 'smart-access-roi', titleFa: 'بازگشت سرمایه کنترل تردد هوشمند در کلینیک‌ها و شرکت‌ها', titleEn: 'ROI of Biometric Access Control in Offices', excerptFa: 'کاهش هزینه‌های کلیدسازی و گزارش دقیق ورود و خروج پرسنل.', excerptEn: 'Eliminate lost keys and track team access effortlessly.', bodyFa: 'قفل‌های هوشمند اثر انگشت و کارتی علاوه‌بر امنیت بالاتر، امکان ثبت تاریخچه دقیق ورود و خروج را برای مدیران فراهم می‌کنند و نیاز به مدیریت دسته‌کلید را از بین می‌برند.', bodyEn: 'Smart locks provide complete audit trails for modern offices.', catFa: 'هوشمندسازی', catEn: 'Smart Office', author: 'پارسا نیک‌نام' },
      ],
      reviews: [
        { itemIdx: 0, author: 'مهندس رضا کریمی', rating: 5, title: 'کیفیت عالی در نور کم', comment: 'برای پروژه برج ونک از این دوربین استفاده کردیم؛ دید در شب رنگی واقعاً تمیز و واضح است.', status: 'approved' },
        { itemIdx: 0, author: 'مریم احمدی', rating: 5, title: 'نصب سریع و بدون دردسر', comment: 'پشتیبانی تیم آریا سیستم در راه‌اندازی شبکه و اپلیکیشن موبایل عالی بود.', status: 'approved' },
        { itemIdx: 1, author: 'سعید جعفری', rating: 4, title: 'دستگاه پایدار و بی‌صدا', comment: 'حدود دو ماه است در هتل کاروانسرا روشن است و هیچ قطعی نداشته‌ایم.', status: 'approved' },
        { itemIdx: 2, author: 'امیرحسین مرادی', rating: 5, title: 'بهترین گزینه برای پروژه‌های PoE', comment: 'توان خروجی واقعی و مدیریت آسان پورت‌ها برای ۱۲ دوربین و ۳ اکسس‌پوینت.', status: 'approved' },
        { itemIdx: 3, author: 'نگار شریفی', rating: 5, title: 'پوشش‌دهی فوق‌العاده در کلاس‌ها', comment: 'کل فضای آموزشگاه بدون هیچ نقطه کوری پوشش دارد.', status: 'approved' },
        { itemIdx: 4, author: 'دکتر حمید نوری', rating: 5, title: 'امنیت و ظاهر بسیار شیک', comment: 'سرعت تشخیص اثر انگشت خیلی بالاست و با دکور کلینیک هم هماهنگ شد.', status: 'approved' },
        { itemIdx: 5, author: 'سارا رضایی', rating: 4, title: 'عملکرد سریع حتی بدون اینترنت', comment: 'سناریوهای روشنایی داخلی کاملاً آفلاین اجرا می‌شوند.', status: 'pending' },
        { itemIdx: 8, author: 'نیما یوسفی', rating: 5, title: 'اجرای منظم و دقیق', comment: 'داکت‌کشی و تحویل مستندات پروژه دقیقاً مطابق زمان‌بندی انجام شد.', status: 'approved' },
      ],
      noteLines: [
        'تماس تلفنی انجام شد؛ درخواست ارسال پیش‌فاکتور رسمی با احتساب ارزش افزوده داشتند.',
        'جلسه حضوری در محل مشتری برگزار شد و جانمایی دوربین‌ها تأیید گردید.',
        'مشتری درباره شرایط پرداخت دو‌مرحله‌ای چکی سؤال کرد.',
        'نمونه قفل هوشمند در شوروم تست و تحسین شد؛ منتظر تأیید مدیریت ساختمان.',
        'ایمیل پیگیری ارسال شد؛ تصمیم نهایی تا پایان هفته اعلام می‌شود.',
      ],
      taskTitles: [
        'ارسال پیش‌فاکتور اصلاح‌شده برج ونک پلاس',
        'پیگیری وصول چک صیادی فروشگاه افق طلایی',
        'هماهنگی اعزام تیم نصب به هتل کاروانسرا',
        'بررسی موجودی پایین اکسس‌پوینت Wi-Fi 6',
        'تأیید قرارداد نگهداری سالانه گروه سپهر',
        'ثبت سفارش خرید کابل Cat6 از پارس کابل',
        'تماس پیگیری با کافه‌رستوران باغ فردوس',
        'آپلود نقشه نهایی سوله کاسپین',
        'بررسی درخواست مرخصی تیم فنی',
        'آماده‌سازی صورتحساب مودیان ماه جاری',
        'کنترل کیفی دستگاه‌های NVR ورودی انبار',
        'ارسال لینک پرتال پیگیری برای کلینیک پارسیان',
        'برگزاری جلسه دمو با دفتر معماری خط سفید',
        'تنظیم فیش حقوقی و پورسانت کارشناسان فروش',
        'تحویل تجهیزات پروژه فاز ۲ هتل',
        'تأیید پیش‌فاکتور عمده شرکت نوین تک',
        'پاسخ به نظر جدید مشتریان در فروشگاه آنلاین',
        'چک‌کردن سررسید چک‌های پرداختنی به تأمین‌کنندگان',
      ],
      subtaskTitles: [
        'تأیید قیمت واحدها با واحد مالی',
        'چک‌کردن موجودی انبار مرکزی',
        'اخذ امضای مدیر فروش روی فایل PDF',
        'ارسال لینک پورتال و پیامک اطلاع‌رسانی',
      ],
      timeDescs: [
        'بازدید فنی و نقشه‌برداری نقاط نصب',
        'کابل‌کشی و نصب فیزیکی تجهیزات شبکه',
        'تنظیمات VLAN، فایروال و انتقال تصویر',
        'جلسه تحویل و آموزش کار با سیستم',
      ],
      milestoneTitles: [
        'پیش‌پرداخت و تأمین تجهیزات اصلی',
        'اجرای کابل‌کشی و نصب سخت‌افزار',
        'تست نهایی، تحویل و آموزش',
      ],
      folderNames: ['قراردادها و مدارک حقوقی', 'فاکتورها و اسناد مالیاتی', 'کاتالوگ و دیتاشیت تجهیزات'],
      fileNames: [
        'قرارداد-هوشمندسازی-کاروانسرا.pdf',
        'گزارش-مالیاتی-مودیان-فصل-اول.xlsx',
        'کاتالوگ-دوربین-4K-پرو.pdf',
        'نقشه-جانمایی-ونک-پلاس.pdf',
        'رسید-تحویل-انبار-مرکزی.pdf',
        'دستورالعمل-نگهداری-SLA.pdf',
      ],
      periodLabels: ['بهمن ۱۴۰۵', 'اسفند ۱۴۰۵'],
      shipping: [
        { id: 'ship_standard', nameFa: 'پست / تیپاکس استاندارد', nameEn: 'Standard Courier', descriptionFa: 'تحویل ۲ تا ۴ روز کاری با کد رهگیری', descriptionEn: 'Tracked 2-4 day delivery', feeCents: 400, freeOverCents: 8000, estimatedDays: '2-4', enabled: true },
        { id: 'ship_express', nameFa: 'پیک فوری تهران', nameEn: 'Same-Day Tehran Express', descriptionFa: 'تحویل همان‌روز تا ساعت ۱۸', descriptionEn: 'Same-day courier', feeCents: 700, freeOverCents: null, estimatedDays: '0-1', enabled: true },
        { id: 'ship_pickup', nameFa: 'تحویل حضوری از شوروم مطهری', nameEn: 'Showroom Pickup', descriptionFa: 'بدون هزینه ارسال', descriptionEn: 'Free pickup', feeCents: 0, freeOverCents: null, estimatedDays: '0-1', enabled: true },
      ],
      leadFormTitles: [
        { titleFa: 'درخواست بازدید و مشاوره رایگان دوربین و شبکه', titleEn: 'Free Site Survey Request', desc: 'مشخصات پروژه را ثبت کنید تا کارشناسان ما در کمتر از ۲ ساعت تماس بگیرند.' },
        { titleFa: 'فرم خرید عمده همکاران و شرکت‌ها (B2B)', titleEn: 'B2B Partner Pricing Form', desc: 'دریافت لیست قیمت همکاری و شرایط تسویه رسمی/چکی.' },
      ],
      heroHeadlineFa: 'تجهیزات هوشمند و امنیت حرفه‌ای، از تأمین تا اجرا',
      heroHeadlineEn: 'Enterprise Security & Smart Gear, Ready to Deploy',
      heroSubtitleFa: 'خرید مستقیم تجهیزات شبکه، دوربین مداربسته 4K و قفل‌های هوشمند همراه با موجودی لحظه‌ای انبار و پیگیری آنلاین سفارش.',
      heroSubtitleEn: 'Direct hardware supply with live warehouse stock and turnkey installation.',
      heroCtaFa: 'مشاهده محصولات',
      heroCtaEn: 'Browse Catalog',
      testimonials: [
        { name: 'مهندس رضا کریمی', role: 'مدیر تدارکات سپهر سازان', quote: 'از مرحله پیش‌فاکتور آنلاین تا نصب نهایی در ساختمان، همه چیز کاملاً شفاف و طبق زمان‌بندی بود.' },
        { name: 'دکتر حمید نوری', role: 'مدیریت کلینیک پارسیان', quote: 'سیستم کنترل تردد هوشمند و لینک پورتال پیگیری فاکتور، کار تیم اداری ما را بسیار ساده‌تر کرد.' },
      ],
      faqs: [
        { q: 'آیا امکان صدور فاکتور رسمی و تسویه چکی وجود دارد؟', a: 'بله، برای سفارش‌های شرکتی امکان صدور فاکتور رسمی سامانه مودیان و شرایط پرداخت چکی صیادی فراهم است.' },
        { q: 'گارانتی و خدمات نصب در چه شهرهایی ارائه می‌شود؟', a: 'تیم اجرای حضوری در تهران، اصفهان، مشهد، شیراز و تبریز فعال است و همه تجهیزات با ۲۴ ماه گارانتی ارسال می‌شوند.' },
      ],
      activitiesSeed: [
        { event: 'invoice.paid', entityType: 'invoice', summaryFa: 'فاکتور هتل کاروانسرا به صورت کامل تسویه و سند حسابداری ثبت شد.', summaryEn: 'Caravanserai invoice fully paid.', actorFa: 'شیوا معینی', actorEn: 'Shiva Moeini', daysAgo: 1 },
        { event: 'order.fulfilled', entityType: 'order', summaryFa: 'سفارش تجهیزات دوربین گروه سپهر از انبار مرکزی ارسال شد.', summaryEn: 'Sepehr order fulfilled from central hub.', actorFa: 'میلاد توسلی', actorEn: 'Milad Tavassoli', daysAgo: 2 },
        { event: 'deal.stage_changed', entityType: 'deal', summaryFa: 'معامله برج ونک پلاس به مرحله مذاکره نهایی منتقل شد.', summaryEn: 'Vanak Plus moved to negotiation.', actorFa: 'پارسا نیک‌نام', actorEn: 'Parsa Niknam', daysAgo: 3 },
        { event: 'check.due_soon', entityType: 'treasury', summaryFa: 'یادآوری: ۲ چک دریافتی صیادی طی ۵ روز آینده سررسید می‌شوند.', summaryEn: '2 receivable checks due in 5 days.', actorFa: 'سیستم خزانه', actorEn: 'Treasury Bot', daysAgo: 0 },
        { event: 'inventory.low_stock', entityType: 'catalog', summaryFa: 'موجودی اکسس‌پوینت Wi-Fi 6 به کمتر از نقطه سفارش رسید.', summaryEn: 'Wi-Fi 6 AP reached reorder point.', actorFa: 'اتوماسیون انبار', actorEn: 'Inventory Bot', daysAgo: 1 },
        { event: 'quote.accepted', entityType: 'quote', summaryFa: 'پیش‌فاکتور کنترل تردد کلینیک پارسیان از طریق پورتال مشتری تأیید شد.', summaryEn: 'Parsian quote accepted online.', actorFa: 'دکتر حمید نوری', actorEn: 'Dr. Hamid Nouri', daysAgo: 4 },
        { event: 'contract.signed', entityType: 'contract', summaryFa: 'قرارداد پشتیبانی سالانه SLA گروه سپهر امضا و فعال شد.', summaryEn: 'Sepehr SLA contract activated.', actorFa: 'هلنا رستگار', actorEn: 'Helena Rastegar', daysAgo: 6 },
        { event: 'payroll.issued', entityType: 'hr', summaryFa: 'فیش‌های حقوقی ماه جاری برای ۸ همکار صادر گردید.', summaryEn: 'Monthly payslips issued for 8 staff.', actorFa: 'شیوا معینی', actorEn: 'Shiva Moeini', daysAgo: 7 },
      ],
    };
  }

  if (locale === 'it') {
    return {
      locale: 'it',
      countryCode: 'IT',
      brandFa: 'Officina Digitale Milano',
      brandEn: 'Officina Digitale Milano',
      taglineFa: 'Sistemi domotici, sicurezza IP e installazioni B2B per aziende e negozi',
      taglineEn: 'Sistemi domotici, sicurezza IP e installazioni B2B per aziende e negozi',
      announcementFa: 'Spedizione espressa 24/48h in tutta Italia · Portale clienti e preventivi online',
      announcementEn: 'Spedizione espressa 24/48h in tutta Italia · Portale clienti e preventivi online',
      addressFa: 'Via Tortona 37, 20144 Milano MI, Italia',
      addressEn: 'Via Tortona 37, 20144 Milano MI, Italia',
      phone: '+39 02 8942 1104',
      email: 'info@officinadigitale.it',
      taxId: 'IT09482710964',
      banks: {
        main: 'Intesa Sanpaolo',
        pos: 'UniCredit POS',
        cash: 'Cassa Sede Milano',
        mainLabel: 'Conto Aziendale (Intesa)',
        posLabel: 'Incassi Stripe & POS (UniCredit)',
        cashLabel: 'Piccola Cassa Sede',
      },
      parties: [
        { nameFa: 'Gruppo Edile Brera S.r.l.', nameEn: 'Gruppo Edile Brera S.r.l.', contactFa: 'Marco Rossi', contactEn: 'Marco Rossi', email: 'acquisti@breracostruzioni.it', phone: '+39 02 4510 2211', cityFa: 'Milano', cityEn: 'Milano', roles: ['customer'], source: 'referral', leadScore: 93, taxId: 'IT01829340152' },
        { nameFa: 'Boutique Navigli Retail', nameEn: 'Boutique Navigli Retail', contactFa: 'Giulia Bianchi', contactEn: 'Giulia Bianchi', email: 'ops@boutiquenavigli.it', phone: '+39 02 5890 1122', cityFa: 'Milano', cityEn: 'Milano', roles: ['customer'], source: 'inbound', leadScore: 89, taxId: 'IT02938470158' },
        { nameFa: 'Studio Medico Aurora', nameEn: 'Studio Medico Aurora', contactFa: 'Dott. Lorenzo Conti', contactEn: 'Dott. Lorenzo Conti', email: 'direzione@studioaurora.it', phone: '+39 011 762 4401', cityFa: 'Torino', cityEn: 'Torino', roles: ['customer'], source: 'website', leadScore: 86, taxId: 'IT04192830019' },
        { nameFa: 'NordItalia Distribuzione S.p.A.', nameEn: 'NordItalia Distribuzione S.p.A.', contactFa: 'Chiara Ferri', contactEn: 'Chiara Ferri', email: 'b2b@norditaliadist.it', phone: '+39 051 341 9080', cityFa: 'Bologna', cityEn: 'Bologna', roles: ['customer', 'vendor'], source: 'partner', leadScore: 96, taxId: 'IT03847560371' },
        { nameFa: 'Hotel Villa Medici', nameEn: 'Hotel Villa Medici', contactFa: 'Matteo Esposito', contactEn: 'Matteo Esposito', email: 'manager@villamedicifi.it', phone: '+39 055 218 3340', cityFa: 'Firenze', cityEn: 'Firenze', roles: ['customer'], source: 'campaign', leadScore: 82, taxId: 'IT05928370482' },
        { nameFa: 'Meccanica Precisione Veneto', nameEn: 'Meccanica Precisione Veneto', contactFa: 'Davide Galli', contactEn: 'Davide Galli', email: 'it@meccanicaveneto.it', phone: '+39 049 871 2290', cityFa: 'Padova', cityEn: 'Padova', roles: ['customer'], source: 'outbound', leadScore: 87, taxId: 'IT04492010283' },
        { nameFa: 'Coworking Porta Nuova', nameEn: 'Coworking Porta Nuova', contactFa: 'Elena Moretti', contactEn: 'Elena Moretti', email: 'admin@portanuovahub.it', phone: '+39 02 6701 5543', cityFa: 'Milano', cityEn: 'Milano', roles: ['customer'], source: 'inbound', leadScore: 78, taxId: 'IT07281930965' },
        { nameFa: 'Osteria Trastevere Moderna', nameEn: 'Osteria Trastevere Moderna', contactFa: 'Alessandro Ricci', contactEn: 'Alessandro Ricci', email: 'info@osteriamoderna.it', phone: '+39 06 581 2209', cityFa: 'Roma', cityEn: 'Roma', roles: ['lead'], source: 'instagram', leadScore: 68, taxId: '' },
        { nameFa: 'Architetti Associati Corso', nameEn: 'Architetti Associati Corso', contactFa: 'Sofia Fontana', contactEn: 'Sofia Fontana', email: 'studio@corsoarch.it', phone: '+39 02 3301 9981', cityFa: 'Milano', cityEn: 'Milano', roles: ['lead'], source: 'website', leadScore: 83, taxId: '' },
        { nameFa: 'Logistica Adriatica S.r.l.', nameEn: 'Logistica Adriatica S.r.l.', contactFa: 'Andrea Romano', contactEn: 'Andrea Romano', email: 'sicurezza@logadriatica.it', phone: '+39 051 440 2819', cityFa: 'Bologna', cityEn: 'Bologna', roles: ['lead'], source: 'referral', leadScore: 74, taxId: '' },
        { nameFa: 'Cablaggi Lombardia S.r.l.', nameEn: 'Cablaggi Lombardia S.r.l.', contactFa: 'Paolo Lombardi', contactEn: 'Paolo Lombardi', email: 'vendite@cablaggi-lo.it', phone: '+39 030 229 4410', cityFa: 'Brescia', cityEn: 'Brescia', roles: ['vendor'], source: 'direct', leadScore: 91, taxId: 'IT01928370981' },
        { nameFa: 'EuroOptics Components', nameEn: 'EuroOptics Components', contactFa: 'Francesca Marchetti', contactEn: 'Francesca Marchetti', email: 'supply@eurooptics.eu', phone: '+39 045 612 8800', cityFa: 'Verona', cityEn: 'Verona', roles: ['vendor'], source: 'direct', leadScore: 94, taxId: 'IT02837460239' },
        { nameFa: 'Torino Tech Partner', nameEn: 'Torino Tech Partner', contactFa: 'Federico Greco', contactEn: 'Federico Greco', email: 'partner@torinotech.it', phone: '+39 011 552 8012', cityFa: 'Torino', cityEn: 'Torino', roles: ['customer', 'vendor'], source: 'partner', leadScore: 84, taxId: 'IT06273840014' },
        { nameFa: 'Torre Isola Uffici', nameEn: 'Torre Isola Uffici', contactFa: 'Beatrice De Luca', contactEn: 'Beatrice De Luca', email: 'facility@torreisola.it', phone: '+39 02 8411 7760', cityFa: 'Milano', cityEn: 'Milano', roles: ['customer'], source: 'referral', leadScore: 90, taxId: 'IT08192830961' },
      ],
      categories: [
        { nameFa: 'Videosorveglianza IP', nameEn: 'Videosorveglianza IP', slug: 'cameras' },
        { nameFa: 'Networking & Wi-Fi 6', nameEn: 'Networking & Wi-Fi 6', slug: 'networking' },
        { nameFa: 'Domotica & Accessi', nameEn: 'Domotica & Accessi', slug: 'smart-home' },
        { nameFa: 'Installazione & SLA', nameEn: 'Installazione & SLA', slug: 'services' },
      ],
      catalog: [
        {
          sku: 'CAM-4K-PRO',
          categoryIdx: 0,
          nameFa: 'Telecamera IP 4K AI Pro',
          nameEn: 'Telecamera IP 4K AI Pro',
          itemType: 'physical',
          priceUsd: 165,
          costUsd: 102,
          trackInventory: true,
          reorderPoint: 12,
          stockBase: 48,
          isFeatured: true,
          descFa: 'Visione notturna a colori, rilevamento AI e scocca impermeabile IP67.',
          descEn: 'Visione notturna a colori, rilevamento AI e scocca impermeabile IP67.',
          variants: [
            { skuSuffix: 'WHT-28', nameFa: 'Bianco · Ottica 2.8mm', nameEn: 'Bianco · Ottica 2.8mm', attrs: { Colore: 'Bianco', Ottica: '2.8mm' }, priceDeltaUsd: 0, costUsd: 102, stock: 24 },
            { skuSuffix: 'BLK-28', nameFa: 'Nero · Ottica 2.8mm', nameEn: 'Nero · Ottica 2.8mm', attrs: { Colore: 'Nero', Ottica: '2.8mm' }, priceDeltaUsd: 10, costUsd: 106, stock: 16 },
            { skuSuffix: 'BLK-40', nameFa: 'Nero · Ottica 4.0mm', nameEn: 'Nero · Ottica 4.0mm', attrs: { Colore: 'Nero', Ottica: '4.0mm' }, priceDeltaUsd: 18, costUsd: 112, stock: 8 },
          ],
        },
        {
          sku: 'NVR-16CH',
          categoryIdx: 0,
          nameFa: 'Videoregistratore NVR 16 Canali PoE',
          nameEn: 'Videoregistratore NVR 16 Canali PoE',
          itemType: 'physical',
          priceUsd: 340,
          costUsd: 215,
          trackInventory: true,
          reorderPoint: 6,
          stockBase: 19,
          isFeatured: true,
          descFa: 'Doppio slot HDD fino a 16TB con uscita HDMI 4K.',
          descEn: 'Doppio slot HDD fino a 16TB con uscita HDMI 4K.',
        },
        {
          sku: 'SW-24POE',
          categoryIdx: 1,
          nameFa: 'Switch Managed 24 Porte PoE+',
          nameEn: 'Switch Managed 24 Porte PoE+',
          itemType: 'physical',
          priceUsd: 290,
          costUsd: 185,
          trackInventory: true,
          reorderPoint: 8,
          stockBase: 14,
          isFeatured: true,
          descFa: 'Budget PoE 370W per impianti aziendali e access point.',
          descEn: 'Budget PoE 370W per impianti aziendali e access point.',
        },
        {
          sku: 'AP-WIFI6',
          categoryIdx: 1,
          nameFa: 'Access Point Wi-Fi 6 da Soffitto',
          nameEn: 'Access Point Wi-Fi 6 da Soffitto',
          itemType: 'physical',
          priceUsd: 138,
          costUsd: 88,
          trackInventory: true,
          reorderPoint: 15,
          stockBase: 9,
          isFeatured: true,
          descFa: 'Fino a 150 dispositivi simultanei con gestione cloud centralizzata.',
          descEn: 'Fino a 150 dispositivi simultanei con gestione cloud centralizzata.',
          variants: [
            { skuSuffix: 'STD', nameFa: 'AX3000 Standard', nameEn: 'AX3000 Standard', attrs: { Modello: 'AX3000' }, priceDeltaUsd: 0, costUsd: 88, stock: 6 },
            { skuSuffix: 'PRO', nameFa: 'AX5400 Pro', nameEn: 'AX5400 Pro', attrs: { Modello: 'AX5400' }, priceDeltaUsd: 42, costUsd: 112, stock: 3 },
          ],
        },
        {
          sku: 'LOCK-BIO',
          categoryIdx: 2,
          nameFa: 'Serratura Smart Biometrica Ufficio',
          nameEn: 'Serratura Smart Biometrica Ufficio',
          itemType: 'physical',
          priceUsd: 210,
          costUsd: 128,
          trackInventory: true,
          reorderPoint: 10,
          stockBase: 26,
          isFeatured: true,
          descFa: 'Apertura con impronta, badge RFID, PIN e app mobile.',
          descEn: 'Apertura con impronta, badge RFID, PIN e app mobile.',
          variants: [
            { skuSuffix: 'SLV', nameFa: 'Argento Satinato', nameEn: 'Argento Satinato', attrs: { Finitura: 'Argento' }, priceDeltaUsd: 0, costUsd: 128, stock: 12 },
            { skuSuffix: 'OBS', nameFa: 'Nero Ossidiana', nameEn: 'Nero Ossidiana', attrs: { Finitura: 'Nero' }, priceDeltaUsd: 12, costUsd: 134, stock: 14 },
          ],
        },
        {
          sku: 'HUB-ZIG',
          categoryIdx: 2,
          nameFa: 'Hub Centrale Zigbee & Matter',
          nameEn: 'Hub Centrale Zigbee & Matter',
          itemType: 'physical',
          priceUsd: 92,
          costUsd: 54,
          trackInventory: true,
          reorderPoint: 10,
          stockBase: 32,
          isFeatured: false,
          descFa: 'Automazione locale luci, clima e sensori anche offline.',
          descEn: 'Automazione locale luci, clima e sensori anche offline.',
        },
        {
          sku: 'RACK-12U',
          categoryIdx: 1,
          nameFa: 'Armadio Rack a Parete 12U',
          nameEn: 'Armadio Rack a Parete 12U',
          itemType: 'physical',
          priceUsd: 125,
          costUsd: 78,
          trackInventory: true,
          reorderPoint: 5,
          stockBase: 4,
          isFeatured: false,
          descFa: 'Include ventola di raffreddamento e barra PDU 8 prese.',
          descEn: 'Include ventola di raffreddamento e barra PDU 8 prese.',
        },
        {
          sku: 'CBL-CAT6',
          categoryIdx: 1,
          nameFa: 'Matassa Cavo Cat6 Rame Puro (305m)',
          nameEn: 'Matassa Cavo Cat6 Rame Puro (305m)',
          itemType: 'physical',
          priceUsd: 148,
          costUsd: 104,
          trackInventory: true,
          reorderPoint: 10,
          stockBase: 22,
          isFeatured: false,
          descFa: 'Certificato per cablaggio strutturato e lunghe tratte PoE.',
          descEn: 'Certificato per cablaggio strutturato e lunghe tratte PoE.',
        },
        {
          sku: 'SRV-INST-CAM',
          categoryIdx: 3,
          nameFa: 'Installazione Chiavi in Mano (per nodo)',
          nameEn: 'Installazione Chiavi in Mano (per nodo)',
          itemType: 'service',
          priceUsd: 65,
          costUsd: 20,
          trackInventory: false,
          reorderPoint: 0,
          stockBase: 0,
          isFeatured: true,
          descFa: 'Posa cavi, crimpatura, collaudo e configurazione app.',
          descEn: 'Posa cavi, crimpatura, collaudo e configurazione app.',
        },
        {
          sku: 'SRV-AUDIT',
          categoryIdx: 3,
          nameFa: 'Sopralluogo Tecnico e Progetto Rete',
          nameEn: 'Sopralluogo Tecnico e Progetto Rete',
          itemType: 'service',
          priceUsd: 280,
          costUsd: 80,
          trackInventory: false,
          reorderPoint: 0,
          stockBase: 0,
          isFeatured: false,
          descFa: 'Analisi planimetria, posizionamento telecamere e topologia LAN.',
          descEn: 'Analisi planimetria, posizionamento telecamere e topologia LAN.',
        },
        {
          sku: 'SRV-SLA-M',
          categoryIdx: 3,
          nameFa: 'Canone Manutenzione Mensile (SLA)',
          nameEn: 'Canone Manutenzione Mensile (SLA)',
          itemType: 'service',
          priceUsd: 195,
          costUsd: 55,
          trackInventory: false,
          reorderPoint: 0,
          stockBase: 0,
          isFeatured: false,
          descFa: 'Monitoraggio 24/7, aggiornamenti firmware e intervento rapido.',
          descEn: 'Monitoraggio 24/7, aggiornamenti firmware e intervento rapido.',
        },
        {
          sku: 'SRV-TRAIN',
          categoryIdx: 3,
          nameFa: 'Formazione Team IT e Sicurezza',
          nameEn: 'Formazione Team IT e Sicurezza',
          itemType: 'service',
          priceUsd: 150,
          costUsd: 40,
          trackInventory: false,
          reorderPoint: 0,
          stockBase: 0,
          isFeatured: false,
          descFa: 'Sessione pratica di 4 ore in sede o da remoto.',
          descEn: 'Sessione pratica di 4 ore in sede o da remoto.',
        },
      ],
      warehouses: [
        { code: 'WH-MIL', nameFa: 'Magazzino Centrale Milano', nameEn: 'Magazzino Centrale Milano', cityFa: 'Milano', cityEn: 'Milano', address: 'Via Tortona 37, Padiglione B' },
        { code: 'WH-SHW', nameFa: 'Showroom Porta Nuova', nameEn: 'Showroom Porta Nuova', cityFa: 'Milano', cityEn: 'Milano', address: 'Corso Como 14' },
        { code: 'WH-BOL', nameFa: 'Deposito Regionale Bologna', nameEn: 'Deposito Regionale Bologna', cityFa: 'Bologna', cityEn: 'Bologna', address: 'Interporto Blocco 7' },
      ],
      deals: [
        { titleFa: 'Upgrade 16 Telecamere Torre Isola', titleEn: 'Upgrade 16 Telecamere Torre Isola', stage: 'negotiation', valueUsd: 4850, probability: 80, closeInDays: 7, partyIdx: 13, ownerIdx: 0 },
        { titleFa: 'Rollout Wi-Fi 6 Boutique Navigli', titleEn: 'Rollout Wi-Fi 6 Boutique Navigli', stage: 'proposal', valueUsd: 6200, probability: 60, closeInDays: 14, partyIdx: 1, ownerIdx: 1 },
        { titleFa: 'Domotica 12 Suite Hotel Villa Medici', titleEn: 'Domotica 12 Suite Hotel Villa Medici', stage: 'won', valueUsd: 7900, probability: 100, closeInDays: -12, partyIdx: 4, ownerIdx: 0 },
        { titleFa: 'Controllo Accessi Studio Medico Aurora', titleEn: 'Controllo Accessi Studio Medico Aurora', stage: 'won', valueUsd: 3450, probability: 100, closeInDays: -25, partyIdx: 2, ownerIdx: 1 },
        { titleFa: 'Videosorveglianza Capannone Veneto', titleEn: 'Videosorveglianza Capannone Veneto', stage: 'discovery', valueUsd: 9100, probability: 40, closeInDays: 22, partyIdx: 5, ownerIdx: 0 },
        { titleFa: 'Fornitura Stock Switch NordItalia', titleEn: 'Fornitura Stock Switch NordItalia', stage: 'won', valueUsd: 5400, probability: 100, closeInDays: -8, partyIdx: 3, ownerIdx: 2 },
        { titleFa: 'Rete LAN Coworking Porta Nuova', titleEn: 'Rete LAN Coworking Porta Nuova', stage: 'proposal', valueUsd: 2650, probability: 65, closeInDays: 11, partyIdx: 6, ownerIdx: 1 },
        { titleFa: 'Audio & Sicurezza Osteria Trastevere', titleEn: 'Audio & Sicurezza Osteria Trastevere', stage: 'qualification', valueUsd: 1980, probability: 30, closeInDays: 30, partyIdx: 7, ownerIdx: 2 },
        { titleFa: 'Sala Riunioni Smart Studio Corso', titleEn: 'Sala Riunioni Smart Studio Corso', stage: 'discovery', valueUsd: 3100, probability: 45, closeInDays: 18, partyIdx: 8, ownerIdx: 0 },
        { titleFa: 'Varchi LPR Logistica Adriatica', titleEn: 'Varchi LPR Logistica Adriatica', stage: 'negotiation', valueUsd: 6800, probability: 75, closeInDays: 9, partyIdx: 9, ownerIdx: 1 },
        { titleFa: 'Rinnovo SLA Annuale Gruppo Brera', titleEn: 'Rinnovo SLA Annuale Gruppo Brera', stage: 'won', valueUsd: 2340, probability: 100, closeInDays: -5, partyIdx: 0, ownerIdx: 0 },
        { titleFa: 'Riassortimento Partner Torino Tech', titleEn: 'Riassortimento Partner Torino Tech', stage: 'proposal', valueUsd: 4300, probability: 55, closeInDays: 16, partyIdx: 12, ownerIdx: 2 },
        { titleFa: 'Revamping Armadio Rack Aurora', titleEn: 'Revamping Armadio Rack Aurora', stage: 'qualification', valueUsd: 1750, probability: 25, closeInDays: 28, partyIdx: 2, ownerIdx: 2 },
        { titleFa: 'Sicurezza Sede Ovest Brera', titleEn: 'Sicurezza Sede Ovest Brera', stage: 'lost', valueUsd: 3800, probability: 0, closeInDays: -18, partyIdx: 0, ownerIdx: 1 },
      ],
      projects: [
        { titleFa: 'Domotica e Wi-Fi Hotel Villa Medici', titleEn: 'Domotica e Wi-Fi Hotel Villa Medici', description: 'Installazione Wi-Fi 6 e controllo accessi per 12 suite VIP', status: 'active', partyIdx: 4, hourlyUsd: 65 },
        { titleFa: 'Impianto CCTV Gruppo Edile Brera', titleEn: 'Impianto CCTV Gruppo Edile Brera', description: 'Posa 24 telecamere 4K, rack 12U e formazione team sicurezza', status: 'active', partyIdx: 0, hourlyUsd: 70 },
        { titleFa: 'Upgrade Rete Studio Medico Aurora', titleEn: 'Upgrade Rete Studio Medico Aurora', description: 'Sostituzione switch core e segmentazione VLAN diagnostica', status: 'completed', partyIdx: 2, hourlyUsd: 72 },
        { titleFa: 'Sopralluogo Capannone Veneto', titleEn: 'Sopralluogo Capannone Veneto', description: 'Mappatura zone cieche e computo metrico cablaggio', status: 'planning', partyIdx: 5, hourlyUsd: 68 },
      ],
      contracts: [
        { title: 'Contratto Domotica Hotel Villa Medici', status: 'active', billingCycle: 'milestone', totalUsd: 7900, partyIdx: 4, projectIdx: 0, startDaysAgo: 35, endDaysAhead: 55 },
        { title: 'Contratto Manutenzione SLA Gruppo Brera', status: 'active', billingCycle: 'monthly', totalUsd: 2340, partyIdx: 0, projectIdx: 1, startDaysAgo: 90, endDaysAhead: 275 },
        { title: 'Fornitura e Posa Accessi Studio Aurora', status: 'completed', billingCycle: 'one_time', totalUsd: 3450, partyIdx: 2, projectIdx: 2, startDaysAgo: 60, endDaysAhead: -10 },
        { title: 'Bozza Accordo Videosorveglianza Torre Isola', status: 'draft', billingCycle: 'milestone', totalUsd: 4850, partyIdx: 13, projectIdx: 3, startDaysAgo: 2, endDaysAhead: 90 },
      ],
      departments: [
        { code: 'SLS', nameFa: 'Vendite B2B', nameEn: 'Vendite B2B' },
        { code: 'ENG', nameFa: 'Tecnico & Installazioni', nameEn: 'Tecnico & Installazioni' },
        { code: 'FIN', nameFa: 'Amministrazione & Finanza', nameEn: 'Amministrazione & Finanza' },
        { code: 'SUP', nameFa: 'Magazzino & Supporto', nameEn: 'Magazzino & Supporto' },
      ],
      employees: [
        { nameFa: 'Luca Rinaldi', nameEn: 'Luca Rinaldi', roleFa: 'Responsabile Vendite B2B', roleEn: 'Responsabile Vendite B2B', deptIdx: 0, email: 'luca@officinadigitale.it', phone: '+39 347 101 1001', compType: 'fixed_plus_commission', baseUsd: 2100, salesUsd: 16400 },
        { nameFa: 'Marta Pellegrini', nameEn: 'Marta Pellegrini', roleFa: 'Account Executive', roleEn: 'Account Executive', deptIdx: 0, email: 'marta@officinadigitale.it', phone: '+39 347 101 1002', compType: 'fixed_plus_commission', baseUsd: 1750, salesUsd: 11200 },
        { nameFa: 'Simone Cattaneo', nameEn: 'Simone Cattaneo', roleFa: 'Capo Tecnico Impianti', roleEn: 'Capo Tecnico Impianti', deptIdx: 1, email: 'simone@officinadigitale.it', phone: '+39 347 101 1003', compType: 'fixed', baseUsd: 2400, salesUsd: 0 },
        { nameFa: 'Edoardo Villa', nameEn: 'Edoardo Villa', roleFa: 'Tecnico Reti Senior', roleEn: 'Tecnico Reti Senior', deptIdx: 1, email: 'edoardo@officinadigitale.it', phone: '+39 347 101 1004', compType: 'fixed', baseUsd: 1850, salesUsd: 0 },
        { nameFa: 'Giorgia Colombo', nameEn: 'Giorgia Colombo', roleFa: 'Finance Manager', roleEn: 'Finance Manager', deptIdx: 2, email: 'giorgia@officinadigitale.it', phone: '+39 347 101 1005', compType: 'fixed', baseUsd: 2600, salesUsd: 0 },
        { nameFa: 'Camilla Sartori', nameEn: 'Camilla Sartori', roleFa: 'Specialista Tesoreria', roleEn: 'Specialista Tesoreria', deptIdx: 2, email: 'camilla@officinadigitale.it', phone: '+39 347 101 1006', compType: 'fixed', baseUsd: 1680, salesUsd: 0 },
        { nameFa: 'Tommaso Barbieri', nameEn: 'Tommaso Barbieri', roleFa: 'Responsabile Magazzino', roleEn: 'Responsabile Magazzino', deptIdx: 3, email: 'tommaso@officinadigitale.it', phone: '+39 347 101 1007', compType: 'fixed', baseUsd: 1720, salesUsd: 0 },
        { nameFa: 'Valentina Serra', nameEn: 'Valentina Serra', roleFa: 'Customer Success', roleEn: 'Customer Success', deptIdx: 3, email: 'valentina@officinadigitale.it', phone: '+39 347 101 1008', compType: 'fixed_plus_commission', baseUsd: 1580, salesUsd: 4800 },
      ],
      campaigns: [
        { nameFa: 'Bundle Sicurezza Negozi Primavera', nameEn: 'Bundle Sicurezza Negozi Primavera', channelFa: 'Instagram & SMS', channelEn: 'Instagram & SMS', audienceFa: 'Retail & Boutique', audienceEn: 'Retail & Boutique', sent: 4200, convBps: 480, status: 'active' },
        { nameFa: 'Outreach SLA Uffici Milano', nameEn: 'Outreach SLA Uffici Milano', channelFa: 'LinkedIn & Email', channelEn: 'LinkedIn & Email', audienceFa: 'IT & Facility Manager', audienceEn: 'IT & Facility Manager', sent: 1180, convBps: 620, status: 'active' },
        { nameFa: 'Permuta Analogico → 4K AI', nameEn: 'Permuta Analogico → 4K AI', channelFa: 'Chiamate Dirette', channelEn: 'Chiamate Dirette', audienceFa: 'Clienti Storici', audienceEn: 'Clienti Storici', sent: 640, convBps: 890, status: 'completed' },
        { nameFa: 'Lead Fiera Domotica Milano', nameEn: 'Lead Fiera Domotica Milano', channelFa: 'Form QR Online', channelEn: 'Form QR Online', audienceFa: 'Visitatori Fiera', audienceEn: 'Visitatori Fiera', sent: 950, convBps: 540, status: 'active' },
      ],
      expenses: [
        { vendor: 'Immobiliare Tortona S.r.l.', desc: 'Canone locazione sede e showroom Milano', accountCode: '5100', usd: 1950, status: 'approved', daysAgo: 4 },
        { vendor: 'GLS Italy Express', desc: 'Spedizioni corrieri ordini B2B', accountCode: '5200', usd: 280, status: 'approved', daysAgo: 9 },
        { vendor: 'Studio Digital Pulse', desc: 'Gestione campagne Meta & Google Ads', accountCode: '5300', usd: 690, status: 'approved', daysAgo: 15 },
        { vendor: 'Hetzner Cloud EU', desc: 'Hosting server e backup GDPR', accountCode: '5200', usd: 165, status: 'approved', daysAgo: 20 },
        { vendor: 'Ferramenta Industriale MI', desc: 'Kit tester Fluke e trapani installatori', accountCode: '5100', usd: 420, status: 'pending', daysAgo: 3 },
        { vendor: 'Enel & Fastweb Fibra', desc: 'Utenze elettriche e fibra ottica ufficio', accountCode: '5100', usd: 245, status: 'approved', daysAgo: 28 },
        { vendor: 'Studio Commercialista Riva', desc: 'Consulenza fiscale trimestrale e IVA', accountCode: '5200', usd: 380, status: 'approved', daysAgo: 38 },
        { vendor: 'PackStyle Bologna', desc: 'Scatole e etichette QR magazzino', accountCode: '5200', usd: 190, status: 'approved', daysAgo: 47 },
        { vendor: 'Rider Espresso Milano', desc: 'Consegne urgenti cantiere', accountCode: '5200', usd: 95, status: 'pending', daysAgo: 1 },
        { vendor: 'Immobiliare Tortona S.r.l.', desc: 'Canone locazione mese precedente', accountCode: '5100', usd: 1950, status: 'approved', daysAgo: 34 },
        { vendor: 'Immobiliare Tortona S.r.l.', desc: 'Canone locazione due mesi fa', accountCode: '5100', usd: 1950, status: 'approved', daysAgo: 64 },
        { vendor: 'Studio Digital Pulse', desc: 'Produzione video catalogo prodotti', accountCode: '5300', usd: 580, status: 'approved', daysAgo: 52 },
      ],
      blogPosts: [
        { slug: 'scegliere-telecamera-4k', titleFa: 'Come scegliere la telecamera IP 4K per il tuo negozio', titleEn: 'Come scegliere la telecamera IP 4K per il tuo negozio', excerptFa: 'Confronto tra ottica 2.8mm e 4mm, visione notturna e standard PoE.', excerptEn: 'Confronto tra ottica 2.8mm e 4mm, visione notturna e standard PoE.', bodyFa: 'Nelle installazioni retail la scelta dell’angolo di visione e del budget PoE è decisiva per ridurre i falsi allarmi e mantenere nitidi i dettagli alla cassa.', bodyEn: 'Nelle installazioni retail la scelta dell’angolo di visione e del budget PoE è decisiva per ridurre i falsi allarmi e mantenere nitidi i dettagli alla cassa.', catFa: 'Guide', catEn: 'Guide', author: 'Simone Cattaneo' },
        { slug: 'wifi6-ufficio-guida', titleFa: 'Perché il Wi-Fi 6 è essenziale per gli uffici moderni', titleEn: 'Perché il Wi-Fi 6 è essenziale per gli uffici moderni', excerptFa: 'Videochiamate fluide e VLAN ospiti separate dalla rete aziendale.', excerptEn: 'Videochiamate fluide e VLAN ospiti separate dalla rete aziendale.', bodyFa: 'Gli access point da soffitto Wi-Fi 6 gestiscono fino a 150 client contemporanei senza degrado, mantenendo isolato il traffico ospiti dai sistemi critici.', bodyEn: 'Gli access point da soffitto Wi-Fi 6 gestiscono fino a 150 client contemporanei senza degrado, mantenendo isolato il traffico ospiti dai sistemi critici.', catFa: 'Networking', catEn: 'Networking', author: 'Edoardo Villa' },
        { slug: 'controllo-accessi-roi', titleFa: 'Ritorno dell’investimento delle serrature smart in azienda', titleEn: 'Ritorno dell’investimento delle serrature smart in azienda', excerptFa: 'Zero chiavi smarrite e storico accessi completo in tempo reale.', excerptEn: 'Zero chiavi smarrite e storico accessi completo in tempo reale.', bodyFa: 'Con accesso biometrico, badge RFID e revoca immediata da app, uffici e studi medici eliminano i costi di duplicazione chiavi e migliorano la sicurezza.', bodyEn: 'Con accesso biometrico, badge RFID e revoca immediata da app, uffici e studi medici eliminano i costi di duplicazione chiavi e migliorano la sicurezza.', catFa: 'Domotica', catEn: 'Domotica', author: 'Luca Rinaldi' },
      ],
      reviews: [
        { itemIdx: 0, author: 'Marco Rossi', rating: 5, title: 'Qualità eccellente di notte', comment: 'Installata sul cantiere Brera: colori nitidi e configurazione rapida via PoE.', status: 'approved' },
        { itemIdx: 0, author: 'Giulia Bianchi', rating: 5, title: 'Supporto impeccabile', comment: 'Il team di Milano ha seguito tutto dalla scelta delle ottiche all’app mobile.', status: 'approved' },
        { itemIdx: 1, author: 'Matteo Esposito', rating: 4, title: 'Silenzioso e affidabile', comment: 'Attivo 24/7 in hotel da due mesi senza nessun riavvio.', status: 'approved' },
        { itemIdx: 2, author: 'Chiara Ferri', rating: 5, title: 'Ottimo switch per impianti PoE', comment: 'Potenza stabile su 12 telecamere e 3 access point aziendali.', status: 'approved' },
        { itemIdx: 3, author: 'Elena Moretti', rating: 5, title: 'Copertura totale in coworking', comment: 'Nessun punto morto e ottimo isolamento della rete ospiti.', status: 'approved' },
        { itemIdx: 4, author: 'Dott. Lorenzo Conti', rating: 5, title: 'Design elegante e veloce', comment: 'Riconoscimento impronta immediato, perfetto per lo studio medico.', status: 'approved' },
        { itemIdx: 5, author: 'Sofia Fontana', rating: 4, title: 'Funziona bene anche offline', comment: 'Le scene luci e sensori rispondono subito senza dipendere dal cloud.', status: 'pending' },
        { itemIdx: 8, author: 'Beatrice De Luca', rating: 5, title: 'Posa pulita e puntuale', comment: 'Consegna puntuale e documentazione tecnica completa a fine lavori.', status: 'approved' },
      ],
      noteLines: [
        'Chiamata completata; richiesto preventivo formale con IVA 22%.',
        'Sopralluogo effettuato presso la sede del cliente; posizioni approvate.',
        'Il cliente chiede pagamento dilazionato su 30/60 giorni fine mese.',
        'Demo serratura smart molto apprezzata; in attesa ok direzione.',
        'Email di follow-up inviata; decisione attesa entro venerdì.',
      ],
      taskTitles: [
        'Inviare preventivo aggiornato Torre Isola',
        'Sollecitare scadenza Ri.Ba. Boutique Navigli',
        'Pianificare squadra tecnica Hotel Villa Medici',
        'Riordinare Access Point Wi-Fi 6 sotto scorta',
        'Confermare rinnovo SLA annuale Gruppo Brera',
        'Emettere ordine cavo Cat6 a Cablaggi Lombardia',
        'Richiamare Osteria Trastevere per sopralluogo',
        'Caricare planimetria finale Capannone Veneto',
        'Approvare ferie estive team installazioni',
        'Esportare XML EN 16931 fatture del mese',
        'Controllo qualità NVR in ingresso magazzino',
        'Inviare link portale clienti a Studio Aurora',
        'Demo sala riunioni smart Architetti Corso',
        'Emettere cedolini e provvigioni venditori',
        'Consegna hardware fase 2 Villa Medici',
        'Confermare ordine stock NordItalia',
        'Rispondere alla recensione in attesa sullo store',
        'Verificare scadenze pagamenti fornitori',
      ],
      subtaskTitles: [
        'Verificare prezzi e IVA con amministrazione',
        'Controllare giacenza magazzino Milano',
        'Far firmare il PDF al responsabile vendite',
        'Inviare link portale clienti via email',
      ],
      timeDescs: [
        'Sopralluogo tecnico e rilievo punti rete',
        'Cablaggio strutturato e installazione hardware',
        'Configurazione VLAN, firewall e app mobile',
        'Collaudo finale e formazione staff',
      ],
      milestoneTitles: [
        'Acconto iniziale e fornitura hardware',
        'Cablaggio e posa in opera impianto',
        'Collaudo finale e consegna chiavi',
      ],
      folderNames: ['Contratti & Accordi', 'Fatture & Documenti Fiscali', 'Schede Tecniche Prodotti'],
      fileNames: [
        'Contratto-Villa-Medici-2026.pdf',
        'Export-Peppol-Trimestre-1.xml',
        'Datasheet-Camera-4K-Pro.pdf',
        'Planimetria-Torre-Isola.pdf',
        'DDT-Magazzino-Milano.pdf',
        'Manuale-SLA-Manutenzione.pdf',
      ],
      periodLabels: ['Febbraio 2026', 'Marzo 2026'],
      shipping: [
        { id: 'ship_standard', nameFa: 'Corriere Standard 48h', nameEn: 'Corriere Standard 48h', descriptionFa: 'Spedizione tracciata in tutta Italia', descriptionEn: 'Spedizione tracciata in tutta Italia', feeCents: 800, freeOverCents: 15000, estimatedDays: '2-3', enabled: true },
        { id: 'ship_express', nameFa: 'Espresso Milano 24h', nameEn: 'Espresso Milano 24h', descriptionFa: 'Consegna rapida giorno successivo', descriptionEn: 'Consegna rapida giorno successivo', feeCents: 1500, freeOverCents: null, estimatedDays: '1', enabled: true },
        { id: 'ship_pickup', nameFa: 'Ritiro in Showroom Milano', nameEn: 'Ritiro in Showroom Milano', descriptionFa: 'Ritiro gratuito presso Via Tortona 37', descriptionEn: 'Ritiro gratuito presso Via Tortona 37', feeCents: 0, freeOverCents: null, estimatedDays: '0-1', enabled: true },
      ],
      leadFormTitles: [
        { titleFa: 'Richiedi Sopralluogo Tecnico Gratuito', titleEn: 'Richiedi Sopralluogo Tecnico Gratuito', desc: 'Lascia i tuoi riferimenti: il nostro team ti ricontatta entro 2 ore lavorative.' },
        { titleFa: 'Listino Rivenditori e Aziende (B2B)', titleEn: 'Listino Rivenditori e Aziende (B2B)', desc: 'Richiedi condizioni riservate per installatori e forniture continuative.' },
      ],
      heroHeadlineFa: 'Sicurezza e Domotica Pro, dalla Fornitura alla Posa',
      heroHeadlineEn: 'Sicurezza e Domotica Pro, dalla Fornitura alla Posa',
      heroSubtitleFa: 'Hardware IP 4K, Wi-Fi 6 e controllo accessi con giacenza di magazzino in tempo reale e portale clienti dedicato.',
      heroSubtitleEn: 'Hardware IP 4K, Wi-Fi 6 e controllo accessi con giacenza di magazzino in tempo reale e portale clienti dedicato.',
      heroCtaFa: 'Sfoglia il Catalogo',
      heroCtaEn: 'Sfoglia il Catalogo',
      testimonials: [
        { name: 'Marco Rossi', role: 'Acquisti · Gruppo Edile Brera', quote: 'Dal preventivo approvato online alla posa finale, ogni passaggio è rimasto tracciato senza email perse.' },
        { name: 'Dott. Lorenzo Conti', role: 'Studio Medico Aurora', quote: 'Serrature smart impeccabili e portale fatture chiarissimo per la nostra segreteria.' },
      ],
      faqs: [
        { q: 'Fornite installazione diretta oltre alla vendita hardware?', a: 'Sì, operiamo con squadre interne in Lombardia, Piemonte, Emilia-Romagna, Veneto e Toscana.' },
        { q: 'Come funziona l’accettazione del preventivo?', a: 'Ogni preventivo include un link sicuro al portale clienti per consultare i dettagli e confermare online.' },
      ],
      activitiesSeed: [
        { event: 'invoice.paid', entityType: 'invoice', summaryFa: 'Fattura Hotel Villa Medici saldata via bonifico bancario.', summaryEn: 'Fattura Hotel Villa Medici saldata via bonifico bancario.', actorFa: 'Giorgia Colombo', actorEn: 'Giorgia Colombo', daysAgo: 1 },
        { event: 'order.fulfilled', entityType: 'order', summaryFa: 'Ordine telecamere Gruppo Brera spedito dal magazzino Milano.', summaryEn: 'Ordine telecamere Gruppo Brera spedito dal magazzino Milano.', actorFa: 'Tommaso Barbieri', actorEn: 'Tommaso Barbieri', daysAgo: 2 },
        { event: 'deal.stage_changed', entityType: 'deal', summaryFa: 'Trattativa Torre Isola spostata in fase Negoziazione.', summaryEn: 'Trattativa Torre Isola spostata in fase Negoziazione.', actorFa: 'Luca Rinaldi', actorEn: 'Luca Rinaldi', daysAgo: 3 },
        { event: 'check.due_soon', entityType: 'treasury', summaryFa: 'Promemoria: 2 effetti/assegni in scadenza entro 5 giorni.', summaryEn: 'Promemoria: 2 effetti/assegni in scadenza entro 5 giorni.', actorFa: 'Tesoreria', actorEn: 'Tesoreria', daysAgo: 0 },
        { event: 'inventory.low_stock', entityType: 'catalog', summaryFa: 'Scorta bassa per Access Point Wi-Fi 6 (sotto soglia riordino).', summaryEn: 'Scorta bassa per Access Point Wi-Fi 6 (sotto soglia riordino).', actorFa: 'Automazione Stock', actorEn: 'Automazione Stock', daysAgo: 1 },
        { event: 'quote.accepted', entityType: 'quote', summaryFa: 'Preventivo controllo accessi Studio Aurora approvato online.', summaryEn: 'Preventivo controllo accessi Studio Aurora approvato online.', actorFa: 'Dott. Lorenzo Conti', actorEn: 'Dott. Lorenzo Conti', daysAgo: 4 },
        { event: 'contract.signed', entityType: 'contract', summaryFa: 'Contratto SLA annuale Gruppo Brera attivato.', summaryEn: 'Contratto SLA annuale Gruppo Brera attivato.', actorFa: 'Marta Pellegrini', actorEn: 'Marta Pellegrini', daysAgo: 6 },
        { event: 'payroll.issued', entityType: 'hr', summaryFa: 'Cedolini del mese emessi per gli 8 collaboratori.', summaryEn: 'Cedolini del mese emessi per gli 8 collaboratori.', actorFa: 'Giorgia Colombo', actorEn: 'Giorgia Colombo', daysAgo: 7 },
      ],
    };
  }

  // English / Global (US)
  return {
    locale: 'en',
    countryCode: 'US',
    brandFa: 'Northstar Smart Gear',
    brandEn: 'Northstar Smart Gear',
    taglineFa: 'Commercial security, Wi-Fi 6 networking & turnkey B2B installations',
    taglineEn: 'Commercial security, Wi-Fi 6 networking & turnkey B2B installations',
    announcementFa: 'Free ground shipping on orders over $150 · Live stock & Customer Portal included',
    announcementEn: 'Free ground shipping on orders over $150 · Live stock & Customer Portal included',
    addressFa: '420 Congress Ave, Suite 800, Austin, TX 78701',
    addressEn: '420 Congress Ave, Suite 800, Austin, TX 78701',
    phone: '+1 (512) 555-0194',
    email: 'sales@northstargear.io',
    taxId: '84-2910472',
    banks: {
      main: 'Mercury Bank',
      pos: 'Chase Business',
      cash: 'Austin Petty Cash',
      mainLabel: 'Operating Account (Mercury)',
      posLabel: 'Card & Stripe Clearing (Chase)',
      cashLabel: 'Austin Office Petty Cash',
    },
    parties: [
      { nameFa: 'Summit Builders LLC', nameEn: 'Summit Builders LLC', contactFa: 'David Carter', contactEn: 'David Carter', email: 'procurement@summitbuilders.io', phone: '+1 512 555 0101', cityFa: 'Austin', cityEn: 'Austin', roles: ['customer'], source: 'referral', leadScore: 93, taxId: '74-1829301' },
      { nameFa: 'Harborview Retail Group', nameEn: 'Harborview Retail Group', contactFa: 'Rachel Kim', contactEn: 'Rachel Kim', email: 'it@harborviewretail.com', phone: '+1 206 555 0114', cityFa: 'Seattle', cityEn: 'Seattle', roles: ['customer'], source: 'inbound', leadScore: 89, taxId: '91-4820193' },
      { nameFa: 'Clearwater Medical Clinic', nameEn: 'Clearwater Medical Clinic', contactFa: 'Dr. Nathan Brooks', contactEn: 'Dr. Nathan Brooks', email: 'ops@clearwaterclinic.org', phone: '+1 312 555 0138', cityFa: 'Chicago', cityEn: 'Chicago', roles: ['customer'], source: 'website', leadScore: 85, taxId: '36-8291045' },
      { nameFa: 'Apex Tech Supply Co.', nameEn: 'Apex Tech Supply Co.', contactFa: 'Hannah Patel', contactEn: 'Hannah Patel', email: 'orders@apextechsupply.com', phone: '+1 303 555 0162', cityFa: 'Denver', cityEn: 'Denver', roles: ['customer', 'vendor'], source: 'partner', leadScore: 95, taxId: '84-9201843' },
      { nameFa: 'Bayside Boutique Hotel', nameEn: 'Bayside Boutique Hotel', contactFa: 'Samuel Wright', contactEn: 'Samuel Wright', email: 'gm@baysidehotel.com', phone: '+1 617 555 0175', cityFa: 'Boston', cityEn: 'Boston', roles: ['customer'], source: 'campaign', leadScore: 81, taxId: '04-7281934' },
      { nameFa: 'Redwood Logistics Park', nameEn: 'Redwood Logistics Park', contactFa: 'Olivia Turner', contactEn: 'Olivia Turner', email: 'security@redwoodlogistics.com', phone: '+1 503 555 0189', cityFa: 'Portland', cityEn: 'Portland', roles: ['customer'], source: 'outbound', leadScore: 87, taxId: '93-1182940' },
      { nameFa: 'Union Coworking Spaces', nameEn: 'Union Coworking Spaces', contactFa: 'Lucas Bennett', contactEn: 'Lucas Bennett', email: 'admin@unioncowork.co', phone: '+1 512 555 0144', cityFa: 'Austin', cityEn: 'Austin', roles: ['customer'], source: 'inbound', leadScore: 76, taxId: '74-9910283' },
      { nameFa: 'Copperleaf Bistro', nameEn: 'Copperleaf Bistro', contactFa: 'Maya Rodriguez', contactEn: 'Maya Rodriguez', email: 'hello@copperleafbistro.com', phone: '+1 415 555 0127', cityFa: 'San Francisco', cityEn: 'San Francisco', roles: ['lead'], source: 'instagram', leadScore: 67, taxId: '' },
      { nameFa: 'Gridline Architects', nameEn: 'Gridline Architects', contactFa: 'Chloe Foster', contactEn: 'Chloe Foster', email: 'studio@gridlinearch.com', phone: '+1 212 555 0153', cityFa: 'New York', cityEn: 'New York', roles: ['lead'], source: 'website', leadScore: 82, taxId: '' },
      { nameFa: 'Heartland Cold Freight', nameEn: 'Heartland Cold Freight', contactFa: 'Ethan Hayes', contactEn: 'Ethan Hayes', email: 'it@heartlandfreight.com', phone: '+1 614 555 0198', cityFa: 'Columbus', cityEn: 'Columbus', roles: ['lead'], source: 'referral', leadScore: 72, taxId: '' },
      { nameFa: 'CopperCore Cabling Inc.', nameEn: 'CopperCore Cabling Inc.', contactFa: 'Greg Simmons', contactEn: 'Greg Simmons', email: 'sales@coppercore.io', phone: '+1 404 555 0110', cityFa: 'Atlanta', cityEn: 'Atlanta', roles: ['vendor'], source: 'direct', leadScore: 90, taxId: '58-2910384' },
      { nameFa: 'Lumia Optics Direct', nameEn: 'Lumia Optics Direct', contactFa: 'Sophia Lin', contactEn: 'Sophia Lin', email: 'supply@lumiaoptics.com', phone: '+1 408 555 0166', cityFa: 'San Jose', cityEn: 'San Jose', roles: ['vendor'], source: 'direct', leadScore: 94, taxId: '94-8291034' },
      { nameFa: 'Great Lakes Integrators', nameEn: 'Great Lakes Integrators', contactFa: 'Ryan Miller', contactEn: 'Ryan Miller', email: 'b2b@greatlakesint.com', phone: '+1 612 555 0121', cityFa: 'Minneapolis', cityEn: 'Minneapolis', roles: ['customer', 'vendor'], source: 'partner', leadScore: 84, taxId: '41-2910482' },
      { nameFa: 'Midtown One Tower', nameEn: 'Midtown One Tower', contactFa: 'Natalie Ross', contactEn: 'Natalie Ross', email: 'facility@midtownone.com', phone: '+1 214 555 0179', cityFa: 'Dallas', cityEn: 'Dallas', roles: ['customer'], source: 'referral', leadScore: 91, taxId: '75-8291043' },
    ],
    categories: [
      { nameFa: 'IP Security Cameras', nameEn: 'IP Security Cameras', slug: 'cameras' },
      { nameFa: 'Networking & Wi-Fi 6', nameEn: 'Networking & Wi-Fi 6', slug: 'networking' },
      { nameFa: 'Smart Access & IoT', nameEn: 'Smart Access & IoT', slug: 'smart-home' },
      { nameFa: 'Installation & SLA', nameEn: 'Installation & SLA', slug: 'services' },
    ],
    catalog: [
      {
        sku: 'CAM-4K-PRO',
        categoryIdx: 0,
        nameFa: '4K AI Smart IP Camera Pro',
        nameEn: '4K AI Smart IP Camera Pro',
        itemType: 'physical',
        priceUsd: 165,
        costUsd: 102,
        trackInventory: true,
        reorderPoint: 12,
        stockBase: 48,
        isFeatured: true,
        descFa: 'Color night vision, AI motion detection, IP67 weatherproof enclosure.',
        descEn: 'Color night vision, AI motion detection, IP67 weatherproof enclosure.',
        variants: [
          { skuSuffix: 'WHT-28', nameFa: 'White · 2.8mm Lens', nameEn: 'White · 2.8mm Lens', attrs: { Color: 'White', Lens: '2.8mm' }, priceDeltaUsd: 0, costUsd: 102, stock: 24 },
          { skuSuffix: 'BLK-28', nameFa: 'Black · 2.8mm Lens', nameEn: 'Black · 2.8mm Lens', attrs: { Color: 'Black', Lens: '2.8mm' }, priceDeltaUsd: 10, costUsd: 106, stock: 16 },
          { skuSuffix: 'BLK-40', nameFa: 'Black · 4.0mm Lens', nameEn: 'Black · 4.0mm Lens', attrs: { Color: 'Black', Lens: '4.0mm' }, priceDeltaUsd: 18, costUsd: 112, stock: 8 },
        ],
      },
      {
        sku: 'NVR-16CH',
        categoryIdx: 0,
        nameFa: '16-Channel PoE NVR Recorder',
        nameEn: '16-Channel PoE NVR Recorder',
        itemType: 'physical',
        priceUsd: 340,
        costUsd: 215,
        trackInventory: true,
        reorderPoint: 6,
        stockBase: 19,
        isFeatured: true,
        descFa: 'Dual SATA bays up to 16TB with simultaneous 4K HDMI output.',
        descEn: 'Dual SATA bays up to 16TB with simultaneous 4K HDMI output.',
      },
      {
        sku: 'SW-24POE',
        categoryIdx: 1,
        nameFa: '24-Port Managed PoE+ Switch',
        nameEn: '24-Port Managed PoE+ Switch',
        itemType: 'physical',
        priceUsd: 290,
        costUsd: 185,
        trackInventory: true,
        reorderPoint: 8,
        stockBase: 14,
        isFeatured: true,
        descFa: '370W PoE power budget designed for commercial security & AP racks.',
        descEn: '370W PoE power budget designed for commercial security & AP racks.',
      },
      {
        sku: 'AP-WIFI6',
        categoryIdx: 1,
        nameFa: 'Enterprise Ceiling Wi-Fi 6 AP',
        nameEn: 'Enterprise Ceiling Wi-Fi 6 AP',
        itemType: 'physical',
        priceUsd: 138,
        costUsd: 88,
        trackInventory: true,
        reorderPoint: 15,
        stockBase: 9,
        isFeatured: true,
        descFa: 'Handles 150 concurrent clients with cloud-managed guest VLANs.',
        descEn: 'Handles 150 concurrent clients with cloud-managed guest VLANs.',
        variants: [
          { skuSuffix: 'STD', nameFa: 'AX3000 Standard', nameEn: 'AX3000 Standard', attrs: { Model: 'AX3000' }, priceDeltaUsd: 0, costUsd: 88, stock: 6 },
          { skuSuffix: 'PRO', nameFa: 'AX5400 Pro', nameEn: 'AX5400 Pro', attrs: { Model: 'AX5400' }, priceDeltaUsd: 42, costUsd: 112, stock: 3 },
        ],
      },
      {
        sku: 'LOCK-BIO',
        categoryIdx: 2,
        nameFa: 'Smart Biometric Office Door Lock',
        nameEn: 'Smart Biometric Office Door Lock',
        itemType: 'physical',
        priceUsd: 210,
        costUsd: 128,
        trackInventory: true,
        reorderPoint: 10,
        stockBase: 26,
        isFeatured: true,
        descFa: 'Fingerprint, RFID badge, PIN & mobile app access control.',
        descEn: 'Fingerprint, RFID badge, PIN & mobile app access control.',
        variants: [
          { skuSuffix: 'SLV', nameFa: 'Matte Silver', nameEn: 'Matte Silver', attrs: { Finish: 'Silver' }, priceDeltaUsd: 0, costUsd: 128, stock: 12 },
          { skuSuffix: 'OBS', nameFa: 'Obsidian Black', nameEn: 'Obsidian Black', attrs: { Finish: 'Black' }, priceDeltaUsd: 12, costUsd: 134, stock: 14 },
        ],
      },
      {
        sku: 'HUB-ZIG',
        categoryIdx: 2,
        nameFa: 'Local Smart Hub (Zigbee / Matter)',
        nameEn: 'Local Smart Hub (Zigbee / Matter)',
        itemType: 'physical',
        priceUsd: 92,
        costUsd: 54,
        trackInventory: true,
        reorderPoint: 10,
        stockBase: 32,
        isFeatured: false,
        descFa: 'Automates lighting, sensors & climate even when internet drops.',
        descEn: 'Automates lighting, sensors & climate even when internet drops.',
      },
      {
        sku: 'RACK-12U',
        categoryIdx: 1,
        nameFa: '12U Glass-Door Wall Rack',
        nameEn: '12U Glass-Door Wall Rack',
        itemType: 'physical',
        priceUsd: 125,
        costUsd: 78,
        trackInventory: true,
        reorderPoint: 5,
        stockBase: 4,
        isFeatured: false,
        descFa: 'Ships with dual cooling fan and 8-outlet surge PDU.',
        descEn: 'Ships with dual cooling fan and 8-outlet surge PDU.',
      },
      {
        sku: 'CBL-CAT6',
        categoryIdx: 1,
        nameFa: 'Pure Copper Cat6 Spool (1000ft)',
        nameEn: 'Pure Copper Cat6 Spool (1000ft)',
        itemType: 'physical',
        priceUsd: 148,
        costUsd: 104,
        trackInventory: true,
        reorderPoint: 10,
        stockBase: 22,
        isFeatured: false,
        descFa: 'Riser-rated solid copper cable for long PoE runs.',
        descEn: 'Riser-rated solid copper cable for long PoE runs.',
      },
      {
        sku: 'SRV-INST-CAM',
        categoryIdx: 3,
        nameFa: 'Turnkey Node Installation (per drop)',
        nameEn: 'Turnkey Node Installation (per drop)',
        itemType: 'service',
        priceUsd: 65,
        costUsd: 20,
        trackInventory: false,
        reorderPoint: 0,
        stockBase: 0,
        isFeatured: true,
        descFa: 'Pulling, termination, certification & mobile app handoff.',
        descEn: 'Pulling, termination, certification & mobile app handoff.',
      },
      {
        sku: 'SRV-AUDIT',
        categoryIdx: 3,
        nameFa: 'On-Site Survey & Network Blueprint',
        nameEn: 'On-Site Survey & Network Blueprint',
        itemType: 'service',
        priceUsd: 280,
        costUsd: 80,
        trackInventory: false,
        reorderPoint: 0,
        stockBase: 0,
        isFeatured: false,
        descFa: 'Coverage heatmap, blind-spot audit & BOM estimation.',
        descEn: 'Coverage heatmap, blind-spot audit & BOM estimation.',
      },
      {
        sku: 'SRV-SLA-M',
        categoryIdx: 3,
        nameFa: 'Monthly SLA Monitoring Retainer',
        nameEn: 'Monthly SLA Monitoring Retainer',
        itemType: 'service',
        priceUsd: 195,
        costUsd: 55,
        trackInventory: false,
        reorderPoint: 0,
        stockBase: 0,
        isFeatured: false,
        descFa: '24/7 uptime monitoring, firmware patches & priority dispatch.',
        descEn: '24/7 uptime monitoring, firmware patches & priority dispatch.',
      },
      {
        sku: 'SRV-TRAIN',
        categoryIdx: 3,
        nameFa: 'Security & Admin Team Onboarding',
        nameEn: 'Security & Admin Team Onboarding',
        itemType: 'service',
        priceUsd: 150,
        costUsd: 40,
        trackInventory: false,
        reorderPoint: 0,
        stockBase: 0,
        isFeatured: false,
        descFa: '4-hour hands-on workshop with quick reference playbook.',
        descEn: '4-hour hands-on workshop with quick reference playbook.',
      },
    ],
    warehouses: [
      { code: 'WH-AUS', nameFa: 'Austin Central Hub', nameEn: 'Austin Central Hub', cityFa: 'Austin', cityEn: 'Austin', address: '420 Congress Ave, Dock B' },
      { code: 'WH-SHW', nameFa: 'Austin Demo Showroom', nameEn: 'Austin Demo Showroom', cityFa: 'Austin', cityEn: 'Austin', address: '118 South Congress' },
      { code: 'WH-CHI', nameFa: 'Chicago Regional Depot', nameEn: 'Chicago Regional Depot', cityFa: 'Chicago', cityEn: 'Chicago', address: '2200 W Fulton St, Unit 4' },
    ],
    deals: [
      { titleFa: 'Midtown One 16-Cam Upgrade', titleEn: 'Midtown One 16-Cam Upgrade', stage: 'negotiation', valueUsd: 4850, probability: 80, closeInDays: 7, partyIdx: 13, ownerIdx: 0 },
      { titleFa: 'Harborview Retail Wi-Fi 6 Rollout', titleEn: 'Harborview Retail Wi-Fi 6 Rollout', stage: 'proposal', valueUsd: 6200, probability: 60, closeInDays: 14, partyIdx: 1, ownerIdx: 1 },
      { titleFa: 'Bayside Hotel Smart Rooms Phase 1', titleEn: 'Bayside Hotel Smart Rooms Phase 1', stage: 'won', valueUsd: 7900, probability: 100, closeInDays: -12, partyIdx: 4, ownerIdx: 0 },
      { titleFa: 'Clearwater Clinic Access Control', titleEn: 'Clearwater Clinic Access Control', stage: 'won', valueUsd: 3450, probability: 100, closeInDays: -25, partyIdx: 2, ownerIdx: 1 },
      { titleFa: 'Redwood Warehouse Surveillance', titleEn: 'Redwood Warehouse Surveillance', stage: 'discovery', valueUsd: 9100, probability: 40, closeInDays: 22, partyIdx: 5, ownerIdx: 0 },
      { titleFa: 'Apex Tech Bulk Switch Order', titleEn: 'Apex Tech Bulk Switch Order', stage: 'won', valueUsd: 5400, probability: 100, closeInDays: -8, partyIdx: 3, ownerIdx: 2 },
      { titleFa: 'Union Cowork LAN Expansion', titleEn: 'Union Cowork LAN Expansion', stage: 'proposal', valueUsd: 2650, probability: 65, closeInDays: 11, partyIdx: 6, ownerIdx: 1 },
      { titleFa: 'Copperleaf Bistro Audio & CCTV', titleEn: 'Copperleaf Bistro Audio & CCTV', stage: 'qualification', valueUsd: 1980, probability: 30, closeInDays: 30, partyIdx: 7, ownerIdx: 2 },
      { titleFa: 'Gridline Smart Studio Refresh', titleEn: 'Gridline Smart Studio Refresh', stage: 'discovery', valueUsd: 3100, probability: 45, closeInDays: 18, partyIdx: 8, ownerIdx: 0 },
      { titleFa: 'Heartland Freight LPR Gates', titleEn: 'Heartland Freight LPR Gates', stage: 'negotiation', valueUsd: 6800, probability: 75, closeInDays: 9, partyIdx: 9, ownerIdx: 1 },
      { titleFa: 'Summit Builders Annual SLA', titleEn: 'Summit Builders Annual SLA', stage: 'won', valueUsd: 2340, probability: 100, closeInDays: -5, partyIdx: 0, ownerIdx: 0 },
      { titleFa: 'Great Lakes Partner Restock', titleEn: 'Great Lakes Partner Restock', stage: 'proposal', valueUsd: 4300, probability: 55, closeInDays: 16, partyIdx: 12, ownerIdx: 2 },
      { titleFa: 'Clearwater Server Rack Refresh', titleEn: 'Clearwater Server Rack Refresh', stage: 'qualification', valueUsd: 1750, probability: 25, closeInDays: 28, partyIdx: 2, ownerIdx: 2 },
      { titleFa: 'Summit West Site Security', titleEn: 'Summit West Site Security', stage: 'lost', valueUsd: 3800, probability: 0, closeInDays: -18, partyIdx: 0, ownerIdx: 1 },
    ],
    projects: [
      { titleFa: 'Bayside Hotel Smart Suite Rollout', titleEn: 'Bayside Hotel Smart Suite Rollout', description: 'Ceiling Wi-Fi 6 and biometric locks across 12 VIP suites', status: 'active', partyIdx: 4, hourlyUsd: 95 },
      { titleFa: 'Summit Builders HQ CCTV Install', titleEn: 'Summit Builders HQ CCTV Install', description: '24 4K cameras, 12U wall rack & security team handoff', status: 'active', partyIdx: 0, hourlyUsd: 105 },
      { titleFa: 'Clearwater Clinic Network Upgrade', titleEn: 'Clearwater Clinic Network Upgrade', description: 'Core PoE+ switch swap and HIPAA-ready VLAN segmentation', status: 'completed', partyIdx: 2, hourlyUsd: 110 },
      { titleFa: 'Redwood Logistics Site Survey', titleEn: 'Redwood Logistics Site Survey', description: 'Loading-dock blind-spot audit and Cat6 run mapping', status: 'planning', partyIdx: 5, hourlyUsd: 98 },
    ],
    contracts: [
      { title: 'Bayside Hotel Smart Room Deployment', status: 'active', billingCycle: 'milestone', totalUsd: 7900, partyIdx: 4, projectIdx: 0, startDaysAgo: 35, endDaysAhead: 55 },
      { title: 'Summit Builders Annual SLA Retainer', status: 'active', billingCycle: 'monthly', totalUsd: 2340, partyIdx: 0, projectIdx: 1, startDaysAgo: 90, endDaysAhead: 275 },
      { title: 'Clearwater Clinic Access Control Build', status: 'completed', billingCycle: 'one_time', totalUsd: 3450, partyIdx: 2, projectIdx: 2, startDaysAgo: 60, endDaysAhead: -10 },
      { title: 'Draft: Midtown One Surveillance Upgrade', status: 'draft', billingCycle: 'milestone', totalUsd: 4850, partyIdx: 13, projectIdx: 3, startDaysAgo: 2, endDaysAhead: 90 },
    ],
    departments: [
      { code: 'SLS', nameFa: 'B2B Sales', nameEn: 'B2B Sales' },
      { code: 'ENG', nameFa: 'Field Engineering', nameEn: 'Field Engineering' },
      { code: 'FIN', nameFa: 'Finance & Ops', nameEn: 'Finance & Ops' },
      { code: 'SUP', nameFa: 'Warehouse & Support', nameEn: 'Warehouse & Support' },
    ],
    employees: [
      { nameFa: 'Jordan Lee', nameEn: 'Jordan Lee', roleFa: 'B2B Sales Lead', roleEn: 'B2B Sales Lead', deptIdx: 0, email: 'jordan@northstargear.io', phone: '+1 512 555 2001', compType: 'fixed_plus_commission', baseUsd: 4200, salesUsd: 16400 },
      { nameFa: 'Maya Lin', nameEn: 'Maya Lin', roleFa: 'Account Executive', roleEn: 'Account Executive', deptIdx: 0, email: 'maya@northstargear.io', phone: '+1 512 555 2002', compType: 'fixed_plus_commission', baseUsd: 3600, salesUsd: 11200 },
      { nameFa: 'Trevor Hall', nameEn: 'Trevor Hall', roleFa: 'Lead Field Engineer', roleEn: 'Lead Field Engineer', deptIdx: 1, email: 'trevor@northstargear.io', phone: '+1 512 555 2003', compType: 'fixed', baseUsd: 4900, salesUsd: 0 },
      { nameFa: 'Caleb Price', nameEn: 'Caleb Price', roleFa: 'Network Technician', roleEn: 'Network Technician', deptIdx: 1, email: 'caleb@northstargear.io', phone: '+1 512 555 2004', compType: 'fixed', baseUsd: 3800, salesUsd: 0 },
      { nameFa: 'Elena Novak', nameEn: 'Elena Novak', roleFa: 'Finance Controller', roleEn: 'Finance Controller', deptIdx: 2, email: 'elena@northstargear.io', phone: '+1 512 555 2005', compType: 'fixed', baseUsd: 5100, salesUsd: 0 },
      { nameFa: 'Priya Nair', nameEn: 'Priya Nair', roleFa: 'Treasury Specialist', roleEn: 'Treasury Specialist', deptIdx: 2, email: 'priya@northstargear.io', phone: '+1 512 555 2006', compType: 'fixed', baseUsd: 3450, salesUsd: 0 },
      { nameFa: 'Owen Grant', nameEn: 'Owen Grant', roleFa: 'Warehouse Lead', roleEn: 'Warehouse Lead', deptIdx: 3, email: 'owen@northstargear.io', phone: '+1 512 555 2007', compType: 'fixed', baseUsd: 3500, salesUsd: 0 },
      { nameFa: 'Sophie Ward', nameEn: 'Sophie Ward', roleFa: 'Customer Success', roleEn: 'Customer Success', deptIdx: 3, email: 'sophie@northstargear.io', phone: '+1 512 555 2008', compType: 'fixed_plus_commission', baseUsd: 3200, salesUsd: 4800 },
    ],
    campaigns: [
      { nameFa: 'Spring Retail Security Bundle', nameEn: 'Spring Retail Security Bundle', channelFa: 'Instagram & SMS', channelEn: 'Instagram & SMS', audienceFa: 'Multi-Site Retailers', audienceEn: 'Multi-Site Retailers', sent: 4200, convBps: 480, status: 'active' },
      { nameFa: 'Enterprise SLA Outreach', nameEn: 'Enterprise SLA Outreach', channelFa: 'LinkedIn & Email', channelEn: 'LinkedIn & Email', audienceFa: 'IT & Facility Leads', audienceEn: 'IT & Facility Leads', sent: 1180, convBps: 620, status: 'active' },
      { nameFa: 'Analog-to-4K Trade-In Drive', nameEn: 'Analog-to-4K Trade-In Drive', channelFa: 'Outbound Calls', channelEn: 'Outbound Calls', audienceFa: 'Past Customers', audienceEn: 'Past Customers', sent: 640, convBps: 890, status: 'completed' },
      { nameFa: 'Smart Building Expo QR Form', nameEn: 'Smart Building Expo QR Form', channelFa: 'QR Lead Form', channelEn: 'QR Lead Form', audienceFa: 'Expo Attendees', audienceEn: 'Expo Attendees', sent: 950, convBps: 540, status: 'active' },
    ],
    expenses: [
      { vendor: 'Congress Plaza Properties', desc: 'Austin office & showroom monthly lease', accountCode: '5100', usd: 2450, status: 'approved', daysAgo: 4 },
      { vendor: 'UPS Freight & Ground', desc: 'Outbound B2B hardware shipments', accountCode: '5200', usd: 310, status: 'approved', daysAgo: 9 },
      { vendor: 'Brightline Digital Agency', desc: 'Paid search & LinkedIn campaign management', accountCode: '5300', usd: 840, status: 'approved', daysAgo: 15 },
      { vendor: 'AWS Cloud Infrastructure', desc: 'Production hosting & encrypted backups', accountCode: '5200', usd: 195, status: 'approved', daysAgo: 20 },
      { vendor: 'Grainger Industrial Supply', desc: 'Fluke testers & field install toolkits', accountCode: '5100', usd: 460, status: 'pending', daysAgo: 3 },
      { vendor: 'Austin Energy & Fiber', desc: 'Office power & redundant fiber line', accountCode: '5100', usd: 290, status: 'approved', daysAgo: 28 },
      { vendor: 'Carter & Cole CPA', desc: 'Quarterly tax compliance & audit review', accountCode: '5200', usd: 520, status: 'approved', daysAgo: 38 },
      { vendor: 'Uline Packaging', desc: 'Shipping cartons & barcode thermal labels', accountCode: '5200', usd: 215, status: 'approved', daysAgo: 47 },
      { vendor: 'Metro Same-Day Courier', desc: 'Urgent job-site hardware drop', accountCode: '5200', usd: 105, status: 'pending', daysAgo: 1 },
      { vendor: 'Congress Plaza Properties', desc: 'Prior month office & showroom lease', accountCode: '5100', usd: 2450, status: 'approved', daysAgo: 34 },
      { vendor: 'Congress Plaza Properties', desc: 'Two months ago office & showroom lease', accountCode: '5100', usd: 2450, status: 'approved', daysAgo: 64 },
      { vendor: 'Brightline Digital Agency', desc: 'Product demo reel & launch assets', accountCode: '5300', usd: 690, status: 'approved', daysAgo: 52 },
    ],
    blogPosts: [
      { slug: 'choose-4k-ip-camera', titleFa: 'Choosing the Right 4K IP Camera for Your Store', titleEn: 'Choosing the Right 4K IP Camera for Your Store', excerptFa: 'Compare 2.8mm vs 4.0mm lenses, color night vision, and PoE budgets.', excerptEn: 'Compare 2.8mm vs 4.0mm lenses, color night vision, and PoE budgets.', bodyFa: 'Picking the right field of view and PoE power budget keeps retail installations crisp, low-maintenance, and future-proof.', bodyEn: 'Picking the right field of view and PoE power budget keeps retail installations crisp, low-maintenance, and future-proof.', catFa: 'Buying Guides', catEn: 'Buying Guides', author: 'Trevor Hall' },
      { slug: 'wifi6-office-guide', titleFa: 'Why Wi-Fi 6 Matters for Growing Offices', titleEn: 'Why Wi-Fi 6 Matters for Growing Offices', excerptFa: 'Eliminate dropped calls and isolate guest traffic with VLANs.', excerptEn: 'Eliminate dropped calls and isolate guest traffic with VLANs.', bodyFa: 'Ceiling-mounted Wi-Fi 6 access points handle 150 concurrent devices smoothly while separating guest traffic from critical business systems.', bodyEn: 'Ceiling-mounted Wi-Fi 6 access points handle 150 concurrent devices smoothly while separating guest traffic from critical business systems.', catFa: 'Networking', catEn: 'Networking', author: 'Caleb Price' },
      { slug: 'smart-access-roi', titleFa: 'ROI of Biometric Access Control in Commercial Sites', titleEn: 'ROI of Biometric Access Control in Commercial Sites', excerptFa: 'Stop re-keying doors and audit entry events effortlessly.', excerptEn: 'Stop re-keying doors and audit entry events effortlessly.', bodyFa: 'Smart locks with fingerprint, RFID, and instant app revocation pay for themselves quickly across clinics, coworking hubs, and branch offices.', bodyEn: 'Smart locks with fingerprint, RFID, and instant app revocation pay for themselves quickly across clinics, coworking hubs, and branch offices.', catFa: 'Smart Office', catEn: 'Smart Office', author: 'Jordan Lee' },
    ],
    reviews: [
      { itemIdx: 0, author: 'David Carter', rating: 5, title: 'Crystal clear at night', comment: 'Deployed on our Austin build site — color night vision exceeded expectations.', status: 'approved' },
      { itemIdx: 0, author: 'Rachel Kim', rating: 5, title: 'Smooth onboarding', comment: 'The Northstar team nailed both the PoE sizing and mobile setup.', status: 'approved' },
      { itemIdx: 1, author: 'Samuel Wright', rating: 4, title: 'Rock-solid NVR', comment: 'Running 24/7 at Bayside Hotel for two months with zero hiccups.', status: 'approved' },
      { itemIdx: 2, author: 'Hannah Patel', rating: 5, title: 'Clean PoE+ management', comment: 'Plenty of power headroom for 12 cameras and 3 ceiling APs.', status: 'approved' },
      { itemIdx: 3, author: 'Lucas Bennett', rating: 5, title: 'Zero dead zones', comment: 'Covered the entire coworking floor with isolated guest Wi-Fi.', status: 'approved' },
      { itemIdx: 4, author: 'Dr. Nathan Brooks', rating: 5, title: 'Fast biometric unlock', comment: 'Instant fingerprint reads and sleek matte finish for our clinic doors.', status: 'approved' },
      { itemIdx: 5, author: 'Chloe Foster', rating: 4, title: 'True local-first hub', comment: 'Lighting scenes keep running even when ISP maintenance hits.', status: 'pending' },
      { itemIdx: 8, author: 'Natalie Ross', rating: 5, title: 'Clean cabling & docs', comment: 'Labeled patch panels and on-time handoff. Highly recommend.', status: 'approved' },
    ],
    noteLines: [
      'Discovery call completed; requested formal quote with itemized hardware.',
      'On-site walkthrough done; camera mounting locations signed off.',
      'Customer asked about Net-30 terms and milestone invoicing.',
      'Live biometric lock demo went great; waiting on final GM approval.',
      'Follow-up email sent; decision expected by end of week.',
    ],
    taskTitles: [
      'Send revised proposal to Midtown One Tower',
      'Follow up on Harborview Retail ACH check',
      'Dispatch field crew to Bayside Hotel phase 2',
      'Reorder Wi-Fi 6 APs (below reorder point)',
      'Finalize Summit Builders annual SLA renewal',
      'Submit Cat6 spool PO to CopperCore Cabling',
      'Schedule survey call with Copperleaf Bistro',
      'Upload Redwood Logistics site map PDF',
      'Approve field engineering PTO requests',
      'Export monthly Peppol UBL invoice packet',
      'Inspect incoming NVR shipment at Austin dock',
      'Share live portal link with Clearwater Clinic',
      'Host smart-room demo with Gridline Architects',
      'Process monthly payslips & sales commissions',
      'Pack hardware crate for Bayside Hotel',
      'Confirm wholesale restock order for Apex Tech',
      'Reply to pending review on storefront',
      'Review upcoming vendor check maturities',
    ],
    subtaskTitles: [
      'Confirm unit pricing and tax rate with finance',
      'Check live stock in Austin Central Hub',
      'Get sales lead sign-off on PDF proposal',
      'Send customer portal link via email',
    ],
    timeDescs: [
      'On-site survey and cable drop mapping',
      'Structured cabling and rack hardware install',
      'VLAN, firewall & mobile app configuration',
      'Final commissioning and staff training',
    ],
    milestoneTitles: [
      'Deposit & core hardware procurement',
      'Cabling & on-site installation',
      'Final QA, training & sign-off',
    ],
    folderNames: ['Contracts & Agreements', 'Invoices & Tax Exports', 'Product Datasheets'],
    fileNames: [
      'Bayside-Hotel-Contract-2026.pdf',
      'Q1-Peppol-UBL-Archive.xml',
      '4K-AI-Camera-Datasheet.pdf',
      'Midtown-One-Site-Plan.pdf',
      'Austin-Dock-Packing-Slip.pdf',
      'SLA-Maintenance-Playbook.pdf',
    ],
    periodLabels: ['February 2026', 'March 2026'],
    shipping: [
      { id: 'ship_standard', nameFa: 'Standard Ground', nameEn: 'Standard Ground', descriptionFa: 'Tracked 2-4 business day delivery', descriptionEn: 'Tracked 2-4 business day delivery', feeCents: 1200, freeOverCents: 15000, estimatedDays: '2-4', enabled: true },
      { id: 'ship_express', nameFa: 'Next-Day Priority Air', nameEn: 'Next-Day Priority Air', descriptionFa: 'Overnight courier dispatch', descriptionEn: 'Overnight courier dispatch', feeCents: 2800, freeOverCents: null, estimatedDays: '1', enabled: true },
      { id: 'ship_pickup', nameFa: 'Austin Warehouse Pickup', nameEn: 'Austin Warehouse Pickup', descriptionFa: 'Free pickup when order is packed', descriptionEn: 'Free pickup when order is packed', feeCents: 0, freeOverCents: null, estimatedDays: '0-1', enabled: true },
    ],
    leadFormTitles: [
      { titleFa: 'Request a Free Site Survey', titleEn: 'Request a Free Site Survey', desc: 'Share your project scope and our engineers will respond within 2 business hours.' },
      { titleFa: 'B2B Reseller & Volume Pricing', titleEn: 'B2B Reseller & Volume Pricing', desc: 'Unlock wholesale tiers, priority stock allocation, and Net-30 terms.' },
    ],
    heroHeadlineFa: 'Commercial Security & Smart Gear, Ready to Deploy',
    heroHeadlineEn: 'Commercial Security & Smart Gear, Ready to Deploy',
    heroSubtitleFa: '4K AI cameras, Wi-Fi 6 networking, and biometric access control — backed by live warehouse stock and a dedicated customer portal.',
    heroSubtitleEn: '4K AI cameras, Wi-Fi 6 networking, and biometric access control — backed by live warehouse stock and a dedicated customer portal.',
    heroCtaFa: 'Browse Catalog',
    heroCtaEn: 'Browse Catalog',
    testimonials: [
      { name: 'David Carter', role: 'Procurement · Summit Builders', quote: 'From online quote acceptance to final commissioning, every step stayed in one clean timeline.' },
      { name: 'Dr. Nathan Brooks', role: 'Clearwater Medical Clinic', quote: 'Biometric doors work flawlessly and the customer portal made billing effortless.' },
    ],
    faqs: [
      { q: 'Do you handle installation in addition to hardware supply?', a: 'Yes — our field crews deploy across Texas, Illinois, Massachusetts, and partner regions nationwide.' },
      { q: 'How do clients approve quotes online?', a: 'Every quote ships with a secure customer portal link where buyers can review line items and accept in one click.' },
    ],
    activitiesSeed: [
      { event: 'invoice.paid', entityType: 'invoice', summaryFa: 'Bayside Hotel invoice paid in full via wire transfer.', summaryEn: 'Bayside Hotel invoice paid in full via wire transfer.', actorFa: 'Elena Novak', actorEn: 'Elena Novak', daysAgo: 1 },
      { event: 'order.fulfilled', entityType: 'order', summaryFa: 'Summit Builders camera order shipped from Austin Hub.', summaryEn: 'Summit Builders camera order shipped from Austin Hub.', actorFa: 'Owen Grant', actorEn: 'Owen Grant', daysAgo: 2 },
      { event: 'deal.stage_changed', entityType: 'deal', summaryFa: 'Midtown One deal moved to Negotiation stage.', summaryEn: 'Midtown One deal moved to Negotiation stage.', actorFa: 'Jordan Lee', actorEn: 'Jordan Lee', daysAgo: 3 },
      { event: 'check.due_soon', entityType: 'treasury', summaryFa: 'Reminder: 2 receivable checks mature within 5 days.', summaryEn: 'Reminder: 2 receivable checks mature within 5 days.', actorFa: 'Treasury', actorEn: 'Treasury', daysAgo: 0 },
      { event: 'inventory.low_stock', entityType: 'catalog', summaryFa: 'Enterprise Wi-Fi 6 AP dropped below reorder threshold.', summaryEn: 'Enterprise Wi-Fi 6 AP dropped below reorder threshold.', actorFa: 'Inventory Bot', actorEn: 'Inventory Bot', daysAgo: 1 },
      { event: 'quote.accepted', entityType: 'quote', summaryFa: 'Clearwater Clinic access control quote accepted via portal.', summaryEn: 'Clearwater Clinic access control quote accepted via portal.', actorFa: 'Dr. Nathan Brooks', actorEn: 'Dr. Nathan Brooks', daysAgo: 4 },
      { event: 'contract.signed', entityType: 'contract', summaryFa: 'Summit Builders annual SLA contract activated.', summaryEn: 'Summit Builders annual SLA contract activated.', actorFa: 'Maya Lin', actorEn: 'Maya Lin', daysAgo: 6 },
      { event: 'payroll.issued', entityType: 'hr', summaryFa: 'Current period payslips issued for 8 team members.', summaryEn: 'Current period payslips issued for 8 team members.', actorFa: 'Elena Novak', actorEn: 'Elena Novak', daysAgo: 7 },
    ],
  };
}

export async function seedShowcaseDemoForOrganization(
  organizationId: string,
  targetLocale: ShowcaseLocale,
  actorName: string,
): Promise<ShowcaseSeedSummary> {
  const [org] = await db
    .select()
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .limit(1);
  if (!org) {
    throw new Error('Organization not found.');
  }

  let [ws] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.organizationId, organizationId))
    .limit(1);

  const pack = getShowcasePack(targetLocale);
  const countryProfile = getCountryProfile(pack.countryCode);
  const taxBps = countryProfile.defaultTaxRateBps;
  const seedTemplate = createInitialWorkspaceState();
  const isFa = targetLocale === 'fa';

  const result = await db.transaction(async (tx) => {
    let workspaceId: string;
    if (!ws) {
      workspaceId = uid('ws');
      const slug = `demo-${targetLocale}-${crypto.randomBytes(3).toString('hex')}`;
      await tx.insert(workspaces).values({
        id: workspaceId,
        organizationId,
        slug,
        nameFa: pack.brandFa,
        nameEn: pack.brandEn,
        locale: pack.locale,
        calendar: countryProfile.calendar,
        currency: countryProfile.currency,
        countryCode: countryProfile.code,
        countryPack: countryProfile.countryPack,
        fiscalYearStartFa: countryProfile.fiscalYearStartFa,
        fiscalYearStartEn: countryProfile.fiscalYearStartEn,
        defaultTaxRateBps: taxBps,
        taxLabelFa: countryProfile.taxLabelFa,
        taxLabelEn: countryProfile.taxLabelEn,
        businessLegalName: isFa ? pack.brandFa : pack.brandEn,
        businessTaxId: pack.taxId,
        timezone: countryProfile.timezone,
        status: 'active',
      });
    } else {
      workspaceId = ws.id;
      await tx
        .update(workspaces)
        .set({
          nameFa: pack.brandFa,
          nameEn: pack.brandEn,
          locale: pack.locale,
          calendar: countryProfile.calendar,
          currency: countryProfile.currency,
          countryCode: countryProfile.code,
          countryPack: countryProfile.countryPack,
          fiscalYearStartFa: countryProfile.fiscalYearStartFa,
          fiscalYearStartEn: countryProfile.fiscalYearStartEn,
          defaultTaxRateBps: taxBps,
          taxLabelFa: countryProfile.taxLabelFa,
          taxLabelEn: countryProfile.taxLabelEn,
          businessLegalName: isFa ? pack.brandFa : pack.brandEn,
          businessTaxId: pack.taxId,
          timezone: countryProfile.timezone,
        })
        .where(eq(workspaces.id, workspaceId));

      // Wipe workspace domain tables cleanly in FK-safe order (keeping users, memberships & sessions intact!)
      await tx.delete(customerPortalTokens).where(eq(customerPortalTokens.workspaceId, workspaceId));
      await tx.delete(storeProductReviews).where(eq(storeProductReviews.workspaceId, workspaceId));
      await tx.delete(storeBlogPosts).where(eq(storeBlogPosts.workspaceId, workspaceId));
      await tx.delete(storePages).where(eq(storePages.workspaceId, workspaceId));
      await tx.delete(storeConfigs).where(eq(storeConfigs.workspaceId, workspaceId));
      await tx.delete(treasuryTransactions).where(eq(treasuryTransactions.workspaceId, workspaceId));
      await tx.delete(treasuryChecks).where(eq(treasuryChecks.workspaceId, workspaceId));
      await tx.delete(treasuryAccounts).where(eq(treasuryAccounts.workspaceId, workspaceId));
      await tx.delete(projectTaskComments).where(eq(projectTaskComments.workspaceId, workspaceId));
      await tx.delete(projectSubtasks).where(eq(projectSubtasks.workspaceId, workspaceId));
      await tx.delete(timeEntries).where(eq(timeEntries.workspaceId, workspaceId));
      await tx.delete(workspaceTasks).where(eq(workspaceTasks.workspaceId, workspaceId));
      await tx.delete(contractMilestones).where(eq(contractMilestones.workspaceId, workspaceId));
      await tx.delete(contracts).where(eq(contracts.workspaceId, workspaceId));
      await tx.delete(workspaceFiles).where(eq(workspaceFiles.workspaceId, workspaceId));
      await tx.delete(fileFolders).where(eq(fileFolders.workspaceId, workspaceId));
      await tx.delete(vendorBillPayments).where(eq(vendorBillPayments.workspaceId, workspaceId));
      await tx.delete(vendorBills).where(eq(vendorBills.workspaceId, workspaceId));
      await tx.delete(purchaseOrders).where(eq(purchaseOrders.workspaceId, workspaceId));
      await tx.delete(stockMovements).where(eq(stockMovements.workspaceId, workspaceId));
      await tx.delete(warehouseStocks).where(eq(warehouseStocks.workspaceId, workspaceId));
      await tx.delete(warehouses).where(eq(warehouses.workspaceId, workspaceId));
      await tx.delete(productVariants).where(eq(productVariants.workspaceId, workspaceId));
      await tx.delete(journalLines).where(eq(journalLines.workspaceId, workspaceId));
      await tx.delete(journalEntries).where(eq(journalEntries.workspaceId, workspaceId));
      await tx.delete(invoicePayments).where(eq(invoicePayments.workspaceId, workspaceId));
      await tx.delete(creditNotes).where(eq(creditNotes.workspaceId, workspaceId));
      await tx.delete(recurringInvoices).where(eq(recurringInvoices.workspaceId, workspaceId));
      await tx.delete(financeExpenses).where(eq(financeExpenses.workspaceId, workspaceId));
      await tx.delete(invoices).where(eq(invoices.workspaceId, workspaceId));
      await tx.delete(financeQuotes).where(eq(financeQuotes.workspaceId, workspaceId));
      await tx.delete(ledgerAccounts).where(eq(ledgerAccounts.workspaceId, workspaceId));
      await tx.delete(projectTasks).where(eq(projectTasks.workspaceId, workspaceId));
      await tx.delete(projects).where(eq(projects.workspaceId, workspaceId));
      await tx.delete(salesOrders).where(eq(salesOrders.workspaceId, workspaceId));
      await tx.delete(partyNotes).where(eq(partyNotes.workspaceId, workspaceId));
      await tx.delete(crmDeals).where(eq(crmDeals.workspaceId, workspaceId));
      await tx.delete(catalogItems).where(eq(catalogItems.workspaceId, workspaceId));
      await tx.delete(productCategories).where(eq(productCategories.workspaceId, workspaceId));
      await tx.delete(parties).where(eq(parties.workspaceId, workspaceId));
      await tx.delete(marketingLeadForms).where(eq(marketingLeadForms.workspaceId, workspaceId));
      await tx.delete(workflowRuns).where(eq(workflowRuns.workspaceId, workspaceId));
      await tx.delete(activities).where(eq(activities.workspaceId, workspaceId));
      await tx.delete(automations).where(eq(automations.workspaceId, workspaceId));
      await tx.delete(hrPayslips).where(eq(hrPayslips.workspaceId, workspaceId));
      await tx.delete(hrSalaryAdvances).where(eq(hrSalaryAdvances.workspaceId, workspaceId));
      await tx.delete(hrLeaveRequests).where(eq(hrLeaveRequests.workspaceId, workspaceId));
      await tx.delete(hrDepartments).where(eq(hrDepartments.workspaceId, workspaceId));
      await tx.delete(hrCustomRoles).where(eq(hrCustomRoles.workspaceId, workspaceId));
      await tx.delete(hrCompensationPlans).where(eq(hrCompensationPlans.workspaceId, workspaceId));
      await tx.delete(employees).where(eq(employees.workspaceId, workspaceId));
      await tx.delete(campaigns).where(eq(campaigns.workspaceId, workspaceId));
      await tx.delete(taxComplianceProfiles).where(eq(taxComplianceProfiles.workspaceId, workspaceId));
      await tx.delete(workspaceModules).where(eq(workspaceModules.workspaceId, workspaceId));
    }

    // 1. Enable all modules for full YouTube showcase
    await tx.insert(workspaceModules).values(
      seedTemplate.modules.map((m) => ({
        id: uid('wmod'),
        workspaceId,
        moduleId: m.id,
        enabled: true,
      })),
    );

    // 2. Chart of Accounts & Tax Profile
    await tx.insert(ledgerAccounts).values(
      DEFAULT_LEDGER_ACCOUNTS.map((acc) => ({
        id: uid('acc'),
        workspaceId,
        code: acc.code,
        nameFa: acc.name.fa,
        nameEn: acc.name.en,
        accountType: acc.type,
        isSystem: acc.isSystem,
      })),
    );

    await tx.insert(taxComplianceProfiles).values({
      workspaceId,
      legalName: isFa ? pack.brandFa : pack.brandEn,
      economicCode: targetLocale === 'fa' ? '411982736451' : pack.taxId,
      nationalId: targetLocale === 'fa' ? pack.taxId : '',
      branchCode: '0000',
      postalCode: targetLocale === 'fa' ? '1599944210' : targetLocale === 'it' ? '20144' : '78701',
      address: isFa ? pack.addressFa : pack.addressEn,
      moadianMemoryId: targetLocale === 'fa' ? 'A4B9C2' : '',
      moadianMode: 'sandbox',
      globalScheme: 'UBL_2_1',
      peppolEndpointId: targetLocale === 'it' ? `0201:${pack.taxId}` : '',
      defaultInvoiceType: 1,
    });

    // 3. Treasury Accounts
    const accMainId = uid('tracc');
    const accPosId = uid('tracc');
    const accCashId = uid('tracc');
    await tx.insert(treasuryAccounts).values([
      {
        id: accMainId,
        workspaceId,
        name: pack.banks.mainLabel,
        kind: 'bank',
        bankName: pack.banks.main,
        accountNumber: targetLocale === 'fa' ? '0109283746001' : targetLocale === 'it' ? 'IT60X0306909606100000123456' : '884120094812',
        iban: targetLocale === 'fa' ? 'IR120120000000010928374601' : targetLocale === 'it' ? 'IT60X0306909606100000123456' : null,
        ledgerAccountCode: '1000',
        openingBalanceCents: toCents(18_500),
        currentBalanceCents: toCents(42_860),
        currency: countryProfile.currency,
        isDefault: true,
        status: 'active',
      },
      {
        id: accPosId,
        workspaceId,
        name: pack.banks.posLabel,
        kind: 'pos',
        bankName: pack.banks.pos,
        accountNumber: targetLocale === 'fa' ? '822-800-441029' : '4401928311',
        ledgerAccountCode: '1000',
        openingBalanceCents: toCents(4_200),
        currentBalanceCents: toCents(11_940),
        currency: countryProfile.currency,
        isDefault: false,
        status: 'active',
      },
      {
        id: accCashId,
        workspaceId,
        name: pack.banks.cashLabel,
        kind: 'cash',
        bankName: null,
        ledgerAccountCode: '1000',
        openingBalanceCents: toCents(1_200),
        currentBalanceCents: toCents(2_150),
        currency: countryProfile.currency,
        isDefault: false,
        status: 'active',
      },
    ]);

    // 4. HR Departments, Custom Roles, Plans & Employees
    const deptIds: string[] = [];
    for (const d of pack.departments) {
      const id = uid('dept');
      deptIds.push(id);
      await tx.insert(hrDepartments).values({
        id,
        workspaceId,
        code: d.code,
        nameFa: d.nameFa,
        nameEn: d.nameEn,
      });
    }

    const salesRoleId = uid('hrole');
    const techRoleId = uid('hrole');
    await tx.insert(hrCustomRoles).values([
      {
        id: salesRoleId,
        workspaceId,
        nameFa: targetLocale === 'fa' ? 'کارشناس فروش سازمانی' : targetLocale === 'it' ? 'Commerciale B2B' : 'B2B Sales Rep',
        nameEn: targetLocale === 'it' ? 'Commerciale B2B' : 'B2B Sales Rep',
        permissions: ['crm:read', 'crm:write', 'sales:read', 'sales:write', 'finance:read'],
        dataScope: 'all',
      },
      {
        id: techRoleId,
        workspaceId,
        nameFa: targetLocale === 'fa' ? 'تکنسین فنی و اجرا' : targetLocale === 'it' ? 'Tecnico Impianti' : 'Field Engineer',
        nameEn: targetLocale === 'it' ? 'Tecnico Impianti' : 'Field Engineer',
        permissions: ['projects:read', 'projects:write', 'inventory:read'],
        dataScope: 'all',
      },
    ]);

    const commPlanId = uid('hcp');
    const fixedPlanId = uid('hcp');
    await tx.insert(hrCompensationPlans).values([
      {
        id: commPlanId,
        workspaceId,
        nameFa: targetLocale === 'fa' ? 'طرح ثابت + پورسانت پلکانی فروش' : targetLocale === 'it' ? 'Fisso + Provvigioni Scaglionate' : 'Base + Tiered Commission',
        nameEn: targetLocale === 'it' ? 'Fisso + Provvigioni Scaglionate' : 'Base + Tiered Commission',
        modelType: 'fixed_plus_commission',
        tierMode: 'marginal',
        defaultBaseSalaryCents: toCents(pack.employees[0].baseUsd),
        flatCommissionBps: 0,
        tiers: [
          { id: 't1', minSalesUsd: 0, maxSalesUsd: 5000, ratePercent: 3 },
          { id: 't2', minSalesUsd: 5000, maxSalesUsd: 15000, ratePercent: 5 },
          { id: 't3', minSalesUsd: 15000, maxSalesUsd: null, ratePercent: 7.5 },
        ],
      },
      {
        id: fixedPlanId,
        workspaceId,
        nameFa: targetLocale === 'fa' ? 'حقوق ثابت تخصصی' : targetLocale === 'it' ? 'Stipendio Fisso' : 'Fixed Salary',
        nameEn: targetLocale === 'it' ? 'Stipendio Fisso' : 'Fixed Salary',
        modelType: 'fixed',
        tierMode: 'flat',
        defaultBaseSalaryCents: toCents(pack.employees[2].baseUsd),
        flatCommissionBps: 0,
        tiers: [],
      },
    ]);

    const empIds: string[] = [];
    for (let i = 0; i < pack.employees.length; i++) {
      const e = pack.employees[i];
      const id = uid('emp');
      empIds.push(id);
      await tx.insert(employees).values({
        id,
        workspaceId,
        employeeCode: `EMP-${101 + i}`,
        nameFa: e.nameFa,
        nameEn: e.nameEn,
        roleFa: e.roleFa,
        roleEn: e.roleEn,
        departmentFa: pack.departments[e.deptIdx].nameFa,
        departmentEn: pack.departments[e.deptIdx].nameEn,
        departmentId: deptIds[e.deptIdx],
        email: e.email,
        phone: e.phone,
        status: 'active',
        customRoleId: e.deptIdx === 0 ? salesRoleId : e.deptIdx === 1 ? techRoleId : null,
        compensationPlanId: e.compType === 'fixed_plus_commission' ? commPlanId : fixedPlanId,
        compensationType: e.compType,
        commissionTierMode: e.compType === 'fixed_plus_commission' ? 'marginal' : 'flat',
        baseSalaryCents: toCents(e.baseUsd),
        monthlySalesCents: toCents(e.salesUsd),
        annualLeaveQuotaDays: 26,
        joinedAt: daysAgo(120 + i * 45),
      });
    }

    // 5. Parties
    const partyIds: string[] = [];
    for (let i = 0; i < pack.parties.length; i++) {
      const p = pack.parties[i];
      const id = uid('pty');
      partyIds.push(id);
      await tx.insert(parties).values({
        id,
        workspaceId,
        code: `PTY-${String(i + 1).padStart(3, '0')}`,
        nameFa: p.nameFa,
        nameEn: p.nameEn,
        contactFa: p.contactFa,
        contactEn: p.contactEn,
        email: p.email,
        phone: p.phone,
        phones: [{ id: uid('ph'), number: p.phone, role: 'primary', contactPerson: isFa ? p.contactFa : p.contactEn }],
        cityFa: p.cityFa,
        cityEn: p.cityEn,
        roles: p.roles,
        source: p.source,
        leadScore: p.leadScore,
        nextFollowUpAt: p.roles.includes('lead') ? daysFromNow(2 + (i % 5)) : null,
        taxId: p.taxId || null,
        taxCountryCode: pack.countryCode,
        lifetimeValueCents: p.roles.includes('customer') ? toCents(2800 + (i % 5) * 2150) : 0,
        createdAt: daysAgo(170 - i * 9),
      });
    }

    // 6. Categories, Catalog, Variants & Warehouses
    const catIds: string[] = [];
    for (const cat of pack.categories) {
      const id = uid('cat');
      catIds.push(id);
      await tx.insert(productCategories).values({
        id,
        workspaceId,
        nameFa: cat.nameFa,
        nameEn: cat.nameEn,
        slug: cat.slug,
      });
    }

    const whIds: string[] = [];
    for (let i = 0; i < pack.warehouses.length; i++) {
      const wh = pack.warehouses[i];
      const id = uid('wh');
      whIds.push(id);
      await tx.insert(warehouses).values({
        id,
        workspaceId,
        code: wh.code,
        nameFa: wh.nameFa,
        nameEn: wh.nameEn,
        cityFa: wh.cityFa,
        cityEn: wh.cityEn,
        address: wh.address,
        isDefault: i === 0,
        status: 'active',
      });
    }

    const itemIds: string[] = [];
    const variantIdsByItem: Record<number, string[]> = {};
    let variantsCount = 0;

    for (let i = 0; i < pack.catalog.length; i++) {
      const c = pack.catalog[i];
      const id = uid('itm');
      itemIds.push(id);
      const hasVariants = Boolean(c.variants && c.variants.length > 0);
      await tx.insert(catalogItems).values({
        id,
        workspaceId,
        sku: c.sku,
        barcode: `6260${String(10000000 + i * 137)}`,
        categoryId: catIds[c.categoryIdx],
        nameFa: c.nameFa,
        nameEn: c.nameEn,
        itemType: c.itemType,
        unitPriceCents: toCents(c.priceUsd),
        costPriceCents: toCents(c.costUsd),
        trackInventory: c.trackInventory,
        hasVariants,
        stockOnHand: c.stockBase,
        stockReserved: c.trackInventory ? Math.min(3, Math.floor(c.stockBase / 5)) : 0,
        reorderPoint: c.reorderPoint,
        isPublished: true,
        isFeatured: c.isFeatured,
        compareAtPriceCents: c.isFeatured && c.itemType === 'physical' ? toCents(Math.round(c.priceUsd * 1.15)) : null,
        storeDescriptionFa: c.descFa,
        storeDescriptionEn: c.descEn,
        storeSlug: c.sku.toLowerCase(),
      });

      if (hasVariants && c.variants) {
        variantIdsByItem[i] = [];
        for (const v of c.variants) {
          const vid = uid('var');
          variantIdsByItem[i].push(vid);
          variantsCount += 1;
          await tx.insert(productVariants).values({
            id: vid,
            workspaceId,
            catalogItemId: id,
            sku: `${c.sku}-${v.skuSuffix}`,
            nameFa: v.nameFa,
            nameEn: v.nameEn,
            attributes: v.attrs,
            priceDeltaCents: toCents(v.priceDeltaUsd),
            costPriceCents: toCents(v.costUsd),
            stockOnHand: v.stock,
            stockReserved: Math.min(2, Math.floor(v.stock / 4)),
          });

          const mainQty = Math.ceil(v.stock * 0.65);
          const shwQty = v.stock - mainQty;
          await tx.insert(warehouseStocks).values([
            { id: uid('whs'), workspaceId, warehouseId: whIds[0], catalogItemId: id, variantId: vid, variantKey: vid, quantityOnHand: mainQty, quantityReserved: 1 },
            { id: uid('whs'), workspaceId, warehouseId: whIds[1], catalogItemId: id, variantId: vid, variantKey: vid, quantityOnHand: shwQty, quantityReserved: 0 },
          ]);
        }
      } else if (c.trackInventory) {
        const q0 = Math.ceil(c.stockBase * 0.6);
        const q1 = Math.ceil(c.stockBase * 0.25);
        const q2 = Math.max(0, c.stockBase - q0 - q1);
        await tx.insert(warehouseStocks).values([
          { id: uid('whs'), workspaceId, warehouseId: whIds[0], catalogItemId: id, variantId: null, variantKey: '', quantityOnHand: q0, quantityReserved: 1 },
          { id: uid('whs'), workspaceId, warehouseId: whIds[1], catalogItemId: id, variantId: null, variantKey: '', quantityOnHand: q1, quantityReserved: 0 },
          { id: uid('whs'), workspaceId, warehouseId: whIds[2], catalogItemId: id, variantId: null, variantKey: '', quantityOnHand: q2, quantityReserved: 0 },
        ]);
      }
    }

    // 7. Purchase Orders, Vendor Bills & Stock Movements
    const vendorIdxs = [10, 11, 3, 12];
    for (let i = 0; i < 4; i++) {
      const poId = uid('po');
      const itmIdx = i % 6;
      const qty = 10 + i * 5;
      const unitCost = toCents(pack.catalog[itmIdx].costUsd);
      const sub = qty * unitCost;
      const tax = Math.round((sub * taxBps) / 10000);
      const tot = sub + tax;
      const status = i < 2 ? 'received' : i === 2 ? 'ordered' : 'draft';
      const billId = i < 3 ? uid('vbill') : null;

      await tx.insert(purchaseOrders).values({
        id: poId,
        workspaceId,
        number: `PO-2026-${101 + i}`,
        vendorId: partyIds[vendorIdxs[i]],
        warehouseId: whIds[i % 2],
        status,
        lines: [{
          itemId: itemIds[itmIdx],
          description: isFa ? pack.catalog[itmIdx].nameFa : pack.catalog[itmIdx].nameEn,
          orderedQty: qty,
          receivedQty: status === 'received' ? qty : 0,
          unitCostCents: unitCost,
        }],
        subtotalCents: sub,
        taxRateBps: taxBps,
        taxCents: tax,
        totalCents: tot,
        expectedDate: i < 2 ? daysAgo(20 - i * 8) : daysFromNow(6 + i * 4),
        linkedBillId: billId,
        createdByName: actorName,
        createdAt: daysAgo(45 - i * 11),
        receivedAt: status === 'received' ? daysAgo(35 - i * 11) : null,
      });

      if (billId) {
        const bStatus = i === 0 ? 'paid' : i === 1 ? 'partial' : 'unpaid';
        const paid = bStatus === 'paid' ? tot : bStatus === 'partial' ? Math.round(tot * 0.5) : 0;
        await tx.insert(vendorBills).values({
          id: billId,
          workspaceId,
          number: `BILL-2026-${201 + i}`,
          vendorId: partyIds[vendorIdxs[i]],
          purchaseOrderId: poId,
          status: bStatus,
          subtotalCents: sub,
          taxRateBps: taxBps,
          taxCents: tax,
          totalCents: tot,
          paidCents: paid,
          issuedAt: daysAgo(38 - i * 11),
          dueDate: i === 2 ? daysFromNow(14) : daysAgo(8 - i * 6),
          paidAt: bStatus === 'paid' ? daysAgo(15) : null,
          createdByName: actorName,
        });
        if (paid > 0) {
          await tx.insert(vendorBillPayments).values({
            id: uid('vbp'),
            workspaceId,
            billId,
            amountCents: paid,
            method: 'bank_transfer',
            reference: `REF-VB-${1000 + i}`,
            paidAt: daysAgo(15 - i * 5),
          });
        }
      }
    }

    for (let i = 0; i < 16; i++) {
      const itmIdx = i % 8;
      await tx.insert(stockMovements).values({
        id: uid('smv'),
        workspaceId,
        number: `MOV-${1001 + i}`,
        movementType: i % 3 === 0 ? 'purchase_in' : i % 3 === 1 ? 'sale_out' : 'transfer',
        catalogItemId: itemIds[itmIdx],
        fromWarehouseId: i % 3 === 0 ? null : whIds[0],
        toWarehouseId: i % 3 === 1 ? null : whIds[i % 2 === 0 ? 1 : 0],
        quantity: 2 + (i % 7),
        referenceType: i % 3 === 0 ? 'po' : 'order',
        note: isFa ? 'تراکنش نمونه انبار برای نمایش ویدیویی' : targetLocale === 'it' ? 'Movimento dimostrativo magazzino' : 'Demo inventory movement',
        createdByName: isFa ? pack.employees[6].nameFa : pack.employees[6].nameEn,
        createdAt: daysAgo(i * 3 + 1),
      });
    }

    // 8. CRM Deals & Party Notes
    const dealIds: string[] = [];
    for (let i = 0; i < pack.deals.length; i++) {
      const d = pack.deals[i];
      const id = uid('deal');
      dealIds.push(id);
      const owner = pack.employees[d.ownerIdx];
      await tx.insert(crmDeals).values({
        id,
        workspaceId,
        code: `DL-${201 + i}`,
        partyId: partyIds[d.partyIdx],
        titleFa: d.titleFa,
        titleEn: d.titleEn,
        stage: d.stage,
        valueCents: toCents(d.valueUsd),
        probability: d.probability,
        expectedCloseAt: d.closeInDays >= 0 ? daysFromNow(d.closeInDays) : daysAgo(-d.closeInDays),
        ownerNameFa: owner.nameFa,
        ownerNameEn: owner.nameEn,
        source: pack.parties[d.partyIdx].source,
        notes: pack.noteLines[i % pack.noteLines.length],
        createdAt: daysAgo(65 - i * 4),
      });
    }

    for (let i = 0; i < 16; i++) {
      const kinds = ['call', 'meeting', 'email', 'note', 'followup'] as const;
      await tx.insert(partyNotes).values({
        id: uid('pnote'),
        workspaceId,
        partyId: partyIds[i % partyIds.length],
        dealId: i < dealIds.length ? dealIds[i] : null,
        kind: kinds[i % kinds.length],
        authorName: isFa ? pack.employees[i % 2].nameFa : pack.employees[i % 2].nameEn,
        content: pack.noteLines[i % pack.noteLines.length],
        followUpAt: i % 3 === 0 ? daysFromNow(2 + (i % 6)) : null,
        createdAt: daysAgo(i * 2 + 1),
      });
    }

    // 9. Projects, Tasks, Subtasks, Time Entries & Contracts
    const projectIds: string[] = [];
    for (let i = 0; i < pack.projects.length; i++) {
      const pr = pack.projects[i];
      const id = uid('prj');
      projectIds.push(id);
      await tx.insert(projects).values({
        id,
        workspaceId,
        code: `PRJ-${301 + i}`,
        titleFa: pr.titleFa,
        titleEn: pr.titleEn,
        description: pr.description,
        partyId: partyIds[pr.partyIdx],
        hourlyRateCents: toCents(pr.hourlyUsd),
        status: pr.status,
        createdAt: daysAgo(70 - i * 16),
      });

      // Project board tasks
      for (let t = 0; t < 2; t++) {
        await tx.insert(projectTasks).values({
          id: uid('ptk'),
          workspaceId,
          projectId: id,
          titleFa: pack.taskTitles[(i * 2 + t) % pack.taskTitles.length],
          titleEn: pack.taskTitles[(i * 2 + t) % pack.taskTitles.length],
          assigneeFa: pack.employees[2 + (t % 2)].nameFa,
          assigneeEn: pack.employees[2 + (t % 2)].nameEn,
          status: pr.status === 'completed' ? 'done' : t === 0 ? 'in_progress' : 'todo',
          priority: t === 0 ? 'high' : 'medium',
          estimatedMinutes: 180 + t * 60,
          dueDate: daysFromNow(3 + i * 3 + t * 2),
        });
      }
    }

    const contractIds: string[] = [];
    for (let i = 0; i < pack.contracts.length; i++) {
      const ct = pack.contracts[i];
      const id = uid('ctr');
      contractIds.push(id);
      await tx.insert(contracts).values({
        id,
        workspaceId,
        number: `CTR-2026-${401 + i}`,
        title: ct.title,
        partyId: partyIds[ct.partyIdx],
        projectId: projectIds[ct.projectIdx],
        dealId: dealIds[i],
        status: ct.status,
        billingCycle: ct.billingCycle,
        totalCents: toCents(ct.totalUsd),
        startDate: daysAgo(ct.startDaysAgo),
        endDate: ct.endDaysAhead >= 0 ? daysFromNow(ct.endDaysAhead) : daysAgo(-ct.endDaysAhead),
        createdByName: actorName,
        createdAt: daysAgo(ct.startDaysAgo + 2),
      });

      const msCount = ct.billingCycle === 'one_time' ? 2 : 3;
      const msAmt = Math.round(toCents(ct.totalUsd) / msCount);
      for (let m = 0; m < msCount; m++) {
        await tx.insert(contractMilestones).values({
          id: uid('cms'),
          workspaceId,
          contractId: id,
          title: pack.milestoneTitles[m % pack.milestoneTitles.length],
          amountCents: msAmt,
          dueDate: m === 0 ? daysAgo(20) : daysFromNow(m * 20),
          status: ct.status === 'completed' || m === 0 ? 'paid' : m === 1 && ct.status === 'active' ? 'pending' : 'pending',
        });
      }
    }

    const wsTaskIds: string[] = [];
    for (let i = 0; i < pack.taskTitles.length; i++) {
      const id = uid('tsk');
      wsTaskIds.push(id);
      const status = i < 5 ? 'todo' : i < 11 ? 'in_progress' : 'done';
      const priority = i % 5 === 0 ? 'urgent' : i % 3 === 0 ? 'high' : i % 2 === 0 ? 'medium' : 'low';
      const due = i < 2 ? daysAgo(1 + i) : i < 7 ? daysFromNow(i - 1) : daysFromNow(4 + (i % 9));
      const assignee = pack.employees[i % pack.employees.length];
      await tx.insert(workspaceTasks).values({
        id,
        workspaceId,
        title: pack.taskTitles[i],
        taskType: (['todo', 'followup', 'call', 'meeting', 'email'] as const)[i % 5],
        status,
        priority,
        entityType: i % 3 === 0 ? 'deal' : i % 3 === 1 ? 'project' : 'party',
        entityId: i % 3 === 0 ? dealIds[i % dealIds.length] : i % 3 === 1 ? projectIds[i % projectIds.length] : partyIds[i % partyIds.length],
        assigneeName: isFa ? assignee.nameFa : assignee.nameEn,
        estimatedMinutes: 60 + (i % 4) * 45,
        dueAt: due,
        completedAt: status === 'done' ? daysAgo(i % 6) : null,
      });
    }

    for (let i = 0; i < 12; i++) {
      await tx.insert(projectSubtasks).values({
        id: uid('sub'),
        workspaceId,
        projectId: projectIds[i % projectIds.length],
        taskId: wsTaskIds[i % wsTaskIds.length],
        title: pack.subtaskTitles[i % pack.subtaskTitles.length],
        completed: i % 2 === 0,
      });
    }

    for (let i = 0; i < 12; i++) {
      const emp = pack.employees[2 + (i % 2)];
      const started = daysAgo(i * 2 + 1);
      await tx.insert(timeEntries).values({
        id: uid('tim'),
        workspaceId,
        projectId: projectIds[i % projectIds.length],
        taskId: wsTaskIds[i % wsTaskIds.length],
        userName: isFa ? emp.nameFa : emp.nameEn,
        description: pack.timeDescs[i % pack.timeDescs.length],
        startedAt: started,
        endedAt: new Date(started.getTime() + (90 + (i % 3) * 60) * 60_000),
        durationMinutes: 90 + (i % 3) * 60,
        billable: i % 4 !== 3,
        hourlyRateCents: toCents(pack.projects[i % projectIds.length].hourlyUsd),
      });
    }

    // 10. Sales Orders & Invoices spread across 6 months (for lush charts!)
    const orderIds: string[] = [];
    const invoiceIds: string[] = [];
    const customerIdxs = [0, 1, 2, 3, 4, 5, 6, 12, 13];
    const orderAgeSchedule = [
      165, 148, 132, 118, 102, 89, 76, 65, 54, 44, 35, 28, 21, 15, 10, 6, 3, 1,
    ];

    for (let i = 0; i < orderAgeSchedule.length; i++) {
      const ordId = uid('ord');
      orderIds.push(ordId);
      const custIdx = customerIdxs[i % customerIdxs.length];
      const itemA = i % 8;
      const itemB = 8 + (i % 3);
      const qtyA = 2 + (i % 6);
      const qtyB = 1 + (i % 3);
      const priceA = toCents(pack.catalog[itemA].priceUsd);
      const priceB = toCents(pack.catalog[itemB].priceUsd);
      const lines = [
        { itemId: itemIds[itemA], description: isFa ? pack.catalog[itemA].nameFa : pack.catalog[itemA].nameEn, quantity: qtyA, unitPriceCents: priceA },
        { itemId: itemIds[itemB], description: isFa ? pack.catalog[itemB].nameFa : pack.catalog[itemB].nameEn, quantity: qtyB, unitPriceCents: priceB },
      ];
      const sub = qtyA * priceA + qtyB * priceB;
      const tax = Math.round((sub * taxBps) / 10000);
      const tot = sub + tax;
      const status = i === 17 ? 'draft' : i === 16 ? 'confirmed' : i === 5 ? 'cancelled' : 'fulfilled';
      const createdAt = daysAgo(orderAgeSchedule[i]);
      const invId = status === 'cancelled' || status === 'draft' ? null : uid('inv');

      await tx.insert(salesOrders).values({
        id: ordId,
        workspaceId,
        number: `SO-2026-${1001 + i}`,
        partyId: partyIds[custIdx],
        warehouseId: whIds[i % 2],
        status,
        lines,
        subtotalCents: sub,
        taxRateBps: taxBps,
        taxCents: tax,
        totalCents: tot,
        linkedInvoiceId: invId,
        linkedProjectId: i < 4 ? projectIds[i] : null,
        createdAt,
        confirmedAt: status === 'draft' ? null : createdAt,
      });

      if (invId) {
        invoiceIds.push(invId);
        const invStatus = i < 12 ? 'paid' : i < 15 ? 'partial' : 'unpaid';
        const paidCents = invStatus === 'paid' ? tot : invStatus === 'partial' ? Math.round(tot * 0.45) : 0;
        const dueDate = invStatus === 'unpaid' ? daysFromNow(12) : daysAgo(Math.max(1, orderAgeSchedule[i] - 20));
        await tx.insert(invoices).values({
          id: invId,
          workspaceId,
          number: `INV-2026-${2001 + i}`,
          partyId: partyIds[custIdx],
          orderId: ordId,
          projectId: i < 4 ? projectIds[i] : null,
          status: invStatus,
          subtotalCents: sub,
          taxRateBps: taxBps,
          taxCents: tax,
          totalCents: tot,
          paidCents,
          countryPack: countryProfile.countryPack,
          issuedAt: createdAt,
          dueDate,
          paidAt: invStatus === 'paid' ? daysAgo(Math.max(0, orderAgeSchedule[i] - 6)) : null,
          lines,
          customerTaxId: pack.parties[custIdx].taxId || null,
          customerCountryCode: pack.countryCode,
        });

        if (paidCents > 0) {
          await tx.insert(invoicePayments).values({
            id: uid('pay'),
            workspaceId,
            invoiceId: invId,
            amountCents: paidCents,
            method: i % 3 === 0 ? 'card' : 'bank_transfer',
            reference: `TXN-${50010 + i}`,
            paidAt: daysAgo(Math.max(0, orderAgeSchedule[i] - 5)),
          });
        }

        // Balanced Journal Entry for paid/partial invoices
        const jeId = uid('je');
        await tx.insert(journalEntries).values({
          id: jeId,
          workspaceId,
          reference: `INV-2026-${2001 + i}`,
          descriptionFa: `ثبت درآمد فروش فاکتور INV-2026-${2001 + i}`,
          descriptionEn: `Sales revenue recognition for INV-2026-${2001 + i}`,
          createdAt,
        });
        await tx.insert(journalLines).values([
          { id: uid('jl'), workspaceId, entryId: jeId, accountCode: '1100', accountNameFa: 'حساب‌های دریافتنی', accountNameEn: 'Accounts Receivable', debitCents: tot, creditCents: 0 },
          { id: uid('jl'), workspaceId, entryId: jeId, accountCode: '4000', accountNameFa: 'درآمد فروش', accountNameEn: 'Sales Revenue', debitCents: 0, creditCents: sub },
          { id: uid('jl'), workspaceId, entryId: jeId, accountCode: '2100', accountNameFa: 'مالیات بر ارزش افزوده', accountNameEn: 'Tax Payable', debitCents: 0, creditCents: tax },
        ]);
      }
    }

    // 11. Credit Notes, Quotes, Recurring Invoices & Expenses
    if (invoiceIds.length >= 2) {
      await tx.insert(creditNotes).values([
        {
          id: uid('cn'),
          workspaceId,
          number: 'CN-2026-001',
          invoiceId: invoiceIds[0],
          partyId: partyIds[0],
          reason: isFa ? 'تخفیف توافقی همکاری فصلی' : targetLocale === 'it' ? 'Sconto commerciale trimestrale' : 'Quarterly partner rebate',
          subtotalCents: toCents(120),
          taxRateBps: taxBps,
          taxCents: Math.round((toCents(120) * taxBps) / 10000),
          totalCents: toCents(120) + Math.round((toCents(120) * taxBps) / 10000),
          arReducedCents: toCents(120),
          createdByName: actorName,
          issuedAt: daysAgo(18),
        },
        {
          id: uid('cn'),
          workspaceId,
          number: 'CN-2026-002',
          invoiceId: invoiceIds[1],
          partyId: partyIds[1],
          reason: isFa ? 'مرجوعی ۱ عدد کابل اضافه' : targetLocale === 'it' ? 'Reso 1 matassa eccedente' : 'Return of 1 extra spool',
          subtotalCents: toCents(148),
          taxRateBps: taxBps,
          taxCents: Math.round((toCents(148) * taxBps) / 10000),
          totalCents: toCents(148) + Math.round((toCents(148) * taxBps) / 10000),
          refundCents: toCents(148),
          createdByName: actorName,
          issuedAt: daysAgo(9),
        },
      ]);
    }

    const quoteStatuses = ['sent', 'accepted', 'converted', 'draft', 'sent', 'declined'] as const;
    for (let i = 0; i < 6; i++) {
      const custIdx = customerIdxs[i];
      const itmIdx = i % 6;
      const qty = 3 + i;
      const unit = toCents(pack.catalog[itmIdx].priceUsd);
      const sub = qty * unit;
      const tax = Math.round((sub * taxBps) / 10000);
      await tx.insert(financeQuotes).values({
        id: uid('qt'),
        workspaceId,
        number: `QT-2026-${301 + i}`,
        partyId: partyIds[custIdx],
        status: quoteStatuses[i],
        lines: [{ itemId: itemIds[itmIdx], description: isFa ? pack.catalog[itmIdx].nameFa : pack.catalog[itmIdx].nameEn, quantity: qty, unitPriceCents: unit }],
        subtotalCents: sub,
        taxRateBps: taxBps,
        taxCents: tax,
        totalCents: sub + tax,
        validUntil: daysFromNow(10 + i * 5),
        createdAt: daysAgo(24 - i * 3),
      });
    }

    for (let i = 0; i < 4; i++) {
      const sub = toCents(pack.catalog[10].priceUsd);
      const tax = Math.round((sub * taxBps) / 10000);
      await tx.insert(recurringInvoices).values({
        id: uid('rec'),
        workspaceId,
        title: `${isFa ? pack.catalog[10].nameFa : pack.catalog[10].nameEn} · ${isFa ? pack.parties[i].nameFa : pack.parties[i].nameEn}`,
        partyId: partyIds[i],
        frequency: i % 2 === 0 ? 'monthly' : 'quarterly',
        lines: [{ itemId: itemIds[10], description: isFa ? pack.catalog[10].nameFa : pack.catalog[10].nameEn, quantity: 1, unitPriceCents: sub }],
        subtotalCents: sub,
        taxRateBps: taxBps,
        taxCents: tax,
        totalCents: sub + tax,
        status: i === 3 ? 'paused' : 'active',
        nextRunDate: daysFromNow(5 + i * 7),
        lastGeneratedAt: daysAgo(25),
        generatedCount: 3 + i,
        createdByName: actorName,
      });
    }

    for (let i = 0; i < pack.expenses.length; i++) {
      const ex = pack.expenses[i];
      await tx.insert(financeExpenses).values({
        id: uid('exp'),
        workspaceId,
        number: `EXP-2026-${501 + i}`,
        vendorName: ex.vendor,
        description: ex.desc,
        accountCode: ex.accountCode,
        projectId: i % 3 === 0 ? projectIds[i % projectIds.length] : null,
        amountCents: toCents(ex.usd),
        status: ex.status,
        expenseDate: daysAgo(ex.daysAgo),
        createdByName: actorName,
        approvedAt: ex.status === 'approved' ? daysAgo(Math.max(0, ex.daysAgo - 1)) : null,
      });
    }

    // 12. Treasury Checks (Sayadi for Iran, Checks/Ri.Ba. for IT/US!) & Transactions
    const checkStatuses = ['cleared', 'cleared', 'in_bank', 'registered', 'registered', 'bounced', 'cleared', 'registered', 'in_bank', 'registered'] as const;
    for (let i = 0; i < 10; i++) {
      const direction = i % 3 === 0 ? 'payable' : 'receivable';
      const st = checkStatuses[i];
      const party = pack.parties[i % pack.parties.length];
      await tx.insert(treasuryChecks).values({
        id: uid('chk'),
        workspaceId,
        direction,
        checkNumber: `${targetLocale === 'fa' ? '884' : '400'}${120 + i * 7}`,
        sayadId: targetLocale === 'fa' ? `1987654321098${100 + i}` : null,
        bankName: i % 2 === 0 ? pack.banks.main : pack.banks.pos,
        issuerName: isFa ? party.nameFa : party.nameEn,
        partyId: partyIds[i % partyIds.length],
        invoiceId: i < invoiceIds.length ? invoiceIds[i] : null,
        treasuryAccountId: accMainId,
        amountCents: toCents(950 + i * 480),
        issueDate: daysAgo(30 - i * 2),
        dueDate: st === 'bounced' ? daysAgo(4) : st === 'cleared' ? daysAgo(8 + i) : i % 2 === 0 ? daysFromNow(3) : daysFromNow(11 + i * 2),
        status: st,
        clearedAt: st === 'cleared' ? daysAgo(6) : null,
        notes: isFa ? 'ثبت‌شده در چرخه تسویه دمو' : targetLocale === 'it' ? 'Scadenza registrata in tesoreria' : 'Recorded in demo treasury schedule',
        createdByName: actorName,
      });
    }

    for (let i = 0; i < 16; i++) {
      const dir = i % 4 === 0 ? 'transfer' : i % 2 === 0 ? 'inflow' : 'outflow';
      await tx.insert(treasuryTransactions).values({
        id: uid('trx'),
        workspaceId,
        treasuryAccountId: dir === 'outflow' ? accMainId : i % 3 === 0 ? accPosId : accMainId,
        counterpartAccountId: dir === 'transfer' ? accPosId : null,
        direction: dir,
        amountCents: toCents(dir === 'transfer' ? 1500 : 420 + i * 230),
        reference: `TRX-2026-${901 + i}`,
        description: dir === 'inflow'
          ? (isFa ? 'واریز تسویه فاکتور مشتری' : targetLocale === 'it' ? 'Incasso fattura cliente' : 'Customer invoice settlement')
          : dir === 'outflow'
            ? (isFa ? 'پرداخت هزینه / تأمین‌کننده' : targetLocale === 'it' ? 'Pagamento fornitore' : 'Vendor / operating disbursement')
            : (isFa ? 'انتقال داخلی بین حساب‌ها' : targetLocale === 'it' ? 'Giroconto interno' : 'Internal treasury transfer'),
        partyId: dir === 'transfer' ? null : partyIds[i % partyIds.length],
        reconciled: i < 12,
        reconciledAt: i < 12 ? daysAgo(i * 2) : null,
        txDate: daysAgo(i * 3 + 1),
        createdByName: actorName,
      });
    }

    // 13. HR Leaves, Salary Advances & Payslips
    for (let i = 0; i < 6; i++) {
      await tx.insert(hrLeaveRequests).values({
        id: uid('lvr'),
        workspaceId,
        employeeId: empIds[i],
        leaveType: i % 3 === 0 ? 'sick' : 'annual',
        durationUnit: i === 4 ? 'hourly' : 'daily',
        startDate: daysFromNow(i * 2 - 3),
        endDate: daysFromNow(i * 2 - 1),
        hoursCount: i === 4 ? 3 : null,
        reason: isFa ? 'درخواست مرخصی استحقاقی / شخصی' : targetLocale === 'it' ? 'Richiesta ferie personali' : 'Personal PTO request',
        status: i < 2 ? 'pending' : i < 5 ? 'approved' : 'rejected',
        reviewedByName: i >= 2 ? actorName : null,
        reviewedAt: i >= 2 ? daysAgo(2) : null,
      });
    }

    for (let i = 0; i < 4; i++) {
      await tx.insert(hrSalaryAdvances).values({
        id: uid('adv'),
        workspaceId,
        number: `ADV-2026-${601 + i}`,
        employeeId: empIds[i + 1],
        amountCents: toCents(350 + i * 150),
        reason: isFa ? 'درخواست مساعده میان‌ماه' : targetLocale === 'it' ? 'Anticipo stipendio mensile' : 'Mid-month salary advance',
        repaymentMonth: pack.periodLabels[1],
        status: i === 0 ? 'pending' : i === 1 ? 'approved' : 'paid',
        reviewedByName: i > 0 ? actorName : null,
        paidAt: i >= 2 ? daysAgo(12) : null,
      });
    }

    let payslipsCount = 0;
    for (let pIdx = 0; pIdx < 2; pIdx++) {
      for (let i = 0; i < 5; i++) {
        const emp = pack.employees[i];
        const base = toCents(emp.baseUsd);
        const comm = emp.compType === 'fixed_plus_commission' ? toCents(Math.round(emp.salesUsd * 0.045)) : 0;
        const bonus = i === 0 ? toCents(180) : 0;
        payslipsCount += 1;
        await tx.insert(hrPayslips).values({
          id: uid('psl'),
          workspaceId,
          number: `PAY-${pIdx + 1}-${701 + i}`,
          employeeId: empIds[i],
          periodLabel: pack.periodLabels[pIdx],
          baseSalaryCents: base,
          salesVolumeCents: toCents(emp.salesUsd),
          commissionCents: comm,
          bonusCents: bonus,
          advanceDeductionCents: 0,
          otherDeductionCents: 0,
          netPayableCents: base + comm + bonus,
          status: pIdx === 0 ? 'paid' : 'issued',
          issuedByName: actorName,
          issuedAt: daysAgo(pIdx === 0 ? 32 : 2),
          paidAt: pIdx === 0 ? daysAgo(29) : null,
        });
      }
    }

    // 14. Campaigns, Lead Forms, Automations & Workflow Runs
    const campIds: string[] = [];
    for (const cm of pack.campaigns) {
      const id = uid('cmp');
      campIds.push(id);
      await tx.insert(campaigns).values({
        id,
        workspaceId,
        nameFa: cm.nameFa,
        nameEn: cm.nameEn,
        channelFa: cm.channelFa,
        channelEn: cm.channelEn,
        audienceFa: cm.audienceFa,
        audienceEn: cm.audienceEn,
        sentCount: cm.sent,
        conversionRateBps: cm.convBps,
        status: cm.status,
        launchedAt: daysAgo(20),
      });
    }

    for (let i = 0; i < pack.leadFormTitles.length; i++) {
      const lf = pack.leadFormTitles[i];
      await tx.insert(marketingLeadForms).values({
        id: uid('mlf'),
        workspaceId,
        slug: `demo-${targetLocale}-${i + 1}-${crypto.randomBytes(2).toString('hex')}`,
        titleFa: lf.titleFa,
        titleEn: lf.titleEn,
        description: lf.desc,
        defaultSource: i === 0 ? 'website' : 'partner',
        campaignId: campIds[i],
        active: true,
        submissionsCount: 18 + i * 14,
      });
    }

    const ruleIds: string[] = [];
    for (const rule of seedTemplate.automations) {
      const id = uid('aut');
      ruleIds.push(id);
      await tx.insert(automations).values({
        id,
        workspaceId,
        ruleKey: rule.id,
        nameFa: rule.name.fa,
        nameEn: rule.name.en,
        triggerEvent: rule.triggerEvent,
        conditionFa: rule.conditionLabel.fa,
        conditionEn: rule.conditionLabel.en,
        actionFa: rule.actionLabel.fa,
        actionEn: rule.actionLabel.en,
        targetModule: rule.targetModule,
        enabled: true,
        runsCount: 4 + (ruleIds.length * 3),
        isCustom: false,
        actionType: 'builtin',
        actionConfig: {},
      });
    }

    for (let i = 0; i < Math.min(8, ruleIds.length * 2); i++) {
      const rule = seedTemplate.automations[i % seedTemplate.automations.length];
      await tx.insert(workflowRuns).values({
        id: uid('wfr'),
        workspaceId,
        ruleId: ruleIds[i % ruleIds.length],
        ruleNameFa: rule.name.fa,
        ruleNameEn: rule.name.en,
        triggerEvent: rule.triggerEvent,
        actionType: 'builtin',
        status: 'success',
        summaryFa: `اجرای خودکار قانون «${rule.name.fa}» با موفقیت انجام شد.`,
        summaryEn: `Rule "${rule.name.en}" executed cleanly.`,
        durationMs: 42 + i * 11,
        createdAt: daysAgo(i),
      });
    }

    // 15. Files & Folders (metadata showcase)
    const folderIds: string[] = [];
    for (const fname of pack.folderNames) {
      const id = uid('fld');
      folderIds.push(id);
      await tx.insert(fileFolders).values({
        id,
        workspaceId,
        name: fname,
        createdByName: actorName,
      });
    }

    for (let i = 0; i < pack.fileNames.length; i++) {
      const fn = pack.fileNames[i];
      await tx.insert(workspaceFiles).values({
        id: uid('fil'),
        workspaceId,
        folderId: folderIds[i % folderIds.length],
        name: fn,
        mimeType: fn.endsWith('.xml') ? 'application/xml' : fn.endsWith('.xlsx') ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/pdf',
        sizeBytes: 185_000 + i * 94_000,
        currentVersion: 1,
        storageDriver: 'local',
        storageKey: `demo-showcase/${workspaceId}/${fn}`,
        uploadedByName: actorName,
        createdAt: daysAgo(i * 4 + 2),
      });
    }

    // 16. Storefront Config, Pages, Reviews & Blog Posts
    const storeSlug = `showcase-${targetLocale}-${crypto.randomBytes(2).toString('hex')}`;
    await tx.insert(storeConfigs).values({
      id: uid('stc'),
      workspaceId,
      slug: storeSlug,
      domainVerificationToken: `brandyar-verify=${crypto.randomBytes(10).toString('hex')}`,
      enabled: true,
      themeId: 'minimal_apple',
      brandNameFa: pack.brandFa,
      brandNameEn: pack.brandEn,
      taglineFa: pack.taglineFa,
      taglineEn: pack.taglineEn,
      accentColor: '#0071e3',
      buttonStyle: 'pill',
      announcementFa: pack.announcementFa,
      announcementEn: pack.announcementEn,
      contactPhone: pack.phone,
      contactEmail: pack.email,
      contactAddressFa: pack.addressFa,
      contactAddressEn: pack.addressEn,
      seoTitleFa: pack.brandFa,
      seoTitleEn: pack.brandEn,
      seoDescriptionFa: pack.taglineFa,
      seoDescriptionEn: pack.taglineEn,
      shippingMethods: pack.shipping,
      enableCod: true,
      enableOnlineQuoteAccept: true,
    });

    const homeSections: StoredSectionBlock[] = [
      {
        id: 'sec_hero',
        type: 'hero',
        visible: true,
        settings: {
          headlineFa: pack.heroHeadlineFa,
          headlineEn: pack.heroHeadlineEn,
          subtitleFa: pack.heroSubtitleFa,
          subtitleEn: pack.heroSubtitleEn,
          ctaLabelFa: pack.heroCtaFa,
          ctaLabelEn: pack.heroCtaEn,
        },
      },
      { id: 'sec_categories', type: 'categories', visible: true, settings: {} },
      { id: 'sec_featured', type: 'featured_products', visible: true, settings: { showFeaturedFirst: true } },
      { id: 'sec_trust', type: 'trust_badges', visible: true, settings: {} },
      {
        id: 'sec_testimonials',
        type: 'testimonials',
        visible: true,
        settings: { items: pack.testimonials },
      },
      { id: 'sec_faq', type: 'faq', visible: true, settings: { items: pack.faqs } },
      { id: 'sec_blog', type: 'blog_posts', visible: true, settings: {} },
    ];

    await tx.insert(storePages).values([
      {
        id: uid('spg'),
        workspaceId,
        slug: 'home',
        titleFa: targetLocale === 'fa' ? 'صفحه اصلی' : targetLocale === 'it' ? 'Home' : 'Home',
        titleEn: 'Home',
        isHome: true,
        published: true,
        showInNav: true,
        sortOrder: 0,
        sections: homeSections,
      },
      {
        id: uid('spg'),
        workspaceId,
        slug: 'about',
        titleFa: targetLocale === 'fa' ? 'درباره ما' : targetLocale === 'it' ? 'Chi Siamo' : 'About Us',
        titleEn: targetLocale === 'it' ? 'Chi Siamo' : 'About Us',
        isHome: false,
        published: true,
        showInNav: true,
        sortOrder: 1,
        sections: [
          {
            id: 'sec_about_text',
            type: 'rich_text',
            visible: true,
            settings: {
              titleFa: pack.brandFa,
              titleEn: pack.brandEn,
              bodyFa: pack.taglineFa,
              bodyEn: pack.taglineEn,
            },
          },
        ],
      },
    ]);

    for (const rv of pack.reviews) {
      await tx.insert(storeProductReviews).values({
        id: uid('rev'),
        workspaceId,
        catalogItemId: itemIds[rv.itemIdx],
        authorName: rv.author,
        rating: rv.rating,
        title: rv.title,
        comment: rv.comment,
        verifiedPurchase: true,
        status: rv.status,
      });
    }

    for (let i = 0; i < pack.blogPosts.length; i++) {
      const bp = pack.blogPosts[i];
      await tx.insert(storeBlogPosts).values({
        id: uid('blg'),
        workspaceId,
        slug: bp.slug,
        titleFa: bp.titleFa,
        titleEn: bp.titleEn,
        excerptFa: bp.excerptFa,
        excerptEn: bp.excerptEn,
        bodyFa: bp.bodyFa,
        bodyEn: bp.bodyEn,
        categoryFa: bp.catFa,
        categoryEn: bp.catEn,
        authorName: bp.author,
        published: true,
        publishedAt: daysAgo(12 - i * 4),
      });
    }

    // 17. Customer Portal Tokens for live demo links (store SHA-256 hash only)
    for (let i = 0; i < 2; i++) {
      const rawToken = `br_demo_${crypto.randomBytes(16).toString('hex')}`;
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      await tx.insert(customerPortalTokens).values({
        id: uid('cpt'),
        workspaceId,
        partyId: partyIds[i],
        label:
          targetLocale === 'fa'
            ? `لینک پورتال مشتری دمو ${i + 1}`
            : targetLocale === 'it'
              ? `Link portale cliente demo ${i + 1}`
              : `Demo customer portal link ${i + 1}`,
        tokenHash,
        tokenPrefix: rawToken.slice(0, 12),
        expiresAt: daysFromNow(180),
        createdByName: actorName || 'Platform Admin',
      });
    }

    // 18. Recent Event Bus Activities
    for (const act of pack.activitiesSeed) {
      await tx.insert(activities).values({
        id: uid('act'),
        workspaceId,
        entityType: act.entityType,
        entityId: workspaceId,
        actorType: 'user',
        actorNameFa: act.actorFa,
        actorNameEn: act.actorEn,
        eventName: act.event,
        summaryFa: act.summaryFa,
        summaryEn: act.summaryEn,
        createdAt: daysAgo(act.daysAgo),
      });
    }

    return {
      workspaceId,
      storeSlug,
      counts: {
        parties: partyIds.length,
        deals: dealIds.length,
        products: itemIds.length,
        variants: variantsCount,
        warehouses: whIds.length,
        purchaseOrders: 4,
        orders: orderIds.length,
        quotes: 6,
        invoices: invoiceIds.length,
        expenses: pack.expenses.length,
        treasuryAccounts: 3,
        treasuryChecks: 10,
        projects: projectIds.length,
        tasks: wsTaskIds.length,
        contracts: contractIds.length,
        employees: empIds.length,
        payslips: payslipsCount,
        campaigns: campIds.length,
        blogPosts: pack.blogPosts.length,
        reviews: pack.reviews.length,
        activities: pack.activitiesSeed.length,
      },
    };
  });

  return {
    organizationId,
    workspaceId: result.workspaceId,
    locale: targetLocale,
    brandName: isFa ? pack.brandFa : pack.brandEn,
    storeSlug: result.storeSlug,
    counts: result.counts,
  };
}
