# 05 — Dual-Market Localization, Tax Compliance & Enterprise Security

> **Role of this document:** Provides concrete, verifiable technical proof for two high-trust sections on `brandyar.com`: **"Built for Iran & Global Markets"** and **"Enterprise Security, Access Control & Data Sovereignty"**.

---

## 1. Dual-Market & Multi-Country Architecture

Brandyar is not a Western SaaS hastily translated with broken RTL, nor a local legacy program incapable of global expansion. Dual-market DNA is baked into its database schema, formatting layer, and tax engines.

### 14 Preconfigured Country Profiles (+ Custom Region)
New workspaces auto-detect region/locale or select from **14 built-in country profiles** (plus `OTHER` custom configuration):
- **Middle East & Regional:** Iran (`IR`), United Arab Emirates (`AE`), Turkey (`TR`), Saudi Arabia (`SA`), Qatar (`QA`), Oman (`OM`), Iraq (`IQ`)
- **Europe:** Germany (`DE`), United Kingdom (`GB`), France (`FR`), Netherlands (`NL`)
- **North America & APAC:** United States (`US`), Canada (`CA`), Australia (`AU`), Singapore (`SG`)

Each country profile automatically configures default currency, VAT/tax rate, tax label (e.g., `مالیات بر ارزش افزوده`, `VAT`, `GST`, `Sales Tax`, `KDV`), calendar system, and regional e-invoicing profile.

### 9 Supported Currencies + Multi-Currency FX Engine
- **Currencies:** Iranian Toman (`IRT`), US Dollar (`USD`), Euro (`EUR`), UAE Dirham (`AED`), British Pound (`GBP`), Turkish Lira (`TRY`), Saudi Riyal (`SAR`), Canadian Dollar (`CAD`), Australian Dollar (`AUD`).
- **Real FX Mechanics:**
  - Every monetary record is stored in integer cents/micros to eliminate floating-point rounding drift.
  - Workspaces maintain configurable live exchange rates (`fxService`).
  - Invoices capture the exchange rate at issuance; payments calculate and post realized **FX Gain/Loss** journal lines automatically when settled at a different rate.

### Calendars, Languages & Custom Translation Studio
- **Dual Calendars:** Seamless switching between **Jalali (شمسی)** and **Gregorian (میلادی)** across date pickers, invoices, checks, payslips, and financial reports.
- **Native Bilingual UI:** Full Persian (`FA`, RTL) and English (`EN`, LTR) built in, plus a live **Translation Studio** in Platform Admin that allows enterprise deployments to customize labels or add additional languages dynamically.

---

## 2. Real E-Invoicing & Regional Tax Compliance

Brandyar includes dedicated server-side compliance generators (`eInvoiceService.ts` & `treasuryService.ts`):

| Standard / Region | Shipped Technical Implementation |
| :--- | :--- |
| **Iran Tax System (سامانه مودیان — `ir_moadian`)** | Implements the official **Verhoeff Check-Digit Algorithm** to compute valid **22-character Moadian Tax IDs**, maps taxpayer memory IDs, buyer economic/national codes, VAT breakdowns, and tracks e-invoice submission states (`draft`, `ready`, `submitted`, `accepted`, `rejected`). |
| **European Union (`global_ubl` / PEPPOL)** | Generates compliant **PEPPOL BIS Billing 3.0 (UBL 2.1 XML)** electronic invoices with supplier/buyer VAT IDs, tax category codes, and **EU Reverse Charge** handling. |
| **Saudi Arabia (ZATCA Phase 1/2 Ready)** | Generates **ZATCA TLV Base64 QR Code** strings (Seller Name, VAT Number, Timestamp, Invoice Total, VAT Total) plus structured XML output ready for invoice printing. |
| **UAE / Turkey / Global VAT** | Supports TRN/Tax Registration Numbers, configurable default & line-item tax rates, tax-exclusive/inclusive calculations, and downloadable tax summaries. |

---

