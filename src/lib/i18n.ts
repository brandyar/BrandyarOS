import type {
  AccountType,
  ContractBillingCycle,
  ContractMilestoneStatus,
  ContractStatus,
  ExpenseStatus,
  Locale,
  ModuleId,
  PartyNoteKind,
  PartySource,
  PaymentMethod,
  PlatformLanguage,
  PurchaseOrderStatus,
  QuoteStatus,
  RecurringFrequency,
  RecurringScheduleStatus,
  StockMovementType,
  TaskPriority,
  TextDirection,
  VendorBillStatus,
  WorkspaceRole,
} from '../types/os';

export type UiCategory =
  | 'navigation'
  | 'modules'
  | 'auth'
  | 'crm'
  | 'operations'
  | 'settings'
  | 'platform'
  | 'errors';

export const UI_STRINGS = {
  fa: {
    // --- Navigation, Sidebar & Shell ---
    brand: 'برندیار',
    workspace: 'فضای کاری',
    overview: 'نمای کلی',
    modules: 'ماژول‌ها',
    settings: 'تنظیمات',
    platformAdmin: 'پلتفرم',
    coreModulesGroup: 'بخش‌ها',
    systemGroup: 'سیستم',
    yourWorkspaces: 'فضاهای کاری شما',
    newWorkspace: 'ساخت فضای کاری جدید',
    createWorkspaceTitle: 'ایجاد فضای کاری جدید',
    createWorkspaceDesc:
      'فضای کاری جدید زیرمجموعه همین سازمان ساخته می‌شود و داده‌ها، ماژول‌ها و اعضای کاملاً مجزا خواهد داشت.',
    workspaceBranchLabel: 'نام فضای کاری / شعبه',
    workspaceBranchPlaceholder: 'مثلاً شعبه دبی یا واحد لجستیک',
    creatingEllipsis: 'در حال ایجاد...',
    signOut: 'خروج',
    superAdminBadge: 'سوپر ادمین',
    quickSwitch: 'تنظیم سریع بازار',
    iranPresetShort: 'ایران · شمسی',
    globalPresetShort: 'جهانی · USD',
    globalPreset: 'جهانی (EN · میلادی · USD)',
    iranPreset: 'ایران (FA · شمسی · تومان)',
    searchPlaceholder: 'جستجو در کل فضای کاری...',
    searchLivePlaceholder:
      'جستجوی زنده در مشتریان، سفارش‌ها، کالاها، پروژه‌ها و فاکتورها...',
    searchingDatabase: 'در حال جستجو در دیتابیس...',
    searchFooterHint: 'نتایج بر اساس ماژول‌های فعال و نقش RBAC شما فیلتر می‌شوند',
    searchSettingsMeta: 'تنظیمات و امنیت حساب',
    searchPlatformMeta: 'کنترل سرور و سازمان‌ها',
    searchShortcut: '⌘K',
    noResults: 'موردی یافت نشد.',

    // --- Sidebar & Ecosystem Module Names / Packs ---
    mod_crm: 'مشتریان',
    mod_sales: 'فروش',
    mod_inventory: 'انبار و کالا',
    mod_projects: 'پروژه‌ها',
    mod_finance: 'مالی',
    mod_automation: 'خودکارسازی',
    mod_hr: 'منابع انسانی',
    mod_marketing: 'بازاریابی',
    mod_website: 'فروشگاه و سایت',
    modCatCore: 'هسته عملیاتی',
    modCatCommerce: 'تجارت و فروش',
    modCatOperations: 'عملیات و تحویل',
    modCatFinance: 'مالی و حسابداری',
    modCatPlatform: 'پلتفرم و هوشمندی',
    modCatGrowth: 'رشد و تیم',
    modDesc_crm:
      'مخاطبان، شرکت‌ها، سرنخ‌ها و پرونده یکپارچه طرف‌های حساب (مشتری و تأمین‌کننده).',
    modDesc_sales:
      'ثبت سفارش‌های ترکیبی (کالا + خدمت) و انتشار خودکار رویدادهای عملیاتی به سایر ماژول‌ها.',
    modDesc_inventory:
      'مدیریت کالاهای فیزیکی، رزرواسیون خودکار هنگام تأیید سفارش و هشدار نقطه سفارش.',
    modDesc_projects:
      'ساخت خودکار پروژه و تسک‌های اجرایی برای اقلام خدماتی پس از تأیید سفارش.',
    modDesc_finance:
      'صدور خودکار فاکتور با نرخ مالیات بسته کشوری و ثبت سند در دفتر کل دوطرفه.',
    modDesc_automation:
      'قوانین رویدادمحور بین ماژول‌ها بدون نیاز به کدنویسی و مطابق با دسترسی‌های فضای کاری.',
    modDesc_hr:
      'مدیریت پرونده کارکنان، دپارتمان‌ها، وضعیت حضور و ساختار گزارش‌دهی.',
    modDesc_marketing:
      'کمپین‌های ایمیل و پیامک متصل به سگمنت‌های مشتریان و سرنخ‌های CRM.',
    modDesc_website:
      'فروشگاه آنلاین متصل به انبار، صفحه‌ساز ماژولار با قالب‌های قابل تعویض و پرتال اختصاصی مشتریان.',
    packIranName: 'بسته بومی‌سازی ایران (Iran Pack)',
    packIranMeta: 'مالیات ۱۰٪ · تقویم شمسی · تومان/ریال · آماده شاپرک و مودیان',
    packIranDesc:
      'تنظیم خودکار نرخ مالیات بر ارزش افزوده، استاندارد فاکتور داخلی و سال مالی فروردین بدون تغییر در هسته.',
    packGlobalName: 'بسته استاندارد جهانی (Global Pack)',
    packGlobalMeta: 'مالیات ۸.۵٪ · تقویم میلادی · USD/EUR · آماده Stripe و ISO',
    packGlobalDesc:
      'تنظیم نرخ مالیات بین‌المللی، شماره‌گذاری استاندارد ISO و تطابق با درگاه‌های پرداخت جهانی.',
    packIranShort: 'بسته ایران (۱۰٪)',
    packGlobalShort: 'بسته جهانی (۸.۵٪)',

    // --- Auth & Onboarding ---
    authTagline: 'سیستم‌عامل جامع کسب‌وکار',
    authHeroTitle: 'همه ابزارهای کسب‌وکار. یک هسته یکپارچه.',
    authHeroDesc:
      'مدیریت یکپارچه ارتباط با مشتری، فروش، انبار، پروژه‌ها و حسابداری دوطرفه در فضاهای کاری مجزا با کنترل دسترسی پیشرفته و تقویم دوزبانه.',
    authCloudFooter: 'برندیار کلود · زیرساخت ابری چندسازمانی',
    authSelfHostedFooter: 'برندیار · نسخه سازمانی مستقل',
    authTabRegister: 'ساخت سازمان',
    authTabLogin: 'ورود',
    authTabInvite: 'لینک دعوت',
    authTitleBootstrap: 'راه‌اندازی اولیه سوپر ادمین',
    authDescBootstrap:
      'اولین حساب کاربری به‌طور خودکار دسترسی سوپر ادمین پلتفرم دریافت می‌کند.',
    authTitleRegister: 'ایجاد سازمان و فضای کاری',
    authDescRegister:
      'سازمان و فضای کاری اختصاصی خود را در چند ثانیه راه‌اندازی کنید.',
    authTitleLogin: 'ورود به فضای کاری',
    authDescLogin: 'ایمیل و رمز عبور خود را وارد کنید.',
    authDescLoginLocked:
      'ثبت‌نام عمومی توسط مدیر سرور محدود شده است. وارد شوید یا از لینک دعوت استفاده کنید.',
    authTitleInvite: 'عضویت با کد یا لینک دعوت',
    authDescInvite:
      'کد یا لینک دعوت ارسال‌شده توسط مدیر سازمان را وارد کنید.',
    authInviteCodeLabel: 'کد دعوت',
    authInviteCodePlaceholder: 'کد یا توکن دعوت را اینجا جای‌گذاری کنید...',
    authVerifyInviteBtn: 'بررسی کد دعوت',
    authVerifyingInvite: 'در حال بررسی دعوت‌نامه...',
    authOrgWorkspaceLabel: 'سازمان / فضای کاری',
    authInvitedEmailLabel: 'ایمیل دعوت‌شده',
    authAssignedRoleLabel: 'نقش دسترسی',
    authFullNameLabel: 'نام و نام خانوادگی',
    authFullNamePlaceholder: 'مثلاً آرش کاظمی',
    authOrgNameLabel: 'نام سازمان',
    authOrgNamePlaceholder: 'مثلاً هلدینگ اطلس',
    authFirstWorkspaceLabel: 'فضای کاری اول',
    authFirstWorkspacePlaceholder: 'مثلاً شعبه تهران',
    authWorkEmailLabel: 'ایمیل کاری',
    authPasswordLabel: 'رمز عبور (حداقل ۸ کاراکتر)',
    authExistingPasswordLabel: 'رمز عبور حساب فعلی شما',
    authStartingPresetLabel: 'بسته بازار شروع',
    authChangeCodeBtn: 'تغییر کد',
    authConnecting: 'در حال ارتباط با سرور...',
    authSubmitRegister: 'ساخت سازمان و ورود',
    authSubmitLogin: 'ورود',
    authSubmitInvite: 'پذیرش دعوت و ورود',

    // --- Common Actions & Statuses ---
    all: 'همه',
    close: 'بستن',
    cancel: 'انصراف',
    save: 'ذخیره',
    savingEllipsis: 'در حال ثبت...',
    create: 'ایجاد',
    remove: 'حذف',
    actions: 'عملیات',
    status: 'وضعیت',
    name: 'نام',
    emailLabel: 'ایمیل',
    phoneLabel: 'تلفن',
    created: 'تاریخ ثبت',
    youLabel: 'شما',
    copied: 'کپی شد',
    enabled: 'فعال',
    disabled: 'غیرفعال',
    active: 'فعال',
    suspended: 'معلق',
    completed: 'تکمیل‌شده',
    draft: 'پیش‌نویس',
    confirmed: 'تأیید شده',
    paid: 'تسویه‌شده',
    cancelled: 'لغوشده',
    markPaid: 'پرداخت‌شده',
    unpaid: 'در انتظار پرداخت',
    todo: 'در صف',
    in_progress: 'در حال اجرا',
    done: 'انجام‌شده',

    // --- Overview, Sales, Inventory, Projects, Finance, Modules, Automation, HR, Marketing ---
    newOrder: 'سفارش ترکیبی جدید',
    confirmOrder: 'تأیید سفارش و اجرای رویدادها',
    recordPayment: 'ثبت پرداخت فاکتور',
    physicalProduct: 'کالای فیزیکی',
    serviceItem: 'خدمت اجرایی',
    digitalItem: 'محصول دیجیتال',
    kpiRevenue: 'درآمد تسویه‌شده',
    kpiReceivable: 'حساب‌های دریافتنی',
    kpiActiveProjects: 'پروژه‌های فعال',
    kpiLowStock: 'کالاهای نزدیک اتمام',
    recentEvents: 'رویدادهای زنده هسته (Event Bus)',
    recentOrders: 'آخرین سفارش‌ها',
    viewAll: 'مشاهده همه',
    hybridFlowTitle: 'آزمایش سناریوی طلایی ترکیبی',
    hybridFlowDesc:
      'با تأیید یک سفارش شامل «کالا + خدمت»، واکنش همزمان انبار، پروژه و دفتر کل مالی را ببینید. می‌توانید ماژول‌ها را از بخش «ماژول‌ها» خاموش و روشن کنید.',
    goToSales: 'رفتن به سفارش‌ها',
    orderNumber: 'شماره سفارش',
    party: 'مشتری / طرف حساب',
    itemsSummary: 'اقلام سفارش',
    total: 'مبلغ کل',
    subtotal: 'جمع جزء',
    tax: 'مالیات',
    sku: 'کد کالا',
    type: 'نوع',
    unitPrice: 'قیمت واحد',
    onHand: 'موجودی فیزیکی',
    reserved: 'رزرو شده',
    available: 'قابل فروش',
    reorderPoint: 'نقطه سفارش',
    restock: 'شارژ موجودی (+۵)',
    lowStockAlert: 'نیاز به تأمین',
    healthyStock: 'موجودی مناسب',
    linkedOrder: 'سفارش مرتبط',
    tasks: 'وظایف تحویل',
    completeProject: 'تکمیل پروژه',
    newProject: 'پروژه جدید',
    newTask: 'تسک جدید',
    allProjectsFilter: 'همه پروژه‌ها',
    projectsViewKanban: 'تابلو کار',
    projectsViewList: 'لیست',
    projectsViewTime: 'ثبت زمان',
    projectsKpiActive: 'پروژه‌های فعال',
    projectsKpiTasksDone: 'تسک‌های تکمیل‌شده',
    projectsKpiLoggedHours: 'مجموع ساعات ثبت‌شده',
    projectsKpiUnbilledValue: 'ارزش ساعات فاکتورنشده',
    projectsKpiLiveTimer: 'تایمر زنده',
    projectsTimerIdle: 'آماده ثبت زمان',
    projectsTimerRunning: 'در حال اجرا',
    projectsStartTimer: 'شروع تایمر',
    projectsStopTimer: 'توقف و ثبت',
    projectsLogManual: 'ثبت دستی زمان',
    projectsManualTab: 'ثبت دستی',
    projectsLiveTab: 'تایمر زنده',
    projectsHourlyRate: 'نرخ ساعتی',
    projectsPerHour: '/ساعت',
    projectsTaskTitleLabel: 'عنوان تسک',
    projectsTaskTitlePh: 'مثلاً طراحی معماری API پرداخت',
    projectsAssigneeLabel: 'مسئول انجام',
    projectsAssigneePh: 'مثلاً سارا احمدی',
    projectsPriorityLabel: 'اولویت',
    projectsEstimateHoursLabel: 'تخمین (ساعت)',
    projectsDueDateLabel: 'سررسید',
    projectsProjectTitleLabel: 'عنوان پروژه',
    projectsProjectTitlePh: 'مثلاً پیاده‌سازی پرتال مشتریان',
    projectsProjectDescLabel: 'توضیحات و محدوده پروژه',
    projectsProjectDescPh: 'اهداف تحویل و شرح کوتاه پروژه...',
    projectsSubtasksLabel: 'زیرتسک‌ها',
    projectsAddSubtaskPh: 'افزودن زیرتسک جدید...',
    projectsNoTasksInCol: 'تسکی در این ستون نیست',
    projectsNoProjectsYet: 'هنوز پروژه‌ای ایجاد نشده است.',
    projectsSelectTaskOptional: 'انتخاب تسک (اختیاری)',
    projectsWorkDescPh: 'روی چه بخشی کار می‌کنید؟',
    projectsDurationMinPh: 'مدت (دقیقه)',
    projectsBillableLabel: 'قابل‌فاکتور',
    projectsNonBillableLabel: 'غیرقابل‌فاکتور',
    projectsUnbilledLabel: 'فاکتورنشده',
    projectsInvoicedLabel: 'فاکتورشده',
    projectsGenerateInvoiceBtn: 'صدور فاکتور ساعات کار',
    projectsReadyToInvoiceTitle: 'ساعات آماده صدور فاکتور',
    projectsNoTimeEntries: 'هنوز زمانی برای پروژه‌ها ثبت نشده است.',
    projectsColProjectTask: 'پروژه / تسک',
    projectsColWorkDesc: 'شرح فعالیت',
    projectsColMember: 'کاربر',
    projectsColDuration: 'مدت',
    projectsColAmount: 'مبلغ',
    projectsColBilling: 'وضعیت فاکتور',
    projectsSourceProject: 'پروژه',
    prio_low: 'کم',
    prio_medium: 'متوسط',
    prio_high: 'بالا',
    prio_urgent: 'فوری',
    invoicesTab: 'فاکتورها',
    quotesTab: 'پیش‌فاکتورها',
    creditNotesTab: 'اعلامیه بستانکار',
    recurringTab: 'فاکتور دوره‌ای',
    expensesTab: 'هزینه‌ها',
    accountsTab: 'سرفصل حساب‌ها',
    statementsTab: 'صورت‌های مالی',
    ledgerTab: 'دفتر کل',
    invoiceNumber: 'شماره فاکتور',
    issuedAt: 'تاریخ صدور',
    account: 'سرفصل حساب',
    debit: 'بدهکار',
    credit: 'بستانکار',
    finPartialStatus: 'پرداخت جزئی',
    finPaidAmount: 'پرداخت‌شده',
    finRemainingBalance: 'مانده بدهی',
    finKpiRevenue: 'کل درآمد شناسایی‌شده',
    finKpiExpenses: 'هزینه‌های تأییدشده',
    finKpiNetProfit: 'سود (زیان) خالص',
    finKpiCashBalance: 'موجودی نقد و بانک',
    finKpiReceivables: 'مطالبات جاری (AR)',
    finNewQuoteBtn: 'پیش‌فاکتور جدید',
    finNewExpenseBtn: 'ثبت هزینه جدید',
    finNewAccountBtn: 'افزودن حساب جدید',
    finRecordPaymentBtn: 'ثبت پرداخت',
    finPrintPreviewBtn: 'چاپ / PDF',
    finPaymentHistoryTitle: 'تاریخچه پرداخت‌ها',
    finPaymentAmountLabel: 'مبلغ پرداخت',
    finPaymentMethodLabel: 'روش پرداخت',
    finPaymentRefLabel: 'شماره پیگیری / ارجاع',
    finPaymentRefPh: 'مثلاً شماره تراکنش بانکی یا شبا',
    finPaymentNoteLabel: 'توضیح پرداخت',
    finPaymentNotePh: 'یادداشت اختیاری...',
    finPayFullRemainingBtn: 'تکمیل کل مانده',
    finQuoteNumber: 'شماره پیش‌فاکتور',
    finValidUntil: 'اعتبار تا',
    finConvertToInvoiceBtn: 'تبدیل به فاکتور',
    finNoQuotesYet: 'هنوز پیش‌فاکتوری صادر نشده است.',
    finQuoteLinesLabel: 'اقلام پیش‌فاکتور',
    finQuoteLineDescPh: 'شرح کالا یا خدمت...',
    finQuoteFromCatalogPh: 'انتخاب سریع از کاتالوگ (اختیاری)',
    finQuoteNotesPh: 'شرایط تحویل، گارانتی یا توضیحات...',
    finSourceQuote: 'پیش‌فاکتور',
    finExpenseNumber: 'شماره سند هزینه',
    finVendorLabel: 'تأمین‌کننده / طرف هزینه',
    finVendorPh: 'مثلاً سرور ابری، پیمانکار شبکه...',
    finExpenseDescLabel: 'شرح هزینه',
    finExpenseDescPh: 'توضیح کوتاه بابت خرید یا هزینه...',
    finExpenseAccountLabel: 'سرفصل هزینه',
    finExpenseProjectLabel: 'اتصال به پروژه (اختیاری)',
    finNoProjectOption: 'عمومی / بدون پروژه',
    finExpenseDateLabel: 'تاریخ هزینه',
    finReceiptRefLabel: 'شماره رسید / فاکتور خرید',
    finReceiptRefPh: 'مثلاً REC-1042',
    finApproveNowCheck: 'تأیید فوری و ثبت خودکار سند در دفتر کل',
    finApproveBtn: 'تأیید و سند زدن',
    finRejectBtn: 'رد کردن',
    finNoExpensesYet: 'هنوز هزینه‌ای ثبت نشده است.',
    finAccountCodeLabel: 'کد حساب',
    finAccountCodePh: 'مثلاً 5500',
    finAccountNameFaLabel: 'نام فارسی سرفصل',
    finAccountNameFaPh: 'مثلاً هزینه سفر و مأموریت',
    finAccountNameEnLabel: 'نام انگلیسی سرفصل',
    finAccountNameEnPh: 'e.g. Travel & Field Expenses',
    finAccountTypeLabel: 'ماهیت حساب',
    finAccountBalanceCol: 'مانده حساب',
    finSystemAccountLabel: 'سیستمی',
    finCustomAccountLabel: 'سفارشی',
    finPnlTitle: 'صورت سود و زیان (P&L)',
    finPnlSubtitle: 'محاسبه‌شده مستقیم از اسناد متوازن دفتر کل',
    finPnlRevenueSection: 'درآمدها',
    finPnlExpensesSection: 'هزینه‌های عملیاتی',
    finPnlTotalRevenue: 'جمع کل درآمدها',
    finPnlTotalExpenses: 'جمع کل هزینه‌ها',
    finPnlNetIncome: 'سود (زیان) خالص دوره',
    finPnlMargin: 'حاشیه سود',
    finBalanceSheetTitle: 'ترازنامه (Balance Sheet)',
    finBalanceSheetSubtitle: 'دارایی‌ها = بدهی‌ها + حقوق صاحبان سهام',
    finAssetsSection: 'دارایی‌ها',
    finLiabilitiesSection: 'بدهی‌ها',
    finEquitySection: 'حقوق صاحبان سهام',
    finCurrentPeriodEarnings: 'سود (زیان) انباشته دوره جاری',
    finTotalAssets: 'جمع دارایی‌ها',
    finTotalLiabEquity: 'جمع بدهی‌ها و حقوق صاحبان سهام',
    finBalancedCheck: 'ترازنامه متوازن است',
    finArAgingTitle: 'تحلیل سنی مطالبات (AR Aging)',
    finAging0_30: 'جاری (۰ تا ۳۰ روز)',
    finAging31_60: '۳۱ تا ۶۰ روز',
    finAging61_90: '۶۱ تا ۹۰ روز',
    finAging90Plus: 'بیش از ۹۰ روز',
    finStatusCredited: 'عودت / بستانکارشده',
    finCreditedAmount: 'بستانکار / عودت‌شده',
    finIssueCreditNoteBtn: 'صدور اعلامیه بستانکار / عودت',
    finCreditNoteTitle: 'صدور اعلامیه بستانکار و بازپرداخت',
    finCreditNoteNumber: 'شماره اعلامیه',
    finCreditReasonLabel: 'علت تخفیف / عودت یا اصلاحیه',
    finCreditReasonPh: 'مثلاً اصلاح ردیف خدمات، تخفیف توافقی یا بازگشت کالا...',
    finCreditFullCheck: 'صدور اعلامیه برای کل مانده قابل‌عودت فاکتور',
    finCreditAmountLabel: 'مبلغ کل اعلامیه (با احتساب مالیات)',
    finCreditRefundHint: 'بازپرداخت نقدی به مشتری (نقد و بانک ۱۰۱۰)',
    finCreditArHint: 'کاهش از مانده مطالبات (حساب دریافتنی ۱۱۰۰)',
    finNoCreditNotesYet: 'هنوز اعلامیه بستانکار یا بازپرداختی ثبت نشده است.',
    finSourceInvoice: 'فاکتور مرجع',
    finNewRecurringBtn: 'برنامه فاکتور دوره‌ای جدید',
    finRunDueNowBtn: 'اجرای همه سررسیدها',
    finGenerateNowBtn: 'صدور فوری فاکتور',
    finRecurringTitleLabel: 'عنوان اشتراک / قرارداد دوره‌ای',
    finRecurringTitlePh: 'مثلاً اشتراک ماهانه پشتیبانی و هاستینگ',
    finRecurringFreqLabel: 'دوره تکرار',
    finFreq_weekly: 'هفتگی',
    finFreq_monthly: 'ماهانه',
    finFreq_quarterly: 'فصلی (۳ ماهه)',
    finFreq_annual: 'سالانه',
    finRecurringStatus_active: 'فعال',
    finRecurringStatus_paused: 'متوقف‌شده',
    finRecurringStatus_completed: 'پایان‌یافته',
    finNextRunDate: 'اجرای بعدی',
    finEndDateOptional: 'تاریخ پایان (اختیاری)',
    finGeneratedCountLabel: 'تعداد صدور',
    finPauseScheduleBtn: 'توقف',
    finResumeScheduleBtn: 'ادامه',
    finConfirmDeleteSchedule: 'حذف برنامه',
    finNoRecurringYet: 'هنوز برنامه فاکتور دوره‌ای تعریف نشده است.',
    finDueBadge: 'سررسید اجرا',
    finCashFlowTitle: 'صورت جریان وجوه نقد (Cash Flow)',
    finCashFlowSubtitle: 'گردش واقعی وجوه ورودی و خروجی در حساب نقد و بانک عملیاتی (۱۰۱۰)',
    finCashInflowsLabel: 'جریان‌های نقدی ورودی (وصول مطالبات)',
    finCashCollectionsItem: 'دریافت‌های ثبت‌شده از مشتریان',
    finCashOutflowsLabel: 'جریان‌های نقدی خروجی',
    finCashExpensesItem: 'پرداخت هزینه‌های عملیاتی تأییدشده',
    finCashRefundsItem: 'بازپرداخت نقدی اعلامیه‌های بستانکار',
    finNetCashFlowLabel: 'خالص تغییر در وجه نقد دوره',
    finEndingCashCheck: 'مانده نهایی نقد و بانک (۱۰۱۰)',
    finPrintDocInvoice: 'فاکتور رسمی فروش و خدمات',
    finPrintDocQuote: 'پیش‌فاکتور و برآورد قیمت',
    finPrintBilledTo: 'صدور برای (خریدار)',
    finPrintIssuedBy: 'صادرکننده (فروشنده)',
    finPrintDueDate: 'سررسید پرداخت',
    finPrintActionBtn: 'چاپ یا ذخیره PDF',
    finPrintPackNotice: 'محاسبه مالیات بر اساس بسته بومی فعال فضای کاری',
    accType_asset: 'دارایی',
    accType_liability: 'بدهی',
    accType_equity: 'حقوق صاحبان سهام',
    accType_revenue: 'درآمد',
    accType_expense: 'هزینه',
    quote_draft: 'پیش‌نویس',
    quote_sent: 'ارسال‌شده',
    quote_accepted: 'تأیید مشتری',
    quote_declined: 'ردشده',
    quote_converted: 'تبدیل به فاکتور',
    exp_pending: 'در انتظار تأیید',
    exp_approved: 'تأیید و ثبت‌شده',
    exp_rejected: 'ردشده',
    payMethod_bank_transfer: 'انتقال بانکی / شبا',
    payMethod_card: 'کارت‌خوان / درگاه',
    payMethod_cash: 'نقدی',
    payMethod_check: 'چک',
    enabledModulesTitle: 'اکوسیستم ماژول‌های برندیار',
    enabledModulesSubtitle:
      'هر کسب‌وکار فقط ماژول‌های موردنیاز خود را فعال می‌کند. تغییرات بلافاصله در سایدبار، ماتریس دسترسی و گذرگاه رویداد اعمال می‌شود.',
    requiredBy: 'پیش‌نیاز برای',
    dependencies: 'وابستگی‌ها',
    optionalLinks: 'تعامل اختیاری با',
    emits: 'رویدادهای خروجی',
    subscribes: 'رویدادهای ورودی',
    countryPacksTitle: 'بسته‌های بومی‌سازی و بازارچه (Country Packs)',
    activePack: 'بسته فعال',
    activatePack: 'فعال‌سازی بسته',
    automationTitle: 'موتور خودکارسازی رویدادمحور',
    automationSubtitle:
      'قوانین واکنش بین ماژول‌ها؛ در صورت غیرفعال بودن ماژول مقصد، قانون به‌صورت امن رد می‌شود.',
    runs: 'اجرا',
    selectParty: 'انتخاب مشتری',
    addLine: 'افزودن قلم',
    createHybridOrder: 'ثبت سفارش ترکیبی',
    createAndConfirm: 'ثبت و تأیید آنی',
    quantity: 'تعداد',
    resetDemo: 'بازنشانی داده‌های نمونه',
    hrTitle: 'منابع انسانی و تیم‌ها',
    hrSubtitle: 'ساختار سازمانی و اعضای فعال فضای کاری',
    marketingTitle: 'کمپین‌ها و بازاریابی',
    marketingSubtitle: 'کمپین‌های متصل به سگمنت‌های CRM',
    department: 'دپارتمان',
    roleTitle: 'سمت',
    channel: 'کانال',
    audience: 'مخاطب هدف',
    sent: 'ارسال‌شده',
    conversion: 'نرخ تبدیل',
    eventBusCaption: 'ثبت خودکار از طریق Outbox Event Bus',
    disabledModuleNotice: 'ماژول غیرفعال است',

    // --- CRM & Sales Pipeline ---
    newParty: 'ثبت مخاطب جدید',
    customers: 'مشتریان',
    leads: 'سرنخ‌ها',
    vendors: 'تأمین‌کنندگان',
    contact: 'رابط',
    roles: 'نقش‌ها',
    city: 'شهر',
    ltv: 'ارزش کل',
    roleLead: 'سرنخ',
    roleCustomer: 'مشتری',
    roleVendor: 'تأمین‌کننده',
    rolePartner: 'شریک تجاری',
    src_direct: 'مستقیم',
    src_inbound: 'ورودی وب',
    src_referral: 'معرفی',
    src_campaign: 'کمپین',
    src_partner: 'شریک تجاری',
    note_note: 'یادداشت',
    note_call: 'تماس تلفنی',
    note_meeting: 'جلسه',
    note_email: 'ایمیل',
    note_followup: 'پیگیری',
    partyDetailTitle: 'پرونده یکپارچه طرف حساب',
    linkedOrders: 'سفارش‌ها',
    linkedInvoices: 'فاکتورها',
    linkedProjects: 'پروژه‌ها',
    timeline: 'تایم‌لاین یکپارچه فعالیت‌ها',
    convertToCustomer: 'تبدیل سرنخ به مشتری',
    crmPipelineTab: 'قیف فروش',
    crmDirectoryTab: 'طرف‌های حساب',
    newDeal: 'فرصت فروش جدید',
    openPipeline: 'ارزش قیف باز',
    openOpportunitiesLabel: 'فرصت فعال',
    weightedForecast: 'پیش‌بینی وزنی فروش',
    weightedForecastHint: 'بر اساس درصد احتمال هر مرحله',
    wonRevenue: 'معاملات برنده‌شده',
    dealsClosedWonLabel: 'معامله بسته‌شده',
    winRate: 'نرخ موفقیت',
    hideLostColumn: 'مخفی کردن ستون از دست رفته',
    showLostColumn: 'نمایش از دست رفته‌ها',
    stageQualification: 'ارزیابی اولیه',
    stageDiscovery: 'نیازسنجی',
    stageProposal: 'ارسال پیشنهاد',
    stageNegotiation: 'مذاکره نهایی',
    stageWon: 'برنده شده',
    stageLost: 'از دست رفته',
    moveStageLabel: 'تغییر مرحله',
    linkedOrderPrefix: 'سفارش متصل:',
    noDealsInStage: 'فرصتی در این مرحله نیست',
    convertDealToOrder: 'تبدیل به سفارش فروش',
    leadScore: 'امتیاز سرنخ',
    acquisitionSource: 'منبع جذب',
    nextFollowUp: 'پیگیری بعدی',
    logInteraction: 'ثبت تعامل / یادداشت',
    dealTitleLabel: 'عنوان فرصت / معامله',
    dealTitlePlaceholder: 'مثلاً: فروش تجهیزات و استقرار نرم‌افزار شعب',
    dealValueLabel: 'ارزش معامله',
    dealProbabilityLabel: 'احتمال موفقیت (٪)',
    pipelineStageLabel: 'مرحله قیف',
    expectedCloseLabel: 'تاریخ تخمینی بسته شدن',
    notesLabel: 'توضیحات / یادداشت',
    partyNameLabel: 'نام شرکت / شخص',
    drawerTabTimeline: 'تعاملات',
    drawerTabDeals: 'فرصت‌ها',
    drawerTabOps: 'عملیات',
    notePlaceholder: 'خلاصه تماس، جلسه یا نتیجه پیگیری را ثبت کنید...',
    noDealsForParty: 'هنوز فرصت فروشی برای این طرف حساب ثبت نشده است.',

    // --- Settings, Team, RBAC, Security & Audit ---
    settingsGeneral: 'عمومی',
    settingsTeam: 'تیم',
    settingsSecurity: 'امنیت',
    settingsRbac: 'نقش‌ها و دسترسی',
    settingsAudit: 'لاگ حسابرسی',
    languageLabel: 'زبان و جهت رابط کاربری',
    calendarLabel: 'سیستم تقویم و گزارش‌گیری',
    currencyLabel: 'ارز پایه فضای کاری',
    countryPackLabel: 'بسته قوانین مالیاتی و پرداخت',
    jalali: 'تقویم شمسی (Jalali)',
    gregorian: 'تقویم میلادی (Gregorian)',
    permissionKey: 'کلید مجوز (RBAC)',
    ownerRole: 'مالک (Owner)',
    managerRole: 'مدیر عملیات',
    memberRole: 'کارشناس (Own/Team)',
    role_owner: 'مالک (Owner)',
    role_admin: 'مدیر سیستم (Admin)',
    role_manager: 'مدیر عملیات (Manager)',
    role_member: 'کارشناس (Member)',
    role_viewer: 'مشاهده‌گر (Viewer)',
    inviteComposerTitle: 'دعوت عضو جدید (بدون نیاز به سرور ایمیل / SMTP)',
    inviteComposerDesc:
      'یک لینک دعوت یک‌بارمصرف و امن با اعتبار ۷ روزه ساخته می‌شود که می‌توانید از طریق پیام‌رسان داخلی، تلگرام، واتساپ یا ایمیل ارسال کنید.',
    generateInviteBtn: 'ساخت لینک دعوت',
    generatingInvite: 'در حال ساخت...',
    inviteReadyPrefix: 'لینک دعوت یک‌بارمصرف آماده شد (فقط همین یک بار نمایش داده می‌شود):',
    copyFullLink: 'کپی لینک کامل',
    copyCodeOnly: 'فقط کد دعوت',
    codeCopied: 'کد کپی شد',
    workspaceMembersTitle: 'اعضای فضای کاری',
    organizationPrefix: 'سازمان:',
    membersCountLabel: 'عضو',
    loadingMembers: 'در حال بارگذاری اعضا...',
    memberColHeader: 'نام و ایمیل',
    rbacRoleColHeader: 'نقش RBAC',
    joinedColHeader: 'تاریخ عضویت',
    suspendBtn: 'تعلیق',
    activateBtn: 'فعال‌سازی',
    invitationsLogTitle: 'تاریخچه دعوت‌نامه‌ها',
    noInvitationsYet: 'هنوز دعوت‌نامه‌ای در این فضای کاری صادر نشده است.',
    inviteStatusPending: 'در انتظار پذیرش',
    inviteStatusAccepted: 'پذیرفته‌شده',
    inviteStatusRevoked: 'لغوشده',
    revokeLinkBtn: 'لغو لینک',
    rbacMatrixTitle: 'ماتریس کنترل دسترسی فعال روی سرور (Server-Enforced RBAC)',
    activeRolePrefix: 'نقش فعلی شما در این فضای کاری:',
    allowLabel: 'مجاز',
    auditTrailTitle: 'لاگ ممیزی امنیتی و حکمرانی (PostgreSQL audit_logs)',
    auditTrailDesc:
      'ثبت خودکار ورود، تغییر نقش اعضا، صدور/لغو دعوت‌نامه، تغییر تنظیمات و پرداخت‌ها',
    noAuditPermission: 'نقش فعلی شما مجوز مشاهده لاگ ممیزی (audit:read) ندارد.',
    noAuditEntries: 'هنوز رویداد ممیزی ثبت نشده است.',
    operationalEventStreamTitle: 'رویدادهای عملیاتی ماژول‌ها (Event Bus)',
    changePasswordTitle: 'تغییر رمز عبور حساب',
    changePasswordDesc:
      'رمز عبور جدید با الگوریتم امن ذخیره می‌شود و می‌توانید همزمان نشست سایر دستگاه‌ها را ببندید.',
    currentPasswordLabel: 'رمز عبور فعلی',
    newPasswordLabel: 'رمز عبور جدید (حداقل ۸ کاراکتر)',
    confirmNewPasswordLabel: 'تکرار رمز عبور جدید',
    revokeOtherDevicesCheck: 'خروج خودکار از سایر دستگاه‌های فعال پس از تغییر رمز',
    updatePasswordBtn: 'به‌روزرسانی رمز عبور',
    updatingEllipsis: 'در حال ذخیره...',
    activeSessionsTitle: 'نشست‌ها و دستگاه‌های فعال',
    activeSessionsCountLabel: 'نشست معتبر روی حساب شما',
    signOutOtherDevicesBtn: 'خروج از سایر دستگاه‌ها',
    signingOutEllipsis: 'در حال خروج...',
    loadingSessions: 'در حال دریافت نشست‌های فعال...',
    noSessionsFound: 'نشست فعالی یافت نشد.',
    currentDeviceLabel: 'دستگاه فعلی',
    lastSeenPrefix: 'آخرین فعالیت:',
    expiresPrefix: 'انقضا:',
    revokingEllipsis: 'در حال لغو...',
    signOutThisDeviceBtn: 'خروج از این دستگاه',
    revokeSessionBtn: 'لغو نشست',

    // --- Platform Super Admin & Translation Studio ---
    platformLoading: 'در حال بارگذاری پنل سوپر ادمین پلتفرم...',
    platformControlBadge: 'فضای سوپر ادمین سرور (Instance Control Plane)',
    platformHeroTitle: 'مدیریت سراسری سازمان‌ها، کاربران و سیاست‌های سرور',
    platformHeroDesc:
      'کنترل ثبت‌نام عمومی، صدور لینک‌های راه‌اندازی بدون نیاز به ایمیل (SMTP) برای مشتریان جدید، و نظارت امنیتی بر کل نمونه Self-Hosted یا Cloud.',
    statOrganizations: 'سازمان‌ها',
    statWorkspaces: 'فضاهای کاری',
    statTotalUsers: 'کاربران ثبت‌شده',
    statPendingInvites: 'دعوت‌نامه‌های فعال',
    platformTabPolicies: 'سیاست‌ها',
    platformTabOrganizations: 'سازمان‌ها',
    platformTabUsers: 'کاربران',
    platformTabLanguages: 'زبان‌ها',
    platformTabAudit: 'لاگ سراسری',
    policyDeploymentTitle: 'حالت استقرار سرور',
    policyDeploymentDesc:
      'تعیین می‌کند این نمونه روی سرور اختصاصی (Self-Hosted) یا سرویس ابری اجرا می‌شود.',
    policyRegistrationTitle: 'ثبت‌نام عمومی سازمان جدید',
    policyRegistrationDesc:
      'برای سرورهای شرکتی خصوصی، این گزینه را «فقط با دعوت‌نامه» بگذارید تا افراد غریبه نتوانند حساب بسازند.',
    policyOpenSignUp: 'ثبت‌نام آزاد',
    policyInviteOnly: 'فقط با دعوت‌نامه',
    policyInviteDeliveryTitle: 'نحوه ارسال دعوت‌نامه‌ها',
    policyInviteDeliveryDesc:
      'در حالت «فقط لینک امن» هیچ نیازی به پیکربندی SMTP یا سرور ایمیل نیست.',
    policyLinkOnly: 'فقط لینک امن (بدون SMTP)',
    policyLinkAndSmtp: 'لینک + SMTP اختیاری',
    provisionOrgTitle: 'ساخت سازمان جدید برای کارفرما / مشتری (با لینک مالکیت)',
    provisionOrgDesc:
      'سازمان و فضای کاری مشتری را آماده کنید و لینک فعال‌سازی مالک (Owner) را مستقیماً برای کارفرما بفرستید.',
    provisionOrgNamePh: 'نام سازمان (مثلاً گروه پارس)',
    provisionWsNamePh: 'فضای کاری اول (مثلاً دفتر مرکزی)',
    provisionBtn: 'ایجاد سازمان',
    ownerHandoverPrefix: 'لینک تحویل سازمان به مالک:',
    copyOwnerLinkBtn: 'کپی لینک مالکیت',
    colOrganization: 'سازمان',
    colRegion: 'منطقه',
    colWorkspaces: 'فضاهای کاری',
    colMembers: 'اعضا',
    colUser: 'کاربر',
    colPlatformRole: 'سطح پلتفرم',
    standardUserLabel: 'کاربر استاندارد',
    revokeAdminBtn: 'لغو سوپر ادمین',
    makeSuperAdminBtn: 'ارتقا به سوپر ادمین',
    suspendAccountBtn: 'تعلیق حساب',
    reactivateAccountBtn: 'فعال‌سازی',
    noPlatformAudit: 'رویداد ممیزی در سرور ثبت نشده است.',

    // Translation Studio itself
    langLoading: 'در حال بارگذاری استودیوی زبان‌ها و ترجمه...',
    langAddTitle: 'افزودن زبان جدید به پلتفرم (راست‌به‌چپ یا چپ‌به‌راست)',
    langAddDesc:
      'هر زبان جدیدی اضافه کنید بلافاصله در تنظیمات همه فضاهای کاری و صفحه ورود در دسترس قرار می‌گیرد و جهت کل صفحه به‌صورت خودکار تغییر می‌کند.',
    langCodePh: 'کد (مثلاً ar یا tr)',
    langNativePh: 'نام بومی (مثلاً العربية)',
    langEnPh: 'نام انگلیسی (Arabic)',
    langDirRtl: 'راست‌چین (RTL)',
    langDirLtr: 'چپ‌چین (LTR)',
    langCalGreg: 'میلادی',
    langCalJalali: 'شمسی',
    langAddBtn: 'افزودن زبان',
    langRegisteredTitle: 'زبان‌های ثبت‌شده',
    langSystemTag: 'پایه',
    langOverridesLabel: 'بازنویسی',
    langTranslatedLabel: 'کلید ترجمه',
    langSystemHelp: 'زبان پایه سیستم — می‌توانید هر عبارت را سفارشی‌سازی کنید.',
    langCustomHelp: 'کلیدهای خالی به‌صورت خودکار به انگلیسی نمایش داده می‌شوند.',
    langPreviewBtn: 'پیش‌نمایش زنده این زبان',
    langSaveBtn: 'ذخیره ترجمه‌ها',
    langEnabledForUsers: 'فعال برای کاربران',
    langDisabledDraft: 'غیرفعال (پیش‌نویس)',
    langDeleteBtn: 'حذف زبان',
    langSearchPh: 'جستجو در کلیدها یا متن فارسی و انگلیسی...',
    langFilterAll: 'همه',
    langFilterMissing: 'ترجمه‌نشده',
    langFilterTranslated: 'ترجمه‌شده',
    langNoKeysMatch: 'کلیدی با این فیلتر پیدا نشد.',
    langCatAll: 'همه بخش‌ها',
    langCat_navigation: 'منو و سایدبار',
    langCat_modules: 'ماژول‌ها و بسته‌ها',
    langCat_auth: 'ورود و ثبت‌نام',
    langCat_crm: 'CRM و قیف فروش',
    langCat_operations: 'فروش، انبار، پروژه و مالی',
    langCat_settings: 'تنظیمات و امنیت',
    langCat_platform: 'پنل سوپر ادمین',
    langCat_errors: 'خطاها و اعلان‌ها',

    // --- Notifications & Errors (Client + Server Mapped) ---
    noticePasswordUpdated: 'رمز عبور با موفقیت تغییر یافت.',
    noticeLanguageCreated:
      'زبان جدید با موفقیت اضافه شد. اکنون می‌توانید ترجمه‌ها را وارد و ذخیره کنید.',
    noticeLanguageUpdated: 'تنظیمات زبان به‌روزرسانی و در کل سیستم اعمال شد.',
    noticeTranslationsSaved:
      'ترجمه‌ها ذخیره شد و بلافاصله در رابط کاربری اعمال می‌شود.',
    noticeLanguageDeleted: 'زبان سفارشی حذف شد.',
    errPasswordTooShort: 'رمز عبور جدید باید حداقل ۸ کاراکتر باشد.',
    errPasswordMismatch: 'تکرار رمز عبور جدید مطابقت ندارد.',
    errInvalidCredentials: 'ایمیل یا رمز عبور نادرست است.',
    errAccountSuspended: 'حساب کاربری شما به حالت تعلیق درآمده است.',
    errEmailExists: 'حساب کاربری با این ایمیل از قبل وجود دارد.',
    errRegistrationDisabled:
      'ثبت‌نام عمومی روی این سرور غیرفعال است. لطفاً با لینک دعوت وارد شوید.',
    errInviteInvalid: 'لینک یا کد دعوت نامعتبر یا منقضی شده است.',
    errRateLimited: 'تعداد تلاش‌های شما بیش از حد مجاز است. لطفاً چند دقیقه صبر کنید.',
    errPermissionDenied: 'شما مجوز کافی برای انجام این عملیات را ندارید.',
    errUnauthorized: 'نشست شما منقضی شده است. لطفاً دوباره وارد شوید.',
    errDbUnavailable: 'ارتباط با دیتابیس PostgreSQL برقرار نشد.',
    errModuleRequired:
      'این ماژول پیش‌نیاز ماژول‌های فعال دیگر است و فعلاً قابل غیرفعال‌سازی نیست.',
    errLanguageNotEnabled: 'زبان انتخاب‌شده روی این سرور فعال نیست.',
    errLanguageExists: 'این کد زبان قبلاً در سیستم ثبت شده است.',
    errLanguageLastEnabled: 'حداقل یک زبان باید در پلتفرم فعال باقی بماند.',
    errLanguageSystemDelete: 'زبان‌های پایه سیستم قابل حذف نیستند.',
    errGenericOperation: 'عملیات انجام نشد. لطفاً دوباره تلاش کنید.',
    errSearchUnavailable: 'جستجو در حال حاضر در دسترس نیست.',
    errFinanceDisabledForInvoice:
      'برای صدور فاکتور از ساعات پروژه، ماژول مالی باید فعال باشد.',
    errNoUnbilledTime:
      'هیچ زمان تکمیل‌شده و قابل‌فاکتورِ فاکتورنشده‌ای برای این پروژه پیدا نشد.',
    errInvoicedTimeLocked: 'ردیف‌های زمانی که فاکتور شده‌اند قابل حذف نیستند.',
    errAccountCodeExists: 'این کد حساب قبلاً در کدینگ این فضای کاری ثبت شده است.',
    errPaymentExceedsBalance: 'مبلغ پرداختی بیشتر از مانده بدهی این فاکتور است.',
    errInvoiceAlreadyPaid: 'این فاکتور قبلاً به طور کامل تسویه شده است.',
    errExpenseApprovedLocked: 'هزینه‌های تأییدشده که در دفتر کل ثبت شده‌اند قابل حذف نیستند.',
    errQuoteAlreadyConverted: 'این پیش‌فاکتور قبلاً به فاکتور تبدیل شده است.',
    errCreditReasonRequired: 'ذکر علت برای صدور اعلامیه بستانکار الزامی است.',
    errInvoiceAlreadyCredited: 'این فاکتور قبلاً به‌طور کامل بستانکار / عودت شده است.',
    errCreditExceedsBalance: 'مبلغ اعلامیه بستانکار از مانده قابل‌عودت فاکتور بیشتر است.',
    errRecurringNotFound: 'برنامه فاکتور دوره‌ای پیدا نشد.',
    errRecurringCompleted: 'این برنامه فاکتور دوره‌ای قبلاً به پایان رسیده است.',
    errNoDueRecurring: 'در حال حاضر هیچ برنامه دوره‌ای سررسیدشده‌ای برای اجرا وجود ندارد.',

    // --- Pagination & Searchable Relational Pickers ---
    pagShowing: 'نمایش',
    pagOf: 'از',
    pagRowsPerPage: 'در هر صفحه',
    pagPrev: 'قبلی',
    pagNext: 'بعدی',
    pagPage: 'صفحه',
    pagLoading: 'در حال بارگذاری...',
    pagSearchRecordsPh: 'جستجو در رکوردها...',
    comboSearchPh: 'جستجو کنید...',
    comboNoMatches: 'موردی یافت نشد.',
    comboSearching: 'در حال جستجو...',
    comboClear: 'پاک کردن انتخاب',
    comboSelectPh: 'انتخاب کنید...',
    comboResultsHint: 'نتایج زنده از دیتابیس',

    // --- Document & File Management ---
    filesNav: 'فایل‌ها',
    filesTitle: 'مدیریت اسناد و فایل‌ها',
    filesSubtitle: 'پوشه‌بندی، نسخه‌گذاری، پیش‌نمایش امن و اتصال اسناد به پرونده‌های عملیاتی',
    filesAllFiles: 'همه فایل‌ها',
    filesRootFolder: 'پوشه اصلی (بدون پوشه)',
    filesFoldersHeading: 'پوشه‌ها',
    filesNewFolder: 'پوشه جدید',
    filesFolderNamePh: 'نام پوشه (مثلاً قراردادها)',
    filesRenameFolder: 'تغییر نام پوشه',
    filesDeleteFolder: 'حذف پوشه',
    filesUploadBtn: 'بارگذاری فایل',
    filesUploadTitle: 'بارگذاری سند جدید',
    filesDropPrompt: 'فایل را اینجا بکشید یا برای انتخاب کلیک کنید',
    filesSizeLimitHint: 'حداکثر ۱۰ مگابایت · تصاویر، PDF، اسناد اداری، متنی و CSV',
    filesSelectedFile: 'فایل انتخاب‌شده',
    filesTargetFolder: 'پوشه مقصد',
    filesLinkTypeLabel: 'اتصال به رکورد (اختیاری)',
    filesLinkNone: 'بدون اتصال',
    filesLinkParty: 'مشتری / طرف حساب',
    filesLinkProject: 'پروژه',
    filesLinkOrder: 'سفارش فروش',
    filesLinkInvoice: 'فاکتور مالی',
    filesLinkRecordLabel: 'رکورد متصل',
    filesChangeNoteLabel: 'توضیح نسخه (اختیاری)',
    filesChangeNotePh: 'مثلاً نسخه امضاشده قرارداد یا فایل نهایی طراحی',
    filesUploadingEllipsis: 'در حال بارگذاری...',
    filesSearchPh: 'جستجو در نام فایل یا بارگذاری‌کننده...',
    filesFilterAllEntities: 'همه اتصالات',
    filesFilterUnlinked: 'بدون اتصال',
    filesColName: 'نام فایل',
    filesColVersion: 'نسخه',
    filesColSize: 'حجم',
    filesColLinked: 'رکورد متصل',
    filesColUpdated: 'آخرین تغییر',
    filesColActions: 'عملیات',
    filesEmptyTitle: 'هنوز فایلی در این بخش بارگذاری نشده است',
    filesEmptyDesc:
      'قراردادها، فاکتورهای اسکن‌شده، فایل‌های پروژه و پیوست‌های مشتری را اینجا سازمان‌دهی و نسخه‌گذاری کنید.',
    filesPreviewBtn: 'پیش‌نمایش',
    filesDownloadBtn: 'دانلود',
    filesDetailsTitle: 'جزئیات سند و تاریخچه نسخه‌ها',
    filesPreviewTab: 'پیش‌نمایش',
    filesVersionsTab: 'تاریخچه نسخه‌ها',
    filesMetaTab: 'پوشه و اتصال',
    filesPreviewLoading: 'در حال آماده‌سازی پیش‌نمایش امن...',
    filesPreviewUnsupported:
      'پیش‌نمایش درون‌صفحه‌ای برای این فرمت فعال نیست. می‌توانید فایل را مستقیماً دانلود کنید.',
    filesUploadNewVersion: 'بارگذاری نسخه جدید',
    filesCurrentVersion: 'نسخه فعلی',
    filesUploadedBy: 'بارگذاری توسط',
    filesSaveMetaBtn: 'ذخیره تغییرات',
    filesDeleteFileBtn: 'حذف فایل',
    filesStorageLocal: 'ذخیره‌سازی دیسک محلی',
    filesStorageS3: 'ذخیره‌سازی ابری S3',
    filesRenameFileLabel: 'نام فایل',

    // --- Central Notification Center ---
    notifBellLabel: 'مرکز اعلان‌ها',
    notifTitle: 'اعلان‌ها',
    notifTabInbox: 'صندوق اعلان‌ها',
    notifTabPrefs: 'تنظیمات اعلان',
    notifFilterAll: 'همه',
    notifFilterUnread: 'خوانده‌نشده',
    notifMarkAllRead: 'خواندن همه',
    notifEmptyAll: 'هنوز اعلانی ثبت نشده است.',
    notifEmptyUnread: 'همه اعلان‌ها خوانده شده‌اند.',
    notifLoadMore: 'نمایش بیشتر',
    notifPrefsDesc:
      'انتخاب کنید کدام رویدادهای فضای کاری به‌صورت زنده در مرکز اعلان‌ها نمایش داده شوند.',
    notifCat_crm: 'CRM و معاملات',
    notifCat_sales: 'فروش و سفارش‌ها',
    notifCat_projects: 'پروژه‌ها و وظایف',
    notifCat_finance: 'مالی، فاکتورها و هزینه‌ها',
    notifCat_files: 'اسناد و فایل‌ها',
    notifCat_system: 'سیستم و امنیت',
    notifEmailDigestLabel: 'ارسال خلاصه ایمیلی (در صورت تنظیم SMTP)',
    notifPrefsSaved: 'تنظیمات اعلان ذخیره شد.',

    // --- File Errors ---
    errFileTooLarge: 'حجم فایل بیشتر از سقف مجاز ۱۰ مگابایت است.',
    errBlockedFileType: 'این نوع فایل به دلایل امنیتی مجاز به بارگذاری نیست.',
    errFileEmpty: 'فایل انتخاب‌شده خالی است.',
    errFileNotFound: 'فایل مورد نظر یافت نشد.',
    errFolderNotFound: 'پوشه مورد نظر یافت نشد.',

    // --- Contracts & Payment Milestones ---
    contractsNav: 'قراردادها',
    contractsTitle: 'مدیریت قراردادها و مراحل پرداخت',
    contractsSubtitle:
      'ثبت قراردادهای مشتری، اتصال به پروژه و نسخه امضاشده PDF، و تبدیل مستقیم هر قسط یا مرحله به فاکتور مالی',
    newContract: 'قرارداد جدید',
    contractNumber: 'شماره قرارداد',
    contractTitle: 'عنوان قرارداد',
    contractTitlePh: 'مثلاً قرارداد طراحی و پشتیبانی سالانه برند',
    contractStatus: 'وضعیت',
    contractBillingCycle: 'دوره صورتحساب',
    contractStartDate: 'تاریخ شروع',
    contractEndDate: 'تاریخ پایان',
    contractValue: 'مبلغ کل قرارداد',
    contractMilestones: 'مراحل پرداخت (اقساط)',
    contractAddMilestone: 'افزودن مرحله پرداخت',
    contractMilestoneTitle: 'عنوان مرحله / قسط',
    contractMilestoneTitlePh: 'مثلاً پیش‌پرداخت امضای قرارداد',
    contractMilestoneAmount: 'مبلغ مرحله',
    contractMilestoneDueDate: 'تاریخ سررسید',
    contractMilestoneInvoiceBtn: 'صدور فاکتور',
    contractMilestoneInvoiced: 'فاکتورشده',
    contractMilestonePaid: 'پرداخت‌شده',
    contractMilestonePending: 'در انتظار صدور',
    contractLinkedProject: 'پروژه مرتبط (اختیاری)',
    contractSignedFile: 'فایل امضاشده PDF (اختیاری)',
    contractNoContracts: 'هنوز قراردادی ثبت نشده است.',
    contractNoContractsDesc:
      'قرارداد جدید ثبت کنید یا از معاملات CRM به‌صورت مستقیم قرارداد بسازید.',
    contractDeleteBtn: 'حذف قرارداد',
    contractDetailsTitle: 'جزئیات قرارداد و مراحل پرداخت',
    contractAllStatuses: 'همه وضعیت‌ها',
    contractActiveCount: 'قراردادهای فعال',
    contractTotalValue: 'ارزش کل قراردادها',
    contractPendingMilestones: 'مراحل در انتظار فاکتور',
    ctrStatus_draft: 'پیش‌نویس',
    ctrStatus_sent: 'ارسال‌شده',
    ctrStatus_active: 'فعال',
    ctrStatus_expiring: 'در آستانه انقضا',
    ctrStatus_expired: 'منقضی‌شده',
    ctrStatus_terminated: 'فسخ‌شده',
    ctrCycle_one_time: 'یک‌باره / پروژه‌ای',
    ctrCycle_monthly: 'ماهانه (ریتینر)',
    ctrCycle_quarterly: 'فصلی',
    ctrCycle_annual: 'سالانه',
    contractNotesPh: 'شرایط تحویل، SLA یا نکات حقوقی قرارداد...',
    contractCreateBtn: 'ثبت قرارداد',
    contractSaving: 'در حال ذخیره...',
    contractViewDetails: 'مدیریت اقساط',
    contractNoMilestones: 'مرحله پرداختی تعریف نشده است.',
    contractMilestoneCount: 'مرحله',

    // --- Flexible Deal Conversion Actions ---
    convertDealToProject: 'تبدیل به پروژه',
    convertDealToContract: 'تبدیل به قرارداد',
    convertDealToQuote: 'صدور پیش‌فاکتور',
    linkedProjectPrefix: 'پروژه:',
    linkedContractPrefix: 'قرارداد:',
    linkedQuotePrefix: 'پیش‌فاکتور:',

    // --- TopBar Quick Create & Action Modes ---
    quickCreateBtn: 'ایجاد سریع',
    quickCreateTitle: 'ساخت رکورد جدید',
    quickCreateParty: 'مشتری / طرف حساب جدید',
    quickAct_quick_menu: 'منوی ایجاد سریع (+) — پیشنهادی',
    quickAct_deal: 'دکمه مستقیم: معامله جدید (CRM)',
    quickAct_project: 'دکمه مستقیم: پروژه جدید',
    quickAct_contract: 'دکمه مستقیم: قرارداد جدید',
    quickAct_quote: 'دکمه مستقیم: پیش‌فاکتور جدید',
    quickAct_order: 'دکمه مستقیم: سفارش فروش جدید',
    quickAct_file: 'دکمه مستقیم: بارگذاری سند جدید',

    // --- Workspace UI Customization Studio ---
    settingsCustomization: 'شخصی‌سازی',
    custTitle: 'استودیوی شخصی‌سازی فضای کاری',
    custSubtitle:
      'مدل کسب‌وکار، دکمه اصلی هدر، گزینه‌های تبدیل معامله، منوی کناری و نام‌گذاری بخش‌ها را دقیقاً مطابق تیم خود تنظیم کنید.',
    custBusinessModeHeading: 'الگوی آماده مدل کسب‌وکار',
    custBusinessModeDesc:
      'با یک کلیک ماژول‌ها، دکمه هدر و مسیر تبدیل معاملات را برای مدل کاری خود بهینه کنید.',
    bizMode_service: 'خدماتی / آژانس و پروژه',
    bizModeDesc_service:
      'تمرکز بر CRM، پروژه‌ها، قراردادها و مالی — تبدیل معامله به پروژه، قرارداد و پیش‌فاکتور.',
    bizMode_commerce: 'فروشگاهی / بازرگانی و کالا',
    bizModeDesc_commerce:
      'تمرکز بر فروش، انبار و مالی — تبدیل معامله به سفارش فروش و پیش‌فاکتور.',
    bizMode_hybrid: 'ترکیبی (کالا + خدمت)',
    bizModeDesc_hybrid:
      'همه ماژول‌های عملیاتی فعال همراه با منوی ایجاد سریع (+) در هدر.',
    custPrimaryActionHeading: 'دکمه اصلی نوار بالا (TopBar)',
    custPrimaryActionDesc:
      'انتخاب کنید دکمه آبی بالای صفحه منوی ایجاد سریع باز کند یا مستقیماً به یک اکشن پرتکرار برود.',
    custDealTargetsHeading: 'گزینه‌های تبدیل معامله در CRM',
    custDealTargetsDesc:
      'مشخص کنید وقتی معامله‌ای در مراحل پایانی یا برنده قرار گرفت، چه دکمه‌هایی برای تبدیل آن نمایش داده شود.',
    dealTarget_project: 'تبدیل به پروژه اجرایی',
    dealTarget_contract: 'تبدیل به قرارداد',
    dealTarget_quote: 'تبدیل به پیش‌فاکتور',
    dealTarget_order: 'تبدیل به سفارش فروش',
    custSidebarHeading: 'چیدمان و نمایش منوی کناری (Sidebar)',
    custSidebarDesc:
      'بخش‌های غیرضروری را مخفی کنید یا ترتیب نمایش آن‌ها را برای کل اعضای فضای کاری تغییر دهید.',
    custMoveUp: 'انتقال به بالا',
    custMoveDown: 'انتقال به پایین',
    custVisible: 'نمایش',
    custHidden: 'مخفی',
    custLockedSection: 'ثابت',
    custLabelsHeading: 'تغییر نام اصطلاحات و بخش‌ها',
    custLabelsDesc:
      'نام بخش‌ها را با ادبیات کسب‌وکار خود هماهنگ کنید (مثلاً «مشتریان» به «مراجعین» یا «پروژه‌ها» به «کمپین‌ها»).',
    custLabelsResetBtn: 'بازگشت به پیش‌فرض',
    custSaveBtn: 'ذخیره شخصی‌سازی',
    custSavedNotice: 'تنظیمات شخصی‌سازی فضای کاری ذخیره و اعمال شد.',
    custDefaultLabelHint: 'پیش‌فرض:',

    // --- Contract & Conversion Errors ---
    errContractMilestoneInvoiced: 'این مرحله پرداخت قبلاً فاکتور شده است.',
    errContractDeleteLocked:
      'قراردادی که یک یا چند مرحله آن فاکتور شده است قابل حذف نیست.',
    errDealAlreadyLinked: 'این معامله قبلاً به این نوع رکورد متصل شده است.',
    errModuleDisabled: 'ماژول مورد نظر در این فضای کاری غیرفعال است.',

    // --- Launch Onboarding, Empty States, Catalog Creation, Backup & Readiness ---
    authWorkspaceDataLabel: 'داده اولیه فضای کاری',
    authDataCleanOption: 'شروع پاک (فضای کاری خالی)',
    authDataCleanHint: 'آماده ثبت داده‌های واقعی کسب‌وکار بدون رکورد آزمایشی',
    authDataDemoOption: 'شروع با داده‌های نمونه',
    authDataDemoHint: 'همراه با مشتریان، محصولات و پروژه‌های نمونه برای آشنایی سریع',
    wsDataModeLabel: 'محتوای اولیه',
    wsCleanStartTitle: 'پاک‌سازی و حالت شروع فضای کاری',
    wsCleanStartDesc:
      'می‌توانید داده‌های آزمایشی را پاک کرده و فضای کاری کاملاً خالی برای شروع واقعی بسازید یا داده‌های نمونه را دوباره بارگذاری کنید.',
    wsStartCleanBtn: 'پاک‌سازی کامل (شروع واقعی)',
    wsConfirmCleanMsg:
      'تمام مشتریان، معاملات، سفارش‌ها، فاکتورها، پروژه‌ها، قراردادها و فایل‌های این فضای کاری حذف می‌شوند و فقط کدینگ حساب‌ها و ماژول‌ها باقی می‌ماند. ادامه می‌دهید؟',
    wsConfirmLoadDemoMsg:
      'داده‌های فعلی جایگزین و مجموعه کامل داده‌های نمونه بارگذاری می‌شود. پیش از ادامه از داده‌های مهم پشتیبان بگیرید.',
    wsConfirmProceedBtn: 'تأیید و اجرا',
    wsBackupTitle: 'پشتیبان‌گیری JSON فضای کاری',
    wsBackupDesc:
      'خروجی کامل شامل مشتریان، معاملات، سفارش‌ها، پروژه‌ها، قراردادها، فاکتورها و دفتر کل در قالب استاندارد JSON.',
    wsDownloadBackupBtn: 'دانلود فایل پشتیبان (JSON)',
    wsExportingBackup: 'در حال آماده‌سازی پشتیبان...',
    newCatalogItem: 'افزودن کالا یا خدمت جدید',
    catalogSkuLabel: 'کد کالا / SKU',
    catalogNameFaLabel: 'نام فارسی',
    catalogNameEnLabel: 'نام انگلیسی',
    catalogTypeLabel: 'نوع آیتم',
    catalogPriceLabel: 'قیمت واحد (USD پایه)',
    catalogTrackInventoryLabel: 'ردیابی موجودی انبار',
    catalogInitialStockLabel: 'موجودی اولیه',
    catalogReorderPointLabel: 'نقطه هشدار کمبود موجودی',
    catalogCreateBtn: 'ثبت در کاتالوگ',
    catalogCreatingBtn: 'در حال ثبت...',
    overviewNoOrders: 'هنوز سفارشی ثبت نشده است. با افزودن مشتری و آیتم کاتالوگ اولین سفارش را ثبت کنید.',
    overviewNoActivities: 'هنوز رویداد عملیاتی در این فضای کاری ثبت نشده است.',
    salesNeedPartyAndCatalogNotice:
      'برای ثبت سفارش، ابتدا حداقل یک طرف حساب در بخش CRM و یک کالا یا خدمت در بخش انبار و کاتالوگ ثبت کنید.',
    hrNoEmployees: 'هنوز پرسنلی در این فضای کاری ثبت نشده است.',
    marketingNoCampaigns: 'هنوز کمپین بازاریابی ثبت نشده است.',
    readinessTitle: 'چک‌لیست آماده‌سازی سرور (Coolify & PostgreSQL)',
    readinessDesc:
      'وضعیت زنده دیتابیس PostgreSQL، افزونه PGVector، کلید نشست، پروتکل امن HTTPS و فضای ذخیره‌سازی فایل‌ها.',
    readinessRefreshBtn: 'بررسی مجدد',
    readinessChecking: 'در حال بررسی وضعیت سرور...',
    readinessDbCheck: 'اتصال به دیتابیس PostgreSQL',
    readinessPgVectorCheck: 'افزونه PGVector (آماده فاز هوش مصنوعی)',
    readinessSessionSecretCheck: 'کلید رمزنگاری نشست (SESSION_SECRET)',
    readinessHttpsCheck: 'دامنه عمومی و HTTPS (APP_URL)',
    readinessStorageCheck: 'فضای ذخیره‌سازی اسناد و فایل‌ها',
    readinessStatusOk: 'آماده',
    readinessStatusWarn: 'نیازمند بررسی',
    readinessStatusFail: 'خطا',
    readinessBackupHintTitle: 'تأیید پشتیبان‌گیری PostgreSQL در Coolify',
    readinessBackupHintDesc:
      'در داشبورد Coolify بکاپ زمان‌بندی‌شده دیتابیس را فعال کنید و والیوم فایل‌های آپلودشده را متصل نگه دارید. برای آزمون دستی بازیابی:',
    readinessBackupCmdLabel: 'دستور نمونه pg_dump و تست بازیابی',
    readinessLatencySuffix: 'میلی‌ثانیه',
    errCatalogSkuExists: 'آیتمی با این کد SKU از قبل در کاتالوگ ثبت شده است.',
    errNoCatalogItemsForOrder:
      'هیچ کالا یا خدمتی در کاتالوگ ثبت نشده است؛ ابتدا از بخش کاتالوگ یک آیتم اضافه کنید.',

    // --- Scoped API Keys & MCP Server (Phase 4.3) ---
    settingsApiKeys: 'کلیدهای API',
    mcpEndpointTitle: 'سرور استاندارد MCP برندیار (Streamable HTTP)',
    mcpEndpointDesc:
      'کلاینت‌های هوش مصنوعی و IDEها (مانند Claude Desktop و Cursor) را با کلیدهای محدود به دسترسی‌های مجاز به فضای کاری خود متصل کنید.',
    mcpEndpointUrlLabel: 'آدرس نقطه اتصال MCP',
    mcpCopyEndpointBtn: 'کپی آدرس',
    mcpCreateKeyTitle: 'صدور کلید API با دسترسی محدود',
    mcpCreateKeyDesc:
      'هر کلید فقط به همین فضای کاری محدود است و نمی‌تواند دسترسی‌هایی فراتر از نقش کاربری خود شما دریافت کند.',
    mcpKeyNameLabel: 'نام یا برچسب کلید',
    mcpKeyNamePh: 'مثلاً دستیار مدیرعامل یا Cursor IDE',
    mcpKeyExpiryLabel: 'انقضا',
    mcpExpiryNever: 'بدون انقضا',
    mcpExpiry30d: '۳۰ روز',
    mcpExpiry90d: '۹۰ روز',
    mcpExpiry365d: '۱ سال',
    mcpKeyRateLimitLabel: 'محدودیت نرخ (درخواست در دقیقه)',
    mcpScopesLabel: 'سطوح دسترسی مجاز (Scopes)',
    mcpSensitiveGuardrailLabel:
      'اجازه اجرای عملیات حساس (تأیید خودکار سفارش، رزرو انبار و صدور فاکتور)',
    mcpSensitiveGuardrailHint:
      'در حالت غیرفعال (پیشنهادی)، ایجنت فقط پیش‌نویس می‌سازد و برای نهایی‌سازی نیازمند تأیید انسان است.',
    mcpIssueKeyBtn: 'صدور کلید API',
    mcpIssuingKeyBtn: 'در حال صدور...',
    mcpSecretRevealTitle: 'کلید جدید صادر شد — فقط همین یک‌بار نمایش داده می‌شود',
    mcpSecretRevealDesc:
      'این کلید به صورت هش‌شده ذخیره می‌شود و دیگر قابل مشاهده نخواهد بود. همین الان آن را کپی کنید.',
    mcpCopySecretBtn: 'کپی کلید',
    mcpSnippetLabel: 'تنظیم آماده اتصال MCP (Claude Desktop / Cursor)',
    mcpCopySnippetBtn: 'کپی تنظیم JSON',
    mcpIssuedKeysTitle: 'کلیدهای API صادر شده',
    mcpNoKeysYet: 'هنوز کلید API برای این فضای کاری صادر نشده است.',
    mcpKeyPrefixLabel: 'پیشوند کلید',
    mcpKeyScopesCountLabel: 'دسترسی',
    mcpKeyRateUnit: 'درخواست/دقیقه',
    mcpKeyGuardrailStrict: 'نیازمند تأیید انسان',
    mcpKeyGuardrailAuto: 'عملیات حساس آزاد',
    mcpKeyLastUsedNever: 'هنوز استفاده نشده',
    mcpKeyStatusActive: 'فعال',
    mcpKeyStatusRevoked: 'لغوشده',
    mcpRevokeKeyBtn: 'لغو کلید',
    mcpConfirmRevokeMsg: 'با لغو این کلید، اتصال تمام کلاینت‌های MCP متکی به آن فوراً قطع می‌شود. ادامه می‌دهید؟',
    mcpConfirmRevokeBtn: 'تأیید لغو کلید',
    mcpCapabilitiesTitle: 'ابزارها و منابع قابل‌دسترسی در این سرور MCP',
    mcpToolsLabel: 'ابزارها (Tools)',
    mcpResourcesLabel: 'منابع داده (Resources)',
    auditActorMcpAgent: 'ایجنت MCP',
    auditActorHuman: 'کاربر',
    errApiKeyScopesRequired: 'حداقل یک سطح دسترسی برای کلید API انتخاب کنید.',
    errApiKeyNotFound: 'کلید API در این فضای کاری یافت نشد.',
    errApiKeyEscalation: 'امکان اعطای دسترسی بالاتر از مجوزهای خودتان به کلید API وجود ندارد.',

    // --- Phase 3.1: Multi-Warehouse Inventory, Procurement & Accounts Payable ---
    saveChanges: 'ذخیره تغییرات',
    finAddLineBtn: 'افزودن ردیف',
    invTabCatalog: 'کالاها',
    invTabWarehouses: 'انبارها',
    invTabPurchaseOrders: 'سفارش‌های خرید',
    invWarehousesCountLabel: 'انبار فعال',
    invManageCategoriesBtn: 'دسته‌بندی‌ها',
    invRecordMovementBtn: 'ثبت سند انبار / انتقال',
    invNewWarehouseBtn: 'تعریف انبار جدید',
    invNewPoBtn: 'سفارش خرید جدید',
    invBarcodeLabel: 'بارکد / GTIN',
    invCostPriceLabel: 'قیمت خرید / تمام‌شده',
    invVariantsLabel: 'تنوع‌ها',
    invVariantsBtn: 'تنوع / ویژگی‌ها',
    invSearchCatalogPh: 'جستجوی کد SKU، بارکد یا نام کالا...',
    invAllCategoriesOption: 'همه دسته‌بندی‌ها',
    invCategoryCol: 'دسته‌بندی',
    invWarehouseDistCol: 'موجودی به تفکیک انبار',
    invUnassignedStock: 'تخصیص‌نیافته',
    invEditItemBtn: 'ویرایش کالا',
    invDefaultWarehouseBadge: 'انبار پیش‌فرض',
    invSkusStoredLabel: 'کد کالا',
    invUnitsLabel: 'عدد / واحد',
    invWarehouseValueLabel: 'ارزش موجودی',
    invAllWarehousesOption: 'همه انبارها',
    invNoMovementsYet: 'هنوز هیچ رسید، حواله یا انتقال انباری ثبت نشده است.',
    invMovementNumCol: 'شماره سند',
    invItemCol: 'کالا / تنوع',
    invRouteCol: 'مسیر / انبار',
    invNoPosYet: 'هنوز سفارش خریدی برای تأمین‌کنندگان ثبت نشده است.',
    invPoNumberCol: 'شماره سفارش خرید',
    invDestWarehouseCol: 'انبار مقصد',
    invPoReceiptProgress: 'تحویل‌شده',
    invExpectedPrefix: 'تحویل موردانتظار:',
    invMarkOrderedBtn: 'ارسال به تأمین‌کننده',
    invReceiveGoodsBtn: 'ثبت رسید کالا',
    invIssueVendorBillBtn: 'صدور فاکتور خرید (AP)',
    invCancelPoBtn: 'لغو سفارش',
    invNoCategoryOption: 'بدون دسته‌بندی',
    invTargetWarehouseLabel: 'انبار مقصد اولیه',
    invEditItemTitle: 'ویرایش اطلاعات کالا',
    invCategoryNameFaPh: 'نام فارسی دسته‌بندی (مثلاً ملزومات شبکه)',
    invCategoryNameEnPh: 'نام انگلیسی (مثلاً Networking Gear)',
    invAddCategoryBtn: 'افزودن دسته‌بندی',
    invVariantsManagerTitle: 'مدیریت تنوع و ویژگی‌های کالا',
    invNoVariantsYet: 'هنوز تنوعی برای این کالا تعریف نشده است.',
    invAddVariantTitle: 'افزودن تنوع جدید',
    invVariantAttrsPh: 'ویژگی‌ها (مثلاً رنگ: مشکی، سایز: L)',
    invPriceDeltaLabel: 'اختلاف قیمت',
    invAddVariantBtn: 'ثبت تنوع',
    invWarehouseCodeLabel: 'کد انبار',
    invWarehouseNameFaLabel: 'نام فارسی انبار',
    invWarehouseNameEnLabel: 'نام انگلیسی انبار',
    invCityFaLabel: 'شهر (فارسی)',
    invCityEnLabel: 'شهر (انگلیسی)',
    invAddressOptionalLabel: 'آدرس (اختیاری)',
    invMovementTypeLabel: 'نوع عملیات انبار',
    invVariantOptionalLabel: 'تنوع کالا (اختیاری)',
    invBaseItemOption: 'خود کالای پایه (بدون تنوع)',
    invAdjustmentDirLabel: 'جهت تعدیل موجودی',
    invAdjustmentAdd: 'افزایش موجودی (+)',
    invAdjustmentRemove: 'کاهش موجودی (-)',
    invFromWarehouseLabel: 'انبار مبدأ',
    invToWarehouseLabel: 'انبار مقصد',
    invCommitMovementBtn: 'ثبت قطعی سند انبار',
    invExpectedDeliveryLabel: 'تاریخ تحویل موردانتظار',
    invSendOrderImmediatelyLabel: 'بلافاصله به وضعیت «سفارش داده‌شده» ارسال شود',
    invPoLinesTitle: 'اقلام سفارش خرید',
    invUnitCostLabel: 'بهای واحد',
    invCommitReceiptBtn: 'تأیید و ورود به انبار',
    movType_receipt: 'رسید ورود به انبار',
    movType_issue: 'حواله خروج از انبار',
    movType_transfer: 'انتقال بین انبارها',
    movType_adjustment: 'تعدیل و انبارگردانی',
    movType_po_receipt: 'رسید خرید از تأمین‌کننده',
    movType_sales_reserve: 'خروج / رزرو فروش',
    poStatus_draft: 'پیش‌نویس',
    poStatus_ordered: 'سفارش داده‌شده',
    poStatus_partial_received: 'دریافت جزئی',
    poStatus_received: 'تحویل کامل',
    poStatus_cancelled: 'لغوشده',
    billStatus_unpaid: 'پرداخت‌نشده',
    billStatus_partial: 'پرداخت جزئی',
    billStatus_paid: 'تسویه‌شده',
    finKpiPayables: 'حساب‌های پرداختنی (AP)',
    vendorBillsTab: 'فاکتور خرید',
    finNewVendorBillBtn: 'ثبت فاکتور خرید',
    finNoVendorBillsYet: 'هنوز فاکتور خریدی از تأمین‌کنندگان ثبت نشده است.',
    finBillNumberCol: 'شماره فاکتور خرید',
    finLinkedPoPrefix: 'سفارش خرید:',
    finCashVendorPaymentsItem: 'پرداخت به تأمین‌کنندگان (تسویه AP)',
    finApAgingTitle: 'تحلیل سنی بدهی‌ها به تأمین‌کنندگان (AP Aging)',
    finBillFromPoOptionalLabel: 'اتصال به سفارش خرید تحویل‌شده (اختیاری)',
    finManualBillOption: 'فاکتور خرید مستقیم (بدون سفارش خرید)',
    finRecordVendorPaymentTitle: 'ثبت پرداخت فاکتور خرید',
    errInsufficientWarehouseStock: 'موجودی در انبار انتخاب‌شده برای این عملیات کافی نیست.',
    errWarehouseCodeExists: 'انباری با این کد از قبل در فضای کاری ثبت شده است.',
    errWarehouseTransferSame: 'انبار مبدأ و مقصد در انتقال بین‌انباری نمی‌توانند یکسان باشند.',
    errWarehouseMovementRequired: 'انتخاب انبار برای ثبت سند موجودی الزامی است.',
    errVariantSkuExists: 'تنوعی با این کد SKU از قبل وجود دارد.',
    errPoNotFound: 'سفارش خرید موردنظر یافت نشد.',
    errPoCancelledReceive: 'امکان ثبت رسید کالا برای سفارش خرید لغوشده وجود ندارد.',
    errPoAlreadyReceived: 'تمام اقلام این سفارش خرید قبلاً به طور کامل تحویل گرفته شده‌اند.',
    errPoAlreadyBilled: 'برای این سفارش خرید قبلاً فاکتور خرید ثبت شده است.',
    errVendorBillAlreadyPaid: 'این فاکتور خرید قبلاً به طور کامل تسویه شده است.',
    errVendorBillPaymentExceeds: 'مبلغ پرداخت از مانده بدهی فاکتور خرید بیشتر است.',
    errNoReceivableQuantities: 'تعداد قابل تحویلی برای اقلام این سفارش خرید انتخاب نشده است.',
    errWarehouseOrVendorNotFound: 'تأمین‌کننده یا انبار انتخاب‌شده در این فضای کاری یافت نشد.',
    sidebarCollapse: 'جمع کردن منوی کناری',
    sidebarExpand: 'باز کردن منوی کناری',
    // --- Account Recovery & Reset Links ---
    authForgotPasswordLink: 'فراموشی رمز عبور؟',
    authTitleForgot: 'بازیابی رمز عبور',
    authDescForgot: 'نشانی ایمیل حساب خود را وارد کنید تا در صورت وجود حساب، لینک بازنشانی ثبت شود (مدیر سازمان نیز می‌تواند لینک یک‌بارمصرف صادر کند).',
    authSendResetRequestBtn: 'ثبت درخواست بازیابی',
    authForgotSentTitle: 'درخواست بازیابی ثبت شد',
    authForgotSentDesc: 'اگر حساب کاربری با این ایمیل وجود داشته باشد، درخواست بازیابی ثبت شده است. در محیط‌های بدون SMTP از مدیر سازمان بخواهید لینک بازنشانی را در اختیارتان بگذارد.',
    authBackToLoginBtn: 'بازگشت به ورود',
    authTitleReset: 'تنظیم رمز عبور جدید',
    authDescReset: 'رمز عبور جدید خود را برای تکمیل بازنشانی حساب وارد کنید.',
    authNewPasswordLabel: 'رمز عبور جدید (حداقل ۸ کاراکتر)',
    authConfirmPasswordLabel: 'تکرار رمز عبور جدید',
    authSubmitResetBtn: 'ذخیره رمز عبور جدید و ورود',
    authResetSuccessBanner: 'رمز عبور با موفقیت بازنشانی شد. اکنون می‌توانید با رمز جدید وارد شوید.',
    authVerifyingResetToken: 'در حال بررسی اعتبار لینک بازنشانی...',
    authPasswordMismatch: 'رمز عبور جدید و تکرار آن یکسان نیستند.',
    resetLinkBtn: 'لینک بازنشانی',
    resetLinkReadyPrefix: 'لینک بازنشانی یک‌بارمصرف (۱ ساعت اعتبار):',
    // --- Public Lead Capture Form ---
    pubLeadFormLoading: 'در حال بارگذاری فرم...',
    pubLeadFormNotFound: 'فرم دریافت سرنخ یافت نشد یا در حال حاضر غیرفعال است.',
    pubLeadFormBackToLogin: 'ورود به برندیار',
    pubLeadFormSubmitBtn: 'ارسال اطلاعات',
    pubLeadFormSubmitting: 'در حال ارسال...',
    pubLeadFormSuccessTitle: 'اطلاعات شما با موفقیت ثبت شد',
    pubLeadFormSuccessDesc: 'سپاسگزاریم. تیم ما اطلاعات شما را دریافت کرد و به زودی با شما تماس می‌گیرد.',
    pubLeadFormSubmitAnother: 'ثبت درخواست جدید',
    pubLeadFormNameLabel: 'نام و نام خانوادگی',
    pubLeadFormCompanyLabel: 'نام شرکت / کسب‌وکار',
    pubLeadFormNotesPlaceholder: 'نیاز، شرح کوتاه یا سوال خود را بنویسید...',
    // --- HR & Leave Requests ---
    hrTabEmployees: 'پرسنل',
    hrTabLeaves: 'مرخصی‌ها',
    hrNewEmployeeBtn: 'پرسنل جدید',
    hrNewLeaveBtn: 'ثبت مرخصی',
    hrNoLeaves: 'هنوز مرخصی‌ای ثبت نشده است.',
    hrEmployeeLabel: 'پرسنل',
    hrFullNameFaLabel: 'نام کامل (فارسی)',
    hrFullNameEnLabel: 'نام کامل (انگلیسی)',
    hrRoleFaLabel: 'سمت (فارسی)',
    hrRoleEnLabel: 'سمت (انگلیسی)',
    hrDeptFaLabel: 'دپارتمان (فارسی)',
    hrDeptEnLabel: 'دپارتمان (انگلیسی)',
    hrLeaveTypeLabel: 'نوع مرخصی',
    hrStartDateLabel: 'شروع',
    hrEndDateLabel: 'پایان',
    hrLeaveReasonLabel: 'علت',
    hrApproveBtn: 'تأیید',
    hrRejectBtn: 'رد',
    hrStatus_active: 'فعال',
    hrStatus_on_leave: 'در مرخصی',
    hrStatus_inactive: 'غیرفعال',
    leaveType_annual: 'استحقاقی',
    leaveType_sick: 'استعلاجی',
    leaveType_remote: 'دورکاری',
    leaveType_unpaid: 'بدون حقوق',
    leaveStatus_pending: 'در انتظار',
    leaveStatus_approved: 'تأییدشده',
    leaveStatus_rejected: 'ردشده',
    // --- Marketing & Public Lead Forms ---
    mktTabCampaigns: 'کمپین‌ها',
    mktTabLeadForms: 'فرم‌های سرنخ',
    mktNewCampaignBtn: 'کمپین جدید',
    mktNewLeadFormBtn: 'فرم سرنخ جدید',
    mktNoLeadForms: 'هنوز فرم عمومی جذب سرنخی ایجاد نشده است.',
    mktCampaignNameFaLabel: 'نام کمپین (فارسی)',
    mktCampaignNameEnLabel: 'نام کمپین (انگلیسی)',
    mktChannelFaLabel: 'کانال اجرا (فارسی)',
    mktChannelEnLabel: 'کانال اجرا (انگلیسی)',
    mktAudienceFaLabel: 'مخاطب هدف (فارسی)',
    mktAudienceEnLabel: 'مخاطب هدف (انگلیسی)',
    mktSentCountLabel: 'تعداد ارسال / تعامل',
    mktConversionRateLabel: 'نرخ تبدیل (%)',
    mktStatus_active: 'فعال',
    mktStatus_scheduled: 'زمان‌بندی‌شده',
    mktStatus_completed: 'پایان‌یافته',
    mktFormTitleFaLabel: 'عنوان فرم (فارسی)',
    mktFormTitleEnLabel: 'عنوان فرم (انگلیسی)',
    mktFormDescLabel: 'توضیح بالای فرم (اختیاری)',
    mktFormSlugOptionalLabel: 'شناسه لینک عمومی (Slug اختیاری)',
    mktFormDefaultSourceLabel: 'منبع پیش‌فرض سرنخ در CRM',
    mktFormLinkedCampaignLabel: 'اتصال به کمپین (اختیاری)',
    mktNoLinkedCampaign: 'بدون اتصال به کمپین',
    mktCopyPublicLink: 'کپی لینک عمومی',
    mktSubmissionsCount: 'تعداد ثبت فرم',
    // --- Automation Rules & Runs ---
    autoTabRules: 'قوانین',
    autoTabRuns: 'اجراها',
    autoNewRuleBtn: 'قانون اتوماسیون جدید',
    autoTestRunBtn: 'اجرای آزمایشی',
    autoNoRuns: 'هنوز هیچ اجرای اتوماسیونی ثبت نشده است.',
    autoCustomBadge: 'قانون سفارشی',
    autoRuleNameFaLabel: 'نام قانون (فارسی)',
    autoRuleNameEnLabel: 'نام قانون (انگلیسی)',
    autoTriggerEventLabel: 'رویداد محرک (Trigger)',
    autoActionTypeLabel: 'نوع اقدام (Action)',
    autoTargetModuleLabel: 'ماژول مرتبط',
    autoConditionLabel: 'توضیح شرط اجرا (اختیاری)',
    autoActionDescLabel: 'توضیح اقدام (اختیاری)',
    autoNotifTitleLabel: 'عنوان اعلان',
    autoNotifBodyLabel: 'متن اعلان',
    autoTaskTitleLabel: 'عنوان وظیفه جدید',
    autoWebhookUrlLabel: 'نشانی Webhook (HTTPS/HTTP)',
    autoWebhookUrlHint: 'درخواست POST با امضای استاندارد برندیار ارسال می‌شود؛ آدرس‌های شبکه داخلی مسدود هستند.',
    autoTrigger_order_confirmed: 'تأیید سفارش فروش',
    autoTrigger_deal_won: 'برنده شدن معامله CRM',
    autoTrigger_invoice_paid: 'تسویه کامل فاکتور',
    autoTrigger_stock_low: 'کاهش موجودی زیر حد هشدار',
    autoTrigger_lead_captured: 'ثبت سرنخ از فرم عمومی',
    autoAction_create_notification: 'ارسال اعلان درون‌سیستمی',
    autoAction_create_task: 'ایجاد وظیفه خودکار',
    autoAction_webhook: 'فراخوانی وب‌هوک خارجی',
    autoRunStatus_success: 'موفق',
    autoRunStatus_failed: 'ناموفق',
    autoRunStatus_skipped: 'ردشده',
    autoDurationMs: 'زمان اجرا (میلی‌ثانیه)',
    // --- Sales Dispatch, Cancel & Return ---
    returned: 'مرجوع‌شده',
    salesDispatchWarehouseLabel: 'انبار خروج کالا',
    salesCancelOrderBtn: 'لغو سفارش',
    salesReturnOrderBtn: 'مرجوعی سفارش',
    salesReturnModalTitle: 'ثبت مرجوعی سفارش و برگشت حسابداری',
    salesReturnReasonLabel: 'دلیل مرجوعی',
    salesReturnReasonPh: 'توضیح دلیل برگشت کالا یا فسخ سفارش...',
    salesConfirmReturnBtn: 'تأیید مرجوعی و ثبت برگشتی',
    // --- CRM Duplicate Detection & Merge ---
    crmFindDuplicatesBtn: 'یافتن تکراری‌ها',
    crmDuplicatesDesc: 'رکوردهای با ایمیل، تلفن یا نام یکسان را بررسی کرده و با حفظ تاریخچه معاملات و فاکتورها ادغام کنید.',
    crmNoDuplicatesFound: 'هیچ مشتری یا سرنخ تکراری یافت نشد.',
    crmDupReason_email: 'ایمیل مشترک',
    crmDupReason_phone: 'شماره تماس مشترک',
    crmDupReason_name: 'نام مشابه',
    crmPrimaryRecordBadge: 'رکورد اصلی',
    crmKeepAsPrimaryBtn: 'نگهداری به عنوان اصلی',
    crmMergeIntoPrimaryBtn: 'ادغام تکراری‌ها در رکورد اصلی',
    // --- Inventory Reorder PO ---
    invReorderPoBtn: 'صدور سفارش خرید تأمین',
    invReorderPoTitle: 'صدور سفارش خرید برای کالای کم‌موجودی',
    invCreateReorderPoBtn: 'ایجاد سفارش خرید',
    invVendorLabel: 'تأمین‌کننده',
    invWarehouseLabel: 'انبار مقصد',
    // --- Projects Calendar, Gantt & Comments ---
    projectsViewTimeline: 'زمان‌بندی',
    projectsTodayBtn: 'امروز',
    projectsGanttTitle: 'خط زمانی پروژه‌ها و وظایف',
    projectsCommentsBtn: 'گفتگو و یادداشت‌ها',
    projectsNoComments: 'هنوز یادداشتی برای این وظیفه ثبت نشده است.',
    projectsCommentPh: 'یادداشت یا نظر خود را بنویسید...',
    projectsPostCommentBtn: 'ارسال یادداشت',
    prevPage: 'صفحه قبل',
    nextPage: 'صفحه بعد',
    // --- CSV Export & Import ---
    csvExportBtn: 'خروجی CSV',
    csvImportBtn: 'ورود دسته‌ای CSV',
    csvImportPartiesTitle: 'ورود دسته‌ای مخاطبین و مشتریان (CSV)',
    csvImportCatalogTitle: 'ورود دسته‌ای محصولات و خدمات (CSV)',
    csvPastePlaceholder: 'متن CSV را اینجا جای‌گذاری کنید یا فایل را انتخاب نمایید...',
    csvImportResultLabel: 'نتیجه ورود اطلاعات',
    csvSkippedLabel: 'ردیف‌های ردشده',
    // --- New Domain Errors ---
    errResetTokenInvalid: 'لینک بازنشانی رمز عبور نامعتبر یا منقضی شده است.',
    errOwnerResetForbidden: 'فقط مالک فضای کاری می‌تواند لینک بازنشانی برای مالک دیگر صادر کند.',
    errBuiltinAutomationLocked: 'قوانین سیستمی هسته قابل حذف نیستند (می‌توانید آن‌ها را غیرفعال کنید).',
    errWebhookUrlBlocked: 'نشانی وب‌هوک نامعتبر است یا به شبکه داخلی/خصوصی مسدودشده اشاره دارد.',
    errOrderCancelForbidden: 'سفارش‌های تسویه‌شده یا دارای پرداخت باید به جای لغو، مرجوع شوند.',
    errOrderReturnForbidden: 'فقط سفارش‌های تأییدشده یا پرداخت‌شده قابل مرجوع کردن هستند.',
    errMergeSameParty: 'امکان ادغام یک رکورد با خودش وجود ندارد.',
    errLeaveDateOrder: 'بازه تاریخ مرخصی نامعتبر است (تاریخ پایان باید بعد از شروع باشد).',
    errCsvInvalid: 'فایل یا متن CSV نامعتبر است، ستون‌های اجباری ندارد یا از سقف مجاز فراتر رفته است.',
    errLeadFormInactive: 'فرم جذب سرنخ موردنظر یافت نشد یا غیرفعال است.',
    // --- CRM Multi-Phone Contacts, Call Logging & Compact Pipeline ---
    crmPhoneNumbersTitle: 'شماره‌های تماس و سمت‌های سازمانی',
    crmAddPhoneBtn: 'افزودن شماره جدید',
    crmPhoneNumberPh: 'مثلاً 09123456789 یا 02188740000',
    crmPhoneRoleLabel: 'سمت / واحد در سازمان مشتری',
    crmPhoneRolePh: 'مثلاً مدیرعامل، مدیر خرید، امور مالی...',
    crmPhonePersonLabel: 'نام شخص (اختیاری)',
    crmPhonePersonPh: 'مثلاً سارا رضایی',
    crmPrimaryPhoneBadge: 'اصلی',
    crmSetPrimaryPhoneBtn: 'تنظیم به عنوان اصلی',
    crmCalledPhoneLabel: 'شماره تماس گرفته‌شده',
    crmSelectCalledPhone: 'بدون انتخاب شماره / عمومی',
    crmCalledNumberPrefix: 'تماس با:',
    crmMorePhonesCount: 'شماره دیگر',
    dealNextActionsBtn: 'اقدامات تبدیل معامله',
    // --- Inventory & Catalog Executive KPI Strip ---
    invKpiTotalCatalog: 'کل اقلام کاتالوگ',
    invKpiPhysicalVsService: 'کالای فیزیکی · خدمت',
    invKpiAvailableUnits: 'کل موجودی قابل‌فروش',
    invKpiReservedUnits: 'رزروشده در سفارش‌ها',
    invKpiStockCostValue: 'ارزش بهای تمام‌شده موجودی',
    invKpiAcrossWarehouses: 'در تمام انبارهای فعال',
    invKpiLowStockStatus: 'وضعیت نقطه سفارش',
    invKpiNeedsReorder: 'نیازمند تأمین فوری',
    // --- Calendar-Aware DatePicker & Unified Locale-Aware Form Fields ---
    datePickerSelectPlaceholder: 'انتخاب تاریخ...',
    datePickerTodayBtn: 'امروز',
    datePickerClearBtn: 'پاک کردن',
    datePickerPrevMonth: 'ماه قبل',
    datePickerNextMonth: 'ماه بعد',
    catalogItemNameLabel: 'نام کالا یا خدمت',
    catalogItemNamePh: 'مثلاً سرور ابری نسل ۱۱',
    invCategoryNamePh: 'نام دسته‌بندی (مثلاً سخت‌افزار شبکه)',
    invVariantNamePh: 'نام تنوع (مثلاً مشکی · ۶۴ گیگابایت)',
    invWarehouseNameLabel: 'نام انبار',
    invWarehouseNamePh: 'مثلاً انبار مرکزی غرب',
    invCityPh: 'مثلاً تهران',
    finAccountNameLabel: 'عنوان سرفصل حساب',
    finAccountNamePh: 'مثلاً هزینه سفر و مأموریت',
    hrFullNamePh: 'مثلاً سارا احمدی',
    hrRolePh: 'مثلاً مهندس ارشد نرم‌افزار',
    hrDeptPh: 'مثلاً فنی و مهندسی',
    mktCampaignNamePh: 'مثلاً جشنواره فروش پاییزه',
    mktChannelPh: 'مثلاً ایمیل و لینکدین',
    mktAudiencePh: 'مثلاً مدیران فناوری اطلاعات',
    mktFormTitleLabel: 'عنوان فرم جذب سرنخ',
    mktFormTitlePh: 'مثلاً درخواست دمو و مشاوره سازمانی',
    autoRuleNameLabel: 'عنوان قانون خودکارسازی',
    autoRuleNamePh: 'مثلاً اعلان سفارش‌های سازمانی بزرگ',
    invFilterAllStock: 'همه سطوح موجودی',
    invFilterLowStockOnly: 'فقط کسری موجودی',
    // --- HR Overhaul: Departments, Custom RBAC Roles, Compensation Models, Payslips, Daily/Hourly Leaves & Salary Advances ---
    hrTabDepartments: 'دپارتمان‌ها',
    hrTabRoles: 'نقش‌ها و دسترسی',
    hrTabCompensation: 'مدل‌های حقوق',
    hrTabPayslips: 'فیش حقوقی',
    hrTabAdvances: 'مساعده‌ها',
    hrKpiHeadcount: 'پرسنل و واحدها',
    hrKpiHeadcountSub: 'فعال · دپارتمان',
    hrKpiMonthlyPayroll: 'حقوق و پورسانت ماه',
    hrKpiMonthlyPayrollSub: 'پایه + پورسانت پله‌ای',
    hrKpiLeaveOverview: 'مرخصی و مانده',
    hrKpiLeaveOverviewSub: 'در انتظار · میانگین مانده',
    hrKpiSalaryAdvances: 'مساعده‌ها',
    hrKpiSalaryAdvancesSub: 'در انتظار · سندخورده (۱۱۵۰)',
    hrEditEmployeeBtn: 'ویرایش',
    hrEditEmployeeTitle: 'ویرایش پرونده پرسنل',
    hrEmployeeCodeLabel: 'کد پرسنلی',
    hrEmployeeCodePh: 'EMP-105',
    hrPhoneLabel: 'تلفن',
    hrPhonePh: '09123456789',
    hrSelectDepartmentLabel: 'دپارتمان',
    hrCustomDepartmentOption: 'سایر / ورود دستی',
    hrAnnualLeaveQuotaLabel: 'سهمیه مرخصی (روز)',
    hrLeaveBalanceLabel: 'مانده مرخصی',
    hrLeaveUsedPrefix: 'مصرفی:',
    hrLeaveRemainingPrefix: 'مانده:',
    hrDaysUnit: 'روز',
    hrHoursUnit: 'ساعت',
    hrSectionProfile: '۱. مشخصات و دپارتمان',
    hrSectionPermissions: '۲. نقش و دسترسی‌ها',
    hrSectionCompensation: '۳. مدل حقوق و پورسانت',
    hrAssignedCustomRoleLabel: 'نقش دسترسی',
    hrNoCustomRoleOption: 'بدون نقش سفارشی',
    hrGranularPermissionsTitle: 'ریز دسترسی‌های اختصاصی',
    hrGranularPermissionsHint: 'در صورت انتخاب، این مجوزها مستقیماً برای این پرسنل در سرور اعمال می‌شوند.',
    hrUseRolePermissionsBtn: 'کپی از نقش',
    hrClearCustomPermissionsBtn: 'پاک کردن',
    hrPermissionsCountSuffix: 'مجوز',
    hrCustomOverrideBadge: 'دسترسی اختصاصی',
    hrNewDepartmentBtn: 'دپارتمان جدید',
    hrEditDepartmentTitle: 'ویرایش دپارتمان',
    hrDeptCodeLabel: 'کد واحد',
    hrDeptCodePh: 'ENG / SALES',
    hrDeptNameLabel: 'نام دپارتمان',
    hrDeptManagerLabel: 'مدیر واحد',
    hrNoManagerOption: 'بدون مدیر',
    hrDeptDescLabel: 'شرح کوتاه',
    hrDeptDescPh: 'مسئولیت‌های واحد...',
    hrDeptMemberCountSuffix: 'نفر',
    hrNoDepartmentsYet: 'هنوز دپارتمانی ثبت نشده است.',
    hrCustomRolesHeading: 'نقش‌های دسترسی سفارشی',
    hrCustomRolesSubtitle: 'تعریف نقش‌های عملیاتی با ترکیب دلخواه مجوزها برای تخصیص به پرسنل',
    hrNewCustomRoleBtn: 'نقش جدید',
    hrEditCustomRoleTitle: 'ویرایش نقش سفارشی',
    hrCustomRoleNameLabel: 'عنوان نقش',
    hrCustomRoleNamePh: 'مثلاً سرپرست فروش یا حسابدار ارشد',
    hrCustomRoleDescLabel: 'توضیح کوتاه',
    hrCustomRoleDescPh: 'محدوده اختیارات...',
    hrSelectPermissionsLabel: 'انتخاب مجوزها',
    hrNoCustomRolesYet: 'هنوز نقش سفارشی تعریف نشده است.',
    hrCompModelTypeLabel: 'مدل حقوق',
    hrCompType_fixed: 'ثابت',
    hrCompType_fixed_plus_commission: 'ثابت + پورسانت',
    hrCompType_commission_only: 'فقط پورسانت',
    hrCommissionModeLabel: 'نوع پله پورسانت',
    hrCommMode_marginal: 'پله‌ای مازاد (پلکانی)',
    hrCommMode_non_marginal: 'پله‌ای غیرمازاد (کل فروش)',
    hrCommMode_flat: 'درصد ثابت',
    hrCommModeMarginalDesc: 'پله‌ای مازاد: هر بخش از فروش با نرخ همان پله محاسبه می‌شود.',
    hrCommModeNonMarginalDesc: 'پله‌ای غیرمازاد: نرخ پله نهایی روی کل فروش اعمال می‌شود.',
    hrBaseSalaryLabel: 'حقوق پایه',
    hrFlatCommissionLabel: 'درصد ثابت (٪)',
    hrMonthlySalesVolumeLabel: 'فروش ماهانه',
    hrSelectCompPlanLabel: 'الگوی حقوق',
    hrCustomCompPlanOption: 'فرمول اختصاصی',
    hrApplyCompPlanBtn: 'اعمال الگو',
    hrCommissionTiersTitle: 'پله‌های فروش و درصد پورسانت',
    hrAddTierBtn: 'افزودن پله',
    hrTierMinSalesLabel: 'از فروش',
    hrTierMaxSalesLabel: 'تا سقف',
    hrTierRatePercentLabel: 'درصد (٪)',
    hrTierUnlimitedPlaceholder: 'بدون سقف (∞)',
    hrNewCompPlanBtn: 'مدل حقوق جدید',
    hrEditCompPlanTitle: 'ویرایش مدل حقوق',
    hrCompPlanNameLabel: 'عنوان مدل',
    hrCompPlanNamePh: 'مثلاً پایه + پورسانت پله‌ای مازاد',
    hrCompPlansHeading: 'مدل‌های حقوق و پورسانت',
    hrCompPlansSubtitle: 'تعریف الگوهای ثابت، ترکیبی و پورسانتی (پله‌ای مازاد و غیرمازاد)',
    hrPayrollSimulatorHeading: 'شبیه‌ساز پورسانت و جدول حقوق',
    hrPayrollSimulatorSubtitle: 'تست فرمول پله‌ای و پیش‌نمایش خالص پرداختی پرسنل',
    hrSimTestSalesLabel: 'فروش فرضی',
    hrSimSelectPlanOrEmpLabel: 'الگو / پرسنل',
    hrSimBracketBreakdownTitle: 'جزئیات پله‌ها',
    hrSimBracketRangeCol: 'بازه پله',
    hrSimEligibleSalesCol: 'مبلغ مشمول',
    hrSimTierRateCol: 'نرخ',
    hrSimTierPayoutCol: 'پورسانت',
    hrPayrollColEmployee: 'پرسنل',
    hrPayrollColBaseSalary: 'حقوق پایه',
    hrPayrollColMonthlySales: 'فروش ماه',
    hrPayrollColCommission: 'پورسانت',
    hrPayrollColAdvanceDeduction: 'کسر مساعده',
    hrPayrollColNetPayable: 'خالص پرداختی',
    hrLeaveDurationUnitLabel: 'نوع ثبت',
    hrLeaveUnit_daily: 'روزانه',
    hrLeaveUnit_hourly: 'ساعتی',
    hrStartTimeLabel: 'از ساعت',
    hrEndTimeLabel: 'تا ساعت',
    hrHoursCountLabel: 'ساعت',
    hrNewAdvanceBtn: 'مساعده جدید',
    hrNoAdvancesYet: 'هنوز مساعده‌ای ثبت نشده است.',
    hrAdvanceAmountLabel: 'مبلغ',
    hrAdvanceRepaymentMonthLabel: 'ماه تسویه',
    hrAdvanceRepaymentMonthPh: '2026-12 / آذر ۱۴۰۵',
    hrAdvanceReasonLabel: 'علت',
    hrAdvanceReasonPh: 'توضیح کوتاه...',
    hrAdvanceDisburseBtn: 'پرداخت و سند',
    hrAdvanceStatus_pending: 'در انتظار',
    hrAdvanceStatus_approved: 'تأییدشده',
    hrAdvanceStatus_rejected: 'ردشده',
    hrAdvanceStatus_paid: 'پرداخت‌شده (۱۱۵۰)',
    hrAdvanceLedgerHint: 'پرداخت مساعده به‌صورت خودکار سند دوطرفه (بدهکار ۱۱۵۰ مساعده / بستانکار ۱۰۱۰ بانک) ثبت می‌کند.',
    errAdvanceAlreadyPaid: 'این مساعده قبلاً پرداخت و در دفتر کل ثبت شده است.',
    errAdvanceRejectedPay: 'امکان پرداخت مساعده ردشده وجود ندارد.',
    // --- Payslips (فیش حقوقی) & 3-Tier RBAC Governance Bridge ---
    hrPayslipsHeading: 'صدور و تسویه فیش حقوقی',
    hrPayslipsSubtitle: 'محاسبه خودکار حقوق پایه، پورسانت پله‌ای، پاداش و کسر مساعده با ثبت سند در دفتر کل',
    hrIssueSinglePayslipBtn: 'صدور فیش تکی',
    hrIssueBatchPayslipsBtn: 'صدور گروهی ماه',
    hrNoPayslipsYet: 'هنوز فیش حقوقی صادر نشده است.',
    hrPayslipNumberCol: 'شماره فیش',
    hrPayslipPeriodCol: 'دوره',
    hrPayslipBonusCol: 'پورسانت و پاداش',
    hrPayslipDeductionsCol: 'کسورات',
    hrPayslipStatus_issued: 'صادرشده',
    hrPayslipStatus_paid: 'پرداخت‌شده',
    hrPayslipPayBtn: 'پرداخت و سند',
    hrPayslipViewBtn: 'مشاهده فیش',
    hrPayslipPrintBtn: 'چاپ فیش',
    hrPayslipPeriodLabel: 'دوره',
    hrPayslipPeriodPh: '2026-12 (آذر ۱۴۰۵)',
    hrPayslipBonusLabel: 'پاداش',
    hrPayslipOtherDeductionLabel: 'سایر کسورات',
    hrPayslipNotesLabel: 'یادداشت فیش',
    hrPayslipVoucherTitle: 'فیش حقوق و دستمزد',
    hrPayslipEarningsSection: 'حقوق و مزایا (اضافات)',
    hrPayslipDeductionsSection: 'کسورات و مساعده',
    hrPayslipGrossTotal: 'جمع ناخالص',
    hrPayslipTotalDeductions: 'جمع کسورات',
    hrPayslipLedgerPostedBadge: 'سند حسابداری ثبت‌شده در دفتر کل (۵۲۰۰ / ۱۱۵۰ / ۱۰۱۰)',
    hrPayslipDownloadBtn: 'دانلود فیش',
    hrPayslipPaidDateLabel: 'تاریخ پرداخت',
    hrPayslipSigFinance: 'مهر و امضای امور مالی',
    hrPayslipSigHr: 'امضای منابع انسانی',
    hrPayslipSigEmployee: 'تأیید و امضای پرسنل',
    rbacTierArchitectureTitle: 'معماری ۳ لایه دسترسی و حاکمیت در برندیار',
    rbacTier1Title: '۱. سوپر ادمین پلتفرم (مدیریت پلتفرم)',
    rbacTier1Desc: 'مدیریت کل سرور، سازمان‌ها، کاربران سراسری، زبان‌ها و سیاست‌های امنیتی.',
    rbacTier2Title: '۲. نقش‌های سیستمی فضای کاری (همین بخش: تنظیمات ← ماتریس RBAC)',
    rbacTier2Desc: 'مالک (Owner) و مدیر سیستم (Admin) همیشه ۱۰۰٪ دسترسی حاکمیتی دارند و هیچ‌گاه توسط نقش‌های منابع انسانی محدود نمی‌شوند.',
    rbacTier3Title: '۳. نقش‌های عملیاتی و فردی (منابع انسانی ← نقش‌ها و دسترسی)',
    rbacTier3Desc: 'تعریف نقش‌های سفارشی و ریز دسترسی اختصاصی برای کارشناسان و مدیران عملیاتی (Manager / Member / Viewer).',
    rbacCustomHrRolesTitle: 'نقش‌های دسترسی سفارشی',
    rbacManageInHrNotice: 'تعریف نقش‌های عملیاتی با مجوزهای دقیق برای تخصیص به پرسنل در بخش منابع انسانی.',

    // --- Website Studio, Storefront & Customer Portal ---
    loading: 'در حال بارگذاری...',
    saving: 'در حال ذخیره...',
    back: 'بازگشت',
    copyLink: 'کپی لینک',
    daysUnit: 'روز',
    revoke: 'لغو دسترسی',
    edit: 'ویرایش',
    delete: 'حذف',
    search: 'جستجو...',
    phone: 'تلفن تماس',
    email: 'ایمیل',
    print: 'چاپ',
    description: 'شرح',
    dueDate: 'سررسید',
    validUntil: 'اعتبار تا',
    statusDraft: 'پیش‌نویس',
    statusConfirmed: 'تأییدشده',
    statusFulfilled: 'تحویل‌شده',
    webTabTheme: 'قالب و تنظیمات',
    webTabBuilder: 'صفحه‌ساز',
    webTabCatalog: 'کالاهای سایت',
    webTabPortal: 'پرتال مشتریان',
    webStudioSubtitle: 'انتشار فروشگاه آنلاین متصل به انبار، طراحی بلوکی صفحه و لینک پرتال اختصاصی مشتریان.',
    webCopyStoreLink: 'کپی لینک فروشگاه',
    webOpenStorefront: 'مشاهده فروشگاه',
    webKpiPublished: 'کالاهای منتشرشده',
    webKpiFeatured: 'محصولات ویژه',
    webKpiWebOrders: 'سفارش‌های آنلاین',
    webKpiPortalLinks: 'پرتال‌های فعال',
    webThemesTitle: 'انتخاب قالب فروشگاه',
    webThemesDesc: 'قالب را بدون تغییر در محتوا و محصولات عوض کنید. هر قالب چیدمان، رنگ و تجربه خرید خاص خود را دارد.',
    webThemeActive: 'قالب فعال',
    webApplyTheme: 'فعال‌سازی قالب',
    webStoreIdentityTitle: 'هویت برند و تنظیمات فروشگاه',
    webStoreIdentityDesc: 'نام برند، آدرس عمومی، رنگ اصلی و قابلیت‌های ثبت سفارش را تنظیم کنید.',
    webStorePublishedToggle: 'فروشگاه آنلاین فعال باشد',
    webStoreSlugLabel: 'آدرس اختصاصی فروشگاه (Slug)',
    webLogoUrlLabel: 'لینک لوگو (اختیاری)',
    webBrandNameFa: 'نام برند (فارسی)',
    webBrandNameEn: 'نام برند (انگلیسی)',
    webTaglineFa: 'شعار کوتاه برند (فارسی)',
    webTaglineEn: 'شعار کوتاه برند (انگلیسی)',
    webAnnouncementFa: 'نوار اطلاع‌رسانی بالای سایت (فارسی)',
    webAnnouncementEn: 'نوار اطلاع‌رسانی بالای سایت (انگلیسی)',
    webAccentColorLabel: 'رنگ اصلی برند',
    webButtonStyleLabel: 'استایل دکمه‌ها',
    webBtnStylePill: 'کپسولی',
    webBtnStyleRounded: 'گوشه‌گرد',
    webBtnStyleSharp: 'کلاسیک تیز',
    webAddressFa: 'آدرس (فارسی)',
    webAddressEn: 'آدرس (انگلیسی)',
    webEnableCodToggle: 'نمایش امکان پرداخت در محل / تسویه فاکتوری در سبد خرید',
    webEnableQuoteAcceptToggle: 'اجازه تأیید آنلاین پیش‌فاکتور توسط مشتری در پرتال',
    webConfigSaved: 'تنظیمات فروشگاه با موفقیت ذخیره شد.',
    webThemeApplied: 'قالب فروشگاه تغییر یافت.',
    webPageSaved: 'چیدمان صفحه با موفقیت ذخیره شد.',
    webProductUpdated: 'اطلاعات فروشگاهی محصول ذخیره شد.',
    webPortalLinkCreated: 'لینک اختصاصی پرتال مشتری ایجاد شد.',
    webPortalLinkRevoked: 'لینک پرتال مشتری باطل شد.',
    webSectionsListTitle: 'بلوک‌های صفحه اصلی',
    webAddSection: 'افزودن بلوک',
    webSaveLayout: 'ذخیره چیدمان صفحه',
    webSectionInspector: 'تنظیمات بلوک',
    webFieldHeadlineFa: 'تیتر اصلی (فارسی)',
    webFieldHeadlineEn: 'تیتر اصلی (انگلیسی)',
    webFieldSubtitleFa: 'زیرعنوان (فارسی)',
    webFieldCtaFa: 'متن دکمه اقدام (فارسی)',
    webFieldCustomHeroImg: 'لینک تصویر سفارشی بنر (اختیاری)',
    webFieldTitleFa: 'عنوان بخش (فارسی)',
    webFieldTitleEn: 'عنوان بخش (انگلیسی)',
    webFieldBodyFa: 'متن بخش (فارسی)',
    webFieldBodyEn: 'متن بخش (انگلیسی)',
    webShowFeaturedFirst: 'نمایش محصولات ویژه در ابتدای لیست',
    webDesktopPreview: 'دسکتاپ',
    webMobilePreview: 'موبایل',
    webFilterPublished: 'منتشرشده',
    webFilterHidden: 'مخفی',
    webColProduct: 'کالا / خدمت',
    webColStock: 'موجودی قابل فروش',
    webColPublished: 'وضعیت انتشار',
    webColFeatured: 'ویژه',
    webPublishedYes: 'منتشرشده',
    webPublishedNo: 'مخفی',
    webCompareAtPriceLabel: 'قیمت قبل از تخفیف (اختیاری)',
    webProductImageUrl: 'لینک تصویر محصول (اختیاری)',
    webProductDescFa: 'توضیحات فروشگاهی (فارسی)',
    webProductDescEn: 'توضیحات فروشگاهی (انگلیسی)',
    webIssuePortalTitle: 'ساخت لینک اختصاصی پرتال مشتری',
    webIssuePortalDesc: 'برای هر مشتری لینک امن و اختصاصی بسازید تا سفارش‌ها، فاکتورها، پیش‌فاکتورها و قراردادهای خود را ببیند.',
    webSelectCustomerPlaceholder: 'جستجو و انتخاب مشتری...',
    webPortalLabelField: 'عنوان لینک',
    webPortalLabelPlaceholder: 'مثلاً پرتال پیگیری سفارش‌ها',
    webPortalExpiryField: 'مدت اعتبار',
    webPortalNoExpiry: 'بدون انقضا',
    webGenerateLinkBtn: 'ساخت لینک امن',
    webOneTimeLinkNotice: 'این لینک امن فقط یک بار به‌طور کامل نمایش داده می‌شود؛ آن را کپی و برای مشتری ارسال کنید:',
    webOpenPortalPreview: 'باز کردن پرتال',
    webPortalLinksListTitle: 'لینک‌های صادرشده پرتال مشتریان',
    webLastAccessed: 'آخرین بازدید',
    webNoPortalLinks: 'هنوز لینک پرتالی برای مشتریان ایجاد نشده است.',
    webStatusRevoked: 'باطل‌شده',
    webStatusExpired: 'منقضی‌شده',
    storeSearchPlaceholder: 'جستجو در محصولات و کد کالا...',
    storeCart: 'سبد خرید',
    storeBrowseProducts: 'مشاهده محصولات',
    storeDirectSupplyLabel: 'کاتالوگ آنلاین متصل به انبار',
    storeAvailableSkus: 'کالا و خدمت آماده سفارش',
    storeCategoriesTitle: 'دسته‌بندی‌ها',
    storeAllCategories: 'همه کالاها',
    storeProductsCountUnit: 'کالا',
    storeCatalogTitle: 'محصولات و خدمات',
    storeNoProductsFound: 'محصولی مطابق فیلتر شما یافت نشد.',
    storeNoProductsHint: 'عبارت جستجو یا دسته‌بندی را تغییر دهید.',
    storeFeaturedLabel: 'ویژه',
    storeOutOfStock: 'ناموجود',
    storeInStockCount: 'موجودی قابل سفارش',
    storeUnitsLeft: 'عدد موجود',
    storeServiceAvailable: 'قابل سفارش آنلاین',
    storeAddedToCart: 'اضافه شد',
    storeSelectOptions: 'انتخاب تنوع',
    storeAddToCart: 'افزودن به سبد',
    storeChooseVariantPrompt: 'تنوع یا مشخصات مورد نظر خود را انتخاب کنید:',
    storeOrderConfirmedTitle: 'سفارش شما ثبت شد',
    storeOrderConfirmedDesc: 'سفارش شما به‌صورت مستقیم در سیستم فروش ثبت و موجودی آن رزرو شد. از لینک زیر می‌توانید وضعیت سفارش را پیگیری کنید.',
    storeOrderNumberLabel: 'شماره سفارش',
    storeOpenCustomerPortal: 'ورود به پرتال پیگیری سفارش',
    storeContinueShopping: 'ادامه خرید',
    storeCheckoutTitle: 'تکمیل اطلاعات سفارش',
    storeCheckoutError: 'خطا در ثبت سفارش. لطفاً مجدداً تلاش کنید.',
    storePreviewCheckoutNotice: 'حالت پیش‌نمایش فعال است؛ ثبت سفارش در این حالت آزمایشی است و در انبار ذخیره نمی‌شود.',
    storeCustomerName: 'نام و نام خانوادگی',
    storeCustomerPhone: 'شماره تماس',
    storeCustomerEmail: 'ایمیل (اختیاری)',
    storeCompanyName: 'نام شرکت / سازمان (اختیاری)',
    storeShippingAddress: 'آدرس تحویل',
    storeOrderNote: 'توضیحات سفارش',
    storeCodNotice: 'پس از ثبت سفارش، کارشناس فروش جهت هماهنگی ارسال و تسویه فاکتور با شما تماس می‌گیرد.',
    storeCartEmpty: 'سبد خرید شما خالی است',
    storeCartEmptyHint: 'محصولات مورد نظر را از کاتالوگ به سبد اضافه کنید.',
    storeSubtotal: 'جمع کل اقلام',
    storeProceedCheckout: 'ادامه و ثبت سفارش',
    storePlaceOrder: 'تأیید و ثبت نهایی سفارش',
    storeUnavailableTitle: 'فروشگاه در دسترس نیست',
    storeUnavailableDesc: 'ممکن است این فروشگاه غیرفعال شده باشد یا آدرس آن تغییر کرده باشد.',
    webTabCommerce: 'دامنه، ارسال و پرداخت',
    webPagesTitle: 'صفحات سایت',
    webNewPageBtn: 'صفحه جدید',
    webCreatePageTitle: 'ایجاد صفحه جدید در فروشگاه',
    webPageTitleFa: 'عنوان صفحه (فارسی)',
    webPageTitleEn: 'عنوان صفحه (انگلیسی)',
    webPageSlugLabel: 'مسیر صفحه (Slug)',
    webPagePresetLabel: 'الگوی شروع صفحه',
    webPagePresetAbout: 'معرفی برند (درباره ما)',
    webPagePresetContact: 'تماس و ثبت درخواست (فرم CRM)',
    webPagePresetLanding: 'صفحه فرود کمپین فروش',
    webPagePresetTerms: 'قوانین و شرایط ارسال',
    webPageShowInNav: 'نمایش در منوی بالای سایت',
    webPagePublished: 'منتشر شده',
    webPageCreated: 'صفحه جدید با موفقیت ایجاد شد.',
    webPageDeleted: 'صفحه حذف شد.',
    webDeletePageConfirm: 'حذف این صفحه',
    webHomePageBadge: 'اصلی',
    webLeadFormSelectLabel: 'فرم جذب سرنخ متصل (از ماژول بازاریابی)',
    webLeadFormDefaultOption: 'فرم استاندارد استعلام فروشگاه (ایجاد خودکار سرنخ CRM)',
    webLeadFormSubmitLabelFa: 'متن دکمه ارسال (فارسی)',
    webLeadFormSubmitLabelEn: 'متن دکمه ارسال (انگلیسی)',
    webDomainSectionTitle: 'زیردامنه و دامنه اختصاصی فروشگاه',
    webDomainSectionDesc: 'مشتریان می‌توانند علاوه بر لینک مستقیم، از طریق زیردامنه اختصاصی یا دامنه برند خودتان به فروشگاه دسترسی داشته باشند.',
    webSubdomainAddressLabel: 'زیردامنه خودکار فروشگاه',
    webSubdomainNotConfiguredHint: 'برای فعال‌سازی زیردامنه خودکار (مثل store.yourdomain.com) در استقرار سرور، متغیر STOREFRONT_BASE_DOMAIN و رکورد Wildcard DNS را تنظیم کنید.',
    webCustomDomainLabel: 'دامنه اختصاصی (White-Label)',
    webCustomDomainPlaceholder: 'shop.yourbrand.ir',
    webDomainVerified: 'تأیید شده',
    webDomainPending: 'در انتظار تنظیم DNS',
    webVerifyDomainBtn: 'بررسی و تأیید DNS',
    webDnsInstructionsTitle: 'راهنمای اتصال دامنه اختصاصی (DNS)',
    webDnsCnameInstruction: 'رکورد CNAME را برای دامنه خود به آدرس سرور اصلی اشاره دهید:',
    webDnsTxtInstruction: 'و برای تأیید مالکیت، رکورد TXT زیر را ثبت کنید:',
    webDomainVerifiedMsg: 'دامنه اختصاصی با موفقیت تأیید شد و آماده پاسخ‌دهی است.',
    webDomainNotVerifiedMsg: 'رکورد TXT یا CNAME هنوز در DNS مشاهده نشد؛ پس از انتشار DNS دوباره بررسی کنید.',
    webShippingSectionTitle: 'روش‌ها و تعرفه ارسال',
    webShippingSectionDesc: 'روش‌های تحویل و سقف ارسال رایگان را تعریف کنید تا در سبد خرید فروشگاه به‌صورت خودکار محاسبه شود.',
    webAddShippingBtn: 'افزودن روش ارسال',
    webShippingNameFa: 'نام روش ارسال (فارسی)',
    webShippingNameEn: 'نام روش ارسال (انگلیسی)',
    webShippingFeeLabel: 'هزینه ارسال',
    webShippingFreeOverLabel: 'ارسال رایگان بالای مبلغ (اختیاری)',
    webShippingEtaLabel: 'زمان تحویل تقریبی',
    webShippingSaved: 'روش‌های ارسال ذخیره شد.',
    webFreeShippingLabel: 'رایگان',
    webFreeShippingOverHint: 'رایگان برای سفارش بالای',
    webGatewaysSectionTitle: 'درگاه‌های پرداخت آنلاین',
    webGatewaysSectionDesc: 'درگاه‌های ایرانی و بین‌المللی را متصل کنید تا پس از پرداخت موفق مشتری، فاکتور و سند حسابداری به‌صورت خودکار تسویه شوند.',
    webGatewaySandboxToggle: 'حالت آزمایشی (Sandbox)',
    webGatewayEnabledToggle: 'فعال در تسویه فروشگاه',
    webGatewayMerchantId: 'کد پذیرنده (Merchant ID)',
    webGatewaySecretKey: 'کلید محرمانه (Secret Key)',
    webGatewayConfiguredMask: 'ذخیره‌شده روی سرور',
    webGatewaySaved: 'تنظیمات درگاه پرداخت ذخیره شد.',
    webGatewayTransactionsTitle: 'تراکنش‌های اخیر پرداخت آنلاین',
    webGatewayNoTransactions: 'هنوز تراکنش پرداخت آنلاینی ثبت نشده است.',
    webTxStatusPaid: 'موفق / تسویه‌شده',
    webTxStatusPending: 'در انتظار پرداخت',
    webTxStatusFailed: 'ناموفق',
    webTxStatusCancelled: 'لغوشده',
    storeShippingMethodLabel: 'انتخاب روش ارسال',
    storePaymentMethodLabel: 'روش پرداخت',
    storePayOnDelivery: 'پرداخت در محل / حواله بانکی',
    storeOnlinePayRedirectNotice: 'پس از ثبت سفارش، به صفحه پرداخت آنلاین هدایت می‌شوید و با تکمیل پرداخت، فاکتور شما خودکار تسویه می‌شود.',
    storeShippingFeeRow: 'هزینه ارسال',
    storeTaxRow: 'مالیات',
    storeGrandTotalRow: 'مبلغ قابل پرداخت',
    storeProceedToPayBtn: 'ادامه به درگاه پرداخت',
    storeLeadSubmitSuccess: 'درخواست شما با موفقیت ثبت شد! تیم فروش به‌زودی با شما تماس می‌گیرد.',
    storeLeadSubmitError: 'ثبت درخواست با خطا مواجه شد. لطفاً اطلاعات را بررسی کنید.',
    storeSandboxPayTitle: 'شبیه‌ساز درگاه پرداخت (حالت آزمایشی)',
    storeSandboxPayDesc: 'این صفحه مخصوص تست فرایند پرداخت آنلاین در حالت Sandbox است. با تأیید پرداخت، فاکتور و سند حسابداری به‌صورت واقعی تسویه می‌شوند.',
    storeSandboxApproveBtn: 'تأیید و شبیه‌سازی پرداخت موفق',
    storeSandboxCancelBtn: 'انصراف / پرداخت ناموفق',
    storePaymentSuccessBanner: 'پرداخت آنلاین شما با موفقیت تأیید و فاکتور سفارش تسویه شد.',
    storePaymentFailedBanner: 'پرداخت آنلاین تکمیل نشد؛ سفارش شما همچنان در پرتال مشتری قابل پیگیری است.',
    portalHeaderSubtitle: 'پرتال اختصاصی مشتریان',
    portalVisitStore: 'بازگشت به فروشگاه',
    portalOpenBalance: 'مانده تسویه‌نشده',
    portalPendingQuotes: 'پیش‌فاکتورهای باز',
    portalActiveContracts: 'قراردادهای فعال',
    portalTabOrders: 'سفارش‌ها',
    portalTabInvoices: 'فاکتورها',
    portalTabQuotes: 'پیش‌فاکتورها',
    portalTabContracts: 'قراردادها',
    portalTabFiles: 'اسناد و فایل‌ها',
    portalNoOrders: 'هنوز سفارشی ثبت نشده است.',
    portalNoInvoices: 'هنوز فاکتوری صادر نشده است.',
    portalNoQuotes: 'پیش‌فاکتوری برای نمایش وجود ندارد.',
    portalNoContracts: 'قراردادی ثبت نشده است.',
    portalNoFiles: 'فایلی به اشتراک گذاشته نشده است.',
    portalRemainingBalance: 'مانده قابل پرداخت',
    portalAcceptQuoteBtn: 'تأیید پیش‌فاکتور',
    portalQuoteAcceptedSuccess: 'پیش‌فاکتور با موفقیت تأیید شد و به تیم فروش اطلاع داده شد.',
    portalQuoteAcceptFailed: 'امکان تأیید این پیش‌فاکتور وجود ندارد.',
    portalOfficialInvoice: 'صورت‌حساب رسمی مشتری',
    portalUnavailableTitle: 'لینک پرتال نامعتبر یا منقضی است',
    portalUnavailableDesc: 'لطفاً از تیم فروش بخواهید لینک جدیدی برای دسترسی به پرتال مشتری صادر کند.',
  },
  en: {
    // --- Navigation, Sidebar & Shell ---
    brand: 'Brandyar',
    workspace: 'Workspace',
    overview: 'Overview',
    modules: 'Modules',
    settings: 'Settings',
    platformAdmin: 'Platform',
    coreModulesGroup: 'Workspace',
    systemGroup: 'System',
    yourWorkspaces: 'Your Workspaces',
    newWorkspace: 'New Workspace',
    createWorkspaceTitle: 'Create New Workspace',
    createWorkspaceDesc:
      'Creates an isolated workspace under your current organization with independent modules, ledger, and members.',
    workspaceBranchLabel: 'Workspace / Branch Name',
    workspaceBranchPlaceholder: 'e.g. EU Operations',
    creatingEllipsis: 'Creating...',
    signOut: 'Sign out',
    superAdminBadge: 'Super Admin',
    quickSwitch: 'Market Preset',
    iranPresetShort: 'Iran · Jalali',
    globalPresetShort: 'Global · USD',
    globalPreset: 'Global (EN · Gregorian · USD)',
    iranPreset: 'Iran (FA · Jalali · IRT)',
    searchPlaceholder: 'Search across workspace...',
    searchLivePlaceholder:
      'Live search across CRM, orders, SKUs, projects, invoices...',
    searchingDatabase: 'Searching workspace database...',
    searchFooterHint: 'Results filtered by active modules & your RBAC permissions',
    searchSettingsMeta: 'Core settings & security',
    searchPlatformMeta: 'Instance control plane',
    searchShortcut: '⌘K',
    noResults: 'No matching records found.',

    // --- Sidebar & Ecosystem Module Names / Packs ---
    mod_crm: 'CRM',
    mod_sales: 'Sales',
    mod_inventory: 'Inventory',
    mod_projects: 'Projects',
    mod_finance: 'Finance',
    mod_automation: 'Automation',
    mod_hr: 'HR',
    mod_marketing: 'Marketing',
    mod_website: 'Website',
    modCatCore: 'Core Operations',
    modCatCommerce: 'Commerce',
    modCatOperations: 'Fulfillment',
    modCatFinance: 'Financials',
    modCatPlatform: 'Platform Engine',
    modCatGrowth: 'Growth & People',
    modDesc_crm:
      'Unified directory of leads, customers, vendors, and interaction timelines.',
    modDesc_sales:
      'Hybrid orders combining physical products and services with event fan-out.',
    modDesc_inventory:
      'Physical stock tracking, automated order reservation, and reorder alerts.',
    modDesc_projects:
      'Automatic project & task scaffolding from confirmed service orders.',
    modDesc_finance:
      'Country-pack tax invoicing and immutable Double-Entry General Ledger.',
    modDesc_automation:
      'Event-driven cross-module rules executing safely within workspace RBAC.',
    modDesc_hr:
      'Employee directory, team departments, leave tracking, and org chart.',
    modDesc_marketing:
      'Targeted email and SMS campaigns connected directly to CRM party segments.',
    modDesc_website:
      'Inventory-connected online storefront, modular theme & section builder, and tokenized customer portal.',
    packIranName: 'Iran Essentials Pack',
    packIranMeta: '10% VAT · Jalali Calendar · IRT/IRR · Shaparak & Moadian schema',
    packIranDesc:
      'Configures 10% VAT, domestic tax-invoice schema, and Farvardin fiscal year via pluggable core providers.',
    packGlobalName: 'Global Standard Pack',
    packGlobalMeta: '8.5% Sales Tax · Gregorian · USD/EUR · Stripe & ISO invoicing',
    packGlobalDesc:
      'Configures international sales tax/VAT calculation, ISO invoice rules, and global payment adapters.',
    packIranShort: 'Iran Pack (10%)',
    packGlobalShort: 'Global Pack (8.5%)',

    // --- Auth & Onboarding ---
    authTagline: 'Business Operating System',
    authHeroTitle: 'Everything your business needs. One connected platform.',
    authHeroDesc:
      'Unified CRM, sales, inventory, projects, and double-entry accounting across isolated workspaces with role-based access control.',
    authCloudFooter: 'Brandyar Cloud · Multi-Tenant Platform',
    authSelfHostedFooter: 'Brandyar · Dedicated Business OS',
    authTabRegister: 'New Org',
    authTabLogin: 'Sign In',
    authTabInvite: 'Join Invite',
    authTitleBootstrap: 'Initial Super Admin Setup',
    authDescBootstrap:
      'The first registered account automatically becomes the Platform Super Admin.',
    authTitleRegister: 'Create Organization & Workspace',
    authDescRegister:
      'Launch your organization and isolated workspace in seconds.',
    authTitleLogin: 'Sign in to your workspace',
    authDescLogin: 'Enter your credentials to continue.',
    authDescLoginLocked:
      'Public registration is disabled on this instance. Sign in or join via invite.',
    authTitleInvite: 'Join via Invitation Link',
    authDescInvite:
      'Enter the invitation code or link shared by your workspace administrator.',
    authInviteCodeLabel: 'Invitation Code',
    authInviteCodePlaceholder: 'Paste invite token...',
    authVerifyInviteBtn: 'Verify Invitation',
    authVerifyingInvite: 'Verifying invite...',
    authOrgWorkspaceLabel: 'Org / Workspace',
    authInvitedEmailLabel: 'Invited Email',
    authAssignedRoleLabel: 'Assigned Role',
    authFullNameLabel: 'Full Name',
    authFullNamePlaceholder: 'e.g. Alex Morgan',
    authOrgNameLabel: 'Organization',
    authOrgNamePlaceholder: 'e.g. Atlas Group',
    authFirstWorkspaceLabel: 'First Workspace',
    authFirstWorkspacePlaceholder: 'e.g. Main Operations',
    authWorkEmailLabel: 'Work Email',
    authPasswordLabel: 'Password (min. 8 characters)',
    authExistingPasswordLabel: 'Your Existing Account Password',
    authStartingPresetLabel: 'Starting Market Preset',
    authChangeCodeBtn: 'Change',
    authConnecting: 'Connecting...',
    authSubmitRegister: 'Create Organization',
    authSubmitLogin: 'Sign In',
    authSubmitInvite: 'Accept Invite & Join',

    // --- Common Actions & Statuses ---
    all: 'All',
    close: 'Close',
    cancel: 'Cancel',
    save: 'Save',
    savingEllipsis: 'Saving...',
    create: 'Create',
    remove: 'Remove',
    actions: 'Actions',
    status: 'Status',
    name: 'Name',
    emailLabel: 'Email',
    phoneLabel: 'Phone',
    created: 'Created',
    youLabel: 'You',
    copied: 'Copied',
    enabled: 'Enabled',
    disabled: 'Disabled',
    active: 'Active',
    suspended: 'Suspended',
    completed: 'Completed',
    draft: 'Draft',
    confirmed: 'Confirmed',
    paid: 'Paid',
    cancelled: 'Cancelled',
    markPaid: 'Paid',
    unpaid: 'Unpaid',
    todo: 'To Do',
    in_progress: 'In Progress',
    done: 'Done',

    // --- Overview, Sales, Inventory, Projects, Finance, Modules, Automation, HR, Marketing ---
    newOrder: 'New Hybrid Order',
    confirmOrder: 'Confirm Order & Emit Events',
    recordPayment: 'Record Payment',
    physicalProduct: 'Physical Product',
    serviceItem: 'Service',
    digitalItem: 'Digital',
    kpiRevenue: 'Settled Revenue',
    kpiReceivable: 'Accounts Receivable',
    kpiActiveProjects: 'Active Projects',
    kpiLowStock: 'Low Stock SKUs',
    recentEvents: 'Live Core Event Stream',
    recentOrders: 'Recent Orders',
    viewAll: 'View all',
    hybridFlowTitle: 'Test the Hybrid Golden Flow',
    hybridFlowDesc:
      'Confirm an order combining physical goods and services to watch Inventory, Projects, and the Double-Entry Ledger react in real time. Toggle modules off in Modules & Store to verify optional coupling.',
    goToSales: 'Open Sales Orders',
    orderNumber: 'Order #',
    party: 'Party',
    itemsSummary: 'Line Items',
    total: 'Total',
    subtotal: 'Subtotal',
    tax: 'Tax',
    sku: 'SKU',
    type: 'Type',
    unitPrice: 'Unit Price',
    onHand: 'On Hand',
    reserved: 'Reserved',
    available: 'Available',
    reorderPoint: 'Reorder Pt.',
    restock: 'Restock (+5)',
    lowStockAlert: 'Below reorder',
    healthyStock: 'In stock',
    linkedOrder: 'Linked Order',
    tasks: 'Delivery Tasks',
    completeProject: 'Complete Project',
    newProject: 'New Project',
    newTask: 'New Task',
    allProjectsFilter: 'All Projects',
    projectsViewKanban: 'Board',
    projectsViewList: 'List',
    projectsViewTime: 'Time',
    projectsKpiActive: 'Active Projects',
    projectsKpiTasksDone: 'Completed Tasks',
    projectsKpiLoggedHours: 'Logged Hours',
    projectsKpiUnbilledValue: 'Unbilled Value',
    projectsKpiLiveTimer: 'Live Timer',
    projectsTimerIdle: 'Ready to track',
    projectsTimerRunning: 'Running live',
    projectsStartTimer: 'Start Timer',
    projectsStopTimer: 'Stop & Save',
    projectsLogManual: 'Log Manual Time',
    projectsManualTab: 'Manual Entry',
    projectsLiveTab: 'Live Timer',
    projectsHourlyRate: 'Hourly Rate',
    projectsPerHour: '/hr',
    projectsTaskTitleLabel: 'Task Title',
    projectsTaskTitlePh: 'e.g. Configure payment gateway webhooks',
    projectsAssigneeLabel: 'Assignee',
    projectsAssigneePh: 'e.g. Alex Morgan',
    projectsPriorityLabel: 'Priority',
    projectsEstimateHoursLabel: 'Estimate (hours)',
    projectsDueDateLabel: 'Due Date',
    projectsProjectTitleLabel: 'Project Title',
    projectsProjectTitlePh: 'e.g. Customer Portal Rollout',
    projectsProjectDescLabel: 'Project Scope & Notes',
    projectsProjectDescPh: 'Deliverables and brief scope...',
    projectsSubtasksLabel: 'Subtasks',
    projectsAddSubtaskPh: 'Add a checklist subtask...',
    projectsNoTasksInCol: 'No tasks in this column',
    projectsNoProjectsYet: 'No projects created yet.',
    projectsSelectTaskOptional: 'Select task (optional)',
    projectsWorkDescPh: 'What are you working on?',
    projectsDurationMinPh: 'Minutes',
    projectsBillableLabel: 'Billable',
    projectsNonBillableLabel: 'Non-billable',
    projectsUnbilledLabel: 'Unbilled',
    projectsInvoicedLabel: 'Invoiced',
    projectsGenerateInvoiceBtn: 'Generate Time Invoice',
    projectsReadyToInvoiceTitle: 'Ready to Invoice',
    projectsNoTimeEntries: 'No time entries logged yet.',
    projectsColProjectTask: 'Project / Task',
    projectsColWorkDesc: 'Work Description',
    projectsColMember: 'Member',
    projectsColDuration: 'Duration',
    projectsColAmount: 'Amount',
    projectsColBilling: 'Billing Status',
    projectsSourceProject: 'Project',
    prio_low: 'Low',
    prio_medium: 'Medium',
    prio_high: 'High',
    prio_urgent: 'Urgent',
    invoicesTab: 'Invoices',
    quotesTab: 'Quotes',
    creditNotesTab: 'Credit Notes',
    recurringTab: 'Recurring',
    expensesTab: 'Expenses',
    accountsTab: 'Accounts',
    statementsTab: 'Statements',
    ledgerTab: 'Ledger',
    invoiceNumber: 'Invoice #',
    issuedAt: 'Issued',
    account: 'Ledger Account',
    debit: 'Debit',
    credit: 'Credit',
    finPartialStatus: 'Partial',
    finPaidAmount: 'Paid',
    finRemainingBalance: 'Balance Due',
    finKpiRevenue: 'Recognized Revenue',
    finKpiExpenses: 'Approved Expenses',
    finKpiNetProfit: 'Net Profit / Loss',
    finKpiCashBalance: 'Operating Cash',
    finKpiReceivables: 'Accounts Receivable',
    finNewQuoteBtn: 'New Quote',
    finNewExpenseBtn: 'Record Expense',
    finNewAccountBtn: 'Add Account',
    finRecordPaymentBtn: 'Record Payment',
    finPrintPreviewBtn: 'Print / PDF',
    finPaymentHistoryTitle: 'Payment History',
    finPaymentAmountLabel: 'Payment Amount',
    finPaymentMethodLabel: 'Payment Method',
    finPaymentRefLabel: 'Payment Reference',
    finPaymentRefPh: 'e.g. Wire reference or transaction ID',
    finPaymentNoteLabel: 'Payment Note',
    finPaymentNotePh: 'Optional note...',
    finPayFullRemainingBtn: 'Pay Remaining',
    finQuoteNumber: 'Quote #',
    finValidUntil: 'Valid Until',
    finConvertToInvoiceBtn: 'Convert to Invoice',
    finNoQuotesYet: 'No quotes or estimates created yet.',
    finQuoteLinesLabel: 'Quote Line Items',
    finQuoteLineDescPh: 'Product or service description...',
    finQuoteFromCatalogPh: 'Quick-fill from catalog (optional)',
    finQuoteNotesPh: 'Terms, delivery timeline, or warranty notes...',
    finSourceQuote: 'Quote',
    finExpenseNumber: 'Expense #',
    finVendorLabel: 'Vendor / Payee',
    finVendorPh: 'e.g. Cloud host, hardware supplier...',
    finExpenseDescLabel: 'Expense Description',
    finExpenseDescPh: 'What was purchased or paid for?',
    finExpenseAccountLabel: 'Expense Account',
    finExpenseProjectLabel: 'Assign to Project (optional)',
    finNoProjectOption: 'General / No Project',
    finExpenseDateLabel: 'Expense Date',
    finReceiptRefLabel: 'Receipt / Bill Ref',
    finReceiptRefPh: 'e.g. REC-1042',
    finApproveNowCheck: 'Approve immediately & post to Double-Entry Ledger',
    finApproveBtn: 'Approve & Post',
    finRejectBtn: 'Reject',
    finNoExpensesYet: 'No expenses recorded yet.',
    finAccountCodeLabel: 'Account Code',
    finAccountCodePh: 'e.g. 5500',
    finAccountNameFaLabel: 'Persian Account Name',
    finAccountNameFaPh: 'e.g. هزینه سفر و مأموریت',
    finAccountNameEnLabel: 'English Account Name',
    finAccountNameEnPh: 'e.g. Travel & Field Expenses',
    finAccountTypeLabel: 'Account Type',
    finAccountBalanceCol: 'Current Balance',
    finSystemAccountLabel: 'System',
    finCustomAccountLabel: 'Custom',
    finPnlTitle: 'Profit & Loss Statement (P&L)',
    finPnlSubtitle: 'Computed live from balanced Double-Entry Ledger lines',
    finPnlRevenueSection: 'Revenue',
    finPnlExpensesSection: 'Operating Expenses',
    finPnlTotalRevenue: 'Total Revenue',
    finPnlTotalExpenses: 'Total Expenses',
    finPnlNetIncome: 'Net Income / (Loss)',
    finPnlMargin: 'Net Margin',
    finBalanceSheetTitle: 'Balance Sheet',
    finBalanceSheetSubtitle: 'Assets = Liabilities + Equity',
    finAssetsSection: 'Assets',
    finLiabilitiesSection: 'Liabilities',
    finEquitySection: 'Equity',
    finCurrentPeriodEarnings: 'Current Period Net Earnings',
    finTotalAssets: 'Total Assets',
    finTotalLiabEquity: 'Total Liabilities & Equity',
    finBalancedCheck: 'Balance Sheet is in balance',
    finArAgingTitle: 'Accounts Receivable Aging',
    finAging0_30: 'Current (0–30d)',
    finAging31_60: '31–60 Days',
    finAging61_90: '61–90 Days',
    finAging90Plus: '90+ Days',
    finStatusCredited: 'Credited',
    finCreditedAmount: 'Credited',
    finIssueCreditNoteBtn: 'Issue Credit Note',
    finCreditNoteTitle: 'Issue Credit Note / Refund',
    finCreditNoteNumber: 'Credit Note #',
    finCreditReasonLabel: 'Reason for Credit / Refund',
    finCreditReasonPh: 'e.g. Service scope adjustment, agreed discount, or return...',
    finCreditFullCheck: 'Credit full remaining balance of this invoice',
    finCreditAmountLabel: 'Credit Note Amount (incl. tax)',
    finCreditRefundHint: 'Cash refund to customer (Cr 1010 Cash)',
    finCreditArHint: 'Receivables reduction (Cr 1100 AR)',
    finNoCreditNotesYet: 'No credit notes or refunds recorded yet.',
    finSourceInvoice: 'Source Invoice',
    finNewRecurringBtn: 'New Recurring Schedule',
    finRunDueNowBtn: 'Run All Due',
    finGenerateNowBtn: 'Generate Invoice Now',
    finRecurringTitleLabel: 'Schedule Title',
    finRecurringTitlePh: 'e.g. Monthly Hosting & Retainer',
    finRecurringFreqLabel: 'Billing Frequency',
    finFreq_weekly: 'Weekly',
    finFreq_monthly: 'Monthly',
    finFreq_quarterly: 'Quarterly',
    finFreq_annual: 'Annual',
    finRecurringStatus_active: 'Active',
    finRecurringStatus_paused: 'Paused',
    finRecurringStatus_completed: 'Completed',
    finNextRunDate: 'Next Run Date',
    finEndDateOptional: 'End Date (Optional)',
    finGeneratedCountLabel: 'Generated',
    finPauseScheduleBtn: 'Pause',
    finResumeScheduleBtn: 'Resume',
    finConfirmDeleteSchedule: 'Confirm Delete',
    finNoRecurringYet: 'No recurring invoice schedules yet.',
    finDueBadge: 'Due',
    finCashFlowTitle: 'Cash Flow Statement',
    finCashFlowSubtitle: 'Actual inflows and outflows across Operating Cash & Bank (1010)',
    finCashInflowsLabel: 'Cash Inflows (Collections)',
    finCashCollectionsItem: 'Customer Invoice Collections',
    finCashOutflowsLabel: 'Cash Outflows',
    finCashExpensesItem: 'Approved Operating Expenses Paid',
    finCashRefundsItem: 'Customer Cash Refunds (Credit Notes)',
    finNetCashFlowLabel: 'Net Cash Flow',
    finEndingCashCheck: 'Ending Cash & Bank Balance (1010)',
    finPrintDocInvoice: 'Official Tax Invoice',
    finPrintDocQuote: 'Commercial Quote / Estimate',
    finPrintBilledTo: 'Billed To',
    finPrintIssuedBy: 'Issued By',
    finPrintDueDate: 'Due Date',
    finPrintActionBtn: 'Print / Save PDF',
    finPrintPackNotice: 'Tax computed according to active workspace Country Pack',
    accType_asset: 'Asset',
    accType_liability: 'Liability',
    accType_equity: 'Equity',
    accType_revenue: 'Revenue',
    accType_expense: 'Expense',
    quote_draft: 'Draft',
    quote_sent: 'Sent',
    quote_accepted: 'Accepted',
    quote_declined: 'Declined',
    quote_converted: 'Converted',
    exp_pending: 'Pending Approval',
    exp_approved: 'Approved & Posted',
    exp_rejected: 'Rejected',
    payMethod_bank_transfer: 'Bank Transfer',
    payMethod_card: 'Card / Gateway',
    payMethod_cash: 'Cash',
    payMethod_check: 'Check',
    enabledModulesTitle: 'Brandyar Module Ecosystem',
    enabledModulesSubtitle:
      'Enable only the modules your business operates. Navigation, RBAC permissions, and Event Bus subscriptions adapt immediately.',
    requiredBy: 'Required by',
    dependencies: 'Dependencies',
    optionalLinks: 'Optional events with',
    emits: 'Emits',
    subscribes: 'Subscribes',
    countryPacksTitle: 'Localization & Country Packs',
    activePack: 'Active Pack',
    activatePack: 'Activate Pack',
    automationTitle: 'Event-Driven Automation Engine',
    automationSubtitle:
      'Cross-module workflow rules. If a target module is disabled, its rule safely skips without breaking operations.',
    runs: 'runs',
    selectParty: 'Select Party',
    addLine: 'Add Line Item',
    createHybridOrder: 'Create Draft Order',
    createAndConfirm: 'Create & Confirm Now',
    quantity: 'Qty',
    resetDemo: 'Reset Sample Data',
    hrTitle: 'Human Resources & Teams',
    hrSubtitle: 'Organizational roster and workspace members',
    marketingTitle: 'Campaigns & Outreach',
    marketingSubtitle: 'Audience campaigns connected to unified CRM parties',
    department: 'Department',
    roleTitle: 'Role',
    channel: 'Channel',
    audience: 'Target Segment',
    sent: 'Delivered',
    conversion: 'Conversion',
    eventBusCaption: 'Recorded via Transactional Outbox',
    disabledModuleNotice: 'Module disabled',

    // --- CRM & Sales Pipeline ---
    newParty: 'New Party',
    customers: 'Customers',
    leads: 'Leads',
    vendors: 'Vendors',
    contact: 'Primary Contact',
    roles: 'Roles',
    city: 'City',
    ltv: 'Lifetime Value',
    roleLead: 'Lead',
    roleCustomer: 'Customer',
    roleVendor: 'Vendor',
    rolePartner: 'Partner',
    src_direct: 'Direct',
    src_inbound: 'Inbound',
    src_referral: 'Referral',
    src_campaign: 'Campaign',
    src_partner: 'Partner',
    note_note: 'Note',
    note_call: 'Call',
    note_meeting: 'Meeting',
    note_email: 'Email',
    note_followup: 'Follow-up',
    partyDetailTitle: 'Unified Party Record',
    linkedOrders: 'Orders',
    linkedInvoices: 'Invoices',
    linkedProjects: 'Projects',
    timeline: 'Unified Activity Timeline',
    convertToCustomer: 'Convert Lead to Customer',
    crmPipelineTab: 'Pipeline',
    crmDirectoryTab: 'Parties',
    newDeal: 'New Deal',
    openPipeline: 'Open Pipeline',
    openOpportunitiesLabel: 'active opportunities',
    weightedForecast: 'Weighted Forecast',
    weightedForecastHint: 'Probability-weighted value',
    wonRevenue: 'Closed Won',
    dealsClosedWonLabel: 'deals closed won',
    winRate: 'Win Rate',
    hideLostColumn: 'Hide Closed Lost column',
    showLostColumn: 'Show Closed Lost',
    stageQualification: 'Qualification',
    stageDiscovery: 'Discovery',
    stageProposal: 'Proposal',
    stageNegotiation: 'Negotiation',
    stageWon: 'Closed Won',
    stageLost: 'Closed Lost',
    moveStageLabel: 'Move stage',
    linkedOrderPrefix: 'Order:',
    noDealsInStage: 'No deals here',
    convertDealToOrder: 'Convert to Order',
    leadScore: 'Lead Score',
    acquisitionSource: 'Source',
    nextFollowUp: 'Next Follow-up',
    logInteraction: 'Log Interaction',
    dealTitleLabel: 'Deal Title',
    dealTitlePlaceholder: 'e.g. Enterprise POS & Deployment Rollout',
    dealValueLabel: 'Deal Value',
    dealProbabilityLabel: 'Probability (%)',
    pipelineStageLabel: 'Pipeline Stage',
    expectedCloseLabel: 'Expected Close',
    notesLabel: 'Notes',
    partyNameLabel: 'Company / Party Name',
    drawerTabTimeline: 'Timeline',
    drawerTabDeals: 'Deals',
    drawerTabOps: 'Operations',
    notePlaceholder: 'Record call summary, meeting notes, or next steps...',
    noDealsForParty: 'No deals linked to this party yet.',

    // --- Settings, Team, RBAC, Security & Audit ---
    settingsGeneral: 'General',
    settingsTeam: 'Team',
    settingsSecurity: 'Security',
    settingsRbac: 'Roles & Access',
    settingsAudit: 'Audit Log',
    languageLabel: 'Interface Language & Direction',
    calendarLabel: 'Calendar System',
    currencyLabel: 'Workspace Base Currency',
    countryPackLabel: 'Tax & Payment Country Pack',
    jalali: 'Jalali (Shamsi)',
    gregorian: 'Gregorian',
    permissionKey: 'Permission Key (RBAC)',
    ownerRole: 'Owner',
    managerRole: 'Ops Manager',
    memberRole: 'Member (Own/Team)',
    role_owner: 'Owner',
    role_admin: 'Admin',
    role_manager: 'Manager',
    role_member: 'Member',
    role_viewer: 'Viewer',
    inviteComposerTitle: 'Invite Team Member (Zero-SMTP Invite Link)',
    inviteComposerDesc:
      'Generates a cryptographically signed 7-day single-use invite link you can copy and share over Slack, WhatsApp, Telegram, or email.',
    generateInviteBtn: 'Generate Invite Link',
    generatingInvite: 'Generating...',
    inviteReadyPrefix: 'One-time invite link ready (shown once):',
    copyFullLink: 'Copy Link',
    copyCodeOnly: 'Copy Code',
    codeCopied: 'Code Copied',
    workspaceMembersTitle: 'Workspace Members',
    organizationPrefix: 'Organization:',
    membersCountLabel: 'members',
    loadingMembers: 'Loading workspace members...',
    memberColHeader: 'Member',
    rbacRoleColHeader: 'RBAC Role',
    joinedColHeader: 'Joined',
    suspendBtn: 'Suspend',
    activateBtn: 'Activate',
    invitationsLogTitle: 'Invitations Log',
    noInvitationsYet: 'No invitations issued yet for this workspace.',
    inviteStatusPending: 'Pending',
    inviteStatusAccepted: 'Accepted',
    inviteStatusRevoked: 'Revoked',
    revokeLinkBtn: 'Revoke',
    rbacMatrixTitle: 'Server-Enforced RBAC Permission Matrix',
    activeRolePrefix: 'Your active role in this workspace:',
    allowLabel: 'ALLOW',
    auditTrailTitle: 'Immutable Governance & Security Audit Trail',
    auditTrailDesc:
      'Append-only log of sign-ins, role changes, invitations, settings updates, and settlements',
    noAuditPermission:
      'Your current role does not have permission to view audit logs (audit:read).',
    noAuditEntries: 'No governance audit entries recorded yet.',
    operationalEventStreamTitle: 'Operational Module Event Stream',
    changePasswordTitle: 'Change Account Password',
    changePasswordDesc:
      'Your new password is salted and hashed securely. Optionally sign out all other active devices.',
    currentPasswordLabel: 'Current password',
    newPasswordLabel: 'New password (min 8 chars)',
    confirmNewPasswordLabel: 'Confirm new password',
    revokeOtherDevicesCheck: 'Sign out all other devices after changing password',
    updatePasswordBtn: 'Update Password',
    updatingEllipsis: 'Updating...',
    activeSessionsTitle: 'Active Sessions & Devices',
    activeSessionsCountLabel: 'active session(s)',
    signOutOtherDevicesBtn: 'Sign out other devices',
    signingOutEllipsis: 'Signing out...',
    loadingSessions: 'Loading active sessions...',
    noSessionsFound: 'No active sessions found.',
    currentDeviceLabel: 'Current Device',
    lastSeenPrefix: 'Last seen:',
    expiresPrefix: 'Expires:',
    revokingEllipsis: 'Revoking...',
    signOutThisDeviceBtn: 'Sign out',
    revokeSessionBtn: 'Revoke',

    // --- Platform Super Admin & Translation Studio ---
    platformLoading: 'Loading Platform Super Admin console...',
    platformControlBadge: 'Instance Control Plane · Super Admin',
    platformHeroTitle: 'Global Organizations, Users & Instance Policies',
    platformHeroDesc:
      'Control public sign-ups, provision client organizations with zero-SMTP owner invite links, and audit activity across your Self-Hosted or Cloud instance.',
    statOrganizations: 'Organizations',
    statWorkspaces: 'Workspaces',
    statTotalUsers: 'Total Users',
    statPendingInvites: 'Pending Invites',
    platformTabPolicies: 'Policies',
    platformTabOrganizations: 'Organizations',
    platformTabUsers: 'Users',
    platformTabLanguages: 'Languages',
    platformTabAudit: 'Audit Log',
    policyDeploymentTitle: 'Deployment Mode',
    policyDeploymentDesc:
      'Identifies whether this instance runs as Self-Hosted or Brandyar Cloud.',
    policyRegistrationTitle: 'Allow Public Registration',
    policyRegistrationDesc:
      'Set to Invite-Only on private enterprise servers so only invited users can join.',
    policyOpenSignUp: 'Open Sign-Up',
    policyInviteOnly: 'Invite-Only',
    policyInviteDeliveryTitle: 'Invitation Delivery Strategy',
    policyInviteDeliveryDesc:
      'Link-Only mode works out-of-the-box without SMTP credentials on air-gapped or private servers.',
    policyLinkOnly: 'Link Only (Zero-SMTP)',
    policyLinkAndSmtp: 'Link + Optional SMTP',
    provisionOrgTitle: 'Provision New Client Organization',
    provisionOrgDesc:
      'Create an isolated organization and workspace, then share the one-time Owner setup link directly.',
    provisionOrgNamePh: 'Organization Name',
    provisionWsNamePh: 'Initial Workspace',
    provisionBtn: 'Provision',
    ownerHandoverPrefix: 'Owner handover link:',
    copyOwnerLinkBtn: 'Copy Owner Link',
    colOrganization: 'Organization',
    colRegion: 'Region',
    colWorkspaces: 'Workspaces',
    colMembers: 'Members',
    colUser: 'User',
    colPlatformRole: 'Platform Role',
    standardUserLabel: 'Standard User',
    revokeAdminBtn: 'Revoke Admin',
    makeSuperAdminBtn: 'Make Super Admin',
    suspendAccountBtn: 'Suspend',
    reactivateAccountBtn: 'Reactivate',
    noPlatformAudit: 'No platform audit entries yet.',

    // Translation Studio itself
    langLoading: 'Loading Languages & Translation Studio...',
    langAddTitle: 'Add New Platform Language (RTL or LTR)',
    langAddDesc:
      'Any enabled language immediately becomes available in Workspace Settings and Sign-In with automatic RTL/LTR layout switching.',
    langCodePh: 'Code (e.g. ar, tr, de)',
    langNativePh: 'Native Name (e.g. العربية)',
    langEnPh: 'English Name (Arabic)',
    langDirRtl: 'RTL (Right-to-Left)',
    langDirLtr: 'LTR (Left-to-Right)',
    langCalGreg: 'Greg',
    langCalJalali: 'Jalali',
    langAddBtn: 'Add Language',
    langRegisteredTitle: 'Registered Languages',
    langSystemTag: 'System',
    langOverridesLabel: 'Overrides',
    langTranslatedLabel: 'Translated',
    langSystemHelp:
      'Built-in language — enter values below to override default wording.',
    langCustomHelp: 'Empty keys automatically fall back to English.',
    langPreviewBtn: 'Switch UI to Language',
    langSaveBtn: 'Save Translations',
    langEnabledForUsers: 'Enabled',
    langDisabledDraft: 'Disabled',
    langDeleteBtn: 'Delete Language',
    langSearchPh: 'Search UI keys, English, or Persian reference...',
    langFilterAll: 'All',
    langFilterMissing: 'Missing',
    langFilterTranslated: 'Translated',
    langNoKeysMatch: 'No translation keys match your filter.',
    langCatAll: 'All Sections',
    langCat_navigation: 'Sidebar & Navigation',
    langCat_modules: 'Modules & Packs',
    langCat_auth: 'Auth & Onboarding',
    langCat_crm: 'CRM & Pipeline',
    langCat_operations: 'Sales, Inventory, Projects & Finance',
    langCat_settings: 'Settings & Security',
    langCat_platform: 'Super Admin',
    langCat_errors: 'Errors & Notifications',

    // --- Notifications & Errors (Client + Server Mapped) ---
    noticePasswordUpdated: 'Password updated successfully.',
    noticeLanguageCreated:
      'New language added. You can now write and publish UI translations below.',
    noticeLanguageUpdated: 'Language settings updated live across the platform.',
    noticeTranslationsSaved: 'Translations saved and applied live.',
    noticeLanguageDeleted: 'Custom language deleted.',
    errPasswordTooShort: 'New password must be at least 8 characters.',
    errPasswordMismatch: 'New password confirmation does not match.',
    errInvalidCredentials: 'Invalid email or password.',
    errAccountSuspended: 'Your account has been suspended.',
    errEmailExists: 'An account with this email already exists.',
    errRegistrationDisabled:
      'Public registration is disabled on this instance. Please join with an invitation link.',
    errInviteInvalid: 'Invitation link or code is invalid or expired.',
    errRateLimited: 'Too many attempts. Please wait a few minutes and try again.',
    errPermissionDenied: 'You do not have permission to perform this action.',
    errUnauthorized: 'Your session has expired. Please sign in again.',
    errDbUnavailable: 'Unable to connect to PostgreSQL database.',
    errModuleRequired:
      'This module is required by another active module and cannot be disabled.',
    errLanguageNotEnabled: 'Selected language is not enabled on this server.',
    errLanguageExists: 'This language code already exists.',
    errLanguageLastEnabled: 'At least one language must remain enabled.',
    errLanguageSystemDelete: 'Built-in system languages cannot be deleted.',
    errGenericOperation: 'Operation failed. Please try again.',
    errSearchUnavailable: 'Search is currently unavailable.',
    errFinanceDisabledForInvoice:
      'Finance module must be enabled to generate invoices from project time.',
    errNoUnbilledTime:
      'No completed unbilled billable time entries found for this project.',
    errInvoicedTimeLocked: 'Invoiced time entries cannot be deleted.',
    errAccountCodeExists: 'This account code already exists in your Chart of Accounts.',
    errPaymentExceedsBalance: 'Payment amount exceeds the remaining invoice balance.',
    errInvoiceAlreadyPaid: 'This invoice is already fully paid.',
    errExpenseApprovedLocked: 'Approved expenses posted to the ledger cannot be deleted.',
    errQuoteAlreadyConverted: 'This quote has already been converted to an invoice.',
    errCreditReasonRequired: 'A credit note reason is required.',
    errInvoiceAlreadyCredited: 'Invoice has already been fully credited.',
    errCreditExceedsBalance: 'Credit amount exceeds remaining uncredited invoice balance.',
    errRecurringNotFound: 'Recurring invoice schedule not found.',
    errRecurringCompleted: 'Completed recurring schedules cannot be resumed or executed.',
    errNoDueRecurring: 'No recurring invoice schedules are currently due.',

    // --- Pagination & Searchable Relational Pickers ---
    pagShowing: 'Showing',
    pagOf: 'of',
    pagRowsPerPage: 'per page',
    pagPrev: 'Prev',
    pagNext: 'Next',
    pagPage: 'Page',
    pagLoading: 'Loading...',
    pagSearchRecordsPh: 'Search records...',
    comboSearchPh: 'Type to search...',
    comboNoMatches: 'No matching items found.',
    comboSearching: 'Searching...',
    comboClear: 'Clear selection',
    comboSelectPh: 'Select an option...',
    comboResultsHint: 'Live database lookup',

    // --- Document & File Management ---
    filesNav: 'Files',
    filesTitle: 'Document & File Management',
    filesSubtitle: 'Organize folders, track versions, preview securely, and link files to workspace records',
    filesAllFiles: 'All Files',
    filesRootFolder: 'Root (Unfiled)',
    filesFoldersHeading: 'Folders',
    filesNewFolder: 'New Folder',
    filesFolderNamePh: 'Folder name (e.g. Contracts)',
    filesRenameFolder: 'Rename Folder',
    filesDeleteFolder: 'Delete Folder',
    filesUploadBtn: 'Upload File',
    filesUploadTitle: 'Upload New Document',
    filesDropPrompt: 'Drag and drop a file here, or click to browse',
    filesSizeLimitHint: 'Max 10 MB · Images, PDF, Office docs, text, and CSV',
    filesSelectedFile: 'Selected File',
    filesTargetFolder: 'Destination Folder',
    filesLinkTypeLabel: 'Link to Record (Optional)',
    filesLinkNone: 'No link',
    filesLinkParty: 'Customer / Party',
    filesLinkProject: 'Project',
    filesLinkOrder: 'Sales Order',
    filesLinkInvoice: 'Invoice',
    filesLinkRecordLabel: 'Linked Record',
    filesChangeNoteLabel: 'Version Note (Optional)',
    filesChangeNotePh: 'e.g. Signed contract PDF or final design export',
    filesUploadingEllipsis: 'Uploading...',
    filesSearchPh: 'Search by file name or uploader...',
    filesFilterAllEntities: 'All Links',
    filesFilterUnlinked: 'Unlinked',
    filesColName: 'File Name',
    filesColVersion: 'Version',
    filesColSize: 'Size',
    filesColLinked: 'Linked Record',
    filesColUpdated: 'Updated',
    filesColActions: 'Actions',
    filesEmptyTitle: 'No files in this view yet',
    filesEmptyDesc:
      'Upload contracts, receipts, project deliverables, and client attachments with full version history.',
    filesPreviewBtn: 'Preview',
    filesDownloadBtn: 'Download',
    filesDetailsTitle: 'Document Details & Version History',
    filesPreviewTab: 'Preview',
    filesVersionsTab: 'Version History',
    filesMetaTab: 'Folder & Link',
    filesPreviewLoading: 'Loading secure preview...',
    filesPreviewUnsupported:
      'Inline preview is not available for this file format. Download the file directly.',
    filesUploadNewVersion: 'Upload New Version',
    filesCurrentVersion: 'Current version',
    filesUploadedBy: 'Uploaded by',
    filesSaveMetaBtn: 'Save Changes',
    filesDeleteFileBtn: 'Delete File',
    filesStorageLocal: 'Local Disk Storage',
    filesStorageS3: 'S3 Object Storage',
    filesRenameFileLabel: 'File Name',

    // --- Central Notification Center ---
    notifBellLabel: 'Notification Center',
    notifTitle: 'Notifications',
    notifTabInbox: 'Inbox',
    notifTabPrefs: 'Preferences',
    notifFilterAll: 'All',
    notifFilterUnread: 'Unread',
    notifMarkAllRead: 'Mark all read',
    notifEmptyAll: 'No notifications yet.',
    notifEmptyUnread: 'All caught up — no unread notifications.',
    notifLoadMore: 'Load more',
    notifPrefsDesc:
      'Choose which workspace updates appear in your live in-app notification center.',
    notifCat_crm: 'CRM & Deals',
    notifCat_sales: 'Sales & Orders',
    notifCat_projects: 'Projects & Tasks',
    notifCat_finance: 'Finance, Invoices & Expenses',
    notifCat_files: 'Files & Documents',
    notifCat_system: 'System & Security',
    notifEmailDigestLabel: 'Email digest notifications (when SMTP is configured)',
    notifPrefsSaved: 'Notification preferences saved.',

    // --- File Errors ---
    errFileTooLarge: 'File exceeds the 10 MB maximum upload size.',
    errBlockedFileType: 'This file type is blocked for security reasons.',
    errFileEmpty: 'Uploaded file cannot be empty.',
    errFileNotFound: 'File not found.',
    errFolderNotFound: 'Folder not found.',

    // --- Contracts & Payment Milestones ---
    contractsNav: 'Contracts',
    contractsTitle: 'Contracts & Payment Milestones',
    contractsSubtitle:
      'Manage client agreements, attach signed PDF files and projects, and convert milestones directly into ledger-backed invoices',
    newContract: 'New Contract',
    contractNumber: 'Contract #',
    contractTitle: 'Contract Title',
    contractTitlePh: 'e.g. Annual Brand Retainer & Support Agreement',
    contractStatus: 'Status',
    contractBillingCycle: 'Billing Cycle',
    contractStartDate: 'Start Date',
    contractEndDate: 'End Date',
    contractValue: 'Total Value',
    contractMilestones: 'Payment Milestones',
    contractAddMilestone: 'Add Payment Milestone',
    contractMilestoneTitle: 'Milestone Title',
    contractMilestoneTitlePh: 'e.g. Kickoff Deposit (40%)',
    contractMilestoneAmount: 'Amount',
    contractMilestoneDueDate: 'Due Date',
    contractMilestoneInvoiceBtn: 'Issue Invoice',
    contractMilestoneInvoiced: 'Invoiced',
    contractMilestonePaid: 'Paid',
    contractMilestonePending: 'Pending',
    contractLinkedProject: 'Linked Project (Optional)',
    contractSignedFile: 'Signed PDF File (Optional)',
    contractNoContracts: 'No contracts yet.',
    contractNoContractsDesc:
      'Create a new contract or convert a CRM deal directly into a draft agreement.',
    contractDeleteBtn: 'Delete Contract',
    contractDetailsTitle: 'Contract Details & Milestones',
    contractAllStatuses: 'All Statuses',
    contractActiveCount: 'Active Contracts',
    contractTotalValue: 'Total Contract Value',
    contractPendingMilestones: 'Pending Milestones',
    ctrStatus_draft: 'Draft',
    ctrStatus_sent: 'Sent',
    ctrStatus_active: 'Active',
    ctrStatus_expiring: 'Expiring Soon',
    ctrStatus_expired: 'Expired',
    ctrStatus_terminated: 'Terminated',
    ctrCycle_one_time: 'One-Time / Fixed',
    ctrCycle_monthly: 'Monthly Retainer',
    ctrCycle_quarterly: 'Quarterly',
    ctrCycle_annual: 'Annual',
    contractNotesPh: 'Scope terms, renewal clauses, or SLA notes...',
    contractCreateBtn: 'Create Contract',
    contractSaving: 'Saving...',
    contractViewDetails: 'Manage Milestones',
    contractNoMilestones: 'No payment milestones defined yet.',
    contractMilestoneCount: 'milestones',

    // --- Flexible Deal Conversion Actions ---
    convertDealToProject: 'Convert to Project',
    convertDealToContract: 'Convert to Contract',
    convertDealToQuote: 'Draft Quote',
    linkedProjectPrefix: 'Project:',
    linkedContractPrefix: 'Contract:',
    linkedQuotePrefix: 'Quote:',

    // --- TopBar Quick Create & Action Modes ---
    quickCreateBtn: 'Quick Create',
    quickCreateTitle: 'Create New Record',
    quickCreateParty: 'New Customer / Party',
    quickAct_quick_menu: 'Quick Create Menu (+) — Recommended',
    quickAct_deal: 'Direct Button: New Deal (CRM)',
    quickAct_project: 'Direct Button: New Project',
    quickAct_contract: 'Direct Button: New Contract',
    quickAct_quote: 'Direct Button: New Quote',
    quickAct_order: 'Direct Button: New Sales Order',
    quickAct_file: 'Direct Button: Upload Document',

    // --- Workspace UI Customization Studio ---
    settingsCustomization: 'Customization',
    custTitle: 'Workspace Customization Studio',
    custSubtitle:
      'Tailor your business mode, top bar button, CRM deal conversions, sidebar order, and terminology to match your workflow.',
    custBusinessModeHeading: 'Business Mode Presets',
    custBusinessModeDesc:
      'One-click presets that configure modules, top bar CTA, and deal conversion targets for your business model.',
    bizMode_service: 'Service / Agency & Projects',
    bizModeDesc_service:
      'Focused on CRM, Projects, Contracts & Finance — converts deals to Projects, Contracts & Quotes.',
    bizMode_commerce: 'Commerce / Inventory & Sales',
    bizModeDesc_commerce:
      'Focused on Sales, Inventory & Finance — converts deals to Sales Orders & Quotes.',
    bizMode_hybrid: 'Hybrid (Products + Services)',
    bizModeDesc_hybrid:
      'All core operational modules active with the unified Quick Create (+) top bar menu.',
    custPrimaryActionHeading: 'Top Bar Primary Action Button',
    custPrimaryActionDesc:
      'Choose whether the primary top bar button opens the Quick Create menu or triggers a single direct action.',
    custDealTargetsHeading: 'CRM Deal Conversion Actions',
    custDealTargetsDesc:
      'Select which conversion buttons appear on proposal, negotiation, and won deals.',
    dealTarget_project: 'Convert to Active Project',
    dealTarget_contract: 'Convert to Contract',
    dealTarget_quote: 'Draft Finance Quote',
    dealTarget_order: 'Convert to Sales Order',
    custSidebarHeading: 'Sidebar Navigation Visibility & Order',
    custSidebarDesc:
      'Hide unused sections or reorder navigation items for everyone in this workspace.',
    custMoveUp: 'Move up',
    custMoveDown: 'Move down',
    custVisible: 'Visible',
    custHidden: 'Hidden',
    custLockedSection: 'Pinned',
    custLabelsHeading: 'Terminology & Label Overrides',
    custLabelsDesc:
      'Rename workspace sections and entities to match your industry vocabulary (e.g. Customers -> Clients, Projects -> Campaigns).',
    custLabelsResetBtn: 'Reset to Defaults',
    custSaveBtn: 'Save Customization',
    custSavedNotice: 'Workspace customization saved and applied live.',
    custDefaultLabelHint: 'Default:',

    // --- Contract & Conversion Errors ---
    errContractMilestoneInvoiced: 'This contract milestone has already been invoiced.',
    errContractDeleteLocked:
      'Contracts with invoiced milestones cannot be deleted.',
    errDealAlreadyLinked: 'This deal is already linked to that record type.',
    errModuleDisabled: 'The required module is disabled in this workspace.',

    // --- Launch Onboarding, Empty States, Catalog Creation, Backup & Readiness ---
    authWorkspaceDataLabel: 'Initial Workspace Data',
    authDataCleanOption: 'Start Clean (Empty)',
    authDataCleanHint: 'Production-ready blank workspace with chart of accounts only',
    authDataDemoOption: 'Load Sample Demo',
    authDataDemoHint: 'Pre-populated with realistic customers, SKUs, and projects',
    wsDataModeLabel: 'Initial Data',
    wsCleanStartTitle: 'Workspace Reset & Clean Start',
    wsCleanStartDesc:
      'Wipe sample records to start cleanly with real business data, or reload the curated sample workspace.',
    wsStartCleanBtn: 'Clear Data (Start Clean)',
    wsConfirmCleanMsg:
      'This deletes all parties, deals, orders, invoices, projects, contracts, and files in this workspace while preserving modules and chart of accounts. Continue?',
    wsConfirmLoadDemoMsg:
      'This replaces current workspace records with the sample demo dataset. Export a backup first if you need to keep existing data.',
    wsConfirmProceedBtn: 'Confirm & Proceed',
    wsBackupTitle: 'Workspace JSON Backup',
    wsBackupDesc:
      'Download a complete snapshot of parties, deals, orders, projects, contracts, invoices, and ledger entries.',
    wsDownloadBackupBtn: 'Download Backup (JSON)',
    wsExportingBackup: 'Preparing backup...',
    newCatalogItem: 'Add Catalog Item',
    catalogSkuLabel: 'SKU Code',
    catalogNameFaLabel: 'Persian Name',
    catalogNameEnLabel: 'English Name',
    catalogTypeLabel: 'Item Type',
    catalogPriceLabel: 'Unit Price (Base USD)',
    catalogTrackInventoryLabel: 'Track inventory stock',
    catalogInitialStockLabel: 'Initial Stock on Hand',
    catalogReorderPointLabel: 'Reorder Alert Point',
    catalogCreateBtn: 'Save Catalog Item',
    catalogCreatingBtn: 'Saving...',
    overviewNoOrders: 'No orders yet. Add a CRM customer and catalog item to place your first order.',
    overviewNoActivities: 'No operational events recorded in this workspace yet.',
    salesNeedPartyAndCatalogNotice:
      'To create an order, add at least one CRM party and one catalog item first.',
    hrNoEmployees: 'No team directory records have been added yet.',
    marketingNoCampaigns: 'No marketing campaigns have been created yet.',
    readinessTitle: 'Production Readiness & Coolify Checklist',
    readinessDesc:
      'Live checks for PostgreSQL connectivity, PGVector extension, session secret strength, HTTPS domain, and file storage.',
    readinessRefreshBtn: 'Re-check',
    readinessChecking: 'Checking server readiness...',
    readinessDbCheck: 'PostgreSQL Connectivity',
    readinessPgVectorCheck: 'PGVector Extension (Phase 4 Ready)',
    readinessSessionSecretCheck: 'Session Signing Secret (SESSION_SECRET)',
    readinessHttpsCheck: 'Public HTTPS Origin (APP_URL)',
    readinessStorageCheck: 'Document & File Storage Driver',
    readinessStatusOk: 'Ready',
    readinessStatusWarn: 'Needs Attention',
    readinessStatusFail: 'Unavailable',
    readinessBackupHintTitle: 'Coolify PostgreSQL & Volume Backup Verification',
    readinessBackupHintDesc:
      'Enable scheduled database backups in Coolify and persist the uploads volume across redeploys. Run a manual backup smoke check:',
    readinessBackupCmdLabel: 'Sample pg_dump & restore check command',
    readinessLatencySuffix: 'ms',
    errCatalogSkuExists: 'A catalog item with this SKU already exists.',
    errNoCatalogItemsForOrder:
      'No catalog items exist yet. Add at least one product or service in Inventory & Catalog.',

    // --- Scoped API Keys & MCP Server (Phase 4.3) ---
    settingsApiKeys: 'API Keys',
    mcpEndpointTitle: 'Brandyar MCP Server (Streamable HTTP)',
    mcpEndpointDesc:
      'Connect external AI agents and IDEs (Claude Desktop, Cursor) to this workspace using strictly scoped, auditable API keys.',
    mcpEndpointUrlLabel: 'MCP Endpoint URL',
    mcpCopyEndpointBtn: 'Copy URL',
    mcpCreateKeyTitle: 'Issue Scoped API Key',
    mcpCreateKeyDesc:
      'Keys are bound strictly to this workspace and cannot exceed your own RBAC permissions.',
    mcpKeyNameLabel: 'Key Label',
    mcpKeyNamePh: 'e.g. Executive Claude Assistant or Cursor IDE',
    mcpKeyExpiryLabel: 'Expiration',
    mcpExpiryNever: 'No expiration',
    mcpExpiry30d: '30 days',
    mcpExpiry90d: '90 days',
    mcpExpiry365d: '1 year',
    mcpKeyRateLimitLabel: 'Rate Limit (requests / min)',
    mcpScopesLabel: 'Permitted Scopes',
    mcpSensitiveGuardrailLabel:
      'Allow sensitive actions (auto-confirm sales orders, stock reservation & invoicing)',
    mcpSensitiveGuardrailHint:
      'Recommended OFF: agents can still prepare drafts while high-impact confirmations wait for human approval.',
    mcpIssueKeyBtn: 'Issue API Key',
    mcpIssuingKeyBtn: 'Issuing...',
    mcpSecretRevealTitle: 'API Key Issued — Shown Only Once',
    mcpSecretRevealDesc:
      'For security, only a cryptographic hash is stored. Copy this secret now; it cannot be retrieved later.',
    mcpCopySecretBtn: 'Copy Secret',
    mcpSnippetLabel: 'Ready-to-Use MCP Client Config (Claude Desktop / Cursor)',
    mcpCopySnippetBtn: 'Copy JSON Config',
    mcpIssuedKeysTitle: 'Issued Workspace API Keys',
    mcpNoKeysYet: 'No API keys have been issued for this workspace yet.',
    mcpKeyPrefixLabel: 'Prefix',
    mcpKeyScopesCountLabel: 'scopes',
    mcpKeyRateUnit: 'req/min',
    mcpKeyGuardrailStrict: 'Human Approval Guardrail',
    mcpKeyGuardrailAuto: 'Sensitive Actions Allowed',
    mcpKeyLastUsedNever: 'Never used yet',
    mcpKeyStatusActive: 'Active',
    mcpKeyStatusRevoked: 'Revoked',
    mcpRevokeKeyBtn: 'Revoke Key',
    mcpConfirmRevokeMsg:
      'Revoking this key immediately disconnects any MCP client or integration using it. Proceed?',
    mcpConfirmRevokeBtn: 'Confirm Revoke',
    mcpCapabilitiesTitle: 'Exposed MCP Tools & Resources',
    mcpToolsLabel: 'Tools',
    mcpResourcesLabel: 'Resources',
    auditActorMcpAgent: 'MCP Agent',
    auditActorHuman: 'User',
    errApiKeyScopesRequired: 'Select at least one permission scope for this API key.',
    errApiKeyNotFound: 'API key was not found in this workspace.',
    errApiKeyEscalation: 'You cannot grant a scope that exceeds your own permissions.',

    // --- Phase 3.1: Multi-Warehouse Inventory, Procurement & Accounts Payable ---
    saveChanges: 'Save Changes',
    finAddLineBtn: 'Add Line',
    invTabCatalog: 'Catalog',
    invTabWarehouses: 'Warehouses',
    invTabPurchaseOrders: 'Purchase Orders',
    invWarehousesCountLabel: 'active warehouses',
    invManageCategoriesBtn: 'Categories',
    invRecordMovementBtn: 'Stock Movement / Transfer',
    invNewWarehouseBtn: 'New Warehouse',
    invNewPoBtn: 'New Purchase Order',
    invBarcodeLabel: 'Barcode / GTIN',
    invCostPriceLabel: 'Cost Price',
    invVariantsLabel: 'variants',
    invVariantsBtn: 'Variants',
    invSearchCatalogPh: 'Search SKU, barcode, or item name...',
    invAllCategoriesOption: 'All Categories',
    invCategoryCol: 'Category',
    invWarehouseDistCol: 'Stock by Warehouse',
    invUnassignedStock: 'Unassigned',
    invEditItemBtn: 'Edit Item',
    invDefaultWarehouseBadge: 'Default',
    invSkusStoredLabel: 'SKUs stored',
    invUnitsLabel: 'units',
    invWarehouseValueLabel: 'Stock value',
    invAllWarehousesOption: 'All Warehouses',
    invNoMovementsYet: 'No stock receipts, issues, or transfers recorded yet.',
    invMovementNumCol: 'Movement #',
    invItemCol: 'Item / Variant',
    invRouteCol: 'Route / Warehouse',
    invNoPosYet: 'No supplier purchase orders created yet.',
    invPoNumberCol: 'PO Number',
    invDestWarehouseCol: 'Destination Warehouse',
    invPoReceiptProgress: 'Received',
    invExpectedPrefix: 'Expected:',
    invMarkOrderedBtn: 'Mark Ordered',
    invReceiveGoodsBtn: 'Receive Goods',
    invIssueVendorBillBtn: 'Issue Vendor Bill',
    invCancelPoBtn: 'Cancel PO',
    invNoCategoryOption: 'Uncategorized',
    invTargetWarehouseLabel: 'Initial Warehouse',
    invEditItemTitle: 'Edit Catalog Item',
    invCategoryNameFaPh: 'Persian category name',
    invCategoryNameEnPh: 'English category name',
    invAddCategoryBtn: 'Add Category',
    invVariantsManagerTitle: 'Manage Product Variants',
    invNoVariantsYet: 'No variants defined for this product yet.',
    invAddVariantTitle: 'Add Variant',
    invVariantAttrsPh: 'Attributes (e.g. Color: Black, Size: L)',
    invPriceDeltaLabel: 'Price Delta',
    invAddVariantBtn: 'Add Variant',
    invWarehouseCodeLabel: 'Warehouse Code',
    invWarehouseNameFaLabel: 'Persian Warehouse Name',
    invWarehouseNameEnLabel: 'English Warehouse Name',
    invCityFaLabel: 'City (Persian)',
    invCityEnLabel: 'City (English)',
    invAddressOptionalLabel: 'Address (Optional)',
    invMovementTypeLabel: 'Movement Type',
    invVariantOptionalLabel: 'Variant (Optional)',
    invBaseItemOption: 'Base Item (No Variant)',
    invAdjustmentDirLabel: 'Adjustment Direction',
    invAdjustmentAdd: 'Add Stock (+)',
    invAdjustmentRemove: 'Remove Stock (-)',
    invFromWarehouseLabel: 'Source Warehouse',
    invToWarehouseLabel: 'Destination Warehouse',
    invCommitMovementBtn: 'Post Stock Movement',
    invExpectedDeliveryLabel: 'Expected Delivery Date',
    invSendOrderImmediatelyLabel: 'Mark as Ordered immediately',
    invPoLinesTitle: 'Purchase Order Line Items',
    invUnitCostLabel: 'Unit Cost',
    invCommitReceiptBtn: 'Post Goods Receipt',
    movType_receipt: 'Stock Receipt',
    movType_issue: 'Stock Issue',
    movType_transfer: 'Warehouse Transfer',
    movType_adjustment: 'Stock Adjustment',
    movType_po_receipt: 'PO Goods Receipt',
    movType_sales_reserve: 'Sales Issue / Reserve',
    poStatus_draft: 'Draft',
    poStatus_ordered: 'Ordered',
    poStatus_partial_received: 'Partial Receipt',
    poStatus_received: 'Received',
    poStatus_cancelled: 'Cancelled',
    billStatus_unpaid: 'Unpaid',
    billStatus_partial: 'Partial',
    billStatus_paid: 'Paid',
    finKpiPayables: 'Accounts Payable',
    vendorBillsTab: 'Vendor Bills',
    finNewVendorBillBtn: 'New Vendor Bill',
    finNoVendorBillsYet: 'No supplier vendor bills recorded yet.',
    finBillNumberCol: 'Bill #',
    finLinkedPoPrefix: 'PO:',
    finCashVendorPaymentsItem: 'Vendor Bill Payments (AP Settled)',
    finApAgingTitle: 'Accounts Payable Aging (AP)',
    finBillFromPoOptionalLabel: 'Link to Purchase Order (Optional)',
    finManualBillOption: 'Direct Vendor Bill (No PO)',
    finRecordVendorPaymentTitle: 'Record Vendor Bill Payment',
    errInsufficientWarehouseStock: 'Insufficient stock available in the selected warehouse.',
    errWarehouseCodeExists: 'A warehouse with this code already exists in the workspace.',
    errWarehouseTransferSame: 'Source and destination warehouses must be different.',
    errWarehouseMovementRequired: 'Select a warehouse to record this stock movement.',
    errVariantSkuExists: 'A product variant with this SKU already exists.',
    errPoNotFound: 'Purchase order was not found.',
    errPoCancelledReceive: 'A cancelled purchase order cannot receive goods.',
    errPoAlreadyReceived: 'This purchase order has already been fully received.',
    errPoAlreadyBilled: 'This purchase order already has a linked vendor bill.',
    errVendorBillAlreadyPaid: 'This vendor bill is already fully paid.',
    errVendorBillPaymentExceeds: 'Payment amount exceeds the remaining vendor bill balance.',
    errNoReceivableQuantities: 'Enter at least one positive quantity to receive.',
    errWarehouseOrVendorNotFound: 'Selected vendor or warehouse was not found in this workspace.',
    sidebarCollapse: 'Collapse sidebar',
    sidebarExpand: 'Expand sidebar',
    // --- Account Recovery & Reset Links ---
    authForgotPasswordLink: 'Forgot password?',
    authTitleForgot: 'Reset Your Password',
    authDescForgot: 'Enter your email address to log a password recovery request (workspace admins can also issue one-time reset links directly).',
    authSendResetRequestBtn: 'Request Password Reset',
    authForgotSentTitle: 'Recovery Request Recorded',
    authForgotSentDesc: 'If an account matches this email, a recovery request has been logged. On zero-SMTP deployments, ask your workspace admin for a one-time reset link.',
    authBackToLoginBtn: 'Back to Sign In',
    authTitleReset: 'Set a New Password',
    authDescReset: 'Choose a new password to complete your account recovery.',
    authNewPasswordLabel: 'New Password (min 8 chars)',
    authConfirmPasswordLabel: 'Confirm New Password',
    authSubmitResetBtn: 'Save New Password & Sign In',
    authResetSuccessBanner: 'Your password has been reset. You can now sign in with your new password.',
    authVerifyingResetToken: 'Validating password reset link...',
    authPasswordMismatch: 'New password and confirmation do not match.',
    resetLinkBtn: 'Reset Link',
    resetLinkReadyPrefix: 'One-time reset link (valid 1 hour):',
    // --- Public Lead Capture Form ---
    pubLeadFormLoading: 'Loading lead form...',
    pubLeadFormNotFound: 'Lead capture form was not found or is currently inactive.',
    pubLeadFormBackToLogin: 'Sign in to Brandyar',
    pubLeadFormSubmitBtn: 'Submit Inquiry',
    pubLeadFormSubmitting: 'Submitting...',
    pubLeadFormSuccessTitle: 'Thank you — submission received',
    pubLeadFormSuccessDesc: 'We received your details and our team will reach out shortly.',
    pubLeadFormSubmitAnother: 'Submit Another Inquiry',
    pubLeadFormNameLabel: 'Full Name',
    pubLeadFormCompanyLabel: 'Company / Business',
    pubLeadFormNotesPlaceholder: 'Tell us briefly about your project or inquiry...',
    // --- HR & Leave Requests ---
    hrTabEmployees: 'Staff',
    hrTabLeaves: 'Leaves',
    hrNewEmployeeBtn: 'New Staff',
    hrNewLeaveBtn: 'New Leave',
    hrNoLeaves: 'No leave requests yet.',
    hrEmployeeLabel: 'Staff',
    hrFullNameFaLabel: 'Full Name (Persian)',
    hrFullNameEnLabel: 'Full Name (English)',
    hrRoleFaLabel: 'Title (Persian)',
    hrRoleEnLabel: 'Title (English)',
    hrDeptFaLabel: 'Dept (Persian)',
    hrDeptEnLabel: 'Dept (English)',
    hrLeaveTypeLabel: 'Leave Type',
    hrStartDateLabel: 'Start',
    hrEndDateLabel: 'End',
    hrLeaveReasonLabel: 'Reason',
    hrApproveBtn: 'Approve',
    hrRejectBtn: 'Reject',
    hrStatus_active: 'Active',
    hrStatus_on_leave: 'On Leave',
    hrStatus_inactive: 'Inactive',
    leaveType_annual: 'Annual',
    leaveType_sick: 'Sick',
    leaveType_remote: 'Remote',
    leaveType_unpaid: 'Unpaid',
    leaveStatus_pending: 'Pending',
    leaveStatus_approved: 'Approved',
    leaveStatus_rejected: 'Rejected',
    // --- Marketing & Public Lead Forms ---
    mktTabCampaigns: 'Campaigns',
    mktTabLeadForms: 'Lead Forms',
    mktNewCampaignBtn: 'New Campaign',
    mktNewLeadFormBtn: 'New Lead Form',
    mktNoLeadForms: 'No public lead capture forms created yet.',
    mktCampaignNameFaLabel: 'Campaign Name (Persian)',
    mktCampaignNameEnLabel: 'Campaign Name (English)',
    mktChannelFaLabel: 'Channel (Persian)',
    mktChannelEnLabel: 'Channel (English)',
    mktAudienceFaLabel: 'Target Audience (Persian)',
    mktAudienceEnLabel: 'Target Audience (English)',
    mktSentCountLabel: 'Sent / Reach Count',
    mktConversionRateLabel: 'Conversion Rate (%)',
    mktStatus_active: 'Active',
    mktStatus_scheduled: 'Scheduled',
    mktStatus_completed: 'Completed',
    mktFormTitleFaLabel: 'Form Title (Persian)',
    mktFormTitleEnLabel: 'Form Title (English)',
    mktFormDescLabel: 'Form Description (Optional)',
    mktFormSlugOptionalLabel: 'Public URL Slug (Optional)',
    mktFormDefaultSourceLabel: 'Default CRM Lead Source',
    mktFormLinkedCampaignLabel: 'Linked Campaign (Optional)',
    mktNoLinkedCampaign: 'No linked campaign',
    mktCopyPublicLink: 'Copy Public Link',
    mktSubmissionsCount: 'Submissions',
    // --- Automation Rules & Runs ---
    autoTabRules: 'Rules',
    autoTabRuns: 'Runs',
    autoNewRuleBtn: 'New Automation Rule',
    autoTestRunBtn: 'Test Run',
    autoNoRuns: 'No automation execution runs recorded yet.',
    autoCustomBadge: 'Custom Rule',
    autoRuleNameFaLabel: 'Rule Name (Persian)',
    autoRuleNameEnLabel: 'Rule Name (English)',
    autoTriggerEventLabel: 'Trigger Event',
    autoActionTypeLabel: 'Action Type',
    autoTargetModuleLabel: 'Target Module',
    autoConditionLabel: 'Condition Summary (Optional)',
    autoActionDescLabel: 'Action Summary (Optional)',
    autoNotifTitleLabel: 'Notification Title',
    autoNotifBodyLabel: 'Notification Message',
    autoTaskTitleLabel: 'Task Title to Create',
    autoWebhookUrlLabel: 'Webhook URL (HTTP/HTTPS)',
    autoWebhookUrlHint: 'Sends a signed JSON POST payload; localhost and private IP ranges are blocked.',
    autoTrigger_order_confirmed: 'Sales Order Confirmed',
    autoTrigger_deal_won: 'CRM Deal Won',
    autoTrigger_invoice_paid: 'Invoice Fully Paid',
    autoTrigger_stock_low: 'Inventory Low Stock',
    autoTrigger_lead_captured: 'Public Lead Form Captured',
    autoAction_create_notification: 'Create Workspace Notification',
    autoAction_create_task: 'Create Project Task',
    autoAction_webhook: 'Send Outbound Webhook',
    autoRunStatus_success: 'Success',
    autoRunStatus_failed: 'Failed',
    autoRunStatus_skipped: 'Skipped',
    autoDurationMs: 'Duration (ms)',
    // --- Sales Dispatch, Cancel & Return ---
    returned: 'Returned',
    salesDispatchWarehouseLabel: 'Dispatch Warehouse',
    salesCancelOrderBtn: 'Cancel Order',
    salesReturnOrderBtn: 'Return Order',
    salesReturnModalTitle: 'Return Sales Order & Reverse Ledger',
    salesReturnReasonLabel: 'Return Reason',
    salesReturnReasonPh: 'Describe why the order is being returned...',
    salesConfirmReturnBtn: 'Confirm Order Return',
    // --- CRM Duplicate Detection & Merge ---
    crmFindDuplicatesBtn: 'Find Duplicates',
    crmDuplicatesDesc: 'Review parties sharing an email, phone number, or name and merge them while preserving deals and invoices.',
    crmNoDuplicatesFound: 'No duplicate parties detected in this workspace.',
    crmDupReason_email: 'Matching Email',
    crmDupReason_phone: 'Matching Phone',
    crmDupReason_name: 'Similar Name',
    crmPrimaryRecordBadge: 'Primary Record',
    crmKeepAsPrimaryBtn: 'Keep as Primary',
    crmMergeIntoPrimaryBtn: 'Merge Duplicates into Primary',
    // --- Inventory Reorder PO ---
    invReorderPoBtn: 'Create Reorder PO',
    invReorderPoTitle: 'Create Low-Stock Reorder Purchase Order',
    invCreateReorderPoBtn: 'Create Purchase Order',
    invVendorLabel: 'Supplier / Vendor',
    invWarehouseLabel: 'Destination Warehouse',
    // --- Projects Calendar, Gantt & Comments ---
    projectsViewTimeline: 'Timeline',
    projectsTodayBtn: 'Today',
    projectsGanttTitle: 'Project & Task Timeline',
    projectsCommentsBtn: 'Comments',
    projectsNoComments: 'No comments posted on this task yet.',
    projectsCommentPh: 'Write a task update or comment...',
    projectsPostCommentBtn: 'Post Comment',
    prevPage: 'Previous page',
    nextPage: 'Next page',
    // --- CSV Export & Import ---
    csvExportBtn: 'Export CSV',
    csvImportBtn: 'Import CSV',
    csvImportPartiesTitle: 'Bulk Import Parties (CSV)',
    csvImportCatalogTitle: 'Bulk Import Catalog Items (CSV)',
    csvPastePlaceholder: 'Paste CSV content here or choose a .csv file...',
    csvImportResultLabel: 'Import Summary',
    csvSkippedLabel: 'Skipped Rows',
    // --- New Domain Errors ---
    errResetTokenInvalid: 'Password reset link is invalid or has expired.',
    errOwnerResetForbidden: 'Only a workspace owner can issue a reset link for another owner.',
    errBuiltinAutomationLocked: 'Core system automation rules cannot be deleted (you may disable them).',
    errWebhookUrlBlocked: 'Webhook URL is invalid or points to a blocked local/private network.',
    errOrderCancelForbidden: 'Paid orders or orders with payments must be returned rather than cancelled.',
    errOrderReturnForbidden: 'Only confirmed or paid orders can be returned.',
    errMergeSameParty: 'Cannot merge a party into itself.',
    errLeaveDateOrder: 'Invalid leave date range (end date must be on or after start date).',
    errCsvInvalid: 'CSV data is invalid, missing required header columns, or exceeds upload limits.',
    errLeadFormInactive: 'Lead capture form was not found or is currently inactive.',
    // --- CRM Multi-Phone Contacts, Call Logging & Compact Pipeline ---
    crmPhoneNumbersTitle: 'Phone Numbers & Organizational Roles',
    crmAddPhoneBtn: 'Add Phone Number',
    crmPhoneNumberPh: 'e.g. +1 555 0199',
    crmPhoneRoleLabel: 'Role / Department in Client Org',
    crmPhoneRolePh: 'e.g. CEO, Procurement Manager, Finance...',
    crmPhonePersonLabel: 'Contact Person (Optional)',
    crmPhonePersonPh: 'e.g. Alex Morgan',
    crmPrimaryPhoneBadge: 'Primary',
    crmSetPrimaryPhoneBtn: 'Set as Primary',
    crmCalledPhoneLabel: 'Contacted Phone Number',
    crmSelectCalledPhone: 'General / No specific number',
    crmCalledNumberPrefix: 'Called:',
    crmMorePhonesCount: 'more numbers',
    dealNextActionsBtn: 'Deal Conversion Actions',
    // --- Inventory & Catalog Executive KPI Strip ---
    invKpiTotalCatalog: 'Total Catalog Items',
    invKpiPhysicalVsService: 'Physical SKUs · Services',
    invKpiAvailableUnits: 'Total Available Units',
    invKpiReservedUnits: 'Reserved in open orders',
    invKpiStockCostValue: 'Inventory Cost Valuation',
    invKpiAcrossWarehouses: 'Across active warehouses',
    invKpiLowStockStatus: 'Reorder Alert Status',
    invKpiNeedsReorder: 'Requires restock / PO',
    // --- Calendar-Aware DatePicker & Unified Locale-Aware Form Fields ---
    datePickerSelectPlaceholder: 'Select date...',
    datePickerTodayBtn: 'Today',
    datePickerClearBtn: 'Clear',
    datePickerPrevMonth: 'Previous month',
    datePickerNextMonth: 'Next month',
    catalogItemNameLabel: 'Item or Service Name',
    catalogItemNamePh: 'e.g. Cloud Server G11',
    invCategoryNamePh: 'Category name (e.g. Network Hardware)',
    invVariantNamePh: 'Variant name (e.g. Black · 64GB)',
    invWarehouseNameLabel: 'Warehouse Name',
    invWarehouseNamePh: 'e.g. West Distribution Hub',
    invCityPh: 'e.g. New York',
    finAccountNameLabel: 'Account Name',
    finAccountNamePh: 'e.g. Travel & Field Expenses',
    hrFullNamePh: 'e.g. Alex Morgan',
    hrRolePh: 'e.g. Senior Software Engineer',
    hrDeptPh: 'e.g. Engineering',
    mktCampaignNamePh: 'e.g. Autumn Enterprise Launch',
    mktChannelPh: 'e.g. Email & LinkedIn',
    mktAudiencePh: 'e.g. Enterprise IT Leaders',
    mktFormTitleLabel: 'Lead Capture Form Title',
    mktFormTitlePh: 'e.g. Enterprise Demo & Consultation Request',
    autoRuleNameLabel: 'Automation Rule Name',
    autoRuleNamePh: 'e.g. High-Value Enterprise Order Alert',
    invFilterAllStock: 'All Stock Levels',
    invFilterLowStockOnly: 'Low Stock Only',
    // --- HR Overhaul: Departments, Custom RBAC Roles, Compensation Models, Payslips, Daily/Hourly Leaves & Salary Advances ---
    hrTabDepartments: 'Departments',
    hrTabRoles: 'Access Roles',
    hrTabCompensation: 'Pay Models',
    hrTabPayslips: 'Payslips',
    hrTabAdvances: 'Advances',
    hrKpiHeadcount: 'Staff & Depts',
    hrKpiHeadcountSub: 'Active · Departments',
    hrKpiMonthlyPayroll: 'Monthly Payroll',
    hrKpiMonthlyPayrollSub: 'Base + tiered commission',
    hrKpiLeaveOverview: 'Leaves & Quota',
    hrKpiLeaveOverviewSub: 'Pending · Avg remaining',
    hrKpiSalaryAdvances: 'Advances',
    hrKpiSalaryAdvancesSub: 'Pending · Posted (GL 1150)',
    hrEditEmployeeBtn: 'Edit',
    hrEditEmployeeTitle: 'Edit Staff Profile',
    hrEmployeeCodeLabel: 'Staff Code',
    hrEmployeeCodePh: 'EMP-105',
    hrPhoneLabel: 'Phone',
    hrPhonePh: '+1 555 0192',
    hrSelectDepartmentLabel: 'Department',
    hrCustomDepartmentOption: 'Other / Custom',
    hrAnnualLeaveQuotaLabel: 'Leave Quota (Days)',
    hrLeaveBalanceLabel: 'Leave Balance',
    hrLeaveUsedPrefix: 'Used:',
    hrLeaveRemainingPrefix: 'Left:',
    hrDaysUnit: 'd',
    hrHoursUnit: 'h',
    hrSectionProfile: '1. Profile & Dept',
    hrSectionPermissions: '2. Role & Access',
    hrSectionCompensation: '3. Pay & Commission',
    hrAssignedCustomRoleLabel: 'Access Role',
    hrNoCustomRoleOption: 'No Custom Role',
    hrGranularPermissionsTitle: 'Custom Permissions',
    hrGranularPermissionsHint: 'Checked permissions apply directly to this staff member on the server.',
    hrUseRolePermissionsBtn: 'Copy Role',
    hrClearCustomPermissionsBtn: 'Clear',
    hrPermissionsCountSuffix: 'perms',
    hrCustomOverrideBadge: 'Custom Access',
    hrNewDepartmentBtn: 'New Dept',
    hrEditDepartmentTitle: 'Edit Department',
    hrDeptCodeLabel: 'Code',
    hrDeptCodePh: 'ENG / SALES',
    hrDeptNameLabel: 'Dept Name',
    hrDeptManagerLabel: 'Manager',
    hrNoManagerOption: 'Unassigned',
    hrDeptDescLabel: 'Description',
    hrDeptDescPh: 'Department summary...',
    hrDeptMemberCountSuffix: 'staff',
    hrNoDepartmentsYet: 'No departments yet.',
    hrCustomRolesHeading: 'Custom Access Roles',
    hrCustomRolesSubtitle: 'Define operational permission profiles for staff',
    hrNewCustomRoleBtn: 'New Role',
    hrEditCustomRoleTitle: 'Edit Custom Role',
    hrCustomRoleNameLabel: 'Role Title',
    hrCustomRoleNamePh: 'e.g. Sales Lead or Controller',
    hrCustomRoleDescLabel: 'Description',
    hrCustomRoleDescPh: 'Role scope...',
    hrSelectPermissionsLabel: 'Permissions',
    hrNoCustomRolesYet: 'No custom roles yet.',
    hrCompModelTypeLabel: 'Pay Model',
    hrCompType_fixed: 'Fixed',
    hrCompType_fixed_plus_commission: 'Fixed + Commission',
    hrCompType_commission_only: 'Commission Only',
    hrCommissionModeLabel: 'Tier Mode',
    hrCommMode_marginal: 'Marginal Tiered',
    hrCommMode_non_marginal: 'Non-Marginal Slab',
    hrCommMode_flat: 'Flat Rate',
    hrCommModeMarginalDesc: 'Marginal: each bracket rate applies only to sales inside that bracket.',
    hrCommModeNonMarginalDesc: 'Non-Marginal: highest reached bracket rate applies to total sales.',
    hrBaseSalaryLabel: 'Base Salary',
    hrFlatCommissionLabel: 'Flat Rate (%)',
    hrMonthlySalesVolumeLabel: 'Monthly Sales',
    hrSelectCompPlanLabel: 'Pay Plan',
    hrCustomCompPlanOption: 'Custom Formula',
    hrApplyCompPlanBtn: 'Apply Plan',
    hrCommissionTiersTitle: 'Commission Tiers',
    hrAddTierBtn: 'Add Tier',
    hrTierMinSalesLabel: 'Min Sales',
    hrTierMaxSalesLabel: 'Max Sales',
    hrTierRatePercentLabel: 'Rate (%)',
    hrTierUnlimitedPlaceholder: 'No Cap (∞)',
    hrNewCompPlanBtn: 'New Pay Plan',
    hrEditCompPlanTitle: 'Edit Pay Plan',
    hrCompPlanNameLabel: 'Plan Title',
    hrCompPlanNamePh: 'e.g. Base + Marginal Commission',
    hrCompPlansHeading: 'Compensation & Commission Plans',
    hrCompPlansSubtitle: 'Fixed, hybrid, and tiered commission templates (marginal & non-marginal)',
    hrPayrollSimulatorHeading: 'Commission Simulator & Payroll Table',
    hrPayrollSimulatorSubtitle: 'Test bracket math and preview net staff payouts',
    hrSimTestSalesLabel: 'Test Sales',
    hrSimSelectPlanOrEmpLabel: 'Plan / Staff',
    hrSimBracketBreakdownTitle: 'Bracket Breakdown',
    hrSimBracketRangeCol: 'Bracket',
    hrSimEligibleSalesCol: 'Eligible Sales',
    hrSimTierRateCol: 'Rate',
    hrSimTierPayoutCol: 'Commission',
    hrPayrollColEmployee: 'Staff',
    hrPayrollColBaseSalary: 'Base',
    hrPayrollColMonthlySales: 'Sales',
    hrPayrollColCommission: 'Commission',
    hrPayrollColAdvanceDeduction: 'Advances',
    hrPayrollColNetPayable: 'Net Pay',
    hrLeaveDurationUnitLabel: 'Mode',
    hrLeaveUnit_daily: 'Daily',
    hrLeaveUnit_hourly: 'Hourly',
    hrStartTimeLabel: 'Start Time',
    hrEndTimeLabel: 'End Time',
    hrHoursCountLabel: 'Hours',
    hrNewAdvanceBtn: 'New Advance',
    hrNoAdvancesYet: 'No salary advances yet.',
    hrAdvanceAmountLabel: 'Amount',
    hrAdvanceRepaymentMonthLabel: 'Repayment Month',
    hrAdvanceRepaymentMonthPh: '2026-12',
    hrAdvanceReasonLabel: 'Reason',
    hrAdvanceReasonPh: 'Short note...',
    hrAdvanceDisburseBtn: 'Pay & Post',
    hrAdvanceStatus_pending: 'Pending',
    hrAdvanceStatus_approved: 'Approved',
    hrAdvanceStatus_rejected: 'Rejected',
    hrAdvanceStatus_paid: 'Paid (GL 1150)',
    hrAdvanceLedgerHint: 'Paying an advance automatically posts a balanced journal entry (Dr 1150 Advances / Cr 1010 Cash).',
    errAdvanceAlreadyPaid: 'This salary advance has already been paid and posted.',
    errAdvanceRejectedPay: 'A rejected salary advance cannot be paid.',
    // --- Payslips & 3-Tier RBAC Governance Bridge ---
    hrPayslipsHeading: 'Payslip Issuance & Settlement',
    hrPayslipsSubtitle: 'Auto-calculate base pay, tiered commissions, bonuses, and advance deductions with Double-Entry GL posting',
    hrIssueSinglePayslipBtn: 'Issue Single',
    hrIssueBatchPayslipsBtn: 'Batch Issue Month',
    hrNoPayslipsYet: 'No payslips issued yet.',
    hrPayslipNumberCol: 'Payslip #',
    hrPayslipPeriodCol: 'Period',
    hrPayslipBonusCol: 'Additions',
    hrPayslipDeductionsCol: 'Deductions',
    hrPayslipStatus_issued: 'Issued',
    hrPayslipStatus_paid: 'Paid',
    hrPayslipPayBtn: 'Pay & Post',
    hrPayslipViewBtn: 'View Slip',
    hrPayslipPrintBtn: 'Print',
    hrPayslipPeriodLabel: 'Period',
    hrPayslipPeriodPh: '2026-12',
    hrPayslipBonusLabel: 'Bonus',
    hrPayslipOtherDeductionLabel: 'Other Deductions',
    hrPayslipNotesLabel: 'Notes',
    hrPayslipVoucherTitle: 'Official Employee Payslip',
    hrPayslipEarningsSection: 'Earnings & Commissions',
    hrPayslipDeductionsSection: 'Deductions & Advances',
    hrPayslipGrossTotal: 'Gross Earnings',
    hrPayslipTotalDeductions: 'Total Deductions',
    hrPayslipLedgerPostedBadge: 'Posted to Double-Entry General Ledger (GL 5200 / 1150 / 1010)',
    hrPayslipDownloadBtn: 'Download',
    hrPayslipPaidDateLabel: 'Paid Date',
    hrPayslipSigFinance: 'Finance Approval',
    hrPayslipSigHr: 'HR Approval',
    hrPayslipSigEmployee: 'Employee Signature',
    rbacTierArchitectureTitle: '3-Tier Access & Governance Architecture',
    rbacTier1Title: '1. Platform Super Admin (Platform Admin)',
    rbacTier1Desc: 'Instance-wide control over organizations, global users, languages, and security policies.',
    rbacTier2Title: '2. System Workspace Roles (Here: Settings → RBAC Matrix)',
    rbacTier2Desc: 'Workspace Owner and System Admin always retain 100% governance access and are never restricted by HR custom roles.',
    rbacTier3Title: '3. Operational HR Roles & Staff Access (HR → Access Roles)',
    rbacTier3Desc: 'Granular custom roles and per-employee overrides applied to operational staff (Manager / Member / Viewer).',
    rbacCustomHrRolesTitle: 'Custom Access Roles',
    rbacManageInHrNotice: 'Define granular operational roles here and assign them to staff members in Human Resources.',

    // --- Website Studio, Storefront & Customer Portal ---
    loading: 'Loading...',
    saving: 'Saving...',
    back: 'Back',
    copyLink: 'Copy Link',
    daysUnit: 'days',
    revoke: 'Revoke',
    edit: 'Edit',
    delete: 'Delete',
    search: 'Search...',
    phone: 'Phone',
    email: 'Email',
    print: 'Print',
    description: 'Description',
    dueDate: 'Due Date',
    validUntil: 'Valid Until',
    statusDraft: 'Draft',
    statusConfirmed: 'Confirmed',
    statusFulfilled: 'Fulfilled',
    webTabTheme: 'Theme & Settings',
    webTabBuilder: 'Page Builder',
    webTabCatalog: 'Store Catalog',
    webTabPortal: 'Customer Portal',
    webStudioSubtitle: 'Publish your inventory-connected storefront, customize page blocks, and issue secure customer portal links.',
    webCopyStoreLink: 'Copy Store Link',
    webOpenStorefront: 'Open Storefront',
    webKpiPublished: 'Published Items',
    webKpiFeatured: 'Featured Items',
    webKpiWebOrders: 'Online Orders',
    webKpiPortalLinks: 'Active Portals',
    webThemesTitle: 'Storefront Themes',
    webThemesDesc: 'Switch visual architecture anytime without touching your catalog or page copy.',
    webThemeActive: 'Active Theme',
    webApplyTheme: 'Apply Theme',
    webStoreIdentityTitle: 'Brand Identity & Store Settings',
    webStoreIdentityDesc: 'Configure store URL slug, brand styling, contact info, and checkout options.',
    webStorePublishedToggle: 'Storefront is live',
    webStoreSlugLabel: 'Store URL Slug',
    webLogoUrlLabel: 'Logo Image URL (optional)',
    webBrandNameFa: 'Brand Name (Persian)',
    webBrandNameEn: 'Brand Name (English)',
    webTaglineFa: 'Tagline (Persian)',
    webTaglineEn: 'Tagline (English)',
    webAnnouncementFa: 'Top Announcement Bar (Persian)',
    webAnnouncementEn: 'Top Announcement Bar (English)',
    webAccentColorLabel: 'Brand Accent Color',
    webButtonStyleLabel: 'Button Style',
    webBtnStylePill: 'Pill',
    webBtnStyleRounded: 'Rounded',
    webBtnStyleSharp: 'Sharp',
    webAddressFa: 'Address (Persian)',
    webAddressEn: 'Address (English)',
    webEnableCodToggle: 'Allow cash-on-delivery / invoice settlement notice at checkout',
    webEnableQuoteAcceptToggle: 'Allow customers to accept quotes online in Customer Portal',
    webConfigSaved: 'Storefront settings saved.',
    webThemeApplied: 'Storefront theme applied.',
    webPageSaved: 'Page layout saved.',
    webProductUpdated: 'Storefront product details saved.',
    webPortalLinkCreated: 'Secure customer portal link created.',
    webPortalLinkRevoked: 'Customer portal link revoked.',
    webSectionsListTitle: 'Home Page Sections',
    webAddSection: 'Add Block',
    webSaveLayout: 'Save Page Layout',
    webSectionInspector: 'Block Settings',
    webFieldHeadlineFa: 'Headline (Persian)',
    webFieldHeadlineEn: 'Headline (English)',
    webFieldSubtitleFa: 'Subtitle (Persian)',
    webFieldCtaFa: 'CTA Button Label (Persian)',
    webFieldCustomHeroImg: 'Custom Hero Image URL (optional)',
    webFieldTitleFa: 'Section Title (Persian)',
    webFieldTitleEn: 'Section Title (English)',
    webFieldBodyFa: 'Body Text (Persian)',
    webFieldBodyEn: 'Body Text (English)',
    webShowFeaturedFirst: 'Show featured products first',
    webDesktopPreview: 'Desktop',
    webMobilePreview: 'Mobile',
    webFilterPublished: 'Published',
    webFilterHidden: 'Hidden',
    webColProduct: 'Product / Service',
    webColStock: 'Available Stock',
    webColPublished: 'Visibility',
    webColFeatured: 'Featured',
    webPublishedYes: 'Published',
    webPublishedNo: 'Hidden',
    webCompareAtPriceLabel: 'Compare-at Price (optional)',
    webProductImageUrl: 'Product Image URL (optional)',
    webProductDescFa: 'Store Description (Persian)',
    webProductDescEn: 'Store Description (English)',
    webIssuePortalTitle: 'Issue Dedicated Customer Portal Link',
    webIssuePortalDesc: 'Generate a private tokenized link so a customer can track orders, invoices, quotes, and contracts.',
    webSelectCustomerPlaceholder: 'Search and select customer...',
    webPortalLabelField: 'Link Label',
    webPortalLabelPlaceholder: 'e.g. Q4 Account Portal',
    webPortalExpiryField: 'Expires In',
    webPortalNoExpiry: 'Never expires',
    webGenerateLinkBtn: 'Generate Link',
    webOneTimeLinkNotice: 'This secure link is shown once in full. Copy and share it directly with your customer:',
    webOpenPortalPreview: 'Open Portal',
    webPortalLinksListTitle: 'Issued Customer Portal Links',
    webLastAccessed: 'Last Accessed',
    webNoPortalLinks: 'No customer portal links have been issued yet.',
    webStatusRevoked: 'Revoked',
    webStatusExpired: 'Expired',
    storeSearchPlaceholder: 'Search products or SKU...',
    storeCart: 'Cart',
    storeBrowseProducts: 'Browse Products',
    storeDirectSupplyLabel: 'Live Inventory Supply Catalog',
    storeAvailableSkus: 'items ready to order',
    storeCategoriesTitle: 'Categories',
    storeAllCategories: 'All Products',
    storeProductsCountUnit: 'items',
    storeCatalogTitle: 'Catalog & Offerings',
    storeNoProductsFound: 'No matching products found.',
    storeNoProductsHint: 'Try adjusting your search or category filter.',
    storeFeaturedLabel: 'Featured',
    storeOutOfStock: 'Out of stock',
    storeInStockCount: 'Available stock',
    storeUnitsLeft: 'in stock',
    storeServiceAvailable: 'Available online',
    storeAddedToCart: 'Added',
    storeSelectOptions: 'Select Options',
    storeAddToCart: 'Add to Cart',
    storeChooseVariantPrompt: 'Choose your preferred option:',
    storeOrderConfirmedTitle: 'Order Confirmed',
    storeOrderConfirmedDesc: 'Your order is now recorded in our sales system with stock reserved. Track live progress in your customer portal below.',
    storeOrderNumberLabel: 'Order Number',
    storeOpenCustomerPortal: 'Open Customer Portal',
    storeContinueShopping: 'Continue Shopping',
    storeCheckoutTitle: 'Complete Your Order',
    storeCheckoutError: 'Could not place your order. Please try again.',
    storePreviewCheckoutNotice: 'Preview mode active: orders placed here are simulated and will not deduct real stock.',
    storeCustomerName: 'Full Name',
    storeCustomerPhone: 'Phone Number',
    storeCustomerEmail: 'Email (optional)',
    storeCompanyName: 'Company (optional)',
    storeShippingAddress: 'Shipping Address',
    storeOrderNote: 'Order Note',
    storeCodNotice: 'Our sales team will follow up to confirm dispatch and invoice settlement.',
    storeCartEmpty: 'Your cart is empty',
    storeCartEmptyHint: 'Add products from the catalog to begin checkout.',
    storeSubtotal: 'Subtotal',
    storeProceedCheckout: 'Proceed to Checkout',
    storePlaceOrder: 'Place Order',
    storeUnavailableTitle: 'Storefront Unavailable',
    storeUnavailableDesc: 'This storefront may be paused or the address may have changed.',
    webTabCommerce: 'Domains, Shipping & Pay',
    webPagesTitle: 'Store Pages',
    webNewPageBtn: 'New Page',
    webCreatePageTitle: 'Create Custom Store Page',
    webPageTitleFa: 'Page Title (Persian)',
    webPageTitleEn: 'Page Title (English)',
    webPageSlugLabel: 'Page URL Slug',
    webPagePresetLabel: 'Starter Template',
    webPagePresetAbout: 'Brand Story (About Us)',
    webPagePresetContact: 'Contact & Inquiry (CRM Lead Form)',
    webPagePresetLanding: 'Campaign Landing Page',
    webPagePresetTerms: 'Shipping & Return Policies',
    webPageShowInNav: 'Show in top navigation bar',
    webPagePublished: 'Published',
    webPageCreated: 'New store page created.',
    webPageDeleted: 'Store page deleted.',
    webDeletePageConfirm: 'Delete this page',
    webHomePageBadge: 'Home',
    webLeadFormSelectLabel: 'Connected CRM Lead Form (from Marketing)',
    webLeadFormDefaultOption: 'Default Store Inquiry Form (creates CRM Lead directly)',
    webLeadFormSubmitLabelFa: 'Submit Button Label (Persian)',
    webLeadFormSubmitLabelEn: 'Submit Button Label (English)',
    webDomainSectionTitle: 'Tenant Subdomain & Custom Domain',
    webDomainSectionDesc: 'Publish your storefront on an automatic workspace subdomain or connect your own white-label brand domain.',
    webSubdomainAddressLabel: 'Automatic Store Subdomain',
    webSubdomainNotConfiguredHint: 'To enable automatic subdomains (e.g. store.yourdomain.com) in deployment, set STOREFRONT_BASE_DOMAIN and configure Wildcard DNS.',
    webCustomDomainLabel: 'Custom Domain (White-Label)',
    webCustomDomainPlaceholder: 'shop.yourbrand.com',
    webDomainVerified: 'Verified',
    webDomainPending: 'Pending DNS',
    webVerifyDomainBtn: 'Verify DNS',
    webDnsInstructionsTitle: 'Custom Domain DNS Setup',
    webDnsCnameInstruction: 'Point a CNAME record for your custom domain to your platform host:',
    webDnsTxtInstruction: 'And add this TXT record to verify domain ownership:',
    webDomainVerifiedMsg: 'Custom domain verified and active.',
    webDomainNotVerifiedMsg: 'Verification TXT/CNAME record not detected yet. Check again after DNS propagation.',
    webShippingSectionTitle: 'Shipping Methods & Delivery Rules',
    webShippingSectionDesc: 'Configure delivery options and free-shipping thresholds automatically calculated at storefront checkout.',
    webAddShippingBtn: 'Add Shipping Method',
    webShippingNameFa: 'Method Name (Persian)',
    webShippingNameEn: 'Method Name (English)',
    webShippingFeeLabel: 'Delivery Fee',
    webShippingFreeOverLabel: 'Free Shipping Over (optional)',
    webShippingEtaLabel: 'Estimated Delivery',
    webShippingSaved: 'Shipping methods saved.',
    webFreeShippingLabel: 'Free',
    webFreeShippingOverHint: 'Free on orders over',
    webGatewaysSectionTitle: 'Online Payment Gateways',
    webGatewaysSectionDesc: 'Connect regional and global gateways for verified callbacks and automatic Finance invoice & ledger settlement.',
    webGatewaySandboxToggle: 'Sandbox / Test Mode',
    webGatewayEnabledToggle: 'Active at Checkout',
    webGatewayMerchantId: 'Merchant ID',
    webGatewaySecretKey: 'Secret API Key',
    webGatewayConfiguredMask: 'Saved encrypted on server',
    webGatewaySaved: 'Payment gateway settings saved.',
    webGatewayTransactionsTitle: 'Recent Online Payment Transactions',
    webGatewayNoTransactions: 'No online payment transactions recorded yet.',
    webTxStatusPaid: 'Paid & Settled',
    webTxStatusPending: 'Pending',
    webTxStatusFailed: 'Failed',
    webTxStatusCancelled: 'Cancelled',
    storeShippingMethodLabel: 'Shipping Method',
    storePaymentMethodLabel: 'Payment Method',
    storePayOnDelivery: 'Pay on Delivery / Bank Transfer',
    storeOnlinePayRedirectNotice: 'After placing your order you will proceed to online payment; your invoice settles automatically upon verification.',
    storeShippingFeeRow: 'Shipping',
    storeTaxRow: 'Tax',
    storeGrandTotalRow: 'Total Payable',
    storeProceedToPayBtn: 'Proceed to Payment',
    storeLeadSubmitSuccess: 'Your inquiry has been submitted. Our sales team will follow up shortly.',
    storeLeadSubmitError: 'Could not submit your inquiry. Please check your details and try again.',
    storeSandboxPayTitle: 'Payment Gateway Sandbox Simulator',
    storeSandboxPayDesc: 'Test your end-to-end online checkout in Sandbox mode. Approving payment settles the Finance invoice and posts balanced double-entry ledger entries.',
    storeSandboxApproveBtn: 'Approve & Complete Test Payment',
    storeSandboxCancelBtn: 'Cancel / Fail Payment',
    storePaymentSuccessBanner: 'Online payment verified and your order invoice has been settled.',
    storePaymentFailedBanner: 'Online payment was not completed; you can still track your order in the Customer Portal.',
    portalHeaderSubtitle: 'Dedicated Customer Portal',
    portalVisitStore: 'Visit Store',
    portalOpenBalance: 'Open Balance',
    portalPendingQuotes: 'Open Quotes',
    portalActiveContracts: 'Active Contracts',
    portalTabOrders: 'Orders',
    portalTabInvoices: 'Invoices',
    portalTabQuotes: 'Quotes',
    portalTabContracts: 'Contracts',
    portalTabFiles: 'Files',
    portalNoOrders: 'No orders found yet.',
    portalNoInvoices: 'No invoices issued yet.',
    portalNoQuotes: 'No quotes available.',
    portalNoContracts: 'No contracts on file.',
    portalNoFiles: 'No shared files yet.',
    portalRemainingBalance: 'Remaining',
    portalAcceptQuoteBtn: 'Accept Quote',
    portalQuoteAcceptedSuccess: 'Quote accepted and synced with the sales team.',
    portalQuoteAcceptFailed: 'Unable to accept this quote.',
    portalOfficialInvoice: 'Official Customer Statement',
    portalUnavailableTitle: 'Portal Link Invalid or Expired',
    portalUnavailableDesc: 'Please contact our sales team to request a fresh customer portal link.',
  },
} as const;

