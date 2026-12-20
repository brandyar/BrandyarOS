# 07 — Website Sitemap, Page Blueprints & Ready-to-Publish Bilingual Copy

> **Role of this document:** Gives the website builder a complete route map, section-by-section wireframe blueprint, ready-to-use **Persian (`FA`)** and **English (`EN`)** copywriting, and 12 authentic FAQs rooted strictly in Brandyar's real capabilities.

---

## 1. Recommended Website Sitemap (Bilingual Routes: `/fa/*` & `/en/*` or Language Toggle)

| Page / Route | Purpose | Key Dynamic / Interactive Elements |
| :--- | :--- | :--- |
| **`/` (Home)** | Complete Apple-editorial product story & conversion hub | Interactive Module Explorer, Connected Flow Diagram, Deployment Switcher, Audience Tabs, Live Desktop Download CTA |
| **`/features` + `/features/[slug]`** | Deep-dive pages for core pillar groups: `crm-sales`, `finance-accounting`, `inventory-procurement`, `projects-contracts`, `hr-payroll`, `storefront-portal`, `ai-automation` | Tabbed UI previews, feature checklists, real workflow diagrams |
| **`/download`** | Official Desktop Download Center | Live fetch from `https://dl.brandyar.com/latest.json`, OS auto-detection, 4 platform cards, changelog notes, Office LAN setup overview |
| **`/pricing`** | Transparent 3-Card Plans & Combined Horizontal Enterprise Calculator | Live fetch from `https://my.brandyar.com/api/public/billing/plans`, large centered **`Monthly` / `Annual`** toggle (no `2 mo free` in tab title; discount stays active), **Currency dropdown** (`USD`/`EUR`/`GBP`/`AED` for EN, `IRT` for FA), 3 side-by-side cards (`Start`, `Pro (LAN)` $29/mo, `Cloud` $49/mo), horizontal **Enterprise 10+ seat calculator** (`Pro (LAN) 10–25` / `Cloud 10–500`), unpriced **Self-Hosted** Contact Us strip |
| **`/security` (or `/enterprise`)** | Governance, 3-Level Row-Level Data Scope, Tax Compliance & Self-Hosting | 3-Level Data Scope (`all` / `department` / `own`) visual explainer, E-Invoicing compliance strip (Moadian / PEPPOL / ZATCA), Enterprise Demo Form |
| **`/contact`** | Demo Request & Enterprise Consultation | Live form wired to `POST https://my.brandyar.com/api/public/lead-forms/:slug` |

### Global Navigation Header (Minimal, Apple-Style Translucent Bar)
- **Left/Start:** Brandyar Mark + Wordmark (`Brandyar` / `برندیار`)
- **Center Links (Max 5):**
  - `امکانات` / `Features` (clean dropdown of the 7 pillar groups)
  - `نسخه دسکتاپ و شبکه` / `Desktop & LAN`
  - `تعرفه‌ها` / `Pricing`
  - `امنیت و انطباق` / `Security`
  - `تماس` / `Contact`
- **Right/End:**
  - Language Switcher (`FA` / `EN`)
  - Secondary Link: `ورود` / `Sign in` → `https://my.brandyar.com`
  - Primary Pill CTA (`#0071e3`): `دانلود رایگان` / `Download Free` (or `شروع رایگان` / `Start Free`)

---

## 2. Homepage Section-by-Section Blueprint & Bilingual Copy

### Section 1: Hero Showcase (Pure White `#ffffff` Canvas)
- **Layout:** Centered editorial headline + concise subhead + dual CTA row + high-resolution framed product showcase (with interactive module switcher tabs directly below the hero frame so visitors can click between `CRM`, `Sales`, `Finance`, `Inventory`, `Storefront`, and `AI Copilot`).
- **Persian Copy:**
  - **Eyebrow:** `سیستم‌عامل یکپارچه کسب‌وکار`
  - **H1:** `فروش، انبار، حسابداری و فروشگاه آنلاین. همه در یک سیستم آرام و متصل.`
  - **Subhead:** `برندیار جایگزین نرم‌افزارهای پراکنده و اکسل‌های دستی است. نسخه دسکتاپ را رایگان و آفلاین روی کامپیوتر یا شبکه داخلی دفتر اجرا کنید، یا هر زمان خواستید با یک کلیک به نسخه ابری منتقل شوید.`
  - **Primary CTA:** `دانلود نسخه دسکتاپ رایگان` → `/download`
  - **Secondary CTA:** `ساخت فضای کاری ابری` → `https://my.brandyar.com`
  - **Trust Micro-Strip (4 subtle facts, no fake logos):** `نسخه آفلاین تک‌کاربره رایگان` · `حسابداری دوبل واقعی` · `پشتیبانی مودیان، PEPPOL و ZATCA` · `انتقال آزاد بین ابر و آفلاین`
