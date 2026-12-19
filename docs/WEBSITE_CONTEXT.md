# Brandyar (برنديار) — Complete Presentation Website Context & Specification

> **Purpose of this file:** Upload this file alongside `docs/DESIGN.md` and 4–5 real screenshots of Brandyar into a dedicated presentation website project (e.g., in AI Studio). Everything below is extracted directly from the production Brandyar codebase so the marketing website (`brandyar.com`) is 100% accurate, deeply authentic, and connected to live Brandyar endpoints.

---

## 1. Brand Identity & Core Positioning

- **Brand Name:** Brandyar | برنديار
- **Category:** Modular Business Operating System (سیستم‌عامل یکپارچه کسب‌وکار)
- **Cloud App URL:** `https://my.brandyar.com`
- **Desktop Download Server:** `https://dl.brandyar.com`
- **Core Promise (FA):** یک سیستم‌عامل یکپارچه برای مدیریت فروش، مشتریان، انبار، پروژه، قرارداد و حسابداری — روی ابر، دسکتاپ آفلاین یا شبکه داخلی دفتر شما.
- **Core Promise (EN):** One calm Business Operating System uniting CRM, Sales, Inventory, Projects, Contracts, HR, and Double-Entry Finance — running in the Cloud, Offline on Desktop, or over your Office LAN.
- **What makes Brandyar genuinely different from generic CRMs / ERPs:**
  1. **Hybrid Business DNA:** Built from day one for businesses that sell physical products, services/projects, or both together in a single order.
  2. **True Dual-Market Native Engine (Zero Fork):**
     - **Iran / MENA:** Native Persian (`RTL`), `Vazirmatn`, Jalali/Shamsi calendar, `IRT` / `IRR`, Iran VAT & Moadian/Shaparak-ready pack, Zibal payment gateway.
     - **Global:** Native English (`LTR`), Gregorian calendar, Multi-currency FX (`USD`, `EUR`, `GBP`, `AED`, etc.) with automatic FX gain/loss tracking, EU VAT & Reverse Charge, UAE TRN, KSA ZATCA, UBL/XRechnung E-Invoicing, Stripe & PayPal.
  3. **3 Freedom-of-Deployment Modes in One Product:**
     - **Desktop Offline & Office LAN (Free up to 3 seats):** Tauri native desktop app with embedded PostgreSQL (`PGlite`), works 100% offline with zero internet, plus one-click **Office LAN Host/Client** networking so a team shares one local database inside the office without data ever leaving their building.
     - **Pro Cloud (`my.brandyar.com`):** Access from anywhere, cloud sync, AI Copilot, Website & Online Storefront Builder, Customer Portal, online invoice payment links, and confirmed Cloud ↔ Offline migration.
     - **Enterprise / Self-Hosted:** Docker / Coolify container deployment on private/on-premise servers, Scoped API Keys, MCP Automation Server, extended audit trail, up to 500 active seats.
  4. **Row-Level Data Visibility Scope & Record Ownership:**
     - Managers can restrict sales reps (either per user or per HR custom role) to **Own Data Only (`فقط اطلاعات خودم`)**, enforced strictly on the server across lists, global search, CSV exports, customer profiles, deals, orders, quotes, invoices, and contracts — while managers retain full team visibility, reassign record owners, and filter every view by sales rep.

---

## 2. Live API & Infrastructure Contracts (Do NOT Hardcode Versions or Prices)

### A. Live Desktop Releases & Downloads (`https://dl.brandyar.com/latest.json`)
Fetch `https://dl.brandyar.com/latest.json` (server-side proxy or cached fetch with graceful fallback) to always show the true latest version, release notes, and download URLs:

- **Endpoint:** `GET https://dl.brandyar.com/latest.json`
- **Tauri v2 Manifest Schema:**
  ```json
  {
    "version": "1.0.7",
    "notes": "Release notes text...",
    "pub_date": "2026-12-16T00:00:00Z",
    "platforms": {
      "windows-x86_64": { "url": "...", "signature": "..." },
      "darwin-aarch64": { "url": "...", "signature": "..." },
      "darwin-x86_64": { "url": "...", "signature": "..." },
      "linux-x86_64": { "url": "...", "signature": "..." }
    }
  }
  ```