export type UiKey = keyof typeof UI_STRINGS.en;

function categorizeKey(key: UiKey): UiCategory {
  if (key.startsWith('err') || key.startsWith('notice')) return 'errors';
  if (
    key.startsWith('auth') ||
    key.startsWith('pubLeadForm') ||
    key === 'wsDataModeLabel'
  ) {
    return 'auth';
  }
  if (
    key.startsWith('mod_') ||
    key.startsWith('modCat') ||
    key.startsWith('modDesc_') ||
    key.startsWith('pack')
  ) {
    return 'modules';
  }
  if (
    key.startsWith('platform') ||
    key.startsWith('policy') ||
    key.startsWith('provision') ||
    key.startsWith('readiness') ||
    key.startsWith('stat') ||
    key.startsWith('col') ||
    key.startsWith('lang') ||
    key === 'ownerHandoverPrefix' ||
    key === 'copyOwnerLinkBtn' ||
    key === 'standardUserLabel' ||
    key === 'revokeAdminBtn' ||
    key === 'makeSuperAdminBtn' ||
    key === 'suspendAccountBtn' ||
    key === 'reactivateAccountBtn' ||
    key === 'noPlatformAudit'
  ) {
    return 'platform';
  }
  if (
    key.startsWith('settings') ||
    key.startsWith('invite') ||
    key.startsWith('role_') ||
    key.startsWith('rbac') ||
    key.startsWith('audit') ||
    key.startsWith('changePassword') ||
    key.startsWith('activeSessions') ||
    key.startsWith('resetLink') ||
    key === 'languageLabel' ||
    key === 'calendarLabel' ||
    key === 'currencyLabel' ||
    key === 'countryPackLabel' ||
    key === 'jalali' ||
    key === 'gregorian' ||
    key === 'permissionKey' ||
    key === 'ownerRole' ||
    key === 'managerRole' ||
    key === 'memberRole' ||
    key === 'generateInviteBtn' ||
    key === 'generatingInvite' ||
    key === 'copyFullLink' ||
    key === 'copyCodeOnly' ||
    key === 'codeCopied' ||
    key === 'workspaceMembersTitle' ||
    key === 'organizationPrefix' ||
    key === 'membersCountLabel' ||
    key === 'loadingMembers' ||
    key === 'memberColHeader' ||
    key === 'joinedColHeader' ||
    key === 'suspendBtn' ||
    key === 'activateBtn' ||
    key === 'invitationsLogTitle' ||
    key === 'noInvitationsYet' ||
    key === 'revokeLinkBtn' ||
    key === 'activeRolePrefix' ||
    key === 'allowLabel' ||
    key === 'noAuditPermission' ||
    key === 'noAuditEntries' ||
    key === 'operationalEventStreamTitle' ||
    key === 'currentPasswordLabel' ||
    key === 'newPasswordLabel' ||
    key === 'confirmNewPasswordLabel' ||
    key === 'revokeOtherDevicesCheck' ||
    key === 'updatePasswordBtn' ||
    key === 'updatingEllipsis' ||
    key === 'signOutOtherDevicesBtn' ||
    key === 'signingOutEllipsis' ||
    key === 'loadingSessions' ||
    key === 'noSessionsFound' ||
    key === 'currentDeviceLabel' ||
    key === 'lastSeenPrefix' ||
    key === 'expiresPrefix' ||
    key === 'revokingEllipsis' ||
    key === 'signOutThisDeviceBtn' ||
    key === 'revokeSessionBtn' ||
    key.startsWith('cust') ||
    key.startsWith('bizMode') ||
    key.startsWith('quickAct_') ||
    key.startsWith('wsClean') ||
    key.startsWith('wsStartClean') ||
    key.startsWith('wsConfirm') ||
    key.startsWith('wsBackup') ||
    key.startsWith('wsDownloadBackup') ||
    key === 'wsExportingBackup' ||
    key.startsWith('mcp') ||
    key.startsWith('auditActor')
  ) {
    return 'settings';
  }
  if (
    key.startsWith('crm') ||
    key.startsWith('stage') ||
    key.startsWith('deal') ||
    key.startsWith('src_') ||
    key.startsWith('note_') ||
    key.startsWith('drawer') ||
    key.startsWith('party') ||
    key.startsWith('role') ||
    key === 'newParty' ||
    key === 'newDeal' ||
    key === 'customers' ||
    key === 'leads' ||
    key === 'vendors' ||
    key === 'contact' ||
    key === 'roles' ||
    key === 'city' ||
    key === 'ltv' ||
    key === 'linkedOrders' ||
    key === 'linkedInvoices' ||
    key === 'linkedProjects' ||
    key === 'timeline' ||
    key === 'convertToCustomer' ||
    key === 'openPipeline' ||
    key === 'openOpportunitiesLabel' ||
    key === 'weightedForecast' ||
    key === 'weightedForecastHint' ||
    key === 'wonRevenue' ||
    key === 'dealsClosedWonLabel' ||
    key === 'winRate' ||
    key === 'hideLostColumn' ||
    key === 'showLostColumn' ||
    key === 'moveStageLabel' ||
    key === 'linkedOrderPrefix' ||
    key === 'linkedProjectPrefix' ||
    key === 'linkedContractPrefix' ||
    key === 'linkedQuotePrefix' ||
    key === 'noDealsInStage' ||
    key === 'convertDealToOrder' ||
    key === 'convertDealToProject' ||
    key === 'convertDealToContract' ||
    key === 'convertDealToQuote' ||
    key === 'leadScore' ||
    key === 'acquisitionSource' ||
    key === 'nextFollowUp' ||
    key === 'logInteraction' ||
    key === 'pipelineStageLabel' ||
    key === 'expectedCloseLabel' ||
    key === 'notesLabel' ||
    key === 'notePlaceholder' ||
    key === 'noDealsForParty'
  ) {
    return 'crm';
  }
  if (
    key === 'brand' ||
    key === 'workspace' ||
    key === 'overview' ||
    key === 'sidebarCollapse' ||
    key === 'sidebarExpand' ||
    key === 'modules' ||
    key === 'settings' ||
    key === 'contractsNav' ||
    key.startsWith('quickCreate') ||
    key === 'coreModulesGroup' ||
    key === 'systemGroup' ||
    key === 'yourWorkspaces' ||
    key === 'newWorkspace' ||
    key === 'createWorkspaceTitle' ||
    key === 'createWorkspaceDesc' ||
    key === 'workspaceBranchLabel' ||
    key === 'workspaceBranchPlaceholder' ||
    key === 'creatingEllipsis' ||
    key === 'signOut' ||
    key === 'superAdminBadge' ||
    key === 'quickSwitch' ||
    key === 'iranPresetShort' ||
    key === 'globalPresetShort' ||
    key === 'globalPreset' ||
    key === 'iranPreset' ||
    key === 'filesNav' ||
    key.startsWith('notif') ||
    key.startsWith('search') ||
    key === 'noResults' ||
    key === 'prevPage' ||
    key === 'nextPage'
  ) {
    return 'navigation';
  }
  return 'operations';
}