- **English Copy:**
  - **Eyebrow:** `Unified Business Operating System`
  - **H1:** `CRM, inventory, double-entry accounting, and storefront. Finally one calm system.`
  - **Subhead:** `Replace scattered apps and manual spreadsheets. Run Brandyar free and offline on Desktop, collaborate over Office LAN with Pro, or scale effortlessly on Cloud—with zero lock-in.`
  - **Primary CTA:** `Download Free Desktop` → `/download`
  - **Secondary CTA:** `Launch Cloud Workspace` → `https://my.brandyar.com`
  - **Trust Micro-Strip:** `Free offline solo edition` · `Balanced Double-Entry Ledger` · `PEPPOL, ZATCA & Moadian Ready` · `Zero Cloud Lock-In`

---

### Section 2: The Connected Business Flow (Pale Gray `#f5f5f7` Chapter)
- **Layout:** Horizontal 5-step interactive node pipeline showing what happens automatically inside Brandyar's single PostgreSQL core when one order is confirmed.
- **Persian Copy:**
  - **H2:** `یک ثبت. پنج اتفاق خودکار.`
  - **Subtitle:** `در برندیار هیچ داده‌ای دو بار وارد نمی‌شود. وقتی یک سفارش تایید می‌شود، کل سازمان هم‌زمان به‌روز می‌شود.`
  - **5 Nodes:**
    1. `۱. سرنخ و مشتری ۳۶۰ درجه` — ثبت خودکار از فرم وب یا قیف فروش با تخصیص کارشناس مسئول.
    2. `۲. پیش‌فاکتور و سفارش هیبریدی` — ترکیب هم‌زمان کالاهای انبار و خدمات در یک سفارش.
    3. `۳. کسر موجودی و ایجاد پروژه` — کسر آنی از انبار انتخابی و ساخت خودکار پروژه اجرایی.
    4. `۴. فاکتور و سند حسابداری دوبل` — صدور فاکتور مالیاتی، ثبت چک یا لینک پرداخت و سند تراز در دفتر کل.
    5. `۵. محاسبه پورسانت فروش` — محاسبه خودکار پورسانت پلکانی کارشناس فروش در فیش حقوقی پایان ماه.
- **English Copy:**
  - **H2:** `Confirm once. Five modules update automatically.`
  - **Subtitle:** `Zero re-typing, zero broken syncs. One atomic database transaction keeps sales, stock, delivery, finance, and payroll in lockstep.`
  - **5 Nodes:**
    1. `1. Lead & Customer 360°` — Captured via web form or Kanban pipeline with automatic rep ownership.
    2. `2. Hybrid Quote & Order` — Mix physical stocked goods and service deliverables in one order.
    3. `3. Stock & Project Cascade` — Deducts multi-warehouse stock and spawns delivery projects automatically.
    4. `4. Invoice & Double-Entry Ledger` — Issues tax-compliant invoices, tracks checks/payments, and posts balanced journals.
    5. `5. Tiered Sales Commission` — Calculates flat or marginal sales commissions straight into monthly payroll.

---

