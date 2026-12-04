import { NextResponse } from "next/server";
import { getPublicSupabase } from "@/lib/supabase";
import { loadStorefrontLiveFeed } from "@/lib/storefront-feed";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const supabase = getPublicSupabase();
    const { data: cfg, error } = await supabase
      .from("simulation_config")
      .select("current_sim_day")
      .eq("id", 1)
      .single();

    if (error) throw new Error(error.message);

    const feed = await loadStorefrontLiveFeed(Number(cfg?.current_sim_day ?? 0));
    return NextResponse.json(feed);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load storefront live feed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
