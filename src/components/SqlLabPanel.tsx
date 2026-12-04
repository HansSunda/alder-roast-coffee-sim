"use client";

import { useState, useEffect, useCallback } from "react";
import { Play, Download, RotateCcw, Database, AlertCircle, CheckCircle2, ChevronDown, ChevronUp } from "lucide-react";

interface SqlPreset {
  id: string;
  title: string;
  question: string;
  sql: string;
}

const SQL_PRESETS: SqlPreset[] = [
  {
    id: "pnl_divergence",
    title: "1. Revenue vs. Net Profit Divergence",
    question: "Why can daily net profit stay tight even as daily revenue scales?",
    sql: `SELECT
  sim_day,
  sim_date,
  total_orders,
  net_revenue,
  gross_profit,
  waste_cost,
  operating_expenses,
  net_profit,
  ROUND(waste_cost / NULLIF(net_revenue, 0) * 100, 1) AS waste_pct_of_rev,
  ROUND(operating_expenses / NULLIF(net_revenue, 0) * 100, 1) AS opex_pct_of_rev
FROM public.fact_daily_pnl
ORDER BY sim_day DESC
LIMIT 30;`,
  },
  {
    id: "waste_drivers",
    title: "2. Perishable Waste Root-Cause",
    question: "Which ingredients drive the highest spoilage cost and waste?",
    sql: `SELECT
  ingredient_sku,
  ingredient_name,
  unit,
  COUNT(*) AS spoilage_events,
  ROUND(ABS(SUM(quantity_delta)), 2) AS total_qty_wasted,
  ROUND(ABS(SUM(total_cost_impact)), 2) AS total_waste_cost_usd
FROM public.fact_inventory_movements
WHERE movement_type = 'spoilage_waste'
GROUP BY ingredient_sku, ingredient_name, unit
ORDER BY total_waste_cost_usd DESC;`,
  },
  {
    id: "promo_roi",
    title: "3. Promotion Incrementality & ROI",
    question: "Which marketing campaigns generated true positive incremental ROI?",
    sql: `SELECT
  promo_code,
  promo_name,
  promo_type,
  SUM(impressions) AS total_impressions,
  SUM(redemptions) AS total_redemptions,
  ROUND(SUM(redemptions)::numeric / NULLIF(SUM(impressions), 0) * 100, 2) AS ctr_pct,
  ROUND(SUM(total_campaign_cost), 2) AS all_in_cost,
  ROUND(SUM(incremental_revenue), 2) AS incremental_revenue,
  ROUND((SUM(incremental_revenue) - SUM(total_campaign_cost)) / NULLIF(SUM(total_campaign_cost), 0) * 100, 1) AS net_roi_pct
FROM public.fact_marketing
GROUP BY promo_code, promo_name, promo_type
ORDER BY net_roi_pct DESC;`,
  },
  {
    id: "product_margin",
    title: "4. Product Contribution Margin Ranking",
    question: "Which menu items contribute the highest total gross profit?",
    sql: `SELECT
  p.product_name,
  p.category,
  p.selling_price,
  p.unit_cogs,
  p.unit_contribution_margin,
  p.gross_margin_pct,
  COALESCE(SUM(f.quantity), 0) AS units_sold,
  COALESCE(SUM(f.net_line_revenue), 0) AS net_revenue,
  COALESCE(SUM(f.line_gross_profit), 0) AS total_contribution_profit
FROM public.dim_product p
LEFT JOIN public.fact_order_items f ON f.product_id = p.product_id
GROUP BY p.product_id, p.product_name, p.category, p.selling_price, p.unit_cogs, p.unit_contribution_margin, p.gross_margin_pct
ORDER BY total_contribution_profit DESC;`,
  },
  {
    id: "segment_ltv",
    title: "5. Customer Segment LTV & Churn",
    question: "How do purchase frequency, lifetime value, and churn vary by segment?",
    sql: `SELECT
  segment,
  COUNT(*) AS customer_count,
  COUNT(*) FILTER (WHERE is_churned) AS churned_count,
  ROUND(COUNT(*) FILTER (WHERE is_churned)::numeric / COUNT(*) * 100, 1) AS churn_rate_pct,
  ROUND(AVG(total_orders), 2) AS avg_orders_per_customer,
  ROUND(AVG(total_spent), 2) AS avg_ltv_usd,
  ROUND(SUM(total_spent), 2) AS segment_total_revenue
FROM public.dim_customer
GROUP BY segment
ORDER BY avg_ltv_usd DESC;`,
  },
  {
    id: "cohort_retention",
    title: "6. Cohort Retention Matrix",
    question: "How well do weekly acquisition cohorts retain over subsequent weeks?",
    sql: `SELECT
  cohort_label,
  cohort_size,
  week_offset,
  active_customers,
  retention_rate_pct,
  cohort_revenue
FROM public.v_cohort_retention
ORDER BY cohort_week, week_offset;`,
  },
  {
    id: "hourly_bottlenecks",
    title: "7. Hourly Queue vs. Satisfaction",
    question: "Which hours face queue pressure, higher wait times, and lower ratings?",
    sql: `SELECT
  sim_hour,
  day_type,
  order_count,
  net_revenue,
  avg_order_value,
  avg_wait_seconds,
  avg_rating
FROM public.v_hourly_weekday_demand
ORDER BY day_type, sim_hour;`,
  },
  {
    id: "decision_impact",
    title: "8. Management Decision Before/After",
    question: "How did past management interventions change 7-day average KPIs?",
    sql: `SELECT
  decision_id,
  decision_sim_day,
  decision_type,
  summary,
  before_avg_revenue,
  after_avg_revenue,
  before_avg_waste,
  after_avg_waste,
  before_avg_net_profit,
  after_avg_net_profit
FROM public.v_decision_impact
ORDER BY decision_id DESC;`,
  },
  {
    id: "accounting_audit",
    title: "9. 10-Invariant Accounting Audit",
    question: "Do Orders, Payments, Items, COGS, Waste, and OpEx reconcile with zero drift?",
    sql: `SELECT
  total_orders,
  orders_revenue,
  orders_discounts,
  orders_cogs,
  total_waste_cost,
  total_operating_expenses,
  total_net_profit,
  revenue_vs_payments_diff,
  cogs_vs_inventory_diff,
  waste_vs_inventory_diff,
  is_reconciled
FROM public.v_accounting_reconciliation;`,
  },
];

