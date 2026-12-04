import { getPublicSupabase } from "@/lib/supabase";

async function fetchAllRows<T = Record<string, unknown>>(
  viewName: string,
  orderCol: string,
  ascending = true,
  maxRows = 50000
): Promise<T[]> {
  const supabase = getPublicSupabase();
  const pageSize = 1000;
  const rows: T[] = [];
  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const { data, error } = await supabase
      .from(viewName)
      .select("*")
      .order(orderCol, { ascending })
      .range(offset, offset + pageSize - 1);
    if (error) throw new Error(`${viewName}: ${error.message}`);
    if (!data || data.length === 0) break;
    rows.push(...(data as T[]));
    if (data.length < pageSize) break;
  }
  return rows;
}

export async function loadAnalyticsDataset() {
  const supabase = getPublicSupabase();

  const [
    cfgRes,
    recRes,
    dailyRes,
    dimProdRes,
    dimCustRes,
    dimSupRes,
    factMktRes,
    cohortRes,
    hourlyRes,
    opexRes,
    poRes,
    eventsRes,
    allOrderItems,
    invMovements,
  ] = await Promise.all([
    supabase.from("simulation_config").select("*").eq("id", 1).single(),
    supabase.from("v_accounting_reconciliation").select("*").single(),
    supabase.from("fact_daily_pnl").select("*").order("sim_day", { ascending: true }),
    supabase.from("dim_product").select("*").order("product_id", { ascending: true }),
    supabase.from("dim_customer").select("*").order("total_spent", { ascending: false }),
    supabase.from("dim_supplier").select("*").order("supplier_id", { ascending: true }),
    supabase.from("fact_marketing").select("*").order("sim_day", { ascending: true }),
    supabase
      .from("v_cohort_retention")
      .select("*")
      .order("cohort_week", { ascending: true })
      .order("week_offset", { ascending: true }),
    supabase
      .from("v_hourly_weekday_demand")
      .select("*")
      .order("sim_hour", { ascending: true }),
    fetchAllRows<{ category: string; amount: number }>("operating_expenses", "id", true, 25000),
    supabase
      .from("supplier_orders")
      .select("status, total_cost")
      .eq("status", "delivered"),
    supabase.from("business_events").select("*").order("start_sim_day", { ascending: false }).limit(40),
    fetchAllRows<any>("fact_order_items", "order_item_id", true, 50000),
    fetchAllRows<any>("fact_inventory_movements", "movement_id", true, 50000),
  ]);

  for (const r of [
    cfgRes,
    recRes,
    dailyRes,
    dimProdRes,
    dimCustRes,
    dimSupRes,
    factMktRes,
    cohortRes,
    hourlyRes,
    poRes,
    eventsRes,
  ]) {
    if (r.error) throw new Error(r.error.message);
  }

  // Server-side rollups so /analytics stays lightweight even after 365+ simulated days
  const prodPerfMap = new Map<
    number,
    { id: number; name: string; category: string; units: number; gross: number; disc: number; net: number; cogs: number; gp: number }
  >();
  const catPerfMap = new Map<string, { category: string; units: number; net: number; cogs: number; gp: number }>();

  for (const p of dimProdRes.data ?? []) {
    prodPerfMap.set(Number(p.product_id), {
      id: Number(p.product_id),
      name: p.product_name,
      category: p.category,
      units: 0,
      gross: 0,
      disc: 0,
      net: 0,
      cogs: 0,
      gp: 0,
    });
  }

  for (const it of allOrderItems) {
    const pid = Number(it.product_id);
    const cur = prodPerfMap.get(pid) ?? {
      id: pid,
      name: it.product_name ?? `Product #${pid}`,
      category: it.product_category ?? "other",
      units: 0,
      gross: 0,
      disc: 0,
      net: 0,
      cogs: 0,
      gp: 0,
    };
    cur.units += Number(it.quantity);
    cur.gross += Number(it.gross_line_amount);
    cur.disc += Number(it.discount_amount);
    cur.net += Number(it.net_line_revenue);
    cur.cogs += Number(it.line_cogs);
    cur.gp += Number(it.line_gross_profit);
    prodPerfMap.set(pid, cur);

    const cat = catPerfMap.get(cur.category) ?? {
      category: cur.category,
      units: 0,
      net: 0,
      cogs: 0,
      gp: 0,
    };
    cat.units += Number(it.quantity);
    cat.net += Number(it.net_line_revenue);
    cat.cogs += Number(it.line_cogs);
    cat.gp += Number(it.line_gross_profit);
    catPerfMap.set(cur.category, cat);
  }

  const ingRollup = new Map<
    string,
    { sku: string; name: string; unit: string; consumedQty: number; consumedCost: number; wasteQty: number; wasteCost: number; restockQty: number; restockCost: number }
  >();
  for (const m of invMovements) {
    const key = m.ingredient_sku;
    const cur = ingRollup.get(key) ?? {
      sku: key,
      name: m.ingredient_name,
      unit: m.unit,
      consumedQty: 0,
      consumedCost: 0,
      wasteQty: 0,
      wasteCost: 0,
      restockQty: 0,
      restockCost: 0,
    };
    const q = Number(m.quantity_delta);
    const c = Number(m.total_cost_impact);
    if (m.movement_type === "order_consumption") {
      cur.consumedQty += Math.abs(q);
      cur.consumedCost += Math.abs(c);
    } else if (m.movement_type === "spoilage_waste") {
      cur.wasteQty += Math.abs(q);
      cur.wasteCost += Math.abs(c);
    } else if (m.movement_type === "supplier_restock") {
      cur.restockQty += q;
      cur.restockCost += c;
    }
    ingRollup.set(key, cur);
  }

  const opexByCatMap = new Map<string, number>();
  for (const ox of opexRes) {
    opexByCatMap.set(ox.category, (opexByCatMap.get(ox.category) ?? 0) + Number(ox.amount));
  }

  const deliveredPoSpend = (poRes.data ?? []).reduce(
    (s: number, po: { total_cost: number }) => s + Number(po.total_cost),
    0
  );

  return {
    config: cfgRes.data,
    reconciliation: recRes.data,
    daily_pnl: dailyRes.data ?? [],
    dim_product: dimProdRes.data ?? [],
    dim_customer: dimCustRes.data ?? [],
    dim_supplier: dimSupRes.data ?? [],
    fact_marketing: factMktRes.data ?? [],
    cohort_retention: cohortRes.data ?? [],
    hourly_demand: hourlyRes.data ?? [],
    business_events: eventsRes.data ?? [],
    product_performance: Array.from(prodPerfMap.values()).sort((a, b) => b.gp - a.gp),
    category_performance: Array.from(catPerfMap.values()).sort((a, b) => b.net - a.net),
    ingredient_summary: Array.from(ingRollup.values()).sort((a, b) => b.wasteCost - a.wasteCost),
    opex_by_category: Array.from(opexByCatMap.entries())
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount),
    delivered_po_spend: deliveredPoSpend,
    gsheets_url: process.env.NEXT_PUBLIC_GSHEETS_URL || null,
  };
}
