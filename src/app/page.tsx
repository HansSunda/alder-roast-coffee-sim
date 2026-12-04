import { getPublicSupabase } from "@/lib/supabase";
import { getCurrentUserProfile } from "@/lib/auth";
import { loadStorefrontLiveFeed } from "@/lib/storefront-feed";
import { StorefrontClient } from "@/components/StorefrontClient";
import {
  AccountingReconciliation,
  DailyMetricRow,
  ProductCatalogItem,
  SimulationConfig,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const supabase = getPublicSupabase();

  const [cfgRes, catRes, recRes, dmRes, custCountRes, currentUser] = await Promise.all([
    supabase.from("simulation_config").select("*").eq("id", 1).single(),
    supabase.from("v_product_catalog").select("*").order("id", { ascending: true }),
    supabase.from("v_accounting_reconciliation").select("*").single(),
    supabase.from("daily_metrics").select("*").order("sim_day", { ascending: false }).limit(30),
    supabase.from("customers").select("*", { count: "exact", head: true }).eq("is_churned", false),
    getCurrentUserProfile(),
  ]);

  const config = cfgRes.data as SimulationConfig;
  const initialFeed = await loadStorefrontLiveFeed(Number(config?.current_sim_day ?? 0));

  return (
    <StorefrontClient
      initialState={{
        config,
        catalog: (catRes.data ?? []) as ProductCatalogItem[],
        reconciliation: recRes.data as AccountingReconciliation,
        recent_days: (dmRes.data ?? []) as DailyMetricRow[],
        active_customers_count: custCountRes.count ?? 0,
      }}
      initialFeed={initialFeed}
      initialUser={currentUser}
    />
  );
}
