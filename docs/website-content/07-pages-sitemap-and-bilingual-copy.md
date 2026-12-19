# 07 — Website Sitemap, Page Blueprints & Ready-to-Publish Bilingual Copy

> **Role of this document:** Gives the website builder a complete route map, section-by-section wireframe blueprint, ready-to-use **Persian (`FA`)** and **English (`EN`)** copywriting, and 12 authentic FAQs rooted strictly in Brandyar's real capabilities.

---

## 1. Recommended Website Sitemap (Bilingual Routes: `/fa/*` & `/en/*` or Language Toggle)

| Page / Route | Purpose | Key Dynamic / Interactive Elements |
| :--- | :--- | :--- |
| **`/` (Home)** | Complete Apple-editorial product story & conversion hub | Interactive Module Explorer, Connected Flow Diagram, Deployment Switcher, Audience Tabs, Live Desktop Download CTA |
| **`/features` + `/features/[slug]`** | Deep-dive pages for core pillar groups: `crm-sales`, `finance-accounting`, `inventory-procurement`, `projects-contracts`, `hr-payroll`, `storefront-portal`, `ai-automation` | Tabbed UI previews, feature checklists, real workflow diagrams |
| **`/download`** | Official Desktop Download Center | Live fetch from `https://dl.brandyar.com/latest.json`, OS auto-detection, 4 platform cards, changelog notes, Office LAN setup overview |
| **`/pricing`** | Transparent Plans & Interactive Seat Calculator | Live fetch from `https://my.brandyar.com/api/public/billing/plans`, Currency toggle (`IRT`/`USD`/`EUR`), Monthly/Annual toggle, Team Seat slider (`1–500`), Full comparison matrix |
| **`/security` (or `/enterprise`)** | Governance, Row-Level Data Scope, Tax Compliance & Self-Hosting | Data Scope (`all`/`own`) visual explainer, E-Invoicing compliance strip (Moadian / PEPPOL / ZATCA), Enterprise Demo Form |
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
  - **Trust Micro-Strip (4 subtle facts, no fake logos):** `۳ کاربر رایگان در دسکتاپ و LAN` · `حسابداری دوبل واقعی` · `پشتیبانی مودیان، PEPPOL و ZATCA` · `انتقال آزاد بین ابر و آفلاین`
- **English Copy:**
  - **Eyebrow:** `Unified Business Operating System`
  - **H1:** `CRM, inventory, double-entry accounting, and storefront. Finally one calm system.`
  - **Subhead:** `Replace scattered apps and manual spreadsheets. Run Brandyar free and offline on Desktop or Office LAN, or scale effortlessly to Cloud and Self-Hosted—with zero lock-in.`
  - **Primary CTA:** `Download Free Desktop` → `/download`
  - **Secondary CTA:** `Launch Cloud Workspace` → `https://my.brandyar.com`
  - **Trust Micro-Strip:** `Free up to 3 seats on Desktop & LAN` · `Balanced Double-Entry Ledger` · `PEPPOL, ZATCA & Moadian Ready` · `Zero Cloud Lock-In`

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
  1. **CRM & Row-Level Sales Governance** (`CRM و تفکیک مشتریان کارشناسان`): Kanban pipeline, 360° customer drawer, duplicate merge, and strict server-side `own` vs `all` sales visibility so reps only see their own accounts.
  2. **Finance, Treasury, Checks & Double-Entry** (`مالی، خزانه‌داری، چک‌ها و حسابداری دوبل`): 12 finance modules including Bank/Cash/POS accounts, Sayadi check lifecycle, vendor bills, recurring invoices, P&L, Balance Sheet, and multi-currency FX gain/loss.
  3. **Multi-Warehouse Inventory & Procurement** (`انبارداری چندانباره و تدارکات`): SKUs, variants, inter-warehouse transfers, stock Kardex, low-stock alerts, and Purchase Orders → Vendor Bills.
  4. **Projects, Timesheets & Milestone Contracts** (`پروژه‌ها، تایم‌شیت و قراردادها`): Kanban/List/Timeline views, billable hours, and contract milestones that convert into invoices in one click.
  5. **Storefront Builder & Customer Portal** (`فروشگاه آنلاین و پورتال مشتری`): 5 Apple-inspired themes, drag-free modular sections, live inventory sync, blog, SEO, custom domains, and client quote/invoice portal.
  6. **HR, Commission Payroll, Automation & AI Copilot** (`منابع انسانی، اتوماسیون و دستیار هوشمند`): Marginal/flat commission tiers, printable payslips, 5-event automation & webhooks, 18-tool RBAC AI Copilot, and MCP Server.