### Section 3: Modular Platform Bento Grid (White `#ffffff` Chapter)
- **Layout:** Clean architectural Bento grid (6 cards: 2 wide spotlight cards + 4 balanced cards) highlighting Brandyar's 14 toggleable modules. Every card links to its deep-dive section.
- **Cards (FA / EN):**
  1. **CRM, Follow-ups & 3-Level Sales Governance** (`CRM، پیگیری مشتریان و دسترسی سه‌سطحی`): Kanban pipeline, 360° customer drawer with editable LTV, duplicate merge, and strict server-side `own` / `department` / `all` visibility so reps, department leads, and executives each see exactly what they should.
  2. **Central Tasks, Delegation & Smart Calendar** (`کارتابل مرکزی وظایف، ارجاع و تقویم`): Unified List, Kanban, and color-coded Jalali/Gregorian Calendar connected directly to customers, deals, contracts, invoices, orders, and projects—with "Delegated by Me" tracking and one-step "Complete & Schedule Next Follow-up".
  3. **Finance, Treasury, Checks & Double-Entry** (`مالی، خزانه‌داری، چک‌ها و حسابداری دوبل`): 12 finance modules including direct manual/ad-hoc invoicing, Bank/Cash/POS accounts, Sayadi check lifecycle, vendor bills, recurring invoices, P&L, Balance Sheet, and multi-currency FX gain/loss.
  4. **Multi-Warehouse Inventory & Procurement** (`انبارداری چندانباره و تدارکات`): SKUs, variants, inter-warehouse transfers, stock Kardex, low-stock alerts, and Purchase Orders → Vendor Bills.
  5. **Projects, Timesheets & Milestone Contracts** (`پروژه‌ها، تایم‌شیت و قراردادها`): Kanban/List/Timeline views, billable hours, and contract milestones with linked follow-up tasks that convert into invoices in one click.
  6. **Storefront Builder, Customer Portal, HR Payroll & AI Copilot** (`فروشگاه آنلاین، منابع انسانی و دستیار هوشمند`): 5 Apple-inspired themes, live inventory sync, client portal, marginal/flat sales commission payroll, 5-event automation & webhooks, 18-tool RBAC AI Copilot, and MCP Server.

---

### Section 4: Triple Deployment — Dark Cinema Chapter (`#000000` Obsidian Surface)
- **Layout:** High-contrast Apple-style dark section with Graphite (`#272729`) cards and `#2997ff` links. Visually showcases the **Desktop Offline + Office LAN** architecture and **Cloud ↔ Offline Migration**.
- **Persian Copy:**
  - **H2:** `اطلاعات شما، زیرساخت شما. هیچ قفلی در کار نیست.`
  - **Subtitle:** `آفلاین روی دسکتاپ، اشتراکی روی شبکه داخلی دفتر (LAN)، ابری روی my.brandyar.com یا نصب اختصاصی روی سرور خودتان — همه با یک هسته واحد.`
  - **3 Core Plans + Self-Hosted Strip:**
    - `شروع (Start)` — همه امکانات ضروری برای کار مستقل روی یک کامپیوتر (۱ کاربر فعال)، رایگان همیشگی.
    - `پرو (LAN)` — پایه **۱۰ کاربر** روی شبکه داخلی دفتر (تا ۲۵ کاربر محلی)، ماهانه ۲۹ دلار (۱٬۴۹۰٬۰۰۰ تومان) یا سالانه با ۲ ماه رایگان و کلید لایسنس امضاشده.
    - `کلود (Cloud)` — پایه **۱۰ کاربر** (مقیاس‌پذیر تا ۵۰۰ کاربر)، ماهانه ۴۹ دلار (۲٬۴۹۰٬۰۰۰ تومان) یا سالانه با ۲ ماه رایگان، فروشگاه آنلاین، پورتال مشتری، لینک پرداخت و دستیار هوش مصنوعی.
    - `استقرار اختصاصی (Self-Hosted)` — بدون قیمت ثابت (تماس با ما) با استقرار اختصاصی روی زیرساخت شما یا هر مدل متناسب با نیاز سازمان و پشتیبانی ویژه.
- **English Copy:**
  - **H2:** `Your data. Your deployment. Zero lock-in.`
  - **Subtitle:** `Begin solo with Start, collaborate over your local office network with Pro (LAN), launch in the Cloud, or choose a tailored Self-Hosted deployment—and move snapshots between them freely.`
  - **3 Core Plans + Self-Hosted Strip:**
    - `Start` — Everything you need to run your business solo on one computer (1 active user), free forever.
    - `Pro (LAN)` — Base **10 seats** on your local office network (up to 25 seats), $29/mo or annual (2 months free) with a signed local license key.
    - `Cloud` — Base **10 seats** (scales up to 500 seats), $49/mo or annual (2 months free), unlocking Storefront, Customer Portal, payment links, and AI Copilot.
    - `Self-Hosted` — Custom quote (Contact Us) for dedicated self-hosted deployment or any model tailored to your organization, with full governance and priority support.

