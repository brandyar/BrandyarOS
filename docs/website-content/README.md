# Brandyar Official Website Content & Context Pack (`brandyar.com`)

> **Purpose:** This folder is the authoritative, codebase-verified product, copy, architecture, API, and design reference for building the official marketing and presentation website of **Brandyar (`brandyar.com`)** in a separate project (e.g., AI Studio, Next.js, Astro, or React/Vite).
>
> **Accuracy Guarantee:** Every feature, sub-tab, workflow, pricing tier, API endpoint, theme, and technical specification documented in this folder corresponds **100% to real, shipped capabilities** in the Brandyar Business OS codebase. No unbuilt roadmap promises are mixed into live product claims.

---

## 1. Directory Map (10 Structured Reference Files)

| File | Scope & Primary Use |
| :--- | :--- |
| **`README.md`** | Master index, usage guide for external AI / dev projects, recommended screenshot list, and ready-to-use kickoff prompt. |
| **`01-brand-identity-and-positioning.md`** | Brand identity, bilingual taglines (FA/EN), Hybrid Business OS positioning, 6 core differentiators, target audiences, voice & tone rules, and strict "Do Not Claim" guardrails. |
| **`02-deployment-editions-and-lan.md`** | Deep breakdown of Brandyar's deployment models: **Start (1 local user, free)**, **Pro (LAN, base 10 up to 25 seats)**, **Cloud (`my.brandyar.com`, base 10 up to 500 seats)**, and unpriced **Self-Hosted / Enterprise**, including Cloud ↔ Local migration and full comparison matrix. |
| **`03-modules-deep-dive.md`** | Exhaustive module-by-module and tab-by-tab specification of every shipped module (Overview, **Central Tasks & Calendar**, CRM, Hybrid Sales, Finance & Treasury & Checks & Manual Invoicing, Inventory & Procurement, Projects & Contracts, HR & Commission Payroll, Storefront & Customer Portal, Marketing, Automation, File Vault, AI Copilot, MCP Server, Governance & Translation Studio). |
| **`04-workflows-and-use-cases.md`** | The flagship 5-step connected transaction cascade, 4 real industry playbooks (Multi-Rep Sales Teams, Agencies/Services, Retail/Wholesale Commerce, International Multi-Currency Teams), and the 5 onboarding workspace templates. |
| **`05-dual-market-global-and-security.md`** | Dual-market architecture (14 preconfigured country profiles, 9 currencies, live FX & gain/loss, Jalali/Gregorian, RTL/LTR), International E-Invoicing (Iran Moadian Verhoeff 22-char TaxID, EU PEPPOL BIS 3.0 UBL 2.1, KSA ZATCA TLV QR), Security, RBAC, **3-Level Row-Level Data Visibility Scope (`all` / `department` / `own`)**, and Real-Time SSE Multi-User Sync. |
| **`06-pricing-plans-and-live-apis.md`** | Exact 3-card base-10 pricing (`Start`, `Pro (LAN)` $29/mo, `Cloud` $49/mo) + combined horizontal Enterprise calculator + unpriced Self-Hosted strip, UI contract (centered clean Monthly/Annual toggle without `2 mo free` label, Currency dropdown), payment gateways, and live API contracts. |
| **`07-pages-sitemap-and-bilingual-copy.md`** | Complete website sitemap, section-by-section page blueprints, ready-to-publish Persian (`FA`) & English (`EN`) marketing copy (Hero, Bento Grid, Deployment, Audience Tabs, Download Center, Module Pages), and 13 authentic FAQs. |
| **`08-design-system-and-ui-guide.md`** | Apple-minimal visual language distilled from `docs/DESIGN.md` & `docs/AGENTS.md`: exact color tokens, FA/EN typography, `tabular-nums`, radius scale, mandatory segmented-tab pattern, dark/light chapter cadence, RTL/LTR logical CSS rules, and interactive product-showcase rules. |
| **`update-v1.0.9.md`** | **Standalone Incremental Update Brief** — hand ONLY this file to an already-built `brandyar.com` project to cleanly add Central Tasks & Calendar, 3-Level Department Data Scope, Manual Invoicing, and Live Multi-User Sync without altering existing page layouts. |

---

## 2. How to Use This Folder in Another Project (AI Studio / VS Code / Next.js)

