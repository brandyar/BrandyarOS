# Brandyar — Production Engineering Roadmap

**Derived from:** `docs/brandyar-product-scope-v1.0.md` & `docs/BRANDYAR_CORE_RFC.md`  
**Design System:** `docs/DESIGN.md`  
**Engineering Rules:** `docs/AGENTS.md`  
**Status Legend:** `[x]` Implemented & live · `[~]` Foundation in place (needs expansion) · `[ ]` Planned

---

## Executive Snapshot (Where We Are Today)

Brandyar has transitioned from an in-browser prototype to a **self-hostable Full-Stack Production Foundation** running on **Express + React + Drizzle ORM + PostgreSQL 17 (PGVector)** with Docker/Coolify packaging.

| Layer | Current Status | Notes |
| --- | --- | --- |
| Identity & Sessions | `[~]` Hardened v1 | Native email/password (`scrypt` + HMAC Bearer sessions in PostgreSQL), production Sign-In default (auto-bootstrap on empty first run), active sessions/devices revocation, password change, zero-SMTP password recovery (`?reset=` + admin-issued links), and auth rate limiting live. SMTP/TOTP MFA deferred. |
| Organizations & Workspaces | `[x]` Multi-tenant live | Organizations, multi-workspace switcher, zero-SMTP invite links, 5-role server RBAC, and Platform Super Admin console live. |
| Multi-Tenancy & Isolation | `[x]` Enforced | `workspace_id` scoped across all 65 PostgreSQL tables and API routes. |
| Hybrid Golden Flow (CRM -> Sales -> Inventory/Projects -> Finance) | `[x]` Transactional v1 | Atomic PostgreSQL transactions + Double-Entry Ledger + `bigint` integer cents. |
| Online Storefront, Page Builder & Customer Portal | `[x]` Complete (3.6.1–3.6.3 live) | Inventory-connected multi-page storefront (`/?store=<slug>`, tenant subdomains `<slug>.<base>`, and DNS-verified white-label custom domains), 5 switchable themes (incl. `Luxury Atelier` dark & `Organic Artisan`), 10 modular blocks (incl. `lead_form` & `blog_posts`), server-injected Technical SEO/OpenGraph/JSON-LD + dynamic `sitemap.xml` & `robots.txt`, Store Journal/Blog, moderated Customer Product Reviews with verified-buyer badges, shipping rules, pluggable payment gateways (Zarinpal/Zibal/Stripe + Sandbox Simulator) with atomic Invoice/Ledger settlement, and SHA-256 Customer Portal (`/?portal=<token>`). |
| Dual-Market & Unlimited Localization | `[x]` Active | Dynamic `platform_languages` registry (unlimited RTL/LTR languages + Super Admin Translation Studio), persistent auth language selector (`localStorage`), Jalali/Gregorian calendars, `IRT`/`USD`/`EUR`, Country Packs. |
| Self-Hosted / Coolify Packaging | `[x]` Active | Debian 12 (`node:22-bookworm-slim`) non-root `Dockerfile`, `docker-compose.yml`, `/api/health`, `pgvector` + auto-DDL bootstrap, `/docs/DEPLOYMENT_COOLIFY.md`. |

---

## Mandatory Phase-by-Phase Gate (Definition of Done for Every Milestone)

Before any sprint or milestone in Phases 2–6 is marked complete, the implementation **must** satisfy these non-negotiable platform contracts:

1. **100% Localization & Translation Studio Coverage (Zero Hardcoded UI Strings):**
   - Every new sidebar item, module title/description, breadcrumb, modal, form label, placeholder, empty state, confirmation notice, and server/client error message **must** be registered in `src/lib/i18n.ts` (with both `fa` and `en` defaults and an explicit `UiCategory`) so it is immediately editable and translatable to any RTL/LTR language inside **Super Admin → Languages & Translation Studio**.
   - Never write inline `locale === 'fa' ? ... : ...` UI labels or render raw untranslated server error strings directly in components; route all UI copy through `t(locale, key)` and all errors through `translateError(locale, err)`.
   - Only user-authored business records stored in PostgreSQL (e.g., customer names, deal titles, note bodies) remain record data outside the static UI dictionary.
