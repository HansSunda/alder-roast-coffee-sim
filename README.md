# Alder & Roast Coffee Co. — Autonomous Coffee Shop Business Simulation

Sebuah **lingkungan simulasi bisnis kedai kopi otonom** yang dirancang sebagai proyek portofolio *Data Analyst* & *Business Intelligence* end-to-end.

Aplikasi ini **bukan dashboard dummy statis**. Di belakang layarnya ada mesin simulasi kausal yang menjalankan operasional bisnis hari demi hari secara mandiri—mulai dari kedatangan pelanggan dengan profil berbeda, keputusan beli berdasarkan harga & promo, pengurangan stok bahan per resep (*BOM*), pembusukan bahan (*spoilage waste*), restock supplier, hingga pembukuan P&L yang ter-rekonsiliasi ketat di PostgreSQL.

---

## Link Live (Bisa Dibuka di Laptop & HP)

- **Live Web App**: https://alder-roast-coffee-sim.vercel.app
- **Interactive SQL Lab**: https://alder-roast-coffee-sim.vercel.app/sql-lab
- **Analytics Workbench**: https://alder-roast-coffee-sim.vercel.app/analytics
- **Live Google Sheets Dataset**: [Alder & Roast Operational Dataset](https://docs.google.com/spreadsheets/d/1NdeHHaZEOOJXJl1YTjJm1NVBu52OmYI5TmXwvkFOpHI/edit)

---

## Panduan Singkat 5 Halaman Utama

| Halaman | Apa yang Bisa Dicoba |
| :--- | :--- |
| **`/` — Coffeehouse** | Melihat **HD Digital Twin** lantai kafe yang memutar transaksi & aktivitas nyata dari PostgreSQL (tamu per segmen, barista, stok etalase kue, pengiriman supplier) serta mencoba order langsung lewat **Counter Ticket** untuk melihat dampaknya terhadap stok & floor kafe. |
| **`/ops` — Operations** | Memantau **SQL Double-Check Accounting Audit (10 invarian, `0.0000` drift)**, status kas, kontrol jam simulasi *(terproteksi passcode admin)*, serta 7 tab ledger operasional (transaksi, stok/BOM, PO supplier & waste, marketing, business events, pelanggan, P&L harian). |
| **`/decisions` — Decisions** | Melihat **7 tuas keputusan manajemen** (ubah harga, tambah menu baru, atur *reorder point/quantity*, promo, jam buka) beserta catatan dampak kausal **7 hari Before vs. After**. |
| **`/analytics` — Analytics** | Workbench analitik 7 tab (Executive Overview, Sales, Customers & Cohorts, Products, Inventory & Supply, Marketing ROI, Financials) lengkap dengan **Download CSV Star Schema** & link Google Sheets. |
| **`/sql-lab` — SQL Lab** | Menjalankan **query PostgreSQL read-only (`SELECT` / `WITH`)** secara langsung terhadap **36 tabel & view**, lengkap dengan explorer daftar tabel/kolom, tombol **Preview** 1-klik, dan export hasil query ke CSV. |

---

## Alur Kausal Simulasi Bisnis

```mermaid
flowchart LR
  P["Harga & Promo"] --> D["Permintaan & Kedatangan Agen"]
  D --> O["Order & Pembayaran"]
  O --> I["Konsumsi Stok Resep (BOM)"]
  I --> S["Spoilage / Reorder PO / Stockout"]
  S --> SAT["Kepuasan & Rating Pelanggan"]
  SAT --> RET["Retensi & Churn Pelanggan"]
  O --> FIN["P&L + 10-Invariant Audit"]
```

Setiap perubahan variabel bisnis saling memengaruhi secara berantai—misalnya menaikkan *reorder quantity* bahan mudah busuk akan menekan *stockout*, tetapi bisa menaikkan biaya *spoilage waste* dan menurunkan *net margin*.

---

## Tech Stack & Lapisan Data

- **Frontend & API**: Next.js 16 (App Router, React, TypeScript, Tailwind CSS), di-host di **Vercel** (`sin1`).
- **Database & Autonomous Engine**: **Supabase PostgreSQL** (`ap-southeast-1`) + **Deno Edge Function** (`supabase/functions/sim-engine`) + **`pg_cron`** (`*/5 * * * *` saat mode auto aktif).
- **Analytical Star Schema**: 13 views siap BI (`dim_date`, `dim_customer`, `dim_product`, `dim_supplier`, `dim_promotion`, `fact_orders`, `fact_order_items`, `fact_inventory_movements`, `fact_marketing`, `fact_customer_activity`, `fact_daily_pnl`, `v_cohort_retention`, `v_hourly_weekday_demand`).
- **BI & Export Kit (`analytics/`)**:
  - `analytics/sql_case_studies.sql` — Kumpulan query diagnostik bisnis.
  - `analytics/powerbi_guide.md` — Panduan koneksi Power BI Desktop & formula DAX.
  - `scripts/export_star_schema_csv.mjs` & `scripts/sync_to_gsheets.mjs` — Script export CSV penuh dan sinkronisasi Google Sheets.

---

## Contoh Query untuk Dicoba di `/sql-lab`

Kamu bisa langsung copy-paste salah satu query di bawah ini ke kotak SQL di [/sql-lab](https://alder-roast-coffee-sim.vercel.app/sql-lab):

### 1. Cek Ranking Margin Produk
```sql
SELECT
  product_name,
  category,
  selling_price,
  unit_cogs,
  unit_contribution_margin,
  gross_margin_pct
FROM public.dim_product
ORDER BY gross_margin_pct DESC;
```

### 2. Bandingkan Revenue, Waste, dan Net Profit Harian
```sql
SELECT
  sim_day,
  sim_date,
  total_orders,
  net_revenue,
  gross_profit,
  waste_cost,
  operating_expenses,
  net_profit
FROM public.fact_daily_pnl
ORDER BY sim_day DESC
LIMIT 15;
```

### 3. Analisis Segmen Pelanggan, LTV & Churn Rate
```sql
SELECT
  segment,
  COUNT(*) AS total_customers,
  COUNT(*) FILTER (WHERE is_churned) AS churned,
  ROUND(AVG(total_orders), 2) AS avg_orders,
  ROUND(AVG(total_spent), 2) AS avg_ltv_usd
FROM public.dim_customer
GROUP BY segment
ORDER BY avg_ltv_usd DESC;
```

---

## Menjalankan di Lokal

1. Install dependency:
   ```bash
   npm install
   ```
2. Salin `.env.example` menjadi `.env.local` lalu isi konfigurasi Supabase, secret/passcode Ops, dan ID Google Sheets milikmu:
   ```bash
   cp .env.example .env.local
   ```
3. Jalankan server development:
   ```bash
   npm run dev
   ```
4. Export Star Schema CSV atau sinkronkan ke Google Sheets:
   ```bash
   node scripts/export_star_schema_csv.mjs
   node scripts/sync_to_gsheets.mjs
   ```
