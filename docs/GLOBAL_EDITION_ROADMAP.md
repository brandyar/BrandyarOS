# Brandyar Global Edition — Strategic Roadmap

This roadmap defines the phased execution plan to elevate **Brandyar Business OS** into a globally competitive ERP/CRM/Commerce platform ready for international teams across North America, Europe, UK, GCC/MENA, and APAC — while maintaining full backward compatibility with existing Persian/Iranian workspaces and Desktop Offline mode.

---

## Phase Overview

| Phase | Focus Pillar | Target Scope | Status |
| :--- | :--- | :--- | :--- |
| **Phase 1** | **True Multi-Currency & Live FX Engine** | Workspace-configurable & live market FX rates, party preferred billing currency, invoice FX rate lock at issue, automatic realized FX Gain/Loss double-entry posting (`4200` / `5900`), and Settings FX manager UI. | **Completed** |
| **Phase 2** | **International Tax & Global Standard Invoicing** | English-first & multilingual invoice/quote PDF templates, customer Tax IDs (EU VAT / UAE TRN / UK VAT / US EIN), EU Reverse Charge & zero-rated export rules, UBL 2.1 / Peppol BIS 3.0 & ZATCA QR/XML e-invoice export packs, and clean global defaults (English + Gregorian + USD/EUR). | Next Up |
| **Phase 3** | **Global Payments & Subscription Polish** | End-to-end Stripe & PayPal subscription lifecycle (webhooks, proration, portal, invoices), Stripe Tax / VAT calculation, direct one-click payment links on customer invoices, and multi-currency settlement reconciliation. | Planned |
| **Phase 4** | **100% Global Localization, Onboarding & Legal** | Audit & eliminate every stray Persian string or Jalali date fallback in Global/English mode across Auth, Onboarding, Transactional Emails, Storefront, Customer Portal, Desktop Boot/Update UI, and full GDPR/Privacy/Terms compliance pages. | Planned |
| **Phase 5** | **Global Ecosystem Integrations & Agentic Workflows** | Outbound signed Webhooks & Zapier/Make triggers, Slack & WhatsApp notifications, Google Workspace / Microsoft 365 Email & Calendar sync, and expanded multi-step Agentic Copilot workflows. | Planned |

---

## Detailed Phase Breakdown

### Phase 1 — True Multi-Currency & Live FX Engine (Completed)
**Goal**: Eliminate static hardcoded exchange rates and enable real multi-currency operations with auditable FX accounting.

- [x] **Database Schema (`workspace_fx_rates`, `parties`, `invoices`)**
  - Add `workspace_fx_rates` table storing per-workspace rates per 1 USD, source (`live` | `manual` | `default`), `updated_at`, and `updated_by_name`.
  - Add `preferred_currency` on `parties` so international clients/vendors carry their billing currency.
  - Add `currency_code`, `fx_rate_micros` (exact integer rate locked at issue), and `fx_gain_loss_cents` on `invoices`.
- [x] **Live & Manual FX Service (`src/server/fxService.ts`)**
  - Trusted server-side live FX sync (`https://open.er-api.com/v6/latest/USD`) with strict allowlist, timeout, and schema validation (zero SSRF).
  - Manual override support so finance teams can lock corporate treasury rates or local market rates (e.g., IRT).
  - Realized FX Gain/Loss computation on invoice settlement: automatically posts balanced double-entry journal lines to `4200` (FX Gain) or `5900` (FX Loss) when settlement FX differs from invoice issue FX.
- [x] **API Routes & Workspace Sync**
  - `GET /api/workspace/fx-rates` — fetch merged workspace FX rates & metadata.
  - `PUT /api/workspace/fx-rates` — save manual FX rate overrides (`settings:manage` or `finance:pay`).
  - `POST /api/workspace/fx-rates/sync` — sync live global FX rates (`settings:manage` or `finance:pay`, rate-limited).
  - Include `config.fxRates` in `getWorkspaceState()`, sync dynamically into client `formatMoney()` / `currencyInputToUsd()`, and connect Brandyar AI Copilot to live workspace FX rates.
- [x] **UI Experience**
  - **Settings → General → Multi-Currency & Live FX Rates** panel with 1-click Live Sync, manual overrides, source indicators, and last-synced timestamps.
  - **CRM Party Profile**: selectable Preferred Billing Currency per customer/vendor.
  - **Finance Invoices**: display locked invoice billing currency & realized FX Gain/Loss when applicable.

---

### Phase 2 — International Tax & Global Standard Invoicing
**Goal**: Make every Brandyar invoice legally valid and executive-ready across US, EU, UK, UAE, Saudi Arabia, and global B2B trade.