2. **Unified Capsule Form Controls (`docs/DESIGN.md`):**
   - All single-line `<input>` and `<select>` fields use the cohesive header-search pill style (`rounded-full`, `#f5f5f7` soft surface shifting to `#ffffff` on focus, `#d2d2d7` hairline border, `#0071e3` focus accent).
   - Multi-line `<textarea>` controls use `rounded-[18px]` so multi-line text never clips against circular end-caps while harmonizing with pill inputs and cards.
3. **RBAC, Multi-Tenancy & Audit Parity:**
   - Every new table includes `workspace_id NOT NULL`, every endpoint enforces `requirePermission` + active `workspace_modules` checks, and state-changing actions append to `audit_logs`.
4. **Standardized Server-Side Pagination & Searchable Relational Pickers:**
   - Every list/table view (CRM Directory, Sales Orders, Inventory Catalog, Project Time Entries, Invoices, Quotes, Expenses, Chart of Accounts, Double-Entry Ledger, and all future lists) **must** use server-side pagination (`GET /api/workspace/records/:resource` with SQL `COUNT(*)`, `LIMIT`, `OFFSET`, parameterized `ILIKE` search, and page-scoped child batch queries) via `usePaginatedQuery` + `PaginationBar`.
   - Every form field referencing a record from another module (e.g., Party/Customer, Catalog Product/Service, Project, Ledger Account) **must** use the async searchable `<SearchableSelect />` combobox rather than an unsearchable `<select>` dropdown.

---

## Phase 1 — Platform Foundation (Immediate Priority)

Goal: Solidify the Platform Core contracts (`Organization -> Workspace -> Membership -> RBAC -> Audit -> Module Registry -> Localization`) before expanding deeper business modules.

### Milestone 1.1 — Organizations, Multi-Workspace & Zero-SMTP Team Invitations
- [x] Add `organizations` table (`name`, `slug`, `country`, `status`, `owner_user_id`) and link `workspaces.organization_id`.
- [x] Support multiple workspaces per organization and a Workspace Switcher in the OS shell (with server-persisted `sessions.active_workspace_id`).
- [x] Team management UI & APIs: zero-SMTP signed invite links (`invitations` table with 7-day expiry & one-time token hash), suspend/reactivate/remove members.
- [x] Platform Super Admin space (`platform_settings`, `/api/platform/*`): control public registration (Open vs Invite-Only), self-hosted vs cloud mode, provision client organizations with Owner Invite Links, manage platform users.
- [ ] Teams & groups (`teams`, `team_members`) with team managers and ownership transfer.

### Milestone 1.2 — Granular RBAC & Permission Engine
- [x] Server-enforced RBAC policy engine (`owner`, `admin`, `manager`, `member`, `viewer`) with granular `module:action` middleware (`requirePermission`) on all workspace routes.
- [x] Live 5-role RBAC matrix & member role management in Settings, with audit logging of permission changes.
- [x] Custom user-defined workspace roles (`hr_custom_roles`) & per-employee granular `PermissionKey[]` overrides enforced dynamically in `requireAuth` (`resolveEffectiveWorkspacePermissions`).

### Milestone 1.3 — Account Security & Session Lifecycle
- [x] Active Sessions & Devices screen (view sessions with device/IP/last-seen metadata, revoke individual devices, revoke all other sessions).
- [x] Secure Password Change (`scrypt` re-hash + optional revocation of other devices + audit logging) and zero-SMTP Password Recovery (`password_reset_tokens`: self-service request + admin/owner one-time `?reset=` reset links).
- [ ] SMTP email verification adapter + TOTP Multi-Factor Authentication (MFA).
- [x] Server-side sliding-window auth rate limiting on login, registration, invite inspection/acceptance, password recovery, and password change endpoints.

### Milestone 1.4 — Immutable Audit Logs & Module Registry v1
- [x] Dedicated `audit_logs` table (append-only, `actor_user_id`, `actor_email`, `action`, `entity_type`, `entity_id`, `before_json`, `after_json`, `ip_address`, `created_at`) visible in Workspace Audit & Platform Admin Console.
- [~] Module Registry contract (`workspace_modules`, dependency guards, safe toggle); formalize third-party module manifest & OpenAPI spec next.

