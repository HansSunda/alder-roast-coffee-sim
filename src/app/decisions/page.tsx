import { getPublicSupabase } from "@/lib/supabase";
import { getCurrentUserProfile } from "@/lib/auth";
import { DecisionsClient } from "@/components/DecisionsClient";
import {
  IngredientWithSupplier,
  ManagementDecisionImpactRow,
  ProductCatalogItem,
  PromotionRow,
  SimulationConfig,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function DecisionsPage() {
  const supabase = getPublicSupabase();
  const currentUser = await getCurrentUserProfile();

  const [cfgRes, decRes, prodRes, ingRes, supRes, promoRes] = await Promise.all([
    supabase.from("simulation_config").select("*").eq("id", 1).single(),
    supabase.from("v_decision_impact").select("*").limit(50),
    supabase.from("v_product_catalog").select("*").order("id", { ascending: true }),
    supabase.from("ingredients").select("*, suppliers(name, code, base_lead_time_days, price_multiplier)").order("id", { ascending: true }),
    supabase.from("suppliers").select("*").order("id", { ascending: true }),
    supabase.from("promotions").select("*, products(name, sku)").order("start_sim_day", { ascending: true }),
  ]);

  return (
    <DecisionsClient
      initialData={{
        currentUser,
        config: cfgRes.data as SimulationConfig,
        decisions: (decRes.data ?? []) as ManagementDecisionImpactRow[],
        products: (prodRes.data ?? []) as ProductCatalogItem[],
        ingredients: (ingRes.data ?? []) as IngredientWithSupplier[],
        suppliers: (supRes.data ?? []) as any[],
        promotions: (promoRes.data ?? []) as PromotionRow[],
      }}
    />
  );
}
