# Alder & Roast Coffee Co. — Autonomous Coffee Shop Business Simulation

An autonomous, causal business simulation environment built as an end-to-end **Data Analyst & Business Intelligence portfolio project**. Rather than storing static random rows, a backend simulation engine operates a virtual specialty coffeehouse day-by-day—generating heterogeneous customer visits, recipe-level ingredient consumption, supplier POs, spoilage waste, promotions, market events, and strictly reconciled P&L statements.

## Live Resources

- **Live Web App (Desktop & Mobile)**: https://alder-roast-coffee-sim.vercel.app
- **Interactive SQL Lab**: https://alder-roast-coffee-sim.vercel.app/sql-lab
- **Live Google Sheets Sync Layer**: [Alder & Roast Operational Dataset](https://docs.google.com/spreadsheets/d/1NdeHHaZEOOJXJl1YTjJm1NVBu52OmYI5TmXwvkFOpHI/edit)

## Application Surfaces

| Route | Purpose |
| :--- | :--- |
| `/` | **Storefront & HD Pixel-Art Digital Twin** — Live replay of real PostgreSQL transactions, customer segments, baristas, pastry stock, supplier deliveries, and interactive counter POS checkout. |
| `/ops` | **Operations & Accounting Audit** — Simulation clock controls (`Start/Pause Auto`, `+1/+7/+30 Days`, deterministic `seed`), 10-invariant SQL accounting verification (`0.0000` drift), and 7 operational ledger tabs. |
| `/decisions` | **Management Decisions & Causal Impact** — 7 operational levers (pricing, recipe, reorder policy, new SKU launch, promo toggle, operating hours) paired with an automatic 7-day **Before vs. After** causal ledger. |
| `/analytics` | **Analytics Workbench** — 7 interactive analytical tabs (Executive P&L, Revenue & Product Mix, Customer Cohorts, Inventory & Waste, Marketing ROI, Customer Experience, Financials) plus one-click Star Schema CSV exports. |
| `/sql-lab` | **Interactive Read-Only SQL Lab** — Live PostgreSQL query box (`SELECT` / `WITH`), 36-object Tables & Views schema browser with 1-click row previews, and CSV result downloads. |

## Architecture & Tech Stack

- **Frontend & API**: Next.js 16 (App Router, React, TypeScript, Tailwind CSS) deployed on Vercel (`sin1`) with responsive desktop and mobile navigation.
- **Transactional Database & Autonomous Engine**: Supabase PostgreSQL (`ap-southeast-1`) + Deno Edge Function (`supabase/functions/sim-engine`) + `pg_cron` (`*/5 * * * *` when running).
- **Analytical Data Layer**: Normalized OLTP schema reconciled into 13 Star Schema views (`dim_date`, `dim_customer`, `dim_product`, `dim_supplier`, `dim_promotion`, `fact_orders`, `fact_order_items`, `fact_inventory_movements`, `fact_marketing`, `fact_customer_activity`, `fact_daily_pnl`, `v_cohort_retention`, `v_hourly_weekday_demand`).
- **BI & Reporting Kit (`analytics/`)**:
  - `analytics/sql_case_studies.sql` — 7 diagnostic SQL queries for margin, spoilage, cohort retention, promo ROI, and Before/After experiments.
  - `analytics/powerbi_guide.md` — Direct PostgreSQL/CSV Star Schema modeling guide and DAX measures.
  - `scripts/export_star_schema_csv.mjs` & `scripts/sync_to_gsheets.mjs` — Full Star Schema CSV export and Google Sheets sync pipeline.

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and configure your Supabase, Ops secret/passcode, and optional Google Sheets ID:
   ```bash
   cp .env.example .env.local
   ```
3. Run the development server:
   ```bash
   npm run dev
   ```
4. Export Star Schema CSVs or sync to Google Sheets:
   ```bash
   node scripts/export_star_schema_csv.mjs
   node scripts/sync_to_gsheets.mjs
   ```