- **Official Direct Installer URL Convention (derived dynamically from `version`, e.g. `v`):**
  - Windows (64-bit Setup): `https://dl.brandyar.com/${v}/Brandyar_${v}_x64-setup.exe`
  - macOS (Apple Silicon M1/M2/M3/M4): `https://dl.brandyar.com/${v}/Brandyar_${v}_aarch64.dmg`
  - macOS (Intel): `https://dl.brandyar.com/${v}/Brandyar_${v}_x64.dmg`
  - Linux (AppImage): `https://dl.brandyar.com/${v}/Brandyar_${v}_amd64.AppImage`
  - Release folder fallback: `https://dl.brandyar.com/${v}`
- **UX Best Practice on `/download` & Hero:** Auto-detect visitor OS in the browser to emphasize the matching installer while displaying all 4 platform downloads cleanly below, alongside the live version tag (`v${version}`), formatted release date (Jalali in FA / Gregorian in EN), and release notes.

### B. Live Subscription Plans & Pricing (`https://my.brandyar.com/api/public/billing/plans`)
- **Endpoint:** `GET https://my.brandyar.com/api/public/billing/plans` (public, CORS-enabled, cached 120s)
- **Response Shape:** `{ plans: PublicPlan[] }`
- **Seat Pricing Formula (exact match to production billing engine):**
  - `effectiveSeats = clamp(requestedSeats, includedSeats, maxSeats)`
  - `extraSeats = Math.max(0, effectiveSeats - includedSeats)`
  - `total = basePrice + extraSeats * extraSeatUnitPrice`
  - Note: USD/EUR prices in API are integer cents (`priceMonthlyUsdCents`, `extraSeatMonthlyUsdCents`, etc. — divide by `100`). IRT prices (`priceMonthlyIrt`, `extraSeatMonthlyIrt`, etc.) are whole Tomans.
- **Fallback Default Plans (use only if live API is temporarily unreachable):**
  1. **Free — Offline Desktop (`رایگان — دسکتاپ آفلاین`):**
     - Price: `0` (Forever Free)
     - Seats: Up to `3` users (Offline + Office LAN)
     - Highlights: Embedded secure PostgreSQL, 3-user local LAN mode, full CRM/Sales/Inventory/Finance/Projects modules, manual workspace backup export.
  2. **Pro Cloud (`حرفه‌ای — Pro ابری` — Most Popular / Featured):**
     - Iran (IRT): Monthly `750,000` / Annual `7,200,000` (includes `3` seats) + Extra seat Monthly `200,000` / Annual `1,920,000` (up to `50` seats)
     - Global: Monthly `$19` / `€18`, Annual `$180` / `€170` (includes `3` seats) + Extra seat Monthly `$6` / `€5.5`, Annual `$58` / `€53`
     - Trial: Free cloud trial available
     - Highlights: Cloud-first storage, confirmed Cloud ↔ Offline data migration, Online Storefront & Website Builder, Customer Portal, AI Copilot, reassignable active seats, priority support & signed updates.
  3. **Enterprise (`سازمانی — Enterprise`):**
     - Iran (IRT): Monthly `2,400,000` / Annual `23,000,000` (includes `10` seats) + Extra seat Monthly `180,000` / Annual `1,720,000` (up to `500` seats)
     - Global: Monthly `$59` / `€55`, Annual `$560` / `€520` (includes `10` seats) + Extra seat Monthly `$5` / `€4.5`, Annual `$48` / `€43`
     - Highlights: Everything in Pro + 10 to 500 active seats across multiple workspaces, Scoped API keys & MCP server, full audit trail & dedicated/on-premise deployment options.

### C. Live Lead / Demo Capture Form (`POST https://my.brandyar.com/api/public/lead-forms/:slug`)
- The marketing website's "Request Demo / Enterprise Consultation" form can submit directly into Brandyar's own CRM via a configurable slug (`NEXT_PUBLIC_LEAD_FORM_SLUG` / `VITE_LEAD_FORM_SLUG`):
  - **Payload JSON:**
    ```json
    {
      "name": "string (required, min 2)",
      "company": "string (optional)",
      "email": "string (required, valid email)",
      "phone": "string (optional)",
      "city": "string (optional)",
      "notes": "string (optional)"
    }
    ```

