# 04 — Connected Workflows, Industry Playbooks & Onboarding Templates

> **Role of this document:** Shows *how* Brandyar's modules work together in real business life. Instead of listing dry features, the website should visualize these real connected workflows and tailored industry playbooks so visitors immediately recognize their own daily operations.

---

## 1. The Flagship Connected Business Flow (The "Zero Double-Entry" Cascade)

This 5-stage visual story is the centerpiece of Brandyar's homepage ("How Brandyar Connects Everything"):

### Step 1: Lead Captured → CRM Customer 360
- A prospect submits a **Public Lead Form** on your site (or is created manually / via AI Copilot / CSV import).
- Brandyar automatically creates a **Party** record assigned to an owner (`owner_user_id`), triggers the `lead.captured` automation rule (notifying the assigned sales rep or firing a webhook), and tracks every call, note, and phone number in the **360° Party Drawer**.

### Step 2: Opportunity Pipeline → Approved Quote
- The sales rep drags the deal across the **CRM Kanban Pipeline** (`Lead` → `Qualified` → `Proposal` → `Negotiation`).
- With one click, the rep generates a branded, multi-currency **Quote** and shares it via the **Customer Portal**. The client reviews and approves online.

### Step 3: Hybrid Sales Order Confirmation (Atomic Server Transaction)
- When the Quote converts into a confirmed **Sales Order** (containing, for example, 10 physical hardware units + 1 installation & setup service):
  - **Inventory Cascade:** Immediately deducts 10 units from the chosen **Warehouse**, writes a Movement Kardex record, and fires `stock.low` if stock falls below reorder threshold.
  - **Project Cascade:** Automatically spawns a linked **Delivery Project** with tasks for the technical team.
  - **Finance Cascade:** Generates the official tax-compliant **Invoice** (ready for Iran Moadian, EU PEPPOL UBL, or KSA ZATCA).

### Step 4: Payment, Check Portfolio & Double-Entry Accounting
- The customer pays via **Online Payment Link** (Zibal / Stripe / PayPal), **Bank Transfer / POS**, or a **Post-Dated Check** (tracked in the Check Portfolio across `registered` → `in_bank` → `cleared`).
- Brandyar posts balanced **Double-Entry Journal Entries (`Debit = Credit`)** automatically into the General Ledger, updating **Treasury Account balances**, **Profit & Loss**, and **Balance Sheet** in real time—with zero manual accounting re-entry.

### Step 5: Automated Sales Rep Commission & Payroll
- At month-end, Brandyar HR calculates the sales rep's exact **flat or tiered (marginal / non-marginal) commission** directly from their confirmed sales orders, deducts any approved salary advances, and prints a clean **Payslip**.

---

## 2. Four Real Industry Playbooks (For Homepage Audience Tabs & Solutions Pages)

### Playbook 1: Multi-Rep Sales & Distribution Teams
- **Persian Title:** تیم‌های فروش چندکارشناسه و شرکت‌های پخش
- **Core Challenge:** Protecting customer lists between sales reps, eliminating messy Excel commission disputes, and tracking post-dated checks & overdue receivables.
- **Exact Brandyar Solution:**
  - **3-Level Row-Level Data Visibility Scope (`own` / `department` / `all`):** Each sales rep is restricted at the server level to *only* their own customers, deals, quotes, orders, and tasks—including global search and AI Copilot—department leads oversee and assign work within their own HR department, and executives see the entire organization and filter by department or owner anytime.
  - **CRM 360° Drawer + Duplicate Merge:** Keeps phone numbers, follow-up notes, and deal history clean even with 20+ reps.
  - **Check Portfolio & Treasury:** Track Sayadi receivable checks, due dates, bank clearance, bounced checks, and endorsements.
  - **Automated Tiered Commission Payroll:** Configure `fixed_plus_commission` or `commission_only` plans with `marginal` / `non_marginal` tiers that compute payouts automatically from real sales.

---

