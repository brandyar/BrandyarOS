# 02 — Deployment Models, Desktop Offline Engine & Office LAN

> **Role of this document:** One of Brandyar's strongest competitive advantages is **how it deploys**. Most business platforms force you into cloud-only lock-in or outdated desktop silos. Brandyar runs the **exact same full-stack PostgreSQL architecture** across three seamlessly connected deployment modes.

---

## 1. The Three Deployment Editions

### Edition A: Brandyar Desktop (Free Offline + Office LAN)
- **Target User:** Freelancers, local shops, small offices, accounting/sales desks, privacy-first teams, or businesses with unreliable internet.
- **How It Works Under the Hood:**
  - Native desktop application built with **Tauri v2** (lightweight native shell, not heavy bloated browser copies) available for **Windows (x64)**, **macOS (Apple Silicon `aarch64` & Intel `x64`)**, and **Linux (`amd64` AppImage)**.
  - Bundles an embedded **PostgreSQL-compatible PGlite database** right inside the user's computer — zero external database installation, zero IT setup, works 100% offline.
  - All data stays physically on your machine (`localhost`), with instant automatic local persistence and one-click backup/export.
- **Office LAN Collaboration (Host / Client Mode):**
  - Inside Brandyar Desktop, any computer can toggle **Office LAN Host Mode** on.
  - Brandyar exposes a local network address (e.g., `http://192.168.x.x:3000`) over your office Wi-Fi or Ethernet router.
  - Up to **3 team members** (Free tier cap) can connect from other desktop apps or browsers on the same office network in real time—sharing the exact same live PostgreSQL database with **zero internet required** and **zero monthly fee**.
- **Built-in Auto-Updater:**
  - Desktop clients check `https://dl.brandyar.com/latest.json` for signed Tauri v2 updates and notify the user cleanly when a new version is released.
- **What's Excluded in Pure Offline Mode (Clear & Transparent):**
  - Public Internet Online Storefront (requires a public domain/cloud server), live third-party online payment gateway callbacks, and cloud-hosted AI Copilot inference require Cloud or Self-Hosted connectivity.

---

### Edition B: Brandyar Pro Cloud (`my.brandyar.com`)
- **Target User:** Growing multi-location teams, remote/hybrid sales teams, e-commerce brands, agencies, and businesses wanting zero server maintenance.
- **How It Works:**
  - Instant workspace provisioning on Brandyar's managed cloud infrastructure (`https://my.brandyar.com`) backed by dedicated multi-tenant **PostgreSQL 17**.
  - Includes **3 team seats** in the base subscription, scalable up to **50 seats** via flexible per-seat add-ons.
  - Unlocks all internet-connected capabilities:
    - **Public Online Storefront & Custom Domains** (live catalog sync + SEO + blog + reviews)
    - **Public Customer Portal** (clients view/approve quotes, inspect projects, download/pay invoices)
    - **Public Lead Capture Forms** (embeddable/API forms feeding straight into CRM)
    - **Online Invoice Payment Links** (Zibal for Iran, Stripe & PayPal for Global)
    - **Brandyar AI Copilot** (18 workspace tools) & **MCP Server / Scoped API Keys**
    - **Automated Email & Notifications** + Webhook Automation Rules
- **Zero Lock-In — Bidirectional Cloud ↔ Desktop Migration:**
  - Brandyar includes a built-in **Desktop ↔ Cloud Migration Engine** (`desktopMigrationService`).
  - **Start Offline → Move to Cloud:** When an offline desktop team grows beyond 3 seats or launches an online store, they export/push their complete workspace snapshot directly into `my.brandyar.com` without losing a single invoice, ledger entry, or customer note.
  - **Cloud → Local Backup / Offline Continuity:** Cloud workspaces can equally export and pull a full workspace snapshot down to Desktop Offline anytime—guaranteeing total data sovereignty.

---

### Edition C: Brandyar Enterprise & Self-Hosted
- **Target User:** Mid-to-large organizations, multi-branch operations, regulated industries, and IT teams needing private infrastructure.
- **How It Works:**
  - Up to **500 team seats** (10 seats included in base plan).
  - Deployable either on Brandyar Managed Dedicated Cloud or **Self-Hosted on your own Linux server / Docker / Coolify** with external **PostgreSQL 17** and custom S3/local storage drivers.
  - Full Platform Governance: Custom SMTP/Email delivery, Multi-Language Translation Studio, Scoped API Keys, Webhooks, MCP Server for internal AI automation, Audit Logs, and strict Row-Level Data Visibility Scope across large sales organizations.

---

## 2. Deployment Comparison Matrix (Website Table Data)

| Feature / Capability | Desktop Offline + LAN (Free) | Pro Cloud (`my.brandyar.com`) | Enterprise / Self-Hosted |
| :--- | :--- | :--- | :--- |
| **Database Engine** | Embedded PGlite (Local PostgreSQL) | Managed Cloud PostgreSQL 17 | Dedicated Cloud or Self-Hosted PostgreSQL 17 |
| **Internet Required** | **No** (100% Offline) | Yes (Web + Desktop Client) | Private Network / On-Prem / Cloud |
| **Office LAN Sharing** | **Yes** (Host & Client over Wi-Fi/LAN) | N/A (Global Cloud Access) | Both Cloud & Intranet Supported |
| **Included / Max Seats** | **3 seats free** (Max 3) | **3 included** (Up to 50 seats) | **10 included** (Up to 500 seats) |
| **Core ERP Modules (CRM, Sales, Inventory, Finance, Projects, Contracts, HR)** | Full Access | Full Access | Full Access |
| **Row-Level Sales Data Scope (`all` / `own`)** | Included | Included | Included |
| **Public Online Storefront & Custom Domain** | — (Requires Web Host) | Included | Included + Multi-Workspace Governance |
| **Public Customer Portal & Payment Links** | — | Included | Included |
| **AI Copilot (18 Tools) & MCP Server** | — (Optional via Cloud) | Included | Included + Custom API Integrations |
| **Cloud ↔ Offline Migration** | One-Click Snapshot Export/Import | One-Click Snapshot Export/Import | Full DB Backup & Snapshot Control |
| **Supported Platforms** | Windows, macOS (Apple Silicon & Intel), Linux | Any Modern Browser + Desktop App | Docker / Linux Server + Browser / Desktop |

---

## 3. Website Storytelling Angle for This Section

### Persian (`FA`) Narrative Hook
> **امروز آفلاین و رایگان شروع کنید؛ فردا با یک کلیک ابری شوید.**
> خیلی از کسب‌وکارها نگران قطع اینترنت، امنیت اطلاعات یا هزینه‌های ماهانه اول کار هستند. با نسخه دسکتاپ برندیار، کل سیستم روی کامپیوتر خودتان نصب می‌شود و حتی می‌توانید بدون اینترنت آن را روی شبکه داخلی دفتر (LAN) بین ۳ نفر به اشتراک بگذارید. هر زمان کسب‌وکار رشد کرد، تمام اطلاعاتتان با یک کلیک به نسخه ابری منتقل می‌شود.

### English (`EN`) Narrative Hook
> **Start offline for free today. Scale to the cloud in one click tomorrow.**
> Run the full Brandyar Business OS locally on Windows, macOS, or Linux with zero internet dependency—and share it across your office over local Wi-Fi/LAN for up to 3 teammates. Whenever you are ready for an online storefront, remote teams, or AI Copilot, migrate your entire workspace to the cloud with zero data loss.