---

## 3. Complete Real Module & Feature Inventory (Extracted from Production Codebase)

Only promote features that genuinely exist in Brandyar:

### 1. CRM & Customer 360 (`مدیریت مشتریان و پایپ‌لاین فروش`)
- **Sub-sections:** Pipeline Kanban (`پایپ‌لاین فرصت‌ها`) · Unified Parties Directory (`دفترچه طرف‌حساب‌ها`)
- **Capabilities:**
  - Drag-and-drop Sales Pipeline Kanban with deal probability, weighted revenue forecast, win-rate KPIs, and expected close dates.
  - One-click deal conversions directly into **Quote (`پیش‌فاکتور`)**, **Sales Order (`سفارش فروش`)**, **Contract (`قرارداد`)**, or **Project (`پروژه`)**.
  - Unified multi-role directory (`Lead`, `Customer`, `Vendor`, `Partner`) with no duplicate contact tables.
  - 360° Party Profile Drawer: multiple organizational phone numbers with roles/contacts, interaction timeline (calls, meetings, emails, follow-ups), lead scoring, preferred billing currency, international tax/VAT profile, and linked deals/orders/invoices/projects.
  - Duplicate party detection & safe record merging; CSV import/export.
  - Record ownership assignment/reassignment & manager filtering by sales rep.

### 2. Hybrid Sales & Orders (`فروش و سفارش‌های ترکیبی`)
- Create draft or immediately confirmed hybrid orders mixing physical products, services, and digital items in one checkout.
- **Atomic Transactional Cascade on Confirmation:** In one database transaction, Brandyar reserves/deducts warehouse stock, spawns a linked delivery project (for service items), issues an official invoice, posts balanced double-entry accounting journal lines, and logs the audit trail.
- Dispatch warehouse selection, order cancellation, and structured sales returns with reasons.
- Manager filtering by sales rep, Table / Compact / Cards display modes, CSV export.

### 3. Finance, Treasury & Double-Entry Accounting (`مالی، خزانه‌داری و حسابداری دوبل`)
- **12 Sub-sections:**
  1. `Invoices` (فاکتورها): Partial/full payments, payment history timeline, print preview, public online payment links, FX gain/loss calculation.
  2. `Treasury` (خزانه‌داری): Bank & cash accounts, transfers, balances.
  3. `Checks` (مدیریت چک‌ها): Receivable & payable check lifecycle tracking.
  4. `Tax & Compliance` (انطباق مالیاتی و فاکتور الکترونیکی): Iran VAT/Moadian-ready structure, EU VAT & Reverse Charge, UAE TRN, KSA ZATCA, UBL/XML e-invoice export.
  5. `Quotes` (پیش‌فاکتورها): Multi-line catalog-backed quotes with status workflow and one-click conversion to Invoice.
  6. `Credit Notes` (اعلامیه بستانکار / برگشت از فروش): Linked invoice adjustments.
  7. `Recurring Invoices` (فاکتورهای دوره‌ای): Automated subscription/retainer billing schedules.
  8. `Expenses` (هزینه‌ها): Team expense submissions and approval workflow.
  9. `Vendor Bills` (فاکتور خرید تأمین‌کنندگان): Accounts payable & payment recording.
  10. `Chart of Accounts` (کدینگ حساب‌ها): Structured assets, liabilities, equity, revenue, and expenses.
  11. `Financial Statements` (صورت‌های مالی): Live Profit & Loss, Balance Sheet, Trial Balance.
  12. `General Ledger` (دفتر روزنامه / کل): Strict balanced double-entry journal entries (`Debit === Credit`).

### 4. Inventory, Multi-Warehouse & Procurement (`انبارداری، چندانباره و تدارکات`)
- **Sub-sections:** Catalog (`کاتالوگ کالا و خدمات`) · Categories (`دسته‌بندی‌ها`) · Warehouses (`انبارها`) · Purchase Orders (`سفارش‌های خرید`)
- Unified catalog for `PHYSICAL_PRODUCT`, `SERVICE`, and `DIGITAL` items with SKUs, barcodes, and product variants.
- Multi-warehouse stock tracking (on-hand, reserved, available-to-sell), reorder points, stock movement history, warehouse transfers, and supplier purchase orders with goods receipt.

