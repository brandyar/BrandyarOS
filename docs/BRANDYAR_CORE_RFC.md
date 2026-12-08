# Brandyar — Core Architecture RFC (v1.0)

**Status:** Implemented v1.0 Core + Active Phase 3 & Phase 4 Extensions (see `docs/ROADMAP.md`)  
**Target Segments:** Hybrid Businesses (Service + Product/Commerce)  
**Target Markets:** Dual-Market Native (Global + Iran/MENA)  
**Architecture Style:** Modular Monolith + Event-Driven Backbone (Transactional Outbox)

---

## 0. Hybrid Golden Flow (MVP North Star)

The entire Phase 1 MVP is validated around one connected, end-to-end operational loop that works seamlessly for both service-based and product-based businesses:

1. A contact/company is registered in **CRM** (`parties` unified entity).
2. A **Hybrid Sales Order** is created in **Sales** combining:
   - Physical product line items (e.g., hardware/goods), and/or
   - Service line items (e.g., implementation, consulting, setup).
3. Upon confirming the order (`sales.order.confirmed`), the Core Event Bus fans out asynchronously to every enabled module:
   - **Inventory** *(if enabled)*: Reserves/deducts stock for physical items and raises `inventory.stock.low` if below threshold.
   - **Projects** *(if enabled)*: Auto-creates a delivery project and starter tasks from the service's template.
   - **Finance** *(if enabled)*: Issues a tax-compliant invoice (using the active Country Pack's TaxEngine) and posts balanced **Double-Entry Journal Entries**.
   - **Core Activity & Audit**: Logs the full traceable chain on the customer's unified timeline and immutable audit log.
4. Recording payment in **Finance** emits `finance.invoice.paid`, settles the Accounts Receivable ledger entry, updates the Order payment state, and updates Overview KPIs.

---

## 1. Core & Shared Domain Model (ERD)

To prevent data silos across modules, PostgreSQL tables are divided into **Core/Shared schemas** and **Module-scoped schemas**. Every tenant-owned table enforces `workspace_id NOT NULL` with PostgreSQL **Row-Level Security (RLS)**.

### 1.1 Tenant, Identity & Access Layer (`core_*`)

| Entity | Responsibility & Key Fields |
| :--- | :--- |
| `workspaces` | Tenant root: `id`, `slug`, `name`, `default_locale` (`en`, `fa`), `direction` (`ltr`, `rtl`), `calendar_system` (`gregorian`, `jalali`), `default_currency` (`USD`, `IRR`, `IRT`, `EUR`), `timezone`, `fiscal_year_start_month`, `plan_id` |
| `users` | Global user identity (a single user can belong to multiple workspaces with distinct roles) |
| `memberships` | Connects `user_id` to `workspace_id` with `status` (`active`, `invited`, `suspended`) and `manager_membership_id` |
| `teams` & `team_members` | Organizational departments/units supporting team-scoped record visibility |
| `roles` & `permissions` | Fine-grained RBAC with `module:resource:action` keys (e.g., `finance:invoice:approve`) and record scope (`ALL \| TEAM \| OWN`) |
| `workspace_modules` | Active modules per workspace: `module_id`, `enabled`, `version`, `config_json`, `installed_at` |
| `workspace_packs` | Installed localization/compliance packs (e.g., `pack-global-standard`, `pack-ir-essentials`) |
| `audit_logs` | Immutable append-only log: `actor_type` (`USER \| AUTOMATION \| AI_AGENT \| SYSTEM`), `actor_id`, `action`, `entity_type`, `entity_id`, `before_json`, `after_json`, `ip_address`, `created_at` |
| `outbox_events` | **Transactional Outbox** guaranteeing at-least-once event delivery without dual-write data loss |

### 1.2 Shared Business Entities (`shared_*`)

1. **`parties` (Unified Contacts & Organizations):**
   - Single record per person or company with composable role flags (`is_lead`, `is_customer`, `is_vendor`, `is_partner`).
   - Ensures CRM clients, Sales buyers, Finance ledger counterparties, and Inventory suppliers share one source of truth.
2. **`catalog_items` (Unified Product & Service Catalog):**
   - `item_type`: `PHYSICAL_PRODUCT | SERVICE | DIGITAL | BUNDLE`
   - Physical items enable `track_inventory = true` and `reorder_point`.
   - Service items reference `default_project_template_id` for automatic delivery task generation.
3. **`activities` (Unified Timeline):**
   - Polymorphic notes, calls, emails, attachments, and automated system logs (`entity_type` + `entity_id`).
4. **`custom_field_definitions` + `custom_fields (JSONB)`:**
   - Workspace-defined custom schemas validated at the API layer and indexed via PostgreSQL GIN indexes.
5. **Money & Double-Entry Financial Standard:**
   - Monetary amounts are never stored as floating-point values; always `amount_minor: BIGINT` + `currency_code: CHAR(3)` + `exchange_rate: NUMERIC(18,8)`.
   - Finance is built from Day 1 on an immutable **Double-Entry Ledger** (`ledger_accounts`, `journal_entries`, `journal_lines`).

---

## 2. Module Contract & Manifest

Every internal and future third-party Marketplace module registers via a strict declarative manifest:

- **Identity & Dependencies:** `id`, `version`, `dependencies` (hard requirements), and `optionalDependencies` (graceful enhancement via events).
  - *Example:* `sales` requires `core` + `crm`, while `inventory` and `projects` are **optional**. Disabling `inventory` for a service agency works cleanly without broken references or dead UI.
- **Permissions Declaration (`permissions[]`):** Auto-registers module capabilities in the Workspace RBAC matrix upon enablement.
- **Navigation & UI Extension Slots (`navigation[]`, `uiSlots[]`):** Declares sidebar entries, detail-page tabs (e.g., Finance injecting an Invoices tab into Party Detail), and dashboard widgets.
- **Event Contract (`emits[]`, `subscribes[]`):** Explicit schemas for all published and consumed domain events.
- **AI Tools (`aiTools[]`):** Permission-gated tool definitions (compatible with MCP/Tool Calling) with explicit `requiresUserConfirmation` flags for write operations.

---

## 3. Core Event Catalog (Phase 1)

Naming standard: `<module>.<entity>.<past_tense_action>`  
Envelope fields: `event_id`, `workspace_id`, `occurred_at`, `actor`, `correlation_id`, `payload`

| Event | Producer | Automated Reactions (If Module Enabled) |
| :--- | :--- | :--- |
| `crm.deal.won` | CRM | **Sales:** Draft order creation · **Activity:** Customer timeline entry |
| `sales.order.confirmed` | Sales | **Inventory:** Reserve/deduct physical SKU stock · **Projects:** Create delivery project & tasks for services · **Finance:** Issue invoice & post Double-Entry journal lines |
| `inventory.stock.low` | Inventory | **Automation/Notifications:** Alert operations & optionally create procurement task |
| `finance.invoice.paid` | Finance | **Sales:** Mark order paid · **Finance:** Post Debit Cash / Credit AR ledger entry · **CRM:** Update customer lifetime value (LTV) |
| `projects.project.completed` | Projects | **Sales/Finance:** Trigger final milestone billing · **Activity:** Log completion |
| `core.module.toggled` | Core | Update Workspace navigation, RBAC permission matrix, and event subscriptions |

---

## 4. Security, Multi-Tenancy & Dual-Market Rules

### 4.1 Defense-in-Depth Security
- **PostgreSQL RLS:** Every API request sets `app.current_workspace_id` on the transaction session after auth verification, enforcing tenant isolation physically at the database engine level.
- **Request Guard Pipeline:** `Authentication` → `Workspace Membership` → `Module Enabled Check` → `RBAC Permission + Scope (ALL/TEAM/OWN)` → `Audit Log`.

### 4.2 Dual-Market Engineering Standards (Global + Iran)
- **Timestamps & Calendars:** Persist 100% of timestamps in `TIMESTAMPTZ (UTC)`. Convert to **Gregorian** or **Jalali (Shamsi)** strictly in the presentation and reporting `CalendarEngine`, supporting configurable fiscal year starts.
- **Bidirectional UI (LTR / RTL):** All UI components strictly use CSS Logical Properties (`margin-inline`, `padding-inline`, `inset-inline-start/end`, `text-start/end`) so switching between English and Persian requires zero layout overrides.
- **Pluggable Tax & Payment Providers:** Core defines `TaxEngine` and `PaymentGateway` interfaces. Market specifics live in installable Country Packs:
  - **Global Pack:** International VAT/Sales Tax rules, Stripe/PayPal gateways, ISO invoice numbering.
  - **Iran Pack:** 10% VAT compliance, Moadian-ready invoice schema, Shaparak/Zarinpal payment adapters, IRR/IRT display modes.
