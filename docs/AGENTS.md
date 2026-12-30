# Brandyar — Engineering & Architecture Guide (`AGENTS.md`)

This file defines the canonical engineering, architectural, and design rules for **Brandyar — Business Operating System**. Every contributor and coding agent working on this repository must read and adhere to these invariants alongside:
- `docs/BRANDYAR_CORE_RFC.md` — Core domain model, multi-tenancy, module manifest, event catalog, and dual-market architecture.
- `docs/DESIGN.md` — Apple-inspired visual language, color tokens, typography hierarchy, radius scale, and layout rhythm.
- `docs/DESKTOP_TAURI_GUIDE.md` — Desktop offline-first packaging, PGlite sidecar, LAN Host/Client networking, and Windows/macOS release rules.

---

## 1. Product Identity & Editions

Brandyar is a **modular, extensible, multi-tenant Business Operating System** designed for:
- **Hybrid Businesses:** Supporting physical product/commerce workflows (multi-warehouse inventory, variants, procurement, POS/orders) and service/project delivery workflows (CRM pipeline, contracts, milestones, projects, timesheets, accounting, HR, website/storefront) inside one unified workspace.
- **Dual-Market Operation:** Native support for **Global** (English, LTR, Gregorian calendar, multi-currency FX, EU VAT / Reverse Charge / UAE TRN / ZATCA / UBL e-invoicing) and **Iran/MENA** (Persian, RTL, Jalali/Shamsi calendar, IRT/IRR, Iran VAT/Moadian/Shaparak-ready packs) without forking the codebase.
- **Dual-Edition Delivery (Cloud Pro & Desktop Offline/LAN):**
  - **Cloud / Self-Hosted Pro (`BRANDYAR_EDITION=cloud`):** Standard PostgreSQL 17 (`pg`), multi-tenant SaaS/on-premise hosting, AI Copilot, cloud billing, and public portals/storefronts.
  - **Desktop Edition (`BRANDYAR_EDITION=desktop`, `BRANDYAR_DB_DRIVER=pglite`):** Tauri desktop shell + bundled Node sidecar (`brandyar-server`) + embedded PGlite PostgreSQL + optional **LAN Team Host/Client** networking.

---

## 2. Core Architectural Invariants

1. **Modular Monolith + Event-Driven Backbone:**
   - Keep business modules (`crm`, `sales`, `inventory`, `projects`, `finance`, `contracts`, `automation`, `hr`, `marketing`, `files`, `website`) cleanly bounded under `src/server/*Service.ts` and `src/server/routes/*Routes.ts`.
   - Modules interact via typed domain services and domain events (`<module>.<entity>.<past_tense_action>`), never by bypassing domain logic or coupling tightly across module internals.
   - **Optional Coupling:** Modules such as `inventory`, `projects`, `finance`, `contracts`, and `automation` must fail-safe/skip cleanly when disabled in `workspace_modules`.
2. **Unified Shared Entities:**
   - Never duplicate customer, supplier, or product tables across modules. Use unified `parties` (multi-role: `lead`, `customer`, `vendor`, `partner`) and `catalog_items` (`PHYSICAL_PRODUCT`, `SERVICE`, `DIGITAL`).
3. **Financial Integrity (Non-Negotiable):**
   - Never store monetary amounts as floating-point numbers (`FLOAT` / `REAL`). Store exact minor units (`BIGINT`) or exact `NUMERIC/DECIMAL` alongside ISO currency code and FX rate at issue/settlement.
   - All financial postings must use balanced **Double-Entry Ledger** entries (`journal_entries` + `journal_lines` where total debits equal total credits).