---

### Section 5: Dual-Market Global & Tax Compliance Strip (`#f5f5f7` Chapter)
- **Layout:** Clean horizontal specification showcase with region chips & compliance cards.
- **Persian Copy:**
  - **H2:** `طراحی‌شده برای ایران. آماده برای بازار جهانی.`
  - **Subtitle:** `چه در تهران چک صیادی و فاکتور سامانه مودیان ثبت کنید، چه در دبی، استانبول یا برلین فاکتور ارزی و PEPPOL صادر کنید — برندیار به زبان مالی شما صحبت می‌کند.`
  - **4 Proof Cards:**
    - `۱۴ پروفایل کشور و ۹ ارز` (`IRT, USD, EUR, AED, GBP, TRY, SAR, CAD, AUD`) با ثبت خودکار سود و زیان تسعیر ارز.
    - `تقویم شمسی و میلادی + RTL/LTR واقعی` با قابلیت تغییر فوری برای هر کاربر.
    - `مالیات و فاکتور الکترونیک` — تولید شناسه ۲۲ رقمی سامانه مودیان (الگوریتم Verhoeff)، استاندارد اروپایی `PEPPOL BIS 3.0 UBL 2.1 XML` و کد QR `ZATCA` عربستان.
    - `درگاه‌های پرداخت داخلی و بین‌المللی` — اتصال بومی به زیبال (شتاب)، Stripe و PayPal.
- **English Copy:**
  - **H2:** `Built for local reality. Engineered for global scale.`
  - **Subtitle:** `Whether you issue EU PEPPOL invoices in Berlin, ZATCA QR invoices in Riyadh, or multi-currency Toman/USD books in Tehran and Dubai—Brandyar speaks your financial standard natively.`

---

### Section 6: Built For Your Team — Segmented Industry Tabs (`#ffffff` Chapter)
- **Layout:** Mandatory Apple-style Segmented Control (matching `08-design-system-and-ui-guide.md`) switching cleanly between the **4 Industry Playbooks** from `04-workflows-and-use-cases.md`:
  - `تیم‌های فروش` / `Sales Teams`
  - `فروشگاهی و بازرگانی` / `Commerce & Retail`
  - `آژانس‌ها و خدماتی` / `Agencies & Services`
  - `شرکت‌های بین‌المللی` / `International Teams`

---

### Section 7: AI Copilot & Open MCP Developer Section (`#f5f5f7` Chapter)
- **Layout:** Split layout — left side explains RBAC-safe AI & MCP; right side shows a realistic conversational preview (e.g., *"Show overdue invoices this month"* or *"Create a quote for Pars Tech"*) plus MCP tool list.
- **Key Proof Points:**
  - **18 Real Workspace Tools** inside Brandyar AI Copilot (read analytics + create parties, deals, quotes, orders, tasks, expenses).
  - **Zero Permission Bypass:** AI Copilot enforces the exact same RBAC and 3-level (`own` / `department` / `all`) Row-Level Data Scope as the UI, and logs every action to the Audit Log.
  - **Native JSON-RPC MCP Server + Scoped API Keys + Webhooks:** Connect Claude Desktop, Cursor, n8n, or internal enterprise scripts cleanly.

---

### Section 8: Final CTA Banner + FAQ Accordion (`#ffffff` & `#000000` Closing)
- **Final CTA (FA):** `کسب‌وکار یکپارچه را همین امروز تجربه کنید.` — Buttons: `دانلود دسکتاپ رایگان` + `ورود به نسخه ابری`
- **Final CTA (EN):** `Run your entire business on one calm platform.` — Buttons: `Download Desktop Free` + `Start on Cloud`

---

## 3. Twelve Authentic FAQs (Bilingual FA & EN)

