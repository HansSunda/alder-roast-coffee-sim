export interface SimulationConfig {
  id: number;
  business_name: string;
  currency_code: string;
  seed: number;
  rng_state: number;
  status: "running" | "paused";
  current_sim_day: number;
  sim_start_date: string;
  speed_multiplier: number;
  tick_interval_minutes: number;
  opening_hour: number;
  closing_hour: number;
  starting_cash: number;
  cash_balance: number;
  last_real_tick_at: string | null;
  updated_at: string;
}

export interface ProductCatalogItem {
  id: number;
  sku: string;
  name: string;
  category: "coffee" | "non_coffee" | "food";
  description: string;
  selling_price: number;
  prep_time_seconds: number;
  base_popularity: number;
  quality_score: number;
  is_active: boolean;
  is_available: boolean;
  estimated_cogs: number;
  gross_margin_pct: number;
  max_producible_units: number;
  in_stock: boolean;
}

export interface AccountingReconciliation {
  total_orders: number;
  orders_revenue: number;
  payments_total: number;
  order_items_revenue: number;
  orders_cogs: number;
  order_items_cogs: number;
  inventory_consumption_cost: number;
  orders_gross_profit: number;
  daily_metrics_revenue: number;
  daily_metrics_cogs: number;
  revenue_vs_payments_diff: number;
  revenue_vs_items_diff: number;
  cogs_vs_items_diff: number;
  cogs_vs_inventory_diff: number;
  daily_metrics_revenue_diff: number;
  daily_metrics_cogs_diff: number;
  is_reconciled: boolean;
  orders_discounts: number;
  order_items_discounts: number;
  redemptions_discounts: number;
  total_waste_cost: number;
  total_operating_expenses: number;
  total_marketing_expenses: number;
  total_net_profit: number;
  discounts_vs_items_diff: number;
  discounts_vs_redemptions_diff: number;
  waste_vs_inventory_diff: number;
  opex_vs_daily_diff: number;
}

export interface DailyMetricRow {
  sim_day: number;
  sim_date: string;
  total_orders: number;
  autonomous_orders: number;
  manual_orders: number;
  stockout_walkaways: number;
  price_walkaways: number;
  gross_revenue: number;
  discount_total: number;
  net_revenue: number;
  cogs: number;
  gross_profit: number;
  restock_spend: number;
  payment_fees: number;
  ending_cash_balance: number;
  new_customers: number;
  returning_customers: number;
  avg_order_value: number;
  avg_satisfaction: number | null;
  demand_multiplier: number;
  waste_cost: number;
  operating_expenses: number;
  marketing_expenses: number;
  net_profit: number;
  churned_customers: number;
  active_events_count: number;
  promo_redemptions: number;
}

export interface IngredientWithSupplier {
  id: number;
  sku: string;
  name: string;
  unit: "g" | "ml" | "pcs";
  supplier_id: number;
  unit_cost: number;
  base_unit_cost: number;
  current_stock: number;
  initial_stock: number;
  min_stock_level: number;
  reorder_point: number;
  reorder_quantity: number;
  daily_spoilage_rate: number;
  is_active: boolean;
  suppliers: { name: string; code: string; base_lead_time_days: number; price_multiplier: number } | null;
}

export interface OrderWithDetails {
  id: number;
  order_number: string;
  sim_day: number;
  sim_date: string;
  sim_timestamp: string;
  sim_hour: number;
  customer_id: number | null;
  customer_name_snapshot: string;
  channel: "walk_in" | "web_pickup" | "delivery";
  order_source: "autonomous" | "manual_web";
  status: string;
  promotion_id: number | null;
  subtotal: number;
  discount_total: number;
  total_amount: number;
  total_cogs: number;
  gross_profit: number;
  wait_time_seconds: number;
  satisfaction_rating: number | null;
  customers: { segment: string; customer_code: string } | null;
  order_items: Array<{
    id: number;
    product_id: number;
    quantity: number;
    unit_price: number;
    discount_amount: number;
    line_revenue: number;
    line_cogs: number;
    products: { name: string; sku: string; category: string } | null;
  }>;
  payments: { payment_method: string; processing_fee: number; status: string } | null;
}

export interface CustomerAgent {
  id: number;
  customer_code: string;
  full_name: string;
  segment: string;
  acquisition_sim_day: number;
  acquisition_date: string;
  preferred_category: string;
  preferred_channel: string;
  price_sensitivity: number;
  promo_sensitivity: number;
  base_visit_frequency: number;
  loyalty_score: number;
  satisfaction_score: number;
  churn_probability: number;
  is_churned: boolean;
  churned_sim_day: number | null;
  reactivated_sim_day: number | null;
  total_orders: number;
  total_spent: number;
  last_order_sim_day: number | null;
}