export const DEFAULT_PLATFORM_LANGUAGES: PlatformLanguage[] = [
  {
    code: 'fa',
    nameNative: 'فارسی',
    nameEn: 'Persian',
    direction: 'rtl',
    defaultCalendar: 'jalali',
    enabled: true,
    isSystem: true,
    translations: {},
  },
  {
    code: 'en',
    nameNative: 'English',
    nameEn: 'English',
    direction: 'ltr',
    defaultCalendar: 'gregorian',
    enabled: true,
    isSystem: true,
    translations: {},
  },
];

export const ALL_UI_KEYS: Array<{
  key: UiKey;
  category: UiCategory;
  en: string;
  fa: string;
}> = (Object.keys(UI_STRINGS.en) as UiKey[]).map((key) => ({
  key,
  category: categorizeKey(key),
  en: UI_STRINGS.en[key],
  fa: UI_STRINGS.fa[key],
}));

const RTL_FALLBACK_CODES = new Set(['fa', 'ar', 'he', 'ur', 'ps', 'ku', 'dv', 'yi']);

let registeredLanguages: Map<string, PlatformLanguage> = new Map(
  DEFAULT_PLATFORM_LANGUAGES.map((lang) => [lang.code, lang]),
);

let workspaceLabelOverrides: Record<string, string> = {};

