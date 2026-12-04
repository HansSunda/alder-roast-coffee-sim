# Power BI Integration Guide — Alder & Roast Coffee Co.

This project exposes a clean **Star Schema** in PostgreSQL (`public` schema) and downloadable CSV exports (`analytics/exports/`).

## Option A: Direct Connection to Supabase PostgreSQL (Live Refresh)
1. In Power BI Desktop, select **Get Data → PostgreSQL database**.
2. **Server**: `db.zachecpnityvaiqapxzo.supabase.co:5432` (or your Supabase Pooler host on port `6543` if on IPv4-only networks).
3. **Database**: `postgres`
4. Navigate to the `public` schema and select the Star Schema views:
   - **Dimensions**: `dim_date`, `dim_customer`, `dim_product`, `dim_supplier`, `dim_promotion`
   - **Facts**: `fact_orders`, `fact_order_items`, `fact_inventory_movements`, `fact_marketing`, `fact_customer_activity`, `fact_daily_pnl`
   - **Pre-Aggregated Views**: `v_cohort_retention`, `v_hourly_weekday_demand`, `v_accounting_reconciliation`

## Option B: Offline Star Schema CSV Import
1. Run `node scripts/export_star_schema_csv.mjs` (or download from `/analytics`).
2. Import all CSV files from `analytics/exports/` via **Get Data → Text/CSV**.

## Recommended Model Relationships (1 : Many, Single Filter Direction)
- `dim_date[date_key]` → `fact_orders[date_key]`
- `dim_date[date_key]` → `fact_order_items[date_key]`
- `dim_date[date_key]` → `fact_daily_pnl[date_key]`
- `dim_date[date_key]` → `fact_marketing[date_key]`
- `dim_date[date_key]` → `fact_inventory_movements[date_key]`
- `dim_customer[customer_id]` → `fact_orders[customer_id]`
- `dim_product[product_id]` → `fact_order_items[product_id]`
- `dim_promotion[promotion_id]` → `fact_orders[promotion_id]` and `fact_marketing[promotion_id]`
- `dim_supplier[supplier_id]` → `fact_inventory_movements[supplier_id]`

## Ready-to-Use DAX Measures
```dax
Total Net Revenue = SUM(fact_orders[net_revenue])
Total COGS = SUM(fact_orders[total_cogs])
Gross Profit = SUM(fact_orders[gross_profit])
Gross Margin % = DIVIDE([Gross Profit], [Total Net Revenue], 0)
Total Waste Cost = SUM(fact_daily_pnl[waste_cost])
Total OpEx = SUM(fact_daily_pnl[operating_expenses])
Net Profit = SUM(fact_daily_pnl[net_profit])
Net Margin % = DIVIDE([Net Profit], [Total Net Revenue], 0)
AOV = DIVIDE([Total Net Revenue], COUNTROWS(fact_orders), 0)
Promo ROI % = DIVIDE(SUM(fact_marketing[incremental_revenue]) - SUM(fact_marketing[total_campaign_cost]), SUM(fact_marketing[total_campaign_cost]), 0)
```