4. **Multi-Tenancy, RBAC & Row-Level Data Scope (IDOR-Safe):**
   - Every business table must include `workspace_id NOT NULL`.
   - Every backend API endpoint must verify authentication, workspace membership, module enablement, and RBAC permission (`src/server/rbac.ts`) before reading or mutating data.
   - **Record Ownership & Data Visibility Scope (`src/server/dataScope.ts`):**
     - Supports extensible string enum `data_scope` (`'all' | 'own'`, extensible to `'team'` / `'department'`) configurable on both `memberships` (`invitations`) and `hr_custom_roles`.
     - Effective scope resolution: `owner` and `admin` always resolve to `'all'`; other roles resolve to `'own'` if either their membership or linked HR custom role is `'own'` (default `'all'` for backward compatibility).
     - Record ownership (`owner_user_id` FK → `users.id`) is tracked on `parties`, `crm_deals`, `sales_orders`, `finance_quotes`, and `invoices` with automatic creator assignment, conversion inheritance (deal → order/quote, quote/order/milestone → invoice), and manager reassignment (`canManageRecordOwners`).
     - When `auth.dataScope === 'own'`, **strict server-side enforcement** is mandatory across workspace state redaction, paginated `recordsQueryService`, global search, CSV exports/imports, contracts, and every read/write/export route (returning HTTP `403` on unauthorized access). Always guard `inArray(...)` against empty ID arrays.
   - Execute multi-module operational cascades (e.g., confirming a Hybrid Sales Order) inside a single database transaction so stock reservation, project creation, invoicing, ledger posting, and audit logging succeed or roll back atomically.
   - Never hardcode secrets, API keys, or credentials in client or repository code.
5. **Dual-Market & Localization Rules:**
   - Store all timestamps in UTC (`TIMESTAMPTZ`). Convert to Jalali or Gregorian strictly in the presentation/reporting layer.
   - Keep tax rules and payment gateways behind pluggable Country Pack providers (`pack-ir-essentials`, `pack-global-standard`) and `src/lib/internationalTax.ts`.
   - Use CSS Logical Properties (`ms-`, `me-`, `ps-`, `pe-`, `start`, `end`, `border-s`, `border-e`, `text-start`, `text-end`) across all UI components so LTR and RTL render identically.
   - Route UI strings through `src/lib/i18n.ts` and errors through `translateError(locale, err)` so Super Admin → Languages & Translation Studio stays authoritative. Preserve user language selection (`brandyar_auth_locale`) prior to sign-in.
6. **Scalable Queries & Lazy Loading Hygiene:**
   - All list/table screens must fetch paged data via `GET /api/workspace/records/:resource` (`COUNT(*)`, `LIMIT`, `OFFSET`, parameterized `ILIKE`, and page-scoped child batch loading) using `usePaginatedQuery` and `PaginationBar`.
   - Cross-module relational pickers must use async `<SearchableSelect />` backed by server search.
   - Any `React.lazy(...)` import MUST match the target module's export shape (`.then((m) => ({ default: m.NamedView }))` for named exports) so production Vite builds never throw runtime `Cannot read properties of undefined (reading 'default')` errors.
7. **Desktop / Offline & LAN Stability Rules:**
   - Every schema migration in `src/db/schema.ts` MUST have a matching idempotent `CREATE TABLE IF NOT EXISTS` / `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` in `src/db/ensureSchema.ts` that runs cleanly on both PostgreSQL 17 and embedded PGlite.
   - Edition-gated Pro/Cloud features (e.g., AI Copilot in `AgentSidebar.tsx`, cloud billing) must explicitly check desktop/offline mode (`src/server/edition.ts` & `src/lib/desktopBridge.ts`) and present the Pro upgrade view rather than opening broken cloud inputs.
   - Desktop connection mode (`local_host` / `lan_client` / `cloud`) is user-owned state and must never silently auto-switch back to `cloud` on transient health/network retries.
   - Release version bumps must stay synchronized across `package.json`, `src-tauri/tauri.conf.json`, and `src-tauri/Cargo.toml`.

---

## 3. Visual & Design System Rules (`docs/DESIGN.md`)