1. **FA:** آیا نسخه دسکتاپ واقعاً رایگان است و بدون اینترنت کار می‌کند؟
   **EN:** Is the Desktop Edition really free and 100% offline?
   - **FA Answer:** بله. نسخه **شروع (Start)** برندیار برای ویندوز، مک (Apple Silicon و Intel) و لینوکس با دیتابیس محلی بدون نیاز به اینترنت و بدون محدودیت زمانی برای **۱ کاربر فعال** کاملاً رایگان است. برای تیم‌های روی شبکه داخلی دفتر (LAN)، پلن **پرو (LAN)** با **۱۰ کاربر پایه** (قابل افزایش تا ۲۵ کاربر) در دسترس است. (نصب‌های قدیمی‌تر نسخه ۱.۰.۹ با ۲ یا ۳ کاربر فعال، ظرفیت قبلی خود را حفظ می‌کنند.)
   - **EN Answer:** Yes. Brandyar **Start** for Windows, macOS (Apple Silicon & Intel), and Linux runs locally with zero internet dependency and is free forever for **1 active user**. For Office LAN teams, **Pro (LAN)** starts with **10 base seats** (up to 25 seats). (Pre-existing v1.0.9 installs with 2–3 active users retain their grandfathered seats.)

2. **FA:** حالت شبکه داخلی دفتر (Office LAN) چطور کار می‌کند؟
   **EN:** How does Office LAN sharing work without internet?
   - **FA Answer:** روی یکی از سیستم‌های دفتر، لایسنس امضاشده **پرو (LAN)** (ماهانه یا سالانه) را فعال کرده و گزینه میزبان شبکه (Host) را روشن می‌کنید. برندیار یک آدرس شبکه داخلی در اختیار شما می‌گذارد تا همکاران (تا سقف لایسنس؛ ۱۰ کاربر پایه و قابل افزایش تا ۲۵ کاربر) بدون نیاز به اینترنت به همان دیتابیس وصل شوند.
   - **EN Answer:** Activate a signed **Pro (LAN)** license (monthly or annual) and enable Host Mode on one office computer. Brandyar serves a local network URL over your office Wi-Fi/Ethernet so teammates (10 base seats, expandable up to 25) connect in real time with zero internet required.

3. **FA:** آیا بعداً می‌توانم اطلاعات نسخه آفلاین را به نسخه ابری (یا برعکس) منتقل کنم؟
   **EN:** Can I migrate my Offline Desktop data to the Cloud later (or back to Offline)?
   - **FA Answer:** بله. ابزار مهاجرت دوطرفه (Cloud ↔ Offline Migration) به صورت بومی در تنظیمات برندیار وجود دارد و کل فضای کاری (مشتریان، سفارش‌ها، اسناد حسابداری، انبار و فایل‌ها) را بدون از دست رفتن اطلاعات منتقل می‌کند.
   - **EN Answer:** Yes. Brandyar includes a native bidirectional Workspace Snapshot migration engine so you can move cleanly from Offline Desktop to `my.brandyar.com`—or pull a full local backup back to Desktop anytime.

4. **FA:** آیا می‌توان دسترسی کارشناسان فروش و مدیران دپارتمان‌ها را از هم جدا کرد؟
   **EN:** Can sales reps and department managers be scoped to their own records or team?
   - **FA Answer:** بله. سیستم «محدوده مشاهده داده» (Row-Level Data Scope) در ۳ سطح روی سرور پیاده‌سازی شده است: «فقط خودش»، «دپارتمان خودش» (متصل به دپارتمان‌های منابع انسانی) و «کل سازمان». این محدودیت روی لیست‌ها، وظایف، جستجوی سراسری، خروجی اکسل، پروفایل مشتری و حتی دستیار هوش مصنوعی اعمال می‌شود.
   - **EN Answer:** Yes. Brandyar enforces 3-level server-side Row-Level Data Visibility Scope (`own`, `department`, or `all`) per role or individual user—isolating customer lists, deals, quotes, orders, tasks, CSV exports, global search, and AI Copilot results automatically.

