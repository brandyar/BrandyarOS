# Brandyar Global Edition — Strategic Roadmap

This roadmap defines the phased execution plan to elevate **Brandyar Business OS** into a globally competitive ERP/CRM/Commerce platform ready for international teams across North America, Europe, UK, GCC/MENA, and APAC — while maintaining full backward compatibility with existing Persian/Iranian workspaces and Desktop Offline mode.

---

## Phase Overview

| Phase | Focus Pillar | Target Scope | Status |
| :--- | :--- | :--- | :--- |
| **Phase 1** | **True Multi-Currency & Live FX Engine** | Workspace-configurable & live market FX rates, party preferred billing currency, invoice FX rate lock at issue, automatic realized FX Gain/Loss double-entry posting (`4200` / `5900`), and Settings FX manager UI. | **Completed** |
| **Phase 2** | **International Tax & Global Standard Invoicing** | English-first & multilingual invoice/quote PDF templates, customer Tax IDs (EU VAT / UAE TRN / UK VAT / US EIN), EU Reverse Charge & zero-rated export rules, UBL 2.1 / Peppol BIS 3.0 & ZATCA QR/XML e-invoice export packs, and clean global defaults (English + Gregorian + USD/EUR). | **Completed** |
| **Phase 3** | **Global Payments & Subscription Polish** | End-to-end Stripe & PayPal subscription lifecycle (webhooks, proration, portal, invoices), Stripe Tax / VAT calculation, direct one-click payment links on customer invoices, and multi-currency settlement reconciliation. | **Completed** |
| **Phase 4** | **100% Global Localization, Onboarding & Legal** | Audit & eliminate every stray Persian string or Jalali date fallback in Global/English mode across Auth, Onboarding, Transactional Emails, Storefront, Customer Portal, Desktop Boot/Update UI, and full GDPR/Privacy/Terms compliance pages. | **Completed** |
| **Phase 5** | **Global Ecosystem Integrations & Agentic Workflows** | Outbound signed Webhooks & Zapier/Make triggers, Slack & WhatsApp notifications, Google Workspace / Microsoft 365 Email & Calendar sync, and expanded multi-step Agentic Copilot workflows. | Next Up |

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

### Phase 2 — International Tax & Global Standard Invoicing (Completed)
**Goal**: Make every Brandyar invoice legally valid and executive-ready across US, EU, UK, UAE, Saudi Arabia, and global B2B trade.

- [x] **Customer Tax Profiles**: Added `tax_id`, `tax_country_code`, and `tax_exempt_reason` (Standard / EU Intra-Community Reverse Charge / Export Zero-Rated / Tax-Exempt Organization) on CRM `parties`, API, store, and `PartyProfileDrawer.tsx` with live VAT/TRN/EIN format validation.
- [x] **Smart International Tax Engine (`src/lib/internationalTax.ts`)**:
  - Automatic EU Intra-Community B2B Reverse Charge (`0%` VAT + Article 196 EU Directive 2006/112/EC legal notice) for cross-border EU invoices with VAT ID, plus Zero-Rated Export and Tax-Exempt handling.
  - Persists immutable `tax_treatment`, `tax_exempt_note`, `customer_tax_id`, and `customer_country_code` snapshots on Quotes and Invoices across Order confirmation, Quote conversion, and Recurring billing, honoring workspace `invoicePrefix` and `defaultPaymentTermsDays`.
- [x] **Executive Multilingual Print/PDF Invoice Layout (`src/components/views/InvoicePrintModal.tsx`)**:
  - Displays Legal Business Name, Business Tax/VAT ID, Address, Email/Phone, Customer Tax ID & Country, Billed Currency + Locked FX Rate footnote, Payment Terms (`Net X`), Reverse Charge / Zero-Rated legal callout banner, and Bank/IBAN/SWIFT footer notes.
- [x] **Global E-Invoicing Exporters (`src/server/eInvoiceService.ts`)**:
  - Export compliant **Peppol BIS Billing 3.0 (UBL 2.1 XML)** (`GET /api/workspace/finance/invoices/:invoiceId/einvoice/peppol`) with UNCL5305 tax categories (`S`, `AE`, `Z`, `E`) and strict XML escaping.
  - Export **ZATCA Phase 1/2 TLV Base64 QR payload (Tags 1–5) & UBL 2.1 XML** (`GET /api/workspace/finance/invoices/:invoiceId/einvoice/zatca`) with inline copyable TLV preview & XML download inside the Invoice Print Modal.