---

### Section 4: Triple Deployment — Dark Cinema Chapter (`#000000` Obsidian Surface)
- **Layout:** High-contrast Apple-style dark section with Graphite (`#272729`) cards and `#2997ff` links. Visually showcases the **Desktop Offline + Office LAN** architecture and **Cloud ↔ Offline Migration**.
- **Persian Copy:**
  - **H2:** `اطلاعات شما، زیرساخت شما. هیچ قفلی در کار نیست.`
  - **Subtitle:** `آفلاین روی دسکتاپ، اشتراکی روی شبکه داخلی دفتر (LAN)، ابری روی my.brandyar.com یا نصب اختصاصی روی سرور خودتان — همه با یک هسته واحد.`
  - **3 Cards:**
    - `دسکتاپ آفلاین + شبکه دفتر (رایگان)` — دیتابیس PostgreSQL داخلی (PGlite) بدون نیاز به اینترنت. اشتراک‌گذاری هم‌زمان روی وای‌فای دفتر تا ۳ کاربر.
    - `ابر حرفه‌ای (Pro Cloud)` — آماده در ۳۰ ثانیه با فروشگاه آنلاین، پورتال مشتری، لینک پرداخت، دستیار هوشمند و تا ۵۰ کاربر.
    - `سازمانی و نصب اختصاصی (Enterprise)` — اجرا روی سرور یا Docker خودتان تا ۵۰۰ کاربر، با کلیدهای API، سرور MCP و استودیو ترجمه.
- **English Copy:**
  - **H2:** `Your data. Your deployment. Zero lock-in.`
  - **Subtitle:** `Run offline on Desktop, collaborate over Office LAN, launch in the Cloud, or self-host on your own PostgreSQL infrastructure—and move snapshots between them freely.`
  - **3 Cards:**
    - `Desktop Offline + Office LAN (Free)` — Embedded PostgreSQL (PGlite) with zero internet needed. Host over office Wi-Fi for up to 3 teammates free forever.
    - `Pro Cloud (my.brandyar.com)` — Instant cloud workspace unlocking Storefront, Customer Portal, payment links, AI Copilot, and up to 50 seats.
    - `Enterprise & Self-Hosted` — Deploy on dedicated cloud or your own Docker/Linux server for up to 500 seats with MCP, Scoped API Keys, and full governance.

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
  - **Zero Permission Bypass:** AI Copilot enforces the exact same RBAC and `own`/`all` Row-Level Data Scope as the UI, and logs every action to the Audit Log.
  - **Native JSON-RPC MCP Server + Scoped API Keys + Webhooks:** Connect Claude Desktop, Cursor, n8n, or internal enterprise scripts cleanly.

---

### Section 8: Final CTA Banner + FAQ Accordion (`#ffffff` & `#000000` Closing)
- **Final CTA (FA):** `کسب‌وکار یکپارچه را همین امروز تجربه کنید.` — Buttons: `دانلود دسکتاپ رایگان` + `ورود به نسخه ابری`
- **Final CTA (EN):** `Run your entire business on one calm platform.` — Buttons: `Download Desktop Free` + `Start on Cloud`

---

## 3. Twelve Authentic FAQs (Bilingual FA & EN)

1. **FA:** آیا نسخه دسکتاپ واقعاً رایگان است و بدون اینترنت کار می‌کند؟
   **EN:** Is the Desktop Edition really free and 100% offline?
   - **FA Answer:** بله. نسخه دسکتاپ برندیار برای ویندوز، مک (Apple Silicon و Intel) و لینوکس با دیتابیس داخلی PostgreSQL (PGlite) بدون نیاز به اینترنت و بدون محدودیت زمانی تا ۳ کاربر (از جمله روی شبکه داخلی دفتر LAN) کاملاً رایگان است.
   - **EN Answer:** Yes. Brandyar Desktop for Windows, macOS (Apple Silicon & Intel), and Linux runs on an embedded local PostgreSQL engine (PGlite) completely offline and free forever for up to 3 seats, including Office LAN collaboration.