const SCHEMA_VIEWS = [
  "fact_daily_pnl",
  "fact_orders",
  "fact_order_items",
  "fact_inventory_movements",
  "fact_marketing",
  "fact_customer_activity",
  "dim_date",
  "dim_customer",
  "dim_product",
  "dim_supplier",
  "dim_promotion",
  "v_cohort_retention",
  "v_hourly_weekday_demand",
  "v_decision_impact",
  "v_accounting_reconciliation",
];

function formatCellValue(val: unknown): { text: string; isNumeric: boolean } {
  if (val === null || val === undefined) return { text: "NULL", isNumeric: false };
  if (typeof val === "boolean") return { text: val ? "true" : "false", isNumeric: false };
  if (typeof val === "number") {
    return {
      text: Number.isInteger(val) ? val.toLocaleString("en-US") : String(val),
      isNumeric: true,
    };
  }
  if (typeof val === "object") return { text: JSON.stringify(val), isNumeric: false };
  return { text: String(val), isNumeric: false };
}

function escapeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return "";
  const str = typeof val === "object" ? JSON.stringify(val) : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function SqlLabPanel() {
  const [selectedPresetId, setSelectedPresetId] = useState<string>(SQL_PRESETS[0].id);
  const [sql, setSql] = useState<string>(SQL_PRESETS[0].sql);
  const [running, setRunning] = useState(false);
  const [showSchema, setShowSchema] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<{
    columns: string[];
    rows: Record<string, unknown>[];
    row_count: number;
    truncated: boolean;
    elapsed_ms: number;
  } | null>(null);

  const executeQuery = useCallback(async (queryToRun: string) => {
    setRunning(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/analytics/sql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sql: queryToRun }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "Query failed.");
        return;
      }
      setResult({
        columns: data.columns ?? [],
        rows: data.rows ?? [],
        row_count: Number(data.row_count ?? 0),
        truncated: Boolean(data.truncated),
        elapsed_ms: Number(data.elapsed_ms ?? 0),
      });
    } catch {
      setErrorMsg("Network error executing SQL query.");
    } finally {
      setRunning(false);
    }
  }, []);

  useEffect(() => {
    executeQuery(SQL_PRESETS[0].sql);
  }, [executeQuery]);

  const activePreset = SQL_PRESETS.find((p) => p.id === selectedPresetId);

  const handleSelectPreset = (preset: SqlPreset) => {
    setSelectedPresetId(preset.id);
    setSql(preset.sql);
    executeQuery(preset.sql);
  };

  const handlePreviewView = (viewName: string) => {
    const previewSql = `SELECT *\nFROM public.${viewName}\nLIMIT 20;`;
    setSelectedPresetId("");
    setSql(previewSql);
    executeQuery(previewSql);
  };

  const handleDownloadCsv = () => {
    if (!result || result.columns.length === 0) return;
    const lines = [result.columns.join(",")];
    for (const r of result.rows) {
      lines.push(result.columns.map((col) => escapeCsvCell(r[col])).join(","));
    }
    const blob = new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `alder_roast_sql_result.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header & Business Question Presets */}
      <section className="bg-white border border-[#E2DACD] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#B45F24] font-semibold">
              Interactive PostgreSQL Sandbox
            </div>
            <h2 className="font-serif text-xl text-[#1C1714] mt-0.5">
              Answer Business Questions Directly with SQL
            </h2>
            <p className="text-xs text-[#5C4B3E] mt-1">
              Query the live Star Schema views or normalized operational tables directly. Choose a diagnostic preset below or write your own custom <code>SELECT</code> / <code>WITH</code> query.
            </p>
          </div>
          <span className="px-2.5 py-1 border border-[#E2DACD] bg-[#F7F4EE] text-[11px] font-mono text-[#5C4B3E] shrink-0">
            Read-Only · Max 200 rows · 4s timeout
          </span>
        </div>

        {/* Preset Question Buttons */}
        <div className="flex flex-wrap gap-1.5">
          {SQL_PRESETS.map((p) => {
            const active = selectedPresetId === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => handleSelectPreset(p)}
                className={`px-2.5 py-1.5 text-xs font-mono border transition-colors cursor-pointer text-left ${
                  active
                    ? "bg-[#1C1714] text-[#F7F4EE] border-[#1C1714]"
                    : "bg-[#F7F4EE]/70 text-[#5C4B3E] border-[#E2DACD] hover:border-[#1C1714] hover:text-[#1C1714]"
                }`}
              >
                {p.title}
              </button>
            );
          })}
        </div>

        {activePreset && (
          <div className="px-3 py-2 bg-[#EFECE4]/60 border-l-2 border-[#B45F24] text-xs text-[#1C1714]">
            <span className="font-mono uppercase text-[11px] text-[#B45F24] mr-2">Business Question:</span>
            {activePreset.question}
          </div>
        )}

        {/* Collapsible Schema Reference */}
        <div className="border-t border-[#E2DACD] pt-3">
          <button
            type="button"
            onClick={() => setShowSchema((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-mono text-[#5C4B3E] hover:text-[#1C1714] cursor-pointer"
          >
            <Database className="h-3.5 w-3.5" />
            Schema Quick Preview ({SCHEMA_VIEWS.length} analytical views)
            {showSchema ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>

          {showSchema && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {SCHEMA_VIEWS.map((viewName) => (
                <button
                  key={viewName}
                  type="button"
                  onClick={() => handlePreviewView(viewName)}
                  className="px-2 py-1 text-[11px] font-mono bg-white border border-[#E2DACD] text-[#1C1714] hover:border-[#B45F24] hover:text-[#B45F24] transition-colors cursor-pointer"
                >
                  {viewName}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* SQL Editor */}
      <section className="bg-white border border-[#E2DACD] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="sql-lab-editor" className="text-xs font-mono uppercase tracking-wider text-[#5C4B3E]">
            SQL Query Editor (Ctrl+Enter / Cmd+Enter to Run)
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectedPresetId("");
                setSql("SELECT * FROM public.fact_daily_pnl ORDER BY sim_day DESC LIMIT 10;");
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#E2DACD] text-xs font-mono text-[#5C4B3E] hover:text-[#1C1714] cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              Reset Template
            </button>
            <button
              type="button"
              disabled={running}
              onClick={() => executeQuery(sql)}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-[#1C1714] text-[#F7F4EE] text-xs font-mono uppercase tracking-wider hover:bg-[#235E45] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              {running ? "Running..." : "Run Query"}
            </button>
          </div>
        </div>

        <textarea
          id="sql-lab-editor"
          value={sql}
          onChange={(e) => setSql(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
              e.preventDefault();
              executeQuery(sql);
            }
          }}
          rows={9}
          spellCheck={false}
          className="w-full p-3.5 font-mono text-xs leading-relaxed bg-[#F7F4EE] text-[#1C1714] border border-[#D8CEBE] focus:outline-none focus:border-[#1C1714] resize-y"
          placeholder="SELECT * FROM public.fact_daily_pnl LIMIT 20;"
        />

        {errorMsg && (
          <div className="p-3 border border-[#B5382A]/30 bg-[#B5382A]/10 text-xs font-mono text-[#B5382A] flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
      </section>

      {/* Results Table */}
      <section className="bg-white border border-[#E2DACD]">
        <div className="px-5 py-3 border-b border-[#E2DACD] bg-[#EFECE4]/50 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2 font-mono">
            <CheckCircle2 className={`h-4 w-4 ${result ? "text-[#235E45]" : "text-[#8C7A6B]"}`} />
            {result ? (
              <span className="text-[#1C1714]">
                <strong>{result.row_count}</strong> rows returned in{" "}
                <strong>{result.elapsed_ms} ms</strong>
                {result.truncated && (
                  <span className="ml-2 text-[#B45F24]">(capped at first 200 rows)</span>
                )}
              </span>
            ) : (
              <span className="text-[#5C4B3E]">No query output yet</span>
            )}
          </div>

          <button
            type="button"
            disabled={!result || result.rows.length === 0}
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#1C1714] bg-white text-xs font-mono uppercase text-[#1C1714] hover:bg-[#1C1714] hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Export Result CSV
          </button>
        </div>

        {!result || result.rows.length === 0 ? (
          <div className="p-8 text-center text-xs font-mono text-[#5C4B3E]">
            {running ? "Executing PostgreSQL query..." : "Query returned 0 rows."}
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[520px]">
            <table className="w-full text-xs border-collapse">
              <thead className="sticky top-0 bg-[#F7F4EE] border-b border-[#E2DACD]">
                <tr>
                  {result.columns.map((col) => (
                    <th
                      key={col}
                      className="px-3.5 py-2.5 text-left font-mono font-semibold text-[#5C4B3E] whitespace-nowrap"
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE4]">
                {result.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-[#F7F4EE]/60">
                    {result.columns.map((col) => {
                      const { text, isNumeric } = formatCellValue(row[col]);
                      return (
                        <td
                          key={col}
                          className={`px-3.5 py-2 font-mono whitespace-nowrap tabular-nums ${
                            text === "NULL"
                              ? "text-[#8C7A6B] italic"
                              : isNumeric
                                ? "text-right text-[#1C1714]"
                                : "text-left text-[#1C1714]"
                          }`}
                        >
                          {text}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
