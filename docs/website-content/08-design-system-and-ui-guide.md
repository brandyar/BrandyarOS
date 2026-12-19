# 08 — Visual Design System & UI Craft Guide for `brandyar.com`

> **Role of this document:** Distills Brandyar's official `docs/DESIGN.md` and `docs/AGENTS.md` into actionable front-end styling tokens and UI conventions so the marketing website looks unmistakably like it belongs to the same product family as `my.brandyar.com`.

---

## 1. Visual Philosophy: Apple-Minimal Editorial + Precision Software

- **Atmosphere:** Calm, architectural, gallery-like restraint. Broad neutral canvases (`#ffffff`, `#f5f5f7`), crisp hairline borders (`#d2d2d7`), deep obsidian dark chapters (`#000000`), and a **single iconic action accent (`#0071e3`)**.
- **Contrast Over Clutter:** Separate sections using surface-color rhythm (White → Pale Gray → White → Pure Black → Pale Gray) rather than heavy drop shadows, neon glow blobs, or noisy decorative gradients.
- **Product As Hero:** Real software screenshots and interactive live-data previews (Seat Calculator, OS Auto-Download, Interactive Module Explorer) carry the visual weight—never generic 3D stock cartoons or sci-fi AI illustrations.

---

## 2. Exact Color Tokens

| Token / Role | Hex Value | Usage |
| :--- | :--- | :--- |
| **Pure White Canvas** | `#ffffff` | Primary hero, interactive feature grids, pricing tables |
| **Pale Apple Gray** | `#f5f5f7` | Alternating editorial feature bands, subtle cards, segmented tab tracks |
| **Obsidian Black** | `#000000` | High-drama dark chapters (Deployment / Desktop LAN / Enterprise / Footer CTA) |
| **Graphite Dark Cards** | `#272729` / `#1d1d1f` | Elevated cards and interactive panels on `#000000` dark chapters |
| **Primary Ink (Light Mode)** | `#1d1d1f` | Headings, high-contrast body text, dark-fill secondary buttons |
| **Secondary Neutral Ink** | `#6e6e73` | Supporting descriptions, captions, muted metadata |
| **Soft Hairline Border** | `#d2d2d7` | Card containment, dividers, light input outlines |
| **Strong Control Border** | `#86868b` | Focused/dense configurator borders and inactive dots |
| **Brand Action Blue** | `#0071e3` | Primary CTA buttons, active focus rings, selected sliders |
| **Inline Link Blue (Light)** | `#0066cc` | Text links on white/gray surfaces |
| **High-Luminance Blue (Dark)** | `#2997ff` | Links and emphasis accents on `#000000` dark chapters |
| **Semantic Status (Used Sparingly)** | Emerald `#059669` / Amber `#d97706` / Rose `#e11d48` | Only inside live UI previews (e.g., Invoice Paid, Check Cleared, Low Stock) |

---

## 3. Bilingual Typography & Numeric Discipline

### Font Pairing
- **Persian (`dir="rtl"`, `lang="fa"`):** `Vazirmatn` (variable weight `400`, `500`, `600`, `700`) — load from Google Fonts or self-host WOFF2 for fast Iranian network performance.
- **English (`dir="ltr"`, `lang="en"`):** `SF Pro Display` / `SF Pro Text` system stack with `Inter` / `Inter Tight` fallback.
- **Monospace (API snippets, TaxIDs, URLs):** `JetBrains Mono` / `SF Mono` (`font-mono`).

### Typographic Scale
- **Hero Display H1:** `clamp(2.25rem, 5vw, 4rem)` (`36px–64px`), weight `600`–`700`, tight leading (`1.12` EN / `1.28` FA — Persian needs slightly more vertical leading so dots and ascenders never collide).
- **Section H2:** `clamp(1.75rem, 3.5vw, 3rem)` (`28px–48px`), weight `600`, leading `1.15` EN / `1.3` FA.
- **Card / Bento Title H3:** `20px–24px`, weight `600`.
- **Body Copy:** `16px–17px`, weight `400`, leading `1.55` EN / `1.75` FA, `#6e6e73` (or `#1d1d1f` for emphasized primary copy).
- **Mandatory `tabular-nums`:** Apply `tabular-nums` (`font-variant-numeric: tabular-nums`) to **every** price, seat calculator total, version number, release date, KPI stat, and table column so digits align smoothly without horizontal jitter when switching currency or dragging the seat slider.

---

## 4. Signature UI Patterns (Exact Parity with Brandyar App)