export const CUSTOMIZABLE_LABEL_KEYS: UiKey[] = [
  'mod_crm',
  'mod_sales',
  'mod_inventory',
  'mod_projects',
  'mod_finance',
  'contractsNav',
  'filesNav',
  'customers',
  'leads',
  'newDeal',
  'newProject',
  'newContract',
  'newOrder',
];

export function registerWorkspaceLabelOverrides(
  overrides: Record<string, string> | null | undefined,
): void {
  workspaceLabelOverrides =
    overrides && typeof overrides === 'object' ? { ...overrides } : {};
}

export function registerPlatformLanguages(languages: PlatformLanguage[]): void {
  if (!Array.isArray(languages) || languages.length === 0) return;
  const next = new Map<string, PlatformLanguage>();
  for (const lang of languages) {
    next.set(lang.code.toLowerCase(), lang);
  }
  registeredLanguages = next;
}

export function getRegisteredLanguages(): PlatformLanguage[] {
  return Array.from(registeredLanguages.values());
}

export function getLocaleDirection(locale: Locale): TextDirection {
  const code = locale.toLowerCase();
  const registered = registeredLanguages.get(code);
  if (registered) return registered.direction;
  const base = code.split('-')[0];
  return RTL_FALLBACK_CODES.has(base) ? 'rtl' : 'ltr';
}

