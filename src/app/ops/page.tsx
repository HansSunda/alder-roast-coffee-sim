import { getPublicSupabase } from "@/lib/supabase";
import { isOpsAuthenticated } from "@/lib/ops-auth";
import { OpsClient } from "@/components/OpsClient";
import {
  AccountingReconciliation,
  BusinessEventRow,
  CustomerAgent,
  DailyMetricRow,
  IngredientWithSupplier,
  InventoryMovementRow,
  OperatingExpenseRow,
  OrderWithDetails,
  ProductCatalogItem,
  PromotionDailyStat,
  PromotionRow,
  SimulationConfig,
  SupplierOrderRow,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function OpsPage() {
  const supabase = getPublicSupabase();
  const authenticated = await isOpsAuthenticated();

  const [
    cfgRes,
    recRes,
    catRes,
    ordersRes,
    ingRes,
    custRes,
    movRes,
    dmRes,
    poRes,
    promoRes,
    promoStatRes,
    opexRes,
    evtRes,
    activeCustCountRes,
    churnedCustCountRes,
  ] = await Promise.all([
    supabase.from("simulation_config").select("*").eq("id", 1).single(),
    supabase.from("v_accounting_reconciliation").select("*").single(),
    supabase.from("v_product_catalog").select("*").order("id", { ascending: true }),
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

  return (
    <OpsClient
      initialData={{
        authenticated,
        config: cfgRes.data as SimulationConfig,
        reconciliation: recRes.data as AccountingReconciliation,
        catalog: (catRes.data ?? []) as ProductCatalogItem[],
        orders: (ordersRes.data ?? []) as OrderWithDetails[],
        ingredients: (ingRes.data ?? []) as IngredientWithSupplier[],
        customers: (custRes.data ?? []) as CustomerAgent[],
        movements: (movRes.data ?? []) as InventoryMovementRow[],
        daily_metrics: (dmRes.data ?? []) as DailyMetricRow[],
        supplier_orders: (poRes.data ?? []) as SupplierOrderRow[],
        promotions: (promoRes.data ?? []) as PromotionRow[],
        promotion_stats: (promoStatRes.data ?? []) as PromotionDailyStat[],
        operating_expenses: (opexRes.data ?? []) as OperatingExpenseRow[],
        business_events: (evtRes.data ?? []) as BusinessEventRow[],
        active_customers_count: activeCustCountRes.count ?? 0,
        churned_customers_count: churnedCustCountRes.count ?? 0,
      }}
    />
  );
}
