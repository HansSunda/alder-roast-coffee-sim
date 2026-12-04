import { getPublicSupabase } from "@/lib/supabase";
import {
  BusinessEventRow,
  StorefrontFeedIngredient,
  StorefrontFeedOrder,
  StorefrontFeedRestock,
  StorefrontFeedWalkaway,
  StorefrontLiveFeed,
} from "@/lib/types";

function unwrapOne<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? (val[0] ?? null) : val;
}

function mapOrders(rows: unknown[]): StorefrontFeedOrder[] {
  return rows.map((raw) => {
    const row = raw as Record<string, unknown>;
    const cust = unwrapOne(row.customers as { segment?: string } | { segment?: string }[] | null);
    const rawItems = Array.isArray(row.order_items) ? row.order_items : [];
    const items = rawItems.map((it) => {
      const itemObj = it as Record<string, unknown>;
      const prod = unwrapOne(
        itemObj.products as
          | { name?: string; category?: string }
          | { name?: string; category?: string }[]
          | null
      );
      return {
        product_name: String(prod?.name ?? "Coffee Item"),
        category: String(prod?.category ?? "coffee"),
        quantity: Number(itemObj.quantity ?? 1),
      };
    });

    return {
      id: Number(row.id),
      order_number: String(row.order_number ?? ""),
      sim_day: Number(row.sim_day ?? 0),
      sim_hour: Number(row.sim_hour ?? 8),
      sim_timestamp: String(row.sim_timestamp ?? ""),
      customer_name: String(row.customer_name_snapshot ?? "Guest"),
      segment: String(cust?.segment ?? (row.order_source === "manual_web" ? "manual_web" : "loyal")),
      channel: String(row.channel ?? "walk_in"),
      order_source: String(row.order_source ?? "autonomous"),
      total_amount: Number(row.total_amount ?? 0),
      discount_total: Number(row.discount_total ?? 0),
      total_cogs: Number(row.total_cogs ?? 0),
      wait_time_seconds: Number(row.wait_time_seconds ?? 60),
      satisfaction_rating:
        row.satisfaction_rating !== null && row.satisfaction_rating !== undefined
          ? Number(row.satisfaction_rating)
          : null,
      items,
    };
  });
}

