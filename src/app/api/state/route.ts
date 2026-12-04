import { NextResponse } from "next/server";
import { getPublicSupabase } from "@/lib/supabase";
import { callSimEngine } from "@/lib/sim-client";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const supabase = getPublicSupabase();

    // Check current config first; if simulation is running, trigger catch-up tick
    const { data: preCfg } = await supabase
      .from("simulation_config")
      .select("status, last_real_tick_at, tick_interval_minutes, speed_multiplier")
      .eq("id", 1)
      .single();

    if (preCfg?.status === "running") {
      const intervalMs = Math.max(
        15_000,
        (Number(preCfg.tick_interval_minutes) * 60_000) / Math.max(0.25, Number(preCfg.speed_multiplier) || 1)
      );
      const elapsed = Date.now() - (preCfg.last_real_tick_at ? new Date(preCfg.last_real_tick_at).getTime() : 0);
      if (elapsed >= intervalMs) {
        await callSimEngine("tick_if_running").catch(() => null);
      }
    }

    const [cfgRes, catRes, recRes, dmRes, custCountRes] = await Promise.all([
      supabase.from("simulation_config").select("*").eq("id", 1).single(),
      supabase.from("v_product_catalog").select("*").order("id", { ascending: true }),
      supabase.from("v_accounting_reconciliation").select("*").single(),
      supabase.from("daily_metrics").select("*").order("sim_day", { ascending: false }).limit(30),
      supabase.from("customers").select("*", { count: "exact", head: true }).eq("is_churned", false),
    ]);

    if (cfgRes.error) throw new Error(cfgRes.error.message);
    if (catRes.error) throw new Error(catRes.error.message);
    if (recRes.error) throw new Error(recRes.error.message);
    if (dmRes.error) throw new Error(dmRes.error.message);

    return NextResponse.json({
      config: cfgRes.data,
      catalog: catRes.data ?? [],
      reconciliation: recRes.data,
      recent_days: dmRes.data ?? [],
      active_customers_count: custCountRes.count ?? 0,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load simulation state";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
