# 06 — Pricing Plans, Seat Formula & Live Public API Contracts

> **Role of this document:** Gives the website exact pricing numbers, seat calculation logic, and **live production API contracts** so `brandyar.com` automatically displays real-time desktop releases, live subscription prices, and sends contact/demo inquiries directly into Brandyar's CRM.

---

## 1. Subscription Plans & Pricing Structure (Codebase Source: `platformBillingService.ts`)

Brandyar uses transparent **Base Plan + Flexible Extra Seats** pricing across **3 currencies (`IRT`, `USD`, `EUR`)** and **2 billing intervals (`monthly` and `annual`)**.

### Default Shipped Plans (Fallback Snapshot if Live API is Unreachable)

| Attribute | Start (`plan_free`) | Pro (LAN) (`plan_pro_lan`) | Cloud (`plan_pro`) | Self-Hosted / Enterprise (`plan_enterprise`) |
| :--- | :--- | :--- | :--- | :--- |
| **Persian Name** | شروع | پرو (LAN) | کلود (Cloud) | استقرار اختصاصی (Self-Hosted) |
| **English Name** | Start | Pro (LAN) | Cloud | Self-Hosted & Enterprise |
| **Deployment** | Local storage on one computer | Local Office LAN (Ed25519 key) | Managed Cloud (`my.brandyar.com`) + Desktop | Dedicated self-hosted deployment or any model tailored to your organization |
| **Billing Cycle** | Free Forever | **Monthly / Annual** (2 months free, 14-day grace) | **Monthly / Annual** (2 months free) | Custom Agreement (Contact Us) |
| **Included Seats** | **1 seat** | **10 seats** | **10 seats** | **Custom** |
| **Max Seats Cap** | **1 seat** | **25 seats** (safe PGlite LAN ceiling) | **500 seats** (scales via Enterprise calculator) | **Custom** |
| **Base Monthly — IRT** | `0` تومان (رایگان همیشگی) | `1,490,000` تومان / ماه | `2,490,000` تومان / ماه | توافقی (تماس با ما) |
| **Base Annual — IRT** | `0` تومان | `14,900,000` تومان / سال | `24,900,000` تومان / سال | توافقی (تماس با ما) |
| **Extra Seat / Month — IRT** | — | `150,000` تومان / کاربر | `250,000` تومان / کاربر | توافقی |
| **Extra Seat / Year — IRT** | — | `1,500,000` تومان / کاربر | `2,500,000` تومان / کاربر | توافقی |
| **Base Monthly — USD** | `$0` | `$29` / mo | `$49` / mo | Custom (Contact Us) |
| **Base Annual — USD** | `$0` | `$290` / yr | `$490` / yr | Custom (Contact Us) |
| **Extra Seat / Month — USD** | — | `$3` / seat | `$5` / seat | Custom |
| **Extra Seat / Year — USD** | — | `$30` / seat | `$50` / seat | Custom |
| **Base Monthly — EUR** | `€0` | `€27` / mo | `€45` / mo | Custom (Contact Us) |
| **Base Annual — EUR** | `€0` | `€270` / yr | `€450` / yr | Custom (Contact Us) |
| **Extra Seat / Month — EUR** | — | `€2.8` / seat | `€4.5` / seat | Custom |
| **Extra Seat / Year — EUR** | — | `€28` / seat | `€45` / seat | Custom |
| **Max Concurrent Sessions / User** | `1` device | `1` device | `2` devices | Custom (`2` default) |
| **Payment Gateways** | No card required | **Zibal** (IRT) · **Stripe** & **PayPal** (USD/EUR) · Wire/Invoice | **Zibal** (IRT) · **Stripe** & **PayPal** (USD/EUR) | Custom Agreement / Invoice / Contact Us |

> **Grandfathering Guarantee:** Existing Desktop installations (v1.0.9 and earlier) with 2 or 3 active team members automatically retain their existing seats and Office LAN access when upgrading.

### Exact Interactive Seat Calculator Formula
Implement this exact deterministic formula inside the horizontal Enterprise calculator below the 3 pricing cards:

```ts
const extraSeats = Math.max(0, requestedSeats - plan.includedSeats);
const totalPrice = basePrice + extraSeats * extraSeatPrice;
// Both Pro (Offline, 10–25 seats) and Cloud (10–500 seats) support monthly & annual billing.
// Annual billing gives ~16.7% savings (10x monthly price = 2 months free).
// Pro (Offline) issues a signed BYL1... Ed25519 offline license key valid for ~30 days (monthly) or ~365 days (annual).
// Self-Hosted (`plan_enterprise`) is always unpriced ("Custom / توافقی") with a Contact Us CTA.
```

### Pricing Page UI & UX Contract (Synced with Brandyar App)
1. **No Cloud / Offline Mode Tabs:** Display all 3 core plans **side-by-side** in a 3-column grid (`grid-cols-1 lg:grid-cols-3`): **Start**, **Pro (LAN)**, and **Cloud**.
2. **Large Centered Billing Toggle:** Place the **Monthly / Annual** segmented switcher prominently at the **top center** above the cards. Label the tabs strictly **`ماهانه` / `سالانه`** (FA) and **`Monthly` / `Annual`** (EN) — **do NOT put `2 mo free` / `۲ ماه رایگان` inside the tab button label** (keep the 2-months-free annual discount active in pricing math and show it subtly inside each card's price breakdown!).
3. **Currency Selector Dropdown:** Use a clean **dropdown (`<select>`)** for currency selection (`USD ($)`, `EUR (€)`, `GBP (£)`, `AED` in English; `تومان / IRT` via Zibal in Persian) — **not** horizontal currency tab pills.
4. **3 Clean Base Cards (No Duplicate Copy):**
   - **Start (`شروع`):** Free forever · 1 local user (mention `1 active user (no LAN sharing)` only once in the spec row, keep the header description focused on solo ease of use: *"Everything you need to run your business solo on one computer."*).
   - **Pro (LAN):** Base **10 seats**, **`$29 / mo`** (`1,490,000 IRT / mo`, `€27 / mo`) or **`$290 / yr`** (`14,900,000 IRT / yr`, `€270 / yr`). Max 25 seats on your local office network (**do not label Pro as "Offline"** — frame it as **Local / LAN**).
   - **Cloud** (featured dark card): Base **10 seats**, **`$49 / mo`** (`2,490,000 IRT / mo`, `€45 / mo`) or **`$490 / yr`** (`24,900,000 IRT / yr`, `€450 / yr`). Scales up to 500 seats.
5. **Combined Horizontal Enterprise Card (Below the 3 Cards):**
   - Full-width horizontal bar integrating the **"How many active team members?"** calculator for **10+ seats**.
   - Mini toggle inside the card to switch between **Pro (LAN, 10–25 seats)** and **Cloud (10–500 seats)** with stepper, numeric input, quick presets, range slider, live total price, and direct checkout CTA.
   - Bottom strip inside the same card for **Self-Hosted** deployment with **NO price shown** and a **«تماس با ما» / `Contact Us`** CTA (`/contact`), with zero mention of internal infrastructure tools (no Docker/PostgreSQL jargon).

> **Important:** Always fetch live pricing from `GET https://my.brandyar.com/api/public/billing/plans` on page load (or ISR/SSG revalidation) so any price adjustments made inside Brandyar Platform Admin automatically reflect on `brandyar.com` without redeploying the website! Use the table above only as a safe initial/fallback dataset.

---

## 2. Live API Contract #1: Dynamic Desktop Releases & Auto-OS Download

- **Endpoint:** `GET https://dl.brandyar.com/latest.json`
- **Format:** Official **Tauri v2 Updater JSON Manifest**

### Expected Response Schema
```json
{
  "version": "1.2.4",
  "notes": "Release notes / changelog summary for this version...",
  "pub_date": "2026-04-12T10:30:00Z",
  "platforms": {
    "windows-x86_64": {
      "signature": "...",
      "url": "https://dl.brandyar.com/1.2.4/Brandyar_1.2.4_x64-setup.exe"
    },
    "darwin-aarch64": {
      "signature": "...",
      "url": "https://dl.brandyar.com/1.2.4/Brandyar_1.2.4_aarch64.dmg"
    },
    "darwin-x86_64": {
      "signature": "...",
      "url": "https://dl.brandyar.com/1.2.4/Brandyar_1.2.4_x64.dmg"
    },
    "linux-x86_64": {
      "signature": "...",
      "url": "https://dl.brandyar.com/1.2.4/Brandyar_1.2.4_amd64.AppImage"
    }
  }
}
```

### Canonical Direct Installer URL Pattern (Constructed Dynamically from `version`)
Let `v = manifest.version`:
- **Windows (64-bit Installer):** `https://dl.brandyar.com/${v}/Brandyar_${v}_x64-setup.exe`
- **macOS (Apple Silicon M1/M2/M3/M4):** `https://dl.brandyar.com/${v}/Brandyar_${v}_aarch64.dmg`
- **macOS (Intel x64):** `https://dl.brandyar.com/${v}/Brandyar_${v}_x64.dmg`
- **Linux (x64 AppImage):** `https://dl.brandyar.com/${v}/Brandyar_${v}_amd64.AppImage`

> **UX Rule for Download Center (`/download`):**
> 1. Detect the visitor's OS client-side (`navigator.userAgentData` / `navigator.userAgent`) and highlight the matching installer as the primary `#0071e3` CTA button (e.g., *"Download for macOS (Apple Silicon) — v{version}"*).
> 2. Display all 4 platform cards cleanly below, along with release date (`pub_date` formatted in Jalali for FA / Gregorian for EN) and `notes` changelog.
> 3. **Never hardcode a static version number as permanent**; always resolve `version` dynamically from `https://dl.brandyar.com/latest.json` (and note clearly if the browser falls back to the manifest link).

---

## 3. Live API Contract #2: Public Subscription Plans Sync

- **Endpoint:** `GET https://my.brandyar.com/api/public/billing/plans`
- **CORS:** `Access-Control-Allow-Origin: *` (safe for direct browser `fetch`)
- **Caching:** `Cache-Control: public, max-age=120`
- **Auth Required:** None (Public read-only)

### Response Structure
```json
{
  "plans": [
    {
      "id": "plan_free",
      "code": "free",
      "name": { "en": "Free Offline Desktop", "fa": "دسکتاپ آفلاین رایگان" },
      "description": { "en": "...", "fa": "..." },
      "includedSeats": 1,
      "maxSeats": 1,
      "monthlyPriceIrt": 0,
      "annualPriceIrt": 0,
      "extraSeatMonthlyIrt": 0,
      "extraSeatAnnualIrt": 0,
      "monthlyPriceUsdCents": 0,
      "annualPriceUsdCents": 0,
      "extraSeatMonthlyUsdCents": 0,
      "extraSeatAnnualUsdCents": 0,
      "monthlyPriceEurCents": 0,
      "annualPriceEurCents": 0,
      "extraSeatMonthlyEurCents": 0,
      "extraSeatAnnualEurCents": 0,
      "features": ["..."],
      "sortOrder": 1
    }
  ]
}
```

> **Formatting Note:** `USD` and `EUR` fields ending in `Cents` are stored in integer cents (divide by `100` for display, e.g., `2900` → `$29`). `IRT` fields are stored directly in whole Iranian Tomans (e.g., `1490000` → `۱,۴۹۰,۰۰۰ تومان`).

---

## 4. Live API Contract #3: Public Lead Capture (Demo & Enterprise Sales Form)

Instead of wiring a third-party form backend, `brandyar.com` can feed contact, enterprise inquiry, and demo requests directly into Brandyar's own CRM!

- **Endpoint:** `POST https://my.brandyar.com/api/public/lead-forms/:slug`
  *(Example slug: `website-demo` or `enterprise-contact` — created in Brandyar's Marketing module on the company workspace)*
- **Headers:** `Content-Type: application/json`
- **Request Body:**
```json
{
  "name": "Ali Rezaei",
  "company": "Pars Tech Co.",
  "email": "ali@parstech.ir",
  "phone": "+989121234567",
  "city": "Tehran",
  "notes": "Interested in 25-seat Enterprise deployment with Moadian & multi-warehouse."
}
```
- **What Happens Automatically in Brandyar:**
  1. Creates a CRM Lead/Party inside Brandyar's sales workspace.
  2. Triggers the `lead.captured` automation rule (notifies the sales team immediately).
  3. Returns HTTP `201 Created` (or `200 OK`) so the website shows a clean confirmation state without page reload.