### A. Mandatory Segmented Control / Tab Switcher (From `AGENTS.md`)
Whenever switching between **Audience Playbooks**, **Billing Cycle (Monthly/Annual)**, **Currency (`IRT`/`USD`/`EUR`)**, or **Module Previews**, use Brandyar's exact Apple-style Segmented Control:
- **Outer Track:** `inline-flex items-center gap-1 rounded-[12px] bg-[#f5f5f7] p-1 border border-[#d2d2d7]/70`
- **Active Segment:** `rounded-[9px] bg-white px-3.5 py-1.5 text-[13px] font-semibold text-[#1d1d1f] shadow-xs`
- **Inactive Segment:** `rounded-[9px] px-3.5 py-1.5 text-[13px] font-medium text-[#6e6e73] hover:text-[#1d1d1f]`
- *(On dark `#000000` chapters, use `bg-[#1d1d1f] border-white/10` track and `bg-[#2c2c2e] text-white` active pill.)*

### B. Buttons & Inputs
- **Primary Action Button:** Capsule pill `rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white px-6 py-3 text-[15px] font-medium transition-all active:scale-[0.98]`.
- **Secondary Action Button (Light):** `rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] text-[#1d1d1f] px-6 py-3 text-[15px] font-medium`.
- **Secondary Action Button (Dark):** `rounded-full bg-white/10 hover:bg-white/15 text-white border border-white/15 px-6 py-3`.
- **Single-Line Inputs (`<input>`, `<select>`):** Brandyar's signature capsule input — `rounded-full bg-[#f5f5f7]/70 focus:bg-white border border-[#d2d2d7] focus:border-[#0071e3] px-4 py-2.5 text-[#1d1d1f]`.
- **Multi-Line `<textarea>`:** `rounded-[18px]` with matching border and soft focus ring.

### C. Radius Scale
- `9px–12px`: Segmented tabs, compact badges, small buttons
- `18px–24px`: Standard Bento cards, pricing tiers, form containers
- `28px–36px`: Hero product browser/desktop showcase frames, large spotlight modules
- `9999px` (`rounded-full`): Primary CTAs, search/form inputs, pill switches

---

## 5. Strict RTL (`fa`) & LTR (`en`) Engineering Rules

1. **Always use CSS Logical Properties** in Tailwind (`ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`, `text-start`, `text-end`) instead of physical `ml-*`, `mr-*`, `left-*`, `right-*`.
2. **Directional Icons:** Mirror directional arrows (`ArrowRight`, `ChevronRight`) in RTL using `rtl:rotate-180`. Do **not** mirror checkmarks, clocks, or brand marks.
3. **Bidi Safety for Technical Strings:** Wrap URLs (`https://my.brandyar.com`), version numbers (`v1.2.4`), code snippets, phone numbers, and Latin acronyms inside `dir="ltr" class="inline-block"` when rendered inside Persian RTL paragraphs so punctuation never jumps to the wrong side.
4. **Calendar & Number Formatting:** In Persian (`fa`), format release dates from `latest.json` using `Intl.DateTimeFormat('fa-IR', { calendar: 'persian', dateStyle: 'medium' })` and Toman currency cleanly with thousand separators.

---

## 6. Anti-AI-Slop Checklist (Design Quality Guardrails)

Before shipping `brandyar.com`, verify these 6 rules:
- **Zero Fake Logos / Fake Testimonials:** Never invent fake enterprise customer logos or fabricated "John Doe, CEO of Acme" quotes. Let real architecture metrics (77 tables, 14 modules, 14 countries, 9 currencies, 18 AI tools, 5 themes) and live interactive calculators build trust.
- **Zero Rainbow Gradients / Purple SaaS Clichés:** Stick strictly to the monochrome + `#0071e3` Apple palette.
- **Zero Floating Pill Spam:** Avoid stacking 6 colorful icon pills on top of every card. Keep copy crisp and structured.
- **No Unresponsive Static Mockups Only:** Make at least 3 signature parts genuinely interactive:
  1. **Hero Interactive Module Switcher** (switch between real app views cleanly)
  2. **Pricing Seat Calculator** (live API + instant currency/interval/seat math)
  3. **OS-Aware Desktop Download Card** (live `dl.brandyar.com/latest.json` detection)
- **Fast First Paint & Performance:** Preload `Vazirmatn` / `Inter`, lazy-load below-the-fold screenshots with explicit aspect ratios to guarantee zero layout shift (`CLS = 0`).
- **Mobile-First Polish:** Every comparison table, Bento grid, and segmented switcher must scroll/stack effortlessly at `375px` mobile widths in both RTL and LTR.