5. **FA:** آیا برندیار حسابداری واقعی دارد یا فقط فاکتور صادر می‌کند؟
   **EN:** Does Brandyar have real double-entry accounting or just invoicing?
   - **FA Answer:** برندیار دارای هسته کامل حسابداری دوبل است؛ شامل کدینگ حساب‌ها، دفتر کل، اسناد خودکار تراز (بدهکار = بستانکار)، خزانه‌داری (بانک، صندوق، کارت‌خوان و تنخواه)، مدیریت چک‌های دریافتی و پرداختی، فاکتور خرید، هزینه‌ها و گزارش‌های سود و زیان و ترازنامه.
   - **EN Answer:** Brandyar includes a full double-entry accounting core: Chart of Accounts, immutable balanced General Ledger (`Debit = Credit`), Treasury (Bank/Cash/POS/Petty Cash), Check Portfolio, Vendor Bills, Expenses, Profit & Loss, and Balance Sheet.

6. **FA:** وضعیت پشتیبانی از سامانه مودیان و استانداردهای مالیاتی بین‌المللی چگونه است؟
   **EN:** How does Brandyar handle Iran Moadian and international e-invoicing?
   - **FA Answer:** در بخش مالیات و انطباق، تولید شناسه ۲۲ رقمی استاندارد سامانه مودیان (با الگوریتم رسمی Verhoeff) و پیگیری وضعیت ارسال فاکتور الکترونیک، به همراه خروجی رسمی `PEPPOL BIS 3.0 UBL 2.1 XML` برای اروپا و کد QR استاندارد `ZATCA` عربستان پیاده‌سازی شده است.
   - **EN Answer:** Brandyar includes dedicated server-side compliance generators: official 22-character Iran Moadian TaxID computation (Verhoeff check-digit algorithm), EU `PEPPOL BIS 3.0 UBL 2.1 XML`, EU Reverse Charge, and Saudi `ZATCA TLV Base64 QR`.

7. **FA:** اگر به همه ۱۴ ماژول نیاز نداشته باشم، رابط کاربری شلوغ نمی‌شود؟
   **EN:** Will the interface feel bloated if I don't need all 14 modules?
   - **FA Answer:** خیر. در زمان ساخت فضای کاری یکی از ۵ الگوی آماده (خدماتی، فروشگاهی، عملیاتی، کامل یا سفارشی) را انتخاب می‌کنید و هر زمان خواستید می‌توانید هر ماژول را از بخش «ماژول‌ها» روشن یا خاموش کنید.
   - **EN Answer:** Not at all. Choose one of 5 onboarding templates (`Service`, `Commerce`, `Operations`, `Full`, or `Custom`) and toggle any module on or off anytime without losing underlying data.

8. **FA:** فروشگاه آنلاین برندیار به وردپرس یا ووکامرس نیاز دارد؟
   **EN:** Does the Online Storefront require WordPress or WooCommerce?
   - **FA Answer:** خیر. فروشگاه‌ساز برندیار با ۵ قالب آماده، بلاک‌های محتوایی، وبلاگ، نظرات، سئو و اتصال دامنه اختصاصی به صورت بومی به انبار و فروش شما متصل است و هیچ افزونه واسطی لازم ندارد.
   - **EN Answer:** No. Brandyar's built-in Storefront Builder ships with 5 editorial themes, modular sections, blog, reviews, SEO, and custom domain support—reading live from Inventory and writing orders directly to Sales and Finance.

9. **FA:** سیستم پورسانت فروش در منابع انسانی چطور کار می‌کند؟
   **EN:** How does the HR sales commission engine work?
   - **FA Answer:** می‌توانید برای هر کارمند مدل حقوق ثابت، ثابت + پورسانت یا پورسانتی خالص تعریف کنید و پورسانت را به صورت درصد ثابت، پلکانی حاشیه‌ای (Marginal) یا پلکانی کل فروش (Non-Marginal) تنظیم کنید تا سیستم در پایان ماه به طور خودکار از روی فروش‌های تاییدشده فیش حقوقی صادر کند.
   - **EN Answer:** Configure `fixed`, `fixed_plus_commission`, or `commission_only` plans using `flat`, `marginal`, or `non_marginal` tiers. Brandyar computes earned payouts straight from confirmed sales orders and prints itemized payslips.