- **Neutral Triad Foundation:** Absolute Black (`#000000`) for showcase chapters, Pale Apple Gray (`#f5f5f7`) for workspace canvas, Pure White (`#ffffff`) for transactional surfaces, Graphite steps (`#1d1d1f`, `#272729`, `#2a2a2c`) for dark overlays and utility panels.
- **Single Blue Accent Family:** Use `#0071e3` (primary actions), `#0066cc` (inline links on light), and `#2997ff` (accents/links on dark). Do not introduce competing decorative accent palettes.
- **Simplified Workspace Chrome & Mandatory Segmented Tab Standard:**
  - Keep `Sidebar.tsx` and `TopBar.tsx` calm and uncluttered (compact icon-only triggers where appropriate, concise primary CTA, grouped navigation in `src/lib/navigation.ts`).
  - **All section sub-tabs and filter tab bars** (`SectionSubTabBar.tsx`, `SalesView`, `FinanceView`, `SettingsView`, etc.) MUST use the exact unified segmented control pattern: container `inline-flex items-center gap-1 p-1 bg-[#e8e8ed]/80 rounded-full`, buttons `px-3.5 py-1.5 text-[12.5px] font-medium rounded-full transition-all whitespace-nowrap`, active `bg-white text-[#1d1d1f] shadow-[0_1px_4px_rgba(0,0,0,0.08)]`, inactive `text-[#6e6e73] hover:text-[#1d1d1f]`. Never introduce taller or differently colored tab styles.
- **Purposeful Radius Tiers:**
  - `980px` (`rounded-full`): primary/secondary action capsules, segmented controls, and **all single-line form `<input>` and `<select>` fields** (soft `#f5f5f7`/white fill, `#d2d2d7` hairline border, `#0071e3` focus ring, `px-4` horizontal inset). Never wrap static metadata in pill badges; render static metadata as quiet unboxed text with `·` separators.
  - `18px`–`22px`: cards, tables, configurator panels (`#d2d2d7` hairline border), and **multi-line `<textarea>` fields**.
  - `28px`: hero/showcase spotlight chapters.
  - `50%`: circular icon buttons.
- **Typography & Tabular Discipline:** Pair SF Pro Display / SF Pro Text (EN) and Vazirmatn (FA) with `IBM Plex Mono` and `tabular-nums` on all prices, dates, quantities, SKUs, and ledger columns.
- **Clean UI:** Never expose raw database status indicators, fake telemetry tickers, or internal system debug banners inside end-user UI.
- **Responsive & Mobile Ergonomics Standard (Mandatory across all views):**
  1. **Calm TopBar & Sidebar Theme Placement:** Do not place theme toggles or redundant navigation buttons in `TopBar.tsx`. Keep the Light/Dark theme switch inside `Sidebar.tsx` (footer + user profile menu) and Settings. On mobile (`< lg`), `TopBar` shows only the concise active page title plus essential actions (Search, Notifications, Quick Create `+`).
  2. **Thumb-Zone Mobile Bottom Tab Bar (`< lg`):** Render a fixed frosted-glass bottom navigation bar (`MobileBottomNav.tsx`, `60px + safe-area-inset-bottom`) with 5 balanced destinations: Overview, Tasks, AI Assistant (center), CRM (or first enabled primary module), and Menu (opens mobile Sidebar drawer). Ensure `<main>` carries matching bottom clearance (`pb-24 lg:pb-10`) and full-screen AI adjusts viewport height cleanly above the bottom bar.
  3. **Table-to-Card Rule (`< md` / `< 768px`):** Never force users into cramped horizontal table scrolling on mobile phones for record lists. Use `<ResponsiveDataView />` so desktop (`>= md`) displays full tabular grids (`tabular-nums`) while mobile (`< md`) automatically switches to stacked, readable single-column cards with title, key metrics, unboxed metadata (`·` separators), and touch-friendly actions.
  4. **Collapsible Filter Bar Rule:** Never leave multi-field filter rows permanently expanded on mobile. Use `<CollapsibleFilterBar />` showing a single search row + a compact **Filters** toggle button with active filter count (`Filters (2)`) and one-tap **Clear filters** reset.
  5. **Single-Line Scrollable Sub-Tabs & Compact KPI Grids:** Section sub-tabs (`SectionSubTabBar.tsx`) must remain single-line with smooth touch scrolling (`.no-scrollbar`) and auto-centered active item. Top KPI metric strips must collapse to `grid-cols-2 lg:grid-cols-4` on mobile instead of tall single-column stacks.
  6. **Bottom Sheets, Touch Hitboxes & iOS Hygiene:** Drawers and detail panels use `<ResponsiveSheet />` (bottom sheet `rounded-t-[24px]` on mobile, side drawer/modal on desktop). Maintain $\ge 44\text{px}$ mobile touch hitboxes, `16px` mobile input font size (preventing iOS Safari auto-zoom), `env(safe-area-inset-bottom)` clearance, and full RTL/LTR CSS Logical Properties across all 5 languages.

