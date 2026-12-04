import { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { clamp, round2, round4 } from "./rng.ts";
import {
  IngredientRow,
  PendingMovement,
  ProductRow,
  RecipeRow,
  SimConfig,
  addDaysIso,
  consumeIngredientsForOrderItem,
  getPaymentFeeRate,
  makeSimTimestamp,
  syncProductAvailability,
} from "./sim_shared.ts";
import { advanceDays } from "./sim_days.ts";

export async function placeManualOrder(
  supabase: SupabaseClient,
  payload: {
    customer_name: string;
    channel: "walk_in" | "web_pickup";
    payment_method: "card" | "digital_wallet" | "cash";
    items: Array<{ product_id: number; quantity: number }>;
  }
) {
  if (!payload.items || payload.items.length === 0) {
    throw new Error("Order must include at least one item.");
  }

  const [cfgRes, ingRes, prodRes, recRes] = await Promise.all([
    supabase.from("simulation_config").select("*").eq("id", 1).single(),
    supabase.from("ingredients").select("*").order("id"),
    supabase.from("products").select("*").order("id"),
    supabase.from("product_recipes").select("*"),
  ]);
  if (cfgRes.error || !cfgRes.data) throw new Error("Missing simulation_config");
  const config = cfgRes.data as SimConfig;

  const ingredients: IngredientRow[] = (ingRes.data as IngredientRow[]).map((r) => ({
    ...r, unit_cost: Number(r.unit_cost), current_stock: Number(r.current_stock),
  }));
  const ingredientsById = new Map(ingredients.map((i) => [i.id, i]));

  const products: ProductRow[] = (prodRes.data as ProductRow[]).map((p) => ({
    ...p, selling_price: Number(p.selling_price),
  }));
  const productsById = new Map(products.map((p) => [p.id, p]));

  const recipesByProduct = new Map<number, RecipeRow[]>();
  for (const r of recRes.data as RecipeRow[]) {
    const list = recipesByProduct.get(r.product_id) ?? [];
    list.push({ ...r, quantity_required: Number(r.quantity_required) });
    recipesByProduct.set(r.product_id, list);
  }

  const requiredByIng = new Map<number, number>();
  for (const item of payload.items) {
    const qty = Math.floor(Number(item.quantity));
    if (qty <= 0 || qty > 20) throw new Error("Invalid item quantity.");
    const prod = productsById.get(item.product_id);
    if (!prod || !prod.is_active) throw new Error(`Product ${item.product_id} is not available.`);
    for (const r of recipesByProduct.get(prod.id) ?? []) {
      requiredByIng.set(r.ingredient_id, (requiredByIng.get(r.ingredient_id) ?? 0) + r.quantity_required * qty);
    }
  }

  for (const [ingId, needed] of requiredByIng.entries()) {
    const ing = ingredientsById.get(ingId);
    if (!ing || ing.current_stock < needed) {
      throw new Error(`INSUFFICIENT_STOCK: Not enough ${ing?.name ?? "ingredient"} to fulfill order.`);
    }
  }

  const simDay = Number(config.current_sim_day);
  const simDate = addDaysIso(config.sim_start_date, simDay);
  const now = new Date();
  const simHour = clamp(now.getUTCHours(), config.opening_hour, config.closing_hour - 1);
  const simTs = makeSimTimestamp(simDate, simHour, now.getUTCMinutes(), now.getUTCSeconds());

  const { count } = await supabase.from("orders").select("*", { count: "exact", head: true }).eq("sim_day", simDay);
  const orderNumber = `WEB-D${String(simDay).padStart(3, "0")}-${String((count ?? 0) + 1).padStart(4, "0")}`;

  let subtotal = 0, totalCogs = 0, prepTotal = 0;
  const pendingItems: Array<Record<string, unknown>> = [];
  const pendingMovements: PendingMovement[] = [];

  for (const item of payload.items) {
    const qty = Math.floor(Number(item.quantity));
    const prod = productsById.get(item.product_id)!;
    const lineRev = round2(prod.selling_price * qty);
    const { lineCogs, unitCogs } = consumeIngredientsForOrderItem(
      prod.id, qty, recipesByProduct, ingredientsById, simDay, simTs, orderNumber, pendingMovements
    );
    subtotal = round2(subtotal + lineRev);
    totalCogs = round4(totalCogs + lineCogs);
    prepTotal += prod.prep_time_seconds * qty;
    pendingItems.push({
      product_id: prod.id, quantity: qty, unit_price: round2(prod.selling_price),
      unit_cogs: unitCogs, discount_amount: 0, line_revenue: lineRev,
      line_cogs: lineCogs, line_gross_profit: round4(lineRev - lineCogs),
    });
  }

  const grossProfit = round4(subtotal - totalCogs);
  const payFee = round4(subtotal * getPaymentFeeRate(payload.payment_method));
  const customerName = payload.customer_name.trim().slice(0, 80) || "Walk-In Guest";

  const ordRes = await supabase.from("orders").insert({
    order_number: orderNumber, sim_day: simDay, sim_date: simDate, sim_timestamp: simTs, sim_hour: simHour,
    customer_id: null, customer_name_snapshot: customerName, channel: payload.channel,
    order_source: "manual_web", status: "completed", subtotal, discount_total: 0, tax_total: 0,
    total_amount: subtotal, total_cogs: totalCogs, gross_profit: grossProfit,
    wait_time_seconds: prepTotal + 45, satisfaction_rating: 4.80,
  }).select("id").single();
  if (ordRes.error || !ordRes.data) throw new Error(ordRes.error?.message || "Order insert failed");
  const orderId = ordRes.data.id as number;

  const [oiRes, payRes, movRes] = await Promise.all([
    supabase.from("order_items").insert(pendingItems.map((it) => ({ order_id: orderId, ...it }))),
    supabase.from("payments").insert({
      order_id: orderId, payment_method: payload.payment_method, amount: subtotal,
      processing_fee: payFee, status: "captured", paid_at_sim_timestamp: simTs,
    }),
    supabase.from("inventory_movements").insert(
      pendingMovements.map(({ orderNumber: _o, ...m }) => ({ ...m, reference_id: orderId }))
    ),
  ]);
  if (oiRes.error) throw new Error(oiRes.error.message);
  if (payRes.error) throw new Error(payRes.error.message);
  if (movRes.error) throw new Error(movRes.error.message);

  await Promise.all(
    Array.from(requiredByIng.keys()).map((ingId) =>
      supabase.from("ingredients").update({ current_stock: ingredientsById.get(ingId)!.current_stock }).eq("id", ingId)
    )
  );
  await syncProductAvailability(supabase, products, recipesByProduct, ingredientsById);

  const newCash = round2(Number(config.cash_balance) + subtotal - payFee);
  await supabase.from("simulation_config").update({ cash_balance: newCash, updated_at: new Date().toISOString() }).eq("id", 1);

  const { data: dm } = await supabase.from("daily_metrics").select("*").eq("sim_day", simDay).maybeSingle();
  const newTotalOrders = (dm ? Number(dm.total_orders) : 0) + 1;
  const newNetRev = round2((dm ? Number(dm.net_revenue) : 0) + subtotal);

  await supabase.from("daily_metrics").upsert({
    sim_day: simDay, sim_date: simDate, total_orders: newTotalOrders,
    autonomous_orders: dm ? Number(dm.autonomous_orders) : 0,
    manual_orders: (dm ? Number(dm.manual_orders) : 0) + 1,
    stockout_walkaways: dm ? Number(dm.stockout_walkaways) : 0,
    price_walkaways: dm ? Number(dm.price_walkaways) : 0,
    gross_revenue: round2((dm ? Number(dm.gross_revenue) : 0) + subtotal),
    discount_total: dm ? Number(dm.discount_total) : 0,
    net_revenue: newNetRev,
    cogs: round4((dm ? Number(dm.cogs) : 0) + totalCogs),
    gross_profit: round4((dm ? Number(dm.gross_profit) : 0) + grossProfit),
    restock_spend: dm ? Number(dm.restock_spend) : 0,
    payment_fees: round4((dm ? Number(dm.payment_fees) : 0) + payFee),
    ending_cash_balance: newCash,
    new_customers: dm ? Number(dm.new_customers) : 0,
    returning_customers: dm ? Number(dm.returning_customers) : 0,
    avg_order_value: round2(newNetRev / newTotalOrders),
    avg_satisfaction: dm?.avg_satisfaction ?? 4.80,
    demand_multiplier: dm?.demand_multiplier ?? 1.000,
  });

  return { order_id: orderId, order_number: orderNumber, sim_day: simDay, sim_date: simDate, total_amount: subtotal, total_cogs: totalCogs };
}

export async function tickIfRunning(supabase: SupabaseClient) {
  const { data: cfg, error } = await supabase.from("simulation_config").select("*").eq("id", 1).single();
  if (error || !cfg) throw new Error("Missing simulation_config");
  const config = cfg as SimConfig;
  if (config.status !== "running") {
    return { ticked: false, status: config.status, current_sim_day: Number(config.current_sim_day) };
  }
  const speed = Math.max(0.25, Number(config.speed_multiplier) || 1);
  const intervalMs = Math.max(15_000, (Number(config.tick_interval_minutes) * 60_000) / speed);
  const lastTickMs = config.last_real_tick_at ? new Date(config.last_real_tick_at).getTime() : 0;
  const daysDue = Math.min(10, Math.floor((Date.now() - lastTickMs) / intervalMs));
  if (daysDue < 1) {
    return { ticked: false, status: config.status, current_sim_day: Number(config.current_sim_day) };
  }
  const res = await advanceDays(supabase, daysDue);
  return { ticked: true, status: "running", current_sim_day: res.current_sim_day, days_simulated: res.days_simulated };
}

export async function setControl(
  supabase: SupabaseClient,
  payload: { status?: "running" | "paused"; speed_multiplier?: number; tick_interval_minutes?: number }
) {
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (payload.status === "running" || payload.status === "paused") {
    patch.status = payload.status;
    if (payload.status === "running") patch.last_real_tick_at = new Date().toISOString();
  }
  if (payload.speed_multiplier !== undefined) patch.speed_multiplier = clamp(Number(payload.speed_multiplier), 0.25, 20);
  if (payload.tick_interval_minutes !== undefined) patch.tick_interval_minutes = clamp(Math.round(Number(payload.tick_interval_minutes)), 1, 1440);
  const { data, error } = await supabase.from("simulation_config").update(patch).eq("id", 1).select("*").single();
  if (error || !data) throw new Error(error?.message || "Failed to update simulation_config");
  return data as SimConfig;
}

export async function resetSimulation(supabase: SupabaseClient, seedInput?: number) {
  const { data: cfg } = await supabase.from("simulation_config").select("*").eq("id", 1).single();
  const seed = seedInput && Number.isFinite(seedInput) ? Math.abs(Math.floor(seedInput)) : Number(cfg?.seed ?? 20260101);
  const startingCash = Number(cfg?.starting_cash ?? 25000);

  await supabase.from("customer_events").delete().gte("id", 0);
  await supabase.from("inventory_movements").delete().gte("id", 0);
  await supabase.from("payments").delete().gte("id", 0);
  await supabase.from("order_items").delete().gte("id", 0);
  await supabase.from("orders").delete().gte("id", 0);
  await supabase.from("daily_metrics").delete().gte("sim_day", 0);

  await supabase.from("customers").delete().gt("acquisition_sim_day", 0);
  const { data: baseCust } = await supabase.from("customers").select("id, segment");
  if (baseCust && baseCust.length > 0) {
    await Promise.all(
      baseCust.map((c) =>
        supabase.from("customers").update({
          total_orders: 0, total_spent: 0, last_order_sim_day: null, is_churned: false,
          satisfaction_score: c.segment === "churn_risk" ? 0.58 : 0.84,
        }).eq("id", c.id)
      )
    );
    await supabase.from("customer_events").insert(
      baseCust.map((c) => ({
        customer_id: c.id, sim_day: 0, sim_timestamp: "2026-01-01T06:00:00Z",
        event_type: "acquired", metadata: { segment: c.segment, source: "reset_seed" },
      }))
    );
  }

  const { data: ings } = await supabase.from("ingredients").select("id, initial_stock, unit_cost");
  if (ings && ings.length > 0) {
    await Promise.all(ings.map((i) => supabase.from("ingredients").update({ current_stock: Number(i.initial_stock) }).eq("id", i.id)));
    await supabase.from("inventory_movements").insert(
      ings.map((i) => ({
        ingredient_id: i.id, sim_day: 0, sim_timestamp: "2026-01-01T06:00:00Z",
        movement_type: "initial_stock", quantity_delta: Number(i.initial_stock),
        unit_cost: Number(i.unit_cost), total_cost_impact: round4(Number(i.initial_stock) * Number(i.unit_cost)),
        balance_after: Number(i.initial_stock), reference_type: "reset",
      }))
    );
  }

  await supabase.from("products").update({ is_available: true }).eq("is_active", true);
  await supabase.from("simulation_config").update({
    seed, rng_state: seed, status: "paused", current_sim_day: 0,
    cash_balance: startingCash, last_real_tick_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  }).eq("id", 1);

  return { ok: true, seed, current_sim_day: 0 };
}
