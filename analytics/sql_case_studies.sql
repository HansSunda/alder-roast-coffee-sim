-- Alder & Roast Coffee Co. — Portfolio SQL Diagnostic Case Studies
-- Run these directly against Supabase PostgreSQL (Star Schema + Operational Tables)

-- 1. Revenue vs. Net Profit Divergence (Why did revenue grow while early days had net losses?)
SELECT
  sim_day,
  sim_date,
  total_orders,
  net_revenue,
  gross_profit,
  waste_cost,
  operating_expenses,
  net_profit,
  ROUND(waste_cost / NULLIF(net_revenue, 0) * 100, 1) AS waste_pct_of_rev,
  ROUND(operating_expenses / NULLIF(net_revenue, 0) * 100, 1) AS opex_pct_of_rev
FROM public.fact_daily_pnl
ORDER BY sim_day;

-- 2. Cohort Retention Matrix (How well do early vs later acquisition weeks retain?)
SELECT
  cohort_label,
  cohort_size,
  week_offset,
  active_customers,
  retention_rate_pct,
  cohort_revenue
FROM public.v_cohort_retention
ORDER BY cohort_week, week_offset;

-- 3. Promotion Incrementality & ROI (Which campaigns actually generated profitable incremental sales?)
SELECT
  promo_code,
  promo_name,
  promo_type,
  SUM(impressions) AS total_impressions,
  SUM(redemptions) AS total_redemptions,
  ROUND(SUM(redemptions)::numeric / NULLIF(SUM(impressions), 0) * 100, 2) AS ctr_conversion_pct,
  SUM(discount_cost) AS total_discount_cost,
  SUM(marketing_spend) AS total_ad_spend,
  SUM(total_campaign_cost) AS all_in_cost,
  SUM(attributed_revenue) AS attributed_revenue,
  SUM(incremental_revenue) AS incremental_revenue,
  ROUND((SUM(incremental_revenue) - SUM(total_campaign_cost)) / NULLIF(SUM(total_campaign_cost), 0) * 100, 1) AS net_roi_pct
FROM public.fact_marketing
GROUP BY promo_code, promo_name, promo_type
ORDER BY net_roi_pct DESC;

-- 4. Perishable Waste Root-Cause Breakdown (Which ingredients drive spoilage cost?)
SELECT
  ingredient_sku,
  ingredient_name,
  unit,
  COUNT(*) AS spoilage_events,
  ROUND(ABS(SUM(quantity_delta)), 2) AS total_qty_wasted,
  ROUND(ABS(SUM(total_cost_impact)), 2) AS total_waste_cost_usd
FROM public.fact_inventory_movements
WHERE movement_type = 'spoilage_waste'
GROUP BY ingredient_sku, ingredient_name, unit
ORDER BY total_waste_cost_usd DESC;

-- 5. Product Contribution Margin Ranking (Volume vs Unit Economics)
SELECT
  p.product_name,
  p.category,
  p.selling_price,
  p.unit_cogs,
  p.unit_contribution_margin,
  p.gross_margin_pct,
  COALESCE(SUM(f.quantity), 0) AS units_sold,
  COALESCE(SUM(f.net_line_revenue), 0) AS net_revenue,
  COALESCE(SUM(f.line_gross_profit), 0) AS total_contribution_profit
FROM public.dim_product p
LEFT JOIN public.fact_order_items f ON f.product_id = p.product_id
GROUP BY p.product_id, p.product_name, p.category, p.selling_price, p.unit_cogs, p.unit_contribution_margin, p.gross_margin_pct
ORDER BY total_contribution_profit DESC;

-- 6. Hourly Queue Bottlenecks vs. Customer Satisfaction
SELECT
  sim_hour,
  day_type,
  order_count,
  net_revenue,
  avg_order_value,
  avg_wait_seconds,
  avg_rating
FROM public.v_hourly_weekday_demand
ORDER BY day_type, sim_hour;

-- 7. Customer Segment LTV, Purchase Frequency, and Churn Rate
SELECT
  segment,
  COUNT(*) AS customer_count,
  COUNT(*) FILTER (WHERE is_churned) AS churned_count,
  ROUND(COUNT(*) FILTER (WHERE is_churned)::numeric / COUNT(*) * 100, 1) AS churn_rate_pct,
  ROUND(AVG(total_orders), 2) AS avg_orders_per_customer,
  ROUND(AVG(total_spent), 2) AS avg_ltv_usd,
  SUM(total_spent) AS segment_total_revenue
FROM public.dim_customer
GROUP BY segment
ORDER BY avg_ltv_usd DESC;