2. **FA:** حالت شبکه داخلی دفتر (Office LAN) چطور کار می‌کند؟
   **EN:** How does Office LAN sharing work without internet?
   - **FA Answer:** روی یکی از سیستم‌های دفتر گزینه میزبان شبکه (Host) را فعال می‌کنید. برندیار یک آدرس شبکه داخلی (مثلاً روی وای‌فای یا کابل شبکه دفتر) در اختیار شما می‌گذارد تا تا ۲ همکار دیگر هم‌زمان از طریق اپ دسکتاپ یا مرورگر به همان دیتابیس وصل شوند—بدون نیاز به اینترنت.
   - **EN Answer:** Enable Host Mode on one office computer. Brandyar serves a local network URL over your office Wi-Fi/Ethernet so up to 2 additional teammates can connect from their desktop app or browser in real time with zero internet required.

3. **FA:** آیا بعداً می‌توانم اطلاعات نسخه آفلاین را به نسخه ابری (یا برعکس) منتقل کنم؟
   **EN:** Can I migrate my Offline Desktop data to the Cloud later (or back to Offline)?
   - **FA Answer:** بله. ابزار مهاجرت دوطرفه (Cloud ↔ Offline Migration) به صورت بومی در تنظیمات برندیار وجود دارد و کل فضای کاری (مشتریان، سفارش‌ها، اسناد حسابداری، انبار و فایل‌ها) را بدون از دست رفتن اطلاعات منتقل می‌کند.
   - **EN Answer:** Yes. Brandyar includes a native bidirectional Workspace Snapshot migration engine so you can move cleanly from Offline Desktop to `my.brandyar.com`—or pull a full local backup back to Desktop anytime.

4. **FA:** آیا کارشناسان فروش می‌توانند فقط مشتری‌های خودشان را ببینند؟
   **EN:** Can sales reps be restricted to seeing only their own customers?
   - **FA Answer:** بله. سیستم «محدوده مشاهده داده» (Row-Level Data Scope) در سطح سرور پیاده‌سازی شده است. مدیر می‌تواند برای نقش یا هر عضو مشخص کند که «فقط اطلاعات خودش» را ببیند؛ در این حالت لیست‌ها، جستجوی سراسری، پروفایل مشتری، پیش‌فاکتورها، سفارش‌ها و حتی دستیار هوش مصنوعی فقط رکوردهای همان کارشناس را نشان می‌دهند.
   - **EN Answer:** Yes. Brandyar enforces server-side Record Ownership and Row-Level Data Visibility Scope (`all` vs `own`) per role or individual user—isolating customer lists, deals, quotes, orders, global search, and AI Copilot results automatically.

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
    - **FA Answer:** خیر. تمام ۱۸ ابزار دستیار هوشمند دقیقاً تحت سطح دسترسی RBAC و محدوده داده (`own` / `all`) همان کاربر اجرا می‌شوند و هر عملیاتی که هوش مصنوعی انجام دهد در Audit Log ثبت می‌شود.
    - **EN Answer:** Never. All 18 AI Copilot tools enforce the logged-in user's exact RBAC permissions and Row-Level Data Scope (`own` / `all`), and every AI action is written to the workspace Audit Log.

11. **FA:** آیا امکان اتصال برندیار به ابزارهای بیرونی و ایجنت‌های هوش مصنوعی وجود دارد؟
    **EN:** Can we integrate Brandyar with external tools or AI agents?
    - **FA Answer:** بله. برندیار دارای کلیدهای API با دسترسی محدود (Scoped API Keys)، قوانین Webhook در موتور اتوماسیون و سرور بومی **MCP (Model Context Protocol)** با ۶ ابزار عملیاتی برای اتصال به Claude، Cursor و سرویس‌های سازمانی است.
    - **EN Answer:** Yes. Brandyar provides Scoped API Keys, Automation Webhooks, and a native **JSON-RPC MCP Server** with 6 live tools so external agents and automation tools like n8n or Claude Desktop connect securely.

12. **FA:** هزینه اشتراک ابری چگونه محاسبه می‌شود و چه درگاه‌هایی پشتیبانی می‌شود؟
    **EN:** How is Cloud pricing calculated and which payment gateways are supported?
    - **FA Answer:** پلن ابری شامل یک قیمت پایه (با ۳ کاربر در Pro و ۱۰ کاربر در Enterprise) به‌علاوه هزینه شفاف برای هر کاربر اضافه است (در خرید سالانه ۲ ماه رایگان). پرداخت به تومان (زیبال/شتاب)، دلار و یورو (Stripe و PayPal) پشتیبانی می‌شود.
    - **EN Answer:** Cloud plans include a transparent base subscription (3 seats in Pro, 10 in Enterprise) plus a predictable per-seat add-on, with 2 months free on annual billing. Pay in IRT (Zibal), USD, or EUR (Stripe & PayPal).