10. **FA:** دستیار هوش مصنوعی (AI Copilot) آیا امنیت اطلاعات را به خطر نمی‌اندازد؟
    **EN:** Can the AI Copilot bypass permissions or access restricted records?
    - **FA Answer:** خیر. تمام ۱۸ ابزار دستیار هوشمند دقیقاً تحت سطح دسترسی RBAC و محدوده داده سه‌سطحی (`own` / `department` / `all`) همان کاربر اجرا می‌شوند و هر عملیاتی که هوش مصنوعی انجام دهد در Audit Log ثبت می‌شود.
    - **EN Answer:** Never. All 18 AI Copilot tools enforce the logged-in user's exact RBAC permissions and 3-level Row-Level Data Scope (`own` / `department` / `all`), and every AI action is written to the workspace Audit Log.

11. **FA:** آیا امکان اتصال برندیار به ابزارهای بیرونی و ایجنت‌های هوش مصنوعی وجود دارد؟
    **EN:** Can we integrate Brandyar with external tools or AI agents?
    - **FA Answer:** بله. برندیار دارای کلیدهای API با دسترسی محدود (Scoped API Keys)، قوانین Webhook در موتور اتوماسیون و سرور بومی **MCP (Model Context Protocol)** با ۶ ابزار عملیاتی برای اتصال به Claude، Cursor و سرویس‌های سازمانی است.
    - **EN Answer:** Yes. Brandyar provides Scoped API Keys, Automation Webhooks, and a native **JSON-RPC MCP Server** with 6 live tools so external agents and automation tools like n8n or Claude Desktop connect securely.

12. **FA:** هزینه اشتراک‌ها چگونه محاسبه می‌شود و چه درگاه‌هایی پشتیبانی می‌شود؟
    **EN:** How is pricing calculated and which payment gateways are supported?
    - **FA Answer:** سه پلن شفاف داریم: **شروع (Start)** (۱ کاربر محلی رایگان)، **پرو (LAN)** (۱۰ کاربر پایه، ماهانه ۲۹ دلار / ۱٬۴۹۰٬۰۰۰ تومان، تا ۲۵ کاربر) و **کلود** (۱۰ کاربر پایه، ماهانه ۴۹ دلار / ۲٬۴۹۰٬۰۰۰ تومان، تا ۵۰۰ کاربر). در پرداخت سالانه ۲ ماه رایگان محاسبه می‌شود و در بخش سازمانی زیر کارت‌ها می‌توانید قیمت ۱۰ کاربر به بالا را لحظه‌ای ببینید. برای **استقرار اختصاصی (Self-Hosted)** قیمت توافقی است. پرداخت با زیبال (تومان/شتاب)، استرایپ و پی‌پال (USD/EUR/GBP/AED) پشتیبانی می‌شود.
    - **EN Answer:** We offer 3 transparent tiers: **Start** (1 local user free), **Pro (LAN)** (10 base seats, $29/mo, up to 25 seats), and **Cloud** (10 base seats, $49/mo, up to 500 seats). Annual billing saves 2 months free, and the horizontal Enterprise calculator prices 10+ seats live. **Self-Hosted** deployment is custom-quoted (Contact Us). Pay via Zibal (IRT), Stripe, or PayPal (USD/EUR/GBP/AED).

13. **FA:** آیا برندیار برای پیگیری مشتریان و کارهای روزمره تقویم و کارتابل وظایف دارد؟
    **EN:** Does Brandyar include a central tasks hub and calendar for customer follow-ups?
    - **FA Answer:** بله. بخش «وظایف» تمام کارهای روزمره، پیگیری مشتریان، معاملات، قراردادها، فاکتورها و وظایف پروژه‌ها را در سه نمای لیست، کانبان و تقویم (شمسی یا میلادی با تفکیک رنگی انواع کارها) یکپارچه می‌کند. همچنین تب «سپرده‌شده توسط من» پیگیری کارهای واگذارشده به همکاران را شفاف نگه می‌دارد و تغییرات همه کاربران به‌صورت زنده بدون نیاز به رفرش صفحه نمایش داده می‌شود.
    - **EN Answer:** Yes. The central Tasks hub unifies daily to-dos, customer & deal follow-ups, contracts, invoices, and project deliverables across List, Kanban, and a color-coded Jalali/Gregorian Calendar—complete with "Delegated by Me" tracking, one-step "Complete & Schedule Next Follow-up", and real-time multi-user sync.