### Milestone 1.5 — Unlimited Multi-Language Engine & Super Admin Translation Studio (RTL & LTR)
- [x] Database-backed `platform_languages` registry (`code`, `name_native`, `name_en`, `direction: 'rtl' | 'ltr'`, `default_calendar`, `enabled`, `is_system`, `translations` JSONB) with built-in `fa` (RTL) and `en` (LTR) defaults.
- [x] Runtime i18n engine supporting arbitrary locales with automatic `<html dir="rtl|ltr" lang="...">`, `Intl` locale-aware number/currency/calendar formatting, and graceful fallback to English for untranslated keys.
- [x] Super Admin **Languages & Translation Studio** tab: add new RTL or LTR languages (e.g., Arabic, Turkish, German, French), edit/search every UI string side-by-side against Persian & English references, toggle availability, and publish live without redeploying.
- [ ] Per-record multi-language JSONB translations for user-authored catalog/CRM content and JSON import/export of translation packs.

---

## Phase 2 — Core Business Operations (Production Depth)

Goal: Upgrade the core daily-use modules (CRM, Projects, Finance, Files, Search, Notifications) from v1 slices to full operational tools.

### Milestone 2.1 — CRM & Sales Pipelines
- [x] Unified `parties` (Contacts / Companies / Leads / Customers) with acquisition source, lead scoring (`0–100`), and follow-up date tracking live.
- [x] **Deals & Opportunities** (`crm_deals`) with drag-and-drop Kanban pipeline view, deal value, probability, weighted forecast KPIs, expected close date, and one-click Deal → Sales Order conversion.
- [x] Rich 360° Contact/Customer profile drawer with interaction notes composer (`party_notes`: calls, meetings, emails, notes, follow-ups), unified activity timeline, and linked deals/orders/invoices/projects.
- [x] Direct Won Deal → Project / Quote / Contract / Sales Order conversion actions (configurable per workspace).
- [x] Duplicate party detection (matching email, phone, or normalized name) and atomic record merge preserving deals, orders, invoices, notes, and LTV.
- [ ] Custom multi-pipeline stage templates.

### Milestone 2.2 — Projects, Tasks & Time Tracking
- [x] Standalone Project creation + automatic project & task scaffolding from confirmed service orders, with per-project hourly billing rates (`hourly_rate_cents`).
- [x] **Kanban Board** (drag-and-drop across `todo` / `in_progress` / `done` + mobile stage select) and **List & Checklists** view with task priorities (`low | medium | high | urgent`), estimates, and due dates.
- [x] **Subtask Checklists** (`project_subtasks`) with inline add/toggle/delete inside both Kanban cards and List rows.
- [x] **Time Tracking (`time_entries`)**: live start/stop timer with PostgreSQL persistence & live `HH:MM:SS` readout, manual duration entry, billable vs. non-billable tracking, and **one-click Billable Time → Finance Invoice generation** with atomic Double-Entry General Ledger posting (`1100 AR` / `4020 Time Revenue` / `2150 Tax Payable`).
- [x] **Calendar & Timeline/Gantt View** (`Monthly Calendar` due-date grid + `Project/Task Gantt` timeline) and **Task Comments** (`project_task_comments`) across Kanban, List, and Timeline views.
- [ ] Workload views, task dependencies, `@mentions`, and reusable Project Templates.

### Milestone 2.3 — Core Financial Management & Invoicing
- [x] **Chart of Accounts** (`ledger_accounts`): seeded system accounts (`1010..5400`) + custom account creation with live balances computed directly from the Double-Entry General Ledger.
- [x] **Quotes & Estimates** (`finance_quotes`): multi-line quote builder with Catalog quick-fill, status lifecycle (`draft | sent | accepted | declined | converted`), and atomic **one-click Quote → Invoice** conversion with balanced Double-Entry posting.
- [x] **Partial Payments & Payment History** (`invoice_payments`): multi-installment invoice settlement (`unpaid | partial | paid`), payment methods (`bank_transfer | card | cash | check`), automatic Cash/AR journal entries, and CRM LTV updates.
- [x] **Expense Management** (`finance_expenses`): vendor/category expense recording, optional project attribution, approval workflow (`pending | approved | rejected`), and automatic balanced Double-Entry Ledger posting upon approval.
- [x] **Branded Multi-Language Printable / PDF Invoices & Quotes** (RTL & LTR layouts, Jalali/Gregorian dates, Country Pack tax rules).
- [x] **Live Financial Statements**: Profit & Loss (P&L) with net margin, balanced Balance Sheet (`Assets = Liabilities + Equity`), direct **Cash Flow Statement** from Operating Cash (`1010`), and credit-adjusted Accounts Receivable (AR) Aging buckets (`0–30d`, `31–60d`, `61–90d`, `90+d`).
- [x] **Credit Notes & Refunds (`credit_notes`)**: full or partial invoice reversal & customer cash refund with balanced reversing Double-Entry Ledger posting (`Dr 4000 Revenue / 2150 Tax` vs `Cr 1100 AR / 1010 Cash`), server-side pagination, and credit-adjusted printouts & KPIs.
- [x] **Recurring Invoices (`recurring_invoices`)**: `weekly | monthly | quarterly | annual` recurring billing templates with Catalog quick-fill, pause/resume/delete controls, single-schedule trigger, batch "Run All Due" execution, and automatic Double-Entry Ledger posting (AP Aging remains paired with Phase 3.1 Procurement).

