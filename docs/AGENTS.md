# Brandyar — Engineering & Architecture Guide (`AGENTS.md`)

This file defines the canonical engineering, architectural, and design rules for **Brandyar — Business Operating System**. Every contributor and coding agent working on this repository must read and adhere to these invariants alongside:
- `docs/BRANDYAR_CORE_RFC.md` — Core domain model, multi-tenancy, module manifest, event catalog, and dual-market architecture.
- `docs/DESIGN.md` — Apple-inspired visual language, color tokens, typography hierarchy, radius scale, and layout rhythm.

---

## 1. Product Identity & Scope

Brandyar is a **modular, extensible, multi-tenant Business Operating System** designed for:
- **Hybrid Businesses:** Supporting both physical product/commerce workflows and service/project delivery workflows within one unified workspace.
- **Dual-Market Operation:** Native support for both **Global** (English, LTR, Gregorian calendar, USD/EUR, international tax/payment packs) and **Iran/MENA** (Persian, RTL, Jalali/Shamsi calendar, IRT/IRR, Iran VAT/Moadian/Shaparak-ready packs) without forking the codebase.

---

## 2. Core Architectural Invariants

1. **Modular Monolith + Event-Driven Backbone:**
   - Keep business modules (`crm`, `sales`, `inventory`, `projects`, `finance`, `automation`, `hr`, `marketing`) cleanly bounded.
   - Modules interact via typed domain services and domain events (`<module>.<entity>.<past_tense_action>`), never by bypassing domain logic or coupling tightly across module internals.
   - **Optional Coupling:** Modules such as `inventory`, `projects`, `finance`, and `automation` must fail-safe/skip cleanly when disabled in `workspace_modules`.
2. **Unified Shared Entities:**
   - Never duplicate customer, supplier, or product tables across modules. Use unified `parties` (multi-role: `lead`, `customer`, `vendor`, `partner`) and `catalog_items` (`PHYSICAL_PRODUCT`, `SERVICE`, `DIGITAL`).
3. **Financial Integrity (Non-Negotiable):**
   - Never store monetary amounts as floating-point numbers (`FLOAT` / `REAL`). Store exact minor units (`BIGINT`) or exact `NUMERIC/DECIMAL` alongside ISO currency code and exchange rate.
   - All financial postings must use balanced **Double-Entry Ledger** entries (`journal_entries` + `journal_lines` where total debits equal total credits).
4. **Multi-Tenancy & Security:**
   - Every business table must include `workspace_id NOT NULL`.
   - Every backend API endpoint must verify authentication, workspace membership, module enablement, and RBAC permission before reading or mutating data.
   - Execute multi-module operational cascades (e.g., confirming a Hybrid Sales Order) inside a single database transaction so stock reservation, project creation, invoicing, ledger posting, and audit logging succeed or roll back atomically.
   - Never hardcode secrets, API keys, or credentials in client or repository code.
5. **Dual-Market & Mandatory 100% Localization Rules (Every Phase):**
   - Store all timestamps in UTC (`TIMESTAMPTZ`). Convert to Jalali or Gregorian strictly in the presentation/reporting layer.
   - Keep tax rules and payment gateways behind pluggable Country Pack providers (`pack-ir-essentials`, `pack-global-standard`).
   - Use CSS Logical Properties (`ms-`, `me-`, `ps-`, `pe-`, `start`, `end`, `border-s`, `border-e`, `text-start`, `text-end`) across all UI components so LTR and RTL render identically.
   - **Zero Hardcoded UI Strings (Strict DoD):** Every new UI label, sidebar/module name, form placeholder, status, notice, and mapped client/server error introduced in any phase—including `AuthScreen` and standalone public screens like `PublicLeadFormScreen`—must be added to `src/lib/i18n.ts` under its `UiCategory` (`navigation`, `modules`, `auth`, `crm`, `operations`, `settings`, `platform`, `errors`) so it automatically appears in **Super Admin → Languages & Translation Studio**. Always route errors through `translateError(locale, err)` and preserve user language selection (`brandyar_auth_locale`) prior to sign-in.
6. **Scalable Queries: Server-Side Pagination & Searchable Relational Pickers:**
   - All list/table screens must fetch paged data from PostgreSQL via `GET /api/workspace/records/:resource` (`COUNT(*)`, `LIMIT`, `OFFSET`, parameterized `ILIKE`, and page-scoped child batch loading) using `usePaginatedQuery` and `PaginationBar`.
   - All foreign-key / cross-module form fields (Party, Product/Service Catalog, Project, Ledger Account, etc.) must use the async `<SearchableSelect />` combobox backed by the same server search endpoint—never unsearchable static `<select>` lists.