export interface InventoryMovementRow {
  id: number;
  ingredient_id: number;
  sim_day: number;
  sim_timestamp: string;
  movement_type: string;
  quantity_delta: number;
  unit_cost: number;
  total_cost_impact: number;
  balance_after: number;
  reference_type: string | null;
  reference_id: number | null;
  ingredients: { name: string; sku: string; unit: string } | null;
}

export interface SupplierOrderRow {
  id: number;
  po_number: string;
  supplier_id: number;
  ingredient_id: number;
  ordered_sim_day: number;
  expected_sim_day: number;
  delivered_sim_day: number | null;
  quantity: number;
  unit_cost: number;
  total_cost: number;
  delay_days: number;
  status: "pending" | "delayed" | "delivered" | "cancelled";
  suppliers: { name: string; code: string } | null;
  ingredients: { name: string; sku: string; unit: string } | null;
}

export interface PromotionRow {
  id: number;
  code: string;
  name: string;
  promo_type: string;
  discount_value: number;
  min_order_amount: number;
  target_product_id: number | null;
  start_sim_day: number;
  end_sim_day: number;
  daily_marketing_cost: number;
  budget_allocated: number;
  budget_spent: number;
  is_active: boolean;
  products: { name: string; sku: string } | null;
}

export interface PromotionDailyStat {
  promotion_id: number;
  sim_day: number;
  impressions: number;
  redemptions: number;
  discount_cost: number;
  marketing_spend: number;
  attributed_revenue: number;
  incremental_revenue: number;
}

export interface OperatingExpenseRow {
  id: number;
  sim_day: number;
  sim_date: string;
  category: string;
  description: string;
  amount: number;
  reference_type: string | null;
}

export interface BusinessEventRow {
  id: number;
  event_code: string;
  event_type: string;
  title: string;
  description: string;
  start_sim_day: number;
  end_sim_day: number;
  severity: "low" | "medium" | "high";
  impact_params: Record<string, unknown>;
  is_active: boolean;
}

export interface ManagementDecisionImpactRow {
  decision_id: number;
  decision_sim_day: number;
  decision_sim_date: string;
  decision_type: string;
  entity_type: string;
  entity_id: number | null;
  summary: string;
  previous_state: Record<string, unknown>;
  new_state: Record<string, unknown>;
  rationale: string;
  created_at: string;
  days_before_observed: number;
  days_after_observed: number;
  before_avg_orders: number;
  after_avg_orders: number;
  before_avg_revenue: number;
  after_avg_revenue: number;
  before_avg_waste: number;
  after_avg_waste: number;
  before_avg_net_profit: number;
  after_avg_net_profit: number;
  actor_email?: string | null;
}

export type UserRole = "admin" | "manager" | "member";

export interface AuthUserProfile {
  id: string;
  email: string;
  display_name: string;
  role: UserRole;
  created_at?: string;
}

export interface StorefrontFeedOrder {
  id: number;
  order_number: string;
  sim_day: number;
  sim_hour: number;
  sim_timestamp: string;
  customer_name: string;
  segment: string;
  channel: string;
  order_source: string;
  total_amount: number;
  discount_total: number;
  total_cogs: number;
  wait_time_seconds: number;
  satisfaction_rating: number | null;
  items: Array<{
    product_name: string;
    category: string;
    quantity: number;
  }>;
}

export interface StorefrontFeedWalkaway {
  id: number;
  sim_day: number;
  sim_timestamp: string;
  event_type: "visit_stockout_walkaway" | "visit_price_walkaway";
  customer_name: string;
  segment: string;
  product_name: string;
}

export interface StorefrontFeedRestock {
  id: number;
  po_number: string;
  delivered_sim_day: number;
  supplier_name: string;
  ingredient_name: string;
  unit: string;
  quantity: number;
  total_cost: number;
}

export interface StorefrontFeedIngredient {
  id: number;
  name: string;
  unit: string;
  current_stock: number;
  initial_stock: number;
  reorder_point: number;
}

export interface StorefrontLiveFeed {
  feed_sim_day: number;
  orders: StorefrontFeedOrder[];
  walkaways: StorefrontFeedWalkaway[];
  restocks: StorefrontFeedRestock[];
  active_events: BusinessEventRow[];
  active_promos: Array<{
    id: number;
    code: string;
    name: string;
    promo_type: string;
    discount_value: number;
  }>;
  ingredients: StorefrontFeedIngredient[];
}

export interface ManualOrderVisualSignal {
  id: number;
  order_number: string;
  customer_name: string;
  channel: string;
  total_amount: number;
  total_cogs: number;
  items: Array<{
    product_name: string;
    category: string;
    quantity: number;
  }>;
}