### Milestone 2.4 — Files, Notifications & Global Search
- [x] **Document & File Management** (`file_folders`, `workspace_files`, `file_versions`): pluggable storage driver (confined Local Disk for Self-Hosted / S3-compatible interface for Coolify & Cloud), hierarchical folders, safe inline previews (images, PDF, text/CSV/JSON via Bearer-authenticated blobs), version history (`v1`, `v2`, ...), server-side pagination, and searchable relational linking to CRM Parties, Projects, Sales Orders, and Finance Invoices.
- [x] **Central Notification Center** (`notifications`, `notification_preferences`): TopBar bell inbox with unread counter, `All | Unread` filters, mark-read/mark-all-read, click-to-navigate, automatic operational alerts across CRM/Sales/Projects/Finance/Files, and persisted per-category in-app & email digest preferences.
- [x] **Permission-Aware Global Search** (`Cmd+K` / `Ctrl+K`): server-side PostgreSQL search scoped by `workspace_id`, enabled `workspace_modules`, and RBAC permissions across CRM Contacts/Companies, Deals, Sales Orders, Catalog Items, Projects, Tasks, Finance Invoices, and Workspace Files.

### Milestone 2.5 — v1.0 Launch Readiness: Contracts, Flexible Conversions & Workspace Customization
> **Goal:** Close the final real-world operational gaps so service, commerce, and hybrid businesses can adopt Brandyar v1.0 comfortably without feeling locked into one rigid workflow.
- [x] **Flexible Deal Conversion Actions (CRM)**: won/proposal/negotiation deals convert directly into a **Project**, **Contract**, **Quote**, or **Sales Order** (dynamically filtered by `workspace_ui_config.dealConversionTargets`, enabled modules, and RBAC permissions).
- [x] **Contracts & Payment Milestones (`contracts`, `contract_milestones`)**: dedicated section with full contract lifecycle (`draft | sent | active | expiring | expired | terminated`), start/end dates, fixed or recurring billing cycles, searchable links to CRM Party, Project, and signed PDF in Files, server-side pagination, `Cmd+K` search indexing, and atomic one-click Milestone → Finance Invoice generation with balanced Double-Entry Ledger posting.
- [x] **Workspace UI & Action Customization (`workspace_ui_config`)**:
  - Replaced the hardcoded TopBar primary button with a configurable **Quick Create (+)** menu or direct primary CTA (`deal | project | contract | quote | order | file`) per workspace.
  - Added 1-click **Business Mode Presets** (`Service / Agency`, `Commerce / Distribution`, `Hybrid`) in Settings → Workspace Customization Studio to configure modules, TopBar CTA, and deal conversion targets.
  - Added workspace-level **Sidebar visibility & ordering** plus live **Entity Label Overrides** (e.g., rename `Customers`, `Projects`, `Contracts`, `Deals`, `Orders`) layered cleanly over the i18n engine.
- [x] **v1.0 Launch Quality & Production Checklist**: production Auth landing (`Sign In` default after Super Admin bootstrap, `Start Clean` empty-workspace default on sign-up, persistent auth language selector across desktop/mobile), clean workspace reset & catalog creation, per-workspace JSON backup export, live PostgreSQL `/api/health`, Super Admin Coolify readiness dashboard, Debian 12 `Dockerfile` (`node:22-bookworm-slim` non-root) + volume fixes, and `/docs/DEPLOYMENT_COOLIFY.md` backup verification guide.

---

## Phase 3 — Advanced Operations & Automation

Goal: Deepen operational modules for growing hybrid businesses and replace hardcoded automations with a visual workflow engine.

