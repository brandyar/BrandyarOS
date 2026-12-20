# 03 — Complete Modules & Features Deep Dive (100% Verified)

> **Role of this document:** Exhaustive, accurate functional inventory of every real module, sub-tab, and capability inside Brandyar. Use this document to build the **Features Mega-Menu**, **Interactive Bento Grid**, and individual **Module Detail Pages** (`/features/crm`, `/features/finance`, etc.).

---

## Architecture Note: Modular Toggle System
Brandyar includes **14 core workspace modules** (plus Overview, Settings, and Platform Admin). Every workspace can enable or disable modules from the **Modules** hub (`ModulesView`) without losing underlying data—so a 5-person design agency only sees CRM, Projects, Contracts, and Finance, while a retail wholesaler enables Inventory, Sales, Storefront, and HR too.

---

## Module 1: Executive Overview (`overview`)
- **Persian Name:** نمای کلی / داشبورد مدیریت
- **Purpose:** Calm, real-time executive pulse of the entire company on one screen.
- **Real Capabilities:**
  - Live KPI cards: Total Revenue, Pending Receivables, Active Deals Pipeline Value, Low-Stock Alerts, Active Projects & Overdue Tasks.
  - Real-time cashflow & revenue performance summaries formatted in the workspace's active display currency (`IRT`, `USD`, `EUR`, etc.) and calendar (`Jalali` or `Gregorian`).
  - **Calm Personal Today Strip:** Displays only the logged-in user's own due/overdue tasks & follow-ups alongside urgent checks and receivables—keeping delegated team tasks out of personal clutter.
  - **Data-Scope Aware:** Automatically scopes executive/sales metrics according to the user's 3-level visibility (`own`, `department`, or `all`).

---