---

## 3. Visual & Design System Rules (`docs/DESIGN.md`)

- **Neutral Triad Foundation:** Absolute Black (`#000000`) for showcase chapters, Pale Apple Gray (`#f5f5f7`) for workspace canvas, Pure White (`#ffffff`) for transactional surfaces, Graphite steps (`#1d1d1f`, `#272729`, `#2a2a2c`) for dark overlays and utility panels.
- **Single Blue Accent Family:** Use `#0071e3` (primary actions), `#0066cc` (inline links on light), and `#2997ff` (accents/links on dark). Do not introduce competing decorative accent palettes.
- **Purposeful Radius Tiers:**
  - `980px` (`rounded-full`): primary/secondary action capsules, segmented controls, and **all single-line form `<input>` and `<select>` fields** (matching the header search pill: soft `#f5f5f7`/white fill, `#d2d2d7` hairline border, `#0071e3` focus ring, `px-4` horizontal inset). Never wrap static metadata in pill badges; render static metadata as quiet unboxed text with `·` separators.
  - `18px`–`22px`: cards, tables, configurator panels (`#d2d2d7` hairline border), and **multi-line `<textarea>` fields** (preventing text clipping on tall boxes while harmonizing with pill inputs).
  - `28px`: hero/showcase spotlight chapters.
  - `50%`: circular icon buttons.
- **Typography & Tabular Discipline:** Pair SF Pro Display / SF Pro Text (EN) and Vazirmatn (FA) with `IBM Plex Mono` and `tabular-nums` on all prices, dates, quantities, SKUs, and ledger columns.
- **Clean UI:** Never expose raw database status indicators, fake telemetry tickers, or internal system debug banners inside end-user UI.

---

## 4. Directory Conventions

- `/docs/BRANDYAR_CORE_RFC.md` — Core architecture RFC (source of truth for domain entities & events).
- `/docs/DESIGN.md` — Design system specification.
- `/src/types/` — Shared TypeScript domain contracts.
- `/src/lib/` — Formatting, i18n, calendar/currency helpers, and client utilities.
- `/src/components/` — OS Shell (`Sidebar`, `TopBar`, `CommandPalette`), Auth/Public views (`AuthScreen`, `PublicLeadFormScreen`), and module views (`/views/*`).
- `/src/db/` — PostgreSQL schema (`schema.ts` — 54 tables), Drizzle connection pool (`index.ts`), idempotent boot DDL (`ensureSchema.ts`), and `drizzle.config.ts`.
- `/src/server/` — Native auth (`auth.ts`), modular transactional domain services (`workspaceService.ts`, `financeService.ts`, `inventoryService.ts`, `hrService.ts`, `marketingService.ts`, `mcpService.ts`, `automationService.ts`, `csvService.ts`, `storageService.ts`), and background platform helpers.
- `/server.ts` — Express API server mounting Vite middleware in dev and serving production static assets with graceful shutdown.
- `/Dockerfile`, `/.dockerignore`, `/docker-compose.yml` — Debian 12 (`node:22-bookworm-slim`) non-root production build (`npm ci --legacy-peer-deps`) and one-command Coolify / On-Premise deployment bundle (`/docs/DEPLOYMENT_COOLIFY.md`).

---

## 5. Self-Hosted & On-Premise Architecture Rules (Zero Cloud Lock-in)

1. **Standard PostgreSQL + Drizzle ORM:** Runs identically on Coolify (`PGVector 17`), local Docker Compose, or enterprise on-premise PostgreSQL servers via `DATABASE_URL` (auto-initializing `pgvector` and schema tables on boot).
2. **Native Pluggable Auth:** Built-in Email + Password (`crypto.scrypt` salted hashes) + database-backed HMAC-signed Bearer sessions with zero dependency on external cloud auth providers, zero-SMTP invite/reset flows, and production-ready Sign-In defaults.
3. **Container-First Packaging:** Maintain a clean Debian 12 (`node:22-bookworm-slim`) non-root `Dockerfile` (using `--legacy-peer-deps` for lockstep Vite 8 + Drizzle Kit installs) and `docker-compose.yml` so clients can deploy inside private or air-gapped networks with zero data leaving their infrastructure.