- [x] **Global-First Workspace Defaults**:
  - New organizations and workspaces cleanly default to Global (`US`, `en`, `gregorian`, `pack-global-standard`, country-specific timezone) unless Iran (`IR`) is selected, eliminating stray `Asia/Tehran` fallbacks.

---

### Phase 3 — Global Payments & Subscription Polish (Completed)
**Goal**: Seamless revenue collection for both Brandyar SaaS subscriptions and tenant customer invoices worldwide.

- [x] **Customer Invoice Payment Links (`src/server/invoicePaymentLinkService.ts`, `src/components/PublicInvoicePayScreen.tsx`)**:
  - Generate shareable Stripe Checkout / PayPal / Sandbox payment links (`/?payInvoice=<token>`) directly from Finance Invoice rows, Invoice Print Modal, and auto-embedded **Pay Now** links inside the Customer Portal.
  - Idempotent webhook & callback reconciliation marking invoices `paid`, crediting matching-currency Treasury accounts, and posting balanced Cash (`1000`) + Payment Processing Fees (`5450`) + realized FX Gain/Loss (`4200` / `5900`) against AR (`1100`).
- [x] **Platform Billing Hardening (`src/server/platformBillingService.ts`, `src/components/BillingPlansPanel.tsx`)**:
  - Added persisted `stripeCustomerId` and **Stripe Billing Portal** (`POST /api/billing/portal-session`) to manage cards, download VAT invoices, and cancel/resume subscriptions.
  - Enabled **Stripe Tax** (`automatic_tax` with graceful fallback), Tax/VAT ID collection, automatic invoice creation, and idempotent lifecycle webhook reconciliation (`checkout.session.completed`, `invoice.payment_succeeded`, `customer.subscription.deleted`).
  - Expanded multi-currency plan display & checkout across **USD, EUR, GBP, AED** (plus **IRT** for Zibal) with clean annual/monthly pricing.
- [x] **Multi-Currency Treasury Accounts (`src/server/treasuryService.ts`, `src/components/views/finance/TreasuryPanel.tsx`)**:
  - Assign & switch native currency (`USD`, `EUR`, `GBP`, `AED`, `SAR`, `TRY`, `CAD`, `AUD`, `IRT`) per Bank/Cash Treasury account with live native balances and currency liquidity breakdown.
  - Cross-currency transfers track `sourceCurrency`, `targetCurrency`, `fxRateMicros`, and `targetAmountCents` with automatic FX spread GL posting (`4200` / `5900`).

---

### Phase 4 — 100% Global Localization, Onboarding & Legal Readiness (Completed)
**Goal**: Zero cultural or linguistic leakage in Global mode — every touchpoint feels natively built for international businesses.

- [x] **Complete String & Date Audit**:
  - Added browser language/region auto-detection (`detectBrowserRegionAndLocale` in `src/lib/countries.ts`), localized `DesktopBootScreen` in `App.tsx`, fixed unauthenticated Legal/Sandbox route locale handling, and replaced residual hardcoded `'Tehran'` / `'iran'` preset fallbacks across server services (`workspaceService.ts`, `procurementService.ts`, `growthAndOpsService.ts`, `mcpService.ts`, `csvAndRecoveryService.ts`, `platformService.ts`, `authRoutes.ts`) with workspace country profile defaults.
  - Updated Desktop window title in `src-tauri/tauri.conf.json` to `"Brandyar — Business OS"` and bumped desktop & web edition versions to `1.0.4`.
- [x] **International Transactional Emails**:
  - Refactored `src/server/emailService.ts` for clean single-language (`ltr` English vs `rtl` Persian) transactional templates (Welcome, Team Invite, Password Reset, Invoice Issued + Pay Link, Payment Receipt, Quote Sent) with manual **Email Customer** dispatch in `InvoicePrintModal.tsx`.
- [x] **Global Legal & Privacy Center**:
  - Expanded `PublicLegalPage.tsx` and `AuthScreen.tsx` footer navigation with bilingual GDPR Data Processing Addendum (`/dpa`) and Cookie Policy (`/cookies`), plus self-service GDPR JSON Data Export (`GET /api/account/gdpr-export`) and verified Account Erasure (`POST /api/account/gdpr-delete`) surfaced in `GeneralSettingsPanel.tsx` and `SettingsView.tsx`.
- [x] **Guided Global Onboarding**:
  - Added optional Team Size and Business Tax ID to registration (`OnboardingSetupFields.tsx`) and launched a 3-step **60-Second Global Setup Wizard** (`GlobalOnboardingWizard.tsx`) accessible from `OverviewView.tsx` and `GeneralSettingsPanel.tsx`.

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