export function tDefault(locale: Locale, key: UiKey): string {
  const code = locale.toLowerCase();
  const registered = registeredLanguages.get(code);
  const customValue = registered?.translations?.[key];
  if (customValue && customValue.trim().length > 0) {
    return customValue;
  }
  if (code === 'fa') return UI_STRINGS.fa[key];
  if (code === 'en') return UI_STRINGS.en[key];
  return UI_STRINGS.en[key];
}

export function t(locale: Locale, key: UiKey): string {
  const wsOverride = workspaceLabelOverrides[key];
  if (wsOverride && wsOverride.trim().length > 0) {
    return wsOverride;
  }
  return tDefault(locale, key);
}

export function tModuleName(locale: Locale, moduleId: ModuleId): string {
  return t(locale, `mod_${moduleId}` as UiKey);
}

const MODULE_CATEGORY_KEY: Record<ModuleId, UiKey> = {
  crm: 'modCatCore',
  sales: 'modCatCommerce',
  inventory: 'modCatOperations',
  projects: 'modCatOperations',
  finance: 'modCatFinance',
  automation: 'modCatPlatform',
  hr: 'modCatGrowth',
  marketing: 'modCatGrowth',
  website: 'modCatCommerce',
};

export function tModuleCategory(locale: Locale, moduleId: ModuleId): string {
  return t(locale, MODULE_CATEGORY_KEY[moduleId]);
}

