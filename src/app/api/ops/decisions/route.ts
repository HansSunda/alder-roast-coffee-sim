import { NextRequest, NextResponse } from "next/server";
import { getPublicSupabase } from "@/lib/supabase";
import { isOpsAuthenticated } from "@/lib/ops-auth";
import { callSimEngine } from "@/lib/sim-client";

export const dynamic = "force-dynamic";

const ALLOWED_DECISIONS = new Set([
  "change_price",
  "toggle_product",
  "introduce_product",
  "update_inventory_policy",
  "create_promotion",
  "update_promotion",
  "modify_operating_hours",
]);

export async function GET() {
  try {
    const supabase = getPublicSupabase();
    const [cfgRes, decRes, prodRes, ingRes, supRes, promoRes] = await Promise.all([
      supabase.from("simulation_config").select("*").eq("id", 1).single(),
      supabase.from("v_decision_impact").select("*").limit(50),
      supabase.from("v_product_catalog").select("*").order("id", { ascending: true }),
      supabase.from("ingredients").select("*, suppliers(name, code)").order("id", { ascending: true }),
      supabase.from("suppliers").select("*").order("id", { ascending: true }),
      supabase.from("promotions").select("*, products(name, sku)").order("start_sim_day", { ascending: true }),
    ]);

    for (const r of [cfgRes, decRes, prodRes, ingRes, supRes, promoRes]) {
      if (r.error) throw new Error(r.error.message);
    }

    return NextResponse.json({
      config: cfgRes.data,
      decisions: decRes.data ?? [],
      products: prodRes.data ?? [],
      ingredients: ingRes.data ?? [],
      suppliers: supRes.data ?? [],
      promotions: promoRes.data ?? [],
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load management decisions";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const authed = await isOpsAuthenticated();
  if (!authed) {
    return NextResponse.json(
      { ok: false, error: "Management decisions require Ops unlock passcode." },
      { status: 401 }
    );
  }

  try {
    const body = await req.json();
    const decisionType = String(body?.decision_type ?? "");
    if (!ALLOWED_DECISIONS.has(decisionType)) {
      return NextResponse.json({ ok: false, error: "Unsupported decision_type." }, { status: 400 });
    }

    const result = await callSimEngine("apply_decision", {
      decision_type: decisionType,
      payload: body?.payload ?? {},
      rationale: String(body?.rationale ?? ""),
    });

    return NextResponse.json({ ok: true, result });
  } catch (err) {
    const e = err as Error & { status?: number };
    return NextResponse.json(
      { ok: false, error: e.message || "Failed to apply decision" },
      { status: e.status ?? 500 }
    );
  }
}