### 5. Projects, Timesheets & Contracts (`پروژه‌ها، تایم‌شیت و قراردادها`)
- **Project Views:** Kanban Board (`کانبان`) · List (`لیست`) · Timeline (`تایم‌لاین`) · Time Tracking (`ثبت زمان و تایم‌شیت`)
- **Contracts:** Contract lifecycle linked to customers/deals, milestone billing schedules with one-click milestone invoice generation inheriting customer ownership.

### 6. HR & Payroll (`منابع انسانی و حقوق و دستمزد`)
- **Sub-sections:** Employees (`پرسنل`) · Departments (`دپارتمان‌ها`) · Compensation (`ساختار حقوق`) · Payslips (`فیش حقوقی`) · Leaves (`مرخصی‌ها`) · Advances (`مساعده‌ها`)
- Custom HR Roles linked directly to module permissions AND row-level data visibility scope (`all` vs `own`).

### 7. Website Builder, Online Storefront & Customer Portal (`سایت‌ساز، فروشگاه آنلاین و پورتال مشتریان` — Cloud Pro)
- **Sub-sections:** Theme Studio · Page Builder · Store Catalog · Blog · Customer Reviews · SEO · Custom Domains · E-Commerce Settings · Customer Portal
- Public online storefront synced live with inventory catalog, built-in blog, custom domain support, dynamic server-injected SEO tags, and a dedicated Customer Portal where clients view orders/invoices and pay online.

### 8. Marketing, Automation, Files, AI Copilot & Governance
- **Marketing:** Campaigns + embeddable/public Lead Capture Forms directly feeding CRM.
- **Automation:** Event-driven automation rules and execution run logs.
- **Files:** Central file vault with folders, versioning, and links to customers/orders/projects/invoices.
- **AI Copilot (Pro Cloud):** Context-aware business assistant inside the workspace sidebar (cleanly gated in Offline Desktop edition).
- **Security & Governance:** Multi-workspace switching, Scoped API Keys, MCP Server, full RBAC matrix, Row-Level Data Scope (`all` | `own`), immutable Audit Log, and Super Admin Translation Studio for multi-language customization.

---

## 4. Signature Storytelling Flow for the Homepage

### Chapter 1 — Hero
- Clear, calm Apple-style display headline + crisp subheadline.
- Dual primary actions:
  - **Download Desktop Free** (showing live version from `dl.brandyar.com/latest.json`, e.g., `دانلود نسخه دسکتاپ ۱.۰.۷ — رایگان`)
  - **Start Cloud Edition** (`ورود به نسخه ابری` → `https://my.brandyar.com`)
- Showcase frame featuring real Brandyar workspace screenshots / interactive preview (using the uploaded screenshots directly where provided!).

### Chapter 2 — Interactive "One Connected Flow" (5 Clickable Steps)
Show how Brandyar eliminates disconnected spreadsheets and apps:
1. **Lead Captured (`ثبت سرنخ و CRM`):** Incoming call or web form creates a 360° customer profile assigned to a sales rep.
2. **Deal & Quote (`فرصت فروش و پیش‌فاکتور`):** Move through Kanban stages and issue a branded quote in one click.
3. **Hybrid Order Confirmed (`تأیید سفارش ترکیبی`):** Combine physical goods and services in one order.
4. **Automatic Operations (`عملیات خودکار انبار و پروژه`):** Stock reserves in the selected warehouse and a delivery project spawns automatically.
5. **Invoice & Double-Entry Ledger (`فاکتور رسمی و سند دوبل`):** Official invoice + online pay link + balanced accounting journal entry posted atomically.

