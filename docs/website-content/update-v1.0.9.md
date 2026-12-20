# Brandyar Website Incremental Update Brief — v1.0.9

> **How to use this file:** Attach **ONLY this file** to your existing `brandyar.com` website project so the site is updated surgically for **Brandyar v1.0.9** without redesigning or breaking existing pages, styles, or routing.

---

## 1. Strict Update Guardrails (For the Website Project)

- **Preserve the existing design system, navigation, layout structure, and responsive behavior.** Do NOT rebuild the website from scratch.
- **Make surgical copy and section updates** in both **Persian (`fa` / RTL)** and **English (`en` / LTR)** wherever the topics below appear.
- **100% Shipped & Verified:** Every item below is live in **Brandyar v1.0.9** across Cloud (`my.brandyar.com`), Self-Hosted, and Desktop Offline + Office LAN.

---

## 2. What Changed in v1.0.9 (4 Key Highlights to Reflect on the Website)

### Highlight A — Central Tasks, Follow-ups & Smart Calendar (`وظایف و تقویم مرکزی`)
- **What it is:** A dedicated central workspace hub (`وظایف` / `Tasks`) that brings together standalone daily tasks, CRM customer & deal follow-ups, contract tasks, invoice/order follow-ups, and project deliverables in one place.
- **Key Features:**
  - **Three synchronized views:** List (with `Open`, `Overdue`, `Today`, `Upcoming`, `Done` buckets), Kanban Board, and a **Color-Coded Calendar** matching the workspace's active calendar (`Jalali` or `Gregorian`) with a clear task-type color legend (`Task`, `Follow-up`, `Call`, `Meeting`, `Message`, `Overdue`, `Done`).
  - **Full Calendar Task Inspector:** Clicking any task on the calendar opens its full description text, outcome notes, priority, status, assignee/department, assigner, linked record shortcut, and quick actions right beside the grid.
  - **Contextual Quick Task Creation:** Schedule linked follow-ups directly from a Customer Profile, CRM Deal, Contract, Invoice, or Sales Order—or link any record using fast searchable pickers.
  - **Complete & Schedule Next Follow-up Loop:** Finishing a call or follow-up records an outcome note (automatically logged on the customer's timeline) and schedules the next follow-up in one click.
  - **Delegated Task Tracking (`سپرده‌شده توسط من`):** Creators always see tasks they assigned to colleagues in a dedicated tab, while personal sidebar badges and the Overview "Today's Tasks" strip stay calm by showing only the user's own assigned work.

### Highlight B — Upgrade Data Visibility Scope from 2 Levels → 3 Levels (`فقط خودم` / `دپارتمان خودم` / `کل سازمان`)
- **Important correction across the entire website:** Replace every mention of **"2-level data scope (`all` vs `own`)"** with **"3-level Row-Level Data Scope (`all` / `department` / `own`)"**.
- **How the 3 levels work:**
  1. **`own` (فقط خودش):** Sees and searches only their own customers, deals, quotes, orders, invoices, and tasks.
  2. **`department` (دپارتمان خودش):** Linked natively to HR Departments & Department Managers—sees team records across their department and can assign work strictly within that department.
  3. **`all` (کل سازمان):** Full organization-wide visibility with instant filtering by department or team member.
- **Safe Task Deletion:** Only the task creator, the relevant department manager, or an organization admin can delete a task (enforced on the server).

### Highlight C — Real-Time Multi-User Sync (Zero Manual Refresh)
- Teammates working simultaneously on **Pro Cloud**, **Enterprise Self-Hosted**, or **Desktop Office LAN** receive live workspace updates automatically via authenticated Server-Sent Events (SSE) without refreshing the page.

### Highlight D — Faster, Frictionless Sales & Service Workflows
- **Direct Manual / Ad-Hoc Invoicing:** Service and consulting businesses can issue invoices directly without first setting up an Inventory product catalog.
- **Editable Customer Value (LTV):** Businesses can keep automatic invoice-calculated customer value or set/edit a manual baseline LTV directly on customer profiles.
- **Seamless Pipeline Flow:** Converting a Won Deal into a Quote or Sales Order flows directly with immediate visual feedback and navigation.

---

## 3. Exact Bilingual Copy Blocks Ready to Drop Into Existing Sections

### A. Bento Grid / Features Showcase Card (Add or Upgrade)
- **FA Title:** `کارتابل مرکزی وظایف، پیگیری‌ها و تقویم`
- **FA Description:** `تمام کارهای روزمره، پیگیری مشتریان، معاملات، قراردادها، فاکتورها و وظایف پروژه‌ها در یک نمای لیست، کانبان و تقویم رنگی (شمسی/میلادی). با تب «سپرده‌شده توسط من»، ثبت پیگیری مستقیم از هر بخش و زنجیره «تکمیل و پیگیری بعدی» هیچ قولی فراموش نمی‌شود.`
- **EN Title:** `Central Tasks, Follow-ups & Smart Calendar`
- **EN Description:** `Unify daily to-dos, customer & deal follow-ups, contracts, invoices, and project tasks across List, Kanban, and a color-coded Calendar. Track handed-off work in "Delegated by Me" and close calls with one-step "Complete & Schedule Next Follow-up".`

### B. Security / Governance Section — Update Data Scope Explainer (2 Levels → 3 Levels)
- **FA Title:** `محدوده مشاهده داده در ۳ سطح (فرد، دپارتمان، کل سازمان)`
- **FA Description:** `دسترسی کاربران فقط محدود به ماژول‌ها نیست. برای هر نقش یا عضو تعیین کنید که «فقط اطلاعات خودش»، «اطلاعات دپارتمان خودش» (متصل به چارت منابع انسانی) یا «کل سازمان» را ببیند. این محدودیت در سمت سرور روی لیست‌ها، وظایف، جستجو، خروجی اکسل و حتی دستیار هوش مصنوعی اعمال می‌شود.`
- **EN Title:** `3-Level Row-Level Data Scope (Own, Department, Organization)`
- **EN Description:** `Go beyond module permissions. Scope any role or teammate to "Own Records", "Own HR Department", or "All Organization"—enforced server-side across lists, tasks, search, CSV exports, and AI Copilot, with creator-safe task deletion.`

### C. Deployment / Office LAN Section — Add Real-Time Sync Bullet
- **FA Bullet:** `همگام‌سازی لحظه‌ای چندکاربره: تغییرات همکاران هم در نسخه ابری و هم روی شبکه داخلی دفتر (LAN) به‌صورت زنده و بدون نیاز به رفرش صفحه نمایش داده می‌شود.`
- **EN Bullet:** `Real-Time Multi-User Sync: Changes made by teammates appear live across Pro Cloud and Office LAN with zero manual page refreshes.`

### D. Finance / Service Agencies Highlight — Add Manual Invoicing Note
- **FA Bullet:** `صدور فاکتور مستقیم و دستی بدون نیاز به تعریف قبلی کالا در انبار + امکان ویرایش ارزش مشتری (مناسب کسب‌وکارهای خدماتی).`
- **EN Bullet:** `Issue direct manual/ad-hoc invoices without pre-entering inventory products, plus editable customer value (LTV)—ideal for service teams.`

### E. FAQ Updates (Update Existing #4 & #10, Add New FAQ)
- **Update FAQ #4 (Data Scope):**
  - **FA Q:** `آیا می‌توان دسترسی کارشناسان فروش و مدیران دپارتمان‌ها را از هم جدا کرد؟`
  - **FA A:** `بله. سیستم محدوده مشاهده داده (Row-Level Data Scope) در ۳ سطح «فقط خودش»، «دپارتمان خودش» و «کل سازمان» روی سرور پیاده‌سازی شده است و روی مشتریان، معاملات، فاکتورها، وظایف، جستجو، خروجی اکسل و دستیار هوش مصنوعی اعمال می‌شود.`
  - **EN Q:** `Can sales reps and department managers be scoped to their own records or team?`
  - **EN A:** `Yes. Brandyar enforces 3-level server-side Row-Level Data Visibility Scope (own, department, or all) per role or individual user—isolating customers, deals, orders, invoices, tasks, CSV exports, search, and AI Copilot automatically.`
- **Add New FAQ (Tasks & Calendar):**
  - **FA Q:** `آیا برندیار برای پیگیری مشتریان و کارهای روزمره تقویم و کارتابل وظایف دارد؟`
  - **FA A:** `بله. بخش «وظایف» تمام کارهای روزمره، پیگیری مشتریان، معاملات، قراردادها، فاکتورها و وظایف پروژه‌ها را در سه نمای لیست، کانبان و تقویم (شمسی یا میلادی با تفکیک رنگی انواع کارها) یکپارچه می‌کند. همچنین تب «سپرده‌شده توسط من» پیگیری کارهای واگذارشده به همکاران را شفاف نگه می‌دارد و تغییرات همه کاربران به‌صورت زنده بدون نیاز به رفرش نمایش داده می‌شود.`
  - **EN Q:** `Does Brandyar include a central tasks hub and calendar for customer follow-ups?`
  - **EN A:** `Yes. The central Tasks hub unifies daily to-dos, customer & deal follow-ups, contracts, invoices, and project deliverables across List, Kanban, and a color-coded Calendar—complete with "Delegated by Me" tracking, one-step "Complete & Schedule Next Follow-up", and real-time multi-user sync.`

---

## 4. Ready-to-Paste Prompt for Your Website Project

```text
Update our existing Brandyar marketing website (brandyar.com) for release v1.0.9 using ONLY the attached update-v1.0.9.md brief.

Strict instructions:
1. Keep our existing visual design, layout, header/footer, and working dynamic APIs untouched.
2. Add the new "Central Tasks, Follow-ups & Smart Calendar" feature card/highlights in both Persian (FA) and English (EN) across the Home Bento Grid, Features section, and FAQ.
3. Search and replace every older reference to 2-level data scope ("all vs own") with the new 3-level Row-Level Data Scope ("own / department / all") on the Home page, Security section, Comparison Table, and FAQs.
4. Add concise proof points for Real-Time Multi-User Sync (Cloud & Office LAN), Direct Manual Invoicing (no catalog required), and Editable Customer Value (LTV).
5. Verify both FA (RTL) and EN (LTR) views remain balanced and clean with zero layout overflow.
```