export function tModuleDesc(locale: Locale, moduleId: ModuleId): string {
  return t(locale, `modDesc_${moduleId}` as UiKey);
}

export function tRoleName(locale: Locale, role: WorkspaceRole | string): string {
  const key = `role_${role}` as UiKey;
  if (key in UI_STRINGS.en) return t(locale, key);
  return role;
}

export function tPartySource(locale: Locale, source: PartySource | string): string {
  const key = `src_${source}` as UiKey;
  if (key in UI_STRINGS.en) return t(locale, key);
  return source;
}

export function tNoteKind(locale: Locale, kind: PartyNoteKind): string {
  return t(locale, `note_${kind}` as UiKey);
}

export function tTaskPriority(locale: Locale, priority: TaskPriority | string): string {
  const key = `prio_${priority}` as UiKey;
  if (key in UI_STRINGS.en) return t(locale, key);
  return priority;
}

export function tAccountType(locale: Locale, type: AccountType | string): string {
  const key = `accType_${type}` as UiKey;
  if (key in UI_STRINGS.en) return t(locale, key);
  return type;
}

export function tQuoteStatus(locale: Locale, status: QuoteStatus | string): string {
  const key = `quote_${status}` as UiKey;
  if (key in UI_STRINGS.en) return t(locale, key);
  return status;
}