### Playbook 2: Hybrid Commerce, Retail & Wholesale Businesses
- **Persian Title:** کسب‌وکارهای فروشگاهی، بازرگانی و عمده‌فروشی
- **Core Challenge:** Online store inventory going out of sync with physical warehouses, disconnected supplier purchase orders, and business halting when office internet drops.
- **Exact Brandyar Solution:**
  - **Multi-Warehouse Inventory & Inter-Warehouse Transfers:** Separate Central Warehouse, Storefront Shop, and Online Fulfillment stock with real-time Kardex audit trail.
  - **Native Storefront (5 Themes, Zero Sync Plugins):** Inventory items publish straight to your custom-domain online store (including the dedicated `B2B Supply Catalog` theme for wholesalers). Checkout orders deduct stock and create invoices automatically.
  - **Procurement → Vendor Bills:** Issue Purchase Orders to suppliers, receive partial or full shipments into warehouses, and settle Vendor Bills in Finance.
  - **Desktop Offline + Office LAN Resilience:** Run the shop/office locally with zero internet dependency and migrate or sync cleanly when ready.

---

### Playbook 3: Service Agencies, Consultancies & Contractors
- **Persian Title:** آژانس‌ها، شرکت‌های خدماتی، فنی و پیمانکاری
- **Core Challenge:** Managing contracts in Word, tasks in Trello, hours in spreadsheets, and chasing milestone invoices manually.
- **Exact Brandyar Solution:**
  - **Contracts with Payment Milestones:** Define deliverables, attach signed PDFs in the File Vault, link to active Projects, and issue formal Invoices from each Milestone in one click.
  - **Projects (Kanban + List + Timeline) + Timesheets:** Track billable and non-billable team hours against project scope.
  - **Recurring Retainer Invoices:** Automate monthly/quarterly retainer billing.
  - **Customer Portal:** Give clients a professional, branded portal to approve quotes, monitor project progress, and pay invoices online.

---

### Playbook 4: International & Cross-Border Companies (IR / UAE / TR / EU / US)
- **Persian Title:** شرکت‌های بین‌المللی، صادراتی و دوارزی
- **Core Challenge:** Billing clients in USD, EUR, AED, or TRY while keeping local books in Toman or Euro, complying with regional tax standards, and collaborating across Persian & English teammates.
- **Exact Brandyar Solution:**
  - **14 Preconfigured Country Profiles & 9 Currencies:** Instant workspace setup for Iran, UAE, Turkey, Saudi Arabia, Germany, UK, US, Canada, France, Netherlands, Australia, Qatar, Oman, Iraq, Singapore, or Custom.
  - **Live Multi-Currency FX & Gain/Loss Accounting:** Lock invoice exchange rates at issuance and automatically record realized FX gain/loss at payment settlement.
  - **True Regional E-Invoicing:** Switch seamlessly between **Iran Moadian (22-char Verhoeff TaxID)**, **EU PEPPOL BIS 3.0 UBL 2.1 XML**, and **Saudi ZATCA TLV Base64 QR**.
  - **Instant Per-User Language & Calendar:** Persian teammates work in RTL Jalali while international colleagues work in English Gregorian on the exact same workspace.

---

## 3. Ready-Made Onboarding Templates (5 Built-In Presets)

When a new user creates a workspace in Brandyar, the onboarding wizard lets them pick one of **5 built-in business templates** (which automatically enable the right modules and seed clean defaults):

| Template ID | Persian Name | English Name | Best For | Pre-Enabled Core Focus |
| :--- | :--- | :--- | :--- | :--- |
| `service` | خدماتی و آژانس | Service & Agency | Agencies, software houses, consultancies | CRM, Projects, Contracts, Finance, Files |
| `commerce` | فروشگاه و بازرگانی | Commerce & Retail | Online shops, wholesalers, distributors | CRM, Sales, Inventory, Finance, Website/Storefront |
| `operations` | عملیاتی و هیبریدی | Hybrid Operations | Hardware + installation, manufacturing, contractors | CRM, Sales, Inventory, Projects, Contracts, Finance, HR |
| `full` | سازمانی کامل | Full Enterprise OS | Full-scale companies using all capabilities | All modules including Marketing, Automation, AI Copilot |
| `custom` | سفارشی | Custom Modular | Teams choosing exact modules one by one | User picks from the 9 core onboarding module switches |