export async function loadStorefrontLiveFeed(currentSimDay: number): Promise<StorefrontLiveFeed> {
  const supabase = getPublicSupabase();
  let feedSimDay = currentSimDay;

  // Query orders for current simulation day first
  const orderSelect =
    "id, order_number, sim_day, sim_hour, sim_timestamp, customer_name_snapshot, channel, order_source, total_amount, discount_total, total_cogs, wait_time_seconds, satisfaction_rating, customers(segment), order_items(quantity, products(name, category))";

  let ordersRes = await supabase
    .from("orders")
    .select(orderSelect)
    .eq("sim_day", currentSimDay)
    .order("id", { ascending: true })
    .limit(50);

  if (ordersRes.error) throw new Error(ordersRes.error.message);

  let rawOrders = ordersRes.data ?? [];

  // Fallback to latest active day's orders if current day has none yet (e.g. start of day)
  if (rawOrders.length === 0 && currentSimDay > 0) {
    const latestRes = await supabase
      .from("orders")
      .select(orderSelect)
      .order("sim_day", { ascending: false })
      .order("id", { ascending: false })
      .limit(35);

    if (latestRes.error) throw new Error(latestRes.error.message);
    if (latestRes.data && latestRes.data.length > 0) {
      feedSimDay = Number(latestRes.data[0].sim_day ?? currentSimDay);
      rawOrders = latestRes.data
        .filter((r) => Number(r.sim_day) === feedSimDay)
        .reverse();
    }
  }

  const [walkawaysRes, restocksRes, eventsRes, promosRes, ingredientsRes] = await Promise.all([
    supabase
      .from("customer_events")
      .select("id, sim_day, sim_timestamp, event_type, metadata, customers(full_name, segment), products(name)")
      .eq("sim_day", feedSimDay)
      .in("event_type", ["visit_stockout_walkaway", "visit_price_walkaway"])
      .order("id", { ascending: true })
      .limit(20),
    supabase
      .from("supplier_orders")
      .select("id, po_number, delivered_sim_day, quantity, total_cost, suppliers(name), ingredients(name, unit)")
      .eq("status", "delivered")
      .eq("delivered_sim_day", feedSimDay)
      .order("id", { ascending: true })
      .limit(15),
    supabase
      .from("business_events")
      .select("*")
      .eq("is_active", true)
      .order("id", { ascending: false })
      .limit(10),
    supabase
      .from("promotions")
      .select("id, code, name, promo_type, discount_value")
      .eq("is_active", true)
      .lte("start_sim_day", currentSimDay)
      .gte("end_sim_day", currentSimDay)
      .order("id", { ascending: true }),
    supabase
      .from("ingredients")
      .select("id, name, unit, current_stock, initial_stock, reorder_point")
      .eq("is_active", true)
      .order("id", { ascending: true }),
  ]);

  for (const res of [walkawaysRes, restocksRes, eventsRes, promosRes, ingredientsRes]) {
    if (res.error) throw new Error(res.error.message);
  }

  const walkaways: StorefrontFeedWalkaway[] = (walkawaysRes.data ?? []).map((raw) => {
    const row = raw as Record<string, unknown>;
    const cust = unwrapOne(
      row.customers as { full_name?: string; segment?: string } | { full_name?: string; segment?: string }[] | null
    );
    const prod = unwrapOne(row.products as { name?: string } | { name?: string }[] | null);
    const meta = (row.metadata as Record<string, unknown> | null) ?? {};

    return {
      id: Number(row.id),
      sim_day: Number(row.sim_day ?? feedSimDay),
      sim_timestamp: String(row.sim_timestamp ?? ""),
      event_type:
        row.event_type === "visit_price_walkaway"
          ? "visit_price_walkaway"
          : "visit_stockout_walkaway",
      customer_name: String(cust?.full_name ?? "Guest"),
      segment: String(cust?.segment ?? "price_sensitive"),
      product_name: String(prod?.name ?? meta.product_name ?? "Menu Item"),
    };
  });

  const restocks: StorefrontFeedRestock[] = (restocksRes.data ?? []).map((raw) => {
    const row = raw as Record<string, unknown>;
    const sup = unwrapOne(row.suppliers as { name?: string } | { name?: string }[] | null);
    const ing = unwrapOne(
      row.ingredients as { name?: string; unit?: string } | { name?: string; unit?: string }[] | null
    );

    return {
      id: Number(row.id),
      po_number: String(row.po_number ?? ""),
      delivered_sim_day: Number(row.delivered_sim_day ?? feedSimDay),
      supplier_name: String(sup?.name ?? "Supplier"),
      ingredient_name: String(ing?.name ?? "Ingredient"),
      unit: String(ing?.unit ?? "units"),
      quantity: Number(row.quantity ?? 0),
      total_cost: Number(row.total_cost ?? 0),
    };
  });

  const activePromos = (promosRes.data ?? []).map((raw) => ({
    id: Number(raw.id),
    code: String(raw.code ?? ""),
    name: String(raw.name ?? ""),
    promo_type: String(raw.promo_type ?? ""),
    discount_value: Number(raw.discount_value ?? 0),
  }));

  const ingredients: StorefrontFeedIngredient[] = (ingredientsRes.data ?? []).map((raw) => ({
    id: Number(raw.id),
    name: String(raw.name ?? ""),
    unit: String(raw.unit ?? "units"),
    current_stock: Number(raw.current_stock ?? 0),
    initial_stock: Number(raw.initial_stock ?? 0),
    reorder_point: Number(raw.reorder_point ?? 0),
  }));

  return {
    feed_sim_day: feedSimDay,
    orders: mapOrders(rawOrders),
    walkaways,
    restocks,
    active_events: (eventsRes.data ?? []) as BusinessEventRow[],
    active_promos: activePromos,
    ingredients,
  };
}
