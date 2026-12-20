# 02 — Deployment Models, Desktop Offline Engine & Office LAN

> **Role of this document:** One of Brandyar's strongest competitive advantages is **how it deploys**. Most business platforms force you into cloud-only lock-in or outdated desktop silos. Brandyar runs the **exact same full-stack PostgreSQL architecture** across three seamlessly connected deployment modes.

---

## 1. The Four Editions & Deployment Modes

### Edition A: Brandyar — Start (1 Local User, Free Forever)
- **Target User:** Solo founders, freelancers, local shop owners, independent accountants, and privacy-first individuals.
- **How It Works Under the Hood:**
  - Native desktop application built with **Tauri v2** for **Windows (x64)**, **macOS (Apple Silicon `aarch64` & Intel `x64`)**, and **Linux (`amd64` AppImage)**.
  - Bundles an embedded **PostgreSQL-compatible PGlite database** right inside the user's computer — zero external database installation, zero IT setup, works 100% locally.
  - All data stays physically on your machine (`localhost`), with instant automatic local persistence and one-click JSON backup/restore.
  - **Single-user local seat (`1` seat, `1` active session/user, no LAN sharing).**
- **Grandfathering for Early Desktop Installs:** Pre-existing Desktop installations (v1.0.9 and earlier) that already have 2 or 3 active users automatically keep their existing seat count and LAN access on upgrade.

---

### Edition B: Brandyar — Pro (LAN · Base 10 Seats, up to 25)
- **Target User:** Local offices, wholesalers, warehouses, and retail/service teams needing multi-user LAN collaboration on their local office network.
- **How It Works:**
  - Activated with a cryptographically signed **Ed25519 local license key (`BYL1...`)** — works completely on your local network with zero phone-home tracking.
  - Supports **both monthly and annual** billing (2 months free on annual).
  - Includes **10 seats** in the base plan, expandable up to **25 seats** over Office Wi-Fi/Ethernet LAN (`Host / Client` mode) — the safe recommended concurrency ceiling for the embedded single-process PGlite engine.
  - Real-time multi-user sync over the office network (no internet required), `1` active device session per user.
  - **14-day grace period & non-destructive expiry:** If a license expires, users get a 14-day grace period with full functionality. After grace ends, data is **never locked or deleted** — the workspace gracefully reverts to Solo/read-export limits until renewed.
- **What's Excluded in Pure Offline Mode:**
  - Public Internet Online Storefront, public Customer Portal, live online payment gateway callbacks, and cloud-hosted AI Copilot require **Cloud** or **Self-Hosted Enterprise**.

---

### Edition C: Brandyar Cloud (`my.brandyar.com` · Base 10 Seats, up to 500)
- **Target User:** Growing multi-location teams, remote/hybrid sales teams, e-commerce brands, agencies, and businesses wanting zero server maintenance.
- **How It Works:**
  - Instant workspace provisioning on Brandyar's managed cloud infrastructure (`https://my.brandyar.com`) backed by **PostgreSQL 17**.
  - Includes **10 team seats** in the base subscription, scalable up to **500 seats** via transparent per-seat add-ons in the Enterprise calculator (`2` concurrent device sessions per user).
  - Unlocks all internet-connected capabilities:
    - **Public Online Storefront & Custom Domains** (live catalog sync + SEO + blog + reviews)
    - **Public Customer Portal** (clients view/approve quotes, inspect projects, download/pay invoices)
    - **Public Lead Capture Forms** (embeddable/API forms feeding straight into CRM)
    - **Online Invoice Payment Links** (Zibal for Iran, Stripe & PayPal for Global)
    - **Brandyar AI Copilot** (18 workspace tools) & **MCP Server / Scoped API Keys**
    - **Automated Email & Notifications** + Webhook Automation Rules
- **Zero Lock-In — Bidirectional Cloud ↔ Desktop Migration:**
  - **Start Offline → Move to Cloud:** Migrate your complete workspace snapshot directly into `my.brandyar.com` without losing a single invoice, ledger entry, or customer note.
  - **Cloud → Local Backup / Offline Continuity:** Cloud workspaces can export and pull a full workspace snapshot down to Desktop Offline anytime.

---