### Milestone 3.1 — Products, Multi-Warehouse Inventory & Procurement ✅
- [x] Catalog categories (`product_categories`), product variants/attributes (`product_variants`), barcode/GTIN & cost pricing (`cost_price_cents`), and multi-warehouse stock balances (`warehouses`, `warehouse_stocks`).
- [x] Full warehouse operations (`stock_movements`): stock receipts, issues, inter-warehouse transfers, stock adjustments, and PO goods receipts with server-side pagination and warehouse filters.
- [x] **Procurement & Accounts Payable**: Suppliers (`parties`), Purchase Orders (`purchase_orders`) with partial/full Goods Receipts, Vendor Bills (`vendor_bills` & `vendor_bill_payments`), balanced Double-Entry Ledger postings (`Dr 1200 Inventory + Dr 2150 Input Tax / Cr 2010 AP` and `Dr 2010 AP / Cr 1010 Cash`), Cash Flow outflows, and **AP Aging (`0–30d / 31–60d / 61–90d / 90+d`)**.
- [x] **High-Scale Catalog & PostgreSQL Indexing (10k+ SKUs & Variants)**: 16 composite B-Tree & partial PostgreSQL indexes (`idx_catalog_ws_sku`, `idx_catalog_ws_barcode`, `idx_catalog_ws_type_cat`, `idx_catalog_ws_low_stock`, `idx_variants_ws_sku`, `idx_variants_ws_barcode`, `idx_variants_ws_item`, `idx_wh_stocks_ws_item`, `idx_wh_stocks_ws_wh`, etc.), O(1) bounded initial state hydration (`limit 100` + low-stock priority slice + scoped variant/stock joins), SQL-level KPI & per-warehouse/per-category aggregates (`catalogMetrics`), cross-variant SKU/barcode/name search, server-side `low_stock` filter, and page-scoped `warehouseStocks` & `stockMovements` label batching.

### Milestone 3.2 — Sales & Multi-Channel Orders
- [x] Hybrid Sales Orders + Tax/Discount calculation, dispatch warehouse selection, order cancellations, and **order returns** with atomic inventory stock restoration and reversing Double-Entry Ledger / Credit Note entries.
- [ ] Shipping charges, partial fulfillment, and order change history.
- [ ] Sales channel tagging (Direct, Web Store, API/POS) and sales performance reports.

### Milestone 3.3 — HR, Compensation Plans, Marketing & Customer Support (Helpdesk)
- [x] **HR Core & Comprehensive Profile Editing**: Full employee profile CRUD (`employees`: employee code, department assignment, custom RBAC role & per-employee granular permission overrides, phone, status `active | on_leave | inactive`, annual leave quota, and compensation formula).
- [x] **Organizational Departments & Unified Workspace RBAC**: Departments CRUD (`hr_departments` with code, manager assignment, charter, and member count) + custom workspace roles (`hr_custom_roles`) centralized under **Settings → Roles & Access** alongside the 5-role system RBAC matrix, with per-employee assignment & granular overrides in HR.
- [x] **Compensation Models & Tiered Commission Engine (`hr_compensation_plans`)**: Supports **Fixed Salary (`ثابت`)**, **Fixed + Commission (`ثابت + پورسانت`)**, and **Commission Only (`فقط پورسانت`)** with **Marginal Tiered (`پله‌ای مازاد` / progressive brackets)**, **Non-Marginal Tiered (`پله‌ای غیرمازاد` / reached-slab rate on total volume)**, and **Flat Rate (`درصد ثابت`)** modes, plus an interactive **Live Commission & Payroll Simulator**.
- [x] **Official Payslips & Payroll Disbursement (`hr_payslips`)**: Single and monthly batch payslip generation (base salary + tiered commission + bonuses − tax − insurance − disbursed salary advances), balanced Double-Entry Ledger posting upon payment, and official A4 printable/downloadable payslip vouchers.
- [x] **Daily & Hourly Leave Requests + Leave Quota Balance (`hr_leave_requests`)**: Daily (`startDate → endDate`) and Hourly (`startTime → endTime`, `hoursCount`) leave requests with live annual quota tracking (`used / remaining days`).
- [x] **Salary Advances Connected to Double-Entry General Ledger (`hr_salary_advances`)**: Request, approve/reject, and disburse salary advances with atomic balanced Double-Entry Ledger posting (`Dr 1150 پیش‌پرداخت و مساعده کارکنان / Cr 1010 نقد و بانک عملیاتی`) and automatic payroll net-payable deduction.
- [x] **Marketing & Public Lead Capture (v1)**: Marketing campaigns CRUD (`marketing_campaigns`), public standalone **Lead Capture Forms** (`lead_forms`, `?leadForm=<slug>`) connected directly to CRM leads + automation triggers (`lead.captured`).
- [ ] **HR Attendance & Helpdesk**: Visual org chart tree, shift/attendance clock-in logs, and Customer Support ticket inbox / SLAs / KB.

