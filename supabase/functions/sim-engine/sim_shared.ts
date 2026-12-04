import { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { round4 } from "./rng.ts";

export interface SimConfig {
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
}

export interface IngredientRow {
  id: number;
  sku: string;
  name: string;
  unit: string;
  unit_cost: number;
  current_stock: number;
  initial_stock: number;
  min_stock_level: number;
  reorder_point: number;
  reorder_quantity: number;
  is_active: boolean;
}

export interface ProductRow {
  id: number;
  sku: string;
  name: string;
  category: "coffee" | "non_coffee" | "food";
  selling_price: number;
  prep_time_seconds: number;
  base_popularity: number;
  quality_score: number;
  is_active: boolean;
  is_available: boolean;
}

export interface RecipeRow {
  product_id: number;
  ingredient_id: number;
  quantity_required: number;
}

export interface CustomerRow {
  id: number;
  customer_code: string;
  full_name: string;
  segment: "loyal" | "frequent" | "price_sensitive" | "promo_driven" | "premium" | "occasional" | "churn_risk";
  acquisition_sim_day: number;
  acquisition_date: string;
  preferred_category: "coffee" | "non_coffee" | "food";
  preferred_product_id: number | null;
  price_sensitivity: number;
  promo_sensitivity: number;
  base_visit_frequency: number;
  preferred_channel: "walk_in" | "web_pickup" | "delivery";
  loyalty_score: number;
  satisfaction_score: number;
  churn_probability: number;
  is_churned: boolean;
  total_orders: number;
  total_spent: number;
  last_order_sim_day: number | null;
}

export interface PendingMovement {
  orderNumber: string;
  ingredient_id: number;
  sim_day: number;
  sim_timestamp: string;
  movement_type: "order_consumption";
  quantity_delta: number;
  unit_cost: number;
  total_cost_impact: number;
  balance_after: number;
  reference_type: string;
}

export function addDaysIso(startDateStr: string, days: number): string {
  const [y, m, d] = startDateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function makeSimTimestamp(simDate: string, hour: number, minute: number, second: number): string {
  return `${simDate}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:${String(second).padStart(2, "0")}Z`;
}

export function getPaymentFeeRate(method: "card" | "digital_wallet" | "cash"): number {
  return method === "card" ? 0.024 : method === "digital_wallet" ? 0.015 : 0;
}

export function canFulfill(
  productId: number,
  quantity: number,
  recipesByProduct: Map<number, RecipeRow[]>,
  ingredientsById: Map<number, IngredientRow>
): boolean {
  const recipes = recipesByProduct.get(productId) ?? [];
  if (recipes.length === 0) return false;
  for (const r of recipes) {
    const ing = ingredientsById.get(r.ingredient_id);
    if (!ing || ing.current_stock < r.quantity_required * quantity) return false;
  }
  return true;
}

export function consumeIngredientsForOrderItem(
  productId: number,
  quantity: number,
  recipesByProduct: Map<number, RecipeRow[]>,
  ingredientsById: Map<number, IngredientRow>,
  simDay: number,
  simTimestamp: string,
  orderNumber: string,
  pendingMovements: PendingMovement[]
): { lineCogs: number; unitCogs: number } {
  const recipes = recipesByProduct.get(productId) ?? [];
  let lineCogs = 0;
  let unitCogs = 0;

  for (const r of recipes) {
    const ing = ingredientsById.get(r.ingredient_id)!;
    const qtyDelta = round4(r.quantity_required * quantity);
    const costImpact = round4(qtyDelta * ing.unit_cost);
    ing.current_stock = round4(ing.current_stock - qtyDelta);
    lineCogs = round4(lineCogs + costImpact);
    unitCogs = round4(unitCogs + r.quantity_required * ing.unit_cost);

    pendingMovements.push({
      orderNumber,
      ingredient_id: ing.id,
      sim_day: simDay,
      sim_timestamp: simTimestamp,
      movement_type: "order_consumption",
      quantity_delta: -qtyDelta,
      unit_cost: round4(ing.unit_cost),
      total_cost_impact: -costImpact,
      balance_after: ing.current_stock,
      reference_type: "order",
    });
  }
  return { lineCogs, unitCogs };
}

export async function syncProductAvailability(
  supabase: SupabaseClient,
  products: ProductRow[],
  recipesByProduct: Map<number, RecipeRow[]>,
  ingredientsById: Map<number, IngredientRow>
): Promise<void> {
  const toEnable: number[] = [];
  const toDisable: number[] = [];
  for (const p of products) {
    const ok = p.is_active && canFulfill(p.id, 1, recipesByProduct, ingredientsById);
    if (ok && !p.is_available) toEnable.push(p.id);
    if (!ok && p.is_available) toDisable.push(p.id);
    p.is_available = ok;
  }
  if (toEnable.length > 0) await supabase.from("products").update({ is_available: true }).in("id", toEnable);
  if (toDisable.length > 0) await supabase.from("products").update({ is_available: false }).in("id", toDisable);
}