## Core Hub: Central Tasks, Follow-ups & Calendar (`tasks`)
- **Persian Name:** وظایف (کارتابل مرکزی، پیگیری‌ها و تقویم)
- **Sub-tabs:** `List` (لیست و اولویت‌بندی زمانی) | `Kanban` (بورد کانبان) | `Calendar` (تقویم هوشمند)
- **Real Capabilities:**
  - **One Unified Hub Across the Entire Business:** Consolidates standalone daily tasks, CRM customer & deal follow-ups, contract deliverables, invoice/order follow-ups, and project tasks into a single calm workspace.
  - **Direct Contextual Creation & Searchable Record Linking:** Create linked tasks directly from a Customer Profile, Deal card, Contract row, Invoice row, or Sales Order—or link any record from the central Tasks modal using fast searchable pickers.
  - **Complete & Schedule Next Follow-up Loop:** Completing a call, meeting, or customer follow-up records an outcome note (automatically logged to the Customer's timeline) and optionally schedules the next follow-up date in one step.
  - **Color-Coded Active Calendar & Full Detail Inspector:** Displays the workspace's active calendar (`Jalali` or `Gregorian`) with clear color-coding + legend by task type (`Task`, `Follow-up`, `Call`, `Meeting`, `Message`) and status (`Overdue`, `Done`). Clicking any task on the calendar highlights it in the side agenda panel with full description text, outcome notes, assignee/department, creator, linked record shortcut, and quick actions.
  - **Delegation & Team Scope Views:** Cleanly separates **My Tasks (`کارهای من`)** from **Delegated by Me (`سپرده‌شده توسط من`)**, plus **My Department (`دپارتمان من`)** or **All Organization (`کل سازمان`)** with a Department filter—ensuring creators always see tasks they assigned to teammates while protecting tasks from unauthorized deletion.

---

## Module 2: CRM & Customer 360 (`crm`)
- **Persian Name:** مدیریت مشتریان و فرصت‌ها (CRM)
- **Sub-tabs:** `Pipeline` (قیف فروش کانبان) | `Parties` (مخاطبین و شرکت‌ها — مشتریان، تامین‌کنندگان و سرنخ‌ها)
- **Real Capabilities:**
  - **Unified Party Directory & Editable Customer Value:** Manage Customers, Leads, Vendors/Suppliers, and Hybrid Parties in one deduplicated ledger with company details, tax IDs, tags, multiple phone numbers/addresses, and support for both **automatic invoice-calculated LTV** and **editable manual baseline customer value**.
  - **360° Party Profile Drawer (`PartyProfileDrawer`):** Click any customer to inspect their complete history in a slide-over drawer—contact info, assigned owner, **dedicated Follow-up Tasks tab**, activity timeline, internal notes, deals, quotes, sales orders, invoices, payments, contracts, projects, and linked files.
  - **Interactive Kanban Sales Pipeline:** Drag-and-drop deals across stages (`Lead` → `Qualified` → `Proposal` → `Negotiation` → `Won` / `Lost`), weighted pipeline value, expected close dates, live next-follow-up pills on deal cards, and instant **One-Click Deal → Quote** or **Deal → Sales Order** conversion with clear feedback and navigation.
  - **Duplicate Detection & Merge:** Smart duplicate scanning and safe merge tool that consolidates duplicate party records without breaking invoices, orders, or linked tasks.
  - **Record Ownership & 3-Level Row-Level Isolation:** Every party and deal tracks `owner_user_id`. Users with `own` scope see only their own records, `department` users collaborate within their HR department, and `all` managers oversee the entire organization with rep & department filtering.
  - **CSV Import & Export** for rapid onboarding from Excel.

---

## Module 3: Hybrid Sales & Orders (`sales`)
- **Persian Name:** فروش و سفارش‌ها
- **Sub-tabs:** `Orders` (سفارش‌های فروش) | `Quotes` (پیش‌فاکتورها) | `Returns` (مرجوعی و لغو)
- **Real Capabilities:**
  - **Hybrid Line Items:** A single Sales Order can combine **physical stocked products**, **service items**, and **custom ad-hoc items**, each with unit prices, discounts, and regional tax rates.
  - **Transactional Order Confirmation Cascade:** Confirming an order runs one atomic server-side transaction:
    1. Deducts/reserves stock from the selected Warehouse (for physical goods).
    2. Optionally creates a linked **Project** (for service deliverables).
    3. Generates an official **Invoice** linked to the customer.
    4. Posts balanced **Double-Entry Journal Entries** in the General Ledger (Sales Revenue, Tax Payable, COGS, Inventory Asset, Accounts Receivable).
  - **Order Cancellation & Sales Returns:** Reverses stock back into the warehouse, issues linked Credit Notes, and posts balancing accounting reversals automatically.
  - **Quote-to-Order Pipeline:** Convert approved Quotes (from internal team or Customer Portal) directly into confirmed Sales Orders with one click.
  - **Record Owner Filtering:** Tracks responsible sales rep (`owner_user_id`) for both data isolation and automated HR commission calculations.

---

## Module 4: Finance, Treasury, Checks & Double-Entry Accounting (`finance`)
- **Persian Name:** مالی، خزانه‌داری و حسابداری دوبل
- **All 12 Live Sub-tabs:**
  1. **`Invoices` (فاکتورهای فروش):** Issue invoices from Sales Orders **or create direct manual/ad-hoc invoices without pre-entering catalog products**, attach follow-up tasks directly from any invoice row, print (`InvoicePrintModal` with RTL/LTR professional layout), email, attach online payment links (Zibal/Stripe/PayPal), record partial or full payments, and track overdue balances.
  2. **`Treasury` (خزانه‌داری و حساب‌ها):** Manage **Bank Accounts (`bank`)**, **Cash Registers (`cash`)**, **POS Terminals (`pos`)**, and **Petty Cash (`petty_cash`)**. Record Inflows, Outflows, and Inter-Account Transfers with real-time balances and ledger synchronization.
  3. **`Checks` (مدیریت چک‌ها / صیادی):** Full lifecycle tracking for **Receivable (`receivable`)** and **Payable (`payable`)** checks across all 6 statuses: `registered` (ثبت‌شده), `in_bank` (در جریان وصول), `cleared` (پاس‌شده), `bounced` (برگشتی), `endorsed` (خرج‌شده), and `cancelled` (ابطال‌شده)—with Sayadi ID, due date alerts, and automatic treasury & journal posting on clearance.
  4. **`Tax Compliance` (مالیات و فاکتور الکترونیک):** Configure tax profiles and generate compliance-ready electronic invoices:
     - **Iran Moadian (`ir_moadian`):** Official **22-character TaxID generator using the Verhoeff Check-Digit Algorithm**, memory ID mapping, and structured submission lifecycle (`draft`, `ready`, `submitted`, `accepted`, `rejected`).
     - **Global UBL / EU PEPPOL (`global_ubl`):** Generates valid **PEPPOL BIS Billing 3.0 UBL 2.1 XML**.
     - **Saudi ZATCA:** Generates **ZATCA TLV Base64 QR code** payloads and XML structure.
     - **EU Reverse Charge & VAT ID** handling.
  5. **`Quotes` (پیش‌فاکتورها):** Unified access to sales quotations and conversion status.
  6. **`Credit Notes` (برگشت از فروش / بستانکارنامه):** Issue formal credit notes linked to original invoices with automatic AR & tax reversal.
  7. **`Recurring` (فاکتورهای دوره‌ای):** Automated subscription/retainer billing schedules (monthly, quarterly, annual).
  8. **`Expenses` (هزینه‌های عملیاتی):** Categorized expense logging tied to treasury accounts and expense ledger codes.
  9. **`Vendor Bills` (فاکتورهای خرید و تامین‌کنندگان):** Accounts Payable (AP) tracking, linked directly to Purchase Orders, with partial/full supplier payments.
  10. **`Chart of Accounts` (کدینگ حساب‌ها):** Full hierarchical double-entry Chart of Accounts (Assets, Liabilities, Equity, Revenue, Expenses) pre-seeded and customizable.
  11. **`Statements` (گزارش‌های مالی):** Live **Profit & Loss (Income Statement)**, **Balance Sheet**, **Trial Balance**, and **Cash Flow** summaries—always guaranteed balanced (`Total Debits = Total Credits`).
  12. **`General Ledger` (دفتر کل و اسناد حسابداری):** Complete immutable journal entry viewer, manual balanced journal entry creator, and multi-currency **FX Gain/Loss** tracking.

---

## Module 5: Inventory, Multi-Warehouse & Procurement (`inventory`)
- **Persian Name:** انبارداری، کالاها و تدارکات
- **Sub-tabs:** `Catalog` (فهرست کالا و خدمات) | `Warehouses` (انبارها و انتقال موجودی) | `Procurement` (سفارش خرید از تامین‌کننده) | `Movements` (کاردکس و گردش انبار)
- **Real Capabilities:**
  - **Product & Service Catalog:** Manage physical goods, services, SKUs, categories, product variants (size/color/spec), cost price, selling price, reorder thresholds, and images.
  - **Multi-Warehouse Management:** Track real-time stock quantities across multiple physical locations (e.g., Central Warehouse, Storefront Shop, Regional Depot) with **Inter-Warehouse Stock Transfers** and stock adjustments.
  - **Stock Movement Ledger (Kardex):** Full audit trail of every inbound purchase, sales deduction, return restock, transfer, and manual adjustment.
  - **Low-Stock Alerts:** Automatic warnings on dashboard and triggerable via Automation Engine (`stock.low`).
  - **Procurement & Purchase Orders (PO):** Create Purchase Orders to vendors, receive partial or full deliveries directly into target warehouses, and convert received POs into **Vendor Bills** in Finance automatically.

---

## Module 6: Projects & Timesheets (`projects`)
- **Persian Name:** پروژه‌ها و زمان‌سنجی
- **Sub-tabs:** `Board` (بورد کانبان) | `List` (نمای لیست) | `Timeline` (تایم‌لاین و زمان‌بندی) | `Timesheets` (ثبت ساعت کاری)
- **Real Capabilities:**
  - **Client-Linked Delivery:** Projects link directly to CRM Parties, Sales Orders, and Contracts—automatically spawned when service orders are confirmed.
  - **Multi-View Task Execution:** Switch seamlessly between **Kanban Board**, **List View**, and **Timeline View** with priorities, assignees, due dates, checklists, and progress tracking.
  - **Time Tracking & Billable Hours:** Team members log hours per task/project, distinguish billable vs. non-billable time, and track budget vs. actual hours.
  - **Customer Portal Visibility:** Share clean, client-safe project progress directly in the Customer Portal.

---

## Module 7: Contracts & Milestone Billing (`contracts`)
- **Persian Name:** قراردادها و تعهدات
- **Real Capabilities:**
  - Manage client and vendor contracts across full lifecycle statuses: `draft`, `sent`, `active`, `expiring`, `expired`, `terminated`.
  - Supports flexible billing cycles: `one_time`, `monthly`, `quarterly`, `annual`.
  - **Structured Payment Milestones & Linked Follow-ups:** Define milestone deliverables and amounts inside each contract, attach signed contract files from the File Vault, link directly to an active Project, schedule follow-up tasks straight from any contract row, and **generate an Invoice from any Milestone in one click**.
  - Automatic expiring-contract visibility so renewals never slip through the cracks.

---

## Module 8: HR, Team Roles & Sales Commission Payroll (`hr`)
- **Persian Name:** منابع انسانی، نقش‌ها و حقوق و پورسانت
- **Sub-tabs:** `Employees` (پرسنل) | `Departments` (دپارتمان‌ها) | `Compensation & Payroll` (مدل حقوق و فیش حقوقی) | `Leaves` (مرخصی‌ها) | `Advances` (مساعده‌ها) | `Roles & Permissions` (نقش‌ها و سطح دسترسی)
- **Real Capabilities:**
  - **Employee Directory & Departments:** Track employee profiles, status (`active`, `on_leave`, `inactive`), departments, job titles, start dates, and linked workspace user accounts.
  - **Sophisticated Compensation & Sales Commission Engine:**
    - Supports 3 compensation models: **`fixed`** (حقوق ثابت), **`fixed_plus_commission`** (ثابت + پورسانت فروش), and **`commission_only`** (پورسانتی خالص).
    - Supports 3 real commission calculation modes: **`flat`** (درصد ثابت), **`marginal`** (پلکانی حاشیه‌ای — پله‌به‌پله), and **`non_marginal`** (پلکانی کل فروش پس از رسیدن به هدف).
    - Automatically calculates commission payouts directly from confirmed sales orders attributed to the rep, with transparent tier-by-tier breakdown!
  - **Payroll Runs & Printable Payslips (`PayslipPrintModal`):** Generate monthly payslips factoring in base salary, earned commissions, deductions, bonuses, and approved salary advances—with print-ready bilingual payslips and accounting integration.
  - **Leave Management:** Request and approve `annual` (استحقاقی), `sick` (استعلاجی), `remote` (دورکاری), and `unpaid` (بدون حقوق) leaves in daily or hourly units.
  - **Salary Advances:** Track employee cash advances and automatically deduct them during payroll.
  - **Custom Workspace Roles & 3-Level Row-Level Data Scope:** Create unlimited custom roles, toggle granular permissions per module (`read` / `write` / `delete`), and assign **3-Level Data Visibility Scope (`all` / `department` / `own`)** at both Role level and individual Member override level—linked natively to HR Departments and Department Managers.

---

## Module 9: Website Builder, Online Storefront & Customer Portal (`website`)
- **Persian Name:** وب‌سایت، فروشگاه آنلاین و پورتال مشتری
- **Sub-tabs:** `Design & Themes` (طراحی و قالب‌ها) | `Catalog Sync` (محصولات فروشگاه) | `Blog` (وبلاگ و محتوا) | `Reviews` (نظرات مشتریان) | `SEO & Domains` (سئو و دامنه اختصاصی)
- **Real Capabilities:**
  - **5 Built-In Editorial Storefront Themes:**
    1. **Minimal Studio (`minimal_apple`)** — Ultra-clean gallery aesthetic with crisp light typography.
    2. **Editorial Retail (`modern_retail`)** — Contemporary high-conversion retail layout.
    3. **B2B Supply Catalog (`b2b_catalog`)** — Structured SKU-dense wholesale & B2B ordering layout.
    4. **Luxury Atelier Dark (`luxury_atelier`)** — High-contrast dark obsidian showcase for premium brands.
    5. **Artisan & Organic (`organic_artisan`)** — Warm, tactile editorial aesthetic for craft & lifestyle brands.
  - **Modular Page Section Builder:** Toggle, reorder, and customize sections (`hero`, `categories`, `featured_products`, `promo_strip`, `trust_badges`, `testimonials`, etc.) with live preview—no coding needed.
  - **Zero-Plugin Live Inventory Sync:** Products marked visible in Inventory automatically appear in the storefront with live stock availability; checkout orders create real Brandyar Sales Orders and update stock instantly.
  - **Built-in Blog, Customer Reviews & Technical SEO:** Publish SEO-friendly articles, moderate verified product reviews, customize meta titles/descriptions/OpenGraph tags, auto-generated sitemaps, and bind **Custom Domains**.
  - **Public Customer Portal:** Give every customer a secure link where they can inspect Quotes (and approve them), track Orders, view Project milestones, and download/pay Invoices online.

---

## Module 10: Marketing & Lead Capture (`marketing`)
- **Persian Name:** بازاریابی و جذب سرنخ
- **Real Capabilities:**
  - **Campaign Management:** Track marketing campaigns, budgets, channels, and ROI linked to leads and won deals.
  - **Public Lead Capture Forms:** Create custom hosted/embeddable lead forms with unique slugs (`POST /api/public/lead-forms/:slug`). Submissions automatically create CRM Leads/Parties, fire the `lead.captured` automation event, and optionally route to a designated sales rep.

---

## Module 11: Workflow Automation Engine (`automation`)
- **Persian Name:** اتوماسیون هوشمند فرآیندها
- **Sub-tabs:** `Rules` (قوانین اتوماسیون) | `Run History` (تاریخچه اجرا)
- **Real Capabilities:**
  - **Real Event Triggers:**
    - `order.confirmed` (تایید سفارش فروش)
    - `deal.won` (برنده شدن فرصت فروش)
    - `invoice.paid` (پرداخت شدن فاکتور)
    - `stock.low` (رسیدن موجودی به نقطه سفارش)
    - `lead.captured` (ثبت سرنخ جدید از فرم وب)
  - **Real Automated Actions:**
    - `create_notification` (ارسال اعلان داخلی هدفمند به تیم)
    - `create_task` (ایجاد خودکار تسک در پروژه یا ماژول هدف)
    - `webhook` (ارسال HTTP Webhook به سرویس‌های بیرونی مانند n8n، Zapier، پیامک یا CRM خارجی)
  - Includes built-in preconfigured rules, toggle switches, one-click **Test Run**, and full execution logs.

---

## Module 12: File Vault (`files`)
- **Persian Name:** آرشیو و مدیریت فایل‌ها
- **Real Capabilities:**
  - Centralized workspace media & document repository supporting local disk or S3-compatible object storage (`storageDriver`).
  - Link uploaded PDFs, signed contracts, receipts, and product media directly to Customers, Contracts, Projects, and Catalog Items.

---

## Module 13: AI Copilot & Open MCP / API Platform (`agent` & `mcp`)
- **Persian Name:** دستیار هوشمند (AI Copilot) و اتصال MCP / API
- **Real Capabilities:**
  - **Built-In AI Copilot (18 Audited, RBAC-Enforced Tools):**
    - *Read & Analytics Tools (10):* `get_workspace_overview`, `search_workspace`, `list_parties`, `list_deals`, `list_sales_orders`, `list_inventory_items`, `list_projects_and_tasks`, `get_finance_summary`, `get_treasury_overview`, `list_contracts`.
    - *Action Tools (8):* `create_party`, `create_deal`, `add_party_note`, `create_project_task`, `create_quote`, `create_expense`, `create_sales_order`, `navigate_workspace`.
    - Strictly enforces the logged-in user's RBAC permissions and **3-Level Row-Level Data Scope (`own` / `department` / `all`)** — an AI prompt can never bypass permissions! Every AI action is written to the workspace Audit Log.
  - **Native JSON-RPC MCP Server (Model Context Protocol):**
    - Allows external AI assistants (Claude Desktop, Cursor, custom enterprise agents) to connect safely via **Scoped API Keys** and invoke 6 live tools: `crm_list_deals`, `crm_create_party`, `sales_create_order`, `projects_list_tasks`, `finance_summary`, and `workspace_search`.

---

## Module 14: Settings, Platform Admin & Translation Studio (`settings` & `platform`)
- **Persian Name:** تنظیمات سازمان، مدیریت پلتفرم و استودیو ترجمه
- **Real Capabilities:**
  - **Workspace Settings:** Company branding & logo, Country/Tax profile, Display Currency & Live FX rates, Calendar (`Jalali` / `Gregorian`), Language (`FA` / `EN`), Team Invitations & Data Scope, Scoped API Keys, Audit Logs, Billing & Seat Subscription, and Desktop LAN / Migration controls.
  - **Platform Administration (Enterprise / SaaS Operators):** Multi-workspace management, Plan & Payment Gateway management (`Zibal`, `Stripe`, `PayPal`), Custom SMTP Email templates & testing, and a live **Translation Studio** (`PlatformLanguagesTab`) to customize UI wording or add new languages without touching code.