export function tExpenseStatus(locale: Locale, status: ExpenseStatus | string): string {
  const key = `exp_${status}` as UiKey;
  if (key in UI_STRINGS.en) return t(locale, key);
  return status;
}

export function tPaymentMethod(locale: Locale, method: PaymentMethod | string): string {
  const key = `payMethod_${method}` as UiKey;
  if (key in UI_STRINGS.en) return t(locale, key);
  return method;
}

export function tContractStatus(locale: Locale, status: ContractStatus | string): string {
  const key = `ctrStatus_${status}` as UiKey;
  if (key in UI_STRINGS.en) return t(locale, key);
  return status;
}

export function tContractBillingCycle(
  locale: Locale,
  cycle: ContractBillingCycle | string,
): string {
  const key = `ctrCycle_${cycle}` as UiKey;
  if (key in UI_STRINGS.en) return t(locale, key);
  return cycle;
}

export function tContractMilestoneStatus(
  locale: Locale,
  status: ContractMilestoneStatus | string,
): string {
  if (status === 'paid') return t(locale, 'contractMilestonePaid');
  if (status === 'invoiced') return t(locale, 'contractMilestoneInvoiced');
  return t(locale, 'contractMilestonePending');
}

export function tRecurringFrequency(
  locale: Locale,
  frequency: RecurringFrequency | string,
): string {
  const key = `finFreq_${frequency}` as UiKey;
  if (key in UI_STRINGS.en) return t(locale, key);
  return frequency;
}