### Milestone 3.4 — Real Workflow Automation Engine
- [x] **Custom Automation Rules & Execution History**: workspace-scoped event rules (`order.confirmed`, `deal.won`, `invoice.paid`, `stock.low`, `lead.captured`) triggering workspace notifications, project tasks, or SSRF-protected outbound webhooks, manual **Test Run**, and persisted **`workflow_runs`** execution logs.
- [ ] Visual drag-and-drop branching builder with multi-step delays and scheduled cron triggers.

### Milestone 3.5 — Import/Export & Reporting
- [x] **CSV Export & Bulk CSV Import**: RFC-4180 CSV export across 7 core resources (`parties`, `catalog`, `orders`, `invoices`, `vendor_bills`, `expenses`, `ledger`) and validated bulk CSV import for CRM Parties & Catalog items with row-level error reporting and skipped-row summaries.
- [ ] Excel/PDF bulk templates, custom column mapping UI, and scheduled email report delivery.

### Milestone 3.6 — Online Storefront, Modular Website Builder & Customer Portal (Priority 1)
> **Architecture:** Schema-driven **Theme Token + Section Block Registry** (Shopify Online Store 2.0 / Odoo Website pattern) with CSS Container Query responsiveness (`@container`) so new themes and widgets plug in cleanly without rewriting existing stores.
- [x] **Phase 3.6.1 — Core Storefront, Visual Site Studio & Customer Portal:**
  - Dedicated `website` workspace module (`store_configs`, `store_pages`, `customer_portal_tokens`) with live catalog publishing controls (`is_published`, `is_featured`, store descriptions, product images, compare-at prices) directly on Inventory items.
  - **Theme & Design Token System**: 3 built-in switchable themes (`Minimal Studio`, `Editorial Retail`, `B2B Supply Catalog`) with brand colors, logo, button style (`pill | rounded | sharp`), announcement bar, and contact info without losing page content.
  - **Modular Section Block Registry & Live Builder**: 8 composable blocks (`hero`, `categories`, `featured_products`, `promo_strip`, `trust_badges`, `testimonials`, `faq`, `rich_text`) with add/remove/reorder/visibility controls and live container-responsive Desktop/Mobile preview.
  - **Public Storefront (`/?store=<slug>`)**: live search, category filtering, variant selector modal, slide-over shopping cart, and server-authoritative checkout that atomically creates/matches a CRM Party, creates a `SO-WEB-*` Sales Order, reserves inventory stock, and mints a 30-day Customer Portal token.
  - **Dedicated Customer Portal (`/?portal=<token>`)**: SHA-256 hashed, revocable, expirable tokenized links strictly scoped to `(workspaceId, partyId)` showing Order progress, Invoices (with paid/remaining balance & printable official view), Quotes (with 1-click **Online Quote Acceptance**), Contracts & Milestones, and Shared Files.
- [x] **Phase 3.6.2 — Tenant Subdomains, Custom Domains, Multi-Page Builder & Payments:**
  - **Host-Header Multi-Tenant Routing**: automatic tenant subdomains (`<slug>.<STOREFRONT_BASE_DOMAIN>` alongside `app.<domain>` via Wildcard DNS + SSL) + white-label `custom_domain` mapping (`shop.clientbrand.ir`) with live `CNAME` / `TXT` DNS ownership verification (`POST /api/workspace/website/domain/verify`), while retaining `/?store=<slug>` fallback for local dev & preview environments.
  - **Multi-Page Storefront, Embedded Lead Forms & Shipping Rules**: unlimited custom pages (`store_pages` CRUD with `about`, `contact`, `landing`, `terms` starter presets, top-nav toggle, `?page=<slug>` routing), embedded `lead_form` section block connected directly to CRM Leads / Marketing Lead Forms, and configurable per-store Shipping Methods (`feeUsd`, optional `freeOverUsd` threshold, estimated delivery days) recomputed authoritatively on the server at checkout.
  - **Pluggable Payment Gateways & Automatic Ledger Settlement**: Country-Pack payment adapters (`zarinpal`, `zibal`, `stripe` + `cod`) with AES-256-GCM encrypted server-side credentials (`store_payment_gateways`), interactive Sandbox Payment Simulator (`?paymentSim=<txId>`), verified callbacks (`store_payment_transactions`), and atomic Finance Invoice + balanced Double-Entry General Ledger (`Dr 1010 Cash / Cr 1100 AR`) settlement.
