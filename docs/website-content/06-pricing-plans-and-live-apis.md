# 06 — Pricing Plans, Seat Formula & Live Public API Contracts

> **Role of this document:** Gives the website exact pricing numbers, seat calculation logic, and **live production API contracts** so `brandyar.com` automatically displays real-time desktop releases, live subscription prices, and sends contact/demo inquiries directly into Brandyar's CRM.

---

## 1. Subscription Plans & Pricing Structure (Codebase Source: `platformBillingService.ts`)

Brandyar uses transparent **Base Plan + Flexible Extra Seats** pricing across **3 currencies (`IRT`, `USD`, `EUR`)** and **2 billing intervals (`monthly` and `annual`)**.

### Default Shipped Plans (Fallback Snapshot if Live API is Unreachable)

| Attribute | Free Offline Desktop (`plan_free`) | Pro Cloud (`plan_pro`) | Enterprise (`plan_enterprise`) |
| :--- | :--- | :--- | :--- |
| **Persian Name** | دسکتاپ آفلاین رایگان | ابر حرفه‌ای (Pro) | سازمانی (Enterprise) |
| **English Name** | Free Offline Desktop | Pro Cloud | Enterprise |
| **Deployment** | Desktop Offline + Office LAN | Managed Cloud (`my.brandyar.com`) + Desktop | Managed Dedicated or Self-Hosted |
| **Included Seats** | **3 seats** | **3 seats** | **10 seats** |
| **Max Seats Cap** | **3 seats** | **50 seats** | **500 seats** |
| **Base Monthly — IRT** | `0` تومان (رایگان همیشگی) | `1,490,000` تومان / ماه | `5,900,000` تومان / ماه |
| **Base Annual — IRT** | `0` تومان | `14,900,000` تومان / سال (۲ ماه رایگان) | `59,000,000` تومان / سال (۲ ماه رایگان) |
| **Extra Seat / Month — IRT** | — | `250,000` تومان / کاربر | `200,000` تومان / کاربر |
| **Extra Seat / Year — IRT** | — | `2,500,000` تومان / کاربر | `2,000,000` تومان / کاربر |
| **Base Monthly — USD** | `$0` | `$29` / mo | `$119` / mo |
| **Base Annual — USD** | `$0` | `$290` / yr (2 months free) | `$1,190` / yr (2 months free) |
| **Extra Seat / Month — USD** | — | `$5` / seat | `$4` / seat |
| **Extra Seat / Year — USD** | — | `$50` / seat | `$40` / seat |
| **Base Monthly — EUR** | `€0` | `€27` / mo | `€109` / mo |
| **Base Annual — EUR** | `€0` | `€270` / yr (2 months free) | `€1,090` / yr (2 months free) |
| **Extra Seat / Month — EUR** | — | `€4.5` / seat | `€3.5` / seat |
| **Extra Seat / Year — EUR** | — | `€45` / seat | `€35` / seat |
| **Payment Gateways** | No card required | **Zibal** (Shetab/IRT) · **Stripe** & **PayPal** (USD/EUR) | Invoice / Wire / Zibal / Stripe / PayPal |

### Exact Interactive Seat Calculator Formula
Implement this exact deterministic formula on the Pricing page:

```ts
const extraSeats = Math.max(0, requestedSeats - plan.includedSeats);
const totalPrice = basePrice + extraSeats * extraSeatPrice;
// Annual billing automatically gives ~16.7% savings (10x monthly price = 2 months free).
```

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
      "includedSeats": 3,
      "maxSeats": 3,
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
