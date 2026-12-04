import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadEnvLocal(rootDir) {
  const envPath = path.join(rootDir, ".env.local");
  if (!fs.existsSync(envPath)) throw new Error("Missing .env.local");
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) process.env[m[1]] = m[2].trim();
  }
}

function escapeCsv(val) {
  if (val === null || val === undefined) return "";
  const str = typeof val === "object" ? JSON.stringify(val) : String(val);
  if (/[",\r\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

const VIEWS = {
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

const rootDir = path.resolve(import.meta.dirname, "..");
loadEnvLocal(rootDir);

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } }
);

const outDir = path.join(rootDir, "analytics", "exports");
fs.mkdirSync(outDir, { recursive: true });

for (const [view, orderCol] of Object.entries(VIEWS)) {
  const rows = [];
  const pageSize = 1000;
  for (let offset = 0; offset < 20000; offset += pageSize) {
    const { data, error } = await supabase
      .from(view)
      .select("*")
      .order(orderCol, { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) throw new Error(`${view}: ${error.message}`);
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < pageSize) break;
  }

  let csv = "";
  if (rows.length > 0) {
    const headers = Object.keys(rows[0]);
    const lines = [headers.join(",")];
    for (const r of rows) {
      lines.push(headers.map((h) => escapeCsv(r[h])).join(","));
    }
    csv = lines.join("\n");
  }
  fs.writeFileSync(path.join(outDir, `${view}.csv`), csv, "utf8");
  console.log(`Exported ${view}.csv (${rows.length} rows)`);
}
