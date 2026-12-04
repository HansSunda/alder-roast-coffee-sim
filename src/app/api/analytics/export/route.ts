import { NextRequest, NextResponse } from "next/server";
import { getPublicSupabase } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const ALLOWED_VIEWS: Record<string, string> = {
  dim_date: "sim_day",
  dim_customer: "customer_id",
  dim_product: "product_id",
  dim_supplier: "supplier_id",
  dim_promotion: "promotion_id",
  fact_orders: "order_id",
  fact_order_items: "order_item_id",
  fact_inventory_movements: "movement_id",
  fact_marketing: "sim_day",
  fact_customer_activity: "event_id",
  fact_daily_pnl: "sim_day",
  v_cohort_retention: "cohort_week",
  v_hourly_weekday_demand: "sim_hour",
};

function escapeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return "";
  const str = typeof val === "object" ? JSON.stringify(val) : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(req: NextRequest) {
  const view = req.nextUrl.searchParams.get("view") || "";
  const orderCol = ALLOWED_VIEWS[view];
  if (!orderCol) {
    return NextResponse.json(
      { error: "Invalid view parameter", allowed: Object.keys(ALLOWED_VIEWS) },
      { status: 400 }
    );
  }

  try {
    const supabase = getPublicSupabase();
    const { data: cfg } = await supabase
      .from("simulation_config")
      .select("current_sim_day")
      .eq("id", 1)
      .single();

    const rows: Record<string, unknown>[] = [];
    const pageSize = 1000;
    for (let offset = 0; offset < 15000; offset += pageSize) {
      const { data, error } = await supabase
        .from(view)
        .select("*")
        .order(orderCol, { ascending: true })
        .range(offset, offset + pageSize - 1);
      if (error) throw new Error(error.message);
      if (!data || data.length === 0) break;
      rows.push(...(data as Record<string, unknown>[]));
      if (data.length < pageSize) break;
    }

    let csv = "";
    if (rows.length > 0) {
      const headers = Object.keys(rows[0]);
      const lines = [headers.join(",")];
      for (const row of rows) {
        lines.push(headers.map((h) => escapeCsvCell(row[h])).join(","));
      }
      csv = lines.join("\r\n");
    }

    const simDay = cfg?.current_sim_day ?? 0;
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${view}_day${simDay}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "CSV export failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