### Edition D: Brandyar Enterprise & Self-Hosted (Scale & Custom Deployment)
- **Target User:** Larger teams (10–500+ seats), multi-branch operations, regulated industries, and organizations needing a tailored environment.
- **How It Works:**
  - **Transparent calculator above 10 seats:** Switch between **Pro (LAN, 10–25 seats)** and **Cloud (10–500 seats)** to calculate exact monthly or annual pricing based on seat count.
  - **Self-Hosted option (no fixed price — Contact Us):** Dedicated self-hosted deployment or any model suited to your organization (managed dedicated environment, private intranet, or on-premise), priced by agreement.
  - Full Platform Governance: Custom Email delivery, Multi-Language Translation Studio, Scoped API Keys, Webhooks, MCP Server, Audit Logs, and strict Row-Level Data Visibility Scope across large organizations.

---

## 2. Deployment Comparison Matrix (Website Table Data)

| Feature / Capability | Start | Pro (LAN) | Cloud (`my.brandyar.com`) | Self-Hosted / Enterprise |
| :--- | :--- | :--- | :--- | :--- |
| **Deployment Model** | Local PC | Local PC + Office LAN | Managed Cloud | Self-Hosted or Any Tailored Model |
| **Internet Required** | **No** (Local) | **No** (Local Office LAN) | Yes (Web + Desktop Client) | Tailored to Organization |
| **Office LAN Sharing** | No (Single PC) | **Yes** (Signed `BYL1` License) | N/A (Global Cloud Access) | Tailored to Organization |
| **Included / Max Seats** | **1 seat free** | **10 included** (Up to 25 seats) | **10 included** (Up to 500 seats) | **Custom** (Contact Us) |
| **Concurrent Devices / User** | 1 | 1 | 2 | Custom |
| **Billing** | Free Forever | Monthly / Annual (14-day grace) | Monthly / Annual (2 mo free) | Custom (Contact Us) |
| **Core Essentials (CRM, Sales, Inventory, Finance, Tasks)** | Included | Included | Included | Included |
| **Team ERP (Projects, HR, Automation, Marketing)** | — | **Included** | **Included** | **Included** |
| **3-Level Data Scope (`all` / `department` / `own`)** | — (1 seat local) | Included | Included | Included |
| **Real-Time Multi-User Sync (Live SSE)** | — | Included (Office LAN) | Included | Included |
| **Public Online Storefront & Custom Domain** | — | — | Included | Included + Multi-Workspace |
| **Public Customer Portal & Payment Links** | — | — | Included | Included |
| **AI Copilot (18 Tools) & MCP Server** | — | — | Included | Included + Custom Integrations |
| **Cloud ↔ Local Migration** | Export / Import JSON | Export / Import JSON | One-Click Snapshot | Full Backup & Snapshot |
| **Supported Platforms** | Windows, macOS, Linux | Windows, macOS, Linux | Browser + Desktop App | Browser + Desktop + Custom Deployment |

---

## 3. Website Storytelling Angle for This Section

### Persian (`FA`) Narrative Hook
> **با نسخه شروع به‌صورت رایگان کار خود را راه بیندازید؛ با رشد تیم، روی شبکه داخلی دفتر (Pro LAN) یا کلود (Cloud) مقیاس‌پذیر شوید.**
> نسخه شروع برندیار به‌صورت کامل و همیشگی روی کامپیوتر خودتان اجرا می‌شود. هر زمان تیم شما بزرگ‌تر شد، با پلن **پرو (LAN)** (ماهانه یا سالانه، ۱۰ کاربر پایه تا ۲۵ نفر) روی شبکه داخلی دفتر کار کنید یا با پلن **کلود** (۱۰ کاربر پایه تا ۵۰۰ نفر) به تیم دورکار، فروشگاه آنلاین و هوش مصنوعی متصل شوید. برای استقرار اختصاصی (Self-Hosted) نیز با ما تماس بگیرید.

### English (`EN`) Narrative Hook
> **Start free on one computer today. Scale with 10 base seats on Local LAN (Pro) or Cloud whenever your team grows.**
> Run the full Brandyar Business OS locally on Windows, macOS, or Linux. Activate a signed monthly or annual **Pro (LAN)** license for 10 base seats (up to 25 teammates over your local office network)—or move to **Cloud** for 10 base seats (up to 500), remote teams, online storefront, customer portal, and AI Copilot. Need Self-Hosted? Contact us for a custom quote.