### Recommended Workflow
1. **Upload or copy all `.md` files** inside `/docs/website-content/` into your new website project (or attach the files directly when starting a new AI Studio project).
2. **Capture 6–8 real screenshots** from the running Brandyar app (recommended list below) and drop them into `public/screenshots/` in the website project.
3. **Start with a clean bilingual foundation** (Persian `fa` RTL + English `en` LTR) using the design tokens in `08-design-system-and-ui-guide.md` and live API endpoints in `06-pricing-plans-and-live-apis.md`.
4. **Never hardcode versions or prices as static-only:** Fetch latest desktop installers dynamically from `https://dl.brandyar.com/latest.json` and live subscription plans from `https://my.brandyar.com/api/public/billing/plans` (using the documented fallback defaults if offline or rate-limited).

### Recommended Real App Screenshots to Capture
Capture at `1440 × 900` (2x retina) in both Persian (`fa`) and English (`en`) where appropriate:
1. `overview-dashboard.png` — Executive Overview showing KPIs, revenue pulse, receivables, and quick actions.
2. `crm-pipeline-drawer.png` — CRM Kanban pipeline with the 360° Party Profile Drawer open.
3. `sales-order-cascade.png` — Sales Order detail showing linked inventory deduction, project creation, and invoice link.
4. `finance-treasury-checks.png` — Finance & Treasury view (Bank/Cash/POS accounts, Check Portfolio, or Double-Entry Ledger).
5. `inventory-warehouses.png` — Multi-Warehouse inventory & stock transfer panel.
6. `desktop-lan-mode.png` — Settings / Desktop Edition panel showing Offline PGlite & Office LAN Host/Client controls.
7. `storefront-builder.png` — Website & Online Storefront Builder showing live theme switcher and section blocks.
8. `ai-copilot-drawer.png` — AI Copilot drawer answering a real workspace query or creating a record.
9. `tasks-calendar-hub.png` — Central Tasks & Calendar hub showing color-coded tasks on the active calendar with the full task detail agenda panel open and "My Tasks / Delegated / Department / All Org" scope tabs.

---

## 3. Ready-to-Paste Kickoff Prompt for a New AI Studio Project

You can paste the following prompt alongside the files in `/docs/website-content/`:

```text
Build the official bilingual (Persian RTL + English LTR) marketing and presentation website for Brandyar (brandyar.com) using the attached /docs/website-content/ markdown pack as the single source of truth.

Strict requirements:
1. Follow 08-design-system-and-ui-guide.md strictly (Apple-minimal editorial aesthetic, #ffffff / #f5f5f7 / #000000 chapter rhythm, #0071e3 action blue, Vazirmatn + Inter/SF Pro typography, tabular-nums, logical CSS for seamless RTL/LTR).
2. Use ONLY real, verified features documented in 01–05. Never invent unshipped features.
3. Implement live dynamic integrations & exact pricing layout defined in 06-pricing-plans-and-live-apis.md:
   - Live version & OS-aware download links from https://dl.brandyar.com/latest.json
   - Live pricing synced with https://my.brandyar.com/api/public/billing/plans (with base-10 fallback: Start $0, Pro (LAN) $29/mo, Cloud $49/mo)
   - No Cloud/Offline tab switcher; large centered Monthly/Annual toggle (no "2 mo free" text inside the tab label; keep discount math active); Currency dropdown (USD/EUR/GBP/AED in EN, IRT in FA); 3 cards side-by-side without duplicate copy; combined horizontal Enterprise 10+ seat calculator (Pro (LAN) 10–25 / Cloud 10–500) + unpriced Self-Hosted "Contact Us" strip (zero Docker/PostgreSQL jargon)
   - Contact / Demo lead capture form wired to https://my.brandyar.com/api/public/lead-forms/:slug
4. Build the full landing page + interactive module explorer + pricing calculator + download center + FAQ following 07-pages-sitemap-and-bilingual-copy.md.
```

---

## 4. Production Domains & Canonical Links

| Asset / Endpoint | Canonical URL |
| :--- | :--- |
| Marketing Website | `https://brandyar.com` |
| Cloud Application (Login / Signup / Workspace) | `https://my.brandyar.com` |
| Desktop Release Manifest (Tauri v2 JSON) | `https://dl.brandyar.com/latest.json` |
| Desktop Installer Base URL | `https://dl.brandyar.com/{version}/` |
| Public Billing Plans API | `https://my.brandyar.com/api/public/billing/plans` |
| Public Lead Form Capture API | `https://my.brandyar.com/api/public/lead-forms/{slug}` |