## 3. Enterprise Security, Governance & Access Control

Brandyar is engineered with server-authoritative security rather than UI-only hiding:

### A. 3-Level Row-Level Data Visibility Scope & Task Delegation Governance (`data_scope`)
One of the most requested real-world features for growing organizations—implemented end-to-end across database, API, search, CSV exports, tasks, and AI Copilot:
- **Automatic Record Ownership (`owner_user_id`):** Every Customer/Party, Deal, Quote, Sales Order, and Invoice records its responsible owner automatically upon creation (with manager ability to reassign ownership within their authorized boundary).
- **Three Clear Visibility Modes (Configurable per HR Role OR overridden per Team Member):**
  1. **`all` (کل سازمان / Organization-Wide Access):** For founders, admins, and executives — full visibility across all departments and records with instant filtering by department or team member.
  2. **`department` (دپارتمان خودم / Own Department & Team):** Connected natively to Brandyar's HR Departments & Department Managers — department heads and team leads see records, customers, orders, invoices, and tasks across their own department and can assign work strictly to teammates within that department.
  3. **`own` (فقط خودم / Own Records Only):** For individual reps — enforced strictly on the server across:
     - CRM Parties & Deals lists
     - 360° Customer Drawer & direct detail URLs (`403 Forbidden` if another user's record ID is guessed)
     - Sales Quotes, Sales Orders, Related Invoices & Contracts
     - Central Tasks, Global Workspace Search & CSV Exports
     - AI Copilot tool queries
- **Creator Accountability & Safe Task Deletion:** Users always retain visibility into tasks they created and delegated to teammates (in a dedicated **Delegated by Me** view), while deleting a task is protected on the server so only the task creator, the relevant department manager, or an organization admin can remove it.
- **Zero Leakage Guarantee:** Because filtering happens in server-side SQL/service queries (`dataScope.ts` & `rbac.ts`), restricted users cannot view unauthorized records even by inspecting network requests or asking the AI assistant.

### B. Granular Module RBAC & Custom Roles
- Built-in system roles (`Owner`, `Admin`, `Manager`, `Sales`, `Finance`, `Operations`, `Member`) plus unlimited **Custom Workspace Roles**.
- Per-module permission matrices (`crm:read`, `crm:write`, `sales:write`, `finance:read`, `finance:write`, `hr:write`, `inventory:write`, `automation:write`, etc.) verified on every backend API route.

### C. Authentication, Multi-Tenancy, Real-Time Sync & Auditability
- **Multi-Tenant Isolation:** Every single one of Brandyar's **78 relational tables** is scoped strictly by `workspace_id`, guaranteeing mathematical tenant isolation on shared cloud deployments.
- **Real-Time Multi-User Sync (Authenticated SSE):** Teammates working simultaneously on Cloud or Office LAN receive instant workspace updates via authenticated Server-Sent Events (`/api/workspace/events`) without manual page refreshes, while respecting each user's RBAC & Data Scope.
- **Native Password Hashing & Signed Sessions:** Uses Node.js native cryptographic `scrypt` password hashing with per-user salts, HMAC-signed HTTP-only session cookies, and API rate limiting (`rateLimit.ts`).
- **Immutable Audit Logs:** Every sensitive operation—including role changes, invoice postings, check transitions, API key creation, and AI Copilot actions—is recorded in the workspace Audit Log with actor, timestamp, and payload metadata.
- **Scoped API Keys:** External integrations and MCP clients authenticate using prefix-hashed Scoped API Keys restricted to explicit permission scopes (revokable in one click).

### D. Zero Cloud Lock-In & Full Data Sovereignty
- Unlike SaaS platforms that hold your business data hostage behind proprietary exports:
  - Run 100% locally on your own computer/office LAN (`PGlite`).
  - Export full CSV reports across CRM, Sales, Inventory, Contracts, and Finance.
  - Export/import complete **Workspace Snapshots** between Cloud (`my.brandyar.com`) and Desktop Offline whenever you choose.