- [x] **Phase 3.6.3 — Technical SEO, Reviews, Store Journal & Theme Ecosystem:**
  - **Server-Injected Technical SEO & Sitemaps**: dynamic per-store, per-page, and per-article `<title>`, meta description, canonical URL, `robots` directive, OpenGraph/Twitter social cards, and XSS-safe Schema.org JSON-LD (`Store`, `ItemList`/`Product`/`Offer`/`AggregateRating`, `BlogPosting`) injected server-side into HTML responses (dev & production), plus live `GET /sitemap.xml` and `GET /robots.txt` supporting both `?store=<slug>` and Host-header subdomain/custom-domain routing, paired with a live Google SERP preview in Website Studio.
  - **Customer Product Reviews & Moderation (`store_product_reviews`)**: storefront Product Detail & Reviews modal with 1–5 star ratings, automatic `verifiedPurchase` detection against workspace sales orders, star rating averages on product cards, and a Studio moderation queue (Approve / Reject / Delete + Official Store Owner Replies).
  - **Store Journal / Blog (`store_blog_posts`)**: bilingual articles CRUD with dedicated per-article SEO metadata, composable `blog_posts` section block in the Page Builder, and storefront Article Reader modal synced with `?post=<slug>`.
  - **Vertical Theme Ecosystem Expansion**: 2 additional bespoke vertical theme presets (`Luxury Atelier` dark obsidian/gold boutique + `Organic Artisan` warm linen/botanical concept store) with custom editorial hero photography (5 total switchable themes).

### Milestone 3.7 — Marketing Growth Suite Completion (Priority 2 — Builds on Storefront)
> **Goal:** Upgrade Marketing from basic campaign logging + lead forms into an end-to-end growth & attribution engine connected directly to CRM, Storefront, Sales, and Finance.
- [ ] **Dynamic Audience Segments (`marketing_segments`)**: filter and save live customer/lead cohorts from CRM & Sales (e.g., VIP LTV, repeat buyers, inactive 60+ days, specific source/tag, product category buyers).
- [ ] **Discount Codes & Promotional Campaigns (`marketing_coupons`)**: percentage/fixed coupons, minimum order thresholds, usage caps, expiry windows, and automatic redemption inside Storefront Checkout & Sales Orders.
- [ ] **UTM Attribution & Real Campaign ROI Analytics**: auto-capture `utm_source / utm_medium / utm_campaign` from Storefront & Lead Forms onto CRM Parties/Deals/Orders, computing true Cost-per-Lead (CPL), conversion funnel, and attributed revenue directly from settled Finance invoices.
- [ ] **Campaign Landing Pages & Multi-Channel Broadcasts**: one-click campaign landing pages powered by the Milestone 3.6 Section Builder, reusable SMS/Email/Webhook message templates, scheduled sends, and delivery/click logs.
- [ ] **Lifecycle & Retention Automations**: abandoned-inquiry follow-ups, post-purchase thank-you/portal links, and win-back workflows wired into the Milestone 3.4 Automation Engine.

---

## Phase 4 — Intelligence, MCP Connectivity & Customization

Goal: Leverage PostgreSQL **PGVector** (already provisioned!), **Model Context Protocol (MCP)**, and AI models for permission-aware business intelligence and no-code customization.

### Milestone 4.1 — Customization & Business Builder
- [ ] **Custom Fields** (`custom_field_definitions`, `custom_field_values`) across CRM, Projects, Products, and Orders.
- [ ] **Custom Views** (saved filters, columns, sort/group, personal vs. shared) and **Custom Public/Internal Forms**.
- [ ] **Custom Dashboards** with drag-and-drop KPI/chart widgets.