---

## 4. Directory Conventions

- `/docs/` — `AGENTS.md`, `BRANDYAR_CORE_RFC.md`, `DESIGN.md`, `DESKTOP_TAURI_GUIDE.md`, `DEPLOYMENT_COOLIFY.md`, `GLOBAL_EDITION_ROADMAP.md`, `ROADMAP.md`.
- `/src/types/` — Shared TypeScript domain contracts (`os.ts`, etc.).
- `/src/lib/` — Formatting, i18n (`i18n.ts`), navigation (`navigation.ts`), permissions (`permissions.ts`), international tax (`internationalTax.ts`), desktop bridge (`desktopBridge.ts`), storefront themes (`storefrontThemes.ts`), and API client (`api.ts`).
- `/src/store/` — Workspace state & API mutations (`useWorkspaceStore.tsx`).
- `/src/components/` — OS Shell (`Sidebar.tsx`, `TopBar.tsx`, `SectionSubTabBar.tsx`, `CommandPalette.tsx`, `AgentSidebar.tsx`), Auth & Public views (`AuthScreen`, `PublicLeadFormScreen`, `PublicCustomerPortalScreen`, `PublicInvoicePayScreen`, `PublicStorefrontScreen`), reusable UI primitives (`/ui/*`), and module views (`/views/*`).
- `/src/db/` — PostgreSQL/PGlite schema (`schema.ts` — 77 tables), Drizzle connection driver (`index.ts`), idempotent boot DDL (`ensureSchema.ts`), and `drizzle.config.ts`.
- `/src/server/` — Native auth (`auth.ts`), RBAC (`rbac.ts`), row-level data scoping (`dataScope.ts`), edition gating (`edition.ts`), modular domain services (`workspaceService.ts`, `crmPipelineService.ts`, `financeService.ts`, `contractsService.ts`, `recordsQueryService.ts`, `accountAndSearchService.ts`, `csvAndRecoveryService.ts`, `platformService.ts`, `websiteService.ts`, `eInvoiceService.ts`, `fxService.ts`, `treasuryService.ts`, `procurementService.ts`, `projectsService.ts`, `filesService.ts`, `growthAndOpsService.ts`, `agentService.ts`, `mcpService.ts`, etc.), and modular Express routers (`/routes/*`).
- `/server.ts` — Express API server mounting Vite middleware in dev and serving production static assets with graceful shutdown.
- `/src-tauri/` & `/scripts/build-desktop-sidecar.mjs` — Tauri desktop app, Windows NSIS installer hooks, sidecar bundler, and PGlite desktop packaging.
- `/Dockerfile`, `/.dockerignore`, `/docker-compose.yml` — Debian 12 (`node:22-bookworm-slim`) non-root production build and one-command Coolify / On-Premise deployment bundle.

---

## 5. Self-Hosted, Desktop & On-Premise Architecture Rules (Zero Cloud Lock-in)

1. **Dual-Driver PostgreSQL + PGlite:** Runs identically on Coolify (`PGVector 17`), local Docker Compose, enterprise on-premise PostgreSQL (`DATABASE_URL`), or embedded desktop PGlite (`BRANDYAR_DB_DRIVER=pglite`) with automatic boot initialization (`ensureSchema.ts`).
2. **Native Pluggable Auth:** Built-in Email + Password (`crypto.scrypt` salted hashes) + database-backed HMAC-signed Bearer sessions with zero dependency on external cloud auth providers, zero-SMTP invite/reset flows, and production-ready Sign-In defaults.
3. **Container-First & Desktop-Ready Packaging:** Maintain a clean Debian 12 (`node:22-bookworm-slim`) non-root `Dockerfile` and `docker-compose.yml` alongside the Tauri desktop build pipeline so clients can deploy in the cloud, inside private/air-gapped networks, or on local office LANs with zero data leaving their infrastructure.


