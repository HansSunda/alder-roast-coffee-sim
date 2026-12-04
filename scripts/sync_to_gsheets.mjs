import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";

function loadEnvLocal(rootDir) {
  const envPath = path.join(rootDir, ".env.local");
  if (!fs.existsSync(envPath)) throw new Error("Missing .env.local");
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) process.env[m[1]] = m[2].trim();
  }
}

function runGsheets(args, cwd) {
  return execFileSync("cmd.exe", ["/c", "gsheets", ...args], {
    encoding: "utf8",
    cwd,
  }).trim();
}

function rowsTo2DArray(rows) {
  if (!rows || rows.length === 0) return [["No data"]];
  const headers = Object.keys(rows[0]);
  const data = [headers];
  for (const r of rows) {
    data.push(
      headers.map((h) => {
        const v = r[h];
        if (v === null || v === undefined) return "";
        if (typeof v === "object") return JSON.stringify(v);
        return v;
      })
    );
  }
  return data;
}

const rootDir = path.resolve(import.meta.dirname, "..");
loadEnvLocal(rootDir);

const spreadsheetId =
  process.argv[2] ||
  process.env.GSHEETS_SPREADSHEET_ID ||
  "1NdeHHaZEOOJXJl1YTjJm1NVBu52OmYI5TmXwvkFOpHI";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } }
);

const TABS = [
  { tab: "fact_daily_pnl", view: "fact_daily_pnl", order: "sim_day", asc: true, limit: 1000 },
  { tab: "dim_product", view: "dim_product", order: "product_id", asc: true, limit: 100 },
  { tab: "fact_marketing", view: "fact_marketing", order: "sim_day", asc: true, limit: 1000 },
  { tab: "dim_customer", view: "dim_customer", order: "total_spent", asc: false, limit: 500 },
  { tab: "v_cohort_retention", view: "v_cohort_retention", order: "cohort_week", asc: true, limit: 200 },
  { tab: "fact_orders_sample", view: "fact_orders", order: "order_id", asc: false, limit: 250 },
];

let existingSheets = JSON.parse(runGsheets(["readonly", "list-sheets", spreadsheetId, "--json"], rootDir));
const sheet1 = existingSheets.find((s) => s.title === "Sheet1" || s.id === 0);
if (sheet1 && sheet1.title !== "fact_daily_pnl") {
  runGsheets(["mutate", "rename-sheet", spreadsheetId, "--sheet-id", String(sheet1.id), "--title", "fact_daily_pnl"], rootDir);
}

existingSheets = JSON.parse(runGsheets(["readonly", "list-sheets", spreadsheetId, "--json"], rootDir));
const existingTitles = new Set(existingSheets.map((s) => s.title));

for (const cfg of TABS) {
  if (!existingTitles.has(cfg.tab)) {
    runGsheets(["mutate", "add-sheet", spreadsheetId, "--title", cfg.tab], rootDir);
  }
}

const finalSheets = JSON.parse(runGsheets(["readonly", "list-sheets", spreadsheetId, "--json"], rootDir));
const sheetIdByTitle = new Map(finalSheets.map((s) => [s.title, s.id]));

const batchRequests = [];
const colCounts = new Map();

for (const cfg of TABS) {
  const { data, error } = await supabase
    .from(cfg.view)
    .select("*")
    .order(cfg.order, { ascending: cfg.asc })
    .limit(cfg.limit);
  if (error) throw new Error(`${cfg.view}: ${error.message}`);
  const grid = rowsTo2DArray(data ?? []);
  colCounts.set(cfg.tab, grid[0].length);
  batchRequests.push({
    op: "write",
    range: `${cfg.tab}!A1`,
    data: grid,
  });
  console.log(`Prepared ${cfg.tab}: ${grid.length - 1} data rows, ${grid[0].length} cols`);
}

const batchRelPath = path.join("analytics", "exports", "gsheets_batch.json");
const batchPath = path.join(rootDir, batchRelPath);
fs.mkdirSync(path.dirname(batchPath), { recursive: true });
fs.writeFileSync(batchPath, JSON.stringify(batchRequests), "utf8");

runGsheets(["mutate", "batch", spreadsheetId, "-f", batchRelPath], rootDir);
console.log("Batch write completed.");

for (const cfg of TABS) {
  const sid = String(sheetIdByTitle.get(cfg.tab));
  const cols = colCounts.get(cfg.tab) || 10;
  runGsheets([
    "mutate", "format", spreadsheetId,
    "--sheet-id", sid,
    "--start-row", "0", "--end-row", "1",
    "--start-col", "0", "--end-col", String(cols),
    "--bold", "--bg-color", "#1C1714", "--fg-color", "#F7F4EE",
  ], rootDir);
  runGsheets(["mutate", "freeze", spreadsheetId, "--sheet-id", sid, "--rows", "1"], rootDir);
  runGsheets(["mutate", "autosize", spreadsheetId, "--sheet-id", sid, "--start-col", "0", "--end-col", String(cols)], rootDir);
}

console.log(`Synced URL: https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`);