export function tRecurringScheduleStatus(
  locale: Locale,
  status: RecurringScheduleStatus | string,
): string {
  const key = `finRecurringStatus_${status}` as UiKey;
  if (key in UI_STRINGS.en) return t(locale, key);
  return status;
}

export function tStockMovementType(
  locale: Locale,
  type: StockMovementType | string,
): string {
  const key = `movType_${type}` as UiKey;
  if (key in UI_STRINGS.en) return t(locale, key);
  return type;
}

export function tPurchaseOrderStatus(
  locale: Locale,
  status: PurchaseOrderStatus | string,
): string {
  const key = `poStatus_${status}` as UiKey;
  if (key in UI_STRINGS.en) return t(locale, key);
  return status;
}

export function tVendorBillStatus(
  locale: Locale,
  status: VendorBillStatus | string,
): string {
  const key = `billStatus_${status}` as UiKey;
  if (key in UI_STRINGS.en) return t(locale, key);
  return status;
}

export function translateError(locale: Locale, rawMessage: string | null | undefined): string {
  if (!rawMessage) return t(locale, 'errGenericOperation');
  const msg = rawMessage.trim();
  const lower = msg.toLowerCase();

  if (lower.includes('invalid email or password') || lower.includes('current password is incorrect')) {
    return t(locale, 'errInvalidCredentials');
  }
  if (lower.includes('suspended')) {
    return t(locale, 'errAccountSuspended');
  }
  if (lower.includes('email already exists')) {
    return t(locale, 'errEmailExists');
  }
  if (lower.includes('public registration is disabled')) {
    return t(locale, 'errRegistrationDisabled');
  }
  if (lower.includes('invite') || lower.includes('invitation')) {
    return t(locale, 'errInviteInvalid');
  }
  if (lower.includes('too many')) {
    return t(locale, 'errRateLimited');
  }
  if (lower.includes('insufficient permissions') || lower.includes('forbidden') || lower.includes('admin required')) {
    return t(locale, 'errPermissionDenied');
  }
  if (lower.includes('unauthorized') || lower.includes('not authenticated') || lower.includes('session')) {
    return t(locale, 'errUnauthorized');
  }
  if (lower.includes('postgresql') || lower.includes('database')) {
    return t(locale, 'errDbUnavailable');
  }
  if (lower.includes('module is required')) {
    return t(locale, 'errModuleRequired');
  }
  if (lower.includes('finance module must be enabled')) {
    return t(locale, 'errFinanceDisabledForInvoice');
  }
  if (lower.includes('no completed unbilled billable time')) {
    return t(locale, 'errNoUnbilledTime');
  }
  if (lower.includes('invoiced time entries cannot be deleted')) {
    return t(locale, 'errInvoicedTimeLocked');
  }
  if (lower.includes('account code already exists')) {
    return t(locale, 'errAccountCodeExists');
  }
  if (lower.includes('exceeds remaining invoice balance')) {
    return t(locale, 'errPaymentExceedsBalance');
  }
  if (lower.includes('already fully paid')) {
    return t(locale, 'errInvoiceAlreadyPaid');
  }
  if (lower.includes('credit note reason is required')) {
    return t(locale, 'errCreditReasonRequired');
  }
  if (lower.includes('already been fully credited')) {
    return t(locale, 'errInvoiceAlreadyCredited');
  }
  if (lower.includes('exceeds remaining uncredited')) {
    return t(locale, 'errCreditExceedsBalance');
  }
  if (lower.includes('recurring invoice schedule not found')) {
    return t(locale, 'errRecurringNotFound');
  }
  if (lower.includes('completed recurring schedules') || lower.includes('schedule has already completed')) {
    return t(locale, 'errRecurringCompleted');
  }
  if (lower.includes('no recurring invoice schedules are currently due')) {
    return t(locale, 'errNoDueRecurring');
  }
  if (lower.includes('approved expenses posted')) {
    return t(locale, 'errExpenseApprovedLocked');
  }
  if (lower.includes('already been converted') || lower.includes('converted quotes')) {
    return t(locale, 'errQuoteAlreadyConverted');
  }
  if (lower.includes('selected language is not enabled')) {
    return t(locale, 'errLanguageNotEnabled');
  }
  if (lower.includes('already exists') && lower.includes('language')) {
    return t(locale, 'errLanguageExists');
  }
  if (lower.includes('at least one language')) {
    return t(locale, 'errLanguageLastEnabled');
  }
  if (lower.includes('system languages') && lower.includes('deleted')) {
    return t(locale, 'errLanguageSystemDelete');
  }
  if (lower.includes('at least 8 characters')) {
    return t(locale, 'errPasswordTooShort');
  }
  if (lower.includes('search failed') || lower.includes('search unavailable')) {
    return t(locale, 'errSearchUnavailable');
  }
  if (lower.includes('10 mb maximum') || lower.includes('payload too large')) {
    return t(locale, 'errFileTooLarge');
  }
  if (lower.includes('blocked for security')) {
    return t(locale, 'errBlockedFileType');
  }
  if (lower.includes('cannot be empty')) {
    return t(locale, 'errFileEmpty');
  }
  if (lower.includes('file not found') || lower.includes('version not found')) {
    return t(locale, 'errFileNotFound');
  }
  if (lower.includes('folder not found') || lower.includes('folder was not found')) {
    return t(locale, 'errFolderNotFound');
  }
  if (lower.includes('milestone has already been invoiced')) {
    return t(locale, 'errContractMilestoneInvoiced');
  }
  if (lower.includes('milestones have already been invoiced')) {
    return t(locale, 'errContractDeleteLocked');
  }
  if (lower.includes('already linked to a')) {
    return t(locale, 'errDealAlreadyLinked');
  }
  if (lower.includes('is disabled in this workspace')) {
    return t(locale, 'errModuleDisabled');
  }
  if (lower.includes('sku already exists')) {
    return t(locale, 'errCatalogSkuExists');
  }
  if (lower.includes('no catalog items available')) {
    return t(locale, 'errNoCatalogItemsForOrder');
  }
  if (lower.includes('select at least one permission scope')) {
    return t(locale, 'errApiKeyScopesRequired');
  }
  if (lower.includes('api key not found')) {
    return t(locale, 'errApiKeyNotFound');
  }
  if (lower.includes('privilege escalation') || lower.includes('cannot be delegated')) {
    return t(locale, 'errApiKeyEscalation');
  }
  if (lower.includes('insufficient stock in selected warehouse')) {
    return t(locale, 'errInsufficientWarehouseStock');
  }
  if (lower.includes('warehouse code already exists')) {
    return t(locale, 'errWarehouseCodeExists');
  }
  if (lower.includes('warehouses must be different')) {
    return t(locale, 'errWarehouseTransferSame');
  }
  if (lower.includes('warehouses are required') || lower.includes('warehouse selection is required')) {
    return t(locale, 'errWarehouseMovementRequired');
  }
  if (lower.includes('variant with this sku already exists')) {
    return t(locale, 'errVariantSkuExists');
  }
  if (lower.includes('purchase order not found')) {
    return t(locale, 'errPoNotFound');
  }
  if (lower.includes('cancelled purchase order cannot be received')) {
    return t(locale, 'errPoCancelledReceive');
  }
  if (lower.includes('already been fully received')) {
    return t(locale, 'errPoAlreadyReceived');
  }
  if (lower.includes('already has a linked vendor bill')) {
    return t(locale, 'errPoAlreadyBilled');
  }
  if (lower.includes('vendor bill is already fully paid')) {
    return t(locale, 'errVendorBillAlreadyPaid');
  }
  if (lower.includes('remaining vendor bill balance')) {
    return t(locale, 'errVendorBillPaymentExceeds');
  }
  if (lower.includes('no receivable quantities')) {
    return t(locale, 'errNoReceivableQuantities');
  }
  if (lower.includes('vendor or warehouse not found')) {
    return t(locale, 'errWarehouseOrVendorNotFound');
  }
  if (lower.includes('password reset link is invalid') || lower.includes('invalid or expired reset token')) {
    return t(locale, 'errResetTokenInvalid');
  }
  if (lower.includes('only a workspace owner can issue a reset link')) {
    return t(locale, 'errOwnerResetForbidden');
  }
  if (lower.includes('core system automation rules cannot be deleted')) {
    return t(locale, 'errBuiltinAutomationLocked');
  }
  if (
    lower.includes('webhook url') ||
    lower.includes('webhook host') ||
    lower.includes('private ip addresses are blocked for webhooks') ||
    lower.includes('local or internal webhook hosts')
  ) {
    return t(locale, 'errWebhookUrlBlocked');
  }
  if (lower.includes('must be returned rather than cancelled')) {
    return t(locale, 'errOrderCancelForbidden');
  }
  if (lower.includes('only confirmed or paid orders can be returned')) {
    return t(locale, 'errOrderReturnForbidden');
  }
  if (lower.includes('cannot merge a party into itself')) {
    return t(locale, 'errMergeSameParty');
  }
  if (lower.includes('invalid leave date range')) {
    return t(locale, 'errLeaveDateOrder');
  }
  if (
    lower.includes('csv payload') ||
    lower.includes('csv import is limited') ||
    lower.includes('csv must include') ||
    lower.includes('csv header')
  ) {
    return t(locale, 'errCsvInvalid');
  }
  if (lower.includes('lead capture form not found') || lower.includes('lead form not found')) {
    return t(locale, 'errLeadFormInactive');
  }
  if (lower.includes('salary advance has already been paid')) {
    return t(locale, 'errAdvanceAlreadyPaid');
  }
  if (lower.includes('rejected salary advance cannot be paid')) {
    return t(locale, 'errAdvanceRejectedPay');
  }
  return msg;
}