- [ ] **Customer Tax Profiles**: Add `tax_id`, `tax_country_code`, and `tax_exempt_reason` (e.g., EU Intra-Community Reverse Charge, Export Zero-Rated) on CRM `parties`.
- [ ] **Smart Tax Engine**:
  - Automatic Reverse Charge (`0%` VAT + legal reverse-charge notice) for cross-border EU B2B invoices with verified VAT ID format.
  - Per-line tax rate overrides (standard, reduced, zero-rated, exempt) on Quotes & Invoices.
- [ ] **Executive Multilingual Print/PDF Invoice Layout**:
  - Clean international layout displaying Legal Business Name, Tax/VAT ID, Customer Tax ID, IBAN/SWIFT/Routing details, Payment Terms (`Net 15 / Net 30`), Currency & FX Rate footnote, and QR payment/e-invoice block.
- [ ] **Global E-Invoicing Exporters**:
  - Export compliant **Peppol BIS Billing 3.0 (UBL 2.1 XML)** for EU/UK/Australia/Singapore.
  - Export **ZATCA Phase 1/2 TLV QR & XML** for Saudi Arabia and **UAE FTA VAT** summary formatting.
- [ ] **Global-First Workspace Defaults**:
  - Clean separation so new Global workspaces default to `locale: 'en'`, `calendar: 'gregorian'`, `countryPack: 'pack-global-standard'`, and timezone auto-detected from browser.

---

### Phase 3 — Global Payments & Subscription Polish
**Goal**: Seamless revenue collection for both Brandyar SaaS subscriptions and tenant customer invoices worldwide.

- [ ] **Customer Invoice Payment Links**:
  - Generate shareable Stripe Checkout / PayPal payment links directly on every unpaid invoice and embed them in the Customer Portal & invoice emails.
  - Automatic webhook reconciliation marking invoices `paid` and posting Cash/Bank + Stripe Fee journal entries (`5450 Payment Processing Fees`).
- [ ] **Platform Billing Hardening**:
  - Full Stripe Billing Portal (manage card, download VAT receipts, switch plans, cancel/resume), Stripe Tax support, and idempotent webhook processing.
  - Multi-currency pricing display (USD, EUR, GBP, AED) with clean annual/monthly toggle.
- [ ] **Multi-Currency Treasury Accounts**:
  - Assign native currency to each Bank/Cash Treasury account (e.g., Wise USD, Revolut EUR, HSBC GBP) and track transfers between accounts with explicit FX conversion rate.

---

### Phase 4 — 100% Global Localization, Onboarding & Legal Readiness
**Goal**: Zero cultural or linguistic leakage in Global mode — every touchpoint feels natively built for international businesses.

- [ ] **Complete String & Date Audit**:
  - Audit and fix any remaining hardcoded Persian fallback strings in `App.tsx`, `AuthScreen.tsx`, `DesktopBootScreen`, `DesktopUpdateBanner.tsx`, `BillingPlansPanel.tsx`, and server error messages.
  - Guarantee Gregorian dates and Latin numerals across all emails, PDFs, CSV exports, and portals when locale is non-Persian.
- [ ] **International Transactional Emails**:
  - Locale-aware clean HTML email templates (Welcome, Team Invite, Password Reset, Invoice Issued + Pay Link, Payment Receipt, Quote Sent).
- [ ] **Global Legal & Privacy Center**:
  - Complete English & localized GDPR Data Processing Addendum (DPA), Cookie Policy, Terms of Service, Privacy Policy, and 1-click GDPR workspace data export / account deletion workflow.
- [ ] **Guided Global Onboarding**:
  - Auto-detect visitor browser language/country on signup and offer a clean 60-second setup wizard (Country, Currency, Tax ID, Team Size, Industry Template).

---

### Phase 5 — Global Ecosystem Integrations & Agentic Workflows
**Goal**: Connect Brandyar into the daily tools global teams already rely on and supercharge the embedded AI Copilot.

- [ ] **Outbound Webhooks & Automation Triggers**:
  - Configurable workspace webhook endpoints with HMAC-SHA256 signing, retry queue, and delivery logs for Zapier / Make / n8n integration.
- [ ] **Messaging & Notifications**:
  - Native Slack / Microsoft Teams / WhatsApp Business alerts for key business events (Deal Won, Invoice Paid, Low Stock, Task Assigned).
- [ ] **Email & Calendar Sync**:
  - OAuth integration with Google Workspace (Gmail + Calendar) and Microsoft 365 (Outlook + Calendar) to sync customer emails onto CRM timelines and follow-ups/tasks onto calendars.
- [ ] **Expanded Agentic Copilot**:
  - Multi-step workflow execution (e.g., "Draft a follow-up email and quote in EUR for Acme Corp based on last deal"), natural-language financial reports, and proactive daily briefing mode.