### Milestone 4.2 — AI Business Assistant & Semantic Search (PGVector)
- [ ] Embed workspace records into `pgvector` columns with strict `workspace_id` + RBAC filtering.
- [ ] Organization-aware AI Business Assistant: natural-language Q&A over sales, cash flow, projects, and inventory.
- [ ] Permission-aware AI Actions with mandatory human confirmation for financial, destructive, or external actions.
- [ ] AI-assisted report generation, anomaly detection, revenue forecasting, and workflow drafting.

### Milestone 4.3 — MCP (Model Context Protocol) Server & Scoped API Keys ✅
- [x] **Scoped Workspace API Keys (`api_keys`)**: HMAC-SHA256 hashed tokens (`byk_...`), workspace-bound, explicit `PermissionKey[]` scopes (capped to issuer permissions & non-IAM delegatable scopes), optional expiry, one-time reveal + copyable client JSON snippet, revocation UI in Settings, and per-key sliding-window rate limits.
- [x] **Brandyar MCP Server (`/api/mcp`, Streamable HTTP / JSON-RPC 2.0)**: exposes RBAC- and module-filtered **Tools** (`crm_list_deals`, `crm_create_party`, `sales_create_order`, `projects_list_tasks`, `finance_summary`, `workspace_search`) and **Resources** (`brandyar://workspace/overview`, `brandyar://crm/pipeline`, `brandyar://finance/ledger`) so external AI clients (Claude Desktop, Cursor, IDEs, custom agents) can securely operate Brandyar.
- [x] **Agent Governance & Auditability**: tags every MCP tool/resource invocation with `actor_type = 'MCP_AGENT'` and `api_key_id` in `audit_logs` (surfaced in Settings & Platform Admin audit views), with human-approval guardrails blocking immediate order confirmation (`sales:confirm` / `allowSensitiveActions`) unless explicitly authorized.

---

## Phase 5 — Developer Platform & Ecosystem

Goal: Open Brandyar so internal engineers and third-party developers can build modules and integrations safely.

- [ ] **Public REST/Webhook API**: shared `api_keys` auth layer with MCP, OAuth2 apps, per-tenant rate limiting, request logs, incoming/outgoing signed webhooks.
- [ ] **Integration Hub**: payment gateways (Stripe + Iranian gateways like Zarinpal/IDPay via Country Packs), email/SMTP, calendars, e-commerce sync, cloud storage.
- [ ] **Module SDK & Developer Portal**: documented module contracts, sandbox environment, CLI scaffold.
- [ ] **Module Marketplace**: discovery, categories, version compatibility checks, one-click install, free/paid licensing.

---

## Phase 6 — Enterprise, SaaS Billing & Global Expansion

Goal: Scale Brandyar across all three deployment models (**Brandyar Cloud**, **Dedicated Cloud**, **Self-Hosted Enterprise**).

- [ ] **Billing & Subscriptions** (Cloud): Free / Pro / Business / Enterprise plans, usage quotas (users, workspaces, storage, AI, workflows), coupons, international & local gateways.
- [ ] **Platform Administration Console**: super-admin view of tenants, subscriptions, languages, system health, queues, and announcements.
- [ ] **Enterprise Self-Hosted & Compliance**: license/instance activation, one-click backup & restore tooling, SSO/SAML, GDPR data export/deletion workflows, regional data residency, white-label branding.

---

## Recommended Next Action (Post-v1.0 Priorities)

With **Phase 1 Core Foundation**, **Phase 2 Core Modules**, **Phase 3 Operational Modules (3.1 High-Scale Inventory & Procurement, Sales Cancellations/Returns, Complete HR/Payroll & Unified Settings RBAC, Marketing v1, Custom Automation Rules & Logs, CSV Import/Export, and Complete 3.6.1–3.6.3 Online Storefront, Multi-Page Builder, Domains, Payments, Technical SEO, Blog, Product Reviews & Customer Portal)**, and **Phase 4.3 (MCP Server & Scoped API Keys)** complete and production-ready:
1. **Milestone 3.7 — Marketing Growth Suite Completion**: layer dynamic CRM audience segments, discount coupon codes redeemed inside Storefront Checkout, UTM/ROI attribution, and campaign landing pages directly on top of Storefront & Finance.
2. **Phase 4.2 — AI Business Assistant & Semantic Search (PGVector)**: embed workspace records into `pgvector` columns with strict `workspace_id` + RBAC filtering and permission-aware AI insights.
3. **Phase 4.1 — Custom Fields & Dashboards**: workspace-defined custom fields (`custom_field_definitions`, `custom_field_values`) and saved custom views.