### Chapter 3 — Dark Showcase (`#000000`) — "Cloud, Offline Desktop, or Office LAN — Your Choice"
Explain Brandyar's strongest differentiator in 3 clean dark graphite cards (`#1d1d1f` / `#272729`):
- **Desktop Offline + Office LAN (Free up to 3 users):** Zero internet needed, real embedded PostgreSQL, one-click Host/Client sharing across office PCs.
- **Pro Cloud:** Everywhere access, Online Storefront & Customer Portal, AI Copilot, seamless Cloud ↔ Local migration.
- **Enterprise Self-Hosted:** Private server Docker deployment, API & MCP automation, up to 500 seats.

### Chapter 4 — Bento Grid of Key Differentiators
- **Sales Rep Privacy (Row-Level Data Scope):** Reps see only their own accounts; managers oversee the entire pipeline and filter by owner.
- **Dual-Market Native (Iran + Global):** Jalali/Gregorian, RTL/LTR, Multi-currency FX, Iran VAT & EU/GCC E-Invoicing.
- **True Double-Entry Accounting & Checks:** Not a toy invoice app—real Chart of Accounts, Treasury, Checks, P&L, and Balance Sheet.
- **Unified Storefront & Customer Portal:** Turn your catalog into an online store connected to inventory and accounting.

### Chapter 5 — Segmented Audience Tabs (`مناسب برای کسب‌وکار شما`)
Use Brandyar's exact segmented tab control (`bg-[#e8e8ed]/80 rounded-full p-1`):
- **تیم‌های فروش چندنفره (Sales Teams)**
- **شرکت‌های خدماتی و آژانس‌ها (Service & Agencies)**
- **بازرگانی و فروش کالا (Commerce & Warehousing)**
- **شرکت‌های بین‌المللی (Global Multi-Currency Teams)**

### Chapter 6 — Interactive Pricing & Live Seat Calculator
- Fetches live plans from `https://my.brandyar.com/api/public/billing/plans` (with built-in fallback).
- Controls: Market (`ایران — تومان` / `Global — USD / EUR`), Billing Cycle (`ماهانه` / `سالانه`), and Active Seats slider.

### Chapter 7 — Authentic FAQs + Final CTA + Clean Footer
Cover real buyer questions:
- آیا نسخه دسکتاپ واقعاً بدون اینترنت کار می‌کند و دیتابیس واقعی دارد؟ (بله، با PostgreSQL تعبیه‌شده و قابلیت اشتراک‌گذاری روی شبکه داخلی دفتر تا ۳ کاربر رایگان.)
- اگر تیم فروش چند نفره باشد، آیا می‌توان دسترسی هر کارشناس را به مشتری‌های خودش محدود کرد؟ (بله، محدودیت مشاهده داده به‌صورت کامل در سمت سرور روی مشتری‌ها، فرصت‌ها، سفارش‌ها، فاکتورها و جستجو اعمال می‌شود.)
- آیا بعداً می‌توان اطلاعات نسخه آفلاین را به نسخه ابری (یا برعکس) منتقل کرد؟ (بله، ابزار مهاجرت کامل و ایمن بین نسخه ابری و دسکتاپ محلی در نرم‌افزار تعبیه شده است.)
- آیا تقویم شمسی، تومان و مالیات ایران و همچنین چندارزی بین‌المللی پشتیبانی می‌شود؟ (بله، هر دو بازار به‌صورت بومی و بدون نیاز به نسخه جداگانه پشتیبانی می‌شوند.)

---

## 5. Design System Quick Rules (Pair With `docs/DESIGN.md`)

- **Palette:** `#000000` (dark showcase), `#f5f5f7` (light canvas), `#ffffff` (cards/surfaces), `#1d1d1f` (primary ink), `#6e6e73` (secondary ink), `#d2d2d7` (hairline border), `#0071e3` (primary action blue), `#0066cc` (light link), `#2997ff` (dark link).
- **Zero AI Slop:** No neon gradients, no purple glows, no fake telemetry tickers, no noisy marketing pill clutter.
- **Geometry:** `rounded-full` for buttons, inputs, selects, and segmented controls; `rounded-[20px]`–`rounded-[28px]` for cards and showcases; `tabular-nums` on every number/price/version.
- **Bilingual Perfection:** Full Persian (`fa`, `RTL`, `Vazirmatn`) and English (`en`, `LTR`, `Inter` / SF Pro) toggle with 100% CSS Logical Properties.
