import { NextResponse } from "next/server";
import { getPublicSupabase } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const supabase = getPublicSupabase();

    const [
      ordersRes,
      ingredientsRes,
      customersRes,
      movementsRes,
      dailyRes,
      catRes,
      recRes,
      allOrderItemsRes,
      supplierOrdersRes,
      promosRes,
      promoStatsRes,
      opexRes,
      eventsRes,
      activeCustCountRes,
      churnedCustCountRes,
    ] = await Promise.all([
      supabase
        .from("orders")
        .select(
          "*, customers(segment, customer_code), order_items(id, product_id, quantity, unit_price, discount_amount, line_revenue, line_cogs, products(name, sku, category)), payments(payment_method, processing_fee, status)"
        )
        .order("sim_day", { ascending: false })
        .order("id", { ascending: false })
        .limit(60),
      supabase
        .from("ingredients")
        .select("*, suppliers(name, code, base_lead_time_days, price_multiplier)")
        .order("id", { ascending: true }),
      supabase
        .from("customers")
        .select("*")
        .order("total_spent", { ascending: false })
        .order("id", { ascending: true })
        .limit(150),
      supabase
        .from("inventory_movements")
        .select("*, ingredients(name, sku, unit)")
        .order("sim_day", { ascending: false })
        .order("id", { ascending: false })
        .limit(80),
      supabase.from("daily_metrics").select("*").order("sim_day", { ascending: true }),
      supabase.from("v_product_catalog").select("*").order("id", { ascending: true }),
      supabase.from("v_accounting_reconciliation").select("*").single(),
      supabase
        .from("order_items")
        .select("product_id, quantity, line_revenue, line_cogs, line_gross_profit, products(name, category)"),
      supabase
        .from("supplier_orders")
        .select("*, suppliers(name, code), ingredients(name, sku, unit)")
        .order("ordered_sim_day", { ascending: false })
        .order("id", { ascending: false })
        .limit(60),
      supabase.from("promotions").select("*, products(name, sku)").order("start_sim_day", { ascending: true }),
      supabase.from("promotion_daily_stats").select("*").order("sim_day", { ascending: false }),
      supabase
        .from("operating_expenses")
        .select("*")
        .order("sim_day", { ascending: false })
        .order("id", { ascending: false })
        .limit(100),
      supabase
        .from("business_events")
        .select("*")
        .order("start_sim_day", { ascending: false })
        .order("id", { ascending: false })
        .limit(40),
      supabase.from("customers").select("*", { count: "exact", head: true }).eq("is_churned", false),
      supabase.from("customers").select("*", { count: "exact", head: true }).eq("is_churned", true),
    ]);

    for (const r of [
      ordersRes,
      ingredientsRes,
      customersRes,
      movementsRes,
      dailyRes,
      catRes,
      recRes,
      allOrderItemsRes,
      supplierOrdersRes,
      promosRes,
      promoStatsRes,
      opexRes,
      eventsRes,
      activeCustCountRes,
      churnedCustCountRes,
    ]) {
      if (r.error) throw new Error(r.error.message);
    }

    return NextResponse.json({
      orders: ordersRes.data ?? [],
      ingredients: ingredientsRes.data ?? [],
      customers: customersRes.data ?? [],
      movements: movementsRes.data ?? [],
      daily_metrics: dailyRes.data ?? [],
      catalog: catRes.data ?? [],
      reconciliation: recRes.data,
      order_items_summary: allOrderItemsRes.data ?? [],
      supplier_orders: supplierOrdersRes.data ?? [],
      promotions: promosRes.data ?? [],
      promotion_stats: promoStatsRes.data ?? [],
      operating_expenses: opexRes.data ?? [],
      business_events: eventsRes.data ?? [],
      active_customers_count: activeCustCountRes.count ?? 0,
      churned_customers_count: churnedCustCountRes.count ?? 0,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load operational dataset";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
